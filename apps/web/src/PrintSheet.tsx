import { MARK_ARM_MM, type Path, type Point, placePaths } from '@jinka/core';
import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { layersOf } from './colors';
import { t } from './i18n';
import { pictureIn } from './pictures';
import type { DesignObject } from './useDesign';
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

/** Enough for a round edge: between them it is 0.03 mm less than a bleed of 1 mm. */
const BLEED_COPIES = 12;
const toData = (paths: Path[]) =>
  paths.map(({ pts }) => `M${pts.map((q) => q.join(' ')).join('L')}Z`).join('');

/** The colors, the images and the marks on a page of real size. Opens the print dialog as soon as the images are loaded. */
export function PrintSheet(p: PrintSheetProps) {
  const { objects, places, mirror, margin, width, length, marks, bleed, onDone } = p;
  const [pictures] = useState(
    () =>
      new Map(
        objects.flatMap((object) => {
          const picture = pictureIn(object);
          return picture ? [[object.id, { ...picture, url: picture.toUrl() }] as const] : [];
        }),
      ),
  );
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
  /** The middle of each copy on the paper. */
  const placesOf = (object: DesignObject) => {
    const b = boxOf(object, margin);
    return places.map(([dx, dy]) => at([b.x + b.w / 2 + dx, b.y + b.h / 2 + dy]));
  };
  /**
   * The colors of an SVG cannot be widened, so copies around it stick out on all sides. Where nothing is cut inside,
   * the paper must stay as it was.
   */
  const bleedOf = (object: DesignObject) => {
    const { id, svg, printOnly } = object;
    if (!svg?.isColored || printOnly || !pictures.has(id)) return;
    const isWhole = svg.cut === 'outline';
    if (isWhole && svg.distance > 0) return;
    const inside = isWhole && toData(placePaths(object, object.paths, mirror));
    return placesOf(object).map(([x, y], i) => (
      <Fragment key={`${x} ${y}`}>
        {Array.from({ length: BLEED_COPIES }, (_, n) => (2 * Math.PI * n) / BLEED_COPIES).map((a) => (
          <use key={a} href={`#picture-${id}`} x={x + bleed * Math.cos(a)} y={y + bleed * Math.sin(a)} />
        ))}
        {inside && <path transform={toPaper(places[i]!)} d={inside} fill="#fff" />}
      </Fragment>
    ));
  };
  const toPaper = ([dx, dy]: Point) => `translate(${width - margin - dx} ${length - margin - dy}) scale(-1)`;
  /** `isBleed` draws only what goes past the cut lines, below everything, so it never covers another object. */
  const colorsOf = (object: DesignObject, isBleed: boolean) =>
    layersOf(object, mirror)
      .filter(({ isCut }) => isCut || !isBleed)
      .map(({ paths, color, rule }) => {
        const d = toData(paths);
        return places.map(([dx, dy]) => (
          <path
            key={`${object.id} ${color} ${dx} ${dy}`}
            transform={toPaper([dx, dy])}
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
        aria-label={t('Lembar cetak')}
        width={`${width}mm`}
        height={`${length}mm`}
        viewBox={`0 0 ${width} ${length}`}
      >
        <defs>
          {objects.map(({ id, box, rotate, width: w, height: h }) => {
            const picture = pictures.get(id);
            if (!picture) return null;
            const { place, clip, url } = picture;
            return (
              <g
                key={id}
                id={`picture-${id}`}
                transform={`rotate(${rotate}) scale(${((mirror ? -1 : 1) * w) / box.w} ${h / box.h}) translate(${-box.x - box.w / 2} ${-box.y - box.h / 2})`}
              >
                {clip && (
                  <clipPath id={`clip-${id}`}>
                    <rect x={clip.x} y={clip.y} width={clip.w} height={clip.h} />
                  </clipPath>
                )}
                <image
                  href={url}
                  {...(clip && { clipPath: `url(#clip-${id})` })}
                  x={place.x}
                  y={place.y}
                  width={place.w}
                  height={place.h}
                  preserveAspectRatio="none"
                />
              </g>
            );
          })}
        </defs>
        {bleed > 0 &&
          objects.map((object) => (
            <Fragment key={object.id}>
              {colorsOf(object, true)}
              {bleedOf(object)}
            </Fragment>
          ))}
        {objects.map((object) => (
          <Fragment key={object.id}>
            {colorsOf(object, false)}
            {pictures.has(object.id) &&
              placesOf(object).map(([x, y]) => (
                <use key={`${x} ${y}`} href={`#picture-${object.id}`} x={x} y={y} />
              ))}
          </Fragment>
        ))}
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
