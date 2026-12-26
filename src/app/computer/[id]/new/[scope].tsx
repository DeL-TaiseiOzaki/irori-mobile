import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { L } from '../../../../core/i18n';
import type { AgentId } from '../../../../core/shared';
import { Composer, KeyboardSpace } from '../../../../ui/composer';
import { ConnectionBanner, Empty } from '../../../../ui/kit';
import { useSession, useSessionState } from '../../../../ui/session';
import { usePalette } from '../../../../ui/theme';

/*
 * A new conversation. A vault agent's runs in the standard access and its requests
 * come here; the irori agent's runs in full access, as in the desktop's window
 * (irori ADR 110), which the screen says before the first instruction.
 */

export default function NewConversation() {
  const { id, scope, workspace } = useLocalSearchParams<{
    id: string;
    scope: string;
    workspace?: string;
  }>();
  const palette = usePalette();
  const router = useRouter();
  const session = useSession();
  const state = useSessionState();
  // Which CLIs an SSH host has is not known here: the host says so as the run starts.
  const far = !!state.hello?.vaults.some((vault) => vault.scopeId === scope && vault.host);
  const agents = state.hello?.agents.filter((agent) => far || agent.available) ?? [];
  const isIrori = !!workspace && session.isIroriAgent(scope);
  const recent = session.rowsOf(scope, workspace)?.[0]?.agent;
  const [picked, setPicked] = useState<AgentId>();
  const agent = picked ?? (agents.some((item) => item.id === recent) ? recent : agents[0]?.id);
  const workspaceLabel = session.workspaceName(workspace) ?? L('ワークスペース', 'Workspace');

  return (
    <KeyboardSpace>
      <Stack.Screen options={{ title: L('新しい会話', 'New conversation') }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ConnectionBanner connection={state.connection} problem={state.problem} />
        {agents.length ? (
          <Text style={[styles.hint, { color: palette.tx2 }]}>
            {isIrori
              ? L(
                  `${workspaceLabel} の irori agent と新しい会話を始めます。パソコンと同じく、許可を確認せずにフルアクセスで実行され、このワークスペースの vault に作業を渡せます。`,
                  `Starts a new conversation with ${workspaceLabel}’s irori agent. As on the computer it runs in full access without asking for permission, and can hand work to this workspace’s vaults.`,
                )
              : L(
                  `${session.vaultName(scope)} の vault agent と新しい会話を始めます。標準のアクセスで実行され、許可の確認はこの画面に届きます。`,
                  `Starts a new conversation with ${session.vaultName(scope)}’s vault agent. It runs in the standard access, and its permission requests come here.`,
                )}
          </Text>
        ) : (
          <Empty
            text={L(
              'このパソコンで使える CLI がありません。',
              'No CLI is available on this computer.',
            )}
          />
        )}
      </ScrollView>
      {agents.length ? (
        <Composer
          placeholder={L('最初の指示を書く…', 'Write the first instruction…')}
          autoFocus
          above={
            <View style={styles.agents} accessibilityRole="radiogroup" accessibilityLabel="CLI">
              <Text style={[styles.agentsLabel, { color: palette.tx2 }]}>CLI</Text>
              {agents.map((item) => {
                const chosen = item.id === agent;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: chosen }}
                    onPress={() => setPicked(item.id)}
                    style={[
                      styles.agent,
                      chosen
                        ? { backgroundColor: palette.solid, borderColor: palette.solid }
                        : { borderColor: palette.hair2 },
                    ]}
                    testID={`agent-${item.id}`}
                  >
                    <Text style={{ color: chosen ? palette.onSolid : palette.tx, fontSize: 13 }}>
                      {item.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          }
          onSend={async (prompt) => {
            if (!agent) return;
            const result = await session.send({
              scopeId: scope,
              ...(workspace && { workspaceId: workspace }),
              agent,
              prompt,
            });
            router.replace({
              pathname: '/computer/[id]/conversation/[scope]/[conversation]',
              params: {
                id,
                scope,
                conversation: result.conversationId,
                ...(workspace && { workspace }),
              },
            });
          }}
        />
      ) : null}
    </KeyboardSpace>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 20 },
  hint: { fontSize: 15, lineHeight: 22, padding: 16 },
  agents: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  agentsLabel: { fontSize: 12, marginRight: 2 },
  agent: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
});
