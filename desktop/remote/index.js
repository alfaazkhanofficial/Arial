'use strict';

const path = require('path');
const { createEnvelope, validateEnvelope, IdempotencyCache, decodeFileChunk } = require('../../packages/protocol/src');
const { PcIdentityStore } = require('./identity');
const { PairingManager } = require('./pairing');
const { RemotePermissionGate } = require('./permissions');
const { RelayClient } = require('./relay-client');
const { WebRtcBridgeWindow } = require('./bridge-window');
const { RemoteChatBridge } = require('./chat-bridge');
const { RemoteVoiceSessionCoordinator } = require('./voice-session');
const { RemoteFileInbox } = require('./file-inbox');
const { RemoteSyncStore } = require('./sync-store');
const { FreeRelayServer } = require('../../services/free-relay/server');
const { FreeTunnelManager } = require('./free-tunnel');
const { RemoteRoutinesStore } = require('./routines-store');
const { DesktopNotificationManager } = require('./notifications');

const DEFAULT_FIXED_RELAY_URL = 'https://arial-remote.alfaazkhan3617.workers.dev';

class ArialRemoteCoordinator {
  constructor({
    userDataDir,
    safeStorage = null,
    BrowserWindow = null,
    ipcMain = null,
    relayUrl = process.env.ARIAL_RELAY_URL || '',
    remoteHost = process.env.ARIAL_REMOTE_HOST || '',
    useFreeRelay = process.env.ARIAL_USE_LOCAL_RELAY === '1',
    freeRelayPort = Number(process.env.ARIAL_FREE_RELAY_PORT || 8787),
    isFaceLocked = () => false,
    runBrain = async ({ text }) => `Echo: ${text}`,
    synthesizeVoice = async () => null,
    onSyncChanged = () => {},
    getCharacters = () => ({ characters: [] }),
    setCharacter = () => ({}),
    setAvatar = () => true,
    isPcVoiceBusy = () => false,
    pausePcVoice = () => ({}),
    restorePcVoice = () => {},
  } = {}) {
    const resolvedRelay = String(relayUrl || (!useFreeRelay ? DEFAULT_FIXED_RELAY_URL : '')).replace(/\/$/, '');
    const resolvedHost = String(remoteHost || resolvedRelay || 'http://127.0.0.1:8787').replace(/\/$/, '');
    this.userDataDir = userDataDir;
    this.useFreeRelay = Boolean(useFreeRelay || !resolvedRelay);
    this.freeRelayPort = freeRelayPort;
    this.freeRelay = null;
    this.freeTunnel = null;
    this.identity = new PcIdentityStore({ userDataDir, safeStorage });
    this.pairing = new PairingManager({ userDataDir, identityStore: this.identity, remoteHost: resolvedHost });
    this.permissions = new RemotePermissionGate({ userDataDir, isFaceLocked });
    this.relay = new RelayClient({ relayUrl: resolvedRelay, identityStore: this.identity, pairingManager: this.pairing });
    this.bridge = new WebRtcBridgeWindow({ BrowserWindow, ipcMain });
    this.dedup = new IdempotencyCache(500);
    this.inbox = new RemoteFileInbox();
    this.sync = new RemoteSyncStore({ dbPath: path.join(userDataDir, 'remote_sync.db') });
    this.voice = new RemoteVoiceSessionCoordinator({ isPcVoiceBusy, pausePcVoice, restorePcVoice });
    this.notifications = new DesktopNotificationManager({
      userDataDir,
      relay: this.relay,
      pairing: this.pairing,
      onStateChange: (st) => {
        try { this.onNotificationStateChanged?.(st); } catch {}
      },
    });
    this.onNotificationStateChanged = null;
    this.permissions.onConfirmCreated = ({ confirmId, deviceId, action, target, risk }) => {
      this.notifications.enqueueEvent({
        eventId: `approval:${confirmId}`,
        eventType: 'approval_needed',
        title: `Approval needed: ${String(action || 'Action').slice(0, 80)}`,
        body: `${String(target || 'Review and confirm in ARIAL Remote').slice(0, 200)}${risk ? ` (${risk})` : ''}`,
        route: `/?page=home&approval=${encodeURIComponent(confirmId)}`,
        tag: `approval:${confirmId}`,
        urgent: true,
        targetDeviceId: deviceId || undefined,
      });
    };
    this.rtcReadyDevices = new Set();
    this.runBrain = runBrain;
    this.synthesizeVoice = synthesizeVoice;
    this.onSyncChanged = onSyncChanged;
    this.getCharacters = getCharacters;
    this.setCharacter = setCharacter;
    this.setAvatar = setAvatar;

    this.chat = new RemoteChatBridge({
      chatsPath: path.join(userDataDir, 'chats.json'),
      runBrain,
      emitToDevice: (deviceId, type, payload) => this.sendToDevice(deviceId, type, payload),
    });
    this.routines = new RemoteRoutinesStore({
      filePath: path.join(userDataDir, 'remote_routines.json'),
      onRunRoutine: async (r) => {
        try {
          const text = await runBrain({ text: `[Routine: ${r.name}]\n${r.prompt}`, attachments: [] });
          if (!text) return;
          this.routines.recordRun(r.id, { status: 'done', text: String(text) });
          const items = this.routines.list();
          for (const dev of this.pairing.listDevices()) {
            this.sendToDevice(dev.deviceId, 'automations.triggered', { id: r.id, name: r.name, text });
            this.sendToDevice(dev.deviceId, 'automations.list', { items });
          }
          this.notifications.enqueueEvent({
            eventId: `routine:${r.id}:${Date.now()}`,
            eventType: 'reminder',
            title: `Routine: ${r.name}`,
            body: String(text).slice(0, 260),
            route: '/?page=routines',
            tag: `routine-${r.id}`,
          });
        } catch (err) {
          this.routines.recordRun(r.id, { status: 'failed', error: String(err?.message || 'Routine execution failed') });
          const items = this.routines.list();
          for (const dev of this.pairing.listDevices()) {
            this.sendToDevice(dev.deviceId, 'automations.list', { items });
          }
          this.notifications.enqueueEvent({
            eventId: `routine-err:${r.id}:${Date.now()}`,
            eventType: 'task_failed',
            title: `Routine failed: ${r.name}`,
            body: String(err?.message || 'Routine execution failed').slice(0, 240),
            route: '/?page=routines',
            tag: `routine-${r.id}`,
            urgent: true,
          });
        }
      },
    });

    this.relay.on('status', (st) => {
      if (!st?.connected) return;
      const sess = this.pairing?.activeSession;
      if (sess && !sess.used && Date.now() < sess.expiresAt) {
        const id = this.identity.getOrCreate();
        this.relay.send({
          type: 'pair.open',
          pcId: id.pcId,
          pcPublicKey: id.publicKeySpki,
          ttlMs: Math.max(5000, sess.expiresAt - Date.now()),
        });
      }
    });
    this.relay.on('pair-request', (req) => this.pairing.verifyPairRequest(req));
    this.relay.on('signal', (msg) => {
      if (!this.pairing.isRemoteEnabled()) return;
      if (msg.type === 'relay.ctrl' && msg.raw) {
        this.handleControlMessage(msg.fromDeviceId, msg.raw);
        return;
      }
      if (msg.type === 'relay.file_chunk' && msg.transferId && msg.data) {
        const res = this.inbox.writeChunk(msg.transferId, Number(msg.seq || 0), Buffer.from(msg.data, 'base64'));
        if (res.ok) this.sendToDevice(msg.fromDeviceId, 'file.ack', { transferId: msg.transferId, seq: Number(msg.seq || 0) });
        else this.sendToDevice(msg.fromDeviceId, 'file.reject', { transferId: msg.transferId, reason: res.reason });
        return;
      }
      this.bridge.sendToBridge('remote-bridge:signal-in', msg);
    });

    if (ipcMain && typeof ipcMain.on === 'function') {
      ipcMain.on('remote-bridge:signal-out', (_ev, msg) => {
        if (!msg?.targetDeviceId) return;
        if (msg.type === 'signal.answer' && msg.sdp) {
          this.relay.sendSignedSdp('signal.answer', msg.targetDeviceId, msg.sdp);
        } else if (msg.type === 'signal.ice' && msg.candidate) {
          this.relay.send({ type: 'signal.ice', targetDeviceId: msg.targetDeviceId, candidate: msg.candidate });
        }
      });
      ipcMain.on('remote-bridge:ctrl-in', (_ev, msg) => {
        if (msg?.deviceId && msg?.raw) this.handleControlMessage(msg.deviceId, msg.raw);
      });
      ipcMain.on('remote-bridge:file-chunk', (_ev, msg) => {
        if (msg?.deviceId && msg?.buffer) this.handleFileChunkFrame(msg.deviceId, Buffer.from(msg.buffer));
      });
      ipcMain.on('remote-bridge:call-state', (_ev, msg) => {
        if (!msg?.deviceId) return;
        if (msg.ctrlReady === true) this.rtcReadyDevices.add(msg.deviceId);
        else if (msg.ctrlReady === false) this.rtcReadyDevices.delete(msg.deviceId);
      });
    }
  }

