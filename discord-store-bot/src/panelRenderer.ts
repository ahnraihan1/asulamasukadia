import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from 'discord.js';
import { OrderRecord, PaymentCurrency, ProductRecord } from './storeDb.js';

export const PANEL_ACCENT_COLOR = 0x06b6d4; // Signature KeztoxItems Electric Cyan

function fmtNum(n: number): string {
  return n.toLocaleString('en-US');
}

function fmtCrypto(amount: number, maxDecimals: number): string {
  return Number(amount.toFixed(maxDecimals)).toString();
}

export function buildStorePanelMessage(params: {
  brandName: string;
  products: ProductRecord[];
  ticketChannelId?: string;
  paymentChannelId?: string;
}): {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const fresh = params.products.find((p) => p.code === 'fresh');
  const stock = fresh?.availableStock ?? 0;
  const sold = fresh?.soldCount ?? 0;
  const priceUsdt = fresh ? fmtCrypto(fresh.priceUsdt, 6) : '0.017';
  const priceLtc = fresh ? fmtCrypto(fresh.priceLtc, 8) : '0.00039';
  const inStock = stock > 0;

  const statusBanner = inStock
    ? '> 🟢 **DISPENSER ONLINE** — Ready for instant automated delivery'
    : '> 🔴 **OUT OF STOCK** — Click **Restock Alert** below to get notified first';

  const ticketRef = params.ticketChannelId ? `<#${params.ticketChannelId}>` : '#open-ticket';
  const payRef = params.paymentChannelId ? `<#${params.paymentChannelId}>` : '#payment-methods';

  const embed = new EmbedBuilder()
    .setColor(inStock ? PANEL_ACCENT_COLOR : 0x475569)
    .setTitle(`⚡ ${params.brandName.toUpperCase()} • INSTANT VENDING`)
    .setDescription(
      [
        statusBanner,
        '',
        '### 🍪 Fresh Global Cookie',
        'Freshly generated global accounts delivered exclusively to **one buyer only** — zero reselling, encrypted storage, instant `.txt` DM drop.',
      ].join('\n')
    )
    .addFields(
      {
        name: '📦 Available Stock',
        value: inStock ? `\`\`\`diff\n+ ${fmtNum(stock)} READY\n\`\`\`` : '```diff\n- 0 SOLD OUT\n```',
        inline: true,
      },
      {
        name: '💎 Unit Price',
        value: `\`\`\`\n${priceUsdt} USDT\n${priceLtc} LTC\n\`\`\``,
        inline: true,
      },
      {
        name: '📈 Total Delivered',
        value: `\`\`\`\n${fmtNum(sold)} SOLD\n\`\`\``,
        inline: true,
      },
      {
        name: '🧭 Instant Crypto Checkout',
        value: [
          `\`1\` Click **Buy Now** ▸ \`2\` Select **USDT (BEP20)**, **LTC**, or **Binance Pay (0 Fee)**`,
          `\`3\` Transfer & click **Submit TXID** ▸ \`4\` Instant \`.txt\` delivery to your DM`,
          `-# Supported networks & deposit addresses: ${payRef} • 0% gateway fee`,
        ].join('\n'),
        inline: false,
      },
      {
        name: '🛡️ 2-Hour Replacement Coverage',
        value: [
          'Covered for **2 hours** after purchase against **facelock** or **captchalock** on first login.',
          `-# Open a ticket in ${ticketRef} with Order ID + uncut screen recording to claim.`,
        ].join('\n'),
        inline: false,
      }
    )
    .setFooter({ text: `${params.brandName} • On-Chain Automated Vending 24/7` })
    .setTimestamp();

  const orderBtn = new ButtonBuilder()
    .setCustomId('buy:fresh')
    .setLabel(inStock ? 'Buy Now' : 'Sold Out')
    .setEmoji(inStock ? '⚡' : '⛔')
    .setStyle(inStock ? ButtonStyle.Success : ButtonStyle.Secondary)
    .setDisabled(!inStock);

  const pingBtn = new ButtonBuilder()
    .setCustomId('toggle:restock_ping')
    .setLabel('Restock Alert')
    .setEmoji('🔔')
    .setStyle(ButtonStyle.Primary);

  return {
    embeds: [embed],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(orderBtn, pingBtn)],
  };
}

