import { db } from '../db/index.js';
import { CredentialVault } from '../vault/credentialVault.js';

type EncryptedSecretPayload = ReturnType<typeof CredentialVault.encryptSecret>;

export type WsrbLineFormat = 'USER_PASS_COOKIE' | 'USER_COOKIE' | 'COOKIE_ONLY';
export type WsrbProxyMode = 'auto' | 'none';
export type WsrbPushOrder = 'oldest' | 'newest';

export interface WsrbFolderSummary {
  id: number;
  name: string;
  kind: 'farm' | 'pool' | string;
  game: string | null;
  accountCount: number;
  runningCount: number;
  waitingCount: number;
}

export interface WsrbAccountLimitInfo {
  current?: number;
  limit?: number;
  remaining?: number;
}

interface StoredWsrbConfig {
  enabled: boolean;
  apiBaseUrl: string;
  encryptedApiKey: EncryptedSecretPayload | null;
  folderId: number | null;
  folderName: string | null;
  folderKind: string | null;
  intervalMinutes: number;
  maxAccountsPerRun: number;
  lineFormat: WsrbLineFormat;
  proxyMode: WsrbProxyMode;
  startOnImport: boolean;
  order: WsrbPushOrder;
  deleteLocalAfterPush: boolean;
  lastPushAt: string | null;
  lastPushAdded: number;
  lastPushDuplicates: number;
  lastPushRejected: number;
  lastPushWaiting: number;
  lastPushDeleted: number;
  totalPushedCount: number;
  lastPushError: string | null;
  lastRejectedReason: string | null;
}

export interface WsrbSyncStatus {
  enabled: boolean;
  apiBaseUrl: string;
  hasApiKey: boolean;
  apiKeyHint: string | null;
  folderId: number | null;
  folderName: string | null;
  folderKind: string | null;
  intervalMinutes: number;
  maxAccountsPerRun: number;
  lineFormat: WsrbLineFormat;
  proxyMode: WsrbProxyMode;
  startOnImport: boolean;
  order: WsrbPushOrder;
  deleteLocalAfterPush: boolean;
  pendingVaultCount: number;
  pushInFlight: boolean;
  nextRunAt: string | null;
  lastPushAt: string | null;
  lastPushAdded: number;
  lastPushDuplicates: number;
  lastPushRejected: number;
  lastPushWaiting: number;
  lastPushDeleted: number;
  totalPushedCount: number;
  lastPushError: string | null;
  lastRejectedReason: string | null;
}

export interface WsrbPushResult {
  ok: boolean;
  submittedCount: number;
  addedCount: number;
  duplicateCount: number;
  rejectedCount: number;
  waitingCount: number;
  deletedLocalCount: number;
  rejectedReasons: string[];
  accountLimit?: WsrbAccountLimitInfo | null;
  error: string | null;
  status: WsrbSyncStatus;
}

const SETTINGS_KEY = 'wsrb_auto_push_config';
const DEFAULT_API_BASE_URL = 'https://wsrb.org/api/v1';
const DEFAULT_INTERVAL_MINUTES = 5;
const DEFAULT_MAX_PER_RUN = 200;
const WSRB_API_MAX_LINES = 5000;

function normalizeWsrbApiBaseUrl(raw?: string | null): string {
  const cleaned = String(raw || '').trim().replace(/\/+$/, '');
  if (!cleaned) return DEFAULT_API_BASE_URL;
  if (/\/api\/v1$/i.test(cleaned)) return cleaned;
  return `${cleaned}/api/v1`;
}

function buildKeyHint(rawKey: string | null): string | null {
  if (!rawKey) return null;
  const trimmed = rawKey.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 10) return `${trimmed.slice(0, 3)}••••`;
  return `${trimmed.slice(0, 8)}••••${trimmed.slice(-4)}`;
}

