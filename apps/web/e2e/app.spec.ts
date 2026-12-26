import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';

const root = new URL('../../../', import.meta.url);
const file = (path: string) => new URL(path, root).pathname;
const golden = (name: string) => readFileSync(file(`reference/golden/${name}`), 'utf8').trim();
type Mock = { o: string[]; ctl: number[]; stall: boolean; cls: number };
const received = (page: Page) => page.evaluate(() => (window as unknown as Mock).o.join(''));
const tab = (page: Page, name: 'Objek' | 'Bahan' | 'Mesin') =>
  page.getByRole('tab', { name, exact: true }).click();
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function openSample(page: Page) {
  await page.getByTestId('file').setInputFiles(file('samples/contoh.svg'));
  await expect(page.getByLabel('Lebar', { exact: true })).toHaveValue('9.22');
  await expect(page.getByLabel('Tinggi', { exact: true })).toHaveValue('4.5');
}
async function connect(page: Page) {
  await button(page, 'Hubungkan mesin').click();
  await expect(button(page, 'Putuskan')).toBeVisible();
}
async function disablePacing(page: Page) {
  await tab(page, 'Mesin');
  await page.getByText('Pengaturan mesin', { exact: true }).click();
  await page.getByLabel('Kirim bertahap mengikuti kecepatan mesin').uncheck();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript({ path: file('reference/webusb-mock.js') });
  // The golden files come from v1, which used 40 units per mm.
  await page.addInitScript(() => {
    localStorage['jinka-studio'] ??= JSON.stringify({ unitX: 40, unitY: 40, pacing: false });
  });
  await page.goto('/');
});

test('letter F reaches the machine exactly like the golden file', async ({ page }) => {
  await connect(page);
  await button(page, 'Tes huruf F').click();
  await expect(page.getByRole('status')).toContainText('Semua data terkirim', { timeout: 20_000 });
  expect(await received(page)).toBe(golden('tes-huruf-f.plt'));
});

test('sample SVG, turned the way v1 drew it, matches the golden file', async ({ page }) => {
  await openSample(page);
  await page.getByRole('radio', { name: '180°' }).check();
  // Typed in cm, kept in mm: the conversion must not add rounding noise.
  await page.getByLabel('Lebar', { exact: true }).fill('5');
  await page.getByLabel('Lebar', { exact: true }).fill('9.22');
  const download = page.waitForEvent('download');
  await button(page, 'Unduh .plt').click();
  expect(readFileSync(await (await download).path(), 'utf8')).toBe(golden('contoh-1x.plt'));
});

test('8 copies with speed and force match the golden file on the machine', async ({ page }) => {
  await openSample(page);
  await page.getByRole('radio', { name: '180°' }).check();
  await tab(page, 'Bahan');
  await page.getByLabel('Jumlah').fill('8');
  await tab(page, 'Mesin');
  await page.getByLabel('Atur kecepatan dan tekanan dari sini').check();
  await disablePacing(page);
  await connect(page);
  await button(page, 'Potong sekarang').click();
  await expect(page.getByRole('status')).toContainText('Semua data terkirim');
  expect(await received(page)).toBe(golden('contoh-8x-vs100-fs60.plt'));
});

test('jog arrows move as seen from the machine front', async ({ page }) => {
  await connect(page);
  await button(page, 'Geser ke kiri').click();
  await expect.poll(() => received(page)).toBe('IN;PU0,400;');
  await button(page, 'Geser ke atas').click();
  await expect.poll(() => received(page)).toBe('IN;PU0,400;PU400,400;');
  await button(page, 'Ke nol').click();
  await expect.poll(() => received(page)).toBe('IN;PU0,400;PU400,400;PU0,0;');
});

test('positions and jog steps are shown in cm', async ({ page }) => {
  await connect(page);
  await page.getByLabel('Langkah geser').selectOption('0,05 cm');
  await button(page, 'Geser ke kiri').click();
  await expect.poll(() => received(page)).toBe('IN;PU0,20;');
  await expect(page.getByText('0,05 × 0 cm')).toBeVisible();
});

test('the unit can be switched, changes nothing in the job, and is remembered', async ({ page }) => {
  await openSample(page);
  await page.getByRole('radio', { name: '180°' }).check();
  const width = page.getByLabel('Lebar', { exact: true });
  await page.getByLabel('Satuan', { exact: true }).selectOption('mm');
  await expect(width).toHaveValue('92.2');
  await width.fill('50');
  await width.fill('92.2');
  const download = page.waitForEvent('download');
  await button(page, 'Unduh .plt').click();
  expect(readFileSync(await (await download).path(), 'utf8')).toBe(golden('contoh-1x.plt'));

  await connect(page);
  await page.getByLabel('Langkah geser').selectOption('0,5 mm');
  await button(page, 'Geser ke kiri').click();
  await expect(page.getByText('0,5 × 0 mm')).toBeVisible();

  await page.reload();
  await tab(page, 'Bahan');
  await expect(page.getByLabel('Lebar bahan')).toHaveValue('595');
  await page.getByLabel('Satuan', { exact: true }).selectOption('cm');
  await expect(page.getByLabel('Lebar bahan')).toHaveValue('59.5');
});

test('cutting starts from the chosen position, and framing keeps the blade up', async ({ page }) => {
  await openSample(page);
  await disablePacing(page);
  await connect(page);
  await button(page, 'Geser ke kiri').click();
  await button(page, 'Mulai potong dari sini').click();
  await button(page, 'Keliling desain').click();
  await expect(page.getByRole('status')).toContainText('mengelilingi');
  const sent = await received(page);
  expect(sent).toContain('PU200,600;');
  expect(sent).not.toContain('PD');
});

test('a job outside the cutting area cannot be sent', async ({ page }) => {
  await openSample(page);
  await connect(page);
  await page.getByLabel('Lebar', { exact: true }).fill('70');
  await expect(page.getByText('lebih lebar dari bahan')).toBeVisible();
  await expect(button(page, 'Potong sekarang')).toBeDisabled();
  await expect(button(page, 'Keliling desain')).toBeDisabled();
  await expect(button(page, 'Unduh .plt')).toBeDisabled();
  await page.getByLabel('Lebar', { exact: true }).fill('9.22');
  // Turned around, a sharp corner lies at zero and the blade offset would cross it.
  await page.getByRole('radio', { name: '180°' }).check();
  await tab(page, 'Bahan');
  await page.getByLabel('Jarak dari tepi bahan').fill('0');
  await expect(page.getByText('sebelum tepi bahan')).toBeVisible();
  await expect(button(page, 'Potong sekarang')).toBeDisabled();
  expect(await received(page)).toBe('');
});

test('narrow material wraps the copies and limits the design', async ({ page }) => {
  await openSample(page);
  await tab(page, 'Bahan');
  await page.getByLabel('Lebar bahan').fill('21');
  await page.getByLabel('Jumlah').fill('3');
  const download = page.waitForEvent('download');
  await button(page, 'Unduh .plt').click();
  const plt = readFileSync(await (await download).path(), 'utf8');
  const across = [...plt.matchAll(/P[UD]\d+,(\d+)/g)].map((m) => Number(m[1]) / 40);
  expect(Math.max(...across)).toBeLessThanOrEqual(210);
  expect(Math.max(...across)).toBeGreaterThan(180);

  await tab(page, 'Objek');
  await page.getByLabel('Lebar', { exact: true }).fill('21');
  await expect(page.getByText('lebih lebar dari bahan')).toBeVisible();
  await expect(button(page, 'Unduh .plt')).toBeDisabled();
});

test('the machine reach is shorter when Origin was set further along its ruler', async ({ page }) => {
  await openSample(page);
  await page.getByLabel('Lebar', { exact: true }).fill('35');
  await expect(button(page, 'Unduh .plt')).toBeEnabled();
  await tab(page, 'Bahan');
  await page.getByLabel('Origin di penggaris mesin').fill('40');
  await expect(page.getByText('melewati jangkauan mesin')).toBeVisible();
  await expect(button(page, 'Unduh .plt')).toBeDisabled();
});

test('the blade can be moved past the material, but not past the machine reach', async ({ page }) => {
  await tab(page, 'Bahan');
  await page.getByLabel('Lebar bahan').fill('5');
  await page.getByLabel('Origin di penggaris mesin').fill('61');
  await connect(page);
  await page.getByLabel('Langkah geser').selectOption('5 cm');
  await button(page, 'Geser ke kiri').click();
  await expect(page.getByText('5 × 0 cm')).toBeVisible();
  await button(page, 'Geser ke kiri').click();
  await expect(page.getByText('8 × 0 cm')).toBeVisible();
  await expect.poll(() => received(page)).toBe('IN;PU0,2000;PU0,3200;');
});

test('material width counts from where cutting starts', async ({ page }) => {
  await openSample(page);
  await tab(page, 'Bahan');
  await page.getByLabel('Lebar bahan').fill('12');
  await connect(page);
  await page.getByLabel('Langkah geser').selectOption('5 cm');
  await button(page, 'Geser ke kiri').click();
  await button(page, 'Mulai potong dari sini').click();
  await expect(button(page, 'Potong sekarang')).toBeEnabled();
});

test('a sheet also limits the length, counted from where cutting starts', async ({ page }) => {
  await openSample(page);
  await tab(page, 'Bahan');
  await page.getByLabel('Lebar bahan').fill('21');
  await page.getByLabel('Jumlah').fill('5');
  await expect(page.getByLabel('Panjang bahan')).toHaveCount(0);
  await page.getByLabel('Bahan lembaran').check();
  const length = page.getByLabel('Panjang bahan');
  await expect(length).toHaveValue('29.7');
  await expect(button(page, 'Unduh .plt')).toBeEnabled();
  await length.fill('14');
  await expect(page.getByText('lebih panjang dari bahan')).toBeVisible();
  await expect(button(page, 'Unduh .plt')).toBeDisabled();

  await length.fill('15');
  await expect(button(page, 'Unduh .plt')).toBeEnabled();
  await connect(page);
  await button(page, 'Geser ke atas').click();
  await button(page, 'Mulai potong dari sini').click();
  await expect(button(page, 'Potong sekarang')).toBeEnabled();

  await length.fill('14');
  await page.getByLabel('Bahan lembaran').uncheck();
  await expect(button(page, 'Potong sekarang')).toBeEnabled();
});

test('help is opened and closed per section', async ({ page }) => {
  const help = page.getByText('Tepi kanan bahan dihitung dari awal potong', { exact: false });
  await expect(help).toBeHidden();
  await tab(page, 'Bahan');
  const toggle = button(page, 'Info Bahan');
  await toggle.click();
  await expect(help).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(help).toBeHidden();

  await connect(page);
  await button(page, 'Info Posisi pisau').click();
  await expect(page.getByText('Pisau selalu terangkat', { exact: false })).toBeVisible();
});

test('a name in a script font is joined and cut', async ({ page }) => {
  await disablePacing(page);
  await connect(page);
  await button(page, 'Tambah teks').click();
  const text = page.getByLabel('Teks', { exact: true });
  await expect(text).toBeFocused();
  await text.fill('mum');
  await page.getByLabel('Font', { exact: true }).selectOption('Pacifico');
  await expect(button(page, 'Potong sekarang')).toBeEnabled();
  await button(page, 'Potong sekarang').click();
  await expect(page.getByRole('status')).toContainText('Semua data terkirim');
  const joined = await received(page);
  expect(cuts(joined)).toBe(1);

  await page.getByLabel('Gabungkan huruf yang bersentuhan').uncheck();
  await button(page, 'Potong sekarang').click();
  await expect.poll(async () => cuts((await received(page)).slice(joined.length))).toBe(3);
});

test('editing text keeps the letter size', async ({ page }) => {
  await button(page, 'Tambah teks').click();
  await page.getByLabel('Teks', { exact: true }).fill('H');
  await page.getByLabel('Font', { exact: true }).selectOption('Bebas Neue');
  const height = page.getByLabel('Tinggi', { exact: true });
  await expect(height).toHaveValue('3.5');
  await height.fill('7');
  await page.getByLabel('Teks', { exact: true }).fill('HI');
  await page.getByLabel('Teks', { exact: true }).fill('HIH');
  await expect(height).toHaveValue('7');
  await expect(page.getByRole('group', { name: 'Rata' })).toHaveCount(0);
  await page.getByLabel('Teks', { exact: true }).fill('HIH\nH');
  await expect(height).toHaveValue('19');
  await page.getByRole('radio', { name: 'Tengah' }).check();
});

const cuts = (plt: string) => plt.split('PU;').filter((part) => part.includes('PD')).length;
async function plt(page: Page) {
  const download = page.waitForEvent('download');
  await button(page, 'Unduh .plt').click();
  return readFileSync(await (await download).path(), 'utf8');
}
/** Total length of all cuts, in mm. */
async function cutLengthOf(page: Page) {
  let [length, x, y] = [0, 0, 0];
  for (const [, command, a, b] of (await plt(page)).matchAll(/P([UD])(\d+),(\d+)/g)) {
    if (command === 'D') length += Math.hypot(Number(a) - x, Number(b) - y) / 40;
    [x, y] = [Number(a), Number(b)];
  }
  return length;
}
const objects = (page: Page) => page.getByRole('list', { name: 'Objek' }).getByRole('listitem');

