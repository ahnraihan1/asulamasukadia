import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { INSTALL_DIR } from 'camoucat';
import { MMDB_DIR } from 'camoucore/geolocation.js';
import { chromium, type Browser, type BrowserContext, type CDPSession, type Page } from 'playwright';

import { resolveProxyExitIp } from './camoufoxService.js';
import {
  handlePlaywrightStaticMediaRoute,
  isBlockedByDataSaver,
  isDecorativeRobloxMediaUrl,
  isStaticMediaPolicyActive,
  normalizeProxyStaticBypassMode,
  TRANSPARENT_1X1_GIF_BUFFER,
  type ProxyStaticBypassMode,
} from './localProxyBridge.js';
import { buildStripDecorativeBgInitScript } from './robloxFormFiller.js';
import type { WindowRect } from './windowTiling.js';

export const CHROME_APP_IDLE_DARK_URL =
  'data:text/html,<html><body style=background:%230b0b12></body></html>';

export const CHROME_PROXY_BYPASS_LIST =
  'localhost;127.0.0.1;omocaptcha.com;*.omocaptcha.com;omocaptcha.net;*.omocaptcha.net;yescaptcha.com;*.yescaptcha.com;*.cloudemulator.net;2captcha.com;*.2captcha.com;capsolver.com;*.capsolver.com;capmonster.cloud;*.capmonster.cloud;anti-captcha.com;*.anti-captcha.com;ez-captcha.com;*.ez-captcha.com';

export const CHROME_PROXY_LOCAL_ONLY_BYPASS = 'localhost;127.0.0.1';

export function getChromeProxyBypassList(dataSaver = true): string {
  return dataSaver ? CHROME_PROXY_BYPASS_LIST : CHROME_PROXY_LOCAL_ONLY_BYPASS;
}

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
  edgeExecutablePath?: string | null;
  edgeVersion?: string | null;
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

export function detectInstalledEdgeExecutableInfo(): {
  executablePath: string | null;
  version: string | null;
} {
  const candidates: string[] =
    process.platform === 'win32'
      ? [
          path.join(
            process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)',
            'Microsoft',
            'Edge',
            'Application',
            'msedge.exe'
          ),
          path.join(
            process.env.PROGRAMFILES || 'C:\\Program Files',
            'Microsoft',
            'Edge',
            'Application',
            'msedge.exe'
          ),
          path.join(
            process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
            'Microsoft',
            'Edge',
            'Application',
            'msedge.exe'
          ),
        ]
      : process.platform === 'darwin'
        ? ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
        : ['/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable'];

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

function detectInstalledEdgeExecutablePath(): string | null {
  return detectInstalledEdgeExecutableInfo().executablePath;
}

function detectInstalledEdgeExecutable(): boolean {
  return Boolean(detectInstalledEdgeExecutablePath());
}

export function detectChromiumFamilyExecutable(): {
  executablePath: string | null;
  processName: 'chrome.exe' | 'msedge.exe' | 'chromium.exe';
  label: string;
} {
  const chromeDet = detectInstalledChromeExecutable();
  if (chromeDet.executablePath) {
    return {
      executablePath: chromeDet.executablePath,
      processName: 'chrome.exe',
      label: 'CHROME_FINGERPRINT',
    };
  }
  const edgePath = detectInstalledEdgeExecutablePath();
  if (edgePath) {
    return {
      executablePath: edgePath,
      processName: 'msedge.exe',
      label: 'CHROME_FINGERPRINT (Edge)',
    };
  }
  try {
    const pwPath = chromium.executablePath();
    if (pwPath && fs.existsSync(pwPath)) {
      return {
        executablePath: pwPath,
        processName: 'chromium.exe',
        label: 'CHROME_FINGERPRINT (Chromium)',
      };
    }
  } catch {
    // ignore
  }
  return { executablePath: null, processName: 'chrome.exe', label: 'CHROME_FINGERPRINT' };
}

