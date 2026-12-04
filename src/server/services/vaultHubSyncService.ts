import crypto from 'node:crypto';
import os from 'node:os';
import { db } from '../db/index.js';
import { CredentialVault, EncryptedEnvelope } from '../vault/credentialVault.js';
import type { BatchRunState } from './browserAssistService.js';
import type { FirefoxProfileInfo } from './firefoxMarionetteDriver.js';

const SETTING_KEY = 'vault_hub_sync_config_v1';
const VALID_ROBLOX_USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

export type RemoteWorkerCommandAction =
  | 'BATCH_START'
  | 'BATCH_PAUSE'
  | 'BATCH_RESUME'
  | 'BATCH_STOP'
  | 'SAVE_PROXY'
  | 'HPROXY_IMPORT'
  | 'SYNC_MASTER_PROFILE'
  | 'INSTALL_CAMOUFOX'
  | 'INSTALL_FINGERPRINT_CHROMIUM'
  | 'SET_FINGERPRINT_CHROMIUM_OMO_KEY'
  | 'OPEN_CAMOUFOX_MASTER_SETUP'
  | 'SET_CAMOUFOX_OMO_KEY'
  | 'RESET_PROFILES'
  | 'GET_STATE';

export interface RemoteWorkerCommand {
  commandId: string;
  action: RemoteWorkerCommandAction;
  payload: Record<string, unknown>;
  createdAt: number;
}

export interface RemoteWorkerCommandResult {
  commandId: string;
  ok: boolean;
  data?: unknown;
  error?: string;
}

export interface RemoteProxyConfigSnapshot {
  configured: boolean;
  useProxy: boolean;
  proxyText: string;
}

export interface RemoteWorkerNodeDTO {
  nodeId: string;
  vpsLabel: string;
  allowRemoteControl: boolean;
  online: boolean;
  lastSeenAt: string;
  hostname: string;
  platform: string;
  batchState: BatchRunState | null;
  firefoxProfileInfo: (FirefoxProfileInfo & { masterProfile?: unknown }) | null;
  proxyConfig: RemoteProxyConfigSnapshot | null;
  discordAutoDepositEnabled: boolean;
  watched: boolean;
}

interface InternalRemoteNodeEntry extends Omit<RemoteWorkerNodeDTO, 'online' | 'watched'> {
  lastSeenMs: number;
}

interface StoredVaultHubConfig {
  nodeId?: string;
  enabled: boolean;
  allowRemoteControl: boolean;
  hubUrl: string;
  hubSecretEnc: EncryptedEnvelope | null;
  receiveSecretEnc: EncryptedEnvelope | null;
  vpsLabel: string;
  deleteLocalAfterPush: boolean;
  lastPushAt: string | null;
  lastPushCount: number;
  totalPushedCount: number;
  totalReceivedCount: number;
  lastReceivedAt: string | null;
  lastPushError: string | null;
}

export interface VaultHubSyncStatusDTO {
  nodeId: string;
  enabled: boolean;
  allowRemoteControl: boolean;
  hubUrl: string;
  hasHubSecret: boolean;
  receiveSecret: string | null;
  vpsLabel: string;
  deleteLocalAfterPush: boolean;
  pendingPushCount: number;
  pushedSyncedCount: number;
  totalPushedCount: number;
  lastPushAt: string | null;
  lastPushCount: number;
  lastPushError: string | null;
  totalReceivedCount: number;
  lastReceivedAt: string | null;
  activeVaultCount: number;
}

export interface RemotePushedAccountItem {
  robloxUsername: string;
  robloxUserId?: string | null;
  password?: string | null;
  cookie?: string | null;
  category?: string;
  verificationStatus?: 'UNVERIFIED' | 'VERIFICATION_REQUIRED' | 'VERIFIED';
  notes?: string | null;
  tags?: string[];
  createdAt?: string | null;
}

