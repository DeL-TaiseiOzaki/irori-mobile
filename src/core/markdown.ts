import { mathParts, takeMath, withMathSource, type ReplyMath } from './reply-math';
import { safeWebUrl } from './shared';

/*
 * Pure TypeScript Markdown (CommonMark + GFM subset) parser for agent replies.
 * No React Native or DOM dependencies so Node tests exercise the exact AST that
 * the renderer displays. Raw HTML is never executed or injected.
 */

export type MarkdownAlign = 'left' | 'center' | 'right' | null;

export type MarkdownInline =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'strong'; children: MarkdownInline[] }
  | { type: 'em'; children: MarkdownInline[] }
  | { type: 'del'; children: MarkdownInline[] }
  | { type: 'link'; label: MarkdownInline[]; url: string; safeUrl?: string }
  | { type: 'image'; alt: string; url: string }
  /** A formula. `display` is one set apart from the text's line; `source` is as written. */
  | { type: 'math'; tex: string; display: boolean; source: string }
  | { type: 'break' };

export interface MarkdownListItem {
  checked?: boolean;
  blocks: MarkdownBlock[];
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: MarkdownInline[] }
  | { type: 'paragraph'; children: MarkdownInline[] }
  | { type: 'code'; lang?: string; value: string }
  | { type: 'blockquote'; blocks: MarkdownBlock[] }
  | {
      type: 'list';
      ordered: boolean;
      start: number;
      items: MarkdownListItem[];
    }
  | {
      type: 'table';
      align: MarkdownAlign[];
      header: MarkdownInline[][];
      rows: MarkdownInline[][][];
    }
  | { type: 'hr' };

const isWordChar = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{N}_]/u.test(ch);

/** What a backslash makes itself: every ASCII punctuation character. */
const escapable = /[!-/:-@[-`{-~]/;

function pushText(out: MarkdownInline[], value: string) {
  if (!value) return;
  const last = out.at(-1);
  if (last?.type === 'text') last.value += value;
  else out.push({ type: 'text', value });
}

/** Finds a matching closing delimiter sequence of `delim` starting from `from`. */
function findClosing(src: string, from: number, delim: string): number {
  let i = from;
  while (i < src.length) {
    if (src[i] === '\\' && i + 1 < src.length) {
      i += 2;
      continue;
    }
    if (src[i] === '`') {
      const len = countRun(src, i, '`');
      const close = findBacktickClose(src, i + len, len);
      i = close >= 0 ? close + len : i + len;
      continue;
    }
    if (src.startsWith(delim, i)) {
      const ch = delim[0];
      // For `_` delimiters, avoid matching inside snake_case words.
      if (ch === '_') {
        const next = src[i + delim.length];
        if (!isWordChar(next)) {
          // Ensure the delimiter run length matches when single `_`.
          const runStart = i;
          const runLen = countRun(src, runStart, '_');
          if (delim.length === 1 && runLen === 1) return i;
          if (delim.length >= 2 && runLen >= delim.length) return i;
        }
        i += delim.length;
        continue;
      }
      if (ch === '*' && delim.length === 1) {
        // Avoid grabbing the first `*` of a `**` run if possible.
        const runLen = countRun(src, i, '*');
        if (runLen === 2) {
          const after = findClosing(src, i + 2, '**');
          if (after >= 0) {
            i = after + 2;
            continue;
          }
        }
      }
      // Delimiter content must not be empty or end with unescaped whitespace for emphasis.
      const prev = src[i - 1];
      if (i > from && prev !== ' ' && prev !== '\t' && prev !== '\n') return i;
    }
    i++;
  }
  return -1;
}

function countRun(src: string, from: number, ch: string): number {
  let n = 0;
  while (src[from + n] === ch) n++;
  return n;
}

function findBacktickClose(src: string, from: number, length: number): number {
  let i = from;
  while (i < src.length) {
    if (src[i] === '`') {
      const run = countRun(src, i, '`');
      if (run === length) return i;
      i += run;
      continue;
    }
    i++;
  }
  return -1;
}

/** Reads `[label]` allowing balanced nested brackets and inline code spans. */
function readBracketLabel(src: string, start: number): { label: string; end: number } | undefined {
  if (src[start] !== '[') return undefined;
  let depth = 1;
  let i = start + 1;
  while (i < src.length) {
    if (src[i] === '\\' && i + 1 < src.length) {
      i += 2;
      continue;
    }
    if (src[i] === '`') {
      const len = countRun(src, i, '`');
      const close = findBacktickClose(src, i + len, len);
      i = close >= 0 ? close + len : i + len;
      continue;
    }
    if (src[i] === '[') depth++;
    else if (src[i] === ']') {
      depth--;
      if (depth === 0) return { label: src.slice(start + 1, i), end: i + 1 };
    }
    i++;
  }
  return undefined;
}

