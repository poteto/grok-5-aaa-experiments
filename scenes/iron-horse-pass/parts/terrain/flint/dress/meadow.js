//
//
import { clamp, mix, ss, norm, cross, dot, mix3, mul3, add, sub, perp, bez, rng } from './util.js';

//
export const LEDGE = [
  [0.085, 0.095, 0.055],
  [0.07, 0.09, 0.045],
  [0.055, 0.085, 0.04],
  [0.08, 0.095, 0.05],
  [0.07, 0.07, 0.055],
  [0.12, 0.12, 0.08],
];

//
//
export const LIGHT = { gain: 2.0, sun: 0.95, tint: [1.0, 0.86, 0.62] };

//
export async function loadMeadow() {
  const [F, S, R, M] = await Promise.all([
    import('../../floorshade.js'),
    import('../../../cover/shapes.js'),
    import('../../../cover/render.js'),
    import('../../../../lib/materials/index.js').catch(() => null),
  ]);
  const crowns = [],
    H = S.KINDS[S.K.hummock];
  for (let v = 0; v < Math.min(4, H.nv); v++) crowns.push(...crownsOf(H.make(100 + H.i * 10 + v, 1)));
  return { pal: R.palettes(M), look: F.LOOK, crowns };
}

//
function crownsOf(m) {
  const V = m.v,
    I = m.i,
    groups = new Map();
  for (let t = m.rug || 0; t < I.length; t += 3) {
    const a = I[t];
    if (V[a * 12 + 11] >= 7) continue;
    const cx = m.r[a * 3],
      cz = m.r[a * 3 + 1],
      key = cx.toFixed(3) + ',' + cz.toFixed(3);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { cx, cz, map: new Map(), src: [], idx: [] }));
    for (let k = 0; k < 3; k++) {
      const i = I[t + k];
      let j = g.map.get(i);
      if (j === undefined) {
        j = g.src.length;
        g.map.set(i, j);
        g.src.push(i);
      }
      g.idx.push(j);
    }
  }
  return [...groups.values()].filter((g) => g.idx.length > 30).map((g) => pack(V, g.src, g.idx, g.cx, g.cz));
}
//
function pack(V, src, idx, cx, cz) {
  const n = src.length,
    D = new Float32Array(n * 11);
  src.forEach((i, j) => {
    const o = i * 12,
      q = j * 11;
    D[q] = V[o] - cx;
    D[q + 1] = V[o + 1];
    D[q + 2] = V[o + 2] - cz;
    D[q + 3] = V[o + 4];
    D[q + 4] = V[o + 5];
    D[q + 5] = V[o + 6];
    D[q + 6] = V[o + 8];
    D[q + 7] = V[o + 9];
    D[q + 8] = V[o + 10];
    D[q + 9] = V[o + 7];
    D[q + 10] = V[o + 11];
  });
  return { n, D, I: Uint16Array.from(idx) };
}

const cvK = (c) => {
  const x = clamp(0.5 + 0.5 * c);
  return 0.6667 * x * Math.sqrt(x) * (1 - 0.23 * (1 - x));
};

