/* Template "flow": how one thing follows from another. Three columns of lines joined by threads: what was found at
   the left, what follows from it in the middle (numbered), and at the right the one or two things it all comes to.
   One line under the page says it in a sentence. Only the 16:9 deck has it (screens 02-05 and 28).
   Source: [B] #flowBox, #flowLines path, .fgl, .fkg, .fk, .fq, .fc, .pcap (lines 82-125 of the copied style blocks).
   The deck's script places the lines and scales the sheet to the window; here the columns are a grid, the threads are
   drawn once the page is built, and the sheet is made smaller only when it does not fit.
   Parts: layout-threads, layout-footline. No title: the line under the page is the page's sentence. */
import { Layout, type Template } from '../layout/layout';

interface LineGroup {
  label?: string;
  head?: string;
  lines: string[];
}
interface Point {
  text: string;
  from?: number[];
  to: number;
}
interface End {
  kicker?: string;
  name: string;
  line?: string;
}

export const flow = {
  id: 'flow',
  name: '흐름',
  documents: 'wide',
  frames: ['wide'],
  header: false,
  slots: {
    lines:
      'the left column: groups of { label, head, lines: [text] }; label is optional; a text may hold one line break',
    points:
      'the middle column: { text, from: [numbers of left lines, counted down the column from 1], to: number of the end }, in the order of their ends; they are numbered as they stand',
    ends: 'the right column: one to three of { kicker, name, line }',
    note: '{ text, small }: one line under the page, with a smaller line if needed',
  },
  sample: function () {
    var from = [[1, 2], [1], [2, 3], [3], [2, 4], [4, 5], [5], [4, 6], [6], [5, 6]];
    return {
      lines: [
        {
          label: '첫째 갈래',
          head: '묶음 이름',
          lines: [
            '살펴서 얻은 결론 한 줄',
            '두 줄에 걸친 결론은\n뜻에 맞춰 줄을 바꾼다',
            '살펴서 얻은 결론 한 줄',
          ],
        },
        {
          label: '둘째 갈래',
          head: '묶음 이름',
          lines: [
            '살펴서 얻은 결론 한 줄',
            '두 줄에 걸친 결론은\n뜻에 맞춰 줄을 바꾼다',
            '살펴서 얻은 결론 한 줄',
          ],
        },
      ],
      points: from.map(function (f, i) {
        return { text: '결론에서 나온 물음 한 줄', from: f, to: i < 5 ? 1 : 2 };
      }),
      ends: [
        { kicker: '물음 1', name: '첫째 큰 물음', line: '한 줄 설명' },
        { kicker: '물음 2', name: '둘째 큰 물음', line: '한 줄 설명' },
      ],
      note: { text: '쪽 아래 한 줄: 이 쪽이 말하는 것', small: '덧붙이는 작은 줄' },
    };
  },
  body: function (s, frame, h) {
    var n = 0,
      lines =
        '<div class="template-flow__lines" data-slot="lines" style="grid-row: 1 / span ' +
        s.ends.length +
        '">' +
        s.lines
          .map(function (g: LineGroup) {
            return (
              '<div class="template-flow__group">' +
              (g.label ? '<p class="layout-threads__label">' + h.esc(g.label) + '</p>' : '') +
              (g.head ? '<p class="layout-threads__head">' + h.esc(g.head) + '</p>' : '') +
              g.lines
                .map(function (t: string) {
                  n++;
                  var to = s.points
                    .map(function (p: Point, i: number) {
                      return (p.from || []).indexOf(n) >= 0 ? 'b' + (i + 1) : '';
                    })
                    .filter(Boolean)
                    .join(' ');
                  return (
                    '<p class="layout-threads__line" data-to="' + to + '">' + h.esc(t) + '</p>'
                  );
                })
                .join('') +
              '</div>'
            );
          })
          .join('') +
        '</div>';
    var rows = s.ends
      .map(function (e: End, ei: number) {
        return (
          '<div class="template-flow__points" data-slot="points">' +
          s.points
            .map(function (p: Point, i: number) {
              return p.to === ei + 1
                ? '<p class="layout-threads__point" data-id="b' +
                    (i + 1) +
                    '" data-to="c' +
                    (ei + 1) +
                    '"><i>' +
                    (i + 1) +
                    '</i>' +
                    h.esc(p.text) +
                    '</p>'
                : '';
            })
            .join('') +
          '</div><div class="layout-threads__end template-flow__end" data-slot="ends" data-id="c' +
          (ei + 1) +
          '">' +
          (e.kicker ? '<small>' + h.esc(e.kicker) + '</small>' : '') +
          '<b>' +
          h.esc(e.name) +
          '</b>' +
          (e.line ? '<span>' + h.esc(e.line) + '</span>' : '') +
          '</div>'
        );
      })
      .join('');
    return (
      '<div class="template-flow__area"><div class="layout-threads template-flow__sheet"><svg class="layout-threads__svg" aria-hidden="true"></svg>' +
      lines +
      rows +
      '</div></div>' +
      (s.note
        ? '<p class="layout-footline" data-slot="note">' +
          h.esc(s.note.text) +
          (s.note.small ? '<small>' + h.esc(s.note.small) + '</small>' : '') +
          '</p>'
        : '')
    );
  },
  /* fits the sheet into the content area, then draws a thread from the end of every line to the start of each line it leads to */
  mount: function (page) {
    const area = page.querySelector<HTMLElement>('.template-flow__area'),
      sheet = page.querySelector<HTMLElement>('.template-flow__sheet'),
      svg = sheet && sheet.querySelector('svg');
    if (!sheet || !svg) return;
    const draw = function () {
      if (!sheet.offsetWidth || !sheet.offsetHeight || !area!.clientWidth)
        return; /* not laid out (a hidden cell): nothing to measure */
      sheet.style.setProperty(
        '--_k',
        String(
          Math.min(
            1,
            area!.clientHeight / sheet.offsetHeight,
            area!.clientWidth / sheet.offsetWidth,
          ),
        ),
      );
      var S = sheet.getBoundingClientRect(),
        k = S.width / sheet.offsetWidth,
        d = '';
      function box(el: Element) {
        var r = el.getBoundingClientRect();
        return {
          l: (r.left - S.left) / k,
          r: (r.right - S.left) / k,
          y: (r.top + r.height / 2 - S.top) / k,
        };
      }
      sheet.querySelectorAll<HTMLElement>('[data-to]').forEach(function (el) {
        var a = box(el);
        el.dataset
          .to!.split(' ')
          .filter(Boolean)
          .forEach(function (id) {
            var to = sheet.querySelector('[data-id="' + id + '"]');
            if (!to) return;
            var b = box(to),
              x1 = a.r + 8,
              x2 = b.l - 10,
              m = (x1 + x2) / 2;
            d +=
              '<path d="M' +
              x1 +
              ' ' +
              a.y +
              'C' +
              m +
              ' ' +
              a.y +
              ' ' +
              m +
              ' ' +
              b.y +
              ' ' +
              x2 +
              ' ' +
              b.y +
              '"/>';
          });
      });
      svg.innerHTML = d;
    };
    draw();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
  },
} satisfies Template;
