const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const SINK = {
  want: 0.135,
  least: 0.012,
  most: 0.022,
  stand: 0.008,
  hole: 0.09,
  holeMost: 0.03,
  rise: 0.06,
  fall: 0.16,
  taper: 0.6,
  swell: 0.018,
};

export const swellFor = (lift, K = SINK) => K.swell * clamp(1 - (lift - 0.04) / 0.03, 0, 1.4);
export const bedFor = (lift, K = SINK) => 1 - K.taper * clamp((lift - 0.04) / 0.03, 0, 1);

export function planSink(table, at, offset, M, Z, K = SINK, rise = () => 0, share = () => 1) {
  const L = [[], [], [], []];
  for (const [g, t0, t1, x, z] of table) {
    if (g < 0 || g > 3 || t1 < 0 || t0 > at.end || t1 - t0 < 0.05) continue;
    const post = t0 > M.push + 0.3 && t0 < M.leave;
    const on = post ? Math.max(t0, M.clear - 0.3) : t0,
      off = Math.min(t1, at.end);
    if (off - on < 0.05) continue;
    const tm = on + Math.min(0.5, (off - on) / 2),
      q = at(g, tm, []);
    if (!(q[4] > -0.02) || q[4] > 0.4) continue;
    let s = 0;
    for (let i = 0; i < 8; i++) {
      const a = i * 0.7854;
      s += offset(q[0] + Math.cos(a) * 0.05, q[1] + Math.sin(a) * 0.05, tm);
    }
    const around = s / 8,
      sunk = q[4] + around + rise(q[0], q[1]);
    const inHole = Math.hypot(q[0] - Z[0], q[1] - Z[1]) < Z[2] && around < -0.03;
    const more = t0 < M.push && t0 > M.gather - 3.5 ? K.stand * ss(0.8, 1.5, t1 - t0) : 0;
    const h = inHole ? clamp(K.hole - sunk, K.least, K.holeMost) : clamp(K.want - sunk, K.least, K.most + more);
    L[g].push({ on, off, h: inHole ? h : h * share(q[0], q[1]), sunk, x: q[0], z: q[1], inHole });
  }
  return L;
}

export function sinkAt(L, at, t, gain, K = SINK) {
  const out = [];
  for (let g = 0; g < 4; g++) {
    let best = null,
      w = 0;
    for (const s of L[g]) {
      if (t < s.on - 0.03 || t > s.off + K.fall) continue;
      const v = ss(s.on - 0.03, s.on + K.rise, t) * (1 - ss(s.off, s.off + K.fall, t));
      if (v * s.h > w) {
        w = v * s.h;
        best = s;
      }
    }
    if (!best || gain <= 0) {
      out.push([0, 0, 0, 0]);
      continue;
    }
    const q = at(g, clamp(t, best.on, best.off), []);
    out.push([q[0], q[1], w * gain, best.inHole ? 1 : 0]);
  }
  return out;
}
