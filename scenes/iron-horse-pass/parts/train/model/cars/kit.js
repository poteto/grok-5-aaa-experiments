//
//
import { MAT } from '../mats.js';
import {
  xfT,
  xfRX,
  xfRY,
  xfRZ,
  xfMul,
  xfBasis,
  xfAlongY,
  xfAlongX,
  xfPoint,
  add,
  sub,
  mul,
  norm,
  cross,
  dot,
  lerp,
  lerp3,
  madd,
  triangulate,
  polyArea,
} from '../geo.js';
import { decalUV } from '../decals.js';

export const TAU = Math.PI * 2;
export const PI = Math.PI;

//
export function rng(seed) {
  let s = (Math.floor(seed * 7919) % 2147483646) + 1;
  const f = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  f.range = (a, b) => a + (b - a) * f();
  f.pick = (arr) => arr[Math.floor(f() * arr.length) % arr.length];
  return f;
}
export const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

//
export const M = {
  wood: (g, c, sub = 2, seed) => g.m(MAT.WOOD, sub, seed).tint(c),
  paint: (g, c, sub = 0, seed) => g.m(MAT.PAINT, sub, seed).tint(c),
  iron: (g, sub = 0, c = [1, 1, 1]) => g.m(MAT.IRON, sub).tint(c),
  bare: (g, c = [1, 1, 1], sub = 0, seed) => g.m(MAT.BARE, sub, seed).tint(c),
  roof: (g, sub = 0, c = [1, 1, 1]) => g.m(MAT.ROOF, sub).tint(c),
  frame: (g, c = [0.13, 0.12, 0.11]) => g.m(MAT.PAINT, 1).tint(c),
};

//
/*                                                                                    */
export function sideFrame(side, cx, hw) {
  return side > 0 ? xfT(cx, 0, hw) : xfMul(xfT(cx, 0, -hw), xfRY(PI));
}
/*                                                           */
export function endFrame(dir, x) {
  return xfMul(xfT(x, 0, 0), xfRY(dir > 0 ? PI / 2 : -PI / 2));
}
/*                                  */
export function bothSides(g, cx, hw, fn) {
  for (const s of [1, -1]) {
    g.push(sideFrame(s, cx, hw));
    fn(s);
    g.pop();
  }
}
export function bothEnds(g, xf, xr, fn) {
  g.push(endFrame(1, xf));
  fn(1);
  g.pop();
  g.push(endFrame(-1, xr));
  fn(-1);
  g.pop();
}

//
/*                                    */
export function q(g, a, b, c, d, n, uva, uvb, uvc, uvd, wear) {
  const i0 = g.v(a, n, uva[0], uva[1], wear),
    i1 = g.v(b, n, uvb[0], uvb[1], wear);
  const i2 = g.v(c, n, uvc[0], uvc[1], wear),
    i3 = g.v(d, n, uvd[0], uvd[1], wear);
  g.quad(i0, i1, i2, i3);
}
/*                                                                        */
export function qh(g, a, b, c, d, hint, uvf, wear) {
  let n = cross(sub(b, a), sub(d, a));
  if (Math.hypot(n[0], n[1], n[2]) < 1e-12) n = cross(sub(c, b), sub(a, b));
  n = norm(n);
  if (dot(n, hint) < 0) n = mul(n, -1);
  const f = uvf || ((p) => [p[0], p[1]]);
  q(g, a, b, c, d, n, f(a), f(b), f(c), f(d), wear);
}
/*                                                                 */
export function polyW(g, pts, w, uvf, dir = 1) {
  const tris = triangulate(pts);
  const base = g.nv;
  for (const p of pts) {
    const uv = uvf ? uvf(p) : [p[1], p[0]];
    g.v([p[0], p[1], w], [0, 0, dir], uv[0], uv[1]);
  }
  for (let t = 0; t < tris.length; t += 3) g.tri(base + tris[t], base + tris[t + 1], base + tris[t + 2]);
}

/*                                                    */
export function bx(g, x0, y0, z0, x1, y1, z1, bev = 0.008, opts) {
  g.boxMM([x0, y0, z0], [x1, y1, z1], bev, opts);
}

/*                                                           */
export function wbox(g, u0, v0, u1, v1, w0, w1, bev = 0.006, opts = {}) {
  g.boxMM([u0, v0, w0], [u1, v1, w1], bev, { skip: w0 <= 0.001 ? '-z' : '', ...opts });
}

/* 
                                                                                                   
                                                                                  
 */
