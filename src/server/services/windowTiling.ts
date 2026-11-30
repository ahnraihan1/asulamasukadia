import { ChildProcessByStdio, execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';

export interface Win32HelperRequest {
  cmd: 'tile_once' | 'close_by_token';
  procName?: string;
  token?: string;
  rootPid?: number | null;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  minimize?: boolean;
  force?: boolean;
}

const PERSISTENT_WIN32_PS_SCRIPT = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class RageWinTile {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
}
"@
try { [RageWinTile]::SetProcessDPIAware() | Out-Null } catch {}

while (($line = [Console]::In.ReadLine()) -ne $null) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  $reqId = ''
  try {
    $req = $line | ConvertFrom-Json
    $reqId = [string]$req.id
    if ($req.cmd -eq 'tile_once') {
      $procName = [string]$req.procName
      $token = [string]$req.token
      $rootPid = 0
      if ($req.rootPid) { [int]::TryParse([string]$req.rootPid, [ref]$rootPid) | Out-Null }
      $x = [int]$req.x
      $y = [int]$req.y
      $w = [int]$req.w
      $h = [int]$req.h

      $handles = New-Object System.Collections.Generic.List[IntPtr]
      if ($rootPid -gt 0) {
        $p = Get-Process -Id $rootPid -EA SilentlyContinue
        if ($p -and $p.MainWindowHandle -ne 0 -and [RageWinTile]::IsWindowVisible($p.MainWindowHandle)) {
          $handles.Add($p.MainWindowHandle)
        }
      }
      if ($handles.Count -eq 0 -and $token) {
        $procs = Get-CimInstance Win32_Process -Filter "Name='$procName'" -EA SilentlyContinue
        $matched = $procs | Where-Object {
          $_.CommandLine -and $_.CommandLine -notmatch '-contentproc' -and $_.CommandLine -notmatch '--type=' -and $_.CommandLine.ToLower().Contains($token.ToLower())
        }
        foreach ($m in $matched) {
          $p = Get-Process -Id ([int]$m.ProcessId) -EA SilentlyContinue
          if ($p -and $p.MainWindowHandle -ne 0 -and [RageWinTile]::IsWindowVisible($p.MainWindowHandle)) {
            $handles.Add($p.MainWindowHandle)
          }
        }
      }
      $moved = $false
      $minMode = [bool]$req.minimize
      if ($handles.Count -gt 0) {
        foreach ($hwnd in ($handles | Select-Object -Unique)) {
          if ($minMode) {
            # SW_SHOWMINNOACTIVE (7): minimize jendela tanpa mencuri fokus pengguna / worker lain
            [RageWinTile]::ShowWindow($hwnd, 7) | Out-Null
          } else {
            [RageWinTile]::ShowWindow($hwnd, 9) | Out-Null
            [RageWinTile]::SetWindowPos($hwnd, [IntPtr]::Zero, $x, $y, $w, $h, 0x0014) | Out-Null
          }
        }
        $moved = $true
      }
      Write-Output (@{ id = $reqId; ok = $true; moved = $moved } | ConvertTo-Json -Compress)
    } elseif ($req.cmd -eq 'close_by_token') {
      $token = [string]$req.token
      $rootPid = 0
      if ($req.rootPid) { [int]::TryParse([string]$req.rootPid, [ref]$rootPid) | Out-Null }
      $force = [bool]$req.force
      $pids = New-Object System.Collections.Generic.List[int]
      if ($token) {
        $procs = Get-CimInstance Win32_Process -Filter "Name='firefox.exe'" -EA SilentlyContinue | Where-Object {
          if ($force) {
            $_.CommandLine -and $_.CommandLine.ToLower().Contains($token.ToLower())
          } else {
            $_.CommandLine -and $_.CommandLine -notmatch '-contentproc' -and $_.CommandLine.ToLower().Contains($token.ToLower())
          }
        }
        foreach ($p in $procs) { $pids.Add([int]$p.ProcessId) }
      }
      if ($pids.Count -eq 0 -and $rootPid -gt 0) { $pids.Add($rootPid) }
      $closedCount = 0
      foreach ($id in ($pids | Select-Object -Unique)) {
        if ($force) {
          Start-Process -FilePath taskkill.exe -ArgumentList @('/T', '/F', '/PID', "$id") -WindowStyle Hidden -EA SilentlyContinue | Out-Null
          $closedCount++
        } else {
          $proc = Get-Process -Id $id -EA SilentlyContinue
          if ($proc -and $proc.MainWindowHandle -ne 0) {
            $proc.CloseMainWindow() | Out-Null
          } else {
            Start-Process -FilePath taskkill.exe -ArgumentList @('/PID', "$id") -WindowStyle Hidden -EA SilentlyContinue | Out-Null
          }
          $closedCount++
        }
      }
      Write-Output (@{ id = $reqId; ok = $true; closedCount = $closedCount } | ConvertTo-Json -Compress)
    } else {
      Write-Output (@{ id = $reqId; ok = $false } | ConvertTo-Json -Compress)
    }
  } catch {
    if ($reqId) {
      Write-Output (@{ id = $reqId; ok = $false } | ConvertTo-Json -Compress)
    }
  }
}
`;

class PersistentWin32Helper {
  private proc: ChildProcessByStdio<Writable, Readable, null> | null = null;
  private lineBuffer = '';
  private seq = 0;
  private idleTimer: NodeJS.Timeout | null = null;
  private pending = new Map<
    string,
    { resolve: (res: Record<string, unknown> | null) => void; timer: NodeJS.Timeout }
  >();
  private queue: Promise<void> = Promise.resolve();

  private bumpIdleShutdown(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
    }
    this.idleTimer = setTimeout(() => {
      if (this.pending.size === 0 && this.proc) {
        try {
          this.proc.stdin.end();
          this.proc.kill();
        } catch {
          // ignore
        }
        this.proc = null;
      }
    }, 20_000);
    this.idleTimer.unref();
  }

  private ensureStarted(): ChildProcessByStdio<Writable, Readable, null> | null {
    if (process.platform !== 'win32') return null;
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) {
      return this.proc;
    }

    const encodedCommand = Buffer.from(PERSISTENT_WIN32_PS_SCRIPT, 'utf16le').toString('base64');
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encodedCommand],
      {
        stdio: ['pipe', 'pipe', 'ignore'],
        windowsHide: true,
      }
    );
    child.unref();
    const unrefStream = child.stdin as unknown as { unref?: () => void };
    if (typeof unrefStream.unref === 'function') unrefStream.unref();
    const unrefOut = child.stdout as unknown as { unref?: () => void };
    if (typeof unrefOut.unref === 'function') unrefOut.unref();

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      this.lineBuffer += chunk;
      let idx = this.lineBuffer.indexOf('\n');
      while (idx !== -1) {
        const line = this.lineBuffer.slice(0, idx).trim();
        this.lineBuffer = this.lineBuffer.slice(idx + 1);
        idx = this.lineBuffer.indexOf('\n');
        if (!line) continue;
        try {
          const parsed = JSON.parse(line) as { id?: string } & Record<string, unknown>;
          if (parsed.id && this.pending.has(parsed.id)) {
            const entry = this.pending.get(parsed.id)!;
            this.pending.delete(parsed.id);
            clearTimeout(entry.timer);
            entry.resolve(parsed);
          }
        } catch {
          // ignore malformed non-JSON noise
        }
      }
    });

    const resetProc = () => {
      if (this.proc === child) {
        this.proc = null;
        this.lineBuffer = '';
      }
      if (this.idleTimer) {
        clearTimeout(this.idleTimer);
        this.idleTimer = null;
      }
      for (const [id, entry] of this.pending.entries()) {
        clearTimeout(entry.timer);
        entry.resolve(null);
        this.pending.delete(id);
      }
    };

    child.once('exit', resetProc);
    child.once('error', resetProc);
    this.proc = child;
    return child;
  }

  public send(req: Win32HelperRequest, timeoutMs = 4000): Promise<Record<string, unknown> | null> {
    if (process.platform !== 'win32') return Promise.resolve(null);

    const run = async (): Promise<Record<string, unknown> | null> => {
      const child = this.ensureStarted();
      if (!child || !child.stdin.writable) return null;
      this.bumpIdleShutdown();

      const id = String(++this.seq);
      return new Promise<Record<string, unknown> | null>((resolve) => {
        const timer = setTimeout(() => {
          if (this.pending.has(id)) {
            this.pending.delete(id);
            resolve(null);
          }
        }, timeoutMs);
        timer.unref();

        this.pending.set(id, { resolve, timer });
        try {
          child.stdin.write(`${JSON.stringify({ ...req, id })}\n`);
        } catch {
          clearTimeout(timer);
          this.pending.delete(id);
          resolve(null);
        }
      });
    };

    const next = this.queue.then(run, run);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }
}

export const win32HelperDaemon = new PersistentWin32Helper();

export type WindowSplitMode = 'AUTO' | 'COLUMNS' | 'GRID';

export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const DEFAULT_WORKING_AREA: WindowRect = {
  x: 0,
  y: 0,
  width: 1920,
  height: 1040,
};

let cachedWorkingArea: { area: WindowRect; expiresAt: number } | null = null;

/**
 * Menghitung jumlah kolom dan baris split layar berdasarkan total worker & mode layout.
 * Mengembalikan null bila totalWorkers <= 1 (tidak perlu split).
 */
export function computeGridDimensions(
  totalWorkers: number,
  layoutMode: WindowSplitMode = 'AUTO'
): { cols: number; rows: number } | null {
  const n = Math.max(1, Math.floor(totalWorkers));
  if (n <= 1) return null;

  if (layoutMode === 'COLUMNS') {
    return { cols: n, rows: 1 };
  }

  if (layoutMode === 'GRID') {
    const cols = Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols);
    return { cols, rows };
  }

  // AUTO: 2 -> 2x1, 3 -> 3x1 (tinggi penuh agar form Roblox & CAPTCHA nyaman),
  // 4 -> 2x2, 5..6 -> 3x2, 7..8 -> 4x2, 9..10 -> 5x2, >10 -> otomatis tambah baris proporsional
  if (n <= 3) {
    return { cols: n, rows: 1 };
  }
  const rows = n <= 10 ? 2 : n <= 18 ? 3 : Math.ceil(Math.sqrt(n));
  const cols = Math.ceil(n / rows);
  return { cols, rows };
}

/**
 * Menghitung koordinat (x, y, width, height) untuk workerId (1-based) agar seluruh
 * jendela terbagi rapi mengisi area kerja monitor tanpa bertumpuk.
 */
export function computeWorkerWindowRect(params: {
  workerId: number;
  totalWorkers: number;
  workingArea: WindowRect;
  layoutMode?: WindowSplitMode;
}): WindowRect | null {
  const dims = computeGridDimensions(params.totalWorkers, params.layoutMode ?? 'AUTO');
  if (!dims) return null;

  const idx = Math.max(0, Math.min(params.totalWorkers - 1, Math.floor(params.workerId) - 1));
  const row = Math.floor(idx / dims.cols);
  const col = idx % dims.cols;

  const areaX = Math.round(params.workingArea.x);
  const areaY = Math.round(params.workingArea.y);
  const areaW = Math.max(320, Math.round(params.workingArea.width));
  const areaH = Math.max(240, Math.round(params.workingArea.height));

  const x0 = areaX + Math.floor((col * areaW) / dims.cols);
  const x1 = areaX + Math.floor(((col + 1) * areaW) / dims.cols);
  const y0 = areaY + Math.floor((row * areaH) / dims.rows);
  const y1 = areaY + Math.floor(((row + 1) * areaH) / dims.rows);

  return {
    x: x0,
    y: y0,
    width: Math.max(320, x1 - x0),
    height: Math.max(240, y1 - y0),
  };
}

/**
 * Mengambil resolusi WorkingArea monitor utama Windows (dikurangi Taskbar),
 * sudah sadar DPI melalui `SetProcessDPIAware()`.
 */
export async function getWindowsWorkingArea(forceRefresh = false): Promise<WindowRect> {
  if (process.platform !== 'win32') {
    return { ...DEFAULT_WORKING_AREA };
  }
  if (!forceRefresh && cachedWorkingArea && cachedWorkingArea.expiresAt > Date.now()) {
    return { ...cachedWorkingArea.area };
  }

  const psScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class RageDpi {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@
try { [RageDpi]::SetProcessDPIAware() | Out-Null } catch {}
$wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
Write-Output "$($wa.X),$($wa.Y),$($wa.Width),$($wa.Height)"
`;

  const resolved = await new Promise<WindowRect>((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      { windowsHide: true, timeout: 4000 },
      (err, stdout) => {
        if (!err && stdout) {
          const parts = stdout
            .trim()
            .split(',')
            .map((v) => Number.parseInt(v, 10));
          if (parts.length === 4 && parts.every((n) => Number.isFinite(n)) && parts[2] >= 640 && parts[3] >= 400) {
            resolve({ x: parts[0], y: parts[1], width: parts[2], height: parts[3] });
            return;
          }
        }
        resolve({ ...DEFAULT_WORKING_AREA });
      }
    );
  });

  cachedWorkingArea = { area: resolved, expiresAt: Date.now() + 30_000 };
  return { ...resolved };
}

