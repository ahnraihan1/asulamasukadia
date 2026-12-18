import crypto from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';

export type ProxyStaticBypassMode = 'OFF' | 'AUTO' | 'MANUAL' | 'DATA_SAVER';

export interface ProxyBridgeOptions {
  dataSaver?: boolean;
  blockHeavyMedia?: boolean;
  staticBypassMode?: ProxyStaticBypassMode;
  staticBypassRules?: string;
  onChinaRedirect?: (host: string) => void;
}

export interface BridgeUpstreamConfig extends ProxyBridgeOptions {
  server: string;
  username?: string;
  password?: string;
}

export interface ProxyBridgeStats {
  bytesTransferred: number;
  upstreamPayloadBytes: number;
  proxiedRequests: number;
  blockedRequests: number;
  topHosts?: Array<{ host: string; bytes: number }>;
}

export const DATA_SAVER_BLOCKED_EXACT = new Set<string>([
  // Google Safe Browsing & background browser services (sering memakan 15-20 MB/sesi)
  'safebrowsing.googleapis.com',
  'safebrowsing-cache.google.com',
  'update.googleapis.com',
  'optimizationguide-pa.googleapis.com',
  'clientservices.googleapis.com',
  'content-autofill.googleapis.com',
  // Mozilla telemetry, New Tab Merino/Pocket, remote settings, OHTTP, push, captive portal
  'incoming.telemetry.mozilla.org',
  'telemetry.mozilla.org',
  'firefox-portal-detection.com',
  'detectportal.firefox.com',
  'merino.services.mozilla.com',
  'mozilla-ohttp.fastly-edge.com',
  'ads.mozilla.org',
  'ads-img.mozilla.org',
  'push.services.mozilla.com',
  'mozilla.cloudflare-dns.com',
  'ciscobinary.openh264.org',
  'redirector.gvt1.com',
  'edgedl.me.gvt1.com',
  'dl.google.com',
  'firefox.settings.services.mozilla.com',
  'firefox-settings-attachments.cdn.mozilla.net',
  'content-signature-2.cdn.mozilla.net',
  'snippets.cdn.mozilla.net',
  'aus4.mozilla.org',
  'aus5.mozilla.org',
  'archive.mozilla.org',
  'download.mozilla.org',
  'ftp.mozilla.org',
  'normandy.cdn.mozilla.net',
  'versioncheck.addons.mozilla.org',
  'addons.mozilla.org',
  'services.addons.mozilla.org',
  'codepush.appcenter.ms',
  'self.events.data.microsoft.com',
  'shavar.services.mozilla.com',
  'tracking-protection.cdn.mozilla.net',
  'spocs.getpocket.com',
  'getpocket.cdn.mozilla.net',
  'tiles.services.mozilla.com',
  'contile.services.mozilla.com',
  'top-sites.mozilla.com',
  'classify-client.services.mozilla.com',
  'location.services.mozilla.com',
  // Analytics & crash reporting pihak ketiga (tidak diperlukan untuk signup Roblox / CAPTCHA)
  'www.googletagmanager.com',
  'googletagmanager.com',
  'ssl.google-analytics.com',
  'www.google-analytics.com',
  'analytics.google.com',
  'static.cloudflareinsights.com',
  'clients2.google.com',
  'clients2.googleusercontent.com',
  'passwordsleakcheck-pa.googleapis.com',
  'chromewebstore.googleapis.com',
  // Roblox telemetry, metrics, locale dictionary & feed /home (tidak diperlukan untuk CreateAccount / CAPTCHA)
  'metrics.roblox.com',
  'ecsv2.roblox.com',
  'ecs.roblox.com',
  'locale.roblox.com',
  'lms.roblox.com',
  'tracing.roblox.com',
  'thumbnails.roblox.com',
  'games.roblox.com',
  'friends.roblox.com',
  'presence.roblox.com',
  'chat.roblox.com',
  'avatar.roblox.com',
  'badges.roblox.com',
  'economy.roblox.com',
  'inventory.roblox.com',
  'notifications.roblox.com',
  'realtime.roblox.com',
  'realtime-signalr.roblox.com',
  'voice.roblox.com',
  'assetdelivery.roblox.com',
  'catalog.roblox.com',
  'groups.roblox.com',
  'develop.roblox.com',
  'publish.roblox.com',
  'billing.roblox.com',
  'contacts.roblox.com',
  'followings.roblox.com',
  'trades.roblox.com',
  'privatemessages.roblox.com',
  'usermoderation.roblox.com',
  'contentdelivery.roblox.com',
  'gold.roblox.com',
  'silver.roblox.com',
  'sentry-relay.rbxinfra.com',
  'fts.rbxcdn.com',
  'cs.ns1p.net',
  'sc0.rbxcdn.com',
  'sc0ak.rbxcdn.com',
  'sc0aws.rbxcdn.com',
  'sc0gcp.rbxcdn.com',
  'premiumfeatures.roblox.com',
  'client-telemetry.roblox.com',
  'telemetry.roblox.com',
  'chats.roblox.com',
  // Google Chrome background services (Sync, Account, Web Store, SafeBrowsing, Autofill, Crashpad)
  'www.google.com',
  'google.com',
  'accounts.google.com',
  'ogs.google.com',
  'play.google.com',
  'apis.google.com',
  'mtalk.google.com',
  'android.clients.google.com',
  'clients.google.com',
  'crash2.googleapis.com',
  'chromefeedcontentsuggestions-pa.googleapis.com',
  'chromesyncpasswords-pa.googleapis.com',
  'people-pa.googleapis.com',
  'firebaselogging-pa.googleapis.com',
  'waa-pa.googleapis.com',
  'remoting-pa.googleapis.com',
  'safebrowsing.google.com',
  'sb-ssl.google.com',
  'ssl.gstatic.com',
  'www.gstatic.com',
  'lh3.googleusercontent.com',
  'chromewebstore.google.com',
  // OCSP / CRL / AIA PKI check hosts (hemat handshake TLS ekstra tanpa menyentuh JS/CAPTCHA)
  'ocsp.digicert.com',
  'ocsp2.digicert.com',
  'crl3.digicert.com',
  'crl4.digicert.com',
  'cacerts.digicert.com',
  'status.digicert.com',
  'ocsp.pki.goog',
  'crl.pki.goog',
  'c.pki.goog',
  'o.pki.goog',
  'i.pki.goog',
  'ocsp.sectigo.com',
  'crl.sectigo.com',
  'crt.sectigo.com',
  'ocsp.usertrust.com',
  'crl.usertrust.com',
  'ocsp.godaddy.com',
  'crl.godaddy.com',
  'ocsp.entrust.net',
  'crl.entrust.net',
  'isrg.trustid.ocsp.identrust.com',
  'apps.identrust.com',
  // Browser background / updater / SmartScreen / GVT beacons
  'componentupdater.googleapis.com',
  'autofill.googleapis.com',
  'translate.googleapis.com',
  'translate-pa.googleapis.com',
  'clients1.google.com',
  'clients3.google.com',
  'clients4.google.com',
  'clients5.google.com',
  'clients6.google.com',
  'beacons.gcp.gvt2.com',
  'beacons.gvt2.com',
  'beacons2.gvt2.com',
  'beacons3.gvt2.com',
  'beacons4.gvt2.com',
  'beacons5.gvt2.com',
  'msedge.api.cdp.microsoft.com',
  'config.edge.skype.com',
  'edge.microsoft.com',
  'nav.smartscreen.microsoft.com',
  'smartscreen-prod.microsoft.com',
  'edgeassetservice.azureedge.net',
  'settings-win.data.microsoft.com',
  'edge-enterprise.activity.windows.com',
  'activity.windows.com',
  'img-s-msn-com.akamaized.net',
  'copilot.microsoft.com',
  'www.microsoft.com',
  'go.microsoft.com',
  'c.microsoft.com',
  'data.microsoft.com',
  'substrate.office.com',
  'ecs.office.com',
  'nexusrules.officeapps.live.com',
  'config.teams.microsoft.com',
  'blocklist.addons.mozilla.org',
  'install.mozilla.org',
  // Roblox non-signup telemetry / ads / gamejoin
  'ephemeralcounters.api.roblox.com',
  'ads.roblox.com',
  'adconfiguration.roblox.com',
  'search.roblox.com',
  'gamejoin.roblox.com',
  'assetgame.roblox.com',
  'thumbnailsresizer.roblox.com',
  'points.roblox.com',
  'engagementpayouts.roblox.com',
  'itemconfiguration.roblox.com',
  'rbxtrk.com',
  'www.rbxtrk.com',
]);

