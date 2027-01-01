import { skyAt } from './sky.js';

export const HZ = 10;

const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const u = cl((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};

export function viewOf(c) {
  const f = nrm(sub(c.target, c.position)),
    r = nrm(cross(f, [0, 1, 0])),
    u = cross(r, f),
    ty = Math.tan(((c.fovY || 52) * Math.PI) / 360);
  return { p: Array.from(c.position), f, r, u, ty, tx: (ty * 16) / 9 };
}
export const proj = (q, c) => {
  const d = sub(q, c.p),
    z = dot(d, c.f);
  return [dot(d, c.r) / z / c.tx, dot(d, c.u) / z / c.ty, z];
};
const inView = (c, x, y, z) => add(add(add(c.p, c.f, z), c.r, x * c.tx * z), c.u, y * c.ty * z);

export function spans(SHOTS, cut) {
  return SHOTS.map((sh, i) => {
    const t0 = sh.t0 ?? sh.start ?? sh.from;
    let t1 = sh.t1 ?? sh.end ?? sh.to;
    if (t1 === undefined && (sh.len ?? sh.dur ?? sh.duration ?? sh.length) !== undefined)
      t1 = t0 + (sh.len ?? sh.dur ?? sh.duration ?? sh.length);
    if (t1 === undefined) {
      const b = cut?.shots?.find((q) => Math.abs(q.start - t0) < 1e-3);
      t1 = b ? b.end : t0 + 7;
    }
    return { i, t0, t1, sh };
  }).filter((s) => Number.isFinite(s.t0) && s.t1 > s.t0);
}

export const BAKE = {
  count: 560,
  near: 9,
  large: 3,
  z0: 3.3,
  z1: 9.5,
  zb: 1.0,
  grouped: 0.86,
  vary: 0.3,
  turb: 0.09,
  fast: 250,
  size: 1.0,
  g0: 0.75,
  g1: 1.6,
  water: 0.9,
  scale: 1,
  patch: 1.8,
  spread: 1,
  heave: 0.7,
  regions: 6,
  gather: 0.6,
  loose: 0.1,
  tight: 0.95,
  members: 14,
  loosen: 1,
  room: 1,
  manta: 1,
  banks: 0.5,
  steady: 0.85,
  crowd: 0.3,
  side: 0.6,
  stray: 10,
  mixed: 0,
  amp: 1,
  seed: 0,
};

export const FADE = [2.0, 3.3, 9.5, 12.5];

export const KEEP = { ax: [0.5, 0.27, 0.36], ahead: 0.05, r0: 0.7, r1: 1.45, floor: 0.12 };

export function keepOf(b, k = 1) {
  const sp = (b.span || 3.5) * Math.max(k, 0.05),
    f = nrm(b.fwd || [0, 0, 1]);
  let up = b.up || [0, 1, 0],
    r = cross(f, up);
  if (len(r) < 1e-3) r = cross(f, [1, 0, 0]);
  r = nrm(r);
  up = cross(r, f);
  return {
    c: add(b.pos, f, (b.span || 3.5) * KEEP.ahead),
    ax: [mul(r, 1 / (KEEP.ax[0] * sp)), mul(up, 1 / (KEEP.ax[1] * sp)), mul(f, 1 / (KEEP.ax[2] * sp))],
  };
}

export function gapTo(K, o, V) {
  const d = sub(o, K.c),
    q = K.ax.map((a) => dot(a, d)),
    w = K.ax.map((a) => dot(a, V));
  const s = -dot(q, w) / Math.max(dot(w, w), 1e-9);
  return s < 0 ? 9 : len(add(q, w, s));
}
export const awayOf = (g) => KEEP.floor + (1 - KEEP.floor) * ss(KEEP.r0, KEEP.r1, g);
export const fadeOf = (z) => ss(FADE[0], FADE[1], z) * (1 - ss(FADE[2], FADE[3], z));

export function bakeShot(span, env, O = BAKE) {
  O = { ...BAKE, ...O };
  const MX = O.mixed > 0 ? 1 : 0,
    mx = (a, b) => (MX ? b : a);
  const { t0, t1, i: id } = span,
    dur = t1 - t0,
    NF = Math.round(dur * HZ) + 1,
    dt = 1 / HZ;
  let seed = (977 + Math.round(t0 * 10) * 31 + id + Math.round(O.seed) * 7919) >>> 0;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rr = (a, b) => a + (b - a) * rnd(),
    gs = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.73,
    rdir = () => nrm([gs(), gs(), gs()]);
  const NC = 12,
    tk = (k) => t0 + Math.min(dur - 0.01, (dur * (k + 0.5)) / NC),
    fk = (k) => cl(Math.round(((k + 0.5) / NC) * (NF - 1)), 0, NF - 1);
  const cams = Array.from({ length: NC }, (_, k) => viewOf(env.camera(tk(k))));
  const mid = viewOf(env.camera(t0 + dur / 2)),
    fpx = 360 / mid.ty;
  const clear = env.clear,
    sea = env.sea ?? 0,
    free = (p, m) => p[1] < sea - 1.2 && clear(p[0], p[1], p[2]) > m;
  const vel = (p, t, o) => {
    o[0] = o[1] = o[2] = 0;
    env.velocity(p, cl(t, t0, t1 - 0.01), o);
    if (!Number.isFinite(o[0] + o[1] + o[2])) o[0] = o[1] = o[2] = 0;
    return o;
  };
  let along = 0,
    across = 0;
  for (let k = 1; k < NC; k++) {
    const d = sub(cams[k].p, cams[k - 1].p),
      a = dot(d, mid.f);
    along += Math.abs(a);
    across += len(add(d, mid.f, -a));
  }
  along *= NC / (NC - 1);
  across *= NC / (NC - 1);
  const zm = Math.sqrt(O.z0 * O.z1);
  const GX = 32,
    GY = 18,
    OPEN = 14;
  const maps = cams.map((c) => {
    const M = new Float32Array(GX * GY);
    for (let j = 0; j < GY; j++)
      for (let i = 0; i < GX; i++) {
        const d = sub(inView(c, ((i + 0.5) / GX) * 2 - 1, 1 - ((j + 0.5) / GY) * 2, 1), c.p);
        let z = 1.0,
          hit = 99;
        while (z < OPEN + 2) {
          const e = clear(c.p[0] + d[0] * z, c.p[1] + d[1] * z, c.p[2] + d[2] * z);
          if (e < 0.3) {
            hit = z;
            break;
          }
          z += cl(e * 0.9, 0.35, 1.5);
        }
        M[j * GX + i] = hit;
      }
    return M;
  });
  const cell = (x, y) =>
    cl(Math.floor((0.5 - y * 0.5) * GY), 0, GY - 1) * GX + cl(Math.floor((x * 0.5 + 0.5) * GX), 0, GX - 1);
  const reefZ = (k, x, y) => maps[k][cell(x, y)];
  const skies = cams.map((c) => {
    const M = new Float32Array(GX * GY);
    for (let j = 0; j < GY; j++)
      for (let i = 0; i < GX; i++)
        M[j * GX + i] = skyAt(nrm(sub(inView(c, ((i + 0.5) / GX) * 2 - 1, 1 - ((j + 0.5) / GY) * 2, 1), c.p)));
    return M;
  });
  const seenSky = [];
  maps.forEach((M, k) =>
    M.forEach((z, q) => {
      if (z > OPEN) seenSky.push(skies[k][q]);
    }),
  );
  seenSky.sort((a, b) => a - b);
  const qs = (f, d) => (seenSky.length > 20 ? seenSky[Math.floor(f * (seenSky.length - 1))] : d);
  const g0 = cl(qs(0.65, 0.3), 0.3, 0.4),
    g1 = cl(Math.max(qs(0.93, 0.55), g0 + 0.2), 0.55, 0.75);
  const glare = (k, x, y) => ss(g0, g1, skies[k][cell(x, y)]);
  const PW = Array.from({ length: 5 }, () => [...mul(nrm([gs(), gs() * 1.3, gs()]), 6.28 / rr(3, 6)), rr(0, 6.28)]);
  const wave = (W, p) => {
    let v = 0;
    for (const w of W) v += Math.sin(w[0] * p[0] + w[1] * p[1] + w[2] * p[2] + w[3]);
    return v;
  };
  const patchy = (p) => cl(0.55 + 0.3 * O.patch * wave(PW, p), 0.06, 1);
  const SW = Array.from({ length: 6 }, () => [...mul(rdir(), 6.28 / rr(2.5, 5)), rr(0, 6.28)]);
  const shearAt = (p) => cl(wave(SW, p) / 1.7, -1.5, 1.5);
  const keep = cams.map((_, k) => env.mantas(tk(k)).map((b) => keepOf(b, O.manta)));
  const gapAt = (k, p) => {
    const c = cams[k],
      v = nrm(sub(p, c.p));
    let g = 9;
    for (const m of keep[k]) g = Math.min(g, gapTo(m, c.p, v));
    return g;
  };
  const beside = MX > 0 ? [] : (env.beside || []).filter((p) => p && Number.isFinite(p[0] + p[1] + p[2]));
  const lean = cams.map((c, k) => {
    const M = new Float32Array(GX * GY),
      src = [];
    for (const p of beside) {
      const q = proj(p, c);
      if (q[2] > 2 && q[2] < 22 && Math.abs(q[0]) < 1.25 && Math.abs(q[1]) < 1.25)
        src.push([q[0], q[1], cl(9 / q[2], 0.7, 1.3)]);
    }
    if (!beside.length)
      for (let j = 0; j < GY; j += 2)
        for (let i = 0; i < GX; i += 2)
          if (maps[k][j * GX + i] < 11 && j < GY - 3)
            src.push([((i + 0.5) / GX) * 2 - 1, 1 - ((j + 0.5) / GY) * 2, 0.8]);
    const asp = c.tx / c.ty;
    for (let j = 0; j < GY; j++)
      for (let i = 0; i < GX; i++) {
        const x = ((i + 0.5) / GX) * 2 - 1,
          y = 1 - ((j + 0.5) / GY) * 2;
        let g = 9;
        for (const s of src) g = Math.min(g, Math.hypot((x - s[0]) * asp, (y - s[1]) * 1.1) / s[2]);
        M[j * GX + i] = 1 - ss(0.2, 0.95, g);
      }
    return M;
  });
  const leanAt = (k, x, y) => lean[k][cell(x, y)];
  function spot(k, z0, z1, { y0 = -0.85, y1 = 0.95, sx = 1.06, m = 0.3, floor = 0.06, water = O.water } = {}) {
    const c = cams[k],
      wantOpen = rnd() < water;
    for (let i = 0; i < 80; i++) {
      const x = rr(-sx, sx),
        y = rr(y0, y1),
        rz = reefZ(k, x, y),
        open = rz > OPEN;
      if (i < 60 && open !== wantOpen) continue;
      const w = (open ? Math.max(floor, 1 - glare(k, x, y)) : 1) * (1 - O.banks * (1 - leanAt(k, x, y)));
      if (i < 70 && rnd() > w) continue;
      const top = Math.min(z1, rz - 0.7),
        bot = Math.min(z0, Math.max(z0 * 0.8, top - 1));
      if (top < bot + 0.2) continue;
      const z = bot * Math.pow(top / bot, Math.pow(rnd(), O.zb)),
        p = inView(c, x, y, z);
      if (!free(p, m)) continue;
      if (i < 50 && rnd() > patchy(p)) continue;
      if (i < 65 && rnd() > ss(0.7, 1.35, gapAt(k, p))) continue;
      return { p, z, c, k };
    }
    return null;
  }
  const NS = 60,
    acc = [[0, 0, 0]],
    v3 = [0, 0, 0];
  {
    const probes = [
      [0, 0],
      [-0.5, -0.2],
      [0.5, -0.2],
      [0, -0.4],
    ].map(([x, y]) => inView(mid, x, y, zm));
    for (let j = 0; j < NS; j++) {
      let s = [0, 0, 0];
      for (const q of probes) {
        vel(q, t0 + ((j + 0.5) / NS) * dur, v3);
        s = add(s, [v3[0], v3[1] * O.heave, v3[2]], 0.8 / probes.length);
      }
      acc.push(add(acc[j], s, dur / NS));
    }
  }
  const driftAt = (u) => sub(acc[cl(Math.round(u * NS), 0, NS)], acc[NS >> 1]);
  const sideC = [[0, 0, 0]],
    slideV = new Float32Array(NF);
  let sliding = 0;
  {
    const sv = new Float32Array(NF);
    let net = 0;
    const vc = Array.from({ length: NF }, (_, f) => viewOf(env.camera(t0 + Math.min(dur - 0.01, f * dt))));
    for (let f = 0; f < NF - 1; f++) {
      for (const [x, y] of [
        [0, -0.2],
        [-0.5, -0.3],
        [0.5, -0.3],
      ])
        sv[f] += ((proj(inView(vc[f], x, y, zm), vc[f + 1])[0] - x) * 640) / dt / 3;
      net += sv[f] / (NF - 1);
    }
    sliding = O.side > 0 ? ss(30, 70, Math.abs(net)) : 0;
    let cut = 0;
    for (let f = 0; f < NF - 1; f++) {
      let s = 0,
        w = 0;
      for (let g = Math.max(0, f - 12); g <= Math.min(NF - 2, f + 12); g++) {
        s += sv[g];
        w++;
      }
      s /= w;
      const k = sliding * O.side * ss(20, 90, Math.abs(s)),
        d = (-s * k * dt * zm) / fpx;
      slideV[f] = s * (1 - k) * sliding;
      cut += Math.abs(d);
      sideC.push(add(sideC[f], vc[f].r, d));
    }
    slideV[NF - 1] = slideV[NF - 2];
    across = Math.max(0, across - cut);
  }
  const drift = cams.map((_, k) =>
    sliding > 0 ? add(driftAt((k + 0.5) / NC), sub(sideC[fk(k)], sideC[NF >> 1])) : driftAt((k + 0.5) / NC),
  );
  const offK = cams.map((c) => {
    const d = sub(c.p, mid.p);
    return [dot(d, mid.r) / zm / mid.ty, dot(d, mid.u) / zm / mid.ty];
  });
  const lay = (k, p) => {
    const d = sub(sub(p, drift[k]), cams[k].p),
      z = dot(d, mid.f);
    return [dot(d, mid.r) / z / mid.ty + offK[k][0], dot(d, mid.u) / z / mid.ty + offK[k][1], z];
  };
  const unlay = (k, a, b, z) =>
    add(
      add(add(add(cams[k].p, mid.f, z), mid.r, (a - offK[k][0]) * mid.ty * z), mid.u, (b - offK[k][1]) * mid.ty * z),
      drift[k],
    );
  const S0 = [],
    L0 = [];
  for (let j = 0; j < 280 && O.gather > 0; j++) {
    const k = j % NC,
      q = spot(k, O.z0, O.z1, { y0: -0.75, y1: 0.85, m: 0.4, floor: 0.03 });
    if (!q) continue;
    const v = lay(k, q.p);
    if (v[2] > 1) {
      S0.push([v[0], v[1]]);
      const w = proj(q.p, q.c);
      L0.push(leanAt(k, w[0], w[1]));
    }
  }
  const nReg = Math.round(O.regions * cl(1 + across / (2 * zm * mid.tx), 1, 2.2));
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const nearest = (a) => {
    let b = 0;
    for (let c = 1; c < C0.length; c++) if (d2(a, C0[c]) < d2(a, C0[b])) b = c;
    return b;
  };
  const C0 = S0.length ? [S0[Math.floor(rnd() * S0.length)].slice()] : [];
  while (C0.length < Math.min(nReg, S0.length)) {
    const w = S0.map((a) => d2(a, C0[nearest(a)]) ** 1.5);
    let u = rnd() * w.reduce((x, y) => x + y, 0),
      j = 0;
    while (j < S0.length - 1 && (u -= w[j]) > 0) j++;
    C0.push(S0[j].slice());
  }
  for (let it = 0; it < 8 && C0.length; it++) {
    const A = C0.map(() => [0, 0, 0]);
    for (const a of S0) {
      const c = A[nearest(a)];
      c[0] += a[0];
      c[1] += a[1];
      c[2]++;
    }
    A.forEach((a, c) => {
      if (a[2]) C0[c] = [a[0] / a[2], a[1] / a[2]];
    });
  }
  const pull = C0.map(() => O.gather * rr(0.75, 1.25));
  const sideOf = C0.map(() => [0, 0]);
  S0.forEach((a, j) => {
    const s = sideOf[nearest(a)];
    s[0] += L0[j];
    s[1]++;
  });
  const rank = C0.map((_, c) => [c, rnd() + (2.2 * O.banks * sideOf[c][0]) / Math.max(1, sideOf[c][1])]).sort(
      (a, b) => b[1] - a[1],
    ),
    weight = [];
  rank.forEach(([c], r) => {
    const u = r / Math.max(1, rank.length);
    weight[c] = u < 0.34 ? rr(1.3, 1.6) : u < 0.67 ? rr(0.8, 1.0) : rr(0.4, 0.6);
  });
  const tuck = (k, p, c) => {
    const v = lay(k, p);
    if (v[2] < 1) return p;
    const f = 0.35 * pull[c];
    const q = unlay(k, v[0] + (C0[c][0] - v[0]) * f, v[1] + (C0[c][1] - v[1]) * f, v[2]);
    return free(q, 0.25) ? q : p;
  };
  function place(z0, z1, o) {
    let q = even(z0, z1, o);
    if (!q || !C0.length || rnd() < O.loose) return q;
    const k = q.k;
    let v = lay(k, q.p),
      c = nearest(v);
    for (let i = 0; i < 4 && rnd() * 1.5 > weight[c]; i++) {
      const q2 = spot(k, z0, z1, o);
      if (q2) {
        q = q2;
        v = lay(k, q.p);
        c = nearest(v);
      }
    }
    if (v[2] < 1) return q;
    const g = Math.min(0.9, pull[c]);
    for (const f of [g, g * 0.5]) {
      const p = unlay(k, v[0] + (C0[c][0] - v[0]) * f, v[1] + (C0[c][1] - v[1]) * f, v[2]);
      const w = proj(p, q.c);
      if (w[2] > 1.5 && reefZ(k, w[0], w[1]) > w[2] + 0.5 && free(p, o.m ?? 0.3) && gapAt(k, p) > 0.7)
        return { p, z: w[2], c: q.c, k, reg: c };
    }
    return { ...q, reg: c };
  }
  const sp1 = cl(O.spread, 0, 2),
    rLo = 1.0 - 0.2 * sp1,
    rHi = 6.2 + 2.0 * sp1,
    bend = 2.2 + 0.3 * sp1;
  const QA = [0, 0.3, 0.5, 0.65, 0.8, 0.92, 0.975, 1],
    RQ = [0.9, 1.0, 1.15, 2.3, 3.6, 4.3, 5.4, 7.0];
  const radOf = (u) => {
    let j = 0;
    while (j < QA.length - 2 && u > QA[j + 1]) j++;
    return RQ[j] + ((RQ[j + 1] - RQ[j]) * (u - QA[j])) / (QA[j + 1] - QA[j]);
  };
  const sizeOf = (z, u, g = 1) => {
    const r0 = Math.min(rHi * 1.1, rLo * Math.pow(rHi / rLo, Math.pow(u, bend)) * O.size * g * Math.pow(zm / z, 0.2));
    const r = MX > 0 ? Math.min(8, radOf(u) * O.size * g * Math.pow(zm / z, 0.2)) : r0;
    return (Math.sqrt(Math.max(0.05, r * r - 0.5) / 0.36) * z) / fpx;
  };
  const gainOf = (u = rnd()) => (MX > 0 ? 0.65 + 1.5 * Math.pow(u, 2.2) : O.g0 + O.g1 * Math.pow(u, 2.4));
  const own = (p, z) => ({
    pace: cl(1 + O.vary * (1.2 * cl(gs(), -1.8, 1.8) + 0.6 * shearAt(p)), 0.5, 1.6),
    wd: mul(rdir(), O.vary * rr(0.25, 0.6)),
    wf: rr(0.5, 1.1),
    sink: rr(-0.012, 0.012),
    hv: O.heave * rr(0.5, 1.4),
    lag: rr(-0.45, 0.45) * O.loosen,
    seed: rnd(),
    z,
  });
  let unit = 0;
  const speck = (p, z, k, kind, reg = -1, gu = rnd(), gsz = 1) => ({
    p,
    k,
    kind,
    unit,
    reg,
    size: 0,
    gsz,
    gain: gainOf(gu),
    ...own(p, z),
  });
  const P = [];
  const grow = cl(1 + along / 8 + across / (2 * zm * mid.tx), 1, 2.2);
  const NBAND = 3,
    have = new Float32Array(NC * NBAND),
    foot = new Float32Array(NC * NBAND),
    bestF = new Float32Array(NC * NBAND);
  const bandW = [0.36, 0.38, 0.26],
    b1 = O.z0 * Math.pow(O.z1 / O.z0, 0.36),
    b2 = O.z0 * Math.pow(O.z1 / O.z0, 0.72);
  let owed = 0;
  let openF = 0;
  const footOf = (k, p) => {
    foot.fill(0);
    let all = 1e-6;
    openF = 0;
    for (let j = 0; j < NC; j++) {
      const w = proj(add(p, sub(drift[j], drift[k])), cams[j]);
      if (w[2] > 1 && Math.abs(w[0]) < 1 && Math.abs(w[1]) < 1 && reefZ(j, w[0], w[1]) > w[2]) {
        const v = fadeOf(w[2]);
        foot[j * NBAND + (w[2] < b1 ? 0 : w[2] < b2 ? 1 : 2)] = v;
        if (MX > 0) {
          all += v;
          if (reefZ(j, w[0], w[1]) > OPEN && w[1] > -0.3 && w[1] < 0.7) openF += v * (1 - glare(j, w[0], w[1]));
        }
      }
    }
    openF /= all;
  };
  const even = (z0, z1, o) => {
    let q = null,
      best = -1e9;
    const want = rnd() < (o.water ?? O.water);
    const mean = owed / NC,
      tries = grow < 1.05 ? 1 : 6;
    for (let i = 0; i < tries; i++) {
      const k = Math.floor(rnd() * NC),
        c = spot(k, z0, z1, tries > 1 ? { ...o, water: want ? 1 : 0 } : o);
      if (!c) continue;
      footOf(k, c.p);
      let sc = 0,
        tot = 0;
      for (let j = 0; j < NC * NBAND; j++)
        if (foot[j] > 0) {
          const r = j - (j % NBAND);
          sc += foot[j] * (mean - have[r] - have[r + 1] - have[r + 2] + 1.5 * (mean * bandW[j % NBAND] - have[j]));
          tot += foot[j];
        }
      sc = sc / Math.max(tot, 0.5) + 0.03 * (mean + 20) * (tot / NC);
      if (O.banks > 0) {
        const w = proj(c.p, c.c);
        sc += 0.04 * O.banks * (mean + 20) * leanAt(k, w[0], w[1]);
      }
      if (MX > 0) sc += 0.08 * (mean + 20) * openF;
      if (sc > best) {
        best = sc;
        q = c;
        bestF.set(foot);
      }
    }
    return q;
  };
  const take = (n) => {
    for (let j = 0; j < NC * NBAND; j++) {
      have[j] += bestF[j] * n;
      owed += bestF[j] * n;
    }
  };
  const nNear = Math.round(O.near * cl(1 + along / 2.2 + across / 3, 1, 4)),
    nAll = Math.round(O.count * grow);
  let placed = 0,
    nearLeft = nNear,
    guard = 0;
  const nearAt = Array.from({ length: nNear }, (_, i) => Math.floor(((i + 0.3) / nNear) * nAll));
  while (placed < nAll && guard++ < nAll * 4) {
    while (nearLeft > 0 && placed >= nearAt[nNear - nearLeft]) {
      const k = Math.floor(((nNear - nearLeft) * 3 + 1) % NC);
      nearLeft--;
      const q = spot(k, 1.8, 2.8, { y0: -0.6, y1: 0.5, sx: 0.8, m: 0.4, floor: 0.05, water: 0.8 });
      if (q)
        P.push({
          p: q.p,
          k,
          kind: 2,
          unit: ++unit,
          reg: -1,
          size: 1,
          gain: rr(0.7, 1.4),
          ...own(q.p, q.z),
          pace: rr(0.85, 1.15),
          hv: O.heave * rr(0.3, 1.0),
        });
    }
    unit++;
    if (rnd() < O.grouped) {
      const q = place(O.z0, O.z1, { y0: -0.75, y1: 0.85, m: 0.4, floor: 0.03 });
      if (!q) continue;
      const k = q.k;
      const n = Math.min(nAll - placed, Math.max(3, Math.round(O.members * mx(0.4, 0.35) * Math.pow(mx(5, 6), rnd()))));
      take(n);
      const R =
          (0.14 + 0.11 * q.z) * O.tight * rr(mx(0.75, 0.65), mx(1.35, 1.4)) * Math.sqrt(0.4 + (0.6 * n) / O.members),
        el = rr(1.2, mx(2.0, 2.3)),
        gg = rr(mx(0.92, 0.9), mx(1.08, 1.1)),
        gsz = rr(mx(0.85, 0.8), mx(1.2, 1.25));
      const ang = rr(-0.8, 0.8),
        ax = nrm(add(add(mul(q.c.r, Math.cos(ang)), q.c.u, Math.sin(ang)), q.c.f, rr(-0.5, 0.5)));
      const ay = nrm(cross(q.c.f, ax)),
        az = cross(ax, ay),
        ph = rr(0, 6),
        fr = rr(1.0, 2.2),
        lop = rr(-0.5, 0.5),
        sub2 = rr(-1, 1) * 0.9;
      const o2 = rnd();
      let st = 7;
      while ([2, 3, 5, 7].some((d) => st % d === 0 && n % d === 0)) st += 2;
      const knots = [];
      if (MX > 0) {
        const nk = n < 8 ? 1 + (rnd() < 0.5 ? 1 : 0) : 2 + (rnd() < 0.5 ? 1 : 0);
        for (let j = 0; j < nk; j++)
          knots.push({
            u: j ? rr(-1.1, 1.1) : rr(-0.4, 0.4),
            w: j ? rr(-0.6, 0.6) : rr(-0.2, 0.2),
            s: rr(0.28, 0.5),
            wt: j ? rr(0.3, 0.8) : 1,
            pc: rr(0.85, 1.15),
          });
      }
      const kw = knots.reduce((s, e) => s + e.wt, 0);
      for (let i = 0; i < n; i++) {
        const reach = rnd() < 0.12 ? 1.7 : 1;
        let u = cl(gs(), -2.4, 2.4) * 0.75 * reach + lop;
        if (rnd() < 0.3) u = u * 0.6 + sub2;
        let w = cl(gs(), -2.4, 2.4) * 0.7 * reach,
          kn = null;
        if (MX > 0 && rnd() < 0.72) {
          let x = rnd() * kw;
          kn = knots[0];
          for (const e of knots) {
            if ((x -= e.wt) <= 0) {
              kn = e;
              break;
            }
          }
          u = kn.u + lop * 0.5 + cl(gs(), -2, 2) * kn.s;
          w = kn.w + cl(gs(), -2, 2) * kn.s;
        }
        let p = add(
          add(add(q.p, ax, u * R * el), ay, (w + Math.sin(u * fr + ph) * 0.35) * R),
          az,
          cl(gs(), -2.2, 2.2) * mx(1.9, 1.6) * R,
        );
        if (!free(p, 0.25)) p = add(q.p, sub(p, q.p), 0.4);
        if (q.reg !== undefined) p = tuck(k, p, q.reg);
        const gu = (o2 + (((i * st) % n) + rnd()) / n) % 1;
        const zz = Math.max(1.5, proj(p, q.c)[2]);
        const e = speck(p, zz, k, 1, q.reg, gu, gsz);
        e.gain *= gg;
        e.home = q.p;
        e.pace = cl(e.pace * (1 + mx(0.3, 0.2) * O.loosen * Math.sign(lop || 1) * cl(w, -1.5, 1.5)), 0.5, 1.6);
        if (kn) {
          e.kn = kn;
          e.pace = cl(e.pace * 0.8 + kn.pc * 0.2, 0.5, 1.6);
        }
        P.push(e);
        placed++;
      }
    } else {
      for (let i = 0; i < 10 && placed < nAll; i++) {
        const q = place(O.z0, O.z1, {});
        if (q) {
          unit++;
          take(1);
          P.push(speck(q.p, q.z, q.k, 0, q.reg));
          placed++;
        }
      }
    }
  }
  const TW = Array.from({ length: 6 }, () => {
    const d = rdir(),
      a = nrm(cross(d, rdir())),
      kk = 6.28 / rr(0.8, 2.4);
    return [d[0] * kk, d[1] * kk, d[2] * kk, a[0], a[1], a[2], rr(0.5, 1.4), rr(0, 6.28)];
  });
  const ts = Math.sqrt(6 / TW.length),
    tb = [0, 0, 0],
    u = [0, 0, 0];
  const turb = (x, y, z, t) => {
    tb[0] = tb[1] = tb[2] = 0;
    for (const w of TW) {
      const c = Math.cos(w[0] * x + w[1] * y + w[2] * z + w[6] * t + w[7]) * ts;
      tb[0] += w[3] * c;
      tb[1] += w[4] * c;
      tb[2] += w[5] * c;
    }
  };
  const N0 = P.length,
    mean = P.reduce((s, q) => s + q.pace, 0) / Math.max(1, N0),
    seed0 = seed;
  if (O.stray > 0) {
    seed = (seed0 ^ 0x5bd1e995) >>> 0;
    const want = Math.round(O.stray * 1.5),
      bodies = cams.map((_, k) => env.mantas(tk(k))),
      held = new Float32Array(NC);
    const near = (p, k) => {
      let s = 0;
      for (let j = 0; j < NC; j++) {
        const q = add(p, sub(drift[j], drift[k])),
          w = proj(q, cams[j]);
        if (w[2] > 1 && Math.abs(w[0]) < 1 && Math.abs(w[1]) < 1) {
          const g = gapAt(j, q);
          s += fadeOf(w[2]) * ss(0.5, 0.8, g) * (1 - ss(1.3, 1.9, g)) * (reefZ(j, w[0], w[1]) > OPEN ? 1 : 0.4);
        }
      }
      return s;
    };
    for (let tries = 0, made = 0; tries < want * 20 && made < want * 5; tries++) {
      let k = 0;
      for (let j = 1; j < NC; j++) if (held[j] < held[k]) k = j;
      if (held[k] >= want) break;
      const c = cams[k],
        bs = bodies[k]
          .map((b) => ({ b, q: proj(b.pos, c) }))
          .filter((e) => e.q[2] > 2 && Math.abs(e.q[0]) < 1.2 && Math.abs(e.q[1]) < 1.2)
          .sort((a, b) => a.q[2] - b.q[2]);
      let best = null,
        bs0 = -1;
      for (let i = 0, got = 0; i < 40 && got < 5; i++) {
        let x, y;
        if (bs.length) {
          const e = bs[rnd() < 0.75 ? 0 : Math.floor(rnd() * bs.length)];
          const rad = Math.min(0.6, ((e.b.span || 3.5) * 0.5) / e.q[2] / c.ty),
            ang = rr(0, 6.283),
            d = rad * rr(0.6, 1.6) + rr(0.05, 0.3);
          x = e.q[0] + (Math.cos(ang) * d * c.ty) / c.tx;
          y = e.q[1] + Math.sin(ang) * d * 0.8;
        } else {
          x = rr(-0.7, 0.7);
          y = rr(-0.4, 0.6);
        }
        if (Math.abs(x) > 0.95 || y < -0.7 || y > 0.75 || reefZ(k, x, y) <= OPEN || rnd() < 0.7 * glare(k, x, y))
          continue;
        const z = rr(4, 9),
          p = inView(c, x, y, z),
          gp = gapAt(k, p);
        if (!free(p, 0.4) || gp < 0.7 || (bs.length && gp > 1.5)) continue;
        got++;
        const sc = bs.length ? near(p, k) : 1;
        if (sc > bs0) {
          bs0 = sc;
          best = { p, z };
        }
      }
      if (!best) {
        held[k] += 1;
        continue;
      }
      const { p, z } = best;
      for (let j = 0; j < NC; j++) {
        const w = proj(add(p, sub(drift[j], drift[k])), cams[j]);
        if (w[2] > 1 && Math.abs(w[0]) < 1 && Math.abs(w[1]) < 1) held[j] += fadeOf(w[2]);
      }
      const r = MX > 0 ? 1.15 + 1.5 * rnd() ** 1.5 : rr(1.4, 2.3);
      P.push({
        p,
        k,
        kind: 0,
        stray: 1,
        unit: ++unit,
        reg: -1,
        size: (Math.sqrt((r * r - 0.5) / 0.36) * z) / fpx,
        gain: MX > 0 ? rr(0.75, 1.2) : rr(0.8, 1.1),
        ...own(p, z),
      });
      made++;
    }
    seed = seed0;
  }
  const N = P.length,
    T = new Float32Array(NF * N * 3);
  let shareSum = 0;
  for (let i = 0; i < N; i++) {
    const q = P[i],
      c = cams[q.k],
      fa = fk(q.k);
    let pk = 0.05;
    for (let f = 0; f < NF; f += 6) {
      vel(q.p, t0 + f * dt, u);
      pk = Math.max(pk, Math.hypot(dot(u, c.r), dot(u, c.u)));
    }
    const k2 = q.k < NC - 1 ? q.k + 1 : q.k - 1,
      w0 = proj(q.p, c),
      w1 = proj(sliding > 0 ? add(q.p, sub(sideC[fk(k2)], sideC[fa])) : q.p, cams[k2]);
    const sweep = w1[2] > 0.5 ? (Math.hypot((w1[0] - w0[0]) * 640, (w1[1] - w0[1]) * 360) * NC) / dur : 0;
    const px = (pk * fpx) / q.z / (O.fast * (1 - 0.3 * ss(100, 300, sweep))),
      ease = px > 1e-3 ? 1 / Math.pow(1 + Math.pow(px, 3), 1 / 3) : 1;
    const share = ease * (q.pace / mean) * O.amp;
    if (!q.stray) shareSum += share;
    const tilt = cl(((q.seed * 91.7) % 1) * 2 - 1, -1, 1) * 0.2 * O.loosen;
    T.set(q.p, (fa * N + i) * 3);
    for (const dir of [1, -1]) {
      const p = q.p.slice();
      for (let f = fa; f + dir >= 0 && f + dir < NF; f += dir) {
        const t = t0 + cl((f + dir * 0.5) * dt, 0, dur - 0.01),
          h = dir * dt;
        vel(p, t + q.lag, u);
        const sp = Math.hypot(u[0], u[1], u[2]),
          amp = O.turb * (0.6 + 0.6 * Math.min(sp, 1.2)),
          ws = Math.sin(t * q.wf + q.seed * 40);
        turb(q.p[0], q.p[1], q.p[2], t);
        const ux = u[0] * c.r[0] + u[2] * c.r[2];
        u[1] = u[1] * q.hv + tilt * ux;
        const bal = sliding > 0 ? 1 - 0.2 * cl((slideV[f] / 60) * cl(ux / 0.5, -1, 1), -1, 0.6) : 1;
        for (let a = 0; a < 3; a++) p[a] += (u[a] * share * bal + tb[a] * amp + q.wd[a] * ws) * h;
        p[1] -= q.sink * h;
        if (f % 3 === 0 && clear(p[0], p[1], p[2]) < 0.1) p[1] += 0.6 * dt;
        T.set(p, ((f + dir) * N + i) * 3);
      }
    }
  }
  let seed1 = seed;
  for (let i = 0; i < N; i++) {
    if (i === N0) {
      seed1 = seed;
      seed = (seed0 ^ 0x2545f491) >>> 0;
    }
    const q = P[i],
      c = cams[q.k],
      fa = fk(q.k),
      m = q.z / fpx;
    const amp = (19 + 18 * rnd()) * m * O.loosen,
      w1 = 0.95 + 0.7 * rnd(),
      w2 = 0.85 + 0.7 * rnd(),
      a1 = 6.28 * rnd(),
      a2 = 6.28 * rnd();
    const sa = 6.28 * ((q.seed * 13.7) % 1),
      sv = (34 + 30 * ((q.seed * 29.3) % 1)) * m * O.loosen,
      dx = Math.cos(sa) * sv,
      dy = Math.sin(sa) * sv * 0.6,
      sb = 6.28 * ((q.seed * 51.1) % 1),
      s0 = Math.sin(0.5 * fa * dt + sb);
    const out = q.home ? mul(sub(q.p, q.home), (0.02 + 0.04 * rnd()) * O.loosen) : [0, 0, 0];
    const x0 = Math.sin(w1 * fa * dt + a1),
      y0 = Math.sin(w2 * fa * dt + a2);
    for (let f = 0; f < NF; f++) {
      const o = (f * N + i) * 3,
        t = f * dt,
        h = (f - fa) * dt,
        st = Math.sin(0.5 * t + sb) - s0,
        sx = amp * (Math.sin(w1 * t + a1) - x0) + dx * st,
        sy = amp * 0.8 * (Math.sin(w2 * t + a2) - y0) + dy * st;
      for (let a = 0; a < 3; a++) T[o + a] += c.r[a] * sx + c.u[a] * sy + out[a] * h;
    }
  }
  if (N > N0) seed = seed1;
  const lift = new Float32Array(NF * N * 3);
  if (O.steady > 0 || sliding > 0) {
    const raw = Array.from({ length: NF }, (_, f) => {
      const c = env.camera(t0 + Math.min(dur - 0.01, f * dt));
      return [...c.position, ...nrm(sub(c.target, c.position)), c.fovY || 52];
    });
    const SM = Math.round(0.8 * HZ),
      sc = raw.map((_, f) => {
        const h = Math.min(SM, f, NF - 1 - f),
          a = new Array(7).fill(0);
        for (let g = f - h; g <= f + h; g++) for (let e = 0; e < 7; e++) a[e] += raw[g][e] / (2 * h + 1);
        return viewOf({ position: a.slice(0, 3), target: add(a.slice(0, 3), a.slice(3, 6)), fovY: a[6] });
      });
    for (let i = 0; i < N; i++) {
      const q = P[i],
        fa = fk(q.k),
        k0 = Math.min(1, O.steady * (0.88 + 0.24 * ((q.seed * 7.31) % 1))),
        k1 = sliding > 0 ? 0.8 + 0.4 * ((q.seed * 3.77) % 1) : 0;
      const acc = [0, 0, 0];
      for (const dir of [1, -1]) {
        acc[0] = acc[1] = acc[2] = 0;
        for (let f = fa; f + dir >= 0 && f + dir < NF; f += dir) {
          const g = f + dir,
            o = (f * N + i) * 3,
            o2 = (g * N + i) * 3;
          const p = [T[o] + acc[0], T[o + 1] + acc[1], T[o + 2] + acc[2]],
            a = proj(p, sc[f]),
            b = proj(p, sc[g]);
          if (k1 > 0) for (let e = 0; e < 3; e++) acc[e] += (sideC[g][e] - sideC[f][e]) * k1;
          if (a[2] > 0.8 && b[2] > 0.8 && Math.abs(a[1]) < 1.6) {
            const s = (a[1] - b[1]) * b[2] * sc[g].ty * k0,
              lim = 0.25 * dt * b[2];
            const d = cl(s, -lim, lim);
            for (let e = 0; e < 3; e++) acc[e] += sc[g].u[e] * d;
          }
          for (let e = 0; e < 3; e++) lift[o2 + e] = acc[e];
        }
        for (let f = fa + dir * 5; f >= 0 && f < NF; f += dir * 5) {
          const o = (f * N + i) * 3;
          if (
            clear(T[o] + lift[o], T[o + 1] + lift[o + 1], T[o + 2] + lift[o + 2]) < 0.15 &&
            clear(T[o], T[o + 1], T[o + 2]) >= 0.15
          ) {
            for (let g = fa; g >= 0 && g < NF; g += dir) for (let e = 0; e < 3; e++) lift[(g * N + i) * 3 + e] *= 0.5;
            break;
          }
        }
      }
    }
    for (let j = 0; j < T.length; j++) T[j] += lift[j];
  }
  const at = (A, f, i) => [A[(f * N + i) * 3], A[(f * N + i) * 3 + 1], A[(f * N + i) * 3 + 2]];
  const V = new Float32Array(N * NC);
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < NC; k++) {
      const c = cams[k],
        p = at(T, fk(k), i),
        q = proj(p, c);
      if (q[2] < 1 || Math.abs(q[0]) > 1 || Math.abs(q[1]) > 1) continue;
      const rz = reefZ(k, q[0], q[1]);
      if (rz < q[2]) continue;
      const fd = P[i].kind === 2 ? ss(0.9, 1.5, q[2]) * (1 - ss(3.2, 4.4, q[2])) : fadeOf(q[2]);
      if (fd <= 0) continue;
      V[i * NC + k] =
        fd *
        (P[i].kind === 2 ? 1 : 1 - 0.3 * ss(6, 11.5, q[2])) *
        (rz > OPEN ? 1 - 0.8 * glare(k, q[0], q[1]) : 0.8) *
        (P[i].stray ? 1 : awayOf(gapAt(k, p)));
    }
  }
  const U = new Map();
  const strays = { m: [] };
  P.forEach((q, i) => {
    if (q.stray) {
      strays.m.push(i);
      return;
    }
    let e = U.get(q.unit);
    if (!e) U.set(q.unit, (e = { m: [], v: new Float32Array(NC), near: q.kind === 2, tot: 0, reg: q.reg ?? -1 }));
    e.m.push(i);
    for (let k = 0; k < NC; k++) {
      e.v[k] += V[i * NC + k];
      e.tot += V[i * NC + k] / NC;
    }
  });
  const small = [],
    big = [];
  for (const e of U.values()) if (e.tot > 0) (e.near ? big : small).push(e);
  const fill = new Float32Array(NC),
    order = [],
    all = small.reduce((s, e) => s + e.m.length, 0);
  let bi = 0,
    put = 0;
  const share = new Float32Array(C0.length + 1),
    used = new Float32Array(C0.length + 1);
  for (const e of small) share[e.reg + 1] += e.m.length / Math.max(1, all);
  const CX = 16,
    CY = 9,
    occ = new Float32Array(NC * CX * CY);
  if (O.crowd > 0)
    for (const e of small) {
      e.at = new Int16Array(NC).fill(-1);
      for (let k = 0; k < NC; k++) {
        let x = 0,
          y = 0,
          w = 0;
        for (const i of e.m) {
          const v = V[i * NC + k];
          if (v <= 0) continue;
          const q = proj(at(T, fk(k), i), cams[k]);
          x += q[0] * v;
          y += q[1] * v;
          w += v;
        }
        if (w > 0)
          e.at[k] =
            cl(Math.floor((0.5 - (y / w) * 0.5) * CY), 0, CY - 1) * CX +
            cl(Math.floor(((x / w) * 0.5 + 0.5) * CX), 0, CX - 1);
      }
    }
  const over = (e) => {
    if (!e.at) return 0;
    let s = 0;
    for (let k = 0; k < NC; k++) {
      const c = e.at[k];
      if (c < 0) continue;
      const cx = c % CX,
        cy = (c / CX) | 0;
      let h = 0;
      for (let y = Math.max(0, cy - 1); y <= Math.min(CY - 1, cy + 1); y++)
        for (let x = Math.max(0, cx - 1); x <= Math.min(CX - 1, cx + 1); x++) h += occ[k * CX * CY + y * CX + x];
      s += Math.max(0, h + e.v[k] - O.crowd * Math.max(fill[k] + e.v[k], 60));
    }
    return s / NC / e.m.length;
  };
  if (MX > 0)
    for (const e of small) {
      let o = 0,
        a = 1e-6;
      for (const i of e.m)
        for (let k = 0; k < NC; k++) {
          const v = V[i * NC + k];
          if (v <= 0) continue;
          const w = proj(at(T, fk(k), i), cams[k]);
          a += v;
          if (reefZ(k, w[0], w[1]) > OPEN && w[1] > -0.25 && w[1] < 0.7) o += v;
        }
      e.open = o / a;
    }
  while (small.length) {
    while (bi < big.length && put >= ((bi + 0.4) / big.length) * all) order.push(big[bi++]);
    let lo2 = 0;
    for (let k = 1; k < NC; k++) if (fill[k] < fill[lo2]) lo2 = k;
    let pick = 0,
      best = -1e9;
    for (let j = 0; j < Math.min(MX > 0 ? 50 : 30, small.length); j++) {
      const e = small[j],
        r = e.reg + 1;
      const sc =
        (e.v[lo2] - 0.6 * e.tot) / e.m.length -
        (C0.length ? (used[r] + e.m.length * 0.5 - share[r] * put) / 40 : 0) -
        mx(1.0, 2.5) * over(e) +
        (MX > 0 ? 0.22 * e.open : 0);
      if (sc > best) {
        best = sc;
        pick = j;
      }
    }
    const e = small[pick];
    small[pick] = small[small.length - 1];
    small.pop();
    if (e.at) for (let k = 0; k < NC; k++) if (e.at[k] >= 0) occ[k * CX * CY + e.at[k]] += e.v[k];
    order.push(e);
    put += e.m.length;
    used[e.reg + 1] += e.m.length;
    for (let k = 0; k < NC; k++) fill[k] += e.v[k];
  }
  while (bi < big.length) order.push(big[bi++]);
  if (strays.m.length) order.unshift(strays);
  const M2 = order.reduce((s, e) => s + e.m.length, 0);
  const L2 = new Float32Array(NF * M2 * 3),
    T2 = new Float32Array(NF * M2 * 3),
    S2 = new Float32Array(M2 * 8),
    show = new Float32Array(M2 + 1),
    V2 = new Float32Array(M2 * NC);
  const KF = [0, 2, 4, 6, 8, 10, 11],
    NK = KF.length,
    seenAt = new Float32Array(M2 * NK * 3),
    here = new Float32Array(NK * 3);
  const radPx = (q) => (q.kind === 2 ? 8 : Math.sqrt(0.5 + 0.36 * ((q.size * fpx) / q.z) ** 2));
  const rads = new Float32Array(M2);
  const look = (i, off, o) =>
    KF.forEach((k, j) => {
      const q = proj(add(at(T, fk(k), i), off), cams[k]);
      o[j * 3] = q[0] * 640;
      o[j * 3 + 1] = q[1] * 360;
      o[j * 3 + 2] = V[i * NC + k] > 0.05 && q[2] > 1.2 ? q[2] : 0;
    });
  {
    let j = 0;
    const ph = rnd();
    for (const e of order)
      for (const i of e.m) {
        const q = P[i];
        if (q.kind !== 2 && !q.stray) q.size = sizeOf(q.z, (ph + 0.618034 * j++ + 0.04 * rnd()) % 1, q.gsz || 1);
      }
  }
  let n = 0;
  for (const e of order)
    for (const i of e.m) {
      const q = P[i],
        c = cams[q.k],
        ra = radPx(q);
      let off = [0, 0, 0],
        ease = 1;
      if (O.room > 0 && show[n] < 300 && !q.stray) {
        look(i, off, here);
        for (let pass = 0; pass < 3; pass++) {
          let px = 0,
            py = 0,
            zz = 0,
            hit = 0;
          for (let j = 0; j < n && !hit; j++) {
            const bg = Math.max(ra, rads[j]),
              lo = Math.min(ra, rads[j]);
            const want =
              O.room *
              (MX > 0 ? (lo > 2.8 ? 16 + 6 * bg : bg > 2.8 ? 6 + 2.5 * bg : 7) : bg > 2.8 ? 20 + 8 * bg : 9 + 2 * bg);
            let close = 0,
              both = 0,
              sx = 0,
              sy = 0,
              need = 0,
              z0 = 0;
            for (let m = 0; m < NK; m++) {
              const o = (j * NK + m) * 3,
                a = here[m * 3 + 2],
                b = seenAt[o + 2];
              if (!a || !b) continue;
              both++;
              if (Math.abs(a - b) > 0.4 * a) continue;
              const dx = here[m * 3] - seenAt[o],
                dy = here[m * 3 + 1] - seenAt[o + 1];
              if (Math.abs(dx) > want || Math.abs(dy) > want) continue;
              const d = Math.hypot(dx, dy);
              if (d < want) {
                close++;
                if (!z0) {
                  sx = d > 0.5 ? dx / d : Math.cos(i);
                  sy = d > 0.5 ? dy / d : Math.sin(i);
                  need = want * 1.2 - d;
                  z0 = a;
                }
              }
            }
            if (close >= 2 || (close === 1 && both <= 2)) {
              px = sx * need;
              py = sy * need;
              zz = z0;
              hit = 1;
            }
          }
          if (!hit) break;
          const o2 = add(off, add(mul(c.r, (px * zz) / fpx), c.u, (py * zz) / fpx));
          if (!free(add(q.p, o2), 0.2)) break;
          off = o2;
          look(i, off, here);
        }
        let crowd = 0;
        for (let m = 0; m < NK; m++) {
          if (!here[m * 3 + 2]) continue;
          let s = 0;
          for (let j = 0; j < n; j++) {
            const o = (j * NK + m) * 3;
            if (!seenAt[o + 2]) continue;
            const dx = here[m * 3] - seenAt[o],
              dy = here[m * 3 + 1] - seenAt[o + 1];
            if (Math.abs(dx) > 50 || Math.abs(dy) > 50) continue;
            const d = Math.hypot(dx, dy);
            if (d < 50) s += S2[j * 8 + 2] * (1 - d / 50);
          }
          crowd = Math.max(crowd, s);
        }
        if (q.kind !== 2) ease = 1 - mx(0.45, 0.3) * Math.min(1, O.room) * ss(mx(1.5, 2.5), mx(4.5, 6.5), crowd);
        seenAt.set(here, n * NK * 3);
        rads[n] = ra;
      }
      for (let f = 0; f < NF; f++)
        for (let a = 0; a < 3; a++) {
          T2[(f * M2 + n) * 3 + a] = T[(f * N + i) * 3 + a] + off[a];
          L2[(f * M2 + n) * 3 + a] = lift[(f * N + i) * 3 + a];
        }
      S2.set([q.kind, q.size, q.gain * ease, q.seed, q.z, fk(q.k), q.stray ? 1 : 0, 0], n * 8);
      if (q.stray) {
        show[n + 1] = show[n];
        n++;
        continue;
      }
      let v = 0;
      for (let k = 0; k < NC; k++) {
        v += V[i * NC + k] / NC;
        V2[n * NC + k] = (V[i * NC + k] * (0.4 + 0.6 * ease)) / Math.max(O.scale, 1e-3);
      }
      show[n + 1] = show[n] + (v * (0.4 + 0.6 * ease)) / Math.max(O.scale, 1e-3);
      n++;
    }
  if (O.large >= 0) {
    const BIG = 4.7,
      lens = new Float32Array(NC),
      held = new Float32Array(NC),
      pos = [];
    const where = (i, k) =>
      proj([T2[(fk(k) * M2 + i) * 3], T2[(fk(k) * M2 + i) * 3 + 1], T2[(fk(k) * M2 + i) * 3 + 2]], cams[k]);
    const radAt = (i, z) =>
      Math.sqrt(0.5 + 0.36 * ((S2[i * 8 + 1] * fpx) / z) ** 2 * Math.pow(cl(z / S2[i * 8 + 4], 0.4, 3), 1.2));
    const C = [];
    for (let i = 0; i < M2; i++) {
      const o = i * 8,
        v = V2.subarray(i * NC, i * NC + NC),
        isLens = S2[o] > 1.5;
      let r = 0,
        top = 0,
        w = 0,
        open = 0,
        mid2 = 0;
      for (let k = 0; k < NC; k++) {
        if (v[k] < 0.1) continue;
        const q = where(i, k);
        w += v[k];
        if (!isLens) {
          const e = radAt(i, q[2]);
          r += v[k] * e;
          top = Math.max(top, e);
        }
        if (reefZ(k, q[0], q[1]) > OPEN) open += v[k];
        if (Math.abs(q[0]) < 0.8 && Math.abs(q[1]) < 0.75) mid2 += v[k];
      }
      if (!isLens) {
        r = w > 0 ? 0.5 * (r / w + top) : radAt(i, S2[o + 4]);
        if (r <= BIG) continue;
      }
      const good =
        w > 0 ? (open + mid2) / w + 0.15 * Math.min(w, 6) + (isLens ? 0 : 0.25 * Math.min(r, 8)) + 0.5 * S2[o + 2] : -9;
      C.push({ i, v, isLens, r, good, at: show[i] });
    }
    const band = (c) => Math.floor(c.at / 80);
    C.sort((x, y) => band(x) - band(y) || y.good - x.good);
    for (const c of C) {
      const { i, v, isLens, r } = c,
        o = i * 8,
        H = isLens ? lens : held,
        most = (isLens ? 0.7 : 1.8) * O.large * cl(0.8 + (band(c) * 80) / 400, 0.8, 1.2);
      let fits = c.good > -9 && O.large > 0;
      for (let k = 0; k < NC && fits; k++) if (v[k] > 0.3 && H[k] + v[k] > most + 0.4) fits = false;
      for (const p of pos) {
        if (!fits) break;
        for (let k = 0; k < NC; k++)
          if (v[k] > 0.3 && p.v[k] > 0.3) {
            const a = where(i, k),
              b = where(p.i, k);
            if (Math.hypot((a[0] - b[0]) * 640, (a[1] - b[1]) * 360) < 140) {
              fits = false;
              break;
            }
          }
      }
      if (fits) {
        for (let k = 0; k < NC; k++) H[k] += v[k];
        pos.push(c);
        continue;
      }
      if (isLens) {
        S2[o + 2] = 0;
        continue;
      }
      const r2 = 3.5 + (BIG - 3.5) * cl((r - BIG) / mx(4.5, 3), 0, 1);
      S2[o + 1] *= Math.sqrt((r2 * r2 - 0.5) / (r * r - 0.5));
    }
  }
  return {
    t0,
    t1,
    N: M2,
    NF,
    T: T2,
    lift: L2,
    stat: S2,
    show,
    V: V2,
    NC,
    leanAt,
    g0,
    g1,
    share: shareSum / Math.max(1, N0),
    strays: strays.m.length,
    along,
    across,
    cams,
    regions: C0.length,
  };
}

