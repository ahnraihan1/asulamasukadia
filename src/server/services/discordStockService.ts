import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { db, DiscordAccountStockRecord } from '../db/index.js';
import { CredentialVault } from '../vault/credentialVault.js';

const SETTING_KEY = 'discord_auto_deposit_config';
const DEFAULT_INTERVAL_MINUTES = 20;

export interface DiscordAutoDepositConfig {
  enabled: boolean;
  intervalMinutes: number;
  lastDepositAt: string | null;
  nextDepositAt: string | null;
  lastDepositedCount: number;
  lastBotSyncedCount: number;
  totalDepositedCount: number;
}

export interface DiscordStockItemDTO {
  id: string;
  sourceAccountId: string | null;
  robloxUsername: string;
  robloxUserId: string | null;
  sourceMode: 'AUTO_20M' | 'MANUAL';
  discordBotSynced: boolean;
  discordBotSyncedAt: string | null;
  depositedAt: string;
  hasCredential: boolean;
}

export interface DiscordStockStatusDTO extends DiscordAutoDepositConfig {
  availableInVault: number;
  totalInDiscordStock: number;
  syncedToBotCount: number;
  pendingBotSyncCount: number;
  botDbFound: boolean;
  botDbPath: string;
}

export class DiscordStockService {
  private static schedulerTimer: NodeJS.Timeout | null = null;
  private static isRunningSweep = false;

  public static resolveBotDbPath(customPath?: string): string {
    if (customPath && customPath.trim()) {
      return path.resolve(customPath.trim());
    }
    const fromEnv = (process.env.DISCORD_BOT_DB_PATH || '').trim();
    if (fromEnv) {
      return path.resolve(fromEnv);
    }
    return path.resolve(process.cwd(), 'discord-store-bot', 'data', 'store.sqlite');
  }

  public static getAutoDepositConfig(): DiscordAutoDepositConfig {
    const row = db.raw
      .prepare('SELECT value_json FROM system_settings WHERE key = ?')
      .get(SETTING_KEY) as { value_json: string } | undefined;

    const defaults: DiscordAutoDepositConfig = {
      enabled: false,
      intervalMinutes: DEFAULT_INTERVAL_MINUTES,
      lastDepositAt: null,
      nextDepositAt: null,
      lastDepositedCount: 0,
      lastBotSyncedCount: 0,
      totalDepositedCount: 0,
    };

    if (!row?.value_json) return defaults;
    try {
      const parsed = JSON.parse(row.value_json) as Partial<DiscordAutoDepositConfig>;
      return {
        enabled: Boolean(parsed.enabled),
        intervalMinutes: Math.max(1, Math.min(1440, Math.floor(Number(parsed.intervalMinutes) || DEFAULT_INTERVAL_MINUTES))),
        lastDepositAt: typeof parsed.lastDepositAt === 'string' ? parsed.lastDepositAt : null,
        nextDepositAt: typeof parsed.nextDepositAt === 'string' ? parsed.nextDepositAt : null,
        lastDepositedCount: Number(parsed.lastDepositedCount) || 0,
        lastBotSyncedCount: Number(parsed.lastBotSyncedCount) || 0,
        totalDepositedCount: Number(parsed.totalDepositedCount) || 0,
      };
    } catch {
      return defaults;
    }
  }

