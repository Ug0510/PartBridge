import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { mergeCatalogs, validateCatalog } from '../lib/catalog.mjs';
import { coverage, lookup, seedGraph } from '../lib/graph.mjs';
import { openNative } from '../lib/native.mjs';
import { releaseCatalog } from '../tools/release-catalog.mjs';

const seed = JSON.parse(await readFile(new URL('../catalog/seed.json', import.meta.url)));
const catalog = await releaseCatalog();
const confirmedRollers = { 'rack-style': 'non-adjustable', 'roller-condition': 'reusable' };

test('every published exact model appears once in the graph coverage', async () => {
  const graph = openNative();
  try {
    await seedGraph(graph, catalog);
    const expected = catalog.models.map(model => model.brand + ' ' + model.number).sort();
    const actual = (await coverage(graph)).models.map(model => model.brand + ' ' + model.number).sort();
    assert.deepEqual(actual, expected);
    assert.ok(actual.length >= 20);
  } finally {
    graph.close();
  }
});

test('the release graph answers documented two-hop and conditional kit cases', async () => {
  const graph = openNative();
  try {
    await seedGraph(graph, catalog);
    const cases = [
      [{ model: '665.1684993', part: '3372830', answers: confirmedRollers },
        'W11838893', ['3372830', 'W11169039', 'W11838893'], null],
      [{ brand: 'Whirlpool', model: 'WDF520PADM5', part: 'W10164198', answers: confirmedRollers },
        'W11838893', ['W10164198', 'W11838893'], null],
      [{ model: 'WDT730PAHZ0', part: 'W10525646', answers: { 'lower-roller-condition': 'missing-or-damaged' } },
        'W11836636', ['W10525646', 'W11836636'], 'WPW10082868'],
      [{ model: 'WDP540HAMZ0', part: 'W10491331', answers: { 'spray-arm-style': 'geared' } },
        'WPW10491331', ['W10491331', 'WPW10491331'], 'WPW10455271'],
    ];
    for (const [input, sku, path, need] of cases) {
      const output = await lookup(graph, input);
      assert.equal(output.status, 'verified');
      assert.equal(output.part.number, sku);
      assert.deepEqual(output.replacementPath, path);
      assert.equal(output.requirements[0]?.number, need);
      assert.ok(output.evidence.length >= 2);
    }
    const wrongRevision = await lookup(graph, { model: 'WDF520PADM9', part: 'W10164198', answers: confirmedRollers });
    assert.equal(wrongRevision.status, 'unsupported');
  } finally {
    graph.close();
  }
});

test('import rejects contradictory revisions, deleted citations and invalid URLs', () => {
  const repeat = structuredClone(seed);
  repeat.cases.push({ ...repeat.cases[0], id: 'another-fit' });
  assert.throws(() => validateCatalog(repeat), /Duplicate record/);
  const unsourced = structuredClone(seed);
  unsourced.cases[0].requirements[0].evidence = ['missing-source'];
  assert.throws(() => validateCatalog(unsourced), /approved source IDs/);
  const badProtocol = structuredClone(seed);
  badProtocol.sources[0].url = 'javascript:alert(1)';
  assert.throws(() => validateCatalog(badProtocol), /source URL/);
});

test('reviewed imports deduplicate identical data but reject drift and cycles', () => {
  assert.deepEqual(mergeCatalogs([seed, seed]), seed);
  const conflicting = structuredClone(seed);
  conflicting.sources[0].url = 'https://example.com/replacement';
  assert.throws(() => mergeCatalogs([seed, conflicting]), /require review/);
  const cycle = structuredClone(seed);
  const edge = seed.replacements[0];
  cycle.replacements.push({ from: edge.to, to: edge.from, evidence: edge.evidence });
  assert.throws(() => validateCatalog(cycle), /Circular replacement path/);
});
