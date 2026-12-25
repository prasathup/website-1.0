import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const indexSource = readFileSync(
  resolve(import.meta.dirname, '../src/pages/index.astro'),
  'utf8',
);

describe('home "What now?" social links', () => {
  it('re-enables pointer events on the icons while section 6 is active', () => {
    // .content-section is pointer-events:none and desktop never flips it in
    // tick(), so without this rule the icons are click-through on desktop.
    expect(indexSource).toMatch(
      /\.wave-bubble-container\[data-active="6"\]\s+#section-6\s+\.social-links\s+a\s*\{[\s\S]*?pointer-events:\s*auto/,
    );
  });
});
