/* Template "stage-card": a 3D view or a plan fills the page; the title and two short lines stand at the upper left;
   at the right a column of tabs, a white card (a name, a line, points) and pictures. A tab shows its own card.
   Only the 16:9 deck has it (screens 29-33 and 43-55).
   Source: [B] .k3, .k3txt (.scH), #plL .why, #plPanel, #plAlts, #plBody, .plText (h2, p.ln, ul, li), #plBody figure,
   figure.ref figcaption, and their places on a wide window (.k3txt left 96, top 118; #plPanel right 96, top 118).
   Parts: layout-title, layout-pairs, layout-tabs, layout-points, layout-tagged, layout-drawing. */
import { Layout, type Template, type Picture } from '../layout/layout';

interface StageCard {
  tab: string;
  name: string;
  line: string;
  points?: string[];
  pictures?: Picture[];
}

export const stageCard = {
  id: 'stage-card',
  name: '무대와 옆 카드',
  documents: 'wide',
  frames: ['wide'],
  header: false,
  slots: {
    stage:
      'what fills the page: a 3D view or a plan { src }; without one, the part the view keeps free of text is outlined',
    title: "the page's title, one line",
    lines:
      'two of [key, text]: a short key and one line; the last one is the answer and is set strong',
    cards:
      'one per tab, up to four: { tab, name, line, points: [text], pictures: [{ src, caption }] }; two pictures fit under three points',
  },
  sample: function (frame, h) {
    var w = h.words;
    return {
      stage: {},
      title: w.title,
      lines: [
        ['문제', '지금 어려운 점 한 줄'],
        ['해결', '그것을 푸는 방법 한 줄'],
      ],
      cards: ['첫째', '둘째', '셋째'].map(function (t) {
        return {
          tab: t + ' 쓰임',
          name: t + ' 쓰임의 ' + w.name,
          line: w.line,
          points: h.times(3, function () {
            return '짧게 적은 요점 한 줄';
          }),
          pictures: [{ caption: w.caption }, { caption: w.caption }],
        };
      }),
    };
  },
  bleed: function (s, frame, h) {
    return (
      '<div class="template-stage-card__stage" data-slot="stage">' +
      (s.stage && s.stage.src
        ? h.picture(s.stage)
        : '<div class="template-stage-card__view">' +
          h.drawing({ north: false, scale: false }) +
          '</div>') +
      '</div>'
    );
  },
  body: function (s, frame, h) {
    return (
      '<div class="template-stage-card__head"><h1 class="layout-title" data-slot="title">' +
      h.esc(s.title) +
      '</h1><div class="layout-pairs template-stage-card__lines" data-slot="lines">' +
      (s.lines || [])
        .map(function (l: [string, string], i: number, all: [string, string][]) {
          return (
            '<p class="layout-pairs__row"' +
            (i === all.length - 1 ? ' data-state="on"' : '') +
            '><i class="layout-pairs__key">' +
            h.esc(l[0]) +
            '</i><span class="layout-pairs__text">' +
            h.esc(l[1]) +
            '</span></p>'
          );
        })
        .join('') +
      '</div></div>' +
      '<div class="template-stage-card__panel" data-slot="cards"><div class="layout-tabs template-stage-card__tabs">' +
      s.cards
        .map(function (c: StageCard, i: number) {
          return (
            '<button type="button" class="layout-tabs__item" aria-pressed="' +
            (i === 0) +
            '"' +
            (i === 0 ? ' data-state="on"' : '') +
            '>' +
            h.esc(c.tab) +
            '</button>'
          );
        })
        .join('') +
      '</div><div class="template-stage-card__cards">' +
      s.cards
        .map(function (c: StageCard, i: number) {
          return (
            '<article class="template-stage-card__card"' +
            (i === 0 ? '' : ' hidden') +
            '><div class="template-stage-card__text"><h2 class="template-stage-card__name">' +
            h.esc(c.name) +
            '</h2><p class="template-stage-card__line">' +
            h.esc(c.line) +
            '</p>' +
            '<ul class="layout-points">' +
            (c.points || [])
              .map(function (p: string) {
                return '<li class="layout-points__item">' + h.esc(p) + '</li>';
              })
              .join('') +
            '</ul></div>' +
            (c.pictures || [])
              .map(function (p: Picture) {
                return (
                  '<figure class="layout-tagged">' +
                  h.picture(p) +
                  (p.caption
                    ? '<figcaption class="layout-tagged__tag">' + h.esc(p.caption) + '</figcaption>'
                    : '') +
                  '</figure>'
                );
              })
              .join('') +
            '</article>'
          );
        })
        .join('') +
      '</div></div>'
    );
  },
  /* a press on a tab shows its card */
  mount: function (page) {
    var tabs = page.querySelectorAll<HTMLElement>('.template-stage-card__tabs .layout-tabs__item'),
      cards = page.querySelectorAll<HTMLElement>('.template-stage-card__card');
    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () {
        tabs.forEach(function (t, j) {
          t.setAttribute('aria-pressed', String(j === i));
          if (j === i) t.dataset.state = 'on';
          else delete t.dataset.state;
        });
        cards.forEach(function (c, j) {
          c.hidden = j !== i;
        });
      });
    });
  },
} satisfies Template;