export function levelOf(D, want) {
  const { N, NC, V } = D,
    L = new Float32Array(NC);
  for (let k = 0; k < NC; k++) {
    let s = 0,
      i = 0;
    while (i < N && s + V[i * NC + k] < want) s += V[i++ * NC + k];
    L[k] = i < N ? i + (want - s) / Math.max(V[i * NC + k], 1e-6) : N;
  }
  let base = 0;
  while (base < N && D.show[base] < want) base++;
  const out = new Float32Array(NC);
  for (let k = 0; k < NC; k++) {
    const a = L[Math.max(0, k - 1)],
      b = L[Math.min(NC - 1, k + 1)];
    out[k] = cl(0.25 * a + 0.5 * L[k] + 0.25 * b, base * 0.6, Math.min(N, base * 1.5));
  }
  return out;
}

export function levelAt(D, L, u) {
  const x = cl((u / (D.t1 - D.t0)) * D.NC - 0.5, 0, D.NC - 1.001),
    k = Math.floor(x);
  return L[k] + (L[k + 1] - L[k]) * (x - k);
}
export const EDGE = 40;

export function measure(D, shown, camera) {
  const L = levelOf(D, shown),
    n = Math.min(D.N, Math.ceil(Math.max(...L)));
  const step = 5,
    F = [];
  for (let f = 0; f < D.NF; f += step)
    F.push([f, viewOf(camera(Math.min(D.t1 - 0.01, D.t0 + f / HZ))), levelAt(D, L, f / HZ)]);
  const at = (f, i) => [D.T[(f * D.N + i) * 3], D.T[(f * D.N + i) * 3 + 1], D.T[(f * D.N + i) * 3 + 2]];
  const trav = [],
    mov = [],
    metres = [],
    stay = [],
    surge = [],
    par = [],
    count = F.map(() => 0);
  let side = 0,
    seen = 0;
  for (let i = 0; i < n; i++) {
    if (D.stat[i * 8] > 1.5) continue;
    const fa = D.stat[i * 8 + 5],
      c = viewOf(camera(Math.min(D.t1 - 0.01, D.t0 + fa / HZ)));
    let m0 = 1e9,
      m1 = -1e9,
      x0 = 1e9,
      x1 = -1e9,
      y0 = 1e9,
      y1 = -1e9,
      w0 = [1e9, 1e9, 1e9],
      w1 = [-1e9, -1e9, -1e9],
      s = 0,
      prev = null;
    F.forEach(([f, cam, lv], j) => {
      const p = at(f, i),
        q = proj(p, cam);
      if (i >= lv || fadeOf(q[2]) < 0.5 || Math.abs(q[0]) > 1 || Math.abs(q[1]) > 1) {
        prev = null;
        return;
      }
      s++;
      count[j]++;
      seen++;
      m0 = Math.min(m0, q[0]);
      m1 = Math.max(m1, q[0]);
      if (D.leanAt(Math.min(D.NC - 1, Math.floor((f / (D.NF - 1)) * D.NC)), q[0], q[1]) > 0.5) side++;
      const l = D.lift ? [0, 1, 2].map((a) => D.lift[(f * D.N + i) * 3 + a]) : [0, 0, 0],
        w = sub(p, l),
        h = proj(w, c);
      if (h[2] > 1) {
        x0 = Math.min(x0, h[0]);
        x1 = Math.max(x1, h[0]);
        y0 = Math.min(y0, h[1]);
        y1 = Math.max(y1, h[1]);
      }
      for (let a = 0; a < 3; a++) {
        w0[a] = Math.min(w0[a], w[a]);
        w1[a] = Math.max(w1[a], w[a]);
      }
      if (prev) {
        const still = proj(add(prev.w, l), cam);
        surge.push(Math.hypot((q[0] - still[0]) * 640, (q[1] - still[1]) * 360) / (step / HZ));
        par.push(Math.hypot((still[0] - prev.q[0]) * 640, (still[1] - prev.q[1]) * 360) / (step / HZ));
      }
      prev = { p, q, w };
    });
    if (s < 2 || x1 < x0) continue;
    trav.push(Math.hypot((x1 - x0) * 640, (y1 - y0) * 360));
    mov.push((m1 - m0) * 640);
    metres.push(len(sub(w1, w0)));
    stay.push((s * step) / HZ);
  }
  const md = (a, f = 0.5) => {
    a.sort((x, y) => x - y);
    return a.length ? a[Math.floor(f * (a.length - 1))] : 0;
  };
  return {
    drawn: n,
    inView: Math.round(count.reduce((a, b) => a + b, 0) / F.length),
    fewest: Math.min(...count),
    most: Math.max(...count),
    travelPx: Math.round(md(trav)),
    pxMove: Math.round(md(mov)),
    travelM: +md(metres).toFixed(2),
    stayS: +md(stay).toFixed(1),
    surgePxS: Math.round(md(surge)),
    surgePxS90: Math.round(md(surge, 0.9)),
    cameraPxS: Math.round(md(par)),
    share: +D.share.toFixed(2),
    besideBanks: +(side / Math.max(1, seen)).toFixed(2),
  };
}
