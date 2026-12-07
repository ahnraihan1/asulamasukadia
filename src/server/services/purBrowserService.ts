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

export interface PurBrowserStatusInfo {
  reachable: boolean;
  running: boolean;
  apiBaseUrl: string;
  version: string | null;
  installedCores: string[];
  profileCount: number | null;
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
    try {
      const profRes = await purApiRequest<{ total?: number; items?: unknown[]; list?: unknown[] }>(
        'GET',
        '/api/v1/profiles?page=1&page_size=1',
        { ...options, apiBaseUrl, timeoutMs: 3500 }
      );
      if (typeof profRes.data?.total === 'number') {
        profileCount = profRes.data.total;
      } else if (Array.isArray(profRes.data?.items)) {
        profileCount = profRes.data.items.length;
      } else if (Array.isArray(profRes.data?.list)) {
        profileCount = profRes.data.list.length;
      }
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
  }
): Promise<{ id: string; name: string; engineWarning?: string }> {
  const body: Record<string, unknown> = {
    name: params.name,
    os_type: params.osType ?? 1, // 1 = Windows
  };
  if (params.rawProxy !== undefined) {
    body.raw_proxy = params.rawProxy;
  }
  if (params.note) body.note = params.note;
  if (params.tags && params.tags.length > 0) body.tags = params.tags;
  if (params.groupId) body.group_id = params.groupId;
  if (params.startupUrls) body.startup_urls = params.startupUrls;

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