export function moulding(g, u0, v0, u1, v1, w0, w1, bev = 0.005, along) {
  if (g.lod === 2) {
    q(g, [u0, v0, w1], [u1, v0, w1], [u1, v1, w1], [u0, v1, w1], [0, 0, 1], [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
    return;
  }
  if (g.lod > 0 || bev <= 0) {
    wbox(g, u0, v0, u1, v1, w0, w1, 0, { grain: along === 'v' ? 1 : 0 });
    return;
  }
  along = along || (u1 - u0 >= v1 - v0 ? 'u' : 'v');
  const [a0, a1, l0, l1] = along === 'u' ? [v0, v1, u0, u1] : [u0, u1, v0, v1];
  const b = Math.min(bev, (a1 - a0) * 0.3, (w1 - w0) * 0.6);
  const P = along === 'u' ? (a, l, w) => [l, a, w] : (a, l, w) => [a, l, w];
  const N = along === 'u' ? (na, nw) => [0, na, nw] : (na, nw) => [na, 0, nw];
  const prof = [
    [a0, w0],
    [a0, w1 - b],
    [a0 + b, w1],
    [a1 - b, w1],
    [a1, w1 - b],
    [a1, w0],
  ];
  for (let k = 0; k < prof.length - 1; k++) {
    const p = prof[k],
      r = prof[k + 1];
    const da = r[0] - p[0],
      dw = r[1] - p[1],
      dl = Math.hypot(da, dw) || 1;
    const n = N(-dw / dl, da / dl);
    const wear = k === 1 || k === 3 ? 0.8 : 0;
    q(
      g,
      P(p[0], l0, p[1]),
      P(r[0], l0, r[1]),
      P(r[0], l1, r[1]),
      P(p[0], l1, p[1]),
      n,
      [l0, p[0] + p[1]],
      [l0, r[0] + r[1]],
      [l1, r[0] + r[1]],
      [l1, p[0] + p[1]],
      wear,
    );
  }
  for (const [l, sg] of [
    [l0, -1],
    [l1, 1],
  ]) {
    const n = along === 'u' ? [sg, 0, 0] : [0, sg, 0];
    const base = g.nv;
    for (const p of prof) g.v(P(p[0], l, p[1]), n, p[0], p[1]);
    for (let k = 1; k < prof.length - 1; k++) g.tri(base, base + k, base + k + 1);
  }
}

/*                                                    */
export function extrudeX(g, sec, x0, x1, bev = 0, opts = {}) {
  //
  g.push(xfBasis([0, 0, 1], [0, 1, 0], [-1, 0, 0], [0, 0, 0]));
  g.extrude(sec, -x1, -x0, bev, opts);
  g.pop();
}
/*                                      */
export function extrudeY(g, sec, y0, y1, bev = 0, opts = {}) {
  g.push(xfBasis([1, 0, 0], [0, 0, 1], [0, -1, 0], [0, 0, 0]));
  g.extrude(sec, -y1, -y0, bev, opts);
  g.pop();
}

/* 
                                                                                                          
                                                                                                                     
                                  
 */
export function stripX(g, sec, x0, x1, opts = {}) {
  const n = sec.length;
  const nx = opts.nx || 1;
  const crease = Math.cos(((opts.crease ?? 35) * PI) / 180);
  const en = [];
  for (let k = 0; k < n - 1; k++) {
    const dz = sec[k + 1][0] - sec[k][0],
      dy = sec[k + 1][1] - sec[k][1],
      l = Math.hypot(dz, dy) || 1;
    en.push([dy / l, -dz / l]);
  }
  const flip = opts.flip ? -1 : 1;
  let acc = 0;
  const xs = opts.xs || Array.from({ length: nx + 1 }, (_, i) => lerp(x0, x1, i / nx));
  for (let k = 0; k < n - 1; k++) {
    const a = sec[k],
      c = sec[k + 1];
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const sm = (e0, e1) => {
      if (!e0 || !e1) return null;
      if (e0[0] * e1[0] + e0[1] * e1[1] < crease) return null;
      return norm2([e0[0] + e1[0], e0[1] + e1[1]]);
    };
    const na = sm(en[k - 1], en[k]) || en[k],
      nc = sm(en[k], en[k + 1]) || en[k];
    const base = g.nv;
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i];
      const pa = opts.warp ? opts.warp(x, a, k) : [x, a[1], a[0]];
      const pc = opts.warp ? opts.warp(x, c, k + 1) : [x, c[1], c[0]];
      g.v(pa, [0, na[1] * flip, na[0] * flip], x, acc);
      g.v(pc, [0, nc[1] * flip, nc[0] * flip], x, acc + l);
    }
    for (let i = 0; i < xs.length - 1; i++) {
      const j = base + i * 2;
      g.quad(j, j + 1, j + 3, j + 2);
    }
    acc += l;
  }
}
const norm2 = (v) => {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
};

