export function identifierKey(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  return /^[a-z0-9][a-z0-9. -]{0,63}$/i.test(text)
    ? text.toUpperCase().replace(/[. -]/g, '')
    : '';
}

const entityWrites = [
  ['brands', 'Brand', 'id', ['name']],
  ['categories', 'ApplianceCategory', 'id', ['name']],
  ['sources', 'Source', 'id', ['title', 'url', 'kind']],
  ['models', 'ApplianceModel', 'id', ['brand', 'brandKey', 'number', 'modelKey', 'category']],
  ['revisions', 'ApplianceRevision', 'id', ['number']],
  ['parts', 'Part', 'id', ['brand', 'number', 'partKey', 'name']],
  ['fits', 'FitRule', 'id', ['revision', 'component', 'title', 'evidence', 'ruleIds']],
  ['rules', 'RuleStep', 'id', ['kind', 'order', 'value']],
  ['listings', 'RetailerListing', 'id', ['availability', 'checkedAt']],
];

const edgeWrites = [
  ['models', 'ApplianceModel', 'MADE_BY', 'Brand', 'id', 'brandKey'],
  ['models', 'ApplianceModel', 'IN_CATEGORY', 'ApplianceCategory', 'id', 'category'],
  ['revisions', 'ApplianceRevision', 'REVISION_OF', 'ApplianceModel', 'id', 'model'],
  ['revisionEdges', 'FitRule', 'FOR_REVISION', 'ApplianceRevision', 'from', 'to'],
  ['fits', 'FitRule', 'APPLIES_TO', 'ApplianceModel', 'id', 'model'],
  ['fits', 'FitRule', 'COMPATIBLE_WITH', 'Part', 'id', 'part'],
  ['legacy', 'FitRule', 'ORIGINAL_PART', 'Part', 'from', 'to'],
  ['exclusions', 'FitRule', 'INCOMPATIBLE_WITH', 'Part', 'from', 'to'],
  ['questionEdges', 'FitRule', 'ASKS', 'RuleStep', 'from', 'to'],
  ['requirementEdges', 'FitRule', 'REQUIRES', 'RuleStep', 'from', 'to'],
  ['reuseEdges', 'FitRule', 'REUSE_COMPONENT', 'RuleStep', 'from', 'to'],
  ['blockEdges', 'FitRule', 'BLOCKED_BY', 'RuleStep', 'from', 'to'],
  ['ruleParts', 'RuleStep', 'USES_PART', 'Part', 'from', 'to'],
  ['fitEvidence', 'FitRule', 'SUPPORTED_BY', 'Source', 'from', 'to'],
  ['ruleEvidence', 'RuleStep', 'SUPPORTED_BY', 'Source', 'from', 'to'],
  ['listings', 'RetailerListing', 'LISTS', 'Part', 'id', 'part'],
  ['listings', 'RetailerListing', 'SUPPORTED_BY', 'Source', 'id', 'source'],
];

function collectRows(catalog) {
  const rows = {
    brands: [...new Map(catalog.models.map(model => [identifierKey(model.brand), model.brand]))]
      .map(([id, name]) => ({ id, name })),
    categories: [...new Set(catalog.models.map(model => model.category))].map(id => ({ id, name: id })),
    sources: catalog.sources,
    models: catalog.models.map(model => ({
      ...model, brandKey: identifierKey(model.brand), modelKey: identifierKey(model.number),
    })),
    parts: catalog.parts.map(part => ({ ...part, partKey: identifierKey(part.number) })),
    fits: catalog.cases.map(fit => ({ ...fit, revision: fit.revision ?? '', ruleIds: [] })),
    listings: catalog.listings.map((listing, index) => ({ ...listing, id: 'listing:' + index })),
    revisions: [], revisionEdges: [], legacy: [], exclusions: [], rules: [], questionEdges: [], requirementEdges: [],
    reuseEdges: [], blockEdges: [], ruleParts: [], fitEvidence: [], ruleEvidence: [],
  };

  const revisions = new Map();
  for (const fit of rows.fits) {
    if (fit.revision) {
      const id = fit.model + ':' + fit.revision;
      revisions.set(id, { id, model: fit.model, number: fit.revision });
      rows.revisionEdges.push({ from: fit.id, to: id });
    }
    rows.fitEvidence.push(...fit.evidence.map(to => ({ from: fit.id, to })));
    rows.legacy.push(...fit.legacy.map(to => ({ from: fit.id, to })));
    rows.exclusions.push(...fit.exclusions.map(exclusion => ({ from: fit.id, to: exclusion.part, evidence: exclusion.evidence })));
    const groups = [
      ['question', fit.questions, rows.questionEdges],
      ['kit', fit.requirements.filter(rule => rule.type === 'kit'), rows.requirementEdges],
      ['reuse', fit.requirements.filter(rule => rule.type === 'reuse'), rows.reuseEdges],
      ['block', fit.blocks, rows.blockEdges],
    ];

    for (const [kind, rules, edges] of groups) {
      rules.forEach((rule, order) => {
        const id = fit.id + ':' + kind + ':' + order;
        fit.ruleIds.push(id);
        rows.rules.push({ id, order, kind, value: JSON.stringify(rule) });
        edges.push({ from: fit.id, to: id });
        if (rule.part) rows.ruleParts.push({ from: id, to: rule.part });
        rows.ruleEvidence.push(...(rule.evidence ?? []).map(to => ({ from: id, to })));
      });
    }
  }
  rows.revisions = [...revisions.values()];
  return rows;
}

