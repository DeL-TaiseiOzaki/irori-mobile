import { createContext, useContext, useEffect, useState } from 'react';
import {
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { L } from '../core/i18n';
import { safeWebUrl } from '../core/shared';
import { usePalette } from './theme';

/*
 * Pictures in a reply: a file of the vault, which the paired desktop reads and
 * sends. One on the web stays a link, as on the desktop, so opening a
 * conversation tells no server that it was read.
 */

/** Reads the image `src` names in the reply `reply`, as a data URI. */
export type LoadImage = (src: string, reply?: string) => Promise<string>;

/** How the replies on this screen get their pictures, and whether asking can work now. */
export const ReplyImages = createContext<{ load: LoadImage; online: boolean } | undefined>(
  undefined,
);

type Size = { width: number; height: number };
/** Sizes seen, so a picture scrolled back to takes its place at once. */
const sizes = new Map<string, Size>();
const tallest = 420;
const inlineData = /^data:image\/(?:png|jpeg|gif|webp);base64,/;

const nameOf = (src: string) => {
  const name = src.split(/[\\/]/).at(-1) || src;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
};

export function ReplyImage({
  src,
  alt,
  width,
  live,
  reply,
}: {
  src: string;
  alt: string;
  /** The room it has. */
  width: number;
  /** The reply is still arriving: the desktop may not know its pictures yet. */
  live: boolean;
  /** The reply it is in. */
  reply?: string;
}) {
  const palette = usePalette();
  const source = useContext(ReplyImages);
  const web = safeWebUrl(src);
  const own = inlineData.test(src);
  const [uri, setUri] = useState(own ? src : undefined);
  const [failed, setFailed] = useState(false);
  const [size, setSize] = useState(sizes.get(src));
  const [open, setOpen] = useState(false);
  const load = source?.load;
  const online = source?.online ?? false;

  useEffect(() => {
    if (uri || web || own || !load || !online) return;
    let current = true;
    setFailed(false);
    load(src, reply).then(
      (loaded) => current && setUri(loaded),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
    // Asked for again when the reply has ended and when the connection is back.
  }, [uri, web, own, load, online, src, reply, live]);

  const label = alt || nameOf(src);
  if (web)
    return (
      <Text
        accessibilityRole="link"
        onPress={() => void Linking.openURL(web).catch(() => {})}
        style={[styles.link, { color: palette.tx, textDecorationColor: palette.hair2 }]}
      >
        {alt || web}
      </Text>
    );
  if (!uri)
    return (
      <View style={[styles.wait, { backgroundColor: palette.muted }]} testID="reply-image-wait">
        <Text numberOfLines={2} style={[styles.waitText, { color: palette.tx2 }]}>
          {label}
        </Text>
        <Text style={[styles.note, { color: palette.tx2 }]}>
          {(failed || !load) && !live
            ? L('この画像はパソコンで見られます', 'This image is on the computer')
            : L('読み込み中…', 'Loading…')}
        </Text>
      </View>
    );
  // Never larger than it is, than the column inside its border, or than a screen's better part.
  const room = width - 2 * StyleSheet.hairlineWidth;
  const scale = size ? Math.min(1, room / size.width, tallest / size.height) : 1;
  const shown = size
    ? { width: size.width * scale, height: size.height * scale }
    : { width: room, height: room * 0.6 };
  const caption = alt && alt !== src && alt !== nameOf(src) ? alt : '';
  return (
    <View style={styles.figure}>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        style={[styles.frame, { borderColor: palette.hair, backgroundColor: palette.muted }]}
        testID="reply-image"
      >
        <Image
          source={{ uri }}
          resizeMode="contain"
          style={shown}
          onLoad={({ nativeEvent }) => {
            const loaded = nativeEvent.source;
            if (!loaded?.width || !loaded.height) return;
            const natural = { width: loaded.width, height: loaded.height };
            if (!own) sizes.set(src, natural);
            setSize(natural);
          }}
          onError={() => {
            if (own) return;
            setUri(undefined);
            setFailed(true);
          }}
        />
      </Pressable>
      {caption ? <Text style={[styles.caption, { color: palette.tx2 }]}>{caption}</Text> : null}
      {open ? <Viewer uri={uri} label={label} size={size} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

/** One picture over the whole screen: fitted to it, or larger and scrolled when pressed. */
function Viewer({
  uri,
  label,
  size,
  onClose,
}: {
  uri: string;
  label: string;
  size?: Size;
  onClose: () => void;
}) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [large, setLarge] = useState(false);
  const natural = size ?? { width: window.width, height: window.height };
  const fit = Math.min(window.width / natural.width, window.height / natural.height);
  const scale = large ? Math.max(fit * 2.5, Math.min(1, fit * 5)) : fit;
  return (
    <Modal visible transparent={false} animationType="fade" onRequestClose={onClose}>
      <View style={styles.viewer}>
        <ScrollView contentContainerStyle={styles.fill}>
          <ScrollView horizontal contentContainerStyle={styles.fill}>
            <Pressable
              accessibilityRole="imagebutton"
              accessibilityLabel={label}
              accessibilityHint={
                large ? L('画面に合わせる', 'Fit to the screen') : L('拡大する', 'Enlarge')
              }
              onPress={() => setLarge(!large)}
            >
              <Image
                source={{ uri }}
                resizeMode="contain"
                style={{ width: natural.width * scale, height: natural.height * scale }}
              />
            </Pressable>
          </ScrollView>
        </ScrollView>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L('閉じる', 'Close')}
          hitSlop={8}
          onPress={onClose}
          style={[styles.close, { top: insets.top + 10 }]}
          testID="reply-image-close"
        >
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  figure: { gap: 6, alignItems: 'flex-start' },
  frame: { borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  caption: { fontSize: 13, lineHeight: 19 },
  link: { fontSize: 16, lineHeight: 26, textDecorationLine: 'underline' },
  wait: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, gap: 2 },
  waitText: { fontSize: 14, lineHeight: 20 },
  note: { fontSize: 12, lineHeight: 17 },
  viewer: { flex: 1, backgroundColor: '#0b0c0e' },
  fill: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  close: {
    position: 'absolute',
    right: 12,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff29',
  },
  closeText: { color: '#ffffff', fontSize: 17, lineHeight: 22 },
});
