import React, { useEffect, useRef, useState } from 'react';
import {
  Users,
  Download,
  Plus,
  Search,
  Copy,
  Pencil,
  Trash2,
  ShieldCheck,
  ArrowUpDown,
  CheckSquare,
  X,
  Tag,
  CalendarClock,
  PackageMinus,
  Globe,
  Send,
  RefreshCw,
  FolderUp,
} from 'lucide-react';
import {
  AccountItem,
  PaginatedMeta,
  UserInfo,
  VaultHubSyncStatus,
  WsrbAccountLimitInfo,
  WsrbFolderSummary,
  WsrbLineFormat,
  WsrbProxyMode,
  WsrbPushOrder,
  WsrbSyncStatus,
} from '../api.js';
import { getStatusBadgeClasses } from './types.js';

function formatAccountCreatedAt(iso: string | null | undefined): {
  datePart: string;
  timePart: string;
  ageLabel: string;
  ageDays: number;
  fullText: string;
} {
  if (!iso) {
    return { datePart: '—', timePart: '', ageLabel: '—', ageDays: 0, fullText: '—' };
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { datePart: iso, timePart: '', ageLabel: '—', ageDays: 0, fullText: iso };
  }
  const now = new Date();
  const startOfCreatedDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.max(0, Math.round((startOfToday - startOfCreatedDay) / 86_400_000));
  const ageLabel = `${diffDays} Days`;

  const datePart = d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return {
    datePart,
    timePart,
    ageLabel,
    ageDays: diffDays,
    fullText: `${datePart} ${timePart} (${ageLabel})`,
  };
}

interface AccountsViewProps {
  user: UserInfo;
  accounts: AccountItem[];
  accountsMeta: PaginatedMeta;
  accSearch: string;
  setAccSearch: (v: string) => void;
  accCategoryFilter: string;
  setAccCategoryFilter: (v: string) => void;
  accRegStatusFilter: string;
  setAccRegStatusFilter: (v: string) => void;
  accVerifStatusFilter: string;
  setAccVerifStatusFilter: (v: string) => void;
  accSortBy: 'created_at' | 'updated_at' | 'roblox_username' | 'category';
  setAccSortBy: (v: 'created_at' | 'updated_at' | 'roblox_username' | 'category') => void;
  accSortOrder: 'asc' | 'desc';
  onToggleSortOrder: () => void;
  accPageSize?: number;
  onChangeAccPageSize?: (limit: number) => void;
  onLoadAccounts: (page: number) => void;
  onExportAllFormatted: () => void;
  onOpenCreateModal: () => void;
  onCopyAccountFormatted: (accountId: string) => void;
  onSelectAccount: (acc: AccountItem) => void;
  onDeleteAccount: (accountId: string) => void;
  selectedAccountIds: string[];
  onToggleAccountSelection: (accountId: string, shiftKey?: boolean) => void;
  onToggleSelectPage: () => void;
  onSelectAllFiltered: () => void;
  onClearSelection: () => void;
  onBulkCopySelected: () => void;
  onBulkExportSelected: () => void;
  onBulkUpdateCategory: (category: string) => void;
  onBulkDeleteSelected: () => void;
  onDeleteAllAccounts: () => void;
  onTakeAndDeleteAccounts: (quantity: number, order: 'oldest' | 'newest') => void;
  takingAccounts?: boolean;
  vaultHubStatus?: VaultHubSyncStatus | null;
  vaultHubBusy?: boolean;
  onSaveVaultHubConfig?: (cfg: {
    enabled: boolean;
    allowRemoteControl: boolean;
    hubUrl: string;
    hubSecret?: string;
    vpsLabel: string;
    deleteLocalAfterPush: boolean;
  }) => void;
  onTestVaultHub?: (cfg: { hubUrl: string; hubSecret?: string }) => void;
  onPushVaultHubNow?: () => void;
  onRegenerateVaultHubSecret?: () => void;
  wsrbSyncStatus?: WsrbSyncStatus | null;
  wsrbFolders?: WsrbFolderSummary[];
  wsrbAccountLimit?: WsrbAccountLimitInfo | null;
  wsrbBusy?: boolean;
  onLoadWsrbFolders?: (override?: { apiKey?: string }) => void;
  onSaveWsrbConfig?: (cfg: {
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
  }) => void;
  onPushWsrbNow?: () => void;
  onCopyToast?: (msg: string) => void;
}

/**
 * Searchable, filterable, multi-select Vault repository of registered Roblox accounts.
 */