  private static saveAutoDepositConfig(cfg: DiscordAutoDepositConfig): void {
    const now = new Date().toISOString();
    db.raw
      .prepare(
        `INSERT INTO system_settings (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(SETTING_KEY, JSON.stringify(cfg), now);
  }

  public static updateAutoDepositConfig(params: {
    enabled?: boolean;
    intervalMinutes?: number;
    performedById?: string | null;
  }): DiscordStockStatusDTO {
    const current = this.getAutoDepositConfig();
    const intervalMinutes =
      params.intervalMinutes !== undefined
        ? Math.max(1, Math.min(1440, Math.floor(Number(params.intervalMinutes) || DEFAULT_INTERVAL_MINUTES)))
        : current.intervalMinutes;
    const enabled = params.enabled !== undefined ? Boolean(params.enabled) : current.enabled;

    let nextDepositAt = current.nextDepositAt;
    if (enabled) {
      // Schedule next 20-minute cycle if turning ON or if no future nextDepositAt exists
      const nextMs = nextDepositAt ? new Date(nextDepositAt).getTime() : 0;
      if (!current.enabled || !Number.isFinite(nextMs) || nextMs <= Date.now()) {
        nextDepositAt = new Date(Date.now() + intervalMinutes * 60_000).toISOString();
      }
    } else {
      nextDepositAt = null;
    }

    const updated: DiscordAutoDepositConfig = {
      ...current,
      enabled,
      intervalMinutes,
      nextDepositAt,
    };
    this.saveAutoDepositConfig(updated);

    db.logActivity({
      userId: params.performedById ?? null,
      action: 'UPDATE_DISCORD_AUTO_DEPOSIT',
      entityType: 'DISCORD_STOCK',
      details: { enabled, intervalMinutes, nextDepositAt },
    });

    return this.getStatus();
  }

  public static getStatus(customBotDbPath?: string): DiscordStockStatusDTO {
    const cfg = this.getAutoDepositConfig();
    const botDbPath = this.resolveBotDbPath(customBotDbPath);
    const botDbFound = fs.existsSync(botDbPath);

    const vaultRow = db.raw
      .prepare("SELECT COUNT(*) AS cnt FROM accounts WHERE deleted_at IS NULL AND registration_status = 'REGISTERED'")
      .get() as { cnt: number };

    const stockAgg = db.raw
      .prepare(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(CASE WHEN discord_bot_synced = 1 THEN 1 ELSE 0 END), 0) AS synced
         FROM discord_account_stock
         WHERE deleted_at IS NULL`
      )
      .get() as { total: number; synced: number };

    const totalInDiscordStock = Number(stockAgg?.total ?? 0);
    const syncedToBotCount = Number(stockAgg?.synced ?? 0);

    return {
      ...cfg,
      availableInVault: Number(vaultRow?.cnt ?? 0),
      totalInDiscordStock,
      syncedToBotCount,
      pendingBotSyncCount: Math.max(0, totalInDiscordStock - syncedToBotCount),
      botDbFound,
      botDbPath,
    };
  }

  /**
   * Moves registered accounts from `accounts` table -> `discord_account_stock` table,
   * preserving AES-256-GCM credentials, then pushes them directly into the Discord bot's store.sqlite.
   */
  public static depositAccountsToDiscordStock(params?: {
    quantity?: number;
    mode?: 'AUTO_20M' | 'MANUAL';
    performedById?: string | null;
    customBotDbPath?: string;
  }): {
    movedCount: number;
    botAddedCount: number;
    botDuplicates: number;
    botDbFound: boolean;
    status: DiscordStockStatusDTO;
  } {
    const mode = params?.mode ?? 'MANUAL';
    const limit =
      params?.quantity && params.quantity > 0 ? Math.floor(params.quantity) : 100_000;
    const now = new Date().toISOString();

    const movedRecords: Array<{
      stockId: string;
      robloxUsername: string;
      credentialId: string | null;
    }> = [];

    db.transaction(() => {
      const rows = db.raw
        .prepare(
          `SELECT id, roblox_username, roblox_user_id, credential_id
           FROM accounts
           WHERE deleted_at IS NULL AND registration_status = 'REGISTERED'
           ORDER BY created_at ASC, rowid ASC
           LIMIT ?`
        )
        .all(limit) as Array<{
        id: string;
        roblox_username: string;
        roblox_user_id: string | null;
        credential_id: string | null;
      }>;

      if (rows.length === 0) return;

      const insertStock = db.raw.prepare(`
        INSERT INTO discord_account_stock (
          id, source_account_id, roblox_username, roblox_user_id, credential_id,
          source_mode, discord_bot_synced, discord_bot_synced_at, deposited_by_id, deposited_at, deleted_at
        )
        VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?, ?, NULL)
      `);

      const softDeleteAccount = db.raw.prepare(
        'UPDATE accounts SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL'
      );

      for (const row of rows) {
        const stockId = crypto.randomUUID();
        insertStock.run(
          stockId,
          row.id,
          row.roblox_username,
          row.roblox_user_id,
          row.credential_id,
          mode,
          params?.performedById ?? null,
          now
        );
        // Move out of main accounts table (keep credential_metadata intact so AES-256-GCM stays readable)
        softDeleteAccount.run(now, now, row.id);
        movedRecords.push({
          stockId,
          robloxUsername: row.roblox_username,
          credentialId: row.credential_id,
        });
      }

      db.logActivity({
        userId: params?.performedById ?? null,
        action: mode === 'AUTO_20M' ? 'AUTO_DEPOSIT_DISCORD_STOCK' : 'MANUAL_DEPOSIT_DISCORD_STOCK',
        entityType: 'DISCORD_STOCK',
        details: { movedCount: movedRecords.length, mode },
      });
    });

    // Push newly deposited & any pending unsynced rows to Discord Bot's store.sqlite
    const syncRes = this.retrySyncPendingToBot(params?.customBotDbPath);

    // Update auto-deposit schedule timestamps & counters
    const cfg = this.getAutoDepositConfig();
    const updatedCfg: DiscordAutoDepositConfig = {
      ...cfg,
      lastDepositAt: now,
      nextDepositAt: cfg.enabled
        ? new Date(Date.now() + cfg.intervalMinutes * 60_000).toISOString()
        : null,
      lastDepositedCount: movedRecords.length,
      lastBotSyncedCount: syncRes.botAddedCount,
      totalDepositedCount: cfg.totalDepositedCount + movedRecords.length,
    };
    this.saveAutoDepositConfig(updatedCfg);

    return {
      movedCount: movedRecords.length,
      botAddedCount: syncRes.botAddedCount,
      botDuplicates: syncRes.botDuplicates,
      botDbFound: syncRes.botDbFound,
      status: this.getStatus(params?.customBotDbPath),
    };
  }

