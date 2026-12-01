import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, describe, it } from 'node:test';
import { lookup, seedGraph } from '../lib/graph.mjs';
import { openNative } from '../lib/native.mjs';

const seedFile = new URL('../catalog/seed.json', import.meta.url);
const kenmore = { brand: 'Kenmore', model: '665.1684991', component: 'upper-rack' };
const dacor = { brand: 'Dacor', model: 'ED30', component: 'upper-rack' };
const fixedRack = { 'rack-style': 'non-adjustable' };
const usableRollers = { ...fixedRack, 'roller-condition': 'reusable' };

describe('source-backed upper-rack decisions in the native Relate graph', () => {
  let graph;

  before(async () => {
    const catalog = JSON.parse(await readFile(seedFile, 'utf8'));
    graph = await openNative();
    await seedGraph(graph, catalog);
  });
  after(async () => { await graph?.close(); });

  it('returns the replacement for the exact Kenmore model with usable original rollers', async () => {
    const result = await lookup(graph, { ...kenmore, answers: usableRollers });
    assert.equal(result.status, 'verified');
    assert.equal(result.part.number, 'W11838893');
    assert.ok(result.requirements.length, 'the roller transfer belongs in the recommendation');
    assert.ok(result.evidence.length >= 2, 'the exact fit and the roller rule require evidence');
  });

  it('asks each fit question until the Kenmore installation can be resolved', async () => {
    const first = await lookup(graph, { ...kenmore, answers: {} });
    assert.equal(first.status, 'need-answer');
    assert.ok(first.question);
    const second = await lookup(graph, { ...kenmore, answers: fixedRack });
    assert.equal(second.status, 'need-answer');
    assert.ok(second.question);
    assert.notDeepEqual(first.question, second.question);
  });

  for (const answers of [
    { 'rack-style': 'adjustable' }, { 'rack-style': 'unknown' },
    { ...fixedRack, 'roller-condition': 'missing-or-damaged' },
    { ...fixedRack, 'roller-condition': 'unknown' },
    { ...fixedRack, 'roller-condition': 'invented-answer' }
  ]) {
    it(`withholds the Kenmore shopping list for ${Object.values(answers).join(' / ')}`, async () => {
      const result = await lookup(graph, { ...kenmore, answers });
      assert.ok(['unverified', 'need-answer'].includes(result.status), result.status);
    });
  }

  for (const revision of ['A', 'B']) {
    it(`requires retrofit kit 106544 for the original Dacor ED30 revision ${revision} slides`, async () => {
      const result = await lookup(graph, { ...dacor, revision, answers: { 'prior-retrofit': 'original' } });
      assert.equal(result.status, 'verified');
      assert.equal(result.part.number, '106543-01');
      assert.ok(result.requirements.some(item => item.number === '106544'));
      assert.ok(result.evidence.length);
    });

    it(`omits the retrofit kit after the revision ${revision} retrofit has been completed`, async () => {
      const result = await lookup(graph, { ...dacor, revision, answers: { 'prior-retrofit': 'replaced' } });
      assert.equal(result.status, 'verified');
      assert.equal(result.part.number, '106543-01');
      assert.ok(!result.requirements.some(item => item.number === '106544'));
    });

    it(`rejects the excluded rack even with complete installation answers for revision ${revision}`, async () => {
      const result = await lookup(graph, { ...dacor, revision, part: '100979', answers: { 'prior-retrofit': 'replaced' } });
      assert.equal(result.status, 'incompatible');
      assert.ok(result.evidence.length);
    });
  }

  it('distinguishes a missing revision, an undocumented revision, and unknown repair history', async () => {
    const missing = await lookup(graph, { ...dacor, answers: { 'prior-retrofit': 'replaced' } });
    assert.equal(missing.status, 'need-revision');
    const undocumented = await lookup(graph, { ...dacor, revision: 'C', answers: { 'prior-retrofit': 'replaced' } });
    assert.equal(undocumented.status, 'unsupported');
    const unknown = await lookup(graph, { ...dacor, revision: 'A', answers: { 'prior-retrofit': 'unknown' } });
    assert.ok(['unverified', 'need-answer'].includes(unknown.status), unknown.status);
  });

  it('does not transfer a verified part number to a lookalike appliance or another component', async () => {
    for (const override of [
      { model: '665.1684999' }, { model: '665.168499' },
      { brand: 'Dacor' }, { component: 'lower-rack' }
    ]) {
      const result = await lookup(graph, { ...kenmore, ...override, part: 'W11838893', answers: usableRollers });
      assert.notEqual(result.status, 'verified', JSON.stringify(override));
    }
  });

  it('does not order an unknown part just because the model and component match', async () => {
    const result = await lookup(graph, { ...kenmore, part: 'NO-SUCH-PART', answers: usableRollers });
    assert.ok(['unsupported', 'unverified', 'incompatible'].includes(result.status), result.status);
  });

  it('stores the documented Whirlpool supersession and its supporting source in Relate', async () => {
    const rows = await graph.query(`
      MATCH (older:Part {number: 'W11169039'})-[edge:REPLACED_BY]->(newer:Part)
      RETURN newer.number AS number, edge.evidence AS evidence
    `);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].number, 'W11838893');
    assert.ok(rows[0].evidence.includes('whirlpool-parts-w11838893'));
  });

  it('resolves the documented W11169039 upper rack for the exact Kenmore model', async () => {
    const result = await lookup(graph, { ...kenmore, part: 'W11169039', answers: usableRollers });
    assert.equal(result.status, 'verified');
    assert.deepEqual(result.replacementPath, ['W11169039', 'W11838893']);
    assert.equal(result.part.number, 'W11838893');
    assert.ok(result.requirements.some(item => item.type === 'reuse'));
    const hosts = result.evidence.map(source => new URL(source.url).hostname);
    assert.ok(hosts.includes('www.whirlpoolparts.com'));
    assert.ok(hosts.includes('www.deyparts.com') || hosts.includes('www.partsimple.com'));
  });

  it('separates seller stock age from the compatible Dacor part number', async () => {
    const selection = { ...dacor, revision: 'B', answers: { 'prior-retrofit': 'original' } };
    const historical = await lookup(graph, selection, { now: Date.parse('2026-12-01T12:00:00Z') });
    assert.equal(historical.status, 'verified');
    assert.ok(historical.listings.some(listing => listing.availability === 'unavailable'));
    for (const now of ['2027-01-01T12:00:00Z', '2025-01-01T12:00:00Z']) {
      const result = await lookup(graph, selection, { now: Date.parse(now) });
      assert.equal(result.status, 'verified');
      assert.equal(result.part.number, '106543-01');
      assert.ok(result.listings.length);
      assert.ok(result.listings.every(listing => listing.availability === 'check-seller'), now);
      const kit = result.requirements.find(item => item.number === '106544');
      assert.ok(kit.listings.length);
      assert.ok(kit.listings.every(listing => listing.availability === 'check-seller'));
    }
  });

  it('accepts display punctuation but refuses malformed identifiers and unsupported residual inputs', async () => {
    const formatted = await lookup(graph, { ...kenmore, model: ' 665 1684991 ', brand: 'KEnMore', answers: usableRollers });
    assert.equal(formatted.status, 'verified');
    for (const input of [
      null, {}, { ...kenmore, model: [] },
      { ...kenmore, model: '665'.repeat(25) },
      { ...kenmore, model: '665.1684991 / similar' },
      { ...kenmore, part: { number: 'W11838893' } },
      { ...kenmore, revision: 'X' }
    ]) {
      const rejected = await lookup(graph, input);
      assert.equal(rejected.status, 'unsupported', JSON.stringify(input));
    }
  });
});