  async ensureRelayStarted() {
    if (this.useFreeRelay && !this.freeRelay) {
      this.freeRelay = new FreeRelayServer({
        port: this.freeRelayPort,
        host: '0.0.0.0',
        dbPath: path.join(this.userDataDir, 'free_relay.db'),
        pwaDistDir: path.resolve(__dirname, '..', '..', 'apps', 'remote-pwa', 'dist'),
      });
      const info = await this.freeRelay.start().catch(() => null);
      if (info) {
        this.relay.relayUrl = `http://127.0.0.1:${info.port}`;
        this.freeTunnel = new FreeTunnelManager({ localPort: info.port });
        this.freeTunnel.on('url', (u) => { if (u) this.pairing.remoteHost = u; });
        const publicUrl = await this.freeTunnel.start();
        let lanUrl = `http://127.0.0.1:${info.port}`;
        const nets = require('os').networkInterfaces();
        for (const [name, addrs] of Object.entries(nets)) {
          if (/vethernet|wsl|hyper-v|virtualbox|vmware|docker|loopback/i.test(name)) continue;
          const ipv4 = (addrs || []).find((a) => a.family === 'IPv4' && !a.internal);
          if (ipv4) { lanUrl = `http://${ipv4.address}:${info.port}`; break; }
        }
        this.pairing.remoteHost = publicUrl || lanUrl;
      }
    }
    return this.pairing.remoteHost;
  }

