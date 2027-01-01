'use strict';

const { ipcMain } = require('electron');
const QRCode = require('qrcode');

async function buildRemoteUiStatus(srv, explicitPairing = null) {
  if (!srv) {
    return {
      ok: false,
      running: false,
      phoneConnected: false,
      pairing: null,
      devices: [],
      error: 'Remote server not started.',
    };
  }
  const status = srv.getStatus();
  const pairing = explicitPairing || (status.running ? srv.getPairingInfo() : null);
  let qrSvg = '';
  let qrDataUrl = null;
  if (pairing?.qrUrl) {
    try {
      qrSvg = await QRCode.toString(pairing.qrUrl, { type: 'svg', margin: 1, width: 160 });
    } catch (_) {}
    try {
      qrDataUrl = await QRCode.toDataURL(pairing.qrUrl, { margin: 1, width: 220 });
    } catch (_) {}
  }
  return {
    ok: true,
    running: status.running,
    port: status.port,
    phoneConnected: status.connectedCount > 0,
    connectedCount: status.connectedCount,
    devices: status.devices || [],
    pairing: pairing ? {
      qrSvg,
      qrDataUrl,
      manualCode: pairing.pairingCode,
      qrUrl: pairing.qrUrl,
      baseUrl: pairing.baseUrl,
      lanAvailable: Array.isArray(pairing.lanAddresses) && pairing.lanAddresses.length > 0,
      expiresAt: pairing.expiresAt,
    } : null,
    baseUrl: pairing?.baseUrl || null,
    qrUrl: pairing?.qrUrl || null,
    pairingCode: pairing?.pairingCode || null,
    qrDataUrl,
  };
}