// These fixtures intentionally change the graph to simulate incomplete or contradictory
// importer output. They are rebuilt in memory for each test and never enter the public store.
async function withTestGraph(run, customize) {
  const catalog = JSON.parse(await readFile(seedFile, 'utf8'));
  if (customize) customize(catalog);
  const graph = await openNative();
  try {
    await seedGraph(graph, catalog);
    await run(graph);
  } finally {
    await graph.close();
  }
}

const originalDacor = { ...dacor, revision: 'A', answers: { 'prior-retrofit': 'original' } };
const originalDacorId = 'dacor-ed30-a-upper-rack';

describe('proof failures in isolated graphs', () => {
  it('withholds the recommendation when installation evidence survives but the exact fit evidence is missing', async () => {
    await withTestGraph(async graph => {
      await graph.query(`
        MATCH (fit:FitRule {id: $id})-[e:SUPPORTED_BY]->(source:Source)
        WHERE source.id = 'repair-clinic-kenmore-6651684991-rack'
        DELETE e
      `, { id: 'kenmore-6651684991-upper-rack' });
      const result = await lookup(graph, { ...kenmore, answers: usableRollers });
      assert.equal(result.status, 'unverified');
    });
  });

  it('withholds the shopping list when a conditional kit loses its source', async () => {
    await withTestGraph(async graph => {
      await graph.query(`
        MATCH (:FitRule {id: $id})-[:REQUIRES]->(:RuleStep)-[e:SUPPORTED_BY]->(:Source)
        DELETE e
      `, { id: originalDacorId });
      const result = await lookup(graph, originalDacor);
      assert.equal(result.status, 'unverified');
    });
  });

  it('withholds the shopping list when a required kit is missing its part reference', async () => {
    await withTestGraph(async graph => {
      await graph.query(`
        MATCH (:FitRule {id: $id})-[:REQUIRES]->(:RuleStep)-[e:USES_PART]->(:Part)
        DELETE e
      `, { id: originalDacorId });
      const result = await lookup(graph, originalDacor);
      assert.equal(result.status, 'unverified');
    });
  });

  it('withholds an incompatibility claim if the only source for the exclusion was removed', async () => {
    await withTestGraph(async graph => {
      await graph.query('MATCH (s:Source {id: $id}) DETACH DELETE s', { id: 'dacor-ed30-catalog-p9' });
      const result = await lookup(graph, { ...originalDacor, part: '100979' });
      assert.equal(result.status, 'unverified');
    });
  });

  it('rejects competing model-specific fit rules even when their question answers agree', async () => {
    await withTestGraph(async graph => {
      const result = await lookup(graph, originalDacor);
      assert.equal(result.status, 'unverified');
    }, catalog => {
      const original = catalog.cases.find(fit => fit.id === originalDacorId);
      catalog.cases.push({ ...original, id: 'fixture-competing-fit', part: 'dacor:100979' });
    });
  });
});