test('text and SVG are cut together in one job', async ({ page }) => {
  await openSample(page);
  await button(page, 'Tambah teks').click();
  await page.getByLabel('Teks', { exact: true }).fill('mum');
  await expect(objects(page)).toHaveText([/contoh\.svg/, /mum/]);
  await expect.poll(async () => cuts(await plt(page))).toBe(cuts(golden('contoh-1x.plt')) + 1);

  await expect(page.getByText('contoh.svg: Ada teks yang belum diubah')).toBeVisible();

  // Beside the SVG, not on top of it: 0.5 margin + 9.22 + 0.3 gap.
  await expect(page.getByLabel('Dari tepi kanan')).toHaveValue('10.02');
  await expect(page.getByLabel('Dari tepi depan')).toHaveValue('0.5');

  // Each object keeps its own size and turn.
  await page.getByLabel('Tinggi', { exact: true }).fill('2');
  await page.getByRole('radio', { name: '90°' }).check();
  await button(page, 'contoh.svg').click();
  await expect(page.getByLabel('Teks', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Lebar', { exact: true })).toHaveValue('9.22');
  await expect(page.getByRole('radio', { name: '0°', exact: true })).toBeChecked();
  await button(page, 'mum').click();
  await expect(page.getByLabel('Teks', { exact: true })).toHaveValue('mum');
  await expect(page.getByLabel('Tinggi', { exact: true })).toHaveValue('2');
  await expect(page.getByRole('radio', { name: '90°' })).toBeChecked();
});

test('two texts can each have their own font', async ({ page }) => {
  const [text, font] = [page.getByLabel('Teks', { exact: true }), page.getByLabel('Font', { exact: true })];
  await button(page, 'Tambah teks').click();
  await text.fill('Satu');
  await font.selectOption('Lobster');
  await button(page, 'Tambah teks').click();
  await expect(objects(page)).toHaveCount(2);
  await expect(text).toBeFocused();
  await text.fill('Dua');
  await font.selectOption('Bebas Neue');
  await button(page, 'Satu').click();
  await expect(font).toHaveValue('Lobster');
});

test('an object can be removed', async ({ page }) => {
  await openSample(page);
  await button(page, 'Tambah teks').click();
  await expect(objects(page)).toHaveCount(2);
  await button(page, 'Hapus Nama').click();
  await expect(objects(page)).toHaveText([/contoh\.svg/]);
  await expect(page.getByLabel('Lebar', { exact: true })).toHaveValue('9.22');
  await button(page, 'Hapus contoh.svg').click();
  await expect(page.getByText('Jatuhkan SVG, PNG, atau JPG di sini')).toBeVisible();
  await expect(button(page, 'Unduh .plt')).toBeDisabled();
});

test('an object is duplicated beside the design, with everything that was set', async ({ page }) => {
  await openSample(page);
  await page.getByLabel('Lebar', { exact: true }).fill('5');
  await page.getByRole('radio', { name: '90°' }).check();
  const single = await cutLengthOf(page);
  await button(page, 'Duplikat contoh.svg').click();
  await expect(objects(page)).toHaveCount(2);
  // The copy is selected, so it can be changed at once.
  await expect(page.getByLabel('Lebar', { exact: true })).toHaveValue('5');
  await expect(page.getByRole('radio', { name: '90°' })).toBeChecked();
  // 0.5 margin, 2.44 wide after the turn, and the gap between stickers.
  expect(Number(await page.getByLabel('Dari tepi kanan').inputValue())).toBeGreaterThan(2.9);
  expect(await cutLengthOf(page)).toBeCloseTo(2 * single, 0);
  // Also from the keyboard, and one step each.
  await page.keyboard.press('ControlOrMeta+d');
  await expect(objects(page)).toHaveCount(3);
  await button(page, 'Urungkan').click();
  await expect(objects(page)).toHaveCount(2);
});

/** An A4 sheet with the sample at the right front and a text of 4 cm beside it. Gives the middle of both. */
async function sampleAndText(page: Page) {
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await openSample(page);
  await button(page, 'Tambah teks').click();
  await expect(page.getByLabel('Teks', { exact: true })).toHaveValue('Nama');
  await page.getByLabel('Lebar', { exact: true }).fill('4');
  await page.getByLabel('Dari tepi kanan').fill('12');
  await page.getByLabel('Dari tepi depan').fill('3');
  const height = 10 * Number(await page.getByLabel('Tinggi', { exact: true }).inputValue());
  const at = await sheetPoint(page);
  return { at, sample: at(5 + 92.2 / 2, 5 + 45 / 2), text: at(120 + 20, 30 + height / 2), height };
}
const place = async (page: Page) =>
  [
    Number(await page.getByLabel('Dari tepi kanan').inputValue()),
    Number(await page.getByLabel('Dari tepi depan').inputValue()),
  ] as const;

async function addShape(page: Page, name: string) {
  await button(page, 'Tambah bentuk').click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

test('shapes are drawn at the size that is typed, and keep their corners', async ({ page }) => {
  const [width, height] = [
    page.getByLabel('Lebar', { exact: true }),
    page.getByLabel('Tinggi', { exact: true }),
  ];
  await addShape(page, 'Kotak');
  await expect(width).toHaveValue('8');
  await width.fill('10');
  // Not locked, so it can have any proportions.
  await expect(height).toHaveValue('5');
  const perimeter = 2 * (100 + 50);
  // The blade cuts on for 1 mm where the line closes, and swivels at the corners.
  expect(Math.abs((await cutLengthOf(page)) - perimeter)).toBeLessThan(4);
  const square = await cutLengthOf(page);
  await page.getByLabel('Sudut bulat').fill('2');
  await expect.poll(() => cutLengthOf(page)).toBeLessThan(square - 30);
  await page.getByLabel('Kunci perbandingan lebar dan tinggi').check();
  await width.fill('5');
  await expect(height).toHaveValue('2.5');
  await expect(page.getByLabel('Sudut bulat')).toHaveValue('2');

  await addShape(page, 'Lingkaran');
  await expect(objects(page)).toHaveText([/Kotak/, /Lingkaran/]);
  await width.fill('6');
  await expect(height).toHaveValue('6');
  await page.getByLabel('Kunci perbandingan lebar dan tinggi').uncheck();
  await height.fill('3');
  await expect(objects(page)).toHaveText([/Kotak/, /Oval/]);

  // Kept as shapes, not only as lines.
  await page.waitForTimeout(600);
  await page.reload();
  await button(page, 'Kotak').click();
  await expect(page.getByLabel('Sudut bulat')).toHaveValue('2');
});

test('the turns are next to each other, below their title', async ({ page }) => {
  await openSample(page);
  const tops = await page
    .getByRole('group', { name: 'Putar' })
    .getByRole('radio')
    .evaluateAll((all) => all.map((radio) => radio.getBoundingClientRect().top));
  expect(new Set(tops).size).toBe(1);
  const title = (await page.getByText('Putar', { exact: true }).boundingBox())!;
  expect(title.y + title.height).toBeLessThanOrEqual(tops[0]!);
});

test('a text gets a line around it for a name sticker', async ({ page }) => {
  await button(page, 'Tambah teks').click();
  const width = page.getByLabel('Lebar', { exact: true });
  await expect(page.getByLabel('Teks', { exact: true })).toHaveValue('Nama');
  await width.fill('10');
  const letters = await cutLengthOf(page);
  await page.getByLabel('Garis yang dipotong').selectOption('Huruf dan garis tepi');
  // 2 mm on both sides.
  await expect(width).toHaveValue('10.4');
  await expect(page.getByLabel('Jarak garis tepi')).toHaveValue('0.2');
  const both = await cutLengthOf(page);
  expect(both).toBeGreaterThan(letters + 200);
  await page.getByLabel('Garis yang dipotong').selectOption('Garis tepi saja');
  await expect.poll(() => cutLengthOf(page)).toBeLessThan(both - letters + 20);
  await page.getByLabel('Jarak garis tepi').fill('0.5');
  await expect(width).toHaveValue('11');
});

test('several objects are chosen, moved, enlarged and removed together', async ({ page }) => {
  const { at, sample, text } = await sampleAndText(page);
  const width = page.getByLabel('Lebar', { exact: true });
  await page.mouse.click(...sample);
  await page.keyboard.down('Shift');
  await page.mouse.click(...text);
  await page.keyboard.up('Shift');
  await expect(page.getByText('2 objek dipilih')).toBeVisible();
  // From 0.5 to 16 across.
  await expect(width).toHaveValue('15.5');
  expect(await place(page)).toEqual([0.5, 0.5]);

  // Dragging one takes the other along.
  await page.keyboard.down('Alt');
  await drag(page, sample, [
    sample[0] + at(20, 10)[0] - at(0, 0)[0],
    sample[1] + at(20, 10)[1] - at(0, 0)[1],
  ]);
  await page.keyboard.up('Alt');
  const [right, front] = await place(page);
  expect(right).toBeCloseTo(2.5, 1);
  expect(front).toBeCloseTo(1.5, 1);
  await expect(width).toHaveValue('15.5');
  await button(page, 'Urungkan').click();
  expect(await place(page)).toEqual([0.5, 0.5]);

  // Half the size: also the distance between them.
  await width.fill('7.75');
  await button(page, 'Nama').click();
  await expect(width).toHaveValue('2');
  expect((await place(page))[0]).toBeCloseTo(0.5 + (12 - 0.5) / 2, 2);
  await button(page, 'Urungkan').click();

  await page.locator('h1').click();
  await page.keyboard.press('ControlOrMeta+a');
  await expect(page.getByText('2 objek dipilih')).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(objects(page)).toHaveCount(0);
  await button(page, 'Urungkan').click();
  await expect(objects(page)).toHaveCount(2);
});

test('a box drawn beside the objects chooses what it touches', async ({ page }) => {
  const { at, sample } = await sampleAndText(page);
  await drag(page, at(180, 100), at(130, 20));
  await expect(button(page, 'Nama')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'contoh.svg')).toHaveAttribute('aria-pressed', 'false');
  await drag(page, at(180, 100), at(40, 10));
  await expect(page.getByText('2 objek dipilih')).toBeVisible();
  // A click on one of them means only that one.
  await page.mouse.click(...sample);
  await expect(button(page, 'Nama')).toHaveAttribute('aria-pressed', 'false');
});

test('a group is chosen with one click, kept in the project, and taken apart again', async ({ page }) => {
  const { at, sample, text } = await sampleAndText(page);
  await page.locator('h1').click();
  await page.keyboard.press('ControlOrMeta+a');
  await button(page, 'Jadikan grup').click();
  await page.mouse.click(...at(180, 200));
  await page.mouse.click(...sample);
  await expect(page.getByText('2 objek dipilih')).toBeVisible();
  // One object inside it, from the picture and from the list.
  await page.mouse.dblclick(...text);
  await expect(page.getByLabel('Teks', { exact: true })).toHaveValue('Nama');
  await button(page, 'contoh.svg').click();
  await expect(page.getByLabel('Lebar', { exact: true })).toHaveValue('9.22');

  // The copy is a group of its own.
  await button(page, 'Grup 2 objek').click();
  await page.keyboard.press('ControlOrMeta+d');
  await expect(button(page, 'Grup 2 objek')).toHaveCount(2);
  await expect(page.getByText('2 objek dipilih')).toBeVisible();

  const download = page.waitForEvent('download');
  await button(page, 'Simpan').click();
  const saved = readFileSync(await (await download).path());
  await button(page, 'Baru').click();
  await page
    .getByTestId('project-file')
    .setInputFiles({ name: 'a.jinka', mimeType: 'application/json', buffer: saved });
  await expect(button(page, 'Grup 2 objek')).toHaveCount(2);
  await button(page, 'Grup 2 objek').first().click();
  await button(page, 'Pisahkan grup').click();
  await expect(button(page, 'Grup 2 objek')).toHaveCount(1);
});

test('objects are aligned with each other, and a single one with the material', async ({ page }) => {
  await sampleAndText(page);
  await page.locator('h1').click();
  await page.keyboard.press('ControlOrMeta+a');
  // As seen on the screen: right is where the ruler starts.
  await button(page, 'Rata kanan').click();
  await button(page, 'Nama').click();
  expect((await place(page))[0]).toBe(0.5);
  await button(page, 'Rata kiri').click();
  // 21 wide, a margin of 0.5 and a text of 4.
  expect((await place(page))[0]).toBeCloseTo(16.5, 1);
  await button(page, 'Rata tengah').click();
  expect((await place(page))[0]).toBeCloseTo(8.5, 1);
  await button(page, 'Rata bawah').click();
  expect((await place(page))[1]).toBe(0.5);
});

test('several objects are turned as one drawing', async ({ page }) => {
  await sampleAndText(page);
  await page.locator('h1').click();
  await page.keyboard.press('ControlOrMeta+a');
  const [width, height] = [
    page.getByLabel('Lebar', { exact: true }),
    page.getByLabel('Tinggi', { exact: true }),
  ];
  const before = [await width.inputValue(), await height.inputValue()];
  await button(page, 'Putar 90°').click();
  await expect(width).toHaveValue(before[1]!);
  await expect(height).toHaveValue(before[0]!);
  expect(await place(page)).toEqual([0.5, 0.5]);
});

test('keys move and remove the selected object, but not while typing', async ({ page }) => {
  await openSample(page);
  const [right, front] = [page.getByLabel('Dari tepi kanan'), page.getByLabel('Dari tepi depan')];
  await page.locator('h1').click();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Shift+ArrowUp');
  await expect(right).toHaveValue('0.6');
  await expect(front).toHaveValue('1.5');
  // Never off the material.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await expect(right).toHaveValue('0.5');

  // In a field the same keys edit the text.
  await button(page, 'Tambah teks').click();
  const text = page.getByLabel('Teks', { exact: true });
  await text.fill('Nama');
  await text.press('Backspace');
  await text.press('ArrowLeft');
  await expect(text).toHaveValue('Nam');
  await expect(objects(page)).toHaveCount(2);

  await page.locator('h1').click();
  await page.keyboard.press('Delete');
  await expect(objects(page)).toHaveText([/contoh\.svg/]);
  await button(page, 'Urungkan').click();
  await expect(objects(page)).toHaveCount(2);
});

test('arrow keys do not move the design after a jog button, and never the blade', async ({ page }) => {
  await openSample(page);
  await connect(page);
  await button(page, 'Geser ke kiri').click();
  await expect.poll(() => received(page)).toBe('IN;PU0,400;');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByLabel('Dari tepi kanan')).toHaveValue('0.5');
  await page.locator('h1').click();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByLabel('Dari tepi kanan')).toHaveValue('0.6');
  expect(await received(page)).toBe('IN;PU0,400;');
});

test('the material can be enlarged and moved, and objects are still dragged to scale', async ({ page }) => {
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await openSample(page);
  const at = await sheetPoint(page);
  const px = at(0, 0)[0] - at(1, 0)[0];
  const [right, front] = [page.getByLabel('Dari tepi kanan'), page.getByLabel('Dari tepi depan')];
  const fit = button(page, 'Paskan ke layar');
  await expect(fit).toBeDisabled();
  const middle = at(5 + 92.2 / 2, 5 + 45 / 2);
  await page.mouse.move(...middle);
  await page.mouse.wheel(0, -462.1);
  await expect(fit).toBeEnabled();
  // Twice as large around the pointer: 20 mm is now twice as many pixels.
  await page.keyboard.down('Alt');
  await drag(page, middle, [middle[0] - 40 * px, middle[1] - 20 * px]);
  await page.keyboard.up('Alt');
  expect(Number(await right.inputValue())).toBeCloseTo(2.5, 1);
  expect(Number(await front.inputValue())).toBeCloseTo(1.5, 1);

  // Beside the objects the picture itself is dragged, and the object goes along.
  const free = at(150, 150);
  await drag(page, free, [free[0] + 60, free[1] + 30]);
  await expect(right).toHaveValue(/^2\.[45]/);
  await page.keyboard.down('Alt');
  const moved = [middle[0] - 40 * px + 60, middle[1] - 20 * px + 30] as const;
  await drag(page, moved, [moved[0] + 20 * px, moved[1]]);
  await page.keyboard.up('Alt');
  expect(Number(await right.inputValue())).toBeCloseTo(1.5, 1);

  await fit.click();
  await expect(fit).toBeDisabled();
  await button(page, 'Perbesar').click();
  await expect(fit).toBeEnabled();
  await button(page, 'Perkecil').click();
  await expect(fit).toBeDisabled();
});

