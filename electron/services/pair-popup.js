'use strict';

/**
 * Renders or removes a global, ARIAL-themed glassmorphic pairing approval popup
 * inside the main Electron BrowserWindow whenever a phone requests pairing.
 */
function syncPairingPopupCard(mainWindow, pendingPair) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const wc = mainWindow.webContents;
  if (!wc || wc.isDestroyed()) return;

  if (!pendingPair || !pendingPair.sasCode) {
    wc.executeJavaScript(`(() => {
      const el = document.getElementById('arial-pair-popup-backdrop');
      if (el) el.remove();
    })();`).catch(() => {});
    return;
  }

  try {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  } catch {}

  const payloadJson = JSON.stringify({
    name: String(pendingPair.name || 'Phone'),
    sasCode: String(pendingPair.sasCode || ''),
  });

  wc.executeJavaScript(`(() => {
    const data = ${payloadJson};
    const existing = document.getElementById('arial-pair-popup-backdrop');
    if (existing) existing.remove();

    if (!document.getElementById('arial-pair-popup-style')) {
      const style = document.createElement('style');
      style.id = 'arial-pair-popup-style';
      style.textContent = \`
        @keyframes arialPairIn {
          from { opacity: 0; transform: translateY(10px) scale(0.97); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        #arial-pair-popup-backdrop {
          position: fixed;
          inset: 0;
          z-index: 99999;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          background: rgba(2, 6, 10, 0.72);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        }
        .arial-pair-card {
          position: relative;
          width: 100%;
          max-width: 400px;
          border-radius: 22px;
          padding: 24px;
          background: linear-gradient(180deg, rgba(14, 22, 30, 0.96) 0%, rgba(7, 11, 16, 0.98) 100%);
          border: 1px solid rgba(0, 229, 255, 0.24);
          box-shadow: 0 28px 70px rgba(0, 0, 0, 0.75), 0 0 40px rgba(0, 229, 255, 0.08);
          color: #ffffff;
          animation: arialPairIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) forwards;
          overflow: hidden;
        }
        .arial-pair-card::before {
          content: "";
          position: absolute;
          top: 0; left: 12%; right: 12%; height: 1px;
          background: linear-gradient(90deg, transparent, rgba(0, 229, 255, 0.65), transparent);
        }
        .arial-pair-head {
          display: flex;
          align-items: center;
          gap: 14px;
        }
        .arial-pair-icon {
          width: 44px;
          height: 44px;
          border-radius: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(0, 229, 255, 0.1);
          border: 1px solid rgba(0, 229, 255, 0.28);
          color: #00e5ff;
          flex-shrink: 0;
        }
        .arial-pair-kicker {
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.14em;
          text-transform: uppercase;
          color: #00e5ff;
          margin: 0 0 3px 0;
        }
        .arial-pair-title {
          font-size: 18px;
          font-weight: 600;
          color: #ffffff;
          margin: 0;
          line-height: 1.25;
        }
        .arial-pair-sub {
          margin: 14px 0 0 0;
          font-size: 13.5px;
          line-height: 1.5;
          color: rgba(255, 255, 255, 0.68);
        }
        .arial-pair-device {
          color: #ffffff;
          font-weight: 600;
        }
        .arial-pair-code-box {
          margin: 18px 0;
          padding: 16px 14px;
          border-radius: 16px;
          background: rgba(0, 0, 0, 0.42);
          border: 1px solid rgba(255, 255, 255, 0.08);
          text-align: center;
        }
        .arial-pair-code-label {
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: rgba(255, 255, 255, 0.45);
          margin-bottom: 6px;
        }
        .arial-pair-code {
          font-family: "JetBrains Mono", Consolas, monospace;
          font-size: 32px;
          font-weight: 700;
          letter-spacing: 0.28em;
          padding-left: 0.28em;
          color: #00e5ff;
          text-shadow: 0 0 18px rgba(0, 229, 255, 0.35);
        }
        .arial-pair-actions {
          display: flex;
          gap: 10px;
          margin-top: 6px;
        }
        .arial-pair-btn {
          flex: 1;
          height: 44px;
          border-radius: 9999px;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          border: 1px solid transparent;
          transition: transform 0.12s ease, background-color 0.15s ease, opacity 0.15s ease;
        }
        .arial-pair-btn:active { transform: scale(0.98); }
        .arial-pair-btn:disabled { opacity: 0.55; cursor: wait; }
        .arial-pair-btn-decline {
          background: rgba(255, 255, 255, 0.06);
          border-color: rgba(255, 255, 255, 0.12);
          color: rgba(255, 255, 255, 0.85);
        }
        .arial-pair-btn-decline:hover { background: rgba(255, 255, 255, 0.11); }
        .arial-pair-btn-approve {
          background: #e6f8fc;
          color: #06141a;
          box-shadow: 0 8px 24px rgba(0, 229, 255, 0.22);
        }
        .arial-pair-btn-approve:hover { background: #ffffff; }
      \`;
      document.head.appendChild(style);
    }

    const backdrop = document.createElement('div');
    backdrop.id = 'arial-pair-popup-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Approve ARIAL Remote pairing');

    const card = document.createElement('div');
    card.className = 'arial-pair-card';

    const head = document.createElement('div');
    head.className = 'arial-pair-head';
    head.innerHTML = \`
      <div class="arial-pair-icon">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect width="14" height="20" x="5" y="2" rx="2" ry="2"></rect>
          <path d="M12 18h.01"></path>
        </svg>
      </div>
      <div>
        <p class="arial-pair-kicker">ARIAL Remote</p>
        <h3 class="arial-pair-title">Approve phone pairing?</h3>
      </div>
    \`;

    const sub = document.createElement('p');
    sub.className = 'arial-pair-sub';
    const devSpan = document.createElement('span');
    devSpan.className = 'arial-pair-device';
    devSpan.textContent = data.name;
    sub.appendChild(devSpan);
    sub.appendChild(document.createTextNode(' wants to connect to ARIAL on this PC. Confirm this code matches your phone.'));

    const codeBox = document.createElement('div');
    codeBox.className = 'arial-pair-code-box';
    const codeLabel = document.createElement('div');
    codeLabel.className = 'arial-pair-code-label';
    codeLabel.textContent = '6-digit verification code';
    const codeVal = document.createElement('div');
    codeVal.className = 'arial-pair-code';
    codeVal.textContent = data.sasCode;
    codeBox.appendChild(codeLabel);
    codeBox.appendChild(codeVal);

    const actions = document.createElement('div');
    actions.className = 'arial-pair-actions';
    const declineBtn = document.createElement('button');
    declineBtn.type = 'button';
    declineBtn.className = 'arial-pair-btn arial-pair-btn-decline';
    declineBtn.textContent = 'Decline';

    const approveBtn = document.createElement('button');
    approveBtn.type = 'button';
    approveBtn.className = 'arial-pair-btn arial-pair-btn-approve';
    approveBtn.textContent = 'Approve';

    const resolve = async (approved) => {
      declineBtn.disabled = true;
      approveBtn.disabled = true;
      approveBtn.textContent = approved ? 'Approving…' : 'Declining…';
      try {
        if (window.electronAPI && typeof window.electronAPI.invoke === 'function') {
          await window.electronAPI.invoke('remote:cloud-resolve-pairing', Boolean(approved));
        }
      } catch (err) {
        console.error('[ARIAL Remote] pairing resolve error:', err);
      }
      try { backdrop.remove(); } catch {}
    };

    declineBtn.addEventListener('click', () => resolve(false));
    approveBtn.addEventListener('click', () => resolve(true));

    actions.appendChild(declineBtn);
    actions.appendChild(approveBtn);

    card.appendChild(head);
    card.appendChild(sub);
    card.appendChild(codeBox);
    card.appendChild(actions);
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);
  })();`).catch(() => {});
}

module.exports = { syncPairingPopupCard };
