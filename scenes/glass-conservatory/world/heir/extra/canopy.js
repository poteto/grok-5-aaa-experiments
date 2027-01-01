import * as C from '../../sprays/top-core.js';
import * as F from '../../gen/plants-field.js';
import * as Light from '../../plan/light.js';
import { fbm, noise } from '../../plan/lib.js';
import { L } from '../../plan/ground.js';
import { D as ARCH } from '../../gen/arch-geo.js';
import { wood, tress, taper } from './grow.js';
import { WING, under, roofN, wingSupport, wingFit } from './wing.js';
import { ribP } from './space.js';
import * as Shots from '../../shots.js';
import { cover, sunU, sunV, sunT, depthFor, rimOf, fleckOf, screenFall, sunField, wingHeld } from './sun.js';
import { DOOR } from '../../gen/arch-wing-plan.js';
const {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  norm,
  mix3,
  clamp,
  mix,
  ss,
  dist,
  TAU,
  at,
  jit,
  spray,
  stem,
  leavesOn,
  R,
  ringP,
  ringN,
  domeP,
} = C;

function kinds(T) {
  const K = T.K,
    P = (col, shape, o = {}) => K.palette({ col, shape, gloss: 0.4, trans: 0.7, cup: 0.2, vary: 0.55, ...o });
  const base = {
    kind: 'vine',
    wood: T.pal.wood2,
    bark: [0.1, 0.085, 0.065],
    style: 0,
    L: 0.15,
    W: 0.62,
    n: 30,
    arr: 'alt',
    fwd: 0.65,
    droop: 0.4,
    curl: 0.28,
    roll: 1.0,
    jit: 0.6,
    t0: 0.08,
    flex: 0.3,
    flutter: 0.3,
    shoot: 0.5,
    g: 0.6,
    kids: 5,
    r: 0.0035,
    miss: 0.06,
    flush: 0.2,
  };
  const a = P([0.04, 0.074, 0.03], 'heart', { gloss: 0.45, trans: 0.7, young: [0.1, 0.14, 0.035] });
  const b = P([0.048, 0.08, 0.03], 'ovate', { gloss: 0.4, trans: 0.75, young: [0.11, 0.14, 0.035] });
  const c = P([0.036, 0.066, 0.034], 'lobed', { gloss: 0.35, trans: 0.7, young: [0.09, 0.13, 0.035] });
  const d = P([0.052, 0.088, 0.034], 'obovate', { gloss: 0.3, trans: 0.85, young: [0.12, 0.16, 0.04] });
  const e = P([0.034, 0.062, 0.028], 'heart', { gloss: 0.3, trans: 0.6, young: [0.08, 0.12, 0.03] });
  const f = P([0.032, 0.06, 0.028], 'heart', {
    trans: 0.3,
    gloss: 0.3,
    young: [0.075, 0.105, 0.03],
    back: [0.042, 0.07, 0.036],
  });
  const g = P([0.036, 0.064, 0.028], 'lobed', {
    trans: 0.3,
    gloss: 0.3,
    young: [0.075, 0.105, 0.03],
    back: [0.046, 0.074, 0.036],
  });
  return {
    screen: { ...base, pal: f, pal2: g, L: 0.17, W: 0.72, n: 34, fwd: 0.6, droop: 0.35, roll: 0.6, r: 0.004, t0: 0.05 },
    screenHang: {
      ...base,
      pal: f,
      pal2: g,
      wood: T.pal.green,
      L: 0.11,
      W: 0.72,
      n: 40,
      arr: 'spiral',
      fwd: 0.3,
      droop: 0.8,
      roll: 1.4,
      flex: 0.5,
      r: 0.003,
      t0: 0.04,
    },
    big: { ...base, pal: a, pal2: b, L: 0.19, W: 0.72, n: 22, droop: 0.55, shoot: 0.6, r: 0.0045 },
    mid: { ...base, pal: b, pal2: c, L: 0.145, W: 0.6, n: 30 },
    fine: { ...base, pal: d, pal2: b, L: 0.105, W: 0.55, n: 42, arr: 'opp', roll: 0.8, shoot: 0.45 },
    hang: {
      ...base,
      pal: d,
      pal2: a,
      wood: T.pal.green,
      L: 0.095,
      W: 0.7,
      n: 38,
      arr: 'spiral',
      fwd: 0.3,
      droop: 0.8,
      roll: 1.4,
      flex: 0.5,
      flutter: 0.35,
      r: 0.003,
      t0: 0.04,
      miss: 0.08,
    },
    hang2: {
      ...base,
      pal: T.pal.hang2,
      pal2: a,
      wood: T.pal.green,
      L: 0.085,
      W: 0.7,
      n: 40,
      arr: 'spiral',
      fwd: 0.3,
      droop: 0.8,
      roll: 1.4,
      flex: 0.55,
      flutter: 0.35,
      r: 0.0028,
      t0: 0.04,
      miss: 0.08,
    },
    fern: {
      ...base,
      pal: T.pal.fern,
      pal2: T.pal.fern2,
      wood: T.pal.green,
      L: 0.12,
      W: 0.45,
      n: 44,
      arr: 'opp',
      fwd: 0.8,
      droop: 0.35,
      roll: 0.7,
      shoot: 0.45,
    },
    ivy: { ...base, pal: e, pal2: c, L: 0.11, W: 0.75, n: 42, shoot: 0.42 },
  };
}
const area = (sp) => sp.L * sp.L * sp.W * 0.65 * 0.88;

const ell = (x, z) => Math.hypot((x - R.cx) / R.a, (z - R.cz) / R.b);

export function roofWant(x, z) {
  const lee = ss(-0.5, -3.5, x) * 0.7 + ss(-5, -8.5, z) * 0.35;
  const crown = 1 - 0.6 * ss(0.7, 0.4, Math.hypot((x + 0.3) / R.a, (z + 2.2) / R.b));
  const k = Math.max(0, 1 - lee) * crown * ss(0.25, 0.45, fbm(x * 0.45, z * 0.45, 5, 3) + 0.1 - lee * 0.3);
  return k < 0.15 ? 0 : k;
}
const wallLow = (s, lo) => lo + 1.6 * (fbm(s * 0.5, lo, 13, 3) - 0.35) * 1.5;
const wallWant = (s, y, lo) => {
  const b = wallLow(s, lo),
    k = 0.9 * ss(0.2, 0.4, fbm(s * 0.6, y * 0.6, 21, 3) + 0.1) * ss(b - 0.3, b + 0.8, y);
  return k < 0.12 ? 0 : k;
};

class Net {
  constructor(T, sp) {
    this.T = T;
    this.sp = sp;
    this.H = new Map();
    this.nodes = [];
  }
  key(x, y, z) {
    return ((Math.floor(x) + 32) * 64 + Math.floor(y) + 16) * 128 + Math.floor(z) + 64;
  }
  node(p, d, r, lvl, sp) {
    const n = { p, d, r, lvl, sp: sp || this.sp },
      k = this.key(p[0], p[1], p[2]);
    let l = this.H.get(k);
    if (!l) this.H.set(k, (l = []));
    l.push(n);
    this.nodes.push(n);
    return n;
  }
  run(pts, r0, r1, o = {}) {
    if (pts.length < 2) return null;
    const T = this.T,
      sp = o.sp || this.sp;
    if (o.draw !== false) {
      if (r0 >= 0.009 || o.mesh)
        wood(T, pts, r0, r1, sp, r0 > 0.03 ? 7 : r0 > 0.016 ? 5 : 4, { ao: 0.85, style: 0, col: o.col || sp.bark });
      else
        for (let i = 0; i < pts.length - 1; i += 12) {
          const s = pts.slice(i, i + 13),
            n = pts.length - 1;
          T.K.spray(s[0], s[s.length - 1], { flex: 0, flutter: 0 });
          stem(T, s, mix(r0, r1, i / n), mix(r0, r1, Math.min(n, i + 12) / n), T.pal.wood2);
        }
    }
    let acc = 1;
    const n = pts.length - 1,
      gap = o.gap ?? 0.22;
    for (let i = 0; i <= n; i++) {
      if (i) acc += dist(pts[i], pts[i - 1]);
      if (acc < gap && i < n) continue;
      acc = 0;
      this.node(
        pts[i],
        norm(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)])),
        mix(r0, r1, i / n),
        o.lvl ?? 0,
        sp,
      );
    }
    return pts;
  }
  near(p, reach = 1.6, g = null, bias = 0) {
    let best = null,
      bd = reach;
    const R1 = Math.ceil(reach),
      cx = Math.floor(p[0]),
      cy = Math.floor(p[1]),
      cz = Math.floor(p[2]);
    for (let i = -R1; i <= R1; i++)
      for (let j = -R1; j <= R1; j++)
        for (let k = -R1; k <= R1; k++) {
          const l = this.H.get(((cx + i + 32) * 64 + cy + j + 16) * 128 + cz + k + 64);
          if (!l) continue;
          for (const n of l) {
            const dx = p[0] - n.p[0],
              dy = p[1] - n.p[1],
              dz = p[2] - n.p[2];
            let d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (d > reach * 1.3) continue;
            if (g) d += bias * (d - (dx * g[0] + dy * g[1] + dz * g[2]));
            if (n.lvl > 1) d += 0.08 * n.lvl;
            if (d < bd) {
              bd = d;
              best = n;
            }
          }
        }
    return best;
  }
}