/** Reads `(url "optional title")` or `(<url>)` supporting balanced parentheses. */
function readLinkTarget(src: string, start: number): { url: string; end: number } | undefined {
  if (src[start] !== '(') return undefined;
  let i = start + 1;
  while (i < src.length && (src[i] === ' ' || src[i] === '\t' || src[i] === '\n')) i++;
  if (i >= src.length) return undefined;

  let url = '';
  if (src[i] === '<') {
    const close = src.indexOf('>', i + 1);
    if (close < 0) return undefined;
    url = src.slice(i + 1, close).replace(/\\([<>\\])/g, '$1');
    i = close + 1;
  } else {
    let parenDepth = 0;
    const urlStart = i;
    while (i < src.length) {
      const ch = src[i];
      if (ch === '\\' && i + 1 < src.length) {
        i += 2;
        continue;
      }
      if (ch === '(') {
        parenDepth++;
        i++;
        continue;
      }
      if (ch === ')') {
        if (parenDepth === 0) break;
        parenDepth--;
        i++;
        continue;
      }
      if (ch === ' ' || ch === '\t' || ch === '\n') break;
      i++;
    }
    url = src.slice(urlStart, i).replace(/\\([()\\ ])/g, '$1');
  }

  while (i < src.length && (src[i] === ' ' || src[i] === '\t' || src[i] === '\n')) i++;
  // Skip optional link title ("...", '...', or (...)).
  if (i < src.length && (src[i] === '"' || src[i] === "'" || src[i] === '(')) {
    const open = src[i];
    const closeCh = open === '(' ? ')' : open;
    i++;
    while (i < src.length) {
      if (src[i] === '\\' && i + 1 < src.length) {
        i += 2;
        continue;
      }
      if (src[i] === closeCh) {
        i++;
        break;
      }
      i++;
    }
    while (i < src.length && (src[i] === ' ' || src[i] === '\t' || src[i] === '\n')) i++;
  }

  if (src[i] !== ')') return undefined;
  return { url: url.trim(), end: i + 1 };
}

function trimTrailingPunctuation(url: string): string {
  let end = url.length;
  while (end > 0) {
    const ch = url[end - 1];
    if (ch === '.' || ch === ',' || ch === ';' || ch === ':' || ch === '!' || ch === '?') {
      end--;
      continue;
    }
    if (ch === ')') {
      const slice = url.slice(0, end);
      const opens = (slice.match(/\(/g) ?? []).length;
      const closes = (slice.match(/\)/g) ?? []).length;
      if (closes > opens) {
        end--;
        continue;
      }
    }
    break;
  }
  return url.slice(0, end);
}

