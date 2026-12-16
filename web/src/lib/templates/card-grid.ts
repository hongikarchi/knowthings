/* Template "card-grid": the axes of a sorting as tabs, the cards it gives in a grid (with heads over the columns and
   beside the rows when it is a matrix), and one card opened at the right with its pictures. Only the 16:9 deck has
   it (screens 10-13; 14 and 40 are the same grid on white, with dots or small drawings in the cells).
   Source: [B] #mxH, #mxAx (span, b, small, em, i), #mxTip.side (.mk, b, .mv, .mp), .scard (.no, b). The cells of
   screen 11 are drawn by script, so the grid's measures are read from that screen.
   Parts: the frame's title, layout-tabs (boxes), layout-card, layout-figure. */
import { Layout, type Picture, type Template } from '../layout/layout';

/** An axis of the sorting, shown as a tab. */
interface Tab {
  name: string;
  line: string;
  items: string;
  on?: boolean;
}
/** The head beside a row. */
interface Row {
  name: string;
  line: string;
}
/** One card of the grid. */
interface Card {
  no: string;
  name: string;
  on?: boolean;
}

export const cardGrid = {
  id: 'card-grid',
  name: '카드 격자',
  documents: 'wide',
  frames: ['wide'],
  mode: 'dark',
  slots: {
    title: "the page's title, one line",
    tabs: 'two or three of { name, line, items, on }: an axis, what it is, what it holds; on marks the ones in use',
    columns: 'names over the columns, as many as cards in a row (five); leave out for a plain grid',
    rows: '{ name, line } beside each row; leave out for a plain grid',
    cards: '{ no, name, on }, row by row, five a row, up to five rows; on marks the opened one',
    open: '{ kicker, name, text, pictures: up to four of { src, caption } }: the opened card',
  },
  sample: function (frame, h) {
    var w = h.words;
    return {
      title: w.title,
      tabs: [
        { name: '첫째 축', line: w.line, items: '하나 · 둘 · 셋', on: true },
        { name: '둘째 축', line: w.line, items: '하나 · 둘 · 셋', on: true },
        { name: '셋째 축', line: w.line, items: '하나 · 둘 · 셋' },
      ],
      columns: h.times(5, function (i) {
        return '열 ' + (i + 1);
      }),
      rows: h.times(5, function (i) {
        return { name: '행 ' + (i + 1), line: w.line };
      }),
      cards: h.times(25, function (i) {
        return { no: (i < 9 ? '0' : '') + (i + 1), name: w.name, on: i === 0 };
      }),
      open: {
        kicker: '열 1 × 행 1',
        name: '펼친 카드의 ' + w.name,
        text: w.body(2),
        pictures: h.times(4, function () {
          return { caption: w.caption };
        }),
      },
    };
  },
  body: function (s, frame, h) {
    return (
      '<div class="layout-tabs template-card-grid__tabs" data-kind="box" data-slot="tabs">' +
      (s.tabs || [])
        .map(function (t: Tab) {
          return (
            '<span class="layout-tabs__item"' +
            (t.on ? ' data-state="on"' : '') +
            '><b class="layout-tabs__name">' +
            h.esc(t.name) +
            '</b><small class="layout-tabs__line">' +
            h.esc(t.line) +
            '</small><em class="layout-tabs__items">' +
            h.esc(t.items) +
            '</em></span>'
          );
        })
        .join('<i class="layout-tabs__by">×</i>') +
      '</div>' +
      (s.columns
        ? '<div class="template-card-grid__columns" data-slot="columns">' +
          s.columns
            .map(function (c: string) {
              return '<b class="layout-note layout-strong">' + h.esc(c) + '</b>';
            })
            .join('') +
          '</div>'
        : '') +
      (s.rows
        ? '<div class="template-card-grid__rows" data-slot="rows">' +
          s.rows
            .map(function (r: Row) {
              return (
                '<p><b class="layout-small layout-strong">' +
                h.esc(r.name) +
                '</b><span class="layout-note">' +
                h.esc(r.line) +
                '</span></p>'
              );
            })
            .join('') +
          '</div>'
        : '') +
      '<div class="template-card-grid__cards" data-slot="cards">' +
      s.cards
        .map(function (c: Card) {
          return (
            '<div class="layout-card"' +
            (c.on ? ' data-state="on"' : '') +
            '><span class="layout-card__no">' +
            h.esc(c.no) +
            '</span><b class="layout-card__name">' +
            h.esc(c.name) +
            '</b></div>'
          );
        })
        .join('') +
      '</div>' +
      (s.open
        ? '<div class="template-card-grid__open" data-slot="open"><p class="template-card-grid__kicker">' +
          h.esc(s.open.kicker) +
          '</p><h2 class="template-card-grid__name">' +
          h.esc(s.open.name) +
          '</h2><p class="template-card-grid__text">' +
          h.esc(s.open.text) +
          '</p>' +
          '<div class="template-card-grid__pictures">' +
          (s.open.pictures || [])
            .map(function (p: Picture) {
              return h.figure(p);
            })
            .join('') +
          '</div></div>'
        : '')
    );
  },
} satisfies Template;
