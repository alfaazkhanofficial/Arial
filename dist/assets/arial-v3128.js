(function () {
  const api = window.electronAPI;
  if (!api || typeof api.invoke !== 'function') return;

  let cachedState = { prefs: {}, displays: [] };

  async function refreshState() {
    try {
      const [pRes, dRes] = await Promise.all([
        api.invoke('arial:v3128-get-prefs'),
        api.invoke('arial:v3128-list-displays'),
      ]);
      if (pRes?.ok) cachedState.prefs = pRes.prefs || {};
      if (dRes?.ok) cachedState.displays = dRes.displays || [];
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
      .arial-v3128-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
      .arial-v3128-label { font-size: 14px; font-weight: 500; color: rgba(255,255,255,0.9); }
      .arial-v3128-hint { font-size: 12px; color: rgba(255,255,255,0.5); margin-top: 2px; }
      .arial-v3128-select {
        background: rgba(0,0,0,0.4);
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 10px;
        color: #fff;
        padding: 7px 10px;
        font-size: 13px;
        min-width: 190px;
      }
    `;
    document.head.appendChild(style);
  }

  function renderMonitorCard(container) {
    if (!container || document.getElementById('arial-v3128-voice-card')) return;
    const displays = cachedState.displays || [];
    if (displays.length <= 1) return;
    const card = document.createElement('div');
    card.id = 'arial-v3128-voice-card';
    card.className = 'arial-v3128-card';
    const p = cachedState.prefs;
    card.innerHTML = `
      <div class="arial-v3128-row">
        <div><div class="arial-v3128-label">Active Monitor</div><div class="arial-v3128-hint">Choose which screen ARIAL looks at and works on</div></div>
        <select id="av3-mon" class="arial-v3128-select"></select>
      </div>
    `;
    container.appendChild(card);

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
  }

  function tick() {
    injectStyles();
    const pttSub = Array.from(document.querySelectorAll('p, div, span')).find(
      (el) => el.children.length === 0 && /Hold a key and talk to ARIAL from any app/i.test(el.textContent || '')
    );
    if (pttSub) {
      const panel = pttSub.closest('[class*="space-y-6"], [class*="space-y-5"], [class*="space-y-4"]') || pttSub.parentElement?.parentElement;
      if (panel) renderMonitorCard(panel);
    }
  }

  refreshState().then(() => {
    tick();
    const obs = new MutationObserver(() => tick());
    obs.observe(document.body, { childList: true, subtree: true });
  });
})();