function rope(T, a, b, sag, wob = 0.05, step = 0.25) {
  const r = T.rng,
    l = dist(a, b),
    n = clamp(Math.round(l / step), 4, 40),
    ph = r() * 9,
    s = norm([b[2] - a[2] + 1e-3, 0, a[0] - b[0]]),
    out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      e = 4 * t * (1 - t),
      p = mix3(a, b, t),
      w = (noise(t * l * 0.8, ph, 3) - 0.5) * 2 * wob * Math.min(1, e * 2);
    out.push([p[0] + s[0] * w, p[1] - sag * e, p[2] + s[2] * w]);
  }
  return out;
}

function along(T, fn, len, amp = 0.06, step = 0.22, lift = 0) {
  const n = clamp(Math.round(len / step), 3, 160),
    sd = T.rng() * 50,
    out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      [p, s, o] = fn(t),
      w = ((noise(t * len * 0.9, sd, 5) - 0.5) * 2 + (noise(t * len * 3.1, sd + 4, 6) - 0.5) * 0.5) * amp;
    out.push([p[0] + s[0] * w + o[0] * lift, p[1] + s[1] * w + o[1] * lift, p[2] + s[2] * w + o[2] * lift]);
  }
  return out;
}

export function twine(T, x, z, rr, y0, y1, sp, o = {}) {
  const r = T.rng,
    n = o.n ?? 3,
    th = o.th ?? 0.03,
    out = [];
  for (let k = 0; k < n; k++) {
    const a0 = (o.face ?? r() * TAU) + k * 2.1 + r(),
      turns = (o.turns ?? (y1 - y0) / 3.2) * (k === 1 ? -0.8 : 1) * (0.8 + 0.4 * r()),
      m = Math.ceil((y1 - y0) / 0.14),
      pts = [],
      ph = r() * 6;
    const rad = th * (k ? 0.55 + 0.3 * r() : 1);
    const fa = a0 + (r() - 0.5),
      fd = rr + 0.18 + 0.15 * r();
    if (o.foot !== false) pts.push([x + Math.cos(fa) * fd, y0 - 0.15, z + Math.sin(fa) * fd]);
    for (let i = 0; i <= m; i++) {
      const t = i / m,
        y = mix(y0 + (o.foot !== false ? 0.25 : 0), y1, t);
      let a = a0 + turns * TAU * t + 0.25 * Math.sin(t * 9 + ph);
      if (o.half) a = o.face + Math.sin(a0 + turns * TAU * t) * o.half;
      const d = rr + rad * 0.9 + 0.012 * Math.sin(t * 13 + ph) + (i === 0 && o.foot !== false ? 0.06 : 0);
      pts.push([x + Math.cos(a) * d, y, z + Math.sin(a) * d]);
    }
    wood(T, pts, (t) => rad * mix(1.25, 0.7, t), 0, sp, rad > 0.025 ? 7 : 5, { ao: 0.85, style: 0, col: sp.bark });
    out.push(pts);
  }
  return out;
}

function shoot(T, p, d, len, sp, count, free, o = {}) {
  const r = T.rng,
    g = o.g ?? sp.g,
    n = 3,
    ds = len / n,
    pts = [p],
    pad = o.pad ?? 0;
  let D = d,
    cur = p;
  for (let i = 1; i <= n; i++) {
    D = norm([D[0] + (r() - 0.5) * 0.3, D[1] + (r() - 0.5) * 0.2 - (g * (0.4 + i / n)) / n, D[2] + (r() - 0.5) * 0.3]);
    let q = madd(cur, D, ds);
    if (free(q[0], q[1], q[2]) < pad) {
      const G = C.grad(free, q, 0.12),
        dn = dot(D, G);
      if (dn < -0.85 && i > 1) break;
      D = norm(madd(D, G, 0.2 - dn));
      q = madd(cur, D, ds);
      if (free(q[0], q[1], q[2]) < pad - 0.06) break;
    }
    pts.push(q);
    cur = q;
  }
  if (pts.length < 3) return 0;
  const l = (pts.length - 1) * ds,
    c0 = T.K.count,
    want = clamp(Math.round((count * (pts.length - 1)) / n), 5, 100);
  spray(T, pts[0], cur, sp.flex, sp.flutter, -1);
  stem(T, pts, sp.r * 1.3, sp.r * 0.5, sp.wood);
  leavesOn(T, pts, sp, {
    up: o.up,
    tone: o.tone,
    shade: o.shade,
    k: o.k ?? 1,
    dens: want / Math.max(0.5, l * (1 - sp.t0) * sp.n),
    minN: 5,
  });
  return T.K.count - c0;
}

function spread(T, net, cells, free, o = {}) {
  const r = T.rng,
    W = T.W,
    sun = W.sun,
    reach = o.reach ?? 1.5,
    thick = o.thick ?? 0.4;
  for (const c of cells) {
    const n = net.near(c.p, 2.5);
    c.k = (n ? dist(n.p, c.p) : 3) + r() * 0.5;
  }
  cells.sort((a, b) => a.k - b.k);
  let left = cells;
  for (let pass = 0; pass < 4 && left.length; pass++) {
    const next = [];
    for (const c of left) {
      const n = net.near(c.p, pass < 3 ? reach : reach * 1.6, c.g, o.bias ?? 0.5);
      if (!n) {
        next.push(c);
        continue;
      }
      const sp = c.sp || (o.inherit && r() < o.inherit ? n.sp : o.pick(c.p));
      const d = dist(n.p, c.p);
      let lat = [n.p, c.p];
      if (d > 0.18) {
        const tip = madd(c.p, c.n, (r() - 0.3) * thick * 0.5),
          mid = mix3(n.p, tip, 0.5);
        const m2 = madd(madd(mid, n.d, d * 0.25), [0, -1, 0], (o.sag ?? 0.08) * d);
        lat = C.arc(n.p, m2, tip, clamp(Math.round(d / 0.2), 2, 8));
        let cut = lat.length;
        for (let i = 1; i < lat.length; i++)
          if (free(...lat[i]) < -0.05) {
            cut = i;
            break;
          }
        if (cut < 2) continue;
        lat = lat.slice(0, cut);
        const rr = clamp(Math.min(n.r * 0.8, 0.005 + d * 0.006), 0.004, 0.014);
        net.run(lat, rr, 0.003, { lvl: n.lvl + 1, sp, gap: 0.25 });
      }
      clothe(T, lat, c, sp, c.want, free, o);
    }
    left = next;
  }
}

function clothe(T, lat, c, sp, want, free, o) {
  const r = T.rng,
    sun = T.W.sun,
    thick = c.thick ?? o.thick ?? 0.4,
    A = area(sp);
  let count = want / A;
  if (count < 4) return;
  const per = o.per ?? clamp(sp.n * sp.shoot * 1.1, 14, 40),
    ns = clamp(Math.round(count / per), 1, 40),
    each = count / ns;
  const tip = lat[lat.length - 1],
    dir = dist(lat[0], tip) > 0.1 ? norm(sub(tip, lat[0])) : c.g || [1, 0, 0];
  const N = c.n;
  let S = cross(dir, N);
  S = C.len(S) < 0.1 ? C.anyPerp(dir) : norm(S);
  const tone = (o.tone ?? 0.42) + (noise(c.p[0] * 0.9 + c.p[1] * 0.7, c.p[2] * 0.9, 17) - 0.5) * 0.3;
  const rim = sun ? sun.d(...tip) : 9,
    near = rim < 0.9;
  const inward = near ? scale(sun.out(...tip), -1) : null;
  for (let i = 0; i < ns; i++) {
    const u = 0.35 + 0.65 * Math.sqrt(r()),
      q = at(lat, u),
      sg = i & 1 ? 1 : -1;
    const an = (0.25 + 1.1 * r()) * sg * (o.fan ?? 1),
      lift = (r() - (o.back ?? 0.35)) * (0.5 + thick * 1.6);
    let d = [
      dir[0] * Math.cos(an) + S[0] * Math.sin(an) + N[0] * lift,
      dir[1] * Math.cos(an) + S[1] * Math.sin(an) + N[1] * lift,
      dir[2] * Math.cos(an) + S[2] * Math.sin(an) + N[2] * lift,
    ];
    if (c.g && o.pull) d = madd(d, c.g, o.pull);
    let len = sp.shoot * (o.len ?? 1) * (0.75 + 0.6 * r()),
      pad = 0,
      k = (o.k ?? 1) * (c.k2 ?? 1),
      tn = tone + (r() - 0.5) * 0.1;
    if (near) {
      const t = r(),
        firm = sun.rim(...q),
        m = Math.min(1, sun.size(...q));
      d = madd(norm(d), inward, t < 0.5 ? 0.7 : 0.1);
      pad = t < 0.3 ? -0.1 * m : (0.03 + 0.3 * r() * (1.2 - firm)) * (0.3 + m * 0.7);
      len *= 0.8 + 0.5 * r();
      k *= 0.9;
      tn += 0.12;
    }
    const base = thick > 0.3 && i > 1 ? madd(q, N, (r() - 0.4) * thick * 0.5) : q;
    const up = jit(r, o.up ? o.up(c, d) : [N[0] * 0.5 + d[0] * 0.3, 1, N[2] * 0.5 + d[2] * 0.3], 0.6);
    const deep = clamp(0.5 + lift);
    shoot(T, base, norm(d), len, sp, each, free, {
      up,
      tone: tn,
      shade: mix(0.82, 1, deep),
      g: (o.g ?? sp.g) * (0.5 + r()),
      pad,
      k,
    });
  }
}

