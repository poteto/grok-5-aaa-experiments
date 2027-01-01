import { sat, ss, rng, noise, blur, look } from './util.js';

export function pillow([x, z, len, wid, h, a, bend, lean], R) {
  return {
    x,
    z,
    r: wid,
    el: len / wid,
    h,
    a: a ?? R() * 3.1416,
    bend: bend ?? (R() - 0.5) * 0.9,
    lean: lean ?? (R() - 0.5) * 0.6,
    taper: (R() - 0.5) * 0.9,
    dip: 0.1 + 0.2 * R(),
    ph: R() * 6.28,
    fr: 1.5 + 1.5 * R(),
  };
}

export function group([x, z, len, wid, h, a = 1.2, count, sc = 1], R, M, cfg = {}) {
  const ca = Math.cos(a),
    sa = Math.sin(a),
    G = [];
  const big = Math.min(wid, (cfg.big ?? 0.36) * sc);
  const n = count ?? Math.max(2, Math.min(7, Math.round(((len * wid) / (big * big)) * 0.9)));
  const put = (u, v, r, hh) => {
    const m = pillow(
      [
        x + u * ca - v * sa,
        z + u * sa + v * ca,
        r * (1.1 + 0.5 * R()),
        r,
        Math.min(hh, r * 0.5),
        a + (R() - 0.5) * 1.6,
      ],
      R,
    );
    m.u = u;
    m.v = v;
    G.push(m);
    M.push(m);
    return m;
  };
  put((R() - 0.5) * len * 0.6, (R() - 0.5) * wid * 0.4, big * (0.9 + 0.15 * R()), h);
  for (let i = 1, tries = 0; i < n && tries < 60; tries++) {
    const s = 0.5 + 0.4 * R(),
      r = big * s;
    const u = (R() * 2 - 1) * Math.max(0.1, len - r * 0.6),
      v = (R() * 2 - 1) * Math.max(0.1, wid - r * 0.5) * (1 - 0.4 * (u / len) ** 2);
    if (G.some((g) => Math.hypot(g.u - u, g.v - v) < (g.r + r) * (cfg.pack ?? 1.25))) continue;
    put(u, v, r, h * (0.4 + 0.6 * s) * (0.85 + 0.25 * R()));
    i++;
  }
  const sw = cfg.swell ?? 0.15;
  if (sw > 0 && n > 1) {
    const m = pillow([x, z, len * 1.05, wid * 1.05, h * sw, a], R);
    m.swell = true;
    M.push(m);
  }
  return G;
}

export function compose(env, cfg = {}) {
  const R = rng(cfg.seed || 3112);
  const { x0, z0, size } = env,
    M = [],
    C = [];
  const free = (x, z, d) => C.every((c) => Math.hypot(c[0] - x, c[1] - z) > d + c[2]);
  const add = (p) => {
    group(p, R, M, cfg);
    C.push([p[0], p[1], p[3]]);
  };
  for (const p of env.list || []) add(p);
  for (const p of env.one || []) M.push(pillow(p, R));
  if (env.only) return { M };
  for (const t of env.things || []) {
    if (t.x < x0 || t.z < z0 || t.x > x0 + size || t.z > z0 + size) continue;
    if (t.k >= 1 && R() < 0.5) {
      const a = R() * 6.2832,
        o = t.r + 0.3 + 0.4 * R();
      M.push(
        pillow(
          [t.x + Math.cos(a) * o, t.z + Math.sin(a) * o, 0.7 + 0.6 * R(), 0.45 + 0.2 * R(), 0.04 + 0.03 * R(), a + 1.2],
          R,
        ),
      );
    }
  }
  for (let i = 0; i < size * size * 0.3; i++) {
    const x = x0 + R() * size,
      z = z0 + R() * size;
    if (R() > 0.2 + 0.5 * Math.max(0, env.rise ? env.rise(x, z) : 0)) continue;
    if (!free(x, z, cfg.gap ?? 3.5) || (env.keep && env.keep(x, z))) continue;
    const wid = 0.7 + 0.5 * R();
    add([x, z, wid * (1.2 + 0.5 * R()), wid, 0.14 + 0.07 * R(), 1.2 + (R() - 0.5) * 1.2, 3, 1.4]);
  }
  return { M };
}

