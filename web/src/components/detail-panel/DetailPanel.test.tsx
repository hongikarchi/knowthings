import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  matchRegistry,
  normalizeMarkup,
  propName,
  registryVariants,
} from '../../lib/catalog/markup';
import { uiIcon } from '../../lib/ui/react';
import { Button } from '../button/Button';
import { List, ListItem } from '../list/List';
import { PageHeader } from '../page-header/PageHeader';
import { StatusTag } from '../status-tag/StatusTag';
import { Tag } from '../tag/Tag';
import { DetailPanel, DetailPanelSection, type DetailPanelProps } from './DetailPanel';
import navigationCss from '../../lib/ui/topics/navigation.css?raw';

// Every value file, whatever files the project keeps its values in.
const values = Object.values(
  import.meta.glob<string>('../../tokens/**/*.css', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
).join('\n');

/** The registry's sample: an opened work item with its head, two files and a line, the foot when asked, and the
    writing line wherever it stands (in the foot, or at the body's end with or without a foot). */
const writing = (
  <>
    <input className="ui-input" type="text" placeholder="의견 쓰기" aria-label="의견 쓰기" />
    <Button
      type="submit"
      variant="secondary"
      icon="only"
      iconContent={uiIcon('arrow-up')}
      aria-label="의견 올리기"
    />
  </>
);
const sample = (p: DetailPanelProps) => (
  <DetailPanel
    aria-label="2층 평면도 수정"
    where={
      <>
        <span>증축 설계</span>
        {uiIcon('chevron-right', 's')}
        <b className="ui-mono">W-112</b>
      </>
    }
    onClose={() => {}}
    {...(p.foot === 'pinned' || p.writeLine === 'end' ? { write: writing } : {})}
    {...(p.foot === 'pinned'
      ? {
          more: (
            <Button variant="ghost" size="s" icon="start" iconContent={uiIcon('more-horizontal')}>
              더 보기
            </Button>
          ),
          actions: (
            <>
              <Button variant="secondary" size="s">
                돌려보내기
              </Button>
              <Button size="s" icon="start" iconContent={uiIcon('check')}>
                검토 완료
              </Button>
            </>
          ),
        }
      : {})}
    {...p}
  >
    <PageHeader
      size="s"
      marks={
        <>
          <StatusTag status="review" />
          <Tag>도면</Tag>
        </>
      }
      line="열람실과 서가 사이 통로 폭을 넓힌다."
    >
      2층 평면도 수정
    </PageHeader>
    <DetailPanelSection heading="파일" count={2}>
      <List density="compact" leading="icon" row="plain">
        <ListItem leadingContent={uiIcon('file-text')} meta="2.4MB">
          2층 평면도 rev3.pdf
        </ListItem>
        <ListItem leadingContent={uiIcon('file-text')} meta="310KB">
          구조 협의 메모.pdf
        </ListItem>
      </List>
    </DetailPanelSection>
    <DetailPanelSection heading="남길 말">
      <p>면적표만 고치면 닫아도 됩니다.</p>
    </DetailPanelSection>
  </DetailPanel>
);

/** Both sides without what differs by design: the generated ids, the registry's stand-ins for behaviour (the toast
    of its send button, the form that does not send), and the list's defaults the registry's short rows leave out. */
const plain = (html: string) =>
  normalizeMarkup(
    html
      .replace(/ (id|aria-labelledby)="[^"]*"/g, ' $1="x"')
      .replace(/ data-toast="[^"]*"/g, '')
      .replace(/ onsubmit="return false"/g, '')
      .replace(/(<ul class="ui-list")[^>]*>/, '$1>'),
  );

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('detail-panel', sample)).toEqual([]);
});

test('with the sample filled in, every variant is the registry markup', () => {
  for (const v of registryVariants('detail-panel')) {
    // the catalogue's key write-line is the prop writeLine
    const props = Object.fromEntries(Object.entries(v.changed).map(([k, x]) => [propName(k), x]));
    expect(plain(renderToStaticMarkup(sample(props as DetailPanelProps)))).toBe(plain(v.html));
  }
});

// data-write is the program's hook for the button that writes a change (src/pages, scripts/check/program-drive.ts):
// a part that wrote it on its root would be found in its place.
test('where the writing line stands is written as data-write-line, never as data-write', () => {
  for (const v of registryVariants('detail-panel')) expect(v.html).not.toMatch(/ data-write=/);
  expect(renderToStaticMarkup(<DetailPanel writeLine="end">몸</DetailPanel>)).toContain(
    'data-write-line="end"',
  );
});

