/* Template "closing": the last page: one word in the cover's place, nothing else. Both documents have it.
   Source: [A] build.py:352-354 (.t-end: "the cover's box with the word alone"); [B] #end (deck.css 691, 1017).
   A picture may lie behind the word (the last page of the first A3 document is a picture alone); then the page is
   asked for with mode "dark".
   Parts: layout-bleed, layout-picture, the display role. */
import { Layout, type Template } from '../layout/layout';

export const closing = {
  id: 'closing',
  name: '닫는 쪽',
  documents: 'both',
  frames: ['a3', 'wide'],
  furniture: false,
  header: false,
  slots: {
    word: 'one word or a short line',
    picture: 'optional: a picture behind the whole page { src }',
  },
  sample: function () {
    return { word: '끝' };
  },
  bleed: function (s, frame, h) {
    return (
      (s.picture ? h.picture(s.picture, { slot: 'picture' }) : '') +
      '<div class="template-closing__box"><h1 class="template-closing__word" data-slot="word">' +
      h.esc(s.word) +
      '</h1></div>'
    );
  },
  body: function () {
    return '';
  },
} satisfies Template;
