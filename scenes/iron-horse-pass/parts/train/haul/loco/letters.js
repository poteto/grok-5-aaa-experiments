//
import { TK } from './map.js';
export const LW = 2048,
  LH = 1024;
const PW = TK.panel.s1 - TK.panel.s0,
  PH = TK.panel.y1 - TK.panel.y0;
const ph = Math.round((2048 * PH) / PW);
//
export const LR = {
  panel: [0, 0, 2048, ph],
  num: [0, 400, 640, 320],
  data: [704, 400, 640, 160],
  small: [704, 600, 1024, 96],
  cab: [0, 736, 560, 280],
};
const FACE = '"Superclarendon", "Rockwell", "Clarendon", "Georgia", "Times New Roman", serif';
const SANS = '"Futura", "Gill Sans", "Helvetica Neue", "Arial", sans-serif';

export function drawLetters() {
  const cv = new OffscreenCanvas(LW, LH),
    c = cv.getContext('2d');
  c.fillStyle = '#000';
  c.fillRect(0, 0, LW, LH);
  const at = (r, fn) => {
    c.save();
    c.beginPath();
    c.rect(...r);
    c.clip();
    c.translate(r[0], r[1]);
    fn(r[2], r[3]);
    c.restore();
  };
  //
  const gild = (text, x, y, size, maxW, depth, track = 0, weight = 900, fat = 0.03) => {
    c.save();
    c.font = `${weight} ${size}px ${FACE}`;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    if ('letterSpacing' in c) c.letterSpacing = track + 'px';
    const m = c.measureText(text),
      sx = Math.min(1.15, maxW / m.width),
      asc = m.actualBoundingBoxAscent || size * 0.7;
    c.translate(x - depth / 2, y + asc / 2 - depth / 2);
    c.scale(sx, 1);
    c.lineJoin = 'round';
    c.fillStyle = c.strokeStyle = '#0f0';
    c.lineWidth = size * (fat + 0.04);
    for (let i = depth; i > 0; i -= 1.5) {
      c.fillText(text, i / sx, i);
      c.strokeText(text, i / sx, i);
    }
    c.strokeStyle = '#000';
    c.lineWidth = size * (fat + 0.06);
    c.strokeText(text, 0, 0);
    c.fillStyle = c.strokeStyle = '#f00';
    c.lineWidth = size * fat;
    c.fillText(text, 0, 0);
    c.strokeText(text, 0, 0);
    c.restore();
  };
  //
  const frame = (w, h, i, r) => {
    c.beginPath();
    c.moveTo(i + r, i);
    c.lineTo(w - i - r, i);
    c.arc(w - i, i, r, Math.PI, Math.PI / 2, true);
    c.lineTo(w - i, h - i - r);
    c.arc(w - i, h - i, r, -Math.PI / 2, -Math.PI, true);
    c.lineTo(i + r, h - i);
    c.arc(i, h - i, r, 0, -Math.PI / 2, true);
    c.lineTo(i, i + r);
    c.arc(i, i, r, Math.PI / 2, 0, true);
    c.closePath();
    c.stroke();
  };
  at(LR.panel, (w, h) => {
    c.strokeStyle = '#00f';
    c.lineWidth = 10;
    frame(w, h, 12, 52);
    c.strokeStyle = '#f00';
    c.lineWidth = 5;
    frame(w, h, 30, 56);
    gild('IRON HORSE & PACIFIC', w / 2, h / 2, 180, w - 240, 11, 16, 700, 0.02);
  });
  at(LR.num, (w, h) => gild('487', w / 2, h / 2, 340, w - 80, 20, 10, 900));
  at(LR.cab, (w, h) => gild('487', w / 2, h / 2, 280, w - 70, 14, 8, 700, 0.02));
  at(LR.data, (w, h) => {
    c.fillStyle = '#f00';
    c.font = `bold 50px ${SANS}`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    ['WATER 10000 GAL', 'COAL 16 TONS'].forEach((t, i) => c.fillText(t, 12, 48 + i * 66, w - 24));
  });
  at(LR.small, (w, h) => {
    c.fillStyle = '#f00';
    c.font = `bold 64px ${SANS}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('CLASS K-2   BLT 1919', w / 2, h / 2, w - 30);
  });
  return cv;
}