export const DATA_SAVER_BLOCKED_SUFFIXES = [
  '.merino.prod.webservices.mozgcp.net',
  '.ohttp-gateway.prod.webservices.mozgcp.net',
  '.ingest.sentry.io',
  '.ingest.us.sentry.io',
  '.o.lencr.org',
  '.c.lencr.org',
  '.i.lencr.org',
  '.nel.cloudflare.com',
  '.browser-intake-datadoghq.com',
  '.gvt1.com',
  '.gvt2.com',
  '.withgoogle.com',
  '.googleusercontent.com',
  '.amazontrust.com',
  '.events.data.microsoft.com',
  '.delivery.mp.microsoft.com',
  '.smartscreen.microsoft.com',
  '.edge.skype.com',
  '.msn.com',
  '.bing.com',
  '.microsoftonline.com',
  '.live.com',
];

// Catatan keamanan CAPTCHA: JANGAN memblokir fonts.gstatic.com, fonts.googleapis.com, atau images.rbxcdn.com
// karena perubahan metrik font/Canvas dan gagal muat UI CreateAccount dapat memicu "Please try again" di Arkose.
// Ketiganya tetap hemat karena otomatis tersimpan di disk cache Firefox (cache2/).
export const HEAVY_MEDIA_BLOCKED_EXACT = new Set<string>([
  'tr.rbxcdn.com',
]);

export const TRANSPARENT_1X1_GIF_DATA_URL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

export const TRANSPARENT_1X1_GIF_BUFFER = Buffer.from(
  'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  'base64'
);

/**
 * Memeriksa apakah sebuah URL media/gambar berasal dari CDN gambar dekoratif Roblox
 * (kolase background CreateAccount, badge App Store, thumbnail game/avatar di `images.rbxcdn.com`,
 * `tr.rbxcdn.com`, `t0..t9.rbxcdn.com`) agar bisa diganti lokal 0-byte (GIF transparan 1x1)
 * tanpa menyentuh font, JS, CSS, atau domain CAPTCHA (`arkoselabs`, `funcaptcha`, `px-*`).
 */
export function isDecorativeRobloxMediaUrl(urlStr: string, resourceType?: string): boolean {
  if (resourceType && resourceType !== 'image' && resourceType !== 'media') {
    return false;
  }
  try {
    const h = new URL(urlStr).hostname.trim().toLowerCase();
    if (
      h === 'images.rbxcdn.com' ||
      h === 'static.rbxcdn.com' ||
      h === 'tr.rbxcdn.com' ||
      /^t\d+\.rbxcdn\.com$/i.test(h)
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function isRobloxChinaHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  return h === 'roblox.cn' || h.endsWith('.roblox.cn');
}

export const DEFAULT_MANUAL_STATIC_BYPASS_RULES = '.png;.jpg;.webp;.mp4';

export const VERIFICATION_EXCLUDED_DOMAINS = [
  'arkoselabs.com',
  'arkoselabs.cn',
  'arkose.com',
  'funcaptcha.com',
  'funcaptcha.co',
  'px-cdn.net',
  'px-cloud.net',
  'px-client.net',
  'pxchk.net',
  'perimeterx.net',
  'humansecurity.com',
  'hsprotect.net',
  'hcaptcha.com',
  'recaptcha.net',
  'gstatic.com',
] as const;

export const SAFE_AUTO_STATIC_BYPASS_HOSTS = [
  'js.rbxcdn.com',
  'css.rbxcdn.com',
  'cdn.foundation.roblox.com',
  'images.rbxcdn.com',
  'static.rbxcdn.com',
  'tr.rbxcdn.com',
  't0.rbxcdn.com',
  't1.rbxcdn.com',
  't2.rbxcdn.com',
  't3.rbxcdn.com',
  't4.rbxcdn.com',
  't5.rbxcdn.com',
  't6.rbxcdn.com',
  't7.rbxcdn.com',
  't8.rbxcdn.com',
  't9.rbxcdn.com',
] as const;

const SAFE_AUTO_STATIC_BYPASS_HOSTS_SET = new Set<string>(SAFE_AUTO_STATIC_BYPASS_HOSTS);

export const MEDIA_FILE_EXTENSIONS = [
  '.mp4',
  '.webm',
  '.m3u8',
  '.m4s',
  '.m4v',
  '.ts',
  '.mov',
  '.avi',
  '.mkv',
  '.flv',
  '.mp3',
  '.ogg',
  '.oga',
  '.wav',
  '.m4a',
  '.aac',
  '.flac',
  '.opus',
] as const;

export function normalizeProxyStaticBypassMode(raw?: unknown): ProxyStaticBypassMode {
  if (raw === 'AUTO' || raw === 'MANUAL' || raw === 'DATA_SAVER' || raw === 'OFF') {
    return raw;
  }
  return 'OFF';
}

export function isVerificationExcludedHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!h) return false;
  for (const dom of VERIFICATION_EXCLUDED_DOMAINS) {
    if (h === dom || h.endsWith(`.${dom}`)) return true;
  }
  return false;
}

export function isProtectedCoreRobloxHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!h || h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
  if (h === 'cdn.foundation.roblox.com') return false;
  if (
    h === 'roblox.com' ||
    h.endsWith('.roblox.com') ||
    h === 'roblox.cn' ||
    h.endsWith('.roblox.cn') ||
    h === 'roblox.qq.com' ||
    h.endsWith('.roblox.qq.com')
  ) {
    return true;
  }
  return isVerificationExcludedHost(h);
}

export function isSafeAutoStaticHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/\.+$/, '');
  return Boolean(h) && SAFE_AUTO_STATIC_BYPASS_HOSTS_SET.has(h);
}

export function parseStaticBypassRules(raw?: string): { extensions: string[]; hosts: string[] } {
  const extensions: string[] = [];
  const hosts: string[] = [];
  if (!raw || typeof raw !== 'string') {
    return { extensions, hosts };
  }
  const seenExt = new Set<string>();
  const seenHost = new Set<string>();
  const tokens = raw
    .split(/[;,\s]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  for (const rawTok of tokens) {
    if (/^\*\.[a-z0-9]{1,10}$/.test(rawTok)) {
      const ext = rawTok.slice(1);
      if (!seenExt.has(ext) && extensions.length < 32) {
        seenExt.add(ext);
        extensions.push(ext);
      }
      continue;
    }
    if (rawTok.startsWith('*.')) {
      const base = rawTok.slice(2).split('/')[0]?.split(':')[0]?.replace(/\.+$/, '') || '';
      if (base.includes('.') && /^[a-z0-9.-]+$/.test(base)) {
        const pat = `*.${base}`;
        if (!seenHost.has(pat) && hosts.length < 64) {
          seenHost.add(pat);
          hosts.push(pat);
        }
      }
      continue;
    }
    if (/^\.[a-z0-9]{1,10}$/.test(rawTok)) {
      if (!seenExt.has(rawTok) && extensions.length < 32) {
        seenExt.add(rawTok);
        extensions.push(rawTok);
      }
      continue;
    }
    if (/^[a-z0-9]{1,8}$/.test(rawTok)) {
      const ext = `.${rawTok}`;
      if (!seenExt.has(ext) && extensions.length < 32) {
        seenExt.add(ext);
        extensions.push(ext);
      }
      continue;
    }
    let hostCandidate = rawTok;
    if (/^https?:\/\//i.test(hostCandidate)) {
      try {
        hostCandidate = new URL(hostCandidate).hostname.toLowerCase();
      } catch {
        continue;
      }
    } else {
      hostCandidate = hostCandidate.split('/')[0]?.split(':')[0]?.replace(/^\.+|\.+$/g, '') || '';
    }
    if (hostCandidate.includes('.') && /^[a-z0-9.-]+$/.test(hostCandidate)) {
      if (!seenHost.has(hostCandidate) && hosts.length < 64) {
        seenHost.add(hostCandidate);
        hosts.push(hostCandidate);
      }
    }
  }

  return { extensions, hosts };
}

export function matchesHostPattern(hostname: string, pattern: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/\.+$/, '');
  const p = pattern.trim().toLowerCase().replace(/\.+$/, '');
  if (!h || !p) return false;
  if (p.startsWith('*.')) {
    const base = p.slice(2);
    return Boolean(base) && (h === base || h.endsWith(`.${base}`));
  }
  return h === p;
}

