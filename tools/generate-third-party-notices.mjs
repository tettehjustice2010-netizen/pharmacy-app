// Writes public/third-party-notices.txt with the license text of every open-source package
// bundled into the app (runtime dependencies + the Workbox service-worker runtime).
// Run: node tools/generate-third-party-notices.mjs
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SKIP = new Set(['@capacitor/cli', 'vite-plugin-pwa']); // build tools, not shipped
const tree = JSON.parse(execSync('npm ls --omit=dev --all --json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const found = new Map();
const walk = (deps, viaSkip) => {
  for (const [name, info] of Object.entries(deps || {})) {
    const skip = viaSkip || SKIP.has(name);
    if (!skip && !found.has(name)) found.set(name, info.version);
    walk(info.dependencies, skip);
  }
};
walk(tree.dependencies, false);
// The generated service worker inlines Workbox runtime modules.
for (const dir of readdirSync('node_modules').filter((d) => d.startsWith('workbox-'))) {
  const pkg = JSON.parse(readFileSync(join('node_modules', dir, 'package.json'), 'utf8'));
  if (['workbox-core', 'workbox-precaching', 'workbox-routing', 'workbox-strategies', 'workbox-window'].includes(dir)) found.set(dir, pkg.version);
}

const out = [
  'My Pharmacy - Third-Party Software Notices',
  '==========================================',
  'My Pharmacy (c) JustSoft includes the open-source packages listed below.',
  'Each package is used under its own license, reproduced in full here.',
  '',
];
for (const name of [...found.keys()].sort()) {
  const dir = join('node_modules', name);
  if (!existsSync(join(dir, 'package.json'))) continue;
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  const text = file ? readFileSync(join(dir, file), 'utf8').trim() : `License: ${pkg.license ?? 'see package'} (no license file shipped with the package)`;
  out.push('-'.repeat(72), `${name} ${pkg.version} - ${pkg.license ?? 'UNKNOWN'}`, pkg.homepage ? `${pkg.homepage}` : '', '', text, '');
}
writeFileSync('public/third-party-notices.txt', out.join('\n'));
console.log(`Wrote notices for ${found.size} packages.`);
