export interface UserInfo {
  id: string;
  username: string;
  email: string;
  role: 'ADMIN' | 'OPERATOR' | 'VIEWER';
}

export interface GeneratedCandidate {
  id: string;
  jobId: string | null;
  candidateUsername: string;
  prefix: string | null;
  suffix: string | null;
  length: number;
  credentialId: string | null;
  credentialFingerprint: string | null;
  validationStatus: 'VALID' | 'INVALID';
  validationErrors: string[];
  registrationState: string;
  accountId: string | null;
  attemptCount: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RegistrationJob {
  id: string;
  name: string;
  status: 'PENDING' | 'PROCESSING' | 'PAUSED' | 'COMPLETED' | 'FAILED' | 'VERIFICATION_REQUIRED' | 'CANCELED';
  totalCount: number;
  processedCount: number;
  completedCount: number;
  failedCount: number;
  verificationRequiredCount: number;
  progressPercent: number;
  config: Record<string, unknown>;
  errorMessage: string | null;
  startedAt: string | null;
  pausedAt: string | null;
  completedAt: string | null;
  canceledAt: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  candidates?: GeneratedCandidate[];
}

export interface AccountItem {
  id: string;
  robloxUsername: string;
  robloxUserId: string | null;
  credentialId: string | null;
  hasVaultCredential: boolean;
  credentialMetadata: {
    id: string;
    keyVersion: number;
    algorithm: string;
    secretType: string;
    fingerprintSha256: string;
    rotatedAt: string | null;
    createdAt: string;
    updatedAt: string;
  } | null;
  category: string;
  registrationStatus: 'REGISTERED' | 'PENDING_CONFIRMATION' | 'SUSPENDED' | 'ARCHIVED';
  verificationStatus: 'UNVERIFIED' | 'VERIFICATION_REQUIRED' | 'VERIFIED';
  notes: string | null;
  tags: string[];
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupervisedChecklistPackage {
  candidateId: string;
  jobId: string | null;
  referenceCode: string;
  candidateUsername: string;
  generatedPasswordForHumanCopy: string | null;
  credentialFingerprint: string | null;
  officialRegistrationUrl: string;
  registrationState: string;
  checklist: Array<{
    step: number;
    title: string;
    description: string;
    required: boolean;
  }>;
}

export interface RegistrationEventItem {
  id: string;
  candidateId: string;
  candidateUsername: string | null;
  accountId: string | null;
  jobId: string | null;
  eventType: string;
  statusBefore: string | null;
  statusAfter: string;
  robloxUserId: string | null;
  robloxUsername: string | null;
  notes: string | null;
  performedById: string | null;
  performedByUsername: string | null;
  createdAt: string;
}

export interface ActivityLogItem {
  id: string;
  userId: string | null;
  username: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
}

export interface PaginatedMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AssistedSessionStatus {
  candidateId: string;
  candidateUsername: string;
  workerId?: number;
  proxyUsed?: string | null;
  status:
    | 'LAUNCHING'
    | 'FORM_FILLED_WAITING_HUMAN'
    | 'CAPTURED_SAVING'
    | 'COMPLETED'
    | 'CANCELED'
    | 'ERROR';
  message: string;
  robloxUserId: string | null;
  robloxUsername: string | null;
  accountId: string | null;
  formattedOutput: string | null;
  startedAt: string;
  updatedAt: string;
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

export interface PurBrowserProfileSummary {
  id: string;
  name: string;
  group: string | null;
  serialNumber: number | null;
}

export interface PurBrowserStatusInfo {
  reachable: boolean;
  running: boolean;
  apiBaseUrl: string;
  version: string | null;
  installedCores: string[];
  profileCount: number | null;
  profiles?: PurBrowserProfileSummary[];
  error: string | null;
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
  bundledExtensionsReady?: boolean;
  builtInAutofillReady?: boolean;
  omoApiKeyConfigured?: boolean;
  omoApiKeyHint?: string | null;
  updatedAt: string | null;
}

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

export type ChromeManualAutofillMode = 'RAGE_ADAPTED' | 'MAIN_CHROME_RAW' | 'RAGE_ADAPTED_CLOSE';

export interface ChromeExtensionInfo {
  userDataDir: string | null;
  sourceProfileDir: string | null;
  customExtensionsDir: string;
  extensions: Array<{
    id: string;
    name: string;
    version: string;
    path: string;
    source: 'CHROME_PROFILE' | 'CHROME_UNPACKED' | 'CUSTOM_DIR';
  }>;
  runtime?: ChromeRuntimeStatus;
  chromeMainExtensionDir?: string;
  chromeMainWebhookUrl?: string;
  templateProfile?: {
    exists: boolean;
    templateDir: string;
    developerMode: boolean;
    isV10: boolean;
    extensionCount: number;
    unpackedCount: number;
  };
  edgeUserDataDir?: string | null;
  edgeSourceProfileDir?: string | null;
  edgeExtensions?: Array<{
    id: string;
    name: string;
    version: string;
    path: string;
    source: 'CHROME_PROFILE' | 'CHROME_UNPACKED' | 'CUSTOM_DIR';
  }>;
  edgeTemplateProfile?: {
    exists: boolean;
    templateDir: string;
    developerMode: boolean;
    isV10: boolean;
    extensionCount: number;
    unpackedCount: number;
  };
}

export interface CustomFirefoxExtensionsInfo {
  dir: string;
  extensions: Array<{
    fileName: string;
    id: string;
    name: string;
    version: string;
    path: string;
  }>;
}

export interface FirefoxProfileInfo {
  executablePath: string | null;
  mainProfileDir: string | null;
  isMainProfileLocked: boolean;
  configuredProxyHint?: string | null;
  profiles: Array<{
    name: string;
    path: string;
    isDefault: boolean;
    hasData?: boolean;
  }>;
  masterProfile?: MasterFirefoxProfileStatus;
  camoufox?: CamoufoxStatus;
  fingerprintChromium?: FingerprintChromiumStatus;
  customExtensions?: CustomFirefoxExtensionsInfo;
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

export type ProxyDistributionMode = 'WORKER_GROUP' | 'RANDOM';
export type ProxyStickyMode = 'SESSION_ID' | 'STICKY_PORT';
export type ProxyStaticBypassMode = 'OFF' | 'AUTO' | 'MANUAL' | 'DATA_SAVER';
export type RobloxSignupUrlMode = 'ROOT' | 'CREATE_ACCOUNT';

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
  workers: WorkerSlotStatus[];
  registeredLines: string[];
  registeredLinesTotal?: number;
  startedAt: string | null;
  updatedAt: string | null;
  proxyTotalBytes?: number;
  proxyTotalBlockedRequests?: number;
  proxyTopHosts?: Array<{ host: string; bytes: number }>;
}

export interface DiscordStockStatus {
  enabled: boolean;
  intervalMinutes: number;
  lastDepositAt: string | null;
  nextDepositAt: string | null;
  lastDepositedCount: number;
  lastBotSyncedCount: number;
  totalDepositedCount: number;
  availableInVault: number;
  totalInDiscordStock: number;
  syncedToBotCount: number;
  pendingBotSyncCount: number;
  botDbFound: boolean;
  botDbPath: string;
  remoteSyncUrl: string;
  hasRemoteSyncSecret: boolean;
  vpsLabel: string;
  lastSyncError: string | null;
  syncMode: 'REMOTE_HTTP' | 'LOCAL_SQLITE' | 'DISCONNECTED';
}

export interface DiscordStockItem {
  id: string;
  sourceAccountId: string | null;
  robloxUsername: string;
  robloxUserId: string | null;
  sourceMode: 'AUTO_20M' | 'MANUAL';
  discordBotSynced: boolean;
  discordBotSyncedAt: string | null;
  depositedAt: string;
  hasCredential: boolean;
}

export type AccountHistoryDisposition =
  | 'SOLD'
  | 'REPLACE'
  | 'TAKEN_VAULT'
  | 'TAKEN_DISCORD'
  | 'CLEARED'
  | 'DELETED';

export type AccountHistorySource = 'BOT_DISCORD' | 'DISCORD_STOCK' | 'ACCOUNTS_VAULT';

export interface AccountHistoryItem {
  id: string;
  robloxUsername: string;
  robloxUserId: string | null;
  disposition: AccountHistoryDisposition;
  source: AccountHistorySource;
  recipient: string | null;
  actor: string | null;
  notes: string | null;
  occurredAt: string;
  hasCredential: boolean;
}

export interface AccountHistorySummary {
  total: number;
  soldCount: number;
  replaceCount: number;
  takenVaultCount: number;
  takenDiscordCount: number;
  clearedCount: number;
  deletedCount: number;
}

export interface VaultHubSyncStatus {
  nodeId: string;
  enabled: boolean;
  allowRemoteControl: boolean;
  hubUrl: string;
  hasHubSecret: boolean;
  receiveSecret: string | null;
  vpsLabel: string;
  deleteLocalAfterPush: boolean;
  pendingPushCount: number;
  pushedSyncedCount: number;
  totalPushedCount: number;
  lastPushAt: string | null;
  lastPushCount: number;
  lastPushError: string | null;
  totalReceivedCount: number;
  lastReceivedAt: string | null;
  activeVaultCount: number;
}

export interface RemoteWorkerNode {
  nodeId: string;
  vpsLabel: string;
  allowRemoteControl: boolean;
  online: boolean;
  lastSeenAt: string;
  hostname: string;
  platform: string;
  batchState: BatchRunState | null;
  firefoxProfileInfo: FirefoxProfileInfo | null;
  proxyConfig: {
    configured: boolean;
    useProxy: boolean;
    proxyText: string;
  } | null;
  discordAutoDepositEnabled: boolean;
  watched: boolean;
}

export type WsrbLineFormat = 'USER_PASS_COOKIE' | 'USER_COOKIE' | 'COOKIE_ONLY';
export type WsrbProxyMode = 'auto' | 'none';
export type WsrbPushOrder = 'oldest' | 'newest';

export interface WsrbFolderSummary {
  id: number;
  name: string;
  kind: string;
  game: string | null;
  accountCount: number;
  runningCount: number;
  waitingCount: number;
}

export interface WsrbAccountLimitInfo {
  current?: number;
  limit?: number;
  remaining?: number;
}

export interface WsrbSyncStatus {
  enabled: boolean;
  apiBaseUrl: string;
  hasApiKey: boolean;
  apiKeyHint: string | null;
  folderId: number | null;
  folderName: string | null;
  folderKind: string | null;
  intervalMinutes: number;
  maxAccountsPerRun: number;
  lineFormat: WsrbLineFormat;
  proxyMode: WsrbProxyMode;
  startOnImport: boolean;
  order: WsrbPushOrder;
  deleteLocalAfterPush: boolean;
  pendingVaultCount: number;
  pushInFlight: boolean;
  nextRunAt: string | null;
  lastPushAt: string | null;
  lastPushAdded: number;
  lastPushDuplicates: number;
  lastPushRejected: number;
  lastPushWaiting: number;
  lastPushDeleted: number;
  totalPushedCount: number;
  lastPushError: string | null;
  lastRejectedReason: string | null;
}

class ApiClient {
  private csrfToken: string | null = null;