export function detectChromeRuntimeStatus(): ChromeRuntimeStatus {
  const chromeDet = detectInstalledChromeExecutable();
  const edgeDet = detectInstalledEdgeExecutableInfo();
  const edgeInstalled = Boolean(edgeDet.executablePath);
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
    edgeExecutablePath: edgeDet.executablePath,
    edgeVersion: edgeDet.version,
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
  const candidateDirs = Array.from(new Set([MMDB_DIR, path.join(INSTALL_DIR, 'geoip', 'mmdb')]));
  for (const mmdbDir of candidateDirs) {
    try {
      if (!mmdbDir || !fs.existsSync(mmdbDir)) continue;
      const files = fs
        .readdirSync(mmdbDir)
        .filter((f) => f.toLowerCase().endsWith('.mmdb'))
        .sort((a, b) => {
          const aComb = a.includes('combined') ? 0 : 1;
          const bComb = b.includes('combined') ? 0 : 1;
          return aComb - bComb;
        });
      if (files.length > 0) {
        return path.join(mmdbDir, files[0]);
      }
    } catch {
      // try next candidate dir
    }
  }
  return null;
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

export interface PersistentChromeAppWorker {
  workerId: number;
  browser: Browser;
  context: BrowserContext;
  page: Page;
  cdp: CDPSession;
  childPid: number | null;
  profileDir: string;
  executableLabel: string;
  processName: 'chrome.exe' | 'msedge.exe' | 'chromium.exe';
  headless: boolean;
  compactApp: boolean;
  proxyServer: string | null;
  dataSaver: boolean;
  blockHeavyMedia: boolean;
  staticBypassMode: ProxyStaticBypassMode;
  staticBypassRules: string;
  disableImages: boolean;
  lastFpScriptId: string | null;
  lastBgScriptId: string | null;
  routeInstalled: boolean;
  closed: boolean;
}

const ROBLOX_CDP_CLEAR_ORIGINS = [
  'https://www.roblox.com',
  'https://web.roblox.com',
  'https://roblox.com',
  'https://auth.roblox.com',
  'https://apis.roblox.com',
  'https://users.roblox.com',
  'https://captcha.roblox.com',
  'https://roblox-api.arkoselabs.com',
  'https://client-api.arkoselabs.com',
] as const;

async function waitForDevToolsActivePort(
  userDataDir: string,
  timeoutMs = 12_000
): Promise<string> {
  const portFile = path.join(userDataDir, 'DevToolsActivePort');
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(portFile)) {
      try {
        const raw = fs.readFileSync(portFile, 'utf8').trim();
        const lines = raw.split(/\r?\n/);
        const port = Number(lines[0]);
        if (Number.isInteger(port) && port > 0 && port <= 65535) {
          return `http://127.0.0.1:${port}`;
        }
      } catch {
        // retry while Chrome finishes writing
      }
    }
    await new Promise((r) => setTimeout(r, 75));
  }
  throw new Error('Timeout menunggu DevToolsActivePort Chrome (--app CDP)');
}

export function sanitizeChromeWorkerProfileBeforeLaunch(
  profileDir: string,
  options?: { preservePreferences?: boolean }
): void {
  for (const lockName of [
    'DevToolsActivePort',
    'SingletonLock',
    'SingletonSocket',
    'SingletonCookie',
    'lockfile',
  ]) {
    const lp = path.join(profileDir, lockName);
    if (fs.existsSync(lp)) {
      try {
        fs.rmSync(lp, { force: true });
      } catch {
        // ignore
      }
    }
  }
  if (options?.preservePreferences) {
    return;
  }
  const prefPath = path.join(profileDir, 'Default', 'Preferences');
  if (fs.existsSync(prefPath)) {
    try {
      const prefObj = JSON.parse(fs.readFileSync(prefPath, 'utf8')) as {
        profile?: Record<string, unknown>;
        session?: Record<string, unknown>;
      };
      if (!prefObj.profile || typeof prefObj.profile !== 'object') prefObj.profile = {};
      prefObj.profile.exit_type = 'Normal';
      prefObj.profile.exited_cleanly = true;
      if (!prefObj.session || typeof prefObj.session !== 'object') prefObj.session = {};
      prefObj.session.restore_on_startup = 5;
      fs.writeFileSync(prefPath, JSON.stringify(prefObj), 'utf8');
    } catch {
      // ignore malformed Preferences
    }
  }
}

