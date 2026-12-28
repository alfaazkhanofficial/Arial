// ARIAL OS Gen 1 — First-Run Onboarding Wizard
const ONBOARDING_KEY = 'arial_onboarding_completed';
const NAME_KEY = 'stonic_onboarding_name';

const CHARACTERS = [
  { id: 'female_assistant', name: 'ARIAL Assistant', desc: 'Sharp chief-of-staff energy (Female · Aoede)' },
  { id: 'female_girlfriend', name: 'Girlfriend', desc: 'Warm, expressive daily companion (Female · Aoede)' },
  { id: 'female_bestie', name: 'Bestie', desc: 'Upbeat, witty, direct (Female · Aoede)' },
  { id: 'male_jarvis', name: 'Jarvis', desc: 'Calm, tactical AI operator (Male · Charon)' },
  { id: 'male_mentor', name: 'Mentor', desc: 'Focused, strategic advisor (Male · Charon)' },
  { id: 'male_bro', name: 'Bro', desc: 'Casual, helpful teammate (Male · Charon)' },
];

function injectStyles() {
  if (document.getElementById('arial-ob-style')) return;
  const style = document.createElement('style');
  style.id = 'arial-ob-style';
  style.textContent = `
    #arial-ob-backdrop {
      position: fixed; inset: 0; z-index: 99990;
      background: radial-gradient(circle at 50% 25%, rgba(0, 229, 255, 0.14), rgba(2, 6, 10, 0.96) 65%);
      backdrop-filter: blur(18px);
      display: flex; align-items: center; justify-content: center;
      padding: 20px; font-family: Inter, system-ui, -apple-system, sans-serif; color: #f8fafc;
    }
    #arial-ob-card {
      width: 100%; max-width: 600px; border-radius: 22px;
      background: rgba(9, 14, 22, 0.92);
      border: 1px solid rgba(0, 229, 255, 0.24);
      box-shadow: 0 32px 90px rgba(0, 0, 0, 0.72), 0 0 42px rgba(0, 229, 255, 0.08);
      padding: 28px; display: flex; flex-direction: column; gap: 20px;
    }
    .arial-ob-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .arial-ob-badge {
      font-size: 11px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase;
      color: #00e5ff; background: rgba(0, 229, 255, 0.1); border: 1px solid rgba(0, 229, 255, 0.25);
      padding: 5px 10px; border-radius: 999px;
    }
    .arial-ob-skip {
      background: transparent; border: none; color: rgba(255,255,255,0.55); font-size: 13px;
      cursor: pointer; padding: 6px 10px; border-radius: 8px;
    }
    .arial-ob-skip:hover { color: #fff; background: rgba(255,255,255,0.06); }
    .arial-ob-title { font-size: 24px; font-weight: 700; letter-spacing: -0.02em; margin: 0; }
    .arial-ob-sub { font-size: 14px; color: rgba(255,255,255,0.68); margin: 6px 0 0; line-height: 1.5; }
    .arial-ob-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .arial-ob-stat {
      background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08);
      border-radius: 12px; padding: 10px 12px;
    }
    .arial-ob-stat-k { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: rgba(255,255,255,0.48); }
    .arial-ob-stat-v { font-size: 13.5px; font-weight: 600; color: #e2e8f0; margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .arial-ob-input {
      width: 100%; box-sizing: border-box; height: 44px; padding: 0 14px; border-radius: 12px;
      background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.14);
      color: #fff; font-size: 14px; outline: none;
    }
    .arial-ob-input:focus { border-color: #00e5ff; box-shadow: 0 0 0 3px rgba(0, 229, 255, 0.14); }
    .arial-ob-choice {
      text-align: left; padding: 12px 14px; border-radius: 14px; cursor: pointer;
      background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.1);
      color: #fff; transition: border-color 140ms, background 140ms;
    }
    .arial-ob-choice[data-active="true"] {
      background: rgba(0, 229, 255, 0.11); border-color: rgba(0, 229, 255, 0.65);
    }
    .arial-ob-choice-t { font-size: 14px; font-weight: 600; }
    .arial-ob-choice-d { font-size: 12px; color: rgba(255,255,255,0.6); margin-top: 3px; }
    .arial-ob-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 4px; }
    .arial-ob-dots { display: flex; gap: 6px; }
    .arial-ob-dot { width: 8px; height: 8px; border-radius: 999px; background: rgba(255,255,255,0.18); }
    .arial-ob-dot[data-active="true"] { width: 22px; background: #00e5ff; }
    .arial-ob-btn {
      height: 40px; padding: 0 18px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.14);
      background: rgba(255,255,255,0.06); color: #fff; font-size: 13.5px; font-weight: 600; cursor: pointer;
    }
    .arial-ob-btn-primary {
      background: #00e5ff; color: #02060a; border-color: #00e5ff;
    }
    .arial-ob-btn-primary:hover { filter: brightness(1.08); }
    .arial-ob-link { color: #00e5ff; font-size: 12.5px; cursor: pointer; background: none; border: none; padding: 0; text-decoration: underline; }
    .arial-ob-msg { font-size: 12.5px; color: #67e8f9; min-height: 18px; }
  `;
  document.head.appendChild(style);
}

