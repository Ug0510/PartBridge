(() => {
  const guide = document.querySelector('.pb-guide');
  const finder = document.querySelector('.pb-finder');
  if (!guide || !finder) return;

  const tabs = [...guide.querySelectorAll('[role="tab"]')];
  const tabList = guide.querySelector('[role="tablist"]');
  const figure = guide.querySelector('.pb-detail');

  function selectTab(index) {
    tabs.forEach((tab, position) => {
      const selected = position === index;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
    });
    tabList.style.setProperty('--pb-step', index);
    figure.dataset.step = String(index);
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(index));
    tab.addEventListener('keydown', (event) => {
      const destinations = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1
      };
      if (!Object.hasOwn(destinations, event.key)) return;
      event.preventDefault();
      const target = destinations[event.key];
      selectTab(target);
      tabs[target].focus();
    });
  });
})();

const finder = document.getElementById('finder');
const form = document.getElementById('pb-model-form');
const fields = form.elements;
const modelStep = document.getElementById('pb-model-step');
const matchStep = document.getElementById('pb-match-step');
const coverageDetails = document.getElementById('pb-coverage-details');
const coverageContent = document.getElementById('pb-coverage-content');
const searchHistory = [];
let currentRequest = 0;
let graphClient;

async function client() {
  if (!graphClient) {
    const { createGraphClient } = await import('./lib/client.mjs');
    graphClient ??= createGraphClient();
  }
  return graphClient;
}

function node(tag, className, text) {
  const value = document.createElement(tag);
  if (className) value.className = className;
  if (text !== undefined) value.textContent = text;
  return value;
}

function button(label, className, action) {
  const control = node('button', className, label);
  control.type = 'button';
  control.addEventListener('click', action);
  return control;
}

