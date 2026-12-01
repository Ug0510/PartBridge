import init, { RelateDb } from '../vendor/relate/relate.js';
import { coverage, lookup, seedGraph } from './graph.mjs';

let graph;
function loadGraph() {
  graph ??= (async () => {
    const response = await fetch(new URL('../catalog/catalog.json', import.meta.url));
    if (!response.ok) throw new Error('Catalog could not load.');
    const catalog = await response.json();
    await init();
    const database = new RelateDb();
    const engine = {
      query(cypher, params = {}) {
        const output = JSON.parse(database.execute(cypher, JSON.stringify(params)));
        if (output.error) throw new Error(JSON.stringify(output.error));
        return output.rows;
      },
    };
    try {
      await seedGraph(engine, catalog);
    } catch (error) {
      database.free();
      throw error;
    }
    return engine;
  })();
  return graph;
}

self.addEventListener('message', async ({ data }) => {
  const { id, action, input } = data;
  try {
    const engine = await loadGraph();
    let result;
    if (action === 'lookup') result = await lookup(engine, input);
    else if (action === 'coverage') result = await coverage(engine);
    else throw new Error('Unknown request.');
    self.postMessage({ id, result });
  } catch (error) {
    console.error('PartBridge graph request failed', error);
    self.postMessage({ id, failed: true });
  }
});