export function raster(L, n, x0, z0, size, cfg = {}) {
  const cs = size / n,
    H = new Float32Array(n * n);
  const k = cfg.merge ?? 0.03,
    full = cfg.full ?? 0.4;
  for (const m of L.M) {
    if (m.h <= 0.002) continue;
    const ca = Math.cos(m.a),
      sa = Math.sin(m.a),
      bend = m.bend || 0,
      lean = m.lean || 0,
      taper = m.taper || 0,
      dip = m.dip || 0,
      ph = m.ph || 0,
      fr = m.fr || 2;
    const e = m.r * (m.el * 1.3 + Math.abs(bend) + 0.6);
    const i0 = Math.max(0, ((m.x - e - x0) / cs) | 0),
      i1 = Math.min(n - 1, ((m.x + e - x0) / cs) | 0),
      j0 = Math.max(0, ((m.z - e - z0) / cs) | 0),
      j1 = Math.min(n - 1, ((m.z + e - z0) / cs) | 0);
    const ir = 1 / (m.r * m.el),
      jr = 1 / m.r,
      kk = Math.min(k, m.h * 0.5);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = x0 + (i + 0.5) * cs - m.x,
          dz = z0 + (j + 0.5) * cs - m.z;
        const u = (dx * ca + dz * sa) * ir;
        if (u > 1.3 || u < -1.3) continue;
        let v = ((-dx * sa + dz * ca) * jr - bend * (u * u - 0.4)) / (1 + taper * u * 0.5);
        v *= v > 0 ? 1 + lean : 1 - lean;
        const q = (u * u + v * v) / 1.6;
        if (q >= 1) continue;
        const t = 1 - q,
          top = m.h * (1 - dip * (0.5 + 0.5 * Math.sin(u * fr * 2 + ph))) * (1 + 0.25 * taper * u);
        const pr = t * t * (3 - 2 * t),
          h = top * (pr + full * (1 - (1 - pr) * (1 - pr) - pr));
        const o = j * n + i,
          a = H[o],
          w = sat(0.5 + (0.5 * (h - a)) / kk);
        if (m.swell) {
          H[o] = a + h * (1 - 0.5 * sat(a / 0.2));
          continue;
        }
        H[o] = a + (h - a) * w + kk * w * (1 - w) * sat(Math.min(a, h) / kk);
      }
  }
  const c = 256,
    WX = new Float32Array(c * c),
    WZ = new Float32Array(c * c),
    LM = new Float32Array(c * c);
  const n1 = noise(21),
    n2 = noise(22),
    n3 = noise(23),
    warp = cfg.warp ?? 0.1,
    wf = cfg.wf ?? 1.2,
    lump = cfg.lump ?? 0,
    lf = cfg.lf ?? 3;
  for (let j = 0; j < c; j++)
    for (let i = 0; i < c; i++) {
      const x = x0 + ((i + 0.5) / c) * size,
        z = z0 + ((j + 0.5) / c) * size,
        a = x * wf,
        b = z * wf,
        q = j * c + i;
      WX[q] = ((n1(a, b) + 0.4 * n1(a * 2.5 + 9, b * 2.5)) * warp) / cs;
      WZ[q] = ((n2(a, b) + 0.4 * n2(a * 2.5 + 9, b * 2.5)) * warp) / cs;
      if (lump)
        LM[q] =
          lump *
          (n3(x * lf + 0.3 * n1(a, b), z * lf) + 0.5 * n3(x * lf * 2.1 + 5, z * lf * 2.1)) *
          (0.5 + sat(0.5 + n2(x * 0.7 + 30, z * 0.7)));
    }
  const O = new Float32Array(n * n),
    f = c / n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const fx = (i + 0.5) * f - 0.5,
        fz = (j + 0.5) * f - 0.5;
      const h = look(H, n, i + look(WX, c, fx, fz), j + look(WZ, c, fx, fz));
      O[j * n + i] = lump && h > 0 ? Math.max(0, h + look(LM, c, fx, fz) * ss(0.01, 0.08, h)) : h;
    }
  return blur(O, n, Math.max(1, (cfg.smooth ?? 0.07) / cs), 2);
}

