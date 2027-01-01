import { AXIS, SURGE, SURGE_PERIOD as PER } from './surge.js';

const TAU = 2 * Math.PI,
  om = SURGE.om,
  ph0 = SURGE.waves[0].ph;

export function shape(o, M, SEG, T, cap, ease) {
  const amp = Array.from({ length: SEG }, (_, k) => {
    let re = 0,
      im = 0;
    for (let j = 0; j < M; j++) {
      const a = (j / M) * TAU;
      re += o[j * SEG + k] * Math.cos(a);
      im += o[j * SEG + k] * Math.sin(a);
    }
    return Math.hypot(re, im);
  });
  const top = Math.max(...amp) || 1,
    prof = amp.map((v, k) => (T.bend ? (k / (SEG - 1)) ** T.bend : v / top));
  const move = (s, d) => {
    let re = 0,
      im = 0;
    for (let i = 0; i < 40; i++) {
      const u = ((i + 0.5) / 40) * s,
        f = u * (SEG - 1),
        k = Math.min(SEG - 2, f | 0),
        w = prof[k] + (prof[k + 1] - prof[k]) * (f - k);
      re += w * Math.cos(om * d * u);
      im += w * Math.sin(om * d * u);
    }
    return Math.atan2(im, re) / om;
  };
  const d = T.trail / 0.7;
  const root = T.lag - move(1, d);
  for (let j = 0; j < M; j++)
    for (let k = 0; k < SEG; k++) {
      const a = om * ((j / M) * PER - root - (d * k) / (SEG - 1)) + ph0;
      o[j * SEG + k] = (cap * prof[k] * (Math.cos(a) + ease * Math.cos(3 * a))) / (1 + ease);
    }
}