export function matchesStaticExtension(urlStr: string, extensions: readonly string[]): boolean {
  if (!urlStr || extensions.length === 0) return false;
  try {
    const pathname = new URL(urlStr).pathname.toLowerCase();
    for (const ext of extensions) {
      if (ext && pathname.endsWith(ext)) return true;
    }
  } catch {
    const clean = urlStr.split(/[?#]/)[0]?.toLowerCase() || '';
    for (const ext of extensions) {
      if (ext && clean.endsWith(ext)) return true;
    }
  }
  return false;
}

export function isMediaRequestUrl(urlStr: string, resourceType?: string): boolean {
  if (resourceType === 'media') return true;
  return matchesStaticExtension(urlStr, MEDIA_FILE_EXTENSIONS);
}

export function shouldDirectBypassStaticHost(
  hostname: string,
  mode?: ProxyStaticBypassMode,
  rawRules?: string
): boolean {
  const normalizedMode = normalizeProxyStaticBypassMode(mode);
  if (normalizedMode === 'OFF' || normalizedMode === 'DATA_SAVER') {
    return false;
  }
  const h = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!h || isProtectedCoreRobloxHost(h)) {
    return false;
  }
  if (normalizedMode === 'AUTO') {
    return isSafeAutoStaticHost(h);
  }
  const { hosts } = parseStaticBypassRules(rawRules);
  return hosts.some((pat) => matchesHostPattern(h, pat));
}

export interface StaticMediaPolicy {
  staticBypassMode: ProxyStaticBypassMode;
  staticBypassRules: string;
  disableImages: boolean;
}

export function normalizeStaticMediaPolicy(input?: Partial<StaticMediaPolicy> | null): StaticMediaPolicy {
  return {
    staticBypassMode: normalizeProxyStaticBypassMode(input?.staticBypassMode),
    staticBypassRules: typeof input?.staticBypassRules === 'string' ? input.staticBypassRules.trim().slice(0, 1024) : '',
    disableImages: Boolean(input?.disableImages),
  };
}

export function isStaticMediaPolicyActive(policy?: Partial<StaticMediaPolicy> | null): boolean {
  if (!policy) return false;
  return normalizeProxyStaticBypassMode(policy.staticBypassMode) !== 'OFF' || Boolean(policy.disableImages);
}

const DIRECT_FETCH_SAFE_REQ_HEADERS = ['accept', 'accept-language', 'user-agent', 'origin', 'referer'];
const DIRECT_FETCH_SKIP_RES_HEADERS = new Set([
  'content-encoding',
  'content-length',
  'transfer-encoding',
  'connection',
  'keep-alive',
  'set-cookie',
]);
const MAX_DIRECT_STATIC_FETCH_BYTES = 15 * 1024 * 1024;

export async function fetchDirectStaticAsset(
  urlStr: string,
  requestHeaders?: Record<string, string>,
  timeoutMs = 15_000
): Promise<{ status: number; contentType?: string; headers: Record<string, string>; body: Buffer } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref();
  try {
    const forwardHeaders: Record<string, string> = {};
    if (requestHeaders) {
      for (const [k, v] of Object.entries(requestHeaders)) {
        const lower = k.toLowerCase();
        if (DIRECT_FETCH_SAFE_REQ_HEADERS.includes(lower) && v) {
          forwardHeaders[lower] = v;
        }
      }
    }
    const resp = await fetch(urlStr, {
      method: 'GET',
      headers: forwardHeaders,
      redirect: 'follow',
      signal: controller.signal,
    });
    const declaredLen = Number(resp.headers.get('content-length') || 0);
    if (declaredLen > MAX_DIRECT_STATIC_FETCH_BYTES) {
      resp.body?.cancel().catch(() => {});
      return null;
    }
    const arrayBuf = await resp.arrayBuffer();
    const body = Buffer.from(arrayBuf);
    if (body.length > MAX_DIRECT_STATIC_FETCH_BYTES) {
      return null;
    }
    const headers: Record<string, string> = {};
    resp.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (!DIRECT_FETCH_SKIP_RES_HEADERS.has(lower)) {
        headers[lower] = value;
      }
    });
    return {
      status: resp.status,
      contentType: headers['content-type'],
      headers,
      body,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface MinimalPlaywrightRoute {
  request(): {
    url(): string;
    resourceType(): string;
    method(): string;
    headers(): Record<string, string>;
  };
  fulfill(response: {
    status?: number;
    contentType?: string;
    headers?: Record<string, string>;
    body?: string | Buffer;
  }): Promise<void>;
  abort(errorCode?: string): Promise<void>;
}

/**
 * Menangani kebijakan `Allow static file requests to bypass the proxy` (`OFF`/`AUTO`/`MANUAL`/`DATA_SAVER`)
 * serta toggle `Disable images` pada route Playwright tanpa menyentuh endpoint inti Roblox atau frame verifikasi.
 * Mengembalikan `true` jika request sudah dipenuhi/diblokir.
 */
export async function handlePlaywrightStaticMediaRoute(
  route: MinimalPlaywrightRoute,
  rawPolicy: Partial<StaticMediaPolicy> | null | undefined,
  options?: { skipAutoHosts?: boolean }
): Promise<boolean> {
  const policy = normalizeStaticMediaPolicy(rawPolicy);
  if (!isStaticMediaPolicyActive(policy)) {
    return false;
  }
  const req = route.request();
  const reqUrl = req.url();
  if (!/^https?:\/\//i.test(reqUrl)) {
    return false;
  }
  let host = '';
  try {
    host = new URL(reqUrl).hostname.trim().toLowerCase().replace(/\.+$/, '');
  } catch {
    return false;
  }
  if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1') {
    return false;
  }
  const resType = req.resourceType();

  if (policy.disableImages && resType === 'image' && !isVerificationExcludedHost(host)) {
    await route.fulfill({
      status: 200,
      contentType: 'image/gif',
      body: TRANSPARENT_1X1_GIF_BUFFER,
    });
    return true;
  }

  if (policy.staticBypassMode === 'DATA_SAVER') {
    if (isMediaRequestUrl(reqUrl, resType)) {
      await route.abort();
      return true;
    }
    return false;
  }

  if (req.method().toUpperCase() !== 'GET' || isProtectedCoreRobloxHost(host)) {
    return false;
  }

  let shouldFetchDirect = false;
  if (policy.staticBypassMode === 'AUTO') {
    shouldFetchDirect =
      (!options?.skipAutoHosts && isSafeAutoStaticHost(host)) ||
      resType === 'image' ||
      resType === 'media' ||
      isMediaRequestUrl(reqUrl, resType);
  } else if (policy.staticBypassMode === 'MANUAL') {
    const { extensions, hosts } = parseStaticBypassRules(policy.staticBypassRules);
    shouldFetchDirect =
      hosts.some((pat) => matchesHostPattern(host, pat)) ||
      matchesStaticExtension(reqUrl, extensions);
  }

  if (!shouldFetchDirect) {
    return false;
  }

  const direct = await fetchDirectStaticAsset(reqUrl, req.headers());
  if (direct) {
    await route.fulfill({
      status: direct.status,
      contentType: direct.contentType,
      headers: direct.headers,
      body: direct.body,
    });
    return true;
  }
  return false;
}

/**
 * Memeriksa apakah hostname aman diblokir lokal sebelum membuka koneksi proxy upstream
 * guna menghemat kuota (tanpa menyentuh endpoint auth Roblox, PerimeterX, Arkose/FunCaptcha).
 */
export function isBlockedByDataSaver(hostname: string, options: ProxyBridgeOptions): boolean {
  const h = hostname.trim().toLowerCase();
  if (!h || h === 'localhost' || h === '127.0.0.1' || h === '::1') {
    return false;
  }

  // Jika Mode Hemat Kuota Proxy dimatikan (false), jangan blokir domain/media apa pun
  if (options.dataSaver === false) {
    return false;
  }

  if (DATA_SAVER_BLOCKED_EXACT.has(h)) return true;
  for (const suffix of DATA_SAVER_BLOCKED_SUFFIXES) {
    if (h.endsWith(suffix)) return true;
  }

  if (options.blockHeavyMedia) {
    if (HEAVY_MEDIA_BLOCKED_EXACT.has(h)) return true;
    if (/^t\d+\.rbxcdn\.com$/i.test(h)) return true;
  }

  return false;
}

const usedStickyTokens = new Set<string>();

/**
 * Menghasilkan token sesi sticky yang dijamin belum pernah dipakai oleh akun/percobaan sebelumnya.
 */
export function allocateFreshStickyToken(prefix: string): string {
  for (let i = 0; i < 16; i++) {
    const candidate = `${prefix}${crypto.randomBytes(2).toString('hex')}`;
    if (!usedStickyTokens.has(candidate)) {
      if (usedStickyTokens.size > 50000) {
        usedStickyTokens.clear();
      }
      usedStickyTokens.add(candidate);
      return candidate;
    }
  }
  const fallback = `${prefix}${crypto.randomBytes(4).toString('hex')}`;
  usedStickyTokens.add(fallback);
  return fallback;
}

const ALNUM_LOWER_CHARS = '0123456789abcdefghijklmnopqrstuvwxyz';

/**
 * Menghasilkan token sesi sticky acak alfanumerik murni (huruf kecil + angka, tanpa prefix `rg...`)
 * yang meniru panjang & format asli gateway seperti Legion Proxy (`-sid-054duo94bb`, `_session-zflnht74p0`).
 */
