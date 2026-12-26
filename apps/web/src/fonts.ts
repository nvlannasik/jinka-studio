import { t } from './i18n';

export interface FontChoice {
  id: string;
  name: string;
  group: 'Bawaan' | 'Unggahan' | 'Di komputer ini';
  load: () => Promise<Uint8Array>;
}

const files = import.meta.glob<string>('./fonts/*/*.ttf', { query: '?url', import: 'default', eager: true });
const urlOf = (folder: string) => Object.entries(files).find(([path]) => path.includes(`/${folder}/`))![1];
const builtIn = (name: string, folder: string): FontChoice => ({
  id: name,
  name,
  group: 'Bawaan',
  load: async () => {
    const response = await fetch(urlOf(folder));
    if (!response.ok) throw new Error(t('Font {name} tidak bisa dimuat.', { name }));
    return new Uint8Array(await response.arrayBuffer());
  },
});

/** All under the SIL Open Font License, see OFL.txt next to each file. Script fonts first. */
export const BUILT_IN_FONTS: FontChoice[] = [
  builtIn('Pacifico', 'pacifico'),
  builtIn('Lobster', 'lobster'),
  builtIn('Great Vibes', 'greatvibes'),
  builtIn('Kaushan Script', 'kaushanscript'),
  builtIn('Poppins Bold', 'poppins'),
  builtIn('Bebas Neue', 'bebasneue'),
  builtIn('Titan One', 'titanone'),
];

export async function readUploadedFont(file: File): Promise<FontChoice> {
  const data = new Uint8Array(await file.arrayBuffer());
  const { loadFont } = await import('@jinka/text');
  loadFont(data); // throws with a reason when the file cannot be used
  const name = file.name.replace(/\.[^.]+$/, '');
  return { id: name, name, group: 'Unggahan', load: async () => data };
}

interface LocalFont {
  fullName: string;
  postscriptName: string;
  blob(): Promise<Blob>;
}
type LocalFontAccess = { queryLocalFonts?: () => Promise<LocalFont[]> };

/** Chrome and Edge on a computer only. The browser asks for permission first. */
export const canReadLocalFonts = () => 'queryLocalFonts' in window;

export async function readLocalFonts(): Promise<FontChoice[]> {
  const fonts = await (window as LocalFontAccess).queryLocalFonts!().catch(() => []);
  if (!fonts.length) throw new Error(t('Browser tidak memberi izin membaca font di komputer ini.'));
  return fonts.map((font) => ({
    id: `local/${font.postscriptName}`,
    name: font.fullName,
    group: 'Di komputer ini',
    load: async () => new Uint8Array(await (await font.blob()).arrayBuffer()),
  }));
}
