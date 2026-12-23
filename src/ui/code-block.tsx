import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { L } from '../core/i18n';
import { mono, usePalette, type Palette } from './theme';

/* A block of code in a reply: its language, a copy button, and the code, a patch in its colours. */

const patchLanguage = /^(?:diff|patch)$/i;

function patchColor(line: string, palette: Palette) {
  if (/^(?:\+\+\+|---|diff |index )/.test(line)) return palette.tx2;
  if (line.startsWith('+')) return palette.ok;
  if (line.startsWith('-')) return palette.error;
  if (line.startsWith('@@')) return palette.tx2;
  return palette.tx;
}

export function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  const palette = usePalette();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  const lines = lang && patchLanguage.test(lang) ? code.split('\n') : undefined;
  return (
    <View style={[styles.box, { backgroundColor: palette.muted, borderColor: palette.hair }]}>
      <View style={styles.head}>
        <Text numberOfLines={1} style={[styles.lang, { color: palette.tx2 }]}>
          {lang ?? ''}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L('コードをコピー', 'Copy code')}
          hitSlop={8}
          onPress={() =>
            void Clipboard.setStringAsync(code).then(
              (done) => setCopied(done),
              () => {},
            )
          }
          style={styles.copy}
        >
          <Text style={[styles.copyText, { color: palette.tx2 }]}>
            {copied ? L('コピーしました', 'Copied') : L('コピー', 'Copy')}
          </Text>
        </Pressable>
      </View>
      <ScrollView horizontal contentContainerStyle={styles.content}>
        <Text selectable style={[styles.code, { color: palette.tx }]}>
          {lines
            ? lines.map((line, index) => (
                <Text key={index} style={{ color: patchColor(line, palette) }}>
                  {index < lines.length - 1 ? `${line}\n` : line}
                </Text>
              ))
            : code}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 12,
    paddingRight: 4,
    minHeight: 34,
  },
  lang: { fontSize: 12, lineHeight: 17, flexShrink: 1 },
  copy: { paddingHorizontal: 8, paddingVertical: 6 },
  copyText: { fontSize: 12, lineHeight: 17, fontWeight: '500' },
  content: { paddingHorizontal: 12, paddingBottom: 12, paddingTop: 0 },
  code: { fontFamily: mono, fontSize: 13, lineHeight: 20 },
});