/*                                                */
export function capX(g, sec, x, dir, uvf) {
  const tris = triangulate(sec);
  const base = g.nv;
  for (const p of sec) {
    const uv = uvf ? uvf(p) : [p[1], p[0]];
    g.v([x, p[1], p[0]], [dir, 0, 0], uv[0], uv[1]);
  }
  for (let t = 0; t < tris.length; t += 3) g.tri(base + tris[t], base + tris[t + 1], base + tris[t + 2]);
}

//
/* 
                                                                            
                                                                                                  
                                                                           
 */
export function board(g, along, a0, a1, l0, l1, w, opts = {}) {
  const c = Math.min(opts.c ?? 0.004, (a1 - a0) * 0.25);
  const depth = opts.depth ?? 0.02;
  const P = along === 'v' ? (a, l, ww) => [a, l, ww] : (a, l, ww) => [l, a, ww];
  const N = along === 'v' ? (na, nl, nw) => [na, nl, nw] : (na, nl, nw) => [nl, na, nw];
  const uo = opts.uvOff || 0;
  const uv = (a, l) => [l + uo, a];
  const segs = opts.segs || 1;
  const prof = [];
  if (opts.sides) prof.push([a0, w - depth, -1, 0]);
  if (c > 0 && g.lod === 0) {
    prof.push([a0, w - c, -0.7, 0.7], [a0 + c, w, -0.3, 1], [a1 - c, w, 0.3, 1], [a1, w - c, 0.7, 0.7]);
  } else prof.push([a0, w, 0, 1], [a1, w, 0, 1]);
  if (opts.sides) prof.push([a1, w - depth, 1, 0]);
  //
  for (let k = 0; k < prof.length - 1; k++) {
    const p = prof[k],
      r = prof[k + 1];
    const da = r[0] - p[0],
      dw = r[1] - p[1],
      dl = Math.hypot(da, dw) || 1;
    const fn = [-dw / dl, da / dl];
    const isFace = Math.abs(dw) < 1e-6;
    const wear = isFace ? 0 : (opts.wear ?? 0.6);
    //
    const n0 = isFace ? N(0, 0, 1) : N(fn[0] * 0.55, 0, fn[1] + 0.45);
    const aoSave = g.col[3];
    const aoK = isFace ? 1 : (opts.grooveAO ?? 0.55);
    for (let s = 0; s < segs; s++) {
      const la = lerp(l0, l1, s / segs),
        lb = lerp(l0, l1, (s + 1) / segs);
      const v0 = g.v(P(p[0], la, p[1]), n0, ...uv(p[0], la), wear);
      const v1 = g.v(P(r[0], la, r[1]), n0, ...uv(r[0], la), wear);
      const v2 = g.v(P(r[0], lb, r[1]), n0, ...uv(r[0], lb), wear);
      const v3 = g.v(P(p[0], lb, p[1]), n0, ...uv(p[0], lb), wear);
      if (!isFace) {
        //
        const pa = p[1] < r[1] ? 0.75 : 1.0,
          ra = r[1] < p[1] ? 0.75 : 1.0;
        g.C[v0 * 4 + 3] = aoSave * aoK * pa;
        g.C[v3 * 4 + 3] = aoSave * aoK * pa;
        g.C[v1 * 4 + 3] = aoSave * aoK * ra;
        g.C[v2 * 4 + 3] = aoSave * aoK * ra;
      }
      g.quad(v0, v1, v2, v3);
    }
  }
  if (opts.ends) {
    for (const [l, s] of [
      [l0, -1],
      [l1, 1],
    ]) {
      const n = N(0, s, 0);
      const pts = [
        [a0, w - depth],
        [a0, w - c],
        [a0 + c, w],
        [a1 - c, w],
        [a1, w - c],
        [a1, w - depth],
      ];
      const base = g.nv;
      for (const p of pts) g.v(P(p[0], l, p[1]), n, p[0], p[1]);
      for (let k = 1; k < pts.length - 1; k++) g.tri(base, base + k, base + k + 1);
    }
  }
}

/* 
                                                                                             
                                                                    
                                                                                     
 */
