import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paragraphParts, parseInline, parseMarkdown } from '../src/core/markdown';

test('parseMarkdown handles headings, hr, paragraphs, and blockquotes', () => {
  const blocks = parseMarkdown('# Title\n\n## Sub ##\n\nFirst\nSecond\n\n---\n\n> Quoted\n> line');
  assert.deepEqual(
    blocks.map((block) => block.type),
    ['heading', 'heading', 'paragraph', 'hr', 'blockquote'],
  );
  const h1 = blocks[0];
  assert.equal(h1.type, 'heading');
  assert.equal(h1.level, 1);
  assert.deepEqual(h1.children, [{ type: 'text', value: 'Title' }]);

  const h2 = blocks[1];
  assert.equal(h2.type, 'heading');
  assert.equal(h2.level, 2);
  assert.deepEqual(h2.children, [{ type: 'text', value: 'Sub' }]);

  const para = blocks[2];
  assert.equal(para.type, 'paragraph');
  assert.deepEqual(para.children, [
    { type: 'text', value: 'First' },
    { type: 'break' },
    { type: 'text', value: 'Second' },
  ]);

  const quote = blocks[4];
  assert.equal(quote.type, 'blockquote');
  assert.equal(quote.blocks[0].type, 'paragraph');
});

test('parseMarkdown handles fenced code blocks with language and streaming unclosed fences', () => {
  const closed = parseMarkdown('```ts\nconst a = 1;\n```');
  assert.deepEqual(closed, [{ type: 'code', lang: 'ts', value: 'const a = 1;' }]);

  const tilde = parseMarkdown('~~~python\nprint("hi")\n~~~');
  assert.deepEqual(tilde, [{ type: 'code', lang: 'python', value: 'print("hi")' }]);

  const streaming = parseMarkdown('Before\n```json\n{"a": 1');
  assert.deepEqual(streaming, [
    { type: 'paragraph', children: [{ type: 'text', value: 'Before' }] },
    { type: 'code', lang: 'json', value: '{"a": 1' },
  ]);
});

test('parseMarkdown handles unordered, ordered, task, and nested lists', () => {
  const md = [
    '- alpha',
    '  - nested',
    '- beta',
    '',
    '3. third',
    '4. fourth',
    '',
    '- [ ] todo',
    '- [x] done',
  ].join('\n');
  const blocks = parseMarkdown(md);
  assert.equal(blocks.length, 3);

  const ul = blocks[0];
  assert.equal(ul.type, 'list');
  assert.equal(ul.ordered, false);
  assert.equal(ul.items.length, 2);
  assert.equal(ul.items[0].blocks.length, 2);
  assert.equal(ul.items[0].blocks[1].type, 'list');

  const ol = blocks[1];
  assert.equal(ol.type, 'list');
  assert.equal(ol.ordered, true);
  assert.equal(ol.start, 3);
  assert.equal(ol.items.length, 2);

  const tasks = blocks[2];
  assert.equal(tasks.type, 'list');
  assert.equal(tasks.items[0].checked, false);
  assert.equal(tasks.items[1].checked, true);
});

test('parseMarkdown handles fenced code block inside list item', () => {
  const md = '- Run:\n  ```sh\n  npm test\n  ```\n- Done';
  const blocks = parseMarkdown(md);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'list');
  assert.equal(blocks[0].items.length, 2);
  assert.equal(blocks[0].items[0].blocks[1].type, 'code');
});

test('parseMarkdown handles GFM tables with alignment, escapes, and inline code pipes', () => {
  const md = [
    '| Name | Count | Note |',
    '| :--- | :---: | ---: |',
    '| `a|b` | 1 | x\\|y |',
    '| **bold** | 2 | plain |',
  ].join('\n');
  const blocks = parseMarkdown(md);
  assert.equal(blocks.length, 1);
  const table = blocks[0];
  assert.equal(table.type, 'table');
  assert.deepEqual(table.align, ['left', 'center', 'right']);
  assert.equal(table.rows.length, 2);
  assert.deepEqual(table.rows[0][0], [{ type: 'code', value: 'a|b' }]);
  assert.deepEqual(table.rows[0][2], [{ type: 'text', value: 'x|y' }]);
  assert.deepEqual(table.rows[1][0], [
    { type: 'strong', children: [{ type: 'text', value: 'bold' }] },
  ]);
});