export function allocateAlnumStickyToken(length = 10): string {
  const len = Math.max(6, Math.min(24, Math.floor(length) || 10));
  const gen = (n: number): string => {
    const bytes = crypto.randomBytes(n);
    let out = '';
    for (let i = 0; i < n; i++) {
      out += ALNUM_LOWER_CHARS[bytes[i] % ALNUM_LOWER_CHARS.length];
    }
    return out;
  };
  for (let i = 0; i < 16; i++) {
    const candidate = gen(len);
    if (!usedStickyTokens.has(candidate)) {
      if (usedStickyTokens.size > 50000) {
        usedStickyTokens.clear();
      }
      usedStickyTokens.add(candidate);
      return candidate;
    }
  }
  const fallback = gen(len);
  usedStickyTokens.add(fallback);
  return fallback;
}

/**
 * Menghasilkan token sesi sticky 8 karakter alfanumerik unik khusus Evomi
 * (aturan resmi Evomi: 6–10 karakter alfanumerik untuk `_session-<ID>`).
 */
export function allocateEvomiStickyToken(): string {
  for (let i = 0; i < 16; i++) {
    const candidate = crypto.randomBytes(4).toString('hex');
    if (!usedStickyTokens.has(candidate)) {
      if (usedStickyTokens.size > 50000) {
        usedStickyTokens.clear();
      }
      usedStickyTokens.add(candidate);
      return candidate;
    }
  }
  const fallback = `${crypto.randomBytes(4).toString('hex')}${crypto.randomBytes(1).toString('hex')}`;
  usedStickyTokens.add(fallback);
  return fallback;
}

const DATAIMPULSE_FAILOVER_COUNTRIES = [
  'id',
  'my',
  'sg',
  'ph',
  'vn',
  'th',
  'sa',
  'jp',
  'kr',
  'in',
] as const;

const EMBEDDED_STICKY_SESSION_REGEX =
  /([_-](?:hardsession|lockedsession|session|sessid|sess|ssid|sid)[_-])([A-Za-z0-9]+)/i;

/**
 * Mendeteksi parameter sesi sticky tertanam pada username/password proxy
 * (mis. Evomi `_session-a1b2c3d4`, `_hardsession-`, Legion Proxy `_session-zflnht74p0`, CrawlProxies `-ssid-9up9k4vh`, `-session-abc123`, `-sid-xyz`).
 */
export function hasEmbeddedStickySession(value?: string): boolean {
  return Boolean(value && EMBEDDED_STICKY_SESSION_REGEX.test(value));
}

/**
 * Mengganti token sesi sticky tertanam dengan token baru sambil mempertahankan parameter negara/TTL lain.
 */
export function replaceEmbeddedStickySession(value: string, nextToken: string): string {
  return value.replace(EMBEDDED_STICKY_SESSION_REGEX, `$1${nextToken}`);
}

export function extractEmbeddedStickyToken(value?: string): string | null {
  if (!value) return null;
  const m = value.match(EMBEDDED_STICKY_SESSION_REGEX);
  return m?.[2] ?? null;
}

/**
 * Mendeteksi apakah host proxy merupakan gateway HProxy (`*.hproxy.com`, mis. `mobile-gb.hproxy.com`).
 */
export function isHProxyGatewayHost(hostname: string): boolean {
  const hostLower = hostname.trim().toLowerCase();
  return hostLower === 'hproxy.com' || hostLower.endsWith('.hproxy.com');
}

/**
 * Pada gateway HProxy Residential (`premium.hproxy.com` / `*.hproxy.com`), port `9000`
 * adalah port rotating-only yang menolak parameter `-session-` dengan HTTP 403 Invalid Request,
 * sedangkan port `10000` adalah gateway sticky session resmi.
 */
export function resolveHProxyStickyPort(hostname: string, port: number): number {
  if (isHProxyGatewayHost(hostname) && port === 9000) {
    return 10000;
  }
  return port;
}

/**
 * Mendeteksi apakah host proxy merupakan gateway Evomi (`*.evomi.com` atau `*.evomi-proxy.com`,
 * mis. `mp.evomi-proxy.com`, `mp.evomi.com`, `rp.evomi.com`).
 */
export function isEvomiGatewayHost(hostname: string): boolean {
  const hostLower = hostname.trim().toLowerCase();
  return (
    hostLower === 'evomi.com' ||
    hostLower.endsWith('.evomi.com') ||
    hostLower === 'evomi-proxy.com' ||
    hostLower.endsWith('.evomi-proxy.com')
  );
}

/**
 * Mendeteksi apakah host/username proxy merupakan gateway residensial DataImpulse
 * (`*.dataimpulse.com`, IP gateway `74.81.81.81`, parameter negara `__cr.*`, atau `;sessid.*`).
 */
export function isDataImpulseProxy(hostname: string, username?: string): boolean {
  const hostLower = hostname.trim().toLowerCase();
  const baseUser = username || '';
  return (
    hostLower.endsWith('.dataimpulse.com') ||
    hostLower === '74.81.81.81' ||
    /__(?:cr|st|co|ci|sn|asn|isp)\.[a-z0-9-]+|;sessid\./i.test(baseUser)
  );
}

/**
 * Jembatan proxy lokal: browser memakai 127.0.0.1:<port> tanpa login,
 * jembatan meneruskan ke proxy upstream sambil menyisipkan Proxy-Authorization.
 *
 * Fitur keandalan & hemat kuota:
 * - Retry otomatis jika upstream mengembalikan 407/502/503/504 sementara.
 * - Auto-Heal `503 NO_RAY` / node sticky mati: otomatis merotasi `;sessid.<token>` ke sesi sticky baru yang hidup
 *   saat gateway DataImpulse membalas `503 NO_RAY` / `502` / `504` / timeout, sehingga Firefox tidak pernah putus koneksi.
 * - Tidak pernah meneruskan HTTP 407 / Proxy-Authenticate ke Firefox sehingga dialog Sign In proxy tidak muncul.
 * - Memaksa `Connection: close` untuk HTTP polos agar Firefox tidak mengirim request ke-2 lewat keep-alive tanpa header auth.
 * - Memblokir domain telemetry, SafeBrowsing, Mozilla NewTab/Ads, dan opsional gambar/font non-CAPTCHA secara lokal (0 byte upstream).
 */
export class LocalProxyBridge {
  private server: net.Server;
  private sockets = new Set<net.Socket>();
  public port = 0;
  private upstreamHost: string;
  private upstreamPort: number;
  private upstreamIsTls = false;
  private username?: string;
  private password?: string;
  private authHeader: string | null = null;
  private sessionPinned = false;
  private initialPinPromise: Promise<void> | null = null;
  private dataSaver: boolean;
  private blockHeavyMedia: boolean;
  private staticBypassMode: ProxyStaticBypassMode;
  private staticBypassRules: string;
  private onChinaRedirect?: (host: string) => void;
  private bytesTransferred = 0;
  private upstreamPayloadBytes = 0;
  private proxiedRequests = 0;
  private blockedRequests = 0;
  private directBypassNonRoblox = false;
  private hostBytes = new Map<string, number>();

  private constructor(upstream: BridgeUpstreamConfig) {
    const u = new URL(
      /^\w+:\/\//.test(upstream.server) ? upstream.server : `http://${upstream.server}`
    );
    this.upstreamIsTls = u.protocol === 'https:';
    this.upstreamHost =
      u.hostname.toLowerCase().endsWith('.dataimpulse.com') &&
      /;sessid\./i.test(upstream.username || '')
        ? '74.81.81.81'
        : u.hostname;
    const rawPort = Number(u.port || (this.upstreamIsTls ? 443 : 80));
    this.upstreamPort = hasEmbeddedStickySession(upstream.username)
      ? resolveHProxyStickyPort(u.hostname, rawPort)
      : rawPort;
    this.dataSaver = upstream.dataSaver ?? true;
    this.blockHeavyMedia = upstream.blockHeavyMedia ?? false;
    this.staticBypassMode = normalizeProxyStaticBypassMode(upstream.staticBypassMode);
    this.staticBypassRules = upstream.staticBypassRules ?? '';
    this.onChinaRedirect = upstream.onChinaRedirect;
    this.setAuth(upstream.username, upstream.password);
    this.server = net.createServer((c) => this.handle(c));
  }

  private setAuth(username?: string, password?: string): void {
    this.username = username;
    this.password = password;
    this.authHeader = username
      ? 'Basic ' + Buffer.from(`${username}:${password ?? ''}`).toString('base64')
      : null;
  }