function dress(T, pts, sp, free, o = {}) {
  const r = T.rng,
    sd = r() * 40;
  let s = 0;
  for (let i = 0; i < pts.length - 1; i += 2) {
    const seg = pts.slice(i, Math.min(pts.length, i + 3));
    if (seg.length < 2) break;
    const l = C.plen(seg);
    s += l;
    const m = seg[1];
    if (noise(s * 0.8, sd, 8) < (o.bare ?? 0.4) || free(...m) < 0.05) continue;
    const up = o.up ? o.up(m) : [0, 1, 0];
    spray(T, seg[0], seg[seg.length - 1], 0.15, 0.3, -1);
    leavesOn(T, seg, sp, {
      up,
      tone: (o.tone ?? 0.4) + (r() - 0.5) * 0.1,
      dens: o.dens ?? 0.8,
      k: o.k ?? 1,
      t0: 0,
      minN: 4,
      shade: 0.9,
    });
  }
}

const GIRDER = L.eave - 0.25;
const pickMain = (S) => (p) => {
  const v = noise(p[0] * 0.35 + p[1] * 0.2, p[2] * 0.35, 77);
  return v < 0.4 ? S.big : v < 0.62 ? S.mid : S.fine;
};

export function canopy(T, spec = {}) {
  const W = T.W,
    sun = W.sun,
    r = (T.rng = C.makeRng(spec.seed ?? 2024)),
    S = kinds(T),
    dens = (spec.dens ?? 1) * T.dens;
  const LAI = (spec.lai ?? 3.2) * dens,
    st = (T.canopyStats = {});
  const planned = !!sun?.cover.length;
  const amb = spec.ambient ?? (planned ? 0.7 : 1);
  const shell = (x, y, z) =>
    Math.min(x - L.x0 - 0.1, L.x1 - 0.1 - x, z - L.z0 - 0.1, L.z1 - 0.1 - z, F.roof(x, 0) - 0.25 - y);
  const light = W.light,
    hard = W.hard;
  const free = (x, y, z) => {
    const s = shell(x, y, z);
    if (s < -0.1) return s;
    return Math.min(s, light(x, y, z), y < 5 ? hard(x, y, z) : 9);
  };
  T.free = free;
  const open = (x, y, z) => Math.min(shell(x, y, z), y < 5 ? hard(x, y, z) : 9);
  const asked = (x, y, z) =>
    sun
      ? Math.max(sun.collar(x, y, z) * (spec.collar ?? 1), clamp(sun.shade(x, y, z) / 2) * (1 - sun.screen(x, y, z)))
      : 0;
  const want = (x, y, z, k) => {
    const a = asked(x, y, z),
      w = Math.max(k * amb, a, Light.shadeWant ? Light.shadeWant(x, y, z) * 0.8 : 0);
    return w < 0.1 ? 0 : w * (sun ? sun.dens(x, y, z) : 1);
  };
  const pick = pickMain(S);
  const had = cover(0.5).addRange(T.K.L.a, 0, T.K.count);
  const less = (x, y, z) => 1 - 0.65 * ss(0.4, 2.2, had.at(x, y, z));
  const mark = (name, c0) => {
    st[name] = T.K.count - c0;
  };
  const zones = [];
  let c0 = T.K.count;
  const dome = new Net(T, S.mid);
  const dY = (x, z) => C.domeY(x, z) - 0.05;
  const dN = (x, z) => {
    const e = 0.3;
    return norm([(dY(x + e, z) - dY(x - e, z)) * 1.0, -2 * e, dY(x, z + e) - dY(x, z - e)]);
  };
  const eye = (x, z) =>
    ss(0.36, 0.55, ell(x, z) + (noise(x * 0.8, z * 0.8, 4) - 0.5) * 0.2 + 0.06 * ss(0, 2, x - R.cx));
  const domeWant = (x, y, z) => want(x, y, z, roofWant(x, z)) * eye(x, z);
  const ribs = R.up.map((t, i) => {
    let k = 0,
      top = 0;
    for (let u = 0.05; u < 1; u += 0.1) {
      const p = domeP(t, u),
        w = domeWant(...p);
      k = Math.max(k, w);
      if (w > 0.25) top = u;
    }
    return {
      t,
      i,
      k,
      top: top ? clamp(top + 0.1 + (r() - 0.3) * 0.2, 0.3, 0.95) : r() < 0.5 ? 0.2 + 0.2 * r() : 0,
      sp: pick(ringP(t, R.yU)),
    };
  });
  for (let i = 0; i < 12; i++) {
    const a = ribs[i],
      b = ribs[(i + 1) % 12];
    if (!a.top && !b.top) continue;
    const t0 = a.t,
      t1 = a.t + TAU / 12;
    for (let k = 0; k < 2; k++)
      dome.run(
        along(
          T,
          (u) => {
            const t = mix(t0, t1, u);
            return [ringP(t, R.yU - 0.12 - k * 0.14, 1, -0.09), [0, 1, 0], scale(ringN(t), -1)];
          },
          2.6,
          0.07,
        ),
        0.022 - k * 0.008,
        0.016 - k * 0.006,
        { sp: a.sp },
      );
  }
  for (const rb of ribs) {
    if (!rb.top) continue;
    const side = C.ringT(rb.t);
    for (let k = 0; k < 2; k++) {
      const top = rb.top * (k ? 0.7 : 1),
        ph = r() * 6;
      const pts = along(
        T,
        (u) => {
          const v = u * top,
            a = v * 22 + ph;
          return [domeP(rb.t, v, -C.domeDepth(v) * (0.5 + 0.6 * Math.sin(a))), side, [0, 1, 0]];
        },
        top * 5,
        0.09,
        0.18,
      );
      dome.run(pts, k ? 0.016 : 0.028, 0.007, { sp: rb.sp });
      dress(T, pts, rb.sp, free, { bare: rb.k < 0.3 ? 0.55 : 0.4, dens: 0.7 });
    }
  }
  for (let i = 0; i < 12; i++) {
    const a = ribs[i],
      b = ribs[(i + 1) % 12];
    if (a.top < 0.45 && b.top < 0.45) continue;
    const from = a.top >= 0.45 ? a.t : a.t + TAU / 12,
      to = a.top >= 0.45 ? a.t + TAU / 12 : a.t,
      full = a.top >= 0.45 && b.top >= 0.45;
    dome.run(
      along(
        T,
        (u) => {
          const t = mix(from, to, full ? u : u * 0.6);
          return [domeP(t, 0.4, -0.06 - 0.12 * Math.sin(u * Math.PI)), ringN(t), [0, -1, 0]];
        },
        2,
        0.08,
      ),
      0.014,
      0.006,
      { sp: a.sp, lvl: 1 },
    );
  }
  const domeO = { pick, inherit: 0.6, reach: 1.4, thick: 0.45, sag: 0.12, g: 0.5, pull: 0.3, back: 0.4 };
  {
    const cells = [],
      step = 0.5;
    for (let x = R.cx - R.a; x <= R.cx + R.a; x += step)
      for (let z = R.cz - R.b; z <= R.cz + R.b; z += step) {
        const X = x + (r() - 0.5) * step,
          Z = z + (r() - 0.5) * step;
        if (ell(X, Z) > 1.02) continue;
        const Y = dY(X, Z) - 0.05;
        if (free(X, Y, Z) < -0.1) continue;
        const k = domeWant(X, Y, Z);
        if (k < 0.1) continue;
        cells.push({
          p: [X, Y, Z],
          n: dN(X, Z),
          g: norm([R.cx - X, 0.3, R.cz - Z]),
          want: k * LAI * (spec.dome ?? 1.1) * step * step * less(X, Y, Z),
          thick: 0.3 + 0.4 * Math.min(1, k),
        });
      }
    spread(T, dome, cells, free, domeO);
  }
  zones.push({
    net: dome,
    free,
    open,
    o: domeO,
    n: (p) => dN(p[0], p[2]),
    hit: (p) => ell(p[0], p[2]) < 1.02 && p[1] > dY(p[0], p[2]) - 0.15 && eye(p[0], p[2]) > 0.3,
  });
  mark('dome', c0);
  c0 = T.K.count;
  const outer = new Net(T, S.mid);
  const wallHit = (t) => {
    const dx = R.a * Math.cos(t),
      dz = R.b * Math.sin(t);
    let s = 1e9;
    if (dx > 1e-6) s = Math.min(s, (L.x1 - 0.22 - R.cx) / dx);
    if (dx < -1e-6) s = Math.min(s, (L.x0 + 0.3 - R.cx) / dx);
    if (dz > 1e-6) s = Math.min(s, (L.z1 - 0.22 - R.cz) / dz);
    if (dz < -1e-6) s = Math.min(s, (L.z0 + 0.22 - R.cz) / dz);
    return [R.cx + dx * s, R.cz + dz * s, s];
  };
  const holdY = (x, z) => (x > L.x1 - 0.4 ? GIRDER + 0.1 : Math.min(GIRDER + 0.9, F.roof(x, 0) - 1.0));
  const oY = (x, z) => {
    const t = Math.atan2((z - R.cz) / R.b, (x - R.cx) / R.a),
      e = ell(x, z),
      [hx, hz, s] = wallHit(t),
      u = clamp((e - 1) / Math.max(0.05, s - 1));
    return Math.min(
      F.roof(x, 0) - 0.7,
      mix(R.yU - 0.05, holdY(hx, hz), u) - 0.35 * Math.sin(u * Math.PI) * Math.min(1, (s - 1) * 1.5),
    );
  };
  const NR = 40;
  for (let i = 0; i < NR; i++) {
    const t = ((i + (r() - 0.5) * 0.6) / NR) * TAU,
      a = ringP(t, R.yU - 0.1, 1, 0.08),
      t2 = t + (r() - 0.5) * 0.12,
      [hx, hz] = wallHit(t2),
      b = [hx, holdY(hx, hz) + (r() - 0.3) * 0.5, hz];
    let k = 0;
    for (const u of [0.2, 0.5, 0.8]) {
      const m = mix3(a, b, u);
      k = Math.max(k, want(m[0], m[1], m[2], roofWant(m[0], m[2])));
    }
    if (k < 0.2) continue;
    const m = mix3(a, b, 0.5),
      l = dist(a, b),
      sp = pick(m),
      pts = rope(T, a, b, Math.min(0.6, 0.12 * l + 0.1) * (0.7 + 0.6 * r()), 0.08);
    outer.run(pts, 0.016 + 0.008 * r(), 0.012, { sp });
    if (l > 1.5 && r() < 0.6)
      outer.run(
        pts.map((p, j) => [
          p[0] + 0.03 * Math.cos(j * 1.3),
          p[1] + 0.03 * Math.sin(j * 1.3) - 0.02,
          p[2] + 0.03 * Math.sin(j),
        ]),
        0.009,
        0.007,
        { sp, gap: 9 },
      );
    dress(T, pts, sp, free, { bare: 0.45, dens: 0.8 });
  }
  const vault = new Net(T, S.mid),
    vY = (x) => F.roof(x, 0) - 0.75;
  for (const zr of [-6, -3, 0, 3, 6]) {
    const sp = pick([4, 7, zr]);
    const pts = along(
      T,
      (u) => {
        const x = mix(5.05, 1.5, u),
          p = ribP(x, zr, 0.03),
          q = ribP(x, zr, 1);
        return [p, [0, 0, 1], sub(q, p)];
      },
      5.5,
      0.08,
    );
    let nk = 0;
    pts.forEach((p, i) => {
      if (
        asked(p[0], p[1], p[2] + 0.8) > 0.2 ||
        asked(p[0], p[1], p[2] - 0.8) > 0.2 ||
        (i < 10 && roofWant(p[0], p[2]) > 0.3)
      )
        nk = i;
    });
    const keep = pts.slice(0, Math.min(pts.length, nk + 3));
    if (nk > 3) {
      vault.run(keep, 0.022, 0.008, { sp });
      dress(T, keep, sp, free, { bare: 0.5 });
    }
  }
  const vN = (p) => norm([-(F.roof(p[0] - 0.2, 0) - F.roof(p[0] + 0.2, 0)) / 0.4, -1, 0]);
  const vaultO = { pick, inherit: 0.6, reach: 1.8, thick: 0.4, sag: 0.15, g: 0.6, back: 0.4 };
  if (sun) {
    const cells = [],
      step = 0.45;
    for (let x = 1.5; x < 5.1; x += step)
      for (let z = -8.6; z < 8.7; z += step) {
        const X = x + (r() - 0.5) * step,
          Z = z + (r() - 0.5) * step,
          Y = vY(X) - 0.1;
        const k = asked(X, Y, Z);
        if (k < 0.2 || free(X, Y, Z) < 0) continue;
        const below = [
          X - ((1.2 * sun.S[0]) / sun.S[1]) * (Y - 6.6),
          6.6,
          Z - ((1.2 * sun.S[2]) / sun.S[1]) * (Y - 6.6),
        ];
        if (Y < 7.3 || (ell(below[0], below[2]) < 1 && eye(below[0], below[2]) > 0.6)) continue;
        cells.push({
          p: [X, Y, Z],
          n: vN([X]),
          g: norm([-0.5, 0.6, Z - 3 * Math.round(Z / 3)]),
          want: k * LAI * 0.8 * step * step * less(X, Y, Z),
          thick: 0.4,
        });
      }
    spread(T, vault, cells, free, vaultO);
  }
  const outerO = { pick, inherit: 0.6, reach: 1.5, thick: 0.6, sag: 0.15, g: 0.7, back: 0.45 };
  {
    const cells = [],
      step = 0.5;
    for (let x = L.x0 + 0.3; x <= L.x1 - 0.2; x += step)
      for (let z = L.z0 + 0.3; z <= L.z1 - 0.2; z += step) {
        const X = x + (r() - 0.5) * step,
          Z = z + (r() - 0.5) * step;
        if (ell(X, Z) < 1.0) continue;
        const Y = oY(X, Z) + (r() - 0.5) * 0.2;
        if (free(X, Y, Z) < -0.1) continue;
        const k = want(X, Y, Z, roofWant(X, Z));
        if (k < 0.1) continue;
        cells.push({
          p: [X, Y, Z],
          n: [0, -1, 0],
          g: norm([X - R.cx, -0.2, Z - R.cz]),
          want: k * LAI * step * step * less(X, Y, Z),
          thick: 0.4 + 0.5 * Math.min(1, k),
        });
      }
    spread(T, outer, cells, free, outerO);
  }
  zones.push({
    net: outer,
    free,
    open,
    o: outerO,
    n: () => [0, -1, 0],
    hit: (p) => ell(p[0], p[2]) >= 1.0 && p[1] > oY(p[0], p[2]) - 0.1 && p[0] < L.x1 - 0.6,
  });
  zones.push({ net: vault, free, open, o: vaultO, n: vN, hit: (p) => p[1] > vY(p[0]) - 0.2, last: true });
  const falls = (net, n, len, gap, ok = () => true) => {
    const done = [];
    let tries = 0;
    while (done.length < n && tries++ < n * 12 && net.nodes.length) {
      const q = net.nodes[(r() * net.nodes.length) | 0];
      if (
        q.lvl > 1 ||
        !ok(q.p) ||
        (spec.calm || []).some((c) => Math.hypot(q.p[0] - c[0], q.p[2] - c[1]) < c[2]) ||
        free(...q.p) < 0.3 ||
        done.some((p) => dist(p, q.p) < gap)
      )
        continue;
      done.push(q.p);
      const a = r() * TAU;
      tress(
        T,
        q.p,
        [Math.cos(a), 0, Math.sin(a)],
        len * (0.6 + 0.8 * r()),
        3 + ((r() * 4) | 0),
        r() < 0.6 ? S.hang : S.hang2,
        { free: (x, y, z) => Math.min(free(x, y, z), y - 3.2), reach: 0.1, splay: 0.1, k: 1.15, tone: 0.4, w: 0.15 },
      );
    }
  };
  falls(dome, 8, 1.2, 1.8, (p) => domeWant(...p) > 0.4);
  falls(outer, 11, 1.3, 1.7);
  mark('outer', c0);
  c0 = T.K.count;
  const wall = (o) => {
    const net = new Net(T, S.mid),
      { len, P, N, A, posts, lo, hi } = o;
    const lim = (x, y, z) => Math.min(o.keep ? o.keep(x, y, z) : 9, y < 1.6 ? F.keepD(x, y, z) + 0.05 : 9, y - 0.9);
    const wf = (x, y, z) => Math.min(free(x, y, z), lim(x, y, z));
    const lowAt = (s, y) => {
      const b = wallLow(s, lo);
      if (!planned) return b;
      const p = P(s, y, 0.3),
        l = sun.low(...p);
      return l < 9 ? Math.min(b, l + (noise(s * 1.1, 3, 19) - 0.5) * 0.6) : b;
    };
    const wnt = (s, y) => {
      const p = P(s, y, 0.3),
        base = wallWant(s, y, lo) * (o.amb ?? 1);
      if (!planned) return y > lo - 0.2 ? want(p[0], p[1], p[2], base) : 0;
      const l = lowAt(s, y),
        a = asked(...p) * ss(l - 0.3, l + 0.3, y),
        w = Math.max(base * amb, a);
      return w < 0.1 ? 0 : w * sun.dens(...p);
    };
    const any = (s0, s1, y0, y1) => {
      for (let s = s0; s <= s1; s += 0.5) for (let y = y0; y <= y1; y += 0.5) if (wnt(s, y) > 0.25) return true;
      return false;
    };
    posts.forEach((s) => {
      const f = P(s, 0, 0.12),
        g = W.ground(f[0], f[2]),
        sp = pick(P(s, 4, 0.3)),
        top = Math.min(hi, o.top(s) - 0.3),
        face = Math.atan2(N[2], N[0]);
      const rooted = o.rooted(s - o.s0);
      const st2 = twine(T, f[0], f[2], 0.07, rooted ? g : lo + 0.6, Math.min(top, GIRDER), sp, {
        n: rooted ? 2 : 1,
        th: rooted ? 0.024 : 0.014,
        face,
        half: 1.5,
        turns: rooted ? 1.6 : 0.8,
        foot: rooted,
      });
      for (const pts of st2) {
        net.run(pts, 0.02, 0.014, { draw: false, sp });
        if (rooted)
          dress(
            T,
            pts.filter((p) => p[1] > 1.0),
            sp,
            wf,
            { bare: 0.4, dens: 0.9, up: () => [N[0], 0.4, N[2]] },
          );
      }
      if (top > GIRDER + 0.5)
        net.run(
          along(T, (u) => [P(s, mix(GIRDER, top, u), 0.14), A, N], top - GIRDER, 0.08),
          0.018,
          0.007,
          { sp },
        );
    });
    for (const y of o.rows)
      for (let i = 0; i < posts.length - 1; i++) {
        const a = posts[i],
          b = posts[i + 1],
          m = (a + b) / 2;
        if (o.top(m) < y + 0.3) continue;
        if (y < 4.2 && !any(a, b, y - 0.6, y + 0.6)) continue;
        const sp = pick(P(m, y, 0.3)),
          rev = r() < 0.5,
          sag = 0.1 + 0.3 * r();
        net.run(
          along(
            T,
            (u) => {
              const v = rev ? 1 - u : u;
              return [P(mix(a, b, v), y - sag * 4 * u * (1 - u), 0.16 + 0.06 * Math.sin(u * 3)), [0, 1, 0], N];
            },
            b - a,
            0.07,
          ),
          0.016,
          0.01,
          { sp },
        );
        if (y > 3 && r() < 0.6)
          net.run(rope(T, P(a, y, 0.2), P(mix(a, b, 0.5 + 0.5 * r()), y, 0.2), 0.4 + 0.5 * r(), 0.03), 0.01, 0.007, {
            sp,
            lvl: 1,
          });
      }
    const cells = [],
      step = 0.45,
      y0 = planned ? 1.0 : lo - 0.6;
    for (let s = 0.2; s < len; s += step)
      for (let y = y0; y < hi + 0.3; y += step) {
        const s2 = s + (r() - 0.5) * step,
          y2 = y + (r() - 0.5) * step;
        if (y2 > o.top(s2) - 0.45) continue;
        const p = P(s2, y2, 0.22 + 0.2 * r());
        if (wf(...p) < -0.1) continue;
        const k = wnt(s2, y2);
        if (k < 0.1) continue;
        let ps = posts[0];
        for (const q of posts) if (Math.abs(q - s2) < Math.abs(ps - s2)) ps = q;
        const sg = s2 > ps ? 1 : -1,
          b = lowAt(s2, y2);
        cells.push({
          p,
          n: N,
          g: norm([A[0] * sg, y2 > GIRDER || y2 < 2.6 ? 0.6 : -0.5, A[2] * sg]),
          want: k * LAI * (spec.wall ?? 1) * step * step * less(...p),
          thick: 0.45,
          k2: mix(0.85, 1.15, ss(b, b + 2.5, y2)),
        });
      }
    const wo = {
      pick,
      inherit: 0.5,
      reach: 1.3,
      thick: 0.45,
      sag: 0.12,
      g: 0.9,
      pull: 0.4,
      back: 0.25,
      bias: 0.6,
      up: () => [N[0] * 0.8, 0.7, N[2] * 0.8],
    };
    spread(T, net, cells, wf, wo);
    for (let s = 0.4 + r() * 0.6; s < len - 0.3; s += 0.7 + 1.1 * r()) {
      let y = wallLow(s, lo) + 0.5;
      for (let yy = y0; yy < y; yy += 0.3)
        if (wnt(s, yy) > 0.3) {
          y = yy + 0.3;
          break;
        }
      y += 0.4 * r();
      const q = net.near(P(s, y, 0.3), 0.8);
      if (!q || (q.lvl < 1 && wnt(s, y) < 0.2) || wf(...q.p) < 0.2) continue;
      const fl = Math.min(1.9, q.p[1] - 0.9);
      tress(T, q.p, N, 0.6 + 1.0 * r(), 3 + ((r() * 5) | 0), r() < 0.55 ? S.hang : S.hang2, {
        free: (x, yy, z) => Math.min(wf(x, yy, z), yy - Math.max(0.9, fl)),
        reach: 0.12,
        w: 0.25,
        k: 1.2,
        tone: 0.42,
        at: (v) => madd(madd(q.p, A, v * 0.3), N, r() * 0.1),
      });
    }
    zones.unshift({
      net,
      free: wf,
      open: (x, y, z) => Math.min(open(x, y, z), lim(x, y, z)),
      o: wo,
      n: () => N,
      hit: o.hit,
      wall: true,
    });
  };
  const door = (x, y, z) => Math.max(Math.abs(x - ARCH.doorX) - ARCH.doorHW - 0.15, y - ARCH.doorTop - 0.5);
  wall({
    len: 17.6,
    P: (s, y, o) => [L.x1 - o, y, s - 8.8],
    N: [-1, 0, 0],
    A: [0, 0, 1],
    lo: 2.8,
    hi: 7.4,
    rows: [1.7, 2.6, 3.5, 4.5, GIRDER, 7.0],
    posts: ARCH.ribs.map((z) => clamp(z, L.z0 + 0.15, L.z1 - 0.15) + 8.8),
    s0: 8.8,
    rooted: (z) => Math.abs(z) < 7,
    top: () => 8.2,
    hit: (p) => p[0] > L.x1 - 0.55,
  });
  const pa = ARCH.doorX - ARCH.doorHW - 0.05,
    pb = ARCH.doorX + ARCH.doorHW + 0.05;
  wall({
    len: 10.6,
    P: (s, y, o) => [s - 5.3, y, L.z1 - o],
    N: [0, 0, -1],
    A: [1, 0, 0],
    lo: 2.6,
    hi: 7.8,
    rows: [3.0, 3.9, 4.8, GIRDER, 7.0, 7.8],
    amb: spec.south ?? 1.8,
    posts: [L.x0 + 0.25, -2.6, pa, pb, 3.85, L.x1 - 0.2].map((x) => x + 5.3),
    s0: 5.3,
    rooted: (x) => Math.abs(x + 2.6) < 0.1 || Math.abs(x - 3.85) < 0.1,
    top: (s) => F.roof(s - 5.3, 0) - 0.2,
    keep: door,
    hit: (p) => p[2] > L.z1 - 0.55,
  });
  mark('walls', c0);
  if (sun) {
    c0 = T.K.count;
    screen(T, zones, S, false, dens);
    mark('screen', c0);
    c0 = T.K.count;
    st.missed = close(T, zones, false, spec, dens);
    mark('close', c0);
    c0 = T.K.count;
    rimGrowth(T, zones, S, 1, false, spec.fleck ?? 1);
    mark('rims', c0);
  }
  if (spec.wing !== false) {
    c0 = T.K.count;
    const held = sun && spec.hold !== false ? wingHeld(sun.list, sun.cover) : null;
    if (held) {
      const H = sunField(T.L.rim, held.open, held.cover),
        live = W.light;
      W.sun = H;
      W.light = (x, y, z) => Math.min(H.d(x, y, z), W.own(x, y, z));
      T.held = { sun: H, light: W.light, s0: T.K.sprays };
      fernery(T, S, spec, dens);
      T.held.s1 = T.K.sprays;
      W.sun = sun;
      W.light = live;
      st.held = true;
    } else fernery(T, S, spec, dens);
    mark('wing', c0);
  }
  T.covers = planned;
  return st;
}

