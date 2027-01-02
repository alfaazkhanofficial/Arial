const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const path = require('node:path');

const { ComputerOverlay } = require('../electron/services/computer-overlay');
const { VoiceBetaManager } = require('../electron/services/voice-beta-manager');

test('ComputerOverlay handles screen_area validation and voice-runtime launch', () => {
  const spawned = [];
  const overlay = new ComputerOverlay({
    onStop: () => {},
    runtime: {
      resolveLaunch: () => ({ python: 'python.exe', env: { __PYVENV_LAUNCHER__: 'venv.exe' } }),
      resolveOverlayScript: () => path.join('C:', 'repo', 'resources', 'stonic-voice', 'overlay', 'overlay_hud.py'),
      killProcessTree: () => {},
    },
    spawnProcess: (cmd, args, opts) => {
      const child = new EventEmitter();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.stdin = new PassThrough();
      child.stdin.writable = true;
      child.pid = 4321;
      child.kill = () => {};
      spawned.push({ cmd, args, opts, child });
      return child;
    },
  });

  overlay.event({ event: 'task_queued', id: 'beta-1', source: 'voice', task: 'Open app' });
  assert.equal(spawned.length, 1);
  assert.match(spawned[0].args[0], /overlay[\\/]overlay_hud\.py$/);

  overlay.event({ event: 'screen_area', id: 'beta-1', area: [-1920, 0, 1920, 1080] });
  assert.deepEqual(overlay.getState().area, [-1920, 0, 1920, 1080]);

  // Invalid areas are ignored
  overlay.event({ event: 'screen_area', id: 'beta-1', area: [0, 0, 100, 100] });
  assert.deepEqual(overlay.getState().area, [-1920, 0, 1920, 1080]);
  overlay.event({ event: 'screen_area', id: 'beta-1', area: [null, 0, 1920, 1080] });
  assert.deepEqual(overlay.getState().area, [-1920, 0, 1920, 1080]);

  overlay.destroy();
});

test('VoiceBetaManager._onScreen forwards where screen_area and limit/max_steps end statuses', () => {
  const events = [];
  const mgr = new VoiceBetaManager({ userDataDir: 'C:\\nonexistent' });
  mgr.setOverlay({ event: (ev) => events.push(ev) });

  mgr._onScreen({ phase: 'start', task: 'Check mail', max_steps: 25 });
  mgr._onScreen({ phase: 'where', area: [-1920, 0, 1920, 1080] });
  mgr._onScreen({ phase: 'step', step: 2, label: 'Clicking inbox' });
  mgr._onScreen({ phase: 'end', status: 'max_steps', steps: 25 });

  assert.equal(events[0].event, 'task_queued');
  assert.equal(events[1].event, 'task_started');
  const whereEv = events.find((e) => e.event === 'screen_area');
  assert.ok(whereEv);
  assert.deepEqual(whereEv.area, [-1920, 0, 1920, 1080]);
  assert.equal(whereEv.id, events[0].id);

  const endEv = events.find((e) => e.event === 'task_done');
  assert.ok(endEv);
  assert.equal(endEv.status, 'max_steps');
  assert.equal(endEv.steps, 25);
});
