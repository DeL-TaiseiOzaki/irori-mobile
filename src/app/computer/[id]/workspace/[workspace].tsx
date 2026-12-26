import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { L } from '../../../../core/i18n';
import { elapsedLabel, pendingLabel } from '../../../../core/list-labels';
import { vaultHostLabel, workspacesOf } from '../../../../core/workspaces';
import {
  Badge,
  Busy,
  Button,
  ConnectionBanner,
  Empty,
  Idle,
  List,
  Row,
  Section,
  Segmented,
  Tile,
} from '../../../../ui/kit';
import { useSession, useSessionState } from '../../../../ui/session';
import { usePalette } from '../../../../ui/theme';
import { messageOf, useToast } from '../../../../ui/toast';

/*
 * A workspace view closer to the desktop: `irori agent` conversations for this
 * workspace are the primary tab, with a switch to the workspace's vaults. When
 * connected to an older desktop without workspace irori-agent support, it falls
 * back gracefully to the workspace's vaults.
 */

type WorkspaceTab = 'agent' | 'vaults';

export default function WorkspaceScreen() {
  const { id, workspace: workspaceParam } = useLocalSearchParams<{
    id: string;
    workspace: string;
  }>();
  const palette = usePalette();
  const router = useRouter();
  const toast = useToast();
  const session = useSession();
  const state = useSessionState();
  const [tab, setTab] = useState<WorkspaceTab>('agent');
  const [refreshing, setRefreshing] = useState(false);

  const workspace = useMemo(
    () =>
      state.hello
        ? workspacesOf(state.hello).workspaces.find((item) => item.id === workspaceParam)
        : undefined,
    [state.hello, workspaceParam],
  );
  const iroriScopeId = state.hello?.iroriAgent?.scopeId;
  const supportsAgent = !!(workspace?.iroriAgentSupported && iroriScopeId);
  const showingAgent = supportsAgent && tab === 'agent';
  const rows =
    showingAgent && iroriScopeId
      ? session.rowsOf(iroriScopeId, workspace.id)?.filter((row) => !row.archived)
      : undefined;

  const load = useCallback(() => {
    if (!supportsAgent || !iroriScopeId || !workspace?.iroriAgentReady) return Promise.resolve();
    return session.loadRows(iroriScopeId, workspace.id).catch((error) => toast(messageOf(error)));
  }, [session, supportsAgent, iroriScopeId, workspace?.id, workspace?.iroriAgentReady, toast]);

  useFocusEffect(
    useCallback(() => {
      if (showingAgent && iroriScopeId && workspace?.iroriAgentReady) {
        session.watch(iroriScopeId, workspace.id);
        void load();
        return () => session.watch(undefined);
      }
      session.watch(undefined);
      return undefined;
    }, [session, showingAgent, iroriScopeId, workspace?.id, workspace?.iroriAgentReady, load]),
  );

  const canCreate = showingAgent && !!workspace?.iroriAgentReady && !!iroriScopeId;
  const headerRight = canCreate
    ? () => (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() =>
            router.push({
              pathname: '/computer/[id]/new/[scope]',
              params: { id, scope: iroriScopeId, workspace: workspace.id },
            })
          }
          testID="new-conversation"
        >
          <Text style={[styles.action, { color: palette.tx }]}>{L('新しい会話', 'New')}</Text>
        </Pressable>
      )
    : undefined;

  const vaultList = workspace ? (
    workspace.vaults.length ? (
      <List>
        {workspace.vaults.map((vault, index) => {
          const active = state.activity.runs.filter((run) => run.scopeId === vault.scopeId).length;
          return (
            <Row
              key={vault.scopeId}
              first={index === 0}
              leading={<Tile text={vault.name} />}
              title={vault.name}
              meta={vaultHostLabel(vault)}
              trailing={
                active ? <Badge text={L(`${active} 件実行中`, `${active} running`)} /> : undefined
              }
              onPress={() =>
                router.push({
                  pathname: '/computer/[id]/vault/[scope]',
                  params: { id, scope: vault.scopeId },
                })
              }
              testID={`vault-${vault.scopeId}`}
            />
          );
        })}
      </List>
    ) : (
      <Empty text={L('このワークスペースに vault はありません。', 'No vaults in this workspace.')} />
    )
  ) : null;

  if (!state.hello) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: L('ワークスペース', 'Workspace') }} />
        <Busy size="large" />
      </View>
    );
  }

  if (!workspace) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Stack.Screen options={{ title: L('ワークスペース', 'Workspace') }} />
        <ConnectionBanner connection={state.connection} problem={state.problem} />
        <Empty text={L('ワークスペースが見つかりません。', 'Workspace not found.')} />
      </ScrollView>
    );
  }

  const tabs = supportsAgent ? (
    <Segmented
      testIDPrefix="workspace-tab"
      value={tab}
      onChange={setTab}
      options={[
        { value: 'agent', label: 'irori agent' },
        { value: 'vaults', label: `vault (${workspace.vaults.length})` },
      ]}
    />
  ) : null;

  if (showingAgent && workspace.iroriAgentReady && iroriScopeId) {
    return (
      <>
        <Stack.Screen options={{ title: workspace.name, headerRight }} />
        <FlatList
          data={rows ?? []}
          keyExtractor={(row) => row.id}
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <>
              <ConnectionBanner connection={state.connection} problem={state.problem} />
              {tabs}
            </>
          }
          ListEmptyComponent={
            rows ? (
              <Empty text={L('会話はまだありません。', 'No conversations yet.')} />
            ) : (
              <Empty text={L('読み込んでいます…', 'Loading…')} />
            )
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load().finally(() => setRefreshing(false));
              }}
            />
          }
          renderItem={({ item: row, index }) => (
            <Row
              first={index === 0}
              leading={row.running ? <Busy /> : <Idle />}
              title={row.pinned ? `📌 ${row.title}` : row.title}
              meta={[
                session.agentName(row.agent),
                elapsedLabel(row.updatedAt, L),
                pendingLabel(row.queued, L),
              ]
                .filter(Boolean)
                .join(' · ')}
              onPress={() =>
                router.push({
                  pathname: '/computer/[id]/conversation/[scope]/[conversation]',
                  params: {
                    id,
                    scope: iroriScopeId,
                    conversation: row.id,
                    workspace: workspace.id,
                  },
                })
              }
            />
          )}
        />
      </>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void session
              .refresh()
              .catch((error) => toast(messageOf(error)))
              .finally(() => setRefreshing(false));
          }}
        />
      }
    >
      <Stack.Screen options={{ title: workspace.name }} />
      <ConnectionBanner connection={state.connection} problem={state.problem} />
      {tabs}
      {showingAgent && !workspace.iroriAgentReady ? (
        <View style={styles.notice}>
          <Text style={[styles.noticeText, { color: palette.tx2 }]}>
            {L(
              'このワークスペースの irori agent はまだセットアップされていません。パソコンの irori で準備すると、ここから対話できます。',
              'The irori agent is not set up for this workspace yet. Set it up in irori on the computer to chat here.',
            )}
          </Text>
          <Button
            label={L('vault を開く', 'Open vaults')}
            onPress={() => setTab('vaults')}
            testID="open-vaults-tab"
          />
        </View>
      ) : (
        <>
          {!supportsAgent ? (
            <Text style={[styles.legacyNote, { color: palette.tx2 }]}>
              {L(
                'パソコンの irori を更新すると、ワークスペース単位の irori agent 対話が使えます。',
                'Update irori on the computer to chat with the workspace irori agent here.',
              )}
            </Text>
          ) : null}
          <Section title="vault">{vaultList}</Section>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingBottom: 40 },
  action: { fontSize: 15, fontWeight: '600' },
  notice: { paddingHorizontal: 16, paddingTop: 20, gap: 14 },
  noticeText: { fontSize: 15, lineHeight: 22 },
  legacyNote: { fontSize: 13, lineHeight: 19, paddingHorizontal: 16, paddingTop: 12 },
});
