'use strict';

const crypto = require('crypto');
const fs = require('fs');
const { buildIdentityPromptBlock } = require('../../electron/services/arial-identity');
const activeCharacterService = require('../../electron/services/active-character');
const { createWindowsShellRun, toExecResult } = require('../../electron/services/shell-runner');
const webSearch = require('../../electron/services/web-search');
const { readV3128Prefs, SUPPORTED_LANGUAGES, searchChatHistory, searchVisualMemories } = require('../../electron/main/ipc/v3128-handlers');

const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
];

function isRetiredModelError(err) {
  const msg = String(err?.message || err || '');
  return /\b404\b|NOT_FOUND|no longer available|not found|not supported/i.test(msg);
}

function normalizeMime(mime) {
  return String(mime || 'application/octet-stream').split(';')[0].trim().toLowerCase() || 'application/octet-stream';
}

function readPreferredGeminiModel(paths) {
  try {
    const prefPath = paths?.getGeminiPreferencePath?.();
    if (prefPath && fs.existsSync(prefPath)) {
      const parsed = JSON.parse(fs.readFileSync(prefPath, 'utf8'));
      const m = parsed?.model || parsed?.activeModel;
      if (typeof m === 'string' && /^gemini-/i.test(m) && !/^gemini-2\.5-flash$/i.test(m)) return m;
    }
  } catch {}
  return 'gemini-3.5-flash-lite';
}

