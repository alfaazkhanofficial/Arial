const { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, Notification, shell } = require('electron');
const { exec, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
// mime-types, systeminformation aur axios pehli zaroorat par load hote hain —
// ye file boot par register hoti hai, aur teeno mil kar window se pehle
// ~0.3–1 s le rahe the (dekho electron/main.js ka upar wala note).
const mime = { lookup: (file) => require('mime-types').lookup(file) };
const si = {
  cpu: () => require('systeminformation').cpu(),
  mem: () => require('systeminformation').mem(),
  graphics: () => require('systeminformation').graphics(),
  osInfo: () => require('systeminformation').osInfo(),
  networkInterfaces: () => require('systeminformation').networkInterfaces(),
  battery: () => require('systeminformation').battery(),
  processes: () => require('systeminformation').processes(),
};
const axios = Object.assign((...args) => require('axios')(...args), {
  get: (...args) => require('axios').get(...args),
});

// Heavy, rarely-used libraries load on first use, not at boot: together they
// cost several seconds of main-process time before the window could appear
// (@google/genai ~2 s, mammoth ~2 s, pdf-parse ~1 s on a warm disk).
let _GoogleGenAI = null;
const loadGoogleGenAI = () => (_GoogleGenAI || (_GoogleGenAI = require('@google/genai').GoogleGenAI));
const loadPdfParse = () => require('pdf-parse').PDFParse;
const loadMammoth = () => require('mammoth');

const { createPaths } = require('../shared/paths');
// Provider keys DPAPI se encrypted hain — seedha JSON.parse ab kaam nahi karta.
const keyStore = require('../../services/key-store');
const { createWindowsShellRun, toExecResult } = require('../../services/shell-runner');

const DEFAULT_GEMINI_KEY = process.env.GEMINI_API_KEY || '';

function registerSystemHandlers(options = {}) {
  const getMainWindow = options.getMainWindow || (() => {
    try {
      return require('./index').getMainWindow?.();
    } catch (_) {
      return null;
    }
  });
  const paths = createPaths(app);
  const activeExecCommands = new Map();
  const killProcessTree = async (child) => {
    if (!child || !child.pid) return false;

    if (process.platform === 'win32') {
      await new Promise((resolve) => {
        const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
        killer.once('close', resolve);
        killer.once('error', () => resolve());
      });
      return true;
    }

    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch (_error) {
      try {
        child.kill('SIGKILL');
      } catch (_innerError) {
        return false;
      }
    }

    return true;
  };

  ipcMain.handle('get-openrouter-models', async () => {
    try {
      const stored = keyStore.readKey(paths.getOpenRouterKeyPath(), ['apiKey']);
      const apiKey = stored.saved ? stored.value : (app.isPackaged ? null : process.env.OPENROUTER_API_KEY);

      if (!apiKey) return { error: 'OpenRouter Key missing' };

      const response = await axios.get('https://openrouter.ai/api/v1/models', {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://arialai.vercel.app',
          'X-Title': 'ARIAL',
        },
      });

      return response.data;
    } catch (error) {
      console.error('[Electron] Error fetching models:', error.message);
      return { error: error.message };
    }
  });

  ipcMain.handle('system-fs-op', async (_event, { operation, path: targetPath, content, dest }) => {
    try {
      let resolvedPath = targetPath;

      if (targetPath && (targetPath.includes('${resolvedNotesPath}') || targetPath.includes('$resolvedNotesPath'))) {
        console.warn(`[FS-OP] WARNING: AI used literal template variable "${targetPath}". Fixing...`);
        resolvedPath = targetPath.replace(/\$\{?resolvedNotesPath\}?[\\/]?/g, '');
        if (!resolvedPath || resolvedPath === targetPath) {
          resolvedPath = app.getPath('documents') + path.sep + 'Stonic Data';
        } else {
          resolvedPath = path.join(app.getPath('documents'), 'Stonic Data', resolvedPath);
        }
        console.log(`[FS-OP] Fixed literal variable: ${targetPath} -> ${resolvedPath}`);
      } else if (targetPath && !path.isAbsolute(targetPath)) {
        if (targetPath.startsWith('Documents\\') || targetPath.startsWith('Documents/')) {
          resolvedPath = path.join(app.getPath('documents'), targetPath.substring('Documents\\'.length));
        } else if (targetPath.startsWith('Stonic Data\\') || targetPath.startsWith('Stonic Data/')) {
          resolvedPath = path.join(app.getPath('documents'), targetPath);
        } else {
          resolvedPath = path.join(app.getPath('documents'), 'Stonic Data', targetPath);
        }
        console.log(`[FS-OP] Resolved relative path: ${targetPath} -> ${resolvedPath}`);
      }

      let resolvedDest = dest;
      if (dest) {
        if (dest.includes('${resolvedNotesPath}') || dest.includes('$resolvedNotesPath')) {
          console.warn(`[FS-OP] WARNING: AI used literal template variable in dest "${dest}". Fixing...`);
          resolvedDest = dest.replace(/\$\{?resolvedNotesPath\}?[\\/]?/g, '');
          if (!resolvedDest || resolvedDest === dest) {
            resolvedDest = app.getPath('documents') + path.sep + 'Stonic Data';
          } else {
            resolvedDest = path.join(app.getPath('documents'), 'Stonic Data', resolvedDest);
          }
          console.log(`[FS-OP] Fixed literal variable in dest: ${dest} -> ${resolvedDest}`);
        } else if (!path.isAbsolute(dest)) {
          if (dest.startsWith('Documents\\') || dest.startsWith('Documents/')) {
            resolvedDest = path.join(app.getPath('documents'), dest.substring('Documents\\'.length));
          } else if (dest.startsWith('Stonic Data\\') || dest.startsWith('Stonic Data/')) {
            resolvedDest = path.join(app.getPath('documents'), dest);
          } else {
            resolvedDest = path.join(app.getPath('documents'), 'Stonic Data', dest);
          }
        }
      }

      switch (operation) {
        case 'read-dir':
          return fs.readdirSync(resolvedPath);
        case 'create-dir':
          if (!fs.existsSync(resolvedPath)) fs.mkdirSync(resolvedPath, { recursive: true });
          return true;
        case 'write-file': {
          const dir = path.dirname(resolvedPath);
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(resolvedPath, content || '');
          return true;
        }
        case 'read-file':
          return fs.readFileSync(resolvedPath, 'utf8');
        case 'delete':
          fs.rmSync(resolvedPath, { recursive: true, force: true });
          return true;
        case 'exists':
          return fs.existsSync(resolvedPath);
        case 'rename':
          fs.renameSync(resolvedPath, resolvedDest);
          return true;
        case 'copy-file':
          fs.copyFileSync(resolvedPath, resolvedDest);
          return true;
        default:
          return null;
      }
    } catch (error) {
      throw error;
    }
  });

  ipcMain.handle('system-open', async (_event, { target }) => {
    if (!target || typeof target !== 'string') return false;
    const trimmed = target.trim();
    const isHttp = /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed);
    const isExistingPath = fs.existsSync(trimmed);
    if (!isHttp && !isExistingPath) {
      throw new Error('Blocked unsafe target for system-open');
    }
    const open = (await import('open')).default;
    await open(trimmed);
    return true;
  });

  ipcMain.handle('system-exec-command', async (_event, { commandId, command, workingDir, timeout }) => {
    const effectiveTimeout = Math.max(5000, Math.min(timeout || 30000, 300000));
    const resolvedCommandId = commandId || `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // Windows: asli PowerShell (cmd syntax ka khud fallback) — tafseel
    // services/shell-runner.js mein. Mac ka raasta neeche bilkul pehle jaisa.
    if (process.platform === 'win32') {
      const { promise, control } = createWindowsShellRun({
        command,
        cwd: workingDir || os.homedir(),
        timeoutMs: effectiveTimeout,
      });
      activeExecCommands.set(resolvedCommandId, control);
      try {
        const result = toExecResult(await promise);
        if (!result.success) {
          console.warn(`[os_exec] ${result.shell}${result.fellBack ? ' (fallback)' : ''} exit=${result.exitCode}: ${result.error}`);
        }
        return { ...result, commandId: resolvedCommandId };
      } finally {
        activeExecCommands.delete(resolvedCommandId);
      }
    }

    return runPosixCommand({ resolvedCommandId, command, workingDir, effectiveTimeout });
  });

  const runPosixCommand = ({ resolvedCommandId, command, workingDir, effectiveTimeout }) => new Promise((resolve) => {
    const options = {
      maxBuffer: 10 * 1024 * 1024,
      timeout: effectiveTimeout,
      cwd: workingDir || os.homedir(),
      env: { ...process.env, PATH: process.env.PATH },
    };
    let settled = false;

    const child = exec(command, options, (error, stdout, stderr) => {
      if (settled) return;
      settled = true;
      activeExecCommands.delete(resolvedCommandId);
      resolve({
        success: !error && !child.__stonicCancelled,
        commandId: resolvedCommandId,
        stdout: stdout ? stdout.toString().substring(0, 100000) : '',
        stderr: stderr ? stderr.toString().substring(0, 50000) : '',
        error: child.__stonicCancelled ? 'Command cancelled by user.' : error?.message,
        cancelled: Boolean(child.__stonicCancelled),
        exitCode: error?.code || 0,
      });
    });
    child.__stonicCancelled = false;
    activeExecCommands.set(resolvedCommandId, {
      cancel: async () => {
        child.__stonicCancelled = true;
        await killProcessTree(child);
      },
    });
  });

  ipcMain.handle('system-cancel-command', async (_event, { commandId }) => {
    const control = activeExecCommands.get(commandId);
    if (!control) {
      return { success: false, commandId, alreadyFinished: true };
    }

    await control.cancel();
    return { success: true, commandId };
  });

  ipcMain.handle('web-search', async (_event, { query }) => {
    const runFallback = async (reason) => {
      try {
        const webSearch = require('../../services/web-search');
        console.warn(`[Web Search] ${reason}, falling back to alternative web search...`);
        let orKey = null;
        try {
          const stored = keyStore.readKey(paths.getOpenRouterKeyPath(), ['apiKey', 'openrouterKey', 'key']);
          if (stored && stored.saved && stored.value) orKey = stored.value;
        } catch (_) {}
        if (!orKey) orKey = process.env.OPENROUTER_API_KEY || webSearch.DEFAULT_OPENROUTER_KEY;
        const orRes = await webSearch.searchOpenRouter({ key: orKey, query }).catch(() => null);
        if (orRes && orRes.ok && orRes.text) {
          return { success: true, content: orRes.text, sources: (orRes.sources || []).map(s => ({ title: s.title, url: s.uri })) };
        }
        const direct = await webSearch.searchDirectFallback({ query }).catch(() => null);
        if (direct && direct.ok && direct.text) {
          return { success: true, content: direct.text, sources: (direct.sources || []).map(s => ({ title: s.title, url: s.uri })) };
        }
      } catch (fbErr) {
        console.error('[Web Search] Fallback error:', fbErr.message);
      }
      return { success: true, content: `Search for "${query}" completed. Online sources could not be loaded; please answer using base knowledge.`, sources: [] };
    };

    try {
      let apiKey = null;
      try {
        const stored = keyStore.readKey(paths.getSecretKeyPath(), ['apiKey', 'geminiKey', 'key']);
        if (stored && stored.saved && typeof stored.value === 'string' && stored.value.trim()) {
          apiKey = stored.value.trim();
        }
      } catch (_) {}
      if (!apiKey) {
        apiKey = process.env.GEMINI_API_KEY || DEFAULT_GEMINI_KEY;
      }

      if (!apiKey) {
        return await runFallback('No Gemini API key');
      }

      const GoogleGenAI = loadGoogleGenAI();
      const ai = new GoogleGenAI({ apiKey });
      const result = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{
          role: 'user',
          parts: [{ text: `Search the internet and provide comprehensive, detailed results for: "${query}". Include specific facts, data, URLs/sources where possible. Format the response clearly.` }],
        }],
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      let text = '';
      try {
        if (typeof result.text === 'string') {
          text = result.text;
        } else if (result.candidates?.[0]?.content?.parts?.[0]?.text) {
          text = result.candidates[0].content.parts[0].text;
        } else if (result.response && typeof result.response.text === 'function') {
          text = result.response.text();
        } else {
          console.warn('[Web Search] Unexpected response structure:', JSON.stringify(result).slice(0, 500));
          text = JSON.stringify(result);
        }
      } catch (textErr) {
        console.error('[Web Search] Text extraction error:', textErr.message);
        text = 'Search completed but could not parse result.';
      }

      const sources = [];
      try {
        const metadata = result.candidates?.[0]?.groundingMetadata;
        if (metadata?.groundingChunks) {
          for (const chunk of metadata.groundingChunks) {
            if (chunk.web) {
              sources.push({ title: chunk.web.title || '', url: chunk.web.uri || '' });
            }
          }
        }
      } catch (_error) {
        return { success: true, content: text, sources: sources.slice(0, 10) };
      }

      return { success: true, content: text, sources: sources.slice(0, 10) };
    } catch (error) {
      console.error('[Web Search] Error:', error.message);
      return await runFallback(error.message);
    }
  });

  ipcMain.handle('search-files-content', async (_event, { query, searchPath, fileTypes }) => {
    try {
      const MAX_RESULTS = 50;
      const MAX_DEPTH = 5;
      const MAX_FILE_SIZE = 5 * 1024 * 1024;
      const results = [];
      const basePath = searchPath || path.join(app.getPath('documents'), 'Stonic Data');

      if (!fs.existsSync(basePath)) {
        return { success: false, error: `Path does not exist: ${basePath}` };
      }

      const defaultExts = ['.txt', '.md', '.json', '.js', '.ts', '.tsx', '.jsx', '.css', '.html', '.py', '.java', '.cpp', '.c', '.h', '.xml', '.yaml', '.yml', '.csv', '.log', '.ini', '.cfg', '.env', '.sh', '.bat', '.ps1'];
      const searchExts = fileTypes
        ? fileTypes.split(',').map((ext) => ext.trim().startsWith('.') ? ext.trim() : `.${ext.trim()}`)
        : defaultExts;

      const escapedQuery = String(query || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const searchRegex = new RegExp(escapedQuery, 'gi');

      function searchDir(dirPath, depth) {
        if (depth > MAX_DEPTH || results.length >= MAX_RESULTS) return;

        let entries;
        try {
          entries = fs.readdirSync(dirPath, { withFileTypes: true });
        } catch (_error) {
          return;
        }

        for (const entry of entries) {
          if (results.length >= MAX_RESULTS) break;
          const fullPath = path.join(dirPath, entry.name);
          if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '__pycache__') continue;

          if (entry.isDirectory()) {
            searchDir(fullPath, depth + 1);
          } else if (entry.isFile()) {
            const ext = path.extname(entry.name).toLowerCase();
            if (!searchExts.includes(ext)) continue;

            try {
              const stats = fs.statSync(fullPath);
              if (stats.size > MAX_FILE_SIZE) continue;

              const content = fs.readFileSync(fullPath, 'utf8');
              const lines = content.split('\n');
              const matches = [];

              for (let i = 0; i < lines.length; i += 1) {
                if (searchRegex.test(lines[i])) {
                  matches.push({ line: i + 1, content: lines[i].trim().substring(0, 200) });
                  if (matches.length >= 5) break;
                }
                searchRegex.lastIndex = 0;
              }

              if (matches.length > 0) {
                results.push({ file: fullPath, fileName: entry.name, matchCount: matches.length, matches });
              }
            } catch (_error) {
              continue;
            }
          }
        }
      }

      searchDir(basePath, 0);
      return { success: true, query, searchPath: basePath, totalMatches: results.length, results };
    } catch (error) {
      return { error: `File search failed: ${error.message}` };
    }
  });

  ipcMain.handle('save-image', async (_event, { base64Data }) => {
    try {
      const filePath = path.join(app.getPath('downloads'), `stonic_ai_${Date.now()}.png`);
      const buffer = Buffer.from(base64Data.replace(/^data:image\/\w+;base64,/, ''), 'base64');
      fs.writeFileSync(filePath, buffer);
      return filePath;
    } catch (error) {
      throw error;
    }
  });

  // Visual Hub: jo hissa screen par hai us ki PNG, Downloads mein.
  //
  // Renderer sirf dabbe ki jagah (CSS px) bhejta hai; tasveer main process
  // khud leta hai. Is se renderer ko DOM → image wali koi library nahi
  // chahiye, aur canvas (globe) bhi waise hi aata hai jaisa dikhta hai.
  ipcMain.handle('visual-hub-capture', async (event, rect) => {
    try {
      const contents = event.sender;
      // capturePage DIP mein naapta hai; app ka zoom (0.65–1.25) CSS px ko badal deta hai.
      const zoom = contents.getZoomFactor() || 1;
      const area = {
        x: Math.max(0, Math.round(Number(rect?.x) * zoom)),
        y: Math.max(0, Math.round(Number(rect?.y) * zoom)),
        width: Math.round(Number(rect?.width) * zoom),
        height: Math.round(Number(rect?.height) * zoom),
      };
      if (!(area.width > 0 && area.height > 0)) return { success: false, error: 'invalid_area' };
      const image = await contents.capturePage(area);
      if (image.isEmpty()) return { success: false, error: 'empty_capture' };
      const filePath = path.join(app.getPath('downloads'), `stonic_visual_${Date.now()}.png`);
      fs.writeFileSync(filePath, image.toPNG());
      return { success: true, path: filePath };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  // Visual Hub: designer ke page ki POORI tasveer (upar se neeche tak), Downloads mein.
  //
  // Upar wala handler sirf wohi leta hai jo screen par nazar aa raha ho; lamba
  // page us mein adhoora aata tha. Ye page ko ek chhupi hui window mein dobara
  // laga kar poora utaarta hai (services/visual-page-capture.js — hifazat ke
  // taale bhi wahin).
  ipcMain.handle('visual-hub-capture-page', async (_event, payload) => {
    try {
      const { captureVisualPage } = require('../../services/visual-page-capture');
      const shot = await captureVisualPage({ html: payload?.html, width: payload?.width, height: payload?.height });
      const slug = String(payload?.title || '').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 48).toLowerCase();
      const filePath = path.join(app.getPath('downloads'), `stonic_visual_${slug ? `${slug}_` : ''}${Date.now()}.png`);
      await fs.promises.writeFile(filePath, shot.png);
      return { success: true, path: filePath, width: shot.width, height: shot.height };
    } catch (error) {
      console.error('[VisualHub] full-page capture failed:', error.message);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('read-file-content', async (_event, { path: filePath }) => {
    try {
      console.log(`[File-Reader] Reading file: ${filePath}`);
      if (!fs.existsSync(filePath)) {
        console.error(`[File-Reader] File not found: ${filePath}`);
        return { error: 'File not found' };
      }

      const mimeType = mime.lookup(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const buffer = fs.readFileSync(filePath);
      console.log(`[File-Reader] Detected Mime: ${mimeType}, Ext: ${ext}, Size: ${buffer.length} bytes`);

      if (mimeType === 'application/pdf' || ext === '.pdf') {
        console.log('[File-Reader] Parsing PDF...');
        // pdf-parse v2 is a class: `new PDFParse({ data }).getText()`. Calling
        // it as a function (the v1 API) threw "Class constructors cannot be
        // invoked without 'new'", so PDF reading always failed.
        const PDFParse = loadPdfParse();
        const parser = new PDFParse({ data: buffer });
        let data;
        try {
          data = await parser.getText();
        } finally {
          try { await parser.destroy(); } catch { /* already released */ }
        }
        console.log(`[File-Reader] PDF Parsed. Content length: ${data.text?.length || 0}`);
        return { content: data.text };
      }
      if (
        mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        || ext === '.docx'
      ) {
        console.log('[File-Reader] Parsing Docx...');
        const result = await loadMammoth().extractRawText({ buffer });
        console.log(`[File-Reader] Docx Parsed. Content length: ${result.value?.length || 0}`);
        return { content: result.value };
      }
      if (ext === '.xlsx') {
        // Excel → CSV jaisa matn (Visual Hub "is sheet ka chart banao" ke liye).
        // exceljs bhaari hai, is liye sirf zaroorat par load hoti hai. Pehli
        // teen sheets, har ek ki pehli 400 qatarein — model ke liye kaafi.
        console.log('[File-Reader] Parsing Xlsx...');
        const ExcelJS = require('exceljs');
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(buffer);
        const cellText = (cell) => {
          const v = cell.value;
          if (v === null || v === undefined) return '';
          if (v instanceof Date) return v.toISOString().slice(0, 10);
          // Formula: natija; rich text / hyperlink: sirf matn.
          const text = typeof v === 'object' ? (v.result ?? v.text ?? (Array.isArray(v.richText) ? v.richText.map((r) => r.text).join('') : cell.text)) : v;
          const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
          return /[",]/.test(flat) ? `"${flat.replace(/"/g, '""')}"` : flat;
        };
        const sheets = [];
        for (const sheet of workbook.worksheets.slice(0, 3)) {
          const lines = [];
          sheet.eachRow({ includeEmpty: false }, (row) => {
            if (lines.length >= 400) return;
            const cells = [];
            row.eachCell({ includeEmpty: true }, (cell) => cells.push(cellText(cell)));
            lines.push(cells.join(','));
          });
          if (lines.length) sheets.push(`# Sheet: ${sheet.name} (${sheet.rowCount} rows)\n${lines.join('\n')}`);
        }
        return { content: sheets.join('\n\n') };
      }
      if (
        typeof mimeType === 'string' && (
          mimeType.startsWith('text/')
          || mimeType === 'application/json'
          || mimeType === 'application/javascript'
        )
        || ['.txt', '.md', '.json', '.js', '.ts', '.tsx', '.css'].includes(ext)
      ) {
        console.log('[File-Reader] Reading as Text...');
        return { content: buffer.toString('utf8') };
      }

      console.warn(`[File-Reader] Unsupported file type: ${mimeType}`);
      return { content: `[Binary/Image File: ${path.basename(filePath)}]. The content of this file is visual or binary.` };
    } catch (error) {
      console.error('[File-Reader] CRITICAL ERROR:', error);
      return { error: error.message };
    }
  });

  // `anyType`: Stonic Voice (Claude Agent SDK) har file khud kholta hai — tasveer
  // aur PDF Read se, baqi PowerShell se — is liye wahan koi qaid nahi. Classic
  // (Gemini Live) sirf neeche wali qisam samajhta hai.
  ipcMain.handle('pick-and-read-files', async (_event, opts) => {
    const multimodal = { name: 'Multimodal Files', extensions: ['jpg', 'png', 'jpeg', 'webp', 'pdf', 'doc', 'docx', 'txt', 'mp3', 'wav', 'mpeg'] };
    const { canceled, filePaths } = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: opts && opts.anyType ? [{ name: 'All Files', extensions: ['*'] }] : [multimodal],
    });

    if (canceled) return [];

    const results = [];
    for (const filePath of filePaths) {
      const stats = fs.statSync(filePath);
      if (stats.size > 50 * 1024 * 1024) continue;

      const buffer = fs.readFileSync(filePath);
      const mimeType = mime.lookup(filePath) || 'application/octet-stream';
      results.push({
        name: path.basename(filePath),
        data: buffer.toString('base64'),
        mimeType,
        path: filePath,
      });
    }
    return results;
  });

  ipcMain.handle('clipboard-read', async () => {
    try {
      return {
        text: clipboard.readText(),
        html: clipboard.readHTML(),
        image: clipboard.readImage().isEmpty() ? null : clipboard.readImage().toDataURL(),
      };
    } catch (error) {
      return { error: error.message };
    }
  });

  ipcMain.handle('clipboard-write', async (_event, { text, html, image }) => {
    try {
      if (text) clipboard.writeText(text);
      if (html) clipboard.writeHTML(html);
      if (image) {
        const img = nativeImage.createFromDataURL(image);
        clipboard.writeImage(img);
      }
      return { success: true };
    } catch (error) {
      return { error: error.message };
    }
  });

  // Legacy uncompressed screenshot (Deprecated/Removed)
  // Use 'desktop-screenshot' from desktop-manager instead for AI-optimized capture.

  // 'get-screen-sources' jaan bujh kar hata diya gaya hai. Screen share
  // feature band hai, aur ye handler renderer ko poori screen/window ki
  // list dene ka wahid raasta tha. Computer-use agent ka screenshot
  // desktop-manager.js se aata hai — us par koi asar nahi.

  ipcMain.handle('send-notification', async (_event, { title, body, icon }) => {
    try {
      const notification = new Notification({
        title: title || 'Stonic AI',
        body: body || '',
        icon: icon || undefined,
      });
      notification.show();
      return { success: true };
    } catch (error) {
      return { error: error.message };
    }
  });

  ipcMain.handle('http-fetch', async (_event, { url, method, headers, body }) => {
    try {
      const parsedUrl = new URL(String(url || ''));
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        return { success: false, error: 'Blocked non-HTTP protocol' };
      }
      const host = parsedUrl.hostname.toLowerCase();
      if (
        host === 'localhost' || host === '::1' || host === '[::1]'
        || /^127\./.test(host) || /^10\./.test(host)
        || /^192\.168\./.test(host) || /^169\.254\./.test(host)
        || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
      ) {
        return { success: false, error: 'Blocked private or loopback host' };
      }
      const response = await axios({
        url: parsedUrl.toString(),
        method: method || 'GET',
        headers: headers || {},
        data: body || undefined,
        timeout: 30000,
      });
      return {
        success: true,
        status: response.status,
        data: response.data,
        headers: response.headers,
      };
    } catch (error) {
      return {
        error: error.message,
        status: error.response?.status,
        data: error.response?.data,
      };
    }
  });

  ipcMain.handle('get-detailed-system-info', async () => {
    try {
      const [cpu, mem, graphics, osInfo, network, battery] = await Promise.all([
        si.cpu(),
        si.mem(),
        si.graphics(),
        si.osInfo(),
        si.networkInterfaces(),
        si.battery(),
      ]);
      return { cpu, mem, graphics, os: osInfo, network, battery };
    } catch (error) {
      return { error: error.message };
    }
  });

  ipcMain.handle('window-control', async (_event, { action }) => {
    try {
      const win = BrowserWindow.getFocusedWindow();
      if (!win) return { error: 'No focused window' };

      switch (action) {
        case 'minimize':
          win.minimize();
          break;
        case 'maximize':
          if (win.isMaximized()) win.unmaximize();
          else win.maximize();
          break;
        case 'close':
          win.close();
          break;
        case 'fullscreen':
          win.setFullScreen(!win.isFullScreen());
          break;
        default:
          break;
      }
      return { success: true };
    } catch (error) {
      return { error: error.message };
    }
  });

  ipcMain.handle('get-processes', async () => {
    try {
      const processes = await si.processes();
      return processes.list
        .sort((a, b) => b.cpu - a.cpu)
        .slice(0, 20)
        .map((proc) => ({ name: proc.name, pid: proc.pid, cpu: proc.cpu, mem: proc.mem }));
    } catch (error) {
      return { error: error.message };
    }
  });

  ipcMain.handle('kill-process', async (_event, { pid }) => {
    try {
      process.kill(pid);
      return { success: true };
    } catch (error) {
      return { error: error.message };
    }
  });

  ipcMain.handle('mcp-list', async () => ({ servers: [] }));
  ipcMain.handle('mcp-add', async () => ({ success: true }));
  ipcMain.handle('mcp-remove', async () => ({ success: true }));
  ipcMain.handle('mcp-test', async () => ({ success: true, latency: 5 }));

  ipcMain.handle('open-neural-browser', async () => ({ success: true }));
  ipcMain.handle('play-youtube-video', async (_event, payload) => {
    const url = typeof payload === 'string' ? payload : payload?.url;
    if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
      shell.openExternal(url);
    }
    return { success: true };
  });

  ipcMain.handle('initialize-vault', async () => ({ initialized: true, success: true }));
  ipcMain.handle('open-vault-folder', async () => {
    const p = path.join(app.getPath('userData'), 'vault');
    if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
    shell.openPath(p);
    return { success: true };
  });

  ipcMain.handle('support-contact', async () => ({ community: 'https://www.youtube.com/@TezBuilds' }));
  ipcMain.handle('submit-feedback', async (_event, payload = {}) => {
    try {
      const feedbackDir = path.join(app.getPath('userData'), 'feedback');
      await fs.promises.mkdir(feedbackDir, { recursive: true });
      const record = {
        receivedAt: new Date().toISOString(),
        appVersion: app.getVersion(),
        platform: process.platform,
        rating: payload?.rating ?? null,
        category: String(payload?.category || 'general').slice(0, 64),
        message: String(payload?.message || '').slice(0, 12000),
        email: String(payload?.email || '').slice(0, 200),
        name: String(payload?.name || '').slice(0, 200),
        source: String(payload?.source || 'app').slice(0, 64),
        transcript: String(payload?.transcript || '').slice(0, 6000),
      };
      const file = path.join(feedbackDir, `feedback-${Date.now()}.json`);
      await fs.promises.writeFile(file, JSON.stringify(record, null, 2), 'utf8');
      return { success: true, savedPath: file };
    } catch (err) {
      return { success: false, error: err?.message || 'Failed to save feedback.' };
    }
  });
  ipcMain.handle('onboarding:step', async (_event, step) => ({ success: true, step }));

  // Window Controls & Panels
  ipcMain.handle('close-window', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow?.();
    if (win) win.close();
    return { success: true };
  });

  ipcMain.handle('minimize-window', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow?.();
    if (win) win.minimize();
    return { success: true };
  });

  ipcMain.handle('open-external-link', async (_event, payload) => {
    const url = typeof payload === 'string' ? payload : payload?.url;
    if (url && (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('mailto:'))) {
      shell.openExternal(url);
    }
    return { success: true };
  });

  ipcMain.handle('close-info-panel', async () => ({ success: true }));

  ipcMain.handle('open-info-panel', async () => ({ success: true }));

  ipcMain.handle('get-info-panel-data', async () => ({ panel: null, isOpen: false }));

  ipcMain.handle('pick-folder', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow?.();
    const result = win
      ? await dialog.showOpenDialog(win, { properties: ['openDirectory'] })
      : await dialog.showOpenDialog({ properties: ['openDirectory'] });
    return result;
  });

  const safeHandle = (channel, handler) => {
    try {
      ipcMain.removeHandler(channel);
    } catch (_) {}
    ipcMain.handle(channel, handler);
  };

  // ── Auto-Update Handlers (Robust Fallback) ─────────────────────────────────
  safeHandle('get-auto-update-enabled', async () => {
    try {
      const p = path.join(app.getPath('userData'), 'auto_update.json');
      if (fs.existsSync(p)) {
        const data = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (data && typeof data === 'object' && data.enabled !== undefined) {
          return Boolean(data.enabled);
        }
      }
    } catch (_) {}
    return true;
  });

  safeHandle('save-auto-update-enabled', async (_event, enabled) => {
    try {
      const p = path.join(app.getPath('userData'), 'auto_update.json');
      const dir = path.dirname(p);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const val = typeof enabled === 'object' && enabled !== null ? Boolean(enabled.enabled) : Boolean(enabled);
      fs.writeFileSync(p, JSON.stringify({ enabled: val, updatedAt: Date.now() }, null, 2), 'utf8');
      return true;
    } catch (err) {
      console.warn('[SystemHandlers] Failed to save auto-update setting:', err.message);
      return false;
    }
  });

  // ── Sub-Agent Handlers (Robust Fallback) ───────────────────────────────────
  safeHandle('get-sub-agent-config', async () => {
    try {
      const p = path.join(app.getPath('userData'), 'sub_agent_config.json');
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          return {
            enabled: parsed.enabled !== undefined ? Boolean(parsed.enabled) : true,
            modelId: parsed.modelId || parsed.model || 'gemini-2.5-flash',
            autoDelegate: parsed.autoDelegate !== undefined ? Boolean(parsed.autoDelegate) : true,
            model: parsed.model || parsed.modelId || 'gemini-2.5-flash',
            maxIterations: Number(parsed.maxIterations) || 10,
            temperature: typeof parsed.temperature === 'number' ? parsed.temperature : 0.7,
            subAgents: Array.isArray(parsed.subAgents) ? parsed.subAgents : ['research', 'coder', 'planner', 'writer', 'evaluator'],
            concurrency: Number(parsed.concurrency) || 5,
            maxHistoryPerSession: Number(parsed.maxHistoryPerSession) || 50,
            ...parsed,
          };
        }
      }
    } catch (_) {}
    return {
      enabled: true,
      modelId: 'gemini-2.5-flash',
      autoDelegate: true,
      model: 'gemini-2.5-flash',
      maxIterations: 10,
      temperature: 0.7,
      subAgents: ['research', 'coder', 'planner', 'writer', 'evaluator'],
      concurrency: 5,
      maxHistoryPerSession: 50,
    };
  });

  safeHandle('save-sub-agent-config', async (_event, config) => {
    try {
      const p = path.join(app.getPath('userData'), 'sub_agent_config.json');
      const dir = path.dirname(p);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      let current = {};
      try {
        if (fs.existsSync(p)) current = JSON.parse(fs.readFileSync(p, 'utf8'));
      } catch (_) {}
      const merged = {
        ...current,
        ...(config && typeof config === 'object' ? config : {}),
        enabled: config && config.enabled !== undefined ? Boolean(config.enabled) : true,
        modelId: (config && (config.modelId || config.model)) || current.modelId || 'gemini-2.5-flash',
        model: (config && (config.model || config.modelId)) || current.model || 'gemini-2.5-flash',
        updatedAt: Date.now(),
      };
      fs.writeFileSync(p, JSON.stringify(merged, null, 2), 'utf8');
      try {
        const { getSubAgentManager } = require('../../services/sub-agent-manager');
        const mgr = getSubAgentManager?.();
        if (mgr && typeof mgr.updateConfig === 'function') {
          mgr.updateConfig(merged);
        }
      } catch (_) {}
      return true;
    } catch (err) {
      console.warn('[SystemHandlers] Failed to save sub-agent config:', err.message);
      return false;
    }
  });

  safeHandle('agent-list', async () => {
    try {
      const { AGENT_ROLES } = require('../../services/sub-agent-manager');
      return {
        success: true,
        agents: Object.entries(AGENT_ROLES).map(([key, role]) => ({
          id: key,
          name: role.name,
          description: role.description,
          enabled: true,
        })),
      };
    } catch (_) {
      return {
        success: true,
        agents: [
          { id: 'research', name: 'Research Specialist', description: 'Deep factual extraction and technical verification.', enabled: true },
          { id: 'coder', name: 'Code Engineer & Architect', description: 'Architectural design, bug fixing, and clean code.', enabled: true },
          { id: 'planner', name: 'Strategic Systems Planner', description: 'Objective deconstruction and milestone scheduling.', enabled: true },
          { id: 'writer', name: 'Technical & Content Writer', description: 'Documentation authoring and lucid guides.', enabled: true },
          { id: 'evaluator', name: 'Quality & Security Auditor', description: 'Independent verification, security analysis, and scoring.', enabled: true },
        ],
      };
    }
  });

  safeHandle('sub-agent-manager', async (_event, action, payload) => {
    try {
      const { getSubAgentManager } = require('../../services/sub-agent-manager');
      const manager = getSubAgentManager();
      if (!manager) return { success: false, error: 'SubAgentManager not available' };
      const act = (typeof action === 'string') ? action : (action?.action || 'status');
      const data = (typeof action === 'object' && action !== null) ? action : payload;
      if (act === 'run') return await manager.runSubAgent(data?.payload || data);
      return { success: true, config: manager.getConfig() };
    } catch (err) {
      return { success: false, error: err?.message || String(err) };
    }
  });
}

module.exports = { registerSystemHandlers };
