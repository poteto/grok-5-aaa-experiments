import { rng, clamp, sat, mix, ss, vnoise3 } from './gen/util.js';

export const CRISP = true;

export const CARVE = {
  pine: { n: 5, pull: 0.08, tall: 0.7, cut: 0, notch: 0, shoot: 0, vary: 0.3, tone: 0.05, cn: 0.5 },
  spruce: { n: 4, pull: 0.04, tall: 0.7, cut: 0, notch: 0, shoot: 0, vary: 0.2, tone: 0.03, cn: 0.3 },
  birch: { n: 6, pull: 0.14, tall: 1.7, cut: 0.06, notch: 0.14, shoot: 0.2, vary: 0.45, tone: 0.1, cn: 0.7 },
  aspen: { n: 7, pull: 0.14, tall: 1.3, cut: 0.06, notch: 0.14, shoot: 0.2, vary: 0.45, tone: 0.1, cn: 0.7 },
  alder: { n: 4, pull: 0.12, tall: 1.0, cut: 0.04, notch: 0.14, shoot: 0.15, vary: 0.5, tone: 0.08, cn: 0.6 },
  rowan: { n: 5, pull: 0.12, tall: 1.3, cut: 0.05, notch: 0.14, shoot: 0.2, vary: 0.45, tone: 0.1, cn: 0.6 },
  willow: { n: 4, pull: 0.1, tall: 1.4, cut: 0.04, notch: 0.12, shoot: 0.15, vary: 0.45, tone: 0.08, cn: 0.5 },
};

