/**
 * Lays out the photo and the text of "Becoming" as one group inside the oval, in every window.
 * A wide oval gets the photo beside the text, a tall one gets it above. The text aims for the
 * size of the other texts on the page and the photo for a fixed share of the oval; when both do
 * not fit, each gives way a little. The group is then centred in the oval.
 *
 * Runs together with `oval-text.ts`, never while scrolling.
 */
import { ovalGeometry } from './oval';
import { breakLines, chord, shapeAt, spaceOf, wordsOf } from './oval-text';

/** Height of the photo as a share of the oval's height. */
const PHOTO_BESIDE = 0.61;
const PHOTO_ABOVE = 0.38;
/** Tallest photo beside the text in normal desktop windows, in CSS pixels. */
const PHOTO_TALLEST = 391;
/** How far text and photo may fall below what they aim for. */
const SMALLEST_TEXT = 0.5;
const SMALLEST_PHOTO = 0.6;
/** Share of the half width that lines may fill. */
const FILL = 0.9;
/** The photo fades out towards its corners, so they may cross the outline: it is checked at this share of its height. */
const PHOTO_CORNER = 0.38;

export interface PairInput {
  /** Widths of the words and of a space, the line height and the title, all for letters of 1 pixel. */
  words: number[];
  space: number;
  lineHeight: number;
  title: { width: number; height: number };
  /** Height of the photo divided by its width. */
  photoRatio: number;
  /** Letter size to aim for. */
  letters: number;
  /** Tallest photo beside the text. */
  photoTallest: number;
  widthAt: (y: number) => number;
  height: number;
}

export interface Pair {
  beside: boolean;
  lines: number[];
  letters: number;
  photoHeight: number;
  gap: number;
  /** Middle of the group, to the right of the oval's centre. */
  x: number;
}

type Candidate = Pair & { cost: number };

/** Photo at the left, text at the right, at one size of each. */
function besideAt(input: PairInput, letters: number, photoHeight: number): Candidate | null {
  const right = (y: number) => (input.widthAt(y) / 2) * FILL;
  const words = input.words.map((w) => w * letters);
  const space = input.space * letters;
  const lineHeight = input.lineHeight * letters;
  const title = { width: input.title.width * letters, height: input.title.height * letters };
  const gap = input.widthAt(0) * 0.02 + letters * 0.4;
  const photoWidth = photoHeight / input.photoRatio;
  const photoLeft = -(input.widthAt(photoHeight * PHOTO_CORNER) / 2) * 0.97;
  const inner = photoLeft + photoWidth + gap;
  const region = right(0) - inner;
  if (region <= 0) return null;
  const axis = inner + region / 2;
  const total = words.reduce((a, b) => a + b, 0) + space * (words.length - 1);
  const half = lineHeight * 0.28;

  let found: Candidate | null = null;
  for (let n = 2; n <= words.length; n++) {
    const tall = title.height + n * lineHeight;
    if (tall > photoHeight) break;
    const centres = Array.from({ length: n }, (_, i) => -tall / 2 + title.height + (i + 0.5) * lineHeight);
    const edge = (y: number) => Math.min(right(y - half), right(y + half));
    const titleEdge = right(-tall / 2 + title.height * 0.2);
    const room = centres.map((y) => 2 * Math.min(axis - inner, edge(y) - axis));
    if (title.width / 2 > Math.min(axis - inner, titleEdge - axis)) continue;
    if (room.reduce((a, b) => a + Math.max(0, b), 0) < total - space * (n - 1)) continue;

    const middle = (n - 1) / 2;
    const ends = Math.max(0.6, 0.85 - 0.04 * n);
    const lens = centres.map((_, i) => Math.sqrt(1 - ((i - middle) / Math.max(1, middle)) ** 2 * (1 - ends * ends)));
    const widest = (total - space * (n - 1)) / lens.reduce((a, b) => a + b, 0);
    const broken = breakLines(words, space, lens.map((l) => l * widest), room);
    if (!broken) continue;

    let at = 0;
    const widths = broken.lines.map(
      (count) => words.slice(at, (at += count)).reduce((a, b) => a + b, 0) + space * (count - 1),
    );
    const width = Math.max(title.width, ...widths);
    // Text next to the photo, then the room that is left goes to both sides equally.
    const textAxis = inner + width / 2;
    const left = Math.min(
      titleEdge - textAxis - title.width / 2,
      ...centres.map((y, i) => edge(y) - textAxis - widths[i]! / 2),
    );
    const proportion = Math.log(width / region / (tall / (photoHeight * 0.8)));
    const cost = broken.cost + 0.03 * proportion * proportion;
    if (found && cost >= found.cost) continue;
    const x = photoLeft + (photoWidth + gap + width) / 2 + Math.max(0, left) / 2;
    found = { beside: true, lines: broken.lines, letters, photoHeight, gap, x, cost };
  }
  return found;
}

/** Photo on top, text below, at one size of each. */
function aboveAt(input: PairInput, letters: number, photoHeight: number): Candidate | null {
  const gap = letters * 0.35;
  const shape = shapeAt(
    {
      words: input.words,
      space: input.space,
      lineHeight: input.lineHeight,
      above: [
        { height: photoHeight / letters, width: (photoHeight / input.photoRatio / letters) * 0.7 },
        { height: gap / letters, width: 0 },
        input.title,
      ],
      below: [],
      widthAt: input.widthAt,
      height: input.height,
      fillHeight: 0.9,
    },
    letters,
  );
  return shape && { beside: false, lines: shape.lines, letters, photoHeight, gap, x: 0, cost: shape.cost };
}