/** Parses inline Markdown into structured nodes. */
export function parseInline(src: string): MarkdownInline[] {
  const out: MarkdownInline[] = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i];

    // Line break: `<br>`, `<br/>`, `<br />`
    if (ch === '<') {
      const brMatch = /^<br\s*\/?>/i.exec(src.slice(i));
      if (brMatch) {
        out.push({ type: 'break' });
        i += brMatch[0].length;
        continue;
      }
      // Autolink: `<https://...>` or `<http://...>`
      const autoMatch = /^<(https?:\/\/[^\s<>]+)>/i.exec(src.slice(i));
      if (autoMatch) {
        const url = autoMatch[1];
        out.push({
          type: 'link',
          label: [{ type: 'text', value: url }],
          url,
          safeUrl: safeWebUrl(url),
        });
        i += autoMatch[0].length;
        continue;
      }
    }

    // Backslash escape or hard line break (`\\\n`).
    if (ch === '\\' && i + 1 < src.length) {
      const next = src[i + 1];
      if (next === '\n') {
        out.push({ type: 'break' });
        i += 2;
        continue;
      }
      if (escapable.test(next)) {
        pushText(out, next);
        i += 2;
        continue;
      }
    }

    // Hard line break with 2+ trailing spaces before newline, or soft newline.
    if (ch === ' ' && src[i + 1] === ' ') {
      let sp = i;
      while (src[sp] === ' ') sp++;
      if (src[sp] === '\n') {
        out.push({ type: 'break' });
        i = sp + 1;
        continue;
      }
    }
    if (ch === '\n') {
      out.push({ type: 'break' });
      i++;
      continue;
    }

    // Inline code span (supports multi-backtick fences).
    if (ch === '`') {
      const len = countRun(src, i, '`');
      const close = findBacktickClose(src, i + len, len);
      if (close >= 0) {
        let code = src.slice(i + len, close).replace(/\n/g, ' ');
        // CommonMark strips one leading and one trailing space if both exist and not all spaces.
        if (code.length >= 2 && code.startsWith(' ') && code.endsWith(' ') && /[^ ]/.test(code)) {
          code = code.slice(1, -1);
        }
        out.push({ type: 'code', value: code });
        i = close + len;
        continue;
      }
      pushText(out, '`'.repeat(len));
      i += len;
      continue;
    }

    // Image `![alt](url)`; what may be shown of it is the view's to decide.
    if (ch === '!' && src[i + 1] === '[') {
      const bracket = readBracketLabel(src, i + 1);
      if (bracket) {
        const target = readLinkTarget(src, bracket.end);
        if (target) {
          out.push({ type: 'image', alt: bracket.label.trim(), url: target.url });
          i = target.end;
          continue;
        }
      }
    }

    // Link `[label](url)`
    if (ch === '[') {
      const bracket = readBracketLabel(src, i);
      if (bracket) {
        const target = readLinkTarget(src, bracket.end);
        if (target) {
          out.push({
            type: 'link',
            label: parseInline(bracket.label),
            url: target.url,
            safeUrl: safeWebUrl(target.url),
          });
          i = target.end;
          continue;
        }
      }
    }

    // Strikethrough `~~...~~`
    if (ch === '~' && src[i + 1] === '~' && src[i + 2] !== ' ' && src[i + 2] !== '\t') {
      const close = findClosing(src, i + 2, '~~');
      if (close > i + 2) {
        out.push({ type: 'del', children: parseInline(src.slice(i + 2, close)) });
        i = close + 2;
        continue;
      }
    }

    // Bold + Italic `***...***` or `___...___`
    if ((ch === '*' || ch === '_') && src.startsWith(ch.repeat(3), i)) {
      const prev = src[i - 1];
      const next = src[i + 3];
      const canOpen =
        next !== undefined &&
        next !== ' ' &&
        next !== '\t' &&
        next !== '\n' &&
        (ch === '*' || !isWordChar(prev));
      if (canOpen) {
        const close = findClosing(src, i + 3, ch.repeat(3));
        if (close > i + 3) {
          out.push({
            type: 'strong',
            children: [{ type: 'em', children: parseInline(src.slice(i + 3, close)) }],
          });
          i = close + 3;
          continue;
        }
      }
    }

    // Bold `**...**` or `__...__`
    if ((ch === '*' || ch === '_') && src[i + 1] === ch) {
      const prev = src[i - 1];
      const next = src[i + 2];
      const canOpen =
        next !== undefined &&
        next !== ' ' &&
        next !== '\t' &&
        next !== '\n' &&
        (ch === '*' || !isWordChar(prev));
      if (canOpen) {
        const close = findClosing(src, i + 2, ch.repeat(2));
        if (close > i + 2) {
          out.push({ type: 'strong', children: parseInline(src.slice(i + 2, close)) });
          i = close + 2;
          continue;
        }
      }
    }

    // Italic `*...*` or `_..._` (with word-boundary guard for `_`)
    if (ch === '*' || ch === '_') {
      const prev = src[i - 1];
      const next = src[i + 1];
      const canOpen =
        next !== undefined &&
        next !== ch &&
        next !== ' ' &&
        next !== '\t' &&
        next !== '\n' &&
        (ch === '*' || !isWordChar(prev));
      if (canOpen) {
        const close = findClosing(src, i + 1, ch);
        if (close > i + 1) {
          out.push({ type: 'em', children: parseInline(src.slice(i + 1, close)) });
          i = close + 1;
          continue;
        }
      }
    }

    // Bare GFM URL (`http://...` or `https://...`)
    if (ch === 'h' && !isWordChar(src[i - 1])) {
      const urlMatch = /^https?:\/\/[^\s<>"'`]+/i.exec(src.slice(i));
      if (urlMatch) {
        const trimmed = trimTrailingPunctuation(urlMatch[0]);
        const safeUrl = safeWebUrl(trimmed);
        if (safeUrl) {
          out.push({
            type: 'link',
            label: [{ type: 'text', value: trimmed }],
            url: trimmed,
            safeUrl,
          });
          i += trimmed.length;
          continue;
        }
      }
    }

    pushText(out, ch);
    i++;
  }

  return out;
}

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/;
const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const HR_RE = /^ {0,3}(?:(\*[ \t]*){3,}|(-[ \t]*){3,}|(_[ \t]*){3,})$/;
const QUOTE_RE = /^ {0,3}> ?(.*)$/;
const UL_RE = /^( *)([-*+])[ \t]+(.*)$/;
const OL_RE = /^( *)(\d{1,9})([.)])[ \t]+(.*)$/;
const TASK_RE = /^\[([ xX])\][ \t]+(.*)$/;

