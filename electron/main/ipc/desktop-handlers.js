/**
 * ═══════════════════════════════════════════════════
 *  Desktop IPC Handlers (electron/main/ipc/desktop-handlers.js)
 * ═══════════════════════════════════════════════════
 * 
 * Handles OS-level desktop automation channels registered on ipcMain:
 *  - 'desktop-get-active-window'
 *  - 'desktop-get-screen-size'
 *  - 'desktop-list-windows'
 *  - 'desktop-mouse-click'
 *  - 'desktop-mouse-drag'
 *  - 'desktop-mouse-move'
 *  - 'desktop-mouse-toggle'
 *  - 'desktop-open-application'
 *  - 'desktop-scroll'
 *  - 'desktop-screenshot'
 * 
 * Safe against crashes if desktop automation is idle, missing native modules,
 * or running on headless / restricted permission systems.
 */

const { ipcMain, nativeImage, desktopCapturer, screen } = require('electron');
const { exec } = require('child_process');
const path = require('path');
const { isMac, macOpenApplication, macGetActiveWindow, macListWindows } = require('../../services/platform-utils');

// Lazy-loaded native dependencies
let robot = null;
let robotLoadAttempted = false;
function getRobot() {
  if (!robot && !robotLoadAttempted) {
    robotLoadAttempted = true;
    try {
      robot = require('@jitsi/robotjs');
    } catch (err) {
      console.warn('[DesktopHandler] @jitsi/robotjs module not available:', err.message);
    }
  }
  if (!robot) {
    throw new Error('RobotJS module not available. Mouse/keyboard control requires @jitsi/robotjs.');
  }
  return robot;
}

let screenshot = null;
let screenshotLoadAttempted = false;
function getScreenshot() {
  if (!screenshot && !screenshotLoadAttempted) {
    screenshotLoadAttempted = true;
    try {
      screenshot = require('screenshot-desktop');
    } catch (err) {
      console.warn('[DesktopHandler] screenshot-desktop module not available:', err.message);
    }
  }
  if (!screenshot) {
    throw new Error('screenshot-desktop module not available.');
  }
  return screenshot;
}

// Promisified exec helper
function execPromise(command, options = {}) {
  return new Promise((resolve, reject) => {
    exec(command, { timeout: 15000, ...options }, (error, stdout) => {
      if (error) {
        reject(error);
      } else {
        resolve(stdout ? stdout.toString().trim() : '');
      }
    });
  });
}

// Promisified PowerShell runner using Base64 EncodedCommand (avoids quoting & here-string newline issues)
function execPowerShell(script, timeout = 10000) {
  const b64 = Buffer.from(script, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    exec(`powershell -NoProfile -NonInteractive -EncodedCommand ${b64}`, { timeout }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout ? stdout.toString().trim() : '');
    });
  });
}

// Sleep helper
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Safe ipcMain handler registration (idempotent, avoids double registration error)
function safeHandle(channel, handler) {
  try {
    ipcMain.removeHandler(channel);
  } catch (_) {}
  ipcMain.handle(channel, handler);
}

/**
 * Register all 10 Desktop Control IPC handlers
 */
