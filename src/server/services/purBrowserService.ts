import type { Browser } from 'playwright';
import type { WindowRect } from './windowTiling.js';

export const DEFAULT_PUR_BROWSER_API_URL = 'http://127.0.0.1:50325';

export interface PurBrowserClientOptions {
  apiBaseUrl?: string;
  apiToken?: string;
  timeoutMs?: number;
}

export interface PurBrowserEnvelope<T = unknown> {
  success?: boolean;
  data?: T;
  message?: string;
  warnings?: string[];
}

export interface PurBrowserProfileSettings {
  group_id?: string;
  engine_version?: string;
  browser_version?: string;
  os_type?: 1 | 2 | 3 | 4 | 5;
  startup_urls?: string;
  webrtc_mode?: number;
  fixed_webrtc_public_ip?: string;
  geolocation_mode?: number;
  timezone_base_on_ip?: boolean;
  timezone?: string;
  is_language_base_on_ip?: boolean;
  fixed_language?: string;
  custom_user_agent?: string;
  canvas_mode?: number;
  webgl_image_mode?: number;
  audio_mode?: number;
  client_rect_mode?: number;
}

/**
 * Nilai default bawaan sesuai settingan Profile 1 (Software, Connections, & Hardware)
 * yang dipakai bila profil acuan `Profile 1` tidak ditemukan di PUR Browser.
 * (`engine_version` sengaja tidak dipaksa pada fallback agar tidak memicu `engine_not_installed` di VPS dengan versi core berbeda.)
 */
export const DEFAULT_PUR_PROFILE_SETTINGS: PurBrowserProfileSettings = {
  group_id: 'Default',
  os_type: 2, // macOS Intel (sesuai Profile 1)
  startup_urls: '',
  webrtc_mode: 1, // IP-based
  fixed_webrtc_public_ip: '',
  geolocation_mode: 3, // Disabled
  timezone_base_on_ip: true,
  fixed_language: 'en-US',
  canvas_mode: 1, // Noise
  webgl_image_mode: 1, // Noise
  audio_mode: 1, // Noise
  client_rect_mode: 1, // Noise
  custom_user_agent: '',
};

export interface PurBrowserProfileSummary {
  id: string;
  name: string;
  group: string | null;
  serialNumber: number | null;
}

export interface PurBrowserStatusInfo {
  reachable: boolean;
  running: boolean;
  apiBaseUrl: string;
  version: string | null;
  installedCores: string[];
  profileCount: number | null;
  profiles?: PurBrowserProfileSummary[];
  error: string | null;
}

export interface PurBrowserStartResult {
  profileId: string;
  remoteDebuggingPort: number | null;
  websocketDebuggingUrl: string | null;
  cdpEndpoint: string;
  driverPath: string | null;
}

export function normalizePurBrowserApiUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return DEFAULT_PUR_BROWSER_API_URL;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const u = new URL(withProto);
    // PUR Browser Local API secara resmi hanya mendengarkan loopback lokal (127.0.0.1 / localhost)
    if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost' && u.hostname !== '::1') {
      throw new Error('PUR Browser Local API URL harus mengarah ke 127.0.0.1 atau localhost.');
    }
    return `${u.protocol}//${u.host}`;
  } catch (err) {
    if (err instanceof Error && err.message.includes('localhost')) {
      throw err;
    }
    return DEFAULT_PUR_BROWSER_API_URL;
  }
}

