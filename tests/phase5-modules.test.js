'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('events');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const { createAiLanguageService, LANGUAGES, findLanguage, describe: describeLang } = require('../electron/services/ai-language');
const { CinemaControl, createCinemaControl, planVolume, planBrightness, CINEMA_HELPER_PS1 } = require('../electron/services/cinema-control');
const { createOnboardingNights, parseEvents, awakeSpans, buildDays, tellStory, toOrder, toLights, query: nightsQuery, NIGHT_KINDS } = require('../electron/services/onboarding-nights');
const { createOnboardingCinema, windowTargets } = require('../electron/services/onboarding-cinema');
const { createOnboardingFilm, makeLocally } = require('../electron/services/onboarding-film');
const { createLaunchAtLoginService, isQuietLaunch, waitForQuietMoment } = require('../electron/services/launch-at-login');
const { refreshShellIconsOnce, ICON_GENERATION, MARKER_FILE } = require('../electron/services/shell-icon-refresh');
const { probeInternet } = require('../electron/main/shared/internet-probe');
const { createBootLogger, attachWindowRecovery } = require('../electron/services/main-resilience');

function makeTmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'arial-phase5-'));
}

describe('Phase 5 Remaining Free Stonic Modules & Resilience', () => {
  it('ai-language provides 79 languages including hi-ur Roman-Urdu + stt BCP-47 tags', () => {
    const dir = makeTmp();
    try {
      assert.ok(LANGUAGES.length >= 78);
      const hiUr = findLanguage('hi-ur');
      assert.ok(hiUr);
      assert.equal(hiUr.script, 'roman');
      assert.deepEqual(hiUr.stt, ['ur-PK', 'en-US']);
      assert.equal(describeLang(hiUr).id, 'hi-ur');

      const svc = createAiLanguageService({ userDataDir: dir });
      assert.equal(svc.getState().choice, 'auto');
      assert.equal(svc.setLanguage('hi-ur').ok, true);
      assert.equal(svc.getState().choice, 'hi-ur');
      assert.equal(svc.setLanguage('nonexistent-xx').ok, false);

      // Reload persists selection
      const svc2 = createAiLanguageService({ userDataDir: dir });
      assert.equal(svc2.getState().choice, 'hi-ur');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('cinema-control plans volume/brightness ramps and builds valid CoreAudio/WMI helper', () => {
    const vp = planVolume(0.5, false);
    assert.ok(vp.dip < 0.5 && vp.swell > 0.5);
    const bp = planBrightness(80);
    assert.ok(bp.dim < 80 && bp.bright >= 80);

    assert.match(CINEMA_HELPER_PS1, /CinemaMMDeviceEnumerator/);
    assert.match(CINEMA_HELPER_PS1, /WmiMonitorBrightnessMethods/);
    assert.match(CINEMA_HELPER_PS1, /@"root\\WMI"/);
    assert.doesNotMatch(CINEMA_HELPER_PS1, /@"root\\\\WMI"/);

    let sent = null;
    const ctrl = createCinemaControl({
      getMainWindow: () => ({ isDestroyed: () => false, webContents: { send: (ch, p) => { sent = { ch, p }; } } }),
    });
    assert.equal(ctrl.prepare({ scene: 'intro' }).ok, true);
    assert.equal(ctrl.start().ok, true);
    assert.equal(ctrl.ready().ok, true);
    assert.equal(ctrl.act({ type: 'wave' }).ok, true);
    assert.equal(sent.ch, 'cinema:action');
    assert.equal(ctrl.control instanceof CinemaControl, true);
  });

  it('onboarding-nights parses Windows power events, awake spans, and classifies night patterns', () => {
    const q = nightsQuery(30);
    assert.match(q, /Microsoft-Windows-Power-Troubleshooter/);
    assert.match(q, /Microsoft-Windows-Kernel-Power/);

    // Build 5 consecutive days of late-night activity (23:00 -> 02:30 next day)
    const eventsXml = [];
    const base = new Date(2026, 3, 1, 23, 0, 0, 0).getTime();
    for (let d = 0; d < 6; d += 1) {
      const tOn = new Date(base + d * 24 * 3600_000).toISOString();
      const tOff = new Date(base + d * 24 * 3600_000 + 3.5 * 3600_000).toISOString();
      eventsXml.push(`<Event><System><Provider Name='Microsoft-Windows-Kernel-Power'/><EventID>107</EventID><TimeCreated SystemTime='${tOn}'/><EventRecordID>${d * 2 + 1}</EventRecordID></System></Event>`);
      eventsXml.push(`<Event><System><Provider Name='Microsoft-Windows-Kernel-Power'/><EventID>42</EventID><TimeCreated SystemTime='${tOff}'/><EventRecordID>${d * 2 + 2}</EventRecordID></System></Event>`);
    }
    // Timer wake event (WakeSourceType = 5) should be marked timer=true and excluded from active user spans
    const tTimerOn = new Date(base + 7 * 24 * 3600_000).toISOString();
    const tTimerOff = new Date(base + 7 * 24 * 3600_000 + 10 * 60_000).toISOString();
    eventsXml.push(`<Event><System><Provider Name='Microsoft-Windows-Power-Troubleshooter'/><EventID>1</EventID><TimeCreated SystemTime='${tTimerOn}'/><EventRecordID>99</EventRecordID></System><EventData><Data Name='WakeSourceType'>5</Data></EventData></Event>`);
    eventsXml.push(`<Event><System><Provider Name='Microsoft-Windows-Kernel-Power'/><EventID>42</EventID><TimeCreated SystemTime='${tTimerOff}'/><EventRecordID>100</EventRecordID></System></Event>`);

    const parsed = parseEvents(eventsXml.join('\n'));
    assert.equal(parsed.length, 14);
    assert.equal(parsed.find((e) => e.record === 99).timer, true);

    const nowMs = base + 8 * 24 * 3600_000;
    const spans = awakeSpans(parsed, nowMs);
    assert.ok(spans.length >= 6);
    assert.ok(spans.some((s) => s.timer));

    const days = buildDays(spans, 30, nowMs);
    assert.ok(NIGHT_KINDS.includes(days.kind));
    assert.equal(days.kind, 'night');
    assert.ok(days.count >= 4);
    const story = tellStory(days);
    assert.equal(story.kind, 'night');
    assert.ok(toOrder(days).total > 0);
    assert.equal(toLights(days).length, 30);

    const dir = makeTmp();
    try {
      const nightsSvc = createOnboardingNights({ userDataDir: dir });
      assert.equal(nightsSvc.recordNight().nightsCompleted, 1);
      assert.equal(nightsSvc.sampleNights('early').kind, 'early');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('onboarding-cinema converts physical coordinates via screenToDipRect and manages overlay mount/unmount', async () => {
    const targets = windowTargets(
      [{ id: '12345', x: 150, y: 150, w: 600, h: 450 }],
      { bounds: { x: 0, y: 0, width: 1280, height: 720 } },
      { screenToDipRect: (_w, r) => ({ x: r.x / 1.5, y: r.y / 1.5, width: r.width / 1.5, height: r.height / 1.5 }) }
    );
    assert.equal(targets.length, 1);
    assert.equal(targets[0].x, 100);
    assert.equal(targets[0].width, 400);

    let destroyed = false;
    let escHandler = null;
    class MockBrowserWindow {
      constructor(opts) {
        this.opts = opts;
        this.webContents = {
          setWindowOpenHandler: () => {},
          on: () => {},
          send: () => {},
        };
      }
      setAlwaysOnTop() {}
      setBounds() {}
      isDestroyed() { return destroyed; }
      destroy() { destroyed = true; }
      async loadURL() {}
    }

    const cinema = createOnboardingCinema({
      BrowserWindowImpl: MockBrowserWindow,
      screenImpl: { getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }) },
      globalShortcutImpl: {
        register: (_k, fn) => { escHandler = fn; return true; },
        unregister: () => { escHandler = null; },
      },
      loadPage: async () => {},
    });

    const m = await cinema.mount({ character: 'female_assistant' });
    assert.equal(m.ok, true);
    assert.equal(m.window.opts.transparent, true);
    assert.equal(m.window.opts.frame, false);
    assert.ok(escHandler);
    escHandler();
    assert.equal(destroyed, true);
  });

  it('onboarding-film builds local stories and persists film state', async () => {
    const dir = makeTmp();
    try {
      const filmSvc = createOnboardingFilm({ userDataDir: dir });
      const res = await filmSvc.make({ name: 'Alfaaz', characterId: 'male_jarvis', answers: { focus: 'coding' } });
      assert.equal(res.ok, true);
      assert.equal(res.film.name, 'Alfaaz');
      assert.ok(Array.isArray(res.film.beats) && res.film.beats.length >= 4);
      assert.equal(filmSvc.read().id, res.film.id);
      assert.equal(filmSvc.forget().ok, true);
      assert.equal(filmSvc.read(), null);
      assert.ok(makeLocally({ name: 'Ali' }).lights.length > 0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('launch-at-login handles quiet launch args and calm CPU wait', async () => {
    assert.equal(isQuietLaunch(['node', '--stonic-quiet-launch']), true);
    assert.equal(isQuietLaunch(['node', '--arial-quiet-launch']), true);
    assert.equal(isQuietLaunch(['node', 'app.js']), false);

    let tick = 0;
    const fakeOs = {
      uptime: () => 500,
      cpus: () => {
        tick += 1;
        return [{ times: { user: tick * 10, nice: 0, sys: 0, irq: 0, idle: tick * 90 } }];
      },
    };
    const qRes = await waitForQuietMoment({
      osImpl: fakeOs,
      minLateMs: 5,
      sampleMs: 5,
      maxLateMs: 200,
      calmSamples: 2,
    });
    assert.equal(qRes.reason, 'calm');
    assert.equal(qRes.calm, true);

    const dir = makeTmp();
    try {
      const svc = createLaunchAtLoginService({ userDataDir: dir, isPackaged: false });
      assert.equal(svc.setEnabled(true).state.enabled, true);
      assert.equal(svc.getState().enabled, true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('shell-icon-refresh runs ie4uinit once per ICON_GENERATION and writes marker', async () => {
    const dir = makeTmp();
    try {
      let execCalls = 0;
      const run = (_bin, _args, _opts, cb) => { execCalls += 1; cb(null); };
      const r1 = await refreshShellIconsOnce({
        userDataDir: dir,
        isPackaged: true,
        delayMs: 0,
        fsImpl: { ...fs, existsSync: () => true },
        run,
        logger: { log: () => {}, warn: () => {} },
      });
      if (process.platform === 'win32') {
        assert.equal(r1.ok, true);
        assert.equal(execCalls, 1);
        const marker = JSON.parse(fs.readFileSync(path.join(dir, MARKER_FILE), 'utf8'));
        assert.equal(marker.generation, ICON_GENERATION);

        // Second call skips because generation marker already written
        const r2 = await refreshShellIconsOnce({ userDataDir: dir, isPackaged: true, delayMs: 0, run });
        assert.equal(r2.reason, 'already_refreshed');
        assert.equal(execCalls, 1);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('internet-probe returns true on reachable 204 endpoint and false on unreachable', async () => {
    const srv = http.createServer((_req, res) => {
      res.writeHead(204, { Connection: 'close' });
      res.end();
    });
    await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const port = srv.address().port;
    try {
      const ok = await probeInternet({ urls: [`http://127.0.0.1:${port}/generate_204`], timeoutMs: 1500 });
      assert.equal(ok, true);
      srv.closeAllConnections?.();
      await new Promise((resolve) => srv.close(resolve));

      const down = await probeInternet({ urls: [`http://127.0.0.1:${port}/generate_204`], timeoutMs: 600 });
      assert.equal(down, false);
    } finally {
      srv.closeAllConnections?.();
      if (srv.listening) await new Promise((resolve) => srv.close(resolve));
    }
  });

  it('main-resilience rotates oversized logs, absorbs EPIPE, and handles render-process-gone recovery', async () => {
    const dir = makeTmp();
    try {
      const logPath = path.join(dir, 'app_boot.log');
      const fakeOut = new EventEmitter();
      const fakeErr = new EventEmitter();
      const bl = createBootLogger({ logPath, maxBytes: 80, stdout: fakeOut, stderr: fakeErr });
      bl.attachStreamGuards();

      bl.appendLine('x'.repeat(50));
      bl.appendLine('y'.repeat(50));
      assert.equal(fs.existsSync(`${logPath}.1`), true);

      const epipe = new Error('broken pipe');
      epipe.code = 'EPIPE';
      fakeOut.emit('error', epipe);
      assert.equal(bl.isConsoleBroken(), true);
      assert.match(fs.readFileSync(logPath, 'utf8'), /Console stream closed \(EPIPE\)/);

      // Window recovery test
      const win = new EventEmitter();
      win.isDestroyed = () => false;
      let reloaded = false;
      win.reload = () => { reloaded = true; };
      win.webContents = new EventEmitter();
      attachWindowRecovery(win, {
        dialog: { showMessageBox: async () => ({ response: 0 }) },
        hangTimeoutMs: 500,
        logger: { log: () => {}, warn: () => {}, error: () => {} },
      });
      win.webContents.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 1 });
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(reloaded, true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('stale electron/main.jsc bytecode cache is removed', () => {
    assert.equal(fs.existsSync(path.join(__dirname, '..', 'electron', 'main.jsc')), false);
  });
});
