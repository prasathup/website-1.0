/**
 * Shapes the home page texts like the oval they sit in: short lines at the top and bottom,
 * long ones in the middle, on every screen. The browser can only fill lines one after the
 * other, which leaves a single word at the end or a ragged edge, so the line breaks are
 * chosen here, for the whole text at once. Where the oval would stay half empty, the text grows.
 *
 * Runs when the page loads, when a font arrives and when the window changes size, never
 * while scrolling.
 */
import { bodyDistance, ovalGeometry } from './oval';
import type { Geometry } from './oval';

/** Share of the oval's width that a line may fill. The rest keeps it off the moving outline. */
const FILL = 0.9;
/** Share of the oval's height that title, text and links may take together. */
const FILL_HEIGHT = 0.82;
/** Width of the first and last line compared with the widest one. */
const ENDS = 0.5;
const SMALLEST = 0.6;
/** How far a text may grow to fill the oval. */
const LARGEST = 1.7;
/** How much larger than the smallest text on the page a short one may be. On a desktop the difference stands out more. */
const ALIKE_PHONE = 1.25;
const ALIKE_DESKTOP = 1.1;
/** What a size that leaves room costs, against an uneven shape. */
const EMPTY = 0.08;

/** Anything that is not a line of text: the title, the photo, the links. In CSS pixels. */
export interface Block {
  height: number;
  /** Its width where it has to stay inside the oval; 0 for empty space. */
  width: number;
}

export interface TextInput {
  /** Width of each word. */
  words: number[];
  space: number;
  lineHeight: number;
  above: Block[];
  below: Block[];
  /** Width inside the outline at a height, measured from the oval's centre. */
  widthAt: (y: number) => number;
  /** Height of the oval. */
  height: number;
  /** Share of that height to fill at most. */
  fillHeight?: number;
}

export interface Shape {
  /** Number of words in each line. */
  lines: number[];
  /** 1 is the size set in the CSS. More where the text would leave much of the oval empty, less where it is too long. */
  scale: number;
}

/** Best line breaks for the wanted widths, or null if the words do not fit into the room. */
export function breakLines(
  words: number[],
  space: number,
  wanted: number[],
  room: number[],
): { lines: number[]; cost: number } | null {
  const n = wanted.length;
  const count = words.length;
  const widest = Math.max(...wanted);
  // best[i] is the cheapest way to have set the first i words in the lines so far.
  let best: number[] = [0, ...Array<number>(count).fill(Infinity)];
  const from: number[][] = [];
  for (let line = 0; line < n; line++) {
    const next = Array<number>(count + 1).fill(Infinity);
    const back = Array<number>(count + 1).fill(0);
    for (let start = 0; start < count; start++) {
      if (best[start] === Infinity) continue;
      let width = -space;
      for (let end = start + 1; end <= count; end++) {
        width += space + words[end - 1]!;
        if (width > room[line]!) break;
        const off = (width - wanted[line]!) / widest;
        // A word on its own reads as a leftover.
        const alone = end - start === 1 && count > n ? 0.12 : 0;
        // So does a very short first or last line.
        const stub = (line === 0 || line === n - 1) && n > 2 && width < widest * 0.42 ? 0.1 : 0;
        const cost = best[start]! + off * off + alone + stub;
        if (cost < next[end]!) {
          next[end] = cost;
          back[end] = start;
        }
      }
    }
    from.push(back);
    best = next;
  }
  if (best[count] === Infinity) return null;
  const lines: number[] = [];
  for (let line = n - 1, end = count; line >= 0; line--) {
    const start = from[line]![end]!;
    lines.unshift(end - start);
    end = start;
  }
  return { lines, cost: best[count]! / n };
}

