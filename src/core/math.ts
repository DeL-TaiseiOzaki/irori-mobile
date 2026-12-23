/*
 * Formulas as drawings, kept so that a line drawn again costs nothing. MathJax
 * is large, so it is loaded when the first formula shows rather than with the app.
 */

export interface Drawing {
  /** An SVG document whose strokes are in `currentColor`. */
  svg: string;
  /** Sizes in em. The document reaches `drawingMargin` past them on every side. */
  width: number;
  /** Above the text's baseline. */
  height: number;
  /** Below it. */
  depth: number;
}

/** Room, in em, for strokes that reach out of the box TeX gives a formula. */
export const drawingMargin = 0.1;

const limit = 400;
const kept = new Map<string, Drawing | undefined>();

/** `tex` drawn, or undefined when it cannot be read as TeX: its source shows instead. */
export function drawMath(tex: string, display: boolean): Drawing | undefined {
  const key = `${display ? 'd' : 'i'}${tex}`;
  let drawing = kept.get(key);
  if (kept.has(key)) kept.delete(key);
  else {
    try {
      const { draw } = require('./mathjax') as typeof import('./mathjax');
      drawing = draw(tex, display);
    } catch {
      drawing = undefined;
    }
  }
  kept.set(key, drawing);
  if (kept.size > limit) kept.delete(kept.keys().next().value!);
  return drawing;
}