function screen(T, zones, K, wing, dens) {
  const sun = T.W.sun,
    keep = T.rng,
    r = (T.rng = C.makeRng(77)),
    { S, U, V } = sun,
    M = cover(0.35),
    cs = 0.35,
    sp = K.screen;
  for (const o of sun.cover) {
    if (!o.screen || o.at[2] < L.z0 !== wing) continue;
    const x1 = wing ? L.wx1 : L.x1,
      zr = wing ? -10 : 0,
      low = o.low ?? 3.2,
      z0 = wing ? L.wz0 : L.z0,
      z1 = wing ? L.wz1 : L.z1;
    const shell = (x, y, z) =>
      Math.min(x1 - 0.12 - x, z - z0 - 0.15, z1 - 0.15 - z, F.roof(x, zr) - (wing ? 0.2 : 0.5) - y);
    const free = (x, y, z) => Math.min(shell(x, y, z), sun.d(x, y, z) - 0.05, T.W.hard(x, y, z), y - low + 0.3);
    for (let dv = -o.h - 0.3; dv <= o.h + 0.3; dv += cs)
      for (let du = -o.w - 0.3; du <= o.w + 0.3; du += cs) {
        const u = o.u0 + du,
          v = o.v0 + dv,
          p0 = sun.at(u, v, o.t0),
          d = Light.openD(o, ...p0, 0);
        if (d > 0.3) continue;
        const want = depthFor(o.k ?? 0.8) * clamp((0.3 - d) / 0.6) * screenFall(u, v) * Math.min(1, dens);
        if (want < 0.1 || M.one(u, v) >= want) continue;
        let t = 0.2;
        while (t < 16 && shell(...sun.at(u, v, o.t0 + t + 0.2)) > 0) t += 0.2;
        const p = sun.at(u, v, o.t0 + t - 0.25);
        if (p[1] < low || free(...p) < 0) continue;
        let n = null,
          net = null,
          bd = 3;
        for (const z of zones) {
          const q = z.net.near(p, bd);
          if (q) {
            bd = dist(q.p, p);
            n = q;
            net = z.net;
          }
        }
        if (!n) continue;
        if (bd > 0.2)
          net.run(
            C.arc(n.p, madd(mix3(n.p, p, 0.5), [0, -1, 0], 0.1 * bd), p, clamp(Math.round(bd / 0.22), 2, 10)),
            clamp(0.005 + bd * 0.005, 0.005, 0.012),
            0.003,
            { lvl: n.lvl + 1, sp, gap: 0.25 },
          );
        const wall = x1 - p[0] < 0.8,
          N = wall ? [-1, 0.35, 0] : [-0.4, 1, 0],
          up = [S[0] * 0.8 + N[0] * 0.2, S[1] * 0.8 + N[1] * 0.2, S[2] * 0.8];
        for (let k = 0; k < 14 && M.one(u, v) < want; k++) {
          const a = r() * TAU,
            ca = Math.cos(a),
            sa = Math.sin(a) * 0.8 - 0.4,
            len = 0.45 + 0.3 * r();
          const dir = wall ? [0, sa, ca] : [U[0] * ca + V[0] * sa, V[1] * sa, U[2] * ca + V[2] * sa];
          const c = madd(madd(madd(p, S, 0.15 - 0.3 * r()), U, (r() - 0.5) * 0.5), V, (r() - 0.5) * 0.5);
          const pts = [0, 0.33, 0.66, 1].map((w) => {
            const q = madd(c, dir, len * (w - 0.5));
            q[1] -= 0.1 * w * w;
            return q;
          });
          if (free(...pts[0]) < 0 || free(...pts[3]) < 0) continue;
          const c0 = T.K.count;
          C.shootS(T, pts, sp, -1, { up: jit(r, up, 0.8), tone: 0.4 + (r() - 0.5) * 0.15 });
          M.addRange(T.K.L.a, c0, T.K.count);
        }
        if (wall && fbm(p[2] * 0.8, p[1] * 0.8, 5, 2) > 0.5 && r() < 0.4)
          tress(T, p, [-1, 0, 0], 0.5 + 0.8 * r(), 1, K.screenHang, { free, k: 1.1, reach: 0.08, w: 0.05 });
      }
  }
  T.rng = keep;
}