export function siding(g, u0, v0, u1, v1, holes, o) {
  const dir = o.dir || 'v';
  const bw = o.bw || (dir === 'v' ? 0.083 : 0.14);
  const w = o.w || 0;
  const R = o.rnd || rng(3);
  const col = o.color;
  const mat = o.mat ?? MAT.WOOD;
  if (g.lod > 0 || o.flat) {
    const sub = o.flatSub ?? (dir === 'v' ? 0 : 1);
    g.m(mat, mat === MAT.WOOD ? sub : (o.sub ?? 0), o.seed ?? 1).tint(col);
    const rects = subtractRects([u0, v0, u1, v1], holes);
    for (const r of rects) {
      const uvf = dir === 'v' ? (p) => [p[1], p[0]] : (p) => [p[0], p[1]];
      const a = [r[0], r[1], w],
        b = [r[2], r[1], w],
        c = [r[2], r[3], w],
        d = [r[0], r[3], w];
      if (g.lod === 1 && o.subdiv !== false) g.panel(a, b, c, d, [0, 0, 1], 0.8, (p) => uvf(p));
      else q(g, a, b, c, d, [0, 0, 1], uvf(a), uvf(b), uvf(c), uvf(d));
    }
    return;
  }
  //
  if (o.backing !== false) {
    g.m(MAT.WOOD, 2, 9).tint(shade(col, 0.35));
    const wb = w - 0.012;
    for (const r of subtractRects([u0, v0, u1, v1], holes)) {
      if (!o.top) {
        q(
          g,
          [r[0], r[1], wb],
          [r[2], r[1], wb],
          [r[2], r[3], wb],
          [r[0], r[3], wb],
          [0, 0, 1],
          [r[1], r[0]],
          [r[1], r[2]],
          [r[3], r[2]],
          [r[3], r[0]],
        );
        continue;
      }
      //
      const k = Math.max(1, Math.ceil((r[2] - r[0]) / 0.1));
      for (let i = 0; i < k; i++) {
        const a0 = r[0] + ((r[2] - r[0]) * i) / k,
          a1 = r[0] + ((r[2] - r[0]) * (i + 1)) / k;
        const t0 = Math.min(r[3], o.top(a0)),
          t1 = Math.min(r[3], o.top(a1));
        if (t0 <= r[1] && t1 <= r[1]) continue;
        const c0 = Math.max(r[1], t0),
          c1 = Math.max(r[1], t1);
        q(
          g,
          [a0, r[1], wb],
          [a1, r[1], wb],
          [a1, c1, wb],
          [a0, c0, wb],
          [0, 0, 1],
          [r[1], a0],
          [r[1], a1],
          [c1, a1],
          [c0, a0],
        );
      }
    }
  }
  const A0 = dir === 'v' ? u0 : v0,
    A1 = dir === 'v' ? u1 : v1;
  const L0 = dir === 'v' ? v0 : u0,
    L1 = dir === 'v' ? v1 : u1;
  const n = Math.max(1, Math.round((A1 - A0) / bw));
  if (o.top && dir === 'v') {
    //
    for (let i = 0; i < n; i++) {
      const a0 = A0 + (i * (A1 - A0)) / n,
        a1 = a0 + (A1 - A0) / n;
      const t0 = o.top(a0),
        t1 = o.top(a1),
        tm = Math.min(t0, t1);
      let c = shade(col, 0.9 + R() * 0.18);
      g.m(mat, 2, Math.floor(R() * 255)).tint(c);
      let spans = [[L0, tm]];
      for (const h of holes) {
        if (h[2] <= a0 + 1e-4 || h[0] >= a1 - 1e-4) continue;
        spans = spans.flatMap(([s0, s1]) => {
          if (h[3] <= s0 || h[1] >= s1) return [[s0, s1]];
          const r = [];
          if (h[1] > s0) r.push([s0, h[1]]);
          if (h[3] < s1) r.push([h[3], s1]);
          return r;
        });
      }
      for (const [s0, s1] of spans)
        if (s1 - s0 > 0.005)
          board(g, 'v', a0, a1, s0, s1, w, {
            c: o.c ?? 0.004,
            segs: Math.max(1, Math.ceil((s1 - s0) / 1.6)),
            uvOff: R() * 5,
          });
      if (Math.abs(t1 - t0) > 1e-4) {
        const k = g.v([a0, tm, w], [0, 0, 1], tm, a0),
          k1 = g.v([a1, tm, w], [0, 0, 1], tm, a1);
        const k2 = t1 > t0 ? g.v([a1, t1, w], [0, 0, 1], t1, a1) : g.v([a0, t0, w], [0, 0, 1], t0, a0);
        g.tri(k, k1, k2);
      }
    }
    return;
  }
  const step = (A1 - A0) / n;
  for (let i = 0; i < n; i++) {
    const a0 = A0 + i * step,
      a1 = a0 + step;
    let c = shade(col, 0.9 + R() * 0.18);
    if (R() < (o.replace ?? 0.04))
      c = o.replaceColor ? shade(o.replaceColor, 0.9 + R() * 0.2) : mixc(c, [0.45, 0.42, 0.38], 0.35);
    g.m(mat, mat === MAT.WOOD ? 2 : (o.sub ?? 0), Math.floor(R() * 255)).tint(c);
    const ww = w + R() * (o.jitter ?? 0.0015);
    //
    let spans = [[L0, L1]];
    for (const h of holes) {
      const ha0 = dir === 'v' ? h[0] : h[1],
        ha1 = dir === 'v' ? h[2] : h[3];
      const hl0 = dir === 'v' ? h[1] : h[0],
        hl1 = dir === 'v' ? h[3] : h[2];
      if (ha1 <= a0 + 1e-4 || ha0 >= a1 - 1e-4) continue;
      spans = spans.flatMap(([s0, s1]) => {
        if (hl1 <= s0 || hl0 >= s1) return [[s0, s1]];
        const out = [];
        if (hl0 > s0) out.push([s0, hl0]);
        if (hl1 < s1) out.push([hl1, s1]);
        return out;
      });
    }
    for (const [s0, s1] of spans) {
      if (s1 - s0 < 0.005) continue;
      const segs = Math.max(1, Math.ceil((s1 - s0) / (o.segLen || 1.6)));
      //
      let b0 = a0,
        b1 = a1;
      board(g, dir, b0, b1, s0, s1, ww, { c: o.c ?? 0.004, segs, uvOff: R() * 5, wear: o.wear ?? 0.5 });
    }
    //
    for (const h of holes) {
      const ha0 = dir === 'v' ? h[0] : h[1],
        ha1 = dir === 'v' ? h[2] : h[3];
      const hl0 = dir === 'v' ? h[1] : h[0],
        hl1 = dir === 'v' ? h[3] : h[2];
      if (ha1 <= a0 + 1e-4 || ha0 >= a1 - 1e-4) continue;
      const s0 = Math.max(L0, hl0),
        s1 = Math.min(L1, hl1);
      if (s1 <= s0) continue;
      if (ha0 > a0 + 0.004) board(g, dir, a0, ha0, s0, s1, ww, { c: 0.003, uvOff: 1, wear: 0.4 });
      if (ha1 < a1 - 0.004) board(g, dir, ha1, a1, s0, s1, ww, { c: 0.003, uvOff: 2, wear: 0.4 });
    }
  }
}