export function buildLiveStockEmbed(params: {
  brandName: string;
  products: ProductRecord[];
  instantBuyChannelId?: string;
}): EmbedBuilder {
  const fresh = params.products.find((p) => p.code === 'fresh');
  const stock = fresh?.availableStock ?? 0;
  const reserved = fresh?.reservedStock ?? 0;
  const sold = fresh?.soldCount ?? 0;
  const inStock = stock > 0;
  const buyRef = params.instantBuyChannelId ? `<#${params.instantBuyChannelId}>` : '#instant-buy';

  return new EmbedBuilder()
    .setColor(inStock ? 0x10b981 : 0xef4444)
    .setTitle(`📦 ${params.brandName.toUpperCase()} • LIVE STOCK FEED`)
    .setDescription(
      [
        inStock
          ? `🟢 **Fresh Global Cookie is IN STOCK** — Purchase now in ${buyRef}`
          : `🔴 **Fresh Global Cookie is OUT OF STOCK** — Restock coming soon`,
      ].join('\n')
    )
    .addFields(
      {
        name: '📦 Ready Stock',
        value: `\`${fmtNum(stock)}\`${reserved > 0 ? ` *(${fmtNum(reserved)} locked in checkout)*` : ''}`,
        inline: true,
      },
      {
        name: '💵 Price (USDT BEP20)',
        value: `\`${fresh ? fmtCrypto(fresh.priceUsdt, 6) : '0.017'} USDT\``,
        inline: true,
      },
      {
        name: '🪙 Price (Litecoin)',
        value: `\`${fresh ? fmtCrypto(fresh.priceLtc, 8) : '0.00039'} LTC\``,
        inline: true,
      },
      {
        name: '✅ Total Delivered',
        value: `\`${fmtNum(sold)} accounts\``,
        inline: false,
      }
    )
    .setFooter({ text: 'Synced live on every restock, reservation & completed order' })
    .setTimestamp();
}

export function buildInvoiceMessage(params: {
  order: OrderRecord;
  product: ProductRecord;
  walletAddress: string;
  minLtcConfirmations: number;
}): {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const expiresUnix = Math.floor(new Date(params.order.expiresAt).getTime() / 1000);
  const isBinancePay = params.order.currency === 'BINANCE_PAY';
  const isUsdt = params.order.currency === 'USDT_BEP20';
  const currencyLabel = isBinancePay
    ? 'Binance Pay (USDT • 0 Fee)'
    : isUsdt
      ? 'USDT — BNB Smart Chain (BEP20)'
      : 'LTC — Litecoin Mainnet';
  const amountStr =
    isUsdt || isBinancePay
      ? `${fmtCrypto(params.order.expectedAmount, 6)} USDT`
      : `${fmtCrypto(params.order.expectedAmount, 8)} LTC`;
  const networkWarn = isBinancePay
    ? '🟡 **BINANCE PAY (0 FEE • INSTANT):** Open **Binance App / Web → Pay → Send → Binance ID**, send exact **USDT** to the Binance ID below, then submit your **Order ID / Payment ID**!'
    : isUsdt
      ? '⚠️ **BEP20 / BSC ONLY:** Send **USDT** strictly on **BNB Smart Chain (BEP20)**. Wrong network transfers cannot be verified.'
      : `⚠️ **LTC MAINNET ONLY:** Send **Litecoin (LTC)** on mainnet. Requires **${params.minLtcConfirmations} confirmation** (~2–3 min).`;
  const addrFieldTitle = isBinancePay ? '🟡 Store Binance ID (UID)' : '📥 Deposit Address';
  const stepsText = isBinancePay
    ? '1. Open **Binance → Pay → Send** and select **Binance ID**.\n2. Enter the Store Binance ID above and send the **exact USDT amount** (0 fee, no minimum!).\n3. Click **✅ Submit TXID** below and paste your **Binance Pay Order ID / Transaction ID**.\n4. Your `.txt` file will drop straight into your **DM** in ~2 seconds!'
    : '1. Transfer the **exact amount** above (make sure your exchange withdrawal fee is added on top).\n2. Wait until the transaction is broadcasted/confirmed (Binance-to-Binance **Off-chain / Internal** transfers are instant!).\n3. Click **✅ Submit TXID** below and paste your **on-chain TXID**, explorer link, or **Binance Off-chain ID** (e.g. `437419340165`).\n4. Your `.txt` file will drop straight into your **DM**.';

  const embed = new EmbedBuilder()
    .setColor(isBinancePay ? 0xf0b90b : 0xf59e0b)
    .setTitle(`🧾 Checkout Invoice • \`${params.order.id}\``)
    .setDescription(
      [
        `Reserved **${fmtNum(params.order.quantity)}x ${params.product.emoji} ${params.product.name}** exclusively for you until <t:${expiresUnix}:R>.`,
        '',
        networkWarn,
      ].join('\n')
    )
    .addFields(
      { name: '💳 Method', value: currencyLabel, inline: true },
      { name: '💰 Exact Amount', value: `\`${amountStr}\``, inline: true },
      {
        name: addrFieldTitle,
        value: `\`\`\`\n${params.walletAddress}\n\`\`\``,
        inline: false,
      },
      {
        name: '📌 Next Steps',
        value: stepsText,
        inline: false,
      }
    )
    .setFooter({ text: `Order ${params.order.id} • Keep this message open until TXID is submitted` })
    .setTimestamp();

  const submitBtn = new ButtonBuilder()
    .setCustomId(`submit_txid:${params.order.id}`)
    .setLabel('Submit TXID')
    .setEmoji('✅')
    .setStyle(ButtonStyle.Success);

  const cancelBtn = new ButtonBuilder()
    .setCustomId(`cancel_order:${params.order.id}`)
    .setLabel('Cancel Order')
    .setEmoji('❌')
    .setStyle(ButtonStyle.Danger);

  return {
    embeds: [embed],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(submitBtn, cancelBtn)],
  };
}

