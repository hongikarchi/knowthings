/* Template "picture-wall": a dark stage, a title, and many small pictures set close as one wall: everything that
   was looked at, at one glance. Only the 16:9 deck has it (screen 39 runs through the pictures one by one; the
   printed deck's page 35 shows them all as the wall).
   Source: that printed page: twelve pictures a row, some of the first row two columns wide, square corners.
   No rule of the deck's style blocks draws the wall, so its counts and its gap are read from the page.
   Parts: the frame's title and lead, layout-wall, layout-picture. */
import { Layout, type Picture, type Template } from '../layout/layout';

interface WallPicture extends Picture {
  wide?: boolean;
}

export const pictureWall = {
  id: 'picture-wall',
  name: '사진 벽',
  documents: 'wide',
  frames: ['wide'],
  mode: 'dark',
  slots: {
    title: "the page's title, one line",
    lead: 'one small line under the title: what the pictures are, how many of each kind',
    pictures: 'up to 96 of { src, alt, wide }: twelve a row in eight rows; wide takes two columns',
  },
  sample: function (frame, h) {
    return {
      title: h.words.title,
      lead: '사진의 갈래와 수를 적는 한 줄',
      pictures: h.times(92, function (i) {
        return { wide: i < 4 };
      }),
    };
  },
  body: function (s, frame, h) {
    return (
      '<div class="layout-wall" data-slot="pictures">' +
      s.pictures
        .map(function (p: WallPicture) {
          return h.picture(p, { cls: p.wide ? 'layout-wall__wide' : '' });
        })
        .join('') +
      '</div>'
    );
  },
} satisfies Template;
