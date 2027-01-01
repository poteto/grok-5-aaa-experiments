import { clamp, mix, ss, rng, vn, fbm, xp, dir2, cells, hash, noiseTile, blur } from './util.js';
import { PART, legCross } from './body.js';
import { makeMech } from './mech.js';

export const GROUND = {
  cell: 0.005,
  depth: 0.075,
  depthVar: 0.15,
  width: 0.03,
  length: 0.038,
  wall: 0.03,
  mouth: 0.06,
  mouthD: 0.032,
  ragged: 1,
  drag: 0.08,
  dragD: 0.025,
  ridge: 0.2,
  merge: 0.085,
  spoil: 0.017,
  crumbs: 4,
  flanks: 0.7,
  spread: 1.0,
  collar: 0.012,
  seat: 0.008,
  drift: 0.016,
  lead: 2.5,
  reach: 9,
  join: 0,
  kid: 0.85,
  slumpK: 0.9,
  rimW: 1,
  dragK: 1,
  gap: 0.14,
  ridgeW: 0.6,
  colOut: 1,
  across: 1,
  alongK: 1,
  vary: 1,
  taper: 0.22,
  arc: 1,
  clumpy: 0,
  tidy: 0,
  pitDepth: 0.21,
  pitGrow: 0.045,
  pitSlope: 1.7,
  pitSpoil: 0.018,
  chunks: 40,
  pitR: 0.7,
  hug: 0.02,
  big: 1,
  lip: 0.03,
  soft: 0,
  heap: 0,
  chunkH: 1,
  round: 0,
  open: 0,
  light: 0,
  snug: 0,
  pile: 0,
  odd: 0,
  phys: 0,
  walk: 0,
  trot: 0,
  v2: 0,
  dMin: 0.035,
  dMax: 0.1,
  pairR: 0.15,
  pairJ: 0.4,
  split: 0.3,
  furrow: 1,
  tidyT: 12,
  faintK: 0.35,
  before: 3.5,
  after: 1.0,
  spoilMax: 0.024,
  tear: 0,
  jit: 0,
  mixK: 0,
  reg: 0,
  paw: 0,
  link: 0,
  rough: 0,
};

const pack = (h, c, l) =>
  ((Math.round(clamp(h, -1.5, 1.5) * 20000) & 0xffff) |
    (Math.round(clamp(c, 0, 1) * 255) << 16) |
    (Math.round(clamp(l, 0, 1) * 255) << 24)) >>>
  0;
const TAU = Math.PI * 2;

export function pickSteps(A, K) {
  const E = A.edit || { t0: 0, t1: A.duration },
    S = A.steps.filter((s) => s.t0 < A.duration);
  const cum = new Map();
  {
    let L = 0,
      last = null;
    for (const s of S) {
      const e = A.ev(clamp(s.t0, A.t0, A.duration)),
        c = e.com || e.root,
        p = c ? [c[0], c[2]] : [s.x, s.z];
      if (last) {
        const d = Math.hypot(p[0] - last[0], p[1] - last[1]);
        if (d > 0.05) {
          L += Math.min(d, 3);
          last = p;
        }
      } else last = p;
      cum.set(s, L);
    }
  }
  const path = (a, b) => Math.abs(cum.get(a) - cum.get(b));
  let i0 = S.findIndex((s) => s.t1 >= E.t0);
  if (i0 < 0) i0 = 0;
  let back = 0;
  while (i0 > 0 && back < K.before) {
    back += path(S[i0], S[i0 - 1]);
    i0--;
  }
  let i1 = S.length - 1;
  while (i1 > i0 && S[i1].t0 > E.t1) i1--;
  let fwd = 0;
  while (i1 < S.length - 1 && fwd < K.after) {
    fwd += path(S[i1], S[i1 + 1]);
    i1++;
  }
  const out = S.slice(i0, i1 + 1);
  let c = A.dive ? out.findIndex((s) => s.t0 >= A.dive.t) : 0;
  if (c < 0) c = out.length - 1;
  let lo = c,
    hi = c,
    L = 0;
  while (lo > 0 && L < K.reach) {
    L += path(out[lo], out[lo - 1]);
    lo--;
  }
  L = 0;
  while (hi < out.length - 1 && L < K.reach) {
    L += path(out[hi], out[hi + 1]);
    hi++;
  }
  const res = out.slice(lo, hi + 1);
  res.cum = (s) => cum.get(s) || 0;
  res.lead = Math.max(0, Math.min(K.lead, K.before - back + 1.0));
  const f = res.slice(0, 12).filter((s) => s.front);
  let g = [];
  for (let i = 1; i < f.length; i++) g.push(Math.hypot(f[i].x - f[i - 1].x, f[i].z - f[i - 1].z));
  g.sort((a, b) => a - b);
  if (g.length) res.gap = clamp(g[g.length >> 1], 0.18, 0.5);
  return res;
}

