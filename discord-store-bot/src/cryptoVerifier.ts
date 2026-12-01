import crypto from 'node:crypto';
import { PaymentCurrency } from './storeDb.js';

export const BSC_USDT_CONTRACT = '0x55d398326f99059ff775485246999027b3197955';
export const ERC20_TRANSFER_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const BSC_RPC_ENDPOINTS = [
  'https://bsc-dataseed.binance.org',
  'https://bsc-dataseed1.defibit.io',
  'https://bsc-dataseed1.ninicoin.io',
  'https://bsc-rpc.publicnode.com',
];

const BINANCE_API_BASES = [
  'https://api.binance.com',
  'https://api1.binance.com',
  'https://api2.binance.com',
  'https://api3.binance.com',
];

export interface BinanceDepositRecord {
  id?: string;
  amount: string;
  coin: string;
  network?: string;
  status: number;
  address?: string;
  txId?: string;
  insertTime?: number;
}

export interface BinancePayTransaction {
  orderType?: string;
  transactionId: string;
  orderId?: string;
  transactionTime?: number;
  amount: string;
  currency: string;
  payerInfo?: { name?: string; binanceId?: string };
  receiverInfo?: { name?: string; binanceId?: string };
}

export interface TxVerificationResult {
  ok: boolean;
  normalizedTxid: string;
  amountReceived: number;
  confirmations: number;
  explorerUrl: string;
  error?: string;
}

export interface BscTxReceipt {
  status?: string;
  blockNumber?: string;
  logs?: Array<{
    address?: string;
    topics?: string[];
    data?: string;
  }>;
}

export interface LitecoinspaceTx {
  txid: string;
  status?: {
    confirmed: boolean;
    block_height?: number;
    block_time?: number;
  };
  vout?: Array<{
    scriptpubkey_address?: string;
    value?: number;
  }>;
}

/**
 * Extracts a clean on-chain TXID even if the buyer pasted a full explorer URL (BscScan / Litecoinspace / etc.)
 */
export function extractTxidFromInput(rawInput: string, currency: PaymentCurrency): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (currency === 'USDT_BEP20') {
    const match = trimmed.match(/(?:0x)?([0-9a-fA-F]{64})/);
    if (!match) return null;
    return `0x${match[1].toLowerCase()}`;
  }

  // LTC: 64-char hex without 0x prefix
  const match = trimmed.match(/\b([0-9a-fA-F]{64})\b/);
  if (!match) return null;
  return match[1].toLowerCase();
}

/**
 * Extracts a Binance Internal / Off-chain Transfer ID (e.g. "Transfer Off-chain 437419340165" or "437419340165").
 * Returns null if the string already contains a 64-char hex on-chain hash.
 */
export function extractBinanceOffchainId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  if (/[0-9a-fA-F]{64}/.test(trimmed)) return null;
  const match = trimmed.match(/\b(\d{8,24})\b/);
  return match ? match[1] : null;
}

export function extractBinancePayOrderId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  // Match M_P_... / P_... / C2C_... style IDs first
  const prefixed = trimmed.match(/\b([A-Za-z]{1,4}_[A-Za-z0-9_]{6,40})\b/);
  if (prefixed) return prefixed[1];
  // Otherwise match numeric Binance Pay Order / Payment ID (8-28 digits)
  const numeric = trimmed.match(/\b(\d{8,28})\b/);
  return numeric ? numeric[1] : null;
}

export function normalizeClaimKey(rawInput: string, currency: PaymentCurrency): {
  kind: 'ONCHAIN' | 'BINANCE_OFFCHAIN' | 'BINANCE_PAY';
  rawId: string;
  claimKey: string;
} | null {
  if (currency === 'BINANCE_PAY') {
    const payId = extractBinancePayOrderId(rawInput);
    if (!payId) return null;
    return {
      kind: 'BINANCE_PAY',
      rawId: payId,
      claimKey: `binance_pay:${payId.toLowerCase()}`,
    };
  }
  const onchain = extractTxidFromInput(rawInput, currency);
  if (onchain) {
    return { kind: 'ONCHAIN', rawId: onchain, claimKey: onchain.toLowerCase() };
  }
  const offchain = extractBinanceOffchainId(rawInput);
  if (offchain) {
    return {
      kind: 'BINANCE_OFFCHAIN',
      rawId: offchain,
      claimKey: `binance_offchain:${offchain}`,
    };
  }
  return null;
}

