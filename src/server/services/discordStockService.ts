import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { db, DiscordAccountStockRecord } from '../db/index.js';
import { CredentialVault, EncryptedEnvelope } from '../vault/credentialVault.js';
import { AccountHistoryService, RecordAccountHistoryInput } from './accountHistoryService.js';

const SETTING_KEY = 'discord_auto_deposit_config';
const DEFAULT_INTERVAL_MINUTES = 20;

interface StoredAutoDepositConfig {
  enabled: boolean;
  intervalMinutes: number;
  lastDepositAt: string | null;
  nextDepositAt: string | null;
  lastDepositedCount: number;
  lastBotSyncedCount: number;
  totalDepositedCount: number;
  remoteSyncUrl: string;
  remoteSyncSecretEnc: EncryptedEnvelope | null;
  vpsLabel: string;
  lastSyncError: string | null;
}

export interface DiscordAutoDepositConfig {
  enabled: boolean;
  intervalMinutes: number;
  lastDepositAt: string | null;
  nextDepositAt: string | null;
  lastDepositedCount: number;
  lastBotSyncedCount: number;
  totalDepositedCount: number;
  remoteSyncUrl: string;
  hasRemoteSyncSecret: boolean;
  vpsLabel: string;
  lastSyncError: string | null;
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
  syncMode: 'REMOTE_HTTP' | 'LOCAL_SQLITE' | 'DISCONNECTED';
}

export function normalizeRemoteSyncUrls(rawUrl: string): {
  restockUrl: string;
  healthUrl: string;
  checkConsumedUrl: string;
  removeStockUrl: string;
} | null {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;

  const baseUrl = trimmed.replace(/\/api\/(restock|health|check-consumed|remove-stock)$/i, '');
  return {
    restockUrl: `${baseUrl}/api/restock`,
    healthUrl: `${baseUrl}/api/health`,
    checkConsumedUrl: `${baseUrl}/api/check-consumed`,
    removeStockUrl: `${baseUrl}/api/remove-stock`,
  };
}

export class DiscordStockService {
  private static schedulerTimer: NodeJS.Timeout | null = null;
  private static isRunningSweep = false;
  private static lastLocalReconcileStamp = new Map<string, string>();
  private static lastRemoteReconcileAtMs = 0;
  private static syncInFlight = new Map<
    string,
    Promise<{
      syncedRows: number;
      botAddedCount: number;
      botDuplicates: number;
      botDbFound: boolean;
      syncMode: DiscordStockStatusDTO['syncMode'];
      syncError: string | null;
    }>
  >();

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

  private static loadStoredConfig(): StoredAutoDepositConfig {
    const row = db.raw
      .prepare('SELECT value_json FROM system_settings WHERE key = ?')
      .get(SETTING_KEY) as { value_json: string } | undefined;

    const envUrl = (process.env.DISCORD_REMOTE_SYNC_URL || '').trim();
    const defaults: StoredAutoDepositConfig = {
      enabled: false,
      intervalMinutes: DEFAULT_INTERVAL_MINUTES,
      lastDepositAt: null,
      nextDepositAt: null,
      lastDepositedCount: 0,
      lastBotSyncedCount: 0,
      totalDepositedCount: 0,
      remoteSyncUrl: envUrl,
      remoteSyncSecretEnc: null,
      vpsLabel: (process.env.RAGE_VPS_LABEL || os.hostname() || 'VPS-1').slice(0, 48),
      lastSyncError: null,
    };

    if (!row?.value_json) return defaults;
    try {
      const parsed = JSON.parse(row.value_json) as Partial<StoredAutoDepositConfig>;
      return {
        enabled: Boolean(parsed.enabled),
        intervalMinutes: Math.max(
          1,
          Math.min(1440, Math.floor(Number(parsed.intervalMinutes) || DEFAULT_INTERVAL_MINUTES))
        ),
        lastDepositAt: typeof parsed.lastDepositAt === 'string' ? parsed.lastDepositAt : null,
        nextDepositAt: typeof parsed.nextDepositAt === 'string' ? parsed.nextDepositAt : null,
        lastDepositedCount: Number(parsed.lastDepositedCount) || 0,
        lastBotSyncedCount: Number(parsed.lastBotSyncedCount) || 0,
        totalDepositedCount: Number(parsed.totalDepositedCount) || 0,
        remoteSyncUrl: typeof parsed.remoteSyncUrl === 'string' ? parsed.remoteSyncUrl : envUrl,
        remoteSyncSecretEnc: parsed.remoteSyncSecretEnc ?? null,
        vpsLabel:
          typeof parsed.vpsLabel === 'string' && parsed.vpsLabel.trim()
            ? parsed.vpsLabel.trim().slice(0, 48)
            : defaults.vpsLabel,
        lastSyncError: typeof parsed.lastSyncError === 'string' ? parsed.lastSyncError : null,
      };
    } catch {
      return defaults;
    }
  }

  private static resolveRemoteSecret(stored: StoredAutoDepositConfig): string {
    if (stored.remoteSyncSecretEnc) {
      try {
        return CredentialVault.decryptSecret(stored.remoteSyncSecretEnc).trim();
      } catch {
        // fallback to env if key rotated
      }
    }
    return (process.env.DISCORD_REMOTE_SYNC_SECRET || '').trim();
  }