export function buildGround(
  A,
  { seed = 1, route, params = {}, makeCache, grid, stances = [], fixed = null, skip = null, plan = false } = {},
) {
  const K = { ...GROUND, ...params },
    R = rng(seed * 6151 + 11),
    T0 = performance.now(),
    S = seed * 31;
  const N1 = noiseTile(seed * 7 + 1),
    N2 = noiseTile(seed * 7 + 2);
  const cs = fixed ? fixed.cell : K.cell,
    TS = cs * 32,
    dive = A.dive;
  const PH = makeMech(seed, K.mech || {}, stances),
    PS = { n: 0, sum: 0, lo: 9, hi: 0, rem: 0, mov: 0 };
  const home = dive ? [dive.x, dive.z] : A.steps[0] ? [A.steps[0].x, A.steps[0].z] : [0, 0];
  const V2 = K.v2 > 0;
  const steps = V2
    ? pickSteps(A, K)
    : A.steps.filter((s) => Math.hypot(s.x - home[0], s.z - home[1]) < K.reach && s.t0 < A.duration);
  const lead = [];
  const leadLen = V2 ? (steps.lead ?? K.lead) : K.lead;
  if (leadLen > 0 && steps.length >= 12) {
    const f = steps.slice(0, 8),
      g = steps.slice(8, 16);
    const cen = (L) => L.reduce((a, s) => [a[0] + s.x / L.length, a[1] + s.z / L.length], [0, 0]);
    const [cx, cz] = cen(f),
      [gx, gz] = cen(g);
    const [dx, dz] = g.length && Math.hypot(gx - cx, gz - cz) > 0.2 ? dir2(gx - cx, gz - cz) : f[0].face;
    const al = (s) => (s.x - cx) * dx + (s.z - cz) * dz,
      a0 = Math.min(...f.map(al));
    const gap = clamp((Math.max(...f.map(al)) - a0) / 4, 0.18, 0.36);
    let px = cx + dx * a0,
      pz = cz + dz * a0,
      h = Math.atan2(-dz, -dx);
    let aim = route?.[0];
    if (V2 && aim) {
      const ax = aim[0] - px,
        az = aim[1] - pz,
        l = Math.hypot(ax, az);
      if (l < 0.6 || -(ax * dx + az * dz) / l < 0.8) aim = null;
    }
    for (let s = 0, k = 0; s < leadLen; k++) {
      const st = (V2 ? steps.gap || gap : gap) * R.r(0.85, 1.15);
      s += st;
      if (aim && Math.hypot(aim[0] - px, aim[1] - pz) > 0.6) {
        const w = Math.atan2(aim[1] - pz, aim[0] - px);
        h += Math.atan2(Math.sin(w - h), Math.cos(w - h)) * 0.2;
      }
      h += R.g() * 0.05;
      px += Math.cos(h) * st;
      pz += Math.sin(h) * st;
      const o = (k & 1 ? 1 : -1) * R.r(0.015, 0.04),
        d = [-Math.cos(h), -Math.sin(h)];
      lead.push({
        x: px - Math.sin(h) * o,
        z: pz + Math.cos(h) * o,
        d: 0.045,
        r: 0.03,
        str: 0.45,
        t0: A.t0 - 5,
        t1: A.t0 - 5,
        pre: true,
        dir: d,
        face: d,
        inn: { d, l: gap * 2 },
        out: { d, l: gap * 2 },
        speed: 1.2,
        front: true,
      });
    }
  }
  let xa = 1e9,
    za = 1e9,
    xb = -1e9,
    zb = -1e9;
  const grow = (x, z, m) => {
    xa = Math.min(xa, x - m);
    xb = Math.max(xb, x + m);
    za = Math.min(za, z - m);
    zb = Math.max(zb, z + m);
  };
  if (plan) return [...lead, ...steps];
  if (dive) grow(dive.x, dive.z, K.pitR + 0.2);
  for (const s of [...lead, ...steps]) grow(s.x, s.z, 0.32);
  if (xa > xb) grow(0, 0, 0.5);
  if (grid) {
    xa = Math.min(xa, grid[0]);
    za = Math.min(za, grid[1]);
    xb = Math.max(xb, grid[2]);
    zb = Math.max(zb, grid[3]);
  }
  xa = Math.floor(xa / TS) * TS;
  za = Math.floor(za / TS) * TS;
  if (fixed) {
    xa = fixed.x0;
    za = fixed.z0;
  }
  const tnx = fixed ? fixed.tnx : Math.min(240, Math.ceil((xb - xa) / TS)),
    tnz = fixed ? fixed.tnz : Math.min(240, Math.ceil((zb - za) / TS)),
    nx = tnx * 32,
    nz = tnz * 32,
    NT = tnx * tnz,
    NC = nx * nz;
  const D = new Float32Array(NC),
    U = new Float32Array(NC),
    C = new Float32Array(NC),
    L = new Float32Array(NC),
    G = new Float32Array(NC).fill(9);
  const dirty = new Uint8Array(NT),
    touched = [];
  const mark = (k) => {
    const t = (((k / nx) | 0) >> 5) * tnx + ((k % nx) >> 5);
    if (!dirty[t]) {
      dirty[t] = 1;
      touched.push(t);
    }
  };
  const each = (x0, z0, x1, z1, f) => {
    const i0 = Math.max(1, Math.floor((x0 - xa) / cs)),
      i1 = Math.min(nx - 2, Math.floor((x1 - xa) / cs)),
      j0 = Math.max(1, Math.floor((z0 - za) / cs)),
      j1 = Math.min(nz - 2, Math.floor((z1 - za) / cs));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) f(j * nx + i, xa + (i + 0.5) * cs, za + (j + 0.5) * cs);
  };
  const cellOf = (x, z) => {
    const i = Math.floor((x - xa) / cs),
      j = Math.floor((z - za) / cs);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  const ops = [];
  const op = (t, dur, run) => ops.push({ t, dur: Math.max(dur, 0.02), run });
  const stamp = () => ({ k: [], d: [], u: [], c: [], l: [] });
  const put = (s, k, d, u, c, l) => {
    s.k.push(k);
    s.d.push(d);
    s.u.push(u);
    s.c.push(c);
    s.l.push(l);
  };
  const apply = (t, dur, s, a = 0, b = 1) => {
    if (!s.k.length) return;
    op(t, dur, (f) => {
      const g = a + (b - a) * f * f * (3 - 2 * f);
      for (let q = 0; q < s.k.length; q++) {
        const k = s.k[q];
        let ch = false;
        const d = s.d[q] * g,
          u = s.u[q] * g,
          c = s.c[q] * g,
          l = s.l[q] * g;
        if (d > D[k] + 2e-4) {
          if (U[k] > 0 && d > 0.004) U[k] *= 1 - ss(0.002, 0.015, d - D[k]);
          D[k] = d;
          ch = true;
        }
        if (u > U[k] + 2e-4) {
          U[k] = u;
          ch = true;
        }
        if (c > C[k] + 0.01) {
          C[k] = c;
          ch = true;
        }
        if (l > L[k] + 0.01) {
          L[k] = l;
          ch = true;
        }
        if (ch) mark(k);
      }
    });
  };
  const gran = (x, z, f) => {
    const a = N2(x, z, f),
      b = N1(z + 3.1, x - 1.7, f * 1.9);
    return 0.6 * a + 0.4 * b;
  };
  const lump = (s, x, z, r, h, ang = R() * TAU, el = R.r(1, 1.5), hard = 0) => {
    const c = Math.cos(ang),
      sn = Math.sin(ang),
      E = r * el * 1.35,
      ox = R() * 9,
      oz = R() * 9;
    const l2 = [R.r(-0.5, 0.5), R.r(-0.5, 0.5), R.r(0.5, 0.75)],
      ta = R.g() * 0.25,
      tb = R.g() * 0.25;
    const nf = 5 + ((R() * 2) | 0),
      F = hard
        ? Array.from({ length: nf }, (_, i) => {
            const a = ((i + R.r(-0.3, 0.3)) / nf) * TAU;
            return [Math.cos(a), Math.sin(a), R.r(0.75, 1)];
          })
        : null;
    each(x - E, z - E, x + E, z + E, (k, px, pz) => {
      const a = ((px - x) * c + (pz - z) * sn) / el / r,
        b = (-(px - x) * sn + (pz - z) * c) / r;
      let q = Math.hypot(a, b);
      if (F) {
        let m = 0;
        for (const f of F) m = Math.max(m, (a * f[0] + b * f[1]) / f[2]);
        q = mix(q, m * 0.95, hard);
      }
      const q2 = (Math.hypot(a - l2[0], b - l2[1]) / l2[2]) * 1.25;
      const nzv = N2(px + ox, pz + oz, 0.9 / r) - 0.5;
      q = Math.min(q, q2) + nzv * 0.45;
      if (q >= 1) return;
      const e = 1 - Math.max(q, 0);
      const prof = mix(ss(0, 0.9, e) * 0.8 + 0.2 * e, Math.sqrt(Math.min(1, e * 2.0)) * ss(0, 0.3, e), hard);
      const v = h * prof * clamp(0.9 + ta * a + tb * b + nzv * 0.5, 0.4, 1.3);
      if (v > 0.0006) put(s, k, 0, v, hard * 0.25, 0.7 * ss(0, 0.4, e));
    });
  };
  let pit = null,
    tContact = null;
  if (dive && !skip) pit = buildPit();
  const all = [...lead, ...steps]
    .filter((p) => !(skip && skip(p.x, p.z, p)))
    .filter((p) => p.pre || !pit || !(p.t0 > dive.t - 0.1 && (p.d > 0.12 || pit.depthAt(p.x, p.z) > 0.07)));
  const placed = [],
    live = new Set();
  const heads = [];
  for (const p of all) {
    p.hx = p.x;
    p.hz = p.z;
    p.pair = 0;
    p.head = null;
    p.px = p.x;
    p.pz = p.z;
    let h = K.merge > 0 && heads.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < K.merge && Math.abs(o.t0 - p.t0) < 3);
    if (V2 && !h && !p.front && !p.pre) {
      let bd = K.pairR;
      for (const o of heads) {
        if (
          !o.front ||
          o.pre ||
          o.pair > 0 ||
          p.t0 - o.t0 > 1.5 ||
          p.t0 < o.t0 - 0.05 ||
          o.t1 - o.t0 > 1.2 ||
          p.t1 - p.t0 > 1.2
        )
          continue;
        const g = Math.hypot(o.x - p.x, o.z - p.z);
        if (g < bd) {
          bd = g;
          h = o;
        }
      }
    }
    if (h) {
      const g = Math.hypot(h.x - p.x, h.z - p.z);
      h.pair = Math.max(h.pair, g);
      h.px = p.x;
      h.pz = p.z;
      p.head = h;
    } else heads.push(p);
  }
  for (const p of all) {
    p.kids = [];
    p.skip = false;
  }
  for (const p of all) if (p.head) p.head.kids.push(p);
  if (K.tidy > 0)
    for (const p of heads) {
      if (
        heads.some(
          (o) =>
            o !== p &&
            !o.skip &&
            o.t0 < p.t0 &&
            !p.pre === !o.pre &&
            Math.hypot(o.x - p.x, o.z - p.z) < 0.13 * K.tidy &&
            p.t0 - o.t0 < K.tidyT &&
            (!V2 || !dive || o.t0 < dive.t === p.t0 < dive.t),
        )
      )
        p.skip = true;
    }
  const RJ = rng(seed * 71 + 3);
  let grp = 0,
    grpN = 0,
    grpI = 0;
  for (const p of heads) {
    p.st = PH.press(p, RJ.g() * 0.5);
    p.jn =
      K.phys > 0 ? clamp(K.join * (RJ() < K.split ? 0 : RJ.r(0.6, 1.8)) * (0.7 + 0.6 * p.st.soft), 0, 0.5) : K.join;
    if (V2 && p.pair > K.merge) p.jn = p.jn > 0 ? clamp(K.pairJ * RJ.r(0.8, 1.15), 0, 0.5) : 0.15;
    p.jx = K.phys > 0 ? RJ.g() * 0.012 * K.phys : 0;
    p.jz = K.phys > 0 ? RJ.g() * 0.012 * K.phys : 0;
    if (K.jit > 0 && (p.pre || p.t1 - p.t0 < 1)) {
      const [dx, dz] = p.dir;
      let a = clamp(RJ.g(), -1.8, 1.8) * K.jit;
      const b = clamp(RJ.g(), -1.8, 1.8) * K.jit * 0.5;
      if (K.link > 0) {
        if (grpI >= grpN) {
          grpN = RJ() < 0.55 ? 2 : RJ() < 0.6 ? 3 : 1;
          grpI = 0;
          grp = RJ.r(0.6, 1.4);
        }
        const c = grpN > 1 ? 1 - (2 * grpI) / (grpN - 1) : 0;
        grpI++;
        a = clamp(a * 0.5 + c * grp * K.jit, -1.6 * K.jit, 1.6 * K.jit);
      }
      p.jx = dx * a - dz * b;
      p.jz = dz * a + dx * b;
      if (
        all.some(
          (o) =>
            !o.pre && o.t1 - o.t0 > 1 && o.t1 > p.t0 && o.t0 < p.t1 + 1.5 && Math.hypot(o.x - p.x, o.z - p.z) < 0.25,
        )
      ) {
        p.jx *= 0.3;
        p.jz *= 0.3;
      }
    }
    const u = clamp(RJ() * 0.8 + (p.st.soft - 0.5) * 0.5 + 0.1, 0, 1);
    p.kind = u < 0.4 ? 0 : u < 0.8 ? 1 : 2;
    p.k1 = RJ();
    p.k2 = RJ();
    p.k3 = RJ() * TAU;
    p.k4 = RJ() * TAU;
    p.lk = RJ();
    p.lk2 = RJ();
  }
  for (let i = 1; i < heads.length; i++)
    if (K.link > 0 && heads[i].kind === 2 && heads[i - 1].kind === 2) heads[i].kind = 0;
  for (const p of all) {
    const hd = p.head || p,
      j = hd.jn;
    if (p.head) {
      p.st = PH.press(p, RJ.g() * 0.5);
      p.hx = mix(p.x, p.head.x, j) + hd.jx;
      p.hz = mix(p.z, p.head.z, j) + hd.jz;
    } else {
      p.hx = (p.pair > 0 ? mix(p.x, p.px, j) : p.x) + hd.jx;
      p.hz = (p.pair > 0 ? mix(p.z, p.pz, j) : p.z) + hd.jz;
    }
    if (K.reg > 0 && hd.pair > 0 && hd.t1 - hd.t0 < 1.2) {
      const [dx, dz] = hd.dir,
        ex = hd.px - hd.x,
        ez = hd.pz - hd.z,
        al = ex * dx + ez * dz,
        ac = -ex * dz + ez * dx;
      const ja =
          K.link > 0
            ? Math.max(j, clamp(0.5 - ((0.012 + 0.03 * hd.k2) / Math.max(Math.abs(al), 1e-3)) * 0.5, 0, 0.5))
            : j,
        jc = mix(j, 0.5, K.reg * (0.75 + 0.25 * hd.k1)),
        sg = p.head ? -1 : 1;
      const ma = al * ja * sg,
        mc = ac * jc * sg;
      p.hx = p.x + dx * ma - dz * mc + hd.jx;
      p.hz = p.z + dz * ma + dx * mc + hd.jz;
    }
  }
  for (const p of all) {
    const nb = all.filter((o) => o !== p && Math.abs(o.x - p.x) < 0.2 && Math.abs(o.z - p.z) < 0.2);
    const kin = (o) => V2 && ((o.head || o) === (p.head || p) || (Math.abs(o.t0 - p.t0) > 4 && !o.pre === !p.pre));
    let gapN = 1;
    for (const o of nb) {
      if (kin(o)) continue;
      const g = Math.hypot(o.x - p.x, o.z - p.z);
      if (g > Math.max(0.045, K.merge) && g < gapN) gapN = g;
    }
    const crowd = nb.filter(
      (o) => Math.hypot(o.x - p.x, o.z - p.z) < 0.16 && !(V2 && Math.abs(o.t0 - p.t0) > 4),
    ).length;
    const dup = p.head || placed.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < 0.04 && !(V2 && p.t0 - o.t0 > 4));
    placed.push(p);
    const fit = clamp(gapN / 0.16, V2 ? 0.8 : 0.85, 1.05);
    const vr = (a, b) => 1 + (R.r(a, b) - 1) * K.vary;
    const sc = clamp(p.r / 0.03, 0.85, 1.25) * vr(0.9, 1.12);
    const fast = ss(1.2, 3.5, p.speed || 1);
    const launch = V2
      ? p.launch && !p.pre && !p.front
        ? 1
        : 0
      : dive && !p.pre && p.t1 < dive.t && p.t1 > dive.t - 0.4 && !p.front
        ? 1
        : 0;
    const nearL =
      K.light > 0 && pit && !p.pre
        ? (1 - ss(0.55, 0.95, Math.hypot(p.x - pit.cx, p.z - pit.cz))) * K.light * (p.t0 > dive.t ? 1 : 0.6)
        : 0;
    const onHeap =
      K.heap > 0 && pit && !p.pre && p.t0 > dive.t
        ? Math.max(ss(0.003, 0.015, pit.heapAt(p.x, p.z)), ss(0.005, 0.03, pit.depthAt(p.x, p.z)))
        : 0;
    const faint = ((p.head || p).skip ? K.faintK : 1) * (1 - 0.4 * nearL) * (1 - 0.75 * onHeap);
    const dep0 = K.depth * (1 + K.depthVar * (R() * 2 - 1)) * (1 + 0.15 * launch) * (1 - 0.1 * fast);
    const depP = clamp((p.st.sink * K.depth) / 0.068, K.dMin, K.dMax) * (1 + 0.15 * launch);
    let dep = mix(dep0, depP, K.phys) * faint * (1 + 0.1 * K.trot * fast) * (K.link > 0 ? 1 - 0.2 * fast : 1);
    if (V2) dep = Math.min(dep, K.dMax * 1.1);
    const rel = dep / Math.max(1e-3, K.depth * faint),
      softP = K.phys * (p.st.soft - 0.5);
    const ang = Math.atan2(p.face[1], p.face[0]) + R.g() * 0.15 * K.vary,
      fx = Math.cos(ang),
      fz = Math.sin(ang);
    const pk =
      (K.link > 0 ? 1 - 0.1 * fast : 1) *
      (p.head ? (K.phys > 0 && p.head.jn < 0.1 ? 0.92 : K.kid) : 1) *
      mix(1, clamp(0.6 + 0.4 * rel, 0.8, 1.2), K.phys);
    const W = K.width * sc * fit * pk * (p.front ? 1.06 : 0.95),
      Ln = K.length * sc * fit * pk * vr(0.92, 1.15) * (1 + (K.link > 0 ? 0 : 0.15) * fast);
    const wall = K.wall * vr(0.8, 1.25) * (1 + 0.8 * softP),
      mouth = K.mouth * fit * vr(0.7, 1.3) * faint * (1 + 0.8 * softP) * (1 + 0.3 * K.trot * fast),
      mouthD = K.mouthD * vr(0.7, 1.3) * faint;
    const [mx, mz] = p.dir;
    const hd = p.head || p,
      MK = K.mixK,
      kd = hd.kind,
      T5 = K.tear;
    const kDep = mix(1, kd === 2 ? (K.link > 0 ? 0.68 : 0.65) : kd === 1 ? 1.1 : 1.0, MK),
      kLen = mix(1, kd === 0 ? 0.92 : kd === 1 ? 1.2 : 1.05, MK) * mix(1, 0.88 + 0.24 * hd.k1, MK);
    const kWid = mix(1, kd === 0 ? 0.9 : kd === 1 ? 1.05 : 1.0, MK) * mix(1, 0.92 + 0.16 * hd.k2, MK);
    const kRamp =
      T5 *
      mix(1, kd === 0 ? 0.45 : kd === 1 ? 1.5 : 1.0, MK) *
      (0.7 + 0.6 * hd.k2) *
      (K.link > 0 ? (1 - 0.4 * fast) * (p.head ? 0.5 : 1) : 1);
    const PW = K.paw * mix(1, kd === 0 ? 1.2 : kd === 1 ? 0.6 : 0.8, MK);
    const kMouth = mix(1, kd === 0 ? 0.7 : kd === 1 ? 1.25 : 1.0, MK);
    const ox = R() * 20,
      oz = R() * 20;
    const slumps = [];
    const ns = R() < 0.25 ? 0 : R() < 0.7 ? 1 : 2;
    for (let i = 0; i < ns; i++) {
      const a = R() * TAU;
      slumps.push([Math.cos(a), Math.sin(a), R.r(0.5, 1), R.r(0.5, 0.8)]);
    }
    const R4 = rng(seed * 101 + placed.length * 7 + 1),
      od = K.odd;
    const soft4 = clamp(R4() + softP, 0, 1) * od,
      la4 = R4() * TAU,
      lx4 = Math.cos(la4),
      lz4 = Math.sin(la4),
      lop = R4.r(0.2, 0.6) * od,
      tap4 = (R4() - 0.4) * 0.4 * od,
      sp4 = 1 + (R4() < 0.3 ? -0.6 : R4.r(-0.1, 0.6)) * od;
    const hold = stamp(),
      open = stamp();
    const E =
      Ln +
      (wall * 1.8 + mouth * 1.6) * Math.max(1, K.across, K.alongK) * (1 + lop) * (1 + 0.5 * kRamp) +
      0.02 +
      Ln * 1.2 * kRamp;
    dep *= kDep;
    if (K.link > 0 && p.head && hd.pair > K.merge) dep *= mix(1, 0.5 + 0.2 * hd.k1, fast);
    if (V2) dep = Math.min(dep, K.dMax * 1.05);
    const close = nb.filter((o) => {
      if (kin(o)) return false;
      const g = Math.hypot(o.x - p.x, o.z - p.z);
      return g > Math.max(0.045, K.merge) && g < K.gap;
    });
    each(p.hx - E, p.hz - E, p.hx + E, p.hz + E, (k, x, z) => {
      const ex = x - p.hx,
        ez = z - p.hz,
        a = ex * fx + ez * fz,
        b = -ex * fz + ez * fx;
      const wq = W * kWid * (1 + (K.taper + tap4) * clamp(a / Ln, -1, 1));
      let rr = Math.hypot(a / (Ln * kLen), b / wq);
      if (T5 > 0) {
        const al5 = ex * mx + ez * mz,
          ac5 = -ex * mz + ez * mx,
          tail = Ln * (1 + 0.9 * kRamp);
        const u5 = al5 < 0 ? -al5 / tail : al5 / (Ln * kLen * 0.95);
        rr = Math.hypot(
          u5,
          ac5 / (W * kWid * (al5 < 0 ? 1 - 0.4 * Math.min(1, u5) : 1 - 0.15 * Math.min(1, u5)) * (1 + tap4 * 0.5)),
        );
        if (PW > 0 && al5 > -Ln * 0.5) {
          const th5 = Math.abs(Math.atan2(ac5, al5 * 0.8)),
            g5 = (c, w) => Math.exp(-(((th5 - c) / w) ** 2));
          rr /= 1 + PW * (0.2 * g5(0.45, 0.4) + 0.2 * g5(1.4, 0.42) - 0.14 * g5(0, 0.22) - 0.12 * g5(0.92, 0.25));
        }
      }
      const dist = Math.hypot(ex, ez) || 1e-5,
        ux = ex / dist,
        uz = ez / dist;
      if (T5 > 0) {
        const th = Math.atan2(b, a);
        rr /=
          1 +
          T5 *
            (1 - 0.4 * Math.min(1, PW)) *
            (0.13 * Math.sin(2 * th + hd.k3) + 0.1 * Math.sin(3 * th + hd.k4) + 0.06 * Math.sin(5 * th + hd.k3 * 2));
      }
      const edge = rr > 1e-3 ? (T5 > 0 ? Math.min(dist / rr, W * 1.6) : dist / rr) : W;
      const n1 = N1(x + ox, z + oz, 16) - 0.5,
        n2 = N2(x + oz, z + ox, 45) - 0.5,
        gr = gran(x, z, 40) - 0.5;
      const e0 = (rr - 1) * edge;
      const n3 = K.rough > 0 ? N2(x + ox * 0.7, z - oz, 20) - 0.5 : 0,
        brk = clamp(n3 * 3.0, -1, 1) * K.rough;
      const e = e0 + (n1 * 0.022 + n2 * 0.012 * (1 - 0.5 * K.soft)) * K.ragged + brk * 0.007;
      let sl = 0;
      for (const [sx, sz, m, w] of slumps) sl = Math.max(sl, m * ss(w, 0.97, ux * sx + uz * sz));
      const along = ux * mx + uz * mz;
      const rear = T5 > 0 ? kRamp * ss(0.2, 0.95, -along) : 0,
        nose = T5 > 0 ? T5 * ss(0.3, 0.95, along) : 0;
      const an2 =
        mix(K.across, K.alongK, along * along) * (1 + lop * (ux * lx4 + uz * lz4)) * (1 + 0.4 * rear - 0.2 * nose);
      const wl =
        wall * an2 * (1 + K.slumpK * sl + 0.35 * Math.max(0, -along) - 0.15 * Math.max(0, along)) * (0.85 + 0.6 * n1);
      const mo = mouth * an2 * kMouth * (0.6 + 1.0 * (n1 + 0.5) + 0.5 * sl);
      if (e > wl + mo + 0.01) return;
      const dh =
        Math.min(dep, Math.max(0.03, p.d)) *
        (1 - ss(-0.016, 0.0, K.join > 0 ? Math.hypot(x - p.x, z - p.z) - Math.min(W, V2 ? 0.026 : 9) : e0));
      if (dh > 0.002) put(hold, k, dh, 0, 0, 0);
      const u = clamp((e + 0.006) / (wl + 0.006), 0, 1);
      const steepP = 1 - ss(0.0, 1.0, u),
        softP = (1 - u) * (1 - u);
      const prof = mix(steepP, softP, Math.min(1, 0.2 + 0.7 * sl + 0.6 * soft4 + 0.6 * rear));
      const sh = clamp((e - wl * 0.6) / (mo + wl * 0.4), 0, 1);
      const shoulder = mouthD * (1 - sh * sh * (3 - 2 * sh) * 0.5 - 0.5 * sh) ** 1.3 * (1 + 0.5 * sl);
      let d = Math.max(shoulder, shoulder + (dep - shoulder) * prof);
      if (T5 > 0) d *= 1 - 0.55 * Math.min(1, kRamp) * ss(0.0, -2.2, (ex * mx + ez * mz) / Ln);
      const inWall = Math.sin(Math.PI * u);
      d += gr * 0.012 * inWall * (1 - 0.6 * K.soft) + n2 * 0.008 * (1 - sh) * ss(-0.01, 0.02, e);
      if (K.rough > 0) d += K.rough * 0.01 * (N1(z + ox, x + oz, 24) - 0.5) * 2 * (0.3 + 0.7 * inWall) * ss(1, 0.3, sh);
      d -= sl * dep * 0.25 * ss(0.5, 0.0, u) * ss(-0.025, 0.0, e);
      if (PW > 0 && e < 0.01) {
        const al5 = (ex * mx + ez * mz) / Ln,
          ac5 = Math.abs(-ex * mz + ez * mx) / W;
        const bar = Math.exp(-(((al5 - 0.15 + 0.6 * ac5 * ac5) / 0.35) ** 2)) * (1 - ss(0.7, 1.2, ac5));
        d -= dep * 0.16 * Math.min(1.3, PW) * bar * (1 - ss(-0.005, 0.01, e));
      }
      if (e < 0) {
        const toe = Math.exp(-((a - Ln * 0.45) ** 2 + (Math.abs(b) - W * 0.35) ** 2) / 0.00008);
        d += toe * 0.005 + gr * 0.004;
      }
      for (const o of close) {
        const g2 = Math.hypot(x - o.hx, z - o.hz),
          span = Math.hypot(o.hx - p.hx, o.hz - p.hz) || 1e-3;
        const mid = 1 - Math.abs(g2 - dist) / (span * K.ridgeW);
        if (mid > 0 && e0 > -0.012) d *= 1 - K.ridge * mid * ss(-0.012, 0.01, e0);
      }
      d = Math.max(0, d);
      const comp = 0.9 * (1 - ss(0.0, 0.6, u)) * (1 - 0.6 * sl);
      const loose = clamp(
        inWall * 0.45 + sl * 0.6 * (1 - u) + (1 - sh) * 0.5 * ss(0.35, 0.65, gran(x + 1, z, 30)),
        0,
        1,
      );
      if (d > 0.0007 || loose > 0.06) put(open, k, d, 0, comp, loose);
    });
    const end = !p.pre && p.t1 >= A.duration - 0.05;
    const lc = p.tracked
      ? legCross(A, p.f, clamp((p.t0 + Math.min(p.t1, A.duration)) / 2, A.t0, A.duration))
      : [p.x, p.z];
    const gx0 = mix(p.x, lc[0], 0.7),
      gz0 = mix(p.z, lc[1], 0.7);
    const tOn = p.t0 - 0.05;
    let tOff = p.t1 + 0.01;
    if ((K.tidy > 0 || V2) && !p.pre) {
      const hd = p.head || p;
      for (const o of [hd, ...hd.kids]) if (o.t1 > tOff && o.t0 < tOff + 0.6 && o.t1 - p.t1 < 0.9) tOff = o.t1 + 0.01;
    }
    if (V2 && !p.pre)
      for (let it = 0; it < 3; it++)
        for (const o of nb)
          if (
            o !== p &&
            !o.pre &&
            o.t1 - o.t0 > 1 &&
            o.t0 < tOff + 1.0 &&
            o.t1 > tOff &&
            o.t1 < A.duration - 0.05 &&
            Math.min(Math.hypot(o.x - p.x, o.z - p.z), Math.hypot(o.x - p.hx, o.z - p.hz)) < 0.13
          )
            tOff = o.t1 + 0.01;
    if (!p.pre && K.seat >= 0 && !(onHeap > 0.5 && p.t1 - p.t0 < 1)) {
      const gk = [],
        gv = [],
        GR = 0.1,
        g0r = K.tidy > 0 || V2 ? 0.03 : 0.045;
      each(gx0 - GR, gz0 - GR, gx0 + GR, gz0 + GR, (k, x, z) => {
        const r = Math.hypot(x - gx0, z - gz0) + (N2(x, z, 30) - 0.5) * 0.02;
        if (r > GR) return;
        gk.push(k);
        gv.push(K.seat * 0.5 + Math.max(0, r - g0r) * 1.6 + 0.01 * (1 - ss(0.0, 0.025, r)));
      });
      const g = { k: gk, v: gv, f: 0, x: gx0, z: gz0 };
      const setG = (f) => {
        g.f = f;
        if (f > 0) live.add(g);
        else live.delete(g);
        for (const k of gk) {
          const was = G[k];
          G[k] = 9;
          if (D[k] > was) mark(k);
        }
        for (const o of live)
          if (Math.abs(o.x - g.x) < 0.21 && Math.abs(o.z - g.z) < 0.21)
            for (let q = 0; q < o.k.length; q++) {
              const v = mix(0.2, o.v[q], o.f),
                k = o.k[q];
              if (v < G[k]) G[k] = v;
            }
        for (const k of gk) if (D[k] > G[k]) mark(k);
      };
      op(p.t0 - 0.25, 0.15, setG);
      if (!end) op(tOff, 0.16, (f) => setG(1 - f));
    }
    if (p.pre) apply(p.t0, 0.1, open);
    else {
      apply(tOn, 0.1, hold);
      if (!end) apply(tOff, 0.15, open);
      if (
        V2 &&
        !end &&
        hold.k.length &&
        !nb.some((o) => o.t0 < p.t0 && (o.head || o) !== hd && Math.hypot(o.hx - p.x, o.hz - p.z) < 0.12)
      ) {
        const tgt = new Map();
        for (let q = 0; q < open.k.length; q++) tgt.set(open.k[q], open.d[q]);
        const ks = [],
          vs = [];
        for (let q = 0; q < hold.k.length; q++) {
          const k = hold.k[q],
            t = tgt.get(k) || 0;
          if (hold.d[q] > t + 0.004) {
            ks.push(k);
            vs.push(hold.d[q], t);
          }
        }
        if (ks.length)
          op(tOff, 0.15, (f) => {
            for (let q = 0; q < ks.length; q++) {
              const k = ks[q];
              if (D[k] <= vs[2 * q] + 1e-3) {
                D[k] = mix(vs[2 * q], vs[2 * q + 1], f);
                mark(k);
              }
            }
          });
      }
    }
    const col = stamp();
    if (K.collar > 0 && !p.pre) {
      const ch = K.collar * (dup ? 0.6 : 1) * R.r(0.8, 1.2),
        CE = 0.075,
        c0 = R() * 9;
      each(gx0 - CE, gz0 - CE, gx0 + CE, gz0 + CE, (k, x, z) => {
        const r = Math.hypot(x - gx0, z - gz0);
        if (r > CE) return;
        const nzv = N1(x + c0, z + c0, 22),
          g2 = gran(x, z, 35);
        const rr = r + (nzv - 0.5) * 0.03;
        const prof = ss(0.0, 0.02, rr) * (1 - ss(0.024, 0.068, rr)) * (1 - ss(0.055, CE, r));
        const h = ch * prof * clamp(0.6 + 1.0 * (nzv - 0.4) + 0.6 * (g2 - 0.5), 0.3, 1.3);
        if (h > 0.0008) put(col, k, 0, h, 0, 0.6 * ss(0.001, 0.006, h));
      });
    }
    apply(tOn, 0.12, col);
    if (end) continue;
    if (K.colOut < 1 && col.k.length) {
      let c0 = null;
      op(tOff, 0.12, (f) => {
        c0 ||= col.k.map((k) => U[k]);
        for (let q = 0; q < col.k.length; q++) {
          const k = col.k[q];
          U[k] = Math.min(U[k], c0[q] * mix(1, K.colOut, f));
          mark(k);
        }
      });
    }
    const after = stamp();
    const dragMark = (dir, sgn, L0, dd, w0) => {
      const [dx, dz] = dir,
        bend = R.g() * 0.01,
        st0 = Ln * 0.5;
      const x0 = p.hx + dx * st0 * sgn,
        z0 = p.hz + dz * st0 * sgn,
        x1 = x0 + dx * L0 * sgn,
        z1 = z0 + dz * L0 * sgn,
        E2 = w0 + 0.04;
      each(Math.min(x0, x1) - E2, Math.min(z0, z1) - E2, Math.max(x0, x1) + E2, Math.max(z0, z1) + E2, (k, x, z) => {
        const s = ((x - x0) * dx + (z - z0) * dz) * sgn,
          u = clamp(s / L0, 0, 1);
        const b = -(x - x0) * dz + (z - z0) * dx - bend * Math.sin(u * 3.14);
        const w = w0 * (1 - 0.65 * u),
          r = Math.hypot(s - u * L0, b) + (N2(x, z, 40) - 0.5) * 0.012;
        const v = dd * (1 - u) ** 1.2 * (1 - ss(w * 0.3, w + 0.022 * K.dragK, r)) * (0.8 + 0.4 * gran(x, z, 40));
        if (v > 0.0008) put(after, k, v, 0, 0.15, 0.55 * ss(0.001, 0.008, v));
      });
    };
    if (K.phys > 0 && p.tracked && !p.pre) {
      const swept = (t, dt) => {
        let L0 = 0,
          ex = 0,
          ez = 0;
        for (let k = 1; k < 24; k++) {
          const q = A.footAt(p.f, t + dt * k);
          if (q[3] < 0) break;
          ex = q[0] - p.x;
          ez = q[2] - p.z;
          L0 = Math.hypot(ex, ez);
          if (L0 > 0.15) break;
        }
        return L0 > 0.02 ? { l: L0, d: [ex / L0, ez / L0] } : null;
      };
      const a1 = swept(p.t0, -1 / 60),
        a2 = swept(p.t1, 1 / 60),
        g1 = R4.r(0.3, 1.5) * (1 + softP),
        g2 = R4.r(0.2, 1.4) * (1 + softP),
        fk = K.furrow;
      const quiet = V2 && (p.head || (p.head || p).skip);
      if (!quiet && a1 && nearL < 0.3 && g1 > 0.45)
        dragMark(
          [-a1.d[0], -a1.d[1]],
          -1,
          clamp(a1.l * g1, 0.03, 0.13) * fk,
          dep * 0.4 * clamp(g1, 0.5, 1.3) * fk,
          W * 0.75,
        );
      if (!quiet && a2 && nearL < 0.3 && g2 > 0.6)
        dragMark(a2.d, 1, clamp(a2.l * g2, 0.03, 0.1) * fk, dep * 0.3 * clamp(g2, 0.5, 1.2) * fk, W * 0.6);
    } else {
      if (!dup && p.inn && R() < 0.7 && nearL < 0.3)
        dragMark(p.inn.d, -1, Math.min(p.inn.l * 0.32, K.drag * R.r(0.6, 1.5)), K.dragD * R.r(0.7, 1.4), W * 0.7);
      if (!dup && p.out && R() < 0.45 && nearL < 0.3)
        dragMark(p.out.d, 1, Math.min(p.out.l * 0.25, K.drag * R.r(0.4, 1.0)), K.dragD * R.r(0.5, 1.0), W * 0.55);
    }
    if (K.link > 0 && !p.head && !p.skip && (p.pre || p.t1 - p.t0 < 1) && p.lk < 0.6 - 0.3 * fast) {
      let pv = null,
        pg = 0.42;
      for (const o of heads) {
        if (o === p || o.skip || Math.abs(o.t0 - p.t0) > 2 || !o.pre !== !p.pre) continue;
        const ex = p.hx - o.hx,
          ez = p.hz - o.hz,
          al = ex * mx + ez * mz,
          ac = Math.abs(-ex * mz + ez * mx);
        if (al > 0.1 && al < pg && ac < 0.1) {
          pg = al;
          pv = o;
        }
      }
      if (pv) {
        const ex = p.hx - pv.hx,
          ez = p.hz - pv.hz,
          L0 = Math.hypot(ex, ez),
          dx = ex / L0,
          dz = ez / L0,
          full = p.lk2 < 0.35 || (kd === 1 && p.lk2 < 0.7);
        const dd = (0.009 + 0.008 * p.k1) * K.link * (kd === 1 ? 1.2 : 0.9),
          w0 = W * (0.45 + 0.3 * p.k1),
          bend = (p.k2 - 0.5) * 0.03,
          E2 = 0.05;
        const s0 = full ? 0.1 : 0.35 + 0.25 * p.k1;
        each(
          Math.min(p.hx, pv.hx) - E2,
          Math.min(p.hz, pv.hz) - E2,
          Math.max(p.hx, pv.hx) + E2,
          Math.max(p.hz, pv.hz) + E2,
          (k, x, z) => {
            const u = ((x - pv.hx) * dx + (z - pv.hz) * dz) / L0;
            if (u < s0 || u > 1) return;
            const b = -(x - pv.hx) * dz + (z - pv.hz) * dx - bend * Math.sin(u * 3.14);
            const env = full ? 0.45 + 0.55 * Math.abs(2 * u - 1) ** 1.5 : ss(s0, 1, u) ** 0.8;
            const w = w0 * (0.6 + 0.6 * env),
              r = Math.abs(b) + (N2(x, z, 30) - 0.5) * 0.014;
            const v = dd * env * (1 - ss(w * 0.2, w + 0.025, r)) * (0.75 + 0.5 * gran(x, z, 30));
            if (v > 0.0008) put(after, k, v, 0, 0.2, 0.5 * ss(0.001, 0.008, v));
          },
        );
      }
    }
    const ma = Math.atan2(mz, mx);
    const bystander =
      !p.pre &&
      nb.some(
        (o) =>
          o !== p.head &&
          o.head !== p &&
          o.t0 < p.t1 + 0.2 &&
          o.t1 > p.t1 + 0.5 &&
          Math.hypot(o.x - p.x, o.z - p.z) < 0.2,
      );
    const sk =
      K.spoil *
      sp4 *
      (K.link > 0 ? 1 - 0.4 * fast : 1) *
      (dup ? 0.3 : 1) *
      (crowd > 3 ? 0.55 : 1) *
      (1 + 0.3 * launch) *
      (bystander ? 0.3 : 1) *
      ((p.head || p).skip ? 0 : 1) *
      (1 - 0.8 * nearL);
    if (sk > 0.001) {
      const side = R() < 0.5 ? 1 : -1,
        back = launch || R() < 0.25 + 0.4 * fast;
      const ca = ma + (back ? Math.PI : 0) + side * R.r(0.0, K.spread);
      const cres = [[ca, R.r(0.9, 1.4) * K.arc, sk * R.r(0.8, 1.25), R.r(0.055, 0.08) * K.rimW]];
      if (K.flanks > 0 && R() < 0.8)
        cres.push([
          ma - side * 1.57 + R.g() * 0.4,
          R.r(0.6, 1.0),
          sk * K.flanks * R.r(0.6, 1.0),
          R.r(0.04, 0.06) * K.rimW,
        ]);
      const r0 = wall * 0.9 + mouth * (K.paw > 0 ? 0.7 : 0.45);
      for (const [qa, cw, ch, reach] of cres) {
        if (K.clumpy > 1.5) {
          const nl = 3 + ((R() * 4) | 0),
            qa2 = qa + R.g() * 0.5 * K.clumpy;
          for (let i = 0; i < nl; i++) {
            const a = qa2 + R.g() * cw * 0.5,
              c2 = Math.cos(a),
              s2 = Math.sin(a);
            const edge = 1 / Math.hypot((c2 * fx + s2 * fz) / Ln, (-c2 * fz + s2 * fx) / W);
            const o = edge + r0 + reach * R.r(0.15, 0.6);
            lump(
              after,
              p.hx + c2 * o,
              p.hz + s2 * o,
              reach * R.r(0.35, 0.6),
              (ch + mouthD * 0.3) * R.r(0.5, 1.2),
              a + 1.57 + R.g() * 0.7,
              R.r(1.1, 1.8),
            );
          }
          continue;
        }
        const E3 = Ln + r0 + reach + 0.02,
          ccx = Math.cos(qa),
          ccz = Math.sin(qa),
          cLo = Math.cos(cw),
          cHi = Math.cos(cw * 0.3);
        each(p.hx - E3, p.hz - E3, p.hx + E3, p.hz + E3, (k, x, z) => {
          const ex = x - p.hx,
            ez = z - p.hz,
            dist = Math.sqrt(ex * ex + ez * ez) || 1e-5;
          const m = ss(cLo, cHi, (ex * ccx + ez * ccz) / dist);
          if (m <= 0) return;
          const a = (ex * fx + ez * fz) / Ln,
            b = (-ex * fz + ez * fx) / W,
            rr = Math.sqrt(a * a + b * b);
          const e =
            dist -
            dist / rr -
            r0 +
            (N1(x + ox, z, 20) - 0.5) * 0.025 * (1 + K.clumpy) +
            (K.paw > 0 ? (N2(x + oz, z, 11) - 0.5) * 0.04 : 0);
          if (e < 0 || e > reach) return;
          const q = e / reach,
            pr = ss(0, 0.35, q) * (1 - ss(0.35, 1, q));
          const h =
            (ch + mouthD * 0.3) *
            m *
            pr *
            clamp(
              0.45 +
                1.2 * gran(x, z, 22) +
                K.clumpy * 2.0 * (N2(x + ox, z, 16) - 0.5) +
                (K.paw > 0 ? 1.6 * (N1(z + oz, x, 13) - 0.55) : 0),
              0,
              1.3,
            );
          if (h > 0.0008) put(after, k, 0, h, 0, 0.7 * ss(0, 0.006, h));
        });
      }
      const n = Math.min(
        V2 ? 8 : 99,
        Math.round(K.crumbs * R.r(0.4, 1.5) * (1 + 0.6 * fast + launch) * (crowd > 3 ? 0.5 : 1)),
      );
      for (let i = 0; i < n; i++) {
        const a = ca + R.g() * 0.7,
          o = Ln * 0.9 + r0 + 0.015 + Math.abs(R.g()) * (0.03 + 0.04 * fast);
        const r = 0.012 + 0.016 * R() ** 1.6;
        lump(after, p.hx + Math.cos(a) * o, p.hz + Math.sin(a) * o, r, Math.min(sk, r * R.r(0.4, 0.6)), a);
      }
      const nin = ((R() * 3) | 0) + (K.rough > 0 && !dup ? (kd === 2 ? 2 : kd) : 0);
      for (let i = 0; i < nin; i++) {
        const a = slumps[0] ? Math.atan2(slumps[0][1], slumps[0][0]) + R.g() * 0.5 : R() * TAU;
        lump(after, p.hx + Math.cos(a) * W * 0.8, p.hz + Math.sin(a) * W * 0.8, R.r(0.01, 0.017), R.r(0.008, 0.018));
      }
    }
    if (K.phys > 0) {
      let rem = 0,
        mov = 0;
      for (const d of open.d) rem += d;
      for (let q = 0; q < after.u.length; q++) mov += after.u[q];
      const want =
        rem *
        PH.alpha(K.link > 0 ? fast * 0.4 : fast) *
        (1 + 0.6 * K.trot * fast) *
        sp4 *
        (dup ? 0.4 : 1) *
        (bystander ? 0.3 : 1) *
        (1 - 0.8 * nearL);
      if (mov > 0) {
        const g = clamp(want / mov, 0.5, 1.6);
        for (let q = 0; q < after.u.length; q++) after.u[q] = Math.min(K.spoilMax, after.u[q] * g);
        mov *= g;
      }
      if (V2 && mov * cs * cs > 0.0002) {
        const g = 0.0002 / (mov * cs * cs);
        for (let q = 0; q < after.u.length; q++) after.u[q] *= g;
        mov *= g;
      }
      if (!p.pre && faint > 0.5) {
        PS.n++;
        PS.sum += dep;
        PS.lo = Math.min(PS.lo, dep);
        PS.hi = Math.max(PS.hi, dep);
        PS.rem += rem * cs * cs;
        PS.mov += mov * cs * cs;
      }
    }
    apply(p.pre ? p.t0 : tOff + 0.03, 0.15, after);
  }
  function buildPit() {
    const pr = K.pitR,
      n = Math.ceil((2 * pr) / cs),
      NN = n * n;
    const i0 = Math.floor((dive.x - pr - xa) / cs),
      j0 = Math.floor((dive.z - pr - za) / cs);
    const gi = (q) => (j0 + ((q / n) | 0)) * nx + i0 + (q % n);
    const wx = (q) => xa + (i0 + (q % n) + 0.5) * cs,
      wz = (q) => za + (j0 + ((q / n) | 0) + 0.5) * cs;
    const loc = (x, z) => {
      const a = Math.floor((x - xa) / cs) - i0,
        b = Math.floor((z - za) / cs) - j0;
      return a < 0 || b < 0 || a >= n || b >= n ? -1 : b * n + a;
    };
    const base = new Float32Array(NN);
    for (let q = 0; q < NN; q++) base[q] = A.G(wx(q), wz(q));
    const [dx, dz] = dive.dir,
      ma = Math.atan2(dz, dx);
    const smp = A.samples(0.012, (pt) => pt !== PART.tail),
      o = [0, 0, 0];
    const tEnd = Math.min(A.duration, dive.clear + 0.4);
    const raw = new Float32Array(NN),
      tHit = new Float32Array(NN).fill(1e9);
    let cx = 0,
      cz = 0,
      cw = 0;
    const disc = [0.016, 0.022].map((r) => {
      const o2 = [],
        rc = Math.min(5, Math.ceil(r / cs));
      for (let b = -rc; b <= rc; b++)
        for (let a = -rc; a <= rc; a++) {
          const dd = Math.hypot(a, b) * cs;
          if (dd <= r) o2.push(b * n + a, dd * 0.6);
        }
      return o2;
    });
    for (let i = A.idx(dive.t - 0.05); i <= A.idx(tEnd); i += A.time(i) < dive.t + 0.2 ? 1 : 3) {
      const M = A.mat(i),
        t = A.time(i);
      for (const s of smp) {
        const leg = s.part === PART.leg,
          inf = Math.min(0.03, s.fur) * (leg ? 0.3 : 0.5);
        xp(M, s.b, s.p[0] + s.n[0] * inf, s.p[1] + s.n[1] * inf, s.p[2] + s.n[2] * inf, o);
        const q0 = loc(o[0], o[2]);
        if (q0 < 0) continue;
        const dep = base[q0] - o[1];
        if (dep <= 0.0) continue;
        if (leg && dep < 0.1) continue;
        if (dep > 0.12 && !leg) {
          cx += o[0] * dep;
          cz += o[2] * dep;
          cw += dep;
        }
        const ci = q0 % n,
          cj = (q0 / n) | 0,
          dsc = disc[leg ? 1 : 0],
          kk = leg ? 0.85 : 1;
        if (ci < 6 || cj < 6 || ci > n - 7 || cj > n - 7) continue;
        for (let z2 = 0; z2 < dsc.length; z2 += 2) {
          const q = q0 + dsc[z2],
            v = (dep - dsc[z2 + 1]) * kk;
          if (v > raw[q]) raw[q] = v;
          if (v > 0.04 && t < tHit[q]) tHit[q] = t;
        }
      }
    }
    if (cw > 0 && Math.hypot(cx / cw - dive.x, cz / cw - dive.z) < 0.35) {
      cx /= cw;
      cz /= cw;
    } else {
      cx = dive.x;
      cz = dive.z;
    }
    if (cw <= 0)
      for (let q = 0; q < NN; q++) {
        const ex = wx(q) - cx,
          ez = wz(q) - cz,
          r = Math.hypot((ex * dx + ez * dz) / 0.12, (-ex * dz + ez * dx) / 0.08);
        if (r < 1) {
          raw[q] = 0.25 * (1 - r * r * 0.7);
          tHit[q] = dive.t;
        }
      }
    const NA = 96,
      core = new Float32Array(NA);
    const at = (F, x, z) => {
      const q = loc(x, z);
      return q < 0 ? 0 : F[q];
    };
    for (let a = 0; a < NA; a++) {
      const an = (a / NA) * TAU,
        ux = Math.cos(an),
        uz = Math.sin(an);
      let r = 0.05;
      for (let s = 0.02; s < 0.32; s += 0.005) if (at(raw, cx + ux * s, cz + uz * s) > 0.11) r = s;
      core[a] = r;
    }
    const sm = (F, w) =>
      F.map((_, a) => {
        let s = 0;
        for (let k = -w; k <= w; k++) s += F[(a + k + NA) % NA];
        return s / (2 * w + 1);
      });
    const core2 = sm(sm(core, 6), 6);
    let rmean = 0;
    for (const r of core2) rmean += r / NA;
    const scaleR = clamp(0.1 / Math.max(rmean, 0.03), 0.75, 1.4);
    const ph = [R() * TAU, R() * TAU, R() * TAU];
    const bites = [
      [ma + Math.PI + R.g() * 0.3, 0.45, 0.07],
      [ma + R.r(0.9, 1.6), R.r(0.25, 0.4), 0.045],
      [ma - R.r(0.7, 1.5), R.r(0.2, 0.35), 0.035],
      [ma + R.g() * 0.3, 0.3, -0.01],
      [ma + Math.PI + R.r(0.8, 1.2), 0.25, 0.03],
    ];
    const adiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
    const biteAt = (an) => {
      let v = 0;
      for (const [ba, bw, bm] of bites) {
        const d = adiff(an, ba) / bw;
        v += bm * Math.exp(-d * d);
      }
      return v * (1 - 0.6 * K.round);
    };
    const outline = core2.map((r, a) => {
      const an = (a / NA) * TAU;
      const al = Math.cos(an - ma);
      const el = 1 - 0.7 * K.round;
      return (
        (mix(r, rmean, 0.5 * K.round) * scaleR + K.pitGrow) * (1 + (0.18 * al * al - 0.08) * el) +
        (0.016 * Math.sin(2 * an + ph[0]) + 0.014 * Math.sin(3 * an + ph[1]) + 0.008 * Math.sin(5 * an + ph[2])) *
          (1 - 0.4 * K.round)
      );
    });
    const BT = Float32Array.from({ length: NA }, (_, a) => biteAt((a / NA) * TAU));
    const outAt = (F, an) => {
      const f = ((((an / TAU) % 1) + 1) % 1) * NA,
        a = f | 0;
      return mix(F[a % NA], F[(a + 1) % NA], f - a);
    };
    const A1 = new Float32Array(NN),
      A2 = new Float32Array(NN),
      A3 = new Float32Array(NN),
      FR = new Float32Array(NN),
      FE = new Float32Array(NN),
      ED = new Float32Array(NN),
      AN = new Float32Array(NN),
      co = [0, 0, 0, 0, 0];
    for (let q = 0; q < NN; q++) {
      const x = wx(q),
        z = wz(q),
        ex = x - cx,
        ez = z - cz,
        r = Math.hypot(ex, ez),
        an = Math.atan2(ez, ex);
      AN[q] = an;
      if (r > 0.62) {
        ED[q] = r;
        continue;
      }
      A1[q] = N1(x, z, 6);
      A2[q] = N2(x, z, 16);
      A3[q] = gran(x, z, 32);
      cells((x + (A2[q] - 0.5) * 0.03) * 15, (z + (A1[q] - 0.5) * 0.05) * 15, S + 30, co);
      FR[q] = co[2] - 0.5 + 0.4 * (co[3] * Math.cos(co[2] * 40) + co[4] * Math.sin(co[2] * 40));
      FE[q] = 1 - ss(0, 0.3, co[1]);
      ED[q] =
        r - outAt(outline, an) + ((A2[q] - 0.5) * 0.05 + (A1[q] - 0.5) * 0.05 + FR[q] * 0.03) * (1 - 0.5 * K.round);
    }
    const zStop = PH.plunge(Math.max(1, -dive.v[1]));
    const PD =
      K.pitDepth *
      (K.phys > 0
        ? clamp((0.5 * (dive.deep || 0.25)) / 0.26 + (0.5 * zStop) / 0.23, 0.7, 1.2)
        : clamp((dive.deep || 0.25) / 0.26, 0.6, 1.2));
    const keep = new Float32Array(NN).fill(9);
    for (const s of steps) {
      if (s.t0 < dive.t - 0.1 || s.d > 0.12 || s.t0 > dive.clear + 3) continue;
      if (K.round > 0 && s.t1 - s.t0 < 1) continue;
      const q0 = loc(s.x, s.z);
      if (q0 < 0 || ED[q0] < (K.round > 0 ? 0.02 : -0.06)) continue;
      const rc = Math.ceil(0.16 / cs),
        ci = q0 % n,
        cj = (q0 / n) | 0;
      for (let b = -rc; b <= rc; b++)
        for (let a = -rc; a <= rc; a++) {
          const ii = ci + a,
            jj = cj + b;
          if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
          const q = jj * n + ii,
            v = 0.012 + Math.max(0, Math.hypot(a, b) * cs - 0.045 + (A2[q] - 0.5) * 0.03) * 2.2;
          if (v < keep[q]) keep[q] = v;
        }
    }
    const F = new Float32Array(NN),
      Fh = new Float32Array(NN),
      EH = new Float32Array(NN).fill(1);
    let skin = outline;
    if (K.snug > 0) {
      const sk0 = new Float32Array(NA);
      for (let t = dive.t + 0.12; t < dive.clear - 0.3; t += 0.1) {
        const M = A.at(t);
        for (const s of smp) {
          if (s.part === PART.leg) continue;
          xp(M, s.b, s.p[0], s.p[1], s.p[2], o);
          const q = loc(o[0], o[2]);
          if (q < 0 || Math.abs(base[q] - o[1]) > 0.025) continue;
          const ex = o[0] - cx,
            ez = o[2] - cz,
            rr = Math.hypot(ex, ez) + Math.min(0.04, s.fur) * 0.6;
          if (rr > 0.35) continue;
          const a = Math.floor(((((Math.atan2(ez, ex) / TAU) % 1) + 1) % 1) * NA) % NA;
          if (rr > sk0[a]) sk0[a] = rr;
        }
      }
      const sk1 = sk0.map((_, a) => {
        let m = 0;
        for (let k = -5; k <= 5; k++) m = Math.max(m, sk0[(a + k + NA) % NA]);
        return m;
      });
      skin = sm(sm(sk1, 4), 4).map((v, a) => (v > 0.03 ? Math.min(v, outline[a] + 0.02) : outline[a] * 0.8));
    }
    for (let q = 0; q < NN; q++) {
      if (ED[q] > 0.3) continue;
      const an = AN[q],
        bt = outAt(BT, an),
        sl = clamp(bt / 0.04, 0, 1);
      const floor = PD * (0.82 + 0.3 * A1[q]) * (0.75 + 0.25 * ss(0.02, -0.07, ED[q]));
      const run = (PD / K.pitSlope) * (0.75 + 0.5 * A1[q]) * (1 + 1.3 * sl * (1 - 0.5 * K.round));
      const e = ED[q] - Math.max(0, bt) * 0.8;
      const u = clamp((e + run * 0.55) / run, 0, 1);
      const prof = mix(1 - ss(0, 1, u), (1 - u) ** 1.6, 0.25 + 0.6 * sl);
      const sh = clamp((e - run * 0.2) / ((0.06 + 0.08 * A1[q]) * (1 - 0.4 * K.round)), 0, 1);
      const shoulder = K.lip * (1 - sh) ** 1.7;
      let d = Math.max(shoulder, shoulder + (floor - shoulder) * prof);
      const w = Math.sin(Math.PI * u);
      const sf = 1 - 0.7 * K.soft;
      d +=
        (FR[q] * 0.026 * K.big * sf + (A3[q] - 0.5) * 0.012 * sf) * w +
        (A2[q] - 0.5) * 0.025 * prof +
        ((A3[q] - 0.5) * 0.01 + FR[q] * 0.01) * (1 - sh) * sf;
      F[q] = Math.max(0, Math.min(d, keep[q]));
      const uh = clamp((ED[q] + 0.03) / 0.05, 0, 1);
      Fh[q] = Math.min(F[q] * 1.05, PD * 1.1 * (1 - ss(0, 1, uh)) + 0.006 * (1 - sh));
      if (K.open > 0) Fh[q] = Math.max(Fh[q], F[q] * K.open);
      if (raw[q] > 0.08) Fh[q] = Math.max(Fh[q], Math.min(raw[q], PD * 1.1) * (1 - ss(0.0, 0.04, ED[q])));
      if (K.snug > 0) {
        const eh = (EH[q] = Math.hypot(wx(q) - cx, wz(q) - cz) - outAt(skin, an) + (A2[q] - 0.5) * 0.03);
        Fh[q] = Math.max(F[q] * K.open, Math.min(F[q] * 1.1 + 0.01, PD * 1.1 * (1 - ss(0.0, 0.04 + K.snug, eh))));
      }
    }
    blur(F, n, n, 1);
    blur(F, n, n, 1);
    if (K.soft > 0.3) blur(F, n, n, 2);
    blur(Fh, n, n, 2);
    const H = Float32Array.from(F, (d) => -d),
      LO = new Float32Array(NN),
      CH = new Float32Array(NN);
    const hAt = (x, z) => {
      const q = loc(x, z);
      return q < 0 ? 0 : H[q] + LO[q] + CH[q];
    };
    const deposit = (T, x, z, r, h, hard, sink = 0) => {
      const ang = R() * TAU,
        el = R.r(1, 1.6),
        c = Math.cos(ang),
        sn = Math.sin(ang),
        E = Math.ceil((r * el * 1.3) / cs);
      const q0 = loc(x, z);
      if (q0 < 0) return;
      const ci = q0 % n,
        cj = (q0 / n) | 0,
        nf = 5 + ((R() * 3) | 0),
        Fc = Array.from({ length: nf }, (_, i) => {
          const a = ((i + R.r(-0.3, 0.3)) / nf) * TAU;
          return [Math.cos(a), Math.sin(a), R.r(0.7, 1)];
        });
      const ta = R.g() * 0.35,
        tb = R.g() * 0.35,
        ox = R() * 9,
        h0 = H[q0] + LO[q0] + CH[q0];
      for (let j = -E; j <= E; j++)
        for (let i = -E; i <= E; i++) {
          const ii = ci + i,
            jj = cj + j;
          if (ii < 1 || jj < 1 || ii >= n - 1 || jj >= n - 1) continue;
          const q = jj * n + ii,
            ex = wx(q) - x,
            ez = wz(q) - z,
            a = (ex * c + ez * sn) / el / r,
            b = (-ex * sn + ez * c) / r;
          let m = 0;
          for (const f of Fc) m = Math.max(m, (a * f[0] + b * f[1]) / f[2]);
          const nzv = N2(ex + ox, ez, 0.8 / r) - 0.5,
            qq = mix(Math.hypot(a, b), m * 0.95, hard) + nzv * 0.35;
          if (qq >= 1) continue;
          const e = 1 - Math.max(0, qq),
            prof = Math.sqrt(Math.min(1, e * mix(1.3, 2.4, hard)));
          const under = H[q] + LO[q],
            top = mix(under, h0, 0.6 * hard) + h * prof * clamp(0.9 + ta * a + tb * b + nzv * 0.4, 0.4, 1.3) - sink;
          const v = Math.min(top - under, h * 1.8) * ss(0, 0.25, e);
          if (v > T[q]) T[q] = v;
        }
    };
    const slide = (x, z, steps2, fr) => {
      for (let i = 0; i < steps2; i++) {
        const e = 0.015,
          gx = (hAt(x + e, z) - hAt(x - e, z)) / (2 * e),
          gz = (hAt(x, z + e) - hAt(x, z - e)) / (2 * e),
          g = Math.hypot(gx, gz);
        if (g < fr) break;
        x -= (gx / g) * 0.008 + R.g() * 0.003;
        z -= (gz / g) * 0.008 + R.g() * 0.003;
      }
      return [x, z];
    };
    const rimAt = (an) => outAt(outline, an) + Math.max(0, outAt(BT, an)) * 0.8 + 0.03;
    for (const [ba, bw, bm] of bites) {
      if (bm < 0.01) continue;
      for (let i = 0; i < 26; i++) {
        const an = ba + R.g() * bw,
          r = rimAt(an) * R.r(0.75, 1.0);
        const [x, z] = slide(cx + Math.cos(an) * r, cz + Math.sin(an) * r, 4 + ((R() * 10) | 0), 0.5);
        deposit(LO, x, z, R.r(0.025, 0.045), R.r(0.012, 0.025), 0);
      }
    }
    for (let it = 0; it < 12; it++)
      for (let j = 1; j < n - 1; j++)
        for (let i = 1; i < n - 1; i++) {
          const q = j * n + i;
          if (LO[q] <= 0) continue;
          for (const o2 of [1, -1, n, -n]) {
            const r2 = q + o2,
              dh = H[q] + LO[q] - H[r2] - LO[r2] - 0.75 * cs;
            if (dh > 0) {
              const m = Math.min(LO[q], dh * 0.2);
              LO[q] -= m;
              LO[r2] += m;
            }
          }
        }
    const chunks = [];
    for (let c = 0; c < K.chunks; c++) {
      const b = bites[(R() * bites.length) | 0],
        an = R() < 0.6 ? b[0] + R.g() * 0.4 : R() * TAU;
      const sz = (c < 7 ? R.r(0.04, 0.06) : 0.014 + 0.03 * R() ** 2.0) * K.big,
        r = rimAt(an) * R.r(0.7, 1.05);
      let [x, z] = slide(
        cx + Math.cos(an) * r,
        cz + Math.sin(an) * r,
        2 + ((R() * (c < 7 ? 8 : 14)) | 0),
        R.r(0.5, 1.3),
      );
      if (c % 5 === 4) {
        const rr = rimAt(an) * R.r(0.1, 0.5);
        x = cx + Math.cos(an) * rr;
        z = cz + Math.sin(an) * rr;
      }
      const h = sz * R.r(0.55, 0.85) * K.chunkH;
      deposit(CH, x, z, sz, h, R.r(0.3, 0.65) * (1 - 0.8 * K.soft));
      chunks.push([x, z, sz, h]);
    }
    for (let q = 0; q < NN; q++) {
      const lim = Math.max(0, F[q] - 0.02) * (0.6 - 0.25 * K.round) + 0.004;
      LO[q] = Math.min(LO[q], lim);
      CH[q] = Math.min(CH[q], lim);
    }
    blur(CH, n, n, 1);
    blur(CH, n, n, 1);
    if (K.soft > 0.3) blur(CH, n, n, 2);
    const pen = [];
    let tC = null,
      pmax = 0;
    for (let i = A.idx(dive.t - 0.2); i <= A.idx(dive.t + 0.6); i++) {
      const M = A.mat(i);
      let d = 0;
      for (let k = 0; k < smp.length; k += 2) {
        const s = smp[k];
        xp(M, s.b, s.p[0], s.p[1], s.p[2], o);
        const q = loc(o[0], o[2]);
        if (q >= 0) d = Math.max(d, base[q] - o[1]);
      }
      if (tC === null && d > 0.005) tC = A.time(i);
      if (tC !== null) {
        pmax = Math.max(pmax, d);
        pen.push([A.time(i), pmax]);
      }
    }
    if (tC === null || pmax < 0.03) {
      tC = dive.t;
      pmax = 0.25;
      pen.length = 0;
      for (let k = 0; k <= 36; k++) pen.push([tC + k / 60, 0.25 * (1 - Math.exp(-k / 5))]);
    }
    tContact = tC;
    const penAt = (t) => {
      if (t <= tC) return 0;
      const k = Math.min(pen.length - 1, Math.round((t - tC) * 60));
      return pen[k][1] / pmax;
    };
    {
      const s = stamp(),
        rr = [];
      for (let q = 0; q < NN; q++) {
        if (Fh[q] < 0.002) continue;
        put(s, gi(q), Fh[q], 0, 0.8 * ss(0.02, 0.1, Fh[q]), 0.3 * ss(0.004, 0.02, Fh[q]));
        rr.push(Math.hypot(wx(q) - cx, wz(q) - cz));
      }
      op(tC, 0.6, (f) => {
        const t = tC + f * 0.6,
          g = penAt(t),
          depth = g * pmax,
          front = 0.04 + 0.3 * ss(0.0, 0.95, g) + (f >= 1 ? 9 : 0);
        for (let q = 0; q < s.k.length; q++) {
          const k = s.k[q],
            d = Math.min(s.d[q], f >= 1 ? 9 : depth) * (1 - ss(front * 0.6, front, rr[q]));
          if (d > D[k] + 2e-4) {
            if (U[k] > 0 && d > 0.004) U[k] *= 1 - ss(0.002, 0.015, d - D[k]);
            D[k] = d;
            C[k] = Math.max(C[k], s.c[q] * g);
            L[k] = Math.max(L[k], s.l[q] * g);
            mark(k);
          }
        }
      });
    }
    const wrap = stamp(),
      wrap2 = stamp();
    for (let c = 0; c < (K.heap > 0 ? 30 : 60); c++) {
      const an = (c / (K.heap > 0 ? 30 : 60)) * TAU + R.g() * 0.08,
        r = outAt(outline, an) + R.r(-0.02, 0.03),
        sz = R.r(0.02, 0.04);
      const m = 0.35 + ss(0.35, 0.7, N1(Math.cos(an) * 0.25 + 3, Math.sin(an) * 0.25, 6));
      lump(
        c % 3 ? wrap : wrap2,
        cx + Math.cos(an) * r,
        cz + Math.sin(an) * r,
        sz,
        K.hug * m * R.r(0.4, 1.1),
        an + 1.57 + R.g() * 0.5,
        R.r(1.2, 2.0),
        0.3,
      );
    }
    if (K.pile > 0) {
      const R3 = rng(seed * 57 + 5),
        p1 = stamp(),
        p2 = stamp();
      const PL = Array.from({ length: 7 }, (_, i) => [(i / 7) * TAU + R3.g() * 0.3, R3.r(0.25, 0.5), R3.r(0.3, 1.3)]);
      const plAt = (an) => {
        let m = 0.2;
        for (const [la, lw, lm] of PL) {
          const d = adiff(an, la) / lw;
          m = Math.max(m, lm * Math.exp(-d * d));
        }
        return m;
      };
      const PF = new Float32Array(NN);
      const e0p = 0.015 + K.snug * 0.6;
      for (let q = 0; q < NN; q++) {
        const e = EH[q] - e0p;
        if (e < -0.04 || e > 0.2) continue;
        const m = plAt(AN[q]);
        PF[q] =
          K.pile * m * ss(-0.03, 0.02, e) * (1 - ss(0.02, 0.07 + 0.1 * m * (0.5 + A1[q]), e)) * (0.3 + 1.4 * A2[q]);
      }
      blur(PF, n, n, 2);
      for (let q = 0; q < NN; q++)
        if (PF[q] > 0.001) put(p1, gi(q), 0, PF[q] + Fh[q] * ss(0, 0.006, PF[q]), 0, 0.8 * ss(0, 0.008, PF[q]));
      for (let c = 0; c < 36; c++) {
        const an = R3() * TAU,
          m = plAt(an),
          r = outAt(skin, an) + e0p + R3.r(0.0, 0.08),
          sz = R3.r(0.025, 0.05);
        const x = cx + Math.cos(an) * r,
          z = cz + Math.sin(an) * r,
          q = loc(x, z);
        if (q < 0) continue;
        if (Fh[q] > 0.02) continue;
        lump(
          c % 3 ? p1 : p2,
          x,
          z,
          sz,
          PF[q] + Fh[q] * 0.5 + K.pile * m * R3.r(0.3, 0.6),
          an + 1.57 + R3.g() * 0.6,
          R3.r(1.1, 1.8),
          0,
        );
      }
      apply(tC + 0.03, 0.2, p1);
      apply(mix(dive.t, dive.clear, 0.35), 0.3, p2);
      const pk2 = [...new Set([...p1.k, ...p2.k])];
      let u0 = null;
      op(dive.clear - 0.4, 0.3, (f) => {
        u0 ||= pk2.map((k) => U[k]);
        for (let q = 0; q < pk2.length; q++) {
          U[pk2[q]] = Math.min(U[pk2[q]], u0[q] * (1 - f));
          mark(pk2[q]);
        }
      });
    } else {
      apply(tC + 0.03, 0.15, wrap);
      apply(mix(dive.t, dive.clear, 0.4), 0.3, wrap2);
    }
    const fin = stamp(),
      deb = stamp();
    for (let q = 0; q < NN; q++) {
      const d = F[q];
      if (d < 0.0015) continue;
      const loose = clamp(0.35 + LO[q] * 30 + CH[q] * 20 + (A2[q] - 0.5), 0, 1) * ss(0.002, 0.015, d);
      put(fin, gi(q), Math.max(d, Fh[q] * 0.8), 0, 0.85 * ss(0.03, 0.12, d) * (1 - ss(0, 0.02, LO[q] + CH[q])), loose);
      const u = LO[q] + CH[q] + Math.max(0, Fh[q] - d) * 0.8;
      if (u > 0.001) put(deb, gi(q), 0, u, 0, 0);
    }
    apply(dive.clear - 0.35, 0.4, fin);
    apply(dive.clear - (K.pile > 0 ? 0.1 : 0.15), 0.4, deb);
    const spoil = stamp(),
      spoil2 = stamp(),
      sd = R() < 0.5 ? 1 : -1;
    const lobes = [
      [ma + Math.PI - sd * R.r(0.6, 1.1), R.r(0.5, 0.7), 1.0],
      [ma + sd * R.r(0.3, 1.0), R.r(0.35, 0.5), 0.7],
    ];
    for (let q = 0; q < NN; q++) {
      const ex = wx(q) - cx,
        ez = wz(q) - cz,
        r = Math.hypot(ex, ez);
      if (r > 0.6) continue;
      const an = AN[q];
      let m = 0;
      for (const [la, lw, lm] of lobes) {
        const d = adiff(an, la) / lw;
        m += lm * Math.exp(-d * d);
      }
      if (m < 0.1) continue;
      const e = r - rimAt(an) + (A2[q] - 0.5) * 0.04,
        len2 = (0.06 + 0.1 * A1[q]) * (0.6 + 0.6 * m);
      if (e < -0.01 || e > len2) continue;
      const prof = ss(-0.01, 0.03, e) * (1 - ss(0.03, len2, e));
      const h = K.pitSpoil * Math.min(1.2, m) * prof * clamp(0.3 + 1.2 * A3[q] + 0.3 * FR[q], 0, 1.4);
      if (h > 0.001) put(spoil, gi(q), 0, h, 0, 0.7 * ss(0, 0.006, h));
    }
    const groups = [
      [lobes[0][0], 1],
      [lobes[1][0], 0.6],
      [ma + Math.PI + sd * R.r(0.5, 1.2), 0.5],
      [R() * TAU, 0.3],
    ];
    for (const [ga, gw] of groups)
      for (let c = 0; c < 45 * gw * (K.heap > 0 ? 0 : 1); c++) {
        const an = ga + R.g() * 0.35,
          r = rimAt(an) + 0.01 - Math.log(1 - R() * 0.95) * 0.06;
        const sz = 0.009 * Math.pow(1 - R() * (1 - Math.pow(0.028 / 0.009, -2.2)), -1 / 2.2);
        const x = cx + Math.cos(an) * r,
          z = cz + Math.sin(an) * r,
          q = loc(x, z);
        if (q < 0 || keep[q] < 0.05) continue;
        lump(c % 3 ? spoil : spoil2, x, z, sz * 1.3, sz * R.r(0.45, 0.7), an + R.g(), R.r(1, 1.6), 0.2 * (1 - K.soft));
      }
    if (K.pile > 0) {
      apply(dive.clear - 0.1, 0.35, spoil);
      apply(dive.clear - 0.1, 0.3, spoil2);
    } else {
      apply(dive.clear - 0.3, 0.35, spoil);
      apply(tC + 0.1, 0.25, spoil2);
    }
    let HP = new Float32Array(NN);
    if (K.heap > 0) {
      const hp = stamp(),
        hp2 = stamp(),
        R2 = rng(seed * 31 + 77);
      const HL = [
        [ma + 0.3 + R2.g() * 0.2, 0.55, 1.0],
        [ma + 1.7 + R2.g() * 0.2, 0.45, 0.85],
        [ma - 1.3 + R2.g() * 0.2, 0.5, 0.9],
        [ma + Math.PI - 0.8, 0.35, 0.55],
      ];
      for (let q = 0; q < NN; q++) {
        const ex = wx(q) - cx,
          ez = wz(q) - cz,
          r = Math.hypot(ex, ez);
        if (r > 0.62) continue;
        const an = AN[q];
        let m = 0.12;
        for (const [la, lw, lm] of HL) {
          const d = adiff(an, la) / lw;
          m = Math.max(m, lm * Math.exp(-d * d));
        }
        const e = ED[q] - 0.05 + (A1[q] - 0.5) * 0.05,
          len2 = 0.1 + 0.1 * A1[q] * (0.5 + m);
        if (e < -0.02 || e > len2) continue;
        const prof = ss(-0.02, 0.05, e) * (1 - ss(0.05, len2, e));
        HP[q] = K.heap * m * prof * (0.35 + 1.3 * A2[q]) * ss(0.02, 0.1, keep[q]);
      }
      blur(HP, n, n, 3);
      blur(HP, n, n, 2);
      for (let q = 0; q < NN; q++) {
        const h = HP[q] * (0.9 + 0.2 * A3[q]);
        if (h > 0.001) put(hp, gi(q), 0, h + Math.max(F[q], Fh[q]) * ss(0, 0.008, h), 0, 0.7 * ss(0, 0.008, h));
      }
      for (let c = 0; c < 28; c++) {
        const [la, lw] = HL[c % HL.length],
          an = la + R2.g() * lw,
          r = rimAt(an) + R2.r(0.05, 0.15),
          sz = R2.r(0.025, 0.05);
        const x = cx + Math.cos(an) * r,
          z = cz + Math.sin(an) * r,
          q = loc(x, z);
        if (q < 0 || keep[q] < 0.05) continue;
        lump(hp2, x, z, sz, HP[q] + K.heap * R2.r(0.25, 0.5), an + 1.57 + R2.g() * 0.5, R2.r(1.1, 1.7), 0);
      }
      if (K.pile > 0) {
        apply(dive.clear - 0.12, 0.4, hp);
        apply(dive.clear - 0.05, 0.4, hp2);
      } else {
        apply(tC + 0.03, 0.16, hp);
        apply(tC + 0.1, 0.3, hp2);
      }
    }
    let ravg = 0,
      rmax = 0;
    for (let a = 0; a < NA; a++) {
      const r = rimAt((a / NA) * TAU);
      ravg += r / NA;
      rmax = Math.max(rmax, r);
    }
    let vol = 0,
      hvol = 0;
    for (let q = 0; q < NN; q++) {
      vol += F[q] * cs * cs;
      hvol += HP[q] * cs * cs;
    }
    return {
      stop: zStop,
      vol,
      hvol,
      cx,
      cz,
      ravg,
      rmax,
      rmean,
      depth: PD,
      depthAt: (x, z) => at(F, x, z),
      heapAt: (x, z) => at(HP, x, z),
      chunks,
    };
  }
  const drifts = [];
  if (K.drift > 0) {
    const cand = all
      .filter((p) => !p.pre && p.tracked)
      .map((p) => {
        if (V2 && (p.d < 0.005 || p.t1 < A.edit.t0 - 3 || p.t0 > A.edit.t1 + 1)) return { a: 0 };
        const held = ss(0.3, 1.2, p.t1 - p.t0),
          post = dive && p.t0 > dive.t - 0.1 && p.t0 < (V2 ? dive.leave + 0.3 : dive.clear + 3) ? 1 : 0;
        return { x: p.x, z: p.z, a: K.drift * clamp((0.062 - p.d) / 0.025, 0, 1) * Math.max(held, post) };
      })
      .filter((c) => c.a > 0.003);
    for (const c of cand) {
      const g = drifts.find((d) => Math.hypot(d.x / d.n - c.x, d.z / d.n - c.z) < 0.4);
      if (g) {
        g.x += c.x;
        g.z += c.z;
        g.n++;
        g.a = Math.max(g.a, c.a);
        g.m.push(c);
      } else drifts.push({ x: c.x, z: c.z, n: 1, a: c.a, m: [c] });
    }
  }
  if (V2) drifts.sort((a, b) => b.a * b.n - a.a * a.n);
  const swells = drifts.slice(0, 3).map((d) => {
    const x = d.x / d.n,
      z = d.z / d.n;
    let r = 0;
    for (const c of d.m) r = Math.max(r, Math.hypot(c.x - x, c.z - z));
    return [x, z, r + 0.3, d.a];
  });
  if (K.walk > 0 && V2) {
    const W8 = [],
      cand = steps.filter(
        (s) =>
          s.tracked &&
          s.t1 > A.edit.t0 - 0.3 &&
          s.t0 < A.edit.t1 - 1.5 &&
          s.d < 0.12 &&
          !(dive && Math.hypot(s.x - dive.x, s.z - dive.z) < 0.6),
      );
    const room = 9 - swells.length;
    let gapW = 0.7;
    for (let it = 0; it < 8; it++) {
      W8.length = 0;
      for (const s of cand) {
        if ([...swells, ...W8].some((w) => Math.hypot(w[0] - s.x, w[1] - s.z) < gapW)) continue;
        W8.push([s.x, s.z, Math.max(0.75, gapW * 1.05), K.walk * clamp((0.07 - s.d) / 0.02, 0.8, 1.3)]);
      }
      if (W8.length <= room || gapW >= 1.4) break;
      gapW *= 1.12;
    }
    swells.push(...W8.slice(0, room));
  } else if (K.walk > 0) {
    const W8 = [];
    for (const s of steps) {
      if (!s.tracked || s.t1 < 2.5 || s.t0 > 18 || s.d > 0.12 || (dive && Math.hypot(s.x - dive.x, s.z - dive.z) < 0.6))
        continue;
      if ([...swells, ...W8].some((w) => Math.hypot(w[0] - s.x, w[1] - s.z) < 0.7)) continue;
      W8.push([s.x, s.z, 0.75, K.walk]);
    }
    swells.push(...W8.slice(0, 9 - swells.length));
  }
  ops.sort((a, b) => a.t - b.t);
  const snaps = [new Uint32Array(1024)],
    keys = new Array(NT),
    lastK = new Float64Array(NT).fill(-1e9),
    lastI = new Int32Array(NT);
  const cap = Math.max(K.spoil * 1.5 + 0.012, 0.0375, K.heap * 1.5);
  const hOf = (k) => {
    const h = U[k] - Math.min(D[k], G[k]);
    return h > cap * 0.6 ? cap * 0.6 + cap * 0.6 * (1 - Math.exp(-(h - cap * 0.6) / (cap * 0.6))) : h;
  };
  const snap = (ti) => {
    const s = new Uint32Array(1024),
      i0 = (ti % tnx) * 32,
      j0 = ((ti / tnx) | 0) * 32;
    for (let o = 0; o < 1024; o++) {
      const k = (j0 + (o >> 5)) * nx + i0 + (o & 31),
        g = D[k] > G[k] ? G[k] / D[k] : 1;
      s[o] = pack(hOf(k), C[k] * g, L[k] * (0.4 + 0.6 * g));
    }
    snaps.push(s);
    return snaps.length - 1;
  };
  const HZ = 12;
  let tPrev = -1e9;
  const flush = (t) => {
    for (const ti of touched) {
      dirty[ti] = 0;
      const K2 = (keys[ti] ||= []);
      if (lastK[ti] < tPrev - 1e-6) K2.push(tPrev, lastI[ti]);
      lastI[ti] = snap(ti);
      lastK[ti] = t;
      K2.push(t, lastI[ti]);
    }
    touched.length = 0;
    tPrev = t;
  };
  let oi = 0,
    act = [];
  while (oi < ops.length && ops[oi].t < A.t0 - 1) ops[oi++].run(1);
  tPrev = A.t0 - 2.1;
  flush(A.t0 - 2);
  const clock = [];
  for (let f = 0; A.t0 + f / HZ <= A.duration + 0.5; f++) clock.push(A.t0 + f / HZ);
  if (tContact !== null) {
    for (let k = 0; k <= 24; k += 2) clock.push(tContact + k / 60);
    clock.sort((a, b) => a - b);
  }
  for (let f = 0; f < clock.length; f++) {
    const t = clock[f];
    if (t - tPrev < 0.01) continue;
    while (oi < ops.length && ops[oi].t <= t) act.push(ops[oi++]);
    if (!act.length) {
      if (oi >= ops.length) break;
      tPrev = t;
      continue;
    }
    for (const o of act) o.run(clamp((t - o.t) / o.dur, 0, 1));
    act = act.filter((o) => t < o.t + o.dur);
    flush(t);
  }
  const tileOff = new Uint32Array(NT + 1);
  let nk = 0;
  for (let i = 0; i < NT; i++) {
    tileOff[i] = nk;
    nk += (keys[i]?.length || 0) / 2;
  }
  tileOff[NT] = nk;
  const keyT = new Float32Array(Math.max(1, nk)),
    keyI = new Uint32Array(Math.max(1, nk));
  let o = 0;
  for (let i = 0; i < NT; i++)
    if (keys[i])
      for (let q = 0; q < keys[i].length; q += 2) {
        keyT[o] = keys[i][q];
        keyI[o++] = keys[i][q + 1];
      }
  const data = new Uint32Array(snaps.length * 1024);
  snaps.forEach((s, i) => data.set(s, i * 1024));
  const final = new Float32Array(NC);
  for (let k = 0; k < NC; k++) final[k] = U[k] - D[k];
  return makeCache({
    x0: xa,
    z0: za,
    cell: cs,
    nx,
    nz,
    tnx,
    tnz,
    tileOff,
    keyT,
    keyI,
    data,
    clumps: new Float32Array(0),
    count: 0,
    final,
    pit,
    swells,
    stats: {
      phys: PS.n
        ? {
            depth: [PS.lo, PS.sum / PS.n, PS.hi].map((v) => +v.toFixed(3)),
            removedL: +(PS.rem * 1000).toFixed(1),
            displaced: +(PS.mov / PS.rem).toFixed(3),
            contact: tContact,
            stop: pit && +pit.stop.toFixed(3),
            pitL: pit && +(pit.vol * 1000).toFixed(1),
            heapL: pit && +(pit.hvol * 1000).toFixed(1),
          }
        : undefined,
      prints: placed.length,
      snaps: snaps.length,
      keys: nk,
      bytes: data.byteLength,
      ms: Math.round(performance.now() - T0),
      pit: pit && {
        x: +pit.cx.toFixed(3),
        z: +pit.cz.toFixed(3),
        core: +pit.rmean.toFixed(3),
        r: +pit.ravg.toFixed(3),
        rmax: +pit.rmax.toFixed(3),
      },
    },
  });
}
