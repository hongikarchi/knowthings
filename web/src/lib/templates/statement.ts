/* Template "statement": a screen that stands on one sentence, with what was said at the moment under it and a short
   line of small print. An optional picture may lie behind the whole page, dimmed so that the sentence reads.
   A new page type: neither source document has it. Its precedent is bleed's wide caption block (kicker, title, line
   on a shade) in src/lib/templates/bleed.ts; here the sentence takes the title's place and the block stands
   at the lower left of the content area, on the grid, with or without a picture.
   The frame's title and lead are not drawn (header: false): the sentence is the page's lead. The page is light by
   default; a page with a picture may be asked for with mode "dark" (Layout.page(id, { mode })).
   Parts: layout-bleed, layout-picture, layout-grid and its slot, type roles title, lead, label. */
import { Layout, type Template } from '../layout/layout';

export const statement = {
  id: 'statement',
  name: '한 문장',
  documents: 'none',
  frames: ['a3', 'wide'],
  header: false,
  slots: {
    sentence: 'the one sentence the page stands on',
    quote: 'optional: a second line under it, what was said at the moment',
    small: 'optional: small print, one short line (date, who)',
    picture:
      "optional: a picture behind the whole page { src, alt, fit }, dimmed by a shade of the page's ground",
  },
  sample: function (frame) {
    return {
      sentence: '이 쪽이 서 있는 한 문장이 놓이는 자리입니다.',
      quote: '그 자리에서 나온 말 한 줄',
      small: '2026. 00. 00. · 말한 사람',
      picture: frame === 'wide' ? {} : null,
    };
  },
  bleed: function (s, frame, h) {
    return s.picture
      ? h.picture(s.picture, { slot: 'picture' }) + '<div class="template-statement__shade"></div>'
      : '';
  },
  body: function (s, frame, h) {
    return (
      '<div class="layout-grid">' +
      h.slot(
        'statement',
        '1 / 9',
        '1 / -1',
        '<div class="template-statement__block">' +
          '<h1 class="layout-title template-statement__sentence" data-slot="sentence">' +
          h.esc(s.sentence) +
          '</h1>' +
          (s.quote
            ? '<p class="layout-lead template-statement__quote" data-slot="quote">' +
              h.esc(s.quote) +
              '</p>'
            : '') +
          (s.small
            ? '<p class="layout-label template-statement__small" data-slot="small">' +
              h.esc(s.small) +
              '</p>'
            : '') +
          '</div>',
      ) +
      '</div>'
    );
  },
} satisfies Template;
