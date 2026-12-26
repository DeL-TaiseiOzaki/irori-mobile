import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Alert, Linking } from 'react-native';
import { viewerMayLoad, viewerPage } from '../src/core/files';
import { setLanguage } from '../src/core/i18n';
import type { RemoteSession, SessionState } from '../src/core/session';
import { RemoteCallError, type AgentEvent } from '../src/core/shared';
import { transcript } from '../src/core/transcript';
import { FileLinks, MadeList } from '../src/ui/made-files';
import { SessionProvider } from '../src/ui/session';
import { ToastProvider } from '../src/ui/toast';
import FileScreen from '../src/app/computer/[id]/file/[scope]/[conversation]';
import FilesScreen from '../src/app/computer/[id]/files/[scope]/[conversation]';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = require('react');
  const { Text } = require('react-native');
  const router = { push: (href: unknown) => mockPush(href) };
  return {
    useLocalSearchParams: () => ({
      id: 'device',
      scope: 'vault',
      conversation: 'conversation',
      vault: 'notes',
      path: 'reports/売上.html',
    }),
    useRouter: () => router,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
    Stack: { Screen: ({ options }: { options: { title: string } }) => <Text>{options.title}</Text> },
  };
});
const mockInjected: string[] = [];
jest.mock('react-native-webview', () => {
  const { useImperativeHandle } = require('react');
  const { View } = require('react-native');
  return {
    WebView: ({ ref, ...props }: { ref: unknown }) => {
      useImperativeHandle(ref, () => ({
        injectJavaScript: (code: string) => void mockInjected.push(code),
      }));
      return <View {...props} />;
    },
  };
});

function session(calls: Partial<Record<'files' | 'file', unknown>>) {
  const state: SessionState = {
    connection: 'connected',
    unpaired: false,
    language: 'ja',
    activity: { runs: [], requests: [] },
    rows: {},
  };
  return {
    subscribe: () => () => {},
    getSnapshot: () => state,
    start() {},
    pause() {},
    close() {},
    reconnect() {},
    ...calls,
  } as unknown as RemoteSession;
}
const show = (value: RemoteSession, node: ReactNode) =>
  render(
    <ToastProvider>
      <SessionProvider session={value}>{node}</SessionProvider>
    </ToastProvider>,
  );
/** What the app put into the page, as the page's window hears it. */
const told = () =>
  mockInjected.map((code) =>
    JSON.parse(/^window\.postMessage\((.*), location\.origin\);true;$/s.exec(code)![1]),
  );
const say = (message: unknown) =>
  act(async () => {
    screen.getByTestId('file-view').props.onMessage({
      nativeEvent: { data: typeof message === 'string' ? message : JSON.stringify(message) },
    });
  });

beforeEach(() => setLanguage('ja'));
afterEach(() => {
  jest.restoreAllMocks();
  mockPush.mockClear();
  mockInjected.length = 0;
});

describe('the files of a conversation', () => {
  test('are listed by what became of them, and open unless only the computer can', async () => {
    const files = jest.fn(async (..._asked: unknown[]) => [
      { scopeId: 'notes', path: 'reports/売上.html', vault: 'ノート', view: 'page' },
      { scopeId: 'notes', path: 'demo.mp4', vault: 'ノート' },
      { scopeId: 'notes', path: 'old.md', vault: 'ノート', view: 'note', linked: true },
    ]);
    await show(session({ files }), <FilesScreen />);
    expect(files).toHaveBeenCalledWith('vault', 'conversation', undefined);
    await waitFor(() => expect(screen.getByText('売上.html')).toBeTruthy());
    expect(screen.getByText('ウェブページ · ノート / reports')).toBeTruthy();
    expect(screen.getByText('パソコンで開けます · ノート')).toBeTruthy();
    expect(screen.getByText('返信にリンクのあるファイル')).toBeTruthy();
    await fireEvent.press(screen.getByText('demo.mp4'));
    expect(mockPush).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('売上.html'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/computer/[id]/file/[scope]/[conversation]',
      params: {
        id: 'device',
        scope: 'vault',
        conversation: 'conversation',
        vault: 'notes',
        path: 'reports/売上.html',
      },
    });
  });

  test('say what to do when the desktop is from before them', async () => {
    const files = async () => {
      throw new RemoteCallError('UNSUPPORTED_OPERATION', 'No operation "files".');
    };
    await show(session({ files }), <FilesScreen />);
    await waitFor(() =>
      expect(screen.getByText('パソコンの irori を更新すると、この操作を使えます。')).toBeTruthy(),
    );
  });

  test('stand at the end of the run that made them, documents first', async () => {
    const changes = [
      { scopeId: 'notes', path: 'a.ts', kind: 'created' },
      { scopeId: 'notes', path: '.cache/b.md', kind: 'created' },
      { scopeId: 'notes', path: 'gone.md', kind: 'deleted' },
      { scopeId: 'notes', path: 'c.ts', kind: 'modified' },
      { scopeId: 'notes', path: 'd.ts', kind: 'modified' },
      { scopeId: 'notes', path: 'x/deck.pptx', kind: 'created' },
    ];
    const [done] = transcript([
      { runId: 'r', type: 'done', text: '', outcome: 'completed', changes } as unknown as AgentEvent,
    ]);
    if (done.kind !== 'done') throw Error('No end');
    expect(done.made?.map((file) => file.path)).toEqual(['x/deck.pptx', 'a.ts', 'c.ts', 'd.ts']);
    const links = { open: jest.fn(), all: jest.fn() };
    await render(
      <FileLinks.Provider value={links}>
        <MadeList files={done.made!} />
      </FileLinks.Provider>,
    );
    await fireEvent.press(screen.getByText('deck.pptx'));
    expect(links.open).toHaveBeenCalledWith({ scopeId: 'notes', path: 'x/deck.pptx' });
    expect(screen.queryByText('d.ts')).toBeNull();
    await fireEvent.press(screen.getByText('ほか 1 件'));
    expect(links.all).toHaveBeenCalled();
  });
});

