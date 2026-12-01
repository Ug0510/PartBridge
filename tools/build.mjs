import { cp, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { releaseCatalog } from './release-catalog.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const staging = await mkdtemp(join(root, '.dist-'));
try {
  const catalog = await releaseCatalog();
  const vendor = join(staging, 'vendor', 'relate');
  await Promise.all(['catalog', 'lib', 'vendor/relate'].map(dir => mkdir(join(staging, dir), { recursive: true })));
  const siteFiles = ['index.html', 'home.css', 'home.js', 'story.css', 'story.js', 'assets'];
  const runtime = ['lib/client.mjs', 'lib/graph.mjs', 'lib/worker.mjs'];
  const wasm = ['relate.js', 'relate_bg.wasm', 'snippets'];
  await Promise.all([
    ...[...siteFiles, ...runtime].map(entry => cp(join(root, entry), join(staging, entry), { recursive: true })),
    ...wasm.map(entry => cp(join(root, 'node_modules/@relate/relate-wasm', entry), join(vendor, entry), { recursive: true })),
    writeFile(join(staging, 'catalog/catalog.json'), JSON.stringify(catalog)),
    writeFile(join(staging, '.nojekyll'), ''),
  ]);
  await rm(join(root, 'dist'), { recursive: true, force: true });
  await rename(staging, join(root, 'dist'));
  console.log('Built PartBridge with %d exact model numbers and %d fit rules.', catalog.models.length, catalog.cases.length);
} finally {
  await rm(staging, { recursive: true, force: true });
}
