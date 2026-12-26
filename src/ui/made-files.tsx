import { createContext, useContext } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { baseName, type MadeFile } from '../core/files';
import { L } from '../core/i18n';
import { usePalette } from './theme';

/* What a run made, at its end: a press opens it. */

/** Opens a file of the conversation on the screen, or the list of them all. */
export const FileLinks = createContext<
  { open: (file: MadeFile) => void; all: () => void } | undefined
>(undefined);

/** How many of a run's files are shown at its end; the rest are in the conversation's list. */
const shown = 3;

export function MadeList({ files }: { files: MadeFile[] }) {
  const palette = usePalette();
  const links = useContext(FileLinks);
  if (!links) return null;
  const box = { backgroundColor: palette.panel, borderColor: palette.hair2 };
  return (
    <View style={styles.list} accessibilityLabel={L('作ったファイル', 'Files made')}>
      {files.slice(0, shown).map((file) => (
        <Pressable
          key={`${file.scopeId}/${file.path}`}
          accessibilityRole="button"
          onPress={() => links.open(file)}
          style={({ pressed }) => [styles.file, box, pressed && { opacity: 0.75 }]}
        >
          <Text numberOfLines={1} style={[styles.name, { color: palette.tx }]}>
            {baseName(file.path)}
          </Text>
          <Text style={{ color: palette.tx2, fontSize: 18 }}>›</Text>
        </Pressable>
      ))}
      {files.length > shown ? (
        <Pressable
          accessibilityRole="button"
          onPress={links.all}
          style={({ pressed }) => [styles.more, pressed && { opacity: 0.75 }]}
        >
          <Text style={{ color: palette.tx2 }}>
            {L(`ほか ${files.length - shown} 件`, `${files.length - shown} more`)}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { alignSelf: 'stretch', gap: 6 },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderRadius: 12,
  },
  name: { flex: 1, fontSize: 16, fontWeight: '500' },
  more: { minHeight: 48, paddingHorizontal: 13, justifyContent: 'center' },
});