  /**
   * Jika sesi sticky saat ini mengenai node residensial yang tiba-tiba mati atau slot sticky
   * negara tersebut penuh (`503 NO_RAY`, `502`, `504`, timeout):
   * - Single-flight guard: jika koneksi paralel lain sudah merotasi `authHeader`, cukup gunakan token baru tersebut
   *   agar `www.roblox.com`, PerimeterX (`_px3`), Arkose, dan `auth.roblox.com` tidak terpecah ke IP berbeda.
   * - Pin guard: jika sesi sticky untuk akun ini sudah terbukti hidup (`sessionPinned`), pertahankan IP tersebut
   *   pada retry awal agar IP tidak berubah di tengah halaman.
   */
  private rotateDeadStickySession(
    attempt: number,
    failedAuthHeader: string | null
  ): boolean {
    if (this.authHeader !== failedAuthHeader) {
      return false;
    }
    // Jika halaman pada akun ini sudah berhasil terhubung dengan 1 IP sticky (sessionPinned),
    // JANGAN PERNAH mengganti IP/sessid/negara di tengah sesi agar IP saat buka CAPTCHA/PerimeterX
    // sama persis 100% dengan IP saat submit hasil CAPTCHA ke auth.roblox.com/v2/signup.
    if (this.sessionPinned) {
      return false;
    }
    const user = this.username || '';
    const pass = this.password || '';
    const hostLower = this.upstreamHost.trim().toLowerCase();
    const isDi = isDataImpulseProxy(this.upstreamHost, user);
    const isHProxy = isHProxyGatewayHost(hostLower);
    const isEvomi = isEvomiGatewayHost(hostLower);
    const hasEmbeddedUser = !isDi && hasEmbeddedStickySession(user);
    const hasEmbeddedPass = !isDi && hasEmbeddedStickySession(pass);
    const isDecodoPortSticky =
      !isDi &&
      !hasEmbeddedUser &&
      !hasEmbeddedPass &&
      (hostLower.endsWith('.decodo.com') || hostLower.endsWith('.smartproxy.com')) &&
      this.upstreamPort >= 10001 &&
      this.upstreamPort < 60000;

    if (!isDi && !isHProxy && !isEvomi && !hasEmbeddedUser && !hasEmbeddedPass && !isDecodoPortSticky) {
      return false;
    }

    if (isDecodoPortSticky) {
      const blockBase = Math.floor(this.upstreamPort / 10000) * 10000;
      const offset = Math.max(0, this.upstreamPort - (blockBase + 1));
      this.upstreamPort = blockBase + 1 + ((offset + 1 + attempt) % 9999);
      return true;
    }

    if (hasEmbeddedPass) {
      const oldToken = extractEmbeddedStickyToken(pass) || '';
      const targetLen = Math.max(8, Math.min(16, oldToken.length || 10));
      const basePrefix = (oldToken || 'st').replace(/r\d+[0-9a-f]{4,}$/i, '').slice(0, 10) || 'st';
      const freshToken = isEvomi
        ? allocateEvomiStickyToken()
        : isHProxy
          ? allocateFreshStickyToken(`${basePrefix}r${attempt + 1}`)
          : allocateAlnumStickyToken(targetLen);
      // Pertahankan tag _country-XX & _lifetime-XX pada password (Evomi) agar tidak bocor ke pool global
      const nextPass = replaceEmbeddedStickySession(pass, freshToken);
      this.setAuth(this.username, nextPass);
      return true;
    }

    if (hasEmbeddedUser) {
      if (isHProxy && this.upstreamPort === 9000) {
        this.upstreamPort = 10000;
      }
      const oldToken = extractEmbeddedStickyToken(user) || '';
      const targetLen = Math.max(8, Math.min(16, oldToken.length || 10));
      const basePrefix = (oldToken || 'st').replace(/r\d+[0-9a-f]{4,}$/i, '').slice(0, 10) || 'st';
      const freshToken = isEvomi
        ? allocateEvomiStickyToken()
        : isHProxy
          ? allocateFreshStickyToken(`${basePrefix}r${attempt + 1}`)
          : allocateAlnumStickyToken(targetLen);
      // JANGAN pernah menghapus tag -country-xx / _country-XX agar IP tidak bocor ke pool global/China (roblox.cn)
      const nextUser = replaceEmbeddedStickySession(user, freshToken);
      this.setAuth(nextUser, this.password);
      return true;
    }

    if (isEvomi) {
      const freshToken = allocateEvomiStickyToken();
      const userHasEvomiTags = /_(?:country|region|city|isp|asn|lifetime|mode)[-_]/i.test(user);
      const passHasEvomiTags = /_(?:country|region|city|isp|asn|lifetime|mode)[-_]/i.test(pass);
      if (userHasEvomiTags && !passHasEvomiTags) {
        this.setAuth(`${user}_session-${freshToken}`, this.password);
      } else {
        const nextPass = pass ? `${pass}_session-${freshToken}` : `session-${freshToken}`;
        this.setAuth(this.username, nextPass);
      }
      return true;
    }

    if (isHProxy) {
      this.upstreamPort = resolveHProxyStickyPort(hostLower, this.upstreamPort);
      const freshToken = allocateFreshStickyToken(`hpr${attempt + 1}`);
      const nextUser = user ? `${user}-session-${freshToken}` : `session-${freshToken}`;
      this.setAuth(nextUser, this.password);
      return true;
    }

    const isRealDataImpulseHost =
      hostLower.endsWith('.dataimpulse.com') || hostLower === '74.81.81.81';

    // Mode DataImpulse Sticky Port (10000..20000 tanpa ;sessid.): putar ke port sticky acak lain
    // dalam rentang resmi DataImpulse (10000-20000) agar 20+ worker tidak saling bertabrakan port,
    // tanpa mengalihkan ke port 823 dan tanpa menyisipkan ;sessid. atau mengubah negara __cr.XX!
    if (
      isRealDataImpulseHost &&
      !/;sessid\./i.test(user) &&
      this.upstreamPort >= 10000 &&
      this.upstreamPort <= 20000
    ) {
      let nextPort = 10000 + crypto.randomInt(0, 10001);
      if (nextPort === this.upstreamPort) {
        nextPort = 10000 + ((this.upstreamPort - 10000 + 1 + attempt) % 10001);
      }
      this.upstreamPort = nextPort;
      return true;
    }

    if (hostLower.endsWith('.dataimpulse.com')) {
      this.upstreamHost = '74.81.81.81';
    }
    if (isRealDataImpulseHost && this.upstreamPort >= 10000 && this.upstreamPort <= 30000) {
      this.upstreamPort = 823;
    }

    const oldMatch = user.match(/;sessid\.([a-z0-9_-]+)/i);
    const basePrefix = oldMatch ? oldMatch[1].replace(/r\d+[0-9a-f]{4,}$/i, '').slice(0, 10) : 'di';
    const freshToken = allocateFreshStickyToken(`${basePrefix}r${attempt + 1}`);
    let cleanUser = user.replace(/;sessid\.[^;]*/gi, '');

    if (attempt >= 2 && /__cr\.([a-z]{2})/i.test(cleanUser)) {
      const currentCc = (cleanUser.match(/__cr\.([a-z]{2})/i)?.[1] || '').toLowerCase();
      const candidates = DATAIMPULSE_FAILOVER_COUNTRIES.filter((c) => c !== currentCc);
      const nextCc = candidates[(attempt - 2) % candidates.length] || 'id';
      cleanUser = cleanUser.replace(/__cr\.[a-z]{2}/i, `__cr.${nextCc}`);
    }

    // WAJIB selalu pertahankan ;sessid.<freshToken> pada semua percobaan failover (termasuk attempt >= 4).
    // Menghapus ;sessid pada port 823 akan menjatuhkan koneksi ke mode rotating per-request dan membuat Arkose selalu "Please try again".
    const nextUser = cleanUser ? `${cleanUser};sessid.${freshToken}` : `sessid.${freshToken}`;
    this.setAuth(nextUser, this.password);
    return true;
  }

  private canRotateStickySession(): boolean {
    const hostLower = this.upstreamHost.trim().toLowerCase();
    return (
      isDataImpulseProxy(this.upstreamHost, this.username) ||
      isHProxyGatewayHost(hostLower) ||
      isEvomiGatewayHost(hostLower) ||
      hasEmbeddedStickySession(this.username) ||
      hasEmbeddedStickySession(this.password) ||
      ((hostLower.endsWith('.decodo.com') || hostLower.endsWith('.smartproxy.com')) &&
        this.upstreamPort >= 10001 &&
        this.upstreamPort < 60000)
    );
  }

  public updateUpstream(upstream: BridgeUpstreamConfig): void {
    const u = new URL(
      /^\w+:\/\//.test(upstream.server) ? upstream.server : `http://${upstream.server}`
    );
    this.upstreamIsTls = u.protocol === 'https:';
    this.upstreamHost =
      u.hostname.toLowerCase().endsWith('.dataimpulse.com') &&
      /;sessid\./i.test(upstream.username || '')
        ? '74.81.81.81'
        : u.hostname;
    const rawPort = Number(u.port || (this.upstreamIsTls ? 443 : 80));
    this.upstreamPort = hasEmbeddedStickySession(upstream.username)
      ? resolveHProxyStickyPort(u.hostname, rawPort)
      : rawPort;
    if (upstream.dataSaver !== undefined) this.dataSaver = upstream.dataSaver;
    if (upstream.blockHeavyMedia !== undefined) this.blockHeavyMedia = upstream.blockHeavyMedia;
    if (upstream.staticBypassMode !== undefined) {
      this.staticBypassMode = normalizeProxyStaticBypassMode(upstream.staticBypassMode);
    }
    if (upstream.staticBypassRules !== undefined) {
      this.staticBypassRules = upstream.staticBypassRules;
    }
    if (upstream.onChinaRedirect !== undefined) this.onChinaRedirect = upstream.onChinaRedirect;
    this.sessionPinned = false;
    this.initialPinPromise = null;
    this.upstreamPayloadBytes = 0;
    this.setAuth(upstream.username, upstream.password);
    // Pastikan tidak ada socket keep-alive tersisa dari akun/sesi sticky sebelumnya
    for (const s of this.sockets) {
      try {
        if (!s.destroyed) s.destroy();
      } catch {
        // ignore
      }
    }
    this.sockets.clear();
  }

