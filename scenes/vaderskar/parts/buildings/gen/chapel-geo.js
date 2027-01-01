import {
  T,
  RY,
  RZ,
  frame,
  chain,
  add,
  sub,
  mad,
  dot,
  cross,
  len,
  norm,
  scale,
  clamp,
  lerp,
  smooth,
  makeRng,
  hash1,
  noise2,
  noise3,
  fbm3,
  scale3,
  mix3,
} from '../core/geo.js';
import { PANEL, MODE, cut, faceN } from '../core/kit.js';

export const C = {
  red: [0.54, 0.063, 0.0125],
  redTrim: [0.51, 0.064, 0.015],
  barge: [0.25, 0.03, 0.012],
  bargeP: [0.4, 0.048, 0.016],
  clay: [0.39, 0.14, 0.085],
  clayPale: [0.5, 0.18, 0.1],
  lichen2: [0.45, 0.36, 0.3],
  door: [0.043, 0.042, 0.055],
  doorWorn: [0.13, 0.126, 0.14],
  cross: [0.13, 0.13, 0.13],
  step: [0.265, 0.195, 0.158],
  riser: [0.25, 0.195, 0.15],
  stone: [0.3, 0.29, 0.27],
  sash: [0.58, 0.56, 0.51],
  iron: [0.04, 0.038, 0.036],
};

export const TUNE = {
  cov: 0.0,
  lgain: 1.0,
  cgain: 1.0,
  tdep: 0.04,
  lift: 0.025,
  pitch: 0.24,
  course: 0.34,
  scal: 0.008,
  far1: 1.0,
  far2: 1.0,
  pat: 0.64,
  pat2: 0.4,
  irr: 0.7,
  wex: 1.5,
  grain: 1.0,
  gdark: 0.55,
  wgain: 0.98,
  wfar1: 1.0,
  wfar2: 1.0,
  wvar: 0.8,
  wpitch: 0.24,
  ppitch: 0.2,
  spitch: 0.3,
  wgap: 0.042,
  crown: 0.003,
  dwear: 1.0,
  dgain: 1.0,
  knut: 0.19,
  sgain: 1.0,
};

export const rnd = (a, b = 0, c = 0) => hash1((a * 7919 + b * 104729) | 0, (c * 1299709 + 31) | 0);

export function timber(g, a, b, w, t, hint = [0, 0, 1], o = {}) {
  const v = sub(b, a),
    L = len(v);
  if (L < 1e-5) return;
  const X = scale(v, 1 / L);
  const h = Math.abs(dot(X, hint)) > 0.98 ? (Math.abs(X[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]) : hint;
  const Z = norm(mad(h, X, -dot(h, X))),
    Y = cross(Z, X);
  const lod = o.lod ?? g.lod;
  const st = g.state();
  g.push(frame(a, X, Y, Z));
  const hw = w / 2,
    ht = t / 2;
  if (lod >= 1 && (o.shearA || o.shearB)) {
    const sa = o.shearA || 0,
      sb = o.shearB || 0;
    const q = (e, y, z) => [e ? L + sb * y : sa * y, y, z];
    const F = (P4, n) => {
      g.ext = Math.min(0.5, n[2] ? hw : ht);
      faceN(
        g,
        P4,
        n,
        P4.map((p) => [p[0], n[2] ? p[1] : p[2]]),
      );
    };
    F([q(0, -hw, ht), q(1, -hw, ht), q(1, hw, ht), q(0, hw, ht)], [0, 0, 1]);
    F([q(0, -hw, -ht), q(1, -hw, -ht), q(1, hw, -ht), q(0, hw, -ht)], [0, 0, -1]);
    F([q(0, hw, -ht), q(1, hw, -ht), q(1, hw, ht), q(0, hw, ht)], [0, 1, 0]);
    F([q(0, -hw, -ht), q(1, -hw, -ht), q(1, -hw, ht), q(0, -hw, ht)], [0, -1, 0]);
    F([q(1, -hw, -ht), q(1, hw, -ht), q(1, hw, ht), q(1, -hw, ht)], [1, 0, 0]);
    if (!sa) F([q(0, -hw, -ht), q(0, hw, -ht), q(0, hw, ht), q(0, -hw, ht)], [-1, 0, 0]);
    g.pop();
    g.restore(st);
    return;
  }
  if (lod >= 1) {
    g.bx(0, -hw, -ht, L, hw, ht, { grain: 0, skip: (o.back === false ? 'z' : '') + (lod >= 2 ? o.skip2 || '' : '') });
    g.pop();
    g.restore(st);
    return;
  }
  const bev = Math.min(o.bev ?? 0.006, hw * 0.45, ht * 0.45);
  const sd = o.seed ?? g.x1 * 97.3;
  const wob = o.wob ?? 0.0025,
    nseg = Math.max(1, Math.ceil(L / (o.seg ?? 0.6)));
  const col0 = g.col,
    wear0 = g.x2,
    ao0 = g.ao;
  const ring = [
    [hw, ht - bev],
    [hw - bev, ht],
    [-hw + bev, ht],
    [-hw, ht - bev],
    [-hw, -ht + bev],
    [-hw + bev, -ht],
    [hw - bev, -ht],
    [hw, -ht + bev],
  ];
  const fn = [
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
    [1, 0],
  ];
  const pt = (s, k) => {
    const p = ring[k];
    let y = p[0],
      z = p[1];
    const tp = o.taper ? 1 - o.taper * s : 1;
    const e = wob ? (noise2(s * L * 3.1 + sd, k * 0.37 + sd) - 0.5) * 2 * wob : 0;
    const e2 = wob ? (noise2(s * L * 1.3 + sd * 2, 5.5) - 0.5) * 2 * wob : 0;
    y = y * tp + e * Math.sign(p[0]) * 0.6 + e2;
    z = z * tp + e * Math.sign(p[1]) * 0.5 + (o.bow ? o.bow * Math.sin(Math.PI * s) : 0);
    let x = s * L;
    if (o.shearA) x += o.shearA * y * (1 - s);
    if (o.shearB) x += o.shearB * y * s;
    if (o.shearAz) x += o.shearAz * z * (1 - s);
    if (o.shearBz) x += o.shearBz * z * s;
    return [x, y, z];
  };
  const P = [];
  for (let i = 0; i <= nseg; i++) {
    const r = [];
    for (let k = 0; k < 8; k++) r.push(pt(i / nseg, k));
    P.push(r);
  }
  for (let k = 0; k < 8; k++) {
    if (o.back === false && k >= 4 && k <= 6) continue;
    const k2 = (k + 1) % 8,
      n = fn[k],
      nl = Math.hypot(n[0], n[1]);
    const across = Math.abs(n[0]) > Math.abs(n[1]) ? 2 : 1;
    g.ext = Math.min(0.5, across === 2 ? ht : hw);
    const base = g.nv;
    for (let i = 0; i <= nseg; i++) {
      const s = i / nseg;
      if (o.fn) {
        g.col = col0;
        g.x2 = wear0;
        g.ao = ao0;
        o.fn(g, s, n, col0);
      }
      if (k % 2 === 0 && o.edgeWear) g.x2 = Math.max(g.x2, o.edgeWear);
      for (const q of [k, k2]) {
        const p = P[i][q];
        g.vert(p[0], p[1], p[2], 0, n[0] / nl, n[1] / nl, p[0] + sd, p[across]);
      }
      if (k % 2 === 0 && !o.fn) g.x2 = wear0;
    }
    for (let i = 0; i < nseg; i++) {
      const q = base + i * 2;
      g.quadI(q, q + 1, q + 3, q + 2);
    }
  }
  g.col = col0;
  g.x2 = wear0;
  g.ao = ao0;
  g.ext = 0;
  for (const [i, sg] of [
    [0, -1],
    [nseg, 1],
  ]) {
    if ((sg < 0 && o.capA === false) || (sg > 0 && o.capB === false)) continue;
    const base = g.nv;
    for (let k = 0; k < 8; k++) {
      const p = P[i][k];
      g.vert(p[0], p[1], p[2], sg, 0, 0, p[1], p[2]);
    }
    for (let k = 1; k < 7; k++) sg > 0 ? g.tri(base, base + k, base + k + 1) : g.tri(base, base + k + 1, base + k);
  }
  g.pop();
  g.restore(st);
}

export function plank(g, x0, y0, z0, x1, y1, z1, o = {}) {
  const lo = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)],
    hi = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
  const s = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
    c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const ax = o.grain ?? (s[0] >= s[1] && s[0] >= s[2] ? 0 : s[1] >= s[2] ? 1 : 2);
  const others = [0, 1, 2].filter((i) => i !== ax);
  let ta = o.thin ?? (s[others[0]] < s[others[1]] ? others[0] : others[1]);
  const wa = others[0] === ta ? others[1] : others[0];
  const a = c.slice(),
    b = c.slice();
  a[ax] = lo[ax];
  b[ax] = hi[ax];
  const hint = [0, 0, 0];
  hint[ta] = 1;
  timber(g, a, b, s[wa], s[ta], hint, o);
}