export function formatWsrbAccountLine(params: {
  username: string;
  password?: string | null;
  cookie: string;
  format: WsrbLineFormat;
}): string {
  const user = params.username.trim();
  const pass = (params.password || '').replace(/[\r\n\t\x00-\x1f]/g, '');
  const cookie = params.cookie.trim();
  if (params.format === 'COOKIE_ONLY') {
    return cookie;
  }
  if (params.format === 'USER_COOKIE' || !pass) {
    return user ? `${user}:${cookie}` : cookie;
  }
  return user ? `${user}:${pass}:${cookie}` : cookie;
}

export class WsrbSyncService {
  private static schedulerTimer: NodeJS.Timeout | null = null;
  private static nextRunAtMs: number | null = null;
  private static pushInFlight: Promise<WsrbPushResult> | null = null;

  private static loadStoredConfig(): StoredWsrbConfig {
    const defaults: StoredWsrbConfig = {
      enabled: false,
      apiBaseUrl: DEFAULT_API_BASE_URL,
      encryptedApiKey: null,
      folderId: null,
      folderName: null,
      folderKind: null,
      intervalMinutes: DEFAULT_INTERVAL_MINUTES,
      maxAccountsPerRun: DEFAULT_MAX_PER_RUN,
      lineFormat: 'USER_PASS_COOKIE',
      proxyMode: 'auto',
      startOnImport: true,
      order: 'oldest',
      deleteLocalAfterPush: true,
      lastPushAt: null,
      lastPushAdded: 0,
      lastPushDuplicates: 0,
      lastPushRejected: 0,
      lastPushWaiting: 0,
      lastPushDeleted: 0,
      totalPushedCount: 0,
      lastPushError: null,
      lastRejectedReason: null,
    };

    try {
      const row = db.raw
        .prepare(`SELECT value_json FROM system_settings WHERE key = ?`)
        .get(SETTINGS_KEY) as { value_json?: string } | undefined;
      if (!row?.value_json) return defaults;
      const parsed = JSON.parse(row.value_json) as Partial<StoredWsrbConfig>;
      const intervalMinutes = Math.max(
        1,
        Math.min(1440, Math.floor(Number(parsed.intervalMinutes) || DEFAULT_INTERVAL_MINUTES))
      );
      const maxAccountsPerRun = Math.max(
        0,
        Math.min(WSRB_API_MAX_LINES, Math.floor(Number(parsed.maxAccountsPerRun ?? DEFAULT_MAX_PER_RUN)))
      );
      const lineFormat: WsrbLineFormat =
        parsed.lineFormat === 'USER_COOKIE' || parsed.lineFormat === 'COOKIE_ONLY'
          ? parsed.lineFormat
          : 'USER_PASS_COOKIE';
      const proxyMode: WsrbProxyMode = parsed.proxyMode === 'none' ? 'none' : 'auto';
      const order: WsrbPushOrder = parsed.order === 'newest' ? 'newest' : 'oldest';

      return {
        ...defaults,
        ...parsed,
        enabled: Boolean(parsed.enabled),
        apiBaseUrl: normalizeWsrbApiBaseUrl(parsed.apiBaseUrl),
        folderId:
          parsed.folderId !== null &&
          parsed.folderId !== undefined &&
          Number.isFinite(Number(parsed.folderId)) &&
          Number(parsed.folderId) > 0
            ? Math.floor(Number(parsed.folderId))
            : null,
        folderName: parsed.folderName ? String(parsed.folderName) : null,
        folderKind: parsed.folderKind ? String(parsed.folderKind) : null,
        intervalMinutes,
        maxAccountsPerRun,
        lineFormat,
        proxyMode,
        startOnImport: parsed.startOnImport !== false,
        order,
        deleteLocalAfterPush: parsed.deleteLocalAfterPush !== false,
        lastPushAdded: Number(parsed.lastPushAdded) || 0,
        lastPushDuplicates: Number(parsed.lastPushDuplicates) || 0,
        lastPushRejected: Number(parsed.lastPushRejected) || 0,
        lastPushWaiting: Number(parsed.lastPushWaiting) || 0,
        lastPushDeleted: Number(parsed.lastPushDeleted) || 0,
        totalPushedCount: Number(parsed.totalPushedCount) || 0,
      };
    } catch {
      return defaults;
    }
  }