  /**
   * Pushes all unsynced `discord_account_stock` rows into `discord-store-bot/data/store.sqlite` (`stock_items`).
   */
  public static retrySyncPendingToBot(customBotDbPath?: string): {
    syncedRows: number;
    botAddedCount: number;
    botDuplicates: number;
    botDbFound: boolean;
  } {
    const botDbPath = this.resolveBotDbPath(customBotDbPath);
    if (!fs.existsSync(botDbPath)) {
      return { syncedRows: 0, botAddedCount: 0, botDuplicates: 0, botDbFound: false };
    }

    const pending = db.raw
      .prepare(
        `SELECT id, roblox_username, credential_id
         FROM discord_account_stock
         WHERE deleted_at IS NULL AND discord_bot_synced = 0
         ORDER BY deposited_at ASC, rowid ASC`
      )
      .all() as Array<{
      id: string;
      roblox_username: string;
      credential_id: string | null;
    }>;

    if (pending.length === 0) {
      return { syncedRows: 0, botAddedCount: 0, botDuplicates: 0, botDbFound: true };
    }

    const now = new Date().toISOString();
    let botAddedCount = 0;
    let botDuplicates = 0;
    const syncedIds: string[] = [];

    const botDb = new DatabaseSync(botDbPath);
    try {
      botDb.exec('PRAGMA busy_timeout = 5000;');
      const insertBotItem = botDb.prepare(`
        INSERT OR IGNORE INTO stock_items (product_code, payload, status, created_at)
        VALUES ('fresh', ?, 'AVAILABLE', ?)
      `);

      botDb.exec('BEGIN IMMEDIATE');
      try {
        for (const item of pending) {
          const formatted = CredentialVault.formatAccountCredentialLine(
            item.roblox_username,
            item.credential_id
          ).trim();
          if (!formatted) continue;
          const res = insertBotItem.run(formatted, now);
          if (Number(res.changes) > 0) botAddedCount++;
          else botDuplicates++;
          syncedIds.push(item.id);
        }
        botDb.exec('COMMIT');
      } catch (err) {
        botDb.exec('ROLLBACK');
        throw err;
      }
    } finally {
      botDb.close();
    }

    if (syncedIds.length > 0) {
      db.transaction(() => {
        const markSynced = db.raw.prepare(
          'UPDATE discord_account_stock SET discord_bot_synced = 1, discord_bot_synced_at = ? WHERE id = ?'
        );
        for (const id of syncedIds) {
          markSynced.run(now, id);
        }
      });
    }

    return {
      syncedRows: syncedIds.length,
      botAddedCount,
      botDuplicates,
      botDbFound: true,
    };
  }

