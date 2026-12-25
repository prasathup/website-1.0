/**
 * The last resort for windows so small that `oval-text.ts` and `photo-text.ts` find no layout.
 * It measures the lines against the oval and, only where they would cross the outline, makes that
 * section slightly smaller. It never makes anything larger.
 *
 * Runs when the page loads and when the window changes size, never while scrolling.
 */
import { ovalGeometry, surfaceDistance } from './oval';
import type { Geometry } from './oval';

/** Share of the way from the centre to the outline that text may reach before it shrinks. */
const REACH = 1;
/** Where it ends up once it has to shrink, so that it does not touch the moving outline. */
export const COMFORT = 0.94;
const SMALLEST = 0.6;

type Point = [number, number];

/** Largest scale (at most 1) that keeps all points inside, when scaling around `pivot`. In units from the oval's centre. */
export function fitScale(points: Point[], pivot: Point, oval: Geometry): number {
  const inside = (scale: number, reach: number) =>
    points.every(([x, y]) => {
      const px = pivot[0] + (x - pivot[0]) * scale;
      const py = pivot[1] + (y - pivot[1]) * scale;
      const r = Math.hypot(px, py);
      return r < 1e-6 || r <= reach * surfaceDistance(oval, [px / r, py / r]);
    });
  if (inside(1, REACH)) return 1;
  let scale = 0.99;
  while (scale > SMALLEST && !inside(scale, COMFORT)) scale -= 0.01;
  return Math.max(SMALLEST, Math.round(scale * 100) / 100);
}

function linesOf(content: HTMLElement): DOMRect[] {
  const rects: DOMRect[] = [];
  const range = document.createRange();
  content.querySelectorAll<HTMLElement>('.name-title .animated-gradient, .bio-paragraph').forEach((el) => {
    range.selectNodeContents(el);
    rects.push(...Array.from(range.getClientRects()).filter((r) => r.width > 1));
  });
  content.querySelectorAll('.social-links a').forEach((el) => rects.push(el.getBoundingClientRect()));
  return rects;
}

/** Sets `--fit` on every section whose text is not shaped. */
export function fitText(): void {
  const bubble = document.querySelector<HTMLElement>('.wave-bubble-container');
  if (!bubble) return;
  const phone = document.body.classList.contains('is-mobile');
  const view = { width: window.innerWidth, height: window.innerHeight };
  const contents = Array.from(bubble.querySelectorAll<HTMLElement>('.bio-content')).filter(
    (content) => !content.matches('.is-paired') && !content.querySelector('.bio-paragraph.is-shaped'),
  );
  contents.forEach((content) => content.style.removeProperty('--fit'));

  const box = bubble.getBoundingClientRect();
  const oval = ovalGeometry(box, view, phone);

  // All reading first, then all writing, so the browser lays the page out once.
  const scales = contents.map((content) => {
    const section = content.closest<HTMLElement>('.content-section');
    if (!section) return 1;
    const s = section.getBoundingClientRect();
    // Undo the depth effect that phones put on sections that are not in view.
    const zoom = (s.width / section.offsetWidth || 1) * oval.unit;
    const cx = s.left + s.width / 2;
    const cy = s.top + s.height / 2;
    const at = (x: number, y: number): Point => [(x - cx) / zoom, (cy - y) / zoom];

    const points: Point[] = [];
    for (const r of linesOf(content)) {
      // Letters do not fill the corners of their line box.
      const top = r.top + r.height * 0.2;
      const bottom = r.bottom - r.height * 0.2;
      points.push(at(r.left, top), at(r.right, top), at(r.left, bottom), at(r.right, bottom));
    }
    const photo = content.querySelector('.profile-image')?.getBoundingClientRect();
    if (photo) {
      // The photo fades out towards its corners, so it may come right up to the outline.
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const [x, y] = at(
          photo.left + (photo.width / 2) * (1 + Math.cos(a)),
          photo.top + (photo.height / 2) * (1 + Math.sin(a)),
        );
        points.push([x * COMFORT, y * COMFORT]);
      }
    }
    const c = content.getBoundingClientRect();
    const moved = new DOMMatrix(getComputedStyle(content).transform);
    const pivot = at(c.left + c.width / 2 - moved.e, c.top + c.height / 2 - moved.f);
    return fitScale(points, pivot, oval);
  });
  scales.forEach((scale, i) => {
    if (scale < 1) contents[i]!.style.setProperty('--fit', String(scale));
  });
}
