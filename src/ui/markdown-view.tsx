import { memo, useMemo, type ReactNode } from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type TextStyle,
} from 'react-native';
import {
  paragraphParts,
  parseMarkdown,
  type MarkdownAlign,
  type MarkdownBlock,
  type MarkdownInline,
} from '../core/markdown';
import { CodeBlock } from './code-block';
import { DisplayMath, InlineMath, inlineMathWidth, lineHeightFor } from './math-view';
import { ReplyImage } from './reply-image';
import { mono, usePalette, type Palette } from './theme';

/*
 * A reply set as a page, as the desktop's AgentMarkdown.tsx sets it: headings that
 * step down in size, formulas, pictures, tables and code. The safety model is the
 * desktop's too: http(s) links open in the browser, other addresses stay plain
 * text, and nothing is fetched from the web.
 */

function openSafeLink(url: string) {
  void Linking.openURL(url).catch(() => {});
}

/** What a run of text takes from the block it stands in. */
interface Line {
  palette: Palette;
  size: number;
  color: string;
}

function renderInlines(nodes: MarkdownInline[], line: Line, keyPrefix: string): ReactNode[] {
  const { palette } = line;
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case 'text':
        return node.value;
      case 'break':
        return '\n';
      case 'code':
        return (
          <Text
            key={key}
            style={{
              fontFamily: mono,
              fontSize: line.size * 0.88,
              backgroundColor: palette.muted,
              color: palette.tx,
            }}
          >
            {node.value}
          </Text>
        );
      case 'math':
        return (
          <InlineMath
            key={key}
            tex={node.tex}
            source={node.source}
            size={line.size}
            color={line.color}
          />
        );
      case 'strong':
        return (
          <Text key={key} style={styles.strong}>
            {renderInlines(node.children, line, key)}
          </Text>
        );
      case 'em':
        return (
          <Text key={key} style={styles.em}>
            {renderInlines(node.children, line, key)}
          </Text>
        );
      case 'del':
        return (
          <Text key={key} style={styles.del}>
            {renderInlines(node.children, line, key)}
          </Text>
        );
      case 'link': {
        const children = renderInlines(node.label, line, key);
        if (!node.safeUrl) {
          return (
            <Text key={key} style={[styles.unsafeLink, { color: palette.tx2 }]}>
              {children}
            </Text>
          );
        }
        const href = node.safeUrl;
        return (
          <Text
            key={key}
            accessibilityRole="link"
            onPress={() => openSafeLink(href)}
            style={[styles.link, { color: palette.tx, textDecorationColor: palette.hair2 }]}
          >
            {children}
          </Text>
        );
      }
      // One in a table's cell or a heading: there is no room for the picture itself.
      case 'image':
        return (
          <Text key={key} style={[styles.em, { color: palette.tx2 }]}>
            {node.alt || node.url}
          </Text>
        );
    }
  });
}

/** Text and the formulas in it, its lines as high as the tallest formula needs. */
function Inlines({
  nodes,
  style,
  color,
  palette,
  keyPrefix,
  header,
}: {
  nodes: MarkdownInline[];
  style: TextStyle;
  color: string;
  palette: Palette;
  keyPrefix: string;
  header?: boolean;
}) {
  return (
    <Text
      selectable
      accessibilityRole={header ? 'header' : undefined}
      style={[style, { color, lineHeight: lineHeightFor(nodes, style) }]}
    >
      {renderInlines(nodes, { palette, size: style.fontSize ?? 16, color }, keyPrefix)}
    </Text>
  );
}

function alignStyle(align: MarkdownAlign): TextStyle['textAlign'] {
  if (align === 'center') return 'center';
  if (align === 'right') return 'right';
  return 'left';
}

/** Estimates display width so table columns line up cleanly across header and rows. */
function textWidth(text: string, size: number): number {
  let units = 0;
  for (const ch of text) units += ch.charCodeAt(0) > 0x7f ? 1.02 : 0.58;
  return units * size;
}

function inlineWidth(nodes: MarkdownInline[], size: number): number {
  let width = 0;
  let widest = 0;
  for (const node of nodes) {
    if (node.type === 'break') {
      widest = Math.max(widest, width);
      width = 0;
    } else if (node.type === 'text' || node.type === 'code') width += textWidth(node.value, size);
    else if (node.type === 'math')
      width += inlineMathWidth(node.tex, size) || textWidth(node.source, size);
    else if (node.type === 'image') width += textWidth(node.alt || node.url, size);
    else width += inlineWidth(node.type === 'link' ? node.label : node.children, size);
  }
  return Math.max(widest, width);
}

/** The widest formula in a cell: unlike words, it cannot break over two lines. */
function widestMath(nodes: MarkdownInline[], size: number): number {
  return Math.max(
    0,
    ...nodes.map((node) => {
      if (node.type === 'math') return inlineMathWidth(node.tex, size);
      if (node.type === 'link') return widestMath(node.label, size);
      return 'children' in node ? widestMath(node.children, size) : 0;
    }),
  );
}

