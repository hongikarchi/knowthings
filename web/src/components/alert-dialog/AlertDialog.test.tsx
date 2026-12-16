import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Button } from '../button/Button';
import { AlertDialog } from './AlertDialog';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-static: the registry draws a still specimen in place; the live component is fixed over its scrim.
  expect(
    matchRegistry(
      'alert-dialog',
      (p) => (
        <AlertDialog open title="도면 3장을 지울까요?" {...p}>
          지우면 되돌릴 수 없습니다.
        </AlertDialog>
      ),
      { ignoreData: ['static'] },
    ),
  ).toEqual([]);
});

test('the question, the line under it and the answers, named for a screen reader', () => {
  const html = renderToStaticMarkup(
    <AlertDialog
      open
      title="도면 3장을 지울까요?"
      actions={
        <>
          <Button variant="secondary">취소</Button>
          <Button>지우기</Button>
        </>
      }
    >
      지우면 되돌릴 수 없습니다.
    </AlertDialog>,
  );
  expect(html).toContain('role="alertdialog"');
  expect(html).toMatch(/aria-labelledby="[^"]+"/);
  expect(html).toMatch(/aria-describedby="[^"]+"/);
  expect(html).toContain('<div class="ui-alert-dialog__foot"><button');
  expect(html).toContain('ui-alert-dialog__scrim');
});
