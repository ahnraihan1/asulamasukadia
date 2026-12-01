import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StoreDatabase } from '../dist/storeDb.js';
import { resolveOrCreateSyncSecret, startRemoteSyncServer } from '../dist/syncServer.js';
import {
  BSC_USDT_CONTRACT,
  ERC20_TRANSFER_TOPIC,
  extractBinanceOffchainId,
  extractBinancePayOrderId,
  extractTxidFromInput,
  matchBinanceDepositRecord,
  matchBinancePayTransaction,
  normalizeClaimKey,
  parseBscUsdtTransferReceipt,
  parseLitecoinspaceTx,
} from '../dist/cryptoVerifier.js';

function createTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kzx-store-test-'));
  const dbPath = path.join(dir, 'store.sqlite');
  const store = new StoreDatabase(dbPath);
  return {
    store,
    cleanup: () => {
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('StoreDatabase: restock deduplication, atomic reserve, cancel, complete & anti-double-spend', () => {
  const { store, cleanup } = createTempDb();
  try {
    const r1 = store.addStock('fresh', ['acc1:pass1:cookie1', 'acc2:pass2:cookie2', 'acc1:pass1:cookie1', '']);
    assert.equal(r1.added, 2);
    assert.equal(r1.duplicates, 1);
    assert.equal(r1.totalAvailable, 2);

    // Reserve 2 items
    const order = store.createOrderAndReserve({
      userId: 'u1',
      username: 'buyer1',
      productCode: 'fresh',
      quantity: 2,
      currency: 'USDT_BEP20',
      expiryMinutes: 15,
    });
    assert.equal(order.quantity, 2);
    assert.equal(order.expectedAmount, 0.034);
    assert.equal(store.getProduct('fresh').availableStock, 0);
    assert.equal(store.getProduct('fresh').reservedStock, 2);

    // Second buyer cannot oversell
    assert.throws(() => {
      store.createOrderAndReserve({
        userId: 'u2',
        username: 'buyer2',
        productCode: 'fresh',
        quantity: 1,
        currency: 'LTC',
        expiryMinutes: 15,
      });
    }, /Insufficient stock/);

    // Cancel returns stock
    assert.equal(store.cancelOrder(order.id, 'u1'), true);
    assert.equal(store.getProduct('fresh').availableStock, 2);

    // Create new order & complete with TXID
    const order2 = store.createOrderAndReserve({
      userId: 'u2',
      username: 'buyer2',
      productCode: 'fresh',
      quantity: 1,
      currency: 'USDT_BEP20',
      expiryMinutes: 15,
    });
    const txid = '0x' + 'a'.repeat(64);
    const done = store.completeOrderWithTxid({
      orderId: order2.id,
      txid,
      amountReceived: 0.017,
    });
    assert.equal(done.items.length, 1);
    assert.equal(store.isTxidClaimed(txid), true);
    assert.equal(store.getProduct('fresh').soldCount, 1);
    assert.equal(store.getProduct('fresh').availableStock, 1);

    // Attempt double-spend with exact same TXID on another order must fail
    const order3 = store.createOrderAndReserve({
      userId: 'u3',
      username: 'attacker',
      productCode: 'fresh',
      quantity: 1,
      currency: 'USDT_BEP20',
      expiryMinutes: 15,
    });
    assert.throws(() => {
      store.completeOrderWithTxid({
        orderId: order3.id,
        txid: txid.toUpperCase(),
        amountReceived: 0.017,
      });
    }, /already been claimed/);

    // Clear remaining available stock cleanly
    store.cancelOrder(order3.id, 'u3');
    const cleared = store.clearStock('fresh');
    assert.equal(cleared.removedCount, 1);
    assert.equal(cleared.remainingAvailable, 0);
  } finally {
    cleanup();
  }
});

test('extractTxidFromInput parses bare hashes and explorer URLs', () => {
  const hex = '1234567890abcdef'.repeat(4);
  assert.equal(extractTxidFromInput(`https://bscscan.com/tx/0x${hex}`, 'USDT_BEP20'), `0x${hex}`);
  assert.equal(extractTxidFromInput(hex.toUpperCase(), 'USDT_BEP20'), `0x${hex}`);
  assert.equal(extractTxidFromInput(`https://litecoinspace.org/tx/${hex}`, 'LTC'), hex);
  assert.equal(extractTxidFromInput('not-a-hash', 'LTC'), null);
});

test('parseBscUsdtTransferReceipt validates official BSC USDT contract, recipient, amount, and freshness', () => {
  const wallet = '0xAbCdEf0123456789aBcDeF0123456789AbCdEf01';
  const paddedTo = '0x' + '0'.repeat(24) + wallet.slice(2).toLowerCase();
  const txid = '0x' + 'b'.repeat(64);
  const nowMs = Date.UTC(2026, 11, 1, 12, 0, 0);
  const recentBlockSec = Math.floor(nowMs / 1000) - 60;

  // 1.70 USDT in 18 decimals = 1700000000000000000n = 0x17979f68990e8000
  const amountWeiHex = '0x' + (1_700_000_000_000_000_000n).toString(16);

  const valid = parseBscUsdtTransferReceipt({
    txid,
    expectedWallet: wallet,
    expectedAmount: 1.7,
    blockTimestampSec: recentBlockSec,
    maxAgeHours: 24,
    nowMs,
    receipt: {
      status: '0x1',
      blockNumber: '0x100',
      logs: [
        {
          address: BSC_USDT_CONTRACT,
          topics: [ERC20_TRANSFER_TOPIC, '0x' + '0'.repeat(64), paddedTo],
          data: amountWeiHex,
        },
      ],
    },
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.amountReceived, 1.7);

  // Rejects fake token contract (anti-spoof!)
  const fakeContract = parseBscUsdtTransferReceipt({
    txid,
    expectedWallet: wallet,
    expectedAmount: 1.7,
    blockTimestampSec: recentBlockSec,
    maxAgeHours: 24,
    nowMs,
    receipt: {
      status: '0x1',
      logs: [
        {
          address: '0x000000000000000000000000000000000000dead',
          topics: [ERC20_TRANSFER_TOPIC, '0x' + '0'.repeat(64), paddedTo],
          data: amountWeiHex,
        },
      ],
    },
  });
  assert.equal(fakeContract.ok, false);

  // Rejects underpayment
  const underpaid = parseBscUsdtTransferReceipt({
    txid,
    expectedWallet: wallet,
    expectedAmount: 2.0,
    blockTimestampSec: recentBlockSec,
    maxAgeHours: 24,
    nowMs,
    receipt: {
      status: '0x1',
      logs: [
        {
          address: BSC_USDT_CONTRACT,
          topics: [ERC20_TRANSFER_TOPIC, '0x' + '0'.repeat(64), paddedTo],
          data: amountWeiHex,
        },
      ],
    },
  });
  assert.equal(underpaid.ok, false);

  // Rejects stale TXID (> 24h old)
  const stale = parseBscUsdtTransferReceipt({
    txid,
    expectedWallet: wallet,
    expectedAmount: 1.7,
    blockTimestampSec: Math.floor(nowMs / 1000) - 30 * 3600,
    maxAgeHours: 24,
    nowMs,
    receipt: {
      status: '0x1',
      logs: [
        {
          address: BSC_USDT_CONTRACT,
          topics: [ERC20_TRANSFER_TOPIC, '0x' + '0'.repeat(64), paddedTo],
          data: amountWeiHex,
        },
      ],
    },
  });
  assert.equal(stale.ok, false);
});

test('parseLitecoinspaceTx validates confirmed LTC output and blocks 0-conf or underpay', () => {
  const wallet = 'ltc1qtestaddress000000000000000000000000000';
  const txid = 'c'.repeat(64);
  const nowMs = Date.UTC(2026, 11, 1, 12, 0, 0);
  const blockTime = Math.floor(nowMs / 1000) - 120;

  // 0.0039 LTC = 390,000 litoshis
  const valid = parseLitecoinspaceTx({
    txid,
    expectedWallet: wallet,
    expectedAmount: 0.0039,
    minConfirmations: 1,
    maxAgeHours: 24,
    nowMs,
    tipHeight: 2800005,
    tx: {
      txid,
      status: { confirmed: true, block_height: 2800005, block_time: blockTime },
      vout: [{ scriptpubkey_address: wallet.toUpperCase(), value: 390000 }],
    },
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.amountReceived, 0.0039);
  assert.equal(valid.confirmations, 1);

  // Rejects unconfirmed mempool when minConfirmations = 1
  const unconfirmed = parseLitecoinspaceTx({
    txid,
    expectedWallet: wallet,
    expectedAmount: 0.0039,
    minConfirmations: 1,
    maxAgeHours: 24,
    nowMs,
    tipHeight: 2800005,
    tx: {
      txid,
      status: { confirmed: false },
      vout: [{ scriptpubkey_address: wallet, value: 390000 }],
    },
  });
  assert.equal(unconfirmed.ok, false);
  assert.match(unconfirmed.error || '', /confirmations/);
});

test('Remote Sync HTTP API enforces Bearer secret and restocks StoreDatabase live', async () => {
  const { store, cleanup } = createTempDb();
  const secret = resolveOrCreateSyncSecret(store, '');
  assert.match(secret, /^kzx_[0-9a-f]{48}$/);
  assert.equal(resolveOrCreateSyncSecret(store, ''), secret);

  let callbackAdded = 0;
  let callbackSource = '';
  const handle = await startRemoteSyncServer({
    store,
    brandName: 'KeztoxItems',
    port: 0,
    secret,
    onRestocked: ({ added, sourceName }) => {
      callbackAdded = added;
      callbackSource = sourceName;
    },
  });

  try {
    const base = `http://127.0.0.1:${handle.port}`;

    // Unauthorized request must return 401
    const unauth = await fetch(`${base}/api/health`);
    assert.equal(unauth.status, 401);

    // Authorized health check
    const health = await fetch(`${base}/api/health`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    assert.equal(health.status, 200);
    const hJson = await health.json();
    assert.equal(hJson.ok, true);
    assert.equal(hJson.availableStock, 0);

    // Authorized remote restock from VPS-2
    const restock = await fetch(`${base}/api/restock`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({
        lines: ['u1:p1:c1', 'u2:p2:c2', 'u1:p1:c1'],
        sourceName: 'VPS-2',
      }),
    });
    assert.equal(restock.status, 200);
    const rJson = await restock.json();
    assert.equal(rJson.ok, true);
    assert.equal(rJson.added, 2);
    assert.equal(rJson.duplicates, 1);
    assert.equal(rJson.totalAvailable, 2);
    assert.equal(callbackAdded, 2);
    assert.equal(callbackSource, 'VPS-2');
    assert.equal(store.getProduct('fresh').availableStock, 2);
  } finally {
    await handle.close();
    cleanup();
  }
});

test('Binance Off-chain ID extraction & deposit matching handles Transfer Off-chain 437419340165 safely', () => {
  assert.equal(extractBinanceOffchainId('Transfer Off-chain 437419340165'), '437419340165');
  assert.equal(extractBinanceOffchainId('437419340165'), '437419340165');
  assert.equal(extractBinanceOffchainId('0x' + 'a'.repeat(64)), null);

  const key = normalizeClaimKey('Transfer Off-chain 437419340165', 'USDT_BEP20');
  assert.deepEqual(key, {
    kind: 'BINANCE_OFFCHAIN',
    rawId: '437419340165',
    claimKey: 'binance_offchain:437419340165',
  });

  const nowMs = Date.UTC(2026, 11, 1, 16, 0, 0);
  const sampleDeposits = [
    {
      id: '99999999',
      amount: '1.70000000',
      coin: 'USDT',
      network: 'BSC',
      status: 1,
      txId: 'Internal transfer 437419340165',
      insertTime: nowMs - 60_000,
    },
    {
      id: '88888888',
      amount: '0.50000000',
      coin: 'USDT',
      status: 0,
      txId: 'Off-chain transfer 111122223333',
      insertTime: nowMs - 30_000,
    },
  ];

  // Valid match
  const ok = matchBinanceDepositRecord({
    deposits: sampleDeposits,
    offchainId: '437419340165',
    currency: 'USDT_BEP20',
    expectedAmount: 1.7,
    maxAgeHours: 24,
    nowMs,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.normalizedTxid, 'binance_offchain:437419340165');
  assert.equal(ok.amountReceived, 1.7);

  // Partial substring must NOT match
  const partial = matchBinanceDepositRecord({
    deposits: sampleDeposits,
    offchainId: '43741934',
    currency: 'USDT_BEP20',
    expectedAmount: 1.7,
    maxAgeHours: 24,
    nowMs,
  });
  assert.equal(partial.ok, false);

  // Pending status (0) rejected with clear retry message
  const pending = matchBinanceDepositRecord({
    deposits: sampleDeposits,
    offchainId: '111122223333',
    currency: 'USDT_BEP20',
    expectedAmount: 0.5,
    maxAgeHours: 24,
    nowMs,
  });
  assert.equal(pending.ok, false);
  assert.match(pending.error || '', /Pending/);

  // Underpayment rejected
  const under = matchBinanceDepositRecord({
    deposits: sampleDeposits,
    offchainId: '437419340165',
    currency: 'USDT_BEP20',
    expectedAmount: 2.0,
    maxAgeHours: 24,
    nowMs,
  });
  assert.equal(under.ok, false);
});

test('Binance Pay Order ID extraction & transaction matching validates incoming USDT & canonical claim key', () => {
  assert.equal(extractBinancePayOrderId('Order ID: 71505104267788288'), '71505104267788288');
  assert.equal(extractBinancePayOrderId('M_P_71505104267788288'), 'M_P_71505104267788288');

  const nowMs = Date.UTC(2026, 11, 1, 17, 0, 0);
  const sampleTxs = [
    {
      orderType: 'C2C',
      transactionId: 'M_P_71505104267788288',
      transactionTime: nowMs - 30_000,
      amount: '0.17000000',
      currency: 'USDT',
    },
    {
      orderType: 'C2C',
      transactionId: 'M_P_99999999999999999',
      transactionTime: nowMs - 20_000,
      amount: '-0.17000000', // outgoing payment must be ignored!
      currency: 'USDT',
    },
  ];

  // Matches both numeric portion & full M_P_ ID to the EXACT same canonical key
  const byNum = matchBinancePayTransaction({
    transactions: sampleTxs,
    orderIdInput: '71505104267788288',
    expectedAmount: 0.17,
    maxAgeHours: 24,
    nowMs,
  });
  const byFull = matchBinancePayTransaction({
    transactions: sampleTxs,
    orderIdInput: 'M_P_71505104267788288',
    expectedAmount: 0.17,
    maxAgeHours: 24,
    nowMs,
  });
  assert.equal(byNum.ok, true);
  assert.equal(byFull.ok, true);
  assert.equal(byNum.normalizedTxid, 'binance_pay:m_p_71505104267788288');
  assert.equal(byFull.normalizedTxid, byNum.normalizedTxid);
  assert.equal(byNum.amountReceived, 0.17);

  // Outgoing (negative amount) must NEVER pass
  const outgoing = matchBinancePayTransaction({
    transactions: sampleTxs,
    orderIdInput: '99999999999999999',
    expectedAmount: 0.17,
    maxAgeHours: 24,
    nowMs,
  });
  assert.equal(outgoing.ok, false);
});