/**
 * Meluncurkan Google Chrome / Edge / Chromium dalam mode Compact App (`--app=data:text/html,...`)
 * tanpa tab bar / address bar (rapi 5×4 untuk 20 worker) dan terhubung murni lewat Node.js CDP
 * (`chromium.connectOverCDP`), sehingga autofill berjalan 100% di Node.js tanpa ekstensi Violentmonkey
 * dan jendela dapat dipakai ulang antar-akun (~170ms) dengan hot-swap fingerprint penuh via CDP.
 */
export async function launchChromeFingerprintAppCdp(params: {
  workerId: number;
  profileDir: string;
  proxyServer?: string | null;
  headless?: boolean;
  compactApp?: boolean;
  tileRect?: WindowRect | null;
  dataSaver?: boolean;
  blockHeavyMedia?: boolean;
  staticBypassMode?: ProxyStaticBypassMode;
  staticBypassRules?: string;
  disableImages?: boolean;
  loadExtensionPaths?: string[];
  initialLocale?: string;
  customExecutablePath?: string | null;
  executableLabelOverride?: string;
  extraArgs?: string[];
}): Promise<PersistentChromeAppWorker> {
  const customExec = params.customExecutablePath?.trim() || null;
  const customBase = customExec ? path.basename(customExec).toLowerCase() : '';
  const customProcName: 'chrome.exe' | 'msedge.exe' | 'chromium.exe' =
    customBase === 'msedge.exe'
      ? 'msedge.exe'
      : customBase === 'chromium.exe'
        ? 'chromium.exe'
        : 'chrome.exe';
  const det = customExec
    ? {
        executablePath: customExec,
        label: params.executableLabelOverride || 'Fingerprint Chromium (C++)',
        processName: customProcName,
      }
    : detectChromiumFamilyExecutable();
  if (!det.executablePath) {
    throw new Error('Google Chrome / Edge / Chromium tidak ditemukan untuk Chrome Fingerprint App Mode.');
  }

  fs.mkdirSync(params.profileDir, { recursive: true, mode: 0o700 });
  sanitizeChromeWorkerProfileBeforeLaunch(params.profileDir);

  const headless = Boolean(params.headless);
  const compactApp = !headless && (params.compactApp ?? true);
  const dataSaver = params.dataSaver ?? true;
  const blockHeavyMedia = dataSaver ? (params.blockHeavyMedia ?? false) : false;

  const disableFeatures = [
    'WebAuthentication',
    'WebAuthn',
    'Translate',
    'MediaRouter',
    'OptimizationHints',
    'DialMediaRouteProvider',
    ...(dataSaver
      ? [
          'AutofillServerCommunication',
          'CertificateTransparencyComponentUpdater',
          'InterestFeedContentSuggestions',
        ]
      : []),
  ];

  const args: string[] = [
    `--user-data-dir=${params.profileDir}`,
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-crash-restore-bubble',
    '--disable-session-crashed-bubble',
    '--disable-infobars',
    '--disable-notifications',
    '--mute-audio',
    '--disable-dev-shm-usage',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--disk-cache-size=67108864',
    `--disable-features=${disableFeatures.join(',')}`,
    '--webrtc-ip-handling-policy=disable_non_proxied_udp',
    '--enforce-webrtc-ip-permission-check',
    '--disable-quic',
  ];
  // Fingerprint Chromium sudah mem-patch navigator.webdriver=false secara native di C++ (009-webdriver.patch),
  // sehingga tidak perlu flag --disable-blink-features=AutomationControlled yang memunculkan banner kuning/putih.
  if (!customExec) {
    args.push('--disable-blink-features=AutomationControlled');
  }

  if (params.extraArgs && params.extraArgs.length > 0) {
    args.push(...params.extraArgs);
  }
  if (params.initialLocale && !args.some((a) => a.startsWith('--lang='))) {
    args.push(`--lang=${params.initialLocale}`);
  }
  if (params.proxyServer) {
    args.push(
      `--proxy-server=${params.proxyServer}`,
      `--proxy-bypass-list=${getChromeProxyBypassList(dataSaver)}`
    );
  }
  if (dataSaver) {
    args.push(
      '--disable-background-networking',
      '--safebrowsing-disable-auto-update',
      '--disable-component-update',
      '--disable-domain-reliability',
      '--metrics-recording-only',
      '--disable-sync',
      '--no-pings'
    );
  }
  if (params.loadExtensionPaths && params.loadExtensionPaths.length > 0) {
    // Unbranded Fingerprint Chromium mendukung --load-extension langsung tanpa flag debug;
    // branded Google Chrome 142+ butuh --enable-unsafe-extension-debugging untuk CDP Extensions.loadUnpacked.
    if (!customExec) {
      args.push('--enable-unsafe-extension-debugging');
    }
    args.push(`--load-extension=${params.loadExtensionPaths.join(',')}`);
  }

  if (headless) {
    args.push('--headless=new', '--window-size=1366,768', CHROME_APP_IDLE_DARK_URL);
  } else {
    const wx = params.tileRect ? Math.max(0, Math.round(params.tileRect.x)) : 40 + (params.workerId - 1) * 28;
    const wy = params.tileRect ? Math.max(0, Math.round(params.tileRect.y)) : 32 + (params.workerId - 1) * 22;
    const ww = params.tileRect ? Math.max(320, Math.round(params.tileRect.width)) : 480;
    const wh = params.tileRect ? Math.max(240, Math.round(params.tileRect.height)) : 360;
    args.push(`--window-position=${wx},${wy}`, `--window-size=${ww},${wh}`);
    if (compactApp) {
      args.push(`--app=${CHROME_APP_IDLE_DARK_URL}`);
    } else {
      args.push(CHROME_APP_IDLE_DARK_URL);
    }
  }

  const child = spawn(det.executablePath, args, {
    stdio: 'ignore',
    detached: false,
    windowsHide: headless,
  });

  let browser: Browser | null = null;
  try {
    const endpoint = await waitForDevToolsActivePort(params.profileDir, 12_000);
    browser = await chromium.connectOverCDP(endpoint, { timeout: 10_000 });
    const ctx = browser.contexts()[0];
    if (!ctx) {
      throw new Error('Context Chrome CDP tidak tersedia.');
    }

    let page = ctx.pages()[0];
    if (!page) {
      page = await ctx.newPage();
    }
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Page.enable').catch(() => {});
    await cdp.send('Network.enable').catch(() => {});

    // Pastikan seluruh ekstensi unpacked (OMOcaptcha MV3, Violentmonkey MV3, custom) benar-benar termuat:
    // di unbranded Fingerprint Chromium, --load-extension sudah memuat langsung saat startup;
    // di Google Chrome 142+ yang mengabaikan --load-extension, gunakan fallback CDP Extensions.loadUnpacked
    // secara selektif untuk ekstensi yang belum terdaftar service worker-nya.
    if (params.loadExtensionPaths && params.loadExtensionPaths.length > 0) {
      const wantsOmo = params.loadExtensionPaths.some((p) =>
        path.basename(p).toLowerCase().includes('omocaptcha')
      );
      const wantsVm = params.loadExtensionPaths.some((p) =>
        path.basename(p).toLowerCase().includes('violentmonkey')
      );
      const hasOmoSw = () =>
        ctx.serviceWorkers().some((sw) => sw.url().includes('background_165'));
      const hasVmSw = () =>
        ctx.serviceWorkers().some((sw) => sw.url().includes('/sw.js'));
      const allBundledLoaded = () => (!wantsOmo || hasOmoSw()) && (!wantsVm || hasVmSw());

      const waitSwUntil = Date.now() + 700;
      while (!allBundledLoaded() && Date.now() < waitSwUntil) {
        await new Promise((r) => setTimeout(r, 100));
      }
      if (!allBundledLoaded()) {
        try {
          const browserCdp = await browser.newBrowserCDPSession();
          for (const extDir of params.loadExtensionPaths) {
            const base = path.basename(extDir).toLowerCase();
            if (base.includes('omocaptcha') && hasOmoSw()) continue;
            if (base.includes('violentmonkey') && hasVmSw()) continue;
            await browserCdp.send('Extensions.loadUnpacked' as any, { path: extDir }).catch(() => {});
          }
          await browserCdp.detach().catch(() => {});
        } catch {
          // non-fatal bila versi Chromium tidak mendukung Extensions.loadUnpacked
        }
        // Tunggu sebentar agar service worker OMOcaptcha selesai baca configs.json -> chrome.storage.local
        const waitAfterCdp = Date.now() + 700;
        while (!allBundledLoaded() && Date.now() < waitAfterCdp) {
          await new Promise((r) => setTimeout(r, 100));
        }
      }
    }

    const modeTag = headless ? 'Headless CDP' : compactApp ? 'Compact App' : 'Headed CDP';
    const session: PersistentChromeAppWorker = {
      workerId: params.workerId,
      browser,
      context: ctx,
      page,
      cdp,
      childPid: child.pid ?? null,
      profileDir: params.profileDir,
      executableLabel: `${det.label} (${modeTag})`,
      processName: det.processName,
      headless,
      compactApp,
      proxyServer: params.proxyServer ?? null,
      dataSaver,
      blockHeavyMedia,
      staticBypassMode: normalizeProxyStaticBypassMode(params.staticBypassMode),
      staticBypassRules: (params.staticBypassRules ?? '').trim().slice(0, 1024),
      disableImages: Boolean(params.disableImages),
      lastFpScriptId: null,
      lastBgScriptId: null,
      routeInstalled: false,
      closed: false,
    };

    browser.on('disconnected', () => {
      session.closed = true;
    });
    page.on('close', () => {
      session.closed = true;
    });
    child.on('exit', () => {
      session.closed = true;
    });

    return session;
  } catch (err) {
    if (browser) await browser.close().catch(() => {});
    if (child.pid) {
      try {
        process.kill(child.pid);
      } catch {
        // ignore
      }
    }
    throw err;
  }
}