export function topFn(pts) {
  return (x) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i],
        b = pts[i + 1];
      if (x <= b[0] || i === pts.length - 2) return lerp(a[1], b[1], clamp((x - a[0]) / Math.max(b[0] - a[0], 1e-6)));
    }
    return pts[0][1];
  };
}

function boardTint(base, r1, r2, r3, amt = 1) {
  const v = 1 + (r1 - 0.5) * 0.3 * amt;
  let c = [base[0] * v, base[1] * v * (1 + (r2 - 0.5) * 0.22 * amt), base[2] * v * (1 + (r3 - 0.5) * 0.3 * amt)];
  if (r3 > 0.9) c = mix3(c, [c[0] * 1.05, c[1] * 1.45 + 0.01, c[2] * 1.8 + 0.01], 0.5 * amt);
  else if (r3 < 0.1) c = [c[0] * 0.82, c[1] * 0.8, c[2] * 0.85];
  return c;
}
export { boardTint };

export const CHAPEL = -7;

function oldBoard(base, k, sid, amt) {
  const r1 = rnd(k, 1, sid),
    r2 = rnd(k, 2, sid),
    r3 = rnd(k, 3, sid);
  const v = 1 + (r1 - 0.5) * 0.5 * amt,
    h = (r2 - 0.5) * amt;
  let c = [base[0] * v, base[1] * v * (1 + h * 0.45), base[2] * v * (1 + h * 0.4 + (r3 - 0.5) * 0.5 * amt)];
  if (r3 > 0.84) c = mix3(c, [c[0] * 1.02, c[1] * 1.5 + 0.01, c[2] * 1.8 + 0.008], 0.55 * amt);
  else if (r3 < 0.14) c = [c[0] * 0.8, c[1] * 0.72, c[2] * 0.75];
  return c;
}

