import { mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openNative } from '../lib/native.mjs';
import { seedGraph } from '../lib/graph.mjs';
import { validateCatalog } from '../lib/catalog.mjs';
import { releaseCatalog } from './release-catalog.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const outputPath = resolve(process.argv[3] ?? join(root, 'catalog/partbridge.rl'));
const catalog = process.argv[2]
  ? validateCatalog(JSON.parse(await readFile(resolve(process.argv[2]), 'utf8')))
  : await releaseCatalog();
const temporaryDirectory = await mkdtemp(join(dirname(outputPath), '.partbridge-'));
const temporaryStore = join(temporaryDirectory, 'graph.rl');

try {
  const writer = openNative(temporaryStore);
  try {
    await seedGraph(writer, catalog);
    const [counts] = writer.query('MATCH (:ApplianceModel)<-[:APPLIES_TO]-(fit:FitRule)-[:COMPATIBLE_WITH]->(:Part) RETURN count(fit) AS fits');
    if (Number(counts.fits) !== catalog.cases.length) {
      throw new Error('The number of graph fit rules differs from the catalog.');
    }
    writer.checkpoint();
  } finally {
    writer.close();
  }
  await rename(temporaryStore, outputPath);
  console.log('Built %s with %d models and %d fit rules', outputPath, catalog.models.length, catalog.cases.length);
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}