export function isPersistentChromeAppWorkerAlive(
  session: PersistentChromeAppWorker | null | undefined
): boolean {
  if (!session || session.closed) return false;
  try {
    return session.browser.isConnected() && !session.page.isClosed();
  } catch {
    return false;
  }
}

/**
 * Membersihkan seluruh jejak Roblox (cookie, storage, cache) dan menyuntikkan identitas
 * fingerprint baru (UA, Client Hints, Timezone, Locale, WebGL, Canvas/Audio seed) melalui CDP
 * pada jendela Chrome App yang sudah aktif (~150–250ms, tanpa perlu menutup & membuka Chrome lagi).
 */
export async function applyChromeFingerprintAndResetSession(
  session: PersistentChromeAppWorker,
  params: {
    profile: ChromeFingerprintProfile;
    dataSaver?: boolean;
    blockHeavyMedia?: boolean;
    staticBypassMode?: ProxyStaticBypassMode;
    staticBypassRules?: string;
    disableImages?: boolean;
    skipJsFingerprintSpoof?: boolean;
  }
): Promise<void> {
  if (!isPersistentChromeAppWorkerAlive(session)) {
    throw new Error('Sesi Chrome App CDP sudah tertutup.');
  }

  const dataSaver = params.dataSaver ?? session.dataSaver;
  const blockHeavyMedia = dataSaver
    ? (params.blockHeavyMedia ?? session.blockHeavyMedia)
    : false;
  session.dataSaver = dataSaver;
  session.blockHeavyMedia = blockHeavyMedia;
  if (params.staticBypassMode !== undefined) {
    session.staticBypassMode = normalizeProxyStaticBypassMode(params.staticBypassMode);
  }
  if (params.staticBypassRules !== undefined) {
    session.staticBypassRules = params.staticBypassRules.trim().slice(0, 1024);
  }
  if (params.disableImages !== undefined) {
    session.disableImages = Boolean(params.disableImages);
  }

  // Tutup popup/tab liar jika ada, lalu parkirkan jendela di layar gelap 0-byte
  for (const p of session.context.pages()) {
    if (p !== session.page && !p.isClosed()) {
      await p.close().catch(() => {});
    }
  }
  if (!session.page.url().startsWith('data:text/html')) {
    await session.page
      .goto(CHROME_APP_IDLE_DARK_URL, { waitUntil: 'domcontentloaded', timeout: 5000 })
      .catch(() => {});
  }

  // Hapus skrip fingerprint akun sebelumnya agar tidak menumpuk di jendela reuse
  if (session.lastFpScriptId) {
    await session.cdp
      .send('Page.removeScriptToEvaluateOnNewDocument', { identifier: session.lastFpScriptId })
      .catch(() => {});
    session.lastFpScriptId = null;
  }

  // Bersihkan seluruh cookie & origin storage Roblox/Arkose via CDP
  // Saat dataSaver aktif, pertahankan HTTP disk cache untuk origin Roblox non-Arkose agar bundle statis tidak diunduh ulang
  const robloxStorageTypes = dataSaver
    ? 'appcache,cookies,file_systems,indexeddb,local_storage,service_workers,cache_storage,interest_groups,shared_storage,storage_buckets,websql'
    : 'all';
  await session.cdp.send('Network.clearBrowserCookies').catch(() => {});
  await session.context.clearCookies().catch(() => {});
  await Promise.all(
    ROBLOX_CDP_CLEAR_ORIGINS.map((origin) => {
      const isArkose = origin.includes('arkoselabs.com');
      return session.cdp
        .send('Storage.clearDataForOrigin', {
          origin,
          storageTypes: isArkose ? 'all' : robloxStorageTypes,
        })
        .catch(() => {});
    })
  );

  // Hot-swap UA + Client Hints + Timezone + Locale + JS Fingerprint via CDP
  // (Dilewati untuk Fingerprint Chromium C++ karena seluruh spoof sudah berjalan native di engine C++!)
  const nodeGuard =
    '\n;(function(){try{window.__RAGE_NODE_AUTOFILL__=true;}catch(_e){}var s=function(){try{if(document.documentElement&&document.documentElement.dataset){document.documentElement.dataset.rageAutofillBooted="1";}}catch(_e){}};s();document.addEventListener("DOMContentLoaded",s,{once:true});})();';
  if (!params.skipJsFingerprintSpoof) {
    await session.cdp
      .send('Network.setUserAgentOverride', buildChromeCdpUserAgentOverride(params.profile))
      .catch(() => {});
    await session.cdp
      .send('Emulation.setTimezoneOverride', { timezoneId: params.profile.timezone })
      .catch(() => {});
    await session.cdp
      .send('Emulation.setLocaleOverride', { locale: params.profile.locale })
      .catch(() => {});
    const fpRes = await session.cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `${buildChromeFingerprintInitScript(params.profile)}${nodeGuard}`,
    });
    session.lastFpScriptId = fpRes.identifier;
  } else {
    const fpRes = await session.cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: nodeGuard,
    });
    session.lastFpScriptId = fpRes.identifier;
  }

  // Pasang pemblokir background kolase 0-byte & Data Saver satu kali per jendela (atau lepas bila Data Saver OFF)
  if (!dataSaver && session.lastBgScriptId) {
    await session.cdp
      .send('Page.removeScriptToEvaluateOnNewDocument', { identifier: session.lastBgScriptId })
      .catch(() => {});
    session.lastBgScriptId = null;
  }
  if (dataSaver && !session.lastBgScriptId) {
    const bgRes = await session.cdp
      .send('Page.addScriptToEvaluateOnNewDocument', {
        source: buildStripDecorativeBgInitScript(),
      })
      .catch(() => null);
    if (bgRes?.identifier) {
      session.lastBgScriptId = bgRes.identifier;
    }
  }
  const hasStaticPolicy = isStaticMediaPolicyActive(session);
  if ((dataSaver || hasStaticPolicy) && !session.routeInstalled) {
    session.routeInstalled = true;
    await session.context
      .route('**/*', async (route) => {
        try {
          const activePolicy = {
            staticBypassMode: session.staticBypassMode,
            staticBypassRules: session.staticBypassRules,
            disableImages: session.disableImages,
          };
          const policyActive = isStaticMediaPolicyActive(activePolicy);
          if (!session.dataSaver && !policyActive) {
            return route.continue();
          }
          const req = route.request();
          const reqUrl = req.url();
          const resType = req.resourceType();
          if (
            resType === 'document' &&
            /^https?:\/\/(?:www|web)\.roblox\.com\/(?:[a-z]{2}(?:-[a-z0-9]{2,6})?\/)?home(?:[/?#]|$)/i.test(
              reqUrl
            )
          ) {
            const cks = await session.context
              .cookies(['https://www.roblox.com', 'https://roblox.com'])
              .catch(() => []);
            if (cks.some((c) => c.name === '.ROBLOSECURITY' && c.value.length > 20)) {
              return route.fulfill({
                status: 200,
                contentType: 'text/html',
                body: '<html><body style="background:#0b0b12"></body></html>',
              });
            }
          }
          if (session.dataSaver && isDecorativeRobloxMediaUrl(reqUrl, resType)) {
            return route.fulfill({
              status: 200,
              contentType: 'image/gif',
              body: TRANSPARENT_1X1_GIF_BUFFER,
            });
          }
          const host = new URL(reqUrl).hostname;
          if (
            session.dataSaver &&
            isBlockedByDataSaver(host, {
              dataSaver: session.dataSaver,
              blockHeavyMedia: session.blockHeavyMedia,
            })
          ) {
            return route.abort();
          }
          if (policyActive && (await handlePlaywrightStaticMediaRoute(route, activePolicy))) {
            return;
          }
          if (
            session.dataSaver &&
            /(?:^|\.)(?:roblox\.com|arkoselabs\.com|funcaptcha\.com|px-cloud\.net|px-cdn\.net|px-client\.net|perimeterx\.net|humansecurity\.com|hsprotect\.net)$/i.test(
              host
            ) &&
            host.toLowerCase() !== 'cdn.foundation.roblox.com'
          ) {
            const reqHeaders = req.headers();
            if ('if-none-match' in reqHeaders || 'if-modified-since' in reqHeaders) {
              const cleanedHeaders = { ...reqHeaders };
              delete cleanedHeaders['if-none-match'];
              delete cleanedHeaders['if-modified-since'];
              return route.continue({ headers: cleanedHeaders });
            }
          }
        } catch {
          // ignore non-standard URLs
        }
        return route.continue();
      })
      .catch(() => {
        session.routeInstalled = false;
      });
  }
}

