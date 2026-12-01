import { expect, test as base } from '@playwright/test';

const test = base.extend({
  browserErrors: [async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() !== 'error' || message.location().url.endsWith('/favicon.ico')) return;
      const text = message.text();
      // Firefox reports the managed serving layer's rejected cookie as a console error.
      // Keep application exceptions, failed resource requests, and worker errors visible.
      const sitesEdgeCookie = new URL(page.url()).hostname.endsWith('.chatgpt.site') &&
        text.includes('Cookie “__cf_bm” has been rejected for invalid domain.');
      if (!sitesEdgeCookie) errors.push(text);
    });
    await use();
    expect(errors, 'browser and worker console errors').toEqual([]);
  }, { auto: true }]
});

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

const result = page => page.locator('#pb-match-step');
const choose = (page, value) => result(page).locator(`button.pb-choice[data-value="${value}"]`).click();
const status = (page, value) => expect(result(page)).toHaveAttribute('data-status', value);

async function submitModel(page, model, part) {
  await page.locator('#pb-model').fill(model);
  if (part) {
    const partField = page.locator('#pb-part');
    const details = partField.locator('xpath=ancestor::details[not(@open)]');
    if (await details.count()) await details.locator('summary').click();
    await partField.fill(part);
  }
  await page.getByRole('button', { name: 'Check model' }).click();
}

test('uses the real worker to resolve Kenmore fit and explain the rollers to reuse', async ({ page, baseURL }) => {
  await page.locator('#pb-use-example').click();
  await status(page, 'need-answer');
  await choose(page, 'non-adjustable');
  await status(page, 'need-answer');
  await choose(page, 'reusable');
  await status(page, 'verified');
  await expect(result(page)).toContainText('W11838893');
  await expect(result(page)).toContainText(/roller/i);
  await expect(result(page).locator('.pb-seller').first()).toHaveAttribute('href', /^https:\/\//);
  await result(page).locator('.pb-evidence summary').click();
  await expect(result(page).locator('.pb-evidence a').first()).toBeVisible();
  const workerURL = new URL('lib/worker.mjs', baseURL).href;
  await expect.poll(() => page.workers().map(worker => worker.url())).toContain(workerURL);
});

test('checks Dacor revision and repair history before adding the retrofit kit', async ({ page }) => {
  await submitModel(page, 'ED30');
  await status(page, 'need-revision');
  await choose(page, 'A');
  await status(page, 'need-component');
  await choose(page, 'upper-rack');
  await status(page, 'need-answer');
  await choose(page, 'original');
  await status(page, 'verified');
  await expect(result(page)).toContainText('106543-01');
  await expect(result(page)).toContainText('106544');
  await result(page).locator('[data-action="back"]').click();
  await choose(page, 'replaced');
  await status(page, 'verified');
  await expect(result(page)).not.toContainText('106544');
});

test('rejects the excluded Dacor rack after the shopper supplies the revision', async ({ page }) => {
  await submitModel(page, 'ED30', '100979');
  await status(page, 'need-revision');
  await choose(page, 'B');
  await status(page, 'incompatible');
  await expect(result(page)).toContainText('100979');
  await expect(result(page).locator('.pb-seller')).toHaveCount(0);
});

test('withholds recommendations for a wrong model suffix or unknown rack configuration', async ({ page }) => {
  await submitModel(page, '665.1684999');
  await status(page, 'unsupported');
  await expect(result(page).locator('.pb-seller')).toHaveCount(0);
  await result(page).locator('[data-action="restart"]').click();
  await page.locator('#pb-use-example').click();
  await status(page, 'need-answer');
  await choose(page, 'unknown');
  await status(page, 'unverified');
  await expect(result(page).locator('.pb-seller')).toHaveCount(0);
});

test('remains usable with reduced motion and offers keyboard guide and coverage navigation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#pb-tab-identify').focus();
  await page.keyboard.press('End');
  await expect(page.locator('#pb-tab-reuse')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#pb-panel-reuse')).toBeVisible();
  await page.locator('#pb-coverage-details summary').click();
  await expect(page.locator('#pb-coverage-details')).toContainText(/ED30/i);
  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
    heroTransform: getComputedStyle(document.querySelector('.studio-plane')).transform
  }));
  expect(layout.content).toBeLessThanOrEqual(layout.viewport);
  expect(layout.heroTransform).toBe('none');
});
