import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const SW = new URL('../dist/sw.js', import.meta.url);
let built = '';

test.use({ serviceWorkers: 'allow' });

test.beforeAll(() => {
  built = readFileSync(SW, 'utf8');
});
test.afterAll(() => writeFileSync(SW, built));

test('the app starts without its server, with letters and the machine in 3D', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Tambah teks', exact: true }).click();
  await expect(page.getByLabel('Lebar', { exact: true })).toBeVisible();
  // Not used before, so this font and the 3D view come from the copy as well.
  await page.getByLabel('Font', { exact: true }).selectOption('Lobster');
  await expect(page.getByRole('button', { name: 'Unduh .plt', exact: true })).toBeEnabled();
  await page.getByRole('radio', { name: 'Mesin 3D' }).check();
  await expect(page.locator('.machine-view')).toBeVisible();
});

test('a new version is announced, and starts after the window is closed', async ({ page, context }) => {
  const update = page.getByRole('button', { name: 'Versi baru siap', exact: true });
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect(update).toHaveCount(0);
  writeFileSync(SW, built.replace("'jinka-", "'jinka-new-"));
  await page.goto('/');
  await update.click();
  await expect(page.getByRole('status')).toContainText('Tutup semua jendela');
  const copies = () => page.evaluate(() => caches.keys());
  expect(await copies()).toHaveLength(2);

  await page.close();
  const next = await context.newPage();
  await next.goto('/');
  await expect
    .poll(() => next.evaluate(() => caches.keys()))
    .toEqual([expect.stringContaining('jinka-new-')]);
  await expect(next.getByRole('button', { name: 'Versi baru siap', exact: true })).toHaveCount(0);
});

test('the browser accepts it as an app', async ({ page, context }) => {
  await page.goto('/');
  const devtools = await context.newCDPSession(page);
  const { errors, data } = await devtools.send('Page.getAppManifest');
  expect(errors).toEqual([]);
  const manifest = JSON.parse(data!);
  expect(manifest).toMatchObject({ name: 'Jinka Studio', display: 'standalone', start_url: '/' });
  for (const { src, sizes, type } of manifest.icons) {
    const size = await page.evaluate(async (url) => {
      const blob = await (await fetch(url)).blob();
      const { width, height } = await createImageBitmap(blob);
      return { type: blob.type, sizes: `${width}x${height}` };
    }, src);
    expect(size).toEqual({ type, sizes });
  }
});