//
export class Foliage {
  constructor(G, L, V, kit) {
    this.G = G;
    this.L = L;
    this.V = V;
    this.kit = kit;
    this.cs = dot(V, L);
    this.kF = cvK(this.cs);
    this.kB = cvK(-this.cs);
    G.gain = 1;
    G.rough = 1;
    G.cav = 1;
    this.u = perp(L);
    this.c = [0, 0, 0];
    this.shade = 1;
    this.open = 1;
    this.tint = LIGHT.tint;
    this.dim = 0;
  }
  //
  put(x, y, z, nx, ny, nz, r, g, b, R, A) {
    const G = this.G,
      L = this.L,
      gain = LIGHT.gain,
      T = this.tint;
    let nl = clamp((R * LIGHT.sun * this.shade) / gain, 0.02, 0.98);
    //
    const d = nx * L[0] + ny * L[1] + nz * L[2];
    let tx = nx - L[0] * d,
      ty = ny - L[1] * d,
      tz = nz - L[2] * d,
      tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (tl < 1e-3) {
      tx = this.u[0];
      ty = this.u[1];
      tz = this.u[2];
      tl = 1;
    }
    const s = Math.sqrt(1 - nl * nl) / tl;
    const c = this.c;
    c[0] = r * T[0] * gain;
    c[1] = g * T[1] * gain;
    c[2] = b * T[2] * gain;
    const bn = G.bn;
    bn[0] = nx * 0.5;
    bn[1] = 0.6 + ny * 0.4;
    bn[2] = nz * 0.5;
    const bl = 1 / Math.sqrt(bn[0] * bn[0] + bn[1] * bn[1] + bn[2] * bn[2]);
    bn[0] *= bl;
    bn[1] *= bl;
    bn[2] *= bl;
    return G.v(
      x,
      y,
      z,
      L[0] * nl + tx * s,
      L[1] * nl + ty * s,
      L[2] * nl + tz * s,
      c,
      1,
      clamp((A * this.open) / 1.3),
      1,
    );
  }
  //
  mass(x, y, z, nx, ny, nz, r, g, b, ao, side, heath) {
    const L = this.L,
      ndl = nx * L[0] + ny * L[1] + nz * L[2],
      fl = clamp(ndl * 1.1 + 0.35),
      deep = ss(0.15, 0.9, ao);
    const tr = heath ? 0.38 : 0.44;
    const R =
      0.5 * (fl * fl * (heath ? 1 : 1.4) + tr * 0.25 * clamp(-this.cs)) +
      0.5 * (this.kF + tr * this.kB) * (heath ? 0.7 : 1.05);
    const vis =
      mix(heath ? 0.25 : 0.1, heath ? 1.3 : 1.35, deep) *
      mix(0.88, 1.08, clamp(0.5 + side)) *
      (heath ? 1 : 0.85) *
      1.55;
    const A = (1 + tr * 0.5) * mix(0.2, 1.1, deep) * (0.7 + 0.3 * clamp(ny));
    //
    if (this.dim) {
      const k = mix(1, mix(0.3, 1.8, deep) * (0.8 + 0.4 * clamp(ny)), this.dim);
      r *= k;
      g *= k;
      b *= k;
    }
    return this.put(x, y, z, nx, ny, nz, r, g, b, R * vis, A);
  }
}

//
//
export function crown(F, r, C, p, o = {}) {
  const G = F.G,
    D = C.D,
    I = C.I,
    pal = o.pal || F.kit.pal.hummock,
    s = o.s ?? 1,
    h = o.h ?? s,
    tint = o.tint ?? 0.05;
  const yaw = r() * 6.2832,
    cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    tone = o.tone ?? r.range(0.8, 1.2);
  const lx = o.lean ? o.lean[0] : 0,
    lz = o.lean ? o.lean[1] : 0,
    gx = o.grad ? o.grad[0] : 0,
    gz = o.grad ? o.grad[1] : 0;
  const keep = o.keep ?? 1,
    wide = o.wide ?? 1,
    dry = o.dry || 0,
    L = F.L;
  const A0 = mix3(pal[0], pal[1], tint),
    A1 = mix3(pal[2], pal[3], tint);
  //
  const map = new Int32Array(C.n).fill(-1);
  let drop = false,
    last = -1,
    alt = false;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      lo = Math.min(a, b, c);
    if (lo > last) {
      //
      drop = keep < 1 && r() > keep;
      alt = r() < dry;
    }
    last = Math.max(last, a, b, c);
    if (drop) continue;
    for (let e = 0; e < 3; e++) {
      const i = I[t + e];
      if (map[i] >= 0) continue;
      const q = i * 11,
        x = D[q] * s,
        y = D[q + 1] * h,
        z = D[q + 2] * s;
      let X = x * cy - z * sy,
        Z = x * sy + z * cy;
      let ox = D[q + 3] * s,
        oy = D[q + 4] * h,
        oz = D[q + 5] * s;
      const ol = Math.sqrt(ox * ox + oy * oy + oz * oz);
      if (ol > 0) {
        const k = Math.max(wide, Math.min(2.2, 0.007 / ol));
        ox *= k;
        oy *= k;
        oz *= k;
      }
      const OX = ox * cy - oz * sy,
        OZ = ox * sy + oz * cy;
      const nx = D[q + 6] * cy - D[q + 8] * sy,
        ny = D[q + 7],
        nz = D[q + 6] * sy + D[q + 8] * cy;
      const part = D[q + 10] | 0,
        rnd = D[q + 10] - part,
        ao = D[q + 9];
      let col, c2;
      const k = (0.62 + 0.76 * rnd) * tone;
      const flip = (rnd * 7.13) % 1 >= 0.5 ? 1 : 0;
      if (part === 0 || (part === 1 && alt)) {
        col = A0;
        c2 = pal[flip];
      } else if (part === 1) {
        col = A1;
        c2 = pal[2 + flip];
      } else c2 = col = part === 2 ? pal[4] : pal[5];
      const m = 0.3;
      const yy = Math.max(0, y),
        bend = yy * (0.6 + yy);
      const rl = 1 / (Math.sqrt(X * X + Z * Z + (y + 0.05) * (y + 0.05)) || 1),
        side = (X * L[0] + (y + 0.05) * L[1] + Z * L[2]) * rl;
      map[i] = F.mass(
        p[0] + X + OX + lx * bend,
        p[1] + y + oy + (gx * X + gz * Z) * 0.8,
        p[2] + Z + OZ + lz * bend,
        nx,
        ny,
        nz,
        mix(col[0], c2[0], m) * k,
        mix(col[1], c2[1], m) * k,
        mix(col[2], c2[2], m) * k,
        ao,
        side,
        false,
      );
    }
    G.t(map[a], map[b], map[c]);
  }
}