export function getExplorerUrl(currency: PaymentCurrency, txid: string): string {
  if (txid.startsWith('binance_pay:')) {
    return 'https://www.binance.com/en/my/wallet/account/payment/transactions';
  }
  if (txid.startsWith('binance_offchain:')) {
    return 'https://www.binance.com/en/my/wallet/history/deposit-crypto';
  }
  if (currency === 'USDT_BEP20') {
    return `https://bscscan.com/tx/${txid}`;
  }
  return `https://litecoinspace.org/tx/${txid}`;
}

export function matchBinancePayTransaction(params: {
  transactions: BinancePayTransaction[];
  orderIdInput: string;
  expectedAmount: number;
  maxAgeHours: number;
  nowMs?: number;
}): TxVerificationResult {
  const inputLower = params.orderIdInput.trim().toLowerCase();
  const fallbackKey = `binance_pay:${inputLower}`;
  const explorerUrl = getExplorerUrl('BINANCE_PAY', fallbackKey);
  const boundaryRegex = new RegExp(`(^|[^a-z0-9])${inputLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i');

  const matched = params.transactions.find((tx) => {
    const amt = Number(tx.amount);
    if (!Number.isFinite(amt) || amt <= 0) return false; // Incoming payments only
    if ((tx.currency || '').toUpperCase() !== 'USDT') return false;
    if ((tx.orderType || '').toUpperCase().includes('REFUND')) return false;

    const txId = String(tx.transactionId || '').trim();
    const ordId = String(tx.orderId || '').trim();
    if (txId.toLowerCase() === inputLower || ordId.toLowerCase() === inputLower) return true;
    // Allow matching numeric portion of "M_P_71505104267788288" -> "71505104267788288"
    const strippedTxId = txId.replace(/^[A-Za-z]+_[A-Za-z]*_?/i, '');
    if (strippedTxId && strippedTxId.toLowerCase() === inputLower) return true;
    return boundaryRegex.test(txId);
  });

  if (!matched) {
    return {
      ok: false,
      normalizedTxid: fallbackKey,
      amountReceived: 0,
      confirmations: 0,
      explorerUrl,
      error: `Binance Pay transaction \`${params.orderIdInput}\` (USDT) not found in incoming Pay history yet. Wait 5 seconds and click **Submit TXID** again, or double-check your Order ID.`,
    };
  }

  // Canonical claim key based on Binance's official transactionId prevents submitting both "M_P_123" and "123"
  const canonicalKey = `binance_pay:${String(matched.transactionId).trim().toLowerCase()}`;
  const nowMs = params.nowMs ?? Date.now();
  if (matched.transactionTime && nowMs - matched.transactionTime > params.maxAgeHours * 3600 * 1000) {
    return {
      ok: false,
      normalizedTxid: canonicalKey,
      amountReceived: 0,
      confirmations: 1,
      explorerUrl,
      error: `Binance Pay transaction \`${matched.transactionId}\` is too old (older than ${params.maxAgeHours} hours). Please submit a fresh payment.`,
    };
  }

  const amountReceived = Number(Number(matched.amount).toFixed(6));
  const minAcceptable = Number((params.expectedAmount * 0.99).toFixed(6));
  if (amountReceived < minAcceptable) {
    return {
      ok: false,
      normalizedTxid: canonicalKey,
      amountReceived,
      confirmations: 1,
      explorerUrl,
      error: `Insufficient Binance Pay amount! Received **${amountReceived} USDT**, required at least **${params.expectedAmount} USDT**.`,
    };
  }

  return {
    ok: true,
    normalizedTxid: canonicalKey,
    amountReceived,
    confirmations: 1,
    explorerUrl,
  };
}