function close(T, zones, wing, spec, dens) {
  const sun = T.W.sun,
    r = T.rng,
    M = cover(0.3).add(T.K.L.a, T.K.count),
    { S, U, V } = sun,
    gain = (spec.close ?? 1.25) * Math.min(1, dens);
  const jobs = [],
    seen = new Set(),
    cs = 0.3;
  const job = (o, du, dv, target, low) => {
    const u = o.u0 + du,
      v = o.v0 + dv,
      key = Math.round(u / cs) * 4096 + Math.round(v / cs);
    if (seen.has(key)) return;
    const p0 = sun.at(u, v, o.t0);
    if (sun.d(...p0) < 0.1) return;
    seen.add(key);
    jobs.push({ u, v, t0: o.t0, want: target * gain, low });
  };
  const inWing = (o) => o.at[2] < L.z0;
  for (const o of sun.cover) {
    if (inWing(o) !== wing) continue;
    for (let dv = -o.h - 0.3; dv <= o.h + 0.3; dv += cs)
      for (let du = -o.w - 0.3; du <= o.w + 0.3; du += cs) {
        const p = sun.at(o.u0 + du, o.v0 + dv, o.t0),
          w = sun.shade(...p);
        if (w > 0.35) job(o, du, dv, w, o.low ?? 3.0);
      }
  }
  for (const o of sun.list) {
    if (inWing(o) !== wing || o.rim == null || o.rim < 0.5) continue;
    const R2 = Math.max(o.w, o.h) + 1.4;
    for (let dv = -R2; dv <= R2; dv += cs)
      for (let du = -R2; du <= R2; du += cs) {
        const p = sun.at(o.u0 + du, o.v0 + dv, o.t0),
          w = sun.collar(...p);
        if (wing && sun.raw(...p) > (spec.wingRim ?? 1.0)) continue;
        if (w > 0.4) job(o, du, dv, depthFor((spec.rimK ?? 0.88) * w), wing ? 1.0 : 1.8);
      }
  }
  let missed = 0;
  for (const j of jobs) {
    if (M.uv(j.u, j.v) >= j.want) continue;
    let hit = null,
      late = null;
    for (let t = 0.8; t < 18; t += 0.12) {
      const p = sun.at(j.u, j.v, j.t0 + t);
      if (p[1] > 11.5 || Math.abs(p[0]) > 6) break;
      if (p[1] < j.low - 0.1) continue;
      for (const z of zones)
        if (z.hit(p) && z.free(...p) > 0.02) {
          if (z.last) late ||= [z, p];
          else hit = [z, p];
          break;
        }
      if (hit) break;
    }
    hit ||= late;
    if (!hit) {
      missed++;
      continue;
    }
    const [z, p] = hit,
      free = z.free,
      net = z.net,
      lean = z.lean && z.lean.seen(...p) > 0.3 ? z.lean : null;
    const n = net.near(p, 2.2) || net.near(p, 3.2);
    if (!n) {
      missed++;
      continue;
    }
    const sp = z.o.inherit && r() < z.o.inherit ? n.sp : z.o.pick(p),
      N = z.n(p);
    let foot = n.p;
    const d = dist(n.p, p);
    if (d > 0.2) {
      const mid = madd(madd(mix3(n.p, p, 0.5), n.d, d * 0.2), [0, -1, 0], 0.1 * d),
        lat = C.arc(n.p, mid, p, clamp(Math.round(d / 0.22), 2, 10));
      net.run(lat, clamp(0.005 + d * 0.005, 0.005, 0.013), 0.003, { lvl: n.lvl + 1, sp, gap: 0.25 });
      foot = p;
    }
    const b = z.o.up ? z.o.up({ p }, N) : [0, 1, 0],
      sg = z.wall ? -1 : 1;
    const up = lean
      ? lean.face
      : norm([b[0] * 0.5 + S[0] * 0.7 * sg, b[1] * 0.5 + S[1] * 0.7, b[2] * 0.5 + S[2] * 0.7 * sg]);
    const tone = 0.4 + (noise(p[0] * 0.9 + p[1] * 0.7, p[2] * 0.9, 17) - 0.5) * 0.3,
      per = clamp(0.12 / area(sp), 10, 40);
    for (let k = 0; k < 12 && M.uv(j.u, j.v) < j.want; k++) {
      const a = r() * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a) * 0.8 - 0.3,
        len = 0.4 + 0.25 * r();
      if (lean) {
        const dir = norm([U[0] * ca + V[0] * sa, V[1] * sa, U[2] * ca + V[2] * sa]),
          l2 = len * 0.8;
        const c = madd(madd(madd(foot, S, 0.08 - 0.25 * r()), U, (r() - 0.5) * 0.25), V, (r() - 0.5) * 0.25);
        let q = madd(c, dir, -l2 * 0.5);
        if (free(...q) < -0.03) q = foot;
        if (
          shoot(T, q, dir, l2, sp, per * 0.8, free, {
            up: jit(r, up, 0.35),
            tone: tone + (r() - 0.5) * 0.1,
            g: 0.15,
            shade: 0.9,
            pad: 0.03,
          })
        )
          M.add(T.K.L.a, T.K.count);
        continue;
      }
      const dir = norm([
        U[0] * ca + V[0] * sa + N[0] * 0.3,
        V[1] * sa + N[1] * 0.3,
        U[2] * ca + V[2] * sa + N[2] * 0.3,
      ]);
      const back = (r() - 0.2) * 0.45,
        c = madd(madd(madd(foot, S, -back), U, (r() - 0.5) * 0.3), V, (r() - 0.5) * 0.3);
      let q = madd(c, dir, -len * 0.4);
      if (free(...q) < -0.03) q = foot;
      const got = shoot(T, q, dir, len, sp, per, free, {
        up: jit(r, up, 0.7),
        tone: tone + (r() - 0.5) * 0.1,
        g: 0.3,
        shade: 0.9,
        pad: 0.03,
      });
      if (got) M.add(T.K.L.a, T.K.count);
    }
  }
  return missed;
}

