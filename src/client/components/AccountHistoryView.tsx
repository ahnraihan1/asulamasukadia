import React, { useEffect, useState } from 'react';
import {
  Archive,
  Search,
  RefreshCw,
  Download,
  Trash2,
  Copy,
  ShoppingBag,
  Repeat,
  PackageMinus,
  Ban,
} from 'lucide-react';
import {
  AccountHistoryItem,
  AccountHistorySummary,
  PaginatedMeta,
  UserInfo,
} from '../api.js';

interface AccountHistoryViewProps {
  user: UserInfo;
  items: AccountHistoryItem[];
  summary: AccountHistorySummary | null;
  meta: PaginatedMeta;
  search: string;
  setSearch: (v: string) => void;
  dispositionFilter: string;
  setDispositionFilter: (v: string) => void;
  busy: boolean;
  onLoadPage: (page: number) => void;
  onCopyItemFormatted: (id: string) => void;
  onExportFiltered: () => void;
  onDeleteItem: (id: string) => void;
  onClearFiltered: () => void;
}

function getDispositionMeta(disposition: AccountHistoryItem['disposition']): {
  label: string;
  cls: string;
} {
  switch (disposition) {
    case 'SOLD':
      return {
        label: 'SOLD (DISCORD)',
        cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200',
      };
    case 'REPLACE':
      return {
        label: 'REPLACE (DISCORD)',
        cls: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
      };
    case 'TAKEN_VAULT':
      return {
        label: 'DIAMBIL (VAULT)',
        cls: 'border-sky-500/40 bg-sky-500/15 text-sky-200',
      };
    case 'TAKEN_DISCORD':
      return {
        label: 'DIAMBIL (DISCORD)',
        cls: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200',
      };
    case 'CLEARED':
      return {
        label: 'CLEARED (DISCORD)',
        cls: 'border-rose-500/40 bg-rose-500/15 text-rose-200',
      };
    case 'DELETED':
    default:
      return {
        label: 'DELETED (VAULT)',
        cls: 'border-zinc-600/50 bg-zinc-800/70 text-zinc-300',
      };
  }
}

function getSourceLabel(source: AccountHistoryItem['source']): string {
  switch (source) {
    case 'BOT_DISCORD':
      return 'Bot Discord';
    case 'DISCORD_STOCK':
      return 'Stock Discord';
    case 'ACCOUNTS_VAULT':
    default:
      return 'Accounts Vault';
  }
}