export function carve(list, K, seed) {
  const n = list.length;
  if (n < 60 || !K) return list;
  const R = rng(seed * 7919 + 101),
    ns = R.i(1, 999);
  let cx = 0,
    cz = 0,
    lo = 1e9,
    hi = -1e9;
  for (const e of list) {
    cx += e.p[0];
    cz += e.p[2];
    lo = Math.min(lo, e.p[1]);
    hi = Math.max(hi, e.p[1]);
  }
  cx /= n;
  cz /= n;
  const ys = list.map((e) => e.p[1]).sort((a, b) => a - b);
  lo = ys[Math.floor(n * 0.03)];
  const ds = list.map((e) => Math.hypot(e.p[0] - cx, e.p[2] - cz)).sort((a, b) => a - b),
    rad = Math.max(0.6, ds[Math.floor(n * 0.92)]);
  const ch = Math.max(1, hi - lo);
  const size = clamp(Math.sqrt((rad * ch) / 14), 0.45, 1.4),
    own = K.own ?? R.r(0.6, 1.3);
  const pull = K.pull * own * mix(0.6, 1, ss(0.45, 0.9, size)),
    tall = K.tall || 1;
  const nl = clamp(Math.round(K.n * size * R.r(0.8, 1.25)), 2, 12);
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + ((a[1] - b[1]) / tall) ** 2 + (a[2] - b[2]) ** 2;
  const C = [list[Math.floor(R() * n)].p.slice()],
    md = new Float32Array(n).fill(1e9);
  while (C.length < nl) {
    const c = C[C.length - 1];
    let bi = 0,
      bd = -1;
    for (let i = 0; i < n; i++) {
      const d = d2(list[i].p, c);
      if (d < md[i]) md[i] = d;
      const w = md[i] * (0.6 + 0.8 * ((i * 0.618) % 1));
      if (w > bd) {
        bd = w;
        bi = i;
      }
    }
    C.push(list[bi].p.slice());
  }
  const wt = C.map(() => 1 + (R() * 2 - 1) * K.vary);
  const own_ = new Int32Array(n);
  for (let it = 0; it < 4; it++) {
    const S = C.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      let b = 0,
        bd = 1e9;
      for (let k = 0; k < nl; k++) {
        const d = d2(list[i].p, C[k]) / wt[k];
        if (d < bd) {
          bd = d;
          b = k;
        }
      }
      own_[i] = b;
      const s = S[b],
        p = list[i].p;
      s[0] += p[0];
      s[1] += p[1];
      s[2] += p[2];
      s[3]++;
    }
    for (let k = 0; k < nl; k++) if (S[k][3]) C[k] = [S[k][0] / S[k][3], S[k][1] / S[k][3], S[k][2] / S[k][3]];
  }
  const L = C.map((c) => {
    const u = sat((c[1] - lo) / ch),
      out = Math.hypot(c[0] - cx, c[2] - cz) / rad;
    const gone = R() < K.cut * mix(0.7, 1.3, u) && !(u > 0.8 && out < 0.4);
    const ox = c[0] - cx,
      oz = c[2] - cz,
      ol = Math.hypot(ox, oz) || 1;
    const sh = [0, 1].map(() => {
      const a = Math.atan2(oz, ox) + R.g() * 0.9,
        e = R.r(0.2, 1.3);
      return [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), R.r(0.5, 1.3)];
    });
    return {
      c,
      u,
      out,
      gone,
      sh,
      push: [ox / ol, 0, oz / ol],
      k: 1 - pull * (1 + (R() * 2 - 1) * K.vary),
      tone: R.g() * (K.tone || 0),
      r: 0,
      n: 0,
    };
  });
  for (let i = 0; i < n; i++) {
    L[own_[i]].r += Math.sqrt(d2(list[i].p, L[own_[i]].c));
    L[own_[i]].n++;
  }
  for (const l of L) l.r = Math.max(0.2, (l.r / Math.max(1, l.n)) * 1.4);
  const N = [];
  if (K.notch > 0 && size > 0.6)
    for (let a = 0; a < 2; a++) {
      const ax = (a * Math.PI) / 2 + R.g() * 0.25,
        cnt = rad > 2.6 ? 2 : 1 + (R() < 0.5 ? 1 : 0);
      for (let i = 0; i < cnt; i++)
        N.push({
          ca: Math.cos(ax),
          sa: Math.sin(ax),
          off: cx * Math.cos(ax) + cz * Math.sin(ax) + (((i + 0.5) / cnt) * 2 - 1 + R.g() * 0.3) * rad * 0.6,
          y: hi - ch * K.notch * own * R.r(0.7, 1.3),
          w: R.r(0.35, 0.55),
          sl: R.g() * 0.2,
        });
    }
  const holes = (K.holes || []).slice();
  for (let i = 0; i < (K.nholes || 0); i++) {
    const ax = ((i % 2) * Math.PI) / 2 + R.g() * 0.3;
    holes.push([
      ax,
      cx * Math.cos(ax) + cz * Math.sin(ax) + R.r(-0.6, 0.6) * rad,
      lo + ch * R.r(0.35, 0.75),
      clamp(rad * 0.2, 0.3, 0.6) * R.r(0.8, 1.2),
    ]);
  }
  const out = [],
    lim = K.reach ?? 0.5,
    cnK = K.cn ?? 0.7;
  for (let i = 0; i < n; i++) {
    const e = list[i],
      l = L[own_[i]];
    let dx = e.p[0] - l.c[0],
      dy = e.p[1] - l.c[1],
      dz = e.p[2] - l.c[2];
    const dl = Math.hypot(dx, dy, dz) || 1e-3;
    if (l.gone && dl > l.r * (K.left ?? 0.6)) continue;
    const nz =
      1 + (vnoise3((dx / dl) * 1.5 + own_[i] * 3.1, (dy / dl) * 1.5 + 5, (dz / dl) * 1.5 + 5, ns) - 0.5) * pull * 1.5;
    const k = l.k * nz;
    if (K.taper && dy > 0) {
      const tp = 1 - K.taper * sat(dy / (l.r * tall));
      dx *= tp;
      dz *= tp;
    }
    const o = l.r * pull * 0.6 * sat(l.out);
    let p = [l.c[0] + dx * k + l.push[0] * o, l.c[1] + dy * k + (l.u - 0.5) * o, l.c[2] + dz * k + l.push[2] * o];
    let s = e.s * (1 + pull * 0.3);
    if (K.shoot)
      for (const q of l.sh) {
        const al = (dx * q[0] + dy * q[1] + dz * q[2]) / dl;
        if (al > 0.85) {
          const w = ss(0.85, 1, al) * K.shoot * q[3] * sat(dl / l.r + 0.3);
          p = [p[0] + q[0] * w, p[1] + q[1] * w, p[2] + q[2] * w];
        }
      }
    const mx = p[0] - e.p[0],
      my = p[1] - e.p[1],
      mz = p[2] - e.p[2],
      ml = Math.hypot(mx, my, mz);
    if (ml > lim) p = [e.p[0] + (mx / ml) * lim, e.p[1] + (my / ml) * lim, e.p[2] + (mz / ml) * lim];
    let cut = false;
    for (const q of N) {
      const up = p[1] - q.y;
      if (up > 0 && Math.abs(p[0] * q.ca + p[2] * q.sa - q.off - q.sl * up) < q.w * up + 0.08) {
        cut = true;
        break;
      }
    }
    if (!cut)
      for (const [ax, off, y, r, sq = 1] of holes) {
        const a = p[0] * Math.cos(ax) + p[2] * Math.sin(ax) - off;
        if (
          Math.hypot(a, (p[1] - y) / sq) <
          r * (0.75 + 0.5 * vnoise3(p[0] * 2.5 + 20, p[1] * 2.5 + 20, p[2] * 2.5 + 20, ns))
        ) {
          cut = true;
          break;
        }
      }
    if (cut) continue;
    p[1] = Math.min(Math.max(p[1], Math.min(e.p[1], lo)), hi + 0.1);
    const g = (s / e.s) ** 2;
    out.push({
      ...e,
      p,
      s,
      sil: e.sil * g,
      area: e.area * g,
      tone: sat(e.tone + l.tone + (dy / dl) * 0.04),
      cn: [(dx / dl) * cnK, (dy / dl + 0.15) * cnK, (dz / dl) * cnK],
    });
  }
  return out.length > n * 0.4 ? out : list;
}