test('an object is moved by dragging it, but not off the material', async ({ page }) => {
  await openSample(page);
  const [right, front] = [page.getByLabel('Dari tepi kanan'), page.getByLabel('Dari tepi depan')];
  const before = await plt(page);
  const canvas = (await page.locator('canvas').boundingBox())!;
  const px = Math.min((canvas.width - 42) / (5 + 92.2 + 5 + 5), (canvas.height - 92) / (5 + 45 + 5 + 5));
  const x = canvas.x + canvas.width - 28 - (5 + 92.2 / 2) * px;
  const y = canvas.y + canvas.height - 28 - (5 + 45 / 2) * px;
  await page.mouse.move(x, y);
  await page.mouse.down();
  // 20 mm to the left and 10 mm away from the front.
  await page.mouse.move(x - 10 * px, y);
  await page.mouse.move(x - 20 * px, y - 10 * px);
  await page.mouse.up();
  expect(Number(await right.inputValue())).toBeCloseTo(2.5, 1);
  expect(Number(await front.inputValue())).toBeCloseTo(1.5, 1);

  // One drag is one step.
  await button(page, 'Urungkan').click();
  await expect(right).toHaveValue('0.5');
  await expect(front).toHaveValue('0.5');

  await right.fill('2.5');
  await front.fill('1.5');
  // 40 units per mm: 10 mm along is X, 20 mm across is Y. Only cuts count, the blade still starts at zero.
  const box = (text: string) => {
    const cut = [...text.matchAll(/PD(\d+),(\d+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
    const [along, across] = [cut.map(([x]) => x), cut.map(([, y]) => y)];
    return [Math.min(...along), Math.max(...along), Math.min(...across), Math.max(...across)];
  };
  const [x0, x1, y0, y1] = box(before) as [number, number, number, number];
  expect(box(await plt(page))).toEqual([x0 + 400, x1 + 400, y0 + 800, y1 + 800]);

  await right.fill('0.5');
  await front.fill('0.5');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 50 * px, y + 20 * px, { steps: 3 });
  await page.mouse.up();
  await expect(right).toHaveValue('0.5');
  await expect(front).toHaveValue('0.5');
});

/** From mm on an A4 sheet, counted from its front right corner, to the screen. */
async function sheetPoint(page: Page) {
  const c = (await page.locator('canvas').boundingBox())!;
  const px = Math.min((c.width - 42) / 215, (c.height - 92) / 302);
  return (across: number, along: number) =>
    [c.x + c.width - 28 - across * px, c.y + c.height - 28 - along * px] as const;
}
async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
  await page.mouse.move(...to);
  await page.mouse.up();
}

test('an object is resized by its corners, and turned with its button', async ({ page }) => {
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await openSample(page);
  const [width, height] = [
    page.getByLabel('Lebar', { exact: true }),
    page.getByLabel('Tinggi', { exact: true }),
  ];
  const [right, front] = [page.getByLabel('Dari tepi kanan'), page.getByLabel('Dari tepi depan')];
  const at = await sheetPoint(page);
  // The corner is drawn 5 pixels outside the object. Pulled to twice the size, the near corner stays.
  const [cx, cy] = at(5 + 92.2, 5 + 45);
  const [tx, ty] = at(5 + 184.4, 5 + 90);
  await drag(page, [cx - 5, cy - 5], [tx - 5, ty - 5]);
  expect(Number(await width.inputValue())).toBeCloseTo(18.44, 0);
  expect(Number(await height.inputValue())).toBeCloseTo(9, 0);
  await expect(right).toHaveValue('0.5');
  await expect(front).toHaveValue('0.5');

  // One drag is one step.
  await button(page, 'Urungkan').click();
  await expect(width).toHaveValue('9.22');

  // From the near corner the far one stays, and the object cannot leave the material.
  await right.fill('3');
  await front.fill('3');
  const [nx, ny] = at(30, 30);
  await drag(page, [nx + 5, ny + 5], [nx + 300, ny + 300]);
  expect(Number(await width.inputValue())).toBeGreaterThan(10);
  expect(Number(await right.inputValue()) + Number(await width.inputValue())).toBeCloseTo(3 + 9.22, 1);
  expect(Number(await right.inputValue())).toBeGreaterThanOrEqual(0.5);
  expect(Number(await front.inputValue())).toBeGreaterThanOrEqual(0.5);
  await button(page, 'Urungkan').click();
  await expect(width).toHaveValue('9.22');

  const [mx, my] = at(30 + 92.2 / 2, 30 + 45);
  await page.mouse.click(mx, my - 5 - 22);
  await expect(page.getByRole('radio', { name: '90°' })).toBeChecked();
  await expect(right).toHaveValue('3');
});

test('an object is turned to any angle from outside its corners', async ({ page }) => {
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await addShape(page, 'Kotak');
  await page.getByLabel('Dari tepi kanan').fill('6');
  await page.getByLabel('Dari tepi depan').fill('12');
  const [angle, width] = [
    page.getByLabel('Sudut', { exact: true }),
    page.getByLabel('Lebar', { exact: true }),
  ];
  const at = await sheetPoint(page);
  const [cx, cy] = at(60 + 40, 120 + 25);
  const [left, top] = at(60 + 80, 120 + 50);
  /** A place on the screen, turned clockwise around the middle of the box. */
  const spin = ([x, y]: readonly [number, number], degrees: number) => {
    const a = (degrees * Math.PI) / 180;
    return [
      cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a),
      cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a),
    ] as const;
  };
  const beside = [left - 16, top - 16] as const;
  await page.mouse.move(...beside);
  const cursor = () => page.locator('canvas').evaluate((c) => c.style.cursor);
  expect(await cursor()).toContain('data:image/svg+xml');
  await drag(page, beside, spin(beside, 33));
  await expect(angle).toHaveValue('33');
  await expect(page.getByLabel('Dari tepi kanan')).toHaveValue(/^\d+(\.\d{1,3})?$/);
  await expect(width).toHaveValue('8');
  // One drag is one step.
  await button(page, 'Urungkan').click();
  await expect(angle).toHaveValue('0');

  // With Shift in steps of 15 degrees.
  await page.keyboard.down('Shift');
  await drag(page, beside, spin(beside, 33));
  await page.keyboard.up('Shift');
  await expect(angle).toHaveValue('30');

  // The corners went along: this one resizes, straight along the tilted diagonal.
  const corner = spin([left - 5, top - 5], 30);
  await page.mouse.move(...corner);
  expect(await cursor()).toContain('-resize');
  await drag(page, corner, [corner[0] + (corner[0] - cx) / 2, corner[1] + (corner[1] - cy) / 2]);
  expect(Number(await width.inputValue())).toBeCloseTo(10, 0);
  await expect(angle).toHaveValue('30');
  await button(page, 'Urungkan').click();
  await button(page, 'Urungkan').click();
  // Clicking the round arrow still turns by a quarter; dragging it turns freely.
  const arrow = [cx, top - 5 - 22] as const;
  await drag(page, arrow, spin(arrow, -20));
  await expect(angle).toHaveValue('340');
  await button(page, 'Urungkan').click();
  await page.mouse.click(...arrow);
  await expect(angle).toHaveValue('90');
});

test('a tilted object is picked where it is, and several turn together', async ({ page }) => {
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await addShape(page, 'Kotak');
  await page.getByLabel('Dari tepi kanan').fill('6');
  await page.getByLabel('Dari tepi depan').fill('12');
  await page.getByLabel('Sudut', { exact: true }).fill('45');
  await addShape(page, 'Lingkaran');
  await page.getByLabel('Dari tepi kanan').fill('2');
  await page.getByLabel('Dari tepi depan').fill('2');
  const at = await sheetPoint(page);
  // Inside the footprint of the box, which is 91.9 mm on both sides, but beside the box.
  await page.mouse.click(...at(106 - 40, 166 + 40));
  await expect(button(page, 'Lingkaran')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(...at(106, 166));
  await expect(button(page, 'Kotak')).toHaveAttribute('aria-pressed', 'true');

  await page.locator('h1').click();
  await page.keyboard.press('ControlOrMeta+a');
  const [right, front] = await place(page);
  const [w, h] = [
    Number(await page.getByLabel('Lebar', { exact: true }).inputValue()),
    Number(await page.getByLabel('Tinggi', { exact: true }).inputValue()),
  ];
  const [cx, cy] = at((right + w / 2) * 10, (front + h / 2) * 10);
  const [x, y] = at((right + w) * 10, (front + h) * 10);
  const from = [x - 16, y - 16] as const;
  // A quarter turn, counterclockwise.
  await drag(page, from, [cx + (from[1] - cy), cy - (from[0] - cx)]);
  await button(page, 'Kotak').click();
  await expect(page.getByLabel('Sudut', { exact: true })).toHaveValue('315');
  await button(page, 'Lingkaran').click();
  await expect(page.getByLabel('Sudut', { exact: true })).toHaveValue('270');
});

test('a dragged object snaps to the material and to other objects, unless Alt is held', async ({ page }) => {
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await openSample(page);
  const [right, front] = [page.getByLabel('Dari tepi kanan'), page.getByLabel('Dari tepi depan')];
  const at = await sheetPoint(page);
  const middle = at(5 + 92.2 / 2, 5 + 45 / 2);
  // Almost to the middle of the sheet, which is 105 mm from the edge.
  const near = at(105 - 1, 120);
  await drag(page, middle, near);
  await expect(right).toHaveValue('5.89');
  await button(page, 'Urungkan').click();
  await page.keyboard.down('Alt');
  await drag(page, middle, near);
  await page.keyboard.up('Alt');
  await expect(right).not.toHaveValue('5.89');
  await expect(right).not.toHaveValue('0.5');
  await button(page, 'Urungkan').click();

  // A second one behind the first keeps the gap of 0.3 cm.
  await page.getByTestId('file').setInputFiles(file('samples/contoh.svg'));
  await expect(objects(page)).toHaveCount(2);
  await front.fill('15');
  await right.fill('0.5');
  await drag(page, at(5 + 92.2 / 2, 150 + 45 / 2), at(5 + 92.2 / 2 + 1, 54 + 45 / 2));
  await expect(front).toHaveValue('5.3');
  await expect(right).toHaveValue('0.5');
});

test('mirroring swaps the places of the objects too', async ({ page }) => {
  await openSample(page);
  await button(page, 'Tambah teks').click();
  await expect(page.getByLabel('Dari tepi kanan')).toHaveValue('10.02');
  await tab(page, 'Bahan');
  await page.getByLabel('Cermin seluruh desain').check();
  await tab(page, 'Objek');
  await expect(page.getByLabel('Dari tepi kanan')).toHaveValue('0.5');
  await tab(page, 'Bahan');
  await page.getByLabel('Cermin seluruh desain').uncheck();
  await tab(page, 'Objek');
  await expect(page.getByLabel('Dari tepi kanan')).toHaveValue('10.02');
});

test('an uploaded font is used, and an unusable one explained', async ({ page }) => {
  await button(page, 'Tambah teks').click();
  const upload = page.getByTestId('font-file');
  await upload.setInputFiles({ name: 'rusak.ttf', mimeType: 'font/ttf', buffer: Buffer.from('bukan font') });
  await expect(page.getByRole('status')).toContainText('bukan font TTF atau OTF');
  await upload.setInputFiles(file('apps/web/src/fonts/titanone/TitanOne-Regular.ttf'));
  await expect(page.getByLabel('Font', { exact: true })).toHaveValue('TitanOne-Regular');
  await page.getByLabel('Teks', { exact: true }).fill('A你');
  await expect(page.getByText('tidak punya huruf: 你')).toBeVisible();
  await page.getByLabel('Teks', { exact: true }).fill('');
  await expect(button(page, 'Unduh .plt')).toBeDisabled();
});

test('fonts on the computer can be used after permission', async ({ page }) => {
  const data = readFileSync(file('apps/web/src/fonts/titanone/TitanOne-Regular.ttf')).toString('base64');
  await page.addInitScript((base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const font = {
      fullName: 'Titan Lokal',
      postscriptName: 'TitanLokal',
      blob: async () => new Blob([bytes]),
    };
    let asked = 0;
    // Refused the first time, allowed the second.
    Object.assign(window, { queryLocalFonts: async () => (asked++ ? [font] : []) });
  }, data);
  await page.reload();
  await button(page, 'Tambah teks').click();
  await button(page, 'Font komputer').click();
  await expect(page.getByRole('status')).toContainText('tidak memberi izin');
  await button(page, 'Font komputer').click();
  const width = page.getByLabel('Lebar', { exact: true });
  await expect(width).not.toHaveValue('0');
  const before = await width.inputValue();
  await page.getByLabel('Font', { exact: true }).selectOption('Titan Lokal');
  await expect(width).not.toHaveValue(before);
});

test('the material can be chosen from common sheets and rolls', async ({ page }) => {
  await tab(page, 'Bahan');
  const size = page.getByLabel('Ukuran bahan');
  await expect(size.getByRole('option', { name: 'A3+ tegak (32,9 x 48,3 cm)' })).toBeAttached();
  await size.selectOption('Gulungan 50 cm');
  await expect(page.getByLabel('Lebar bahan')).toHaveValue('50');
  await expect(page.getByLabel('Panjang bahan')).toHaveCount(0);
  await expect(size).toHaveValue('Gulungan 50 cm');
  await size.selectOption('F4 tegak');
  await expect(page.getByLabel('Lebar bahan')).toHaveValue('21.5');
  await expect(page.getByLabel('Panjang bahan')).toHaveValue('33');
  await page.reload();
  await tab(page, 'Bahan');
  await expect(size).toHaveValue('F4 tegak');
  await page.getByLabel('Satuan', { exact: true }).selectOption('mm');
  await expect(size.getByRole('option', { name: 'F4 tegak (215 x 330 mm)' })).toBeAttached();
});

test('every size has arrows to make it a little larger or smaller', async ({ page }) => {
  await openSample(page);
  const click = async (label: string, isUp: boolean) => {
    await page.getByLabel(label, { exact: true }).scrollIntoViewIfNeeded();
    const box = (await page.getByLabel(label, { exact: true }).boundingBox())!;
    await page.mouse.click(box.x + box.width - 12, box.y + box.height * (isUp ? 0.3 : 0.7));
  };
  await tab(page, 'Bahan');
  await page.getByLabel('Lebar bahan').fill('20');
  await click('Lebar bahan', true);
  await expect(page.getByLabel('Lebar bahan')).toHaveValue('20.1');
  await click('Lebar bahan', false);
  await click('Lebar bahan', false);
  await expect(page.getByLabel('Lebar bahan')).toHaveValue('19.9');
  await expect(page.getByLabel('Lebar bahan')).toHaveAttribute('title', /0,1 cm/);
  // Not below the smallest value.
  await page.getByLabel('Jarak antar-stiker').fill('0');
  await click('Jarak antar-stiker', false);
  await expect(page.getByLabel('Jarak antar-stiker')).toHaveValue('0');
  await tab(page, 'Mesin');
  await click('Offset pisau', true);
  await expect(page.getByLabel('Offset pisau')).toHaveValue('0.3');
});

test('a sheet size is chosen by name, with advice for the clamps', async ({ page }) => {
  await openSample(page);
  await tab(page, 'Bahan');
  const size = page.getByLabel('Ukuran bahan');
  await expect(size).toHaveValue('Gulungan selebar mesin');
  await expect(page.getByText('Taruh klip di angka 11,5 cm, 39,5 cm, dan 67 cm')).toBeVisible();
  await size.selectOption('A4 tegak');
  await expect(page.getByLabel('Lebar bahan')).toHaveValue('21');
  await expect(page.getByLabel('Panjang bahan')).toHaveValue('29.7');
  await expect(page.getByText('Taruh klip di angka 11,5 cm, 20 cm, dan 28,5 cm')).toBeVisible();
  // 29.7 minus the 0.5 margin, the 4.5 design, and the last 1.5 that the rollers may not hold.
  await expect(page.getByText(/^23,[12]\d? cm$/)).toBeVisible();
  const loose = page.getByText('1,5 cm terakhir lembaran');
  await expect(loose).toBeHidden();
  await tab(page, 'Objek');
  await page.getByLabel('Dari tepi depan').fill('24');
  await expect(loose).toBeVisible();
  // Only a warning: a longer carrier sheet can still hold it.
  await expect(button(page, 'Unduh .plt')).toBeEnabled();
  await page.getByLabel('Dari tepi depan').fill('0.5');
  await tab(page, 'Bahan');
  await page.getByLabel('Lebar bahan').fill('20');
  await expect(size).toHaveValue('Ukuran sendiri');
  // Around the gap between the rollers, and their smooth ends, the clamps move aside.
  await size.selectOption('A4 tegak');
  await page.getByLabel('Origin di penggaris mesin').fill('26.5');
  await expect(page.getByText('Taruh klip di angka 28,5 cm, 39,5 cm, dan 45,5 cm')).toBeVisible();
  await size.selectOption('Gulungan selebar mesin');
  await expect(page.getByLabel('Panjang bahan')).toHaveCount(0);
});

test('objects can be moved in the 3D view of the machine', async ({ page }) => {
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await page.getByRole('radio', { name: 'Mesin 3D' }).check();
  await openSample(page);
  const canvas = page.locator('.machine-view');
  /** Middle of the cut lines on the screen. */
  const middle = () =>
    canvas.evaluate((c: HTMLCanvasElement) => {
      const { data, width } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      const box = [1e9, 0, 1e9, 0];
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] !== 196 || data[i + 1] !== 0 || data[i + 2] !== 107) continue;
        const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
        box[0] = Math.min(box[0]!, x);
        box[1] = Math.max(box[1]!, x);
        box[2] = Math.min(box[2]!, y);
        box[3] = Math.max(box[3]!, y);
      }
      const { left, top } = c.getBoundingClientRect();
      return [
        left + (box[0]! + box[1]!) / 2 / devicePixelRatio,
        top + (box[2]! + box[3]!) / 2 / devicePixelRatio,
      ] as const;
    });
  const [right, front] = [page.getByLabel('Dari tepi kanan'), page.getByLabel('Dari tepi depan')];
  const [x, y] = await middle();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y - 50, { steps: 4 });
  await page.mouse.up();
  expect(Number(await right.inputValue())).toBeGreaterThan(1);
  expect(Number(await front.inputValue())).toBeGreaterThan(1);
  // The object stays under the pointer, so the way back from the screen to the material is right.
  const [mx, my] = await middle();
  expect(Math.abs(mx - (x - 60))).toBeLessThan(8);
  expect(Math.abs(my - (y - 50))).toBeLessThan(8);

  const place = await right.inputValue();
  const area = (await canvas.boundingBox())!;
  await page.mouse.move(area.x + 30, area.y + area.height / 3);
  await page.mouse.down();
  await page.mouse.move(area.x + 130, area.y + area.height / 3 + 30, { steps: 3 });
  await page.mouse.up();
  const [turned] = await middle();
  expect(Math.abs(turned - mx)).toBeGreaterThan(5);
  await expect(right).toHaveValue(place);
  await button(page, 'Dari depan').click();
  await expect.poll(async () => Math.abs((await middle())[0] - mx)).toBeLessThan(1);
});