export function cladding(g, o) {
  const st = g.state(),
    lod = g.lod,
    R = makeRng(o.seed || 1);
  const w = o.w,
    top = topFn(o.top),
    H = Math.max(...o.top.map((p) => p[1]));
  const nb = Math.max(2, Math.round(w / (o.pitch || 0.25))),
    pitch = w / nb;
  const gap = o.gap ?? 0.035,
    dep = o.dep ?? 0.03,
    cover = pitch - gap;
  const col = o.col || C.red,
    age = o.age ?? 0.5,
    seed = R();
  const holes = o.holes || [];
  const irr = TUNE.irr;
  const id = g.addPanel({
    kind: PANEL.WALLV,
    w,
    h: H,
    prof: [pitch, cover, dep, 1],
    seed,
    col,
    top,
    topPts: o.top,
    ops: o.ops || [],
    eave: o.eave ?? 0.3,
    age,
    ground: -0.2,
    marks: o.marks || [],
    wall: true,
    over: o.over,
    corners: o.corners,
    misc: [
      TUNE.grain * (o.grain ?? 1),
      o.dark ?? TUNE.gdark,
      TUNE.wgain * (lod >= 2 ? TUNE.wfar2 : lod ? TUNE.wfar1 : 1),
      CHAPEL,
    ],
  });
  g.panel = id;
  g.age = age;
  g.use('siding', col, 0.9);
  g.x1 = seed;
  g.mode = MODE.GEO;
  g.aux = 0;
  g.x2 = 0;
  g.ao = 1;
  const sid = (o.seed || 1) | 0;
  const hide = o.hide || null;
  const J = [0];
  let acc = 0;
  for (let k = 0; k < nb; k++) {
    acc += 1 + (rnd(k, 21, sid) - 0.5) * 0.5 * irr;
    J.push(acc);
  }
  for (let k = 0; k <= nb; k++) J[k] *= w / acc;
  const B = [];
  for (let k = 0; k < nb; k++) {
    const r = (i) => rnd(k, 30 + i, sid);
    const gw = gap * (1 + (r(0) - 0.5) * 0.4 * irr);
    const x0 = J[k] + (k ? B[k - 1].gw / 2 : 0),
      x1 = J[k + 1] - (k < nb - 1 ? gw / 2 : 0);
    let tone = oldBoard(col, k, sid, TUNE.wvar * (o.vary ?? 1));
    let wear = r(9) > 0.8 ? (r(9) - 0.8) * 1.2 : 0;
    for (const sp of o.special || [])
      if (sp.x >= J[k] && sp.x < J[k + 1]) {
        tone = sp.tone;
        wear = sp.wear ?? wear;
      }
    B.push({ x0, x1, gw, tone, wear, r: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(r), sd: r(12) * 90 });
  }
  if (lod >= 1) {
    g.mode = MODE.DRAWN;
    g.aux = 1;
    const quad = (a, b, y0, y1, cx) => {
      const xs = [a, ...o.top.map((p) => p[0]).filter((x) => x > a && x < b), b];
      for (let i = 0; i < xs.length - 1; i++) {
        const u = xs[i],
          v = xs[i + 1],
          tu = Math.min(y1, top(u)),
          tv = Math.min(y1, top(v));
        if (tu <= y0 && tv <= y0) continue;
        const q = g.vert(u, y0, 0.02, 0, 0, 1, y0, u - cx);
        g.vert(v, y0, 0.02, 0, 0, 1, y0, v - cx);
        g.vert(v, Math.max(tv, y0), 0.02, 0, 0, 1, tv, v - cx);
        g.vert(u, Math.max(tu, y0), 0.02, 0, 0, 1, tu, u - cx);
        g.quadI(q, q + 1, q + 2, q + 3);
      }
    };
    if (lod >= 2) {
      let m = [0, 0, 0];
      for (const b of B) m = add(m, b.tone);
      g.col = scale3(m, 1 / nb);
      g.ext = 0;
      quad(0, w, 0, H + 1, w / 2);
    } else
      for (let k = 0; k < nb; k++) {
        const b = B[k],
          a = J[k],
          e = J[k + 1];
        g.col = b.tone;
        g.x1 = b.r[8];
        g.x2 = b.wear;
        g.ext = (e - a) / 2;
        g.x3 = k < nb - 1 ? b.gw / 0.2 : 0;
        for (const r of cut([a, 0, e, H + 0.1], holes)) quad(r[0], r[2], r[1], r[3], (a + e) / 2);
      }
    g.restore(st);
    return { id, top, pitch, dep };
  }
  g.use('siding', scale3(col, 0.3), 0.9);
  g.mode = MODE.TRIM;
  g.ao = 0.4;
  for (const r of cut([0, 0, w, H], holes)) {
    const xs = [r[0], ...o.top.map((p) => p[0]).filter((x) => x > r[0] && x < r[2]), r[2]];
    for (let i = 0; i < xs.length - 1; i++) {
      const a = xs[i],
        b = xs[i + 1],
        ta = Math.min(r[3], top(a)),
        tb = Math.min(r[3], top(b));
      if (ta <= r[1] && tb <= r[1]) continue;
      const q = g.vert(a, r[1], -0.015, 0, 0, 1, r[1], a);
      g.vert(b, r[1], -0.015, 0, 0, 1, r[1], b);
      g.vert(b, Math.max(tb, r[1]), -0.015, 0, 0, 1, tb, b);
      g.vert(a, Math.max(ta, r[1]), -0.015, 0, 0, 1, ta, a);
      g.quadI(q, q + 1, q + 2, q + 3);
    }
  }
  g.mode = MODE.GEO;
  g.ao = 1;
  if (o.batten) {
    battens(g, o, { J, B, nb, top, H, holes, hide, sid, col });
    g.panels[id - 1].batten = true;
    g.restore(st);
    return { id, top, pitch, dep };
  }
  for (const b of B) {
    const r = b.r,
      cx = (b.x0 + b.x1) / 2,
      hw = (b.x1 - b.x0) / 2;
    const yb = hide ? Math.max(-0.005, hide(cx)) : -0.005 - r[1] * 0.025,
      yt = Math.max(top(cx), yb + 0.3),
      L = yt - yb;
    const lean = (r[1] - 0.5) * 0.016 * irr,
      crook = (r[2] - 0.5) * 0.03 * irr,
      taper = (r[3] - 0.5) * 0.012 * irr;
    const z0 = dep + (r[4] - 0.5) * 0.012 * irr,
      bow = (r[5] - 0.35) * 0.03 * irr;
    const t0 = (r[6] - 0.5) * 0.16 * irr,
      t1 = (r[7] - 0.5) * 0.2 * irr,
      cup = TUNE.crown * (o.crown ?? 1) * (0.6 + 0.8 * r[10]);
    const kick = r[11] > 0.6 ? (r[11] - 0.6) * 0.05 * irr : 0;
    const S_ = (y) => clamp((y - yb) / L);
    b.cx = cx;
    b.hw = hw;
    b.yb = yb;
    b.yt = yt;
    b.cup = cup;
    b.mid = (y) => {
      const s = S_(y);
      return (
        cx +
        lean * (y - (yb + yt) / 2) +
        crook * Math.sin(Math.PI * s) * Math.min(1, L / 1.5) +
        (noise2(y * 1.3 + b.sd, 3.1) - 0.5) * 0.014 * irr
      );
    };
    b.half = (y, e) => hw + taper * (S_(y) - 0.5) + (noise2(y * 3 + b.sd, e * 7.7) - 0.5) * 0.01 * irr;
    b.tilt = (y) => lerp(t0, t1, S_(y));
    b.z = (y) => Math.max(0.014, z0 + bow * Math.sin(Math.PI * S_(y)) + kick * (1 - smooth(0, 0.6, y - yb)));
  }
  const rows = o.rows || 0.5;
  g.aux = 0;
  for (let k = 0; k < nb - 1; k++) {
    const a = B[k],
      b = B[k + 1],
      jx = J[k + 1],
      u1 = rnd(k, 11, sid);
    g.x1 = u1;
    g.col = scale3(mix3(a.tone, b.tone, 0.5), 0.9);
    g.ext = 0.1;
    const yb = Math.min(a.yb, b.yb) - 0.005;
    for (const r of cut([jx - 0.08, yb, jx + 0.08, H + 0.1], holes)) {
      const t = Math.min(r[3], top(jx));
      if (t <= r[1] + 0.01) continue;
      const lo = r[0] > jx - 0.0799 ? r[0] : -1e9,
        hi = r[2] < jx + 0.0799 ? r[2] : 1e9;
      const n = Math.max(1, Math.ceil((t - r[1]) / rows)),
        v0 = g.nv;
      for (let j = 0; j <= n; j++) {
        const y = lerp(r[1], t, j / n),
          l = a.mid(y) + a.half(y, 1),
          rr = Math.max(l + 0.004, b.mid(y) - b.half(y, -1)),
          m = (l + rr) / 2,
          gw = rr - l;
        g.x2 = clamp((a.z(y) + b.z(y)) / 2 / 0.1);
        g.x3 = clamp(gw / 0.2);
        for (const d of [-0.07, 0.07]) g.vert(clamp(m + d, lo, hi), y, 0, 0, 0, 1, y + u1 * 9, d);
      }
      for (let j = 0; j < n; j++) {
        const q = v0 + j * 2;
        g.quadI(q, q + 1, q + 3, q + 2);
      }
    }
  }
  g.x3 = 0;
  const fs = o.fine ? [0, 0.04, 0.2, 0.4, 0.6, 0.8, 0.96, 1] : [0, 0.05, 0.3, 0.7, 0.95, 1];
  for (const b of B) {
    g.x1 = b.r[8];
    g.col = b.tone;
    g.age = clamp(age + (b.r[5] - 0.5) * 0.15);
    for (const r of cut([b.x0, b.yb, b.x1, H + 0.1], holes)) {
      const fa = (r[0] - b.x0) / (b.x1 - b.x0),
        fb = (r[2] - b.x0) / (b.x1 - b.x0);
      const cutL = fa > 0.001,
        cutR = fb < 0.999;
      if (r[2] - r[0] < 0.03) continue;
      const near = holes.filter(
        (h) => h[1] < r[3] - 1e-4 && h[3] > r[1] + 1e-4 && h[2] > r[0] - 0.1 && h[0] < r[2] + 0.1,
      );
      const X = (f, y) => {
        const ff = lerp(fa, fb, f),
          e = ff * 2 - 1;
        let x = b.mid(y) + e * b.half(y, e < 0 ? -1 : 1);
        if (cutL || cutR) {
          const l = cutL ? r[0] : Math.min(b.mid(y) - b.half(y, -1), r[2] - 0.02),
            rr = cutR ? r[2] : Math.max(b.mid(y) + b.half(y, 1), r[0] + 0.02);
          x = lerp(l, rr, f);
        }
        for (const h of near) {
          if (h[0] >= r[2] - 1e-4) x = Math.min(x, h[0]);
          else if (h[2] <= r[0] + 1e-4) x = Math.max(x, h[2]);
        }
        return x;
      };
      const K = fs.length,
        tops = fs.map((f) => Math.max(r[1], Math.min(r[3], top(X(f, r[1] + 1)))));
      const tmax = Math.max(...tops);
      if (tmax <= r[1] + 0.01) continue;
      const n = Math.max(1, Math.ceil((tmax - r[1]) / rows)),
        v0 = g.nv,
        W = r[2] - r[0],
        cx = (r[0] + r[2]) / 2;
      g.aux = 1;
      g.ext = W / 2;
      const under = holes.find(
        (h) => h[0] < r[2] && h[2] > r[0] && (Math.abs(h[1] - r[3]) < 1e-4 || Math.abs(h[3] - r[1]) < 1e-4),
      );
      const Zat = (f, y) => {
        const e = f * 2 - 1;
        let z = b.z(y) + (b.tilt(y) * e * W) / 2 + b.cup * (1 - e * e) - (f === 0 || f === 1 ? 0.007 : 0);
        if (under && z > 0.025) z = lerp(0.025, z, smooth(0.1, 0.5, Math.max(under[1] - y, y - under[3])));
        return z;
      };
      for (let j = 0; j <= n; j++)
        for (let k = 0; k < K; k++) {
          const f = fs[k],
            y = lerp(r[1], tops[k], j / n),
            e = f * 2 - 1;
          let nx = -b.tilt(y) * TUNE.wex + ((8 * b.cup * e) / W) * TUNE.wex;
          if (f === 0) nx -= 0.8;
          else if (f === 1) nx += 0.8;
          const ny = (-(b.z(y + 0.1) - b.z(y - 0.1)) / 0.2) * TUNE.wex;
          g.x2 = clamp(b.wear + (1 - smooth(0, 0.4, y)) * 0.3 * b.r[4]);
          g.vert(X(f, y), y, Zat(f, y), nx, ny, 1, y + b.sd, (f - 0.5) * W);
        }
      for (let j = 0; j < n; j++)
        for (let k = 0; k < K - 1; k++) {
          const q = v0 + j * K + k;
          g.quadI(q, q + 1, q + K + 1, q + K);
        }
      g.aux = 0.5;
      g.x2 = 0;
      g.ext = 0;
      for (const [f, s, t] of [
        [0, -1, tops[0]],
        [1, 1, tops[K - 1]],
      ]) {
        if (t <= r[1] + 0.01) continue;
        const s0 = g.nv;
        for (let j = 0; j <= n; j++) {
          const y = lerp(r[1], t, j / n),
            x = X(f, y);
          g.vert(x, y, -0.005, s, 0, 0, y + b.sd, 0);
          g.vert(x, y, Zat(f, y) + 0.001, s, 0, 0, y + b.sd, 0.04);
        }
        for (let j = 0; j < n; j++) {
          const q = s0 + j * 2;
          s > 0 ? g.quadI(q, q + 2, q + 3, q + 1) : g.quadI(q, q + 1, q + 3, q + 2);
        }
      }
      g.ao = 0.6;
      faceN(
        g,
        [
          [X(0, r[1]), r[1], -0.005],
          [X(1, r[1]), r[1], -0.005],
          [X(1, r[1]), r[1], Zat(1, r[1])],
          [X(0, r[1]), r[1], Zat(0, r[1])],
        ],
        [0, -1, 0],
      );
      g.ao = 1;
    }
  }
  g.restore(st);
  return { id, top, pitch, dep };
}

