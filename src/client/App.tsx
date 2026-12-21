import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Shield } from 'lucide-react';
import {
  api,
  UserInfo,
  GeneratedCandidate,
  RegistrationJob,
  AccountItem,
  SupervisedChecklistPackage,
  RegistrationEventItem,
  ActivityLogItem,
  PaginatedMeta,
  AssistedSessionStatus,
  BatchRunState,
  BrowserVariant,
  CamoufoxStatus,
  FingerprintChromiumStatus,
  ProxyDistributionMode,
  ProxyStaticBypassMode,
  ProxyStickyMode,
  RobloxSignupUrlMode,
  PurBrowserStatusInfo,
  ChromeExtensionInfo,
  FirefoxProfileInfo,
  DiscordStockStatus,
  DiscordStockItem,
  AccountHistoryItem,
  AccountHistorySummary,
  VaultHubSyncStatus,
  RemoteWorkerNode,
  WsrbAccountLimitInfo,
  WsrbFolderSummary,
  WsrbLineFormat,
  WsrbProxyMode,
  WsrbPushOrder,
  WsrbSyncStatus,
} from './api.js';
import {
  ActiveTab,
  BirthGender,
  STORAGE_CFG_KEY,
  ToastMessage,
  WindowSplitMode,
  downloadExportFile,
  loadSavedUiCfg,
} from './components/types.js';
import { LoginView } from './components/LoginView.js';
import { SidebarLayout } from './components/SidebarLayout.js';
import { GeneratorWorkspace } from './components/GeneratorWorkspace.js';
import { JobsView } from './components/JobsView.js';
import { AccountsView } from './components/AccountsView.js';
import { DiscordStockView } from './components/DiscordStockView.js';
import { AccountHistoryView } from './components/AccountHistoryView.js';
import {
  BulkDeleteResultDTO,
  BulkImportResultDTO,
  BulkToolsView,
} from './components/BulkToolsView.js';
import { LogsView } from './components/LogsView.js';
import { SettingsView } from './components/SettingsView.js';
import { Modals } from './components/Modals.js';

