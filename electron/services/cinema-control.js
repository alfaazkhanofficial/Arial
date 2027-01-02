'use strict';

// ═══════════════════════════════════════════════════════════════
//  Cinema Control — Real Windows Core Audio, WMI Brightness, DWM Windows + IPC
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const CINEMA_HELPER_PS1 = `param([int]$ParentPid = 0)
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Management -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Management;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class CinemaMMDeviceEnumerator { }

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ICinemaDeviceEnumerator {
    int NotImpl1();
    [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out ICinemaDevice ppDevice);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ICinemaDevice {
    [PreserveSig] int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
}

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ICinemaEndpointVolume {
    int RegisterControlChangeNotify(IntPtr pNotify);
    int UnregisterControlChangeNotify(IntPtr pNotify);
    int GetChannelCount(out uint pnChannelCount);
    int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
    int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
    int GetMasterVolumeLevel(out float pfLevelDB);
    int GetMasterVolumeLevelScalar(out float pfLevel);
    int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
    int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
    int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
    int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
    int GetMute(out bool pbMute);
}

public static class ArialCinema
{
    delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint cmd);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hwnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd, int cmd);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out int value, int size);
    [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmGetRect(IntPtr hwnd, int attr, out RECT value, int size);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }

    const int GWL_STYLE = -16, GWL_EXSTYLE = -20;
    const int WS_MINIMIZEBOX = 0x20000, WS_EX_TOOLWINDOW = 0x80, WS_EX_TOPMOST = 0x8, WS_EX_NOACTIVATE = 0x08000000;
    const int SW_RESTORE = 9, SW_SHOWMINNOACTIVE = 7;
    const uint GW_OWNER = 4;
    const byte VK_VOLUME_DOWN = 0xAE, VK_VOLUME_UP = 0xAF;
    const int MAX_WINDOWS = 30;

    static readonly object Out = new object();
    static readonly object VolLock = new object();
    static readonly object BrightLock = new object();
    static readonly object WinLock = new object();

    static volatile bool Armed = false;
    static float OrigVolume = -1;
    static bool OrigMute = false;
    static int OrigBrightness = -1;
    static readonly List<IntPtr> Moved = new List<IntPtr>();

    static string Num(double v) { return v.ToString("0.###", CultureInfo.InvariantCulture); }
    static string Q(string s)
    {
        var b = new StringBuilder();
        b.Append((char)34);
        foreach (char c in s ?? "")
        {
            if (c == (char)34 || c == (char)92) { b.Append((char)92); b.Append(c); }
            else if (c < (char)32) b.Append(' ');
            else b.Append(c);
        }
        b.Append((char)34);
        return b.ToString();
    }
    static void Emit(string json) { lock (Out) { Console.Out.WriteLine("{" + json + "}"); Console.Out.Flush(); } }
    static void Reply(string id, bool ok, string extra)
    {
        Emit(Q("id") + ":" + Q(id) + "," + Q("ok") + ":" + (ok ? "true" : "false") + (string.IsNullOrEmpty(extra) ? "" : "," + extra));
    }

    static ICinemaEndpointVolume Endpoint()
    {
        var en = (ICinemaDeviceEnumerator)(new CinemaMMDeviceEnumerator());
        ICinemaDevice dev;
        if (en.GetDefaultAudioEndpoint(0, 1, out dev) != 0 || dev == null) return null;
        Guid iid = typeof(ICinemaEndpointVolume).GUID;
        object o;
        if (dev.Activate(ref iid, 23, IntPtr.Zero, out o) != 0 || o == null) return null;
        return (ICinemaEndpointVolume)o;
    }
    static float GetVolume() { try { var e = Endpoint(); if (e == null) return -1; float v; e.GetMasterVolumeLevelScalar(out v); return v; } catch { return -1; } }
    static bool GetMute() { try { var e = Endpoint(); if (e == null) return false; bool m; e.GetMute(out m); return m; } catch { return false; } }
    static void SetVolume(float v) { try { var e = Endpoint(); if (e == null) return; Guid g = Guid.Empty; e.SetMasterVolumeLevelScalar(Math.Max(0f, Math.Min(1f, v)), ref g); } catch { } }
    static void SetMute(bool m) { try { var e = Endpoint(); if (e == null) return; Guid g = Guid.Empty; e.SetMute(m, ref g); } catch { } }
    static void Key(byte vk) { keybd_event(vk, 0, 0, UIntPtr.Zero); keybd_event(vk, 0, 2, UIntPtr.Zero); }

    static float RampVolume(float target, int ms, bool osd)
    {
        float cur = GetVolume();
        if (cur < 0) return -1;
        target = Math.Max(0f, Math.Min(1f, target));
        if (GetMute()) SetMute(false);
        int steps = (int)Math.Round(Math.Abs(target - cur) / 0.02);
        if (osd && steps > 0)
        {
            steps = Math.Min(steps, 50);
            int delay = Math.Max(15, ms / Math.Max(1, steps));
            byte vk = target > cur ? VK_VOLUME_UP : VK_VOLUME_DOWN;
            float last = cur;
            int stuck = 0;
            for (int i = 0; i < steps; i++)
            {
                Key(vk);
                Thread.Sleep(delay);
                float now = GetVolume();
                stuck = Math.Abs(now - last) < 0.004 ? stuck + 1 : 0;
                last = now;
                if (stuck >= 3) break;
                if (vk == VK_VOLUME_UP ? now >= target - 0.01 : now <= target + 0.01) break;
            }
        }
        float left = GetVolume();
        if (left >= 0 && Math.Abs(left - target) > 0.03)
        {
            int n = 12;
            for (int i = 1; i <= n; i++) { SetVolume(left + (target - left) * i / n); Thread.Sleep(Math.Max(10, ms / 3 / n)); }
        }
        SetVolume(target);
        return GetVolume();
    }

    static int GetBrightness()
    {
        try
        {
            using (var s = new ManagementObjectSearcher(@"root\\WMI", "SELECT CurrentBrightness FROM WmiMonitorBrightness"))
                foreach (ManagementObject o in s.Get()) return Convert.ToInt32(o["CurrentBrightness"], CultureInfo.InvariantCulture);
        }
        catch { }
        return -1;
    }
    static bool SetBrightness(int level)
    {
        try
        {
            using (var s = new ManagementObjectSearcher(@"root\\WMI", "SELECT * FROM WmiMonitorBrightnessMethods"))
                foreach (ManagementObject o in s.Get())
                {
                    o.InvokeMethod("WmiSetBrightness", new object[] { (uint)0, (byte)Math.Max(0, Math.Min(100, level)) });
                    return true;
                }
        }
        catch { }
        return false;
    }
    static int RampBrightness(int target, int ms)
    {
        int cur = GetBrightness();
        if (cur < 0) return -1;
        int n = Math.Max(1, Math.Min(10, Math.Abs(target - cur) / 4));
        for (int i = 1; i <= n; i++)
        {
            if (!SetBrightness(cur + (target - cur) * i / n)) return -1;
            if (i < n) Thread.Sleep(Math.Max(20, ms / n));
        }
        return target;
    }

    static bool Movable(IntPtr hwnd, uint ownPid, uint onlyPid)
    {
        if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) return false;
        if (GetWindow(hwnd, GW_OWNER) != IntPtr.Zero) return false;
        int style = GetWindowLong(hwnd, GWL_STYLE);
        int ex = GetWindowLong(hwnd, GWL_EXSTYLE);
        if ((style & WS_MINIMIZEBOX) == 0) return false;
        if ((ex & (WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE)) != 0) return false;
        if (GetWindowTextLength(hwnd) == 0) return false;
        int cloaked;
        if (DwmGetWindowAttribute(hwnd, 14, out cloaked, 4) == 0 && cloaked != 0) return false;
        uint pid;
        GetWindowThreadProcessId(hwnd, out pid);
        if (pid == ownPid || pid == (uint)Process.GetCurrentProcess().Id) return false;
        if (onlyPid != 0 && pid != onlyPid) return false;
        var cls = new StringBuilder(64);
        GetClassName(hwnd, cls, 64);
        string c = cls.ToString();
        if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd") return false;
        RECT r;
        if (!GetWindowRect(hwnd, out r) || r.Right - r.Left < 80 || r.Bottom - r.Top < 60) return false;
        return true;
    }

    static int Clear(uint ownPid, int stagger, uint onlyPid)
    {
        var found = new List<IntPtr>();
        EnumWindows((h, l) => { if (found.Count < MAX_WINDOWS && Movable(h, ownPid, onlyPid)) found.Add(h); return true; }, IntPtr.Zero);
        lock (WinLock)
        {
            foreach (var h in found)
            {
                if (!Moved.Contains(h)) Moved.Add(h);
                ShowWindowAsync(h, SW_SHOWMINNOACTIVE);
                if (stagger > 0) Thread.Sleep(stagger);
            }
        }
        return found.Count;
    }

    static string List(uint ownPid, uint onlyPid)
    {
        var found = new List<IntPtr>();
        EnumWindows((h, l) => { if (found.Count < MAX_WINDOWS && Movable(h, ownPid, onlyPid)) found.Add(h); return true; }, IntPtr.Zero);
        var b = new StringBuilder("[");
        for (int i = 0; i < found.Count; i++)
        {
            RECT r;
            if (DwmGetRect(found[i], 9, out r, Marshal.SizeOf(typeof(RECT))) != 0) GetWindowRect(found[i], out r);
            if (i > 0) b.Append(",");
            b.Append("{" + Q("id") + ":" + Q(found[i].ToInt64().ToString(CultureInfo.InvariantCulture))
                + "," + Q("x") + ":" + r.Left + "," + Q("y") + ":" + r.Top
                + "," + Q("w") + ":" + (r.Right - r.Left) + "," + Q("h") + ":" + (r.Bottom - r.Top) + "}");
        }
        b.Append("]");
        return b.ToString();
    }

    static bool MinimizeOne(IntPtr h)
    {
        if (!IsWindow(h) || IsIconic(h) || !IsWindowVisible(h)) return false;
        lock (WinLock)
        {
            if (!Moved.Contains(h)) Moved.Add(h);
            ShowWindowAsync(h, SW_SHOWMINNOACTIVE);
        }
        return true;
    }

    static int Unclear(int stagger)
    {
        int n = 0;
        lock (WinLock)
        {
            for (int i = Moved.Count - 1; i >= 0; i--)
            {
                var h = Moved[i];
                if (IsWindow(h) && IsIconic(h)) { ShowWindowAsync(h, SW_RESTORE); n++; if (stagger > 0) Thread.Sleep(stagger); }
            }
            Moved.Clear();
        }
        return n;
    }

    static string Snapshot()
    {
        return Q("volume") + ":" + Num(OrigVolume) + "," + Q("mute") + ":" + (OrigMute ? "true" : "false") + "," + Q("brightness") + ":" + OrigBrightness;
    }
    static void Begin()
    {
        lock (VolLock) lock (BrightLock)
        {
            if (!Armed)
            {
                OrigVolume = GetVolume();
                OrigMute = GetMute();
                OrigBrightness = GetBrightness();
                Armed = true;
            }
        }
    }
    static int RestoreAll(int stagger)
    {
        int windows = Unclear(stagger);
        lock (VolLock) lock (BrightLock)
        {
            if (Armed)
            {
                if (OrigBrightness >= 0) SetBrightness(OrigBrightness);
                if (OrigVolume >= 0) SetVolume(OrigVolume);
                SetMute(OrigMute);
                Armed = false;
            }
        }
        return windows;
    }

    static void Handle(string line)
    {
        string[] p = line.Trim().Split(' ');
        if (p.Length < 2) return;
        string cmd = p[0], id = p[1];
        try
        {
            switch (cmd)
            {
                case "begin":
                    Begin();
                    Reply(id, true, Snapshot());
                    break;
                case "clear":
                {
                    uint own = p.Length > 2 ? uint.Parse(p[2], CultureInfo.InvariantCulture) : 0;
                    int stagger = p.Length > 3 ? int.Parse(p[3], CultureInfo.InvariantCulture) : 60;
                    uint only = p.Length > 4 ? uint.Parse(p[4], CultureInfo.InvariantCulture) : 0;
                    Reply(id, true, Q("count") + ":" + Clear(own, Math.Max(0, Math.Min(200, stagger)), only));
                    break;
                }
                case "list":
                {
                    uint own = p.Length > 2 ? uint.Parse(p[2], CultureInfo.InvariantCulture) : 0;
                    uint only = p.Length > 3 ? uint.Parse(p[3], CultureInfo.InvariantCulture) : 0;
                    Reply(id, true, Q("windows") + ":" + List(own, only));
                    break;
                }
                case "minone":
                {
                    IntPtr h = new IntPtr(long.Parse(p[2], CultureInfo.InvariantCulture));
                    Reply(id, MinimizeOne(h), "");
                    break;
                }
                case "unclear":
                {
                    int stagger = p.Length > 2 ? int.Parse(p[2], CultureInfo.InvariantCulture) : 40;
                    Reply(id, true, Q("count") + ":" + Unclear(Math.Max(0, Math.Min(200, stagger))));
                    break;
                }
                case "volume":
                {
                    float target = float.Parse(p[2], CultureInfo.InvariantCulture);
                    int ms = p.Length > 3 ? int.Parse(p[3], CultureInfo.InvariantCulture) : 800;
                    bool osd = p.Length <= 4 || p[4] != "0";
                    if (!Armed) { Reply(id, false, Q("error") + ":" + Q("not_armed")); break; }
                    float now;
                    lock (VolLock) now = RampVolume(target, Math.Max(100, Math.Min(6000, ms)), osd);
                    Reply(id, now >= 0, Q("volume") + ":" + Num(now));
                    break;
                }
                case "bright":
                {
                    int target = int.Parse(p[2], CultureInfo.InvariantCulture);
                    int ms = p.Length > 3 ? int.Parse(p[3], CultureInfo.InvariantCulture) : 900;
                    if (!Armed) { Reply(id, false, Q("error") + ":" + Q("not_armed")); break; }
                    int now;
                    lock (BrightLock) now = RampBrightness(Math.Max(0, Math.Min(100, target)), Math.Max(100, Math.Min(6000, ms)));
                    Reply(id, now >= 0, Q("brightness") + ":" + now);
                    break;
                }
                case "restore":
                {
                    int stagger = p.Length > 2 ? int.Parse(p[2], CultureInfo.InvariantCulture) : 40;
                    Reply(id, true, Q("windows") + ":" + RestoreAll(Math.Max(0, Math.Min(200, stagger))));
                    break;
                }
                default:
                    Reply(id, false, Q("error") + ":" + Q("unknown"));
                    break;
            }
        }
        catch (Exception e)
        {
            Reply(id, false, Q("error") + ":" + Q(e.Message));
        }
    }

    static bool Alive(int pid)
    {
        try { var proc = Process.GetProcessById(pid); return !proc.HasExited; } catch { return false; }
    }

    static void SafeExit()
    {
        try { RestoreAll(0); } catch { }
        Environment.Exit(0);
    }

    public static void Run(int parentPid)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
        var watch = new Thread(() =>
        {
            while (true)
            {
                Thread.Sleep(1000);
                if (parentPid > 0 && !Alive(parentPid)) SafeExit();
            }
        });
        watch.IsBackground = true;
        watch.Start();
        Emit(Q("ev") + ":" + Q("ready"));
        while (true)
        {
            string line;
            try { line = Console.In.ReadLine(); } catch { line = null; }
            if (line == null) { SafeExit(); return; }
            string t = line.Trim();
            if (t.Length == 0) continue;
            if (t == "quit") { SafeExit(); return; }
            string copy = t;
            ThreadPool.QueueUserWorkItem(_ => Handle(copy));
        }
    }
}
'@
[ArialCinema]::Run($ParentPid)
`.replace(/@"root\\\\WMI"/g, '@"root\\WMI"');