function battens(g, o, { J, B, nb, top, H, holes, hide, sid, col }) {
  const dep = o.batten,
    bw = 0.055;
  const quad = (p, n, uv) => {
    const b = g.nv;
    for (let i = 0; i < 4; i++) g.vert(p[i][0], p[i][1], p[i][2], n[0], n[1], n[2], uv[i][0], uv[i][1]);
    g.quadI(b, b + 1, b + 2, b + 3);
  };
  const xsOf = (a, b) => [a, ...o.top.map((p) => p[0]).filter((x) => x > a && x < b), b];
  for (let k = 0; k < nb; k++) {
    const b = B[k],
      r = b.r,
      cx = (J[k] + J[k + 1]) / 2,
      yb = hide ? Math.max(-0.005, hide(cx)) : -0.005 - r[1] * 0.015;
    g.x1 = b.r[8];
    g.col = mix3(col, b.tone, 0.4);
    g.aux = 0.3;
    g.x2 = 0;
    g.x3 = 0;
    g.ext = (J[k + 1] - J[k]) / 2;
    const z = 0.004 + r[4] * 0.004,
      tl = (r[6] - 0.5) * 0.03;
    for (const q of cut([J[k], yb, J[k + 1], H + 0.1], holes)) {
      const xs = xsOf(q[0], q[2]);
      for (let i = 0; i < xs.length - 1; i++) {
        const u = xs[i],
          v = xs[i + 1],
          tu = Math.min(q[3], top(u)),
          tv = Math.min(q[3], top(v));
        if (tu <= q[1] && tv <= q[1]) continue;
        const zu = z + (u - cx) * tl,
          zv = z + (v - cx) * tl,
          a = Math.max(tu, q[1]),
          c = Math.max(tv, q[1]);
        quad(
          [
            [u, q[1], zu],
            [v, q[1], zv],
            [v, c, zv],
            [u, a, zu],
          ],
          [-tl, 0, 1],
          [
            [q[1] + b.sd, u - cx],
            [q[1] + b.sd, v - cx],
            [c + b.sd, v - cx],
            [a + b.sd, u - cx],
          ],
        );
      }
    }
  }
  for (let k = 1; k < nb; k++) {
    const r = (i) => rnd(k, 60 + i, sid),
      cx = J[k],
      hw = (bw / 2) * (0.9 + 0.2 * r(0));
    const yb = (hide ? Math.max(-0.005, hide(cx)) : -0.005 - r(1) * 0.02) + 0.01;
    g.x1 = r(2);
    g.col = scale3(mix3(col, mix3(B[k - 1].tone, B[k].tone, 0.5), 0.4), 0.97 + 0.06 * r(3));
    g.x2 = 0;
    const lean = (r(4) - 0.5) * 0.012,
      z0 = 0.008 + dep * (0.85 + 0.3 * r(5)),
      sd = r(6) * 50;
    for (const q of cut([cx - hw, yb, cx + hw, H + 0.1], holes)) {
      if (q[2] - q[0] < 0.02) continue;
      const ta = Math.min(q[3], top(q[0])),
        tb = Math.min(q[3], top(q[2]));
      if (Math.min(ta, tb) <= q[1] + 0.02) continue;
      const n = Math.max(1, Math.ceil((Math.max(ta, tb) - q[1]) / 0.4));
      const P = (s, e, z) => {
        const y = lerp(q[1], e ? tb : ta, s);
        return [lerp(q[0], q[2], e) + lean * (s - 0.5), y, z];
      };
      for (let j = 0; j < n; j++) {
        const s0 = j / n,
          s1 = (j + 1) / n;
        const A = P(s0, 0, z0),
          Bq = P(s0, 1, z0),
          Cq = P(s1, 1, z0),
          D = P(s1, 0, z0);
        g.aux = 1;
        g.ext = hw;
        quad(
          [A, Bq, Cq, D],
          [0, 0, 1],
          [
            [A[1] + sd, -hw],
            [Bq[1] + sd, hw],
            [Cq[1] + sd, hw],
            [D[1] + sd, -hw],
          ],
        );
        g.aux = 0.5;
        g.ext = 0;
        const bk = (p) => [p[0], p[1], 0];
        quad(
          [bk(A), A, D, bk(D)],
          [-1, 0, 0],
          [
            [A[1], 0],
            [A[1], 0.03],
            [D[1], 0.03],
            [D[1], 0],
          ],
        );
        quad(
          [Bq, bk(Bq), bk(Cq), Cq],
          [1, 0, 0],
          [
            [Bq[1], 0],
            [Bq[1], 0.03],
            [Cq[1], 0.03],
            [Cq[1], 0],
          ],
        );
        if (j === 0)
          quad(
            [bk(A), bk(Bq), Bq, A],
            [0, -1, 0],
            [
              [0, 0],
              [0.05, 0],
              [0.05, 0.03],
              [0, 0.03],
            ],
          );
      }
    }
  }
}

