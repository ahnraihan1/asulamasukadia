import { execFile, spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  applyWindowRectAccountJitter,
  buildCamoufoxPerfPrefs,
  buildFirefoxDataSaverPrefs,
  buildFirefoxDisableWebAuthnPrefs,
  buildFirefoxMainPerfPrefs,
  buildFirefoxUniqueAccountFingerprintPrefs,
  CAMOUFOX_MAX_IDB_USER_VERSION,
  copyFirefoxProfileSnapshot,
  detectFirefoxProfiles,
  getFirefoxProxyBypassList,
  getMasterCamoufoxProfileDir,
  getMasterFirefoxProfileDir,
  hasValidMasterFirefoxProfile,
  inspectProfileExtensionIdbCompatibility,
  isFirefoxProfileLocked,
  MASTER_PROFILE_META_FILE,
  removeStaleFirefoxSessionFiles,
  stripIncompatibleCamoufoxExtensionStorage,
} from './firefoxMarionetteDriver.js';
import {
  applyWin32WindowRect,
  patchFirefoxXulstoreRect,
  win32HelperDaemon,
  WindowRect,
} from './windowTiling.js';
import {
  getBundledCamoufoxExtensionsDir,
  serializeFirefoxPrefLine,
} from './camoufoxService.js';
import {
  buildFirefoxUserContentStripBgCss,
  RAGE_USERCONTENT_BG_MARKER,
} from './robloxFormFiller.js';
import type { ProxyStaticBypassMode } from './localProxyBridge.js';

/**
 * Menulis/menghapus `<profileDir>/chrome/userContent.css` native Firefox/Camoufox agar background
 * kolase CreateAccount & badge App Store langsung dihilangkan sejak 0ms (bahkan tanpa Violentmonkey).
 */
export function syncFirefoxProfileUserContentCss(profileDir: string, enabled: boolean): void {
  const chromeDir = path.join(profileDir, 'chrome');
  const cssPath = path.join(chromeDir, 'userContent.css');
  try {
    if (!enabled) {
      if (fs.existsSync(cssPath)) {
        const cur = fs.readFileSync(cssPath, 'utf8');
        if (cur.includes(RAGE_USERCONTENT_BG_MARKER)) {
          fs.rmSync(cssPath, { force: true });
        }
      }
      return;
    }
    const desired = buildFirefoxUserContentStripBgCss();
    if (fs.existsSync(cssPath)) {
      const cur = fs.readFileSync(cssPath, 'utf8');
      if (cur === desired) return;
    } else {
      fs.mkdirSync(chromeDir, { recursive: true, mode: 0o700 });
    }
    fs.writeFileSync(cssPath, desired, 'utf8');
  } catch {
    // non-fatal
  }
}

export interface OpenedFirefoxHandle {
  pid: number | null;
  usedIsolatedInstance: boolean;
  wasMainProfileLockedBeforeLaunch: boolean;
}

/**
 * Membuka Firefox secara BIASA (tanpa protokol otomasi / Marionette / WebDriver),
 * sehingga tidak ada penanda "browser dikendalikan otomatis" dan CAPTCHA diselesaikan
 * murni oleh manusia.
 */
export function openFirefoxNormally(params: {
  executablePath: string;
  profileDir: string;
  url: string;
  proxyServer?: string | null;
  forceIsolatedInstance?: boolean;
  dataSaver?: boolean;
  staticBypassMode?: ProxyStaticBypassMode;
  disableImages?: boolean;
  tileRect?: WindowRect | null;
  headless?: boolean;
  isCamoufox?: boolean;
  extraEnv?: Record<string, string>;
  extraUserPrefs?: Record<string, unknown>;
}): OpenedFirefoxHandle {
  const userJsPath = path.join(params.profileDir, 'user.js');
  const lowerProf = params.profileDir.toLowerCase();
  const isWorkerCopy =
    lowerProf.includes('firefox_main_sync_worker_') || lowerProf.includes('camoufox_sync_worker_');
  const execBase = path.basename(params.executablePath).toLowerCase();
  const isCamoufox =
    Boolean(params.isCamoufox) || execBase.includes('camoufox') || execBase.includes('camoucat');
  const isolated = Boolean(
    params.proxyServer || params.forceIsolatedInstance || isWorkerCopy || isCamoufox || params.headless
  );
  const dataSaver = params.dataSaver ?? true;
  const prefsLines: string[] = [];

  if (params.extraUserPrefs) {
    for (const [k, v] of Object.entries(params.extraUserPrefs)) {
      if (k.startsWith('network.proxy.')) continue;
      const line = serializeFirefoxPrefLine(k, v);
      if (line) prefsLines.push(line);
    }
  }

  if (params.proxyServer) {
    try {
      const u = new URL(params.proxyServer);
      const host = JSON.stringify(u.hostname);
      const port = Number(u.port || 80);
      prefsLines.push('user_pref("network.proxy.type", 1);');
      if (u.protocol.startsWith('socks')) {
        prefsLines.push(
          `user_pref("network.proxy.socks", ${host});`,
          `user_pref("network.proxy.socks_port", ${port});`,
          'user_pref("network.proxy.socks_remote_dns", true);'
        );
      } else {
        prefsLines.push(
          `user_pref("network.proxy.http", ${host});`,
          `user_pref("network.proxy.http_port", ${port});`,
          `user_pref("network.proxy.ssl", ${host});`,
          `user_pref("network.proxy.ssl_port", ${port});`,
          'user_pref("network.proxy.share_proxy_settings", true);'
        );
      }
      prefsLines.push(
        `user_pref("network.proxy.no_proxies_on", ${JSON.stringify(getFirefoxProxyBypassList(dataSaver))});`,
        'user_pref("network.proxy.allow_hijacking_localhost", false);',
        'user_pref("signon.autologin.proxy", true);'
      );
    } catch {
      // proxy tidak valid, lanjut tanpa proxy
    }
  }

  if (isolated) {
    prefsLines.push(...buildFirefoxDisableWebAuthnPrefs());
    // Untuk Camoufox, identitas CPU/bahasa/geo/WebGL/Canvas diatur langsung oleh C++ MaskConfig (`CAMOU_CONFIG_*`)
    if (!isCamoufox) {
      prefsLines.push(...buildFirefoxUniqueAccountFingerprintPrefs());
      prefsLines.push(...buildFirefoxMainPerfPrefs());
    }
    if (isCamoufox) {
      prefsLines.push(...buildCamoufoxPerfPrefs());
    }
    prefsLines.push(...buildFirefoxDataSaverPrefs(dataSaver));
    if (params.staticBypassMode === 'DATA_SAVER') {
      prefsLines.push(
        'user_pref("media.autoplay.default", 5);',
        'user_pref("media.autoplay.blocking_policy", 2);',
        'user_pref("media.preload.default", 0);'
      );
    }
    // Suntikkan chrome/userContent.css native agar background kolase CreateAccount hilang 0ms di Firefox & Camoufox
    syncFirefoxProfileUserContentCss(params.profileDir, dataSaver);
  }

  if (prefsLines.length > 0) {
    fs.writeFileSync(userJsPath, `${prefsLines.join('\n')}\n`, 'utf8');
  } else if (isWorkerCopy && fs.existsSync(userJsPath)) {
    // Hapus sisa user.js proxy lama jika dijalankan tanpa proxy/dataSaver pada profil salinan worker
    try {
      fs.rmSync(userJsPath, { force: true });
    } catch {
      // ignore
    }
  }

  const spawnEnv = params.extraEnv ? { ...process.env, ...params.extraEnv } : undefined;
  const winProcName: 'firefox.exe' | 'camoufox.exe' | 'camoucat.exe' = isCamoufox
    ? execBase === 'camoucat.exe'
      ? 'camoucat.exe'
      : 'camoufox.exe'
    : 'firefox.exe';

  if (isolated) {
    const targetTileRect = isCamoufox
      ? (params.tileRect ?? null)
      : applyWindowRectAccountJitter(params.tileRect ?? null);
    if (!params.headless && targetTileRect) {
      patchFirefoxXulstoreRect(params.profileDir, targetTileRect);
    }
    const cliArgs = [
      '-no-remote',
      '-new-instance',
      ...(params.headless ? ['-headless'] : []),
      '-profile',
      params.profileDir,
      params.url,
    ];
    const child = spawn(params.executablePath, cliArgs, {
      detached: true,
      stdio: 'ignore',
      ...(spawnEnv ? { env: spawnEnv } : {}),
    });
    child.unref();
    if (targetTileRect && !params.headless) {
      void applyWin32WindowRect({
        processName: winProcName,
        matchToken: isWorkerCopy ? path.basename(params.profileDir) : undefined,
        spawnedPid: child.pid ?? null,
        rect: targetTileRect,
      });
    }
    return {
      pid: child.pid ?? null,
      usedIsolatedInstance: true,
      wasMainProfileLockedBeforeLaunch: false,
    };
  }

  const locked = isFirefoxProfileLocked(params.profileDir);
  const args = locked
    ? ['-new-window', params.url]
    : ['-profile', params.profileDir, '-new-window', params.url];
  const child = spawn(params.executablePath, args, {
    detached: true,
    stdio: 'ignore',
    ...(spawnEnv ? { env: spawnEnv } : {}),
  });
  child.unref();
  if (params.tileRect && !params.headless) {
    void applyWin32WindowRect({
      processName: winProcName,
      spawnedPid: child.pid ?? null,
      rect: params.tileRect,
    });
  }
  return {
    pid: child.pid ?? null,
    usedIsolatedInstance: false,
    wasMainProfileLockedBeforeLaunch: locked,
  };
}

function execTaskkillAsync(args: string[]): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    execFile('taskkill.exe', args, { windowsHide: true, timeout: 4000 }, (err) => {
      resolve(!err);
    });
  });
}

async function waitForProfileUnlock(profileDir: string, timeoutMs: number, intervalMs = 200): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isFirefoxProfileLocked(profileDir)) {
      return true;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return !isFirefoxProfileLocked(profileDir);
}

/**
 * Menutup instance Firefox milik profil/worker tertentu secara aman (WM_CLOSE dulu baru /F jika perlu)
 * dan menunggu sampai OS melepas file lock `parent.lock` agar jendela berikutnya bisa dibuka bersih.
 * Memprioritaskan native `taskkill.exe` via PID agar tidak memicu WMI / powershell.exe berulang saat 50+ worker.
 */
