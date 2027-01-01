import {
  Builder as F_Builder,
  complete,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  UP,
  TAU,
  clamp,
  mix,
  ss,
  dist,
  capsule,
  openEnv,
} from './plants-flora.js';
import { SPECIES } from './plants-cat.js';
import {
  hdir,
  flat,
  bez,
  line,
  wander,
  node,
  stem,
  spine,
  SHAPE,
  bladeShape,
  blade,
  umbel,
} from './plants-sites-geo.js';

const fin = (v, d) => (Number.isFinite(v) ? v : d),
  num = (v, d) => (v === null || v === undefined || v === '' ? d : fin(+v, d));
const strHash = (s) => {
  let h = 2166136261;
  s = String(s);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) + 1;
};
function vec(v, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 2) return null;
  if (Array.isArray(v) || ArrayBuffer.isView(v)) {
    const a = [v[0], v[1], v[2]];
    return a.every(Number.isFinite) ? a.map(Number) : null;
  }
  if ('x' in v) {
    const a = [v.x, v.y, v.z];
    return a.every(Number.isFinite) ? a : null;
  }
  return vec(v.position || v.pos || v.p || v.eye, depth + 1);
}
function hvec(v) {
  if ((Array.isArray(v) || ArrayBuffer.isView(v)) && v.length === 2) v = [v[0], 0, v[1]];
  const a = vec(v);
  return a && Math.hypot(a[0], a[2]) > 1e-4 ? flat(a) : null;
}
function kindOf(s) {
  if (!s || typeof s !== 'object' || !vec(s.center)) return null;
  if (s.kind === 'float')
    return s.act === 'fall' || /(^|[^a-z])fall/i.test(String(s.id ?? '')) || (vec(s.anchor) && vec(s.from))
      ? 'fall'
      : null;
  return ['perch', 'contact', 'drip', 'hang', 'fall'].includes(s.kind) ? s.kind : null;
}
const FW = { perch: 0.86, contact: 1.8, drip: 1.7, fall: 2.5, hang: 4.4 };

function frameOf(site, kind) {
  const c = vec(site.center),
    R = clamp(num(site.radius, 0.8) || 0.8, 0.2, 6);
  let eye = vec(site.eye) || vec(site.view?.eye) || vec(site.view?.p);
  const given = !!eye && dist(eye, c) > 0.05;
  const from = vec(site.from),
    to = vec(site.to),
    at = vec(site.at),
    anchor = vec(site.anchor);
  const wind = hvec(site.dir) || hvec(site.wind) || hvec(site.opts?.dir) || hvec(site.opts?.wind),
    flow = wind || (Number.isFinite(site.yaw) ? hdir(site.yaw) : null);
  const fwd = num(site.frameWidth, 0),
    frame = clamp(fwd > 0 ? fwd : FW[kind], 0.3, 12);
  if (!given) {
    const back = flow ? cross(flow, UP) : flat([0.8, 0, 1.2]);
    eye = madd(add(c, [0, frame * 0.2, 0]), back, frame * 1.6);
  }
  let f = sub(c, eye);
  const D = Math.hypot(f[0], f[2]),
    D3 = dist(eye, c);
  f = D < Math.max(0.02, 0.1 * D3) ? (flow ? cross(UP, flow) : [0, 0, -1]) : [f[0] / D, 0, f[2] / D];
  return { c, R, eye, given, f, r: cross(f, UP), D3, wind, flow, from, to, at, anchor, frame, halfH: (frame * 9) / 32 };
}

const rbox = (c, ax, bx, hx, hz, y0, y1, rr = 0.1) => {
  const cy = (y0 + y1) / 2,
    hy = (y1 - y0) / 2,
    k = Math.min(rr, hx, hy, hz);
  return (x, y, z) => {
    const dx = x - c[0],
      dz = z - c[2],
      a = Math.abs(dx * ax[0] + dz * ax[2]) - hx + k,
      b = Math.abs(y - cy) - hy + k,
      d = Math.abs(dx * bx[0] + dz * bx[2]) - hz + k;
    return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - k;
  };
};
const cap = (a, b, r0, r1 = r0) =>
  dist(a, b) < 1e-3 ? (x, y, z) => Math.hypot(x - a[0], y - a[1], z - a[2]) - Math.max(r0, r1) : capsule(a, b, r0, r1);
