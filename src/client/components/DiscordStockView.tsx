import React, { useEffect, useState } from 'react';
import {
  Send,
  RefreshCw,
  Download,
  Trash2,
  Search,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Power,
  Globe,
  KeyRound,
  Save,
  Wifi,
  PackageMinus,
  Copy,
  ArrowLeftRight,
} from 'lucide-react';
import { DiscordStockItem, DiscordStockStatus, PaginatedMeta, UserInfo } from '../api.js';

interface DiscordStockViewProps {
  user: UserInfo;
  status: DiscordStockStatus | null;
  items: DiscordStockItem[];
  meta: PaginatedMeta;
  search: string;
  setSearch: (v: string) => void;
  syncFilter: 'ALL' | 'SYNCED' | 'PENDING';
  setSyncFilter: (v: 'ALL' | 'SYNCED' | 'PENDING') => void;
  busy: boolean;
  onToggleAutoDeposit: (enabled: boolean) => void;
  onUpdateIntervalMinutes: (minutes: number) => void;
  onSaveRemoteConfig: (cfg: { remoteSyncUrl: string; remoteSyncSecret: string; vpsLabel: string }) => void;
  onTestRemoteConnection: (cfg: { remoteSyncUrl: string; remoteSyncSecret: string }) => void;
  onDepositNow: () => void;
  onSyncPendingToBot: () => void;
  onLoadPage: (page: number) => void;
  onExportAll: () => void;
  onCopyItemFormatted: (id: string) => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
  onTakeAndDeleteStock: (quantity: number, order: 'oldest' | 'newest') => void;
  onReturnToVault: (quantity: number, order: 'oldest' | 'newest') => void;
  onReturnItemToVault: (id: string) => void;
}

