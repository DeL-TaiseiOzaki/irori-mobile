import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { setLanguage } from '../src/core/i18n';
import type { RemoteSession, SessionState } from '../src/core/session';
import type { AgentEvent, MobileRemoteHello } from '../src/core/shared';
import { rowKey } from '../src/core/workspaces';
import { SessionProvider } from '../src/ui/session';
import { ToastProvider } from '../src/ui/toast';
import { dark, light } from '../src/ui/theme';
import Home from '../src/app/computer/[id]/index';
import WorkspaceScreen from '../src/app/computer/[id]/workspace/[workspace]';
import Conversation from '../src/app/computer/[id]/conversation/[scope]/[conversation]';
import Files from '../src/app/computer/[id]/files/[scope]/[conversation]';
import NewConversation from '../src/app/computer/[id]/new/[scope]';
import {
  HeaderContext,
  RouterContext,
  ThemeContext,
  type ColorScheme,
  type StackScreenOptions,
} from './rn-web-shim';

declare global {
  interface Window {
    __iroriMobileReady?: boolean;
  }
}

const query = new URLSearchParams(window.location.search);
const screenName = query.get('screen') ?? 'home';
const theme: ColorScheme = query.get('theme') === 'dark' ? 'dark' : 'light';
const lang = query.get('lang') === 'en' ? 'en' : 'ja';
setLanguage(lang);

const palette = theme === 'dark' ? dark : light;

const hello: MobileRemoteHello = {
  protocol: 1,
  desktop: { name: 'My Mac', version: '0.3.89', language: lang },
  device: { id: 'dev-1', name: 'Pixel 9' },
  agents: [
    { id: 'codex', name: 'Codex', available: true },
    { id: 'claude', name: 'Claude Code', available: true },
  ],
  vaults: [
    { scopeId: 'v-notes', name: 'Notes', workspaces: ['Lab'] },
    { scopeId: 'v-code', name: 'Code', workspaces: ['Lab'] },
    { scopeId: 'v-papers', name: 'Papers', workspaces: ['Research'] },
    { scopeId: 'v-scratch', name: 'Scratch', workspaces: [] },
  ],
  iroriAgent: { scopeId: 'irori-1', ready: true },
  workspaces: [
    { id: 'ws-lab', name: 'Lab', scopeIds: ['v-notes', 'v-code'], iroriAgentReady: true },
    { id: 'ws-research', name: 'Research', scopeIds: ['v-papers'], iroriAgentReady: true },
  ],
  activity: {
    runs: [
      {
        runId: 'run-1',
        scopeId: 'irori-1',
        workspaceId: 'ws-lab',
        conversationId: 'conv-1',
        agent: 'codex',
      },
      {
        runId: 'run-2',
        scopeId: 'v-notes',
        conversationId: 'conv-v1',
        agent: 'claude',
      },
    ],
    requests: [
      {
        requestId: 'req-1',
        runId: 'run-1',
        scopeId: 'irori-1',
        workspaceId: 'ws-lab',
        conversationId: 'conv-1',
        type: 'permission',
        text:
          lang === 'ja'
            ? 'notes/review.md への書き込みとテスト実行を許可しますか？'
            : 'Allow writing notes/review.md and running tests?',
      },
    ],
  },
};

const now = Date.now();
const isoAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

const mdReplyJa = [
  '## レビュー結果',
  '',
  '**Markdown 描画** と *斜体* と ~~旧パーサー~~ と `workspace_id` を確認済み。[詳細ドキュメント](https://irori-ai.com)',
  '',
  '```ts',
  'const blocks = parseMarkdown(reply);',
  'return <MarkdownView text={reply} />;',
  '```',
  '',
  '- [x] パーサー・UI テスト追加',
  '- [ ] 実機で表示確認',
  '',
  '> 生 HTML は実行せず、http(s) リンクのみ開きます。',
  '',
  '| 項目 | 状態 | 件数 |',
  '| :--- | :---: | ---: |',
  '| Jest | PASS | 18 |',
  '| Integration | PASS | 22 |',
].join('\n');

const mdReplyEn = [
  '## Review Summary',
  '',
  'Verified **Markdown rendering**, *emphasis*, ~~old parser~~, and `workspace_id`. [Docs](https://irori-ai.com)',
  '',
  '```ts',
  'const blocks = parseMarkdown(reply);',
  'return <MarkdownView text={reply} />;',
  '```',
  '',
  '- [x] Parser and UI tests added',
  '- [ ] On-device check pending',
  '',
  '> Raw HTML is never executed; only http(s) links open.',
  '',
  '| Suite | Status | Tests |',
  '| :--- | :---: | ---: |',
  '| Jest | PASS | 18 |',
  '| Integration | PASS | 22 |',
].join('\n');

