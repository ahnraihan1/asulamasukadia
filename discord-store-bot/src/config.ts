import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export interface BotConfig {
  botToken: string;
  guildId: string;
  brandName: string;
  channels: {
    instantBuy: string;
    liveStock: string;
    restockAlert: string;
    purchaseLogs: string;
    paymentAudit: string;
    stockAlerts: string;
    adminCommands: string;
    openTicket: string;
    paymentMethods: string;
    howToBuy: string;
    claimGuide: string;
  };
  roles: {
    owner: string;
    mod: string;
    bulkBuyer: string;
    customer: string;
    restockPing: string;
  };
  wallets: {
    usdtBep20: string;
    ltc: string;
    binancePay: string;
  };
  orderExpiryMinutes: number;
  minLtcConfirmations: number;
  txMaxAgeHours: number;
  bulkBuyerMinQty: number;
  dbPath: string;
  syncApiPort: number;
  syncApiSecret: string;
  binanceApiKey: string;
  binanceApiSecret: string;
}

export function loadConfig(): BotConfig {
  const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
  const guildId = (process.env.DISCORD_GUILD_ID || '').trim();

  if (!botToken || botToken === 'YOUR_BOT_TOKEN_HERE') {
    throw new Error('DISCORD_BOT_TOKEN belum diisi di file discord-store-bot/.env');
  }
  if (!guildId) {
    throw new Error('DISCORD_GUILD_ID belum diisi di file discord-store-bot/.env');
  }

  return {
    botToken,
    guildId,
    brandName: (process.env.STORE_BRAND_NAME || 'KeztoxItems').trim(),
    channels: {
      instantBuy: (process.env.CHANNEL_INSTANT_BUY || '').trim(),
      liveStock: (process.env.CHANNEL_LIVE_STOCK || '').trim(),
      restockAlert: (process.env.CHANNEL_RESTOCK_ALERT || '').trim(),
      purchaseLogs: (process.env.CHANNEL_PURCHASE_LOGS || '').trim(),
      paymentAudit: (process.env.CHANNEL_PAYMENT_AUDIT || '').trim(),
      stockAlerts: (process.env.CHANNEL_STOCK_ALERTS || '').trim(),
      adminCommands: (process.env.CHANNEL_ADMIN_COMMANDS || '').trim(),
      openTicket: (process.env.CHANNEL_OPEN_TICKET || '').trim(),
      paymentMethods: (process.env.CHANNEL_PAYMENT_METHODS || '').trim(),
      howToBuy: (process.env.CHANNEL_HOW_TO_BUY || '').trim(),
      claimGuide: (process.env.CHANNEL_CLAIM_GUIDE || '').trim(),
    },
    roles: {
      owner: (process.env.ROLE_OWNER || '').trim(),
      mod: (process.env.ROLE_MOD || '').trim(),
      bulkBuyer: (process.env.ROLE_BULK_BUYER || '').trim(),
      customer: (process.env.ROLE_CUSTOMER || '').trim(),
      restockPing: (process.env.ROLE_RESTOCK_PING || '').trim(),
    },
    wallets: {
      usdtBep20: (process.env.WALLET_USDT_BEP20 || '').trim(),
      ltc: (process.env.WALLET_LTC || '').trim(),
      binancePay: (process.env.WALLET_BINANCE_PAY || '').trim(),
    },
    orderExpiryMinutes: Math.max(3, Number(process.env.ORDER_EXPIRY_MINUTES) || 15),
    minLtcConfirmations: Math.max(0, Number(process.env.MIN_LTC_CONFIRMATIONS ?? 1)),
    txMaxAgeHours: Math.max(1, Number(process.env.TX_MAX_AGE_HOURS) || 24),
    bulkBuyerMinQty: Math.max(1, Number(process.env.BULK_BUYER_MIN_QTY) || 50),
    dbPath: path.resolve(process.cwd(), 'data', 'store.sqlite'),
    syncApiPort: Math.max(0, Math.min(65535, Number(process.env.SYNC_API_PORT ?? 4050))),
    syncApiSecret: (process.env.SYNC_API_SECRET || '').trim(),
    binanceApiKey: (process.env.BINANCE_API_KEY || '').trim(),
    binanceApiSecret: (process.env.BINANCE_API_SECRET || '').trim(),
  };
}
