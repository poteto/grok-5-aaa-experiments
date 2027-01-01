import { rng } from '../../../engine/math.js';

const BW = 512,
  BH = 1024,
  N = BW * BH;
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const idx = (x, y) => (y & (BH - 1)) * BW + (x & (BW - 1));

const HABITS = [
  {
    lent: 1500,
    len: 0.8,
    lv: 0.45,
    bars: 7,
    scars: 7,
    eyes: 5,
    swarm: 4,
    peel: 5,
    mottle: 0.25,
    fiss: 0.2,
    zone: 2,
    cover: 0.03,
  },
  {
    lent: 2600,
    len: 1.5,
    lv: 0.55,
    bars: 14,
    scars: 6,
    eyes: 2,
    swarm: 6,
    peel: 4,
    mottle: 0.3,
    fiss: 0.1,
    zone: 3,
    cover: 0.05,
  },
  {
    lent: 1300,
    len: 1.0,
    lv: 0.4,
    bars: 6,
    scars: 10,
    eyes: 9,
    swarm: 5,
    peel: 9,
    mottle: 0.4,
    fiss: 0.5,
    zone: 2,
    cover: 0.045,
  },
  {
    lent: 2000,
    len: 1.2,
    lv: 0.5,
    bars: 10,
    scars: 13,
    eyes: 4,
    swarm: 11,
    peel: 12,
    mottle: 0.6,
    fiss: 0.7,
    zone: 3,
    cover: 0.068,
  },
  {
    lent: 1700,
    len: 1.1,
    lv: 0.45,
    bars: 8,
    scars: 9,
    eyes: 6,
    swarm: 7,
    peel: 16,
    mottle: 0.5,
    fiss: 0.4,
    zone: 3,
    cover: 0.048,
  },
  {
    lent: 2200,
    len: 1.3,
    lv: 0.55,
    bars: 12,
    scars: 12,
    eyes: 6,
    swarm: 10,
    peel: 10,
    mottle: 0.7,
    fiss: 0.9,
    zone: 4,
    cover: 0.062,
  },
];

function field(R, w, h, out = new Float32Array(N), amp = 1) {
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = R();
  const xi = new Int32Array(BW),
    xj = new Int32Array(BW),
    xu = new Float32Array(BW);
  for (let x = 0; x < BW; x++) {
    const f = (x / BW) * w,
      i = f | 0;
    let u = f - i;
    xi[x] = i;
    xj[x] = (i + 1) % w;
    xu[x] = u * u * (3 - 2 * u);
  }
  for (let y = 0, o = 0; y < BH; y++) {
    const f = (y / BH) * h,
      j = f | 0;
    let v = f - j;
    v = v * v * (3 - 2 * v);
    const a = j * w,
      b = ((j + 1) % h) * w;
    for (let x = 0; x < BW; x++, o++) {
      const i = xi[x],
        k = xj[x],
        u = xu[x],
        p = g[a + i] + (g[a + k] - g[a + i]) * u,
        q = g[b + i] + (g[b + k] - g[b + i]) * u;
      out[o] += (p + (q - p) * v) * amp;
    }
  }
  return out;
}
let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  const R = rng(8081);
  const grain = field(R, 16, 128, undefined, 0.45);
  field(R, 48, 320, grain, 0.35);
  field(R, 128, 512, grain, 0.2);
  const iso = field(R, 32, 64, undefined, 0.4);
  field(R, 64, 128, iso, 0.35);
  field(R, 160, 320, iso, 0.25);
  const up = field(R, 64, 20, undefined, 0.6);
  field(R, 128, 48, up, 0.4);
  return (SHARED = { grain, iso, up });
}