/** Width of the cut lines on the screen. */
const cutWidth = (page: Page) =>
  page.locator('.machine-view').evaluate((c: HTMLCanvasElement) => {
    const { data, width } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    let [from, to] = [width, 0];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] !== 196 || data[i + 1] !== 0 || data[i + 2] !== 107) continue;
      from = Math.min(from, (i / 4) % width);
      to = Math.max(to, (i / 4) % width);
    }
    return to - from;
  });

test('the 3D view is enlarged with the wheel and put back with a button', async ({ page }) => {
  await openSample(page);
  await page.getByRole('radio', { name: 'Mesin 3D' }).check();
  await expect(page.locator('.machine-view')).toBeVisible();
  await expect.poll(() => cutWidth(page)).toBeGreaterThan(20);
  const before = await cutWidth(page);
  const area = (await page.locator('.machine-view').boundingBox())!;
  await page.mouse.move(area.x + area.width * 0.7, area.y + area.height * 0.55);
  await page.mouse.wheel(0, -400);
  await expect.poll(() => cutWidth(page)).toBeGreaterThan(before * 1.4);
  await button(page, 'Dari depan').click();
  await expect.poll(() => cutWidth(page)).toBe(before);
});

test('without WebGL the design can still be placed on the machine', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...rest: unknown[]
    ) {
      return type.startsWith('webgl') ? null : original.call(this, type as '2d', ...(rest as []));
    } as typeof original;
  });
  await page.reload();
  await openSample(page);
  await page.getByRole('radio', { name: 'Mesin 3D' }).check();
  await expect(page.getByText('WebGL mati')).toBeVisible();
  await expect.poll(() => cutWidth(page)).toBeGreaterThan(20);
});

/** A 400 x 400 PNG: a disc of 200 pixels wide with a hole of 60, and a speck. */
async function discPng(page: Page, background: string | null, color: string) {
  const base64 = await page.evaluate(
    ([back, fill]) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 400;
      const g = canvas.getContext('2d')!;
      if (back) {
        g.fillStyle = back;
        g.fillRect(0, 0, 400, 400);
      }
      g.fillStyle = fill!;
      g.beginPath();
      g.arc(200, 200, 100, 0, 7);
      g.arc(200, 200, 30, 0, 7, true);
      g.fill();
      g.fillRect(20, 20, 2, 2);
      return canvas.toDataURL('image/png').split(',')[1]!;
    },
    [background, color] as const,
  );
  return { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}

test('a transparent PNG becomes a sticker with an outline of 2 mm', async ({ page }) => {
  await page.getByTestId('file').setInputFiles(await discPng(page, null, '#f80'));
  const width = page.getByLabel('Lebar', { exact: true });
  const outline = page.getByLabel('Garis tepi');
  // 400 pixels are 10 cm, so the disc is 5 cm wide, and 0.2 cm on both sides.
  await expect(width).toHaveValue('5.4');
  await expect(page.getByLabel('Tinggi', { exact: true })).toHaveValue('5.4');
  await expect(outline).toHaveValue('0.2');
  expect(cuts(await plt(page))).toBe(1);

  await outline.fill('0');
  await expect(width).toHaveValue('5');
  await page.getByLabel('Isi lubang').uncheck();
  await expect.poll(async () => cuts(await plt(page))).toBe(2);
  await page.getByLabel('Buang bintik di bawah').fill('0');
  await expect.poll(async () => cuts(await plt(page))).toBe(3);
  await page.getByLabel('Buang bintik di bawah').fill('0.1');
  await page.getByLabel('Isi lubang').check();

  // Twice as large with the outline still at 5 mm.
  await outline.fill('0.5');
  await expect(width).toHaveValue('6');
  await width.fill('11');
  await expect.poll(async () => cuts(await plt(page))).toBe(1);
  const across = [...(await plt(page)).matchAll(/PD\d+,(\d+)/g)].map((m) => Number(m[1]) / 40);
  // The overcut and the blade offset add a little.
  expect(Math.abs(Math.max(...across) - Math.min(...across) - 110)).toBeLessThan(0.6);
  await outline.fill('0');
  await expect(width).toHaveValue('10');
});

test('an opaque image is cut out of its background', async ({ page }) => {
  await page.getByTestId('file').setInputFiles(await discPng(page, '#fff', '#fd0'));
  await expect(page.getByLabel('Yang dipotong')).toHaveValue('background');
  // A soft edge is still a little off the background, so the line lies just outside it.
  await expect(page.getByLabel('Lebar', { exact: true })).toHaveValue(/^5(\.0[1-3])?$/);
  // Yellow is not dark.
  await page.getByLabel('Yang dipotong').selectOption('Bagian yang gelap');
  await expect(page.getByText('Tidak ada bentuk yang terbaca')).toBeVisible();
  await expect(button(page, 'Unduh .plt')).toBeDisabled();
  await page.getByLabel('Kepekaan').fill('90');
  await expect(button(page, 'Unduh .plt')).toBeEnabled();
});

test('an image is kept in a project and can still be adjusted', async ({ page }) => {
  await page.getByTestId('file').setInputFiles(await discPng(page, null, '#08f'));
  await expect(page.getByLabel('Lebar', { exact: true })).toHaveValue('5.4');
  const before = await plt(page);
  const download = page.waitForEvent('download');
  await button(page, 'Simpan').click();
  const saved = readFileSync(await (await download).path());
  await button(page, 'Baru').click();
  await page.getByTestId('project-file').setInputFiles({ name: 'a.jinka', mimeType: '', buffer: saved });
  await expect.poll(() => plt(page)).toBe(before);
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByLabel('Lebar', { exact: true })).toHaveValue('5.4');
  await page.getByLabel('Garis tepi').fill('0.3');
  await expect(page.getByLabel('Lebar', { exact: true })).toHaveValue('5.6');
  await expect.poll(() => plt(page)).not.toBe(before);
});

test('the image lies under its cut lines, however it is turned or mirrored', async ({ page }) => {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 300;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#0f0';
    g.fillRect(20, 20, 60, 260);
    g.fillRect(20, 220, 200, 60);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  await page
    .getByTestId('file')
    .setInputFiles({ name: 'L.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') });
  await page.getByLabel('Garis tepi').fill('0');
  /** Bounds and mean of the green image and of the magenta lines, in canvas pixels. */
  const drawn = () =>
    page.locator('canvas').evaluate((c: HTMLCanvasElement) => {
      const { data, width } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      const measure = (is: (r: number, g: number, b: number) => boolean) => {
        const [xs, ys]: [number[], number[]] = [[], []];
        for (let i = 0; i < data.length; i += 4)
          if (is(data[i]!, data[i + 1]!, data[i + 2]!)) {
            xs.push((i / 4) % width);
            ys.push(Math.floor(i / 4 / width));
          }
        return [xs, ys].flatMap((all) => [
          all.reduce((a, b) => Math.min(a, b), 1e9),
          all.reduce((a, b) => Math.max(a, b), 0),
          all.reduce((a, b) => a + b, 0) / all.length,
        ]);
      };
      return {
        image: measure((r, g, b) => g > r + 60 && g > b + 60),
        lines: measure((r, g, b) => r > g + 120 && b > g + 50),
      };
    });
  const matches = async () => {
    const { image, lines } = await drawn();
    const [x0, x1, x, y0, y1, y] = image as [number, number, number, number, number, number];
    const [lx0, lx1, lx, ly0, ly1, ly] = lines as [number, number, number, number, number, number];
    const isSamePlace = [x0 - lx0, x1 - lx1, y0 - ly0, y1 - ly1].every((d) => Math.abs(d) <= 5);
    // The heavy corner of the L is on the same side.
    const isSameWay =
      Math.sign(x - (x0 + x1) / 2) === Math.sign(lx - (lx0 + lx1) / 2) &&
      Math.sign(y - (y0 + y1) / 2) === Math.sign(ly - (ly0 + ly1) / 2);
    return isSamePlace && isSameWay;
  };
  for (const isMirrored of [false, true]) {
    await tab(page, 'Bahan');
    await page.getByLabel('Cermin').setChecked(isMirrored);
    await tab(page, 'Objek');
    for (const angle of ['0°', '90°', '180°', '270°']) {
      await page.getByRole('radio', { name: angle, exact: true }).check();
      await expect.poll(matches, `${angle}, cermin ${isMirrored}`).toBe(true);
    }
  }
});

test('a traced image can be saved as an SVG of the same size and shape', async ({ page }) => {
  await page.getByTestId('file').setInputFiles(await discPng(page, null, '#08f'));
  await page.getByLabel('Isi lubang').uncheck();
  await page.getByLabel('Lebar', { exact: true }).fill('8');
  await expect.poll(async () => cuts(await plt(page))).toBe(2);
  const before = await plt(page);
  const download = page.waitForEvent('download');
  await button(page, 'Unduh sebagai SVG').click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe('logo.svg');
  await button(page, 'Baru').click();
  await page.getByTestId('file').setInputFiles({
    name: 'logo.svg',
    mimeType: 'image/svg+xml',
    buffer: readFileSync(await saved.path()),
  });
  await expect(page.getByLabel('Lebar', { exact: true })).toHaveValue('8');
  const after = await plt(page);
  expect(cuts(after)).toBe(2);
  const reach = (text: string) =>
    [1, 2].map((i) => Math.max(...[...text.matchAll(/PD(\d+),(\d+)/g)].map((m) => Number(m[i]))));
  reach(after).forEach((units, i) => {
    expect(Math.abs(units - reach(before)[i]!)).toBeLessThanOrEqual(3);
  });
});

