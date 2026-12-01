import { identifierKey } from './graph.mjs';

const tables = ['sources', 'models', 'parts', 'replacements', 'cases', 'listings'];
const internalId = /^[a-z0-9][a-z0-9:_-]{0,127}$/i;
const supportedAvailability = new Set(['in-stock', 'unavailable', 'check-seller']);
const sourceKinds = new Set(['manufacturer', 'retailer']);

function fail(context, message) {
  throw new Error(context + ': ' + message);
}

function requireText(value, context, max = 500) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) fail(context, 'Invalid text.');
}

function requireId(value, context) {
  if (typeof value !== 'string' || !internalId.test(value)) fail(context, 'Invalid ID.');
}

function unique(rows, keyOf, context) {
  const keys = new Set();
  for (const record of rows) {
    const key = keyOf(record);
    if (keys.has(key)) fail(context, 'Duplicate record ' + key + '.');
    keys.add(key);
  }
  return keys;
}

function requireEvidence(value, sources, context) {
  if (!Array.isArray(value) || !value.length || new Set(value).size !== value.length ||
    value.some(id => !sources.has(id))) fail(context, 'Expected distinct approved source IDs.');
}

function requireConditions(value, questions, context) {
  if (value === undefined) return;
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(context, 'Invalid answer condition.');
  for (const [question, answer] of Object.entries(value)) {
    if (answer === 'unknown' || !questions.get(question)?.has(answer)) {
      fail(context, 'Condition references an unavailable answer for ' + question + '.');
    }
  }
}

function checkReplacementChains(replacements, parts, sources) {
  const destination = new Map();
  for (const edge of replacements) {
    const label = 'Replacement ' + edge.from + ' → ' + edge.to;
    if (!parts.has(edge.from) || !parts.has(edge.to)) fail(label, 'Unknown part.');
    requireEvidence(edge.evidence, sources, label);
    if (destination.has(edge.from)) fail(label, 'Competing replacement or duplicate edge.');
    destination.set(edge.from, edge.to);
  }
  for (const original of destination.keys()) {
    const seen = new Set([original]);
    let next = destination.get(original);
    while (next) {
      if (seen.has(next)) fail('Replacement ' + original, 'Circular replacement path.');
      seen.add(next);
      if (seen.size > 13) fail('Replacement ' + original, 'Replacement chain exceeds the query limit.');
      next = destination.get(next);
    }
  }
  return destination;
}

function checkFit(rule, models, parts, sources, replacements) {
  const label = 'Fit ' + rule.id;
  if (!models.has(rule.model) || !parts.has(rule.part)) fail(label, 'Unknown appliance or part.');
  if (rule.revision !== null && (typeof rule.revision !== 'string' || !/^[A-Z0-9]{1,12}$/.test(rule.revision))) {
    fail(label, 'Use an exact revision or null.');
  }
  requireId(rule.component, label);
  requireText(rule.title, label);
  requireEvidence(rule.evidence, sources, label);
  for (const field of ['legacy', 'exclusions', 'questions', 'requirements', 'blocks']) {
    if (!Array.isArray(rule[field])) fail(label, 'Expected array ' + field + '.');
  }
  for (const original of unique(rule.legacy, value => value, label)) {
    let next = replacements.get(original);
    while (next && next !== rule.part) next = replacements.get(next);
    if (!parts.has(original) || !next) fail(label, 'Unproven legacy replacement path for ' + original + '.');
  }
  unique(rule.exclusions, exclusion => exclusion.part, label);
  for (const exclusion of rule.exclusions) {
    if (!parts.has(exclusion.part) || exclusion.part === rule.part || rule.legacy.includes(exclusion.part)) {
      fail(label, 'Conflicting or unknown exclusion.');
    }
    requireEvidence(exclusion.evidence, sources, label);
  }

  const questions = new Map();
  for (const question of rule.questions) {
    requireId(question.id, label);
    requireText(question.prompt, label);
    requireText(question.unknownMessage, label);
    requireConditions(question.when, questions, label);
    if (!Array.isArray(question.options) || question.options.length < 2 || questions.has(question.id)) {
      fail(label, 'Invalid question ' + question.id + '.');
    }
    const values = unique(question.options, option => option.value, label);
    for (const choice of question.options) {
      requireId(choice.value, label);
      requireText(choice.label, label);
    }
    if (!values.has('unknown')) fail(label, 'The question needs an unknown response.');
    questions.set(question.id, values);
  }

  for (const requirement of rule.requirements) {
    if (!['kit', 'reuse'].includes(requirement.type) ||
      (requirement.type === 'kit' && !requirement.part) ||
      (requirement.part && (!parts.has(requirement.part) || requirement.part === rule.part))) {
      fail(label, 'Invalid repair requirement.');
    }
    requireText(requirement.label, label);
    requireConditions(requirement.when, questions, label);
    requireEvidence(requirement.evidence, sources, label);
  }
  for (const block of rule.blocks) {
    requireText(block.message, label);
    requireConditions(block.when, questions, label);
    requireEvidence(block.evidence, sources, label);
  }
}

