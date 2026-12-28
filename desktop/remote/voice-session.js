'use strict';

class RemoteVoiceSessionCoordinator {
  constructor({ isPcVoiceBusy = () => false, pausePcVoice = () => ({}), restorePcVoice = () => {} } = {}) {
    this.isPcVoiceBusy = isPcVoiceBusy;
    this.pausePcVoice = pausePcVoice;
    this.restorePcVoice = restorePcVoice;
    this.activeDeviceId = null;
    this.state = 'idle';
    this.muted = false;
    this.savedPcState = null;
  }

  startCall(deviceId, { forceMoveFromPc = false } = {}) {
    if (this.activeDeviceId && this.activeDeviceId !== deviceId) {
      return { ok: false, reason: 'busy', message: 'Another phone is already in a call.' };
    }
    if (this.isPcVoiceBusy() && !forceMoveFromPc) {
      return { ok: false, reason: 'pc_busy', message: 'ARIAL is in a conversation on your PC' };
    }
    if (this.isPcVoiceBusy() && forceMoveFromPc) this.savedPcState = this.pausePcVoice();
    this.activeDeviceId = deviceId;
    this.muted = false;
    this.state = 'connecting';
    return { ok: true, state: this.state, sampleRate: 16000 };
  }

  setMuted(deviceId, muted) {
    if (this.activeDeviceId !== deviceId) return false;
    this.muted = Boolean(muted);
    return true;
  }

  endCall(deviceId) {
    if (this.activeDeviceId && this.activeDeviceId !== deviceId) return false;
    this.activeDeviceId = null;
    this.muted = false;
    this.state = 'ended';
    if (this.savedPcState) {
      const prev = this.savedPcState;
      this.savedPcState = null;
      this.restorePcVoice(prev);
    }
    return true;
  }
}

module.exports = { RemoteVoiceSessionCoordinator };