export function AccountHistoryView({
  user,
  items,
  summary,
  meta,
  search,
  setSearch,
  dispositionFilter,
  setDispositionFilter,
  busy,
  onLoadPage,
  onCopyItemFormatted,
  onExportFiltered,
  onDeleteItem,
  onClearFiltered,
}: AccountHistoryViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setConfirmClear(false);
  }, [meta.total, dispositionFilter]);

  const totalTaken = (summary?.takenVaultCount ?? 0) + (summary?.takenDiscordCount ?? 0);
  const totalRemoved = (summary?.clearedCount ?? 0) + (summary?.deletedCount ?? 0);

  return (
    <div className="space-y-4">
      {/* Header & KPI Summary */}
      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/55 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Archive className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-sm font-black tracking-tight text-zinc-100">
                Riwayat Akun Keluar (Sold, Replace, Diambil, &amp; Dihapus)
              </h2>
              <p className="text-xs text-zinc-400">
                Arsip terenkripsi seluruh akun yang sudah terjual di Discord, dikirim /replace, diambil manual lewat Ambil &amp; Hapus Stok, atau dihapus.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => setDispositionFilter('ALL')}
            className={`text-left rounded-xl border p-3 transition cursor-pointer ${
              dispositionFilter === 'ALL'
                ? 'border-cyan-500/60 bg-cyan-950/25'
                : 'border-zinc-800/80 bg-zinc-950/60 hover:bg-zinc-900/70'
            }`}
          >
            <div className="font-mono text-[11px] text-zinc-400">Total Riwayat</div>
            <div className="mt-1 font-mono text-xl font-black text-zinc-100 tabular-nums">
              {(summary?.total ?? 0).toLocaleString('id-ID')}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-500">Semua akun keluar</div>
          </button>

          <button
            type="button"
            onClick={() => setDispositionFilter('SOLD')}
            className={`text-left rounded-xl border p-3 transition cursor-pointer ${
              dispositionFilter === 'SOLD'
                ? 'border-emerald-500/60 bg-emerald-950/30'
                : 'border-zinc-800/80 bg-zinc-950/60 hover:bg-zinc-900/70'
            }`}
          >
            <div className="flex items-center gap-1 font-mono text-[11px] text-emerald-300">
              <ShoppingBag className="h-3 w-3" />
              <span>Sold (Discord)</span>
            </div>
            <div className="mt-1 font-mono text-xl font-black text-emerald-300 tabular-nums">
              {(summary?.soldCount ?? 0).toLocaleString('id-ID')}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-500">Terjual ke buyer</div>
          </button>

          <button
            type="button"
            onClick={() => setDispositionFilter('REPLACE')}
            className={`text-left rounded-xl border p-3 transition cursor-pointer ${
              dispositionFilter === 'REPLACE'
                ? 'border-amber-500/60 bg-amber-950/30'
                : 'border-zinc-800/80 bg-zinc-950/60 hover:bg-zinc-900/70'
            }`}
          >
            <div className="flex items-center gap-1 font-mono text-[11px] text-amber-300">
              <Repeat className="h-3 w-3" />
              <span>Replace (Discord)</span>
            </div>
            <div className="mt-1 font-mono text-xl font-black text-amber-300 tabular-nums">
              {(summary?.replaceCount ?? 0).toLocaleString('id-ID')}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-500">Garansi via /replace</div>
          </button>

          <button
            type="button"
            onClick={() => setDispositionFilter('TAKEN')}
            className={`text-left rounded-xl border p-3 transition cursor-pointer ${
              dispositionFilter === 'TAKEN' ||
              dispositionFilter === 'TAKEN_VAULT' ||
              dispositionFilter === 'TAKEN_DISCORD'
                ? 'border-sky-500/60 bg-sky-950/30'
                : 'border-zinc-800/80 bg-zinc-950/60 hover:bg-zinc-900/70'
            }`}
          >
            <div className="flex items-center gap-1 font-mono text-[11px] text-sky-300">
              <PackageMinus className="h-3 w-3" />
              <span>Stok Diambil</span>
            </div>
            <div className="mt-1 font-mono text-xl font-black text-sky-300 tabular-nums">
              {totalTaken.toLocaleString('id-ID')}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-500">
              Vault: {summary?.takenVaultCount ?? 0} • Discord: {summary?.takenDiscordCount ?? 0}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDispositionFilter('REMOVED')}
            className={`text-left rounded-xl border p-3 transition cursor-pointer ${
              dispositionFilter === 'REMOVED' ||
              dispositionFilter === 'CLEARED' ||
              dispositionFilter === 'DELETED'
                ? 'border-rose-500/60 bg-rose-950/30'
                : 'border-zinc-800/80 bg-zinc-950/60 hover:bg-zinc-900/70'
            }`}
          >
            <div className="flex items-center gap-1 font-mono text-[11px] text-rose-300">
              <Ban className="h-3 w-3" />
              <span>Cleared / Deleted</span>
            </div>
            <div className="mt-1 font-mono text-xl font-black text-rose-300 tabular-nums">
              {totalRemoved.toLocaleString('id-ID')}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-500">
              Discord: {summary?.clearedCount ?? 0} • Vault: {summary?.deletedCount ?? 0}
            </div>
          </button>
        </div>
      </section>

      {/* Toolbar & Table */}
      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/55 p-4 sm:p-5 space-y-4">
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
                placeholder="Cari username, Discord ID, pelaku, catatan..."
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950/70 pl-8 pr-3 py-2 text-xs text-zinc-100"
              />
            </div>

            <select
              value={dispositionFilter}
              onChange={(e) => setDispositionFilter(e.target.value)}
              className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs text-zinc-100"
            >
              <option value="ALL">Semua Status</option>
              <option value="SOLD">SOLD (Terjual Discord)</option>
              <option value="REPLACE">REPLACE (Garansi Discord)</option>
              <option value="TAKEN">Semua Stok Diambil (Vault + Discord)</option>
              <option value="TAKEN_VAULT">Diambil dari Account Vault</option>
              <option value="TAKEN_DISCORD">Diambil dari Stock Discord</option>
              <option value="REMOVED">Semua Cleared / Deleted</option>
              <option value="CLEARED">Cleared (Discord)</option>
              <option value="DELETED">Deleted (Account Vault)</option>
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
            {(user.role === 'ADMIN' || user.role === 'OPERATOR') && (
              <button
                type="button"
                disabled={busy || meta.total === 0}
                onClick={onExportFiltered}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 font-mono text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export .txt ({meta.total})</span>
              </button>
            )}

            {user.role === 'ADMIN' &&
              meta.total > 0 &&
              (confirmClear ? (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/50 px-2.5 py-1.5">
                  <span className="font-mono text-[11px] text-rose-200">
                    Hapus {dispositionFilter === 'ALL' ? 'semua' : dispositionFilter}?
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setConfirmClear(false);
                      onClearFiltered();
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
                  <span>Bersihkan Riwayat</span>
                </button>
              ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-zinc-800/80 bg-zinc-950/50">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 bg-zinc-900/70 font-mono text-[11px] uppercase text-zinc-400">
              <tr>
                <th className="px-3.5 py-2.5">Username</th>
                <th className="px-3.5 py-2.5">Status</th>
                <th className="px-3.5 py-2.5">Sumber</th>
                <th className="px-3.5 py-2.5">Penerima / Pelaku</th>
                <th className="px-3.5 py-2.5">Keterangan</th>
                <th className="px-3.5 py-2.5">Waktu</th>
                <th className="px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-zinc-400">
                    Belum ada riwayat akun keluar yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const badge = getDispositionMeta(item.disposition);
                  return (
                    <tr key={item.id} className="hover:bg-zinc-800/30">
                      <td className="px-3.5 py-2.5 font-mono font-bold text-zinc-100">
                        {item.robloxUsername}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-zinc-300">
                        {getSourceLabel(item.source)}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-zinc-300">
                        {item.recipient ? (
                          <span className="text-cyan-300">UID: {item.recipient}</span>
                        ) : item.actor ? (
                          <span>{item.actor}</span>
                        ) : (
                          <span className="text-zinc-500">—</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-[11px] text-zinc-400 max-w-xs truncate" title={item.notes || ''}>
                        {item.notes || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                        {new Date(item.occurredAt).toLocaleString('id-ID')}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {(user.role === 'ADMIN' || user.role === 'OPERATOR') && item.hasCredential && (
                            <button
                              type="button"
                              onClick={() => onCopyItemFormatted(item.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 font-mono text-[11px] text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                              title="Salin username:password:cookie"
                            >
                              <Copy className="h-3 w-3" />
                              COPY
                            </button>
                          )}
                          {user.role === 'ADMIN' && (
                            <button
                              type="button"
                              onClick={() => onDeleteItem(item.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-950/35 px-2 py-1 font-mono text-[11px] text-rose-200 hover:bg-rose-900/45 cursor-pointer"
                              title="Hapus baris riwayat ini"
                            >
                              <Trash2 className="h-3 w-3" />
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
      </section>
    </div>
  );
}
