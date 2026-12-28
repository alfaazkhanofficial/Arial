'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const releaseDir = path.join(root, 'release');

if (!fs.existsSync(releaseDir)) {
  throw new Error('release/ directory does not exist.');
}

const files = fs.readdirSync(releaseDir).filter((f) => /\.(exe|msi|yml|blockmap)$/i.test(f));
const sums = [];
let primaryExe = null;

for (const name of files) {
  const full = path.join(releaseDir, name);
  const stat = fs.statSync(full);
  if (!stat.isFile()) continue;
  const hash = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
  sums.push(`${hash}  ${name}`);
  if (/Setup.*\.exe$/i.test(name) || (!primaryExe && /\.exe$/i.test(name))) {
    primaryExe = { name, size: stat.size, sha256: hash };
  }
}

fs.writeFileSync(path.join(releaseDir, 'SHA256SUMS.txt'), sums.join('\n') + '\n', 'utf8');

if (primaryExe) {
  const manifest = {
    version: pkg.version,
    productName: pkg.productName || 'ARIAL',
    releaseDate: new Date().toISOString(),
    file: primaryExe.name,
    size: primaryExe.size,
    sha256: primaryExe.sha256,
    minDesktopProtocol: 1,
    releaseNotes: `ARIAL Gen 1 (${pkg.version}) Windows release`,
  };
  fs.writeFileSync(path.join(releaseDir, 'latest-pc.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
}

console.log(`Generated SHA256SUMS.txt (${sums.length} artifacts) and latest-pc.json.`);