/*                                                               */
export function subtractRects(r, holes) {
  const xs = [r[0], r[2]];
  for (const h of holes) {
    if (h[0] > r[0] && h[0] < r[2]) xs.push(h[0]);
    if (h[2] > r[0] && h[2] < r[2]) xs.push(h[2]);
  }
  xs.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i],
      x1 = xs[i + 1];
    if (x1 - x0 < 1e-5) continue;
    const xm = (x0 + x1) / 2;
    let spans = [[r[1], r[3]]];
    for (const h of holes) {
      if (h[0] > xm || h[2] < xm) continue;
      spans = spans.flatMap(([s0, s1]) => {
        if (h[3] <= s0 || h[1] >= s1) return [[s0, s1]];
        const o = [];
        if (h[1] > s0) o.push([s0, h[1]]);
        if (h[3] < s1) o.push([h[3], s1]);
        return o;
      });
    }
    for (const [s0, s1] of spans) {
      const prev = out.find(
        (p) => Math.abs(p[2] - x0) < 1e-6 && Math.abs(p[1] - s0) < 1e-6 && Math.abs(p[3] - s1) < 1e-6,
      );
      if (prev) prev[2] = x1;
      else out.push([x0, s0, x1, s1]);
    }
  }
  return out;
}

//
/* 
                                                                                                          
                   
 */
export function glass(g, u0, v0, u1, v1, w, kind, seed) {
  const m = g.xf;
  //
  const ux = m[0],
    uz = m[2];
  const along = Math.abs(ux) > 0.7 ? ux : uz;
  const W = u1 - u0,
    H = v1 - v0;
  const ua = along > 0 ? 0 : W,
    ub = along > 0 ? W : 0;
  const prevA = g.a2;
  g.m(MAT.GLASS, kind, seed & 255).tint(1, 1, 1);
  g.a2 = [W, H];
  q(g, [u0, v0, w], [u1, v0, w], [u1, v1, w], [u0, v1, w], [0, 0, 1], [ua, 0], [ub, 0], [ub, H], [ua, H], 0);
  g.a2 = prevA;
}

/*                                                                              */
export function reveal(g, u0, v0, u1, v1, w0, w1) {
  const uvf = (p) => [p[0] + p[1], p[2]];
  qh(g, [u0, v0, w0], [u0, v1, w0], [u0, v1, w1], [u0, v0, w1], [1, 0, 0], uvf);
  qh(g, [u1, v0, w0], [u1, v1, w0], [u1, v1, w1], [u1, v0, w1], [-1, 0, 0], uvf);
  qh(g, [u0, v0, w0], [u1, v0, w0], [u1, v0, w1], [u0, v0, w1], [0, 1, 0], uvf);
  qh(g, [u0, v1, w0], [u1, v1, w0], [u1, v1, w1], [u0, v1, w1], [0, -1, 0], uvf);
}