function formatRemainingCountdown(nextIso: string | null, nowMs: number): string {
  if (!nextIso) return '—';
  const diffSec = Math.max(0, Math.floor((new Date(nextIso).getTime() - nowMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export function DiscordStockView({
  user,
  status,
  items,
  meta,
  search,
  setSearch,
  syncFilter,
  setSyncFilter,
  busy,
  onToggleAutoDeposit,
  onUpdateIntervalMinutes,
  onSaveRemoteConfig,
  onTestRemoteConnection,
  onDepositNow,
  onSyncPendingToBot,
  onLoadPage,
  onExportAll,
  onCopyItemFormatted,
  onDeleteItem,
  onClearAll,
  onTakeAndDeleteStock,
  onReturnToVault,
  onReturnItemToVault,
}: DiscordStockViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmClear, setConfirmClear] = useState(false);
  const [takeQuantity, setTakeQuantity] = useState<number>(100);
  const [takeOrder, setTakeOrder] = useState<'oldest' | 'newest'>('oldest');
  const [confirmingTake, setConfirmingTake] = useState(false);
  const [confirmingReturnVault, setConfirmingReturnVault] = useState(false);
  const [intervalInput, setIntervalInput] = useState(String(status?.intervalMinutes ?? 20));
  const [remoteUrl, setRemoteUrl] = useState(status?.remoteSyncUrl ?? '');
  const [remoteSecret, setRemoteSecret] = useState('');
  const [vpsLabel, setVpsLabel] = useState(status?.vpsLabel ?? 'VPS-2');
  const [remoteOpen, setRemoteOpen] = useState(() => Boolean(status?.remoteSyncUrl));

  const effectiveTakeCount = Math.max(
    0,
    Math.min(meta.total, Math.max(1, Math.floor(Number(takeQuantity) || 1)))
  );

  useEffect(() => {
    setConfirmClear(false);
    setConfirmingTake(false);
    setConfirmingReturnVault(false);
  }, [meta.total]);

  useEffect(() => {
    if (status) {
      setRemoteUrl(status.remoteSyncUrl || '');
      setVpsLabel(status.vpsLabel || 'VPS-1');
      setIntervalInput(String(status.intervalMinutes || 20));
    }
  }, [status?.remoteSyncUrl, status?.vpsLabel, status?.intervalMinutes]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const enabled = Boolean(status?.enabled);

  return (
    <div className="space-y-4">
      {/* Top Status & Controls Card */}
      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/55 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Send className="h-5 w-5 text-cyan-400" />
            <div>
              <h2 className="text-sm font-black tracking-tight text-zinc-100">
                Table Stock Akun Discord (Auto-Setor {status?.intervalMinutes ?? 20} Menit)
              </h2>
              <p className="text-xs text-zinc-400">
                Akun hasil generate di Accounts Vault otomatis berpindah ke tabel ini tiap {status?.intervalMinutes ?? 20} menit &amp; langsung masuk stok Bot Discord Store.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950/75 px-2.5 py-1.5">
              <Clock className="h-3.5 w-3.5 text-cyan-400" />
              <span className="font-mono text-[11px] text-zinc-400">Tiap</span>
              <input
                type="number"
                min={1}
                max={1440}
                value={intervalInput}
                onChange={(e) => setIntervalInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const n = Math.max(1, Math.min(1440, Math.floor(Number(intervalInput) || 20)));
                    setIntervalInput(String(n));
                    onUpdateIntervalMinutes(n);
                  }
                }}
                className="w-16 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-center font-mono text-xs font-black text-zinc-100"
              />
              <span className="font-mono text-[11px] text-zinc-400">menit</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const n = Math.max(1, Math.min(1440, Math.floor(Number(intervalInput) || 20)));
                  setIntervalInput(String(n));
                  onUpdateIntervalMinutes(n);
                }}
                className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2 py-1 font-mono text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer disabled:opacity-50"
              >
                Set
              </button>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => onToggleAutoDeposit(!enabled)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 font-mono text-xs font-black transition cursor-pointer disabled:opacity-50 ${
                enabled
                  ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                  : 'border-zinc-700 bg-zinc-950/70 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              <span>
                {enabled
                  ? `AUTO-SETOR (${status?.intervalMinutes ?? 20}M): ON`
                  : `AUTO-SETOR (${status?.intervalMinutes ?? 20}M): OFF`}
              </span>
            </button>

            <button
              type="button"
              disabled={busy || (status?.availableInVault ?? 0) === 0}
              onClick={onDepositNow}
              className="aax-btn-gold inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>SETOR SEKARANG ({status?.availableInVault ?? 0})</span>
            </button>
          </div>
        </div>

        {/* KPI Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
            <div className="font-mono text-[11px] text-zinc-400">Siap Disetor (Vault)</div>
            <div className="mt-1 font-mono text-xl font-black text-amber-300 tabular-nums">
              {(status?.availableInVault ?? 0).toLocaleString('id-ID')}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-500">Akun REGISTERED di Vault</div>
          </div>

          <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
            <div className="font-mono text-[11px] text-zinc-400">Total Stock Akun Discord</div>
            <div className="mt-1 font-mono text-xl font-black text-cyan-300 tabular-nums">
              {(status?.totalInDiscordStock ?? 0).toLocaleString('id-ID')}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-500">
              Tersync Bot: {status?.syncedToBotCount ?? 0} • Pending: {status?.pendingBotSyncCount ?? 0}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
            <div className="flex items-center gap-1 font-mono text-[11px] text-zinc-400">
              <Clock className="h-3 w-3 text-emerald-400" />
              <span>Jadwal Setor Berikutnya</span>
            </div>
            <div className="mt-1 font-mono text-xl font-black text-emerald-300 tabular-nums">
              {enabled ? formatRemainingCountdown(status?.nextDepositAt ?? null, nowMs) : 'OFF'}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-500">
              Interval: {status?.intervalMinutes ?? 20} menit
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
            <div className="font-mono text-[11px] text-zinc-400">Koneksi Bot Discord</div>
            <div className="mt-1 flex items-center gap-1.5 font-mono text-sm font-black">
              {status?.syncMode === 'REMOTE_HTTP' ? (
                <>
                  <Globe className="h-4 w-4 text-cyan-400 shrink-0" />
                  <span className="text-cyan-300">REMOTE VPS HUB</span>
                </>
              ) : status?.syncMode === 'LOCAL_SQLITE' ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span className="text-emerald-300">LOKAL (SQLITE)</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                  <span className="text-amber-300">BELUM TERHUBUNG</span>
                </>
              )}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-500 truncate" title={status?.remoteSyncUrl || status?.botDbPath}>
              {status?.syncMode === 'REMOTE_HTTP'
                ? status.remoteSyncUrl
                : 'discord-store-bot/data/store.sqlite'}
            </div>
          </div>
        </div>

        {status?.lastSyncError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200">
            <strong>Error Sync Terakhir:</strong> {status.lastSyncError}
          </div>
        )}

        {/* Multi-VPS Remote Sync Configuration Panel */}
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setRemoteOpen((o) => !o)}
              className="inline-flex items-center gap-2 text-left font-mono text-xs font-bold text-cyan-300 cursor-pointer"
            >
              <Globe className="h-4 w-4" />
              <span>Pengaturan Multi-VPS Remote Sync (Untuk VPS #2, VPS #3, dst.)</span>
            </button>
            <span className="font-mono text-[11px] text-zinc-400">
              {status?.syncMode === 'REMOTE_HTTP'
                ? `Aktif (${status.vpsLabel})`
                : 'Kosongkan URL jika VPS ini menjalankan Bot Discord lokal'}
            </span>
          </div>

          {remoteOpen && (
            <div className="space-y-3 pt-1">
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Di <strong>VPS #1</strong> (yang menjalankan Bot Discord), jalankan <code>/sync-info</code> di Discord untuk melihat <strong>URL &amp; Sync Secret Key</strong> (bisa pakai IP VPS #1 port <code>4050</code> atau <code>cloudflared tunnel --url http://127.0.0.1:4050</code>). Lalu tempel di <strong>VPS #2</strong> di bawah ini agar hasil generate VPS #2 otomatis masuk ke 1 Bot Discord setiap 20 menit!
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div className="md:col-span-2">
                  <label className="mb-1 block font-mono text-[11px] text-zinc-400">
                    Remote Bot Sync URL (kosongkan = mode lokal)
                  </label>
                  <input
                    type="text"
                    value={remoteUrl}
                    onChange={(e) => setRemoteUrl(e.target.value)}
                    placeholder="https://xxxx.trycloudflare.com/api/restock atau http://IP_VPS1:4050/api/restock"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2 font-mono text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[11px] text-zinc-400">
                    Label VPS Ini
                  </label>
                  <input
                    type="text"
                    value={vpsLabel}
                    onChange={(e) => setVpsLabel(e.target.value)}
                    placeholder="VPS-2"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2 font-mono text-xs text-zinc-100"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-end gap-2.5">
                <div className="flex-1 min-w-[240px]">
                  <label className="mb-1 flex items-center gap-1.5 font-mono text-[11px] text-zinc-400">
                    <KeyRound className="h-3 w-3" />
                    <span>
                      Sync Secret Key{' '}
                      {status?.hasRemoteSyncSecret && (
                        <strong className="text-emerald-300">(Sudah tersimpan terenkripsi — kosongkan jika tidak diubah)</strong>
                      )}
                    </span>
                  </label>
                  <input
                    type="password"
                    value={remoteSecret}
                    onChange={(e) => setRemoteSecret(e.target.value)}
                    placeholder={status?.hasRemoteSyncSecret ? '••••••••••••••••••••' : 'kzx_... (dari /sync-info di Discord)'}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2 font-mono text-xs text-zinc-100"
                  />
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    onSaveRemoteConfig({
                      remoteSyncUrl: remoteUrl,
                      remoteSyncSecret: remoteSecret,
                      vpsLabel,
                    });
                    setRemoteSecret('');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/20 px-3.5 py-2 font-mono text-xs font-bold text-emerald-200 hover:bg-emerald-500/30 cursor-pointer disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Simpan</span>
                </button>

                <button
                  type="button"
                  disabled={busy || !remoteUrl.trim()}
                  onClick={() =>
                    onTestRemoteConnection({
                      remoteSyncUrl: remoteUrl,
                      remoteSyncSecret: remoteSecret,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 font-mono text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer disabled:opacity-50"
                >
                  <Wifi className="h-3.5 w-3.5" />
                  <span>Tes Koneksi</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Filter, Toolbar & Table */}
      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/55 overflow-hidden">
        {/* AMBIL & HAPUS STOK AKUN DISCORD (TAKE & AUTO-DELETE DISPENSER BAR) */}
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
                {meta.total > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTakeQuantity(meta.total);
                      setConfirmingTake(false);
                    }}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-[11px] font-extrabold text-cyan-300 hover:bg-zinc-800 cursor-pointer"
                  >
                    MAX ({meta.total})
                  </button>
                )}
              </div>

              <div className="inline-flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={5000}
                  aria-label="Jumlah akun stock Discord yang ingin diambil"
                  value={takeQuantity}
                  onChange={(e) => {
                    setTakeQuantity(Math.max(1, Math.min(5000, Number(e.target.value) || 1)));
                    setConfirmingTake(false);
                  }}
                  className="w-20 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-mono text-xs font-black tabular-nums text-zinc-100"
                />
                <select
                  aria-label="Urutan pengambilan stock Discord"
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
                  disabled={busy || meta.total === 0}
                  onClick={() => {
                    setConfirmingReturnVault(false);
                    setConfirmingTake(true);
                  }}
                  className="aax-btn-gold inline-flex items-center gap-1.5 px-3.5 py-1.5 font-mono text-xs font-black disabled:opacity-40 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>AMBIL &amp; HAPUS ({effectiveTakeCount} AKUN)</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] bg-rose-950/60 p-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setConfirmingTake(false);
                      onTakeAndDeleteStock(takeQuantity, takeOrder);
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

              {!confirmingReturnVault ? (
                <button
                  type="button"
                  disabled={busy || meta.total === 0}
                  onClick={() => {
                    setConfirmingTake(false);
                    setConfirmingReturnVault(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/50 bg-cyan-500/20 px-3.5 py-1.5 font-mono text-xs font-black text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40 cursor-pointer"
                  title="Pindahkan sejumlah akun kembali ke Accounts Vault (dan kurangi dari Bot Discord)"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  <span>PINDAH KE VAULT ({effectiveTakeCount})</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 rounded-xl border-2 border-cyan-500/60 bg-cyan-950/60 p-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setConfirmingReturnVault(false);
                      onReturnToVault(takeQuantity, takeOrder);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-cyan-400 px-3 py-1 font-mono text-xs font-black text-zinc-950 hover:bg-cyan-300 cursor-pointer disabled:opacity-50"
                  >
                    YAKIN PINDAH {effectiveTakeCount} AKUN KE VAULT?
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingReturnVault(false)}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 font-mono text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
            <div className="relative flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onLoadPage(1);
                }}
                placeholder="Cari username di stock Discord..."
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950/70 pl-8 pr-3 py-2 text-xs text-zinc-100"
              />
            </div>

            <select
              value={syncFilter}
              onChange={(e) => setSyncFilter(e.target.value as 'ALL' | 'SYNCED' | 'PENDING')}
              className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs text-zinc-100"
            >
              <option value="ALL">Semua Status Sync</option>
              <option value="SYNCED">Sudah Masuk Bot Discord</option>
              <option value="PENDING">Pending Sync Bot</option>
            </select>

            <button
              type="button"
              onClick={() => onLoadPage(1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950/70 px-3 py-2 font-mono text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(status?.pendingBotSyncCount ?? 0) > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={onSyncPendingToBot}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 font-mono text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Sync {status?.pendingBotSyncCount} Pending ke Bot</span>
              </button>
            )}

            <button
              type="button"
              disabled={busy || meta.total === 0}
              onClick={onExportAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 font-mono text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export .txt ({meta.total})</span>
            </button>

            {user.role === 'ADMIN' && meta.total > 0 && (
              confirmClear ? (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/50 px-2.5 py-1.5">
                  <span className="font-mono text-[11px] text-rose-200">Hapus semua?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClear(false);
                      onClearAll();
                    }}
                    className="rounded-lg bg-rose-600 px-2 py-0.5 font-mono text-[11px] font-bold text-white cursor-pointer"
                  >
                    YA
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-lg bg-zinc-800 px-2 py-0.5 font-mono text-[11px] text-zinc-200 cursor-pointer"
                  >
                    BATAL
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 font-mono text-xs font-bold text-rose-200 hover:bg-rose-900/50 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Hapus Semua</span>
                </button>
              )
            )}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-zinc-800/80 bg-zinc-950/50">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 bg-zinc-900/70 font-mono text-[11px] uppercase text-zinc-400">
              <tr>
                <th className="px-3.5 py-2.5">Username</th>
                <th className="px-3.5 py-2.5">Mode Setor</th>
                <th className="px-3.5 py-2.5">Status Bot Discord</th>
                <th className="px-3.5 py-2.5">Waktu Disetor</th>
                <th className="px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-zinc-400">
                    Belum ada akun di tabel <strong>Stock Akun Discord</strong>. Aktifkan tombol{' '}
                    <strong>Setor ke Akun Discord</strong> sebelum generate atau klik <strong>Setor Sekarang</strong>.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-zinc-800/30">
                    <td className="px-3.5 py-2.5 font-mono font-bold text-zinc-100">
                      {item.robloxUsername}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${
                          item.sourceMode === 'AUTO_20M'
                            ? 'border-cyan-500/35 bg-cyan-500/15 text-cyan-200'
                            : 'border-amber-500/35 bg-amber-500/15 text-amber-200'
                        }`}
                      >
                        {item.sourceMode === 'AUTO_20M' ? 'AUTO 20 MENIT' : 'MANUAL'}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5">
                      {item.discordBotSynced ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
                          <CheckCircle2 className="h-3 w-3" />
                          SYNCED TO BOT
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                          <Clock className="h-3 w-3" />
                          PENDING SYNC
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-zinc-400">
                      {new Date(item.depositedAt).toLocaleString('id-ID')}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {(user.role === 'ADMIN' || user.role === 'OPERATOR') && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onReturnItemToVault(item.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2 py-1 font-mono text-[11px] text-cyan-200 hover:bg-cyan-500/20 cursor-pointer disabled:opacity-40"
                              title="Pindahkan akun ini kembali ke Accounts Vault"
                            >
                              <ArrowLeftRight className="h-3 w-3" />
                              KE VAULT
                            </button>
                            <button
                              type="button"
                              onClick={() => onCopyItemFormatted(item.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 font-mono text-[11px] text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                              title="Salin username:password:cookie"
                            >
                              <Copy className="h-3 w-3" />
                              COPY
                            </button>
                          </>
                        )}
                        {user.role === 'ADMIN' && (
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-950/35 px-2 py-1 font-mono text-[11px] text-rose-200 hover:bg-rose-900/45 cursor-pointer"
                            title="Hapus dari tabel Stock Akun Discord"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {meta.totalPages > 1 && (
          <div className="flex items-center justify-between pt-1 font-mono text-xs text-zinc-400">
            <span>
              Halaman {meta.page} / {meta.totalPages} ({meta.total} akun)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={meta.page <= 1}
                onClick={() => onLoadPage(meta.page - 1)}
                className="rounded-lg border border-zinc-700 px-3 py-1 disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={meta.page >= meta.totalPages}
                onClick={() => onLoadPage(meta.page + 1)}
                className="rounded-lg border border-zinc-700 px-3 py-1 disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
        </div>
      </section>
    </div>
  );
}