function rimGrowth(T, zones, S, k, wing, gain = 1) {
  const r = T.rng,
    sun = T.W.sun,
    W = T.W,
    used = new Set(),
    cand = new Map();
  for (const z of zones)
    for (const n of z.net.nodes) {
      const p = n.p,
        free = z.free,
        d = sun.d(p[0], p[1], p[2]);
      if (d < -1.5 || d > 0.7) continue;
      const key = Math.floor(p[0] / 0.4) * 10000 + Math.floor(p[1] / 0.4) * 200 + Math.floor(p[2] / 0.4);
      if (used.has(key)) continue;
      used.add(key);
      const o = sun.near(...p);
      if (!o) continue;
      if (d < 0.45 && sunT(...p) - o.t0 > 1.5 && (z.stray || z.open)(...p) > 0) {
        if (!cand.has(o)) cand.set(o, []);
        cand.get(o).push({ n, z, d, key: r() });
      }
      if (d < 0.05 || free(...p) < 0) continue;
      const sc = clamp(o.m, 0.35, 1.1),
        firm = rimOf(o),
        out = sun.out(...p),
        inn = scale(out, -1),
        sp = n.sp;
      const ext = (0.26 - 0.12 * firm) * sc,
        reachIn = z.lean
          ? (x, y, zz) => Math.min(z.open(x, y, zz), W.light(x, y, zz) + ext)
          : (x, y, zz) => free(x, y, zz) + ext;
      if (r() < 0.55 * k)
        for (let i = 0; i < 2; i++)
          shoot(T, p, jit(r, inn, 0.9), (d + 0.25 * sc * r()) * 1.1 + 0.1, sp, sp.n * 0.35, reachIn, {
            up: jit(r, [0, 1, 0], 0.8),
            tone: 0.58,
            k: 0.85,
            g: 0.4,
            shade: 1,
          });
      if (out[1] > 0.25 && r() < 0.3 * k)
        tress(T, p, [inn[0], 0, inn[2]], (0.4 + 0.7 * r()) * (0.5 + sc * 0.6), 1 + ((r() * 3) | 0), S.hang, {
          free: reachIn,
          reach: 0.1,
          k: 1.1,
          tone: 0.5,
          w: 0.1,
        });
    }
  const keep = (T.keepSprays ||= new Set());
  for (const o of sun.list) {
    const fl = fleckOf(o) * gain,
      C2 = cand.get(o);
    if (!C2 || fl <= 0 || o.at[2] < L.z0 !== wing) continue;
    C2.sort((a, b) => a.key - b.key);
    const goal = Math.PI * o.w * o.h * depthFor(fl) * (o.m < 0.6 ? 0.6 : 1),
      sc = clamp(o.m, 0.4, 1.3);
    const deep = o.m * clamp(0.35 + 2 * fl, 0.4, 1.1),
      small = o.m < 0.6;
    let got = 0;
    const spots = [];
    for (let i = 0; i < C2.length * 2 && i < 160 && got < goal; i++) {
      const { n, z, d } = C2[i % C2.length],
        p = n.p,
        out = sun.out(...p),
        inn = scale(out, -1);
      const u = sunU(p[0], p[2]),
        v = sunV(...p);
      if (i < C2.length && spots.some((s) => Math.hypot(s[0] - u, s[1] - v) < 0.3 * Math.max(0.8, sc))) continue;
      if (d < -deep - 0.1) continue;
      const room = z.stray || z.open,
        f = (x, y, zz) =>
          Math.min(room(x, y, zz), W.own(x, y, zz), sun.raw(x, y, zz) + deep + 0.15, y - (wing ? 1.6 : 2.0));
      const s0 = T.K.sprays,
        c0 = T.K.count,
        hang = out[1] > 0.15 || d < -0.05;
      if (hang && r() < 0.7 && f(p[0], p[1] - 0.6, p[2]) > 0) {
        const sp = { ...S.hang, miss: 0.25 };
        tress(
          T,
          p,
          [inn[0] * 0.5 + 0.6, 0, inn[2]],
          (0.6 + 1.0 * r()) * (0.6 + 0.6 * sc),
          1 + (r() < fl * 2.5 ? 1 : 0),
          sp,
          {
            free: f,
            reach: 0.15,
            k: small ? 0.9 : 1.15,
            dens: small ? 0.3 : 0.5,
            tone: 0.5,
            w: 0.12,
            side: small ? 0 : 0.15,
          },
        );
      } else {
        const sp = { ...n.sp, miss: 0.2 };
        shoot(
          T,
          p,
          jit(r, [inn[0], inn[1] + 0.2, inn[2]], 0.8),
          Math.max(0, d) + (0.4 + 0.6 * r()) * (0.5 + sc * 0.7),
          sp,
          small ? 6 : 10 + 10 * r(),
          f,
          { up: jit(r, [0.5, 1, 0], 0.8), tone: 0.58, k: 0.95, g: 0.35, shade: 1 },
        );
      }
      if (T.K.count === c0) continue;
      spots.push([u, v]);
      for (let s = s0; s < T.K.sprays; s++) keep.add(s);
      const A = T.K.L.a;
      for (let q = c0 * 16; q < T.K.count * 16; q += 16) {
        if (A[q + 12] > 5) continue;
        const h = A[q + 3] * 0.5;
        if (sun.raw(A[q] + A[q + 4] * h, A[q + 1] + A[q + 5] * h, A[q + 2] + A[q + 6] * h) < 0)
          got +=
            A[q + 3] *
            A[q + 7] *
            0.65 *
            Math.max(0.25, Math.abs(A[q + 8] * sun.S[0] + A[q + 9] * sun.S[1] + A[q + 10] * sun.S[2]));
      }
    }
    (T.canopyStats.fleck ||= {})[o.id] = +(1 - Math.exp(-got / (Math.PI * o.w * o.h))).toFixed(2);
  }
}

