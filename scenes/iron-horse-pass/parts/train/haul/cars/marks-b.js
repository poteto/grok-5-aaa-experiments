//
const SLAB = '"Rockwell", "Superclarendon", "Clarendon", "Georgia", "Times New Roman", serif';
const COND = '"Avenir Next Condensed", "Arial Narrow", "Helvetica Neue", sans-serif';
const SANS = '"Futura", "Gill Sans", "Helvetica Neue", "Arial", sans-serif';
const TAU = Math.PI * 2;
const rnd = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

/*                                                                                                                */
function line(c, t, x, y, w, h, o = {}) {
  const font = o.font || SLAB,
    px = 100;
  c.save();
  c.font = `${o.italic ? 'italic ' : ''}${o.weight || 900} ${px}px ${font}`;
  if ('letterSpacing' in c) c.letterSpacing = (o.track || 0) + 'px';
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  const m = c.measureText(t),
    asc = m.actualBoundingBoxAscent || 72,
    desc = Math.max(0, m.actualBoundingBoxDescent || 0);
  const sh = o.shadow || 0,
    ol = o.outline || 0,
    pad = sh + ol * 2;
  const mw = m.width + pad,
    mh = asc + desc + pad;
  let sy = h / mh,
    sx = w / mw;
  sx = Math.min(sx, sy * (o.stretch || 1.15));
  if (o.keep) sy = Math.min(sy, sx * o.keep);
  c.translate(x + w / 2 - (sh * sx) / 2, y + h / 2 + ((asc - desc) * sy) / 2 - (sh * sy) / 2);
  c.scale(sx, sy);
  c.lineJoin = 'round';
  if (sh) {
    c.fillStyle = c.strokeStyle = o.shCol || '#ff0';
    c.lineWidth = ol * 2;
    for (let i = sh; i > 0; i -= 1.5) {
      if (ol) c.strokeText(t, i, i);
      c.fillText(t, i, i);
    }
  }
  if (ol) {
    c.strokeStyle = o.shCol || '#ff0';
    c.lineWidth = ol * 2;
    c.strokeText(t, 0, 0);
  }
  c.fillStyle = o.col || '#f00';
  c.fillText(t, 0, 0);
  if (o.bold) {
    c.strokeStyle = c.fillStyle;
    c.lineWidth = o.bold;
    c.strokeText(t, 0, 0);
  }
  c.restore();
}
/*                                                  */
function wear(c, w, h, seed, amt = 1, seams = 0) {
  const R = rnd(seed);
  c.save();
  c.fillStyle = '#000';
  for (let i = 0; i < ((w * h) / 900) * amt; i++) {
    const x = R() * w,
      y = R() * h,
      l = 3 + R() * R() * 26,
      t = 1 + R() * 2.5;
    if (seams) c.fillRect(x, y, t, l);
    else c.fillRect(x, y, l, t);
  }
  if (seams)
    for (let x = R() * seams; x < w; x += seams) {
      let y = 0;
      while (y < h) {
        const l = 20 + R() * 120;
        if (R() < 0.45) c.fillRect(x, y, 1.2, l);
        y += l;
      }
    }
  c.restore();
}
const circ = (c, x, y, r) => {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
};
const poly = (c, P) => {
  c.beginPath();
  P.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
  c.closePath();
};
function arcText(c, t, cx, cy, r, a0, size, font, flip) {
  c.save();
  c.font = `900 ${size}px ${font}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const ws = [...t].map((ch) => c.measureText(ch).width + size * 0.12),
    tot = ws.reduce((a, b) => a + b, 0);
  let a = a0 - ((flip ? -1 : 1) * tot) / r / 2;
  [...t].forEach((ch, i) => {
    const da = (ws[i] / r) * (flip ? -1 : 1);
    c.save();
    c.translate(cx, cy);
    c.rotate(a + da / 2);
    c.translate(0, flip ? r : -r);
    c.fillText(ch, 0, 0);
    c.restore();
    a += da;
  });
  c.restore();
}
//
const E = 256;
const apple = (c, x, y, r) => {
  c.beginPath();
  c.moveTo(x, y - r * 0.62);
  c.bezierCurveTo(x + r * 0.5, y - r * 1.05, x + r * 1.15, y - r * 0.7, x + r * 1.0, y + r * 0.05);
  c.bezierCurveTo(x + r * 0.9, y + r * 0.75, x + r * 0.45, y + r * 1.08, x, y + r * 0.9);
  c.bezierCurveTo(x - r * 0.45, y + r * 1.08, x - r * 0.9, y + r * 0.75, x - r * 1.0, y + r * 0.05);
  c.bezierCurveTo(x - r * 1.15, y - r * 0.7, x - r * 0.5, y - r * 1.05, x, y - r * 0.62);
  c.closePath();
};
const MTN = [
  [60, 330],
  [140, 215],
  [165, 232],
  [232, 118],
  [262, 150],
  [285, 138],
  [350, 225],
  [372, 210],
  [452, 330],
];
const SNOW = [
  [232, 118],
  [262, 150],
  [285, 138],
  [318, 182],
  [296, 176],
  [284, 205],
  [262, 180],
  [244, 214],
  [228, 182],
  [206, 204],
  [196, 178],
];
const inner = (c) => {
  c.save();
  circ(c, E, E, 178);
  c.clip();
};
const AX = 256,
  AY = 318,
  AR = 92;

const T = (w, h, t, o = {}, wr = 0.5, seams = 0) => ({
  w,
  h,
  draw(c) {
    line(c, t, 8, 8, w - 16, h - 16, o);
    if (wr) wear(c, w, h, w + h + t.length, wr, seams);
  },
});
const L = (w, h, ls, o = {}) => ({
  w,
  h,
  draw(c) {
    const lh = (h - 12) / ls.length;
    ls.forEach((t, i) =>
      line(c, t, 8, 6 + i * lh + lh * 0.12, w - 16, lh * 0.76, { font: COND, weight: 700, stretch: 1, keep: 1, ...o }),
    );
    wear(c, w, h, ls.length * 7, 0.4);
  },
});

export const D = {
  //
  hbHigh: T(1024, 184, 'HIGH VALLEY', { font: SLAB, weight: 900, stretch: 1.12, track: 6, bold: 3 }, 0.3, 23),
  hbFruit: T(1024, 132, 'FRUIT EXPRESS', { font: COND, weight: 800, stretch: 1.45, track: 12, bold: 3 }, 0.3, 26),
  hbSub: T(768, 112, 'REFRIGERATOR', { font: COND, weight: 700, stretch: 1.3, track: 8, bold: 2 }, 0.45, 40),
  hbNum: T(640, 120, 'H.V.F.X. 4218', { font: SLAB, weight: 900, stretch: 1.15, track: 4, bold: 2 }, 0.35, 36),
  hbData: L(320, 160, ['CAPY 70000', 'LD LMT 82400', 'LT WT 53600', 'ICE CAPY 11000']),
  hbEnd: L(320, 160, ['H.V.F.X.', '4218'], { font: SLAB, weight: 900 }),
  hbDoor: T(512, 96, 'ICE AT SUMMIT', { font: COND, weight: 800, stretch: 1.2 }, 0.6),
  //
  hbEmRing: {
    w: 512,
    h: 512,
    draw(c) {
      c.strokeStyle = '#f00';
      c.lineWidth = 8;
      circ(c, E, E, 244);
      c.stroke();
      c.lineWidth = 8;
      circ(c, E, E, 182);
      c.stroke();
      c.fillStyle = '#f00';
      arcText(c, 'HIGH VALLEY', E, E, 213, 0, 40, SLAB);
      arcText(c, 'EXPRESS', E, E, 214, 0, 38, SLAB, true);
      wear(c, 512, 512, 5, 0.45, 44);
    },
  },
  hbEmMtn: {
    w: 512,
    h: 512,
    draw(c) {
      inner(c);
      c.fillStyle = '#f00';
      poly(c, MTN);
      c.fill();
      c.fillStyle = '#000';
      poly(c, SNOW);
      c.fill();
      c.strokeStyle = '#000';
      c.lineWidth = 22;
      apple(c, AX, AY, AR);
      c.stroke();
      c.fillStyle = '#000';
      c.fill();
      c.restore();
      wear(c, 512, 512, 6, 0.45, 44);
    },
  },
  hbEmApple: {
    w: 512,
    h: 512,
    draw(c) {
      c.fillStyle = '#f00';
      apple(c, AX, AY, AR);
      c.fill();
      c.strokeStyle = '#f00';
      c.lineWidth = 10;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(AX, AY - 52);
      c.quadraticCurveTo(AX + 2, AY - 90, AX + 16, AY - 104);
      c.stroke();
      wear(c, 512, 512, 8, 0.45, 44);
    },
  },
  //
  hbSummit: T(896, 168, 'SUMMIT', { font: SLAB, weight: 900, stretch: 1.2, track: 6, bold: 2 }, 0.4),
  hbRefin: T(896, 168, 'REFINING', { font: SLAB, weight: 900, stretch: 1.2, track: 4, bold: 2 }, 0.4),
  hbTankNum: T(512, 112, 'S.R.C.X.  307', { font: SLAB, stretch: 1.1 }, 0.4),
  hbTankData: L(320, 160, ['CAPY 80000 LBS', '8046 GALS', 'LT WT 39800', 'TESTED 8-21']),
  hbFlam: T(512, 96, 'INFLAMMABLE', { font: COND, weight: 800, stretch: 1.2, track: 4 }, 0.5),
  hbTankEnd: L(320, 160, ['S.R.C.X.', '307'], { font: SLAB, weight: 900 }),
  //
  hbGonRoad: T(384, 128, 'I.H.&P.', { font: SLAB, stretch: 1.1 }, 0.9),
  hbGonNum: T(384, 128, '6215', { font: SLAB, stretch: 1.1 }, 0.9),
  hbGonData: L(320, 160, ['CAPY 100000', 'LD LMT 121600', 'LT WT 47400', 'CU FT 1680']),
  hbChalk: {
    w: 256,
    h: 128,
    draw(c) {
      const R = rnd(11);
      c.strokeStyle = '#f00';
      c.lineWidth = 5;
      c.lineCap = 'round';
      for (let r = 0; r < 2; r++) {
        c.beginPath();
        let x = 14;
        c.moveTo(x, 40 + r * 50);
        while (x < 230 - r * 70) {
          x += 8 + R() * 10;
          c.lineTo(x, 26 + r * 50 + R() * 26);
        }
        c.stroke();
      }
      wear(c, 256, 128, 3, 2);
    },
  },
  //
  hbCabRoad: T(512, 144, 'I.H.&P.', { font: SLAB, stretch: 1.1, track: 4 }, 0.5, 30),
  hbCabNum: T(512, 184, '0512', { font: SLAB, stretch: 1.1, track: 4 }, 0.5, 30),
  hbTools: T(256, 64, 'TOOLS', { font: COND, weight: 800, stretch: 1.2, track: 8 }, 0.8),
  hbWater: T(256, 64, 'WATER', { font: COND, weight: 800, stretch: 1.2, track: 8 }, 0.8),
};
