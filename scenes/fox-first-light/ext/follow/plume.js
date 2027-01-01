import { carry } from './carry.js';

export const PLUME = { gate: 0.1, cap: 1.0, facing: 0.5, gain: 1.0 };

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function peak(T, step) {
  const acc = new Float32Array(600);
  for (const q of T) {
    if (!q || !q.src || q.cls === 2) continue;
    const w = q.cls === 1 ? 3 : 1,
      e = Math.min(599, q.f0 + (q.P.length / 3 - 1) * step);
    for (let f = q.f0; f < e; f += 2) acc[f >> 1] += w;
  }
  let m = 0;
  for (const v of acc) m = Math.max(m, v);
  return m;
}

export function follow(B, S, live, opt = {}) {
  const K = { ...PLUME, ...opt };
  const R = carry(B, S, live, { ...opt, gate: K.gate });
  if (!R || !R.tracks) return R && { B: null, info: R.info };
  const T = R.tracks,
    info = R.info;
  const ref = [];
  for (let i = 0; i < B.N; i++) {
    const w = B.head[3 * i + 1],
      h = B.head[3 * i + 2];
    ref.push({ f0: w & 0xffff, cls: (h >>> 16) & 3, src: (h >>> 18) & 7, P: { length: 3 * (w >>> 16) } });
  }
  const p0 = peak(ref, B.step),
    p1 = peak(T, B.step);
  let keep = Math.min(1, (K.cap * p0) / Math.max(1, p1)) * K.gain;
  info.peak = +(p1 / Math.max(1, p0)).toFixed(2);
  const fc = new Map();
  const face = (t) => {
    if (!live.cam || !live.body) return 0;
    const k = Math.round(t * 10);
    let v = fc.get(k);
    if (v !== undefined) return v;
    const c = live.cam(live.t + k / 10),
      b = live.body(live.t + k / 10);
    v = 0;
    if (c && b?.com && b.fwd) {
      const dx = c[0] - b.com[0],
        dz = c[2] - b.com[2],
        l = Math.hypot(dx, dz) || 1;
      v = ss(0.45, 0.85, Math.abs((dx * b.fwd[0] + dz * b.fwd[2]) / l));
    }
    fc.set(k, v);
    return v;
  };
  const lo = [...B.lo],
    hi = B.lo.map((v, i) => v + B.ext[i]);
  const kept = [];
  let acc = 0.37,
    dropped = 0,
    fs = 0,
    fn = 0;
  for (let i = 0; i < T.length; i++) {
    const q = T[i];
    if (q.src) {
      const tf = B.t0 + q.f0 / B.hz,
        f = Math.max(face(tf), face(tf + 0.2));
      fs += f;
      fn++;
      acc += keep * (1 - (1 - K.facing) * f);
      if (acc < 1) {
        dropped++;
        continue;
      }
      acc -= 1;
      for (let j = 0; j < q.P.length; j++) {
        const a = j % 3;
        if (q.P[j] < lo[a]) lo[a] = q.P[j];
        if (q.P[j] > hi[a]) hi[a] = q.P[j];
      }
    }
    kept.push(i);
  }
  info.kept = +(1 - dropped / Math.max(1, fn)).toFixed(2);
  info.facing = +(fs / Math.max(1, fn)).toFixed(2);
  const ext = hi.map((v, i) => v - lo[i]);
  const set = new Set(kept);
  let total = 0;
  for (const i of kept) total += T[i].P.length / 3;
  const head = new Uint32Array(3 * kept.length),
    dx = new Uint16Array(total),
    dy = new Uint16Array(total),
    dz = new Uint16Array(total);
  const ranges = {},
    maxLen = [0, 0, 0];
  let n = 0,
    o = 0;
  const order = Object.keys(B.ranges).sort((a, b) => B.ranges[a][0] - B.ranges[b][0]);
  for (const c of order) {
    const [s, cnt] = B.ranges[c],
      ids = [];
    for (let i = s; i < s + cnt; i++) if (set.has(i)) ids.push(i);
    ids.sort((a, b) => T[a].f0 - T[b].f0 || a - b);
    ranges[c] = [n, ids.length];
    for (const i of ids) {
      const q = T[i],
        m = q.P.length / 3;
      head[3 * n] = o;
      head[3 * n + 1] = ((m << 16) | Math.min(65535, q.f0)) >>> 0;
      head[3 * n + 2] = B.head[3 * i + 2];
      n++;
      maxLen[c] = Math.max(maxLen[c], m * B.step);
      let px = 0,
        py = 0,
        pz = 0;
      for (let k = 0; k < m; k++, o++) {
        const x = Math.round(((q.P[3 * k] - lo[0]) / ext[0]) * 65535),
          y = Math.round(((q.P[3 * k + 1] - lo[1]) / ext[1]) * 65535),
          z = Math.round(((q.P[3 * k + 2] - lo[2]) / ext[2]) * 65535);
        dx[o] = (x - px) & 65535;
        dy[o] = (y - py) & 65535;
        dz[o] = (z - pz) & 65535;
        px = x;
        py = y;
        pz = z;
      }
    }
  }
  return { B: { ...B, N: n, total, head, dx, dy, dz, lo, ext, ranges, maxLen, ref: null }, info };
}
