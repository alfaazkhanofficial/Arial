'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const activeCharacterService = require('../../electron/services/active-character');

function wrapPcmAsWav(pcmBuf, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuf.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuf.length, 40);
  return Buffer.concat([header, pcmBuf]);
}

function synthesizeWindowsSapiWav(cleanText, voiceName) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(null);
    const tmpWav = path.join(os.tmpdir(), `arial_tts_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.wav`);
    const gender = /charon|fenrir|orus|puck|jarvis|boyfriend|bro|mentor/i.test(String(voiceName || '')) ? 'Male' : 'MaleOrFemale';
    const selectHint = gender === 'Male' ? 'Male' : 'Female';
    const b64Text = Buffer.from(cleanText, 'utf8').toString('base64');
    const psScript = [
      'Add-Type -AssemblyName System.Speech;',
      '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;',
      `try { $s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::${selectHint}) } catch {};`,
      `$s.SetOutputToWaveFile('${tmpWav.replace(/'/g, "''")}');`,
      `$txt = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64Text}'));`,
      '$s.Speak($txt);',
      '$s.Dispose();',
    ].join(' ');

    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], { timeout: 15000 }, (err) => {
      try {
        if (err || !fs.existsSync(tmpWav)) return resolve(null);
        const wav = fs.readFileSync(tmpWav);
        if (wav.length < 64) return resolve(null);
        resolve({ audioBase64: wav.toString('base64'), mimeType: 'audio/wav', voiceSource: 'pc-windows-sapi' });
      } catch {
        resolve(null);
      } finally {
        try {
          if (fs.existsSync(tmpWav)) fs.unlinkSync(tmpWav);
        } catch {}
      }
    });
  });
}

function createPcVoiceSynthesizer({ paths, keyStore, getVoiceProfile } = {}) {
  return async function synthesizeVoice(text) {
    const cleanText = String(text || '').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 900);
    if (!cleanText) return null;

    const char = activeCharacterService.getActiveCharacter?.() || {};
    const profile = getVoiceProfile?.() || {};
    const voiceName = profile.voiceName || char.voiceName || 'Aoede';

    let apiKey = profile.geminiKey || process.env.GEMINI_API_KEY || '';
    if (!apiKey) {
      try {
        const res = keyStore?.readKey?.(paths.getSecretKeyPath(), ['apiKey', 'geminiKey', 'key']);
        if (res?.saved && res.value) apiKey = res.value;
      } catch {}
    }
    const candidateKeys = [apiKey, profile.geminiBackupKey].filter((k, idx, arr) => k && arr.indexOf(k) === idx);
    const ttsModels = [profile.ttsModel, 'gemini-3.8-flash-tts', 'gemini-2.5-flash-preview-tts', 'gemini-2.5-flash-tts']
      .filter((m, idx, arr) => m && arr.indexOf(m) === idx);

    for (const key of candidateKeys) {
      for (const model of ttsModels) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10_000);
        try {
          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
            {
              method: 'POST',
              signal: ctrl.signal,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: cleanText }] }],
                generationConfig: {
                  responseModalities: ['AUDIO'],
                  speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
                },
              }),
            }
          );
          if (!resp.ok) continue;
          const data = await resp.json();
          const inline = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
          if (!inline?.data) continue;
          const pcm = Buffer.from(inline.data, 'base64');
          if (pcm.length < 32) continue;
          const wav = inline.mimeType?.includes('wav') ? pcm : wrapPcmAsWav(pcm, 24000, 1, 16);
          if (wav.length > 750_000) continue; // Fall back cleanly to compact SAPI WAV if oversized
          return { audioBase64: wav.toString('base64'), mimeType: 'audio/wav', voiceSource: `pc-${model}-${voiceName}` };
        } catch {
        } finally {
          clearTimeout(timer);
        }
      }
    }

    return await synthesizeWindowsSapiWav(cleanText, voiceName);
  };
}

module.exports = { createPcVoiceSynthesizer, wrapPcmAsWav };