export function App() {
  const [savedCfg] = useState<Record<string, any>>(() => loadSavedUiCfg());
  const isLocalAccess =
    typeof window !== 'undefined' &&
    /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(window.location.hostname);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loginUsername, setLoginUsername] = useState(isLocalAccess ? 'admin' : '');
  const [loginPassword, setLoginPassword] = useState(
    isLocalAccess ? 'Admin@RobloxEngine2026!' : ''
  );
  const [loginError, setLoginError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('generator');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [discordStockStatus, setDiscordStockStatus] = useState<DiscordStockStatus | null>(null);
  const [discordStockItems, setDiscordStockItems] = useState<DiscordStockItem[]>([]);
  const [discordStockMeta, setDiscordStockMeta] = useState<PaginatedMeta>({
    total: 0,
    page: 1,
    limit: 25,
    totalPages: 1,
  });
  const [discordStockSearch, setDiscordStockSearch] = useState('');
  const [discordStockSyncFilter, setDiscordStockSyncFilter] = useState<'ALL' | 'SYNCED' | 'PENDING'>('ALL');
  const [discordStockBusy, setDiscordStockBusy] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Generator & Multi-Worker Configuration (persisted in localStorage)
  const [genQuantity, setGenQuantity] = useState<number>(() => Number(savedCfg.genQuantity) || 5);
  const [genPrefix, setGenPrefix] = useState<string>(() => savedCfg.genPrefix ?? '');
  const [genSuffix] = useState('');
  const [genLength, setGenLength] = useState<number>(() => Number(savedCfg.genLength) || 12);
  const [genPasswordPrefix, setGenPasswordPrefix] = useState<string>(
    () => savedCfg.genPasswordPrefix ?? 'Pass'
  );
  const [genPasswordLength, setGenPasswordLength] = useState<number>(
    () => Number(savedCfg.genPasswordLength) || 16
  );
  const [birthDay, setBirthDay] = useState<string>(() => savedCfg.birthDay ?? 'RANDOM');
  const [birthMonth, setBirthMonth] = useState<string>(() => savedCfg.birthMonth ?? 'RANDOM');
  const [birthYear, setBirthYear] = useState<string>(() => savedCfg.birthYear ?? '2001');
  const [gender, setGender] = useState<BirthGender>(() => savedCfg.gender ?? 'RANDOM');
  const [workerCount, setWorkerCount] = useState<number>(() => Number(savedCfg.workerCount) || 1);
  const [browserVariant, setBrowserVariant] = useState<BrowserVariant>(
    () => (savedCfg.browserVariant as BrowserVariant) || 'FIREFOX_MANUAL'
  );
  const [clearProfileBeforeRun, setClearProfileBeforeRun] = useState(true);
  const [firefoxProfileInfo, setFirefoxProfileInfo] = useState<FirefoxProfileInfo | null>(null);
  const [customFirefoxProfilePath, setCustomFirefoxProfilePath] = useState<string>(
    () => savedCfg.customFirefoxProfilePath ?? ''
  );
  const [useMasterWarmProfile, setUseMasterWarmProfile] = useState<boolean>(
    () => savedCfg.useMasterWarmProfile ?? true
  );
  const [camoufoxUseGeoIp, setCamoufoxUseGeoIp] = useState<boolean>(
    () => savedCfg.camoufoxUseGeoIp ?? true
  );
  const [camoufoxHeadless, setCamoufoxHeadless] = useState<boolean>(
    () => Boolean(savedCfg.camoufoxHeadless)
  );
  const [fingerprintChromiumUseGeoIp, setFingerprintChromiumUseGeoIp] = useState<boolean>(
    () => savedCfg.fingerprintChromiumUseGeoIp ?? true
  );
  const [fingerprintChromiumHeadless, setFingerprintChromiumHeadless] = useState<boolean>(
    () => Boolean(savedCfg.fingerprintChromiumHeadless)
  );
  const [installingFingerprintChromium, setInstallingFingerprintChromium] = useState(false);
  const [chromeFingerprintUseGeoIp, setChromeFingerprintUseGeoIp] = useState<boolean>(
    () => savedCfg.chromeFingerprintUseGeoIp ?? true
  );
  const [chromeFingerprintHeadless, setChromeFingerprintHeadless] = useState<boolean>(
    () => Boolean(savedCfg.chromeFingerprintHeadless)
  );
  const [chromeFingerprintCompactApp, setChromeFingerprintCompactApp] = useState<boolean>(
    () => savedCfg.chromeFingerprintCompactApp ?? true
  );
  const [chromeManualAutofillMode, setChromeManualAutofillMode] = useState<
    'RAGE_ADAPTED' | 'MAIN_CHROME_RAW' | 'RAGE_ADAPTED_CLOSE'
  >(() =>
    savedCfg.chromeManualAutofillMode === 'MAIN_CHROME_RAW'
      ? 'MAIN_CHROME_RAW'
      : savedCfg.chromeManualAutofillMode === 'RAGE_ADAPTED_CLOSE'
        ? 'RAGE_ADAPTED_CLOSE'
        : 'RAGE_ADAPTED'
  );
  const [chromeManualNoDebugPort, setChromeManualNoDebugPort] = useState<boolean>(
    () => Boolean(savedCfg.chromeManualNoDebugPort)
  );
  const [purBrowserApiUrl, setPurBrowserApiUrl] = useState<string>(
    () => savedCfg.purBrowserApiUrl || 'http://127.0.0.1:50325'
  );
  const [purBrowserProfileId, setPurBrowserProfileId] = useState<string>(
    () => savedCfg.purBrowserProfileId || ''
  );
  const [purBrowserApiToken, setPurBrowserApiToken] = useState<string>('');
  const [purBrowserStatus, setPurBrowserStatus] = useState<PurBrowserStatusInfo | null>(null);
  const [checkingPurBrowser, setCheckingPurBrowser] = useState(false);
  const [installingCamoufox, setInstallingCamoufox] = useState(false);
  const [openingCamoufoxSetup, setOpeningCamoufoxSetup] = useState(false);
  const [camoufoxOmoApiKey, setCamoufoxOmoApiKey] = useState('');
  const [injectingCamoufoxOmoKey, setInjectingCamoufoxOmoKey] = useState(false);
  const [syncingMasterProfile, setSyncingMasterProfile] = useState(false);
  const [resettingWorkerProfiles, setResettingWorkerProfiles] = useState(false);
  const [chromeExtInfo, setChromeExtInfo] = useState<ChromeExtensionInfo | null>(null);
  const [syncingChromeExt, setSyncingChromeExt] = useState(false);
  const [manualBookmarkletHref, setManualBookmarkletHref] = useState('');
  const [manualUserscriptUrl, setManualUserscriptUrl] = useState('');
  const [useProxy, setUseProxy] = useState<boolean>(() => Boolean(savedCfg.useProxy));
  const [proxyText, setProxyText] = useState<string>(() => savedCfg.proxyText ?? '');
  const [proxyDataSaver, setProxyDataSaver] = useState<boolean>(
    () => savedCfg.proxyDataSaver ?? true
  );
  const [proxyBlockHeavyMedia, setProxyBlockHeavyMedia] = useState<boolean>(() =>
    savedCfg.proxyBlockHeavyMediaMigrated ? Boolean(savedCfg.proxyBlockHeavyMedia) : false
  );
  const [proxyStaticBypassMode, setProxyStaticBypassMode] = useState<ProxyStaticBypassMode>(() =>
    savedCfg.proxyStaticBypassMode === 'AUTO' ||
    savedCfg.proxyStaticBypassMode === 'MANUAL' ||
    savedCfg.proxyStaticBypassMode === 'DATA_SAVER'
      ? savedCfg.proxyStaticBypassMode
      : 'OFF'
  );
  const [proxyStaticBypassRules, setProxyStaticBypassRules] = useState<string>(
    () =>
      typeof savedCfg.proxyStaticBypassRules === 'string'
        ? savedCfg.proxyStaticBypassRules
        : '.png;.jpg;.webp;.mp4'
  );
  const [proxyDisableImages, setProxyDisableImages] = useState<boolean>(() =>
    Boolean(savedCfg.proxyDisableImages)
  );
  const [signupUrlMode, setSignupUrlMode] = useState<RobloxSignupUrlMode>(() =>
    savedCfg.signupUrlMode === 'CREATE_ACCOUNT' ? 'CREATE_ACCOUNT' : 'ROOT'
  );
  const [autoCloseOnTryAgain, setAutoCloseOnTryAgain] = useState<boolean>(
    () => savedCfg.autoCloseOnTryAgain ?? true
  );
  const [proxyOneAccountOneSticky, setProxyOneAccountOneSticky] = useState<boolean>(
    () => savedCfg.proxyOneAccountOneSticky ?? true
  );
  const [proxyStickyMode, setProxyStickyMode] = useState<ProxyStickyMode>(() =>
    savedCfg.proxyStickyMode === 'STICKY_PORT' ? 'STICKY_PORT' : 'SESSION_ID'
  );
  const [proxyDistributionMode, setProxyDistributionMode] = useState<ProxyDistributionMode>(
    () => (savedCfg.proxyDistributionMode === 'RANDOM' ? 'RANDOM' : 'WORKER_GROUP')
  );
  const [autoSplitWindow, setAutoSplitWindow] = useState<boolean>(
    () => savedCfg.autoSplitWindow ?? true
  );
  const [windowSplitMode, setWindowSplitMode] = useState<WindowSplitMode>(
    () => (savedCfg.windowSplitMode as WindowSplitMode) || 'AUTO'
  );
  const [workerTimeoutSeconds, setWorkerTimeoutSeconds] = useState<number>(() =>
    savedCfg.workerTimeoutSeconds !== undefined ? Number(savedCfg.workerTimeoutSeconds) : 120
  );
  const [genIncludeSymbols] = useState(true);
  const [genCreateJob] = useState(true);
  const [genJobName] = useState('');
  const [genLoading, setGenLoading] = useState(false);
  const [batchState, setBatchState] = useState<BatchRunState | null>(null);

  const [candidates, setCandidates] = useState<GeneratedCandidate[]>([]);
  const [candidatesMeta, setCandidatesMeta] = useState<PaginatedMeta>({
    total: 0,
    page: 1,
    limit: 50,
    totalPages: 1,
  });
  const [candidateSearch, setCandidateSearch] = useState('');
  const [candidateStateFilter, setCandidateStateFilter] = useState('');

  // Jobs state
  const [jobs, setJobs] = useState<RegistrationJob[]>([]);
  const [jobsMeta, setJobsMeta] = useState<PaginatedMeta>({
    total: 0,
    page: 1,
    limit: 50,
    totalPages: 1,
  });
  const [selectedJob, setSelectedJob] = useState<RegistrationJob | null>(null);

  // Supervised Registration Drawer & Modals state
  const [supervisedPkg, setSupervisedPkg] = useState<SupervisedChecklistPackage | null>(null);
  const [confirmRobloxUserId, setConfirmRobloxUserId] = useState('');
  const [confirmRobloxUsername, setConfirmRobloxUsername] = useState('');
  const [confirmCookie, setConfirmCookie] = useState('');
  const [confirmCategory, setConfirmCategory] = useState('STANDARD');
  const [confirmNotes, setConfirmNotes] = useState('');
  const [showVaultPassword, setShowVaultPassword] = useState(false);
  const [assistedSession, setAssistedSession] = useState<AssistedSessionStatus | null>(null);
  const [exportModalText, setExportModalText] = useState<string | null>(null);
  const [takingAccounts, setTakingAccounts] = useState(false);
  const [vaultHubStatus, setVaultHubStatus] = useState<VaultHubSyncStatus | null>(null);
  const [vaultHubBusy, setVaultHubBusy] = useState(false);
  const [wsrbSyncStatus, setWsrbSyncStatus] = useState<WsrbSyncStatus | null>(null);
  const [wsrbFolders, setWsrbFolders] = useState<WsrbFolderSummary[]>([]);
  const [wsrbAccountLimit, setWsrbAccountLimit] = useState<WsrbAccountLimitInfo | null>(null);
  const [wsrbBusy, setWsrbBusy] = useState(false);
  const [remoteVpsNodes, setRemoteVpsNodes] = useState<RemoteWorkerNode[]>([]);
  const [targetVpsNodeId, setTargetVpsNodeId] = useState<string>('LOCAL');
  const [remoteProxyDrafts, setRemoteProxyDrafts] = useState<
    Record<string, { useProxy: boolean; proxyText: string; dirty?: boolean }>
  >({});
  const [remoteCustomProfilePaths, setRemoteCustomProfilePaths] = useState<Record<string, string>>({});

  // Accounts state
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [accPageSize, setAccPageSize] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('rage_accounts_page_size'));
      if ([50, 100, 200, 500, 1000].includes(saved)) return saved;
    } catch {
      // ignore storage error
    }
    return 100;
  });
  const [accountsMeta, setAccountsMeta] = useState<PaginatedMeta>({
    total: 0,
    page: 1,
    limit: 100,
    totalPages: 1,
  });
  const [accSearch, setAccSearch] = useState('');
  const [accCategoryFilter, setAccCategoryFilter] = useState('');
  const [accRegStatusFilter, setAccRegStatusFilter] = useState('');
  const [accVerifStatusFilter, setAccVerifStatusFilter] = useState('');
  const [accSortBy, setAccSortBy] = useState<
    'created_at' | 'updated_at' | 'roblox_username' | 'category'
  >('created_at');
  const [accSortOrder, setAccSortOrder] = useState<'asc' | 'desc'>('desc');
  const [selectedAccount, setSelectedAccount] = useState<AccountItem | null>(null);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const lastSelectedAccountIdRef = useRef<string | null>(null);
  const [showCreateAccountModal, setShowCreateAccountModal] = useState(false);
  const [newAccUsername, setNewAccUsername] = useState('');
  const [newAccUserId, setNewAccUserId] = useState('');
  const [newAccPassword, setNewAccPassword] = useState('');
  const [newAccCategory, setNewAccCategory] = useState('STANDARD');
  const [newAccNotes, setNewAccNotes] = useState('');
  const [newAccTags, setNewAccTags] = useState('manual,verified');

  // Activity Logs & Registration History state
  const [logSubTab, setLogSubTab] = useState<'activity' | 'registration'>('activity');
  // Account History (Sold / Replace / Taken / Cleared / Deleted) state
  const [accountHistoryItems, setAccountHistoryItems] = useState<AccountHistoryItem[]>([]);
  const [accountHistorySummary, setAccountHistorySummary] = useState<AccountHistorySummary | null>(null);
  const [accountHistoryMeta, setAccountHistoryMeta] = useState<PaginatedMeta>({
    total: 0,
    page: 1,
    limit: 25,
    totalPages: 1,
  });
  const [historySearch, setHistorySearch] = useState('');
  const [historyDisposition, setHistoryDisposition] = useState('ALL');
  const [historyBusy, setHistoryBusy] = useState(false);
  const [bulkToolsBusy, setBulkToolsBusy] = useState(false);
  const [activityLogs, setActivityLogs] = useState<ActivityLogItem[]>([]);
  const [logsMeta, setLogsMeta] = useState<PaginatedMeta>({
    total: 0,
    page: 1,
    limit: 25,
    totalPages: 1,
  });
  const [regEvents, setRegEvents] = useState<RegistrationEventItem[]>([]);
  const [regEventsMeta, setRegEventsMeta] = useState<PaginatedMeta>({
    total: 0,
    page: 1,
    limit: 25,
    totalPages: 1,
  });

  // Settings & Health state
  const [settingsData, setSettingsData] = useState<Record<string, any> | null>(null);
  const [healthData, setHealthData] = useState<Record<string, any> | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Check session on mount
  useEffect(() => {
    (async () => {
      try {
        const res = await api.request<{ user: UserInfo; csrfToken: string }>('/auth/me');
        setUser(res.data.user);
        api.setCsrfToken(res.data.csrfToken);
      } catch {
        setUser(null);
      } finally {
        setAuthLoading(false);
      }
    })();
  }, []);

  const loadCandidates = useCallback(
    async (page = 1) => {
      try {
        const q = new URLSearchParams({
          page: String(page),
          limit: '50',
        });
        if (candidateSearch) q.set('search', candidateSearch);
        if (candidateStateFilter) q.set('state', candidateStateFilter);
        const res = await api.request<GeneratedCandidate[]>(`/generator/candidates?${q.toString()}`);
        setCandidates(res.data);
        if (res.meta) setCandidatesMeta(res.meta);
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Failed to load candidates');
      }
    },
    [candidateSearch, candidateStateFilter, showToast]
  );

  const loadJobs = useCallback(
    async (page = 1) => {
      try {
        const res = await api.request<RegistrationJob[]>(`/generator/jobs?page=${page}&limit=50`);
        setJobs(res.data);
        if (res.meta) setJobsMeta(res.meta);
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Failed to load jobs');
      }
    },
    [showToast]
  );

  const loadAccounts = useCallback(
    async (page = 1, overrideLimit?: number) => {
      try {
        const effectiveLimit = overrideLimit ?? accPageSize;
        const q = new URLSearchParams({
          page: String(page),
          limit: String(effectiveLimit),
          sortBy: accSortBy,
          sortOrder: accSortOrder,
        });
        if (accSearch) q.set('search', accSearch);
        if (accCategoryFilter) q.set('category', accCategoryFilter);
        if (accRegStatusFilter) q.set('registrationStatus', accRegStatusFilter);
        if (accVerifStatusFilter) q.set('verificationStatus', accVerifStatusFilter);

        const res = await api.request<AccountItem[]>(`/accounts?${q.toString()}`);
        setAccounts(res.data);
        if (res.meta) setAccountsMeta(res.meta);
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Failed to load accounts');
      }
    },
    [
      accPageSize,
      accSearch,
      accCategoryFilter,
      accRegStatusFilter,
      accVerifStatusFilter,
      accSortBy,
      accSortOrder,
      showToast,
    ]
  );

  const loadLogsAndHistory = useCallback(
    async (page = 1) => {
      try {
        if (logSubTab === 'activity') {
          const res = await api.request<ActivityLogItem[]>(`/logs?page=${page}&limit=25`);
          setActivityLogs(res.data);
          if (res.meta) setLogsMeta(res.meta);
        } else {
          const res = await api.request<RegistrationEventItem[]>(
            `/registration/history?page=${page}&limit=25`
          );
          setRegEvents(res.data);
          if (res.meta) setRegEventsMeta(res.meta);
        }
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Failed to load logs');
      }
    },
    [logSubTab, showToast]
  );

  const loadSettingsAndHealth = useCallback(async () => {
    try {
      const [sRes, hRes] = await Promise.all([
        api.request<Record<string, any>>('/settings'),
        api.request<Record<string, any>>('/system/health'),
      ]);
      setSettingsData(sRes.data);
      setHealthData(hRes.data);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load settings');
    }
  }, [showToast]);

  const loadDiscordStockStatus = useCallback(async () => {
    try {
      const res = await api.request<DiscordStockStatus>('/discord-stock/status');
      setDiscordStockStatus(res.data);
    } catch {
      // non-fatal during polling
    }
  }, []);

  const loadDiscordStockList = useCallback(
    async (page = 1) => {
      try {
        const q = new URLSearchParams({
          page: String(page),
          limit: '25',
          syncFilter: discordStockSyncFilter,
        });
        if (discordStockSearch.trim()) q.set('search', discordStockSearch.trim());
        const [listRes, stRes] = await Promise.all([
          api.request<DiscordStockItem[]>(`/discord-stock?${q.toString()}`),
          api.request<DiscordStockStatus>('/discord-stock/status'),
        ]);
        setDiscordStockItems(listRes.data);
        if (listRes.meta) setDiscordStockMeta(listRes.meta);
        setDiscordStockStatus(stRes.data);
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal memuat Stock Akun Discord');
      }
    },
    [discordStockSearch, discordStockSyncFilter, showToast]
  );

  const handleToggleAutoDepositDiscord = useCallback(
    async (enabled: boolean) => {
      setDiscordStockBusy(true);
      try {
        const res = await api.request<DiscordStockStatus>('/discord-stock/config', {
          method: 'PATCH',
          body: JSON.stringify({ enabled }),
        });
        setDiscordStockStatus(res.data);
        showToast(
          'success',
          enabled
            ? `Auto-setor ke Stock Akun Discord AKTIF (setiap ${res.data.intervalMinutes} menit)!`
            : 'Auto-setor ke Stock Akun Discord DIMATIKAN.'
        );
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal mengubah status auto-setor');
      } finally {
        setDiscordStockBusy(false);
      }
    },
    [showToast]
  );

  const handleUpdateDiscordInterval = useCallback(
    async (intervalMinutes: number) => {
      const clamped = Math.max(1, Math.min(1440, Math.floor(Number(intervalMinutes) || 20)));
      setDiscordStockBusy(true);
      try {
        const res = await api.request<DiscordStockStatus>('/discord-stock/config', {
          method: 'PATCH',
          body: JSON.stringify({ intervalMinutes: clamped }),
        });
        setDiscordStockStatus(res.data);
        showToast('success', `Interval auto-setor diubah menjadi setiap ${res.data.intervalMinutes} menit!`);
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal mengubah interval auto-setor');
      } finally {
        setDiscordStockBusy(false);
      }
    },
    [showToast]
  );

  const handleSaveRemoteDiscordConfig = useCallback(
    async (cfg: { remoteSyncUrl: string; remoteSyncSecret: string; vpsLabel: string }) => {
      setDiscordStockBusy(true);
      try {
        const res = await api.request<DiscordStockStatus>('/discord-stock/config', {
          method: 'PATCH',
          body: JSON.stringify({
            remoteSyncUrl: cfg.remoteSyncUrl,
            remoteSyncSecret: cfg.remoteSyncSecret || undefined,
            vpsLabel: cfg.vpsLabel,
          }),
        });
        setDiscordStockStatus(res.data);
        showToast(
          'success',
          res.data.syncMode === 'REMOTE_HTTP'
            ? `Remote Sync VPS Hub tersimpan (${res.data.vpsLabel})!`
            : 'Mode sync dikembalikan ke Bot Discord Lokal (SQLite).'
        );
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi Remote Sync');
      } finally {
        setDiscordStockBusy(false);
      }
    },
    [showToast]
  );

  const handleTestRemoteDiscordConnection = useCallback(
    async (cfg: { remoteSyncUrl: string; remoteSyncSecret: string }) => {
      setDiscordStockBusy(true);
      try {
        const res = await api.request<{
          ok: boolean;
          brand?: string;
          availableStock?: number;
          soldCount?: number;
          error?: string;
        }>('/discord-stock/test-remote', {
          method: 'POST',
          body: JSON.stringify({
            remoteSyncUrl: cfg.remoteSyncUrl,
            remoteSyncSecret: cfg.remoteSyncSecret || undefined,
          }),
        });
        if (res.data.ok) {
          showToast(
            'success',
            `Terhubung ke Bot ${res.data.brand || 'Discord'}! Stok saat ini: ${res.data.availableStock ?? 0} (Sold: ${res.data.soldCount ?? 0})`
          );
        } else {
          showToast('error', res.data.error || 'Koneksi Remote Sync gagal.');
        }
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal tes koneksi Remote Sync');
      } finally {
        setDiscordStockBusy(false);
      }
    },
    [showToast]
  );

  const handleDepositDiscordNow = useCallback(async () => {
    setDiscordStockBusy(true);
    try {
      const res = await api.request<{
        movedCount: number;
        botAddedCount: number;
        botDuplicates: number;
        botDbFound: boolean;
        syncMode: string;
        syncError: string | null;
        status: DiscordStockStatus;
      }>('/discord-stock/deposit-now', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setDiscordStockStatus(res.data.status);
      if (res.data.syncError) {
        showToast(
          'error',
          `Pindah ${res.data.movedCount} akun ke tabel lokal, tapi sync remote gagal: ${res.data.syncError}`
        );
      } else if (res.data.movedCount === 0) {
        showToast('error', 'Belum ada akun REGISTERED di Accounts Vault untuk disetor.');
      } else {
        showToast(
          'success',
          `Berhasil setor ${res.data.movedCount} akun ke Stock Akun Discord${
            res.data.botDbFound ? ` (+${res.data.botAddedCount} masuk ke Bot Discord)!` : '!'
          }`
        );
      }
      await Promise.all([loadAccounts(1), loadDiscordStockList(1)]);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal setor akun ke Discord');
    } finally {
      setDiscordStockBusy(false);
    }
  }, [loadAccounts, loadDiscordStockList, showToast]);

  const loadVaultHubStatus = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.request<VaultHubSyncStatus>('/vault-hub/status');
      setVaultHubStatus(res.data);
    } catch {
      // ignore initial status fetch error
    }
  }, [user]);

  const handleSaveVaultHubConfig = useCallback(
    async (cfg: {
      enabled: boolean;
      allowRemoteControl: boolean;
      hubUrl: string;
      hubSecret?: string;
      vpsLabel: string;
      deleteLocalAfterPush: boolean;
    }) => {
      setVaultHubBusy(true);
      try {
        const res = await api.request<VaultHubSyncStatus>('/vault-hub/config', {
          method: 'POST',
          body: JSON.stringify(cfg),
        });
        setVaultHubStatus(res.data);
        showToast(
          'success',
          res.data.enabled
            ? `Auto-Push ke RAGE Pusat (${res.data.hubUrl}) AKTIF!`
            : 'Pengaturan Multi-VPS Vault Hub disimpan.'
        );
        await loadAccounts(1);
      } catch (err) {
        showToast(
          'error',
          err instanceof Error ? err.message : 'Gagal menyimpan pengaturan Multi-VPS Hub'
        );
      } finally {
        setVaultHubBusy(false);
      }
    },
    [loadAccounts, showToast]
  );

  const handleTestVaultHub = useCallback(
    async (cfg: { hubUrl: string; hubSecret?: string }) => {
      setVaultHubBusy(true);
      try {
        const res = await api.request<{
          ok: boolean;
          hubUrl: string | null;
          hubVpsLabel?: string;
          hubVaultTotal?: number;
          error?: string;
        }>('/vault-hub/test', {
          method: 'POST',
          body: JSON.stringify(cfg),
        });
        if (res.data.ok) {
          showToast(
            'success',
            `Terhubung ke RAGE Pusat (${res.data.hubVpsLabel || 'VPS-1'})! Total akun di Vault Pusat: ${res.data.hubVaultTotal ?? 0}`
          );
        } else {
          showToast('error', res.data.error || 'Tes koneksi RAGE Pusat gagal.');
        }
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal tes koneksi RAGE Pusat');
      } finally {
        setVaultHubBusy(false);
      }
    },
    [showToast]
  );

  const handlePushVaultHubNow = useCallback(async () => {
    setVaultHubBusy(true);
    try {
      const res = await api.request<{
        pushedCount: number;
        hubAddedCount: number;
        hubDuplicates: number;
        error: string | null;
        status: VaultHubSyncStatus;
      }>('/vault-hub/push-now', { method: 'POST', body: JSON.stringify({}) });
      setVaultHubStatus(res.data.status);
      if (res.data.error) {
        showToast('error', res.data.error);
      } else if (res.data.pushedCount === 0) {
        showToast('success', 'Tidak ada antrean akun baru yang perlu di-push.');
      } else {
        showToast(
          'success',
          `Berhasil kirim ${res.data.pushedCount} akun ke RAGE Pusat (+${res.data.hubAddedCount} baru, ${res.data.hubDuplicates} duplikat)!`
        );
      }
      await loadAccounts(1);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal push akun ke RAGE Pusat');
    } finally {
      setVaultHubBusy(false);
    }
  }, [loadAccounts, showToast]);

  const handleRegenerateVaultHubSecret = useCallback(async () => {
    setVaultHubBusy(true);
    try {
      const res = await api.request<VaultHubSyncStatus>('/vault-hub/regenerate-secret', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setVaultHubStatus(res.data);
      showToast('success', 'Hub Secret Key baru berhasil dibuat!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal membuat secret key baru');
    } finally {
      setVaultHubBusy(false);
    }
  }, [showToast]);

  const loadWsrbSyncStatus = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.request<WsrbSyncStatus>('/wsrb-sync/status');
      setWsrbSyncStatus(res.data);
    } catch {
      // ignore initial status fetch error
    }
  }, [user]);

  const handleLoadWsrbFolders = useCallback(
    async (override?: { apiKey?: string }) => {
      setWsrbBusy(true);
      try {
        const res = await api.request<{
          ok: boolean;
          folders: WsrbFolderSummary[];
          accountLimit: WsrbAccountLimitInfo | null;
          error: string | null;
        }>('/wsrb-sync/folders', {
          method: 'POST',
          body: JSON.stringify(override ?? {}),
        });
        if (!res.data.ok) {
          showToast('error', res.data.error || 'Gagal memuat daftar folder WSRB.');
          return;
        }
        setWsrbFolders(res.data.folders);
        setWsrbAccountLimit(res.data.accountLimit ?? null);
        showToast(
          'success',
          `Terhubung ke WSRB! Ditemukan ${res.data.folders.length} folder.`
        );
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal memuat folder WSRB');
      } finally {
        setWsrbBusy(false);
      }
    },
    [showToast]
  );

  const handleSaveWsrbConfig = useCallback(
    async (cfg: {
      enabled: boolean;
      apiKey?: string;
      folderId: number | null;
      folderName?: string | null;
      folderKind?: string | null;
      intervalMinutes: number;
      maxAccountsPerRun: number;
      lineFormat: WsrbLineFormat;
      proxyMode: WsrbProxyMode;
      startOnImport: boolean;
      order: WsrbPushOrder;
      deleteLocalAfterPush: boolean;
    }) => {
      setWsrbBusy(true);
      try {
        const res = await api.request<WsrbSyncStatus>('/wsrb-sync/config', {
          method: 'PUT',
          body: JSON.stringify(cfg),
        });
        setWsrbSyncStatus(res.data);
        showToast(
          'success',
          res.data.enabled
            ? `Auto-Push WSRB AKTIF (tiap ${res.data.intervalMinutes} menit → ${res.data.folderName || `Folder #${res.data.folderId}`})!`
            : 'Pengaturan Auto-Push WSRB disimpan.'
        );
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan WSRB');
      } finally {
        setWsrbBusy(false);
      }
    },
    [showToast]
  );

  const handlePushWsrbNow = useCallback(async () => {
    setWsrbBusy(true);
    try {
      const res = await api.request<{
        ok: boolean;
        submittedCount: number;
        addedCount: number;
        duplicateCount: number;
        rejectedCount: number;
        waitingCount: number;
        deletedLocalCount: number;
        rejectedReasons: string[];
        accountLimit?: WsrbAccountLimitInfo | null;
        error: string | null;
        status: WsrbSyncStatus;
      }>('/wsrb-sync/push-now', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setWsrbSyncStatus(res.data.status);
      if (res.data.accountLimit) setWsrbAccountLimit(res.data.accountLimit);
      if (res.data.error) {
        showToast('error', res.data.error);
      } else if (res.data.submittedCount === 0) {
        showToast('success', 'Tidak ada akun baru di Accounts Vault yang perlu dikirim ke WSRB.');
      } else {
        const rejNote =
          res.data.rejectedCount > 0
            ? `, ${res.data.rejectedCount} ditolak (tetap aman di Vault${res.data.rejectedReasons[0] ? `: ${res.data.rejectedReasons[0]}` : ''})`
            : '';
        showToast(
          'success',
          `WSRB: +${res.data.addedCount} masuk, ${res.data.duplicateCount} duplikat, ${res.data.deletedLocalCount} dihapus lokal${rejNote}.`
        );
      }
      await loadAccounts(1);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal kirim akun ke WSRB');
    } finally {
      setWsrbBusy(false);
    }
  }, [loadAccounts, showToast]);

  const mergeRemoteNodeSnapshot = useCallback((updatedNode: RemoteWorkerNode | null | undefined) => {
    if (!updatedNode) return;
    setRemoteVpsNodes((prev) => {
      const idx = prev.findIndex((n) => n.nodeId === updatedNode.nodeId);
      if (idx === -1) return [...prev, updatedNode];
      const next = [...prev];
      next[idx] = updatedNode;
      return next;
    });
    if (updatedNode.proxyConfig) {
      setRemoteProxyDrafts((prev) => {
        const current = prev[updatedNode.nodeId];
        if (current?.dirty) return prev;
        return {
          ...prev,
          [updatedNode.nodeId]: {
            useProxy: Boolean(updatedNode.proxyConfig?.useProxy),
            proxyText: updatedNode.proxyConfig?.proxyText ?? '',
            dirty: false,
          },
        };
      });
    }
  }, []);

  const loadRemoteVpsNodes = useCallback(async () => {
    if (!user) return;
    try {
      const watchQ =
        activeTab === 'generator' && targetVpsNodeId !== 'LOCAL'
          ? `?watchNodeId=${encodeURIComponent(targetVpsNodeId)}`
          : '';
      const res = await api.request<{ nodes: RemoteWorkerNode[] }>(`/vault-hub/nodes${watchQ}`);
      const nodes = res.data?.nodes ?? [];
      setRemoteVpsNodes(nodes);
      setRemoteProxyDrafts((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const node of nodes) {
          if (node.proxyConfig && !next[node.nodeId]?.dirty) {
            const incomingUse = Boolean(node.proxyConfig.useProxy);
            const incomingText = node.proxyConfig.proxyText ?? '';
            if (
              !next[node.nodeId] ||
              next[node.nodeId].useProxy !== incomingUse ||
              next[node.nodeId].proxyText !== incomingText
            ) {
              next[node.nodeId] = {
                useProxy: incomingUse,
                proxyText: incomingText,
                dirty: false,
              };
              changed = true;
            }
          }
        }
        return changed ? next : prev;
      });
    } catch {
      // ignore background poll errors
    }
  }, [user, activeTab, targetVpsNodeId]);

  const dispatchRemoteVpsCommand = useCallback(
    async <T = unknown,>(
      nodeId: string,
      action:
        | 'BATCH_START'
        | 'BATCH_PAUSE'
        | 'BATCH_RESUME'
        | 'BATCH_STOP'
        | 'SAVE_PROXY'
        | 'HPROXY_IMPORT'
        | 'SYNC_MASTER_PROFILE'
        | 'RESET_PROFILES'
        | 'INSTALL_CAMOUFOX'
        | 'INSTALL_FINGERPRINT_CHROMIUM'
        | 'SET_FINGERPRINT_CHROMIUM_OMO_KEY'
        | 'OPEN_CAMOUFOX_MASTER_SETUP'
        | 'SET_CAMOUFOX_OMO_KEY'
        | 'GET_STATE',
      payload: Record<string, unknown> = {}
    ): Promise<{ commandId: string; ok: boolean; data?: T; node: RemoteWorkerNode | null }> => {
      const res = await api.request<{
        commandId: string;
        ok: boolean;
        data?: T;
        node: RemoteWorkerNode | null;
      }>(`/vault-hub/nodes/${encodeURIComponent(nodeId)}/command`, {
        method: 'POST',
        body: JSON.stringify({ action, payload }),
      });
      if (res.data?.node) {
        mergeRemoteNodeSnapshot(res.data.node);
      }
      return res.data;
    },
    [mergeRemoteNodeSnapshot]
  );

  const handleSelectTargetVps = useCallback((nodeId: string) => {
    setTargetVpsNodeId(nodeId);
  }, []);

  const handleRemoveRemoteVpsNode = useCallback(
    async (nodeId: string) => {
      try {
        await api.request(`/vault-hub/nodes/${encodeURIComponent(nodeId)}`, {
          method: 'DELETE',
        });
        setRemoteVpsNodes((prev) => prev.filter((n) => n.nodeId !== nodeId));
        if (targetVpsNodeId === nodeId) {
          setTargetVpsNodeId('LOCAL');
        }
        showToast('success', 'Node VPS dihapus dari daftar monitor.');
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal menghapus node VPS');
      }
    },
    [targetVpsNodeId, showToast]
  );

  const handleSyncPendingDiscordBot = useCallback(async () => {
    setDiscordStockBusy(true);
    try {
      const res = await api.request<{
        syncedRows: number;
        botAddedCount: number;
        botDbFound: boolean;
        status: DiscordStockStatus;
      }>('/discord-stock/sync-bot', { method: 'POST' });
      setDiscordStockStatus(res.data.status);
      if (!res.data.botDbFound) {
        showToast('error', 'Database Bot Discord belum ditemukan (nyalakan START-DISCORD-BOT.bat dulu).');
      } else {
        showToast('success', `Sync selesai: +${res.data.botAddedCount} stok baru masuk ke Bot Discord!`);
      }
      await loadDiscordStockList(discordStockMeta.page);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal sync ke Bot Discord');
    } finally {
      setDiscordStockBusy(false);
    }
  }, [discordStockMeta.page, loadDiscordStockList, showToast]);

  const handleExportDiscordStock = useCallback(async () => {
    try {
      const q = new URLSearchParams();
      if (discordStockSearch.trim()) q.set('search', discordStockSearch.trim());
      if (discordStockSyncFilter !== 'ALL') q.set('syncFilter', discordStockSyncFilter);
      const qs = q.toString();
      const res = await api.request<{ count: number; text: string }>(
        `/discord-stock/export${qs ? `?${qs}` : ''}`
      );
      if (res.data.count === 0) {
        showToast('error', 'Tidak ada data di Stock Akun Discord untuk diekspor.');
        return;
      }
      downloadExportFile(res.data.text, 'txt');
      setExportModalText(res.data.text);
      showToast('success', `Berhasil export ${res.data.count} akun dari Stock Akun Discord!`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal export Stock Akun Discord');
    }
  }, [discordStockSearch, discordStockSyncFilter, showToast]);

  const handleCopyDiscordStockItem = useCallback(
    async (id: string) => {
      try {
        const res = await api.request<{ formatted: string }>(
          `/discord-stock/${id}/formatted-credential`
        );
        await navigator.clipboard.writeText(res.data.formatted);
        showToast('success', 'Copied username:password:cookie ke clipboard!');
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal menyalin kredensial');
      }
    },
    [showToast]
  );

  const handleTakeAndDeleteDiscordStock = useCallback(
    async (quantity: number, order: 'oldest' | 'newest') => {
      setDiscordStockBusy(true);
      try {
        const res = await api.request<{
          takenCount: number;
          remainingCount: number;
          botRemovedCount: number;
          takenIds: string[];
          lines: string[];
          text: string;
          status: DiscordStockStatus;
        }>('/discord-stock/take', {
          method: 'POST',
          body: JSON.stringify({
            quantity,
            order,
            search: discordStockSearch.trim() || undefined,
            syncFilter: discordStockSyncFilter,
          }),
        });

        setDiscordStockStatus(res.data.status);
        if (res.data.takenCount === 0 || !res.data.text) {
          showToast('error', 'Tidak ada akun stock Discord yang cocok untuk diambil.');
          return;
        }

        downloadExportFile(res.data.text, 'txt');
        setExportModalText(res.data.text);
        await loadDiscordStockList(1);
        const botNote =
          res.data.botRemovedCount > 0
            ? ` (${res.data.botRemovedCount} stok lokal Bot ikut dikurangi)`
            : '';
        showToast(
          'success',
          `Berhasil mengambil & menghapus ${res.data.takenCount} akun dari Stock Discord${botNote} — file .TXT terunduh, sisa stok: ${res.data.remainingCount} akun!`
        );
      } catch (err) {
        showToast(
          'error',
          err instanceof Error ? err.message : 'Gagal mengambil & menghapus Stock Discord'
        );
      } finally {
        setDiscordStockBusy(false);
      }
    },
    [discordStockSearch, discordStockSyncFilter, loadDiscordStockList, showToast]
  );

  const handleReturnDiscordStockToVault = useCallback(
    async (quantity: number, order: 'oldest' | 'newest') => {
      setDiscordStockBusy(true);
      try {
        const res = await api.request<{
          movedCount: number;
          botRemovedCount: number;
          remainingDiscordStock: number;
          status: DiscordStockStatus;
        }>('/discord-stock/return-to-vault', {
          method: 'POST',
          body: JSON.stringify({
            quantity,
            order,
            search: discordStockSearch.trim() || undefined,
            syncFilter: discordStockSyncFilter,
          }),
        });
        setDiscordStockStatus(res.data.status);
        if (res.data.movedCount === 0) {
          showToast('error', 'Tidak ada akun di Stock Discord yang cocok untuk dipindahkan.');
          return;
        }
        await Promise.all([loadDiscordStockList(1), loadAccounts(1)]);
        const botNote =
          res.data.botRemovedCount > 0
            ? ` (${res.data.botRemovedCount} stok Bot Discord ikut dikurangi)`
            : '';
        showToast(
          'success',
          `Berhasil memindahkan ${res.data.movedCount} akun ke Accounts Vault${botNote}!`
        );
      } catch (err) {
        showToast(
          'error',
          err instanceof Error ? err.message : 'Gagal memindahkan akun ke Accounts Vault'
        );
      } finally {
        setDiscordStockBusy(false);
      }
    },
    [discordStockSearch, discordStockSyncFilter, loadDiscordStockList, loadAccounts, showToast]
  );

  const handleReturnSingleDiscordItemToVault = useCallback(
    async (id: string) => {
      setDiscordStockBusy(true);
      try {
        const res = await api.request<{
          movedCount: number;
          botRemovedCount: number;
          remainingDiscordStock: number;
          status: DiscordStockStatus;
        }>('/discord-stock/return-to-vault', {
          method: 'POST',
          body: JSON.stringify({ ids: [id] }),
        });
        setDiscordStockStatus(res.data.status);
        await Promise.all([loadDiscordStockList(discordStockMeta.page), loadAccounts(1)]);
        showToast('success', 'Akun berhasil dipindahkan kembali ke Accounts Vault!');
      } catch (err) {
        showToast(
          'error',
          err instanceof Error ? err.message : 'Gagal memindahkan akun ke Accounts Vault'
        );
      } finally {
        setDiscordStockBusy(false);
      }
    },
    [discordStockMeta.page, loadDiscordStockList, loadAccounts, showToast]
  );

  const loadAccountHistory = useCallback(
    async (page = 1) => {
      try {
        const q = new URLSearchParams({
          page: String(page),
          limit: '25',
        });
        if (historySearch.trim()) q.set('search', historySearch.trim());
        if (historyDisposition && historyDisposition !== 'ALL') {
          q.set('disposition', historyDisposition);
        }
        const res = await api.request<{
          items: AccountHistoryItem[];
          summary: AccountHistorySummary;
        }>(`/account-history?${q.toString()}`);
        setAccountHistoryItems(res.data.items);
        setAccountHistorySummary(res.data.summary);
        if (res.meta) setAccountHistoryMeta(res.meta);
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal memuat Riwayat Akun');
      }
    },
    [historySearch, historyDisposition, showToast]
  );

  const handleCopyHistoryItem = useCallback(
    async (id: string) => {
      try {
        const res = await api.request<{ formatted: string }>(
          `/account-history/${id}/formatted-credential`
        );
        await navigator.clipboard.writeText(res.data.formatted);
        showToast('success', 'Copied username:password:cookie dari Riwayat Akun!');
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal menyalin kredensial');
      }
    },
    [showToast]
  );

  const handleExportAccountHistory = useCallback(async () => {
    try {
      const q = new URLSearchParams();
      if (historySearch.trim()) q.set('search', historySearch.trim());
      if (historyDisposition && historyDisposition !== 'ALL') {
        q.set('disposition', historyDisposition);
      }
      const qs = q.toString();
      const res = await api.request<{ count: number; text: string }>(
        `/account-history/export${qs ? `?${qs}` : ''}`
      );
      if (res.data.count === 0) {
        showToast('error', 'Tidak ada data di Riwayat Akun untuk diekspor.');
        return;
      }
      downloadExportFile(res.data.text, 'txt');
      setExportModalText(res.data.text);
      showToast('success', `Berhasil export ${res.data.count} akun dari Riwayat Akun!`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal export Riwayat Akun');
    }
  }, [historySearch, historyDisposition, showToast]);

  const handleDeleteHistoryItem = useCallback(
    async (id: string) => {
      setHistoryBusy(true);
      try {
        const res = await api.request<{ deletedCount: number; summary: AccountHistorySummary }>(
          '/account-history',
          {
            method: 'DELETE',
            body: JSON.stringify({ ids: [id] }),
          }
        );
        setAccountHistorySummary(res.data.summary);
        showToast('success', 'Baris riwayat berhasil dihapus.');
        await loadAccountHistory(accountHistoryMeta.page);
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal menghapus riwayat');
      } finally {
        setHistoryBusy(false);
      }
    },
    [accountHistoryMeta.page, loadAccountHistory, showToast]
  );

  const handleClearAccountHistory = useCallback(async () => {
    setHistoryBusy(true);
    try {
      const res = await api.request<{ deletedCount: number; summary: AccountHistorySummary }>(
        '/account-history',
        {
          method: 'DELETE',
          body: JSON.stringify({
            clearAll: true,
            disposition: historyDisposition !== 'ALL' ? historyDisposition : undefined,
          }),
        }
      );
      setAccountHistorySummary(res.data.summary);
      showToast('success', `Berhasil membersihkan ${res.data.deletedCount} baris Riwayat Akun.`);
      await loadAccountHistory(1);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal membersihkan Riwayat Akun');
    } finally {
      setHistoryBusy(false);
    }
  }, [historyDisposition, loadAccountHistory, showToast]);

  const handleBulkToolsImport = useCallback(
    async (params: {
      lines: string[];
      target: 'ACCOUNTS_VAULT' | 'DISCORD_STOCK';
      category: string;
    }): Promise<BulkImportResultDTO | null> => {
      setBulkToolsBusy(true);
      try {
        const CHUNK_SIZE = 1000;
        const totalChunks = Math.max(1, Math.ceil(params.lines.length / CHUNK_SIZE));
        const agg: BulkImportResultDTO = {
          target: params.target,
          totalLines: params.lines.length,
          importedCount: 0,
          duplicateCount: 0,
          invalidCount: 0,
          botAddedCount: 0,
          syncError: null,
          invalidSamples: [],
        };

        for (let i = 0; i < totalChunks; i++) {
          const chunk = params.lines.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
          if (totalChunks > 1) {
            showToast(
              'success',
              `Mengimport batch ${i + 1}/${totalChunks} (${Math.min((i + 1) * CHUNK_SIZE, params.lines.length).toLocaleString('id-ID')}/${params.lines.length.toLocaleString('id-ID')} baris)...`
            );
          }
          const res = await api.request<BulkImportResultDTO>('/bulk-tools/import', {
            method: 'POST',
            body: JSON.stringify({
              lines: chunk,
              target: params.target,
              category: params.category,
            }),
          });
          agg.importedCount += res.data.importedCount;
          agg.duplicateCount += res.data.duplicateCount;
          agg.invalidCount += res.data.invalidCount;
          agg.botAddedCount += res.data.botAddedCount;
          if (res.data.syncError) agg.syncError = res.data.syncError;
          for (const s of res.data.invalidSamples || []) {
            if (agg.invalidSamples.length < 5) agg.invalidSamples.push(s);
          }
        }

        await Promise.all([loadAccounts(1), loadDiscordStockList(1), loadDiscordStockStatus()]);
        showToast(
          'success',
          `Bulk Import selesai: +${agg.importedCount.toLocaleString('id-ID')} akun masuk ${
            agg.target === 'DISCORD_STOCK' ? 'Stock Discord' : 'Accounts Vault'
          } (duplikat: ${agg.duplicateCount}, tidak valid: ${agg.invalidCount})`
        );
        return agg;
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal Bulk Import akun');
        return null;
      } finally {
        setBulkToolsBusy(false);
      }
    },
    [loadAccounts, loadDiscordStockList, loadDiscordStockStatus, showToast]
  );

  const handleBulkToolsDelete = useCallback(
    async (params: {
      lines: string[];
      scope: 'ALL' | 'ACCOUNTS_VAULT' | 'DISCORD_STOCK';
    }): Promise<BulkDeleteResultDTO | null> => {
      setBulkToolsBusy(true);
      try {
        const CHUNK_SIZE = 1000;
        const totalChunks = Math.max(1, Math.ceil(params.lines.length / CHUNK_SIZE));
        const agg: BulkDeleteResultDTO = {
          scope: params.scope,
          totalRequested: 0,
          deletedFromVault: 0,
          deletedFromDiscordStock: 0,
          botRemovedCount: 0,
          notFoundCount: 0,
          notFoundSamples: [],
        };

        for (let i = 0; i < totalChunks; i++) {
          const chunk = params.lines.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
          if (totalChunks > 1) {
            showToast(
              'success',
              `Menghapus batch ${i + 1}/${totalChunks} (${Math.min((i + 1) * CHUNK_SIZE, params.lines.length).toLocaleString('id-ID')}/${params.lines.length.toLocaleString('id-ID')} baris)...`
            );
          }
          const res = await api.request<BulkDeleteResultDTO>('/bulk-tools/delete', {
            method: 'POST',
            body: JSON.stringify({
              lines: chunk,
              scope: params.scope,
            }),
          });
          agg.totalRequested += res.data.totalRequested;
          agg.deletedFromVault += res.data.deletedFromVault;
          agg.deletedFromDiscordStock += res.data.deletedFromDiscordStock;
          agg.botRemovedCount += res.data.botRemovedCount;
          agg.notFoundCount += res.data.notFoundCount;
          for (const s of res.data.notFoundSamples || []) {
            if (agg.notFoundSamples.length < 8) agg.notFoundSamples.push(s);
          }
        }

        await Promise.all([
          loadAccounts(1),
          loadDiscordStockList(1),
          loadDiscordStockStatus(),
          loadAccountHistory(1),
        ]);
        const totalDel = agg.deletedFromVault + agg.deletedFromDiscordStock;
        showToast(
          'success',
          `Bulk Delete selesai: ${totalDel.toLocaleString('id-ID')} akun dihapus (Vault: ${agg.deletedFromVault}, Stock Discord: ${agg.deletedFromDiscordStock}${
            agg.botRemovedCount > 0 ? `, Bot Discord: ${agg.botRemovedCount}` : ''
          }).`
        );
        return agg;
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal Bulk Delete akun');
        return null;
      } finally {
        setBulkToolsBusy(false);
      }
    },
    [loadAccounts, loadDiscordStockList, loadDiscordStockStatus, loadAccountHistory, showToast]
  );

  const handleDeleteDiscordStockItem = useCallback(
    async (id: string) => {
      setDiscordStockBusy(true);
      try {
        await api.request('/discord-stock', {
          method: 'DELETE',
          body: JSON.stringify({ ids: [id] }),
        });
        showToast('success', 'Akun dihapus dari tabel Stock Akun Discord.');
        await loadDiscordStockList(discordStockMeta.page);
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal menghapus item');
      } finally {
        setDiscordStockBusy(false);
      }
    },
    [discordStockMeta.page, loadDiscordStockList, showToast]
  );

  const handleClearAllDiscordStock = useCallback(async () => {
    setDiscordStockBusy(true);
    try {
      const res = await api.request<{ deletedCount: number; status: DiscordStockStatus }>(
        '/discord-stock',
        {
          method: 'DELETE',
          body: JSON.stringify({ clearAll: true }),
        }
      );
      setDiscordStockStatus(res.data.status);
      showToast('success', `Berhasil membersihkan ${res.data.deletedCount} akun dari tabel Stock Akun Discord.`);
      await loadDiscordStockList(1);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal membersihkan Stock Akun Discord');
    } finally {
      setDiscordStockBusy(false);
    }
  }, [loadDiscordStockList, showToast]);

  const loadFirefoxProfileInfo = useCallback(async () => {
    try {
      const [res, bmRes, proxyRes, chrRes] = await Promise.all([
        api.request<FirefoxProfileInfo>('/registration/firefox-profile-info'),
        api.request<{ bookmarkletHref: string; userscriptUrl?: string }>(
          '/registration/manual-bookmarklet'
        ),
        api
          .request<{ configured: boolean; useProxy: boolean; proxyText: string }>(
            '/registration/proxy-config'
          )
          .catch(() => null),
        api.request<ChromeExtensionInfo>('/registration/chrome-extension-info').catch(() => null),
      ]);
      if (chrRes?.data) {
        setChromeExtInfo(chrRes.data);
      }
      setFirefoxProfileInfo(res.data);
      const selectedMeta = res.data.profiles.find((p) => p.path === customFirefoxProfilePath);
      if (
        res.data.mainProfileDir &&
        (!customFirefoxProfilePath || (selectedMeta && selectedMeta.hasData === false))
      ) {
        setCustomFirefoxProfilePath(res.data.mainProfileDir);
      }
      if (bmRes.data?.bookmarkletHref) {
        setManualBookmarkletHref(bmRes.data.bookmarkletHref);
      }
      if (bmRes.data?.userscriptUrl) {
        setManualUserscriptUrl(bmRes.data.userscriptUrl);
      }
      if (proxyRes?.data?.configured) {
        setUseProxy(proxyRes.data.useProxy);
        setProxyText(proxyRes.data.proxyText);
      }
    } catch {
      // ignore
    }
  }, [customFirefoxProfilePath]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_CFG_KEY,
        JSON.stringify({
          genQuantity,
          genPrefix,
          genLength,
          genPasswordPrefix,
          genPasswordLength,
          birthDay,
          birthMonth,
          birthYear,
          gender,
          workerCount,
          browserVariant,
          customFirefoxProfilePath,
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
          purBrowserProfileId,
          useProxy,
          proxyText,
          proxyDataSaver,
          proxyBlockHeavyMedia,
          proxyBlockHeavyMediaMigrated: true,
          proxyStaticBypassMode,
          proxyStaticBypassRules,
          proxyDisableImages,
          signupUrlMode,
          autoCloseOnTryAgain,
          proxyOneAccountOneSticky,
          proxyStickyMode,
          proxyDistributionMode,
          autoSplitWindow,
          windowSplitMode,
          workerTimeoutSeconds,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [
    genQuantity,
    genPrefix,
    genLength,
    genPasswordPrefix,
    genPasswordLength,
    birthDay,
    birthMonth,
    birthYear,
    gender,
    workerCount,
    browserVariant,
    customFirefoxProfilePath,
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
    purBrowserProfileId,
    useProxy,
    proxyText,
    proxyDataSaver,
    proxyBlockHeavyMedia,
    proxyStaticBypassMode,
    proxyStaticBypassRules,
    proxyDisableImages,
    signupUrlMode,
    autoCloseOnTryAgain,
    proxyOneAccountOneSticky,
    proxyStickyMode,
    proxyDistributionMode,
    autoSplitWindow,
    windowSplitMode,
    workerTimeoutSeconds,
  ]);

  useEffect(() => {
    if (!user) return;
    void loadDiscordStockStatus();
    if (activeTab === 'generator') {
      void loadFirefoxProfileInfo();
    }
    if (activeTab === 'jobs') void loadJobs(1);
    if (activeTab === 'accounts') {
      void loadAccounts(1);
      void loadVaultHubStatus();
      void loadWsrbSyncStatus();
    }
    if (activeTab === 'discord-stock') void loadDiscordStockList(1);
    if (activeTab === 'history') void loadAccountHistory(1);
    if (activeTab === 'logs') void loadLogsAndHistory(1);
    if (activeTab === 'settings') void loadSettingsAndHealth();
  }, [
    user,
    activeTab,
    loadJobs,
    loadAccounts,
    loadVaultHubStatus,
    loadWsrbSyncStatus,
    loadDiscordStockStatus,
    loadDiscordStockList,
    loadAccountHistory,
    loadLogsAndHistory,
    loadSettingsAndHealth,
    loadFirefoxProfileInfo,
  ]);

  useEffect(() => {
    if (!user) return;
    const timer = setInterval(() => {
      void loadDiscordStockStatus();
      if (activeTab === 'accounts') {
        void loadWsrbSyncStatus();
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [user, loadDiscordStockStatus]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      const res = await api.request<{ user: UserInfo; csrfToken: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: loginUsername, password: loginPassword }),
      });
      setUser(res.data.user);
      api.setCsrfToken(res.data.csrfToken);
      showToast('success', `Authenticated as ${res.data.user.username} (${res.data.user.role})`);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Login failed');
    }
  };

  const handleLogout = async () => {
    try {
      await api.request('/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
      api.setCsrfToken(null);
    }
  };

  const handleGenerateCandidatesOnly = async () => {
    setGenLoading(true);
    try {
      const res = await api.request<{
        job: RegistrationJob | null;
        candidates: GeneratedCandidate[];
        totalGenerated: number;
      }>('/generator/generate', {
        method: 'POST',
        body: JSON.stringify({
          quantity: genQuantity,
          prefix: genPrefix.trim(),
          suffix: genSuffix,
          length: genLength,
          passwordPrefix: genPasswordPrefix,
          passwordLength: genPasswordLength,
          includeSymbols: genIncludeSymbols,
          createPreparationJob: genCreateJob,
          jobName: genJobName || undefined,
        }),
      });
      showToast(
        'success',
        `Generated ${res.data.totalGenerated} unique candidate(s)${
          res.data.job ? ` in job ${res.data.job.name}` : ''
        }`
      );
      await loadCandidates(1);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setGenLoading(false);
    }
  };

  const handleCheckPurBrowserStatus = async () => {
    setCheckingPurBrowser(true);
    try {
      const qs = new URLSearchParams();
      if (purBrowserApiUrl.trim()) qs.set('apiUrl', purBrowserApiUrl.trim());
      if (purBrowserApiToken.trim()) qs.set('apiToken', purBrowserApiToken.trim());
      const res = await api.request<PurBrowserStatusInfo>(
        `/registration/pur-browser-status?${qs.toString()}`
      );
      setPurBrowserStatus(res.data);
      if (res.data.reachable) {
        showToast(
          'success',
          `PUR Browser terhubung (${res.data.apiBaseUrl}${res.data.version ? ` • v${res.data.version}` : ''}${res.data.installedCores.length > 0 ? ` • Core ${res.data.installedCores[0]}` : ''})`
        );
      } else {
        showToast(
          'error',
          `PUR Browser tidak merespons di ${res.data.apiBaseUrl}: ${res.data.error || 'pastikan aplikasi PUR Browser terbuka'}`
        );
      }
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal mengecek koneksi PUR Browser'
      );
    } finally {
      setCheckingPurBrowser(false);
    }
  };

  const handleOpenChromeMainSetup = async (browserEngine: 'CHROME' | 'EDGE' = 'CHROME') => {
    try {
      const res = await api.request<{
        extensionDir: string;
        executableLabel: string;
        templateDir?: string;
      }>('/registration/chrome-main-setup', {
        method: 'POST',
        body: JSON.stringify({ mode: 'template', browserEngine }),
      });
      const label = browserEngine === 'EDGE' ? 'Edge Murni' : 'Chrome Murni';
      showToast(
        'success',
        `${res.data.executableLabel} Template ${label} dibuka! Nyalakan Developer Mode ON lalu Load unpacked: ${res.data.extensionDir} — tutup jendela itu lalu klik SYNC EKSTENSI.`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal membuka Template Browser Murni'
      );
    }
  };

  const handleSyncChromeExtensions = async () => {
    setSyncingChromeExt(true);
    try {
      const res = await api.request<{ syncedWorkers: number; info: ChromeExtensionInfo }>(
        '/registration/chrome-extension-sync',
        {
          method: 'POST',
          body: JSON.stringify({ workerCount }),
        }
      );
      setChromeExtInfo(res.data.info);
      showToast(
        'success',
        `Berhasil menyinkronkan ${res.data.info.extensions.length} ekstensi Chrome ke ${res.data.syncedWorkers} profil worker!`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal menyinkronkan ekstensi Chrome'
      );
    } finally {
      setSyncingChromeExt(false);
    }
  };

  const selectedRemoteNode =
    targetVpsNodeId !== 'LOCAL'
      ? remoteVpsNodes.find((n) => n.nodeId === targetVpsNodeId) ?? null
      : null;
  const isControllingRemote = targetVpsNodeId !== 'LOCAL' && selectedRemoteNode !== null;

  const effectiveBatchState = isControllingRemote
    ? (selectedRemoteNode.batchState ?? null)
    : batchState;

  const effectiveFirefoxProfileInfo = isControllingRemote
    ? (selectedRemoteNode.firefoxProfileInfo ?? null)
    : firefoxProfileInfo;

  const effectiveCustomFirefoxPath = isControllingRemote
    ? (remoteCustomProfilePaths[selectedRemoteNode.nodeId] ??
        selectedRemoteNode.firefoxProfileInfo?.mainProfileDir ??
        '')
    : customFirefoxProfilePath;

  const setEffectiveCustomFirefoxPath = (val: string) => {
    if (isControllingRemote && selectedRemoteNode) {
      setRemoteCustomProfilePaths((prev) => ({
        ...prev,
        [selectedRemoteNode.nodeId]: val,
      }));
      return;
    }
    setCustomFirefoxProfilePath(val);
  };

  const activeRemoteProxyDraft = isControllingRemote
    ? (remoteProxyDrafts[selectedRemoteNode.nodeId] ?? {
        useProxy: Boolean(selectedRemoteNode.proxyConfig?.useProxy),
        proxyText: selectedRemoteNode.proxyConfig?.proxyText ?? '',
      })
    : null;

  const effectiveUseProxy = isControllingRemote
    ? Boolean(activeRemoteProxyDraft?.useProxy)
    : useProxy;

  const setEffectiveUseProxy = (val: boolean) => {
    if (isControllingRemote && selectedRemoteNode) {
      setRemoteProxyDrafts((prev) => {
        const cur = prev[selectedRemoteNode.nodeId] ?? {
          useProxy: Boolean(selectedRemoteNode.proxyConfig?.useProxy),
          proxyText: selectedRemoteNode.proxyConfig?.proxyText ?? '',
        };
        return {
          ...prev,
          [selectedRemoteNode.nodeId]: { ...cur, useProxy: val, dirty: true },
        };
      });
      return;
    }
    setUseProxy(val);
  };

  const effectiveProxyText = isControllingRemote
    ? (activeRemoteProxyDraft?.proxyText ?? '')
    : proxyText;

  const setEffectiveProxyText = (val: string) => {
    if (isControllingRemote && selectedRemoteNode) {
      setRemoteProxyDrafts((prev) => {
        const cur = prev[selectedRemoteNode.nodeId] ?? {
          useProxy: Boolean(selectedRemoteNode.proxyConfig?.useProxy),
          proxyText: selectedRemoteNode.proxyConfig?.proxyText ?? '',
        };
        return {
          ...prev,
          [selectedRemoteNode.nodeId]: { ...cur, proxyText: val, dirty: true },
        };
      });
      return;
    }
    setProxyText(val);
  };

  const handleInstallFingerprintChromium = async (replace = false) => {
    if (installingFingerprintChromium) return;
    setInstallingFingerprintChromium(true);
    try {
      if (isControllingRemote && selectedRemoteNode) {
        const res = await dispatchRemoteVpsCommand<FingerprintChromiumStatus>(
          selectedRemoteNode.nodeId,
          'INSTALL_FINGERPRINT_CHROMIUM',
          { replace }
        );
        const st = res.data;
        showToast(
          'success',
          st?.installing
            ? `[${selectedRemoteNode.vpsLabel}] Mengunduh binary Fingerprint Chromium (~135 MB) di background...`
            : st?.installed
              ? `[${selectedRemoteNode.vpsLabel}] Fingerprint Chromium siap (${st.version ?? 'terpasang'}).`
              : `[${selectedRemoteNode.vpsLabel}] Permintaan instalasi Fingerprint Chromium dikirim.`
        );
        return;
      }
      const res = await api.request<FingerprintChromiumStatus>(
        '/registration/fingerprint-chromium/install',
        {
          method: 'POST',
          body: JSON.stringify({ replace }),
        }
      );
      setFirefoxProfileInfo((prev) =>
        prev ? { ...prev, fingerprintChromium: res.data } : prev
      );
      if (res.data.installing) {
        showToast(
          'success',
          'Mengunduh Fingerprint Chromium (~135 MB) di background. Status akan diperbarui otomatis saat selesai.'
        );
      } else if (res.data.installed) {
        showToast(
          'success',
          `Fingerprint Chromium siap (${res.data.version ?? 'terpasang'}).`
        );
      }
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal memulai unduhan Fingerprint Chromium'
      );
    } finally {
      setInstallingFingerprintChromium(false);
    }
  };

  useEffect(() => {
    const fpChrom = firefoxProfileInfo?.fingerprintChromium;
    if (!user || isControllingRemote || !fpChrom?.installing) {
      return;
    }
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const res = await api.request<FingerprintChromiumStatus>(
          '/registration/fingerprint-chromium-info'
        );
        if (!active) return;
        setFirefoxProfileInfo((prev) =>
          prev ? { ...prev, fingerprintChromium: res.data } : prev
        );
        if (!res.data.installing) {
          if (res.data.installed && !res.data.installError) {
            showToast(
              'success',
              `Fingerprint Chromium berhasil dipasang (${res.data.version ?? 'siap'}) dan siap digunakan!`
            );
          } else if (res.data.installError) {
            showToast(
              'error',
              `Gagal memasang Fingerprint Chromium: ${res.data.installError}`
            );
          }
        }
      } catch {
        // ignore transient poll errors
      }
    }, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [user, isControllingRemote, firefoxProfileInfo?.fingerprintChromium?.installing, showToast]);

  const handleInjectFingerprintChromiumOmoApiKey = async () => {
    if (injectingCamoufoxOmoKey) return;
    const cleanKey = camoufoxOmoApiKey.trim();
    const alreadySaved = Boolean(
      effectiveFirefoxProfileInfo?.fingerprintChromium?.omoApiKeyConfigured
    );
    if (!cleanKey && !alreadySaved) {
      showToast('error', 'Masukkan API Key OMOcaptcha terlebih dahulu.');
      return;
    }
    setInjectingCamoufoxOmoKey(true);
    try {
      if (isControllingRemote && selectedRemoteNode) {
        const res = await dispatchRemoteVpsCommand<{
          status: FingerprintChromiumStatus;
          verified: boolean;
        }>(selectedRemoteNode.nodeId, 'SET_FINGERPRINT_CHROMIUM_OMO_KEY', {
          apiKey: cleanKey,
        });
        setCamoufoxOmoApiKey('');
        showToast(
          'success',
          res.data?.verified
            ? `[${selectedRemoteNode.vpsLabel}] API Key OMOcaptcha ter-inject instan ke OMOcaptcha MV3 Fingerprint Chromium!`
            : `[${selectedRemoteNode.vpsLabel}] API Key OMOcaptcha tersimpan.`
        );
        return;
      }
      const res = await api.request<{
        status: FingerprintChromiumStatus;
        verified: boolean;
      }>('/registration/fingerprint-chromium/omo-api-key', {
        method: 'POST',
        body: JSON.stringify({ apiKey: cleanKey }),
      });
      setFirefoxProfileInfo((prev) =>
        prev ? { ...prev, fingerprintChromium: res.data.status } : prev
      );
      setCamoufoxOmoApiKey('');
      showToast(
        'success',
        res.data.verified
          ? 'API Key OMOcaptcha terenkripsi & langsung ter-inject ke OMOcaptcha MV3! Semua worker Fingerprint Chromium langsung siap.'
          : 'API Key OMOcaptcha tersimpan.'
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal menyuntikkan API Key OMOcaptcha'
      );
    } finally {
      setInjectingCamoufoxOmoKey(false);
    }
  };

  const handleInstallCamoufox = async (replace = false) => {
    if (installingCamoufox) return;
    setInstallingCamoufox(true);
    try {
      if (isControllingRemote && selectedRemoteNode) {
        const res = await dispatchRemoteVpsCommand<CamoufoxStatus>(
          selectedRemoteNode.nodeId,
          'INSTALL_CAMOUFOX',
          { replace }
        );
        const st = res.data;
        showToast(
          'success',
          st?.installing
            ? `[${selectedRemoteNode.vpsLabel}] Mengunduh binary Camoufox (~1,27 GB) di background...`
            : st?.installed
              ? `[${selectedRemoteNode.vpsLabel}] Camoufox siap digunakan (${st.version ?? 'terpasang'}).`
              : `[${selectedRemoteNode.vpsLabel}] Permintaan instalasi Camoufox dikirim.`
        );
        return;
      }

      const res = await api.request<CamoufoxStatus>('/registration/camoufox/install', {
        method: 'POST',
        body: JSON.stringify({ replace }),
      });
      setFirefoxProfileInfo((prev) => (prev ? { ...prev, camoufox: res.data } : prev));
      if (res.data.installing) {
        showToast(
          'success',
          'Mengunduh Camoufox (~1,27 GB) di background. Status akan diperbarui otomatis saat selesai.'
        );
      } else if (res.data.installed) {
        showToast('success', `Camoufox sudah siap (${res.data.version ?? 'terpasang'}).`);
      }
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal memulai unduhan Camoufox'
      );
    } finally {
      setInstallingCamoufox(false);
    }
  };

  const handleInjectCamoufoxOmoApiKey = async () => {
    if (injectingCamoufoxOmoKey) return;
    const cleanKey = camoufoxOmoApiKey.trim();
    const alreadyConfigured = Boolean(
      effectiveFirefoxProfileInfo?.camoufox?.masterProfile?.omoApiKeyConfigured
    );
    if (!cleanKey && !alreadyConfigured) {
      showToast('error', 'Tempel API Key OMOcaptcha terlebih dahulu.');
      return;
    }
    setInjectingCamoufoxOmoKey(true);
    try {
      if (isControllingRemote && selectedRemoteNode) {
        const res = await dispatchRemoteVpsCommand<{
          status: CamoufoxStatus;
          verified: boolean;
        }>(selectedRemoteNode.nodeId, 'SET_CAMOUFOX_OMO_KEY', {
          apiKey: cleanKey || undefined,
          sourceProfilePath: effectiveCustomFirefoxPath.trim() || undefined,
        });
        setCamoufoxOmoApiKey('');
        showToast(
          'success',
          res.data?.verified
            ? `[${selectedRemoteNode.vpsLabel}] API Key OMOcaptcha terenkripsi & ter-inject ke Camoufox (Headless)!`
            : `[${selectedRemoteNode.vpsLabel}] API Key OMOcaptcha tersimpan & diterapkan ke Master Camoufox.`
        );
        return;
      }

      const res = await api.request<{ status: CamoufoxStatus; verified: boolean }>(
        '/registration/camoufox/omo-api-key',
        {
          method: 'POST',
          body: JSON.stringify({
            apiKey: cleanKey || undefined,
            sourceProfilePath: customFirefoxProfilePath.trim() || undefined,
          }),
        }
      );
      setFirefoxProfileInfo((prev) => (prev ? { ...prev, camoufox: res.data.status } : prev));
      setCamoufoxOmoApiKey('');
      showToast(
        'success',
        res.data.verified
          ? 'API Key OMOcaptcha terenkripsi & berhasil di-inject otomatis ke Camoufox! Semua worker langsung siap.'
          : 'API Key OMOcaptcha tersimpan & diterapkan ke Master Camoufox.'
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal menyuntikkan API Key OMOcaptcha'
      );
    } finally {
      setInjectingCamoufoxOmoKey(false);
    }
  };

  const handleOpenCamoufoxMasterSetup = async () => {
    if (openingCamoufoxSetup) return;
    setOpeningCamoufoxSetup(true);
    try {
      if (isControllingRemote && selectedRemoteNode) {
        await dispatchRemoteVpsCommand<CamoufoxStatus>(
          selectedRemoteNode.nodeId,
          'OPEN_CAMOUFOX_MASTER_SETUP',
          {
            sourceProfilePath: effectiveCustomFirefoxPath.trim() || undefined,
          }
        );
        showToast(
          'success',
          `[${selectedRemoteNode.vpsLabel}] Jendela Setup Master Camoufox dibuka di desktop VPS! Klik Install Userscript + isi API key OMOcaptcha, lalu tutup jendela.`
        );
        return;
      }

      const res = await api.request<CamoufoxStatus>('/registration/camoufox/master-setup', {
        method: 'POST',
        body: JSON.stringify({
          sourceProfilePath: customFirefoxProfilePath.trim() || undefined,
        }),
      });
      setFirefoxProfileInfo((prev) => (prev ? { ...prev, camoufox: res.data } : prev));
      showToast(
        'success',
        'Jendela Setup Master Camoufox dibuka! Klik Install Userscript di Violentmonkey + masukkan API key OMOcaptcha, lalu tutup jendela Camoufox.'
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal membuka jendela Setup Master Camoufox'
      );
    } finally {
      setOpeningCamoufoxSetup(false);
    }
  };

  const handleRefreshCamoufoxStatus = async () => {
    try {
      if (isControllingRemote && selectedRemoteNode) {
        await dispatchRemoteVpsCommand(selectedRemoteNode.nodeId, 'GET_STATE', {});
        showToast('success', `[${selectedRemoteNode.vpsLabel}] Status Camoufox diperbarui.`);
        return;
      }
      const res = await api.request<CamoufoxStatus>('/registration/camoufox-info');
      setFirefoxProfileInfo((prev) => (prev ? { ...prev, camoufox: res.data } : prev));
      showToast(
        'success',
        res.data.masterProfile?.extensionStorageReady
          ? 'Master Camoufox SIAP! Violentmonkey & OMOcaptcha sudah aktif untuk semua worker.'
          : 'Status Camoufox diperbarui.'
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal memperbarui status Camoufox'
      );
    }
  };

  useEffect(() => {
    const camou = firefoxProfileInfo?.camoufox;
    const shouldPoll = Boolean(camou?.installing || camou?.masterProfile?.locked);
    if (!user || isControllingRemote || !shouldPoll) {
      return;
    }
    const wasInstalling = Boolean(camou?.installing);
    const wasSetupLocked = Boolean(camou?.masterProfile?.locked);
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const res = await api.request<CamoufoxStatus>('/registration/camoufox-info');
        if (!active) return;
        setFirefoxProfileInfo((prev) => (prev ? { ...prev, camoufox: res.data } : prev));
        if (wasInstalling && !res.data.installing) {
          if (res.data.installed && !res.data.installError) {
            showToast(
              'success',
              `Camoufox berhasil dipasang (${res.data.version ?? 'siap'}) dan siap digunakan!`
            );
          } else if (res.data.installError) {
            showToast('error', `Gagal memasang Camoufox: ${res.data.installError}`);
          }
        }
        if (wasSetupLocked && !res.data.masterProfile?.locked) {
          showToast(
            'success',
            res.data.masterProfile?.extensionStorageReady
              ? 'Setup Master Camoufox selesai! Seluruh worker kini mewarisi Violentmonkey & OMOcaptcha.'
              : 'Jendela Setup Master Camoufox ditutup.'
          );
        }
      } catch {
        // ignore transient poll errors
      }
    }, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [
    user,
    isControllingRemote,
    firefoxProfileInfo?.camoufox?.installing,
    firefoxProfileInfo?.camoufox?.masterProfile?.locked,
    showToast,
  ]);

  const handleSyncMasterFirefoxProfile = async () => {
    setSyncingMasterProfile(true);
    try {
      if (isControllingRemote && selectedRemoteNode) {
        const res = await dispatchRemoteVpsCommand<{
          exists: boolean;
          nonRobloxPlacesCount: number;
          nonRobloxCookiesCount: number;
          extensionCount: number;
          lastSanitizedRemoved?: { cookies: number; storage: number; history: number };
        }>(selectedRemoteNode.nodeId, 'SYNC_MASTER_PROFILE', {
          sourceProfilePath: effectiveCustomFirefoxPath.trim() || undefined,
        });
        const info = res.data;
        const rem = info?.lastSanitizedRemoved;
        showToast(
          'success',
          `[${selectedRemoteNode.vpsLabel}] Master Warm Profile siap (${info?.nonRobloxPlacesCount ?? 0} history web lain, ${info?.nonRobloxCookiesCount ?? 0} cookie non-Roblox, ${info?.extensionCount ?? 0} ekstensi). Dibersihkan: ${rem?.cookies ?? 0} cookie, ${rem?.history ?? 0} history, ${rem?.storage ?? 0} storage Roblox.`
        );
        return;
      }

      const res = await api.request<{
        exists: boolean;
        nonRobloxPlacesCount: number;
        nonRobloxCookiesCount: number;
        extensionCount: number;
        lastSanitizedRemoved?: { cookies: number; storage: number; history: number };
      }>('/registration/master-profile/sync', {
        method: 'POST',
        body: JSON.stringify({
          sourceProfilePath: customFirefoxProfilePath.trim() || undefined,
        }),
      });
      await loadFirefoxProfileInfo();
      const rem = res.data.lastSanitizedRemoved;
      showToast(
        'success',
        `Master Warm Profile siap (${res.data.nonRobloxPlacesCount} history web lain, ${res.data.nonRobloxCookiesCount} cookie non-Roblox, ${res.data.extensionCount} ekstensi). Dibersihkan: ${rem?.cookies ?? 0} cookie, ${rem?.history ?? 0} history, ${rem?.storage ?? 0} storage Roblox.`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal membuat Master Profile'
      );
    } finally {
      setSyncingMasterProfile(false);
    }
  };

  const handleResetWorkerProfiles = async () => {
    if (resettingWorkerProfiles) return;
    setResettingWorkerProfiles(true);
    try {
      if (isControllingRemote && selectedRemoteNode) {
        const r = await dispatchRemoteVpsCommand<{
          clearedFolders: number;
          skippedLockedFolders?: number;
        }>(selectedRemoteNode.nodeId, 'RESET_PROFILES', {});
        const cleared = r.data?.clearedFolders ?? 0;
        const skipped = r.data?.skippedLockedFolders ?? 0;
        showToast(
          skipped > 0 && cleared === 0 ? 'error' : 'success',
          skipped > 0
            ? `[${selectedRemoteNode.vpsLabel}] ${cleared} folder dibersihkan, ${skipped} dilewati karena Firefox masih terbuka.`
            : `[${selectedRemoteNode.vpsLabel}] Berhasil membersihkan ${cleared} folder profil worker sementara!`
        );
        return;
      }

      const r = await api.request<{
        clearedFolders: number;
        skippedLockedFolders?: number;
      }>('/registration/reset-profiles', {
        method: 'POST',
      });
      const cleared = r.data?.clearedFolders ?? 0;
      const skipped = r.data?.skippedLockedFolders ?? 0;
      showToast(
        skipped > 0 && cleared === 0 ? 'error' : 'success',
        skipped > 0
          ? `${cleared} folder profil dibersihkan, ${skipped} dilewati karena Firefox masih terbuka.`
          : `Berhasil membersihkan ${cleared} folder profil worker sementara!`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal reset profil');
    } finally {
      setResettingWorkerProfiles(false);
    }
  };

  const tryImportHProxyFromText = async (rawLine: string): Promise<string | null> => {
    const tokens = rawLine.trim().split(/\s+/);
    const key = tokens[0] || '';
    if (!key.startsWith('hpx_')) return null;
    const country = tokens[1] && /^[a-z]{2,3}$/i.test(tokens[1]) ? tokens[1].toUpperCase() : undefined;

    if (isControllingRemote && selectedRemoteNode) {
      const res = await dispatchRemoteVpsCommand<{
        lines: string[];
        proxyText: string;
        planName: string;
        dataGbRemaining: number | null;
      }>(selectedRemoteNode.nodeId, 'HPROXY_IMPORT', {
        apiKey: key,
        country,
        count: 20,
        stickyMinutes: 30,
        saveConfig: true,
      });
      const imported = res.data;
      if (!imported) throw new Error('Respons import HProxy remote kosong');
      setRemoteProxyDrafts((prev) => ({
        ...prev,
        [selectedRemoteNode.nodeId]: {
          useProxy: true,
          proxyText: imported.proxyText,
          dirty: false,
        },
      }));
      const gbText =
        imported.dataGbRemaining !== null ? ` (Sisa kuota: ${imported.dataGbRemaining} GB)` : '';
      showToast(
        'success',
        `[${selectedRemoteNode.vpsLabel}] Berhasil import ${imported.lines.length} proxy sticky dari ${imported.planName}${gbText}!`
      );
      return imported.proxyText;
    }

    const res = await api.request<{
      lines: string[];
      proxyText: string;
      planName: string;
      dataGbRemaining: number | null;
    }>('/registration/hproxy-import', {
      method: 'POST',
      body: JSON.stringify({
        apiKey: key,
        country,
        count: 20,
        stickyMinutes: 30,
        saveConfig: true,
      }),
    });
    setUseProxy(true);
    setProxyText(res.data.proxyText);
    const gbText =
      res.data.dataGbRemaining !== null ? ` (Sisa kuota: ${res.data.dataGbRemaining} GB)` : '';
    showToast(
      'success',
      `Berhasil import ${res.data.lines.length} proxy sticky dari ${res.data.planName}${gbText}!`
    );
    return res.data.proxyText;
  };

  const persistExpandedProxy = (nextText: string) => {
    if (isControllingRemote && selectedRemoteNode) {
      setRemoteProxyDrafts((prev) => ({
        ...prev,
        [selectedRemoteNode.nodeId]: { useProxy: true, proxyText: nextText, dirty: false },
      }));
      void dispatchRemoteVpsCommand(selectedRemoteNode.nodeId, 'SAVE_PROXY', {
        useProxy: true,
        proxyText: nextText,
      }).catch(() => {});
      return;
    }
    setProxyText(nextText);
    void api
      .request('/registration/proxy-config', {
        method: 'POST',
        body: JSON.stringify({ useProxy: true, proxyText: nextText }),
      })
      .catch(() => {});
  };

  const handleExpandStickyPorts = async () => {
    const collapsedText = effectiveProxyText
      .replace(/\\\r?\n/g, ' ')
      .replace(/\^\r?\n/g, ' ');
    const firstLine = collapsedText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    if (!firstLine) {
      showToast('error', 'Tempel 1 baris proxy, API Key hpx_..., atau perintah curl --proxy / -x terlebih dahulu.');
      return;
    }
    if (firstLine.startsWith('hpx_')) {
      try {
        await tryImportHProxyFromText(firstLine);
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal import dari HProxy API');
      }
      return;
    }
    const curlM = firstLine.match(/^curl(?:\.exe)?\b.*?(?:^|\s)(?:-x|--proxy)(?:\s+|=)(?:["']([^"']+)["']|(\S+))/i);
    const curlU = firstLine.match(/^curl(?:\.exe)?\b.*?(?:^|\s)(?:-U|--proxy-user)(?:\s+|=)(?:["']([^"']+)["']|(\S+))/i);
    let clean = (curlM ? curlM[1] || curlM[2] || '' : firstLine)
      .replace(/^["']|["']$/g, '')
      .trim();
    const userAuth = curlU ? (curlU[1] || curlU[2] || '').trim() : '';
    if (userAuth && !clean.includes('@')) {
      const protoM = clean.match(/^([a-z0-9]+:\/\/)(.+)$/i);
      clean = protoM ? `${protoM[1]}${userAuth}@${protoM[2]}` : `http://${userAuth}@${clean}`;
    }
    if (/([_-](?:hardsession|lockedsession|session|sessid|sess|ssid|sid)[_-])([A-Za-z0-9]+)/i.test(clean)) {
      const normalizedClean = /(?:^|[@:/])(?:[a-z0-9-]+\.)?hproxy\.com:9000(?=:|$|\/)/i.test(clean)
        ? clean.replace(/(hproxy\.com):9000(?=:|$|\/)/i, '$1:10000')
        : clean;
      const seed = Math.random().toString(36).slice(2, 6).padEnd(4, 'x');
      const lines = Array.from({ length: 20 }, (_, i) =>
        normalizedClean.replace(
          /([_-](?:hardsession|lockedsession|session|sessid|sess|ssid|sid)[_-])([A-Za-z0-9]+)/i,
          `$1${seed}p${String(i + 1).padStart(2, '0')}`
        )
      );
      persistExpandedProxy(lines.join('\n'));
      showToast('success', 'Berhasil ekspansi 20 sesi sticky unik & disimpan!');
      return;
    }
    if (/(?:^|[@:/])(?:[a-z0-9-]+\.)?hproxy\.com(?::|$)/i.test(clean)) {
      const seed = Math.random().toString(36).slice(2, 6).padEnd(4, 'x');
      const protoM = clean.match(/^(https?:\/\/|socks5?:\/\/)(.+)$/i);
      const proto = protoM ? protoM[1] : '';
      const body = (protoM ? protoM[2] : clean)
        .replace(/\/+$/, '')
        .replace(/(hproxy\.com):9000(?=:|$)/i, '$1:10000');
      const buildHProxyLine = (tok: string): string => {
        if (body.includes('@')) {
          const atIdx = body.lastIndexOf('@');
          const creds = body.slice(0, atIdx);
          const hostPort = body.slice(atIdx + 1);
          const colonIdx = creds.indexOf(':');
          if (colonIdx !== -1) {
            const u = creds.slice(0, colonIdx);
            const p = creds.slice(colonIdx + 1);
            return `${proto}${u}-session-${tok}:${p}@${hostPort}`;
          }
          return `${proto}${creds}-session-${tok}@${hostPort}`;
        }
        const parts = body.split(':');
        if (parts.length === 4) {
          const [p0, p1, p2, p3] = parts;
          const p3IsPort = /^\d{1,5}$/.test(p3) && Number(p3) >= 1 && Number(p3) <= 65535;
          const p1IsPort = /^\d{1,5}$/.test(p1) && Number(p1) >= 1 && Number(p1) <= 65535;
          if (p3IsPort && (!p1IsPort || (p2.includes('.') && !p0.includes('.')))) {
            return `${proto}${p0}-session-${tok}:${p1}:${p2}:${p3}`;
          }
          return `${proto}${p0}:${p1}:${p2}-session-${tok}:${p3}`;
        }
        return clean;
      };
      const lines = Array.from({ length: 20 }, (_, i) =>
        buildHProxyLine(`${seed}p${String(i + 1).padStart(2, '0')}`)
      );
      persistExpandedProxy(lines.join('\n'));
      showToast('success', 'Berhasil ekspansi 20 sesi sticky HProxy (port 10000) & disimpan!');
      return;
    }
    if (/(?:^|[@:/])(?:[a-z0-9-]+\.)?evomi(?:-proxy)?\.com(?::|$)/i.test(clean)) {
      const seed = Math.random().toString(36).slice(2, 6).padEnd(4, 'x');
      const protoM = clean.match(/^(https?:\/\/|socks5?:\/\/)(.+)$/i);
      const proto = protoM ? protoM[1] : '';
      const body = (protoM ? protoM[2] : clean).replace(/\/+$/, '');
      const buildEvomiLine = (tok: string): string => {
        if (body.includes('@')) {
          const atIdx = body.lastIndexOf('@');
          const creds = body.slice(0, atIdx);
          const hostPort = body.slice(atIdx + 1);
          const colonIdx = creds.indexOf(':');
          if (colonIdx !== -1) {
            const u = creds.slice(0, colonIdx);
            const p = creds.slice(colonIdx + 1);
            return `${proto}${u}:${p}_session-${tok}@${hostPort}`;
          }
          return `${proto}${creds}_session-${tok}@${hostPort}`;
        }
        const parts = body.split(':');
        if (parts.length === 4) {
          const [p0, p1, p2, p3] = parts;
          const p3IsPort = /^\d{1,5}$/.test(p3) && Number(p3) >= 1 && Number(p3) <= 65535;
          const p1IsPort = /^\d{1,5}$/.test(p1) && Number(p1) >= 1 && Number(p1) <= 65535;
          if (p3IsPort && (!p1IsPort || (p2.includes('.') && !p0.includes('.')))) {
            return `${proto}${p0}:${p1}_session-${tok}:${p2}:${p3}`;
          }
          return `${proto}${p0}:${p1}:${p2}:${p3}_session-${tok}`;
        }
        return clean;
      };
      const lines = Array.from({ length: 20 }, (_, i) =>
        buildEvomiLine(`${seed}p${String(i + 1).padStart(2, '0')}`)
      );
      persistExpandedProxy(lines.join('\n'));
      showToast('success', 'Berhasil ekspansi 20 sesi sticky Evomi unik & disimpan!');
      return;
    }
    const colonCount = clean.split(':').length - 1;
    const isFourPartHostPortUserPass = !clean.includes('@') && !clean.includes('//') && colonCount === 3;
    const m = !isFourPartHostPortUserPass ? clean.match(/^(.*?:)(\d{2,5})$/) : null;
    if (!m) {
      setEffectiveProxyText(clean);
      showToast('success', 'Format proxy dibersihkan.');
      return;
    }
    const basePort = Number(m[2]);
    const lines = Array.from({ length: 20 }, (_, i) => `${m[1]}${basePort + i}`);
    persistExpandedProxy(lines.join('\n'));
    showToast(
      'success',
      `Berhasil ekspansi 20 port sticky (${basePort}–${basePort + 19}) & disimpan!`
    );
  };

  const handleSaveProxyConfig = async () => {
    try {
      const firstLine = effectiveProxyText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find(Boolean);
      if (firstLine && firstLine.startsWith('hpx_')) {
        await tryImportHProxyFromText(firstLine);
        return;
      }
      if (isControllingRemote && selectedRemoteNode) {
        await dispatchRemoteVpsCommand(selectedRemoteNode.nodeId, 'SAVE_PROXY', {
          useProxy: effectiveUseProxy,
          proxyText: effectiveProxyText,
        });
        setRemoteProxyDrafts((prev) => ({
          ...prev,
          [selectedRemoteNode.nodeId]: {
            useProxy: effectiveUseProxy,
            proxyText: effectiveProxyText,
            dirty: false,
          },
        }));
        showToast(
          'success',
          `[${selectedRemoteNode.vpsLabel}] Daftar proxy terenkripsi berhasil disimpan!`
        );
        return;
      }
      await api.request('/registration/proxy-config', {
        method: 'POST',
        body: JSON.stringify({ useProxy, proxyText }),
      });
      showToast('success', 'Daftar proxy terenkripsi berhasil disimpan ke database!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menyimpan proxy');
    }
  };

  const handleStartBatchWorkers = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenLoading(true);
    try {
      let activeProxyText = effectiveProxyText;
      const firstProxyLine = activeProxyText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean);
      if (effectiveUseProxy && firstProxyLine && firstProxyLine.startsWith('hpx_')) {
        const imported = await tryImportHProxyFromText(firstProxyLine);
        if (imported) activeProxyText = imported;
      }

      const proxyList = activeProxyText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      if (isControllingRemote && selectedRemoteNode) {
        await dispatchRemoteVpsCommand(selectedRemoteNode.nodeId, 'SAVE_PROXY', {
          useProxy: effectiveUseProxy,
          proxyText: activeProxyText,
        }).catch(() => {});
        setRemoteProxyDrafts((prev) => ({
          ...prev,
          [selectedRemoteNode.nodeId]: {
            useProxy: effectiveUseProxy,
            proxyText: activeProxyText,
            dirty: false,
          },
        }));
        const remotePath = effectiveCustomFirefoxPath.trim();
        const remoteRes = await dispatchRemoteVpsCommand<BatchRunState>(
          selectedRemoteNode.nodeId,
          'BATCH_START',
          {
            usernamePrefix: genPrefix.trim(),
            usernameLength: genLength,
            passwordPrefix: genPasswordPrefix,
            passwordLength: genPasswordLength,
            birthDay,
            birthMonth,
            birthYear,
            gender,
            quantity: genQuantity,
            workerCount,
            browserVariant,
            clearProfileBeforeRun:
              browserVariant === 'FIREFOX_MAIN' ? false : clearProfileBeforeRun,
            customFirefoxProfilePath:
              (browserVariant === 'FIREFOX_MAIN' ||
                browserVariant === 'FIREFOX_MANUAL' ||
                browserVariant === 'CAMOUFOX_MANUAL') &&
              remotePath
                ? remotePath
                : undefined,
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
            purBrowserApiToken: purBrowserApiToken.trim() || undefined,
            purBrowserProfileId: purBrowserProfileId.trim() || undefined,
            useProxy: effectiveUseProxy,
            proxyList,
            proxyDataSaver,
            proxyBlockHeavyMedia,
            proxyStaticBypassMode,
            proxyStaticBypassRules,
            proxyDisableImages,
            signupUrlMode,
            autoCloseOnTryAgain,
            proxyOneAccountOneSticky,
            proxyStickyMode,
            proxyDistributionMode,
            autoSplitWindow,
            windowSplitMode,
            workerTimeoutSeconds,
            autoDepositToDiscord: selectedRemoteNode.discordAutoDepositEnabled,
          }
        );
        const startedState = remoteRes.data ?? remoteRes.node?.batchState;
        showToast(
          'success',
          `[${selectedRemoteNode.vpsLabel}] Memulai ${startedState?.activeWorkerCount ?? workerCount} Worker (${browserVariant}) untuk ${startedState?.totalTarget ?? genQuantity} akun!`
        );
        return;
      }

      void api
        .request('/registration/proxy-config', {
          method: 'POST',
          body: JSON.stringify({ useProxy, proxyText: activeProxyText }),
        })
        .catch(() => {});

      const res = await api.request<BatchRunState>('/registration/batch-start', {
        method: 'POST',
        body: JSON.stringify({
          usernamePrefix: genPrefix.trim(),
          usernameLength: genLength,
          passwordPrefix: genPasswordPrefix,
          passwordLength: genPasswordLength,
          birthDay,
          birthMonth,
          birthYear,
          gender,
          quantity: genQuantity,
          workerCount,
          browserVariant,
          clearProfileBeforeRun:
            browserVariant === 'FIREFOX_MAIN' ? false : clearProfileBeforeRun,
          customFirefoxProfilePath:
            (browserVariant === 'FIREFOX_MAIN' ||
              browserVariant === 'FIREFOX_MANUAL' ||
              browserVariant === 'CAMOUFOX_MANUAL') &&
            customFirefoxProfilePath.trim()
              ? customFirefoxProfilePath.trim()
              : undefined,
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
          purBrowserApiToken: purBrowserApiToken.trim() || undefined,
          purBrowserProfileId: purBrowserProfileId.trim() || undefined,
          useProxy,
          proxyList,
          proxyDataSaver,
          proxyBlockHeavyMedia,
          proxyStaticBypassMode,
          proxyStaticBypassRules,
          proxyDisableImages,
          signupUrlMode,
          autoCloseOnTryAgain,
          proxyOneAccountOneSticky,
          proxyStickyMode,
          proxyDistributionMode,
          autoSplitWindow,
          windowSplitMode,
          workerTimeoutSeconds,
          autoDepositToDiscord: discordStockStatus?.enabled,
        }),
      });
      setBatchState(res.data);
      showToast(
        'success',
        `Memulai ${res.data.activeWorkerCount} Worker (${browserVariant}) untuk ${res.data.totalTarget} akun!`
      );
      await loadCandidates(1);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal memulai Worker');
    } finally {
      setGenLoading(false);
    }
  };

  const handlePauseBatchWorkers = async () => {
    try {
      if (isControllingRemote && selectedRemoteNode) {
        await dispatchRemoteVpsCommand(selectedRemoteNode.nodeId, 'BATCH_PAUSE', {});
        showToast(
          'success',
          `[${selectedRemoteNode.vpsLabel}] Batch dijeda (Paused). Klik Resume untuk melanjutkan antrean.`
        );
        return;
      }
      const res = await api.request<BatchRunState>('/registration/batch-pause', {
        method: 'POST',
      });
      setBatchState(res.data);
      showToast('success', 'Batch dijeda (Paused). Klik Resume untuk melanjutkan antrean.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menjeda batch');
    }
  };

  const handleResumeBatchWorkers = async () => {
    try {
      if (isControllingRemote && selectedRemoteNode) {
        await dispatchRemoteVpsCommand(selectedRemoteNode.nodeId, 'BATCH_RESUME', {});
        showToast('success', `[${selectedRemoteNode.vpsLabel}] Batch dilanjutkan kembali (Resumed)!`);
        return;
      }
      const res = await api.request<BatchRunState>('/registration/batch-resume', {
        method: 'POST',
      });
      setBatchState(res.data);
      showToast('success', 'Batch dilanjutkan kembali (Resumed)!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal melanjutkan batch');
    }
  };

  const handleStopBatchWorkers = async () => {
    try {
      if (isControllingRemote && selectedRemoteNode) {
        await dispatchRemoteVpsCommand(selectedRemoteNode.nodeId, 'BATCH_STOP', {});
        showToast('success', `[${selectedRemoteNode.vpsLabel}] Seluruh Worker dihentikan.`);
        return;
      }
      const res = await api.request<BatchRunState>('/registration/batch-stop', {
        method: 'POST',
      });
      setBatchState(res.data);
      showToast('success', 'Seluruh Worker dihentikan.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menghentikan worker');
    }
  };

  // Smart adaptive polling untuk multi-worker batch status:
  // - 1.5s saat batch berjalan di tab Generator
  // - 5s saat batch berjalan di tab lain, 8s saat idle
  // - Berhenti saat tab browser tersembunyi (document.hidden), langsung refresh saat kembali aktif
  const isBatchRunning = Boolean(batchState?.running);
  useEffect(() => {
    if (!user) return;
    let active = true;

    const fetchBatch = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const res = await api.request<BatchRunState>('/registration/batch-status');
        if (active && res.data) {
          setBatchState(res.data);
        }
      } catch {
        // ignore
      }
    };

    void fetchBatch();
    const intervalMs = isBatchRunning ? (activeTab === 'generator' ? 1500 : 5000) : 8000;
    const timer = setInterval(() => {
      void fetchBatch();
    }, intervalMs);

    const onVisibilityChange = () => {
      if (!document.hidden) {
        void fetchBatch();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user, isBatchRunning, activeTab]);

  // Polling Daftar VPS Worker Remote (+ mode fast-watch saat mengontrol node remote di Generator)
  useEffect(() => {
    if (!user) return;
    let active = true;
    const pollNodes = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (active) await loadRemoteVpsNodes();
    };
    void pollNodes();
    const intervalMs =
      activeTab === 'generator' ? (targetVpsNodeId !== 'LOCAL' ? 1500 : 4000) : 10000;
    const timer = setInterval(() => {
      void pollNodes();
    }, intervalMs);
    const onVisibilityChange = () => {
      if (!document.hidden) {
        void pollNodes();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user, activeTab, targetVpsNodeId, loadRemoteVpsNodes]);

  const handlePruneFailedCandidates = async () => {
    try {
      const res = await api.request<{ deletedCount: number }>(
        '/generator/candidates/prune-failed',
        { method: 'POST' }
      );
      showToast(
        'success',
        `Berhasil membersihkan ${res.data.deletedCount} kandidat berstatus FAILED.`
      );
      await loadCandidates(1);
      if (selectedJob) {
        const j = await api.request<RegistrationJob>(`/generator/jobs/${selectedJob.id}`);
        setSelectedJob(j.data);
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal membersihkan kandidat FAILED');
    }
  };

  const handleRegenerateCandidate = async (id: string) => {
    try {
      await api.request(`/generator/candidates/${id}/regenerate`, { method: 'POST' });
      showToast('success', 'Candidate username and vault password regenerated');
      await loadCandidates(candidatesMeta.page);
      if (selectedJob) {
        const j = await api.request<RegistrationJob>(`/generator/jobs/${selectedJob.id}`);
        setSelectedJob(j.data);
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Regeneration failed');
    }
  };

  const handleInspectJob = async (jobId: string) => {
    try {
      const res = await api.request<RegistrationJob>(`/generator/jobs/${jobId}`);
      setSelectedJob(res.data);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to inspect job');
    }
  };

  const handleJobAction = async (jobId: string, action: 'pause' | 'resume' | 'cancel') => {
    try {
      const res = await api.request<RegistrationJob>(`/generator/jobs/${jobId}/${action}`, {
        method: 'POST',
      });
      showToast('success', `Job ${action}d (${res.data.status})`);
      await loadJobs(jobsMeta.page);
      if (selectedJob?.id === jobId) {
        setSelectedJob(res.data);
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : `Failed to ${action} job`);
    }
  };

  const openSupervisedWorkflow = async (candidateId: string) => {
    try {
      const [res, statusRes] = await Promise.all([
        api.request<SupervisedChecklistPackage>(`/registration/${candidateId}/checklist`),
        api.request<AssistedSessionStatus | null>(`/registration/${candidateId}/assist-status`),
      ]);
      setSupervisedPkg(res.data);
      setAssistedSession(statusRes.data);
      setConfirmRobloxUsername(res.data.candidateUsername);
      setConfirmRobloxUserId('');
      setConfirmCookie('');
      setConfirmNotes('');
      setShowVaultPassword(false);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load checklist');
    }
  };

  const handleStartAssistedBrowser = async (candidateId: string) => {
    try {
      await openSupervisedWorkflow(candidateId);
      const res = await api.request<AssistedSessionStatus>(
        `/registration/${candidateId}/assist-browser`,
        { method: 'POST' }
      );
      setAssistedSession(res.data);
      showToast('success', 'Membuka browser & mengisi formulir CreateAccount secara otomatis...');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to start browser assist');
    }
  };

  // Poll assisted browser session while active
  useEffect(() => {
    if (!assistedSession) return;
    if (
      assistedSession.status !== 'LAUNCHING' &&
      assistedSession.status !== 'FORM_FILLED_WAITING_HUMAN' &&
      assistedSession.status !== 'CAPTURED_SAVING'
    ) {
      return;
    }

    const timer = setInterval(async () => {
      try {
        const res = await api.request<AssistedSessionStatus | null>(
          `/registration/${assistedSession.candidateId}/assist-status`
        );
        if (res.data) {
          setAssistedSession(res.data);
          if (res.data.status === 'COMPLETED') {
            showToast(
              'success',
              `Terdaftar! Format tersimpan: ${res.data.robloxUsername}:password:cookie`
            );
            void loadCandidates(candidatesMeta.page);
            void loadJobs(jobsMeta.page);
            void loadAccounts(accountsMeta.page);
          }
        }
      } catch {
        // ignore polling error
      }
    }, 1500);

    return () => clearInterval(timer);
  }, [
    assistedSession,
    candidatesMeta.page,
    jobsMeta.page,
    accountsMeta.page,
    loadCandidates,
    loadJobs,
    loadAccounts,
    showToast,
  ]);

  const handleCopyAccountFormatted = async (accountId: string) => {
    try {
      const res = await api.request<{ formatted: string }>(
        `/accounts/${accountId}/formatted-credential`
      );
      await navigator.clipboard.writeText(res.data.formatted);
      showToast('success', 'Copied username:password:cookie to clipboard!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to copy credential');
    }
  };

  const handleExportAllFormatted = async () => {
    try {
      const res = await api.request<{ count: number; text: string }>('/accounts/export-formatted');
      setExportModalText(res.data.text || 'Belum ada akun terdaftar.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to export accounts');
    }
  };

  const handleConfirmRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supervisedPkg) return;
    try {
      const res = await api.request<{ formattedCredential?: string }>(
        `/registration/${supervisedPkg.candidateId}/confirm`,
        {
          method: 'POST',
          body: JSON.stringify({
            robloxUserId: confirmRobloxUserId,
            robloxUsername: confirmRobloxUsername,
            cookie: confirmCookie || null,
            category: confirmCategory,
            verificationStatus: 'VERIFIED',
            notes: confirmNotes || 'Confirmed via Human-Supervised Registration Workflow',
          }),
        }
      );
      showToast(
        'success',
        `Account ${confirmRobloxUsername} confirmed & saved (username:password:cookie)!`
      );
      if (res.data.formattedCredential) {
        setExportModalText(res.data.formattedCredential);
      }
      setSupervisedPkg(null);
      await loadCandidates(candidatesMeta.page);
      await loadJobs(jobsMeta.page);
      if (selectedJob) {
        const j = await api.request<RegistrationJob>(`/generator/jobs/${selectedJob.id}`);
        setSelectedJob(j.data);
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Confirmation failed');
    }
  };

  const handleMarkVerificationRequired = async () => {
    if (!supervisedPkg) return;
    try {
      await api.request(`/registration/${supervisedPkg.candidateId}/mark-verification-required`, {
        method: 'POST',
        body: JSON.stringify({
          notes: confirmNotes || 'Additional human verification required on Roblox.com',
        }),
      });
      showToast('success', 'Candidate marked as Verification Required');
      setSupervisedPkg(null);
      await loadCandidates(candidatesMeta.page);
      await loadJobs(jobsMeta.page);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const handleCreateManualAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const tags = newAccTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await api.request('/accounts', {
        method: 'POST',
        body: JSON.stringify({
          robloxUsername: newAccUsername,
          robloxUserId: newAccUserId || null,
          password: newAccPassword || null,
          category: newAccCategory,
          registrationStatus: 'REGISTERED',
          verificationStatus: 'VERIFIED',
          notes: newAccNotes || null,
          tags,
        }),
      });
      showToast('success', `Account ${newAccUsername} created`);
      setShowCreateAccountModal(false);
      setNewAccUsername('');
      setNewAccUserId('');
      setNewAccPassword('');
      setNewAccNotes('');
      await loadAccounts(1);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to create account');
    }
  };

  const handleUpdateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    try {
      await api.request(`/accounts/${selectedAccount.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          category: selectedAccount.category,
          registrationStatus: selectedAccount.registrationStatus,
          verificationStatus: selectedAccount.verificationStatus,
          notes: selectedAccount.notes,
          tags: selectedAccount.tags,
        }),
      });
      showToast('success', `Account ${selectedAccount.robloxUsername} updated`);
      setSelectedAccount(null);
      await loadAccounts(accountsMeta.page);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update account');
    }
  };

  const handleDeleteAccount = async (id: string) => {
    try {
      await api.request(`/accounts/${id}`, { method: 'DELETE' });
      showToast('success', 'Account soft-deleted');
      if (selectedAccount?.id === id) setSelectedAccount(null);
      setSelectedAccountIds((prev) => prev.filter((sid) => sid !== id));
      await loadAccounts(accountsMeta.page);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleToggleAccountSelection = (id: string, shiftKey = false) => {
    const anchorId = lastSelectedAccountIdRef.current;
    if (shiftKey && anchorId && anchorId !== id) {
      const startIdx = accounts.findIndex((a) => a.id === anchorId);
      const endIdx = accounts.findIndex((a) => a.id === id);
      if (startIdx !== -1 && endIdx !== -1) {
        const [lo, hi] = startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
        const rangeIds = accounts.slice(lo, hi + 1).map((a) => a.id);
        setSelectedAccountIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
        lastSelectedAccountIdRef.current = id;
        return;
      }
    }

    setSelectedAccountIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    lastSelectedAccountIdRef.current = id;
  };

  const handleToggleSelectPage = () => {
    const pageIds = accounts.map((a) => a.id);
    if (pageIds.length === 0) return;
    const allSelected = pageIds.every((id) => selectedAccountIds.includes(id));
    if (allSelected) {
      const pageSet = new Set(pageIds);
      setSelectedAccountIds((prev) => prev.filter((id) => !pageSet.has(id)));
    } else {
      setSelectedAccountIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const handleSelectAllFiltered = async () => {
    try {
      const q = new URLSearchParams();
      if (accSearch) q.set('search', accSearch);
      if (accCategoryFilter) q.set('category', accCategoryFilter);
      if (accRegStatusFilter) q.set('registrationStatus', accRegStatusFilter);
      if (accVerifStatusFilter) q.set('verificationStatus', accVerifStatusFilter);
      const res = await api.request<{ ids: string[]; total: number }>(
        `/accounts/ids?${q.toString()}`
      );
      setSelectedAccountIds(res.data.ids);
      showToast('success', `${res.data.ids.length} akun sesuai filter dipilih.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal memilih semua akun');
    }
  };

  const handleBulkCopySelected = async () => {
    if (selectedAccountIds.length === 0) return;
    try {
      const res = await api.request<{ count: number; text: string }>(
        '/accounts/bulk-export-formatted',
        {
          method: 'POST',
          body: JSON.stringify({ ids: selectedAccountIds }),
        }
      );
      await navigator.clipboard.writeText(res.data.text);
      showToast(
        'success',
        `Disalin ${res.data.count} akun (username:password:cookie) ke clipboard!`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menyalin akun terpilih');
    }
  };

  const handleBulkExportSelected = async () => {
    if (selectedAccountIds.length === 0) return;
    try {
      const res = await api.request<{ count: number; text: string }>(
        '/accounts/bulk-export-formatted',
        {
          method: 'POST',
          body: JSON.stringify({ ids: selectedAccountIds }),
        }
      );
      setExportModalText(res.data.text || 'Tidak ada akun terpilih.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal ekspor akun terpilih');
    }
  };

  const handleBulkUpdateCategory = async (category: string) => {
    if (selectedAccountIds.length === 0) return;
    try {
      const res = await api.request<{ updatedCount: number }>('/accounts/bulk-update', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedAccountIds, category }),
      });
      showToast(
        'success',
        `Kategori ${res.data.updatedCount} akun diubah menjadi ${category}.`
      );
      await loadAccounts(accountsMeta.page);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal memperbarui kategori');
    }
  };

  const handleBulkDeleteSelected = async () => {
    if (selectedAccountIds.length === 0) return;
    try {
      const res = await api.request<{ deletedCount: number }>('/accounts/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedAccountIds }),
      });
      showToast('success', `${res.data.deletedCount} akun berhasil dihapus.`);
      setSelectedAccountIds([]);
      await loadAccounts(1);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menghapus akun terpilih');
    }
  };

  const handleDeleteAllAccounts = async () => {
    try {
      const res = await api.request<{ deletedCount: number }>('/accounts/delete-all', {
        method: 'POST',
      });
      showToast(
        'success',
        `Seluruh ${res.data.deletedCount} akun berhasil dihapus dari Account Vault.`
      );
      setSelectedAccount(null);
      setSelectedAccountIds([]);
      await loadAccounts(1);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menghapus seluruh akun');
    }
  };

  const handleTakeAndDeleteAccounts = async (
    quantity: number,
    order: 'oldest' | 'newest'
  ) => {
    if (takingAccounts) return;
    setTakingAccounts(true);
    try {
      const res = await api.request<{
        takenCount: number;
        remainingCount: number;
        takenIds: string[];
        lines: string[];
        text: string;
      }>('/accounts/take', {
        method: 'POST',
        body: JSON.stringify({
          quantity,
          order,
          search: accSearch || undefined,
          category: accCategoryFilter || undefined,
          registrationStatus: accRegStatusFilter || undefined,
          verificationStatus: accVerifStatusFilter || undefined,
        }),
      });

      if (res.data.takenCount === 0 || !res.data.text) {
        showToast('error', 'Tidak ada akun yang cocok untuk diambil.');
        return;
      }

      // 1) Otomatis download file .TXT sebagai backup aman karena akun langsung dihapus dari tabel
      downloadExportFile(res.data.text, 'txt');
      // 2) Buka modal export agar user juga bisa langsung klik Copy All atau ganti format
      setExportModalText(res.data.text);

      const takenSet = new Set(res.data.takenIds);
      setSelectedAccountIds((prev) => prev.filter((id) => !takenSet.has(id)));
      if (selectedAccount && takenSet.has(selectedAccount.id)) {
        setSelectedAccount(null);
      }

      await loadAccounts(1);
      showToast(
        'success',
        `Berhasil mengambil & menghapus ${res.data.takenCount} akun dari tabel (file .TXT terunduh, sisa stok: ${res.data.remainingCount} akun)!`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal mengambil & menghapus akun');
    } finally {
      setTakingAccounts(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsData) return;
    try {
      const res = await api.request<Record<string, any>>('/settings', {
        method: 'PATCH',
        body: JSON.stringify({ generator: settingsData.generator }),
      });
      setSettingsData(res.data);
      showToast('success', 'Generator settings persisted');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save settings');
    }
  };

  const handleChangePassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<boolean> => {
    try {
      await api.request('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      showToast('success', 'Password akun berhasil diperbarui!');
      return true;
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal mengubah password');
      return false;
    }
  };

  if (authLoading) {
    return (
      <div className="aax-theme min-h-screen flex flex-col items-center justify-center gap-3 font-mono text-xs font-extrabold rage-grid-bg">
        <div className="aax-card flex h-12 w-12 items-center justify-center bg-[#ffc533] text-[#0a1f3d]">
          <Shield className="h-6 w-6 animate-bounce" />
        </div>
        <span className="aax-pill px-4 py-1.5">INITIALIZING RAGE CORE ENGINE...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        loginUsername={loginUsername}
        setLoginUsername={setLoginUsername}
        loginPassword={loginPassword}
        setLoginPassword={setLoginPassword}
        loginError={loginError}
        isLocalAccess={isLocalAccess}
        onSubmit={handleLogin}
      />
    );
  }

  return (
    <SidebarLayout
      user={user}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      batchState={batchState}
      jobsTotal={jobsMeta.total}
      accountsTotal={accountsMeta.total}
      discordStockTotal={discordStockStatus?.totalInDiscordStock ?? discordStockMeta.total}
      accountHistoryTotal={accountHistorySummary?.total ?? accountHistoryMeta.total}
      toast={toast}
      onDismissToast={() => setToast(null)}
      onExportAll={() => void handleExportAllFormatted()}
      onLogout={() => void handleLogout()}
    >
      {activeTab === 'generator' && (
        <GeneratorWorkspace
          genPrefix={genPrefix}
          setGenPrefix={setGenPrefix}
          genLength={genLength}
          setGenLength={setGenLength}
          genPasswordPrefix={genPasswordPrefix}
          setGenPasswordPrefix={setGenPasswordPrefix}
          genPasswordLength={genPasswordLength}
          setGenPasswordLength={setGenPasswordLength}
          birthDay={birthDay}
          setBirthDay={setBirthDay}
          birthMonth={birthMonth}
          setBirthMonth={setBirthMonth}
          birthYear={birthYear}
          setBirthYear={setBirthYear}
          gender={gender}
          setGender={setGender}
          genQuantity={genQuantity}
          setGenQuantity={setGenQuantity}
          workerCount={workerCount}
          setWorkerCount={setWorkerCount}
          browserVariant={browserVariant}
          setBrowserVariant={setBrowserVariant}
          clearProfileBeforeRun={clearProfileBeforeRun}
          setClearProfileBeforeRun={setClearProfileBeforeRun}
          autoSplitWindow={autoSplitWindow}
          setAutoSplitWindow={setAutoSplitWindow}
          windowSplitMode={windowSplitMode}
          setWindowSplitMode={setWindowSplitMode}
          workerTimeoutSeconds={workerTimeoutSeconds}
          setWorkerTimeoutSeconds={setWorkerTimeoutSeconds}
          firefoxProfileInfo={effectiveFirefoxProfileInfo}
          customFirefoxProfilePath={effectiveCustomFirefoxPath}
          setCustomFirefoxProfilePath={setEffectiveCustomFirefoxPath}
          useMasterWarmProfile={useMasterWarmProfile}
          setUseMasterWarmProfile={setUseMasterWarmProfile}
          camoufoxUseGeoIp={camoufoxUseGeoIp}
          setCamoufoxUseGeoIp={setCamoufoxUseGeoIp}
          camoufoxHeadless={camoufoxHeadless}
          setCamoufoxHeadless={setCamoufoxHeadless}
          fingerprintChromiumUseGeoIp={fingerprintChromiumUseGeoIp}
          setFingerprintChromiumUseGeoIp={setFingerprintChromiumUseGeoIp}
          fingerprintChromiumHeadless={fingerprintChromiumHeadless}
          setFingerprintChromiumHeadless={setFingerprintChromiumHeadless}
          installingFingerprintChromium={
            installingFingerprintChromium ||
            Boolean(effectiveFirefoxProfileInfo?.fingerprintChromium?.installing)
          }
          onInstallFingerprintChromium={(replace) =>
            void handleInstallFingerprintChromium(replace)
          }
          onInjectFingerprintChromiumOmoApiKey={() =>
            void handleInjectFingerprintChromiumOmoApiKey()
          }
          chromeFingerprintUseGeoIp={chromeFingerprintUseGeoIp}
          setChromeFingerprintUseGeoIp={setChromeFingerprintUseGeoIp}
          chromeFingerprintHeadless={chromeFingerprintHeadless}
          setChromeFingerprintHeadless={setChromeFingerprintHeadless}
          chromeFingerprintCompactApp={chromeFingerprintCompactApp}
          setChromeFingerprintCompactApp={setChromeFingerprintCompactApp}
          chromeManualAutofillMode={chromeManualAutofillMode}
          setChromeManualAutofillMode={setChromeManualAutofillMode}
          chromeManualNoDebugPort={chromeManualNoDebugPort}
          setChromeManualNoDebugPort={setChromeManualNoDebugPort}
          purBrowserApiUrl={purBrowserApiUrl}
          setPurBrowserApiUrl={setPurBrowserApiUrl}
          purBrowserProfileId={purBrowserProfileId}
          setPurBrowserProfileId={setPurBrowserProfileId}
          purBrowserApiToken={purBrowserApiToken}
          setPurBrowserApiToken={setPurBrowserApiToken}
          purBrowserStatus={purBrowserStatus}
          checkingPurBrowser={checkingPurBrowser}
          onCheckPurBrowserStatus={() => void handleCheckPurBrowserStatus()}
          installingCamoufox={
            installingCamoufox || Boolean(effectiveFirefoxProfileInfo?.camoufox?.installing)
          }
          onInstallCamoufox={(replace) => void handleInstallCamoufox(replace)}
          openingCamoufoxSetup={openingCamoufoxSetup}
          onOpenCamoufoxMasterSetup={() => void handleOpenCamoufoxMasterSetup()}
          onRefreshCamoufoxStatus={() => void handleRefreshCamoufoxStatus()}
          camoufoxOmoApiKey={camoufoxOmoApiKey}
          setCamoufoxOmoApiKey={setCamoufoxOmoApiKey}
          injectingCamoufoxOmoKey={injectingCamoufoxOmoKey}
          onInjectCamoufoxOmoApiKey={() => void handleInjectCamoufoxOmoApiKey()}
          syncingMasterProfile={syncingMasterProfile}
          onSyncMasterProfile={() => void handleSyncMasterFirefoxProfile()}
          chromeExtInfo={chromeExtInfo}
          syncingChromeExt={syncingChromeExt}
          onSyncChromeExtensions={() => void handleSyncChromeExtensions()}
          onOpenChromeMainSetup={(engine) => void handleOpenChromeMainSetup(engine)}
          resettingWorkerProfiles={resettingWorkerProfiles}
          onResetWorkerProfiles={() => void handleResetWorkerProfiles()}
          manualBookmarkletHref={manualBookmarkletHref}
          manualUserscriptUrl={manualUserscriptUrl}
          useProxy={effectiveUseProxy}
          setUseProxy={setEffectiveUseProxy}
          proxyText={effectiveProxyText}
          setProxyText={setEffectiveProxyText}
          proxyDataSaver={proxyDataSaver}
          setProxyDataSaver={setProxyDataSaver}
          proxyBlockHeavyMedia={proxyBlockHeavyMedia}
          setProxyBlockHeavyMedia={setProxyBlockHeavyMedia}
          proxyStaticBypassMode={proxyStaticBypassMode}
          setProxyStaticBypassMode={setProxyStaticBypassMode}
          proxyStaticBypassRules={proxyStaticBypassRules}
          setProxyStaticBypassRules={setProxyStaticBypassRules}
          proxyDisableImages={proxyDisableImages}
          setProxyDisableImages={setProxyDisableImages}
          signupUrlMode={signupUrlMode}
          setSignupUrlMode={setSignupUrlMode}
          autoCloseOnTryAgain={autoCloseOnTryAgain}
          setAutoCloseOnTryAgain={setAutoCloseOnTryAgain}
          proxyOneAccountOneSticky={proxyOneAccountOneSticky}
          setProxyOneAccountOneSticky={setProxyOneAccountOneSticky}
          proxyStickyMode={proxyStickyMode}
          setProxyStickyMode={setProxyStickyMode}
          proxyDistributionMode={proxyDistributionMode}
          setProxyDistributionMode={setProxyDistributionMode}
          onExpandStickyPorts={() => void handleExpandStickyPorts()}
          onSaveProxyConfig={() => void handleSaveProxyConfig()}
          genLoading={genLoading}
          batchState={effectiveBatchState}
          onStartBatchWorkers={handleStartBatchWorkers}
          onPauseBatchWorkers={() => void handlePauseBatchWorkers()}
          onResumeBatchWorkers={() => void handleResumeBatchWorkers()}
          onStopBatchWorkers={() => void handleStopBatchWorkers()}
          onGenerateCandidatesOnly={() => void handleGenerateCandidatesOnly()}
          onExportAllFormatted={() => void handleExportAllFormatted()}
          candidates={candidates}
          candidatesMeta={candidatesMeta}
          candidateSearch={candidateSearch}
          setCandidateSearch={setCandidateSearch}
          candidateStateFilter={candidateStateFilter}
          setCandidateStateFilter={setCandidateStateFilter}
          onLoadCandidates={(p) => void loadCandidates(p)}
          onPruneFailedCandidates={() => void handlePruneFailedCandidates()}
          onRegenerateCandidate={(id) => void handleRegenerateCandidate(id)}
          onStartAssistedBrowser={(id) => void handleStartAssistedBrowser(id)}
          onOpenSupervisedWorkflow={(id) => void openSupervisedWorkflow(id)}
          onNotify={showToast}
          discordStockStatus={discordStockStatus}
          discordStockBusy={discordStockBusy}
          onToggleAutoDepositDiscord={(enabled) => void handleToggleAutoDepositDiscord(enabled)}
          onUpdateDiscordInterval={(m) => void handleUpdateDiscordInterval(m)}
          onDepositDiscordNow={() => void handleDepositDiscordNow()}
          targetVpsNodeId={targetVpsNodeId}
          onSelectTargetVps={handleSelectTargetVps}
          remoteVpsNodes={remoteVpsNodes}
          onRemoveRemoteVpsNode={(id) => void handleRemoveRemoteVpsNode(id)}
        />
      )}

      {activeTab === 'jobs' && (
        <JobsView
          jobs={jobs}
          jobsMeta={jobsMeta}
          selectedJob={selectedJob}
          onLoadJobs={(p) => void loadJobs(p)}
          onInspectJob={(id) => void handleInspectJob(id)}
          onJobAction={(id, action) => void handleJobAction(id, action)}
          onCloseSelectedJob={() => setSelectedJob(null)}
          onOpenSupervisedWorkflow={(id) => void openSupervisedWorkflow(id)}
        />
      )}

      {activeTab === 'accounts' && (
        <AccountsView
          user={user}
          accounts={accounts}
          accountsMeta={accountsMeta}
          accSearch={accSearch}
          setAccSearch={setAccSearch}
          accCategoryFilter={accCategoryFilter}
          setAccCategoryFilter={setAccCategoryFilter}
          accRegStatusFilter={accRegStatusFilter}
          setAccRegStatusFilter={setAccRegStatusFilter}
          accVerifStatusFilter={accVerifStatusFilter}
          setAccVerifStatusFilter={setAccVerifStatusFilter}
          accSortBy={accSortBy}
          setAccSortBy={setAccSortBy}
          accSortOrder={accSortOrder}
          onToggleSortOrder={() => setAccSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
          accPageSize={accPageSize}
          onChangeAccPageSize={(nextSize) => {
            setAccPageSize(nextSize);
            try {
              localStorage.setItem('rage_accounts_page_size', String(nextSize));
            } catch {
              // ignore
            }
            void loadAccounts(1, nextSize);
          }}
          onLoadAccounts={(p) => void loadAccounts(p)}
          onExportAllFormatted={() => void handleExportAllFormatted()}
          onOpenCreateModal={() => setShowCreateAccountModal(true)}
          onCopyAccountFormatted={(id) => void handleCopyAccountFormatted(id)}
          onSelectAccount={(acc) => setSelectedAccount(acc)}
          onDeleteAccount={(id) => void handleDeleteAccount(id)}
          selectedAccountIds={selectedAccountIds}
          onToggleAccountSelection={handleToggleAccountSelection}
          onToggleSelectPage={handleToggleSelectPage}
          onSelectAllFiltered={() => void handleSelectAllFiltered()}
          onClearSelection={() => setSelectedAccountIds([])}
          onBulkCopySelected={() => void handleBulkCopySelected()}
          onBulkExportSelected={() => void handleBulkExportSelected()}
          onBulkUpdateCategory={(cat) => void handleBulkUpdateCategory(cat)}
          onBulkDeleteSelected={() => void handleBulkDeleteSelected()}
          onDeleteAllAccounts={() => void handleDeleteAllAccounts()}
          onTakeAndDeleteAccounts={(qty, ord) => void handleTakeAndDeleteAccounts(qty, ord)}
          takingAccounts={takingAccounts}
          vaultHubStatus={vaultHubStatus}
          vaultHubBusy={vaultHubBusy}
          onSaveVaultHubConfig={(cfg) => void handleSaveVaultHubConfig(cfg)}
          onTestVaultHub={(cfg) => void handleTestVaultHub(cfg)}
          onPushVaultHubNow={() => void handlePushVaultHubNow()}
          onRegenerateVaultHubSecret={() => void handleRegenerateVaultHubSecret()}
          wsrbSyncStatus={wsrbSyncStatus}
          wsrbFolders={wsrbFolders}
          wsrbAccountLimit={wsrbAccountLimit}
          wsrbBusy={wsrbBusy}
          onLoadWsrbFolders={(o) => void handleLoadWsrbFolders(o)}
          onSaveWsrbConfig={(cfg) => void handleSaveWsrbConfig(cfg)}
          onPushWsrbNow={() => void handlePushWsrbNow()}
          onCopyToast={(msg) => showToast('success', msg)}
        />
      )}

      {activeTab === 'discord-stock' && (
        <DiscordStockView
          user={user}
          status={discordStockStatus}
          items={discordStockItems}
          meta={discordStockMeta}
          search={discordStockSearch}
          setSearch={setDiscordStockSearch}
          syncFilter={discordStockSyncFilter}
          setSyncFilter={setDiscordStockSyncFilter}
          busy={discordStockBusy}
          onToggleAutoDeposit={(enabled) => void handleToggleAutoDepositDiscord(enabled)}
          onUpdateIntervalMinutes={(m) => void handleUpdateDiscordInterval(m)}
          onSaveRemoteConfig={(cfg) => void handleSaveRemoteDiscordConfig(cfg)}
          onTestRemoteConnection={(cfg) => void handleTestRemoteDiscordConnection(cfg)}
          onDepositNow={() => void handleDepositDiscordNow()}
          onSyncPendingToBot={() => void handleSyncPendingDiscordBot()}
          onLoadPage={(p) => void loadDiscordStockList(p)}
          onExportAll={() => void handleExportDiscordStock()}
          onCopyItemFormatted={(id) => void handleCopyDiscordStockItem(id)}
          onDeleteItem={(id) => void handleDeleteDiscordStockItem(id)}
          onClearAll={() => void handleClearAllDiscordStock()}
          onTakeAndDeleteStock={(qty, ord) => void handleTakeAndDeleteDiscordStock(qty, ord)}
          onReturnToVault={(qty, ord) => void handleReturnDiscordStockToVault(qty, ord)}
          onReturnItemToVault={(id) => void handleReturnSingleDiscordItemToVault(id)}
        />
      )}

      {activeTab === 'history' && (
        <AccountHistoryView
          user={user}
          items={accountHistoryItems}
          summary={accountHistorySummary}
          meta={accountHistoryMeta}
          search={historySearch}
          setSearch={setHistorySearch}
          dispositionFilter={historyDisposition}
          setDispositionFilter={setHistoryDisposition}
          busy={historyBusy}
          onLoadPage={(p) => void loadAccountHistory(p)}
          onCopyItemFormatted={(id) => void handleCopyHistoryItem(id)}
          onExportFiltered={() => void handleExportAccountHistory()}
          onDeleteItem={(id) => void handleDeleteHistoryItem(id)}
          onClearFiltered={() => void handleClearAccountHistory()}
        />
      )}

      {activeTab === 'bulk-tools' && (
        <BulkToolsView
          user={user}
          busy={bulkToolsBusy}
          onBulkImport={handleBulkToolsImport}
          onBulkDelete={handleBulkToolsDelete}
        />
      )}

      {activeTab === 'logs' && (
        <LogsView
          logSubTab={logSubTab}
          setLogSubTab={setLogSubTab}
          activityLogs={activityLogs}
          logsMeta={logsMeta}
          regEvents={regEvents}
          regEventsMeta={regEventsMeta}
          onLoadLogsAndHistory={(p) => void loadLogsAndHistory(p)}
        />
      )}

      {activeTab === 'settings' && (
        <SettingsView
          settingsData={settingsData}
          setSettingsData={setSettingsData}
          healthData={healthData}
          onSaveSettings={handleSaveSettings}
          onChangePassword={handleChangePassword}
        />
      )}

      <Modals
        supervisedPkg={supervisedPkg}
        onCloseSupervised={() => setSupervisedPkg(null)}
        assistedSession={assistedSession}
        showVaultPassword={showVaultPassword}
        onToggleVaultPassword={() => setShowVaultPassword((prev) => !prev)}
        onStartAssistedBrowser={(id) => void handleStartAssistedBrowser(id)}
        confirmRobloxUserId={confirmRobloxUserId}
        setConfirmRobloxUserId={setConfirmRobloxUserId}
        confirmRobloxUsername={confirmRobloxUsername}
        setConfirmRobloxUsername={setConfirmRobloxUsername}
        confirmCookie={confirmCookie}
        setConfirmCookie={setConfirmCookie}
        confirmCategory={confirmCategory}
        setConfirmCategory={setConfirmCategory}
        confirmNotes={confirmNotes}
        setConfirmNotes={setConfirmNotes}
        onConfirmRegistration={handleConfirmRegistration}
        onMarkVerificationRequired={() => void handleMarkVerificationRequired()}
        showCreateAccountModal={showCreateAccountModal}
        onCloseCreateAccount={() => setShowCreateAccountModal(false)}
        newAccUsername={newAccUsername}
        setNewAccUsername={setNewAccUsername}
        newAccUserId={newAccUserId}
        setNewAccUserId={setNewAccUserId}
        newAccPassword={newAccPassword}
        setNewAccPassword={setNewAccPassword}
        newAccCategory={newAccCategory}
        setNewAccCategory={setNewAccCategory}
        newAccNotes={newAccNotes}
        setNewAccNotes={setNewAccNotes}
        newAccTags={newAccTags}
        setNewAccTags={setNewAccTags}
        onCreateManualAccount={handleCreateManualAccount}
        selectedAccount={selectedAccount}
        setSelectedAccount={setSelectedAccount}
        onUpdateAccount={handleUpdateAccount}
        exportModalText={exportModalText}
        onCloseExportModal={() => setExportModalText(null)}
        onNotify={showToast}
      />
    </SidebarLayout>
  );
}
