/* Template "cover": the first page. Both documents have it, built alike: one centred block, no furniture.
   Source: [A] build.py:345-351 (.t-cover); [B] #cover (.cvBox, h1, .cvSub, .cvMeta, .cvLogo).
   Parts: type roles display, figure, lead; the logo slot's mark. */
import { Layout, type Template } from '../layout/layout';

export const cover = {
  id: 'cover',
  name: '표지',
  documents: 'both',
  frames: ['a3', 'wide'],
  furniture: false,
  header: false,
  slots: {
    kicker: '16:9 only: a short line over the title',
    title: "the document's name, one line",
    subtitle: 'what kind of document it is',
    meta: 'one or two short lines: place, date',
    logo: "the office's mark { src }; a client's mark never goes here",
  },
  sample: function (frame) {
    return {
      kicker: frame === 'wide' ? '덧붙이는 제안' : null,
      title: '문서의 이름',
      subtitle: '문서의 종류',
      meta: ['곳 · 일의 이름', '2026. 00. 00.'],
      logo: { src: (Layout.furniture.brand || {}).ink },
    };
  },
  /* the block is centred on the page, not on the content area, so it stands in the page's own layer */
  bleed: function (s, frame, h) {
    return (
      '<div class="template-cover__box">' +
      (s.kicker
        ? '<p class="template-cover__kicker" data-slot="kicker">' + h.esc(s.kicker) + '</p>'
        : '') +
      '<h1 class="template-cover__title" data-slot="title">' +
      h.esc(s.title) +
      '</h1>' +
      '<p class="template-cover__subtitle" data-slot="subtitle">' +
      h.esc(s.subtitle) +
      '</p>' +
      '<div class="template-cover__meta" data-slot="meta">' +
      (s.meta || [])
        .map(function (m: string) {
          return '<p>' + h.esc(m) + '</p>';
        })
        .join('') +
      '</div>' +
      (s.logo && s.logo.src
        ? '<img class="template-cover__logo" data-slot="logo" src="' +
          h.esc(s.logo.src) +
          '" alt="">'
        : '') +
      '</div>'
    );
  },
  body: function () {
    return '';
  },
} satisfies Template;