/*                                                                                            */
export function frameRing(g, u0, v0, u1, v1, t, w0, w1, bev = 0.005, tb = t) {
  //
  moulding(g, u0 - t, v0 - tb, u0, v1 + t, w0, w1, bev, 'v');
  moulding(g, u1, v0 - tb, u1 + t, v1 + t, w0, w1, bev, 'v');
  moulding(g, u0, v1, u1, v1 + t, w0, w1, bev, 'u');
  if (tb > 0) moulding(g, u0, v0 - tb, u1, v0, w0, w1, bev, 'u');
}

/* 
                                                                                                     
 */
export function windowUnit(g, u0, v0, u1, v1, o = {}) {
  const depth = o.depth ?? 0.06;
  const trim = o.trim || [0.2, 0.15, 0.1];
  const sash = o.sash || trim;
  const kind = o.kind ?? 0;
  if (g.lod === 2) {
    glass(g, u0, v0, u1, v1, -0.01, kind, o.seed || 1);
    return;
  }
  M.wood(g, shade(trim, 0.8), 2);
  reveal(g, u0, v0, u1, v1, 0.0, -depth);
  //
  const s = o.sashW ?? 0.045;
  const gw = -depth + 0.012;
  M.wood(g, sash, 2);
  if (g.lod === 0) {
    moulding(g, u0, v0, u0 + s, v1, -depth, -depth + 0.03, 0.004, 'v');
    moulding(g, u1 - s, v0, u1, v1, -depth, -depth + 0.03, 0.004, 'v');
    moulding(g, u0 + s, v1 - s, u1 - s, v1, -depth, -depth + 0.03, 0.004, 'u');
    moulding(g, u0 + s, v0, u1 - s, v0 + s * 1.3, -depth, -depth + 0.03, 0.004, 'u');
  }
  const tr = o.transom ?? 0;
  const gu0 = g.lod === 0 ? u0 + s : u0,
    gu1 = g.lod === 0 ? u1 - s : u1;
  const gv0 = g.lod === 0 ? v0 + s * 1.3 : v0,
    gv1 = g.lod === 0 ? v1 - s : v1;
  if (tr > 0) {
    const vt = v1 - (v1 - v0) * tr;
    M.wood(g, sash, 2);
    moulding(g, gu0, vt - 0.025, gu1, vt + 0.025, -depth, -depth + 0.035, 0.004, 'u');
    glass(g, gu0, gv0, gu1, vt - 0.025, gw, kind, o.seed || 1);
    glass(g, gu0, vt + 0.025, gu1, gv1, gw, o.transomKind ?? kind, (o.seed || 1) + 7);
    if (o.mullions && g.lod === 0) {
      M.wood(g, sash, 2);
      for (let i = 1; i < o.mullions; i++) {
        const u = lerp(gu0, gu1, i / o.mullions);
        wbox(g, u - 0.012, vt, u + 0.012, gv1, -depth, -depth + 0.03, 0);
      }
    }
  } else {
    glass(g, gu0, gv0, gu1, gv1, gw, kind, o.seed || 1);
  }
  //
  if (o.casing !== false) {
    M.wood(g, trim, 2);
    const t = o.casingW ?? 0.05;
    frameRing(g, u0, v0, u1, v1, t, 0, 0.018, 0.005, t * 0.8);
    //
    moulding(g, u0 - t - 0.02, v0 - t * 0.8 - 0.035, u1 + t + 0.02, v0 - t * 0.8 + 0.005, 0, 0.045, 0.008, 'u');
    if (o.cap !== false && g.lod === 0)
      moulding(g, u0 - t - 0.015, v1 + t, u1 + t + 0.015, v1 + t + 0.03, 0, 0.035, 0.006, 'u');
  }
}

//
/*                                                    */
export function nut(g, p, n, r = 0.016, square = true) {
  if (g.lod > 0) return;
  g.push(xfAlongY(n, p));
  const k = square ? 4 : 6;
  const h = r * 0.9;
  const base = g.nv;
  const rot = square ? PI / 4 : 0;
  //
  const wr = r * 1.6;
  for (let i = 0; i < k; i++) {
    const a0 = rot + (i / k) * TAU,
      a1 = rot + ((i + 1) / k) * TAU;
    const c0 = Math.cos(a0),
      s0 = Math.sin(a0),
      c1 = Math.cos(a1),
      s1 = Math.sin(a1);
    const am = (a0 + a1) / 2;
    const nn = [Math.cos(am), 0, Math.sin(am)];
    q(
      g,
      [c0 * r, 0, s0 * r],
      [c1 * r, 0, s1 * r],
      [c1 * r, h, s1 * r],
      [c0 * r, h, s0 * r],
      nn,
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      0.8,
    );
  }
  const top = g.nv;
  for (let i = 0; i < k; i++) {
    const a = rot + (i / k) * TAU;
    g.v([Math.cos(a) * r, h, Math.sin(a) * r], [0, 1, 0], 0, 0, 0.8);
  }
  for (let i = 1; i < k - 1; i++) g.tri(top, top + i, top + i + 1);
  //
  const wb = g.nv;
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + (i / 4) * TAU;
    g.v([Math.cos(a) * wr, 0.003, Math.sin(a) * wr], [0, 1, 0], 0, 0, 0.5);
  }
  g.quad(wb, wb + 1, wb + 2, wb + 3);
  void base;
  g.pop();
}

