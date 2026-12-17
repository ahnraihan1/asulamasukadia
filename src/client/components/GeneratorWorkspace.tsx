import React, { useState } from 'react';
import {
  Play,
  Square,
  Sparkles,
  Globe,
  ShieldAlert,
  Copy,
  RefreshCw,
  Chrome,
  Flame,
  Clock,
  ChevronDown,
  ChevronUp,
  Database,
  Trash2,
  Bookmark,
  Zap,
  CheckCircle2,
  Activity,
  ExternalLink,
  Search,
  Filter,
  Pause,
  Download,
  Send,
} from 'lucide-react';
import {
  api,
  BatchRunState,
  BrowserVariant,
  ChromeExtensionInfo,
  DiscordStockStatus,
  FirefoxProfileInfo,
  GeneratedCandidate,
  PaginatedMeta,
  ProxyDistributionMode,
  ProxyStaticBypassMode,
  ProxyStickyMode,
  RobloxSignupUrlMode,
  PurBrowserStatusInfo,
  RemoteWorkerNode,
} from '../api.js';
import {
  BirthGender,
  COMPACT_INPUT_CLS,
  INPUT_CLS,
  SELECT_CLS,
  WindowSplitMode,
  describeWindowSplitPreview,
  downloadExportFile,
  formatProxyBytes,
  getStatusBadgeClasses,
  useBatchStopwatch,
} from './types.js';

interface GeneratorWorkspaceProps {
  genPrefix: string;
  setGenPrefix: (v: string) => void;
  genLength: number;
  setGenLength: (v: number) => void;
  genPasswordPrefix: string;
  setGenPasswordPrefix: (v: string) => void;
  genPasswordLength: number;
  setGenPasswordLength: (v: number) => void;
  birthDay: string;
  setBirthDay: (v: string) => void;
  birthMonth: string;
  setBirthMonth: (v: string) => void;
  birthYear: string;
  setBirthYear: (v: string) => void;
  gender: BirthGender;
  setGender: (v: BirthGender) => void;
  genQuantity: number;
  setGenQuantity: (v: number) => void;
  workerCount: number;
  setWorkerCount: (v: number) => void;
  browserVariant: BrowserVariant;
  setBrowserVariant: (v: BrowserVariant) => void;
  clearProfileBeforeRun: boolean;
  setClearProfileBeforeRun: (v: boolean) => void;
  autoSplitWindow: boolean;
  setAutoSplitWindow: (v: boolean) => void;
  windowSplitMode: WindowSplitMode;
  setWindowSplitMode: (v: WindowSplitMode) => void;
  workerTimeoutSeconds: number;
  setWorkerTimeoutSeconds: (v: number) => void;
  firefoxProfileInfo: FirefoxProfileInfo | null;
  customFirefoxProfilePath: string;
  setCustomFirefoxProfilePath: (v: string) => void;
  useMasterWarmProfile: boolean;
  setUseMasterWarmProfile: (v: boolean) => void;
  camoufoxUseGeoIp: boolean;
  setCamoufoxUseGeoIp: (v: boolean) => void;
  camoufoxHeadless: boolean;
  setCamoufoxHeadless: (v: boolean) => void;
  fingerprintChromiumUseGeoIp: boolean;
  setFingerprintChromiumUseGeoIp: (v: boolean) => void;
  fingerprintChromiumHeadless: boolean;
  setFingerprintChromiumHeadless: (v: boolean) => void;
  installingFingerprintChromium: boolean;
  onInstallFingerprintChromium: (replace?: boolean) => void;
  onInjectFingerprintChromiumOmoApiKey: () => void;
  chromeFingerprintUseGeoIp: boolean;
  setChromeFingerprintUseGeoIp: (v: boolean) => void;
  chromeFingerprintHeadless: boolean;
  setChromeFingerprintHeadless: (v: boolean) => void;
  chromeFingerprintCompactApp: boolean;
  setChromeFingerprintCompactApp: (v: boolean) => void;
  chromeManualAutofillMode: 'RAGE_ADAPTED' | 'MAIN_CHROME_RAW' | 'RAGE_ADAPTED_CLOSE';
  setChromeManualAutofillMode: (v: 'RAGE_ADAPTED' | 'MAIN_CHROME_RAW' | 'RAGE_ADAPTED_CLOSE') => void;
  chromeManualNoDebugPort: boolean;
  setChromeManualNoDebugPort: (v: boolean) => void;
  purBrowserApiUrl: string;
  setPurBrowserApiUrl: (v: string) => void;
  purBrowserProfileId: string;
  setPurBrowserProfileId: (v: string) => void;
  purBrowserApiToken: string;
  setPurBrowserApiToken: (v: string) => void;
  purBrowserStatus: PurBrowserStatusInfo | null;
  checkingPurBrowser: boolean;
  onCheckPurBrowserStatus: () => void;
  installingCamoufox: boolean;
  onInstallCamoufox: (replace?: boolean) => void;
  openingCamoufoxSetup: boolean;
  onOpenCamoufoxMasterSetup: () => void;
  onRefreshCamoufoxStatus: () => void;
  camoufoxOmoApiKey: string;
  setCamoufoxOmoApiKey: (v: string) => void;
  injectingCamoufoxOmoKey: boolean;
  onInjectCamoufoxOmoApiKey: () => void;
  syncingMasterProfile: boolean;
  onSyncMasterProfile: () => void;
  chromeExtInfo: ChromeExtensionInfo | null;
  syncingChromeExt: boolean;
  onSyncChromeExtensions: () => void;
  onOpenChromeMainSetup?: (engine?: 'CHROME' | 'EDGE') => void;
  resettingWorkerProfiles?: boolean;
  onResetWorkerProfiles: () => void;
  manualBookmarkletHref: string;
  manualUserscriptUrl: string;
  useProxy: boolean;
  setUseProxy: (v: boolean) => void;
  proxyText: string;
  setProxyText: (v: string) => void;
  proxyDataSaver: boolean;
  setProxyDataSaver: (v: boolean) => void;
  proxyBlockHeavyMedia: boolean;
  setProxyBlockHeavyMedia: (v: boolean) => void;
  proxyStaticBypassMode: ProxyStaticBypassMode;
  setProxyStaticBypassMode: (v: ProxyStaticBypassMode) => void;
  proxyStaticBypassRules: string;
  setProxyStaticBypassRules: (v: string) => void;
  proxyDisableImages: boolean;
  setProxyDisableImages: (v: boolean) => void;
  signupUrlMode: RobloxSignupUrlMode;
  setSignupUrlMode: (v: RobloxSignupUrlMode) => void;
  autoCloseOnTryAgain: boolean;
  setAutoCloseOnTryAgain: (v: boolean) => void;
  proxyOneAccountOneSticky: boolean;
  setProxyOneAccountOneSticky: (v: boolean) => void;
  proxyStickyMode: ProxyStickyMode;
  setProxyStickyMode: (v: ProxyStickyMode) => void;
  proxyDistributionMode: ProxyDistributionMode;
  setProxyDistributionMode: (v: ProxyDistributionMode) => void;
  onExpandStickyPorts: () => void;
  onSaveProxyConfig: () => void;
  genLoading: boolean;
  batchState: BatchRunState | null;
  onStartBatchWorkers: (e: React.FormEvent) => void;
  onPauseBatchWorkers: () => void;
  onResumeBatchWorkers: () => void;
  onStopBatchWorkers: () => void;
  onGenerateCandidatesOnly: () => void;
  onExportAllFormatted: () => void;
  candidates: GeneratedCandidate[];
  candidatesMeta: PaginatedMeta;
  candidateSearch: string;
  setCandidateSearch: (v: string) => void;
  candidateStateFilter: string;
  setCandidateStateFilter: (v: string) => void;
  onLoadCandidates: (page: number) => void;
  onPruneFailedCandidates: () => void;
  onRegenerateCandidate: (id: string) => void;
  onStartAssistedBrowser: (id: string) => void;
  onOpenSupervisedWorkflow: (id: string) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  discordStockStatus: DiscordStockStatus | null;
  discordStockBusy: boolean;
  onToggleAutoDepositDiscord: (enabled: boolean) => void;
  onUpdateDiscordInterval: (minutes: number) => void;
  onDepositDiscordNow: () => void;
  targetVpsNodeId: string;
  onSelectTargetVps: (nodeId: string) => void;
  remoteVpsNodes: RemoteWorkerNode[];
  onRemoveRemoteVpsNode?: (nodeId: string) => void;
}

/**
 * 2-column Generator Command Center:
 * Left = Compact grouped setup (Identity, Browser/Profile/Autofill, Proxy & Data Saver)
 * Right = Live Batch KPIs, Interactive Worker Cards, & Real-Time user:pass:cookie Stream
 * Bottom = Generated Candidates Validation & Supervision Table
 */