export function tiles(g, o) {
  const st = g.state(),
    lod = g.lod,
    R = makeRng(o.seed || 3);
  const w = o.w,
    h = o.h,
    age = o.age ?? 0.6;
  const nx = Math.max(1, Math.round(w / (o.pitch || TUNE.pitch))),
    pw = w / nx;
  const ny = Math.max(1, Math.round(h / (o.course || TUNE.course))),
    ch = h / ny;
  const dep = TUNE.tdep,
    lift = TUNE.lift,
    seed = o.pat ?? R(),
    sid = (o.seed || 3) | 0;
  const col = o.col || C.clay;
  const gain = lod >= 2 ? TUNE.far2 : lod ? TUNE.far1 : 1;
  const id = g.addPanel({
    kind: PANEL.TILE,
    w,
    h,
    prof: [pw, ch, dep, o.placed ? 2 : 1],
    seed,
    col,
    age,
    marks: o.marks || [],
    roof: true,
    hero: !!o.hero,
    misc: [TUNE.cov + (o.lich || 0), TUNE.lgain * gain, TUNE.cgain * gain, CHAPEL],
  });
  const sagA = o.sag || 0,
    ph = rnd(sid, 1, 99) * 20;
  const sag = (x, y) =>
    -sagA * Math.sin(Math.PI * clamp(x / w)) * (0.5 + (0.5 * y) / h) +
    (noise2(x * 0.6 + ph, y * 0.6) - 0.5) * sagA * 0.6;
  g.panel = id;
  g.age = age;
  g.use('tile', col, 0.8);
  g.x1 = seed;
  g.ext = 0;
  g.aux = 0;
  g.x2 = 0;
  if (lod >= 1) {
    g.mode = MODE.DRAWN;
    const sp = lod >= 2 ? 1.2 : 0.6;
    const gx = Math.max(2, Math.round(w / sp)),
      gy = Math.max(1, Math.round(h / sp)),
      b = g.nv;
    for (let j = 0; j <= gy; j++)
      for (let i = 0; i <= gx; i++) {
        const x = (w * i) / gx,
          y = (h * j) / gy;
        g.vert(x, y, 0.03 + sag(x, y), 0, 0, 1, x, y);
      }
    for (let j = 0; j < gy; j++)
      for (let i = 0; i < gx; i++) {
        const a = b + j * (gx + 1) + i;
        g.quadI(a, a + 1, a + gx + 2, a + gx + 1);
      }
  } else {
    const prof = (f) => {
      let d = f - 0.78;
      d -= Math.round(d);
      const a = Math.min(1, Math.abs(d) / (d < 0 ? 0.34 : 0.24)),
        r = 1 - a * a;
      return (0.75 * r * r + 0.25 * (0.5 + 0.5 * Math.cos(d * Math.PI * 2))) * dep;
    };
    const mk = (fs, rows) => ({
      fs,
      rows,
      P: fs.map(prof),
      NX: fs.map((f) => -(prof(f + 0.03) - prof(f - 0.03)) / (0.06 * pw)),
    });
    const LV = [
      mk([0, 0.3, 0.52, 0.66, 0.78, 0.9, 1], [0, 0.5, 1]),
      mk([0, 0.25, 0.46, 0.56, 0.64, 0.71, 0.78, 0.85, 0.92, 1], [0, 0.05, 0.5, 1]),
    ];
    const det = typeof o.detail === 'function' ? o.detail : () => o.detail ?? 1;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const lv = Math.min(1, det(i * pw, j * ch)),
          { fs, rows, P, NX } = LV[lv],
          K = fs.length;
        const r2 = rnd(i + 101, j, sid + 1),
          r4 = rnd(i + 31, j + 17, sid + 5),
          r5 = rnd(i + 77, j + 3, sid + 6),
          r6 = rnd(i + 5, j + 91, sid + 7);
        const x0 = i * pw,
          y0 = j * ch - (j === 0 ? 0.05 : 0) + (r4 - 0.5) * 0.02,
          y1 = (j + 1) * ch + 0.02;
        const yN = (j + 1) * ch + (j === ny - 1 ? 0 : (rnd(i + 31, j + 18, sid + 5) - 0.5) * 0.02);
        const slipped = r5 > 0.96 ? 0.02 : 0;
        const jz = (r5 - 0.5) * 0.008 + slipped,
          sk = (r2 - 0.5) * 0.008,
          roll = (r6 - 0.5) * 0.01;
        const s0 = sag(x0 + pw / 2, y0),
          s1 = sag(x0 + pw / 2, y1);
        const chip = r5 < 0.08 ? 0.012 + r6 * 0.015 : 0;
        g.x1 = r2;
        g.aux = 0;
        const Zf = (f, s) =>
          prof(f) + lerp(lift + jz, 0, s) + lerp(s0, s1, s) + roll * (f - 0.5) * (1 - s) - (s === 0 && lv ? 0.006 : 0);
        const Xf = (f, s) => x0 + f * (pw + 0.016) + sk * (1 - s);
        const sc = (f) => TUNE.scal * (1 - prof(f) / dep);
        const Yf = (f, s) =>
          lerp(y0 + (chip && f < 0.3 ? chip * (1 - f / 0.3) : 0) - sc(f), j === ny - 1 ? y1 : yN - sc(f) + 0.025, s);
        const U = (f) => (i + 0.002 + f * 0.996) * pw;
        const V = (s) => (j + 0.004 + s * 0.992) * ch;
        let b = g.nv;
        for (let q = 0; q < rows.length; q++) {
          const s = rows[q];
          for (let k = 0; k < K; k++) {
            const f = fs[k],
              pn = P[k] / dep;
            g.ao = (0.82 + 0.18 * pn) * (1 - 0.2 * s);
            g.vert(Xf(f, s), Yf(f, s), Zf(f, s), NX[k], lift / ch + (q === 0 && lv ? -0.15 : 0.04), 1, U(f), V(s));
          }
        }
        for (let q = 0; q < rows.length - 1; q++)
          for (let k = 0; k < K - 1; k++) {
            const a = b + q * K + k;
            g.quadI(a, a + 1, a + K + 1, a + K);
          }
        const step = lv || j === 0 ? 1 : 2;
        const ks = [];
        for (let k = 0; k < K - 1; k += step) ks.push(k);
        ks.push(K - 1);
        b = g.nv;
        g.aux = 1;
        g.ao = 0.85;
        for (const k of ks) {
          const f = fs[k],
            x = Xf(f, 0),
            y = Yf(f, 0),
            z = Zf(f, 0);
          const nb_ = j === 0 ? 0.3 : 0.7;
          g.x2 = 0;
          g.vert(x, y, z, 0, -1, nb_, U(f), V(0.1));
          g.x2 = j === 0 ? 0.2 : 1;
          g.vert(x, y + 0.006, j === 0 ? z - 0.02 : z - lift - jz - 0.03, 0, -1, nb_, U(f), V(0.05));
        }
        for (let k = 0; k < ks.length - 1; k++) g.quadI(b + k * 2, b + k * 2 + 1, b + k * 2 + 3, b + k * 2 + 2);
        {
          const xa = Xf(0, 0),
            ya = Yf(0, 0),
            za = Zf(0, 0),
            xb = Xf(0, 1),
            zb = Zf(0, 1);
          b = g.nv;
          g.x2 = 0.1;
          g.vert(xa, ya, za, -0.6, 0, 0.8, U(0.02), V(0));
          g.vert(xb, Yf(0, 1), zb, -0.6, 0, 0.8, U(0.02), V(1));
          g.vert(xb, Yf(0, 1), s1 - 0.02, -0.6, 0, 0.8, U(0.08), V(1));
          g.vert(xa, ya, s0 - 0.02, -0.6, 0, 0.8, U(0.08), V(0));
          g.quadI(b, b + 1, b + 2, b + 3);
        }
        if (j === 0) {
          b = g.nv;
          g.ao = 0.5;
          g.x2 = 1;
          for (const k of ks) {
            const f = fs[k],
              x = Xf(f, 0),
              y = Yf(f, 0),
              z = Zf(f, 0) - 0.02;
            g.vert(x, y + 0.006, z, 0, 0, -1, U(f), V(0.1));
            g.vert(x, y + 0.12, z - 0.01, 0, 0, -1, U(f), V(0.4));
          }
          for (let k = 0; k < ks.length - 1; k++) g.quadI(b + k * 2, b + k * 2 + 1, b + k * 2 + 3, b + k * 2 + 2);
          b = g.nv;
          g.ao = 0.3;
          for (const k of ks) {
            const f = fs[k],
              x = Xf(f, 0),
              y = Yf(f, 0) + 0.06,
              z = Zf(f, 0) - 0.015;
            g.vert(x, y, z, 0, -1, 0.2, U(f), V(0.1));
            g.vert(x, y, Math.min(z, s0 - 0.03), 0, -1, 0.2, U(f), V(0.05));
          }
          for (let k = 0; k < ks.length - 1; k++) g.quadI(b + k * 2, b + k * 2 + 1, b + k * 2 + 3, b + k * 2 + 2);
        }
        g.aux = 0;
        g.ao = 1;
        g.x2 = 0;
      }
  }
  g.panel = 0;
  g.mode = 0;
  g.aux = 0;
  g.x2 = 0;
  const th = o.thick ?? 0.06;
  g.use('siding', o.under || scale3(C.red, 0.8), 0.9);
  g.age = 0.4;
  g.ao = 0.7;
  const n = lod >= 2 ? 1 : Math.max(1, Math.ceil(w / 1.5));
  for (let i = 0; i < n; i++) {
    const a = (w * i) / n,
      b = (w * (i + 1)) / n;
    const Q = [
      [a, 0],
      [b, 0],
      [b, h],
      [a, h],
    ];
    let v = g.nv;
    for (const p of Q) g.vert(p[0], p[1], -th + sag(p[0], p[1]), 0, 0, -1, p[0], p[1]);
    g.quadI(v, v + 3, v + 2, v + 1);
    if (lod < 2) {
      const c0 = g.col;
      g.col = [0.09, 0.05, 0.035];
      const m = sagA > 0.04 ? 3 : 1;
      v = g.nv;
      for (let q = 0; q <= m; q++)
        for (const x of [a, b]) {
          const y = (h * q) / m;
          g.vert(x, y, -0.02 + sag(x, y), 0, 0, 1, x, y);
        }
      for (let q = 0; q < m; q++) g.quadI(v + q * 2, v + q * 2 + 1, v + q * 2 + 3, v + q * 2 + 2);
      g.col = c0;
    }
  }
  g.restore(st);
  return { id, sag, dep, pw, ch, nx, ny };
}