  public updateOptions(options: ProxyBridgeOptions): void {
    if (options.dataSaver !== undefined) this.dataSaver = options.dataSaver;
    if (options.blockHeavyMedia !== undefined) this.blockHeavyMedia = options.blockHeavyMedia;
    if (options.staticBypassMode !== undefined) {
      this.staticBypassMode = normalizeProxyStaticBypassMode(options.staticBypassMode);
    }
    if (options.staticBypassRules !== undefined) {
      this.staticBypassRules = options.staticBypassRules;
    }
    if (options.onChinaRedirect !== undefined) this.onChinaRedirect = options.onChinaRedirect;
  }

  private addHostBytes(host: string, bytes: number): void {
    if (!host || bytes <= 0) return;
    if (this.hostBytes.size > 200 && !this.hostBytes.has(host)) return;
    this.hostBytes.set(host, (this.hostBytes.get(host) ?? 0) + bytes);
  }

  public getStats(): ProxyBridgeStats {
    const topHosts = Array.from(this.hostBytes.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([host, bytes]) => ({ host, bytes }));
    return {
      bytesTransferred: this.bytesTransferred,
      upstreamPayloadBytes: this.upstreamPayloadBytes,
      proxiedRequests: this.proxiedRequests,
      blockedRequests: this.blockedRequests,
      topHosts,
    };
  }

  public resetStats(): void {
    this.bytesTransferred = 0;
    this.upstreamPayloadBytes = 0;
    this.proxiedRequests = 0;
    this.blockedRequests = 0;
    this.hostBytes.clear();
  }

  public static async start(upstream: BridgeUpstreamConfig): Promise<LocalProxyBridge> {
    const bridge = new LocalProxyBridge(upstream);
    await new Promise<void>((resolve, reject) => {
      bridge.server.once('error', reject);
      bridge.server.listen(0, '127.0.0.1', () => resolve());
    });
    bridge.port = (bridge.server.address() as net.AddressInfo).port;
    return bridge;
  }

  public get url(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  /**
   * Pre-check ringan (`HEAD /CreateAccount` ~2 KB) melalui sesi sticky aktif sebelum membuka Firefox.
   * Jika Roblox membalas redirect `roblox.cn` (IP terdeteksi China) atau `404 nginx` / node mati,
   * otomatis memutar token sesi sticky baru (`-session-` / `;sessid.`) hingga menemukan IP bersih
   * tanpa sempat men-spawn atau membunuh proses Firefox.
   */
  public async precheckRobloxAccess(options?: {
    maxRotations?: number;
    timeoutMs?: number;
    targetHost?: string;
    targetPort?: number;
    targetPath?: string;
    useTls?: boolean;
  }): Promise<{ ok: boolean; rotated: number; reason?: string }> {
    const targetHost = options?.targetHost ?? 'www.roblox.com';
    const targetPort = options?.targetPort ?? 443;
    const targetPath = options?.targetPath ?? '/';
    const useTls = options?.useTls ?? true;
    const timeoutMs = options?.timeoutMs ?? 6500;

    const canRotate = this.canRotateStickySession();
    const maxAttempts = canRotate ? Math.max(1, (options?.maxRotations ?? 8) + 1) : 1;

    let lastReason = 'Proxy pre-check gagal';
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (attempt > 0) {
        this.sessionPinned = false;
        this.initialPinPromise = null;
        for (const s of this.sockets) {
          try {
            if (!s.destroyed) s.destroy();
          } catch {
            // ignore
          }
        }
        this.sockets.clear();
        const rotated = this.rotateDeadStickySession(attempt, this.authHeader);
        if (!rotated) {
          break;
        }
      }

      const probe = await this.probeSingleHead({
        targetHost,
        targetPort,
        targetPath,
        useTls,
        timeoutMs,
      });
      if (probe.ok) {
        return { ok: true, rotated: attempt };
      }
      lastReason = probe.reason || lastReason;
    }

    return { ok: false, rotated: Math.max(0, maxAttempts - 1), reason: lastReason };
  }

