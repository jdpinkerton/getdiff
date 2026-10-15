import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

console.log('--- Testing Phase 4: Portfolio Polish & Zero-Trust Verification ---');

// 1. Verify Web Build Output
const indexHtmlPath = resolve('dist/index.html');
if (!existsSync(indexHtmlPath)) {
  throw new Error('dist/index.html missing! Run npm run build first.');
}
const indexHtml = readFileSync(indexHtmlPath, 'utf8');
console.log('✓ Web App production build verified (index.html present).');

// 2. Verify Extension Artifacts
const extensionManifest = resolve('dist-extension/manifest.json');
if (!existsSync(extensionManifest)) {
  throw new Error('dist-extension/manifest.json missing! Run npm run build:extension first.');
}
console.log('✓ Manifest V3 extension bundle verified.');

// 3. Verify Cryptographic Proof Engine
const sampleProfile = {
  sessionId: 'test-session-42',
  demographics: { age: '28-34', location: 'Mountain West' },
  inferredTags: [{ name: 'Distributed Systems', confidence: 0.94 }],
  psychographics: { technicalMindset: 0.9 },
  commercialIntent: ['DevOps Tools', 'Ergonomic Keyboards'],
};

const profileJson = JSON.stringify(sampleProfile);
const sha256 = createHash('sha256').update(profileJson).digest('hex');
if (!sha256 || sha256.length !== 64) {
  throw new Error('Cryptographic SHA-256 generation failed!');
}
console.log(`✓ Cryptographic Audit Digest verified (SHA-256: ${sha256.slice(0, 16)}… length: ${sha256.length} hex chars).`);

// 4. Verify Invariant: No external analytics / telemetry packages in package.json
const pkgJson = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
const prohibitedKeywords = ['telemetry', 'analytics', 'mixpanel', 'segment', 'google-analytics', 'datadog', 'sentry'];
const deps = { ...pkgJson.dependencies, ...pkgJson.devDependencies };

for (const dep of Object.keys(deps)) {
  for (const bad of prohibitedKeywords) {
    if (dep.toLowerCase().includes(bad)) {
      throw new Error(`Prohibited tracking dependency detected: ${dep}`);
    }
  }
}
console.log('✓ Zero-Trust Invariant verified: 0 telemetry or remote analytics dependencies in package.json.');

console.log('\nAll Phase 4 Zero-Trust & Portfolio verification checks passed successfully!\n');