test('parseInline handles emphasis, snake_case guard, multi-backtick code, links, images, and escapes', () => {
  assert.deepEqual(parseInline('snake_case_id stays plain'), [
    { type: 'text', value: 'snake_case_id stays plain' },
  ]);

  assert.deepEqual(parseInline('**bold** *em* ~~del~~ ***both***'), [
    { type: 'strong', children: [{ type: 'text', value: 'bold' }] },
    { type: 'text', value: ' ' },
    { type: 'em', children: [{ type: 'text', value: 'em' }] },
    { type: 'text', value: ' ' },
    { type: 'del', children: [{ type: 'text', value: 'del' }] },
    { type: 'text', value: ' ' },
    { type: 'strong', children: [{ type: 'em', children: [{ type: 'text', value: 'both' }] }] },
  ]);

  assert.deepEqual(parseInline('`` `inner` ``'), [{ type: 'code', value: '`inner`' }]);

  assert.deepEqual(parseInline('[irori](https://irori-ai.com/path(1))'), [
    {
      type: 'link',
      label: [{ type: 'text', value: 'irori' }],
      url: 'https://irori-ai.com/path(1)',
      safeUrl: 'https://irori-ai.com/path(1)',
    },
  ]);

  assert.deepEqual(parseInline('[bad](javascript:alert(1))'), [
    {
      type: 'link',
      label: [{ type: 'text', value: 'bad' }],
      url: 'javascript:alert(1)',
      safeUrl: undefined,
    },
  ]);

  assert.deepEqual(parseInline('![diagram](https://example.com/a.png)'), [
    { type: 'image', alt: 'diagram', url: 'https://example.com/a.png' },
  ]);

  assert.deepEqual(parseInline('Visit https://example.com/doc.'), [
    { type: 'text', value: 'Visit ' },
    {
      type: 'link',
      label: [{ type: 'text', value: 'https://example.com/doc' }],
      url: 'https://example.com/doc',
      safeUrl: 'https://example.com/doc',
    },
    { type: 'text', value: '.' },
  ]);

  assert.deepEqual(parseInline('\\*not italic\\*'), [{ type: 'text', value: '*not italic*' }]);
});

const formula = (tex: string, display = false, source = display ? `$$${tex}$$` : `$${tex}$`) => ({
  type: 'math' as const,
  tex,
  display,
  source,
});

test('formulas are nodes of their own wherever text is, untouched by Markdown', () => {
  assert.deepEqual(parseMarkdown('# $a_1$\n\nLet **$x_1 * y_1$** be \\(z\\).'), [
    { type: 'heading', level: 1, children: [formula('a_1')] },
    {
      type: 'paragraph',
      children: [
        { type: 'text', value: 'Let ' },
        { type: 'strong', children: [formula('x_1 * y_1')] },
        { type: 'text', value: ' be ' },
        formula('z', false, '\\(z\\)'),
        { type: 'text', value: '.' },
      ],
    },
  ]);
  const [table] = parseMarkdown('| f | v |\n| - | - |\n| $|x|$ | 1 |');
  assert.ok(table.type === 'table');
  assert.deepEqual(table.rows, [[[formula('|x|')], [{ type: 'text', value: '1' }]]]);
  const [list] = parseMarkdown('- one\n\n  $$\n  a\n  $$');
  assert.ok(list.type === 'list');
  assert.deepEqual(list.items[0].blocks[1], {
    type: 'paragraph',
    children: [formula('a', true, '$$\n  a\n  $$')],
  });
});

test('code, addresses and prices hold no formulas', () => {
  assert.deepEqual(parseMarkdown('`$x$` costs $5 and $10'), [
    {
      type: 'paragraph',
      children: [
        { type: 'code', value: '$x$' },
        { type: 'text', value: ' costs $5 and $10' },
      ],
    },
  ]);
  assert.deepEqual(parseMarkdown('```sh\necho $a$\n```\n\n$x$')[0], {
    type: 'code',
    lang: 'sh',
    value: 'echo $a$',
  });
  const [paragraph] = parseMarkdown(
    '[$x$](https://example.com/$a$) https://example.com/?q=$b$ ![$c$](plots/$d$.png)',
  );
  assert.ok(paragraph.type === 'paragraph');
  assert.deepEqual(
    paragraph.children.filter((node) => node.type !== 'text'),
    [
      {
        type: 'link',
        label: [formula('x')],
        url: 'https://example.com/$a$',
        safeUrl: 'https://example.com/$a$',
      },
      {
        type: 'link',
        label: [{ type: 'text', value: 'https://example.com/?q=$b$' }],
        url: 'https://example.com/?q=$b$',
        safeUrl: 'https://example.com/?q=$b$',
      },
      { type: 'image', alt: '$c$', url: 'plots/$d$.png' },
    ],
  );
});

test('a formula still arriving is drawn as far as it has come', () => {
  assert.deepEqual(parseMarkdown('So\n\n$$\na = b', true)[1], {
    type: 'paragraph',
    children: [formula('a = b', true, '$$\na = b')],
  });
  assert.equal(JSON.stringify(parseMarkdown('So\n\n$$\na = b')).includes('"math"'), false);
});

test('a paragraph parts at what stands on its own, without the breaks around it', () => {
  const [paragraph] = parseMarkdown('Before\n$$a$$\nafter ![p](p.png)');
  assert.ok(paragraph.type === 'paragraph');
  assert.deepEqual(
    paragraphParts(
      paragraph.children,
      (node) => node.type === 'image' || (node.type === 'math' && node.display),
    ),
    [
      [{ type: 'text', value: 'Before' }],
      formula('a', true),
      [{ type: 'text', value: 'after ' }],
      { type: 'image', alt: 'p', url: 'p.png' },
    ],
  );
});
