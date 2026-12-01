import { readFile } from 'node:fs/promises';
import { mergeCatalogs } from '../lib/catalog.mjs';

const read = name => readFile(new URL('../catalog/' + name, import.meta.url), 'utf8').then(JSON.parse);

export async function releaseCatalog() {
  const [seed, additional, { groups }] = await Promise.all([
    read('seed.json'), read('candidates.json'), read('whirlpool-model-groups.json'),
  ]);

  const rackListing = seed.sources.find(source => source.id === 'whirlpool-parts-w11838893');
  const example = seed.cases.find(fit => fit.id === 'kenmore-6651684991-upper-rack');
  const expansion = { version: 1, sources: [], models: [], parts: [], replacements: [], cases: [], listings: [] };
  const replacementNumbers = new Set(['W10826746', 'W10164198']);
  const originals = new Set();

  for (const group of groups) {
    const number = group.oldPart;
    if (!replacementNumbers.has(number)) throw new Error('The documented replacement group needs an explicit rule.');
    const part = 'whirlpool:' + number;
    if (!originals.has(number)) {
      originals.add(number);
      expansion.parts.push({ id: part, brand: 'Whirlpool', number, name: 'Original upper rack assembly' });
      expansion.replacements.push({ from: part, to: example.part, evidence: [rackListing.id] });
    }
    expansion.sources.push(group.source);
    for (const number of group.models) {
      const id = 'whirlpool:' + number;
      const source = group.source.id;
      expansion.models.push({ id, brand: 'Whirlpool', number, category: 'dishwasher' });
      expansion.cases.push({
        ...example,
        id: number.toLowerCase() + '-upper-rack',
        model: id,
        title: 'Upper rack',
        legacy: [part],
        evidence: [source, rackListing.id],
        blocks: example.blocks.map(block => ({
          ...block, evidence: [rackListing.id],
        })),
      });
    }
  }
  return mergeCatalogs([seed, additional, expansion]);
}