test('corners of a large image stay sharp, and a small image gets a warning', async ({ page }) => {
  const square = (pixels: number) =>
    page.evaluate((n) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = n;
      const g = canvas.getContext('2d')!;
      g.translate(n / 2, n / 2);
      g.rotate(0.35);
      g.fillRect(-n / 4, -n / 4, n / 2, n / 2);
      return canvas.toDataURL('image/png').split(',')[1]!;
    }, pixels);
  const add = async (pixels: number) =>
    page.getByTestId('file').setInputFiles({
      name: 'kotak.png',
      mimeType: 'image/png',
      buffer: Buffer.from(await square(pixels), 'base64'),
    });
  const warning = page.getByText('terlalu kecil untuk ukuran potongnya');
  await add(2400);
  await page.getByLabel('Garis tepi').fill('0');
  // The corners of a square of 50 mm, turned: 50 x (cos + sin) = 64.11 mm from side to side.
  const download = page.waitForEvent('download');
  await expect(page.getByLabel('Lebar', { exact: true })).toHaveValue('6.41');
  await button(page, 'Unduh sebagai SVG').click();
  const svg = readFileSync(await (await download).path(), 'utf8');
  const xs = [...svg.matchAll(/[ML](\S+) /g)].map((m) => Number(m[1]));
  expect(Math.max(...xs)).toBeGreaterThan(63.95);
  await expect(warning).toBeHidden();
  await button(page, 'Baru').click();
  await add(200);
  await expect(warning).toBeVisible();
  await page.getByLabel('Lebar', { exact: true }).fill('3');
  await expect(warning).toBeHidden();
});

test('the background of an image does not cover other objects', async ({ page }) => {
  const image = await discPng(page, '#fff', '#00f');
  for (const count of [1, 2]) {
    await page.getByTestId('file').setInputFiles(image);
    await expect(page.locator('.objects li')).toHaveCount(count);
  }
  /** How much of the blue has another shade than most of it. */
  const washedOut = () =>
    page.locator('canvas').evaluate((c: HTMLCanvasElement) => {
      const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      const shades = new Map<number, number>();
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
        if (r === g && b > r + 40) shades.set(r, (shades.get(r) ?? 0) + 1);
      }
      const [most = 0, second = 0] = [...shades.values()].sort((x, y) => y - x);
      return most > 1000 ? second / most : 1;
    });
  await expect.poll(washedOut).toBeLessThan(0.05);
});

test('images that cannot be used are explained', async ({ page }) => {
  await page
    .getByTestId('file')
    .setInputFiles({ name: 'rusak.png', mimeType: 'image/png', buffer: Buffer.from('bukan gambar') });
  await expect(page.getByRole('status')).toContainText('tidak bisa dibaca');
  await page.getByTestId('file').setInputFiles(await discPng(page, '#fff', '#fff'));
  await expect(page.getByRole('status')).toContainText('Tidak ada bentuk yang terbaca');
});

test('the theme can be switched and is remembered', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await openSample(page);
  // The buttons fit on one line.
  expect((await page.locator('header').boundingBox())!.height).toBeLessThan(70);
  const material = () =>
    page.locator('canvas').evaluate((c: HTMLCanvasElement) => {
      const { data } = c.getContext('2d')!.getImageData(c.width - 60, 60 * devicePixelRatio, 1, 1);
      return data.slice(0, 3).join();
    });
  const light = await material();
  await button(page, 'Tema gelap').click();
  await expect.poll(material).not.toBe(light);
  await page.reload();
  await expect(button(page, 'Tema terang')).toBeVisible();
  await expect.poll(material).not.toBe(light);
  await button(page, 'Tema terang').click();
  await expect.poll(material).toBe(light);
});

test('objects and copies are arranged to use less material, and it can be undone', async ({ page }) => {
  await openSample(page);
  await tab(page, 'Bahan');
  await page.getByLabel('Lebar bahan').fill('12');
  await page.getByLabel('Jumlah').fill('4');
  const used = page.locator('.stats dd').first();
  // One beside the margin per row of 4.5 cm, or two turned ones per row of 9.22 cm.
  const before = Number.parseFloat((await used.innerText()).replace(',', '.'));
  expect(before).toBeGreaterThan(19);
  await button(page, 'Susun hemat').click();
  await tab(page, 'Objek');
  await expect(page.getByRole('radio', { name: '90°' })).toBeChecked();
  const after = Number.parseFloat((await used.innerText()).replace(',', '.'));
  expect(after).toBeLessThan(before);
  await button(page, 'Urungkan').click();
  await expect(page.getByRole('radio', { name: '0°', exact: true })).toBeChecked();
});

test('a sheet is filled with as many copies as fit, held by the rollers', async ({ page }) => {
  await openSample(page);
  await tab(page, 'Bahan');
  await expect(button(page, 'Penuhi lembar')).toBeDisabled();
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await page.getByLabel('Kotak weeding').check();
  await button(page, 'Penuhi lembar').click();
  await expect(page.getByLabel('Jumlah')).toHaveValue('10');
  await expect(button(page, 'Unduh .plt')).toBeEnabled();
  await expect(page.getByText('1,5 cm terakhir lembaran')).toBeHidden();
  await tab(page, 'Objek');
  await page.getByLabel('Lebar', { exact: true }).fill('30');
  await tab(page, 'Bahan');
  await button(page, 'Penuhi lembar').click();
  await expect(page.getByRole('status')).toContainText('Tidak muat');
});

test('a weeding box goes around the design and is kept in the project', async ({ page }) => {
  await openSample(page);
  const before = cuts(await plt(page));
  await tab(page, 'Bahan');
  await page.getByLabel('Kotak weeding').check();
  expect(cuts(await plt(page))).toBe(before + 1);
  const download = page.waitForEvent('download');
  await button(page, 'Simpan').click();
  const saved = readFileSync(await (await download).path());
  await page.getByLabel('Kotak weeding').uncheck();
  await page.getByTestId('project-file').setInputFiles({ name: 'a.jinka', mimeType: '', buffer: saved });
  await tab(page, 'Bahan');
  await expect(page.getByLabel('Kotak weeding')).toBeChecked();
});

test('the next job starts behind the last one', async ({ page }) => {
  await openSample(page);
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await disablePacing(page);
  await connect(page);
  const next = button(page, 'Lanjut di sisa bahan');
  await expect(next).toHaveCount(0);
  await button(page, 'Potong sekarang').click();
  await expect(page.getByRole('status')).toContainText('Semua data terkirim');
  const first = await received(page);
  const alongOf = (text: string) => [...text.matchAll(/PD(\d+),/g)].map((m) => Number(m[1]) / 40);
  const end = Math.max(...alongOf(first));
  await next.click();
  await expect(next).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('Sisa lembaran 24,68 cm');
  // Only the plan changed, the machine did not move.
  expect(await received(page)).toBe(first);
  await button(page, 'Potong sekarang').click();
  await expect(next).toBeVisible();
  const second = (await received(page)).slice(first.length);
  // The margin lies between both.
  expect(Math.min(...alongOf(second))).toBeGreaterThan(end + 4);
  expect(Math.min(...alongOf(second))).toBeLessThan(end + 6);
});

test('every kind of material has its own panel values, and polyflex asks for a mirror', async ({ page }) => {
  await openSample(page);
  const kind = page.getByLabel('Jenis bahan');
  await tab(page, 'Mesin');
  const force = page.getByLabel('Tekanan di panel');
  await expect(page.getByText('Belum ada catatan tekanan untuk vinyl')).toBeVisible();
  await force.fill('85');
  await page.getByLabel('Kecepatan di panel').fill('57');
  await tab(page, 'Bahan');
  await kind.selectOption('Polyflex');
  await tab(page, 'Mesin');
  await expect(force).toHaveValue('0');
  await expect(page.getByText('harus dicerminkan')).toBeVisible();
  await button(page, 'Cerminkan desain').click();
  await expect(page.getByText('harus dicerminkan')).toBeHidden();
  await tab(page, 'Bahan');
  await expect(page.getByLabel('Cermin seluruh desain')).toBeChecked();
  await tab(page, 'Mesin');
  await force.fill('120');
  await page.waitForTimeout(600);
  await page.reload();
  await tab(page, 'Mesin');
  await expect(force).toHaveValue('120');
  await tab(page, 'Bahan');
  await expect(kind).toHaveValue('polyflex');
  await kind.selectOption('Vinyl');
  await tab(page, 'Mesin');
  await expect(force).toHaveValue('85');
  await expect(page.getByLabel('Kecepatan di panel')).toHaveValue('57');
  await expect(page.getByText('bahannya bukan polyflex')).toBeVisible();
});

test('a measured test box corrects the size of what is cut', async ({ page }) => {
  await disablePacing(page);
  await connect(page);
  await button(page, 'Tes kotak 15 cm').click();
  await expect(page.getByRole('status')).toContainText('Semua data terkirim');
  const extent = (text: string) =>
    [1, 2].map((i) => {
      const all = [...text.matchAll(/PD(\d+),(\d+)/g)].map((m) => Number(m[i]));
      return Math.max(...all) - Math.min(...all);
    });
  const first = await received(page);
  // 150 mm of 40 units, and the blade offset on both sides.
  for (const units of extent(first)) expect(Math.abs(units - 6000)).toBeLessThanOrEqual(21);

  const apply = button(page, 'Pakai koreksi');
  await expect(apply).toBeDisabled();
  await page.getByLabel('Terukur kiri-kanan').fill('15.2');
  await page.getByLabel('Terukur searah gulungan').fill('14.9');
  await apply.click();
  // Across is Y on this machine.
  await expect(page.getByLabel('Unit per mm, sumbu Y')).toHaveValue('39.474');
  await expect(page.getByLabel('Unit per mm, sumbu X')).toHaveValue('40.268');
  // The same measurement cannot be applied twice.
  await expect(apply).toBeDisabled();
  await button(page, 'Tes kotak 15 cm').click();
  await expect.poll(async () => (await received(page)).length).toBeGreaterThan(first.length * 1.9);
  await expect(button(page, 'Tes kotak 15 cm')).toBeEnabled();
  const [along, across] = extent((await received(page)).slice(first.length)) as [number, number];
  expect(Math.abs(across - 150 * 39.474)).toBeLessThanOrEqual(21);
  expect(Math.abs(along - 150 * 40.268)).toBeLessThanOrEqual(21);
});

/** An L, so that a wrong turn or mirror shows. */
async function openPrintable(page: Page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 400;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#0c0';
    g.fillRect(40, 40, 80, 320);
    g.fillRect(40, 280, 240, 80);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  await page
    .getByTestId('file')
    .setInputFiles({ name: 'L.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') });
  await page.getByLabel('Garis tepi').fill('0');
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await page.getByLabel('Cetak dulu').check();
}

test('a sheet is printed at real size, exactly where it will be cut', async ({ page }) => {
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute('data-printed', '');
  });
  await openPrintable(page);
  await tab(page, 'Bahan');
  await expect(page.getByLabel('Jarak dari tepi bahan')).toHaveValue('1.2');
  await tab(page, 'Objek');
  await page.getByRole('radio', { name: '90°' }).check();
  await tab(page, 'Bahan');
  await page.getByLabel('Cermin seluruh desain').check();
  await tab(page, 'Objek');
  await page.getByLabel('Dari tepi kanan').fill('4');
  await page.getByLabel('Dari tepi depan').fill('7');
  await tab(page, 'Mesin');
  await page.getByLabel('Overcut').fill('0');
  await page.getByLabel('Offset pisau').fill('0');
  // The L is one closed line. Its center of gravity tells place, turn and mirror at once.
  const outline = [...(await plt(page)).matchAll(/P[UD](\d+),(\d+)/g)]
    .slice(1, -1)
    .map((m) => [210 - Number(m[2]) / 40, 297 - Number(m[1]) / 40] as const);
  let [area, cx, cy] = [0, 0, 0];
  outline.forEach(([x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length]!;
    const cross = x * ny - nx * y;
    area += cross;
    cx += (x + nx) * cross;
    cy += (y + ny) * cross;
  });

  await tab(page, 'Bahan');
  await button(page, 'Cetak lembar').click();
  await expect(page.locator('body[data-printed]')).toBeAttached();
  await expect(page.locator('.print-sheet .mark')).toHaveCount(3);
  await page.emulateMedia({ media: 'print' });
  // Only 100 x 100 mm around the L, enlarged: at real size a pixel of the screen is 0.26 mm.
  const sheet = page.locator('.print-sheet svg');
  const real = await sheet.evaluate((svg) => {
    const before = ['width', 'height', 'viewBox'].map((name) => [name, svg.getAttribute(name)!] as const);
    for (const [name, value] of [
      ['width', '800'],
      ['height', '800'],
      ['viewBox', '80 137 100 100'],
    ] as const)
      svg.setAttribute(name, value);
    return before;
  });
  await page.setViewportSize({ width: 800, height: 800 });
  const shot = (await page.screenshot()).toString('base64');
  const [x, y] = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [image.width, image.height];
    const g = canvas.getContext('2d')!;
    g.drawImage(image, 0, 0);
    const { data } = g.getImageData(0, 0, canvas.width, canvas.height);
    let [n, sx, sy] = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4)
      if (data[i + 1]! > data[i]! + 100) {
        n++;
        sx += ((i / 4) % canvas.width) + 0.5;
        sy += Math.floor(i / 4 / canvas.width) + 0.5;
      }
    return [sx / n, sy / n];
  }, shot);
  expect(Math.abs(80 + x! / 8 - cx / (3 * area))).toBeLessThan(0.05);
  expect(Math.abs(137 + y! / 8 - cy / (3 * area))).toBeLessThan(0.05);

  await sheet.evaluate((svg, all) => {
    for (const [name, value] of all) svg.setAttribute(name, value);
  }, real);
  const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  const box = /MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/.exec(pdf)!;
  expect(Math.abs(Number(box[1]) - (210 / 25.4) * 72)).toBeLessThan(1);
  expect(Math.abs(Number(box[2]) - (297 / 25.4) * 72)).toBeLessThan(1);
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);

  await page.emulateMedia({ media: 'screen' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('.print-sheet')).toHaveCount(0);
  await expect(page.getByText('berubah sejak terakhir dicetak')).toBeHidden();
  await tab(page, 'Objek');
  await page.getByLabel('Dari tepi depan').fill('8');
  await expect(page.getByText('berubah sejak terakhir dicetak')).toBeVisible();
});

test('a printed sheet is cut after its three marks are recorded', async ({ page }) => {
  await openPrintable(page);
  const straight = await plt(page);
  await disablePacing(page);
  await connect(page);
  const cut = button(page, 'Potong sekarang');
  await expect(cut).toBeDisabled();
  await page.getByLabel('Langkah geser').selectOption('1 cm');
  await button(page, 'Geser ke kiri').click();
  await button(page, 'Geser ke kiri').click();
  await button(page, 'Geser ke atas').click();
  await button(page, 'Catat tanda 1').click();
  await expect(cut).toBeDisabled();
  await button(page, 'Geser ke tanda 2').click();
  await expect(page.getByText('21,4 × 1 cm')).toBeVisible();
  await button(page, 'Catat tanda 2').click();
  await button(page, 'Geser ke tanda 3').click();
  await expect(page.getByText('2 × 27,1 cm')).toBeVisible();
  await button(page, 'Catat tanda 3').click();
  await expect(page.getByRole('status')).toContainText('ukuran 100%, miring 0°');
  const before = (await received(page)).length;
  await cut.click();
  await expect(page.getByRole('status')).toContainText('Semua data terkirim');
  // The mark is 8 mm from the corner, so the sheet starts 12 mm to the left and 2 mm further.
  const moved = straight.replace('IN;', '').replace(/(P[UD])(\d+),(\d+);/g, (_, pen, along, across) => {
    return `${pen}${Number(along) + 80},${Number(across) + 480};`;
  });
  expect((await received(page)).slice(before)).toBe(moved);
  await expect(button(page, 'Lanjut di sisa bahan')).toHaveCount(0);
  await button(page, 'Lembar baru').click();
  await expect(cut).toBeDisabled();
});

