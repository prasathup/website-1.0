import { describe, expect, it } from 'vitest';
import { ovalGeometry, surfaceDistance } from '../src/lib/oval';
import { chord, growthLimit } from '../src/lib/oval-text';
import { layOutPair } from '../src/lib/photo-text';

const TEXT =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud laboris ...';
const RATIO = 1.863;

const windows: [string, number, number, boolean, number][] = [
  ['small phone', 320, 560, true, 18],
  ['phone', 402, 714, true, 22],
  ['tablet', 820, 1180, true, 40],
  ['phone on its side', 667, 375, true, 19],
  ['narrow window', 360, 640, false, 19],
  ['half a screen', 700, 900, false, 31],
  ['low window', 800, 450, false, 21],
  ['resized window', 1000, 700, false, 31],
  ['laptop', 1366, 650, false, 29],
  ['large screen', 1920, 950, false, 30],
];

function setUp(width: number, height: number, phone: boolean, letters: number) {
  const bubble = phone
    ? { width: width - 8, height: height - 80 }
    : width <= 900
      ? { width: Math.min(width * 0.9, 600), height: Math.min(height * 0.85, 800) }
      : { width: Math.min(width * 0.85, 800), height: Math.min(height * 0.75, 700) };
  const oval = ovalGeometry(bubble, { width, height }, phone);
  let pole = 0;
  while (chord(oval, pole) > 0) pole++;
  return {
    oval,
    input: {
      words: TEXT.split(' ').map((w) => w.length * 0.48),
      space: 0.26,
      lineHeight: 1.4,
      title: { width: 5.5, height: 2 },
      photoRatio: RATIO,
      letters,
      photoTallest: 391 * growthLimit({ width, height }),
      widthAt: (y: number) => chord(oval, y),
      height: pole * 2,
    },
  };
}

describe('photo and text of "Becoming"', () => {
  it.each(windows)('fit into the oval together: %s', (_name, width, height, phone, letters) => {
    const { oval, input } = setUp(width, height, phone, letters);
    const pair = layOutPair(input)!;
    expect(pair).not.toBeNull();
    expect(pair.lines.reduce((a, b) => a + b, 0)).toBe(input.words.length);
    expect(Math.min(...pair.lines)).toBeGreaterThan(1);
    expect(pair.beside).toBe(input.widthAt(0) > input.height);
    expect(pair.letters).toBeLessThanOrEqual(letters);
    expect(pair.letters).toBeGreaterThan(letters * 0.75);

    let at = 0;
    const lines = pair.lines.map((n) => {
      const line = input.words.slice(at, (at += n));
      return (line.reduce((a, b) => a + b, 0) + input.space * (n - 1)) * pair.letters;
    });
    const textWidth = Math.max(input.title.width * pair.letters, ...lines);
    const textHeight = (input.title.height + lines.length * input.lineHeight) * pair.letters;
    const photoWidth = pair.photoHeight / RATIO;
    const total = pair.beside ? photoWidth + pair.gap + textWidth : textWidth;
    const axis = pair.beside ? pair.x + total / 2 - textWidth / 2 : pair.x;
    const top = pair.beside ? -textHeight / 2 : (pair.photoHeight + pair.gap - textHeight) / 2;
    lines.forEach((w, i) => {
      const y = top + (input.title.height + (i + 0.5) * input.lineHeight) * pair.letters;
      for (const x of [axis - w / 2, axis + w / 2]) {
        const r = Math.hypot(x, y) / oval.unit;
        const outline = surfaceDistance(oval, [Math.abs(x / oval.unit) / r, Math.abs(y / oval.unit) / r]);
        expect(r / outline).toBeLessThan(1);
      }
    });
  });

  it('grows with the window only below normal desktop size', () => {
    expect(growthLimit({ width: 402, height: 714 })).toBeGreaterThan(1.4);
    expect(growthLimit({ width: 1000, height: 700 })).toBeGreaterThan(1.4);
    expect(growthLimit({ width: 1366, height: 768 })).toBe(1);
    expect(growthLimit({ width: 1920, height: 950 })).toBe(1);
  });
});