test('whether there is a foot follows what is given for it, unless said', () => {
  const bare = renderToStaticMarkup(<DetailPanel>몸</DetailPanel>);
  expect(bare).toBe(
    '<section class="ui-detail-panel" data-foot="none" data-rules="none" data-write-line="foot"><div class="ui-detail-panel__body">몸</div></section>',
  );
  const footed = renderToStaticMarkup(<DetailPanel actions={<Button size="s">닫기</Button>} />);
  expect(footed).toContain('data-foot="pinned"');
  expect(footed).toContain('<div class="ui-detail-panel__actions"><button');
  expect(footed).not.toContain('ui-detail-panel__write');
  expect(
    renderToStaticMarkup(<DetailPanel foot="none" actions={<Button size="s">닫기</Button>} />),
  ).not.toContain('ui-detail-panel__foot');
});

test('the writing line stands in the foot, or ends the body when asked, and makes no foot there', () => {
  const field = <input className="ui-input" aria-label="의견 쓰기" />;
  const inFoot = renderToStaticMarkup(<DetailPanel write={field}>몸</DetailPanel>);
  expect(inFoot).toContain('data-foot="pinned"');
  expect(inFoot).toContain(
    '<div class="ui-detail-panel__body">몸</div><footer class="ui-detail-panel__foot"><form class="ui-detail-panel__write">',
  );
  const atEnd = renderToStaticMarkup(
    <DetailPanel writeLine="end" write={field}>
      몸
    </DetailPanel>,
  );
  expect(atEnd).toContain('data-foot="none" data-rules="none" data-write-line="end"');
  expect(atEnd).toContain(
    '<div class="ui-detail-panel__body">몸<form class="ui-detail-panel__write">',
  );
  expect(atEnd).not.toContain('ui-detail-panel__foot');
  const both = renderToStaticMarkup(
    <DetailPanel writeLine="end" write={field} actions={<Button size="s">닫기</Button>} />,
  );
  expect(both).toMatch(
    /<\/form><\/div><footer class="ui-detail-panel__foot"><div class="ui-detail-panel__actions">/,
  );
});

// A pinned foot is pinned on a phone too: in the frame's screen the screen holds still and the body scrolls.
test('in the frame’s screen a pinned foot stays: the screen does not scroll, the body does', () => {
  expect(navigationCss).toMatch(
    /\.ui-app-frame__screen:has\(> \.ui-detail-panel\[data-foot='pinned'\]\) \{\s*overflow: hidden;/,
  );
  expect(navigationCss).toMatch(
    /\.ui-app-frame__screen > \.ui-detail-panel\[data-foot='pinned'\] > \.ui-detail-panel__body \{\s*flex: 1 1 auto;\s*overflow-y: auto;/,
  );
  expect(navigationCss).toMatch(
    /\.ui-detail-panel__actions\s+\.ui-button \{\s*min-height: var\(--size-hit-touch\);/,
  );
});

test('the head is drawn for where it is or for a way to close; the close button is named', () => {
  expect(renderToStaticMarkup(<DetailPanel where="도면" />)).not.toContain('<button');
  expect(renderToStaticMarkup(<DetailPanel onClose={() => {}} closeLabel="작업 닫기" />)).toContain(
    'aria-label="작업 닫기"',
  );
});

test('a section is named by its heading; its count is read with its words', () => {
  const html = renderToStaticMarkup(
    <DetailPanelSection heading="의견" count={4} countLabel={(n) => `${n}건`} note="3 / 4" />,
  );
  const id = /aria-labelledby="([^"]+)"/.exec(html)?.[1];
  expect(html).toContain(`<h3 id="${id}">의견</h3>`);
  expect(html).toContain(
    '<span class="ui-detail-panel__count"><span class="ui-vh"> 4건</span><span aria-hidden="true">4</span></span>',
  );
  expect(html).toContain('<span class="ui-detail-panel__note">3 / 4</span>');
});

// The panel may be wider than the frame's aside; its own width is a private value of the aside that holds it.
test('in the frame’s aside the panel sets its own width, wider than --screen-aside', () => {
  const rem =
    /\.ui-app-frame__aside:has\(> \.ui-detail-panel\) \{[^}]*--_panel:\s*([\d.]+)rem/.exec(
      navigationCss,
    )?.[1];
  const aside = /--screen-aside:\s*(\d+)px/.exec(values)?.[1];
  expect(rem).toBeDefined();
  expect(aside).toBeDefined();
  expect(Number(rem) * 16).toBeGreaterThan(Number(aside));
});
