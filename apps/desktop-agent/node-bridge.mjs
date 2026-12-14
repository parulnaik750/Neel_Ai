/**
 * NOVA Windows Laptop Control Bridge (Zero-Dependency Node.js Edition)
 * Runs strictly on 127.0.0.1:8765 and authenticates requests with NOVA_AGENT_SHARED_SECRET.
 * Never expose this server directly to the public internet.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const AUDIT_LOG = path.join(DATA_DIR, 'desktop_audit.jsonl');
const START_TIME = Date.now();

function loadSharedSecret() {
  if (process.env.NOVA_AGENT_SHARED_SECRET?.trim()) {
    return process.env.NOVA_AGENT_SHARED_SECRET.trim();
  }
  const webEnvPath = path.resolve(__dirname, '..', 'web', '.env.local');
  try {
    const raw = fs.readFileSync(webEnvPath, 'utf8');
    const match = raw.match(/^NOVA_AGENT_SHARED_SECRET=(.+)$/m);
    if (match?.[1]?.trim()) return match[1].trim();
  } catch {
    // ignore missing .env.local
  }
  return 'nova-desktop-local-bridge-token-2026';
}

const SHARED_SECRET = loadSharedSecret();

const APP_MAP = {
  notepad: { bin: 'notepad.exe', args: [] },
  calc: { bin: 'calc.exe', args: [] },
  calculator: { bin: 'calc.exe', args: [] },
  explorer: { bin: 'explorer.exe', args: [] },
  files: { bin: 'explorer.exe', args: [] },
  paint: { bin: 'mspaint.exe', args: [] },
  mspaint: { bin: 'mspaint.exe', args: [] },
  cmd: { bin: 'cmd.exe', args: [] },
  powershell: { bin: 'powershell.exe', args: [] },
  terminal: { bin: 'wt.exe', args: [] },
  taskmgr: { bin: 'taskmgr.exe', args: [] },
  'task manager': { bin: 'taskmgr.exe', args: [] },
  control: { bin: 'control.exe', args: [] },
  settings: { uri: 'ms-settings:' },
  vscode: { bin: 'code', args: [] },
  'vs code': { bin: 'code', args: [] },
  code: { bin: 'code', args: [] },
  chrome: { shellStart: 'chrome' },
  edge: { shellStart: 'msedge' },
  brave: { shellStart: 'brave' },
  firefox: { shellStart: 'firefox' },
  word: { shellStart: 'winword' },
  excel: { shellStart: 'excel' },
  powerpoint: { shellStart: 'powerpnt' },
  spotify: { uri: 'spotify:' },
  whatsapp: { uri: 'whatsapp:' },
  discord: { shellStart: 'discord' },
  vlc: { shellStart: 'vlc' },
  zoom: { shellStart: 'zoom' },
  teams: { uri: 'msteams:' },
  obs: { shellStart: 'obs64' },
};

const CLOSE_PROCESS_MAP = {
  notepad: 'notepad.exe',
  calc: 'CalculatorApp.exe',
  calculator: 'CalculatorApp.exe',
  chrome: 'chrome.exe',
  edge: 'msedge.exe',
  brave: 'brave.exe',
  firefox: 'firefox.exe',
  vscode: 'Code.exe',
  code: 'Code.exe',
  spotify: 'Spotify.exe',
  vlc: 'vlc.exe',
  discord: 'Discord.exe',
  paint: 'mspaint.exe',
};

function writeAudit(action, status, detail = '') {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    action,
    status,
    detail: String(detail).slice(0, 300),
  });
  fs.appendFileSync(AUDIT_LOG, `${line}\n`, 'utf8');
}

async function runPowerShell(script, timeoutMs = 12000) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { timeout: timeoutMs, windowsHide: true }
  );
  return stdout.trim();
}

let cachedWmi = { cpuPercent: 0, battery: null, disk: null, updatedAt: 0 };

async function refreshWmiStats() {
  try {
    const raw = await runPowerShell(`
      $cpu = (Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average
      $bat = Get-CimInstance Win32_Battery | Select-Object -First 1 EstimatedChargeRemaining, BatteryStatus
      $dsk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'" | Select-Object FreeSpace, Size
      [PSCustomObject]@{
        cpu = [math]::Round($cpu, 1)
        batteryPercent = if ($bat) { $bat.EstimatedChargeRemaining } else { $null }
        batteryCharging = if ($bat) { $bat.BatteryStatus -eq 2 } else { $null }
        diskFreeGb = if ($dsk) { [math]::Round($dsk.FreeSpace / 1GB, 1) } else { $null }
        diskTotalGb = if ($dsk) { [math]::Round($dsk.Size / 1GB, 1) } else { $null }
      } | ConvertTo-Json -Compress
    `);
    const parsed = JSON.parse(raw);
    cachedWmi = {
      cpuPercent: Number(parsed.cpu ?? 0),
      battery:
        parsed.batteryPercent !== null && parsed.batteryPercent !== undefined
          ? { percent: parsed.batteryPercent, charging: Boolean(parsed.batteryCharging) }
          : null,
      disk:
        parsed.diskFreeGb !== null && parsed.diskTotalGb !== null
          ? { freeGb: parsed.diskFreeGb, totalGb: parsed.diskTotalGb }
          : null,
      updatedAt: Date.now(),
    };
  } catch {
    // Ignore transient WMI error
  }
}

async function getSystemStats(fast = false) {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const ramPercent = Number((((totalMem - freeMem) / totalMem) * 100).toFixed(1));

  if (!fast || Date.now() - cachedWmi.updatedAt > 15000) {
    if (fast) {
      void refreshWmiStats();
    } else {
      await refreshWmiStats();
    }
  }

  return {
    hostname: os.hostname(),
    os: `${os.type()} ${os.release()}`,
    cpu_percent: cachedWmi.cpuPercent,
    ram_percent: ramPercent,
    ram_used_gb: Number(((totalMem - freeMem) / 1024 ** 3).toFixed(1)),
    ram_total_gb: Number((totalMem / 1024 ** 3).toFixed(1)),
    battery: cachedWmi.battery,
    disk: cachedWmi.disk,
    uptime_seconds: Math.floor((Date.now() - START_TIME) / 1000),
  };
}

async function sendVirtualKey(vkCode, repeats = 1) {
  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class NovaKeys {
  [DllImport("user32.dll")]
  public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static void Tap(byte vk) {
    keybd_event(vk, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 2, UIntPtr.Zero);
  }
}
"@
for ($i = 0; $i -lt ${Math.min(15, Math.max(1, repeats))}; $i++) {
  [NovaKeys]::Tap(${vkCode})
  Start-Sleep -Milliseconds 40
}
`;
  await runPowerShell(script);
}

let knownFolders = {
  desktop: path.join(os.homedir(), 'Desktop'),
  documents: path.join(os.homedir(), 'Documents'),
  downloads: path.join(os.homedir(), 'Downloads'),
  loaded: false,
};

async function initKnownFolders() {
  if (knownFolders.loaded) return;
  try {
    const raw = await runPowerShell(`
      $d = [Environment]::GetFolderPath('Desktop')
      $m = [Environment]::GetFolderPath('MyDocuments')
      $dl = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path
      [PSCustomObject]@{ desktop=$d; documents=$m; downloads=$dl } | ConvertTo-Json -Compress
    `);
    const parsed = JSON.parse(raw);
    knownFolders = {
      desktop: parsed.desktop || knownFolders.desktop,
      documents: parsed.documents || knownFolders.documents,
      downloads: parsed.downloads || knownFolders.downloads,
      loaded: true,
    };
  } catch {
    knownFolders.loaded = true;
  }
}

void initKnownFolders();

function resolveUserPath(rawPath) {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed) return os.homedir();
  if (/^desktop$/i.test(trimmed)) return knownFolders.desktop;
  if (/^downloads$/i.test(trimmed)) return knownFolders.downloads;
  if (/^documents$/i.test(trimmed)) return knownFolders.documents;
  if (/^desktop[\\/]/i.test(trimmed)) return path.join(knownFolders.desktop, trimmed.slice(8));
  if (/^downloads[\\/]/i.test(trimmed)) return path.join(knownFolders.downloads, trimmed.slice(10));
  if (/^documents[\\/]/i.test(trimmed)) return path.join(knownFolders.documents, trimmed.slice(10));
  if (trimmed.startsWith('~')) return path.join(os.homedir(), trimmed.slice(1));
  return path.resolve(trimmed);
}

async function handleExecute(action, params) {
  if (action === 'system_stats') {
    const stats = await getSystemStats();
    writeAudit(action, 'success', `CPU=${stats.cpu_percent}% RAM=${stats.ram_percent}%`);
    return stats;
  }

  if (action === 'open_app') {
    const rawName = String(params.name || '').trim().toLowerCase();
    if (!rawName) throw new Error('Missing app name');
    const entry = APP_MAP[rawName];
    if (entry?.bin) {
      spawn(entry.bin, entry.args || [], { detached: true, stdio: 'ignore', shell: false }).unref();
      writeAudit(action, 'success', rawName);
      return { launched: rawName };
    }
    if (entry?.uri) {
      spawn('cmd.exe', ['/c', 'start', '', entry.uri], { detached: true, stdio: 'ignore' }).unref();
      writeAudit(action, 'success', rawName);
      return { launched: rawName };
    }
    if (entry?.shellStart) {
      spawn('cmd.exe', ['/c', 'start', '', entry.shellStart], { detached: true, stdio: 'ignore' }).unref();
      writeAudit(action, 'success', rawName);
      return { launched: rawName };
    }

    // Try Start Menu .lnk lookup safely
    const safeQuery = rawName.replace(/[^a-z0-9 _.-]/gi, '');
    const found = await runPowerShell(`
      $roots = @(
        "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs",
        "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs"
      )
      $lnk = Get-ChildItem -Path $roots -Recurse -Filter "*.lnk" -ErrorAction SilentlyContinue |
        Where-Object { $_.BaseName -like "*${safeQuery}*" } |
        Select-Object -First 1 -ExpandProperty FullName
      if ($lnk) { Start-Process -FilePath $lnk; $lnk }
    `);
    if (!found) {
      throw new Error(`Could not find Windows app matching "${rawName}".`);
    }
    writeAudit(action, 'success', found);
    return { launched: rawName, shortcut: found };
  }

  if (action === 'close_app') {
    const rawName = String(params.name || '').trim().toLowerCase();
    const procName = CLOSE_PROCESS_MAP[rawName] || `${rawName.replace(/[^a-z0-9._-]/gi, '')}.exe`;
    await runPowerShell(
      `Get-Process -Name "${procName.replace(/\.exe$/i, '')}" -ErrorAction SilentlyContinue | Stop-Process -Force`
    );
    writeAudit(action, 'success', procName);
    return { closed: procName };
  }

  if (action === 'list_windows') {
    const out = await runPowerShell(`
      Get-Process | Where-Object { $_.MainWindowTitle -ne "" } |
        Select-Object -First 25 Id, ProcessName, MainWindowTitle |
        ConvertTo-Json -Compress
    `);
    const windows = out ? JSON.parse(out) : [];
    const list = Array.isArray(windows) ? windows : [windows];
    writeAudit(action, 'success', `${list.length} windows`);
    return { windows: list };
  }

  if (action === 'focus_window' || action === 'minimize_window' || action === 'maximize_window') {
    const query = String(params.title || params.name || '').replace(/["`$]/g, '').trim();
    const minimizeAll =
      action === 'minimize_window' &&
      (params.all === true || /^(all|sab|sabhi|desktop)$/i.test(query));

    if (minimizeAll) {
      await runPowerShell('(New-Object -ComObject Shell.Application).MinimizeAll()');
      writeAudit(action, 'success', 'minimized all windows');
      return { window: 'ALL', action };
    }

    const sw = action === 'minimize_window' ? 6 : action === 'maximize_window' ? 3 : 9;
    const matched = await runPowerShell(`
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class NovaWin {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
}
"@
$query = "${query}"
if ([string]::IsNullOrWhiteSpace($query)) {
  $hwnd = [NovaWin]::GetForegroundWindow()
  if ($hwnd -ne [IntPtr]::Zero) {
    [NovaWin]::ShowWindow($hwnd, ${sw}) | Out-Null
    $sb = New-Object System.Text.StringBuilder 256
    [NovaWin]::GetWindowText($hwnd, $sb, 256) | Out-Null
    $t = $sb.ToString()
    if ([string]::IsNullOrWhiteSpace($t)) { "Active Window" } else { $t }
  }
} else {
  $proc = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.MainWindowTitle -like "*$query*" -or $_.ProcessName -like "*$query*") } | Select-Object -First 1
  if ($proc) {
    [NovaWin]::ShowWindow($proc.MainWindowHandle, ${sw}) | Out-Null
    if (${sw} -ne 6) { [NovaWin]::SetForegroundWindow($proc.MainWindowHandle) | Out-Null }
    if ([string]::IsNullOrWhiteSpace($proc.MainWindowTitle)) { $proc.ProcessName } else { $proc.MainWindowTitle }
  }
}
    `);
    if (!matched) {
      throw new Error(query ? `No open window found matching "${query}".` : 'No active window found.');
    }
    writeAudit(action, 'success', matched);
    return { window: matched, action };
  }

  if (action === 'type_text') {
    const text = String(params.text ?? '');
    if (!text) throw new Error('Text to type is required');
    const targetApp = String(params.target_app || params.app || '').replace(/["`$]/g, '').trim();
    const pressEnter = Boolean(params.press_enter);
    const b64 = Buffer.from(text, 'utf8').toString('base64');

    await runPowerShell(`
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class NovaFocus {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
$target = "${targetApp}"
if (-not [string]::IsNullOrWhiteSpace($target)) {
  $proc = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.MainWindowTitle -like "*$target*" -or $_.ProcessName -like "*$target*") } | Select-Object -First 1
  if ($proc) {
    [NovaFocus]::ShowWindow($proc.MainWindowHandle, 9) | Out-Null
    [NovaFocus]::SetForegroundWindow($proc.MainWindowHandle) | Out-Null
    Start-Sleep -Milliseconds 250
  }
}
$txt = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String("${b64}"))
Set-Clipboard -Value $txt
Start-Sleep -Milliseconds 80
[System.Windows.Forms.SendKeys]::SendWait("^v")
${pressEnter ? 'Start-Sleep -Milliseconds 60; [System.Windows.Forms.SendKeys]::SendWait("{ENTER}")' : ''}
    `);
    writeAudit(action, 'success', `${targetApp || 'active'} (${text.length} chars)`);
    return { typed: true, length: text.length, target: targetApp || 'active_window' };
  }

  if (action === 'press_shortcut') {
    const rawCombo = String(params.keys || params.shortcut || '').trim().toLowerCase();
    if (!rawCombo) throw new Error('Shortcut keys required');
    const sendKeysMap = {
      'ctrl+s': '^s',
      'ctrl+c': '^c',
      'ctrl+v': '^v',
      'ctrl+a': '^a',
      'ctrl+z': '^z',
      'ctrl+w': '^w',
      'ctrl+t': '^t',
      'ctrl+n': '^n',
      'alt+tab': '%{TAB}',
      'alt+f4': '%{F4}',
      enter: '{ENTER}',
      escape: '{ESC}',
      esc: '{ESC}',
      tab: '{TAB}',
      space: ' ',
    };
    if (rawCombo === 'win+d' || rawCombo === 'desktop') {
      await runPowerShell('(New-Object -ComObject Shell.Application).MinimizeAll()');
      writeAudit(action, 'success', 'win+d');
      return { shortcut: 'win+d' };
    }
    const keys = sendKeysMap[rawCombo];
    if (!keys) {
      throw new Error(`Unsupported shortcut "${rawCombo}". Supported: ${Object.keys(sendKeysMap).join(', ')}, win+d`);
    }
    await runPowerShell(`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait("${keys}")`);
    writeAudit(action, 'success', rawCombo);
    return { shortcut: rawCombo };
  }

  if (action === 'volume_up') {
    const steps = Number(params.steps ?? 5);
    await sendVirtualKey(0xaf, steps);
    writeAudit(action, 'success', `steps=${steps}`);
    return { volume: 'up', steps };
  }
  if (action === 'volume_down') {
    const steps = Number(params.steps ?? 5);
    await sendVirtualKey(0xae, steps);
    writeAudit(action, 'success', `steps=${steps}`);
    return { volume: 'down', steps };
  }
  if (action === 'volume_mute') {
    await sendVirtualKey(0xad, 1);
    writeAudit(action, 'success', 'toggled mute');
    return { volume: 'mute_toggled' };
  }
  if (action === 'media_play_pause') {
    await sendVirtualKey(0xb3, 1);
    writeAudit(action, 'success', 'play/pause');
    return { media: 'play_pause' };
  }
  if (action === 'media_next') {
    await sendVirtualKey(0xb0, 1);
    writeAudit(action, 'success', 'next');
    return { media: 'next' };
  }
  if (action === 'media_prev') {
    await sendVirtualKey(0xb1, 1);
    writeAudit(action, 'success', 'prev');
    return { media: 'previous' };
  }

  if (action === 'lock_screen') {
    spawn('rundll32.exe', ['user32.dll,LockWorkStation'], { detached: true, stdio: 'ignore' }).unref();
    writeAudit(action, 'success', 'locked workstation');
    return { locked: true };
  }

  if (action === 'list_files') {
    const target = resolveUserPath(params.path);
    const entries = fs
      .readdirSync(target, { withFileTypes: true })
      .slice(0, 80)
      .map((d) => ({
        name: d.name,
        is_dir: d.isDirectory(),
        size: d.isFile() ? fs.statSync(path.join(target, d.name)).size : null,
      }))
      .sort((a, b) => Number(b.is_dir) - Number(a.is_dir) || a.name.localeCompare(b.name));
    writeAudit(action, 'success', target);
    return { path: target, entries };
  }

  if (action === 'search_files') {
    const root = resolveUserPath(params.path || 'Desktop');
    const q = String(params.query || '').trim().toLowerCase();
    if (!q) throw new Error('Search query required');
    const matches = [];
    const walk = (dir, depth) => {
      if (depth > 3 || matches.length >= 30) return;
      let items = [];
      try {
        items = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const item of items) {
        if (matches.length >= 30) break;
        const full = path.join(dir, item.name);
        if (item.name.toLowerCase().includes(q)) {
          matches.push({ name: item.name, path: full, is_dir: item.isDirectory() });
        }
        if (item.isDirectory() && !item.name.startsWith('.') && item.name !== 'node_modules') {
          walk(full, depth + 1);
        }
      }
    };
    walk(root, 0);
    writeAudit(action, 'success', `${q} in ${root} (${matches.length})`);
    return { root, query: q, matches };
  }

  if (action === 'create_folder') {
    const target = resolveUserPath(params.path);
    fs.mkdirSync(target, { recursive: true });
    writeAudit(action, 'success', target);
    return { created_folder: target };
  }

  if (action === 'open_file') {
    const target = resolveUserPath(params.path);
    if (!fs.existsSync(target)) throw new Error(`Path not found: ${target}`);
    spawn('cmd.exe', ['/c', 'start', '', target], { detached: true, stdio: 'ignore' }).unref();
    writeAudit(action, 'success', target);
    return { opened: target };
  }

  if (action === 'read_file') {
    const target = resolveUserPath(params.path);
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      throw new Error(`File not found: ${target}`);
    }
    const content = fs.readFileSync(target, 'utf8').slice(0, 20000);
    writeAudit(action, 'success', target);
    return { path: target, content };
  }

  if (action === 'create_document') {
    const target = resolveUserPath(params.path || path.join(DATA_DIR, 'nova_note.txt'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, String(params.content ?? ''), 'utf8');
    writeAudit(action, 'success', target);
    return { written: target };
  }

  if (action === 'rename_file') {
    const src = resolveUserPath(params.path);
    const newName = String(params.new_name || '').trim();
    if (!fs.existsSync(src) || !newName || newName.includes('/') || newName.includes('\\')) {
      throw new Error('Invalid source path or new_name');
    }
    const dst = path.join(path.dirname(src), newName);
    fs.renameSync(src, dst);
    writeAudit(action, 'success', `${src} -> ${dst}`);
    return { renamed_to: dst };
  }

  if (action === 'move_file') {
    const src = resolveUserPath(params.src);
    const dst = resolveUserPath(params.dst);
    if (!fs.existsSync(src)) throw new Error(`Source not found: ${src}`);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.renameSync(src, dst);
    writeAudit(action, 'success', `${src} -> ${dst}`);
    return { moved_to: dst };
  }

  if (action === 'delete_file') {
    const target = resolveUserPath(params.path);
    if (!fs.existsSync(target)) throw new Error(`Path not found: ${target}`);
    fs.rmSync(target, { recursive: false });
    writeAudit(action, 'success', target);
    return { deleted: target };
  }

  if (action === 'open_folder') {
    const target = resolveUserPath(params.path || 'Desktop');
    if (!fs.existsSync(target)) throw new Error(`Folder not found: ${target}`);
    spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' }).unref();
    const entries = fs
      .readdirSync(target, { withFileTypes: true })
      .slice(0, 40)
      .map((d) => ({ name: d.name, is_dir: d.isDirectory() }));
    writeAudit(action, 'success', target);
    return { opened_folder: target, path: target, entries };
  }

  if (action === 'open_vscode') {
    const target = resolveUserPath(params.path || process.cwd());
    const localCodeExe = path.join(
      process.env.LOCALAPPDATA || '',
      'Programs',
      'Microsoft VS Code',
      'Code.exe'
    );
    if (fs.existsSync(localCodeExe)) {
      spawn(localCodeExe, [target], { detached: true, stdio: 'ignore', shell: false }).unref();
    } else {
      spawn('code', [target], { detached: true, stdio: 'ignore', shell: true }).unref();
    }
    writeAudit(action, 'success', target);
    return { opened_in_vscode: target };
  }

  if (action === 'take_screenshot') {
    const outPath = path.join(DATA_DIR, `screenshot_${Date.now()}.png`);
    await runPowerShell(`
      Add-Type -AssemblyName System.Windows.Forms
      Add-Type -AssemblyName System.Drawing
      $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
      $bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
      $gfx = [System.Drawing.Graphics]::FromImage($bmp)
      $gfx.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
      $bmp.Save("${outPath.replace(/\\/g, '\\\\')}", [System.Drawing.Imaging.ImageFormat]::Png)
      $gfx.Dispose()
      $bmp.Dispose()
    `);
    writeAudit(action, 'success', outPath);
    return { saved_to: outPath };
  }

  if (action === 'open_url' || action === 'search_web') {
    let targetUrl = '';
    if (action === 'search_web') {
      const q = String(params.query || '').trim();
      if (!q) throw new Error('Missing search query');
      const engine = String(params.engine || 'google').toLowerCase();
      targetUrl =
        engine === 'youtube'
          ? `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`
          : `https://www.google.com/search?q=${encodeURIComponent(q)}`;
    } else {
      targetUrl = String(params.url || '').trim();
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        throw new Error('Only http/https URLs permitted');
      }
    }
    spawn('cmd.exe', ['/c', 'start', '', targetUrl], { detached: true, stdio: 'ignore' }).unref();
    writeAudit(action, 'success', targetUrl);
    return { opened_url: targetUrl };
  }

  throw new Error(`Unsupported action: ${action}`);
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': 'http://localhost:3000',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-nova-token',
  });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': 'http://localhost:3000',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, x-nova-token',
    });
    res.end();
    return;
  }

  const token = req.headers['x-nova-token'];
  if (SHARED_SECRET && token !== SHARED_SECRET) {
    writeAudit('auth', 'denied', 'Invalid x-nova-token');
    sendJson(res, 401, { detail: 'Invalid desktop agent token' });
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    const stats = await getSystemStats(true);
    sendJson(res, 200, {
      ok: true,
      engine: 'nova-node-windows-bridge',
      ...stats,
      capabilities: [
        'open_app',
        'close_app',
        'list_windows',
        'focus_window',
        'minimize_window',
        'maximize_window',
        'type_text',
        'press_shortcut',
        'volume_up',
        'volume_down',
        'volume_mute',
        'media_play_pause',
        'media_next',
        'media_prev',
        'system_stats',
        'list_files',
        'search_files',
        'create_folder',
        'open_folder',
        'open_file',
        'read_file',
        'create_document',
        'rename_file',
        'move_file',
        'delete_file',
        'open_vscode',
        'take_screenshot',
        'open_url',
        'search_web',
        'lock_screen',
      ],
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/execute') {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) req.destroy();
    });
    req.on('end', async () => {
      try {
        const body = JSON.parse(raw || '{}');
        const action = String(body.action || '').trim();
        const params = body.params && typeof body.params === 'object' ? body.params : {};
        const result = await handleExecute(action, params);
        sendJson(res, 200, { ok: true, result });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Execution failed';
        writeAudit('execute', 'error', msg);
        sendJson(res, 400, { ok: false, detail: msg });
      }
    });
    return;
  }

  sendJson(res, 404, { detail: 'Not found' });
});

server.listen(8765, '127.0.0.1', () => {
  console.log('NOVA Windows Laptop Bridge active on http://127.0.0.1:8765');
});