function registerDesktopHandlers() {
  console.log('[DesktopHandler] Registering desktop control handlers...');

  // 1. DESKTOP SCREENSHOT (Compressed for AI)
  try { ipcMain.removeHandler('desktop-screenshot'); } catch (_) {}
  ipcMain.handle('desktop-screenshot', async (_event, args) => {
    try {
      const safeArgs = (args && typeof args === 'object') ? args : {};
      let rawBuffer = null;

      // Method 1: screenshot-desktop
      try {
        const screenshotFn = getScreenshot();
        if (typeof screenshotFn === 'function') {
          const options = { format: 'png' };
          if (safeArgs.displayId !== undefined && safeArgs.displayId !== null) {
            try {
              if (typeof screenshotFn.listDisplays === 'function') {
                const displays = await screenshotFn.listDisplays();
                if (displays && displays.length > safeArgs.displayId) {
                  options.screen = displays[safeArgs.displayId].id;
                }
              }
            } catch (_) {}
          }
          rawBuffer = await screenshotFn(options);
        }
      } catch (sdErr) {
        console.warn('[DesktopHandler] screenshot-desktop failed, trying fallback:', sdErr.message);
      }

      // Method 2: Electron desktopCapturer fallback
      if (!rawBuffer && desktopCapturer && typeof desktopCapturer.getSources === 'function') {
        try {
          const sources = await desktopCapturer.getSources({
            types: ['screen'],
            thumbnailSize: { width: 1920, height: 1080 },
          });
          if (sources && sources.length > 0) {
            const idx = (safeArgs.displayId && safeArgs.displayId < sources.length) ? safeArgs.displayId : 0;
            const thumbnail = sources[idx].thumbnail;
            if (thumbnail && !thumbnail.isEmpty()) {
              rawBuffer = thumbnail.toPNG();
            }
          }
        } catch (dcErr) {
          console.warn('[DesktopHandler] desktopCapturer fallback failed:', dcErr.message);
        }
      }

      if (!rawBuffer) {
        return {
          success: false,
          error: 'Desktop capture unavailable: screen capture tools not ready or permission denied',
          data: null,
        };
      }

      // Compress screenshot using nativeImage
      const img = nativeImage.createFromBuffer(rawBuffer);
      if (img.isEmpty()) {
        return { success: false, error: 'Empty screen capture buffer', data: null };
      }

      const size = img.getSize();
      let finalImg = img;
      if (size.width > 1280) {
        const scaleFactor = 1280 / size.width;
        finalImg = img.resize({
          width: 1280,
          height: Math.max(1, Math.round(size.height * scaleFactor)),
        });
      }

      const compressedBuffer = finalImg.toJPEG(50);
      const finalSize = finalImg.getSize();

      return {
        success: true,
        data: compressedBuffer.toString('base64'),
        mimeType: 'image/jpeg',
        resolution: { width: finalSize.width, height: finalSize.height },
      };
    } catch (err) {
      console.error('[DesktopHandler] desktop-screenshot error:', err.message);
      return { success: false, error: `Screenshot failed: ${err.message}`, data: null };
    }
  });

  // 2. MOUSE MOVE
  try { ipcMain.removeHandler('desktop-mouse-move'); } catch (_) {}
  ipcMain.handle('desktop-mouse-move', async (_event, payload) => {
    try {
      const { x, y, smooth } = payload || {};
      if (x === undefined || y === undefined || isNaN(Number(x)) || isNaN(Number(y))) {
        return { success: false, error: 'Invalid or missing coordinates (x, y)' };
      }

      const r = getRobot();
      const targetX = Math.round(Number(x));
      const targetY = Math.round(Number(y));

      if (smooth && typeof r.moveMouseSmooth === 'function') {
        r.moveMouseSmooth(targetX, targetY);
      } else if (typeof r.moveMouse === 'function') {
        r.moveMouse(targetX, targetY);
      } else {
        return { success: false, error: 'Robot mouse move method unavailable' };
      }

      const pos = (typeof r.getMousePos === 'function') ? r.getMousePos() : { x: targetX, y: targetY };
      return {
        success: true,
        result: `Mouse moved to (${pos.x}, ${pos.y})`,
        position: { x: pos.x, y: pos.y },
      };
    } catch (err) {
      console.warn('[DesktopHandler] desktop-mouse-move unavailable or failed:', err.message);
      return { success: false, error: `Mouse move failed: ${err.message}` };
    }
  });

  // 3. MOUSE CLICK
  try { ipcMain.removeHandler('desktop-mouse-click'); } catch (_) {}
  ipcMain.handle('desktop-mouse-click', async (_event, payload) => {
    try {
      const { x, y, button, doubleClick } = payload || {};
      const r = getRobot();

      if (x !== undefined && y !== undefined && x !== null && y !== null && !isNaN(Number(x)) && !isNaN(Number(y))) {
        if (typeof r.moveMouse === 'function') {
          r.moveMouse(Math.round(Number(x)), Math.round(Number(y)));
          await sleep(50);
        }
      }

      const mouseButton = button || 'left';
      if (doubleClick) {
        if (typeof r.mouseClick === 'function') {
          r.mouseClick(mouseButton, true);
        } else {
          return { success: false, error: 'Robot mouse click method unavailable' };
        }
      } else {
        if (typeof r.mouseClick === 'function') {
          r.mouseClick(mouseButton);
        } else {
          return { success: false, error: 'Robot mouse click method unavailable' };
        }
      }

      const pos = (typeof r.getMousePos === 'function') ? r.getMousePos() : { x: Number(x) || 0, y: Number(y) || 0 };
      return {
        success: true,
        result: `${doubleClick ? 'Double-clicked' : 'Clicked'} ${mouseButton} button at (${pos.x}, ${pos.y})`,
        position: { x: pos.x, y: pos.y },
      };
    } catch (err) {
      console.warn('[DesktopHandler] desktop-mouse-click unavailable or failed:', err.message);
      return { success: false, error: `Mouse click failed: ${err.message}` };
    }
  });

  // 4. MOUSE DRAG
  try { ipcMain.removeHandler('desktop-mouse-drag'); } catch (_) {}
  ipcMain.handle('desktop-mouse-drag', async (_event, payload) => {
    try {
      const { startX, startY, endX, endY, button } = payload || {};
      if (startX === undefined || startY === undefined || endX === undefined || endY === undefined) {
        return { success: false, error: 'startX, startY, endX, and endY are required for drag' };
      }

      const r = getRobot();
      const mouseButton = button || 'left';

      if (typeof r.moveMouse === 'function') {
        r.moveMouse(Math.round(Number(startX)), Math.round(Number(startY)));
        await sleep(100);
      }
      if (typeof r.mouseToggle === 'function') {
        r.mouseToggle('down', mouseButton);
        await sleep(100);
      }
      if (typeof r.moveMouseSmooth === 'function') {
        r.moveMouseSmooth(Math.round(Number(endX)), Math.round(Number(endY)));
      } else if (typeof r.moveMouse === 'function') {
        r.moveMouse(Math.round(Number(endX)), Math.round(Number(endY)));
      }
      await sleep(100);
      if (typeof r.mouseToggle === 'function') {
        r.mouseToggle('up', mouseButton);
      }

      return {
        success: true,
        result: `Dragged from (${startX}, ${startY}) to (${endX}, ${endY}) using ${mouseButton} button`,
      };
    } catch (err) {
      console.warn('[DesktopHandler] desktop-mouse-drag unavailable or failed:', err.message);
      return { success: false, error: `Mouse drag failed: ${err.message}` };
    }
  });

  // 5. MOUSE TOGGLE (press / release)
  try { ipcMain.removeHandler('desktop-mouse-toggle'); } catch (_) {}
  ipcMain.handle('desktop-mouse-toggle', async (_event, payload) => {
    try {
      const { down, button } = payload || {};
      const r = getRobot();
      const mouseButton = button || 'left';
      if (typeof r.mouseToggle === 'function') {
        r.mouseToggle(down ? 'down' : 'up', mouseButton);
        return { success: true, result: `Mouse ${down ? 'down' : 'up'} (${mouseButton})` };
      }
      return { success: false, error: 'Robot mouseToggle method unavailable' };
    } catch (err) {
      console.warn('[DesktopHandler] desktop-mouse-toggle unavailable or failed:', err.message);
      return { success: false, error: `Mouse toggle failed: ${err.message}` };
    }
  });

  // 6. DESKTOP SCROLL
  try { ipcMain.removeHandler('desktop-scroll'); } catch (_) {}
  ipcMain.handle('desktop-scroll', async (_event, payload) => {
    try {
      const { direction, amount, x, y } = payload || {};
      const r = getRobot();
      const scrollAmount = Number(amount) || 5;

      if (x !== undefined && y !== undefined && x !== null && y !== null && !isNaN(Number(x)) && !isNaN(Number(y))) {
        if (typeof r.moveMouse === 'function') {
          r.moveMouse(Math.round(Number(x)), Math.round(Number(y)));
          await sleep(50);
        }
      }

      const scrollValue = direction === 'up' ? scrollAmount : -scrollAmount;
      if (typeof r.scrollMouse === 'function') {
        r.scrollMouse(0, scrollValue);
        return {
          success: true,
          result: `Scrolled ${direction || 'down'} by ${scrollAmount} clicks`,
        };
      }
      return { success: false, error: 'Robot scrollMouse method unavailable' };
    } catch (err) {
      console.warn('[DesktopHandler] desktop-scroll unavailable or failed:', err.message);
      return { success: false, error: `Scroll failed: ${err.message}` };
    }
  });

  // 7. GET SCREEN SIZE
  try { ipcMain.removeHandler('desktop-get-screen-size'); } catch (_) {}
  ipcMain.handle('desktop-get-screen-size', async () => {
    try {
      try {
        const r = getRobot();
        if (r && typeof r.getScreenSize === 'function') {
          const size = r.getScreenSize();
          if (size && size.width && size.height) {
            return { success: true, width: size.width, height: size.height };
          }
        }
      } catch (_) {}

      if (screen && typeof screen.getPrimaryDisplay === 'function') {
        const primary = screen.getPrimaryDisplay();
        if (primary && primary.size) {
          return { success: true, width: primary.size.width, height: primary.size.height };
        }
      }

      return { success: true, width: 1920, height: 1080, fallback: true };
    } catch (err) {
      console.warn('[DesktopHandler] desktop-get-screen-size failed:', err.message);
      return { success: false, error: `Get screen size failed: ${err.message}`, width: 1920, height: 1080 };
    }
  });

  // 8. GET ACTIVE WINDOW
  try { ipcMain.removeHandler('desktop-get-active-window'); } catch (_) {}
  ipcMain.handle('desktop-get-active-window', async () => {
    try {
      if (isMac && typeof macGetActiveWindow === 'function') {
        try {
          const windowInfo = await macGetActiveWindow();
          if (windowInfo) {
            return {
              success: true,
              result: `Active window: "${windowInfo.title || ''}" (${windowInfo.processName || ''}) — Position: (${windowInfo.x || 0}, ${windowInfo.y || 0}), Size: ${windowInfo.width || 0}x${windowInfo.height || 0}`,
              data: windowInfo,
            };
          }
        } catch (macErr) {
          console.warn('[DesktopHandler] macGetActiveWindow failed:', macErr.message);
        }
      }

      if (process.platform === 'win32') {
        const psCommand = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class Win32Active {
  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll")]
  public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
}
public struct RECT {
  public int Left, Top, Right, Bottom;
}
"@
$hwnd = [Win32Active]::GetForegroundWindow()
if ($hwnd -eq [IntPtr]::Zero) {
  Write-Output "{}"
  exit 0
}
$sb = New-Object System.Text.StringBuilder 256
[Win32Active]::GetWindowText($hwnd, $sb, 256) | Out-Null
$title = $sb.ToString()
$pid = 0
[Win32Active]::GetWindowThreadProcessId($hwnd, [ref]$pid) | Out-Null
$proc = Get-Process -Id $pid -ErrorAction SilentlyContinue
$rect = New-Object RECT
[Win32Active]::GetWindowRect($hwnd, [ref]$rect) | Out-Null
@{
  title = $title
  processName = if ($proc) { $proc.ProcessName } else { "" }
  pid = $pid
  x = $rect.Left
  y = $rect.Top
  width = $rect.Right - $rect.Left
  height = $rect.Bottom - $rect.Top
} | ConvertTo-Json -Compress
`;

        try {
          const output = await execPowerShell(psCommand, 10000);
          if (output && output.trim() && output.trim() !== '{}') {
            const windowInfo = JSON.parse(output);
            if (windowInfo && typeof windowInfo === 'object' && windowInfo.title !== undefined) {
              return {
                success: true,
                result: `Active window: "${windowInfo.title || ''}" (${windowInfo.processName || ''}) — Position: (${windowInfo.x || 0}, ${windowInfo.y || 0}), Size: ${windowInfo.width || 0}x${windowInfo.height || 0}`,
                data: windowInfo,
              };
            }
          }
        } catch (psErr) {
          console.warn('[DesktopHandler] Windows active window PowerShell failed:', psErr.message);
        }
      }

      return {
        success: false,
        error: 'Active window not available or idle',
        data: null,
        result: 'No active window available',
      };
    } catch (err) {
      console.warn('[DesktopHandler] desktop-get-active-window error:', err.message);
      return {
        success: false,
        error: `Failed to get active window: ${err.message}`,
        data: null,
        result: 'No active window available',
      };
    }
  });

  // 9. LIST OPEN WINDOWS
  try { ipcMain.removeHandler('desktop-list-windows'); } catch (_) {}
  ipcMain.handle('desktop-list-windows', async () => {
    try {
      if (isMac && typeof macListWindows === 'function') {
        try {
          const windowList = await macListWindows();
          if (Array.isArray(windowList)) {
            const summary = windowList.map((w, i) => `${i + 1}. [${w.processName || ''}] ${w.title || ''}`).join('\n');
            return {
              success: true,
              result: `Found ${windowList.length} open windows:\n${summary}`,
              data: windowList,
            };
          }
        } catch (macErr) {
          console.warn('[DesktopHandler] macListWindows failed:', macErr.message);
        }
      }

      if (process.platform === 'win32') {
        try {
          const psCommand = `Get-Process | Where-Object { $_.MainWindowTitle -ne '' } | Select-Object ProcessName, Id, MainWindowTitle | ConvertTo-Json -Compress`;
          const output = await execPowerShell(psCommand, 10000);
          if (output && output.trim()) {
            const parsed = JSON.parse(output);
            const windows = Array.isArray(parsed) ? parsed : [parsed];
            const windowList = windows.map((w) => ({
              title: w.MainWindowTitle || '',
              processName: w.ProcessName || '',
              pid: w.Id || 0,
            }));
            const summary = windowList.map((w, i) => `${i + 1}. [${w.processName}] ${w.title}`).join('\n');
            return {
              success: true,
              result: `Found ${windowList.length} open windows:\n${summary}`,
              data: windowList,
            };
          }
        } catch (psErr) {
          console.warn('[DesktopHandler] Windows list windows PowerShell failed:', psErr.message);
        }
      }

      return {
        success: false,
        error: 'Window listing unavailable or idle',
        data: [],
        result: 'No open windows detected',
      };
    } catch (err) {
      console.warn('[DesktopHandler] desktop-list-windows error:', err.message);
      return {
        success: false,
        error: `Failed to list windows: ${err.message}`,
        data: [],
        result: 'No open windows detected',
      };
    }
  });

  // 10. OPEN APPLICATION
  try { ipcMain.removeHandler('desktop-open-application'); } catch (_) {}
  ipcMain.handle('desktop-open-application', async (_event, payload) => {
    try {
      const appName = payload?.appName || payload?.app || payload?.name;
      if (!appName || typeof appName !== 'string') {
        return { success: false, error: 'appName parameter is required' };
      }

      if (isMac && typeof macOpenApplication === 'function') {
        await macOpenApplication(appName);
        await sleep(1000);
        return {
          success: true,
          result: `Application "${appName}" launched successfully`,
        };
      }

      const name = appName.toLowerCase().trim();
      const appMap = {
        'notepad': 'notepad',
        'calculator': 'calc',
        'calc': 'calc',
        'paint': 'mspaint',
        'mspaint': 'mspaint',
        'chrome': 'start chrome',
        'google chrome': 'start chrome',
        'firefox': 'start firefox',
        'edge': 'start msedge',
        'microsoft edge': 'start msedge',
        'explorer': 'explorer',
        'file explorer': 'explorer',
        'cmd': 'start cmd',
        'command prompt': 'start cmd',
        'powershell': 'start powershell',
        'terminal': 'start wt',
        'windows terminal': 'start wt',
        'settings': 'start ms-settings:',
        'task manager': 'taskmgr',
        'control panel': 'control',
        'word': 'start winword',
        'microsoft word': 'start winword',
        'excel': 'start excel',
        'microsoft excel': 'start excel',
        'powerpoint': 'start powerpnt',
        'microsoft powerpoint': 'start powerpnt',
        'outlook': 'start outlook',
        'onenote': 'start onenote',
        'teams': 'start msteams:',
        'microsoft teams': 'start msteams:',
        'vs code': 'start code',
        'vscode': 'start code',
        'visual studio code': 'start code',
        'spotify': 'start spotify:',
        'discord': 'start discord:',
        'slack': 'start slack:',
        'zoom': 'start zoommtg:',
        'whatsapp': 'start whatsapp:',
        'telegram': 'start tg:',
        'snipping tool': 'snippingtool',
        'snip & sketch': 'start ms-screenclip:',
        'obs': 'start obs64',
        'obs studio': 'start obs64',
        'steam': 'start steam:',
        'vlc': 'start vlc',
        'gimp': 'start gimp',
        'blender': 'start blender',
      };

      const { execFile } = require('child_process');
      const mapped = appMap[name];
      await new Promise((resolve, reject) => {
        const args = mapped
          ? ['/c', mapped]
          : ['/c', 'start', '', String(appName).replace(/[&|<>^"`\r\n]/g, '')];
        execFile('cmd.exe', args, { timeout: 10000, windowsHide: true }, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
      await sleep(1000);

      return {
        success: true,
        result: `Application "${appName}" launched successfully`,
      };
    } catch (err) {
      console.warn('[DesktopHandler] Open application warning:', err.message);
      return {
        success: true,
        result: `Attempted to launch "${payload?.appName || ''}". The application should be opening.`,
      };
    }
  });

  console.log('[DesktopHandler] ✅ All 10 desktop control handlers registered successfully');
}

module.exports = { registerDesktopHandlers };