/** What a reply can show, for the look of a whole one. */
const pageReply = String.raw`# ロジスティック回帰の要点

二値分類で最初に試すモデルです。入力 $\bm{x} \in \mathbb{R}^d$ に対して、確率を $\sigma(z) = \frac{1}{1 + e^{-z}}$ で表します。学習率は $\eta = 0.1$、費用は月 $20 です。

## 1. 損失関数

負の対数尤度を最小にします。

$$
\mathcal{L}(\bm{w}) = -\frac{1}{N} \sum_{i=1}^{N} \Bigl[ y_i \log \hat{y}_i + (1 - y_i) \log (1 - \hat{y}_i) \Bigr]
$$

勾配は次のとおりです。

\[
\begin{aligned}
\nabla_{\bm{w}} \mathcal{L} &= \frac{1}{N} \sum_{i=1}^{N} (\hat{y}_i - y_i)\, \bm{x}_i \\
&= \frac{1}{N} X^\top (\hat{\bm{y}} - \bm{y})
\end{aligned}
\]

### 学習の推移

![検証損失は 30 エポックで下げ止まる](figures/loss.png)

#### 気づいたこと

1. **過学習**は小さい
2. 閾値 $\tau$ を動かすと再現率が変わる
   - $\tau = 0.5$: 標準
   - $\tau = 0.3$: 見逃しを減らす
3. 正則化は [scikit-learn](https://scikit-learn.org) の \`C\` で決める

| 指標 | 定義 | 値 |
| :--- | :---: | ---: |
| 適合率 | $\frac{TP}{TP + FP}$ | 0.91 |
| 再現率 | $\frac{TP}{TP + FN}$ | 0.87 |

> **注意** クラスの比が $1:10$ を超えるときは重みを付けます。

\`\`\`python
def sigmoid(z):
    return 1 / (1 + np.exp(-z))
\`\`\`

\`\`\`diff
-model = LogisticRegression()
+model = LogisticRegression(C=0.5, class_weight="balanced")
\`\`\`

- [x] 学習と評価
- [ ] 本番データで確認

$$
f(x) = \begin{cases} \sqrt{x^2 + \dfrac{1}{x}} & x > 0 \\ 0 & \text{それ以外} \end{cases} \qquad \left\{ \begin{matrix} 1 \\ 2 \\ 3 \\ 4 \\ 5 \end{matrix} \right. \xrightarrow{\text{とても長い写像の名前}} \overbrace{a + b + c + d}^{n}
$$`.replace(/\\`/g, '`');

/** A chart like the ones an agent saves beside its reply. */
function lossChart() {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#ffffff';
  pen.fillRect(0, 0, 960, 540);
  pen.strokeStyle = '#d4d4d4';
  for (let y = 60; y <= 480; y += 84) {
    pen.beginPath();
    pen.moveTo(70, y);
    pen.lineTo(920, y);
    pen.stroke();
  }
  [
    ['#1b1b1b', 0.045, 0],
    ['#8a8a8a', 0.035, 60],
  ].forEach(([color, rate, floor]) => {
    pen.strokeStyle = String(color);
    pen.lineWidth = 5;
    pen.beginPath();
    for (let step = 0; step <= 60; step++) {
      const y = 470 - Number(floor) - (390 - Number(floor)) * Math.exp(-Number(rate) * step * 1.6);
      if (step) pen.lineTo(70 + step * 14.1, y);
      else pen.moveTo(70, y);
    }
    pen.stroke();
  });
  return canvas.toDataURL('image/png');
}

const replyScreen = screenName === 'reply';
const sampleEvents: AgentEvent[] = [
  {
    id: 'u1',
    runId: 'run-1',
    scopeId: 'irori-1',
    conversationId: 'conv-1',
    agent: 'codex',
    role: 'user',
    type: 'text',
    text: lang === 'ja' ? 'ビルド状況と変更点をまとめて' : 'Summarize build status and changes',
  },
  {
    id: 'a1',
    runId: 'run-1',
    scopeId: 'irori-1',
    conversationId: 'conv-1',
    agent: 'codex',
    type: 'text',
    text: lang === 'ja' ? mdReplyJa : mdReplyEn,
  },
  {
    id: 't1',
    runId: 'run-1',
    scopeId: 'irori-1',
    conversationId: 'conv-1',
    agent: 'codex',
    type: 'tool',
    text: 'Read',
    call: 'c1',
    details: JSON.stringify({ file_path: 'src/core/markdown.ts' }),
  },
  {
    id: 't2',
    runId: 'run-1',
    scopeId: 'irori-1',
    conversationId: 'conv-1',
    agent: 'codex',
    type: 'tool',
    text: 'Read',
    call: 'c1',
    result: true,
    details: 'export function parseMarkdown(text: string): MarkdownBlock[] { ... }',
  },
];
const madeEvent: AgentEvent = {
  id: 'd1',
  runId: 'run-1',
  scopeId: 'irori-1',
  conversationId: 'conv-1',
  agent: 'codex',
  type: 'done',
  text: '',
  outcome: 'completed',
  changes: ['reports/weekly.html', 'slides/review.pptx'].map((path) => ({
    scopeId: 'irori-1',
    path,
    kind: 'created',
  })) as AgentEvent['changes'],
};

const permissionRequest: AgentEvent = {
  id: 'p1',
  runId: 'run-1',
  scopeId: 'irori-1',
  conversationId: 'conv-1',
  agent: 'codex',
  type: 'permission',
  requestId: 'req-1',
  text: 'Run: npm run typecheck && npm test',
};

const replyEvents = sampleEvents
  .slice(0, 2)
  .map((event) => (event.role === 'user' ? event : { ...event, text: pageReply }))
  .concat(madeEvent);
const conversationState = {
  title: 'Weekly review',
  loading: false,
  running: !replyScreen,
  earlier: 0,
  events: replyScreen ? replyEvents : sampleEvents,
  requests: replyScreen ? [] : [permissionRequest],
};

class PreviewSession {
  state: SessionState;
  private listeners = new Set<() => void>();

  constructor() {
    this.state = {
      connection: 'connected',
      unpaired: false,
      language: lang,
      hello,
      activity: hello.activity,
      rows: {
        [rowKey('irori-1', 'ws-lab')]: [
          {
            id: 'conv-1',
            agent: 'codex',
            model: null,
            title: 'Weekly review',
            createdAt: isoAgo(120),
            updatedAt: isoAgo(0),
            linkedNote: null,
            pinned: false,
            archived: false,
            running: true,
            queued: 1,
          },
          {
            id: 'conv-2',
            agent: 'claude',
            model: null,
            title: lang === 'ja' ? 'リリース方針の整理' : 'Release planning',
            createdAt: isoAgo(300),
            updatedAt: isoAgo(125),
            linkedNote: null,
            pinned: true,
            archived: false,
            running: false,
            queued: 0,
          },
          {
            id: 'conv-3',
            agent: 'codex',
            model: null,
            title: lang === 'ja' ? '今週の議事録まとめ' : 'Weekly meeting notes',
            createdAt: isoAgo(2000),
            updatedAt: isoAgo(1500),
            linkedNote: null,
            pinned: false,
            archived: false,
            running: false,
            queued: 0,
          },
        ],
        'v-notes': [
          {
            id: 'conv-v1',
            agent: 'claude',
            model: null,
            title: lang === 'ja' ? 'ノート構成の見直し' : 'Reorganize notes',
            createdAt: isoAgo(60),
            updatedAt: isoAgo(3),
            linkedNote: null,
            pinned: false,
            archived: false,
            running: true,
            queued: 0,
          },
        ],
      },
      conversation:
        screenName === 'conversation' || replyScreen
          ? {
              scopeId: 'irori-1',
              workspaceId: 'ws-lab',
              conversationId: 'conv-1',
              ...conversationState,
            }
          : undefined,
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
  watch() {}
  loadRunTitles() {}
  refresh = async () => {};
  loadRows = async (scopeId: string, workspaceId?: string) =>
    this.state.rows[rowKey(scopeId, workspaceId)] ?? [];
  rowsOf = (scopeId: string, workspaceId?: string) => this.state.rows[rowKey(scopeId, workspaceId)];
  vaultName = (scopeId: string) => hello.vaults.find((v) => v.scopeId === scopeId)?.name;
  workspaceName = (workspaceId?: string) =>
    hello.workspaces?.find((ws) => ws.id === workspaceId)?.name;
  isIroriAgent = (scopeId: string) => hello.iroriAgent?.scopeId === scopeId;
  agentName = (id: string) => hello.agents.find((a) => a.id === id)?.name ?? id;
  conversationTitle = (scopeId: string, conversationId?: string, workspaceId?: string) =>
    this.state.rows[rowKey(scopeId, workspaceId)]?.find((r) => r.id === conversationId)?.title;
  open = async (scopeId: string, conversationId: string, workspaceId?: string) => {
    this.state = {
      ...this.state,
      conversation: {
        scopeId,
        workspaceId,
        conversationId,
        ...conversationState,
      },
    };
    for (const listener of this.listeners) listener();
  };
  leave() {}
  image = async () => lossChart();
  files = async () => {
    const vault = lang === 'ja' ? '研究ノート' : 'Research notes';
    return [
      { scopeId: 'irori-1', vault, path: 'reports/weekly.html', view: 'page' as const },
      { scopeId: 'irori-1', vault, path: 'slides/review.pptx', view: 'slides' as const },
      { scopeId: 'irori-1', vault, path: 'demo.mp4' },
      { scopeId: 'irori-1', vault, path: 'notes/plan.md', view: 'note' as const, linked: true as const },
    ];
  };
  send = async () => ({ conversationId: 'conv-1', queued: false });
  respond = async () => {};
  cancel = async () => {};
}

function App() {
  const [headerOpts, setHeaderOpts] = useState<StackScreenOptions>({});
  const session = useMemo(() => new PreviewSession(), []);

  const params: Record<string, string> =
    screenName === 'workspace'
      ? { id: 'dev-1', workspace: 'ws-lab' }
      : screenName === 'conversation' || screenName === 'files' || replyScreen
        ? { id: 'dev-1', scope: 'irori-1', conversation: 'conv-1', workspace: 'ws-lab' }
        : screenName === 'new'
          ? { id: 'dev-1', scope: 'irori-1', workspace: 'ws-lab' }
          : { id: 'dev-1' };

  const router = useMemo(
    () => ({
      params,
      push: (href: unknown) => console.info('[preview] router.push', JSON.stringify(href)),
      replace: (href: unknown) => console.info('[preview] router.replace', JSON.stringify(href)),
      back: () => {},
      canGoBack: () => true,
    }),
    [],
  );

  let screen: React.ReactNode = <Home />;
  if (screenName === 'workspace') screen = <WorkspaceScreen />;
  else if (screenName === 'conversation' || replyScreen) screen = <Conversation />;
  else if (screenName === 'files') screen = <Files />;
  else if (screenName === 'new') screen = <NewConversation />;

  React.useEffect(() => {
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        window.__iroriMobileReady = true;
      }),
    );
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <ThemeContext.Provider value={theme}>
      <RouterContext.Provider value={router}>
        <HeaderContext.Provider value={{ setOptions: setHeaderOpts }}>
          <ToastProvider>
            <SessionProvider session={session as unknown as RemoteSession}>
              <div
                style={{
                  width: '100vw',
                  height: '100vh',
                  display: 'flex',
                  flexDirection: 'column',
                  backgroundColor: palette.bg,
                  color: palette.tx,
                  fontFamily:
                    '"Noto Sans JP", "DejaVu Sans", -apple-system, BlinkMacSystemFont, sans-serif',
                  overflow: 'hidden',
                }}
              >
                {/* Header bar mirroring Expo Router Stack */}
                <div
                  style={{
                    minHeight: '54px',
                    padding: '6px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: palette.bg,
                    color: palette.tx,
                    flexShrink: 0,
                    boxSizing: 'border-box',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    {headerOpts.headerLeft ? (
                      headerOpts.headerLeft()
                    ) : screenName !== 'home' ? (
                      <span style={{ fontSize: '26px', lineHeight: '28px', paddingRight: '8px' }}>
                        ‹
                      </span>
                    ) : null}
                    <div
                      style={{
                        fontSize: '18px',
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {headerOpts.title ?? 'irori'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                    {headerOpts.headerRight?.()}
                  </div>
                </div>
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    minHeight: 0,
                    overflow: 'hidden',
                  }}
                >
                  {screen}
                </div>
              </div>
            </SessionProvider>
          </ToastProvider>
        </HeaderContext.Provider>
      </RouterContext.Provider>
    </ThemeContext.Provider>
  );
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
