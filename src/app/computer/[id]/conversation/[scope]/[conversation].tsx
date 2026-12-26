import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { L } from '../../../../../core/i18n';
import { transcript } from '../../../../../core/transcript';
import { Composer, KeyboardSpace } from '../../../../../ui/composer';
import { Busy, ConnectionBanner } from '../../../../../ui/kit';
import { FileLinks } from '../../../../../ui/made-files';
import { ReplyImages } from '../../../../../ui/reply-image';
import { RequestCard } from '../../../../../ui/request-card';
import { useSession, useSessionState } from '../../../../../ui/session';
import { usePalette } from '../../../../../ui/theme';
import { messageOf, useToast } from '../../../../../ui/toast';
import { TranscriptRow } from '../../../../../ui/transcript-view';

/*
 * A conversation as it unfolds on the desktop: the transcript, newest at the
 * foot; what the agent waits on; a way to stop the run and to say more.
 */

export default function Conversation() {
  const {
    id,
    scope,
    conversation: conversationId,
    workspace,
  } = useLocalSearchParams<{
    id: string;
    scope: string;
    conversation: string;
    workspace?: string;
  }>();
  const router = useRouter();
  const palette = usePalette();
  const toast = useToast();
  const session = useSession();
  const state = useSessionState();
  const open =
    state.conversation?.conversationId === conversationId ? state.conversation : undefined;

  useEffect(() => {
    const opening = workspace
      ? session.open(scope, conversationId, workspace)
      : session.open(scope, conversationId);
    void opening.catch((error) => toast(messageOf(error)));
    return () => session.leave(conversationId);
  }, [session, scope, conversationId, workspace, toast]);

  // The list is drawn upside down so that it starts, and stays, at its newest line.
  const items = useMemo(() => transcript(open?.events ?? []).reverse(), [open?.events]);
  const online = state.connection === 'connected';
  const images = useMemo(
    () => ({
      load: (src: string, reply?: string) =>
        session.image(scope, conversationId, src, { reply, workspaceId: workspace }),
      online,
    }),
    [session, scope, conversationId, workspace, online],
  );
  const files = useMemo(() => {
    const params = { id, scope, conversation: conversationId, ...(workspace && { workspace }) };
    return {
      all: () => router.push({ pathname: '/computer/[id]/files/[scope]/[conversation]', params }),
      open: (file: { scopeId: string; path: string }) =>
        router.push({
          pathname: '/computer/[id]/file/[scope]/[conversation]',
          params: { ...params, vault: file.scopeId, path: file.path },
        }),
    };
  }, [router, id, scope, conversationId, workspace]);
  const title =
    open?.title ??
    session.conversationTitle(scope, conversationId, workspace) ??
    L('会話', 'Conversation');

  return (
    <KeyboardSpace>
      <Stack.Screen
        options={{
          title,
          headerRight: () => (
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={files.all}
                testID="files"
              >
                <Text style={[styles.action, { color: palette.tx }]}>{L('ファイル', 'Files')}</Text>
              </Pressable>
              {open?.running ? (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => {
                    const cancelling = workspace
                      ? session.cancel(scope, conversationId, workspace)
                      : session.cancel(scope, conversationId);
                    void cancelling.catch((error) => toast(messageOf(error)));
                  }}
                  style={[styles.stop, { borderColor: palette.hair2 }]}
                  testID="stop"
                >
                  <Text style={{ color: palette.tx, fontWeight: '600' }}>{L('停止', 'Stop')}</Text>
                </Pressable>
              ) : null}
            </View>
          ),
        }}
      />
      <ConnectionBanner connection={state.connection} problem={state.problem} />
      {open?.loading && !open.events.length ? (
        <View style={styles.center}>
          <Busy size="large" />
        </View>
      ) : (
        <ReplyImages.Provider value={images}>
          <FileLinks.Provider value={files}>
            <FlatList
              inverted
              data={items}
              keyExtractor={(item) => item.key}
              renderItem={({ item, index }) => (
                <TranscriptRow item={item} live={index === 0 && !!open?.running} />
              )}
              contentContainerStyle={styles.log}
              accessibilityLabel={L('会話', 'Conversation')}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={
                open?.running ? (
                  <View style={styles.working}>
                    <Busy />
                  </View>
                ) : undefined
              }
              ListFooterComponent={
                open?.earlier ? (
                  <Text style={[styles.earlier, { color: palette.tx2 }]}>
                    {L(
                      `それより前の ${open.earlier} 件はパソコンで見られます。`,
                      `${open.earlier} earlier events are on the computer.`,
                    )}
                  </Text>
                ) : undefined
              }
            />
          </FileLinks.Provider>
        </ReplyImages.Provider>
      )}
      {open?.requests.length ? (
        <ScrollView
          style={[styles.requests, { borderTopColor: palette.hair2 }]}
          contentContainerStyle={styles.requestsContent}
          keyboardShouldPersistTaps="handled"
        >
          {open.requests.map((event) => (
            <RequestCard
              key={event.requestId}
              event={event}
              onRespond={(allow, answers) => session.respond(event.requestId!, allow, answers)}
            />
          ))}
        </ScrollView>
      ) : null}
      <Composer
        placeholder={L('指示を書く…', 'Write an instruction…')}
        onSend={async (prompt) => {
          const result = await session.send({
            scopeId: scope,
            ...(workspace && { workspaceId: workspace }),
            conversationId,
            prompt,
          });
          if (result.queued)
            toast(
              L('実行中のため、終わったあとに送ります。', 'Queued: it is sent when the run ends.'),
              'info',
            );
        }}
      />
    </KeyboardSpace>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  log: { paddingHorizontal: 14, paddingVertical: 12 },
  working: { alignItems: 'flex-start', paddingVertical: 8 },
  earlier: { fontSize: 12, textAlign: 'center', marginVertical: 10 },
  requests: { maxHeight: '55%', borderTopWidth: StyleSheet.hairlineWidth, flexGrow: 0 },
  requestsContent: { padding: 12, gap: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  action: { fontSize: 15, fontWeight: '600' },
  stop: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 5 },
});
