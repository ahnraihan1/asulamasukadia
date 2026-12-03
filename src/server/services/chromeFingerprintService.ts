import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { INSTALL_DIR } from 'camoufox';
import { chromium } from 'playwright';

import { resolveProxyExitIp } from './camoufoxService.js';
import type { WindowRect } from './windowTiling.js';

export type ChromeOsKey = 'Windows' | 'macOS' | 'Linux';

export interface ChromeGeoIpInfo {
  ip: string | null;
  countryCode: string;
  timezone: string;
  locale: string;
  languages: string[];
  acceptLanguage: string;
  source: 'MMDB' | 'HTTP_PROXY' | 'RANDOM';
}

export interface ChromeFingerprintProfile {
  id: string;
  userAgent: string;
  chromeVersion: string;
  chromeMajor: string;
  navPlatform: string;
  chPlatform: string;
  osKey: ChromeOsKey;
  screen: { width: number; height: number };
  viewport: { width: number; height: number };
  locale: string;
  languages: string[];
  acceptLanguage: string;
  timezone: string;
  countryCode: string;
  geoSource: 'MMDB' | 'HTTP_PROXY' | 'RANDOM';
  hardwareConcurrency: number;
  deviceMemory: number;
  webglVendor: string;
  webglRenderer: string;
  noiseSeed: number;
}

export interface ChromeRuntimeStatus {
  chromeInstalled: boolean;
  chromeExecutablePath: string | null;
  chromeVersion: string | null;
  edgeInstalled: boolean;
  playwrightChromiumInstalled: boolean;
  ready: boolean;
}

const FALLBACK_CHROME_VERSIONS = [
  '134.0.0.0',
  '135.0.0.0',
  '136.0.0.0',
  '137.0.0.0',
  '138.0.0.0',
];

