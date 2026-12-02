import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChannelType,
  ChatInputCommandInteraction,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  GuildMember,
  MessageFlags,
  ModalBuilder,
  ModalSubmitInteraction,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
  TextChannel,
  TextInputBuilder,
  TextInputStyle,
  ThreadAutoArchiveDuration,
} from 'discord.js';
import { BotConfig, loadConfig } from './config.js';
import {
  fetchBinanceDeposits,
  fetchBinancePayTransactions,
  getExplorerUrl,
  normalizeClaimKey,
  verifyCryptoTxid,
} from './cryptoVerifier.js';
import {
  buildClaimGuideEmbed,
  buildHowToBuyEmbed,
  buildInvoiceMessage,
  buildLiveStockEmbed,
  buildPaymentMethodsEmbed,
  buildStorePanelMessage,
  buildTicketPanelMessage,
  formatCurrencyName,
  PANEL_ACCENT_COLOR,
} from './panelRenderer.js';
import { PaymentCurrency, ProductCode, StoreDatabase } from './storeDb.js';
import {
  resolveOrCreateSyncSecret,
  startRemoteSyncServer,
  SyncServerHandle,
} from './syncServer.js';

const config: BotConfig = loadConfig();
const store = new StoreDatabase(config.dbPath);
let lastObservedFreshStock: number | null = null;
let syncServerHandle: SyncServerHandle | null = null;
const syncApiSecret = resolveOrCreateSyncSecret(store, config.syncApiSecret);

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