const disc = (c, r, y0, y1) => (x, y, z) => {
  const a = Math.hypot(x - c[0], z - c[2]) - r,
    b = Math.max(y0 - y, y - y1);
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0);
};

export function clearOf(site, env) {
  const k = kindOf(site);
  if (!k) return (x, y, z) => 99;
  const F = frameOf(site, k),
    { c, eye, given, f, r, from, to, at, anchor, frame, halfH } = F,
    V = [];
  const gnd = (d) => {
    const g = env && typeof env.ground === 'function' ? fin(env.ground(c[0], c[2]), NaN) : at ? at[1] : NaN;
    return Number.isFinite(g) && g < c[1] - 0.2 && g > c[1] - 4 ? g - 0.25 : c[1] - d;
  };
  const cone = (target, rad) => {
    if (given) V.push(cap(eye, target, 0.2, rad));
  };
  if (k === 'hang') {
    const top = at && at[1] > c[1] - 0.5 && at[1] < c[1] + 4 ? at[1] : c[1] + 0.7;
    const b = rbox(c, [1, 0, 0], [0, 0, 1], 0.6, 0.5, top - 1.6, top + 0.2, 0.05);
    return b;
  }
  if (k === 'fall') {
    const wl = Number.isFinite(env?.water) && env.water > -50 && env.water < c[1] ? env.water : c[1] - 0.5,
      hi = from || add(c, [0, 0.3, 0]),
      lo = to || at || [hi[0], wl, hi[2]];
    V.push(disc(lo, 0.8, lo[1] - 0.4, lo[1] + 0.4));
    V.push(cap(hi, lo, 0.3, 0.4));
    const a = anchor || madd(add(hi, [0, 0.25, 0]), F.flow || r, -1.4);
    V.push(cap(a, hi, 0.3, 0.3));
    cone(c, clamp(halfH, 0.4, 0.8));
  }
  if (k === 'perch') {
    const h = clamp(frame, 0.5, 2);
    V.push(rbox(madd(c, f, h * 0.6), r, f, h * 0.45, h * 0.85, gnd(0.9), c[1] + h * 0.4));
    for (const p of [from, to]) if (p && dist(p, c) < 3) V.push(cap(c, p, 0.15, 0.22));
    cone(c, clamp(frame * 0.35, 0.2, 0.6));
  }
  if (k === 'contact') {
    const W = F.flow || r,
      h = clamp(frame, 1, 3.5);
    V.push(rbox(c, W, cross(W, UP), h * 0.55, h * 0.3, gnd(1.1), c[1] + halfH + 0.1));
    V.push(rbox(madd(c, f, 0.8), r, f, h * 0.5, 0.7, gnd(1.1), c[1] + halfH + 0.2));
    cone(c, clamp(halfH, 0.35, 0.9));
  }
  if (k === 'drip') {
    const h = clamp(frame, 0.8, 3),
      hi = from && from[1] > c[1] ? from : add(c, [0, 0.3, 0]),
      lo = to && to[1] < c[1] ? to : add(c, [0, -0.3, 0]);
    const A = Math.hypot(lo[0] - hi[0], lo[2] - hi[2]) > 0.06 ? flat(sub(lo, hi)) : F.flow || r;
    V.push(rbox(mix3(hi, lo, 0.3), A, cross(A, UP), h * 0.4, 0.45, gnd(1.0), hi[1] + 0.25));
    V.push(rbox(madd(c, f, 0.8), r, f, h * 0.45, 0.65, gnd(1.0), hi[1] + 0.3));
    cone(c, clamp(halfH, 0.3, 0.8));
  }
  return (x, y, z) => {
    let d = 1e9;
    for (let i = 0; i < V.length; i++) {
      const q = V[i](x, y, z);
      if (q < d) d = q;
    }
    return d;
  };
}
const flatY = (p, y) => [p[0], y, p[2]];
const F0 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