  public setCsrfToken(token: string | null) {
    this.csrfToken = token;
  }

  public async request<T>(
    path: string,
    options: RequestInit = {}
  ): Promise<{ data: T; meta?: PaginatedMeta }> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...((options.headers as Record<string, string>) ?? {}),
    };

    if (this.csrfToken) {
      headers['X-CSRF-Token'] = this.csrfToken;
    }

    const res = await fetch(`/api/v1${path}`, {
      ...options,
      credentials: 'include',
      headers,
    });

    const rawText = await res.text();
    let json: any = null;
    try {
      json = rawText ? JSON.parse(rawText) : null;
    } catch {
      const snippet = rawText.trim().slice(0, 40).toLowerCase();
      if (snippet.startsWith('<!doctype') || snippet.startsWith('<html')) {
        if (res.status === 530 || res.status === 502 || res.status === 504) {
          throw new Error(
            `Koneksi Cloudflare Tunnel terputus atau link trycloudflare.com sudah kadaluarsa (HTTP ${res.status}). Pastikan START-RAGE-REMOTE.bat masih berjalan di VPS lalu buka link https://...trycloudflare.com yang terbaru.`
          );
        }
        throw new Error(
          `Endpoint API mengembalikan halaman HTML (HTTP ${res.status}). Kemungkinan server backend masih menjalankan versi lama—silakan restart server RAGE.`
        );
      }
      throw new Error(`Respons server bukan JSON valid (HTTP ${res.status}).`);
    }

    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || `HTTP Error ${res.status}`);
    }

    return {
      data: json.data as T,
      meta: json.meta as PaginatedMeta | undefined,
    };
  }
}

export const api = new ApiClient();