async function openArialOnboarding() {
  if (document.getElementById('arial-ob-backdrop')) return;
  injectStyles();

  const api = window.electronAPI;
  let step = 0;
  let userName = localStorage.getItem(NAME_KEY) || '';
  if (userName === 'User') userName = '';
  let selectedChar = localStorage.getItem('STONIC_ACTIVE_CHARACTER_ID') || 'female_assistant';
  let scan = null;
  let geminiSet = false;
  let orSet = false;

  try {
    if (api?.invoke) {
      const [scanRes, gRes, oRes, charRes] = await Promise.all([
        api.invoke('onboarding:machine-scan').catch(() => null),
        api.invoke('get-gemini-token').catch(() => null),
        api.invoke('get-openrouter-token').catch(() => null),
        api.invoke('get-active-character').catch(() => null),
      ]);
      if (scanRes?.ok) scan = scanRes;
      geminiSet = Boolean(gRes?.saved || gRes?.hasKey);
      orSet = Boolean(oRes?.saved || oRes?.hasKey);
      if (charRes?.characterId) selectedChar = charRes.characterId;
    }
  } catch {}

  const backdrop = document.createElement('div');
  backdrop.id = 'arial-ob-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-label', 'ARIAL OS Gen 1 Onboarding');

  const card = document.createElement('div');
  card.id = 'arial-ob-card';
  backdrop.appendChild(card);
  document.body.appendChild(backdrop);

  const finish = () => {
    try { localStorage.setItem(ONBOARDING_KEY, 'true'); } catch {}
    backdrop.remove();
  };

  function render() {
    card.innerHTML = '';

    const top = document.createElement('div');
    top.className = 'arial-ob-top';
    top.innerHTML = `<span class="arial-ob-badge">ARIAL OS Gen 1 · Setup ${step + 1} / 4</span>`;
    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'arial-ob-skip';
    skipBtn.textContent = 'Skip setup';
    skipBtn.onclick = finish;
    top.appendChild(skipBtn);
    card.appendChild(top);

    const body = document.createElement('div');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '14px';

    if (step === 0) {
      const primDisp = scan?.displays?.find((d) => d.primary) || scan?.displays?.[0];
      body.innerHTML = `
        <div>
          <h2 class="arial-ob-title">Welcome to ARIAL</h2>
          <p class="arial-ob-sub">Your 100% free desktop AI companion with voice, PC automation, and mobile remote control.</p>
        </div>
        <div class="arial-ob-grid">
          <div class="arial-ob-stat"><div class="arial-ob-stat-k">Processor</div><div class="arial-ob-stat-v">${scan?.cpu || 'Ready'} (${scan?.threads || '?'} threads)</div></div>
          <div class="arial-ob-stat"><div class="arial-ob-stat-k">Memory</div><div class="arial-ob-stat-v">${scan?.memoryGb ? scan.memoryGb + ' GB RAM' : 'Detected'}</div></div>
          <div class="arial-ob-stat"><div class="arial-ob-stat-k">System</div><div class="arial-ob-stat-v">${scan?.osName || 'Windows'}</div></div>
          <div class="arial-ob-stat"><div class="arial-ob-stat-k">Display</div><div class="arial-ob-stat-v">${primDisp ? `${primDisp.width}×${primDisp.height} (${primDisp.scale}%)` : 'Ready'}</div></div>
        </div>
        <div>
          <label style="display:block;font-size:12px;color:rgba(255,255,255,0.65);margin-bottom:6px">What should ARIAL call you?</label>
          <input id="arial-ob-name" class="arial-ob-input" placeholder="Your name (optional)" value="${userName.replace(/"/g, '&quot;')}" />
        </div>
      `;
    } else if (step === 1) {
      body.innerHTML = `
        <div>
          <h2 class="arial-ob-title">Choose Your Companion</h2>
          <p class="arial-ob-sub">Pick a personality and voice profile. You can switch anytime from the Character menu.</p>
        </div>
      `;
      const grid = document.createElement('div');
      grid.className = 'arial-ob-grid';
      CHARACTERS.forEach((c) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'arial-ob-choice';
        btn.dataset.active = String(selectedChar === c.id);
        btn.innerHTML = `<div class="arial-ob-choice-t">${c.name}</div><div class="arial-ob-choice-d">${c.desc}</div>`;
        btn.onclick = async () => {
          selectedChar = c.id;
          try {
            localStorage.setItem('STONIC_ACTIVE_CHARACTER_ID', c.id);
            await api?.invoke?.('save-active-character', { characterId: c.id });
          } catch {}
          render();
        };
        grid.appendChild(btn);
      });
      body.appendChild(grid);
    } else if (step === 2) {
      body.innerHTML = `
        <div>
          <h2 class="arial-ob-title">Connect Your Free AI Key</h2>
          <p class="arial-ob-sub">ARIAL runs 100% free on your own keys stored encrypted on this PC. A free Google Gemini key powers voice, vision, chat, and PC tasks.</p>
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <span style="font-size:12px;color:rgba(255,255,255,0.75)">Google Gemini API Key ${geminiSet ? '<strong style="color:#34d399">· Connected</strong>' : ''}</span>
            <button type="button" id="arial-ob-get-gem" class="arial-ob-link">Get Free Key (AI Studio)</button>
          </div>
          <input id="arial-ob-gemini" type="password" class="arial-ob-input" placeholder="${geminiSet ? 'Saved (paste new key to replace)' : 'Paste AIza... key'}" />
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <span style="font-size:12px;color:rgba(255,255,255,0.75)">OpenRouter API Key (Optional) ${orSet ? '<strong style="color:#34d399">· Connected</strong>' : ''}</span>
          </div>
          <input id="arial-ob-or" type="password" class="arial-ob-input" placeholder="${orSet ? 'Saved (paste new key to replace)' : 'Paste sk-or-... key (optional)'}" />
        </div>
        <div id="arial-ob-key-msg" class="arial-ob-msg"></div>
      `;
    } else {
      body.innerHTML = `
        <div>
          <h2 class="arial-ob-title">ARIAL Remote Ready</h2>
          <p class="arial-ob-sub">Control your PC, talk on voice calls, share camera photos, and sync To-dos & Notes from any phone at your permanent free URL:</p>
        </div>
        <div class="arial-ob-stat">
          <div class="arial-ob-stat-k">Permanent ARIAL Remote App</div>
          <div class="arial-ob-stat-v" style="color:#00e5ff">https://arial-remote.alfaazkhan3617.workers.dev</div>
        </div>
        <p class="arial-ob-sub" style="margin-top:0">Open <strong>Settings → ARIAL Remote</strong> anytime to scan your pairing QR code.</p>
      `;
    }
    card.appendChild(body);

    const getGemBtn = body.querySelector('#arial-ob-get-gem');
    if (getGemBtn) {
      getGemBtn.onclick = () => api?.invoke?.('open-external-link', 'https://aistudio.google.com/apikey');
    }

    const foot = document.createElement('div');
    foot.className = 'arial-ob-foot';

    const dots = document.createElement('div');
    dots.className = 'arial-ob-dots';
    for (let i = 0; i < 4; i++) {
      const d = document.createElement('span');
      d.className = 'arial-ob-dot';
      d.dataset.active = String(i === step);
      dots.appendChild(d);
    }

    const btns = document.createElement('div');
    btns.style.display = 'flex';
    btns.style.gap = '10px';
    if (step > 0) {
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'arial-ob-btn';
      back.textContent = 'Back';
      back.onclick = () => { step -= 1; render(); };
      btns.appendChild(back);
    }

    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'arial-ob-btn arial-ob-btn-primary';
    next.textContent = step === 3 ? 'Launch ARIAL' : 'Continue';
    next.onclick = async () => {
      if (step === 0) {
        const val = body.querySelector('#arial-ob-name')?.value?.trim() || '';
        userName = val;
        if (val) {
          try {
            localStorage.setItem(NAME_KEY, val);
            const curProf = await api?.invoke?.('load-user-profile').catch(() => null);
            await api?.invoke?.('save-user-profile', { ...(curProf || {}), name: val });
          } catch {}
        }
      } else if (step === 2) {
        const gemVal = body.querySelector('#arial-ob-gemini')?.value?.trim() || '';
        const orVal = body.querySelector('#arial-ob-or')?.value?.trim() || '';
        const msgEl = body.querySelector('#arial-ob-key-msg');
        try {
          if (gemVal) {
            await api?.invoke?.('save-gemini-token', gemVal);
            geminiSet = true;
          }
          if (orVal) {
            await api?.invoke?.('save-openrouter-token', orVal);
            orSet = true;
          }
          if ((gemVal || orVal) && msgEl) msgEl.textContent = 'Keys encrypted and saved locally.';
        } catch (err) {
          if (msgEl) msgEl.textContent = err?.message || 'Could not save key.';
          return;
        }
      } else if (step === 3) {
        try { await api?.invoke?.('remote:cloud-set-enabled', true); } catch {}
        finish();
        return;
      }
      step += 1;
      render();
    };
    btns.appendChild(next);

    foot.appendChild(dots);
    foot.appendChild(btns);
    card.appendChild(foot);
  }

  render();
}

window.openArialOnboarding = openArialOnboarding;

if (typeof window !== 'undefined' && !localStorage.getItem(ONBOARDING_KEY)) {
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', () => setTimeout(openArialOnboarding, 600));
  } else {
    setTimeout(openArialOnboarding, 600);
  }
}
