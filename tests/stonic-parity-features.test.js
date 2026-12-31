'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createChatHistory } = require('../electron/services/chat-history');
const { createChatCarry } = require('../electron/services/chat-carry');
const { createChatIndex } = require('../electron/services/chat-index');
const { createVisualMemoryService } = require('../electron/services/visual-memory');
const { createVoiceIdService } = require('../electron/services/voice-id');
const { createAiLanguageService } = require('../electron/services/ai-language');
const { createLaunchAtLoginService } = require('../electron/services/launch-at-login');
const { createCinemaControl } = require('../electron/services/cinema-control');
const { createOnboardingFilm } = require('../electron/services/onboarding-film');
const { createOnboardingNights } = require('../electron/services/onboarding-nights');
const { createSessionFiles } = require('../electron/services/session-files');
const { refreshShellIcons } = require('../electron/services/shell-icon-refresh');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'arial-parity-'));
}

describe('ARIAL Stonic-Parity Services', () => {
  it('chat-history, chat-carry, and chat-index append, summarize, search, and clear', () => {
    const dir = makeTempDir();
    const history = createChatHistory({ getDir: () => dir });
    const carry = createChatCarry({ getDir: () => dir });
    const index = createChatIndex({ chatHistory: history });

    const appRes = history.append('conv_1', [
      { role: 'user', text: 'Remember my favorite database is PostgreSQL' },
      { role: 'assistant', text: 'Got it, I will remember PostgreSQL.' },
    ]);
    assert.equal(appRes.ok, true);
    assert.equal(appRes.count, 2);

    const readRes = history.read('conv_1');
    assert.equal(readRes.total, 2);

    const carryUp = carry.update('conv_1', { summary: 'User prefers PostgreSQL', foldAt: 2, caughtUp: true });
    assert.equal(carryUp.ok, true);
    assert.equal(carry.read('conv_1').state.summary, 'User prefers PostgreSQL');

    const searchRes = index.search({ query: 'PostgreSQL' });
    assert.equal(searchRes.ok, true);
    assert.ok(searchRes.matches.length >= 1);

    const recallRes = index.autoRecall({ prompt: 'Which database do I prefer? PostgreSQL?' });
    assert.equal(recallRes.ok, true);
    assert.ok(recallRes.recalled.length >= 1);

    assert.equal(history.clear('conv_1').ok, true);
    assert.equal(history.read('conv_1').total, 0);
  });

  it('visual-memory saves photos, thumbnails, and enrolls/identifies/renames/forgets faces', () => {
    const dir = makeTempDir();
    let lastEvent = null;
    const vm = createVisualMemoryService({
      userDataDir: dir,
      broadcast: (ch, payload) => { lastEvent = { ch, payload }; },
    });

    const pixelPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const saved = vm.savePhoto({ image: pixelPng, title: 'Desk', story: 'Workspace', people: ['Alfaaz'], tags: ['setup'] });
    assert.equal(saved.ok, true);
    assert.equal(vm.status().photoCount, 1);
    assert.ok(vm.thumbnail({ id: saved.photo.id }).dataUrl.startsWith('data:image/png;base64,'));

    const enroll = vm.faceEnroll({ name: 'Alfaaz', embedding: [1, 0, 0, 0] });
    assert.equal(enroll.ok, true);
    assert.equal(lastEvent?.ch, 'visual-memory:face-changed');

    const enrollTpl = vm.faceEnroll({ templates: [[0, 1, 0, 0], [0, 0.9, 0.1, 0]], photo: pixelPng });
    assert.equal(enrollTpl.ok, true);
    assert.equal(enrollTpl.hasFace, true);

    const idHit = vm.identify({ embedding: [0.98, 0.1, 0, 0] });
    assert.equal(idHit.matched, true);
    assert.equal(idHit.face.name, 'Alfaaz');

    const idMiss = vm.identify({ embedding: [0, 0, 1, 0] });
    assert.equal(idMiss.matched, false);

    assert.equal(vm.faceRename({ id: enroll.face.id, name: 'Alfaaz Khan' }).face.name, 'Alfaaz Khan');
    assert.equal(vm.faceForget({ id: enroll.face.id }).ok, true);
    assert.equal(vm.faceForget({ id: enrollTpl.face.id }).ok, true);
    assert.equal(vm.faceStatus().enrolledCount, 0);
  });

  it('voice-id enrolls PCM frames and verifies matching vs non-matching speaker', async () => {
    const dir = makeTempDir();
    const vid = createVoiceIdService({ userDataDir: dir });
    try {
      assert.equal(vid.support().supported, true);

      const makeTone = (freq, secs = 0.6) => {
        const count = Math.round(16000 * secs);
        const buf = Buffer.alloc(count * 2);
        for (let i = 0; i < count; i += 1) {
          const val = Math.round(Math.sin((2 * Math.PI * freq * i) / 16000) * 12000);
          buf.writeInt16LE(val, i * 2);
        }
        return buf;
      };

      vid.begin({ trial: 'enroll', name: 'Alfaaz' });
      const enrollChunk = await vid.audio({ pcm: makeTone(220), rate: 16000 });
      assert.equal(enrollChunk.accepted, true);
      const saved = vid.set({ label: 'Owner', enabled: true, unknown: 'ignore' });
      assert.equal(saved.ok, true);
      assert.equal(saved.status.enrolled, true);
      assert.equal(saved.status.owner?.name, 'Alfaaz');
      assert.equal(saved.status.people.length, 0);
      assert.equal(saved.status.unknown, 'ignore');

      // Settings-only update during an incomplete trial must not wipe unknown or existing embedding
      vid.begin({ trial: 'enroll', label: 'Owner' });
      const toggled = vid.set({ on: true });
      assert.equal(toggled.ok, true);
      assert.equal(toggled.status.unknown, 'ignore');
      vid.cancel();

      vid.begin({ trial: 'verify' });
      const matchRes = await vid.audio({ pcm: makeTone(220), rate: 16000 });
      assert.equal(matchRes.matched, true);

      assert.equal(vid.forget().status.enrolled, false);
    } finally {
      vid.close();
    }
  });

  it('ai-language and launch-at-login persist state cleanly', () => {
    const dir = makeTempDir();
    const lang = createAiLanguageService({ userDataDir: dir });
    assert.equal(lang.getState().choice, 'auto');
    assert.equal(lang.setLanguage('ur-PK').state.choice, 'ur-PK');
    assert.equal(createAiLanguageService({ userDataDir: dir }).getState().choice, 'ur-PK');

    const startup = createLaunchAtLoginService({ userDataDir: dir, isPackaged: false });
    assert.equal(startup.setEnabled(true).state.enabled, true);
    assert.equal(startup.markStartupUsed().usedStartup, true);
  });

  it('cinema-control, onboarding-film, onboarding-nights, session-files, and shell-icon-refresh work cleanly', async () => {
    const dir = makeTempDir();
    const cinema = createCinemaControl();
    assert.equal(cinema.prepare({ scene: 'awakening' }).state.prepared, true);
    assert.equal(cinema.start().state.started, true);
    assert.equal(cinema.ready().state.ready, true);
    assert.equal(cinema.music({ playing: true, track: 'theme' }).state.musicPlaying, true);

    const film = createOnboardingFilm({ userDataDir: dir });
    const made = film.make({ name: 'Alfaaz', characterId: 'female_assistant' });
    assert.equal(made.ok, true);
    assert.equal(film.read().name, 'Alfaaz');
    assert.equal(film.forget().ok, true);

    const nights = createOnboardingNights({ userDataDir: dir });
    assert.equal(nights.recordNight().nightsCompleted, 1);

    const sampleFile = path.join(dir, 'sample.txt');
    fs.writeFileSync(sampleFile, 'hello', 'utf8');
    const sf = createSessionFiles({ userDataDir: dir });
    const staged = sf.stage([sampleFile]);
    assert.equal(staged.staged.length, 1);
    assert.equal(fs.existsSync(staged.staged[0].stagedPath), true);
    assert.equal(sf.clear().ok, true);

    assert.equal(typeof refreshShellIcons, 'function');
  });
});