  private static saveStoredConfig(cfg: StoredAutoDepositConfig): void {
    const now = new Date().toISOString();
    db.raw
      .prepare(
        `INSERT INTO system_settings (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(SETTING_KEY, JSON.stringify(cfg), now);
  }

  public static getAutoDepositConfig(): DiscordAutoDepositConfig {
    const stored = this.loadStoredConfig();
    const secret = this.resolveRemoteSecret(stored);
    return {
      enabled: stored.enabled,
      intervalMinutes: stored.intervalMinutes,
      lastDepositAt: stored.lastDepositAt,
      nextDepositAt: stored.nextDepositAt,
      lastDepositedCount: stored.lastDepositedCount,
      lastBotSyncedCount: stored.lastBotSyncedCount,
      totalDepositedCount: stored.totalDepositedCount,
      remoteSyncUrl: stored.remoteSyncUrl,
      hasRemoteSyncSecret: secret.length > 0,
      vpsLabel: stored.vpsLabel,
      lastSyncError: stored.lastSyncError,
    };
  }

  public static updateAutoDepositConfig(params: {
    enabled?: boolean;
    intervalMinutes?: number;
    remoteSyncUrl?: string;
    remoteSyncSecret?: string;
    clearRemoteSyncSecret?: boolean;
    vpsLabel?: string;
    performedById?: string | null;
  }): DiscordStockStatusDTO {
    const current = this.loadStoredConfig();
    const intervalMinutes =
      params.intervalMinutes !== undefined
        ? Math.max(1, Math.min(1440, Math.floor(Number(params.intervalMinutes) || DEFAULT_INTERVAL_MINUTES)))
        : current.intervalMinutes;
    const enabled = params.enabled !== undefined ? Boolean(params.enabled) : current.enabled;

    let remoteSyncUrl = current.remoteSyncUrl;
    if (params.remoteSyncUrl !== undefined) {
      const cleaned = params.remoteSyncUrl.trim();
      if (cleaned && !normalizeRemoteSyncUrls(cleaned)) {
        throw new Error('Remote Sync URL harus diawali http:// atau https://');
      }
      remoteSyncUrl = cleaned;
    }

    let remoteSyncSecretEnc = current.remoteSyncSecretEnc;
    if (params.clearRemoteSyncSecret) {
      remoteSyncSecretEnc = null;
    } else if (typeof params.remoteSyncSecret === 'string' && params.remoteSyncSecret.trim().length > 0) {
      remoteSyncSecretEnc = CredentialVault.encryptSecret(params.remoteSyncSecret.trim());
    }

    const vpsLabel =
      typeof params.vpsLabel === 'string' && params.vpsLabel.trim()
        ? params.vpsLabel.trim().slice(0, 48)
        : current.vpsLabel;

    let nextDepositAt = current.nextDepositAt;
    if (enabled) {
      const nextMs = nextDepositAt ? new Date(nextDepositAt).getTime() : 0;
      const intervalChanged = params.intervalMinutes !== undefined && intervalMinutes !== current.intervalMinutes;
      if (!current.enabled || intervalChanged || !Number.isFinite(nextMs) || nextMs <= Date.now()) {
        nextDepositAt = new Date(Date.now() + intervalMinutes * 60_000).toISOString();
      }
    } else {
      nextDepositAt = null;
    }

    const updated: StoredAutoDepositConfig = {
      ...current,
      enabled,
      intervalMinutes,
      nextDepositAt,
      remoteSyncUrl,
      remoteSyncSecretEnc,
      vpsLabel,
      lastSyncError: params.remoteSyncUrl !== undefined || params.remoteSyncSecret !== undefined ? null : current.lastSyncError,
    };
    this.saveStoredConfig(updated);

    db.logActivity({
      userId: params.performedById ?? null,
      action: 'UPDATE_DISCORD_AUTO_DEPOSIT',
      entityType: 'DISCORD_STOCK',
      details: {
        enabled,
        intervalMinutes,
        nextDepositAt,
        remoteSyncConfigured: Boolean(remoteSyncUrl),
        vpsLabel,
      },
    });

    return this.getStatus();
  }

  /**
   * Reconciles `discord_account_stock` against the local Discord Bot SQLite database:
   * any previously synced row (`discord_bot_synced = 1`) whose username is no longer
   * `AVAILABLE` or `RESERVED` in `stock_items` (e.g. purchased on Discord, sent via
   * `/replace`, or removed via `/clearstock`) is automatically soft-deleted so the
   * website table always mirrors real available Discord stock.
   */
  public static reconcileConsumedFromLocalBot(customBotDbPath?: string, force = false): number {
    const stored = this.loadStoredConfig();
    if (!customBotDbPath && normalizeRemoteSyncUrls(stored.remoteSyncUrl)) {
      return 0;
    }

    const botDbPath = this.resolveBotDbPath(customBotDbPath);
    if (!fs.existsSync(botDbPath)) {
      return 0;
    }

    const syncedMeta = db.raw
      .prepare(
        `SELECT COUNT(*) AS cnt, COALESCE(MAX(rowid), 0) AS max_rid
         FROM discord_account_stock
         WHERE deleted_at IS NULL AND discord_bot_synced = 1`
      )
      .get() as { cnt: number; max_rid: number };

    const syncedCount = Number(syncedMeta?.cnt ?? 0);
    if (syncedCount === 0) {
      return 0;
    }

    const readStamp = (cnt: number, maxRid: number): string => {
      let dbStat = '0:0';
      let walStat = '0:0';
      try {
        const s = fs.statSync(botDbPath);
        dbStat = `${s.mtimeMs}:${s.size}`;
      } catch {
        // ignore
      }
      try {
        const ws = fs.statSync(`${botDbPath}-wal`);
        walStat = `${ws.mtimeMs}:${ws.size}`;
      } catch {
        // WAL file may not exist
      }
      return `${dbStat}|${walStat}|${cnt}|${maxRid}`;
    };

    const currentStamp = readStamp(syncedCount, Number(syncedMeta?.max_rid ?? 0));
    if (!force && this.lastLocalReconcileStamp.get(botDbPath) === currentStamp) {
      return 0;
    }

    let activeBotUsernames: Set<string>;
    const soldBotMap = new Map<
      string,
      {
        id: number;
        soldTo: string | null;
        soldAt: string | null;
        orderId: string | null;
      }
    >();
    try {
      const botDb = new DatabaseSync(botDbPath);
      try {
        botDb.exec('PRAGMA busy_timeout = 5000;');
        const cols = botDb
          .prepare('PRAGMA table_info(stock_items)')
          .all() as Array<{ name: string }>;
        const colNames = new Set(cols.map((c) => c.name));
        const selectSoldTo = colNames.has('sold_to_user_id') ? 'sold_to_user_id' : 'NULL AS sold_to_user_id';
        const selectSoldAt = colNames.has('sold_at') ? 'sold_at' : 'NULL AS sold_at';
        const selectOrder = colNames.has('reserved_by_order_id')
          ? 'reserved_by_order_id'
          : 'NULL AS reserved_by_order_id';

        const rows = botDb
          .prepare(
            `SELECT id,
                    LOWER(CASE WHEN instr(payload, ':') > 0 THEN substr(payload, 1, instr(payload, ':') - 1) ELSE payload END) AS uname,
                    status,
                    ${selectSoldTo},
                    ${selectSoldAt},
                    ${selectOrder}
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

        activeBotUsernames = new Set<string>();
        for (const r of rows) {
          const uname = String(r.uname || '').trim().toLowerCase();
          if (!uname) continue;
          if (r.status === 'AVAILABLE' || r.status === 'RESERVED') {
            activeBotUsernames.add(uname);
          } else if (r.status === 'SOLD') {
            soldBotMap.set(uname, {
              id: r.id,
              soldTo: r.sold_to_user_id,
              soldAt: r.sold_at,
              orderId: r.reserved_by_order_id,
            });
          }
        }
      } finally {
        botDb.close();
      }
    } catch {
      return 0;
    }

    const localSyncedRows = db.raw
      .prepare(
        `SELECT id, roblox_username, roblox_user_id, credential_id
         FROM discord_account_stock
         WHERE deleted_at IS NULL AND discord_bot_synced = 1`
      )
      .all() as Array<{
      id: string;
      roblox_username: string;
      roblox_user_id: string | null;
      credential_id: string | null;
    }>;