function leadingSpaces(line: string): number {
  let n = 0;
  while (line[n] === ' ') n++;
  return n;
}

function isBlank(line: string): boolean {
  return /^[ \t]*$/.test(line);
}

/** Splits a GFM table row respecting backslash escapes and inline code spans. */
function splitTableRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|') && !/(?:^|[^\\])(?:\\\\)*\\\|$/.test(text)) {
    text = text.slice(0, -1);
  }
  const cells: string[] = [];
  let current = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\' && text[i + 1] === '|') {
      current += '|';
      i += 2;
      continue;
    }
    if (ch === '`') {
      const len = countRun(text, i, '`');
      const close = findBacktickClose(text, i + len, len);
      if (close >= 0) {
        current += text.slice(i, close + len);
        i = close + len;
        continue;
      }
      current += '`'.repeat(len);
      i += len;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      i++;
      continue;
    }
    current += ch;
    i++;
  }
  cells.push(current.trim());
  return cells;
}

function parseTableAlign(line: string): MarkdownAlign[] | undefined {
  if (!line.includes('|') && !line.trim().match(/^:?-{1,}:?$/)) return undefined;
  const cells = splitTableRow(line);
  if (!cells.length) return undefined;
  const aligns: MarkdownAlign[] = [];
  for (const cell of cells) {
    const match = /^(:?)-+(:?)$/.exec(cell.trim());
    if (!match) return undefined;
    if (match[1] && match[2]) aligns.push('center');
    else if (match[2]) aligns.push('right');
    else if (match[1]) aligns.push('left');
    else aligns.push(null);
  }
  return aligns;
}

function matchListItem(
  line: string,
):
  | {
      indent: number;
      ordered: boolean;
      start: number;
      marker: string;
      content: string;
      contentIndent: number;
    }
  | undefined {
  const ul = UL_RE.exec(line);
  if (ul) {
    const indent = ul[1].length;
    const prefixLen = line.indexOf(ul[2], indent) + 1;
    let after = prefixLen;
    while (line[after] === ' ' || line[after] === '\t') after++;
    return {
      indent,
      ordered: false,
      start: 1,
      marker: ul[2],
      content: ul[3],
      contentIndent: after,
    };
  }
  const ol = OL_RE.exec(line);
  if (ol) {
    const indent = ol[1].length;
    const prefixLen = line.indexOf(ol[2], indent) + ol[2].length + 1;
    let after = prefixLen;
    while (line[after] === ' ' || line[after] === '\t') after++;
    return {
      indent,
      ordered: true,
      start: Number.parseInt(ol[2], 10),
      marker: ol[3],
      content: ol[4],
      contentIndent: after,
    };
  }
  return undefined;
}

function startsBlock(lines: string[], index: number): boolean {
  const line = lines[index];
  if (isBlank(line)) return true;
  if (FENCE_RE.test(line)) return true;
  if (HEADING_RE.test(line)) return true;
  if (HR_RE.test(line)) return true;
  if (QUOTE_RE.test(line)) return true;
  if (matchListItem(line)) return true;
  if (line.includes('|') && index + 1 < lines.length && parseTableAlign(lines[index + 1])) {
    return true;
  }
  return false;
}

function normalizeTabs(line: string): string {
  return line.replace(/\t/g, '  ');
}

/**
 * Parses Markdown text into blocks (streaming-safe for unclosed fences). Formulas are
 * taken out first, so nothing in them is read as Markdown, and put back as nodes.
 * `live` is a reply still arriving, whose last formula may not have ended yet.
 */
