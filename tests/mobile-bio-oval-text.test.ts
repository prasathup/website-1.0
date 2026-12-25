import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const indexPath = resolve(import.meta.dirname, '../src/pages/index.astro');
const layoutPath = resolve(import.meta.dirname, '../src/layouts/Layout.astro');
const sketchPath = resolve(import.meta.dirname, '../src/components/EndosomeSketchWebGPU.astro');
const source = readFileSync(indexPath, 'utf8');
const layoutSource = readFileSync(layoutPath, 'utf8');
const sketchSource = readFileSync(sketchPath, 'utf8');
const markupEnd = source.indexOf('</Layout>');
const markup = markupEnd === -1 ? source : source.slice(0, markupEnd);

describe('home text markup contract', () => {
  it('shapes every text by measurement, on every screen', () => {
    expect(markup).not.toContain('oval-carve');
    expect(source).not.toContain('shape-outside');
    expect(source).toContain("from '../lib/oval-text'");
    expect(source).toMatch(/shapeTexts\(\);\s*layOutPhoto\(growthLimit\([^;]*\);\s*fitText\(\);/);
    // A width rule for narrow windows must not win over it: long lines would hang out to the right.
    expect(source).toMatch(/\.bio-paragraph\.is-shaped:not\(#_\)\s*\{[^}]*max-width:\s*none !important[^}]*white-space:\s*nowrap/);
  });

  it('does not cut off text that is taller than the bubble box', () => {
    const rule = source.slice(source.indexOf('.content-section {'), source.indexOf('Lens opacity/transform are owned by JS'));
    expect(rule).toMatch(/contain:\s*layout style;/);
  });

  it('keeps the desktop title in the system typeface of the current look', () => {
    expect(source).toMatch(/body\.is-desktop\s+\.name-title\s*\{\s*font-size:\s*2rem/);
    expect(source).toMatch(/body\.is-desktop\s+\.name-title\s*\{[\s\S]*?SF Mono/);
  });

  it('couples mobile charcoal stroke to the bubble layout box (not bare 100vh)', () => {
    // iOS: 100vh (large viewport) ≠ innerHeight/dvh → stroke CSS box stretches and
    // drifts below bubble-centered text. Sketch must fill the layout viewport only.
    const sketchCss = sketchSource.slice(
      sketchSource.indexOf('.endosome-sketch'),
      sketchSource.indexOf('#endosome-canvas'),
    );
    expect(sketchCss).toMatch(/inset:\s*0/);
    expect(sketchCss).not.toMatch(/height:\s*100vh/);
    expect(sketchCss).not.toMatch(/width:\s*100vw/);

    // Mobile shader must track content_pos (bubble center), not ignore it.
    expect(sketchSource).toMatch(/MOBILE:\s*Track bubble\/content position/);
    expect(sketchSource).not.toMatch(/Mobile: p stays centered at \(0,0\) - no offset applied/);

  });

  it('keeps mobile-detect inside Layout <body> (never after </Layout>/</html>)', () => {
    // Scripts after </Layout> are emitted after </html>. Without is-mobile,
    // .content-wrapper never becomes the scroller and the oval is sized for a desktop —
    // broken scroll + wrong text shape on phones (worse with CF challenge inject).
    const bodyOpen = layoutSource.indexOf('<body');
    const bodyClose = layoutSource.lastIndexOf('</body>');
    const mobileDetect = layoutSource.indexOf('ROBUST MOBILE DETECTION');
    expect(mobileDetect, 'mobile detect must live in Layout.astro').toBeGreaterThan(-1);
    expect(mobileDetect).toBeGreaterThan(bodyOpen);
    expect(mobileDetect).toBeLessThan(bodyClose);
    expect(source).not.toContain('ROBUST MOBILE DETECTION');
  });

  it('keeps home lens module inside Layout so Astro does not emit it after </html>', () => {
    const layoutClose = source.indexOf('</Layout>');
    const lensImport = source.indexOf("from '../lib/endosome-lens-scroll'");
    expect(layoutClose).toBeGreaterThan(-1);
    expect(lensImport).toBeGreaterThan(-1);
    expect(lensImport).toBeLessThan(layoutClose);
  });
});