function planVolume(original, muted) {
  const cur = Number(original);
  if (!Number.isFinite(cur) || cur < 0) return { dip: null, swell: null, warm: null };
  if (muted || cur < 0.05) return { dip: 0.12, swell: 0.35, warm: 0.28 };
  const dip = Math.max(0.05, Math.min(0.25, cur * 0.4));
  const warm = Math.max(cur, Math.min(0.7, cur + 0.18));
  const swell = Math.max(warm, Math.min(0.85, cur + 0.28));
  return { dip, swell, warm };
}

function planBrightness(original) {
  const cur = Number(original);
  if (!Number.isFinite(cur) || cur < 0) return { dim: null, bright: null };
  const dim = Math.max(15, Math.round(cur * 0.45));
  const bright = Math.max(cur, Math.min(100, Math.max(70, Math.round(cur * 1.15))));
  return { dim, bright };
}

class CinemaControl {
  constructor({ userDataDir = '', spawnImpl = spawn, logger = console } = {}) {
    this.userDataDir = userDataDir;
    this.spawnImpl = spawnImpl;
    this.logger = logger;
    this.child = null;
    this.readyPromise = null;
    this.pending = new Map();
    this.nextId = 1;
    this.armed = false;
    this.original = { volume: -1, mute: false, brightness: -1 };
  }