export async function seedGraph(engine, catalog) {
  const rows = collectRows(catalog);
  for (const [table, label, key, fields] of entityWrites) {
    if (!rows[table].length) continue;
    const properties = [key, ...fields].map(field => field + ': row.' + field).join(', ');
    await engine.query('UNWIND $rows AS row CREATE (:' + label + ' {' + properties + '})', { rows: rows[table] });
    await engine.query('CREATE INDEX ' + table + '_id FOR (node:' + label + ') ON (node.id)');
  }
  await engine.query('CREATE INDEX model_lookup FOR (model:ApplianceModel) ON (model.modelKey)');
  for (const [table, from, relationship, to, fromKey, toKey] of edgeWrites) {
    if (!rows[table].length) continue;
    const properties = table === 'exclusions' ? ' {evidence: row.evidence}' : '';
    const statement = 'UNWIND $rows AS row MATCH (a:' + from + ' {id: row.' + fromKey +
      '}), (b:' + to + ' {id: row.' + toKey + '}) CREATE (a)-[:' + relationship + properties + ']->(b)';
    await engine.query(statement, { rows: rows[table] });
  }
  if (catalog.replacements.length) {
    await engine.query(`
      UNWIND $rows AS row
      MATCH (a:Part {id: row.from}), (b:Part {id: row.to})
      CREATE (a)-[:REPLACED_BY {evidence: row.evidence}]->(b)
    `, { rows: catalog.replacements });
  }
}

const modelQuery = `
  MATCH (model:ApplianceModel {modelKey: $key})
  WHERE $brand = '' OR model.brandKey = $brand
  RETURN model.id AS id, model.brand AS brand, model.number AS number, model.category AS category
`;

const fitQuery = `
  MATCH (fit:FitRule)-[:APPLIES_TO]->(:ApplianceModel {id: $id})
  MATCH (fit)-[:COMPATIBLE_WITH]->(part:Part)
  RETURN fit.id AS id, fit.revision AS revision, fit.component AS component, fit.title AS title,
    fit.evidence AS fitEvidence, fit.ruleIds AS ruleIds,
    part.id AS partId, part.number AS partNumber, part.name AS partName, part.brand AS partBrand,
    part.partKey AS partKey
`;

const legacyQuery = `
  MATCH (:FitRule {id: $id})-[:ORIGINAL_PART]->(part:Part {partKey: $partKey})
  RETURN part.id AS id
`;

const exclusionQuery = `
  MATCH (:FitRule {id: $id})-[rule:INCOMPATIBLE_WITH]->(part:Part {partKey: $partKey})
  RETURN part.number AS number, rule.evidence AS evidence
`;

const pathQuery = `
  MATCH path = (:Part {id: $original})-[:REPLACED_BY*1..12]->(:Part {id: $replacement})
  RETURN [part IN nodes(path) | part.number] AS path,
    [edge IN relationships(path) | edge.evidence] AS sourceGroups
  LIMIT 100
`;

const evidenceQuery = `
  MATCH (source:Source)
  WHERE source.id IN $ids
  RETURN source.id AS id, source.title AS title, source.url AS url, source.kind AS kind
  ORDER BY id
`;