/**
 * Mengembalikan jendela Chrome App ke halaman gelap `data:text/html` dan membersihkan cookie
 * sesaat setelah 1 akun selesai/gagal agar siap instan (~170ms) untuk akun berikutnya.
 */
export async function parkChromeAppWorkerIdle(session: PersistentChromeAppWorker): Promise<void> {
  if (!isPersistentChromeAppWorkerAlive(session)) return;
  try {
    for (const p of session.context.pages()) {
      if (p !== session.page && !p.isClosed()) {
        await p.close().catch(() => {});
      }
    }
    await session.page
      .goto(CHROME_APP_IDLE_DARK_URL, { waitUntil: 'domcontentloaded', timeout: 4000 })
      .catch(() => {});
    await session.cdp.send('Network.clearBrowserCookies').catch(() => {});
    await session.context.clearCookies().catch(() => {});
  } catch {
    session.closed = true;
  }
}

export async function closePersistentChromeAppWorker(
  session: PersistentChromeAppWorker | null | undefined
): Promise<void> {
  if (!session) return;
  session.closed = true;
  try {
    await session.cdp.detach().catch(() => {});
  } catch {
    // ignore
  }
  try {
    await session.browser.close().catch(() => {});
  } catch {
    // ignore
  }
  if (session.childPid && session.childPid > 0) {
    if (process.platform === 'win32') {
      await new Promise<void>((resolve) => {
        execFile(
          'taskkill.exe',
          ['/T', '/F', '/PID', String(session.childPid)],
          { windowsHide: true, timeout: 3000 },
          () => resolve()
        );
      });
    } else {
      try {
        process.kill(session.childPid, 'SIGTERM');
      } catch {
        // ignore
      }
    }
  }
}