    const consumedRows: typeof localSyncedRows = [];
    for (const row of localSyncedRows) {
      if (!activeBotUsernames.has(row.roblox_username.trim().toLowerCase())) {
        consumedRows.push(row);
      }
    }

    if (consumedRows.length > 0) {
      const now = new Date().toISOString();
      const consumedIds = consumedRows.map((r) => r.id);
      const historyEntries: RecordAccountHistoryInput[] = consumedRows.map((row) => {
        const soldInfo = soldBotMap.get(row.roblox_username.trim().toLowerCase());
        if (soldInfo) {
          const rawSoldTo = String(soldInfo.soldTo || '').trim();
          const isReplace = rawSoldTo.startsWith('REPLACE:');
          const recipient = isReplace
            ? rawSoldTo.slice('REPLACE:'.length).trim() || null
            : rawSoldTo || null;
          return {
            robloxUsername: row.roblox_username,
            robloxUserId: row.roblox_user_id,
            credentialId: row.credential_id,
            disposition: isReplace ? 'REPLACE' : 'SOLD',
            source: 'BOT_DISCORD',
            recipient,
            actor: 'discord-bot',
            notes: isReplace
              ? 'Warranty replacement via Discord /replace'
              : soldInfo.orderId
                ? `Discord Order ${soldInfo.orderId}`
                : 'Sold via Discord Store Bot',
            occurredAt: soldInfo.soldAt || now,
            botItemKey: `bot_sold:${soldInfo.id}`,
          };
        }
        return {
          robloxUsername: row.roblox_username,
          robloxUserId: row.roblox_user_id,
          credentialId: row.credential_id,
          disposition: 'CLEARED',
          source: 'BOT_DISCORD',
          actor: 'discord-bot',
          notes: 'Dihapus dari stok Bot Discord (/clearstock)',
          occurredAt: now,
        };
      });

      db.transaction(() => {
        for (let i = 0; i < consumedIds.length; i += 500) {
          const chunk = consumedIds.slice(i, i + 500);
          const placeholders = chunk.map(() => '?').join(',');
          db.raw
            .prepare(
              `UPDATE discord_account_stock
               SET deleted_at = ?
               WHERE deleted_at IS NULL AND id IN (${placeholders})`
            )
            .run(now, ...chunk);
        }
        AccountHistoryService.recordEntries(historyEntries);
        db.logActivity({
          userId: null,
          action: 'RECONCILE_CONSUMED_DISCORD_STOCK',
          entityType: 'DISCORD_STOCK',
          details: {
            removedCount: consumedIds.length,
            mode: 'LOCAL_SQLITE',
          },
        });
      });
    }

    const postMeta = db.raw
      .prepare(
        `SELECT COUNT(*) AS cnt, COALESCE(MAX(rowid), 0) AS max_rid
         FROM discord_account_stock
         WHERE deleted_at IS NULL AND discord_bot_synced = 1`
      )
      .get() as { cnt: number; max_rid: number };
    this.lastLocalReconcileStamp.set(
      botDbPath,
      readStamp(Number(postMeta?.cnt ?? 0), Number(postMeta?.max_rid ?? 0))
    );

