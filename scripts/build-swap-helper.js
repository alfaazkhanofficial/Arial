'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const sourceFile = path.join(rootDir, 'electron', 'services', 'swap-helper.cs');
const devOutDir = path.join(rootDir, 'swap-helper-dist');
const devOutExe = path.join(devOutDir, 'swap-helper.exe');
const resOutExe = path.join(rootDir, 'resources', 'swap-helper.exe');

function findCsc() {
  const candidates = [
    path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function buildSwapHelper() {
  if (process.platform !== 'win32') {
    console.log('[build-swap-helper] Skipping Windows executable compilation on', process.platform);
    return { skipped: true };
  }
  if (!fs.existsSync(sourceFile)) {
    throw new Error(`Missing swap-helper source: ${sourceFile}`);
  }
  const csc = findCsc();
  if (!csc) {
    throw new Error('Could not find .NET Framework csc.exe to compile swap-helper.cs');
  }

  fs.mkdirSync(devOutDir, { recursive: true });
  fs.mkdirSync(path.dirname(resOutExe), { recursive: true });

  const args = [
    '/nologo',
    '/target:winexe',
    '/optimize+',
    '/platform:anycpu',
    '/reference:System.Web.Extensions.dll',
    `/out:${devOutExe}`,
    sourceFile,
  ];
  const res = spawnSync(csc, args, { encoding: 'utf8', windowsHide: true });
  if (res.status !== 0) {
    throw new Error(`csc.exe failed (${res.status}):\n${res.stdout}\n${res.stderr}`);
  }
  fs.copyFileSync(devOutExe, resOutExe);
  const size = fs.statSync(devOutExe).size;
  console.log(`[build-swap-helper] Built swap-helper.exe (${size} bytes) -> swap-helper-dist/ & resources/`);
  return { skipped: false, size, devOutExe, resOutExe };
}

if (require.main === module) {
  buildSwapHelper();
}

module.exports = { buildSwapHelper, findCsc, devOutExe, resOutExe };
