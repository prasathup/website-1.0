import { describe, expect, it } from 'vitest';
import { ovalGeometry } from '../src/lib/oval';
import { EndosomeMotion, KISS, SCHEDULE } from '../src/lib/graphite/motion';

const bubble = { width: 800, height: 592.5 };
const mac = { width: 1440, height: 790 };

describe('graphite endosome motion', () => {
  const fuse = SCHEDULE.fusions[0].fuse;
  const make = (scroll: number) => {
    const m = new EndosomeMotion(scroll);
    m.setGeometry(ovalGeometry(bubble, mac, false), mac, [720, 415], false);
    return m;
  };
  const run = (m: EndosomeMotion, scroll: number, seconds: number, fps = 60) => {
    let f = m.step(scroll, 1 / fps);
    for (let i = 1; i < seconds * fps; i++) f = m.step(scroll, 1 / fps);
    return f;
  };

  it('fuses past the docking point and separates again on the way back', () => {
    const m = make(0);
    expect(run(m, 0, 1).vesicles[0].tint).toBeCloseTo(1, 2);
    expect(run(m, fuse + 0.05, 4).vesicles[0].tint).toBeCloseTo(0, 2);
    expect(run(m, 0, 3).vesicles[0].tint).toBeCloseTo(1, 2);
  });

  it('kisses without releasing anything while a text is in focus', () => {
    const m = make(0);
    for (const [i, rest] of [0.2, 0.4].entries()) {
      const v = run(m, rest, 6).vesicles[i]!;
      expect(v.tint).toBeCloseTo(1, 2);
      expect(v.pore).toBeGreaterThan(v.radius * KISS * 0.6);
      expect(v.pore).toBeLessThan(v.radius * KISS * 1.3);
    }
  });

  it('sends the second vesicle only after the first has gone in', () => {
    const m = make(0);
    const start = run(m, 0, 2).vesicles[1].at;
    for (let i = 0; i < 600; i++) {
      const [first, second] = m.step(0.4, 1 / 60).vesicles;
      if (first.tint > 0.5) expect(Math.hypot(second.at[0] - start[0], second.at[1] - start[1])).toBeLessThan(0.15);
    }
  });

  it('holds the tubule at the fifth text, and what snaps off stays a tubule', () => {
    const m = make(0.6);
    const held = run(m, 0.8, 6).tubule;
    expect(held.loose).toBeCloseTo(0, 2);
    expect(held.pinch).toBeGreaterThan(0.4);
    const free = run(m, 0.95, 2).tubule;
    expect(free.loose).toBeGreaterThan(0.95);
    expect(free.head - free.tail).toBeGreaterThan(free.width * 4);
  });

  it('does not flicker when the page rests right at the fusion point', () => {
    const m = make(0);
    run(m, fuse + 0.004, 2);
    expect(run(m, fuse - 0.01, 2).since[0]).toBeGreaterThan(3);
  });

  it('moves the same at 60 and 144 frames per second', () => {
    const at = (fps: number) => run(make(0), 0.15, 0.5, fps).vesicles[0].at;
    const [a, b] = [at(60), at(144)];
    expect(a[0]).toBeCloseTo(b[0], 1);
    expect(a[1]).toBeCloseTo(b[1], 1);
  });

  it('comes to rest and stays finite', () => {
    const m = make(0);
    m.step(1, 5); // a long pause, such as a hidden tab
    const f = run(m, 1, 14); // two fusions, the cut, and the tubule swimming away
    expect(f.lively).toBe(false);
    expect(Math.max(...Array.from(f.ring, Math.abs))).toBeLessThan(0.05);
  });
});
