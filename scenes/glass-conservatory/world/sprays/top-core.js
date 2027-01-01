import {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  makeRng,
  clamp,
  mix,
  ss,
  dist,
  noise,
  noise3,
  spline,
  resample,
  plen,
  tube,
  barkMat,
  TAU,
  GOLD,
  UP,
} from '../gen/plants-flora.js';
import * as F from '../gen/plants-field.js';
import { RING as R, STAYS, FRAME } from '../gen/arch-frame-plan.js';
export {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  makeRng,
  clamp,
  mix,
  ss,
  dist,
  noise,
  noise3,
  spline,
  resample,
  plen,
  tube,
  barkMat,
  TAU,
  GOLD,
  UP,
  R,
};

export const GB = R.y - 0.04 - R.g;
export const RAIL = R.y + 0.95;
export const UB = R.yU - 0.3;

export function ringP(t, y, k = 1, o = 0) {
  const a = mix(R.ai, R.a, k),
    b = mix(R.bi, R.b, k),
    c = Math.cos(t),
    s = Math.sin(t);
  let nx = c / a,
    nz = s / b;
  const l = Math.hypot(nx, nz);
  nx /= l;
  nz /= l;
  return [R.cx + a * c + nx * o, y, R.cz + b * s + nz * o];
}
export function ringN(t) {
  return norm([Math.cos(t) / R.a, 0, Math.sin(t) / R.b]);
}
export function ringT(t) {
  return norm([-R.a * Math.sin(t), 0, R.b * Math.cos(t)]);
}
const ph = (u) => (u * 0.78 * Math.PI) / 2,
  hN = Math.sin(ph(1));
export function domeP(t, u, dy = 0) {
  const f = Math.cos(ph(u));
  return [R.cx + R.a * f * Math.cos(t), R.yU + (R.dome * Math.sin(ph(u))) / hN + dy, R.cz + R.b * f * Math.sin(t)];
}
export function domeY(x, z) {
  const e = Math.hypot((x - R.cx) / R.a, (z - R.cz) / R.b);
  if (e >= 1) return R.yU;
  const p = Math.min(ph(1), Math.acos(e));
  return R.yU + (R.dome * Math.sin(p)) / hN;
}
export const domeDepth = (u) => mix(0.24, 0.1, u);

function bandD(x, z, pad = 0) {
  const dx = x - R.cx,
    dz = z - R.cz,
    d = Math.hypot(dx, dz) || 1e-3;
  const ei = Math.hypot(dx / (R.ai - 0.12 - pad), dz / (R.bi - 0.12 - pad)),
    eo = Math.hypot(dx / (R.a + 0.22 + pad), dz / (R.b + 0.22 + pad));
  return Math.max(d / ei - d, d - d / eo);
}
const boxD = (x, y, z, b) => {
  const a = Math.max(b[0] - x, x - b[3]),
    c = Math.max(b[1] - y, y - b[4]),
    e = Math.max(b[2] - z, z - b[5]);
  return a > 0 || c > 0 || e > 0 ? Math.hypot(Math.max(a, 0), Math.max(c, 0), Math.max(e, 0)) : Math.max(a, c, e);
};

export function ironD(x, y, z) {
  let d = 9;
  if (y < GB + 0.1)
    for (const c of FRAME.columns) {
      const q = Math.hypot(x - c[0], z - c[1]) - 0.16;
      if (q < d) d = q;
    }
  if (y > 3.0) {
    const b = bandD(x, z);
    d = Math.min(d, Math.max(b, GB - 0.55 - y, y - R.yU - 0.12));
    for (const s of FRAME.solid) d = Math.min(d, boxD(x, y, z, s) - 0.05);
    if (y > R.yU - 0.6) {
      const e = Math.hypot((x - R.cx) / R.a, (z - R.cz) / R.b);
      if (e < 1.1) d = Math.min(d, Math.max(Math.abs(y - domeY(x, z) + 0.1) - 0.22, (e - 1.02) * 4));
      d = Math.min(d, Math.max(Math.hypot(x - R.cx, z - R.cz) - 0.15, R.yU + R.dome - 1.2 - y, y - R.yU - R.dome));
    }
  }
  return d;
}

export function shellD(x, y, z) {
  let d = F.shellD(x, y, z, false);
  const rz = Math.abs(z - 3 * Math.round(z / 3));
  if (rz < 0.5 && y > 5) d = Math.min(d, Math.max(rz - 0.12, F.roof(x, 0) - 0.62 - y));
  return Math.min(d, F.roof(x, 0) - 0.25 - y);
}

