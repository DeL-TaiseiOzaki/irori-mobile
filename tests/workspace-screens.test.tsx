import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { setLanguage } from '../src/core/i18n';
import type { RemoteSession, SessionState } from '../src/core/session';
import type { MobileRemoteHello } from '../src/core/shared';
import { rowKey } from '../src/core/workspaces';
import { SessionProvider } from '../src/ui/session';
import { ToastProvider } from '../src/ui/toast';
import Home from '../src/app/computer/[id]/index';
import WorkspaceScreen from '../src/app/computer/[id]/workspace/[workspace]';

const mockPush = jest.fn();
let mockParams: Record<string, string> = { id: 'dev-1', workspace: 'ws-1' };

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../src/ui/computers', () => ({
  useComputers: () => ({ list: [{ id: 'dev-1', name: 'My Mac' }] }),
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require('react') as typeof import('react');
    React.useEffect(() => effect(), [effect]);
  },
  Stack: {
    Screen: ({
      options,
    }: {
      options?: { headerLeft?: () => ReactNode; headerRight?: () => ReactNode };
    }) => (
      <>
        {options?.headerLeft?.() ?? null}
        {options?.headerRight?.() ?? null}
      </>
    ),
  },
}));

class FakeSession {
  state: SessionState;
  private listeners = new Set<() => void>();
  constructor(hello: MobileRemoteHello) {
    this.state = {
      connection: 'connected',
      unpaired: false,
      language: 'ja',
      hello,
      activity: hello.activity,
      rows: {
        [rowKey('irori-1', 'ws-1')]: [
          {
            id: 'conv-1',
            agent: 'codex',
            model: null,
            title: 'Weekly review',
            createdAt: '2026-12-22T00:00:00.000Z',
            updatedAt: '2026-12-22T00:00:00.000Z',
            linkedNote: null,
            pinned: false,
            archived: false,
            running: true,
            queued: 0,
          },
        ],
      },
    };
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getSnapshot = () => this.state;
  start() {}
  pause() {}
  close() {}
  reconnect() {}
  refresh = jest.fn(async () => {});
  loadRunTitles = jest.fn(() => {});
  watch = jest.fn(() => {});
  loadRows = jest.fn(async (_scopeId: string, _workspaceId?: string) =>
    this.state.rows[rowKey('irori-1', 'ws-1')] ?? [],
  );
  rowsOf = (scopeId: string, workspaceId?: string) => this.state.rows[rowKey(scopeId, workspaceId)];
  agentName = (id: string) => id;
  conversationTitle = (scopeId: string, conversationId?: string, workspaceId?: string) =>
    this.state.rows[rowKey(scopeId, workspaceId)]?.find((row) => row.id === conversationId)?.title;
}

const fullHello = (): MobileRemoteHello => ({
  protocol: 1,
  desktop: { name: 'My Mac', version: '0.3.89', language: 'ja' },
  device: { id: 'dev-1', name: 'Phone' },
  agents: [{ id: 'codex', name: 'Codex', available: true }],
  vaults: [
    { scopeId: 'v1', name: 'Notes', workspaces: ['Lab'] },
    { scopeId: 'v2', name: 'Loose', workspaces: [] },
  ],
  iroriAgent: { scopeId: 'irori-1', ready: true },
  workspaces: [{ id: 'ws-1', name: 'Lab', scopeIds: ['v1'], iroriAgentReady: true }],
  activity: {
    runs: [{ runId: 'r1', scopeId: 'irori-1', workspaceId: 'ws-1', conversationId: 'conv-1' }],
    requests: [],
  },
});

describe('workspace-first screens', () => {
  beforeEach(() => {
    setLanguage('ja');
    mockPush.mockClear();
  });
  afterEach(() => {
    jest.clearAllMocks();
  });

  test('Home lists workspaces with running badges and unassigned vaults', async () => {
    mockParams = { id: 'dev-1' };
    const session = new FakeSession(fullHello());
    await render(
      <ToastProvider>
        <SessionProvider session={session as unknown as RemoteSession}>
          <Home />
        </SessionProvider>
      </ToastProvider>,
    );

    expect(screen.getByText('ワークスペース')).toBeTruthy();
    expect(screen.getByText('Lab')).toBeTruthy();
    expect(screen.getByText('1 件実行中')).toBeTruthy();
    expect(screen.getByText('ワークスペース外の vault')).toBeTruthy();
    expect(screen.getByText('Loose')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('workspace-ws-1'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/computer/[id]/workspace/[workspace]',
      params: { id: 'dev-1', workspace: 'ws-1' },
    });

    await fireEvent.press(screen.getByText('Weekly review'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/computer/[id]/conversation/[scope]/[conversation]',
      params: { id: 'dev-1', scope: 'irori-1', conversation: 'conv-1', workspace: 'ws-1' },
    });
  });

  test('Workspace screen defaults to irori agent conversations and switches to vaults', async () => {
    mockParams = { id: 'dev-1', workspace: 'ws-1' };
    const session = new FakeSession(fullHello());
    await render(
      <ToastProvider>
        <SessionProvider session={session as unknown as RemoteSession}>
          <WorkspaceScreen />
        </SessionProvider>
      </ToastProvider>,
    );

    await waitFor(() => expect(screen.getByText('Weekly review')).toBeTruthy());
    expect(session.loadRows).toHaveBeenCalledWith('irori-1', 'ws-1');

    await fireEvent.press(screen.getByTestId('new-conversation'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/computer/[id]/new/[scope]',
      params: { id: 'dev-1', scope: 'irori-1', workspace: 'ws-1' },
    });

    await fireEvent.press(screen.getByTestId('workspace-tab-vaults'));
    expect(screen.getByText('Notes')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('vault-v1'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/computer/[id]/vault/[scope]',
      params: { id: 'dev-1', scope: 'v1' },
    });
  });

  test('Workspace screen falls back to vaults on older desktops', async () => {
    mockParams = { id: 'dev-1', workspace: 'name:Lab' };
    const legacyHello: MobileRemoteHello = {
      protocol: 1,
      desktop: { name: 'Old Mac', version: '0.3.88', language: 'ja' },
      device: { id: 'dev-1', name: 'Phone' },
      agents: [{ id: 'codex', name: 'Codex', available: true }],
      vaults: [{ scopeId: 'v1', name: 'Notes', workspaces: ['Lab'] }],
      activity: { runs: [], requests: [] },
    };
    const session = new FakeSession(legacyHello);
    await render(
      <ToastProvider>
        <SessionProvider session={session as unknown as RemoteSession}>
          <WorkspaceScreen />
        </SessionProvider>
      </ToastProvider>,
    );

    expect(screen.getByText('Notes')).toBeTruthy();
    expect(
      screen.getByText('パソコンの irori を更新すると、ワークスペース単位の irori agent 対話が使えます。'),
    ).toBeTruthy();
    expect(screen.queryByTestId('workspace-tab-agent')).toBeNull();
  });

  test('A vault on an SSH host names its host', async () => {
    mockParams = { id: 'dev-1', workspace: 'ws-1' };
    const hello = fullHello();
    hello.vaults[0].host = 'Lab server';
    const session = new FakeSession(hello);
    await render(
      <ToastProvider>
        <SessionProvider session={session as unknown as RemoteSession}>
          <WorkspaceScreen />
        </SessionProvider>
      </ToastProvider>,
    );
    await fireEvent.press(screen.getByTestId('workspace-tab-vaults'));
    expect(screen.getByText('SSH: Lab server')).toBeTruthy();
  });
});
