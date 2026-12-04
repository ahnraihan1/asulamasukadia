import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';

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
}

interface ReleaseAssetInfo {
  tag: string;
  assetName: string;
  downloadUrl: string;
}

const GITHUB_LATEST_RELEASE_URL =
  'https://api.github.com/repos/adryfish/fingerprint-chromium/releases/latest';

// Fallback rilis resmi terbaru bila GitHub API terkena rate limit (HTTP 403)
const FALLBACK_RELEASE_TAG = '150.0.7871.186';
const FALLBACK_WINDOWS_ASSET =
  'ungoogled-chromium_150.0.7871.186-1.1_windows_x64.zip';
const FALLBACK_LINUX_ASSET =
  'ungoogled-chromium-150.0.7871.186-1-x86_64_linux.tar.xz';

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
      return {
        installed: true,
        executablePath: found,
        version: this.readInstalledVersion() || 'terpasang',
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
      const data = await fetchJsonHttps(GITHUB_LATEST_RELEASE_URL, 15_000);
      const tag = String(data?.tag_name || FALLBACK_RELEASE_TAG);
      const assets = Array.isArray(data?.assets) ? data.assets : [];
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