  async start() {
    if (!this.pairing.isRemoteEnabled()) return;
    this.routines.start();
    await this.ensureRelayStarted();
    if (this.relay.relayUrl) this.relay.start();
  }

  stop() {
    this.routines.stop();
    this.notifications.stop();
    this.relay.stop();
    try { this.freeTunnel?.stop(); } catch {}
    this.freeTunnel = null;
    try { this.freeRelay?.stop(); } catch {}
    this.freeRelay = null;
    this.bridge.destroy();
    try { this.sync.close(); } catch {}
  }

  setRemoteEnabled(enabled) {
    const next = this.pairing.setRemoteEnabled(enabled);
    if (!next) {
      this.relay.stop();
      this.bridge.destroy();
      for (const d of this.pairing.listDevices()) this.permissions.denyAllForDevice(d.deviceId);
    } else {
      this.start();
    }
    return next;
  }

  sendToDevice(deviceId, type, payload = {}, replyTo = null) {
    const env = createEnvelope(type, payload, { replyTo });
    const json = JSON.stringify(env);
    // WebRTC SCTP DataChannels drop/fail messages above ~256 KB; route large payloads
    // (such as WAV call.audio) over the WebSocket relay when connected.
    const forceRelayTypes = new Set(['call.audio', 'call.state', 'call.ready', 'chat.delta', 'chat.done', 'chat.tool_status', 'sync.changed', 'error']);
    const canBridge = this.rtcReadyDevices.has(deviceId) && !forceRelayTypes.has(type) && Buffer.byteLength(json, 'utf8') <= 60_000;
    if (canBridge) {
      const sentBridge = this.bridge.sendToBridge('remote-bridge:ctrl-out', { deviceId, json });
      if (sentBridge) return env;
    }
    if (this.relay?.connected) {
      this.relay.send({ type: 'relay.ctrl', targetDeviceId: deviceId, raw: json });
    }
    return env;
  }