describe('a file on the screen', () => {
  const pieces = [
    { id: 'p', view: 'page', parts: [{ name: 'a', length: 5 }], total: 5, offset: 0, data: 'QUJD' },
    { id: 'p', view: 'page', parts: [], total: 5, offset: 3, data: 'REU=' },
  ];

  test('reaches the page once the page can hear, whole and in order', async () => {
    const file = jest.fn(async (input: Record<string, unknown>) => pieces[input.next ? 1 : 0]);
    await show(session({ file }), <FileScreen />);
    await waitFor(() => expect(file).toHaveBeenCalledTimes(2));
    expect(file).toHaveBeenLastCalledWith({
      scopeId: 'vault',
      conversationId: 'conversation',
      file: { scopeId: 'notes', path: 'reports/売上.html' },
      next: { id: 'p', offset: 3 },
    });
    expect(mockInjected).toEqual([]);
    await say('not json');
    await say({ irori: 'view-ready' });
    expect(told()).toEqual([
      {
        irori: 'view-open',
        view: 'page',
        path: 'reports/売上.html',
        parts: pieces[0].parts,
        total: 5,
        language: 'ja',
      },
      { irori: 'view-piece', data: 'QUJD' },
      { irori: 'view-piece', data: 'REU=' },
    ]);
    // A shown page can speak here too: saying so again brings nothing more.
    await say({ irori: 'view-ready' });
    expect(mockInjected).toHaveLength(3);
  });

  test('opens a link only by the person, one at a time', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const open = jest.spyOn(Linking, 'openURL').mockImplementation(async () => {});
    await show(session({ file: async () => ({ ...pieces[0], total: 3 }) }), <FileScreen />);
    await say({ irori: 'view-link', url: 'javascript:alert(1)' });
    await say({ irori: 'view-link', url: 'intent://x#Intent;end' });
    expect(alert).not.toHaveBeenCalled();
    await say({ irori: 'view-link', url: 'https://example.com/a' });
    await say({ irori: 'view-link', url: 'https://example.com/b' });
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][1]).toBe('https://example.com/a');
    expect(open).not.toHaveBeenCalled();
    alert.mock.calls[0][2]![1].onPress!();
    expect(open).toHaveBeenCalledWith('https://example.com/a');
  });

  test('says why it cannot be shown, and tries again', async () => {
    let fails = true;
    const file = jest.fn(async () => {
      if (fails) throw new RemoteCallError('TOO_LARGE', '大きすぎます。');
      return { ...pieces[0], total: 3 };
    });
    await show(session({ file }), <FileScreen />);
    await waitFor(() => expect(screen.getByText('大きすぎます。')).toBeTruthy());
    fails = false;
    await fireEvent.press(screen.getByText('もう一度試す'));
    await waitFor(() => expect(screen.getByTestId('file-view')).toBeTruthy());
    expect(file).toHaveBeenCalledTimes(2);
  });

  test('loads the page that shows files and nothing else', () => {
    for (const url of [viewerPage, 'https://irori-ai.com/remote/view/page.html', 'about:srcdoc'])
      expect(viewerMayLoad(url)).toBe(true);
    for (const url of [
      'https://irori-ai.com/',
      'https://irori-ai.com.example.com/remote/view/',
      'https://example.com/',
      'intent://x#Intent;end',
      'file:///data/x',
      'about:blankx://',
    ])
      expect(viewerMayLoad(url)).toBe(false);
  });
});
