import { describe, expect, it } from 'vitest';
import { ovalGeometry } from '../src/lib/oval';
import { breakLines, chord, shapeText } from '../src/lib/oval-text';
import type { TextInput } from '../src/lib/oval-text';

const FARPOINT =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum';

/** A text set at a font size in the oval of a window; letters are taken as half as wide as high. */
function input(text: string, width: number, height: number, phone: boolean, size: number): TextInput {
  const bubble = phone
    ? { width: width - 8, height: height - 80 }
    : { width: Math.min(width * 0.85, 800), height: Math.min(height * 0.75, 700) };
  const oval = ovalGeometry(bubble, { width, height }, phone);
  let pole = 0;
  while (chord(oval, pole) > 0) pole++;
  return {
    words: text.split(' ').map((w) => w.length * size * 0.5),
    space: size * 0.26,
    lineHeight: size * 1.4,
    above: [{ height: size * 1.6, width: size * 7 }, { height: size * 0.5, width: 0 }],
    below: [],
    widthAt: (y) => chord(oval, y),
    height: pole * 2,
  };
}

function widths(t: TextInput, lines: number[]): number[] {
  let at = 0;
  return lines.map((n) => t.words.slice(at, (at += n)).reduce((w, x) => w + x, 0) + t.space * (n - 1));
}

const windows: [string, number, number, boolean, number][] = [
  ['small phone', 320, 560, true, 19.5],
  ['phone', 402, 714, true, 20.1],
  ['zoomed-out phone', 473, 840, true, 22.4],
  ['tablet', 820, 1180, true, 23.7],
  ['phone on its side', 844, 390, true, 23.7],
  ['narrow window', 420, 800, false, 20],
  ['low window', 1024, 500, false, 22],
  ['laptop', 1366, 650, false, 22],
  ['large screen', 1920, 950, false, 22],
];

describe('home text shape', () => {
  it.each(windows)('is a lens inside the oval: %s', (_name, width, height, phone, size) => {
    const t = input(FARPOINT, width, height, phone, size);
    const shape = shapeText(t)!;
    expect(shape).not.toBeNull();
    expect(shape.lines.reduce((a, b) => a + b, 0)).toBe(t.words.length);

    const w = widths(t, shape.lines);
    const widest = Math.max(...w);
    const n = w.length;
    // Widest in the middle, tapering to both ends, and no word left alone.
    expect(w.indexOf(widest)).toBeGreaterThan(0);
    expect(w.indexOf(widest)).toBeLessThan(n - 1);
    expect(w[n - 1]!).toBeLessThan(widest * 0.8);
    expect(Math.min(...shape.lines)).toBeGreaterThan(1);
    expect(Math.min(...w.slice(1, -1))).toBeGreaterThan(widest * 0.5);

    // Every line stays inside the outline.
    const s = shape.scale;
    const head = t.above.reduce((h, b) => h + b.height, 0);
    const top = -(head + n * t.lineHeight) / 2 + head;
    w.forEach((line, i) => expect(line * s).toBeLessThan(t.widthAt((top + (i + 0.5) * t.lineHeight) * s)));
  });

  it('keeps the full size where there is room and shrinks only where there is not', () => {
    expect(shapeText(input(FARPOINT, 402, 714, true, 20))!.scale).toBe(1);
    expect(shapeText(input(FARPOINT, 844, 390, true, 24))!.scale).toBeLessThan(1);
  });

  it('gives up when even the smallest size is too large, so the page can fall back', () => {
    expect(shapeText(input(FARPOINT, 200, 120, false, 40))).toBeNull();
  });

  it('handles very short texts', () => {
    expect(shapeText(input('Hello', 402, 714, true, 20))!.lines).toEqual([1]);
  });

  it('never breaks a line wider than its room', () => {
    expect(breakLines([50, 50, 50], 10, [60, 60], [100, 100])).toBeNull();
    expect(breakLines([50, 50, 50, 50], 10, [110, 110], [120, 120])!.lines).toEqual([2, 2]);
  });
});
