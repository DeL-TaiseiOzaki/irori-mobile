import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { drawMath } from '../src/core/math';
import * as mobile from '../src/core/reply-math';

test('TeX becomes a drawing with its size and its place on the baseline', () => {
  const x = drawMath('x', false)!;
  assert.match(x.svg, /^<svg xmlns="[^"]+" viewBox="[-\d. ]+">.*<path .*<\/svg>$/);
  assert.ok(x.width > 0.4 && x.width < 0.8, `${x.width}`);
  assert.ok(Math.abs(x.depth) < 0.05, `${x.depth}`);
  const fraction = drawMath('\\dfrac{a}{b}', false)!;
  assert.ok(fraction.height > 1 && fraction.depth > 0.5);
  // One set apart gives its signs the room they need.
  assert.ok(drawMath('\\sum_{i=1}^n', true)!.height > drawMath('\\sum_{i=1}^n', false)!.height);
  assert.equal(drawMath('x', false), x);
});

test('what replies write is drawn: environments, Japanese, chemistry, KaTeX’s own names', () => {
  for (const tex of [
    '\\begin{aligned} a &= b \\\\ &= c \\end{aligned}',
    '\\begin{align} a &= b \\tag{1} \\\\ c &= d \\end{align}',
    '\\begin{pmatrix} 1 & 0 \\\\ 0 & 1 \\end{pmatrix}',
    '\\begin{cases} 1 & x > 0 \\\\ 0 & \\text{それ以外} \\end{cases}',
    '\\left\\{ \\begin{matrix} 1\\\\2\\\\3\\\\4\\\\5 \\end{matrix} \\right.',
    '\\underbrace{a + b}_{\\text{和}} \\xrightarrow{f} \\mathbb{R}',
    '\\ce{2H2 + O2 -> 2H2O}',
    '\\bm{w} \\in \\R^d, \\argmax_\\theta \\mathcal{L}',
    '\\color{red}{x} \\cancel{y} \\boxed{z}',
  ]) {
    const drawing = drawMath(tex, true);
    assert.ok(drawing, tex);
    // Only shapes react-native-svg draws, and every number a number.
    assert.doesNotMatch(drawing.svg, /NaN|undefined|<svg.*<svg|<style|style=|href=|data-/, tex);
  }
});

test('what cannot be read is no drawing, and one formula’s commands stay its own', () => {
  for (const tex of ['\\frac{1}{', '\\nosuch{x}', '\\href{https://example.com}{x}', '\\require{x}'])
    assert.equal(drawMath(tex, false), undefined, tex);
  assert.ok(drawMath('\\newcommand{\\mine}{y} \\mine', false));
  assert.equal(drawMath('\\mine', false), undefined);
  assert.ok(drawMath('\\def\\frac{z} \\frac', false));
  assert.ok(drawMath('\\frac{1}{2}', false)!.height > 0.8);
});

const desktopModule = '../../irori/src/domain/reply-math.ts';
test(
  'the app and the desktop find the same formulas',
  // Desktops from before 0.3.92 have no such module.
  { skip: !existsSync(new URL(desktopModule, `file://${__filename}`)) },
  async () => {
    const desktop = (await import(desktopModule)) as typeof mobile;
    for (const text of [
      'Let $x$ and \\(y\\).\n\n$$\na\n$$\n\n\\[b\\]',
      '> $$\n> a\n> $$\n\n- $1$\n- `$x$`\n\n```\n$x$\n```',
      'It costs $5 and $10, in $HOME/$USER; \\$x\\$',
      '| $|x|$ | $$y$$ |',
      'So\n\n\\[\na = b',
    ])
      for (const live of [false, true])
        assert.deepEqual(mobile.takeMath(text, live), desktop.takeMath(text, live), text);
  },
);