export function validateCatalog(catalog) {
  if (!catalog || catalog.version !== 1) fail('Catalog', 'Unknown catalog schema version.');
  for (const table of tables) {
    if (!Array.isArray(catalog[table]) || catalog[table].some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
      fail('Catalog', 'Expected records in ' + table + '.');
    }
  }
  const sources = unique(catalog.sources, row => row.id, 'Sources');
  const models = unique(catalog.models, row => row.id, 'Models');
  const parts = unique(catalog.parts, row => row.id, 'Parts');

  for (const source of catalog.sources) {
    requireId(source.id, 'Source');
    requireText(source.title, source.id);
    requireText(source.url, source.id, 2048);
    const url = URL.canParse(source.url) ? new URL(source.url) : null;
    if (!sourceKinds.has(source.kind) || url?.protocol !== 'https:' || url.username || url.password) {
      fail(source.id, 'Invalid evidence source URL or kind.');
    }
  }
  for (const model of catalog.models) {
    requireId(model.id, 'Model');
    if (model.category !== 'dishwasher' || !identifierKey(model.brand) || !identifierKey(model.number)) {
      fail(model.id, 'Invalid appliance identity.');
    }
  }
  unique(catalog.models, model => identifierKey(model.brand) + '/' + identifierKey(model.number), 'Model identity');
  for (const part of catalog.parts) {
    requireId(part.id, 'Part');
    requireText(part.name, part.id);
    if (!identifierKey(part.brand) || !identifierKey(part.number)) fail(part.id, 'Invalid part identity.');
  }
  unique(catalog.parts, part => identifierKey(part.brand) + '/' + identifierKey(part.number), 'Part identity');
  const replacements = checkReplacementChains(catalog.replacements, parts, sources);

  unique(catalog.cases, rule => rule.id, 'Fit rules');
  unique(catalog.cases, rule => [rule.model, rule.revision, rule.component].join('/'), 'Fit scope');
  for (const rule of catalog.cases) {
    requireId(rule.id, 'Fit rule');
    checkFit(rule, models, parts, sources, replacements);
  }
  if (!catalog.cases.length) fail('Catalog', 'No reviewed fit rules available.');

  unique(catalog.listings, listing => [listing.part, listing.source, listing.checkedAt].join('/'), 'Retailer listings');
  const retailers = new Set(catalog.sources.filter(source => source.kind === 'retailer').map(source => source.id));
  for (const listing of catalog.listings) {
    if (!parts.has(listing.part) || !retailers.has(listing.source) ||
      !supportedAvailability.has(listing.availability) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(listing.checkedAt) ||
      !Number.isFinite(Date.parse(listing.checkedAt))) fail('Retailer', 'Invalid listing for ' + listing.part + '.');
  }
  return catalog;
}

const canonical = value => {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
};

export function mergeCatalogs(catalogs) {
  const merged = { version: 1 };
  const keys = {
    replacements: row => row.from + '/' + row.to,
    listings: row => [row.part, row.source, row.checkedAt].join('/'),
  };
  for (const table of tables) {
    const records = new Map();
    for (const catalog of catalogs) {
      if (catalog.version !== 1 || !Array.isArray(catalog[table])) fail('Import', 'Malformed ' + table + ' batch.');
      for (const record of catalog[table]) {
        const key = keys[table]?.(record) ?? record.id;
        const existing = records.get(key);
        if (existing && JSON.stringify(canonical(existing)) !== JSON.stringify(canonical(record))) {
          fail(table, 'Conflicting versions of ' + key + ' require review.');
        }
        records.set(key, record);
      }
    }
    merged[table] = [...records.values()];
  }
  return validateCatalog(merged);
}