export function makeCtx(env, ctx) {
  if (ctx.state.top) return ctx.state.top;
  const K = ctx.K,
    T = { K, env, bark: ctx.bark, rng: makeRng(77), stats: {}, ms: 0, free: null, lim: 1e9 };
  const P = (col, shape, o = {}) => K.palette({ col, shape, gloss: 0.35, trans: 0.65, cup: 0.2, vary: 0.55, ...o });
  const S = (col) => K.palette({ col, back: col, young: col, shape: 'stem', gloss: 0.2, trans: 0, vary: 0.3 });
  T.pal = {
    fig: P([0.044, 0.08, 0.032], 'ovate', {
      gloss: 0.5,
      trans: 0.7,
      young: [0.085, 0.13, 0.03],
      back: [0.055, 0.092, 0.04],
    }),
    fig2: P([0.05, 0.08, 0.03], 'lance', { gloss: 0.45, trans: 0.72, young: [0.1, 0.12, 0.035] }),
    leg: P([0.056, 0.095, 0.036], 'obovate', { gloss: 0.25, trans: 0.85, cup: 0.1, young: [0.11, 0.15, 0.035] }),
    jas: P([0.042, 0.077, 0.031], 'lance', { gloss: 0.5, trans: 0.72, young: [0.09, 0.12, 0.035] }),
    hang: P([0.056, 0.09, 0.042], 'round', { gloss: 0.3, trans: 0.7 }),
    hang2: P([0.045, 0.081, 0.036], 'heart', { gloss: 0.4, trans: 0.65 }),
    pothos: P([0.05, 0.09, 0.03], 'heart', { gloss: 0.45, trans: 0.6, young: [0.12, 0.15, 0.04] }),
    palm: P([0.04, 0.07, 0.029], 'strap', { gloss: 0.4, trans: 0.62, veins: 0, cup: -0.35, young: [0.08, 0.12, 0.03] }),
    palm2: P([0.049, 0.078, 0.029], 'strap', {
      gloss: 0.4,
      trans: 0.65,
      veins: 0,
      cup: -0.35,
      young: [0.1, 0.13, 0.03],
    }),
    fern: P([0.04, 0.076, 0.034], 'serrate', { gloss: 0.25, trans: 0.72, cup: 0.15, young: [0.1, 0.15, 0.035] }),
    fern2: P([0.034, 0.067, 0.034], 'lobed', { gloss: 0.25, trans: 0.7, cup: 0.15, young: [0.09, 0.14, 0.035] }),
    wood: S([0.075, 0.065, 0.052]),
    wood2: S([0.06, 0.048, 0.036]),
    green: S([0.055, 0.075, 0.03]),
    stipe: S([0.06, 0.045, 0.026]),
  };
  Object.assign(T.pal, { vine: T.pal.fig, creep: T.pal.fig, epi: T.pal.fig2, rachis: T.pal.green });
  T.bark.wind = [0, 0, 0, 1];
  const occ = new Map(),
    key = (x, y, z) => ((Math.floor(x / 0.4) + 64) * 256 + Math.floor(y / 0.4) + 64) * 256 + Math.floor(z / 0.4) + 128;
  T.occ = (x, y, z) => occ.get(key(x, y, z)) || 0;
  T.mark = (c0) => {
    const a = K.L.a;
    for (let i = c0; i < K.count; i += 4) {
      const o = i * 16;
      if (a[o + 12] > 5) continue;
      const k = key(a[o], a[o + 1], a[o + 2]);
      occ.set(k, (occ.get(k) || 0) + (a[o + 3] * a[o + 7] * 2.6) / 0.064);
    }
  };
  ctx.state.top = T;
  return T;
}
export const grad = (f, p, h = 0.15) => {
  const g = [
    f(p[0] + h, p[1], p[2]) - f(p[0] - h, p[1], p[2]),
    f(p[0], p[1] + h, p[2]) - f(p[0], p[1] - h, p[2]),
    f(p[0], p[1], p[2] + h) - f(p[0], p[1], p[2] - h),
  ];
  const l = len(g);
  return l < 1e-6 ? [0, 1, 0] : scale(g, 1 / l);
};

export function spray(T, a, b, flex, flutter, parent = -1, freq) {
  const K = T.K,
    r = T.rng,
    l = dist(a, b);
  const live = r() < 0.35 ? 0.5 : 1.1;
  const o = {
    flex: clamp(flex * (parent >= 0 ? 0.7 : 1) * (0.6 + 0.6 * r())),
    flutter: clamp(flutter * live * (0.6 + 0.8 * r())),
    parent,
    freq: (freq || clamp(1.1 / Math.sqrt(Math.max(l, 0.05)), 0.6, 5)) * (0.8 + 0.4 * r()),
  };
  return K.spray(a, b, o);
}
export const inSpray = (T) => T.K.S.a[T.K.cur * 16 + 9];

