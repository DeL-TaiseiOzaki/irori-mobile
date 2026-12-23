import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor';
import type { LiteElement } from 'mathjax-full/js/adaptors/lite/Element';
import type { LiteText } from 'mathjax-full/js/adaptors/lite/Text';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html';
import { TeX } from 'mathjax-full/js/input/tex';
import { mathjax } from 'mathjax-full/js/mathjax';
import { SVG } from 'mathjax-full/js/output/svg';
import { drawingMargin, type Drawing } from './math';
import 'mathjax-full/js/input/tex/ams/AmsConfiguration';
import 'mathjax-full/js/input/tex/base/BaseConfiguration';
import 'mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration';
import 'mathjax-full/js/input/tex/braket/BraketConfiguration';
import 'mathjax-full/js/input/tex/cancel/CancelConfiguration';
import 'mathjax-full/js/input/tex/centernot/CenternotConfiguration';
import 'mathjax-full/js/input/tex/color/ColorConfiguration';
import 'mathjax-full/js/input/tex/configmacros/ConfigMacrosConfiguration';
import 'mathjax-full/js/input/tex/gensymb/GensymbConfiguration';
import 'mathjax-full/js/input/tex/mathtools/MathtoolsConfiguration';
import 'mathjax-full/js/input/tex/mhchem/MhchemConfiguration';
import 'mathjax-full/js/input/tex/newcommand/NewcommandConfiguration';
import 'mathjax-full/js/input/tex/textmacros/TextMacrosConfiguration';
import 'mathjax-full/js/input/tex/upgreek/UpgreekConfiguration';

/*
 * TeX drawn as SVG by MathJax, without a DOM: the app has no web view, and
 * react-native-svg draws what comes out. Loaded through math.ts, once a reply
 * first holds a formula. Only packages that act on the formula itself are here:
 * nothing opens a link, loads code or styles what is outside it.
 */

const packages = [
  'base',
  'ams',
  'boldsymbol',
  'braket',
  'cancel',
  'centernot',
  'color',
  'configmacros',
  'gensymb',
  'mathtools',
  'mhchem',
  'newcommand',
  'textmacros',
  'upgreek',
];

/** Commands the desktop's KaTeX knows and MathJax does not. */
const macros = {
  bm: ['\\boldsymbol{#1}', 1],
  R: '\\mathbb{R}',
  N: '\\mathbb{N}',
  Z: '\\mathbb{Z}',
  Reals: '\\mathbb{R}',
  reals: '\\mathbb{R}',
  natnums: '\\mathbb{N}',
  cnums: '\\mathbb{C}',
  Complex: '\\mathbb{C}',
  argmax: '\\operatorname*{arg\\,max}',
  argmin: '\\operatorname*{arg\\,min}',
  plim: '\\operatorname*{plim}',
};

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);

const converter = () =>
  mathjax.document('', {
    InputJax: new TeX({
      packages,
      macros,
      // Drawing the same formula twice is no error, and there is nothing to refer to.
      tags: 'none',
      ignoreDuplicateLabels: true,
      formatError: (_: unknown, error: Error) => {
        throw error;
      },
    }),
    OutputJax: new SVG({ fontCache: 'none' }),
  });

let shared: ReturnType<typeof converter> | undefined;
/** A formula that defines a command gets a converter of its own, so no other sees it. */
const defines =
  /\\(?:[gex]?def|let|(?:re)?newcommand|(?:re)?newenvironment|DeclareMathOperator|DeclarePaired)/;

const escaped = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const kept = new Set([
  'd',
  'x',
  'y',
  'x1',
  'x2',
  'y1',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'width',
  'height',
  'points',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linecap',
  'opacity',
  'transform',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
]);

/**
 * A node of MathJax's drawing as plain SVG. What MathJax leaves to its style sheet
 * is written on the element, and the inner `svg` it cuts a long stroke out with
 * becomes a group with a clip, which react-native-svg draws in place.
 */
function write(node: LiteElement | LiteText, clips: string[]): string {
  const kind = adaptor.kind(node);
  if (kind === '#text') return escaped(adaptor.value(node));
  if (kind.startsWith('#')) return '';
  const element = node as LiteElement;
  const read = (name: string) => adaptor.getAttribute(element, name) as string | undefined;
  const inside = () =>
    adaptor
      .childNodes(element)
      .map((child) => write(child, clips))
      .join('');
  if (kind === 'svg') {
    const [vx, vy, width, height] = (read('viewBox') ?? '').split(' ').map(Number);
    if (!(width > 0 && height > 0)) throw Error('A part of the formula has no size');
    const id = `c${clips.length}`;
    clips.push(
      `<clipPath id="${id}"><rect x="${vx}" y="${vy}" width="${width}" height="${height}"/></clipPath>`,
    );
    const x = Number(read('x') ?? 0) - vx;
    const y = Number(read('y') ?? 0) - vy;
    return `<g transform="translate(${x},${y})" clip-path="url(#${id})">${inside()}</g>`;
  }
  const attributes = new Map<string, string>();
  if (read('data-line') || read('data-frame')) {
    attributes.set('stroke-width', '70');
    attributes.set('fill', 'none');
    if (/dashed/.test(read('class') ?? '')) attributes.set('stroke-dasharray', '140');
    if (/dotted/.test(read('class') ?? '')) {
      attributes.set('stroke-dasharray', '0,140');
      attributes.set('stroke-linecap', 'round');
    }
  }
  for (const { name, value } of adaptor.allAttributes(element))
    if (kept.has(name)) attributes.set(name, String(value).replace(/^(-?[\d.]+)px$/, '$1'));
  const written = [...attributes].map(([name, value]) => ` ${name}="${escaped(value)}"`).join('');
  return `<${kind}${written}>${inside()}</${kind}>`;
}

/** `tex` drawn, or an error when MathJax cannot read it. */
export function draw(tex: string, display: boolean): Drawing {
  // A number at the page's edge needs a page; on a phone it follows its formula.
  const source = tex
    .replace(/\\tag\*\s*\{([^{}]*)\}/g, '\\qquad\\text{$1}')
    .replace(/\\tag\s*\{([^{}]*)\}/g, '\\qquad\\text{($1)}')
    .replace(/\\(begin|end)\{multline(\*?)\}/g, '\\$1{gather$2}');
  const document = defines.test(source) ? converter() : (shared ??= converter());
  const container = document.convert(source, { display, em: 16, ex: 8, containerWidth: 1280 });
  const root = adaptor.firstChild(container as LiteElement) as LiteElement;
  const box = (adaptor.getAttribute(root, 'viewBox') as string | undefined)?.split(' ').map(Number);
  if (!box || box.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0)
    throw Error('The formula has no size');
  const [x, y, width, height] = box;
  const clips: string[] = [];
  const body = adaptor
    .childNodes(root)
    .map((child) => write(child, clips))
    .join('');
  const room = drawingMargin * 1000;
  const view = [x - room, y - room, width + 2 * room, height + 2 * room].join(' ');
  return {
    svg:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}">` +
      (clips.length ? `<defs>${clips.join('')}</defs>` : '') +
      `${body}</svg>`,
    width: width / 1000,
    height: -y / 1000,
    depth: (y + height) / 1000,
  };
}