export function normalizeVaultHubBaseUrl(rawUrl?: string | null): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
    const u = new URL(withProto);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const cleanPath = u.pathname
      .replace(/\/+$/, '')
      .replace(/\/api\/v1\/vault-hub\/receive(?:\/(?:push|ping))?$/i, '')
      .replace(/\/api\/v1$/i, '');
    return `${u.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

export class VaultHubSyncService {
  private static schedulerTimer: NodeJS.Timeout | null = null;
  private static schedulerActive = false;
  private static workerLoopRunning = false;
  private static pushDebounceTimer: NodeJS.Timeout | null = null;
  private static pushInFlight: Promise<{
    pushedCount: number;
    hubAddedCount: number;
    hubDuplicates: number;
    error: string | null;
  }> | null = null;

  // Hub Relay state (ketika VPS ini menjadi RAGE Pusat / Penerima)
  private static connectedNodes = new Map<string, InternalRemoteNodeEntry>();
  private static pendingCommandsByNode = new Map<string, RemoteWorkerCommand[]>();
  private static pollWaitersByNode = new Map<string, Set<() => void>>();
  private static watchedUntilByNode = new Map<string, number>();
  private static commandResultWaiters = new Map<
    string,
    {
      resolve: (res: RemoteWorkerCommandResult) => void;
      timer: NodeJS.Timeout;
    }
  >();

  // Cache lokal di Worker VPS untuk menghindari scan SQLite Firefox berlebihan saat fast-poll
  private static cachedFirefoxProfileInfo: {
    at: number;
    value: (FirefoxProfileInfo & { masterProfile?: unknown }) | null;
  } | null = null;

  private static loadStoredConfig(): StoredVaultHubConfig {
    const row = db.raw
      .prepare('SELECT value_json FROM system_settings WHERE key = ?')
      .get(SETTING_KEY) as { value_json: string } | undefined;

    const defaults: StoredVaultHubConfig = {
      enabled: false,
      allowRemoteControl: true,
      hubUrl: (process.env.VAULT_HUB_URL || '').trim(),
      hubSecretEnc: null,
      receiveSecretEnc: null,
      vpsLabel: (process.env.RAGE_VPS_LABEL || os.hostname() || 'VPS-1').slice(0, 48),
      deleteLocalAfterPush: true,
      lastPushAt: null,
      lastPushCount: 0,
      totalPushedCount: 0,
      totalReceivedCount: 0,
      lastReceivedAt: null,
      lastPushError: null,
    };

    if (!row) return defaults;
    try {
      const parsed = JSON.parse(row.value_json) as Partial<StoredVaultHubConfig>;
      return {
        ...defaults,
        ...parsed,
        allowRemoteControl:
          parsed.allowRemoteControl !== undefined ? Boolean(parsed.allowRemoteControl) : true,
      };
    } catch {
      return defaults;
    }
  }

  public static getOrCreateNodeId(): string {
    const stored = this.loadStoredConfig();
    if (stored.nodeId && stored.nodeId.trim().length >= 8) {
      return stored.nodeId.trim();
    }
    const generated = `vps_${crypto.randomUUID()}`;
    this.saveStoredConfig({
      ...stored,
      nodeId: generated,
    });
    return generated;
  }

  private static saveStoredConfig(cfg: StoredVaultHubConfig): void {
    const now = new Date().toISOString();
    db.raw
      .prepare(
        `INSERT INTO system_settings (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(SETTING_KEY, JSON.stringify(cfg), now);
  }

  private static resolveSenderSecret(stored: StoredVaultHubConfig): string {
    if (stored.hubSecretEnc) {
      try {
        return CredentialVault.decryptSecret(stored.hubSecretEnc).trim();
      } catch {
        // fallback to env
      }
    }
    return (process.env.VAULT_HUB_SYNC_SECRET || '').trim();
  }

  public static getOrCreateReceiveSecret(): string {
    const fromEnv = (process.env.VAULT_HUB_RECEIVE_SECRET || '').trim();
    if (fromEnv && fromEnv.length >= 16) {
      return fromEnv;
    }
    const stored = this.loadStoredConfig();
    if (stored.receiveSecretEnc) {
      try {
        const decrypted = CredentialVault.decryptSecret(stored.receiveSecretEnc).trim();
        if (decrypted.length >= 16) return decrypted;
      } catch {
        // regenerate below if vault key rotated
      }
    }
    const generated = `rvh_${crypto.randomBytes(24).toString('hex')}`;
    this.saveStoredConfig({
      ...stored,
      receiveSecretEnc: CredentialVault.encryptSecret(generated),
    });
    return generated;
  }

  public static regenerateReceiveSecret(performedById?: string | null): VaultHubSyncStatusDTO {
    const stored = this.loadStoredConfig();
    const nextSecret = `rvh_${crypto.randomBytes(24).toString('hex')}`;
    this.saveStoredConfig({
      ...stored,
      receiveSecretEnc: CredentialVault.encryptSecret(nextSecret),
    });
    db.logActivity({
      userId: performedById ?? null,
      action: 'REGENERATE_VAULT_HUB_SECRET',
      entityType: 'VAULT_HUB',
      details: {},
    });
    return this.getStatus(true);
  }

  public static isAuthorizedBearer(authHeader: string | undefined): boolean {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
    const provided = authHeader.slice('Bearer '.length).trim();
    if (!provided) return false;
    const expected = this.getOrCreateReceiveSecret();
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  public static isAutoPushEnabled(): boolean {
    const stored = this.loadStoredConfig();
    return Boolean(
      stored.enabled &&
        normalizeVaultHubBaseUrl(stored.hubUrl) &&
        this.resolveSenderSecret(stored).length >= 8
    );
  }

  public static isWorkerAgentEnabled(): boolean {
    const stored = this.loadStoredConfig();
    return Boolean(
      (stored.enabled || stored.allowRemoteControl) &&
        normalizeVaultHubBaseUrl(stored.hubUrl) &&
        this.resolveSenderSecret(stored).length >= 8
    );
  }

  public static getStatus(includeReceiveSecret = false): VaultHubSyncStatusDTO {
    const nodeId = this.getOrCreateNodeId();
    const stored = this.loadStoredConfig();
    const counts = db.raw
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END), 0) AS active_cnt,
           COALESCE(SUM(CASE WHEN deleted_at IS NULL AND registration_status = 'REGISTERED' AND vault_hub_synced = 0 THEN 1 ELSE 0 END), 0) AS pending_cnt,
           COALESCE(SUM(CASE WHEN vault_hub_synced = 1 THEN 1 ELSE 0 END), 0) AS synced_cnt
         FROM accounts`
      )
      .get() as { active_cnt: number; pending_cnt: number; synced_cnt: number };

    return {
      nodeId,
      enabled: stored.enabled,
      allowRemoteControl: stored.allowRemoteControl,
      hubUrl: stored.hubUrl,
      hasHubSecret: this.resolveSenderSecret(stored).length > 0,
      receiveSecret: includeReceiveSecret ? this.getOrCreateReceiveSecret() : null,
      vpsLabel: stored.vpsLabel,
      deleteLocalAfterPush: stored.deleteLocalAfterPush,
      pendingPushCount: Number(counts?.pending_cnt ?? 0),
      pushedSyncedCount: Number(counts?.synced_cnt ?? 0),
      totalPushedCount: stored.totalPushedCount,
      lastPushAt: stored.lastPushAt,
      lastPushCount: stored.lastPushCount,
      lastPushError: stored.lastPushError,
      totalReceivedCount: stored.totalReceivedCount,
      lastReceivedAt: stored.lastReceivedAt,
      activeVaultCount: Number(counts?.active_cnt ?? 0),
    };
  }

  public static updateConfig(params: {
    enabled?: boolean;
    allowRemoteControl?: boolean;
    hubUrl?: string;
    hubSecret?: string;
    clearHubSecret?: boolean;
    vpsLabel?: string;
    deleteLocalAfterPush?: boolean;
    performedById?: string | null;
  }): VaultHubSyncStatusDTO {
    const nodeId = this.getOrCreateNodeId();
    const current = this.loadStoredConfig();
    const enabled = params.enabled !== undefined ? Boolean(params.enabled) : current.enabled;
    const allowRemoteControl =
      params.allowRemoteControl !== undefined
        ? Boolean(params.allowRemoteControl)
        : current.allowRemoteControl;
    const deleteLocalAfterPush =
      params.deleteLocalAfterPush !== undefined
        ? Boolean(params.deleteLocalAfterPush)
        : current.deleteLocalAfterPush;

    let hubUrl = current.hubUrl;
    if (params.hubUrl !== undefined) {
      const cleaned = params.hubUrl.trim();
      if (cleaned && !normalizeVaultHubBaseUrl(cleaned)) {
        throw new Error('URL RAGE Pusat harus diawali http:// atau https://');
      }
      hubUrl = normalizeVaultHubBaseUrl(cleaned) ?? '';
    }

    let hubSecretEnc = current.hubSecretEnc;
    if (params.clearHubSecret) {
      hubSecretEnc = null;
    } else if (typeof params.hubSecret === 'string' && params.hubSecret.trim().length > 0) {
      hubSecretEnc = CredentialVault.encryptSecret(params.hubSecret.trim());
    }

    const vpsLabel =
      params.vpsLabel !== undefined
        ? params.vpsLabel.trim().slice(0, 48) || current.vpsLabel
        : current.vpsLabel;

    if (enabled && !hubUrl) {
      throw new Error('Isi URL RAGE Pusat (VPS #1) terlebih dahulu sebelum mengaktifkan Auto-Push.');
    }
    if (enabled && !hubSecretEnc && !this.resolveSenderSecret({ ...current, hubSecretEnc })) {
      throw new Error('Isi Sync Secret Key dari VPS #1 terlebih dahulu.');
    }

    this.saveStoredConfig({
      ...current,
      nodeId,
      enabled,
      allowRemoteControl,
      hubUrl,
      hubSecretEnc,
      vpsLabel,
      deleteLocalAfterPush,
      lastPushError: enabled ? null : current.lastPushError,
    });

    db.logActivity({
      userId: params.performedById ?? null,
      action: 'UPDATE_VAULT_HUB_CONFIG',
      entityType: 'VAULT_HUB',
      details: {
        enabled,
        allowRemoteControl,
        hasHubUrl: Boolean(hubUrl),
        vpsLabel,
        deleteLocalAfterPush,
      },
    });

    if (enabled) {
      this.triggerImmediatePushAsync();
    }
    if (this.schedulerActive && this.isWorkerAgentEnabled()) {
      this.ensureWorkerControlLoop();
    }

    return this.getStatus(true);
  }

  public static async testRemoteHubConnection(params: {
    hubUrl?: string;
    hubSecret?: string;
  }): Promise<{
    ok: boolean;
    hubUrl: string | null;
    hubVpsLabel?: string;
    hubVaultTotal?: number;
    error?: string;
  }> {
    const stored = this.loadStoredConfig();
    const baseUrl = normalizeVaultHubBaseUrl(
      params.hubUrl !== undefined ? params.hubUrl : stored.hubUrl
    );
    if (!baseUrl) {
      return { ok: false, hubUrl: null, error: 'URL RAGE Pusat (VPS #1) belum valid.' };
    }
    const secret = (params.hubSecret || '').trim() || this.resolveSenderSecret(stored);
    if (!secret) {
      return { ok: false, hubUrl: baseUrl, error: 'Sync Secret Key belum diisi.' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(`${baseUrl}/api/v1/vault-hub/receive/ping`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secret}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: { vpsLabel?: string; activeVaultCount?: number };
        error?: { message?: string };
      } | null;

      if (!res.ok || !json?.success) {
        return {
          ok: false,
          hubUrl: baseUrl,
          error: json?.error?.message || `HTTP ${res.status} dari RAGE Pusat`,
        };
      }
      return {
        ok: true,
        hubUrl: baseUrl,
        hubVpsLabel: json.data?.vpsLabel,
        hubVaultTotal: Number(json.data?.activeVaultCount ?? 0),
      };
    } catch (err) {
      return {
        ok: false,
        hubUrl: baseUrl,
        error: `Tidak bisa menghubungi RAGE Pusat: ${err instanceof Error ? err.message : String(err)}`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Dipicu segera (debounce singkat 250ms) setelah registrasi akun sukses pada VPS Worker,
   * sehingga beberapa worker yang selesai bersamaan langsung ter-batch dalam 1 request HTTP.
   */
  public static triggerImmediatePushAsync(): void {
    if (!this.isAutoPushEnabled()) return;
    if (this.pushDebounceTimer) return;
    this.pushDebounceTimer = setTimeout(() => {
      this.pushDebounceTimer = null;
      void this.pushPendingToHub().catch(() => {});
    }, 250);
    this.pushDebounceTimer.unref?.();
  }

  public static async pushPendingToHub(force = false): Promise<{
    pushedCount: number;
    hubAddedCount: number;
    hubDuplicates: number;
    error: string | null;
  }> {
    if (this.pushInFlight) {
      return this.pushInFlight;
    }

    const run = async () => {
      const stored = this.loadStoredConfig();
      if (!force && !stored.enabled) {
        return { pushedCount: 0, hubAddedCount: 0, hubDuplicates: 0, error: null };
      }
      const baseUrl = normalizeVaultHubBaseUrl(stored.hubUrl);
      const secret = this.resolveSenderSecret(stored);
      if (!baseUrl || !secret) {
        const err = 'URL RAGE Pusat atau Sync Secret Key belum diisi.';
        if (force) {
          this.saveStoredConfig({ ...stored, lastPushError: err });
        }
        return { pushedCount: 0, hubAddedCount: 0, hubDuplicates: 0, error: err };
      }

      let pushedCount = 0;
      let hubAddedCount = 0;
      let hubDuplicates = 0;

      // Kirim per batch hingga 100 akun sampai antrean bersih
      while (true) {
        const rows = db.raw
          .prepare(
            `SELECT id, roblox_username, roblox_user_id, credential_id, category,
                    verification_status, notes, tags_json, created_at
             FROM accounts
             WHERE deleted_at IS NULL
               AND registration_status = 'REGISTERED'
               AND vault_hub_synced = 0
             ORDER BY created_at ASC, rowid ASC
             LIMIT 100`
          )
          .all() as Array<{
          id: string;
          roblox_username: string;
          roblox_user_id: string | null;
          credential_id: string | null;
          category: string;
          verification_status: 'UNVERIFIED' | 'VERIFICATION_REQUIRED' | 'VERIFIED';
          notes: string | null;
          tags_json: string;
          created_at: string;
        }>;

        if (rows.length === 0) break;

        const payloadAccounts: RemotePushedAccountItem[] = rows.map((r) => {
          const secretPayload = r.credential_id
            ? CredentialVault.retrieveSecretPayload(r.credential_id)
            : { password: '', cookie: null };
          let tags: string[] = [];
          try {
            tags = JSON.parse(r.tags_json || '[]');
          } catch {
            tags = [];
          }
          return {
            robloxUsername: r.roblox_username,
            robloxUserId: r.roblox_user_id,
            password: secretPayload.password,
            cookie: secretPayload.cookie,
            category: r.category,
            verificationStatus: r.verification_status,
            notes: r.notes,
            tags,
            createdAt: r.created_at,
          };
        });

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15_000);
        try {
          const res = await fetch(`${baseUrl}/api/v1/vault-hub/receive/push`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${secret}`,
            },
            body: JSON.stringify({
              sourceLabel: stored.vpsLabel,
              accounts: payloadAccounts,
            }),
            signal: controller.signal,
          });
          const json = (await res.json().catch(() => null)) as {
            success?: boolean;
            data?: { addedCount?: number; duplicateCount?: number };
            error?: { message?: string };
          } | null;

          if (!res.ok || !json?.success) {
            const errMsg = json?.error?.message || `Gagal push ke RAGE Pusat (HTTP ${res.status})`;
            this.saveStoredConfig({ ...this.loadStoredConfig(), lastPushError: errMsg });
            return { pushedCount, hubAddedCount, hubDuplicates, error: errMsg };
          }

          const now = new Date().toISOString();
          const syncedIds = rows.map((r) => r.id);
          db.transaction(() => {
            const placeholders = syncedIds.map(() => '?').join(',');
            if (stored.deleteLocalAfterPush) {
              db.raw
                .prepare(
                  `UPDATE accounts
                   SET vault_hub_synced = 1,
                       vault_hub_synced_at = ?,
                       deleted_at = ?,
                       updated_at = ?
                   WHERE id IN (${placeholders})`
                )
                .run(now, now, now, ...syncedIds);
            } else {
              db.raw
                .prepare(
                  `UPDATE accounts
                   SET vault_hub_synced = 1,
                       vault_hub_synced_at = ?,
                       updated_at = ?
                   WHERE id IN (${placeholders})`
                )
                .run(now, now, ...syncedIds);
            }
          });

          pushedCount += syncedIds.length;
          hubAddedCount += Number(json.data?.addedCount ?? 0);
          hubDuplicates += Number(json.data?.duplicateCount ?? 0);
        } catch (err) {
          const errMsg = `Gagal konek ke RAGE Pusat: ${err instanceof Error ? err.message : String(err)}`;
          this.saveStoredConfig({ ...this.loadStoredConfig(), lastPushError: errMsg });
          return { pushedCount, hubAddedCount, hubDuplicates, error: errMsg };
        } finally {
          clearTimeout(timer);
        }

        if (rows.length < 100) break;
      }

      if (pushedCount > 0 || stored.lastPushError) {
        const latest = this.loadStoredConfig();
        const now = new Date().toISOString();
        this.saveStoredConfig({
          ...latest,
          lastPushAt: pushedCount > 0 ? now : latest.lastPushAt,
          lastPushCount: pushedCount > 0 ? pushedCount : latest.lastPushCount,
          totalPushedCount: latest.totalPushedCount + pushedCount,
          lastPushError: null,
        });
      }

      return { pushedCount, hubAddedCount, hubDuplicates, error: null };
    };

    this.pushInFlight = run().finally(() => {
      this.pushInFlight = null;
    });
    return this.pushInFlight;
  }

  public static receiveAccountsFromRemoteVps(params: {
    sourceLabel?: string;
    accounts: RemotePushedAccountItem[];
  }): {
    addedCount: number;
    duplicateCount: number;
    invalidCount: number;
    activeVaultCount: number;
  } {
    const cleanSource =
      String(params.sourceLabel || 'VPS-REMOTE')
        .trim()
        .replace(/[^a-zA-Z0-9._-]/g, '-')
        .slice(0, 32) || 'VPS-REMOTE';
    const sourceTag = `from-${cleanSource.toLowerCase()}`;
    const items = Array.isArray(params.accounts) ? params.accounts : [];
    const now = new Date().toISOString();

    let addedCount = 0;
    let duplicateCount = 0;
    let invalidCount = 0;

    db.transaction(() => {
      const existingUsers = new Set(
        (
          db.raw
            .prepare(
              `SELECT LOWER(roblox_username) AS u FROM accounts
               UNION
               SELECT LOWER(roblox_username) AS u FROM discord_account_stock WHERE deleted_at IS NULL`
            )
            .all() as Array<{ u: string }>
        ).map((r) => r.u)
      );

      const existingUserIds = new Set(
        (
          db.raw
            .prepare(
              'SELECT roblox_user_id AS uid FROM accounts WHERE roblox_user_id IS NOT NULL'
            )
            .all() as Array<{ uid: string }>
        ).map((r) => r.uid)
      );

      const existingCookieHashes = new Set(
        (
          db.raw
            .prepare(
              `SELECT c.cookie_sha256 AS h
               FROM credential_metadata c
               WHERE c.deleted_at IS NULL AND c.cookie_sha256 IS NOT NULL
                 AND (
                   c.id IN (SELECT credential_id FROM accounts WHERE deleted_at IS NULL AND credential_id IS NOT NULL)
                   OR c.id IN (SELECT credential_id FROM discord_account_stock WHERE deleted_at IS NULL AND credential_id IS NOT NULL)
                 )`
            )
            .all() as Array<{ h: string }>
        ).map((r) => r.h)
      );

      const insertAcc = db.raw.prepare(
        `INSERT INTO accounts (
          id, roblox_username, roblox_user_id, credential_id, category,
          registration_status, verification_status, notes, tags_json,
          created_by_id, vault_hub_synced, vault_hub_synced_at, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, 'REGISTERED', ?, ?, ?, NULL, 0, NULL, ?, ?, NULL)`
      );

      for (const item of items) {
        const username = String(item.robloxUsername || '').trim();
        if (!VALID_ROBLOX_USERNAME_RE.test(username)) {
          invalidCount++;
          continue;
        }
        const unameLower = username.toLowerCase();
        const cookie = item.cookie && item.cookie.trim().length > 0 ? item.cookie.trim() : null;
        const cookieHash =
          cookie && cookie.length > 20 ? CredentialVault.computeCookieHash(cookie) : null;

        if (
          existingUsers.has(unameLower) ||
          (cookieHash && existingCookieHashes.has(cookieHash))
        ) {
          duplicateCount++;
          continue;
        }

        let userId = item.robloxUserId ? String(item.robloxUserId).trim() : null;
        if (!userId || !/^\d{1,20}$/.test(userId) || existingUserIds.has(userId)) {
          userId = null;
        }

        const password = String(item.password ?? '');
        let credId: string | null = null;
        if (password.length > 0 || cookie) {
          const cred = CredentialVault.storeCredential(
            password,
            cookie ? 'PASSWORD_AND_COOKIE' : 'PASSWORD',
            cookie
          );
          credId = cred.id;
        }

        const tags = Array.from(
          new Set([...(Array.isArray(item.tags) ? item.tags : []), 'vps-sync', sourceTag])
        ).slice(0, 12);
        const category =
          String(item.category || 'STANDARD')
            .trim()
            .toUpperCase()
            .slice(0, 64) || 'STANDARD';
        const verificationStatus =
          item.verificationStatus === 'UNVERIFIED' ||
          item.verificationStatus === 'VERIFICATION_REQUIRED'
            ? item.verificationStatus
            : 'VERIFIED';
        const baseNotes = item.notes ? String(item.notes).trim() : 'Synced via Multi-VPS Hub';
        const notes = baseNotes.startsWith(`[${cleanSource}]`)
          ? baseNotes
          : `[${cleanSource}] ${baseNotes}`;
        const createdAt = item.createdAt && !Number.isNaN(Date.parse(item.createdAt))
          ? item.createdAt
          : now;

        insertAcc.run(
          crypto.randomUUID(),
          username,
          userId,
          credId,
          category,
          verificationStatus,
          notes.slice(0, 1000),
          JSON.stringify(tags),
          createdAt,
          now
        );

        existingUsers.add(unameLower);
        if (userId) existingUserIds.add(userId);
        if (cookieHash) existingCookieHashes.add(cookieHash);
        addedCount++;
      }

      if (addedCount > 0) {
        db.logActivity({
          userId: null,
          action: 'RECEIVE_REMOTE_VAULT_ACCOUNTS',
          entityType: 'VAULT_HUB',
          details: { sourceLabel: cleanSource, addedCount, duplicateCount, invalidCount },
        });
      }
    });

    if (addedCount > 0) {
      const stored = this.loadStoredConfig();
      this.saveStoredConfig({
        ...stored,
        totalReceivedCount: stored.totalReceivedCount + addedCount,
        lastReceivedAt: now,
      });
    }

    const activeRow = db.raw
      .prepare('SELECT COUNT(*) AS cnt FROM accounts WHERE deleted_at IS NULL')
      .get() as { cnt: number };

    return {
      addedCount,
      duplicateCount,
      invalidCount,
      activeVaultCount: Number(activeRow?.cnt ?? 0),
    };
  }

  // ==========================================================================
  // HUB REMOTE WORKER CONTROL RELAY (PUSAT <-> VPS WORKER)
  // ==========================================================================
  private static wakePollWaiters(nodeId: string): void {
    const set = this.pollWaitersByNode.get(nodeId);
    if (!set || set.size === 0) return;
    const waiters = Array.from(set);
    set.clear();
    for (const wake of waiters) wake();
  }

  public static isNodeWatched(nodeId: string): boolean {
    const until = this.watchedUntilByNode.get(nodeId) ?? 0;
    return until > Date.now();
  }

  public static listRemoteNodes(watchNodeId?: string): RemoteWorkerNodeDTO[] {
    const now = Date.now();
    if (watchNodeId && watchNodeId !== 'LOCAL') {
      const wasWatched = this.isNodeWatched(watchNodeId);
      this.watchedUntilByNode.set(watchNodeId, now + 10_000);
      if (!wasWatched) {
        this.wakePollWaiters(watchNodeId);
      }
    }

    const list: RemoteWorkerNodeDTO[] = [];
    for (const entry of this.connectedNodes.values()) {
      list.push({
        nodeId: entry.nodeId,
        vpsLabel: entry.vpsLabel,
        allowRemoteControl: entry.allowRemoteControl,
        online: now - entry.lastSeenMs < 28_000,
        lastSeenAt: entry.lastSeenAt,
        hostname: entry.hostname,
        platform: entry.platform,
        batchState: entry.batchState,
        firefoxProfileInfo: entry.firefoxProfileInfo,
        proxyConfig: entry.proxyConfig,
        discordAutoDepositEnabled: entry.discordAutoDepositEnabled,
        watched: this.isNodeWatched(entry.nodeId),
      });
    }
    return list.sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return a.vpsLabel.localeCompare(b.vpsLabel);
    });
  }

  public static removeRemoteNode(nodeId: string): boolean {
    const existed = this.connectedNodes.delete(nodeId);
    this.pendingCommandsByNode.delete(nodeId);
    this.watchedUntilByNode.delete(nodeId);
    this.wakePollWaiters(nodeId);
    return existed;
  }

  public static async handleWorkerPoll(params: {
    nodeId: string;
    vpsLabel?: string;
    allowRemoteControl?: boolean;
    hostname?: string;
    platform?: string;
    batchState?: BatchRunState | null;
    firefoxProfileInfo?: (FirefoxProfileInfo & { masterProfile?: unknown }) | null;
    proxyConfig?: RemoteProxyConfigSnapshot | null;
    discordAutoDepositEnabled?: boolean;
    holdMs?: number;
    commandResult?: RemoteWorkerCommandResult | null;
  }): Promise<{
    ok: true;
    commands: RemoteWorkerCommand[];
    watchActive: boolean;
  }> {
    const nodeId = String(params.nodeId || '').trim().slice(0, 80);
    if (!nodeId) {
      throw new Error('nodeId wajib diisi');
    }

    const nowMs = Date.now();
    const prev = this.connectedNodes.get(nodeId);
    this.connectedNodes.set(nodeId, {
      nodeId,
      vpsLabel: (params.vpsLabel || prev?.vpsLabel || 'VPS-REMOTE').trim().slice(0, 48),
      allowRemoteControl:
        params.allowRemoteControl !== undefined
          ? Boolean(params.allowRemoteControl)
          : (prev?.allowRemoteControl ?? true),
      lastSeenMs: nowMs,
      lastSeenAt: new Date(nowMs).toISOString(),
      hostname: params.hostname || prev?.hostname || '',
      platform: params.platform || prev?.platform || '',
      batchState: params.batchState !== undefined ? params.batchState : (prev?.batchState ?? null),
      firefoxProfileInfo:
        params.firefoxProfileInfo !== undefined
          ? params.firefoxProfileInfo
          : (prev?.firefoxProfileInfo ?? null),
      proxyConfig:
        params.proxyConfig !== undefined ? params.proxyConfig : (prev?.proxyConfig ?? null),
      discordAutoDepositEnabled:
        params.discordAutoDepositEnabled !== undefined
          ? Boolean(params.discordAutoDepositEnabled)
          : (prev?.discordAutoDepositEnabled ?? false),
    });

    if (params.commandResult?.commandId) {
      const waiter = this.commandResultWaiters.get(params.commandResult.commandId);
      if (waiter) {
        clearTimeout(waiter.timer);
        this.commandResultWaiters.delete(params.commandResult.commandId);
        waiter.resolve(params.commandResult);
      }
    }

    const popCommands = (): RemoteWorkerCommand[] => {
      const q = this.pendingCommandsByNode.get(nodeId);
      if (!q || q.length === 0) return [];
      this.pendingCommandsByNode.set(nodeId, []);
      return q;
    };

    const immediate = popCommands();
    if (immediate.length > 0) {
      return {
        ok: true,
        commands: immediate,
        watchActive: this.isNodeWatched(nodeId),
      };
    }

    const watchActive = this.isNodeWatched(nodeId);
    const maxAllowedHold = watchActive ? 1400 : 12_000;
    const requestedHold = Math.max(0, Math.min(maxAllowedHold, Number(params.holdMs ?? 0)));

    if (requestedHold > 0) {
      await new Promise<void>((resolve) => {
        let settled = false;
        let waiters = this.pollWaitersByNode.get(nodeId);
        if (!waiters) {
          waiters = new Set();
          this.pollWaitersByNode.set(nodeId, waiters);
        }
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          waiters?.delete(finish);
          resolve();
        };
        const timer = setTimeout(finish, requestedHold);
        timer.unref?.();
        waiters.add(finish);
      });
    }

    return {
      ok: true,
      commands: popCommands(),
      watchActive: this.isNodeWatched(nodeId),
    };
  }

  public static async dispatchRemoteCommand(params: {
    nodeId: string;
    action: RemoteWorkerCommandAction;
    payload?: Record<string, unknown>;
    timeoutMs?: number;
  }): Promise<{
    commandId: string;
    ok: boolean;
    data?: unknown;
    error?: string;
    node: RemoteWorkerNodeDTO | null;
  }> {
    const node = this.connectedNodes.get(params.nodeId);
    if (!node) {
      throw new Error('VPS worker belum terhubung ke RAGE Pusat.');
    }
    if (Date.now() - node.lastSeenMs >= 35_000) {
      throw new Error(`VPS ${node.vpsLabel} sedang offline (terakhir aktif ${node.lastSeenAt}).`);
    }
    if (!node.allowRemoteControl) {
      throw new Error(`Kontrol jarak jauh dinonaktifkan pada ${node.vpsLabel}.`);
    }

    const commandId = crypto.randomUUID();
    const cmd: RemoteWorkerCommand = {
      commandId,
      action: params.action,
      payload: params.payload ?? {},
      createdAt: Date.now(),
    };

    const timeoutMs = Math.max(2000, Math.min(30_000, params.timeoutMs ?? 15_000));
    const resultPromise = new Promise<RemoteWorkerCommandResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.commandResultWaiters.delete(commandId);
        reject(new Error(`Timeout menunggu respons dari ${node.vpsLabel} (${params.action})`));
      }, timeoutMs);
      timer.unref?.();
      this.commandResultWaiters.set(commandId, { resolve, timer });
    });

    const queue = this.pendingCommandsByNode.get(params.nodeId) ?? [];
    queue.push(cmd);
    this.pendingCommandsByNode.set(params.nodeId, queue);
    this.wakePollWaiters(params.nodeId);

    const cmdResult = await resultPromise;
    const latestNode = this.listRemoteNodes(params.nodeId).find((n) => n.nodeId === params.nodeId) ?? null;

    if (!cmdResult.ok) {
      throw new Error(cmdResult.error || `Perintah ${params.action} gagal di ${node.vpsLabel}`);
    }

    return {
      commandId: cmdResult.commandId,
      ok: true,
      data: cmdResult.data,
      node: latestNode,
    };
  }

  private static async buildLocalWorkerTelemetrySnapshot(forceProfileRefresh = false): Promise<{
    nodeId: string;
    vpsLabel: string;
    allowRemoteControl: boolean;
    hostname: string;
    platform: string;
    batchState: BatchRunState;
    firefoxProfileInfo: (FirefoxProfileInfo & { masterProfile?: unknown }) | null;
    proxyConfig: RemoteProxyConfigSnapshot;
    discordAutoDepositEnabled: boolean;
  }> {
    const [{ BrowserAssistService }, { DiscordStockService }] = await Promise.all([
      import('./browserAssistService.js'),
      import('./discordStockService.js'),
    ]);
    const stored = this.loadStoredConfig();
    const nodeId = this.getOrCreateNodeId();
    const batchState = BrowserAssistService.getBatchState();
    const proxyConfig = BrowserAssistService.getProxyConfig();
    const discordCfg = DiscordStockService.getAutoDepositConfig();

    const now = Date.now();
    const cachedCamou = (
      this.cachedFirefoxProfileInfo?.value as {
        camoufox?: { installing?: boolean; masterProfile?: { locked?: boolean } };
      } | null
    )?.camoufox;
    const camouBusy = Boolean(cachedCamou?.installing || cachedCamou?.masterProfile?.locked);
    if (
      forceProfileRefresh ||
      camouBusy ||
      !this.cachedFirefoxProfileInfo ||
      now - this.cachedFirefoxProfileInfo.at > 20_000
    ) {
      try {
        this.cachedFirefoxProfileInfo = {
          at: now,
          value: BrowserAssistService.getFirefoxProfileInfo(),
        };
      } catch {
        this.cachedFirefoxProfileInfo = { at: now, value: null };
      }
    }

    return {
      nodeId,
      vpsLabel: stored.vpsLabel,
      allowRemoteControl: stored.allowRemoteControl,
      hostname: os.hostname(),
      platform: process.platform,
      batchState,
      firefoxProfileInfo: this.cachedFirefoxProfileInfo.value,
      proxyConfig,
      discordAutoDepositEnabled: discordCfg.enabled,
    };
  }

  public static async executeLocalRemoteCommand(
    cmd: RemoteWorkerCommand
  ): Promise<RemoteWorkerCommandResult> {
    const stored = this.loadStoredConfig();
    if (!stored.allowRemoteControl) {
      return {
        commandId: cmd.commandId,
        ok: false,
        error: 'Kontrol jarak jauh dinonaktifkan pada VPS ini.',
      };
    }

    try {
      const [{ BrowserAssistService }, { DiscordStockService }] = await Promise.all([
        import('./browserAssistService.js'),
        import('./discordStockService.js'),
      ]);

      switch (cmd.action) {
        case 'GET_STATE': {
          const snap = await this.buildLocalWorkerTelemetrySnapshot(true);
          return { commandId: cmd.commandId, ok: true, data: snap };
        }
        case 'BATCH_START': {
          const cfg = (cmd.payload.config ?? cmd.payload) as Record<string, unknown>;
          if (typeof cfg.autoDepositToDiscord === 'boolean') {
            DiscordStockService.updateAutoDepositConfig({
              enabled: cfg.autoDepositToDiscord,
              performedById: null,
            });
          }
          const state = await BrowserAssistService.startBatchWorkers(cfg as any, null);
          return { commandId: cmd.commandId, ok: true, data: state };
        }
        case 'BATCH_PAUSE': {
          const state = BrowserAssistService.pauseBatchWorkers();
          return { commandId: cmd.commandId, ok: true, data: state };
        }
        case 'BATCH_RESUME': {
          const state = BrowserAssistService.resumeBatchWorkers();
          return { commandId: cmd.commandId, ok: true, data: state };
        }
        case 'BATCH_STOP': {
          const state = await BrowserAssistService.stopBatchWorkers();
          return { commandId: cmd.commandId, ok: true, data: state };
        }
        case 'SAVE_PROXY': {
          const useProxy = Boolean(cmd.payload.useProxy);
          const proxyText = String(cmd.payload.proxyText ?? '');
          const saved = BrowserAssistService.saveProxyConfig({ useProxy, proxyText });
          return { commandId: cmd.commandId, ok: true, data: saved };
        }
        case 'HPROXY_IMPORT': {
          const imported = await BrowserAssistService.importHProxyProxies({
            apiKey: String(cmd.payload.apiKey ?? ''),
            country: typeof cmd.payload.country === 'string' ? cmd.payload.country : undefined,
            count: typeof cmd.payload.count === 'number' ? cmd.payload.count : undefined,
            stickyMinutes:
              typeof cmd.payload.stickyMinutes === 'number' ? cmd.payload.stickyMinutes : undefined,
          });
          if (cmd.payload.saveConfig !== false) {
            BrowserAssistService.saveProxyConfig({
              useProxy: true,
              proxyText: imported.proxyText,
            });
          }
          return { commandId: cmd.commandId, ok: true, data: imported };
        }
        case 'SYNC_MASTER_PROFILE': {
          const src =
            typeof cmd.payload.sourceProfilePath === 'string'
              ? cmd.payload.sourceProfilePath
              : undefined;
          const status = BrowserAssistService.syncMasterFirefoxProfile(src);
          this.cachedFirefoxProfileInfo = {
            at: Date.now(),
            value: BrowserAssistService.getFirefoxProfileInfo(src),
          };
          return { commandId: cmd.commandId, ok: true, data: status };
        }
        case 'INSTALL_CAMOUFOX': {
          const replace = Boolean(cmd.payload.replace);
          const status = BrowserAssistService.startCamoufoxInstall(replace);
          this.cachedFirefoxProfileInfo = {
            at: Date.now(),
            value: BrowserAssistService.getFirefoxProfileInfo(),
          };
          return { commandId: cmd.commandId, ok: true, data: status };
        }
        case 'INSTALL_FINGERPRINT_CHROMIUM': {
          const replace = Boolean(cmd.payload.replace);
          const status = BrowserAssistService.startFingerprintChromiumInstall(replace);
          this.cachedFirefoxProfileInfo = {
            at: Date.now(),
            value: BrowserAssistService.getFirefoxProfileInfo(),
          };
          return { commandId: cmd.commandId, ok: true, data: status };
        }
        case 'SET_FINGERPRINT_CHROMIUM_OMO_KEY': {
          const apiKey = typeof cmd.payload.apiKey === 'string' ? cmd.payload.apiKey : '';
          const result = BrowserAssistService.saveAndInjectFingerprintChromiumOmoApiKey(apiKey);
          this.cachedFirefoxProfileInfo = {
            at: Date.now(),
            value: BrowserAssistService.getFirefoxProfileInfo(),
          };
          return { commandId: cmd.commandId, ok: true, data: result };
        }
        case 'OPEN_CAMOUFOX_MASTER_SETUP': {
          const src =
            typeof cmd.payload.sourceProfilePath === 'string' &&
            cmd.payload.sourceProfilePath.trim()
              ? cmd.payload.sourceProfilePath
              : undefined;
          const status = BrowserAssistService.openMasterCamoufoxForSetup({
            sourceProfilePath: src,
            apiBaseUrl: 'http://127.0.0.1:4000',
          });
          this.cachedFirefoxProfileInfo = {
            at: Date.now(),
            value: BrowserAssistService.getFirefoxProfileInfo(src),
          };
          return { commandId: cmd.commandId, ok: true, data: status };
        }
        case 'SET_CAMOUFOX_OMO_KEY': {
          const apiKey = typeof cmd.payload.apiKey === 'string' ? cmd.payload.apiKey.trim() : '';
          const src =
            typeof cmd.payload.sourceProfilePath === 'string' &&
            cmd.payload.sourceProfilePath.trim()
              ? cmd.payload.sourceProfilePath
              : undefined;
          const result = await BrowserAssistService.saveAndInjectCamoufoxOmoApiKey({
            apiKey,
            sourceProfilePath: src,
          });
          this.cachedFirefoxProfileInfo = {
            at: Date.now(),
            value: BrowserAssistService.getFirefoxProfileInfo(src),
          };
          return { commandId: cmd.commandId, ok: true, data: result };
        }
        case 'RESET_PROFILES': {
          const res = BrowserAssistService.resetAllWorkerProfiles();
          return { commandId: cmd.commandId, ok: true, data: res };
        }
        default:
          return {
            commandId: cmd.commandId,
            ok: false,
            error: `Aksi remote tidak dikenal: ${String(cmd.action)}`,
          };
      }
    } catch (err) {
      return {
        commandId: cmd.commandId,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  public static async runSingleWorkerPollCycle(
    pendingResult: RemoteWorkerCommandResult | null = null
  ): Promise<{
    nextPendingResult: RemoteWorkerCommandResult | null;
    hadCommands: boolean;
  }> {
    const stored = this.loadStoredConfig();
    const baseUrl = normalizeVaultHubBaseUrl(stored.hubUrl);
    const secret = this.resolveSenderSecret(stored);
    if (!baseUrl || !secret) {
      return { nextPendingResult: null, hadCommands: false };
    }

    const forceProfileRefresh = Boolean(pendingResult);
    const snapshot = await this.buildLocalWorkerTelemetrySnapshot(forceProfileRefresh);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18_000);
    try {
      const res = await fetch(`${baseUrl}/api/v1/vault-hub/receive/worker-poll`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({
          ...snapshot,
          holdMs: pendingResult ? 0 : 12_000,
          commandResult: pendingResult,
        }),
        signal: controller.signal,
      });

      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: { commands?: RemoteWorkerCommand[]; watchActive?: boolean };
      } | null;

      if (!res.ok || !json?.success) {
        return { nextPendingResult: null, hadCommands: false };
      }

      const commands = Array.isArray(json.data?.commands) ? json.data.commands : [];
      if (commands.length === 0) {
        return { nextPendingResult: null, hadCommands: false };
      }

      let lastResult: RemoteWorkerCommandResult | null = null;
      for (const cmd of commands) {
        lastResult = await this.executeLocalRemoteCommand(cmd);
        // Jika ada >1 command sekaligus, laporkan command sebelumnya sebelum menjalankan berikutnya
        if (commands.length > 1 && cmd !== commands[commands.length - 1]) {
          await fetch(`${baseUrl}/api/v1/vault-hub/receive/worker-poll`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${secret}`,
            },
            body: JSON.stringify({
              nodeId: snapshot.nodeId,
              vpsLabel: snapshot.vpsLabel,
              allowRemoteControl: snapshot.allowRemoteControl,
              holdMs: 0,
              commandResult: lastResult,
            }),
          }).catch(() => {});
        }
      }
      return { nextPendingResult: lastResult, hadCommands: true };
    } finally {
      clearTimeout(timer);
    }
  }

  private static ensureWorkerControlLoop(): void {
    if (this.workerLoopRunning) return;
    this.workerLoopRunning = true;

    void (async () => {
      let pendingResult: RemoteWorkerCommandResult | null = null;
      try {
        while (this.schedulerActive && this.isWorkerAgentEnabled()) {
          try {
            const cycle = await this.runSingleWorkerPollCycle(pendingResult);
            pendingResult = cycle.nextPendingResult;
            if (!cycle.hadCommands && !pendingResult) {
              await new Promise((r) => setTimeout(r, 250));
            }
          } catch {
            pendingResult = null;
            await new Promise((r) => setTimeout(r, 3000));
          }
        }
      } finally {
        this.workerLoopRunning = false;
      }
    })();
  }

  public static startScheduler(): void {
    this.schedulerActive = true;
    if (!this.schedulerTimer) {
      this.schedulerTimer = setInterval(() => {
        if (this.isAutoPushEnabled()) {
          void this.pushPendingToHub().catch(() => {});
        }
        if (this.isWorkerAgentEnabled()) {
          this.ensureWorkerControlLoop();
        }
      }, 15_000);
      this.schedulerTimer.unref?.();
    }
    if (this.isWorkerAgentEnabled()) {
      this.ensureWorkerControlLoop();
    }
  }

  public static stopScheduler(): void {
    this.schedulerActive = false;
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.pushDebounceTimer) {
      clearTimeout(this.pushDebounceTimer);
      this.pushDebounceTimer = null;
    }
  }
}
