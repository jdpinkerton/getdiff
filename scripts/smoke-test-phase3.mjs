import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

console.log('Testing Phase 3 Manifest V3 extension bundle…');

const manifestPath = resolve('dist-extension/manifest.json');
if (!existsSync(manifestPath)) {
  throw new Error('dist-extension/manifest.json not found!');
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (manifest.manifest_version !== 3) {
  throw new Error(`Expected manifest_version 3, got ${manifest.manifest_version}`);
}

console.log('Manifest V3 check passed. Extension name:', manifest.name);

// Verify required bundle artifacts
const requiredFiles = [
  'background.js',
  'content/tiktok.js',
  'content/youtube.js',
  'content/reddit.js',
  'content/bridge.js',
];

for (const file of requiredFiles) {
  const filePath = resolve('dist-extension', file);
  if (!existsSync(filePath)) {
    throw new Error(`Required extension file missing: ${file}`);
  }
  const size = readFileSync(filePath).length;
  console.log(`✓ ${file} present (${size} bytes)`);
}

console.log('\n Phase 3 Extension bundle tests passed successfully!');
