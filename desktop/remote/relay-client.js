'use strict';

const { EventEmitter } = require('events');
const WebSocket = require('ws');

const MAX_BACKOFF_MS = 30_000;

class RelayClient extends EventEmitter {
  constructor({ relayUrl = '', identityStore, pairingManager, WebSocketImpl = WebSocket } = {}) {
    super();
    this.relayUrl = String(relayUrl || '').replace(/\/$/, '');
    this.identityStore = identityStore;
    this.pairingManager = pairingManager;
    this.WebSocketImpl = WebSocketImpl;
    this.ws = null;
    this.connected = false;
    this.stopped = true;
    this.attempt = 0;
    this._reconnectTimer = null;
  }

  start() {
    if (!this.relayUrl || !this.pairingManager?.isRemoteEnabled()) return false;
    this.stopped = false;
    this._connect();
    return true;
  }

  stop() {
    this.stopped = true;
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    this.connected = false;
    if (this.ws) { try { this.ws.close(1000, 'pc_stopped'); } catch {} this.ws = null; }
    this.emit('status', { connected: false });
  }

  _nextDelayMs() {
    const exp = Math.min(MAX_BACKOFF_MS, 1000 * Math.pow(2, Math.min(this.attempt, 5)));
    return Math.min(MAX_BACKOFF_MS, exp + Math.floor(Math.random() * 500));
  }

  _scheduleReconnect() {
    if (this.stopped || !this.pairingManager?.isRemoteEnabled() || this._reconnectTimer) return;
    const delay = this._nextDelayMs();
    this.attempt += 1;
    this._reconnectTimer = setTimeout(() => { this._reconnectTimer = null; this._connect(); }, delay);
    if (this._reconnectTimer.unref) this._reconnectTimer.unref();
  }

  _connect() {
    if (this.stopped || !this.relayUrl) return;
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
    const id = this.identityStore.getOrCreate();
    const wsBase = this.relayUrl.replace(/^http(s?):/, 'ws$1:');
    const url = `${wsBase}/v1/pc/${encodeURIComponent(id.pcId)}/ws?role=pc`;
    try { this.ws = new this.WebSocketImpl(url); } catch { this._scheduleReconnect(); return; }

    this.ws.on('open', () => { this.attempt = 0; });
    this.ws.on('message', (data) => {
      try { this._handleMessage(JSON.parse(String(data))); } catch {}
    });
    this.ws.on('close', () => {
      this.connected = false;
      this.emit('status', { connected: false });
      this._scheduleReconnect();
    });
    this.ws.on('error', () => {});
  }

  _handleMessage(msg) {
    const id = this.identityStore.getOrCreate();
    if (msg.type === 'auth.challenge' && msg.nonce) {
      const signature = this.identityStore.sign(`pc:pc:${msg.nonce}`);
      this.send({ type: 'auth.response', pcId: id.pcId, publicKey: id.publicKeySpki, nonce: msg.nonce, signature });
      return;
    }
    if (msg.type === 'presence' && msg.role === 'pc' && msg.online) {
      this.connected = true;
      this.emit('status', { connected: true });
      return;
    }
    if (msg.type === 'signal.offer' || msg.type === 'signal.answer') {
      const dev = this.pairingManager.getDevice(msg.fromDeviceId);
      if (!dev) return;
      const valid = this.identityStore.verifyWithPublicKey(dev.publicKey, msg.sdp || '', msg.sig || '');
      if (!valid) {
        this.emit('security-warning', { reason: 'bad_sdp_signature', deviceId: msg.fromDeviceId });
        return;
      }
      this.pairingManager.touchDevice(msg.fromDeviceId);
      this.emit('signal', msg);
      return;
    }
    if (msg.type === 'notify.ack') {
      this.emit('notify-ack', msg);
      return;
    }
    if (msg.type === 'signal.ice' || msg.type === 'presence' || msg.type === 'pair.request' || msg.type === 'relay.ctrl' || msg.type === 'relay.file_chunk') {
      this.emit(msg.type === 'pair.request' ? 'pair-request' : 'signal', msg);
    }
  }

  sendSignedSdp(type, targetDeviceId, sdp) {
    return this.send({ type, targetDeviceId, sdp, sig: this.identityStore.sign(String(sdp || '')) });
  }

  send(obj) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    try { this.ws.send(JSON.stringify(obj)); return true; } catch { return false; }
  }
}

module.exports = { RelayClient, MAX_BACKOFF_MS };
