import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { indonesianIn } from '../test/words';

const root = new URL('../../../', import.meta.url);
const file = (path: string) => new URL(path, root).pathname;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const tab = (page: Page, name: 'Objects' | 'Material' | 'Machine') =>
  page.getByRole('tab', { name, exact: true }).click();

test.beforeEach(async ({ page }) => {
  await page.addInitScript({ path: file('reference/webusb-mock.js') });
  await page.addInitScript(() => {
    localStorage['jinka-studio'] ??= JSON.stringify({ unitX: 40, unitY: 40 });
  });
  await page.goto('/');
});
const chooseEnglish = (page: Page) => page.getByLabel('Bahasa (Language)').selectOption('en');

/** Everything a person can read, hear or hover. */
async function expectEnglish(page: Page) {
  const texts = await page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body);
    for (let node = walker.nextNode(); node; node = walker.nextNode())
      if (!node.parentElement?.closest('script, style')) found.push(node.nodeValue ?? '');
    for (const e of document.querySelectorAll('[aria-label], [title]'))
      found.push(e.getAttribute('aria-label') ?? '', e.getAttribute('title') ?? '');
    return found;
  });
  expect(texts.filter((text) => indonesianIn(text).length)).toEqual([]);
}
/** The help behind the question marks too. */
async function expectEnglishHelp(page: Page) {
  await expectEnglish(page);
  for (const info of await page.getByRole('button', { name: /^Info / }).all()) {
    await info.click();
    await expect(page.locator('.popover')).toBeVisible();
    await expectEnglish(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('.popover')).toHaveCount(0);
  }
}

test('English can be chosen, is remembered, and changes nothing that is cut', async ({ page }) => {
  const plt = async (name: string) => {
    const download = page.waitForEvent('download');
    await button(page, name).click();
    return readFileSync(await (await download).path(), 'utf8');
  };
  await page.getByTestId('file').setInputFiles(file('samples/contoh.svg'));
  const before = await plt('Unduh .plt');
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');

  await chooseEnglish(page);
  await expect(page.getByRole('status')).toHaveText('Language changed.');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await plt('Download .plt')).toBe(before);
  await page.reload();
  await expect(button(page, 'Cut now')).toBeVisible();
  await button(page, 'Connect machine').click();
  await expect(page.getByLabel('Step size').locator('option').first()).toHaveText('0.01 cm');

  await page.getByLabel('Language', { exact: true }).selectOption('id');
  await expect(button(page, 'Potong sekarang')).toBeVisible();
});

test('nothing stays in Indonesian while designing', async ({ page }) => {
  await chooseEnglish(page);
  for (const name of ['Objects', 'Material', 'Machine'] as const) {
    await tab(page, name);
    await expectEnglishHelp(page);
  }
  await page.getByRole('radio', { name: '3D machine' }).check();
  await expect(button(page, 'From the front')).toBeVisible();
  await expectEnglish(page);
  await page.getByRole('radio', { name: 'Material' }).check();

  // One of each kind, with a note about what is not cut.
  await page.getByTestId('file').setInputFiles({
    name: 'a.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="50mm" height="50mm" viewBox="0 0 50 50"><rect width="40" height="40"/><text>x</text></svg>',
    ),
  });
  await expect(page.getByRole('status')).toContainText('SVG added');
  await expect(page.getByText('Some text was not converted to curves')).toBeVisible();
  await expectEnglishHelp(page);
  await button(page, 'Add text').click();
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue('Name');
  await page.getByLabel('Text', { exact: true }).fill('A 漢\nB');
  await expect(page.getByText('This font has no letter for: 漢')).toBeVisible();
  await expectEnglishHelp(page);
  await page.getByLabel('Lines to cut').selectOption('Letters and outline');
  await button(page, 'Add shape').click();
  await expectEnglish(page);
  await page.getByRole('menuitem', { name: 'Rounded box' }).click();
  await expectEnglishHelp(page);
  await page.getByTestId('file').setInputFiles(file('apps/web/public/icon-192.png'));
  await expect(page.getByRole('status')).toContainText('Picture added');
  await expectEnglishHelp(page);
  await page.keyboard.press('ControlOrMeta+a');
  await expect(page.getByText('4 objects selected')).toBeVisible();
  await expectEnglish(page);

  // What the app says about material, print and problems.
  await tab(page, 'Material');
  await page.getByLabel('Material size').selectOption('A6 portrait (10.5 x 14.8 cm)');
  await page.getByLabel('Kind of material').selectOption('Heat transfer vinyl (polyflex)');
  await expect(page.getByText('must be mirrored')).toBeVisible();
  await page.getByLabel('Print first, then cut along the print').check();
  await expectEnglish(page);
  await page.getByLabel('Material size').selectOption('A2 portrait (42 x 59.4 cm)');
  await button(page, 'Pack tightly').click();
  await expectEnglish(page);
  await button(page, 'Hide Rounded box').or(button(page, 'Hide Box')).first().click();
  await tab(page, 'Objects');
  await expectEnglish(page);
  await page.getByTestId('file').setInputFiles({ name: 'b.svg', mimeType: '', buffer: Buffer.from('<svg') });
  await expect(page.getByRole('status')).toHaveText('This file is not a valid SVG.');
});

test('nothing stays in Indonesian while the machine works', async ({ page }) => {
  await chooseEnglish(page);
  await button(page, 'Add text').click();
  await expect(button(page, 'Download .plt')).toBeEnabled();
  await tab(page, 'Material');
  await page.getByLabel('Material size').selectOption('A4 portrait (21 x 29.7 cm)');
  await page.getByLabel('Print first, then cut along the print').check();
  await button(page, 'Connect machine').click();
  await expect(page.getByText('Mark 1 of 3')).toContainText('right front cross mark');
  await expectEnglishHelp(page);
  await button(page, 'Record mark 1').click();
  await expect(page.getByRole('status')).toHaveText('Mark 1 is recorded. Go on to the left front mark.');
  await button(page, 'Record mark 2').click();
  await button(page, 'Record mark 3').click();
  await expect(page.getByRole('status')).toContainText('Record them again from the first mark.');
  await expectEnglish(page);

  await page.getByLabel('Print first, then cut along the print').uncheck();
  const progress = page.getByRole('region', { name: 'Machine progress' });
  await button(page, 'Cut now').click();
  await expect(progress).toContainText(/About \d+ (s|min) left, by calculation/);
  await expect(progress).toContainText('Press Offline/Pause on the machine first');
  await expectEnglish(page);
  await button(page, 'Cancel').click();
  await expect(progress).toContainText('Cancelled at about');
  await expectEnglish(page);

  await button(page, 'Connect again').click();
  await page.getByLabel('Step size').selectOption('5 cm');
  await tab(page, 'Machine');
  await page.getByLabel('Speed on the panel').fill('800');
  await button(page, 'Test letter F').click();
  await expect(progress).toContainText(/Done in \d+ s\./, { timeout: 20_000 });
  await expectEnglish(page);
});