//
export function blade(F, a, b, c, w, side, col, k, ctr, ao0 = 0.25, ao1 = 1, segs = 2, heath = false) {
  const G = F.G,
    n0 = norm(sub(add(a, [0, 0.1, 0]), ctr)),
    n1 = norm(sub(c, ctr)),
    L = F.L;
  const r = col[0] * k,
    g = col[1] * k,
    bl = col[2] * k;
  let prev = -1;
  for (let i = 0; i < segs; i++) {
    const t = (i / segs) * 0.92,
      p = i ? bez(a, b, c, t) : a,
      n = i ? norm(mix3(n0, n1, t)) : n0,
      ao = ao0 + (ao1 - ao0) * Math.min(1, t * 1.4),
      s = w * (1 - 0.45 * t),
      sd = dot(n, L);
    const v = F.mass(
      p[0] - side[0] * s,
      p[1] - side[1] * s,
      p[2] - side[2] * s,
      n[0],
      n[1],
      n[2],
      r,
      g,
      bl,
      ao,
      sd,
      heath,
    );
    F.mass(p[0] + side[0] * s, p[1] + side[1] * s, p[2] + side[2] * s, n[0], n[1], n[2], r, g, bl, ao, sd, heath);
    if (prev >= 0) G.q(prev, prev + 1, v + 1, v);
    prev = v;
  }
  G.t(prev, prev + 1, F.mass(c[0], c[1], c[2], n1[0], n1[1], n1[2], r, g, bl, ao1, dot(n1, L), heath));
}

//
export function dryGrass(F, r, p, h, o = {}) {
  const pal = F.kit.pal.grass,
    n = o.n ?? 16,
    lean = o.lean || [0, 0],
    ctr = [p[0], p[1] - 0.2, p[2]],
    rad = 0.07,
    tone = r.range(0.85, 1.15);
  const la = r() * 6.28;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283,
      f = Math.sqrt(r()),
      b = a + r.g() * 0.9,
      L = h * r.range(0.5, 1.2);
    const bx = Math.cos(b) * 0.8 + Math.cos(la) * 0.4 + lean[0],
      bz = Math.sin(b) * 0.8 + Math.sin(la) * 0.4 + lean[1];
    const p0 = [p[0] + Math.cos(a) * rad * f, p[1] - 0.02, p[2] + Math.sin(a) * rad * f],
      out = L * r.range(0.2, 0.9);
    const col = r() < 0.12 ? pal[1] : r() < 0.3 ? pal[2] : pal[0];
    const tw = b + 1.57 + r.g() * 0.7;
    blade(
      F,
      p0,
      [p0[0] + bx * out * 0.3, p0[1] + L * 1.1, p0[2] + bz * out * 0.3],
      [p0[0] + bx * out, p0[1] + L * r.range(0.45, 1.0), p0[2] + bz * out],
      0.009 * r.range(0.8, 1.3),
      [Math.cos(tw), 0.2, Math.sin(tw)],
      col,
      tone * r.range(0.7, 1.15),
      ctr,
      0.35,
      1,
    );
  }
  const ns = r() < 0.5 ? 1 + ((r() * 3) | 0) : 0;
  for (let i = 0; i < ns; i++) {
    const a = r() * 6.283,
      L = h * r.range(1.3, 1.8),
      dx = Math.cos(a) * 0.3 + lean[0],
      dz = Math.sin(a) * 0.3 + lean[1];
    const e = [p[0] + dx * L, p[1] + L, p[2] + dz * L],
      m = [p[0] + dx * L * 0.3, p[1] + L * 0.6, p[2] + dz * L * 0.3],
      sd = [-Math.sin(a), 0, Math.cos(a)];
    blade(F, p, m, e, 0.006, sd, pal[0], tone, ctr, 0.4, 1);
    for (let j = 0; j < 3; j++) {
      const q = bez(p, m, e, 0.82 + j * 0.08),
        d = norm([dx + r.g() * 0.5, 0.8, dz + r.g() * 0.5]);
      blade(F, q, add(q, d, 0.03), add(q, d, 0.07), 0.011, sd, pal[5], tone * 0.9, ctr, 0.9, 1, 1);
    }
  }
}

