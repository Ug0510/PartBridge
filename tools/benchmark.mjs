import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { openNative } from '../lib/native.mjs';
import { coverage, lookup, seedGraph } from '../lib/graph.mjs';

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:8000/');
const published = JSON.parse(await readFile(new URL('../dist/catalog/catalog.json', import.meta.url)));
const answers = { 'rack-style': 'non-adjustable', 'roller-condition': 'reusable' };
const requests = [
  { brand: 'Kenmore', model: '665.1684993', part: '3372830', answers },
  { brand: 'Dacor', model: 'ED30', revision: 'B', component: 'upper-rack', answers: { 'prior-retrofit': 'original' } },
  { brand: 'Dacor', model: 'ED30', revision: 'C', component: 'upper-rack' },
  { brand: 'Whirlpool', model: 'WDF520PADM5', part: 'W10164198', answers },
];

function synthetic(total) {
  const catalog = structuredClone(published);
  const reference = catalog.cases.find(fit => fit.id === 'kenmore-6651684991-upper-rack');
  const artificial = Array.from({ length: Math.max(total - catalog.models.length, 0) }, (_, index) => ({
    id: 'synthetic:TEST' + index, brand: 'Synthetic', number: 'TEST-' + index, category: 'dishwasher',
  }));
  catalog.models.push(...artificial);
  catalog.cases.push(...artificial.map(model => ({
    ...reference, model: model.id, id: model.id + '-fit',
  })));
  return catalog;
}

const p95 = data => Number([...data].sort((a, b) => a - b)[Math.ceil(data.length * .95) - 1].toFixed(2));
const browser = await chromium.launch(process.env.PARTBRIDGE_CHROME_CHANNEL ? { channel: process.env.PARTBRIDGE_CHROME_CHANNEL } : {});
try {
  for (const total of [published.models.length, 100, 1000]) {
    const catalog = synthetic(total);
    const input = total === published.models.length ? requests : [
      ...requests,
      { brand: 'Synthetic', model: 'TEST-' + (total - published.models.length - 1), part: 'W11169039', answers },
    ];
    const started = performance.now();
    const native = openNative();
    const page = await browser.newPage();
    try {
      await seedGraph(native, catalog);
      const nativeCoverage = await coverage(native);
      const nativeBoot = performance.now() - started;
      const nativeResults = await Promise.all(input.map(request => lookup(native, request)));
      if (total !== published.models.length) {
        await page.route('**/catalog/catalog.json', route => route.fulfill({ json: catalog }));
      }
      await page.goto(url.href, { waitUntil: 'domcontentloaded' });
      const sample = await page.evaluate(async input => {
        const { createGraphClient } = await import(new URL('lib/client.mjs', document.baseURI).href);
        const client = createGraphClient();
        const start = performance.now();
        const models = await client.coverage();
        const coldMs = performance.now() - start;
        const results = await Promise.all(input.map(request => client.lookup(request)));
        const times = [];
        for (let index = 0; index < 40; index += 1) {
          const started = performance.now();
          await client.lookup(input[index % input.length]);
          times.push(performance.now() - started);
        }
        return { models, results, coldMs, times };
      }, input);
      assert.deepEqual(sample.models, nativeCoverage, 'Catalog coverage differs between runtimes.');
      assert.deepEqual(sample.results, nativeResults, 'Repair decisions differ between runtimes.');
      const nativeTimes = [];
      for (let index = 0; index < 40; index += 1) {
        const start = performance.now();
        await lookup(native, input[index % input.length]);
        nativeTimes.push(performance.now() - start);
      }
      console.log(JSON.stringify({
        kind: total === published.models.length ? 'published catalog' : 'synthetic load',
        models: total, fitRules: catalog.cases.length,
        nativeColdMs: Number(nativeBoot.toFixed(2)), nativeP95Ms: p95(nativeTimes),
        browserColdMs: Number(sample.coldMs.toFixed(2)), browserP95Ms: p95(sample.times),
      }));
    } finally {
      await page.close();
      native.close();
    }
  }
} finally {
  await browser.close();
}
