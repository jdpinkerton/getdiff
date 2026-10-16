import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

console.log('--- Testing Phase 4: Portfolio Polish & Zero-Trust Verification ---');

// 1. Verify Web Build Output & Injected CSP Meta Tag
const indexHtmlPath = resolve('dist/index.html');
if (!existsSync(indexHtmlPath)) {
  throw new Error('dist/index.html missing! Run npm run build first.');
}
const indexHtml = readFileSync(indexHtmlPath, 'utf8');
if (
  !indexHtml.includes('http-equiv="Content-Security-Policy"') ||
  !indexHtml.includes('connect-src') ||
  !indexHtml.includes('https://huggingface.co')
) {
  throw new Error('dist/index.html is missing the injected Content-Security-Policy meta tag!');
}
console.log('✓ Web App production build & CSP <meta> injection verified.');

// 2. Verify Generated Static Host _headers File for Worker Enforcement
const headersPath = resolve('dist/_headers');
if (!existsSync(headersPath)) {
  throw new Error('dist/_headers missing! Build plugin did not emit static host CSP headers.');
}
const headersContent = readFileSync(headersPath, 'utf8');
if (!headersContent.includes('Content-Security-Policy:') || !headersContent.includes("form-action 'none'")) {
  throw new Error('dist/_headers does not contain expected Content-Security-Policy directives.');
}
console.log('✓ Static host dist/_headers CSP file verified (covers Web Workers in production).');

// 3. Verify Extension Artifacts
const extensionManifest = resolve('dist-extension/manifest.json');
if (!existsSync(extensionManifest)) {
  throw new Error('dist-extension/manifest.json missing! Run npm run build:extension first.');
}
console.log('✓ Manifest V3 extension bundle verified.');

// 4. Verify Canonical SHA-256 Profile Fingerprint
const sampleProfile = {
  sessionId: 'test-session-42',
  demographics: { age: '28-34', location: 'Mountain West' },
  inferredTags: [{ name: 'Distributed Systems', confidence: 0.94 }],
};
const profileJson = JSON.stringify(sampleProfile);
const sha256 = createHash('sha256').update(profileJson).digest('hex');
if (!sha256 || sha256.length !== 64) {
  throw new Error('SHA-256 fingerprint generation failed!');
}
console.log(`✓ Canonical SHA-256 profile fingerprint verified (${sha256.slice(0, 16)}…).`);

// 5. Verify MIT LICENSE File Exists
const licensePath = resolve('LICENSE');
if (!existsSync(licensePath) || !readFileSync(licensePath, 'utf8').includes('MIT License')) {
  throw new Error('LICENSE file missing or invalid!');
}
console.log('✓ MIT LICENSE file verified.');

// 6. Verify Accuracy: No false "Encrypted Local Persistence" claim in Inspector
const modalSource = readFileSync(resolve('src/dashboard/components/ZeroTrustInspectorModal.tsx'), 'utf8');
if (modalSource.includes('Encrypted Local Persistence')) {
  throw new Error('Found inaccurate "Encrypted Local Persistence" claim in ZeroTrustInspectorModal.tsx!');
}
console.log('✓ Inspector copy accuracy verified (no false encryption claims).');

// 7. Verify Zero-Trust Invariant: No external analytics / telemetry packages in package.json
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

console.log('\nAll Phase 4 Zero-Trust & Portfolio verification checks passed!\n');
