import { rng } from '../geo.js';
import { FORE } from './fore.js';
import { sampleViews, prepare, makeGuard, proj, underAt } from './fore-sight.js';
import { growClump } from './brush-grow.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  lerp = (a, b, t) => a + (b - a) * t;
const PAL = [
  [0.26, 0.23, 0.195],
  [0.2, 0.175, 0.15],
  [0.29, 0.27, 0.24],
  [0.23, 0.195, 0.155],
  [0.17, 0.155, 0.14],
];

export function regrow(env) {
  const set = env.fore?.[0];
  if (!set) return;
  const H = env.H,
    K = set.K || FORE,
    S = sampleViews(env),
    V = prepare(S.views, H, K);
  if (!V.length) return;
  const G = makeGuard(V, S, H, K, env.trees, env.logs);
  const cols = set.F.placed.filter((p) => p.kind === 'grass');
  const tight = Math.min(...V.map((v) => v.tw)),
    heldV = V.filter((v) => v.tw < tight * 1.05),
    hv = heldV[Math.floor(heldV.length * 0.3)];
  const kind = new Map();
  for (const p of cols) {
    const L = V.filter((v) => v.id === p.shot);
    if (!L.length) continue;
    if (p.cap <= 0.25 && L.filter((v) => proj(v, p.x, H(p.x, p.z), p.z)[2] < v.z - 0.5).length > L.length / 2)
      kind.set(p, 'front');
    else if (p.shot === hv.id) kind.set(p, cols.find((q) => q.shot === p.shot) === p ? 'main' : 'minor');
  }
  const src = set.F.grass,
    D = src.data,
    keep = new Float32Array(src.count * 16),
    cut = new Float32Array(src.count * 16);
  let nk = 0,
    nc = 0;
  const used = new Map();
  for (let i = 0; i < src.count;) {
    let j = i + 1;
    while (j < src.count && D[j * 16 + 14] === D[i * 16 + 14]) j++;
    const x = D[i * 16],
      z = D[i * 16 + 2];
    let best = null,
      bd = 1e9;
    for (const p of cols) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    if (kind.has(best)) {
      cut.set(D.subarray(i * 16, j * 16), nc * 16);
      nc += j - i;
      used.set(best, (used.get(best) || 0) + j - i);
    } else {
      keep.set(D.subarray(i * 16, j * 16), nk * 16);
      nk += j - i;
    }
    i = j;
  }
  const out = env.sink(8000),
    R = rng(6203),
    pick = (a) => a[(R() * a.length) | 0];
  const crosses = (x, y, z) =>
    V.some((v) => {
      const [X, Y, d] = proj(v, x, y, z);
      return (
        d > 0.3 && d < v.zn && X > v.x0 && X < v.x1 && Y > underAt(v, X, X) + (0.02 + (v.pass ? K.passing : 0)) / v.z
      );
    });
  const stem = (x, z, h, az, form, c, k, free) => {
    const cap = free || G.room(x, z);
    if (cap < 0.04 || (!free && G.inLane(x, z, 0.03))) return false;
    let th,
      dr,
      len = h;
    if (form === 0) {
      th = R.range(0.08, 0.45);
      dr = R.range(0.25, 0.8);
      len *= 1.1;
    } else if (form === 1) {
      th = R.range(0.35, 0.8);
      dr = R.range(1.1, 1.9);
      len *= 1.6;
    } else if (form === 2) {
      th = R.range(0.85, 1.2);
      dr = R.range(0.4, 0.8);
      len *= 1.9;
    } else {
      th = R.range(0.1, 0.4);
      dr = 0.3;
      len *= 1.5;
    }
    const rise = form === 3 ? 0.6 : Math.max(0.3, Math.cos(Math.min(1.3, th + dr * 0.45)));
    len = Math.min(len, Math.min(cap, h) / rise);
    const n = 6,
      st = len / n,
      rad = R.range(0.0015, 0.0027) * (free ? 1.5 : 1),
      tw = R.gauss() * 0.1,
      g = H(x, z),
      seg = [];
    let y = g - 0.02,
      r = rad;
    for (let i = 0; i < n; i++) {
      const t = i / n,
        nx = x + Math.cos(az) * Math.sin(th) * st,
        nz = z + Math.sin(az) * Math.sin(th) * st;
      const ny = clamp(y + Math.cos(th) * st, g - 0.005, g + cap),
        r1 = rad * (1 - (0.8 * (i + 1)) / n);
      if (i > 2 && crosses(nx, ny, nz)) return false;
      seg.push([x, y, z, nx, ny, nz, r, r1, t]);
      x = nx;
      y = ny;
      z = nz;
      r = r1;
      az += tw;
      th = Math.min(2.3, th + (dr / n) * (0.4 + 1.2 * t));
      if (form === 3 && i === 2) {
        th += R.range(1.0, 1.6);
        az += R.gauss() * 0.5;
      }
    }
    out.plant();
    for (const [a, b, cc, d, e, f, ra, rb, t] of seg)
      out.put(a, b, cc, d, e, f, ra, rb, c, k * (0.75 + 0.35 * t), lerp(0.6, 1, t), 0, form === 2 ? 0 : 0.006 * t * t);
    return true;
  };
  const shoots = (x, z, h, sp, budget, stems, free) => {
    const cap = free || G.room(x, z, K.tall);
    if (cap < 0.1) return;
    const B = growClump(R, { sp, h: Math.min(h, cap), stems, budget, seg: 0.06, depth: 2, girthK: 1.1 }),
      g = H(x, z);
    out.plant();
    for (const b of B.out)
      for (let i = 0; i < b.n; i++) {
        const Q = b.p,
          a = i * 4,
          c = a + 4,
          t = (i + 0.5) / b.n,
          col = [0, 1, 2].map((q) => lerp(b.c0[q], b.c1[q], t));
        if (Q[c + 1] > cap * 1.1 || crosses(x + Q[c], g + Q[c + 1], z + Q[c + 2])) break;
        out.put(
          x + Q[a],
          g + Q[a + 1],
          z + Q[a + 2],
          x + Q[c],
          g + Q[c + 1],
          z + Q[c + 2],
          Q[a + 3],
          Q[c + 3],
          col,
          0.95,
          0.85,
          1,
          0.002 * t,
        );
      }
  };
  const stand = (v, px, pz, knots, budget, mix) => {
    const across = Math.atan2(v.r[2], v.r[0]),
      total = knots.reduce((a, q) => a + q[2], 0);
    for (const [o, e, w, sp, hh] of knots) {
      const cx = px + v.r[0] * o + v.hx * e,
        cz = pz + v.r[2] * o + v.hz * e;
      const stop = out.count + (budget * w) / total,
        lean = across + (R() < 0.6 ? 0 : Math.PI) + R.gauss() * 0.7,
        base = pick(PAL);
      for (let tries = 0; out.count < stop && tries < 900; tries++) {
        const stray = R() < 0.15 ? 2.3 : 1,
          a = R.gauss() * stray,
          b = R.gauss() * stray,
          core = Math.exp(-(a * a + b * b) * 0.5);
        const x = cx + v.r[0] * a * sp + v.hx * b * sp * 2.5,
          z = cz + v.r[2] * a * sp + v.hz * b * sp * 2.5;
        const u = R(),
          form = u < mix[0] ? 0 : u < mix[0] + mix[1] ? 1 : u < mix[0] + mix[1] + mix[2] ? 2 : 3;
        const h = hh * (0.3 + 0.85 * R() ** 1.5) * (0.55 + 0.45 * core);
        stem(
          x,
          z,
          h,
          R() < 0.55 ? lean + R.gauss() * 0.6 : R() * 6.28,
          form,
          R() < 0.45 ? base : pick(PAL),
          R.range(0.6, 1.2),
        );
      }
    }
  };
  for (const [p, kd] of kind) {
    const L = V.filter((v) => v.id === p.shot),
      v = L[Math.floor(L.length * (kd === 'front' ? 0.6 : 0.3))];
    const s = proj(v, p.x, H(p.x, p.z), p.z)[0] > 0 ? 1 : -1,
      n = used.get(p) || 600;
    if (kd === 'front') continue;
    if (kd === 'main') {
      shoots(p.x + v.r[0] * 0.1 * s + v.hx * 0.5, p.z + v.r[2] * 0.1 * s + v.hz * 0.5, 0.4, 'hazel', 120, 2);
      stand(
        v,
        p.x,
        p.z,
        [
          [0.05 * s, 0.1, 1, 0.13, 0.34],
          [0.22 * s, 1.1, 0.6, 0.12, 0.3],
          [0.12 * s, 2.3, 0.4, 0.14, 0.32],
          [-0.18 * s, -0.3, 0.2, 0.08, 0.14],
        ],
        clamp(n * 0.8, 1500, 2600),
        [0.35, 0.35, 0.2],
      );
    } else
      stand(
        v,
        p.x,
        p.z,
        [
          [0.1 * s, 0.6, 1, 0.12, 0.16],
          [0.0, 1.8, 0.5, 0.1, 0.2],
        ],
        260,
        [0.3, 0.4, 0.2],
      );
  }
  const f = env.world?.wholeStool || env.wholeStool;
  if (f) {
    const at = (o, e) => [f.x + hv.r[0] * o + hv.hx * e, f.z + hv.r[2] * o + hv.hz * e];
    for (let i = 0; i < 160; i++) {
      const [x, z] = at(R.gauss() * 0.17 - 0.02, -0.3 - Math.abs(R.gauss()) * 0.2),
        u = R();
      stem(
        x,
        z,
        0.2 + 0.38 * R() ** 1.3,
        R() * 6.28,
        u < 0.45 ? 0 : u < 0.85 ? 1 : 3,
        pick(PAL),
        R.range(1.1, 1.7),
        0.6,
      );
    }
  }
  const W = set.F.wood,
    wd = W.data,
    wk = new Float32Array(W.count * 16),
    wc = new Float32Array(W.count * 16);
  let nwk = 0,
    nwc = 0;
  for (let i = 0; i < W.count;) {
    let j = i + 1;
    while (j < W.count && wd[j * 16 + 14] === wd[i * 16 + 14]) j++;
    const gone = V.some((v) => {
      const [X, , d] = proj(v, wd[i * 16], wd[i * 16 + 1], wd[i * 16 + 2]);
      return d > 0.5 && d < v.z && Math.abs(X) < v.tw * 1.4;
    });
    if (gone) {
      wc.set(wd.subarray(i * 16, j * 16), nwc * 16);
      nwc += j - i;
    } else {
      wk.set(wd.subarray(i * 16, j * 16), nwk * 16);
      nwk += j - i;
    }
    i = j;
  }
  set.F.wood = { ...W, data: wk.slice(0, nwk * 16), count: nwk };
  console.log('[whole] twigs cut', nwc);
  console.log('[whole] regrew', JSON.stringify([...kind].map(([p, k]) => [k, p.x, p.z])), 'cut', nc, 'new', out.count);
  env.wholeGrass = {
    old: { data: cut.slice(0, nc * 16), count: nc },
    neu: { data: out.data().slice(), count: out.count },
    look: K.look,
    wood: { data: wc.slice(0, nwc * 16), count: nwc },
    woodLook: K.woodLook,
  };
  set.F.grass = { ...src, data: keep.slice(0, nk * 16), count: nk };
}

