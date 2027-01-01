import { rng, clamp, sstep, mix, norm, noise3, fbm3 } from './util.js';
import { patchFn } from './fit.js';
import { measureMass } from './prow.js';
import { frameFrom } from './geo.js';
import { H1, layerAt, blocks3, O_ } from './field.js';

const smax = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};

export function spurMesh(seed, H, geo, P, o = {}) {
  const r = rng(seed * 7717 + 3),
    M = measureMass(P, H),
    T = patchFn(P);
  const sun = o.sun || [1, 0.1, 0],
    sl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / sl,
    sz = sun[2] / sl,
    side = sx >= 0 ? 1 : -1;
  const S = M.S;
  let any = 0;
  if (P.m) for (const v of P.m) any = Math.max(any, v);
  const Mk = any > 0.3 ? patchFn(P, P.m) : (x, z) => (T(x, z) > M.top - H * 0.6 ? 1 : 0);
  let cx = 0,
    cz = 0,
    topF = -1e9,
    bs = -1e9;
  for (const s of S) {
    const d = Math.hypot(s[0], s[2]);
    if (d > H * 1.1) continue;
    const sc = s[1] + 0.15 * s[2] - 0.2 * d;
    if (sc > bs) {
      bs = sc;
      cx = s[0];
      topF = s[1];
      cz = s[2];
    }
  }
  if (topF < -1e8) {
    cx = M.cx;
    cz = M.cz;
    topF = M.top;
  }
  let rx = 0,
    rz = -1,
    rb = -1e9;
  for (let a = 1.5; a <= 4.8; a += 0.1) {
    const ux = Math.sin(a),
      uz = Math.cos(a);
    let sc = 0;
    for (let d = 0.6; d <= 2.0; d += 0.35)
      sc += T(cx + ux * d * H, cz + uz * d * H) + H * 0.2 * Mk(cx + ux * d * H, cz + uz * d * H);
    if (sc > rb) {
      rb = sc;
      rx = ux;
      rz = uz;
    }
  }
  let foot = 1e9;
  for (let a = -1; a <= 1; a += 0.25)
    for (let d = 0.8; d <= 2.2; d += 0.2) {
      const x = cx + Math.sin(a) * d * H,
        z = cz + Math.cos(a) * d * H;
      if (Mk(x, z) < 0.2) foot = Math.min(foot, T(x, z));
    }
  if (foot > 1e8) foot = topF - H;
  const Hm = clamp(topF - foot, H * 0.8, H * 1.6);
  const dip = o.dip ?? r.range(0.8, 0.95);
  const fn = norm([side * Math.sin(dip), Math.cos(dip), 0.15 + r.range(-0.1, 0.1)]);
  const G = frameFrom(fn, 0.3);
  const gA = norm([-fn[0] * fn[1], 1 - fn[1] * fn[1], -fn[2] * fn[1]]);
  const bodies = [];
  const body = (x, y, z, planes, k = 1) =>
    bodies.push({ x, y, z, k, pl: planes.map(([a, s, off = 0]) => [Math.sin(a), Math.cos(a), s, off]) });
  const aSun = Math.atan2(sx, sz);
  const aLit = aSun - side * (o.open ?? 1.05);
  const aShade = -side * r.range(0.6, 0.8);
  const aBack = Math.atan2(rx, rz);
  const ax = cx - side * H * 0.08,
    az = cz + H * 0.05,
    ay = topF + H * (o.rise ?? 0.1);
  const steep = o.steep ?? 1.3;
  body(ax, ay, az, [
    [aLit, steep * 1.2, H * 0.1],
    [aLit + side * 0.8, steep * 1.2, H * 0.25],
    [aShade, steep * 1.3, H * 0.05],
    [aShade - side * 0.9, steep * 1.2, H * 0.2],
    [aBack, 0.5],
    [aBack + 1.3, 1.1, H * 0.25],
    [aBack - 1.3, 1.1, H * 0.25],
    [aLit + side * 0.4, 0.55],
    [aShade, 0.8, H * 0.1],
  ]);
  const sh = (along, across, drop, k) => {
    const x = ax + rx * along + rz * across,
      z = az + rz * along - rx * across;
    const y = Math.max(ay - drop, T(x, z) + H * 0.08);
    body(
      x,
      y,
      z,
      [
        [aLit + r.range(-0.15, 0.15), steep * r.range(0.85, 1.05)],
        [aLit + side * 0.8, steep, H * 0.1],
        [aShade + r.range(-0.2, 0.2), steep * 1.2],
        [aBack, 0.6],
        [aBack + 1.4, 1.2, H * 0.2],
        [aBack - 1.4, 1.2, H * 0.2],
        [aLit + side * 0.4, 0.6],
      ],
      k,
    );
  };
  sh(H * r.range(0.7, 0.9), side * H * 0.25, H * r.range(0.15, 0.22), 0.8);
  sh(H * r.range(1.4, 1.7), -side * H * 0.2, H * r.range(0.3, 0.4), 0.7);
  sh(H * r.range(1.1, 1.3), side * H * 0.9, H * 0.45, 0.6);
  sh(H * r.range(1.2, 1.5), -side * H * 0.9, H * 0.45, 0.6);
  {
    const x = ax + side * H * r.range(0.8, 0.95),
      z = az - H * r.range(0.2, 0.4);
    body(
      x,
      Math.max(ay - H * r.range(0.25, 0.32), T(x, z) + H * 0.1),
      z,
      [
        [aLit + 0.1 * side, steep],
        [aLit + side * 0.9, steep],
        [aShade, steep * 1.2],
        [Math.PI, 1.0],
      ],
      0.7,
    );
  }
  {
    const x = ax - side * H * r.range(0.6, 0.75),
      z = az - H * r.range(0.1, 0.3);
    body(
      x,
      Math.max(ay - H * r.range(0.28, 0.36), T(x, z) + H * 0.1),
      z,
      [
        [aLit - 0.1 * side, steep],
        [aShade + 0.2 * side, steep * 1.2],
        [aShade - side, steep],
        [Math.PI, 1.0],
      ],
      0.7,
    );
  }
  {
    const x = ax + side * H * r.range(0.15, 0.35),
      z = az + H * r.range(0.55, 0.7);
    body(
      x,
      Math.max(ay - H * 0.55, T(x, z) + H * 0.1),
      z,
      [
        [aLit, steep * 1.1],
        [aShade, steep * 1.3],
        [Math.PI, 0.6],
      ],
      0.6,
    );
  }
  const env = (x, z) => {
    let h = -1e9;
    for (const b of bodies) {
      const dx = x - b.x,
        dz = z - b.z;
      let v = 1e9;
      for (const p of b.pl) {
        const q = b.y - (dx * p[0] + dz * p[1] - p[3]) * p[2];
        if (q < v) v = q;
      }
      if (v > h) h = v;
    }
    return h;
  };
  const R = Math.min(H * 2.6, ((P.n - 1) * P.st) / 2 - Math.max(Math.abs(cx), Math.abs(cz)) - P.st);
  const N = Math.round(clamp(Math.sqrt((o.maxQuads || 40000) * 1.0), 80, 260));
  const cell = (2 * R) / N,
    W = N + 1,
    x0 = cx - R,
    z0 = cz - R;
  const Y = new Float32Array(W * W),
    Gd = new Float32Array(W * W),
    Gul = new Float32Array(W * W),
    At = new Float32Array(W * W * 4),
    Rock = new Float32Array(W * W);
  const sd = (seed * 13) % 97;
  const S0 = Math.max(clamp(o.S0 ?? H * 0.12, 1, 8), cell * 6),
    L0 = H * 0.2,
    Ledge = new Float32Array(W * W);
  const Dsp = new Float32Array(W * W),
    Wt = new Float32Array(W * W),
    Hb = new Float32Array(W * W);
  const Dm = new Float32Array(W * W).fill(1e9);
  for (let k = 0; k < W; k++) for (let i = 0; i < W; i++) if (Mk(x0 + i * cell, z0 + k * cell) > 0.3) Dm[k * W + i] = 0;
  for (let k = 0; k < W; k++)
    for (let i = 0; i < W; i++) {
      const q = k * W + i;
      if (i > 0) Dm[q] = Math.min(Dm[q], Dm[q - 1] + cell);
      if (k > 0) Dm[q] = Math.min(Dm[q], Dm[q - W] + cell);
    }
  for (let k = W - 1; k >= 0; k--)
    for (let i = W - 1; i >= 0; i--) {
      const q = k * W + i;
      if (i < W - 1) Dm[q] = Math.min(Dm[q], Dm[q + 1] + cell);
      if (k < W - 1) Dm[q] = Math.min(Dm[q], Dm[q + W] + cell);
    }
  const gul = [];
  for (let c = -H * 2.2; c < H * 1.2; c += H * (r() < 0.35 ? r.range(0.18, 0.3) : r.range(0.5, 1.2)))
    gul.push({
      c,
      w: H * r.range(0.05, 0.2),
      d: H * r.range(0.05, 0.2),
      ph: r() * 10,
      top: -H * r.range(0.0, 0.7),
      sk: r.range(-0.7, 0.6),
    });
  for (let k = 0; k < W; k++)
    for (let i = 0; i < W; i++) {
      const q = k * W + i,
        x = x0 + i * cell,
        z = z0 + k * cell,
        g = T(x, z);
      Gd[q] = g;
      const edge = sstep(R, R * 0.7, Math.hypot(x - cx, z - cz));
      const mask = sstep(0.1, 0.6, Mk(x, z));
      let h = env(x, z);
      const nearC = sstep(H * (o.reach ?? 2.0), H * (o.reach ?? 2.0) * 0.6, Math.hypot(x - cx, z - cz));
      const cov = mask * nearC;
      h = Math.min(h, g + H * mix(0.1, 0.45, nearC) + H * 0.3 * sstep(H, H * 0.3, Math.hypot(x - cx, z - cz)));
      h -= Math.max(0, Dm[q] - H * 0.35) * 1.2;
      h = Math.max(h, g + H * 0.1 * cov - (1 - cov) * H * 0.6);
      const px = x - ax,
        py = h - ay,
        pz = z - az;
      const warp = noise3((px / H) * 1.3 + sd, py / H, (pz / H) * 1.3) * H * 0.15;
      const s = (px * fn[0] + py * fn[1] + pz * fn[2] + warp) / L0;
      const [li, lf, lw] = layerAt(s + sd * 3.1);
      const along = (px * gA[0] + py * gA[1] + pz * gA[2]) / (H * 0.45);
      const al = along + H1(li, sd, 4) * 3,
        seg = Math.floor(al),
        sf = sstep(0.7, 1, al - seg);
      const lay = (H1(li, sd, 1) - 0.5) * 0.9 + (mix(H1(li, seg, 2), H1(li, seg + 1, 2), sf) - 0.5) * 0.6;
      const rk = 0.3 + 0.5 * H1(li, seg, 5),
        ramp = lf < rk ? lf / rk : 1 - (lf - rk) / (1 - rk);
      const lk = sstep(-0.35, 0.35, noise3((px / H) * 1.1 + sd, (py / H) * 1.1 + 4, (pz / H) * 1.1));
      let d =
        (lay * 1.0 + (ramp - 0.5) * 0.8 * H1(li, seg, 6) * 1.4) * L0 * 0.5 * Math.min(1.3, lw) * (0.35 + 0.75 * lk);
      d += fbm3((px / H) * 2.5 + sd, (py / H) * 2.5, (pz / H) * 2.5, 3) * H * 0.08;
      let gu = 0;
      const gc = px * fn[0] + py * fn[1] + pz * fn[2] * 0.5;
      for (const G_ of gul) {
        const c = G_.c + G_.sk * py + noise3((py / H) * 2, G_.ph, pz / H) * H * 0.2,
          w = G_.w * (0.5 + 1.0 * sstep(G_.top, G_.top - H, py));
        const t = Math.abs(gc - c) / w;
        if (t < 1.6) {
          const v = Math.max(0, 1 - t / 1.6);
          const vv = v * v * (3 - 2 * v) * sstep(G_.top, G_.top - 0.3 * H, py);
          d -= G_.d * vv;
          gu = Math.max(gu, vv);
        }
      }
      const ga = G[0] * x + G[1] * h + G[2] * z,
        gs = G[3] * x + G[4] * h + G[5] * z,
        gb = G[6] * x + G[7] * h + G[8] * z;
      const dmg = clamp(0.55 + fbm3((px / H) * 1.8 + sd, (py / H) * 1.8, (pz / H) * 1.8 + 9, 2) * 1.2);
      let fine = 0,
        cav = 0,
        tone = 0.5,
        crk = 0,
        bs = S0 * 1.6,
        ba = 1;
      for (let oc = 0; oc < 3; oc++) {
        const res = bs / cell;
        if (res < 3) break;
        const kk = 1 / bs,
          wb = noise3(x * kk * 0.7 + oc * 7, h * kk * 0.7, z * kk * 0.7) * 0.15;
        const v = blocks3(
          ga * kk + wb + oc * 13.1,
          gs * kk + wb + oc * 5.3,
          gb * kk - wb + oc * 3.7,
          sd + 11 + oc * 7,
          1.5,
          Math.max(0.08, 1.3 / res),
          0.6,
        );
        const gate = oc === 0 ? 0.7 + 0.5 * dmg : 0.3 + 1.1 * dmg;
        fine += (v - (1 - sstep(0, 0.2, O_.edge)) * 0.3) * bs * 0.3 * ba * gate * sstep(3, 5, res);
        cav += (clamp(v, -1, 1) * 0.5 - O_.crack * 0.6) * (oc ? 0.6 : 0.8);
        crk = Math.max(crk, O_.crack * (oc ? 0.6 : 1));
        tone = oc ? mix(tone, O_.id, 0.4) : O_.id;
        bs *= 0.45;
        ba *= 0.9;
      }
      const tier = (py + warp * 0.8 + px * fn[0] * 0.25 + noise3(px / H + 3, 1.5, pz / H) * H * 0.15) / (H * 0.25),
        [ti, tf, tw] = layerAt(tier + sd * 1.7 + 200);
      const tk = sstep(-0.2, 0.3, noise3((px / H) * 1.5 + ti * 3.7, ti * 1.3, (pz / H) * 1.5 + sd));
      const step_ = (sstep(0.0, 0.2 + 0.3 * H1(ti, sd, 7), tf) - tf) * H * 0.25 * Math.min(1.5, tw) * 0.6 * tk;
      const above = h - g;
      const w = sstep(-H * 0.1, H * 0.15, above) * edge;
      Hb[q] = h + d * w + step_ * w;
      Dsp[q] = fine * w;
      Wt[q] = w;
      Gul[q] = gu * w;
      Ledge[q] =
        sstep(0.55, 0.8, ramp) * sstep(-0.1, 0.3, noise3(along * 1.7, li * 3.3, sd)) * (0.4 + 0.6 * lk) +
        (lay < -0.3 ? 0.5 : 0) +
        sstep(0.3, 0.45, tf) * sstep(0.7, 0.55, tf) * tk * 0.6;
      At[q * 4] = clamp(0.3 + dmg * 0.5);
      At[q * 4 + 1] = clamp(cav + lay * 0.4 - gu * 0.6 - crk * 0.3, -1, 1);
      At[q * 4 + 2] = mix(H1(li, sd, 9), tone, 0.6);
      At[q * 4 + 3] = H1(Math.floor(li / 2), sd, 8);
    }
  const OX = new Float32Array(W * W),
    OZ = new Float32Array(W * W);
  for (let k = 0; k < W; k++)
    for (let i = 0; i < W; i++) {
      const q = k * W + i,
        x = x0 + i * cell,
        z = z0 + k * cell,
        g = Gd[q];
      const edge = sstep(R, R * 0.7, Math.hypot(x - cx, z - cz)),
        mask = sstep(0.1, 0.6, Mk(x, z)),
        nearC = sstep(H * (o.reach ?? 2.0), H * (o.reach ?? 2.0) * 0.6, Math.hypot(x - cx, z - cz));
      const e = 3,
        gx = (Hb[k * W + Math.min(N, i + e)] - Hb[k * W + Math.max(0, i - e)]) / (2 * e * cell),
        gz = (Hb[Math.min(N, k + e) * W + i] - Hb[Math.max(0, k - e) * W + i]) / (2 * e * cell);
      const l = Math.hypot(gx, 1, gz),
        lim = cell * 1.2;
      OX[q] = clamp((-gx / l) * Dsp[q], -lim, lim);
      OZ[q] = clamp((-gz / l) * Dsp[q], -lim, lim);
      let y = Hb[q] + Dsp[q] * Math.max(0.6, 1 / l);
      const keepG = mask * nearC * edge;
      y = Math.max(y, g + H * 0.03 * keepG - (1 - keepG) * H * 0.2);
      Y[q] = mix(g - H * 0.1, y, sstep(0, 0.5, edge));
      Rock[q] = y - g;
    }
  const Tal = new Float32Array(W * W).fill(-1e9);
  for (let k = 0; k < W; k++)
    for (let i = 0; i < W; i++) {
      const q = k * W + i;
      if (Rock[q] < H * 0.05) continue;
      const x = x0 + i * cell,
        z = z0 + k * cell;
      const rel = (Y[q] - foot) / Hm;
      const nz = noise3((x / H) * 2.2 + sd, 3.3, (z / H) * 2.2);
      const lim = 0.3 + 0.15 * nz + 0.25 * Gul[q];
      if (rel < lim) Tal[q] = Y[q] - H * 0.02 + H * 0.1 * Gul[q];
    }
  const d1 = cell * 0.68,
    d2 = d1 * 1.4142,
    d3 = d1 * 2.2361;
  const F = [
    [-1, 0, d1],
    [0, -1, d1],
    [-1, -1, d2],
    [1, -1, d2],
    [-2, -1, d3],
    [2, -1, d3],
    [-1, -2, d3],
    [1, -2, d3],
  ];
  for (let it = 0; it < 2; it++) {
    for (let k = 2; k < W; k++)
      for (let i = 2; i < W - 2; i++) {
        const q = k * W + i;
        let v = Tal[q];
        for (const f of F) {
          const c = Tal[q + f[1] * W + f[0]] - f[2];
          if (c > v) v = c;
        }
        Tal[q] = v;
      }
    for (let k = W - 3; k >= 0; k--)
      for (let i = W - 3; i >= 2; i--) {
        const q = k * W + i;
        let v = Tal[q];
        for (const f of F) {
          const c = Tal[q - f[1] * W - f[0]] - f[2];
          if (c > v) v = c;
        }
        Tal[q] = v;
      }
  }
  const Out = new Float32Array(W * W),
    Tw = new Float32Array(W * W);
  for (let k = 0; k < W; k++)
    for (let i = 0; i < W; i++) {
      const q = k * W + i,
        x = x0 + i * cell,
        z = z0 + k * cell,
        g = Gd[q];
      const edge = sstep(R, R * 0.75, Math.hypot(x - cx, z - cz));
      const ang = Math.atan2(x - ax, z - az),
        rad = Math.hypot(x - ax, z - az);
      const run = noise3(ang * 7 + sd, (rad / H) * 1.2, 1.7);
      let t = Math.min(Tal[q], g + H * 0.2) + run * H * 0.025 + fbm3((x / H) * 6 + sd, 2.1, (z / H) * 6, 3) * H * 0.02;
      t -= Math.max(0, Dm[q] - H * (0.3 + 0.25 * noise3((x / H) * 3 + sd, 8.1, (z / H) * 3))) * 0.8;
      t = mix(g - H * 0.2, t, edge);
      const kk = H * 0.08;
      let y = smax(smax(Y[q], g - H * 0.02, kk * 0.5), t, kk);
      Tw[q] = sstep(-H * 0.03, H * 0.04, t - Y[q]);
      const lift = Math.max(Y[q], t) - g;
      Out[q] = mix(g - Math.max(1.5, cell * 1.5), Math.max(y, g), sstep(-H * 0.06, H * 0.02, lift));
    }
  const SN = new Float32Array(W * W);
  const span = Math.max(2, Math.round((H * 0.05) / cell)),
    span2 = span * 2;
  const O_at = (i, k) => {
    const q = clamp(k, 0, N) * W + clamp(i, 0, N);
    return Math.max(Out[q], Gd[q]);
  };
  for (let k = 0; k < W; k++)
    for (let i = 0; i < W; i++) {
      const q = k * W + i,
        x = x0 + i * cell,
        z = z0 + k * cell,
        y = Out[q];
      if (y < Gd[q]) {
        SN[q] = 1;
        continue;
      }
      const gx = (O_at(i + span, k) - O_at(i - span, k)) / (2 * span * cell),
        gz = (O_at(i, k + span) - O_at(i, k - span)) / (2 * span * cell),
        ny = 1 / Math.hypot(gx, 1, gz);
      const m = (O_at(i - span2, k) + O_at(i + span2, k) + O_at(i, k - span2) + O_at(i, k + span2)) / 4 - y;
      const nz = fbm3((x / H) * 4 + sd, (y / H) * 4, (z / H) * 4, 3);
      let snow = sstep(0.6, 0.8, ny + nz * 0.12) * 0.95 + (o.snow ?? 0.12);
      snow = Math.max(snow, clamp(Ledge[q]) * 0.7);
      snow = Math.max(snow, sstep(0.25, 0.7, Gul[q] + nz * 0.4) * 0.95);
      snow = Math.max(snow, sstep(H * 0.015, H * 0.05, m) * 0.8);
      snow -= sstep(0, H * 0.04, -m) * 0.2;
      snow = Math.max(snow, Tw[q] * (0.8 + 0.35 * nz));
      snow = Math.max(snow, 1 - sstep(H * 0.02, H * 0.08, y - Gd[q]));
      SN[q] = clamp(snow);
    }
  {
    const T2 = new Float32Array(W * W);
    for (let it = 0; it < Math.max(1, span - 1); it++) {
      for (let k = 1; k < N; k++)
        for (let i = 1; i < N; i++) {
          const q = k * W + i;
          T2[q] = (SN[q] * 4 + SN[q - 1] + SN[q + 1] + SN[q - W] + SN[q + W]) / 8;
        }
      for (let k = 1; k < N; k++) for (let i = 1; i < N; i++) SN[k * W + i] = T2[k * W + i];
    }
  }
  const Sm = Out.slice();
  for (let it = 0; it < 2; it++) {
    const T2 = Sm.slice();
    for (let k = 1; k < N; k++)
      for (let i = 1; i < N; i++) {
        const q = k * W + i;
        Sm[q] = (T2[q] * 2 + T2[q - 1] + T2[q + 1] + T2[q - W] + T2[q + W]) / 6;
      }
  }
  const pos = [],
    at = [],
    sn = [],
    tri = [],
    id = new Int32Array(W * W).fill(-1);
  const V = (i, k) => {
    const q = k * W + i;
    if (id[q] >= 0) return id[q];
    id[q] = pos.length / 3;
    const snow = SN[q],
      soft = sstep(0.5, 0.9, snow) * 0.6,
      keep = (1 - Tw[q]) * (1 - soft);
    const y = mix(Out[q], Math.max(Sm[q], Out[q] - cell * 0.5), soft);
    pos.push(x0 + i * cell + OX[q] * keep, y, z0 + k * cell + OZ[q] * keep);
    at.push(At[q * 4], At[q * 4 + 1], At[q * 4 + 2], Gul[q] * 0.3, At[q * 4 + 3]);
    sn.push(snow);
    return id[q];
  };
  const on = (q) => Out[q] > Gd[q] - 0.5;
  for (let k = 0; k < N; k++)
    for (let i = 0; i < N; i++) {
      const q = k * W + i;
      if (!(on(q) || on(q + 1) || on(q + W) || on(q + W + 1))) continue;
      const a = V(i, k),
        b = V(i + 1, k),
        c = V(i, k + 1),
        d = V(i + 1, k + 1);
      if (Math.abs(Out[q] - Out[q + W + 1]) < Math.abs(Out[q + 1] - Out[q + W])) tri.push(a, c, d, a, d, b);
      else tri.push(a, c, b, b, c, d);
    }
  const blocks = [];
  for (let t = 0; t < 400 && blocks.length < (o.blocks ?? 10); t++) {
    const i = r.int(4, N - 4),
      k = r.int(4, N - 4),
      q = k * W + i,
      z = z0 + k * cell;
    if (SN[q] < 0.8 || z < az - H * 0.3 || Out[q] - Gd[q] < 0.2 || ay - Out[q] < H * 0.4) continue;
    const dd = clamp((H * 0.035) / Math.sqrt(1 - r() * 0.85), 1.2, 5);
    blocks.push([x0 + i * cell, Out[q] - dd * 0.2, z, dd, r() * 6.283]);
  }
  const fn2 = 48,
    fst = (2 * R) / (fn2 - 1),
    fm = new Float32Array(fn2 * fn2);
  for (let k = 0; k < fn2; k++)
    for (let i = 0; i < fn2; i++) {
      const q = Math.round((k * fst) / cell) * W + Math.round((i * fst) / cell);
      fm[k * fn2 + i] = Math.max(
        sstep(H * 0.06, H * 0.16, Out[q] - Gd[q]),
        sstep(H * 0.02, H * 0.06, Rock[q]) * (1 - Tw[q]),
      );
    }
  return {
    pos: new Float32Array(pos),
    tri: new Uint32Array(tri),
    at: new Float32Array(at),
    snow: new Float32Array(sn),
    G,
    blocks,
    e: cell,
    apex: [ax, ay, az],
    foot: { h: fm, n: fn2, x0, z0, st: fst },
  };
}