const WEBGL_BY_OS: Record<ChromeOsKey, Array<[string, string]>> = {
  Windows: [
    [
      'Google Inc. (NVIDIA)',
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ],
    [
      'Google Inc. (NVIDIA)',
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ],
    [
      'Google Inc. (NVIDIA)',
      'ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 SUPER Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ],
    [
      'Google Inc. (Intel)',
      'ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ],
    [
      'Google Inc. (Intel)',
      'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ],
    [
      'Google Inc. (AMD)',
      'ANGLE (AMD, AMD Radeon RX 580 Series Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ],
    [
      'Google Inc. (AMD)',
      'ANGLE (AMD, AMD Radeon RX 6600 Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ],
    [
      'Google Inc. (AMD)',
      'ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ],
  ],
  macOS: [
    ['Google Inc. (Apple)', 'ANGLE (Apple, Apple M1, OpenGL 4.1)'],
    ['Google Inc. (Apple)', 'ANGLE (Apple, Apple M2 Pro, OpenGL 4.1)'],
    ['Google Inc. (Apple)', 'ANGLE (Apple, Apple M3, OpenGL 4.1)'],
    ['Google Inc. (Intel)', 'ANGLE (Intel, Intel(R) Iris(TM) Plus Graphics 655, OpenGL 4.1)'],
  ],
  Linux: [
    ['Google Inc. (Intel)', 'ANGLE (Intel, Mesa Intel(R) UHD Graphics (CML GT2), OpenGL 4.6)'],
    ['Google Inc. (NVIDIA)', 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650/PCIe/SSE2, OpenGL 4.6)'],
    ['Google Inc. (AMD)', 'ANGLE (AMD, AMD Radeon RX 580 Series (radeonsi, polaris10), OpenGL 4.6)'],
  ],
};

const PLATFORM_BY_OS: Record<
  ChromeOsKey,
  { uaToken: string; navPlatform: string; chPlatform: string }
> = {
  Windows: {
    uaToken: 'Windows NT 10.0; Win64; x64',
    navPlatform: 'Win32',
    chPlatform: 'Windows',
  },
  macOS: {
    uaToken: 'Macintosh; Intel Mac OS X 10_15_7',
    navPlatform: 'MacIntel',
    chPlatform: 'macOS',
  },
  Linux: {
    uaToken: 'X11; Linux x86_64',
    navPlatform: 'Linux x86_64',
    chPlatform: 'Linux',
  },
};

const SCREENS: Array<[number, number]> = [
  [1920, 1080],
  [2560, 1440],
  [1536, 864],
  [1440, 900],
  [1366, 768],
  [1600, 900],
];

const HARDWARE_CONCURRENCY = [4, 6, 8, 12, 16];
const DEVICE_MEMORY = [4, 8, 16];

const COUNTRY_LOCALE_TABLE: Record<
  string,
  { locale: string; languages: string[]; defaultTimezone: string }
> = {
  US: { locale: 'en-US', languages: ['en-US', 'en'], defaultTimezone: 'America/New_York' },
  GB: { locale: 'en-GB', languages: ['en-GB', 'en'], defaultTimezone: 'Europe/London' },
  CA: { locale: 'en-CA', languages: ['en-CA', 'en'], defaultTimezone: 'America/Toronto' },
  AU: { locale: 'en-AU', languages: ['en-AU', 'en'], defaultTimezone: 'Australia/Sydney' },
  SG: { locale: 'en-SG', languages: ['en-SG', 'en'], defaultTimezone: 'Asia/Singapore' },
  ID: { locale: 'id-ID', languages: ['id-ID', 'id', 'en-US', 'en'], defaultTimezone: 'Asia/Jakarta' },
  TH: { locale: 'th-TH', languages: ['th-TH', 'th', 'en-US', 'en'], defaultTimezone: 'Asia/Bangkok' },
  VN: { locale: 'vi-VN', languages: ['vi-VN', 'vi', 'en-US', 'en'], defaultTimezone: 'Asia/Ho_Chi_Minh' },
  MY: { locale: 'ms-MY', languages: ['ms-MY', 'ms', 'en-US', 'en'], defaultTimezone: 'Asia/Kuala_Lumpur' },
  PH: { locale: 'en-PH', languages: ['en-PH', 'en'], defaultTimezone: 'Asia/Manila' },
  BR: { locale: 'pt-BR', languages: ['pt-BR', 'pt', 'en-US', 'en'], defaultTimezone: 'America/Sao_Paulo' },
  PT: { locale: 'pt-PT', languages: ['pt-PT', 'pt', 'en'], defaultTimezone: 'Europe/Lisbon' },
  DE: { locale: 'de-DE', languages: ['de-DE', 'de', 'en'], defaultTimezone: 'Europe/Berlin' },
  AT: { locale: 'de-AT', languages: ['de-AT', 'de', 'en'], defaultTimezone: 'Europe/Vienna' },
  CH: { locale: 'de-CH', languages: ['de-CH', 'de', 'en'], defaultTimezone: 'Europe/Zurich' },
  FR: { locale: 'fr-FR', languages: ['fr-FR', 'fr', 'en'], defaultTimezone: 'Europe/Paris' },
  BE: { locale: 'fr-BE', languages: ['fr-BE', 'fr', 'nl', 'en'], defaultTimezone: 'Europe/Brussels' },
  NL: { locale: 'nl-NL', languages: ['nl-NL', 'nl', 'en'], defaultTimezone: 'Europe/Amsterdam' },
  ES: { locale: 'es-ES', languages: ['es-ES', 'es', 'en'], defaultTimezone: 'Europe/Madrid' },
  MX: { locale: 'es-MX', languages: ['es-MX', 'es', 'en'], defaultTimezone: 'America/Mexico_City' },
  AR: { locale: 'es-AR', languages: ['es-AR', 'es', 'en'], defaultTimezone: 'America/Argentina/Buenos_Aires' },
  CO: { locale: 'es-CO', languages: ['es-CO', 'es', 'en'], defaultTimezone: 'America/Bogota' },
  CL: { locale: 'es-CL', languages: ['es-CL', 'es', 'en'], defaultTimezone: 'America/Santiago' },
  IT: { locale: 'it-IT', languages: ['it-IT', 'it', 'en'], defaultTimezone: 'Europe/Rome' },
  PL: { locale: 'pl-PL', languages: ['pl-PL', 'pl', 'en'], defaultTimezone: 'Europe/Warsaw' },
  RU: { locale: 'ru-RU', languages: ['ru-RU', 'ru', 'en'], defaultTimezone: 'Europe/Moscow' },
  UA: { locale: 'uk-UA', languages: ['uk-UA', 'uk', 'en'], defaultTimezone: 'Europe/Kyiv' },
  TR: { locale: 'tr-TR', languages: ['tr-TR', 'tr', 'en'], defaultTimezone: 'Europe/Istanbul' },
  JP: { locale: 'ja-JP', languages: ['ja-JP', 'ja', 'en-US', 'en'], defaultTimezone: 'Asia/Tokyo' },
  KR: { locale: 'ko-KR', languages: ['ko-KR', 'ko', 'en-US', 'en'], defaultTimezone: 'Asia/Seoul' },
  TW: { locale: 'zh-TW', languages: ['zh-TW', 'zh', 'en'], defaultTimezone: 'Asia/Taipei' },
  HK: { locale: 'zh-HK', languages: ['zh-HK', 'zh', 'en'], defaultTimezone: 'Asia/Hong_Kong' },
  IN: { locale: 'en-IN', languages: ['en-IN', 'en', 'hi'], defaultTimezone: 'Asia/Kolkata' },
  SE: { locale: 'sv-SE', languages: ['sv-SE', 'sv', 'en'], defaultTimezone: 'Europe/Stockholm' },
  NO: { locale: 'nb-NO', languages: ['nb-NO', 'nb', 'en'], defaultTimezone: 'Europe/Oslo' },
  FI: { locale: 'fi-FI', languages: ['fi-FI', 'fi', 'en'], defaultTimezone: 'Europe/Helsinki' },
  DK: { locale: 'da-DK', languages: ['da-DK', 'da', 'en'], defaultTimezone: 'Europe/Copenhagen' },
  CZ: { locale: 'cs-CZ', languages: ['cs-CZ', 'cs', 'en'], defaultTimezone: 'Europe/Prague' },
  RO: { locale: 'ro-RO', languages: ['ro-RO', 'ro', 'en'], defaultTimezone: 'Europe/Bucharest' },
  ZA: { locale: 'en-ZA', languages: ['en-ZA', 'en'], defaultTimezone: 'Africa/Johannesburg' },
  AE: { locale: 'en-AE', languages: ['en-AE', 'ar', 'en'], defaultTimezone: 'Asia/Dubai' },
};

const RANDOM_GEO_COUNTRIES = ['US', 'GB', 'DE', 'FR', 'CA', 'AU', 'SG', 'NL', 'ID', 'JP'];

function pickRandom<T>(arr: readonly T[]): T {
  return arr[crypto.randomInt(0, arr.length)];
}

export function buildAcceptLanguageHeader(languages: readonly string[]): string {
  if (!languages.length) return 'en-US,en;q=0.9';
  const parts: string[] = [languages[0]];
  let q = 0.9;
  for (let i = 1; i < languages.length; i++) {
    parts.push(`${languages[i]};q=${q.toFixed(1)}`);
    q = Math.max(0.1, Number((q - 0.1).toFixed(1)));
  }
  return parts.join(',');
}

export function mapCountryToLocaleInfo(
  countryCode: string,
  timezoneOverride?: string | null,
  source: 'MMDB' | 'HTTP_PROXY' | 'RANDOM' = 'MMDB',
  ip: string | null = null
): ChromeGeoIpInfo {
  const cc = (countryCode || 'US').trim().toUpperCase();
  const entry = COUNTRY_LOCALE_TABLE[cc] ?? COUNTRY_LOCALE_TABLE.US;
  const tz =
    timezoneOverride && timezoneOverride.trim() && timezoneOverride !== 'None'
      ? timezoneOverride.trim()
      : entry.defaultTimezone;
  return {
    ip,
    countryCode: cc,
    timezone: tz,
    locale: entry.locale,
    languages: [...entry.languages],
    acceptLanguage: buildAcceptLanguageHeader(entry.languages),
    source,
  };
}

export function detectHostOsKey(): ChromeOsKey {
  if (process.platform === 'darwin') return 'macOS';
  if (process.platform === 'linux') return 'Linux';
  return 'Windows';
}

export function detectInstalledChromeExecutable(): {
  executablePath: string | null;
  version: string | null;
} {
  const candidates: string[] =
    process.platform === 'win32'
      ? [
          path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
          path.join(
            process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)',
            'Google',
            'Chrome',
            'Application',
            'chrome.exe'
          ),
          path.join(
            process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
            'Google',
            'Chrome',
            'Application',
            'chrome.exe'
          ),
        ]
      : process.platform === 'darwin'
        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
        : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

  for (const candidate of candidates) {
    if (!candidate || !fs.existsSync(candidate)) continue;
    let version: string | null = null;
    if (process.platform === 'win32') {
      try {
        const verDirs = fs
          .readdirSync(path.dirname(candidate))
          .filter((d) => /^\d+\.\d+\.\d+\.\d+$/.test(d))
          .sort((a, b) => {
            const pa = a.split('.').map(Number);
            const pb = b.split('.').map(Number);
            for (let i = 0; i < 4; i++) {
              if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
            }
            return 0;
          });
        if (verDirs.length > 0) {
          version = verDirs[verDirs.length - 1];
        }
      } catch {
        // ignore version folder read error
      }
    }
    return { executablePath: candidate, version };
  }

  return { executablePath: null, version: null };
}

function detectInstalledEdgeExecutable(): boolean {
  if (process.platform !== 'win32') return false;
  const candidates = [
    path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ];
  return candidates.some((p) => fs.existsSync(p));
}

export function detectChromeRuntimeStatus(): ChromeRuntimeStatus {
  const chromeDet = detectInstalledChromeExecutable();
  const edgeInstalled = detectInstalledEdgeExecutable();
  let playwrightChromiumInstalled = false;
  try {
    const pwPath = chromium.executablePath();
    playwrightChromiumInstalled = Boolean(pwPath && fs.existsSync(pwPath));
  } catch {
    playwrightChromiumInstalled = false;
  }
  return {
    chromeInstalled: Boolean(chromeDet.executablePath),
    chromeExecutablePath: chromeDet.executablePath,
    chromeVersion: chromeDet.version,
    edgeInstalled,
    playwrightChromiumInstalled,
    ready: Boolean(chromeDet.executablePath || edgeInstalled || playwrightChromiumInstalled),
  };
}

let cachedMmdbReader: {
  filePath: string;
  mtimeMs: number;
  reader: { get: (ip: string) => any };
} | null = null;

function findLocalGeoipMmdbPath(): string | null {
  try {
    const mmdbDir = path.join(INSTALL_DIR, 'geoip', 'mmdb');
    if (!fs.existsSync(mmdbDir)) return null;
    const files = fs
      .readdirSync(mmdbDir)
      .filter((f) => f.toLowerCase().endsWith('.mmdb'))
      .sort((a, b) => {
        const aComb = a.includes('combined') ? 0 : 1;
        const bComb = b.includes('combined') ? 0 : 1;
        return aComb - bComb;
      });
    return files.length > 0 ? path.join(mmdbDir, files[0]) : null;
  } catch {
    return null;
  }
}

export async function lookupGeoIpInLocalMmdb(ip: string): Promise<ChromeGeoIpInfo | null> {
  if (!ip || net.isIP(ip) === 0) return null;
  const mmdbPath = findLocalGeoipMmdbPath();
  if (!mmdbPath) return null;

  try {
    const stat = fs.statSync(mmdbPath);
    if (
      !cachedMmdbReader ||
      cachedMmdbReader.filePath !== mmdbPath ||
      cachedMmdbReader.mtimeMs !== stat.mtimeMs
    ) {
      const { Reader } = await import('maxmind');
      const buf = fs.readFileSync(mmdbPath);
      cachedMmdbReader = {
        filePath: mmdbPath,
        mtimeMs: stat.mtimeMs,
        reader: new Reader(buf),
      };
    }

    const rec = cachedMmdbReader.reader.get(ip) as
      | {
          country?: { iso_code?: string };
          registered_country?: { iso_code?: string };
          location?: { time_zone?: string };
        }
      | null;
    if (!rec) return null;

    const cc = rec.country?.iso_code || rec.registered_country?.iso_code;
    const tz = rec.location?.time_zone;
    if (!cc && !tz) return null;

    return mapCountryToLocaleInfo(cc || 'US', tz || null, 'MMDB', ip);
  } catch {
    return null;
  }
}

function fetchHttpGeoViaProxy(
  proxyUrlStr: string,
  timeoutMs = 4500
): Promise<ChromeGeoIpInfo | null> {
  return new Promise((resolve) => {
    let parsedProxy: URL;
    try {
      parsedProxy = new URL(proxyUrlStr);
    } catch {
      resolve(null);
      return;
    }
    if (parsedProxy.protocol !== 'http:') {
      resolve(null);
      return;
    }

    const targetUrl = 'http://ip-api.com/json/?fields=status,countryCode,timezone,query';
    const headers: Record<string, string> = {
      Host: 'ip-api.com',
      'User-Agent': 'curl/8.7.1',
      Connection: 'close',
    };
    if (parsedProxy.username || parsedProxy.password) {
      const creds = `${decodeURIComponent(parsedProxy.username)}:${decodeURIComponent(parsedProxy.password)}`;
      headers['Proxy-Authorization'] = `Basic ${Buffer.from(creds).toString('base64')}`;
    }

    let settled = false;
    const finish = (val: ChromeGeoIpInfo | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const req = http.request(
      {
        host: parsedProxy.hostname,
        port: Number(parsedProxy.port) || 80,
        method: 'GET',
        path: targetUrl,
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        if ((res.statusCode ?? 0) < 200 || (res.statusCode ?? 0) >= 300) {
          res.resume();
          finish(null);
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total <= 4096) chunks.push(chunk);
        });
        res.on('end', () => {
          try {
            const data = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
              status?: string;
              countryCode?: string;
              timezone?: string;
              query?: string;
            };
            if (data.countryCode || data.timezone) {
              finish(
                mapCountryToLocaleInfo(
                  data.countryCode || 'US',
                  data.timezone || null,
                  'HTTP_PROXY',
                  data.query && net.isIP(data.query) !== 0 ? data.query : null
                )
              );
              return;
            }
          } catch {
            // ignore malformed JSON
          }
          finish(null);
        });
        res.on('error', () => finish(null));
      }
    );
    req.on('timeout', () => {
      req.destroy();
      finish(null);
    });
    req.on('error', () => finish(null));
    req.end();
  });
}

/**
 * Menyelesaikan informasi GeoIP (negara, timezone, locale, Accept-Language) secara segar
 * dari exit IP proxy aktif. Memprioritaskan database lokal GeoIP AIO (.mmdb) agar 0-byte & <1ms,
 * lalu fallback ke lookup HTTP ringan melalui proxy bila .mmdb belum tersedia di VPS.
 */
export async function resolveGeoIpProfileForProxy(
  proxyUrl: string,
  timeoutMs = 5500
): Promise<ChromeGeoIpInfo | null> {
  if (!proxyUrl) return null;

  const hasLocalMmdb = Boolean(findLocalGeoipMmdbPath());
  if (hasLocalMmdb) {
    const exitIp = await resolveProxyExitIp(proxyUrl, Math.min(4500, timeoutMs));
    if (exitIp) {
      const mmdbGeo = await lookupGeoIpInLocalMmdb(exitIp);
      if (mmdbGeo) return mmdbGeo;
    }
  }

  return fetchHttpGeoViaProxy(proxyUrl, Math.min(4500, timeoutMs));
}

/**
 * Menghasilkan satu profil fingerprint Chrome/Chromium unik & konsisten secara internal
 * (1 akun = 1 fingerprint): UA selaras versi Chrome terpasang, Client Hints, WebGL per-OS,
 * layar/viewport realistis, CPU/RAM, noise Canvas/Audio deterministik, & GeoIP proxy.
 */
export function generateChromeFingerprintProfile(options?: {
  geo?: ChromeGeoIpInfo | null;
  osKey?: ChromeOsKey;
  chromeVersion?: string | null;
  tileRect?: WindowRect | null;
  headless?: boolean;
}): ChromeFingerprintProfile {
  const osKey = options?.osKey ?? detectHostOsKey();
  const platformSpec = PLATFORM_BY_OS[osKey];

  let rawVersion = options?.chromeVersion?.trim() || null;
  if (!rawVersion) {
    const detected = detectInstalledChromeExecutable();
    rawVersion = detected.version;
  }
  const majorMatch = rawVersion?.match(/^(\d+)/);
  const chromeMajor = majorMatch ? majorMatch[1] : pickRandom(FALLBACK_CHROME_VERSIONS).split('.')[0];
  // Chrome modern mengurangi UA string menjadi `<major>.0.0.0` (User-Agent Reduction)
  const chromeVersion = `${chromeMajor}.0.0.0`;

  let [sw, sh] = pickRandom(SCREENS);
  let vw = sw - pickRandom([0, 0, 16, 32]);
  let vh = sh - pickRandom([74, 88, 110, 120]);

  if (!options?.headless && options?.tileRect) {
    const tw = Math.max(360, Math.round(options.tileRect.width));
    const th = Math.max(320, Math.round(options.tileRect.height));
    // Pastikan screen selalu >= ukuran jendela tile agar konsisten
    sw = Math.max(sw, tw);
    sh = Math.max(sh, th + 40);
    vw = tw;
    vh = Math.max(260, th - 84);
  }

  const geo =
    options?.geo ??
    mapCountryToLocaleInfo(pickRandom(RANDOM_GEO_COUNTRIES), null, 'RANDOM', null);

  const [webglVendor, webglRenderer] = pickRandom(WEBGL_BY_OS[osKey]);
  const hardwareConcurrency = pickRandom(HARDWARE_CONCURRENCY);
  const deviceMemory = pickRandom(DEVICE_MEMORY);
  // Seed deterministik unik per akun [0.000100 .. 0.999900]
  const noiseSeed = Number(((crypto.randomInt(100, 999900)) / 1_000_000).toFixed(6));
  const id = crypto.randomBytes(4).toString('hex');

  const userAgent = `Mozilla/5.0 (${platformSpec.uaToken}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;

  return {
    id,
    userAgent,
    chromeVersion,
    chromeMajor,
    navPlatform: platformSpec.navPlatform,
    chPlatform: platformSpec.chPlatform,
    osKey,
    screen: { width: sw, height: sh },
    viewport: { width: vw, height: vh },
    locale: geo.locale,
    languages: [...geo.languages],
    acceptLanguage: geo.acceptLanguage,
    timezone: geo.timezone,
    countryCode: geo.countryCode,
    geoSource: geo.source,
    hardwareConcurrency,
    deviceMemory,
    webglVendor,
    webglRenderer,
    noiseSeed,
  };
}

export function buildChromeClientHintsHeaders(
  profile: ChromeFingerprintProfile
): Record<string, string> {
  const major = profile.chromeMajor;
  const brands = `"Chromium";v="${major}", "Google Chrome";v="${major}", "Not.A/Brand";v="99"`;
  return {
    'Accept-Language': profile.acceptLanguage,
    'sec-ch-ua': brands,
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': `"${profile.chPlatform}"`,
  };
}

export interface ChromeCdpUserAgentOverride {
  userAgent: string;
  acceptLanguage: string;
  platform: string;
  userAgentMetadata: {
    brands: Array<{ brand: string; version: string }>;
    fullVersionList: Array<{ brand: string; version: string }>;
    fullVersion: string;
    platform: string;
    platformVersion: string;
    architecture: string;
    model: string;
    mobile: boolean;
    bitness: string;
    wow64: boolean;
  };
}

/**
 * Menghasilkan payload CDP `Network.setUserAgentOverride` agar Chrome/Chromium mengirim
 * User-Agent, Accept-Language, dan Client Hints (`sec-ch-ua*`) secara native tanpa
 * menyisipkan header manual via `extraHTTPHeaders` (yang bisa merusak CORS preflight).
 */
export function buildChromeCdpUserAgentOverride(
  profile: ChromeFingerprintProfile
): ChromeCdpUserAgentOverride {
  const major = profile.chromeMajor;
  return {
    userAgent: profile.userAgent,
    acceptLanguage: profile.acceptLanguage,
    platform: profile.navPlatform,
    userAgentMetadata: {
      brands: [
        { brand: 'Chromium', version: major },
        { brand: 'Google Chrome', version: major },
        { brand: 'Not.A/Brand', version: '99' },
      ],
      fullVersionList: [
        { brand: 'Chromium', version: profile.chromeVersion },
        { brand: 'Google Chrome', version: profile.chromeVersion },
        { brand: 'Not.A/Brand', version: '99.0.0.0' },
      ],
      fullVersion: profile.chromeVersion,
      platform: profile.chPlatform,
      platformVersion: profile.chPlatform === 'Windows' ? '15.0.0' : '14.0.0',
      architecture: profile.chPlatform === 'macOS' ? 'arm' : 'x86',
      model: '',
      mobile: false,
      bitness: '64',
      wow64: false,
    },
  };
}

/**
 * Menghasilkan skrip JS `addInitScript` yang disuntikkan sebelum dokumen dimuat untuk menyelaraskan
 * properti JS navigator, Client Hints (`userAgentData`), screen, WebGL, Canvas, & AudioContext
 * secara konsisten dan deterministik per akun (tanpa mengubah jejak di luar halaman target).
 */
export function buildChromeFingerprintInitScript(profile: ChromeFingerprintProfile): string {
  const cfgJson = JSON.stringify({
    navPlatform: profile.navPlatform,
    chPlatform: profile.chPlatform,
    chromeMajor: profile.chromeMajor,
    chromeVersion: profile.chromeVersion,
    hardwareConcurrency: profile.hardwareConcurrency,
    deviceMemory: profile.deviceMemory,
    languages: profile.languages,
    language: profile.languages[0] || profile.locale,
    screenWidth: profile.screen.width,
    screenHeight: profile.screen.height,
    webglVendor: profile.webglVendor,
    webglRenderer: profile.webglRenderer,
    noiseSeed: profile.noiseSeed,
  });

  return `(function() {
  'use strict';
  var cfg = ${cfgJson};
  var defProp = function(obj, prop, getter) {
    try {
      Object.defineProperty(obj, prop, {
        get: getter,
        configurable: true
      });
    } catch (_e) {}
  };

  var navProto = Object.getPrototypeOf(navigator) || navigator;
  if (navigator.webdriver === true) {
    defProp(navProto, 'webdriver', function() { return false; });
  }
  defProp(navProto, 'platform', function() { return cfg.navPlatform; });
  defProp(navProto, 'hardwareConcurrency', function() { return cfg.hardwareConcurrency; });
  defProp(navProto, 'deviceMemory', function() { return cfg.deviceMemory; });
  defProp(navProto, 'language', function() { return cfg.language; });
  defProp(navProto, 'languages', function() { return cfg.languages.slice(); });

  // Selaraskan navigator.userAgentData dengan header sec-ch-ua
  try {
    var brands = [
      { brand: 'Chromium', version: cfg.chromeMajor },
      { brand: 'Google Chrome', version: cfg.chromeMajor },
      { brand: 'Not.A/Brand', version: '99' }
    ];
    var fullBrands = [
      { brand: 'Chromium', version: cfg.chromeVersion },
      { brand: 'Google Chrome', version: cfg.chromeVersion },
      { brand: 'Not.A/Brand', version: '99.0.0.0' }
    ];
    var uaDataObj = {
      brands: brands,
      mobile: false,
      platform: cfg.chPlatform,
      getHighEntropyValues: function(hints) {
        var out = {
          brands: brands,
          mobile: false,
          platform: cfg.chPlatform
        };
        if (Array.isArray(hints)) {
          if (hints.indexOf('architecture') !== -1) out.architecture = cfg.chPlatform === 'macOS' ? 'arm' : 'x86';
          if (hints.indexOf('bitness') !== -1) out.bitness = '64';
          if (hints.indexOf('fullVersionList') !== -1) out.fullVersionList = fullBrands;
          if (hints.indexOf('model') !== -1) out.model = '';
          if (hints.indexOf('platformVersion') !== -1) out.platformVersion = cfg.chPlatform === 'Windows' ? '15.0.0' : '14.0.0';
          if (hints.indexOf('uaFullVersion') !== -1) out.uaFullVersion = cfg.chromeVersion;
          if (hints.indexOf('wow64') !== -1) out.wow64 = false;
        }
        return Promise.resolve(out);
      },
      toJSON: function() {
        return { brands: brands, mobile: false, platform: cfg.chPlatform };
      }
    };
    defProp(navProto, 'userAgentData', function() { return uaDataObj; });
  } catch (_e) {}

  // Properti layar konsisten (screen >= viewport)
  var scrProto = Object.getPrototypeOf(screen) || screen;
  defProp(scrProto, 'width', function() { return cfg.screenWidth; });
  defProp(scrProto, 'height', function() { return cfg.screenHeight; });
  defProp(scrProto, 'availWidth', function() { return cfg.screenWidth; });
  defProp(scrProto, 'availHeight', function() { return Math.max(400, cfg.screenHeight - 40); });
  defProp(scrProto, 'colorDepth', function() { return 24; });
  defProp(scrProto, 'pixelDepth', function() { return 24; });

  if (!window.chrome) {
    try { window.chrome = { runtime: {} }; } catch (_e) {}
  }

  // Normalisasi query permission notifications
  try {
    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      var origQuery = navigator.permissions.query.bind(navigator.permissions);
      navigator.permissions.query = function(p) {
        if (p && p.name === 'notifications' && typeof Notification !== 'undefined') {
          return Promise.resolve({ state: Notification.permission });
        }
        return origQuery(p);
      };
    }
  } catch (_e) {}

  // WebGL UNMASKED_VENDOR / UNMASKED_RENDERER konsisten per-OS
  try {
    var patchWebGL = function(proto) {
      if (!proto || typeof proto.getParameter !== 'function') return;
      var origGetParam = proto.getParameter;
      proto.getParameter = function(param) {
        if (param === 37445) return cfg.webglVendor;
        if (param === 37446) return cfg.webglRenderer;
        return origGetParam.call(this, param);
      };
    };
    if (typeof WebGLRenderingContext !== 'undefined') patchWebGL(WebGLRenderingContext.prototype);
    if (typeof WebGL2RenderingContext !== 'undefined') patchWebGL(WebGL2RenderingContext.prototype);
  } catch (_e) {}

  // Canvas 2D noise deterministik per-akun (halus +-1 LSB agar tidak merusak render visual)
  try {
    if (typeof CanvasRenderingContext2D !== 'undefined' && CanvasRenderingContext2D.prototype.getImageData) {
      var origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function(x, y, w, h) {
        var img = origGetImageData.call(this, x, y, w, h);
        var data = img && img.data;
        if (data && data.length >= 4) {
          var step = Math.max(4, Math.floor(data.length / 64) * 4);
          for (var i = 0; i < data.length; i += step) {
            var delta = Math.sin(cfg.noiseSeed * (i + 17)) >= 0 ? 1 : -1;
            data[i] = Math.min(255, Math.max(0, data[i] + delta));
          }
        }
        return img;
      };
    }
  } catch (_e) {}

  // AudioContext noise deterministik halus per-akun
  try {
    if (typeof AnalyserNode !== 'undefined' && AnalyserNode.prototype.getFloatFrequencyData) {
      var origFreq = AnalyserNode.prototype.getFloatFrequencyData;
      AnalyserNode.prototype.getFloatFrequencyData = function(arr) {
        origFreq.call(this, arr);
        var offset = (cfg.noiseSeed - 0.5) * 1e-4;
        for (var i = 0; i < arr.length; i++) {
          arr[i] += offset;
        }
      };
    }
    if (typeof AudioBuffer !== 'undefined' && AudioBuffer.prototype.getChannelData) {
      var origChan = AudioBuffer.prototype.getChannelData;
      AudioBuffer.prototype.getChannelData = function(channel) {
        var buf = origChan.call(this, channel);
        if (buf && buf.length > 0 && !buf.__rageNoised) {
          var step = Math.max(1, Math.floor(buf.length / 128));
          for (var i = 0; i < buf.length; i += step) {
            buf[i] += Math.sin(cfg.noiseSeed * (i + 31)) * 1e-6;
          }
          try { Object.defineProperty(buf, '__rageNoised', { value: true }); } catch (_e) {}
        }
        return buf;
      };
    }
  } catch (_e) {}
})();`;
}
