import { memo, useMemo, type ReactNode } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View, type TextStyle } from 'react-native';
import {
  parseMarkdown,
  type MarkdownAlign,
  type MarkdownBlock,
  type MarkdownInline,
} from '../core/markdown';
import { mono, usePalette, type Palette } from './theme';

/*
 * Native Markdown renderer matching desktop AgentMarkdown.tsx's calm neutral
 * style and safety model: http(s) links open via Linking.openURL, unsafe URLs
 * stay plain text, and images show their alt text without fetching remote URLs.
 */

function openSafeLink(url: string) {
  void Linking.openURL(url).catch(() => {});
}

function renderInlines(
  nodes: MarkdownInline[],
  palette: Palette,
  baseStyle: TextStyle,
  keyPrefix: string,
): ReactNode[] {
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
            style={[
              styles.inlineCode,
              { backgroundColor: palette.muted, color: palette.tx },
            ]}
          >
            {node.value}
          </Text>
        );
      case 'strong':
        return (
          <Text key={key} style={styles.strong}>
            {renderInlines(node.children, palette, baseStyle, key)}
          </Text>
        );
      case 'em':
        return (
          <Text key={key} style={styles.em}>
            {renderInlines(node.children, palette, baseStyle, key)}
          </Text>
        );
      case 'del':
        return (
          <Text key={key} style={styles.del}>
            {renderInlines(node.children, palette, baseStyle, key)}
          </Text>
        );
      case 'link': {
        const children = renderInlines(node.label, palette, baseStyle, key);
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
      case 'image':
        return (
          <Text key={key} style={[styles.imageAlt, { color: palette.tx2 }]}>
            {node.alt || node.url}
          </Text>
        );
    }
  });
}

function headingStyle(level: 1 | 2 | 3 | 4 | 5 | 6): TextStyle {
  switch (level) {
    case 1:
      return styles.h1;
    case 2:
      return styles.h2;
    case 3:
      return styles.h3;
    default:
      return styles.h4;
  }
}

function alignStyle(align: MarkdownAlign): TextStyle['textAlign'] {
  if (align === 'center') return 'center';
  if (align === 'right') return 'right';
  return 'left';
}

function inlinePlainText(nodes: MarkdownInline[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
        case 'code':
          return node.value;
        case 'break':
          return ' ';
        case 'image':
          return node.alt || node.url;
        case 'link':
          return inlinePlainText(node.label);
        case 'strong':
        case 'em':
        case 'del':
          return inlinePlainText(node.children);
      }
    })
    .join('');
}

/** Estimates display width so table columns line up cleanly across header and rows. */
function displayUnits(text: string): number {
  let units = 0;
  for (const ch of text) {
    units += ch.charCodeAt(0) > 0x7f ? 1.85 : 1;
  }
  return units;
}

function computeColumnWidths(
  header: MarkdownInline[][],
  rows: MarkdownInline[][][],
): number[] {
  return header.map((headCell, col) => {
    let maxUnits = displayUnits(inlinePlainText(headCell));
    for (const row of rows) {
      const cell = row[col];
      if (cell) maxUnits = Math.max(maxUnits, displayUnits(inlinePlainText(cell)));
    }
    return Math.min(260, Math.max(76, Math.ceil(maxUnits * 8.2) + 22));
  });
}

