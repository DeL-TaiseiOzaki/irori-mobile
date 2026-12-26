import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { baseName, viewName } from '../../../../../core/files';
import { L } from '../../../../../core/i18n';
import type { RemoteFile } from '../../../../../core/shared';
import { Button, ConnectionBanner, Empty, List, Row, Section } from '../../../../../ui/kit';
import { useSession, useSessionState } from '../../../../../ui/session';
import { messageOf } from '../../../../../ui/toast';

/* What a conversation made or changed, and what its replies link to, the newest first. */

export default function Files() {
  const { id, scope, conversation, workspace } = useLocalSearchParams<{
    id: string;
    scope: string;
    conversation: string;
    workspace?: string;
  }>();
  const router = useRouter();
  const session = useSession();
  const state = useSessionState();
  const [files, setFiles] = useState<RemoteFile[]>();
  const [problem, setProblem] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      session.files(scope, conversation, workspace).then(
        (list) => {
          setFiles(list);
          setProblem(undefined);
        },
        (error) => setProblem(messageOf(error)),
      ),
    [session, scope, conversation, workspace],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const rows = (list: RemoteFile[]) => (
    <List>
      {list.map((file, index) => {
        const name = baseName(file.path);
        const folder = file.path.slice(0, -name.length - 1);
        return (
          <Row
            key={`${file.scopeId}/${file.path}`}
            first={index === 0}
            title={name}
            meta={`${viewName(file.view)} · ${[file.vault, folder].filter(Boolean).join(' / ')}`}
            onPress={
              file.view
                ? () =>
                    router.push({
                      pathname: '/computer/[id]/file/[scope]/[conversation]',
                      params: {
                        id,
                        scope,
                        conversation,
                        ...(workspace && { workspace }),
                        vault: file.scopeId,
                        path: file.path,
                      },
                    })
                : undefined
            }
          />
        );
      })}
    </List>
  );
  const made = files?.filter((file) => !file.linked) ?? [];
  const linked = files?.filter((file) => file.linked) ?? [];

  return (
    <>
      <Stack.Screen options={{ title: L('ファイル', 'Files') }} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
          />
        }
      >
        <ConnectionBanner connection={state.connection} problem={state.problem} />
        {problem ? (
          <View style={styles.failure}>
            <Empty text={problem} />
            <Button label={L('もう一度試す', 'Try again')} onPress={() => void load()} />
          </View>
        ) : null}
        {made.length ? (
          <Section title={L('作った・変更したファイル', 'Made or changed')}>{rows(made)}</Section>
        ) : null}
        {linked.length ? (
          <Section title={L('返信にリンクのあるファイル', 'Linked in a reply')}>
            {rows(linked)}
          </Section>
        ) : null}
        {files && !files.length && !problem ? (
          <Empty
            text={L(
              'この会話で作ったファイルは、まだありません。',
              'This conversation has made no files yet.',
            )}
          />
        ) : null}
        {!files && !problem ? <Empty text={L('読み込んでいます…', 'Loading…')} /> : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 40 },
  failure: { paddingHorizontal: 16, gap: 8 },
});