const fitEvidenceQuery = `
  MATCH (:FitRule {id: $id})-[:SUPPORTED_BY]->(source:Source)
  RETURN source.id AS id
`;

const ruleQuery = `
  MATCH (:FitRule {id: $id})-[:ASKS|REQUIRES|REUSE_COMPONENT|BLOCKED_BY]->(step:RuleStep)
  OPTIONAL MATCH (step)-[:USES_PART]->(part:Part)
  OPTIONAL MATCH (step)-[:SUPPORTED_BY]->(source:Source)
  RETURN step.id AS id, step.kind AS kind, step.value AS value, step.order AS position,
    part.id AS partId, part.number AS number, part.brand AS brand, part.name AS name,
    collect(DISTINCT source.id) AS evidence
  ORDER BY position
`;

const listingsQuery = `
  MATCH (listing:RetailerListing)-[:LISTS]->(:Part {id: $id})
  MATCH (listing)-[:SUPPORTED_BY]->(source:Source)
  RETURN source.url AS url, source.title AS title,
    listing.availability AS availability, listing.checkedAt AS checkedAt
  ORDER BY checkedAt DESC
`;

function conditionMatches(condition, answers) {
  return Object.entries(condition ?? {}).every(([key, value]) =>
    Object.hasOwn(answers, key) && answers[key] === value);
}

function result(status, extra = {}) {
  return { status, ...extra };
}

function containsEvidence(actual, expected) {
  return Array.isArray(expected) && expected.length > 0 && expected.every(id => actual.includes(id));
}

const STALE_AFTER_MS = 72 * 60 * 60 * 1000;

async function getListings(engine, id, now) {
  const listings = await engine.query(listingsQuery, { id });
  const seen = new Set();
  return listings.flatMap(listing => {
    if (seen.has(listing.url)) return [];
    seen.add(listing.url);
    const age = now - Date.parse(listing.checkedAt);
    const availability = age >= 0 && age <= STALE_AFTER_MS ? listing.availability : 'check-seller';
    return [{ ...listing, availability }];
  });
}

async function matchPart(engine, fit, partKey) {
  if (!partKey || partKey === fit.partKey) return { path: [fit.partNumber], sources: [] };
  const originals = await engine.query(legacyQuery, { id: fit.id, partKey });
  if (originals.length !== 1) return null;
  const paths = await engine.query(pathQuery, { original: originals[0].id, replacement: fit.partId });
  if (paths.length !== 1 || paths[0].sourceGroups.some(group => !group?.length)) return null;
  return { path: paths[0].path, sources: paths[0].sourceGroups.flat() };
}