export function buildSite(F, site, ctx = {}) {
  const k = kindOf(site);
  if (!k || !BUILD[k]) return [];
  ctx = ctx || {};
  const na = F.anchors.length,
    nh = F.hosts.length,
    cls0 = F.curClass;
  let G = null;
  try {
    G = makeCtx(F, site, ctx, k);
    if (!G) return [];
    BUILD[k](G);
    const out = [];
    for (const B of G.list) {
      contain(G, B);
      F.curClass = F.siteClass ?? B.cls;
      B.finish();
      if (B.used > 0) out.push(B);
      else dropB(F, B);
    }
    return out;
  } catch (e) {
    if (ctx.strict) throw e;
    if (G) for (const B of G.list) dropB(F, B);
    F.anchors.length = na;
    F.hosts.length = nh;
    (F.siteErrors ||= []).push(String(e?.stack || e));
    return [];
  } finally {
    if (cls0 === undefined) delete F.curClass;
    else F.curClass = cls0;
  }
}
const dropB = (F, B) => {
  for (const k in B.bins) F.ch.delete(B.key + '|' + k);
};

function contain(G, B) {
  if (!G.hasShell) return;
  const sh = G.shell;
  for (const k in B.bins) {
    const m = B.bins[k].m,
      v0 = B.marks[k][0];
    if (m.n <= v0) continue;
    const a = [1e9, 1e9, 1e9],
      b = [-1e9, -1e9, -1e9];
    for (let i = v0; i < m.n; i++)
      for (let j = 0; j < 3; j++) {
        const v = m.d[i * 20 + j];
        if (v < a[j]) a[j] = v;
        if (v > b[j]) b[j] = v;
      }
    if (sh(...mix3(a, b, 0.5)) > dist(a, b) / 2 + 0.3 && sh(...a) > 0 && sh(...b) > 0) continue;
    const fix = (x, y, z) => (sh(x, y, z) >= 0 ? null : G.inside([x, y, z], 0.005));
    for (let i = v0; i < m.n; i++) {
      const o = i * 20,
        q = fix(m.d[o], m.d[o + 1], m.d[o + 2]);
      if (q) {
        m.d[o] = q[0];
        m.d[o + 1] = q[1];
        m.d[o + 2] = q[2];
      }
    }
    for (const n of B.nodes) n.pts = n.pts.map((p) => fix(p[0], p[1], p[2]) || p);
  }
}

