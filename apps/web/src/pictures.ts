import {
  bounds,
  finishTrace,
  imageField,
  type Path,
  smoothField,
  type TraceMode,
  traceField,
} from '@jinka/core';
import { type Text, t } from './i18n';
import { loadedArt } from './svgPicture';
import type { DesignObject, ImageSpec } from './useDesign';

/** An image at the size it is traced at. */
interface Picture {
  canvas: OffscreenCanvas;
  /** Traced pixels in each pixel that `ImageSpec.scale` counts, and in each pixel of the file. */
  density: number;
  enlarged: number;
  pixels: ImageData;
  /** Lines for the last way of reading, because the other options change more often. */
  traced?: { mode: TraceMode; sensitivity: number; paths: Path[] };
}

/** Longest side while tracing. Only corners need this many: they are rounded by half a pixel, straight lines are not. */
const TRACE_PIXELS = 2400;
/** Longest side that `ImageSpec.scale` counts with. Saved projects depend on it. */
const SCALE_PIXELS = 1200;
const MAX_ENLARGE = 4;
const START_MM = 100;
/** Size of a pixel of the file, on the material, from which its detail falls short. About 85 dpi. */
const COARSE_MM = 0.3;

/** How much counts as the shape, from 0 to 1. Any color that is a little off the background does. */
export const SENSITIVITY: Record<TraceMode, number> = { alpha: 0.5, dark: 0.5, background: 0.88 };

const loading = new WeakMap<Uint8Array, Promise<Picture>>();
const loaded = new WeakMap<Uint8Array, Picture>();

/** Has colors of its own, instead of the ones that were picked for it. */
export const isPicture = ({ image, svg }: DesignObject) => image !== undefined || svg?.isColored === true;

/** What to draw below the cut lines, once it is loaded. Its place is in the same units as the lines. */
export function pictureIn({ image, svg, box }: DesignObject) {
  const art = svg?.isColored ? loadedArt(svg.art) : undefined;
  if (svg && art) return { canvas: art.canvas, place: svg.art.region, clip: null, toUrl: () => art.url };
  const picture = image && loaded.get(image.data);
  if (!picture) return;
  const scale = image.scale / picture.density;
  const { width, height } = picture.canvas;
  return {
    canvas: picture.canvas,
    // The lines count from the middle of the first pixel.
    place: { x: -scale / 2, y: -scale / 2, w: width * scale, h: height * scale },
    // The background of an image would cover other objects.
    clip: box,
    /** Not `convertToBlob`: Chrome does that when it is idle, so on a busy computer the dialog might never open. */
    toUrl() {
      // The same pixels that were traced, so the print cannot differ from the cut line.
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [width, height];
      canvas.getContext('2d')!.drawImage(picture.canvas, 0, 0);
      return canvas.toDataURL();
    },
  };
}

function load(data: Uint8Array): Promise<Picture> {
  const read = async (): Promise<Picture> => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)])).catch(() => {
      throw new Error(t('Gambar ini tidak bisa dibaca. Pakai PNG, JPG, atau WebP.'));
    });
    const longest = Math.max(bitmap.width, bitmap.height);
    const counted = Math.min(SCALE_PIXELS, longest * MAX_ENLARGE);
    const traced = Math.max(counted, Math.min(TRACE_PIXELS, longest));
    const k = traced / longest;
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(bitmap.width * k)),
      Math.max(1, Math.round(bitmap.height * k)),
    );
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const picture = {
      canvas,
      density: traced / counted,
      enlarged: k,
      pixels: g.getImageData(0, 0, canvas.width, canvas.height),
    };
    loaded.set(data, picture);
    return picture;
  };
  const known = loading.get(data) ?? read();
  loading.set(data, known);
  return known;
}

// ponytail: on the main thread, about 0.5 s for a noisy photo of 2400 pixels. Use a worker if that hurts.
export async function outlineImage(spec: ImageSpec): Promise<{ paths: Path[]; notes: string[] }> {
  const picture = await load(spec.data);
  const { mode, sensitivity } = spec;
  if (picture.traced?.mode !== mode || picture.traced.sensitivity !== sensitivity) {
    const field = smoothField(imageField(picture.pixels, mode));
    picture.traced = { mode, sensitivity, paths: traceField(field, 1 - sensitivity) };
  }
  const scale = spec.scale / picture.density;
  const paths = finishTrace(picture.traced.paths, { ...spec, scale });
  if (!paths.length)
    return {
      paths,
      notes: ['Tidak ada bentuk yang terbaca. Ubah cara membaca atau naikkan kepekaannya.' satisfies Text],
    };
  const isCoarse = scale * picture.enlarged > COARSE_MM;
  return {
    paths,
    notes: isCoarse
      ? [
          'Gambar ini terlalu kecil untuk ukuran potongnya, jadi detail dan sudutnya bisa kurang tajam. Pakai gambar yang lebih besar, atau kecilkan ukurannya.' satisfies Text,
        ]
      : [],
  };
}

/** The lines that show what an object looks like, for a pen, where the cut lines do not. In the units of the object. */
export async function artOf({ paths, letters, text, svg, image, printOnly }: DesignObject): Promise<Path[]> {
  if (text?.spec.cut === 'outline') return letters ?? [];
  if (svg?.cut === 'outline') return svg.lines;
  if (image && (image.distance > 0 || printOnly))
    return (await outlineImage({ ...image, distance: 0, fillHoles: false })).paths;
  return printOnly ? paths : [];
}

/** Starts with what fits most images: a sticker around a transparent one, the exact shape otherwise. */
export async function readImage(data: Uint8Array): Promise<ImageSpec> {
  const { pixels, density } = await load(data);
  const isTransparent = pixels.data.some((value, i) => i % 4 === 3 && value < 128);
  const mode = isTransparent ? 'alpha' : 'background';
  const spec: ImageSpec = {
    data,
    mode,
    sensitivity: SENSITIVITY[mode],
    scale: (START_MM / Math.max(pixels.width, pixels.height)) * density,
    distance: isTransparent ? 2 : 0,
    speck: 1,
    fillHoles: isTransparent,
  };
  const { paths } = await outlineImage(spec);
  if (!paths.length || bounds(paths).w <= 0)
    throw new Error(
      t('Tidak ada bentuk yang terbaca di gambar ini. Latarnya harus transparan atau satu warna.'),
    );
  return spec;
}
