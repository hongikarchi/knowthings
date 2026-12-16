/* Template "time-axis": a day, or any span of time, as pictures on one axis. Only the A3 document has it (page 29).
   The hours run across the page on one line; one row of pictures hangs over the line and one under it, every
   picture centred on its hour with a name and one line beneath. The two rows are two readings of the same time
   (two kinds of people, two places), each named at the line's left end.
   The 16:9 variant is derived from the A3 page, not from a source page of the deck: the same axis, rows and names
   on the deck's shorter content area (744.5 high in place of 949.5), the line and the pictures' height scaled by
   that ratio; the pictures keep their width, so neighbours stay a gutter apart on the same hour spacing.
   Source: page 29 (drawn in Figma); [A] build.py:359-371 (.tl, .ev: points on a line, a strong word and a line
   under it) for the structure; DESIGN.md:122 (hours on a progress line are hollow circles).
   Parts: layout-axis and layout-phase-point (parts.a3.css), layout-picture. */
import { Layout, type Template, type Picture } from '../layout/layout';

interface AxisPicture extends Picture {
  at: number;
  name?: string;
  line?: string;
}
interface AxisRow {
  name?: string;
  pictures: AxisPicture[];
}
type Side = 'above' | 'below';

export const timeAxis = {
  id: 'time-axis',
  name: '시간 축',
  documents: 'a3',
  frames: ['a3', 'wide'],
  slots: {
    title: "the page's title",
    lead: 'one line',
    hours: '5 to 8 short labels along the axis, evenly apart',
    above:
      '{ name, pictures: [{ at, src, name, line }] }: the row over the line; at is the index of the hour a picture stands on, one picture an hour',
    below: 'the same for the row under the line',
  },
  sample: function (frame, h) {
    var w = h.words;
    function row(name: string, at: number[]): AxisRow {
      return {
        name: name,
        pictures: at.map(function (i: number) {
          return { at: i, name: w.name, line: w.line };
        }),
      };
    }
    return {
      title: w.title,
      lead: w.lead,
      hours: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'],
      above: row('첫째 줄', [1, 2, 3, 4, 6]),
      below: row('둘째 줄', [0, 1, 3, 5, 7]),
    };
  },
  body: function (s, frame, h) {
    var rows: Record<Side, AxisRow> = {
      above: s.above || { pictures: [] },
      below: s.below || { pictures: [] },
    };
    function has(side: Side, i: number) {
      return rows[side].pictures.some(function (p: AxisPicture) {
        return p.at === i;
      });
    }
    function band(side: Side) {
      return (
        '<div class="layout-axis__band" data-side="' +
        side +
        '" data-slot="' +
        side +
        '">' +
        rows[side].pictures
          .map(function (p: AxisPicture) {
            return (
              '<figure class="layout-axis__event" style="--_i:' +
              p.at +
              '">' +
              h.picture(p) +
              '<b class="layout-axis__event-name">' +
              h.esc(p.name) +
              '</b><span class="layout-axis__event-line">' +
              h.esc(p.line) +
              '</span></figure>'
            );
          })
          .join('') +
        '</div>'
      );
    }
    function name(side: Side) {
      return rows[side].name
        ? '<b class="layout-axis__name" data-side="' +
            side +
            '" data-slot="' +
            side +
            '-name">' +
            h.esc(rows[side].name) +
            '</b>'
        : '';
    }
    return (
      '<div class="layout-grid">' +
      h.slot(
        'axis',
        '1 / 13',
        '1 / 7',
        '<div class="layout-axis" style="--_n:' +
          s.hours.length +
          '">' +
          band('above') +
          band('below') +
          '<div class="layout-axis__line"></div><div class="layout-axis__hours" data-slot="hours">' +
          s.hours
            .map(function (t: string, i: number) {
              var tick = (has('above', i) ? 'up ' : '') + (has('below', i) ? 'down' : '');
              return (
                '<div class="layout-axis__hour" style="--_i:' +
                i +
                '"' +
                (tick ? ' data-tick="' + tick.trim() + '"' : '') +
                '><i class="layout-phase-point"></i><span>' +
                h.esc(t) +
                '</span></div>'
              );
            })
            .join('') +
          '</div>' +
          name('above') +
          name('below') +
          '</div>',
      ) +
      '</div>'
    );
  },
} satisfies Template;
