//
//
const SERIF = '"Rockwell", "Clarendon", "Superclarendon", "Georgia", "Times New Roman", serif';
const COND = '"Avenir Next Condensed", "Arial Narrow", "Helvetica Neue", sans-serif';
const HAND = '"Chalkboard SE", "Marker Felt", "Bradley Hand", "Comic Sans MS", sans-serif';

const rnd = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
function fit(c, t, x, y, px, maxW, font = COND, wt = 'bold') {
  c.font = `${wt} ${px}px ${font}`;
  const m = c.measureText(t).width,
    k = Math.min(1, maxW / m);
  c.save();
  c.translate(x, y);
  c.scale(k, 1);
  c.fillText(t, 0, 0);
  c.restore();
}
/*                                                                     */
function wear(c, w, h, n, seed, sz = 3) {
  const R = rnd(seed);
  c.fillStyle = '#000';
  for (let i = 0; i < n; i++) c.fillRect(R() * w, R() * h, 1 + R() * sz * 2, 1 + R() * sz);
  c.fillStyle = '#f00';
}
/*                  */
function bridges(c, w, y, h, step) {
  c.fillStyle = '#000';
  for (let x = step / 2; x < w; x += step) c.fillRect(x, y - h / 2, 3, h);
  c.fillStyle = '#f00';
}
const stencil = (w, h, lines, seed, o = {}) => ({
  w,
  h,
  draw(c) {
    c.fillStyle = '#f00';
    c.strokeStyle = '#f00';
    if (o.box) {
      c.lineWidth = 8;
      c.strokeRect(8, 8, w - 16, h - 16);
    }
    for (const [t, y, px, font] of lines) {
      fit(c, t, w / 2, y, px, w - 40, font || COND, '900');
      if (o.bridge !== false) bridges(c, w, y, px, px * 0.9);
    }
    if (o.extra) o.extra(c, w, h);
    wear(c, w, h, o.n ?? 500, seed);
  },
});
/*                      */
const scrawl = (w, h, t, seed, o = {}) => ({
  w,
  h,
  draw(c) {
    const R = rnd(seed);
    c.fillStyle = '#f00';
    c.strokeStyle = '#f00';
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (o.ring) {
      c.lineWidth = 16;
      c.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * 6.5,
          r = h * 0.42 * (1 + 0.04 * Math.sin(a * 3 + seed));
        c.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
      }
      c.stroke();
    }
    const px = o.px || h * 0.5;
    c.font = `bold ${px}px ${HAND}`;
    const tw = c.measureText(t).width,
      k = Math.min(1, (w * (o.ring ? 0.62 : 0.9)) / tw);
    c.save();
    c.translate(w / 2, h / 2 + (o.dy || 0));
    c.rotate((R() - 0.5) * 0.25);
    c.scale(k, 1);
    c.lineWidth = px * 0.07;
    c.strokeText(t, 0, 0);
    c.fillText(t, 0, 0);
    if (o.under) {
      c.lineWidth = px * 0.1;
      c.beginPath();
      c.moveTo(-tw / 2, px * 0.55);
      c.quadraticCurveTo(0, px * 0.7, tw / 2, px * 0.5);
      c.stroke();
    }
    c.restore();
    wear(c, w, h, o.n ?? 700, seed + 1, 4);
  },
});

export const D = {
  laNum2: { w: 512, h: 64, text: 'I.H.&P. 71840', font: `bold 50px ${COND}` },
  laNum4: { w: 512, h: 64, text: 'I.H.&P. 60317', font: `bold 50px ${COND}` },
  laNum7: { w: 512, h: 64, text: 'I.H.&P. 70952', font: `bold 50px ${COND}` },
  laCrate: stencil(
    384,
    192,
    [
      ['COPPER KING', 52, 54],
      ['MINING CO.', 104, 44],
      ['HOIST SPARES  No 14', 152, 30],
    ],
    11,
  ),
  laCrate2: stencil(
    384,
    192,
    [
      ['FRAGILE', 60, 70],
      ['THIS SIDE UP', 130, 40],
    ],
    12,
    { box: true },
  ),
  laPlate: {
    w: 384,
    h: 160,
    draw(c, w, h) {
      c.strokeStyle = '#f00';
      c.fillStyle = '#f00';
      c.lineWidth = 7;
      c.strokeRect(10, 10, w - 20, h - 20);
      fit(c, 'VULCAN IRON WORKS', w / 2, 58, 44, w - 60, SERIF);
      fit(c, 'MINE HOISTS  1921', w / 2, 110, 32, w - 80, SERIF);
    },
  },
  laBoiler: {
    w: 768,
    h: 160,
    draw(c, w, h) {
      c.fillStyle = '#f00';
      c.strokeStyle = '#f00';
      fit(c, 'COPPER KING', w / 2, 62, 104, w - 30, SERIF, '900');
      fit(c, 'No. 3  SHAFT', w / 2, 132, 44, w - 200, SERIF);
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(60, 132);
      c.lineTo(230, 132);
      c.moveTo(w - 230, 132);
      c.lineTo(w - 60, 132);
      c.stroke();
      wear(c, w, h, 300, 15);
    },
  },
  laTub: stencil(256, 128, [['K 27', 66, 100]], 13, { n: 900 }),
  laHeavy: stencil(512, 96, [['HEAVY MACHINERY - DO NOT HUMP', 50, 54]], 14),
  laLog1: scrawl(256, 256, '417', 21, { px: 120, under: true }),
  laLog2: scrawl(256, 256, 'K', 22, { px: 150, ring: true }),
  laLog3: scrawl(256, 256, '38', 23, { px: 150, dy: -10, under: true }),
  laLog4: scrawl(256, 256, '1260', 24, { px: 110 }),
  laLog5: {
    w: 256,
    h: 256,
    draw(c) {
      //
      c.strokeStyle = '#f00';
      c.lineWidth = 20;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(128, 40);
      c.lineTo(210, 170);
      c.lineTo(50, 176);
      c.closePath();
      c.stroke();
      c.beginPath();
      c.moveTo(60, 215);
      c.lineTo(200, 208);
      c.stroke();
      wear(c, 256, 256, 600, 5, 4);
    },
  },
  laLog6: scrawl(256, 256, '209', 25, { px: 120, under: true }),
  laLog7: scrawl(256, 256, 'H7', 26, { px: 130, ring: true }),
  laLog8: scrawl(256, 256, '64', 27, { px: 150 }),
  laMill: stencil(768, 128, [['CASCADE LUMBER CO.', 66, 92, SERIF]], 31, { n: 900 }),
  laGrade: stencil(512, 96, [['No 1 COM  2x10-16  FIR', 50, 60]], 32),
  laMine: stencil(768, 128, [['MINE TIMBER  12x12', 66, 90]], 33, { n: 800 }),
  laChalk: scrawl(512, 128, 'Lot 62 - 4800', 34, { px: 84 }),
  laStamp: {
    w: 128,
    h: 128,
    draw(c) {
      c.strokeStyle = '#f00';
      c.fillStyle = '#f00';
      c.lineWidth = 9;
      c.beginPath();
      c.arc(64, 64, 52, 0, 6.3);
      c.stroke();
      fit(c, 'CL', 64, 66, 54, 80, SERIF);
      wear(c, 128, 128, 150, 8);
    },
  },
};
