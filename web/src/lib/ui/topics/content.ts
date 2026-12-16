/* Topic: 글과 사진 (Text and photos). Registry and behaviour; the look is in content.css.
   Parts that show what people wrote and the pictures they put up: a markdown text, a comment, a file path,
   a photo being attached, a photo opened large. Follows the model topics: render(p) draws the component
   alone, stage() draws it in a small piece of a screen and it works when pressed.

   markdown-view styles the plain HTML a markdown renderer writes (h1 to h6, p, a, ul, ol, li, a task
   checkbox, img, code, pre, blockquote, hr, table), so a project puts its renderer's output inside
   <div class="ui-markdown-view"> and adds nothing else. Inside a screen that has its own title, the host
   tells its renderer to start headings at h2 (most renderers have such an option), as the samples do.
   Tasks: read-only ones are the renderer's disabled checkboxes; checkable ones are enabled, and the host
   listens for their "change" event to write the source back. A checkbox needs a name: best the task's
   text in a <label> around it (the samples); the part markdown-view below names a bare one (GitHub's
   "<input> text") from its item's text, and a React host does the same. */
import { UI, type Topic, type Props } from '../ui';
import { copyText } from '../copy';
import { hideLastStop } from '../fold';
import { askedName, matching, putName } from '../mention';
import { copiedLabel, copyLabel, copySaid, splitPath } from './content-path';

const { attrs, icon, pic, esc, $, $$, on } = UI;

/* one task of a task list: the checkbox inside its label, as a markdown renderer can be told to write it.
   The forced state goes on the first box only, and only on a box that can be pressed. */
const task = (text: string, checked: boolean, p: Props, first: boolean) => {
  const ro = p.tasks === 'read-only';
  const st = first && !ro && p.state && p.state !== 'default' ? ` data-state="${p.state}"` : '';
  return `<li><label><input type="checkbox"${checked ? ' checked' : ''}${ro ? ' disabled' : ''}${st}> ${text}</label></li>`;
};

/* the body of a short note; the comment item (below) shows a smaller one */
const noteBody = (p: Props) =>
  `<h2>회의 정리</h2>
<p>다음 검토 전에 <a href="#">공유 폴더</a>의 자료를 확인해 주세요. 파일 이름은 <code>2026-12-검토</code>로 맞춥니다.</p>
<h3>할 일</h3>
<ul>${task('자료 모으기', true, p, true)}${task('사진 고르기', false, p, false)}${task('설명 쓰기', false, p, false)}</ul>
<h3>순서</h3>
<ol><li>초안을 올린다</li><li>의견을 받는다<ul><li>사진</li><li>도면</li></ul></li></ol>
<blockquote><p>사진은 원본으로 올려 주세요.</p></blockquote>
<table><thead><tr><th>자료</th><th>수량</th></tr></thead><tbody><tr><td>사진</td><td>12</td></tr><tr><td>도면</td><td>3</td></tr></tbody></table>
<p>${pic()}</p>`;

/** A markdown text. `body` is the renderer's HTML; without it the sample note is shown. */
const markdownView = (p: Props, body?: string) =>
  `<div ${attrs('markdown-view', { density: p.density, tasks: p.tasks })} data-ui="markdown-view">${body ?? noteBody(p)}</div>`;
UI.markdownView =
  markdownView; /* the comment item and other topics call UI.markdownView(p, html) */

/* comment-item: the avatar (hidden from screen readers, the name follows it), the author and the time, the
   body as a compact markdown view, then the photos (each opens large) or the files */
const commentPhotos = (n: number) =>
  `<div class="ui-comment-item__photos">${Array.from({ length: n }, (_, i) => `<button type="button" class="ui-comment-item__photo" aria-label="사진 ${i + 1} 크게 보기" data-toast="사진 ${i + 1} 크게 보기">${pic()}</button>`).join('')}</div>`;
const commentFile = (name: string, size: string) =>
  `<a href="#" class="ui-comment-item__file">${icon('file')}<span class="ui-comment-item__file-name">${name}</span><i class="ui-tabular">${size}</i></a>`;