  static supported() {
    return process.platform === 'win32';
  }

  _scriptPath() {
    const dir = this.userDataDir || require('os').tmpdir();
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'cinema-helper.ps1');
    fs.writeFileSync(file, CINEMA_HELPER_PS1, 'utf8');
    return file;
  }

  _ensure() {
    if (!CinemaControl.supported()) {
      return Promise.reject(new Error('unsupported'));
    }
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = this._spawn();
    return this.readyPromise;
  }

  _spawn() {
    return new Promise((resolve, reject) => {
      let scriptPath;
      try {
        scriptPath = this._scriptPath();
      } catch (err) {
        this.readyPromise = null;
        return reject(err);
      }

      const ps = this.spawnImpl('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy', 'Bypass',
        '-File', scriptPath,
        '-ParentPid', String(process.pid),
      ], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      this.child = ps;

      let settled = false;
      let buf = '';
      const bootTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.stop();
          reject(new Error('cinema helper did not start'));
        }
      }, 20000);
      bootTimer.unref?.();

      ps.stdout.setEncoding('utf8');
      ps.stdout.on('data', (chunk) => {
        buf += String(chunk).replace(/^\uFEFF/, '');
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() || '';
        for (const line of lines) {
          const t = line.trim();
          if (!t) continue;
          let msg;
          try { msg = JSON.parse(t); } catch { continue; }
          if (msg.ev === 'ready' && !settled) {
            settled = true;
            clearTimeout(bootTimer);
            resolve(this);
            continue;
          }
          if (msg.id && this.pending.has(String(msg.id))) {
            const p = this.pending.get(String(msg.id));
            this.pending.delete(String(msg.id));
            clearTimeout(p.timer);
            p.resolve(msg);
          }
        }
      });

      ps.stderr.setEncoding('utf8');
      ps.stderr.on('data', (chunk) => {
        const msg = String(chunk || '').trim();
        if (msg) this.logger.warn?.('[Cinema] helper stderr:', msg);
      });

      ps.once('exit', (code) => {
        clearTimeout(bootTimer);
        this.child = null;
        this.readyPromise = null;
        this.armed = false;
        for (const [, p] of this.pending) {
          clearTimeout(p.timer);
          p.resolve({ ok: false, error: 'helper_exit' });
        }
        this.pending.clear();
        if (!settled) {
          settled = true;
          reject(new Error(`cinema helper exited (${code})`));
        }
      });
    });
  }

  async _request(cmdLine, timeoutMs = 8000) {
    if (!CinemaControl.supported()) return { ok: false, error: 'unsupported' };
    try {
      await this._ensure();
    } catch (err) {
      return { ok: false, error: err?.message || 'helper_down' };
    }
    const id = String(this.nextId++);
    const parts = cmdLine.split(' ');
    const fullCmd = [parts[0], id, ...parts.slice(1)].join(' ');
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, error: 'timeout' });
      }, timeoutMs);
      timer.unref?.();
      this.pending.set(id, { resolve, timer });
      try {
        this.child.stdin.write(`${fullCmd}\n`, 'utf8');
      } catch {
        clearTimeout(timer);
        this.pending.delete(id);
        resolve({ ok: false, error: 'helper_down' });
      }
    });
  }

  async begin() {
    const res = await this._request('begin', 10000);
    if (res.ok) {
      this.armed = true;
      this.original = {
        volume: Number(res.volume ?? -1),
        mute: Boolean(res.mute),
        brightness: Number(res.brightness ?? -1),
      };
    }
    return res;
  }

  async clear(ownPid = process.pid, stagger = 60, onlyPid = 0) {
    return this._request(`clear ${ownPid} ${stagger} ${onlyPid}`, 10000);
  }

  async list(ownPid = process.pid, onlyPid = 0) {
    return this._request(`list ${ownPid} ${onlyPid}`, 6000);
  }

  async minimizeOne(hwndId) {
    if (!/^\d{1,20}$/.test(String(hwndId || ''))) return { ok: false, error: 'bad_id' };
    return this._request(`minone ${hwndId}`, 4000);
  }

  async unclear(stagger = 40) {
    if (!this.child && !this.armed) return { ok: true, count: 0, skipped: true };
    return this._request(`unclear ${stagger}`, 10000);
  }

  async volume(target, ms = 800, osd = true) {
    const t = Number(target);
    if (!Number.isFinite(t) || t < 0 || t > 1) return { ok: false, error: 'bad_value' };
    return this._request(`volume ${t.toFixed(3)} ${Math.round(ms)} ${osd ? 1 : 0}`, Math.max(4000, ms + 2500));
  }

  async brightness(target, ms = 900) {
    const t = Math.round(Number(target));
    if (!Number.isFinite(t) || t < 0 || t > 100) return { ok: false, error: 'bad_value' };
    return this._request(`bright ${t} ${Math.round(ms)}`, Math.max(4000, ms + 2500));
  }

  async restore(stagger = 40) {
    if (!this.child && !this.armed) return { ok: true, windows: 0, skipped: true };
    const res = await this._request(`restore ${stagger}`, 10000);
    this.armed = false;
    return res;
  }

  stop() {
    if (this.child) {
      try { this.child.stdin.write('quit\n', 'utf8'); } catch {}
      try { this.child.kill(); } catch {}
      this.child = null;
    }
    this.readyPromise = null;
    this.armed = false;
  }
}