export async function closeFirefoxManualInstance(params: {
  profileDir: string;
  spawnedPid?: number | null;
  usedIsolatedInstance?: boolean;
  wasMainProfileLockedBeforeLaunch?: boolean;
  processName?: 'firefox.exe' | 'camoufox.exe' | 'camoucat.exe';
  headless?: boolean;
}): Promise<boolean> {
  const lowerProf = params.profileDir.toLowerCase();
  const isCamoufoxCopy = lowerProf.includes('camoufox_sync_worker_');
  const isWorkerCopy = lowerProf.includes('firefox_main_sync_worker_') || isCamoufoxCopy;
  const procName: 'firefox.exe' | 'camoufox.exe' | 'camoucat.exe' =
    params.processName ?? (isCamoufoxCopy ? 'camoufox.exe' : 'firefox.exe');
  const canSafelyCloseWholeProcess =
    isWorkerCopy || params.usedIsolatedInstance || !params.wasMainProfileLockedBeforeLaunch;

  if (!canSafelyCloseWholeProcess) {
    return false;
  }

  if (process.platform === 'win32') {
    const matchToken = isWorkerCopy ? path.basename(params.profileDir) : params.profileDir;
    const rootPid = params.spawnedPid && params.spawnedPid > 0 ? params.spawnedPid : null;

    // 1. Jalur cepat native tanpa PowerShell/WMI bila PID proses Firefox/Camoufox diketahui
    if (rootPid) {
      // Proses -headless di Windows tidak memiliki WM_CLOSE message loop -> langsung /T /F (hemat 2,4 dtk/akun)
      if (!params.headless) {
        const softOk = await execTaskkillAsync(['/PID', String(rootPid)]);
        if (softOk && (await waitForProfileUnlock(params.profileDir, 1800, 100))) {
          await new Promise((r) => setTimeout(r, 120));
          if (!isFirefoxProfileLocked(params.profileDir)) {
            return true;
          }
        }
      }
      const hardOk = await execTaskkillAsync(['/T', '/F', '/PID', String(rootPid)]);
      if (hardOk && (await waitForProfileUnlock(params.profileDir, 1200, 100))) {
        await new Promise((r) => setTimeout(r, 120));
        if (!isFirefoxProfileLocked(params.profileDir)) {
          return true;
        }
      }
    }

    // 2. Fallback melalui 1 daemon PowerShell persisten jika PID launcher sempat beralih (mis. self-restart Gecko)
    if (!params.headless) {
      await win32HelperDaemon.send(
        { cmd: 'close_by_token', procName, token: matchToken, rootPid, force: false },
        3500
      );
      if (await waitForProfileUnlock(params.profileDir, 1800, 100)) {
        await new Promise((r) => setTimeout(r, 80));
        return true;
      }
    }

    await win32HelperDaemon.send(
      { cmd: 'close_by_token', procName, token: matchToken, rootPid, force: true },
      3500
    );
    return waitForProfileUnlock(params.profileDir, 1800, 120);
  }

  if (params.spawnedPid) {
    try {
      process.kill(params.spawnedPid, 'SIGTERM');
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export const ROBLOX_TRACKING_DOMAINS = [
  'roblox.com',
  'roblox.cn',
  'roblox.qq.com',
  'robloxdev.com',
  'rbxcdn.com',
  'rbx.com',
  'rbxtrk.com',
  'rbxinfra.net',
  'robloxlabs.com',
  'arkoselabs.com',
  'arkoselabs.cn',
  'arkose.com',
  'funcaptcha.com',
  'funcaptcha.co',
  'px-cloud.net',
  'px-cdn.net',
  'px-client.net',
  'pxchk.net',
  'perimeterx.net',
  'humansecurity.com',
  'hsprotect.net',
] as const;

const TRACKING_URL_REGEX = new RegExp(
  ROBLOX_TRACKING_DOMAINS.map((d) => d.replace(/\./g, '\\.')).join('|'),
  'i'
);

const TRACKING_HOST_PREFILTER_PATTERNS = [
  '%roblox%',
  '%rbxcdn%',
  '%rbx.com%',
  '%rbxtrk%',
  '%rbxinfra%',
  '%arkose%',
  '%funcaptcha%',
  '%px-cloud%',
  '%px-cdn%',
  '%px-client%',
  '%pxchk%',
  '%perimeterx%',
  '%humansecurity%',
  '%hsprotect%',
];

const SAFE_STATIC_ROBLOX_CDN_HOST_RE =
  /^(?:js|css|images|static|t\d+|tr|c\d+|fts)\.rbxcdn\.com$|^cdn\.foundation\.roblox\.com$/i;

export function matchesTrackingDomain(hostOrOrigin: string): boolean {
  const cleaned = hostOrOrigin.trim().toLowerCase().replace(/^\.+/, '');
  if (!cleaned) return false;
  return ROBLOX_TRACKING_DOMAINS.some((d) => cleaned === d || cleaned.endsWith(`.${d}`));
}

export function matchesTrackingUrl(urlOrKey: string): boolean {
  if (!urlOrKey) return false;
  try {
    const parsed = new URL(urlOrKey);
    if (matchesTrackingDomain(parsed.hostname)) return true;
  } catch {
    // bukan URL penuh; cek pola string / partitionKey
  }
  return TRACKING_URL_REGEX.test(urlOrKey);
}

function getSqliteTableNames(db: DatabaseSync): Set<string> {
  const rows = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as Array<{
    name: string;
  }>;
  return new Set(rows.map((r) => r.name));
}

function checkpointSqliteWal(db: DatabaseSync): void {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // ignore if journal mode bukan WAL
  }
}

function buildHostLikeWhereClause(column: string): string {
  return ROBLOX_TRACKING_DOMAINS.map((d) => `${column} LIKE '%${d}'`).join(' OR ');
}

function filterIdsByMatchingValue(
  db: DatabaseSync,
  sql: string,
  matcher: (val: string) => boolean
): number[] {
  const rows = db.prepare(sql).all() as Array<{ id: number; val: string | null }>;
  const ids: number[] = [];
  for (const row of rows) {
    if (row.val && matcher(row.val)) {
      ids.push(row.id);
    }
  }
  return ids;
}

function deleteByIdChunks(
  db: DatabaseSync,
  table: string,
  column: string,
  ids: number[],
  chunkSize = 400
): number {
  let deleted = 0;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(', ');
    const info = db.prepare(`DELETE FROM ${table} WHERE ${column} IN (${placeholders})`).run(...chunk);
    deleted += Number(info.changes ?? 0);
  }
  return deleted;
}

/**
 * Membersihkan seluruh cookie Roblox, PerimeterX (`_px*`), Arkose/FunCaptcha, dan CDN pelacaknya
 * di `cookies.sqlite` milik profil salinan worker/master agar akun baru mendapat identitas sesi/anti-bot bersih.
 * Cookie situs lain (Google, Discord, dll.), `127.0.0.1` worker ID, & pengaturan ekstensi tetap aman.
 */
export function clearRobloxAuthCookiesInSqlite(profileDir: string): number {
  const cookiesPath = path.join(profileDir, 'cookies.sqlite');
  if (!fs.existsSync(profileDir) || isFirefoxProfileLocked(profileDir)) return 0;

  // Hapus file backup cookie lama Firefox (cookies.sqlite.bak) yang menyimpan sisa halaman freelist
  try {
    for (const f of fs.readdirSync(profileDir)) {
      if (/^cookies\.sqlite\..*bak$/i.test(f) || f.toLowerCase() === 'cookies.sqlite.bak') {
        try {
          fs.rmSync(path.join(profileDir, f), { force: true });
        } catch {
          // ignore locked backup
        }
      }
    }
  } catch {
    // ignore scan error
  }

  if (!fs.existsSync(cookiesPath)) return 0;

  try {
    const db = new DatabaseSync(cookiesPath);
    try {
      const cols = db.prepare('PRAGMA table_info(moz_cookies)').all() as Array<{ name: string }>;
      const hasOriginAttrs = cols.some((c) => c.name === 'originAttributes');
      const partitionClause = hasOriginAttrs
        ? ` OR (originAttributes IS NOT NULL AND (${ROBLOX_TRACKING_DOMAINS.map(
            (d) => `originAttributes LIKE '%${d}%'`
          ).join(' OR ')}))`
        : '';

      const info = db
        .prepare(
          `DELETE FROM moz_cookies
           WHERE ${buildHostLikeWhereClause('host')}
              OR name LIKE '\\_px%' ESCAPE '\\'
              OR LOWER(name) IN (
                'pxcts', 'pxhd', 'pxvid', 'pxsid',
                'guestdata', '.roblosecurity',
                'rbxsessiontracker', 'rbxeventtrackerv2', 'rbxsource', 'rbx-ip2'
              )${partitionClause}`
        )
        .run();
      checkpointSqliteWal(db);
      return Number(info.changes ?? 0);
    } finally {
      db.close();
    }
  } catch {
    return 0;
  }
}

/**
 * Menghapus entri origin Roblox/Arkose/PerimeterX dari QuotaManager `storage.sqlite`
 * agar `navigator.storage.estimate()` dan timestamp akses origin selalu bersih.
 */
export function clearRobloxOriginFromStorageSqlite(profileDir: string): number {
  const storageSqlitePath = path.join(profileDir, 'storage.sqlite');
  if (!fs.existsSync(storageSqlitePath) || isFirefoxProfileLocked(profileDir)) return 0;
  try {
    const sdb = new DatabaseSync(storageSqlitePath);
    try {
      const tables = getSqliteTableNames(sdb);
      if (!tables.has('origin')) return 0;
      const cols = sdb.prepare('PRAGMA table_info(origin)').all() as Array<{ name: string }>;
      const colNames = new Set(cols.map((c) => c.name));
      const matchCols = ['origin', 'group_', 'suffix'].filter((c) => colNames.has(c));
      if (matchCols.length === 0) return 0;
      const clause = ROBLOX_TRACKING_DOMAINS.flatMap((d) =>
        matchCols.map((c) => `LOWER(${c}) LIKE '%${d}%'`)
      ).join(' OR ');
      const info = sdb.prepare(`DELETE FROM origin WHERE ${clause}`).run();
      checkpointSqliteWal(sdb);
      return Number(info.changes ?? 0);
    } finally {
      sdb.close();
    }
  } catch {
    return 0;
  }
}

/**
 * Menghapus LocalStorage / IndexedDB (`storage/default`, `storage/permanent`, `storage/temporary`,
 * `storage.sqlite`, `storage/ls-archive.sqlite`, `webappsstore.sqlite`, dan entri `serviceworker.txt`)
 * KHUSUS domain Roblox, Arkose/FunCaptcha, dan PerimeterX/HUMAN pada salinan profil,
 * sambil mempertahankan `moz-extension+++*`, `chrome`, cache CDN statis aman, & situs lain.
 */
export function clearRobloxAndCaptchaStorage(profileDir: string): number {
  if (!fs.existsSync(profileDir) || isFirefoxProfileLocked(profileDir)) return 0;
  let removed = 0;

  for (const bucket of ['default', 'permanent', 'temporary']) {
    const storageBucketDir = path.join(profileDir, 'storage', bucket);
    if (!fs.existsSync(storageBucketDir)) continue;
    try {
      for (const entry of fs.readdirSync(storageBucketDir)) {
        if (entry.startsWith('moz-extension+++') || entry === 'chrome') continue;
        if (TRACKING_URL_REGEX.test(entry)) {
          try {
            fs.rmSync(path.join(storageBucketDir, entry), { recursive: true, force: true });
            removed++;
          } catch {
            // ignore locked folder
          }
        }
      }
    } catch {
      // ignore storage scan error
    }
  }

  removed += clearRobloxOriginFromStorageSqlite(profileDir);

  for (const wsPath of [
    path.join(profileDir, 'webappsstore.sqlite'),
    path.join(profileDir, 'storage', 'ls-archive.sqlite'),
  ]) {
    if (!fs.existsSync(wsPath)) continue;
    try {
      const wdb = new DatabaseSync(wsPath);
      try {
        const tables = getSqliteTableNames(wdb);
        if (tables.has('webappsstore2')) {
          const reversedPatterns = ROBLOX_TRACKING_DOMAINS.map(
            (d) => `originKey LIKE '%${d.split('').reverse().join('')}%'`
          ).join(' OR ');
          const info = wdb.prepare(`DELETE FROM webappsstore2 WHERE ${reversedPatterns}`).run();
          checkpointSqliteWal(wdb);
          removed += Number(info.changes ?? 0);
        }
      } finally {
        wdb.close();
      }
    } catch {
      // ignore if table absent
    }
  }

  const swPath = path.join(profileDir, 'serviceworker.txt');
  if (fs.existsSync(swPath)) {
    try {
      const raw = fs.readFileSync(swPath, 'utf8');
      const lines = raw.split(/\r?\n/);
      const kept = lines.filter((line) => !TRACKING_URL_REGEX.test(line));
      if (kept.length !== lines.length) {
        fs.writeFileSync(swPath, kept.join('\n'), 'utf8');
      }
    } catch {
      // ignore
    }
  }

  return removed;
}

/**
 * Membersihkan riwayat kunjungan, bookmark URL, favicon, izin situs, preferensi konten,
 * bounce-tracking, dan autofill form KHUSUS domain Roblox / Arkose / PerimeterX tanpa menghapus
 * riwayat website lain (Google, YouTube, GitHub, dll.) di `places.sqlite`.
 */
export function clearRobloxPlacesHistoryInSqlite(profileDir: string): number {
  if (!fs.existsSync(profileDir) || isFirefoxProfileLocked(profileDir)) return 0;
  let removed = 0;

  const placesPath = path.join(profileDir, 'places.sqlite');
  if (fs.existsSync(placesPath)) {
    try {
      const pdb = new DatabaseSync(placesPath);
      try {
        const tables = getSqliteTableNames(pdb);
        if (tables.has('moz_places')) {
          const prefilter = TRACKING_HOST_PREFILTER_PATTERNS.map((p) => `LOWER(url) LIKE '${p}'`).join(
            ' OR '
          );
          const placeIds = filterIdsByMatchingValue(
            pdb,
            `SELECT id, url AS val FROM moz_places WHERE ${prefilter}`,
            matchesTrackingUrl
          );
          const originIds = tables.has('moz_origins')
            ? filterIdsByMatchingValue(pdb, `SELECT id, host AS val FROM moz_origins`, matchesTrackingDomain)
            : [];

          if (placeIds.length > 0 || originIds.length > 0) {
            pdb.exec('BEGIN IMMEDIATE;');
            try {
              if (placeIds.length > 0) {
                if (tables.has('moz_historyvisits_extra') && tables.has('moz_historyvisits')) {
                  for (let i = 0; i < placeIds.length; i += 400) {
                    const chunk = placeIds.slice(i, i + 400);
                    const ph = chunk.map(() => '?').join(', ');
                    pdb
                      .prepare(
                        `DELETE FROM moz_historyvisits_extra WHERE visit_id IN (SELECT id FROM moz_historyvisits WHERE place_id IN (${ph}))`
                      )
                      .run(...chunk);
                  }
                }
                for (const tbl of [
                  'moz_historyvisits',
                  'moz_inputhistory',
                  'moz_annos',
                  'moz_places_extra',
                  'moz_newtab_shortcuts_interaction',
                ]) {
                  if (tables.has(tbl)) {
                    deleteByIdChunks(pdb, tbl, 'place_id', placeIds);
                  }
                }
                if (tables.has('moz_places_metadata')) {
                  deleteByIdChunks(pdb, 'moz_places_metadata', 'place_id', placeIds);
                  deleteByIdChunks(pdb, 'moz_places_metadata', 'referrer_place_id', placeIds);
                }
                if (tables.has('moz_bookmarks')) {
                  deleteByIdChunks(pdb, 'moz_bookmarks', 'fk', placeIds);
                }
                removed += deleteByIdChunks(pdb, 'moz_places', 'id', placeIds);
              }
              if (originIds.length > 0 && tables.has('moz_origins')) {
                deleteByIdChunks(pdb, 'moz_origins', 'id', originIds);
              }
              pdb.exec('COMMIT;');
            } catch (err) {
              pdb.exec('ROLLBACK;');
              throw err;
            }
            checkpointSqliteWal(pdb);
          }
        }
      } finally {
        pdb.close();
      }
    } catch {
      // ignore places cleanup error
    }
  }

  const faviconsPath = path.join(profileDir, 'favicons.sqlite');
  if (fs.existsSync(faviconsPath)) {
    try {
      const fdb = new DatabaseSync(faviconsPath);
      try {
        const tables = getSqliteTableNames(fdb);
        if (tables.has('moz_pages_w_icons') && tables.has('moz_icons')) {
          const prefilterPage = TRACKING_HOST_PREFILTER_PATTERNS.map(
            (p) => `LOWER(page_url) LIKE '${p}'`
          ).join(' OR ');
          const prefilterIcon = TRACKING_HOST_PREFILTER_PATTERNS.map(
            (p) => `LOWER(icon_url) LIKE '${p}'`
          ).join(' OR ');
          const pageIds = filterIdsByMatchingValue(
            fdb,
            `SELECT id, page_url AS val FROM moz_pages_w_icons WHERE ${prefilterPage}`,
            matchesTrackingUrl
          );
          const iconIds = filterIdsByMatchingValue(
            fdb,
            `SELECT id, icon_url AS val FROM moz_icons WHERE ${prefilterIcon}`,
            matchesTrackingUrl
          );
          if (pageIds.length > 0 || iconIds.length > 0) {
            fdb.exec('BEGIN IMMEDIATE;');
            try {
              if (tables.has('moz_icons_to_pages')) {
                if (pageIds.length > 0) deleteByIdChunks(fdb, 'moz_icons_to_pages', 'page_id', pageIds);
                if (iconIds.length > 0) deleteByIdChunks(fdb, 'moz_icons_to_pages', 'icon_id', iconIds);
              }
              if (pageIds.length > 0) removed += deleteByIdChunks(fdb, 'moz_pages_w_icons', 'id', pageIds);
              if (iconIds.length > 0) removed += deleteByIdChunks(fdb, 'moz_icons', 'id', iconIds);
              fdb.exec('COMMIT;');
            } catch (err) {
              fdb.exec('ROLLBACK;');
              throw err;
            }
            checkpointSqliteWal(fdb);
          }
        }
      } finally {
        fdb.close();
      }
    } catch {
      // ignore favicon cleanup error
    }
  }

  const auxRules: Array<{ file: string; targets: Array<{ table: string; column: string }> }> = [
    {
      file: 'permissions.sqlite',
      targets: [
        { table: 'moz_perms', column: 'origin' },
        { table: 'moz_hosts', column: 'host' },
        { table: 'moz_origin_interactions', column: 'origin' },
      ],
    },
    {
      file: 'bounce-tracking-protection.sqlite',
      targets: [
        { table: 'sites', column: 'siteHost' },
        { table: 'sites', column: 'originAttributeSuffix' },
      ],
    },
  ];

  for (const rule of auxRules) {
    const dbPath = path.join(profileDir, rule.file);
    if (!fs.existsSync(dbPath)) continue;
    try {
      const adb = new DatabaseSync(dbPath);
      try {
        const tables = getSqliteTableNames(adb);
        for (const t of rule.targets) {
          if (!tables.has(t.table)) continue;
          const clause = ROBLOX_TRACKING_DOMAINS.map((d) => `LOWER(${t.column}) LIKE '%${d}%'`).join(
            ' OR '
          );
          const info = adb.prepare(`DELETE FROM ${t.table} WHERE ${clause}`).run();
          removed += Number(info.changes ?? 0);
        }
        checkpointSqliteWal(adb);
      } finally {
        adb.close();
      }
    } catch {
      // ignore aux db errors
    }
  }

  const contentPrefsPath = path.join(profileDir, 'content-prefs.sqlite');
  if (fs.existsSync(contentPrefsPath)) {
    try {
      const cpdb = new DatabaseSync(contentPrefsPath);
      try {
        const tables = getSqliteTableNames(cpdb);
        if (tables.has('groups') && tables.has('prefs')) {
          const groupIds = filterIdsByMatchingValue(
            cpdb,
            `SELECT id, name AS val FROM groups`,
            matchesTrackingUrl
          );
          if (groupIds.length > 0) {
            deleteByIdChunks(cpdb, 'prefs', 'groupID', groupIds);
            removed += deleteByIdChunks(cpdb, 'groups', 'id', groupIds);
            checkpointSqliteWal(cpdb);
          }
        }
      } finally {
        cpdb.close();
      }
    } catch {
      // ignore content-prefs error
    }
  }

  const formHistoryPath = path.join(profileDir, 'formhistory.sqlite');
  if (fs.existsSync(formHistoryPath)) {
    try {
      const fhdb = new DatabaseSync(formHistoryPath);
      try {
        const tables = getSqliteTableNames(fhdb);
        if (tables.has('moz_formhistory')) {
          const info = fhdb
            .prepare(
              `DELETE FROM moz_formhistory
               WHERE LOWER(fieldname) IN ('username', 'signup-username', 'password', 'signup-password', 'birthday', 'birthmonth', 'birthyear')
                  OR ${ROBLOX_TRACKING_DOMAINS.map((d) => `LOWER(value) LIKE '%${d}%'`).join(' OR ')}`
            )
            .run();
          checkpointSqliteWal(fhdb);
          removed += Number(info.changes ?? 0);
        }
      } finally {
        fhdb.close();
      }
    } catch {
      // ignore formhistory error
    }
  }

  return removed;
}

/**
 * Menanamkan cookie `rage_worker_id` KHUSUS untuk `127.0.0.1` dan `localhost` ke `cookies.sqlite`
 * profil salinan worker agar browser worker selalu teridentifikasi unik ke server lokal RAGE
 * tanpa mengirim data apa pun ke domain eksternal (roblox.com / CAPTCHA).
 */
export function setWorkerLoopbackCookieInSqlite(profileDir: string, workerId: number): boolean {
  const cookiesPath = path.join(profileDir, 'cookies.sqlite');
  if (!fs.existsSync(cookiesPath) || isFirefoxProfileLocked(profileDir) || workerId <= 0) {
    return false;
  }

  try {
    const db = new DatabaseSync(cookiesPath);
    try {
      const colsInfo = db.prepare('PRAGMA table_info(moz_cookies)').all() as Array<{ name: string }>;
      const colNames = new Set(colsInfo.map((c) => c.name));
      if (!colNames.has('name') || !colNames.has('value') || !colNames.has('host')) {
        return false;
      }

      db.prepare(
        `DELETE FROM moz_cookies WHERE name = 'rage_worker_id' AND host IN ('127.0.0.1', 'localhost')`
      ).run();

      const userVerRow = db.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined;
      const schemaVersion = Number(userVerRow?.user_version ?? 0);
      const nowMs = Date.now();
      const nowMicros = nowMs * 1000;
      // Firefox modern (cookies.sqlite user_version >= 15) menyimpan `expiry` dalam milidetik;
      // menulis dalam detik akan dianggap sudah kedaluwarsa sejak 1970 oleh Firefox & WebExtension.
      const expiryValue =
        schemaVersion > 0 && schemaVersion < 15
          ? Math.floor(nowMs / 1000) + 30 * 86400
          : nowMs + 30 * 86400 * 1000;

      for (const host of ['127.0.0.1', 'localhost']) {
        const record: Record<string, string | number> = {
          originAttributes: '',
          name: 'rage_worker_id',
          value: String(workerId),
          host,
          path: '/',
          expiry: expiryValue,
          lastAccessed: nowMicros,
          creationTime: nowMicros,
          isSecure: 0,
          isHttpOnly: 0,
          inBrowserElement: 0,
          sameSite: 0,
          rawSameSite: 0,
          schemeMap: 1,
          isPartitionedAttributeSet: 0,
          updateTime: nowMicros,
        };
        const activeCols = Object.keys(record).filter((k) => colNames.has(k));
        const placeholders = activeCols.map(() => '?').join(', ');
        db.prepare(
          `INSERT INTO moz_cookies (${activeCols.join(', ')}) VALUES (${placeholders})`
        ).run(...activeCols.map((k) => record[k]));
      }
      checkpointSqliteWal(db);
      return true;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

function openSqliteCopyReadonly<T>(
  sqliteFilePath: string,
  fn: (db: DatabaseSync) => T,
  fallback: T
): T {
  if (!fs.existsSync(sqliteFilePath)) return fallback;

  const baseName = path.basename(sqliteFilePath);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-ffro-'));
  try {
    for (const suffix of ['', '-wal', '-shm']) {
      const f = sqliteFilePath + suffix;
      if (fs.existsSync(f)) {
        try {
          fs.copyFileSync(f, path.join(tmpDir, baseName + suffix));
        } catch {
          // ignore transient WAL copy errors
        }
      }
    }
    const dbCopy = new DatabaseSync(path.join(tmpDir, baseName));
    try {
      return fn(dbCopy);
    } finally {
      dbCopy.close();
    }
  } catch {
    return fallback;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export async function getSqliteFileSignatureAsync(sqliteFilePath: string): Promise<string> {
  const statSig = async (target: string): Promise<string> => {
    try {
      const st = await fs.promises.stat(target, { bigint: true });
      return `${st.mtimeNs}:${st.size}`;
    } catch {
      return '0:0';
    }
  };
  const [mainSig, walSig] = await Promise.all([
    statSig(sqliteFilePath),
    statSig(`${sqliteFilePath}-wal`),
  ]);
  return `${mainSig}|${walSig}`;
}

async function openSqliteCopyReadonlyAsync<T>(
  sqliteFilePath: string,
  fn: (db: DatabaseSync) => T,
  fallback: T
): Promise<T> {
  const baseName = path.basename(sqliteFilePath);
  let tmpDir: string | null = null;
  try {
    await fs.promises.access(sqliteFilePath);
    tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'rage-ffro-'));
    const targetDir = tmpDir;
    await Promise.all(
      ['', '-wal', '-shm'].map(async (suffix) => {
        try {
          await fs.promises.copyFile(sqliteFilePath + suffix, path.join(targetDir, baseName + suffix));
        } catch {
          // ignore absent or transient sidecars
        }
      })
    );
    const dbCopy = new DatabaseSync(path.join(tmpDir, baseName));
    try {
      return fn(dbCopy);
    } finally {
      dbCopy.close();
    }
  } catch {
    return fallback;
  } finally {
    if (tmpDir) {
      await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

const ROBLOX_HOME_URL_RE =
  /^https:\/\/(?:www|web)\.roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?home(?:[/?#]|$)/i;

function queryHasRecentRobloxHomeVisit(dbCopy: DatabaseSync, sinceMs: number): boolean {
  const sinceMicros = Math.max(0, (sinceMs - 5000) * 1000);
  const rows = dbCopy
    .prepare(
      `SELECT p.url
       FROM moz_historyvisits v
       JOIN moz_places p ON v.place_id = p.id
       WHERE (p.url LIKE 'https://www.roblox.com/%home%' OR p.url LIKE 'https://web.roblox.com/%home%')
         AND v.visit_date >= ?`
    )
    .all(sinceMicros) as Array<{ url?: string }>;
  return rows.some((row) => typeof row.url === 'string' && ROBLOX_HOME_URL_RE.test(row.url));
}

/**
 * Membaca (read-only, lewat salinan sementara) apakah profil Firefox telah mengunjungi
 * `roblox.com/home` (termasuk URL terlokalisasi GeoIP seperti `/th/home`, `/pt/home`) sejak `sinceMs` (epoch ms).
 */
export function hasRecentRobloxHomeVisit(profileDir: string, sinceMs: number): boolean {
  return openSqliteCopyReadonly(
    path.join(profileDir, 'places.sqlite'),
    (dbCopy) => queryHasRecentRobloxHomeVisit(dbCopy, sinceMs),
    false
  );
}

/**
 * Versi async non-blocking dari `hasRecentRobloxHomeVisit` untuk multi-worker skala besar.
 */
export async function hasRecentRobloxHomeVisitAsync(
  profileDir: string,
  sinceMs: number
): Promise<boolean> {
  return openSqliteCopyReadonlyAsync(
    path.join(profileDir, 'places.sqlite'),
    (dbCopy) => queryHasRecentRobloxHomeVisit(dbCopy, sinceMs),
    false
  );
}

function queryLatestRoblosecurityFromDb(
  dbCopy: DatabaseSync,
  minCreationMs?: number
): string | null {
  let hasCreationTime = false;
  if (minCreationMs !== undefined && Number.isFinite(minCreationMs) && minCreationMs > 0) {
    try {
      const cols = dbCopy.prepare('PRAGMA table_info(moz_cookies)').all() as Array<{ name: string }>;
      hasCreationTime = cols.some((c) => c.name === 'creationTime');
    } catch {
      hasCreationTime = false;
    }
  }

  if (hasCreationTime && minCreationMs !== undefined) {
    const minCreationMicros = Math.max(0, (minCreationMs - 15_000) * 1000);
    const row = dbCopy
      .prepare(
        `SELECT value FROM moz_cookies
         WHERE name = '.ROBLOSECURITY'
           AND host LIKE '%roblox.com'
           AND (creationTime IS NULL OR creationTime = 0 OR creationTime >= ?)
         ORDER BY lastAccessed DESC LIMIT 1`
      )
      .get(minCreationMicros) as { value?: string } | undefined;
    return row?.value && row.value.length > 20 ? row.value : null;
  }

  const row = dbCopy
    .prepare(
      `SELECT value FROM moz_cookies
       WHERE name = '.ROBLOSECURITY' AND host LIKE '%roblox.com'
       ORDER BY lastAccessed DESC LIMIT 1`
    )
    .get() as { value?: string } | undefined;
  return row?.value && row.value.length > 20 ? row.value : null;
}

/**
 * Membaca (read-only, lewat salinan sementara) nilai cookie .ROBLOSECURITY dari
 * file cookies.sqlite milik profil Firefox pengguna sendiri.
 */
export function readRoblosecurityFromProfile(
  profileDir: string,
  minCreationMs?: number
): string | null {
  return openSqliteCopyReadonly(
    path.join(profileDir, 'cookies.sqlite'),
    (dbCopy) => queryLatestRoblosecurityFromDb(dbCopy, minCreationMs),
    null
  );
}

/**
 * Membaca `.ROBLOSECURITY` secara async HANYA bila fingerprint mtime/ukuran `cookies.sqlite` (+ `-wal`) berubah
 * sejak polling sebelumnya, menghindari ratusan copyFileSync & mkdtempSync/detik saat 30-50+ worker aktif.
 */
export async function readRoblosecurityIfChangedAsync(
  profileDir: string,
  prevFingerprint: string | null,
  forceCheck = false,
  minCreationMs?: number
): Promise<{ changed: boolean; fingerprint: string; cookie: string | null }> {
  const cookiesPath = path.join(profileDir, 'cookies.sqlite');
  const fingerprint = await getSqliteFileSignatureAsync(cookiesPath);

  if (fingerprint.startsWith('0:0|')) {
    return { changed: false, fingerprint, cookie: null };
  }

  if (!forceCheck && prevFingerprint !== null && fingerprint === prevFingerprint) {
    return { changed: false, fingerprint, cookie: null };
  }

  const cookie = await openSqliteCopyReadonlyAsync(
    cookiesPath,
    (dbCopy) => queryLatestRoblosecurityFromDb(dbCopy, minCreationMs),
    null
  );

  return { changed: true, fingerprint, cookie };
}

/**
 * Menghapus entri disk cache Firefox (`cache2/entries/`) yang teracuni redirect permanen
 * `HTTP/1.1 301 Moved Permanently -> https://www.roblox.cn/home` (biasanya berukuran < 16 KB)
 * tanpa menghapus cache aset statis JS/CSS/font agar kuota proxy tetap hemat.
 *
 * Jika jumlah file cache2 membengkak ekstrem (> 2.000 file dari profil lama 1 GB), langsung
 * bersihkan folder `cache2/` sekali agar tidak memblokir event loop dengan puluhan ribu `statSync`.
 */
const CACHE2_TAIL_SCAN_BYTES = 8192;

/**
 * Mengevaluasi trailer metadata entri disk cache Firefox (`cache2/entries/<hash>`).
 * Menghapus SEMUA cache anti-bot (PerimeterX/HUMAN, Arkose/FunCaptcha), API/telemetri Roblox
 * (`apis.roblox.com`, `ecsv2.roblox.com`, `auth.roblox.com`, `www.roblox.com`, `ncs.roblox.com`),
 * serta redirect China (`roblox.cn`) agar ETag / `ic.px-cloud.net/bd/sync.html` tidak melacak lintas-akun,
 * sambil mempertahankan aset statis CDN aman (`*.rbxcdn.com`, `cdn.foundation.roblox.com`) demi hemat kuota.
 */
function shouldPurgeCache2Tail(tailBuf: Buffer, totalSize: number): boolean {
  if (tailBuf.length === 0) return false;

  let meta = '';
  if (totalSize >= 8 && tailBuf.length >= 4) {
    const metaStart = tailBuf.readUInt32BE(tailBuf.length - 4);
    const metaLen = totalSize - metaStart;
    if (metaStart > 0 && metaLen > 4 && metaLen <= tailBuf.length) {
      meta = tailBuf.subarray(tailBuf.length - metaLen, tailBuf.length - 4).toString('latin1');
    }
  }
  if (!meta) {
    // Fallback untuk file entri kecil sintetis (mis. pengujian) tanpa binary trailer Firefox
    if (totalSize > 16384) return false;
    meta = tailBuf.toString('latin1');
  }

  if (/roblox\.cn/i.test(meta)) {
    return true;
  }

  const keyMatch = meta.match(/(O\^[^\x00]+|:[a-z]+:\/\/[^\x00\r\n]+)/i);
  if (!keyMatch) {
    return false;
  }

  const keyStr = keyMatch[1];
  const urlMatch = keyStr.match(/:(https?:\/\/([^/\x00\r\n\s:]+)[^\x00\r\n\s]*)/i);
  if (!urlMatch) {
    return false;
  }

  const host = urlMatch[2].toLowerCase();
  const isTrackingRelated = matchesTrackingDomain(host) || TRACKING_URL_REGEX.test(keyStr);
  if (!isTrackingRelated) {
    return false;
  }

  // Pertahankan HANYA aset statis CDN aman tanpa Set-Cookie untuk hemat kuota proxy
  if (SAFE_STATIC_ROBLOX_CDN_HOST_RE.test(host) && !/set-cookie:/i.test(meta)) {
    return false;
  }

  return true;
}

function readTrailingBytesSync(filePath: string, totalSize: number, maxBytes: number): Buffer {
  const len = Math.min(totalSize, maxBytes);
  const start = Math.max(0, totalSize - len);
  const buf = Buffer.allocUnsafe(len);
  const fd = fs.openSync(filePath, 'r');
  try {
    const bytesRead = fs.readSync(fd, buf, 0, len, start);
    return bytesRead === len ? buf : buf.subarray(0, bytesRead);
  } finally {
    fs.closeSync(fd);
  }
}

async function readTrailingBytesAsync(
  filePath: string,
  totalSize: number,
  maxBytes: number
): Promise<Buffer> {
  const len = Math.min(totalSize, maxBytes);
  const start = Math.max(0, totalSize - len);
  const buf = Buffer.allocUnsafe(len);
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const { bytesRead } = await fh.read(buf, 0, len, start);
    return bytesRead === len ? buf : buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

/**
 * Menghapus entri disk cache Firefox (`cache2/entries/`) milik anti-bot (PerimeterX/Arkose/FunCaptcha),
 * API/HTML/telemetri Roblox, serta redirect permanen `roblox.cn`, sambil mempertahankan aset statis
 * CDN aman (`*.rbxcdn.com` / `cdn.foundation.roblox.com`) agar kuota proxy tetap hemat.
 *
 * Jika jumlah file cache2 membengkak ekstrem (> 2.000 file dari profil lama), langsung
 * bersihkan folder `cache2/` sekali agar tidak memblokir event loop.
 */
export function purgePoisonedRoblox301Cache(profileDir: string): number {
  const cache2Dir = path.join(profileDir, 'cache2');
  const entriesDir = path.join(cache2Dir, 'entries');
  if (!fs.existsSync(entriesDir)) return 0;

  let removed = 0;
  try {
    const entries = fs.readdirSync(entriesDir);
    if (entries.length > 2000) {
      fs.rmSync(cache2Dir, { recursive: true, force: true });
      return entries.length;
    }
    for (const name of entries) {
      const fullPath = path.join(entriesDir, name);
      try {
        const st = fs.statSync(fullPath);
        if (!st.isFile() || st.size === 0) continue;
        const tailBuf = readTrailingBytesSync(fullPath, st.size, CACHE2_TAIL_SCAN_BYTES);
        if (shouldPurgeCache2Tail(tailBuf, st.size)) {
          fs.rmSync(fullPath, { force: true });
          removed++;
        }
      } catch {
        // ignore locked/vanished cache entry
      }
    }
    if (removed > 0) {
      for (const idxFile of ['index', 'index.log', 'index.tmp']) {
        try {
          fs.rmSync(path.join(cache2Dir, idxFile), { force: true });
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore unreadable cache2
  }
  return removed;
}

/**
 * Versi async non-blocking dari `purgePoisonedRoblox301Cache` dengan yield periodik
 * agar scan `cache2/entries/` tidak pernah memacetkan event loop saat 50+ worker aktif.
 */
export async function purgePoisonedRoblox301CacheAsync(profileDir: string): Promise<number> {
  const cache2Dir = path.join(profileDir, 'cache2');
  const entriesDir = path.join(cache2Dir, 'entries');
  let entries: string[];
  try {
    entries = await fs.promises.readdir(entriesDir);
  } catch {
    return 0;
  }

  if (entries.length > 2000) {
    await fs.promises.rm(cache2Dir, { recursive: true, force: true }).catch(() => {});
    return entries.length;
  }

  let removed = 0;
  for (let i = 0; i < entries.length; i++) {
    if (i > 0 && i % 64 === 0) {
      await new Promise<void>((r) => setImmediate(r));
    }
    const fullPath = path.join(entriesDir, entries[i]);
    try {
      const st = await fs.promises.stat(fullPath);
      if (!st.isFile() || st.size === 0) continue;
      const tailBuf = await readTrailingBytesAsync(fullPath, st.size, CACHE2_TAIL_SCAN_BYTES);
      if (shouldPurgeCache2Tail(tailBuf, st.size)) {
        await fs.promises.rm(fullPath, { force: true });
        removed++;
      }
    } catch {
      // ignore locked/vanished cache entry
    }
  }

  if (removed > 0) {
    await Promise.all(
      ['index', 'index.log', 'index.tmp'].map((idxFile) =>
        fs.promises.rm(path.join(cache2Dir, idxFile), { force: true }).catch(() => {})
      )
    );
  }
  return removed;
}

const SAFE_SHAREABLE_STATIC_CDN_HOST_RE =
  /^(?:js|css)\.rbxcdn\.com$|^cdn\.foundation\.roblox\.com$|^fonts\.gstatic\.com$|^fonts\.googleapis\.com$/i;

const SHARED_CACHE2_MAX_ENTRY_BYTES = 8 * 1024 * 1024;
const SHARED_CACHE2_MAX_SEED_FILES = 160;
const SHARED_CACHE2_HARVEST_INTERVAL_MS = 10 * 60 * 1000;
const lastSharedCache2HarvestAt = new Map<'firefox' | 'camoufox', number>();

function getSharedStaticCache2EntriesDir(
  engineKind: 'firefox' | 'camoufox',
  customSeedRoot?: string
): string {
  const root = customSeedRoot
    ? path.resolve(customSeedRoot)
    : path.resolve(process.cwd(), 'data', 'shared_static_cdn_cache2');
  return path.join(root, engineKind, 'entries');
}

function extractSafeShareableStaticCache2Host(tailBuf: Buffer, totalSize: number): string | null {
  if (tailBuf.length === 0) return null;
  if (shouldPurgeCache2Tail(tailBuf, totalSize)) return null;

  let meta = '';
  if (totalSize >= 8 && tailBuf.length >= 4) {
    const metaStart = tailBuf.readUInt32BE(tailBuf.length - 4);
    const metaLen = totalSize - metaStart;
    if (metaStart > 0 && metaLen > 4 && metaLen <= tailBuf.length) {
      meta = tailBuf.subarray(tailBuf.length - metaLen, tailBuf.length - 4).toString('latin1');
    }
  }
  if (!meta) {
    if (totalSize > 16384) return null;
    meta = tailBuf.toString('latin1');
  }

  if (/set-cookie:/i.test(meta) || /roblox\.cn/i.test(meta)) {
    return null;
  }

  const keyMatch = meta.match(/(O\^[^\x00]+|:[a-z]+:\/\/[^\x00\r\n]+)/i);
  if (!keyMatch) return null;

  const urlMatch = keyMatch[1].match(/:(https:\/\/([^/\x00\r\n\s:]+)[^\x00\r\n\s]*)/i);
  if (!urlMatch) return null;

  const host = urlMatch[2].toLowerCase();
  return SAFE_SHAREABLE_STATIC_CDN_HOST_RE.test(host) ? host : null;
}

/**
 * Memanen entri disk cache Firefox/Camoufox (`cache2/entries/`) yang murni berasal dari
 * CDN statis aman (`js.rbxcdn.com`, `css.rbxcdn.com`, `cdn.foundation.roblox.com`,
 * `fonts.gstatic.com`, `fonts.googleapis.com`) tanpa Set-Cookie, untuk dipakai ulang
 * oleh worker lain yang `cache2/`-nya masih dingin.
 */
export async function harvestSafeStaticCache2EntriesAsync(
  workerProfileDir: string,
  engineKind: 'firefox' | 'camoufox',
  customSeedRoot?: string
): Promise<number> {
  const srcEntriesDir = path.join(workerProfileDir, 'cache2', 'entries');
  let srcNames: string[];
  try {
    srcNames = await fs.promises.readdir(srcEntriesDir);
  } catch {
    return 0;
  }
  if (srcNames.length === 0) return 0;

  const seedEntriesDir = getSharedStaticCache2EntriesDir(engineKind, customSeedRoot);
  await fs.promises.mkdir(seedEntriesDir, { recursive: true, mode: 0o700 });

  let existingSeedNames: string[] = [];
  try {
    existingSeedNames = await fs.promises.readdir(seedEntriesDir);
  } catch {
    existingSeedNames = [];
  }

  if (!customSeedRoot) {
    const lastAt = lastSharedCache2HarvestAt.get(engineKind) ?? 0;
    if (
      existingSeedNames.length >= 35 &&
      Date.now() - lastAt < SHARED_CACHE2_HARVEST_INTERVAL_MS
    ) {
      return 0;
    }
  }

  let totalSeedCount = existingSeedNames.length;
  let harvested = 0;

  for (let i = 0; i < srcNames.length; i++) {
    if (totalSeedCount >= SHARED_CACHE2_MAX_SEED_FILES) break;
    if (i > 0 && i % 32 === 0) {
      await new Promise<void>((r) => setImmediate(r));
    }
    const name = srcNames[i];
    const srcPath = path.join(srcEntriesDir, name);
    try {
      const st = await fs.promises.stat(srcPath);
      if (!st.isFile() || st.size <= 256 || st.size > SHARED_CACHE2_MAX_ENTRY_BYTES) {
        continue;
      }
      const tailBuf = await readTrailingBytesAsync(srcPath, st.size, CACHE2_TAIL_SCAN_BYTES);
      const safeHost = extractSafeShareableStaticCache2Host(tailBuf, st.size);
      if (!safeHost) continue;

      const dstPath = path.join(seedEntriesDir, name);
      let needCopy = true;
      let existedBefore = false;
      try {
        const dstStat = await fs.promises.stat(dstPath);
        existedBefore = true;
        if (dstStat.isFile() && dstStat.size === st.size) {
          needCopy = false;
        }
      } catch {
        needCopy = true;
      }
      if (!needCopy) continue;

      await fs.promises.copyFile(srcPath, dstPath);
      harvested++;
      if (!existedBefore) totalSeedCount++;
    } catch {
      // ignore vanished/locked cache entry
    }
  }

  if (!customSeedRoot && (harvested > 0 || totalSeedCount >= 35)) {
    lastSharedCache2HarvestAt.set(engineKind, Date.now());
  }
  return harvested;
}

/**
 * Menyemai entri CDN statis aman (`js.rbxcdn.com`, `css.rbxcdn.com`, `cdn.foundation.roblox.com`,
 * `fonts.gstatic.com`, `fonts.googleapis.com`) ke `cache2/entries/` profil worker yang masih dingin
 * (< 8 file), lalu menghapus file indeks `cache2` agar Firefox/Camoufox mengindeks ulang saat startup.
 */
export async function seedWorkerStaticCache2IfColdAsync(
  workerProfileDir: string,
  engineKind: 'firefox' | 'camoufox',
  customSeedRoot?: string
): Promise<number> {
  const dstCache2Dir = path.join(workerProfileDir, 'cache2');
  const dstEntriesDir = path.join(dstCache2Dir, 'entries');

  try {
    const existingWorkerEntries = await fs.promises.readdir(dstEntriesDir);
    if (existingWorkerEntries.length >= 8) {
      return 0;
    }
  } catch {
    // cold cache2/entries dir -> proceed to seed
  }

  const seedEntriesDir = getSharedStaticCache2EntriesDir(engineKind, customSeedRoot);
  let seedNames: string[];
  try {
    seedNames = await fs.promises.readdir(seedEntriesDir);
  } catch {
    return 0;
  }
  if (seedNames.length === 0) return 0;

  await fs.promises.mkdir(dstEntriesDir, { recursive: true, mode: 0o700 });

  let seeded = 0;
  for (let i = 0; i < seedNames.length; i++) {
    if (i > 0 && i % 32 === 0) {
      await new Promise<void>((r) => setImmediate(r));
    }
    const name = seedNames[i];
    const srcPath = path.join(seedEntriesDir, name);
    const dstPath = path.join(dstEntriesDir, name);
    try {
      if (fs.existsSync(dstPath)) continue;
      const st = await fs.promises.stat(srcPath);
      if (!st.isFile() || st.size <= 256 || st.size > SHARED_CACHE2_MAX_ENTRY_BYTES) continue;
      await fs.promises.copyFile(srcPath, dstPath);
      seeded++;
    } catch {
      // ignore transient copy error
    }
  }

  if (seeded > 0) {
    await Promise.all(
      ['index', 'index.log', 'index.tmp'].map((idxFile) =>
        fs.promises.rm(path.join(dstCache2Dir, idxFile), { force: true }).catch(() => {})
      )
    );
  }
  return seeded;
}

/**
 * Menghapus seluruh folder disk cache Firefox (`cache2/`) pada profil worker bila terdeteksi
 * redirect China (`roblox.cn`) agar redirect 301 permanen tidak pernah tersisa.
 */
export function clearFirefoxDiskCache(profileDir: string): boolean {
  const cache2Dir = path.join(profileDir, 'cache2');
  if (!fs.existsSync(cache2Dir)) return false;
  try {
    fs.rmSync(cache2Dir, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

/**
 * Menghapus 100% history browser, bookmark backup, favicon, formhistory, cookie situs,
 * web storage situs, HSTS, izin situs, dan sessionstore pada profil Camoufox
 * sehingga benar-benar 0 history & 0 jejak browsing — HANYA menyisakan ekstensi (.xpi)
 * beserta storage native ekstensi (`storage/<bucket>/moz-extension+++*`, API key OMOcaptcha, dll.).
 */
export function wipeAllBrowserHistoryAndSiteDataKeepExtensions(profileDir: string): void {
  if (!profileDir || !fs.existsSync(profileDir)) return;

  const filesAndDirsToWipe = [
    'places.sqlite',
    'places.sqlite-wal',
    'places.sqlite-shm',
    'favicons.sqlite',
    'favicons.sqlite-wal',
    'favicons.sqlite-shm',
    'bookmarkbackups',
    'formhistory.sqlite',
    'formhistory.sqlite-wal',
    'formhistory.sqlite-shm',
    'cookies.sqlite',
    'cookies.sqlite-wal',
    'cookies.sqlite-shm',
    'cookies.sqlite.bak',
    'webappsstore.sqlite',
    'webappsstore.sqlite-wal',
    'webappsstore.sqlite-shm',
    'permissions.sqlite',
    'permissions.sqlite-wal',
    'permissions.sqlite-shm',
    'content-prefs.sqlite',
    'content-prefs.sqlite-wal',
    'content-prefs.sqlite-shm',
    'SiteSecurityServiceState.txt',
    'SiteSecurityServiceState.bin',
    'AlternateServices.txt',
    'SecurityPreloadState.txt',
    'protections.sqlite',
    'bounce-tracking-protection.sqlite',
    'enumerate_devices.txt',
    'serviceworker.txt',
    'downloads.sqlite',
    'sessionstore.jsonlz4',
    'sessionstore-backups',
    'sessionCheckpoints.json',
    'thumbnails',
  ];

  for (const rel of filesAndDirsToWipe) {
    const p = path.join(profileDir, rel);
    if (fs.existsSync(p)) {
      try {
        fs.rmSync(p, { recursive: true, force: true });
      } catch {
        // ignore locked files
      }
    }
  }

  // Hapus seluruh origin website di storage/{default,permanent,temporary} KECUALI moz-extension+++* dan chrome
  for (const bucket of ['default', 'permanent', 'temporary']) {
    const bdir = path.join(profileDir, 'storage', bucket);
    if (!fs.existsSync(bdir)) continue;
    try {
      for (const entry of fs.readdirSync(bdir)) {
        if (entry.startsWith('moz-extension+++') || entry === 'chrome') continue;
        try {
          fs.rmSync(path.join(bdir, entry), { recursive: true, force: true });
        } catch {
          // ignore locked entry
        }
      }
    } catch {
      // ignore
    }
  }

  for (const lsFile of ['ls-archive.sqlite', 'ls-archive.sqlite-wal', 'ls-archive.sqlite-shm']) {
    const lp = path.join(profileDir, 'storage', lsFile);
    if (fs.existsSync(lp)) {
      try {
        fs.rmSync(lp, { force: true });
      } catch {
        // ignore
      }
    }
  }

  if (!isFirefoxProfileLocked(profileDir)) {
    removeStaleFirefoxSessionFiles(profileDir);
  }
}

/**
 * Versi async bertahap dari pembersihan jejak Roblox/Arkose/PX di profil worker dengan yield event loop
 * di antara langkah SQLite agar puluhan worker tidak memacetkan HTTP server lokal & proxy bridge.
 */
export async function cleanFirefoxWorkerRobloxTracesAsync(profileDir: string): Promise<void> {
  clearRobloxAuthCookiesInSqlite(profileDir);
  await new Promise<void>((r) => setImmediate(r));
  clearRobloxAndCaptchaStorage(profileDir);
  await new Promise<void>((r) => setImmediate(r));
  clearRobloxPlacesHistoryInSqlite(profileDir);
  await new Promise<void>((r) => setImmediate(r));
  if (!isFirefoxProfileLocked(profileDir)) {
    removeStaleFirefoxSessionFiles(profileDir);
  }
  await new Promise<void>((r) => setImmediate(r));
  await purgePoisonedRoblox301CacheAsync(profileDir);
}

export interface FirefoxProfileStats {
  exists: boolean;
  nonRobloxPlacesCount: number;
  robloxPlacesCount: number;
  nonRobloxCookiesCount: number;
  robloxCookiesCount: number;
  extensionCount: number;
}

export interface MasterFirefoxProfileStatus {
  exists: boolean;
  masterProfileDir: string;
  sourceProfileDir: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  nonRobloxPlacesCount: number;
  robloxPlacesCount: number;
  nonRobloxCookiesCount: number;
  robloxCookiesCount: number;
  extensionCount: number;
  lastSanitizedRemoved?: {
    cookies: number;
    storage: number;
    history: number;
  };
}

/**
 * Menginspeksi ringkasan statistik history non-Roblox vs Roblox, cookie, dan jumlah ekstensi
 * secara read-only pada profil Firefox (aman walau profil sumber sedang terbuka).
 */
export function inspectFirefoxProfileStats(profileDir: string): FirefoxProfileStats {
  if (!profileDir || !fs.existsSync(profileDir)) {
    return {
      exists: false,
      nonRobloxPlacesCount: 0,
      robloxPlacesCount: 0,
      nonRobloxCookiesCount: 0,
      robloxCookiesCount: 0,
      extensionCount: 0,
    };
  }

  const placeCounts = openSqliteCopyReadonly(
    path.join(profileDir, 'places.sqlite'),
    (pdb) => {
      const rows = pdb.prepare('SELECT url FROM moz_places').all() as Array<{ url: string | null }>;
      let rbx = 0;
      let nonRbx = 0;
      for (const r of rows) {
        if (!r.url) continue;
        if (matchesTrackingUrl(r.url)) rbx++;
        else nonRbx++;
      }
      return { rbx, nonRbx };
    },
    { rbx: 0, nonRbx: 0 }
  );

  const cookieCounts = openSqliteCopyReadonly(
    path.join(profileDir, 'cookies.sqlite'),
    (cdb) => {
      const rows = cdb.prepare('SELECT host, name FROM moz_cookies').all() as Array<{
        host: string | null;
        name: string | null;
      }>;
      let rbx = 0;
      let nonRbx = 0;
      for (const r of rows) {
        const host = r.host || '';
        const name = r.name || '';
        if (host === '127.0.0.1' || host === 'localhost') continue;
        if (matchesTrackingDomain(host) || /^_px/i.test(name)) rbx++;
        else nonRbx++;
      }
      return { rbx, nonRbx };
    },
    { rbx: 0, nonRbx: 0 }
  );

  let extensionCount = 0;
  const extDir = path.join(profileDir, 'extensions');
  if (fs.existsSync(extDir)) {
    try {
      extensionCount = fs.readdirSync(extDir).length;
    } catch {
      extensionCount = 0;
    }
  }

  return {
    exists: true,
    nonRobloxPlacesCount: placeCounts.nonRbx,
    robloxPlacesCount: placeCounts.rbx,
    nonRobloxCookiesCount: cookieCounts.nonRbx,
    robloxCookiesCount: cookieCounts.rbx,
    extensionCount,
  };
}

function stripNetworkProxyPrefsFromPrefsJs(profileDir: string): void {
  const prefsPath = path.join(profileDir, 'prefs.js');
  if (!fs.existsSync(prefsPath)) return;
  try {
    const lines = fs.readFileSync(prefsPath, 'utf8').split(/\r?\n/);
    const filtered = lines.filter((line) => !/user_pref\("network\.proxy\./.test(line));
    if (filtered.length !== lines.length) {
      fs.writeFileSync(prefsPath, filtered.join('\n'), 'utf8');
    }
  } catch {
    // ignore
  }
}

/**
 * Mensterilkan salinan Master Profile dari seluruh jejak Roblox / Arkose / PerimeterX
 * (cookie, storage, history, favicon, izin situs, formhistory, sessionstore, & proxy lama)
 * sambil mempertahankan history website lain, cookie situs lain, dan seluruh ekstensi.
 */
export function sanitizeFirefoxProfileForMaster(profileDir: string): {
  cookies: number;
  storage: number;
  history: number;
} {
  if (!fs.existsSync(profileDir) || isFirefoxProfileLocked(profileDir)) {
    return { cookies: 0, storage: 0, history: 0 };
  }

  const cookies = clearRobloxAuthCookiesInSqlite(profileDir);
  const storage = clearRobloxAndCaptchaStorage(profileDir);
  const history = clearRobloxPlacesHistoryInSqlite(profileDir);

  stripNetworkProxyPrefsFromPrefsJs(profileDir);
  removeStaleFirefoxSessionFiles(profileDir);

  try {
    fs.writeFileSync(
      path.join(profileDir, 'user.js'),
      `${buildFirefoxDisableWebAuthnPrefs().join('\n')}\n`,
      'utf8'
    );
  } catch {
    // ignore
  }

  return { cookies, storage, history };
}

/**
 * Membuat atau menyinkronkan ulang 1 Master Warm Profile khusus RAGE dari profil Firefox sumber,
 * lalu mensterilkan semua data Roblox/Arkose/PerimeterX agar siap di-clone & di-reset oleh semua worker.
 */
export function createOrSyncMasterFirefoxProfile(params: {
  sourceProfilePath?: string;
  profilesRootDir?: string;
  resetExisting?: boolean;
}): MasterFirefoxProfileStatus {
  const masterProfileDir = getMasterFirefoxProfileDir(params.profilesRootDir);
  const detected = detectFirefoxProfiles(params.sourceProfilePath);
  const sourceDir = detected.mainProfileDir;

  if (!sourceDir || !fs.existsSync(sourceDir)) {
    throw new Error(
      'Profil sumber Mozilla Firefox tidak ditemukan atau belum memiliki prefs.js.'
    );
  }
  if (path.resolve(sourceDir).toLowerCase() === path.resolve(masterProfileDir).toLowerCase()) {
    throw new Error('Profil sumber dan direktori Master Profile tidak boleh sama.');
  }
  if (!fs.existsSync(path.join(sourceDir, 'prefs.js'))) {
    throw new Error(
      `Profil sumber (${sourceDir}) kosong (tidak memiliki prefs.js). Pilih profil Firefox yang memiliki ekstensi & history.`
    );
  }
  if (isFirefoxProfileLocked(masterProfileDir)) {
    throw new Error('Direktori Master Profile sedang terkunci oleh proses Firefox aktif.');
  }

  let prevCreatedAt: string | null = null;
  const metaPath = path.join(masterProfileDir, MASTER_PROFILE_META_FILE);
  if (fs.existsSync(metaPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { createdAt?: string };
      prevCreatedAt = prev.createdAt || null;
    } catch {
      prevCreatedAt = null;
    }
  }

  if (params.resetExisting !== false && fs.existsSync(masterProfileDir)) {
    fs.rmSync(masterProfileDir, { recursive: true, force: true });
  }

  copyFirefoxProfileSnapshot({
    sourceDir,
    targetDir: masterProfileDir,
    skipExtensions: false,
    onlyMutableState: false,
    preserveExistingKeys: false,
  });

  const removed = sanitizeFirefoxProfileForMaster(masterProfileDir);
  injectCustomFirefoxExtensionsIntoProfile(masterProfileDir);
  purgePoisonedRoblox301Cache(masterProfileDir);
  const stats = inspectFirefoxProfileStats(masterProfileDir);
  const nowIso = new Date().toISOString();

  const status: MasterFirefoxProfileStatus = {
    exists: hasValidMasterFirefoxProfile(masterProfileDir),
    masterProfileDir,
    sourceProfileDir: sourceDir,
    createdAt: prevCreatedAt || nowIso,
    updatedAt: nowIso,
    nonRobloxPlacesCount: stats.nonRobloxPlacesCount,
    robloxPlacesCount: stats.robloxPlacesCount,
    nonRobloxCookiesCount: stats.nonRobloxCookiesCount,
    robloxCookiesCount: stats.robloxCookiesCount,
    extensionCount: stats.extensionCount,
    lastSanitizedRemoved: removed,
  };

  try {
    fs.writeFileSync(metaPath, JSON.stringify(status, null, 2), 'utf8');
  } catch {
    // ignore meta write error
  }

  return status;
}

/**
 * Mengembalikan status terkini dari 1 Master Warm Profile khusus RAGE (`data/master_firefox_profile`).
 */
export function getMasterFirefoxProfileStatus(
  profilesRootDir?: string
): MasterFirefoxProfileStatus {
  const masterProfileDir = getMasterFirefoxProfileDir(profilesRootDir);
  const exists = hasValidMasterFirefoxProfile(masterProfileDir);
  if (!exists) {
    return {
      exists: false,
      masterProfileDir,
      sourceProfileDir: null,
      createdAt: null,
      updatedAt: null,
      nonRobloxPlacesCount: 0,
      robloxPlacesCount: 0,
      nonRobloxCookiesCount: 0,
      robloxCookiesCount: 0,
      extensionCount: 0,
    };
  }

  let meta: Partial<MasterFirefoxProfileStatus> = {};
  const metaPath = path.join(masterProfileDir, MASTER_PROFILE_META_FILE);
  if (fs.existsSync(metaPath)) {
    try {
      meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Partial<MasterFirefoxProfileStatus>;
    } catch {
      meta = {};
    }
  }

  const stats = inspectFirefoxProfileStats(masterProfileDir);
  return {
    exists: true,
    masterProfileDir,
    sourceProfileDir: meta.sourceProfileDir ?? null,
    createdAt: meta.createdAt ?? null,
    updatedAt: meta.updatedAt ?? null,
    nonRobloxPlacesCount: stats.nonRobloxPlacesCount,
    robloxPlacesCount: stats.robloxPlacesCount,
    nonRobloxCookiesCount: stats.nonRobloxCookiesCount,
    robloxCookiesCount: stats.robloxCookiesCount,
    extensionCount: stats.extensionCount,
    lastSanitizedRemoved: meta.lastSanitizedRemoved,
  };
}

export interface MasterCamoufoxProfileStatus {
  exists: boolean;
  masterProfileDir: string;
  sourceProfileDir: string | null;
  locked: boolean;
  extensionCount: number;
  compatibleExtStorageCount: number;
  incompatibleSourceDetected: boolean;
  extensionStorageReady: boolean;
  bundledExtensionsReady: boolean;
  builtInAutofillReady: boolean;
  omoApiKeyConfigured: boolean;
  omoApiKeyHint?: string | null;
  updatedAt: string | null;
}

const BUNDLED_OMO_ID = 'omocaptcha@gmail.com';
const BUNDLED_VM_ID = '{aecec67f-0d10-4fa7-b7c7-609a2db280cf}';
const BUNDLED_OMO_ORIGINS = [
  '<all_urls>',
  '*://*.arkoselabs.com/*',
  '*://*.funcaptcha.com/*',
  '*://*.roblox.com/*',
  '*://*.google.com/*',
  '*://*.recaptcha.net/*',
  '*://*.hcaptcha.com/*',
  '*://*.captcha-delivery.com/*',
  '*://*.omocaptcha.com/*',
];

/**
 * Memastikan file `cookies.sqlite` dengan skema minimal Firefox v17 tersedia pada profil Camoufox
 * baru (sangat berguna di VPS baru yang sama sekali belum pernah memasang Mozilla Firefox standar)
 * agar cookie loopback `rage_worker_id` selalu dapat ditulis dan dikirim ke server lokal RAGE.
 */
function ensureMinimalCookiesSqliteExists(profileDir: string): void {
  const cookiesPath = path.join(profileDir, 'cookies.sqlite');
  if (fs.existsSync(cookiesPath)) return;
  try {
    const cdb = new DatabaseSync(cookiesPath);
    try {
      cdb.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA user_version = 17;
        CREATE TABLE IF NOT EXISTS moz_cookies (
          id INTEGER PRIMARY KEY,
          originAttributes TEXT NOT NULL DEFAULT '',
          name TEXT,
          value TEXT,
          host TEXT,
          path TEXT,
          expiry INTEGER,
          lastAccessed INTEGER,
          creationTime INTEGER,
          isSecure INTEGER,
          isHttpOnly INTEGER,
          inBrowserElement INTEGER DEFAULT 0,
          sameSite INTEGER DEFAULT 0,
          schemeMap INTEGER DEFAULT 0
        );
      `);
    } finally {
      cdb.close();
    }
  } catch {
    // ignore
  }
}

/**
 * Menyuntikkan 2 file ekstensi resmi bertanda tangan AMO (`omocaptcha@gmail.com.xpi` &
 * Violentmonkey `{aecec67f-0d10-4fa7-b7c7-609a2db280cf}.xpi`) dari `assets/camoufox_extensions/`
 * ke `<profileDir>/extensions/`, sekaligus memberikan izin host `<all_urls>` Manifest V3
 * untuk OMOcaptcha pada `extension-preferences.json` agar langsung aktif 0-klik.
 */
export interface CustomFirefoxExtensionEntry {
  fileName: string;
  id: string;
  name: string;
  version: string;
  path: string;
  hostPermissions: string[];
}

export interface CustomFirefoxExtensionsInfo {
  dir: string;
  extensions: CustomFirefoxExtensionEntry[];
}

const FIREFOX_CUSTOM_EXT_README = `========================================================
  data/firefox_extensions - Drop-in Ekstensi Firefox/Camoufox
========================================================
Taruh file ekstensi .xpi Firefox tambahan di folder ini.
Setiap kali worker Firefox Utama atau Camoufox dijalankan,
semua file .xpi di folder ini akan otomatis dipasang ke
profil worker dengan ID resmi dari manifest.json.

Catatan:
- Ekstensi resmi bertanda tangan AMO (addons.mozilla.org)
  otomatis aktif di Mozilla Firefox & Camoufox.
- Anda bisa menamai file bebas (mis. ublock.xpi); RAGE akan
  otomatis membaca ID gecko resmi di dalam manifest.json.
`;

export function getCustomFirefoxExtensionsDir(overrideDir?: string): string {
  const dir = overrideDir
    ? path.resolve(overrideDir)
    : path.resolve(process.cwd(), 'data', 'firefox_extensions');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const readmePath = path.join(dir, 'README.txt');
  if (!fs.existsSync(readmePath)) {
    try {
      fs.writeFileSync(readmePath, FIREFOX_CUSTOM_EXT_README, 'utf8');
    } catch {
      // ignore non-fatal README write error
    }
  }
  return dir;
}

/**
 * Membaca `manifest.json` dari dalam arsip ZIP `.xpi` tanpa dependensi eksternal
 * untuk mengekstrak ID resmi (`browser_specific_settings.gecko.id` / `applications.gecko.id`),
 * nama, versi, serta `host_permissions` Manifest V3.
 */
export function readXpiManifestMetadata(xpiPath: string): {
  id: string;
  name: string;
  version: string;
  hostPermissions: string[];
} {
  const fallbackId = path.basename(xpiPath, path.extname(xpiPath));
  const fallback = {
    id: fallbackId,
    name: fallbackId,
    version: 'custom',
    hostPermissions: [] as string[],
  };
  try {
    const buf = fs.readFileSync(xpiPath);
    if (buf.length < 22) return fallback;

    // Cari End of Central Directory (PK\x05\x06) dari belakang
    const minOff = Math.max(0, buf.length - 65557);
    let eocdOff = -1;
    for (let i = buf.length - 22; i >= minOff; i--) {
      if (buf.readUInt32LE(i) === 0x06054b50) {
        eocdOff = i;
        break;
      }
    }
    if (eocdOff === -1) return fallback;

    const totalEntries = buf.readUInt16LE(eocdOff + 10);
    const cdOffset = buf.readUInt32LE(eocdOff + 16);
    let pos = cdOffset;

    for (let idx = 0; idx < totalEntries && pos + 46 <= buf.length; idx++) {
      if (buf.readUInt32LE(pos) !== 0x02014b50) break;
      const method = buf.readUInt16LE(pos + 10);
      const compSize = buf.readUInt32LE(pos + 20);
      const nameLen = buf.readUInt16LE(pos + 28);
      const extraLen = buf.readUInt16LE(pos + 30);
      const commentLen = buf.readUInt16LE(pos + 32);
      const localOff = buf.readUInt32LE(pos + 42);
      const entryName = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
      pos += 46 + nameLen + extraLen + commentLen;

      if (entryName.replace(/^\/+/, '').toLowerCase() !== 'manifest.json') continue;
      if (localOff + 30 > buf.length || buf.readUInt32LE(localOff) !== 0x04034b50) break;

      const lhNameLen = buf.readUInt16LE(localOff + 26);
      const lhExtraLen = buf.readUInt16LE(localOff + 28);
      const dataStart = localOff + 30 + lhNameLen + lhExtraLen;
      const dataEnd = dataStart + compSize;
      if (dataEnd > buf.length) break;

      const raw = buf.subarray(dataStart, dataEnd);
      let jsonStr: string | null = null;
      if (method === 0) {
        jsonStr = raw.toString('utf8');
      } else if (method === 8) {
        jsonStr = zlib.inflateRawSync(raw).toString('utf8');
      }
      if (!jsonStr) break;

      const cleaned = jsonStr.replace(/^\uFEFF/, '');
      const mf = JSON.parse(cleaned) as {
        name?: string;
        version?: string;
        host_permissions?: unknown;
        browser_specific_settings?: { gecko?: { id?: string } };
        applications?: { gecko?: { id?: string } };
      };
      const geckoId =
        mf.browser_specific_settings?.gecko?.id?.trim() ||
        mf.applications?.gecko?.id?.trim() ||
        fallbackId;
      const rawName = typeof mf.name === 'string' && mf.name.trim() && !mf.name.startsWith('__MSG_')
        ? mf.name.trim()
        : geckoId;
      const hostPermissions = Array.isArray(mf.host_permissions)
        ? mf.host_permissions.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        : [];
      return {
        id: geckoId,
        name: rawName,
        version: typeof mf.version === 'string' && mf.version.trim() ? mf.version.trim() : 'custom',
        hostPermissions,
      };
    }
  } catch {
    // fallback to basename if archive cannot be parsed
  }
  return fallback;
}

export function listCustomFirefoxExtensions(customDir?: string): CustomFirefoxExtensionsInfo {
  const dir = getCustomFirefoxExtensionsDir(customDir);
  const extensions: CustomFirefoxExtensionEntry[] = [];
  try {
    for (const fileName of fs.readdirSync(dir).sort()) {
      if (!fileName.toLowerCase().endsWith('.xpi')) continue;
      const fullPath = path.join(dir, fileName);
      try {
        if (!fs.statSync(fullPath).isFile()) continue;
      } catch {
        continue;
      }
      const meta = readXpiManifestMetadata(fullPath);
      extensions.push({
        fileName,
        id: meta.id,
        name: meta.name,
        version: meta.version,
        path: fullPath,
        hostPermissions: meta.hostPermissions,
      });
    }
  } catch {
    // ignore unreadable directory
  }
  return { dir, extensions };
}

/**
 * Menyalin seluruh file `.xpi` drop-in dari `data/firefox_extensions/` ke `<profileDir>/extensions/<id>.xpi`
 * serta memberikan izin private browsing & host_permissions MV3 di `extension-preferences.json`.
 */
export function injectCustomFirefoxExtensionsIntoProfile(
  profileDir: string,
  customDir?: string
): number {
  const info = listCustomFirefoxExtensions(customDir);
  if (info.extensions.length === 0) return 0;

  const targetExtDir = path.join(profileDir, 'extensions');
  fs.mkdirSync(targetExtDir, { recursive: true, mode: 0o700 });

  let applied = 0;
  for (const ext of info.extensions) {
    const safeId = ext.id.replace(/[<>:"/\\|?*]/g, '_');
    const dstFile = path.join(targetExtDir, `${safeId}.xpi`);
    try {
      let needCopy = true;
      if (fs.existsSync(dstFile)) {
        const sSrc = fs.statSync(ext.path);
        const sDst = fs.statSync(dstFile);
        if (sSrc.size === sDst.size && Math.abs(sSrc.mtimeMs - sDst.mtimeMs) < 2000) {
          needCopy = false;
        }
      }
      if (needCopy) {
        fs.copyFileSync(ext.path, dstFile);
        const sSrc = fs.statSync(ext.path);
        fs.utimesSync(dstFile, sSrc.atime, sSrc.mtime);
      }
      applied++;
    } catch {
      // ignore locked file
    }
  }

  const extPrefPath = path.join(profileDir, 'extension-preferences.json');
  try {
    let prefsObj: Record<
      string,
      { permissions?: string[]; origins?: string[]; data_collection?: string[] }
    > = {};
    if (fs.existsSync(extPrefPath)) {
      try {
        prefsObj = JSON.parse(fs.readFileSync(extPrefPath, 'utf8'));
      } catch {
        prefsObj = {};
      }
    }
    let changed = false;
    for (const ext of info.extensions) {
      const existing = prefsObj[ext.id] ?? {};
      const perms = new Set(existing.permissions ?? []);
      const origins = new Set(existing.origins ?? []);
      const prevPermCount = perms.size;
      const prevOrigCount = origins.size;
      perms.add('internal:privateBrowsingAllowed');
      for (const hp of ext.hostPermissions) {
        origins.add(hp);
        if (hp === '<all_urls>') perms.add('<all_urls>');
      }
      if (perms.size !== prevPermCount || origins.size !== prevOrigCount || !prefsObj[ext.id]) {
        prefsObj[ext.id] = {
          permissions: [...perms],
          origins: [...origins],
          data_collection: existing.data_collection ?? [],
        };
        changed = true;
      }
    }
    if (changed) {
      fs.writeFileSync(extPrefPath, JSON.stringify(prefsObj), 'utf8');
    }
  } catch {
    // ignore non-fatal pref update
  }

  return applied;
}

export function injectBundledCamoufoxExtensionsIntoProfile(profileDir: string): number {
  const bundledDir = getBundledCamoufoxExtensionsDir();
  if (!fs.existsSync(bundledDir)) return 0;

  const targetExtDir = path.join(profileDir, 'extensions');
  fs.mkdirSync(targetExtDir, { recursive: true, mode: 0o700 });

  let injectedCount = 0;
  try {
    for (const file of fs.readdirSync(bundledDir)) {
      if (!file.toLowerCase().endsWith('.xpi')) continue;
      const srcFile = path.join(bundledDir, file);
      const dstFile = path.join(targetExtDir, file);
      if (!fs.existsSync(dstFile)) {
        try {
          fs.copyFileSync(srcFile, dstFile);
          injectedCount++;
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore
  }

  // Berikan izin host Manifest V3 (<all_urls>) otomatis untuk OMOcaptcha & private browsing untuk keduanya
  const extPrefPath = path.join(profileDir, 'extension-preferences.json');
  try {
    let prefsObj: Record<
      string,
      { permissions?: string[]; origins?: string[]; data_collection?: string[] }
    > = {};
    if (fs.existsSync(extPrefPath)) {
      try {
        prefsObj = JSON.parse(fs.readFileSync(extPrefPath, 'utf8'));
      } catch {
        prefsObj = {};
      }
    }
    const existingOmo = prefsObj[BUNDLED_OMO_ID] ?? {};
    const omoPerms = new Set(existingOmo.permissions ?? []);
    omoPerms.add('internal:privateBrowsingAllowed');
    omoPerms.add('<all_urls>');
    const omoOrigins = new Set(existingOmo.origins ?? []);
    for (const orig of BUNDLED_OMO_ORIGINS) omoOrigins.add(orig);
    prefsObj[BUNDLED_OMO_ID] = {
      permissions: [...omoPerms],
      origins: [...omoOrigins],
      data_collection: existingOmo.data_collection ?? [],
    };

    const existingVm = prefsObj[BUNDLED_VM_ID] ?? {};
    const vmPerms = new Set(existingVm.permissions ?? []);
    vmPerms.add('internal:privateBrowsingAllowed');
    prefsObj[BUNDLED_VM_ID] = {
      permissions: [...vmPerms],
      origins: existingVm.origins ?? [],
      data_collection: existingVm.data_collection ?? [],
    };
    fs.writeFileSync(extPrefPath, JSON.stringify(prefsObj), 'utf8');
  } catch {
    // ignore
  }

  ensureMinimalCookiesSqliteExists(profileDir);
  const customInjected = injectCustomFirefoxExtensionsIntoProfile(profileDir);
  return injectedCount + customInjected;
}

function hasBundledXpisReady(profileDir: string): boolean {
  const extDir = path.join(profileDir, 'extensions');
  if (
    fs.existsSync(path.join(extDir, `${BUNDLED_OMO_ID}.xpi`)) &&
    fs.existsSync(path.join(extDir, `${BUNDLED_VM_ID}.xpi`))
  ) {
    return true;
  }
  const bundledDir = getBundledCamoufoxExtensionsDir();
  return (
    fs.existsSync(path.join(bundledDir, `${BUNDLED_OMO_ID}.xpi`)) &&
    fs.existsSync(path.join(bundledDir, `${BUNDLED_VM_ID}.xpi`))
  );
}

/**
 * Memeriksa apakah profil Master Camoufox sudah memiliki API Key OMOcaptcha asli (bukan kosong /
 * bukan placeholder `YOUR_CLIEN_KEY`) di dalam IndexedDB native Camoufox (`user_version <= 416`).
 */
export function hasOmoApiKeyInCamoufoxProfile(profileDir: string): boolean {
  const sd = path.join(profileDir, 'storage', 'default');
  if (!fs.existsSync(sd)) return false;
  if (
    inspectProfileExtensionIdbCompatibility(profileDir, CAMOUFOX_MAX_IDB_USER_VERSION)
      .incompatibleCount > 0
  ) {
    return false;
  }
  try {
    for (const entry of fs.readdirSync(sd)) {
      if (!entry.startsWith('moz-extension+++')) continue;
      const idbDir = path.join(sd, entry, 'idb');
      if (!fs.existsSync(idbDir)) continue;
      for (const f of fs.readdirSync(idbDir)) {
        if (!f.endsWith('.sqlite')) continue;
        const found = openSqliteCopyReadonly(
          path.join(idbDir, f),
          (sdb) => {
            const rows = sdb
              .prepare('SELECT key, data FROM object_data')
              .all() as Array<{ key: Uint8Array; data: Uint8Array }>;
            for (const row of rows) {
              // Key "api_key" dalam encoding IDB Firefox (byte + 1) menjadi "bqj`lfz"
              const keyStr = Buffer.from(row.key).toString('latin1');
              if (keyStr.includes('bqj`lfz') || keyStr.includes('api_key')) {
                const rawVal = Buffer.from(row.data)
                  .toString('latin1')
                  .replace(/[^\x20-\x7e]/g, '');
                if (rawVal.length >= 8 && !rawVal.includes('YOUR_CLIEN_KEY')) {
                  return true;
                }
              }
            }
            return false;
          },
          false
        );
        if (found) return true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}

/**
 * Menghitung jumlah folder storage lokal ekstensi (`storage/default/moz-extension+++*^userContextId=4294967295`)
 * yang memiliki database IndexedDB kompatibel dengan Camoufox (`user_version <= 416`) dan berisi minimal 1 baris data.
 */
function countReadyCamoufoxExtensionStorages(profileDir: string): number {
  const sd = path.join(profileDir, 'storage', 'default');
  if (!fs.existsSync(sd)) return 0;
  let ready = 0;
  try {
    for (const entry of fs.readdirSync(sd)) {
      if (!entry.startsWith('moz-extension+++')) continue;
      const idbDir = path.join(sd, entry, 'idb');
      if (!fs.existsSync(idbDir)) continue;
      for (const f of fs.readdirSync(idbDir)) {
        if (!f.endsWith('.sqlite')) continue;
        const fp = path.join(idbDir, f);
        const compat = inspectProfileExtensionIdbCompatibility(
          profileDir,
          CAMOUFOX_MAX_IDB_USER_VERSION
        );
        if (compat.incompatibleCount > 0) continue;
        const count = openSqliteCopyReadonly(
          fp,
          (sdb) => {
            const row = sdb.prepare('SELECT COUNT(*) AS c FROM object_data').get() as
              | { c?: number }
              | undefined;
            return Number(row?.c ?? 0);
          },
          0
        );
        if (count > 0) {
          ready++;
          break;
        }
      }
    }
  } catch {
    // ignore
  }
  return ready;
}

/**
 * Membuat atau menyinkronkan Master Warm Profile KHUSUS Camoufox (`data/master_camoufox_profile`).
 * - Mewarisi `.xpi` ekstensi (Violentmonkey, OMOcaptcha, dll.), history non-Roblox (`places.sqlite`),
 *   dan cookie non-Roblox (`cookies.sqlite`) dari Firefox Utama / Master Firefox Profile.
 * - Secara otomatis MENOLAK menyalin IndexedDB ekstensi versi lebih baru dari Camoufox (mis. Firefox 161
 *   `user_version=432` -> Camoufox 158 max `416`) agar Violentmonkey & OMOcaptcha tidak crash.
 * - Jika `master_camoufox_profile` sudah memiliki storage ekstensi native Camoufox (`user_version <= 416`),
 *   storage tersebut SELALU DIPERTAHANKAN agar Userscript & API key OMOcaptcha tidak terhapus!
 */
export function createOrSyncMasterCamoufoxProfile(params: {
  sourceProfilePath?: string;
  profilesRootDir?: string;
} = {}): MasterCamoufoxProfileStatus {
  const masterCamDir = getMasterCamoufoxProfileDir(params.profilesRootDir);
  if (isFirefoxProfileLocked(masterCamDir)) {
    throw new Error(
      'Master Camoufox Profile sedang terbuka (jendela Setup Ekstensi masih aktif). Tutup jendela Camoufox Setup dulu lalu coba lagi.'
    );
  }

  const ffMasterDir = getMasterFirefoxProfileDir(params.profilesRootDir);
  const detected = detectFirefoxProfiles(params.sourceProfilePath);
  const sourceDir =
    (params.sourceProfilePath && fs.existsSync(path.join(params.sourceProfilePath, 'prefs.js'))
      ? params.sourceProfilePath
      : null) ||
    (hasValidMasterFirefoxProfile(ffMasterDir) ? ffMasterDir : null) ||
    (detected.mainProfileDir && fs.existsSync(path.join(detected.mainProfileDir, 'prefs.js'))
      ? detected.mainProfileDir
      : null);

  let incompatibleSourceDetected = false;
  if (sourceDir && path.resolve(sourceDir).toLowerCase() !== path.resolve(masterCamDir).toLowerCase()) {
    const srcCompat = inspectProfileExtensionIdbCompatibility(
      sourceDir,
      CAMOUFOX_MAX_IDB_USER_VERSION
    );
    incompatibleSourceDetected = srcCompat.incompatibleCount > 0;

    // Cek apakah Master Camoufox sudah memiliki storage ekstensi native Camoufox (user_version <= 416)
    const hadNativeExtStorage =
      fs.existsSync(masterCamDir) && countReadyCamoufoxExtensionStorages(masterCamDir) > 0;

    copyFirefoxProfileSnapshot({
      sourceDir,
      targetDir: masterCamDir,
      skipExtensions: false,
      onlyMutableState: false,
      preserveExistingKeys: hadNativeExtStorage,
      maxExtIdbUserVersion: CAMOUFOX_MAX_IDB_USER_VERSION,
      preserveCompatibleExtStorage: true,
    });
  } else if (!fs.existsSync(masterCamDir)) {
    fs.mkdirSync(masterCamDir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(masterCamDir, 'prefs.js'), '', 'utf8');
  }

  stripIncompatibleCamoufoxExtensionStorage(masterCamDir, CAMOUFOX_MAX_IDB_USER_VERSION);
  injectBundledCamoufoxExtensionsIntoProfile(masterCamDir);
  sanitizeFirefoxProfileForMaster(masterCamDir);
  wipeAllBrowserHistoryAndSiteDataKeepExtensions(masterCamDir);
  purgePoisonedRoblox301Cache(masterCamDir);

  for (const stale of [
    'compatibility.ini',
    'addonStartup.json.lz4',
    'startupCache',
    'shader-cache',
    'thumbnails',
    'crashes',
    'minidumps',
  ]) {
    const p = path.join(masterCamDir, stale);
    if (fs.existsSync(p)) {
      try {
        fs.rmSync(p, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }

  // Pastikan user.js di Master Camoufox bebas proxy (network.proxy.type = 0) & izinkan semua ekstensi
  try {
    const setupPrefs = [
      'user_pref("network.proxy.type", 0);',
      'user_pref("extensions.autoDisableScopes", 0);',
      'user_pref("extensions.enabledScopes", 15);',
      ...buildFirefoxDisableWebAuthnPrefs(),
    ];
    fs.writeFileSync(path.join(masterCamDir, 'user.js'), `${setupPrefs.join('\n')}\n`, 'utf8');
  } catch {
    // ignore
  }

  const nowIso = new Date().toISOString();
  const status = getMasterCamoufoxProfileStatus(
    params.profilesRootDir,
    sourceDir,
    incompatibleSourceDetected
  );
  const savedMeta = {
    ...status,
    sourceProfileDir: sourceDir,
    incompatibleSourceDetected,
    updatedAt: nowIso,
  };
  try {
    fs.writeFileSync(
      path.join(masterCamDir, MASTER_PROFILE_META_FILE),
      JSON.stringify(savedMeta, null, 2),
      'utf8'
    );
  } catch {
    // ignore
  }
  return savedMeta;
}

/**
 * Mengembalikan status terkini Master Profile khusus Camoufox (`data/master_camoufox_profile`).
 */
export function getMasterCamoufoxProfileStatus(
  profilesRootDir?: string,
  overrideSourceDir?: string | null,
  overrideIncompatible?: boolean
): MasterCamoufoxProfileStatus {
  const masterProfileDir = getMasterCamoufoxProfileDir(profilesRootDir);
  const exists = hasValidMasterFirefoxProfile(masterProfileDir);
  const locked = exists && isFirefoxProfileLocked(masterProfileDir);

  let incompatibleSourceDetected = Boolean(overrideIncompatible);
  let metaSource: string | null = overrideSourceDir ?? null;
  let updatedAt: string | null = null;

  if (exists) {
    const metaPath = path.join(masterProfileDir, MASTER_PROFILE_META_FILE);
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Partial<MasterCamoufoxProfileStatus>;
        if (metaSource === null) metaSource = meta.sourceProfileDir ?? null;
        if (!overrideIncompatible && typeof meta.incompatibleSourceDetected === 'boolean') {
          incompatibleSourceDetected = meta.incompatibleSourceDetected;
        }
        updatedAt = meta.updatedAt ?? null;
      } catch {
        // ignore
      }
    }
  }

  if (!incompatibleSourceDetected) {
    const ffMasterDir = getMasterFirefoxProfileDir(profilesRootDir);
    const checkDir = hasValidMasterFirefoxProfile(ffMasterDir)
      ? ffMasterDir
      : detectFirefoxProfiles().mainProfileDir;
    if (checkDir) {
      const srcCompat = inspectProfileExtensionIdbCompatibility(
        checkDir,
        CAMOUFOX_MAX_IDB_USER_VERSION
      );
      if (srcCompat.incompatibleCount > 0) {
        incompatibleSourceDetected = true;
      }
    }
  }

  if (!exists) {
    return {
      exists: false,
      masterProfileDir,
      sourceProfileDir: metaSource,
      locked: false,
      extensionCount: 0,
      compatibleExtStorageCount: 0,
      incompatibleSourceDetected,
      extensionStorageReady: false,
      bundledExtensionsReady: hasBundledXpisReady(masterProfileDir),
      builtInAutofillReady: true,
      omoApiKeyConfigured: false,
      updatedAt: null,
    };
  }

  const stats = inspectFirefoxProfileStats(masterProfileDir);
  const compatibleExtStorageCount = countReadyCamoufoxExtensionStorages(masterProfileDir);
  const compatSelf = inspectProfileExtensionIdbCompatibility(
    masterProfileDir,
    CAMOUFOX_MAX_IDB_USER_VERSION
  );
  const omoInIdb = hasOmoApiKeyInCamoufoxProfile(masterProfileDir);
  const extensionStorageReady =
    compatSelf.incompatibleCount === 0 &&
    (stats.extensionCount === 0 || compatibleExtStorageCount > 0 || omoInIdb);

  return {
    exists: true,
    masterProfileDir,
    sourceProfileDir: metaSource,
    locked,
    extensionCount: stats.extensionCount,
    compatibleExtStorageCount,
    incompatibleSourceDetected,
    extensionStorageReady,
    bundledExtensionsReady: hasBundledXpisReady(masterProfileDir),
    builtInAutofillReady: true,
    omoApiKeyConfigured: omoInIdb,
    updatedAt,
  };
}