test('a pen draws the sheet in place of a printer, with dashes where it will be cut', async ({ page }) => {
  await openPrintable(page);
  await tab(page, 'Objek');
  await page.getByLabel('Garis tepi').fill('0.2');
  await tab(page, 'Mesin');
  await page.getByLabel('Overcut').fill('0');
  await page.getByLabel('Offset pisau').fill('0');
  type Line = [number, number][];
  // From where the pen goes down.
  const linesIn = (plt: string): Line[] =>
    [...plt.matchAll(/PU\d+,\d+;(?:PD\d+,\d+;)+/g)].map(([line]) =>
      [...line.matchAll(/(\d+),(\d+)/g)].map((m): [number, number] => [+m[2]! / 40, +m[1]! / 40]),
    );
  const lengthOf = (line: Line) =>
    line.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - line[i]![0], y - line[i]![1]), 0);
  const [outline] = linesIn(await plt(page)) as [Line];
  // Whatever pen it is, it has no blade that trails behind.
  await page.getByLabel('Overcut').fill('1');
  await page.getByLabel('Offset pisau').fill('0.25');

  await tab(page, 'Bahan');
  const draw = button(page, 'Gambar dengan pulpen');
  await expect(draw).toBeDisabled();
  await disablePacing(page);
  await connect(page);
  await tab(page, 'Bahan');
  await draw.click();
  await expect(page.getByRole('status')).toContainText('Tunggu pulpen selesai');
  const lines = linesIn(await received(page));
  expect(lines.slice(0, 6)).toEqual([
    [
      [5, 8],
      [11, 8],
    ],
    [
      [8, 5],
      [8, 11],
    ],
    [
      [199, 8],
      [205, 8],
    ],
    [
      [202, 5],
      [202, 11],
    ],
    [
      [5, 269],
      [11, 269],
    ],
    [
      [8, 266],
      [8, 272],
    ],
  ]);
  // The picture itself, 2 mm inside the cut line.
  const art = lines[6]!;
  expect(art[0]).toEqual(art.at(-1));
  const across = (line: Line) => Math.max(...line.map(([x]) => x)) - Math.min(...line.map(([x]) => x));
  expect(across(outline) - across(art)).toBeCloseTo(4, 0);
  const dashes = lines.slice(7);
  expect(dashes.length).toBeGreaterThan(20);
  expect(dashes.reduce((sum, line) => sum + lengthOf(line), 0) / lengthOf(outline)).toBeCloseTo(0.6, 1);
  const toOutline = ([x, y]: [number, number]) =>
    Math.min(
      ...outline.slice(1).map(([bx, by], i) => {
        const [ax, ay] = outline[i]!;
        const [dx, dy] = [bx - ax, by - ay];
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(x - ax - t * dx, y - ay - t * dy);
      }),
    );
  expect(Math.max(...dashes.flat().map(toOutline))).toBeLessThan(0.06);

  // Nothing is cut before the marks are found, and a change to the design is noticed.
  await expect(button(page, 'Potong sekarang')).toBeDisabled();
  await expect(button(page, 'Catat tanda 1')).toBeVisible();
  await tab(page, 'Objek');
  await page.getByLabel('Dari tepi depan').fill('8');
  await expect(page.getByText('berubah sejak terakhir dicetak')).toBeVisible();
});

test('a pen never draws beside the sheet', async ({ page }) => {
  await openPrintable(page);
  await connect(page);
  await tab(page, 'Objek');
  await page.getByLabel('Dari tepi kanan').fill('16');
  await tab(page, 'Bahan');
  await expect(button(page, 'Gambar dengan pulpen')).toBeDisabled();
  await expect(page.getByText('Desain belum muat di lembar ini').first()).toBeVisible();
});

/** The sheet lies 12 mm to the left and 2 mm further than the machine origin. */
async function recordMarks(page: Page) {
  await button(page, 'Ke nol').click();
  await page.getByLabel('Langkah geser').selectOption('1 cm');
  await button(page, 'Geser ke kiri').click();
  await button(page, 'Geser ke kiri').click();
  await button(page, 'Geser ke atas').click();
  await button(page, 'Catat tanda 1').click();
  for (const n of [2, 3]) {
    await button(page, `Geser ke tanda ${n}`).click();
    await button(page, `Catat tanda ${n}`).click();
  }
  await expect(page.getByRole('status')).toContainText('ukuran 100%, miring 0°');
}

test('a sheet that stayed in the machine needs only one mark', async ({ page }) => {
  await openPrintable(page);
  await tab(page, 'Objek');
  await page.getByLabel('Dari tepi kanan').fill('5');
  await page.getByLabel('Dari tepi depan').fill('10');
  await tab(page, 'Mesin');
  await page.getByLabel('Overcut').fill('0');
  await page.getByLabel('Offset pisau').fill('0');
  await disablePacing(page);
  await connect(page);
  /** The corner of the L nearest to the machine origin. */
  const corner = (plt: string) => {
    const all = [...plt.matchAll(/PD(\d+),(\d+)/g)].map((m) => [+m[2]! / 40, +m[1]! / 40] as const);
    const inside = all.filter(([, y]) => y > 80 && y < 200);
    return [Math.min(...inside.map(([x]) => x)), Math.min(...inside.map(([, y]) => y))] as const;
  };
  await tab(page, 'Bahan');
  await button(page, 'Gambar dengan pulpen').click();
  await expect(page.getByRole('status')).toContainText('Tunggu pulpen selesai');
  const drawn = corner(await received(page));
  const cut = button(page, 'Potong sekarang');
  const same = button(page, 'Lembar tidak dipindah');
  const status = page.getByRole('status');

  // The blade still waits at the corner of the sheet, not above the mark.
  await expect(same).toHaveCount(0);
  await button(page, 'Catat tanda 1').click();
  await same.click();
  await expect(status).toContainText('1,13 cm dari tempatnya');
  await expect(cut).toBeDisabled();

  // All three marks shifted alike look perfect, so that is said too.
  await button(page, 'Catat tanda 1').click();
  for (const n of [2, 3]) {
    await button(page, `Geser ke tanda ${n}`).click();
    await button(page, `Catat tanda ${n}`).click();
  }
  await expect(status).toContainText('bergeser 1,13 cm');
  await button(page, 'Catat ulang').click();

  await button(page, 'Geser ke tanda 1').click();
  await expect(page.getByText('0,8 × 0,8 cm')).toBeVisible();
  // The blade is 1 mm off from where the pen was.
  await page.getByLabel('Langkah geser').selectOption('0,1 cm');
  await button(page, 'Geser ke kiri').click();
  await button(page, 'Catat tanda 1').click();
  await same.click();
  await expect(status).toContainText('Letak lembar diketahui');
  const before = (await received(page)).length;
  await cut.click();
  await expect(status).toContainText('Semua data terkirim');
  const [x, y] = corner((await received(page)).slice(before));
  expect(x - drawn[0]).toBeCloseTo(1, 1);
  expect(y - drawn[1]).toBeCloseTo(0, 1);

  // Still there for the next object, but not once the sheet is taken out.
  await button(page, 'Pakai sisa lembar ini').click();
  await expect(button(page, 'Geser ke tanda 1')).toBeVisible();
  await button(page, 'Lembar dilepas').click();
  await expect(button(page, 'Geser ke tanda 1')).toHaveCount(0);
});

test('the rest of a sheet is used again: only what is new is drawn and cut', async ({ page }) => {
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute('data-printed', '');
  });
  await openPrintable(page);
  await disablePacing(page);
  await connect(page);
  await tab(page, 'Bahan');
  await button(page, 'Gambar dengan pulpen').click();
  await expect(page.getByRole('status')).toContainText('Tunggu pulpen selesai');
  await recordMarks(page);
  await button(page, 'Potong sekarang').click();
  await expect(page.getByRole('status')).toContainText('Semua data terkirim');

  // Something new on the sheet, before saying what happened to the old.
  await addShape(page, 'Kotak');
  await page.getByLabel('Dari tepi kanan').fill('5');
  await page.getByLabel('Dari tepi depan').fill('15');
  const outdated = page.getByText('berubah sejak terakhir dicetak');
  const missing = page.getByText('Kotak belum ada di lembar ini');
  await expect(missing).toContainText('ikon mata');
  await expect(outdated).toBeHidden();
  await button(page, 'Pakai sisa lembar ini').click();
  // Says what to do next, and no longer what was done already.
  await expect(missing).toContainText('Catat tanda 1 dengan pulpen dulu');
  await expect(missing).not.toContainText('ikon mata');
  await expect(button(page, 'Tampilkan L.png')).toBeVisible();
  await expect(button(page, 'Sembunyikan Kotak')).toBeVisible();
  await expect(outdated).toBeHidden();
  await expect(button(page, 'Potong sekarang')).toBeDisabled();

  await tab(page, 'Bahan');
  await expect(page.getByLabel('Lembar ini sudah punya tanda')).toBeChecked();
  const draw = button(page, 'Gambar dengan pulpen');
  await expect(draw).toBeDisabled();
  await expect(page.getByText('Catat tanda 1 dengan pulpen dulu').first()).toBeVisible();
  await recordMarks(page);
  /** The place of the box that is new, 80 x 50 mm, on a sheet that lies at 12 and 2 mm. */
  const isOnlyNew = (plt: string) => {
    const down = [...plt.matchAll(/PD(\d+),(\d+)/g)].map((m) => [+m[2]! / 40, +m[1]! / 40] as const);
    const [across, along] = [down.map(([x]) => x), down.map(([, y]) => y)];
    expect(Math.min(...across)).toBeCloseTo(62, 0);
    expect(Math.max(...across)).toBeCloseTo(142, 0);
    expect(Math.min(...along)).toBeCloseTo(152, 0);
    expect(Math.max(...along)).toBeCloseTo(202, 0);
  };
  let before = (await received(page)).length;
  await draw.click();
  await expect(page.getByRole('status')).toContainText('ganti pulpen dengan pisau');
  isOnlyNew((await received(page)).slice(before));

  await expect(outdated).toBeHidden();
  await expect(missing).toBeHidden();
  await expect(button(page, 'Potong sekarang')).toBeDisabled();
  await recordMarks(page);
  before = (await received(page)).length;
  await button(page, 'Potong sekarang').click();
  await expect(page.getByRole('status')).toContainText('Semua data terkirim');
  isOnlyNew((await received(page)).slice(before));

  // A printer leaves out the marks and the old picture too.
  await button(page, 'Kotak').click();
  await page.getByLabel('Warna', { exact: true }).fill('#ff0000');
  await tab(page, 'Bahan');
  await button(page, 'Cetak lembar').click();
  await expect(page.locator('body[data-printed]')).toBeAttached();
  await expect(page.locator('.print-sheet .mark')).toHaveCount(0);
  await expect(page.locator('.print-sheet image')).toHaveCount(0);
  await expect(page.locator('.print-sheet path[fill="#ff0000"]')).not.toHaveCount(0);
});

test('hiding what was drawn before also remembers that its sheet has marks', async ({ page }) => {
  await openPrintable(page);
  await disablePacing(page);
  await connect(page);
  await tab(page, 'Bahan');
  await button(page, 'Gambar dengan pulpen').click();
  await expect(page.getByRole('status')).toContainText('Tunggu pulpen selesai');
  await expect(page.getByLabel('Lembar ini sudah punya tanda')).not.toBeChecked();
  await button(page, 'Sembunyikan L.png').click();
  await tab(page, 'Bahan');
  await expect(page.getByLabel('Lembar ini sudah punya tanda')).toBeChecked();
});

test('a hidden object stays in sight, but cannot be moved, cut or arranged', async ({ page }) => {
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await addShape(page, 'Kotak');
  const [x, y] = (await sheetPoint(page))(45, 30);
  const cursor = async () => {
    await page.mouse.move(x + 3, y);
    await page.mouse.move(x, y);
    return page.locator('canvas').evaluate((c) => c.style.cursor);
  };
  expect(await cursor()).toBe('grab');
  const one = await cutLengthOf(page);
  await button(page, 'Sembunyikan Kotak').click();
  expect(await cursor()).toBe('');
  await expect(button(page, 'Unduh .plt')).toBeDisabled();
  await expect(page.getByText('Objek ini disembunyikan')).toBeVisible();

  // A new one lies beside it, and gets a note when it is moved over it.
  await addShape(page, 'Lingkaran');
  await expect(page.getByLabel('Dari tepi kanan')).not.toHaveValue('0.5');
  const note = page.getByText('menimpa objek yang disembunyikan');
  await expect(note).toBeHidden();
  await page.getByLabel('Dari tepi kanan').fill('0.5');
  await page.getByLabel('Dari tepi depan').fill('0.5');
  await expect(note).toBeVisible();
  await tab(page, 'Bahan');
  await button(page, 'Susun hemat').click();
  await expect(note).toBeHidden();
  await expect(page.getByText('Desain melewati')).toBeHidden();

  await button(page, 'Hapus Lingkaran').click();
  await button(page, 'Tampilkan Kotak').click();
  expect(await cutLengthOf(page)).toBe(one);
});

test('what is new is arranged around what was cut, and fills the rest of the sheet', async ({ page }) => {
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await addShape(page, 'Kotak');
  await button(page, 'Sembunyikan Kotak').click();
  await addShape(page, 'Lingkaran');
  await page.getByLabel('Dari tepi kanan').fill('0.5');
  const one = await cutLengthOf(page);
  await tab(page, 'Bahan');
  await page.getByLabel('Jumlah').fill('3');
  await button(page, 'Susun hemat').click();
  // The hidden box and three circles, that each have their own place.
  await expect(objects(page)).toHaveCount(4);
  await expect(page.getByLabel('Jumlah')).toHaveValue('1');
  await expect(page.getByText('menimpa objek yang disembunyikan')).toBeHidden();
  expect(await cutLengthOf(page)).toBeCloseTo(3 * one, 1);
  await expect(button(page, 'Unduh .plt')).toBeEnabled();

  await button(page, 'Penuhi lembar').click();
  await expect.poll(() => objects(page).count()).toBeGreaterThan(10);
  await expect(page.getByText('menimpa objek yang disembunyikan')).toBeHidden();
  await expect(button(page, 'Unduh .plt')).toBeEnabled();

  await button(page, 'Urungkan').click();
  await expect(objects(page)).toHaveCount(4);
  await button(page, 'Urungkan').click();
  await expect(objects(page)).toHaveCount(2);
  await expect(page.getByLabel('Jumlah')).toHaveValue('3');
});

