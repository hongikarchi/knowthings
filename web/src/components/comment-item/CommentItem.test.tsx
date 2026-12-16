import type { ReactNode } from 'react';
import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { Tag } from '../tag/Tag';
import { CommentItem } from './CommentItem';

/** The registry's sample comment, given to the component as its texts, photos and file. */
const sample = ({ media, by, fold }: Record<string, string | undefined> = {}) => ({
  author: by === 'ai' ? '도우미' : '김설계',
  marks: by === 'ai' ? <Tag>AI</Tag> : undefined,
  foldLines: 2,
  time: '2시간 전',
  dateTime: '2026-12-14T09:20',
  html:
    fold && fold !== 'none'
      ? '<p>계단 폭을 1.2m로 넓히면 복도가 줄어듭니다. 피난 거리는 그대로이고, 창고 문의 위치만 옮기면 됩니다. 옮긴 도면을 오늘 올리겠습니다.</p>'
      : media === 'file'
        ? '<p>검토 자료를 올립니다. 고칠 곳은 <a href="#">회의 기록</a>에 적었습니다.</p>'
        : media === 'photos'
          ? '<p>현장 사진 세 장입니다. 둘째 사진의 <strong>창 위치</strong>를 봐 주세요.</p>'
          : '<p>내일 회의는 <strong>오후 두 시</strong>로 옮깁니다.</p>',
  photos: [1, 2, 3].map(() => ({
    node: (
      <svg className="ui-pic" viewBox="0 0 160 100" preserveAspectRatio="none" aria-hidden="true" />
    ),
  })),
  file: { name: '검토 자료.pdf', size: '2.4MB', href: '#' },
});

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('comment-item', (p) => <CommentItem {...sample(p)} {...p} />, {
      ignoreData: ['ui'],
    }),
  ).toEqual([]);
});

test('each variant is the registry comment: avatar, head, text, then the photos or the file', () => {
  for (const v of registryVariants('comment-item'))
    expect(
      // React writes the time's attribute as dateTime; HTML attribute names are not case-sensitive.
      renderToStaticMarkup(<CommentItem {...sample(v.changed)} {...v.changed} />).replace(
        ' dateTime=',
        ' datetime=',
      ),
    ).toBe(
      v.html
        // data-ui is the registry's hook for UI.part; data-toast opens the sample photo in the catalogue, where a
        // React host gives onPhotoOpen.
        .replace(/ data-ui="(markdown-view|comment-fold)"/g, '')
        .replace(/ data-toast="[^"]*"/g, ''),
    );
});

test('a photo is opened by its place', () => {
  const html = renderToStaticMarkup(
    <CommentItem media="photos" author="이" photos={[{ src: 'a.webp', alt: '창' }]} />,
  );
  expect(html).toContain('aria-label="창 크게 보기"');
  expect(html).toContain('<img src="a.webp" alt="창"/>');
  expect(
    renderToStaticMarkup(<CommentItem media="photos" photos={[{ src: 'b.webp' }]} />),
  ).toContain('aria-label="사진 1 크게 보기"');
});

test('a file without an address is shown, not linked', () => {
  const html = renderToStaticMarkup(<CommentItem media="file" file={{ name: '검토 자료.pdf' }} />);
  expect(html).toContain('<span class="ui-comment-item__file">');
  expect(html).not.toContain('<a ');
});

test('the face takes the first letter of the text in a name that is not only text', () => {
  const face = (author: ReactNode) =>
    /aria-hidden="true">([^<]*)</.exec(renderToStaticMarkup(<CommentItem author={author} />))![1];
  expect(
    face(
      <>
        <b>이구조</b> 소장
      </>,
    ),
  ).toBe('이');
  expect(face([null, '박시공'])).toBe('박');
  expect(face(<i />)).toBe('');
});

test('marks stand by the name and tools at the end of the head', () => {
  expect(
    renderToStaticMarkup(<CommentItem author="이" marks="표" time="방금" tools="단추" />),
  ).toContain(
    '이</b>표<time class="ui-comment-item__time">방금</time><span class="ui-comment-item__tools">단추</span></header>',
  );
});