const cellPadding = 11;
const widestCell = 230;

function columnWidths(header: MarkdownInline[][], rows: MarkdownInline[][][], room: number) {
  const size = styles.cellText.fontSize;
  const widths = header.map((head, column) => {
    const cells = [head, ...rows.map((row) => row[column] ?? [])];
    const wanted = Math.max(...cells.map((cell) => inlineWidth(cell, size)));
    const least = Math.max(...cells.map((cell) => widestMath(cell, size)));
    return Math.ceil(Math.max(44, least, Math.min(widestCell, wanted)) + 2 * cellPadding + 4);
  });
  // A small table takes the column's width, as it does on the desktop.
  const total = widths.reduce((sum, width) => sum + width, 0);
  return total < room - 2 ? widths.map((width) => (width / total) * (room - 2)) : widths;
}

const bullets = ['•', '◦', '▪'];

interface Place {
  palette: Palette;
  /** The room the block has across. */
  width: number;
  /** How many lists it is in. */
  depth: number;
  live: boolean;
  reply?: string;
}

function Blocks({
  blocks,
  place,
  keyPrefix,
}: {
  blocks: MarkdownBlock[];
  place: Place;
  keyPrefix: string;
}) {
  return blocks.map((block, index) => (
    <Block
      key={`${keyPrefix}-${index}`}
      block={block}
      place={place}
      keyPrefix={`${keyPrefix}-${index}`}
      after={blocks[index - 1]?.type}
    />
  ));
}

function Paragraph({
  nodes,
  place,
  keyPrefix,
}: {
  nodes: MarkdownInline[];
  place: Place;
  keyPrefix: string;
}) {
  const { palette, width, live, reply } = place;
  const size = styles.paragraph.fontSize;
  const parts = paragraphParts(
    nodes,
    (node) =>
      node.type === 'image' ||
      // A formula wider than the line cannot break, so it gets a line that scrolls.
      (node.type === 'math' && (node.display || inlineMathWidth(node.tex, size) > width)),
  );
  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (Array.isArray(part))
      return (
        <Inlines
          key={key}
          nodes={part}
          style={styles.paragraph}
          color={palette.tx}
          palette={palette}
          keyPrefix={key}
        />
      );
    if (part.type === 'math')
      return (
        <DisplayMath key={key} tex={part.tex} source={part.source} size={size} width={width} />
      );
    if (part.type === 'image')
      return (
        <ReplyImage
          key={key}
          src={part.url}
          alt={part.alt}
          width={width}
          live={live}
          reply={reply}
        />
      );
    return null;
  });
}

function Block({
  block,
  place,
  keyPrefix,
  after,
}: {
  block: MarkdownBlock;
  place: Place;
  keyPrefix: string;
  /** The kind of block it follows. */
  after?: MarkdownBlock['type'];
}) {
  const { palette, width, depth } = place;
  switch (block.type) {
    case 'heading': {
      const style = [styles.h1, styles.h2, styles.h3, styles.h4, styles.h5, styles.h5][
        block.level - 1
      ];
      return (
        <View style={after && after !== 'heading' && { marginTop: headingRoom[block.level - 1] }}>
          <Inlines
            header
            nodes={block.children}
            style={style}
            color={block.level > 4 ? palette.tx2 : palette.tx}
            palette={palette}
            keyPrefix={keyPrefix}
          />
        </View>
      );
    }
    case 'paragraph':
      return <Paragraph nodes={block.children} place={place} keyPrefix={keyPrefix} />;
    case 'code':
      return <CodeBlock code={block.value} lang={block.lang} />;
    case 'blockquote':
      return (
        <View style={[styles.blockquote, { borderLeftColor: palette.hair2 }]}>
          <Blocks
            blocks={block.blocks}
            place={{ ...place, width: width - 15 }}
            keyPrefix={keyPrefix}
          />
        </View>
      );
    case 'list': {
      // The numbers line up on their last digit, however long the list.
      const last = String(block.start + block.items.length - 1).length;
      const marker = block.ordered ? Math.max(22, 9.5 * last + 7) : 18;
      const inner = { ...place, width: width - marker - 7, depth: depth + 1 };
      return (
        <View style={styles.list}>
          {block.items.map((item, index) => (
            <View key={`${keyPrefix}-${index}`} style={styles.listItem}>
              {item.checked === undefined ? (
                <Text
                  style={[
                    styles.marker,
                    {
                      width: marker,
                      color: palette.tx2,
                      textAlign: block.ordered ? 'right' : 'center',
                      lineHeight: lineHeightFor(firstLine(item.blocks), styles.paragraph),
                    },
                  ]}
                >
                  {block.ordered ? `${block.start + index}.` : bullets[Math.min(depth, 2)]}
                </Text>
              ) : (
                <View style={[styles.taskPlace, { width: marker }]}>
                  <View
                    accessible
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: item.checked, disabled: true }}
                    style={[
                      styles.task,
                      item.checked
                        ? { backgroundColor: palette.solid, borderColor: palette.solid }
                        : { borderColor: palette.hair2 },
                    ]}
                  >
                    {item.checked ? (
                      <Text style={[styles.taskMark, { color: palette.onSolid }]}>✓</Text>
                    ) : null}
                  </View>
                </View>
              )}
              <View style={styles.listBody}>
                <Blocks blocks={item.blocks} place={inner} keyPrefix={`${keyPrefix}-${index}`} />
              </View>
            </View>
          ))}
        </View>
      );
    }
    case 'table':
      return <Table block={block} place={place} keyPrefix={keyPrefix} />;
    case 'hr':
      return <View style={[styles.hr, { backgroundColor: palette.hair2 }]} />;
  }
}

