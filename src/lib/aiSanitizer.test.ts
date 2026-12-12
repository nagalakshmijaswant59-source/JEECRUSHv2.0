import assert from 'node:assert/strict';
import test from 'node:test';
import {sanitizeAiAnswer} from './aiSanitizer';

test('sanitizeAiAnswer removes all creator name phrasings from AI answers', () => {
  const sample1 =
    'Welcome to JEE CRUSH ♥️ by Jaswant P! Let us solve $F = ma$ step-by-step.';
  const out1 = sanitizeAiAnswer(sample1);
  assert.equal(/jaswant/i.test(out1), false);
  assert.equal(out1.includes('$F = ma$'), true);

  const sample2 =
    'Here is your answer from JEE CRUSH by P Jaswant (12th STD). Therefore $v = 10\\,\\text{m/s}$.';
  const out2 = sanitizeAiAnswer(sample2);
  assert.equal(/jaswant/i.test(out2), false);
  assert.equal(out2.includes('$v = 10\\,\\text{m/s}$'), true);

  const sample3 = 'Created by Jaswant P — Use Kirchhoff loop law.';
  const out3 = sanitizeAiAnswer(sample3);
  assert.equal(/jaswant/i.test(out3), false);
  assert.equal(out3.includes('Kirchhoff loop law'), true);
});

test('sanitizeAiAnswer preserves clean LaTeX and SVG diagrams untouched', () => {
  const clean =
    '### Step 1\nUse $\\Delta U = nC_V\\Delta T$.\n```svg\n<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="20"/></svg>\n```';
  assert.equal(sanitizeAiAnswer(clean), clean);
});
