import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { byteLength } from '../../lib/bytes';
import { documentOf } from '../../lib/sample/archive';
import { DocumentText } from './DocumentText';

/** The document drawn with the words from one text up to and with another marked. */
function draw(text: string, first?: string, last = first) {
  const from = text.indexOf(first ?? '');
  const to = text.indexOf(last ?? '', from) + (last?.length ?? 0);
  const mark = first
    ? { start: byteLength(text.slice(0, from)), length: byteLength(text.slice(from, to)) }
    : null;
  return renderToStaticMarkup(<DocumentText text={text} mark={mark} />);
}
const marked = (html: string) => [...html.matchAll(/<mark[^>]*>(.*?)<\/mark>/gs)].map((m) => m[1]);
const words = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(
      /&(lt|gt|amp|quot|#x27);/g,
      (_, s) => ({ lt: '<', gt: '>', amp: '&', quot: '"' })[s as string] ?? "'",
    )
    .split(/\s+/)
    .filter(Boolean);

const merged = `앞의 글이다.

<table>
<tr><th rowspan="2">층</th><th colspan="2">면적</th></tr>
<tr><td>실내</td><td>실외</td></tr>
<tr><td>1층</td><td>120</td><td>30</td></tr>
<tr><td>2층</td><td>95</td><td></td></tr>
</table>

뒤의 글이다.`;

test('a table is a table with its merged cells, and its first row is the head', () => {
  const html = draw(merged);
  expect(html).toContain(
    '<th scope="col" rowSpan="2">층</th><th scope="col" colSpan="2">면적</th>',
  );
  expect(html).toContain('<tr><td>1층</td><td>120</td><td>30</td></tr>');
  expect(html).toMatch(/<p>앞의 글이다\.<\/p>.*<table.*<\/table>.*<p>뒤의 글이다\.<\/p>/s);
  expect(words(html).join(' ')).not.toMatch(/[<>|]/);
});

test('the cited place is marked in every cell it touches', () => {
  expect(marked(draw(merged, '120'))).toEqual(['120']);
  expect(marked(draw(merged, '실외', '2층'))).toEqual(['실외', '1층', '120', '30', '2층']);
  expect(marked(draw(merged, '글이다', '면적'))).toEqual(['글이다.', '층', '면적']);
  expect(marked(draw(merged, '95', '뒤의'))).toEqual(['95', '뒤의']);
});

test('a place that begins or ends inside a tag marks the words in it', () => {
  expect(marked(draw(merged, 'd>120', '30</'))).toEqual(['120', '30']);
  expect(marked(draw(merged, 'span="2">면', '실내</td><t'))).toEqual(['면적', '실내']);
});

test('only table tags are read, everything else of the document stays text', () => {
  const html = draw(`<script>가</script> <img src=x onerror="나"> <a href="javascript:다">라</a>

<table>
<tr><th><b style="color:red">마</b></th><th>&lt;script&gt;바&lt;/script&gt;</th></tr>
<tr><td><img src=x onerror="사"></td><td><iframe src="아"></iframe></td></tr>
</table>

<table>
<tr><td onclick="자">차</td></tr>
</table>

| <svg onload="카"> | 타 |
| --- | --- |
| <style>파</style> | 하 |`);
  const tags = [...html.matchAll(/<([a-z]+)([^>]*)>/g)];
  expect(new Set(tags.map((m) => m[1]))).toEqual(
    new Set(['div', 'p', 'table', 'tbody', 'tr', 'th', 'td']),
  );
  // the table part's own data-… aside
  const attributes = tags.flatMap((m) => [...m[2]!.matchAll(/ (?!data-)([\w-]+)=/g)]);
  expect(new Set(attributes.map((m) => m[1]))).toEqual(new Set(['class', 'scope']));
  expect(html).toContain('&lt;script&gt;가&lt;/script&gt;');
  expect(html).toContain('<th scope="col">&lt;script&gt;바&lt;/script&gt;</th>');
  expect(html).toContain('&lt;td onclick=&quot;자&quot;&gt;차&lt;/td&gt;');
});

test('no word of a document is left out, whole tables or broken ones', () => {
  const text = documentOf(202).text;
  const signs = /<\/?(?:table|t[rdh])[^>]*>|(?<!\\)\||---/g;
  const plain = (s: string) => s.replace(signs, ' ').replace(/<br>/g, ' ').replace('&amp;', '&');
  const cut = text.lastIndexOf('<table>');
  expect(words(draw(text))).toEqual(
    `${plain(text.slice(0, cut))} ${text.slice(cut)}`.split(/\s+/).filter(Boolean),
  );
});

test('in a long document rows far from the marked place wait as plain words', () => {
  const rows = Array.from({ length: 6_000 }, (_, i) => `| ${i}번 | 방 &amp; 창고 |`);
  const text = ['| 번호 | 이름 |', '| --- | --- |', ...rows].join('\n');
  const near = (html: string, n: number) => html.includes(`<td>${n}번</td>`);
  const start = draw(text);
  expect([near(start, 0), near(start, 3_000), near(start, 5_999)]).toEqual([true, false, false]);
  expect(words(start).filter((w) => w.endsWith('번'))).toHaveLength(6_000);
  const cited = draw(text, '3000번');
  expect(marked(cited)).toEqual(['3000번']);
  expect([near(cited, 0), near(cited, 3_001), near(cited, 5_999)]).toEqual([false, true, false]);
});
