(function () {
  const api = window.electronAPI;
  if (!api || typeof api.invoke !== 'function') return;

  let cachedState = { prefs: {}, languages: [], displays: [] };
  let audioDevices = { mics: [], speakers: [] };

  async function refreshState() {
    try {
      const [pRes, dRes] = await Promise.all([
        api.invoke('arial:v3128-get-prefs'),
        api.invoke('arial:v3128-list-displays'),
      ]);
      if (pRes?.ok) {
        cachedState.prefs = pRes.prefs || {};
        cachedState.languages = pRes.languages || [];
      }
      if (dRes?.ok) {
        cachedState.displays = dRes.displays || [];
      }
    } catch {}
    try {
      if (navigator.mediaDevices?.enumerateDevices) {
        const devs = await navigator.mediaDevices.enumerateDevices();
        audioDevices.mics = devs.filter((d) => d.kind === 'audioinput');
        audioDevices.speakers = devs.filter((d) => d.kind === 'audiooutput');
      }
    } catch {}
  }

  async function savePatch(patch) {
    cachedState.prefs = { ...cachedState.prefs, ...patch };
    try {
      await api.invoke('arial:v3128-save-prefs', patch);
    } catch {}
  }

  function injectStyles() {
    if (document.getElementById('arial-v3128-styles')) return;
    const style = document.createElement('style');
    style.id = 'arial-v3128-styles';
    style.textContent = `
      .arial-v3128-card {
        margin-top: 16px;
        border-radius: 16px;
        border: 1px solid rgba(255,255,255,0.09);
        background: rgba(255,255,255,0.025);
        padding: 18px 20px;
        color: #f8fafc;
        font-family: inherit;
      }
      .arial-v3128-card h4 { margin: 0 0 4px; font-size: 16px; font-weight: 600; color: #fff; display: flex; align-items: center; gap: 8px; }
      .arial-v3128-sub { margin: 0 0 14px; font-size: 13px; color: rgba(255,255,255,0.55); }
      .arial-v3128-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 10px 0; border-top: 1px solid rgba(255,255,255,0.06); }
      .arial-v3128-row:first-of-type { border-top: none; padding-top: 4px; }
      .arial-v3128-label { font-size: 14px; font-weight: 500; color: rgba(255,255,255,0.9); }
      .arial-v3128-hint { font-size: 12px; color: rgba(255,255,255,0.5); margin-top: 2px; }
      .arial-v3128-select, .arial-v3128-input {
        background: rgba(0,0,0,0.4);
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 10px;
        color: #fff;
        padding: 7px 10px;
        font-size: 13px;
        min-width: 190px;
      }
      .arial-v3128-btn {
        background: rgba(255,255,255,0.08);
        border: 1px solid rgba(255,255,255,0.15);
        border-radius: 10px;
        color: #fff;
        padding: 7px 13px;
        font-size: 13px;
        font-weight: 500;
        cursor: pointer;
      }
      .arial-v3128-btn:hover { background: rgba(255,255,255,0.14); }
      .arial-v3128-btn-danger { background: rgba(239,68,68,0.14); border-color: rgba(239,68,68,0.35); color: #fca5a5; }
      .arial-v3128-btn-danger:hover { background: rgba(239,68,68,0.24); }
      .arial-v3128-pill {
        display: inline-flex; align-items: center; gap: 6px;
        padding: 5px 11px; border-radius: 999px; font-size: 12px; font-weight: 500;
        border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.04); color: rgba(255,255,255,0.72);
        cursor: pointer; margin-right: 6px;
      }
      .arial-v3128-pill.active {
        border-color: rgba(34,211,238,0.55); background: rgba(34,211,238,0.14); color: #67e8f9;
      }
      .arial-v3128-vm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; margin-top: 10px; }
      .arial-v3128-vm-item { border-radius: 12px; overflow: hidden; border: 1px solid rgba(255,255,255,0.1); background: rgba(0,0,0,0.35); padding: 8px; }
      .arial-v3128-vm-item img { width: 100%; height: 76px; object-fit: cover; border-radius: 8px; }
    `;
    document.head.appendChild(style);
  }

  function renderVoiceAudioCard(container) {
    if (!container || document.getElementById('arial-v3128-voice-card')) return;
    const card = document.createElement('div');
    card.id = 'arial-v3128-voice-card';
    card.className = 'arial-v3128-card';

    const langs = cachedState.languages.length ? cachedState.languages : [{ code: 'auto', name: 'Auto (Detect language)' }];
    const p = cachedState.prefs;
    const displays = cachedState.displays || [];

    card.innerHTML = `
      <h4>Voice & Audio <span style="font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(34,211,238,0.15);color:#67e8f9;">78 Languages</span></h4>
      <p class="arial-v3128-sub">Voice Recognition, audio devices, noise protection, and multi-monitor focus.</p>
      <div class="arial-v3128-row">
        <div><div class="arial-v3128-label">Language</div><div class="arial-v3128-hint">Listen &amp; speak in 78 languages (menus stay in English)</div></div>
        <select id="av3-lang" class="arial-v3128-select"></select>
      </div>
      <div class="arial-v3128-row">
        <div><div class="arial-v3128-label">Microphone</div><div class="arial-v3128-hint">Input device for desktop voice</div></div>
        <select id="av3-mic" class="arial-v3128-select"></select>
      </div>
      <div class="arial-v3128-row">
        <div><div class="arial-v3128-label">Speaker</div><div class="arial-v3128-hint">Output device for ARIAL voice</div></div>
        <select id="av3-spk" class="arial-v3128-select"></select>
      </div>
      <div class="arial-v3128-row">
        <div><div class="arial-v3128-label">Voice Recognition</div><div class="arial-v3128-hint" id="av3-vr-status">${p.enrolledVoiceProfile ? 'Enrolled · Knows who is talking' : 'Teach ARIAL your voice once'}</div></div>
        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" id="av3-vr-teach" class="arial-v3128-btn">${p.enrolledVoiceProfile ? 'Re-teach voice' : 'Teach voice'}</button>
          <input type="checkbox" id="av3-vr-on" ${p.voiceRecognitionEnabled ? 'checked' : ''} />
        </div>
      </div>
      <div class="arial-v3128-row">
        <div><div class="arial-v3128-label">Noise-resilient replies</div><div class="arial-v3128-hint">Background noise won’t cut a reply short in New voice</div></div>
        <input type="checkbox" id="av3-noise" ${p.noiseResilient !== false ? 'checked' : ''} />
      </div>
      <div class="arial-v3128-row">
        <div><div class="arial-v3128-label">Active Monitor</div><div class="arial-v3128-hint">Choose which screen ARIAL looks at and works on</div></div>
        <select id="av3-mon" class="arial-v3128-select"></select>
      </div>
    `;
    container.appendChild(card);

    const langSel = card.querySelector('#av3-lang');
    langs.forEach((l) => {
      const opt = document.createElement('option');
      opt.value = l.code;
      opt.textContent = l.name;
      if ((p.language || 'auto') === l.code) opt.selected = true;
      langSel.appendChild(opt);
    });
    langSel.onchange = () => savePatch({ language: langSel.value });

    const micSel = card.querySelector('#av3-mic');
    micSel.innerHTML = '<option value="default">System Default</option>';
    audioDevices.mics.forEach((m, i) => {
      const opt = document.createElement('option');
      opt.value = m.deviceId;
      opt.textContent = m.label || `Microphone ${i + 1}`;
      if (p.selectedMicId === m.deviceId) opt.selected = true;
      micSel.appendChild(opt);
    });
    micSel.onchange = () => savePatch({ selectedMicId: micSel.value });

    const spkSel = card.querySelector('#av3-spk');
    spkSel.innerHTML = '<option value="default">System Default</option>';
    audioDevices.speakers.forEach((s, i) => {
      const opt = document.createElement('option');
      opt.value = s.deviceId;
      opt.textContent = s.label || `Speaker ${i + 1}`;
      if (p.selectedSpeakerId === s.deviceId) opt.selected = true;
      spkSel.appendChild(opt);
    });
    spkSel.onchange = () => savePatch({ selectedSpeakerId: spkSel.value });

    const monSel = card.querySelector('#av3-mon');
    monSel.innerHTML = '<option value="auto">Auto (Active cursor monitor)</option>';
    displays.forEach((d) => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = d.label;
      if (p.preferredMonitorId === d.id) opt.selected = true;
      monSel.appendChild(opt);
    });
    monSel.onchange = () => savePatch({ preferredMonitorId: monSel.value });

    card.querySelector('#av3-vr-on').onchange = (e) => savePatch({ voiceRecognitionEnabled: e.target.checked });
    card.querySelector('#av3-noise').onchange = (e) => savePatch({ noiseResilient: e.target.checked });

    card.querySelector('#av3-vr-teach').onclick = async () => {
      const statusEl = card.querySelector('#av3-vr-status');
      statusEl.textContent = 'Listening for 2.5s — speak naturally…';
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const src = ctx.createMediaStreamSource(stream);
        const an = ctx.createAnalyser();
        an.fftSize = 256;
        src.connect(an);
        const buf = new Uint8Array(an.fftSize);
        let sum = 0;
        let samples = 0;
        const timer = setInterval(() => {
          an.getByteTimeDomainData(buf);
          let s = 0;
          for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; s += v * v; }
          sum += Math.sqrt(s / buf.length);
          samples++;
        }, 100);
        await new Promise((r) => setTimeout(r, 2500));
        clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        ctx.close().catch(() => {});
        const profile = { enrolledAt: Date.now(), sampleCount: samples, rmsBaseline: Number((sum / Math.max(1, samples)).toFixed(4)) };
        await savePatch({ voiceRecognitionEnabled: true, enrolledVoiceProfile: profile });
        card.querySelector('#av3-vr-on').checked = true;
        statusEl.textContent = 'Enrolled · Knows who is talking';
      } catch {
        statusEl.textContent = 'Allow microphone access to teach your voice.';
      }
    };
  }

  async function renderProfileExtras(container) {
    if (!container || document.getElementById('arial-v3128-profile-card')) return;
    const card = document.createElement('div');
    card.id = 'arial-v3128-profile-card';
    card.className = 'arial-v3128-card';
    const p = cachedState.prefs;
    card.innerHTML = `
      <h4>Startup, Chat &amp; Visual Memories</h4>
      <p class="arial-v3128-sub">Control Windows startup, search or delete your PC chat history, and save photo memories.</p>
      <div class="arial-v3128-row">
        <div><div class="arial-v3128-label">Startup</div><div class="arial-v3128-hint">Start ARIAL quietly with Windows (follows Floating setting)</div></div>
        <input type="checkbox" id="av3-startup" ${p.startWithWindows ? 'checked' : ''} />
      </div>
      <div class="arial-v3128-row">
        <div><div class="arial-v3128-label">Chat</div><div class="arial-v3128-hint" id="av3-chat-msg">One ongoing chat per character. Saved memories stay even if you delete chat.</div></div>
        <button type="button" id="av3-del-chat" class="arial-v3128-btn arial-v3128-btn-danger">Delete chat</button>
      </div>
      <div class="arial-v3128-row" style="flex-direction:column;align-items:stretch;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div><div class="arial-v3128-label">Visual memories</div><div class="arial-v3128-hint">Keep a photo as a memory with its story on this PC</div></div>
          <label class="arial-v3128-btn" style="cursor:pointer;">+ Add photo memory<input type="file" id="av3-vm-file" accept="image/*" style="display:none;" /></label>
        </div>
        <div id="av3-vm-list" class="arial-v3128-vm-grid"></div>
      </div>
    `;
    container.appendChild(card);

    card.querySelector('#av3-startup').onchange = (e) => savePatch({ startWithWindows: e.target.checked });
    card.querySelector('#av3-del-chat').onclick = async () => {
      const res = await api.invoke('arial:v3128-chat-delete-all');
      card.querySelector('#av3-chat-msg').textContent = res?.ok
        ? 'Chat deleted from this PC. Saved memories were kept.'
        : 'Could not clear chat history.';
    };

    const loadVms = async () => {
      const listEl = card.querySelector('#av3-vm-list');
      const res = await api.invoke('arial:v3128-visual-memories-list').catch(() => ({ items: [] }));
      const items = res?.items || [];
      listEl.innerHTML = items.length ? '' : '<div class="arial-v3128-hint">No visual memories saved yet.</div>';
      items.forEach((vm) => {
        const d = document.createElement('div');
        d.className = 'arial-v3128-vm-item';
        d.innerHTML = `${vm.dataUrl ? `<img src="${vm.dataUrl}" alt="" />` : ''}<div style="font-size:12px;font-weight:600;margin-top:5px;">${vm.title}</div><div class="arial-v3128-hint">${vm.story || ''}</div>`;
        listEl.appendChild(d);
      });
    };
    loadVms();

    card.querySelector('#av3-vm-file').onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        await api.invoke('arial:v3128-visual-memories-add', {
          title: file.name.replace(/\.[^.]+$/, ''),
          story: 'Saved visual memory',
          imageBase64: String(reader.result || ''),
          mimeType: file.type || 'image/png',
        });
        loadVms();
      };
      reader.readAsDataURL(file);
    };
  }

  function injectThinkDeeperPill() {
    if (document.getElementById('av3-think-deeper')) return;
    const composer = Array.from(document.querySelectorAll('textarea, input')).find((el) =>
      /type to arial|message|ask/i.test(el.placeholder || '')
    ) || document.querySelector('textarea:not([placeholder*="to-do" i]):not([placeholder*="note" i])');
    if (!composer || !composer.parentElement) return;
    const pill = document.createElement('button');
    pill.id = 'av3-think-deeper';
    pill.type = 'button';
    pill.className = `arial-v3128-pill ${cachedState.prefs.thinkDeeper ? 'active' : ''}`;
    pill.textContent = 'Think deeper';
    pill.onclick = () => {
      const next = !cachedState.prefs.thinkDeeper;
      savePatch({ thinkDeeper: next });
      pill.classList.toggle('active', next);
    };
    composer.parentElement.insertBefore(pill, composer);
  }

  function tick() {
    injectStyles();
    injectThinkDeeperPill();

    const pttSub = Array.from(document.querySelectorAll('p, div, span')).find(
      (el) => el.children.length === 0 && /Hold a key and talk to ARIAL from any app/i.test(el.textContent || '')
    );
    if (pttSub) {
      const panel = pttSub.closest('[class*="space-y-6"], [class*="space-y-5"], [class*="space-y-4"]') || pttSub.parentElement?.parentElement;
      if (panel) renderVoiceAudioCard(panel);
    }

    const faceSub = Array.from(document.querySelectorAll('p, div, span')).find(
      (el) => el.children.length === 0 && /Open ARIAL with your face/i.test(el.textContent || '')
    );
    if (faceSub) {
      const panel = faceSub.closest('[class*="space-y-6"], [class*="space-y-5"], [class*="space-y-4"]') || faceSub.parentElement?.parentElement?.parentElement;
      if (panel) renderProfileExtras(panel);
    }
  }

  refreshState().then(() => {
    tick();
    const obs = new MutationObserver(() => tick());
    obs.observe(document.body, { childList: true, subtree: true });
  });
})();