/** The text at one size: tries every number of lines and keeps the one that looks most like the oval. */
export function shapeAt(input: TextInput, scale: number): { lines: number[]; cost: number } | null {
  const { words, space, lineHeight, above, below } = input;
  // Shrinking the text is the same as enlarging the oval around it.
  const widthAt = (y: number) => input.widthAt(y * scale) / scale;
  const ovalWidth = widthAt(0);
  const ovalHeight = input.height / scale;
  const sum = (blocks: Block[]) => blocks.reduce((h, b) => h + b.height, 0);
  const head = sum(above);
  const total = words.reduce((w, word) => w + word, 0) + space * (words.length - 1);
  const letters = lineHeight * 0.28; // half the height of the letters

  let found: { lines: number[]; cost: number } | null = null;
  for (let n = 1; n <= words.length; n++) {
    const tall = head + n * lineHeight + sum(below);
    if (tall > ovalHeight * (input.fillHeight ?? FILL_HEIGHT)) break;
    const top = -tall / 2;

    const inside = (blocks: Block[], y: number) =>
      blocks.every((b) => {
        const fits = b.width <= Math.min(widthAt(y), widthAt(y + b.height)) * 0.96;
        y += b.height;
        return b.width === 0 || fits;
      });
    if (!inside(above, top) || !inside(below, top + head + n * lineHeight)) continue;

    const centres = Array.from({ length: n }, (_, i) => top + head + (i + 0.5) * lineHeight);
    const room = centres.map((y) => Math.min(widthAt(y - letters), widthAt(y + letters)) * FILL);

    if (room.reduce((a, b) => a + b, 0) < total - space * (n - 1)) continue;

    // The widest line sits between the middle of the oval and the middle of the text.
    const middle = (centres[0]! + centres[n - 1]!) / 4;
    const far = Math.max(centres[n - 1]! - middle, middle - centres[0]!);
    const ends = Math.max(ENDS, 0.82 - 0.04 * n); // a few lines cannot taper as far
    const bend = far > 0 ? (1 - ends * ends) / (far * far) : 0;
    const lens = centres.map((y) => Math.sqrt(1 - (y - middle) ** 2 * bend));
    const widest = (total - space * (n - 1)) / lens.reduce((a, b) => a + b, 0);
    const shape = breakLines(words, space, lens.map((l) => l * widest), room);
    if (!shape) continue;

    // A line shorter than both its neighbours dents the outline.
    let at = 0;
    const widths = shape.lines.map((count) => {
      const line = words.slice(at, (at += count));
      return (line.reduce((w, word) => w + word, 0) + space * (count - 1)) / widest;
    });
    const dents = widths.reduce(
      (all, w, i) => all + Math.max(0, Math.min(widths[i - 1] ?? 0, widths[i + 1] ?? 0) - w) ** 2,
      0,
    );

    // The whole block should have the proportions of the oval.
    const proportion = Math.log(widest / ovalWidth / (tall / ovalHeight));
    const cost = shape.cost + dents / n + 0.03 * proportion * proportion;
    if (!found || cost < found.cost) found = { lines: shape.lines, cost };
  }
  return found;
}

/** Shapes a text at the best size up to `largest`. It gets smaller than 1 only when nothing fits at 1, or `largest` is less. */
export function shapeText(input: TextInput, largest = 1): Shape | null {
  let found: Shape | null = null;
  let lowest = Infinity;
  let top = 0; // the largest size that fits
  const start = Math.round((largest - 1) * 50);
  const full = Math.min(0, start);
  for (let step = start; step >= full; step--) {
    const scale = 1 + step * 0.02;
    if (top && EMPTY * (top - scale) >= lowest) break;
    const shape = shapeAt(input, scale);
    if (!shape) continue;
    top ||= scale;
    const cost = shape.cost + EMPTY * (top - scale);
    if (cost < lowest) {
      lowest = cost;
      found = { lines: shape.lines, scale };
    }
  }
  for (let step = 1 - full; !found && step <= Math.round((1 - SMALLEST) * 50); step++) {
    const scale = 1 - step * 0.02;
    const shape = shapeAt(input, scale);
    if (shape) found = { lines: shape.lines, scale };
  }
  return found;
}