export function parseMarkdown(text: string, live = false): MarkdownBlock[] {
  const taken = takeMath(text.replace(/\r\n?/g, '\n'), live);
  const blocks = parseBlocks(taken.text.split('\n').map(normalizeTabs));
  return taken.math.length ? blocks.map((block) => placeInBlock(block, taken.math)) : blocks;
}

/** The nodes with each mark turned into its formula, or into its source where text is literal. */
function placeMath(nodes: MarkdownInline[], math: ReplyMath[]): MarkdownInline[] {
  return nodes.flatMap((node): MarkdownInline[] => {
    switch (node.type) {
      case 'text':
        return mathParts(node.value, math).map((part) =>
          typeof part === 'string' ? { type: 'text', value: part } : { type: 'math', ...part },
        );
      case 'code':
        return [{ ...node, value: withMathSource(node.value, math) }];
      case 'image':
        return [
          { ...node, alt: withMathSource(node.alt, math), url: withMathSource(node.url, math) },
        ];
      case 'link': {
        const url = withMathSource(node.url, math);
        const [only] = node.label;
        // An address shown as itself is no place for a formula either.
        const bare = node.label.length === 1 && only.type === 'text' && only.value === node.url;
        const safeUrl = safeWebUrl(url);
        return [
          {
            type: 'link',
            label: bare ? [{ type: 'text', value: url }] : placeMath(node.label, math),
            url,
            ...(safeUrl && { safeUrl }),
          },
        ];
      }
      case 'strong':
      case 'em':
      case 'del':
        return [{ ...node, children: placeMath(node.children, math) }];
      case 'break':
        return [node];
    }
    return [node];
  });
}

function placeInBlock(block: MarkdownBlock, math: ReplyMath[]): MarkdownBlock {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
      return { ...block, children: placeMath(block.children, math) };
    case 'code':
      return { ...block, value: withMathSource(block.value, math) };
    case 'blockquote':
      return { ...block, blocks: block.blocks.map((inner) => placeInBlock(inner, math)) };
    case 'list':
      return {
        ...block,
        items: block.items.map((item) => ({
          ...item,
          blocks: item.blocks.map((inner) => placeInBlock(inner, math)),
        })),
      };
    case 'table':
      return {
        ...block,
        header: block.header.map((cell) => placeMath(cell, math)),
        rows: block.rows.map((row) => row.map((cell) => placeMath(cell, math))),
      };
    case 'hr':
      return block;
  }
}

/**
 * A paragraph as the runs of text it holds and the nodes set apart between them,
 * a formula or a picture, without the line breaks that stood around those.
 */
export function paragraphParts(
  nodes: MarkdownInline[],
  apart: (node: MarkdownInline) => boolean,
): (MarkdownInline | MarkdownInline[])[] {
  const parts: (MarkdownInline | MarkdownInline[])[] = [];
  let run: MarkdownInline[] = [];
  const empty = (node: MarkdownInline | undefined) =>
    node?.type === 'break' || (node?.type === 'text' && !node.value.trim());
  const flush = () => {
    while (run.length && empty(run[0])) run.shift();
    while (run.length && empty(run.at(-1))) run.pop();
    if (run.length) parts.push(run);
    run = [];
  };
  for (const node of nodes) {
    if (!apart(node)) {
      run.push(node);
      continue;
    }
    flush();
    parts.push(node);
  }
  flush();
  return parts;
}