export function endSpray(T, min = 4) {
  const K = T.K,
    o = K.cur * 16;
  if (K.S.a[o + 9] >= min) return true;
  K.L.n = K.S.a[o + 8] * 16;
  K.S.n = o;
  K.cur--;
  return false;
}

export function leaf(T, x, y, z, dx, dy, dz, ux, uy, uz, L, Wd, pal, curl, tone, twist, shade = 1) {
  const K = T.K,
    so = K.cur * 16;
  if (K.S.a[so + 9] >= 128) return;
  let l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  dx /= l;
  dy /= l;
  dz /= l;
  const d = ux * dx + uy * dy + uz * dz;
  ux -= dx * d;
  uy -= dy * d;
  uz -= dz * d;
  l = Math.sqrt(ux * ux + uy * uy + uz * uz);
  if (l < 1e-3) {
    ux = -dy;
    uy = dx;
    uz = 0;
    l = Math.sqrt(ux * ux + uy * uy);
    if (l < 1e-3) {
      ux = 1;
      uy = 0;
      l = 1;
    }
  }
  const i = K.L.need(16),
    a = K.L.a;
  a[i] = x;
  a[i + 1] = y;
  a[i + 2] = z;
  a[i + 3] = L;
  a[i + 4] = dx;
  a[i + 5] = dy;
  a[i + 6] = dz;
  a[i + 7] = Wd;
  a[i + 8] = ux / l;
  a[i + 9] = uy / l;
  a[i + 10] = uz / l;
  a[i + 11] = pal;
  a[i + 12] = curl;
  a[i + 13] = tone < 0 ? 0 : tone > 1 ? 1 : tone;
  a[i + 14] = twist;
  a[i + 15] = shade;
  K.S.a[so + 9]++;
}
export const twig = (T, a, b, r0, r1, pal) => {
  if (inSpray(T) < 128) T.K.twig(a, b, r0, r1, pal);
};
export const stem = (T, pts, r0, r1, pal) => {
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) twig(T, pts[i], pts[i + 1], mix(r0, r1, i / n), mix(r0, r1, (i + 1) / n), pal);
};

export function wood(T, pts, r0, r1, col, style = 3, seg = 0, o = {}) {
  if (pts.length < 2) return;
  const n = pts.length - 1,
    rf = typeof r0 === 'function' ? r0 : (t) => mix(r0, r1, t);
  if (T.meshWood) {
    const m = T.bark;
    barkMat(m, col, style, T.rng(), o.moss ?? 0.05, 0.1, o.ao ?? 0.9);
    tube(m, pts, rf, seg || 8, o);
    return;
  }
  for (let i = 0; i < n; i += 16) {
    const j = Math.min(n, i + 16);
    T.K.spray(pts[i], pts[j], { flex: 0, flutter: 0 });
    T.K.stem(pts.slice(i, j + 1), rf(i / n), rf(j / n), T.pal.wood2);
  }
}

export function arc(a, c, b, n = 6) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    o.push([
      u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
      u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
      u * u * a[2] + 2 * u * t * c[2] + t * t * b[2],
    ]);
  }
  return o;
}
export function at(pts, t) {
  const n = pts.length - 1,
    f = clamp(t) * n,
    i = Math.min(n - 1, f | 0),
    u = f - i,
    a = pts[i],
    b = pts[i + 1];
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}
export function tan(pts, t) {
  const n = pts.length - 1,
    i = Math.min(n - 1, (clamp(t) * n) | 0);
  return norm(sub(pts[i + 1], pts[i]));
}
export const jit = (r, d, k) => norm([d[0] + (r() - 0.5) * k, d[1] + (r() - 0.5) * k, d[2] + (r() - 0.5) * k]);

export function march(T, p, d, L, n = 4, g = 0.5, o = {}) {
  const r = T.rng,
    f = o.free || T.free,
    ds = L / n,
    pts = [p],
    pad = o.pad ?? 0.04,
    wob = o.wob ?? 0.15;
  let cur = p,
    D = norm(d);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    D = [D[0] + (r() - 0.5) * wob, D[1] + (r() - 0.5) * wob - (g / n) * (0.5 + t), D[2] + (r() - 0.5) * wob];
    if (o.V) {
      const V = typeof o.V === 'function' ? o.V(t, cur) : o.V,
        k = (o.lam ?? 2) / n;
      D = [D[0] + V[0] * k, D[1] + V[1] * k, D[2] + V[2] * k];
    }
    D = norm(D);
    let q = madd(cur, D, ds);
    if (f(q[0], q[1], q[2]) < pad) {
      const G = grad(f, q),
        dn = dot(D, G);
      if (dn < -0.9 || o.stop) break;
      D = norm(madd(D, G, 0.15 - dn));
      q = madd(cur, D, ds);
      if (f(q[0], q[1], q[2]) < pad - 0.08) break;
    }
    cur = q;
    pts.push(q);
  }
  return pts.length > Math.max(1, (o.min ?? 0.5) * n) ? pts : null;
}