const wingShots = () => {
  const s = (Shots.SHOTS || []).filter((s) => !s.staged && s.p0 && s.p0[2] < L.wz1);
  return s.length ? s : [{ p0: [-2.45, 1.4, -15.5], q0: [-4, 1.6, -26.6], mm: 25 }];
};
function endView(arch = false) {
  const eyes = arch
    ? wingShots().flatMap((s) => [s.p0, s.p1 || s.p0])
    : wingShots().map((s) => s.p0.map((v, i) => (v + (s.p1 || s.p0)[i]) / 2));
  const x0 = L.wx0 + 0.3,
    x1 = DOOR.cx + DOOR.out + 0.2,
    zE = L.wz0;
  const hw = DOOR.out + 0.3,
    rise = DOOR.rise + DOOR.band + 0.35;
  return (x, y, z) => {
    let d = 9;
    for (const e of eyes) {
      if (z > e[2] - 0.5) continue;
      const t = (z - e[2]) / (zE - e[2]);
      const qx = e[0] + (x - e[0]) / t,
        qy = e[1] + (y - e[1]) / t;
      if (arch) {
        const ax = Math.abs(qx - DOOR.cx),
          ay = qy - DOOR.spring;
        const q = ay < 0 ? ax - hw : (Math.hypot(ax / hw, ay / rise) - 1) * Math.min(hw, rise);
        d = Math.min(d, q * t);
        continue;
      }
      const top = F.roof(clamp(qx, L.wx0, L.wx1), -10) - 0.15;
      d = Math.min(d, Math.max(x0 - qx, qx - x1, qy - top) * t);
    }
    return d;
  };
}

function inFrame() {
  const cams = wingShots().map((s) => {
    const p = s.p0,
      q = s.q0 || [p[0], p[1], p[2] - 10],
      f = norm(sub(q, p)),
      rt = norm(cross(f, [0, 1, 0])),
      th = 10.125 / (s.mm || 25);
    return { p, f, rt, up: cross(rt, f), th };
  });
  return (x, y, z) => {
    let k = 0;
    for (const c of cams) {
      const dx = x - c.p[0],
        dy = y - c.p[1],
        dz = z - c.p[2],
        w = dx * c.f[0] + dy * c.f[1] + dz * c.f[2];
      if (w < 0.3) continue;
      const u = Math.abs(dx * c.rt[0] + dy * c.rt[1] + dz * c.rt[2]) / (w * c.th * 1.778),
        v = Math.abs(dx * c.up[0] + dy * c.up[1] + dz * c.up[2]) / (w * c.th);
      k = Math.max(k, 1 - ss(1.0, 1.2, Math.max(u, v)));
    }
    return k;
  };
}