/*                                     */
export function rivet(g, p, n, r = 0.012) {
  if (g.lod > 0) return;
  g.push(xfAlongY(n, p));
  const k = 5,
    h = r * 0.65;
  const base = g.nv;
  for (let i = 0; i < k; i++) {
    const a = (i / k) * TAU,
      c = Math.cos(a),
      s = Math.sin(a);
    g.v([c * r, 0, s * r], [c * 0.8, 0.6, s * 0.8], 0, 0, 0.7);
  }
  const t = g.v([0, h, 0], [0, 1, 0], 0, 0, 0.9);
  for (let i = 0; i < k; i++) g.tri(base + i, base + ((i + 1) % k), t);
  g.pop();
}

export function rivetRow(g, a, b, n, pitch = 0.08, r = 0.011) {
  if (g.lod > 0) return;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const k = Math.max(1, Math.round(L / pitch));
  for (let i = 0; i <= k; i++) rivet(g, lerp3(a, b, i / k), n, r);
}

//
/*                                    */
export function rod(g, a, b, r, segs = 6, caps = false) {
  g.rod(a, b, r, segs, { caps, b: 0, minSeg: 3 });
}

/*                                                                                                 */
export function bar(g, a, b, w, t, up = [0, 0, 1], bev = 0.004) {
  //
  g.beam(a, b, w, t, bev, { up });
}

/*                                                              */
export function grab(g, u0, v0, u1, v1, d = 0.065, r = 0.011, back = 0) {
  if (g.lod === 2) return;
  const a = [u0, v0, -back],
    b = [u1, v1, -back];
  if (g.lod === 1) {
    rod(g, [u0, v0, d], [u1, v1, d], r * 1.2, 4);
    return;
  }
  g.pipe([a, [u0, v0, d], [u1, v1, d], b], r, 0.025, 5);
  //
  for (const p of [a, b]) {
    const horiz = Math.abs(v1 - v0) < Math.abs(u1 - u0);
    if (horiz) wbox(g, p[0] - 0.025, p[1] - 0.02, p[0] + 0.025, p[1] + 0.02, -back, 0.008 - back, 0);
    else wbox(g, p[0] - 0.02, p[1] - 0.025, p[0] + 0.02, p[1] + 0.025, -back, 0.008 - back, 0);
  }
}

/*                                                 */
export function ladderW(g, u, v0, v1, w = 0.46, pitch = 0.42, o = {}) {
  const d = o.d ?? 0.07;
  const n = Math.max(2, Math.round((v1 - v0) / pitch));
  if (o.stiles !== false) {
    for (const s of [-1, 1]) {
      if (g.lod === 2) {
        wbox(g, u + (s * w) / 2 - 0.02, v0, u + (s * w) / 2 + 0.02, v1, d - 0.01, d, 0);
        continue;
      }
      wbox(g, u + (s * w) / 2 - 0.025, v0, u + (s * w) / 2 + 0.025, v1, d - 0.012, d, 0.003, { grain: 1 });
      if (g.lod === 0)
        for (const v of [v0 + 0.05, (v0 + v1) / 2, v1 - 0.05])
          wbox(g, u + (s * w) / 2 - 0.015, v - 0.015, u + (s * w) / 2 + 0.015, v + 0.015, -(o.back ?? 0), d - 0.01, 0);
    }
  }
  if (g.lod === 2) return;
  for (let i = 0; i <= n; i++) {
    const v = v0 + 0.1 + ((v1 - v0 - 0.2) * i) / n;
    if (o.stiles === false) grab(g, u - w / 2, v, u + w / 2, v, d, 0.011);
    else rod(g, [u - w / 2, v, d + 0.005], [u + w / 2, v, d + 0.005], 0.011, g.lod ? 3 : 5);
  }
}

/*                                                */
export function stirrup(g, u, vTop, depth = 0.45, w = 0.4, out = 0.03) {
  if (g.lod === 2) {
    wbox(g, u - w / 2, vTop - depth, u + w / 2, vTop - depth + 0.03, 0, out + 0.02, 0);
    return;
  }
  const t = 0.012;
  for (const s of [-1, 1])
    wbox(g, u + (s * w) / 2 - t / 2, vTop - depth, u + (s * w) / 2 + t / 2, vTop, out - 0.025, out + 0.025, 0.002);
  wbox(g, u - w / 2 - t / 2, vTop - depth, u + w / 2 + t / 2, vTop - depth + t, out - 0.03, out + 0.03, 0.002);
  if (g.lod === 0)
    for (const s of [-1, 1])
      wbox(g, u + (s * w) / 2 - 0.02, vTop - 0.08, u + (s * w) / 2 + 0.02, vTop, -0.005, out, 0.002);
}