export function GeneratorWorkspace(props: GeneratorWorkspaceProps) {
  const {
    genPrefix,
    setGenPrefix,
    genLength,
    setGenLength,
    genPasswordPrefix,
    setGenPasswordPrefix,
    genPasswordLength,
    setGenPasswordLength,
    birthDay,
    setBirthDay,
    birthMonth,
    setBirthMonth,
    birthYear,
    setBirthYear,
    gender,
    setGender,
    genQuantity,
    setGenQuantity,
    workerCount,
    setWorkerCount,
    browserVariant,
    setBrowserVariant,
    clearProfileBeforeRun,
    setClearProfileBeforeRun,
    autoSplitWindow,
    setAutoSplitWindow,
    windowSplitMode,
    setWindowSplitMode,
    workerTimeoutSeconds,
    setWorkerTimeoutSeconds,
    firefoxProfileInfo,
    customFirefoxProfilePath,
    setCustomFirefoxProfilePath,
    useMasterWarmProfile,
    setUseMasterWarmProfile,
    camoufoxUseGeoIp,
    setCamoufoxUseGeoIp,
    camoufoxHeadless,
    setCamoufoxHeadless,
    fingerprintChromiumUseGeoIp,
    setFingerprintChromiumUseGeoIp,
    fingerprintChromiumHeadless,
    setFingerprintChromiumHeadless,
    installingFingerprintChromium,
    onInstallFingerprintChromium,
    onInjectFingerprintChromiumOmoApiKey,
    chromeFingerprintUseGeoIp,
    setChromeFingerprintUseGeoIp,
    chromeFingerprintHeadless,
    setChromeFingerprintHeadless,
    chromeFingerprintCompactApp,
    setChromeFingerprintCompactApp,
    chromeManualAutofillMode,
    setChromeManualAutofillMode,
    chromeManualNoDebugPort,
    setChromeManualNoDebugPort,
    purBrowserApiUrl,
    setPurBrowserApiUrl,
    purBrowserProfileId,
    setPurBrowserProfileId,
    purBrowserApiToken,
    setPurBrowserApiToken,
    purBrowserStatus,
    checkingPurBrowser,
    onCheckPurBrowserStatus,
    installingCamoufox,
    onInstallCamoufox,
    openingCamoufoxSetup,
    onOpenCamoufoxMasterSetup,
    onRefreshCamoufoxStatus,
    camoufoxOmoApiKey,
    setCamoufoxOmoApiKey,
    injectingCamoufoxOmoKey,
    onInjectCamoufoxOmoApiKey,
    syncingMasterProfile,
    onSyncMasterProfile,
    chromeExtInfo,
    syncingChromeExt,
    onSyncChromeExtensions,
    onOpenChromeMainSetup,
    resettingWorkerProfiles,
    onResetWorkerProfiles,
    manualBookmarkletHref,
    manualUserscriptUrl,
    useProxy,
    setUseProxy,
    proxyText,
    setProxyText,
    proxyDataSaver,
    setProxyDataSaver,
    proxyBlockHeavyMedia,
    setProxyBlockHeavyMedia,
    proxyStaticBypassMode,
    setProxyStaticBypassMode,
    proxyStaticBypassRules,
    setProxyStaticBypassRules,
    proxyDisableImages,
    setProxyDisableImages,
    signupUrlMode,
    setSignupUrlMode,
    autoCloseOnTryAgain,
    setAutoCloseOnTryAgain,
    proxyOneAccountOneSticky,
    setProxyOneAccountOneSticky,
    proxyStickyMode,
    setProxyStickyMode,
    proxyDistributionMode,
    setProxyDistributionMode,
    onExpandStickyPorts,
    onSaveProxyConfig,
    genLoading,
    batchState,
    onStartBatchWorkers,
    onPauseBatchWorkers,
    onResumeBatchWorkers,
    onStopBatchWorkers,
    onGenerateCandidatesOnly,
    onExportAllFormatted,
    candidates,
    candidatesMeta,
    candidateSearch,
    setCandidateSearch,
    candidateStateFilter,
    setCandidateStateFilter,
    onLoadCandidates,
    onPruneFailedCandidates,
    onRegenerateCandidate,
    onStartAssistedBrowser,
    onOpenSupervisedWorkflow,
    onNotify,
    discordStockStatus,
    discordStockBusy,
    onToggleAutoDepositDiscord,
    onUpdateDiscordInterval,
    onDepositDiscordNow,
    targetVpsNodeId,
    onSelectTargetVps,
    remoteVpsNodes,
    onRemoveRemoteVpsNode,
  } = props;

  const activeRemoteNode =
    targetVpsNodeId !== 'LOCAL'
      ? remoteVpsNodes.find((n) => n.nodeId === targetVpsNodeId) ?? null
      : null;

  const [browserSectionOpen, setBrowserSectionOpen] = useState(true);
  const [proxySectionOpen, setProxySectionOpen] = useState(true);
  const [intervalDraft, setIntervalDraft] = useState<string>(
    String(discordStockStatus?.intervalMinutes ?? 20)
  );
  React.useEffect(() => {
    if (discordStockStatus?.intervalMinutes) {
      setIntervalDraft(String(discordStockStatus.intervalMinutes));
    }
  }, [discordStockStatus?.intervalMinutes]);
  const stopwatch = useBatchStopwatch(batchState);

  const proxyLineCount = proxyText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean).length;

  const batchPercent =
    batchState && batchState.totalTarget > 0
      ? Math.min(100, Math.round((batchState.completedCount / batchState.totalTarget) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Multi-VPS Target Switcher Bar */}
      {remoteVpsNodes.length > 0 && (
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/65 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
              Target Kontrol VPS:
            </span>
            <button
              type="button"
              onClick={() => onSelectTargetVps('LOCAL')}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 font-mono text-xs font-bold transition cursor-pointer ${
                targetVpsNodeId === 'LOCAL'
                  ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                  : 'border-zinc-700 bg-zinc-950/70 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span>VPS #1 (Lokal / Pusat)</span>
            </button>

            {remoteVpsNodes.map((node) => {
              const selected = targetVpsNodeId === node.nodeId;
              const isRunningRemote = Boolean(node.batchState?.running);
              return (
                <div key={node.nodeId} className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSelectTargetVps(node.nodeId)}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 font-mono text-xs font-bold transition cursor-pointer ${
                      selected
                        ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-200'
                        : 'border-zinc-700 bg-zinc-950/70 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        node.online
                          ? isRunningRemote
                            ? 'bg-emerald-400 animate-pulse'
                            : 'bg-cyan-400'
                          : 'bg-rose-400'
                      }`}
                    />
                    <span>{node.vpsLabel}</span>
                    <span className="text-[10px] opacity-80">
                      {node.online
                        ? isRunningRemote
                          ? `(${node.batchState?.activeWorkerCount ?? 0}W · ${node.batchState?.completedCount ?? 0}/${node.batchState?.totalTarget ?? 0})`
                          : 'ONLINE'
                        : 'OFFLINE'}
                    </span>
                  </button>
                  {!node.online && onRemoveRemoteVpsNode && (
                    <button
                      type="button"
                      title={`Hapus node ${node.vpsLabel}`}
                      onClick={() => onRemoveRemoteVpsNode(node.nodeId)}
                      className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-1.5 py-1 text-[10px] font-mono text-zinc-500 hover:text-rose-300 cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {activeRemoteNode && (
            <div className="font-mono text-[11px] text-cyan-300">
              Mode Remote: mengontrol <strong>{activeRemoteNode.vpsLabel}</strong> (hasil akun otomatis terkumpul ke VPS #1)
            </div>
          )}
        </div>
      )}

      {/* 2-Column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Compact Grouped Generator & Proxy Setup */}
        <form onSubmit={onStartBatchWorkers} className="xl:col-span-5 space-y-4">
          {/* Card 1: Identitas & Target Batch */}
          <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/55 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-100">
                  1. Identitas Akun &amp; Target Batch
                </h2>
                <p className="text-[11px] text-zinc-400">
                  Username humanis unik, password vault, biodata lahir, &amp; jumlah worker.
                </p>
              </div>
              <span className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                USER:PASS:COOKIE
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="gen-prefix"
                  className="mb-1 block font-mono text-[11px] text-zinc-400"
                >
                  Prefix Username <span className="text-zinc-500">(Opsional)</span>
                </label>
                <input
                  id="gen-prefix"
                  type="text"
                  maxLength={15}
                  value={genPrefix}
                  onChange={(e) => setGenPrefix(e.target.value)}
                  placeholder="Kosongkan = Username Random"
                  className={INPUT_CLS}
                />
                {!genPrefix.trim() && (
                  <p className="mt-1 font-mono text-[10px] text-emerald-400/90">
                    Mode Random aktif — username acak unik tiap akun
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="gen-length"
                  className="mb-1 block font-mono text-[11px] text-zinc-400"
                >
                  Panjang Username (3-20)
                </label>
                <input
                  id="gen-length"
                  type="number"
                  min={3}
                  max={20}
                  value={genLength}
                  onChange={(e) => setGenLength(Number(e.target.value))}
                  className={`${INPUT_CLS} font-mono tabular-nums`}
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="gen-pass-prefix"
                  className="mb-1 block font-mono text-[11px] text-zinc-400"
                >
                  Prefix Password
                </label>
                <input
                  id="gen-pass-prefix"
                  type="text"
                  maxLength={32}
                  value={genPasswordPrefix}
                  onChange={(e) => setGenPasswordPrefix(e.target.value)}
                  placeholder="Contoh: PassKu"
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label
                  htmlFor="gen-pass-length"
                  className="mb-1 block font-mono text-[11px] text-zinc-400"
                >
                  Panjang Password (12-64)
                </label>
                <input
                  id="gen-pass-length"
                  type="number"
                  min={12}
                  max={64}
                  value={genPasswordLength}
                  onChange={(e) => setGenPasswordLength(Number(e.target.value))}
                  className={`${INPUT_CLS} font-mono tabular-nums`}
                  required
                />
              </div>
            </div>

            {/* Biodata + Quantity/Workers Compact Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label
                  htmlFor="birth-day"
                  className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
                >
                  Hari Lahir
                </label>
                <select
                  id="birth-day"
                  value={birthDay}
                  onChange={(e) => setBirthDay(e.target.value)}
                  className={SELECT_CLS}
                >
                  <option value="RANDOM">Random (01-28)</option>
                  {Array.from({ length: 28 }, (_, i) => String(i + 1).padStart(2, '0')).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="birth-month"
                  className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
                >
                  Bulan
                </label>
                <select
                  id="birth-month"
                  value={birthMonth}
                  onChange={(e) => setBirthMonth(e.target.value)}
                  className={SELECT_CLS}
                >
                  <option value="RANDOM">Random</option>
                  {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map(
                    (m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label
                  htmlFor="birth-year"
                  className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
                >
                  Tahun
                </label>
                <select
                  id="birth-year"
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                  className={SELECT_CLS}
                >
                  <option value="RANDOM">Random (98-04)</option>
                  {Array.from({ length: 21 }, (_, i) => String(1990 + i)).map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="birth-gender"
                  className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
                >
                  Gender
                </label>
                <select
                  id="birth-gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value as BirthGender)}
                  className={SELECT_CLS}
                >
                  <option value="RANDOM">Random</option>
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
              <div>
                <label
                  htmlFor="gen-quantity"
                  className="mb-1 block font-mono text-[11px] text-emerald-300"
                >
                  Target Buat Akun
                </label>
                <input
                  id="gen-quantity"
                  type="number"
                  min={1}
                  value={genQuantity}
                  onChange={(e) => setGenQuantity(Math.max(1, Number(e.target.value) || 1))}
                  className={`${INPUT_CLS} font-mono font-semibold tabular-nums`}
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="worker-count"
                  className="mb-1 block font-mono text-[11px] text-cyan-300"
                >
                  Jumlah Worker
                </label>
                <input
                  id="worker-count"
                  type="number"
                  min={1}
                  value={workerCount}
                  onChange={(e) => setWorkerCount(Math.max(1, Number(e.target.value) || 1))}
                  className={`${INPUT_CLS} font-mono font-semibold tabular-nums`}
                  required
                />
              </div>
            </div>
          </section>

          {/* Card 2: Browser, Master Profile & Autofill */}
          <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/55 overflow-hidden">
            <button
              type="button"
              onClick={() => setBrowserSectionOpen((o) => !o)}
              className="flex w-full items-center justify-between px-4 sm:px-5 py-3.5 text-left hover:bg-zinc-800/30 cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Chrome className="h-4 w-4 text-cyan-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-zinc-100">
                    2. Browser Worker &amp; Master Profile
                  </div>
                  <div className="truncate font-mono text-[11px] text-zinc-400">
                    {browserVariant === 'CAMOUFOX_MANUAL'
                      ? `CAMOUFOX (${camoufoxHeadless ? 'Headless' : 'Headed'} • GeoIP ${camoufoxUseGeoIp ? 'ON' : 'OFF'})`
                      : browserVariant === 'FINGERPRINT_CHROMIUM'
                        ? `FP CHROMIUM C++ (${fingerprintChromiumHeadless ? 'Headless' : 'Headed'} • GeoIP ${fingerprintChromiumUseGeoIp ? 'ON' : 'OFF'})`
                        : browserVariant === 'CHROME_FINGERPRINT'
                          ? `CHROME FP (${chromeFingerprintHeadless ? 'Headless' : 'Headed'} • GeoIP ${chromeFingerprintUseGeoIp ? 'ON' : 'OFF'})`
                          : browserVariant === 'CHROME_MANUAL'
                            ? 'GOOGLE CHROME UTAMA (Persistent Loop • Mode A/B/C)'
                            : browserVariant === 'EDGE_MANUAL'
                              ? 'MICROSOFT EDGE UTAMA (Persistent Loop • Mode A/B/C)'
                              : browserVariant === 'PUR_BROWSER'
                                ? `PUR BROWSER LOCAL API (${purBrowserApiUrl})`
                                : browserVariant}{' '}
                    &bull;{' '}
                    {(browserVariant === 'CAMOUFOX_MANUAL' && camoufoxHeadless) ||
                    (browserVariant === 'FINGERPRINT_CHROMIUM' && fingerprintChromiumHeadless) ||
                    (browserVariant === 'CHROME_FINGERPRINT' && chromeFingerprintHeadless)
                      ? 'Background'
                      : autoSplitWindow
                        ? describeWindowSplitPreview(workerCount, windowSplitMode)
                        : 'Split Off'}{' '}
                    &bull; Timeout {workerTimeoutSeconds === 0 ? '∞' : `${workerTimeoutSeconds}s`}
                  </div>
                </div>
              </div>
              {browserSectionOpen ? (
                <ChevronUp className="h-4 w-4 text-zinc-400 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 text-zinc-400 shrink-0" />
              )}
            </button>

            {browserSectionOpen && (
              <div className="border-t border-zinc-800/80 p-4 sm:p-5 space-y-4">
                <div>
                  <label
                    htmlFor="browser-variant"
                    className="mb-1.5 block font-mono text-[11px] text-zinc-300"
                  >
                    Varian Browser Worker
                  </label>
                  <select
                    id="browser-variant"
                    value={browserVariant}
                    onChange={(e) => {
                      const v = e.target.value as BrowserVariant;
                      setBrowserVariant(v);
                      if (v === 'FIREFOX_MAIN') {
                        setClearProfileBeforeRun(false);
                      }
                    }}
                    className={`${SELECT_CLS} font-mono text-xs`}
                  >
                    <option value="FIREFOX_MANUAL">
                      Mozilla Firefox Utama — MANUAL tanpa otomasi (CAPTCHA lolos, disarankan)
                    </option>
                    <option value="CHROME_MANUAL">
                      Google Chrome Utama — MANUAL Mode A/B/C (Ekstensi Autofill + Full Clone)
                    </option>
                    <option value="EDGE_MANUAL">
                      Microsoft Edge Utama — MANUAL Mode A/B/C (Fitur 100% Sama Chrome Manual)
                    </option>
                    <option value="PUR_BROWSER">
                      PUR Browser — Local API (http://127.0.0.1:50325 • 1 Akun 1 Profil Terisolasi)
                    </option>
                    <option value="CAMOUFOX_MANUAL">
                      Camoufox — Anti-Detect C++ + GeoIP (Fitur sama Firefox Utama, Headed/Headless)
                    </option>
                    <option value="FINGERPRINT_CHROMIUM">
                      Fingerprint Chromium (C++ Stealth) — 1 Akun 1 Seed C++ + GeoIP + 0 History (Headed/Headless)
                    </option>
                    <option value="CHROME_FINGERPRINT">
                      Chrome Fingerprint — 1 Akun 1 Fingerprint + GeoIP (Headed/Headless)
                    </option>
                    <option value="FIREFOX_MAIN">
                      Mozilla Firefox — Browser &amp; Profil Utama Saya (Tanpa Reset)
                    </option>
                    <option value="CHROME">Google Chrome (chrome_worker_profile_N)</option>
                    <option value="EDGE">Microsoft Edge (edge_worker_profile_N)</option>
                    <option value="FIREFOX">Mozilla Firefox — Profil Worker Terisolasi</option>
                    <option value="CHROMIUM">Chromium (chromium_worker_profile_N)</option>
                    <option value="ROTATE">Rotasi Multi-Browser (Chrome / Edge / Firefox Utama)</option>
                  </select>
                </div>

                {/* Window Split & Timeout Row */}
                <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 font-mono text-emerald-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoSplitWindow}
                        onChange={(e) => setAutoSplitWindow(e.target.checked)}
                        className="accent-emerald-500 rounded"
                      />
                      <span>Auto-Split Layar Worker</span>
                    </label>
                    <label className="flex items-center gap-2 font-mono text-[11px] text-zinc-300">
                      <Clock className="h-3.5 w-3.5 text-amber-400" />
                      <span>Timeout (detik):</span>
                      <input
                        type="number"
                        min={0}
                        max={3600}
                        value={workerTimeoutSeconds}
                        onChange={(e) =>
                          setWorkerTimeoutSeconds(Math.max(0, Number(e.target.value) || 0))
                        }
                        title="Default 120 detik: bila lewat waktu/kendala, browser tutup otomatis dan ganti username+password baru (0 = tanpa batas)"
                        className="w-20 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs font-mono text-amber-300 tabular-nums focus:border-emerald-500/70 focus:outline-none"
                      />
                    </label>
                  </div>

                  {autoSplitWindow &&
                    !(browserVariant === 'CAMOUFOX_MANUAL' && camoufoxHeadless) &&
                    !(browserVariant === 'FINGERPRINT_CHROMIUM' && fingerprintChromiumHeadless) &&
                    !(browserVariant === 'CHROME_FINGERPRINT' && chromeFingerprintHeadless) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-800/60">
                      <select
                        value={windowSplitMode}
                        onChange={(e) => setWindowSplitMode(e.target.value as WindowSplitMode)}
                        className="flex-1 min-w-[200px] rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-mono text-zinc-200 focus:border-emerald-500/70 focus:outline-none"
                      >
                        <option value="AUTO">Otomatis (2→2x1, 3→3x1, 4→2x2, 5+→Grid)</option>
                        <option value="COLUMNS">Semua Kolom Sejajar (N x 1)</option>
                        <option value="GRID">Grid Kotak Multi-Baris</option>
                      </select>
                      <span className="rounded-md bg-zinc-800/80 px-2 py-1 font-mono text-[10px] text-zinc-400">
                        {describeWindowSplitPreview(workerCount, windowSplitMode)}
                      </span>
                    </div>
                  )}
                  {((browserVariant === 'CAMOUFOX_MANUAL' && camoufoxHeadless) ||
                    (browserVariant === 'FINGERPRINT_CHROMIUM' && fingerprintChromiumHeadless) ||
                    (browserVariant === 'CHROME_FINGERPRINT' && chromeFingerprintHeadless)) && (
                    <div className="pt-1 border-t border-zinc-800/60 font-mono text-[10px] text-amber-300/90">
                      Mode Headless aktif: Auto-Split Layar dilewati karena browser berjalan tanpa jendela (background).
                    </div>
                  )}
                </div>

                {/* Reset Profile Toggle & Cleanup */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3 text-xs">
                  {browserVariant === 'FIREFOX_MAIN' ? (
                    <div className="text-emerald-300">
                      <div className="font-mono font-medium">
                        ✓ Mode Profil Utama Aktif: Ekstensi &amp; History Non-Roblox Aman
                      </div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        Hanya cookie sesi roblox.com yang dibersihkan saat ganti akun.
                      </div>
                    </div>
                  ) : (
                    <label className="flex items-center gap-2 font-mono text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={clearProfileBeforeRun}
                        onChange={(e) => setClearProfileBeforeRun(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      <span>Reset Bersih Cookie/Cache Tiap Akun Baru</span>
                    </label>
                  )}

                  <button
                    type="button"
                    disabled={Boolean(resettingWorkerProfiles)}
                    onClick={onResetWorkerProfiles}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-[11px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                  >
                    {resettingWorkerProfiles ? (
                      <RefreshCw className="h-3.5 w-3.5 text-emerald-400 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5 text-zinc-400" />
                    )}
                    <span>{resettingWorkerProfiles ? 'Membersihkan...' : 'Bersihkan Profil Worker'}</span>
                  </button>
                </div>

                {/* Pilihan URL Tujuan Registrasi Roblox (Berlaku di Semua Mode Browser) */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-zinc-200 flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      <span>URL Tujuan Halaman Registrasi</span>
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5 truncate">
                      {signupUrlMode === 'CREATE_ACCOUNT'
                        ? 'Membuka langsung https://www.roblox.com/CreateAccount'
                        : 'Membuka halaman utama https://www.roblox.com/ (Sign Up landing)'}
                    </div>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="URL Tujuan Halaman Registrasi"
                    className="inline-flex shrink-0 rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 font-mono text-[11px]"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={signupUrlMode === 'ROOT'}
                      onClick={() => setSignupUrlMode('ROOT')}
                      className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                        signupUrlMode === 'ROOT'
                          ? 'bg-emerald-500 text-zinc-950 font-semibold'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      roblox.com/
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={signupUrlMode === 'CREATE_ACCOUNT'}
                      onClick={() => setSignupUrlMode('CREATE_ACCOUNT')}
                      className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                        signupUrlMode === 'CREATE_ACCOUNT'
                          ? 'bg-emerald-500 text-zinc-950 font-semibold'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      /CreateAccount
                    </button>
                  </div>
                </div>

                {/* Toggle Auto-Close Browser saat "Please try again" */}
                <label className="rounded-xl border border-zinc-800 bg-zinc-950/75 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-zinc-200">
                      Auto-Close Browser saat &quot;Please try again&quot;
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      {autoCloseOnTryAgain
                        ? 'Aktif: browser langsung ditutup & ganti IP saat muncul "Please try again".'
                        : 'Nonaktif: browser dibiarkan tetap terbuka saat "Please try again" agar bisa dicoba manual.'}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoCloseOnTryAgain}
                    onChange={(e) => setAutoCloseOnTryAgain(e.target.checked)}
                    className="accent-emerald-500 h-4 w-4 shrink-0"
                  />
                </label>

                {/* Fingerprint Chromium (adryfish/fingerprint-chromium C++ Stealth) Panel */}
                {browserVariant === 'FINGERPRINT_CHROMIUM' && (
                  <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3.5 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Chrome className="h-4 w-4 text-emerald-300 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-semibold text-emerald-200">
                            Fingerprint Chromium C++ (adryfish/fingerprint-chromium)
                          </div>
                          <div className="font-mono text-[10px] text-zinc-400 truncate">
                            {firefoxProfileInfo?.fingerprintChromium?.installing
                              ? firefoxProfileInfo.fingerprintChromium.installProgressText ||
                                'Mengunduh Fingerprint Chromium (~135 MB)...'
                              : firefoxProfileInfo?.fingerprintChromium?.installed
                                ? `Terpasang (${firefoxProfileInfo.fingerprintChromium.version || 'siap'}) • ${firefoxProfileInfo.fingerprintChromium.executablePath}`
                                : 'Belum terpasang. Klik tombol Download untuk memasang binary Windows x64 otomatis.'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={installingFingerprintChromium}
                        onClick={() =>
                          onInstallFingerprintChromium(
                            Boolean(firefoxProfileInfo?.fingerprintChromium?.installed)
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {installingFingerprintChromium ? (
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {installingFingerprintChromium
                            ? 'MENGUNDUH...'
                            : firefoxProfileInfo?.fingerprintChromium?.installed
                              ? 'UPDATE CHROMIUM C++'
                              : 'DOWNLOAD FINGERPRINT CHROMIUM'}
                        </span>
                      </button>
                    </div>

                    {firefoxProfileInfo?.fingerprintChromium?.installError && (
                      <div className="rounded-lg border border-rose-500/40 bg-rose-950/35 px-2.5 py-1.5 font-mono text-[10px] text-rose-200">
                        Error instalasi: {firefoxProfileInfo.fingerprintChromium.installError}
                      </div>
                    )}

                    {firefoxProfileInfo?.fingerprintChromium?.version === '150.0.7871.186' && (
                      <div className="rounded-lg border border-amber-500/40 bg-amber-950/35 px-2.5 py-1.5 font-mono text-[10px] text-amber-200">
                        Terdeteksi v150.0.7871.186 (bug upstream Crashpad/Aw Snap pada canvas). Auto-mitigasi aktif agar tidak crash — klik <strong>UPDATE CHROMIUM C++</strong> untuk beralih ke versi stabil <code>148.0.7778.215</code> (C++ Canvas penuh).
                      </div>
                    )}

                    {/* Mode Tampilan: Headed vs Headless */}
                    <div className="space-y-1.5 border-t border-emerald-500/20 pt-2.5">
                      <div className="font-mono text-[11px] text-zinc-300">
                        Mode Tampilan Fingerprint Chromium
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setFingerprintChromiumHeadless(false)}
                          className={`rounded-lg border px-2.5 py-2 text-left font-mono text-[11px] transition cursor-pointer ${
                            !fingerprintChromiumHeadless
                              ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200 font-semibold'
                              : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
                          }`}
                        >
                          <div>Headed (Tampil di Layar)</div>
                          <div className="text-[10px] font-normal text-zinc-400 mt-0.5">
                            Auto-split layar + bisa pantau CAPTCHA
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFingerprintChromiumHeadless(true)}
                          className={`rounded-lg border px-2.5 py-2 text-left font-mono text-[11px] transition cursor-pointer ${
                            fingerprintChromiumHeadless
                              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100 font-semibold'
                              : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
                          }`}
                        >
                          <div>Headless (Background)</div>
                          <div className="text-[10px] font-normal text-zinc-400 mt-0.5">
                            Tanpa jendela • hemat RAM/CPU VPS
                          </div>
                        </button>
                      </div>
                    </div>

                    {/* GeoIP Toggle */}
                    <div className="border-t border-emerald-500/20 pt-2.5 space-y-1">
                      <label className="flex items-start gap-2 font-mono text-[11px] text-emerald-100 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={fingerprintChromiumUseGeoIp}
                          onChange={(e) => setFingerprintChromiumUseGeoIp(e.target.checked)}
                          className="mt-0.5 accent-emerald-400"
                        />
                        <span>
                          <strong>Aktifkan GeoIP Otomatis</strong> (Timezone &amp; Bahasa C++
                          otomatis cocok dengan IP Proxy via MMDB lokal)
                        </span>
                      </label>
                      <div className="pl-5 font-mono text-[10px] text-zinc-400">
                        1 Akun = 1 Seed C++ baru (--fingerprint) • 0 History &amp; 0 Cookie situs •
                        Autofill 0-Klik &amp; stop otomatis di /home.
                      </div>
                    </div>

                    {/* Built-in Extensions (OMOcaptcha MV3 + Violentmonkey MV3) & Instant OMO API Key Injection */}
                    <div className="border-t border-emerald-500/20 pt-2.5 space-y-2.5">
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-2.5 py-2 space-y-1">
                        <div className="font-mono text-[11px] font-semibold text-emerald-300">
                          ✓ Ekstensi Bawaan Ter-Inject Langsung (0 Setup Manual)
                        </div>
                        <div className="font-mono text-[10px] text-zinc-300">
                          • <strong>OMOcaptcha MV3 (v1.8.3)</strong> — auto-solve FunCaptcha &amp; PerimeterX
                          <br />• <strong>Violentmonkey MV3 (v2.50.0)</strong> + <strong>RAGE Autofill 0-Klik</strong> bawaan
                        </div>
                      </div>

                      <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-semibold text-zinc-200">
                            API Key OMOcaptcha (Auto-Inject ke configs.json)
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                              firefoxProfileInfo?.fingerprintChromium?.omoApiKeyConfigured
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {firefoxProfileInfo?.fingerprintChromium?.omoApiKeyConfigured
                              ? `TERPASANG (${firefoxProfileInfo.fingerprintChromium.omoApiKeyHint || 'siap'})`
                              : 'BELUM DIISI'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="password"
                            value={camoufoxOmoApiKey}
                            onChange={(e) => setCamoufoxOmoApiKey(e.target.value)}
                            placeholder={
                              firefoxProfileInfo?.fingerprintChromium?.omoApiKeyConfigured
                                ? 'Sudah tersimpan (isi baru untuk ganti API Key)...'
                                : 'Tempel API Key OMOcaptcha di sini...'
                            }
                            className="flex-1 min-w-[200px] rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={injectingCamoufoxOmoKey}
                            onClick={onInjectFingerprintChromiumOmoApiKey}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50 cursor-pointer shrink-0"
                          >
                            {injectingCamoufoxOmoKey ? (
                              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {injectingCamoufoxOmoKey
                                ? 'MENYIMPAN...'
                                : 'SIMPAN & INJECT API KEY'}
                            </span>
                          </button>
                        </div>
                        <div className="font-mono text-[10px] text-zinc-400">
                          Berbagi API Key terenkripsi yang sama dengan Camoufox — jika sudah pernah diisi di Camoufox, langsung otomatis aktif di Fingerprint Chromium.
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Chrome Fingerprint Engine, GeoIP & Headed/Headless Panel */}
                {browserVariant === 'CHROME_FINGERPRINT' && (
                  <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/20 p-3.5 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Chrome className="h-4 w-4 text-cyan-300 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-semibold text-cyan-200">
                            Chrome Fingerprint Engine (1 Akun = 1 Fingerprint Konsisten)
                          </div>
                          <div className="font-mono text-[10px] text-zinc-400 truncate">
                            {chromeExtInfo?.runtime?.chromeInstalled
                              ? `Google Chrome ${chromeExtInfo.runtime.chromeVersion || 'siap'} • ${chromeExtInfo.runtime.chromeExecutablePath}`
                              : chromeExtInfo?.runtime?.edgeInstalled
                                ? 'Microsoft Edge terdeteksi (siap dipakai sebagai fallback Chromium)'
                                : chromeExtInfo?.runtime?.playwrightChromiumInstalled
                                  ? 'Chromium Playwright terpasang & siap'
                                  : 'Pastikan Google Chrome / Edge / Playwright Chromium terpasang di mesin ini.'}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                          chromeExtInfo?.runtime?.ready !== false
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {chromeExtInfo?.runtime?.ready !== false ? 'SIAP' : 'CEK CHROME'}
                      </span>
                    </div>

                    {/* Mode Tampilan: Headed vs Headless */}
                    <div className="space-y-1.5 border-t border-cyan-500/20 pt-2.5">
                      <div className="font-mono text-[11px] text-zinc-300">
                        Mode Tampilan Chrome Fingerprint
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setChromeFingerprintHeadless(false)}
                          className={`rounded-lg border px-2.5 py-2 text-left font-mono text-[11px] transition cursor-pointer ${
                            !chromeFingerprintHeadless
                              ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200 font-semibold'
                              : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
                          }`}
                        >
                          <div>Headed (Tampil di Layar)</div>
                          <div className="text-[10px] font-normal text-zinc-400 mt-0.5">
                            Auto-split layar + bisa klik CAPTCHA manual
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setChromeFingerprintHeadless(true)}
                          className={`rounded-lg border px-2.5 py-2 text-left font-mono text-[11px] transition cursor-pointer ${
                            chromeFingerprintHeadless
                              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100 font-semibold'
                              : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
                          }`}
                        >
                          <div>Headless (Background)</div>
                          <div className="text-[10px] font-normal text-zinc-400 mt-0.5">
                            Tanpa jendela • hemat RAM/CPU VPS
                          </div>
                        </button>
                      </div>
                    </div>

                    {/* GeoIP Toggle */}
                    <div className="border-t border-cyan-500/20 pt-2.5 space-y-1">
                      <label className="flex items-start gap-2 font-mono text-[11px] text-cyan-100 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={chromeFingerprintUseGeoIp}
                          onChange={(e) => setChromeFingerprintUseGeoIp(e.target.checked)}
                          className="mt-0.5 accent-cyan-400"
                        />
                        <span>
                          <strong>Aktifkan GeoIP Otomatis</strong> (Timezone, Locale &amp;
                          Accept-Language otomatis selaras IP Proxy)
                        </span>
                      </label>
                      {chromeFingerprintUseGeoIp && !useProxy && (
                        <div className="pl-5 font-mono text-[10px] text-amber-300">
                          Tips: Aktifkan Proxy di kartu #3 agar GeoIP mengikuti IP negara proxy tiap
                          worker.
                        </div>
                      )}

                      <label className="flex items-start gap-2 pt-1.5 font-mono text-[11px] text-emerald-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={chromeFingerprintCompactApp}
                          onChange={(e) => setChromeFingerprintCompactApp(e.target.checked)}
                          className="mt-0.5 accent-emerald-400"
                        />
                        <span>
                          <strong>Compact App Mode (<code>--app</code>) &amp; Fast Reuse</strong>{' '}
                          (Jendela tipis tanpa address/tab bar rapi 5×4, jeda gelap{' '}
                          <code>data:text/html</code> antar-akun ~0,2 dtk rotasi CDP, autofill 100%
                          dari Node.js tanpa Violentmonkey)
                        </span>
                      </label>
                    </div>

                    <div className="rounded-lg border border-cyan-500/20 bg-zinc-950/55 px-2.5 py-2 font-mono text-[10px] text-zinc-300 leading-relaxed">
                      • <strong>1 Akun = 1 Fingerprint Unik</strong>: UA + Client Hints (<code>sec-ch-ua</code>), WebGL GPU per-OS, Canvas &amp; AudioContext noise deterministik, CPU/RAM, layar, &amp; <code>navigator.webdriver</code> bersih.
                      <br />• <strong>Autofill 100% Node.js (Tanpa Ekstensi)</strong>: Form diisi langsung via Node.js/CDP dengan gerakan pointer &amp; ketikan human (tidak butuh Violentmonkey), + tangkap <code>.ROBLOSECURITY</code> otomatis.
                    </div>
                  </div>
                )}

                {/* PUR Browser Local API (PUR_BROWSER) Panel */}
                {browserVariant === 'PUR_BROWSER' && (
                  <div className="rounded-xl border border-fuchsia-500/35 bg-fuchsia-950/20 p-3.5 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-fuchsia-200 flex items-center gap-1.5">
                          <Sparkles className="h-3.5 w-3.5 text-fuchsia-400" />
                          <span>PUR Browser — Integrasi Local API v1</span>
                        </div>
                        <div className="font-mono text-[10px] text-zinc-400 truncate mt-0.5">
                          {purBrowserStatus
                            ? purBrowserStatus.reachable
                              ? `✓ Terhubung • PUR API ${purBrowserStatus.version || 'v1'}${purBrowserStatus.installedCores.length > 0 ? ` • Core ${purBrowserStatus.installedCores.join(', ')}` : ''}${purBrowserStatus.profileCount !== null ? ` • ${purBrowserStatus.profileCount} profil` : ''}`
                              : `⚠ Tidak terhubung: ${purBrowserStatus.error || 'pastikan aplikasi PUR Browser terbuka'}`
                            : 'Pastikan aplikasi PUR Browser terbuka & Local API aktif (default http://127.0.0.1:50325).'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={checkingPurBrowser}
                        onClick={onCheckPurBrowserStatus}
                        className="rounded-lg border border-fuchsia-400/50 bg-fuchsia-500/20 px-2.5 py-1 font-mono text-[11px] font-bold text-fuchsia-100 hover:bg-fuchsia-500/30 disabled:opacity-50 cursor-pointer"
                      >
                        {checkingPurBrowser ? 'MENGECEK...' : 'CEK KONEKSI PUR'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block font-mono text-[10px] text-fuchsia-200">
                          PUR Local API URL
                        </label>
                        <input
                          type="text"
                          value={purBrowserApiUrl}
                          onChange={(e) => setPurBrowserApiUrl(e.target.value)}
                          placeholder="http://127.0.0.1:50325"
                          className={`${INPUT_CLS} font-mono text-xs`}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono text-[10px] text-fuchsia-200">
                          API Token (Opsional — jika diaktifkan di PUR Browser)
                        </label>
                        <input
                          type="password"
                          value={purBrowserApiToken}
                          onChange={(e) => setPurBrowserApiToken(e.target.value)}
                          placeholder="Kosongkan jika tanpa token"
                          className={`${INPUT_CLS} font-mono text-xs`}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block font-mono text-[10px] text-fuchsia-200">
                          Profil PUR Browser (Opsional — Tetap / Tidak Dihapus)
                        </label>
                        <select
                          value={
                            purBrowserStatus?.profiles?.some((p) => p.id === purBrowserProfileId)
                              ? purBrowserProfileId
                              : ''
                          }
                          onChange={(e) => setPurBrowserProfileId(e.target.value)}
                          className={`${SELECT_CLS} font-mono text-xs`}
                        >
                          <option value="">
                            -- Buat profil baru per sesi (auto-hapus) --
                          </option>
                          {(purBrowserStatus?.profiles || []).map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                              {p.group ? ` [${p.group}]` : ''} ({p.id})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block font-mono text-[10px] text-fuchsia-200">
                          Atau ketik Nama / Nomor / ID Profil
                        </label>
                        <input
                          type="text"
                          value={purBrowserProfileId}
                          onChange={(e) => setPurBrowserProfileId(e.target.value)}
                          placeholder="Contoh: 10 atau Profile 10 (kosong = buat baru)"
                          className={`${INPUT_CLS} font-mono text-xs`}
                        />
                      </div>
                    </div>

                    <div className="rounded-lg border border-fuchsia-500/20 bg-zinc-950/55 px-2.5 py-2 font-mono text-[10px] text-zinc-300 leading-relaxed space-y-1">
                      {purBrowserProfileId.trim() ? (
                        <div className="text-emerald-300">
                          • <strong>Mode Profil Tetap Aktif (<code>{purBrowserProfileId.trim()}</code>):</strong> RAGE membuka langsung profil tersebut lewat API, <strong>TIDAK membuat profil baru &amp; TIDAK menghapus profil</strong> setelah selesai (hanya menutup jendela &amp; membersihkan cookie sesi lokal). Gunakan <strong>Jumlah Worker = 1</strong>.
                        </div>
                      ) : (
                        <div>
                          • <strong>Mode Profil Sementara:</strong> RAGE membuat profil baru via <code>POST /api/v1/profiles/create</code>, membuka via <code>GET /api/v1/profiles/start/{'{id}'}</code>, lalu menutup &amp; menghapus setelah selesai (<code>stop</code> + <code>delete?mode=hard</code>).
                        </div>
                      )}
                      <div>
                        • <strong>Tips:</strong> Klik <strong>CEK KONEKSI PUR</strong> untuk memuat daftar profil PUR Browser ke dropdown di atas, atau langsung ketik <code>10</code> / <code>Profile 10</code>. Jika Proxy di RAGE OFF, proxy bawaan profil PUR Anda tetap dipakai tanpa diubah.
                      </div>
                    </div>
                  </div>
                )}

                {/* Google Chrome Utama (CHROME_MANUAL) & Microsoft Edge Utama (EDGE_MANUAL) Panel */}
                {(browserVariant === 'CHROME_MANUAL' || browserVariant === 'EDGE_MANUAL') && (() => {
                  const isEdgeManual = browserVariant === 'EDGE_MANUAL';
                  const manualEngine: 'CHROME' | 'EDGE' = isEdgeManual ? 'EDGE' : 'CHROME';
                  const manualTitle = isEdgeManual ? 'Microsoft Edge Utama' : 'Google Chrome Utama';
                  const manualShort = isEdgeManual ? 'Edge' : 'Chrome';
                  const activeTemplate = isEdgeManual
                    ? chromeExtInfo?.edgeTemplateProfile
                    : chromeExtInfo?.templateProfile;
                  return (
                  <div className="rounded-xl border border-sky-500/35 bg-sky-950/20 p-3.5 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sky-200 flex items-center gap-1.5">
                          <Chrome className="h-3.5 w-3.5 text-sky-400" />
                          <span>{manualTitle} — Persistent Loop / Tutup per Akun (Mode A/B/C)</span>
                        </div>
                        <div className="font-mono text-[10px] text-zinc-400 truncate mt-0.5">
                          {isEdgeManual
                            ? chromeExtInfo?.runtime?.edgeInstalled
                              ? `Terdeteksi Microsoft Edge ${chromeExtInfo.runtime.edgeVersion || ''} • ${chromeExtInfo.runtime.edgeExecutablePath || 'msedge.exe'}`
                              : 'Microsoft Edge belum terdeteksi di mesin ini.'
                            : chromeExtInfo?.runtime?.chromeInstalled
                              ? `Terdeteksi Google Chrome ${chromeExtInfo.runtime.chromeVersion || ''} • ${chromeExtInfo.runtime.chromeExecutablePath}`
                              : chromeExtInfo?.runtime?.edgeInstalled
                                ? 'Google Chrome tidak ditemukan — fallback Microsoft Edge'
                                : 'Google Chrome belum terdeteksi di mesin ini.'}
                        </div>
                      </div>
                      {onOpenChromeMainSetup && (
                        <button
                          type="button"
                          onClick={() => onOpenChromeMainSetup(manualEngine)}
                          className="rounded-lg border border-sky-400/50 bg-sky-500/20 px-2.5 py-1 font-mono text-[11px] font-bold text-sky-100 hover:bg-sky-500/30 cursor-pointer"
                        >
                          SETUP EKSTENSI {manualShort.toUpperCase()}
                        </button>
                      )}
                    </div>

                    <div className="space-y-2 rounded-lg border border-sky-500/25 bg-zinc-950/65 p-2.5">
                      <div className="font-mono text-[11px] font-semibold text-sky-200">
                        Pilih Mode Ekstensi Autofill (Clone Penuh {manualTitle}):
                      </div>
                      <label className="flex items-start gap-2 font-mono text-[11px] text-zinc-200 cursor-pointer">
                        <input
                          type="radio"
                          name="chrome-manual-autofill-mode"
                          value="RAGE_ADAPTED"
                          checked={chromeManualAutofillMode === 'RAGE_ADAPTED'}
                          onChange={() => setChromeManualAutofillMode('RAGE_ADAPTED')}
                          className="mt-0.5 accent-sky-400"
                        />
                        <span>
                          <strong className="text-emerald-300">
                            Mode A — Autofill Adaptasi RAGE (V1 + V2, Persistent)
                          </strong>
                          <span className="block text-[10px] text-zinc-400">
                            Clone penuh History, Bookmarks, Cookies &amp; seluruh ekstensi {manualTitle} Anda + memakai ekstensi <code>Roblox Form Autofill — RAGE</code> (support form V1 &amp; V2, ambil username/password/proxy RAGE &amp; simpan otomatis ke Vault).
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2 font-mono text-[11px] text-zinc-200 cursor-pointer">
                        <input
                          type="radio"
                          name="chrome-manual-autofill-mode"
                          value="MAIN_CHROME_RAW"
                          checked={chromeManualAutofillMode === 'MAIN_CHROME_RAW'}
                          onChange={() => setChromeManualAutofillMode('MAIN_CHROME_RAW')}
                          className="mt-0.5 accent-amber-400"
                        />
                        <span>
                          <strong className="text-amber-300">
                            Mode B — Ekstensi Mentah {manualShort} Utama / Teman Apa Adanya (Persistent)
                          </strong>
                          <span className="block text-[10px] text-zinc-400">
                            Clone penuh History, Bookmarks, Cookies &amp; memuat 100% ekstensi {manualTitle} Anda apa adanya (termasuk ekstensi Unpacked Developer Mode seperti <code>roblox-autofill</code> teman) tanpa ekstensi adaptasi RAGE, browser tetap terbuka antar-akun.
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2 font-mono text-[11px] text-zinc-200 cursor-pointer">
                        <input
                          type="radio"
                          name="chrome-manual-autofill-mode"
                          value="RAGE_ADAPTED_CLOSE"
                          checked={chromeManualAutofillMode === 'RAGE_ADAPTED_CLOSE'}
                          onChange={() => setChromeManualAutofillMode('RAGE_ADAPTED_CLOSE')}
                          className="mt-0.5 accent-cyan-400"
                        />
                        <span>
                          <strong className="text-cyan-300">
                            Mode C — Autofill RAGE (V1 + V2) &amp; Tutup Browser Setelah Selesai 1 Akun
                          </strong>
                          <span className="block text-[10px] text-zinc-400">
                            Clone segar profil {manualTitle} + history &amp; seluruh storage situs worker otomatis dihapus bersih setiap buka ulang (Cache statis 128 MB tetap disimpan agar hemat kuota), dan jendela {manualShort} ditutup &amp; dibuka ulang setiap selesai 1 akun.
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2 pt-1.5 border-t border-sky-500/20 font-mono text-[11px] text-sky-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={chromeManualNoDebugPort}
                          onChange={(e) => setChromeManualNoDebugPort(e.target.checked)}
                          className="mt-0.5 accent-sky-400"
                        />
                        <span>
                          <strong>{manualShort} Murni Tanpa Remote Debugging Port</strong>{' '}
                          <span className="block text-[10px] text-zinc-400">
                            Membuka {manualTitle} 100% normal tanpa flag <code>--remote-debugging-port</code> &amp; <code>--enable-unsafe-extension-debugging</code>. Gunakan <strong>Template {manualShort} Murni (v10)</strong> di bawah agar Developer Mode &amp; ekstensi unpacked tetap ON otomatis di semua worker!
                          </span>
                        </span>
                      </label>

                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/25 bg-sky-950/30 px-2.5 py-2 font-mono text-[10px]">
                        <div className="space-y-0.5">
                          <div className="text-sky-200 font-semibold">
                            Template {manualShort} Murni (kunci v10 — anti reset Developer Mode):
                          </div>
                          {activeTemplate?.exists && activeTemplate.developerMode ? (
                            <div className="text-emerald-300">
                              ✓ SIAP — Developer Mode ON • {activeTemplate.extensionCount} ekstensi ({activeTemplate.unpackedCount} unpacked) • Otomatis di-clone ke semua worker {manualShort}!
                            </div>
                          ) : (
                            <div className="text-amber-300">
                              ⚠ Belum di-setup — Klik tombol kanan, nyalakan <strong>Developer mode ON</strong> &amp; muat ekstensi 1×, tutup jendela, lalu klik <strong>SYNC EKSTENSI</strong>.
                            </div>
                          )}
                        </div>
                        {onOpenChromeMainSetup && (
                          <button
                            type="button"
                            onClick={() => onOpenChromeMainSetup(manualEngine)}
                            className="rounded-lg border border-sky-400/50 bg-sky-500/20 px-2.5 py-1 text-[10px] font-bold text-sky-100 hover:bg-sky-500/30 cursor-pointer"
                          >
                            SETUP TEMPLATE {manualShort.toUpperCase()} MURNI
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="rounded-lg border border-sky-500/20 bg-zinc-950/55 px-2.5 py-2 font-mono text-[10px] text-zinc-300 leading-relaxed space-y-1">
                      <div>
                        • <strong>Full Clone / Split {manualTitle} (Fresh Reset per Sesi):</strong> profil {manualTitle} Anda (<code>History</code>, <code>Bookmarks</code>, <code>Favicons</code>, <code>Cookies</code>, <code>Local Storage</code>, &amp; seluruh ekstensi Store + Unpacked) di-clone ke tiap worker. Saat worker dibuka ulang / sync, <strong>history &amp; storage situs worker otomatis dihapus bersih &amp; di-clone ulang segar</strong> (sambil mempertahankan Cache statis 128 MB agar hemat kuota proxy).
                      </div>
                      <div>
                        • <strong>Tips Clone Awal:</strong> tutup {manualTitle} sebentar saat pertama kali clone/sync agar file <code>History</code> &amp; <code>Cookies</code> Windows tidak terkunci.
                      </div>
                      <div>
                        • <strong>Webhook RAGE (untuk Mode B / ekstensi asli teman):</strong>{' '}
                        <code className="text-emerald-300 break-all">
                          {chromeExtInfo?.chromeMainWebhookUrl || 'http://127.0.0.1:4000/api/v1/registration/chrome-extension-webhook'}
                        </code>{' '}
                        <button
                          type="button"
                          onClick={() => {
                            const wh =
                              chromeExtInfo?.chromeMainWebhookUrl ||
                              'http://127.0.0.1:4000/api/v1/registration/chrome-extension-webhook';
                            void navigator.clipboard.writeText(wh);
                            onNotify('success', 'URL Webhook RAGE disalin! Tempel di popup ekstensi roblox-autofill jika memakai Mode B.');
                          }}
                          className="ml-1 inline-flex items-center gap-1 rounded border border-emerald-500/40 px-1.5 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-900/40 cursor-pointer"
                        >
                          <Copy className="h-2.5 w-2.5" />
                          SALIN WEBHOOK
                        </button>
                      </div>
                    </div>
                  </div>
                  );
                })()}

                {/* Chrome Extension Auto-Sync & Drop-in Custom Folder Panel */}
                {(browserVariant === 'CHROME' ||
                  browserVariant === 'CHROME_MANUAL' ||
                  browserVariant === 'EDGE_MANUAL' ||
                  browserVariant === 'CHROME_FINGERPRINT' ||
                  browserVariant === 'FINGERPRINT_CHROMIUM' ||
                  browserVariant === 'EDGE' ||
                  browserVariant === 'CHROMIUM' ||
                  browserVariant === 'ROTATE') && (() => {
                  const activeExts =
                    browserVariant === 'EDGE_MANUAL'
                      ? chromeExtInfo?.edgeExtensions || []
                      : chromeExtInfo?.extensions || [];
                  const extHostLabel = browserVariant === 'EDGE_MANUAL' ? 'Edge' : 'Chrome';
                  return (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
                        <Zap className="h-3.5 w-3.5" />
                        Ekstensi {extHostLabel} Worker &amp; Folder Drop-in Custom
                      </span>
                      <button
                        type="button"
                        disabled={syncingChromeExt}
                        onClick={onSyncChromeExtensions}
                        className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
                      >
                        {syncingChromeExt ? 'MENYINKRONKAN...' : 'SYNC EKSTENSI'}
                      </button>
                    </div>
                    <div className="text-[11px] text-zinc-300 font-mono space-y-1">
                      {activeExts.length > 0 ? (
                        <div>
                          Terdeteksi <strong>{activeExts.length} ekstensi</strong>:{' '}
                          {activeExts
                            .map(
                              (e) =>
                                `${e.name} (${e.version}${
                                  e.source === 'CUSTOM_DIR'
                                    ? ' • Drop-in'
                                    : e.source === 'CHROME_UNPACKED'
                                      ? ` • Unpacked ${extHostLabel}`
                                      : ''
                                })`
                            )
                            .join(', ')}
                        </div>
                      ) : (
                        <div className="text-amber-300">
                          Belum ada ekstensi di {extHostLabel} utama atau folder drop-in custom.
                        </div>
                      )}
                      <div className="text-[10px] text-zinc-400">
                        Folder Drop-in Chrome (taruh folder ekstensi berisi <code>manifest.json</code>):{' '}
                        <code className="text-emerald-300">
                          {chromeExtInfo?.customExtensionsDir || 'data/chrome_extensions'}
                        </code>
                      </div>
                    </div>
                  </div>
                  );
                })()}

                {/* Camoufox Engine, GeoIP & Headed/Headless Panel */}
                {browserVariant === 'CAMOUFOX_MANUAL' && (
                  <div className="rounded-xl border border-violet-500/35 bg-violet-950/20 p-3.5 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Sparkles className="h-4 w-4 text-violet-300 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-semibold text-violet-200">
                            Camoufox Anti-Detect Engine (C++ Fingerprint)
                          </div>
                          <div className="font-mono text-[10px] text-zinc-400 truncate">
                            {firefoxProfileInfo?.camoufox?.installing
                              ? firefoxProfileInfo.camoufox.installMessage ||
                                'Mengunduh Camoufox (~1,27 GB) di background...'
                              : firefoxProfileInfo?.camoufox?.installed
                                ? `Terpasang (${firefoxProfileInfo.camoufox.version || 'siap'}) • ${firefoxProfileInfo.camoufox.executablePath}`
                                : 'Binary Camoufox belum terpasang di mesin ini (~1,27 GB).'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={installingCamoufox}
                        onClick={() =>
                          onInstallCamoufox(Boolean(firefoxProfileInfo?.camoufox?.installed))
                        }
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-violet-400/45 bg-violet-500/20 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-violet-100 hover:bg-violet-500/30 disabled:opacity-50 cursor-pointer"
                      >
                        {installingCamoufox ? (
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {installingCamoufox
                            ? 'MENGUNDUH...'
                            : firefoxProfileInfo?.camoufox?.installed
                              ? 'UPDATE CAMOUFOX'
                              : 'DOWNLOAD CAMOUFOX'}
                        </span>
                      </button>
                    </div>

                    {firefoxProfileInfo?.camoufox?.installError && (
                      <div className="rounded-lg border border-rose-500/40 bg-rose-950/35 px-2.5 py-1.5 font-mono text-[10px] text-rose-200">
                        Error instalasi: {firefoxProfileInfo.camoufox.installError}
                      </div>
                    )}

                    {/* Mode Tampilan: Headed vs Headless */}
                    <div className="space-y-1.5 border-t border-violet-500/20 pt-2.5">
                      <div className="font-mono text-[11px] text-zinc-300">
                        Mode Tampilan Camoufox
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setCamoufoxHeadless(false)}
                          className={`rounded-lg border px-2.5 py-2 text-left font-mono text-[11px] transition cursor-pointer ${
                            !camoufoxHeadless
                              ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200 font-semibold'
                              : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
                          }`}
                        >
                          <div>Headed (Tampil di Layar)</div>
                          <div className="text-[10px] font-normal text-zinc-400 mt-0.5">
                            Auto-split layar + bisa klik CAPTCHA manual
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCamoufoxHeadless(true)}
                          className={`rounded-lg border px-2.5 py-2 text-left font-mono text-[11px] transition cursor-pointer ${
                            camoufoxHeadless
                              ? 'border-violet-400/60 bg-violet-500/20 text-violet-100 font-semibold'
                              : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
                          }`}
                        >
                          <div>Headless (Background)</div>
                          <div className="text-[10px] font-normal text-zinc-400 mt-0.5">
                            Tanpa jendela • hemat RAM/CPU VPS
                          </div>
                        </button>
                      </div>
                    </div>

                    {/* GeoIP Toggle */}
                    <div className="border-t border-violet-500/20 pt-2.5 space-y-1">
                      <label className="flex items-start gap-2 font-mono text-[11px] text-violet-100 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={camoufoxUseGeoIp}
                          onChange={(e) => setCamoufoxUseGeoIp(e.target.checked)}
                          className="mt-0.5 accent-violet-400"
                        />
                        <span>
                          <strong>Aktifkan GeoIP Otomatis</strong> (Timezone, Bahasa &amp; Lokasi
                          otomatis cocok dengan IP Proxy)
                        </span>
                      </label>
                      {camoufoxUseGeoIp && !useProxy && (
                        <div className="pl-5 font-mono text-[10px] text-amber-300">
                          Tips: Aktifkan Proxy di kartu #3 agar GeoIP mengikuti IP negara proxy tiap
                          worker.
                        </div>
                      )}
                    </div>

                    {/* Built-in Extensions (RAGE Autofill 0-Klik + OMOcaptcha + Violentmonkey) & Headless OMO Key Injection */}
                    {firefoxProfileInfo?.camoufox?.installed && (
                      <div className="border-t border-violet-500/20 pt-2.5 space-y-2.5">
                        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-2.5 py-2 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-semibold text-emerald-300">
                              ✓ Ekstensi Bawaan Ter-Inject Otomatis di Camoufox
                            </span>
                            <button
                              type="button"
                              onClick={onRefreshCamoufoxStatus}
                              className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                              title="Segarkan status Master Camoufox"
                            >
                              <RefreshCw className="h-3 w-3" />
                            </button>
                          </div>
                          <div className="font-mono text-[10px] text-zinc-300 leading-relaxed">
                            • <strong>RAGE Autofill 0-Klik (Native)</strong>: aktif otomatis di
                            semua worker Headed &amp; Headless (tanpa perlu install manual).
                            <br />• <strong>OMOcaptcha v1.8.3 + Violentmonkey</strong>: sudah
                            terbawa otomatis dengan izin <code>&lt;all_urls&gt;</code> penuh.
                          </div>
                        </div>

                        {/* Headless OMOcaptcha API Key Injection */}
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                            <span className="text-zinc-200 font-semibold">
                              API Key OMOcaptcha (Auto-Inject Headless — Terenkripsi Lokal)
                            </span>
                            {firefoxProfileInfo.camoufox.masterProfile?.omoApiKeyConfigured ? (
                              <span className="text-emerald-300">
                                ✓ Aktif
                                {firefoxProfileInfo.camoufox.masterProfile.omoApiKeyHint
                                  ? ` (${firefoxProfileInfo.camoufox.masterProfile.omoApiKeyHint})`
                                  : ''}
                              </span>
                            ) : (
                              <span className="text-amber-300">Belum di-inject</span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="password"
                              value={camoufoxOmoApiKey}
                              onChange={(e) => setCamoufoxOmoApiKey(e.target.value)}
                              placeholder={
                                firefoxProfileInfo.camoufox.masterProfile?.omoApiKeyConfigured
                                  ? 'Key sudah aktif — isi baru jika ingin mengganti...'
                                  : 'Tempel API Key OMOcaptcha Anda di sini...'
                              }
                              className={`${COMPACT_INPUT_CLS} flex-1 min-w-[180px] font-mono text-[11px]`}
                            />
                            <button
                              type="button"
                              disabled={injectingCamoufoxOmoKey}
                              onClick={onInjectCamoufoxOmoApiKey}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50 cursor-pointer"
                            >
                              {injectingCamoufoxOmoKey ? (
                                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Zap className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {injectingCamoufoxOmoKey
                                  ? 'MENYUNTIKKAN...'
                                  : 'INJECT KEY OMOCAPTCHA'}
                              </span>
                            </button>
                          </div>
                        </div>

                        {/* Optional Manual Master Camoufox Window */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-violet-500/15">
                          <span className="font-mono text-[10px] text-zinc-400">
                            {firefoxProfileInfo.camoufox.masterProfile?.locked
                              ? 'Jendela Master Camoufox sedang terbuka — tutup sebelum mulai batch.'
                              : 'Opsional: buka jendela Master Camoufox untuk cek setting / tambah ekstensi lain.'}
                          </span>
                          <button
                            type="button"
                            disabled={openingCamoufoxSetup}
                            onClick={onOpenCamoufoxMasterSetup}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-[10px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>
                              {openingCamoufoxSetup ? 'MEMBUKA...' : 'BUKA MASTER CAMOUFOX'}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Firefox Main / Manual / Camoufox Profile + Master Warm Profile + Userscript/Bookmarklet */}
                {(browserVariant === 'FIREFOX_MAIN' ||
                  browserVariant === 'FIREFOX_MANUAL' ||
                  browserVariant === 'CAMOUFOX_MANUAL') && (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3 space-y-2">
                      <label
                        htmlFor="firefox-profile-select"
                        className="block font-mono text-[11px] text-zinc-400"
                      >
                        Profil Mozilla Firefox Utama (%APPDATA%\Mozilla\Firefox\Profiles)
                      </label>
                      {firefoxProfileInfo && firefoxProfileInfo.profiles.length > 0 ? (
                        <select
                          id="firefox-profile-select"
                          value={customFirefoxProfilePath}
                          onChange={(e) => setCustomFirefoxProfilePath(e.target.value)}
                          className={COMPACT_INPUT_CLS + ' font-mono'}
                        >
                          {firefoxProfileInfo.profiles.map((p) => (
                            <option key={p.path} value={p.path}>
                              {p.name} ({p.path}){p.isDefault ? ' [DEFAULT UTAMA]' : ''}
                              {p.hasData === false ? ' [KOSONG]' : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id="firefox-profile-select"
                          type="text"
                          value={customFirefoxProfilePath}
                          onChange={(e) => setCustomFirefoxProfilePath(e.target.value)}
                          placeholder="C:\Users\...\AppData\Roaming\Mozilla\Firefox\Profiles\xxxx.default-release"
                          className={COMPACT_INPUT_CLS + ' font-mono'}
                        />
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 font-mono text-[10px] text-zinc-400">
                        <span className="truncate">
                          Bin: {firefoxProfileInfo?.executablePath || 'Tidak terdeteksi'}
                        </span>
                        <span
                          className={
                            firefoxProfileInfo?.isMainProfileLocked
                              ? 'text-amber-300'
                              : 'text-emerald-400'
                          }
                        >
                          {firefoxProfileInfo?.isMainProfileLocked
                            ? 'Sedang Terbuka (Auto-Sync Anti-Lock)'
                            : 'Siap / Tidak Terkunci'}
                        </span>
                      </div>
                    </div>

                    {/* Master Warm Profile Card */}
                    <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/15 p-3 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <label className="flex items-start gap-2 text-xs text-cyan-200 cursor-pointer flex-1 min-w-[200px]">
                          <input
                            type="checkbox"
                            checked={useMasterWarmProfile}
                            onChange={(e) => setUseMasterWarmProfile(e.target.checked)}
                            className="mt-0.5 accent-cyan-400"
                          />
                          <span>
                            <strong>1 Master Warm Profile RAGE</strong>
                            <span className="block text-[11px] text-zinc-400 mt-0.5">
                              History non-Roblox &amp; ekstensi tetap hangat; data Roblox selalu disterilkan setiap ganti akun.
                            </span>
                          </span>
                        </label>
                        <button
                          type="button"
                          disabled={syncingMasterProfile}
                          onClick={onSyncMasterProfile}
                          className="shrink-0 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 cursor-pointer"
                        >
                          {syncingMasterProfile
                            ? 'SYNCING...'
                            : firefoxProfileInfo?.masterProfile?.exists
                              ? 'SYNC ULANG MASTER'
                              : 'BUAT MASTER PROFILE'}
                        </button>
                      </div>
                      <div className="pl-5 font-mono text-[10px]">
                        {firefoxProfileInfo?.masterProfile?.exists ? (
                          <span className="text-emerald-300">
                            Aktif: {firefoxProfileInfo.masterProfile.nonRobloxPlacesCount} history web lain,{' '}
                            {firefoxProfileInfo.masterProfile.nonRobloxCookiesCount} cookie non-Roblox,{' '}
                            {firefoxProfileInfo.masterProfile.robloxCookiesCount} cookie Roblox,{' '}
                            {firefoxProfileInfo.masterProfile.extensionCount} ekstensi
                          </span>
                        ) : (
                          <span className="text-amber-300">
                            Otomatis dibuat saat Mulai Batch atau klik tombol di atas.
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Drop-in Custom Firefox/Camoufox Extensions (.xpi) */}
                    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="font-semibold text-zinc-200">
                          Folder Drop-in Ekstensi Custom (<code>.xpi</code>)
                        </span>
                        <span className="text-emerald-300 text-[10px]">
                          {firefoxProfileInfo?.customExtensions?.extensions.length ?? 0} file .xpi aktif
                        </span>
                      </div>
                      <div className="font-mono text-[10px] text-zinc-400">
                        Taruh file <code>.xpi</code> tambahan di{' '}
                        <code className="text-cyan-300">
                          {firefoxProfileInfo?.customExtensions?.dir || 'data/firefox_extensions'}
                        </code>{' '}
                        — otomatis dipasang ke semua worker Firefox &amp; Camoufox.
                      </div>
                      {firefoxProfileInfo?.customExtensions &&
                        firefoxProfileInfo.customExtensions.extensions.length > 0 && (
                          <div className="font-mono text-[10px] text-emerald-300">
                            Terdeteksi:{' '}
                            {firefoxProfileInfo.customExtensions.extensions
                              .map((e) => `${e.name} (${e.version})`)
                              .join(', ')}
                          </div>
                        )}
                    </div>

                    {/* Firefox Manual / Camoufox Autofill Tools (Userscript + Draggable Bookmarklet) */}
                    {(browserVariant === 'FIREFOX_MANUAL' ||
                      browserVariant === 'CAMOUFOX_MANUAL') &&
                      manualBookmarkletHref && (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 space-y-2.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                          <Flame className="h-3.5 w-3.5" />
                          <span>
                            Autofill &amp; Submit Otomatis (
                            {browserVariant === 'CAMOUFOX_MANUAL' ? 'Camoufox' : 'Firefox Manual'}{' '}
                            — Tinggal CAPTCHA)
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 leading-relaxed">
                          Pasang <strong>Userscript (0-Klik)</strong> di Violentmonkey/Tampermonkey, atau tarik tombol <strong>RAGE AUTOFILL</strong> ke Bookmark Toolbar Firefox.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          {manualUserscriptUrl && (
                            <a
                              href={manualUserscriptUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 font-mono text-[11px] font-bold text-zinc-950 hover:bg-zinc-200"
                              title="Pasang di Violentmonkey / Tampermonkey Firefox"
                            >
                              <ExternalLink className="h-3 w-3" />
                              PASANG USERSCRIPT (0-KLIK)
                            </a>
                          )}
                          <a
                            ref={(el) => {
                              if (el && manualBookmarkletHref) {
                                el.setAttribute('href', manualBookmarkletHref);
                              }
                            }}
                            onClick={(e) => {
                              e.preventDefault();
                              onNotify(
                                'success',
                                'Tarik tombol ini ke Bookmark Toolbar Firefox (jangan diklik di sini), lalu klik dari halaman Roblox!'
                              );
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 font-mono text-[11px] font-bold text-zinc-950 hover:bg-emerald-400 cursor-grab select-none"
                            title="Tarik ke Bookmark Toolbar Firefox"
                          >
                            <Bookmark className="h-3 w-3" />
                            ★ RAGE AUTOFILL
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(manualBookmarkletHref);
                              onNotify(
                                'success',
                                'Kode Bookmarklet disalin! Di Firefox tekan Ctrl+Shift+O -> Tambah Bookmark -> tempel URL.'
                              );
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 px-2.5 py-1.5 font-mono text-[11px] text-emerald-200 hover:bg-emerald-900/40 cursor-pointer"
                          >
                            <Copy className="h-3 w-3" />
                            SALIN KODE
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Card 3: Proxy & Mode Hemat Kuota */}
          <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/55 overflow-hidden">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5">
              <label className="flex items-center gap-2.5 text-sm font-semibold text-zinc-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useProxy}
                  onChange={(e) => {
                    setUseProxy(e.target.checked);
                    if (e.target.checked) setProxySectionOpen(true);
                  }}
                  className="accent-emerald-500 h-4 w-4 rounded"
                />
                <Globe className="h-4 w-4 text-emerald-400" />
                <span>3. Proxy &amp; Hemat Kuota Engine</span>
              </label>

              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                    useProxy
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {useProxy ? `${proxyLineCount} PROXY AKTIF` : 'DIRECT'}
                </span>
                <button
                  type="button"
                  aria-label="Toggle proxy section"
                  onClick={() => setProxySectionOpen((o) => !o)}
                  className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
                >
                  {proxySectionOpen ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {firefoxProfileInfo?.configuredProxyHint && !useProxy && (
              <div className="mx-4 mb-3 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-950/30 px-3 py-2 text-[11px] font-mono text-amber-200">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                <span>
                  Profil Firefox Anda sedang mengatur proxy manual ({firefoxProfileInfo.configuredProxyHint}). Centang proxy di atas &amp; isi <code>user:pass@host:port</code> agar login proxy otomatis tanpa popup!
                </span>
              </div>
            )}

            {proxySectionOpen && useProxy && (
              <div className="border-t border-zinc-800/80 p-4 sm:p-5 space-y-3">
                <textarea
                  rows={4}
                  value={proxyText}
                  onChange={(e) => setProxyText(e.target.value)}
                  placeholder={
                    'https://user:pass_country-TH:mp.evomi-proxy.com:3001\nmobile-gb.hproxy.com:8080:user-session-xxxx:pass\nhpx_api_key_anda (atau tambahkan negara: hpx_api_key TH)\nuser:pass@gw.dataimpulse.com:10000'
                  }
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 p-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500/70 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-400">
                    Dukung Evomi (<code>https://user:pass:host:port</code>), HProxy (<code>hpx_...</code> / <code>host:port:user:pass</code>), Decodo, DataImpulse, <code>curl -x</code>.
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onExpandStickyPorts}
                      className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-[11px] text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                    >
                      IMPORT HPROXY / EKSPANSI 20 STICKY
                    </button>
                    <button
                      type="button"
                      onClick={onSaveProxyConfig}
                      className="rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1.5 font-mono text-[11px] text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                    >
                      SIMPAN PROXY
                    </button>
                  </div>
                </div>

                {/* Mode Hemat Kuota Subcard */}
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/15 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-emerald-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={proxyDataSaver}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setProxyDataSaver(next);
                          if (!next) setProxyBlockHeavyMedia(false);
                        }}
                        className="accent-emerald-500"
                      />
                      <span>Mode Hemat Kuota Proxy (Disarankan)</span>
                    </label>
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                      {proxyDataSaver ? 'POTONG ~85-95% DATA' : 'FULL PROXY (0 BLOKIR)'}
                    </span>
                  </div>
                  <p className="pl-5 text-[11px] text-zinc-400 leading-relaxed">
                    {proxyDataSaver
                      ? 'Blokir gambar/media dekoratif 0-byte, potong navigasi /home sebelum melewati proxy setelah cookie tertangkap, cache JS/CSS/font lintas-akun & lintas-worker, matikan OCSP/CRL, blokir SafeBrowsing/Telemetry/domain /home, & bypass API solver (CAPTCHA tetap aman).'
                      : 'Mode Full Proxy aktif: 100% trafik (termasuk media, background, & API solver) lewat proxy tanpa blokir sama sekali. Hanya redirect /home pasca-signup yang tetap dihentikan otomatis.'}
                  </p>

                  <label
                    className={`flex items-center gap-2 pl-5 text-xs ${proxyDataSaver ? 'text-zinc-200 cursor-pointer' : 'text-zinc-500 cursor-not-allowed opacity-60'}`}
                  >
                    <input
                      type="checkbox"
                      checked={proxyDataSaver && proxyBlockHeavyMedia}
                      disabled={!proxyDataSaver}
                      onChange={(e) => setProxyBlockHeavyMedia(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <span>Hemat Ekstra (Aman CAPTCHA): Blokir Thumbnail Game &amp; Avatar (`/home`)</span>
                  </label>

                  {/* Static File Proxy Bypass & Disable Images (Berlaku di Semua Mode Browser) */}
                  <div className="mt-2 rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-3">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-100">
                          Allow static file requests to bypass the proxy
                        </span>
                        <span className="rounded-full border border-zinc-700/80 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                          SEMUA MODE BROWSER
                        </span>
                      </div>
                      <div
                        role="radiogroup"
                        aria-label="Allow static file requests to bypass the proxy"
                        className="inline-flex flex-wrap rounded-xl border border-zinc-800 bg-zinc-900/90 p-1 gap-0.5"
                      >
                        {(
                          [
                            { id: 'OFF', label: 'Off' },
                            { id: 'AUTO', label: 'Auto' },
                            { id: 'MANUAL', label: 'Manual' },
                            { id: 'DATA_SAVER', label: 'Data saver' },
                          ] as const
                        ).map((opt) => {
                          const active = proxyStaticBypassMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => setProxyStaticBypassMode(opt.id)}
                              className={`rounded-lg px-3.5 py-1.5 text-xs transition cursor-pointer ${
                                active
                                  ? 'bg-emerald-500 text-zinc-950 font-semibold shadow-sm'
                                  : 'text-zinc-300 hover:text-white hover:bg-zinc-800/70'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        {proxyStaticBypassMode === 'DATA_SAVER'
                          ? 'Melewati/memblokir video & audio langsung di dalam browser (tidak ada request keluar) — hemat kuota proxy tanpa mengekspos IP asli. Gambar, teks, sign-in, dan frame verifikasi tetap aman.'
                          : proxyStaticBypassMode === 'AUTO'
                            ? 'Meneruskan aset statis CDN publik aman (js/css/images rbxcdn & cdn.foundation) langsung tanpa proxy (0 byte proxy, muat lebih cepat). Domain inti roblox.com & frame verifikasi tetap 100% lewat proxy.'
                            : proxyStaticBypassMode === 'MANUAL'
                              ? 'Atur ekstensi file atau hostname statis kustom dipisahkan titik koma (;). Hostname aman di-bypass langsung di semua browser; ekstensi file di-bypass langsung pada Playwright dan diblokir lokal di ekstensi Chromium/Camoufox.'
                              : 'Semua request aset statis tetap melewati proxy (perilaku standar). Dapat diaktifkan kapan saja meskipun Mode Hemat Kuota Proxy OFF.'}
                      </p>
                      {proxyStaticBypassMode === 'MANUAL' && (
                        <input
                          type="text"
                          value={proxyStaticBypassRules}
                          onChange={(e) => setProxyStaticBypassRules(e.target.value)}
                          placeholder=".png;.jpg;.webp;.mp4;js.rbxcdn.com;*.rbxcdn.com"
                          className="w-full rounded-lg border border-zinc-700/90 bg-zinc-900/90 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/70 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                        />
                      )}
                      {proxyStaticBypassMode === 'AUTO' || proxyStaticBypassMode === 'MANUAL' ? (
                        <p className="text-[10px] text-amber-300/80 leading-relaxed">
                          Catatan: Mode {proxyStaticBypassMode === 'AUTO' ? 'Auto' : 'Manual'} mengunduh aset statis CDN lewat koneksi VPS langsung (bukan proxy). Gunakan <strong>Data saver</strong> jika VPS memblokir akses Roblox CDN (mis. VPS Vietnam) atau ingin 0 koneksi keluar dari IP asli.
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <div>
                        <div className="text-xs font-semibold text-zinc-100">Disable images</div>
                        <div className="text-[11px] text-zinc-400">
                          Don&apos;t show images — lighter page, loads faster. Frame verifikasi tetap dikecualikan.
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={proxyDisableImages}
                        aria-label="Disable images"
                        onClick={() => setProxyDisableImages(!proxyDisableImages)}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          proxyDisableImages ? 'bg-emerald-500' : 'bg-zinc-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                            proxyDisableImages ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 pl-5 text-xs text-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={proxyOneAccountOneSticky}
                      onChange={(e) => setProxyOneAccountOneSticky(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <span>
                      <strong>1 Akun = 1 Proxy Sticky Unik</strong> (Session ID / Port Sticky baru tiap akun Evomi / HProxy / Decodo / DataImpulse)
                    </span>
                  </label>

                  {/* Pilihan Metode Sticky DataImpulse: Session ID (Port 823) vs Port Sticky Asli (10000-30000) */}
                  {proxyOneAccountOneSticky && (
                    <div className="pl-5 pt-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-zinc-300 font-semibold">
                          Metode Sticky DataImpulse
                        </span>
                        <div className="inline-flex rounded-lg border border-zinc-700 bg-zinc-950 p-0.5 font-mono text-[11px]">
                          <button
                            type="button"
                            onClick={() => setProxyStickyMode('SESSION_ID')}
                            className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                              proxyStickyMode === 'SESSION_ID'
                                ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-500/50 font-semibold'
                                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                            }`}
                          >
                            Session ID (Port 823)
                          </button>
                          <button
                            type="button"
                            onClick={() => setProxyStickyMode('STICKY_PORT')}
                            className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                              proxyStickyMode === 'STICKY_PORT'
                                ? 'bg-amber-500/25 text-amber-200 border border-amber-500/50 font-semibold'
                                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                            }`}
                          >
                            Port Sticky (10000–20000)
                          </button>
                        </div>
                      </div>
                      <div className="font-mono text-[10px] text-zinc-400">
                        {proxyStickyMode === 'STICKY_PORT'
                          ? 'Mempertahankan port sticky resmi DataImpulse (10000–20000) tanpa pindah ke 823 & tanpa ;sessid. Jika negara target membalas 503 NO_RAY, gunakan Session ID (Port 823).'
                          : 'Menggunakan gateway universal port 823 + ;sessid.<unik> per akun (unlimited sticky session + auto-failover jika 503 NO_RAY).'}
                      </div>
                    </div>
                  )}

                  {/* Mode Distribusi Multi-Negara / Multi-Baris Proxy */}
                  <div className="pl-5 pt-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-zinc-300 font-semibold">
                        Mode Pembagian Proxy Multi-Negara
                      </span>
                      <div className="inline-flex rounded-lg border border-zinc-700 bg-zinc-950 p-0.5 font-mono text-[11px]">
                        <button
                          type="button"
                          onClick={() => setProxyDistributionMode('WORKER_GROUP')}
                          className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                            proxyDistributionMode === 'WORKER_GROUP'
                              ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-500/50 font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                          }`}
                        >
                          Bagi Rata per Worker
                        </button>
                        <button
                          type="button"
                          onClick={() => setProxyDistributionMode('RANDOM')}
                          className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                            proxyDistributionMode === 'RANDOM'
                              ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-500/50 font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                          }`}
                        >
                          Acak (Random)
                        </button>
                      </div>
                    </div>
                    {(() => {
                      const activeLines = proxyText
                        .split(/\r?\n/)
                        .map((l) => l.trim())
                        .filter((l) => l && !l.startsWith('#'));
                      const pCount = activeLines.length;
                      if (proxyDistributionMode === 'RANDOM') {
                        return (
                          <div className="font-mono text-[10px] text-cyan-300/80">
                            Setiap akun baru pada worker mana pun memilih 1 baris proxy secara acak ({pCount || 1} baris) dengan Session ID unik per akun.
                          </div>
                        );
                      }
                      if (pCount <= 1) {
                        return (
                          <div className="font-mono text-[10px] text-zinc-400">
                            Masukkan beberapa baris negara (mis. 3 baris: ID / MY / SG) agar {workerCount} worker terbagi rata per grup negara.
                          </div>
                        );
                      }
                      const wTotal = Math.max(1, workerCount);
                      const groups: Array<{ idx: number; label: string; startW: number; endW: number; count: number }> = [];
                      for (let w = 1; w <= wTotal; w++) {
                        const pIdx =
                          pCount <= wTotal
                            ? Math.min(pCount - 1, Math.floor(((w - 1) * pCount) / wTotal))
                            : (w - 1) % pCount;
                        const last = groups[groups.length - 1];
                        if (last && last.idx === pIdx && last.endW === w - 1) {
                          last.endW = w;
                          last.count++;
                        } else {
                          const rawLine = activeLines[pIdx] || '';
                          const ccMatch = rawLine.match(/(?:[-_]country[-_]|__cr\.)([a-z]{2})/i);
                          const ccTag = ccMatch ? ccMatch[1].toUpperCase() : `Proxy #${pIdx + 1}`;
                          groups.push({ idx: pIdx, label: ccTag, startW: w, endW: w, count: 1 });
                        }
                      }
                      const previewText = groups
                        .slice(0, 6)
                        .map((g) =>
                          g.startW === g.endW
                            ? `W${g.startW}: ${g.label}`
                            : `W${g.startW}–W${g.endW}: ${g.label} (${g.count})`
                        )
                        .join(' · ');
                      return (
                        <div className="font-mono text-[10px] text-emerald-300/90">
                          {previewText}
                          {groups.length > 6 ? ` · +${groups.length - 6} grup` : ''}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Action CTA Panel */}
          <div className="aax-card p-4 space-y-3">
            {/* Tombol Setor ke Akun Discord (Auto interval custom) */}
            <div className="rounded-xl border border-cyan-500/35 bg-cyan-500/10 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={discordStockBusy}
                  onClick={() => onToggleAutoDepositDiscord(!discordStockStatus?.enabled)}
                  className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 font-mono text-xs font-black transition cursor-pointer disabled:opacity-50 ${
                    discordStockStatus?.enabled
                      ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                      : 'border-zinc-700 bg-zinc-950/75 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <Send className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {discordStockStatus?.enabled
                      ? `SETOR KE AKUN DISCORD: ON (TIAP ${discordStockStatus.intervalMinutes} MENIT)`
                      : 'SETOR KE AKUN DISCORD: OFF'}
                  </span>
                </button>

                <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950/80 px-2 py-1">
                  <Clock className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={intervalDraft}
                    onChange={(e) => setIntervalDraft(e.target.value)}
                    onBlur={() => {
                      const n = Math.max(1, Math.min(1440, Math.floor(Number(intervalDraft) || 20)));
                      setIntervalDraft(String(n));
                      if (n !== (discordStockStatus?.intervalMinutes ?? 20)) {
                        onUpdateDiscordInterval(n);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const n = Math.max(1, Math.min(1440, Math.floor(Number(intervalDraft) || 20)));
                        setIntervalDraft(String(n));
                        onUpdateDiscordInterval(n);
                      }
                    }}
                    className="w-14 !border-0 !bg-transparent px-1 py-1 text-center font-mono text-xs font-black text-zinc-100"
                    title="Atur interval auto-setor dalam menit (1 - 1440)"
                  />
                  <span className="font-mono text-[10px] text-zinc-400 pr-1">mnt</span>
                </div>

                <button
                  type="button"
                  disabled={discordStockBusy || (discordStockStatus?.availableInVault ?? 0) === 0}
                  onClick={onDepositDiscordNow}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2.5 font-mono text-[11px] font-black text-amber-200 hover:bg-amber-500/25 disabled:opacity-45 cursor-pointer"
                  title="Pindahkan akun terdaftar di Vault ke Table Stock Akun Discord sekarang juga"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Setor Sekarang ({discordStockStatus?.availableInVault ?? 0})</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-zinc-400">
                <span>
                  Stock Discord: <strong className="text-cyan-300">{discordStockStatus?.totalInDiscordStock ?? 0}</strong> akun
                  {discordStockStatus?.syncMode === 'REMOTE_HTTP'
                    ? ' • Remote VPS Hub'
                    : discordStockStatus?.syncMode === 'LOCAL_SQLITE'
                      ? ' • Bot Lokal Terhubung'
                      : ''}
                </span>
                {discordStockStatus?.enabled && discordStockStatus.nextDepositAt && (
                  <span className="text-emerald-300">
                    Auto-setor berikutnya: {new Date(discordStockStatus.nextDepositAt).toLocaleTimeString('id-ID')}
                  </span>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={genLoading || batchState?.running}
              className="aax-btn-gold flex w-full items-center justify-center gap-2 px-5 py-3.5 text-xs font-mono font-black disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>
                {batchState?.running
                  ? `WORKER BERJALAN (${batchState.completedCount}/${batchState.totalTarget} • ${stopwatch.formattedElapsed})...`
                  : browserVariant === 'FIREFOX_MAIN'
                    ? `MULAI FIREFOX UTAMA & AUTOFILL (${workerCount} WORKER)`
                    : browserVariant === 'CAMOUFOX_MANUAL'
                      ? `MULAI CAMOUFOX ${camoufoxHeadless ? 'HEADLESS' : 'MANUAL'} (${workerCount} WORKER)`
                      : browserVariant === 'FINGERPRINT_CHROMIUM'
                        ? `MULAI FINGERPRINT CHROMIUM ${fingerprintChromiumHeadless ? 'HEADLESS' : 'HEADED'} (${workerCount} WORKER)`
                        : browserVariant === 'CHROME_FINGERPRINT'
                        ? `MULAI CHROME FINGERPRINT ${chromeFingerprintHeadless ? 'HEADLESS' : 'HEADED'} (${workerCount} WORKER)`
                        : `MULAI ${browserVariant} & AUTOFILL (${workerCount} WORKER)`}
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {batchState?.running && (
                <>
                  {batchState.paused ? (
                    <button
                      type="button"
                      onClick={onResumeBatchWorkers}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 font-mono text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>RESUME BATCH</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onPauseBatchWorkers}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-950/50 px-4 py-2.5 font-mono text-xs font-semibold text-amber-200 hover:bg-amber-900/50 cursor-pointer"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      <span>PAUSE BATCH</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onStopBatchWorkers}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-2.5 font-mono text-xs font-semibold text-rose-200 hover:bg-rose-900/60 cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>STOP WORKER ({batchState.activeWorkerCount})</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </form>

        {/* RIGHT COLUMN: Live Worker Monitor & Real-Time Output */}
        <div className="xl:col-span-7 space-y-4 xl:sticky xl:top-20">
          {/* Batch Telemetry & KPIs Card */}
          <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/55 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                    batchState?.running
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-800/80 text-zinc-400'
                  }`}
                >
                  <Activity className={`h-4.5 w-4.5 ${batchState?.running ? 'animate-pulse' : ''}`} />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Live Worker Monitor &amp; Output Stream
                  </h3>
                  <p className="font-mono text-[11px] text-zinc-400">
                    {batchState?.batchId
                      ? batchState.running
                        ? batchState.paused
                          ? 'Batch Dijeda (Paused) • Menunggu klik Resume'
                          : 'Batch Aktif • Refresh real-time setiap 1.5 detik'
                        : 'Batch Selesai / Standby'
                      : 'Siap menjalankan batch multi-worker dengan proxy hemat kuota'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {batchState?.running &&
                  (batchState.paused ? (
                    <button
                      type="button"
                      onClick={onResumeBatchWorkers}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-mono text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>RESUME</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onPauseBatchWorkers}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 font-mono text-xs font-semibold text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      <span>PAUSE</span>
                    </button>
                  ))}
                {stopwatch.accountsPerMinute !== null && (
                  <div
                    title="Kecepatan rata-rata akun terdaftar per menit dan per jam"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3 py-1.5 font-mono text-xs font-semibold tabular-nums text-cyan-300"
                  >
                    <Zap className="h-3.5 w-3.5 text-cyan-400" />
                    <span>
                      {stopwatch.accountsPerMinute}/mnt &bull; {stopwatch.accountsPerHour}/jam
                    </span>
                  </div>
                )}

                <div
                  title="Stopwatch durasi generate account"
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-xs font-semibold tabular-nums ${
                    batchState?.running
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : batchState?.batchId
                        ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300'
                        : 'border-zinc-800 bg-zinc-950/80 text-zinc-400'
                  }`}
                >
                  <Clock className={`h-3.5 w-3.5 ${batchState?.running ? 'animate-spin' : ''}`} />
                  <span>{stopwatch.formattedElapsed}</span>
                </div>

                <button
                  type="button"
                  onClick={onExportAllFormatted}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 px-3 py-1.5 font-mono text-[11px] font-semibold text-zinc-950 hover:bg-zinc-200 cursor-pointer"
                >
                  <Database className="h-3.5 w-3.5" />
                  <span>LIHAT SEMUA DATABASE</span>
                </button>
              </div>
            </div>

            {/* 6 KPI Summary Cards (termasuk Stopwatch & Laju Per Menit / Per Jam) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
                <div className="font-mono text-[10px] uppercase text-zinc-500">Terdaftar</div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-400">
                  {batchState?.completedCount ?? 0}
                  <span className="text-xs font-normal text-zinc-500">
                    /{batchState?.totalTarget ?? genQuantity}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-300"
                    style={{ width: `${batchPercent}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase text-zinc-500">
                  <span>Stopwatch</span>
                  {batchState?.running && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                  )}
                </div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-zinc-100">
                  {stopwatch.formattedElapsed}
                </div>
                <div className="mt-1 truncate font-mono text-[10px] tabular-nums text-zinc-400">
                  {stopwatch.etaFormatted
                    ? `ETA ${stopwatch.etaFormatted}`
                    : stopwatch.avgSecondsPerAccount !== null
                      ? `Rata-rata ${stopwatch.avgSecondsPerAccount}d/akun`
                      : batchState?.running
                        ? 'Menghitung waktu...'
                        : 'Siap mulai'}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
                <div className="font-mono text-[10px] uppercase text-zinc-500">
                  Kecepatan (Mnt / Jam)
                </div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-300">
                  {stopwatch.accountsPerMinute ?? 0}
                  <span className="text-xs font-normal text-zinc-400">/mnt</span>
                </div>
                <div className="mt-1 truncate font-mono text-[10px] tabular-nums text-cyan-300">
                  ~{stopwatch.accountsPerHour ?? 0} akun/jam
                  {stopwatch.avgSecondsPerAccount !== null
                    ? ` (${stopwatch.avgSecondsPerAccount}d)`
                    : ''}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
                <div className="font-mono text-[10px] uppercase text-zinc-500">Worker Aktif</div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-cyan-300">
                  {batchState?.activeWorkerCount ?? 0}
                </div>
                <div className="mt-1 text-[10px] font-mono text-zinc-500">
                  Target: {workerCount} slot
                </div>
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
                <div className="flex items-center justify-between gap-1 font-mono text-[10px] uppercase text-zinc-500">
                  <span>Gagal / Diganti</span>
                  <button
                    type="button"
                    onClick={onPruneFailedCandidates}
                    title="Bersihkan kandidat gagal (FAILED) dari database"
                    className="rounded border border-rose-500/30 bg-rose-950/30 px-1.5 py-0.5 font-mono text-[9px] text-rose-300 hover:bg-rose-900/40 cursor-pointer"
                  >
                    BERSIHKAN
                  </button>
                </div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-300">
                  {batchState?.failedCount ?? 0}
                  <span className="text-xs font-normal text-zinc-500">
                    {' '}
                    / {batchState?.replacedCount ?? 0}
                  </span>
                </div>
                <div className="mt-1 text-[10px] font-mono text-zinc-500">
                  {batchState?.failureBreakdown && (batchState.failedCount ?? 0) > 0
                    ? `CN:${batchState.failureBreakdown.chinaRedirect} · Close:${batchState.failureBreakdown.browserClosed} · TO:${batchState.failureBreakdown.timeout}${
                        batchState.failureBreakdown.otherError > 0
                          ? ` · Err:${batchState.failureBreakdown.otherError}`
                          : ''
                      }`
                    : 'Auto-rotate username'}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
                <div className="font-mono text-[10px] uppercase text-zinc-500">Kuota Proxy</div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-zinc-100">
                  {formatProxyBytes(batchState?.proxyTotalBytes)}
                </div>
                <div className="mt-1 text-[10px] font-mono text-emerald-400">
                  {batchState?.proxyTotalBlockedRequests ?? 0} req diblokir
                </div>
                {batchState?.proxyTopHosts && batchState.proxyTopHosts.length > 0 && (
                  <div
                    className="mt-1 truncate font-mono text-[9px] text-zinc-500"
                    title={batchState.proxyTopHosts
                      .map((h) => `${h.host}: ${formatProxyBytes(h.bytes)}`)
                      .join('\n')}
                  >
                    {batchState.proxyTopHosts
                      .slice(0, 2)
                      .map((h) => `${h.host.replace(/^www\./, '')} ${formatProxyBytes(h.bytes)}`)
                      .join(' · ')}
                  </div>
                )}
              </div>
            </div>

            {/* Worker Grid or Idle Placeholder */}
            {batchState && batchState.workers.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[420px] overflow-y-auto pr-1">
                {batchState.workers.map((w) => {
                  const countdownStyle =
                    w.remainingSeconds == null
                      ? ''
                      : w.remainingSeconds <= 15
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                        : w.remainingSeconds <= 35
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                          : 'border-zinc-700 bg-zinc-800/80 text-zinc-300';

                  return (
                    <div
                      key={w.workerId}
                      className="rounded-xl border border-zinc-800 bg-zinc-950/85 p-3.5 text-xs space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono font-bold text-zinc-100">
                            WORKER #{w.workerId}
                          </span>
                          <span className="truncate rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                            {w.browserVariant}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {w.remainingSeconds != null && (
                            <span
                              className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${countdownStyle}`}
                            >
                              {w.remainingSeconds}d
                            </span>
                          )}
                          <span
                            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] ${getStatusBadgeClasses(
                              w.state
                            )}`}
                          >
                            {w.state}
                          </span>
                        </div>
                      </div>

                      {/* Target Credentials + Quick Copy */}
                      <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/60 p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-zinc-400">
                            Target:{' '}
                            <strong className="text-zinc-100">{w.currentUsername || '—'}</strong>
                          </span>
                          {w.currentUsername && w.currentPassword && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard.writeText(w.currentUsername || '');
                                  onNotify('success', 'Username disalin');
                                }}
                                className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200 hover:border-emerald-500/40 cursor-pointer"
                              >
                                USER
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard.writeText(w.currentPassword || '');
                                  onNotify('success', 'Password disalin');
                                }}
                                className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200 hover:border-emerald-500/40 cursor-pointer"
                              >
                                PASS
                              </button>
                            </div>
                          )}
                        </div>
                        {w.formHint && (
                          <div className="font-mono text-[10px] text-emerald-300/90 leading-snug">
                            {w.formHint}
                          </div>
                        )}
                      </div>

                      {/* Proxy & Profile telemetry */}
                      <div className="space-y-1 font-mono text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-1 text-zinc-400">
                          <span className="truncate">Proxy: {w.proxyServer || 'Direct'}</span>
                          {w.proxyServer && !w.proxyServer.startsWith('Direct') && (
                            <span className="text-emerald-400 tabular-nums">
                              {formatProxyBytes(w.proxyBytes)} &bull; {w.proxyBlockedRequests ?? 0}{' '}
                              blk
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[10px] text-zinc-500" title={w.profilePath}>
                          Profil: {w.profilePath}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-zinc-800/80 pt-2 text-[11px]">
                        <span className="truncate text-zinc-300" title={w.message}>
                          {w.message}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] font-semibold text-emerald-400 tabular-nums">
                          {w.completedByWorker} selesai
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 p-6 text-center space-y-2">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-emerald-400">
                  <Play className="h-4 w-4" />
                </div>
                <div className="text-xs font-medium text-zinc-200">
                  Belum ada worker batch yang berjalan
                </div>
                <p className="mx-auto max-w-md text-[11px] text-zinc-500 leading-relaxed">
                  Atur prefix, jumlah akun, &amp; proxy di panel kiri lalu klik{' '}
                  <strong className="text-emerald-300">MULAI AUTOFILL</strong>. Progress per worker, sisa waktu, &amp; output{' '}
                  <code>username:password:cookie</code> akan tampil real-time di sini.
                </p>
              </div>
            )}

            {/* Live Registered Output Stream */}
            {batchState && batchState.registeredLines.length > 0 && (() => {
              const totalSaved = Math.max(
                batchState.registeredLinesTotal ?? batchState.registeredLines.length,
                batchState.registeredLines.length
              );
              const isCapped = totalSaved > batchState.registeredLines.length;
              const resolveFullOutputText = async (): Promise<string> => {
                if (!isCapped) return batchState.registeredLines.join('\n');
                try {
                  const res = await api.request<{ text: string; total: number }>(
                    '/registration/batch-output'
                  );
                  if (res.data?.text) return res.data.text;
                } catch {
                  // fallback ke preview jika offline
                }
                return batchState.registeredLines.join('\n');
              };

              return (
                <div className="rounded-xl border border-emerald-500/25 bg-zinc-950/90 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      <span className="font-mono text-xs font-semibold text-emerald-300">
                        LIVE OUTPUT ({totalSaved} AKUN TERSIMPAN
                        {isCapped ? ` · tampil ${batchState.registeredLines.length} terbaru` : ''})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const fullText = await resolveFullOutputText();
                          const count = downloadExportFile(fullText, 'txt');
                          onNotify('success', `Berhasil mengunduh ${count} akun ke file .TXT!`);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1 font-mono text-[11px] text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
                      >
                        <Download className="h-3 w-3 text-cyan-400" />
                        DOWNLOAD .TXT
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const fullText = await resolveFullOutputText();
                          await navigator.clipboard.writeText(fullText);
                          onNotify(
                            'success',
                            `Seluruh ${totalSaved} hasil username:password:cookie disalin ke clipboard!`
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1 font-mono text-[11px] text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                        COPY SEMUA ({totalSaved})
                      </button>
                    </div>
                  </div>
                  <textarea
                    readOnly
                    rows={5}
                    value={batchState.registeredLines.join('\n')}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-emerald-300 focus:outline-none"
                  />
                </div>
              );
            })()}
          </section>
        </div>
      </div>
    </div>
  );
}