//
//
export function hang(F, r, p, out, len, o = {}) {
  const pal = o.green > 0.6 ? LEDGE : F.kit.pal.hummock,
    n = o.n ?? 10,
    sx = -out[1],
    sz = out[0],
    wd = o.width ?? 0.15,
    sp0 = r.g() * 0.6,
    tone = r.range(0.7, 0.95);
  const ctr = [p[0] - out[0] * 0.3, p[1] - len * 0.6, p[2] - out[1] * 0.3],
    a0 = Math.atan2(out[1], out[0]);
  for (let i = 0; i < n; i++) {
    const u = r.g() * wd * 0.5,
      back = r.range(0.02, 0.1),
      b = [p[0] + sx * u - out[0] * back, p[1] - 0.02, p[2] + sz * u - out[1] * back];
    const f = r() ** 1.4,
      L = len * (0.3 + 0.8 * f),
      a = a0 + clamp(sp0 + r.g() * 0.8 - u * 2, -1.2, 1.2),
      dx = Math.cos(a),
      dz = Math.sin(a);
    const reach = 0.16 + L * r.range(0.25, 0.6),
      curl = r.g() * L * 0.5;
    const m = [b[0] + dx * reach * 1.1, b[1] + r.range(0.04, 0.16), b[2] + dz * reach * 1.1];
    const e = [b[0] + dx * reach - dz * curl, b[1] - L * (0.6 + 0.5 * f), b[2] + dz * reach + dx * curl];
    if (o.H) {
      //
      let k = 0;
      while (k < 3 && o.H(e[0], e[2]) > e[1] - 0.03) {
        e[0] += out[0] * 0.05;
        e[2] += out[1] * 0.05;
        m[0] += out[0] * 0.04;
        m[2] += out[1] * 0.04;
        k++;
      }
      const h = o.H(e[0], e[2]);
      if (h > e[1] - 0.03) {
        if (h > b[1] + 0.1) continue;
        e[1] = h + 0.03;
      }
      const hm = o.H(m[0], m[2]);
      if (hm > m[1] && hm < b[1] + 0.3) m[1] = hm + 0.05;
    }
    const q = r(),
      col = q < 0.35 ? pal[2] : q < 0.55 ? pal[1] : q < 0.8 ? pal[3] : pal[0];
    blade(
      F,
      b,
      m,
      e,
      0.012 * r.range(0.8, 1.4),
      norm([-dz + dx * r.g(), 0.3, dx + dz * r.g()]),
      col,
      tone * r.range(0.65, 1.2),
      ctr,
      0.35,
      0.9,
      3,
    );
  }
}

//
export function sedge(F, r, p, t, n, len, o = {}) {
  const pal = LEDGE,
    cnt = o.n ?? 14,
    s = norm(cross(n, t)),
    dry = o.dry ?? 0.4,
    tone = r.range(0.8, 1.15);
  const ctr = add(add(p, n, -0.3), [0, -0.15, 0]);
  const dirn = r() < 0.5 ? 1 : -1;
  for (let i = 0; i < cnt; i++) {
    const u = r.g() * (o.along ?? 0.08),
      b = add(add(p, t, u), s, r.g() * 0.03);
    const sg = r() < 0.7 ? dirn : -dirn,
      L = len * r.range(0.5, 1.3);
    //
    let d = norm(add(add(add(mul3(t, sg), s, r.g() * 0.55), n, r.range(0.1, 0.45)), [0, 1, 0], r.range(-0.1, 0.6)));
    const m = add(add(b, d, L * 0.55), n, L * 0.18),
      e = add(add(b, d, L), [0, -1, 0], L * r.range(0.1, 0.5));
    const col = r() < dry ? (r() < 0.5 ? pal[0] : pal[3]) : r() < 0.6 ? pal[2] : pal[1];
    const sd = norm(add(cross(d, n), n, r.g() * 0.5));
    blade(F, b, m, e, 0.014 * r.range(0.8, 1.3), sd, col, tone * r.range(0.7, 1.2), ctr, 0.45, 0.95);
  }
}