function Block({
  block,
  palette,
  keyPrefix,
}: {
  block: MarkdownBlock;
  palette: Palette;
  keyPrefix: string;
}) {
  switch (block.type) {
    case 'heading': {
      const style = headingStyle(block.level);
      return (
        <Text
          selectable
          accessibilityRole="header"
          style={[style, { color: palette.tx }]}
        >
          {renderInlines(block.children, palette, style, keyPrefix)}
        </Text>
      );
    }
    case 'paragraph':
      return (
        <Text selectable style={[styles.paragraph, { color: palette.tx }]}>
          {renderInlines(block.children, palette, styles.paragraph, keyPrefix)}
        </Text>
      );
    case 'code':
      return (
        <View
          style={[
            styles.codeBox,
            { backgroundColor: palette.muted, borderColor: palette.hair },
          ]}
        >
          {block.lang ? (
            <View style={[styles.codeHead, { borderBottomColor: palette.hair }]}>
              <Text style={[styles.codeLang, { color: palette.tx2 }]}>{block.lang}</Text>
            </View>
          ) : null}
          <ScrollView
            horizontal
            style={styles.codeScroll}
            contentContainerStyle={styles.codeContent}
          >
            <Text selectable style={[styles.codeText, { color: palette.tx }]}>
              {block.value}
            </Text>
          </ScrollView>
        </View>
      );
    case 'blockquote':
      return (
        <View style={[styles.blockquote, { borderLeftColor: palette.hair2 }]}>
          {block.blocks.map((inner, index) => (
            <Block
              key={`${keyPrefix}-q-${index}`}
              block={inner}
              palette={palette}
              keyPrefix={`${keyPrefix}-q-${index}`}
            />
          ))}
        </View>
      );
    case 'list':
      return (
        <View style={styles.list}>
          {block.items.map((item, index) => {
            const marker =
              item.checked === true
                ? '☑'
                : item.checked === false
                  ? '☐'
                  : block.ordered
                    ? `${block.start + index}.`
                    : '•';
            return (
              <View key={`${keyPrefix}-li-${index}`} style={styles.listItem}>
                <Text
                  style={[
                    block.ordered ? styles.orderedMarker : styles.bulletMarker,
                    { color: palette.tx2 },
                  ]}
                >
                  {marker}
                </Text>
                <View style={styles.listBody}>
                  {item.blocks.map((inner, bIdx) => (
                    <Block
                      key={`${keyPrefix}-li-${index}-${bIdx}`}
                      block={inner}
                      palette={palette}
                      keyPrefix={`${keyPrefix}-li-${index}-${bIdx}`}
                    />
                  ))}
                </View>
              </View>
            );
          })}
        </View>
      );
    case 'table': {
      const colWidths = computeColumnWidths(block.header, block.rows);
      return (
        <ScrollView horizontal style={styles.tableScroll}>
          <View style={[styles.table, { borderColor: palette.hair2 }]}>
            <View style={[styles.tableRow, { backgroundColor: palette.muted }]}>
              {block.header.map((cell, col) => (
                <View
                  key={`${keyPrefix}-th-${col}`}
                  style={[
                    styles.tableCell,
                    { width: colWidths[col] },
                    col > 0 && {
                      borderLeftWidth: StyleSheet.hairlineWidth,
                      borderLeftColor: palette.hair2,
                    },
                  ]}
                >
                  <Text
                    selectable
                    style={[
                      styles.tableHeadText,
                      { color: palette.tx, textAlign: alignStyle(block.align[col]) },
                    ]}
                  >
                    {renderInlines(cell, palette, styles.tableHeadText, `${keyPrefix}-th-${col}`)}
                  </Text>
                </View>
              ))}
            </View>
            {block.rows.map((row, rIdx) => (
              <View
                key={`${keyPrefix}-tr-${rIdx}`}
                style={[
                  styles.tableRow,
                  { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.hair2 },
                ]}
              >
                {row.map((cell, col) => (
                  <View
                    key={`${keyPrefix}-td-${rIdx}-${col}`}
                    style={[
                      styles.tableCell,
                      { width: colWidths[col] },
                      col > 0 && {
                        borderLeftWidth: StyleSheet.hairlineWidth,
                        borderLeftColor: palette.hair2,
                      },
                    ]}
                  >
                    <Text
                      selectable
                      style={[
                        styles.tableCellText,
                        { color: palette.tx, textAlign: alignStyle(block.align[col]) },
                      ]}
                    >
                      {renderInlines(
                        cell,
                        palette,
                        styles.tableCellText,
                        `${keyPrefix}-td-${rIdx}-${col}`,
                      )}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      );
    }
    case 'hr':
      return <View style={[styles.hr, { backgroundColor: palette.hair2 }]} />;
  }
}

export const MarkdownView = memo(function MarkdownView({ text }: { text: string }) {
  const palette = usePalette();
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <View style={styles.root}>
      {blocks.map((block, index) => (
        <Block key={index} block={block} palette={palette} keyPrefix={`b-${index}`} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  root: { gap: 8 },
  paragraph: { fontSize: 15.5, lineHeight: 23 },
  h1: { fontSize: 20, lineHeight: 27, fontWeight: '700', marginTop: 6 },
  h2: { fontSize: 18, lineHeight: 25, fontWeight: '700', marginTop: 4 },
  h3: { fontSize: 16.5, lineHeight: 23, fontWeight: '700', marginTop: 2 },
  h4: { fontSize: 15.5, lineHeight: 22, fontWeight: '700', marginTop: 2 },
  strong: { fontWeight: '700' },
  em: { fontStyle: 'italic' },
  del: { textDecorationLine: 'line-through' },
  inlineCode: { fontFamily: mono, fontSize: 13.5 },
  link: { textDecorationLine: 'underline' },
  unsafeLink: { fontWeight: '500' },
  imageAlt: { fontStyle: 'italic' },
  codeBox: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  codeHead: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  codeLang: { fontFamily: mono, fontSize: 11.5 },
  codeScroll: { maxHeight: 360 },
  codeContent: { padding: 10 },
  codeText: { fontFamily: mono, fontSize: 12.5, lineHeight: 18 },
  blockquote: { borderLeftWidth: 2, paddingLeft: 10, gap: 6, opacity: 0.9 },
  list: { gap: 4 },
  listItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  bulletMarker: { width: 16, fontSize: 15.5, lineHeight: 23, textAlign: 'center' },
  orderedMarker: { minWidth: 20, fontSize: 15, lineHeight: 23, textAlign: 'right' },
  listBody: { flex: 1, gap: 4 },
  tableScroll: { marginVertical: 2 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 6, overflow: 'hidden' },
  tableRow: { flexDirection: 'row' },
  tableCell: { paddingHorizontal: 10, paddingVertical: 6, flexShrink: 0 },
  tableHeadText: { fontSize: 13.5, lineHeight: 19, fontWeight: '700' },
  tableCellText: { fontSize: 13.5, lineHeight: 19 },
  hr: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
});
