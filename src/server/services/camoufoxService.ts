import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import tls from 'node:tls';
import {
  CamoufoxFetcher,
  INSTALL_DIR,
  installedVerStr,
  launchOptions,
  listInstalled,
} from 'camoufox';

import type { MasterCamoufoxProfileStatus } from './firefoxManualCapture.js';

export interface CamoufoxStatus {
  installed: boolean;
  executablePath: string | null;
  version: string | null;
  installDir: string;
  installing: boolean;
  installMessage: string | null;
  installError: string | null;
  updatedAt: string;
  masterProfile?: MasterCamoufoxProfileStatus;
}

export interface CamoufoxManualLaunchBundle {
  executablePath: string;
  env: Record<string, string>;
  extraPrefs: Record<string, unknown>;
  headless: boolean;
  geoipRequested: boolean;
  geoipApplied: boolean;
  geoipFallbackReason?: string;
}

function getCamoufoxBinaryRelPath(): string {
  if (process.platform === 'win32') return 'camoufox.exe';
  if (process.platform === 'darwin') return path.join('Camoufox.app', 'Contents', 'MacOS', 'camoufox');
  return 'camoufox-bin';
}

function findExecutableUnderDir(rootDir: string, maxDepth = 4): string | null {
  if (!rootDir || !fs.existsSync(rootDir)) return null;
  const binRel = getCamoufoxBinaryRelPath();
  const direct = path.join(rootDir, binRel);
  if (fs.existsSync(direct)) return direct;
  if (maxDepth <= 0) return null;

  try {
    for (const ent of fs.readdirSync(rootDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const found = findExecutableUnderDir(path.join(rootDir, ent.name), maxDepth - 1);
      if (found) return found;
    }
  } catch {
    // ignore unreadable directory
  }
  return null;
}

export function serializeFirefoxPrefLine(key: string, value: unknown): string | null {
  if (!key || typeof key !== 'string') return null;
  if (typeof value === 'boolean' || typeof value === 'number') {
    if (typeof value === 'number' && !Number.isFinite(value)) return null;
    return `user_pref(${JSON.stringify(key)}, ${value});`;
  }
  if (typeof value === 'string') {
    return `user_pref(${JSON.stringify(key)}, ${JSON.stringify(value)});`;
  }
  return null;
}

const EXIT_IP_HTTP_ENDPOINTS = [
  'http://api.ipify.org/',
  'http://checkip.amazonaws.com/',
  'http://icanhazip.com/',
];

function fetchPlainHttpViaProxy(
  proxyUrl: URL,
  targetUrl: string,
  timeoutMs: number
): Promise<string | null> {
  return new Promise((resolve) => {
    const parsedTarget = new URL(targetUrl);
    const proxyPort = Number(proxyUrl.port) || 80;
    const headers: Record<string, string> = {
      Host: parsedTarget.host,
      'User-Agent': 'curl/8.7.1',
      Connection: 'close',
    };
    if (proxyUrl.username || proxyUrl.password) {
      const creds = `${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`;
      headers['Proxy-Authorization'] = `Basic ${Buffer.from(creds).toString('base64')}`;
    }

    let settled = false;
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const req = http.request(
      {
        host: proxyUrl.hostname,
        port: proxyPort,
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
          if (total <= 1024) chunks.push(chunk);
        });
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8').trim();
          finish(net.isIP(text) !== 0 ? text : null);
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

function fetchHttpsIpifyViaConnect(proxyUrl: URL, timeoutMs: number): Promise<string | null> {
  return new Promise((resolve) => {
    const proxyPort = Number(proxyUrl.port) || 80;
    const authHeader =
      proxyUrl.username || proxyUrl.password
        ? `Proxy-Authorization: Basic ${Buffer.from(
            `${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`
          ).toString('base64')}\r\n`
        : '';

    let settled = false;
    let tlsSock: tls.TLSSocket | null = null;
    const sock = net.connect(proxyPort, proxyUrl.hostname);
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        tlsSock?.destroy();
      } catch {
        // ignore
      }
      try {
        sock.destroy();
      } catch {
        // ignore
      }
      resolve(val);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);
    timer.unref?.();

    sock.once('error', () => finish(null));
    sock.once('connect', () => {
      sock.write(
        `CONNECT api.ipify.org:443 HTTP/1.1\r\nHost: api.ipify.org:443\r\n${authHeader}\r\n`
      );
      let headBuf = Buffer.alloc(0);
      const onConnectData = (chunk: Buffer) => {
        headBuf = Buffer.concat([headBuf, chunk]);
        const idx = headBuf.indexOf('\r\n\r\n');
        if (idx === -1) {
          if (headBuf.length > 8192) finish(null);
          return;
        }
        sock.off('data', onConnectData);
        const statusLine = headBuf.subarray(0, idx).toString('latin1').split('\r\n')[0] || '';
        if (!/^HTTP\/\d\.\d\s+200\b/i.test(statusLine)) {
          finish(null);
          return;
        }
        tlsSock = tls.connect({ socket: sock, servername: 'api.ipify.org' }, () => {
          tlsSock!.write('GET / HTTP/1.1\r\nHost: api.ipify.org\r\nConnection: close\r\n\r\n');
        });
        let respBuf = Buffer.alloc(0);
        tlsSock.on('data', (d: Buffer) => {
          if (respBuf.length < 4096) respBuf = Buffer.concat([respBuf, d]);
        });
        tlsSock.on('end', () => {
          const raw = respBuf.toString('utf8');
          const bodyIdx = raw.indexOf('\r\n\r\n');
          if (bodyIdx === -1) {
            finish(null);
            return;
          }
          const body = raw.slice(bodyIdx + 4).trim().split(/\s+/)[0] || '';
          finish(net.isIP(body) !== 0 ? body : null);
        });
        tlsSock.on('error', () => finish(null));
      };
      sock.on('data', onConnectData);
    });
  });
}

/**
 * Mengambil exit IP asli SEGAR (tanpa cache) melalui LocalProxyBridge HTTP untuk setiap akun baru.
 * Mencegah cache `publicIPCache` bawaan camoufox memakai ulang GeoIP akun sebelumnya saat 1 worker
 * merotasi upstream sticky session pada port bridge lokal yang sama.
 */
export async function resolveProxyExitIp(
  proxyServer: string,
  timeoutMs = 5500
): Promise<string | null> {
  let parsed: URL;
  try {
    parsed = new URL(proxyServer);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:') {
    return null;
  }
  for (const endpoint of EXIT_IP_HTTP_ENDPOINTS) {
    const ip = await fetchPlainHttpViaProxy(parsed, endpoint, Math.min(timeoutMs, 3500));
    if (ip) return ip;
  }
  return fetchHttpsIpifyViaConnect(parsed, timeoutMs);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timeout (${Math.round(timeoutMs / 1000)}s)`)), timeoutMs);
    timer.unref?.();
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export class CamoufoxService {
  private static installing = false;
  private static installMessage: string | null = null;
  private static installError: string | null = null;
  private static activeInstallPromise: Promise<void> | null = null;
  private static geoipEnsurePromise: Promise<void> | null = null;

  /**
   * Memastikan database MaxMind GeoIP AIO (~54,2 MB) tersedia di disk secara single-flight
   * agar 18 worker paralel tidak berebut mengunduh/mengekstrak file .mmdb yang sama,
   * sekaligus menonaktifkan progress-bar terminal yang tampak berhenti di baris "Extracting...".
   */
  public static async ensureGeoipDatabaseReady(): Promise<void> {
    if (this.geoipEnsurePromise) {
      return this.geoipEnsurePromise;
    }

    const run = async (): Promise<void> => {
      try {
        const geoMod = await import('camoufox/dist/geolocation.js');
        const cfg = geoMod.loadGeoipConfig();
        const mmdbPath = geoMod.getMmdbPath('ipv4', cfg);
        const missingOrStale = !fs.existsSync(mmdbPath) || (await geoMod.needsUpdate(cfg));
        if (missingOrStale) {
          console.log('[Camoufox] Menyiapkan database GeoIP AIO (~54,2 MB) sekali saja...');
          await withTimeout(
            geoMod.downloadMmdb(undefined, () => {}, true),
            120_000,
            'Camoufox GeoIP AIO download'
          );
          console.log('[Camoufox] Database GeoIP AIO siap digunakan.');
        }
      } finally {
        this.geoipEnsurePromise = null;
      }
    };

    this.geoipEnsurePromise = run();
    return this.geoipEnsurePromise;
  }

  public static detectExecutable(customPath?: string): {
    executablePath: string | null;
    version: string | null;
    installDir: string;
  } {
    const binRel = getCamoufoxBinaryRelPath();

    if (customPath && customPath.trim()) {
      const p = path.resolve(customPath.trim());
      if (fs.existsSync(p)) {
        const stat = fs.statSync(p);
        if (stat.isFile()) {
          return { executablePath: p, version: 'custom', installDir: path.dirname(p) };
        }
        const nested = findExecutableUnderDir(p, 2);
        if (nested) {
          return { executablePath: nested, version: 'custom', installDir: p };
        }
      }
    }

    // 1. Cek daftar instalasi resmi camoufox (multiversion layout)
    try {
      const installed = listInstalled();
      const active = installed.find((v) => v.isActive) ?? installed[0];
      if (active?.path) {
        const execPath = path.join(active.path, binRel);
        if (fs.existsSync(execPath)) {
          return {
            executablePath: execPath,
            version: active.version?.fullString || active.folderName || null,
            installDir: INSTALL_DIR,
          };
        }
      }
    } catch {
      // ignore if not installed yet
    }

    // 2. Cek layout flat di INSTALL_DIR
    const flatExec = path.join(INSTALL_DIR, binRel);
    if (fs.existsSync(flatExec)) {
      let ver: string | null = null;
      try {
        ver = installedVerStr();
      } catch {
        ver = null;
      }
      return { executablePath: flatExec, version: ver, installDir: INSTALL_DIR };
    }

    // 3. Fallback scan browsers/ di INSTALL_DIR
    const scanned = findExecutableUnderDir(path.join(INSTALL_DIR, 'browsers'), 3);
    if (scanned) {
      return { executablePath: scanned, version: null, installDir: INSTALL_DIR };
    }

    // 4. Fallback folder portable lokal `data/camoufox/`
    const localPortable = findExecutableUnderDir(path.resolve(process.cwd(), 'data', 'camoufox'), 2);
    if (localPortable) {
      return {
        executablePath: localPortable,
        version: 'portable',
        installDir: path.resolve(process.cwd(), 'data', 'camoufox'),
      };
    }

    return { executablePath: null, version: null, installDir: INSTALL_DIR };
  }

  public static getStatus(customPath?: string): CamoufoxStatus {
    const det = this.detectExecutable(customPath);
    return {
      installed: Boolean(det.executablePath),
      executablePath: det.executablePath,
      version: det.version,
      installDir: det.installDir,
      installing: this.installing,
      installMessage: this.installMessage,
      installError: this.installError,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Memulai proses download & ekstraksi binary Camoufox (~1.27 GB) secara async di background
   * agar HTTP request tidak terkena timeout Cloudflare (100 dtk) maupun Multi-VPS remote relay.
   */
  public static startInstallInBackground(replace = false): CamoufoxStatus {
    if (this.installing && this.activeInstallPromise) {
      return this.getStatus();
    }

    const existing = this.detectExecutable();
    if (existing.executablePath && !replace) {
      this.installError = null;
      this.installMessage = `Camoufox sudah terpasang (${existing.version || 'aktif'}).`;
      return this.getStatus();
    }

    this.installing = true;
    this.installError = null;
    this.installMessage =
      'Sedang mengunduh & mengekstrak Camoufox (~1,27 GB) dari GitHub Releases... Mohon tunggu 1–4 menit.';

    this.activeInstallPromise = (async () => {
      try {
        const fetcher = await new CamoufoxFetcher().init();
        this.installMessage = `Mengunduh Camoufox ${fetcher.verstr || ''} (~1,27 GB)...`;
        await fetcher.install(replace);
        const verify = this.detectExecutable();
        if (!verify.executablePath) {
          throw new Error(
            'Download selesai tetapi binary camoufox.exe tidak ditemukan. Periksa Windows Defender / antivirus.'
          );
        }
        this.installMessage = `Menyiapkan database GeoIP (~54 MB) & model fingerprint...`;
        try {
          await this.ensureGeoipDatabaseReady();
        } catch {
          // Non-fatal: akan dicoba lagi otomatis saat worker GeoIP pertama kali berjalan
        }
        try {
          const targetOs =
            process.platform === 'win32'
              ? 'windows'
              : process.platform === 'darwin'
                ? 'macos'
                : 'linux';
          await withTimeout(
            launchOptions({
              os: targetOs,
              executable_path: verify.executablePath,
              headless: true,
              exclude_addons: ['UBO'],
              block_webrtc: true,
              geoip: false,
              i_know_what_im_doing: true,
            }),
            60_000,
            'Camoufox fpgen warmup'
          );
        } catch {
          // Non-fatal
        }
        this.installMessage = `Camoufox ${verify.version || ''} + GeoIP berhasil dipasang dan siap digunakan!`;
        this.installError = null;
      } catch (err) {
        this.installError = err instanceof Error ? err.message : String(err);
        this.installMessage = null;
      } finally {
        this.installing = false;
        this.activeInstallPromise = null;
      }
    })();

    return this.getStatus();
  }

  /**
   * Membangun bundle konfigurasi peluncuran Camoufox mode Manual (tanpa Playwright/WebDriver)
   * dengan identitas perangkat C++ unik per akun (`CAMOU_CONFIG_*`), dukungan GeoIP proxy,
   * serta pilihan mode Headed (jendela tampil) atau Headless (background tanpa jendela).
   */
  public static async buildManualLaunchBundle(params: {
    executablePath?: string;
    proxyServer?: string | null;
    useGeoIp?: boolean;
    headless?: boolean;
  }): Promise<CamoufoxManualLaunchBundle> {
    const det = this.detectExecutable(params.executablePath);
    if (!det.executablePath) {
      throw new Error(
        'Binary Camoufox belum terpasang di VPS ini. Klik tombol "DOWNLOAD CAMOUFOX" di panel Browser terlebih dahulu.'
      );
    }

    const targetOs =
      process.platform === 'win32'
        ? 'windows'
        : process.platform === 'darwin'
          ? 'macos'
          : 'linux';
    const headless = Boolean(params.headless);
    const geoipRequested = Boolean(params.useGeoIp && params.proxyServer);
    const proxyArg = params.proxyServer ? { server: params.proxyServer } : undefined;

    const invokeLaunchOptions = async (
      geoipValue: boolean | string,
      constrainSmallScreen = false
    ): Promise<Record<string, any>> => {
      const useGeo = Boolean(geoipValue);
      const opts: Record<string, any> = {
        os: targetOs,
        executable_path: det.executablePath!,
        headless,
        exclude_addons: ['UBO'],
        block_webrtc: true,
        enable_cache: true,
        i_know_what_im_doing: true,
        // Tetap kirim proxy agar launchOptions tidak menjalankan probe IPv6 host (!proxy),
        // sementara geoip diisi string IP segar (bukan true) agar tidak pernah menyentuh publicIPCache.
        ...(proxyArg ? { proxy: proxyArg } : {}),
        ...(useGeo ? { geoip: geoipValue } : { geoip: false }),
        ...(constrainSmallScreen ? { screen: { maxWidth: 1280, maxHeight: 720 } } : {}),
      };
      return withTimeout(
        launchOptions(opts),
        useGeo ? 14_000 : 12_000,
        useGeo ? 'Camoufox GeoIP launchOptions' : 'Camoufox launchOptions'
      );
    };

    let rawOpts: Record<string, any>;
    let geoipApplied = false;
    let geoipFallbackReason: string | undefined;

    const runWithSmallScreenFallback = async (
      geoipValue: boolean | string
    ): Promise<Record<string, any>> => {
      try {
        return await invokeLaunchOptions(geoipValue, false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!headless && /monitor has|needs .* pixels/i.test(msg)) {
          return invokeLaunchOptions(geoipValue, true);
        }
        throw err;
      }
    };

    if (geoipRequested) {
      try {
        await this.ensureGeoipDatabaseReady();
        const freshExitIp = params.proxyServer
          ? await resolveProxyExitIp(params.proxyServer, 5500)
          : null;
        if (!freshExitIp && params.proxyServer?.startsWith('http://')) {
          throw new Error('Gagal membaca exit IP proxy untuk GeoIP');
        }
        rawOpts = await runWithSmallScreenFallback(freshExitIp || true);
        geoipApplied = true;
      } catch (err) {
        geoipFallbackReason = err instanceof Error ? err.message : String(err);
        rawOpts = await runWithSmallScreenFallback(false);
        geoipApplied = false;
      }
    } else {
      rawOpts = await runWithSmallScreenFallback(false);
    }

    const envOut: Record<string, string> = {};
    const rawEnv = (rawOpts.env ?? {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(rawEnv)) {
      if (v === undefined || v === null) continue;
      if (
        k.startsWith('CAMOU_CONFIG') ||
        k.startsWith('CAMOU_PREFS') ||
        k === 'FONTCONFIG_FILE' ||
        k === 'MOZ_HEADLESS'
      ) {
        envOut[k] = String(v);
      }
    }
    if (headless) {
      envOut.MOZ_HEADLESS = '1';
    }

    // Saring firefoxUserPrefs agar tidak bentrok dengan pengaturan LocalProxyBridge & bypass RAGE
    const extraPrefs: Record<string, unknown> = {};
    const rawPrefs = (rawOpts.firefoxUserPrefs ?? {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(rawPrefs)) {
      if (k.startsWith('network.proxy.')) continue;
      extraPrefs[k] = v;
    }

    return {
      executablePath: String(rawOpts.executablePath || det.executablePath),
      env: envOut,
      extraPrefs,
      headless,
      geoipRequested,
      geoipApplied,
      geoipFallbackReason,
    };
  }
}