export function AccountsView({
  user,
  accounts,
  accountsMeta,
  accSearch,
  setAccSearch,
  accCategoryFilter,
  setAccCategoryFilter,
  accRegStatusFilter,
  setAccRegStatusFilter,
  accVerifStatusFilter,
  setAccVerifStatusFilter,
  accSortBy,
  setAccSortBy,
  accSortOrder,
  onToggleSortOrder,
  accPageSize = 100,
  onChangeAccPageSize,
  onLoadAccounts,
  onExportAllFormatted,
  onOpenCreateModal,
  onCopyAccountFormatted,
  onSelectAccount,
  onDeleteAccount,
  selectedAccountIds,
  onToggleAccountSelection,
  onToggleSelectPage,
  onSelectAllFiltered,
  onClearSelection,
  onBulkCopySelected,
  onBulkExportSelected,
  onBulkUpdateCategory,
  onBulkDeleteSelected,
  onDeleteAllAccounts,
  onTakeAndDeleteAccounts,
  takingAccounts = false,
  vaultHubStatus = null,
  vaultHubBusy = false,
  onSaveVaultHubConfig,
  onTestVaultHub,
  onPushVaultHubNow,
  onRegenerateVaultHubSecret,
  wsrbSyncStatus,
  wsrbFolders = [],
  wsrbAccountLimit,
  wsrbBusy,
  onLoadWsrbFolders,
  onSaveWsrbConfig,
  onPushWsrbNow,
  onCopyToast,
}: AccountsViewProps) {
  const shiftPressedRef = useRef(false);
  const [bulkCategory, setBulkCategory] = useState('STANDARD');
  const [confirmingBulkDelete, setConfirmingBulkDelete] = useState(false);
  const [confirmingDeleteAll, setConfirmingDeleteAll] = useState(false);
  const [takeQuantity, setTakeQuantity] = useState<number>(100);
  const [takeOrder, setTakeOrder] = useState<'oldest' | 'newest'>('oldest');
  const [confirmingTake, setConfirmingTake] = useState(false);
  const [jumpPageInput, setJumpPageInput] = useState('');
  const [hubPanelOpen, setHubPanelOpen] = useState(false);
  const [hubEnabledDraft, setHubEnabledDraft] = useState(false);
  const [hubAllowRemoteDraft, setHubAllowRemoteDraft] = useState(true);
  const [hubUrlDraft, setHubUrlDraft] = useState('');
  const [hubSecretDraft, setHubSecretDraft] = useState('');
  const [hubLabelDraft, setHubLabelDraft] = useState('VPS-2');
  const [hubDeleteLocalDraft, setHubDeleteLocalDraft] = useState(true);

  const [wsrbPanelOpen, setWsrbPanelOpen] = useState(false);
  const [wsrbEnabledDraft, setWsrbEnabledDraft] = useState(false);
  const [wsrbApiKeyDraft, setWsrbApiKeyDraft] = useState('');
  const [wsrbFolderIdDraft, setWsrbFolderIdDraft] = useState<string>('');
  const [wsrbIntervalDraft, setWsrbIntervalDraft] = useState<number>(5);
  const [wsrbMaxPerRunDraft, setWsrbMaxPerRunDraft] = useState<number>(200);
  const [wsrbFormatDraft, setWsrbFormatDraft] = useState<WsrbLineFormat>('USER_PASS_COOKIE');
  const [wsrbProxyModeDraft, setWsrbProxyModeDraft] = useState<WsrbProxyMode>('auto');
  const [wsrbStartDraft, setWsrbStartDraft] = useState<boolean>(true);
  const [wsrbOrderDraft, setWsrbOrderDraft] = useState<WsrbPushOrder>('oldest');
  const [wsrbDeleteLocalDraft, setWsrbDeleteLocalDraft] = useState<boolean>(true);

  useEffect(() => {
    if (!wsrbSyncStatus) return;
    setWsrbEnabledDraft(wsrbSyncStatus.enabled);
    setWsrbFolderIdDraft(wsrbSyncStatus.folderId ? String(wsrbSyncStatus.folderId) : '');
    setWsrbIntervalDraft(wsrbSyncStatus.intervalMinutes || 5);
    setWsrbMaxPerRunDraft(wsrbSyncStatus.maxAccountsPerRun ?? 200);
    setWsrbFormatDraft(wsrbSyncStatus.lineFormat || 'USER_PASS_COOKIE');
    setWsrbProxyModeDraft(wsrbSyncStatus.proxyMode || 'auto');
    setWsrbStartDraft(wsrbSyncStatus.startOnImport !== false);
    setWsrbOrderDraft(wsrbSyncStatus.order || 'oldest');
    setWsrbDeleteLocalDraft(wsrbSyncStatus.deleteLocalAfterPush !== false);
  }, [wsrbSyncStatus]);

  useEffect(() => {
    if (!vaultHubStatus) return;
    setHubEnabledDraft(vaultHubStatus.enabled);
    setHubAllowRemoteDraft(vaultHubStatus.allowRemoteControl ?? true);
    setHubUrlDraft(vaultHubStatus.hubUrl || '');
    setHubLabelDraft(vaultHubStatus.vpsLabel || 'VPS-2');
    setHubDeleteLocalDraft(vaultHubStatus.deleteLocalAfterPush ?? true);
  }, [vaultHubStatus]);

  const selectedSet = new Set(selectedAccountIds);
  const allPageSelected = accounts.length > 0 && accounts.every((a) => selectedSet.has(a.id));
  const somePageSelected = accounts.some((a) => selectedSet.has(a.id)) && !allPageSelected;
  const effectiveTakeCount = Math.max(
    0,
    Math.min(accountsMeta.total, Math.max(1, Math.floor(Number(takeQuantity) || 1)))
  );

  useEffect(() => {
    setConfirmingBulkDelete(false);
  }, [selectedAccountIds.length]);

  useEffect(() => {
    setConfirmingDeleteAll(false);
    setConfirmingTake(false);
  }, [accountsMeta.total]);

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/55 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800/80 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
            <Users className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Registered Roblox Accounts ({accountsMeta.total})
            </h2>
            <p className="text-xs text-zinc-400">
              Repositori terindeks &amp; terpaginasi. Centang akun (tahan Shift untuk rentang) untuk aksi massal.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExportAllFormatted}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            EXPORT ALL (USER:PASS:COOKIE)
          </button>
          {user.role === 'ADMIN' &&
            accountsMeta.total > 0 &&
            (!confirmingDeleteAll ? (
              <button
                type="button"
                onClick={() => setConfirmingDeleteAll(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/35 px-3 py-2 font-mono text-xs text-rose-200 hover:bg-rose-900/50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                DELETE ALL
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-950/60 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingDeleteAll(false);
                    onDeleteAllAccounts();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-mono text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
                >
                  YAKIN HAPUS SEMUA ({accountsMeta.total})?
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDeleteAll(false)}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            ))}
          <button
            type="button"
            onClick={onOpenCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 font-mono text-xs font-semibold text-zinc-950 hover:bg-emerald-400 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            ADD REGISTERED ACCOUNT
          </button>
        </div>
      </div>

      {/* AMBIL & HAPUS STOK AKUN (TAKE & AUTO-DELETE DISPENSER BAR) */}
      {(user.role === 'ADMIN' || user.role === 'OPERATOR') && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 bg-emerald-950/20 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[var(--border-ink)] bg-[#ffc533] px-2.5 py-1 font-mono text-[11px] font-black text-[#0a1f3d] shadow-[2px_2px_0_var(--outline)]">
              <PackageMinus className="h-3.5 w-3.5" />
              AMBIL &amp; HAPUS STOK
            </span>
            <span className="text-[11px] font-bold text-zinc-300">
              Ambil sejumlah akun (otomatis download <code>.TXT</code> + pop-up copy) lalu hapus dari tabel:
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Preset Quick Buttons */}
            <div className="inline-flex items-center gap-1">
              {[10, 50, 100, 250, 500].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setTakeQuantity(preset);
                    setConfirmingTake(false);
                  }}
                  className={`rounded-lg border px-2 py-1 font-mono text-[11px] font-extrabold transition cursor-pointer ${
                    takeQuantity === preset
                      ? 'border-[var(--border-ink)] bg-[#38bdf8] text-[#040a14]'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {preset}
                </button>
              ))}
              {accountsMeta.total > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTakeQuantity(accountsMeta.total);
                    setConfirmingTake(false);
                  }}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-[11px] font-extrabold text-cyan-300 hover:bg-zinc-800 cursor-pointer"
                >
                  MAX ({accountsMeta.total})
                </button>
              )}
            </div>

            <div className="inline-flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={5000}
                aria-label="Jumlah akun yang ingin diambil"
                value={takeQuantity}
                onChange={(e) => {
                  setTakeQuantity(Math.max(1, Math.min(5000, Number(e.target.value) || 1)));
                  setConfirmingTake(false);
                }}
                className="w-20 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-mono text-xs font-black tabular-nums text-zinc-100"
              />
              <select
                aria-label="Urutan pengambilan akun"
                value={takeOrder}
                onChange={(e) => setTakeOrder(e.target.value as 'oldest' | 'newest')}
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-mono text-[11px] text-zinc-200"
              >
                <option value="oldest">Tertua / Terlama Dulu (FIFO)</option>
                <option value="newest">Terbaru Dulu (LIFO)</option>
              </select>
            </div>

            {!confirmingTake ? (
              <button
                type="button"
                disabled={accountsMeta.total === 0 || takingAccounts}
                onClick={() => setConfirmingTake(true)}
                className="aax-btn-gold inline-flex items-center gap-1.5 px-3.5 py-1.5 font-mono text-xs font-black disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{takingAccounts ? 'MENGAMBIL...' : `AMBIL & HAPUS (${effectiveTakeCount} AKUN)`}</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] bg-rose-950/60 p-1">
                <button
                  type="button"
                  disabled={takingAccounts}
                  onClick={() => {
                    setConfirmingTake(false);
                    onTakeAndDeleteAccounts(takeQuantity, takeOrder);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#ffc533] px-3 py-1 font-mono text-xs font-black text-[#0a1f3d] hover:bg-[#ffd04f] cursor-pointer disabled:opacity-50"
                >
                  YAKIN AMBIL &amp; HAPUS {effectiveTakeCount} AKUN?
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingTake(false)}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 font-mono text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MULTI-VPS VAULT HUB SYNC (AUTO-PUSH VPS #2 -> VPS #1 PUSAT) */}
      {(user.role === 'ADMIN' || user.role === 'OPERATOR') && vaultHubStatus && (
        <div className="border-b border-zinc-800/80 bg-zinc-950/70 px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setHubPanelOpen((o) => !o)}
              className="inline-flex items-center gap-2 font-mono text-xs font-bold text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 shrink-0" />
              <span>Multi-VPS Vault Sync (Gabung Hasil 2+ VPS ke 1 RAGE Pusat)</span>
            </button>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              {vaultHubStatus.enabled ? (
                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-emerald-300 font-bold">
                  AUTO-PUSH ON ({vaultHubStatus.vpsLabel} → Hub · Antrean: {vaultHubStatus.pendingPushCount})
                </span>
              ) : vaultHubStatus.totalReceivedCount > 0 ? (
                <span className="rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-0.5 text-cyan-200 font-bold">
                  HUB PUSAT (+{vaultHubStatus.totalReceivedCount} akun diterima)
                </span>
              ) : (
                <span className="text-zinc-400">
                  Klik untuk hubungkan VPS #2 ke VPS #1 Pusat
                </span>
              )}
              {vaultHubStatus.enabled && onPushVaultHubNow && (
                <button
                  type="button"
                  disabled={vaultHubBusy}
                  onClick={onPushVaultHubNow}
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-3 w-3" />
                  <span>PUSH SEKARANG ({vaultHubStatus.pendingPushCount})</span>
                </button>
              )}
            </div>
          </div>

          {vaultHubStatus.lastPushError && (
            <div className="mt-2 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-1.5 text-[11px] text-rose-200">
              <strong>Error Push Hub:</strong> {vaultHubStatus.lastPushError}
            </div>
          )}

          {hubPanelOpen && (
            <div className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-3 pb-1">
              {/* Kiri: Info jika VPS ini menjadi Pusat Penerima (VPS #1) */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 space-y-2">
                <div className="font-mono text-[11px] font-bold text-cyan-300">
                  A. Jika VPS ini = RAGE PUSAT (VPS #1 Penerima)
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Tempel <strong>URL</strong> &amp; <strong>Secret Key</strong> di bawah ini ke panel kanan di <strong>VPS #2</strong> agar semua hasil VPS #2 otomatis masuk ke Accounts Vault VPS ini:
                </p>
                <div className="space-y-1.5 font-mono text-[11px]">
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5">
                    <span className="truncate text-zinc-200">
                      URL: {typeof window !== 'undefined' ? window.location.origin : 'http://IP_VPS1:4000'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const origin = typeof window !== 'undefined' ? window.location.origin : '';
                        void navigator.clipboard.writeText(origin);
                        onCopyToast?.('URL RAGE Pusat disalin!');
                      }}
                      className="shrink-0 rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                    >
                      COPY
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5">
                    <span className="truncate text-emerald-300">
                      Secret: {vaultHubStatus.receiveSecret || '••••••••'}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {vaultHubStatus.receiveSecret && (
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(vaultHubStatus.receiveSecret!);
                            onCopyToast?.('Hub Secret Key disalin!');
                          }}
                          className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                        >
                          COPY
                        </button>
                      )}
                      {user.role === 'ADMIN' && onRegenerateVaultHubSecret && (
                        <button
                          type="button"
                          disabled={vaultHubBusy}
                          onClick={onRegenerateVaultHubSecret}
                          title="Buat Secret Key baru"
                          className="rounded border border-zinc-700 bg-zinc-800 p-1 text-zinc-300 hover:bg-zinc-700 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <div className="text-[10px] font-mono text-zinc-500">
                  Total akun diterima dari VPS lain: {vaultHubStatus.totalReceivedCount}
                  {vaultHubStatus.lastReceivedAt
                    ? ` · Terakhir: ${new Date(vaultHubStatus.lastReceivedAt).toLocaleString('id-ID')}`
                    : ''}
                </div>
              </div>

              {/* Kanan: Pengaturan jika VPS ini = Worker Pengirim (VPS #2, #3...) */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-emerald-300">
                    B. Jika VPS ini = VPS #2 / WORKER (Auto-Push ke Pusat)
                  </span>
                  <label className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hubEnabledDraft}
                      onChange={(e) => setHubEnabledDraft(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <span>AUTO-PUSH ON</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={hubUrlDraft}
                    onChange={(e) => setHubUrlDraft(e.target.value)}
                    placeholder="https://ragedimsong.online atau http://IP_VPS1:4000"
                    className="sm:col-span-2 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-[11px] text-zinc-100"
                  />
                  <input
                    type="text"
                    value={hubLabelDraft}
                    onChange={(e) => setHubLabelDraft(e.target.value)}
                    placeholder="Label (mis. VPS-2)"
                    className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-[11px] text-zinc-100"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="password"
                    value={hubSecretDraft}
                    onChange={(e) => setHubSecretDraft(e.target.value)}
                    placeholder={
                      vaultHubStatus.hasHubSecret
                        ? 'Secret Key tersimpan (kosongkan jika tidak ganti)'
                        : 'Tempel Secret Key rvh_... dari VPS #1'
                    }
                    className="flex-1 min-w-[200px] rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-[11px] text-zinc-100"
                  />
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hubDeleteLocalDraft}
                      onChange={(e) => setHubDeleteLocalDraft(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <span>Pindahkan ke Pusat</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-cyan-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hubAllowRemoteDraft}
                      onChange={(e) => setHubAllowRemoteDraft(e.target.checked)}
                      className="accent-cyan-500"
                    />
                    <span>Izinkan Kontrol Jarak Jauh</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <span className="font-mono text-[10px] text-zinc-500">
                    Terkirim: {vaultHubStatus.totalPushedCount} · Antrean: {vaultHubStatus.pendingPushCount}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onTestVaultHub && (
                      <button
                        type="button"
                        disabled={vaultHubBusy}
                        onClick={() =>
                          onTestVaultHub({
                            hubUrl: hubUrlDraft,
                            hubSecret: hubSecretDraft || undefined,
                          })
                        }
                        className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 font-mono text-[11px] text-zinc-200 hover:bg-zinc-700 cursor-pointer disabled:opacity-50"
                      >
                        TES KONEKSI
                      </button>
                    )}
                    {onPushVaultHubNow && (
                      <button
                        type="button"
                        disabled={vaultHubBusy || !vaultHubStatus.hubUrl}
                        onClick={onPushVaultHubNow}
                        className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 font-mono text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer disabled:opacity-50"
                      >
                        PUSH ({vaultHubStatus.pendingPushCount})
                      </button>
                    )}
                    {user.role === 'ADMIN' && onSaveVaultHubConfig && (
                      <button
                        type="button"
                        disabled={vaultHubBusy}
                        onClick={() =>
                          onSaveVaultHubConfig({
                            enabled: hubEnabledDraft,
                            allowRemoteControl: hubAllowRemoteDraft,
                            hubUrl: hubUrlDraft,
                            hubSecret: hubSecretDraft || undefined,
                            vpsLabel: hubLabelDraft,
                            deleteLocalAfterPush: hubDeleteLocalDraft,
                          })
                        }
                        className="rounded-lg bg-emerald-500 px-3 py-1 font-mono text-[11px] font-bold text-zinc-950 hover:bg-emerald-400 cursor-pointer disabled:opacity-50"
                      >
                        SIMPAN
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* AUTO-PUSH ACCOUNTS VAULT -> WSRB (W SERVICE) FOLDER */}
      {(user.role === 'ADMIN' || user.role === 'OPERATOR') && wsrbSyncStatus && (
        <div className="border-b border-zinc-800/80 bg-emerald-950/15 px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setWsrbPanelOpen((o) => !o)}
              className="inline-flex items-center gap-2 font-mono text-xs font-bold text-emerald-300 hover:text-emerald-200 cursor-pointer"
            >
              <FolderUp className="h-3.5 w-3.5 shrink-0" />
              <span>Auto-Push ke WSRB (W Service · 1 Folder · Auto Hapus Lokal)</span>
            </button>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              {wsrbSyncStatus.enabled ? (
                <span className="rounded-full border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-0.5 text-emerald-300 font-bold">
                  ON · Tiap {wsrbSyncStatus.intervalMinutes}m →{' '}
                  {wsrbSyncStatus.folderName || `Folder #${wsrbSyncStatus.folderId ?? '?'}`} ·
                  Antrean: {wsrbSyncStatus.pendingVaultCount}
                </span>
              ) : (
                <span className="text-zinc-400">
                  {wsrbSyncStatus.totalPushedCount > 0
                    ? `OFF (Total terkirim: ${wsrbSyncStatus.totalPushedCount} akun) — klik untuk atur`
                    : 'Klik untuk atur pengiriman otomatis ke folder WSRB (wsrb.org)'}
                </span>
              )}
              {wsrbSyncStatus.hasApiKey && wsrbSyncStatus.folderId && onPushWsrbNow && (
                <button
                  type="button"
                  disabled={wsrbBusy || wsrbSyncStatus.pushInFlight}
                  onClick={onPushWsrbNow}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
                >
                  {wsrbBusy || wsrbSyncStatus.pushInFlight ? (
                    <RefreshCw className="h-3 w-3 animate-spin" />
                  ) : (
                    <Send className="h-3 w-3" />
                  )}
                  <span>KIRIM SEKARANG ({wsrbSyncStatus.pendingVaultCount})</span>
                </button>
              )}
            </div>
          </div>

          {wsrbSyncStatus.lastPushError && (
            <div className="mt-2 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-1.5 text-[11px] text-rose-200">
              <strong>Error WSRB:</strong> {wsrbSyncStatus.lastPushError}
            </div>
          )}

          {wsrbPanelOpen && (
            <div className="mt-3 rounded-xl border border-emerald-500/25 bg-zinc-950/75 p-3.5 space-y-3">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {/* Kolom Kiri: API Key & Pilih 1 Folder */}
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-zinc-300 font-semibold">
                        1. API Key WSRB (<code>ws_live_...</code>)
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] ${
                          wsrbSyncStatus.hasApiKey
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {wsrbSyncStatus.hasApiKey
                          ? `TERSIMPAN (${wsrbSyncStatus.apiKeyHint || 'siap'})`
                          : 'BELUM DIISI'}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={wsrbApiKeyDraft}
                        onChange={(e) => setWsrbApiKeyDraft(e.target.value)}
                        placeholder={
                          wsrbSyncStatus.hasApiKey
                            ? 'API Key sudah terenkripsi (isi baru untuk ganti)...'
                            : 'Tempel ws_live_... dari wsrb.org/api-keys'
                        }
                        className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                      />
                      {onLoadWsrbFolders && (
                        <button
                          type="button"
                          disabled={wsrbBusy}
                          onClick={() =>
                            onLoadWsrbFolders(
                              wsrbApiKeyDraft.trim() ? { apiKey: wsrbApiKeyDraft.trim() } : {}
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1.5 font-mono text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          <RefreshCw className={`h-3 w-3 ${wsrbBusy ? 'animate-spin' : ''}`} />
                          <span>MUAT FOLDER</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-zinc-300 font-semibold">2. Pilih 1 Folder Tujuan WSRB</span>
                      {wsrbAccountLimit?.limit !== undefined && (
                        <span className="text-[10px] text-cyan-300">
                          Limit WSRB: {wsrbAccountLimit.current ?? 0}/{wsrbAccountLimit.limit}
                        </span>
                      )}
                    </div>
                    {wsrbFolders.length > 0 ? (
                      <select
                        value={wsrbFolderIdDraft}
                        onChange={(e) => setWsrbFolderIdDraft(e.target.value)}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-[11px] text-zinc-100 focus:border-emerald-500 focus:outline-none"
                      >
                        <option value="">-- Pilih Folder WSRB --</option>
                        {wsrbFolders.map((f) => (
                          <option key={f.id} value={String(f.id)}>
                            #{f.id} [{f.kind.toUpperCase()}
                            {f.game ? ` • ${f.game}` : ''}] {f.name} ({f.accountCount} akun)
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          value={wsrbFolderIdDraft}
                          onChange={(e) => setWsrbFolderIdDraft(e.target.value)}
                          placeholder="Klik MUAT FOLDER atau ketik Folder ID..."
                          className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                        />
                        {wsrbSyncStatus.folderName && (
                          <span className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-[10px] text-emerald-300 shrink-0">
                            {wsrbSyncStatus.folderName}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 font-mono text-[11px]">
                      <span className="text-zinc-400 block">Interval (Menit)</span>
                      <input
                        type="number"
                        min={1}
                        max={1440}
                        value={wsrbIntervalDraft}
                        onChange={(e) =>
                          setWsrbIntervalDraft(Math.max(1, Math.min(1440, Number(e.target.value) || 1)))
                        }
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
                      />
                    </label>
                    <label className="space-y-1 font-mono text-[11px]">
                      <span className="text-zinc-400 block">Maks Akun / Kirim (0=Semua)</span>
                      <input
                        type="number"
                        min={0}
                        max={5000}
                        value={wsrbMaxPerRunDraft}
                        onChange={(e) =>
                          setWsrbMaxPerRunDraft(Math.max(0, Math.min(5000, Number(e.target.value) || 0)))
                        }
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
                    <span className="text-zinc-500 mr-1">Cepat:</span>
                    {[1, 5, 10, 15, 20, 30].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setWsrbIntervalDraft(m)}
                        className={`rounded border px-2 py-0.5 cursor-pointer ${
                          wsrbIntervalDraft === m
                            ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200 font-bold'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                </div>

                {/* Kolom Kanan: Format, Proxy, Auto-Hapus & Status */}
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                    <label className="space-y-1">
                      <span className="text-zinc-400 block">Format Baris</span>
                      <select
                        value={wsrbFormatDraft}
                        onChange={(e) => setWsrbFormatDraft(e.target.value as WsrbLineFormat)}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-100"
                      >
                        <option value="USER_PASS_COOKIE">user:pass:cookie</option>
                        <option value="USER_COOKIE">user:cookie</option>
                        <option value="COOKIE_ONLY">cookie saja</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-zinc-400 block">Proxy WSRB</span>
                      <select
                        value={wsrbProxyModeDraft}
                        onChange={(e) => setWsrbProxyModeDraft(e.target.value as WsrbProxyMode)}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-100"
                      >
                        <option value="auto">Auto</option>
                        <option value="none">None</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-zinc-400 block">Urutan</span>
                      <select
                        value={wsrbOrderDraft}
                        onChange={(e) => setWsrbOrderDraft(e.target.value as WsrbPushOrder)}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-100"
                      >
                        <option value="oldest">Terlama (FIFO)</option>
                        <option value="newest">Terbaru (LIFO)</option>
                      </select>
                    </label>
                  </div>

                  <div className="space-y-1.5 rounded-lg border border-zinc-800 bg-zinc-900/50 p-2.5 font-mono text-[11px]">
                    <label className="flex items-center gap-2 text-emerald-300 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wsrbEnabledDraft}
                        onChange={(e) => setWsrbEnabledDraft(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      <span>Aktifkan Auto-Push Otomatis tiap {wsrbIntervalDraft} menit</span>
                    </label>
                    <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wsrbDeleteLocalDraft}
                        onChange={(e) => setWsrbDeleteLocalDraft(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      <span>Auto-hapus akun dari Accounts Vault setelah diterima WSRB</span>
                    </label>
                    <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wsrbStartDraft}
                        onChange={(e) => setWsrbStartDraft(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      <span>Langsung jalankan akun di WSRB (start: true)</span>
                    </label>
                  </div>

                  <div className="rounded-lg border border-zinc-800/90 bg-zinc-900/40 px-2.5 py-2 font-mono text-[10px] text-zinc-400 space-y-0.5">
                    <div>
                      Terakhir kirim:{' '}
                      <strong className="text-zinc-200">
                        {wsrbSyncStatus.lastPushAt
                          ? new Date(wsrbSyncStatus.lastPushAt).toLocaleString('id-ID')
                          : 'Belum pernah'}
                      </strong>{' '}
                      • Total terkirim:{' '}
                      <strong className="text-emerald-300">{wsrbSyncStatus.totalPushedCount}</strong>
                    </div>
                    {wsrbSyncStatus.lastPushAt && (
                      <div>
                        Hasil terakhir: +{wsrbSyncStatus.lastPushAdded} baru ·{' '}
                        {wsrbSyncStatus.lastPushDuplicates} duplikat ·{' '}
                        {wsrbSyncStatus.lastPushDeleted} dihapus lokal ·{' '}
                        {wsrbSyncStatus.lastPushWaiting} menunggu slot
                        {wsrbSyncStatus.lastPushRejected > 0 && (
                          <span className="text-amber-300">
                            {' '}
                            · {wsrbSyncStatus.lastPushRejected} ditolak (tetap aman di Vault
                            {wsrbSyncStatus.lastRejectedReason
                              ? `: ${wsrbSyncStatus.lastRejectedReason}`
                              : ''}
                            )
                          </span>
                        )}
                      </div>
                    )}
                    {wsrbSyncStatus.enabled && wsrbSyncStatus.nextRunAt && (
                      <div className="text-emerald-300/90">
                        Jadwal kirim berikutnya:{' '}
                        {new Date(wsrbSyncStatus.nextRunAt).toLocaleTimeString('id-ID')}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {onPushWsrbNow && (
                      <button
                        type="button"
                        disabled={
                          wsrbBusy ||
                          wsrbSyncStatus.pushInFlight ||
                          !wsrbSyncStatus.hasApiKey ||
                          !wsrbSyncStatus.folderId
                        }
                        onClick={onPushWsrbNow}
                        className="rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 py-1.5 font-mono text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer disabled:opacity-45"
                      >
                        KIRIM SEKARANG ({wsrbSyncStatus.pendingVaultCount})
                      </button>
                    )}
                    {onSaveWsrbConfig && (
                      <button
                        type="button"
                        disabled={wsrbBusy}
                        onClick={() => {
                          const parsedFolderId = Number(wsrbFolderIdDraft) || null;
                          const matchedFolder = wsrbFolders.find((f) => f.id === parsedFolderId);
                          onSaveWsrbConfig({
                            enabled: wsrbEnabledDraft,
                            apiKey: wsrbApiKeyDraft.trim() || undefined,
                            folderId: parsedFolderId,
                            folderName:
                              matchedFolder?.name ??
                              (parsedFolderId === wsrbSyncStatus.folderId
                                ? wsrbSyncStatus.folderName
                                : null),
                            folderKind:
                              matchedFolder?.kind ??
                              (parsedFolderId === wsrbSyncStatus.folderId
                                ? wsrbSyncStatus.folderKind
                                : null),
                            intervalMinutes: wsrbIntervalDraft,
                            maxAccountsPerRun: wsrbMaxPerRunDraft,
                            lineFormat: wsrbFormatDraft,
                            proxyMode: wsrbProxyModeDraft,
                            startOnImport: wsrbStartDraft,
                            order: wsrbOrderDraft,
                            deleteLocalAfterPush: wsrbDeleteLocalDraft,
                          });
                          setWsrbApiKeyDraft('');
                        }}
                        className="rounded-lg bg-emerald-500 px-3.5 py-1.5 font-mono text-[11px] font-black text-zinc-950 hover:bg-emerald-400 cursor-pointer disabled:opacity-50"
                      >
                        SIMPAN PENGATURAN WSRB
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filter & Sort Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 border-b border-zinc-800/80 bg-zinc-950/50 p-4">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            placeholder="Search username, userId, tags..."
            value={accSearch}
            onChange={(e) => setAccSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onLoadAccounts(1);
            }}
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500/70 focus:outline-none"
          />
        </div>

        <select
          value={accCategoryFilter}
          onChange={(e) => setAccCategoryFilter(e.target.value)}
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 focus:border-emerald-500/70 focus:outline-none"
        >
          <option value="">All Categories</option>
          <option value="STANDARD">STANDARD</option>
          <option value="TRADING">TRADING</option>
          <option value="STORAGE">STORAGE</option>
          <option value="TESTING">TESTING</option>
          <option value="VIP">VIP</option>
        </select>

        <select
          value={accRegStatusFilter}
          onChange={(e) => setAccRegStatusFilter(e.target.value)}
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 focus:border-emerald-500/70 focus:outline-none"
        >
          <option value="">All Reg Status</option>
          <option value="REGISTERED">REGISTERED</option>
          <option value="PENDING_CONFIRMATION">PENDING_CONFIRMATION</option>
          <option value="SUSPENDED">SUSPENDED</option>
          <option value="ARCHIVED">ARCHIVED</option>
        </select>

        <select
          value={accVerifStatusFilter}
          onChange={(e) => setAccVerifStatusFilter(e.target.value)}
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 focus:border-emerald-500/70 focus:outline-none"
        >
          <option value="">All Verification</option>
          <option value="VERIFIED">VERIFIED</option>
          <option value="VERIFICATION_REQUIRED">VERIFICATION_REQUIRED</option>
          <option value="UNVERIFIED">UNVERIFIED</option>
        </select>

        <div className="flex gap-1.5">
          <select
            value={accSortBy}
            onChange={(e) => setAccSortBy(e.target.value as any)}
            className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-emerald-500/70 focus:outline-none"
          >
            <option value="created_at">Sort: Created</option>
            <option value="roblox_username">Sort: Username</option>
            <option value="category">Sort: Category</option>
          </select>
          <button
            type="button"
            title="Toggle sort direction"
            onClick={onToggleSortOrder}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 font-mono text-xs text-zinc-300 hover:bg-zinc-800 cursor-pointer"
          >
            <ArrowUpDown className="h-3 w-3 text-cyan-400" />
            {accSortOrder.toUpperCase()}
          </button>
        </div>
      </div>

      {/* Contextual Bulk Selection Toolbar */}
      {selectedAccountIds.length > 0 && (
        <div
          role="region"
          aria-label="Bulk actions for selected accounts"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/30 bg-emerald-950/25 px-4 py-2.5 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 font-mono font-semibold text-emerald-300 tabular-nums">
              <CheckSquare className="h-3.5 w-3.5" />
              {selectedAccountIds.length} akun dipilih
            </span>

            {!allPageSelected && accounts.length > 0 && (
              <button
                type="button"
                onClick={onToggleSelectPage}
                className="rounded-lg border border-zinc-700 bg-zinc-900/90 px-2.5 py-1 font-mono text-[11px] text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                Pilih Halaman ({accounts.length})
              </button>
            )}

            {accountsMeta.total > accounts.length && selectedAccountIds.length < accountsMeta.total && (
              <button
                type="button"
                onClick={onSelectAllFiltered}
                className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1 font-mono text-[11px] text-cyan-300 hover:bg-cyan-500/20 cursor-pointer"
              >
                Pilih Semua Hasil Filter ({accountsMeta.total})
              </button>
            )}

            <button
              type="button"
              onClick={onClearSelection}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-700/80 px-2 py-1 font-mono text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
            >
              <X className="h-3 w-3" />
              Batal Pilih
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBulkCopySelected}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
            >
              <Copy className="h-3 w-3" />
              COPY SELECTED
            </button>

            <button
              type="button"
              onClick={onBulkExportSelected}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 font-mono text-[11px] text-zinc-200 hover:bg-zinc-800 cursor-pointer"
            >
              <Download className="h-3 w-3 text-cyan-400" />
              EXPORT SELECTED
            </button>

            <div className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950/90 p-0.5">
              <Tag className="ml-1.5 h-3 w-3 text-zinc-500" />
              <select
                aria-label="Bulk category"
                value={bulkCategory}
                onChange={(e) => setBulkCategory(e.target.value)}
                className="bg-transparent px-1.5 py-1 font-mono text-[11px] text-zinc-200 focus:outline-none"
              >
                <option value="STANDARD" className="bg-zinc-950">STANDARD</option>
                <option value="TRADING" className="bg-zinc-950">TRADING</option>
                <option value="STORAGE" className="bg-zinc-950">STORAGE</option>
                <option value="TESTING" className="bg-zinc-950">TESTING</option>
                <option value="VIP" className="bg-zinc-950">VIP</option>
              </select>
              <button
                type="button"
                onClick={() => onBulkUpdateCategory(bulkCategory)}
                className="rounded-md bg-zinc-800 px-2 py-1 font-mono text-[10px] font-semibold text-zinc-200 hover:bg-zinc-700 cursor-pointer"
              >
                SET KATEGORI
              </button>
            </div>

            {user.role === 'ADMIN' &&
              (!confirmingBulkDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmingBulkDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-1.5 font-mono text-[11px] text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  DELETE ({selectedAccountIds.length})
                </button>
              ) : (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingBulkDelete(false);
                      onBulkDeleteSelected();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-mono text-[11px] font-bold text-white hover:bg-rose-500 cursor-pointer"
                  >
                    YAKIN HAPUS {selectedAccountIds.length}?
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingBulkDelete(false)}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-[11px] text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-zinc-800 bg-zinc-950/60 font-mono text-[11px] uppercase text-zinc-400">
              <th className="w-11 p-0 text-center">
                <label className="flex items-center justify-center p-3.5 cursor-pointer">
                  <input
                    ref={(el) => {
                      if (el) el.indeterminate = somePageSelected;
                    }}
                    type="checkbox"
                    aria-label="Pilih semua akun di halaman ini"
                    checked={allPageSelected}
                    onChange={onToggleSelectPage}
                    className="h-4 w-4 accent-emerald-500 rounded cursor-pointer"
                  />
                </label>
              </th>
              <th className="p-3.5">Roblox Username</th>
              <th className="p-3.5">User ID</th>
              <th className="p-3.5">Category</th>
              <th className="p-3.5">Registration</th>
              <th className="p-3.5">Verification</th>
              <th className="p-3.5">Vault Status</th>
              <th className="p-3.5">Tags</th>
              <th className="p-3.5">
                <button
                  type="button"
                  onClick={() => {
                    if (accSortBy === 'created_at') {
                      onToggleSortOrder();
                    } else {
                      setAccSortBy('created_at');
                    }
                  }}
                  title="Urutkan berdasarkan tanggal akun dibuat & umur akun"
                  className="inline-flex items-center gap-1 uppercase hover:text-zinc-200 cursor-pointer"
                >
                  <span>Tanggal Dibuat / Umur</span>
                  <ArrowUpDown className="h-3 w-3 text-cyan-400" />
                </button>
              </th>
              <th className="p-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60 text-xs">
            {accounts.length === 0 ? (
              <tr>
                <td colSpan={10} className="p-8 text-center font-mono text-zinc-500">
                  No registered accounts match current filters.
                </td>
              </tr>
            ) : (
              accounts.map((acc) => {
                const isSelected = selectedSet.has(acc.id);
                const createdInfo = formatAccountCreatedAt(acc.createdAt);
                return (
                  <tr
                    key={acc.id}
                    className={`transition ${
                      isSelected
                        ? 'bg-emerald-500/[0.08] hover:bg-emerald-500/[0.12]'
                        : 'hover:bg-zinc-800/30'
                    }`}
                  >
                    <td className="w-11 p-0 text-center">
                      <label
                        onMouseDown={(e) => {
                          shiftPressedRef.current = e.shiftKey;
                        }}
                        className="flex items-center justify-center p-3.5 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select account ${acc.robloxUsername}`}
                          checked={isSelected}
                          onKeyDown={(e) => {
                            shiftPressedRef.current = e.shiftKey;
                          }}
                          onChange={() => {
                            const shift = shiftPressedRef.current;
                            shiftPressedRef.current = false;
                            onToggleAccountSelection(acc.id, shift);
                          }}
                          className="h-4 w-4 accent-emerald-500 rounded cursor-pointer"
                        />
                      </label>
                    </td>
                    <td className="p-3.5 font-mono font-medium text-zinc-100">
                      {acc.robloxUsername}
                    </td>
                    <td className="p-3.5 font-mono tabular-nums text-zinc-300">
                      {acc.robloxUserId || '—'}
                    </td>
                    <td className="p-3.5 font-mono text-zinc-300">{acc.category}</td>
                    <td className="p-3.5 font-mono">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] ${getStatusBadgeClasses(
                          acc.registrationStatus
                        )}`}
                      >
                        {acc.registrationStatus}
                      </span>
                    </td>
                    <td className="p-3.5 font-mono">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] ${getStatusBadgeClasses(
                          acc.verificationStatus
                        )}`}
                      >
                        {acc.verificationStatus}
                      </span>
                    </td>
                    <td className="p-3.5 font-mono text-[11px]">
                      {acc.hasVaultCredential ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          AES-256-GCM
                        </span>
                      ) : (
                        <span className="text-zinc-500">NO SECRET</span>
                      )}
                    </td>
                    <td className="p-3.5">
                      <div className="flex flex-wrap gap-1">
                        {acc.tags.map((t, idx) => (
                          <span
                            key={idx}
                            className="rounded-md bg-zinc-800/90 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td
                      className="p-3.5 font-mono tabular-nums whitespace-nowrap"
                      title={createdInfo.fullText}
                    >
                      <div className="flex items-center gap-1.5 text-zinc-200">
                        <CalendarClock className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                        <span className="font-bold">{createdInfo.datePart}</span>
                        <span
                          className={`rounded-md border-[1.5px] border-[var(--border-ink)] px-1.5 py-0.5 text-[10px] font-black shadow-[1.5px_1.5px_0_var(--outline)] ${
                            createdInfo.ageDays >= 7
                              ? 'bg-[var(--green-tint)] text-[var(--green-ink)]'
                              : createdInfo.ageDays >= 1
                                ? 'bg-[var(--sky-tint)] text-[var(--sky-2)]'
                                : 'bg-[var(--gold-tint)] text-[var(--gold-ink)]'
                          }`}
                        >
                          {createdInfo.ageLabel}
                        </span>
                      </div>
                      {createdInfo.timePart && (
                        <div className="pl-5 text-[10px] text-zinc-500">{createdInfo.timePart}</div>
                      )}
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onCopyAccountFormatted(acc.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                        >
                          <Copy className="h-3 w-3" />
                          COPY USER:PASS:COOKIE
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectAccount(acc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 font-mono text-[11px] text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          EDIT
                        </button>
                        {user.role === 'ADMIN' && (
                          <button
                            type="button"
                            onClick={() => onDeleteAccount(acc.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-950/30 px-2 py-1 font-mono text-[11px] text-rose-300 hover:bg-rose-900/40 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            DELETE
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 px-4 py-3 font-mono text-xs text-zinc-400">
        <div className="flex flex-wrap items-center gap-3">
          <span className="tabular-nums">
            Page {accountsMeta.page} of {accountsMeta.totalPages} ({accountsMeta.total} total accounts)
          </span>
          {onChangeAccPageSize && (
            <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300">
              <span>Per page:</span>
              <select
                value={accPageSize}
                onChange={(e) => onChangeAccPageSize(Number(e.target.value) || 100)}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-xs text-zinc-100 cursor-pointer"
              >
                {[50, 100, 200, 500, 1000].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {accountsMeta.totalPages > 1 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const target = Math.max(
                  1,
                  Math.min(accountsMeta.totalPages, Math.floor(Number(jumpPageInput) || 1))
                );
                onLoadAccounts(target);
                setJumpPageInput('');
              }}
              className="inline-flex items-center gap-1"
            >
              <input
                type="number"
                min={1}
                max={accountsMeta.totalPages}
                value={jumpPageInput}
                onChange={(e) => setJumpPageInput(e.target.value)}
                placeholder="Page..."
                className="w-20 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 placeholder:text-zinc-500"
              />
              <button
                type="submit"
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                GO
              </button>
            </form>
          )}
          <button
            type="button"
            disabled={accountsMeta.page <= 1}
            onClick={() => onLoadAccounts(1)}
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 disabled:opacity-40 hover:bg-zinc-800 cursor-pointer"
          >
            FIRST
          </button>
          <button
            type="button"
            disabled={accountsMeta.page <= 1}
            onClick={() => onLoadAccounts(accountsMeta.page - 1)}
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1 disabled:opacity-40 hover:bg-zinc-800 cursor-pointer"
          >
            PREV
          </button>
          <button
            type="button"
            disabled={accountsMeta.page >= accountsMeta.totalPages}
            onClick={() => onLoadAccounts(accountsMeta.page + 1)}
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1 disabled:opacity-40 hover:bg-zinc-800 cursor-pointer"
          >
            NEXT
          </button>
          <button
            type="button"
            disabled={accountsMeta.page >= accountsMeta.totalPages}
            onClick={() => onLoadAccounts(accountsMeta.totalPages)}
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 disabled:opacity-40 hover:bg-zinc-800 cursor-pointer"
          >
            LAST
          </button>
        </div>
      </div>
    </section>
  );
}