const slashCommands = [
  new SlashCommandBuilder()
    .setName('panel')
    .setDescription('Send or refresh the live vending panel in #instant-buy & #live-stock')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('restock')
    .setDescription('Add Fresh Global Cookie stock (upload .txt file or paste lines)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addAttachmentOption((opt) =>
      opt.setName('file').setDescription('.txt file containing stock lines (1 line = 1 item)').setRequired(false)
    )
    .addStringOption((opt) =>
      opt.setName('lines').setDescription('Or paste stock lines directly (1 line = 1 item)').setRequired(false)
    )
    .addBooleanOption((opt) =>
      opt.setName('ping').setDescription('Send @Restock Ping notification in #restock-alert? (default: true)').setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('clearstock')
    .setDescription('Remove available Fresh Global Cookie stock (all or specific amount)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addIntegerOption((opt) =>
      opt
        .setName('amount')
        .setDescription('Number of available items to remove (leave empty to clear ALL available stock)')
        .setRequired(false)
        .setMinValue(1)
    )
    .addBooleanOption((opt) =>
      opt
        .setName('backup')
        .setDescription('Attach removed lines as a .txt backup file? (default: false)')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('setprice')
    .setDescription('Update USDT (BEP20) & LTC unit prices for Fresh Global Cookie')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addNumberOption((opt) =>
      opt.setName('usdt').setDescription('Price per unit in USDT (BEP20), e.g. 0.017').setRequired(true).setMinValue(0.0001)
    )
    .addNumberOption((opt) =>
      opt.setName('ltc').setDescription('Price per unit in LTC, e.g. 0.00039').setRequired(true).setMinValue(0.000001)
    ),

  new SlashCommandBuilder()
    .setName('setwallet')
    .setDescription('Set the store deposit wallet for USDT (BEP20), LTC, or Binance Pay (UID)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((opt) =>
      opt
        .setName('currency')
        .setDescription('Payment method')
        .setRequired(true)
        .addChoices(
          { name: '💵 USDT (BEP20 / BSC)', value: 'USDT_BEP20' },
          { name: '🪙 LTC (Litecoin Mainnet)', value: 'LTC' },
          { name: '🟡 Binance Pay (Binance ID / UID)', value: 'BINANCE_PAY' }
        )
    )
    .addStringOption((opt) =>
      opt.setName('address').setDescription('Deposit wallet address or Binance ID (UID)').setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('stats')
    .setDescription('View live stock, total delivered, and USDT & LTC revenue stats')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('order')
    .setDescription('Look up an order by Order ID (KZX-...) or TXID')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((opt) =>
      opt.setName('query').setDescription('Order ID or TXID').setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('replace')
    .setDescription('Send warranty replacement Fresh Global Cookie directly to a buyer DM')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addUserOption((opt) =>
      opt.setName('user').setDescription('Member receiving the replacement').setRequired(true)
    )
    .addIntegerOption((opt) =>
      opt.setName('quantity').setDescription('Replacement quantity (default 1, unlimited)').setRequired(false).setMinValue(1)
    )
    .addStringOption((opt) =>
      opt.setName('reason').setDescription('Warranty reason (e.g. facelock / captchalock)').setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('setup-info')
    .setDescription('Update info embeds in #payment-methods, #how-to-buy, #claim-guide & #open-ticket')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('sync-info')
    .setDescription('Show Multi-VPS Remote Sync API port & secret key for connecting VPS #2 / #3')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('setbinance')
    .setDescription('Configure Binance Read-Only API for instant Off-chain / Internal transfer verification')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((opt) =>
      opt.setName('api_key').setDescription('Binance API Key (Enable Reading ONLY!)').setRequired(true)
    )
    .addStringOption((opt) =>
      opt.setName('api_secret').setDescription('Binance API Secret (Enable Reading ONLY!)').setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('approve')
    .setDescription('Manually approve a pending order and deliver stock immediately to buyer DM')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((opt) =>
      opt.setName('order_id').setDescription('Pending Order ID (e.g. KZX-A1B2C3)').setRequired(true)
    )
    .addStringOption((opt) =>
      opt.setName('reference').setDescription('Transfer reference / Off-chain ID (optional)').setRequired(false)
    ),
];

function isStaffMember(member: GuildMember | null): boolean {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  if (config.roles.owner && member.roles.cache.has(config.roles.owner)) return true;
  if (config.roles.mod && member.roles.cache.has(config.roles.mod)) return true;
  return false;
}

async function fetchTextChannel(channelId: string): Promise<TextChannel | null> {
  if (!channelId) return null;
  try {
    const ch = await client.channels.fetch(channelId);
    if (ch && ch.type === ChannelType.GuildText) return ch as TextChannel;
  } catch {
    // channel missing or inaccessible
  }
  return null;
}

async function upsertPersistentMessage(params: {
  channelId: string;
  settingKey: string;
  payload: { embeds: EmbedBuilder[]; components?: ActionRowBuilder<ButtonBuilder>[] };
  forceNew?: boolean;
}): Promise<boolean> {
  const channel = await fetchTextChannel(params.channelId);
  if (!channel) return false;

  const existingMsgId = !params.forceNew ? store.getSetting(params.settingKey) : null;
  if (existingMsgId) {
    try {
      const msg = await channel.messages.fetch(existingMsgId);
      await msg.edit(params.payload);
      return true;
    } catch {
      // message deleted; check recent bot messages below
    }
  }

  if (!params.forceNew && client.user) {
    try {
      const recent = await channel.messages.fetch({ limit: 10 });
      const ownMsg = recent.find((m) => m.author.id === client.user?.id);
      if (ownMsg) {
        await ownMsg.edit(params.payload);
        store.setSetting(params.settingKey, ownMsg.id);
        return true;
      }
    } catch {
      // fallback to sending a fresh message
    }
  }

  const sent = await channel.send(params.payload);
  store.setSetting(params.settingKey, sent.id);
  return true;
}

async function refreshStorePanels(forceNew = false): Promise<{ instantBuyOk: boolean; liveStockOk: boolean }> {
  const products = store.getProducts();
  const fresh = products.find((p) => p.code === 'fresh');
  if (fresh) {
    lastObservedFreshStock = fresh.availableStock;
  }

  const panelPayload = buildStorePanelMessage({
    brandName: config.brandName,
    products,
    ticketChannelId: config.channels.openTicket,
    paymentChannelId: config.channels.paymentMethods,
  });
  const liveStockEmbed = buildLiveStockEmbed({
    brandName: config.brandName,
    products,
    instantBuyChannelId: config.channels.instantBuy,
  });

  const [instantBuyOk, liveStockOk] = await Promise.all([
    upsertPersistentMessage({
      channelId: config.channels.instantBuy,
      settingKey: 'panel_message_id',
      payload: panelPayload,
      forceNew,
    }),
    upsertPersistentMessage({
      channelId: config.channels.liveStock,
      settingKey: 'live_stock_message_id',
      payload: { embeds: [liveStockEmbed] },
      forceNew,
    }),
  ]);

  return { instantBuyOk, liveStockOk };
}

async function sendLowStockAlertIfNeeded(productCode: ProductCode): Promise<void> {
  const prod = store.getProduct(productCode);
  if (!prod) return;
  if (prod.availableStock > 10) return;

  const ch = await fetchTextChannel(config.channels.stockAlerts);
  if (!ch) return;

  const isZero = prod.availableStock === 0;
  const embed = new EmbedBuilder()
    .setColor(isZero ? 0xef4444 : 0xf59e0b)
    .setTitle(isZero ? `🚨 OUT OF STOCK — ${prod.emoji} ${prod.name}` : `⚠️ Low Stock Warning — ${prod.emoji} ${prod.name}`)
    .setDescription(
      `Remaining **${prod.name}** stock: **${prod.availableStock}** (reserved: ${prod.reservedStock}).\nRun \`/restock\` in <#${config.channels.adminCommands}> to refill inventory.`
    )
    .setTimestamp();

  await ch.send({ embeds: [embed] }).catch(() => {});
}

async function handleSlashCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  const member = interaction.member instanceof GuildMember ? interaction.member : null;
  if (!isStaffMember(member)) {
    await interaction.reply({
      content: '❌ This command is restricted to Owners / Admins.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  switch (interaction.commandName) {
    case 'panel': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const res = await refreshStorePanels(false);
      await interaction.editReply(
        `✅ Store panels refreshed!\n• <#${config.channels.instantBuy}>: ${res.instantBuyOk ? 'OK' : 'Failed'}\n• <#${config.channels.liveStock}>: ${res.liveStockOk ? 'OK' : 'Failed'}`
      );
      return;
    }

    case 'restock': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const productCode: ProductCode = 'fresh';
      const file = interaction.options.getAttachment('file');
      const inlineLines = interaction.options.getString('lines') || '';
      const shouldPing = interaction.options.getBoolean('ping') ?? true;

      let rawText = inlineLines;
      if (file) {
        const res = await fetch(file.url);
        if (!res.ok) {
          await interaction.editReply(`❌ Failed to download attachment (HTTP ${res.status}).`);
          return;
        }
        rawText = `${rawText}\n${await res.text()}`;
      }

      const parsedLines = rawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

      if (parsedLines.length === 0) {
        await interaction.editReply('❌ No stock lines provided. Upload a `.txt` file or pass the `lines` option.');
        return;
      }

      const result = store.addStock(productCode, parsedLines);
      await refreshStorePanels(false);

      const prod = store.getProduct(productCode)!;
      if (shouldPing && result.added > 0) {
        const alertCh = await fetchTextChannel(config.channels.restockAlert);
        if (alertCh) {
          const pingMention = config.roles.restockPing ? `<@&${config.roles.restockPing}>` : '';
          const embed = new EmbedBuilder()
            .setColor(0x10b981)
            .setTitle(`🔔 RESTOCKED — ${prod.emoji} ${prod.name}`)
            .setDescription(
              [
                `Fresh inventory just dropped (**+${result.added.toLocaleString('en-US')}** items added)!`,
                `• **Total Available:** \`${result.totalAvailable.toLocaleString('en-US')}\``,
                `• **Unit Price:** \`${prod.priceUsdt} USDT (BEP20)\` • \`${prod.priceLtc} LTC\``,
                '',
                `🛒 Buy instantly now in <#${config.channels.instantBuy}>!`,
              ].join('\n')
            )
            .setTimestamp();
          await alertCh
            .send({
              content: pingMention || undefined,
              embeds: [embed],
            })
            .catch(() => {});
        }
      }

      await interaction.editReply(
        `✅ Restocked **${prod.emoji} ${prod.name}**!\n• Added: **+${result.added}**\n• Duplicates skipped: **${result.duplicates}**\n• Total available now: **${result.totalAvailable}**`
      );
      return;
    }

    case 'clearstock': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const amount = interaction.options.getInteger('amount') ?? undefined;
      const sendBackup = interaction.options.getBoolean('backup') ?? false;

      const res = store.clearStock('fresh', amount);
      await refreshStorePanels(false);

      if (res.removedCount === 0) {
        await interaction.editReply('ℹ️ No available stock to remove (current stock is already `0`).');
        return;
      }

      const summary = `🗑️ Removed **${res.removedCount.toLocaleString('en-US')}** available Fresh Global Cookie item(s).\n• Remaining available stock: **${res.remainingAvailable.toLocaleString('en-US')}**\n• Live panels updated automatically.`;
      if (sendBackup) {
        await interaction.editReply({
          content: summary,
          files: [
            new AttachmentBuilder(Buffer.from(res.removedItems.join('\n'), 'utf8'), {
              name: `removed-stock-backup-${Date.now()}.txt`,
            }),
          ],
        });
      } else {
        await interaction.editReply(summary);
      }
      return;
    }

    case 'setprice': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const productCode: ProductCode = 'fresh';
      const usdt = interaction.options.getNumber('usdt', true);
      const ltc = interaction.options.getNumber('ltc', true);

      const updated = store.updateProductPrice(productCode, usdt, ltc);
      await refreshStorePanels(false);
      await interaction.editReply(
        `✅ Updated **${updated.emoji} ${updated.name}** pricing to **${updated.priceUsdt} USDT (BEP20)** & **${updated.priceLtc} LTC**. Live panels refreshed.`
      );
      return;
    }

    case 'setwallet': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const currency = interaction.options.getString('currency', true) as PaymentCurrency;
      const address = interaction.options.getString('address', true).trim();

      if (currency === 'USDT_BEP20' && !/^0x[0-9a-fA-F]{40}$/.test(address)) {
        await interaction.editReply(
          '❌ Invalid BEP20 wallet format! Must start with `0x` followed by 40 hex characters.'
        );
        return;
      }
      if (currency === 'LTC' && !/^(ltc1[a-z0-9]{25,90}|[LM3][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(address)) {
        await interaction.editReply(
          '❌ Invalid Litecoin address format! Must start with `ltc1...`, `L...`, or `M...`.'
        );
        return;
      }
      if (currency === 'BINANCE_PAY' && !/^(\d{6,20}|[^\s@]+@[^\s@]+\.[^\s@]+)$/.test(address)) {
        await interaction.editReply(
          '❌ Invalid Binance Pay ID! Enter your numeric **Binance ID (UID)** (e.g. `123456789`) or Binance email.'
        );
        return;
      }

      store.setWallet(currency, address);
      await upsertPersistentMessage({
        channelId: config.channels.paymentMethods,
        settingKey: 'payment_methods_message_id',
        payload: {
          embeds: [
            buildPaymentMethodsEmbed({
              brandName: config.brandName,
              usdtWallet: store.getWallet('USDT_BEP20', config.wallets.usdtBep20),
              ltcWallet: store.getWallet('LTC', config.wallets.ltc),
              binancePayId: store.getWallet('BINANCE_PAY', config.wallets.binancePay),
              minLtcConfirmations: config.minLtcConfirmations,
              instantBuyChannelId: config.channels.instantBuy,
            }),
          ],
        },
      }).catch(() => {});

      const binanceReady = Boolean(
        (store.getSetting('binance_api_key') || config.binanceApiKey) &&
          (store.getSetting('binance_api_secret') || config.binanceApiSecret)
      );
      const extraNote =
        currency === 'BINANCE_PAY' && !binanceReady
          ? '\n⚠️ Remember to run `/setbinance` with your Read-Only Binance API Key & Secret so Binance Pay orders verify automatically!'
          : '';

      await interaction.editReply(
        `✅ **${formatCurrencyName(currency)}** deposit destination updated to:\n\`\`\`\n${address}\n\`\`\`${extraNote}`
      );
      return;
    }

    case 'stats': {
      const stats = store.getStats();
      const usdtWallet = store.getWallet('USDT_BEP20', config.wallets.usdtBep20);
      const ltcWallet = store.getWallet('LTC', config.wallets.ltc);
      const binancePayId = store.getWallet('BINANCE_PAY', config.wallets.binancePay);
      const binanceApiReady = Boolean(
        (store.getSetting('binance_api_key') || config.binanceApiKey) &&
          (store.getSetting('binance_api_secret') || config.binanceApiSecret)
      );

      const prodLines = stats.products.map(
        (p) =>
          `${p.emoji} **${p.name}** — Stock: \`${p.availableStock}\` (Reserved: \`${p.reservedStock}\`) | Delivered: \`${p.soldCount}\` | Price: \`${p.priceUsdt} USDT\` / \`${p.priceLtc} LTC\``
      );

      const embed = new EmbedBuilder()
        .setColor(PANEL_ACCENT_COLOR)
        .setTitle(`📊 ${config.brandName} — Store Statistics`)
        .setDescription(prodLines.join('\n'))
        .addFields(
          { name: '✅ Completed Orders', value: `\`${stats.completedOrders}\``, inline: true },
          { name: '⏳ Pending Orders', value: `\`${stats.pendingOrders}\``, inline: true },
          {
            name: '💰 Total Revenue',
            value: `\`${stats.totalUsdtRevenue} USDT\`\n\`${stats.totalLtcRevenue} LTC\``,
            inline: true,
          },
          {
            name: '📥 Active Deposit Destinations',
            value: [
              `• **USDT (BEP20):** \`${usdtWallet || 'NOT SET'}\``,
              `• **LTC:** \`${ltcWallet || 'NOT SET'}\``,
              `• **Binance Pay (UID):** \`${binancePayId || 'NOT SET'}\` *(API: ${binanceApiReady ? '✅ Connected' : '❌ Not set'})*`,
            ].join('\n'),
            inline: false,
          }
        )
        .setTimestamp();

      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      return;
    }

    case 'order': {
      const query = interaction.options.getString('query', true).trim();
      const order = store.getOrderById(query) ?? store.getOrderByTxid(query);
      if (!order) {
        await interaction.reply({
          content: `❌ Order or TXID \`${query}\` not found.`,
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const embed = new EmbedBuilder()
        .setColor(order.status === 'COMPLETED' ? 0x10b981 : 0xf59e0b)
        .setTitle(`🔎 Order Lookup • \`${order.id}\``)
        .addFields(
          { name: 'Buyer', value: `<@${order.userId}> (\`${order.username}\`)`, inline: true },
          { name: 'Product', value: `${order.quantity}x \`${order.productCode}\``, inline: true },
          { name: 'Status', value: `\`${order.status}\``, inline: true },
          { name: 'Payment', value: `${formatCurrencyName(order.currency)}`, inline: true },
          {
            name: 'Amount',
            value: `Expected: \`${order.expectedAmount}\`\nReceived: \`${order.amountReceived ?? '-'}\``,
            inline: true,
          },
          {
            name: 'TXID',
            value: order.txid
              ? `[\`${order.txid.slice(0, 18)}...\`](${getExplorerUrl(order.currency, order.txid)})`
              : '-',
            inline: false,
          }
        )
        .setTimestamp(new Date(order.createdAt));

      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      return;
    }

    case 'replace': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const targetUser = interaction.options.getUser('user', true);
      const productCode: ProductCode = 'fresh';
      const qty = interaction.options.getInteger('quantity') ?? 1;
      const reason = interaction.options.getString('reason') || 'Warranty replacement';

      let items: string[];
      try {
        items = store.takeReplacementStock({
          productCode,
          quantity: qty,
          targetUserId: targetUser.id,
        });
      } catch (err) {
        await interaction.editReply(`❌ ${err instanceof Error ? err.message : String(err)}`);
        return;
      }

      await refreshStorePanels(false);
      await sendLowStockAlertIfNeeded(productCode);

      const attachment = new AttachmentBuilder(Buffer.from(items.join('\n'), 'utf8'), {
        name: `replacement-${productCode}-${Date.now()}.txt`,
      });

      let dmSent = false;
      try {
        await targetUser.send({
          content: `☑️ **Warranty Replacement — ${config.brandName}**\nHere is your **${items.length}x Fresh Global Cookie** replacement (Reason: ${reason}).`,
          files: [attachment],
        });
        dmSent = true;
      } catch {
        dmSent = false;
      }

      const auditCh = await fetchTextChannel(config.channels.paymentAudit);
      if (auditCh) {
        const embed = new EmbedBuilder()
          .setColor(0x38bdf8)
          .setTitle('🔁 Warranty Replacement Issued')
          .addFields(
            { name: 'Admin', value: `<@${interaction.user.id}>`, inline: true },
            { name: 'Recipient', value: `<@${targetUser.id}>`, inline: true },
            { name: 'Product', value: `${items.length}x Fresh Global Cookie`, inline: true },
            { name: 'Reason', value: reason, inline: false },
            { name: 'DM Delivered', value: dmSent ? '✅ Yes' : '⚠️ DM Closed', inline: true }
          )
          .setTimestamp();
        await auditCh.send({ embeds: [embed] }).catch(() => {});
      }

      if (dmSent) {
        await interaction.editReply(
          `✅ Sent **${items.length}x Fresh Global Cookie** replacement directly to <@${targetUser.id}>'s DM.`
        );
      } else {
        await interaction.editReply({
          content: `⚠️ <@${targetUser.id}> has DMs closed! Here is the replacement file so you can deliver it in their ticket:`,
          files: [
            new AttachmentBuilder(Buffer.from(items.join('\n'), 'utf8'), {
              name: `replacement-${productCode}-manual.txt`,
            }),
          ],
        });
      }
      return;
    }

    case 'setup-info': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const payCh = await fetchTextChannel(config.channels.paymentMethods);
      if (payCh) {
        await payCh
          .setTopic('Accepted Crypto: USDT (BEP20 / BSC) & Litecoin (LTC) — Direct On-Chain TXID Verification')
          .catch(() => {});
      }
      const htbCh = await fetchTextChannel(config.channels.howToBuy);
      if (htbCh) {
        await htbCh
          .setTopic('Step-by-step guide for automated USDT (BEP20) & LTC checkout')
          .catch(() => {});
      }
      const stockCh = await fetchTextChannel(config.channels.liveStock);
      if (stockCh) {
        await stockCh
          .setTopic('Live stock monitor for Fresh Global Cookie')
          .catch(() => {});
      }

      await Promise.all([
        upsertPersistentMessage({
          channelId: config.channels.paymentMethods,
          settingKey: 'payment_methods_message_id',
          payload: {
            embeds: [
              buildPaymentMethodsEmbed({
                brandName: config.brandName,
                usdtWallet: store.getWallet('USDT_BEP20', config.wallets.usdtBep20),
                ltcWallet: store.getWallet('LTC', config.wallets.ltc),
                binancePayId: store.getWallet('BINANCE_PAY', config.wallets.binancePay),
                minLtcConfirmations: config.minLtcConfirmations,
                instantBuyChannelId: config.channels.instantBuy,
              }),
            ],
          },
        }),
        upsertPersistentMessage({
          channelId: config.channels.howToBuy,
          settingKey: 'how_to_buy_message_id',
          payload: {
            embeds: [
              buildHowToBuyEmbed({
                brandName: config.brandName,
                instantBuyChannelId: config.channels.instantBuy,
                paymentChannelId: config.channels.paymentMethods,
                ticketChannelId: config.channels.openTicket,
              }),
            ],
          },
        }),
        upsertPersistentMessage({
          channelId: config.channels.claimGuide,
          settingKey: 'claim_guide_message_id',
          payload: {
            embeds: [
              buildClaimGuideEmbed({
                brandName: config.brandName,
                ticketChannelId: config.channels.openTicket,
              }),
            ],
          },
        }),
        upsertPersistentMessage({
          channelId: config.channels.openTicket,
          settingKey: 'ticket_panel_message_id',
          payload: buildTicketPanelMessage(config.brandName),
        }),
      ]);

      await refreshStorePanels(false);
      await interaction.editReply(
        '✅ All info channels (`#payment-methods`, `#how-to-buy`, `#claim-guide`, `#open-ticket`) and live vending panels have been updated!'
      );
      return;
    }

    case 'sync-info': {
      const port = syncServerHandle?.port ?? config.syncApiPort;
      const embed = new EmbedBuilder()
        .setColor(PANEL_ACCENT_COLOR)
        .setTitle('🔗 Multi-VPS Remote Sync API')
        .setDescription(
          'Use these credentials in RAGE (**Stock Akun Discord → Pengaturan Multi-VPS**) on VPS #2 / VPS #3 to auto-deposit every 20 minutes into this bot.'
        )
        .addFields(
          {
            name: '🌐 Local / Direct URL',
            value: `\`http://<IP_VPS_1>:${port}/api/restock\``,
            inline: false,
          },
          {
            name: '☁️ Or via Cloudflare Tunnel (No Port Forwarding)',
            value: `Run on this VPS:\n\`\`\`\ncloudflared tunnel --url http://127.0.0.1:${port}\n\`\`\`\nThen paste \`https://<tunnel-domain>/api/restock\` into VPS #2.`,
            inline: false,
          },
          {
            name: '🔑 Sync Secret Key (Keep Private!)',
            value: `\`\`\`\n${syncApiSecret}\n\`\`\``,
            inline: false,
          }
        )
        .setTimestamp();

      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      return;
    }

    case 'setbinance': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const apiKey = interaction.options.getString('api_key', true).trim();
      const apiSecret = interaction.options.getString('api_secret', true).trim();

      try {
        const deposits = await fetchBinanceDeposits({
          apiKey,
          apiSecret,
          limit: 1,
        });
        let payStatus = '✅ Binance Pay History OK';
        try {
          await fetchBinancePayTransactions({ apiKey, apiSecret, limit: 1 });
        } catch (payErr) {
          payStatus = `⚠️ Binance Pay API note: ${payErr instanceof Error ? payErr.message : String(payErr)}`;
        }
        store.setSetting('binance_api_key', apiKey);
        store.setSetting('binance_api_secret', apiSecret);
        await interaction.editReply(
          `✅ **Binance Read-Only API Connected!**\n• Off-chain Deposit History: ✅ OK (${deposits.length} recent sample checked)\n• ${payStatus}\n• Buyers can now auto-verify **Binance Off-chain IDs** & **Binance Pay (0 Fee)** in ~2 seconds! (Set your Binance UID with \`/setwallet currency:Binance Pay address:<UID>\`).`
        );
      } catch (err) {
        await interaction.editReply(
          `❌ **Failed to connect to Binance API:**\n\`${err instanceof Error ? err.message : String(err)}\`\n\nMake sure **Enable Reading** is checked (and if IP Restriction is enabled on Binance, add this VPS IP).`
        );
      }
      return;
    }

    case 'approve': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const orderId = interaction.options.getString('order_id', true).trim().toUpperCase();
      const rawRef = interaction.options.getString('reference')?.trim() || `manual_${Date.now()}`;
      const manualClaimKey = `manual:${rawRef.toLowerCase().replace(/\s+/g, '_')}`;

      const order = store.getOrderById(orderId);
      if (!order) {
        await interaction.editReply(`❌ Order \`${orderId}\` not found.`);
        return;
      }

      let completed;
      try {
        completed = store.completeOrderWithTxid({
          orderId: order.id,
          txid: manualClaimKey,
          amountReceived: order.expectedAmount,
        });
      } catch (err) {
        await interaction.editReply(`❌ ${err instanceof Error ? err.message : String(err)}`);
        return;
      }

      const product = store.getProduct(order.productCode)!;
      const fileContent = completed.items.join('\n');
      const fileName = `${config.brandName.toLowerCase()}-${order.productCode}-${order.id}.txt`;

      let dmDelivered = false;
      try {
        const buyerUser = await client.users.fetch(order.userId);
        await buyerUser.send({
          content: `✅ **Order \`${order.id}\` Approved — ${config.brandName}**\nHere is your **${order.quantity}x ${product.emoji} ${product.name}** (Ref: \`${rawRef}\`).`,
          files: [new AttachmentBuilder(Buffer.from(fileContent, 'utf8'), { name: fileName })],
        });
        dmDelivered = true;
      } catch {
        dmDelivered = false;
      }

      // Grant Customer & Bulk Buyer roles
      if (interaction.guild) {
        const buyerMember = await interaction.guild.members.fetch(order.userId).catch(() => null);
        if (buyerMember) {
          if (config.roles.customer) await buyerMember.roles.add(config.roles.customer).catch(() => {});
          if (config.roles.bulkBuyer && order.quantity >= config.bulkBuyerMinQty) {
            await buyerMember.roles.add(config.roles.bulkBuyer).catch(() => {});
          }
        }
      }

      // Public + Audit logs
      const pubLogCh = await fetchTextChannel(config.channels.purchaseLogs);
      if (pubLogCh) {
        const pubEmbed = new EmbedBuilder()
          .setColor(0x10b981)
          .setTitle('🧾 New Completed Purchase')
          .addFields(
            { name: 'Buyer', value: `<@${order.userId}>`, inline: true },
            { name: 'Product', value: `${order.quantity}x ${product.emoji} ${product.name}`, inline: true },
            { name: 'Paid', value: `\`${order.expectedAmount} ${formatCurrencyName(order.currency)}\``, inline: true }
          )
          .setFooter({ text: `Order ${order.id} • ${config.brandName} 24/7` })
          .setTimestamp();
        await pubLogCh.send({ embeds: [pubEmbed] }).catch(() => {});
      }

      const auditCh = await fetchTextChannel(config.channels.paymentAudit);
      if (auditCh) {
        const auditEmbed = new EmbedBuilder()
          .setColor(0x38bdf8)
          .setTitle(`✅ Manual Order Approval — \`${order.id}\``)
          .addFields(
            { name: 'Approved By', value: `<@${interaction.user.id}>`, inline: true },
            { name: 'Buyer', value: `<@${order.userId}>`, inline: true },
            { name: 'Product', value: `${order.quantity}x ${product.name}`, inline: true },
            { name: 'Reference', value: `\`${rawRef}\``, inline: false },
            { name: 'DM Status', value: dmDelivered ? '✅ Delivered to DM' : '⚠️ DM Closed', inline: true }
          )
          .setTimestamp();
        await auditCh.send({ embeds: [auditEmbed] }).catch(() => {});
      }

      await refreshStorePanels(false).catch(() => {});
      await sendLowStockAlertIfNeeded(order.productCode).catch(() => {});

      if (dmDelivered) {
        await interaction.editReply(
          `✅ Order \`${order.id}\` approved! **${order.quantity}x ${product.name}** delivered to <@${order.userId}>'s DM.`
        );
      } else {
        await interaction.editReply({
          content: `✅ Order \`${order.id}\` approved, but <@${order.userId}>'s DMs are closed! Deliver this file manually:`,
          files: [new AttachmentBuilder(Buffer.from(fileContent, 'utf8'), { name: fileName })],
        });
      }
      return;
    }
  }
}

async function handleButtonInteraction(interaction: ButtonInteraction): Promise<void> {
  const id = interaction.customId;

  // 1. Toggle Restock Ping role
  if (id === 'toggle:restock_ping') {
    const member = interaction.member instanceof GuildMember ? interaction.member : null;
    if (!member || !config.roles.restockPing) {
      await interaction.reply({
        content: '❌ Restock Ping role is not configured.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    try {
      if (member.roles.cache.has(config.roles.restockPing)) {
        await member.roles.remove(config.roles.restockPing);
        await interaction.reply({
          content: '🔕 **Restock Alert** notifications turned off.',
          flags: MessageFlags.Ephemeral,
        });
      } else {
        await member.roles.add(config.roles.restockPing);
        await interaction.reply({
          content: '🔔 **Restock Alert** enabled! You will be pinged as soon as new stock drops.',
          flags: MessageFlags.Ephemeral,
        });
      }
    } catch (err) {
      await interaction.reply({
        content: `❌ Failed to update role: ${err instanceof Error ? err.message : String(err)}`,
        flags: MessageFlags.Ephemeral,
      });
    }
    return;
  }

  // 2. Buy Now button -> choose USDT BEP20 or LTC
  if (id === 'buy:fresh') {
    const productCode: ProductCode = 'fresh';
    const prod = store.getProduct(productCode);
    if (!prod || prod.availableStock <= 0) {
      await refreshStorePanels(false).catch(() => {});
      await interaction.reply({
        content: '❗ Sorry, stock is currently sold out. Click **🔔 Restock Alert** to get pinged on the next drop!',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const usdtWallet = store.getWallet('USDT_BEP20', config.wallets.usdtBep20);
    const ltcWallet = store.getWallet('LTC', config.wallets.ltc);
    const binancePayId = store.getWallet('BINANCE_PAY', config.wallets.binancePay);
    const binanceApiReady = Boolean(
      (store.getSetting('binance_api_key') || config.binanceApiKey) &&
        (store.getSetting('binance_api_secret') || config.binanceApiSecret)
    );
    const showBinancePay = Boolean(binancePayId && binanceApiReady);

    if (!usdtWallet && !ltcWallet && !showBinancePay) {
      await interaction.reply({
        content: '⚠️ Deposit wallets are not configured yet (`/setwallet`). Please try again shortly.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const row = new ActionRowBuilder<ButtonBuilder>();
    if (usdtWallet) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`pay:${productCode}:USDT_BEP20`)
          .setLabel(`USDT (BEP20) • ${prod.priceUsdt}/pcs`)
          .setEmoji('💵')
          .setStyle(ButtonStyle.Success)
      );
    }
    if (ltcWallet) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`pay:${productCode}:LTC`)
          .setLabel(`LTC • ${prod.priceLtc}/pcs`)
          .setEmoji('🪙')
          .setStyle(ButtonStyle.Primary)
      );
    }
    if (showBinancePay) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`pay:${productCode}:BINANCE_PAY`)
          .setLabel(`Binance Pay (0 Fee) • ${prod.priceUsdt}/pcs`)
          .setEmoji('🟡')
          .setStyle(ButtonStyle.Secondary)
      );
    }

    const embed = new EmbedBuilder()
      .setColor(PANEL_ACCENT_COLOR)
      .setTitle(`${prod.emoji} Order ${prod.name}`)
      .setDescription(
        [
          `• **Available Stock:** \`${prod.availableStock.toLocaleString('en-US')}\``,
          `• **Unit Price:** \`${prod.priceUsdt} USDT\` or \`${prod.priceLtc} LTC\``,
          '',
          'Select your preferred payment method below to enter your **Quantity**:',
        ].join('\n')
      );

    await interaction.reply({
      embeds: [embed],
      components: [row],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // 3. Payment Method Selected -> Show Quantity Modal
  if (id.startsWith('pay:')) {
    const [, productCode, currency] = id.split(':') as [string, ProductCode, PaymentCurrency];
    const prod = store.getProduct(productCode);
    if (!prod || prod.availableStock <= 0) {
      await interaction.reply({
        content: '❗ Stock just ran out.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const modal = new ModalBuilder()
      .setCustomId(`qty_modal:${productCode}:${currency}`)
      .setTitle(`Buy ${prod.name} (${formatCurrencyName(currency)})`);

    const qtyInput = new TextInputBuilder()
      .setCustomId('quantity')
      .setLabel(`Quantity (Available: ${prod.availableStock})`)
      .setPlaceholder('Enter a number, e.g. 1 or 10')
      .setValue('1')
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMinLength(1)
      .setMaxLength(9);

    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(qtyInput));
    await interaction.showModal(modal);
    return;
  }

  // 4. Submit TXID Button -> Show TXID Modal
  if (id.startsWith('submit_txid:')) {
    const orderId = id.slice('submit_txid:'.length);
    const order = store.getOrderById(orderId);
    if (!order || order.userId !== interaction.user.id) {
      await interaction.reply({
        content: '❌ Order not found or does not belong to you.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    if (order.status !== 'PENDING') {
      await interaction.reply({
        content: `⚠️ Order \`${order.id}\` is already **${order.status}**.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const modal = new ModalBuilder()
      .setCustomId(`txid_modal:${order.id}`)
      .setTitle(`Submit TXID — ${order.id}`);

    const txidInput = new TextInputBuilder()
      .setCustomId('txid')
      .setLabel(
        order.currency === 'BINANCE_PAY'
          ? 'Binance Pay Order ID / Transaction ID'
          : order.currency === 'USDT_BEP20'
            ? 'TXID / BscScan Link / Binance Off-chain ID'
            : 'LTC TXID / Explorer Link / Binance Off-chain ID'
      )
      .setPlaceholder(
        order.currency === 'BINANCE_PAY'
          ? 'e.g. 345678901234567890 or M_P_...'
          : order.currency === 'USDT_BEP20'
            ? '0x... or Binance Off-chain ID (e.g. 437419340165)'
            : '64-char LTC TXID or Binance Off-chain ID (e.g. 437419340165)'
      )
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMinLength(8)
      .setMaxLength(200);

    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(txidInput));
    await interaction.showModal(modal);
    return;
  }

  // 5. Cancel Order Button
  if (id.startsWith('cancel_order:')) {
    const orderId = id.slice('cancel_order:'.length);
    const cancelled = store.cancelOrder(orderId, interaction.user.id);
    if (!cancelled) {
      await interaction.reply({
        content: `⚠️ Order \`${orderId}\` is no longer active.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    await refreshStorePanels(false).catch(() => {});
    await interaction.update({
      embeds: [
        new EmbedBuilder()
          .setColor(0x64748b)
          .setTitle(`❌ Order \`${orderId}\` Cancelled`)
          .setDescription('Reserved stock has been released back to the store.'),
      ],
      components: [],
    });
    return;
  }

  // 6. Open Support / Warranty Private Thread
  if (id === 'open:support_ticket') {
    const ch = interaction.channel;
    if (!ch || ch.type !== ChannelType.GuildText) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const threadName = `ticket-${interaction.user.username.slice(0, 18)}-${Date.now().toString().slice(-4)}`;
      const thread = await ch.threads.create({
        name: threadName,
        type: ChannelType.PrivateThread,
        autoArchiveDuration: ThreadAutoArchiveDuration.OneDay,
        invitable: false,
      });

      await thread.members.add(interaction.user.id);
      const staffMentions = [
        config.roles.owner ? `<@&${config.roles.owner}>` : '',
        config.roles.mod ? `<@&${config.roles.mod}>` : '',
      ]
        .filter(Boolean)
        .join(' ');

      const closeRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('close:ticket')
          .setLabel('Close Ticket')
          .setEmoji('🔒')
          .setStyle(ButtonStyle.Danger)
      );

      await thread.send({
        content: `Hello <@${interaction.user.id}>! ${staffMentions}`,
        embeds: [
          new EmbedBuilder()
            .setColor(PANEL_ACCENT_COLOR)
            .setTitle('🎫 Support / Warranty Ticket')
            .setDescription(
              [
                'Please share the details of your request below:',
                '• **Order ID:** (`KZX-XXXXXX`)',
                '• **TXID:** (for payment assistance)',
                '• **Proof:** Screenshot or uncut screen recording (required for 2-hour warranty claims)',
              ].join('\n')
            ),
        ],
        components: [closeRow],
      });

      await interaction.editReply(`✅ Private support ticket created: <#${thread.id}>`);
    } catch (err) {
      await interaction.editReply(
        `❌ Failed to create ticket: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    return;
  }

  // 7. Close Ticket Thread
  if (id === 'close:ticket') {
    const ch = interaction.channel;
    if (!ch || !ch.isThread()) return;
    await interaction.reply({ content: '🔒 Ticket closed and archived.' });
    await ch.setLocked(true).catch(() => {});
    await ch.setArchived(true).catch(() => {});
    return;
  }
}

async function handleModalSubmit(interaction: ModalSubmitInteraction): Promise<void> {
  const id = interaction.customId;

  // 1. Quantity Modal -> Create Order & Reserve Stock
  if (id.startsWith('qty_modal:')) {
    const [, productCode, currency] = id.split(':') as [string, ProductCode, PaymentCurrency];
    const rawQty = interaction.fields.getTextInputValue('quantity').trim();
    const qty = Number(rawQty);

    if (!Number.isInteger(qty) || qty < 1) {
      await interaction.reply({
        content: '❌ Please enter a valid whole number (minimum `1`).',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const walletAddress = store.getWallet(
      currency,
      currency === 'USDT_BEP20'
        ? config.wallets.usdtBep20
        : currency === 'LTC'
          ? config.wallets.ltc
          : config.wallets.binancePay
    );
    if (!walletAddress) {
      await interaction.reply({
        content: `⚠️ Deposit wallet for ${formatCurrencyName(currency)} is not configured yet.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    try {
      const order = store.createOrderAndReserve({
        userId: interaction.user.id,
        username: interaction.user.tag || interaction.user.username,
        productCode,
        quantity: qty,
        currency,
        expiryMinutes: config.orderExpiryMinutes,
      });
      const product = store.getProduct(productCode)!;
      await refreshStorePanels(false).catch(() => {});

      const invoice = buildInvoiceMessage({
        order,
        product,
        walletAddress,
        minLtcConfirmations: config.minLtcConfirmations,
      });

      await interaction.reply({
        ...invoice,
        flags: MessageFlags.Ephemeral,
      });
    } catch (err) {
      await interaction.reply({
        content: `❌ ${err instanceof Error ? err.message : String(err)}`,
        flags: MessageFlags.Ephemeral,
      });
    }
    return;
  }

  // 2. TXID Modal -> Verify On-Chain & Deliver Stock
  if (id.startsWith('txid_modal:')) {
    const orderId = id.slice('txid_modal:'.length);
    const rawTxid = interaction.fields.getTextInputValue('txid').trim();

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    store.expireStaleOrders();
    const order = store.getOrderById(orderId);
    if (!order || order.userId !== interaction.user.id) {
      await interaction.editReply('❌ Order not found or does not belong to you.');
      return;
    }
    if (order.status !== 'PENDING') {
      await interaction.editReply(
        `⚠️ Order \`${order.id}\` is already **${order.status}**. If you already transferred funds, please open a ticket in <#${config.channels.openTicket}> with your TXID.`
      );
      return;
    }

    const parsedTx = normalizeClaimKey(rawTxid, order.currency);
    if (!parsedTx) {
      await interaction.editReply(
        `❌ Invalid **${formatCurrencyName(order.currency)}** TXID format. Paste a 64-character transaction hash, explorer link, or Binance Off-chain Transfer ID (e.g. \`437419340165\`).`
      );
      return;
    }

    if (store.isTxidClaimed(parsedTx.claimKey)) {
      await interaction.editReply('❌ This TXID / Transfer ID has already been claimed!');
      return;
    }

    const expectedWallet = store.getWallet(
      order.currency,
      order.currency === 'USDT_BEP20'
        ? config.wallets.usdtBep20
        : order.currency === 'LTC'
          ? config.wallets.ltc
          : config.wallets.binancePay
    );
    const binanceApiKey = store.getSetting('binance_api_key') || config.binanceApiKey;
    const binanceApiSecret = store.getSetting('binance_api_secret') || config.binanceApiSecret;

    let verification;
    try {
      verification = await verifyCryptoTxid({
        currency: order.currency,
        rawTxid,
        expectedWallet,
        expectedAmount: order.expectedAmount,
        minLtcConfirmations: config.minLtcConfirmations,
        maxAgeHours: config.txMaxAgeHours,
        binanceApiKey,
        binanceApiSecret,
      });
    } catch (err) {
      await interaction.editReply(
        `⚠️ Temporary verification network error: ${err instanceof Error ? err.message : String(err)}. Please click **Submit TXID** again in a few seconds.`
      );
      return;
    }

    if (!verification.ok) {
      await interaction.editReply(`❌ **Verification Failed:**\n${verification.error}`);
      return;
    }

    let completed;
    try {
      completed = store.completeOrderWithTxid({
        orderId: order.id,
        txid: verification.normalizedTxid,
        amountReceived: verification.amountReceived,
      });
    } catch (err) {
      await interaction.editReply(`❌ ${err instanceof Error ? err.message : String(err)}`);
      return;
    }

    const product = store.getProduct(order.productCode)!;
    const fileContent = completed.items.join('\n');
    const fileName = `${config.brandName.toLowerCase()}-${order.productCode}-${order.id}.txt`;

    // 1. Deliver to Buyer DM (with ephemeral fallback if DM is closed)
    let dmDelivered = false;
    try {
      const dmEmbed = new EmbedBuilder()
        .setColor(0x10b981)
        .setTitle(`✅ Order Completed — \`${order.id}\``)
        .setDescription(
          [
            `Thank you for purchasing from **${config.brandName}**!`,
            `• **Product:** ${order.quantity}x ${product.emoji} ${product.name}`,
            `• **Paid:** \`${verification.amountReceived} ${formatCurrencyName(order.currency)}\``,
            `• **TXID:** [View on Explorer](${verification.explorerUrl})`,
            '',
            '☑️ **2-hour warranty** against facelock / captchalock (keep screenshot/video proof).',
            '⭐ Feel free to leave a vouch in <#1576799692430254090>!',
          ].join('\n')
        )
        .setTimestamp();

      const previewBlock =
        completed.items.length <= 10 && fileContent.length < 1500
          ? `\`\`\`\n${fileContent}\n\`\`\``
          : '*(Your full order is attached in the `.txt` file below)*';

      await interaction.user.send({
        content: previewBlock,
        embeds: [dmEmbed],
        files: [new AttachmentBuilder(Buffer.from(fileContent, 'utf8'), { name: fileName })],
      });
      dmDelivered = true;
    } catch {
      dmDelivered = false;
    }

    // 2. Grant Customer & Bulk Buyer roles automatically
    const member = interaction.member instanceof GuildMember ? interaction.member : null;
    if (member) {
      if (config.roles.customer) {
        await member.roles.add(config.roles.customer).catch(() => {});
      }
      if (config.roles.bulkBuyer && order.quantity >= config.bulkBuyerMinQty) {
        await member.roles.add(config.roles.bulkBuyer).catch(() => {});
      }
    }

    // 3. Public purchase log in #purchase-logs
    const pubLogCh = await fetchTextChannel(config.channels.purchaseLogs);
    if (pubLogCh) {
      const pubEmbed = new EmbedBuilder()
        .setColor(0x10b981)
        .setTitle('🧾 New Automated Purchase')
        .addFields(
          { name: 'Buyer', value: `<@${order.userId}>`, inline: true },
          { name: 'Product', value: `${order.quantity}x ${product.emoji} ${product.name}`, inline: true },
          {
            name: 'Paid',
            value: `\`${verification.amountReceived} ${formatCurrencyName(order.currency)}\``,
            inline: true,
          }
        )
        .setFooter({ text: `Order ${order.id} • ${config.brandName} 24/7` })
        .setTimestamp();
      await pubLogCh.send({ embeds: [pubEmbed] }).catch(() => {});
    }

    // 4. Private staff audit log in #payment-audit
    const auditCh = await fetchTextChannel(config.channels.paymentAudit);
    if (auditCh) {
      const auditEmbed = new EmbedBuilder()
        .setColor(PANEL_ACCENT_COLOR)
        .setTitle(`💰 Payment Verified — \`${order.id}\``)
        .addFields(
          { name: 'Buyer', value: `<@${order.userId}> (\`${order.username}\`)`, inline: true },
          { name: 'Product', value: `${order.quantity}x ${product.name}`, inline: true },
          {
            name: 'Amount',
            value: `\`${verification.amountReceived}\` / expected \`${order.expectedAmount}\` ${formatCurrencyName(order.currency)}`,
            inline: true,
          },
          {
            name: 'TXID',
            value: `[\`${verification.normalizedTxid}\`](${verification.explorerUrl})`,
            inline: false,
          },
          { name: 'DM Status', value: dmDelivered ? '✅ Delivered to DM' : '⚠️ DM Closed (sent via Ephemeral)', inline: true }
        )
        .setTimestamp();
      await auditCh.send({ embeds: [auditEmbed] }).catch(() => {});
    }

    // 5. Refresh live store panels & check low stock alert
    await refreshStorePanels(false).catch(() => {});
    await sendLowStockAlertIfNeeded(order.productCode).catch(() => {});

    // 6. Final confirmation to buyer
    if (dmDelivered) {
      await interaction.editReply(
        `✅ **Payment Verified!**\n• Order: \`${order.id}\`\n• Received: **${verification.amountReceived} ${formatCurrencyName(order.currency)}**\n• **${order.quantity}x ${product.name}** has been delivered to your **Discord DM**!\n• Your **🛍️ Customer** role is now active — feel free to vouch in <#1576799692430254090>.`
      );
    } else {
      await interaction.editReply({
        content: `✅ **Payment Verified!** (Order \`${order.id}\`)\n⚠️ Your Discord DMs are closed, so your order file has been delivered privately right here (only visible to you):`,
        files: [new AttachmentBuilder(Buffer.from(fileContent, 'utf8'), { name: fileName })],
      });
    }
  }
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`[BOT] Logged in as ${readyClient.user.tag} (${readyClient.user.id})`);

  const rest = new REST({ version: '10' }).setToken(config.botToken);
  try {
    await rest.put(Routes.applicationGuildCommands(readyClient.user.id, config.guildId), {
      body: slashCommands.map((c) => c.toJSON()),
    });
    console.log(`[BOT] Registered ${slashCommands.length} slash commands for guild ${config.guildId}`);
  } catch (err) {
    console.error('[BOT] Failed to register slash commands:', err);
  }

  try {
    const res = await refreshStorePanels(false);
    console.log('[BOT] Store panels synced:', res);
  } catch (err) {
    console.error('[BOT] Initial panel sync error:', err);
  }

  if (config.syncApiPort > 0) {
    try {
      syncServerHandle = await startRemoteSyncServer({
        store,
        brandName: config.brandName,
        port: config.syncApiPort,
        secret: syncApiSecret,
        onRestocked: async ({ added, totalAvailable, sourceName, ping }) => {
          console.log(
            `[REMOTE-SYNC] +${added} Fresh Global Cookie received from ${sourceName} (total: ${totalAvailable})`
          );
          await refreshStorePanels(false);
          if (ping) {
            const prod = store.getProduct('fresh');
            const alertCh = await fetchTextChannel(config.channels.restockAlert);
            if (prod && alertCh) {
              const pingMention = config.roles.restockPing ? `<@&${config.roles.restockPing}>` : '';
              const embed = new EmbedBuilder()
                .setColor(0x10b981)
                .setTitle(`🔔 RESTOCKED — ${prod.emoji} ${prod.name}`)
                .setDescription(
                  [
                    `Fresh inventory just dropped (**+${added.toLocaleString('en-US')}** items added)!`,
                    `• **Total Available:** \`${totalAvailable.toLocaleString('en-US')}\``,
                    `• **Unit Price:** \`${prod.priceUsdt} USDT (BEP20)\` • \`${prod.priceLtc} LTC\``,
                    '',
                    `🛒 Buy instantly now in <#${config.channels.instantBuy}>!`,
                  ].join('\n')
                )
                .setTimestamp();
              await alertCh
                .send({ content: pingMention || undefined, embeds: [embed] })
                .catch(() => {});
            }
          }
        },
        onStockRemoved: async ({ removedCount, remainingAvailable }) => {
          console.log(
            `[REMOTE-SYNC] -${removedCount} Fresh Global Cookie removed by RAGE take (remaining: ${remainingAvailable})`
          );
          await refreshStorePanels(false);
        },
      });
      console.log(
        `[SYNC-API] Listening on http://0.0.0.0:${syncServerHandle.port}/api/restock (Run /sync-info in Discord to view Secret Key)`
      );
    } catch (err) {
      console.error('[SYNC-API] Failed to start remote sync server:', err);
    }
  }

  setInterval(async () => {
    try {
      const expired = store.expireStaleOrders();
      const prod = store.getProduct('fresh');
      const currentStock = prod?.availableStock ?? 0;

      if (expired > 0) {
        console.log(`[SWEEPER] Released stock from ${expired} expired order(s)`);
        await refreshStorePanels(false);
        return;
      }

      // Detect external stock deposits (e.g. RAGE 20-minute auto-deposit)
      if (lastObservedFreshStock !== null && currentStock !== lastObservedFreshStock) {
        const addedDelta = currentStock - lastObservedFreshStock;
        console.log(
          `[WATCHER] Detected external stock change (${lastObservedFreshStock} -> ${currentStock}); refreshing Discord panels...`
        );
        await refreshStorePanels(false);

        if (addedDelta > 0 && prod) {
          const alertCh = await fetchTextChannel(config.channels.restockAlert);
          if (alertCh) {
            const pingMention = config.roles.restockPing ? `<@&${config.roles.restockPing}>` : '';
            const embed = new EmbedBuilder()
              .setColor(0x10b981)
              .setTitle(`🔔 RESTOCKED — ${prod.emoji} ${prod.name}`)
              .setDescription(
                [
                  `Fresh inventory just dropped (**+${addedDelta.toLocaleString('en-US')}** items added)!`,
                  `• **Total Available:** \`${currentStock.toLocaleString('en-US')}\``,
                  `• **Unit Price:** \`${prod.priceUsdt} USDT (BEP20)\` • \`${prod.priceLtc} LTC\``,
                  '',
                  `🛒 Buy instantly now in <#${config.channels.instantBuy}>!`,
                ].join('\n')
              )
              .setTimestamp();
            await alertCh
              .send({
                content: pingMention || undefined,
                embeds: [embed],
              })
              .catch(() => {});
          }
        }
      }
    } catch (err) {
      console.error('[SWEEPER] Error:', err);
    }
  }, 15_000);
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      await handleSlashCommand(interaction);
    } else if (interaction.isButton()) {
      await handleButtonInteraction(interaction);
    } else if (interaction.isModalSubmit()) {
      await handleModalSubmit(interaction);
    }
  } catch (err) {
    console.error('[BOT] Interaction error:', err);
    const msg = `❌ Error: ${err instanceof Error ? err.message : String(err)}`;
    if (interaction.isRepliable()) {
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply(msg).catch(() => {});
      } else {
        await interaction.reply({ content: msg, flags: MessageFlags.Ephemeral }).catch(() => {});
      }
    }
  }
});

process.on('SIGINT', async () => {
  if (syncServerHandle) await syncServerHandle.close().catch(() => {});
  store.close();
  client.destroy();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  if (syncServerHandle) await syncServerHandle.close().catch(() => {});
  store.close();
  client.destroy();
  process.exit(0);
});

client.login(config.botToken);
