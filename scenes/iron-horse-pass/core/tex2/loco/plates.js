//
//
//
import { LOCO as L } from '../../../parts/train/model/locoSpec.js';
import { BANDS, LAPS, FIRE } from '../../../parts/train/hero/locoMap.js';
import { TK } from '../../../parts/train/haul/loco/map.js';

export const CELL = 0.02;
//
export const ST = 1,
  SB = 2,
  SL = 4,
  SR = 8,
  RT = 16,
  RB = 32,
  RL = 64,
  RR = 128;
//
export const QUIET = 256,
  DRY = 512,
  FINE = 1024,
  JACKET = 2048,
  ON = 4096;

//
export const REG = {
  shell: [2.1, 0, 12.4, 2.9],
  side: [0.4, -3.4, 9.1, -1.28],
  end: [-1.6, -3.4, 1.6, -1.28],
  cab: [12.1, -4.0, 14.5, -1.7],
  cyl: [-0.6, -0.8, 0.6, 0.8],
};
const snap = (v) => Math.round(v / CELL) * CELL;
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 3.7) * 43758.5453;
  return s - Math.floor(s);
};

function layout() {
  const P = {};
  for (const k in REG) P[k] = [];
  let id = 1;
  const add = (r, x0, y0, x1, y1, e, k = 1) => {
    id++;
    P[r].push({
      r: [x0, y0, x1, y1].map(snap),
      e: e | ON,
      tone: (hash(id) * 2 - 1) * k,
      gloss: (id % 2 ? 1 : -1) * (0.4 + 0.6 * hash(id + 91)) * k,
      id: id % 97,
    });
  };
  //
  add('shell', 2.42, 0, 3.9, 1.66, SR | RR, 0.3);
  add('shell', 3.9, 0, 4.54, 0.62, SL | SB | RL | RB, 0.3);
  add('shell', 3.9, 0.62, 4.54, 1.66, SL | ST | RL, 0.3);
  add('shell', 2.42, 1.78, 3.9, 2.9, SR | RR, 0.3);
  add('shell', 3.9, 1.78, 4.54, 2.9, SL | RL, 0.3);
  //
  const J = FINE | JACKET;
  const extra = [0.9, 1.72, 0, 1.8, 0.96];
  LAPS.forEach(([lap], c) => {
    const a = BANDS[c] + 0.04,
      b = BANDS[c + 1] - 0.04,
      x = extra[c];
    if (!x) {
      add('shell', a, 0, b, lap, J | SB, 0.7);
      add('shell', a, lap, b, 2.9, J | ST);
    } else if (x < lap) {
      add('shell', a, 0, b, x, J | SB | RB);
      add('shell', a, x, b, lap, J | ST | SB);
      add('shell', a, lap, b, 2.9, J | ST);
    } else {
      add('shell', a, 0, b, lap, J | SB, 0.7);
      add('shell', a, lap, b, x, J | ST | SB | RB);
      add('shell', a, x, b, 2.9, J | ST);
    }
  });
  //
  const fb = 1.5708 + L.boilerY - FIRE.bare;
  add('shell', 10.14, 0, 11.1, fb - 0.08, J | RB, 0.8);
  add('shell', 11.2, 0, 12.2, fb - 0.08, J | RB, 0.8);
  //
  const f0 = fb + 0.02,
    f1 = 1.5708 + L.boilerY - L.mud - 0.14,
    fs = L.barrelBack + 0.26 + 8.5 * FIRE.pitch;
  add('shell', 10.3, f0, fs, f1, SR | RR | DRY, 0.3);
  add('shell', fs, f0, 12.2, f1, SL | DRY, 0.3);
  //
  const top = -TK.y1 + 0.1,
    lap = -TK.lap,
    bot = -TK.y0 - 0.12,
    mid = (top + lap) / 2;
  const up = TK.up,
    lo = TK.lo;
  for (let i = 0; i + 1 < up.length; i++) {
    const a = up[i] + 0.1,
      b = up[i + 1] - 0.1;
    if (i === 1) {
      add('side', a, top, b, lap - 0.1, QUIET | DRY, 0.5);
      continue;
    }
    add('side', a, top, b, mid, SB | RB, 0.8);
    add('side', a, mid, b, lap - 0.1, ST, 0.8);
  }
  for (let i = 0; i + 1 < lo.length; i++) {
    const a = lo[i] + 0.1,
      b = lo[i + 1] - 0.1,
      m = (a + b) / 2;
    if (i === 3) {
      add('side', a, lap, b, bot, DRY, 0.6);
      continue;
    }
    add('side', a, lap, m, bot, SR | RR);
    add('side', m, lap, b, bot, SL);
  }
  //
  const cs = [0.6, 1.4, 2.6, 3.8, 5.0, 6.6, 7.9, 8.8];
  for (let i = 0; i + 1 < cs.length; i++) add('side', cs[i], -3.4, cs[i + 1], -TK.y1, RB | SR | RR | DRY, 0.8);
  //
  for (const [a, b] of [
    [-1.26, -0.8],
    [-0.8, 0.8],
    [0.8, 1.26],
  ]) {
    const q = Math.abs(a) < 1 ? QUIET : 0;
    add('end', a, top, b, lap - 0.1, SL | SR | q | DRY, 0.6);
    add('end', a, lap, b, bot, SL | SR | RL, 0.6);
  }
  //
  const c0 = L.cabFront,
    c1 = L.cabBack;
  add('cab', c0 + 0.08, -2.66, c1 - 0.56, -1.78, RT | RB | RL | RR | QUIET | DRY, 0.3);
  const cb = [c0 + 0.08, c0 + 0.8, c0 + 1.6, c1];
  for (let i = 0; i < 3; i++) add('cab', cb[i], -3.94, cb[i + 1], -3.66, RB | SL | SR | DRY);
  //
  const h = L.cylLen / 2 - 0.12;
  add('cyl', -h, -0.8, h, 0.12, FINE | SB | RB);
  add('cyl', -h, 0.12, h, 0.8, FINE | ST);
  return P;
}

/*                                                                         */
export function build() {
  const P = layout(),
    reg = {};
  let n = 0;
  for (const k in REG) {
    const [x0, y0, x1, y1] = REG[k].map(snap),
      w = Math.round((x1 - x0) / CELL),
      h = Math.round((y1 - y0) / CELL);
    reg[k] = { x0, y0, w, h, at: n };
    n += w * h;
  }
  const D = new Float32Array(n * 8);
  for (const k in REG) {
    const R = reg[k];
    for (const p of P[k]) {
      const i0 = Math.max(0, Math.round((p.r[0] - R.x0) / CELL)),
        i1 = Math.min(R.w, Math.round((p.r[2] - R.x0) / CELL));
      const j0 = Math.max(0, Math.round((p.r[1] - R.y0) / CELL)),
        j1 = Math.min(R.h, Math.round((p.r[3] - R.y0) / CELL));
      const v = [...p.r, p.e, p.tone, p.gloss, p.id];
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) D.set(v, (R.at + j * R.w + i) * 8);
    }
  }
  return { D, reg };
}
