import {
  T,
  RY,
  RX,
  chain,
  sub,
  dot,
  cross,
  len,
  norm,
  clamp,
  lerp,
  smooth,
  noise2,
  fbm2,
  scale3,
  mix3,
  hash1,
} from '../core/geo.js';
import { TAU, rngFor, tint, vlerp, mat, face, faceAuto, beam, torus, stone, stoneCol } from './jetty-timber.js';
import { fin, localG } from './props-util.js';

const TURF = 'stone',
  TURFK = 1.15;
const dim = (v, d, lo, hi) => clamp(fin(v, d) > 0 ? fin(v, d) : d, lo, hi);

function cellarFacing(spec, ctx, w, d, G) {
  const dirs = { '+z': 0, '+x': 1, '-z': 2, '-x': 3 };
  if (spec.front in dirs) return dirs[spec.front];
  let best = null;
  for (const k of ['v4', 'v2', 'v3', 'v1']) {
    const v = ctx.views && ctx.views[k];
    if (!v) continue;
    const to = sub([0, 1, 0], v.pos),
      dist = len(to),
      fw = norm(sub(v.target, v.pos));
    if (dist > 400 || dot(norm(to), fw) < Math.cos(Math.min(1.2, ((v.fovY || 40) * Math.PI) / 180))) continue;
    if (!best || dist < best.dist) best = { dist, p: v.pos };
  }
  let dx, dz;
  if (best) {
    dx = best.p[0];
    dz = best.p[2];
  } else {
    dx = G(-w, 0) - G(w, 0);
    dz = G(0, -d) - G(0, d);
    if (Math.hypot(dx, dz) < 0.15) return 0;
  }
  if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? 1 : 3;
  return dz > 0 ? 0 : 2;
}

function block(g, Q, z, depth, R, o = {}) {
  const cx = (Q[0][0] + Q[1][0] + Q[2][0] + Q[3][0]) / 4,
    cy = (Q[0][1] + Q[1][1] + Q[2][1] + Q[3][1]) / 4;
  const size = Math.min(
    Math.hypot(Q[1][0] - Q[0][0], Q[1][1] - Q[0][1]),
    Math.hypot(Q[3][0] - Q[0][0], Q[3][1] - Q[0][1]),
  );
  const rough = o.rough ?? 1,
    ao0 = g.ao,
    lod = g.lod;
  const out = [];
  for (let i = 0; i < 4; i++) {
    const p = Q[i],
      a = Q[(i + 3) % 4],
      b = Q[(i + 1) % 4];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1,
      lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const big = R() < 0.3 ? R.range(0.07, 0.14) : R.range(0.02, 0.06);
    const ca = Math.min(0.4, (big * rough * R.range(0.6, 1.3)) / la),
      cb = Math.min(0.4, (big * rough * R.range(0.6, 1.3)) / lb);
    out.push([lerp(p[0], a[0], ca), lerp(p[1], a[1], ca)], [lerp(p[0], b[0], cb), lerp(p[1], b[1], cb)]);
    if (!lod) {
      const f = R.range(0.35, 0.65),
        m = [lerp(p[0], b[0], f), lerp(p[1], b[1], f)],
        k = R.range(-0.01, 0.03) * rough;
      out.push([m[0] - ((b[1] - p[1]) / lb) * k, m[1] + ((b[0] - p[0]) / lb) * k]);
    }
  }
  const n = out.length,
    tx = R.jit(0.16) * rough,
    ty = R.jit(0.14) * rough,
    bev = Math.min(0.045, size * 0.14) * R.range(0.7, 1.4);
  const zf = (x, y) => z + (x - cx) * tx + (y - cy) * ty;
  const ins = (p, d) => {
    const l = Math.hypot(cx - p[0], cy - p[1]) || 1;
    return [p[0] + ((cx - p[0]) / l) * d, p[1] + ((cy - p[1]) / l) * d];
  };
  const back = out.map((p) => [p[0], p[1], z - depth]);
  const rim = out.map((p) => [p[0], p[1], zf(p[0], p[1]) - bev * R.range(0.7, 1.5)]);
  const fr = out.map((p) => {
    const q = ins(p, bev * R.range(0.6, 1.6));
    return [q[0], q[1], zf(q[0], q[1]) + R.jit(0.006)];
  });
  const sd = R() * 30,
    uv = (P) => P.map((p) => [p[0] + sd, p[1] + p[2]]);
  const quad = (P, o2) => faceAuto(g, P, o2, uv(P));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      mx = (out[i][0] + out[j][0]) / 2 - cx,
      my = (out[i][1] + out[j][1]) / 2 - cy;
    if (depth > 0) {
      g.ao = ao0 * 0.6;
      quad([back[i], back[j], rim[j], rim[i]], [mx, my, 0]);
    }
    g.ao = ao0 * 0.9;
    quad([rim[i], rim[j], fr[j], fr[i]], [mx, my, Math.hypot(mx, my)]);
  }
  g.ao = ao0;
  const c1 = [cx + R.jit(0.25) * size, cy + R.jit(0.2) * size];
  c1.push(zf(c1[0], c1[1]) + R.range(0.01, 0.05) * rough * Math.min(1.5, size / 0.3));
  const nf = norm([-tx, -ty, 1]);
  for (let i = 0; i < n; i++) {
    const P = [fr[i], fr[(i + 1) % n], c1];
    let f = norm(cross(sub(P[1], P[0]), sub(P[2], P[0])));
    if (f[2] < 0) f = f.map((v) => -v);
    face(g, P, norm(vlerp(nf, f, 0.5)), uv(P));
  }
}

