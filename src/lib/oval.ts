/**
 * Size of the oval on the home page, shared by both looks and by the text that has to
 * fit inside it. Everything is in CSS pixels, so Windows display scaling, a standard
 * external monitor or browser zoom cannot change how large the oval looks.
 *
 * One unit is `Geometry.unit` CSS pixels, y points up, the origin is the oval's centre.
 */

export interface Size {
  width: number;
  height: number;
}

export interface Geometry {
  /** CSS pixels per unit. */
  unit: number;
  /** Centres of the two circles that make up the oval, as ± offsets. */
  spread: { x: number; y: number };
}

export const BODY_RADIUS = 0.95;
const BODY_BLEND = 0.6;
const SCALE = 1.4;
const PHONE_SIZE = 0.8;
/** On short windows the oval stops here, so its outline stays on the screen. */
const MAX_HEIGHT = 0.88;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function smin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b + (a - b) * h - k * h * (1 - h);
}

export function bodyDistance(g: Geometry, x: number, y: number): number {
  const a = Math.hypot(x - g.spread.x, y - g.spread.y) - BODY_RADIUS;
  const b = Math.hypot(x + g.spread.x, y + g.spread.y) - BODY_RADIUS;
  return smin(a, b, BODY_BLEND);
}

/** Distance from the centre to the membrane in one direction (a unit vector). */
export function surfaceDistance(g: Geometry, dir: [number, number]): number {
  let lo = 0;
  let hi = 3;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (bodyDistance(g, dir[0] * mid, dir[1] * mid) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The oval as designed, before the limit for short windows. */
function designedOval(bubble: Size, view: Size, phone: boolean): Geometry {
  const min = Math.max(1, Math.min(view.width, view.height));
  let w: number;
  let h: number;
  if (phone) {
    [w, h] = view.height > view.width ? [PHONE_SIZE, PHONE_SIZE * 1.3] : [PHONE_SIZE * 1.3, PHONE_SIZE];
  } else {
    // Halved because the size was designed on a Retina screen, in physical pixels.
    w = Math.min(bubble.width / 2 / min + 0.35, (view.width / min) * 0.9);
    h = Math.min(bubble.height / 2 / min + 0.35, (view.height / min) * 0.9);
  }
  const aspect = w / h;
  const long = aspect >= 1 ? aspect : 1 / aspect;
  const spread = clamp(long > 1.05 ? (long - 1) * 0.5 + 0.2 : 0.2, 0.37, 0.8);
  return {
    unit: (Math.max(w, h, 0.75) * 0.65 * SCALE * min) / 2,
    spread: aspect >= 1 ? { x: spread, y: 0 } : { x: 0, y: spread * 0.8 },
  };
}

/** How much smaller than designed the oval has to be to stay on a short screen (1 = not at all). */
function heightLimit(g: Geometry, view: Size): number {
  return Math.min(1, (view.height * MAX_HEIGHT) / (2 * surfaceDistance(g, [0, 1]) * g.unit));
}

/** The oval for a text bubble in a window. */
export function ovalGeometry(bubble: Size, view: Size, phone: boolean): Geometry {
  const g = designedOval(bubble, view, phone);
  return { ...g, unit: g.unit * heightLimit(g, view) };
}

/** The same oval as inputs for the current look's shaders, which work out the shape themselves. */
export function shaderSize(bubble: Size, view: Size, dpr: number, phone: boolean): { dim: [number, number]; scale: number } {
  return {
    dim: [(bubble.width * dpr) / 2, (bubble.height * dpr) / 2],
    scale: SCALE * heightLimit(designedOval(bubble, view, phone), view),
  };
}
