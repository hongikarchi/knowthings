/* Template "building": one building or place on a picture that fills the page. Only the A3 document has it (pages 16-26).
   Everything stands in the left four columns, on fixed lines, so that the pages do not move when they turn.
   Source: DESIGN.md:50-62 (the frame of the building pages), :22 (full-picture pages), :57 (the summary table).
   Parts: layout-bleed, title, lead, layout-text, layout-facts, layout-drawing with the drawing system's marks (layout-draw), layout-figure. */
import { Layout, type Template, type Picture } from '../layout/layout';

export const building = {
  id: 'building',
  name: '건물 쪽',
  documents: 'a3',
  frames: ['a3'],
  mode: 'dark',
  slots: {
    picture: 'the picture behind the whole page { src }',
    title: "the building's name and what it is, one line",
    lead: 'one line',
    text: 'body of three lines',
    facts: '{ head, rows: [[key, value]] }: three rows; more rows push the plan down',
    keymap: "key plan of the site, the page's building filled: a drawing, no marks",
    plan: "{ name }: the name line '<floor> 평면 · EL <level>' and the plan box; north arrow and scale bar are marks of the drawing system (layout helpers)",
    pictures: 'two small pictures { src, caption }',
  },
  sample: function (frame, h) {
    var w = h.words;
    return {
      picture: {},
      title: '건물 이름 : 이 건물이 하는 일',
      lead: w.lead,
      text: w.body(3),
      facts: {
        head: '건물 개요',
        rows: [
          ['규모', '지상 0층'],
          ['연면적', '0,000㎡'],
          ['용도', w.value],
        ],
      },
      plan: { name: '1층 평면 · EL 000' },
      pictures: [{ caption: w.caption }, { caption: w.caption }],
    };
  },
  bleed: function (s, frame, h) {
    return (
      h.picture(s.picture, { slot: 'picture' }) + '<div class="template-building__shade"></div>'
    );
  },
  body: function (s, frame, h) {
    return (
      '<div class="layout-grid">' +
      h.slot(
        'column',
        '1 / 5',
        '1 / 7',
        '<p class="layout-text template-building__text" data-slot="text">' +
          h.esc(s.text) +
          '</p>' +
          '<div class="template-building__facts">' +
          h.facts(s.facts.rows, { head: s.facts.head, slot: 'facts' }) +
          '</div>' +
          '<div class="template-building__keymap">' +
          h.drawing({ slot: 'keymap', north: false, scale: false }) +
          '</div>' +
          '<p class="layout-label template-building__plan-name" data-slot="plan-name">' +
          h.esc(s.plan.name) +
          '</p>' +
          '<div class="template-building__plan">' +
          h.drawing({ slot: 'plan', theme: 'deck-dark' }) +
          '</div>' +
          '<div class="template-building__pictures" data-slot="pictures">' +
          s.pictures
            .map(function (p: Picture) {
              return h.figure(p);
            })
            .join('') +
          '</div>',
      ) +
      '</div>'
    );
  },
} satisfies Template;