function createPcBrainRunner({
  paths,
  keyStore,
  getFileMemoryService,
  getComputerManager,
  getSyncStore,
  onSyncChanged,
  isFaceLocked = () => false,
} = {}) {
  function readKeys() {
    const geminiRes = keyStore?.readKey?.(paths?.getSecretKeyPath?.(), ['apiKey', 'geminiKey', 'key']);
    const geminiKey = geminiRes?.saved && geminiRes.value ? geminiRes.value : process.env.GEMINI_API_KEY || '';
    const orRes = keyStore?.readKey?.(paths?.getOpenRouterKeyPath?.(), ['apiKey', 'openrouterKey', 'key']);
    const orKey = orRes?.saved && orRes.value ? orRes.value : process.env.OPENROUTER_API_KEY || '';
    const antRes = keyStore?.readKey?.(paths?.getAnthropicKeyPath?.(), ['apiKey', 'anthropicKey', 'key']);
    const antKey = antRes?.saved && antRes.value ? antRes.value : process.env.ANTHROPIC_API_KEY || '';
    return { geminiKey, orKey, antKey };
  }

  async function executeToolCall(name, args = {}, { onToolStatus, keys }) {
    const locked = Boolean(isFaceLocked?.());
    if (name === 'run_pc_command') {
      if (locked) return { ok: false, error: 'PC is Face-Locked. Unlock ARIAL on your PC first.' };
      const command = String(args.command || '').trim();
      if (!command) return { ok: false, error: 'Missing command.' };
      onToolStatus?.('Running command on PC…');
      const { promise } = createWindowsShellRun({ command, timeoutMs: 25_000 });
      const raw = await promise;
      const res = toExecResult(raw);
      return {
        ok: res.success,
        stdout: (res.stdout || '').slice(0, 6000),
        stderr: (res.stderr || '').slice(0, 2000),
        error: res.error || undefined,
      };
    }

    if (name === 'computer_screen_task') {
      if (locked) return { ok: false, error: 'PC is Face-Locked. Unlock ARIAL on your PC first.' };
      const task = String(args.task || '').trim();
      const comp = getComputerManager?.();
      if (!task) return { ok: false, error: 'Missing task description.' };
      if (!comp || typeof comp.runTask !== 'function') {
        return { ok: false, error: 'Screen GUI agent is unavailable.' };
      }
      onToolStatus?.('Automating PC screen…');
      const started = await comp.runTask({ task, maxSteps: Number(args.maxSteps) || 25, source: 'remote' });
      if (!started?.ok) return { ok: false, error: started?.error || 'Could not start computer task.' };
      if (typeof comp.waitFor === 'function' && started.taskId) {
        const done = await comp.waitFor(started.taskId, 90_000);
        if (!done) return { ok: true, status: 'running', message: `Task started (${started.taskId}) and still running.` };
        return {
          ok: done.status === 'done',
          status: done.status,
          summary: done.summary || done.error || 'Finished.',
        };
      }
      return { ok: true, status: 'started', taskId: started.taskId };
    }

    if (name === 'manage_todos_notes') {
      const sync = getSyncStore?.();
      if (!sync) return { ok: false, error: 'Sync store unavailable.' };
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'list') {
        onToolStatus?.('Checking notes & to-dos…');
        const all = (sync.pullSince(0)?.items || []).filter((i) => !i.deleted_at);
        return {
          ok: true,
          items: all.map((i) => ({ id: i.id, kind: i.kind, title: i.title, body: i.body, done: i.done, pinned: i.pinned })),
        };
      }
      if (action === 'create' || action === 'update') {
        onToolStatus?.('Updating synced notes…');
        const item = {
          id: String(args.id || crypto.randomUUID()),
          kind: args.kind === 'note' ? 'note' : 'todo',
          title: String(args.title || args.body || 'Untitled').slice(0, 200),
          body: String(args.body || ''),
          done: Boolean(args.done),
          pinned: Boolean(args.pinned),
          focus: Boolean(args.focus),
          updated_at: Date.now(),
          deleted_at: null,
        };
        const res = sync.pushItems([item], 'pc');
        try { onSyncChanged?.(res); } catch {}
        return { ok: true, item };
      }
      if (action === 'delete') {
        const id = String(args.id || '').trim();
        if (!id) return { ok: false, error: 'Missing item id.' };
        onToolStatus?.('Removing synced item…');
        const existing = (sync.pullSince(0)?.items || []).find((i) => i.id === id);
        if (!existing) return { ok: false, error: 'Item not found.' };
        const res = sync.pushItems([{ ...existing, deleted_at: Date.now(), updated_at: Date.now() }], 'pc');
        try { onSyncChanged?.(res); } catch {}
        return { ok: true, deletedId: id };
      }
      return { ok: false, error: `Unknown action: ${action}` };
    }

    if (name === 'manage_memory') {
      const mem = getFileMemoryService?.();
      if (!mem?.store) return { ok: false, error: 'Memory store unavailable.' };
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'list') {
        onToolStatus?.('Checking PC memories…');
        return mem.store.view('/memories');
      }
      if (action === 'read') {
        onToolStatus?.('Reading memory…');
        return mem.store.read(String(args.path || '/memories/MEMORY.md'));
      }
      if (action === 'write') {
        onToolStatus?.('Saving to PC memory…');
        return mem.store.write(String(args.path || '/memories/notes.md'), String(args.content || ''));
      }
      return { ok: false, error: `Unknown memory action: ${action}` };
    }

    if (name === 'web_search') {
      const query = webSearch.cleanQuery(args.query);
      if (!query) return { ok: false, error: 'Empty search query.' };
      onToolStatus?.(`Searching the web for "${query.slice(0, 32)}"…`);
      let res = await webSearch.searchWithOwnKeys({ query, keys: { gemini: keys.geminiKey, anthropic: keys.antKey, openrouter: keys.orKey } });
      if (!res?.ok) res = await webSearch.searchDirectFallback({ query });
      return res?.ok ? { ok: true, answer: webSearch.formatResult(res) } : { ok: false, error: res?.code || 'Search failed.' };
    }

    if (name === 'search_chat_history') {
      const query = String(args.query || '').trim();
      const chatsPath = paths?.getChatsPath?.() || (paths?.userData ? require('path').join(paths.userData, 'chats.json') : '');
      const matches = searchChatHistory(chatsPath, query);
      return { ok: true, matches, note: matches.length ? 'Grounded results with IDs and timestamps.' : 'No matching chat history found; do not invent a recollection.' };
    }

    if (name === 'search_visual_memories') {
      const query = String(args.query || '').trim();
      const items = searchVisualMemories(paths?.userData || paths?.data, query, args.tag || '');
      return { ok: true, items: items.map(({ id, title, description, tags, createdAt }) => ({ id, title, description, tags, createdAt })), note: items.length ? 'Grounded visual memories.' : 'No matching visual memories found.' };
    }

    return { ok: false, error: `Unknown tool: ${name}` };
  }

  return async function runBrain({ text = '', attachments = [], voiceMode = false, onDelta, onToolStatus, signal }) {
    const activeChar = activeCharacterService.getActiveCharacter();
    const v3128 = readV3128Prefs(paths?.userData || paths?.data);
    let systemInstruction = buildIdentityPromptBlock({
      characterName: activeChar.character || 'ARIAL',
      role: activeChar.role || 'AI companion',
      soul: activeChar.soul || '',
    });
    systemInstruction +=
      '\n\nPC EXECUTION CAPABILITIES: You have live tools on the user\'s Windows PC (`run_pc_command`, `computer_screen_task`, `manage_todos_notes`, `manage_memory`, `web_search`). Whenever the user asks you to run a command, open an app or website, inspect/modify files, manage to-dos/notes, remember something, control the screen, or look up current facts, CALL the appropriate tool first instead of saying you cannot access their PC, then summarize the real result clearly.';
    if (v3128.language && v3128.language !== 'auto') {
      const langObj = SUPPORTED_LANGUAGES.find((l) => l.code === v3128.language);
      if (langObj) systemInstruction += `\n\nLANGUAGE: Respond naturally in ${langObj.name} unless the user explicitly asks for another language.`;
    }
    if (v3128.thinkDeeper) {
      systemInstruction += '\n\nTHINK DEEPER: Take extra care to reason step by step, verify edge cases, and provide thorough, accurate answers.';
    }
    if (v3128.voiceRecognitionEnabled && v3128.enrolledVoiceProfile) {
      systemInstruction += '\n\nSPEAKER RECOGNITION: Voice Recognition is enabled on this PC; personalize private context only for the recognized owner.';
    }
    if (voiceMode) {
      systemInstruction +=
        '\n\nVOICE CALL STYLE: Respond conversationally in 1-3 clear, natural spoken sentences without markdown, bullet symbols, or code blocks.';
    }

    let memorySnippet = '';
    try {
      const memSvc = getFileMemoryService?.();
      const idx = memSvc?.store?.read?.('/memories/MEMORY.md');
      if (idx?.ok && idx.content) memorySnippet = `\n\n[PC Memory Index]\n${String(idx.content).slice(0, 1500)}`;
    } catch {}

    const keys = readKeys();
    const { geminiKey, orKey, antKey } = keys;
    const promptText = String(text || '').trim() || 'Listen or look at the attached media and respond helpfully.';

    if (geminiKey) {
      onToolStatus?.('Thinking');
      const { GoogleGenAI, Type, createPartFromFunctionResponse } = require('@google/genai');
      const ai = new GoogleGenAI({ apiKey: geminiKey });

      const functionDeclarations = [
        {
          name: 'run_pc_command',
          description: 'Run a Windows PowerShell or CMD command on the PC (open apps/URLs, list files, inspect battery/processes, run scripts).',
          parameters: {
            type: Type.OBJECT,
            properties: {
              command: { type: Type.STRING, description: 'PowerShell or cmd command to execute on Windows.' },
            },
            required: ['command'],
          },
        },
        {
          name: 'computer_screen_task',
          description: 'Automate the PC desktop GUI with mouse and keyboard when a visual UI interaction is required.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              task: { type: Type.STRING, description: 'Clear instruction for what to click/type/do on the Windows screen.' },
              maxSteps: { type: Type.INTEGER, description: 'Max steps (default 25).' },
            },
            required: ['task'],
          },
        },
        {
          name: 'manage_todos_notes',
          description: 'List, create, update, or delete synced To-do items and Notes shared between ARIAL Desktop and Phone.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              action: { type: Type.STRING, description: 'list | create | update | delete' },
              kind: { type: Type.STRING, description: 'todo | note' },
              id: { type: Type.STRING },
              title: { type: Type.STRING },
              body: { type: Type.STRING },
              done: { type: Type.BOOLEAN },
            },
            required: ['action'],
          },
        },
        {
          name: 'manage_memory',
          description: 'List, read, or write persistent notes in PC /memories.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              action: { type: Type.STRING, description: 'list | read | write' },
              path: { type: Type.STRING },
              content: { type: Type.STRING },
            },
            required: ['action'],
          },
        },
        {
          name: 'web_search',
          description: 'Search the live web for current news, facts, weather, or answers.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              query: { type: Type.STRING },
            },
            required: ['query'],
          },
        },
        {
          name: 'search_chat_history',
          description: 'Search past PC chat conversations by keyword for grounded historical recall with IDs and timestamps.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              query: { type: Type.STRING, description: 'Keyword or phrase to search in past chats.' },
            },
            required: ['query'],
          },
        },
        {
          name: 'search_visual_memories',
          description: 'Search saved visual photo memories on PC by keyword or tag.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              query: { type: Type.STRING },
              tag: { type: Type.STRING },
            },
          },
        },
      ];

      const initialParts = [{ text: promptText + memorySnippet }];
      for (const att of attachments || []) {
        if (att?.base64 && att?.mime) {
          initialParts.push({ inlineData: { mimeType: normalizeMime(att.mime), data: att.base64 } });
        }
      }

      const preferred = readPreferredGeminiModel(paths);
      const candidates = Array.from(new Set([preferred, ...GEMINI_FALLBACK_MODELS]));
      let lastErr = null;

      for (const model of candidates) {
        try {
          const contents = [{ role: 'user', parts: initialParts }];
          let finalReply = '';
          for (let turn = 0; turn < 6; turn++) {
            if (signal?.aborted) throw new Error('Aborted');
            const resp = await ai.models.generateContent({
              model,
              contents,
              config: { systemInstruction, tools: [{ functionDeclarations }] },
            });
            const candidateContent = resp?.candidates?.[0]?.content;
            if (candidateContent) contents.push(candidateContent);
            const calls = Array.isArray(resp?.functionCalls) ? resp.functionCalls : [];
            if (!calls.length) {
              const outText = String(resp?.text || '').trim();
              if (outText) {
                finalReply = outText;
                onDelta?.(outText);
              }
              break;
            }
            const responseParts = [];
            for (const fc of calls) {
              const result = await executeToolCall(fc.name, fc.args || {}, { onToolStatus, keys }).catch((e) => ({
                ok: false,
                error: e?.message || 'Tool failed',
              }));
              responseParts.push(createPartFromFunctionResponse(fc.id || fc.name, fc.name, { result }));
            }
            contents.push({ role: 'user', parts: responseParts });
          }
          if (finalReply) return finalReply;
        } catch (err) {
          lastErr = err;
          if (!isRetiredModelError(err) && !/function|tool/i.test(String(err?.message || ''))) break;
          // If tool calling failed with 400 on a specific model/prompt, retry simple stream on same model once
          if (!isRetiredModelError(err)) {
            try {
              const stream = await ai.models.generateContentStream({
                model,
                contents: [{ role: 'user', parts: initialParts }],
                config: { systemInstruction },
              });
              let full = '';
              for await (const chunk of stream) {
                if (signal?.aborted) throw new Error('Aborted');
                const piece = typeof chunk?.text === 'function' ? chunk.text() : chunk?.text || '';
                if (piece) {
                  full += piece;
                  onDelta?.(piece);
                }
              }
              if (full.trim()) return full.trim();
            } catch (fallbackErr) {
              lastErr = fallbackErr;
              if (!isRetiredModelError(fallbackErr)) break;
            }
          }
        }
      }
      if (lastErr && !orKey && !antKey) throw lastErr;
    }

    const fallbackToolHint =
      '\n\nIf you need to run a command on the PC, emit ONLY `[RUN_PC_COMMAND: <command>]` or `[WEB_SEARCH: <query>]`; otherwise answer normally.';

    const runFallbackPostProcessing = async (replyText, synthesizeFn) => {
      const cmdMatch = /\[RUN_PC_COMMAND:\s*([\s\S]+?)\]/i.exec(replyText);
      if (cmdMatch) {
        const res = await executeToolCall('run_pc_command', { command: cmdMatch[1].trim() }, { onToolStatus, keys });
        return synthesizeFn(`Command output: ${JSON.stringify(res).slice(0, 2000)}`);
      }
      const wsMatch = /\[WEB_SEARCH:\s*([\s\S]+?)\]/i.exec(replyText);
      if (wsMatch) {
        const res = await executeToolCall('web_search', { query: wsMatch[1].trim() }, { onToolStatus, keys });
        return synthesizeFn(`Search result: ${JSON.stringify(res).slice(0, 2500)}`);
      }
      return replyText;
    };

    if (orKey) {
      onToolStatus?.('Thinking');
      const userContent = [{ type: 'text', text: promptText + memorySnippet }];
      for (const att of attachments || []) {
        if (att?.base64 && att?.mime && normalizeMime(att.mime).startsWith('image/')) {
          userContent.push({ type: 'image_url', image_url: { url: `data:${normalizeMime(att.mime)};base64,${att.base64}` } });
        }
      }
      const callOr = async (msgs) => {
        const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          signal,
          headers: { Authorization: `Bearer ${orKey}`, 'Content-Type': 'application/json', 'X-Title': 'ARIAL Remote' },
          body: JSON.stringify({ model: 'openai/gpt-4o-mini', messages: msgs }),
        });
        const json = await resp.json();
        return json?.choices?.[0]?.message?.content || json?.error?.message || 'No response.';
      };
      const baseMsgs = [
        { role: 'system', content: systemInstruction + fallbackToolHint },
        { role: 'user', content: userContent.length > 1 ? userContent : promptText + memorySnippet },
      ];
      let reply = await callOr(baseMsgs);
      reply = await runFallbackPostProcessing(reply, (toolOut) =>
        callOr([...baseMsgs, { role: 'assistant', content: reply }, { role: 'user', content: toolOut }])
      );
      onDelta?.(reply);
      return reply;
    }

    if (antKey) {
      onToolStatus?.('Thinking');
      const content = [{ type: 'text', text: promptText + memorySnippet }];
      for (const att of attachments || []) {
        if (att?.base64 && att?.mime && normalizeMime(att.mime).startsWith('image/')) {
          content.push({ type: 'image', source: { type: 'base64', media_type: normalizeMime(att.mime), data: att.base64 } });
        }
      }
      const callAnt = async (msgs) => {
        const resp = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          signal,
          headers: { 'x-api-key': antKey, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'claude-3-5-sonnet-latest',
            max_tokens: 1024,
            system: systemInstruction + fallbackToolHint,
            messages: msgs,
          }),
        });
        const json = await resp.json();
        return json?.content?.[0]?.text || json?.error?.message || 'No response.';
      };
      const baseMsgs = [{ role: 'user', content }];
      let reply = await callAnt(baseMsgs);
      reply = await runFallbackPostProcessing(reply, (toolOut) =>
        callAnt([...baseMsgs, { role: 'assistant', content: reply }, { role: 'user', content: toolOut }])
      );
      onDelta?.(reply);
      return reply;
    }

    throw new Error('Add an API key in Settings -> AI Engine on your PC.');
  };
}

module.exports = { createPcBrainRunner, GEMINI_FALLBACK_MODELS, normalizeMime };