function registerRemoteHandlers({ getRemoteServer, getRemoteCoordinator } = {}) {
  const safeHandle = (channel, handler) => {
    try { ipcMain.removeHandler(channel); } catch (_) {}
    ipcMain.handle(channel, handler);
  };

  safeHandle('remote:get-status', async () => {
    return await buildRemoteUiStatus(getRemoteServer());
  });

  safeHandle('remote:create-pairing', async () => {
    const srv = getRemoteServer();
    if (!srv) return { ok: false, running: false, error: 'Remote server not started.' };
    const info = srv.createPairingSession();
    return await buildRemoteUiStatus(srv, info);
  });

  safeHandle('remote:revoke-device', async (_event, deviceId) => {
    const srv = getRemoteServer();
    if (!srv) return { ok: false, error: 'Remote server not started.' };
    const ok = srv.revokeDevice(deviceId);
    const status = await buildRemoteUiStatus(srv);
    return { ok, status };
  });

  safeHandle('remote:revoke-all', async () => {
    const srv = getRemoteServer();
    if (!srv) return { ok: false, error: 'Remote server not started.' };
    const revoked = srv.revokeAll();
    const status = await buildRemoteUiStatus(srv);
    return { ok: true, revoked, status };
  });

  safeHandle('remote:set-mode', async (_event, mode) => {
    const srv = getRemoteServer();
    if (!srv) return { ok: false, mode: 'new' };
    return { ok: true, mode: srv.setVoiceMode(mode) };
  });

  safeHandle('remote:pc-delta', async (_event, payload) => {
    const srv = getRemoteServer();
    if (!srv) return { ok: false };
    return srv.deliverPcDelta(payload);
  });

  safeHandle('remote:pc-response', async (_event, payload) => {
    const srv = getRemoteServer();
    if (!srv) return { ok: false };
    return await srv.deliverPcResponse(payload);
  });

  safeHandle('remote:set-character', async (_event, payload) => {
    const srv = getRemoteServer();
    if (!srv) return { ok: false };
    return { ok: true, character: srv.syncCharacter(payload || {}) };
  });

  async function buildCloudStatus(coord, explicitPairing = null) {
    if (!coord) {
      return { ok: false, enabled: false, relayConnected: false, devices: [], pairing: null, pendingPair: null };
    }
    const id = coord.identity.getOrCreate();
    let qrSvg = '';
    if (explicitPairing?.qrUrl) {
      try { qrSvg = await QRCode.toString(explicitPairing.qrUrl, { type: 'svg', margin: 1, width: 160 }); } catch {}
    }
    return {
      ok: true,
      enabled: coord.pairing.isRemoteEnabled(),
      relayConnected: Boolean(coord.relay?.connected),
      relayUrl: coord.relay?.relayUrl || '',
      fixedUrl: coord.pairing?.remoteHost || '',
      pcId: id.pcId,
      inboxDir: coord.inbox?.inboxDir || '',
      devices: coord.pairing.listDevices(),
      pendingPair: coord.pairing.activeSession?.pendingRequest || null,
      pairing: explicitPairing ? { ...explicitPairing, qrSvg, lanAvailable: true } : null,
    };
  }

  safeHandle('remote:cloud-get-status', async () => buildCloudStatus(getRemoteCoordinator?.()));

  safeHandle('remote:cloud-set-enabled', async (_event, enabled) => {
    const coord = getRemoteCoordinator?.();
    if (!coord) return { ok: false };
    coord.setRemoteEnabled(Boolean(enabled));
    return await buildCloudStatus(coord);
  });

  safeHandle('remote:cloud-create-pairing', async (_event, opts = {}) => {
    const coord = getRemoteCoordinator?.();
    if (!coord) return { ok: false };
    if (!coord.pairing.isRemoteEnabled()) coord.setRemoteEnabled(true);
    if (typeof coord.ensureRelayStarted === 'function') await coord.ensureRelayStarted();
    const session = coord.pairing.createPairingSession({ force: Boolean(opts?.force) });
    if (!coord.relay?.connected && coord.relay?.relayUrl) {
      coord.relay.stopped = false;
      coord.relay._connect?.();
      await new Promise((resolve) => {
        if (coord.relay.connected) return resolve();
        const timer = setTimeout(resolve, 5000);
        const onStatus = (st) => {
          if (st?.connected) {
            clearTimeout(timer);
            coord.relay.removeListener('status', onStatus);
            resolve();
          }
        };
        coord.relay.on('status', onStatus);
      });
    }
    coord.relay?.send?.({
      type: 'pair.open',
      pcId: session.pcId,
      pcPublicKey: coord.identity.getOrCreate().publicKeySpki,
      ttlMs: Math.max(5000, session.expiresAt - Date.now()),
    });
    return await buildCloudStatus(coord, session);
  });

  safeHandle('remote:cloud-resolve-pairing', async (_event, approved) => {
    const coord = getRemoteCoordinator?.();
    if (!coord) return { ok: false };
    const res = coord.pairing.resolvePairing(Boolean(approved));
    if (res.ok) {
      const payload = {
        type: 'pair.result',
        approved: Boolean(res.approved),
        deviceId: res.deviceId,
        publicKey: res.publicKey,
        name: res.name,
        pcName: coord.pairing?.state?.pcName || 'ARIAL — Windows',
      };
      if (!coord.relay?.connected && coord.relay?.relayUrl) {
        coord.relay.stopped = false;
        coord.relay._connect?.();
        await new Promise((resolve) => {
          if (coord.relay.connected) return resolve();
          const timer = setTimeout(resolve, 4000);
          const onSt = (st) => {
            if (st?.connected) {
              clearTimeout(timer);
              coord.relay.removeListener('status', onSt);
              resolve();
            }
          };
          coord.relay.on('status', onSt);
        });
      }
      coord.relay?.send?.(payload);
      try { coord.relay?.emit?.('status', { connected: Boolean(coord.relay?.connected) }); } catch {}
    }
    return { ...res, status: await buildCloudStatus(coord) };
  });

  safeHandle('remote:cloud-rename-device', async (_event, { deviceId, name } = {}) => {
    const coord = getRemoteCoordinator?.();
    if (!coord) return { ok: false };
    const ok = coord.pairing.renameDevice(deviceId, name);
    return { ok, status: await buildCloudStatus(coord) };
  });

  safeHandle('remote:cloud-revoke-device', async (_event, deviceId) => {
    const coord = getRemoteCoordinator?.();
    if (!coord) return { ok: false };
    const ok = coord.pairing.revokeDevice(deviceId);
    coord.relay?.send?.({ type: 'device.revoke', deviceId });
    return { ok, status: await buildCloudStatus(coord) };
  });

  safeHandle('remote:cloud-open-inbox', async () => {
    const coord = getRemoteCoordinator?.();
    if (!coord?.inbox?.inboxDir) return { ok: false };
    const fs = require('fs');
    const { shell } = require('electron');
    fs.mkdirSync(coord.inbox.inboxDir, { recursive: true });
    await shell.openPath(coord.inbox.inboxDir);
    return { ok: true, path: coord.inbox.inboxDir };
  });

  safeHandle('remote:sync-pull', async (_event, sinceRev = 0) => {
    const coord = getRemoteCoordinator?.();
    if (!coord?.sync) return { rev: 0, items: [] };
    return coord.sync.pullSince(sinceRev);
  });

  safeHandle('remote:sync-push', async (_event, items = []) => {
    const coord = getRemoteCoordinator?.();
    if (!coord?.sync) return { rev: 0, items: [] };
    const res = coord.sync.pushItems(Array.isArray(items) ? items : [items], 'pc');
    for (const dev of coord.pairing.listDevices()) {
      coord.sendToDevice(dev.deviceId, 'sync.changed', res);
    }
    try { coord.onSyncChanged?.(res); } catch {}
    return res;
  });

  safeHandle('remote:notifications-get-state', async () => {
    const coord = getRemoteCoordinator?.();
    if (!coord?.notifications) return { ok: false, error: 'Notifications unavailable.' };
    return { ok: true, state: coord.notifications.getUiState() };
  });

  safeHandle('remote:notifications-set-prefs', async (_event, patch = {}) => {
    const coord = getRemoteCoordinator?.();
    if (!coord?.notifications) return { ok: false, error: 'Notifications unavailable.' };
    return { ok: true, state: coord.notifications.setPreferences(patch || {}) };
  });

  safeHandle('remote:notifications-send-test', async () => {
    const coord = getRemoteCoordinator?.();
    if (!coord?.notifications) return { ok: false, error: 'Notifications unavailable.' };
    return coord.notifications.sendTestNotification();
  });

  safeHandle('remote:notifications-flush', async () => {
    const coord = getRemoteCoordinator?.();
    if (!coord?.notifications) return { ok: false, error: 'Notifications unavailable.' };
    const flushed = coord.notifications.flush();
    return { ok: true, flushed, state: coord.notifications.getUiState() };
  });
}

module.exports = { registerRemoteHandlers, buildRemoteUiStatus };