/** The best sizes and line breaks for photo and text together, or null if the window is too small for any. */
export function layOutPair(input: PairInput): Pair | null {
  const beside = input.widthAt(0) > input.height;
  const photo = beside ? Math.min(input.height * PHOTO_BESIDE, input.photoTallest) : input.height * PHOTO_ABOVE;
  let found: Candidate | null = null;
  for (let text = 1; text >= SMALLEST_TEXT; text -= 0.025) {
    const small = -Math.log(text);
    if (found && small >= found.cost) break;
    for (let share = 1; share >= SMALLEST_PHOTO; share -= 0.05) {
      const given = small - 0.5 * Math.log(share);
      if (found && given >= found.cost) break;
      const at = (beside ? besideAt : aboveAt)(input, input.letters * text, photo * share);
      if (at && (!found || given + at.cost < found.cost)) found = { ...at, cost: given + at.cost };
    }
  }
  return found;
}

/**
 * Lays out the section with the photo. `growth` is how far texts may grow in this window.
 * The other texts have to be shaped first, because this one takes its letter size from them.
 */
export function layOutPhoto(growth: number): void {
  const bubble = document.querySelector<HTMLElement>('.wave-bubble-container');
  const content = bubble?.querySelector<HTMLImageElement>('.profile-image')?.closest<HTMLElement>('.bio-content');
  const section = content?.closest<HTMLElement>('.content-section');
  if (!bubble || !content || !section) return;
  const photo = content.querySelector<HTMLImageElement>('.profile-image')!;
  const paragraph = content.querySelector<HTMLElement>('.bio-paragraph')!;
  const text = content.querySelector<HTMLElement>('.text-content')!;
  const name = content.querySelector<HTMLElement>('.name-container')!;
  const heading = content.querySelector<HTMLElement>('.name-title')!;

  // The other texts, as they are now on the page.
  const others = Array.from(bubble.querySelectorAll<HTMLElement>('.bio-paragraph.is-shaped')).map((el) => {
    const parent = el.closest<HTMLElement>('.bio-content')!;
    const style = getComputedStyle(el);
    const size = parseFloat(style.fontSize);
    return {
      letters: size * (Number(parent.style.getPropertyValue('--fit')) || 1),
      lineHeight: parseFloat(style.lineHeight) / size || 1.5,
      title: parseFloat(getComputedStyle(parent.querySelector('.name-title')!).fontSize) / size,
    };
  });
  const like = others.reduce<(typeof others)[number] | null>((a, b) => (a && a.letters <= b.letters ? a : b), null);

  // Always measured from the plain page, so the result does not depend on the window before.
  content.classList.remove('is-paired');
  ['--fit', 'translate'].forEach((name) => content.style.removeProperty(name));
  const words = wordsOf(paragraph);
  if (!like || !words.length) return;

  const zoom = section.getBoundingClientRect().width / section.offsetWidth || 1;
  const size = parseFloat(getComputedStyle(paragraph).fontSize);
  const headingSize = parseFloat(getComputedStyle(heading).fontSize);
  const letters = heading.querySelector('.animated-gradient') ?? heading;
  const space = spaceOf(paragraph, words.map((w) => ({ ...w, width: w.width / zoom })), zoom);
  const oval = ovalGeometry(
    bubble.getBoundingClientRect(),
    { width: window.innerWidth, height: window.innerHeight },
    document.body.classList.contains('is-mobile'),
  );
  // Looked up many times below.
  const half: number[] = [];
  for (let y = 0; y === 0 || half[y - 1]! > 0; y++) half.push(chord(oval, y * 2));
  const pair = layOutPair({
    words: words.map((w) => w.width / zoom / size),
    space: space / size,
    lineHeight: like.lineHeight,
    title: {
      width: (letters.getBoundingClientRect().width / zoom / headingSize) * like.title,
      height: (name.offsetHeight / headingSize) * like.title + 0.3,
    },
    photoRatio: Number(photo.getAttribute('height')) / Number(photo.getAttribute('width')) || 1.86,
    letters: like.letters,
    photoTallest: PHOTO_TALLEST * growth,
    widthAt: (y) => half[Math.round(Math.abs(y) / 2)] ?? 0,
    height: (half.length - 1) * 4,
  });
  if (!pair) {
    paragraph.textContent = words.map((w) => w.text).join(' ');
    return;
  }

  const set = (name: string, value: number) => content.style.setProperty(name, `${value.toFixed(2)}px`);
  set('--photo-height', pair.photoHeight);
  set('--letters', pair.letters);
  set('--line', pair.letters * like.lineHeight);
  set('--heading', pair.letters * like.title);
  set('--pair-gap', pair.gap);
  content.style.setProperty('--direction', pair.beside ? 'row' : 'column');
  content.classList.add('is-paired');
  let at = 0;
  const lines = pair.lines.map((n) => words.slice(at, (at += n)).map((w) => w.text).join(' '));
  const now = Array.from(paragraph.childNodes, (node) => node.nodeValue?.trim()).filter(Boolean);
  // Left alone when nothing changed, so that a selection survives.
  if (now.join('\n') !== lines.join('\n')) {
    paragraph.replaceChildren(
      ...lines.flatMap((line, k) => (k < lines.length - 1 ? [`${line} `, document.createElement('br')] : [line])),
    );
  }

  const s = section.getBoundingClientRect();
  const p = photo.getBoundingClientRect();
  const t = text.getBoundingClientRect();
  const x = pair.x + (s.left + s.width / 2 - (Math.min(p.left, t.left) + Math.max(p.right, t.right)) / 2) / zoom;
  const y = (s.top + s.height / 2 - (Math.min(p.top, t.top) + Math.max(p.bottom, t.bottom)) / 2) / zoom;
  content.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
}
