import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { uiIcon } from '../../lib/ui/react';
import { Button } from '../button/Button';
import { GoneState } from './GoneState';

const said = {
  'broken-link': [
    '이 주소로는 찾을 수 없습니다',
    '옮겨졌거나 주소가 바뀌었을 수 있습니다',
    '도면 목록으로',
  ],
  deleted: ['이 도면은 지워졌습니다', '12.12에 지워졌습니다', '도면 목록으로'],
  ended: ['접수가 끝났습니다', '12.10 17:00에 마감했습니다', '다른 접수 보기'],
} as const;
const render = (p: Record<string, any>) => {
  const [text, note, go] = said[(p.reason ?? 'broken-link') as keyof typeof said];
  return (
    <GoneState
      {...p}
      cause={note}
      action={
        <Button variant="secondary" size="s" icon="start" iconContent={uiIcon('arrow-left')}>
          {go}
        </Button>
      }
    >
      {text}
    </GoneState>
  );
};

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('gone-state', render)).toEqual([]);
});

test('the whole markup is the registry render for every variant, the icon chosen by the reason', () => {
  for (const v of registryVariants('gone-state'))
    expect(renderToStaticMarkup(render(v.changed)).replace(/\/>/g, '>')).toBe(
      v.html.replace(/\/>/g, '>'),
    );
});