export function buildPaymentMethodsEmbed(params: {
  brandName: string;
  usdtWallet: string;
  ltcWallet: string;
  binancePayId?: string;
  minLtcConfirmations: number;
  instantBuyChannelId?: string;
}): EmbedBuilder {
  const buyRef = params.instantBuyChannelId ? `<#${params.instantBuyChannelId}>` : '#instant-buy';

  const fields = [
    {
      name: '💵 Option 1 — USDT (BNB Smart Chain / BEP20)',
      value: [
        '• **Network:** `BEP20 (BNB Smart Chain)` **ONLY** *(Do NOT send TRC20 / ERC20 / SOL)*',
        '• **Verification Speed:** Instant (~3–5s on-chain, or **0-fee instant** via Binance Off-chain Transfer ID)',
        '• **Official Deposit Address:**',
        `\`\`\`\n${params.usdtWallet || 'Not configured yet (/setwallet)'}\n\`\`\``,
      ].join('\n'),
      inline: false,
    },
    {
      name: '🪙 Option 2 — Litecoin (LTC Mainnet)',
      value: [
        '• **Network:** `Litecoin Mainnet (LTC)` **ONLY**',
        `• **Verification Speed:** Automatic after **${params.minLtcConfirmations} confirmation** (~2–3m) or instant via Binance Off-chain Transfer ID`,
        '• **Official Deposit Address:**',
        `\`\`\`\n${params.ltcWallet || 'Not configured yet (/setwallet)'}\n\`\`\``,
      ].join('\n'),
      inline: false,
    },
  ];

  if (params.binancePayId && params.binancePayId.trim()) {
    fields.push({
      name: '🟡 Option 3 — Binance Pay (USDT • 0 Fee • No Minimum)',
      value: [
        '• **How to Send:** Binance App / Web → **Pay → Send → Binance ID** (Currency: `USDT`)',
        '• **Verification Speed:** Instant (~2 seconds) using your **Binance Pay Order ID**',
        '• **Official Binance ID (UID):**',
        `\`\`\`\n${params.binancePayId.trim()}\n\`\`\``,
      ].join('\n'),
      inline: false,
    });
  }

  fields.push({
    name: '⚠️ Important Payment Rules',
    value: [
      `• Always create an order in ${buyRef} **before** transferring so your stock is reserved.`,
      '• Send the **exact invoice amount** (ensure exchange/network withdrawal fees are covered on your side).',
      '• Each TXID / Order ID can only be claimed **once** and must be submitted within **15 minutes** of creating your order.',
    ].join('\n'),
    inline: false,
  });

  return new EmbedBuilder()
    .setColor(PANEL_ACCENT_COLOR)
    .setTitle(`💳 ${params.brandName.toUpperCase()} • PAYMENT METHODS`)
    .setDescription(
      [
        '> **Crypto-Only Direct Settlement • 0% Gateway Fees • 24/7 Automated Verification**',
        '',
        'We accept **USDT (BEP20)**, **Litecoin (LTC)**, and **Binance Pay (0 Fee)** with instant automated verification.',
      ].join('\n')
    )
    .addFields(fields)
    .setFooter({ text: `${params.brandName} • Double-check network & address before sending` })
    .setTimestamp();
}