function makeCtx(F, site, ctx, kind) {
  const raw = ctx.env || F.env || openEnv(),
    fn = (k) => (typeof raw[k] === 'function' ? raw[k] : null),
    fr = frameOf(site, kind);
  const seed = Number.isFinite(site.seed)
    ? (Math.abs(Math.round(site.seed)) % 1000000) + 1
    : strHash(site.id + ':' + kind);
  const shf = fn('shell'),
    hasShell = !!shf,
    shell = shf ? (x, y, z) => fin(shf(x, y, z), 99) : () => 99,
    sof = fn('solid'),
    solid = sof ? (x, y, z) => fin(sof(x, y, z), 99) : () => 99;
  const grf = fn('ground'),
    pof = fn('pool'),
    paf = fn('path'),
    g = (x, z) => (grf ? fin(grf(x, z), 0) : fr.at ? fr.at[1] : 0),
    pool = (x, z) => (pof ? fin(pof(x, z), 99) : 99),
    path = (x, z) => (paf ? fin(paf(x, z), 99) : 99);
  const water = Number.isFinite(raw.water) && raw.water > -50 ? raw.water : null,
    floor = (x, z) => (water !== null && pool(x, z) < 0.3 ? Math.max(g(x, z), water + 0.02) : g(x, z));
  const sgrad = (x, y, z) => {
    const h = 0.05,
      v = [
        shell(x + h, y, z) - shell(x - h, y, z),
        shell(x, y + h, z) - shell(x, y - h, z),
        shell(x, y, z + h) - shell(x, y, z - h),
      ];
    return len(v) < 1e-7 ? null : norm(v);
  };
  let home = null;
  const inside = (p, pad) => {
    if (!hasShell || shell(p[0], p[1], p[2]) >= pad) return p.slice();
    let q = p.slice();
    for (let i = 0; i < 40; i++) {
      const d = shell(q[0], q[1], q[2]);
      if (d >= pad) return q;
      const v = sgrad(q[0], q[1], q[2]);
      if (!v) break;
      q = madd(q, v, clamp(pad - d + 0.005, 0.005, 0.5));
    }
    if (!home) return q;
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 14; i++) {
      const m = (lo + hi) / 2;
      if (shell(...mix3(home, p, m)) >= pad) lo = m;
      else hi = m;
    }
    return mix3(home, p, lo);
  };
  const G = { F, site, kind, ...fr, c: fr.c.slice(), seed, list: [], hasShell, shell, g, floor, inside, keep: [] };
  {
    const lo = 0.35,
      gy = floor(G.c[0], G.c[2]);
    let c = G.c;
    const y = clamp(c[1], gy + lo, gy + 3);
    let q = [c[0], y === c[1] ? y : gy + clamp(c[1] - gy, lo + 0.15, 3), c[2]];
    if (hasShell && shell(...q) < 0.15) {
      q = inside(q, 0.3);
    }
    for (const k of ['from', 'to']) if (G[k] && dist(G[k], c) > 3) G[k] = null;
    const off = sub(q, c);
    if (len(off) > 1e-6) {
      G.c = q;
      for (const k of ['from', 'to']) if (G[k]) G[k] = add(G[k], off);
    }
    if (hasShell && shell(...q) < 0) return null;
    home = q;
    for (let i = 0; i < 5 && hasShell; i++) home = inside(home, 1.2);
  }
  G.room = (p) => Math.min(shell(p[0], p[1], p[2]), solid(p[0], p[1], p[2]));
  G.air = (p) => Math.min(G.room(p), p[1] - floor(p[0], p[2]));
  G.cap = (a, b, r0, r1) => G.keep.push(cap(a, b, r0, r1 ?? r0));
  G.blocked = (pts, pad = 0.02) => pts.some((p) => G.air(p) < pad || G.keep.some((k) => k(p[0], p[1], p[2]) < 0));
  let fw = sub(G.c, G.eye);
  fw = len(fw) < 1e-3 ? G.f : norm(fw);
  G.fw = fw;
  G.toEye = scale(G.f, -1);
  const heroes = (Array.isArray(raw.heroes) ? raw.heroes : []).filter(
    (h) => h && Number.isFinite(h.x) && Number.isFinite(h.z),
  );
  const plf = fn('plantable');
  G.plantable = (x, z) =>
    G.room([x, g(x, z) + 0.3, z]) > 0.1 &&
    !heroes.some((h) => Math.hypot(x - h.x, z - h.z) < (h.r || 0.5) * 0.8) &&
    (plf ? !!plf(x, z, 0.03) : pool(x, z) > 0.15 && path(x, z) > 0.03);
  G.root = (p, reach = 0.25, ok) => {
    const good = (x, z) => G.plantable(x, z) && (!ok || ok(x, z));
    if (good(p[0], p[2])) return [p[0], g(p[0], p[2]), p[2]];
    for (let i = 1; i <= 8; i++) {
      const d = (reach * i) / 8,
        n = 12 + i * 3;
      for (let j = 0; j < n; j++) {
        const a = (j / n) * TAU + i,
          x = p[0] + Math.cos(a) * d,
          z = p[2] + Math.sin(a) * d;
        if (good(x, z)) return [x, g(x, z), z];
      }
    }
    const q = inside([p[0], g(p[0], p[2]) + 0.3, p[2]], 0.1);
    return [q[0], g(q[0], q[2]), q[2]];
  };
  G.base = (p) => Math.max(p[1], floor(p[0], p[2]) - 0.05);
  const lf = fn('light'),
    inf = lf ? clamp(fin(lf(...G.c), 0.6), 0.3, 1) : 0.6,
    E = { ...raw, ground: g, moist: fn('moist') || (() => 0.6) };
  const Lv = norm(add(vec((fn('lean') && raw.lean(G.c[0], G.c[2])) || raw.sun) || UP, [0, 0.8, 0]));
  G.plant = (species, kd, p, h, cr, o = {}) => {
    const def = { ...(SPECIES[species] || {}), kind: kd, stiff: o.stiff ?? 0.5 };
    const B = new F_Builder(
        F,
        complete(
          {
            species,
            x: p[0],
            y: p[1],
            z: p[2],
            h: Math.max(0.1, h),
            r: cr,
            seed: seed * 7 + G.list.length * 13,
            q: 1,
            hero: true,
            I: inf,
            L: Lv,
          },
          def,
          E,
        ),
        def,
      ),
      id = site.id || kind;
    if (o.still) {
      B.site = null;
      B.key = 'site-' + id + '-' + F.n;
    } else {
      B.site = id;
      B.key = 'rig-' + id + '-' + F.n;
    }
    B.cls = o.cls ?? 0;
    B.tint = B.tint.map((v) => mix(1, v, 0.4));
    G.list.push(B);
    return B;
  };
  return G;
}

