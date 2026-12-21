import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  detectChromiumFamilyExecutable,
  detectInstalledChromeExecutable,
  detectInstalledEdgeExecutableInfo,
  getChromeProxyBypassList,
  sanitizeChromeWorkerProfileBeforeLaunch,
} from './chromeFingerprintService.js';
import {
  normalizeStaticMediaPolicy,
  VERIFICATION_EXCLUDED_DOMAINS,
  type ProxyStaticBypassMode,
} from './localProxyBridge.js';
import {
  resolveRobloxSignupUrl,
  type RobloxSignupUrlMode,
} from './registrationService.js';
import { applyWin32WindowRect, win32HelperDaemon, type WindowRect } from './windowTiling.js';

export type ChromeManualAutofillMode = 'RAGE_ADAPTED' | 'MAIN_CHROME_RAW' | 'RAGE_ADAPTED_CLOSE';
export type ChromiumManualEngine = 'CHROME' | 'EDGE';

export interface OpenedChromeManualHandle {
  pid: number | null;
  exited: boolean;
  processName: 'chrome.exe' | 'msedge.exe' | 'chromium.exe';
  executableLabel: string;
  loadedExtensionIds: string[];
}

export interface ChromeMainProfileCloneResult {
  cloned: boolean;
  preservedExistingHistory: boolean;
  copiedFiles: number;
  skippedLockedFiles: string[];
}

const CHROME_CLONE_SKIP_ROOT_ENTRIES = new Set([
  'SingletonLock',
  'SingletonSocket',
  'SingletonCookie',
  'lockfile',
  'DevToolsActivePort',
  'LOCK',
  'LOG',
  'LOG.old',
  'Current Session',
  'Current Tabs',
  'Last Session',
  'Last Tabs',
  'Sessions',
  'Sessions_Encrypted',
  'Crashpad',
  'BrowserMetrics',
  'ShaderCache',
  'GrShaderCache',
  'GraphiteDawnCache',
  'DawnWebGPUCache',
  'DawnGraphiteCache',
  'GPUCache',
  'Code Cache',
  'Cache',
  'OptimizationGuidePredictionModels',
  'Component CRX Cache',
  'Safe Browsing',
  'Service Worker',
  'WebStorage',
  'blob_storage',
  'QuotaManager',
  'QuotaManager-journal',
  'InterestGroups',
  'InterestGroups-journal',
  'PrivateAggregation',
  'PrivateAggregation-journal',
  'BrowsingTopicsSiteData',
  'BrowsingTopicsSiteData-journal',
  'BrowsingTopicsState',
  'Reporting and NEL',
  'Reporting and NEL-journal',
]);

const CHROME_HISTORY_PROTECTED_FILES = new Set([
  'History',
  'History-journal',
  'Visited Links',
  'Top Sites',
  'Top Sites-journal',
  'Shortcuts',
  'Shortcuts-journal',
  'Favicons',
  'Favicons-journal',
  'Bookmarks',
  'Bookmarks.bak',
]);

const CHROME_EXTENSION_SYNC_FOLDERS = [
  'Extensions',
  'Local Extension Settings',
  'Sync Extension Settings',
  'Extension State',
  'Extension Rules',
  'Managed Extension Settings',
];

function safeCopyDirRecursive(
  srcDir: string,
  dstDir: string,
  stats: { copiedFiles: number; skippedLockedFiles: string[] },
  options?: { skipNames?: Set<string>; maxDepth?: number; depth?: number }
): void {
  const depth = options?.depth ?? 0;
  const maxDepth = options?.maxDepth ?? 10;
  if (depth > maxDepth) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(srcDir, { withFileTypes: true });
  } catch {
    stats.skippedLockedFiles.push(path.basename(srcDir));
    return;
  }
  fs.mkdirSync(dstDir, { recursive: true, mode: 0o700 });
  for (const entry of entries) {
    if (entry.name === 'LOCK' || entry.name === 'LOG' || entry.name === 'LOG.old') continue;
    if (depth === 0 && options?.skipNames?.has(entry.name)) continue;
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    try {
      if (entry.isDirectory()) {
        safeCopyDirRecursive(srcPath, dstPath, stats, {
          maxDepth,
          depth: depth + 1,
        });
      } else if (entry.isFile()) {
        fs.copyFileSync(srcPath, dstPath);
        stats.copiedFiles++;
      }
    } catch {
      stats.skippedLockedFiles.push(entry.name);
    }
  }
}

const CHROME_WORKER_RESET_ENTRIES = [
  'History',
  'History-journal',
  'Visited Links',
  'Top Sites',
  'Top Sites-journal',
  'Shortcuts',
  'Shortcuts-journal',
  'Favicons',
  'Favicons-journal',
  'Web Data',
  'Web Data-journal',
  'Network',
  'Local Storage',
  'Session Storage',
  'DIPS',
  'DIPS-wal',
  'DIPS-shm',
  'SharedStorage',
  'SharedStorage-wal',
  'Trust Tokens',
  'Trust Tokens-journal',
  'Site Characteristics Database',
  'Affiliation Database',
  'Affiliation Database-journal',
  'Network Action Predictor',
  'Network Action Predictor-journal',
  'HeavyAdIntervention',
  'Service Worker',
  'WebStorage',
  'blob_storage',
  'File System',
  'databases',
  'QuotaManager',
  'QuotaManager-journal',
  'InterestGroups',
  'InterestGroups-journal',
  'PrivateAggregation',
  'PrivateAggregation-journal',
  'BrowsingTopicsSiteData',
  'BrowsingTopicsSiteData-journal',
  'BrowsingTopicsState',
  'Reporting and NEL',
  'Reporting and NEL-journal',
  'Sessions',
  'Sessions_Encrypted',
  'Current Session',
  'Current Tabs',
  'Last Session',
  'Last Tabs',
];

export interface ChromeMainTemplateProfileInfo {
  exists: boolean;
  templateDir: string;
  developerMode: boolean;
  isV10: boolean;
  extensionCount: number;
  unpackedCount: number;
}

export function getChromeMainTemplateDir(
  profilesRootDir: string,
  browserEngine: ChromiumManualEngine = 'CHROME'
): string {
  return path.join(
    profilesRootDir,
    browserEngine === 'EDGE' ? 'edge_main_template' : 'chrome_main_template'
  );
}

export function inspectChromeProfileDeveloperMode(profileUserDataDir: string): {
  exists: boolean;
  developerMode: boolean;
  isV10: boolean;
  isV20: boolean;
  extensionCount: number;
  unpackedCount: number;
} {
  const spPath = path.join(profileUserDataDir, 'Default', 'Secure Preferences');
  if (!fs.existsSync(spPath)) {
    return {
      exists: false,
      developerMode: false,
      isV10: false,
      isV20: false,
      extensionCount: 0,
      unpackedCount: 0,
    };
  }
  try {
    const sp = JSON.parse(fs.readFileSync(spPath, 'utf8')) as {
      extensions?: {
        ui?: { developer_mode?: boolean };
        settings?: Record<string, { location?: number; state?: number; path?: string }>;
      };
      protection?: {
        macs?: {
          extensions?: {
            ui?: { developer_mode_encrypted_hash?: string };
          };
        };
      };
    };
    const devMode = sp?.extensions?.ui?.developer_mode === true;
    const encHash = sp?.protection?.macs?.extensions?.ui?.developer_mode_encrypted_hash || '';
    const isV20 = typeof encHash === 'string' && encHash.startsWith('djIw');
    const isV10 = !isV20 && (encHash === '' || encHash.startsWith('djEw'));
    const settings = sp?.extensions?.settings || {};
    let extensionCount = 0;
    let unpackedCount = 0;
    for (const ext of Object.values(settings)) {
      if (!ext || typeof ext !== 'object') continue;
      if (ext.location === 5 || ext.location === 10) continue; // internal/component extensions
      extensionCount++;
      if (ext.location === 4) unpackedCount++;
    }
    return {
      exists: true,
      developerMode: devMode,
      isV10,
      isV20,
      extensionCount,
      unpackedCount,
    };
  } catch {
    return {
      exists: true,
      developerMode: false,
      isV10: false,
      isV20: false,
      extensionCount: 0,
      unpackedCount: 0,
    };
  }
}

export function getChromeMainTemplateProfileInfo(
  profilesRootDir: string,
  browserEngine: ChromiumManualEngine = 'CHROME'
): ChromeMainTemplateProfileInfo {
  const templateDir = getChromeMainTemplateDir(profilesRootDir, browserEngine);
  const insp = inspectChromeProfileDeveloperMode(templateDir);
  return {
    exists: insp.exists,
    templateDir,
    developerMode: insp.developerMode,
    isV10: insp.isV10,
    extensionCount: insp.extensionCount,
    unpackedCount: insp.unpackedCount,
  };
}