export function leavesOn(T, pts, sp, o = {}) {
  const r = T.rng,
    L = plen(pts),
    t0 = o.t0 ?? sp.t0 ?? 0.15,
    up = o.up || UP,
    tone = o.tone ?? 0.45,
    shade = o.shade ?? 1,
    k = o.k ?? 1;
  const opp = sp.arr === 'opp' || sp.arr === 'pair';
  let n = Math.round(L * (1 - t0) * sp.n * (o.dens ?? 1));
  n = clamp(n, o.minN ?? 8, 120);
  let phase = r() * TAU;
  const nodes = opp ? Math.ceil(n / 2) : n,
    seg = pts.length - 1;
  const flush = r() < (sp.flush ?? 0.25) ? 0.35 : 0.1;
  for (let i = 0; i < nodes; i++) {
    const u = (i + 0.3 + 0.5 * r()) / nodes,
      t = t0 + (1 - t0) * u,
      f = Math.min(seg - 1e-6, t * seg),
      j = f | 0,
      w = f - j,
      a = pts[j],
      b = pts[j + 1];
    const x = a[0] + (b[0] - a[0]) * w,
      y = a[1] + (b[1] - a[1]) * w,
      z = a[2] + (b[2] - a[2]) * w;
    let tx = b[0] - a[0],
      ty = b[1] - a[1],
      tz = b[2] - a[2];
    const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    let sx = up[1] * tz - up[2] * ty,
      sy = up[2] * tx - up[0] * tz,
      sz = up[0] * ty - up[1] * tx;
    let sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
    if (sl < 0.05) {
      sx = tz;
      sy = 0;
      sz = -tx;
      sl = Math.sqrt(sx * sx + sz * sz) || 1;
      if (Math.abs(ty) > 0.99) {
        sx = 1;
        sz = 0;
      }
    }
    sx /= sl;
    sy /= sl;
    sz /= sl;
    const nx = ty * sz - tz * sy,
      ny = tz * sx - tx * sz,
      nz = tx * sy - ty * sx;
    phase += GOLD;
    const size =
      sp.L * k * (T.scale || 1) * (0.8 + 0.4 * r()) * (u > 0.75 ? mix(1, 0.6, (u - 0.75) * 4) : u < 0.15 ? 0.85 : 1);
    for (let s = 0; s < (opp ? 2 : 1); s++) {
      if (sp.miss && r() < sp.miss) continue;
      const sg = opp ? (s ? 1 : -1) : i & 1 ? 1 : -1;
      let ca, sa;
      if (sp.arr === 'spiral') {
        const an = phase + (r() - 0.5) * 0.5;
        ca = Math.cos(an);
        sa = Math.sin(an);
      } else {
        const an = (r() - 0.5) * (sp.roll ?? 0.7) + (sp.arr === 'opp' && i & 1 ? 0.9 : 0) + (sp.vee ?? 0);
        ca = Math.cos(an) * sg;
        sa = Math.sin(an);
      }
      const ox = sx * ca + nx * sa,
        oy = sy * ca + ny * sa,
        oz = sz * ca + nz * sa;
      const fw = (sp.fwd ?? 0.7) * (0.7 + 0.6 * r()) + u * 0.4,
        dr = (sp.droop ?? 0.2) * (0.5 + r());
      const dx = ox + tx * fw,
        dy = oy + ty * fw - dr,
        dz = oz + tz * fw;
      const q = sp.jit ?? 0.5,
        out = sp.arr === 'spiral' ? 0.8 : 0.15;
      leaf(
        T,
        x,
        y,
        z,
        dx,
        dy,
        dz,
        up[0] + ox * out + (r() - 0.5) * q,
        up[1] + oy * out + (r() - 0.5) * q,
        up[2] + oz * out + (r() - 0.5) * q,
        size,
        size * sp.W * (0.9 + 0.2 * r()),
        sp.pal2 && r() < 0.3 ? sp.pal2 : sp.pal,
        (sp.curl ?? 0.25) + (r() - 0.5) * 0.3,
        tone + (u - 0.5) * 0.2 + (u > 0.6 ? flush * (u - 0.6) * 2.5 : 0) + (r() - 0.5) * 0.15,
        (r() - 0.5) * 0.5,
        shade,
      );
    }
  }
}
export function shootS(T, pts, sp, parent = -1, o = {}) {
  const id = spray(T, pts[0], pts[pts.length - 1], o.flex ?? sp.flex ?? 0.4, sp.flutter ?? 0.4, parent);
  const r0 = sp.r ?? 0.0025;
  stem(T, pts, r0, r0 * 0.4, sp.wood);
  leavesOn(T, pts, sp, o);
  return id;
}