export function bake(H, n, cs, sun, o = {}) {
  const hl = Math.hypot(sun[0], sun[2]),
    sx = sun[0] / hl,
    sz = sun[2] / hl;
  const el = o.el ?? 0.4,
    pen = o.pen ?? 0.1,
    reach = o.reach ?? 1.0,
    ce = 1 / Math.hypot(1, el),
    se = el * ce;
  const steps = [];
  for (let s = Math.max(cs * 1.5, 0.03); s < reach; s *= 1.25)
    steps.push([Math.round((sx * s) / cs), Math.round((sz * s) / cs), s, 0.5 * (s / reach) ** 2]);
  const g = Math.max(1, Math.round((o.grad ?? 0.06) / cs)),
    gi = 1 / (2 * g * cs);
  const cl = (i) => (i < 0 ? 0 : i >= n ? n - 1 : i);
  const D = new Float32Array(n * n),
    I = new Float32Array(n * n),
    F = new Float32Array(n * n);
  const t0 = o.t0 ?? 0.8,
    t1 = o.t1 ?? 0.15,
    cast = o.cast ?? 0.75;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const q = j * n + i,
        h = H[q];
      const gx = (H[j * n + cl(i + g)] - H[j * n + cl(i - g)]) * gi,
        gz = (H[cl(j + g) * n + i] - H[cl(j - g) * n + i]) * gi;
      const face = -(gx * sx + gz * sz);
      F[q] = face;
      const lam = (se + face * ce) / Math.sqrt(1 + gx * gx + gz * gz) / se;
      let hor = -1,
        depth = 0;
      for (let s = 0; s < steps.length; s++) {
        const st = steps[s],
          dh = H[cl(j + st[1]) * n + cl(i + st[0])] - h,
          a = dh / st[2] - st[3];
        if (a > hor) hor = a;
        const u = dh - el * st[2];
        if (u > depth) depth = u;
      }
      const vis = 1 - cast * (1 - ss(el - pen, el + pen, 2 * el - hor));
      const lit = ss(t1, t0, lam) * vis;
      D[q] = lit < 0.999 ? lit - 1 : Math.min(lam - 1, 1.2);
      I[q] = (1 - lit) * Math.exp(-depth / 0.05) * (4 * lit * (1 - lit) * 0.7 + 0.3);
    }
  const px = (m) => Math.max(1, m / cs),
    sc = o.scale ?? 1;
  const d1 = blur(D, n, px((o.soft ?? 0.06) * sc)),
    d2 = blur(D, n, px(0.16 * sc));
  const W1 = blur(H, n, px(1.0 * sc)),
    W2 = blur(H, n, px(0.35 * sc));
  const Ib = blur(I, n, px(0.08 * sc)),
    Fb = blur(F, n, px(0.12 * sc));
  const sunA = new Float32Array(n * n),
    ind = new Float32Array(n * n),
    sky = new Float32Array(n * n),
    cr = new Float32Array(n * n);
  const ref = o.ref ?? 0.2,
    crown = o.crown ?? 0.25,
    foot = o.foot ?? 0;
  for (let q = 0; q < n * n; q++) {
    const v = 0.7 * d1[q] + 0.3 * d2[q];
    const up = sat(H[q] / ref),
      c = Math.max(-1, Math.min(1, (H[q] - W1[q]) / (ref * 0.5) + (H[q] - W2[q]) / (ref * 0.3)));
    const top = Math.max(c, up * 0.8);
    sunA[q] = v < 0 ? v + crown * 0.5 * Math.max(top, 0) * (1 + v) : v + crown * Math.max(top, 0);
    if (foot > 0) sunA[q] = Math.max(-1, sunA[q] - foot * sat(-c * 1.5) * (0.4 + 0.6 * sat(0.5 - Fb[q] * 8)));
    ind[q] = Ib[q] * ss(-0.5, 0.6, c);
    sky[q] = 0.12 * c + 0.7 * Math.max(-0.3, Math.min(0.3, Fb[q]));
    cr[q] = top;
  }
  return [sunA, ind, sky, cr];
}