export function buildHowToBuyEmbed(params: {
  brandName: string;
  instantBuyChannelId?: string;
  paymentChannelId?: string;
  ticketChannelId?: string;
}): EmbedBuilder {
  const buyRef = params.instantBuyChannelId ? `<#${params.instantBuyChannelId}>` : '#instant-buy';
  const payRef = params.paymentChannelId ? `<#${params.paymentChannelId}>` : '#payment-methods';
  const ticketRef = params.ticketChannelId ? `<#${params.ticketChannelId}>` : '#open-ticket';

  return new EmbedBuilder()
    .setColor(PANEL_ACCENT_COLOR)
    .setTitle(`❓ ${params.brandName.toUpperCase()} • HOW TO BUY`)
    .setDescription(
      '> **100% Automated 24/7 Dispenser** — No waiting for admins. Complete checkout in under 1 minute.'
    )
    .addFields(
      {
        name: '01 ▸ Start Your Order',
        value: `Head to ${buyRef} and press **⚡ Buy Now**.`,
        inline: false,
      },
      {
        name: '02 ▸ Choose Crypto & Quantity',
        value: [
          'Pick **💵 USDT (BEP20)**, **🪙 LTC**, or **🟡 Binance Pay (0 Fee)**, then enter the quantity you want (e.g. `10`, `50`, `100`).',
          'The bot will **lock your stock for 15 minutes** and display your private invoice with the exact total & deposit address / Binance ID.',
        ].join('\n'),
        inline: false,
      },
      {
        name: '03 ▸ Transfer & Submit TXID',
        value: [
          `Send the exact amount on the matching network (see ${payRef}).`,
          'Once sent, click **✅ Submit TXID** on your invoice and paste your **Transaction Hash** (or BscScan / Litecoinspace link).',
        ].join('\n'),
        inline: false,
      },
      {
        name: '04 ▸ Instant `.txt` Delivery',
        value: [
          'As soon as the blockchain confirms your transfer, the bot immediately sends your `.txt` file to your **Discord DM** and grants the **🛍️ Customer** role!',
          `-# If your DMs are closed, the bot delivers safely via a private ephemeral download so you never lose your order. Need help? Open a ticket in ${ticketRef}.`,
        ].join('\n'),
        inline: false,
      }
    )
    .setFooter({ text: 'Tip: Keep Discord DMs enabled for server members for seamless delivery' })
    .setTimestamp();
}

export function buildClaimGuideEmbed(params: {
  brandName: string;
  ticketChannelId?: string;
}): EmbedBuilder {
  const ticketRef = params.ticketChannelId ? `<#${params.ticketChannelId}>` : '#open-ticket';

  return new EmbedBuilder()
    .setColor(0x10b981)
    .setTitle(`📌 ${params.brandName.toUpperCase()} • WARRANTY & CLAIM GUIDE`)
    .setDescription(
      '> **2-Hour Replacement Coverage** — Applies to **facelock** or **captchalock** encountered on initial login within 2 hours of purchase.'
    )
    .addFields(
      {
        name: '01 ▸ Open a Private Ticket',
        value: `Go to ${ticketRef} and click **🎫 Open Support / Warranty Ticket**.`,
        inline: false,
      },
      {
        name: '02 ▸ Provide Required Proof',
        value: [
          '• Your **Order ID** (`KZX-XXXXXX`) and **TXID**.',
          '• A clear **screenshot or uncut screen recording** showing the facelock / captchalock upon login.',
          '• The affected account username / line.',
        ].join('\n'),
        inline: false,
      },
      {
        name: '03 ▸ Fast Replacement',
        value: 'Once verified by staff, a fresh replacement cookie will be sent directly to your DM.',
        inline: false,
      }
    )
    .setFooter({ text: 'Claims without proof or submitted past the 2-hour window cannot be processed' })
    .setTimestamp();
}

export function buildTicketPanelMessage(brandName: string): {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const embed = new EmbedBuilder()
    .setColor(PANEL_ACCENT_COLOR)
    .setTitle(`🎫 ${brandName.toUpperCase()} • SUPPORT & WARRANTY`)
    .setDescription(
      [
        'Need help with a crypto TXID, bulk order, or a **2-hour warranty replacement**?',
        'Click the button below to open a **Private Support Thread** directly with our staff.',
        '',
        '📌 Please prepare your **Order ID** (`KZX-XXXXXX`), **TXID**, and **proof screenshot/recording**.',
      ].join('\n')
    )
    .setFooter({ text: `${brandName} Customer Support` });

  const btn = new ButtonBuilder()
    .setCustomId('open:support_ticket')
    .setLabel('Open Support / Warranty Ticket')
    .setEmoji('🎫')
    .setStyle(ButtonStyle.Primary);

  return {
    embeds: [embed],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(btn)],
  };
}

export function formatCurrencyName(currency: PaymentCurrency): string {
  if (currency === 'BINANCE_PAY') return 'Binance Pay (USDT)';
  return currency === 'USDT_BEP20' ? 'USDT (BEP20)' : 'LTC';
}
