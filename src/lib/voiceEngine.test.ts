import assert from 'node:assert/strict';
import test from 'node:test';
import {latexToSpeechText} from './voiceEngine';

test('latexToSpeechText converts fractions, roots, Greek letters and exponents cleanly', () => {
  const input =
    '### Formula\nThe electric field is $$E = \\frac{1}{4\\pi\\epsilon_0}\\frac{q}{r^2}$$ and $v = \\sqrt{2gh}$ with $\\theta = 30^\\circ$.';
  const out = latexToSpeechText(input);
  assert.ok(out.includes('1 over 4 pi epsilon 0'), `Expected fraction & symbols, got: ${out}`);
  assert.ok(out.includes('q over r squared'), `Expected squared exponent, got: ${out}`);
  assert.ok(out.includes('square root of 2gh'), `Expected square root, got: ${out}`);
  assert.ok(out.includes('theta = 30 degrees'), `Expected degrees, got: ${out}`);
  assert.ok(!out.includes('$$') && !out.includes('\\frac'), 'No raw LaTeX delimiters left');
});

test('latexToSpeechText strips inline SVG diagrams and action tags completely', () => {
  const input = [
    'Great question! [[ACTION:navigate:mock]]',
    '```svg',
    '<svg viewBox="0 0 360 180"><circle cx="90" cy="90" r="40" /></svg>',
    '```',
    '**Final Answer:** $F = m a$.',
  ].join('\n');
  const out = latexToSpeechText(input);
  assert.ok(!out.includes('viewBox'), 'SVG markup must be stripped before voice playback');
  assert.ok(!out.includes('ACTION:'), 'Action tags must be stripped before voice playback');
  assert.ok(out.includes('Great question!'), 'Spoken prose preserved');
  assert.ok(out.includes('Final Answer: F = m a.'), 'Bold and math prose preserved');
});

test('latexToSpeechText handles empty or whitespace-only inputs safely', () => {
  assert.equal(latexToSpeechText(''), '');
  assert.equal(latexToSpeechText('   \n  '), '');
});