const commentItem = (
  given: Props,
  c: {
    who?: string;
    time?: string;
    at?: string;
    body?: string;
    marks?: string;
    tools?: string;
  } = {},
) => {
  const p: Props = {
    media: 'none',
    state: 'default',
    by: 'person',
    size: 'm',
    fold: 'none',
    ...given,
  };
  const ai = p.by === 'ai',
    folds = p.fold !== 'none';
  const who = c.who ?? (ai ? '도우미' : '김설계');
  const marks = c.marks ?? (ai ? UI.tag('neutral', 'AI') : '');
  const body =
    c.body ??
    (folds
      ? '<p>계단 폭을 1.2m로 넓히면 복도가 줄어듭니다. 피난 거리는 그대로이고, 창고 문의 위치만 옮기면 됩니다. 옮긴 도면을 오늘 올리겠습니다.</p>'
      : p.media === 'file'
        ? '<p>검토 자료를 올립니다. 고칠 곳은 <a href="#">회의 기록</a>에 적었습니다.</p>'
        : p.media === 'photos'
          ? '<p>현장 사진 세 장입니다. 둘째 사진의 <strong>창 위치</strong>를 봐 주세요.</p>'
          : '<p>내일 회의는 <strong>오후 두 시</strong>로 옮깁니다.</p>');
  const media =
    p.media === 'photos'
      ? commentPhotos(3)
      : p.media === 'file'
        ? commentFile('검토 자료.pdf', '2.4MB')
        : '';
  const view = markdownView({ density: 'compact', tasks: 'read-only' }, body);
  const opened = p.fold === 'open';
  const text = folds
    ? `<div class="ui-comment-item__text" data-open="${opened}" style="--_lines:2">${view}</div><button type="button" class="ui-comment-item__more" aria-expanded="${opened}">${opened ? '접기' : '펼치기'}</button>`
    : view;
  return `<article ${attrs('comment-item', p)}${folds ? ' data-ui="comment-fold"' : ''}><span class="ui-avatar" data-size="${p.size}" aria-hidden="true">${ai ? icon('bot') : who[0]}</span><div class="ui-comment-item__main"><header class="ui-comment-item__head"><b class="ui-comment-item__author">${who}</b>${marks}<time class="ui-comment-item__time" datetime="${c.at ?? '2026-12-14T09:20'}">${c.time ?? '2시간 전'}</time>${c.tools ? `<span class="ui-comment-item__tools">${c.tools}</span>` : ''}</header>${text}${media}</div></article>`;
};
UI.commentItem = commentItem;

/* comment-thread: a comment, and its replies a step in */
const commentThread = () =>
  `<div ${attrs('comment-thread', {})}>${commentItem({}, { tools: UI.button({ size: 's', label: '답글' }) })}<div class="ui-comment-thread__replies" role="group" aria-label="답글">${commentItem({ size: 's' }, { who: '이구조', time: '1시간 전', at: '2026-12-14T10:20', body: '<p>확인했습니다.</p>' })}</div></div>`;

/* comment-box: one line until it is taken (the part below), then three with the foot */
const commentBox = (p: Props) => {
  const open = p.state === 'open';
  return `<div ${attrs('comment-box', p)} data-ui="comment-box"><textarea rows="1" aria-label="댓글" aria-autocomplete="list" placeholder="댓글 쓰기">${open ? '창고 문을 옮겨 주세요.' : ''}</textarea><div class="ui-comment-box__foot">${UI.button({ variant: 'ghost', size: 's', icon: 'only', glyph: 'paperclip', label: '파일 붙이기' })}<span class="ui-comment-box__answers">${UI.button({ variant: 'primary', size: 's', label: '보내기', more: `title="보내기 (Ctrl+Enter)"${open ? '' : ' disabled'}` })}</span></div></div>`;
};
const NAMES = [
  { name: '김설계', note: '건축' },
  { name: '이구조', note: '구조' },
  { name: '박시공', note: '시공' },
];

/* a folded comment opens and closes */
UI.part('comment-fold', (el) => {
  const text = $('.ui-comment-item__text', el);
  let show = () => {};
  const look = () => {
    show();
    show = text.dataset.open === 'true' ? () => {} : hideLastStop(text);
  };
  new ResizeObserver(look).observe(text);
  on($('.ui-comment-item__more', el), 'click', (e) => {
    const b = e.currentTarget as HTMLElement,
      open = b.getAttribute('aria-expanded') !== 'true';
    text.dataset.open = String(open);
    b.setAttribute('aria-expanded', String(open));
    b.textContent = open ? '접기' : '펼치기';
    look();
  });
});

