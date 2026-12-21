import { chromium, firefox, BrowserContext } from 'playwright';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { env } from '../config/env.js';
import { db, GeneratedAccountDataRecord } from '../db/index.js';
import { CredentialVault } from '../vault/credentialVault.js';
import {
  normalizeRobloxSignupUrlMode,
  RegistrationService,
  resolveRobloxSignupUrl,
  RobloxSignupUrlMode,
} from './registrationService.js';
import { JobManager } from '../queue/jobManager.js';
import { GeneratorService, GeneratedCandidateDTO } from './generatorService.js';
import {
  buildFingerprintChromiumLaunchArgs,
  closeFingerprintChromiumProcess,
  ensureBundledChromiumExtensionsPrepared,
  ensureChromiumRageAutofillAddon,
  FingerprintChromiumService,
  FingerprintChromiumStatus,
  OpenedFingerprintChromiumHandle,
  openFingerprintChromiumNormally,
  syncWorkerOmoExtensionSettingsState,
  wipeChromiumHistoryKeepExtensions,
} from './fingerprintChromiumService.js';
import {
  applyWindowRectAccountJitter,
  captureCamoufoxCompatibilityIni,
  cleanupStaleEphemeralFirefoxClones,
  detectFirefoxProfiles,
  detectInstalledFirefoxExecutable,
  FirefoxMarionetteSession,
  FirefoxProfileInfo,
  getMasterCamoufoxProfileDir,
  getMasterFirefoxProfileDir,
  hasValidMasterFirefoxProfile,
  isFirefoxProfileLocked,
  prepareMainFirefoxProfileForWorker,
  removeEphemeralFirefoxCloneDir,
  removeStaleFirefoxSessionFiles,
  seedCamoufoxCompatibilityIni,
} from './firefoxMarionetteDriver.js';
import {
  cleanFirefoxWorkerRobloxTracesAsync,
  clearFirefoxDiskCache,
  clearRobloxAndCaptchaStorage,
  clearRobloxAuthCookiesInSqlite,
  clearRobloxOriginFromStorageSqlite,
  clearRobloxPlacesHistoryInSqlite,
  closeFirefoxManualInstance,
  createOrSyncMasterCamoufoxProfile,
  createOrSyncMasterFirefoxProfile,
  CustomFirefoxExtensionsInfo,
  getMasterCamoufoxProfileStatus,
  getMasterFirefoxProfileStatus,
  harvestSafeStaticCache2EntriesAsync,
  hasOmoApiKeyInCamoufoxProfile,
  hasRecentRobloxHomeVisitAsync,
  injectCustomFirefoxExtensionsIntoProfile,
  listCustomFirefoxExtensions,
  MasterCamoufoxProfileStatus,
  MasterFirefoxProfileStatus,
  openFirefoxNormally,
  purgePoisonedRoblox301Cache,
  purgePoisonedRoblox301CacheAsync,
  readRoblosecurityFromProfile,
  readRoblosecurityIfChangedAsync,
  seedWorkerStaticCache2IfColdAsync,
  setWorkerLoopbackCookieInSqlite,
  wipeAllBrowserHistoryAndSiteDataKeepExtensions,
} from './firefoxManualCapture.js';
import {
  allocateAlnumStickyToken,
  allocateEvomiStickyToken,
  allocateFreshStickyToken,
  extractEmbeddedStickyToken,
  fetchDirectStaticAsset,
  handlePlaywrightStaticMediaRoute,
  hasEmbeddedStickySession,
  isBlockedByDataSaver,
  isDataImpulseProxy,
  isDecorativeRobloxMediaUrl,
  isEvomiGatewayHost,
  isHProxyGatewayHost,
  isStaticMediaPolicyActive,
  LocalProxyBridge,
  normalizeStaticMediaPolicy,
  ProxyBridgeOptions,
  ProxyStaticBypassMode,
  replaceEmbeddedStickySession,
  resolveHProxyStickyPort,
  TRANSPARENT_1X1_GIF_BUFFER,
} from './localProxyBridge.js';
import {
  applyWin32WindowRect,
  computeWorkerWindowRect,
  getWindowsWorkingArea,
  WindowRect,
  WindowSplitMode,
} from './windowTiling.js';
import {
  buildStripDecorativeBgInitScript,
  RobloxSignupFormPayload,
  runRobloxAutofillInMarionette,
  runRobloxAutofillInPlaywright,
} from './robloxFormFiller.js';
import { CamoufoxService, CamoufoxStatus, resolveProxyExitIp } from './camoufoxService.js';
import {
  ChromeManualAutofillMode,
  cloneChromeMainProfileToWorker,
  closeChromeMainProcess,
  ensureChromeMainAutofillExtension,
  getChromeMainAutofillExtensionDir,
  openChromeMainExtensionSetupWindow,
  openChromeMainNormally,
  ChromeMainTemplateProfileInfo,
  ChromiumManualEngine,
  getChromeMainTemplateDir,
  getChromeMainTemplateProfileInfo,
  OpenedChromeManualHandle,
  registerChromeMainBootToken,
} from './chromeMainManualService.js';
import {
  applyPurBrowserWindowTileRect,
  checkPurBrowserStatus,
  createPurBrowserProfile,
  DEFAULT_PUR_BROWSER_API_URL,
  deletePurBrowserProfile,
  loadPurBrowserTemplateSettings,
  normalizePurBrowserApiUrl,
  PurBrowserStatusInfo,
  resolvePurBrowserProfileByQuery,
  startPurBrowserProfile,
  stopPurBrowserProfile,
  updatePurBrowserProfile,
} from './purBrowserService.js';
import {
  applyChromeFingerprintAndResetSession,
  buildChromeCdpUserAgentOverride,
  buildChromeFingerprintInitScript,
  ChromeFingerprintProfile,
  ChromeRuntimeStatus,
  closePersistentChromeAppWorker,
  detectChromeRuntimeStatus,
  generateChromeFingerprintProfile,
  isPersistentChromeAppWorkerAlive,
  launchChromeFingerprintAppCdp,
  parkChromeAppWorkerIdle,
  PersistentChromeAppWorker,
  resolveGeoIpProfileForProxy,
} from './chromeFingerprintService.js';

export interface DetectedChromeExtension {
  id: string;
  name: string;
  version: string;
  path: string;
  source: 'CHROME_PROFILE' | 'CHROME_UNPACKED' | 'CUSTOM_DIR';
}

export interface ChromeExtensionInfo {
  userDataDir: string | null;
  sourceProfileDir: string | null;
  customExtensionsDir: string;
  extensions: DetectedChromeExtension[];
  runtime?: ChromeRuntimeStatus;
  chromeMainExtensionDir?: string;
  chromeMainWebhookUrl?: string;
  templateProfile?: ChromeMainTemplateProfileInfo;
  edgeUserDataDir?: string | null;
  edgeSourceProfileDir?: string | null;
  edgeExtensions?: DetectedChromeExtension[];
  edgeTemplateProfile?: ChromeMainTemplateProfileInfo;
}

const CHROME_BUILTIN_EXTENSION_IDS = new Set([
  'ghbmnnjooekpmoecnnnilnnbdlolhkhi', // Google Docs Offline
  'nmmhkkegccagdldgiimedpiccmgmieda', // Chrome Web Store Payments
]);

function resolveChromeExtensionName(
  extVersionDir: string,
  rawName: string,
  defaultLocale?: string
): string {
  const m = rawName.match(/^__MSG_([A-Za-z0-9_@]+)__$/);
  if (!m) return rawName;
  const msgKey = m[1];
  const localesToTry = [defaultLocale, 'en', 'en_US', 'id'].filter(Boolean) as string[];
  const localesDir = path.join(extVersionDir, '_locales');
  if (fs.existsSync(localesDir)) {
    try {
      for (const d of fs.readdirSync(localesDir)) {
        if (!localesToTry.includes(d)) localesToTry.push(d);
      }
    } catch {
      // ignore
    }
  }
  for (const loc of localesToTry) {
    const msgFile = path.join(localesDir, loc, 'messages.json');
    if (!fs.existsSync(msgFile)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(msgFile, 'utf8')) as Record<
        string,
        { message?: string }
      >;
      const found =
        parsed[msgKey]?.message ||
        Object.entries(parsed).find(([k]) => k.toLowerCase() === msgKey.toLowerCase())?.[1]
          ?.message;
      if (found) return found;
    } catch {
      // ignore invalid locale file
    }
  }
  return rawName;
}

export type BrowserVariant =
  | 'CHROME'
  | 'CHROME_MANUAL'
  | 'EDGE_MANUAL'
  | 'PUR_BROWSER'
  | 'CHROME_FINGERPRINT'
  | 'FINGERPRINT_CHROMIUM'
  | 'EDGE'
  | 'FIREFOX'
  | 'FIREFOX_MAIN'
  | 'FIREFOX_MANUAL'
  | 'CAMOUFOX_MANUAL'
  | 'CHROMIUM'
  | 'ROTATE';

export interface AssistedSessionStatus {
  candidateId: string;
  candidateUsername: string;
  workerId?: number;
  browserVariant?: string;
  profileDir?: string;
  proxyUsed?: string | null;
  status:
  | 'LAUNCHING'
  | 'FORM_FILLED_WAITING_HUMAN'
  | 'CAPTURED_SAVING'
  | 'COMPLETED'
  | 'TIMEOUT'
  | 'CANCELED'
  | 'ERROR';
  message: string;
  robloxUserId: string | null;
  robloxUsername: string | null;
  accountId: string | null;
  formattedOutput: string | null; // username:password:cookie
  startedAt: string;
  updatedAt: string;
}

export type ProxyDistributionMode = 'WORKER_GROUP' | 'RANDOM';
export type ProxyStickyMode = 'SESSION_ID' | 'STICKY_PORT';

export interface BatchRegistrationConfig {
  usernamePrefix: string;
  usernameLength: number;
  passwordPrefix: string;
  passwordLength: number;
  birthDay: string; // "01".."28" or "RANDOM"
  birthMonth: string; // "Jan".."Dec" or "RANDOM"
  birthYear: string; // "1990".."2010" or "RANDOM"
  gender: 'MALE' | 'FEMALE' | 'RANDOM';
  quantity: number;
  workerCount: number;
  browserVariant: BrowserVariant;
  clearProfileBeforeRun: boolean;
  customFirefoxProfilePath?: string;
  useMasterWarmProfile?: boolean;
  camoufoxUseGeoIp?: boolean;
  camoufoxHeadless?: boolean;
  fingerprintChromiumUseGeoIp?: boolean;
  fingerprintChromiumHeadless?: boolean;
  chromeFingerprintUseGeoIp?: boolean;
  chromeFingerprintHeadless?: boolean;
  chromeFingerprintCompactApp?: boolean;
  chromeManualAutofillMode?: ChromeManualAutofillMode;
  chromeManualNoDebugPort?: boolean;
  purBrowserApiUrl?: string;
  purBrowserApiToken?: string;
  purBrowserProfileId?: string;
  useProxy: boolean;
  proxyList: string[];
  proxyDataSaver?: boolean;
  proxyBlockHeavyMedia?: boolean;
  proxyStaticBypassMode?: ProxyStaticBypassMode;
  proxyStaticBypassRules?: string;
  proxyDisableImages?: boolean;
  signupUrlMode?: RobloxSignupUrlMode;
  autoCloseOnTryAgain?: boolean;
  autoSplitWindow?: boolean;
  windowSplitMode?: WindowSplitMode;
  workerTimeoutSeconds?: number;
  proxyOneAccountOneSticky?: boolean;
  proxyStickyMode?: ProxyStickyMode;
  proxyDistributionMode?: ProxyDistributionMode;
}

export interface WorkerSlotStatus {
  workerId: number;
  browserVariant: string;
  profilePath: string;
  state: 'IDLE' | 'OPENING_BROWSER' | 'WAITING_REGISTRATION' | 'SAVING' | 'STOPPED' | 'ERROR';
  currentUsername: string | null;
  proxyServer: string | null;
  message: string;
  completedByWorker: number;
  currentPassword?: string | null;
  formHint?: string | null;
  proxyBytes?: number;
  proxyBlockedRequests?: number;
  deadlineAt?: number | null;
  remainingSeconds?: number | null;
}

export interface BatchFailureBreakdown {
  chinaRedirect: number;
  timeout: number;
  browserClosed: number;
  otherError: number;
}

export interface BatchRunState {
  batchId: string | null;
  jobId: string | null;
  running: boolean;
  paused?: boolean;
  pausedAt?: string | null;
  accumulatedPauseMs?: number;
  totalTarget: number;
  completedCount: number;
  failedCount: number;
  replacedCount?: number;
  failureBreakdown?: BatchFailureBreakdown;
  activeWorkerCount: number;
  config: BatchRegistrationConfig | null;
  workers: WorkerSlotStatus[];
  registeredLines: string[]; // username:password:cookie (preview terbaru maks 200 baris untuk hemat bandwidth)
  registeredLinesTotal?: number;
  startedAt: string | null;
  updatedAt: string | null;
  proxyTotalBytes?: number;
  proxyTotalBlockedRequests?: number;
  proxyTopHosts?: Array<{ host: string; bytes: number }>;
}

function isProcessAlive(pid: number | null | undefined): boolean {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === 'EPERM';
  }
}

interface ParsedProxy {
  server: string;
  username?: string;
  password?: string;
  display: string;
}

export class BrowserAssistService {
  private static readonly MAX_SESSIONS_CACHE = 500;
  private static readonly MAX_BATCH_PREVIEW_LINES = 200;
  private static readonly MAX_IMMUTABLE_STATIC_CACHE_ENTRIES = 260;
  private static readonly MAX_IMMUTABLE_STATIC_CACHE_BYTES = 80 * 1024 * 1024;
  private static immutableStaticAssetCache = new Map<
    string,
    { contentType: string; acao: string; body: Buffer }
  >();
  private static immutableStaticAssetCacheBytes = 0;
  private static sessions = new Map<string, AssistedSessionStatus>();
  private static batchRegisteredLinesFull: string[] = [];
  private static activeContexts = new Map<string, BrowserContext>();
  private static activeMarionetteSessions = new Map<string, FirefoxMarionetteSession>();
  private static activeManualFirefoxHandles = new Map<
    number,
    {
      profileDir: string;
      spawnedPid: number | null;
      usedIsolatedInstance: boolean;
      wasMainProfileLockedBeforeLaunch: boolean;
      processName: 'firefox.exe' | 'camoufox.exe' | 'camoucat.exe';
      headless: boolean;
    }
  >();
  private static persistentManualBridges = new Map<number, LocalProxyBridge>();
  private static persistentChromeAppWorkers = new Map<number, PersistentChromeAppWorker>();
  private static activeFingerprintChromiumHandles = new Map<
    number,
    { handle: OpenedFingerprintChromiumHandle; profileDir: string }
  >();
  private static persistentChromeManualHandles = new Map<
    number,
    {
      handle: OpenedChromeManualHandle;
      profileDir: string;
      proxyUrl: string | null;
      autofillMode: ChromeManualAutofillMode;
      noDebugPort: boolean;
      browserEngine: ChromiumManualEngine;
      dataSaver: boolean;
      staticBypassMode: ProxyStaticBypassMode;
      staticBypassRules: string;
      disableImages: boolean;
      signupUrlMode: RobloxSignupUrlMode;
    }
  >();
  private static manualHomeRedirectSignals = new Map<number, number>();
  private static manualCapturedCookies = new Map<
    number,
    {
      at: number;
      cookie: string;
      robloxUserId?: string | null;
      robloxUsername?: string | null;
      password?: string | null;
    }
  >();
  private static manualErrorSignals = new Map<number, { at: number; reason: string }>();
  private static homeSignalWaiters = new Map<number, Set<() => void>>();
  private static launchActiveCount = 0;
  private static launchWaitQueue: Array<() => void> = [];
  private static recentlyCapturedCookieHashes = new Set<string>();
  private static writtenExportLineHashes = new Set<string>();
  private static writtenExportCookieHashes = new Set<string>();
  private static exportFileQueue: Promise<void> = Promise.resolve();
  private static activeAutofillTargets = new Map<
    number,
    RobloxSignupFormPayload & {
      workerId: number;
      candidateId: string;
      proxyDataSaver?: boolean;
      proxyStaticBypassMode?: ProxyStaticBypassMode;
      proxyStaticBypassRules?: string;
      proxyDisableImages?: boolean;
      signupUrlMode?: RobloxSignupUrlMode;
    autoCloseOnTryAgain?: boolean;
    }
  >();
  private static workerMutatedUsernames = new Map<
    number,
    { candidateId: string; username: string }
  >();
  private static lastAutofillContactAt = new Map<number, number>();

  private static claimFreshCapturedCookie(cookie: string): boolean {
    const clean = cookie.trim();
    if (!clean) return false;
    const hash = CredentialVault.computeCookieHash(clean);
    if (this.recentlyCapturedCookieHashes.has(hash)) {
      return false;
    }
    if (CredentialVault.findActiveByCookieHash(clean)) {
      this.recentlyCapturedCookieHashes.add(hash);
      return false;
    }
    if (this.recentlyCapturedCookieHashes.size >= 10000) {
      this.recentlyCapturedCookieHashes.clear();
    }
    this.recentlyCapturedCookieHashes.add(hash);
    return true;
  }

  private static async withBrowserLaunchGate<T>(fn: () => Promise<T>): Promise<T> {
    const maxConcurrent = Math.min(8, Math.max(3, Math.ceil(os.cpus().length / 4)));
    if (this.launchActiveCount >= maxConcurrent) {
      await new Promise<void>((resolve) => {
        this.launchWaitQueue.push(resolve);
      });
    }
    this.launchActiveCount++;
    try {
      return await fn();
    } finally {
      this.launchActiveCount = Math.max(0, this.launchActiveCount - 1);
      const next = this.launchWaitQueue.shift();
      if (next) next();
    }
  }

  public static notifyManualCookieCaptured(
    workerId: number | undefined,
    cookie: string,
    meta?: {
      robloxUserId?: string | null;
      robloxUsername?: string | null;
      password?: string | null;
    }
  ): boolean {
    const clean = cookie.trim();
    if (clean.length <= 20) return false;
    const now = Date.now();
    const key = workerId && workerId > 0 ? workerId : 0;
    this.manualCapturedCookies.set(key, {
      at: now,
      cookie: clean,
      robloxUserId: meta?.robloxUserId ?? null,
      robloxUsername: meta?.robloxUsername ?? null,
      password: meta?.password ?? null,
    });

    const waiters = this.homeSignalWaiters.get(key);
    if (waiters && waiters.size > 0) {
      const list = Array.from(waiters);
      waiters.clear();
      for (const resolve of list) resolve();
    }
    if (key === 0) {
      const w1 = this.homeSignalWaiters.get(1);
      if (w1 && w1.size > 0) {
        const list = Array.from(w1);
        w1.clear();
        for (const resolve of list) resolve();
      }
    }
    return true;
  }

  public static consumeManualCapturedCookieRecord(
    workerId: number,
    sinceMs: number,
    allowGlobalFallback = false
  ): {
    cookie: string;
    robloxUserId?: string | null;
    robloxUsername?: string | null;
    password?: string | null;
  } | null {
    const exact = this.manualCapturedCookies.get(workerId);
    if (exact && exact.at >= sinceMs) {
      this.manualCapturedCookies.delete(workerId);
      return {
        cookie: exact.cookie,
        robloxUserId: exact.robloxUserId ?? null,
        robloxUsername: exact.robloxUsername ?? null,
        password: exact.password ?? null,
      };
    }
    if (allowGlobalFallback) {
      const globalSig = this.manualCapturedCookies.get(0);
      if (globalSig && globalSig.at >= sinceMs) {
        this.manualCapturedCookies.delete(0);
        return {
          cookie: globalSig.cookie,
          robloxUserId: globalSig.robloxUserId ?? null,
          robloxUsername: globalSig.robloxUsername ?? null,
          password: globalSig.password ?? null,
        };
      }
    }
    return null;
  }

  public static consumeManualCapturedCookie(
    workerId: number,
    sinceMs: number,
    allowGlobalFallback = false
  ): string | null {
    return (
      this.consumeManualCapturedCookieRecord(workerId, sinceMs, allowGlobalFallback)?.cookie ?? null
    );
  }

  /**
   * Menerima payload webhook dari ekstensi `roblox-autofill` (`{ content: "username:password:cookie" }`)
   * dan menyalurkannya langsung ke worker `CHROME_MANUAL` yang aktif (atau menyimpannya via cookie signal).
   */
  public static notifyChromeExtensionWebhookLine(
    rawLine: string,
    explicitWorkerId?: number
  ): { accepted: boolean; workerId: number; username: string | null } {
    const line = String(rawLine || '').trim();
    const first = line.indexOf(':');
    const second = first > 0 ? line.indexOf(':', first + 1) : -1;
    if (first <= 0 || second <= first + 1) {
      return { accepted: false, workerId: 0, username: null };
    }
    const username = line.slice(0, first).trim();
    const password = line.slice(first + 1, second);
    const cookie = line.slice(second + 1).trim();
    if (!username || !password || cookie.length <= 20) {
      return { accepted: false, workerId: 0, username: null };
    }

    let targetWid =
      explicitWorkerId && Number.isInteger(explicitWorkerId) && explicitWorkerId > 0
        ? explicitWorkerId
        : 0;
    if (!targetWid) {
      const lowerU = username.toLowerCase();
      for (const [wid, t] of this.activeAutofillTargets.entries()) {
        if (t.username.toLowerCase() === lowerU) {
          targetWid = wid;
          break;
        }
      }
    }
    if (!targetWid && this.activeAutofillTargets.size === 1) {
      targetWid = Array.from(this.activeAutofillTargets.keys())[0];
    }

    const accepted = this.notifyManualCookieCaptured(targetWid, cookie, {
      robloxUsername: username,
      password,
    });
    if (accepted) {
      this.notifyManualHomeRedirect(targetWid);
    }
    return { accepted, workerId: targetWid, username };
  }

  public static openChromeMainSetupWindow(
    mode: 'template' | 'main' = 'template',
    browserEngine: ChromiumManualEngine = 'CHROME'
  ): {
    extensionDir: string;
    executableLabel: string;
    templateDir?: string;
  } {
    const apiBase = `http://127.0.0.1:${env.PORT || 4000}`;
    if (mode === 'template') {
      const templateDir = getChromeMainTemplateDir(this.getProfilesRootDir(), browserEngine);
      return openChromeMainExtensionSetupWindow(apiBase, {
        templateUserDataDir: templateDir,
        browserEngine,
      });
    }
    return openChromeMainExtensionSetupWindow(apiBase, { browserEngine });
  }

  private static resolveChromeMainCloneSource(
    info: ChromeExtensionInfo,
    browserEngine: ChromiumManualEngine = 'CHROME'
  ): {
    sourceUserDataDir: string | null;
    sourceProfileDir: string | null;
    fromTemplate: boolean;
  } {
    const tpl = getChromeMainTemplateProfileInfo(this.getProfilesRootDir(), browserEngine);
    const tplDefault = path.join(tpl.templateDir, 'Default');
    if (tpl.exists && tpl.developerMode && fs.existsSync(tplDefault)) {
      return {
        sourceUserDataDir: tpl.templateDir,
        sourceProfileDir: tplDefault,
        fromTemplate: true,
      };
    }
    if (browserEngine === 'EDGE') {
      return {
        sourceUserDataDir: info.edgeUserDataDir ?? null,
        sourceProfileDir: info.edgeSourceProfileDir ?? null,
        fromTemplate: false,
      };
    }
    return {
      sourceUserDataDir: info.userDataDir,
      sourceProfileDir: info.sourceProfileDir,
      fromTemplate: false,
    };
  }

  public static async closeAllPersistentChromeManualWorkers(): Promise<void> {
    const entries = Array.from(this.persistentChromeManualHandles.values());
    this.persistentChromeManualHandles.clear();
    await Promise.all(
      entries.map((entry) => closeChromeMainProcess(entry.handle, entry.profileDir).catch(() => {}))
    );
  }

  public static notifyManualHomeRedirect(workerId?: number): void {
    const now = Date.now();
    const key = workerId && workerId > 0 ? workerId : 0;
    this.manualHomeRedirectSignals.set(key, now);

    const waiters = this.homeSignalWaiters.get(key);
    if (waiters && waiters.size > 0) {
      const list = Array.from(waiters);
      waiters.clear();
      for (const resolve of list) resolve();
    }
    if (key === 0) {
      const w1 = this.homeSignalWaiters.get(1);
      if (w1 && w1.size > 0) {
        const list = Array.from(w1);
        w1.clear();
        for (const resolve of list) resolve();
      }
    }
  }

  public static notifyManualSignupError(workerId?: number, reason?: string): void {
    const now = Date.now();
    const key = workerId && workerId > 0 ? workerId : 0;
    const cleanReason = (reason || 'Proxy/Halaman rusak').trim().slice(0, 180);
    this.manualErrorSignals.set(key, { at: now, reason: cleanReason });

    const waiters = this.homeSignalWaiters.get(key);
    if (waiters && waiters.size > 0) {
      const list = Array.from(waiters);
      waiters.clear();
      for (const resolve of list) resolve();
    }
    if (key === 0) {
      const w1 = this.homeSignalWaiters.get(1);
      if (w1 && w1.size > 0) {
        const list = Array.from(w1);
        w1.clear();
        for (const resolve of list) resolve();
      }
    }
  }

  public static consumeManualSignupError(
    workerId: number,
    sinceMs: number,
    allowGlobalFallback = false
  ): string | null {
    const exact = this.manualErrorSignals.get(workerId);
    if (exact && exact.at >= sinceMs) {
      this.manualErrorSignals.delete(workerId);
      return exact.reason;
    }
    if (allowGlobalFallback) {
      const globalSig = this.manualErrorSignals.get(0);
      if (globalSig && globalSig.at >= sinceMs) {
        this.manualErrorSignals.delete(0);
        return globalSig.reason;
      }
    }
    return null;
  }