//
export function scrub(F, r, p, R, o = {}) {
  const pal = F.kit.pal.heath,
    H = o.H,
    G = F.G,
    L = F.L,
    stems = Math.round(5 + R * 14),
    hgt = o.h,
    tone = r.range(0.85, 1.2);
  const red = o.red ?? 0,
    c0 = mix3(mix3(pal[0], pal[3], r() * 0.6), pal[1], red),
    c1 = red > 0.3 ? pal[3] : pal[2],
    bias = o.bias,
    a0 = r() * 6.28,
    span = r.range(2.5, 6.28);
  for (let i = 0; i < stems; i++) {
    let a = a0 + r() * span;
    if (bias && r() < 0.6) a = Math.atan2(bias[1], bias[0]) + r.g() * 1.1;
    const len = R * r.range(0.45, 1.15),
      rise = hgt * r.range(0.5, 1.4),
      cur = r.g() * 0.8,
      sk = tone * r.range(0.8, 1.2),
      alt = r() < 0.2;
    const pts = [];
    let x = p[0],
      z = p[2],
      y = p[1];
    for (let k = 0; k <= 4; k++) {
      const f = k / 4;
      let g = H(x, z);
      if (g < p[1] - 0.5) g = Math.max(g, y - 0.12);
      else if (g > p[1] + 0.5) break;
      y = g + rise * Math.sin(Math.min(1, f * 1.3) * 2.2) * (k ? 1 : 0);
      pts.push([x, y, z]);
      a += cur * 0.3;
      x += (Math.cos(a) * len) / 4;
      z += (Math.sin(a) * len) / 4;
    }
    if (pts.length < 3) continue;
    const nl = Math.round(len * 60);
    for (let j = 0; j < nl; j++) {
      const f = 0.25 + 0.75 * Math.sqrt(r()),
        q = f * (pts.length - 1),
        k = Math.min(pts.length - 2, q | 0),
        b = mix3(pts[k], pts[k + 1], q - k),
        d0 = norm(sub(pts[k + 1], pts[k]));
      const d = norm([d0[0] * 0.6 + r.g() * 0.8, 0.35 + r.g() * 0.4, d0[2] * 0.6 + r.g() * 0.8]),
        sd = norm(cross(d, [r.g() * 0.6, 1, r.g() * 0.6]));
      const nn = norm([d[0] * 0.7, 0.8, d[2] * 0.7]),
        col = (alt ? r() < 0.7 : r() < 0.12) ? c1 : c0,
        kk = sk * r.range(0.7, 1.3),
        ll = 0.075 * r.range(0.7, 1.3),
        w = 0.026;
      const ao = 0.35 + 0.6 * f * r.range(0.6, 1.1),
        side = dot(nn, L),
        bb = [b[0] + r.g() * 0.04, b[1] + r() * 0.05, b[2] + r.g() * 0.04];
      const cr = col[0] * kk,
        cg = col[1] * kk,
        cb = col[2] * kk;
      const v = F.mass(
        bb[0] - sd[0] * w,
        bb[1] - sd[1] * w,
        bb[2] - sd[2] * w,
        nn[0],
        nn[1],
        nn[2],
        cr,
        cg,
        cb,
        ao,
        side,
        true,
      );
      F.mass(bb[0] + sd[0] * w, bb[1] + sd[1] * w, bb[2] + sd[2] * w, nn[0], nn[1], nn[2], cr, cg, cb, ao, side, true);
      F.mass(
        bb[0] + d[0] * ll,
        bb[1] + d[1] * ll,
        bb[2] + d[2] * ll,
        nn[0],
        nn[1],
        nn[2],
        cr * 1.15,
        cg * 1.15,
        cb * 1.15,
        ao,
        side,
        true,
      );
      G.t(v, v + 1, v + 2);
    }
  }
}