export async function lookup(engine, input, { now = Date.now() } = {}) {
  const { model, brand, revision, component, part, answers = {} } = input ?? {};
  const modelKey = identifierKey(model);
  const brandKey = identifierKey(brand);
  const partKey = identifierKey(part);
  if (!modelKey || (brand && !brandKey) || (part && !partKey)) return result('unsupported');

  const models = await engine.query(modelQuery, { key: modelKey, brand: brandKey });
  if (models.length !== 1) return result('unsupported');
  const appliance = models[0];
  const fits = await engine.query(fitQuery, { id: appliance.id });
  const revisions = [...new Set(fits.map(fit => fit.revision).filter(Boolean))].sort();
  const revisionKey = typeof revision === 'string' ? revision.trim().toUpperCase() : '';
  if (revisions.length && !revisionKey) return result('need-revision', { appliance, revisions });

  const scoped = fits.filter(fit => fit.revision === revisionKey);
  if (!scoped.length) return result('unsupported', { appliance });
  const components = [...new Map(scoped.map(fit => [fit.component, { id: fit.component, title: fit.title }])).values()];
  if (!component && !partKey) return result('need-component', { appliance, components });

  const candidates = [];
  for (const fit of scoped.filter(row => !component || row.component === component)) {
    if (partKey) {
      const exclusions = await engine.query(exclusionQuery, { id: fit.id, partKey });
      if (exclusions.length) {
        const ids = [...new Set(exclusions.flatMap(row => row.evidence))];
        const evidence = await engine.query(evidenceQuery, { ids });
        if (!ids.length || evidence.length !== ids.length) return result('unverified', {
          appliance, message: 'The evidence for this part’s fit is incomplete.',
        });
        return result('incompatible', { appliance, requestedPart: exclusions[0].number, evidence });
      }
    }
    const replacement = await matchPart(engine, fit, partKey);
    if (replacement) candidates.push({ fit, replacement });
  }

  if (candidates.length !== 1) return result('unverified', {
    appliance, message: candidates.length ? 'More than one reviewed fit rule applies.' : 'No reviewed fit rule matches this selection.',
  });

  const [{ fit, replacement }] = candidates;
  const support = await engine.query(fitEvidenceQuery, { id: fit.id });
  if (!containsEvidence(support.map(source => source.id), fit.fitEvidence)) {
    return result('unverified', { appliance, message: 'Fit evidence is missing.' });
  }

  const steps = (await engine.query(ruleQuery, { id: fit.id }))
    .map(row => ({ ...row, rule: JSON.parse(row.value) }));
  const stepIds = new Set(steps.map(step => step.id));
  if (!Array.isArray(fit.ruleIds) || steps.length !== fit.ruleIds.length ||
    !fit.ruleIds.every(id => stepIds.has(id))) return result('unverified', {
    appliance, message: 'The installation rules for this repair are incomplete.',
  });
  const verifiedAnswers = Object.create(null);
  const context = { appliance, component: { id: fit.component, title: fit.title }, revision: fit.revision };
  const baseIds = [...new Set([...support.map(source => source.id), ...replacement.sources])];
  const baseEvidence = await engine.query(evidenceQuery, { ids: baseIds });
  if (baseEvidence.length !== baseIds.length) return result('unverified', {
    ...context, message: 'Fit or replacement evidence is incomplete.',
  });

  for (const { rule } of steps.filter(step => step.kind === 'question')) {
    if (!conditionMatches(rule.when, verifiedAnswers)) continue;
    const answer = Object.hasOwn(answers ?? {}, rule.id) ? answers[rule.id] : undefined;
    if (answer === 'unknown' && rule.options.some(option => option.value === answer)) {
      return result('unverified', { ...context, message: rule.unknownMessage, evidence: baseEvidence });
    }
    if (!rule.options.some(option => option.value === answer)) {
      return result('need-answer', { ...context, question: rule, evidence: baseEvidence });
    }
    verifiedAnswers[rule.id] = answer;
  }

  const active = steps.filter(step => step.kind !== 'question' && conditionMatches(step.rule.when, verifiedAnswers));
  const blocks = active.filter(step => step.kind === 'block');
  const ids = [...new Set([...baseIds, ...active.flatMap(step => step.evidence)])];
  const evidence = await engine.query(evidenceQuery, { ids });
  const incompleteRule = active.some(step =>
    !containsEvidence(step.evidence, step.rule.evidence) || (step.rule.part && step.rule.part !== step.partId));
  if (blocks.length || incompleteRule || evidence.length !== ids.length) {
    return result('unverified', {
      ...context, message: blocks[0]?.rule.message ?? 'A required installation condition has incomplete evidence.', evidence,
    });
  }

  const requirements = [];
  for (const step of active) {
    const listings = step.kind === 'kit' && step.partId ? await getListings(engine, step.partId, now) : [];
    requirements.push({
      type: step.kind, label: step.rule.label, number: step.number ?? null,
      brand: step.brand ?? null, name: step.name ?? null, listings,
    });
  }

  return result('verified', {
    ...context,
    part: { id: fit.partId, number: fit.partNumber, name: fit.partName, brand: fit.partBrand },
    requirements,
    replacementPath: replacement.path,
    evidence,
    listings: await getListings(engine, fit.partId, now),
  });
}

export async function coverage(engine) {
  const rows = await engine.query(`
    MATCH (fit:FitRule)-[:APPLIES_TO]->(appliance:ApplianceModel)
    RETURN appliance.id AS id, appliance.brand AS brand, appliance.number AS number,
      appliance.category AS category, fit.revision AS revision, fit.component AS component, fit.title AS title
    ORDER BY brand, number, revision, component
  `);
  const models = new Map();

  for (const row of rows) {
    if (!models.has(row.id)) {
      models.set(row.id, {
        brand: row.brand, number: row.number, category: row.category, revisions: [], components: [],
      });
    }
    const item = models.get(row.id);
    if (row.revision && !item.revisions.includes(row.revision)) item.revisions.push(row.revision);
    if (!item.components.some(component => component.id === row.component)) {
      item.components.push({ id: row.component, title: row.title });
    }
  }

  return { models: [...models.values()] };
}