export function muteRed(g, env) {
  const S = sampleViews(env),
    V = prepare(S.views, env.H, FORE);
  if (!V.length) return g;
  const tight = Math.min(...V.map((v) => v.tw)),
    held = V.filter((v) => v.tw < tight * 1.05),
    vs = [held[0], held[held.length - 1]];
  const D = g.data;
  for (let i = 0; i < g.count; i++) {
    const o = i * 16;
    if (D[o + 12] !== 1 || D[o + 8] < D[o + 9] * 1.25) continue;
    let w = 0;
    for (const v of vs) {
      const [X, , d] = proj(v, D[o], D[o + 1], D[o + 2]),
        u = X / v.tw,
        b = d - v.z;
      if (b > 2 && b < 26 && u < -0.45 && u > -1.6) w = Math.max(w, clamp((-0.45 - u) / 0.2, 0, 1));
    }
    if (!w) continue;
    const l = 0.3 * D[o + 8] + 0.6 * D[o + 9] + 0.1 * D[o + 10],
      k = 0.75 * w;
    D[o + 8] = lerp(D[o + 8], l * 1.12, k);
    D[o + 9] = lerp(D[o + 9], l * 0.97, k);
    D[o + 10] = lerp(D[o + 10], l * 0.86, k);
  }
  return g;
}
