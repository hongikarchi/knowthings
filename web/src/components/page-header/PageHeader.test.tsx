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
import { Person } from '../person/Person';
import { Tag } from '../tag/Tag';
import { PageHeader, PageHeaderFact, type PageHeaderProps } from './PageHeader';
import navigationCss from '../../lib/ui/topics/navigation.css?raw';

/** The registry's sample: a project's head with its phase and code, who leads it and when it is due. */
const sample = (p: PageHeaderProps) => (
  <PageHeader
    marks={
      <>
        <Tag>실시설계</Tag>
        <span className="ui-mono">P-01</span>
      </>
    }
    line="지상 3층, 도서 제출까지 74일."
    hasLine="true"
    facts={
      <>
        <PageHeaderFact label="담당">
          <Person role="hidden">김설계</Person>
        </PageHeaderFact>
        <PageHeaderFact label="마감" tabular>
          12.18
        </PageHeaderFact>
      </>
    }
    actions={
      <Button size="s" icon="start" iconContent={uiIcon('plus')}>
        새 작업
      </Button>
    }
    {...p}
  >
    증축 설계
  </PageHeader>
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('page-header', sample)).toEqual([]);
});

test('with the sample filled in, every variant is the registry markup', () => {
  for (const v of registryVariants('page-header')) {
    // the catalogue's key has-line is the prop hasLine
    const props = Object.fromEntries(Object.entries(v.changed).map(([k, x]) => [propName(k), x]));
    expect(normalizeMarkup(renderToStaticMarkup(sample(props as PageHeaderProps)))).toBe(
      normalizeMarkup(v.html),
    );
  }
});

test('the title is the h1 of a screen, the h2 of an opened thing, or the level asked for', () => {
  expect(renderToStaticMarkup(<PageHeader>도면</PageHeader>)).toContain(
    '<h1 class="ui-page-header__title">도면</h1>',
  );
  expect(renderToStaticMarkup(<PageHeader size="s">도면</PageHeader>)).toContain('<h2 class=');
  expect(renderToStaticMarkup(<PageHeader level={3}>도면</PageHeader>)).toContain('<h3 class=');
});

test('whether there is a line follows the line given, unless said', () => {
  expect(renderToStaticMarkup(<PageHeader>도면</PageHeader>)).toContain('data-has-line="false"');
  const lined = renderToStaticMarkup(<PageHeader line="한 줄">도면</PageHeader>);
  expect(lined).toContain('data-has-line="true"');
  expect(lined).toContain('<p class="ui-page-header__line">한 줄</p>');
  expect(
    renderToStaticMarkup(
      <PageHeader line="한 줄" hasLine="false">
        도면
      </PageHeader>,
    ),
  ).not.toContain('ui-page-header__line');
});

// The large scale changes the title's size and nothing else: the roles are read from the part's own rules.
test('the large scale sets the title at the headline size, or at the heading size in the small head', () => {
  expect(renderToStaticMarkup(<PageHeader>도면</PageHeader>)).toContain('data-scale="default"');
  expect(renderToStaticMarkup(<PageHeader scale="large">도면</PageHeader>)).toContain(
    'data-scale="large"',
  );
  const size = (selector: string) =>
    new RegExp(
      `\\n${selector.replace(/[.[\]]/g, '\\$&')} \\.ui-page-header__title \\{[^}]*font-size:\\s*var\\((--[\\w-]+)\\)`,
    ).exec(navigationCss)?.[1];
  expect(size(".ui-page-header[data-scale='large']")).toBe('--type-headline');
  expect(size(".ui-page-header[data-size='s'][data-scale='large']")).toBe('--type-heading');
});

test('marks, facts and actions not given are not drawn', () => {
  expect(renderToStaticMarkup(<PageHeader>도면</PageHeader>)).not.toMatch(
    /__marks|__facts|__actions/,
  );
});