/**
 * Memperbarui ukuran & posisi awal window di `xulstore.json` profil salinan worker Firefox
 * supaya Firefox tidak langsung membuka jendela `maximized` menutupi worker lain.
 */
export function patchFirefoxXulstoreRect(profileDir: string, rect: WindowRect): void {
  const xulPath = path.join(profileDir, 'xulstore.json');
  let store: Record<string, any> = {};

  if (fs.existsSync(xulPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(xulPath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        store = parsed as Record<string, any>;
      }
    } catch {
      store = {};
    }
  }

  const browserUrl = 'chrome://browser/content/browser.xhtml';
  if (!store[browserUrl] || typeof store[browserUrl] !== 'object') {
    store[browserUrl] = {};
  }
  const existingMain =
    store[browserUrl]['main-window'] && typeof store[browserUrl]['main-window'] === 'object'
      ? store[browserUrl]['main-window']
      : {};

  store[browserUrl]['main-window'] = {
    ...existingMain,
    sizemode: 'normal',
    screenX: String(Math.round(rect.x)),
    screenY: String(Math.round(rect.y)),
    width: String(Math.round(rect.width)),
    height: String(Math.round(rect.height)),
  };

  try {
    fs.writeFileSync(xulPath, JSON.stringify(store), 'utf8');
  } catch {
    // ignore non-critical xulstore write failure
  }
}