export function cellar(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod;
  const W0 = dim(spec.w, 5, 3, 9),
    D0 = dim(spec.d, 4.5, 3, 9),
    Ht = dim(spec.h, 2.2, 1.6, 3.5);
  const q = cellarFacing(spec, ctx, W0 / 2, D0 / 2, G),
    yaw = (q * Math.PI) / 2;
  const W = q % 2 ? D0 : W0,
    D = q % 2 ? W0 : D0;
  const g2 = localG(G, 0, 0, yaw);
  g.push(RY(yaw));
  const sc = clamp(Math.min(W / 5, Ht / 2.2) * 0.5 + W / 10, 0.65, 1.3);
  const zf = D / 2 - 0.4 * sc;
  const fw = Math.min(W * 0.45, 2.4),
    depth = D * 0.78,
    back = zf - depth;
  const wingL = 0.8 * sc,
    wingR = 1.0 * sc;
  const yb = (g2(-0.8, zf + 0.4) + g2(-0.2, zf + 0.4) + g2(0.4, zf + 0.4)) / 3;
  const ridge = yb + Ht * 0.92,
    eave = yb + Ht * lerp(0.62, 0.56, smooth(1.7, 2.2, Ht));
  const topAt = (x) => ridge - 0.12 - (ridge - eave) * Math.pow(Math.min(1.2, Math.abs(x) / fw), 1.6);
  const lh = 0.3 * Math.min(1, sc + 0.1);
  const dw = clamp(0.43 * sc, 0.34, 0.5),
    dx = -Math.min(0.3 * fw, Math.max(0, fw - dw - 0.6)) * lerp(0.6, 1, smooth(0.75, 1, sc));
  const dl = dx - dw,
    dr = dx + dw;
  const lo2 = 0.3 * sc,
    dh = Math.min(1.45, Ht * 0.62, topAt(dl - lo2) - yb - lh - 0.02),
    dt = yb + dh;
  const sd = R() * 50;
  const roofed = spec.roof !== 'turf';
  const wingAt = (x) => {
    const s = x < 0 ? -1 : 1,
      wl = s < 0 ? wingL : wingR,
      f = clamp((Math.abs(x) - fw) / wl);
    return lerp(topAt(fw) - 0.02, Math.min(topAt(fw) - 0.3, g2(s * (fw + wl), zf) + 0.3), Math.pow(f, 1.3));
  };
  let dry = 0,
    nd = 0;
  if (ctx.cover)
    for (const [x, z] of [
      [0, 0],
      [4, 0],
      [-4, 0],
      [0, 4],
      [0, -4],
    ]) {
      const c = ctx.cover(x, z) || {};
      if (isFinite(c.dry)) {
        dry += c.dry;
        nd++;
      }
    }
  dry = nd ? clamp(dry / nd) : 0.7;
  const turf = (x, z, k = 1) => {
    const n = fbm2(x * 0.9 + sd, z * 0.9, 3),
      t = clamp(0.45 + (noise2(x * 5.3 + sd, z * 5.3) - 0.5) * 0.9 + (n - 0.5) * 0.6);
    const green = mix3([0.05, 0.065, 0.015], [0.17, 0.21, 0.045], t),
      straw = mix3([0.11, 0.09, 0.035], [0.36, 0.3, 0.13], t);
    return scale3(mix3(green, straw, clamp(dry * 0.8 + (n - 0.5) * 1.2)), k);
  };
  const cy_ = Math.cos(yaw),
    sy_ = Math.sin(yaw);
  const rockAt = (x, z) => {
    const c = ctx.cover ? ctx.cover(x * cy_ + z * sy_, -x * sy_ + z * cy_) || {} : {};
    return clamp(fin(c.rock, 0));
  };
  const reach = 2.3 * sc;
  const rL = reach * 0.95 * (1 - 0.3 * rockAt(-fw - 1.5, (zf + back) / 2)),
    rR = reach * 1.1 * (1 - 0.3 * rockAt(fw + 1.5, (zf + back) / 2)),
    rB = (reach + 0.6 * sc) * (1 - 0.3 * rockAt(0, back - 1.5));
  const bankTop = (x) => topAt(clamp(x, -fw, fw)) + 0.08;
  const mh = (x, z) => {
    const gy = g2(x, z),
      ox = Math.max(0, Math.abs(x) - fw + 0.1),
      oz = Math.max(0, back + 0.05 - z),
      fz = Math.max(0, z - (zf - 1.3 * sc));
    const r = Math.hypot(ox / (x > 0 ? rR : rL), oz / rB, fz / (1.2 * sc + ox * 0.25));
    const top = Math.max(0.2, lerp(topAt(fw) - 0.15, bankTop(x), smooth(back + 0.8, back, z)) - gy);
    const rr = r * (0.85 + 0.3 * fbm2(x * 0.5 + sd, z * 0.5, 2));
    const f = Math.max(0, 1 - rr);
    const h = top * f * f * (3 - 2 * f) + (fbm2(x * 1.6, z * 1.6 + sd, 2) - 0.5) * 0.25 * f * (1 - f) * 3;
    return gy + clamp(h, 0, top + 0.05) - 0.15 * smooth(0.6, 1.0, Math.max(rr, r));
  };
  const ex = fw + Math.max(rL, rR) * 1.15 + 0.2,
    z0 = zf + 0.6,
    z1 = back - rB * 1.15 - 0.2;
  const turfMat = () => mat(g, TURF, [0.15, 0.13, 0.07], { rough: 1, seed: 0.3, age: 0 });
  turfMat();
  const patch = (xa, xb, za, zb, n, m) => {
    const base = g.nv,
      i0 = g.ni,
      W1 = n + 1,
      Y = [],
      U = [],
      V = [];
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) Y.push(mh(lerp(xa, xb, i / n), lerp(za, zb, j / m)));
    const sx = (xb - xa) / n,
      sz = (zb - za) / m;
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const k = j * W1 + i,
          x = xa + i * sx,
          z = za + j * sz,
          y = Y[k];
        U[k] = i ? U[k - 1] + Math.hypot(sx, y - Y[k - 1]) : xa;
        V[k] = j ? V[k - W1] - Math.hypot(sz, y - Y[k - W1]) : za;
        g.col = turf(x, z, 0.9 * TURFK);
        g.ao = 0.92 + 0.08 * smooth(0, 0.6, y - g2(x, z));
        g.vert(x, y, z, 0, 1, 0, U[k] * 0.8 + V[k] * 0.6, V[k] * 0.8 - U[k] * 0.6);
      }
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        const a = base + j * (n + 1) + i;
        g.quadI(a, a + 1, a + n + 2, a + n + 1);
      }
    g.smoothNormals(base, g.nv, i0, g.ni);
  };
  {
    const k = lod === 0 ? 6 : lod === 1 ? 2 : 0.9,
      n = (v) => Math.max(2, Math.round(v * k));
    const i = fw - 0.05,
      a = ex - i,
      b = z0 - back,
      c = back - z1;
    patch(-ex, -i, z0, back, n(a), n(b));
    patch(i, ex, z0, back, n(a), n(b));
    patch(-ex, -i, back, z1, n(a), n(c));
    patch(-i, i, back, z1, n(2 * i), n(c));
    patch(i, ex, back, z1, n(a), n(c));
  }
  const stoneC = [0.35, 0.325, 0.29];
  let ybot = yb;
  for (const x of [-fw - wingL, -fw, 0, fw, fw + wingR]) for (const z of [zf, back]) ybot = Math.min(ybot, g2(x, z));
  ybot -= 0.4;
  const zb = lod === 2 ? zf + 0.1 : zf - 0.08;
  const outline = (xa, xb, y0, top = topAt, n = 5) => {
    const P = [
      [xa, y0],
      [xb, y0],
    ];
    for (let i = 0; i <= n; i++) {
      const x = lerp(xb, xa, i / n);
      P.push([x, top(x)]);
    }
    return P;
  };
  const wallPoly = (P, z = zb, s = 1) =>
    face(
      g,
      P.map((p) => [p[0], p[1], z]),
      [0, 0, s],
      P.map((p) => [p[0], p[1]]),
    );
  const Rs = rngFor(C.seed, 8);
  const pick = () => {
    const t = Rs();
    return scale3(
      t < 0.45 ? stoneC : t < 0.7 ? [0.43, 0.375, 0.335] : t < 0.9 ? [0.34, 0.335, 0.325] : [0.48, 0.46, 0.43],
      Rs.range(0.85, 1.12),
    );
  };
  if (lod === 2) mat(g, 'stone', scale3(stoneC, 0.95), { age: 0.2, seed: 0.4 });
  else mat(g, 'stone', scale3(stoneC, 0.55), { age: 0.3, seed: 0.4, ao: 0.7 });
  wallPoly(outline(-fw, dl, ybot));
  wallPoly(outline(dr, fw, ybot));
  wallPoly(outline(dl, dr, dt, topAt, 2));
  wallPoly(outline(-fw - wingL, -fw, ybot, wingAt, 2));
  wallPoly(outline(fw, fw + wingR, ybot, wingAt, 2));
  {
    const st = g.state();
    if (lod < 2) mat(g, 'stone', scale3(stoneC, 0.6), { age: 0.5, seed: 0.3, ao: 0.8 });
    wallPoly(
      outline(-fw, fw, ybot, (x) => topAt(x) + 0.1, 8),
      back,
      -1,
    );
    for (const s of [-1, 1]) {
      const xw = s * (fw - 0.06);
      const P = [
        [xw, ybot, zb],
        [xw, ybot, back],
        [xw, topAt(fw) + 0.1, back],
        [xw, topAt(fw) + 0.1, zb],
      ];
      face(
        g,
        P,
        [s, 0, 0],
        P.map((p) => [p[2], p[1]]),
      );
    }
    g.restore(st);
  }
  for (let i = 0; i < 8; i++) {
    const a = lerp(-fw, fw, i / 8),
      b = lerp(-fw, fw, (i + 1) / 8);
    wallPoly(
      [
        [a, topAt(a) - 0.2],
        [b, topAt(b) - 0.2],
        [b, topAt(b) + 0.1],
        [a, topAt(a) + 0.1],
      ],
      zb - 0.01,
    );
  }
  const wd0 = 1.1 * sc;
  for (const s of [-1, 1]) {
    const a = s * fw,
      b = s * (fw + (s < 0 ? wingL : wingR));
    faceAuto(
      g,
      [
        [a, wingAt(a) - 0.05, zb],
        [b, wingAt(b) - 0.05, zb],
        [b, wingAt(b) - 0.05, zf - wd0],
        [a, wingAt(a) - 0.05, zf - wd0],
      ],
      [0, 1, 0],
    );
  }
  const rec = lod === 2 ? 0.25 : 0.5;
  mat(g, 'stone', scale3(stoneC, lod ? 0.3 : 0.5), { age: 0.3, ao: 0.4 });
  const zr = lod === 2 ? zb : zf + 0.02;
  face(
    g,
    [
      [dl, ybot, zr],
      [dl, ybot, zf - rec],
      [dl, dt, zf - rec],
      [dl, dt, zr],
    ],
    [1, 0, 0],
  );
  face(
    g,
    [
      [dr, ybot, zr],
      [dr, ybot, zf - rec],
      [dr, dt, zf - rec],
      [dr, dt, zr],
    ],
    [-1, 0, 0],
  );
  face(
    g,
    [
      [dl, dt, zr],
      [dr, dt, zr],
      [dr, dt, zf - rec],
      [dl, dt, zf - rec],
    ],
    [0, -1, 0],
  );
  if (lod) {
    mat(g, 'dark', [0.008, 0.007, 0.006]);
    face(
      g,
      [
        [dl, ybot, zf - rec],
        [dr, ybot, zf - rec],
        [dr, dt, zf - rec],
        [dl, dt, zf - rec],
      ],
      [0, 0, 1],
    );
  } else {
    const nd2 = 5,
      z = zf - rec + 0.03;
    for (let i = 0; i < nd2; i++) {
      mat(g, 'wood', tint([0.03, 0.025, 0.02], R.range(0.8, 1.2)), { age: 0.1, param: 1, seed: R(), ao: 0.3 });
      const x = lerp(dl, dr, (i + 0.5) / nd2);
      beam(g, [x, yb - 0.15, z], [x, dt, z + R.jit(0.004)], (2 * dw) / nd2 - 0.006, 0.04, [0, 0, 1], {
        bev: 0.005,
        caps: 0,
        bottom: false,
      });
    }
    for (const y of [yb + 0.25, dt - 0.25])
      beam(g, [dl + 0.03, y, z + 0.03], [dr - 0.03, y, z + 0.03], 0.11, 0.025, [0, 0, 1], {
        bev: 0.005,
        bottom: false,
      });
    beam(g, [dl + 0.1, yb + 0.31, z + 0.03], [dr - 0.1, dt - 0.31, z + 0.03], 0.1, 0.022, [0, 0, 1], {
      bev: 0.004,
      bottom: false,
      caps: 0,
    });
    mat(g, 'iron', [0.04, 0.04, 0.04], { age: 0.7 });
    for (const y of [yb + 0.25, dt - 0.25])
      g.bx(dl, y - 0.02, z + 0.042, dl + dw * 1.15, y + 0.02, z + 0.05, { skip: 'z' });
    g.push(chain(T(dr - 0.12, yb + dh * 0.55, z + 0.05), RX(Math.PI / 2)));
    torus(g, 0.04, 0.007, 8, 4);
    g.pop();
  }
  if (lod < 2) {
    mat(g, 'stone', scale3(stoneC, 0.7), { age: 0.4 });
    g.bx(dl - 0.1, ybot, zf - rec, dr + 0.1, yb + 0.02, zf + 0.35, { skip: 'yz' });
  }
  const L = rngFor(C.seed, 12),
    blocks = [];
  const lay = (xa, xb, ya, top, o = {}) => {
    let y = ya,
      row = 0,
      bed = () => 0;
    const ymax = Math.max(top(xa), top(xb), top((xa + xb) / 2));
    while (y < ymax - 0.08 && row < 14) {
      let ch = (row === 0 ? L.range(0.4, 0.55) : L.range(0.22, 0.42)) * (0.4 + 0.6 * sc);
      if (ymax - (y + ch) < 0.16) ch = ymax - y + 0.1;
      const ph = L() * 9,
        amp = L.range(0.03, 0.08),
        y1 = y + ch,
        nxt = (x) => y1 + (noise2(x * 1.3 + ph, row) - 0.5) * 2 * amp;
      const cur = row ? bed : () => ya;
      const xs = [xa];
      let x = xa;
      while (x < xb - 0.01) {
        let l = ch * (L() < 0.25 ? L.range(0.8, 1.2) : L.range(1.3, 2.5));
        if (o.jambR && x === xa) l = (row % 2 ? 0.4 : 0.75) * L.range(0.9, 1.2);
        if (xb - (x + l) < 0.25) l = xb - x;
        x += l;
        xs.push(x);
      }
      const sk = xs.map((_, i) => (i && i < xs.length - 1 ? L.jit(0.07) : 0));
      for (let i = 0; i < xs.length - 1; i++) {
        const a = xs[i],
          b = xs[i + 1],
          a1 = a + sk[i],
          b1 = b + sk[i + 1];
        const b0 = cur(a),
          b1y = cur(b),
          t0 = Math.min(nxt(a1), top(a1)),
          t1 = Math.min(nxt(b1), top(b1));
        if (Math.max(t0 - b0, t1 - b1y) < 0.08) continue;
        const Q = [
          [a - 0.005, b0 - 0.005],
          [b + 0.005, b1y - 0.005],
          [b1 + 0.005, Math.max(b1y + 0.06, t1) + 0.005],
          [a1 - 0.005, Math.max(b0 + 0.06, t0) + 0.005],
        ];
        const z = zf + L.range(-0.04, 0.07) + (o.z || 0),
          s = L() * 1e6;
        if (ch > 0.36 && b - a < 0.6 && L() < 0.5 && t0 - b0 > 0.3 && t1 - b1y > 0.3) {
          const m0 = [lerp(Q[0][0], Q[3][0], 0.5), lerp(Q[0][1], Q[3][1], 0.5)],
            m1 = [lerp(Q[1][0], Q[2][0], 0.45), lerp(Q[1][1], Q[2][1], 0.45)];
          blocks.push(
            { Q: [Q[0], Q[1], m1, m0], z, d: o.d || 0.2, s },
            { Q: [m0, m1, Q[2], Q[3]], z: z + 0.03, d: o.d || 0.2, s: s + 5 },
          );
        } else blocks.push({ Q, z, d: o.d || 0.2, s });
      }
      bed = nxt;
      y = y1;
      row++;
    }
  };
  const y00 = Math.min(yb, g2(-fw, zf), g2(fw, zf)) - 0.25;
  lay(-fw, dl, y00, topAt);
  lay(dr, fw, y00, topAt, { jambR: true });
  blocks.push({
    Q: [
      [dl - lo2, dt],
      [dr + lo2, dt],
      [dr + lo2 - 0.02, dt + lh],
      [dl - lo2 + 0.04, Math.min(dt + lh + 0.03, topAt(dl - lo2))],
    ],
    z: zf + 0.1,
    d: 0.5,
    s: 77,
    rough: 0.7,
  });
  lay(dl, dr, dt + lh, topAt);
  lay(-fw - wingL, -fw, Math.min(y00, g2(-fw - wingL, zf) - 0.2), wingAt, { z: -0.08, d: wd0 });
  lay(fw, fw + wingR, Math.min(y00, g2(fw + wingR, zf) - 0.2), wingAt, { z: -0.08, d: wd0 });
  if (lod < 2)
    for (const b of blocks) {
      const Rb = rngFor(b.s, 3);
      const low = 1 - smooth(yb, yb + 0.5, b.Q[2][1]);
      const t = Rb();
      const c = scale3(
        t < 0.4 ? stoneC : t < 0.62 ? [0.37, 0.315, 0.275] : t < 0.82 ? [0.27, 0.265, 0.255] : [0.43, 0.41, 0.38],
        Rb.range(0.85, 1.15) * (1 - 0.15 * low),
      );
      mat(g, 'stone', c, { age: 0.25 + 0.3 * low + Rb() * 0.2, seed: Rb() });
      block(g, b.Q, b.z, b.d, Rb, { rough: b.rough });
    }
  else
    for (const b of blocks) {
      const Rb = rngFor(b.s, 3);
      if (Rb() < 0.6) continue;
      mat(g, 'stone', scale3(stoneC, Rb.range(0.7, 1.15)), { age: 0.2, seed: Rb() });
      face(
        g,
        b.Q.map((p) => [p[0], p[1], zb + 0.02]),
        [0, 0, 1],
      );
    }
  if (lod === 0)
    for (const s of [-1, 1]) {
      g.push(chain(T(s * fw, 0, s > 0 ? zf : back), RY((s * Math.PI) / 2)));
      for (let y = topAt(fw); y > ybot + 0.3; y -= 0.36)
        for (let u = 0; u < depth - 0.1;) {
          const l = Math.min(Rs.range(0.5, 0.9), depth - u),
            c = u + l / 2;
          u += l;
          const zz = s > 0 ? zf - c : back + c;
          if (y < mh(s * (fw + 0.1), zz) - 0.05 || l < 0.15) continue;
          mat(g, 'stone', pick(), { age: 0.4, seed: Rs() });
          block(
            g,
            [
              [c - l / 2, y - 0.36],
              [c + l / 2, y - 0.36],
              [c + l / 2, y],
              [c - l / 2, y],
            ],
            Rs() * 0.04,
            0.15,
            Rs,
          );
        }
      g.pop();
    }
  const Rk = rngFor(C.seed, 14);
  for (let i = 0; i < 7; i++) {
    const s = i % 2 ? 1 : -1,
      x = s * (fw + Rk.range(0.6, 2.0) * sc),
      z = lerp(zf - 0.3, back - 1, Rk()),
      k0 = Rk.range(0.25, 0.45),
      k = k0 * sc,
      c = stoneCol(Rk, 1.3),
      sdd = Rk() * 1e6,
      sd2 = Rk();
    if (lod === 2 || (lod === 1 && k0 < 0.33)) continue;
    mat(g, 'stone', c, { age: 0.6, seed: sd2 });
    stone(g, [x, mh(x, z) - k * 0.25, z], [k * 1.3, k * 0.75, k], rngFor(sdd, 1), { boxy: 0.7, ns: 9, nt: 5 });
  }
  const ov = 0.08,
    za = zf + 0.16,
    zc = back - 0.1;
  if (roofed) {
    const capY = (x) => topAt(x) + 0.17;
    const n = lod === 0 ? 12 : lod === 1 ? 6 : 4,
      xe = fw + ov;
    const rc = [0.27, 0.245, 0.205],
      edge = [0.42, 0.395, 0.36];
    if (lod === 0) {
      const Rr = rngFor(C.seed, 11),
        nb = Math.round((za - zc) / 0.2);
      for (let i = 0; i < nb; i++)
        for (const s of [-1, 1]) {
          const z = lerp(za, zc, (i + 0.5) / nb),
            w = (za - zc) / nb,
            lift = Rr.jit(0.004) + (i % 2) * 0.012,
            ext = Rr.jit(0.03);
          const c = tint(rc, Rr.range(0.82, 1.15), Rr.jit(0.05));
          mat(g, 'wood', c, { age: Rr.range(0.7, 0.95), seed: Rr() });
          const p = (f) => {
            const x = s * lerp(0.02, xe + ext, f);
            return [x, capY(x) - 0.02 + lift, z];
          };
          beam(g, p(0), p(1), w + 0.03, 0.04, [0, 1, 0], {
            n: 6,
            path: p,
            bev: 0,
            caps: 2,
            sideAO: 0.5,
            bottom: false,
            fn: (f) => {
              g.col = scale3(c, lerp(1.05, 0.82, f * f));
            },
          });
        }
      mat(g, 'wood', scale3(rc, 0.95), { age: 0.9, seed: 0.2 });
      beam(g, [0, capY(0) + 0.005, za + 0.02], [0, capY(0) + 0.005, zc], 0.22, 0.035, [0, 1, 0], { bev: 0.008 });
    }
    const off = lod ? 0.02 : -0.035,
      th = 0.1;
    for (let i = 0; i < n; i++) {
      const a = lerp(-xe, xe, i / n),
        b = lerp(-xe, xe, (i + 1) / n),
        ya = capY(a) + off,
        yb2 = capY(b) + off;
      mat(g, 'wood', lod ? tint(rc, 0.95 + 0.1 * hash1(i, 3)) : scale3(rc, 0.5), {
        age: 0.85,
        seed: 0.5 + i * 0.07,
        ao: lod ? 1 : 0.6,
      });
      faceAuto(
        g,
        [
          [a, ya, za],
          [b, yb2, za],
          [b, yb2, zc],
          [a, ya, zc],
        ],
        [0, 1, 0],
        [
          [a, za],
          [b, za],
          [b, zc],
          [a, zc],
        ],
      );
      mat(g, 'wood', edge, { age: 0.6, seed: 0.33 });
      const e = lod ? 0 : 0.01;
      face(
        g,
        [
          [a, ya - th, za + e],
          [b, yb2 - th, za + e],
          [b, yb2 - off + 0.01, za + e],
          [a, ya - off + 0.01, za + e],
        ],
        [0, 0, 1],
        [
          [a, 0],
          [b, 0],
          [b, 0.1],
          [a, 0.1],
        ],
      );
      g.col = scale3(rc, 0.8);
      face(
        g,
        [
          [a, ya - th, zc],
          [b, yb2 - th, zc],
          [b, yb2 - off, zc],
          [a, ya - off, zc],
        ],
        [0, 0, -1],
        [
          [a, 0],
          [b, 0],
          [b, 0.1],
          [a, 0.1],
        ],
      );
      face(
        g,
        [
          [a, ya - th, za],
          [b, yb2 - th, za],
          [b, yb2 - th, zc],
          [a, ya - th, zc],
        ],
        [0, -1, 0],
        [
          [a, za],
          [b, za],
          [b, zc],
          [a, zc],
        ],
      );
    }
    for (const s of [-1, 1]) {
      const y = capY(xe);
      face(
        g,
        [
          [s * xe, y - th, za],
          [s * xe, y - th, zc],
          [s * xe, y, zc],
          [s * xe, y, za],
        ],
        [s, 0, 0],
        [
          [za, 0],
          [zc, 0],
          [zc, th],
          [za, th],
        ],
      );
    }
  } else {
    turfMat();
    g.surf(
      lod ? 6 : 16,
      lod ? 4 : 12,
      (s, t, o) => {
        const x = lerp(-fw - 0.6, fw + 0.6, s),
          z = lerp(zf + 0.12, back - 0.8, t);
        o[0] = x;
        o[2] = z;
        const e = Math.max(smooth(fw, fw + 0.6, Math.abs(x)), smooth(back, back - 0.8, z));
        o[1] = lerp(topAt(clamp(x, -fw, fw)) + 0.22 + (noise2(x * 2, z * 2) - 0.5) * 0.12, mh(x, z) - 0.05, e);
        g.col = turf(x, z, 0.9 * TURFK);
      },
      { uvS: 2 * fw + 1.2, uvT: za - back + 0.8 },
    );
  }
  if (lod < 2) {
    const Rt = rngFor(C.seed, 9);
    mat(g, 'leaf', [0.15, 0.15, 0.06], { rough: 0.9 });
    const N = Math.round((lod ? 140 : 800) * sc * sc),
      wd = lod ? 0.05 : 0.025;
    for (let i = 0; i < N; i++) {
      const foot = i % 4 === 0;
      const x = foot ? Rt.range(-fw - wingL, fw + wingR) : Rt.jit(ex * 0.92),
        z = foot ? zf + Rt.range(0.05, 0.3) : lerp(zf + 0.2, z1 + 0.5, Rt());
      if (
        foot
          ? (x > dl - 0.15 && x < dr + 0.15) || noise2(x * 1.7 + sd, 3) < 0.5
          : Math.abs(x) < fw + 0.2 && z > back - 0.15
      )
        continue;
      const y = foot ? g2(x, z) : mh(x, z);
      if (!foot && y < g2(x, z) + 0.06) continue;
      g.col = turf(x, z, 1.2);
      g.seed = Rt();
      for (let k = 0; k < (lod ? 2 : 3); k++) {
        const a = Rt() * TAU,
          h = Rt.range(0.1, foot ? 0.32 : 0.24),
          c = Math.cos(a),
          s = Math.sin(a);
        const P = [
          [x - s * wd, y - 0.03, z + c * wd],
          [x + s * wd, y - 0.03, z - c * wd],
          [x + c * h * 0.5, y + h, z + s * h * 0.5],
        ];
        const up = cross(sub(P[1], P[0]), sub(P[2], P[0]))[1] >= 0;
        const b = g.nv;
        for (const p of P) g.vert(p[0], p[1], p[2], 0, 1, 0);
        for (const p of P) g.vert(p[0], p[1], p[2], 0, -1, 0);
        if (up) {
          g.tri(b, b + 1, b + 2);
          g.tri(b + 3, b + 5, b + 4);
        } else {
          g.tri(b, b + 2, b + 1);
          g.tri(b + 3, b + 4, b + 5);
        }
      }
    }
  }
  g.anchor('door', [dx, yb, zf + 0.4], [0, 0, 1]);
  g.pop();
  return { lodDist: [50, 180] };
}