/*                                                                            */
export function brakeWheel(g, r = 0.2, spokes = 5) {
  const segs = g.lod === 0 ? 20 : 10;
  const rim = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * TAU;
    rim.push([Math.cos(a) * r, 0, Math.sin(a) * r]);
  }
  g.tube(rim.slice(0, segs), 0.012, g.lod ? 3 : 5, { closed: true });
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * TAU;
    rod(g, [Math.cos(a) * 0.03, -0.02, Math.sin(a) * 0.03], [Math.cos(a) * r, 0, Math.sin(a) * r], 0.009, 4);
  }
  g.cyl(0.035, -0.04, 0.02, 8, { b: 0.005 });
}

/*                                 */
export function ring(g, R, r, segs = 16, tsegs = 5) {
  const pts = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * TAU;
    pts.push([Math.cos(a) * R, 0, Math.sin(a) * R]);
  }
  g.tube(pts, r, tsegs, { closed: true });
}

/*                                                               */
export function chain(g, path, link = 0.07, r = 0.008) {
  if (g.lod > 0) {
    g.tube(path, r * 1.8, 3, { caps: false });
    return;
  }
  //
  const L = [];
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    acc += Math.hypot(...sub(path[i], path[i - 1]));
    L.push(acc);
  }
  const total = acc;
  const n = Math.max(1, Math.floor(total / (link * 0.8)));
  const at = (s) => {
    let i = 0;
    while (i < L.length - 1 && L[i] < s) i++;
    const s0 = i ? L[i - 1] : 0;
    return lerp3(path[i], path[i + 1], (s - s0) / Math.max(1e-6, L[i] - s0));
  };
  for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) * total) / n;
    const p = at(s),
      t = norm(sub(at(Math.min(total, s + 0.01)), at(Math.max(0, s - 0.01))));
    let side = norm(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    if (i % 2) side = cross(t, side);
    const pts = [];
    const k = 6;
    for (let j = 0; j < k; j++) {
      const a = (j / k) * TAU;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      pts.push(add(p, add(mul(t, ca * link * 0.5 + Math.sign(ca) * link * 0.12), mul(side, sa * link * 0.28))));
    }
    g.tube(pts, r, 3, { closed: true, minSeg: 3 });
  }
}

//
/*                                                    */
export function sideDecal(decals, side, x, y, w, h, hw, key, col, gold = false, off = 0.004) {
  if (!decals) return;
  decals.g.m(0, gold ? 1 : 0);
  decals.side(side, x, y, w, h, hw, key, col, off);
  decals.g.m(0, 0);
}
export function endDecal(decals, dir, x, y, z, w, h, key, col, gold = false, off = 0.004) {
  if (!decals) return;
  decals.g.m(0, gold ? 1 : 0);
  decals.end(dir, x, y, z, w, h, key, col, off);
  decals.g.m(0, 0);
}
/*                                                                                                                         */
export function cylDecal(decals, side, x, cy, R, a, w, h, key, col) {
  if (!decals) return;
  const r = decalUV(decals.atlas, key);
  if (!h) h = w / r.aspect;
  const g = decals.g;
  g.m(0, 0);
  g.col[0] = col[0] * 255;
  g.col[1] = col[1] * 255;
  g.col[2] = col[2] * 255;
  const n = 8;
  const dir = side > 0 ? 1 : -1;
  const base = g.nv;
  for (let j = 0; j <= n; j++) {
    const t = j / n;
    const ang = a + ((t - 0.5) * h) / R;
    const y = cy + Math.sin(ang) * (R + 0.005),
      z = side * Math.cos(ang) * (R + 0.005);
    const nn = [0, Math.sin(ang), side * Math.cos(ang)];
    for (let i = 0; i <= 1; i++) {
      const xx = x + dir * (i - 0.5) * w;
      g.v([xx, y, z], nn, lerp(r.u0, r.u1, i), lerp(r.v1, r.v0, t));
    }
  }
  for (let j = 0; j < n; j++) {
    const k = base + j * 2;
    g.quad(k, k + 1, k + 3, k + 2);
  }
}

export {
  xfT,
  xfRX,
  xfRY,
  xfRZ,
  xfMul,
  xfBasis,
  xfAlongY,
  xfAlongX,
  xfPoint,
  add,
  sub,
  mul,
  norm,
  cross,
  dot,
  lerp,
  lerp3,
  madd,
  MAT,
};