  public static listDiscordStock(params?: {
    page?: number;
    limit?: number;
    search?: string;
    syncFilter?: 'ALL' | 'SYNCED' | 'PENDING';
  }): {
    items: DiscordStockItemDTO[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  } {
    const page = Math.max(1, params?.page ?? 1);
    const limit = Math.max(1, Math.min(200, params?.limit ?? 25));
    const offset = (page - 1) * limit;

    const conditions: string[] = ['deleted_at IS NULL'];
    const values: Array<string | number> = [];

    if (params?.search && params.search.trim()) {
      conditions.push('(LOWER(roblox_username) LIKE ? OR LOWER(COALESCE(roblox_user_id, \'\')) LIKE ?)');
      const pat = `%${params.search.trim().toLowerCase()}%`;
      values.push(pat, pat);
    }
    if (params?.syncFilter === 'SYNCED') {
      conditions.push('discord_bot_synced = 1');
    } else if (params?.syncFilter === 'PENDING') {
      conditions.push('discord_bot_synced = 0');
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const countRow = db.raw
      .prepare(`SELECT COUNT(*) AS total FROM discord_account_stock ${whereClause}`)
      .get(...values) as { total: number };
    const total = Number(countRow?.total ?? 0);

    const rows = db.raw
      .prepare(
        `SELECT * FROM discord_account_stock
         ${whereClause}
         ORDER BY deposited_at DESC, rowid DESC
         LIMIT ? OFFSET ?`
      )
      .all(...values, limit, offset) as unknown as DiscordAccountStockRecord[];

    return {
      items: rows.map((r) => ({
        id: r.id,
        sourceAccountId: r.source_account_id,
        robloxUsername: r.roblox_username,
        robloxUserId: r.roblox_user_id,
        sourceMode: r.source_mode,
        discordBotSynced: r.discord_bot_synced === 1,
        discordBotSyncedAt: r.discord_bot_synced_at,
        depositedAt: r.deposited_at,
        hasCredential: Boolean(r.credential_id),
      })),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  public static exportDiscordStockFormatted(params?: { search?: string }): {
    count: number;
    lines: string[];
    text: string;
  } {
    const conditions: string[] = ['deleted_at IS NULL'];
    const values: string[] = [];

    if (params?.search && params.search.trim()) {
      conditions.push('LOWER(roblox_username) LIKE ?');
      values.push(`%${params.search.trim().toLowerCase()}%`);
    }

    const rows = db.raw
      .prepare(
        `SELECT roblox_username, credential_id
         FROM discord_account_stock
         WHERE ${conditions.join(' AND ')}
         ORDER BY deposited_at DESC, rowid DESC`
      )
      .all(...values) as Array<{ roblox_username: string; credential_id: string | null }>;

    const lines = rows.map((r) =>
      CredentialVault.formatAccountCredentialLine(r.roblox_username, r.credential_id)
    );
    return {
      count: lines.length,
      lines,
      text: lines.join('\n'),
    };
  }

  public static deleteDiscordStock(params: {
    ids?: string[];
    clearAll?: boolean;
    performedById?: string | null;
  }): { deletedCount: number } {
    const now = new Date().toISOString();
    let deletedCount = 0;

    db.transaction(() => {
      if (params.clearAll) {
        const res = db.raw
          .prepare('UPDATE discord_account_stock SET deleted_at = ? WHERE deleted_at IS NULL')
          .run(now);
        deletedCount = Number(res.changes ?? 0);
      } else if (Array.isArray(params.ids) && params.ids.length > 0) {
        const stmt = db.raw.prepare(
          'UPDATE discord_account_stock SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL'
        );
        for (const id of params.ids) {
          const res = stmt.run(now, id);
          deletedCount += Number(res.changes ?? 0);
        }
      }

      if (deletedCount > 0) {
        db.logActivity({
          userId: params.performedById ?? null,
          action: 'DELETE_DISCORD_STOCK',
          entityType: 'DISCORD_STOCK',
          details: { deletedCount, clearAll: Boolean(params.clearAll) },
        });
      }
    });

    return { deletedCount };
  }

  /**
   * Starts the background 20-minute auto-deposit scheduler (checks every 20 seconds).
   */
  public static startAutoDepositScheduler(): void {
    if (this.schedulerTimer) return;
    this.schedulerTimer = setInterval(() => {
      if (this.isRunningSweep) return;
      this.isRunningSweep = true;
      try {
        const cfg = this.getAutoDepositConfig();
        if (!cfg.enabled) return;

        const nextMs = cfg.nextDepositAt ? new Date(cfg.nextDepositAt).getTime() : 0;
        if (!Number.isFinite(nextMs) || Date.now() >= nextMs) {
          const res = this.depositAccountsToDiscordStock({ mode: 'AUTO_20M' });
          if (res.movedCount > 0 || res.botAddedCount > 0) {
            console.log(
              `[DISCORD-AUTO-DEPOSIT] Moved ${res.movedCount} account(s) -> discord_account_stock (bot synced: +${res.botAddedCount})`
            );
          }
        }
      } catch (err) {
        console.error('[DISCORD-AUTO-DEPOSIT] Scheduler error:', err);
      } finally {
        this.isRunningSweep = false;
      }
    }, 20_000);
    this.schedulerTimer.unref?.();
  }

  public static stopAutoDepositScheduler(): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }
}
