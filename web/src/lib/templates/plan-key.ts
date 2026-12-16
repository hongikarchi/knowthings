/* Template "plan-key": a drawing on the left, its key on the right: a legend, numbered places, a small table.
   Both documents have it.
   Source: [A] pages 3, 13 and 14 (drawing in columns 1-8, key in 9-12; legend rows and numbered marks DESIGN.md:111, 124);
   [B] the deck's plan screens (#rtPlan and the zone list: a filled mark, a name with a note, a line of figures).
   The drawing and its marks belong to the drawing system (draw-): this page places them through the layout helpers.
   Parts: layout-drawing with the drawing system's marks (layout-draw), layout-legend, layout-mark, layout-facts. */
import { Layout, type Template } from '../layout/layout';

interface Mark {
  n: number | string;
  name: string;
  note?: string | null;
  line?: string | null;
  color?: string | null;
}

export const planKey = {
  id: 'plan-key',
  name: '도면과 열쇠 단',
  documents: 'both',
  frames: ['a3', 'wide'],
  slots: {
    title: "the page's title",
    lead: 'one line',
    drawing:
      'the drawing { src }; north arrow, scale bar, numbered marks and leaders come from the drawing system',
    legend:
      "[[name, { kind: 'line' | 'dot', color, style }]]: what the fills and lines of the drawing mean",
    marks:
      '[{ n, name, note, line, color }]: the numbered places of the drawing; the same numbers stand in the drawing',
    facts: 'optional { head, rows: [[key, value]] }',
  },
  sample: function (frame, h) {
    var w = h.words,
      wide = frame === 'wide';
    return {
      title: w.title,
      lead: w.lead,
      drawing: {},
      legend: wide
        ? null
        : [
            ['면의 이름', { color: 'var(--color-line)' }],
            ['면의 이름', { color: 'var(--layout-color-bar)' }],
            ['선의 이름', { kind: 'line', style: 'dashed' }],
          ],
      marks: h.times(wide ? 5 : 4, function (i) {
        return {
          n: i + 1,
          name: '곳의 이름',
          note: wide ? '하는 일' : null,
          line: wide ? '000㎡' : w.line,
        };
      }),
      facts: wide
        ? null
        : {
            head: '개요',
            rows: [
              [w.key, w.value],
              [w.key, w.value],
            ],
          },
    };
  },
  body: function (s, frame, h) {
    var wide = frame === 'wide';
    return (
      '<div class="layout-grid">' +
      h.slot('drawing', '1 / 9', '1 / 7', h.drawing({})) +
      h.slot(
        'key',
        '9 / 13',
        '1 / 7',
        (s.legend
          ? '<div class="template-plan-key__legend" data-slot="legend">' +
            h.legend(s.legend, 'column') +
            '</div>'
          : '') +
          '<ol class="template-plan-key__marks" data-slot="marks">' +
          s.marks
            .map(function (m: Mark) {
              return (
                '<li>' +
                h.mark(m.n, wide ? null : 'sequence', m.color) +
                '<span class="template-plan-key__name">' +
                h.esc(m.name) +
                (m.note ? ' <small>' + h.esc(m.note) + '</small>' : '') +
                '</span>' +
                (m.line
                  ? '<span class="template-plan-key__line">' + h.esc(m.line) + '</span>'
                  : '') +
                '</li>'
              );
            })
            .join('') +
          '</ol>' +
          (s.facts
            ? '<div class="template-plan-key__facts">' +
              h.facts(s.facts.rows, {
                head: s.facts.head,
                align: 'start',
                key: '58px',
                slot: 'facts',
              }) +
              '</div>'
            : ''),
        { cls: 'template-plan-key__key' },
      ) +
      '</div>'
    );
  },
} satisfies Template;