export async function fetchBinancePayTransactions(params: {
  apiKey: string;
  apiSecret: string;
  startTimeMs?: number;
  limit?: number;
}): Promise<BinancePayTransaction[]> {
  const qsParams = new URLSearchParams();
  if (params.startTimeMs) qsParams.set('startTime', String(Math.floor(params.startTimeMs)));
  qsParams.set('limit', String(Math.min(100, params.limit ?? 100)));
  qsParams.set('recvWindow', '15000');
  qsParams.set('timestamp', String(Date.now()));

  const queryString = qsParams.toString();
  const signature = crypto
    .createHmac('sha256', params.apiSecret.trim())
    .update(queryString)
    .digest('hex');

  let lastErr: unknown = null;
  for (const base of BINANCE_API_BASES) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const url = `${base}/sapi/v1/pay/transactions?${queryString}&signature=${signature}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'X-MBX-APIKEY': params.apiKey.trim(),
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      const json = (await res.json().catch(() => null)) as
        | { code?: string | number; msg?: string; message?: string; data?: BinancePayTransaction[]; success?: boolean }
        | null;

      if (!res.ok || !json || !Array.isArray(json.data)) {
        const msg =
          json?.msg || json?.message
            ? `Binance Pay API (${json.code ?? res.status}): ${json.msg || json.message}`
            : `Binance Pay API HTTP ${res.status}`;
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          throw new Error(msg);
        }
        lastErr = new Error(msg);
        continue;
      }
      return json.data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/Binance Pay API \(|Invalid API-key|Signature|IP/i.test(msg)) {
        throw err;
      }
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(
    `Failed to reach Binance Pay API: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`
  );
}

export function matchBinanceDepositRecord(params: {
  deposits: BinanceDepositRecord[];
  offchainId: string;
  currency: PaymentCurrency;
  expectedAmount: number;
  maxAgeHours: number;
  nowMs?: number;
}): TxVerificationResult {
  const claimKey = `binance_offchain:${params.offchainId}`;
  const explorerUrl = getExplorerUrl(params.currency, claimKey);
  const expectedCoin = params.currency === 'USDT_BEP20' ? 'USDT' : 'LTC';
  const idBoundaryRegex = new RegExp(`(^|\\D)${params.offchainId}(\\D|$)`);

  const matched = params.deposits.find((d) => {
    if ((d.coin || '').toUpperCase() !== expectedCoin) return false;
    const txStr = String(d.txId || '');
    const idStr = String(d.id || '');
    return idStr === params.offchainId || idBoundaryRegex.test(txStr);
  });

  if (!matched) {
    return {
      ok: false,
      normalizedTxid: claimKey,
      amountReceived: 0,
      confirmations: 0,
      explorerUrl,
      error: `Binance Off-chain transfer \`${params.offchainId}\` (${expectedCoin}) not found in store deposit history yet. Wait 5–10 seconds and click **Submit TXID** again, or double-check the transfer ID.`,
    };
  }

  // Binance deposit status: 0 = pending, 1 = success, 6 = credited (valid), 7 = wrong deposit
  if (matched.status === 0) {
    return {
      ok: false,
      normalizedTxid: claimKey,
      amountReceived: Number(matched.amount) || 0,
      confirmations: 0,
      explorerUrl,
      error: `Binance transfer \`${params.offchainId}\` is still **Pending**. Wait a few seconds and click **Submit TXID** again.`,
    };
  }
  if (matched.status !== 1 && matched.status !== 6) {
    return {
      ok: false,
      normalizedTxid: claimKey,
      amountReceived: 0,
      confirmations: 0,
      explorerUrl,
      error: `Binance deposit \`${params.offchainId}\` has an invalid status (\`${matched.status}\`). Please contact support.`,
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  if (matched.insertTime && nowMs - matched.insertTime > params.maxAgeHours * 3600 * 1000) {
    return {
      ok: false,
      normalizedTxid: claimKey,
      amountReceived: 0,
      confirmations: 1,
      explorerUrl,
      error: `Binance transfer \`${params.offchainId}\` is too old (older than ${params.maxAgeHours} hours). Please submit a fresh transfer.`,
    };
  }

  const decimals = params.currency === 'USDT_BEP20' ? 6 : 8;
  const amountReceived = Number((Number(matched.amount) || 0).toFixed(decimals));
  const minAcceptable = Number((params.expectedAmount * 0.99).toFixed(decimals));

  if (amountReceived < minAcceptable) {
    return {
      ok: false,
      normalizedTxid: claimKey,
      amountReceived,
      confirmations: 1,
      explorerUrl,
      error: `Insufficient transfer amount! Received **${amountReceived} ${expectedCoin}**, required at least **${params.expectedAmount} ${expectedCoin}**.`,
    };
  }

  return {
    ok: true,
    normalizedTxid: claimKey,
    amountReceived,
    confirmations: 1,
    explorerUrl,
  };
}

export async function fetchBinanceDeposits(params: {
  apiKey: string;
  apiSecret: string;
  coin?: 'USDT' | 'LTC';
  startTimeMs?: number;
  limit?: number;
}): Promise<BinanceDepositRecord[]> {
  const qsParams = new URLSearchParams();
  if (params.coin) qsParams.set('coin', params.coin);
  if (params.startTimeMs) qsParams.set('startTime', String(Math.floor(params.startTimeMs)));
  qsParams.set('limit', String(params.limit ?? 200));
  qsParams.set('recvWindow', '15000');
  qsParams.set('timestamp', String(Date.now()));

  const queryString = qsParams.toString();
  const signature = crypto
    .createHmac('sha256', params.apiSecret.trim())
    .update(queryString)
    .digest('hex');

  let lastErr: unknown = null;
  for (const base of BINANCE_API_BASES) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const url = `${base}/sapi/v1/capital/deposit/hisrec?${queryString}&signature=${signature}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'X-MBX-APIKEY': params.apiKey.trim(),
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => null)) as
        | BinanceDepositRecord[]
        | { code?: number; msg?: string }
        | null;

      if (!res.ok || !Array.isArray(data)) {
        const msg =
          data && !Array.isArray(data) && data.msg
            ? `Binance API (${data.code ?? res.status}): ${data.msg}`
            : `Binance API HTTP ${res.status}`;
        // Auth / IP / permission error won't be fixed by trying another mirror
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          throw new Error(msg);
        }
        lastErr = new Error(msg);
        continue;
      }
      return data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/Binance API \(|Invalid API-key|Signature|IP/i.test(msg)) {
        throw err;
      }
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(
    `Failed to reach Binance API: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`
  );
}

export function parseBscUsdtTransferReceipt(params: {
  receipt: BscTxReceipt | null;
  txid: string;
  expectedWallet: string;
  expectedAmount: number;
  blockTimestampSec?: number | null;
  maxAgeHours: number;
  nowMs?: number;
}): TxVerificationResult {
  const explorerUrl = getExplorerUrl('USDT_BEP20', params.txid);

  if (!params.receipt) {
    return {
      ok: false,
      normalizedTxid: params.txid,
      amountReceived: 0,
      confirmations: 0,
      explorerUrl,
      error:
        'USDT BEP20 transaction not found on BNB Smart Chain yet. Please ensure the transfer is confirmed and sent on the **BEP20 (BSC)** network.',
    };
  }

  if (params.receipt.status !== '0x1') {
    return {
      ok: false,
      normalizedTxid: params.txid,
      amountReceived: 0,
      confirmations: 0,
      explorerUrl,
      error: 'This BSC transaction failed / reverted on-chain.',
    };
  }

  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  if (params.blockTimestampSec && nowSec - params.blockTimestampSec > params.maxAgeHours * 3600) {
    return {
      ok: false,
      normalizedTxid: params.txid,
      amountReceived: 0,
      confirmations: 1,
      explorerUrl,
      error: `Transaction is too old (older than ${params.maxAgeHours} hours). Please submit a fresh transfer for this order.`,
    };
  }

  const targetAddr = params.expectedWallet.trim().toLowerCase().replace(/^0x/, '');
  let totalRawWei = 0n;

  for (const log of params.receipt.logs ?? []) {
    const contract = (log.address || '').toLowerCase();
    const topic0 = (log.topics?.[0] || '').toLowerCase();
    const topicTo = (log.topics?.[2] || '').toLowerCase().replace(/^0x/, '');

    if (contract !== BSC_USDT_CONTRACT) continue;
    if (topic0 !== ERC20_TRANSFER_TOPIC) continue;
    if (topicTo.length < 40) continue;

    const toAddr = topicTo.slice(-40);
    if (toAddr !== targetAddr) continue;

    try {
      const value = BigInt(log.data || '0x0');
      totalRawWei += value;
    } catch {
      // ignore malformed log data
    }
  }

  // BSC USDT has 18 decimals: divide by 10^12 first, then by 1e6 for 6-decimal precision
  const amountReceived = Number(totalRawWei / 1_000_000_000_000n) / 1_000_000;

  if (amountReceived <= 0) {
    return {
      ok: false,
      normalizedTxid: params.txid,
      amountReceived: 0,
      confirmations: 1,
      explorerUrl,
      error:
        'No USDT (BEP20) transfer to the store deposit address was found in this TXID. Make sure you sent USDT (not BNB/another token) to the exact invoice address.',
    };
  }

  const minAcceptable = Number((params.expectedAmount * 0.99).toFixed(6));
  if (amountReceived < minAcceptable) {
    return {
      ok: false,
      normalizedTxid: params.txid,
      amountReceived,
      confirmations: 1,
      explorerUrl,
      error: `Insufficient transfer amount! Received **${amountReceived} USDT**, required at least **${params.expectedAmount} USDT**.`,
    };
  }

  return {
    ok: true,
    normalizedTxid: params.txid,
    amountReceived,
    confirmations: 1,
    explorerUrl,
  };
}

export function parseLitecoinspaceTx(params: {
  tx: LitecoinspaceTx | null;
  tipHeight: number | null;
  txid: string;
  expectedWallet: string;
  expectedAmount: number;
  minConfirmations: number;
  maxAgeHours: number;
  nowMs?: number;
}): TxVerificationResult {
  const explorerUrl = getExplorerUrl('LTC', params.txid);

  if (!params.tx) {
    return {
      ok: false,
      normalizedTxid: params.txid,
      amountReceived: 0,
      confirmations: 0,
      explorerUrl,
      error: 'Litecoin TXID not found on-chain. Double-check your TXID or wait a few seconds.',
    };
  }

  const expectedTrim = params.expectedWallet.trim();
  const isBech32 = expectedTrim.toLowerCase().startsWith('ltc1');

  let totalLitoshis = 0;
  for (const out of params.tx.vout ?? []) {
    const addr = (out.scriptpubkey_address || '').trim();
    if (!addr) continue;
    const matches = isBech32
      ? addr.toLowerCase() === expectedTrim.toLowerCase()
      : addr === expectedTrim;
    if (matches) {
      totalLitoshis += Number(out.value || 0);
    }
  }

  const amountReceived = Number((totalLitoshis / 1e8).toFixed(8));
  const confirmed = Boolean(params.tx.status?.confirmed);
  const blockHeight = params.tx.status?.block_height;
  const confirmations =
    confirmed && blockHeight && params.tipHeight && params.tipHeight >= blockHeight
      ? params.tipHeight - blockHeight + 1
      : confirmed
        ? 1
        : 0;

  if (amountReceived <= 0) {
    return {
      ok: false,
      normalizedTxid: params.txid,
      amountReceived: 0,
      confirmations,
      explorerUrl,
      error: 'No LTC output to the store deposit address was found in this TXID.',
    };
  }

  if (confirmations < params.minConfirmations) {
    return {
      ok: false,
      normalizedTxid: params.txid,
      amountReceived,
      confirmations,
      explorerUrl,
      error: `Transfer of **${amountReceived} LTC** detected, currently at **${confirmations}/${params.minConfirmations}** confirmations. Please wait ~2 minutes and click **Submit TXID** again.`,
    };
  }

  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const blockTime = params.tx.status?.block_time;
  if (blockTime && nowSec - blockTime > params.maxAgeHours * 3600) {
    return {
      ok: false,
      normalizedTxid: params.txid,
      amountReceived,
      confirmations,
      explorerUrl,
      error: `LTC transaction is too old (older than ${params.maxAgeHours} hours). Please submit a fresh transfer for this order.`,
    };
  }

  const minAcceptable = Number((params.expectedAmount * 0.99).toFixed(8));
  if (amountReceived < minAcceptable) {
    return {
      ok: false,
      normalizedTxid: params.txid,
      amountReceived,
      confirmations,
      explorerUrl,
      error: `Insufficient transfer amount! Received **${amountReceived} LTC**, required at least **${params.expectedAmount} LTC**.`,
    };
  }

  return {
    ok: true,
    normalizedTxid: params.txid,
    amountReceived,
    confirmations,
    explorerUrl,
  };
}

async function callBscRpc<T>(method: string, params: unknown[]): Promise<T> {
  let lastError: unknown = null;
  for (const endpoint of BSC_RPC_ENDPOINTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { result?: T; error?: { message?: string } };
      if (json.error) throw new Error(json.error.message || 'RPC error');
      return json.result as T;
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(
    `Failed to reach BSC RPC nodes: ${lastError instanceof Error ? lastError.message : String(lastError)}`
  );
}

export async function verifyCryptoTxid(params: {
  currency: PaymentCurrency;
  rawTxid: string;
  expectedWallet: string;
  expectedAmount: number;
  minLtcConfirmations: number;
  maxAgeHours: number;
  binanceApiKey?: string;
  binanceApiSecret?: string;
}): Promise<TxVerificationResult> {
  const wallet = params.expectedWallet.trim();
  if (!wallet) {
    return {
      ok: false,
      normalizedTxid: params.rawTxid.trim(),
      amountReceived: 0,
      confirmations: 0,
      explorerUrl: '',
      error: `Store deposit wallet for ${params.currency} is not configured yet (/setwallet).`,
    };
  }

  const parsed = normalizeClaimKey(params.rawTxid, params.currency);
  if (!parsed) {
    return {
      ok: false,
      normalizedTxid: params.rawTxid.trim(),
      amountReceived: 0,
      confirmations: 0,
      explorerUrl: '',
      error:
        params.currency === 'BINANCE_PAY'
          ? 'Invalid Binance Pay Order ID format. Paste the Order ID / Transaction ID from your Binance Pay receipt (e.g. `345678901234` or `M_P_...`).'
          : params.currency === 'USDT_BEP20'
            ? 'Invalid TXID format. Paste a 64-character BEP20 hash (`0x...`), a BscScan link, or a Binance Off-chain Transfer ID (e.g. `437419340165`).'
            : 'Invalid TXID format. Paste a 64-character LTC hash, a Litecoinspace link, or a Binance Off-chain Transfer ID.',
    };
  }

  // Handle Binance Pay (0-Fee Instant via Binance UID)
  if (parsed.kind === 'BINANCE_PAY') {
    const apiKey = (params.binanceApiKey || '').trim();
    const apiSecret = (params.binanceApiSecret || '').trim();
    if (!apiKey || !apiSecret) {
      return {
        ok: false,
        normalizedTxid: parsed.claimKey,
        amountReceived: 0,
        confirmations: 0,
        explorerUrl: getExplorerUrl('BINANCE_PAY', parsed.claimKey),
        error:
          'Binance Read-Only API is not configured yet (`/setbinance`). Please open a ticket in `#open-ticket` with your Binance Pay receipt.',
      };
    }

    const transactions = await fetchBinancePayTransactions({
      apiKey,
      apiSecret,
      startTimeMs: Date.now() - params.maxAgeHours * 3600 * 1000,
      limit: 100,
    });
    return matchBinancePayTransaction({
      transactions,
      orderIdInput: parsed.rawId,
      expectedAmount: params.expectedAmount,
      maxAgeHours: params.maxAgeHours,
    });
  }

  // Handle Binance Internal / Off-chain Transfer IDs via Read-Only Binance Deposit History API
  if (parsed.kind === 'BINANCE_OFFCHAIN') {
    const apiKey = (params.binanceApiKey || '').trim();
    const apiSecret = (params.binanceApiSecret || '').trim();
    if (!apiKey || !apiSecret) {
      return {
        ok: false,
        normalizedTxid: parsed.claimKey,
        amountReceived: 0,
        confirmations: 0,
        explorerUrl: getExplorerUrl(params.currency, parsed.claimKey),
        error:
          'You submitted a **Binance Off-chain / Internal Transfer ID**, but the store Binance Read-Only API is not configured yet. Please open a ticket in `#open-ticket` with your Order ID & transfer screenshot for instant manual approval (or admin can configure `/setbinance`).',
      };
    }

    const expectedCoin = params.currency === 'USDT_BEP20' ? 'USDT' : 'LTC';
    const deposits = await fetchBinanceDeposits({
      apiKey,
      apiSecret,
      coin: expectedCoin,
      startTimeMs: Date.now() - params.maxAgeHours * 3600 * 1000,
      limit: 200,
    });
    return matchBinanceDepositRecord({
      deposits,
      offchainId: parsed.rawId,
      currency: params.currency,
      expectedAmount: params.expectedAmount,
      maxAgeHours: params.maxAgeHours,
    });
  }

  const normalized = parsed.rawId;

  if (params.currency === 'USDT_BEP20') {
    const receipt = await callBscRpc<BscTxReceipt | null>('eth_getTransactionReceipt', [normalized]);
    let blockTimestampSec: number | null = null;
    if (receipt?.blockNumber) {
      try {
        const block = await callBscRpc<{ timestamp?: string } | null>('eth_getBlockByNumber', [
          receipt.blockNumber,
          false,
        ]);
        if (block?.timestamp) {
          blockTimestampSec = Number(BigInt(block.timestamp));
        }
      } catch {
        // non-fatal if timestamp lookup fails
      }
    }

    return parseBscUsdtTransferReceipt({
      receipt,
      txid: normalized,
      expectedWallet: wallet,
      expectedAmount: params.expectedAmount,
      blockTimestampSec,
      maxAgeHours: params.maxAgeHours,
    });
  }

  // LTC via Litecoinspace (with BlockCypher fallback)
  let tx: LitecoinspaceTx | null = null;
  let tipHeight: number | null = null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const [txRes, tipRes] = await Promise.all([
        fetch(`https://litecoinspace.org/api/tx/${normalized}`, { signal: controller.signal }),
        fetch('https://litecoinspace.org/api/blocks/tip/height', { signal: controller.signal }),
      ]);
      if (txRes.status === 404) {
        tx = null;
      } else if (txRes.ok) {
        tx = (await txRes.json()) as LitecoinspaceTx;
      } else {
        throw new Error(`litecoinspace HTTP ${txRes.status}`);
      }
      if (tipRes.ok) {
        const tipNum = Number(await tipRes.text());
        if (Number.isFinite(tipNum)) tipHeight = tipNum;
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Fallback to BlockCypher public LTC API
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(`https://api.blockcypher.com/v1/ltc/main/txs/${normalized}`, {
        signal: controller.signal,
      });
      if (res.status === 404) {
        tx = null;
      } else if (res.ok) {
        const data = (await res.json()) as {
          hash: string;
          confirmations?: number;
          confirmed?: string;
          block_height?: number;
          outputs?: Array<{ value: number; addresses?: string[] }>;
        };
        const confs = Number(data.confirmations || 0);
        tx = {
          txid: data.hash,
          status: {
            confirmed: confs > 0,
            block_height: data.block_height,
            block_time: data.confirmed ? Math.floor(new Date(data.confirmed).getTime() / 1000) : undefined,
          },
          vout: (data.outputs || []).flatMap((o) =>
            (o.addresses || []).map((addr) => ({ scriptpubkey_address: addr, value: o.value }))
          ),
        };
        if (data.block_height && confs > 0) {
          tipHeight = data.block_height + confs - 1;
        }
      } else {
        throw new Error(`blockcypher HTTP ${res.status}`);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return parseLitecoinspaceTx({
    tx,
    tipHeight,
    txid: normalized,
    expectedWallet: wallet,
    expectedAmount: params.expectedAmount,
    minConfirmations: params.minLtcConfirmations,
    maxAgeHours: params.maxAgeHours,
  });
}