export function scatter(A, n, x0, z0, cs, sun, busy, o = {}) {
  const R = rng(o.seed || 404),
    hl = Math.hypot(sun[0], sun[2]),
    sx = sun[0] / hl,
    sz = sun[2] / hl;
  const size = n * cs,
    dens = o.dens ?? 1.2,
    k = o.k ?? 1,
    rmin = Math.max(0.08, cs * 3),
    el = o.el ?? 0.25;
  let count = 0;
  for (let c = 0; c < size * size * dens; c++) {
    const x = x0 + R() * size,
      z = z0 + R() * size,
      b = busy(x, z),
      u = R();
    if (u > 0.08 + 0.92 * b * b) continue;
    const up = R() < 0.35,
      r = rmin + 0.08 * R() ** 1.5,
      rr = up ? r * 0.7 : r;
    const h = (up ? 1 : -1) * rr * (up ? 0.3 : 0.16) * (0.6 + 0.8 * R()) * k;
    const a = R() * 3.14,
      ca = Math.cos(a),
      sa = Math.sin(a),
      e = 1 + 0.5 * R(),
      E = rr * e * 1.6;
    const i0 = Math.max(0, ((x - E - x0) / cs) | 0),
      i1 = Math.min(n - 1, ((x + E - x0) / cs) | 0),
      j0 = Math.max(0, ((z - E - z0) / cs) | 0),
      j1 = Math.min(n - 1, ((z + E - z0) / cs) | 0);
    count++;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = x0 + (i + 0.5) * cs - x,
          dz = z0 + (j + 0.5) * cs - z;
        const p = (dx * ca + dz * sa) / (rr * e),
          w = (-dx * sa + dz * ca) / rr,
          q2 = p * p + w * w;
        let face = 0,
          hol = 0;
        if (q2 < 1) {
          const g = -4 * h * (1 - q2),
            gp = (g * p) / (rr * e),
            gw = (g * w) / rr;
          face = -((gp * ca - gw * sa) * sx + (gp * sa + gw * ca) * sz);
          hol = (1 - q2) * (1 - q2);
        }
        let sh = 0;
        if (up) {
          const al = -(dx * sx + dz * sz),
            ac = Math.abs(dx * sz - dz * sx),
            L = Math.min(h / el, rr * 1.5);
          if (al > 0 && al < rr + L) sh = (1 - ss(rr * 0.4, rr, ac)) * (1 - ss(rr * 0.5, rr + L, al)) * 0.5;
        }
        if (!face && !sh) continue;
        const q = j * n + i,
          v = Math.max(-0.6, Math.min(0.6, face * 2.2)) - sh;
        A[0][q] = A[0][q] < -0.9 ? A[0][q] : Math.max(-1, A[0][q] + v * (A[0][q] < 0 ? 1 + A[0][q] : 1));
        A[2][q] += face * 0.4 - (up ? 0 : 0.04) * hol * k;
      }
  }
  return count;
}

export function reproject(A, H, n, x0, z0, cs, eye, ground, o = {}) {
  const hk = o.hk ?? 0.6,
    minT = o.minT ?? 0.2,
    maxD = o.maxD ?? 1.2,
    lift = o.lift ?? 0.03;
  const out = A.map(() => new Float32Array(n * n));
  const c = 64,
    f = n / c,
    DX = new Float32Array(c * c),
    DZ = new Float32Array(c * c),
    T = new Float32Array(c * c);
  for (let j = 0; j < c; j++)
    for (let i = 0; i < c; i++) {
      const x = x0 + (i + 0.5) * f * cs,
        z = z0 + (j + 0.5) * f * cs,
        dx = eye[0] - x,
        dz = eye[2] - z,
        d = Math.hypot(dx, dz) || 1;
      DX[j * c + i] = dx / d;
      DZ[j * c + i] = dz / d;
      T[j * c + i] = Math.max(minT, (eye[1] - ground(x, z)) / d);
    }
  const step = Math.max(1, Math.round(0.03 / cs));
  const hitI = new Float32Array(n * n),
    hitJ = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = ((j / f) | 0) * c + ((i / f) | 0),
        dx = DX[k],
        dz = DZ[k],
        t = (T[k] * cs) / hk;
      let hi = i,
        hj = j;
      for (let s = Math.floor(maxD / cs); s > 0; s -= step) {
        const a = Math.round(i + dx * s),
          b = Math.round(j + dz * s);
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        if (H[b * n + a] + lift >= s * t) {
          hi = a;
          hj = b;
          break;
        }
      }
      hitI[j * n + i] = hi - i;
      hitJ[j * n + i] = hj - j;
    }
  const r = Math.max(1, (o.edge ?? 0.06) / cs),
    OI = blur(hitI, n, r),
    OJ = blur(hitJ, n, r);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const q = j * n + i;
      for (let ch = 0; ch < A.length; ch++) out[ch][q] = look(A[ch], n, i + OI[q], j + OJ[q]);
    }
  return out;
}
