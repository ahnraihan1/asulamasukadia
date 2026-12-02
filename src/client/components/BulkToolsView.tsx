import React, { useMemo, useRef, useState } from 'react';
import { Upload, Trash2, Layers, CheckCircle2, AlertTriangle, FileUp } from 'lucide-react';
import { UserInfo } from '../api.js';

export interface BulkImportResultDTO {
  target: 'ACCOUNTS_VAULT' | 'DISCORD_STOCK';
  totalLines: number;
  importedCount: number;
  duplicateCount: number;
  invalidCount: number;
  botAddedCount: number;
  syncError: string | null;
  invalidSamples: string[];
}

export interface BulkDeleteResultDTO {
  scope: 'ALL' | 'ACCOUNTS_VAULT' | 'DISCORD_STOCK';
  totalRequested: number;
  deletedFromVault: number;
  deletedFromDiscordStock: number;
  botRemovedCount: number;
  notFoundCount: number;
  notFoundSamples: string[];
}

interface BulkToolsViewProps {
  user: UserInfo;
  busy: boolean;
  onBulkImport: (params: {
    lines: string[];
    target: 'ACCOUNTS_VAULT' | 'DISCORD_STOCK';
    category: string;
  }) => Promise<BulkImportResultDTO | null>;
  onBulkDelete: (params: {
    lines: string[];
    scope: 'ALL' | 'ACCOUNTS_VAULT' | 'DISCORD_STOCK';
  }) => Promise<BulkDeleteResultDTO | null>;
}

function splitNonEmptyLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