test('a weeding box that runs over what was cut before gets a note', async ({ page }) => {
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await addShape(page, 'Kotak');
  await button(page, 'Sembunyikan Kotak').click();
  await addShape(page, 'Lingkaran');
  await page.getByLabel('Dari tepi kanan').fill('0.5');
  await page.getByLabel('Dari tepi depan').fill('5.7');
  // The hidden box ends at 5.5 cm. The circle keeps clear of it, the line 3 mm around the circle does not.
  const note = page.getByText('Kotak weeding melewati');
  await expect(note).toBeHidden();
  await tab(page, 'Bahan');
  await page.getByLabel('Kotak weeding').check();
  await expect(note).toBeVisible();
  await expect(page.getByText('menimpa objek yang disembunyikan')).toBeHidden();
  await expect(button(page, 'Unduh .plt')).toBeEnabled();
  await tab(page, 'Objek');
  await page.getByLabel('Dari tepi depan').fill('10');
  await expect(note).toBeHidden();
});

test('copies that were cut each keep their place when the design changes', async ({ page }) => {
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await addShape(page, 'Lingkaran');
  await tab(page, 'Bahan');
  await page.getByLabel('Jumlah').fill('3');
  await button(page, 'Sembunyikan Lingkaran').click();
  await expect(objects(page)).toHaveCount(3);
  await expect(button(page, 'Tampilkan Lingkaran')).toHaveCount(3);
  await tab(page, 'Bahan');
  await expect(page.getByLabel('Jumlah')).toHaveValue('1');
});

test('marks that cannot be right are refused', async ({ page }) => {
  await openPrintable(page);
  await connect(page);
  for (const n of [1, 2, 3]) await button(page, `Catat tanda ${n}`).click();
  await expect(page.getByRole('status')).toContainText('berbeda lebih dari 10%');
  await expect(button(page, 'Catat tanda 1')).toBeVisible();
  await expect(button(page, 'Potong sekarang')).toBeDisabled();
});

/** Colors on the sheet that is being printed, at places in mm from its front right corner. */
async function printedColors(page: Page, places: (readonly [number, number])[]) {
  await expect(page.locator('body[data-printed]')).toBeAttached();
  await page.emulateMedia({ media: 'print' });
  const sheet = page.locator('.print-sheet svg');
  await sheet.evaluate((svg) => {
    svg.setAttribute('width', '840');
    svg.setAttribute('height', '1188');
  });
  await page.setViewportSize({ width: 840, height: 1188 });
  const shot = (await page.screenshot()).toString('base64');
  const colors = await page.evaluate(
    async ([base64, points]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.width, image.height];
      const g = canvas.getContext('2d')!;
      g.drawImage(image, 0, 0);
      return points.map(([across, along]) => {
        const at = [Math.round((210 - across) * 4), Math.round((297 - along) * 4)] as const;
        const [r, green, b] = g.getImageData(...at, 1, 1).data;
        return `${r},${green},${b}`;
      });
    },
    [shot, places] as const,
  );
  await page.emulateMedia({ media: 'screen' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => {
    document.body.removeAttribute('data-printed');
    window.dispatchEvent(new Event('afterprint'));
  });
  await expect(sheet).toHaveCount(0);
  return colors;
}
const [YELLOW, RED, WHITE] = ['255,221,0', '255,0,0', '255,255,255'];

test('a colored label is printed, and only its edge is cut', async ({ page }) => {
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute('data-printed', '');
  });
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await expect(button(page, 'Cetak saja')).toBeDisabled();
  // The small one first, so it starts behind the label.
  await addShape(page, 'Lingkaran');
  await page.getByLabel('Lebar', { exact: true }).fill('2');
  await page.getByLabel('Dari tepi kanan').fill('6');
  await page.getByLabel('Dari tepi depan').fill('5');
  await page.getByLabel('Warna', { exact: true }).fill('#ff0000');
  await addShape(page, 'Kotak');
  await page.getByLabel('Dari tepi kanan').fill('3');
  await page.getByLabel('Dari tepi depan').fill('3');
  await page.getByLabel('Warna', { exact: true }).fill('#ffdd00');
  const both = await cutLengthOf(page);
  await button(page, 'Lingkaran').click();
  await page.getByLabel('Hanya dicetak').check();
  // 2 cm across: 63 mm less to cut, and the overcut.
  await expect.poll(async () => both - (await cutLengthOf(page))).toBeGreaterThan(60);
  await expect(page.getByText('Lingkaran hanya dicetak')).toBeVisible();

  await tab(page, 'Bahan');
  await page.getByLabel('Lebihan warna').fill('0.1');
  // The label from 30 to 110 across and 30 to 80 along. The color goes on for 1 mm.
  const places = [
    [70, 60],
    [40, 40],
    [29.5, 50],
    [28.5, 50],
    [110.5, 50],
  ] as const;
  await button(page, 'Cetak saja').click();
  await expect(page.locator('.print-sheet .mark')).toHaveCount(0);
  expect(await printedColors(page, [...places])).toEqual([YELLOW, YELLOW, YELLOW, WHITE, YELLOW]);
  await tab(page, 'Objek');
  await button(page, 'Ke depan').click();
  await tab(page, 'Bahan');
  await page.getByLabel('Cetak dulu').check();
  await button(page, 'Cetak lembar').click();
  await expect(page.locator('.print-sheet .mark')).toHaveCount(3);
  // The marks need a margin of 12 instead of 5 mm, and the design moves along.
  const moved = places.map(([across, along]) => [across + 7, along + 7] as const);
  expect(await printedColors(page, moved)).toEqual([RED, YELLOW, YELLOW, WHITE, YELLOW]);

  // Colors and what is only printed are part of the design.
  await page.waitForTimeout(600);
  await page.reload();
  await button(page, 'Lingkaran').click();
  await expect(page.getByLabel('Warna', { exact: true })).toHaveValue('#ff0000');
  await expect(page.getByLabel('Hanya dicetak')).toBeChecked();
  await button(page, 'Hapus warna').click();
  await expect(button(page, 'Hapus warna')).toHaveCount(0);
});

test('a sheet that is only printed can have the marks at its edges too', async ({ page }) => {
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute('data-printed', '');
  });
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await addShape(page, 'Kotak');
  await page.getByLabel('Warna', { exact: true }).fill('#ffdd00');
  await tab(page, 'Bahan');
  const marks = page.locator('.print-sheet .mark');
  const print = async (name: string) => {
    await button(page, name).click();
    await expect(page.locator('body[data-printed]')).toBeAttached();
    const lines = await marks.evaluateAll((all) => all.map((e) => e.getAttribute('d')));
    await page.evaluate(() => {
      document.body.removeAttribute('data-printed');
      window.dispatchEvent(new Event('afterprint'));
    });
    await expect(page.locator('.print-sheet')).toHaveCount(0);
    return lines;
  };
  expect(await print('Cetak saja')).toEqual([]);

  await page.getByLabel('Cetak tanda +').check();
  // Room for the marks, like when the sheet is going to be cut.
  await expect(page.getByLabel('Jarak dari tepi bahan')).toHaveValue('1.2');
  const lines = await print('Cetak saja');
  // 8 mm from the edges: front right, front left and back right, as seen from the front.
  expect(lines).toEqual(['M199 289h6M202 286v6', 'M5 289h6M8 286v6', 'M199 28h6M202 25v6']);

  // The same marks, so this sheet can still be cut around its print later.
  await page.getByLabel('Cetak dulu').check();
  await expect(page.getByLabel('Cetak tanda +')).toHaveCount(0);
  await expect(page.getByText('berubah sejak terakhir dicetak')).toBeHidden();
  await expect(page.getByText('belum ada di lembar ini')).toBeHidden();
  expect(await print('Cetak lembar')).toEqual(lines);

  // Never printed over an object.
  await page.getByLabel('Cetak dulu').uncheck();
  await page.getByLabel('Jarak dari tepi bahan').fill('0.5');
  await expect(button(page, 'Cetak saja')).toBeDisabled();
  await expect(page.getByText('menutupi tanda cetak')).toBeVisible();
  await page.getByLabel('Cetak tanda +').uncheck();
  await expect(button(page, 'Cetak saja')).toBeEnabled();
});

test('what is only printed stays in view, and is asked for a color', async ({ page }) => {
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await addShape(page, 'Kotak');
  // The far corner of 80 x 50 mm, 5 mm from the edges of the sheet. Its handle is 5 pixels further.
  const [x, y] = (await sheetPoint(page))(85, 55);
  const cursor = async () => {
    await page.mouse.move(x - 40, y + 40);
    await page.mouse.move(x - 5, y - 5);
    return page.locator('canvas').evaluate((c) => c.style.cursor);
  };
  expect(await cursor()).toBe('nwse-resize');
  await page.getByLabel('Hanya dicetak').check();
  await expect(
    page.getByText('Kotak belum diberi warna, jadi tidak dicetak dan tidak dipotong'),
  ).toBeVisible();
  expect(await cursor()).toBe('nwse-resize');
  await page.getByLabel('Warna', { exact: true }).fill('#ffdd00');
  await expect(page.getByText('Kotak hanya dicetak, jadi tidak ikut dipotong')).toBeVisible();
});

test('a name sticker has colored letters on a backing of another color', async ({ page }) => {
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute('data-printed', '');
  });
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await button(page, 'Tambah teks').click();
  await page.getByLabel('Teks', { exact: true }).fill('I');
  await page.getByLabel('Font', { exact: true }).selectOption('Poppins Bold');
  await page.getByLabel('Garis yang dipotong').selectOption('Garis tepi saja');
  await page.getByLabel('Jarak garis tepi').fill('0.5');
  await page.getByLabel('Warna huruf').fill('#ff0000');
  await page.getByLabel('Warna alas').fill('#ffdd00');
  await page.getByLabel('Dari tepi kanan').fill('5');
  await page.getByLabel('Dari tepi depan').fill('5');
  const [w, h] = [
    10 * Number(await page.getByLabel('Lebar', { exact: true }).inputValue()),
    10 * Number(await page.getByLabel('Tinggi', { exact: true }).inputValue()),
  ];
  await tab(page, 'Bahan');
  await button(page, 'Cetak saja').click();
  const middle = 50 + h / 2;
  expect(
    await printedColors(page, [
      [50 + w / 2, middle],
      [50 + 2.5, middle],
      [50 + 4, middle],
      [50 - 3, middle],
    ]),
  ).toEqual([RED, YELLOW, YELLOW, WHITE]);
});

/** A blue square of 40 mm with a clipped gradient on it, and a hole through which the paper shows. */
const COLORED_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="60mm" viewBox="0 0 60 60">
  <defs>
    <linearGradient id="g"><stop offset="0.5" stop-color="#ff0000"/><stop offset="0.5" stop-color="#00ff00"/></linearGradient>
    <clipPath id="c"><rect x="10" y="10" width="40" height="15"/></clipPath>
  </defs>
  <path fill="#0000ff" d="M10 10H50V50H10ZM20 35V45H40V35Z"/>
  <rect x="20" y="15" width="20" height="15" fill="url(#g)" clip-path="url(#c)"/>
</svg>`;

test('an SVG is printed in its own colors, and cut only around the outside', async ({ page }) => {
  // Also after the page is loaded again.
  await page.addInitScript(() => {
    window.print = () => document.body.setAttribute('data-printed', '');
  });
  await page.reload();
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await page
    .getByTestId('file')
    .setInputFiles({ name: 'warna.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(COLORED_SVG) });
  const width = page.getByLabel('Lebar', { exact: true });
  await expect(width).toHaveValue('4');
  await expect(page.getByLabel('Warna asli SVG')).toBeChecked();
  await page.getByLabel('Dari tepi kanan').fill('5');
  await page.getByLabel('Dari tepi depan').fill('5');
  const all = await cutLengthOf(page);
  await page.getByLabel('Garis yang dipotong').selectOption('Tepi luar saja');
  await expect(page.getByLabel('Jarak garis tepi')).toHaveValue('0.2');
  await expect(width).toHaveValue('4.4');
  await page.getByLabel('Jarak garis tepi').fill('0');
  await expect(width).toHaveValue('4');
  // Without the hole (60 mm around) and the rectangle (70 mm).
  await expect.poll(async () => all - (await cutLengthOf(page))).toBeGreaterThan(125);

  // The drawing runs from 90 down to 50 across, because left on paper is far from the start.
  const print = async (points: [number, number][]) => {
    await tab(page, 'Bahan');
    await button(page, 'Cetak saja').click();
    const colors = await printedColors(page, points);
    await tab(page, 'Objek');
    return colors;
  };
  const [BLUE, GREEN] = ['0,0,255', '0,255,0'];
  const at = (x: number, y: number): [number, number] => [100 - x, 100 - y];
  expect(
    await print([at(12, 12), at(25, 20), at(35, 20), at(30, 40), at(9.5, 30), at(8.5, 30), at(20.5, 40)]),
  ).toEqual(
    // The color goes on past the cut line, but not into the hole that is not cut.
    [BLUE, RED, GREEN, WHITE, BLUE, WHITE, WHITE],
  );

  // A sticker with an edge of its own color. The art stays 5 mm from the edges plus that border.
  await page.getByLabel('Jarak garis tepi').fill('0.3');
  await page.getByLabel('Warna alas').fill('#ffdd00');
  await page.getByLabel('Dari tepi kanan').fill('5');
  await page.getByLabel('Dari tepi depan').fill('5');
  const inner = (x: number, y: number): [number, number] => [103 - x, 103 - y];
  expect(await print([inner(12, 12), inner(30, 40), inner(8.5, 30), inner(6.5, 30), inner(5.5, 30)])).toEqual(
    [BLUE, YELLOW, YELLOW, YELLOW, WHITE],
  );

  // Turned, mirrored and enlarged it still covers its cut line.
  await button(page, 'Hapus warna alas').click();
  await page.getByLabel('Jarak garis tepi').fill('0');
  await page.getByRole('radio', { name: '90°' }).check();
  await width.fill('8');
  await page.getByLabel('Dari tepi kanan').fill('5');
  await page.getByLabel('Dari tepi depan').fill('5');
  // Clockwise: what was on top is now at the right, which is near the start.
  expect(
    await print([
      [60 + 10, 50 + 30],
      [60 + 10, 50 + 50],
      [50 + 60, 50 + 40],
      [50 + 78, 50 + 40],
    ]),
  ).toEqual([GREEN, RED, WHITE, BLUE]);

  await page.waitForTimeout(600);
  await page.reload();
  await button(page, 'warna.svg').click();
  await expect(page.getByLabel('Garis yang dipotong')).toHaveValue('outline');
  expect(await print([[60 + 10, 50 + 30]])).toEqual([GREEN]);
  await page.getByLabel('Warna asli SVG').uncheck();
  await page.getByLabel('Warna', { exact: true }).fill('#ff0000');
  expect(await print([[60 + 10, 50 + 30]])).toEqual([RED]);
});

test('an image inside an SVG is printed, but only when it is part of the file', async ({ page }) => {
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute('data-printed', '');
  });
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  const green = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 8;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#00ff00';
    g.fillRect(0, 0, 8, 8);
    return canvas.toDataURL();
  });
  const nested = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#ff0000"/></svg>').toString('base64')}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40mm" height="40mm" viewBox="0 0 40 40">
    <path fill="#0000ff" d="M0 0H40V40H0Z"/>
    <image href="${green}" x="5" y="5" width="10" height="10"/><image href="${nested}" x="25" y="5" width="10" height="10"/>
  </svg>`;
  await page
    .getByTestId('file')
    .setInputFiles({ name: 'foto.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  await expect(page.getByLabel('Warna asli SVG')).toBeChecked();
  await tab(page, 'Bahan');
  await button(page, 'Cetak saja').click();
  // 5 mm from the edges of the sheet.
  expect(
    await printedColors(page, [
      [45 - 10, 45 - 10],
      [45 - 30, 45 - 10],
    ]),
  ).toEqual(['0,255,0', '0,0,255']);
});

