'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  getCanonicalIdentity,
  buildIdentityPromptBlock,
  buildDefaultSoulMarkdown,
  sanitizeLegacyIdentityText,
  applyIdentityGuard,
} = require('../electron/services/arial-identity');
const { KNOWN_CHARACTERS, canonicalize } = require('../electron/services/active-character');
const { RemoteServer } = require('../electron/services/remote-server');
const accountProfile = require('../electron/services/account-profile');
const os = require('os');

describe('ARIAL Canonical Identity', () => {
  it('exposes canonical ARIAL metadata and creator Alfaaz Khan', () => {
    const id = getCanonicalIdentity();
    assert.equal(id.appName, 'ARIAL');
    assert.equal(id.desktopProduct, 'ARIAL');
    assert.equal(id.companionProduct, 'ARIAL Remote');
    assert.equal(id.creator, 'Alfaaz Khan');
    assert.ok(Array.isArray(id.capabilities) && id.capabilities.length >= 5);
    assert.ok(Array.isArray(id.rules) && id.rules.length >= 4);
  });

  it('builds runtime prompt block with configured providers and anti-spoof rules', () => {
    const block = buildIdentityPromptBlock({
      configuredProviders: ['Google Gemini', 'OpenRouter'],
      activeModel: 'gemini-2.5-flash',
    });
    assert.match(block, /Application Name: ARIAL/);
    assert.match(block, /Mobile Companion: ARIAL Remote/);
    assert.match(block, /Creator: Alfaaz Khan/);
    assert.match(block, /Google Gemini, OpenRouter/);
    assert.match(block, /gemini-2\.5-flash/);
    assert.match(block, /never as Ania or STONIC/i);
  });

  it('replaces Ania or STONIC names with ARIAL in default SOUL.md', () => {
    const s1 = buildDefaultSoulMarkdown('Ania');
    const s2 = buildDefaultSoulMarkdown('Stonic');
    assert.match(s1, /YOUR CHARACTER: ARIAL/);
    assert.match(s2, /YOUR CHARACTER: ARIAL/);
    assert.match(s1, /Alfaaz Khan/);
    assert.match(s1, /ARIAL Remote/);
  });

  it('applies identity guard even when custom user persona is provided', () => {
    const guarded = applyIdentityGuard('Speak concisely in English.', {
      configuredProviders: ['Google Gemini'],
    });
    assert.match(guarded, /CANONICAL IDENTITY: ARIAL/);
    assert.match(guarded, /Creator: Alfaaz Khan/);
    assert.match(guarded, /USER PERSONA PREFERENCES/);
    assert.match(guarded, /Speak concisely in English\./);
  });

  it('accountProfile uses canonical ARIAL persona', () => {
    const soul = accountProfile.generateSoulTemplate();
    assert.match(soul, /YOUR CHARACTER: ARIAL/);
    assert.match(soul, /Alfaaz Khan/);
    assert.equal(accountProfile.DEFAULT_CHARACTER, 'ARIAL');
  });

  it('voice sidecar prompt.md and work_prompt.md use ARIAL, Alfaaz Khan, and ARIAL Remote', () => {
    const promptMd = fs.readFileSync(path.join(__dirname, '..', 'resources', 'stonic-voice', 'prompt.md'), 'utf8');
    const workMd = fs.readFileSync(path.join(__dirname, '..', 'resources', 'stonic-voice', 'work_prompt.md'), 'utf8');
    assert.match(promptMd, /Alfaaz Khan/);
    assert.match(promptMd, /ARIAL Remote/);
    assert.doesNotMatch(promptMd, /Inventor Rajpoot/i);
    assert.match(workMd, /Alfaaz Khan/);
    assert.match(workMd, /ARIAL Remote/);
  });

  it('preserves all 10 holographic character profiles and voice mappings while blocking legacy product leakage', () => {
    const expectedIds = [
      'female_girlfriend',
      'female_partner',
      'female_bestie',
      'female_assistant',
      'female_listener',
      'female_soulmate',
      'male_jarvis',
      'male_boyfriend',
      'male_bro',
      'male_mentor',
    ];
    assert.deepEqual(Object.keys(KNOWN_CHARACTERS), expectedIds);
    for (const id of expectedIds) {
      const ch = KNOWN_CHARACTERS[id];
      assert.ok(ch.character && ch.role);
      assert.equal(ch.voiceName, ch.gender === 'male' ? 'Charon' : 'Aoede');
    }
    assert.equal(canonicalize('Stonic').characterId, 'female_girlfriend');
    assert.equal(canonicalize('Ania').characterId, 'female_girlfriend');
    assert.equal(canonicalize('male_jarvis').character, 'Jarvis');
  });

  it('sanitizes restored SOUL.md and stale session instructions without erasing character personality', () => {
    const stale = 'You are Stonic. Your name is Ania. Speak warmly with dry wit like Jarvis.';
    const cleaned = sanitizeLegacyIdentityText(stale);
    assert.match(cleaned, /You are ARIAL/);
    assert.match(cleaned, /Your name is ARIAL/);
    assert.match(cleaned, /like Jarvis/);

    const guarded = applyIdentityGuard(stale, { configuredProviders: ['Google Gemini'] });
    assert.match(guarded, /CANONICAL IDENTITY: ARIAL/);
    assert.match(guarded, /obsolete legacy name; the product is strictly ARIAL/);
    assert.doesNotMatch(guarded, /You are Stonic/i);
  });

  it('injects canonical ARIAL identity and active character into Gemini, NVIDIA, OpenRouter, and Anthropic adapters', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-prov-test-'));
    const origFetch = global.fetch;
    const captured = [];

    const makeServer = (provConfig, char = { characterId: 'male_jarvis', character: 'Jarvis', voiceName: 'Charon', role: 'AI butler' }) =>
      new RemoteServer({
        userDataDir: tmp,
        port: 0,
        getConfiguredProviders: () => provConfig,
        getActiveCharacter: () => char,
      });

    try {
      global.fetch = async (url, init) => {
        const body = JSON.parse(init.body);
        captured.push({ url, body });
        if (url.includes('generativelanguage.googleapis.com')) {
          return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'I am ARIAL.' }] } }] }), { status: 200 });
        }
        if (url.includes('anthropic.com')) {
          return new Response(JSON.stringify({ content: [{ text: 'I am ARIAL.' }] }), { status: 200 });
        }
        return new Response(JSON.stringify({ choices: [{ message: { content: 'I am ARIAL.' } }] }), { status: 200 });
      };

      const gSrv = makeServer({ providers: ['Google Gemini'], geminiKey: 'gk', activeModel: 'gemini-3.5-flash-lite' });
      const gRes = await gSrv._runAiInstruction('Introduce yourself.');
      assert.equal(gRes.ok, true);
      assert.match(captured.at(-1).body.systemInstruction.parts[0].text, /CANONICAL IDENTITY: ARIAL/);
      assert.match(captured.at(-1).body.systemInstruction.parts[0].text, /Active Character: Jarvis/);

      const nSrv = makeServer({ providers: ['NVIDIA'], nvidiaKey: 'nk' });
      const nRes = await nSrv._runAiInstruction('मज़ाक मत करो, तुम अपना नाम बताओ।');
      assert.equal(nRes.ok, true);
      assert.match(captured.at(-1).body.messages[0].content, /CANONICAL IDENTITY: ARIAL/);

      const oSrv = makeServer({ providers: ['OpenRouter'], openrouterKey: 'ok' });
      const oRes = await oSrv._runAiInstruction('Who are you?');
      assert.equal(oRes.ok, true);
      assert.match(captured.at(-1).body.messages[0].content, /CANONICAL IDENTITY: ARIAL/);

      const aSrv = makeServer({ providers: ['Anthropic Claude'], anthropicKey: 'ak' });
      const aRes = await aSrv._runAiInstruction('Who are you?');
      assert.equal(aRes.ok, true);
      assert.match(captured.at(-1).body.system, /CANONICAL IDENTITY: ARIAL/);
    } finally {
      global.fetch = origFetch;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('has zero legacy Stonic/Ania self-introduction prompts in renderer bundle', () => {
    const bundle = fs.readFileSync(path.join(__dirname, '..', 'dist', 'assets', 'index-arial.js'), 'utf8');
    assert.equal(bundle.includes('- **Stonic** is the app they opened to reach you'), false);
    assert.equal(bundle.includes('You never introduce yourself as "Stonic" or "ARIAL"'), false);
    assert.equal(bundle.includes('Visual Hub designer inside Stonic AI'), false);
    assert.equal(bundle.includes('useState({name:"Stonic",voiceId:null})'), false);
  });
});
