# How PartBridge reaches a parts decision

An appliance model scopes the search. A part number can identify successive replacements, while a physical detail on the customer’s installed rack can change what must be ordered or reused. The graph keeps a source for each of those claims.

## Catalog to browser

```mermaid
flowchart LR
  A["Reviewed cases and model-group PDFs"] --> B["Merge and validate the release catalog"]
  Q["Discovery API"] --> R["Quarantined candidates"]
  B --> J["Website catalog JSON"]
  J --> W["Browser worker · Relate WASM"]
  B --> S["Native single-file Relate store"]
  U["Model, original part and hardware answers"] --> W
  W --> D["Parts, conditions, sources and seller links"]
```

The release builder merges the reviewed records in `catalog/seed.json`, `catalog/candidates.json`, and `catalog/whirlpool-model-groups.json`. Each Whirlpool expansion group names the exact models, the original rack, and a manufacturer PDF that lists them. Only documented original rack numbers can inherit the replacement rule. Validation checks identifier uniqueness, source references, answer conditions, replacement cycles, conflicting data, and duplicate fit scopes. Release inputs and raw discovery have different paths. PartAnswers records in `staging/` require review before a maintainer adds evidence to a release input. [Release builder](tools/release-catalog.mjs) · [Catalog validation](lib/catalog.mjs) · [Discovery adapter](tools/discover-partanswers.mjs)

The web build ships the catalog and the pinned Relate WebAssembly assets together. On the first lookup or coverage request, the client starts a module worker. The worker loads the catalog, builds an in-memory graph and serves requests for that page session. The native Node adapter uses the same seed and query functions to build the inspectable file at `catalog/partbridge.rl`. Publishing the site requires serving the contents of `dist/`. The deployed lookup has no database-service credentials or LLM dependency. [Browser client](lib/client.mjs) · [Worker](lib/worker.mjs) · [Native adapter](lib/native.mjs) · [Build](tools/build.mjs)

## Graph relationships

| Start | Relationship | End | Purpose |
| --- | --- | --- | --- |
| FitRule | APPLIES_TO | ApplianceModel | Select a rule for this model, revision and component |
| FitRule | ORIGINAL_PART / COMPATIBLE_WITH / INCOMPATIBLE_WITH | Part | Distinguish an original, a supported replacement and an excluded part |
| Part | REPLACED_BY | Part | Traverse documented changes to the part number |
| FitRule | ASKS / REQUIRES / REUSE_COMPONENT / BLOCKED_BY | RuleStep | Identify questions, required kits, reuse instructions and unresolved cases |
| RuleStep | USES_PART | Part | Identify a particular companion part when one is specified |
| FitRule, RuleStep or RetailerListing | SUPPORTED_BY | Source | Retrieve the reference for that record |
| RetailerListing | LISTS | Part | Attach the seller and its last availability observation |

Each replacement or exclusion edge also carries its evidence source IDs. A rule step stores its answer conditions and wording. The lookup requests these steps from Relate and evaluates them in order against the answers supplied. Missing evidence, ambiguous paths, and unresolved required conditions produce a check-before-ordering result. The retailer query treats observations older than 72 hours, or dated in the future, as requiring a fresh seller check. [Queries and result logic](lib/graph.mjs)

## Run a Cypher query against the persisted graph

After rebuilding the store as described in the README, run the following from the project directory:

```sh
node --input-type=module <<'JS'
import { openNative } from './lib/native.mjs';

const db = openNative('catalog/partbridge.rl', { readOnly: true });
try {
  console.log(db.query(`
    MATCH (fit:FitRule)-[:APPLIES_TO]->(:ApplianceModel {number: '665.1684993'})
    MATCH (fit)-[:ORIGINAL_PART]->(old:Part {number: '3372830'})
    MATCH path = (old)-[:REPLACED_BY*1..12]->(current:Part)
    MATCH (fit)-[:COMPATIBLE_WITH]->(current)
    RETURN [part IN nodes(path) | part.number] AS replacementChain
  `));
} finally {
  db.close();
}
JS
```

Expected row: `{ replacementChain: ['3372830', 'W11169039', 'W11838893'] }`. This query demonstrates model-specific replacement history. The customer-facing result also applies the installation conditions before producing a shopping list. [Setup](README.md) · [Native proof cases](test/proof.test.mjs)

## Data boundaries

Appliance lookup inputs and answers are evaluated inside the browser worker. The issue-report control generates a text file on the visitor’s device for them to share. Retailer links open third-party sites, where the seller controls price, availability, payment and fulfillment. The product imagery illustrates how parts relate and should not be used to identify a model. Keep independent source verification and consumer-tested usability separate from automated correctness and performance results. [Catalog sources](DATA_SOURCES.md) · [Verification record](TEST_REPORT.md)
