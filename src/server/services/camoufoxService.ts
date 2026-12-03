import fs from 'node:fs';
import path from 'node:path';
import {
  CamoufoxFetcher,
  INSTALL_DIR,
  installedVerStr,
  launchOptions,
  listInstalled,
} from 'camoufox';

export interface CamoufoxStatus {
  installed: boolean;
  executablePath: string | null;
  version: string | null;
  installDir: string;
  installing: boolean;
  installMessage: string | null;
  installError: string | null;
  updatedAt: string;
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
        this.installMessage = `Camoufox ${verify.version || ''} berhasil dipasang dan siap digunakan!`;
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
      useGeo: boolean,
      constrainSmallScreen = false
    ): Promise<Record<string, any>> => {
      const opts: Record<string, any> = {
        os: targetOs,
        executable_path: det.executablePath!,
        headless,
        exclude_addons: ['UBO'],
        block_webrtc: true,
        enable_cache: true,
        i_know_what_im_doing: true,
        ...(proxyArg ? { proxy: proxyArg } : {}),
        ...(useGeo ? { geoip: true } : { geoip: false }),
        ...(constrainSmallScreen ? { screen: { maxWidth: 1280, maxHeight: 720 } } : {}),
      };
      return withTimeout(
        launchOptions(opts),
        useGeo ? 14_000 : 10_000,
        useGeo ? 'Camoufox GeoIP launchOptions' : 'Camoufox launchOptions'
      );
    };

    let rawOpts: Record<string, any>;
    let geoipApplied = false;
    let geoipFallbackReason: string | undefined;

    const runWithSmallScreenFallback = async (useGeo: boolean): Promise<Record<string, any>> => {
      try {
        return await invokeLaunchOptions(useGeo, false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!headless && /monitor has|needs .* pixels/i.test(msg)) {
          return invokeLaunchOptions(useGeo, true);
        }
        throw err;
      }
    };

    if (geoipRequested) {
      try {
        rawOpts = await runWithSmallScreenFallback(true);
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