function externalLink(url, label, className) {
  const link = node('a', className, label);
  try {
    const target = new URL(url);
    if (['https:', 'http:'].includes(target.protocol)) {
      link.href = target.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
  } catch { /* A missing source address still shows its title. */ }
  return link;
}

function componentName(id) {
  const words = id.replace(/[-_]+/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function showForm() {
  currentRequest++;
  searchHistory.length = 0;
  matchStep.hidden = true;
  delete matchStep.dataset.status;
  modelStep.hidden = false;
  fields.model.focus();
}

function back() {
  searchHistory.pop();
  if (searchHistory.length) {
    const previous = searchHistory.at(-1);
    currentRequest++;
    render(previous.input, previous.result);
  } else showForm();
}

function navigation() {
  const nav = node('div', 'pb-return');
  const previous = button('Back', 'pb-text-button', back);
  previous.dataset.action = 'back';
  const restart = button('New lookup', 'pb-text-button', showForm);
  restart.dataset.action = 'restart';
  nav.append(previous, restart);
  return nav;
}

function showHeader(input, result, title) {
  modelStep.hidden = true;
  matchStep.hidden = false;
  matchStep.dataset.status = result.status;
  const appliance = result.appliance;
  const model = appliance ? [appliance.brand, appliance.number].join(' ') : [input.brand, input.model].filter(Boolean).join(' ');
  const details = [model, input.revision && 'Revision ' + input.revision, result.component && componentName(result.component.id)].filter(Boolean);
  const label = node('p', 'pb-device-label', details.join(' · '));
  const heading = node('h3', 'pb-result-heading', title);
  heading.tabIndex = -1;
  matchStep.replaceChildren(label, heading);
  return heading;
}

function evidenceLinks(evidence) {
  const section = node('details', 'pb-evidence');
  section.append(node('summary', '', 'Sources'));
  const entries = node('ul', 'pb-source-list');
  for (const source of evidence) {
    const item = node('li');
    const link = externalLink(source.url, source.title, '');
    item.append(link, node('small', '', source.kind));
    entries.append(item);
  }
  section.append(entries);
  return section;
}

const availabilityLabels = {
  'in-stock': 'Listed in stock', unavailable: 'Listed unavailable',
  'check-seller': 'Check seller for availability'
};

function listingGroup(listings) {
  if (!listings?.length) return node('p', 'pb-stock-note', 'Seller availability has not been verified.');
  const list = node('ul', 'pb-listings');
  for (const listing of listings) {
    const item = node('li');
    const seller = externalLink(listing.url, listing.title, 'pb-seller');
    // The concise seller name leads to the specific product listing.
    if (seller.hostname) seller.textContent = seller.hostname.replace(/^www\./, '');
    const status = node('span', 'pb-stock', availabilityLabels[listing.availability] || 'Check seller for availability');
    status.dataset.availability = listing.availability;
    item.append(seller, status);
    if (listing.checkedAt) {
      const verifiedAt = new Date(listing.checkedAt);
      if (!Number.isNaN(verifiedAt.getTime())) {
        const checked = node('time', 'pb-checked', 'Checked ' + verifiedAt.toLocaleString(undefined, {
          year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short'
        }));
        checked.dateTime = listing.checkedAt;
        item.append(checked);
      }
    }
    list.append(item);
  }
  return list;
}

function partLine(part, title) {
  const section = node('section', 'pb-order-line');
  section.append(node('h4', '', title), node('p', 'pb-product-name', part.name),
    node('p', 'pb-part-id', [part.brand, part.number].filter(Boolean).join(' ')));
  return section;
}

function shoppingList(result) {
  const group = node('div', 'pb-shopping');
  const main = partLine(result.part, 'Replacement');
  main.append(listingGroup(result.listings));
  group.append(main);
  for (const required of result.requirements) {
    if (required.type === 'reuse') {
      const keep = node('section', 'pb-keep');
      keep.append(node('h4', '', 'Reuse from your appliance'), node('p', '', required.label));
      group.append(keep);
    } else {
      const extra = partLine(required, 'Also required');
      extra.append(node('p', 'pb-kit-note', required.label), listingGroup(required.listings));
      group.append(extra);
    }
  }
  if (result.replacementPath.length > 1) {
    const chain = node('section', 'pb-chain');
    chain.append(node('h4', '', 'Replacement history'));
    const numbers = node('ol');
    result.replacementPath.forEach(number => numbers.append(node('li', '', number)));
    chain.append(numbers);
    group.append(chain);
  }
  return group;
}

function feedback(input, result) {
  const disclosure = node('details', 'pb-feedback');
  disclosure.append(node('summary', '', 'Report an issue with this lookup'));
  const label = node('label', 'pb-note-label', 'What should we check?');
  label.htmlFor = 'pb-report-note';
  const note = node('textarea');
  note.id = label.htmlFor;
  note.maxLength = 2000;
  note.rows = 3;
  const description = node('p', 'pb-feedback-copy', 'Save a copy or open a public GitHub issue. Leave out personal information.');
  const save = button('Download issue report', 'pb-text-button', () => {
    const report = ['PartBridge lookup report', new Date().toISOString(), '',
      'Model: ' + input.model, 'Brand: ' + (input.brand || result.appliance?.brand || 'Unspecified'),
      'Revision: ' + (input.revision || 'Unspecified'), 'Component: ' + (input.component || result.component?.id || 'Unspecified'),
      'Entered part: ' + (input.part || 'Unspecified'), 'Result: ' + result.status,
      'Answers: ' + JSON.stringify(input.answers || {}), 'Returned part: ' + (result.part?.number || 'None'),
      'Decision: ' + (result.message || result.status), 'Sources:', ...(result.evidence || []).map(source => source.url), '', 'Note:', note.value
    ].join('\n');
    const link = node('a');
    const url = URL.createObjectURL(new Blob([report], { type: 'text/plain;charset=utf-8' }));
    link.href = url;
    link.download = 'partbridge-lookup-report.txt';
    disclosure.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const issues = externalLink('https://github.com/Ug0510/PartBridge/issues/new', 'Open a GitHub issue', 'pb-text-button');
  disclosure.append(description, label, note, node('div', 'pb-feedback-actions'));
  disclosure.lastElementChild.append(save, issues);
  return disclosure;
}

function options(input, def, key, questionId) {
  const group = node('div', 'pb-choices');
  for (const option of def) {
    const choice = button(option.label, 'pb-choice', () => {
      const next = questionId
        ? { ...input, answers: { ...input.answers, [questionId]: option.value } }
        : { ...input, [key]: option.value };
      lookup(next);
    });
    choice.dataset.value = option.value;
    group.append(choice);
  }
  return group;
}

function render(input, result) {
  const titles = {
    'need-revision': 'Which revision do you have?',
    'need-component': 'Which part needs replacing?',
    'need-answer': result.question?.prompt,
    verified: 'Your parts list',
    incompatible: 'This part does not fit',
    unverified: 'Check before ordering',
    unsupported: 'No reviewed match'
  };
  const heading = showHeader(input, result, titles[result.status] || 'Check before ordering');
  switch (result.status) {
    case 'need-revision':
      matchStep.append(node('p', 'pb-form-hint', 'Find the revision on the model label or your appliance documentation.'),
        options(input, result.revisions.map(value => ({ value, label: 'Revision ' + value })), 'revision'));
      matchStep.append(button('My revision is different or unknown', 'pb-text-button', () => {
        const outcome = { status: 'unverified', appliance: result.appliance, message: 'Confirm the revision before choosing a part. The catalog covers the listed revisions only.' };
        searchHistory.push({ input, result: outcome });
        render(input, outcome);
      }));
      break;
    case 'need-component':
      matchStep.append(options(input, result.components.map(item => ({ value: item.id, label: componentName(item.id) })), 'component'));
      break;
    case 'need-answer':
      matchStep.append(options(input, result.question.options, 'answers', result.question.id));
      break;
    case 'verified':
      matchStep.append(shoppingList(result));
      break;
    case 'unsupported':
      matchStep.append(node('p', 'pb-feedback-copy', 'Check the complete model number and brand. Browse supported models to see which repairs we have reviewed.'),
        button('Browse supported models', 'pb-text-button', () => {
          coverageDetails.open = true;
          coverageDetails.querySelector('summary').focus();
        }));
      break;
    case 'incompatible':
      matchStep.append(node('p', 'pb-guidance', 'The catalog excludes part ' + result.requestedPart + ' for this model and revision. Search by model without a part number to see the reviewed replacement.'));
      break;
    default:
      matchStep.append(node('p', 'pb-guidance', result.message || 'The available information is insufficient to confirm fit.'));
  }
  if (result.evidence?.length) matchStep.append(evidenceLinks(result.evidence));
  if (!result.status.startsWith('need-')) matchStep.append(feedback(input, result));
  matchStep.append(navigation());
  heading.focus();
}

async function lookup(input) {
  const request = ++currentRequest;
  const pending = showHeader(input, { status: 'loading' }, 'Checking the catalog…');
  pending.setAttribute('role', 'status');
  const cancel = button('Back', 'pb-text-button', () => {
    currentRequest++;
    const previous = searchHistory.at(-1);
    if (previous) render(previous.input, previous.result);
    else showForm();
  });
  matchStep.append(cancel);
  try {
    const engine = await client();
    let result = await engine.lookup(input);
    // Accept the common label format “Brand Model” while retaining exact graph matching.
    if (result.status === 'unsupported' && !input.brand && input.model.includes(' ')) {
      const split = input.model.match(/^(\S+)\s+(.+)$/);
      if (split) {
        const separateFields = { ...input, brand: split[1], model: split[2].trim() };
        const alternative = await engine.lookup(separateFields);
        if (alternative.appliance || alternative.status !== 'unsupported') {
          input = separateFields;
          result = alternative;
        }
      }
    }
    if (request !== currentRequest) return;
    searchHistory.push({ input, result });
    render(input, result);
  } catch {
    if (request !== currentRequest) return;
    const heading = showHeader(input, { status: 'error' }, 'The catalog could not load');
    matchStep.append(node('p', 'pb-feedback-copy', 'Check your connection and try this lookup again.'),
      button('Retry lookup', 'pb-action', () => lookup(input)), cancel);
    heading.focus();
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  searchHistory.length = 0;
  lookup({ model: fields.model.value.trim(), brand: fields.brand.value.trim(), part: fields.part.value.trim(), answers: {} });
});

document.getElementById('pb-use-example').addEventListener('click', () => {
  searchHistory.length = 0;
  fields.model.value = '665.1684991';
  fields.brand.value = 'Kenmore';
  fields.part.value = '';
  lookup({ model: fields.model.value, brand: fields.brand.value, component: 'upper-rack', answers: {} });
});

let coverageLoading = false;
let coverageLoaded = false;
async function loadCoverage() {
  if (coverageLoaded || coverageLoading) return;
  coverageLoading = true;
  coverageContent.replaceChildren(node('p', 'pb-coverage-hint', 'Loading supported models…'));
  try {
    const engine = await client();
    const { models } = await engine.coverage();
    const label = node('label', 'pb-note-label', 'Filter supported models');
    label.htmlFor = 'pb-filter';
    const filter = node('input');
    filter.id = label.htmlFor;
    filter.type = 'search';
    filter.placeholder = 'Search by brand or model';
    const summary = node('p', 'pb-coverage-hint');
    summary.setAttribute('aria-live', 'polite');
    const list = node('ul', 'pb-coverage-list');
    let limit = 8;
    const more = button('Show more models', 'pb-text-button', () => {
      limit += 12;
      draw();
    });
    function draw() {
      const key = filter.value.toUpperCase().replace(/[.\s-]/g, '');
      const matches = models.filter(model => (model.brand + model.number).toUpperCase().replace(/[.\s-]/g, '').includes(key));
      const visible = matches.slice(0, limit);
      const noun = matches.length === 1 ? 'model' : 'models';
      summary.textContent = visible.length < matches.length
        ? 'Showing ' + visible.length + ' of ' + matches.length + ' ' + noun
        : matches.length + ' supported ' + noun;
      list.replaceChildren();
      for (const model of visible) {
        const item = node('li');
        const choose = button(model.brand + ' ' + model.number, 'pb-coverage-model', () => {
          fields.model.value = model.number;
          fields.brand.value = model.brand;
          fields.part.value = '';
          searchHistory.length = 0;
          lookup({ model: model.number, brand: model.brand, answers: {} });
        });
        const info = [model.category, model.revisions.length ? 'Rev. ' + model.revisions.join(', ') : '',
          model.components.map(part => componentName(part.id)).join(', ')].filter(Boolean);
        item.append(choose, node('span', '', info.join(' · ')));
        list.append(item);
      }
      more.hidden = matches.length <= visible.length;
    }
    filter.addEventListener('input', () => { limit = 8; draw(); });
    coverageContent.replaceChildren(label, filter, summary, list, more);
    draw();
    coverageLoaded = true;
  } catch {
    coverageContent.replaceChildren(node('p', 'pb-coverage-hint', 'The model list could not load.'),
      button('Retry model list', 'pb-text-button', loadCoverage));
  } finally {
    coverageLoading = false;
  }
}
coverageDetails.addEventListener('toggle', () => { if (coverageDetails.open) loadCoverage(); });
