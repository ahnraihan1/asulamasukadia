import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import zlib from 'node:zlib';

import type { ChromeGeoIpInfo } from './chromeFingerprintService.js';

export interface FingerprintChromiumStatus {
  installed: boolean;
  executablePath: string | null;
  version: string | null;
  installDir: string;
  installing: boolean;
  installProgressText: string | null;
  installError: string | null;
  platformSupported: boolean;
  bundledExtensionsReady?: boolean;
  omoApiKeyConfigured?: boolean;
  omoApiKeyHint?: string | null;
}

export interface BundledChromiumExtensionsResult {
  extensionPaths: string[];
  omoDir: string | null;
  violentmonkeyDir: string | null;
  watcherDir: string | null;
  omoApiKeyInjected: boolean;
  omoKeyHash: string;
  bundledExtensionsReady: boolean;
}

interface ReleaseAssetInfo {
  tag: string;
  assetName: string;
  downloadUrl: string;
}

const GITHUB_RELEASES_LIST_URL =
  'https://api.github.com/repos/adryfish/fingerprint-chromium/releases?per_page=8';

// Rilis v150.0.7871.186 memiliki bug C++ upstream (GitHub #104/#109/#114/#115) yang menyebabkan
// renderer crash ("Aw, Snap! Crashpad_NotConnectedToHandler") saat canvas.getImageData / toDataURL / WebGL readPixels.
export const FINGERPRINT_CHROMIUM_KNOWN_CRASHY_VERSIONS = new Set<string>(['150.0.7871.186']);

// Rilis stabil terverifikasi tanpa bug crash canvas/WebGL
const FALLBACK_RELEASE_TAG = '148.0.7778.215';
const FALLBACK_WINDOWS_ASSET =
  'ungoogled-chromium_148.0.7778.215-1.1_windows_x64.zip';
const FALLBACK_LINUX_ASSET =
  'ungoogled-chromium-148.0.7778.215-1-x86_64_linux.tar.xz';

const FINGERPRINT_CHROMIUM_META_FILE = '.rage-fp-chromium-meta.json';

function findBinaryRecursive(rootDir: string, targetNames: string[], maxDepth = 4): string | null {
  if (!rootDir || !fs.existsSync(rootDir)) return null;
  const lowerTargets = new Set(targetNames.map((n) => n.toLowerCase()));
  const queue: Array<{ dir: string; depth: number }> = [{ dir: rootDir, depth: 0 }];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      const full = path.join(cur.dir, ent.name);
      if (ent.isFile() && lowerTargets.has(ent.name.toLowerCase())) {
        return full;
      }
      if (ent.isDirectory() && cur.depth < maxDepth) {
        queue.push({ dir: full, depth: cur.depth + 1 });
      }
    }
  }
  return null;
}