const NECK = [0.05, 0.072, 0.03],
  LEAF = [0.032, 0.062, 0.022];

const FLOWER = {
  green: NECK,
  tr: 0.32,
  pal: {
    limb: [
      [0, [0.27, 0.14, 0.16]],
      [0.4, [0.26, 0.088, 0.16]],
      [1, [0.24, 0.07, 0.145]],
    ],
    eye: [
      [0, [0.32, 0.175, 0.025]],
      [0.5, [0.32, 0.12, 0.028]],
      [1, [0.28, 0.085, 0.035]],
    ],
    throat: [0.19, 0.095, 0.02],
    halo: [0.28, 0.175, 0.175],
    tube: [0.12, 0.09, 0.05],
    root: [0.06, 0.065, 0.025],
    bud: [0.27, 0.155, 0.08],
    worn: [0.16, 0.095, 0.075],
  },
};
function perch(G) {
  const C = G.c,
    dia = clamp(G.frame * 0.13, 0.1, 0.118),
    R = dia / 2;
  const up = norm(madd(UP, G.f, -clamp(0.3 + G.fw[1] * 0.5, 0.08, 0.32))),
    nb = madd(C, up, -R * 0.6);
  const app = [G.from, G.to].filter((p) => p && dist(p, C) > 0.02);
  if (!app.length) app.push(madd(add(C, [0, G.frame * 0.16, 0]), G.flow || G.r, G.frame * 0.45));
  for (const p of app) G.cap(C, madd(p, norm(sub(p, C)), 0.2), dia * 0.9, Math.max(0.12, dia * 1.4));
  const away = flat(F0(app[0], C) > 0.02 ? sub(C, app[0]) : scale(G.r, -1));
  const base = G.at && F0(G.at, C) < 0.4 ? flatY(G.at, C[1]) : C,
    root = G.root(madd(base, away, 0.06 * clamp(G.frame, 0.6, 1.5)), 0.25),
    H = nb[1] - root[1];
  const B = G.plant('lantana', 'broad', root, H, 0.15, { stiff: 0.35, cls: 15 }),
    m = B.leaf,
    r = B.rng;
  const bow = Math.min(0.14, H * 0.2),
    S = wander(
      bez(
        add(root, [0, -0.04, 0]),
        madd(add(root, [0, H * 0.45, 0]), away, -bow),
        madd(madd(nb, up, -H * 0.45), away, bow),
        nb,
        40,
      ),
      0.005,
      G.seed,
      1.8,
    ),
    SL = line(S),
    sr = [0.0052, 0.0026];
  const yTop = C[1] - Math.max(G.halfH * 0.95, dia * 1.6),
    at = [];
  for (let y = yTop, dy = 0.11; y > G.base(root) + 0.12 && at.length < 3; y -= dy, dy *= 1.15) {
    let t = 0;
    while (t < 1 && SL.at(t)[1] < y) t += 0.005;
    at.push(t);
  }
  const sid = node(B, -1, 'stem', S, { r: sr, segs: 7 }, 10);
  stem(B, m, SL.re(64), {
    r: (t) =>
      mix(sr[0], sr[1], t) * (1 + at.reduce((a, q) => a + 0.22 * Math.exp(-((((t - q) * SL.L) / 0.01) ** 2)), 0)),
    seg: 10,
    col: (t) => mix3([0.07, 0.06, 0.04], [0.058, 0.085, 0.032], ss(0, 0.6, t)),
    w1: 0.6,
    tr: 0.25,
  });
  B.node(sid, 'bloom', [nb, mix3(nb, C, 0.5), C], { role: 'perch', mass: 0.003, r: [0.003, 0.002], up, segs: 1 });
  umbel(B, C, up, R, { ...FLOWER, w: 0.6, spent: 514 });
  B.anchor('perch', C, up, R, 0.6);
  G.cap(C, add(C, [0, 0.4, 0]), dia * 1.4, 0.3);
  G.cap(C, [C[0], yTop + 0.1, C[2]], dia * 0.7);
  const left = norm(cross(UP, G.toEye)),
    sgnB = dot(away, left) >= 0 ? 1 : -1;
  at.forEach((t1, i) => {
    for (const s of [0, 1]) {
      const ph = r(),
        t = clamp(t1 - (s ? 0.035 : 0) / SL.L, 0.05, 1),
        p = SL.at(t),
        L = clamp(G.frame * 0.13, 0.09, 0.14) * (s ? 0.78 : 1.15) * r.range(0.94, 1.06);
      let D = null,
        pet,
        d;
      const scr = scale(left, s ? -sgnB : sgnB),
        aimV = madd(scr, G.toEye, s ? 0.9 : 0.45),
        aim = Math.atan2(aimV[2], aimV[0]) + i * (s ? -2.4 : 2.6);
      for (let k = 0; k < 12 && !D; k++) {
        d = hdir(aim + (k % 2 ? 1 : -1) * ((k + 1) >> 1) * 0.28);
        pet = madd(add(p, [0, L * (s ? -0.02 : 0.08), 0]), d, L * 0.24);
        const turn = (s ? -0.4 : 0.4) * sgnB,
          e0 = s ? 0.35 : 0.55,
          e1 = s ? -0.5 : -0.55;
        const X = bladeShape({
          P: spine(
            pet,
            d,
            L,
            14,
            (q) => mix(e0, e1, q ** 1.2),
            (q) => turn * q * q,
          ),
          W: L * (s ? 0.27 : 0.3),
          shape: SHAPE.acuminate(SHAPE.ovate, s ? 0.6 : 0.4),
          nv: 52,
          nu: 12,
          serr: 0.06,
          col: B.c(s ? [0.03, 0.056, 0.02] : LEAF, 0.45),
          age: s ? 0.55 : 0.42,
          dmg: s ? 0.12 : 0,
          rnd: ph,
          cup: s ? 0.3 : 0.24,
          asym: s ? -0.1 : 0.12,
          quilt: 0.06,
          groove: 0.07,
          wave: 0.11,
          wf: 1.7,
          bulge: 0.5,
          vein: 0.35,
          wob: 0.08,
          up: norm(madd(UP, G.toEye, s ? 0.7 : 0.5)),
          twist: (s ? -0.5 : 0.5) * sgnB,
          roll: (s ? 0.2 : -0.15) * sgnB,
          edge: s ? -0.05 : -0.16,
          rib: L * 0.014,
          ribSeg: 5,
          ribc: [0.055, 0.085, 0.035],
          tr: 0.6,
          w0: t * 0.6,
          w1: t * 0.6 + 0.12,
          fl: 0.6,
          shear: 0,
          sec: (q, u, sd) => 0.12 * Math.sin(q * 5 + ph * 9 + sd * 1.3) * u,
        });
        if (!G.blocked(X.probe(), 0)) D = X;
      }
      if (!D) continue;
      const pre = [p, ...D.o.P],
        f0 = dist(p, D.o.P[0]) / line(pre).L;
      node(
        B,
        sid,
        'leaf',
        pre,
        {
          up: D.up,
          ups: (q) => D.ups(clamp((q - f0) / (1 - f0))),
          w: (q) => Math.max(0.004, D.half((q - f0) / (1 - f0))),
          segs: 3,
        },
        7,
      );
      stem(B, m, bez(p, add(p, [0, L * 0.07, 0]), madd(pet, d, -L * 0.1), pet, 5), {
        r: [0.0024, 0.0016],
        seg: 5,
        c0: NECK,
        w0: t * 0.6,
      });
      blade(B, D.o, D);
    }
  });
}

const BUILD = { perch };