function fernery(T, S, spec, dens) {
  const W = T.W,
    r = (T.rng = C.makeRng((spec.seed ?? 2024) + 17)),
    sun = W.sun,
    LAI = (spec.wingLai ?? 3.8) * dens,
    view = endView(),
    arch = endView(true),
    seen = inFrame(),
    planned = !!sun?.cover.length;
  const shell = (x, y, z) =>
    Math.min(x - L.wx0 - 0.05, L.wx1 - 0.08 - x, z - L.wz0 - 0.1, L.wz1 - 0.05 - z, F.roof(x, -10) - 0.1 - y);
  const room = (x, y, z) => {
    const below = F.roof(x, -10) - y,
      v = view(x, y, z);
    return Math.min(
      z - (L.wz0 + 2.2) + ss(-1.5, 0, x) * 1.4,
      x - (L.wx0 + 1.2),
      Math.max(v, mix(0.35, 0.6, ss(-3, -0.8, x)) - below),
      arch(x, y, z),
    );
  };
  const open = (x, y, z) => {
    const s = shell(x, y, z);
    if (s < -0.1) return s;
    return Math.min(s, W.hard(x, y, z), room(x, y, z), y - (x > -0.6 ? 1.0 : 2.0));
  };
  const free = (x, y, z) => Math.min(open(x, y, z), W.light(x, y, z));
  T.free = free;
  const flat = (sp) => ({ ...sp, roll: 0.45, jit: 0.35, droop: 0.25, L: sp.L * 1.1 });
  const ivyF = flat(S.ivy),
    fernF = flat(S.fern);
  const pick = (p) => {
    const a = noise(p[0] * 0.6, p[2] * 0.6, 3) < 0.5;
    return planned ? (a ? ivyF : fernF) : a ? S.ivy : S.fern;
  };
  const net = new Net(T, planned ? ivyF : S.ivy),
    up = () => (planned ? [0.6, 1, 0] : [0.45, 1, 0]);
  const bays = [];
  for (let z = WING.z1; z > WING.z0 - 0.01; z -= WING.bay) bays.push(z);
  const bayD = (z) => {
    const f = (WING.z1 - z) / WING.bay;
    return Math.abs(f - Math.round(f)) * WING.bay;
  };
  const asked = (x, y, z) => (sun ? Math.max(sun.collar(x, y, z), clamp(sun.shade(x, y, z) / 1.4)) : 0);
  const want = (x, y, z) => {
    const n = fbm(x * 0.55, z * 0.45, 91, 3),
      drift = ss(0.4, 0.55, n),
      vis = planned ? seen(x, y, z) : 0;
    const fringe = (1 - ss(0.15, 0.6, bayD(z) + (n - 0.5) * 0.8)) * 0.7 * ss(-4.2, -2.6, x);
    const eave = (planned ? 0.55 : 0.9) * ss(-1.4, -0.4, x + (n - 0.5) * 2) * (0.4 + 0.6 * drift);
    let k = Math.max(eave, fringe, planned ? 0 : drift * ss(-3.6, -1.2, x)) * (1 - 0.2 * vis);
    if (sun) {
      const a = Math.max(asked(x, y, z), asked(x, y, z + (n - 0.5) * 1.2));
      k = Math.max(k, a * (0.85 + 0.15 * drift) * ss(-3.8, -2.6, x) * mix(1, spec.wingSeen ?? 0.55, vis));
    }
    return k < 0.15 ? 0 : k;
  };
  for (const z of WING.rafters) {
    const sp = pick([-1, 3, z]),
      g = W.ground(0.3, z),
      reach = z < L.wz0 + 3 ? 0.35 : 0.5 + 0.25 * r();
    for (const pts of twine(T, WING.x1 - 0.06, z, 0.06, Math.max(g, 0.2), WING.eave - 0.5, S.ivy, {
      n: 2,
      th: 0.02,
      face: Math.PI,
      half: 1.4,
      turns: 1.2,
    }))
      net.run(pts, 0.018, 0.014, { draw: false, sp: planned ? ivyF : S.ivy });
    const w = wingSupport({ z, u: [1, 1 - reach] }, 'rafter');
    for (let k = 0; k < 2; k++) {
      let pts = along(
        T,
        (u) => {
          const [p, o] = w.fn(u * (k ? 0.7 : 1));
          return [p, [0, 0, 1], o];
        },
        w.len,
        0.09,
        0.2,
        0.03,
      );
      const cut = pts.findIndex((p) => arch(...p) < 0);
      if (cut >= 0) pts = pts.slice(0, cut);
      net.run(pts, k ? 0.013 : 0.022, 0.007, { sp });
      dress(T, pts, sp, free, { bare: 0.45, up });
    }
  }
  const z0 = WING.z1 - 0.15,
    z1 = WING.z0 + 1.8;
  const lines = [
    ...WING.purlins.map((x) => [x, 0.2, 0.02, 0.016]),
    [WING.x1 - 0.25, 0.25, 0.08, 0.016],
    [-2.2, 0.26, 0.12, 0.01],
    [-0.5, 0.26, 0.12, 0.01],
  ];
  for (const [x, d, sag, rr] of lines)
    for (let i = 0; i < bays.length - 1; i++) {
      const a = Math.min(z0, bays[i]),
        b = Math.max(z1, bays[i + 1]);
      if (a - b < 0.5) continue;
      const m = under(x, (a + b) / 2, d);
      if (
        x < -1.8 &&
        [0.3, 0.5, 0.7].every(
          (u) => asked(...under(x, mix(a, b, u), d)) < 0.3 && want(...under(x, mix(a, b, u), d)) < 0.3,
        )
      )
        continue;
      const sp = pick(m),
        s2 = sag * (0.6 + 0.8 * r());
      let pts = along(
        T,
        (u) => {
          const p = under(x, mix(a, b, u), d);
          p[1] -= s2 * 4 * u * (1 - u);
          return [p, [1, -0.45, 0], roofN(x)];
        },
        a - b,
        0.08,
      );
      const cut = pts.findIndex((p) => arch(...p) < 0);
      if (cut >= 0) pts = pts.slice(0, cut);
      net.run(pts, rr, rr * 0.8, { sp });
    }
  const ro = { pick, inherit: 0.4, reach: 1.2, thick: 0.35, sag: 0.08, g: 0.45, back: 0.4, up, per: 28, len: 0.95 };
  const cells = [],
    step = 0.4;
  for (let x = L.wx0 + 1.3; x <= L.wx1 - 0.1; x += step)
    for (let z = L.wz0 + 1.0; z <= L.wz1 - 0.15; z += step) {
      const X = x + (r() - 0.5) * step,
        Z = z + (r() - 0.5) * step,
        cl = fbm(X * 0.8, Z * 0.8, 31, 3);
      const Y = F.roof(X, -10) - 0.2 - 0.2 * cl;
      if (free(X, Y, Z) < -0.05) continue;
      const k = want(X, Y, Z);
      if (!k) continue;
      let zb = bays[0];
      for (const b of bays) if (Math.abs(b - Z) < Math.abs(zb - Z)) zb = b;
      cells.push({
        p: [X, Y, Z],
        n: roofN(X),
        g: norm([-0.6, 0.25, (Z > zb ? 1 : -1) * 0.8]),
        want: k * LAI * step * step,
        thick: 0.25 + 0.25 * cl,
      });
    }
  spread(T, net, cells, free, ro);
  const hangF = (x, y, z) => Math.min(shell(x, y, z), W.hard(x, y, z), arch(x, y, z) - 0.05);
  for (let i = 0, n = 0; i < 300 && n < 12; i++) {
    const q = net.nodes[(r() * net.nodes.length) | 0];
    if (!q || q.lvl > 0 || q.p[1] < 2.5 || q.p[0] < -1.8 || free(...q.p) < 0.2) continue;
    const vis = seen(...q.p);
    if (vis > 0.5 && (q.p[0] < -0.9 || r() < 0.5)) continue;
    n++;
    tress(
      T,
      q.p,
      [0.3, 0, r() - 0.5],
      (0.4 + 0.5 * r()) * (1 - 0.3 * vis),
      2 + ((r() * 3) | 0),
      r() < 0.5 ? S.hang : S.hang2,
      {
        free: (x, y, z) => Math.min(hangF(x, y, z), W.light(x, y, z), y - 2.0, z - L.wz0 - 2),
        reach: 0.08,
        k: 1.05,
        tone: 0.4,
        w: 0.12,
      },
    );
  }
  const wopen = (x, y, z) =>
    Math.min(shell(x, y, z), W.hard(x, y, z), wingFit(x, y, z) + 0.35, y - 0.95, z - L.wz0 - 1.0, arch(x, y, z));
  const wc = [],
    wf = (x, y, z) => Math.min(wopen(x, y, z), W.light(x, y, z));
  for (let z = L.wz0 + 1.2; z <= L.wz1 - 0.2; z += 0.4)
    for (let y = 1.15; y < 2.6; y += 0.38) {
      const Z = z + (r() - 0.5) * 0.4,
        Y = y + (r() - 0.5) * 0.3;
      let k =
        ss(planned ? 0.5 : 0.35, planned ? 0.7 : 0.55, fbm(Z * 0.7, Y, 44, 2) + (Y - 1.7) * 0.4) * (planned ? 0.7 : 1);
      k = Math.max(k, asked(0.25, Y, Z) * mix(1, 0.6, planned ? seen(0.25, Y, Z) : 0));
      if (k < 0.15 || wf(0.25, Y, Z) < -0.05) continue;
      wc.push({
        p: [0.25 - 0.1 * r(), Y, Z],
        n: [-1, 0.2, 0],
        g: [0, -1, 0],
        want: 0.15 * 3.6 * k * dens,
        sp: planned ? ivyF : S.ivy,
        thick: 0.25,
      });
    }
  net.run(
    along(
      T,
      (u) => [
        [0.3, 2.3, mix(z0, z1, u)],
        [0, 1, 0],
        [-1, 0, 0],
      ],
      z0 - z1,
      0.06,
      0.3,
    ),
    0.012,
    0.01,
    { sp: planned ? ivyF : S.ivy },
  );
  const wo = { pick, reach: 1.0, thick: 0.25, g: 0.9, pull: 0.6, up: () => [-1, 0.6, 0], per: 26 };
  spread(T, net, wc, wf, wo);
  if (sun) {
    for (const o of sun.list)
      if (o.at[2] < z1 + 0.5 && fleckOf(o) > 0.25)
        for (const x of [0.15, -0.25, -0.65]) {
          const a = z1 + 0.3,
            b = Math.max(L.wz0 + 0.5, o.at[2] - o.w * 0.6);
          if (a - b < 0.4) continue;
          let pts = along(
            T,
            (u) => {
              const p = under(x, mix(a, b, u), 0.22);
              return [p, [1, -0.45, 0], roofN(x)];
            },
            a - b,
            0.1,
          );
          const cut = pts.findIndex((p) => arch(...p) < 0.05);
          if (cut >= 0) pts = pts.slice(0, cut);
          net.run(pts, 0.009, 0.004, { sp: ivyF, lvl: 1 });
        }
    const stray = (x, y, z) =>
      Math.min(
        hangF(x, y, z),
        z - (L.wz0 + 0.3),
        x - (L.wx0 + 2.5),
        Math.max(view(x, y, z), 0.8 - (F.roof(x, -10) - y)),
        y - 1.7,
      );
    const lean = { seen, face: norm([sun.S[0], sun.S[1], sun.S[2]]) };
    const zones = [
      {
        net,
        free: wf,
        open: wopen,
        o: wo,
        n: () => [-1, 0.2, 0],
        hit: (p) => p[0] > 0.05 && p[1] < 2.5,
        wall: true,
        lean,
      },
      {
        net,
        free,
        open,
        stray,
        o: ro,
        n: (p) => roofN(p[0]),
        hit: (p) => p[0] > -2.8 && p[1] > F.roof(p[0], -10) - 0.35,
        lean,
      },
    ];
    screen(T, zones, S, true, dens);
    T.canopyStats.wingMissed = close(T, zones, true, { ...spec, close: (spec.close ?? 1.25) * 1.05 }, dens);
    rimGrowth(T, zones, S, 0.6, true, spec.fleck ?? 1);
  }
  T.trims = [...(T.trims || []), (x, y, z) => z > L.wz1 || arch(x, y, z) > -0.02];
}
