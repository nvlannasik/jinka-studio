import { MARK_ARM_MM, type Path, type Point } from '@jinka/core';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { layersOf } from './colors';
import { pictureOf } from './pictures';
import type { DesignObject, ImageSpec } from './useDesign';
import { boxOf } from './useObjectCanvas';

interface PrintSheetProps {
  objects: DesignObject[];
  /** How far each copy lies from the first. */
  places: Point[];
  mirror: boolean;
  margin: number;
  width: number;
  length: number;
  /** None when the print is not going to be cut. */
  marks: Point[];
  bleed: number;
  onDone: () => void;
}

type Decodable = SVGImageElement & Partial<Pick<HTMLImageElement, 'decode'>>;

/** Not `convertToBlob`: Chrome does that when it is idle, so on a busy computer the dialog might never open. */
function urlOf(image: ImageSpec): string | undefined {
  const picture = pictureOf(image.data);
  if (!picture) return;
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [picture.canvas.width, picture.canvas.height];
  canvas.getContext('2d')!.drawImage(picture.canvas, 0, 0);
  return canvas.toDataURL();
}

const toData = (paths: Path[]) =>
  paths.map(({ pts }) => `M${pts.map((q) => q.join(' ')).join('L')}Z`).join('');

/** The colors, the images and the marks on a page of real size. Opens the print dialog as soon as the images are loaded. */
export function PrintSheet(p: PrintSheetProps) {
  const { objects, places, mirror, margin, width, length, marks, bleed, onDone } = p;
  // The same pixels that were traced, so the print cannot differ from the cut line.
  const [urls] = useState(() => new Map(objects.map(({ id, image }) => [id, image && urlOf(image)])));
  const page = useRef<SVGSVGElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const controller = new AbortController();
    window.addEventListener('afterprint', () => done.current(), { signal: controller.signal });
    const images = [...page.current!.querySelectorAll<Decodable>('image')];
    Promise.all(images.map((image) => image.decode?.())).then(
      () => !controller.signal.aborted && window.print(),
      () => done.current(),
    );
    return () => controller.abort();
  }, []);

  // Seen from the front, the machine counts from the right front corner, and paper from the left back one.
  const at = ([across, along]: Point): Point => [width - across, length - along];
  /** `isBleed` draws only what goes past the cut lines, below everything, so it never covers another object. */
  const colorsOf = (object: DesignObject, isBleed: boolean) =>
    layersOf(object, mirror)
      .filter(({ isCut }) => isCut || !isBleed)
      .map(({ paths, color, rule }) => {
        const d = toData(paths);
        return places.map(([dx, dy]) => (
          <path
            key={`${object.id} ${color} ${dx} ${dy}`}
            transform={`translate(${width - margin - dx} ${length - margin - dy}) scale(-1)`}
            d={d}
            fill={color}
            fillRule={rule}
            {...(isBleed && { stroke: color, strokeWidth: 2 * bleed, strokeLinejoin: 'round' as const })}
          />
        ));
      });
  return createPortal(
    <div className="print-sheet">
      <style>{`@page { size: ${width}mm ${length}mm; margin: 0; }`}</style>
      <svg
        ref={page}
        role="img"
        aria-label="Lembar cetak"
        width={`${width}mm`}
        height={`${length}mm`}
        viewBox={`0 0 ${width} ${length}`}
      >
        {bleed > 0 && objects.map((object) => colorsOf(object, true))}
        {objects.map((object) => {
          const { id, image, box } = object;
          const picture = image && pictureOf(image.data);
          const url = urls.get(id);
          if (!picture || !url) return colorsOf(object, false);
          const scale = image.scale / picture.density;
          const b = boxOf(object, margin);
          return places.map(([dx, dy]) => {
            const [x, y] = at([b.x + b.w / 2 + dx, b.y + b.h / 2 + dy]);
            const flip = mirror ? -1 : 1;
            return (
              <g
                key={`${id} ${dx} ${dy}`}
                transform={`translate(${x} ${y}) rotate(${object.rotate}) scale(${(flip * object.width) / box.w} ${object.height / box.h}) translate(${-box.x - box.w / 2} ${-box.y - box.h / 2})`}
              >
                <clipPath id={`clip-${id}`}>
                  <rect x={box.x} y={box.y} width={box.w} height={box.h} />
                </clipPath>
                <image
                  href={url}
                  clipPath={`url(#clip-${id})`}
                  x={-scale / 2}
                  y={-scale / 2}
                  width={picture.canvas.width * scale}
                  height={picture.canvas.height * scale}
                  preserveAspectRatio="none"
                />
              </g>
            );
          });
        })}
        {marks.map((mark) => {
          const [x, y] = at(mark);
          return (
            <path
              key={`${x} ${y}`}
              className="mark"
              d={`M${x - MARK_ARM_MM} ${y}h${2 * MARK_ARM_MM}M${x} ${y - MARK_ARM_MM}v${2 * MARK_ARM_MM}`}
              stroke="#000"
              strokeWidth={0.2}
            />
          );
        })}
      </svg>
    </div>,
    document.body,
  );
}