function wipeChromeWorkerBrowsingHistoryKeepCache(workerProfileDir: string): void {
  const targetDefault = path.join(workerProfileDir, 'Default');
  if (!fs.existsSync(targetDefault)) return;
  for (const name of CHROME_WORKER_RESET_ENTRIES) {
    const p = path.join(targetDefault, name);
    if (fs.existsSync(p)) {
      try {
        fs.rmSync(p, { recursive: true, force: true });
      } catch {
        // ignore locked
      }
    }
  }
  const idbDir = path.join(targetDefault, 'IndexedDB');
  if (fs.existsSync(idbDir)) {
    try {
      for (const entry of fs.readdirSync(idbDir)) {
        if (entry.startsWith('chrome-extension_')) continue;
        try {
          fs.rmSync(path.join(idbDir, entry), { recursive: true, force: true });
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }
  const storageDir = path.join(targetDefault, 'Storage');
  if (fs.existsSync(storageDir)) {
    try {
      for (const entry of fs.readdirSync(storageDir)) {
        if (entry === 'ext') continue; // pertahankan partition storage milik ekstensi
        try {
          fs.rmSync(path.join(storageDir, entry), { recursive: true, force: true });
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }
}

/**
 * Meng-clone/split profil Google Chrome Utama pengguna (`User Data/Default` + `Local State`)
 * ke folder profil worker (`chrome_main_sync_worker_N`), termasuk History, Bookmarks, Favicons,
 * Visited Links, Top Sites, Web Data, Network/Cookies, Local Storage, IndexedDB, & semua ekstensi.
 *
 * ATURAN PEMBERSIHAN WORKER (Fresh Clone per Sesi):
 * - Setiap kali worker dibuka ulang / disinkronkan (`resetWorkerHistory = true`, default),
 *   History & jejak browsing yang menumpuk di worker dihapus bersih lalu di-clone ulang segar
 *   dari Chrome Utama, sambil tetap mempertahankan `Default/Cache` & `Code Cache` (128 MB)
 *   agar kuota proxy tetap hemat!
 */
export function cloneChromeMainProfileToWorker(params: {
  sourceUserDataDir: string;
  sourceProfileDir: string;
  workerProfileDir: string;
  syncExtensionsOnlyIfAlreadyCloned?: boolean;
  resetWorkerHistory?: boolean;
}): ChromeMainProfileCloneResult {
  const { sourceUserDataDir, sourceProfileDir, workerProfileDir } = params;
  const stats = { copiedFiles: 0, skippedLockedFiles: [] as string[] };
  if (!fs.existsSync(sourceProfileDir)) {
    return {
      cloned: false,
      preservedExistingHistory: false,
      copiedFiles: 0,
      skippedLockedFiles: [],
    };
  }

  const targetDefault = path.join(workerProfileDir, 'Default');
  fs.mkdirSync(targetDefault, { recursive: true, mode: 0o700 });

  const cloneStampPath = path.join(workerProfileDir, '.rage-chrome-full-clone-v1.json');
  const resetWorkerHistory = params.resetWorkerHistory ?? true;

  if (resetWorkerHistory) {
    wipeChromeWorkerBrowsingHistoryKeepCache(workerProfileDir);
  }

  const alreadyFullCloned = fs.existsSync(cloneStampPath);
  const dstHistoryPath = path.join(targetDefault, 'History');
  const hasExistingWorkerHistory =
    !resetWorkerHistory &&
    alreadyFullCloned &&
    fs.existsSync(dstHistoryPath) &&
    fs.statSync(dstHistoryPath).size > 0;

  if (!resetWorkerHistory && alreadyFullCloned && (params.syncExtensionsOnlyIfAlreadyCloned ?? false)) {
    const localStateSrc = path.join(sourceUserDataDir, 'Local State');
    if (fs.existsSync(localStateSrc)) {
      try {
        fs.copyFileSync(localStateSrc, path.join(workerProfileDir, 'Local State'));
        stats.copiedFiles++;
      } catch {
        stats.skippedLockedFiles.push('Local State');
      }
    }
    for (const prefFile of ['Preferences', 'Secure Preferences']) {
      const prefSrc = path.join(sourceProfileDir, prefFile);
      if (fs.existsSync(prefSrc)) {
        try {
          fs.copyFileSync(prefSrc, path.join(targetDefault, prefFile));
          stats.copiedFiles++;
        } catch {
          stats.skippedLockedFiles.push(prefFile);
        }
      }
    }
    for (const folder of CHROME_EXTENSION_SYNC_FOLDERS) {
      const srcDir = path.join(sourceProfileDir, folder);
      if (fs.existsSync(srcDir)) {
        safeCopyDirRecursive(srcDir, path.join(targetDefault, folder), stats);
      }
    }
    const srcIdb = path.join(sourceProfileDir, 'IndexedDB');
    if (fs.existsSync(srcIdb)) {
      const dstIdb = path.join(targetDefault, 'IndexedDB');
      fs.mkdirSync(dstIdb, { recursive: true, mode: 0o700 });
      try {
        for (const entry of fs.readdirSync(srcIdb)) {
          if (!entry.startsWith('chrome-extension_')) continue;
          safeCopyDirRecursive(path.join(srcIdb, entry), path.join(dstIdb, entry), stats);
        }
      } catch {
        // ignore
      }
    }
    return {
      cloned: false,
      preservedExistingHistory: true,
      copiedFiles: stats.copiedFiles,
      skippedLockedFiles: stats.skippedLockedFiles,
    };
  }

  // Lindungi worker yang sudah punya Secure Preferences v10 (developer_mode: true) agar TIDAK pernah
  // ditimpa oleh Secure Preferences v20 (App-Bound Encryption) dari Chrome Utama yang memicu reset DevMode!
  const srcInsp = inspectChromeProfileDeveloperMode(sourceUserDataDir);
  const dstInsp = inspectChromeProfileDeveloperMode(workerProfileDir);
  const preserveWorkerV10Prefs = srcInsp.isV20 && dstInsp.developerMode && dstInsp.isV10;

  // Salin Local State (kunci DPAPI/enkripsi agar Cookies/Extension Settings tetap terbaca)
  const localStateSrc = path.join(sourceUserDataDir, 'Local State');
  if (!preserveWorkerV10Prefs && fs.existsSync(localStateSrc)) {
    try {
      fs.copyFileSync(localStateSrc, path.join(workerProfileDir, 'Local State'));
      stats.copiedFiles++;
    } catch {
      stats.skippedLockedFiles.push('Local State');
    }
  }

  // Full clone seluruh isi Default/ sumber (kecuali file lock/crash/GPUCache/Cache)
  let rootEntries: fs.Dirent[] = [];
  try {
    rootEntries = fs.readdirSync(sourceProfileDir, { withFileTypes: true });
  } catch {
    return {
      cloned: false,
      preservedExistingHistory: hasExistingWorkerHistory,
      copiedFiles: stats.copiedFiles,
      skippedLockedFiles: stats.skippedLockedFiles,
    };
  }

  for (const entry of rootEntries) {
    if (CHROME_CLONE_SKIP_ROOT_ENTRIES.has(entry.name)) continue;
    if (hasExistingWorkerHistory && CHROME_HISTORY_PROTECTED_FILES.has(entry.name)) continue;
    if (preserveWorkerV10Prefs && (entry.name === 'Preferences' || entry.name === 'Secure Preferences')) {
      continue;
    }
    const srcPath = path.join(sourceProfileDir, entry.name);
    const dstPath = path.join(targetDefault, entry.name);
    try {
      if (entry.isDirectory()) {
        safeCopyDirRecursive(srcPath, dstPath, stats);
      } else if (entry.isFile()) {
        fs.copyFileSync(srcPath, dstPath);
        stats.copiedFiles++;
      }
    } catch {
      stats.skippedLockedFiles.push(entry.name);
    }
  }

  try {
    fs.writeFileSync(
      cloneStampPath,
      JSON.stringify(
        {
          version: 1,
          sourceProfileDir,
          clonedAt: new Date().toISOString(),
          copiedFiles: stats.copiedFiles,
          skippedLockedFiles: stats.skippedLockedFiles.slice(0, 30),
        },
        null,
        2
      ),
      'utf8'
    );
  } catch {
    // ignore stamp write error
  }

  return {
    cloned: true,
    preservedExistingHistory: hasExistingWorkerHistory,
    copiedFiles: stats.copiedFiles,
    skippedLockedFiles: stats.skippedLockedFiles,
  };
}

const chromeMainBootReadyTokens = new Map<string, { ready: boolean; createdAt: number }>();

function pruneExpiredChromeMainBootTokens(): void {
  const cutoff = Date.now() - 2 * 60_000;
  for (const [token, entry] of chromeMainBootReadyTokens.entries()) {
    if (entry.createdAt < cutoff) {
      chromeMainBootReadyTokens.delete(token);
    }
  }
}

export function registerChromeMainBootToken(): string {
  pruneExpiredChromeMainBootTokens();
  const token = crypto.randomBytes(12).toString('hex');
  chromeMainBootReadyTokens.set(token, { ready: false, createdAt: Date.now() });
  return token;
}

export function markChromeMainBootTokenReady(token: string | null | undefined): void {
  if (!token) return;
  const existing = chromeMainBootReadyTokens.get(token);
  if (existing) {
    existing.ready = true;
  } else {
    chromeMainBootReadyTokens.set(token, { ready: true, createdAt: Date.now() });
  }
}

export function isChromeMainBootTokenReady(token: string | null | undefined): boolean {
  if (!token) return true;
  const entry = chromeMainBootReadyTokens.get(token);
  return entry ? entry.ready : true;
}

async function waitForChromeMainDevToolsWsUrl(
  profileDir: string,
  timeoutMs = 10_000
): Promise<string | null> {
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(portFile)) {
      try {
        const raw = fs.readFileSync(portFile, 'utf8').trim();
        const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const port = Number(lines[0]);
        const wsPath = lines[1];
        if (Number.isInteger(port) && port > 0 && port <= 65535 && wsPath && wsPath.startsWith('/')) {
          return `ws://127.0.0.1:${port}${wsPath}`;
        }
      } catch {
        // retry while Chrome finishes writing DevToolsActivePort
      }
    }
    await new Promise((r) => setTimeout(r, 75));
  }
  return null;
}

/**
 * Memuat ekstensi unpacked secara otomatis di Google Chrome 137–158+ (yang telah menghapus flag
 * CLI `--load-extension`) langsung melalui WebSocket browser endpoint (`Extensions.loadUnpacked`)
 * TANPA Playwright dan TANPA attach CDP session ke tab/halaman Roblox.
 */
export async function loadUnpackedExtensionsViaDevToolsPort(
  profileDir: string,
  extensionPaths: string[],
  timeoutMs = 10_000,
  tileRect?: WindowRect | null
): Promise<string[]> {
  const validPaths = Array.from(
    new Set(
      extensionPaths
        .map((p) => path.resolve(p))
        .filter((p) => fs.existsSync(path.join(p, 'manifest.json')))
    )
  );
  if (validPaths.length === 0 && !tileRect) return [];
  if (typeof WebSocket !== 'function') return [];

  const wsUrl = await waitForChromeMainDevToolsWsUrl(profileDir, timeoutMs);
  if (!wsUrl) return [];

  const loadedIds: string[] = [];
  const ws = new WebSocket(wsUrl);
  try {
    await new Promise<void>((resolve, reject) => {
      const openTimer = setTimeout(() => reject(new Error('WS open timeout')), 5000);
      ws.addEventListener(
        'open',
        () => {
          clearTimeout(openTimer);
          resolve();
        },
        { once: true }
      );
      ws.addEventListener(
        'error',
        () => {
          clearTimeout(openTimer);
          reject(new Error('WS open failed'));
        },
        { once: true }
      );
    });

    let nextId = 1;
    const sendCommand = (method: string, params: Record<string, unknown>): Promise<any> =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        const timer = setTimeout(() => {
          ws.removeEventListener('message', onMsg);
          reject(new Error(`Timeout ${method}`));
        }, 5000);
        const onMsg = (ev: MessageEvent) => {
          try {
            const msg = JSON.parse(String(ev.data)) as { id?: number; result?: any; error?: any };
            if (msg.id === id) {
              clearTimeout(timer);
              ws.removeEventListener('message', onMsg);
              resolve(msg);
            }
          } catch {
            // ignore non-matching frames
          }
        };
        ws.addEventListener('message', onMsg);
        ws.send(JSON.stringify({ id, method, params }));
      });

    for (const extDir of validPaths) {
      try {
        const resp = await sendCommand('Extensions.loadUnpacked', { path: extDir });
        const extId = resp?.result?.id;
        if (typeof extId === 'string' && extId.length > 0) {
          loadedIds.push(extId);
        }
      } catch {
        // lanjut ke ekstensi berikutnya bila 1 ekstensi gagal
      }
    }

    // Pastikan jendela Chrome selalu terlihat (windowState: 'normal') & berada di koordinat tileRect,
    // sekaligus tutup tab duplikat lama bila Chrome masih sempat me-restore > 1 tab.
    try {
      const targetsResp = await sendCommand('Target.getTargets', {});
      const pageTargets = (targetsResp?.result?.targetInfos || []).filter(
        (t: { type?: string; targetId?: string }) => t?.type === 'page' && t?.targetId
      ) as Array<{ targetId: string; url?: string }>;
      const primaryTarget =
        pageTargets.find((t) => (t.url || '').includes('chrome-main-boot')) ||
        pageTargets[pageTargets.length - 1];
      if (pageTargets.length > 1 && primaryTarget) {
        for (const extra of pageTargets) {
          if (extra.targetId !== primaryTarget.targetId) {
            await sendCommand('Target.closeTarget', { targetId: extra.targetId }).catch(() => {});
          }
        }
      }
      if (primaryTarget?.targetId) {
        const winResp = await sendCommand('Browser.getWindowForTarget', {
          targetId: primaryTarget.targetId,
        });
        const windowId = winResp?.result?.windowId;
        if (typeof windowId === 'number') {
          const bounds: Record<string, unknown> = { windowState: 'normal' };
          if (tileRect) {
            bounds.left = Math.max(0, Math.round(tileRect.x));
            bounds.top = Math.max(0, Math.round(tileRect.y));
            bounds.width = Math.max(420, Math.round(tileRect.width));
            bounds.height = Math.max(360, Math.round(tileRect.height));
          }
          await sendCommand('Browser.setWindowBounds', { windowId, bounds }).catch(() => {});
        }
      }
    } catch {
      // non-fatal
    }
  } catch {
    // non-fatal fallback
  } finally {
    try {
      ws.close();
    } catch {
      // ignore
    }
  }
  return loadedIds;
}

export interface ChromeMainExtensionBundleInfo {
  universalDir: string;
  workerDir: string;
  webhookUrl: string;
}

export function getChromeMainAutofillExtRootDir(): string {
  return path.resolve(process.cwd(), 'data', 'chrome_main_autofill_ext');
}

export function getChromeMainAutofillExtensionDir(workerId?: number): string {
  const root = getChromeMainAutofillExtRootDir();
  if (workerId && Number.isInteger(workerId) && workerId > 0) {
    return path.join(root, `worker_${workerId}`);
  }
  return path.join(root, 'rage-chrome-autofill');
}

function buildChromeMainDataSaverRulesJson(): string {
  return JSON.stringify(
    [
      {
        id: 1,
        priority: 10,
        action: {
          type: 'redirect',
          redirect: {
            url: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
          },
        },
        condition: {
          requestDomains: [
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
          ],
          resourceTypes: ['image', 'media'],
        },
      },
      {
        id: 2,
        priority: 20,
        action: {
          type: 'modifyHeaders',
          requestHeaders: [
            { header: 'if-none-match', operation: 'remove' },
            { header: 'if-modified-since', operation: 'remove' },
          ],
          responseHeaders: [{ header: 'etag', operation: 'remove' }],
        },
        condition: {
          requestDomains: [
            'roblox.com',
            'roblox.cn',
            'arkoselabs.com',
            'funcaptcha.com',
            'px-cloud.net',
            'px-client.net',
            'perimeterx.net',
            'humansecurity.com',
            'hsprotect.net',
          ],
          excludedRequestDomains: ['cdn.foundation.roblox.com', 'captcha.px-cdn.net', 'px-cdn.net'],
        },
      },
      {
        id: 3,
        priority: 15,
        action: {
          type: 'block',
        },
        condition: {
          requestDomains: [
            'thumbnails.roblox.com',
            'games.roblox.com',
            'friends.roblox.com',
            'catalog.roblox.com',
            'avatar.roblox.com',
            'presence.roblox.com',
            'economy.roblox.com',
            'notifications.roblox.com',
            'realtime-signalr.roblox.com',
            'ecsv2.roblox.com',
            'ephemeralcounters.api.roblox.com',
            'metrics.roblox.com',
            'lms.roblox.com',
            'badges.roblox.com',
            'groups.roblox.com',
            'inventory.roblox.com',
            'chat.roblox.com',
            'chats.roblox.com',
            'contacts.roblox.com',
            'followings.roblox.com',
            'ads.roblox.com',
            'assetdelivery.roblox.com',
            'accounts.google.com',
            'ogs.google.com',
            'play.google.com',
            'optimizationguide-pa.googleapis.com',
            'content-autofill.googleapis.com',
            'clientservices.googleapis.com',
            'update.googleapis.com',
            'safebrowsing.googleapis.com',
          ],
        },
      },
      {
        id: 4,
        priority: 12,
        action: {
          type: 'block',
        },
        condition: {
          requestDomains: [
            'fonts.gstatic.com',
            'fonts.googleapis.com',
            'images.rbxcdn.com',
            'static.rbxcdn.com',
          ],
          resourceTypes: ['font'],
        },
      },
      {
        id: 5,
        priority: 14,
        action: { type: 'block' },
        condition: { urlFilter: '||apis.roblox.com/explore-api/' },
      },
      {
        id: 6,
        priority: 14,
        action: { type: 'block' },
        condition: { urlFilter: '||apis.roblox.com/discovery-api/' },
      },
      {
        id: 7,
        priority: 14,
        action: { type: 'block' },
        condition: { urlFilter: '||apis.roblox.com/omni-recommendations/' },
      },
      {
        id: 8,
        priority: 14,
        action: { type: 'block' },
        condition: { urlFilter: '||apis.roblox.com/home-header/' },
      },
      {
        id: 9,
        priority: 14,
        action: { type: 'block' },
        condition: { urlFilter: '||apis.roblox.com/user-heartbeats-api/' },
      },
      {
        id: 10,
        priority: 14,
        action: { type: 'block' },
        condition: { urlFilter: '||apis.roblox.com/ads/' },
      },
      {
        id: 11,
        priority: 14,
        action: { type: 'block' },
        condition: { urlFilter: '||apis.roblox.com/telemetry' },
      },
    ],
    null,
    2
  );
}

/**
 * Membangun ekstensi Chrome MV3 untuk mode `CHROME_MANUAL` (Google Chrome Utama — Persistent Loop)
 * dengan mesin autofill yang mengadaptasi ekstensi `roblox-autofill` (v1.8.0):
 * - `signup-home.js`: redirect `/CreateAccount` -> `https://www.roblox.com/` (memancing form V1 langsung)
 *   + menangkap `workerId` dari halaman boot lokal `127.0.0.1/api/v1/registration/chrome-main-boot`.
 * - `auto-content.js`: mengisi formulir memakai `fillRoblox` + `ensureBirthday` 2x stabilitas dropdown,
 *   mengambil kandidat aktif dari RAGE (`manual-autofill-json`) dengan fallback generator lokal.
 * - `result-tracker.js`: auto-regenerasi username jika ditolak Roblox (sync ke RAGE), pause saat CAPTCHA,
 *   auto-klik `#signup-button`, polling hasil akun baru, lalu kembali ke `/CreateAccount` TANPA menutup browser!
 * - `background.js`: verifikasi akun baru (`users.roblox.com/v1/users/authenticated`), ambil `.ROBLOSECURITY`,
 *   kirim ke RAGE (`manual-cookie-signal` + `manual-home-signal`), bersihkan sesi lokal TANPA logout server
 *   (`clearLocalSession` agar cookie ekspor tetap valid), dan tunggu target kandidat berikutnya sebelum reload.
 */
export function ensureChromeMainAutofillExtension(
  apiBaseUrl = 'http://127.0.0.1:4000',
  workerId?: number,
  options?: {
    stripDecorativeMedia?: boolean;
    staticBypassMode?: ProxyStaticBypassMode;
    staticBypassRules?: string;
    disableImages?: boolean;
    signupUrlMode?: RobloxSignupUrlMode;
  }
): string {
  const validWorkerId =
    workerId && Number.isInteger(workerId) && workerId > 0 ? workerId : null;
  const addonDir = getChromeMainAutofillExtensionDir(validWorkerId ?? undefined);
  const cleanBase = apiBaseUrl.replace(/\/+$/, '');
  const stripDecorativeMedia = options?.stripDecorativeMedia ?? true;
  const initialStaticPolicy = normalizeStaticMediaPolicy(options);
  const initialSignupUrl = resolveRobloxSignupUrl(options?.signupUrlMode);
  const rulesJson = stripDecorativeMedia ? buildChromeMainDataSaverRulesJson() : '';

  const manifestObj: Record<string, unknown> = {
    manifest_version: 3,
    name: validWorkerId
      ? `Roblox Form Autofill — RAGE Worker #${validWorkerId}`
      : 'Roblox Form Autofill — RAGE Chrome Utama',
    version: '2.1.5',
    description:
      'Autofill Roblox gaya roblox-autofill terintegrasi RAGE + Hemat Kuota Proxy Dinamis, Static Bypass Policy & Disable Images.',
    permissions: ['activeTab', 'scripting', 'storage', 'cookies', 'declarativeNetRequest'],
    minimum_chrome_version: '102',
    host_permissions: ['<all_urls>'],
    background: {
      service_worker: 'background.js',
    },
    content_scripts: [
      {
        matches: [
          'http://127.0.0.1/api/v1/registration/chrome-main-boot*',
          'http://localhost/api/v1/registration/chrome-main-boot*',
          'http://127.0.0.1:*/api/v1/registration/chrome-main-boot*',
          'http://localhost:*/api/v1/registration/chrome-main-boot*',
        ],
        js: ['boot-capture.js'],
        run_at: 'document_start',
      },
      ...(stripDecorativeMedia
        ? [
            {
              matches: [
                'https://www.roblox.com/*',
                'https://roblox.com/*',
                'https://web.roblox.com/*',
              ],
              js: ['strip-bg.js'],
              run_at: 'document_start',
            },
          ]
        : []),
      {
        matches: [
          'https://www.roblox.com/*',
          'https://roblox.com/*',
        ],
        js: ['signup-home.js'],
        run_at: 'document_idle',
      },
      {
        matches: [
          'https://www.roblox.com/*',
          'https://roblox.com/*',
          'https://web.roblox.com/*',
          'https://www.roblox.cn/*',
          'https://roblox.cn/*',
        ],
        js: ['auto-content.js', 'result-tracker.js'],
        run_at: 'document_idle',
      },
      {
        matches: [
          'https://www.roblox.com/*',
          'https://roblox.com/*',
          'https://web.roblox.com/*',
          'https://*.px-cdn.net/*',
          'https://*.px-cloud.net/*',
          'https://*.perimeterx.net/*',
          'https://*.humansecurity.com/*',
          'https://*.hsprotect.net/*',
        ],
        js: ['error-watcher.js'],
        run_at: 'document_idle',
        all_frames: true,
      },
    ],
    action: {
      default_popup: 'popup.html',
      default_title: 'RAGE Chrome Utama Autofill',
    },
  };
  if (stripDecorativeMedia) {
    manifestObj.declarative_net_request = {
      rule_resources: [
        {
          id: 'rage_chrome_main_saver',
          enabled: true,
          path: 'rules.json',
        },
      ],
    };
  }
  const manifestJson = JSON.stringify(manifestObj, null, 2);

  const bootCaptureJs = `(() => {
  'use strict';
  try {
    const params = new URLSearchParams(location.search);
    const wid = Number(params.get('workerId') || 0);
    if (Number.isInteger(wid) && wid > 0) {
      try {
        chrome.runtime.sendMessage({ type: 'rage-bind-worker', workerId: wid });
      } catch {}
    }
    const dsParam = params.get('dataSaver');
    if (dsParam === '0' || dsParam === '1') {
      try {
        chrome.runtime.sendMessage({ type: 'rage-set-data-saver', enabled: dsParam === '1' });
      } catch {}
    }
    const sbmParam = params.get('sbm');
    const sbrParam = params.get('sbr');
    const noimgParam = params.get('noimg');
    if (sbmParam !== null || noimgParam !== null) {
      try {
        chrome.runtime.sendMessage({
          type: 'rage-set-media-policy',
          staticBypassMode: sbmParam || 'OFF',
          staticBypassRules: sbrParam || '',
          disableImages: noimgParam === '1',
        });
      } catch {}
    }
    const smParam = params.get('signupMode');
    if (smParam === 'ROOT' || smParam === 'CREATE_ACCOUNT') {
      try {
        chrome.runtime.sendMessage({
          type: 'rage-set-signup-url',
          signupUrlMode: smParam,
        });
      } catch {}
    }
    // Bersihkan HANYA cookie sesi lokal Roblox di worker ini (tanpa logout server & tanpa hapus History),
    // supaya jika Chrome Utama sedang login akun pribadi, worker tetap mulai dari halaman Sign Up yang bersih
    // dan akun pribadi di Chrome Utama tidak terganggu sama sekali.
    try {
      chrome.runtime.sendMessage({ type: 'rage-clear-session' });
    } catch {}
  } catch {}
})();
`;

  const signupHomeJs = `(() => {
  'use strict';
  // Halaman utama https://www.roblox.com/ dibuka langsung tanpa redirect ke /CreateAccount.
})();
`;

  const errorWatcherJs = `(() => {
  'use strict';
  let reported = false;
  let hits = 0;

  function collectVisibleText(root, depth = 0) {
    if (!root || depth > 5) return '';
    let out = '';
    try {
      if (root.innerText) out += ' ' + root.innerText;
      else if (root.textContent) out += ' ' + root.textContent;
      const all = root.querySelectorAll ? root.querySelectorAll('*') : [];
      for (let i = 0; i < all.length && i < 250; i++) {
        const sr = all[i].shadowRoot;
        if (sr) out += ' ' + collectVisibleText(sr, depth + 1);
      }
    } catch {}
    return out;
  }

  function hasPleaseTryAgainError() {
    if (/\\/home/i.test(location.pathname)) return false;
    const txt = collectVisibleText(document.body || document.documentElement).slice(0, 6000);
    if (!txt) return false;
    const hasTryAgain = /please\\s+try\\s+again|tente\\s+novamente|inténtalo\\s+de\\s+nuevo|coba\\s+lagi|ลองอีกครั้ง/i.test(txt);
    const hasContext =
      /reference\\s*id|verify\\s+you['’]?re\\s+human|hold\\s+the\\s+button|something\\s+went\\s+wrong|unable\\s+to\\s+verify|verification\\s+failed|choose\\s+how\\s+you\\s+sign\\s+in|choose\\s+how\\s+to\\s+secure|add\\s+password|create\\s+a\\s+passkey|adicionar\\s+(?:uma\\s+)?senha|tambahkan?\\s+kata\\s+sandi/i.test(
        txt
      );
    if (hasTryAgain && hasContext) return true;
    if (/an\\s+unknown\\s+error\\s+occurred|too\\s+many\\s+attempts/i.test(txt)) return true;
    return false;
  }

  setInterval(() => {
    if (reported) return;
    if (hasPleaseTryAgainError()) {
      hits++;
      if (hits >= 2) {
        reported = true;
        try {
          void chrome.runtime.sendMessage({
            type: 'rage-report-error',
            reason: 'Please try again (Reference ID) — tutup browser & ganti IP!',
          });
        } catch {}
      }
    } else {
      hits = 0;
    }
  }, 800);
})();
`;

  const stripBgJs = `(() => {
  'use strict';
  function applyStripBg(enabled) {
    try {
      const existing = document.getElementById('rage-chrome-strip-bg');
      if (!enabled) {
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        return;
      }
      if (existing) return;
      const s = document.createElement('style');
      s.id = 'rage-chrome-strip-bg';
      s.textContent =
        '.rollercoaster-background,.signup-bg-container,[class*="rollercoaster" i],[class*="background-collage" i],[class*="app-store" i],[class*="download-banner" i]{background-image:none!important;background-color:#111216!important;}';
      (document.head || document.documentElement).appendChild(s);
    } catch {}
  }
  try {
    if (chrome && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get('rageDataSaver', (st) => {
        applyStripBg(!(st && st.rageDataSaver === false));
      });
    } else {
      applyStripBg(true);
    }
  } catch {}
})();
`;

  const homeRedirectRegex =
    '^https?://(?:www|web)\\.roblox\\.com/(?:[a-z]{2}(?:-[a-z0-9]{2,6})?/)?home(?:[/?#]|$)';

  const backgroundJs = `'use strict';
const API_BASE_URL = ${JSON.stringify(cleanBase)};
const PINNED_WORKER_ID = ${validWorkerId !== null ? String(validWorkerId) : 'null'};
const HOME_REDIRECT_REGEX = ${JSON.stringify(homeRedirectRegex)};
const INITIAL_STATIC_MEDIA_POLICY = ${JSON.stringify(initialStaticPolicy)};
const INITIAL_SIGNUP_URL = ${JSON.stringify(initialSignupUrl)};
let activeSignupUrl = INITIAL_SIGNUP_URL;
function resolveSignupUrlBg(mode) {
  return mode === 'CREATE_ACCOUNT' ? 'https://www.roblox.com/CreateAccount' : 'https://www.roblox.com/';
}
async function syncSignupUrlMode(mode) {
  if (mode !== 'ROOT' && mode !== 'CREATE_ACCOUNT') return;
  const nextUrl = resolveSignupUrlBg(mode);
  if (activeSignupUrl === nextUrl) return;
  activeSignupUrl = nextUrl;
  try {
    await chrome.storage.local.set({ rageSignupUrl: nextUrl });
  } catch {}
}
void chrome.storage.local.set({ rageSignupUrl: INITIAL_SIGNUP_URL }).catch(() => {});
const VERIFICATION_EXCLUDED_DOMAINS = ${JSON.stringify(['localhost', '127.0.0.1', ...VERIFICATION_EXCLUDED_DOMAINS])};
const TRANSPARENT_1X1_GIF_URL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const STATIC_MEDIA_RULE_IDS = Array.from({ length: 40 }, (_, i) => 9010 + i);
const queues = new Map();
const pendingKey = (tabId) => 'pending:' + tabId;
const ageLimit = 30 * 60 * 1000;
let lastPushedCookie = '';
let instantCaptureInFlight = false;
let lastSyncedDataSaver = null;
let lastSyncedStaticPolicyKey = '';

function parseManualExtensionsBg(raw) {
  if (!raw || typeof raw !== 'string') return [];
  const out = [];
  const seen = new Set();
  const tokens = raw.split(/[;,\\s]+/).map((t) => t.trim().toLowerCase()).filter(Boolean);
  for (const tok of tokens) {
    let ext = '';
    if (/^\\*\\.[a-z0-9]{1,10}$/.test(tok)) ext = tok.slice(1);
    else if (/^\\.[a-z0-9]{1,10}$/.test(tok)) ext = tok;
    else if (/^[a-z0-9]{1,8}$/.test(tok)) ext = '.' + tok;
    if (ext && !seen.has(ext) && out.length < 35) {
      seen.add(ext);
      out.push(ext);
    }
  }
  return out;
}

async function syncStaticMediaRules(policy) {
  const modeRaw = policy && policy.staticBypassMode;
  const mode = (modeRaw === 'AUTO' || modeRaw === 'MANUAL' || modeRaw === 'DATA_SAVER') ? modeRaw : 'OFF';
  const rules = (policy && typeof policy.staticBypassRules === 'string') ? policy.staticBypassRules.trim().slice(0, 1024) : '';
  const disableImages = Boolean(policy && policy.disableImages);
  const key = mode + '|' + rules + '|' + (disableImages ? '1' : '0');
  if (lastSyncedStaticPolicyKey === key) return;
  lastSyncedStaticPolicyKey = key;
  try {
    await chrome.storage.local.set({ rageStaticMediaPolicy: { staticBypassMode: mode, staticBypassRules: rules, disableImages } });
  } catch {}
  if (!chrome.declarativeNetRequest || !chrome.declarativeNetRequest.updateSessionRules) return;
  const addRules = [];
  if (mode === 'DATA_SAVER') {
    addRules.push({
      id: 9010,
      priority: 40,
      action: { type: 'block' },
      condition: {
        resourceTypes: ['media'],
        excludedRequestDomains: ['localhost', '127.0.0.1'],
      },
    });
  }
  if (disableImages) {
    addRules.push({
      id: 9011,
      priority: 40,
      action: { type: 'redirect', redirect: { url: TRANSPARENT_1X1_GIF_URL } },
      condition: {
        resourceTypes: ['image'],
        excludedRequestDomains: VERIFICATION_EXCLUDED_DOMAINS,
      },
    });
  }
  if (mode === 'MANUAL') {
    const exts = parseManualExtensionsBg(rules);
    for (let i = 0; i < exts.length && i < 35; i++) {
      addRules.push({
        id: 9012 + i,
        priority: 35,
        action: { type: 'block' },
        condition: {
          urlFilter: '*' + exts[i] + '^',
          resourceTypes: ['image', 'media', 'font', 'stylesheet', 'script', 'other'],
          excludedRequestDomains: VERIFICATION_EXCLUDED_DOMAINS,
        },
      });
    }
  }
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: STATIC_MEDIA_RULE_IDS,
      addRules,
    });
  } catch {}
}

void syncStaticMediaRules(INITIAL_STATIC_MEDIA_POLICY);

async function syncDataSaverRuleset(enabled) {
  const flag = enabled !== false;
  try {
    await chrome.storage.local.set({ rageDataSaver: flag });
  } catch {}
  if (lastSyncedDataSaver === flag) return;
  lastSyncedDataSaver = flag;
  if (!chrome.declarativeNetRequest || !chrome.declarativeNetRequest.updateEnabledRulesets) return;
  try {
    await chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds: flag ? ['rage_chrome_main_saver'] : [],
      disableRulesetIds: flag ? [] : ['rage_chrome_main_saver'],
    });
  } catch {}
}

async function activateHomeShortCircuitRule() {
  if (!chrome.declarativeNetRequest || !chrome.declarativeNetRequest.updateSessionRules) return;
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [9001],
      addRules: [{
        id: 9001,
        priority: 100,
        action: { type: 'redirect', redirect: { url: 'about:blank' } },
        condition: { regexFilter: HOME_REDIRECT_REGEX, resourceTypes: ['main_frame'] },
      }],
    });
  } catch {}
}

async function clearHomeShortCircuitRule() {
  if (!chrome.declarativeNetRequest || !chrome.declarativeNetRequest.updateSessionRules) return;
  try {
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [9001] });
  } catch {}
}

void clearHomeShortCircuitRule();

async function resolveWorkerId() {
  if (PINNED_WORKER_ID) return PINNED_WORKER_ID;
  // Prioritaskan cookie rage_worker_id yang baru dipasang chrome-main-boot?workerId=N pada jendela ini
  // agar tiap worker di Mode A/C selalu memakai username unik miliknya sendiri (tidak tertukar nilai lama hasil clone).
  try {
    const ck =
      (await chrome.cookies.get({ url: API_BASE_URL + '/', name: 'rage_worker_id' })) ||
      (await chrome.cookies.get({ url: 'http://127.0.0.1/', name: 'rage_worker_id' })) ||
      (await chrome.cookies.get({ url: 'http://localhost/', name: 'rage_worker_id' }));
    const n = ck && Number(ck.value);
    if (Number.isInteger(n) && n > 0) {
      await chrome.storage.local.set({ rageWorkerId: n }).catch(() => {});
      return n;
    }
  } catch {}
  try {
    const stored = await chrome.storage.local.get('rageWorkerId');
    const n = Number(stored && stored.rageWorkerId);
    if (Number.isInteger(n) && n > 0) return n;
  } catch {}
  return 1;
}

async function fetchJson(url, options = {}, timeoutMs = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, cache: 'no-store', signal: controller.signal });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { ok: res.ok, status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRobloxApi(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    return await fetch(url, {
      ...options,
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function currentUser() {
  const response = await fetchRobloxApi('https://users.roblox.com/v1/users/authenticated');
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Tidak dapat memverifikasi akun Roblox.');
  const user = await response.json();
  if (!Number.isSafeInteger(user.id) || user.id <= 0 || typeof user.name !== 'string') {
    throw new Error('Respons akun tidak valid.');
  }
  return user;
}

async function grabRoblosecurityCookie() {
  try {
    const list = await chrome.cookies.getAll({ name: '.ROBLOSECURITY' });
    for (const c of list || []) {
      if (c && c.value && c.value.length > 20 && /roblox\\.com$/i.test(String(c.domain || ''))) {
        return c.value;
      }
    }
  } catch {}
  try {
    const cookie = await chrome.cookies.get({ url: 'https://www.roblox.com/', name: '.ROBLOSECURITY' });
    if (cookie && cookie.value && cookie.value.length > 20) return cookie.value;
  } catch {}
  return null;
}

async function clearLocalSession() {
  // Hapus HANYA cookie .ROBLOSECURITY secara lokal di browser ini (TANPA logout server!),
  // sehingga cookie hasil ekspor tetap 100% valid di tempat lain & seluruh cookie/History lain tetap utuh.
  try {
    const list = await chrome.cookies.getAll({ name: '.ROBLOSECURITY' });
    for (const c of list || []) {
      const dom = String(c.domain || '').toLowerCase();
      if (dom.endsWith('roblox.com') || dom.endsWith('roblox.cn')) {
        const host = dom.replace(/^\\./, '');
        const proto = c.secure ? 'https://' : 'http://';
        const url = proto + host + (c.path || '/');
        try {
          await chrome.cookies.remove({ url, name: '.ROBLOSECURITY', storeId: c.storeId });
        } catch {}
      }
    }
  } catch {}
  for (const url of ['https://www.roblox.com/', 'https://roblox.com/']) {
    try { await chrome.cookies.remove({ url, name: '.ROBLOSECURITY' }); } catch {}
  }
}

async function fetchActiveRageTarget() {
  const wid = await resolveWorkerId();
  const res = await fetchJson(
    API_BASE_URL + '/api/v1/registration/manual-autofill-json?workerId=' + encodeURIComponent(String(wid)) + '&v=chrome-main-1.9'
  );
  if (!res.ok || !res.json || !res.json.data) {
    return { workerId: wid, target: null };
  }
  if (typeof res.json.data.proxyDataSaver === 'boolean') {
    void syncDataSaverRuleset(res.json.data.proxyDataSaver);
  }
  if (
    typeof res.json.data.proxyStaticBypassMode === 'string' ||
    typeof res.json.data.proxyDisableImages === 'boolean'
  ) {
    void syncStaticMediaRules({
      staticBypassMode: res.json.data.proxyStaticBypassMode,
      staticBypassRules: res.json.data.proxyStaticBypassRules,
      disableImages: res.json.data.proxyDisableImages,
    });
  }
  if (res.json.data.signupUrlMode === 'ROOT' || res.json.data.signupUrlMode === 'CREATE_ACCOUNT') {
    void syncSignupUrlMode(res.json.data.signupUrlMode);
  }
  return { workerId: wid, target: res.json.data };
}

async function pushCookieToRage(payload) {
  const wid = await resolveWorkerId();
  const body = {
    workerId: wid,
    cookie: payload.cookie,
    candidateId: payload.candidateId || '',
    robloxUserId: payload.robloxUserId || null,
    robloxUsername: payload.robloxUsername || null,
    password: payload.password || null,
    source: payload.source || 'chrome_main_autofill',
  };
  await fetchJson(API_BASE_URL + '/api/v1/registration/manual-cookie-signal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  await fetchJson(API_BASE_URL + '/api/v1/registration/manual-home-signal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      workerId: wid,
      url: payload.url || 'https://www.roblox.com/home',
      cookie: payload.cookie,
    }),
  }).catch(() => {});
}

async function waitForNextRageCandidate(previousCandidateId, maxWaitMs = 9000) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    try {
      const { target } = await fetchActiveRageTarget();
      if (target && target.candidateId && target.candidateId !== previousCandidateId) {
        return { hasNext: true, nextTarget: target };
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 350));
  }
  try {
    const { target } = await fetchActiveRageTarget();
    return {
      hasNext: Boolean(target && target.candidateId && target.candidateId !== previousCandidateId),
      nextTarget: target || null,
    };
  } catch {
    return { hasNext: false, nextTarget: null };
  }
}

async function captureSubmit(message, sender) {
  const { username, password, candidateId } = message;
  if (
    typeof username !== 'string' ||
    !/^[A-Za-z0-9_]{3,20}$/.test(username) ||
    typeof password !== 'string' ||
    password.length < 8
  ) {
    throw new Error('Data pendaftaran belum lengkap.');
  }
  const key = pendingKey(sender.tab.id);
  const previous = (await chrome.storage.session.get(key))[key];
  const id =
    previous && previous.username === username && previous.password === password
      ? previous.id
      : crypto.randomUUID();
  await chrome.storage.session.set({
    [key]: {
      id,
      candidateId: candidateId || (previous && previous.candidateId) || '',
      username,
      password,
      submittedAt: Date.now(),
    },
  });
  return { state: 'pending' };
}

async function finalizeSignup(sender) {
  const key = pendingKey(sender.tab.id);
  const pending = (await chrome.storage.session.get(key))[key];
  const liveCookie = await grabRoblosecurityCookie();

  if (!pending) {
    if (!liveCookie) return { state: 'idle' };
    // Fallback bila tab langsung redirect setelah cookie terbit
    let user = null;
    try { user = await currentUser(); } catch {}
    const { target } = await fetchActiveRageTarget().catch(() => ({ target: null }));
    const prevCand = (target && target.candidateId) || '';
    await pushCookieToRage({
      cookie: liveCookie,
      candidateId: prevCand,
      robloxUserId: user ? String(user.id) : null,
      robloxUsername: user ? user.name : (target && target.username) || null,
      password: (target && target.password) || null,
      url: sender.url || 'https://www.roblox.com/home',
      source: 'chrome_main_cookie_fallback',
    });
    await clearLocalSession();
    const nextInfo = await waitForNextRageCandidate(prevCand, 8500);
    await chrome.storage.local.set({
      lastSaved: {
        username: (user && user.name) || (target && target.username) || 'unknown',
        savedAt: new Date().toISOString(),
      },
    }).catch(() => {});
    return {
      state: 'saved',
      username: (user && user.name) || (target && target.username) || '',
      cookie: 'cookie-grabbed',
      continueLoop: nextInfo.hasNext,
    };
  }

  if (Date.now() - pending.submittedAt > ageLimit) {
    await chrome.storage.session.remove(key);
    return { state: 'error', message: 'Waktu verifikasi habis.' };
  }

  if (!liveCookie) {
    return { state: 'waiting' };
  }

  let verifiedUser = null;
  try {
    verifiedUser = await currentUser();
  } catch {
    verifiedUser = null;
  }

  if (verifiedUser) {
    try {
      const detailsResponse = await fetchRobloxApi('https://users.roblox.com/v1/users/' + verifiedUser.id);
      if (detailsResponse.ok) {
        const details = await detailsResponse.json();
        const createdAt = Date.parse(details.created);
        if (Number.isFinite(createdAt) && createdAt < pending.submittedAt - 180000) {
          return { state: 'error', message: 'Akun aktif bukan akun yang baru dibuat.' };
        }
      }
    } catch {}
  }

  const finalUsername = (verifiedUser && verifiedUser.name) || pending.username;
  const finalUserId = verifiedUser ? String(verifiedUser.id) : null;

  await pushCookieToRage({
    cookie: liveCookie,
    candidateId: pending.candidateId || '',
    robloxUserId: finalUserId,
    robloxUsername: finalUsername,
    password: pending.password,
    url: sender.url || 'https://www.roblox.com/home',
    source: 'chrome_main_autofill',
  });

  // Bersihkan sesi lokal TANPA logout server, lalu tunggu RAGE memutar proxy sticky & menyiapkan kandidat berikut
  await clearLocalSession();
  await chrome.storage.session.remove(key);
  await chrome.storage.local.set({
    lastSaved: { username: finalUsername, savedAt: new Date().toISOString() },
  }).catch(() => {});

  const nextInfo = await waitForNextRageCandidate(pending.candidateId || '', 9000);
  return {
    state: 'saved',
    username: finalUsername,
    cookie: 'cookie-grabbed',
    continueLoop: nextInfo.hasNext,
  };
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!message || typeof message.type !== 'string') return false;

  if (message.type === 'rage-set-data-saver') {
    syncDataSaverRuleset(message.enabled !== false)
      .then(() => reply({ ok: true }))
      .catch(() => reply({ ok: false }));
    return true;
  }

  if (message.type === 'rage-set-media-policy') {
    syncStaticMediaRules({
      staticBypassMode: message.staticBypassMode,
      staticBypassRules: message.staticBypassRules,
      disableImages: message.disableImages,
    })
      .then(() => reply({ ok: true }))
      .catch(() => reply({ ok: false }));
    return true;
  }

  if (message.type === 'rage-set-signup-url') {
    syncSignupUrlMode(message.signupUrlMode)
      .then(() => reply({ ok: true, url: activeSignupUrl }))
      .catch(() => reply({ ok: false }));
    return true;
  }

  if (message.type === 'rage-bind-worker') {
    const wid = Number(message.workerId || 0);
    if (Number.isInteger(wid) && wid > 0) {
      chrome.storage.local.set({ rageWorkerId: wid }).then(
        () => reply({ ok: true, workerId: wid }),
        () => reply({ ok: false })
      );
      return true;
    }
    reply({ ok: false });
    return false;
  }

  if (message.type === 'rage-get-status') {
    (async () => {
      const wid = await resolveWorkerId();
      const st = await chrome.storage.local.get('lastSaved').catch(() => ({}));
      const { target } = await fetchActiveRageTarget().catch(() => ({ target: null }));
      reply({ ok: true, workerId: wid, lastSaved: st.lastSaved || null, activeTarget: target });
    })();
    return true;
  }

  if (message.type === 'rage-get-target') {
    fetchActiveRageTarget()
      .then((res) => reply({ ok: true, ...res }))
      .catch(() => reply({ ok: false, target: null }));
    return true;
  }

  if (message.type === 'rage-username-mutated') {
    (async () => {
      try {
        const wid = await resolveWorkerId();
        await fetchJson(API_BASE_URL + '/api/v1/registration/manual-username-update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workerId: wid,
            candidateId: message.candidateId || '',
            username: String(message.username || ''),
          }),
        });
        reply({ ok: true });
      } catch {
        reply({ ok: false });
      }
    })();
    return true;
  }

  if (message.type === 'rage-report-error') {
    (async () => {
      try {
        const wid = await resolveWorkerId();
        await fetchJson(API_BASE_URL + '/api/v1/registration/manual-error-signal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workerId: wid,
            reason: String(message.reason || 'Error di halaman Roblox'),
          }),
        });
        await clearLocalSession();
        reply({ ok: true });
      } catch {
        reply({ ok: false });
      }
    })();
    return true;
  }

  if (message.type === 'rage-clear-session') {
    Promise.all([clearLocalSession(), clearHomeShortCircuitRule()])
      .then(() => reply({ ok: true }))
      .catch(() => reply({ ok: false }));
    return true;
  }

  if (['signup-submit', 'finish-signup'].includes(message.type)) {
    const tabId = sender && sender.tab && sender.tab.id;
    if (!Number.isInteger(tabId)) return false;
    const previous = queues.get(tabId) || Promise.resolve();
    const task = previous
      .catch(() => {})
      .then(() => (message.type === 'signup-submit' ? captureSubmit(message, sender) : finalizeSignup(sender)));
    queues.set(tabId, task);
    task
      .then(reply, (err) =>
        reply({
          state: 'error',
          message: (err && err.message) || 'Penyimpanan atau verifikasi belum berhasil.',
        })
      )
      .finally(() => {
        if (queues.get(tabId) === task) queues.delete(tabId);
      });
    return true;
  }

  return false;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void chrome.storage.session.remove(pendingKey(tabId));
});

// TANGKAP INSTAN + SHORT-CIRCUIT /home (0 BYTE PROXY!) SETARA CAMOUFOX:
// Begitu cookie .ROBLOSECURITY baru terbit setelah CAPTCHA lolos, langsung blokir navigasi /home
// (hemat ~1,2–1,5 MB/akun!), kirim cookie ke RAGE, bersihkan sesi lokal tanpa logout server,
// lalu bila browser tetap terbuka (Mode A) lanjut otomatis ke /CreateAccount untuk akun berikutnya!
if (chrome.cookies && chrome.cookies.onChanged) {
  chrome.cookies.onChanged.addListener((info) => {
    try {
      if (!info || info.removed || !info.cookie) return;
      const c = info.cookie;
      if (
        c.name !== '.ROBLOSECURITY' ||
        !c.value ||
        c.value.length <= 20 ||
        !/roblox\\.com$/i.test(String(c.domain || ''))
      ) {
        return;
      }
      if (c.value === lastPushedCookie || instantCaptureInFlight) return;
      instantCaptureInFlight = true;
      lastPushedCookie = c.value;

      (async () => {
        try {
          // 1) Pasang DNR rule 9001 SECEPAT MUNGKIN sebelum browser mendownload /home (~1.5 MB)
          await activateHomeShortCircuitRule();

          // 2) Cari data submit aktif (username, password, candidateId) dari chrome.storage.session
          let pendingRec = null;
          let pendingKeyName = null;
          try {
            const allSess = await chrome.storage.session.get(null);
            for (const [k, v] of Object.entries(allSess || {})) {
              if (k.startsWith('pending:') && v && v.username) {
                pendingRec = v;
                pendingKeyName = k;
                break;
              }
            }
          } catch {}

          const { target } = await fetchActiveRageTarget().catch(() => ({ target: null }));
          const candidateId = (pendingRec && pendingRec.candidateId) || (target && target.candidateId) || '';
          const username = (pendingRec && pendingRec.username) || (target && target.username) || null;
          const password = (pendingRec && pendingRec.password) || (target && target.password) || null;

          // 3) Kirim .ROBLOSECURITY langsung ke RAGE (di Mode C, Node.js langsung simpan & tutup Chrome!)
          await pushCookieToRage({
            cookie: c.value,
            candidateId,
            robloxUserId: null,
            robloxUsername: username,
            password,
            url: 'https://www.roblox.com/home',
            source: 'chrome_main_cookies_onChanged_0byte_home',
          });

          // 4) Bersihkan sesi lokal TANPA logout server + catat lastSaved
          await clearLocalSession();
          if (pendingKeyName) {
            await chrome.storage.session.remove(pendingKeyName).catch(() => {});
          }
          await chrome.storage.local.set({
            lastSaved: { username: username || 'saved', savedAt: new Date().toISOString() },
          }).catch(() => {});

          // 5) Untuk Mode A (browser tetap terbuka): tunggu RAGE rotasi proxy & kandidat baru, lalu buka /CreateAccount lagi
          const nextInfo = await waitForNextRageCandidate(candidateId, 9000);
          await clearHomeShortCircuitRule();
          if (nextInfo && nextInfo.hasNext && chrome.tabs && chrome.tabs.query) {
            try {
              const tabs = await chrome.tabs.query({ currentWindow: true });
              const targetTab =
                tabs.find((t) => /roblox\\.com|about:blank/i.test(String(t.url || ''))) || tabs[0];
              if (targetTab && targetTab.id) {
                await chrome.tabs.update(targetTab.id, { url: activeSignupUrl || INITIAL_SIGNUP_URL });
              }
            } catch {}
          }
        } catch {
          lastPushedCookie = '';
          await clearHomeShortCircuitRule();
        } finally {
          instantCaptureInFlight = false;
        }
      })();
    } catch {}
  });
}
`;

  const autoContentJs = `(() => {
  'use strict';

  // Fast-abort jika proxy terkena IP China (roblox.cn)
  if (/(?:^|\\.)roblox\\.cn$/i.test(location.hostname)) {
    try {
      chrome.runtime.sendMessage({
        type: 'rage-report-error',
        reason: 'IP China terdeteksi (redirect ke ' + location.hostname + location.pathname + ')',
      });
    } catch {}
    try { window.stop(); } catch {}
    return;
  }

  function randomIndex(length) {
    const limit = 4294967296 - (4294967296 % length);
    let value;
    do { value = crypto.getRandomValues(new Uint32Array(1))[0]; } while (value >= limit);
    return value % length;
  }
  const pick = (values) => values[randomIndex(values.length)];
  const randDelay = (minMs, maxMs) => minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const pointerState = { x: randDelay(140, 420), y: randDelay(100, 320) };
  function getTargetPoint(el) {
    try {
      if (el && typeof el.getBoundingClientRect === 'function') {
        const r = el.getBoundingClientRect();
        if (r && r.width > 2 && r.height > 2) {
          return {
            x: Math.round(r.left + r.width * (0.22 + Math.random() * 0.56)),
            y: Math.round(r.top + r.height * (0.25 + Math.random() * 0.5)),
            hasRect: true,
          };
        }
      }
    } catch {}
    return { x: pointerState.x, y: pointerState.y, hasRect: false };
  }
  function dispatchPointerSafe(target, type, x, y, buttons) {
    if (!target || typeof target.dispatchEvent !== 'function') return;
    try {
      if (type.startsWith('pointer') && typeof PointerEvent === 'function') {
        target.dispatchEvent(new PointerEvent(type, {
          bubbles: true, cancelable: true, clientX: x, clientY: y,
          pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: buttons || 0,
        }));
        return;
      }
    } catch {}
    try {
      if (typeof MouseEvent === 'function') {
        target.dispatchEvent(new MouseEvent(type, {
          bubbles: true, cancelable: true, clientX: x, clientY: y, buttons: buttons || 0,
        }));
      }
    } catch {}
  }
  async function glidePointerTo(el) {
    const pt = getTargetPoint(el);
    if (!pt.hasRect) {
      await sleep(randDelay(35, 85));
      return pt;
    }
    const sx = pointerState.x, sy = pointerState.y;
    const cx = (sx + pt.x) / 2 + randDelay(-28, 28);
    const cy = (sy + pt.y) / 2 + randDelay(-22, 22);
    const steps = randDelay(4, 6);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, mt = 1 - t;
      const nx = Math.round(mt * mt * sx + 2 * mt * t * cx + t * t * pt.x);
      const ny = Math.round(mt * mt * sy + 2 * mt * t * cy + t * t * pt.y);
      pointerState.x = nx;
      pointerState.y = ny;
      dispatchPointerSafe(document, 'pointermove', nx, ny, 0);
      dispatchPointerSafe(document, 'mousemove', nx, ny, 0);
      await sleep(randDelay(22, 52));
    }
    dispatchPointerSafe(el, 'pointerover', pt.x, pt.y, 0);
    dispatchPointerSafe(el, 'mouseover', pt.x, pt.y, 0);
    dispatchPointerSafe(el, 'pointerenter', pt.x, pt.y, 0);
    dispatchPointerSafe(el, 'mouseenter', pt.x, pt.y, 0);
    await sleep(randDelay(30, 75));
    return pt;
  }
  async function humanClickElement(el) {
    if (!el || el.disabled) return false;
    try { if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch {}
    const pt = await glidePointerTo(el);
    dispatchPointerSafe(el, 'pointerdown', pt.x, pt.y, 1);
    dispatchPointerSafe(el, 'mousedown', pt.x, pt.y, 1);
    try { if (typeof el.focus === 'function') el.focus(); } catch {}
    await sleep(randDelay(35, 85));
    dispatchPointerSafe(el, 'pointerup', pt.x, pt.y, 0);
    dispatchPointerSafe(el, 'mouseup', pt.x, pt.y, 0);
    el.click();
    return true;
  }
  async function typeHumanInput(el, val, shouldStop = () => false) {
    if (!el) return false;
    const str = String(val || '');
    const pt = await glidePointerTo(el);
    if (shouldStop()) return false;
    dispatchPointerSafe(el, 'pointerdown', pt.x, pt.y, 1);
    dispatchPointerSafe(el, 'mousedown', pt.x, pt.y, 1);
    try { if (typeof el.focus === 'function') el.focus(); } catch {}
    dispatchPointerSafe(el, 'pointerup', pt.x, pt.y, 0);
    dispatchPointerSafe(el, 'mouseup', pt.x, pt.y, 0);
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    const writeVal = (nextStr) => {
      const tracker = el._valueTracker;
      if (tracker && typeof tracker.setValue === 'function') {
        tracker.setValue(el.value === nextStr ? '' : el.value);
      }
      if (desc && desc.set) desc.set.call(el, nextStr);
      else el.value = nextStr;
    };
    if (el.value) {
      writeVal('');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(randDelay(50, 110));
    }
    await sleep(randDelay(55, 130));
    for (let i = 0; i < str.length; i++) {
      if (shouldStop()) return false;
      const ch = str[i];
      try { el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: ch })); } catch {}
      writeVal(str.slice(0, i + 1));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      try { el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: ch })); } catch {}
      const baseGap = str.length > 13 ? randDelay(28, 66) : randDelay(36, 86);
      const jitter = Math.random() < 0.14 ? randDelay(55, 115) : 0;
      await sleep(baseGap + jitter);
    }
    if (el.value !== str) {
      writeVal(str);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(randDelay(95, 195));
    el.dispatchEvent(new Event('focusout', { bubbles: true }));
    try { if (typeof el.blur === 'function') el.blur(); } catch {}
    return el.value === str;
  }

  function generateGender() {
    return pick(['female', 'male']);
  }

  function generateBirthday(now = new Date()) {
    const year = now.getFullYear(), month = now.getMonth(), day = now.getDate();
    const candidates = [];
    const end = Date.UTC(year - 18, 11, 31);
    for (let time = Date.UTC(year - 22, 0, 1); time <= end; time += 86400000) {
      const birth = new Date(time);
      const birthdayPending =
        month < birth.getUTCMonth() ||
        (month === birth.getUTCMonth() && day < birth.getUTCDate());
      const age = year - birth.getUTCFullYear() - Number(birthdayPending);
      if (age >= 18 && age <= 21) candidates.push(birth.toISOString().slice(0, 10));
    }
    return pick(candidates);
  }

  function generateUsername() {
    const first = ['Ardi','Dimas','Raka','Bima','Fajar','Rizki','Nanda','Bayu','Dian','Maya','Nadia','Rani','Tara','Laras','Sinta','Alya','Andi','Budi','Candra','Dedi','Eko','Fikri','Galang','Hadi','Ilham','Joko','Kurnia','Luthfi','Miftah','Naufal','Okta','Putra','Qori','Reza','Satria','Taufik','Umar','Vino','Wawan','Yogi','Zaki','Agus','Bambang','Cahyo','Dewi','Eka','Fitri','Gita','Hana','Intan','Jelita','Kartika','Melati','Novi','Rina','Sari','Tiara','Wulan','Yasmin','Zahra','Aldi','Bintang','Cakra','Damar','Elang','Farhan','Gilang','Hendra','Iqbal','Jamal','Krisna','Leo','Malik','Nabil','Oscar','Pandu','Rafiq','Surya','Teguh','Wira','Yusuf','Zidan'];
    const last = ['Pratama','Saputra','Wijaya','Putra','Putri','Kusuma','Permana','Lestari','Wibowo','Santoso','Utama','Ananda','Nugraha','Ramadhan','Syahputra','Hidayat','Setiawan','Kurniawan','Firmansyah','Maulana','Rahayu','Anggraini','Puspita','Handayani','Wulandari','Saraswati','Damayanti','Safitri','Maharani','Pangestu','Gunawan','Prasetyo','Hermawan','Susanto','Wahyudi','Purnomo','Kusnadi','Halim','Salim','Nugroho','Santika','Wardhana','Prayoga','Setyadi','Hartono'];
    for (let attempt = 0; attempt < 20; attempt++) {
      const firstPick = pick(first), lastPick = pick(last);
      const room = 20 - (firstPick.length + lastPick.length);
      if (room < 1) continue;
      const digits = Math.min(4, room);
      const suffix = Array.from({ length: digits }, () => pick('0123456789')).join('');
      const name = firstPick + lastPick + suffix;
      if (name.length >= 3 && name.length <= 20) return name;
    }
    return 'Rbx' + Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] % 100000).toString().padStart(5, '0').slice(0, 5);
  }

  function generatePassword() {
    const groups = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%'];
    const chars = groups.map(pick);
    const alphabet = groups.join('');
    while (chars.length < 18) chars.push(pick(alphabet));
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomIndex(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  }

  async function fillRoblox(data, shouldStop = () => false) {
    if (location.protocol !== 'https:' || !/(?:^|\\.)roblox\\.com$/i.test(location.hostname)) {
      throw new Error('Buka halaman pendaftaran di https://www.roblox.com terlebih dahulu.');
    }
    const pause = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));
    const specs = [
      ['YearDropdown', data.year, 'Tahun', 'SELECT'],
      ['MonthDropdown', data.month, 'Bulan', 'SELECT'],
      ['DayDropdown', data.day, 'Tanggal', 'SELECT'],
      ['signup-username', data.username, 'Username', 'INPUT'],
      ['signup-password', data.password, 'Password', 'INPUT'],
    ];
    function field(id, tag) {
      const el = document.getElementById(id);
      if (!el || el.tagName !== tag || el.disabled || el.readOnly || !el.getClientRects().length) {
        throw new Error('Formulir belum siap atau strukturnya berubah.');
      }
      return el;
    }
    for (const [id, value, label, tag] of specs) {
      const el = field(id, tag);
      if (tag === 'SELECT' && !Array.from(el.options).some((o) => o.value === value && !o.disabled)) {
        throw new Error(label + ' tidak tersedia pada formulir Roblox.');
      }
    }
    const genderId = data.gender === 'female' ? 'FemaleButton' : data.gender === 'male' ? 'MaleButton' : null;
    const hasGenderButton =
      Boolean(genderId) &&
      (() => {
        const gEl = document.getElementById(genderId);
        return Boolean(gEl && gEl.tagName === 'BUTTON' && !gEl.disabled && gEl.getClientRects().length);
      })();

    function checkCancelled() {
      if (shouldStop()) throw new Error('Pengisian otomatis dihentikan karena user mengedit formulir.');
    }
    async function write(spec) {
      checkCancelled();
      const [id, value, , tag] = spec;
      const el = field(id, tag);
      if (tag === 'INPUT') {
        await typeHumanInput(el, value, shouldStop);
        await sleep(randDelay(140, 260));
        return;
      }
      await glidePointerTo(el);
      const proto = HTMLSelectElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(randDelay(170, 320));
    }
    const birthday = specs.slice(0, 3);
    const birthdayMatches = () =>
      birthday.every(([id, value]) => {
        const el = document.getElementById(id);
        return el && el.value === value;
      });
    async function ensureBirthday() {
      let repaired = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        checkCancelled();
        for (const spec of birthday) {
          const cur = document.getElementById(spec[0]);
          if (!cur || cur.value !== spec[1]) {
            await write(spec);
            repaired = true;
          }
        }
        await pause(400);
        checkCancelled();
        if (birthdayMatches()) {
          await pause(300);
          checkCancelled();
          if (birthdayMatches()) return repaired;
        }
      }
      throw new Error('Tanggal lahir belum lengkap atau berubah kembali.');
    }

    await sleep(randDelay(420, 820));
    await ensureBirthday();
    for (const spec of specs.slice(3)) await write(spec);
    if (hasGenderButton && genderId) {
      checkCancelled();
      const button = field(genderId, 'BUTTON');
      const selected =
        button.getAttribute('aria-pressed') === 'true' ||
        Array.from(button.classList).some((c) => /(^|[-_])(selected|active|checked)($|[-_])/.test(c));
      if (!selected) await humanClickElement(button);
      await sleep(randDelay(180, 340));
    }
    // Cek ulang tanggal lahir bila React late-hydration sempat me-reset dropdown
    if (await ensureBirthday()) {
      await write(['signup-username', '', 'Username', 'INPUT']);
      await write(specs[3]);
    }
    const failed = specs
      .filter(([id, value]) => {
        const el = document.getElementById(id);
        return !el || el.value !== value;
      })
      .map(([, , label]) => label);
    if (failed.length) throw new Error('Belum terisi: ' + failed.join(', '));
    return { filled: 5, gender: Boolean(genderId) };
  }

  // ===== DUKUNGAN FORM ROBLOX V2 MULTI-STEP (Month/Day/Year + Username + Gender -> Continue -> Password -> Add password / Sign up) =====
  const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const fullMonthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];

  function setNativeSelectValue(sel, val) {
    if (!sel) return false;
    try { if (typeof sel.focus === 'function') sel.focus(); } catch {}
    const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    if (desc && desc.set) desc.set.call(sel, val);
    else sel.value = val;
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    try { if (typeof sel.blur === 'function') sel.blur(); } catch {}
    return sel.value === val;
  }

  function setNativeInputValue(el, val) {
    if (!el) return false;
    try { if (typeof el.focus === 'function') el.focus(); } catch {}
    const tracker = el._valueTracker;
    if (tracker && typeof tracker.setValue === 'function') {
      tracker.setValue(el.value === val ? '' : el.value);
    }
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    if (desc && desc.set) desc.set.call(el, val);
    else el.value = val;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('focusout', { bubbles: true }));
    try {
      const lastChar = val && val.length > 0 ? val.slice(-1) : 'Backspace';
      el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: lastChar }));
    } catch {}
    return el.value === val;
  }

  function isElementVisible(el) {
    if (!el || el.isConnected === false) return false;
    const cs = window.getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') return false;
    return el.getClientRects().length > 0;
  }

  function resolveBirthdaySelects() {
    const selects = Array.from(document.querySelectorAll('select'));
    const findByOpt = (val, exclude) =>
      selects.find((s) => {
        if (exclude && exclude.indexOf(s) !== -1) return false;
        return Array.from(s.options || []).some((o) => o.value === val);
      });
    const ySel =
      findByOpt('2000') ||
      findByOpt('2001') ||
      document.querySelector('select#YearDropdown, #YearDropdown select') ||
      selects.find((s) => (s.options || []).length >= 50) ||
      null;
    let mSel =
      findByOpt('Jan', [ySel]) ||
      document.querySelector('select#MonthDropdown, #MonthDropdown select') ||
      null;
    const dSel =
      findByOpt('28', [ySel, mSel]) ||
      findByOpt('01', [ySel, mSel]) ||
      document.querySelector('select#DayDropdown, #DayDropdown select') ||
      selects.find((s) => s !== ySel && s !== mSel && (s.options || []).length >= 28 && (s.options || []).length <= 32) ||
      null;
    if (!mSel) {
      mSel =
        selects.find((s) => s !== ySel && s !== dSel && (s.options || []).length >= 12 && (s.options || []).length <= 13) ||
        null;
    }
    return { mSel, dSel, ySel };
  }

  function selectMonthVal(sel, monthCode) {
    if (!sel) return false;
    if (setNativeSelectValue(sel, monthCode)) return true;
    const mIdx = monthNames.indexOf(monthCode);
    if (mIdx >= 0) {
      const mNum = String(mIdx + 1);
      const mPad = (mIdx + 1 < 10 ? '0' : '') + mNum;
      if (setNativeSelectValue(sel, mPad) || setNativeSelectValue(sel, mNum)) return true;
      const opts = Array.from(sel.options || []);
      const offset = opts.length === 13 ? 1 : 0;
      const targetOpt = opts[mIdx + offset];
      if (targetOpt && targetOpt.value !== '') {
        return setNativeSelectValue(sel, targetOpt.value);
      }
    }
    return false;
  }

  function selectDayVal(sel, dayCode) {
    if (!sel) return false;
    if (setNativeSelectValue(sel, dayCode)) return true;
    const parsedDay = parseInt(dayCode, 10);
    if (!isNaN(parsedDay)) {
      const dNum = String(parsedDay);
      const dPad = (parsedDay < 10 ? '0' : '') + dNum;
      if (setNativeSelectValue(sel, dPad) || setNativeSelectValue(sel, dNum)) return true;
    }
    return false;
  }

  async function selectComboboxByText(triggerEl, candidates) {
    if (!triggerEl) return false;
    try { triggerEl.click(); } catch { return false; }
    await new Promise((r) => setTimeout(r, 140));
    const options = Array.from(document.querySelectorAll('[role="option"], [data-radix-collection-item]'));
    const lowerTargets = candidates.map((c) => String(c).toLowerCase());
    const match = options.find((opt) => {
      const txt = (opt.textContent || '').trim().toLowerCase();
      return lowerTargets.some((t) => txt === t || txt.startsWith(t));
    });
    if (match) {
      match.click();
      await new Promise((r) => setTimeout(r, 120));
      return true;
    }
    try { triggerEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } catch {}
    return false;
  }

  async function applyBirthdayV2(data) {
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const sels = resolveBirthdaySelects();
    if (sels.mSel && sels.dSel && sels.ySel) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const cur = resolveBirthdaySelects();
        await glidePointerTo(cur.mSel);
        const mOk = selectMonthVal(cur.mSel, data.month);
        await pause(randDelay(160, 310));
        await glidePointerTo(cur.dSel);
        const dOk = selectDayVal(cur.dSel, data.day);
        await pause(randDelay(160, 310));
        await glidePointerTo(cur.ySel);
        const yOk = setNativeSelectValue(cur.ySel, data.year);
        await pause(randDelay(260, 440));
        if (mOk && dOk && yOk && cur.mSel.value && cur.dSel.value && cur.ySel.value === data.year) {
          await pause(randDelay(180, 300));
          if (cur.mSel.value && cur.dSel.value && cur.ySel.value === data.year) return true;
        }
      }
    }
    // Fallback jika Radix hanya merender button[role="combobox"] tanpa <select> native
    const combos = Array.from(document.querySelectorAll('button[role="combobox"], [role="combobox"]')).filter(isElementVisible);
    if (combos.length >= 3) {
      const mIdx = Math.max(0, monthNames.indexOf(data.month));
      const mOk = await selectComboboxByText(combos[0], [fullMonthNames[mIdx], monthNames[mIdx], String(mIdx + 1)]);
      const dNum = String(parseInt(data.day, 10) || 12);
      const dOk = await selectComboboxByText(combos[1], [dNum, data.day]);
      const yOk = await selectComboboxByText(combos[2], [data.year]);
      return Boolean(mOk && dOk && yOk);
    }
    return false;
  }

  function getSignupModalScope() {
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]')).filter(isElementVisible);
    for (let i = dialogs.length - 1; i >= 0; i--) {
      if (dialogs[i].querySelector('input, select, [role="combobox"]')) return dialogs[i];
    }
    const v2Form = document.querySelector('form[data-testid="signup-form-v2"], [data-testid="signup-v2-form-panel"]');
    if (v2Form && isElementVisible(v2Form)) return v2Form;
    return document;
  }

  function findV2UsernameInput() {
    const scope = getSignupModalScope();
    const el =
      scope.querySelector('#signup-username, input[name="signupUsername"]') ||
      document.querySelector('#signup-username, input[name="signupUsername"]');
    if (el && !el.disabled && !el.readOnly && isElementVisible(el)) return el;
    const inp = Array.from(scope.querySelectorAll('input[name="username"], input[autocomplete="username"], input[type="text"], input:not([type])')).find(
      (i) => {
        if (i.disabled || i.readOnly || !isElementVisible(i)) return false;
        const lbl = ((i.id || '') + ' ' + (i.name || '') + ' ' + (i.placeholder || '') + ' ' + (i.getAttribute('aria-label') || '')).toLowerCase();
        return !/search|login|signin|email|phone/.test(lbl);
      }
    );
    return inp || null;
  }

  function isInsideHiddenV2Panel2(el) {
    if (!el) return false;
    const p2 =
      (typeof el.closest === 'function' && el.closest('[data-testid="signup-v2-add-auth-method-panel"]')) ||
      document.querySelector('[data-testid="signup-v2-add-auth-method-panel"]');
    if (!p2) return false;
    const p2Hidden = p2.classList.contains('invisible') || p2.getAttribute('aria-hidden') === 'true';
    if (!p2Hidden) return false;
    if (el.id === 'signup-v2-password') return true;
    return typeof p2.contains === 'function' ? p2.contains(el) : false;
  }

  function findV2PasswordInput() {
    const scope = getSignupModalScope();
    const el =
      scope.querySelector('#signup-v2-password, #signup-password, input[name="signupPassword"]') ||
      document.querySelector('#signup-v2-password, #signup-password, input[name="signupPassword"]');
    if (el && !el.disabled && !el.readOnly && isElementVisible(el) && !isInsideHiddenV2Panel2(el)) return el;
    const panel2 = document.querySelector('[data-testid="signup-v2-add-auth-method-panel"]') || scope;
    const pass = Array.from(
      panel2.querySelectorAll('input[type="password"], input[autocomplete="new-password"], input[placeholder*="8 character" i], input[placeholder*="karakter" i]')
    ).find((i) => {
      if (i.disabled || i.readOnly || !isElementVisible(i) || isInsideHiddenV2Panel2(i)) return false;
      const form = i.closest && i.closest('form');
      const fid = ((form && (form.id || (typeof form.getAttribute === 'function' ? form.getAttribute('data-testid') : ''))) || '').toLowerCase();
      return !/login/.test(fid);
    });
    return pass || null;
  }

  function findV2GenderButton(gender) {
    const scope = getSignupModalScope();
    const isMale = gender === 'male';
    const targetRe = isMale
      ? /^(Male|Pria|Laki-laki|Lelaki|ชาย|เพศชาย|Nam|男性|남성|Masculino|Homme|Männlich|Uomo|Мужской|Mężczyzna|Erkek|Man)$/i
      : /^(Female|Wanita|Perempuan|หญิง|เพศหญิง|Nữ|女性|여성|Feminino|Femenino|Femme|Weiblich|Donna|Женский|Kobieta|Kadın|Vrouw)$/i;
    const btn = Array.from(scope.querySelectorAll('button, [role="radio"]')).find((b) => {
      if (b.disabled || !isElementVisible(b)) return false;
      const t = (b.textContent || '').trim();
      const al = (b.getAttribute('aria-label') || '').trim();
      return targetRe.test(t) || targetRe.test(al);
    });
    return btn || scope.querySelector(isMale ? '#MaleButton' : '#FemaleButton') || document.querySelector(isMale ? '#MaleButton' : '#FemaleButton');
  }

  const singleStepSubmitTextRe = /^(Sign Up|Create Account|Buat akun|Daftar|ลงทะเบียน|สมัครสมาชิก|สร้างบัญชี|Đăng ký|Tạo tài khoản|Cadastrar-se|Cadastre-se|Criar conta|Criar uma conta|Regístrate|Registrarse|Crear cuenta|S'inscrire|Créer un compte|Registrieren|Konto erstellen|Registrati|Crea un account|新規登録|アカウントを作成|회원가입|계정 만들기|注册|创建账号|註冊|建立帳號|Регистрация|Создать аккаунт|Zarejestruj się|Utwórz konto|Kaydol|Hesap oluştur|Aanmelden|Account aanmaken)$/i;

  function findSingleStepModalSubmitButton() {
    const scope = getSignupModalScope();
    const direct = scope.querySelector('#signup-button') || document.querySelector('#signup-button');
    if (direct && isElementVisible(direct)) return direct;
    const byText = Array.from(scope.querySelectorAll('button')).find(
      (b) => isElementVisible(b) && singleStepSubmitTextRe.test((b.textContent || '').trim())
    );
    if (byText) return byText;
    const sub = scope.querySelector('button[type="submit"]');
    return sub && isElementVisible(sub) ? sub : null;
  }

  function findV2ContinueButton() {
    const scope = getSignupModalScope();
    const direct = scope.querySelector('button[aria-label="Continue"], button[aria-label="Continuar"]');
    if (direct && isElementVisible(direct)) return direct;
    const textCont = Array.from(scope.querySelectorAll('button')).find((b) => {
      if (!isElementVisible(b)) return false;
      return /^(Continue|Next|Lanjutkan|Teruskan|ดำเนินการต่อ|ถัดไป|Tiếp tục|Continuar|Avançar|Prosseguir|Próximo|Continuer|Weiter|Continua|次へ|続行|계속|계속하기|继续|繼續|Продолжить|Kontynuuj|Devam|Devam Et|Doorgaan)$/i.test(
        String(b.textContent || '').replace(/\\s+/g, ' ').trim()
      );
    });
    if (textCont) return textCont;
    // Jika input Password sudah benar-benar tampil bersamaan dengan Username (modal Create account 1-langkah),
    // jangan pernah menganggap tombol Create account sebagai tombol Continue V2 2-langkah!
    if (findV2UsernameInput() && findV2PasswordInput()) return null;
    const v2Sub = scope.querySelector('form[data-testid="signup-form-v2"] button[type="submit"]');
    if (v2Sub && isElementVisible(v2Sub) && !singleStepSubmitTextRe.test(String(v2Sub.textContent || '').replace(/\\s+/g, ' ').trim())) {
      return v2Sub;
    }
    return null;
  }

  function isV2Step2Active() {
    const panel2 = document.querySelector('[data-testid="signup-v2-add-auth-method-panel"]');
    if (panel2) {
      const panel2Hidden =
        panel2.classList.contains('invisible') || panel2.getAttribute('aria-hidden') === 'true';
      if (!panel2Hidden) return true;
      const passCheck = findV2PasswordInput();
      if (!passCheck || (typeof panel2.contains === 'function' && panel2.contains(passCheck))) {
        return false;
      }
      if (findV2UsernameInput()) return false;
      return !findV2ContinueButton();
    }
    const passEl = findV2PasswordInput();
    if (!passEl) return false;
    if (findV2UsernameInput()) return false;
    return !findV2ContinueButton();
  }

  function findV2AddPasswordButton() {
    const addPassRe = /^(Add password|Tambahkan kata sandi|Tambah kata sandi|เพิ่มรหัสผ่าน|Thêm mật khẩu|Adicionar senha|Adicionar uma senha|Definir senha|Añadir contraseña|Agregar contraseña|Ajouter un mot de passe|Passwort hinzufügen|Aggiungi password|パスワードを追加|비밀번호 추가|添加密码|Добавить пароль|Dodaj hasło|Şifre ekle)$/i;
    const nonPassRe = /passkey|kunci\\s*sandi|chave\\s*de\\s*acesso|google|apple|back|kembali|show|hide/i;
    const normTxt = (el) => String((el && el.textContent) || '').replace(/\\s+/g, ' ').trim();
    const isAddPass = (b) =>
      Boolean(b && isElementVisible(b)) &&
      (addPassRe.test(normTxt(b)) || addPassRe.test(String(b.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim()));

    const directList = Array.from(
      document.querySelectorAll(
        'button[aria-label="Add password"], button[aria-label="Adicionar senha"], button[aria-label="Adicionar uma senha"], form[data-testid="add-auth-method-page"] button[type="submit"], [data-testid="password-auth-method"] button[type="submit"]'
      )
    ).filter(isElementVisible);
    const directMatch = directList.find(isAddPass) || directList.find((b) => !nonPassRe.test(normTxt(b)));
    if (directMatch) return directMatch;

    const passEl = findV2PasswordInput();
    const passForm = passEl && passEl.closest ? passEl.closest('form') : null;
    if (passForm) {
      const formBtns = Array.from(passForm.querySelectorAll('button, [role="button"], input[type="submit"]')).filter(isElementVisible);
      const formAddPass = formBtns.find(isAddPass);
      if (formAddPass) return formAddPass;
      const formSubmit = formBtns.find((b) => {
        const isSub =
          (b.tagName === 'BUTTON' && (b.type === 'submit' || b.getAttribute('type') === 'submit')) ||
          (b.tagName === 'INPUT' && b.type === 'submit');
        return isSub && !nonPassRe.test(normTxt(b));
      });
      if (formSubmit) return formSubmit;
    }

    const rawPanel2 = document.querySelector(
      '[data-testid="signup-v2-add-auth-method-panel"], form[data-testid="add-auth-method-page"], [data-testid="password-auth-method"]'
    );
    const panel2 = rawPanel2 && isElementVisible(rawPanel2) ? rawPanel2 : getSignupModalScope();
    const btns = Array.from(panel2.querySelectorAll('button, [role="button"]')).filter(isElementVisible);
    const addPassBtn = btns.find(isAddPass);
    if (addPassBtn) return addPassBtn;

    const docAddPass = Array.from(document.querySelectorAll('button, [role="button"]')).find(isAddPass);
    if (docAddPass) return docAddPass;

    let passTop = -1;
    try {
      if (passEl && typeof passEl.getBoundingClientRect === 'function') {
        const pr = passEl.getBoundingClientRect();
        if (pr && pr.height > 0) passTop = pr.top;
      }
    } catch {}
    return (
      btns.find((b) => {
        if (b.closest && b.closest('header, nav, [role="heading"]')) return false;
        if (!singleStepSubmitTextRe.test(normTxt(b))) return false;
        if (passTop >= 0 && typeof b.getBoundingClientRect === 'function') {
          try {
            const br = b.getBoundingClientRect();
            if (br && br.height > 0 && br.top < passTop) return false;
          } catch {}
        }
        return true;
      }) || null
    );
  }

  function hasV2BirthdayError() {
    const u = findV2UsernameInput();
    const scope =
      document.querySelector('[data-testid="signup-v2-form-panel"]') ||
      (u && u.closest && u.closest('form')) ||
      document.body;
    const txt = (scope && scope.textContent) || '';
    return /Birthday must be set first|Tanggal lahir harus diisi|ต้องตั้งค่าวันเกิด|กรุณาระบุวันเกิด/i.test(txt);
  }

  function hasV2UsernameError() {
    const u = findV2UsernameInput();
    if (!u) return false;
    if (u.getAttribute('aria-invalid') === 'true') return true;
    const scope =
      document.querySelector('[data-testid="signup-v2-form-panel"]') ||
      (u.closest && u.closest('form')) ||
      (u.parentElement && u.parentElement.parentElement) ||
      document;
    const txt = (scope && scope.textContent) || '';
    return /already (been )?(taken|in use)|not appropriate|not available|username (is )?invalid|3 to 20 characters|may only contain|sudah digunakan|sudah dipakai|tidak sesuai/i.test(
      txt
    );
  }

  function isChallengeVisibleQuick() {
    const frame = document.querySelector('iframe[src*="arkose"], iframe[src*="funcaptcha"], iframe[title*="verification" i], iframe[title*="challenge" i]');
    return Boolean(frame && isElementVisible(frame));
  }

  async function runV2MultiStepFlow(data, shouldStop, notice) {
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    let activeUsername = data.username;
    let mutations = 0;

    if (document.documentElement && document.documentElement.dataset) {
      document.documentElement.dataset.rageV2Mode = '1';
      document.documentElement.dataset.rageActiveUsername = activeUsername;
    }

    // Step 1: Birthday + Username + Gender -> Continue
    if (!isV2Step2Active()) {
      await pause(randDelay(420, 820));
      if (shouldStop()) return;
      const bdayOk = await applyBirthdayV2(data);
      if (shouldStop()) return;
      const uEl = findV2UsernameInput();
      if (!uEl) throw new Error('Input Username V2 tidak ditemukan.');
      await typeHumanInput(uEl, activeUsername, shouldStop);
      if (shouldStop()) return;
      await pause(randDelay(180, 340));

      const gBtn = findV2GenderButton(data.gender);
      if (gBtn) {
        const selected =
          gBtn.getAttribute('aria-pressed') === 'true' ||
          Array.from(gBtn.classList).some((c) => /(^|[-_])(selected|active|checked)($|[-_])/.test(c));
        if (!selected) await humanClickElement(gBtn);
        await pause(randDelay(220, 420));
      }
      notice('RAGE Autofill V2 Step 1 terisi (' + activeUsername + '). Menunggu tombol Continue...');

      // Tunggu tombol Continue aktif, regenerasi username jika ditolak, lalu klik Continue
      let contClicked = false;
      for (let tick = 0; tick < 80; tick++) {
        if (shouldStop()) return;
        if (isV2Step2Active()) break;

        if (hasV2BirthdayError() || (!bdayOk && tick === 4)) {
          await applyBirthdayV2(data);
        }
        if (hasV2UsernameError() && mutations < 12) {
          mutations++;
          activeUsername = generateUsername();
          if (document.documentElement && document.documentElement.dataset) {
            document.documentElement.dataset.rageActiveUsername = activeUsername;
          }
          const curU = findV2UsernameInput();
          if (curU) {
            await typeHumanInput(curU, activeUsername, shouldStop);
          }
          try {
            void chrome.runtime.sendMessage({
              type: 'rage-username-mutated',
              candidateId: (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.rageCandidateId) || '',
              username: activeUsername,
            });
          } catch {}
          await pause(randDelay(480, 760));
          continue;
        }

        const contBtn = findV2ContinueButton();
        if (contBtn && !contBtn.disabled && !contClicked) {
          contClicked = true;
          await pause(randDelay(280, 560));
          const latestCont = findV2ContinueButton();
          if (latestCont && !latestCont.disabled) {
            await humanClickElement(latestCont);
          }
          // Tunggu transisi Step 2 maksimal 3 detik sebelum izinkan klik ulang bila belum pindah
          for (let w = 0; w < 15; w++) {
            await pause(200);
            if (isV2Step2Active()) break;
          }
          if (isV2Step2Active()) break;
          contClicked = false;
          continue;
        }

        // Jika Continue masih disabled setelah ~4 detik tanpa error, picu ulang validasi React
        if ((tick === 14 || tick === 32) && contBtn && contBtn.disabled && !hasV2UsernameError()) {
          const curU = findV2UsernameInput();
          if (curU) {
            const nudge = activeUsername.length >= 20 ? activeUsername.slice(0, 19) + '1' : activeUsername + '1';
            setNativeInputValue(curU, nudge);
            await pause(140);
            setNativeInputValue(curU, activeUsername);
          }
        }
        await pause(250);
      }
    }

    // Step 2: Password -> signup-submit -> Add password / Sign up
    for (let w = 0; w < 40; w++) {
      if (shouldStop()) return;
      if (isV2Step2Active() && findV2PasswordInput()) break;
      await pause(200);
    }
    const passEl = findV2PasswordInput();
    if (!passEl) {
      throw new Error('Step 2 Password V2 belum muncul.');
    }
    await pause(randDelay(240, 480));
    await typeHumanInput(passEl, data.password, shouldStop);
    if (shouldStop()) return;
    await pause(randDelay(220, 420));
    if (passEl.value !== data.password) {
      setNativeInputValue(passEl, data.password);
      await pause(180);
    }
    notice('RAGE Autofill V2 Step 2 terisi (' + activeUsername + '). Menunggu tombol Sign Up...');

    for (let tick = 0; tick < 80; tick++) {
      if (shouldStop()) return;
      if (isChallengeVisibleQuick()) {
        await pause(500);
        continue;
      }
      const addBtn = findV2AddPasswordButton();
      if (addBtn && !addBtn.disabled) {
        const cid =
          (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.rageCandidateId) || '';
        try {
          await chrome.runtime.sendMessage({
            type: 'signup-submit',
            candidateId: cid,
            username: activeUsername,
            password: data.password,
          });
        } catch {}
        if (document.documentElement && document.documentElement.dataset) {
          document.documentElement.dataset.rageV2Submitted = '1';
        }
        await pause(randDelay(320, 640));
        const latestBtn = findV2AddPasswordButton();
        if (latestBtn && !latestBtn.disabled && !isChallengeVisibleQuick()) {
          await humanClickElement(latestBtn);
          notice('Sign Up V2 diklik otomatis (' + activeUsername + '). Menunggu verifikasi / CAPTCHA...');
          return;
        }
      }
      if ((tick === 16 || tick === 36) && addBtn && addBtn.disabled) {
        const curP = findV2PasswordInput();
        if (curP) {
          setNativeInputValue(curP, data.password + 'x');
          await pause(140);
          setNativeInputValue(curP, data.password);
        }
      }
      await pause(250);
    }
  }

  async function runSingleStepModalFlow(data, shouldStop, notice) {
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    let activeUsername = data.username;
    let mutations = 0;

    if (document.documentElement && document.documentElement.dataset) {
      document.documentElement.dataset.rageV2Mode = '1';
      document.documentElement.dataset.rageActiveUsername = activeUsername;
    }

    await pause(randDelay(360, 740));
    if (shouldStop()) return;
    const bdayOk = await applyBirthdayV2(data);
    if (shouldStop()) return;

    const uEl = findV2UsernameInput();
    if (!uEl) throw new Error('Input Username modal tidak ditemukan.');
    await typeHumanInput(uEl, activeUsername, shouldStop);
    if (shouldStop()) return;
    await pause(randDelay(180, 340));

    const pEl = findV2PasswordInput();
    if (!pEl) throw new Error('Input Password modal tidak ditemukan.');
    await typeHumanInput(pEl, data.password, shouldStop);
    if (shouldStop()) return;
    await pause(randDelay(180, 340));
    if (pEl.value !== data.password) {
      setNativeInputValue(pEl, data.password);
      await pause(150);
    }

    const gBtn = findV2GenderButton(data.gender);
    if (gBtn) {
      const selected =
        gBtn.getAttribute('aria-pressed') === 'true' ||
        gBtn.getAttribute('aria-checked') === 'true' ||
        Array.from(gBtn.classList).some((c) => /(^|[-_])(selected|active|checked)($|[-_])/.test(c));
      if (!selected) await humanClickElement(gBtn);
      await pause(randDelay(220, 400));
    }
    notice('RAGE Autofill terisi (' + activeUsername + '). Menunggu tombol Create account...');

    for (let tick = 0; tick < 80; tick++) {
      if (shouldStop()) return;
      if (isChallengeVisibleQuick()) {
        await pause(500);
        continue;
      }
      if (hasV2BirthdayError() || (!bdayOk && tick === 4)) {
        await applyBirthdayV2(data);
      }
      if (hasV2UsernameError() && mutations < 12) {
        mutations++;
        activeUsername = generateUsername();
        if (document.documentElement && document.documentElement.dataset) {
          document.documentElement.dataset.rageActiveUsername = activeUsername;
        }
        const curU = findV2UsernameInput();
        if (curU) await typeHumanInput(curU, activeUsername, shouldStop);
        try {
          void chrome.runtime.sendMessage({
            type: 'rage-username-mutated',
            candidateId: (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.rageCandidateId) || '',
            username: activeUsername,
          });
        } catch {}
        await pause(randDelay(460, 740));
        continue;
      }

      const subBtn = findSingleStepModalSubmitButton();
      if (subBtn && !subBtn.disabled) {
        const cid =
          (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.rageCandidateId) || '';
        try {
          await chrome.runtime.sendMessage({
            type: 'signup-submit',
            candidateId: cid,
            username: activeUsername,
            password: data.password,
          });
        } catch {}
        if (document.documentElement && document.documentElement.dataset) {
          document.documentElement.dataset.rageV2Submitted = '1';
        }
        await pause(randDelay(320, 640));
        const latestBtn = findSingleStepModalSubmitButton();
        if (latestBtn && !latestBtn.disabled && !isChallengeVisibleQuick()) {
          await humanClickElement(latestBtn);
          notice('Create account diklik otomatis (' + activeUsername + '). Menunggu verifikasi...');
          return;
        }
      }

      if ((tick === 16 || tick === 36) && subBtn && subBtn.disabled && !hasV2UsernameError()) {
        const curU = findV2UsernameInput();
        const curP = findV2PasswordInput();
        if (curU) {
          const nudge = activeUsername.length >= 20 ? activeUsername.slice(0, 19) + '1' : activeUsername + '1';
          setNativeInputValue(curU, nudge);
          await pause(120);
          setNativeInputValue(curU, activeUsername);
        }
        if (curP) {
          setNativeInputValue(curP, data.password + 'x');
          await pause(120);
          setNativeInputValue(curP, data.password);
        }
      }
      await pause(250);
    }
  }

  function startAutofill() {
    if (location.protocol !== 'https:' || !/(?:^|\\.)roblox\\.com$/i.test(location.hostname)) return;
    const isSignupPage =
      /^\\/(?:[a-z]{2}(?:-[a-z0-9]{2,6})?\\/?)?$/i.test(location.pathname) ||
      /CreateAccount|signup/i.test(location.pathname);
    if (!isSignupPage) return;

    const ids = ['YearDropdown', 'MonthDropdown', 'DayDropdown', 'signup-username', 'signup-password'];
    let done = false, busy = false, edited = false;
    let observer, poll, timeout;

    const interaction = (event) => {
      if (
        event.isTrusted &&
        event.target &&
        (ids.includes(event.target.id) ||
          event.target.id === 'signup-v2-password' ||
          event.target.name === 'signupUsername' ||
          event.target.name === 'signupPassword' ||
          event.target.type === 'password' ||
          (event.target.closest && event.target.closest('.gender-button')))
      ) {
        edited = true;
        if (!busy) stop();
      }
    };
    function stop() {
      done = true;
      if (observer) observer.disconnect();
      clearInterval(poll);
      clearTimeout(timeout);
      document.removeEventListener('input', interaction, true);
      document.removeEventListener('change', interaction, true);
      document.removeEventListener('click', interaction, true);
    }
    function notice(message) {
      let el = document.getElementById('roblox-autofill-notice');
      if (!el) {
        el = document.createElement('div');
        el.id = 'roblox-autofill-notice';
        el.setAttribute('role', 'status');
        el.style.cssText =
          'position:fixed;bottom:16px;right:16px;z-index:2147483647;max-width:340px;padding:12px 16px;background:#172237;color:#e3ecff;border:1px solid #5b78a9;border-radius:10px;font:13px/1.5 system-ui;box-shadow:0 4px 20px #0005;pointer-events:none';
        document.body.appendChild(el);
      }
      el.textContent = message;
      setTimeout(() => { try { el.remove(); } catch {} }, 10000);
    }
    function fieldsReadyV1() {
      const fields = ids.map((id) => document.getElementById(id));
      if (!fields.every((el) => el && !el.disabled && !el.readOnly && el.getClientRects().length)) return null;
      if (!fields.slice(0, 3).every((el) => el.tagName === 'SELECT' && el.options.length > 1)) return null;
      return fields;
    }
    function hasBirthdayControls() {
      const sels = resolveBirthdaySelects();
      if (sels.mSel && sels.dSel && sels.ySel) return true;
      const scope = getSignupModalScope();
      return Array.from(scope.querySelectorAll('button[role="combobox"], [role="combobox"]')).filter(isElementVisible).length >= 3;
    }
    function isSingleStepModalReady() {
      const uEl = findV2UsernameInput();
      const pEl = findV2PasswordInput();
      const subBtn = findSingleStepModalSubmitButton();
      return Boolean(uEl && pEl && subBtn && hasBirthdayControls());
    }
    function isV2Ready() {
      if (isV2Step2Active() && findV2PasswordInput()) return true;
      const uEl = findV2UsernameInput();
      const contBtn = findV2ContinueButton();
      if (!uEl || !contBtn) return false;
      return hasBirthdayControls();
    }
    let landingCtaClicks = 0;
    let lastLandingCtaAt = 0;
    function tryClickLandingCreateAccountBtn() {
      if (landingCtaClicks >= 3 || Date.now() - lastLandingCtaAt < 2200) return false;
      if (findV2UsernameInput() || findV2PasswordInput()) return false;
      const openDialog = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]')).find(
        (d) => isElementVisible(d) && d.querySelector('input, select, [role="combobox"]')
      );
      if (openDialog) return false;
      const cta = Array.from(document.querySelectorAll('button, a[role="button"], a')).find((el) => {
        if (!isElementVisible(el) || el.disabled) return false;
        if (el.closest && el.closest('[role="dialog"], [aria-modal="true"]')) return false;
        const txt = (el.textContent || '').trim();
        const aria = (el.getAttribute('aria-label') || '').trim();
        if (/sign\\s*in|log\\s*in|masuk|download|unduh/i.test(txt)) return false;
        return singleStepSubmitTextRe.test(txt) || singleStepSubmitTextRe.test(aria);
      });
      if (!cta) return false;
      landingCtaClicks++;
      lastLandingCtaAt = Date.now();
      try { cta.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch {}
      try { cta.click(); } catch {}
      return true;
    }

    async function loadSignupData() {
      const rageResp = await chrome.runtime.sendMessage({ type: 'rage-get-target' }).catch(() => null);
      const t = rageResp && rageResp.target;
      if (t && t.username && t.password) {
        const dayNum = String(t.birthDay || '12').padStart(2, '0');
        const genderVal =
          String(t.gender || '').toUpperCase() === 'FEMALE'
            ? 'female'
            : String(t.gender || '').toUpperCase() === 'MALE'
              ? 'male'
              : generateGender();
        if (document.documentElement && document.documentElement.dataset) {
          document.documentElement.dataset.rageCandidateId = String(t.candidateId || '');
        }
        return {
          year: String(t.birthYear || '2000'),
          month: String(t.birthMonth || 'Jan'),
          day: dayNum,
          username: String(t.username),
          password: String(t.password),
          gender: genderVal,
        };
      }
      const [year, month, day] = generateBirthday().split('-');
      return {
        year,
        month: monthNames[Number(month) - 1],
        day,
        username: generateUsername(),
        password: generatePassword(),
        gender: generateGender(),
      };
    }

    async function attempt() {
      if (done || busy || edited) return;
      const v1Fields = fieldsReadyV1();
      const singleStepModal = !v1Fields && isSingleStepModalReady();
      const v2Ready = !v1Fields && !singleStepModal && isV2Ready();
      if (!v1Fields && !singleStepModal && !v2Ready) {
        tryClickLandingCreateAccountBtn();
        return;
      }

      if (v1Fields && v1Fields.some((el) => el.value !== '')) {
        stop();
        return;
      }
      if (singleStepModal) {
        const uEl = findV2UsernameInput();
        const pEl = findV2PasswordInput();
        if (uEl && uEl.value !== '' && pEl && pEl.value !== '') {
          stop();
          return;
        }
      }
      if (v2Ready) {
        const uEl = findV2UsernameInput();
        const pEl = findV2PasswordInput();
        if (!isV2Step2Active() && uEl && uEl.value !== '') {
          stop();
          return;
        }
        if (isV2Step2Active() && pEl && pEl.value !== '') {
          stop();
          return;
        }
      }

      busy = true;
      let data;
      try {
        data = await loadSignupData();
        if (edited) return;
        if (v1Fields) {
          const current = fieldsReadyV1();
          if (!current || current.some((el) => el.value !== '')) return;
          await fillRoblox(data, () => edited);
          notice('RAGE Autofill V1 terisi (' + data.username + '). Menunggu Sign Up otomatis...');
        } else if (singleStepModal) {
          await runSingleStepModalFlow(data, () => edited, notice);
        } else {
          await runV2MultiStepFlow(data, () => edited, notice);
        }
      } catch {
        if (!edited) notice('Pengisian otomatis belum lengkap. Mencoba ulang...');
      } finally {
        if (data) data.password = '';
        stop();
      }
    }

    document.addEventListener('input', interaction, true);
    document.addEventListener('change', interaction, true);
    document.addEventListener('click', interaction, true);
    observer = new MutationObserver(() => { void attempt(); });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    poll = setInterval(() => { void attempt(); }, 500);
    timeout = setTimeout(stop, 60000);
    void attempt();
  }

  startAutofill();
})();
`;

  const resultTrackerJs = `(() => {
  const DEFAULT_SIGNUP_URL = ${JSON.stringify(initialSignupUrl)};
  async function getConfiguredSignupUrl() {
    try {
      const st = await chrome.storage.local.get('rageSignupUrl');
      if (st && (st.rageSignupUrl === 'https://www.roblox.com/' || st.rageSignupUrl === 'https://www.roblox.com/CreateAccount')) {
        return st.rageSignupUrl;
      }
    } catch {}
    return DEFAULT_SIGNUP_URL;
  }
  'use strict';
  if (/(?:^|\\.)roblox\\.cn$/i.test(location.hostname)) return;

  let checking = false, stopped = false, polls = 0, timer, clicked = false, clickPoll = null, watchUntil = 0, retries = 0;
  let modalTryAgainHits = 0;
  const firstNames = ['Ardi','Dimas','Raka','Bima','Fajar','Rizki','Nanda','Bayu','Dian','Maya','Nadia','Rani','Tara','Laras','Sinta','Alya','Andi','Budi','Candra','Dedi','Eko','Fikri','Galang','Hadi','Ilham','Joko','Kurnia','Luthfi','Miftah','Naufal','Okta','Putra','Qori','Reza','Satria','Taufik','Umar','Vino','Wawan','Yogi','Zaki','Agus','Cahyo','Dewi','Fitri','Gita','Hana','Intan','Kartika','Melati','Novi','Rina','Sari','Tiara','Wulan','Yasmin','Zahra','Aldi','Bintang','Damar','Elang','Farhan','Gilang','Hendra','Iqbal','Krisna','Leo','Malik','Nabil','Oscar','Pandu','Rafiq','Surya','Teguh','Wira','Yusuf','Zidan'];
  const lastNames = ['Pratama','Saputra','Wijaya','Putra','Putri','Kusuma','Permana','Lestari','Wibowo','Santoso','Utama','Ananda','Nugraha','Ramadhan','Syahputra','Hidayat','Setiawan','Kurniawan','Firmansyah','Maulana','Rahayu','Anggraini','Puspita','Handayani','Wulandari','Saraswati','Damayanti','Safitri','Maharani','Pangestu','Gunawan','Prasetyo','Hermawan','Susanto','Wahyudi','Purnomo','Kusnadi','Halim','Salim','Nugroho','Santika','Wardhana','Prayoga','Setyadi','Hartono'];

  function notice(message) {
    let node = document.getElementById('roblox-result-notice');
    if (!node) {
      node = document.createElement('div');
      node.id = 'roblox-result-notice';
      node.setAttribute('role', 'status');
      node.style.cssText =
        'position:fixed;bottom:18px;right:18px;z-index:2147483647;max-width:380px;padding:14px 16px;background:#172237;color:#fff;border:1px solid #9dbbff;border-radius:10px;font:13px/1.5 system-ui;box-shadow:0 4px 20px #0006';
      document.body.appendChild(node);
    }
    node.textContent = message;
  }

  function currentCandidateId() {
    return (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.rageCandidateId) || '';
  }

  function isV2Submitted() {
    return Boolean(document.documentElement && document.documentElement.dataset && document.documentElement.dataset.rageV2Submitted === '1');
  }

  function isV2Mode() {
    return Boolean(document.documentElement && document.documentElement.dataset && document.documentElement.dataset.rageV2Mode === '1');
  }

  function hasVisibleSignupUsername() {
    const direct = document.querySelector('#signup-username, input[name="signupUsername"]');
    if (direct) {
      const cs = window.getComputedStyle(direct);
      if (cs.visibility !== 'hidden' && cs.display !== 'none' && direct.getClientRects().length > 0) return true;
    }
    const dlg = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]')).find((d) => {
      const cs = window.getComputedStyle(d);
      return cs.visibility !== 'hidden' && cs.display !== 'none' && d.getClientRects().length > 0;
    });
    if (dlg) {
      const inp = dlg.querySelector('input[type="text"], input[name="username"], input[autocomplete="username"], input[type="password"]');
      if (inp && inp.getClientRects().length > 0) return true;
    }
    return false;
  }

  async function check() {
    if (checking || stopped || watchChallenge()) return;
    if (!clicked && !isV2Submitted() && hasVisibleSignupUsername()) return;
    checking = true;
    try {
      const result = await chrome.runtime.sendMessage({ type: 'finish-signup' });
      if (result && result.state === 'saved') {
        stopped = true;
        clearInterval(timer);
        if (result.continueLoop) {
          notice('Akun ' + (result.username || '') + ' tersimpan ke RAGE! Sesi lokal dibersihkan (tanpa logout server), lanjut akun berikutnya...');
          setTimeout(() => { void getConfiguredSignupUrl().then((u) => location.assign(u)); }, 600);
        } else {
          notice('Akun ' + (result.username || '') + ' tersimpan ke RAGE! Sesi lokal dibersihkan. Batch selesai / menunggu target baru.');
        }
      } else if (result && result.state === 'error') {
        stopped = true;
        clearInterval(timer);
        notice(result.message || 'Gagal verifikasi akun.');
      } else if (result && result.state === 'idle') {
        stopped = true;
        clearInterval(timer);
      } else if (++polls >= 60) {
        stopped = true;
        clearInterval(timer);
        notice('Login belum terkonfirmasi dalam batas waktu.');
      }
    } catch {
      stopped = true;
      clearInterval(timer);
    } finally {
      checking = false;
    }
  }

  function start() {
    stopped = false;
    polls = 0;
    clearInterval(timer);
    timer = setInterval(check, 1200);
    void check();
  }

  function pick(values) {
    const limit = 4294967296 - (4294967296 % values.length);
    let value;
    do { value = crypto.getRandomValues(new Uint32Array(1))[0]; } while (value >= limit);
    return values[value % values.length];
  }
  function generateUsername() {
    for (let attempt = 0; attempt < 20; attempt++) {
      const first = pick(firstNames), last = pick(lastNames);
      const room = 20 - (first.length + last.length);
      if (room < 1) continue;
      const digits = Math.min(4, room);
      const suffix = Array.from({ length: digits }, () => pick('0123456789'.split(''))).join('');
      const name = first + last + suffix;
      if (name.length >= 3 && name.length <= 20) return name;
    }
    return 'Rbx' + Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] % 100000).toString().padStart(5, '0').slice(0, 5);
  }

  function usernameError() {
    const input = document.getElementById('signup-username');
    if (!input) return false;
    if (input.getAttribute('aria-invalid') === 'true') return true;
    const scope = (input.closest('div') && input.closest('div').parentElement) || document;
    const nodes = scope.querySelectorAll('p,span,label,small,[role="alert"],[class*="error" i],[class*="invalid" i]');
    for (const node of nodes) {
      const text = (node.textContent || '').trim();
      if (text.length > 120) continue;
      if (/not appropriate|not available|already (been )?taken|already in use|in use|username (is )?invalid|3 to 20 characters|characters long|may only contain|tidak sesuai|sudah digunakan|sudah dipakai|terlalu panjang/i.test(text)) {
        return true;
      }
    }
    return false;
  }

  async function replaceUsername() {
    const input = document.getElementById('signup-username');
    if (!input) return false;
    const nextName = generateUsername();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 120));
    setter.call(input, nextName);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('focusout', { bubbles: true }));
    try {
      void chrome.runtime.sendMessage({
        type: 'rage-username-mutated',
        candidateId: currentCandidateId(),
        username: nextName,
      });
    } catch {}
    return true;
  }

  function autoClickSignup() {
    if (stopped || clicked) return;
    if (watchChallenge()) return;
    const button = document.getElementById('signup-button');
    const uEl = document.getElementById('signup-username');
    const pEl = document.getElementById('signup-password');
    const username = uEl ? uEl.value.trim() : '';
    const password = pEl ? pEl.value : '';
    if (!username || !password) return;
    if (usernameError()) {
      if (++retries > 15) {
        notice('Username terus ditolak Roblox. Mengganti kandidat...');
        return;
      }
      void replaceUsername().then(() => { watchUntil = Date.now() + 30000; });
      return;
    }
    if (!button || button.disabled) return;
    clicked = true;
    if (clickPoll) { clearInterval(clickPoll); clickPoll = null; }
    void chrome.runtime.sendMessage({
      type: 'signup-submit',
      candidateId: currentCandidateId(),
      username,
      password,
    }).then((result) => {
      if (result && result.state === 'pending') start();
      if (watchChallenge()) { clicked = false; return; }
      button.click();
      if (!watchChallenge()) notice('Sign Up diklik otomatis (' + username + '). Menunggu verifikasi RAGE...');
    }).catch(() => {
      clicked = false;
    });
  }

  function armAutoClick() {
    if (clickPoll || clicked) return;
    watchUntil = Date.now() + 30000;
    clickPoll = setInterval(autoClickSignup, 500);
    void autoClickSignup();
  }

  let waitingForChallenge = false;
  const challengeText = /verifying\\s+browser|verify you[’']?re human|press and hold|hold the button|\\bstart\\s+puzzle\\b|please\\s+solve\\s+this\\s+challenge/i;
  const challengeFrame = /(?:^|[\\s_-])(?:captcha|arkose|verification|challenge)(?:$|[\\s_-])/i;
  function visible(el) {
    if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const rect = el.getBoundingClientRect();
    const style = el.ownerDocument.defaultView.getComputedStyle(el);
    return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  }
  function documentHasChallenge(doc, depth = 0) {
    for (const el of doc.querySelectorAll('div,section,span,p,h1,h2,h3,button,a,[role="button"]')) {
      if (el.id === 'roblox-result-notice' || el.closest('#roblox-result-notice')) continue;
      const text = (el.innerText || '').trim();
      if (text.length <= 200 && challengeText.test(text) && visible(el)) return true;
    }
    if (depth < 4) {
      for (const frame of doc.querySelectorAll('iframe')) {
        if (!visible(frame)) continue;
        if (challengeText.test(frame.title || '')) return true;
        const rect = frame.getBoundingClientRect();
        const label = [frame.title, frame.id, frame.name, frame.getAttribute('aria-label')].filter(Boolean).join(' ');
        if (rect.width >= 160 && rect.height >= 100 && challengeFrame.test(label)) return true;
        try {
          if (frame.contentDocument && documentHasChallenge(frame.contentDocument, depth + 1)) return true;
        } catch {}
      }
    }
    return false;
  }
  function challengeVisible() {
    const isSignup =
      /^\\/(?:[a-z]{2}(?:-[a-z0-9]{2,6})?\\/?)?$/i.test(location.pathname) ||
      /CreateAccount/i.test(location.pathname);
    if (!isSignup) return false;
    return documentHasChallenge(document);
  }
  function watchChallenge() {
    if (!challengeVisible()) {
      if (waitingForChallenge) {
        waitingForChallenge = false;
        watchUntil = Date.now() + 30000;
        const n = document.getElementById('roblox-result-notice');
        if (n) n.remove();
      }
      return false;
    }
    if (!waitingForChallenge) {
      waitingForChallenge = true;
      polls = 0;
      notice('Menunggu penyelesaian CAPTCHA Roblox...');
    }
    return true;
  }

  // Deteksi modal fatal server error -> lapor RAGE & reload dengan IP baru tanpa tutup Chrome
  // PENTING: JANGAN pernah memicu reset / clearLocalSession saat dialog verifikasi manusia sedang tampil!
  setInterval(() => {
    if (stopped || /\\/home/i.test(location.pathname)) return;
    if (watchChallenge()) {
      modalTryAgainHits = 0;
      return;
    }
    try {
      const modals = document.querySelectorAll('[role="dialog"], [aria-modal="true"], [role="alert"], [id*="modal"], [class*="modal"], [data-testid="signup-v2-add-auth-method-panel"], form[data-testid="add-auth-method-page"], [data-testid="password-auth-method"], #signup-error-message, .text-error');
      let txt = '';
      for (let i = 0; i < modals.length && i < 15; i++) {
        txt += ' ' + (modals[i].textContent || '');
      }
      if (challengeText.test(txt)) {
        modalTryAgainHits = 0;
        return;
      }
      const isFatal =
        (/please\\s+try\\s+again|tente\\s+novamente|inténtalo\\s+de\\s+nuevo|coba\\s+lagi|ลองอีกครั้ง/i.test(txt) &&
          /something\\s+went\\s+wrong|unable\\s+to\\s+verify|verification\\s+failed|choose\\s+how\\s+you\\s+sign\\s+in|choose\\s+how\\s+to\\s+secure|add\\s+password|create\\s+a\\s+passkey|adicionar\\s+(?:uma\\s+)?senha|tambahkan?\\s+kata\\s+sandi/i.test(txt)) ||
        /an\\s+unknown\\s+error\\s+occurred|too\\s+many\\s+attempts/i.test(txt);
      if (isFatal) {
        modalTryAgainHits++;
        if (modalTryAgainHits >= 2) {
          stopped = true;
          void chrome.runtime.sendMessage({
            type: 'rage-report-error',
            reason: 'Modal error: Please try again — ganti IP & muat ulang tanpa tutup Chrome',
          });
        }
      } else {
        modalTryAgainHits = 0;
      }
    } catch {}
  }, 1500);

  // Sinkronisasi pergantian kandidat dari RAGE (mis. saat timeout / error) agar tab otomatis reload tanpa menutup browser!
  setInterval(async () => {
    const activeCid = currentCandidateId();
    if (!activeCid) return;
    try {
      const resp = await chrome.runtime.sendMessage({ type: 'rage-get-target' });
      const nextCid = resp && resp.target && resp.target.candidateId;
      if (nextCid && nextCid !== activeCid) {
        stopped = true;
        await chrome.runtime.sendMessage({ type: 'rage-clear-session' }).catch(() => {});
        location.assign(await getConfiguredSignupUrl());
      }
    } catch {}
  }, 2200);

  setInterval(watchChallenge, 1000);
  new MutationObserver(watchChallenge).observe(document.documentElement, { childList: true, subtree: true });

  const armWhenFormFilled = () => {
    if (stopped) return;
    if (isV2Submitted()) {
      if (!clicked) {
        clicked = true;
        if (clickPoll) { clearInterval(clickPoll); clickPoll = null; }
        start();
      }
      return;
    }
    if (clicked || isV2Mode()) return;
    if (watchChallenge()) return;
    if (clickPoll && Date.now() > watchUntil) { clearInterval(clickPoll); clickPoll = null; return; }
    const uEl = document.getElementById('signup-username');
    const pEl = document.getElementById('signup-password');
    const username = uEl ? uEl.value.trim() : '';
    const password = pEl ? pEl.value : '';
    if (username && password) armAutoClick();
  };
  new MutationObserver(armWhenFormFilled).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-rage-v2-submitted'] });
  setInterval(armWhenFormFilled, 500);
  void armWhenFormFilled();

  if (!hasVisibleSignupUsername()) start();
})();
`;

  const popupHtml = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>RAGE Chrome Utama Autofill</title>
<style>
  body { margin: 0; padding: 14px; width: 300px; font: 12px/1.5 system-ui, sans-serif; background: #0f172a; color: #e2e8f0; }
  h1 { margin: 0 0 8px; font-size: 14px; color: #34d399; }
  .box { border: 1px solid #334155; border-radius: 8px; padding: 10px; background: #1e293b; margin-bottom: 10px; }
  .mono { font-family: ui-monospace, Consolas, monospace; font-size: 11px; color: #93c5fd; word-break: break-all; }
  button { width: 100%; padding: 8px; border: 0; border-radius: 8px; background: #10b981; color: #052e16; font-weight: 700; cursor: pointer; }
  button:hover { background: #34d399; }
</style>
</head>
<body>
  <h1>RAGE Chrome Utama (Persistent)</h1>
  <div class="box">
    <div>Worker ID: <strong id="wid" class="mono">...</strong></div>
    <div>Target aktif: <strong id="target" class="mono">-</strong></div>
    <div>Terakhir tersimpan: <strong id="saved" class="mono">-</strong></div>
  </div>
  <button id="reload-signup" type="button">Bersihkan Sesi Lokal &amp; Buka Sign Up</button>
  <script src="popup.js"></script>
</body>
</html>
`;

  const popupJs = `chrome.runtime.sendMessage({ type: 'rage-get-status' }, (res) => {
  if (!res) return;
  document.getElementById('wid').textContent = '#' + (res.workerId || 1);
  document.getElementById('target').textContent = (res.activeTarget && res.activeTarget.username) || '(menunggu batch)';
  document.getElementById('saved').textContent = (res.lastSaved && res.lastSaved.username) || '-';
});
document.getElementById('reload-signup').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'rage-clear-session' }).catch(() => {});
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.id) {
    const st = await chrome.storage.local.get('rageSignupUrl').catch(() => ({}));
    const targetUrl =
      st && (st.rageSignupUrl === 'https://www.roblox.com/' || st.rageSignupUrl === 'https://www.roblox.com/CreateAccount')
        ? st.rageSignupUrl
        : ${JSON.stringify(initialSignupUrl)};
    chrome.tabs.update(tab.id, { url: targetUrl });
  }
});
`;

  const sig = crypto
    .createHash('sha256')
    .update(manifestJson)
    .update(bootCaptureJs)
    .update(errorWatcherJs)
    .update(stripBgJs)
    .update(signupHomeJs)
    .update(backgroundJs)
    .update(autoContentJs)
    .update(resultTrackerJs)
    .update(popupHtml)
    .update(popupJs)
    .update(rulesJson)
    .digest('hex');

  const stampPath = path.join(addonDir, '.rage-chrome-main-sig');
  const rulesPath = path.join(addonDir, 'rules.json');
  const stripBgPath = path.join(addonDir, 'strip-bg.js');
  const requiredFiles = [
    'manifest.json',
    'boot-capture.js',
    'error-watcher.js',
    'signup-home.js',
    'background.js',
    'auto-content.js',
    'result-tracker.js',
    'popup.html',
    'popup.js',
  ];
  if (
    fs.existsSync(stampPath) &&
    requiredFiles.every((f) => fs.existsSync(path.join(addonDir, f))) &&
    (!stripDecorativeMedia || (fs.existsSync(rulesPath) && fs.existsSync(stripBgPath)))
  ) {
    try {
      if (fs.readFileSync(stampPath, 'utf8').trim() === sig) {
        return addonDir;
      }
    } catch {
      // rewrite below
    }
  }

  fs.mkdirSync(addonDir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(addonDir, 'manifest.json'), manifestJson, 'utf8');
  fs.writeFileSync(path.join(addonDir, 'boot-capture.js'), bootCaptureJs, 'utf8');
  fs.writeFileSync(path.join(addonDir, 'error-watcher.js'), errorWatcherJs, 'utf8');
  fs.writeFileSync(path.join(addonDir, 'signup-home.js'), signupHomeJs, 'utf8');
  fs.writeFileSync(path.join(addonDir, 'background.js'), backgroundJs, 'utf8');
  fs.writeFileSync(path.join(addonDir, 'auto-content.js'), autoContentJs, 'utf8');
  fs.writeFileSync(path.join(addonDir, 'result-tracker.js'), resultTrackerJs, 'utf8');
  fs.writeFileSync(path.join(addonDir, 'popup.html'), popupHtml, 'utf8');
  fs.writeFileSync(path.join(addonDir, 'popup.js'), popupJs, 'utf8');
  if (stripDecorativeMedia) {
    fs.writeFileSync(rulesPath, rulesJson, 'utf8');
    fs.writeFileSync(stripBgPath, stripBgJs, 'utf8');
  } else {
    for (const optPath of [rulesPath, stripBgPath]) {
      if (fs.existsSync(optPath)) {
        try {
          fs.rmSync(optPath, { force: true });
        } catch {
          // ignore
        }
      }
    }
  }
  fs.writeFileSync(stampPath, sig, 'utf8');
  return addonDir;
}

/**
 * Membuka Google Chrome Utama secara BIASA (NON-Playwright / NON-WebDriver / tanpa attach CDP ke tab)
 * dan membiarkannya tetap terbuka antar-akun (Persistent Loop) untuk mode `CHROME_MANUAL`.
 * Khusus Google Chrome 137–158+ yang mengabaikan `--load-extension`, ekstensi unpacked dimuat
 * otomatis via `Extensions.loadUnpacked` pada WebSocket browser lalu langsung diputus (detach),
 * dengan `--disable-blink-features=AutomationControlled` agar `navigator.webdriver === false`.
 */
export async function openChromeMainNormally(params: {
  profileDir: string;
  url: string;
  workerId: number;
  browserEngine?: ChromiumManualEngine;
  proxyServer?: string | null;
  dataSaver?: boolean;
  tileRect?: WindowRect | null;
  loadExtensionPaths?: string[];
  bootToken?: string | null;
  noDebugPort?: boolean;
  onBeforeNavigateToRoblox?: () => void;
}): Promise<OpenedChromeManualHandle> {
  const browserEngine: ChromiumManualEngine = params.browserEngine === 'EDGE' ? 'EDGE' : 'CHROME';
  let executablePath: string | null = null;
  let processName: 'chrome.exe' | 'msedge.exe' | 'chromium.exe' = 'chrome.exe';
  let executableLabel = 'Chrome Utama';

  if (browserEngine === 'EDGE') {
    const edgeDet = detectInstalledEdgeExecutableInfo();
    executablePath = edgeDet.executablePath;
    if (!executablePath) {
      throw new Error(
        'Microsoft Edge tidak ditemukan di mesin ini. Pasang Microsoft Edge terlebih dahulu.'
      );
    }
    processName = 'msedge.exe';
    executableLabel = `Microsoft Edge Utama${edgeDet.version ? ` v${edgeDet.version}` : ''}`;
  } else {
    const chromeDet = detectInstalledChromeExecutable();
    const fallbackDet = chromeDet.executablePath ? null : detectChromiumFamilyExecutable();
    executablePath = chromeDet.executablePath || fallbackDet?.executablePath || null;
    if (!executablePath) {
      throw new Error(
        'Google Chrome (atau Edge/Chromium) tidak ditemukan di mesin ini. Pasang Google Chrome terlebih dahulu.'
      );
    }
    processName = chromeDet.executablePath
      ? 'chrome.exe'
      : fallbackDet?.processName || 'chrome.exe';
    executableLabel = chromeDet.executablePath
      ? `Google Chrome Utama${chromeDet.version ? ` v${chromeDet.version}` : ''}`
      : fallbackDet?.label || 'Chrome Utama';
  }

  fs.mkdirSync(params.profileDir, { recursive: true, mode: 0o700 });
  // JANGAN memodifikasi Default/Preferences agar HMAC Secure Preferences (developer_mode & ekstensi) tetap utuh!
  sanitizeChromeWorkerProfileBeforeLaunch(params.profileDir, { preservePreferences: true });

  // Hapus HANYA file daftar tab lama (`Sessions` / `Sessions_Encrypted` / `Current Tabs` / `Last Tabs`)
  // agar Chrome selalu buka tepat 1 tab bersih (tidak menumpuk tab dari akun/Chrome Utama sebelumnya).
  // History, Bookmarks, Cookies, & Ekstensi worker tetap 100% utuh!
  const defaultDir = path.join(params.profileDir, 'Default');
  for (const sessEntry of [
    'Sessions',
    'Sessions_Encrypted',
    'Current Session',
    'Current Tabs',
    'Last Session',
    'Last Tabs',
  ]) {
    const sp = path.join(defaultDir, sessEntry);
    if (fs.existsSync(sp)) {
      try {
        fs.rmSync(sp, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }

  const dataSaver = params.dataSaver ?? true;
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
          ...(browserEngine === 'EDGE'
            ? [
                'msEdgeSidebarV2',
                'msHubApps',
                'msEdgeShopping',
                'msEdgeCollections',
                'msEdgeRewards',
                'msEdgeAccountConsistency',
              ]
            : []),
        ]
      : []),
  ];

  const validExtPaths = (params.loadExtensionPaths || [])
    .map((p) => path.resolve(p))
    .filter((p) => fs.existsSync(path.join(p, 'manifest.json')));

  const args: string[] = [
    `--user-data-dir=${params.profileDir}`,
    '--new-window',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-crash-restore-bubble',
    '--disable-session-crashed-bubble',
    '--disable-notifications',
    '--mute-audio',
    '--disable-dev-shm-usage',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    `--disable-features=${disableFeatures.join(',')}`,
    '--webrtc-ip-handling-policy=disable_non_proxied_udp',
    '--enforce-webrtc-ip-permission-check',
    '--disable-quic',
  ];

  if (browserEngine === 'EDGE') {
    args.push('--no-service-autorun');
  }
  if (params.proxyServer) {
    args.push(
      `--proxy-server=${params.proxyServer}`,
      `--proxy-bypass-list=${getChromeProxyBypassList(dataSaver)}`
    );
  }
  if (dataSaver) {
    args.push(
      '--disk-cache-size=134217728',
      '--disable-background-networking',
      '--safebrowsing-disable-auto-update',
      '--disable-component-update',
      '--disable-domain-reliability',
      '--metrics-recording-only',
      '--disable-sync',
      '--no-pings'
    );
  }
  const useDebugExtensionLoader = !params.noDebugPort && validExtPaths.length > 0;
  if (useDebugExtensionLoader) {
    // Chrome 137–158+ mengabaikan --load-extension di build Google Chrome resmi.
    // Aktifkan DevToolsActivePort + --enable-unsafe-extension-debugging untuk Extensions.loadUnpacked.
    args.push(
      '--remote-debugging-port=0',
      '--enable-unsafe-extension-debugging',
      '--disable-blink-features=AutomationControlled',
      `--load-extension=${validExtPaths.join(',')}`
    );
  }

  const wx = params.tileRect
    ? Math.max(0, Math.round(params.tileRect.x))
    : 40 + (params.workerId - 1) * 28;
  const wy = params.tileRect
    ? Math.max(0, Math.round(params.tileRect.y))
    : 32 + (params.workerId - 1) * 22;
  const ww = params.tileRect ? Math.max(420, Math.round(params.tileRect.width)) : 780;
  const wh = params.tileRect ? Math.max(360, Math.round(params.tileRect.height)) : 660;
  args.push(`--window-position=${wx},${wy}`, `--window-size=${ww},${wh}`, params.url);

  const child = spawn(executablePath, args, {
    detached: process.platform !== 'win32',
    stdio: 'ignore',
    windowsHide: false,
  });

  const handle: OpenedChromeManualHandle = {
    pid: child.pid ?? null,
    exited: false,
    processName,
    executableLabel,
    loadedExtensionIds: [],
  };
  child.once('exit', () => {
    handle.exited = true;
  });
  child.unref();

  try {
    if (useDebugExtensionLoader) {
      handle.loadedExtensionIds = await loadUnpackedExtensionsViaDevToolsPort(
        params.profileDir,
        validExtPaths,
        10_000,
        params.tileRect ?? null
      );
    }
  } finally {
    try {
      params.onBeforeNavigateToRoblox?.();
    } catch {
      // ignore
    }
    if (params.bootToken) {
      markChromeMainBootTokenReady(params.bootToken);
    }
  }

  if (params.tileRect) {
    void applyWin32WindowRect({
      processName,
      matchToken: path.basename(params.profileDir),
      spawnedPid: child.pid ?? null,
      rect: params.tileRect,
    });
  }

  return handle;
}

export async function closeChromeMainProcess(
  handle: OpenedChromeManualHandle | null | undefined,
  profileDir?: string
): Promise<void> {
  if (handle?.pid && handle.pid > 0) {
    if (process.platform === 'win32') {
      await new Promise<void>((resolve) => {
        execFile(
          'taskkill.exe',
          ['/T', '/F', '/PID', String(handle.pid)],
          { windowsHide: true, timeout: 4000 },
          () => resolve()
        );
      });
    } else {
      try {
        process.kill(-handle.pid, 'SIGKILL');
      } catch {
        try {
          process.kill(handle.pid, 'SIGKILL');
        } catch {
          // ignore
        }
      }
    }
    handle.exited = true;
  }

  if (process.platform === 'win32' && profileDir) {
    await win32HelperDaemon
      .send(
        {
          cmd: 'close_by_token',
          procName: handle?.processName || 'chrome.exe',
          token: path.basename(profileDir),
          rootPid: handle?.pid ?? null,
          force: true,
        },
        3500
      )
      .catch(() => {});
    await new Promise((r) => setTimeout(r, 150));
  }

  if (profileDir && fs.existsSync(profileDir)) {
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
  }
}

/**
 * Membuka jendela Google Chrome ke `chrome://extensions` (mode Setup Ekstensi).
 * - Jika `templateUserDataDir` diberikan (`data/worker_profiles/chrome_main_template`), Chrome dibuka
 *   dengan `--user-data-dir` non-default tersebut agar Chrome menandatangani `Secure Preferences`
 *   dengan kunci `v10` (kompatibel penuh saat di-clone ke seluruh worker mode Chrome Murni tanpa debug port!).
 * - Jika tidak diberikan, membuka Chrome Utama bawaan.
 */
export function openChromeMainExtensionSetupWindow(
  apiBaseUrl = 'http://127.0.0.1:4000',
  options?: { templateUserDataDir?: string; browserEngine?: ChromiumManualEngine }
): {
  extensionDir: string;
  executableLabel: string;
  templateDir?: string;
} {
  const browserEngine: ChromiumManualEngine = options?.browserEngine === 'EDGE' ? 'EDGE' : 'CHROME';
  const extensionDir = ensureChromeMainAutofillExtension(apiBaseUrl, undefined, {
    stripDecorativeMedia: true,
  });

  let executablePath: string | null = null;
  let executableLabel = browserEngine === 'EDGE' ? 'Microsoft Edge' : 'Google Chrome';
  if (browserEngine === 'EDGE') {
    const edgeDet = detectInstalledEdgeExecutableInfo();
    executablePath = edgeDet.executablePath;
    if (!executablePath) {
      throw new Error('Microsoft Edge belum ditemukan di mesin ini.');
    }
    executableLabel = `Microsoft Edge${edgeDet.version ? ` v${edgeDet.version}` : ''}`;
  } else {
    const chromeDet = detectInstalledChromeExecutable();
    const fallbackDet = chromeDet.executablePath ? null : detectChromiumFamilyExecutable();
    executablePath = chromeDet.executablePath || fallbackDet?.executablePath || null;
    if (!executablePath) {
      throw new Error('Google Chrome belum ditemukan di mesin ini.');
    }
    executableLabel = chromeDet.executablePath
      ? `Google Chrome${chromeDet.version ? ` v${chromeDet.version}` : ''}`
      : fallbackDet?.label || 'Chrome Utama';
  }

  const args: string[] = [];
  if (options?.templateUserDataDir) {
    fs.mkdirSync(options.templateUserDataDir, { recursive: true, mode: 0o700 });
    sanitizeChromeWorkerProfileBeforeLaunch(options.templateUserDataDir, {
      preservePreferences: true,
    });
    args.push(
      `--user-data-dir=${options.templateUserDataDir}`,
      '--no-first-run',
      '--no-default-browser-check'
    );
    if (browserEngine === 'EDGE') {
      args.push('--no-service-autorun');
    }
  }
  args.push(browserEngine === 'EDGE' ? 'edge://extensions/' : 'chrome://extensions/');

  const child = spawn(executablePath, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();

  return {
    extensionDir,
    executableLabel,
    ...(options?.templateUserDataDir ? { templateDir: options.templateUserDataDir } : {}),
  };
}