    return consumedRows.length;
  }

  /**
   * Reconciles `discord_account_stock` against a Remote VPS Bot Hub (`/api/check-consumed`):
   * removes rows that were sold, sent via `/replace`, or cleared via `/clearstock` on Discord.
   */
  public static async reconcileConsumedFromRemoteBot(force = false): Promise<{
    removedCount: number;
    error: string | null;
  }> {
    const stored = this.loadStoredConfig();
    const remoteUrls = normalizeRemoteSyncUrls(stored.remoteSyncUrl);
    if (!remoteUrls) {
      return { removedCount: 0, error: null };
    }

    const nowMs = Date.now();
    if (!force && nowMs - this.lastRemoteReconcileAtMs < 8_000) {
      return { removedCount: 0, error: null };
    }

    const secret = this.resolveRemoteSecret(stored);
    if (!secret) {
      return { removedCount: 0, error: null };
    }

    const syncedRows = db.raw
      .prepare(
        `SELECT id, roblox_username, roblox_user_id, credential_id
         FROM discord_account_stock
         WHERE deleted_at IS NULL AND discord_bot_synced = 1`
      )
      .all() as Array<{
      id: string;
      roblox_username: string;
      roblox_user_id: string | null;
      credential_id: string | null;
    }>;

    if (syncedRows.length === 0) {
      this.lastRemoteReconcileAtMs = nowMs;
      return { removedCount: 0, error: null };
    }

    this.lastRemoteReconcileAtMs = nowMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9_000);
    try {
      const res = await fetch(remoteUrls.checkConsumedUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({
          usernames: syncedRows.map((r) => r.roblox_username),
        }),
        signal: controller.signal,
      });
      const json = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            consumedUsernames?: unknown;
            consumedDetails?: Array<{
              username?: string;
              reason?: 'SOLD' | 'REPLACE' | 'CLEARED';
              recipient?: string | null;
              orderId?: string | null;
              occurredAt?: string | null;
              botItemId?: number | null;
            }>;
            error?: string;
          }
        | null;

      if (!res.ok || !json?.ok || !Array.isArray(json.consumedUsernames)) {
        return {
          removedCount: 0,
          error: json?.error || `HTTP ${res.status}`,
        };
      }

      const detailByLower = new Map<
        string,
        {
          reason: 'SOLD' | 'REPLACE' | 'CLEARED';
          recipient: string | null;
          orderId: string | null;
          occurredAt: string | null;
          botItemId: number | null;
        }
      >();
      if (Array.isArray(json.consumedDetails)) {
        for (const d of json.consumedDetails) {
          const u = String(d?.username || '').trim().toLowerCase();
          if (!u) continue;
          detailByLower.set(u, {
            reason: d.reason === 'REPLACE' || d.reason === 'CLEARED' ? d.reason : 'SOLD',
            recipient: d.recipient ?? null,
            orderId: d.orderId ?? null,
            occurredAt: d.occurredAt ?? null,
            botItemId: typeof d.botItemId === 'number' ? d.botItemId : null,
          });
        }
      }

      const consumedSet = new Set(
        json.consumedUsernames.map((u) => String(u ?? '').trim().toLowerCase()).filter(Boolean)
      );
      if (consumedSet.size === 0) {
        return { removedCount: 0, error: null };
      }

      const consumedRows = syncedRows.filter((r) =>
        consumedSet.has(r.roblox_username.trim().toLowerCase())
      );

      if (consumedRows.length > 0) {
        const now = new Date().toISOString();
        const consumedIds = consumedRows.map((r) => r.id);
        const historyEntries: RecordAccountHistoryInput[] = consumedRows.map((row) => {
          const info = detailByLower.get(row.roblox_username.trim().toLowerCase());
          const reason = info?.reason ?? 'SOLD';
          return {
            robloxUsername: row.roblox_username,
            robloxUserId: row.roblox_user_id,
            credentialId: row.credential_id,
            disposition: reason,
            source: 'BOT_DISCORD',
            recipient: info?.recipient ?? null,
            actor: 'discord-bot',
            notes:
              reason === 'REPLACE'
                ? 'Warranty replacement via Discord /replace'
                : reason === 'CLEARED'
                  ? 'Dihapus dari stok Bot Discord (/clearstock)'
                  : info?.orderId
                    ? `Discord Order ${info.orderId}`
                    : 'Sold via Discord Store Bot',
            occurredAt: info?.occurredAt || now,
            botItemKey:
              info?.botItemId != null ? `bot_sold:${info.botItemId}` : null,
          };
        });

        db.transaction(() => {
          for (let i = 0; i < consumedIds.length; i += 500) {
            const chunk = consumedIds.slice(i, i + 500);
            const placeholders = chunk.map(() => '?').join(',');
            db.raw
              .prepare(
                `UPDATE discord_account_stock
                 SET deleted_at = ?
                 WHERE deleted_at IS NULL AND id IN (${placeholders})`
              )
              .run(now, ...chunk);
          }
          AccountHistoryService.recordEntries(historyEntries);
          db.logActivity({
            userId: null,
            action: 'RECONCILE_CONSUMED_DISCORD_STOCK',
            entityType: 'DISCORD_STOCK',
            details: {
              removedCount: consumedIds.length,
              mode: 'REMOTE_HTTP',
            },
          });
        });
      }

      return { removedCount: consumedRows.length, error: null };
    } catch (err) {
      return {
        removedCount: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  public static getStatus(customBotDbPath?: string): DiscordStockStatusDTO {
    this.reconcileConsumedFromLocalBot(customBotDbPath);
    const cfg = this.getAutoDepositConfig();
    const botDbPath = this.resolveBotDbPath(customBotDbPath);
    const botDbFound = fs.existsSync(botDbPath);
    const hasRemoteUrl = Boolean(normalizeRemoteSyncUrls(cfg.remoteSyncUrl));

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

    const syncMode: DiscordStockStatusDTO['syncMode'] = hasRemoteUrl
      ? 'REMOTE_HTTP'
      : botDbFound
        ? 'LOCAL_SQLITE'
        : 'DISCONNECTED';

    return {
      ...cfg,
      availableInVault: Number(vaultRow?.cnt ?? 0),
      totalInDiscordStock,
      syncedToBotCount,
      pendingBotSyncCount: Math.max(0, totalInDiscordStock - syncedToBotCount),
      botDbFound,
      botDbPath,
      syncMode,
    };
  }

  public static async testRemoteConnection(override?: {
    remoteSyncUrl?: string;
    remoteSyncSecret?: string;
  }): Promise<{
    ok: boolean;
    brand?: string;
    availableStock?: number;
    soldCount?: number;
    error?: string;
  }> {
    const stored = this.loadStoredConfig();
    const rawUrl = (override?.remoteSyncUrl ?? stored.remoteSyncUrl).trim();
    const secret = (override?.remoteSyncSecret?.trim() || this.resolveRemoteSecret(stored)).trim();
    const urls = normalizeRemoteSyncUrls(rawUrl);

    if (!urls) {
      return { ok: false, error: 'Remote Sync URL belum diisi atau tidak valid (harus http:// atau https://).' };
    }
    if (!secret) {
      return { ok: false, error: 'Sync Secret Key belum diisi.' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(urls.healthUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${secret}` },
        signal: controller.signal,
      });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; brand?: string; availableStock?: number; soldCount?: number; error?: string }
        | null;
      if (!res.ok || !json?.ok) {
        return {
          ok: false,
          error: json?.error || `HTTP ${res.status} dari server Bot Discord`,
        };
      }
      return {
        ok: true,
        brand: json.brand,
        availableStock: Number(json.availableStock ?? 0),
        soldCount: Number(json.soldCount ?? 0),
      };
    } catch (err) {
      return {
        ok: false,
        error: `Tidak bisa menghubungi Bot Discord Hub: ${err instanceof Error ? err.message : String(err)}`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Moves registered accounts from `accounts` -> `discord_account_stock`,
   * then pushes them to the Discord bot (via Remote HTTP Sync if configured, else local SQLite).
   */
  public static async depositAccountsToDiscordStock(params?: {
    quantity?: number;
    mode?: 'AUTO_20M' | 'MANUAL';
    performedById?: string | null;
    customBotDbPath?: string;
  }): Promise<{
    movedCount: number;
    botAddedCount: number;
    botDuplicates: number;
    botDbFound: boolean;
    syncMode: DiscordStockStatusDTO['syncMode'];
    syncError: string | null;
    status: DiscordStockStatusDTO;
  }> {
    const mode = params?.mode ?? 'MANUAL';
    const limit =
      params?.quantity && params.quantity > 0 ? Math.floor(params.quantity) : 100_000;
    const now = new Date().toISOString();

    let movedCount = 0;

    db.transaction(() => {
      const rows = db.raw
        .prepare(
          `SELECT a.id, a.roblox_username, a.roblox_user_id, a.credential_id, c.cookie_sha256
           FROM accounts a
           LEFT JOIN credential_metadata c ON a.credential_id = c.id AND c.deleted_at IS NULL
           WHERE a.deleted_at IS NULL AND a.registration_status = 'REGISTERED'
           ORDER BY a.created_at ASC, a.rowid ASC
           LIMIT ?`
        )
        .all(limit) as Array<{
        id: string;
        roblox_username: string;
        roblox_user_id: string | null;
        credential_id: string | null;
        cookie_sha256: string | null;
      }>;

      if (rows.length === 0) return;

      const existingStockRows = db.raw
        .prepare(
          `SELECT LOWER(d.roblox_username) AS uname_lower, c.cookie_sha256
           FROM discord_account_stock d
           LEFT JOIN credential_metadata c ON d.credential_id = c.id AND c.deleted_at IS NULL
           WHERE d.deleted_at IS NULL`
        )
        .all() as Array<{ uname_lower: string; cookie_sha256: string | null }>;

      const seenUsernames = new Set(existingStockRows.map((r) => r.uname_lower));
      const seenCookies = new Set(
        existingStockRows.map((r) => r.cookie_sha256).filter((h): h is string => Boolean(h))
      );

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
        const unameLower = row.roblox_username.trim().toLowerCase();
        const isDupUser = seenUsernames.has(unameLower);
        const isDupCookie = Boolean(row.cookie_sha256 && seenCookies.has(row.cookie_sha256));

        softDeleteAccount.run(now, now, row.id);
        if (isDupUser || isDupCookie) {
          continue;
        }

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
        seenUsernames.add(unameLower);
        if (row.cookie_sha256) seenCookies.add(row.cookie_sha256);
        movedCount++;
      }

      db.logActivity({
        userId: params?.performedById ?? null,
        action: mode === 'AUTO_20M' ? 'AUTO_DEPOSIT_DISCORD_STOCK' : 'MANUAL_DEPOSIT_DISCORD_STOCK',
        entityType: 'DISCORD_STOCK',
        details: { movedCount, mode },
      });
    });

    const syncRes = await this.retrySyncPendingToBot(params?.customBotDbPath);

    const stored = this.loadStoredConfig();
    const updatedStored: StoredAutoDepositConfig = {
      ...stored,
      lastDepositAt: now,
      nextDepositAt: stored.enabled
        ? new Date(Date.now() + stored.intervalMinutes * 60_000).toISOString()
        : null,
      lastDepositedCount: movedCount,
      lastBotSyncedCount: syncRes.botAddedCount,
      totalDepositedCount: stored.totalDepositedCount + movedCount,
      lastSyncError: syncRes.syncError,
    };
    this.saveStoredConfig(updatedStored);

    const status = this.getStatus(params?.customBotDbPath);
    return {
      movedCount,
      botAddedCount: syncRes.botAddedCount,
      botDuplicates: syncRes.botDuplicates,
      botDbFound: syncRes.botDbFound,
      syncMode: status.syncMode,
      syncError: syncRes.syncError,
      status,
    };
  }

  /**
   * Pushes all unsynced `discord_account_stock` rows into the Discord bot:
   * - If `remoteSyncUrl` is configured: pushes via HTTPS/HTTP POST `/api/restock` (Multi-VPS Hub).
   * - Otherwise: writes directly to local `discord-store-bot/data/store.sqlite`.
   */
  public static async retrySyncPendingToBot(customBotDbPath?: string): Promise<{
    syncedRows: number;
    botAddedCount: number;
    botDuplicates: number;
    botDbFound: boolean;
    syncMode: DiscordStockStatusDTO['syncMode'];
    syncError: string | null;
  }> {
    const lockKey = customBotDbPath ? path.resolve(customBotDbPath) : '__default__';
    const existingSync = this.syncInFlight.get(lockKey);
    if (existingSync) {
      return existingSync;
    }
    const promise = this.runRetrySyncPendingToBot(customBotDbPath).finally(() => {
      if (this.syncInFlight.get(lockKey) === promise) {
        this.syncInFlight.delete(lockKey);
      }
    });
    this.syncInFlight.set(lockKey, promise);
    return promise;
  }

  private static async runRetrySyncPendingToBot(customBotDbPath?: string): Promise<{
    syncedRows: number;
    botAddedCount: number;
    botDuplicates: number;
    botDbFound: boolean;
    syncMode: DiscordStockStatusDTO['syncMode'];
    syncError: string | null;
  }> {
    const stored = this.loadStoredConfig();
    const remoteUrls = normalizeRemoteSyncUrls(stored.remoteSyncUrl);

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

    // 1. Remote HTTP Sync Mode (for VPS #2, VPS #3, etc.)
    if (remoteUrls) {
      if (pending.length === 0) {
        return {
          syncedRows: 0,
          botAddedCount: 0,
          botDuplicates: 0,
          botDbFound: true,
          syncMode: 'REMOTE_HTTP',
          syncError: null,
        };
      }

      const secret = this.resolveRemoteSecret(stored);
      if (!secret) {
        const errMsg = 'Sync Secret Key belum diisi untuk Remote Sync.';
        this.saveStoredConfig({ ...stored, lastSyncError: errMsg });
        return {
          syncedRows: 0,
          botAddedCount: 0,
          botDuplicates: 0,
          botDbFound: false,
          syncMode: 'REMOTE_HTTP',
          syncError: errMsg,
        };
      }

      const formattedPairs = pending
        .map((item) => ({
          id: item.id,
          line: CredentialVault.formatAccountCredentialLine(
            item.roblox_username,
            item.credential_id
          ).trim(),
        }))
        .filter((x) => x.line.length > 0);

      if (formattedPairs.length === 0) {
        return {
          syncedRows: 0,
          botAddedCount: 0,
          botDuplicates: 0,
          botDbFound: true,
          syncMode: 'REMOTE_HTTP',
          syncError: null,
        };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);
      try {
        const res = await fetch(remoteUrls.restockUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${secret}`,
          },
          body: JSON.stringify({
            lines: formattedPairs.map((p) => p.line),
            sourceName: stored.vpsLabel,
            ping: true,
          }),
          signal: controller.signal,
        });
        const json = (await res.json().catch(() => null)) as
          | { ok?: boolean; added?: number; duplicates?: number; error?: string }
          | null;

        if (!res.ok || !json?.ok) {
          const errMsg = json?.error || `Remote Sync gagal (HTTP ${res.status})`;
          this.saveStoredConfig({ ...stored, lastSyncError: errMsg });
          return {
            syncedRows: 0,
            botAddedCount: 0,
            botDuplicates: 0,
            botDbFound: false,
            syncMode: 'REMOTE_HTTP',
            syncError: errMsg,
          };
        }

        const now = new Date().toISOString();
        db.transaction(() => {
          const markSynced = db.raw.prepare(
            'UPDATE discord_account_stock SET discord_bot_synced = 1, discord_bot_synced_at = ? WHERE id = ?'
          );
          for (const pair of formattedPairs) {
            markSynced.run(now, pair.id);
          }
        });

        this.saveStoredConfig({ ...stored, lastSyncError: null });
        return {
          syncedRows: formattedPairs.length,
          botAddedCount: Number(json.added ?? 0),
          botDuplicates: Number(json.duplicates ?? 0),
          botDbFound: true,
          syncMode: 'REMOTE_HTTP',
          syncError: null,
        };
      } catch (err) {
        const errMsg = `Gagal konek ke Bot Discord Hub: ${err instanceof Error ? err.message : String(err)}`;
        this.saveStoredConfig({ ...stored, lastSyncError: errMsg });
        return {
          syncedRows: 0,
          botAddedCount: 0,
          botDuplicates: 0,
          botDbFound: false,
          syncMode: 'REMOTE_HTTP',
          syncError: errMsg,
        };
      } finally {
        clearTimeout(timer);
      }
    }

    // 2. Local SQLite Mode (same PC / VPS #1 running Discord Bot)
    const botDbPath = this.resolveBotDbPath(customBotDbPath);
    if (!fs.existsSync(botDbPath)) {
      return {
        syncedRows: 0,
        botAddedCount: 0,
        botDuplicates: 0,
        botDbFound: false,
        syncMode: 'DISCONNECTED',
        syncError: null,
      };
    }

    if (pending.length === 0) {
      return {
        syncedRows: 0,
        botAddedCount: 0,
        botDuplicates: 0,
        botDbFound: true,
        syncMode: 'LOCAL_SQLITE',
        syncError: null,
      };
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
      syncMode: 'LOCAL_SQLITE',
      syncError: null,
    };
  }

  public static listDiscordStock(params?: {
    page?: number;
    limit?: number;
    search?: string;
    syncFilter?: 'ALL' | 'SYNCED' | 'PENDING';
    customBotDbPath?: string;
  }): {
    items: DiscordStockItemDTO[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  } {
    this.reconcileConsumedFromLocalBot(params?.customBotDbPath);
    const page = Math.max(1, params?.page ?? 1);
    const limit = Math.max(1, Math.min(200, params?.limit ?? 25));
    const offset = (page - 1) * limit;

    const conditions: string[] = ['deleted_at IS NULL'];
    const values: Array<string | number> = [];

    if (params?.search && params.search.trim()) {
      conditions.push("(LOWER(roblox_username) LIKE ? OR LOWER(COALESCE(roblox_user_id, '')) LIKE ?)");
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

  public static getFormattedCredentialById(id: string): {
    id: string;
    robloxUsername: string;
    formatted: string;
  } | null {
    const row = db.raw
      .prepare(
        `SELECT id, roblox_username, credential_id
         FROM discord_account_stock
         WHERE id = ? AND deleted_at IS NULL`
      )
      .get(id) as
      | { id: string; roblox_username: string; credential_id: string | null }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      robloxUsername: row.roblox_username,
      formatted: CredentialVault.formatAccountCredentialLine(
        row.roblox_username,
        row.credential_id
      ),
    };
  }

  public static exportDiscordStockFormatted(params?: {
    search?: string;
    syncFilter?: 'ALL' | 'SYNCED' | 'PENDING';
    customBotDbPath?: string;
  }): {
    count: number;
    lines: string[];
    text: string;
  } {
    this.reconcileConsumedFromLocalBot(params?.customBotDbPath);
    const conditions: string[] = ['deleted_at IS NULL'];
    const values: string[] = [];

    if (params?.search && params.search.trim()) {
      conditions.push("(LOWER(roblox_username) LIKE ? OR LOWER(COALESCE(roblox_user_id, '')) LIKE ?)");
      const pat = `%${params.search.trim().toLowerCase()}%`;
      values.push(pat, pat);
    }
    if (params?.syncFilter === 'SYNCED') {
      conditions.push('discord_bot_synced = 1');
    } else if (params?.syncFilter === 'PENDING') {
      conditions.push('discord_bot_synced = 0');
    }

    const rows = db.raw
      .prepare(
        `SELECT roblox_username, credential_id
         FROM discord_account_stock
         WHERE ${conditions.join(' AND ')}
         ORDER BY deposited_at DESC, rowid DESC`
      )
      .all(...values) as Array<{ roblox_username: string; credential_id: string | null }>;

    const rawLines = rows.map((r) =>
      CredentialVault.formatAccountCredentialLine(r.roblox_username, r.credential_id)
    );
    const lines = CredentialVault.deduplicateFormattedLines(rawLines);
    return {
      count: lines.length,
      lines,
      text: lines.join('\n'),
    };
  }

  /**
   * Atomically takes up to `quantity` accounts from `discord_account_stock` matching optional filters,
   * formats their `username:password:cookie` credentials, soft-deletes them from the table
   * (and removes matching AVAILABLE items from local Discord bot SQLite if present) so they
   * cannot be dispensed twice.
   */
  public static async takeAndDeleteDiscordStock(params: {
    quantity: number;
    order?: 'oldest' | 'newest';
    search?: string;
    syncFilter?: 'ALL' | 'SYNCED' | 'PENDING';
    performedById?: string | null;
    customBotDbPath?: string;
  }): Promise<{
    takenCount: number;
    remainingCount: number;
    botRemovedCount: number;
    takenIds: string[];
    lines: string[];
    text: string;
    status: DiscordStockStatusDTO;
  }> {
    // Reconcile first so accounts already sold or sent via /replace in Discord are never dispensed again
    this.reconcileConsumedFromLocalBot(params.customBotDbPath, true);
    if (!params.customBotDbPath) {
      await this.reconcileConsumedFromRemoteBot(true);
    }

    const quantity = Math.max(1, Math.min(5000, Math.floor(Number(params.quantity) || 1)));
    const sortDir = params.order === 'newest' ? 'DESC' : 'ASC';
    const now = new Date().toISOString();

    const conditions: string[] = ['deleted_at IS NULL'];
    const values: Array<string | number> = [];

    if (params.search && params.search.trim()) {
      conditions.push("(LOWER(roblox_username) LIKE ? OR LOWER(COALESCE(roblox_user_id, '')) LIKE ?)");
      const pat = `%${params.search.trim().toLowerCase()}%`;
      values.push(pat, pat);
    }
    if (params.syncFilter === 'SYNCED') {
      conditions.push('discord_bot_synced = 1');
    } else if (params.syncFilter === 'PENDING') {
      conditions.push('discord_bot_synced = 0');
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    let takenIds: string[] = [];
    let lines: string[] = [];
    let syncedPayloadsToRemove: string[] = [];
    let remainingCount = 0;
    const actor = AccountHistoryService.resolveActorName(params.performedById);

    db.transaction(() => {
      const rows = db.raw
        .prepare(
          `SELECT id, roblox_username, roblox_user_id, credential_id, discord_bot_synced
           FROM discord_account_stock
           ${whereClause}
           ORDER BY deposited_at ${sortDir}, rowid ${sortDir}
           LIMIT ?`
        )
        .all(...values, quantity) as Array<{
        id: string;
        roblox_username: string;
        roblox_user_id: string | null;
        credential_id: string | null;
        discord_bot_synced: number;
      }>;

      if (rows.length === 0) {
        const remRow = db.raw
          .prepare('SELECT COUNT(*) AS total FROM discord_account_stock WHERE deleted_at IS NULL')
          .get() as { total: number };
        remainingCount = Number(remRow?.total ?? 0);
        return;
      }

      const rawLines = rows.map((r) =>
        CredentialVault.formatAccountCredentialLine(r.roblox_username, r.credential_id)
      );
      lines = CredentialVault.deduplicateFormattedLines(rawLines);
      syncedPayloadsToRemove = Array.from(
        new Set(
          rows
            .map((r, idx) => (r.discord_bot_synced === 1 ? (rawLines[idx] || '').trim() : ''))
            .filter((line) => line.length > 0)
        )
      );
      takenIds = rows.map((r) => r.id);

      for (let i = 0; i < takenIds.length; i += 500) {
        const chunk = takenIds.slice(i, i + 500);
        const placeholders = chunk.map(() => '?').join(',');
        db.raw
          .prepare(
            `UPDATE discord_account_stock
             SET deleted_at = ?
             WHERE deleted_at IS NULL AND id IN (${placeholders})`
          )
          .run(now, ...chunk);
      }

      AccountHistoryService.recordEntries(
        rows.map((r) => ({
          robloxUsername: r.roblox_username,
          robloxUserId: r.roblox_user_id,
          credentialId: r.credential_id,
          disposition: 'TAKEN_DISCORD',
          source: 'DISCORD_STOCK',
          actor,
          notes: `Ambil & hapus stok Discord (${rows.length} akun, ${params.order === 'newest' ? 'LIFO' : 'FIFO'})`,
          occurredAt: now,
        }))
      );

      const remRow = db.raw
        .prepare('SELECT COUNT(*) AS total FROM discord_account_stock WHERE deleted_at IS NULL')
        .get() as { total: number };
      remainingCount = Number(remRow?.total ?? 0);

      db.logActivity({
        userId: params.performedById ?? null,
        action: 'TAKE_AND_DELETE_DISCORD_STOCK',
        entityType: 'DISCORD_STOCK',
        details: {
          requestedQuantity: quantity,
          takenCount: takenIds.length,
          remainingCount,
          order: params.order ?? 'oldest',
          syncFilter: params.syncFilter ?? 'ALL',
        },
      });
    });

    const botRemovedCount = await this.removeAvailablePayloadsFromBot(
      syncedPayloadsToRemove,
      params.customBotDbPath
    );

    return {
      takenCount: lines.length,
      remainingCount,
      botRemovedCount,
      takenIds,
      lines,
      text: lines.join('\n'),
      status: this.getStatus(params.customBotDbPath),
    };
  }

  public static async removeAvailablePayloadsFromBot(
    payloads: string[],
    customBotDbPath?: string
  ): Promise<number> {
    if (!payloads.length) return 0;
    let botRemovedCount = 0;
    const stored = this.loadStoredConfig();
    const remoteUrls = !customBotDbPath ? normalizeRemoteSyncUrls(stored.remoteSyncUrl) : null;

    if (remoteUrls) {
      const secret = this.resolveRemoteSecret(stored);
      if (secret) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9_000);
        try {
          const res = await fetch(remoteUrls.removeStockUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${secret}`,
            },
            body: JSON.stringify({ lines: payloads }),
            signal: controller.signal,
          });
          const json = (await res.json().catch(() => null)) as
            | { ok?: boolean; removedCount?: number }
            | null;
          if (res.ok && json?.ok) {
            botRemovedCount = Number(json.removedCount ?? 0);
          }
        } catch {
          // ignore remote removal errors
        } finally {
          clearTimeout(timer);
        }
      }
      return botRemovedCount;
    }

    const botDbPath = this.resolveBotDbPath(customBotDbPath);
    if (fs.existsSync(botDbPath)) {
      try {
        const botDb = new DatabaseSync(botDbPath);
        try {
          botDb.exec('PRAGMA busy_timeout = 5000;');
          const deleteAvailable = botDb.prepare(
            "DELETE FROM stock_items WHERE payload = ? AND status = 'AVAILABLE'"
          );
          botDb.exec('BEGIN IMMEDIATE');
          try {
            for (const payload of payloads) {
              const res = deleteAvailable.run(payload);
              botRemovedCount += Number(res.changes ?? 0);
            }
            botDb.exec('COMMIT');
          } catch (err) {
            botDb.exec('ROLLBACK');
            throw err;
          }
        } finally {
          botDb.close();
        }
      } catch {
        // ignore local bot DB cleanup errors
      }
    }
    return botRemovedCount;
  }

  /**
   * Moves accounts from `discord_account_stock` back to `accounts` (Account Vault)
   * and removes matching AVAILABLE stock payloads from the Discord bot so they cannot be sold.
   */
  public static async returnDiscordStockToVault(params: {
    quantity?: number;
    ids?: string[];
    order?: 'oldest' | 'newest';
    search?: string;
    syncFilter?: 'ALL' | 'SYNCED' | 'PENDING';
    performedById?: string | null;
    customBotDbPath?: string;
  }): Promise<{
    movedCount: number;
    botRemovedCount: number;
    remainingDiscordStock: number;
    status: DiscordStockStatusDTO;
  }> {
    // Reconcile first so sold/replaced Discord accounts are never moved back into Account Vault
    this.reconcileConsumedFromLocalBot(params.customBotDbPath, true);
    if (!params.customBotDbPath) {
      await this.reconcileConsumedFromRemoteBot(true);
    }

    const now = new Date().toISOString();
    const sortDir = params.order === 'newest' ? 'DESC' : 'ASC';

    let movedCount = 0;
    let remainingDiscordStock = 0;
    const syncedPayloadsToRemove: string[] = [];

    db.transaction(() => {
      let rows: Array<{
        id: string;
        source_account_id: string | null;
        roblox_username: string;
        roblox_user_id: string | null;
        credential_id: string | null;
        discord_bot_synced: number;
        deposited_at: string;
      }> = [];

      if (Array.isArray(params.ids) && params.ids.length > 0) {
        const uniqueIds = Array.from(new Set(params.ids.map((id) => id.trim()).filter(Boolean)));
        for (let i = 0; i < uniqueIds.length; i += 500) {
          const chunk = uniqueIds.slice(i, i + 500);
          const placeholders = chunk.map(() => '?').join(',');
          const found = db.raw
            .prepare(
              `SELECT id, source_account_id, roblox_username, roblox_user_id, credential_id, discord_bot_synced, deposited_at
               FROM discord_account_stock
               WHERE deleted_at IS NULL AND id IN (${placeholders})`
            )
            .all(...chunk) as typeof rows;
          rows.push(...found);
        }
      } else {
        const quantity = Math.max(1, Math.min(5000, Math.floor(Number(params.quantity) || 1)));
        const conditions: string[] = ['deleted_at IS NULL'];
        const values: Array<string | number> = [];

        if (params.search && params.search.trim()) {
          conditions.push(
            "(LOWER(roblox_username) LIKE ? OR LOWER(COALESCE(roblox_user_id, '')) LIKE ?)"
          );
          const pat = `%${params.search.trim().toLowerCase()}%`;
          values.push(pat, pat);
        }
        if (params.syncFilter === 'SYNCED') {
          conditions.push('discord_bot_synced = 1');
        } else if (params.syncFilter === 'PENDING') {
          conditions.push('discord_bot_synced = 0');
        }

        rows = db.raw
          .prepare(
            `SELECT id, source_account_id, roblox_username, roblox_user_id, credential_id, discord_bot_synced, deposited_at
             FROM discord_account_stock
             WHERE ${conditions.join(' AND ')}
             ORDER BY deposited_at ${sortDir}, rowid ${sortDir}
             LIMIT ?`
          )
          .all(...values, quantity) as typeof rows;
      }

      if (rows.length === 0) {
        const remRow = db.raw
          .prepare('SELECT COUNT(*) AS total FROM discord_account_stock WHERE deleted_at IS NULL')
          .get() as { total: number };
        remainingDiscordStock = Number(remRow?.total ?? 0);
        return;
      }

      const findAccountById = db.raw.prepare('SELECT id FROM accounts WHERE id = ?');
      const findAccountByUsername = db.raw.prepare(
        'SELECT id FROM accounts WHERE LOWER(roblox_username) = LOWER(?) LIMIT 1'
      );
      const restoreAccount = db.raw.prepare(
        `UPDATE accounts
         SET deleted_at = NULL,
             registration_status = 'REGISTERED',
             credential_id = COALESCE(credential_id, ?),
             updated_at = ?
         WHERE id = ?`
      );
      const insertAccount = db.raw.prepare(
        `INSERT INTO accounts (
           id, roblox_username, roblox_user_id, credential_id, category,
           registration_status, verification_status, notes, tags_json, created_by_id,
           created_at, updated_at, deleted_at
         )
         VALUES (?, ?, ?, ?, 'STANDARD', 'REGISTERED', 'VERIFIED', ?, ?, ?, ?, ?, NULL)`
      );
      const softDeleteStock = db.raw.prepare(
        'UPDATE discord_account_stock SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL'
      );

      for (const row of rows) {
        if (row.discord_bot_synced === 1) {
          const line = CredentialVault.formatAccountCredentialLine(
            row.roblox_username,
            row.credential_id
          ).trim();
          if (line) syncedPayloadsToRemove.push(line);
        }

        const existingById = row.source_account_id
          ? (findAccountById.get(row.source_account_id) as { id: string } | undefined)
          : undefined;
        const existingByName = !existingById
          ? (findAccountByUsername.get(row.roblox_username) as { id: string } | undefined)
          : undefined;
        const targetAccountId = existingById?.id ?? existingByName?.id ?? null;

        if (targetAccountId) {
          restoreAccount.run(row.credential_id, now, targetAccountId);
        } else {
          insertAccount.run(
            crypto.randomUUID(),
            row.roblox_username,
            row.roblox_user_id,
            row.credential_id,
            'Dipindahkan kembali dari Stock Akun Discord',
            JSON.stringify(['from-discord-stock']),
            params.performedById ?? null,
            row.deposited_at || now,
            now
          );
        }

        const delRes = softDeleteStock.run(now, row.id);
        if (Number(delRes.changes ?? 0) > 0) {
          movedCount++;
        }
      }

      const remRow = db.raw
        .prepare('SELECT COUNT(*) AS total FROM discord_account_stock WHERE deleted_at IS NULL')
        .get() as { total: number };
      remainingDiscordStock = Number(remRow?.total ?? 0);

      if (movedCount > 0) {
        db.logActivity({
          userId: params.performedById ?? null,
          action: 'RETURN_DISCORD_STOCK_TO_VAULT',
          entityType: 'DISCORD_STOCK',
          details: {
            movedCount,
            remainingDiscordStock,
            order: params.order ?? 'oldest',
          },
        });
      }
    });

    const botRemovedCount = await this.removeAvailablePayloadsFromBot(
      syncedPayloadsToRemove,
      params.customBotDbPath
    );

    return {
      movedCount,
      botRemovedCount,
      remainingDiscordStock,
      status: this.getStatus(params.customBotDbPath),
    };
  }

  public static deleteDiscordStock(params: {
    ids?: string[];
    clearAll?: boolean;
    performedById?: string | null;
  }): { deletedCount: number } {
    const now = new Date().toISOString();
    const actor = AccountHistoryService.resolveActorName(params.performedById);
    let deletedCount = 0;

    db.transaction(() => {
      let targetRows: Array<{
        id: string;
        roblox_username: string;
        roblox_user_id: string | null;
        credential_id: string | null;
      }> = [];

      if (params.clearAll) {
        targetRows = db.raw
          .prepare(
            `SELECT id, roblox_username, roblox_user_id, credential_id
             FROM discord_account_stock
             WHERE deleted_at IS NULL`
          )
          .all() as typeof targetRows;
        const res = db.raw
          .prepare('UPDATE discord_account_stock SET deleted_at = ? WHERE deleted_at IS NULL')
          .run(now);
        deletedCount = Number(res.changes ?? 0);
      } else if (Array.isArray(params.ids) && params.ids.length > 0) {
        const uniqueIds = Array.from(new Set(params.ids.map((id) => id.trim()).filter(Boolean)));
        for (let i = 0; i < uniqueIds.length; i += 500) {
          const chunk = uniqueIds.slice(i, i + 500);
          const placeholders = chunk.map(() => '?').join(',');
          const found = db.raw
            .prepare(
              `SELECT id, roblox_username, roblox_user_id, credential_id
               FROM discord_account_stock
               WHERE deleted_at IS NULL AND id IN (${placeholders})`
            )
            .all(...chunk) as typeof targetRows;
          targetRows.push(...found);
          const res = db.raw
            .prepare(
              `UPDATE discord_account_stock SET deleted_at = ? WHERE deleted_at IS NULL AND id IN (${placeholders})`
            )
            .run(now, ...chunk);
          deletedCount += Number(res.changes ?? 0);
        }
      }

      if (targetRows.length > 0) {
        AccountHistoryService.recordEntries(
          targetRows.map((r) => ({
            robloxUsername: r.roblox_username,
            robloxUserId: r.roblox_user_id,
            credentialId: r.credential_id,
            disposition: 'CLEARED',
            source: 'DISCORD_STOCK',
            actor,
            notes: params.clearAll
              ? `Hapus semua (${targetRows.length} akun) dari Stock Akun Discord`
              : 'Dihapus manual dari Stock Akun Discord',
            occurredAt: now,
          }))
        );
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

  public static startAutoDepositScheduler(): void {
    if (this.schedulerTimer) return;
    this.schedulerTimer = setInterval(() => {
      if (this.isRunningSweep) return;
      this.isRunningSweep = true;
      void (async () => {
        try {
          // Keep website table synced with accounts consumed via Discord orders, /replace, or /clearstock
          this.reconcileConsumedFromLocalBot();
          await this.reconcileConsumedFromRemoteBot();

          const cfg = this.getAutoDepositConfig();
          if (!cfg.enabled) return;

          const nextMs = cfg.nextDepositAt ? new Date(cfg.nextDepositAt).getTime() : 0;
          if (!Number.isFinite(nextMs) || Date.now() >= nextMs) {
            const res = await this.depositAccountsToDiscordStock({ mode: 'AUTO_20M' });
            if (res.movedCount > 0 || res.botAddedCount > 0 || res.syncError) {
              console.log(
                `[DISCORD-AUTO-DEPOSIT] Moved ${res.movedCount} account(s) -> discord_account_stock (${res.syncMode}: +${res.botAddedCount}${res.syncError ? `, err=${res.syncError}` : ''})`
              );
            }
          }
        } catch (err) {
          console.error('[DISCORD-AUTO-DEPOSIT] Scheduler error:', err);
        } finally {
          this.isRunningSweep = false;
        }
      })();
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
