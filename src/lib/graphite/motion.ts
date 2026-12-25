/**
 * Motion of the graphite endosome: how vesicles arrive, touch and fuse, how a tubule is
 * pulled out and cut, and how the membrane ripples. Pure numbers, no drawing, so it can
 * be tested. Scrolling brings things together or apart; what happens at the membrane then
 * runs in its own time, because a fusion that follows the wheel does not feel like one.
 *
 * Lengths are in "units": one unit is `Geometry.unit` CSS pixels, y points up, and
 * the origin is the centre of the text bubble.
 */

import { surfaceDistance } from '../oval';
import type { Geometry, Size } from '../oval';

export type Vec = [number, number];

export const RING = 128;

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function smoothstep(lo: number, hi: number, v: number): number {
  const t = clamp((v - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
}

/** A damped spring that gives the same motion at 60, 120 or 144 frames per second. */
export class Spring {
  velocity = 0;
  constructor(public value: number, private omega: number, private zeta = 1) {}
  step(target: number, dt: number): number {
    this.velocity += (this.omega * this.omega * (target - this.value) - 2 * this.zeta * this.omega * this.velocity) * dt;
    this.value += this.velocity * dt;
    return this.value;
  }
  /** Be here now, at rest. */
  set(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
}

/** The membrane as a ring of points that pass a push on to their neighbours. */
export class Ring {
  height = new Float32Array(RING);
  private speed = new Float32Array(RING);

  push(angle: number, strength: number, width = 0.24): void {
    let mean = 0;
    const add = new Float32Array(RING);
    for (let i = 0; i < RING; i++) {
      let d = Math.abs((i / RING) * Math.PI * 2 - angle) % (Math.PI * 2);
      if (d > Math.PI) d = Math.PI * 2 - d;
      add[i] = strength * Math.exp(-(d * d) / (2 * width * width));
      mean += add[i]! / RING;
    }
    // What is pushed in on one side comes out elsewhere: the volume stays the same.
    for (let i = 0; i < RING; i++) this.speed[i] = this.speed[i]! + add[i]! - mean;
  }

  step(dt: number): void {
    const h = this.height;
    const v = this.speed;
    const tension = 2.6 * (RING / (Math.PI * 2)) ** 2 * 1.4;
    for (let i = 0; i < RING; i++) {
      const bend = h[(i + 1) % RING]! + h[(i + RING - 1) % RING]! - 2 * h[i]!;
      v[i] = v[i]! + (tension * bend - 9 * h[i]! - 1.8 * v[i]!) * dt;
    }
    for (let i = 0; i < RING; i++) h[i] = h[i]! + v[i]! * dt;
  }

  /** Largest displacement or speed, to know when the membrane has come to rest. */
  energy(): number {
    let most = 0;
    for (let i = 0; i < RING; i++) most = Math.max(most, Math.abs(this.height[i]!), Math.abs(this.speed[i]!) * 0.1);
    return most;
  }
}

export interface Vesicle {
  at: Vec;
  radius: number;
  /** Strength of the colour inside, 0 to 1. */
  tint: number;
  /** How far the colour has lost the shape of the vesicle, 0 to 1. */
  spill: number;
  /** How the circle is stretched: amounts along 0 and 45 degrees. The area stays the same. */
  strain: Vec;
  /** Closest it may come to the membrane while the two are still separate shapes. */
  gap: number;
  /** Roundness of the join with the membrane. */
  blend: number;
  /** The pore: its half-width, and where its centre is. */
  pore: number;
  poreAt: Vec;
}

/** The tubule between the membrane and the budding vesicle, measured outwards from the membrane. */
export interface Tubule {
  /** End of the part that stays with the endosome. */
  stump: number;
  /** Start of the part that goes with the vesicle, and where the vesicle is. */
  tail: number;
  head: number;
  width: number;
  waist: number;
  /** 0 is an even tube, 1 is cut through. */
  pinch: number;
  /** Bending from side to side, and the size of the wave that runs along it. */
  sway: number;
  wave: number;
  /** 0 while it hangs on the endosome, 1 when it swims on its own. */
  loose: number;
  blend: number;
}

export interface Pigment {
  at: Vec;
  reach: number;
  strength: number;
}

/** A spot on the membrane where something arrives or leaves. */
export interface Site {
  at: Vec;
  /** Straight out from the membrane there. */
  out: Vec;
  angle: number;
  /** How far it is from there to the edge of the screen. */
  edge: number;
}

/** A place where something pushes on the membrane, inwards when `depth` is negative. */
interface Dent {
  angle: number;
  depth: number;
  width: number;
}

/**
 * Scroll positions, 0 at the first section and 1 at the last. Sections rest at 0, 0.2, 0.4 … 1.
 * While a text is in focus the membranes are kissing, or the tubule is about to snap; scrolling
 * on to the next text completes it. When the page is flung past several events, they wait for
 * each other instead of all happening at once.
 */
export const SCHEDULE = {
  fusions: [
    { appear: 0.02, dock: 0.17, fuse: 0.245, radius: 0.155, swing: 0.24 },
    { appear: 0.29, dock: 0.37, fuse: 0.445, radius: 0.075, swing: -0.28 },
  ],
  fission: { bud: 0.49, drawn: 0.77, cut: 0.86, gone: 1, radius: 0.082 },
} as const;
/** Scrolling back by this much undoes a fusion or a cut; less than that leaves it alone. */
export const HYSTERESIS = 0.025;
/** How far the pore opens while the membranes only kiss: joined at one point, contents still apart. */
export const KISS = 0.17;
/** The shortest time, in seconds, for a vesicle to swim in and for a tubule to be pulled out. */
const SWIM = 0.9;
const PULL = 1.3;

/** Go towards a goal, but never faster than `most`. */
const towards = (value: number, goal: number, most: number) => value + clamp(goal - value, -most, most);

/** Stretch along `dir` by `amount`, in the form the vesicle's strain is kept in. */
const stretch = (dir: Vec, amount: number): Vec => [amount * (dir[0] ** 2 - dir[1] ** 2), amount * 2 * dir[0] * dir[1]];

/** The slow, uneven wobble of something soft in water. */
const jelly = (t: number, seed: number): Vec => [
  0.05 * Math.sin(t * 1.5 + seed) + 0.025 * Math.sin(t * 2.6 + seed * 2.3),
  0.05 * Math.sin(t * 1.2 + seed * 1.7) + 0.025 * Math.sin(t * 2.3 + seed * 3.1),
];

class Fusion {
  fused = false;
  since = 99;
  /** 0 far away, 1 at the membrane. */
  private way = 0;
  /** It glides: water stops it, so it never swings past the place it is going to. */
  private along = new Spring(3, 9);
  /** Pressing against the membrane: flattens both. */
  private contact = new Spring(0, 9.5, 0.9);
  private pore = new Spring(0, 6.2, 0.85);
  /** The vesicle's own membrane relaxing into the endosome's. */
  private merge = new Spring(0, 4.2, 0.82);
  /** What was inside flowing over. */
  private flow = new Spring(0, 5);
  private touching = false;
  private merging = false;
  private open = false;
  private sinceOpen = 99;

  constructor(private plan: (typeof SCHEDULE.fusions)[number]) {}

  /** Distances are measured outwards from the membrane. */
  private rest(edge: number): number {
    const { radius } = this.plan;
    const touch = radius + 0.012;
    const far = Math.max(edge + radius * 2, touch + 0.5);
    return mix(far, touch, this.way);
  }

  step(scroll: number, dt: number, { angle, edge }: Site, ring: Ring, turn: boolean): void {
    const { appear, fuse, dock, radius } = this.plan;
    const size = radius / 0.12;
    const was = this.fused;
    if (scroll > fuse && (turn || this.fused)) this.fused = true;
    else if (scroll < fuse - HYSTERESIS) this.fused = false;
    if (was !== this.fused) this.since = 0;
    this.since += dt;

    this.way = towards(this.way, turn || this.fused ? smoothstep(appear, dock, scroll) : 0, dt / SWIM);
    // While the two are one shape the vesicle cannot swim off.
    const touch = radius + 0.012;
    const joined = this.pore.value > 0.06;
    this.along.step(joined ? touch : this.rest(edge), dt);

    const met = joined || (this.along.value - touch < 0.02 && this.way > 0.98);
    if (met && !this.touching) ring.push(angle, -0.2 * size, 0.2);
    this.touching = met;
    this.contact.step(met ? 1 : 0, dt);

    const wasOpen = this.open;
    this.open = this.fused && (this.open || this.pore.value > KISS * 0.85);
    if (wasOpen !== this.open) this.sinceOpen = 0;
    this.sinceOpen += dt;
    const kissing = met && this.contact.value > 0.8 && scroll > dock - HYSTERESIS;
    this.pore.step(this.open || this.merge.value > 0.3 ? 1 : kissing ? KISS : 0, dt);

    const merging = this.open && (this.merging || this.pore.value > 0.7);
    // The extra membrane arrives as a push outwards that runs round the endosome.
    if (merging !== this.merging) ring.push(angle, (merging ? 0.46 : -0.3) * size, 0.26);
    this.merging = merging;
    this.merge.step(merging ? 1 : 0, dt);
    this.flow.step(this.open && this.pore.value > 0.3 ? 1 : 0, dt);
  }

  /** Jump to the resting state, for page loads in the middle and for reduced motion. */
  settle(scroll: number, { edge }: Site): void {
    this.fused = scroll > this.plan.fuse;
    const done = this.fused ? 1 : 0;
    this.touching = this.fused || scroll > this.plan.dock;
    this.open = this.merging = this.fused;
    this.since = this.sinceOpen = 99;
    this.way = smoothstep(this.plan.appear, this.plan.dock, scroll);
    this.along.set(this.rest(edge));
    this.contact.set(this.touching ? 1 : 0);
    this.pore.set(this.fused ? 1 : this.touching ? KISS : 0);
    for (const spring of [this.merge, this.flow]) spring.set(done);
  }

  /** The vesicle has clearly gone into the endosome, so the next event may begin. */
  get finished(): boolean {
    return this.merge.value > 0.75;
  }

  get moving(): boolean {
    return this.since < 0.2 || (this.fused && !this.merging) ||
      [this.along, this.contact, this.pore, this.merge, this.flow].some((s) => Math.abs(s.velocity) > 0.004);
  }

  read(time: number, { at, out, angle }: Site): { vesicle: Vesicle; pigment: Pigment; dent: Dent } {
    const { radius, swing } = this.plan;
    const { way } = this;
    const free = 1 - clamp(this.contact.value);
    // While they only kiss, the join trembles a little, as if it could open at any moment.
    const pore = clamp(this.pore.value * (this.open ? 1 : 1 + 0.14 * Math.sin(time * 1.7)));
    const merge = clamp(this.merge.value, 0, 1.1);
    const flow = clamp(this.flow.value);
    const press = this.contact.value;

    // The path bends like a drifting particle, and the drift calms down at the membrane.
    const side = swing * Math.sin(Math.PI * way) * free +
      (Math.sin(time * 1.1 + swing * 9) * 0.6 + Math.sin(time * 1.9) * 0.4) * mix(0.006, 0.026, free) * (1 - pore);
    const bob = 0.012 * Math.sin(time * 1.4 + swing * 5) * free;
    const along = this.along.value + bob - 0.36 * radius * press - merge * radius * 1.9;

    // Stretched by its own speed, flattened by the contact, and always a little soft.
    const soft = jelly(time, swing * 20);
    const speed = clamp(Math.abs(this.along.velocity) * 0.09, 0, 0.12) * free;
    const squash = stretch(out, speed - 0.11 * press * (1 - pore) - 0.24 * merge);
    const calm = mix(0.35, 1, free);

    const place = (h: number): Vec => [at[0] + out[0] * h, at[1] + out[1] * h];
    const spread = this.open ? 1 - Math.exp(-this.sinceOpen / 1.7) : 0;
    const deep = -0.04 - spread * 0.42;
    return {
      vesicle: {
        at: [at[0] + out[0] * along - out[1] * side, at[1] + out[1] * along + out[0] * side],
        radius,
        tint: 1 - flow,
        spill: flow,
        strain: [soft[0] * calm + squash[0], soft[1] * calm + squash[1]],
        gap: 0.011 - 0.05 * smoothstep(0.25, 0.9, pore) - 0.6 * smoothstep(0.02, 0.5, merge),
        blend: 0.05 * smoothstep(0, 0.3, pore) * (1 - smoothstep(0.7, 1, merge)) + radius * 6.5 * clamp(merge) * (1 - clamp(merge)),
        pore: radius * 0.92 * pore * (1 + 0.35 * merge),
        poreAt: place(-merge * radius * 1.5),
      },
      pigment: {
        at: place(deep),
        reach: mix(radius * 1.1, 0.85, spread),
        strength: smoothstep(0, 0.45, flow) * mix(0.95, 0.12, spread),
      },
      dent: {
        angle,
        depth: -0.32 * radius * press * (1 - pore),
        width: Math.max(0.1, radius * 1.05),
      },
    };
  }
}

/** The tubule: pulled out of the membrane, thinned, cut near its base, and carried off. */
class Fission {
  private isCut = false;
  private grow = new Spring(0, 8);
  private head = new Spring(-0.2, 9);
  private pinch = new Spring(0, 13);
  /** Both loose ends springing back after the cut. */
  private recoil = new Spring(0, 6.5, 0.9);
  private snapped = false;
  /** 0 to 1: how far the freed vesicle has drifted, so that it leaves slowly however fast the scroll. */
  private away = 0;
  private wobble = new Spring(0, 6, 0.7);

  /** 0 inside the endosome, 1 pulled out all the way. */
  private pull = 0;

  private length(edge: number): number {
    return clamp(edge - 0.27, 0.34, 0.78);
  }

  private headAt(scroll: number, edge: number): number {
    const { cut, gone } = SCHEDULE.fission;
    const long = this.length(edge);
    if (!this.snapped) return mix(-0.2, long, this.pull);
    const left = Math.min(smoothstep(cut, gone, scroll), smoothstep(0, 1, this.away));
    return mix(long + 0.05, edge + long, left);
  }

  step(scroll: number, dt: number, { angle, edge }: Site, ring: Ring): void {
    const { bud, drawn, cut } = SCHEDULE.fission;
    if (scroll > cut) this.isCut = true;
    else if (scroll < cut - HYSTERESIS) this.isCut = false;

    this.away = this.snapped ? Math.min(1, this.away + dt / 5) : 0;
    this.pull = towards(this.pull, smoothstep(bud, drawn, scroll), dt / PULL);
    this.grow.step(this.pull, dt);
    this.head.step(this.headAt(scroll, edge), dt);
    // It is cut only once it has been pulled out, and it closes again before it lets go.
    // Before that the neck is already thin, but holds.
    const long = this.length(edge);
    const cutting = (this.isCut && this.head.value > long * 0.85) || this.recoil.value > 0.08;
    this.pinch.step(cutting ? 1 : 0.6 * smoothstep(0.8, 1, this.pull), dt);
    const snapped = this.isCut && (this.snapped || this.pinch.value > 0.94);
    if (snapped !== this.snapped) {
      ring.push(angle, snapped ? -0.62 : 0.3, 0.22);
      this.wobble.velocity += snapped ? -1.1 : 0.5;
      this.head.velocity += snapped ? 0.2 : 0;
    }
    this.snapped = snapped;
    this.recoil.step(snapped ? 1 : 0, dt);
    this.wobble.step(0, dt);
  }

  settle(scroll: number, { edge }: Site): void {
    const { bud, drawn, cut } = SCHEDULE.fission;
    this.isCut = this.snapped = scroll > cut;
    this.pull = smoothstep(bud, drawn, scroll);
    this.grow.set(this.pull);
    this.away = this.isCut ? 1 : 0;
    this.head.set(this.headAt(scroll, edge));
    this.pinch.set(this.isCut ? 1 : 0.6 * smoothstep(0.8, 1, this.pull));
    this.recoil.set(this.isCut ? 1 : 0);
    this.wobble.set(0);
  }

  get moving(): boolean {
    return this.isCut !== this.snapped || (this.snapped && this.away < 1) ||
      [this.grow, this.head, this.pinch, this.recoil, this.wobble].some((s) => Math.abs(s.velocity) > 0.004);
  }

  read(time: number, { at, out: up, angle, edge }: Site): { vesicle: Vesicle; tubule: Tubule; dent: Dent } {
    const grow = clamp(this.grow.value);
    const recoil = clamp(this.recoil.value, 0, 1.15);
    const loose = clamp(recoil);
    const head = this.head.value;
    const out = Math.max(0, head);
    const waist = out * 0.36;
    // What breaks off stays a tubule: it shortens a little and thickens, and its tip loses the bulb.
    const width = mix(mix(0.05, 0.034, grow), 0.044, loose) * smoothstep(0.05, 0.4, grow);
    const radius = mix(SCHEDULE.fission.radius * smoothstep(0, 0.3, grow), width * 1.12, loose);
    const carried = this.length(edge) * 0.64 * mix(1, 0.8, recoil);
    const side = 0.02 * Math.sin(time * 1.2) * loose;
    const soft = jelly(time, 2.6);
    const pulled = stretch(up, 0.16 * grow * (1 - loose) + this.wobble.value);
    return {
      vesicle: {
        at: [at[0] + up[0] * head - up[1] * side, at[1] + up[1] * head + up[0] * side],
        radius,
        tint: smoothstep(0.3, 0.85, grow),
        spill: 0,
        strain: [soft[0] * loose + pulled[0], soft[1] * loose + pulled[1]],
        gap: -1,
        blend: mix(0.15, 0.09, grow) * smoothstep(0, 0.25, grow) * (1 - loose),
        pore: 0,
        poreAt: [0, 0],
      },
      tubule: {
        stump: mix(waist, -0.5, recoil),
        tail: mix(waist, head - carried, loose),
        head,
        width,
        waist,
        pinch: clamp(this.pinch.value) * (1 - loose),
        sway: (0.03 * Math.sin(time * 1.1) + 0.01 * Math.sin(time * 1.9)) * grow,
        wave: 0.012 * smoothstep(0.35, 1, grow),
        loose,
        blend: mix(0.15, 0.09, grow) * smoothstep(0, 0.25, grow),
      },
      dent: { angle, depth: 0.03 * grow * (1 - recoil), width: 0.17 },
    };
  }
}

export interface Frame {
  vesicles: [Vesicle, Vesicle, Vesicle];
  tubule: Tubule;
  pigments: [Pigment, Pigment];
  /** Where the tubule grows from. */
  root: Site;
  ring: Float32Array;
  time: number;
  /** Seconds since each fusion began (large when it is not fused). */
  since: [number, number];
  /** False when nothing but slow breathing is left, so the renderer can take it easy. */
  lively: boolean;
}

const unit = (x: number, y: number): Vec => {
  const l = Math.hypot(x, y);
  return [x / l, y / l];
};

export class EndosomeMotion {
  scroll: Spring;
  private ring = new Ring();
  private shown = new Float32Array(RING);
  private fusions = SCHEDULE.fusions.map((plan) => new Fusion(plan)) as [Fusion, Fusion];
  private fission = new Fission();
  private time = 0;
  private sites: [Site, Site, Site];

  constructor(scroll = 0) {
    this.scroll = new Spring(scroll, 13);
    const site = (x: number, y: number): Site => ({ at: [x, y], out: [x, y], angle: Math.atan2(y, x), edge: 1 });
    this.sites = [site(-0.8, 0.6), site(0.8, -0.6), site(-0.8, -0.6)];
    this.settle(scroll);
  }

  setGeometry(g: Geometry, view: Size, centre: Vec, phone: boolean): void {
    // The tubule needs the most room, so it leaves towards the side that has it.
    const angles = phone ? [2.2, -0.95, -1.88] : [2.498, -0.6435, -2.6];
    // On a phone the oval fills the width, so everything happens along the diagonals of the corners.
    const lean: (Vec | null)[] = phone ? [[-0.55, 1], [0.6, -1], [-0.95, -1]] : [null, null, [-1, -0.3]];
    const point = (a: number): Vec => {
      const dir: Vec = [Math.cos(a), Math.sin(a)];
      const r = surfaceDistance(g, dir);
      return [dir[0] * r, dir[1] * r];
    };
    this.sites = angles.map((angle, i): Site => {
      const at = point(angle);
      const [from, to] = [point(angle - 0.03), point(angle + 0.03)];
      let out = unit(to[1] - from[1], from[0] - to[0]);
      const towards = lean[i];
      if (towards) out = unit(out[0] + towards[0] * 1.6, out[1] + towards[1] * 1.6);
      const x = (out[0] < 0 ? centre[0] : view.width - centre[0]) / g.unit - Math.abs(at[0]);
      const y = (out[1] > 0 ? centre[1] : view.height - centre[1]) / g.unit - Math.abs(at[1]);
      return { at, out, angle, edge: Math.min(x / Math.max(1e-3, Math.abs(out[0])), y / Math.max(1e-3, Math.abs(out[1]))) };
    }) as [Site, Site, Site];
  }

  settle(scroll: number): void {
    this.scroll.set(scroll);
    this.fusions.forEach((f, i) => f.settle(scroll, this.sites[i]!));
    this.fission.settle(scroll, this.sites[2]);
    this.ring = new Ring();
  }

  step(target: number, elapsed: number): Frame {
    // After a pause (hidden tab) carry on from here instead of racing to catch up.
    const [first, second] = this.fusions;
    let left = Math.min(elapsed, 0.1);
    while (left > 1e-6) {
      const dt = Math.min(left, 1 / 240);
      left -= dt;
      this.time += dt;
      const s = this.scroll.step(target, dt);
      first.step(s, dt, this.sites[0], this.ring, true);
      second.step(s, dt, this.sites[1], this.ring, first.finished);
      this.fission.step(second.finished ? s : Math.min(s, SCHEDULE.fission.bud), dt, this.sites[2], this.ring);
      this.ring.step(dt);
    }
    return this.read(target);
  }

  private read(target: number): Frame {
    const s = this.scroll.value;
    const t = this.time;
    const one = this.fusions[0].read(t, this.sites[0]);
    const two = this.fusions[1].read(t + 4, this.sites[1]);
    const bud = this.fission.read(t, this.sites[2]);
    const dents = [one.dent, two.dent, bud.dent];
    for (let i = 0; i < RING; i++) {
      const a = (i / RING) * Math.PI * 2;
      let height = this.ring.height[i]! + 0.017 * Math.sin(2 * a + t * 0.62) + 0.013 * Math.sin(3 * a - t * 0.51 + 1) +
        0.007 * Math.sin(5 * a + t * 0.83 + 2) + 0.004 * Math.sin(7 * a - t * 1.1);
      for (const dent of dents) {
        let d = Math.abs(a - dent.angle) % (Math.PI * 2);
        if (d > Math.PI) d = Math.PI * 2 - d;
        height += dent.depth * Math.exp(-(d * d) / (2 * dent.width * dent.width));
      }
      this.shown[i] = height;
    }
    return {
      vesicles: [one.vesicle, two.vesicle, bud.vesicle],
      tubule: bud.tubule,
      pigments: [one.pigment, two.pigment],
      root: this.sites[2],
      ring: this.shown,
      time: t,
      since: [this.fusions[0].fused ? this.fusions[0].since : 99, this.fusions[1].fused ? this.fusions[1].since : 99],
      lively: Math.abs(target - s) > 1e-4 || Math.abs(this.scroll.velocity) > 1e-4 || this.ring.energy() > 4e-4 ||
        this.fusions.some((f) => f.moving) || this.fission.moving,
    };
  }
}
