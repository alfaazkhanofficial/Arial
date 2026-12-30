'use strict';

const MARKER_PREFIX = '@@STONIC:1:';
const MARKER_SUFFIX = '@@';

function decodeMarkerPayload(rawB64) {
  try {
    const pad = rawB64.length % 4 === 0 ? '' : '='.repeat(4 - (rawB64.length % 4));
    const b64 = String(rawB64 || '').replace(/-/g, '+').replace(/_/g, '/') + pad;
    const json = Buffer.from(b64, 'base64').toString('utf8');
    return JSON.parse(json);
  } catch {
    return {};
  }
}

function expandVisualDesigner(payload = {}) {
  return [
    'You are the Visual Hub designer for ARIAL, a desktop AI assistant.',
    'Generate a single, complete, self-contained HTML5 document for the Visual Hub panel.',
    '',
    'REQUIREMENTS:',
    '- Output RAW HTML only (no markdown code fences like ```html, no explanation before or after).',
    '- Include <!DOCTYPE html>, <html>, <head> with <title>...</title> and <meta name="description" content="...">, <style>, and <body>.',
    '- Use a sleek dark sci-fi telemetry aesthetic matching ARIAL: background #060b14 / #0b1322, crisp subtle borders rgba(56,189,248,0.22), glowing cyan #38bdf8 & emerald #34d399 accents, clean system/Inter/monospace typography, high contrast readable text.',
    '- Build rich, genuinely informative, interactive visuals: detailed inline SVG diagrams/blueprints/schematics with clear callout labels, interactive tabs or hover tooltips/controls where helpful, structured cards/metrics, and responsive CSS layout that fits cleanly inside an iframe without horizontal overflow.',
    '- Keep all CSS and JS inline inside the single HTML document; do NOT rely on external CDNs or network scripts.',
    '- Ensure every <script> and <style> tag is properly closed.',
  ].join('\n');
}

function expandWorldBrief(payload = {}) {
  const name = String(payload?.name || 'the user').trim() || 'the user';
  const items = Number(payload?.items) > 0 ? Math.min(5, Number(payload.items)) : 3;
  return [
    `You prepare the daily "Your World" intelligence brief for ${name}.`,
    'You have Read/Glob/Grep tools (scoped to memory notes if provided) and web_search.',
    `Do up to ${items} focused web searches if helpful, based on the user's profile, memories, location, and current events.`,
    '',
    'OUTPUT FORMAT (STRICT):',
    'Reply ONLY with a single valid JSON object (no markdown fences, no commentary outside the JSON):',
    '{',
    '  "status": "ready",',
    '  "summary": "A concise 1-2 sentence overview of today\'s brief.",',
    '  "items": [',
    '    {',
    '      "title": "Short crisp headline (max 60 chars)",',
    '      "point": "Specific, factual 1-2 sentence takeaway with concrete names/dates/numbers (max 240 chars).",',
    '      "ref": 1,',
    '      "source": "Publisher name",',
    '      "place": "City or Country",',
    '      "lat": 37.7749,',
    '      "lon": -122.4194',
    '    }',
    '  ]',
    '}',
    '',
    'RULES:',
    `- Return up to ${items} distinct, real items (each with title >= 3 chars and point >= 12 chars).`,
    '- Set "ref" to the 1-based source number [1], [2], ... returned by web_search when citing a search result.',
    '- Provide accurate approximate "lat" and "lon" numbers for each item\'s "place" so the 3D globe can pin it.',
    '- If nothing noteworthy is found, return {"status":"quiet","items":[],"summary":""}.',
  ].join('\n');
}

function expandAppAwareness(payload = {}) {
  return [
    'You are ARIAL Awareness, deciding whether and how to speak proactively based on the user\'s current desktop context.',
    `Current context JSON: ${JSON.stringify(payload)}`,
    'Keep responses brief, natural, warm, and directly relevant to what is happening on screen or in recent activity.',
  ].join('\n');
}

function expandAppCharacter(payload = {}) {
  const name = String(payload?.name || 'ARIAL');
  const gender = payload?.gender === 'male' ? 'male' : 'female';
  const prompt = String(payload?.prompt || '').trim();
  const callsYou = payload?.callsYou ? `Address the user as "${payload.callsYou}".` : '';
  return [
    `You are ${name} (${gender}), a personal AI companion living inside ARIAL on Windows.`,
    callsYou,
    prompt,
  ].filter(Boolean).join('\n');
}

function expandAppMemory(payload = {}) {
  const card = String(payload?.card || '').trim();
  return card ? `USER MEMORY CARD:\n${card}` : '';
}

function expandAppFirstTalk(payload = {}) {
  const told = String(payload?.told || '').trim();
  if (!told) return '';
  return `FIRST CONVERSATION CONTEXT: The user previously shared: "${told}".`;
}

function expandPromptMarkers(text) {
  if (typeof text !== 'string' || !text.includes(MARKER_PREFIX)) return text;
  return text.replace(/@@STONIC:1:([A-Za-z0-9._-]+):([A-Za-z0-9_-]*)@@/g, (_full, marker, b64) => {
    const payload = decodeMarkerPayload(b64);
    switch (marker) {
      case 'visual.designer':
        return expandVisualDesigner(payload);
      case 'world.brief':
        return expandWorldBrief(payload);
      case 'app.awareness':
        return expandAppAwareness(payload);
      case 'app.character':
        return expandAppCharacter(payload);
      case 'app.memory':
        return expandAppMemory(payload);
      case 'app.first-talk':
        return expandAppFirstTalk(payload);
      default:
        return JSON.stringify(payload);
    }
  });
}

module.exports = {
  MARKER_PREFIX,
  MARKER_SUFFIX,
  expandPromptMarkers,
  decodeMarkerPayload,
};
