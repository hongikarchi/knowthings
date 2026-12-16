/* Template "contents": the list of a document's parts, alone on the page. Only the 16:9 deck has it, in two forms:
   the parts as a centred list (a numeral, a name, a grey line under it), and an index (a kind, its names, their
   page numbers). The page gives one of them; "index" takes the place of "parts".
   Source: [B] .fg, .fg small (the first screen of the flow), .pcap; #deck .tocp .toc, .k, b, .n b (the index of works).
   Parts: layout-chapters, layout-toc, layout-footline. No title: the step bar says where one is. */
import { Layout, type Template } from '../layout/layout';

/** A group of the index: a kind and its [name, page] items. */
interface IndexGroup {
  kind: string;
  items: string[][];
}
/** A part of the document. */
interface Part {
  no: string;
  name: string;
  line?: string;
}

export const contents = {
  id: 'contents',
  name: '차례',
  documents: 'wide',
  frames: ['wide'],
  header: false,
  slots: {
    parts: "three to seven of { no, name, line }: a numeral, the part's name, one grey line",
    index: 'instead of parts: groups of { kind, items: [[name, page]] }',
    note: '{ text, small }: one line under the page, with a smaller line if needed',
  },
  sample: function (frame, h) {
    var w = h.words;
    return {
      parts: ['I', 'II', 'III', 'IV', 'V'].map(function (no) {
        return { no: no, name: '부분의 ' + w.name, line: w.line };
      }),
      note: { text: '쪽 아래 한 줄: 이 문서의 다섯 부분' },
    };
  },
  body: function (s, frame, h) {
    var list = s.index
      ? '<div class="layout-toc template-contents__index" data-slot="index">' +
        s.index
          .map(function (g: IndexGroup) {
            return (
              '<span class="layout-toc__kind">' +
              h.esc(g.kind) +
              '</span><span class="layout-toc__names">' +
              g.items
                .map(function (it: string[]) {
                  return '<b>' + h.esc(it[0]) + '</b>';
                })
                .join('') +
              '</span><span class="layout-toc__pages">' +
              g.items
                .map(function (it: string[]) {
                  return '<b>' + h.esc(it[1]) + '</b>';
                })
                .join('') +
              '</span>'
            );
          })
          .join('') +
        '</div>'
      : '<ol class="layout-chapters template-contents__parts" data-slot="parts">' +
        (s.parts || [])
          .map(function (p: Part) {
            return (
              '<li class="layout-chapters__item"><b class="layout-chapters__name"><span>' +
              h.esc(p.no) +
              '</span>' +
              h.esc(p.name) +
              '</b>' +
              (p.line ? '<small class="layout-chapters__line">' + h.esc(p.line) + '</small>' : '') +
              '</li>'
            );
          })
          .join('') +
        '</ol>';
    return (
      list +
      (s.note
        ? '<p class="layout-footline" data-slot="note">' +
          h.esc(s.note.text) +
          (s.note.small ? '<small>' + h.esc(s.note.small) + '</small>' : '') +
          '</p>'
        : '')
    );
  },
} satisfies Template;