function parseBlocks(lines: string[]): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (isBlank(line)) {
      i++;
      continue;
    }

    // Fenced code block (``` or ~~~); stays open to EOF when streaming.
    const fence = FENCE_RE.exec(line);
    if (fence) {
      const marker = fence[1];
      const fenceChar = marker[0];
      const fenceLen = marker.length;
      const info = fence[2].trim();
      const lang = info ? info.split(/\s+/)[0] : undefined;
      const closeRe = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
      const codeLines: string[] = [];
      i++;
      while (i < lines.length) {
        if (closeRe.test(lines[i])) {
          i++;
          break;
        }
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push({
        type: 'code',
        ...(lang && { lang }),
        value: codeLines.join('\n'),
      });
      continue;
    }

    // ATX heading (`#`–`######`).
    const heading = HEADING_RE.exec(line);
    if (heading) {
      const level = heading[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      const raw = (heading[2] ?? '').replace(/[ \t]+#+$/, '').trim();
      blocks.push({ type: 'heading', level, children: parseInline(raw) });
      i++;
      continue;
    }

    // Thematic break (`---`, `***`, `___`).
    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Blockquote (`>`).
    if (QUOTE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const q = QUOTE_RE.exec(lines[i]);
        if (q) {
          quoteLines.push(q[1]);
          i++;
          continue;
        }
        if (isBlank(lines[i])) break;
        // Lazy continuation inside blockquote unless a new structural block begins.
        if (startsBlock(lines, i)) break;
        quoteLines.push(lines[i]);
        i++;
      }
      blocks.push({ type: 'blockquote', blocks: parseBlocks(quoteLines) });
      continue;
    }

    // GFM pipe table.
    if (line.includes('|') && i + 1 < lines.length) {
      const align = parseTableAlign(lines[i + 1]);
      if (align) {
        const rawHeader = splitTableRow(line);
        const colCount = align.length;
        const padRow = (cells: string[]) =>
          Array.from({ length: colCount }, (_, col) => parseInline(cells[col] ?? ''));
        const header = padRow(rawHeader);
        const rows: MarkdownInline[][][] = [];
        i += 2;
        while (i < lines.length && !isBlank(lines[i]) && lines[i].includes('|')) {
          rows.push(padRow(splitTableRow(lines[i])));
          i++;
        }
        blocks.push({ type: 'table', align, header, rows });
        continue;
      }
    }

    // Unordered, ordered, or task list.
    const firstItem = matchListItem(line);
    if (firstItem) {
      const ordered = firstItem.ordered;
      const start = firstItem.start;
      const baseIndent = firstItem.indent;
      const items: MarkdownListItem[] = [];

      while (i < lines.length) {
        const item = matchListItem(lines[i]);
        if (!item || item.ordered !== ordered || item.indent !== baseIndent) break;

        let checked: boolean | undefined;
        let firstLine = item.content;
        const task = !ordered ? TASK_RE.exec(firstLine) : null;
        if (task) {
          checked = task[1].toLowerCase() === 'x';
          firstLine = task[2];
        }

        const itemLines: string[] = [firstLine];
        const minContentIndent = Math.max(baseIndent + 2, item.contentIndent);
        i++;

        let inFence: { ch: string; len: number } | undefined;
        while (i < lines.length) {
          const cur = lines[i];

          if (inFence) {
            const stripped = cur.slice(Math.min(leadingSpaces(cur), minContentIndent));
            itemLines.push(stripped);
            const closeRe = new RegExp(`^ {0,3}${inFence.ch}{${inFence.len},}[ \\t]*$`);
            if (closeRe.test(stripped)) inFence = undefined;
            i++;
            continue;
          }

          if (isBlank(cur)) {
            // Keep blank line only if another indented line or sibling item continues.
            let peek = i + 1;
            while (peek < lines.length && isBlank(lines[peek])) peek++;
            if (peek >= lines.length) {
              i = peek;
              break;
            }
            const nextIndent = leadingSpaces(lines[peek]);
            if (nextIndent >= minContentIndent) {
              itemLines.push('');
              i++;
              continue;
            }
            const nextItem = matchListItem(lines[peek]);
            if (nextItem && nextItem.ordered === ordered && nextItem.indent === baseIndent) {
              i = peek;
              break;
            }
            i = peek;
            break;
          }

          const spaces = leadingSpaces(cur);
          if (spaces > baseIndent && (spaces >= minContentIndent || matchListItem(cur))) {
            const strip = Math.min(spaces, minContentIndent);
            const stripped = cur.slice(strip);
            const nestedFence = FENCE_RE.exec(stripped);
            if (nestedFence) {
              inFence = { ch: nestedFence[1][0], len: nestedFence[1].length };
            }
            itemLines.push(stripped);
            i++;
            continue;
          }

          const sibling = matchListItem(cur);
          if (sibling && sibling.indent <= baseIndent) break;
          if (startsBlock(lines, i)) break;

          // Continuation line without extra indent.
          itemLines.push(cur.trimStart());
          i++;
        }

        items.push({
          ...(checked !== undefined && { checked }),
          blocks: parseBlocks(itemLines),
        });
      }

      blocks.push({ type: 'list', ordered, start, items });
      continue;
    }

    // Paragraph (consecutive non-blank, non-block lines).
    const paraLines: string[] = [line];
    i++;
    while (i < lines.length && !startsBlock(lines, i)) {
      paraLines.push(lines[i]);
      i++;
    }
    const textValue = paraLines.join('\n').trim();
    if (textValue) blocks.push({ type: 'paragraph', children: parseInline(textValue) });
  }

  return blocks;
}