export function BulkToolsView({
  user,
  busy,
  onBulkImport,
  onBulkDelete,
}: BulkToolsViewProps) {
  const [importText, setImportText] = useState('');
  const [importTarget, setImportTarget] = useState<'ACCOUNTS_VAULT' | 'DISCORD_STOCK'>('ACCOUNTS_VAULT');
  const [importCategory, setImportCategory] = useState('STANDARD');
  const [importResult, setImportResult] = useState<BulkImportResultDTO | null>(null);

  const [deleteText, setDeleteText] = useState('');
  const [deleteScope, setDeleteScope] = useState<'ALL' | 'ACCOUNTS_VAULT' | 'DISCORD_STOCK'>('ALL');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteResult, setDeleteResult] = useState<BulkDeleteResultDTO | null>(null);

  const importFileRef = useRef<HTMLInputElement | null>(null);
  const deleteFileRef = useRef<HTMLInputElement | null>(null);

  const importLines = useMemo(() => splitNonEmptyLines(importText), [importText]);
  const deleteLines = useMemo(() => splitNonEmptyLines(deleteText), [deleteText]);

  const canImport = user.role === 'ADMIN' || user.role === 'OPERATOR';
  const canDelete = user.role === 'ADMIN';

  const handleLoadTxtFile = (
    file: File | undefined,
    setter: React.Dispatch<React.SetStateAction<string>>
  ) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (content) {
        setter((prev) => (prev.trim() ? `${prev.trim()}\n${content.trim()}` : content.trim()));
      }
    };
    reader.readAsText(file);
  };

  const handleRunImport = async () => {
    if (importLines.length === 0 || !canImport) return;
    const res = await onBulkImport({
      lines: importLines,
      target: importTarget,
      category: importCategory,
    });
    if (res) {
      setImportResult(res);
      if (res.importedCount > 0 && res.invalidCount === 0) {
        setImportText('');
      }
    }
  };

  const handleRunDelete = async () => {
    if (deleteLines.length === 0 || !canDelete) return;
    setConfirmingDelete(false);
    const res = await onBulkDelete({
      lines: deleteLines,
      scope: deleteScope,
    });
    if (res) {
      setDeleteResult(res);
      if (res.deletedFromVault > 0 || res.deletedFromDiscordStock > 0) {
        setDeleteText('');
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/35 bg-cyan-500/10 text-cyan-300">
            <Layers className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-base font-black tracking-tight text-zinc-100">Bulk tools</h2>
            <p className="text-xs text-zinc-400">
              Kelola banyak akun sekaligus: tempel daftar akun (1 baris = 1 akun) untuk Import atau Delete.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* CARD 1: IMPORT ACCOUNTS */}
        <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 overflow-hidden flex flex-col">
          <div className="border-b border-zinc-800/80 px-5 py-3.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-black text-zinc-100">Import accounts</h3>
            </div>
            <div>
              <input
                ref={importFileRef}
                type="file"
                accept=".txt,text/plain"
                className="hidden"
                onChange={(e) => {
                  handleLoadTxtFile(e.target.files?.[0], setImportText);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => importFileRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950/80 px-2.5 py-1 font-mono text-[11px] text-zinc-300 hover:bg-zinc-800 cursor-pointer"
              >
                <FileUp className="h-3 w-3 text-cyan-400" />
                Upload .txt
              </button>
            </div>
          </div>

          <div className="p-5 space-y-3.5 flex-1 flex flex-col">
            <p className="text-xs text-zinc-400">
              Tempel akun untuk di-import ke <strong>Accounts Vault</strong> atau langsung ke{' '}
              <strong>Stock Akun Discord</strong> (password &amp; cookie otomatis terenkripsi AES-256-GCM).
            </p>

            <div className="flex flex-wrap items-center gap-1.5">
              {['user:pass:cookie', 'user:pass', 'user:cookie', 'username'].map((fmt) => (
                <span
                  key={fmt}
                  className="rounded-md border border-zinc-700/80 bg-zinc-950/80 px-2 py-0.5 font-mono text-[11px] text-zinc-300"
                >
                  {fmt}
                </span>
              ))}
            </div>

            <textarea
              rows={11}
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value);
                setImportResult(null);
              }}
              placeholder={
                'Grenlyn8040:MyPass123:_|WARNING:-DO-NOT-SHARE-THIS...\nPixrift7336:Password456\nDemoUser99:_|WARNING:-DO-NOT-SHARE-THIS...'
              }
              className="w-full flex-1 rounded-xl border border-zinc-800 bg-zinc-950/85 p-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500/60 focus:outline-none resize-y"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block font-mono text-[11px] text-zinc-400">
                  Import ke
                </label>
                <select
                  value={importTarget}
                  onChange={(e) =>
                    setImportTarget(e.target.value as 'ACCOUNTS_VAULT' | 'DISCORD_STOCK')
                  }
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                >
                  <option value="ACCOUNTS_VAULT">Accounts Vault</option>
                  <option value="DISCORD_STOCK">Stock Akun Discord (+ Auto-Sync Bot)</option>
                </select>
              </div>

              {importTarget === 'ACCOUNTS_VAULT' && (
                <div>
                  <label className="mb-1 block font-mono text-[11px] text-zinc-400">
                    Kategori Vault
                  </label>
                  <select
                    value={importCategory}
                    onChange={(e) => setImportCategory(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                  >
                    <option value="STANDARD">STANDARD</option>
                    <option value="TRADING">TRADING</option>
                    <option value="STORAGE">STORAGE</option>
                    <option value="TESTING">TESTING</option>
                    <option value="VIP">VIP</option>
                  </select>
                </div>
              )}
            </div>

            {importResult && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/30 p-3 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-mono font-bold text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    Import selesai: +{importResult.importedCount} akun masuk{' '}
                    {importResult.target === 'DISCORD_STOCK' ? 'Stock Discord' : 'Accounts Vault'}
                    {importResult.botAddedCount > 0 ? ` (+${importResult.botAddedCount} Bot Discord)` : ''}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-zinc-300">
                  Duplikat dilewati: <strong>{importResult.duplicateCount}</strong> • Tidak valid:{' '}
                  <strong>{importResult.invalidCount}</strong>
                </div>
                {importResult.invalidSamples.length > 0 && (
                  <div className="font-mono text-[10px] text-amber-300 truncate">
                    Contoh tidak valid: {importResult.invalidSamples.join(', ')}
                  </div>
                )}
                {importResult.syncError && (
                  <div className="font-mono text-[10px] text-rose-300">
                    Error Sync Bot: {importResult.syncError}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-zinc-800/80">
              <button
                type="button"
                disabled={busy || (!importText && !importResult)}
                onClick={() => {
                  setImportText('');
                  setImportResult(null);
                }}
                className="font-mono text-xs text-zinc-400 hover:text-zinc-200 disabled:opacity-40 cursor-pointer"
              >
                Clear
              </button>

              <button
                type="button"
                disabled={busy || !canImport || importLines.length === 0}
                onClick={() => void handleRunImport()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 font-mono text-xs font-black text-zinc-950 hover:bg-sky-400 disabled:opacity-40 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import {importLines.length}</span>
              </button>
            </div>
          </div>
        </section>

        {/* CARD 2: DELETE ACCOUNTS */}
        <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 overflow-hidden flex flex-col">
          <div className="border-b border-zinc-800/80 px-5 py-3.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-rose-400" />
              <h3 className="text-sm font-black text-zinc-100">Delete accounts</h3>
            </div>
            <div>
              <input
                ref={deleteFileRef}
                type="file"
                accept=".txt,text/plain"
                className="hidden"
                onChange={(e) => {
                  handleLoadTxtFile(e.target.files?.[0], setDeleteText);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => deleteFileRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950/80 px-2.5 py-1 font-mono text-[11px] text-zinc-300 hover:bg-zinc-800 cursor-pointer"
              >
                <FileUp className="h-3 w-3 text-rose-400" />
                Upload .txt
              </button>
            </div>
          </div>

          <div className="p-5 space-y-3.5 flex-1 flex flex-col">
            <p className="text-xs text-zinc-400">
              Tempel akun yang ingin dihapus dari <strong>Accounts Vault</strong>,{' '}
              <strong>Stock Akun Discord</strong>, atau keduanya sekaligus (otomatis ikut mengurangi stok Bot Discord &amp; masuk <strong>Riwayat Akun</strong>).
            </p>

            <div className="flex flex-wrap items-center gap-1.5">
              {['username', 'user:pass', 'user:cookie', 'user:pass:cookie'].map((fmt) => (
                <span
                  key={fmt}
                  className="rounded-md border border-zinc-700/80 bg-zinc-950/80 px-2 py-0.5 font-mono text-[11px] text-zinc-300"
                >
                  {fmt}
                </span>
              ))}
            </div>

            <textarea
              rows={11}
              value={deleteText}
              onChange={(e) => {
                setDeleteText(e.target.value);
                setConfirmingDelete(false);
                setDeleteResult(null);
              }}
              placeholder={
                'Grenlyn8040\nPixrift7336:_|WARNING:-DO-NOT-SHARE-THIS...\nDemoUser99:Password123:_|WARNING:...'
              }
              className="w-full flex-1 rounded-xl border border-zinc-800 bg-zinc-950/85 p-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-rose-500/60 focus:outline-none resize-y"
            />

            <div>
              <label className="mb-1 block font-mono text-[11px] text-zinc-400">
                Target Penghapusan
              </label>
              <select
                value={deleteScope}
                onChange={(e) => {
                  setDeleteScope(e.target.value as 'ALL' | 'ACCOUNTS_VAULT' | 'DISCORD_STOCK');
                  setConfirmingDelete(false);
                }}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
              >
                <option value="ALL">Semua (Accounts Vault + Stock Akun Discord)</option>
                <option value="ACCOUNTS_VAULT">Accounts Vault saja</option>
                <option value="DISCORD_STOCK">Stock Akun Discord saja</option>
              </select>
            </div>

            {!canDelete && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-[11px] text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>Hanya akun role <strong>ADMIN</strong> yang dapat menjalankan Bulk Delete.</span>
              </div>
            )}

            {deleteResult && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 p-3 text-xs space-y-1">
                <div className="font-mono font-bold text-rose-200">
                  Hapus selesai: Vault -{deleteResult.deletedFromVault} • Stock Discord -
                  {deleteResult.deletedFromDiscordStock}
                  {deleteResult.botRemovedCount > 0 ? ` • Bot Discord -${deleteResult.botRemovedCount}` : ''}
                </div>
                <div className="font-mono text-[11px] text-zinc-300">
                  Tidak ditemukan: <strong>{deleteResult.notFoundCount}</strong> dari{' '}
                  <strong>{deleteResult.totalRequested}</strong> username
                </div>
                {deleteResult.notFoundSamples.length > 0 && (
                  <div className="font-mono text-[10px] text-zinc-400 truncate">
                    Tidak ada di DB: {deleteResult.notFoundSamples.join(', ')}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-zinc-800/80">
              <button
                type="button"
                disabled={busy || (!deleteText && !deleteResult)}
                onClick={() => {
                  setDeleteText('');
                  setConfirmingDelete(false);
                  setDeleteResult(null);
                }}
                className="font-mono text-xs text-zinc-400 hover:text-zinc-200 disabled:opacity-40 cursor-pointer"
              >
                Clear
              </button>

              {!confirmingDelete ? (
                <button
                  type="button"
                  disabled={busy || !canDelete || deleteLines.length === 0}
                  onClick={() => setConfirmingDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 font-mono text-xs font-black text-white hover:bg-rose-500 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete {deleteLines.length}</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/60 bg-rose-950/60 p-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRunDelete()}
                    className="rounded-lg bg-rose-600 px-3 py-1 font-mono text-xs font-black text-white hover:bg-rose-500 cursor-pointer disabled:opacity-50"
                  >
                    Yakin Hapus {deleteLines.length}?
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 font-mono text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