test('nothing is printed over the marks, and rolls cannot be printed', async ({ page }) => {
  await openPrintable(page);
  await tab(page, 'Bahan');
  await expect(button(page, 'Cetak lembar')).toBeEnabled();
  await page.getByLabel('Jarak dari tepi bahan').fill('0.5');
  await expect(page.getByText('menutupi tanda cetak')).toBeVisible();
  await expect(button(page, 'Cetak lembar')).toBeDisabled();
  await page.getByLabel('Ukuran bahan').selectOption('Gulungan selebar mesin');
  await expect(page.getByLabel('Cetak dulu')).toBeDisabled();
  await expect(button(page, 'Cetak lembar')).toHaveCount(0);
});

/** As it is for a real machine: data goes out as fast as the blade is thought to move. */
async function openPaced(page: Page, panelSpeed: number) {
  await page.evaluate((speed) => {
    localStorage['jinka-studio'] = JSON.stringify({ unitX: 40, unitY: 40, panelSpeed: speed });
  }, panelSpeed);
  await page.reload();
  await openSample(page);
  await connect(page);
}

test('a cut shows how far it is, and nothing can be changed meanwhile', async ({ page }) => {
  await openPaced(page, 200);
  await button(page, 'Potong sekarang').click();
  const process = page.getByRole('region', { name: 'Proses mesin' });
  await expect(process).toContainText('Sedang memotong');
  await expect(process).toContainText('Sisa sekitar');
  const share = () => process.getByRole('progressbar').evaluate((e: HTMLProgressElement) => e.value);
  await expect.poll(share).toBeGreaterThan(0.1);
  expect(await share()).toBeLessThan(1);
  // The arrows for the blade would do nothing now.
  await expect(button(page, 'Geser ke kiri')).toHaveCount(0);
  await expect(button(page, 'Potong sekarang')).toBeDisabled();
  await expect(button(page, 'Tambah teks')).toBeDisabled();
  // Keeps the data coming while the page is hidden.
  expect(page.workers()).toHaveLength(1);
  await page.keyboard.press('Delete');
  await expect(process).toContainText('Selesai dalam', { timeout: 15_000 });
  await expect(page.getByLabel('Lebar', { exact: true })).toHaveValue('9.22');
  await expect(button(page, 'Geser ke kiri')).toBeVisible();
  await process.getByRole('button', { name: 'Tutup' }).click();
  await expect(process).toHaveCount(0);
});

test('a cut can be cancelled: the blade goes up and the next steps are shown', async ({ page }) => {
  await openPaced(page, 20);
  await button(page, 'Potong sekarang').click();
  await expect.poll(async () => (await received(page)).length).toBeGreaterThan(50);
  await button(page, 'Batalkan').click();
  const process = page.getByRole('region', { name: 'Proses mesin' });
  await expect(process).toContainText('Dibatalkan');
  await expect(process).toContainText('Reset');
  const sent = await received(page);
  // Not lifted by the design itself: the way back to the start is missing.
  expect(sent.endsWith('PU;')).toBe(true);
  expect(sent.endsWith('PU;PU0,0;')).toBe(false);
  await page.waitForTimeout(300);
  expect(await received(page)).toBe(sent);
  await process.getByRole('button', { name: 'Hubungkan lagi' }).click();
  await expect(process).toHaveCount(0);
  await expect(button(page, 'Potong sekarang')).toBeEnabled();
});

test('cancel works while the machine is not reading', async ({ page }) => {
  await openSample(page);
  await connect(page);
  await page.evaluate(() => {
    (window as unknown as Mock).stall = true;
  });
  await button(page, 'Potong sekarang').click();
  await button(page, 'Batalkan').click();
  await expect(page.getByRole('status')).toContainText('Reset mesin');
  await expect(button(page, 'Hubungkan mesin')).toBeVisible();
});

test('a drawing that was cancelled does not count as drawn', async ({ page }) => {
  await openPrintable(page);
  await connect(page);
  await page.evaluate(() => {
    (window as unknown as Mock).stall = true;
  });
  await tab(page, 'Bahan');
  await button(page, 'Gambar dengan pulpen').click();
  await expect(page.getByRole('region', { name: 'Proses mesin' })).toContainText('Sedang menggambar');
  await button(page, 'Batalkan').click();
  await expect(page.getByRole('region', { name: 'Proses mesin' })).toContainText('Dibatalkan');
  await expect(button(page, 'Pakai sisa lembar ini')).toHaveCount(0);
  await expect(button(page, 'Geser ke tanda 1')).toHaveCount(0);
});

test('the window asks before it closes during a cut', async ({ page }) => {
  await openSample(page);
  await connect(page);
  await page.evaluate(() => {
    (window as unknown as Mock).stall = true;
  });
  await button(page, 'Potong sekarang').click();
  await expect(button(page, 'Batalkan')).toBeVisible();
  const asked = page.waitForEvent('dialog');
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await expect(button(page, 'Batalkan')).toBeVisible();
});

test('settings and the design survive a reload', async ({ page }) => {
  await tab(page, 'Mesin');
  await page.getByLabel('Offset pisau').fill('0.4');
  await openSample(page);
  await tab(page, 'Bahan');
  await page.getByLabel('Jumlah').fill('2');
  await button(page, 'Tambah teks').click();
  await page.getByTestId('font-file').setInputFiles(file('apps/web/src/fonts/titanone/TitanOne-Regular.ttf'));
  await expect(page.getByLabel('Font', { exact: true })).toHaveValue('TitanOne-Regular');
  await page.getByLabel('Teks', { exact: true }).fill('Budi');
  await page.waitForTimeout(800);
  const before = await plt(page);
  await page.reload();
  await tab(page, 'Mesin');
  await expect(page.getByLabel('Offset pisau')).toHaveValue('0.4');
  await tab(page, 'Bahan');
  await expect(page.getByLabel('Jumlah')).toHaveValue('2');
  await tab(page, 'Objek');
  await expect(page.getByLabel('Font', { exact: true })).toHaveValue('TitanOne-Regular');
  expect(await plt(page)).toBe(before);
  // The restored text can still be edited with its own font.
  await page.getByLabel('Teks', { exact: true }).fill('Budi S');
  await expect.poll(() => plt(page)).not.toBe(before);
});

test('a project is saved to a file and opened again', async ({ page }) => {
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('A4 tegak');
  await openSample(page);
  await button(page, 'Tambah teks').click();
  await page.getByLabel('Teks', { exact: true }).fill('Budi');
  await page.waitForTimeout(300);
  const before = await plt(page);
  const download = page.waitForEvent('download');
  await button(page, 'Simpan').click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe('contoh.jinka');
  const path = await saved.path();

  await button(page, 'Baru').click();
  await expect(page.getByText('Jatuhkan SVG, PNG, atau JPG di sini')).toBeVisible();
  await tab(page, 'Bahan');
  await page.getByLabel('Ukuran bahan').selectOption('Gulungan selebar mesin');
  await page
    .getByTestId('project-file')
    .setInputFiles({ name: 'a.jinka', mimeType: '', buffer: readFileSync(path) });
  await expect(objects(page)).toHaveText([/contoh\.svg/, /Budi/]);
  await tab(page, 'Bahan');
  await expect(page.getByLabel('Ukuran bahan')).toHaveValue('A4 tegak');
  await expect.poll(() => plt(page)).toBe(before);

  // An unusable file changes nothing.
  await page
    .getByTestId('project-file')
    .setInputFiles({ name: 'b.jinka', mimeType: '', buffer: Buffer.from('{}') });
  await expect(page.getByRole('status')).toContainText('bukan proyek Jinka Studio');
  await expect(objects(page)).toHaveCount(2);
});

test('steps can be undone and redone', async ({ page }) => {
  const [undo, redo] = [button(page, 'Urungkan'), button(page, 'Ulangi')];
  const width = page.getByLabel('Lebar', { exact: true });
  await expect(undo).toBeDisabled();
  await openSample(page);
  await width.fill('5');
  await undo.click();
  await expect(width).toHaveValue('9.22');
  await redo.click();
  await expect(width).toHaveValue('5');
  await expect(redo).toBeDisabled();

  // From the keyboard too, with the field still in use.
  await width.fill('7');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(width).toHaveValue('5');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(width).toHaveValue('7');

  await button(page, 'Hapus contoh.svg').click();
  await undo.click();
  await expect(objects(page)).toHaveCount(1);

  // The outlines go back together with the text.
  await button(page, 'Tambah teks').click();
  await expect(objects(page)).toHaveCount(2);
  const before = await plt(page);
  await page.getByLabel('Teks', { exact: true }).fill('Budi');
  await expect.poll(() => plt(page)).not.toBe(before);
  await undo.click();
  await expect(page.getByLabel('Teks', { exact: true })).toHaveValue('Nama');
  expect(await plt(page)).toBe(before);
});

test('a value outside its limits is not used', async ({ page }) => {
  await tab(page, 'Mesin');
  const field = page.getByLabel('Offset pisau');
  await field.fill('99');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await field.blur();
  await expect(field).toHaveValue('0.25');
});

test('works without a machine through the simulator', async ({ page }) => {
  await tab(page, 'Mesin');
  await page.getByText('Pengaturan mesin', { exact: true }).click();
  await page.getByLabel('Koneksi').selectOption('simulator');
  await connect(page);
  await button(page, 'Tes huruf F').click();
  await expect(page.getByRole('status')).toContainText('Semua data terkirim', { timeout: 20_000 });
  expect(await received(page)).toBe('');
});

for (const [colorScheme, material, blade] of [
  ['light', '255,255,255', '196,0,107'],
  ['dark', '38,42,50', '255,98,178'],
] as const) {
  test(`preview shows the material and the cut line in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openSample(page);
    const colors = await page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      const found = new Map<string, number>();
      for (let i = 0; i < data.length; i += 4) {
        const key = `${data[i]},${data[i + 1]},${data[i + 2]}`;
        found.set(key, (found.get(key) ?? 0) + 1);
      }
      return [...found].sort((a, b) => b[1] - a[1]).map(([key]) => key);
    });
    expect(colors[0]).toBe(material);
    expect(colors).toContain(blade);
  });
}

test('the settings of an object show up when it is added or picked', async ({ page }) => {
  const width = page.getByLabel('Lebar', { exact: true });
  await tab(page, 'Bahan');
  await expect(width).toBeHidden();
  await openSample(page);
  await tab(page, 'Mesin');
  await expect(width).toBeHidden();
  // What stops or allows the cut is visible next to every tab.
  await expect(button(page, 'Potong sekarang')).toBeVisible();
  await button(page, 'contoh.svg').click();
  await expect(width).toHaveValue('9.22');
});

test('nothing sticks out of the window, large or small', async ({ page }) => {
  await openSample(page);
  for (const width of [1440, 1280, 1000, 420]) {
    await page.setViewportSize({ width, height: 800 });
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth, `${width} px`).toBeLessThanOrEqual(width);
    await expect(button(page, 'Urungkan')).toBeInViewport({ ratio: 1 });
  }
});

test('explains files it cannot use', async ({ page }) => {
  const open = (name: string, content: string) =>
    page.getByTestId('file').setInputFiles({ name, mimeType: 'image/svg+xml', buffer: Buffer.from(content) });
  await open('rusak.svg', '<svg');
  await expect(page.getByRole('status')).toContainText('bukan SVG yang valid');
  await open('teks.svg', '<svg xmlns="http://www.w3.org/2000/svg"><text>halo</text></svg>');
  await expect(page.getByRole('status')).toContainText('Tidak ada garis vektor');
});

test.describe('hostile SVG', () => {
  // Without the page CSP, so this proves the sanitizer alone is enough.
  test.use({ bypassCSP: true });
  test('runs no script and loads nothing', async ({ page }) => {
    const outside: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('evil')) outside.push(r.url());
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:h="http://www.w3.org/1999/xhtml" xmlns:xlink="http://www.w3.org/1999/xlink"
      width="50mm" height="50mm" viewBox="0 0 50 50" onload="window.pwned=1">
      <style>@import "http://evil.test/a.css"; @import url(http://evil.test/b.css); rect{fill:url(http://evil.test/c.svg#x)}
        svg{background:u\\72l(http://evil.test/d.png)} body{display:none}</style>
      <script>window.pwned=2</script>
      <h:img src="http://evil.test/e.png" onerror="window.pwned=3"/>
      <h:link rel="stylesheet" href="http://evil.test/f.css"/>
      <image href="http://evil.test/g.png" width="5" height="5"/>
      <filter id="f"><feImage href="http://evil.test/h.png"/></filter>
      <use xlink:href="http://evil.test/i.svg#a"/>
      <foreignObject width="10" height="10"><h:iframe src="http://evil.test/j"/></foreignObject>
      <rect width="50" height="50" mask="url(http://evil.test/k.svg#m)" style="background-image:url('http://evil.test/l.png')" filter="url(#f)"/>
    </svg>`;
    await page
      .getByTestId('file')
      .setInputFiles({ name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
    await expect(page.getByLabel('Lebar', { exact: true })).toHaveValue('5');
    await page.waitForTimeout(300);
    expect(outside).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { pwned?: number }).pwned)).toBeUndefined();
    await expect(page.locator('body')).toBeVisible();
  });
});