  private static saveStoredConfig(cfg: StoredWsrbConfig): void {
    const now = new Date().toISOString();
    db.raw
      .prepare(
        `INSERT INTO system_settings (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(SETTINGS_KEY, JSON.stringify(cfg), now);
  }

  private static resolveApiKey(stored: StoredWsrbConfig, overrideKey?: string): string {
    const cleanOverride = (overrideKey || '').trim();
    if (cleanOverride) return cleanOverride;
    if (!stored.encryptedApiKey) return '';
    try {
      return CredentialVault.decryptSecret(stored.encryptedApiKey).trim();
    } catch {
      return '';
    }
  }

  private static countPendingVaultAccounts(): number {
    try {
      const row = db.raw
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM accounts
           WHERE deleted_at IS NULL
             AND registration_status = 'REGISTERED'
             AND credential_id IS NOT NULL
             AND COALESCE(tags_json, '[]') NOT LIKE '%"wsrb-pushed"%'`
        )
        .get() as { cnt?: number } | undefined;
      return Number(row?.cnt ?? 0);
    } catch {
      return 0;
    }
  }

  public static getStatus(): WsrbSyncStatus {
    const stored = this.loadStoredConfig();
    const rawKey = this.resolveApiKey(stored);
    return {
      enabled: stored.enabled,
      apiBaseUrl: stored.apiBaseUrl,
      hasApiKey: Boolean(rawKey),
      apiKeyHint: buildKeyHint(rawKey),
      folderId: stored.folderId,
      folderName: stored.folderName,
      folderKind: stored.folderKind,
      intervalMinutes: stored.intervalMinutes,
      maxAccountsPerRun: stored.maxAccountsPerRun,
      lineFormat: stored.lineFormat,
      proxyMode: stored.proxyMode,
      startOnImport: stored.startOnImport,
      order: stored.order,
      deleteLocalAfterPush: stored.deleteLocalAfterPush,
      pendingVaultCount: this.countPendingVaultAccounts(),
      pushInFlight: Boolean(this.pushInFlight),
      nextRunAt:
        stored.enabled && this.nextRunAtMs
          ? new Date(this.nextRunAtMs).toISOString()
          : null,
      lastPushAt: stored.lastPushAt,
      lastPushAdded: stored.lastPushAdded,
      lastPushDuplicates: stored.lastPushDuplicates,
      lastPushRejected: stored.lastPushRejected,
      lastPushWaiting: stored.lastPushWaiting,
      lastPushDeleted: stored.lastPushDeleted,
      totalPushedCount: stored.totalPushedCount,
      lastPushError: stored.lastPushError,
      lastRejectedReason: stored.lastRejectedReason,
    };
  }

  public static updateConfig(params: {
    enabled?: boolean;
    apiBaseUrl?: string;
    apiKey?: string;
    clearApiKey?: boolean;
    folderId?: number | null;
    folderName?: string | null;
    folderKind?: string | null;
    intervalMinutes?: number;
    maxAccountsPerRun?: number;
    lineFormat?: WsrbLineFormat;
    proxyMode?: WsrbProxyMode;
    startOnImport?: boolean;
    order?: WsrbPushOrder;
    deleteLocalAfterPush?: boolean;
  }): WsrbSyncStatus {
    const prev = this.loadStoredConfig();
    let encryptedApiKey = prev.encryptedApiKey;
    if (params.clearApiKey) {
      encryptedApiKey = null;
    } else if (typeof params.apiKey === 'string' && params.apiKey.trim()) {
      encryptedApiKey = CredentialVault.encryptSecret(params.apiKey.trim());
    }

    const nextInterval =
      params.intervalMinutes !== undefined
        ? Math.max(1, Math.min(1440, Math.floor(Number(params.intervalMinutes) || DEFAULT_INTERVAL_MINUTES)))
        : prev.intervalMinutes;

    const nextMaxPerRun =
      params.maxAccountsPerRun !== undefined
        ? Math.max(0, Math.min(WSRB_API_MAX_LINES, Math.floor(Number(params.maxAccountsPerRun) || 0)))
        : prev.maxAccountsPerRun;

    const nextFolderId =
      params.folderId !== undefined
        ? params.folderId && Number.isFinite(Number(params.folderId)) && Number(params.folderId) > 0
          ? Math.floor(Number(params.folderId))
          : null
        : prev.folderId;

    const next: StoredWsrbConfig = {
      ...prev,
      enabled: params.enabled !== undefined ? Boolean(params.enabled) : prev.enabled,
      apiBaseUrl:
        params.apiBaseUrl !== undefined
          ? normalizeWsrbApiBaseUrl(params.apiBaseUrl)
          : prev.apiBaseUrl,
      encryptedApiKey,
      folderId: nextFolderId,
      folderName:
        params.folderName !== undefined
          ? params.folderName
            ? String(params.folderName).slice(0, 120)
            : null
          : nextFolderId === prev.folderId
            ? prev.folderName
            : null,
      folderKind:
        params.folderKind !== undefined
          ? params.folderKind
            ? String(params.folderKind).slice(0, 32)
            : null
          : nextFolderId === prev.folderId
            ? prev.folderKind
            : null,
      intervalMinutes: nextInterval,
      maxAccountsPerRun: nextMaxPerRun,
      lineFormat:
        params.lineFormat === 'USER_PASS_COOKIE' ||
        params.lineFormat === 'USER_COOKIE' ||
        params.lineFormat === 'COOKIE_ONLY'
          ? params.lineFormat
          : prev.lineFormat,
      proxyMode:
        params.proxyMode === 'auto' || params.proxyMode === 'none'
          ? params.proxyMode
          : prev.proxyMode,
      startOnImport:
        params.startOnImport !== undefined ? Boolean(params.startOnImport) : prev.startOnImport,
      order:
        params.order === 'oldest' || params.order === 'newest' ? params.order : prev.order,
      deleteLocalAfterPush:
        params.deleteLocalAfterPush !== undefined
          ? Boolean(params.deleteLocalAfterPush)
          : prev.deleteLocalAfterPush,
      lastPushError: params.enabled ? null : prev.lastPushError,
    };

    this.saveStoredConfig(next);

    if (next.enabled) {
      if (!prev.enabled || prev.intervalMinutes !== next.intervalMinutes || !this.nextRunAtMs) {
        this.nextRunAtMs = Date.now() + next.intervalMinutes * 60_000;
      }
      this.startScheduler();
    } else {
      this.nextRunAtMs = null;
    }

    return this.getStatus();
  }

  /**
   * Mengambil daftar folder di akun WSRB user (`GET /api/v1/folders`) untuk dipilih di dropdown UI.
   */
  public static async listFolders(override?: {
    apiKey?: string;
    apiBaseUrl?: string;
  }): Promise<{
    ok: boolean;
    folders: WsrbFolderSummary[];
    accountLimit: WsrbAccountLimitInfo | null;
    error: string | null;
  }> {
    const stored = this.loadStoredConfig();
    const apiKey = this.resolveApiKey(stored, override?.apiKey);
    const apiBaseUrl = normalizeWsrbApiBaseUrl(override?.apiBaseUrl || stored.apiBaseUrl);

    if (!apiKey) {
      return {
        ok: false,
        folders: [],
        accountLimit: null,
        error: 'Masukkan API Key WSRB (ws_live_...) terlebih dahulu.',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(`${apiBaseUrl}/folders`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
      });
      const json = (await res.json().catch(() => null)) as {
        items?: Array<Record<string, any>>;
        error?: { code?: string; message?: string };
      } | null;

      if (!res.ok) {
        const msg =
          res.status === 401
            ? 'API Key WSRB tidak valid atau sudah dicabut (HTTP 401).'
            : json?.error?.message || `Gagal memuat folder WSRB (HTTP ${res.status})`;
        return { ok: false, folders: [], accountLimit: null, error: msg };
      }

      const rawItems = Array.isArray(json?.items) ? json.items : [];
      const folders: WsrbFolderSummary[] = rawItems
        .filter((f) => f && Number.isFinite(Number(f.id)))
        .map((f) => {
          const counts = (f.counts && typeof f.counts === 'object' ? f.counts : {}) as Record<
            string,
            any
          >;
          return {
            id: Number(f.id),
            name: String(f.name || `Folder #${f.id}`),
            kind: String(f.kind || 'farm'),
            game: f.game ? String(f.game) : null,
            accountCount: Number(
              counts.total ?? f.account_count ?? f.accounts_count ?? 0
            ),
            runningCount: Number(counts.running ?? counts.in_game ?? 0),
            waitingCount: Number(counts.waiting ?? 0),
          };
        });

      // Opsional: baca kapasitas limit akun dari GET /capacity (non-fatal bila gagal)
      let accountLimit: WsrbAccountLimitInfo | null = null;
      try {
        const capRes = await fetch(`${apiBaseUrl}/capacity`, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          signal: controller.signal,
        });
        if (capRes.ok) {
          const capJson = (await capRes.json().catch(() => null)) as {
            account_limit?: WsrbAccountLimitInfo;
          } | null;
          if (capJson?.account_limit) {
            accountLimit = capJson.account_limit;
          }
        }
      } catch {
        // non-fatal
      }

      return { ok: true, folders, accountLimit, error: null };
    } catch (err) {
      return {
        ok: false,
        folders: [],
        accountLimit: null,
        error: `Gagal menghubungi WSRB: ${err instanceof Error ? err.message : String(err)}`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Mengirim akun dari Accounts Vault lokal ke 1 folder tujuan di WSRB
   * (`POST /api/v1/folders/{folderId}/accounts`).
   *
   * - Hanya akun yang tidak berada di daftar `rejected` yang dihapus dari Vault lokal (jika `deleteLocalAfterPush=true`).
   * - Akun yang `rejected` (mis. `over your account limit`) tetap aman di Vault lokal untuk dicoba lagi nanti.
   */
  public static async pushNow(options?: {
    force?: boolean;
    trigger?: 'MANUAL' | 'SCHEDULER';
    performedById?: string | null;
  }): Promise<WsrbPushResult> {
    if (this.pushInFlight) {
      return this.pushInFlight;
    }

    const run = async (): Promise<WsrbPushResult> => {
      const stored = this.loadStoredConfig();
      const trigger = options?.trigger ?? 'MANUAL';
      const emptyResult = (error: string | null): WsrbPushResult => ({
        ok: !error,
        submittedCount: 0,
        addedCount: 0,
        duplicateCount: 0,
        rejectedCount: 0,
        waitingCount: 0,
        deletedLocalCount: 0,
        rejectedReasons: [],
        accountLimit: null,
        error,
        status: this.getStatus(),
      });

      if (!stored.enabled && !options?.force) {
        return emptyResult(null);
      }

      const apiKey = this.resolveApiKey(stored);
      if (!apiKey) {
        const err = 'API Key WSRB belum diisi.';
        this.saveStoredConfig({ ...this.loadStoredConfig(), lastPushError: err });
        return emptyResult(err);
      }
      if (!stored.folderId) {
        const err = 'Folder tujuan WSRB belum dipilih.';
        this.saveStoredConfig({ ...this.loadStoredConfig(), lastPushError: err });
        return emptyResult(err);
      }

      const limitClause =
        stored.maxAccountsPerRun > 0
          ? Math.min(WSRB_API_MAX_LINES, stored.maxAccountsPerRun)
          : WSRB_API_MAX_LINES;
      const orderSql = stored.order === 'newest' ? 'DESC' : 'ASC';

      const rows = db.raw
        .prepare(
          `SELECT id, roblox_username, credential_id, tags_json
           FROM accounts
           WHERE deleted_at IS NULL
             AND registration_status = 'REGISTERED'
             AND credential_id IS NOT NULL
             AND COALESCE(tags_json, '[]') NOT LIKE '%"wsrb-pushed"%'
           ORDER BY created_at ${orderSql}, rowid ${orderSql}
           LIMIT ?`
        )
        .all(limitClause) as Array<{
        id: string;
        roblox_username: string;
        credential_id: string | null;
        tags_json: string | null;
      }>;

      if (rows.length === 0) {
        if (stored.lastPushError) {
          this.saveStoredConfig({ ...this.loadStoredConfig(), lastPushError: null });
        }
        return emptyResult(null);
      }

      const prepared: Array<{
        accountId: string;
        username: string;
        tagsJson: string | null;
        line: string;
      }> = [];

      for (const r of rows) {
        if (!r.credential_id) continue;
        try {
          const sec = CredentialVault.retrieveSecretPayload(r.credential_id);
          const cookie = (sec.cookie || '').trim();
          if (!cookie || cookie.length < 20) continue;
          const line = formatWsrbAccountLine({
            username: r.roblox_username,
            password: sec.password,
            cookie,
            format: stored.lineFormat,
          });
          prepared.push({
            accountId: r.id,
            username: r.roblox_username,
            tagsJson: r.tags_json,
            line,
          });
        } catch {
          // lewati akun yang gagal didekripsi tanpa menghapusnya
        }
      }

      if (prepared.length === 0) {
        return emptyResult(
          'Tidak ada akun dengan cookie .ROBLOSECURITY valid di Vault untuk dikirim ke WSRB.'
        );
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      try {
        const res = await fetch(`${stored.apiBaseUrl}/folders/${stored.folderId}/accounts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            lines: prepared.map((p) => p.line),
            proxy_mode: stored.proxyMode,
            start: stored.startOnImport,
          }),
          signal: controller.signal,
        });

        const json = (await res.json().catch(() => null)) as {
          added?: Array<{ id?: number; label?: string }>;
          rejected?: Array<{ line?: number; reason?: string }>;
          duplicates?: Array<{ line?: number; kind?: string }>;
          waiting?: number;
          account_limit?: WsrbAccountLimitInfo;
          error?: { code?: string; message?: string };
        } | null;

        if (!res.ok) {
          let errMsg = json?.error?.message || `WSRB menolak kiriman (HTTP ${res.status})`;
          if (res.status === 401) {
            errMsg = 'API Key WSRB tidak valid atau sudah dicabut (HTTP 401).';
          } else if (res.status === 404) {
            errMsg = `Folder WSRB #${stored.folderId} tidak ditemukan (HTTP 404). Muat ulang & pilih folder tujuan.`;
          } else if (
            res.status === 409 &&
            (json?.error?.code === 'password_setup_required' ||
              /password/i.test(json?.error?.message || ''))
          ) {
            errMsg =
              'WSRB menolak format user:pass:cookie karena Account Key belum di-setup di WSRB (409 password_setup_required). Setup Account Key di WSRB atau ubah format ke user:cookie.';
          } else if (res.status === 429) {
            const retryAfter = res.headers.get('retry-after') || '60';
            errMsg = `Rate limit WSRB (HTTP 429). Coba lagi dalam ${retryAfter} detik.`;
          }
          this.saveStoredConfig({ ...this.loadStoredConfig(), lastPushError: errMsg });
          return emptyResult(errMsg);
        }

        const addedArr = Array.isArray(json?.added) ? json.added : [];
        const rejectedArr = Array.isArray(json?.rejected) ? json.rejected : [];
        const duplicatesArr = Array.isArray(json?.duplicates) ? json.duplicates : [];
        const waitingCount = Number(json?.waiting ?? 0) || 0;

        // Baris 1-based yang ditolak TIDAK BOLEH dihapus dari Vault lokal
        const rejectedLines = new Set<number>();
        const rejectedReasonSet = new Set<string>();
        for (const rj of rejectedArr) {
          if (Number.isInteger(rj.line) && (rj.line as number) >= 1) {
            rejectedLines.add(rj.line as number);
          }
          if (rj.reason) rejectedReasonSet.add(String(rj.reason));
        }

        const acceptedItems = prepared.filter((_, idx) => !rejectedLines.has(idx + 1));
        const now = new Date().toISOString();
        let deletedLocalCount = 0;

        if (acceptedItems.length > 0) {
          db.transaction(() => {
            if (stored.deleteLocalAfterPush) {
              const ids = acceptedItems.map((a) => a.accountId);
              const placeholders = ids.map(() => '?').join(',');
              const upd = db.raw
                .prepare(
                  `UPDATE accounts
                   SET deleted_at = ?, updated_at = ?
                   WHERE id IN (${placeholders}) AND deleted_at IS NULL`
                )
                .run(now, now, ...ids);
              deletedLocalCount = Number(upd.changes ?? ids.length);
            } else {
              const updStmt = db.raw.prepare(
                `UPDATE accounts SET tags_json = ?, updated_at = ? WHERE id = ?`
              );
              for (const item of acceptedItems) {
                let tags: string[] = [];
                try {
                  const parsed = JSON.parse(item.tagsJson || '[]');
                  if (Array.isArray(parsed)) tags = parsed.map(String);
                } catch {
                  tags = [];
                }
                if (!tags.includes('wsrb-pushed')) tags.push('wsrb-pushed');
                updStmt.run(JSON.stringify(tags), now, item.accountId);
              }
            }
          });
        }

        const rejectedReasons = Array.from(rejectedReasonSet);
        const latest = this.loadStoredConfig();
        this.saveStoredConfig({
          ...latest,
          lastPushAt: now,
          lastPushAdded: addedArr.length,
          lastPushDuplicates: duplicatesArr.length,
          lastPushRejected: rejectedArr.length,
          lastPushWaiting: waitingCount,
          lastPushDeleted: deletedLocalCount,
          totalPushedCount: latest.totalPushedCount + acceptedItems.length,
          lastPushError: null,
          lastRejectedReason: rejectedReasons.length > 0 ? rejectedReasons.join('; ') : null,
        });

        db.logActivity({
          userId: options?.performedById ?? null,
          action: trigger === 'SCHEDULER' ? 'WSRB_AUTO_PUSH' : 'WSRB_MANUAL_PUSH',
          entityType: 'WSRB_SYNC',
          entityId: String(stored.folderId),
          details: {
            folderId: stored.folderId,
            folderName: stored.folderName,
            submittedCount: prepared.length,
            addedCount: addedArr.length,
            duplicateCount: duplicatesArr.length,
            rejectedCount: rejectedArr.length,
            deletedLocalCount,
            waitingCount,
            rejectedReasons,
          },
        });

        return {
          ok: true,
          submittedCount: prepared.length,
          addedCount: addedArr.length,
          duplicateCount: duplicatesArr.length,
          rejectedCount: rejectedArr.length,
          waitingCount,
          deletedLocalCount,
          rejectedReasons,
          accountLimit: json?.account_limit ?? null,
          error: null,
          status: this.getStatus(),
        };
      } catch (err) {
        const errMsg = `Gagal mengirim ke WSRB: ${err instanceof Error ? err.message : String(err)}`;
        this.saveStoredConfig({ ...this.loadStoredConfig(), lastPushError: errMsg });
        return emptyResult(errMsg);
      } finally {
        clearTimeout(timer);
      }
    };

    this.pushInFlight = run().finally(() => {
      this.pushInFlight = null;
    });
    return this.pushInFlight;
  }

  public static startScheduler(): void {
    const stored = this.loadStoredConfig();
    if (stored.enabled && !this.nextRunAtMs) {
      this.nextRunAtMs = Date.now() + stored.intervalMinutes * 60_000;
    }
    if (this.schedulerTimer) return;

    this.schedulerTimer = setInterval(() => {
      const cfg = this.loadStoredConfig();
      if (!cfg.enabled || !cfg.folderId) {
        this.nextRunAtMs = null;
        return;
      }
      const now = Date.now();
      if (!this.nextRunAtMs) {
        this.nextRunAtMs = now + cfg.intervalMinutes * 60_000;
        return;
      }
      if (now >= this.nextRunAtMs && !this.pushInFlight) {
        this.nextRunAtMs = now + cfg.intervalMinutes * 60_000;
        void this.pushNow({ trigger: 'SCHEDULER' }).catch(() => {});
      }
    }, 15_000);
    if (typeof this.schedulerTimer.unref === 'function') {
      this.schedulerTimer.unref();
    }
  }

  public static stopScheduler(): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.nextRunAtMs = null;
  }
}
