import { describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { Linking } from 'react-native';
import { setLanguage } from '../src/core/i18n';
import { MarkdownView } from '../src/ui/markdown-view';
import { ReplyImages } from '../src/ui/reply-image';

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

describe('MarkdownView', () => {
  test('renders headings, inline styles, code block with language, lists, blockquote, table, and image alt', async () => {
    const md = [
      '# 見出し',
      '',
      '本文に **強調** と *斜体* と ~~取消~~ と `code_span` を含む。',
      '',
      '```ts',
      'const value = 42;',
      '```',
      '',
      '- [x] 完了',
      '- [ ] 未完了',
      '',
      '> 引用文',
      '',
      '| 項目 | 値 |',
      '| --- | ---: |',
      '| foo | 123 |',
      '',
      '![図の説明](https://example.com/diagram.png)',
    ].join('\n');

    await render(<MarkdownView text={md} />);

    expect(screen.getByText('見出し')).toBeTruthy();
    expect(screen.getByText('強調')).toBeTruthy();
    expect(screen.getByText('斜体')).toBeTruthy();
    expect(screen.getByText('取消')).toBeTruthy();
    expect(screen.getByText('code_span')).toBeTruthy();
    expect(screen.getByText('ts')).toBeTruthy();
    expect(screen.getByText('const value = 42;')).toBeTruthy();
    expect(
      screen.getAllByRole('checkbox').map((box) => box.props.accessibilityState.checked),
    ).toEqual([true, false]);
    expect(screen.getByText('完了')).toBeTruthy();
    expect(screen.getByText('未完了')).toBeTruthy();
    expect(screen.getByText('引用文')).toBeTruthy();
    expect(screen.getByText('項目')).toBeTruthy();
    expect(screen.getByText('foo')).toBeTruthy();
    expect(screen.getByText('123')).toBeTruthy();
    expect(screen.getByText('図の説明')).toBeTruthy();
  });

  test('opens safe http(s) links and refuses unsafe schemes', async () => {
    const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    try {
      await render(
        <MarkdownView text="[安全](https://irori-ai.com) / [危険](javascript:alert(1)) / [ローカル](file:///etc/passwd)" />,
      );

      await fireEvent.press(screen.getByText('安全'));
      expect(openSpy).toHaveBeenCalledTimes(1);
      expect(openSpy).toHaveBeenCalledWith('https://irori-ai.com/');

      await fireEvent.press(screen.getByText('危険'));
      await fireEvent.press(screen.getByText('ローカル'));
      expect(openSpy).toHaveBeenCalledTimes(1);
    } finally {
      openSpy.mockRestore();
    }
  });

  test('steps headings down in size', async () => {
    await render(<MarkdownView text={'# one\n\n## two\n\n### three\n\n#### four\n\nbody'} />);
    const size = (text: string) => screen.getByText(text).props.style.flat()[0].fontSize as number;
    const sizes = ['one', 'two', 'three', 'four'].map(size);
    expect([...sizes].sort((a, b) => b - a)).toEqual(sizes);
    expect(new Set(sizes).size).toBe(4);
    expect(size('four')).toBe(size('body'));
  });

  test('draws formulas in the line and apart, and shows the source of one it cannot read', async () => {
    const view = await render(
      <MarkdownView
        text={
          '損失 $\\frac{a}{b}$ を使う。\n\n$$\\sum_{i=1}^{n} x_i$$\n\n壊れた $\\nosuch{x}$ と `$x$`'
        }
      />,
    );
    expect(screen.getByLabelText('\\frac{a}{b}')).toBeTruthy();
    expect(screen.getByLabelText('\\sum_{i=1}^{n} x_i')).toBeTruthy();
    expect(view.root!.queryAll((node) => node.type === 'RNSVGSvgView').length).toBe(2);
    expect(screen.getByText('$\\nosuch{x}$')).toBeTruthy();
    expect(screen.getByText('$x$')).toBeTruthy();
  });

  test('gives a line the height its formula needs', async () => {
    await render(<MarkdownView text={'短い行\n\n高い $\\dfrac{\\dfrac{a}{b}}{c}$ 行'} />);
    const height = (text: RegExp) =>
      screen.getByText(text).props.style.flat().at(-1).lineHeight as number;
    expect(height(/短い行/)).toBe(26);
    expect(height(/高い/)).toBeGreaterThan(40);
  });

  test('copies a block of code', async () => {
    setLanguage('ja');
    await render(<MarkdownView text={'```sh\nnpm test\n```'} />);
    await fireEvent.press(screen.getByLabelText('コードをコピー'));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('npm test');
    expect(await screen.findByText('コピーしました')).toBeTruthy();
  });

  test('shows a picture of the vault, large when pressed, and leaves one on the web a link', async () => {
    const load = jest.fn(async (_src: string, _reply?: string) => 'data:image/png;base64,AAAA');
    await render(
      <ReplyImages.Provider value={{ load, online: true }}>
        <MarkdownView
          reply="a1"
          text={'![損失の推移](figures/loss.png)\n\n![外の図](https://example.com/a.png)'}
        />
      </ReplyImages.Provider>,
    );
    const picture = await screen.findByTestId('reply-image');
    expect(load.mock.calls).toEqual([['figures/loss.png', 'a1']]);
    expect(screen.getByText('損失の推移')).toBeTruthy();
    expect(screen.getByText('外の図').props.accessibilityRole).toBe('link');
    await fireEvent.press(picture);
    await fireEvent.press(screen.getByTestId('reply-image-close'));
    expect(screen.queryByTestId('reply-image-close')).toBeNull();
  });

  test('asks again for a picture when the reply has ended', async () => {
    setLanguage('ja');
    let known = false;
    const load = jest.fn(async (_src: string) => {
      if (!known) throw new Error('NOT_FOUND');
      return 'data:image/png;base64,AAAA';
    });
    const page = (live: boolean) => (
      <ReplyImages.Provider value={source}>
        <MarkdownView text="![図](loss.png)" live={live} />
      </ReplyImages.Provider>
    );
    const source = { load, online: true };
    await render(page(true));
    expect(screen.getByText('読み込み中…')).toBeTruthy();
    known = true;
    await screen.rerender(page(false));
    expect(await screen.findByTestId('reply-image')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