  private probeSingleHead(params: {
    targetHost: string;
    targetPort: number;
    targetPath: string;
    useTls: boolean;
    timeoutMs: number;
  }): Promise<{ ok: boolean; reason?: string }> {
    return new Promise((resolve) => {
      let settled = false;
      const sock = net.connect(this.port, '127.0.0.1');
      let activeStream: net.Socket | tls.TLSSocket = sock;

      const finish = (res: { ok: boolean; reason?: string }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          if (!activeStream.destroyed) activeStream.destroy();
        } catch {
          // ignore
        }
        try {
          if (!sock.destroyed) sock.destroy();
        } catch {
          // ignore
        }
        resolve(res);
      };

      const timer = setTimeout(() => {
        finish({ ok: false, reason: 'Pre-check timeout' });
      }, params.timeoutMs);
      timer.unref();

      const evaluateHttpHeaders = (rawHead: string) => {
        const firstLine = rawHead.split('\r\n')[0] || '';
        const codeMatch = firstLine.match(/^HTTP\/\d\.\d\s+(\d{3})/i);
        const statusCode = codeMatch ? Number(codeMatch[1]) : 0;
        const locMatch = rawHead.match(/\r\nlocation:\s*([^\r\n]+)/i);
        const location = locMatch ? locMatch[1].trim() : '';
        const srvMatch = rawHead.match(/\r\nserver:\s*([^\r\n]+)/i);
        const serverHdr = srvMatch ? srvMatch[1].trim() : '';

        if (location && /roblox\.cn/i.test(location)) {
          finish({ ok: false, reason: `IP China (redirect ke ${location.slice(0, 60)})` });
          return;
        }
        if (statusCode === 404 && /(?:nginx|openresty)/i.test(serverHdr)) {
          finish({ ok: false, reason: `404 Not Found (${serverHdr})` });
          return;
        }
        if (statusCode === 0 || statusCode === 407 || statusCode >= 500) {
          finish({ ok: false, reason: `Proxy/Roblox HTTP ${statusCode || 'error'}` });
          return;
        }
        finish({ ok: true });
      };

      sock.once('error', (err) => finish({ ok: false, reason: err.message }));
      sock.once('close', () => finish({ ok: false, reason: 'Koneksi proxy terputus' }));

      sock.once('connect', () => {
        if (!params.useTls) {
          let httpBuf = '';
          const onPlain = (chunk: Buffer) => {
            httpBuf += chunk.toString('latin1');
            const idx = httpBuf.indexOf('\r\n\r\n');
            if (idx !== -1) {
              sock.off('data', onPlain);
              evaluateHttpHeaders(httpBuf.slice(0, idx));
            } else if (httpBuf.length > 65536) {
              sock.off('data', onPlain);
              finish({ ok: false, reason: 'Header respons terlalu besar' });
            }
          };
          sock.on('data', onPlain);
          const portSuffix = params.targetPort === 80 ? '' : `:${params.targetPort}`;
          sock.write(
            `HEAD http://${params.targetHost}${portSuffix}${params.targetPath} HTTP/1.1\r\n` +
              `Host: ${params.targetHost}\r\n` +
              `User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0\r\n` +
              `Accept: text/html,application/xhtml+xml\r\n` +
              `Accept-Language: en-US,en;q=0.9\r\n` +
              `Connection: close\r\n\r\n`
          );
          return;
        }

        let connectBuf = '';
        const onConnectResp = (chunk: Buffer) => {
          connectBuf += chunk.toString('latin1');
          const idx = connectBuf.indexOf('\r\n\r\n');
          if (idx === -1) {
            if (connectBuf.length > 32768) {
              sock.off('data', onConnectResp);
              finish({ ok: false, reason: 'Header CONNECT terlalu besar' });
            }
            return;
          }
          sock.off('data', onConnectResp);
          const statusLine = connectBuf.slice(0, connectBuf.indexOf('\r\n'));
          const cm = statusLine.match(/^HTTP\/\d\.\d\s+(\d{3})(?:\s+(.*))?/i);
          const code = cm ? Number(cm[1]) : 0;
          const reasonPhrase = (cm?.[2] || '').trim();
          if (code < 200 || code >= 300) {
            const errHdrMatch = connectBuf.match(
              /\r\n(?:x-proxy-error|x-error|x-status-reason|proxy-error):\s*([^\r\n]+)/i
            );
            const extraReason = (errHdrMatch?.[1] || reasonPhrase).trim().slice(0, 80);
            const detail = extraReason ? ` (${extraReason})` : '';
            finish({ ok: false, reason: `Proxy CONNECT HTTP ${code || 'error'}${detail}` });
            return;
          }

          const tlsSock = tls.connect({
            socket: sock,
            servername: params.targetHost,
            rejectUnauthorized: true,
          });
          activeStream = tlsSock;
          let tlsBuf = '';

          tlsSock.once('error', (err) => finish({ ok: false, reason: `TLS error: ${err.message}` }));
          tlsSock.once('close', () => finish({ ok: false, reason: 'Koneksi TLS terputus' }));
          tlsSock.on('data', (d: Buffer) => {
            tlsBuf += d.toString('latin1');
            const endIdx = tlsBuf.indexOf('\r\n\r\n');
            if (endIdx !== -1) {
              evaluateHttpHeaders(tlsBuf.slice(0, endIdx));
            } else if (tlsBuf.length > 65536) {
              finish({ ok: false, reason: 'Header TLS respons terlalu besar' });
            }
          });
          tlsSock.once('secureConnect', () => {
            tlsSock.write(
              `HEAD ${params.targetPath} HTTP/1.1\r\n` +
                `Host: ${params.targetHost}\r\n` +
                `User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0\r\n` +
                `Accept: text/html,application/xhtml+xml\r\n` +
                `Accept-Language: en-US,en;q=0.9\r\n` +
                `Connection: close\r\n\r\n`
            );
          });
        };

        sock.on('data', onConnectResp);
        sock.write(
          `CONNECT ${params.targetHost}:${params.targetPort} HTTP/1.1\r\n` +
            `Host: ${params.targetHost}:${params.targetPort}\r\n\r\n`
        );
      });
    });
  }

  private track(s: net.Socket): void {
    this.sockets.add(s);
    s.setTimeout(90_000, () => {
      if (!s.destroyed) s.destroy();
    });
    s.on('close', () => this.sockets.delete(s));
    s.on('error', () => {
      if (!s.destroyed) s.destroy();
    });
  }

  private extractTargetHost(requestLine: string, rawHeaders: string[]): string {
    const target = (requestLine.split(/\s+/)[1] || '').trim();
    if (target) {
      if (/^https?:\/\//i.test(target)) {
        try {
          return new URL(target).hostname.toLowerCase();
        } catch {
          // fallback to Host header
        }
      }
      if (!target.startsWith('/')) {
        if (target.startsWith('[')) {
          return target.replace(/^\[([^\]]+)\](?::\d+)?$/, '$1').toLowerCase();
        }
        return target.replace(/:\d+$/, '').toLowerCase();
      }
    }
    const hostHdr = rawHeaders.find((l) => /^host:/i.test(l));
    if (hostHdr) {
      const val = hostHdr.slice(5).trim();
      return val.startsWith('[')
        ? val.replace(/^\[([^\]]+)\](?::\d+)?$/, '$1').toLowerCase()
        : val.replace(/:\d+$/, '').toLowerCase();
    }
    return '';
  }

  private handle(client: net.Socket): void {
    this.track(client);
    let buf = Buffer.alloc(0);

    const onData = (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      const end = buf.indexOf('\r\n\r\n');
      if (end === -1) {
        if (buf.length > 65536) client.destroy();
        return;
      }
      client.off('data', onData);
      client.pause();

      const head = buf.subarray(0, end).toString('latin1');
      const rest = buf.subarray(end + 4);
      const lines = head.split('\r\n');
      const requestLine = lines[0] || '';
      const rawHeaders = lines.slice(1);
      const method = requestLine.split(/\s+/)[0]?.toUpperCase() || '';

      const targetHost = this.extractTargetHost(requestLine, rawHeaders);
      if (isRobloxChinaHost(targetHost)) {
        this.blockedRequests++;
        try {
          this.onChinaRedirect?.(targetHost);
        } catch {
          // ignore callback errors
        }
        if (!client.destroyed) {
          client.end(
            'HTTP/1.1 403 Forbidden\r\nX-RAGE-Blocked: roblox-cn-geo\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'
          );
        }
        return;
      }
      if (
        isBlockedByDataSaver(targetHost, {
          dataSaver: this.dataSaver,
          blockHeavyMedia: this.blockHeavyMedia,
        })
      ) {
        this.blockedRequests++;
        if (!client.destroyed) {
          client.end(
            'HTTP/1.1 403 Forbidden\r\nX-RAGE-Blocked: data-saver\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'
          );
        }
        return;
      }

      if (this.directBypassNonRoblox && !this.isRobloxOrAntibotHost(targetHost)) {
        this.forwardDirect(client, requestLine, rawHeaders, rest, method === 'CONNECT');
        return;
      }

      if (
        targetHost &&
        shouldDirectBypassStaticHost(targetHost, this.staticBypassMode, this.staticBypassRules)
      ) {
        this.forwardDirect(client, requestLine, rawHeaders, rest, method === 'CONNECT');
        return;
      }

      if (method === 'CONNECT') {
        void this.forwardWithRetry(client, requestLine, rawHeaders, rest, true, targetHost);
      } else {
        void this.forwardWithRetry(client, requestLine, rawHeaders, rest, false, targetHost);
      }
    };

    client.on('data', onData);
  }

  /**
   * Saat `enabled = true` (fase persiapan ekstensi Chrome sebelum masuk halaman registrasi Roblox),
   * traffic non-Roblox/non-antibot diteruskan DIRECT tanpa memakai jaringan proxy.
   * Domain Roblox / Arkose / FunCaptcha / PerimeterX TETAP dikunci wajib lewat proxy (anti bocor IP asli).
   */
  public setDirectBypassNonRoblox(enabled: boolean): void {
    this.directBypassNonRoblox = Boolean(enabled);
  }

  private isRobloxOrAntibotHost(hostname: string): boolean {
    const h = hostname.trim().toLowerCase();
    if (!h) return false;
    return (
      h === 'roblox.com' ||
      h.endsWith('.roblox.com') ||
      h === 'roblox.cn' ||
      h.endsWith('.roblox.cn') ||
      h === 'rbxcdn.com' ||
      h.endsWith('.rbxcdn.com') ||
      h === 'arkoselabs.com' ||
      h.endsWith('.arkoselabs.com') ||
      h === 'funcaptcha.com' ||
      h.endsWith('.funcaptcha.com') ||
      h === 'px-cloud.net' ||
      h.endsWith('.px-cloud.net') ||
      h === 'px-cdn.net' ||
      h.endsWith('.px-cdn.net') ||
      h === 'perimeterx.net' ||
      h.endsWith('.perimeterx.net')
    );
  }

  private forwardDirect(
    client: net.Socket,
    requestLine: string,
    rawHeaders: string[],
    rest: Buffer,
    isConnect: boolean
  ): void {
    let host = '';
    let port = isConnect ? 443 : 80;
    const parts = requestLine.split(/\s+/);
    const method = parts[0] || 'GET';
    const rawTarget = parts[1] || '';
    const httpVer = parts[2] || 'HTTP/1.1';

    if (isConnect) {
      const idx = rawTarget.lastIndexOf(':');
      if (idx > 0) {
        host = rawTarget.slice(0, idx).replace(/^\[|\]$/g, '');
        const p = Number(rawTarget.slice(idx + 1));
        if (Number.isInteger(p) && p > 0) port = p;
      } else {
        host = rawTarget;
      }
    } else {
      try {
        const parsed = new URL(rawTarget);
        host = parsed.hostname;
        port = parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80;
      } catch {
        const hostHdr = rawHeaders.find((h) => /^host:/i.test(h)) || '';
        const val = hostHdr.slice(5).trim();
        const idx = val.lastIndexOf(':');
        if (idx > 0) {
          host = val.slice(0, idx);
          port = Number(val.slice(idx + 1)) || 80;
        } else {
          host = val;
        }
      }
    }

    if (!host) {
      if (!client.destroyed) client.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      return;
    }

    const upstream = net.connect(port, host);
    upstream.setTimeout(15_000, () => upstream.destroy());
    upstream.once('error', () => {
      if (!client.destroyed) client.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n');
    });
    client.once('error', () => upstream.destroy());
    client.once('close', () => upstream.destroy());

    upstream.once('connect', () => {
      if (client.destroyed) {
        upstream.destroy();
        return;
      }
      if (isConnect) {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (rest.length > 0) upstream.write(rest);
      } else {
        let originPath = rawTarget;
        try {
          const parsed = new URL(rawTarget);
          originPath = `${parsed.pathname || '/'}${parsed.search || ''}`;
        } catch {
          // already origin-form
        }
        const filteredHeaders = rawHeaders.filter(
          (h) => !/^proxy-connection:/i.test(h) && !/^proxy-authorization:/i.test(h)
        );
        upstream.write(`${method} ${originPath} ${httpVer}\r\n${filteredHeaders.join('\r\n')}\r\n\r\n`);
        if (rest.length > 0) upstream.write(rest);
      }
      client.pipe(upstream);
      upstream.pipe(client);
    });
  }

  private async forwardWithRetry(
    client: net.Socket,
    requestLine: string,
    rawHeaders: string[],
    rest: Buffer,
    isConnect: boolean,
    targetHost = ''
  ): Promise<void> {
    // Jika sesi sticky belum ter-pin di awal pembukaan tab, pastikan request paralel lainnya menunggu
    // koneksi pertama berhasil menentukan & mengunci token ;sessid yang hidup agar IP tidak terpecah.
    while (!this.sessionPinned && this.initialPinPromise) {
      await this.initialPinPromise;
    }

    let releasePinLock: (() => void) | null = null;
    if (!this.sessionPinned) {
      this.initialPinPromise = new Promise<void>((resolve) => {
        releasePinLock = resolve;
      });
    }

    const releaseInitialPin = () => {
      if (releasePinLock) {
        const cb = releasePinLock;
        releasePinLock = null;
        if (this.initialPinPromise) {
          this.initialPinPromise = null;
        }
        cb();
      }
    };

    const baseFilteredHeaders = rawHeaders.filter(
      (l) => !/^(proxy-authorization|proxy-connection|connection):/i.test(l)
    );
    const canRotateSticky = this.canRotateStickySession();
    const maxAttempts = canRotateSticky ? 6 : 3;

    try {
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (client.destroyed) return;

        const attemptAuthHeader = this.authHeader;
        const filteredHeaders = [...baseFilteredHeaders];
        if (attemptAuthHeader) {
          filteredHeaders.push(`Proxy-Authorization: ${attemptAuthHeader}`);
        }
        if (isConnect) {
          filteredHeaders.push('Proxy-Connection: Keep-Alive');
        } else {
          filteredHeaders.push('Connection: close');
          filteredHeaders.push('Proxy-Connection: close');
        }

        const reqHead = `${requestLine}\r\n${filteredHeaders.join('\r\n')}\r\n\r\n`;
        const result = await this.trySingleUpstream(reqHead, rest, isConnect);
        if (result.kind === 'CONNECTED') {
          const { upstream, respBuffer } = result;
          this.sessionPinned = true;
          releaseInitialPin();
          if (client.destroyed) {
            upstream.destroy();
            return;
          }
          this.proxiedRequests++;
          const initBytes = Buffer.byteLength(reqHead, 'latin1') + rest.length + respBuffer.length;
          this.bytesTransferred += initBytes;
          this.addHostBytes(targetHost, initBytes);
          upstream.on('data', (c: Buffer) => {
            this.bytesTransferred += c.length;
            this.upstreamPayloadBytes += c.length;
            this.addHostBytes(targetHost, c.length);
          });
          client.on('data', (c: Buffer) => {
            this.bytesTransferred += c.length;
            this.addHostBytes(targetHost, c.length);
          });
          client.write(respBuffer);
          if (isConnect && rest.length) {
            upstream.write(rest);
          }
          upstream.pipe(client);
          client.pipe(upstream);
          client.resume();
          return;
        }

        if (attempt < maxAttempts - 1 && result.retryable) {
          if (!result.is407) {
            this.rotateDeadStickySession(attempt, attemptAuthHeader);
          }
          await new Promise((r) => setTimeout(r, 150 + Math.floor(Math.random() * 200)));
          continue;
        }

        // Jangan pernah mengirim status 407 + Proxy-Authenticate ke Firefox agar tidak memicu dialog Sign In
        if (!client.destroyed) {
          if (result.kind === 'HTTP_ERROR' && !result.is407 && result.rawResponse.length > 0) {
            client.end(result.rawResponse);
          } else {
            client.end(
              'HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'
            );
          }
        }
        return;
      }
    } finally {
      releaseInitialPin();
    }
  }

  private trySingleUpstream(
    reqHead: string,
    clientRest: Buffer,
    isConnect: boolean
  ): Promise<
    | { kind: 'CONNECTED'; upstream: net.Socket; respBuffer: Buffer }
    | { kind: 'HTTP_ERROR'; retryable: boolean; is407: boolean; rawResponse: Buffer }
  > {
    return new Promise((resolve) => {
      const isLoopbackUpstream =
        this.upstreamHost === '127.0.0.1' ||
        this.upstreamHost === 'localhost' ||
        this.upstreamHost === '::1';
      const upstream: net.Socket = this.upstreamIsTls
        ? tls.connect({
            host: this.upstreamHost,
            port: this.upstreamPort,
            servername: net.isIP(this.upstreamHost) ? undefined : this.upstreamHost,
            rejectUnauthorized: !isLoopbackUpstream,
          })
        : net.connect(this.upstreamPort, this.upstreamHost);
      const connectEvent = this.upstreamIsTls ? 'secureConnect' : 'connect';
      let settled = false;
      let respBuf = Buffer.alloc(0);

      const safeDestroyUpstream = () => {
        upstream.on('error', () => {});
        if (!upstream.destroyed) upstream.destroy();
      };

      const onUpstreamConnect = () => {
        upstream.write(reqHead);
        if (!isConnect && clientRest.length > 0) {
          upstream.write(clientRest);
        }
      };

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          cleanupBeforePipe();
          safeDestroyUpstream();
          resolve({ kind: 'HTTP_ERROR', retryable: true, is407: false, rawResponse: Buffer.alloc(0) });
        }
      }, 7500);

      const cleanupBeforePipe = () => {
        clearTimeout(timer);
        upstream.off('data', onUpstreamData);
        upstream.off('error', onUpstreamErr);
        upstream.off('close', onUpstreamClose);
        upstream.off(connectEvent, onUpstreamConnect);
      };

      const onUpstreamErr = () => {
        if (!settled) {
          settled = true;
          cleanupBeforePipe();
          safeDestroyUpstream();
          resolve({ kind: 'HTTP_ERROR', retryable: true, is407: false, rawResponse: Buffer.alloc(0) });
        }
      };

      const onUpstreamClose = () => {
        if (!settled) {
          settled = true;
          cleanupBeforePipe();
          resolve({
            kind: 'HTTP_ERROR',
            retryable: true,
            is407: false,
            rawResponse: respBuf,
          });
        }
      };

      const onUpstreamData = (chunk: Buffer) => {
        respBuf = Buffer.concat([respBuf, chunk]);
        const hdrEnd = respBuf.indexOf('\r\n\r\n');
        if (hdrEnd === -1) {
          if (respBuf.length > 65536) {
            settled = true;
            cleanupBeforePipe();
            safeDestroyUpstream();
            resolve({ kind: 'HTTP_ERROR', retryable: false, is407: false, rawResponse: Buffer.alloc(0) });
          }
          return;
        }

        settled = true;
        cleanupBeforePipe();
        const statusLine = respBuf.subarray(0, respBuf.indexOf('\r\n')).toString('latin1');
        const codeMatch = statusLine.match(/^HTTP\/\d\.\d\s+(\d{3})/i);
        const statusCode = codeMatch ? Number(codeMatch[1]) : 0;
        const headersRaw = respBuf.subarray(0, hdrEnd).toString('latin1');
        const isNginxProxy404 =
          statusCode === 404 && /\r\nserver:\s*(?:nginx|openresty)/i.test(headersRaw);

        if (statusCode === 407) {
          safeDestroyUpstream();
          resolve({ kind: 'HTTP_ERROR', retryable: true, is407: true, rawResponse: respBuf });
          return;
        }

        if (isConnect && (statusCode < 200 || statusCode >= 300)) {
          safeDestroyUpstream();
          resolve({ kind: 'HTTP_ERROR', retryable: true, is407: false, rawResponse: respBuf });
          return;
        }

        if (
          !isConnect &&
          ((statusCode >= 500 && statusCode <= 504) ||
            statusCode === 561 ||
            statusCode === 568 ||
            isNginxProxy404) &&
          clientRest.length === 0
        ) {
          safeDestroyUpstream();
          resolve({ kind: 'HTTP_ERROR', retryable: true, is407: false, rawResponse: respBuf });
          return;
        }

        this.track(upstream);
        resolve({ kind: 'CONNECTED', upstream, respBuffer: respBuf });
      };

      upstream.once('error', onUpstreamErr);
      upstream.once('close', onUpstreamClose);
      upstream.on('data', onUpstreamData);
      upstream.once(connectEvent, onUpstreamConnect);
    });
  }

  public close(): void {
    try {
      this.server.close();
    } catch {
      // ignore
    }
    for (const s of this.sockets) s.destroy();
    this.sockets.clear();
  }
}
