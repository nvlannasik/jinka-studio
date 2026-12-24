import {
  bounds,
  finishTrace,
  imageField,
  type Path,
  smoothField,
  type TraceMode,
  traceField,
} from '@jinka/core';
import type { ImageSpec } from './useDesign';

/** An image at the size it is traced at. */
interface Picture {
  canvas: OffscreenCanvas;
  pixels: ImageData;
  /** Lines for the last way of reading, because the other options change more often. */
  traced?: { mode: TraceMode; sensitivity: number; paths: Path[] };
}

/** Longest side while tracing. At 10 cm this is 0.08 mm per pixel, and the line lies between pixels. */
const TRACE_PIXELS = 1200;
const MAX_ENLARGE = 4;
const START_MM = 100;

/** How much counts as the shape, from 0 to 1. Any color that is a little off the background does. */
export const SENSITIVITY: Record<TraceMode, number> = { alpha: 0.5, dark: 0.5, background: 0.88 };

const loading = new WeakMap<Uint8Array, Promise<Picture>>();
const loaded = new WeakMap<Uint8Array, Picture>();

/** The image to draw below the cut lines, once it is loaded. */
export const pictureOf = (data: Uint8Array) => loaded.get(data)?.canvas;

function load(data: Uint8Array): Promise<Picture> {
  const read = async (): Promise<Picture> => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)])).catch(() => {
      throw new Error('Gambar ini tidak bisa dibaca. Pakai PNG, JPG, atau WebP.');
    });
    const longest = Math.max(bitmap.width, bitmap.height);
    const k = Math.min(TRACE_PIXELS, longest * MAX_ENLARGE) / longest;
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(bitmap.width * k)),
      Math.max(1, Math.round(bitmap.height * k)),
    );
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const picture = { canvas, pixels: g.getImageData(0, 0, canvas.width, canvas.height) };
    loaded.set(data, picture);
    return picture;
  };
  const known = loading.get(data) ?? read();
  loading.set(data, known);
  return known;
}

// ponytail: on the main thread, about 0.1 s for a clean image and 0.6 s for a noisy photo. Use a worker if that hurts.
export async function outlineImage(spec: ImageSpec): Promise<{ paths: Path[]; notes: string[] }> {
  const picture = await load(spec.data);
  const { mode, sensitivity } = spec;
  if (picture.traced?.mode !== mode || picture.traced.sensitivity !== sensitivity) {
    const field = smoothField(imageField(picture.pixels, mode));
    picture.traced = { mode, sensitivity, paths: traceField(field, 1 - sensitivity) };
  }
  const paths = finishTrace(picture.traced.paths, spec);
  const notes = paths.length
    ? []
    : ['Tidak ada bentuk yang terbaca. Ubah cara membaca atau naikkan kepekaannya.'];
  return { paths, notes };
}

/** Starts with what fits most images: a sticker around a transparent one, the exact shape otherwise. */
export async function readImage(data: Uint8Array): Promise<ImageSpec> {
  const { pixels } = await load(data);
  const isTransparent = pixels.data.some((value, i) => i % 4 === 3 && value < 128);
  const mode = isTransparent ? 'alpha' : 'background';
  const spec: ImageSpec = {
    data,
    mode,
    sensitivity: SENSITIVITY[mode],
    scale: START_MM / Math.max(pixels.width, pixels.height),
    distance: isTransparent ? 2 : 0,
    speck: 1,
    fillHoles: isTransparent,
  };
  const { paths } = await outlineImage(spec);
  if (!paths.length || bounds(paths).w <= 0)
    throw new Error(
      'Tidak ada bentuk yang terbaca di gambar ini. Latarnya harus transparan atau satu warna.',
    );
  return spec;
}