function createCinemaControl({ getMainWindow, userDataDir = '' } = {}) {
  const control = new CinemaControl({ userDataDir });
  let state = {
    prepared: false,
    started: false,
    ready: false,
    musicPlaying: false,
    scene: null,
    updatedAt: null,
  };

  function emit(channel, payload) {
    try {
      const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
      if (win && !win.isDestroyed()) {
        win.webContents.send(channel, payload);
      }
    } catch {}
  }

  function prepare(opts = {}) {
    state = { ...state, prepared: true, scene: opts.scene || 'intro', updatedAt: Date.now() };
    emit('cinema:state', state);
    return { ok: true, state };
  }

  function start(opts = {}) {
    state = { ...state, prepared: true, started: true, scene: opts.scene || state.scene || 'intro', updatedAt: Date.now() };
    emit('cinema:state', state);
    return { ok: true, state };
  }

  function ready() {
    state = { ...state, ready: true, updatedAt: Date.now() };
    emit('cinema:state', state);
    return { ok: true, state };
  }

  function act(action = {}) {
    state = { ...state, lastAction: action, updatedAt: Date.now() };
    emit('cinema:action', action);
    return { ok: true, action, state };
  }

  function music({ playing = true, track = '' } = {}) {
    state = { ...state, musicPlaying: Boolean(playing), track: String(track || ''), updatedAt: Date.now() };
    emit('cinema:music', { playing: state.musicPlaying, track: state.track });
    return { ok: true, state };
  }

  return {
    prepare,
    start,
    ready,
    act,
    music,
    getState: () => ({ ...state }),
    control,
    begin: () => control.begin(),
    clear: (ownPid, stagger, onlyPid) => control.clear(ownPid, stagger, onlyPid),
    list: (ownPid, onlyPid) => control.list(ownPid, onlyPid),
    minimizeOne: (id) => control.minimizeOne(id),
    unclear: (stagger) => control.unclear(stagger),
    volume: (t, ms, osd) => control.volume(t, ms, osd),
    brightness: (t, ms) => control.brightness(t, ms),
    restore: (stagger) => control.restore(stagger),
    stop: () => control.stop(),
  };
}

module.exports = {
  CinemaControl,
  createCinemaControl,
  planVolume,
  planBrightness,
  CINEMA_HELPER_PS1,
};