function fetchJsonHttps(url: string, timeoutMs = 15_000): Promise<any> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'RAGE-Engine/1.0 (+fingerprint-chromium)',
          Accept: 'application/vnd.github+json',
        },
        timeout: timeoutMs,
      },
      (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          res.resume();
          fetchJsonHttps(res.headers.location, timeoutMs).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode || 'ERR'} saat cek rilis GitHub`));
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => {
          body += c;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Timeout cek rilis GitHub fingerprint-chromium'));
    });
    req.on('error', reject);
  });
}

function downloadFileWithRedirects(
  url: string,
  destPath: string,
  onProgress: (downloadedBytes: number, totalBytes: number) => void,
  maxRedirects = 6
): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'RAGE-Engine/1.0 (+fingerprint-chromium)',
          Accept: 'application/octet-stream',
        },
        timeout: 60_000,
      },
      (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          res.resume();
          if (maxRedirects <= 0) {
            reject(new Error('Terlalu banyak redirect saat mengunduh fingerprint-chromium'));
            return;
          }
          downloadFileWithRedirects(res.headers.location, destPath, onProgress, maxRedirects - 1).then(
            resolve,
            reject
          );
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`Gagal mengunduh archive (HTTP ${res.statusCode || 'ERR'})`));
          return;
        }
        const totalBytes = Number(res.headers['content-length'] || 0) || 0;
        let downloadedBytes = 0;
        const ws = fs.createWriteStream(destPath);
        res.on('data', (chunk: Buffer) => {
          downloadedBytes += chunk.length;
          onProgress(downloadedBytes, totalBytes);
        });
        res.pipe(ws);
        ws.on('finish', () => {
          ws.close((err) => (err ? reject(err) : resolve()));
        });
        ws.on('error', (err) => {
          try {
            fs.rmSync(destPath, { force: true });
          } catch {
            // ignore
          }
          reject(err);
        });
        res.on('error', (err) => {
          ws.destroy();
          reject(err);
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Timeout saat mengunduh fingerprint-chromium'));
    });
    req.on('error', reject);
  });
}

function extractArchive(archivePath: string, destDir: string): Promise<void> {
  fs.mkdirSync(destDir, { recursive: true, mode: 0o700 });
  return new Promise((resolve, reject) => {
    if (process.platform === 'win32') {
      // Gunakan tar.exe bawaan Windows 10/11 (jauh lebih cepat dari Expand-Archive), fallback ke PowerShell Expand-Archive
      execFile(
        'tar.exe',
        ['-xf', archivePath, '-C', destDir],
        { windowsHide: true, timeout: 180_000 },
        (tarErr) => {
          if (!tarErr) {
            resolve();
            return;
          }
          const psCmd = `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`;
          execFile(
            'powershell.exe',
            ['-NoProfile', '-NonInteractive', '-Command', psCmd],
            { windowsHide: true, timeout: 240_000 },
            (psErr, _stdout, stderr) => {
              if (psErr) {
                reject(new Error(stderr?.trim() || psErr.message));
              } else {
                resolve();
              }
            }
          );
        }
      );
      return;
    }

    execFile(
      'tar',
      ['-xf', archivePath, '-C', destDir],
      { timeout: 240_000 },
      (err, _stdout, stderr) => {
        if (err) {
          reject(new Error(stderr?.trim() || err.message));
        } else {
          resolve();
        }
      }
    );
  });
}

/**
 * Menghasilkan seed fingerprint C++ 32-bit acak unik untuk 1 akun (`--fingerprint=<seed>`).
 */
export function generateFingerprintChromiumSeed(): number {
  return crypto.randomInt(1, 2_147_483_647);
}

/**
 * Membangun argumen CLI native C++ untuk `adryfish/fingerprint-chromium`:
 * - `--fingerprint=<seed>` mengacak Canvas, WebGL/GPU, AudioContext, Font, ClientRects, dll. di level C++
 * - `--fingerprint-platform` & `--fingerprint-brand=Chrome` menyamakan identitas dengan Chrome normal
 * - `--timezone`, `--lang`, `--accept-lang` menyelaraskan lokasi dengan GeoIP proxy
 */
export function buildFingerprintChromiumLaunchArgs(params: {
  seed?: number;
  geo?: ChromeGeoIpInfo | null;
  brand?: 'Chrome' | 'Edge' | 'Opera' | 'Vivaldi';
  hardwareConcurrency?: number;
  installedVersion?: string | null;
}): { seed: number; args: string[]; hardwareConcurrency: number } {
  const seed = params.seed && params.seed > 0 ? Math.floor(params.seed) : generateFingerprintChromiumSeed();
  const cpuChoices = [4, 6, 8, 12, 16];
  const hardwareConcurrency =
    params.hardwareConcurrency ?? cpuChoices[seed % cpuChoices.length];
  const platform =
    process.platform === 'win32'
      ? 'windows'
      : process.platform === 'darwin'
        ? 'macos'
        : 'linux';
  const brand = params.brand ?? 'Chrome';

  const args: string[] = [
    `--fingerprint=${seed}`,
    `--fingerprint-platform=${platform}`,
    `--fingerprint-brand=${brand}`,
    `--fingerprint-hardware-concurrency=${hardwareConcurrency}`,
  ];

  // Auto-mitigasi crash renderer ("Aw, Snap! Crashpad_NotConnectedToHandler") bila VPS masih memakai v150.0.7871.186
  if (
    params.installedVersion &&
    FINGERPRINT_CHROMIUM_KNOWN_CRASHY_VERSIONS.has(params.installedVersion.trim())
  ) {
    args.push('--disable-spoofing=canvas');
  }

  if (params.geo?.timezone) {
    args.push(`--timezone=${params.geo.timezone}`);
  }
  if (params.geo?.locale) {
    args.push(`--lang=${params.geo.locale}`);
  }
  if (params.geo?.acceptLanguage) {
    args.push(`--accept-lang=${params.geo.acceptLanguage}`);
  }

  return { seed, args, hardwareConcurrency };
}

/**
 * Ekstraktor ZIP murni Node.js (`node:zlib`) untuk mengekstrak paket ekstensi MV3
 * (`omocaptcha@gmail.com.xpi` & `violentmonkey-mv3.zip`) tanpa memanggil proses eksternal.
 */
function extractZipToDirSync(
  zipPath: string,
  destDir: string,
  options?: { skipPrefixes?: string[] }
): void {
  const buf = fs.readFileSync(zipPath);
  const skipPrefixes = (options?.skipPrefixes ?? []).map((p) => p.toLowerCase());

  // Cari End of Central Directory (PK\x05\x06) dari belakang
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (
      buf[i] === 0x50 &&
      buf[i + 1] === 0x4b &&
      buf[i + 2] === 0x05 &&
      buf[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error(`Archive ZIP/XPI tidak valid: ${zipPath}`);
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const resolvedDest = path.resolve(destDir);
  fs.mkdirSync(resolvedDest, { recursive: true, mode: 0o700 });

  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) break;
    const compression = buf.readUInt16LE(pos + 10);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const rawName = buf
      .subarray(pos + 46, pos + 46 + nameLen)
      .toString('utf8')
      .replace(/\\/g, '/');
    pos += 46 + nameLen + extraLen + commentLen;

    if (!rawName || rawName.endsWith('/')) continue;
    const lowerName = rawName.toLowerCase();
    if (skipPrefixes.some((p) => lowerName.startsWith(p))) continue;

    const outPath = path.resolve(resolvedDest, rawName);
    if (!outPath.startsWith(resolvedDest + path.sep) && outPath !== resolvedDest) {
      continue;
    }

    if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      continue;
    }
    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compData = buf.subarray(dataStart, dataStart + compressedSize);

    let fileData: Buffer;
    if (compression === 0) {
      fileData = compData;
    } else if (compression === 8) {
      fileData = zlib.inflateRawSync(compData);
    } else {
      continue;
    }

    fs.mkdirSync(path.dirname(outPath), { recursive: true, mode: 0o700 });
    fs.writeFileSync(outPath, fileData);
  }
}

function stripLeadingSlash(p: unknown): string {
  return typeof p === 'string' ? p.replace(/^\/+/, '') : '';
}

export function getBundledChromeExtensionsAssetPaths(): {
  omoXpiPath: string;
  violentmonkeyZipPath: string;
} {
  return {
    omoXpiPath: path.resolve(process.cwd(), 'assets', 'camoufox_extensions', 'omocaptcha@gmail.com.xpi'),
    violentmonkeyZipPath: path.resolve(process.cwd(), 'assets', 'chrome_extensions', 'violentmonkey-mv3.zip'),
  };
}

export function getBundledChromeUnpackedRootDir(): string {
  return path.resolve(process.cwd(), 'data', 'chrome_bundled_extensions');
}

/**
 * Menyiapkan ekstensi bawaan Chrome MV3 (OMOcaptcha + Violentmonkey MV3) secara otomatis
 * ke `data/chrome_bundled_extensions/{omocaptcha,violentmonkey}` untuk di-inject langsung
 * lewat `--load-extension` pada setiap worker Fingerprint Chromium (dan Chrome Fingerprint).
 *
 * - OMOcaptcha MV3: mengonversi `background.scripts` Firefox -> `background.service_worker` Chrome MV3
 *   serta menyuntikkan `api_key` OMOcaptcha langsung ke `configs.json` (0ms aktif tanpa buka omocaptcha.com!).
 * - Violentmonkey MV3: mengekstrak paket resmi Manifest V3 (`minimum_chrome_version: 135.0`).
 */
export function buildChromiumWatcherContentScript(): string {
  return `(function () {
  'use strict';
  if (window.__RAGE_CHROMIUM_WATCHER_BOOTED__) return;
  window.__RAGE_CHROMIUM_WATCHER_BOOTED__ = true;

  var isTop = false;
  try { isTop = window.top === window.self; } catch (_e) { isTop = false; }

  // 1) Instant /home halt pada frame utama (menghormati aturan 0 blokir kecuali /home)
  if (isTop && /(?:^|\\.)roblox\\.com$/i.test(location.hostname)) {
    var haltedHome = false;
    var checkHome = function () {
      try {
        if (!haltedHome && /(?:^|\\/)home(?:\\/|$)/i.test(location.pathname || '')) {
          haltedHome = true;
          try { window.stop(); } catch (_e) {}
          setTimeout(function () {
            try { window.stop(); } catch (_e) {}
            try { window.location.replace('about:blank'); } catch (_e) {}
          }, 120);
        }
      } catch (_e) {}
    };
    checkHome();
    try {
      var origPush = history.pushState;
      if (typeof origPush === 'function') {
        history.pushState = function () {
          var r = origPush.apply(this, arguments);
          checkHome();
          return r;
        };
      }
      var origReplace = history.replaceState;
      if (typeof origReplace === 'function') {
        history.replaceState = function () {
          var r = origReplace.apply(this, arguments);
          checkHome();
          return r;
        };
      }
      window.addEventListener('popstate', checkHome);
    } catch (_e) {}
  }

  // 2) Top window menerima laporan fatal error dari semua child iframe cross-origin (Arkose / FunCaptcha / PerimeterX)
  if (isTop) {
    window.addEventListener('message', function (ev) {
      try {
        if (!ev || !ev.data || ev.data.type !== 'RAGE_CHROMIUM_FATAL_ERROR') return;
        var reason = String(ev.data.reason || 'Modal error: Please try again');
        if (document.documentElement && document.documentElement.dataset) {
          document.documentElement.dataset.rageFatalError = reason;
        }
      } catch (_e) {}
    });
  }

  function isHiddenEl(el) {
    if (!el || el.nodeType !== 1) return false;
    try {
      if (el.hidden) return true;
      if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return true;
      var st = el.style;
      if (st && (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0')) return true;
    } catch (_e) {}
    return false;
  }

  function collectDeepVisibleText(root, maxChars) {
    if (!root) return '';
    var parts = [];
    var total = 0;
    var stack = [root];
    var visited = 0;
    while (stack.length > 0 && total < maxChars && visited < 600) {
      var node = stack.pop();
      visited++;
      if (!node) continue;
      if (node.nodeType === 3) {
        var v = (node.nodeValue || '').trim();
        if (v) {
          parts.push(v);
          total += v.length + 1;
        }
        continue;
      }
      if (node.nodeType === 1) {
        var tag = (node.tagName || '').toUpperCase();
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE' || tag === 'SVG') continue;
        if (isHiddenEl(node)) continue;
        if (node.shadowRoot) {
          stack.push(node.shadowRoot);
        }
      }
      var kids = node.childNodes;
      if (kids && kids.length) {
        for (var i = kids.length - 1; i >= 0; i--) {
          stack.push(kids[i]);
        }
      }
    }
    return parts.join(' ');
  }

  function detectFatalErrorText(txt) {
    if (!txt) return null;
    // Step 2 / Signup fatal errors
    if (/(?:an\\s+unknown\\s+error\\s+occurred|ocorr?eu\\s+um\\s+erro\\s+desconhecido|terjadi\\s+kesalahan\\s+yang\\s+tidak\\s+diketahui)/i.test(txt)) {
      return 'Roblox Error: An unknown error occurred (Please try again later)';
    }
    if (/(?:too\\s+many\\s+attempts|muitas\\s+tentativas|terlalu\\s+banyak\\s+percobaan|demasiados\\s+intentos)/i.test(txt)) {
      return 'Roblox Error: Too many attempts (Please try again later)';
    }
    var hasTryAgain = /please\\s+try\\s+again|try\\s+again\\s+later|tente\\s+novamente|inténtalo\\s+de\\s+nuevo|coba\\s+lagi/i.test(txt);
    if (!hasTryAgain) return null;
    if (
      /reference\\s*id|id\\s+de\\s+referência|verify\\s+you['’]?re\\s+human|verifique\\s+(?:que|se)\\s+você\\s+é\\s+humano|hold\\s+the\\s+button|mantenha\\s+o\\s+botão|something\\s+went\\s+wrong|algo\\s+deu\\s+errado|terjadi\\s+kesalahan|whoops|verification\\s+failed|challenge\\s+failed|unable\\s+to\\s+verify|sorry|later/i.test(txt)
    ) {
      return 'Modal/CAPTCHA error: Please try again';
    }
    // Di dalam iframe challenge (Arkose / FunCaptcha / PerimeterX), teks "Please try again" langsung menandakan challenge gagal
    if (!isTop && /(?:arkoselabs|funcaptcha|perimeterx|px-cloud|px-cdn|roblox\\.com\\/fc)/i.test(location.href || '')) {
      return 'CAPTCHA iframe error: Please try again';
    }
    return null;
  }

  var hits = 0;
  var reported = false;
  var ticks = 0;
  var watchTimer = setInterval(function () {
    ticks++;
    if (reported || ticks > 240) {
      clearInterval(watchTimer);
      return;
    }
    try {
      if (isTop && /(?:^|\\/)home(?:\\/|$)/i.test(location.pathname || '')) {
        clearInterval(watchTimer);
        return;
      }
      var text = '';
      if (isTop) {
        // Baca semua modal, dialog, alert, error signup, & container challenge (termasuk Shadow DOM)
        var selectors = '[role="dialog"], [aria-modal="true"], [role="alert"], [id*="modal"], [class*="modal"], [id*="dialog"], [id*="px-captcha"], [data-testid*="challenge"], [data-testid*="error"], #signup-error-message, .text-error';
        var els = document.querySelectorAll(selectors);
        for (var i = 0; i < els.length && i < 25; i++) {
          text += ' ' + collectDeepVisibleText(els[i], 2500);
        }
        // Fallback juga cek iframe/shadow host langsung di body bila modal tidak memakai role/class standar
        if (!text.trim() && document.body) {
          text = collectDeepVisibleText(document.body, 4000);
        }
      } else {
        text = collectDeepVisibleText(document.body || document.documentElement, 3000);
      }
      var matchedReason = detectFatalErrorText(text);
      if (matchedReason) {
        hits++;
        if (hits >= 2) {
          reported = true;
          clearInterval(watchTimer);
          if (isTop) {
            if (document.documentElement && document.documentElement.dataset) {
              document.documentElement.dataset.rageFatalError = matchedReason;
            }
          } else {
            try {
              window.top.postMessage(
                { type: 'RAGE_CHROMIUM_FATAL_ERROR', reason: matchedReason },
                '*'
              );
            } catch (_e) {}
          }
        }
      } else {
        hits = 0;
      }
    } catch (_e) {}
  }, 900);
})();
`;
}

export function ensureBundledChromiumExtensionsPrepared(
  omoApiKey?: string | null
): BundledChromiumExtensionsResult {
  const { omoXpiPath, violentmonkeyZipPath } = getBundledChromeExtensionsAssetPaths();
  const unpackedRoot = getBundledChromeUnpackedRootDir();
  const omoDir = path.join(unpackedRoot, 'omocaptcha');
  const vmDir = path.join(unpackedRoot, 'violentmonkey');
  const watcherDir = path.join(unpackedRoot, 'rage-watcher');
  const cleanKey = (omoApiKey || '').trim();
  const omoKeyHash = crypto
    .createHash('sha256')
    .update(cleanKey || 'NO_KEY')
    .digest('hex')
    .slice(0, 16);

  const extensionPaths: string[] = [];
  let resolvedOmoDir: string | null = null;
  let resolvedVmDir: string | null = null;
  let resolvedWatcherDir: string | null = null;
  let omoApiKeyInjected = false;

  // 1) OMOcaptcha MV3 (konversi 100% native Chrome MV3 + auto-inject api_key ke configs.json)
  if (fs.existsSync(omoXpiPath)) {
    const omoManifestPath = path.join(omoDir, 'manifest.json');
    const omoMarkerPath = path.join(omoDir, '.rage-omo-mv3-ver');
    const expectedVer = '1.8.3-chrome-mv3-v1';
    const needsExtract =
      !fs.existsSync(omoManifestPath) ||
      !fs.existsSync(omoMarkerPath) ||
      fs.readFileSync(omoMarkerPath, 'utf8').trim() !== expectedVer;

    if (needsExtract) {
      if (fs.existsSync(omoDir)) {
        fs.rmSync(omoDir, { recursive: true, force: true });
      }
      extractZipToDirSync(omoXpiPath, omoDir, { skipPrefixes: ['meta-inf/'] });
      if (fs.existsSync(omoManifestPath)) {
        const manifest = JSON.parse(fs.readFileSync(omoManifestPath, 'utf8')) as Record<string, any>;
        delete manifest.browser_specific_settings;
        if (manifest.background && Array.isArray(manifest.background.scripts) && manifest.background.scripts[0]) {
          manifest.background = {
            service_worker: stripLeadingSlash(manifest.background.scripts[0]),
          };
        }
        if (manifest.icons && typeof manifest.icons === 'object') {
          for (const k of Object.keys(manifest.icons)) {
            manifest.icons[k] = stripLeadingSlash(manifest.icons[k]);
          }
        }
        if (manifest.action && typeof manifest.action === 'object' && manifest.action.default_icon) {
          if (typeof manifest.action.default_icon === 'string') {
            manifest.action.default_icon = stripLeadingSlash(manifest.action.default_icon);
          }
        }
        if (Array.isArray(manifest.content_scripts)) {
          for (const cs of manifest.content_scripts) {
            if (Array.isArray(cs.js)) {
              cs.js = cs.js.map((j: string) => stripLeadingSlash(j));
            }
          }
        }
        fs.writeFileSync(omoManifestPath, JSON.stringify(manifest, null, 2), 'utf8');
      }
      fs.writeFileSync(omoMarkerPath, expectedVer, 'utf8');
    }

    // Suntikkan API key OMOcaptcha ke configs.json agar terbaca instan saat service worker OMOcaptcha start
    const configsPath = path.join(omoDir, 'configs.json');
    if (fs.existsSync(configsPath)) {
      try {
        const cfg = JSON.parse(fs.readFileSync(configsPath, 'utf8')) as Record<string, any>;
        const targetApiKey = cleanKey || 'YOUR_CLIEN_KEY';
        if (cfg.api_key !== targetApiKey || cfg.power_on !== true) {
          cfg.api_key = targetApiKey;
          cfg.power_on = true;
          fs.writeFileSync(configsPath, JSON.stringify(cfg, null, 2), 'utf8');
        }
        omoApiKeyInjected = Boolean(cleanKey);
      } catch {
        // ignore malformed configs.json
      }
    }

    if (fs.existsSync(omoManifestPath)) {
      resolvedOmoDir = omoDir;
      extensionPaths.push(omoDir);
    }
  }

  // 2) Violentmonkey MV3 (resmi Chrome MV3)
  if (fs.existsSync(violentmonkeyZipPath)) {
    const vmManifestPath = path.join(vmDir, 'manifest.json');
    const vmMarkerPath = path.join(vmDir, '.rage-vm-mv3-ver');
    const expectedVmVer = '2.50.0-mv3-v1';
    const needsExtract =
      !fs.existsSync(vmManifestPath) ||
      !fs.existsSync(vmMarkerPath) ||
      fs.readFileSync(vmMarkerPath, 'utf8').trim() !== expectedVmVer;

    if (needsExtract) {
      if (fs.existsSync(vmDir)) {
        fs.rmSync(vmDir, { recursive: true, force: true });
      }
      extractZipToDirSync(violentmonkeyZipPath, vmDir);
      if (fs.existsSync(vmManifestPath)) {
        try {
          const manifest = JSON.parse(fs.readFileSync(vmManifestPath, 'utf8')) as Record<string, any>;
          if (manifest.action && typeof manifest.action === 'object') {
            delete manifest.action.browser_style;
          }
          delete manifest.browser_specific_settings;
          fs.writeFileSync(vmManifestPath, JSON.stringify(manifest, null, 2), 'utf8');
        } catch {
          // ignore
        }
      }
      fs.writeFileSync(vmMarkerPath, expectedVmVer, 'utf8');
    }

    if (fs.existsSync(vmManifestPath)) {
      resolvedVmDir = vmDir;
      extensionPaths.push(vmDir);
    }
  }

  // 3) RAGE Error & /home Watcher MV3 (all_frames: true — menembus cross-origin OOPIF Arkose/PerimeterX & Shadow DOM)
  try {
    fs.mkdirSync(watcherDir, { recursive: true, mode: 0o700 });
    const watcherManifestPath = path.join(watcherDir, 'manifest.json');
    const watcherJsPath = path.join(watcherDir, 'watcher.js');
    const watcherManifest = JSON.stringify(
      {
        manifest_version: 3,
        name: 'RAGE Error & Home Watcher',
        version: '1.0.0',
        description: 'Fast-abort modal Please try again (OOPIF & Shadow DOM) + instant /home halt',
        content_scripts: [
          {
            matches: [
              'https://www.roblox.com/*',
              'https://web.roblox.com/*',
              'https://*.arkoselabs.com/*',
              'https://*.funcaptcha.com/*',
              'https://*.px-cloud.net/*',
              'https://*.px-cdn.net/*',
              'https://*.perimeterx.net/*',
            ],
            js: ['watcher.js'],
            run_at: 'document_start',
            all_frames: true,
          },
        ],
      },
      null,
      2
    );
    const watcherJs = buildChromiumWatcherContentScript();
    if (!fs.existsSync(watcherManifestPath) || fs.readFileSync(watcherManifestPath, 'utf8') !== watcherManifest) {
      fs.writeFileSync(watcherManifestPath, watcherManifest, 'utf8');
    }
    if (!fs.existsSync(watcherJsPath) || fs.readFileSync(watcherJsPath, 'utf8') !== watcherJs) {
      fs.writeFileSync(watcherJsPath, watcherJs, 'utf8');
    }
    resolvedWatcherDir = watcherDir;
    extensionPaths.push(watcherDir);
  } catch {
    // non-fatal
  }

  return {
    extensionPaths,
    omoDir: resolvedOmoDir,
    violentmonkeyDir: resolvedVmDir,
    watcherDir: resolvedWatcherDir,
    omoApiKeyInjected,
    omoKeyHash,
    bundledExtensionsReady: Boolean(resolvedOmoDir && resolvedVmDir),
  };
}

/**
 * Memastikan `Default/Local Extension Settings` direset ketika API Key OMOcaptcha baru saja diisi
 * atau diubah, sehingga service worker OMOcaptcha otomatis membaca ulang `configs.json` pada startup.
 */
export function syncWorkerOmoExtensionSettingsState(profileDir: string, omoKeyHash: string): void {
  if (!profileDir) return;
  fs.mkdirSync(profileDir, { recursive: true, mode: 0o700 });
  const markerPath = path.join(profileDir, '.rage-omo-applied-hash');
  const prevHash = fs.existsSync(markerPath) ? fs.readFileSync(markerPath, 'utf8').trim() : '';
  if (prevHash === omoKeyHash) return;

  const extSettingsDir = path.join(profileDir, 'Default', 'Local Extension Settings');
  if (fs.existsSync(extSettingsDir)) {
    try {
      fs.rmSync(extSettingsDir, { recursive: true, force: true });
    } catch {
      // ignore locked files
    }
  }
  try {
    fs.writeFileSync(markerPath, omoKeyHash, 'utf8');
  } catch {
    // ignore
  }
}

/**
 * Menghapus 100% history browser, favicons, form/autofill data, cookie situs, dan web storage situs
 * pada profil worker Chromium/Fingerprint-Chromium, sambil mempertahankan pengaturan ekstensi
 * (`Local Extension Settings`, `Sync Extension Settings`, `Extension State`, `Extensions`).
 */
export function wipeChromiumHistoryKeepExtensions(profileDir: string): void {
  if (!profileDir || !fs.existsSync(profileDir)) return;
  const defaultDir = path.join(profileDir, 'Default');
  if (!fs.existsSync(defaultDir)) return;

  const targets = [
    'History',
    'History-journal',
    'History Provider Cache',
    'Favicons',
    'Favicons-journal',
    'Visited Links',
    'Top Sites',
    'Top Sites-journal',
    'Shortcuts',
    'Shortcuts-journal',
    'Web Data',
    'Web Data-journal',
    'Login Data',
    'Login Data-journal',
    'Login Data For Account',
    'Login Data For Account-journal',
    'Cookies',
    'Cookies-journal',
    path.join('Network', 'Cookies'),
    path.join('Network', 'Cookies-journal'),
    path.join('Network', 'TransportSecurity'),
    path.join('Network', 'Reporting and NEL'),
    path.join('Network', 'Network Persistent State'),
    'Sessions',
    'Session Storage',
    'Local Storage',
    'IndexedDB',
    'Service Worker',
    'Shared Dictionary',
    'Site Characteristics Database',
    'BrowsingTopicsSiteData',
    'BrowsingTopicsState',
    'DIPS',
    'DIPS-wal',
    'DIPS-shm',
    'QuotaManager',
    'QuotaManager-journal',
    'Cache',
    'Code Cache',
    'GPUCache',
  ];

  for (const rel of targets) {
    const p = path.join(defaultDir, rel);
    if (fs.existsSync(p)) {
      try {
        fs.rmSync(p, { recursive: true, force: true });
      } catch {
        // ignore locked files
      }
    }
  }
}

export class FingerprintChromiumService {
  private static installing = false;
  private static installProgressText: string | null = null;
  private static installError: string | null = null;
  private static activeInstallPromise: Promise<void> | null = null;

  public static getInstallDir(): string {
    return path.resolve(process.cwd(), 'data', 'fingerprint_chromium');
  }

  public static isPlatformSupported(): boolean {
    return process.platform === 'win32' || process.platform === 'linux';
  }

  public static detectExecutable(customPath?: string): {
    installed: boolean;
    executablePath: string | null;
    version: string | null;
  } {
    const candidates: string[] = [];
    if (customPath && customPath.trim()) {
      candidates.push(customPath.trim());
    }
    if (process.env.FINGERPRINT_CHROMIUM_PATH?.trim()) {
      candidates.push(process.env.FINGERPRINT_CHROMIUM_PATH.trim());
    }
    for (const c of candidates) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) {
        return { installed: true, executablePath: c, version: this.readInstalledVersion() };
      }
    }

    const installDir = this.getInstallDir();
    const binNames = process.platform === 'win32' ? ['chrome.exe'] : ['chrome', 'chromium'];
    const found = findBinaryRecursive(installDir, binNames, 4);
    if (found) {
      let version = this.readInstalledVersion();
      if (!version) {
        try {
          const siblingManifest = fs
            .readdirSync(path.dirname(found))
            .find((f) => /^\d+\.\d+\.\d+\.\d+\.manifest$/i.test(f));
          if (siblingManifest) {
            version = siblingManifest.replace(/\.manifest$/i, '');
          }
        } catch {
          // ignore
        }
      }
      return {
        installed: true,
        executablePath: found,
        version: version || 'terpasang',
      };
    }

    return { installed: false, executablePath: null, version: null };
  }

  private static readInstalledVersion(): string | null {
    try {
      const metaPath = path.join(this.getInstallDir(), FINGERPRINT_CHROMIUM_META_FILE);
      if (!fs.existsSync(metaPath)) return null;
      const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { version?: string };
      return parsed.version || null;
    } catch {
      return null;
    }
  }

  public static getStatus(): FingerprintChromiumStatus {
    const det = this.detectExecutable();
    return {
      installed: det.installed,
      executablePath: det.executablePath,
      version: det.version,
      installDir: this.getInstallDir(),
      installing: this.installing,
      installProgressText: this.installProgressText,
      installError: this.installError,
      platformSupported: this.isPlatformSupported(),
    };
  }

  private static async resolveLatestReleaseAsset(): Promise<ReleaseAssetInfo> {
    const isWin = process.platform === 'win32';
    try {
      const releases = await fetchJsonHttps(GITHUB_RELEASES_LIST_URL, 15_000);
      const list = Array.isArray(releases) ? releases : [];
      for (const rel of list) {
        const tag = String(rel?.tag_name || '').trim();
        if (!tag || rel?.draft || rel?.prerelease) continue;
        if (FINGERPRINT_CHROMIUM_KNOWN_CRASHY_VERSIONS.has(tag)) continue;
        const assets = Array.isArray(rel?.assets) ? rel.assets : [];
        const matched = assets.find((a: any) => {
          const name = String(a?.name || '').toLowerCase();
          if (isWin) return name.includes('windows_x64') && name.endsWith('.zip');
          return name.includes('linux') && name.endsWith('.tar.xz');
        });
        if (matched?.browser_download_url && matched?.name) {
          return {
            tag,
            assetName: String(matched.name),
            downloadUrl: String(matched.browser_download_url),
          };
        }
      }
    } catch {
      // fallback ke rilis stabil terakhir bila GitHub API rate-limited
    }
    const fallbackAsset = isWin ? FALLBACK_WINDOWS_ASSET : FALLBACK_LINUX_ASSET;
    return {
      tag: FALLBACK_RELEASE_TAG,
      assetName: fallbackAsset,
      downloadUrl: `https://github.com/adryfish/fingerprint-chromium/releases/download/${FALLBACK_RELEASE_TAG}/${fallbackAsset}`,
    };
  }

  public static startInstallInBackground(replace = false): FingerprintChromiumStatus {
    if (!this.isPlatformSupported()) {
      this.installError = `Platform ${process.platform} belum didukung (hanya Windows x64 & Linux x64).`;
      return this.getStatus();
    }
    if (this.installing && this.activeInstallPromise) {
      return this.getStatus();
    }
    const cur = this.detectExecutable();
    if (cur.installed && !replace) {
      return this.getStatus();
    }

    this.installing = true;
    this.installError = null;
    this.installProgressText = 'Memeriksa rilis terbaru adryfish/fingerprint-chromium...';

    this.activeInstallPromise = (async () => {
      const installDir = this.getInstallDir();
      const tmpArchive = path.join(
        path.dirname(installDir),
        `.fp_chromium_download_${Date.now()}${process.platform === 'win32' ? '.zip' : '.tar.xz'}`
      );
      try {
        const asset = await this.resolveLatestReleaseAsset();
        fs.mkdirSync(path.dirname(installDir), { recursive: true, mode: 0o700 });
        this.installProgressText = `Mengunduh ${asset.assetName} (${asset.tag})...`;

        let lastReportAt = 0;
        await downloadFileWithRedirects(asset.downloadUrl, tmpArchive, (downloaded, total) => {
          const now = Date.now();
          if (now - lastReportAt < 400) return;
          lastReportAt = now;
          const dlMb = (downloaded / (1024 * 1024)).toFixed(1);
          if (total > 0) {
            const totMb = (total / (1024 * 1024)).toFixed(1);
            const pct = Math.min(100, Math.round((downloaded / total) * 100));
            this.installProgressText = `Mengunduh ${dlMb} MB / ${totMb} MB (${pct}%)...`;
          } else {
            this.installProgressText = `Mengunduh ${dlMb} MB...`;
          }
        });

        this.installProgressText = 'Mengekstrak binary Fingerprint Chromium...';
        if (replace && fs.existsSync(installDir)) {
          fs.rmSync(installDir, { recursive: true, force: true });
        }
        await extractArchive(tmpArchive, installDir);

        const det = this.detectExecutable();
        if (!det.installed || !det.executablePath) {
          throw new Error('Archive berhasil diekstrak tetapi binary chrome.exe tidak ditemukan.');
        }

        fs.writeFileSync(
          path.join(installDir, FINGERPRINT_CHROMIUM_META_FILE),
          JSON.stringify(
            {
              version: asset.tag,
              assetName: asset.assetName,
              executablePath: det.executablePath,
              installedAt: new Date().toISOString(),
            },
            null,
            2
          ),
          'utf8'
        );

        this.installProgressText = `Selesai terpasang (${asset.tag})`;
        this.installError = null;
      } catch (err) {
        this.installError = err instanceof Error ? err.message : String(err);
        this.installProgressText = null;
      } finally {
        try {
          if (fs.existsSync(tmpArchive)) fs.rmSync(tmpArchive, { force: true });
        } catch {
          // ignore
        }
        this.installing = false;
        this.activeInstallPromise = null;
      }
    })();

    return this.getStatus();
  }
}
