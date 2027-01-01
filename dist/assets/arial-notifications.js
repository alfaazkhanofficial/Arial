(function () {
  const api = window.electronAPI;
  if (!api || typeof api.invoke !== 'function') return;

  const TYPE_META = [
    { key: 'task_finished', label: 'Task finished', hint: 'Desktop agent & workflow completions' },
    { key: 'task_failed', label: 'Task failed', hint: 'Failures and interrupted runs' },
    { key: 'approval_needed', label: 'Approvals', hint: 'Actions waiting for confirmation' },
    { key: 'reminder', label: 'PC routines', hint: 'Scheduled PC automation runs' },
    { key: 'pc_alert', label: 'PC alerts', hint: 'Battery & hardware state alerts' },
  ];

  let notifState = null;
  let busy = false;
  let statusNotice = '';
  let statusIsError = false;

  async function loadState() {
    try {
      const res = await api.invoke('remote:notifications-get-state');
      if (res?.ok && res.state) {
        notifState = res.state;
        statusNotice = '';
        statusIsError = false;
      } else if (res?.error) {
        statusNotice = res.error;
        statusIsError = true;
      }
    } catch (err) {
      statusNotice = err?.message || 'Unable to load notification status.';
      statusIsError = true;
    }
    renderIfOpen();
  }

  async function setPrefs(patch) {
    if (busy) return;
    busy = true;
    statusNotice = '';
    statusIsError = false;
    renderIfOpen();
    try {
      const res = await api.invoke('remote:notifications-set-prefs', patch);
      if (res?.ok && res.state) {
        notifState = res.state;
      } else {
        statusNotice = res?.error || 'Could not save notification setting.';
        statusIsError = true;
      }
    } catch (err) {
      statusNotice = err?.message || 'Failed to update preferences.';
      statusIsError = true;
    } finally {
      busy = false;
      renderIfOpen();
    }
  }

  async function sendTest() {
    if (busy) return;
    busy = true;
    statusNotice = '';
    statusIsError = false;
    renderIfOpen();
    try {
      const res = await api.invoke('remote:notifications-send-test');
      if (res?.ok) {
        statusIsError = false;
        statusNotice = !res.relayConnected
          ? 'Relay offline — queued on PC for automatic retry.'
          : 'Test event dispatched to Cloudflare relay.';
      } else {
        statusIsError = true;
        statusNotice = res?.error || 'Could not send test notification.';
      }
      await loadState();
    } catch (err) {
      statusIsError = true;
      statusNotice = err?.message || 'Failed to dispatch test notification.';
    } finally {
      busy = false;
      renderIfOpen();
    }
  }

  async function flushQueue() {
    if (busy) return;
    busy = true;
    renderIfOpen();
    try {
      const res = await api.invoke('remote:notifications-flush');
      if (res?.ok && res.state) {
        notifState = res.state;
        statusIsError = false;
        statusNotice = res.flushed > 0 ? `Flushed ${res.flushed} queued event(s).` : 'Queue checked.';
      }
    } catch (err) {
      statusIsError = true;
      statusNotice = err?.message || 'Flush failed.';
    } finally {
      busy = false;
      renderIfOpen();
    }
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function renderPanel(container) {
    let section = document.getElementById('arial-pc-notifications-panel');
    if (!section) {
      section = el('section', 'mt-6 rounded-2xl border border-white/10 bg-black/20 p-6 space-y-4');
      section.id = 'arial-pc-notifications-panel';
      container.appendChild(section);
    }

    section.textContent = '';

    const st = notifState;
    const header = el('div', 'flex flex-wrap items-center justify-between gap-3');
    const titleWrap = el('div', 'min-w-0');
    titleWrap.appendChild(el('h4', 'text-sm font-medium text-white/90', 'Phone Push Notifications'));
    titleWrap.appendChild(
      el(
        'p',
        'text-xs text-white/50',
        'Send PC task, approval, and alert pushes to paired phones even when the phone app is closed.'
      )
    );
    header.appendChild(titleWrap);

    const pill = el('span', 'inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/80');
    const dot = el(
      'span',
      'inline-block h-2 w-2 rounded-full ' + (st?.relayConnected ? 'bg-emerald-400' : 'bg-white/40')
    );
    pill.appendChild(dot);
    pill.appendChild(
      document.createTextNode(
        !st
          ? 'Loading…'
          : !st.remoteEnabled
          ? 'Remote Off'
          : st.pairedDevicesCount === 0
          ? 'No Paired Phone'
          : st.relayConnected
          ? `Relay Ready (${st.pairedDevicesCount})`
          : `Relay Offline • ${st.queueLength} Queued`
      )
    );
    header.appendChild(pill);
    section.appendChild(header);

    if (!st) {
      section.appendChild(el('p', 'text-xs text-white/50', statusNotice || 'Loading desktop notification status…'));
      return;
    }

    const masterRow = el('div', 'flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-black/30 px-4 py-3');
    const masterInfo = el('div', 'min-w-0');
    masterInfo.appendChild(el('div', 'text-sm font-medium text-white/90', 'PC Push Alerts'));
    masterInfo.appendChild(
      el(
        'div',
        'text-xs text-white/50',
        st.enabled
          ? `Enabled • ${st.queueLength} queued offline event${st.queueLength === 1 ? '' : 's'}`
          : 'Paused on this PC (Worker phone reminders still fire independently).'
      )
    );
    masterRow.appendChild(masterInfo);

    const masterBtn = el(
      'button',
      st.enabled
        ? 'inline-flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2 text-xs font-medium text-emerald-300 cursor-pointer disabled:opacity-40'
        : 'inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-xs font-medium text-white/80 hover:bg-white/10 cursor-pointer disabled:opacity-40',
      st.enabled ? 'Enabled' : 'Disabled'
    );
    masterBtn.type = 'button';
    masterBtn.disabled = busy;
    masterBtn.onclick = () => setPrefs({ enabled: !st.enabled });
    masterRow.appendChild(masterBtn);
    section.appendChild(masterRow);

    const grid = el('div', 'grid grid-cols-2 gap-2');
    for (const meta of TYPE_META) {
      const active = Boolean(st.types?.[meta.key]);
      const btn = el(
        'button',
        active
          ? 'flex items-center justify-between gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-300 cursor-pointer disabled:opacity-40'
          : 'flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs font-medium text-white/60 hover:bg-white/10 cursor-pointer disabled:opacity-40'
      );
      btn.type = 'button';
      btn.disabled = busy || !st.enabled;
      const textWrap = el('span', 'truncate', meta.label);
      const stateTag = el('span', 'font-mono uppercase', active ? 'ON' : 'OFF');
      btn.title = meta.hint;
      btn.appendChild(textWrap);
      btn.appendChild(stateTag);
      btn.onclick = () => setPrefs({ types: { [meta.key]: !active } });
      grid.appendChild(btn);
    }
    section.appendChild(grid);

    const actions = el('div', 'flex flex-wrap items-center gap-2 pt-4 border-t border-white/5');
    const testBtn = el(
      'button',
      'inline-flex items-center gap-2 rounded-xl border border-cyan-400/30 bg-white/10 px-4 py-2 text-xs font-medium text-cyan-300 hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40',
      busy ? 'Sending…' : 'Send PC Test Notification'
    );
    testBtn.type = 'button';
    testBtn.disabled = busy;
    testBtn.onclick = () => sendTest();
    actions.appendChild(testBtn);

    if (st.queueLength > 0) {
      const flushBtn = el(
        'button',
        'inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-white/80 hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40',
        `Retry Queued (${st.queueLength})`
      );
      flushBtn.type = 'button';
      flushBtn.disabled = busy || !st.relayConnected;
      flushBtn.onclick = () => flushQueue();
      actions.appendChild(flushBtn);
    }
    section.appendChild(actions);

    if (statusNotice) {
      section.appendChild(
        el('p', 'text-xs ' + (statusIsError ? 'text-amber-300' : 'text-emerald-300'), statusNotice)
      );
    }

    const recentWrap = el('div', 'space-y-2 pt-4 border-t border-white/5');
    recentWrap.appendChild(el('div', 'text-xs font-mono uppercase tracking-wider text-white/50', 'Recent Dispatched Pushes'));
    const recent = Array.isArray(st.recent) ? st.recent.slice(0, 5) : [];
    if (recent.length === 0) {
      recentWrap.appendChild(el('p', 'text-xs text-white/40', 'No PC notifications sent yet.'));
    } else {
      for (const item of recent) {
        const row = el('div', 'flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-black/30 px-3 py-2');
        const left = el('div', 'min-w-0');
        left.appendChild(el('div', 'truncate text-xs font-medium text-white/90', item.title || item.eventType));
        left.appendChild(el('div', 'truncate text-xs text-white/50', item.body || ''));
        row.appendChild(left);
        const deliv = item.duplicate
          ? 'Deduped'
          : `${Number(item.deliveredCount || 0)} phone(s)`;
        row.appendChild(el('span', 'text-xs font-mono text-white/50 shrink-0', deliv));
        recentWrap.appendChild(row);
      }
    }
    section.appendChild(recentWrap);
  }

  function findRemoteTabParent() {
    const grid = document.querySelector('.sr-grid');
    if (grid && grid.parentElement) return grid.parentElement;
    return null;
  }

  function renderIfOpen() {
    const parent = findRemoteTabParent();
    if (!parent) return;
    renderPanel(parent);
  }

  if (typeof api.on === 'function') {
    api.on('remote:notifications-state', (st) => {
      if (st && typeof st === 'object') {
        notifState = st;
        renderIfOpen();
      }
    });
    api.on('remote:cloud-status', () => {
      loadState();
    });
  }

  loadState();
  const obs = new MutationObserver(() => {
    const parent = findRemoteTabParent();
    if (parent && !document.getElementById('arial-pc-notifications-panel')) {
      renderPanel(parent);
      if (!notifState) loadState();
    }
  });
  obs.observe(document.body, { childList: true, subtree: true });
})();