export function repaint(k, old) {
  const H = HABITS[k],
    R = rng(4241 + k * 733),
    { grain, iso, up } = shared();
  const D = new Float32Array(N),
    A = new Float32Array(N),
    Uo = new Float32Array(N);
  const off = (k * 91733 + 4099) % N,
    off2 = (k * 51329 + 777) % N;
  const gr = (o) => grain[(o + off) & (N - 1)],
    is = (o) => iso[(o + off2) & (N - 1)];
  const low = field(R, 3, 6, undefined, 0.6);
  field(R, 6, 16, low, 0.4);
  const low2 = field(R, 4, 5, undefined, 0.55);
  field(R, 8, 24, low2, 0.45);
  const zones = [];
  for (let i = 0; i < H.zone; i++)
    zones.push({
      x: R() * BW,
      y: ((i + R.range(0.1, 0.9)) / H.zone) * BH,
      sx: R.range(70, 170),
      sy: R.range(35, 110),
      w: R.range(0.5, 1.5),
    });
  const zw = zones.reduce((s, z) => s + z.w, 0);
  const spot = (loose = 0.2) => {
    if (R() < loose) return [R() * BW, R() * BH];
    let t = R() * zw,
      z = zones[0];
    for (const q of zones) {
      t -= q.w;
      if (t <= 0) {
        z = q;
        break;
      }
    }
    return [z.x + R.gauss() * z.sx, z.y + R.gauss() * z.sy];
  };
  const put = (T, o, v) => {
    if (v > T[o]) T[o] = v;
  };
  function lent(T, cx, cy, hl, ht, val, slope, brk = 0.3) {
    const X0 = Math.round(cx),
      ph = R() * 9,
      fr = R.range(0.15, 0.5),
      bend = R.gauss() * hl * 0.03;
    for (let i = -Math.ceil(hl); i <= hl; i++) {
      const t = i / hl;
      if (t <= -1 || t >= 1) continue;
      const pr = Math.sqrt(1 - t * t),
        th = ht * (0.35 + 0.65 * pr),
        yc = cy + slope * i + bend * t * t;
      const gap = 1 - brk * sat(Math.sin(i * fr + ph) * 1.5 + 0.2);
      for (let y = Math.floor(yc - th - 1); y <= yc + th + 1; y++) {
        const c = sat(th + 0.5 - Math.abs(y - yc));
        if (c > 0) put(T, idx(X0 + i, y), c * val * gap * (0.5 + 0.5 * pr));
      }
    }
  }
  function scar(T, cx, cy, w, h, val, o = {}) {
    const tilt = o.tilt ?? R.gauss() * 0.1,
      droop = o.droop || 0,
      rag = o.rag ?? 0.9,
      soft = o.soft || 5,
      asym = R.range(0.6, 1.6),
      o0 = (R() * N) | 0,
      holey = o.holey ?? 0.5;
    const X0 = Math.round(cx),
      ext = Math.ceil(w * 1.7),
      top = o.top ?? R.range(0.7, 1.2);
    for (let i = -ext; i <= ext; i++) {
      const t = Math.abs(i < 0 ? i / (w / asym) : i / (w * asym));
      if (t > 1.3) continue;
      const yc = cy + tilt * i - droop * Math.abs(i);
      const hy = Math.ceil(h * 1.8);
      for (let y = Math.floor(yc - hy); y <= yc + hy; y++) {
        const d = y - yc,
          s = Math.abs(d) / (d > 0 ? h * top : h);
        const q = idx(X0 + i, y),
          p = (q + o0) & (N - 1),
          n = grain[p] * 0.65 + iso[p] * 0.35;
        const e = 1 - (t * t * 1.1 + s * s) + (n - 0.5) * rag * 2.2;
        if (e <= 0) continue;
        const inner = 1 - holey * sat((0.42 - iso[(p + 911) & (N - 1)]) * 6);
        put(T, q, sat(e * soft) * val * inner * (0.75 + 0.5 * n));
      }
    }
  }
  function swarm(cx, cy, w, h, n, val, th = 1) {
    const tilt = R.gauss() * 0.06;
    for (let i = 0; i < n; i++) {
      const dy = R.gauss() * h * 0.5,
        q = Math.max(0.2, 1 - Math.abs(dy) / (h * 1.4)),
        dx = R.gauss() * w * 0.4 * q;
      lent(
        D,
        cx + dx,
        cy + dy + dx * tilt,
        Math.max(2, w * (0.1 + 0.55 * R() * R()) * (0.5 + q)),
        th * (0.5 + 1.5 * R() * R()),
        val * R.range(0.4, 1.1),
        tilt + R.gauss() * 0.04,
        0.5,
      );
    }
  }
  for (let o = 0; o < N; o++) {
    const m = low[o] * 0.55 + gr(o) * 0.3 + is(o) * 0.15;
    A[o] = sat((m - 0.62 + H.mottle * 0.3) * 3.2) * (0.35 + 0.6 * H.mottle);
  }
  for (let i = 0; i < H.peel; i++) {
    const cx = Math.round(R() * BW),
      cy = R() * BH,
      w = R.range(40, 150),
      h = R.range(6, 30),
      val = R.range(0.35, 0.95),
      clean = R() < 0.4;
    let top = h * R.range(0.5, 1),
      bot = h * R.range(0.5, 1);
    const tilt = R.gauss() * 0.03,
      lip = R.range(0.15, 0.4);
    for (let x = -Math.round(w); x < w; x++) {
      top += (R() - 0.5) * 0.8 + (h - top) * 0.02;
      bot += (R() - 0.5) * 0.8 + (h - bot) * 0.02;
      if (R() < 0.04) top = Math.max(2, top + R.gauss() * h * 0.5);
      if (R() < 0.04) bot = Math.max(2, bot + R.gauss() * h * 0.5);
      const e = sat((1 - Math.abs(x) / w) * 4),
        yc = cy + tilt * x;
      for (let y = Math.floor(yc - bot * e); y <= yc + top * e; y++) {
        const o = idx(cx + x, y),
          n = gr(o);
        if (e < 1 && n * 1.2 < 1 - e) continue;
        A[o] = clean ? A[o] * 0.25 : Math.max(A[o], val * (0.55 + 0.8 * (n - 0.25)));
      }
      if (e > 0.6 && is(idx(cx + x, Math.round(yc))) > 0.45) {
        put(D, idx(cx + x, Math.round(yc - bot * e)), lip);
        put(D, idx(cx + x, Math.round(yc - bot * e) + 1), lip * 0.5);
      }
    }
  }
  for (let i = 0; i < H.lent; i++) {
    const x = R() * BW,
      y = R() * BH,
      d = sat((low2[idx(x | 0, y | 0)] - 0.35) * 3);
    if (R() > 0.15 + d) continue;
    const L = (3 + 22 * R() ** 2.5) * H.len;
    lent(D, x, y, L, 0.45 + R() * 0.6 + L * 0.025, H.lv * R.range(0.5, 1.4), R.gauss() * 0.03, R() * 0.7);
  }
  for (let i = 0; i < H.bars; i++) {
    const [x, y] = spot(0.25),
      w = (8 + 40 * R() ** 2) * H.len,
      h = 1.5 + 3.5 * R() ** 2;
    scar(D, x, y, w, h, R.range(0.55, 1.0), { tilt: R.gauss() * 0.04, rag: 0.6, holey: 0.6 });
    if (R() < 0.5)
      scar(D, x + R.gauss() * w, y + R.gauss() * 8, w * 0.5, h * 0.7, R.range(0.4, 0.8), { tilt: 0, rag: 0.6 });
  }
  for (let i = 0; i < H.swarm; i++) {
    const [x, y] = spot(0.15);
    const w = R.range(20, 60),
      h = R.range(6, 20);
    swarm(x, y, w, h, Math.round(w * h * 0.05) + 8, R.range(0.5, 0.9), 1.1);
  }
  for (let i = 0; i < H.scars; i++) {
    const [x, y] = spot(0.15),
      w = 10 + 22 * R() ** 1.5,
      h = Math.min(13, w * R.range(0.3, 0.6)),
      val = R.range(0.75, 1.1),
      tilt = R.gauss() * 0.15;
    scar(A, x, y, w * 1.8, h * 1.8, 0.8, { tilt, soft: 1.5, holey: 0.3 });
    scar(D, x, y, w, h, val, { tilt, rag: 1.1 });
    const nl = 1 + ((R() * 3) | 0);
    for (let j = 0; j < nl; j++)
      scar(
        D,
        x + R.gauss() * w * 0.7,
        y + R.gauss() * h * 0.7,
        w * R.range(0.4, 1.0),
        h * R.range(0.3, 0.7),
        val * R.range(0.6, 1),
        { tilt, rag: 1.1 },
      );
    swarm(x, y, w * 1.7, h * 1.3, 10, val * 0.7);
  }
  for (let i = 0; i < H.eyes; i++) {
    const [x, y] = spot(0.35),
      w = R.range(14, 30),
      dr = R.range(0.25, 0.5),
      val = R.range(0.8, 1.1),
      tilt = R.gauss() * 0.12;
    scar(A, x, y - 4, w * 1.5, w * 0.9, 0.7, { soft: 1.5, holey: 0.2 });
    scar(D, x, y + w * 0.15, w, R.range(3, 5.5), val * 0.9, { droop: dr, tilt, rag: 0.8 });
    scar(D, x + R.gauss() * 2, y - w * 0.3, w * R.range(0.3, 0.5), w * R.range(0.25, 0.4), val, {
      rag: 0.7,
      holey: 0.3,
    });
    swarm(x, y - w * 0.2, w * 1.2, w * 0.5, 8, 0.6);
  }
  const nf = Math.round(15 + 60 * H.fiss);
  for (let i = 0; i < nf; i++) {
    let x = R() * BW;
    const y0 = R() * BH,
      len = R.range(18, 60) * (0.7 + H.fiss * 0.5),
      wmax = R.range(4, 10),
      val = R.range(0.6, 1.1);
    let vx = 0;
    for (let j = 0; j < len; j++) {
      const t = (j / len) * 2 - 1;
      vx = vx * 0.9 + (R() - 0.5) * 0.5;
      x += vx;
      const y = Math.round(y0 + j),
        w = wmax * Math.pow(1 - t * t, 0.8) * (0.5 + is(idx(Math.round(x), y)));
      for (let q = -Math.ceil(w * 1.6); q <= w * 1.6; q++) {
        const e = 1 - Math.abs(q) / (w * 1.6 + 0.5);
        put(Uo, idx(Math.round(x) + q, y), val * sat(e * 1.4));
      }
    }
  }
  for (let i = 0; i < 800; i++) {
    const x = R() * BW,
      y = R() * BH;
    lent(Uo, x, y, 6 + 24 * R() ** 1.5, 2 + 5 * R() ** 2, R.range(0.35, 0.95), R.gauss() * 0.08, 0.4);
  }
  let sum = 0;
  for (let o = 0; o < N; o++) sum += sat(D[o]);
  const gain = Math.min(1.6, Math.max(0.6, H.cover / (sum / N)));
  const out = new Uint8Array(N * 4),
    G = new Float32Array(N);
  let gm = 0;
  for (let o = 0; o < N; o++) {
    const p = (o + off) & (N - 1),
      base =
        (low2[o] - 0.5) * 0.8 +
        (grain[p] - 0.5) * 0.5 * (1.2 - H.fiss) +
        (up[p] - 0.5) * 0.35 * H.fiss +
        (iso[p] - 0.5) * 0.3;
    G[o] = 0.3 + base + Uo[o] * 0.45 + D[o] * 0.3 + A[o] * 0.12;
    gm += G[o];
  }
  gm /= N;
  for (let o = 0; o < N; o++) {
    const p = (o + off2) & (N - 1);
    out[o * 4] = sat(D[o] * gain) * 255;
    out[o * 4 + 1] = sat(G[o] - gm + 0.4) * 255;
    out[o * 4 + 2] = sat(0.5 + (iso[p] - 0.5) * 1.8 + (up[p] - 0.5) * 0.8 - Uo[o] * 0.35) * 255;
    out[o * 4 + 3] = sat(A[o]) * 255;
  }
  return out;
}
