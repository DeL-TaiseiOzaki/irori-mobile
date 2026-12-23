import { describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { MarkdownView } from '../src/ui/markdown-view';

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
    expect(screen.getByText('☑')).toBeTruthy();
    expect(screen.getByText('完了')).toBeTruthy();
    expect(screen.getByText('☐')).toBeTruthy();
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
});