/* the comment box grows when it is taken and goes back when it is left empty; an @ opens the names */
UI.part('comment-box', (el) => {
  const field = $<HTMLTextAreaElement>('textarea', el),
    send = $<HTMLButtonElement>('.ui-comment-box__answers > .ui-button', el);
  const list = document.createElement('div');
  list.className = 'ui-float';
  list.id = UI.uid('names');
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', '이름 고르기');
  let found: typeof NAMES = [],
    at = 0;
  const draw = () => {
    list.innerHTML = found
      .map(
        (n, i) =>
          `<div class="ui-opt" role="option" id="${list.id}-${i}" aria-selected="${i === at}" data-i="${i}"><span class="ui-avatar" data-size="s" aria-hidden="true">${n.name[0]}</span>${n.name}<span class="ui-comment-box__note">${n.note}</span></div>`,
      )
      .join('');
    if (found.length) {
      el.append(list);
      field.setAttribute('aria-controls', list.id);
      field.setAttribute('aria-activedescendant', `${list.id}-${at}`);
    } else {
      list.remove();
      field.removeAttribute('aria-controls');
      field.removeAttribute('aria-activedescendant');
    }
  };
  const close = () => {
    found = [];
    draw();
  };
  const look = () => {
    el.dataset.state = field.value || el.contains(document.activeElement) ? 'open' : 'rest';
    send.disabled = !field.value.trim();
  };
  const choose = (i: number) => {
    const put = putName(field.value, field.selectionStart, found[i]!.name);
    field.value = put.text;
    field.focus();
    field.setSelectionRange(put.caret, put.caret);
    close();
    look();
  };
  const sent = () => {
    if (!field.value.trim()) return;
    field.value = '';
    close();
    look();
    UI.toast('댓글을 남겼습니다');
  };
  on(el, 'focusin', look);
  on(el, 'focusout', () =>
    setTimeout(() => {
      if (el.contains(document.activeElement)) return;
      close();
      look();
    }),
  );
  on(field, 'input', () => {
    const typed = askedName(field.value, field.selectionStart);
    found = typed === null ? [] : matching(NAMES, typed);
    at = 0;
    draw();
    look();
  });
  on(field, 'keydown', (e) => {
    if (e.isComposing) return;
    if (found.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      at = (at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length;
      draw();
    } else if (found.length && (e.key === 'Enter' || e.key === 'Tab') && !e.ctrlKey) choose(at);
    else if (found.length && e.key === 'Escape') {
      close();
      e.stopPropagation();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) sent();
    else return;
    e.preventDefault();
  });
  on(send, 'click', sent);
  on(list, 'pointerdown', (e) => e.preventDefault());
  on(list, 'mousedown', (e) => e.preventDefault());
  on(list, 'click', (e) => {
    const o = e.target.closest('.ui-opt');
    if (o) choose(+o.dataset.i);
  });
});

/* file-path: the kind's sign, the path in mono, the copy button (the ghost icon button of the basics), and a
   short note under the path. A long path is cut as the middle truncation of 글자 다루기 cuts a name (content-path.ts):
   its folders first, then its last name's head, never the extension. The whole path is in the title and is
   what is copied; the button is named after the last name, so several paths in a list are told apart. */
const filePath = (p: Props, path?: string, note?: string) => {
  const folder = p.kind === 'folder';
  const full =
    path ?? (folder ? '자료/2026-12/현장 사진/' : '자료/2026-12/현장 사진/남쪽 입면.jpg');
  const { dir, head, tail, last } = splitPath(full);
  const copied = p.state === 'copied';
  const bState = p.state === 'hover' || p.state === 'focus' ? p.state : 'default';
  const button = UI.button({
    variant: 'ghost',
    size: 's',
    icon: 'only',
    glyph: copied ? 'check' : 'copy',
    label: copied ? copiedLabel : esc(copyLabel(last)),
    state: bState,
  });
  const noteText = note ?? (folder ? '현장에서 찍은 사진을 모아 두는 곳' : '현장에서 찍은 원본');
  return `<div ${attrs('file-path', p)} data-ui="file-path" data-path="${esc(full)}">${icon(folder ? 'folder' : 'file')}<code class="ui-file-path__path" title="${esc(full)}"><span class="ui-file-path__dir">${esc(dir)}</span><span class="ui-file-path__name"><span class="ui-file-path__head">${esc(head)}</span><span class="ui-file-path__tail">${esc(tail)}</span></span></code>${button}<span class="ui-file-path__note">${esc(noteText)}</span></div>`;
};
UI.filePath = filePath;

/* photo-attachment: one photo being put up with a text, before it is sent. The thumbnail, then the name and size;
   while it goes up the small progress-bar of 로딩 instead; when it failed the inline error of the form with its sign
   and a button to try again. Under them the caption field (the form's input), and the remove button at the end. */
const attachSaid: Record<string, string> = {
  done: '올렸습니다',
  uploading: '',
  failed: '올리지 못했습니다',
};
const photoAttachment = (p: Props, name = '남쪽 입면.jpg', fileSize = '1.8MB', at = 45) => {
  const up = p.state === 'uploading',
    failed = p.state === 'failed';
  const line = up
    ? `<div class="ui-progress-bar" data-type="determinate" data-size="s"><span class="ui-progress-bar__label">올리는 중</span><output class="ui-progress-bar__value">${at}%</output><progress max="100" value="${at}" aria-label="${esc(name)} 올리는 중"></progress></div>`
    : failed
      ? `<span class="ui-help" data-tone="error">${icon('alert', 's')}올리지 못했습니다</span>`
      : `<span class="ui-photo-attachment__size ui-tabular">${esc(fileSize)}</span>`;
  const retry = failed
    ? UI.button({
        variant: 'ghost',
        size: 's',
        icon: 'start',
        glyph: 'refresh',
        label: '다시 올리기',
      }).replace('<button ', `<button aria-label="${esc(name)} 다시 올리기" `)
    : '';
  const caption = p.caption === 'filled' ? ' value="둘째 층 창 위치"' : '';
  /* the status line says when a photo went up or failed; it is empty while it goes up */
  return `<div ${attrs('photo-attachment', p)} data-ui="photo-attachment" data-file-size="${esc(fileSize)}"><span class="ui-photo-attachment__thumb">${pic()}</span><div class="ui-photo-attachment__body"><div class="ui-photo-attachment__head"><span class="ui-photo-attachment__name" title="${esc(name)}">${esc(name)}</span>${line}${retry}<span class="ui-vh" role="status"></span></div><input class="ui-input ui-photo-attachment__caption" type="text" placeholder="사진 설명"${caption} aria-label="${esc(name)} 설명"></div>${UI.button({ variant: 'ghost', size: 's', icon: 'only', glyph: 'close', label: esc(`${name} 빼기`) })}</div>`;
};
UI.photoAttachment = photoAttachment;

/* photo-viewer: one photo opened large, a layer over the page like the modal (<dialog class="ui-layer">, opened
   with UI.open). The head holds the photo's name and what can be done: fit to the window or its actual size,
   download, close. The photo sits on the recessed ground; under it the caption and who put it up, when. */
interface Shown {
  title: string;
  /* the stand-in's own class (its proportion) and the photo's name */
  photo: string;
  alt: string;
  caption: string;
}
const photoShown: Shown = {
  title: '남쪽 입면.jpg',
  photo: 'demo-content-photo',
  alt: '남쪽 입면 사진',
  caption: '둘째 층 창 위치를 봐 주세요.',
};
const photoViewerInner = (p: Props, live: boolean, titleId: string, c: Shown = photoShown) => {
  const actual = p.fit === 'actual';
  const fitButton = UI.button({
    variant: 'ghost',
    size: 's',
    icon: 'start',
    glyph: 'maximize',
    label: '실제 크기',
  })
    .replace(
      '<button ',
      '<button data-fit-toggle aria-pressed="' + (actual ? 'true' : 'false') + '" ',
    )
    /* a toggle that stays down at actual size: the selected look of button-states.css */
    .replace('class="ui-button"', 'class="ui-button ui-state-selected"');
  const download = UI.button({
    variant: 'ghost',
    size: 's',
    icon: 'start',
    glyph: 'download',
    label: '내려받기',
  }).replace('<button ', '<button data-toast="내려받기를 시작합니다" ');
  const close = UI.button({
    variant: 'ghost',
    size: 's',
    icon: 'only',
    glyph: 'close',
    label: '닫기',
  });
  return `<header class="ui-photo-viewer__head"><h2 class="ui-photo-viewer__title" id="${titleId}">${esc(c.title)}</h2><span class="ui-photo-viewer__actions">${fitButton}${download}${live ? close.replace('<button ', '<button data-close autofocus ') : close}</span></header><div class="ui-photo-viewer__stage" role="region"${actual ? ' tabindex="0"' : ''} aria-label="사진, ${actual ? '실제 크기' : '창에 맞춤'}"><span class="${c.photo}" role="img" aria-label="${esc(c.alt)}">${pic()}</span></div><footer class="ui-photo-viewer__foot"><p class="ui-photo-viewer__caption">${esc(c.caption)}</p><span class="ui-photo-viewer__by"><span class="ui-avatar" data-size="s" aria-hidden="true">김</span><b>김설계</b><time datetime="2026-12-14T09:20">12월 14일 09:20</time></span></footer>`;
};

/* page-preview: one page of a document (a receipt, a contract, a sheet) shown small in the flow, at the page's own
   proportion (ISO A paper, 1:√2, upright or lying), as a button that opens it in the photo viewer. Under the page
   the file's name and its number of pages; the small size is a thumbnail, its name only in the button's name. */
const pagePreview = (p: Props, name = '계약서.pdf', pages = 3, open = '') => {
  const small = p.size === 's';
  const meta = small
    ? ''
    : `<span class="ui-page-preview__meta"><span class="ui-page-preview__name">${esc(name)}</span><span class="ui-page-preview__pages">${pages}쪽</span></span>`;
  return `<button type="button" ${attrs('page-preview', p)}${open ? ` data-open="#${open}"` : ''} aria-haspopup="dialog" aria-label="${esc(name)}, ${pages}쪽, 크게 보기"><span class="ui-page-preview__page">${pic()}</span>${meta}</button>`;
};
UI.pagePreview = pagePreview;
/* a page preview with the photo viewer it opens, for the stage */
const pageOpens = (p: Props, name: string, pages: number, caption: string) => {
  const id = UI.uid('page');
  const shown: Shown = {
    title: name,
    photo: `demo-content-photo demo-content-page${p.orient === 'landscape' ? ' demo-content-page--landscape' : ''}`,
    alt: `${name.replace(/\.[^.]+$/, '')} 첫 쪽`,
    caption,
  };
  return `${pagePreview(p, name, pages, id)}<dialog ${attrs('photo-viewer', { fit: 'contain' }, 'ui-layer')} id="${id}" data-ui="photo-viewer" aria-labelledby="${id}-title">${photoViewerInner({ fit: 'contain' }, true, `${id}-title`, shown)}</dialog>`;
};

export const content: Topic = {
  id: 'content',
  ko: '글과 사진',
  en: 'Text and photos',
  group: 'parts',
  note: '사람이 쓴 글과 올린 사진을 보여 주는 것',
  items: [
    {
      id: 'markdown-view',
      ko: '마크다운 보기',
      en: 'Markdown view',
      also: ['마크다운', '본문 보기', '서식 있는 글'],
      keywords: ['제목과 목록이 있는 글', '체크박스 할 일 목록', '글 속 링크와 그림', '메모 본문'],
      use: '사람이 마크다운으로 쓴 글을 제목, 목록, 할 일, 링크, 그림까지 그대로 보여 줄 때.',
      diff: {
        checkbox: '글 속 할 일 줄이다',
        'streaming-response': '사람이 쓴 글을 다 된 채로 보인다',
      },
      props: {
        density: ['regular', 'compact'],
        tasks: ['checkable', 'read-only'],
        state: ['default', 'hover', 'focus'],
      },
      labels: {
        density: '크기',
        tasks: '할 일',
        state: '할 일 상태',
        regular: '보통',
        compact: '작게',
        checkable: '누를 수 있음',
        'read-only': '보기만',
      },
      parts: {
        제목: 'heading',
        문단: 'paragraph',
        링크: 'link',
        목록: 'list',
        '할 일': 'task',
        그림: 'image',
        코드: 'code',
        인용: 'quote',
        표: 'table',
      },
      /* slots: none; the text comes as `children` (a renderer's React output) or `html` (its HTML), not one part */
      slots: {},
      tokens: [
        'color/surface',
        'color/hover',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'color/line-control',
        'color/cta',
        'color/on-cta',
        'color/focus',
        'type/display',
        'type/title',
        'type/body',
        'type/label',
        'type/heading',
        'font/mono',
        'space/1',
        'space/2',
        'space/3',
        'space/4',
        'space/5',
        'radius/s',
        'radius/m',
        'line/hair',
        'line/strong',
        'motion/fast',
      ],
      wide: true,
      render: (p) => markdownView(p),
      stage: () =>
        markdownView(
          { density: 'compact', tasks: 'checkable' },
          `<h3>할 일</h3><ul>${task('자료 모으기', true, {}, false)}${task('사진 고르기', false, {}, false)}</ul><p>자세한 것은 <a href="#">회의 기록</a>에 있습니다.</p>`,
        ),
    },
    {
      id: 'comment-item',
      ko: '댓글 한 개',
      en: 'Comment item',
      also: ['댓글', '코멘트', '답글'],
      keywords: [
        '프로필과 이름과 시간',
        '댓글 본문',
        '사진이 붙은 댓글',
        '파일이 붙은 댓글',
        'AI가 쓴 댓글',
        '길면 접히는 글',
      ],
      use: '한 사람이 남긴 글 하나를 쓴 사람, 때, 본문, 사진이나 파일과 함께 보일 때.',
      diff: {
        timeline: '일어난 일이 아니라 사람이 쓴 글',
        'markdown-view': '글만이 아니라 쓴 사람과 때까지',
        'file-attachment': '보낼 파일이 아니라 이미 붙은 파일',
        list: '줄이 아니라 본문까지 다 보인다',
      },
      props: {
        media: ['none', 'photos', 'file'],
        state: ['default', 'selected'],
        by: ['person', 'ai'],
        size: ['m', 's'],
        fold: ['none', 'folded', 'open'],
      },
      labels: {
        media: '붙은 것',
        none: '없음',
        by: '쓴 쪽',
        person: '사람',
        ai: 'AI',
        fold: '길면 접기',
        folded: '접힘',
        open: '펼침',
        photos: '사진',
        file: '파일',
        selected: '가리킨 댓글',
      },
      parts: {
        프로필: 'avatar',
        '쓴 사람': 'author',
        표시: 'marks',
        시간: 'time',
        단추: 'tools',
        본문: 'body',
        펼치기: 'more',
        사진: 'photo',
        파일: 'file',
      },
      /* the photos and the file come from data props (photos, file), each drawn by the component */
      slots: { children: 'body', props: ['avatar', 'author', 'marks', 'time', 'tools'] },
      tokens: [
        'color/surface',
        'color/ground-2',
        'color/hover',
        'color/press',
        'color/selected',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'type/body',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'size/hit-touch',
        'radius/s',
        'radius/m',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => commentItem(p),
      stage: () =>
        commentItem(
          { media: 'file', state: 'default' },
          { body: '<p>검토 자료를 올립니다. <a href="#">회의 기록</a>도 봐 주세요.</p>' },
        ),
    },
    {
      id: 'comment-thread',
      ko: '댓글 묶음',
      en: 'Comment thread',
      also: ['답글', '대댓글', '스레드'],
      keywords: ['댓글 아래 답글', '한 단 들여 쓴 답글', '댓글에 이어 쓰기'],
      use: '댓글 하나와 거기에 달린 답글을 한 묶음으로 보일 때.',
      diff: {
        'comment-item': '글 하나가 아니라 답글까지',
        timeline: '일어난 일이 아니라 주고받은 말',
      },
      parts: { 댓글: 'comment', 답글: 'replies', '답글 쓰는 칸': 'write' },
      slots: { children: 'comment', props: ['replies', 'write'] },
      tokens: ['space/1', 'space/2'],
      wide: true,
      render: () => commentThread(),
      stage: () => `<div class="demo-content-thread">${commentThread()}</div>`,
    },
    {
      id: 'comment-box',
      ko: '댓글 쓰는 칸',
      en: 'Comment box',
      also: ['댓글 입력', '멘션 입력', '답글 쓰기'],
      keywords: [
        '누르면 커지는 한 줄 칸',
        '골뱅이로 이름 부르기',
        '댓글 보내기',
        '평소에는 한 줄인 입력 칸',
      ],
      use: '댓글이나 답글을 쓰고, 쓰면서 사람을 이름으로 부를 때.',
      diff: {
        'text-area': '평소에는 한 줄이고, 보내는 단추를 안에 둔다',
        'prompt-input': 'AI가 아니라 사람에게 쓴다',
        autocomplete: '칸 전체가 아니라 @ 뒤의 이름만 고른다',
      },
      props: { state: ['rest', 'open'] },
      labels: { rest: '쉬는 중 (한 줄)', open: '쓰는 중' },
      parts: { 입력: 'input', 도구: 'tools', '보내는 단추': 'answers', '이름 목록': 'listbox' },
      slots: { props: ['tools'] },
      tokens: [
        'color/surface',
        'color/hover',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'color/line-control',
        'color/focus',
        'type/body',
        'type/input-touch',
        'type/small',
        'space/1',
        'space/2',
        'space/3',
        'space/4',
        'size/control',
        'size/hit-touch',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => commentBox(p),
      stage: () => commentBox({ state: 'rest' }),
    },
    {
      id: 'file-path',
      ko: '파일 경로 줄',
      en: 'File path',
      also: ['경로', '파일 위치', '폴더 경로'],
      keywords: [
        '고정폭 글자 경로',
        '복사 단추가 붙은 경로',
        '폴더 위치 한 줄',
        '경로 아래 짧은 설명',
      ],
      use: '파일이나 폴더가 어디 있는지 한 줄로 보이고, 눌러서 그 경로를 복사하게 할 때.',
      diff: {
        'copy-link': '웹 주소가 아니라 파일이 있는 자리',
        truncation: '긴 경로를 가운데에서 줄이고 복사까지 한다',
      },
      props: {
        kind: ['file', 'folder'],
        state: ['default', 'hover', 'focus', 'copied'],
      },
      labels: { kind: '가리키는 것', file: '파일', folder: '폴더', copied: '복사됨' },
      parts: { 표지: 'sign', 경로: 'path', '복사 단추': 'copy-button', 설명: 'note' },
      slots: { children: 'path', props: ['note'] },
      tokens: ['color/ink', 'color/ink-3', 'color/ok', 'type/label', 'font/mono', 'space/2'],
      wide: true,
      render: (p) => filePath(p),
      stage: () =>
        `<div class="demo-content-stack">${filePath({ kind: 'folder' })}${filePath({ kind: 'file' }, '자료/2026-12/현장 사진/남쪽 입면 확대 사진 원본.jpg', '가장 최근 사진')}</div>`,
    },
    {
      id: 'photo-attachment',
      ko: '사진 첨부',
      en: 'Photo attachment',
      also: ['사진 올리기', '이미지 첨부', '첨부 사진'],
      keywords: ['작은 사진과 빼기 단추', '올리는 중 막대', '사진 설명 칸', '다시 올리기'],
      use: '글과 함께 보낼 사진을 하나씩 보이고, 올라가는 정도와 설명을 받을 때.',
      diff: {
        'file-attachment': '파일 칩이 아니라 작은 그림과 설명 칸',
        'file-upload': '놓는 곳이 아니라 놓은 뒤의 사진 하나',
      },
      props: {
        state: ['done', 'uploading', 'failed'],
        caption: ['empty', 'filled'],
      },
      labels: {
        state: '상태',
        caption: '설명',
        done: '올림',
        uploading: '올리는 중',
        failed: '실패',
        empty: '비었음',
        filled: '씀',
      },
      parts: {
        '작은 그림': 'thumbnail',
        이름: 'name',
        진행: 'progress',
        크기: 'file-size',
        '설명 칸': 'caption',
        빼기: 'remove',
      },
      slots: { children: 'thumbnail', props: ['name', 'file-size', 'progress', 'caption'] },
      tokens: [
        'color/surface',
        'color/ink',
        'color/ink-3',
        'color/line',
        'type/body',
        'type/label',
        'type/small',
        'space/2',
        'space/3',
        'size/control-s',
        'radius/s',
        'radius/m',
        'line/hair',
      ],
      wide: true,
      render: (p) => photoAttachment(p),
      /* the sample climbs once to 100% (data-demo-climb); no file leaves the page */
      stage: () =>
        photoAttachment(
          { state: 'uploading', caption: 'empty' },
          '남쪽 입면.jpg',
          '1.8MB',
          0,
        ).replace('data-ui="photo-attachment"', 'data-ui="photo-attachment" data-demo-climb'),
    },
    {
      id: 'photo-viewer',
      ko: '사진 크게 보기',
      en: 'Photo viewer',
      also: ['라이트박스', '이미지 뷰어', '사진 보기'],
      keywords: ['사진 한 장을 크게', '창 가득 뜨는 사진', '설명과 올린 사람', '실제 크기로 보기'],
      use: '작은 사진을 눌러 한 장을 크게 보고, 설명과 올린 사람을 함께 보일 때.',
      diff: {
        modal: '일이 아니라 사진 한 장을 본다',
        'progressive-image': '불러오는 방식이 아니라 크게 보는 창',
      },
      props: { fit: ['contain', 'actual'] },
      labels: { fit: '크기', contain: '창에 맞춤', actual: '실제 크기' },
      parts: {
        사진: 'photo',
        이름: 'title',
        '할 수 있는 일': 'actions',
        닫기: 'close',
        설명: 'caption',
        '올린 사람': 'uploader',
        때: 'time',
      },
      slots: { children: 'photo', props: ['title', 'actions', 'caption', 'uploader', 'time'] },
      tokens: [
        'color/recessed',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/scrim',
        'type/title',
        'type/body',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'space/3',
        'space/4',
        'space/5',
        'space/6',
        'radius/s',
        'radius/m',
        'line/hair',
        'motion/slow',
        'motion/ease',
      ],
      wide: true,
      render: (p) => {
        const title = UI.uid('photo-title');
        return `<div ${attrs('photo-viewer', p, 'ui-layer')} data-static data-ui="photo-viewer" role="dialog" aria-labelledby="${title}">${photoViewerInner(p, false, title)}</div>`;
      },
      stage: () => {
        const id = UI.uid('photo');
        return `<div class="demo-content-open"><button type="button" class="demo-content-thumb" data-open="#${id}" aria-label="남쪽 입면.jpg 크게 보기">${pic()}</button><span>사진을 눌러 크게 봅니다</span></div><dialog ${attrs('photo-viewer', { fit: 'contain' }, 'ui-layer')} id="${id}" data-ui="photo-viewer" aria-labelledby="${id}-title">${photoViewerInner({ fit: 'contain' }, true, `${id}-title`)}</dialog>`;
      },
    },
    {
      id: 'page-preview',
      ko: '문서 미리보기',
      en: 'Page preview',
      also: ['문서 썸네일', '쪽 미리보기', 'PDF 미리보기'],
      keywords: ['문서 한 쪽을 작게', 'A4 비율 그대로', '영수증이나 계약서', '눌러서 크게 보기'],
      use: '영수증이나 계약서 같은 문서의 한 쪽을 목록이나 상세 화면에 작게 보이고, 눌러 크게 볼 때.',
      diff: {
        'progressive-image': '16:9로 자르지 않고 쪽의 비율을 지킨다',
        'photo-viewer': '크게 보는 창이 아니라 그 창을 여는 작은 쪽',
        'file-attachment': '파일 칩이 아니라 쪽의 모습을 보인다',
      },
      props: {
        orient: ['portrait', 'landscape'],
        size: ['m', 's'],
        state: ['default', 'hover', 'focus'],
      },
      labels: {
        orient: '방향',
        portrait: '세로',
        landscape: '가로',
        size: '크기',
        m: '보통',
        s: '작게',
        state: '상태',
        default: '기본',
        hover: '올림',
        focus: '포커스',
      },
      parts: { 쪽: 'page', 이름: 'name', 쪽수: 'pages' },
      slots: { children: 'page', props: ['name', 'pages'] },
      tokens: [
        'color/surface',
        'color/ink-3',
        'color/line',
        'type/label',
        'space/2',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => pagePreview(p),
      /* pressed, each page opens in the photo viewer (UI.open): thumbnails of an upright page, a lying sheet and
         another upright page, as small as the cell allows; the large size is in the variants */
      stage: () =>
        `<div class="demo-content-open"><span class="demo-content-pages">${pageOpens({ size: 's' }, '계약서.pdf', 3, '첫 쪽입니다. 서명란을 봐 주세요.')}${pageOpens({ size: 's', orient: 'landscape' }, '배치도.pdf', 1, '가로로 놓인 한 장입니다.')}${pageOpens({ size: 's' }, '영수증.pdf', 1, '지난달 영수증입니다.')}</span><span>문서를 눌러 크게 봅니다</span></div>`,
    },
  ],
};

/* markdown-view: a bare task checkbox (GitHub writes "<input> text" with no label) takes its item's text as its
   name, so a screen reader says what is ticked */
UI.part('markdown-view', (el) => {
  $$('li > input[type="checkbox"], li > p > input[type="checkbox"]', el).forEach((box) => {
    if (box.closest('label') || box.hasAttribute('aria-label')) return;
    /* the item's own text, without its sub-list */
    let text = '';
    for (const n of Array.from(box.parentElement!.childNodes)) {
      if (n instanceof Element && /^(UL|OL)$/.test(n.tagName)) break;
      text += n.textContent || '';
    }
    text = text.trim();
    if (text) box.setAttribute('aria-label', text);
  });
});

/* file-path: the button copies the whole path, says so, and shows a check for a moment */
UI.part('file-path', (el) => {
  if (el.dataset.state === 'copied') return; /* a still specimen */
  const b = $('.ui-button', el);
  if (!b) return;
  const glyph = b.innerHTML,
    name = b.getAttribute('aria-label') || '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  on(b, 'click', () => {
    copyText(el.dataset.path!, b).then((ok) => {
      UI.toast(copySaid(ok), {
        type: ok ? 'success' : 'danger',
      });
      if (!ok) return;
      el.dataset.state = 'copied';
      b.innerHTML = icon('check');
      b.setAttribute('aria-label', copiedLabel);
      clearTimeout(timer);
      timer = setTimeout(() => {
        el.dataset.state = 'default';
        b.innerHTML = glyph;
        b.setAttribute('aria-label', name);
      }, 1600);
    });
  });
});

/* photo-attachment: the remove button takes the photo away, moves the focus to the next photo's remove button (or
   the previous one's), says so and sends "photo-attachment:remove"; the try-again button sends
   "photo-attachment:retry" for the host to upload again. The catalogue's sample (data-demo-climb) climbs to 100%
   once and then shows its size; no file leaves the page. */
UI.part('photo-attachment', (el) => {
  const name = $('.ui-photo-attachment__name', el)?.textContent || '사진';
  const climb = () => {
    const bar = $('progress', el) as HTMLProgressElement | null,
      out = $('.ui-progress-bar__value', el);
    if (!bar || !out) return;
    let at = Number(bar.value) || 0;
    const step = () => {
      if (!el.isConnected || el.dataset.state !== 'uploading') return;
      at = Math.min(100, at + 20);
      bar.value = at;
      out.textContent = `${at}%`;
      if (at < 100) return void setTimeout(step, 300);
      el.dataset.state = 'done';
      bar.closest('.ui-progress-bar')!.outerHTML =
        `<span class="ui-photo-attachment__size ui-tabular">${esc(el.dataset.fileSize || '')}</span>`;
      const said = $('[role="status"]', el);
      if (said) said.textContent = attachSaid.done!;
    };
    setTimeout(step, 300);
  };
  on(el, 'click', (e) => {
    const b = e.target.closest('.ui-button');
    if (!b) return;
    if (b.dataset.icon === 'only') {
      const others = $$('.ui-photo-attachment', el.parentElement!).filter(
        (x) => x !== el && !x.hidden,
      );
      const next = others.find((x) => el.compareDocumentPosition(x) & 4) || others.pop();
      el.hidden = true;
      ($('.ui-button[data-icon="only"]', next) as HTMLElement | null)?.focus();
      UI.toast(`사진을 뺐습니다: ${name}`);
      el.dispatchEvent(new CustomEvent('photo-attachment:remove', { bubbles: true }));
    } else el.dispatchEvent(new CustomEvent('photo-attachment:retry', { bubbles: true }));
  });
  if (el.dataset.state === 'uploading' && el.hasAttribute('data-demo-climb')) climb();
});

/* photo-viewer: the fit button switches between the photo fitted to the window and its actual size (the stage then
   scrolls); the button's words and pressed state follow */
UI.part('photo-viewer', (el) => {
  on(el, 'click', (e) => {
    const b = e.target.closest('[data-fit-toggle]');
    if (!b) return;
    const actual = el.dataset.fit !== 'actual';
    el.dataset.fit = actual ? 'actual' : 'contain';
    b.setAttribute('aria-pressed', String(actual));
    const stage = $('.ui-photo-viewer__stage', el);
    if (!stage) return;
    stage.setAttribute('aria-label', `사진, ${actual ? '실제 크기' : '창에 맞춤'}`);
    /* only a scrolling stage needs the keyboard (arrow keys scroll it) */
    if (actual) stage.setAttribute('tabindex', '0');
    else stage.removeAttribute('tabindex');
  });
});
