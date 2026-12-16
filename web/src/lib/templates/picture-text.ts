/* Template "picture-text": one work or one programme: pictures on the left, a fact table and running text on the right.
   Both documents have it.
   Source: [A] perform_pages.py:1056-1089 (PROJECT_CSS), pages 5 to 8 of the second A3 document; [B] #deck .proj,
   .pjp, .pjt (deck.css 825, 989-1007).
   The two differ in where the title stands: [A] in the frame's title place, [B] at the head of the right column.
   Parts: layout-picture, title roles, layout-text, layout-drawing. */
import { Layout, type Picture, type Template } from '../layout/layout';

/** A row of facts: [key, value], with wide set when it takes the whole width. */
type FactRow = string[] & { wide?: boolean };

export const pictureText = {
  id: 'picture-text',
  name: '사진과 글',
  documents: 'both',
  frames: ['a3', 'wide'],
  inset: 'document',
  header: function (frame) {
    return frame !== 'wide';
  },
  slots: {
    title: 'the name of the work',
    lead: 'A3: one line under the title',
    sub: '16:9: one line under the name (the name in a second language)',
    pictures: '1 to 3 of { src }: the first large, two small under it',
    facts:
      '[[key, value]]: laid in two columns; a row of { wide: true, 0: key, 1: value } takes the whole width',
    text: 'paragraphs',
    drawing:
      'A3: true leaves the place of a drawing under the text (north arrow and scale bar are marks of the drawing system (layout helpers))',
    foot: '16:9: { no, name }: where this page stands in a run of works',
  },
  sample: function (frame, h) {
    var w = h.words,
      wideRow: FactRow = [w.key, w.value + ' · ' + w.value + ' · ' + w.value];
    wideRow.wide = true;
    return {
      title: '작업의 이름',
      lead: w.lead,
      sub: '둘째 줄 이름',
      pictures: [{}, {}, {}],
      facts: [[w.key, w.value], [w.key, w.value], [w.key, w.value], [w.key, w.value], wideRow],
      text: frame === 'wide' ? [w.body(5), w.body(4), w.body(4)] : [w.body(6)],
      drawing: frame !== 'wide',
      foot: { no: '01', name: '작업의 이름' },
    };
  },
  body: function (s, frame, h) {
    var wide = frame === 'wide',
      n = s.pictures.length;
    return (
      '<div class="template-picture-text__body">' +
      '<div class="template-picture-text__pictures" data-slot="pictures" data-count="' +
      n +
      '">' +
      s.pictures
        .map(function (p: Picture) {
          return h.picture(p);
        })
        .join('') +
      '</div>' +
      '<div class="template-picture-text__column">' +
      (wide
        ? '<h1 class="template-picture-text__title" data-slot="title">' +
          h.esc(s.title) +
          '</h1>' +
          (s.sub
            ? '<p class="template-picture-text__sub" data-slot="sub">' + h.esc(s.sub) + '</p>'
            : '')
        : '') +
      '<dl class="template-picture-text__facts" data-slot="facts">' +
      s.facts
        .map(function (r: FactRow) {
          return (
            '<dt>' +
            h.esc(r[0]) +
            '</dt><dd' +
            (r.wide ? ' data-wide' : '') +
            '>' +
            h.esc(r[1]) +
            '</dd>'
          );
        })
        .join('') +
      '</dl>' +
      '<div class="template-picture-text__text" data-slot="text">' +
      s.text
        .map(function (p: string) {
          return '<p class="layout-text">' + h.esc(p) + '</p>';
        })
        .join('') +
      '</div>' +
      (s.drawing && !wide
        ? '<div class="template-picture-text__drawing">' + h.drawing({ slot: 'drawing' }) + '</div>'
        : '') +
      (wide && s.foot
        ? '<p class="template-picture-text__foot" data-slot="foot"><b>' +
          h.esc(s.foot.no) +
          '</b>' +
          h.esc(s.foot.name) +
          '</p>'
        : '') +
      '</div></div>'
    );
  },
} satisfies Template;