export function fitOrg(N, org, want, over, SEG, own, each, most = Infinity, [g0, g1] = [0.15, 3]) {
  const a = org.nodeStart,
    b = a + org.nodeCount,
    child = new Uint8Array(b - a);
  for (let i = a; i < b; i++) if (N[i].parent >= a) child[N[i].parent - a] = 1;
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  let tips = [],
    H = 0,
    rootOf;
  for (let i = a; i < b; i++) {
    if (child[i - a] || N[i].parent < a || !N[i].gain) continue;
    const r = dist(N[i].p, org.pos);
    H = Math.max(H, r);
    tips.push({ i, r, root: -1, L: 0 });
  }
  if (!tips.length) return;
  if (own) tips = tips.filter((_, k) => k % Math.ceil(tips.length / 40) === 0);
  else if (each) {
    const root = (rootOf = []);
    for (let i = a; i < b; i++) root[i - a] = N[i].parent >= a ? root[N[i].parent - a] : i;
    for (const q of tips) q.tip = dist(N[q.i].p, N[root[q.i - a]].p);
  } else {
    tips = tips.filter((q) => q.r > 0.7 * H);
    tips = tips.filter((_, k) => k % Math.ceil(tips.length / 32) === 0);
  }
  const keep = new Set();
  for (const q of tips) {
    let i = q.i;
    q.L = own ? 0 : q.tip || H;
    while (i >= a) {
      keep.add(i);
      const p = N[i].parent;
      if (own && p >= a && q.root < 0) {
        if (N[i].cls === N[q.i].cls && (N[i].ds ?? N[i].s - N[p].s) > 0) q.L += dist(N[i].p, N[p].p);
        else q.root = i;
      }
      i = p;
    }
  }
  const ids = [...keep].sort((x, y) => x - y),
    at = new Map(ids.map((g, k) => [g, k])),
    S = new Float64Array(ids.length * 7);
  const lerp = (c, s) => {
    const g = Math.min(1, Math.max(0, s)) * (SEG - 1),
      k = Math.min(SEG - 2, g | 0);
    return c[k] + (c[k + 1] - c[k]) * (g - k);
  };
  const links = ids.map((g) => {
    const e = N[g],
      p = at.get(e.parent) ?? -1;
    if (p < 0) return null;
    const q = N[e.parent],
      x = e.p[0] - q.p[0],
      y = e.p[1] - q.p[1],
      z = e.p[2] - q.p[2],
      l = Math.hypot(x, y, z) || 1e-9,
      ds = e.ds ?? Math.max(e.s - q.s, 0),
      c = over(e);
    return {
      p: p * 7,
      x,
      y,
      z,
      l,
      d: c.map((h) => (ds > 0 ? (lerp(h, e.s) - lerp(h, e.s - ds)) * e.gain : 0)),
      fix: own && e.cls !== N[tips[0].i].cls,
    };
  });
  const solve = (h, G) => {
    links.forEach((L, k) => {
      const o = k * 7;
      if (!L) {
        const p = N[ids[k]].p;
        S[o] = p[0];
        S[o + 1] = p[1];
        S[o + 2] = p[2];
        S[o + 3] = S[o + 4] = S[o + 5] = 0;
        S[o + 6] = 1;
        return;
      }
      let qx = S[L.p + 3],
        qy = S[L.p + 4],
        qz = S[L.p + 5],
        qw = S[L.p + 6];
      const rot = (x, y, z) => {
        const tx = 2 * (qy * z - qz * y),
          ty = 2 * (qz * x - qx * z),
          tz = 2 * (qx * y - qy * x);
        return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx];
      };
      const [tx, ty, tz] = rot(L.x / L.l, L.y / L.l, L.z / L.l),
        d = L.d[h] * (L.fix ? 1 : G),
        dx = d * AXIS[0],
        dz = d * AXIS[1];
      const wx = ty * dz,
        wy = tz * dx - tx * dz,
        wz = -ty * dx,
        an = Math.hypot(wx, wy, wz);
      if (an > 1e-7) {
        const m = Math.min(an, 1.5) / 2,
          s = Math.sin(m) / an,
          x = wx * s,
          y = wy * s,
          z = wz * s,
          w = Math.cos(m);
        [qx, qy, qz, qw] = [
          w * qx + x * qw + y * qz - z * qy,
          w * qy - x * qz + y * qw + z * qx,
          w * qz + x * qy - y * qx + z * qw,
          w * qw - x * qx - y * qy - z * qz,
        ];
      }
      const v = rot(L.x, L.y, L.z);
      S[o] = S[L.p] + v[0];
      S[o + 1] = S[L.p + 1] + v[1];
      S[o + 2] = S[L.p + 2] + v[2];
      S[o + 3] = qx;
      S[o + 4] = qy;
      S[o + 5] = qz;
      S[o + 6] = qw;
    });
    return tips.map((q) => {
      const o = at.get(q.i) * 7,
        r = at.get(q.root) * 7;
      return q.root >= 0 ? [S[o] - S[r], S[o + 2] - S[r + 2]] : [S[o], S[o + 2]];
    });
  };
  const K = over(N[tips[0].i]).length;
  const all = (G) => {
    const A = Array.from({ length: K }, (_, h) => solve(h, G));
    return tips.map((q, k) => {
      let m = 0;
      for (let i = 0; i < K; i += 2) {
        const u = A[i][k],
          v = A[i + 1][k];
        m = Math.max(m, Math.hypot(u[0] - v[0], u[1] - v[1]));
      }
      return m;
    });
  };
  const med = (v) => [...v].sort((x, y) => x - y)[v.length >> 1],
    rel = (v) => med(v.map((m, k) => m / (tips[k].L || 1)));
  const lim = (g) => Math.min(g1, Math.max(g0, g)),
    aim = (L) => Math.min(want, most / (L || 1)),
    t1 = rel(all(1));
  if (t1 < 1e-4) return;
  if (!own) want = Math.min(want, Math.max(t1, (1.6 * Math.min(0.6 * H, 1) * (org.swayScale ?? 1)) / H));
  const L = med(tips.map((q) => q.L));
  let G = lim(aim(L) / t1);
  const v2 = all(G),
    G2 = G;
  G = lim(G * (aim(L) / (rel(v2) || 1)));
  if (each) {
    const per = new Map(tips.map((q, k) => [rootOf[q.i - a], lim(G2 * (aim(q.L) / (v2[k] / (q.L || 1) || 1)))]));
    for (let i = a; i < b; i++) N[i].gain *= per.get(rootOf[i - a]) ?? G;
    return;
  }
  for (let i = a; i < b; i++) if (!own || N[i].cls === N[tips[0].i].cls) N[i].gain *= G;
}

export function stemDelays(N, org, spread) {
  const a = org.nodeStart,
    b = a + org.nodeCount,
    root = new Int32Array(b - a),
    R = [],
    off = new Map();
  for (let i = a; i < b; i++) {
    if (N[i].parent >= a) root[i - a] = root[N[i].parent - a];
    else {
      root[i - a] = i;
      R.push([
        i,
        (0.35 * (N[i].p[0] * AXIS[0] + N[i].p[2] * AXIS[1] - along(org.pos))) / (org.radius || 1) +
          ((R.length * 0.618034 + 0.31) % 1),
      ]);
    }
  }
  R.sort((x, y) => x[1] - y[1]).forEach(([i], k) =>
    off.set(i, R.length > 1 ? spread * ((2 * k) / (R.length - 1) - 1) : 0),
  );
  return (i) => off.get(root[i - a]);
}
const along = (p) => p[0] * AXIS[0] + p[2] * AXIS[1];
