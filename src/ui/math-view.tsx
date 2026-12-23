import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { MarkdownInline } from '../core/markdown';
import { drawingMargin, drawMath, type Drawing } from '../core/math';
import { mono, usePalette } from './theme';

/*
 * Formulas in a reply. MathJax's drawing is laid out in em, so it follows the text
 * around it; one it cannot read shows as the agent wrote it.
 */

/** A formula's em beside the text's: Computer Modern is small next to Roboto and Japanese. */
const inlineScale = 1.1;
const displayScale = 1.18;
/** How far a formula set apart is drawn smaller to fit before it scrolls instead. */
const smallest = 0.82;

/** The drawing over a box of the formula's own size, its strokes free to pass the edge. */
function Strokes({ drawing, em, color }: { drawing: Drawing; em: number; color: string }) {
  const place = {
    left: -drawingMargin * em,
    top: -drawingMargin * em,
    width: (drawing.width + 2 * drawingMargin) * em,
    height: (drawing.height + drawing.depth + 2 * drawingMargin) * em,
  };
  return (
    <View pointerEvents="none" style={[styles.strokes, place]}>
      <SvgXml xml={drawing.svg} width={place.width} height={place.height} color={color} />
    </View>
  );
}

/**
 * A formula in a line of text. A view in a line stands on the text's baseline, so
 * its box is what lies above that, and what lies below hangs out of it.
 */
export function InlineMath({
  tex,
  source,
  size,
  color,
}: {
  tex: string;
  source: string;
  size: number;
  color: string;
}) {
  const drawing = drawMath(tex, false);
  if (!drawing) return <Text>{source}</Text>;
  const em = size * inlineScale;
  return (
    <View
      accessible
      accessibilityLabel={tex}
      style={{ width: drawing.width * em, height: Math.max(drawing.height * em, 1) }}
    >
      <Strokes drawing={drawing} em={em} color={color} />
    </View>
  );
}

/** How wide a formula in a line is, or 0 when its source shows. */
export function inlineMathWidth(tex: string, size: number) {
  return (drawMath(tex, false)?.width ?? 0) * size * inlineScale;
}

/**
 * The line height text needs so that its formulas clear the lines around them.
 * Android gives every line of a text the one height, so the tallest decides.
 */
export function lineHeightFor(nodes: MarkdownInline[], style: TextStyle) {
  const size = style.fontSize ?? 16;
  const base = style.lineHeight ?? size * 1.5;
  let needed = base;
  const visit = (node: MarkdownInline) => {
    if (node.type === 'math') {
      const drawing = drawMath(node.tex, false);
      if (!drawing) return;
      const em = size * inlineScale;
      // The font's own reach; half of what is left goes above it and half below.
      const above = Math.max(drawing.height * em, size * 0.93);
      const below = size * 0.25;
      needed = Math.max(
        needed,
        above + below + 2 * Math.max(0, drawing.depth * em - below) + size * 0.2,
      );
    } else if ('children' in node) node.children.forEach(visit);
    else if (node.type === 'link') node.label.forEach(visit);
  };
  nodes.forEach(visit);
  return Math.ceil(needed);
}

/** A formula on a line of its own, in the middle, scrolling when it is too wide. */
export function DisplayMath({
  tex,
  source,
  size,
  width,
}: {
  tex: string;
  source: string;
  size: number;
  /** The room it has. */
  width: number;
}) {
  const palette = usePalette();
  const drawing = useMemo(() => drawMath(tex, true), [tex]);
  if (!drawing)
    return (
      <Text selectable style={[styles.source, { color: palette.tx2 }]}>
        {source.trim()}
      </Text>
    );
  const full = size * displayScale;
  const fitting = (width - 2) / (drawing.width * full);
  const em = fitting < 1 && fitting >= smallest ? full * fitting : full;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={fitting < smallest}
      style={styles.scroll}
      contentContainerStyle={styles.content}
    >
      <View
        accessible
        accessibilityLabel={tex}
        style={{ width: drawing.width * em, height: (drawing.height + drawing.depth) * em }}
      >
        <Strokes drawing={drawing} em={em} color={palette.tx} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strokes: { position: 'absolute' },
  source: { fontFamily: mono, fontSize: 13.5, lineHeight: 20 },
  scroll: { flexGrow: 0 },
  content: { flexGrow: 1, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 1 },
});