  /**
   * Menunggu sinyal redirect `/home` atau sinyal error cepat secara reaktif (terbangun seketika saat
   * userscript / LocalProxyBridge memanggil `manual-home-signal` / `manual-error-signal`) dengan batas tunggu maksimal `maxWaitMs`.
   */
  public static waitForHomeRedirectSignal(
    workerId: number,
    maxWaitMs: number,
    sinceMs?: number
  ): Promise<boolean> {
    const sig = this.manualHomeRedirectSignals.get(workerId) ?? 0;
    const cookieSig = this.manualCapturedCookies.get(workerId)?.at ?? 0;
    const errSig = this.manualErrorSignals.get(workerId)?.at ?? 0;
    if (sinceMs !== undefined && (sig >= sinceMs || cookieSig >= sinceMs || errSig >= sinceMs)) {
      return Promise.resolve(true);
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;
      let set = this.homeSignalWaiters.get(workerId);
      if (!set) {
        set = new Set();
        this.homeSignalWaiters.set(workerId, set);
      }
      const onSignal = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        set?.delete(onSignal);
        resolve(true);
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        set?.delete(onSignal);
        resolve(false);
      }, maxWaitMs);
      timer.unref();
      set.add(onSignal);
    });
  }

  public static updateActiveWorkerUsername(
    workerId: number | undefined,
    candidateId: string | undefined,
    username: string
  ): boolean {
    const cleanName = username.trim();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(cleanName)) return false;

    let targetWorkerId = workerId && workerId > 0 ? workerId : 0;
    if (!targetWorkerId && candidateId) {
      for (const [wid, target] of this.activeAutofillTargets.entries()) {
        if (target.candidateId === candidateId) {
          targetWorkerId = wid;
          break;
        }
      }
    }
    if (!targetWorkerId && this.activeAutofillTargets.size === 1) {
      targetWorkerId = Array.from(this.activeAutofillTargets.keys())[0];
    }
    if (!targetWorkerId) return false;

    const existing = this.activeAutofillTargets.get(targetWorkerId);
    const resolvedCandidateId = candidateId || existing?.candidateId || '';
    if (existing && (!candidateId || existing.candidateId === candidateId)) {
      existing.username = cleanName;
    }
    this.workerMutatedUsernames.set(targetWorkerId, {
      candidateId: resolvedCandidateId,
      username: cleanName,
    });
    return true;
  }

  public static consumeMutatedWorkerUsername(workerId: number, candidateId: string): string | null {
    const entry = this.workerMutatedUsernames.get(workerId);
    if (!entry) return null;
    if (entry.candidateId && entry.candidateId !== candidateId) return null;
    this.workerMutatedUsernames.delete(workerId);
    return entry.username;
  }

  public static getActiveAutofillTargets(workerId?: number): Array<
    RobloxSignupFormPayload & { workerId: number; candidateId: string }
  > {
    if (workerId && workerId > 0) {
      const exact = this.activeAutofillTargets.get(workerId);
      if (exact) {
        this.lastAutofillContactAt.set(workerId, Date.now());
      }
      return exact ? [exact] : [];
    }
    // Saat multi-worker aktif, JANGAN pernah mengembalikan target worker lain jika workerId tidak dikirim
    if (this.batchState.workers.length > 1 || this.activeAutofillTargets.size > 1) {
      return [];
    }
    const targets = Array.from(this.activeAutofillTargets.values()).sort(
      (a, b) => a.workerId - b.workerId
    );
    if (targets.length === 1) {
      this.lastAutofillContactAt.set(targets[0].workerId, Date.now());
    }
    return targets;
  }

  public static recordMissingWorkerIdWarning(): void {
    if (!this.batchState.running || this.batchState.workers.length <= 1) return;
    for (const w of this.batchState.workers) {
      if (w.state === 'WAITING_REGISTRATION' || w.state === 'OPENING_BROWSER') {
        if (!w.message.includes('PASANG USERSCRIPT')) {
          w.message =
            '⚠️ Request autofill tanpa workerId! Klik PASANG USERSCRIPT (0-KLIK) di dashboard agar multi-worker tidak tertukar.';
        }
      }
    }
    this.batchState.updatedAt = new Date().toISOString();
  }

  private static generateFallbackRobloxUserId(): string {
    return `${Date.now()}${String(crypto.randomInt(100, 999))}`;
  }

  private static async fetchAuthenticatedRobloxUser(
    cookie: string,
    localProxyUrl?: string | null
  ): Promise<{ id: string | null; name: string | null }> {
    const cookieHeader = `.ROBLOSECURITY=${cookie}`;
    if (!localProxyUrl) {
      try {
        const res = await fetch('https://users.roblox.com/v1/users/authenticated', {
          headers: { Cookie: cookieHeader, Accept: 'application/json' },
          signal: AbortSignal.timeout(4500),
        });
        if (res.ok) {
          const data = (await res.json()) as { id?: string | number; name?: string };
          return {
            id: data.id ? String(data.id) : null,
            name: data.name ? String(data.name) : null,
          };
        }
      } catch {
        // fallback below
      }
      return { id: null, name: null };
    }

    // Lewatkan melalui LocalProxyBridge jika proxy aktif agar request memakai IP yang sama
    return new Promise((resolve) => {
      let settled = false;
      const done = (val: { id: string | null; name: string | null }) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };
      const timer = setTimeout(() => done({ id: null, name: null }), 5000);
      try {
        const proxyUrl = new URL(localProxyUrl);
        const req = http.request({
          host: proxyUrl.hostname,
          port: Number(proxyUrl.port),
          method: 'CONNECT',
          path: 'users.roblox.com:443',
        });
        req.on('connect', (res, socket) => {
          if (res.statusCode !== 200) {
            socket.destroy();
            clearTimeout(timer);
            done({ id: null, name: null });
            return;
          }
          const tlsSock = tls.connect(
            { socket, servername: 'users.roblox.com' },
            () => {
              tlsSock.write(
                `GET /v1/users/authenticated HTTP/1.1\r\nHost: users.roblox.com\r\nCookie: ${cookieHeader}\r\nAccept: application/json\r\nConnection: close\r\n\r\n`
              );
            }
          );
          let raw = '';
          tlsSock.on('data', (c) => {
            raw += c.toString('utf8');
          });
          tlsSock.on('end', () => {
            clearTimeout(timer);
            const bodyIdx = raw.indexOf('\r\n\r\n');
            if (bodyIdx === -1) return done({ id: null, name: null });
            try {
              const body = raw.slice(bodyIdx + 4).trim();
              const jsonStart = body.indexOf('{');
              const data = JSON.parse(jsonStart >= 0 ? body.slice(jsonStart) : body) as {
                id?: string | number;
                name?: string;
              };
              done({
                id: data.id ? String(data.id) : null,
                name: data.name ? String(data.name) : null,
              });
            } catch {
              done({ id: null, name: null });
            }
          });
          tlsSock.on('error', () => {
            clearTimeout(timer);
            done({ id: null, name: null });
          });
        });
        req.on('error', () => {
          clearTimeout(timer);
          done({ id: null, name: null });
        });
        req.end();
      } catch {
        clearTimeout(timer);
        done({ id: null, name: null });
      }
    });
  }

  private static normalizeSignupPayload(params: {
    birthMonth: string;
    birthDay: string;
    birthYear: string;
    username: string;
    gender: 'MALE' | 'FEMALE' | 'RANDOM';
    password: string;
  }): RobloxSignupFormPayload {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return {
      birthMonth:
        params.birthMonth && params.birthMonth !== 'RANDOM' && months.includes(params.birthMonth)
          ? params.birthMonth
          : months[Math.floor(Math.random() * months.length)],
      birthDay:
        params.birthDay && params.birthDay !== 'RANDOM'
          ? params.birthDay.padStart(2, '0')
          : String(Math.floor(Math.random() * 25) + 1).padStart(2, '0'),
      birthYear:
        params.birthYear && params.birthYear !== 'RANDOM'
          ? params.birthYear
          : String(Math.floor(Math.random() * 7) + 1998),
      username: params.username,
      gender:
        params.gender === 'RANDOM'
          ? Math.random() > 0.5
            ? 'MALE'
            : 'FEMALE'
          : params.gender,
      password: params.password,
    };
  }

  public static getFirefoxProfileInfo(
    customPath?: string
  ): FirefoxProfileInfo & {
    masterProfile: MasterFirefoxProfileStatus;
    camoufox: CamoufoxStatus;
    fingerprintChromium: FingerprintChromiumStatus;
    customExtensions: CustomFirefoxExtensionsInfo;
  } {
    const base = detectFirefoxProfiles(customPath);
    const masterProfile = getMasterFirefoxProfileStatus(this.getProfilesRootDir());
    const camoufox = this.getCamoufoxStatus();
    const fingerprintChromium = this.getFingerprintChromiumStatus();
    const customExtensions = listCustomFirefoxExtensions();
    return {
      ...base,
      masterProfile,
      camoufox,
      fingerprintChromium,
      customExtensions,
    };
  }

  public static getFingerprintChromiumStatus(): FingerprintChromiumStatus {
    const base = FingerprintChromiumService.getStatus();
    const keyMeta = this.getSavedCamoufoxOmoKeyMeta();
    const bundled = ensureBundledChromiumExtensionsPrepared(this.getSavedCamoufoxOmoKeyRaw());
    return {
      ...base,
      bundledExtensionsReady: bundled.bundledExtensionsReady,
      omoApiKeyConfigured: keyMeta.configured,
      omoApiKeyHint: keyMeta.hint,
    };
  }

  public static startFingerprintChromiumInstall(replace = false): FingerprintChromiumStatus {
    const st = FingerprintChromiumService.startInstallInBackground(replace);
    const full = this.getFingerprintChromiumStatus();
    return {
      ...st,
      bundledExtensionsReady: full.bundledExtensionsReady,
      omoApiKeyConfigured: full.omoApiKeyConfigured,
      omoApiKeyHint: full.omoApiKeyHint,
    };
  }

  /**
   * Menyimpan API Key OMOcaptcha secara terenkripsi (dibagikan bersama Camoufox) dan langsung
   * menyuntikkannya ke `data/chrome_bundled_extensions/omocaptcha/configs.json` (< 5ms)
   * sehingga seluruh worker Fingerprint Chromium & Chrome Fingerprint langsung aktif otomatis.
   */
  public static saveAndInjectFingerprintChromiumOmoApiKey(apiKey?: string): {
    status: FingerprintChromiumStatus;
    verified: boolean;
  } {
    const provided = (apiKey || '').trim();
    const effectiveKey = provided || this.getSavedCamoufoxOmoKeyRaw() || '';
    if (!effectiveKey) {
      throw new Error('Masukkan API Key OMOcaptcha terlebih dahulu.');
    }

    if (provided) {
      const encrypted = CredentialVault.encryptSecret(provided);
      const now = new Date().toISOString();
      const payload = JSON.stringify({ encryptedApiKey: encrypted, updatedAt: now });
      db.raw
        .prepare(
          `INSERT INTO system_settings (key, value_json, updated_at)
           VALUES ('camoufox_omo_api_key', ?, ?)
           ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
        )
        .run(payload, now);
    }

    const prepared = ensureBundledChromiumExtensionsPrepared(effectiveKey);
    return {
      status: this.getFingerprintChromiumStatus(),
      verified: Boolean(prepared.omoApiKeyInjected && prepared.bundledExtensionsReady),
    };
  }

  private static getSavedCamoufoxOmoKeyRaw(): string | null {
    try {
      const row = db.raw
        .prepare(`SELECT value_json FROM system_settings WHERE key = 'camoufox_omo_api_key'`)
        .get() as { value_json?: string } | undefined;
      if (!row?.value_json) return null;
      const parsed = JSON.parse(row.value_json) as {
        encryptedApiKey?: ReturnType<typeof CredentialVault.encryptSecret> | null;
      };
      if (!parsed.encryptedApiKey) return null;
      const dec = CredentialVault.decryptSecret(parsed.encryptedApiKey).trim();
      return dec || null;
    } catch {
      return null;
    }
  }

  private static getSavedCamoufoxOmoKeyMeta(): { configured: boolean; hint: string | null } {
    const raw = this.getSavedCamoufoxOmoKeyRaw();
    if (!raw) return { configured: false, hint: null };
    const hint =
      raw.length > 8 ? `${raw.slice(0, 4)}••••${raw.slice(-4)}` : `${raw.slice(0, 2)}••••`;
    return { configured: true, hint };
  }

  public static getCamoufoxStatus(): CamoufoxStatus {
    const master = getMasterCamoufoxProfileStatus(this.getProfilesRootDir());
    const keyMeta = this.getSavedCamoufoxOmoKeyMeta();
    return {
      ...CamoufoxService.getStatus(),
      masterProfile: {
        ...master,
        omoApiKeyConfigured: Boolean(master.omoApiKeyConfigured || keyMeta.configured),
        omoApiKeyHint: keyMeta.hint,
      },
    };
  }

  public static startCamoufoxInstall(replace = false): CamoufoxStatus {
    const st = CamoufoxService.startInstallInBackground(replace);
    const full = this.getCamoufoxStatus();
    return {
      ...st,
      masterProfile: full.masterProfile,
    };
  }

  public static syncMasterCamoufoxProfile(
    sourceProfilePath?: string
  ): MasterCamoufoxProfileStatus {
    return createOrSyncMasterCamoufoxProfile({
      sourceProfilePath,
      profilesRootDir: this.getProfilesRootDir(),
    });
  }

  /**
   * Menyimpan API Key OMOcaptcha secara terenkripsi di database lokal (AES-256-GCM)
   * lalu langsung menyuntikkannya secara headless ke `data/master_camoufox_profile`
   * agar seluruh worker Camoufox (Headed & Headless) langsung menyelesaikan FunCaptcha otomatis.
   */
  public static async saveAndInjectCamoufoxOmoApiKey(params: {
    apiKey?: string;
    sourceProfilePath?: string;
  }): Promise<{ status: CamoufoxStatus; verified: boolean }> {
    const cleanInput = (params.apiKey || '').trim();
    const effectiveKey = cleanInput || this.getSavedCamoufoxOmoKeyRaw() || '';
    if (!effectiveKey) {
      throw new Error('Masukkan API Key OMOcaptcha terlebih dahulu.');
    }

    if (cleanInput) {
      const now = new Date().toISOString();
      const payload = JSON.stringify({
        encryptedApiKey: CredentialVault.encryptSecret(cleanInput),
        updatedAt: now,
      });
      db.raw
        .prepare(
          `INSERT INTO system_settings (key, value_json, updated_at)
           VALUES ('camoufox_omo_api_key', ?, ?)
           ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
        )
        .run(payload, now);
    }

    const masterCamDir = getMasterCamoufoxProfileDir(this.getProfilesRootDir());
    if (isFirefoxProfileLocked(masterCamDir)) {
      throw new Error(
        'Master Camoufox Profile sedang terbuka. Tutup jendela Setup Camoufox dulu lalu coba lagi.'
      );
    }

    createOrSyncMasterCamoufoxProfile({
      sourceProfilePath: params.sourceProfilePath,
      profilesRootDir: this.getProfilesRootDir(),
    });

    const inj = await CamoufoxService.injectOmoCaptchaApiKeyHeadless({
      profileDir: masterCamDir,
      apiKey: effectiveKey,
    });

    // Pastikan kunjungan omocaptcha.com/?api_key=... tidak meninggalkan history/cookie apa pun di Master Camoufox
    wipeAllBrowserHistoryAndSiteDataKeepExtensions(masterCamDir);

    // Sinkronkan juga API key yang sama ke paket OMOcaptcha MV3 milik Fingerprint Chromium
    ensureBundledChromiumExtensionsPrepared(effectiveKey);

    return {
      status: this.getCamoufoxStatus(),
      verified: inj.verified,
    };
  }

  /**
   * Membuka 1 jendela Camoufox normal (visible, tanpa proxy) langsung pada `data/master_camoufox_profile`
   * menuju URL userscript RAGE & `about:addons` agar operator dapat meninjau atau menambahkan ekstensi lain.
   */
  public static openMasterCamoufoxForSetup(params: {
    sourceProfilePath?: string;
    apiBaseUrl?: string;
  } = {}): CamoufoxStatus {
    const det = CamoufoxService.detectExecutable();
    if (!det.executablePath) {
      throw new Error(
        'Binary Camoufox belum terpasang di mesin ini. Klik "DOWNLOAD CAMOUFOX" terlebih dahulu.'
      );
    }

    const masterCamDir = getMasterCamoufoxProfileDir(this.getProfilesRootDir());
    if (!isFirefoxProfileLocked(masterCamDir)) {
      createOrSyncMasterCamoufoxProfile({
        sourceProfilePath: params.sourceProfilePath,
        profilesRootDir: this.getProfilesRootDir(),
      });
    }

    const baseUrl = (params.apiBaseUrl || 'http://127.0.0.1:4000').replace(/\/+$/, '');
    const userscriptUrl = `${baseUrl}/api/v1/registration/rage-autofill.user.js`;
    const child = spawn(
      det.executablePath,
      ['-no-remote', '-new-instance', '-profile', masterCamDir, userscriptUrl, 'about:addons'],
      {
        detached: true,
        stdio: 'ignore',
        env: {
          ...process.env,
          CAMOU_CONFIG_1: JSON.stringify({ allowAddonNewtab: true }),
        },
      }
    );
    child.unref();

    return this.getCamoufoxStatus();
  }

  public static syncMasterFirefoxProfile(
    sourceProfilePath?: string
  ): MasterFirefoxProfileStatus {
    const status = createOrSyncMasterFirefoxProfile({
      sourceProfilePath,
      profilesRootDir: this.getProfilesRootDir(),
      resetExisting: true,
    });
    // Ikut menyegarkan .xpi & history non-Roblox ke Master Camoufox (tetap mempertahankan storage native Camoufox)
    try {
      const camDir = getMasterCamoufoxProfileDir(this.getProfilesRootDir());
      if (hasValidMasterFirefoxProfile(camDir) && !isFirefoxProfileLocked(camDir)) {
        createOrSyncMasterCamoufoxProfile({
          sourceProfilePath,
          profilesRootDir: this.getProfilesRootDir(),
        });
      }
    } catch {
      // non-fatal
    }
    return status;
  }

  private static batchState: BatchRunState = {
    batchId: null,
    jobId: null,
    running: false,
    paused: false,
    pausedAt: null,
    accumulatedPauseMs: 0,
    totalTarget: 0,
    completedCount: 0,
    failedCount: 0,
    replacedCount: 0,
    activeWorkerCount: 0,
    config: null,
    workers: [],
    registeredLines: [],
    startedAt: null,
    updatedAt: null,
    proxyTotalBytes: 0,
    proxyTotalBlockedRequests: 0,
    proxyTopHosts: [],
  };
  private static stopRequested = false;
  private static pauseRequested = false;
  private static pauseStartedAtMs: number | null = null;

  private static syncLiveProxyStats(): void {
    let totalBytes = 0;
    let totalBlocked = 0;
    const hostTotals = new Map<string, number>();
    const now = Date.now();
    for (const w of this.batchState.workers) {
      const bridge = this.persistentManualBridges.get(w.workerId);
      if (bridge) {
        const stats = bridge.getStats();
        w.proxyBytes = stats.bytesTransferred;
        w.proxyBlockedRequests = stats.blockedRequests;
        if (stats.topHosts) {
          for (const entry of stats.topHosts) {
            hostTotals.set(entry.host, (hostTotals.get(entry.host) ?? 0) + entry.bytes);
          }
        }
      }
      if (
        w.deadlineAt &&
        (w.state === 'WAITING_REGISTRATION' || w.state === 'OPENING_BROWSER')
      ) {
        w.remainingSeconds = Math.max(0, Math.ceil((w.deadlineAt - now) / 1000));
      } else {
        w.remainingSeconds = null;
      }
      totalBytes += w.proxyBytes ?? 0;
      totalBlocked += w.proxyBlockedRequests ?? 0;
    }
    this.batchState.proxyTotalBytes = totalBytes;
    this.batchState.proxyTotalBlockedRequests = totalBlocked;
    this.batchState.proxyTopHosts = Array.from(hostTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([host, bytes]) => ({ host, bytes }));
  }

  /**
   * Menandai kandidat bermasalah/timeout sebagai FAILED dan langsung membuat 1 kandidat
   * username+password baru yang fresh agar target jumlah akun batch tetap terpenuhi.
   */
  public static createReplacementCandidate(params: {
    failedCandidateId: string;
    reason: string;
    jobId: string;
    usernamePrefix: string;
    usernameLength: number;
    passwordPrefix: string;
    passwordLength: number;
    performedById: string | null;
  }): GeneratedCandidateDTO {
    const now = new Date().toISOString();
    const existing = db.raw
      .prepare('SELECT candidate_username, registration_state FROM generated_account_data WHERE id = ?')
      .get(params.failedCandidateId) as
      | { candidate_username: string; registration_state: string }
      | undefined;

    db.transaction(() => {
      if (existing && existing.registration_state !== 'REGISTERED') {
        db.raw
          .prepare(
            `UPDATE generated_account_data
             SET registration_state = 'FAILED',
                 last_error = ?,
                 attempt_count = attempt_count + 1,
                 updated_at = ?
             WHERE id = ? AND registration_state != 'REGISTERED'`
          )
          .run(params.reason.slice(0, 500), now, params.failedCandidateId);

        db.raw
          .prepare(
            `INSERT INTO registration_events (
              id, candidate_id, account_id, job_id, event_type,
              status_before, status_after, roblox_user_id, roblox_username, notes, performed_by_id, created_at
            ) VALUES (?, ?, NULL, ?, 'WORKER_TIMEOUT_OR_ERROR', ?, 'FAILED', NULL, ?, ?, ?, ?)`
          )
          .run(
            crypto.randomUUID(),
            params.failedCandidateId,
            params.jobId,
            existing.registration_state,
            existing.candidate_username,
            params.reason.slice(0, 500),
            params.performedById,
            now
          );
      }
    });

    const gen = GeneratorService.generateBatch({
      quantity: 1,
      prefix: params.usernamePrefix,
      suffix: '',
      length: params.usernameLength,
      passwordPrefix: params.passwordPrefix,
      passwordLength: params.passwordLength,
      includeSymbols: true,
      jobId: params.jobId,
      createdById: params.performedById,
    });
    const replacement = gen.candidates[0];

    db.raw
      .prepare(
        `UPDATE generated_account_data
         SET registration_state = 'VERIFICATION_REQUIRED', updated_at = ?
         WHERE id = ?`
      )
      .run(new Date().toISOString(), replacement.id);

    JobManager.recalculateJobCounters(params.jobId);
    replacement.registrationState = 'VERIFICATION_REQUIRED';
    return replacement;
  }

  private static async getOrStartWorkerBridge(
    workerId: number,
    proxy: ParsedProxy,
    options: ProxyBridgeOptions
  ): Promise<LocalProxyBridge | null> {
    if (/^socks/i.test(proxy.server)) {
      return null;
    }
    const bridgeOptions: ProxyBridgeOptions = {
      ...options,
      onChinaRedirect:
        options.onChinaRedirect ??
        ((host: string) => {
          this.notifyManualSignupError(
            workerId,
            `IP China terdeteksi (redirect ke ${host} / 404 nginx)`
          );
        }),
    };
    let bridge = this.persistentManualBridges.get(workerId) ?? null;
    if (bridge) {
      bridge.updateUpstream({ ...proxy, ...bridgeOptions });
    } else {
      bridge = await LocalProxyBridge.start({ ...proxy, ...bridgeOptions });
      this.persistentManualBridges.set(workerId, bridge);
    }
    return bridge;
  }

  public static getSessionStatus(candidateId: string): AssistedSessionStatus | null {
    return this.sessions.get(candidateId) ?? null;
  }

  public static getBatchState(): BatchRunState {
    this.syncLiveProxyStats();
    return this.batchState;
  }

  public static getBatchRegisteredLinesFull(): string[] {
    return this.batchRegisteredLinesFull;
  }

  public static getProfilesRootDir(): string {
    const dir = path.resolve(process.cwd(), 'data', 'worker_profiles');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    return dir;
  }

  public static async getPurBrowserStatus(
    apiBaseUrl?: string,
    apiToken?: string
  ): Promise<PurBrowserStatusInfo> {
    return checkPurBrowserStatus({
      apiBaseUrl: apiBaseUrl || DEFAULT_PUR_BROWSER_API_URL,
      apiToken: apiToken || undefined,
    });
  }

  public static resolveWorkerBrowserVariant(
    requested: BrowserVariant,
    workerId: number
  ):
    | 'CHROME'
    | 'CHROME_MANUAL'
    | 'EDGE_MANUAL'
    | 'PUR_BROWSER'
    | 'CHROME_FINGERPRINT'
    | 'FINGERPRINT_CHROMIUM'
    | 'EDGE'
    | 'FIREFOX'
    | 'FIREFOX_MAIN'
    | 'FIREFOX_MANUAL'
    | 'CAMOUFOX_MANUAL'
    | 'CHROMIUM' {
    if (requested !== 'ROTATE') {
      return requested;
    }
    const rotation: Array<'CHROME' | 'EDGE' | 'FIREFOX_MAIN'> = [
      'CHROME',
      'EDGE',
      'FIREFOX_MAIN',
    ];
    return rotation[(workerId - 1) % rotation.length];
  }

  public static prepareWorkerProfileDir(
    variant:
      | 'CHROME'
      | 'CHROME_MANUAL'
      | 'EDGE_MANUAL'
      | 'PUR_BROWSER'
      | 'CHROME_FINGERPRINT'
      | 'FINGERPRINT_CHROMIUM'
      | 'EDGE'
      | 'FIREFOX'
      | 'FIREFOX_MAIN'
      | 'CHROMIUM',
    workerId: number,
    clearBeforeRun: boolean,
    preserveCache = false
  ): string {
    const root = this.getProfilesRootDir();
    const folderName = `${variant.toLowerCase()}_worker_profile_${workerId}`;
    const fullPath = path.join(root, folderName);

    if (clearBeforeRun && fs.existsSync(fullPath)) {
      if (preserveCache) {
        if (variant === 'FIREFOX' || variant === 'FIREFOX_MAIN') {
          // Mode Firefox terisolasi dengan Data Saver: pertahankan ekstensi & cache CDN statis aman saja,
          // bersihkan seluruh cookie, storage (default/permanent/temporary), storage.sqlite, history, sessionstore, HSTS, & cache anti-bot
          clearRobloxAuthCookiesInSqlite(fullPath);
          clearRobloxAndCaptchaStorage(fullPath);
          clearRobloxPlacesHistoryInSqlite(fullPath);
          if (!isFirefoxProfileLocked(fullPath)) {
            removeStaleFirefoxSessionFiles(fullPath);
          }
          purgePoisonedRoblox301Cache(fullPath);
          for (const rel of [
            'cookies.sqlite',
            'cookies.sqlite-wal',
            'cookies.sqlite-shm',
            'cookies.sqlite.bak',
            'webappsstore.sqlite',
            'webappsstore.sqlite-wal',
            'webappsstore.sqlite-shm',
            'places.sqlite',
            'places.sqlite-wal',
            'places.sqlite-shm',
            'favicons.sqlite',
            'favicons.sqlite-wal',
            'favicons.sqlite-shm',
            'permissions.sqlite',
            'formhistory.sqlite',
            'content-prefs.sqlite',
            'content-prefs.sqlite-wal',
            'bounce-tracking-protection.sqlite',
            'protections.sqlite',
            'serviceworker.txt',
          ]) {
            try {
              fs.rmSync(path.join(fullPath, rel), { recursive: true, force: true });
            } catch {
              // ignore if locked
            }
          }
          for (const bucket of ['default', 'permanent', 'temporary']) {
            const bdir = path.join(fullPath, 'storage', bucket);
            if (!fs.existsSync(bdir)) continue;
            try {
              for (const entry of fs.readdirSync(bdir)) {
                if (entry.startsWith('moz-extension+++') || entry === 'chrome') continue;
                try {
                  fs.rmSync(path.join(bdir, entry), { recursive: true, force: true });
                } catch {
                  // ignore
                }
              }
            } catch {
              // ignore
            }
          }
          for (const lsFile of ['ls-archive.sqlite', 'ls-archive.sqlite-wal', 'ls-archive.sqlite-shm']) {
            try {
              fs.rmSync(path.join(fullPath, 'storage', lsFile), { force: true });
            } catch {
              // ignore
            }
          }
        } else {
          // Hemat kuota & pertahankan ekstensi: simpan Cache JS/CSS & Extensions, hapus cookie & storage situs saja
          const sessionItems = [
            'SingletonLock',
            'SingletonSocket',
            'SingletonCookie',
            'lockfile',
            'Default/Cookies',
            'Default/Cookies-journal',
            'Default/Network/Cookies',
            'Default/Network/Cookies-journal',
            'Default/Local Storage',
            'Default/Session Storage',
            'Default/Sessions',
            'Default/Current Session',
            'Default/Current Tabs',
            'Default/Last Session',
            'Default/Last Tabs',
            'cookies.sqlite',
            'cookies.sqlite-wal',
            'cookies.sqlite-shm',
          ];
          for (const rel of sessionItems) {
            try {
              fs.rmSync(path.join(fullPath, rel), { recursive: true, force: true });
            } catch {
              // ignore if locked
            }
          }
          // Tandai exit_type=Normal di Default/Preferences agar Chrome tidak memulihkan tab crash atau force-close
          const prefPath = path.join(fullPath, 'Default', 'Preferences');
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
          const idbDir = path.join(fullPath, 'Default', 'IndexedDB');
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
        }
      } else {
        try {
          fs.rmSync(fullPath, { recursive: true, force: true });
        } catch {
          // ignore if locked
        }
      }
    }

    if (!fs.existsSync(fullPath)) {
      fs.mkdirSync(fullPath, { recursive: true, mode: 0o700 });
    }
    return fullPath;
  }

  public static getChromeExtensionsCustomDir(): string {
    const dir = path.resolve(process.cwd(), 'data', 'chrome_extensions');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    const readmePath = path.join(dir, 'README.txt');
    if (!fs.existsSync(readmePath)) {
      try {
        fs.writeFileSync(
          readmePath,
          `========================================================
  data/chrome_extensions - Drop-in Ekstensi Chrome/Chromium
========================================================
Taruh folder ekstensi Chrome unpacked (berisi manifest.json)
di dalam folder ini, misalnya:
  data/chrome_extensions/ekstensi_anda/manifest.json

Setiap worker Chrome Fingerprint / Chrome / Edge / Chromium
akan otomatis memuat semua ekstensi yang ada di sini.
`,
          'utf8'
        );
      } catch {
        // ignore non-fatal README write error
      }
    }
    return dir;
  }

  private static scanChromiumProfileDirExtensions(defProf: string | null): DetectedChromeExtension[] {
    const out: DetectedChromeExtension[] = [];
    if (!defProf) return out;
    const extRoot = path.join(defProf, 'Extensions');
    if (fs.existsSync(extRoot)) {
      try {
        for (const id of fs.readdirSync(extRoot)) {
          if (id === 'Temp' || CHROME_BUILTIN_EXTENSION_IDS.has(id)) continue;
          const idDir = path.join(extRoot, id);
          if (!fs.statSync(idDir).isDirectory()) continue;
          const versions = fs
            .readdirSync(idDir)
            .filter((v) => fs.existsSync(path.join(idDir, v, 'manifest.json')))
            .sort();
          if (versions.length === 0) continue;
          const ver = versions[versions.length - 1];
          const verPath = path.join(idDir, ver);
          try {
            const mf = JSON.parse(
              fs.readFileSync(path.join(verPath, 'manifest.json'), 'utf8')
            ) as { name?: string; version?: string; default_locale?: string };
            const resolvedName = resolveChromeExtensionName(
              verPath,
              mf.name || id,
              mf.default_locale
            );
            out.push({
              id,
              name: resolvedName,
              version: mf.version || ver,
              path: verPath,
              source: 'CHROME_PROFILE',
            });
          } catch {
            // ignore malformed manifest
          }
        }
      } catch {
        // ignore scan error
      }
    }

    const seenUnpackedPaths = new Set<string>();
    for (const prefFile of ['Secure Preferences', 'Preferences']) {
      const prefPath = path.join(defProf, prefFile);
      if (!fs.existsSync(prefPath)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(prefPath, 'utf8')) as {
          extensions?: {
            settings?: Record<
              string,
              {
                location?: number;
                path?: string;
                state?: number;
                disable_reasons?: unknown;
              }
            >;
          };
        };
        const settings = parsed?.extensions?.settings;
        if (!settings || typeof settings !== 'object') continue;
        for (const [id, entry] of Object.entries(settings)) {
          if (!entry || typeof entry !== 'object' || CHROME_BUILTIN_EXTENSION_IDS.has(id)) continue;
          if (entry.state === 0) continue;
          if (Array.isArray(entry.disable_reasons) && entry.disable_reasons.length > 0) continue;
          if (typeof entry.disable_reasons === 'number' && entry.disable_reasons > 0) continue;
          const rawPath = typeof entry.path === 'string' ? entry.path.trim() : '';
          if (!rawPath || !path.isAbsolute(rawPath)) continue;
          const resolvedPath = path.resolve(rawPath);
          const normKey = resolvedPath.toLowerCase();
          if (seenUnpackedPaths.has(normKey)) continue;
          const mfPath = path.join(resolvedPath, 'manifest.json');
          if (!fs.existsSync(mfPath)) continue;
          seenUnpackedPaths.add(normKey);
          try {
            const mf = JSON.parse(fs.readFileSync(mfPath, 'utf8')) as {
              name?: string;
              version?: string;
              default_locale?: string;
            };
            out.push({
              id,
              name: resolveChromeExtensionName(resolvedPath, mf.name || id, mf.default_locale),
              version: mf.version || 'unpacked',
              path: resolvedPath,
              source: 'CHROME_UNPACKED',
            });
          } catch {
            // ignore malformed manifest
          }
        }
      } catch {
        // ignore malformed preferences JSON
      }
    }
    return out;
  }

  public static detectChromeExtensions(): ChromeExtensionInfo {
    const localAppData =
      process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const candidateUserData = path.join(localAppData, 'Google', 'Chrome', 'User Data');
    const userDataDir = fs.existsSync(candidateUserData) ? candidateUserData : null;
    const defProf =
      userDataDir && fs.existsSync(path.join(userDataDir, 'Default'))
        ? path.join(userDataDir, 'Default')
        : null;
    const candidateEdgeUserData = path.join(localAppData, 'Microsoft', 'Edge', 'User Data');
    const edgeUserDataDir = fs.existsSync(candidateEdgeUserData) ? candidateEdgeUserData : null;
    const edgeDefProf =
      edgeUserDataDir && fs.existsSync(path.join(edgeUserDataDir, 'Default'))
        ? path.join(edgeUserDataDir, 'Default')
        : null;
    const customExtensionsDir = this.getChromeExtensionsCustomDir();
    const extensions: DetectedChromeExtension[] = this.scanChromiumProfileDirExtensions(defProf);
    const edgeExtensions: DetectedChromeExtension[] =
      this.scanChromiumProfileDirExtensions(edgeDefProf);

    const customExts: DetectedChromeExtension[] = [];
    if (fs.existsSync(customExtensionsDir)) {
      const tryPushCustomExtDir = (extId: string, extDir: string): boolean => {
        const mfPath = path.join(extDir, 'manifest.json');
        if (!fs.existsSync(mfPath)) return false;
        try {
          const mf = JSON.parse(fs.readFileSync(mfPath, 'utf8')) as {
            name?: string;
            version?: string;
            default_locale?: string;
          };
          customExts.push({
            id: extId,
            name: resolveChromeExtensionName(extDir, mf.name || extId, mf.default_locale),
            version: mf.version || 'custom',
            path: extDir,
            source: 'CUSTOM_DIR',
          });
          return true;
        } catch {
          return false;
        }
      };

      try {
        for (const folder of fs.readdirSync(customExtensionsDir)) {
          const full = path.join(customExtensionsDir, folder);
          try {
            if (!fs.statSync(full).isDirectory()) continue;
          } catch {
            continue;
          }
          if (tryPushCustomExtDir(folder, full)) continue;
          // Dukung juga 1 tingkat subfolder (mis. hasil ekstrak zip -> data/chrome_extensions/ext/ext/manifest.json)
          try {
            for (const sub of fs.readdirSync(full)) {
              const subFull = path.join(full, sub);
              try {
                if (!fs.statSync(subFull).isDirectory()) continue;
              } catch {
                continue;
              }
              if (tryPushCustomExtDir(`${folder}/${sub}`, subFull)) {
                break;
              }
            }
          } catch {
            // ignore nested scan error
          }
        }
      } catch {
        // ignore
      }
    }
    extensions.push(...customExts);
    edgeExtensions.push(...customExts);

    const apiBase = `http://127.0.0.1:${env.PORT || 4000}`;
    const chromeMainExtensionDir = ensureChromeMainAutofillExtension(apiBase, undefined, {
      stripDecorativeMedia: true,
    });
    const templateProfile = getChromeMainTemplateProfileInfo(this.getProfilesRootDir(), 'CHROME');
    const edgeTemplateProfile = getChromeMainTemplateProfileInfo(this.getProfilesRootDir(), 'EDGE');

    return {
      userDataDir,
      sourceProfileDir: defProf,
      customExtensionsDir,
      extensions,
      runtime: detectChromeRuntimeStatus(),
      chromeMainExtensionDir,
      chromeMainWebhookUrl: `${apiBase}/api/v1/registration/chrome-extension-webhook`,
      templateProfile,
      edgeUserDataDir,
      edgeSourceProfileDir: edgeDefProf,
      edgeExtensions,
      edgeTemplateProfile,
    };
  }

  /**
   * Menyinkronkan ekstensi Google Chrome beserta pengaturannya (API key OMOcaptcha/YesCaptcha,
   * userscript Violentmonkey di IndexedDB, Extension State, Preferences, Secure Preferences, Local State)
   * dari profil Chrome utama pengguna ke profil worker Chrome/Edge/Chromium.
   */
  public static syncChromeExtensionsToWorkerProfile(
    workerProfileDir: string,
    force = false
  ): ChromeExtensionInfo {
    const info = this.detectChromeExtensions();
    if (!info.userDataDir || !info.sourceProfileDir) {
      return info;
    }

    const targetDefault = path.join(workerProfileDir, 'Default');
    fs.mkdirSync(targetDefault, { recursive: true, mode: 0o700 });

    const stampPath = path.join(workerProfileDir, '.rage-chrome-ext-sync.json');
    const extSignature = info.extensions.map((e) => `${e.id}@${e.version}`).join(',');
    let alreadySynced = false;
    if (
      !force &&
      fs.existsSync(stampPath) &&
      fs.existsSync(path.join(targetDefault, 'Extensions')) &&
      fs.existsSync(path.join(targetDefault, 'Secure Preferences'))
    ) {
      try {
        const stamp = JSON.parse(fs.readFileSync(stampPath, 'utf8')) as { sig?: string };
        if (stamp.sig === extSignature) {
          alreadySynced = true;
        }
      } catch {
        alreadySynced = false;
      }
    }

    if (alreadySynced) {
      return info;
    }

    const localStateSrc = path.join(info.userDataDir, 'Local State');
    if (fs.existsSync(localStateSrc)) {
      try {
        fs.copyFileSync(localStateSrc, path.join(workerProfileDir, 'Local State'));
      } catch {
        // ignore
      }
    }

    for (const file of ['Preferences', 'Secure Preferences']) {
      const src = path.join(info.sourceProfileDir, file);
      if (fs.existsSync(src)) {
        try {
          fs.copyFileSync(src, path.join(targetDefault, file));
        } catch {
          // ignore
        }
      }
    }

    for (const folder of [
      'Extensions',
      'Local Extension Settings',
      'Sync Extension Settings',
      'Extension State',
      'Extension Rules',
    ]) {
      const srcDir = path.join(info.sourceProfileDir, folder);
      if (fs.existsSync(srcDir)) {
        try {
          fs.cpSync(srcDir, path.join(targetDefault, folder), {
            recursive: true,
            force: true,
          });
        } catch {
          // ignore locked files
        }
      }
    }

    const srcIdb = path.join(info.sourceProfileDir, 'IndexedDB');
    if (fs.existsSync(srcIdb)) {
      const dstIdb = path.join(targetDefault, 'IndexedDB');
      fs.mkdirSync(dstIdb, { recursive: true, mode: 0o700 });
      try {
        for (const entry of fs.readdirSync(srcIdb)) {
          if (!entry.startsWith('chrome-extension_')) continue;
          try {
            fs.cpSync(path.join(srcIdb, entry), path.join(dstIdb, entry), {
              recursive: true,
              force: true,
            });
          } catch {
            // ignore locked leveldb file
          }
        }
      } catch {
        // ignore
      }
    }

    try {
      fs.writeFileSync(
        stampPath,
        JSON.stringify({ sig: extSignature, syncedAt: new Date().toISOString() }),
        'utf8'
      );
    } catch {
      // ignore
    }

    return info;
  }

  public static syncChromeExtensionsToAllWorkers(workerCount = 5): {
    syncedWorkers: number;
    info: ChromeExtensionInfo;
  } {
    const info = this.detectChromeExtensions();
    const cloneSrc = this.resolveChromeMainCloneSource(info, 'CHROME');
    const edgeCloneSrc = this.resolveChromeMainCloneSource(info, 'EDGE');
    const root = this.getProfilesRootDir();
    const maxW = Math.max(1, workerCount);
    let syncedWorkers = 0;
    for (let w = 1; w <= maxW; w++) {
      this.syncChromeExtensionsToWorkerProfile(path.join(root, `chrome_worker_profile_${w}`), true);
      if (cloneSrc.sourceUserDataDir && cloneSrc.sourceProfileDir) {
        cloneChromeMainProfileToWorker({
          sourceUserDataDir: cloneSrc.sourceUserDataDir,
          sourceProfileDir: cloneSrc.sourceProfileDir,
          workerProfileDir: path.join(root, `chrome_main_sync_worker_${w}`),
          resetWorkerHistory: true,
        });
      } else {
        this.syncChromeExtensionsToWorkerProfile(
          path.join(root, `chrome_main_sync_worker_${w}`),
          true
        );
      }
      if (edgeCloneSrc.sourceUserDataDir && edgeCloneSrc.sourceProfileDir) {
        cloneChromeMainProfileToWorker({
          sourceUserDataDir: edgeCloneSrc.sourceUserDataDir,
          sourceProfileDir: edgeCloneSrc.sourceProfileDir,
          workerProfileDir: path.join(root, `edge_main_sync_worker_${w}`),
          resetWorkerHistory: true,
        });
      }
      this.syncChromeExtensionsToWorkerProfile(
        path.join(root, `chrome_fingerprint_worker_profile_${w}`),
        true
      );
      syncedWorkers++;
    }
    return { syncedWorkers, info };
  }

  public static resetAllWorkerProfiles(): {
    clearedFolders: number;
    skippedLockedFolders: number;
    rootPath: string;
  } {
    const root = this.getProfilesRootDir();
    let clearedFolders = 0;
    let skippedLockedFolders = 0;
    const trashParent = path.resolve(root, '..', 'worker_profiles_trash');
    const trashBatchDir = path.join(trashParent, `purge_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`);
    let movedToTrash = false;

    if (fs.existsSync(root)) {
      for (const entry of fs.readdirSync(root)) {
        const full = path.join(root, entry);
        try {
          if (!movedToTrash) {
            fs.mkdirSync(trashBatchDir, { recursive: true, mode: 0o700 });
          }
          // Rename instan (<1 ms pada NTFS) agar server tidak freeze menghapus puluhan ribu file cache2
          fs.renameSync(full, path.join(trashBatchDir, entry));
          movedToTrash = true;
          clearedFolders++;
        } catch {
          try {
            fs.rmSync(full, { recursive: true, force: true });
            clearedFolders++;
          } catch {
            skippedLockedFolders++;
          }
        }
      }
    }

    if (movedToTrash || fs.existsSync(trashParent)) {
      void fs.promises
        .rm(trashParent, { recursive: true, force: true, maxRetries: 2, retryDelay: 250 })
        .catch(() => { });
    }

    return { clearedFolders, skippedLockedFolders, rootPath: root };
  }

  public static saveProxyConfig(params: { useProxy: boolean; proxyText: string }): {
    configured: boolean;
    useProxy: boolean;
    proxyText: string;
  } {
    const cleanText = params.proxyText.slice(0, 32768);
    const encrypted = cleanText ? CredentialVault.encryptSecret(cleanText) : null;
    const now = new Date().toISOString();
    const payload = JSON.stringify({
      useProxy: Boolean(params.useProxy),
      encryptedProxyText: encrypted,
      updatedAt: now,
    });
    db.raw
      .prepare(
        `INSERT INTO system_settings (key, value_json, updated_at)
         VALUES ('proxy_config', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(payload, now);

    return {
      configured: true,
      useProxy: Boolean(params.useProxy),
      proxyText: cleanText,
    };
  }

  public static getProxyConfig(): {
    configured: boolean;
    useProxy: boolean;
    proxyText: string;
  } {
    const row = db.raw
      .prepare(`SELECT value_json FROM system_settings WHERE key = 'proxy_config'`)
      .get() as { value_json: string } | undefined;
    if (!row) {
      return { configured: false, useProxy: false, proxyText: '' };
    }
    try {
      const parsed = JSON.parse(row.value_json) as {
        useProxy?: boolean;
        encryptedProxyText?: ReturnType<typeof CredentialVault.encryptSecret> | null;
      };
      const decrypted = parsed.encryptedProxyText
        ? CredentialVault.decryptSecret(parsed.encryptedProxyText)
        : '';
      return {
        configured: true,
        useProxy: Boolean(parsed.useProxy),
        proxyText: decrypted,
      };
    } catch {
      return { configured: false, useProxy: false, proxyText: '' };
    }
  }

  /**
   * Mengekstrak URL/string proxy dari baris mentah, termasuk format perintah:
   * - `curl -x "http://user:pass@host:port" https://...`
   * - `curl -U "user:pass" -x "host:port" "https://..."` (format Decodo / Smartproxy)
   * - `curl --proxy 'http://host:port' --proxy-user 'user:pass' https://...` (format QuanticData, termasuk `curl.exe` & `--proxy=`)
   */
  public static extractProxyFromLine(raw: string): string {
    const trimmed = raw
      .replace(/\\\r?\n/g, ' ')
      .replace(/\^\r?\n/g, ' ')
      .trim();
    if (!trimmed) return '';

    if (/^curl(?:\.exe)?\b/i.test(trimmed)) {
      const proxyMatch = trimmed.match(/(?:^|\s)(?:-x|--proxy)(?:\s+|=)(?:["']([^"']+)["']|(\S+))/i);
      const userMatch = trimmed.match(/(?:^|\s)(?:-U|--proxy-user)(?:\s+|=)(?:["']([^"']+)["']|(\S+))/i);
      if (proxyMatch) {
        let proxyRaw = (proxyMatch[1] || proxyMatch[2] || '').trim();
        const proxyUserRaw = userMatch ? (userMatch[1] || userMatch[2] || '').trim() : '';
        if (proxyUserRaw && !proxyRaw.includes('@')) {
          const colonIdx = proxyUserRaw.indexOf(':');
          const encodedUser =
            colonIdx !== -1
              ? `${encodeURIComponent(proxyUserRaw.slice(0, colonIdx))}:${encodeURIComponent(proxyUserRaw.slice(colonIdx + 1))}`
              : encodeURIComponent(proxyUserRaw);
          const protoMatch = proxyRaw.match(/^([a-z0-9]+:\/\/)(.+)$/i);
          if (protoMatch) {
            proxyRaw = `${protoMatch[1]}${encodedUser}@${protoMatch[2]}`;
          } else {
            proxyRaw = `http://${encodedUser}@${proxyRaw}`;
          }
        }
        return proxyRaw;
      }
    }

    return trimmed.replace(/^["']|["']$/g, '').trim();
  }

  /**
   * Menggabungkan perintah `curl` multi-baris (`\` / `^` atau lanjutan flag `--proxy-user` / `-U` / `--proxy` / `-x`)
   * lalu memperluas rentang port sticky (`:10000-10019` atau `:10000..10019`) menjadi daftar proxy individual.
   */
  public static expandProxyLines(rawLines: string[]): string[] {
    const mergedLines: string[] = [];
    for (const rawLine of rawLines) {
      const cur = rawLine.trim();
      if (!cur) continue;
      if (mergedLines.length > 0) {
        const prev = mergedLines[mergedLines.length - 1];
        if (/[\\^]$/.test(prev)) {
          mergedLines[mergedLines.length - 1] = `${prev.replace(/[\\^]+$/, '').trim()} ${cur}`;
          continue;
        }
        if (/^curl(?:\.exe)?\b/i.test(prev) && /^(?:--proxy(?:-user)?|-x|-U|https?:\/\/)/i.test(cur)) {
          mergedLines[mergedLines.length - 1] = `${prev} ${cur}`;
          continue;
        }
      }
      mergedLines.push(cur);
    }

    const expanded: string[] = [];
    for (const line of mergedLines) {
      const extracted = this.extractProxyFromLine(line);
      if (!extracted) continue;

      const rangeMatch = extracted.match(/^(.*?:)(\d{2,5})(?:-|\.\.)(\d{2,5})$/);
      if (rangeMatch) {
        const prefix = rangeMatch[1];
        const startPort = Number(rangeMatch[2]);
        const endPort = Number(rangeMatch[3]);
        if (startPort > 0 && endPort >= startPort && endPort <= 65535) {
          const count = Math.min(200, endPort - startPort + 1);
          for (let i = 0; i < count; i++) {
            expanded.push(`${prefix}${startPort + i}`);
          }
          continue;
        }
      }

      expanded.push(extracted);
    }
    return expanded;
  }

  /**
   * Parses a proxy string into Playwright/LocalProxyBridge proxy options.
   * Supports formats:
   * - ip:port
   * - user:pass@ip:port
   * - http://ip:port | https://ip:port
   * - http://user:pass@ip:port | https://user:pass@ip:port
   * - ip:port:user:pass | http://ip:port:user:pass
   * - user:pass:host:port | https://user:pass:host:port (Evomi format)
   * - curl -x "http://user:pass@ip:port" https://...
   */
  public static parseProxyString(raw: string): ParsedProxy | null {
    const trimmed = this.extractProxyFromLine(raw);
    if (!trimmed) return null;

    const isValidPort = (part: string): boolean => {
      if (!/^\d{1,5}$/.test(part)) return false;
      const n = Number(part);
      return n >= 1 && n <= 65535;
    };

    const protoMatch = trimmed.match(/^(https?|socks5?):\/\/(.+)$/i);
    const explicitProto = protoMatch ? `${protoMatch[1].toLowerCase()}:` : null;
    const cleanBody = (protoMatch ? protoMatch[2] : trimmed).replace(/\/+$/, '');

    if (!cleanBody.includes('@') && !cleanBody.includes('/') && !cleanBody.includes('[')) {
      const colonParts = cleanBody.split(':');
      if (colonParts.length === 4) {
        const [p0, p1, p2, p3] = colonParts;
        const p1IsPort = isValidPort(p1);
        const p3IsPort = isValidPort(p3);
        const isUserPassHostPort =
          p3IsPort && (!p1IsPort || (p2.includes('.') && !p0.includes('.')));

        if (isUserPassHostPort) {
          const [username, password, host, port] = colonParts;
          const proto =
            explicitProto ??
            (host.trim().toLowerCase().endsWith('.evomi-proxy.com') ||
              host.trim().toLowerCase() === 'evomi-proxy.com'
              ? 'https:'
              : 'http:');
          return {
            server: `${proto}//${host}:${port}`,
            username,
            password,
            display: `${host}:${port} (auth)`,
          };
        }

        const [host, port, username, password] = colonParts;
        const proto =
          explicitProto ??
          (host.trim().toLowerCase().endsWith('.evomi-proxy.com') ||
            host.trim().toLowerCase() === 'evomi-proxy.com'
            ? 'https:'
            : 'http:');
        return {
          server: `${proto}//${host}:${port}`,
          username,
          password,
          display: `${host}:${port} (auth)`,
        };
      }
    }

    const withProtocol = /^https?:\/\/|^socks5?:\/\//i.test(trimmed)
      ? trimmed
      : `http://${trimmed}`;

    try {
      const url = new URL(withProtocol);
      const defaultPort = url.protocol === 'https:' ? '443' : '80';
      const resolvedPort = url.port || defaultPort;
      const server = `${url.protocol}//${url.hostname}:${resolvedPort}`;
      const username = url.username ? decodeURIComponent(url.username) : undefined;
      const password = url.password ? decodeURIComponent(url.password) : undefined;
      return {
        server,
        username,
        password,
        display: `${url.hostname}:${resolvedPort}${username ? ' (auth)' : ''}`,
      };
    } catch {
      return {
        server: withProtocol,
        display: trimmed,
      };
    }
  }

  /**
   * Menghasilkan proxy sticky UNIK untuk 1 akun agar tidak pernah memakai ulang IP lama:
   * - Untuk DataImpulse (`*.dataimpulse.com`), membuat `;sessid.<unik>` di port 823 (unlimited sticky sessions).
   * - Untuk Evomi (`*.evomi-proxy.com`, `*.evomi.com`), menyisipkan/merotasi `_session-<8alnum>` pada password (atau username jika tag ada di username) sambil mempertahankan `_country-XX` / `_lifetime-XX`.
   * - Untuk HProxy (`*.hproxy.com`), menyisipkan/merotasi `-session-<unik>` pada username.
   * - Untuk format template (`{SESSION}` / `{RAND}`), menyisipkan token acak per akun.
   * - Untuk proxy statis biasa, mengembalikan proxy asli (`isDynamicSession: false`) agar mode strict tidak mengulanginya.
   */
  public static allocateUniqueStickyProxy(
    baseProxy: ParsedProxy,
    attemptNumber: number,
    workerId: number,
    stickyMode: ProxyStickyMode = 'SESSION_ID'
  ): { proxy: ParsedProxy; isDynamicSession: boolean } {
    const token = allocateFreshStickyToken(`rg${workerId}a${attemptNumber}`);
    let hostLower = '';
    let hproxyStickyServer = baseProxy.server;
    let hproxyStickyDisplayHost = '';

    try {
      const u = new URL(baseProxy.server);
      hostLower = u.hostname.trim().toLowerCase();
      if (isHProxyGatewayHost(hostLower)) {
        const rawPort = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
        const stickyPort = resolveHProxyStickyPort(hostLower, rawPort);
        hproxyStickyServer = `${u.protocol}//${u.hostname}:${stickyPort}`;
        hproxyStickyDisplayHost = `${u.hostname}:${stickyPort}`;
      }
      const baseUser = baseProxy.username || '';
      if (isDataImpulseProxy(u.hostname, baseUser)) {
        const cleanUser = baseUser.replace(/;sessid\.[^;]*/gi, '');
        if (stickyMode === 'STICKY_PORT') {
          const currentPort = Number(u.port || 10000);
          const startOffset =
            currentPort >= 10000 && currentPort <= 20000 ? currentPort - 10000 : 0;
          const nextPort = 10000 + ((startOffset + Math.max(0, attemptNumber - 1)) % 10001);
          return {
            proxy: {
              server: `${u.protocol}//${u.hostname}:${nextPort}`,
              username: cleanUser || undefined,
              password: baseProxy.password,
              display: `${u.hostname}:${nextPort} (sticky-port)`,
            },
            isDynamicSession: true,
          };
        }
        const nextUser = cleanUser ? `${cleanUser};sessid.${token}` : `sessid.${token}`;
        return {
          proxy: {
            server: `${u.protocol}//${u.hostname}:823`,
            username: nextUser,
            password: baseProxy.password,
            display: `${u.hostname}:823 [${token}] (sticky)`,
          },
          isDynamicSession: true,
        };
      }

      // Dukungan Decodo / Smartproxy (*.decodo.com, *.smartproxy.com):
      // Jika menggunakan port sticky (mis. 10001..19999, 20001..29999, 30001..39999, 40001..49999)
      // dan belum memakai parameter _session-, otomatis putar nomor port sticky per akun (9.999 port/blok)
      if (
        (hostLower.endsWith('.decodo.com') || hostLower.endsWith('.smartproxy.com')) &&
        !hasEmbeddedStickySession(baseUser) &&
        !hasEmbeddedStickySession(baseProxy.password)
      ) {
        const currentPort = Number(u.port || 30001);
        const blockBase =
          currentPort >= 10000 && currentPort < 60000
            ? Math.floor(currentPort / 10000) * 10000
            : 30000;
        const startOffset =
          currentPort > blockBase && currentPort < blockBase + 10000
            ? currentPort - (blockBase + 1)
            : 0;
        const nextPort = blockBase + 1 + ((startOffset + Math.max(0, attemptNumber - 1)) % 9999);
        return {
          proxy: {
            server: `${u.protocol}//${u.hostname}:${nextPort}`,
            username: baseProxy.username,
            password: baseProxy.password,
            display: `${u.hostname}:${nextPort} (decodo-sticky)`,
          },
          isDynamicSession: true,
        };
      }
    } catch {
      // ignore URL parse error and fall through to placeholder check
    }

    const isEvomi = isEvomiGatewayHost(hostLower);

    if (
      /\{(session|rand)\}/i.test(baseProxy.username || '') ||
      /\{(session|rand)\}/i.test(baseProxy.password || '')
    ) {
      const placeholderTok = isEvomi ? allocateEvomiStickyToken() : token;
      const rep = (val?: string) => (val ? val.replace(/\{(session|rand)\}/gi, placeholderTok) : val);
      return {
        proxy: {
          server: baseProxy.server,
          username: rep(baseProxy.username),
          password: rep(baseProxy.password),
          display: `${baseProxy.display} [${placeholderTok}]`,
        },
        isDynamicSession: true,
      };
    }

    if (hasEmbeddedStickySession(baseProxy.password)) {
      const isHProxy = isHProxyGatewayHost(hostLower);
      const origLen = extractEmbeddedStickyToken(baseProxy.password)?.length || 10;
      const targetLen = Math.max(8, Math.min(16, origLen));
      const stickyTok = isEvomi
        ? allocateEvomiStickyToken()
        : isHProxy
          ? token
          : allocateAlnumStickyToken(targetLen);
      const nextPassword = replaceEmbeddedStickySession(baseProxy.password!, stickyTok);
      return {
        proxy: {
          server: baseProxy.server,
          username: baseProxy.username,
          password: nextPassword,
          display: `${baseProxy.display} [${stickyTok}] (${isEvomi ? 'evomi-sticky' : 'sticky'})`,
        },
        isDynamicSession: true,
      };
    }

    if (hasEmbeddedStickySession(baseProxy.username)) {
      const isHProxy = isHProxyGatewayHost(hostLower);
      const origLen = extractEmbeddedStickyToken(baseProxy.username)?.length || 10;
      const targetLen = Math.max(8, Math.min(16, origLen));
      const stickyTok = isEvomi
        ? allocateEvomiStickyToken()
        : isHProxy
          ? token
          : allocateAlnumStickyToken(targetLen);
      const nextUsername = replaceEmbeddedStickySession(baseProxy.username!, stickyTok);
      return {
        proxy: {
          server: isHProxy ? hproxyStickyServer : baseProxy.server,
          username: nextUsername,
          password: baseProxy.password,
          display: `${isHProxy && hproxyStickyDisplayHost ? hproxyStickyDisplayHost : baseProxy.display} [${stickyTok}] (${isEvomi ? 'evomi-sticky' : isHProxy ? 'hproxy-sticky' : 'sticky'})`,
        },
        isDynamicSession: true,
      };
    }

    if (isEvomi) {
      const evToken = allocateEvomiStickyToken();
      const baseUser = baseProxy.username || '';
      const basePass = baseProxy.password || '';
      const userHasEvomiTags = /_(?:country|region|city|isp|asn|lifetime|mode)[-_]/i.test(baseUser);
      const passHasEvomiTags = /_(?:country|region|city|isp|asn|lifetime|mode)[-_]/i.test(basePass);
      if (userHasEvomiTags && !passHasEvomiTags) {
        return {
          proxy: {
            server: baseProxy.server,
            username: `${baseUser}_session-${evToken}`,
            password: baseProxy.password,
            display: `${baseProxy.display} [${evToken}] (evomi-sticky)`,
          },
          isDynamicSession: true,
        };
      }
      const nextPassword = basePass ? `${basePass}_session-${evToken}` : `session-${evToken}`;
      return {
        proxy: {
          server: baseProxy.server,
          username: baseProxy.username,
          password: nextPassword,
          display: `${baseProxy.display} [${evToken}] (evomi-sticky)`,
        },
        isDynamicSession: true,
      };
    }

    if (isHProxyGatewayHost(hostLower)) {
      const baseUser = baseProxy.username || '';
      const nextUsername = baseUser ? `${baseUser}-session-${token}` : `session-${token}`;
      return {
        proxy: {
          server: hproxyStickyServer,
          username: nextUsername,
          password: baseProxy.password,
          display: `${hproxyStickyDisplayHost || baseProxy.display} [${token}] (hproxy-sticky)`,
        },
        isDynamicSession: true,
      };
    }

    return {
      proxy: baseProxy,
      isDynamicSession: false,
    };
  }

  /**
   * Memetakan workerId (1-based) ke indeks baris proxy secara blok merata (mode WORKER_GROUP).
   * Contoh: 30 worker & 3 negara proxy -> Worker #1-#10 = indeks 0, #11-#20 = indeks 1, #21-#30 = indeks 2.
   * Jika tidak habis dibagi (mis. 32 worker & 3 proxy) tetap seimbang merata (11 / 11 / 10).
   */
  public static resolveWorkerGroupProxyIndex(
    workerId: number,
    totalWorkers: number,
    proxyCount: number
  ): number {
    const pCount = Math.max(1, Math.floor(proxyCount));
    if (pCount <= 1) return 0;
    const wTotal = Math.max(1, Math.floor(totalWorkers));
    const idx0 = Math.max(0, Math.min(wTotal - 1, Math.floor(workerId) - 1));
    if (pCount <= wTotal) {
      return Math.min(pCount - 1, Math.floor((idx0 * pCount) / wTotal));
    }
    return idx0 % pCount;
  }

  /**
   * Mengambil & menghasilkan baris proxy Sticky HTTP langsung dari akun HProxy menggunakan API Key (`hpx_...`).
   * Otomatis memprioritaskan paket Mobile (`mobile-gb`) atau gateway aktif, lalu fallback ke dedicated proxies.
   */
  public static async importHProxyProxies(params: {
    apiKey: string;
    country?: string;
    count?: number;
    stickyMinutes?: number;
    fetcher?: typeof fetch;
  }): Promise<{
    lines: string[];
    proxyText: string;
    productId: string;
    planName: string;
    dataGbRemaining: number | null;
    dataGbTotal: number | null;
  }> {
    const cleanKey = params.apiKey.trim();
    if (!cleanKey || !cleanKey.startsWith('hpx_')) {
      throw new Error('API Key HProxy harus diawali dengan hpx_');
    }
    const doFetch = params.fetcher ?? fetch;
    const count = Math.max(1, Math.min(50, Number(params.count) || 10));
    const stickyMinutes = Math.max(1, Math.min(1440, Number(params.stickyMinutes) || 30));
    const country = params.country?.trim().toUpperCase() || '';

    const plansRes = await doFetch('https://hproxy.com/api/v1/plans', {
      headers: { 'X-API-Key': cleanKey, Accept: 'application/json' },
    });
    if (plansRes.status === 401 || plansRes.status === 403) {
      throw new Error('API Key HProxy ditolak atau tidak memiliki izin proxies.');
    }
    if (!plansRes.ok) {
      throw new Error(`HProxy API /plans error HTTP ${plansRes.status}`);
    }
    const plansJson = (await plansRes.json()) as {
      plans?: Array<{
        id: string;
        name?: string;
        productId?: string;
        product?: string;
        status?: string;
        dataGbRemaining?: number | null;
        dataGbTotal?: number | null;
        generate?: unknown;
      }>;
    };

    const activePlans = (plansJson.plans ?? []).filter(
      (p) => p.status === 'active' && (p.dataGbRemaining === null || (p.dataGbRemaining ?? 0) > 0)
    );
    const chosenPlan =
      activePlans.find((p) => /mobile/i.test(`${p.productId || ''} ${p.product || ''} ${p.name || ''}`)) ||
      activePlans[0];

    if (chosenPlan) {
      const genBody: Record<string, unknown> = {
        protocol: 'http',
        count,
        stickyMinutes,
      };
      if (country && /^[A-Z]{2,3}$/.test(country)) {
        genBody.country = country;
      }

      const genRes = await doFetch(
        `https://hproxy.com/api/v1/plans/${encodeURIComponent(chosenPlan.id)}/generate`,
        {
          method: 'POST',
          headers: {
            'X-API-Key': cleanKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(genBody),
        }
      );

      if (!genRes.ok) {
        const errText = await genRes.text().catch(() => '');
        throw new Error(`Gagal generate baris HProxy (HTTP ${genRes.status}): ${errText.slice(0, 160)}`);
      }

      const genJson = (await genRes.json()) as { lines?: string[]; productId?: string };
      const lines = (genJson.lines ?? []).map((l) => l.trim()).filter(Boolean);
      if (lines.length === 0) {
        throw new Error('HProxy tidak mengembalikan baris proxy.');
      }
      return {
        lines,
        proxyText: lines.join('\n'),
        productId: genJson.productId || chosenPlan.productId || 'mobile-gb',
        planName: chosenPlan.name || 'HProxy Plan',
        dataGbRemaining: chosenPlan.dataGbRemaining ?? null,
        dataGbTotal: chosenPlan.dataGbTotal ?? null,
      };
    }

    // Fallback ke dedicated proxies (/api/v1/proxies) bila tidak memiliki gateway plan aktif
    const proxRes = await doFetch('https://hproxy.com/api/v1/proxies', {
      headers: { 'X-API-Key': cleanKey, Accept: 'application/json' },
    });
    if (!proxRes.ok) {
      throw new Error('Tidak ada paket HProxy aktif atau kuota habis.');
    }
    const proxJson = (await proxRes.json()) as {
      proxies?: Array<{
        active?: boolean;
        ip?: string;
        portHttp?: number | null;
        portSocks?: number | null;
        username?: string | null;
        password?: string | null;
        family?: string;
      }>;
    };
    const activeDedicated = (proxJson.proxies ?? []).filter((p) => p.active !== false && p.ip);
    const lines = activeDedicated
      .map((p) => {
        const port = p.portHttp ?? p.portSocks ?? 8080;
        return p.username
          ? `${p.ip}:${port}:${p.username}:${p.password ?? ''}`
          : `${p.ip}:${port}`;
      })
      .filter(Boolean);

    if (lines.length === 0) {
      throw new Error('Tidak ditemukan paket Mobile/Gateway atau proxy dedicated aktif di akun HProxy ini.');
    }

    return {
      lines,
      proxyText: lines.join('\n'),
      productId: activeDedicated[0]?.family || 'dedicated',
      planName: 'HProxy Dedicated',
      dataGbRemaining: null,
      dataGbTotal: null,
    };
  }

  /**
   * Launches an isolated persistent worker profile context using the selected browser variant
   * (Google Chrome, Microsoft Edge, Mozilla Firefox, or Chromium).
   */
  private static async closeAllPersistentChromeAppWorkers(): Promise<void> {
    const sessions = Array.from(this.persistentChromeAppWorkers.values());
    this.persistentChromeAppWorkers.clear();
    const fpHandles = Array.from(this.activeFingerprintChromiumHandles.values());
    this.activeFingerprintChromiumHandles.clear();
    await Promise.all([
      ...sessions.map((s) => closePersistentChromeAppWorker(s).catch(() => { })),
      ...fpHandles.map((entry) =>
        closeFingerprintChromiumProcess(entry.handle, entry.profileDir).catch(() => { })
      ),
    ]);
  }

  private static async launchIsolatedWorkerContext(params: {
    variant:
      | 'CHROME'
      | 'CHROME_FINGERPRINT'
      | 'FINGERPRINT_CHROMIUM'
      | 'EDGE'
      | 'FIREFOX'
      | 'CHROMIUM';
    workerId: number;
    totalWorkers?: number;
    clearProfile: boolean;
    proxy?: ParsedProxy | null;
    proxyDataSaver?: boolean;
    proxyBlockHeavyMedia?: boolean;
    proxyStaticBypassMode?: ProxyStaticBypassMode;
    proxyStaticBypassRules?: string;
    proxyDisableImages?: boolean;
    signupUrlMode?: RobloxSignupUrlMode;
    autoCloseOnTryAgain?: boolean;
    tileRect?: WindowRect | null;
    chromeFingerprintUseGeoIp?: boolean;
    chromeFingerprintHeadless?: boolean;
    chromeFingerprintCompactApp?: boolean;
    fingerprintChromiumUseGeoIp?: boolean;
    fingerprintChromiumHeadless?: boolean;
  }): Promise<{
    context: BrowserContext;
    effectiveVariant: string;
    profileDir: string;
    bridge: LocalProxyBridge | null;
    fingerprintProfile?: ChromeFingerprintProfile | null;
    reusableChromeApp?: PersistentChromeAppWorker | null;
  }> {
    const dataSaver = params.proxyDataSaver ?? true;
    const blockHeavyMedia = dataSaver ? (params.proxyBlockHeavyMedia ?? false) : false;
    const staticPolicy = normalizeStaticMediaPolicy({
      staticBypassMode: params.proxyStaticBypassMode,
      staticBypassRules: params.proxyStaticBypassRules,
      disableImages: params.proxyDisableImages,
    });
    const isFingerprintChromium = params.variant === 'FINGERPRINT_CHROMIUM';
    const isChromeFingerprint = params.variant === 'CHROME_FINGERPRINT';
    const useHeadless = isFingerprintChromium
      ? Boolean(params.fingerprintChromiumHeadless)
      : isChromeFingerprint && Boolean(params.chromeFingerprintHeadless);
    const useCompactApp = isFingerprintChromium
      ? !useHeadless
      : isChromeFingerprint && (params.chromeFingerprintCompactApp ?? true);
    const tileRect = useHeadless ? null : (params.tileRect ?? null);
    let bridge: LocalProxyBridge | null = null;
    let proxyOption: { server: string; username?: string; password?: string } | undefined;

    let prefetchedGeo: Awaited<ReturnType<typeof resolveGeoIpProfileForProxy>> = null;
    if (params.proxy) {
      bridge = await this.getOrStartWorkerBridge(params.workerId, params.proxy, {
        dataSaver,
        blockHeavyMedia,
        staticBypassMode: staticPolicy.staticBypassMode,
        staticBypassRules: staticPolicy.staticBypassRules,
      });
      if ((isChromeFingerprint || isFingerprintChromium) && bridge && !this.stopRequested) {
        const wantGeo = isFingerprintChromium
          ? (params.fingerprintChromiumUseGeoIp ?? true)
          : (params.chromeFingerprintUseGeoIp ?? true);
        const [precheck, maybeGeo] = await Promise.all([
          bridge.precheckRobloxAccess({
            maxRotations: 8,
            timeoutMs: 6500,
            targetPath:
              normalizeRobloxSignupUrlMode(params.signupUrlMode) === 'CREATE_ACCOUNT'
                ? '/CreateAccount'
                : '/',
          }),
          wantGeo ? resolveGeoIpProfileForProxy(bridge.url, 4500).catch(() => null) : Promise.resolve(null),
        ]);
        if (!precheck.ok) {
          throw new Error(
            `Pre-check proxy gagal (${precheck.reason || 'IP China / proxy mati'}) setelah ${precheck.rotated + 1} IP — batal buka ${isFingerprintChromium ? 'Fingerprint Chromium' : 'Chrome Fingerprint'}.`
          );
        }
        if (precheck.rotated === 0 && maybeGeo) {
          prefetchedGeo = maybeGeo;
        }
      }
      proxyOption = bridge
        ? { server: bridge.url }
        : {
          server: params.proxy.server,
          username: params.proxy.username,
          password: params.proxy.password,
        };
    }

    let fingerprintProfile: ChromeFingerprintProfile | null = null;
    if (isChromeFingerprint || isFingerprintChromium) {
      let geo = prefetchedGeo;
      const wantGeo = isFingerprintChromium
        ? (params.fingerprintChromiumUseGeoIp ?? true)
        : (params.chromeFingerprintUseGeoIp ?? true);
      if (!geo && wantGeo && proxyOption?.server) {
        try {
          geo = await resolveGeoIpProfileForProxy(proxyOption.server, 5500);
        } catch {
          geo = null;
        }
      }
      fingerprintProfile = generateChromeFingerprintProfile({
        geo,
        tileRect,
        headless: useHeadless,
      });

      // Jalur Fingerprint Chromium (adryfish/fingerprint-chromium):
      // 1 Akun = 1 proses baru dengan --fingerprint=<seed> C++ native + GeoIP --timezone/--lang + 0 history (ekstensi saja)
      if (isFingerprintChromium) {
        const fpDet = FingerprintChromiumService.detectExecutable();
        if (!fpDet.installed || !fpDet.executablePath) {
          throw new Error(
            'Binary Fingerprint Chromium belum terpasang. Klik tombol "DOWNLOAD FINGERPRINT CHROMIUM" di panel Browser terlebih dahulu.'
          );
        }

        const fpProfileDir = this.prepareWorkerProfileDir(
          'FINGERPRINT_CHROMIUM',
          params.workerId,
          false,
          false
        );
        // Wajib 0 history, 0 cookie situs, 0 web storage situs — hanya sisakan ekstensi Chrome
        wipeChromiumHistoryKeepExtensions(fpProfileDir);

        const fpExtInfo = this.syncChromeExtensionsToWorkerProfile(fpProfileDir);
        const bundledChromExt = ensureBundledChromiumExtensionsPrepared(
          this.getSavedCamoufoxOmoKeyRaw()
        );
        syncWorkerOmoExtensionSettingsState(fpProfileDir, bundledChromExt.omoKeyHash);
        const fpCustomExtPaths = Array.from(
          new Set([
            ...bundledChromExt.extensionPaths,
            ...fpExtInfo.extensions
              .filter((e) => e.source === 'CUSTOM_DIR')
              .map((e) => e.path),
          ])
        );

        const fpLaunch = buildFingerprintChromiumLaunchArgs({
          geo,
          brand: 'Chrome',
          installedVersion: fpDet.version,
        });

        const fpSession = await this.withBrowserLaunchGate(async () => {
          const launchedApp = await launchChromeFingerprintAppCdp({
            workerId: params.workerId,
            profileDir: fpProfileDir,
            proxyServer: proxyOption?.server ?? null,
            headless: useHeadless,
            compactApp: !useHeadless,
            tileRect,
            dataSaver,
            blockHeavyMedia,
            loadExtensionPaths: fpCustomExtPaths,
            initialLocale: geo?.locale,
            customExecutablePath: fpDet.executablePath,
            executableLabelOverride: `Fingerprint Chromium C++ [Seed:${fpLaunch.seed}]`,
            extraArgs: fpLaunch.args,
          });
          if ((params.totalWorkers ?? 1) >= 6) {
            await new Promise((r) => setTimeout(r, 150));
          }
          return launchedApp;
        });

        await applyChromeFingerprintAndResetSession(fpSession, {
          profile: fingerprintProfile,
          dataSaver,
          blockHeavyMedia,
          staticBypassMode: staticPolicy.staticBypassMode,
          staticBypassRules: staticPolicy.staticBypassRules,
          disableImages: staticPolicy.disableImages,
          skipJsFingerprintSpoof: true,
        });

        if (tileRect && !useHeadless) {
          void applyWin32WindowRect({
            processName: fpSession.processName,
            matchToken: path.basename(fpProfileDir),
            spawnedPid: fpSession.childPid,
            rect: tileRect,
          });
        }

        return {
          context: fpSession.context,
          effectiveVariant: fpSession.executableLabel,
          profileDir: fpProfileDir,
          bridge,
          fingerprintProfile,
          reusableChromeApp: fpSession,
        };
      }
    }

    // Jalur Cepat Compact App Mode (--app=data:text/html,...) + CDP Fast Window Reuse (~170ms antar-akun)
    // tanpa tutup-buka Chrome dan autofill 100% langsung dari Node.js (tanpa ekstensi Violentmonkey!)
    if (isChromeFingerprint && useCompactApp && fingerprintProfile) {
      const targetProxyServer = proxyOption?.server ?? null;
      const existingApp = this.persistentChromeAppWorkers.get(params.workerId) ?? null;
      if (
        existingApp &&
        isPersistentChromeAppWorkerAlive(existingApp) &&
        existingApp.headless === useHeadless &&
        existingApp.compactApp === !useHeadless &&
        existingApp.proxyServer === targetProxyServer &&
        existingApp.dataSaver === dataSaver
      ) {
        try {
          await applyChromeFingerprintAndResetSession(existingApp, {
            profile: fingerprintProfile,
            dataSaver,
            blockHeavyMedia,
            staticBypassMode: staticPolicy.staticBypassMode,
            staticBypassRules: staticPolicy.staticBypassRules,
            disableImages: staticPolicy.disableImages,
          });
          return {
            context: existingApp.context,
            effectiveVariant: existingApp.executableLabel,
            profileDir: existingApp.profileDir,
            bridge,
            fingerprintProfile,
            reusableChromeApp: existingApp,
          };
        } catch {
          this.persistentChromeAppWorkers.delete(params.workerId);
          await closePersistentChromeAppWorker(existingApp).catch(() => { });
        }
      } else if (existingApp) {
        this.persistentChromeAppWorkers.delete(params.workerId);
        await closePersistentChromeAppWorker(existingApp).catch(() => { });
      }

      const appProfileDir = this.prepareWorkerProfileDir(
        params.variant,
        params.workerId,
        params.clearProfile,
        dataSaver
      );
      const appExtInfo = this.syncChromeExtensionsToWorkerProfile(appProfileDir);
      const appBundledExt = ensureBundledChromiumExtensionsPrepared(
        this.getSavedCamoufoxOmoKeyRaw()
      );
      syncWorkerOmoExtensionSettingsState(appProfileDir, appBundledExt.omoKeyHash);
      const appCustomExtPaths = Array.from(
        new Set([
          ...appBundledExt.extensionPaths,
          ...appExtInfo.extensions
            .filter((e) => e.source === 'CUSTOM_DIR')
            .map((e) => e.path),
        ])
      );

      try {
        const appSession = await this.withBrowserLaunchGate(async () => {
          const launchedApp = await launchChromeFingerprintAppCdp({
            workerId: params.workerId,
            profileDir: appProfileDir,
            proxyServer: targetProxyServer,
            headless: useHeadless,
            compactApp: !useHeadless,
            tileRect,
            dataSaver,
            blockHeavyMedia,
            loadExtensionPaths: appCustomExtPaths,
            initialLocale: fingerprintProfile!.locale,
          });
          if ((params.totalWorkers ?? 1) >= 6) {
            await new Promise((r) => setTimeout(r, 150));
          }
          return launchedApp;
        });

        await applyChromeFingerprintAndResetSession(appSession, {
          profile: fingerprintProfile,
          dataSaver,
          blockHeavyMedia,
          staticBypassMode: staticPolicy.staticBypassMode,
          staticBypassRules: staticPolicy.staticBypassRules,
          disableImages: staticPolicy.disableImages,
        });
        this.persistentChromeAppWorkers.set(params.workerId, appSession);

        if (tileRect && !useHeadless) {
          void applyWin32WindowRect({
            processName: appSession.processName,
            matchToken: path.basename(appProfileDir),
            spawnedPid: appSession.childPid,
            rect: tileRect,
          });
        }

        return {
          context: appSession.context,
          effectiveVariant: appSession.executableLabel,
          profileDir: appProfileDir,
          bridge,
          fingerprintProfile,
          reusableChromeApp: appSession,
        };
      } catch {
        // Fallback otomatis ke launchPersistentContext standar bila CDP App Mode gagal pada mesin tertentu
      }
    }

    const profileDir = this.prepareWorkerProfileDir(
      params.variant,
      params.workerId,
      params.clearProfile,
      dataSaver
    );

    if (params.variant === 'FIREFOX') {
      try {
        const ctx = await firefox.launchPersistentContext(profileDir, {
          headless: false,
          proxy: proxyOption,
          viewport: null,
        });
        if (tileRect) {
          void applyWin32WindowRect({
            processName: 'firefox.exe',
            matchToken: path.basename(profileDir),
            rect: tileRect,
          });
        }
        return { context: ctx, effectiveVariant: 'FIREFOX (Gecko)', profileDir, bridge };
      } catch {
        // Fallback to Edge or Chrome if Playwright Firefox binary is not installed yet
      }
    }

    const chromeExtInfo = this.syncChromeExtensionsToWorkerProfile(profileDir);
    const customExtPaths = chromeExtInfo.extensions
      .filter((e) => e.source === 'CUSTOM_DIR')
      .map((e) => e.path);
    const allExtPaths = chromeExtInfo.extensions.map((e) => e.path);
    const pwChromiumInstalled = Boolean(chromeExtInfo.runtime?.playwrightChromiumInstalled);

    const channelOrder: Array<{
      channel?: 'chrome' | 'msedge' | 'chromium';
      label: string;
    }> =
      params.variant === 'EDGE'
        ? [
          { channel: 'msedge', label: 'EDGE (Chromium)' },
          { channel: 'chrome', label: 'CHROME (Fallback)' },
          { channel: undefined, label: 'CHROMIUM' },
        ]
        : params.variant === 'CHROMIUM'
          ? [
            { channel: undefined, label: 'CHROMIUM' },
            { channel: 'chrome', label: 'CHROME (Fallback)' },
            { channel: 'msedge', label: 'EDGE (Fallback)' },
          ]
          : isChromeFingerprint
            ? customExtPaths.length > 0 && useHeadless && pwChromiumInstalled
              ? [
                { channel: 'chromium', label: 'CHROME_FINGERPRINT (Headless Chromium)' },
                { channel: 'chrome', label: 'CHROME_FINGERPRINT (Chrome)' },
                { channel: 'msedge', label: 'CHROME_FINGERPRINT (Edge)' },
              ]
              : [
                {
                  channel: 'chrome',
                  label: `CHROME_FINGERPRINT (${useHeadless ? 'Headless' : 'Headed'})`,
                },
                {
                  channel: 'msedge',
                  label: `CHROME_FINGERPRINT (Edge ${useHeadless ? 'Headless' : 'Headed'})`,
                },
                {
                  channel: undefined,
                  label: `CHROME_FINGERPRINT (Chromium ${useHeadless ? 'Headless' : 'Headed'})`,
                },
              ]
            : [
              { channel: 'chrome', label: 'CHROME' },
              { channel: 'msedge', label: 'EDGE (Fallback)' },
              { channel: undefined, label: 'CHROMIUM (Fallback)' },
            ];

    const baseChromiumArgs = [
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
      '--disk-cache-size=33554432',
      '--disable-features=WebAuthentication,WebAuthn,Translate,MediaRouter,OptimizationHints,DialMediaRouteProvider',
      '--webrtc-ip-handling-policy=disable_non_proxied_udp',
      '--enforce-webrtc-ip-permission-check',
      '--disable-quic',
    ];
    if (isChromeFingerprint) {
      baseChromiumArgs.push('--disable-blink-features=AutomationControlled');
      if (fingerprintProfile?.locale) {
        baseChromiumArgs.push(`--lang=${fingerprintProfile.locale}`);
      }
    }
    if (!useHeadless) {
      const jitteredTileRect = applyWindowRectAccountJitter(tileRect);
      baseChromiumArgs.push(
        `--window-position=${Math.round(jitteredTileRect.x)},${Math.round(jitteredTileRect.y)}`,
        `--window-size=${Math.round(jitteredTileRect.width)},${Math.round(jitteredTileRect.height)}`
      );
    } else if (fingerprintProfile) {
      baseChromiumArgs.push(
        `--window-size=${fingerprintProfile.viewport.width},${fingerprintProfile.viewport.height}`
      );
    }
    if (dataSaver) {
      baseChromiumArgs.push(
        '--disable-background-networking',
        '--safebrowsing-disable-auto-update',
        '--disable-component-update',
        '--disable-domain-reliability',
        '--metrics-recording-only',
        '--disable-sync',
        '--no-pings'
      );
    }

    // Bersihkan sisa lock singleton & pastikan exit_type=Normal sebelum launch agar Chrome tidak force-close
    for (const lockName of ['SingletonLock', 'SingletonSocket', 'SingletonCookie', 'lockfile']) {
      const lp = path.join(profileDir, lockName);
      if (fs.existsSync(lp)) {
        try {
          fs.rmSync(lp, { force: true });
        } catch {
          // ignore
        }
      }
    }
    const workerPrefPath = path.join(profileDir, 'Default', 'Preferences');
    if (fs.existsSync(workerPrefPath)) {
      try {
        const prefObj = JSON.parse(fs.readFileSync(workerPrefPath, 'utf8')) as {
          profile?: Record<string, unknown>;
          session?: Record<string, unknown>;
        };
        if (!prefObj.profile || typeof prefObj.profile !== 'object') prefObj.profile = {};
        prefObj.profile.exit_type = 'Normal';
        prefObj.profile.exited_cleanly = true;
        if (!prefObj.session || typeof prefObj.session !== 'object') prefObj.session = {};
        prefObj.session.restore_on_startup = 5;
        fs.writeFileSync(workerPrefPath, JSON.stringify(prefObj), 'utf8');
      } catch {
        // ignore malformed Preferences
      }
    }

    const cdpUaOverride = fingerprintProfile
      ? buildChromeCdpUserAgentOverride(fingerprintProfile)
      : null;

    let lastErr: unknown;
    for (const item of channelOrder) {
      try {
        const channelArgs = [...baseChromiumArgs];
        const loadPaths = item.channel === 'chrome' ? customExtPaths : allExtPaths;
        if (loadPaths.length > 0) {
          channelArgs.push(`--load-extension=${loadPaths.join(',')}`);
        }
        const useChromiumSandbox =
          process.platform !== 'linux' ||
          (typeof process.getuid === 'function' ? process.getuid() !== 0 : true);
        const ctx = await this.withBrowserLaunchGate(async () => {
          const launchedCtx = await chromium.launchPersistentContext(profileDir, {
            headless: useHeadless,
            channel: item.channel,
            chromiumSandbox: useChromiumSandbox,
            proxy: proxyOption,
            // PENTING: Playwright melarang deviceScaleFactor bersama viewport: null (memicu crash instan di mode Headed!)
            viewport: useHeadless && fingerprintProfile ? fingerprintProfile.viewport : null,
            ...(useHeadless && fingerprintProfile
              ? { screen: fingerprintProfile.screen, deviceScaleFactor: 1 }
              : {}),
            ...(fingerprintProfile
              ? {
                userAgent: fingerprintProfile.userAgent,
                locale: fingerprintProfile.locale,
                timezoneId: fingerprintProfile.timezone,
              }
              : {}),
            ignoreDefaultArgs: [
              ...(isChromeFingerprint ? ['--enable-automation'] : []),
              ...(useChromiumSandbox ? ['--no-sandbox'] : []),
              '--disable-extensions',
              '--disable-component-extensions-with-background-pages',
            ],
            args: channelArgs,
          });
          if ((params.totalWorkers ?? 1) >= 6) {
            await new Promise((r) => setTimeout(r, 150));
          }
          return launchedCtx;
        });

        if (fingerprintProfile) {
          await ctx.addInitScript(buildChromeFingerprintInitScript(fingerprintProfile));
        }
        if (cdpUaOverride) {
          const applyCdpUa = async (targetPage: import('playwright').Page) => {
            try {
              const cdp = await ctx.newCDPSession(targetPage);
              await cdp.send('Network.setUserAgentOverride', cdpUaOverride);
            } catch {
              // non-fatal on detached/about:blank target
            }
          };
          for (const existingPage of ctx.pages()) {
            await applyCdpUa(existingPage);
          }
          ctx.on('page', (newPage) => {
            void applyCdpUa(newPage);
          });
        }
        if (tileRect && !useHeadless) {
          void applyWin32WindowRect({
            processName:
              item.channel === 'msedge'
                ? 'msedge.exe'
                : item.channel === 'chrome'
                  ? 'chrome.exe'
                  : 'chromium.exe',
            matchToken: path.basename(profileDir),
            rect: tileRect,
          });
        }
        return {
          context: ctx,
          effectiveVariant: item.label,
          profileDir,
          bridge,
          fingerprintProfile,
        };
      } catch (err) {
        lastErr = err;
      }
    }

    throw new Error(
      `Gagal membuka browser (${params.variant}): ${lastErr instanceof Error ? lastErr.message : String(lastErr)
      }`
    );
  }

  /**
   * Starts a Multi-Worker Batch Registration session with isolated worker profiles & browser variants
   */
  public static async startBatchWorkers(
    config: BatchRegistrationConfig,
    performedById?: string | null
  ): Promise<BatchRunState> {
    if (this.batchState.running) {
      throw new Error(
        'Batch worker sedang berjalan. Hentikan terlebih dahulu sebelum memulai batch baru.'
      );
    }

    const quantity = Math.max(1, Math.floor(Number(config.quantity) || 1));
    const workerCount = Math.max(
      1,
      Math.min(quantity, Math.floor(Number(config.workerCount) || 1))
    );
    const usernamePrefix = (config.usernamePrefix ?? '').trim();
    const passwordPrefix = (config.passwordPrefix ?? '').trim();
    const usernameLength = Math.max(
      usernamePrefix.length + 3,
      Math.min(20, Number(config.usernameLength) || 12)
    );
    const passwordLength = Math.max(
      passwordPrefix.length + 6,
      Math.max(12, Math.min(64, Number(config.passwordLength) || 16))
    );
    const browserVariant: BrowserVariant = config.browserVariant || 'CHROME';
    const clearProfileBeforeRun = config.clearProfileBeforeRun ?? true;

    // Seed initial candidate chunk so very large / unlimited targets start instantly without RAM/SQLite bloat
    const initialSeedQuantity = Math.min(quantity, Math.max(200, workerCount * 4));
    const job = JobManager.createJob({
      name: `${browserVariant}-Worker-Batch (${quantity} akun, ${workerCount} worker)`,
      generationConfig: {
        quantity: initialSeedQuantity,
        prefix: usernamePrefix,
        suffix: '',
        length: usernameLength,
        passwordPrefix,
        passwordLength,
        includeSymbols: true,
      },
      createdById: performedById ?? null,
      autoStart: false,
    });

    await JobManager.processJob(job.id);
    const fullJob = JobManager.getJobById(job.id, true)!;
    const candidateQueue = [...(fullJob.candidates ?? [])];
    let remainingToGenerate = Math.max(0, quantity - candidateQueue.length);

    const takeNextCandidate = (): GeneratedCandidateDTO | undefined => {
      if (candidateQueue.length === 0 && remainingToGenerate > 0) {
        const chunkSize = Math.min(remainingToGenerate, Math.max(100, workerCount * 2));
        const nextChunk = GeneratorService.generateBatch({
          quantity: chunkSize,
          prefix: usernamePrefix,
          suffix: '',
          length: usernameLength,
          passwordPrefix,
          passwordLength,
          includeSymbols: true,
          jobId: job.id,
          createdById: performedById ?? null,
        });
        candidateQueue.push(...nextChunk.candidates);
        remainingToGenerate = Math.max(0, remainingToGenerate - nextChunk.candidates.length);
      }
      return candidateQueue.shift();
    };

    const parsedProxies: ParsedProxy[] = [];
    if (config.useProxy && Array.isArray(config.proxyList)) {
      const normalizedLines = this.expandProxyLines(config.proxyList);
      for (const raw of normalizedLines) {
        const p = this.parseProxyString(raw);
        if (p) parsedProxies.push(p);
      }
    }

    const now = new Date().toISOString();
    this.stopRequested = false;

    const firefoxInfo = detectFirefoxProfiles(config.customFirefoxProfilePath);
    const useMasterWarmProfile = config.useMasterWarmProfile ?? true;
    const camoufoxUseGeoIp = config.camoufoxUseGeoIp ?? true;
    const camoufoxHeadless = Boolean(config.camoufoxHeadless);
    const fingerprintChromiumUseGeoIp = config.fingerprintChromiumUseGeoIp ?? true;
    const fingerprintChromiumHeadless = Boolean(config.fingerprintChromiumHeadless);
    const chromeFingerprintUseGeoIp = config.chromeFingerprintUseGeoIp ?? true;
    const chromeFingerprintHeadless = Boolean(config.chromeFingerprintHeadless);
    const chromeFingerprintCompactApp = config.chromeFingerprintCompactApp ?? true;
    const chromeManualAutofillMode: ChromeManualAutofillMode =
      config.chromeManualAutofillMode === 'MAIN_CHROME_RAW'
        ? 'MAIN_CHROME_RAW'
        : config.chromeManualAutofillMode === 'RAGE_ADAPTED_CLOSE'
          ? 'RAGE_ADAPTED_CLOSE'
          : 'RAGE_ADAPTED';
    const chromeManualNoDebugPort = Boolean(config.chromeManualNoDebugPort);
    const purBrowserApiUrl = normalizePurBrowserApiUrl(config.purBrowserApiUrl);
    const purBrowserApiToken = (config.purBrowserApiToken || '').trim() || undefined;
    const rawPurProfileQuery = (config.purBrowserProfileId || '').trim();
    let resolvedPurFixedProfile: { id: string; name: string } | null = null;

    if (browserVariant === 'PUR_BROWSER') {
      const purStatus = await checkPurBrowserStatus({
        apiBaseUrl: purBrowserApiUrl,
        apiToken: purBrowserApiToken,
      });
      if (!purStatus.reachable) {
        throw new Error(
          `PUR Browser Local API tidak dapat dihubungi di ${purBrowserApiUrl} (${purStatus.error || 'pastikan aplikasi PUR Browser sedang terbuka dan Local API aktif'}).`
        );
      }
      if (rawPurProfileQuery) {
        if (workerCount > 1) {
          throw new Error(
            `Mode 1 profil PUR Browser tetap ("${rawPurProfileQuery}") hanya dapat dijalankan dengan 1 worker. Ubah Jumlah Worker ke 1 agar profil tidak bentrok.`
          );
        }
        const resolved = await resolvePurBrowserProfileByQuery({
          apiBaseUrl: purBrowserApiUrl,
          apiToken: purBrowserApiToken,
          query: rawPurProfileQuery,
        });
        if (!resolved.match) {
          const sampleNames = resolved.availableSample.map((p) => `${p.name} (${p.id})`).join(', ');
          throw new Error(
            `Profil PUR Browser "${rawPurProfileQuery}" tidak ditemukan.${sampleNames ? ` Profil tersedia: ${sampleNames}` : ' Klik "CEK KONEKSI PUR" untuk melihat daftar profil.'}`
          );
        }
        resolvedPurFixedProfile = { id: resolved.match.id, name: resolved.match.name };
      }
    }

    if (browserVariant === 'FINGERPRINT_CHROMIUM') {
      const fpStatus = FingerprintChromiumService.getStatus();
      if (!fpStatus.installed) {
        throw new Error(
          fpStatus.installing
            ? 'Fingerprint Chromium masih sedang diunduh. Tunggu hingga selesai lalu klik Mulai lagi.'
            : 'Binary Fingerprint Chromium belum terpasang di VPS ini. Klik tombol "DOWNLOAD FINGERPRINT CHROMIUM" di panel Browser terlebih dahulu.'
        );
      }
      // Siapkan ekstensi bawaan MV3 (OMOcaptcha + Violentmonkey) SEKALI sebelum N worker berjalan serentak (anti race-condition!)
      ensureBundledChromiumExtensionsPrepared(this.getSavedCamoufoxOmoKeyRaw());
      if (fingerprintChromiumUseGeoIp) {
        await CamoufoxService.ensureGeoipDatabaseReady().catch(() => {});
      }
    }
    if (browserVariant === 'CHROME_FINGERPRINT') {
      ensureBundledChromiumExtensionsPrepared(this.getSavedCamoufoxOmoKeyRaw());
    }
    const batchStaticPolicy = normalizeStaticMediaPolicy({
      staticBypassMode: config.proxyStaticBypassMode,
      staticBypassRules: config.proxyStaticBypassRules,
      disableImages: config.proxyDisableImages,
    });
    const signupUrlMode = normalizeRobloxSignupUrlMode(config.signupUrlMode);
    if (browserVariant === 'CHROME_MANUAL' || browserVariant === 'EDGE_MANUAL') {
      const apiBase = `http://127.0.0.1:${env.PORT || 4000}`;
      ensureChromeMainAutofillExtension(apiBase, undefined, {
        stripDecorativeMedia: config.proxyDataSaver ?? true,
        staticBypassMode: batchStaticPolicy.staticBypassMode,
        staticBypassRules: batchStaticPolicy.staticBypassRules,
        disableImages: batchStaticPolicy.disableImages,
        signupUrlMode,
      });
    }
    const isFirefoxMainOrManual =
      browserVariant === 'FIREFOX_MANUAL' ||
      browserVariant === 'CAMOUFOX_MANUAL' ||
      browserVariant === 'FIREFOX_MAIN' ||
      browserVariant === 'ROTATE';

    if (browserVariant === 'CAMOUFOX_MANUAL') {
      const cfStatus = CamoufoxService.getStatus();
      if (!cfStatus.installed) {
        throw new Error(
          cfStatus.installing
            ? 'Camoufox masih sedang diunduh (~1,27 GB). Tunggu hingga selesai lalu klik Mulai lagi.'
            : 'Binary Camoufox belum terpasang di VPS ini. Klik tombol "DOWNLOAD CAMOUFOX" di panel Browser terlebih dahulu.'
        );
      }
      const camMasterDir = getMasterCamoufoxProfileDir(this.getProfilesRootDir());
      if (isFirefoxProfileLocked(camMasterDir)) {
        throw new Error(
          'Jendela Setup Master Camoufox masih terbuka. Tutup jendela Camoufox Setup dulu agar setting Violentmonkey & OMOcaptcha tersimpan sebelum menjalankan worker!'
        );
      }
      if (!hasValidMasterFirefoxProfile(camMasterDir)) {
        try {
          createOrSyncMasterCamoufoxProfile({
            sourceProfilePath: config.customFirefoxProfilePath,
            profilesRootDir: this.getProfilesRootDir(),
          });
        } catch {
          // non-fatal fallback
        }
      }
      // Jika API key OMOcaptcha sudah disimpan di DB namun belum tertanam di Master Camoufox, suntik otomatis headless
      const savedOmoKey = this.getSavedCamoufoxOmoKeyRaw();
      if (savedOmoKey && !hasOmoApiKeyInCamoufoxProfile(camMasterDir)) {
        try {
          await CamoufoxService.injectOmoCaptchaApiKeyHeadless({
            profileDir: camMasterDir,
            apiKey: savedOmoKey,
          });
        } catch {
          // non-fatal
        }
      }
      // Panaskan cache MMDB GeoIP & model fpgen Camoufox/Camoucat secara non-blocking (paralel dengan pre-check worker)
      // agar klik Mulai langsung merespons & jendela pertama muncul lebih cepat
      void CamoufoxService.warmupEngine(camoufoxUseGeoIp).catch(() => { });
    }

    if (isFirefoxMainOrManual && useMasterWarmProfile) {
      const masterDir = getMasterFirefoxProfileDir(this.getProfilesRootDir());
      if (!hasValidMasterFirefoxProfile(masterDir) && firefoxInfo.mainProfileDir) {
        try {
          createOrSyncMasterFirefoxProfile({
            sourceProfilePath: config.customFirefoxProfilePath,
            profilesRootDir: this.getProfilesRootDir(),
            resetExisting: true,
          });
        } catch {
          // fallback ke sinkron profil utama biasa jika pembuatan Master awal gagal
        }
      }
    }

    const autoSplitWindow = config.autoSplitWindow ?? true;
    const windowSplitMode: WindowSplitMode = config.windowSplitMode ?? 'AUTO';
    const workerTimeoutSeconds =
      config.workerTimeoutSeconds !== undefined
        ? Math.max(0, Math.min(3600, Number(config.workerTimeoutSeconds) || 0))
        : 120;
    const workingArea =
      (autoSplitWindow && workerCount > 1) || (browserVariant === 'CAMOUFOX_MANUAL' && !camoufoxHeadless)
        ? await getWindowsWorkingArea(true)
        : null;

    if (
      browserVariant === 'FIREFOX_MANUAL' ||
      browserVariant === 'FIREFOX_MAIN' ||
      browserVariant === 'ROTATE'
    ) {
      cleanupStaleEphemeralFirefoxClones(
        this.getProfilesRootDir(),
        undefined,
        'firefox_main_sync_worker'
      );
    } else if (browserVariant === 'CAMOUFOX_MANUAL') {
      cleanupStaleEphemeralFirefoxClones(
        this.getProfilesRootDir(),
        undefined,
        'camoufox_sync_worker'
      );
    }

    const workers: WorkerSlotStatus[] = Array.from({ length: workerCount }, (_, idx) => {
      const wId = idx + 1;
      const resolvedVar = this.resolveWorkerBrowserVariant(browserVariant, wId);
      const profileDisplay =
        resolvedVar === 'FIREFOX_MAIN' || resolvedVar === 'FIREFOX_MANUAL'
          ? `Clone Baru per Akun (sementara, dihapus usai tutup • Worker #${wId})`
          : resolvedVar === 'CHROME_MANUAL'
              ? `data/worker_profiles/chrome_main_sync_worker_${wId}`
              : resolvedVar === 'EDGE_MANUAL'
                ? `data/worker_profiles/edge_main_sync_worker_${wId}`
                : resolvedVar === 'PUR_BROWSER'
                  ? resolvedPurFixedProfile
                    ? `PUR Profil Tetap: ${resolvedPurFixedProfile.name} (${resolvedPurFixedProfile.id})`
                    : `PUR Browser Local API (${purBrowserApiUrl} • Worker #${wId})`
                  : resolvedVar === 'CAMOUFOX_MANUAL'
                ? `Clone Baru per Akun Camoufox (sementara, dihapus usai tutup • Worker #${wId})`
                : `data/worker_profiles/${resolvedVar.toLowerCase()}_worker_profile_${wId}`;
      return {
        workerId: wId,
        browserVariant: resolvedVar,
        profilePath: profileDisplay,
        state: 'IDLE',
        currentUsername: null,
        proxyServer: null,
        message: 'Siap memulai...',
        completedByWorker: 0,
        proxyBytes: 0,
        proxyBlockedRequests: 0,
        deadlineAt: null,
        remainingSeconds: null,
      };
    });

    this.pauseRequested = false;
    this.pauseStartedAtMs = null;

    this.batchState = {
      batchId: job.id,
      jobId: job.id,
      running: true,
      paused: false,
      pausedAt: null,
      accumulatedPauseMs: 0,
      totalTarget: quantity,
      completedCount: 0,
      failedCount: 0,
      replacedCount: 0,
      failureBreakdown: {
        chinaRedirect: 0,
        timeout: 0,
        browserClosed: 0,
        otherError: 0,
      },
      activeWorkerCount: workerCount,
      config: {
        ...config,
        quantity,
        workerCount,
        usernameLength,
        passwordLength,
        browserVariant,
        clearProfileBeforeRun,
        useMasterWarmProfile,
        camoufoxUseGeoIp,
        camoufoxHeadless,
        fingerprintChromiumUseGeoIp,
        fingerprintChromiumHeadless,
        chromeFingerprintUseGeoIp,
        chromeFingerprintHeadless,
        chromeFingerprintCompactApp,
        chromeManualAutofillMode,
        chromeManualNoDebugPort,
        proxyDataSaver: config.proxyDataSaver ?? true,
        proxyBlockHeavyMedia:
          (config.proxyDataSaver ?? true) ? (config.proxyBlockHeavyMedia ?? false) : false,
        proxyStaticBypassMode: batchStaticPolicy.staticBypassMode,
        proxyStaticBypassRules: batchStaticPolicy.staticBypassRules,
        proxyDisableImages: batchStaticPolicy.disableImages,
        signupUrlMode,
        autoCloseOnTryAgain: config.autoCloseOnTryAgain ?? true,
        autoSplitWindow,
        windowSplitMode,
        workerTimeoutSeconds,
        proxyOneAccountOneSticky: config.proxyOneAccountOneSticky ?? true,
        proxyStickyMode:
          config.proxyStickyMode === 'STICKY_PORT' ? 'STICKY_PORT' : 'SESSION_ID',
        proxyDistributionMode:
          config.proxyDistributionMode === 'RANDOM' ? 'RANDOM' : 'WORKER_GROUP',
      },
      workers,
      registeredLines: [],
      registeredLinesTotal: 0,
      startedAt: now,
      updatedAt: now,
      proxyTotalBytes: 0,
      proxyTotalBlockedRequests: 0,
      proxyTopHosts: [],
    };
    this.batchRegisteredLinesFull = [];

    const proxyStickyMode: ProxyStickyMode =
      config.proxyStickyMode === 'STICKY_PORT' ? 'STICKY_PORT' : 'SESSION_ID';
    const proxyDistributionMode: ProxyDistributionMode =
      config.proxyDistributionMode === 'RANDOM' ? 'RANDOM' : 'WORKER_GROUP';
    const staticOrderProxies: ParsedProxy[] = [...parsedProxies];
    if (proxyDistributionMode === 'RANDOM' && staticOrderProxies.length > 1) {
      for (let i = staticOrderProxies.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        const tmp = staticOrderProxies[i];
        staticOrderProxies[i] = staticOrderProxies[j];
        staticOrderProxies[j] = tmp;
      }
    }

    let proxyCursor = 0;
    let consecutiveFailures = 0;
    const MAX_CONSECUTIVE_FAILURES = Math.min(10000, Math.max(500, quantity));

    const workerPromises = workers.map(async (workerSlot) => {
      const resolvedVariant = this.resolveWorkerBrowserVariant(
        browserVariant,
        workerSlot.workerId
      );
      const tileRect =
        autoSplitWindow && workerCount > 1 && workingArea
          ? computeWorkerWindowRect({
            workerId: workerSlot.workerId,
            totalWorkers: workerCount,
            workingArea,
            layoutMode: windowSplitMode,
          })
          : null;

      // Jeda bertahap adaptif + jitter acak antar-worker agar peluncuran multi-browser tersebar merata
      // (~22 detik total walau 50 worker aktif) tanpa penumpukan startup ratusan browser serentak
      if (workerSlot.workerId > 1) {
        workerSlot.message = `Menunggu giliran start worker #${workerSlot.workerId}...`;
        const launchStepMs =
          workerCount <= 12
            ? 1250
            : Math.max(350, Math.round(22000 / Math.max(1, workerCount - 1)));
        const launchJitterMs =
          (workerSlot.workerId - 1) * launchStepMs + Math.floor(Math.random() * 450);
        await new Promise((r) => setTimeout(r, launchJitterMs));
      }

      let exhaustedStaticProxy = false;
      while (!this.stopRequested && (candidateQueue.length > 0 || remainingToGenerate > 0)) {
        while (this.pauseRequested && !this.stopRequested) {
          workerSlot.state = 'IDLE';
          workerSlot.currentUsername = null;
          workerSlot.deadlineAt = null;
          workerSlot.remainingSeconds = null;
          workerSlot.message = 'Dijeda (Paused) — menunggu operator klik Resume...';
          await new Promise((r) => setTimeout(r, 300));
        }
        if (this.stopRequested) break;

        const nextCandidate = takeNextCandidate();
        if (!nextCandidate) break;

        const oneAccountOneSticky = config.proxyOneAccountOneSticky ?? true;
        let assignedProxy: ParsedProxy | null = null;
        if (config.useProxy && parsedProxies.length > 0) {
          const cursorIndex = proxyCursor++;
          const selectedIndex =
            proxyDistributionMode === 'RANDOM'
              ? crypto.randomInt(0, parsedProxies.length)
              : this.resolveWorkerGroupProxyIndex(
                workerSlot.workerId,
                workerCount,
                parsedProxies.length
              );
          const selectedBaseProxy = parsedProxies[selectedIndex];
          if (oneAccountOneSticky) {
            const allocated = this.allocateUniqueStickyProxy(
              selectedBaseProxy,
              cursorIndex + 1,
              workerSlot.workerId,
              proxyStickyMode
            );
            if (allocated.isDynamicSession) {
              assignedProxy = allocated.proxy;
            } else {
              // Proxy statis (tanpa -session- / ;sessid.): ambil unik dari staticOrderProxies agar tidak terpakai ganda
              if (cursorIndex >= staticOrderProxies.length) {
                this.batchState.failedCount++;
                exhaustedStaticProxy = true;
                workerSlot.state = 'ERROR';
                workerSlot.currentUsername = null;
                workerSlot.message = `Daftar proxy habis (${staticOrderProxies.length} proxy statis sudah terpakai untuk mode 1 akun = 1 proxy).`;
                break;
              }
              assignedProxy = staticOrderProxies[cursorIndex];
            }
          } else {
            assignedProxy = selectedBaseProxy;
          }
        }

        workerSlot.state = 'OPENING_BROWSER';
        workerSlot.currentUsername = nextCandidate.candidateUsername;
        workerSlot.proxyServer = assignedProxy ? assignedProxy.display : 'Direct (Tanpa Proxy)';
        workerSlot.message = `Membuka ${resolvedVariant} (Profil #${workerSlot.workerId}) untuk ${nextCandidate.candidateUsername}...`;
        this.batchState.updatedAt = new Date().toISOString();

        const candidateRow = db.raw
          .prepare('SELECT * FROM generated_account_data WHERE id = ?')
          .get(nextCandidate.id) as GeneratedAccountDataRecord | undefined;

        if (!candidateRow || !candidateRow.credential_id) {
          this.batchState.failedCount++;
          continue;
        }

        const password = CredentialVault.retrieveSecretPayload(candidateRow.credential_id).password;

        const monthsList = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const rBirthMonth =
          config.birthMonth && config.birthMonth !== 'RANDOM' && monthsList.includes(config.birthMonth)
            ? config.birthMonth
            : monthsList[Math.floor(Math.random() * 12)];
        const rBirthDay =
          config.birthDay && config.birthDay !== 'RANDOM'
            ? config.birthDay.padStart(2, '0')
            : String(Math.floor(Math.random() * 25) + 1).padStart(2, '0');
        const rBirthYear =
          config.birthYear && config.birthYear !== 'RANDOM'
            ? config.birthYear
            : String(Math.floor(Math.random() * 7) + 1998);
        const rGender: 'MALE' | 'FEMALE' =
          config.gender === 'RANDOM' ? (Math.random() > 0.5 ? 'MALE' : 'FEMALE') : config.gender;

        workerSlot.currentPassword = password;
        workerSlot.formHint = `Lahir: ${rBirthMonth} ${rBirthDay} ${rBirthYear} | Gender: ${rGender}${assignedProxy?.username
            ? ' | Proxy diteruskan lewat jembatan lokal (tanpa popup login)'
            : ''
          }`;
        workerSlot.state = 'WAITING_REGISTRATION';
        workerSlot.message =
          resolvedVariant === 'CAMOUFOX_MANUAL'
            ? `Camoufox (${camoufoxHeadless ? 'Headless' : 'Headed'}${camoufoxUseGeoIp && assignedProxy ? ' + GeoIP' : ''}) dibuka untuk ${nextCandidate.candidateUsername}...`
            : resolvedVariant === 'FINGERPRINT_CHROMIUM'
              ? `Fingerprint Chromium C++ (${fingerprintChromiumHeadless ? 'Headless' : 'Headed'}${fingerprintChromiumUseGeoIp && assignedProxy ? ' + GeoIP' : ''}) dibuka untuk ${nextCandidate.candidateUsername}...`
              : resolvedVariant === 'CHROME_FINGERPRINT'
                ? `Chrome Fingerprint (${chromeFingerprintHeadless ? 'Headless' : 'Headed'}${chromeFingerprintUseGeoIp && assignedProxy ? ' + GeoIP' : ''}) dibuka untuk ${nextCandidate.candidateUsername}...`
                : resolvedVariant === 'FIREFOX_MANUAL'
                  ? `Firefox dibuka biasa. Klik bookmark RAGE AUTOFILL di halaman Roblox (atau salin manual), selesaikan CAPTCHA (${nextCandidate.candidateUsername})...`
                  : resolvedVariant === 'CHROME_MANUAL'
                    ? `Google Chrome Utama (Persistent Loop, tanpa tutup browser) aktif untuk ${nextCandidate.candidateUsername}...`
                    : resolvedVariant === 'EDGE_MANUAL'
                      ? `Microsoft Edge Utama (Persistent Loop / Mode A-B-C) aktif untuk ${nextCandidate.candidateUsername}...`
                      : resolvedVariant === 'PUR_BROWSER'
                        ? `PUR Browser Local API (${purBrowserApiUrl}) membuat profil terisolasi untuk ${nextCandidate.candidateUsername}...`
                        : `Mengisi form & menunggu pendaftaran ${nextCandidate.candidateUsername}...`;
        this.batchState.updatedAt = new Date().toISOString();

        const result = await this.executeSingleWorkerRegistration({
          candidate: candidateRow,
          password,
          performedById: performedById ?? null,
          workerId: workerSlot.workerId,
          totalWorkers: workerCount,
          tileRect:
            (camoufoxHeadless && resolvedVariant === 'CAMOUFOX_MANUAL') ||
              (fingerprintChromiumHeadless && resolvedVariant === 'FINGERPRINT_CHROMIUM') ||
              (chromeFingerprintHeadless && resolvedVariant === 'CHROME_FINGERPRINT')
              ? null
              : tileRect,
          screenArea: workingArea ? { width: workingArea.width, height: workingArea.height } : null,
          variant: resolvedVariant,
          clearProfile: resolvedVariant === 'FIREFOX_MAIN' ? false : clearProfileBeforeRun,
          customFirefoxProfilePath: config.customFirefoxProfilePath,
          cachedFirefoxInfo: firefoxInfo,
          useMasterWarmProfile,
          camoufoxUseGeoIp,
          camoufoxHeadless,
          fingerprintChromiumUseGeoIp,
          fingerprintChromiumHeadless,
          chromeFingerprintUseGeoIp,
          chromeFingerprintHeadless,
          chromeFingerprintCompactApp,
          chromeManualAutofillMode,
          chromeManualNoDebugPort,
          purBrowserApiUrl,
          purBrowserApiToken,
          purBrowserProfileId: resolvedPurFixedProfile?.id || rawPurProfileQuery || undefined,
          purBrowserProfileName: resolvedPurFixedProfile?.name || undefined,
          proxy: assignedProxy,
          proxyDataSaver: config.proxyDataSaver ?? true,
          proxyBlockHeavyMedia:
            (config.proxyDataSaver ?? true) ? (config.proxyBlockHeavyMedia ?? false) : false,
          proxyStaticBypassMode: batchStaticPolicy.staticBypassMode,
          proxyStaticBypassRules: batchStaticPolicy.staticBypassRules,
          proxyDisableImages: batchStaticPolicy.disableImages,
          signupUrlMode,
          autoCloseOnTryAgain: config.autoCloseOnTryAgain ?? true,
          timeoutSeconds: workerTimeoutSeconds,
          onDeadline: (deadlineAt) => {
            workerSlot.deadlineAt = deadlineAt;
            this.syncLiveProxyStats();
          },
          birthDay: rBirthDay,
          birthMonth: rBirthMonth,
          birthYear: rBirthYear,
          gender: rGender,
        });

        workerSlot.deadlineAt = null;
        workerSlot.remainingSeconds = null;
        this.syncLiveProxyStats();
        workerSlot.currentPassword = null;
        workerSlot.formHint = null;

        if (result.browserVariant) {
          workerSlot.browserVariant = result.browserVariant;
        }
        if (result.profileDir) {
          workerSlot.profilePath = result.profileDir;
        }

        if (result.status === 'COMPLETED' && result.formattedOutput) {
          consecutiveFailures = 0;
          workerSlot.completedByWorker++;
          this.batchState.completedCount++;
          this.batchRegisteredLinesFull.unshift(result.formattedOutput);
          this.batchState.registeredLines.unshift(result.formattedOutput);
          if (this.batchState.registeredLines.length > this.MAX_BATCH_PREVIEW_LINES) {
            this.batchState.registeredLines.length = this.MAX_BATCH_PREVIEW_LINES;
          }
          this.batchState.registeredLinesTotal = this.batchRegisteredLinesFull.length;
          workerSlot.message = `Berhasil simpan ${result.robloxUsername}:password:cookie!`;
        } else {
          this.batchState.failedCount++;
          const fb =
            this.batchState.failureBreakdown ??
            (this.batchState.failureBreakdown = {
              chinaRedirect: 0,
              timeout: 0,
              browserClosed: 0,
              otherError: 0,
            });
          const msgLower = (result.message || '').toLowerCase();
          if (msgLower.includes('roblox.cn') || msgLower.includes('ip china')) {
            fb.chinaRedirect++;
          } else if (result.status === 'TIMEOUT') {
            fb.timeout++;
          } else if (result.status === 'CANCELED') {
            fb.browserClosed++;
          } else {
            fb.otherError++;
          }
          consecutiveFailures++;
          if (
            !this.stopRequested &&
            this.batchState.completedCount < quantity &&
            consecutiveFailures < MAX_CONSECUTIVE_FAILURES
          ) {
            try {
              const replacement = this.createReplacementCandidate({
                failedCandidateId: candidateRow.id,
                reason: result.message || result.status,
                jobId: job.id,
                usernamePrefix,
                usernameLength,
                passwordPrefix,
                passwordLength,
                performedById: performedById ?? null,
              });
              candidateQueue.unshift(replacement);
              this.batchState.replacedCount = (this.batchState.replacedCount ?? 0) + 1;
              workerSlot.message = `${result.message} Diganti username & password baru (${replacement.candidateUsername})...`;
            } catch (repErr) {
              workerSlot.message = `${result.message} (Gagal buat pengganti: ${repErr instanceof Error ? repErr.message : String(repErr)
                })`;
            }
          } else {
            workerSlot.message = result.message;
          }
        }
        this.batchState.updatedAt = new Date().toISOString();

        if (!this.stopRequested && (candidateQueue.length > 0 || remainingToGenerate > 0)) {
          await new Promise((r) => setTimeout(r, 150 + Math.floor(Math.random() * 250)));
        }
      }

      if (!exhaustedStaticProxy) {
        workerSlot.state = 'STOPPED';
        workerSlot.currentUsername = null;
        workerSlot.message = this.stopRequested ? 'Dihentikan oleh operator.' : 'Selesai.';
      }
      workerSlot.deadlineAt = null;
      workerSlot.remainingSeconds = null;
      this.batchState.activeWorkerCount = Math.max(0, this.batchState.activeWorkerCount - 1);
      if (this.batchState.activeWorkerCount === 0) {
        this.syncLiveProxyStats();
        this.batchState.running = false;
        this.batchState.paused = false;
        this.batchState.pausedAt = null;
        this.pauseRequested = false;
        this.pauseStartedAtMs = null;
        const leftoverBridges = Array.from(this.persistentManualBridges.values());
        this.persistentManualBridges.clear();
        for (const b of leftoverBridges) {
          b.close();
        }
        void this.closeAllPersistentChromeAppWorkers();
        void this.closeAllPersistentChromeManualWorkers();
      }
      this.batchState.updatedAt = new Date().toISOString();
    });

    void Promise.all(workerPromises);

    return this.batchState;
  }

  public static pauseBatchWorkers(): BatchRunState {
    if (!this.batchState.running || this.batchState.paused) {
      return this.batchState;
    }
    this.pauseRequested = true;
    this.pauseStartedAtMs = Date.now();
    const nowIso = new Date(this.pauseStartedAtMs).toISOString();
    this.batchState.paused = true;
    this.batchState.pausedAt = nowIso;
    this.batchState.updatedAt = nowIso;
    for (const w of this.batchState.workers) {
      if (w.state === 'IDLE') {
        w.message = 'Dijeda (Paused) — menunggu operator klik Resume...';
      }
    }
    return this.batchState;
  }

  public static resumeBatchWorkers(): BatchRunState {
    if (!this.batchState.running || !this.batchState.paused) {
      return this.batchState;
    }
    if (this.pauseStartedAtMs !== null) {
      this.batchState.accumulatedPauseMs =
        (this.batchState.accumulatedPauseMs ?? 0) +
        Math.max(0, Date.now() - this.pauseStartedAtMs);
    }
    this.pauseRequested = false;
    this.pauseStartedAtMs = null;
    this.batchState.paused = false;
    this.batchState.pausedAt = null;
    this.batchState.updatedAt = new Date().toISOString();
    for (const w of this.batchState.workers) {
      if (w.state === 'IDLE') {
        w.message = 'Melanjutkan antrean worker...';
      }
    }
    return this.batchState;
  }

  public static async stopBatchWorkers(): Promise<BatchRunState> {
    this.stopRequested = true;
    this.pauseRequested = false;
    this.pauseStartedAtMs = null;
    this.batchState.running = false;
    this.batchState.paused = false;
    this.batchState.pausedAt = null;
    for (const w of this.batchState.workers) {
      w.deadlineAt = null;
      w.remainingSeconds = null;
    }
    this.batchState.updatedAt = new Date().toISOString();

    for (const waiters of this.homeSignalWaiters.values()) {
      for (const resolve of waiters) resolve();
      waiters.clear();
    }
    while (this.launchWaitQueue.length > 0) {
      const next = this.launchWaitQueue.shift();
      if (next) next();
    }

    const contexts = Array.from(this.activeContexts.values());
    this.activeContexts.clear();
    const marionettes = Array.from(this.activeMarionetteSessions.values());
    this.activeMarionetteSessions.clear();
    const manualFirefoxHandles = Array.from(this.activeManualFirefoxHandles.values());
    this.activeManualFirefoxHandles.clear();
    const manualBridges = Array.from(this.persistentManualBridges.values());
    this.persistentManualBridges.clear();
    for (const b of manualBridges) {
      b.close();
    }
    await Promise.all([
      ...contexts.map((c) => c.close().catch(() => { })),
      ...marionettes.map((m) => m.close().catch(() => { })),
      ...manualFirefoxHandles.map((h) =>
        closeFirefoxManualInstance({
          profileDir: h.profileDir,
          spawnedPid: h.spawnedPid,
          usedIsolatedInstance: h.usedIsolatedInstance,
          wasMainProfileLockedBeforeLaunch: h.wasMainProfileLockedBeforeLaunch,
          processName: h.processName,
          headless: h.headless,
        }).catch(() => false)
      ),
      this.closeAllPersistentChromeAppWorkers(),
      this.closeAllPersistentChromeManualWorkers(),
    ]);

    cleanupStaleEphemeralFirefoxClones(this.getProfilesRootDir());

    return this.batchState;
  }

  public static async startAssistedSession(
    candidateId: string,
    performedById?: string | null,
    browserVariant: 'CHROME' | 'EDGE' | 'FIREFOX' | 'CHROMIUM' = 'CHROME'
  ): Promise<AssistedSessionStatus> {
    const existing = this.sessions.get(candidateId);
    if (
      existing &&
      (existing.status === 'LAUNCHING' || existing.status === 'FORM_FILLED_WAITING_HUMAN')
    ) {
      return existing;
    }

    const candidate = db.raw
      .prepare('SELECT * FROM generated_account_data WHERE id = ?')
      .get(candidateId) as GeneratedAccountDataRecord | undefined;

    if (!candidate) {
      throw new Error('Kandidat akun tidak ditemukan');
    }
    if (candidate.registration_state === 'REGISTERED') {
      throw new Error('Kandidat akun ini sudah terdaftar (REGISTERED)');
    }

    const password = candidate.credential_id
      ? CredentialVault.retrieveSecretPayload(candidate.credential_id).password
      : null;

    if (!password) {
      throw new Error('Password kandidat tidak ditemukan di dalam Credential Vault');
    }

    const now = new Date().toISOString();
    const initialStatus: AssistedSessionStatus = {
      candidateId,
      candidateUsername: candidate.candidate_username,
      browserVariant,
      status: 'LAUNCHING',
      message: `Membuka ${browserVariant} (Isolated Worker Profile) menuju https://www.roblox.com/...`,
      robloxUserId: null,
      robloxUsername: null,
      accountId: null,
      formattedOutput: null,
      startedAt: now,
      updatedAt: now,
    };

    this.sessions.set(candidateId, initialStatus);

    void this.executeSingleWorkerRegistration({
      candidate,
      password,
      performedById: performedById ?? null,
      workerId: 1,
      variant: browserVariant,
      clearProfile: true,
      proxy: null,
      birthDay: 'RANDOM',
      birthMonth: 'RANDOM',
      birthYear: 'RANDOM',
      gender: 'RANDOM',
    });

    return initialStatus;
  }

  private static updateStatus(
    candidateId: string,
    patch: Partial<AssistedSessionStatus>
  ): AssistedSessionStatus {
    const curr = this.sessions.get(candidateId) ?? {
      candidateId,
      candidateUsername: '',
      status: 'LAUNCHING',
      message: '',
      robloxUserId: null,
      robloxUsername: null,
      accountId: null,
      formattedOutput: null,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const updated: AssistedSessionStatus = {
      ...curr,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.sessions.set(candidateId, updated);
    if (this.sessions.size > this.MAX_SESSIONS_CACHE) {
      const oldestKey = this.sessions.keys().next().value;
      if (oldestKey && oldestKey !== candidateId) {
        this.sessions.delete(oldestKey);
      }
    }
    return updated;
  }

  private static async executeSingleWorkerRegistration(params: {
    candidate: GeneratedAccountDataRecord;
    password: string;
    performedById: string | null;
    workerId: number;
    totalWorkers?: number;
    tileRect?: WindowRect | null;
    screenArea?: { width: number; height: number } | null;
    variant:
    | 'CHROME'
    | 'CHROME_MANUAL'
    | 'EDGE_MANUAL'
    | 'PUR_BROWSER'
    | 'CHROME_FINGERPRINT'
    | 'FINGERPRINT_CHROMIUM'
    | 'EDGE'
    | 'FIREFOX'
    | 'FIREFOX_MAIN'
    | 'FIREFOX_MANUAL'
    | 'CAMOUFOX_MANUAL'
    | 'CHROMIUM';
    clearProfile: boolean;
    customFirefoxProfilePath?: string;
    cachedFirefoxInfo?: FirefoxProfileInfo;
    useMasterWarmProfile?: boolean;
    camoufoxUseGeoIp?: boolean;
    camoufoxHeadless?: boolean;
    fingerprintChromiumUseGeoIp?: boolean;
    fingerprintChromiumHeadless?: boolean;
    chromeFingerprintUseGeoIp?: boolean;
    chromeFingerprintHeadless?: boolean;
    chromeFingerprintCompactApp?: boolean;
    chromeManualAutofillMode?: ChromeManualAutofillMode;
    chromeManualNoDebugPort?: boolean;
    purBrowserApiUrl?: string;
    purBrowserApiToken?: string;
    purBrowserProfileId?: string;
    purBrowserProfileName?: string;
    proxy: ParsedProxy | null;
    proxyDataSaver?: boolean;
    proxyBlockHeavyMedia?: boolean;
    proxyStaticBypassMode?: ProxyStaticBypassMode;
    proxyStaticBypassRules?: string;
    proxyDisableImages?: boolean;
    signupUrlMode?: RobloxSignupUrlMode;
    autoCloseOnTryAgain?: boolean;
    timeoutSeconds?: number;
    onDeadline?: (deadlineAt: number | null) => void;
    birthDay: string;
    birthMonth: string;
    birthYear: string;
    gender: 'MALE' | 'FEMALE' | 'RANDOM';
  }): Promise<AssistedSessionStatus> {
    const { candidate, password, performedById, workerId, variant, clearProfile, proxy } = params;

    if (variant === 'FIREFOX_MANUAL' || variant === 'CAMOUFOX_MANUAL') {
      return this.executeFirefoxManualRegistration({
        ...params,
        variant,
      });
    }

    if (variant === 'FINGERPRINT_CHROMIUM') {
      return this.executeFingerprintChromiumManualRegistration(params);
    }

    if (variant === 'PUR_BROWSER') {
      return this.executePurBrowserRegistration(params);
    }

    if (variant === 'CHROME_MANUAL' || variant === 'EDGE_MANUAL') {
      return this.executeChromeMainManualRegistration({
        ...params,
        browserEngine: variant === 'EDGE_MANUAL' ? 'EDGE' : 'CHROME',
      });
    }

    const installedFirefoxExe = detectInstalledFirefoxExecutable();
    if (
      variant === 'FIREFOX_MAIN' ||
      (variant === 'FIREFOX' &&
        installedFirefoxExe &&
        !fs.existsSync(firefox.executablePath()))
    ) {
      return this.executeFirefoxMarionetteRegistration({
        ...params,
        variant,
      });
    }

    let context: BrowserContext | null = null;
    let reusableChromeApp: PersistentChromeAppWorker | null = null;
    const dataSaver = params.proxyDataSaver ?? true;
    const blockHeavyMedia = dataSaver ? (params.proxyBlockHeavyMedia ?? false) : false;
    const staticPolicy = normalizeStaticMediaPolicy({
      staticBypassMode: params.proxyStaticBypassMode,
      staticBypassRules: params.proxyStaticBypassRules,
      disableImages: params.proxyDisableImages,
    });
    const staticPolicyActive = isStaticMediaPolicyActive(staticPolicy);

    const autoCloseOnTryAgain = params.autoCloseOnTryAgain ?? true;
    const releaseOrParkSession = async (keepAliveForReuse: boolean): Promise<void> => {
      if (reusableChromeApp) {
        const shouldKeepAlive =
          keepAliveForReuse &&
          this.batchState.running &&
          !this.stopRequested &&
          isPersistentChromeAppWorkerAlive(reusableChromeApp);
        if (shouldKeepAlive) {
          await parkChromeAppWorkerIdle(reusableChromeApp);
          return;
        }
        if (this.persistentChromeAppWorkers.get(workerId) === reusableChromeApp) {
          this.persistentChromeAppWorkers.delete(workerId);
        }
        await closePersistentChromeAppWorker(reusableChromeApp).catch(() => { });
        reusableChromeApp = null;
        return;
      }
      if (context) {
        await context.close().catch(() => { });
        context = null;
      }
    };

    this.updateStatus(candidate.id, {
      candidateId: candidate.id,
      candidateUsername: candidate.candidate_username,
      workerId,
      browserVariant: variant,
      proxyUsed: proxy ? proxy.display : null,
      status: 'LAUNCHING',
      message: `Worker #${workerId} [${variant}]: Membuka profil terisolasi...`,
    });

    try {
      const launched = await this.launchIsolatedWorkerContext({
        variant,
        workerId,
        totalWorkers: params.totalWorkers,
        clearProfile,
        proxy,
        proxyDataSaver: dataSaver,
        proxyBlockHeavyMedia: blockHeavyMedia,
        proxyStaticBypassMode: staticPolicy.staticBypassMode,
        proxyStaticBypassRules: staticPolicy.staticBypassRules,
        proxyDisableImages: staticPolicy.disableImages,
        signupUrlMode: normalizeRobloxSignupUrlMode(params.signupUrlMode),
        tileRect: params.tileRect ?? null,
        chromeFingerprintUseGeoIp: params.chromeFingerprintUseGeoIp,
        chromeFingerprintHeadless: params.chromeFingerprintHeadless,
        chromeFingerprintCompactApp: params.chromeFingerprintCompactApp,
        fingerprintChromiumUseGeoIp: params.fingerprintChromiumUseGeoIp,
        fingerprintChromiumHeadless: params.fingerprintChromiumHeadless,
      });
      context = launched.context;
      reusableChromeApp = launched.reusableChromeApp ?? null;
      if (!reusableChromeApp) {
        this.activeContexts.set(candidate.id, context);
      }

      if (!reusableChromeApp && (dataSaver || blockHeavyMedia || staticPolicyActive)) {
        if (dataSaver || blockHeavyMedia) {
          await context.addInitScript(buildStripDecorativeBgInitScript());
        }
        await context.route('**/*', async (route) => {
          try {
            const reqUrl = route.request().url();
            const resType = route.request().resourceType();
            if (
              resType === 'document' &&
              /^https?:\/\/(?:www|web)\.roblox\.com\/(?:[a-z]{2}(?:-[a-z0-9]{2,6})?\/)?home(?:[/?#]|$)/i.test(
                reqUrl
              )
            ) {
              const cks = await launched.context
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
            if ((dataSaver || blockHeavyMedia) && isDecorativeRobloxMediaUrl(reqUrl, resType)) {
              return route.fulfill({
                status: 200,
                contentType: 'image/gif',
                body: TRANSPARENT_1X1_GIF_BUFFER,
              });
            }
            const host = new URL(reqUrl).hostname;
            if ((dataSaver || blockHeavyMedia) && isBlockedByDataSaver(host, { dataSaver, blockHeavyMedia })) {
              return route.abort();
            }
            if (staticPolicyActive && (await handlePlaywrightStaticMediaRoute(route, staticPolicy))) {
              return;
            }
          } catch {
            // ignore non-standard URLs
          }
          return route.continue();
        });
      }

      if (!reusableChromeApp && clearProfile) {
        await context.clearCookies().catch(() => { });
      }

      const existingPages = context.pages();
      const page =
        reusableChromeApp && !reusableChromeApp.page.isClosed()
          ? reusableChromeApp.page
          : existingPages.length > 0
            ? existingPages[0]
            : await context.newPage();

      await page.goto(resolveRobloxSignupUrl(params.signupUrlMode), {
        waitUntil: 'domcontentloaded',
        timeout: 45000,
      });

      // Deteksi halaman error jaringan ("This site can't be reached") atau redirect China (roblox.cn) langsung setelah goto
      const landedUrl = page.url();
      if (/^chrome-error:\/\//i.test(landedUrl)) {
        await releaseOrParkSession(true);
        return this.updateStatus(candidate.id, {
          status: 'ERROR',
          message: `Worker #${workerId} [${launched.effectiveVariant}]: Halaman gagal dimuat (proxy putus / This site can't be reached) — rotasi proxy.`,
        });
      }
      try {
        const landedHost = new URL(landedUrl).hostname;
        if (/(?:^|\.)roblox\.cn$/i.test(landedHost)) {
          await releaseOrParkSession(true);
          return this.updateStatus(candidate.id, {
            status: 'ERROR',
            message: `Worker #${workerId} [${launched.effectiveVariant}]: IP China terdeteksi (redirect ke ${landedHost}) — rotasi proxy.`,
          });
        }
      } catch {
        // ignore invalid URL
      }

      const fillPayload = this.normalizeSignupPayload({
        birthMonth: params.birthMonth,
        birthDay: params.birthDay,
        birthYear: params.birthYear,
        username: candidate.candidate_username,
        gender: params.gender,
        password,
      });
      const autofillRes = await runRobloxAutofillInPlaywright(page, fillPayload).catch(() => null);
      const effectiveFillUsername = autofillRes?.finalUsername || candidate.candidate_username;
      const fpHint = launched.fingerprintProfile
        ? ` [FP:${launched.fingerprintProfile.id} • ${launched.fingerprintProfile.countryCode}/${launched.fingerprintProfile.timezone}]`
        : '';

      this.updateStatus(candidate.id, {
        browserVariant: launched.effectiveVariant,
        profileDir: launched.profileDir,
        status: 'FORM_FILLED_WAITING_HUMAN',
        message: autofillRes?.ok
          ? `Worker #${workerId} [${launched.effectiveVariant}]${fpHint}: Formulir (${effectiveFillUsername}) terisi otomatis. Menunggu pendaftaran selesai...`
          : `Worker #${workerId} [${launched.effectiveVariant}]${fpHint}: Browser siap (${effectiveFillUsername}). Menunggu pendaftaran selesai...`,
      });

      // 5. Wait for registration completion (.ROBLOSECURITY cookie issued) without touching the DOM
      const timeoutSec = params.timeoutSeconds !== undefined ? Math.max(0, params.timeoutSeconds) : 120;
      const timeoutMs = timeoutSec > 0 ? timeoutSec * 1000 : 60 * 60 * 1000;
      const deadline = Date.now() + timeoutMs;
      params.onDeadline?.(timeoutSec > 0 ? deadline : null);

      let roblosecurityCookie: string | null = null;
      let detectedUserId: string | null = null;
      let detectedUsername: string | null = null;
      let timedOut = false;
      let contextClosed = false;
      let emptyPagesStreak = 0;
      context.once('close', () => {
        contextClosed = true;
      });

      const readContextRoblosecurity = async (): Promise<string | null> => {
        if (!context || contextClosed) return null;
        try {
          const cookies = await context.cookies([
            'https://www.roblox.com',
            'https://roblox.com',
            'https://auth.roblox.com',
          ]);
          const found = cookies.find((c) => c.name === '.ROBLOSECURITY' && c.value.length > 20);
          if (found) return found.value;
        } catch {
          // fallback ke CDP langsung di bawah
        }
        if (reusableChromeApp && !reusableChromeApp.closed) {
          try {
            const cdpCookies = (await reusableChromeApp.cdp.send('Storage.getCookies')) as {
              cookies?: Array<{ name?: string; value?: string; domain?: string }>;
            };
            const hit = (cdpCookies.cookies ?? []).find(
              (c) =>
                c.name === '.ROBLOSECURITY' &&
                typeof c.value === 'string' &&
                c.value.length > 20 &&
                /roblox\.com$/i.test(String(c.domain || ''))
            );
            if (hit?.value) return hit.value;
          } catch {
            // ignore CDP error
          }
        }
        return null;
      };

      // Hentikan pemuatan halaman /home seketika (termasuk saat Data Saver OFF: "0 blokir kecuali /home")
      const haltChromiumHomePage = async () => {
        if (page.isClosed()) return;
        await page
          .evaluate(() => {
            try {
              window.stop();
              window.location.replace('about:blank');
            } catch {
              // ignore
            }
          })
          .catch(() => {});
      };

      // Listener instan: begitu frame utama berpindah ke /home, langsung stop loading /home
      let sawChromiumHomeNav = false;
      const onFrameNav = (frame: any) => {
        try {
          if (frame === page.mainFrame()) {
            const u = String(frame.url() || '');
            if (/roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?home(?:\/|\?|$)/i.test(u)) {
              sawChromiumHomeNav = true;
              void haltChromiumHomePage();
            }
          }
        } catch {
          // ignore
        }
      };
      page.on('framenavigated', onFrameNav);

      let fastErrorReason: string | null = null;
      let tryAgainHits = 0;
      let pollTick = 0;

      try {
      while (!this.stopRequested) {
        if (Date.now() >= deadline) {
          timedOut = true;
          break;
        }
        pollTick++;

        // Cek cookie DULU sebelum memeriksa openPages agar cookie yang muncul sesaat sebelum tab menutup tidak hilang
        const freshCookie = await readContextRoblosecurity();
        if (freshCookie && this.claimFreshCapturedCookie(freshCookie)) {
          roblosecurityCookie = freshCookie;
          // Hentikan /home seketika agar tidak membuang kuota proxy atau waktu tunggu
          await haltChromiumHomePage();
          break;
        }

        if (sawChromiumHomeNav) {
          // Tunggu sebentar (maks 1,5 dtk) bila /home sudah tercapai namun cookie baru ter-commit
          const flushEnd = Date.now() + 1500;
          while (!roblosecurityCookie && Date.now() < flushEnd && !this.stopRequested) {
            const lateCk = await readContextRoblosecurity();
            if (lateCk && this.claimFreshCapturedCookie(lateCk)) {
              roblosecurityCookie = lateCk;
              break;
            }
            await new Promise((r) => setTimeout(r, 150));
          }
          if (roblosecurityCookie) break;
        }

        // Deteksi cepat modal "Please try again" / error fatal Step 2 tiap tick (~750ms) agar Chromium langsung tutup:
        // 1) Membaca sinyal `dataset.rageFatalError` dari ekstensi RAGE Watcher MV3 (menembus OOPIF Arkose/PX & Shadow DOM)
        // 2) Fallback pemindaian langsung DOM + Shadow DOM (tanpa pemotongan 1200 karakter) pada main frame & child frames
        if (autoCloseOnTryAgain && !page.isClosed()) {
          try {
            const topWatcherErr = await page
              .evaluate(() => {
                const flagged = document.documentElement?.dataset?.rageFatalError || '';
                if (flagged) return { direct: flagged, text: '' };
                const parts: string[] = [];
                const walk = (root: Node | null, budget: { left: number }) => {
                  if (!root || budget.left <= 0) return;
                  const stack: Node[] = [root];
                  let steps = 0;
                  while (stack.length > 0 && budget.left > 0 && steps < 500) {
                    const n = stack.pop()!;
                    steps++;
                    if (n.nodeType === 3) {
                      const v = (n.nodeValue || '').trim();
                      if (v) {
                        parts.push(v);
                        budget.left -= v.length + 1;
                      }
                      continue;
                    }
                    if (n.nodeType === 1) {
                      const el = n as HTMLElement;
                      const tag = (el.tagName || '').toUpperCase();
                      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG') continue;
                      if (el.hidden || el.getAttribute('aria-hidden') === 'true') continue;
                      if (el.shadowRoot) stack.push(el.shadowRoot);
                    }
                    const kids = n.childNodes;
                    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
                  }
                };
                const selectors =
                  '[role="dialog"], [aria-modal="true"], [role="alert"], [id*="modal"], [class*="modal"], [id*="dialog"], [id*="px-captcha"], [data-testid*="challenge"], [data-testid*="error"], [data-testid="signup-v2-add-auth-method-panel"], form[data-testid="add-auth-method-page"], [data-testid="password-auth-method"], #signup-error-message, .text-error';
                const els = document.querySelectorAll(selectors);
                const budget = { left: 4500 };
                for (let i = 0; i < els.length && i < 25; i++) {
                  walk(els[i], budget);
                }
                if (parts.length === 0 && document.body) {
                  walk(document.body, { left: 4500 });
                }
                return { direct: '', text: parts.join(' ') };
              })
              .catch(() => ({ direct: '', text: '' }));

            if (topWatcherErr.direct) {
              fastErrorReason = `${topWatcherErr.direct} (fast-abort & ganti proxy)`;
              break;
            }

            const matchesFatalModal = (txt: string, isChallengeFrame = false): string | null => {
              if (!txt) return null;
              if (/(?:an\s+unknown\s+error\s+occurred|ocorr?eu\s+um\s+erro\s+desconhecido|terjadi\s+kesalahan\s+yang\s+tidak\s+diketahui)/i.test(txt)) {
                return 'Roblox Step 2: An unknown error occurred (Please try again later)';
              }
              if (/(?:too\s+many\s+attempts|muitas\s+tentativas|terlalu\s+banyak\s+percobaan|demasiados\s+intentos)/i.test(txt)) {
                return 'Roblox Error: Too many attempts (Please try again later)';
              }
              const hasTryAgain =
                /please\s+try\s+again|try\s+again\s+later|tente\s+novamente|inténtalo\s+de\s+nuevo|coba\s+lagi/i.test(
                  txt
                );
              if (!hasTryAgain) return null;
              if (
                /reference\s*id|id\s+de\s+referência|verify\s+you['’]?re\s+human|verifique\s+(?:que|se)\s+você\s+é\s+humano|hold\s+the\s+button|mantenha\s+o\s+botão|something\s+went\s+wrong|algo\s+deu\s+errado|terjadi\s+kesalahan|whoops|verification\s+failed|challenge\s+failed|unable\s+to\s+verify|sorry|later|choose\s+how\s+you\s+sign\s+in|choose\s+how\s+to\s+secure|add\s+password|create\s+a\s+passkey|adicionar\s+(?:uma\s+)?senha|tambahkan?\s+kata\s+sandi/i.test(
                  txt
                )
              ) {
                return 'Modal verifikasi: Please try again (fast-abort & ganti proxy)';
              }
              if (isChallengeFrame) {
                return 'CAPTCHA iframe: Please try again (fast-abort & ganti proxy)';
              }
              return null;
            };

            let matchedErr = matchesFatalModal(topWatcherErr.text, false);
            if (!matchedErr && pollTick % 2 === 0) {
              for (const fr of page.frames()) {
                if (fr === page.mainFrame()) continue;
                const frUrl = fr.url() || '';
                const isChallengeFr = /(?:arkoselabs|funcaptcha|perimeterx|px-cloud|px-cdn|roblox\.com\/fc)/i.test(
                  frUrl
                );
                const frTxt = await fr
                  .evaluate(() => (document.body?.innerText || document.body?.textContent || '').slice(0, 4000))
                  .catch(() => '');
                matchedErr = matchesFatalModal(frTxt, isChallengeFr);
                if (matchedErr) break;
              }
            }

            if (matchedErr) {
              tryAgainHits++;
              if (tryAgainHits >= 2) {
                fastErrorReason = matchedErr;
                break;
              }
            } else {
              tryAgainHits = 0;
            }
          } catch {
            // ignore transient frame error
          }
        }

        if (contextClosed) break;
        const openPages = context.pages();
        if (openPages.length === 0) {
          emptyPagesStreak++;
          if (emptyPagesStreak >= 3) break;
        } else {
          emptyPagesStreak = 0;
        }

        await new Promise((r) => setTimeout(r, 750));
      }
      } finally {
        page.off('framenavigated', onFrameNav);
      }

      params.onDeadline?.(null);

      // Penyelamatan cookie terakhir sebelum menutup browser (zero-loss jika cookie baru saja muncul saat timeout)
      if (!roblosecurityCookie && !fastErrorReason) {
        const rescued = await readContextRoblosecurity();
        if (rescued && this.claimFreshCapturedCookie(rescued)) {
          roblosecurityCookie = rescued;
        }
      }

      if (!roblosecurityCookie) {
        await releaseOrParkSession(timedOut);
        return this.updateStatus(candidate.id, {
          status: fastErrorReason ? 'ERROR' : timedOut ? 'TIMEOUT' : 'CANCELED',
          message: fastErrorReason
            ? `Worker #${workerId} [${launched.effectiveVariant}]: ${fastErrorReason}`
            : timedOut
              ? `Worker #${workerId}: Melewati batas waktu ${timeoutSec} detik — siap akun berikutnya.`
              : `Worker #${workerId}: Browser ditutup sebelum pendaftaran selesai.`,
        });
      }

      // Tutup browser SEGERA secara paralel dengan verifikasi username Roblox (persis seperti Camoufox)
      // agar /home tidak pernah termuat penuh dan RAM segera bebas!
      const [authInfo] = await Promise.all([
        this.fetchAuthenticatedRobloxUser(roblosecurityCookie, launched.bridge?.url),
        releaseOrParkSession(true),
      ]);
      detectedUserId = authInfo.id || this.generateFallbackRobloxUserId();
      detectedUsername = authInfo.name || effectiveFillUsername;

      const finalUsername = detectedUsername || candidate.candidate_username;
      const finalUserId = detectedUserId || this.generateFallbackRobloxUserId();
      const formattedLine = `${finalUsername}:${password}:${roblosecurityCookie}`;

      const confirmed = RegistrationService.confirmRegistration(candidate.id, {
        robloxUserId: finalUserId,
        robloxUsername: finalUsername,
        cookie: roblosecurityCookie,
        category: 'STANDARD',
        verificationStatus: 'VERIFIED',
        notes: `Registered via ${launched.effectiveVariant} Worker #${workerId}${proxy ? ` (Proxy: ${proxy.display})` : ''
          }`,
        tags: [
          launched.effectiveVariant.split(' ')[0].toLowerCase(),
          `worker-${workerId}`,
          proxy ? 'proxy' : 'direct',
        ],
        performedById,
      });

      this.appendExportFile(formattedLine);

      return this.updateStatus(candidate.id, {
        status: 'COMPLETED',
        message: `Worker #${workerId} [${launched.effectiveVariant}]: Berhasil terdaftar & disimpan (${finalUsername})`,
        robloxUserId: finalUserId,
        robloxUsername: finalUsername,
        accountId: confirmed.account.id,
        formattedOutput: formattedLine,
      });
    } catch (err) {
      await releaseOrParkSession(true);
      return this.updateStatus(candidate.id, {
        status: 'ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      params.onDeadline?.(null);
      this.activeContexts.delete(candidate.id);
      if (!this.batchState.running || this.stopRequested) {
        const appSess = this.persistentChromeAppWorkers.get(workerId);
        if (appSess) {
          this.persistentChromeAppWorkers.delete(workerId);
          await closePersistentChromeAppWorker(appSess).catch(() => { });
        }
        const b = this.persistentManualBridges.get(workerId);
        if (b) {
          b.close();
          this.persistentManualBridges.delete(workerId);
        }
      }
    }
  }

  /**
   * Integrasi resmi PUR Browser Local API (`http://127.0.0.1:50325`):
   * 1. Menyiapkan jembatan proxy lokal (`LocalProxyBridge`) jika proxy diaktifkan.
   * 2. Membuat profil terisolasi baru via `POST /api/v1/profiles/create` (1 akun = 1 profil).
   * 3. Menjalankan profil via `GET /api/v1/profiles/start/{id}` untuk memperoleh alamat CDP (`websocket_debugging_url` / `remote_debugging_port`).
   * 4. Menyambungkan Playwright via `chromium.connectOverCDP(...)`, mengisi form V1/V2, menunggu `.ROBLOSECURITY`,
   *    lalu menutup & menghapus profil sementara (`GET /api/v1/profiles/stop/{id}` + `delete/{id}?mode=hard`).
   */
  private static async executePurBrowserRegistration(params: {
    candidate: GeneratedAccountDataRecord;
    password: string;
    performedById: string | null;
    workerId: number;
    totalWorkers?: number;
    tileRect?: WindowRect | null;
    proxy: ParsedProxy | null;
    proxyDataSaver?: boolean;
    proxyBlockHeavyMedia?: boolean;
    proxyStaticBypassMode?: ProxyStaticBypassMode;
    proxyStaticBypassRules?: string;
    proxyDisableImages?: boolean;
    signupUrlMode?: RobloxSignupUrlMode;
    autoCloseOnTryAgain?: boolean;
    timeoutSeconds?: number;
    onDeadline?: (deadlineAt: number | null) => void;
    birthDay: string;
    birthMonth: string;
    birthYear: string;
    gender: 'MALE' | 'FEMALE' | 'RANDOM';
    purBrowserApiUrl?: string;
    purBrowserApiToken?: string;
    purBrowserProfileId?: string;
    purBrowserProfileName?: string;
  }): Promise<AssistedSessionStatus> {
    const { candidate, password, performedById, workerId, proxy } = params;
    const apiBaseUrl = normalizePurBrowserApiUrl(params.purBrowserApiUrl);
    const apiToken = (params.purBrowserApiToken || '').trim() || undefined;
    const fixedProfileQuery = (params.purBrowserProfileId || '').trim();
    const dataSaver = params.proxyDataSaver ?? true;
    const blockHeavyMedia = dataSaver ? (params.proxyBlockHeavyMedia ?? false) : false;
    const staticPolicy = normalizeStaticMediaPolicy({
      staticBypassMode: params.proxyStaticBypassMode,
      staticBypassRules: params.proxyStaticBypassRules,
      disableImages: params.proxyDisableImages,
    });
    const staticPolicyActive = isStaticMediaPolicyActive(staticPolicy);

    let localBridge: LocalProxyBridge | null = null;
    if (proxy) {
      localBridge = await this.getOrStartWorkerBridge(workerId, proxy, {
        dataSaver,
        blockHeavyMedia,
        staticBypassMode: staticPolicy.staticBypassMode,
        staticBypassRules: staticPolicy.staticBypassRules,
      });
    }

    const rawProxyForPur = localBridge
      ? `127.0.0.1:${localBridge.port}`
      : proxy
        ? proxy.username
          ? `${proxy.server.replace(/^https?:\/\//i, '')}:${proxy.username}:${proxy.password || ''}`
          : proxy.server.replace(/^https?:\/\//i, '')
        : '';

    let activeProfileId: string | null = null;
    let activeProfileLabel = '';
    let isTemporaryProfile = false;
    let cdpBrowser: Awaited<ReturnType<typeof chromium.connectOverCDP>> | null = null;

    try {
      if (fixedProfileQuery) {
        const resolved = await resolvePurBrowserProfileByQuery({
          apiBaseUrl,
          apiToken,
          query: fixedProfileQuery,
        });
        if (!resolved.match) {
          throw new Error(`Profil PUR Browser "${fixedProfileQuery}" tidak ditemukan.`);
        }
        activeProfileId = resolved.match.id;
        activeProfileLabel = params.purBrowserProfileName || resolved.match.name || activeProfileId;
        isTemporaryProfile = false;

        this.updateStatus(candidate.id, {
          candidateId: candidate.id,
          candidateUsername: candidate.candidate_username,
          workerId,
          browserVariant: 'PUR_BROWSER',
          profileDir: `PUR:${activeProfileLabel}`,
          proxyUsed: proxy ? proxy.display : null,
          status: 'LAUNCHING',
          message: `Worker #${workerId}: Membuka profil PUR tetap "${activeProfileLabel}" (tidak akan dihapus)...`,
        });

        // Hanya perbarui raw_proxy profil jika proxy diaktifkan di RAGE;
        // jika proxy RAGE OFF, biarkan pengaturan proxy bawaan profil PUR tetap utuh!
        if (proxy && rawProxyForPur) {
          await updatePurBrowserProfile({
            apiBaseUrl,
            apiToken,
            profileId: activeProfileId,
            rawProxy: rawProxyForPur,
          }).catch(() => {});
        }
      } else {
        const tplLoaded = await loadPurBrowserTemplateSettings({
          apiBaseUrl,
          apiToken,
          templateQuery: 'Profile 1',
        });
        this.updateStatus(candidate.id, {
          candidateId: candidate.id,
          candidateUsername: candidate.candidate_username,
          workerId,
          browserVariant: 'PUR_BROWSER',
          proxyUsed: proxy ? proxy.display : null,
          status: 'LAUNCHING',
          message: `Worker #${workerId}: Membuat & menjalankan profil PUR Browser (${tplLoaded.sourceProfileName ? `template: ${tplLoaded.sourceProfileName}` : 'setting default Profile 1'})...`,
        });

        const created = await createPurBrowserProfile({
          apiBaseUrl,
          apiToken,
          name: `RAGE-W${workerId}-${candidate.candidate_username}`.slice(0, 60),
          rawProxy: rawProxyForPur,
          note: `RAGE Worker #${workerId}`,
          tags: ['rage'],
          templateSettings: tplLoaded.settings,
        });
        activeProfileId = created.id;
        activeProfileLabel = created.name || created.id;
        isTemporaryProfile = true;
      }

      const started = await startPurBrowserProfile({
        apiBaseUrl,
        apiToken,
        profileId: activeProfileId,
      });

      if (this.stopRequested) {
        return this.updateStatus(candidate.id, {
          status: 'CANCELED',
          message: `Worker #${workerId}: Dihentikan sebelum menyambung ke PUR Browser.`,
        });
      }

      cdpBrowser = await chromium.connectOverCDP(started.cdpEndpoint, { timeout: 25_000 });
      await applyPurBrowserWindowTileRect(cdpBrowser, params.tileRect);

      const context = cdpBrowser.contexts()[0] || (await cdpBrowser.newContext());
      const page = context.pages()[0] || (await context.newPage());

      // Jika memakai profil tetap, bersihkan HANYA .ROBLOSECURITY lokal agar mulai dari halaman baru
      // tanpa menghapus cookie lain, cache, history, atau ekstensi profil milik pengguna!
      if (!isTemporaryProfile) {
        await context.clearCookies({ name: '.ROBLOSECURITY' }).catch(() => {});
      }

      if (dataSaver || staticPolicyActive) {
        if (dataSaver) {
          await context.addInitScript(buildStripDecorativeBgInitScript()).catch(() => {});
        }
        await context
          .route('**/*', async (route) => {
            try {
              const req = route.request();
              const reqUrl = req.url();
              const resType = req.resourceType();
              if (
                resType === 'document' &&
                /^https?:\/\/(?:www|web)\.roblox\.com\/(?:[a-z]{2}(?:-[a-z0-9]{2,6})?\/)?home(?:[/?#]|$)/i.test(
                  reqUrl
                )
              ) {
                const cks = await context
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
              if (dataSaver && isDecorativeRobloxMediaUrl(reqUrl, resType)) {
                return route.fulfill({
                  status: 200,
                  contentType: 'image/gif',
                  body: TRANSPARENT_1X1_GIF_BUFFER,
                });
              }
              const host = new URL(reqUrl).hostname.toLowerCase();
              if (dataSaver && isBlockedByDataSaver(host, { dataSaver: true, blockHeavyMedia })) {
                return route.abort();
              }
              const isImmutableStaticHost =
                host === 'js.rbxcdn.com' ||
                host === 'css.rbxcdn.com' ||
                host === 'cdn.foundation.roblox.com';
              // Cache lokal bersama khusus bundle aset statis publik ber-hash (js/css/font)
              // agar profil PUR baru tidak mengunduh ulang ~5 MB JS/CSS lewat proxy di setiap akun!
              if (
                req.method() === 'GET' &&
                isImmutableStaticHost &&
                (dataSaver || staticPolicy.staticBypassMode === 'AUTO')
              ) {
                const cached = this.immutableStaticAssetCache.get(reqUrl);
                if (cached) {
                  return route.fulfill({
                    status: 200,
                    contentType: cached.contentType,
                    headers: {
                      'access-control-allow-origin': cached.acao,
                      'cache-control': 'public, max-age=31536000, immutable',
                    },
                    body: cached.body,
                  });
                }
                try {
                  let status = 200;
                  let respHeaders: Record<string, string> = {};
                  let body: Buffer;
                  const directAsset =
                    staticPolicy.staticBypassMode === 'AUTO'
                      ? await fetchDirectStaticAsset(reqUrl, req.headers())
                      : null;
                  if (directAsset) {
                    status = directAsset.status;
                    respHeaders = directAsset.headers;
                    body = directAsset.body;
                  } else {
                    const resp = await route.fetch();
                    status = resp.status();
                    respHeaders = resp.headers();
                    body = await resp.body();
                  }
                  const contentType =
                    respHeaders['content-type'] ||
                    (host === 'css.rbxcdn.com'
                      ? 'text/css; charset=utf-8'
                      : host === 'cdn.foundation.roblox.com'
                        ? 'font/woff2'
                        : 'application/javascript; charset=utf-8');
                  const acao = respHeaders['access-control-allow-origin'] || '*';
                  if (
                    status === 200 &&
                    body.length > 0 &&
                    body.length <= 5 * 1024 * 1024 &&
                    this.immutableStaticAssetCache.size < this.MAX_IMMUTABLE_STATIC_CACHE_ENTRIES &&
                    this.immutableStaticAssetCacheBytes + body.length <=
                      this.MAX_IMMUTABLE_STATIC_CACHE_BYTES
                  ) {
                    this.immutableStaticAssetCache.set(reqUrl, { contentType, acao, body });
                    this.immutableStaticAssetCacheBytes += body.length;
                  }
                  return route.fulfill({
                    status,
                    contentType,
                    headers: {
                      'access-control-allow-origin': acao,
                      'cache-control': 'public, max-age=31536000, immutable',
                    },
                    body,
                  });
                } catch {
                  return route.continue();
                }
              }
              if (staticPolicyActive && (await handlePlaywrightStaticMediaRoute(route, staticPolicy))) {
                return;
              }
            } catch {
              // ignore non-standard URL
            }
            return route.continue();
          })
          .catch(() => {});
      }

      await page
        .goto(resolveRobloxSignupUrl(params.signupUrlMode), {
          waitUntil: 'domcontentloaded',
          timeout: 45_000,
        })
        .catch(() => {});

      const landedUrl = page.url();
      if (/^(?:chrome-error:\/\/|about:neterror)/i.test(landedUrl)) {
        return this.updateStatus(candidate.id, {
          status: 'ERROR',
          message: `Worker #${workerId} [PUR_BROWSER]: Halaman gagal dimuat (proxy putus) — rotasi proxy.`,
        });
      }
      try {
        const landedHost = new URL(landedUrl).hostname;
        if (/(?:^|\.)roblox\.cn$/i.test(landedHost)) {
          return this.updateStatus(candidate.id, {
            status: 'ERROR',
            message: `Worker #${workerId} [PUR_BROWSER]: IP China terdeteksi (redirect ke ${landedHost}) — rotasi proxy.`,
          });
        }
      } catch {
        // ignore invalid URL
      }

      const fillPayload = this.normalizeSignupPayload({
        birthMonth: params.birthMonth,
        birthDay: params.birthDay,
        birthYear: params.birthYear,
        username: candidate.candidate_username,
        gender: params.gender,
        password,
      });
      const autofillRes = await runRobloxAutofillInPlaywright(page, fillPayload).catch(() => null);
      const effectiveFillUsername = autofillRes?.finalUsername || candidate.candidate_username;

      this.updateStatus(candidate.id, {
        browserVariant: 'PUR_BROWSER',
        profileDir: `PUR:${activeProfileLabel || activeProfileId}`,
        status: 'FORM_FILLED_WAITING_HUMAN',
        message: autofillRes?.ok
          ? `Worker #${workerId} [PUR_BROWSER]: Formulir (${effectiveFillUsername}) terisi otomatis. Menunggu pendaftaran selesai...`
          : `Worker #${workerId} [PUR_BROWSER]: Profil PUR siap (${effectiveFillUsername}). Menunggu pendaftaran selesai...`,
      });

      const timeoutSec = params.timeoutSeconds !== undefined ? Math.max(0, params.timeoutSeconds) : 120;
      const timeoutMs = timeoutSec > 0 ? timeoutSec * 1000 : 60 * 60 * 1000;
      const deadline = Date.now() + timeoutMs;
      params.onDeadline?.(timeoutSec > 0 ? deadline : null);

      const autoCloseOnTryAgain = params.autoCloseOnTryAgain ?? true;
      let roblosecurityCookie: string | null = null;
      let timedOut = false;
      let fastErrorReason: string | null = null;
      let tryAgainHits = 0;
      let purPollTick = 0;
      let contextClosed = false;
      context.once('close', () => {
        contextClosed = true;
      });

      while (!this.stopRequested && !contextClosed) {
        if (Date.now() >= deadline) {
          timedOut = true;
          break;
        }
        purPollTick++;
        try {
          const cookies = await context.cookies([
            'https://www.roblox.com',
            'https://roblox.com',
            'https://auth.roblox.com',
          ]);
          const found = cookies.find((c) => c.name === '.ROBLOSECURITY' && c.value.length > 20);
          if (found && this.claimFreshCapturedCookie(found.value)) {
            roblosecurityCookie = found.value;
            break;
          }
        } catch {
          if (contextClosed) break;
        }
        if (autoCloseOnTryAgain && purPollTick >= 2 && !page.isClosed()) {
          try {
            const panelTxt = await page
              .evaluate(() => {
                const els = document.querySelectorAll(
                  '[role="dialog"], [aria-modal="true"], [role="alert"], [data-testid="signup-v2-add-auth-method-panel"], form[data-testid="add-auth-method-page"], [data-testid="password-auth-method"], #signup-error-message, .text-error'
                );
                let out = '';
                for (let i = 0; i < els.length && i < 20; i++) {
                  const t = (els[i].textContent || '').trim();
                  if (t) out += ' ' + t;
                }
                return out.slice(0, 4500);
              })
              .catch(() => '');
            const hasTryAgain =
              /please\s+try\s+again|try\s+again\s+later|tente\s+novamente|inténtalo\s+de\s+nuevo|coba\s+lagi|ลองอีกครั้ง/i.test(
                panelTxt
              );
            const hasCtx =
              /reference\s*id|verify\s+you['’]?re\s+human|hold\s+the\s+button|something\s+went\s+wrong|unable\s+to\s+verify|verification\s+failed|choose\s+how\s+you\s+sign\s+in|choose\s+how\s+to\s+secure|add\s+password|create\s+a\s+passkey|sorry|later/i.test(
                panelTxt
              );
            const isFatalPur =
              (hasTryAgain && hasCtx) ||
              /an\s+unknown\s+error\s+occurred|too\s+many\s+attempts/i.test(panelTxt);
            if (isFatalPur) {
              tryAgainHits++;
              if (tryAgainHits >= 2) {
                fastErrorReason = 'Step 2 / Modal error: Please Try Again (fast-abort & ganti proxy)';
                break;
              }
            } else {
              tryAgainHits = 0;
            }
          } catch {
            // ignore transient frame error
          }
        }
        await new Promise((r) => setTimeout(r, 700));
      }

      params.onDeadline?.(null);

      if (!roblosecurityCookie) {
        return this.updateStatus(candidate.id, {
          status: fastErrorReason ? 'ERROR' : timedOut ? 'TIMEOUT' : 'CANCELED',
          message: fastErrorReason
            ? `Worker #${workerId} [PUR_BROWSER]: ${fastErrorReason}`
            : timedOut
              ? `Worker #${workerId} [PUR_BROWSER]: Batas waktu ${timeoutSec} dtk habis (${candidate.candidate_username}).`
              : `Worker #${workerId} [PUR_BROWSER]: Profil ditutup / dihentikan sebelum selesai (${candidate.candidate_username}).`,
        });
      }

      const authInfo = await this.fetchAuthenticatedRobloxUser(
        roblosecurityCookie,
        localBridge?.url
      );
      const finalUserId = authInfo.id || this.generateFallbackRobloxUserId();
      const finalUsername = authInfo.name || effectiveFillUsername;
      const formattedLine = `${finalUsername}:${password}:${roblosecurityCookie}`;

      const confirmed = RegistrationService.confirmRegistration(candidate.id, {
        robloxUserId: finalUserId,
        robloxUsername: finalUsername,
        cookie: roblosecurityCookie,
        category: 'STANDARD',
        verificationStatus: 'VERIFIED',
        notes: `Registered via PUR Browser Local API Worker #${workerId}${proxy ? ` (Proxy: ${proxy.display})` : ''}`,
        tags: ['pur-browser', `worker-${workerId}`],
        performedById,
      });

      this.appendExportFile(formattedLine);

      if (!isTemporaryProfile) {
        await context.clearCookies({ name: '.ROBLOSECURITY' }).catch(() => {});
      }

      return this.updateStatus(candidate.id, {
        status: 'COMPLETED',
        message: isTemporaryProfile
          ? `Worker #${workerId} [PUR_BROWSER]: Registrasi berhasil (${finalUsername})! Profil PUR sementara ditutup & dihapus...`
          : `Worker #${workerId} [PUR_BROWSER]: Registrasi berhasil (${finalUsername})! Profil tetap "${activeProfileLabel}" ditutup & DIPERTAHANKAN (hanya .ROBLOSECURITY dibersihkan lokal).`,
        robloxUserId: finalUserId,
        robloxUsername: finalUsername,
        accountId: confirmed.account.id,
        formattedOutput: formattedLine,
      });
    } catch (err) {
      return this.updateStatus(candidate.id, {
        status: 'ERROR',
        message: `Worker #${workerId} [PUR_BROWSER]: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      params.onDeadline?.(null);
      if (cdpBrowser) {
        await cdpBrowser.close().catch(() => {});
      }
      if (activeProfileId) {
        await stopPurBrowserProfile({ apiBaseUrl, apiToken, profileId: activeProfileId }).catch(
          () => {}
        );
        if (isTemporaryProfile) {
          await deletePurBrowserProfile({
            apiBaseUrl,
            apiToken,
            profileId: activeProfileId,
            mode: 'hard',
          }).catch(() => {});
        }
      }
      if (!this.batchState.running || this.stopRequested) {
        const b = this.persistentManualBridges.get(workerId);
        if (b) {
          b.close();
          this.persistentManualBridges.delete(workerId);
        }
      }
    }
  }

  /**
   * Mode MANUAL PERSISTENT LOOP untuk Google Chrome Utama (`CHROME_MANUAL`):
   * - Membuka Google Chrome asli pengguna secara biasa (NON-CDP / NON-Playwright / NON-WebDriver),
   *   mewarisi ekstensi profil Chrome utama (`syncChromeExtensionsToWorkerProfile`), dan memakai
   *   ekstensi autofill adaptasi `roblox-autofill` v1.8.0 (`signup-home.js`, `fillRoblox` + `ensureBirthday`,
   *   `result-tracker.js` + `clearLocalSession` tanpa logout server).
   * - BERBEDA dengan Firefox Utama / Camoufox: **browser TIDAK ditutup saat pindah ke akun berikutnya!**
   *   Saat 1 akun selesai (atau gagal/timeout), ekstensi menghapus cookie sesi lokal tanpa logout server,
   *   `LocalProxyBridge` memutar proxy sticky ke IP baru pada port lokal yang sama, lalu tab Chrome
   *   langsung kembali ke halaman Sign Up untuk akun selanjutnya.
   */
  private static async executeChromeMainManualRegistration(params: {
    candidate: GeneratedAccountDataRecord;
    password: string;
    performedById: string | null;
    workerId: number;
    totalWorkers?: number;
    tileRect?: WindowRect | null;
    proxy: ParsedProxy | null;
    proxyDataSaver?: boolean;
    proxyBlockHeavyMedia?: boolean;
    proxyStaticBypassMode?: ProxyStaticBypassMode;
    proxyStaticBypassRules?: string;
    proxyDisableImages?: boolean;
    signupUrlMode?: RobloxSignupUrlMode;
    autoCloseOnTryAgain?: boolean;
    timeoutSeconds?: number;
    onDeadline?: (deadlineAt: number | null) => void;
    birthDay: string;
    birthMonth: string;
    birthYear: string;
    gender: 'MALE' | 'FEMALE' | 'RANDOM';
    chromeManualAutofillMode?: ChromeManualAutofillMode;
    chromeManualNoDebugPort?: boolean;
    browserEngine?: ChromiumManualEngine;
  }): Promise<AssistedSessionStatus> {
    const { candidate, password, performedById, workerId, proxy } = params;
    const browserEngine: ChromiumManualEngine = params.browserEngine === 'EDGE' ? 'EDGE' : 'CHROME';
    const browserDisplayName =
      browserEngine === 'EDGE' ? 'Microsoft Edge Utama' : 'Google Chrome Utama';
    const autofillMode: ChromeManualAutofillMode =
      params.chromeManualAutofillMode === 'MAIN_CHROME_RAW'
        ? 'MAIN_CHROME_RAW'
        : params.chromeManualAutofillMode === 'RAGE_ADAPTED_CLOSE'
          ? 'RAGE_ADAPTED_CLOSE'
          : 'RAGE_ADAPTED';
    const closeAfterAccount = autofillMode === 'RAGE_ADAPTED_CLOSE';
    const autoCloseOnTryAgain = params.autoCloseOnTryAgain ?? true;
    const noDebugPort = Boolean(params.chromeManualNoDebugPort);
    const dataSaver = params.proxyDataSaver ?? true;
    const blockHeavyMedia = dataSaver ? (params.proxyBlockHeavyMedia ?? false) : false;
    const signupUrlMode = normalizeRobloxSignupUrlMode(params.signupUrlMode);
    const signupUrl = resolveRobloxSignupUrl(signupUrlMode);
    const staticPolicy = normalizeStaticMediaPolicy({
      staticBypassMode: params.proxyStaticBypassMode,
      staticBypassRules: params.proxyStaticBypassRules,
      disableImages: params.proxyDisableImages,
    });
    const apiBase = `http://127.0.0.1:${env.PORT || 4000}`;
    const chromeProfileDir = path.join(
      this.getProfilesRootDir(),
      browserEngine === 'EDGE'
        ? `edge_main_sync_worker_${workerId}`
        : `chrome_main_sync_worker_${workerId}`
    );

    // 1) Siapkan / putar proxy sticky di LocalProxyBridge (port 127.0.0.1 tetap sama agar Chrome tidak perlu ditutup!)
    let localBridge: LocalProxyBridge | null = null;
    if (proxy) {
      localBridge = await this.getOrStartWorkerBridge(workerId, proxy, {
        dataSaver,
        blockHeavyMedia,
        staticBypassMode: staticPolicy.staticBypassMode,
        staticBypassRules: staticPolicy.staticBypassRules,
      });
      if (localBridge && !this.stopRequested) {
        this.updateStatus(candidate.id, {
          candidateId: candidate.id,
          candidateUsername: candidate.candidate_username,
          workerId,
          browserVariant: browserEngine === 'EDGE' ? 'EDGE_MANUAL' : 'CHROME_MANUAL',
          proxyUsed: proxy.display,
          status: 'LAUNCHING',
          message: `Worker #${workerId}: Pre-check IP proxy (anti-roblox.cn)...`,
        });
        const precheck = await localBridge.precheckRobloxAccess({
          maxRotations: 2,
          timeoutMs: 4000,
          targetPath: signupUrlMode === 'CREATE_ACCOUNT' ? '/CreateAccount' : '/',
        });
        if (this.stopRequested) {
          return this.updateStatus(candidate.id, {
            status: 'CANCELED',
            message: `Worker #${workerId}: Dihentikan saat pre-check proxy.`,
          });
        }
        // Hanya batalkan sebelum buka Chrome jika benar-benar terdeteksi IP China (roblox.cn).
        // Jika pre-check hanya timeout / lambat pada proxy residential, TETAP buka Chrome agar jendela muncul
        // dan LocalProxyBridge + auto-content.js menangani rotasi / deteksi roblox.cn langsung di browser!
        if (!precheck.ok && /ip\s*china|roblox\.cn/i.test(precheck.reason || '')) {
          return this.updateStatus(candidate.id, {
            status: 'ERROR',
            message: `Worker #${workerId}: Pre-check gagal (${precheck.reason}) setelah ${precheck.rotated + 1} IP — rotasi proxy!`,
          });
        }
      }
    }

    const effectiveProxyUrl = localBridge ? localBridge.url : proxy ? proxy.server : null;

    // 2) Cek apakah jendela Google Chrome Utama milik worker ini masih hidup -> REUSE (kecuali Mode C yang selalu tutup browser per akun)
    let existing = this.persistentChromeManualHandles.get(workerId) ?? null;
    const canReuseOpenChrome = Boolean(
      !closeAfterAccount &&
        existing &&
        !existing.handle.exited &&
        isProcessAlive(existing.handle.pid) &&
        existing.proxyUrl === effectiveProxyUrl &&
        existing.autofillMode === autofillMode &&
        existing.noDebugPort === noDebugPort &&
        existing.browserEngine === browserEngine &&
        existing.dataSaver === dataSaver &&
        existing.staticBypassMode === staticPolicy.staticBypassMode &&
        existing.staticBypassRules === staticPolicy.staticBypassRules &&
        existing.disableImages === staticPolicy.disableImages &&
        existing.signupUrlMode === signupUrlMode
    );

    if (existing && !canReuseOpenChrome) {
      this.persistentChromeManualHandles.delete(workerId);
      await closeChromeMainProcess(existing.handle, existing.profileDir).catch(() => {});
      existing = null;
    }

    const normalizedPayload = this.normalizeSignupPayload({
      birthMonth: params.birthMonth,
      birthDay: params.birthDay,
      birthYear: params.birthYear,
      username: candidate.candidate_username,
      gender: params.gender,
      password,
    });

    const sessionStartMs = Date.now();
    this.workerMutatedUsernames.delete(workerId);
    this.manualHomeRedirectSignals.set(workerId, 0);
    this.manualCapturedCookies.delete(workerId);
    this.manualErrorSignals.delete(workerId);

    // Pasang target aktif terbaru -> jika Chrome sudah terbuka, ekstensi langsung mendeteksi kandidat baru ini!
    this.activeAutofillTargets.set(workerId, {
      ...normalizedPayload,
      workerId,
      candidateId: candidate.id,
      proxyDataSaver: dataSaver,
      proxyStaticBypassMode: staticPolicy.staticBypassMode,
      proxyStaticBypassRules: staticPolicy.staticBypassRules,
      proxyDisableImages: staticPolicy.disableImages,
      signupUrlMode,
    });

    let activeHandle: OpenedChromeManualHandle;
    if (canReuseOpenChrome && existing) {
      activeHandle = existing.handle;
      this.updateStatus(candidate.id, {
        candidateId: candidate.id,
        candidateUsername: candidate.candidate_username,
        workerId,
        browserVariant: `${activeHandle.executableLabel} (Persistent Loop)`,
        profileDir: chromeProfileDir,
        proxyUsed: proxy ? proxy.display : null,
        status: 'FORM_FILLED_WAITING_HUMAN',
        message: `Worker #${workerId}: Melanjutkan di jendela ${browserDisplayName} yang sama (tanpa tutup browser) untuk ${candidate.candidate_username}...`,
      });
    } else {
      const prepared = await this.withBrowserLaunchGate(async () => {
        const chromeExtInfo = this.detectChromeExtensions();
        const cloneSrc = this.resolveChromeMainCloneSource(chromeExtInfo, browserEngine);
        // Bersihkan history & jejak browsing sisa akun sebelumnya di worker, lalu clone ulang segar
        // dari Profil Template Murni v10 (jika sudah di-setup) atau Browser Utama sambil
        // mempertahankan Default/Cache (128 MB) agar kuota proxy tetap hemat!
        if (cloneSrc.sourceUserDataDir && cloneSrc.sourceProfileDir) {
          cloneChromeMainProfileToWorker({
            sourceUserDataDir: cloneSrc.sourceUserDataDir,
            sourceProfileDir: cloneSrc.sourceProfileDir,
            workerProfileDir: chromeProfileDir,
            resetWorkerHistory: true,
          });
        }

        const activeExtList =
          browserEngine === 'EDGE'
            ? chromeExtInfo.edgeExtensions || chromeExtInfo.extensions
            : chromeExtInfo.extensions;
        const unpackedAndCustomExts = activeExtList.filter(
          (e) => e.source === 'CHROME_UNPACKED' || e.source === 'CUSTOM_DIR'
        );
        const isRawRobloxAutofill = (name: string): boolean => {
          const n = name.trim().toLowerCase();
          return n === 'roblox form autofill' || n.startsWith('roblox form autofill — rage');
        };

        let loadExtensionPaths: string[];
        if (autofillMode === 'MAIN_CHROME_RAW') {
          // Mode B: Muat SEMUA ekstensi unpacked Chrome Utama + drop-in apa adanya TANPA ekstensi adaptasi RAGE
          loadExtensionPaths = Array.from(new Set(unpackedAndCustomExts.map((e) => e.path)));
        } else {
          // Mode A: Muat ekstensi adaptasi RAGE (V1 + V2 + Vault/Proxy sync) + semua ekstensi Chrome Utama lainnya
          const workerExtDir = ensureChromeMainAutofillExtension(apiBase, workerId, {
            stripDecorativeMedia: dataSaver,
            staticBypassMode: staticPolicy.staticBypassMode,
            staticBypassRules: staticPolicy.staticBypassRules,
            disableImages: staticPolicy.disableImages,
            signupUrlMode,
          });
          ensureChromeMainAutofillExtension(apiBase, undefined, {
            stripDecorativeMedia: dataSaver,
            staticBypassMode: staticPolicy.staticBypassMode,
            staticBypassRules: staticPolicy.staticBypassRules,
            disableImages: staticPolicy.disableImages,
            signupUrlMode,
          });
          loadExtensionPaths = Array.from(
            new Set([
              workerExtDir,
              ...unpackedAndCustomExts
                .filter((e) => !isRawRobloxAutofill(e.name))
                .map((e) => e.path),
            ])
          );
        }

        const bootToken = noDebugPort ? null : registerChromeMainBootToken();
        const dsQuery =
          `&dataSaver=${dataSaver ? '1' : '0'}` +
          `&sbm=${encodeURIComponent(staticPolicy.staticBypassMode)}` +
          `&sbr=${encodeURIComponent(staticPolicy.staticBypassRules)}` +
          `&noimg=${staticPolicy.disableImages ? '1' : '0'}` +
          `&signupMode=${encodeURIComponent(signupUrlMode)}`;
        const bootUrl =
          noDebugPort && autofillMode === 'MAIN_CHROME_RAW'
            ? signupUrl
            : noDebugPort
              ? `${apiBase}/api/v1/registration/chrome-main-boot?workerId=${workerId}${dsQuery}`
              : `${apiBase}/api/v1/registration/chrome-main-boot?workerId=${workerId}&bootToken=${bootToken}${dsQuery}`;
        // Selama fase startup Chrome & persiapan ekstensi, bypass proxy untuk traffic non-Roblox HANYA jika Mode Hemat Kuota aktif.
        // Saat Mode Hemat Kuota OFF, 0 request di-bypass & 0 request diblokir!
        if (!noDebugPort && dataSaver) {
          localBridge?.setDirectBypassNonRoblox(true);
        } else {
          localBridge?.setDirectBypassNonRoblox(false);
        }
        let handle: OpenedChromeManualHandle;
        try {
          handle = await openChromeMainNormally({
            profileDir: chromeProfileDir,
            url: bootUrl,
            workerId,
            browserEngine,
            proxyServer: effectiveProxyUrl,
            dataSaver,
            tileRect: params.tileRect ?? null,
            loadExtensionPaths: noDebugPort ? [] : loadExtensionPaths,
            bootToken,
            noDebugPort,
            onBeforeNavigateToRoblox: () => {
              localBridge?.setDirectBypassNonRoblox(false);
            },
          });
        } finally {
          localBridge?.setDirectBypassNonRoblox(false);
        }
        this.persistentChromeManualHandles.set(workerId, {
          handle,
          profileDir: chromeProfileDir,
          proxyUrl: effectiveProxyUrl,
          autofillMode,
          noDebugPort,
          browserEngine,
          dataSaver,
          staticBypassMode: staticPolicy.staticBypassMode,
          staticBypassRules: staticPolicy.staticBypassRules,
          disableImages: staticPolicy.disableImages,
          signupUrlMode,
        });
        if ((params.totalWorkers ?? 1) >= 6) {
          await new Promise((r) => setTimeout(r, 150));
        }
        return handle;
      });
      activeHandle = prepared;
      const modeBadge =
        autofillMode === 'MAIN_CHROME_RAW'
          ? 'Mode B · Ekstensi Asli Chrome'
          : autofillMode === 'RAGE_ADAPTED_CLOSE'
            ? 'Mode C · Tutup per Akun'
            : 'Mode A · RAGE V1/V2 Persistent';
      const extLoadedNote =
        activeHandle.loadedExtensionIds.length > 0
          ? ` • ${activeHandle.loadedExtensionIds.length} ekstensi unpacked aktif`
          : '';
      this.updateStatus(candidate.id, {
        candidateId: candidate.id,
        candidateUsername: candidate.candidate_username,
        workerId,
        browserVariant: `${activeHandle.executableLabel} (Clone • ${modeBadge})`,
        profileDir: chromeProfileDir,
        proxyUsed: proxy ? proxy.display : null,
        status: 'FORM_FILLED_WAITING_HUMAN',
        message: closeAfterAccount
          ? `Worker #${workerId}: Clone ${browserDisplayName} segar dibuka (${candidate.candidate_username}${extLoadedNote}) — Mode C (History/storage worker dibersihkan & browser ditutup tiap 1 akun).`
          : `Worker #${workerId}: Clone ${browserDisplayName} segar dibuka (${candidate.candidate_username}${extLoadedNote}) — tetap terbuka antar-akun!`,
      });
    }

    const totalWorkers = Math.max(1, params.totalWorkers ?? 1);
    const timeoutSec = params.timeoutSeconds !== undefined ? Math.max(0, params.timeoutSeconds) : 120;
    const timeoutMs = timeoutSec > 0 ? timeoutSec * 1000 : 60 * 60 * 1000;
    const deadline = Date.now() + timeoutMs;
    params.onDeadline?.(timeoutSec > 0 ? deadline : null);

    try {
      let captured: {
        cookie: string;
        robloxUserId?: string | null;
        robloxUsername?: string | null;
        password?: string | null;
      } | null = null;
      let timedOut = false;
      let fastErrorReason: string | null = null;
      const pollIntervalMs = totalWorkers <= 15 ? 500 : totalWorkers <= 30 ? 750 : 1000;

      while (!this.stopRequested) {
        if (Date.now() >= deadline) {
          timedOut = true;
          break;
        }
        const remainingMs = Math.max(10, deadline - Date.now());
        await this.waitForHomeRedirectSignal(
          workerId,
          Math.min(pollIntervalMs, remainingMs),
          sessionStartMs
        );
        const nowMs = Date.now();

        const rec = this.consumeManualCapturedCookieRecord(
          workerId,
          sessionStartMs,
          totalWorkers <= 1
        );
        if (rec && this.claimFreshCapturedCookie(rec.cookie)) {
          captured = rec;
          break;
        }

        const fastErr = this.consumeManualSignupError(workerId, sessionStartMs, totalWorkers <= 1);
        if (fastErr && (autoCloseOnTryAgain || /roblox\.cn|ip china/i.test(fastErr))) {
          fastErrorReason = fastErr;
          break;
        }

        // Deteksi bila user menutup jendela Chrome Utama secara manual
        if (
          (activeHandle.exited || !isProcessAlive(activeHandle.pid)) &&
          nowMs - sessionStartMs > 6000
        ) {
          this.persistentChromeManualHandles.delete(workerId);
          break;
        }
      }

      params.onDeadline?.(null);

      if (!captured && !fastErrorReason) {
        const rescued = this.consumeManualCapturedCookieRecord(
          workerId,
          sessionStartMs,
          totalWorkers <= 1
        );
        if (rescued && this.claimFreshCapturedCookie(rescued.cookie)) {
          captured = rescued;
        }
      }

      if (!captured) {
        return this.updateStatus(candidate.id, {
          status: fastErrorReason ? 'ERROR' : timedOut ? 'TIMEOUT' : 'CANCELED',
          message: fastErrorReason
            ? `Worker #${workerId}: ${fastErrorReason} — ${closeAfterAccount ? 'tutup Chrome & ganti IP untuk akun berikutnya!' : 'ganti proxy & kandidat baru tanpa menutup Chrome!'}`
            : timedOut
              ? `Worker #${workerId}: Batas waktu ${timeoutSec} dtk habis (${candidate.candidate_username}) — ${closeAfterAccount ? 'tutup & buka ulang Chrome untuk kandidat berikutnya.' : 'ganti kandidat & muat ulang tab tanpa menutup Chrome.'}`
              : `Worker #${workerId}: Google Chrome Utama ditutup / dihentikan sebelum selesai (${candidate.candidate_username}).`,
        });
      }

      const mutatedUsername = this.consumeMutatedWorkerUsername(workerId, candidate.id);
      let finalUserId = captured.robloxUserId || null;
      let finalUsername = captured.robloxUsername || mutatedUsername || candidate.candidate_username;
      if (!finalUserId) {
        const authInfo = await this.fetchAuthenticatedRobloxUser(captured.cookie, localBridge?.url);
        finalUserId = authInfo.id || this.generateFallbackRobloxUserId();
        if (authInfo.name) finalUsername = authInfo.name;
      }

      const finalPassword = captured.password || password;
      const formattedLine = `${finalUsername}:${finalPassword}:${captured.cookie}`;

      const confirmed = RegistrationService.confirmRegistration(candidate.id, {
        robloxUserId: finalUserId,
        robloxUsername: finalUsername,
        cookie: captured.cookie,
        category: 'STANDARD',
        verificationStatus: 'VERIFIED',
        notes: `Registered via ${activeHandle.executableLabel} (Persistent Loop) Worker #${workerId}${proxy ? ` (Proxy: ${proxy.display})` : ''}`,
        tags: ['chrome-manual', 'persistent-loop', `worker-${workerId}`],
        performedById,
      });

      this.appendExportFile(formattedLine);

      return this.updateStatus(candidate.id, {
        status: 'COMPLETED',
        message: closeAfterAccount
          ? `Worker #${workerId}: Registrasi berhasil (${finalUsername})! Browser ditutup & history worker dibersihkan untuk akun berikutnya...`
          : `Worker #${workerId}: Registrasi berhasil (${finalUsername})! .ROBLOSECURITY dibersihkan lokal (tanpa tutup Chrome), lanjut akun berikutnya...`,
        robloxUserId: finalUserId,
        robloxUsername: finalUsername,
        accountId: confirmed.account.id,
        formattedOutput: formattedLine,
      });
    } catch (err) {
      return this.updateStatus(candidate.id, {
        status: 'ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      params.onDeadline?.(null);
      if (closeAfterAccount || !this.batchState.running || this.stopRequested) {
        if (this.activeAutofillTargets.get(workerId)?.candidateId === candidate.id) {
          this.activeAutofillTargets.delete(workerId);
        }
        const entry = this.persistentChromeManualHandles.get(workerId);
        if (entry) {
          this.persistentChromeManualHandles.delete(workerId);
          await closeChromeMainProcess(entry.handle, entry.profileDir).catch(() => {});
        }
      }
      if (!this.batchState.running || this.stopRequested) {
        const b = this.persistentManualBridges.get(workerId);
        if (b) {
          b.close();
          this.persistentManualBridges.delete(workerId);
        }
      }
    }
  }

  /**
   * Mode MANUAL NON-CDP untuk Fingerprint Chromium (`adryfish/fingerprint-chromium`):
   * Arsitektur 100% sama persis dengan Camoufox — dibuka biasa lewat CLI TANPA Playwright,
   * TANPA `--remote-debugging-port`, TANPA `--app=`, TANPA `--disable-quic`:
   * - 1 Akun = 1 Proxy Sticky + 1 Seed C++ Baru (`--fingerprint=<seed>`) + GeoIP (`--timezone`, `--lang`, `--accept-lang`)
   * - 0 History & 0 Cookie situs (hanya ekstensi: OMOcaptcha MV3 + Violentmonkey MV3 + RAGE Autofill MV3 bawaan)
   * - Autofill 0-Klik, tangkap `.ROBLOSECURITY` (HttpOnly) instan via `chrome.cookies.onChanged`,
   *   fast-abort modal "Please try again" / Step 2 error / `roblox.cn`, & stop instan `/home`.
   */
  private static async executeFingerprintChromiumManualRegistration(params: {
    candidate: GeneratedAccountDataRecord;
    password: string;
    performedById: string | null;
    workerId: number;
    totalWorkers?: number;
    tileRect?: WindowRect | null;
    fingerprintChromiumUseGeoIp?: boolean;
    fingerprintChromiumHeadless?: boolean;
    proxy: ParsedProxy | null;
    proxyDataSaver?: boolean;
    proxyBlockHeavyMedia?: boolean;
    proxyStaticBypassMode?: ProxyStaticBypassMode;
    proxyStaticBypassRules?: string;
    proxyDisableImages?: boolean;
    signupUrlMode?: RobloxSignupUrlMode;
    autoCloseOnTryAgain?: boolean;
    timeoutSeconds?: number;
    onDeadline?: (deadlineAt: number | null) => void;
    birthDay: string;
    birthMonth: string;
    birthYear: string;
    gender: 'MALE' | 'FEMALE' | 'RANDOM';
  }): Promise<AssistedSessionStatus> {
    const { candidate, password, performedById, workerId, proxy } = params;
    const dataSaver = params.proxyDataSaver ?? true;
    const blockHeavyMedia = dataSaver ? (params.proxyBlockHeavyMedia ?? false) : false;
    const useGeoIp = params.fingerprintChromiumUseGeoIp ?? true;
    const useHeadless = Boolean(params.fingerprintChromiumHeadless);
    const autoCloseOnTryAgain = params.autoCloseOnTryAgain ?? true;
    const staticPolicy = normalizeStaticMediaPolicy({
      staticBypassMode: params.proxyStaticBypassMode,
      staticBypassRules: params.proxyStaticBypassRules,
      disableImages: params.proxyDisableImages,
    });
    const fpDet = FingerprintChromiumService.detectExecutable();

    if (!fpDet.installed || !fpDet.executablePath) {
      return this.updateStatus(candidate.id, {
        candidateId: candidate.id,
        candidateUsername: candidate.candidate_username,
        workerId,
        browserVariant: 'FINGERPRINT_CHROMIUM',
        status: 'ERROR',
        message:
          'Binary Fingerprint Chromium belum terpasang. Klik tombol "DOWNLOAD FINGERPRINT CHROMIUM" di panel Browser terlebih dahulu.',
      });
    }

    // Pastikan proses sisa worker sebelumnya pada slot ini sudah benar-benar tertutup
    const prevEntry = this.activeFingerprintChromiumHandles.get(workerId);
    if (prevEntry) {
      this.activeFingerprintChromiumHandles.delete(workerId);
      await closeFingerprintChromiumProcess(prevEntry.handle, prevEntry.profileDir).catch(() => {});
    }

    const fpProfileDir = this.prepareWorkerProfileDir('FINGERPRINT_CHROMIUM', workerId, false, false);

    // 1) Pre-check proxy + GeoIP lookup paralel
    let localBridge: LocalProxyBridge | null = null;
    let geo: Awaited<ReturnType<typeof resolveGeoIpProfileForProxy>> = null;
    if (proxy) {
      localBridge = await this.getOrStartWorkerBridge(workerId, proxy, {
        dataSaver,
        blockHeavyMedia,
        staticBypassMode: staticPolicy.staticBypassMode,
        staticBypassRules: staticPolicy.staticBypassRules,
      });
      if (localBridge && !this.stopRequested) {
        this.updateStatus(candidate.id, {
          candidateId: candidate.id,
          candidateUsername: candidate.candidate_username,
          workerId,
          browserVariant: 'FINGERPRINT_CHROMIUM',
          proxyUsed: proxy.display,
          status: 'LAUNCHING',
          message: `Worker #${workerId}: Pre-check IP proxy (anti-roblox.cn)...`,
        });
        const [precheck, maybeGeo] = await Promise.all([
          localBridge.precheckRobloxAccess({
            maxRotations: 8,
            timeoutMs: 6500,
            targetPath:
              normalizeRobloxSignupUrlMode(params.signupUrlMode) === 'CREATE_ACCOUNT'
                ? '/CreateAccount'
                : '/',
          }),
          useGeoIp ? resolveGeoIpProfileForProxy(localBridge.url, 4500).catch(() => null) : Promise.resolve(null),
        ]);
        if (this.stopRequested) {
          return this.updateStatus(candidate.id, {
            status: 'CANCELED',
            message: `Worker #${workerId}: Dihentikan saat pre-check proxy.`,
          });
        }
        if (!precheck.ok) {
          return this.updateStatus(candidate.id, {
            status: 'ERROR',
            message: `Worker #${workerId}: Pre-check gagal (${precheck.reason || 'IP China / proxy mati'}) setelah ${precheck.rotated + 1} IP — batal buka Fingerprint Chromium!`,
          });
        }
        if (precheck.rotated === 0 && maybeGeo) {
          geo = maybeGeo;
        } else if (useGeoIp) {
          geo = await resolveGeoIpProfileForProxy(localBridge.url, 4500).catch(() => null);
        }
      }
    }

    const effectiveProxyUrl = localBridge ? localBridge.url : proxy ? proxy.server : null;

    // 2) Bersihkan 100% history/cookie/storage situs (pertahankan HTTP disk cache statis saat Mode Hemat Kuota ON) + siapkan ekstensi MV3
    wipeChromiumHistoryKeepExtensions(fpProfileDir, { keepStaticHttpCache: dataSaver });
    const bundledChromExt = ensureBundledChromiumExtensionsPrepared(
      this.getSavedCamoufoxOmoKeyRaw()
    );
    syncWorkerOmoExtensionSettingsState(fpProfileDir, bundledChromExt.omoKeyHash);
    const rageAutofillDir = ensureChromiumRageAutofillAddon(
      `http://127.0.0.1:${env.PORT || 4000}`,
      workerId,
      dataSaver,
      staticPolicy
    );
    const fpExtInfo = this.syncChromeExtensionsToWorkerProfile(fpProfileDir);
    const loadExtensionPaths = Array.from(
      new Set([
        ...(bundledChromExt.omoDir ? [bundledChromExt.omoDir] : []),
        ...(bundledChromExt.violentmonkeyDir ? [bundledChromExt.violentmonkeyDir] : []),
        rageAutofillDir,
        ...fpExtInfo.extensions
          .filter((e) => e.source === 'CUSTOM_DIR')
          .map((e) => e.path),
      ])
    );

    const fpLaunch = buildFingerprintChromiumLaunchArgs({
      geo,
      brand: 'Chrome',
      installedVersion: fpDet.version,
    });
    const label = `FINGERPRINT CHROMIUM C++ (${useHeadless ? 'Headless' : 'Manual Non-CDP'} · Seed:${fpLaunch.seed})`;

    // 3) Siapkan payload autofill & luncurkan Fingerprint Chromium 100% NON-CDP via launch gate
    const preparedSession = await this.withBrowserLaunchGate(async () => {
      const normalizedPayload = this.normalizeSignupPayload({
        birthMonth: params.birthMonth,
        birthDay: params.birthDay,
        birthYear: params.birthYear,
        username: candidate.candidate_username,
        gender: params.gender,
        password,
      });
      this.workerMutatedUsernames.delete(workerId);
      this.activeAutofillTargets.set(workerId, {
        ...normalizedPayload,
        workerId,
        candidateId: candidate.id,
        proxyDataSaver: dataSaver,
        proxyStaticBypassMode: staticPolicy.staticBypassMode,
        proxyStaticBypassRules: staticPolicy.staticBypassRules,
        proxyDisableImages: staticPolicy.disableImages,
        signupUrlMode: normalizeRobloxSignupUrlMode(params.signupUrlMode),
      });

      const sessionStart = Date.now();
      this.manualHomeRedirectSignals.set(workerId, 0);
      this.manualCapturedCookies.delete(workerId);
      this.manualErrorSignals.delete(workerId);

      this.updateStatus(candidate.id, {
        candidateId: candidate.id,
        candidateUsername: candidate.candidate_username,
        workerId,
        browserVariant: label,
        profileDir: fpProfileDir,
        proxyUsed: proxy ? proxy.display : null,
        status: 'FORM_FILLED_WAITING_HUMAN',
        message: `Worker #${workerId}: Membuka Fingerprint Chromium C++${useHeadless ? ' Headless' : ''}${geo ? ` + GeoIP (${geo.countryCode}/${geo.timezone})` : ''} [Seed:${fpLaunch.seed}] (${candidate.candidate_username})...`,
      });

      const handle = openFingerprintChromiumNormally({
        executablePath: fpDet.executablePath!,
        profileDir: fpProfileDir,
        url: resolveRobloxSignupUrl(params.signupUrlMode),
        workerId,
        proxyServer: effectiveProxyUrl,
        dataSaver,
        headless: useHeadless,
        tileRect: useHeadless ? null : (params.tileRect ?? null),
        extraArgs: fpLaunch.args,
        loadExtensionPaths,
      });
      this.activeFingerprintChromiumHandles.set(workerId, { handle, profileDir: fpProfileDir });
      if ((params.totalWorkers ?? 1) >= 6) {
        await new Promise((r) => setTimeout(r, 150));
      }
      return { handle, sessionStart };
    });

    let launchedHandle: OpenedFingerprintChromiumHandle | null = preparedSession.handle;
    const sessionStartMs = preparedSession.sessionStart;
    const totalWorkers = Math.max(1, params.totalWorkers ?? 1);
    const timeoutSec = params.timeoutSeconds !== undefined ? Math.max(0, params.timeoutSeconds) : 120;
    const timeoutMs = timeoutSec > 0 ? timeoutSec * 1000 : 60 * 60 * 1000;
    const deadline = Date.now() + timeoutMs;
    params.onDeadline?.(timeoutSec > 0 ? deadline : null);

    try {
      let cookie: string | null = null;
      let timedOut = false;
      let fastErrorReason: string | null = null;
      const pollIntervalMs = totalWorkers <= 15 ? 500 : totalWorkers <= 30 ? 750 : 1000;
      const initialUpstreamPayloadBytes = localBridge ? localBridge.getStats().upstreamPayloadBytes : 0;
      const whiteScreenStallMs = Math.min(35_000, 26_000 + totalWorkers * 250);

      while (!this.stopRequested) {
        if (Date.now() >= deadline) {
          timedOut = true;
          break;
        }
        const remainingMs = Math.max(10, deadline - Date.now());
        await this.waitForHomeRedirectSignal(
          workerId,
          Math.min(pollIntervalMs, remainingMs),
          sessionStartMs
        );
        const nowMs = Date.now();

        // 1) Jalur instan 0ms: cookie dikirim langsung dari memori background service worker MV3 (chrome.cookies.onChanged / manual-home-signal)
        const directCookie = this.consumeManualCapturedCookie(
          workerId,
          sessionStartMs,
          totalWorkers <= 1
        );
        if (directCookie && this.claimFreshCapturedCookie(directCookie)) {
          cookie = directCookie;
          this.activeAutofillTargets.delete(workerId);
          break;
        }

        // 2) Jika sinyal /home masuk namun cookie belum sempat terkirim, tunggu singkat (maks 1,5 dtk)
        const sawHomeSig =
          (this.manualHomeRedirectSignals.get(workerId) ?? 0) >= sessionStartMs ||
          (totalWorkers <= 1 && (this.manualHomeRedirectSignals.get(0) ?? 0) >= sessionStartMs);
        if (sawHomeSig) {
          const flushUntil = Date.now() + 1500;
          while (!cookie && Date.now() < flushUntil && !this.stopRequested) {
            const lateDirect = this.consumeManualCapturedCookie(
              workerId,
              sessionStartMs,
              totalWorkers <= 1
            );
            if (lateDirect && this.claimFreshCapturedCookie(lateDirect)) {
              cookie = lateDirect;
              this.activeAutofillTargets.delete(workerId);
              break;
            }
            await new Promise((r) => setTimeout(r, 100));
          }
          if (cookie) break;
        }

        // 3) Fast-abort instan saat modal "Please try again", Step 2 unknown error, atau roblox.cn terdeteksi
        const fastErr = this.consumeManualSignupError(workerId, sessionStartMs, totalWorkers <= 1);
        if (fastErr && (autoCloseOnTryAgain || /roblox\.cn|ip china/i.test(fastErr))) {
          fastErrorReason = fastErr;
          this.activeAutofillTargets.delete(workerId);
          break;
        }

        // 4) Fast-abort layar putih / proxy stall
        if (localBridge && timeoutSec !== 0 && nowMs - sessionStartMs >= whiteScreenStallMs) {
          const contactedAutofill = (this.lastAutofillContactAt.get(workerId) ?? 0) >= sessionStartMs;
          const gainedPayloadBytes = Math.max(
            0,
            localBridge.getStats().upstreamPayloadBytes - initialUpstreamPayloadBytes
          );
          if (!contactedAutofill && gainedPayloadBytes < 8192) {
            fastErrorReason = `Layar putih / proxy stall > ${Math.round(whiteScreenStallMs / 1000)} dtk tanpa respons dari www.roblox.com (${gainedPayloadBytes} B)`;
            this.activeAutofillTargets.delete(workerId);
            break;
          }
        }

        // 5) Deteksi bila user menutup jendela secara manual (hanya setelah grace 6 detik startup)
        if (launchedHandle?.exited && nowMs - sessionStartMs > 6000) {
          break;
        }
      }

      params.onDeadline?.(null);

      // Penyelamatan cookie terakhir sebelum tutup
      if (!cookie && !fastErrorReason) {
        const rescued = this.consumeManualCapturedCookie(
          workerId,
          sessionStartMs,
          totalWorkers <= 1
        );
        if (rescued && this.claimFreshCapturedCookie(rescued)) {
          cookie = rescued;
        }
      }

      if (!cookie) {
        const handleToClose = launchedHandle;
        launchedHandle = null;
        this.activeFingerprintChromiumHandles.delete(workerId);
        await closeFingerprintChromiumProcess(handleToClose, fpProfileDir);
        const isChinaErr = Boolean(fastErrorReason && /roblox\.cn|ip china/i.test(fastErrorReason));
        wipeChromiumHistoryKeepExtensions(fpProfileDir, {
          keepStaticHttpCache: dataSaver && !isChinaErr,
        });
        return this.updateStatus(candidate.id, {
          status: fastErrorReason ? 'ERROR' : timedOut ? 'TIMEOUT' : 'CANCELED',
          message: fastErrorReason
            ? `Worker #${workerId}: Fast-abort (${fastErrorReason}) — langsung tutup Chromium & ganti IP!`
            : timedOut
              ? `Worker #${workerId}: Batas waktu ${timeoutSec} detik habis (${candidate.candidate_username}) — Chromium ditutup.`
              : `Worker #${workerId}: Fingerprint Chromium ditutup / dihentikan sebelum selesai (${candidate.candidate_username}).`,
        });
      }

      const mutatedUsername = this.consumeMutatedWorkerUsername(workerId, candidate.id);
      const handleToClose = launchedHandle;
      launchedHandle = null;
      this.activeFingerprintChromiumHandles.delete(workerId);

      // Tutup Chromium SEGERA secara paralel dengan verifikasi username Roblox (persis Camoufox)
      const [authInfo] = await Promise.all([
        this.fetchAuthenticatedRobloxUser(cookie, localBridge?.url),
        closeFingerprintChromiumProcess(handleToClose, fpProfileDir),
      ]);
      const finalUsername = authInfo.name || mutatedUsername || candidate.candidate_username;
      const finalUserId = authInfo.id || this.generateFallbackRobloxUserId();
      const formattedLine = `${finalUsername}:${password}:${cookie}`;

      const confirmed = RegistrationService.confirmRegistration(candidate.id, {
        robloxUserId: finalUserId,
        robloxUsername: finalUsername,
        cookie,
        category: 'STANDARD',
        verificationStatus: 'VERIFIED',
        notes: `Registered via ${label} Worker #${workerId}${proxy ? ` (Proxy: ${proxy.display})` : ''}`,
        tags: [
          'fingerprint-chromium',
          useHeadless ? 'headless' : 'headed',
          `worker-${workerId}`,
        ],
        performedById,
      });

      this.appendExportFile(formattedLine);
      wipeChromiumHistoryKeepExtensions(fpProfileDir, { keepStaticHttpCache: dataSaver });

      return this.updateStatus(candidate.id, {
        status: 'COMPLETED',
        message: `Worker #${workerId}: Registrasi berhasil (${finalUsername})! Chromium ditutup & membuka akun berikutnya...`,
        robloxUserId: finalUserId,
        robloxUsername: finalUsername,
        accountId: confirmed.account.id,
        formattedOutput: formattedLine,
      });
    } catch (err) {
      if (launchedHandle) {
        const h = launchedHandle;
        launchedHandle = null;
        this.activeFingerprintChromiumHandles.delete(workerId);
        await closeFingerprintChromiumProcess(h, fpProfileDir).catch(() => {});
      }
      wipeChromiumHistoryKeepExtensions(fpProfileDir, { keepStaticHttpCache: dataSaver });
      return this.updateStatus(candidate.id, {
        status: 'ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      params.onDeadline?.(null);
      if (this.activeAutofillTargets.get(workerId)?.candidateId === candidate.id) {
        this.activeAutofillTargets.delete(workerId);
      }
      if (!this.batchState.running || this.stopRequested) {
        const b = this.persistentManualBridges.get(workerId);
        if (b) {
          b.close();
          this.persistentManualBridges.delete(workerId);
        }
      }
    }
  }

  /**
   * Mode MANUAL: membuka Firefox utama secara biasa (tanpa otomasi, sehingga CAPTCHA lolos),
   * lalu menunggu cookie .ROBLOSECURITY baru muncul di profil dan menyimpannya.
   */
  private static cleanFirefoxWorkerRobloxTraces(profileDir: string): void {
    clearRobloxAuthCookiesInSqlite(profileDir);
    clearRobloxAndCaptchaStorage(profileDir);
    clearRobloxPlacesHistoryInSqlite(profileDir);
    if (!isFirefoxProfileLocked(profileDir)) {
      removeStaleFirefoxSessionFiles(profileDir);
    }
    purgePoisonedRoblox301Cache(profileDir);
  }

  /**
   * Executes manual registration using the user's normal Firefox browser (no Marionette / WebDriver flag)
   * with a local loopback autofill bridge and cookie/storage watcher.
   */
  private static async executeFirefoxManualRegistration(params: {
    candidate: GeneratedAccountDataRecord;
    password: string;
    performedById: string | null;
    workerId: number;
    totalWorkers?: number;
    tileRect?: WindowRect | null;
    screenArea?: { width: number; height: number } | null;
    variant?: 'FIREFOX_MANUAL' | 'CAMOUFOX_MANUAL';
    customFirefoxProfilePath?: string;
    cachedFirefoxInfo?: FirefoxProfileInfo;
    useMasterWarmProfile?: boolean;
    camoufoxUseGeoIp?: boolean;
    camoufoxHeadless?: boolean;
    proxy: ParsedProxy | null;
    proxyDataSaver?: boolean;
    proxyBlockHeavyMedia?: boolean;
    proxyStaticBypassMode?: ProxyStaticBypassMode;
    proxyStaticBypassRules?: string;
    proxyDisableImages?: boolean;
    signupUrlMode?: RobloxSignupUrlMode;
    autoCloseOnTryAgain?: boolean;
    timeoutSeconds?: number;
    onDeadline?: (deadlineAt: number | null) => void;
    birthDay: string;
    birthMonth: string;
    birthYear: string;
    gender: 'MALE' | 'FEMALE' | 'RANDOM';
  }): Promise<AssistedSessionStatus> {
    const { candidate, password, performedById, workerId } = params;
    const isCamoufox = params.variant === 'CAMOUFOX_MANUAL';
    const camoufoxHeadless = isCamoufox && Boolean(params.camoufoxHeadless);
    const camoufoxUseGeoIp = isCamoufox && (params.camoufoxUseGeoIp ?? true);
    const label = isCamoufox
      ? camoufoxHeadless
        ? 'CAMOUFOX (Anti-Detect Headless)'
        : 'CAMOUFOX (Anti-Detect Manual)'
      : 'FIREFOX UTAMA (Manual, tanpa otomasi)';
    const dataSaver = params.proxyDataSaver ?? true;
    const blockHeavyMedia = dataSaver ? (params.proxyBlockHeavyMedia ?? false) : false;
    const staticPolicy = normalizeStaticMediaPolicy({
      staticBypassMode: params.proxyStaticBypassMode,
      staticBypassRules: params.proxyStaticBypassRules,
      disableImages: params.proxyDisableImages,
    });
    const preferMaster = params.useMasterWarmProfile ?? true;
    const autoCloseOnTryAgain = params.autoCloseOnTryAgain ?? true;

    const info = params.cachedFirefoxInfo ?? detectFirefoxProfiles(params.customFirefoxProfilePath);
    const camMasterDir = getMasterCamoufoxProfileDir(this.getProfilesRootDir());
    if (isCamoufox && !hasValidMasterFirefoxProfile(camMasterDir) && !isFirefoxProfileLocked(camMasterDir)) {
      try {
        createOrSyncMasterCamoufoxProfile({
          sourceProfilePath: params.customFirefoxProfilePath,
          profilesRootDir: this.getProfilesRootDir(),
        });
      } catch {
        // non-fatal
      }
    }
    const masterDir = isCamoufox
      ? camMasterDir
      : getMasterFirefoxProfileDir(this.getProfilesRootDir());
    const hasMaster = (isCamoufox || preferMaster) && hasValidMasterFirefoxProfile(masterDir);

    let resolvedExecPath: string | null = info.executablePath;
    if (isCamoufox) {
      const cfDet = CamoufoxService.detectExecutable();
      resolvedExecPath = cfDet.executablePath;
      if (!resolvedExecPath) {
        return this.updateStatus(candidate.id, {
          status: 'ERROR',
          message:
            'Binary Camoufox belum terpasang di VPS ini. Klik tombol "DOWNLOAD CAMOUFOX" di panel Browser terlebih dahulu.',
        });
      }
    } else if (!resolvedExecPath || (!hasMaster && !info.mainProfileDir)) {
      return this.updateStatus(candidate.id, {
        status: 'ERROR',
        message: 'Mozilla Firefox atau profil utamanya tidak ditemukan.',
      });
    }

    const procName: 'firefox.exe' | 'camoufox.exe' | 'camoucat.exe' = isCamoufox
      ? resolvedExecPath && path.basename(resolvedExecPath).toLowerCase() === 'camoucat.exe'
        ? 'camoucat.exe'
        : 'camoufox.exe'
      : 'firefox.exe';

    const isEphemeralWorkerClone = true;
    const workerFolderPrefix: 'camoufox_sync_worker' | 'firefox_main_sync_worker' = isCamoufox
      ? 'camoufox_sync_worker'
      : 'firefox_main_sync_worker';
    const useSyncWorkerProfile =
      isEphemeralWorkerClone ||
      isCamoufox ||
      hasMaster ||
      Boolean(params.proxy) ||
      info.isMainProfileLocked ||
      workerId > 1 ||
      (params.totalWorkers ?? 1) > 1;
    const predictedSyncDir = path.join(
      this.getProfilesRootDir(),
      `${workerFolderPrefix}_${workerId}`
    );

    if (useSyncWorkerProfile && isFirefoxProfileLocked(predictedSyncDir)) {
      await closeFirefoxManualInstance({
        profileDir: predictedSyncDir,
        usedIsolatedInstance: true,
        processName: procName,
      });
    }
    cleanupStaleEphemeralFirefoxClones(this.getProfilesRootDir(), workerId, workerFolderPrefix);

    let profileDirToUse = isCamoufox ? predictedSyncDir : info.mainProfileDir || masterDir;
    let ephemeralCloneDir: string | null = null;
    const cleanupEphemeralCloneIfNeeded = async () => {
      if (!ephemeralCloneDir) return;
      const target = ephemeralCloneDir;
      ephemeralCloneDir = null;
      await removeEphemeralFirefoxCloneDir(target, this.getProfilesRootDir()).catch(() => false);
    };

    // Mulai persiapan profil disk worker SEGERA (paralel dengan pre-check proxy) agar hemat 200-500ms/akun
    const prepareWorkerProfileTask = async (): Promise<string | null> => {
      if (useSyncWorkerProfile) {
        let baseline: string | null = null;
        if (hasMaster || info.mainProfileDir) {
          const prep = prepareMainFirefoxProfileForWorker({
            workerId,
            profilesRootDir: this.getProfilesRootDir(),
            customProfilePath: params.customFirefoxProfilePath,
            forceCopy: true,
            useMasterProfile: isCamoufox ? true : preferMaster,
            fastReset: false,
            freshClone: true,
            ephemeralTag: crypto.randomBytes(4).toString('hex'),
            workerFolderPrefix,
          });
          profileDirToUse = prep.profileDir;
          ephemeralCloneDir = prep.profileDir;
          if (isCamoufox) {
            // Camoufox: clone baru wajib 0 history, 0 cookie situs, 0 web storage situs — HANYA ekstensi & storage ekstensi
            wipeAllBrowserHistoryAndSiteDataKeepExtensions(profileDirToUse);
            await purgePoisonedRoblox301CacheAsync(profileDirToUse);
            setWorkerLoopbackCookieInSqlite(profileDirToUse, workerId);
            baseline = null;
          } else {
            await cleanFirefoxWorkerRobloxTracesAsync(profileDirToUse);
            setWorkerLoopbackCookieInSqlite(profileDirToUse, workerId);
            baseline = readRoblosecurityFromProfile(profileDirToUse);
          }
        } else {
          // Fallback khusus Camoufox bila VPS belum memiliki profil Firefox standar sama sekali: tetap buat clone unik sementara
          const fallbackEphemeralDir = path.join(
            this.getProfilesRootDir(),
            `${workerFolderPrefix}_${workerId}_${crypto.randomBytes(4).toString('hex')}`
          );
          if (!fs.existsSync(fallbackEphemeralDir)) {
            fs.mkdirSync(fallbackEphemeralDir, { recursive: true, mode: 0o700 });
          }
          profileDirToUse = fallbackEphemeralDir;
          ephemeralCloneDir = fallbackEphemeralDir;
          if (isCamoufox) {
            wipeAllBrowserHistoryAndSiteDataKeepExtensions(profileDirToUse);
            await purgePoisonedRoblox301CacheAsync(profileDirToUse);
            setWorkerLoopbackCookieInSqlite(profileDirToUse, workerId);
            baseline = null;
          } else {
            await cleanFirefoxWorkerRobloxTracesAsync(profileDirToUse);
            setWorkerLoopbackCookieInSqlite(profileDirToUse, workerId);
            baseline = readRoblosecurityFromProfile(profileDirToUse);
          }
        }
        // Suntikkan ekstensi .xpi drop-in dari data/firefox_extensions/ ke profil worker sebelum dibuka
        injectCustomFirefoxExtensionsIntoProfile(profileDirToUse);
        if (dataSaver) {
          await seedWorkerStaticCache2IfColdAsync(
            profileDirToUse,
            isCamoufox ? 'camoufox' : 'firefox'
          ).catch(() => 0);
        }
        await new Promise<void>((r) => setImmediate(r));
        return baseline;
      }
      injectCustomFirefoxExtensionsIntoProfile(profileDirToUse);
      return readRoblosecurityFromProfile(profileDirToUse);
    };
    const profilePrepPromise = prepareWorkerProfileTask();

    let localBridge: LocalProxyBridge | null = null;
    let prefetchedExitIp: string | null = null;
    if (params.proxy) {
      localBridge = await this.getOrStartWorkerBridge(workerId, params.proxy, {
        dataSaver,
        blockHeavyMedia,
        staticBypassMode: staticPolicy.staticBypassMode,
        staticBypassRules: staticPolicy.staticBypassRules,
      });
      if (localBridge && !this.stopRequested) {
        this.updateStatus(candidate.id, {
          candidateId: candidate.id,
          candidateUsername: candidate.candidate_username,
          workerId,
          browserVariant: label,
          status: 'LAUNCHING',
          message: `Worker #${workerId}: Pre-check IP proxy (anti-roblox.cn)...`,
        });
        // Untuk Camoufox + GeoIP, jalankan lookup exit IP PARALEL dengan precheckRobloxAccess
        // agar pada 95% proxy sehat (rotated=0) GeoIP tidak menambah 1 round-trip serial!
        const exitIpPromise =
          isCamoufox && camoufoxUseGeoIp
            ? resolveProxyExitIp(localBridge.url, 3200).catch(() => null)
            : Promise.resolve(null);
        const [precheck, maybeExitIp] = await Promise.all([
          localBridge.precheckRobloxAccess({
            maxRotations: 8,
            timeoutMs: 6500,
            targetPath:
              normalizeRobloxSignupUrlMode(params.signupUrlMode) === 'CREATE_ACCOUNT'
                ? '/CreateAccount'
                : '/',
          }),
          exitIpPromise,
        ]);
        if (this.stopRequested) {
          await profilePrepPromise.catch(() => null);
          await cleanupEphemeralCloneIfNeeded();
          return this.updateStatus(candidate.id, {
            status: 'CANCELED',
            message: `Worker #${workerId}: Dihentikan saat pre-check proxy.`,
          });
        }
        if (!precheck.ok) {
          await profilePrepPromise.catch(() => null);
          await cleanupEphemeralCloneIfNeeded();
          return this.updateStatus(candidate.id, {
            status: 'ERROR',
            message: `Worker #${workerId}: Pre-check gagal (${precheck.reason || 'IP China / proxy mati'}) setelah ${precheck.rotated + 1} IP — batal buka ${isCamoufox ? 'Camoufox' : 'Firefox'}!`,
          });
        }
        // Gunakan exit IP yang sudah diambil paralel HANYA bila precheck tidak memutar sesi sticky
        if (precheck.rotated === 0 && maybeExitIp) {
          prefetchedExitIp = maybeExitIp;
        }
      }
    }

    const effectiveProxyUrl = localBridge ? localBridge.url : params.proxy ? params.proxy.server : null;
    let initBaselineCookie: string | null = null;
    let camoufoxBundle: Awaited<ReturnType<typeof CamoufoxService.buildManualLaunchBundle>> | null = null;

    if (isCamoufox) {
      this.updateStatus(candidate.id, {
        candidateId: candidate.id,
        candidateUsername: candidate.candidate_username,
        workerId,
        browserVariant: label,
        status: 'LAUNCHING',
        message: `Worker #${workerId}: Menyiapkan profil & identitas C++ Camoufox${camoufoxUseGeoIp && effectiveProxyUrl ? ' + GeoIP proxy' : ''}${camoufoxHeadless ? ' (Headless)' : ''}...`,
      });
      try {
        const [baseline, bundle] = await Promise.all([
          profilePrepPromise,
          CamoufoxService.buildManualLaunchBundle({
            executablePath: resolvedExecPath!,
            proxyServer: effectiveProxyUrl,
            useGeoIp: camoufoxUseGeoIp,
            headless: camoufoxHeadless,
            workerId,
            tileRect: camoufoxHeadless ? null : (params.tileRect ?? null),
            screenArea: params.screenArea ?? null,
            prefetchedExitIp,
            stripDecorativeMedia: dataSaver || blockHeavyMedia,
            staticBypassMode: staticPolicy.staticBypassMode,
            staticBypassRules: staticPolicy.staticBypassRules,
            disableImages: staticPolicy.disableImages,
          }),
        ]);
        initBaselineCookie = baseline;
        camoufoxBundle = bundle;
      } catch (err) {
        await profilePrepPromise.catch(() => null);
        await cleanupEphemeralCloneIfNeeded();
        return this.updateStatus(candidate.id, {
          status: 'ERROR',
          message: `Worker #${workerId}: Gagal membangun konfigurasi Camoufox (${err instanceof Error ? err.message : String(err)})`,
        });
      }
      if (this.stopRequested) {
        await cleanupEphemeralCloneIfNeeded();
        return this.updateStatus(candidate.id, {
          status: 'CANCELED',
          message: `Worker #${workerId}: Dihentikan sebelum membuka Camoufox.`,
        });
      }
    } else {
      try {
        initBaselineCookie = await profilePrepPromise;
      } catch (err) {
        await cleanupEphemeralCloneIfNeeded();
        return this.updateStatus(candidate.id, {
          status: 'ERROR',
          message: err instanceof Error ? err.message : String(err),
        });
      }
      if (this.stopRequested) {
        await cleanupEphemeralCloneIfNeeded();
        return this.updateStatus(candidate.id, {
          status: 'CANCELED',
          message: `Worker #${workerId}: Dihentikan sebelum membuka Firefox.`,
        });
      }
    }

    let preparedSession: {
      handle: ReturnType<typeof openFirefoxNormally>;
      sessionStart: number;
      bridge: LocalProxyBridge | null;
      baselineCookie: string | null;
    };
    try {
      preparedSession = await this.withBrowserLaunchGate(async () => {
        const normalizedPayload = this.normalizeSignupPayload({
          birthMonth: params.birthMonth,
          birthDay: params.birthDay,
          birthYear: params.birthYear,
          username: candidate.candidate_username,
          gender: params.gender,
          password,
        });
        this.workerMutatedUsernames.delete(workerId);
        this.activeAutofillTargets.set(workerId, {
          ...normalizedPayload,
          workerId,
          candidateId: candidate.id,
          proxyDataSaver: dataSaver,
          proxyStaticBypassMode: staticPolicy.staticBypassMode,
          proxyStaticBypassRules: staticPolicy.staticBypassRules,
          proxyDisableImages: staticPolicy.disableImages,
          signupUrlMode: normalizeRobloxSignupUrlMode(params.signupUrlMode),
        });

        this.updateStatus(candidate.id, {
          candidateId: candidate.id,
          candidateUsername: candidate.candidate_username,
          workerId,
          browserVariant: label,
          profileDir: profileDirToUse,
          status: 'FORM_FILLED_WAITING_HUMAN',
          message: isCamoufox
            ? `Worker #${workerId}: Membuka clone baru Camoufox${camoufoxHeadless ? ' Headless' : ''}${camoufoxBundle?.geoipApplied ? ' + GeoIP' : ''} (${candidate.candidate_username})...`
            : `Worker #${workerId}: Membuka clone baru Firefox Utama (${candidate.candidate_username})...`,
        });

        const sessionStart = Date.now();
        this.manualHomeRedirectSignals.set(workerId, 0);
        this.manualCapturedCookies.delete(workerId);
        this.manualErrorSignals.delete(workerId);

        const launchExecPath = camoufoxBundle?.executablePath || resolvedExecPath!;
        if (isCamoufox) {
          // Tanamkan compatibility.ini native milik binary Camoucat/Camoufox aktif agar Gecko tidak self-restart tiap akun
          seedCamoufoxCompatibilityIni(profileDirToUse, launchExecPath, this.getProfilesRootDir());
        }

        const handle = openFirefoxNormally({
          executablePath: launchExecPath,
          profileDir: profileDirToUse,
          url: resolveRobloxSignupUrl(params.signupUrlMode),
          proxyServer: effectiveProxyUrl,
          forceIsolatedInstance: useSyncWorkerProfile,
          dataSaver,
          staticBypassMode: staticPolicy.staticBypassMode,
          disableImages: staticPolicy.disableImages,
          tileRect: camoufoxHeadless ? null : (params.tileRect ?? null),
          headless: camoufoxHeadless,
          isCamoufox,
          extraEnv: camoufoxBundle?.env,
          extraUserPrefs: camoufoxBundle?.extraPrefs,
        });
        this.activeManualFirefoxHandles.set(workerId, {
          profileDir: profileDirToUse,
          spawnedPid: handle.pid,
          usedIsolatedInstance: handle.usedIsolatedInstance,
          wasMainProfileLockedBeforeLaunch: handle.wasMainProfileLockedBeforeLaunch,
          processName: procName,
          headless: camoufoxHeadless,
        });
        // Jeda singkat di dalam launch gate pada beban 6+ worker Camoufox agar tidak terjadi badai CPU/OOM
        if (isCamoufox && (params.totalWorkers ?? 1) >= 6) {
          await new Promise((r) => setTimeout(r, 150));
        }
        return {
          handle,
          sessionStart,
          bridge: localBridge,
          baselineCookie: initBaselineCookie,
        };
      });
    } catch (err) {
      await cleanupEphemeralCloneIfNeeded();
      return this.updateStatus(candidate.id, {
        status: 'ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const bridge = preparedSession.bridge;
    const baselineCookie = preparedSession.baselineCookie;
    let launchedHandle: ReturnType<typeof openFirefoxNormally> | null = preparedSession.handle;
    const sessionStartMs = preparedSession.sessionStart;

    try {
      const totalWorkers = Math.max(1, params.totalWorkers ?? 1);
      const timeoutSec = params.timeoutSeconds !== undefined ? Math.max(0, params.timeoutSeconds) : 120;
      const timeoutMs = timeoutSec > 0 ? timeoutSec * 1000 : 60 * 60 * 1000;
      const deadline = Date.now() + timeoutMs;
      params.onDeadline?.(timeoutSec > 0 ? deadline : null);

      this.updateStatus(candidate.id, {
        message: `Worker #${workerId}: ${isCamoufox ? 'Camoufox' : 'Firefox'} terbuka (${candidate.candidate_username}). Batas waktu ${timeoutSec > 0 ? `${timeoutSec} detik` : 'tanpa batas'
          } — otomatis tutup saat masuk roblox.com/home...`,
      });

      let cookie: string | null = null;
      let timedOut = false;
      let sawLock = false;
      let compatCapturedThisRun = false;
      let unlockedConsecutiveCount = 0;
      const lockGraceMs = isCamoufox
        ? Math.min(50000, 14000 + totalWorkers * 800)
        : Math.min(35000, 8000 + totalWorkers * 550);
      const lockGraceUntil = Date.now() + lockGraceMs;
      const unlockThreshold = isCamoufox ? 5 : 2;
      const canDetectWindowClose =
        useSyncWorkerProfile ||
        launchedHandle.usedIsolatedInstance ||
        !launchedHandle.wasMainProfileLockedBeforeLaunch;

      const waitHomeRedirect = async () => {
        // Tunggu sinyal instan /home (maks ~350ms karena cookie .ROBLOSECURITY sudah tersimpan)
        const homeWaitDeadline = Date.now() + 350;
        while (Date.now() < homeWaitDeadline && !this.stopRequested) {
          const sigWorker = this.manualHomeRedirectSignals.get(workerId) ?? 0;
          const sigFallback =
            totalWorkers <= 1 ? (this.manualHomeRedirectSignals.get(0) ?? 0) : 0;
          if (
            sigWorker >= sessionStartMs ||
            sigFallback >= sessionStartMs ||
            (await hasRecentRobloxHomeVisitAsync(profileDirToUse, sessionStartMs))
          ) {
            break;
          }
          const remaining = homeWaitDeadline - Date.now();
          if (remaining <= 0) break;
          await this.waitForHomeRedirectSignal(workerId, Math.min(200, remaining), sessionStartMs);
        }
      };

      const pollIntervalMs = totalWorkers <= 15 ? 500 : totalWorkers <= 30 ? 750 : 1000;
      const initialUpstreamPayloadBytes = bridge ? bridge.getStats().upstreamPayloadBytes : 0;
      const whiteScreenStallMs = Math.min(35_000, 26_000 + totalWorkers * 250);
      let lastCookieSignature: string | null = null;
      let lastForceReadAt = Date.now();
      let fastErrorReason: string | null = null;

      while (!this.stopRequested) {
        if (Date.now() >= deadline) {
          timedOut = true;
          break;
        }
        const remainingMs = Math.max(10, deadline - Date.now());
        const wokeBySignal = await this.waitForHomeRedirectSignal(
          workerId,
          Math.min(pollIntervalMs, remainingMs),
          sessionStartMs
        );
        const nowMs = Date.now();
        // Fallback forceCheck cukup 12 detik karena getSqliteFileSignatureAsync sudah memantau mtime+size
        // cookies.sqlite & -wal tiap 500-1000ms dan manual-home-signal membangunkan worker secara instan
        const forceCheck = wokeBySignal || nowMs - lastForceReadAt >= 12000;
        if (forceCheck) lastForceReadAt = nowMs;

        // 1) Jalur instan 0ms: cookie dikirim langsung dari memori Camoufox (browser.cookies.onChanged / manual-home-signal)
        const directCookie = this.consumeManualCapturedCookie(
          workerId,
          sessionStartMs,
          totalWorkers <= 1
        );
        if (
          directCookie &&
          directCookie !== baselineCookie &&
          this.claimFreshCapturedCookie(directCookie)
        ) {
          cookie = directCookie;
          this.activeAutofillTargets.delete(workerId);
          await waitHomeRedirect();
          break;
        }

        const readRes = await readRoblosecurityIfChangedAsync(
          profileDirToUse,
          lastCookieSignature,
          forceCheck,
          sessionStartMs
        );
        lastCookieSignature = readRes.fingerprint;
        let current = readRes.changed ? readRes.cookie : null;

        // Jika sinyal redirect /home sudah diterima namun cookies.sqlite-wal belum selesai flush ke disk,
        // tunggu sebentar (maks 2,5 detik) agar cookie yang baru dibuat tidak pernah terlewat!
        const sawHomeRedirectSignal =
          (this.manualHomeRedirectSignals.get(workerId) ?? 0) >= sessionStartMs ||
          (totalWorkers <= 1 && (this.manualHomeRedirectSignals.get(0) ?? 0) >= sessionStartMs);
        if (!current && sawHomeRedirectSignal) {
          const flushStart = Date.now();
          const flushDeadline = flushStart + 2500;
          while (!current && Date.now() < flushDeadline && !this.stopRequested) {
            const lateDirect = this.consumeManualCapturedCookie(
              workerId,
              sessionStartMs,
              totalWorkers <= 1
            );
            if (lateDirect && lateDirect !== baselineCookie) {
              current = lateDirect;
              break;
            }
            const lateDisk = readRoblosecurityFromProfile(profileDirToUse, sessionStartMs);
            if (lateDisk && lateDisk !== baselineCookie) {
              current = lateDisk;
              break;
            }
            // Burst check cepat (80ms) pada 800ms pertama pasca-/home agar Firefox Utama langsung menangkap WAL flush
            const waitMs = Date.now() - flushStart < 800 ? 80 : 150;
            await new Promise((r) => setTimeout(r, waitMs));
          }
        }

        if (current && current !== baselineCookie && this.claimFreshCapturedCookie(current)) {
          cookie = current;
          // Langsung hapus target autofill worker ini agar tab/worker lain tidak pernah membaca target yang sudah selesai
          this.activeAutofillTargets.delete(workerId);
          if (!sawHomeRedirectSignal) {
            await waitHomeRedirect();
          }
          break;
        }

        const fastErr = this.consumeManualSignupError(workerId, sessionStartMs, totalWorkers <= 1);
        if (fastErr && (autoCloseOnTryAgain || /roblox\.cn|ip china/i.test(fastErr))) {
          fastErrorReason = fastErr;
          this.activeAutofillTargets.delete(workerId);
          break;
        }

        // Fast-abort layar putih ("Waiting for www.roblox.com..."):
        // Jika memakai proxy dan setelah ~26-35 detik belum ada kontak userscript DAN payload upstream < 8 KB,
        // berarti node sticky proxy macet/NO_HOST_CONNECTION setelah CONNECT — langsung tutup & ganti IP baru!
        if (bridge && timeoutSec !== 0 && nowMs - sessionStartMs >= whiteScreenStallMs) {
          const contactedAutofill = (this.lastAutofillContactAt.get(workerId) ?? 0) >= sessionStartMs;
          const gainedPayloadBytes = Math.max(
            0,
            bridge.getStats().upstreamPayloadBytes - initialUpstreamPayloadBytes
          );
          if (!contactedAutofill && gainedPayloadBytes < 8192) {
            fastErrorReason = `Layar putih / proxy stall > ${Math.round(whiteScreenStallMs / 1000)} dtk tanpa respons dari www.roblox.com (${gainedPayloadBytes} B)`;
            this.activeAutofillTargets.delete(workerId);
            break;
          }
        }

        if (canDetectWindowClose) {
          const lockedNow = isFirefoxProfileLocked(profileDirToUse);
          if (lockedNow) {
            sawLock = true;
            unlockedConsecutiveCount = 0;
            if (isCamoufox && !compatCapturedThisRun) {
              compatCapturedThisRun = captureCamoufoxCompatibilityIni(
                profileDirToUse,
                camoufoxBundle?.executablePath || resolvedExecPath!,
                this.getProfilesRootDir()
              );
            }
          } else if (isProcessAlive(launchedHandle.pid)) {
            // Proses Firefox yang di-spawn masih hidup (masih startup / inisialisasi parent.lock pada beban 30+ worker)
            unlockedConsecutiveCount = 0;
          } else if (sawLock || Date.now() > lockGraceUntil) {
            unlockedConsecutiveCount++;
            if (unlockedConsecutiveCount >= unlockThreshold) {
              await new Promise((r) => setTimeout(r, 350));
              const lastChance = readRoblosecurityFromProfile(profileDirToUse, sessionStartMs);
              if (
                lastChance &&
                lastChance !== baselineCookie &&
                this.claimFreshCapturedCookie(lastChance)
              ) {
                cookie = lastChance;
                this.activeAutofillTargets.delete(workerId);
                break;
              }
              break;
            }
          }
        }
      }

      params.onDeadline?.(null);

      // Penyelamatan cookie terakhir SEBELUM & SESUDAH menutup browser (agar timeout / error / close
      // tidak pernah menghapus cookie .ROBLOSECURITY yang baru saja ditulis sebelum tersimpan ke Vault!)
      const tryRescueCookie = (): string | null => {
        const directRescued = this.consumeManualCapturedCookie(
          workerId,
          sessionStartMs,
          totalWorkers <= 1
        );
        if (
          directRescued &&
          directRescued !== baselineCookie &&
          this.claimFreshCapturedCookie(directRescued)
        ) {
          return directRescued;
        }
        const diskRescued = readRoblosecurityFromProfile(profileDirToUse, sessionStartMs);
        if (
          diskRescued &&
          diskRescued !== baselineCookie &&
          this.claimFreshCapturedCookie(diskRescued)
        ) {
          return diskRescued;
        }
        return null;
      };

      if (!cookie) {
        cookie = tryRescueCookie();
      }

      if (!cookie) {
        if (isCamoufox && !compatCapturedThisRun) {
          captureCamoufoxCompatibilityIni(
            profileDirToUse,
            camoufoxBundle?.executablePath || resolvedExecPath!,
            this.getProfilesRootDir()
          );
        }
        const closeTarget = launchedHandle;
        launchedHandle = null;
        this.activeManualFirefoxHandles.delete(workerId);
        await closeFirefoxManualInstance({
          profileDir: profileDirToUse,
          spawnedPid: closeTarget.pid,
          usedIsolatedInstance: closeTarget.usedIsolatedInstance,
          wasMainProfileLockedBeforeLaunch: closeTarget.wasMainProfileLockedBeforeLaunch,
          processName: procName,
          headless: camoufoxHeadless,
        });
        await new Promise((r) => setTimeout(r, 150));
        // Cek sekali lagi SETELAH browser tertutup (flush akhir SQLite WAL) SEBELUM membersihkan profil!
        cookie = tryRescueCookie();
      }

      if (!cookie) {
        // Clone sementara Firefox Utama maupun Camoufox langsung dihapus (tidak disimpan) setelah browser ditutup
        await cleanupEphemeralCloneIfNeeded();
        return this.updateStatus(candidate.id, {
          status: fastErrorReason ? 'ERROR' : timedOut ? 'TIMEOUT' : 'CANCELED',
          message: fastErrorReason
            ? `Worker #${workerId}: Fast-abort (${fastErrorReason}) — langsung ganti IP & akun baru!`
            : timedOut
              ? `Worker #${workerId}: Batas waktu ${timeoutSec} detik habis (${candidate.candidate_username}) — browser ditutup.`
              : `Worker #${workerId}: ${isCamoufox ? 'Camoufox' : 'Firefox'} ditutup / dihentikan sebelum selesai (${candidate.candidate_username}).`,
        });
      }

      const mutatedUsername = this.consumeMutatedWorkerUsername(workerId, candidate.id);
      if (isCamoufox && !compatCapturedThisRun) {
        captureCamoufoxCompatibilityIni(
          profileDirToUse,
          camoufoxBundle?.executablePath || resolvedExecPath!,
          this.getProfilesRootDir()
        );
      }
      // Tutup browser SEGERA secara paralel dengan verifikasi username Roblox agar /home langsung berhenti
      // menyedot proxy, RAM ~450 MB segera bebas, dan menghemat ~500ms per akun berhasil!
      const handleToClose = launchedHandle;
      launchedHandle = null;
      this.activeManualFirefoxHandles.delete(workerId);
      const [authInfo] = await Promise.all([
        this.fetchAuthenticatedRobloxUser(cookie, bridge?.url),
        handleToClose
          ? closeFirefoxManualInstance({
            profileDir: profileDirToUse,
            spawnedPid: handleToClose.pid,
            usedIsolatedInstance: handleToClose.usedIsolatedInstance,
            wasMainProfileLockedBeforeLaunch: handleToClose.wasMainProfileLockedBeforeLaunch,
            processName: procName,
            headless: camoufoxHeadless,
          })
          : Promise.resolve(true),
      ]);
      const finalUsername = authInfo.name || mutatedUsername || candidate.candidate_username;
      const finalUserId = authInfo.id || this.generateFallbackRobloxUserId();
      const formattedLine = `${finalUsername}:${password}:${cookie}`;

      const confirmed = RegistrationService.confirmRegistration(candidate.id, {
        robloxUserId: finalUserId,
        robloxUsername: finalUsername,
        cookie,
        category: 'STANDARD',
        verificationStatus: 'VERIFIED',
        notes: `Registered manually via ${label} Worker #${workerId}`,
        tags: isCamoufox
          ? ['camoufox-manual', camoufoxHeadless ? 'headless' : 'headed', `worker-${workerId}`]
          : ['firefox-manual', `worker-${workerId}`],
        performedById,
      });

      this.appendExportFile(formattedLine);

      if (useSyncWorkerProfile && dataSaver) {
        await harvestSafeStaticCache2EntriesAsync(
          profileDirToUse,
          isCamoufox ? 'camoufox' : 'firefox'
        ).catch(() => 0);
      }
      // Clone sementara Firefox Utama maupun Camoufox langsung dihapus (tidak disimpan) setelah selesai
      await cleanupEphemeralCloneIfNeeded();

      return this.updateStatus(candidate.id, {
        status: 'COMPLETED',
        message: `Worker #${workerId}: Registrasi berhasil (${finalUsername})! Browser ditutup & clone dihapus — membuka sesi berikutnya...`,
        robloxUserId: finalUserId,
        robloxUsername: finalUsername,
        accountId: confirmed.account.id,
        formattedOutput: formattedLine,
      });
    } catch (err) {
      if (launchedHandle) {
        const closeTarget = launchedHandle;
        launchedHandle = null;
        this.activeManualFirefoxHandles.delete(workerId);
        await closeFirefoxManualInstance({
          profileDir: profileDirToUse,
          spawnedPid: closeTarget.pid,
          usedIsolatedInstance: closeTarget.usedIsolatedInstance,
          wasMainProfileLockedBeforeLaunch: closeTarget.wasMainProfileLockedBeforeLaunch,
          processName: procName,
          headless: camoufoxHeadless,
        }).catch(() => { });
      }
      return this.updateStatus(candidate.id, {
        status: 'ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      params.onDeadline?.(null);
      this.activeAutofillTargets.delete(workerId);
      this.activeManualFirefoxHandles.delete(workerId);
      await cleanupEphemeralCloneIfNeeded();
    }
  }

  /**
   * Executes registration using the user's installed Mozilla Firefox (via built-in Marionette protocol)
   * and either their Main Default Firefox Profile (`FIREFOX_MAIN`, without wiping history/extensions/other cookies)
   * or an isolated Firefox worker profile (`FIREFOX`).
   */
  private static async executeFirefoxMarionetteRegistration(params: {
    candidate: GeneratedAccountDataRecord;
    password: string;
    performedById: string | null;
    workerId: number;
    totalWorkers?: number;
    tileRect?: WindowRect | null;
    screenArea?: { width: number; height: number } | null;
    variant: 'CHROME' | 'EDGE' | 'FIREFOX' | 'FIREFOX_MAIN' | 'FIREFOX_MANUAL' | 'CHROMIUM';
    clearProfile: boolean;
    customFirefoxProfilePath?: string;
    cachedFirefoxInfo?: FirefoxProfileInfo;
    useMasterWarmProfile?: boolean;
    proxy: ParsedProxy | null;
    proxyDataSaver?: boolean;
    proxyBlockHeavyMedia?: boolean;
    proxyStaticBypassMode?: ProxyStaticBypassMode;
    proxyStaticBypassRules?: string;
    proxyDisableImages?: boolean;
    signupUrlMode?: RobloxSignupUrlMode;
    autoCloseOnTryAgain?: boolean;
    timeoutSeconds?: number;
    onDeadline?: (deadlineAt: number | null) => void;
    birthDay: string;
    birthMonth: string;
    birthYear: string;
    gender: 'MALE' | 'FEMALE' | 'RANDOM';
  }): Promise<AssistedSessionStatus> {
    const { candidate, password, performedById, workerId, variant, clearProfile, proxy } = params;
    const dataSaver = params.proxyDataSaver ?? true;
    const blockHeavyMedia = dataSaver ? (params.proxyBlockHeavyMedia ?? false) : false;
    const staticPolicy = normalizeStaticMediaPolicy({
      staticBypassMode: params.proxyStaticBypassMode,
      staticBypassRules: params.proxyStaticBypassRules,
      disableImages: params.proxyDisableImages,
    });
    let session: FirefoxMarionetteSession | null = null;

    const executablePath = detectInstalledFirefoxExecutable();
    if (!executablePath) {
      return this.updateStatus(candidate.id, {
        status: 'ERROR',
        message:
          'Mozilla Firefox utama tidak ditemukan di C:\\Program Files\\Mozilla Firefox\\firefox.exe.',
      });
    }

    let targetProfileDir: string;
    let effectiveVariantLabel: string;
    let bridge: LocalProxyBridge | null = null;
    let ephemeralFirefoxMainDir: string | null = null;

    try {
      if (variant === 'FIREFOX_MAIN') {
        const preferMaster = params.useMasterWarmProfile ?? true;
        cleanupStaleEphemeralFirefoxClones(
          this.getProfilesRootDir(),
          workerId,
          'firefox_main_sync_worker'
        );
        const prepared = prepareMainFirefoxProfileForWorker({
          workerId,
          profilesRootDir: this.getProfilesRootDir(),
          customProfilePath: params.customFirefoxProfilePath,
          forceCopy: true,
          useMasterProfile: preferMaster,
          fastReset: false,
          freshClone: true,
          ephemeralTag: crypto.randomBytes(4).toString('hex'),
        });
        targetProfileDir = prepared.profileDir;
        ephemeralFirefoxMainDir = prepared.profileDir;
        if (prepared.mode === 'SYNCED_MAIN') {
          this.cleanFirefoxWorkerRobloxTraces(targetProfileDir);
        }
        effectiveVariantLabel = prepared.usedMasterProfile
          ? 'FIREFOX UTAMA (Clone Baru dari Master)'
          : 'FIREFOX UTAMA (Clone Baru Profil Asli)';
      } else {
        targetProfileDir = this.prepareWorkerProfileDir('FIREFOX', workerId, clearProfile, dataSaver);
        effectiveVariantLabel = 'FIREFOX (Worker Terisolasi)';
      }

      // Gunakan LocalProxyBridge untuk autentikasi proxy, blokir bloat hemat kuota, & hitung byte
      let effectiveProxy = proxy;
      if (proxy) {
        bridge = await this.getOrStartWorkerBridge(workerId, proxy, {
          dataSaver,
          blockHeavyMedia,
          staticBypassMode: staticPolicy.staticBypassMode,
          staticBypassRules: staticPolicy.staticBypassRules,
        });
        if (bridge) {
          effectiveProxy = {
            server: bridge.url,
            display: proxy.display,
          };
        }
      }

      this.updateStatus(candidate.id, {
        candidateId: candidate.id,
        candidateUsername: candidate.candidate_username,
        workerId,
        browserVariant: effectiveVariantLabel,
        profileDir: targetProfileDir,
        proxyUsed: proxy ? proxy.display : null,
        status: 'LAUNCHING',
        message: `Worker #${workerId} [${effectiveVariantLabel}]: Membuka Mozilla Firefox (${targetProfileDir})...`,
      });

      session = await FirefoxMarionetteSession.launch({
        executablePath,
        profileDir: targetProfileDir,
        proxy: effectiveProxy,
        dataSaver,
        tileRect: params.tileRect ?? null,
      });
      this.activeMarionetteSessions.set(candidate.id, session);

      await session.navigate(resolveRobloxSignupUrl(params.signupUrlMode));

      // In FIREFOX_MAIN mode, ONLY clear Roblox auth cookies so non-Roblox sites remain logged in
      if (variant === 'FIREFOX_MAIN') {
        const hadRobloxLogin = await session.clearRobloxAuthCookiesOnly().catch(() => false);
        if (hadRobloxLogin) {
          await session.navigate(resolveRobloxSignupUrl(params.signupUrlMode));
        }
      } else if (clearProfile) {
        await session.deleteAllCookies().catch(() => { });
        await session.navigate(resolveRobloxSignupUrl(params.signupUrlMode));
      }

      const fillPayload = this.normalizeSignupPayload({
        birthMonth: params.birthMonth,
        birthDay: params.birthDay,
        birthYear: params.birthYear,
        username: candidate.candidate_username,
        gender: params.gender,
        password,
      });
      const autofillRes = await runRobloxAutofillInMarionette(session, fillPayload).catch(() => null);
      const effectiveFillUsername = autofillRes?.finalUsername || candidate.candidate_username;

      this.updateStatus(candidate.id, {
        browserVariant: effectiveVariantLabel,
        profileDir: targetProfileDir,
        status: 'FORM_FILLED_WAITING_HUMAN',
        message: autofillRes?.ok
          ? `Worker #${workerId} [${effectiveVariantLabel}]: Formulir (${effectiveFillUsername}) terisi otomatis di Mozilla Firefox Utama. Menunggu pendaftaran selesai...`
          : `Worker #${workerId} [${effectiveVariantLabel}]: Mozilla Firefox Utama siap (${effectiveFillUsername}). Menunggu pendaftaran selesai...`,
      });

      // 5. Poll cookies via Marionette without touching the DOM until .ROBLOSECURITY appears
      const timeoutSec = params.timeoutSeconds !== undefined ? Math.max(0, params.timeoutSeconds) : 120;
      const timeoutMs = timeoutSec > 0 ? timeoutSec * 1000 : 60 * 60 * 1000;
      const deadline = Date.now() + timeoutMs;
      params.onDeadline?.(timeoutSec > 0 ? deadline : null);

      let roblosecurityCookie: string | null = null;
      let detectedUserId: string | null = null;
      let detectedUsername: string | null = null;
      let timedOut = false;

      while (!this.stopRequested) {
        if (Date.now() >= deadline) {
          timedOut = true;
          break;
        }
        const windowOpen = await session.isWindowOpen();
        if (!windowOpen) break;

        const cookies = await session.getCookies().catch(() => []);
        const authCookie = cookies.find(
          (c) => c.name === '.ROBLOSECURITY' && c.value && c.value.length > 20
        );

        if (authCookie && this.claimFreshCapturedCookie(authCookie.value)) {
          roblosecurityCookie = authCookie.value;

          // Pastikan redirect ke roblox.com/home selesai sebelum menutup browser
          const homeDeadline = Date.now() + 6000;
          while (Date.now() < homeDeadline && !this.stopRequested) {
            const curUrl = await session
              .executeScript<string>(`return location.href || '';`)
              .catch(() => '');
            if (curUrl.toLowerCase().includes('/home')) break;
            await new Promise((r) => setTimeout(r, 350));
          }

          const metaInfo = await session
            .executeScript<{ id: string | null; name: string | null }>(
              `
              const meta = document.querySelector('meta[name="user-data"]');
              return {
                id: meta ? meta.getAttribute('data-userid') : null,
                name: meta ? meta.getAttribute('data-name') : null,
              };
              `
            )
            .catch(() => ({ id: null, name: null }));

          detectedUserId = metaInfo?.id || null;
          detectedUsername = metaInfo?.name || null;
          if (!detectedUserId) {
            const authInfo = await this.fetchAuthenticatedRobloxUser(roblosecurityCookie, effectiveProxy?.server);
            detectedUserId = authInfo.id;
            detectedUsername = detectedUsername || authInfo.name;
          }
          detectedUserId = detectedUserId || this.generateFallbackRobloxUserId();
          detectedUsername = detectedUsername || effectiveFillUsername;
          break;
        }

        await new Promise((r) => setTimeout(r, 1200));
      }

      params.onDeadline?.(null);

      if (!roblosecurityCookie) {
        await session.close().catch(() => { });
        session = null;
        return this.updateStatus(candidate.id, {
          status: timedOut ? 'TIMEOUT' : 'CANCELED',
          message: timedOut
            ? `Worker #${workerId}: Melewati batas waktu ${timeoutSec} detik — Mozilla Firefox ditutup otomatis.`
            : `Worker #${workerId}: Mozilla Firefox ditutup sebelum pendaftaran selesai.`,
        });
      }

      const finalUsername = detectedUsername || candidate.candidate_username;
      const finalUserId = detectedUserId || this.generateFallbackRobloxUserId();
      const formattedLine = `${finalUsername}:${password}:${roblosecurityCookie}`;

      const confirmed = RegistrationService.confirmRegistration(candidate.id, {
        robloxUserId: finalUserId,
        robloxUsername: finalUsername,
        cookie: roblosecurityCookie,
        category: 'STANDARD',
        verificationStatus: 'VERIFIED',
        notes: `Registered via ${effectiveVariantLabel} Worker #${workerId}${proxy ? ` (Proxy: ${proxy.display})` : ''
          }`,
        tags: ['firefox-main', `worker-${workerId}`, proxy ? 'proxy' : 'direct'],
        performedById,
      });

      this.appendExportFile(formattedLine);

      await session.close().catch(() => { });
      session = null;

      return this.updateStatus(candidate.id, {
        status: 'COMPLETED',
        message: `Worker #${workerId} [${effectiveVariantLabel}]: Berhasil terdaftar & disimpan (${finalUsername})`,
        robloxUserId: finalUserId,
        robloxUsername: finalUsername,
        accountId: confirmed.account.id,
        formattedOutput: formattedLine,
      });
    } catch (err) {
      if (session) {
        await session.close().catch(() => { });
        session = null;
      }
      return this.updateStatus(candidate.id, {
        status: 'ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      params.onDeadline?.(null);
      if (session) {
        await session.close().catch(() => { });
        session = null;
      }
      this.activeMarionetteSessions.delete(candidate.id);
      if (ephemeralFirefoxMainDir) {
        await removeEphemeralFirefoxCloneDir(
          ephemeralFirefoxMainDir,
          this.getProfilesRootDir()
        ).catch(() => false);
        ephemeralFirefoxMainDir = null;
      }
      if (bridge && !this.batchState.running) {
        bridge.close();
        this.persistentManualBridges.delete(workerId);
      }
    }
  }

  public static appendExportFile(formattedLine: string): void {
    const cleanLine = String(formattedLine || '').trim();
    if (!cleanLine) return;

    const lineHash = CredentialVault.computeCookieHash(cleanLine);
    if (this.writtenExportLineHashes.has(lineHash)) return;

    const idx1 = cleanLine.indexOf(':');
    let cookieHash: string | null = null;
    if (idx1 !== -1) {
      const rest = cleanLine.slice(idx1 + 1);
      const idx2 = rest.indexOf(':');
      if (idx2 !== -1) {
        const cookiePart = rest.slice(idx2 + 1).trim();
        if (cookiePart.length > 20) {
          cookieHash = CredentialVault.computeCookieHash(cookiePart);
          if (this.writtenExportCookieHashes.has(cookieHash)) return;
        }
      }
    }

    if (this.writtenExportLineHashes.size >= 50000) {
      this.writtenExportLineHashes.clear();
      this.writtenExportCookieHashes.clear();
    }
    this.writtenExportLineHashes.add(lineHash);
    if (cookieHash) {
      this.writtenExportCookieHashes.add(cookieHash);
    }

    this.exportFileQueue = this.exportFileQueue
      .then(async () => {
        const dir = path.resolve(process.cwd(), 'data');
        await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
        const filePath = path.join(dir, 'registered_accounts.txt');
        await fs.promises.appendFile(filePath, `${cleanLine}\n`, { encoding: 'utf8', mode: 0o600 });
      })
      .catch(() => {
        // ignore fs errors in test environments
      });
  }
}