function clipSolid(F, n, d) {
  const out = [],
    cap = [];
  for (const f of F) {
    const o = [];
    for (let i = 0; i < f.length; i++) {
      const a = f[i],
        b = f[(i + 1) % f.length],
        da = dot(n, a) - d,
        db = dot(n, b) - d;
      if (da <= 0) o.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const t = da / (da - db),
          p = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
        o.push(p);
        cap.push(p);
      }
    }
    if (o.length >= 3) out.push(o);
  }
  if (cap.length >= 3) {
    const c = scale(cap.reduce(add, [0, 0, 0]), 1 / cap.length);
    const u = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      v = cross(n, u);
    const ang = (p) => {
      const q = sub(p, c);
      return Math.atan2(dot(q, v), dot(q, u));
    };
    cap.sort((a, b) => ang(a) - ang(b));
    const ring = cap.filter((p, i) => len(sub(p, cap[(i + 1) % cap.length])) > 1e-4);
    if (ring.length >= 3) out.push(ring);
  }
  return out;
}

export function stone(g, x, y, z, rx, ry, rz, R, o = {}) {
  const lod = g.lod,
    sd = R() * 100,
    yaw = o.yaw ?? R() * 3,
    roll = (R() - 0.5) * (o.corner ? 0.01 : 0.06);
  g.x1 = R();
  const Q = makeRng((sd * 1000) | 0);
  const V = (i, j, k) => [i * rx, j * ry, k * rz];
  let F = [
    [V(1, -1, -1), V(1, 1, -1), V(1, 1, 1), V(1, -1, 1)],
    [V(-1, -1, 1), V(-1, 1, 1), V(-1, 1, -1), V(-1, -1, -1)],
    [V(-1, 1, -1), V(-1, 1, 1), V(1, 1, 1), V(1, 1, -1)],
    [V(-1, -1, 1), V(-1, -1, -1), V(1, -1, -1), V(1, -1, 1)],
    [V(-1, -1, 1), V(1, -1, 1), V(1, 1, 1), V(-1, 1, 1)],
    [V(1, -1, -1), V(-1, -1, -1), V(-1, 1, -1), V(1, 1, -1)],
  ];
  const j = (a) => (Q() - 0.5) * a;
  const shear = (n, p) => {
    n = norm(n);
    F = clipSolid(F, n, dot(n, p));
  };
  const m = Math.min(rx, ry, rz);
  shear([1, j(0.6), j(0.7)], [rx * 0.96, 0, 0]);
  shear([-1, j(0.6), j(0.7)], [-rx * 0.96, 0, 0]);
  shear([j(0.4), j(0.4), 1], [0, 0, rz * 0.96]);
  shear([j(0.4), j(0.4), -1], [0, 0, -rz * 0.96]);
  if (!o.corner) shear([j(0.1), 1, j(0.12)], [0, ry * 0.99, 0]);
  const s0 = Q() < 0.5 ? -1 : 1;
  shear([s0 * (0.3 + Q() * 0.5), j(0.8) * (o.corner ? 0.4 : 1), 1], [s0 * rx * (0.1 + Q() * 0.5), 0, rz * 0.96]);
  if (lod === 0) {
    shear([-s0 * (0.2 + Q() * 0.4), (Q() < 0.5 ? -1 : 1) * (0.3 + Q() * 0.4), 1], [-s0 * rx * 0.4, 0, rz * 0.97]);
    for (const s of [-1, 1]) shear([s, j(0.8), 0.3 + Q() * 0.5], [s * rx * 0.96, 0, rz * 0.3]);
    if (o.corner) shear([1, j(0.8), -(0.3 + Q() * 0.4)], [rx * 0.96, 0, -rz * 0.3]);
  }
  const corners = [
    [1, 1, 1],
    [-1, 1, 1],
    [1, 1, -1],
    [-1, 1, -1],
    [1, -1, 1],
    [-1, -1, 1],
    [1, -1, -1],
    [-1, -1, -1],
  ];
  for (const [a, b, c] of corners) {
    if (Q() < (lod ? 0.4 : 0.1)) continue;
    const d = m * (0.25 + 0.6 * Q() * Q()) * (o.corner && b > 0 ? 0.45 : 1);
    const n = norm([a * (0.5 + Q()), b * (0.5 + Q()), c * (0.5 + Q())]);
    F = clipSolid(F, n, dot(n, [a * rx, b * ry, c * rz]) - d);
  }
  const edge = (n, p, k) => {
    n = norm(n);
    F = clipSolid(F, n, dot(n, p) - m * k * (o.corner && p[1] > 0 ? 0.6 : 1));
  };
  edge([j(0.6), 1, 0.8 + Q() * 0.8], [0, ry, rz], 0.12 + Q() * 0.3);
  if (o.corner) edge([1.2, 1, j(0.6)], [rx, ry, 0], 0.15 + Q() * 0.25);
  for (const s of [-1, 1]) {
    if (Q() < 0.7) edge([s, 1, j(0.6)], [s * rx, ry, 0], 0.12 + Q() * 0.35);
    if (lod === 0) edge([s, j(0.6), 0.7 + Q() * 0.8], [s * rx, 0, rz], 0.15 + Q() * 0.4);
  }
  g.push(chain(T(x, y, z), RY(yaw), RZ(roll)));
  const c0 = g.col,
    w0 = g.x2,
    a0 = g.aux;
  g.aux = 1;
  const ou = Q() * 8,
    ov = Q() * 8;
  for (const f of F) {
    const c = scale(f.reduce(add, [0, 0, 0]), 1 / f.length);
    let n = [0, 0, 0];
    for (let i = 0; i < f.length; i++) n = add(n, cross(sub(f[i], c), sub(f[(i + 1) % f.length], c)));
    if (len(n) < 1e-7) continue;
    n = norm(n);
    const flip = dot(n, c) < 0;
    if (flip) n = scale(n, -1);
    if (n[1] < -0.9) continue;
    g.col = scale3(c0, 0.9 + 0.2 * Q());
    const tu = norm(cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n)),
      tv = cross(n, tu);
    const fu = ou + Q() * 0.5,
      fv = ov + Q() * 0.5;
    const aoAt = (p) => 0.6 + 0.4 * smooth(-1, 0.3, p[1] / ry);
    const put = (p, nn, w) => {
      g.ao = aoAt(p);
      g.x2 = w;
      return g.vert(p[0], p[1], p[2], nn[0], nn[1], nn[2], dot(p, tu) + fu, dot(p, tv) + fv);
    };
    const tri = (a, b, d) => (flip ? g.tri(a, d, b) : g.tri(a, b, d));
    if (lod === 0) {
      const rim = f.map((p) => put(p, norm(mad(n, norm(sub(p, c)), 0.3)), 1));
      const inn = f.map((p) => {
        const e = sub(c, p),
          l = len(e);
        return put(mad(p, e, Math.min(0.4, 0.012 / Math.max(l, 1e-4))), n, 0);
      });
      for (let i = 0; i < f.length; i++) {
        const k = (i + 1) % f.length;
        tri(rim[i], rim[k], inn[k]);
        tri(rim[i], inn[k], inn[i]);
      }
      for (let i = 1; i < f.length - 1; i++) tri(inn[0], inn[i], inn[i + 1]);
    } else {
      const rim = f.map((p) => put(p, n, 0.15));
      for (let i = 1; i < f.length - 1; i++) tri(rim[0], rim[i], rim[i + 1]);
    }
  }
  g.col = c0;
  g.ao = 1;
  g.x2 = w0;
  g.aux = a0;
  g.pop();
}
