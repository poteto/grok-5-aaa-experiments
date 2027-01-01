//
//

const SERIF = '"Rockwell", "Clarendon", "Superclarendon", "Georgia", "Times New Roman", serif';
const SLAB = '"American Typewriter", "Rockwell", "Courier New", serif';
const SANS = '"Helvetica Neue", "Arial", "Helvetica", sans-serif';
const COND = '"Avenir Next Condensed", "Arial Narrow", "Helvetica Neue", sans-serif';

export const DECALS = {
  roadTender: { w: 1024, h: 160, text: 'IRON HORSE & PACIFIC', font: `bold 104px ${SERIF}`, shade: true, spacing: 4 },
  cabNum: { w: 384, h: 192, text: '487', font: `bold 170px ${SERIF}`, shade: true },
  builder: { w: 256, h: 128, text: 'HARLOWE', font: `bold 44px ${SERIF}`, sub: 'LOCO WORKS   1919' },
  boxRoad: { w: 768, h: 192, text: 'I. H. & P.', font: `bold 150px ${SLAB}` },
  boxNum: { w: 512, h: 128, text: '30417', font: `bold 100px ${COND}` },
  boxData: {
    w: 384,
    h: 192,
    lines: ['CAPY 80000', 'LD LMT 98400', 'LT WT 41600', 'BLT 6-17'],
    font: `bold 34px ${COND}`,
  },
  cabooseRoad: { w: 768, h: 112, text: 'IRON HORSE & PACIFIC', font: `bold 64px ${SERIF}`, shade: true },
  cabooseNum: { w: 256, h: 128, text: '0512', font: `bold 100px ${SERIF}`, shade: true },
  flatNum: { w: 512, h: 64, text: 'I.H.&P. 71206', font: `bold 50px ${COND}` },
  flatNum2: { w: 512, h: 64, text: 'I.H.&P. 70433', font: `bold 50px ${COND}` },
  herald: { w: 256, h: 256, herald: true },
  //
  boxRoadLong: { w: 1024, h: 128, text: 'IRON HORSE & PACIFIC', font: `bold 92px ${SLAB}`, spacing: 2 },
  box2Road: { w: 1024, h: 160, text: 'SELKIRK NORTHERN', font: `bold 120px ${SERIF}`, spacing: 4 },
  box2Num: { w: 512, h: 128, text: 'S.N. 24816', font: `bold 96px ${COND}` },
  box2Data: {
    w: 384,
    h: 192,
    lines: ['CAPY 60000', 'LD LMT 72800', 'LT WT 38200', 'BLT 3-12'],
    font: `bold 34px ${COND}`,
  },
  boxEnd: { w: 384, h: 160, lines: ['I.H.&P.', '30417'], font: `bold 64px ${COND}`, lh: 72 },
  box2End: { w: 384, h: 160, lines: ['S.N.', '24816'], font: `bold 64px ${COND}`, lh: 72 },
  box4Road: { w: 1024, h: 128, text: 'CROWS NEST LINE', font: `bold 100px ${COND}`, spacing: 8 },
  box4Num: { w: 512, h: 128, text: 'C.N.L. 5570', font: `bold 96px ${COND}` },
  box4End: { w: 384, h: 160, lines: ['C.N.L.', '5570'], font: `bold 64px ${COND}`, lh: 72 },
  flatData: {
    w: 384,
    h: 96,
    lines: ['CAPY 80000  LT WT 31400', 'BLT 9-15   L 41 FT'],
    font: `bold 30px ${COND}`,
    lh: 40,
  },
  cabooseEnd: { w: 256, h: 96, text: '0512', font: `bold 72px ${SERIF}`, shade: true },
  cabooseSide: { w: 512, h: 80, text: 'I. H. & P.', font: `bold 64px ${SERIF}`, shade: true, spacing: 6 },
};

import { HAUL_DECALS } from '../haul/core/decals.js';
Object.assign(DECALS, HAUL_DECALS);
/*                                                            */
export function decalLayout() {
  const W = 4096;
  let x = 0,
    y = 0,
    rowH = 0;
  const rects = {};
  const pad = 4;
  //
  const order = Object.entries(DECALS).sort((a, b) => b[1].h - a[1].h);
  for (const [k, d] of order) {
    if (x + d.w + pad > W) {
      x = 0;
      y += rowH + pad;
      rowH = 0;
    }
    rects[k] = { x, y, w: d.w, h: d.h };
    x += d.w + pad;
    rowH = Math.max(rowH, d.h);
  }
  const H = y + rowH > 2048 ? 4096 : y + rowH > 1024 ? 2048 : 1024;
  return { rects, W, H };
}

export function buildDecalAtlas() {
  const { rects, W, H } = decalLayout();
  const cv =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(W, H)
      : Object.assign(document.createElement('canvas'), { width: W, height: H });
  const c = cv.getContext('2d');
  c.fillStyle = '#000';
  c.fillRect(0, 0, W, H);
  for (const [k, d] of Object.entries(DECALS)) {
    const r = rects[k];
    c.save();
    c.beginPath();
    c.rect(r.x, r.y, r.w, r.h);
    c.clip();
    c.translate(r.x, r.y);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (d.draw) {
      d.draw(c, d.w, d.h);
      c.restore();
      continue;
    }
    if (d.herald) {
      //
      c.strokeStyle = '#f00';
      c.lineWidth = 14;
      c.beginPath();
      c.arc(128, 128, 108, 0, Math.PI * 2);
      c.stroke();
      c.lineWidth = 4;
      c.beginPath();
      c.arc(128, 128, 88, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = '#f00';
      c.font = `bold 74px ${SERIF}`;
      c.fillText('IH', 128, 112);
      c.font = `bold 30px ${SERIF}`;
      c.fillText('& P', 128, 170);
      c.restore();
      continue;
    }
    if (d.lines) {
      c.font = d.font;
      c.fillStyle = '#f00';
      c.textAlign = d.center ? 'center' : 'left';
      d.lines.forEach((l, i) => c.fillText(l, d.center ? d.w / 2 : 10, (d.lh ? d.lh * 0.55 : 28) + i * (d.lh || 44)));
      c.restore();
      continue;
    }
    c.font = d.font;
    if ('letterSpacing' in c) c.letterSpacing = (d.spacing || 0) + 'px';
    //
    const mw = c.measureText(d.text).width;
    const sx = Math.min(1, (d.w - 16) / mw);
    c.translate(d.w / 2, d.sub ? d.h * 0.4 : d.h / 2);
    c.scale(sx, 1);
    if (d.shade) {
      c.fillStyle = '#ff0';
      c.fillText(d.text, 5, 5);
      c.fillText(d.text, 3, 3);
      c.fillStyle = '#f00';
      c.fillText(d.text, 0, 0);
    } else {
      c.fillStyle = '#f00';
      c.fillText(d.text, 0, 0);
    }
    if (d.sub) {
      c.setTransform(1, 0, 0, 1, r.x, r.y);
      c.font = `bold 22px ${SERIF}`;
      c.fillStyle = '#f00';
      if ('letterSpacing' in c) c.letterSpacing = '2px';
      c.fillText(d.sub, d.w / 2, d.h * 0.8);
    }
    c.restore();
  }
  return { canvas: cv, rects, W, H };
}

export function decalUV(atlas, key) {
  const r = atlas.rects[key];
  return {
    u0: r.x / atlas.W,
    v0: r.y / atlas.H,
    u1: (r.x + r.w) / atlas.W,
    v1: (r.y + r.h) / atlas.H,
    aspect: r.w / r.h,
  };
}
