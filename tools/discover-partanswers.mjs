// Run with Node 22+. Imports factual candidates into staging for human review.
import { mkdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const project = fileURLToPath(new URL('../', import.meta.url));
const stage = resolve(project, 'staging');
const api = 'https://partanswers.com/api/v1';
const usage = 'node tools/discover-partanswers.mjs --output staging/pilot.json MODEL=OEM_PART [MODEL=OEM_PART ...]';

function identifier(value) {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9./_-]{0,99}$/i.test(value)) {
    throw new Error('Provide exact model and OEM identifiers including their punctuation.');
  }
  return value.toUpperCase();
}

function sourceUrl(value, host) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || (host && url.hostname !== host)) {
    throw new Error('Invalid evidence URL in API response.');
  }
  return url.href;
}

// Call this pure transform with a frozen API response to repeat the verification offline.
export function candidateFor(model, partNumber, data) {
  const requestedModel = identifier(model);
  const requestedPart = identifier(partNumber);
  const part = data?.part;
  if (!part || identifier(part.part_number) !== requestedPart || !Array.isArray(part.models)) {
    throw new Error('The API returned inconsistent part identifiers or a missing model list.');
  }
  if (part.appliance !== 'dishwasher' || part.role !== 'genuine' || !/^dishwasher-[a-z-]+$/.test(part.category)) {
    throw new Error('The requested part is outside the genuine dishwasher catalog.');
  }
  const matched = part.models.some(value => typeof value === 'string' && value.toUpperCase() === requestedModel);
  const fit = part.fit_source;
  return {
    status: 'quarantined',
    requestedModel,
    partNumber: requestedPart,
    category: part.category,
    partBrand: part.brand ?? null,
    exactModelListed: matched,
    review: matched
      ? 'Confirm exact model and revision, part function, exclusions and required companion parts from original documentation.'
      : 'This model identifier does not occur in the API fit list. There is no positive model match.',
    apiUrl: api + '/parts/' + encodeURIComponent(requestedPart),
    pageUrl: sourceUrl(data.page_url ?? part.page_url, 'partanswers.com'),
    attribution: 'PartAnswers (partanswers.com)',
    originalFitSource: fit?.url ? {
      url: sourceUrl(fit.url),
      store: fit.store ?? null,
      readDate: fit.read_date ?? null,
      listMayBeIncomplete: fit.list_may_be_incomplete ?? null,
    } : null,
  };
}

async function discover(pairs) {
  const parts = new Map();
  for (const [, partNumber] of pairs) {
    if (parts.has(partNumber)) continue;
    if (parts.size) await delay(1500); // At most 40 requests/minute in this sequential run.
    const url = api + '/parts/' + encodeURIComponent(partNumber);
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'PartBridge/0.1 (catalog discovery)' },
      signal: AbortSignal.timeout(20000),
      redirect: 'error',
    });
    if (!res.ok) {
      const retryAfter = res.headers.get('retry-after');
      throw new Error(partNumber + ' returned HTTP ' + res.status + (retryAfter ? ' (Retry-After: ' + retryAfter + ')' : ''));
    }
    if (!res.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Expected a JSON API response for ' + partNumber);
    }
    parts.set(partNumber, await res.json());
  }
  return pairs.map(([model, partNumber]) => candidateFor(model, partNumber, parts.get(partNumber)));
}

async function run(args) {
  if (args.length === 1 && args[0] === '--help') {
    console.log(usage);
    return;
  }
  if (args[0] !== '--output' || args.length < 3) throw new Error(usage);
  const destination = resolve(project, args[1]);
  if (dirname(destination) !== stage || !/^[a-z0-9][a-z0-9-]*\.json$/i.test(basename(destination))) {
    throw new Error('Choose a JSON filename directly under staging/.');
  }
  const unique = new Map();
  for (const arg of args.slice(2)) {
    const tokens = arg.split('=');
    if (tokens.length !== 2) throw new Error(usage);
    const pair = tokens.map(identifier);
    unique.set(pair.join('='), pair);
  }
  await mkdir(stage, { recursive: true });
  if (await realpath(stage) !== resolve(await realpath(project), 'staging')) {
    throw new Error('The staging folder must be within the project.');
  }
  const record = {
    schemaVersion: 1,
    provider: 'PartAnswers',
    accessDocumentation: 'https://partanswers.com/api/',
    apiSpecification: 'https://partanswers.com/api/openapi.json',
    license: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
    adaptation: 'Selected exact model/part pairs and original source fields; added PartBridge review status.',
    candidates: await discover([...unique.values()]),
    retrievedAt: new Date().toISOString(),
  };
  const temp = destination + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' });
    await rename(temp, destination);
  } finally {
    await rm(temp, { force: true });
  }
  console.log('Saved ' + record.candidates.length + ' quarantined candidate(s) in ' + destination);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  run(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
