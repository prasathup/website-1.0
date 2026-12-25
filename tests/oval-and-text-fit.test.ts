import { describe, expect, it } from 'vitest';
import { ovalGeometry, shaderSize, surfaceDistance } from '../src/lib/oval';
import { COMFORT, fitScale } from '../src/lib/text-fit';

const bubble = { width: 800, height: 592.5 };
const mac = { width: 1440, height: 790 };
const heightOf = (g: ReturnType<typeof ovalGeometry>) => 2 * surfaceDistance(g, [0, 1]) * g.unit;

describe('oval size', () => {
  it('leaves the shader inputs of a Retina screen as they were', () => {
    const { dim, scale } = shaderSize(bubble, mac, 2, false);
    expect(dim).toEqual([800, 592.5]);
    expect(scale).toBe(1.4);
  });

  it('looks the same at any display scaling', () => {
    // What the shader makes of its inputs: size over physical pixels plus a constant.
    const share = (dpr: number) => {
      const { dim, scale } = shaderSize(bubble, mac, dpr, false);
      return (dim[0] / (mac.height * dpr) + 0.35) * scale;
    };
    for (const dpr of [1, 1.25, 1.5]) expect(share(dpr)).toBeCloseTo(share(2), 6);
  });

  it('stays on the screen in short windows', () => {
    for (const height of [390, 595, 650, 790, 1300]) {
      const view = { width: 1366, height };
      const g = ovalGeometry({ width: 800, height: height * 0.75 }, view, false);
      expect(heightOf(g)).toBeLessThanOrEqual(height * 0.88 + 0.01);
    }
  });
});

describe('text fit', () => {
  const oval = ovalGeometry(bubble, mac, false);
  const top = surfaceDistance(oval, [0, 1]);

  it('leaves text alone that already fits', () => {
    expect(fitScale([[0, top * 0.9], [0.5, 0]], [0, 0], oval)).toBe(1);
  });

  it('shrinks text just enough to stay inside', () => {
    const scale = fitScale([[0, top * 1.2]], [0, 0], oval);
    expect(scale).toBeLessThan(1);
    expect(1.2 * scale).toBeLessThanOrEqual(COMFORT + 1e-9);
    expect(1.2 * scale).toBeGreaterThan(COMFORT - 0.02);
  });
});