/**
 * Menempatkan dan mengatur ulang ukuran jendela browser milik worker via Win32 API (`SetWindowPos`)
 * tanpa mengganggu fokus jendela worker lain (`SWP_NOACTIVATE`) dan me-restore jika maximized.
 * Menggunakan 1 proses PowerShell persisten agar tidak mengkompilasi C# / memanggil WMI berulang saat puluhan worker berjalan.
 */
export async function applyWin32WindowRect(params: {
  processName: 'firefox.exe' | 'chrome.exe' | 'msedge.exe' | 'chromium.exe';
  matchToken?: string;
  spawnedPid?: number | null;
  rect: WindowRect;
}): Promise<boolean> {
  if (process.platform !== 'win32') return false;

  const targetX = Math.round(params.rect.x);
  const targetY = Math.round(params.rect.y);
  const targetW = Math.round(params.rect.width);
  const targetH = Math.round(params.rect.height);

  // Tunggu sebentar agar OS sempat membuat HWND jendela browser pada koordinat xulstore.json
  await new Promise((r) => setTimeout(r, 450));

  const deadline = Date.now() + 7000;
  while (Date.now() < deadline) {
    const res = await win32HelperDaemon.send(
      {
        cmd: 'tile_once',
        procName: params.processName,
        token: params.matchToken || '',
        rootPid: params.spawnedPid ?? null,
        x: targetX,
        y: targetY,
        w: targetW,
        h: targetH,
      },
      3000
    );

    if (res && res.moved === true) {
      await new Promise((r) => setTimeout(r, 300));
      await win32HelperDaemon.send(
        {
          cmd: 'tile_once',
          procName: params.processName,
          token: params.matchToken || '',
          rootPid: params.spawnedPid ?? null,
          x: targetX,
          y: targetY,
          w: targetW,
          h: targetH,
        },
        2000
      );
      return true;
    }

    await new Promise((r) => setTimeout(r, 350));
  }

  return false;
}

/**
 * Meminimalkan jendela browser worker di Windows tanpa mengambil fokus (`SW_SHOWMINNOACTIVE`),
 * menghemat beban rendering DWM (`dwm.exe`) saat membuka puluhan jendela sekaligus di RDP VPS.
 */
export async function minimizeWin32Window(params: {
  processName: 'firefox.exe' | 'chrome.exe' | 'msedge.exe' | 'chromium.exe';
  matchToken?: string;
  spawnedPid?: number | null;
  delayMs?: number;
}): Promise<boolean> {
  if (process.platform !== 'win32') return false;

  const initialDelay = Math.max(400, params.delayMs ?? 2000);
  await new Promise((r) => setTimeout(r, initialDelay));

  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    const res = await win32HelperDaemon.send(
      {
        cmd: 'tile_once',
        procName: params.processName,
        token: params.matchToken || '',
        rootPid: params.spawnedPid ?? null,
        minimize: true,
      },
      3000
    );
    if (res && res.moved === true) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}