async function purApiRequest<T>(
  method: 'GET' | 'POST',
  endpointPath: string,
  options: PurBrowserClientOptions & { body?: Record<string, unknown> } = {}
): Promise<PurBrowserEnvelope<T>> {
  const baseUrl = normalizePurBrowserApiUrl(options.apiBaseUrl);
  const url = `${baseUrl}${endpointPath}`;
  const timeoutMs = options.timeoutMs ?? 12_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const token = (options.apiToken || '').trim();
  if (token) {
    headers['X-API-Key'] = token;
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(url, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: PurBrowserEnvelope<T> | null = null;
    try {
      parsed = JSON.parse(text) as PurBrowserEnvelope<T>;
    } catch {
      parsed = null;
    }
    if (!parsed || typeof parsed !== 'object') {
      if (!res.ok) {
        throw new Error(`PUR Browser API HTTP ${res.status}: ${text.slice(0, 160)}`);
      }
      return { success: true };
    }
    // Sesuai kontrak PUR Browser Docs: selalu periksa `success` dalam JSON (bukan hanya status HTTP)
    if (parsed.success === false) {
      throw new Error(parsed.message || `PUR Browser API menolak permintaan (${endpointPath})`);
    }
    if (!res.ok && parsed.success !== true) {
      throw new Error(parsed.message || `PUR Browser API HTTP ${res.status} (${endpointPath})`);
    }
    return parsed;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Timeout menghubungi PUR Browser Local API (${baseUrl})`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeProfileItems(rawData: unknown): {
  total: number | null;
  profiles: PurBrowserProfileSummary[];
} {
  let rawArr: unknown[] = [];
  let total: number | null = null;
  if (Array.isArray(rawData)) {
    rawArr = rawData;
    total = rawData.length;
  } else if (rawData && typeof rawData === 'object') {
    const obj = rawData as {
      total?: unknown;
      count?: unknown;
      items?: unknown;
      list?: unknown;
      profiles?: unknown;
      data?: unknown;
    };
    if (typeof obj.total === 'number') total = obj.total;
    else if (typeof obj.count === 'number') total = obj.count;
    if (Array.isArray(obj.items)) rawArr = obj.items;
    else if (Array.isArray(obj.list)) rawArr = obj.list;
    else if (Array.isArray(obj.profiles)) rawArr = obj.profiles;
    else if (Array.isArray(obj.data)) rawArr = obj.data;
  }
  const profiles: PurBrowserProfileSummary[] = [];
  for (const item of rawArr) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = String(rec.id ?? rec.profile_id ?? '').trim();
    if (!id) continue;
    const name = String(rec.name ?? rec.profile_name ?? id).trim();
    const rawGroup = rec.group_id ?? rec.group_name ?? rec.group;
    const group =
      typeof rawGroup === 'string' && rawGroup.trim() && rawGroup.trim().toLowerCase() !== 'all'
        ? rawGroup.trim()
        : null;
    const rawSerial = Number(rec.serial_number ?? rec.serial ?? rec.index ?? rec.no ?? NaN);
    const serialNumber = Number.isInteger(rawSerial) && rawSerial > 0 ? rawSerial : null;
    profiles.push({ id, name, group, serialNumber });
  }
  if (total === null) total = profiles.length;
  return { total, profiles };
}

export async function listPurBrowserProfiles(
  options: PurBrowserClientOptions & { page?: number; pageSize?: number; groupId?: string } = {}
): Promise<{ total: number; profiles: PurBrowserProfileSummary[] }> {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const pageSize = Math.max(1, Math.min(200, Math.floor(options.pageSize ?? 100)));
  const groupQuery =
    options.groupId && options.groupId.trim()
      ? `&group_id=${encodeURIComponent(options.groupId.trim())}`
      : '';
  const res = await purApiRequest<unknown>(
    'GET',
    `/api/v1/profiles?page=${page}&page_size=${pageSize}${groupQuery}`,
    { ...options, timeoutMs: options.timeoutMs ?? 6000 }
  );
  const parsed = normalizeProfileItems(res.data);
  return {
    total: parsed.total ?? parsed.profiles.length,
    profiles: parsed.profiles,
  };
}

/**
 * Mencari profil PUR Browser yang sudah ada berdasarkan ID persis, nama persis
 * (mis. `Profile 10` atau `10`), atau nomor urut/serial (`10` -> `Profile 10` / `#10` / `serialNumber: 10`).
 */
export async function resolvePurBrowserProfileByQuery(
  params: PurBrowserClientOptions & { query: string }
): Promise<{
  match: PurBrowserProfileSummary | null;
  availableSample: PurBrowserProfileSummary[];
}> {
  const q = params.query.trim();
  if (!q) return { match: null, availableSample: [] };
  const qLower = q.toLowerCase();
  const isPureNumber = /^\d+$/.test(q);
  const qNum = isPureNumber ? Number(q) : null;

  const allProfiles: PurBrowserProfileSummary[] = [];
  for (let page = 1; page <= 5; page++) {
    const res = await listPurBrowserProfiles({
      apiBaseUrl: params.apiBaseUrl,
      apiToken: params.apiToken,
      timeoutMs: params.timeoutMs,
      page,
      pageSize: 100,
    });
    if (res.profiles.length === 0) break;
    allProfiles.push(...res.profiles);
    if (allProfiles.length >= res.total || res.profiles.length < 100) break;
  }

  // 1) Cocok persis ID
  const byId = allProfiles.find((p) => p.id.toLowerCase() === qLower);
  if (byId) return { match: byId, availableSample: allProfiles.slice(0, 10) };

  // 2) Cocok persis nama
  const byName = allProfiles.find((p) => p.name.toLowerCase() === qLower);
  if (byName) return { match: byName, availableSample: allProfiles.slice(0, 10) };

  // 3) Alias angka: "10" cocok dengan "Profile 10", "profile_10", "profile-10", "#10", "Browser 10", atau serialNumber === 10
  if (qNum !== null) {
    const numAliasRegex = new RegExp(`^(?:(?:profile|profil|browser|p)[\\s_#-]*|#)?0*${qNum}$`, 'i');
    const byAlias = allProfiles.find((p) => numAliasRegex.test(p.name.trim()));
    if (byAlias) return { match: byAlias, availableSample: allProfiles.slice(0, 10) };

    const bySerial = allProfiles.find((p) => p.serialNumber === qNum);
    if (bySerial) return { match: bySerial, availableSample: allProfiles.slice(0, 10) };
  }

  // 4) Fallback: cek langsung GET /api/v1/profiles/{id} jika user menempel ID langsung
  try {
    const direct = await purApiRequest<Record<string, unknown>>(
      'GET',
      `/api/v1/profiles/${encodeURIComponent(q)}`,
      { apiBaseUrl: params.apiBaseUrl, apiToken: params.apiToken, timeoutMs: 4000 }
    );
    const directId = String(direct.data?.id ?? direct.data?.profile_id ?? '').trim();
    if (directId) {
      return {
        match: {
          id: directId,
          name: String(direct.data?.name ?? direct.data?.profile_name ?? directId).trim(),
          group:
            typeof direct.data?.group_id === 'string' && direct.data.group_id.trim()
              ? direct.data.group_id.trim()
              : null,
          serialNumber: null,
        },
        availableSample: allProfiles.slice(0, 10),
      };
    }
  } catch {
    // not found by direct id
  }

  return { match: null, availableSample: allProfiles.slice(0, 10) };
}

export async function getPurBrowserProfileDetail(
  params: PurBrowserClientOptions & { profileId: string }
): Promise<Record<string, unknown> | null> {
  const encId = encodeURIComponent(params.profileId);
  const res = await purApiRequest<Record<string, unknown>>('GET', `/api/v1/profiles/${encId}`, {
    ...params,
    timeoutMs: params.timeoutMs ?? 6000,
  });
  return res.data && typeof res.data === 'object' ? res.data : null;
}

/**
 * Mengekstrak hanya field tulis resmi (sesuai dokumentasi PUR Browser Local API v1)
 * dari respons `GET /api/v1/profiles/{id}` agar aman dikirim ke `POST /api/v1/profiles/create`.
 * Tidak menyalin `id`, `name`, `raw_proxy`, `seed`, `effective`, metadata read-only, maupun field sensitif lain.
 */
export function extractWritablePurProfileSettings(
  detail: Record<string, unknown>
): PurBrowserProfileSettings {
  const fp =
    detail.fingerprint && typeof detail.fingerprint === 'object'
      ? (detail.fingerprint as Record<string, unknown>)
      : {};
  const browser =
    detail.browser && typeof detail.browser === 'object'
      ? (detail.browser as Record<string, unknown>)
      : {};
  const out: PurBrowserProfileSettings = {};

  if (typeof detail.group_id === 'string' && detail.group_id.trim()) {
    out.group_id = detail.group_id.trim();
  }
  if (typeof detail.engine_version === 'string' && detail.engine_version.trim()) {
    out.engine_version = detail.engine_version.trim();
  }
  const browserVer =
    typeof detail.browser_version === 'string'
      ? detail.browser_version.trim()
      : typeof browser.version === 'string'
        ? browser.version.trim()
        : '';
  if (browserVer) {
    out.browser_version = browserVer;
  }
  const rawOs = Number(fp.os_type ?? detail.os_type ?? NaN);
  if (rawOs === 1 || rawOs === 2 || rawOs === 3 || rawOs === 4 || rawOs === 5) {
    out.os_type = rawOs;
  }
  if (typeof detail.startup_urls === 'string') {
    out.startup_urls = detail.startup_urls;
  }

  for (const numKey of [
    'webrtc_mode',
    'geolocation_mode',
    'canvas_mode',
    'webgl_image_mode',
    'audio_mode',
    'client_rect_mode',
  ] as const) {
    const val = Number(fp[numKey] ?? detail[numKey] ?? NaN);
    if (Number.isInteger(val) && val > 0) {
      out[numKey] = val;
    }
  }

  const fixedWebrtcIp = fp.fixed_webrtc_public_ip ?? detail.fixed_webrtc_public_ip;
  if (typeof fixedWebrtcIp === 'string') {
    out.fixed_webrtc_public_ip = fixedWebrtcIp;
  }

  const tzBaseOnIp = fp.timezone_base_on_ip ?? detail.timezone_base_on_ip;
  if (typeof tzBaseOnIp === 'boolean') {
    out.timezone_base_on_ip = tzBaseOnIp;
  }
  const tz = fp.timezone ?? detail.timezone;
  if (
    typeof tz === 'string' &&
    tz.trim() &&
    out.timezone_base_on_ip === false &&
    !/^auto\b/i.test(tz.trim())
  ) {
    out.timezone = tz.trim();
  }

  const langBaseOnIp = fp.is_language_base_on_ip ?? detail.is_language_base_on_ip;
  if (typeof langBaseOnIp === 'boolean') {
    out.is_language_base_on_ip = langBaseOnIp;
  }
  const fixedLang = fp.fixed_language ?? detail.fixed_language;
  if (typeof fixedLang === 'string' && fixedLang.trim()) {
    out.fixed_language = fixedLang.trim();
  }

  const customUa = fp.custom_user_agent ?? detail.custom_user_agent;
  if (typeof customUa === 'string') {
    out.custom_user_agent = customUa;
  }

  return out;
}

/**
 * Membaca settingan dari profil acuan (default: `Profile 1`) via Local API.
 * Jika tidak ditemukan atau gagal dibaca, otomatis jatuh kembali ke `DEFAULT_PUR_PROFILE_SETTINGS`.
 */
export async function loadPurBrowserTemplateSettings(
  params: PurBrowserClientOptions & { templateQuery?: string } = {}
): Promise<{
  settings: PurBrowserProfileSettings;
  sourceProfileName: string | null;
}> {
  const query = (params.templateQuery || 'Profile 1').trim();
  try {
    const resolved = await resolvePurBrowserProfileByQuery({
      apiBaseUrl: params.apiBaseUrl,
      apiToken: params.apiToken,
      timeoutMs: params.timeoutMs ?? 5000,
      query,
    });
    if (resolved.match) {
      const detail = await getPurBrowserProfileDetail({
        apiBaseUrl: params.apiBaseUrl,
        apiToken: params.apiToken,
        timeoutMs: params.timeoutMs ?? 5000,
        profileId: resolved.match.id,
      });
      if (detail) {
        const extracted = extractWritablePurProfileSettings(detail);
        return {
          settings: { ...DEFAULT_PUR_PROFILE_SETTINGS, ...extracted },
          sourceProfileName: resolved.match.name,
        };
      }
    }
  } catch {
    // fallback ke DEFAULT_PUR_PROFILE_SETTINGS
  }
  return {
    settings: { ...DEFAULT_PUR_PROFILE_SETTINGS },
    sourceProfileName: null,
  };
}

export async function updatePurBrowserProfile(
  params: PurBrowserClientOptions & {
    profileId: string;
    rawProxy?: string;
    note?: string;
  }
): Promise<void> {
  const body: Record<string, unknown> = {};
  if (params.rawProxy !== undefined) body.raw_proxy = params.rawProxy;
  if (params.note !== undefined) body.note = params.note;
  if (Object.keys(body).length === 0) return;
  const encId = encodeURIComponent(params.profileId);
  await purApiRequest('POST', `/api/v1/profiles/update/${encId}`, {
    ...params,
    body,
    timeoutMs: params.timeoutMs ?? 12_000,
  });
}

export async function checkPurBrowserStatus(
  options: PurBrowserClientOptions = {}
): Promise<PurBrowserStatusInfo> {
  const apiBaseUrl = normalizePurBrowserApiUrl(options.apiBaseUrl);
  try {
    const statusRes = await purApiRequest<{ version?: string; running?: boolean }>(
      'GET',
      '/api/v1/status',
      { ...options, apiBaseUrl, timeoutMs: options.timeoutMs ?? 3500 }
    );
    const version = statusRes.data?.version ?? null;
    const running = Boolean(statusRes.data?.running ?? true);

    let installedCores: string[] = [];
    try {
      const verRes = await purApiRequest<{
        chromium?: string[];
        available?: Array<{ installed?: boolean; product_version?: string; core?: string }>;
      }>('GET', '/api/v1/browsers/versions', { ...options, apiBaseUrl, timeoutMs: 3500 });
      if (Array.isArray(verRes.data?.chromium)) {
        installedCores = verRes.data.chromium.filter((v): v is string => typeof v === 'string');
      }
    } catch {
      // non-fatal (mis. token dibutuhkan untuk endpoint selain /status)
    }

    let profileCount: number | null = null;
    let profiles: PurBrowserProfileSummary[] = [];
    try {
      const listed = await listPurBrowserProfiles({
        ...options,
        apiBaseUrl,
        page: 1,
        pageSize: 100,
        timeoutMs: 3500,
      });
      profileCount = listed.total;
      profiles = listed.profiles;
    } catch {
      // non-fatal
    }

    return {
      reachable: true,
      running,
      apiBaseUrl,
      version,
      installedCores,
      profileCount,
      profiles,
      error: null,
    };
  } catch (err) {
    return {
      reachable: false,
      running: false,
      apiBaseUrl,
      version: null,
      installedCores: [],
      profileCount: null,
      profiles: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function createPurBrowserProfile(
  params: PurBrowserClientOptions & {
    name: string;
    rawProxy?: string;
    osType?: 1 | 2 | 3 | 4 | 5;
    note?: string;
    tags?: string[];
    groupId?: string;
    startupUrls?: string;
    templateSettings?: PurBrowserProfileSettings;
  }
): Promise<{ id: string; name: string; engineWarning?: string }> {
  const tpl = params.templateSettings ?? {};
  const body: Record<string, unknown> = {
    ...tpl,
    name: params.name,
    os_type: params.osType ?? tpl.os_type ?? DEFAULT_PUR_PROFILE_SETTINGS.os_type ?? 2,
  };
  if (params.rawProxy !== undefined) {
    body.raw_proxy = params.rawProxy;
  }
  if (params.note) body.note = params.note;
  if (params.tags && params.tags.length > 0) body.tags = params.tags;
  if (params.groupId) body.group_id = params.groupId;
  if (params.startupUrls !== undefined) body.startup_urls = params.startupUrls;

  const res = await purApiRequest<{
    id?: string;
    profile_id?: string;
    name?: string;
    engine_warning?: string;
  }>('POST', '/api/v1/profiles/create', {
    ...params,
    body,
    timeoutMs: params.timeoutMs ?? 15_000,
  });

  const id = String(res.data?.id || res.data?.profile_id || '').trim();
  if (!id) {
    throw new Error('PUR Browser tidak mengembalikan ID profil dari /api/v1/profiles/create.');
  }
  if (res.data?.engine_warning === 'not_installed') {
    throw new Error(
      'Core browser PUR Browser belum terpasang (engine_not_installed). Buka PUR Browser → Updates → Browsers lalu install core Chromium terlebih dahulu.'
    );
  }
  return {
    id,
    name: String(res.data?.name || params.name),
    engineWarning: res.data?.engine_warning,
  };
}

export async function startPurBrowserProfile(
  params: PurBrowserClientOptions & {
    profileId: string;
    remoteDebuggingPort?: number;
  }
): Promise<PurBrowserStartResult> {
  const encId = encodeURIComponent(params.profileId);
  const query =
    params.remoteDebuggingPort && params.remoteDebuggingPort > 0
      ? `?remote_debugging_port=${params.remoteDebuggingPort}`
      : '';
  const res = await purApiRequest<{
    profile_id?: string;
    driver_path?: string | null;
    remote_debugging_port?: number | string;
    websocket_debugging_url?: string;
    ws?: string;
  }>('GET', `/api/v1/profiles/start/${encId}${query}`, {
    ...params,
    timeoutMs: params.timeoutMs ?? 30_000,
  });

  const rawPort = Number(res.data?.remote_debugging_port || 0);
  const remoteDebuggingPort = Number.isInteger(rawPort) && rawPort > 0 ? rawPort : null;
  const wsUrl = (res.data?.websocket_debugging_url || res.data?.ws || '').trim() || null;
  const cdpEndpoint = wsUrl || (remoteDebuggingPort ? `http://127.0.0.1:${remoteDebuggingPort}` : '');
  if (!cdpEndpoint) {
    throw new Error(
      `PUR Browser membuka profil ${params.profileId}, tetapi tidak mengembalikan websocket_debugging_url maupun remote_debugging_port.`
    );
  }

  return {
    profileId: String(res.data?.profile_id || params.profileId),
    remoteDebuggingPort,
    websocketDebuggingUrl: wsUrl,
    cdpEndpoint,
    driverPath: res.data?.driver_path ?? null,
  };
}

export async function stopPurBrowserProfile(
  params: PurBrowserClientOptions & { profileId: string }
): Promise<void> {
  const encId = encodeURIComponent(params.profileId);
  await purApiRequest('GET', `/api/v1/profiles/stop/${encId}`, {
    ...params,
    timeoutMs: params.timeoutMs ?? 10_000,
  });
}

export async function deletePurBrowserProfile(
  params: PurBrowserClientOptions & { profileId: string; mode?: 'soft' | 'hard' }
): Promise<void> {
  const encId = encodeURIComponent(params.profileId);
  const mode = params.mode ?? 'hard';
  await purApiRequest('GET', `/api/v1/profiles/delete/${encId}?mode=${mode}`, {
    ...params,
    timeoutMs: params.timeoutMs ?? 12_000,
  });
}

/**
 * Mengatur posisi & ukuran jendela PUR Browser ke koordinat `tileRect` lewat CDP `Browser.setWindowBounds`.
 */
export async function applyPurBrowserWindowTileRect(
  browser: Browser,
  tileRect: WindowRect | null | undefined
): Promise<void> {
  if (!tileRect) return;
  try {
    const context = browser.contexts()[0];
    const page = context?.pages()[0];
    if (!context || !page) return;
    const cdp = await context.newCDPSession(page);
    try {
      const targetInfo = (await cdp.send('Target.getTargetInfo')) as {
        targetInfo?: { targetId?: string };
      };
      const targetId = targetInfo?.targetInfo?.targetId;
      if (!targetId) return;
      const winInfo = (await cdp.send('Browser.getWindowForTarget', { targetId })) as {
        windowId?: number;
      };
      if (typeof winInfo?.windowId !== 'number') return;
      await cdp.send('Browser.setWindowBounds', {
        windowId: winInfo.windowId,
        bounds: {
          windowState: 'normal',
          left: Math.max(0, Math.round(tileRect.x)),
          top: Math.max(0, Math.round(tileRect.y)),
          width: Math.max(420, Math.round(tileRect.width)),
          height: Math.max(360, Math.round(tileRect.height)),
        },
      });
    } finally {
      await cdp.detach().catch(() => {});
    }
  } catch {
    // non-fatal tiling failure
  }
}
