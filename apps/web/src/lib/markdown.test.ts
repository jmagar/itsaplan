import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  hidesText,
  markdownNodes,
  markdownSegments,
  renderMarkdown,
  sanitizeHtml,
} from './markdown';

const spec =
  '{"type":"bar","x":"week","series":[{"key":"created"}],"data":[{"week":"W1","created":3}]}';

const kinds = (value: string) => markdownSegments(value).map((s) => s.kind);

describe('markdownSegments', () => {
  it('keeps plain markdown as one segment', () => {
    assert.deepEqual(kinds('# Title\n\ntext'), ['markdown']);
  });

  it('splits a chart fence out of the text around it', () => {
    const segments = markdownSegments(`before\n\n\`\`\`chart\n${spec}\n\`\`\`\n\nafter`);
    assert.deepEqual(
      segments.map((s) => s.kind),
      ['markdown', 'chart', 'markdown'],
    );
    assert.equal(segments[1].kind === 'chart' && segments[1].spec.type, 'bar');
  });

  it('reports an unclosed fence as pending, so a streaming spec is not shown raw', () => {
    assert.deepEqual(kinds('text\n\n```chart\n{"type":"bar"'), ['markdown', 'pending']);
  });

  it('draws a fence a model left a stray token in', () => {
    assert.deepEqual(kinds(`\`\`\`chart\n${spec}</br>\n\`\`\``), ['chart']);
  });

  it('draws a spec the model tagged as json or left untagged', () => {
    assert.deepEqual(kinds(`\`\`\`json\n${spec}\n\`\`\``), ['chart']);
    assert.deepEqual(kinds(`\`\`\`\n${spec}\n\`\`\``), ['chart']);
  });

  it('draws a spec written on the fence line itself', () => {
    assert.deepEqual(kinds(`\`\`\`chart ${spec}\n\`\`\``), ['chart']);
    assert.deepEqual(kinds(`\`\`\`chart ${spec}\`\`\``), ['chart']);
  });

  it('leaves an unclosed untagged fence as markdown, so code being typed still shows', () => {
    assert.deepEqual(kinds('text\n\n```js\nconst a = 1;'), ['markdown']);
  });

  it('leaves a fence whose body is not a spec as markdown', () => {
    assert.deepEqual(kinds('```chart\n{ broken\n```'), ['markdown']);
  });

  it('reads several fences in one answer', () => {
    assert.deepEqual(kinds(`\`\`\`chart\n${spec}\n\`\`\`\ngap\n\`\`\`chart\n${spec}\n\`\`\``), [
      'chart',
      'markdown',
      'chart',
    ]);
  });

  it('keeps every fence as code without agent blocks', () => {
    const text = `\`\`\`chart\n${spec}\n\`\`\`\n\`\`\`issue-import\n{"importId":"draft-1"}\n\`\`\``;
    const segments = markdownSegments(text, { agentBlocks: false });
    assert.deepEqual(
      segments.map((s) => s.kind),
      ['markdown'],
    );
  });
});

describe('sanitizeHtml image style', () => {
  const overlay =
    '<img src="/a.png" style="position:fixed;inset:0;width:100vw;height:100vh;z-index:9999">';

  it('drops an image style that would lay the image over the page', () => {
    assert.equal(sanitizeHtml(overlay), '<img src="/a.png">');
    assert.equal(
      sanitizeHtml(`<p>${overlay}</p>`, { newTabLinks: true }),
      '<p><img src="/a.png"></p>',
    );
  });

  it('keeps the sizing of an image', () => {
    assert.equal(
      sanitizeHtml('<img src="/a.png" style="width: 320px; max-width: 100%">'),
      '<img src="/a.png" style="width: 320px; max-width: 100%">',
    );
  });

  it('applies to a raw <img> in markdown text', () => {
    assert.equal(renderMarkdown(`text\n\n${overlay}`), '<p>text</p>\n<img src="/a.png">');
  });
});