/** The text a list item starts with, whose first line its marker stands beside. */
function firstLine(blocks: MarkdownBlock[]): MarkdownInline[] {
  const [first] = blocks;
  return first?.type === 'paragraph' ? first.children : [];
}

function Table({
  block,
  place: { palette, width },
  keyPrefix,
}: {
  block: Extract<MarkdownBlock, { type: 'table' }>;
  place: Place;
  keyPrefix: string;
}) {
  const widths = columnWidths(block.header, block.rows, width);
  const row = (cells: MarkdownInline[][], key: string, head: boolean) => (
    <View
      key={key}
      style={[
        styles.tableRow,
        head
          ? { backgroundColor: palette.muted }
          : { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.hair2 },
      ]}
    >
      {cells.map((cell, column) => (
        <View
          key={column}
          style={[
            styles.cell,
            { width: widths[column] },
            column > 0 && {
              borderLeftWidth: StyleSheet.hairlineWidth,
              borderLeftColor: palette.hair2,
            },
          ]}
        >
          <Inlines
            nodes={cell}
            style={{
              ...(head ? styles.headText : styles.cellText),
              textAlign: alignStyle(block.align[column]),
            }}
            color={palette.tx}
            palette={palette}
            keyPrefix={`${key}-${column}`}
          />
        </View>
      ))}
    </View>
  );
  return (
    <ScrollView horizontal style={styles.tableScroll}>
      <View style={[styles.table, { borderColor: palette.hair2 }]}>
        {row(block.header, `${keyPrefix}-head`, true)}
        {block.rows.map((cells, index) => row(cells, `${keyPrefix}-${index}`, false))}
      </View>
    </ScrollView>
  );
}

/** The padding of the conversation's log, on both sides together. */
const logPadding = 28;

export const MarkdownView = memo(function MarkdownView({
  text,
  live = false,
  reply,
}: {
  text: string;
  /** The reply is still arriving. */
  live?: boolean;
  /** Which reply of the conversation it is, for its pictures. */
  reply?: string;
}) {
  const palette = usePalette();
  const width = useWindowDimensions().width - logPadding;
  const blocks = useMemo(() => parseMarkdown(text, live), [text, live]);
  return (
    <View style={styles.root}>
      <Blocks blocks={blocks} place={{ palette, width, depth: 0, live, reply }} keyPrefix="b" />
    </View>
  );
});

/** What a heading stands off from the text before it, past the gap between blocks. */
const headingRoom = [14, 12, 8, 4, 2, 2];

const styles = StyleSheet.create({
  root: { gap: 12 },
  paragraph: { fontSize: 16, lineHeight: 26 },
  h1: { fontSize: 25, lineHeight: 34, fontWeight: '700' },
  h2: { fontSize: 21, lineHeight: 30, fontWeight: '700' },
  h3: { fontSize: 18, lineHeight: 27, fontWeight: '700' },
  h4: { fontSize: 16, lineHeight: 25, fontWeight: '700' },
  h5: { fontSize: 15, lineHeight: 23, fontWeight: '700' },
  strong: { fontWeight: '700' },
  em: { fontStyle: 'italic' },
  del: { textDecorationLine: 'line-through' },
  link: { textDecorationLine: 'underline' },
  unsafeLink: { fontWeight: '500' },
  blockquote: { borderLeftWidth: 3, paddingLeft: 12, gap: 8 },
  list: { gap: 6 },
  listItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  marker: { fontSize: 16, fontVariant: ['tabular-nums'] },
  taskPlace: { height: 26, alignItems: 'center', justifyContent: 'center' },
  task: {
    width: 17,
    height: 17,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  taskMark: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
  listBody: { flex: 1, gap: 6 },
  tableScroll: { flexGrow: 0 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, overflow: 'hidden' },
  tableRow: { flexDirection: 'row' },
  cell: { paddingHorizontal: cellPadding, paddingVertical: 8, flexShrink: 0 },
  headText: { fontSize: 14.5, lineHeight: 22, fontWeight: '600' },
  cellText: { fontSize: 14.5, lineHeight: 22 },
  hr: { height: StyleSheet.hairlineWidth, marginVertical: 8 },
});