/**
 * How far texts may grow in a window. The type size is made for normal, wide desktop windows and
 * fills the oval there. Phones, tablets and narrow windows have more height to fill.
 */
export function growthLimit(view: { width: number; height: number }): number {
  if (view.width <= 900) return LARGEST;
  const upright = (1.4 - view.width / view.height) / 0.3;
  const narrow = (1240 - view.width) / 200;
  return 1 + (LARGEST - 1) * Math.max(0, Math.min(1, Math.max(upright, narrow)));
}

/** Width of the oval at a height above or below its centre, in CSS pixels. */
export function chord(oval: Geometry, y: number): number {
  const at = Math.abs(y) / oval.unit;
  if (bodyDistance(oval, 0, at) >= 0) return 0;
  let lo = 0;
  let hi = 3;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (bodyDistance(oval, mid, at) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * oval.unit;
}

interface Word {
  text: string;
  width: number;
}

/** The words of a paragraph with their widths, whatever lines they are in now. */
export function wordsOf(paragraph: HTMLElement): Word[] {
  const words: Word[] = [];
  const range = document.createRange();
  paragraph.childNodes.forEach((node) => {
    for (const match of (node.nodeType === Node.TEXT_NODE ? node.nodeValue ?? '' : '').matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      words.push({ text: match[0], width: range.getBoundingClientRect().width });
    }
  });
  return words;
}

/** Width of the gap between two words, measured on the first two that share a line. */
export function spaceOf(paragraph: HTMLElement, words: Word[], full: number): number {
  const range = document.createRange();
  for (const node of Array.from(paragraph.childNodes)) {
    const pair = /^\s*(\S+)\s+(\S+)/.exec(node.nodeType === Node.TEXT_NODE ? node.nodeValue ?? '' : '');
    if (!pair) continue;
    range.setStart(node, pair[0].indexOf(pair[1]!));
    range.setEnd(node, pair[0].length);
    const width = (text: string) => words.find((w) => w.text === text)?.width ?? 0;
    return Math.max(0, range.getBoundingClientRect().width / full - width(pair[1]!) - width(pair[2]!));
  }
  return 0;
}

/**
 * Breaks the lines of all sections and puts each text in the middle of the oval.
 * The section with the photo is laid out in `photo-text.ts`.
 */
export function shapeTexts(): void {
  const bubble = document.querySelector<HTMLElement>('.wave-bubble-container');
  if (!bubble) return;
  const box = bubble.getBoundingClientRect();
  const view = { width: window.innerWidth, height: window.innerHeight };
  const phone = document.body.classList.contains('is-mobile');
  const oval = ovalGeometry(box, view, phone);
  let pole = 0;
  while (chord(oval, pole) > 0) pole += 2;

  const all = Array.from(bubble.querySelectorAll<HTMLElement>('.content-section')).flatMap((section) => {
    const content = section.querySelector<HTMLElement>('.bio-content');
    const paragraph = section.querySelector<HTMLElement>('.bio-paragraph');
    const title = section.querySelector<HTMLElement>('.name-container');
    return content && paragraph && title ? [{ section, content, paragraph, title }] : [];
  });
  const texts = all.filter((t) => !t.content.querySelector('.profile-image'));
  texts.forEach((t) => t.paragraph.classList.add('is-shaped'));

  // All reading first, then all writing, so the browser lays the page out once for each.
  const inputs = texts.map(({ section, content, paragraph, title }) => {
    // Undo the depth effect that phones put on sections that are not in view, and any earlier shrinking.
    const zoom = section.getBoundingClientRect().width / section.offsetWidth || 1;
    const full = zoom * (Number(getComputedStyle(content).getPropertyValue('--fit')) || 1);
    const size = (r: DOMRect) => ({ left: r.left / full, top: r.top / full, bottom: r.bottom / full, width: r.width / full, height: r.height / full });
    const style = getComputedStyle(paragraph);
    const fontSize = parseFloat(style.fontSize);
    const words = wordsOf(paragraph).map((w) => ({ ...w, width: w.width / full }));

    const p = size(paragraph.getBoundingClientRect());
    const t = size(title.getBoundingClientRect());
    const letters = size((title.querySelector('.animated-gradient') ?? title).getBoundingClientRect());
    const links = content.querySelector('.social-links');
    const above: Block[] = [];
    // The "Hi" hangs over the left end of the name and must not touch the outline either.
    const badge = content.querySelector('.hi-svg-container')?.getBoundingClientRect();
    const overhang = badge ? Math.max(0, letters.left - badge.left / full) : 0;
    above.push({ height: t.height, width: letters.width + 2 * overhang }, { height: p.top - t.bottom, width: 0 });
    const below: Block[] = [];
    if (links) {
      const r = size(links.getBoundingClientRect());
      const row = size((links.firstElementChild ?? links).getBoundingClientRect());
      below.push({ height: r.top - p.bottom, width: 0 }, { height: r.height, width: row.width });
    }
    const input: TextInput = {
      words: words.map((w) => w.width),
      space: spaceOf(paragraph, words, full),
      lineHeight: parseFloat(style.lineHeight) || fontSize * 1.4,
      above,
      below,
      widthAt: (y) => Math.min(chord(oval, y), section.offsetWidth),
      height: pole * 2,
    };
    return { input, words };
  });

  // Every text may fill the oval, but a short one does not get much larger than a long one.
  const limit = growthLimit(view);
  const first = inputs.map(({ input }) => shapeText(input, limit));
  const smallest = Math.min(...first.flatMap((shape) => (shape ? [shape.scale] : [])));
  const alike = Math.min(limit, phone ? Math.max(1, smallest * ALIKE_PHONE) : smallest * ALIKE_DESKTOP);
  const shapes = inputs.map(({ input, words }, i) => {
    const shape = first[i]!;
    return { shape: shape && shape.scale > alike + 0.001 ? shapeText(input, alike) : shape, words };
  });

  shapes.forEach(({ shape, words }, i) => {
    const { content, paragraph } = texts[i]!;
    if (!shape) {
      // Too small a window for any shape: let the browser wrap the text, and `fitText` keep it inside.
      paragraph.classList.remove('is-shaped');
      paragraph.textContent = words.map((w) => w.text).join(' ');
      content.style.removeProperty('--fit');
      return;
    }
    if (shape.scale !== 1) content.style.setProperty('--fit', shape.scale.toFixed(2));
    else content.style.removeProperty('--fit');
    let at = 0;
    const lines = shape.lines.map((n) => words.slice(at, (at += n)).map((w) => w.text).join(' '));
    // Left alone when nothing changed, so that a selection survives.
    const now = Array.from(paragraph.childNodes, (node) => node.nodeValue?.trim()).filter(Boolean);
    if (now.join('\n') === lines.join('\n')) return;
    paragraph.replaceChildren(
      ...lines.flatMap((line, k) => (k < lines.length - 1 ? [`${line} `, document.createElement('br')] : [line])),
    );
  });

  const moves = texts.map(({ section, content, paragraph, title }) => {
    const s = section.getBoundingClientRect();
    const first = title.getBoundingClientRect().top;
    const last = (content.querySelector('.social-links') ?? paragraph).getBoundingClientRect().bottom;
    const zoom = s.height / section.offsetHeight || 1;
    const before = parseFloat(content.style.translate.split(' ')[1] ?? '0') || 0;
    return before + (s.top + s.height / 2 - (first + last) / 2) / zoom;
  });
  moves.forEach((y, i) => (texts[i]!.content.style.translate = `0px ${y.toFixed(1)}px`));
}
