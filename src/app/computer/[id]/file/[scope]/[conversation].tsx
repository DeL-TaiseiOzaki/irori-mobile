import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { baseName, viewerMayLoad, viewerPage } from '../../../../../core/files';
import { L } from '../../../../../core/i18n';
import {
  sendFile,
  viewedLink,
  type FromFileView,
  type ToFileView,
} from '../../../../../core/shared';
import { Button, Empty } from '../../../../../ui/kit';
import { useSession, useSessionState } from '../../../../../ui/session';
import { usePalette } from '../../../../../ui/theme';
import { messageOf } from '../../../../../ui/toast';

/*
 * One file a conversation made (ADR 111). The page that shows files stands in a web view and asks
 * the network for nothing but itself; the app hands it the file as it comes from the computer. A
 * web page shown there can also send this screen words, so all they do is offer an address.
 */

export default function File() {
  const { scope, conversation, workspace, vault, path } = useLocalSearchParams<{
    scope: string;
    conversation: string;
    workspace?: string;
    vault: string;
    path: string;
  }>();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const session = useSession();
  const { language } = useSessionState();
  const web = useRef<WebView<object>>(null);
  const waiting = useRef<ToFileView[]>([]);
  const ready = useRef(false);
  const offering = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [part, setPart] = useState(0);
  const [shown, setShown] = useState(false);
  const [problem, setProblem] = useState<string>();

  const tell = useCallback((message: ToFileView) => {
    if (ready.current)
      web.current?.injectJavaScript(
        `window.postMessage(${JSON.stringify(message)}, location.origin);true;`,
      );
    else waiting.current.push(message);
  }, []);

  useEffect(() => {
    let live = true;
    waiting.current = [];
    ready.current = false;
    setPart(0);
    setShown(false);
    setProblem(undefined);
    sendFile(
      (input) => session.file(input),
      {
        scopeId: scope,
        conversationId: conversation,
        ...(workspace && { workspaceId: workspace }),
        file: { scopeId: vault, path },
      },
      language,
      tell,
      setPart,
      () => live,
    ).then(
      () => live && setShown(true),
      (error) => live && setProblem(messageOf(error)),
    );
    return () => {
      live = false;
    };
    // A change of language alone does not fetch the file again.
  }, [session, scope, conversation, workspace, vault, path, attempt, tell]);

  const hear = (event: WebViewMessageEvent) => {
    let message: Partial<FromFileView> | null;
    try {
      message = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (message?.irori === 'view-ready' && !ready.current) {
      ready.current = true;
      for (const held of waiting.current.splice(0)) tell(held);
    } else if (message?.irori === 'view-link') {
      const url = viewedLink(message.url);
      if (!url || offering.current) return;
      offering.current = true;
      const done = () => {
        offering.current = false;
      };
      Alert.alert(
        L('リンクを開く', 'Open a link'),
        url,
        [
          { text: L('閉じる', 'Close'), style: 'cancel', onPress: done },
          {
            text: L('開く', 'Open'),
            onPress: () => {
              done();
              void Linking.openURL(url).catch(() => {});
            },
          },
        ],
        { cancelable: true, onDismiss: done },
      );
    }
  };
  const unreachable = () =>
    setProblem(
      L(
        'ファイルを表示する画面を読み込めませんでした。インターネットへの接続を確認してください。',
        'The page that shows files could not be loaded. Check the internet connection.',
      ),
    );

  return (
    <View style={[styles.screen, { paddingBottom: insets.bottom }]}>
      <Stack.Screen options={{ title: baseName(path) }} />
      {problem ? (
        <View style={styles.failure}>
          <Empty text={problem} />
          <Button
            label={L('もう一度試す', 'Try again')}
            onPress={() => setAttempt(attempt + 1)}
          />
        </View>
      ) : (
        <>
          {shown ? null : (
            <Text accessibilityLiveRegion="polite" style={[styles.status, { color: palette.tx2 }]}>
              {L(
                `読み込んでいます… ${Math.round(part * 100)}%`,
                `Loading… ${Math.round(part * 100)}%`,
              )}
            </Text>
          )}
          <WebView<object>
            key={attempt}
            ref={web}
            testID="file-view"
            source={{ uri: viewerPage }}
            // Every address comes to the check below; one left out here would open outside the app.
            originWhitelist={['*']}
            onShouldStartLoadWithRequest={({ url }) => viewerMayLoad(url)}
            onMessage={hear}
            onError={unreachable}
            onHttpError={unreachable}
            onRenderProcessGone={() =>
              setProblem(
                L(
                  'このファイルはこのスマートフォンで表示しきれませんでした。',
                  'This file was too much for this phone to show.',
                ),
              )
            }
            setSupportMultipleWindows={false}
            allowFileAccess={false}
            domStorageEnabled={false}
            sharedCookiesEnabled={false}
            thirdPartyCookiesEnabled={false}
            mixedContentMode="never"
            style={{ flex: 1, backgroundColor: palette.bg }}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  status: { fontSize: 13, textAlign: 'center', paddingVertical: 8 },
  failure: { padding: 16, gap: 8 },
});
