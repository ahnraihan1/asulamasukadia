import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type ProductCode = 'fresh';
export type PaymentCurrency = 'USDT_BEP20' | 'LTC' | 'BINANCE_PAY';

export interface ProductRecord {
  code: ProductCode;
  name: string;
  emoji: string;
  subtitle: string;
  priceUsdt: number;
  priceLtc: number;
  soldCount: number;
  availableStock: number;
  reservedStock: number;
}

export interface OrderRecord {
  id: string;
  userId: string;
  username: string;
  productCode: ProductCode;
  quantity: number;
  currency: PaymentCurrency;
  expectedAmount: number;
  amountReceived: number | null;
  txid: string | null;
  status: 'PENDING' | 'COMPLETED' | 'EXPIRED' | 'CANCELLED';
  createdAt: string;
  expiresAt: string;
  completedAt: string | null;
}

export interface StoreStats {
  products: ProductRecord[];
  completedOrders: number;
  pendingOrders: number;
  totalUsdtRevenue: number;
  totalLtcRevenue: number;
}

export class StoreDatabase {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.initSchema();
  }

  public close(): void {
    this.db.close();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS products (
        code TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        emoji TEXT NOT NULL,
        subtitle TEXT NOT NULL,
        price_usdt REAL NOT NULL,
        price_ltc REAL NOT NULL,
        sold_count INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS stock_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_code TEXT NOT NULL REFERENCES products(code),
        payload TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'AVAILABLE',
        reserved_by_order_id TEXT,
        reserved_until TEXT,
        sold_to_user_id TEXT,
        sold_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_stock_product_status
        ON stock_items(product_code, status);
      CREATE INDEX IF NOT EXISTS idx_stock_reserved_order
        ON stock_items(reserved_by_order_id);

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        username TEXT NOT NULL,
        product_code TEXT NOT NULL REFERENCES products(code),
        quantity INTEGER NOT NULL,
        currency TEXT NOT NULL,
        expected_amount REAL NOT NULL,
        amount_received REAL,
        txid TEXT,
        status TEXT NOT NULL DEFAULT 'PENDING',
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        completed_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_orders_status_expires
        ON orders(status, expires_at);
      CREATE INDEX IF NOT EXISTS idx_orders_user
        ON orders(user_id, status);

      CREATE TABLE IF NOT EXISTS claimed_txids (
        txid TEXT PRIMARY KEY,
        currency TEXT NOT NULL,
        order_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        amount_received REAL NOT NULL,
        claimed_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    const seedStmt = this.db.prepare(`
      INSERT OR IGNORE INTO products (code, name, emoji, subtitle, price_usdt, price_ltc, sold_count)
      VALUES (?, ?, ?, ?, ?, ?, 0)
    `);
    seedStmt.run('fresh', 'Fresh Global Cookie', '⚡', 'Freshly generated • 1 buyer only', 0.017, 0.00039);

    // Clean up legacy 'aged' product if present and unused
    try {
      this.db.prepare("DELETE FROM stock_items WHERE product_code = 'aged' AND status = 'AVAILABLE'").run();
      this.db.prepare("DELETE FROM products WHERE code = 'aged'").run();
    } catch {
      // keep if historical orders reference it; getProducts() filters to active 'fresh' only
    }
  }

  public getSetting(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
      | { value: string }
      | undefined;
    return row ? row.value : null;
  }

  public setSetting(key: string, value: string): void {
    this.db
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, value);
  }

  public getWallet(currency: PaymentCurrency, fallback: string): string {
    const key =
      currency === 'USDT_BEP20'
        ? 'wallet_usdt_bep20'
        : currency === 'LTC'
          ? 'wallet_ltc'
          : 'wallet_binance_pay';
    const stored = this.getSetting(key);
    return (stored && stored.trim()) || fallback.trim();
  }

  public setWallet(currency: PaymentCurrency, address: string): void {
    const key =
      currency === 'USDT_BEP20'
        ? 'wallet_usdt_bep20'
        : currency === 'LTC'
          ? 'wallet_ltc'
          : 'wallet_binance_pay';
    this.setSetting(key, address.trim());
  }

  public getProducts(): ProductRecord[] {
    this.expireStaleOrders();
    const rows = this.db
      .prepare(`
        SELECT
          p.code,
          p.name,
          p.emoji,
          p.subtitle,
          p.price_usdt,
          p.price_ltc,
          p.sold_count,
          COALESCE(SUM(CASE WHEN s.status = 'AVAILABLE' THEN 1 ELSE 0 END), 0) AS available_stock,
          COALESCE(SUM(CASE WHEN s.status = 'RESERVED' THEN 1 ELSE 0 END), 0) AS reserved_stock
        FROM products p
        LEFT JOIN stock_items s ON s.product_code = p.code
        WHERE p.code = 'fresh'
        GROUP BY p.code
      `)
      .all() as Array<{
      code: ProductCode;
      name: string;
      emoji: string;
      subtitle: string;
      price_usdt: number;
      price_ltc: number;
      sold_count: number;
      available_stock: number;
      reserved_stock: number;
    }>;

    return rows.map((r) => ({
      code: r.code,
      name: r.name,
      emoji: r.emoji,
      subtitle: r.subtitle,
      priceUsdt: r.price_usdt,
      priceLtc: r.price_ltc,
      soldCount: r.sold_count,
      availableStock: Number(r.available_stock),
      reservedStock: Number(r.reserved_stock),
    }));
  }

  public getProduct(code: ProductCode): ProductRecord | null {
    return this.getProducts().find((p) => p.code === code) ?? null;
  }

  public updateProductPrice(code: ProductCode, priceUsdt: number, priceLtc: number): ProductRecord {
    this.db
      .prepare('UPDATE products SET price_usdt = ?, price_ltc = ? WHERE code = ?')
      .run(priceUsdt, priceLtc, code);
    const updated = this.getProduct(code);
    if (!updated) throw new Error(`Product ${code} not found.`);
    return updated;
  }

  public addStock(
    productCode: ProductCode,
    rawLines: string[]
  ): { added: number; duplicates: number; totalAvailable: number } {
    const cleaned = rawLines
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    const now = new Date().toISOString();
    let added = 0;
    let duplicates = 0;

    const insertStmt = this.db.prepare(`
      INSERT OR IGNORE INTO stock_items (product_code, payload, status, created_at)
      VALUES (?, ?, 'AVAILABLE', ?)
    `);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const line of cleaned) {
        const res = insertStmt.run(productCode, line, now);
        if (Number(res.changes) > 0) added++;
        else duplicates++;
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const product = this.getProduct(productCode);
    return {
      added,
      duplicates,
      totalAvailable: product?.availableStock ?? 0,
    };
  }

  public clearStock(
    productCode: ProductCode,
    amount?: number
  ): { removedCount: number; removedItems: string[]; remainingAvailable: number } {
    this.expireStaleOrders();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const rows =
        amount && amount > 0
          ? (this.db
              .prepare(
                "SELECT id, payload FROM stock_items WHERE product_code = ? AND status = 'AVAILABLE' ORDER BY id DESC LIMIT ?"
              )
              .all(productCode, Math.floor(amount)) as Array<{ id: number; payload: string }>)
          : (this.db
              .prepare(
                "SELECT id, payload FROM stock_items WHERE product_code = ? AND status = 'AVAILABLE' ORDER BY id ASC"
              )
              .all(productCode) as Array<{ id: number; payload: string }>);

      const delStmt = this.db.prepare('DELETE FROM stock_items WHERE id = ?');
      for (const r of rows) {
        delStmt.run(r.id);
      }
      this.db.exec('COMMIT');

      const product = this.getProduct(productCode);
      return {
        removedCount: rows.length,
        removedItems: rows.map((r) => r.payload),
        remainingAvailable: product?.availableStock ?? 0,
      };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public expireStaleOrders(): number {
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const stale = this.db
        .prepare("SELECT id FROM orders WHERE status = 'PENDING' AND expires_at <= ?")
        .all(now) as Array<{ id: string }>;

      if (stale.length === 0) {
        this.db.exec('COMMIT');
        return 0;
      }

      const updateOrder = this.db.prepare("UPDATE orders SET status = 'EXPIRED' WHERE id = ?");
      const releaseStock = this.db.prepare(`
        UPDATE stock_items
        SET status = 'AVAILABLE', reserved_by_order_id = NULL, reserved_until = NULL
        WHERE reserved_by_order_id = ? AND status = 'RESERVED'
      `);

      for (const row of stale) {
        updateOrder.run(row.id);
        releaseStock.run(row.id);
      }

      this.db.exec('COMMIT');
      return stale.length;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public getUserPendingOrders(userId: string): OrderRecord[] {
    this.expireStaleOrders();
    const rows = this.db
      .prepare("SELECT * FROM orders WHERE user_id = ? AND status = 'PENDING' ORDER BY created_at DESC")
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapOrderRow(r));
  }

  public getOrderById(orderId: string): OrderRecord | null {
    const row = this.db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId.trim().toUpperCase()) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapOrderRow(row) : null;
  }

  public getOrderByTxid(txid: string): OrderRecord | null {
    const norm = txid.trim().toLowerCase();
    const row = this.db.prepare('SELECT * FROM orders WHERE LOWER(txid) = ?').get(norm) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapOrderRow(row) : null;
  }

  public isTxidClaimed(txid: string): boolean {
    const norm = txid.trim().toLowerCase();
    const row = this.db.prepare('SELECT txid FROM claimed_txids WHERE txid = ?').get(norm);
    return Boolean(row);
  }

  public createOrderAndReserve(params: {
    userId: string;
    username: string;
    productCode: ProductCode;
    quantity: number;
    currency: PaymentCurrency;
    expiryMinutes: number;
  }): OrderRecord {
    const qty = Math.floor(params.quantity);
    if (!Number.isFinite(qty) || qty < 1) {
      throw new Error('Minimum order quantity is 1.');
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresIso = new Date(nowMs + params.expiryMinutes * 60_000).toISOString();
    const orderId = `KZX-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      // Release any expired orders first inside the same lock
      const stale = this.db
        .prepare("SELECT id FROM orders WHERE status = 'PENDING' AND expires_at <= ?")
        .all(nowIso) as Array<{ id: string }>;
      for (const s of stale) {
        this.db.prepare("UPDATE orders SET status = 'EXPIRED' WHERE id = ?").run(s.id);
        this.db
          .prepare(
            "UPDATE stock_items SET status = 'AVAILABLE', reserved_by_order_id = NULL, reserved_until = NULL WHERE reserved_by_order_id = ? AND status = 'RESERVED'"
          )
          .run(s.id);
      }

      // Limit 2 active pending orders per user to prevent stock griefing
      const userActive = this.db
        .prepare("SELECT COUNT(*) AS c FROM orders WHERE user_id = ? AND status = 'PENDING'")
        .get(params.userId) as { c: number };
      if (Number(userActive.c) >= 2) {
        throw new Error(
          'You already have 2 active unpaid orders. Please complete or cancel an existing order first.'
        );
      }

      const prod = this.db
        .prepare('SELECT price_usdt, price_ltc FROM products WHERE code = ?')
        .get(params.productCode) as { price_usdt: number; price_ltc: number } | undefined;
      if (!prod) {
        throw new Error(`Product ${params.productCode} not found.`);
      }

      const availableRows = this.db
        .prepare("SELECT id FROM stock_items WHERE product_code = ? AND status = 'AVAILABLE' ORDER BY id ASC LIMIT ?")
        .all(params.productCode, qty) as Array<{ id: number }>;

      if (availableRows.length < qty) {
        throw new Error(
          `Insufficient stock. Currently available: ${availableRows.length}, requested: ${qty}.`
        );
      }

      const unitPrice = params.currency === 'LTC' ? prod.price_ltc : prod.price_usdt;
      const decimals = params.currency === 'LTC' ? 8 : 6;
      const expectedAmount = Number((unitPrice * qty).toFixed(decimals));

      this.db
        .prepare(`
          INSERT INTO orders (id, user_id, username, product_code, quantity, currency, expected_amount, status, created_at, expires_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)
        `)
        .run(
          orderId,
          params.userId,
          params.username,
          params.productCode,
          qty,
          params.currency,
          expectedAmount,
          nowIso,
          expiresIso
        );

      const reserveStmt = this.db.prepare(`
        UPDATE stock_items
        SET status = 'RESERVED', reserved_by_order_id = ?, reserved_until = ?
        WHERE id = ? AND status = 'AVAILABLE'
      `);
      for (const row of availableRows) {
        reserveStmt.run(orderId, expiresIso, row.id);
      }

      this.db.exec('COMMIT');

      return {
        id: orderId,
        userId: params.userId,
        username: params.username,
        productCode: params.productCode,
        quantity: qty,
        currency: params.currency,
        expectedAmount,
        amountReceived: null,
        txid: null,
        status: 'PENDING',
        createdAt: nowIso,
        expiresAt: expiresIso,
        completedAt: null,
      };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public cancelOrder(orderId: string, requestUserId?: string): boolean {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const order = this.db.prepare('SELECT user_id, status FROM orders WHERE id = ?').get(orderId) as
        | { user_id: string; status: string }
        | undefined;
      if (!order || order.status !== 'PENDING') {
        this.db.exec('COMMIT');
        return false;
      }
      if (requestUserId && order.user_id !== requestUserId) {
        this.db.exec('COMMIT');
        return false;
      }

      this.db.prepare("UPDATE orders SET status = 'CANCELLED' WHERE id = ?").run(orderId);
      this.db
        .prepare(
          "UPDATE stock_items SET status = 'AVAILABLE', reserved_by_order_id = NULL, reserved_until = NULL WHERE reserved_by_order_id = ? AND status = 'RESERVED'"
        )
        .run(orderId);
      this.db.exec('COMMIT');
      return true;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public completeOrderWithTxid(params: {
    orderId: string;
    txid: string;
    amountReceived: number;
  }): { order: OrderRecord; items: string[] } {
    const normTxid = params.txid.trim().toLowerCase();
    const nowIso = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const rawOrder = this.db.prepare('SELECT * FROM orders WHERE id = ?').get(params.orderId) as
        | Record<string, unknown>
        | undefined;
      if (!rawOrder) {
        throw new Error('Order not found.');
      }
      const order = this.mapOrderRow(rawOrder);
      if (order.status !== 'PENDING') {
        throw new Error(`Order ${order.id} is no longer active (status: ${order.status}).`);
      }

      const existingTx = this.db.prepare('SELECT order_id FROM claimed_txids WHERE txid = ?').get(normTxid) as
        | { order_id: string }
        | undefined;
      if (existingTx) {
        throw new Error(`This TXID has already been claimed for order ${existingTx.order_id}.`);
      }

      const reservedItems = this.db
        .prepare("SELECT id, payload FROM stock_items WHERE reserved_by_order_id = ? AND status = 'RESERVED' ORDER BY id ASC")
        .all(order.id) as Array<{ id: number; payload: string }>;

      if (reservedItems.length < order.quantity) {
        throw new Error('Reserved stock for this order is incomplete. Please contact staff.');
      }

      // Claim TXID atomically (UNIQUE PK blocks any race condition)
      this.db
        .prepare(`
          INSERT INTO claimed_txids (txid, currency, order_id, user_id, amount_received, claimed_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `)
        .run(normTxid, order.currency, order.id, order.userId, params.amountReceived, nowIso);

      const markSold = this.db.prepare(`
        UPDATE stock_items
        SET status = 'SOLD', sold_to_user_id = ?, sold_at = ?, reserved_until = NULL
        WHERE id = ?
      `);
      for (const item of reservedItems) {
        markSold.run(order.userId, nowIso, item.id);
      }

      this.db
        .prepare('UPDATE products SET sold_count = sold_count + ? WHERE code = ?')
        .run(reservedItems.length, order.productCode);

      this.db
        .prepare(`
          UPDATE orders
          SET status = 'COMPLETED', txid = ?, amount_received = ?, completed_at = ?
          WHERE id = ?
        `)
        .run(normTxid, params.amountReceived, nowIso, order.id);

      this.db.exec('COMMIT');

      return {
        order: {
          ...order,
          status: 'COMPLETED',
          txid: normTxid,
          amountReceived: params.amountReceived,
          completedAt: nowIso,
        },
        items: reservedItems.map((i) => i.payload),
      };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public takeReplacementStock(params: {
    productCode: ProductCode;
    quantity: number;
    targetUserId: string;
  }): string[] {
    const qty = Math.max(1, Math.floor(params.quantity));
    const nowIso = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const rows = this.db
        .prepare("SELECT id, payload FROM stock_items WHERE product_code = ? AND status = 'AVAILABLE' ORDER BY id ASC LIMIT ?")
        .all(params.productCode, qty) as Array<{ id: number; payload: string }>;

      if (rows.length < qty) {
        throw new Error(`Insufficient ${params.productCode} stock for replacement (available: ${rows.length}).`);
      }

      const stmt = this.db.prepare(`
        UPDATE stock_items
        SET status = 'SOLD', sold_to_user_id = ?, sold_at = ?
        WHERE id = ?
      `);
      for (const r of rows) {
        stmt.run(`REPLACE:${params.targetUserId}`, nowIso, r.id);
      }
      this.db.exec('COMMIT');
      return rows.map((r) => r.payload);
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  /**
   * Given a list of Roblox usernames previously synced from RAGE, returns those
   * that are NO LONGER AVAILABLE or RESERVED in `stock_items` (i.e. already SOLD,
   * sent via /replace, or removed via /clearstock).
   */
  public findConsumedUsernames(usernames: string[]): string[] {
    return this.findConsumedDetails(usernames).map((d) => d.username);
  }

  public findConsumedDetails(usernames: string[]): Array<{
    username: string;
    reason: 'SOLD' | 'REPLACE' | 'CLEARED';
    recipient: string | null;
    orderId: string | null;
    occurredAt: string | null;
    botItemId: number | null;
  }> {
    if (!Array.isArray(usernames) || usernames.length === 0) return [];
    const rows = this.db
      .prepare(
        `SELECT id,
                LOWER(CASE WHEN instr(payload, ':') > 0 THEN substr(payload, 1, instr(payload, ':') - 1) ELSE payload END) AS uname,
                status,
                sold_to_user_id,
                sold_at,
                reserved_by_order_id
         FROM stock_items`
      )
      .all() as Array<{
      id: number;
      uname: string;
      status: string;
      sold_to_user_id: string | null;
      sold_at: string | null;
      reserved_by_order_id: string | null;
    }>;

    const activeSet = new Set<string>();
    const soldMap = new Map<
      string,
      {
        id: number;
        soldTo: string | null;
        soldAt: string | null;
        orderId: string | null;
      }
    >();
    for (const r of rows) {
      const uname = String(r.uname || '').trim().toLowerCase();
      if (!uname) continue;
      if (r.status === 'AVAILABLE' || r.status === 'RESERVED') {
        activeSet.add(uname);
      } else if (r.status === 'SOLD') {
        soldMap.set(uname, {
          id: r.id,
          soldTo: r.sold_to_user_id,
          soldAt: r.sold_at,
          orderId: r.reserved_by_order_id,
        });
      }
    }

    const details: Array<{
      username: string;
      reason: 'SOLD' | 'REPLACE' | 'CLEARED';
      recipient: string | null;
      orderId: string | null;
      occurredAt: string | null;
      botItemId: number | null;
    }> = [];
    for (const raw of usernames) {
      const cleaned = String(raw || '').trim();
      if (!cleaned) continue;
      const lower = cleaned.toLowerCase();
      if (activeSet.has(lower)) continue;
      const soldInfo = soldMap.get(lower);
      if (soldInfo) {
        const rawSoldTo = String(soldInfo.soldTo || '').trim();
        const isReplace = rawSoldTo.startsWith('REPLACE:');
        details.push({
          username: cleaned,
          reason: isReplace ? 'REPLACE' : 'SOLD',
          recipient: isReplace ? rawSoldTo.slice('REPLACE:'.length) || null : rawSoldTo || null,
          orderId: soldInfo.orderId || null,
          occurredAt: soldInfo.soldAt || null,
          botItemId: soldInfo.id,
        });
      } else {
        details.push({
          username: cleaned,
          reason: 'CLEARED',
          recipient: null,
          orderId: null,
          occurredAt: null,
          botItemId: null,
        });
      }
    }
    return details;
  }

  /**
   * Removes matching AVAILABLE stock payloads (never touches SOLD or RESERVED rows),
   * e.g. when an admin takes stock manually from the RAGE web dashboard.
   */
  public removeAvailableByPayloads(
    productCode: ProductCode,
    payloads: string[]
  ): { removedCount: number; remainingAvailable: number } {
    const cleaned = Array.from(
      new Set((payloads || []).map((p) => String(p || '').trim()).filter((p) => p.length > 0))
    );
    let removedCount = 0;
    if (cleaned.length > 0) {
      const delStmt = this.db.prepare(
        "DELETE FROM stock_items WHERE product_code = ? AND payload = ? AND status = 'AVAILABLE'"
      );
      this.db.exec('BEGIN IMMEDIATE');
      try {
        for (const payload of cleaned) {
          const res = delStmt.run(productCode, payload);
          removedCount += Number(res.changes ?? 0);
        }
        this.db.exec('COMMIT');
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }
    }
    const product = this.getProduct(productCode);
    return {
      removedCount,
      remainingAvailable: product?.availableStock ?? 0,
    };
  }

  public getStats(): StoreStats {
    const products = this.getProducts();
    const agg = this.db
      .prepare(`
        SELECT
          SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_orders,
          SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending_orders,
          COALESCE(SUM(CASE WHEN status = 'COMPLETED' AND currency IN ('USDT_BEP20', 'BINANCE_PAY') THEN COALESCE(amount_received, expected_amount) ELSE 0 END), 0) AS total_usdt,
          COALESCE(SUM(CASE WHEN status = 'COMPLETED' AND currency = 'LTC' THEN COALESCE(amount_received, expected_amount) ELSE 0 END), 0) AS total_ltc
        FROM orders
      `)
      .get() as {
      completed_orders: number | null;
      pending_orders: number | null;
      total_usdt: number | null;
      total_ltc: number | null;
    };

    return {
      products,
      completedOrders: Number(agg.completed_orders ?? 0),
      pendingOrders: Number(agg.pending_orders ?? 0),
      totalUsdtRevenue: Number((agg.total_usdt ?? 0).toFixed(6)),
      totalLtcRevenue: Number((agg.total_ltc ?? 0).toFixed(8)),
    };
  }

  private mapOrderRow(row: Record<string, unknown>): OrderRecord {
    return {
      id: String(row.id),
      userId: String(row.user_id),
      username: String(row.username),
      productCode: row.product_code as ProductCode,
      quantity: Number(row.quantity),
      currency: row.currency as PaymentCurrency,
      expectedAmount: Number(row.expected_amount),
      amountReceived: row.amount_received !== null && row.amount_received !== undefined ? Number(row.amount_received) : null,
      txid: row.txid ? String(row.txid) : null,
      status: row.status as OrderRecord['status'],
      createdAt: String(row.created_at),
      expiresAt: String(row.expires_at),
      completedAt: row.completed_at ? String(row.completed_at) : null,
    };
  }
}