function addTestChain(catalog) {
  const fit = catalog.cases.find(fit => fit.id === 'kenmore-6651684991-upper-rack');
  const sourceId = 'fixture-legacy-model-fit';
  catalog.sources.push({ id: sourceId, title: 'Test-only model catalog', url: 'https://example.org/test-model', kind: 'manufacturer' });
  catalog.parts.push({ id: 'fixture:FR1', number: 'FR1', brand: 'Fixture', name: 'Test-only original upper rack' });
  fit.legacy = [...fit.legacy, 'fixture:FR1'];
  fit.evidence = [...fit.evidence, sourceId];
  catalog.replacements.push({ from: 'fixture:FR1', to: 'whirlpool:W11169039', evidence: [sourceId] });
}

describe('source-backed replacement traversal', () => {
  const selection = { ...kenmore, part: 'FR1', answers: usableRollers };
  it('traverses two sourced edges from a fixture original through the documented Whirlpool replacement', async () => {
    await withTestGraph(async graph => {
      const result = await lookup(graph, selection);
      assert.equal(result.status, 'verified');
      assert.deepEqual(result.replacementPath, ['FR1', 'W11169039', 'W11838893']);
      const sources = result.evidence.map(item => item.id);
      assert.ok(sources.includes('fixture-legacy-model-fit'));
      assert.ok(sources.includes('whirlpool-parts-w11838893'));
    }, addTestChain);
  });

  it('rejects a replacement chain when its original is not evidenced for the requested model', async () => {
    await withTestGraph(async graph => {
      const result = await lookup(graph, selection);
      assert.equal(result.status, 'unverified');
    }, catalog => {
      addTestChain(catalog);
      catalog.cases.find(fit => fit.id === 'kenmore-6651684991-upper-rack').legacy = [];
    });
  });

  it('rejects a two-hop chain when one supersession edge cites a missing source', async () => {
    await withTestGraph(async graph => {
      const result = await lookup(graph, selection);
      assert.equal(result.status, 'unverified');
    }, catalog => {
      addTestChain(catalog);
      catalog.replacements.find(edge => edge.from === 'fixture:FR1').evidence = ['missing-source'];
    });
  });
});