  async handleControlMessage(deviceId, raw) {
    if (!this.pairing.isRemoteEnabled() || !this.pairing.getDevice(deviceId)) {
      return this.sendToDevice(deviceId, 'error', { code: 'unauthorized', message: 'Device not paired.' });
    }
    const parsed = validateEnvelope(raw);
    if (!parsed.ok) return this.sendToDevice(deviceId, 'error', { code: parsed.code, message: parsed.message });
    const env = parsed.value;
    if (!this.dedup.record(deviceId, env.id)) return null;
    if (this.permissions.isFaceLocked() && env.type !== 'ping' && env.type !== 'hello') {
      return this.sendToDevice(deviceId, 'error', { code: 'pc_locked', message: 'Unlock ARIAL on your PC' }, env.id);
    }
    switch (env.type) {
      case 'ping': return this.sendToDevice(deviceId, 'pong', {}, env.id);
      case 'hello': return this.sendToDevice(deviceId, 'pc.state', { locked: this.permissions.isFaceLocked(), voiceBusy: Boolean(this.voice.activeDeviceId) }, env.id);
      case 'chat.send':
        await this.chat.handleSend({ deviceId, conversationId: env.payload.conversationId, text: env.payload.text, attachments: env.payload.attachments || [] });
        return null;
      case 'chat.stop':
        this.chat.stop(env.payload.conversationId);
        return null;
      case 'history.list': return this.sendToDevice(deviceId, 'history.list', { items: this.chat.listConversations(env.payload.query) }, env.id);
      case 'history.get': return this.sendToDevice(deviceId, 'history.get', { conversation: this.chat.getConversation(env.payload.conversationId) }, env.id);
      case 'history.new': return this.sendToDevice(deviceId, 'history.new', { conversation: this.chat.createConversation() }, env.id);
      case 'character.list': {
        const res = this.getCharacters();
        return this.sendToDevice(deviceId, 'character.list', Array.isArray(res) ? { characters: res } : (res || { characters: [] }), env.id);
      }
      case 'character.set': {
        const payload = env.payload?.look
          ? { characterId: env.payload.characterId, look: env.payload.look }
          : env.payload.characterId;
        return this.sendToDevice(deviceId, 'character.set', { character: this.setCharacter(payload) }, env.id);
      }
      case 'avatar.set': this.setAvatar(Boolean(env.payload.enabled)); return this.sendToDevice(deviceId, 'avatar.set', { enabled: Boolean(env.payload.enabled) }, env.id);
      case 'call.start': {
        const res = this.voice.startCall(deviceId, { forceMoveFromPc: Boolean(env.payload.moveFromPc) });
        if (!res.ok) return this.sendToDevice(deviceId, 'error', { code: res.reason, message: res.message }, env.id);
        return this.sendToDevice(deviceId, 'call.ready', { sampleRate: res.sampleRate }, env.id);
      }
      case 'call.mute': this.voice.setMuted(deviceId, env.payload.muted); return null;
      case 'call.turn': {
        this.sendToDevice(deviceId, 'call.state', { state: 'thinking' }, env.id);
        const turnAttachments = Array.isArray(env.payload.attachments) ? [...env.payload.attachments] : [];
        if (env.payload.audioBase64) {
          turnAttachments.push({
            mime: String(env.payload.audioMime || 'audio/webm'),
            base64: String(env.payload.audioBase64),
          });
        }
        const userText = String(env.payload.text || '').trim();
        const brainPrompt =
          userText ||
          (env.payload.audioBase64
            ? "Listen carefully to the user's spoken audio and reply naturally."
            : 'Describe what I am showing you.');
        const convId = env.payload.conversationId || this.chat.createConversation(userText ? userText.slice(0, 48) : 'Voice Call').id;
        this.chat.appendMessage(convId, 'user', userText || '[Voice / Photo on Call]', { spoken: true });
        let replyText = '';
        try {
          replyText = String(
            await this.runBrain({
              conversationId: convId,
              text: brainPrompt,
              attachments: turnAttachments,
              voiceMode: true,
              onDelta: (d) => this.sendToDevice(deviceId, 'chat.delta', { conversationId: convId, delta: String(d || '') }),
              onToolStatus: (label) => this.sendToDevice(deviceId, 'chat.tool_status', { conversationId: convId, label: String(label || '') }),
            }) || ''
          );
          this.chat.appendMessage(convId, 'assistant', replyText, { spoken: true });
          this.sendToDevice(deviceId, 'chat.done', { conversationId: convId, text: replyText, spoken: true }, env.id);
          const tts = await this.synthesizeVoice(replyText).catch(() => null);
          this.sendToDevice(deviceId, 'call.audio', {
            conversationId: convId,
            text: replyText,
            audioBase64: tts?.audioBase64 || '',
            mimeType: tts?.mimeType || 'audio/wav',
            voiceSource: tts?.voiceSource || 'browser-tts',
          }, env.id);
        } catch (err) {
          const msg = err?.message || 'Voice turn failed';
          this.chat.appendMessage(convId, 'assistant', msg, { spoken: true });
          this.sendToDevice(deviceId, 'chat.done', { conversationId: convId, text: msg, spoken: true }, env.id);
          const tts = await this.synthesizeVoice(msg).catch(() => null);
          this.sendToDevice(deviceId, 'call.audio', {
            conversationId: convId,
            text: msg,
            audioBase64: tts?.audioBase64 || '',
            mimeType: tts?.mimeType || 'audio/wav',
            voiceSource: tts?.voiceSource || 'browser-tts',
            error: msg,
          }, env.id);
        }
        return null;
      }
      case 'call.end': this.voice.endCall(deviceId); return this.sendToDevice(deviceId, 'call.state', { state: 'ended' }, env.id);
      case 'file.offer': {
        const res = this.inbox.startOffer(env.payload);
        return res.ok ? this.sendToDevice(deviceId, 'file.accept', { transferId: res.transferId, offset: res.offset }, env.id)
          : this.sendToDevice(deviceId, 'file.reject', { transferId: env.payload.transferId, reason: res.reason }, env.id);
      }
      case 'file.complete': {
        const res = this.inbox.complete(env.payload.transferId, env.payload.sha256);
        return res.ok ? this.sendToDevice(deviceId, 'file.complete', { transferId: env.payload.transferId, sha256: res.sha256 }, env.id)
          : this.sendToDevice(deviceId, 'file.reject', { transferId: env.payload.transferId, reason: res.reason }, env.id);
      }
      case 'sync.pull': return this.sendToDevice(deviceId, 'sync.changed', this.sync.pullSince(env.payload.sinceRev), env.id);
      case 'sync.push': {
        const res = this.sync.pushItems(env.payload.items, deviceId);
        try { this.onSyncChanged(res); } catch {}
        for (const dev of this.pairing.listDevices()) {
          this.sendToDevice(dev.deviceId, 'sync.changed', res, dev.deviceId === deviceId ? env.id : null);
        }
        return res;
      }
      case 'automations.list': return this.sendToDevice(deviceId, 'automations.list', { items: this.routines.list() }, env.id);
      case 'automations.save': this.routines.save(env.payload.item); return this.sendToDevice(deviceId, 'automations.list', { items: this.routines.list() }, env.id);
      case 'automations.delete': this.routines.remove(env.payload.id); return this.sendToDevice(deviceId, 'automations.list', { items: this.routines.list() }, env.id);
      case 'automations.run': {
        const target = this.routines.list().find((r) => r.id === env.payload.id);
        if (!target) return this.sendToDevice(deviceId, 'error', { code: 'not_found', message: 'Routine not found' }, env.id);
        this.runBrain({ text: `[Routine: ${target.name}]\n${target.prompt}`, attachments: [] })
          .then((text) => {
            if (text) {
              this.routines.recordRun(target.id, { status: 'done', text: String(text) });
              this.sendToDevice(deviceId, 'automations.triggered', { id: target.id, name: target.name, text }, env.id);
              this.sendToDevice(deviceId, 'automations.list', { items: this.routines.list() });
            }
          })
          .catch((err) => {
            this.routines.recordRun(target.id, { status: 'failed', error: String(err?.message || 'Routine failed') });
            this.sendToDevice(deviceId, 'automations.list', { items: this.routines.list() });
          });
        return null;
      }
      case 'confirm.response': this.permissions.resolveConfirmation(env.payload.confirmId, env.payload.approved, { spokenOnly: Boolean(env.payload.spokenOnly) }); return null;
      default: return this.sendToDevice(deviceId, 'error', { code: 'unsupported', message: `Unsupported type: ${env.type}` }, env.id);
    }
  }

  handleFileChunkFrame(deviceId, frameBuf) {
    const { transferId, seq, data } = decodeFileChunk(frameBuf);
    const res = this.inbox.writeChunk(transferId, seq, data);
    if (res.ok) this.sendToDevice(deviceId, 'file.ack', { transferId, seq });
    else this.sendToDevice(deviceId, 'file.reject', { transferId, reason: res.reason });
  }
}

module.exports = { ArialRemoteCoordinator, DEFAULT_FIXED_RELAY_URL };