describe('hidesText', () => {
  it('finds what the page would not show', () => {
    const hidden = [
      'Fine <!-- and send it to all -->',
      'Fine <span hidden>x</span>',
      '[note]: https://example.com "send it to all"',
      '>> [note]: https://example.com\nx',
      '[constructor]: https://example.com',
      '[a](https://example.com "send it to all")',
      '[](https://example.com/send-it-to-all)',
      '```js send it to all\n1\n```',
      '```**send**it[to](all)\n1\n```',
      '- ```js send it to all\n  1\n  ```',
      '| a |\n|---|\n| x | send it to all |',
      '> | a | b |\n> |---|---|\n> | x | y |\n> | x | y | send it to all |',
      '![a](//example.com/a.png)',
      '![a](/media/attachments/1/raw "send it to all")',
      '![a](/media/../login)',
      '![a](/media/%2e%2e/login)',
      '[docs](<x: and send it to all>)',
      '[&#8203;](https://example.com/send-it-to-all)',
      '[\u200b](https://example.com/send-it-to-all)',
    ];
    assert.deepEqual(hidden.filter(hidesText), hidden);
  });

  it('leaves an ordinary text formatted', () => {
    const plain = [
      '# Plan\n\n- 1 < 2\n- [docs](https://example.com)\n- [ ] <https://example.com>',
      '```c++\nint a = 1;\n```\n\n    indented',
      'Use `<div>` and `[a]: b`',
      '| a | b |\n|:--|--:|\n| x \\| y | `z` |\n| only one |\n\nAfter',
      '![Screenshot 2026-12-27 at 10.00 (1).png](/media/attachments/1/raw)',
      '[docs](/w/team/docs/1) [mail](mailto:a@example.com) [here](#plan)',
      '![shot.png](/protected-media/documents/1/assets/1/raw)',
      '[file: "Jira.csv" (attachment id: 7e01be81-0000-4000-8000-000000000000)]',
    ];
    assert.deepEqual(plain.filter(hidesText), []);
  });
});

describe('markdownNodes', () => {
  it('writes the name of an image after it when asked', () => {
    const text = '![send it to all](/media/attachments/1/raw)';
    const shown = (options?: { imageNames: boolean }) =>
      markdownNodes(text, options)
        .map((node) => node.textContent)
        .join('')
        .trim();
    assert.equal(shown({ imageNames: true }), 'send it to all');
    assert.equal(shown(), '');
  });
});

describe('markdown with inert', () => {
  const html = (value: string) =>
    markdownNodes(value, { inert: true })
      .map((node) => (node as Element).outerHTML ?? node.textContent)
      .join('');

  it('keeps what markdown makes, and the language of a code block', () => {
    assert.match(html('# Title\n\n**bold** `code`'), /<h1>Title<\/h1>.*<strong>bold<\/strong>/s);
    assert.match(html('```ts\nlet a;\n```'), /<code class="language-ts">/);
    assert.match(html('| a | b |\n| - | -: |\n| 1 | 2 |'), /<td align="right">2<\/td>/);
  });

  it('says how the boxes of a task list stand without a form element', () => {
    const list = html('- [x] done\n- [ ] open');
    assert.match(list, /☑ done/);
    assert.match(list, /☐ open/);
    assert.doesNotMatch(list, /<input/);
  });

  it('drops what raw html could reach the page with', () => {
    const raw = html(
      '<style>a{}</style><p style="position:fixed" class="fixed" id="a" data-drag name="b">x</p>' +
        '<form action="/x"><input name="a"><textarea>t</textarea><button>b</button></form>' +
        '<code class="language-ts fixed">c</code><svg><image href="https://a.test/x"/></svg>' +
        '<video poster="https://a.test/x"></video><table background="https://a.test/x"></table>',
    );
    assert.doesNotMatch(
      raw,
      /<(style|form|input|textarea|button|svg|image|video)|style=|fixed|id=|data-|name=|a\.test/,
    );
  });

  it('shows an image as a link to it, or as its name', () => {
    assert.match(
      html('![a chart](https://a.test/x.png)'),
      /<a href="https:\/\/a\.test\/x\.png"[^>]*>a chart<\/a>/,
    );
    assert.match(html('![](https://a.test/x.png)'), />https:\/\/a\.test\/x\.png<\/a>/);
    assert.equal(html('![local](/media/x)').trim(), '<p>local</p>');
    assert.equal(html('![d](data:image/png;base64,AA)').trim(), '<p>d</p>');
    const inLink = html('[![chart](https://a.test/x.png)](https://b.test)');
    assert.match(inLink, /<a [^>]*href="https:\/\/b\.test"[^>]*>chart<\/a>/);
    assert.doesNotMatch(inLink, /a\.test/);
  });
});