export function air(list, K, seed) {
  const R = rng(seed * 331 + 7),
    ns = R.i(1, 999),
    f = 1 / (K.cell || 0.5),
    ax = K.axis || 0,
    ca = Math.cos(ax),
    sa = Math.sin(ax);
  const v = list.map((e) => {
    const a = e.p[0] * ca + e.p[2] * sa,
      b = -e.p[0] * sa + e.p[2] * ca;
    return vnoise3(a * f + 30, e.p[1] * f * (K.flat || 1.3) + 30, b * f * (K.deep ?? 0.25) + 30, ns);
  });
  const sorted = Float32Array.from(v).sort(),
    thr = sorted[Math.floor(list.length * (K.gap ?? 0.15))];
  const cs = 0.3,
    G = new Map(),
    ck = (i, j) => (i + 200) * 1000 + j;
  const cellOf = (e) => [Math.floor((e.p[0] * ca + e.p[2] * sa) / cs), Math.floor(e.p[1] / cs)];
  for (const e of list) {
    const k = ck(...cellOf(e));
    G.set(k, (G.get(k) || 0) + 1);
  }
  const inside = (e) => {
    const [i, j] = cellOf(e);
    for (const [a, b] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      if (!(G.get(ck(i + a, j + b)) || G.get(ck(i + 2 * a, j + 2 * b)))) return false;
    return true;
  };
  const out = [];
  list.forEach((e, i) => {
    if (v[i] < thr && R() > (K.left ?? 0.1) && (K.edge || inside(e))) return;
    const s = e.s * (K.grow ?? 1),
      g = (s / e.s) ** 2;
    out.push({ ...e, s, sil: e.sil * g, area: e.area * g });
  });
  return out;
}

export function prune(B, before, after, cb, reach = 0.45) {
  const grid = (list) => {
    const G = new Set();
    for (const e of list)
      G.add(key(Math.floor(e.p[0] / reach), Math.floor(e.p[1] / reach), Math.floor(e.p[2] / reach)));
    return G;
  };
  const key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512);
  const G0 = grid(before),
    G1 = grid(after);
  const near = (G, x, y, z) => {
    const i = Math.floor(x / reach),
      j = Math.floor(y / reach),
      k = Math.floor(z / reach);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (G.has(key(i + a, j + b, k + c))) return true;
    return false;
  };
  const out = B.slice(),
    hold = new Float32Array(B.length).fill(-1);
  for (let bi = B.length - 1; bi >= 0; bi--) {
    const b = B[bi],
      f = b.pts,
      n = f.length / 4;
    if (n < 2 || b.root) continue;
    let end = n - 1;
    if (!(b.dead > 0.5)) {
      while (end > hold[bi] && end >= 0) {
        const o = end * 4,
          x = f[o],
          y = f[o + 1],
          z = f[o + 2];
        if (y < cb || (b.order === 0 && f[o + 3] > 0.04) || near(G1, x, y, z) || !near(G0, x, y, z)) break;
        end--;
      }
      if (end < n - 1) {
        if (end < 1) {
          if (b.parent >= 0) {
            out[bi] = { ...b, pts: f.slice(0, 4) };
            continue;
          }
          end = 1;
        }
        const g = f.slice(0, (end + 1) * 4);
        g[end * 4 + 3] *= 0.5;
        out[bi] = { ...b, pts: g };
      }
    }
    if (b.parent >= 0) {
      const q = B[b.parent].pts;
      let best = 0,
        bd = 1e9;
      for (let i = 0; i < q.length / 4; i++) {
        const d = (q[i * 4] - f[0]) ** 2 + (q[i * 4 + 1] - f[1]) ** 2 + (q[i * 4 + 2] - f[2]) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      hold[b.parent] = Math.max(hold[b.parent], Math.min(q.length / 4 - 1, best + 1));
    }
  }
  return out;
}
