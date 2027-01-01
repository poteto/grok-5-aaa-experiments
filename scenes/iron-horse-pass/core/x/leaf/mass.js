//
//
//
//
export const MASS = {
  mass: 1,
  mFir: 1.8,
  mLarch: 2.6,
  mShade: 0.7,
  mTop: 1.1,
  mBot: 2.4,
  mGain: -0.1,
  mWarm: 1.0,
  mHue: 1,
  mOpen: 0.7,
  mCalm: 0.1,
  mTrim: 1,
  mDbg: 0,
  mLGain: -0.5,
  wClear: 1,
  mEarly: 1.0,
  mHueE: 0.7,
  wCut: 0.22,
  wRefl: 0.8,
  wBody: 1.0,
  wFar: 1,
  mKnee: 1.0,
  mScale: 1,
  mMix: 0.6,
  mDeep: 0.8,
};
//
export const TRIM = { 0: -0.16, 7.5: -0.35, 12.5: -0.12, 16: 0.02, 18.5: 0.0001, 24.7: 0.18, 26.8: 0.11 };
const KEYS = Object.keys(MASS);
const NV = 4096,
  HEAD = 24,
  MAXC = (NV - HEAD) * 16,
  FINE = 48000;
const K = (n) => {
  const i = KEYS.indexOf(n);
  if (i < 0) throw new Error(n);
  return `bitcast<f32>(x_mass_U[${i >> 2}].${'xyzw'[i & 3]})`;
};

export function massBinding(dev, eng) {
  const buf = new ArrayBuffer(NV * 16),
    F = new Float32Array(buf),
    U = new Uint32Array(buf);
  const ub = dev.createBuffer({ size: NV * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  KEYS.forEach((k, i) => (F[i] = MASS[k]));
  dev.queue.writeBuffer(ub, 0, buf);
  eng.xMass = { ub, F, U, buf, stats: { shaders: [] } };
  globalThis.__mass = eng.xMass;
  return { binding: 31, layout: { buffer: {} }, resource: { buffer: ub } };
}
export function massWatch(eng) {
  const X = eng.xMass;
  if (!X) return;
  KEYS.forEach((k, i) =>
    eng.params.watch('leaf.' + k, MASS[k], (x) => {
      if (X.F[i] !== Math.fround(x)) {
        X.F[i] = x;
        eng.device.queue.writeBuffer(X.ub, 0, X.buf, 0, 128);
        eng.reset = true;
      }
    }),
  );
}

const hs = (i, j) => {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const vn = (x, z) => {
  const i = Math.floor(x),
    j = Math.floor(z);
  let u = x - i,
    v = z - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hs(i, j),
    b = hs(i + 1, j),
    c = hs(i, j + 1),
    d = hs(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
//
export function broadField(P, sun, box, maxc, c0 = 10) {
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / hl,
    sz = sun[2] / hl,
    n = P.length / 4;
  //
  const lean = (vx, vz) => {
    const al = sx * vx + sz * vz,
      x = sx - vx * al * 0.6,
      z = sz - vz * al * 0.6,
      l = Math.hypot(x, z);
    return [x / l, z / l];
  };
  const dA = lean(-0.92, -0.39),
    dB = lean(-0.1, -0.99);
  let [x0, z0, x1, z1] = box || [1e9, 1e9, -1e9, -1e9];
  if (!box)
    for (let i = 0; i < n; i++) {
      const x = P[i * 4],
        z = P[i * 4 + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
  if (!n) return null;
  let c = c0,
    W,
    H,
    pad;
  for (;;) {
    pad = Math.ceil(120 / c) + 2;
    W = Math.ceil((x1 - x0) / c) + 2 * pad;
    H = Math.ceil((z1 - z0) / c) + 2 * pad;
    if (W * H <= maxc) break;
    c *= 1.05;
  }
  x0 -= pad * c;
  z0 -= pad * c;
  const M = W * H,
    sc = 10 / c,
    R = (r) => Math.max(1, Math.round(r * sc));
  const A0 = new Float32Array(M),
    A1 = new Float32Array(M);
  for (let i = 0; i < n; i++) {
    const o = i * 4,
      a = Math.floor((P[o] - x0) / c),
      b = Math.floor((P[o + 2] - z0) / c);
    if (a < 0 || b < 0 || a >= W || b >= H) continue;
    const k = b * W + a,
      w = (P[o + 3] / 10) * sc * sc;
    A0[k] += w;
    A1[k] += w * (P[o + 1] + P[o + 3]);
  }
  const blur = (a, r) => {
    const b = new Float32Array(M),
      o = new Float32Array(M);
    for (let j = 0; j < H; j++) {
      let s = 0;
      const row = j * W;
      for (let i = 0; i <= r; i++) s += a[row + i];
      for (let i = 0; i < W; i++) {
        b[row + i] = s;
        if (i + r + 1 < W) s += a[row + i + r + 1];
        if (i - r >= 0) s -= a[row + i - r];
      }
    }
    for (let i = 0; i < W; i++) {
      let s = 0;
      for (let j = 0; j <= r; j++) s += b[j * W + i];
      for (let j = 0; j < H; j++) {
        o[j * W + i] = s;
        if (j + r + 1 < H) s += b[(j + r + 1) * W + i];
        if (j - r >= 0) s -= b[(j - r) * W + i];
      }
    }
    return o;
  };
  const b2 = (a, r) => blur(blur(a, r), r);
  const r1 = R(1),
    r2 = R(3),
    r3 = R(7),
    n1 = ((2 * r1 + 1) / (3 * sc)) ** 2,
    n2 = ((2 * r2 + 1) / (7 * sc)) ** 2;
  const w1 = b2(A0, r1),
    s1 = b2(A1, r1),
    w2 = b2(A0, r2),
    s2 = b2(A1, r2),
    w3 = b2(A0, r3),
    s3 = b2(A1, r3);
  const S1 = new Float32Array(M),
    S2 = new Float32Array(M),
    cov = new Float32Array(M),
    cov2 = new Float32Array(M);
  for (let k = 0; k < M; k++) {
    const far = w3[k] > 1e-3 ? s3[k] / w3[k] : 0,
      g = Math.min(1, w2[k] / (40 * n2)),
      f = Math.min(1, w1[k] / (10 * n1));
    cov[k] = f;
    cov2[k] = g;
    S2[k] = (w2[k] > 1e-3 ? far + (s2[k] / w2[k] - far) * g : far) - 14 * (1 - g);
    S1[k] = (w1[k] > 1e-3 ? S2[k] + (s1[k] / w1[k] - S2[k]) * f : S2[k]) - 6 * (1 - f);
  }
  const at = (i, j) => cl(Math.round(j), 0, H - 1) * W + cl(Math.round(i), 0, W - 1);
  const E = new Float32Array(M),
    Q = new Float32Array(M),
    E2 = new Float32Array(M);
  const f1 = Math.max(1, 2 * sc),
    f2 = Math.max(1.5, 4 * sc);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (cov2[k] <= 0) continue;
      const t = cl((x0 + i * c + 300) / 200, 0, 1);
      let dx = dA[0] + (dB[0] - dA[0]) * t,
        dz = dA[1] + (dB[1] - dA[1]) * t;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl;
      dz /= dl;
      const face = (S, r) =>
        cl((S[at(i - dx * r, j - dz * r)] - S[at(i + dx * r, j + dz * r)]) / (2 * r * c), -0.7, 0.7);
      let occ = 0;
      for (let s = 3; s <= 12; s++) {
        const q = at(i + dx * s * sc, j + dz * s * sc);
        if (cov[q] > 0.3) occ = Math.max(occ, (S1[q] - S1[k]) / (s * 10) - 0.2);
      }
      const e = 0.8 * face(S1, f1) + 1.6 * face(S2, f2) + cl((S1[k] - S2[k]) / 25, -0.4, 0.4) - cl(occ, 0, 0.5);
      const w = Math.max(cov[k], 0.05 * cov2[k]);
      Q[k] = w;
      E[k] = e * w;
      E2[k] = e * e * w;
    }
  const wq = b2(Q, R(4)),
    we = b2(E, R(4)),
    we2 = b2(E2, R(4)),
    Z = new Float32Array(M),
    ZW = new Float32Array(M);
  for (let k = 0; k < M; k++) {
    if (Q[k] <= 0 || wq[k] < 1e-3) continue;
    const mu = we[k] / wq[k],
      sd = Math.max(0.08, Math.sqrt(Math.max(0, we2[k] / wq[k] - mu * mu))),
      e = E[k] / Q[k];
    Z[k] = cl((e - mu) / sd, -2.5, 2.5) * Q[k];
    ZW[k] = Q[k];
  }
  const zb = blur(Z, 1),
    zw = blur(ZW, 1);
  let ss = 0,
    sw = 0;
  for (let k = 0; k < M; k++) {
    Z[k] = zw[k] > 1e-3 ? zb[k] / zw[k] : 0;
    ss += Z[k] * Z[k] * Q[k];
    sw += Q[k];
  }
  const g = 1 / Math.max(0.3, Math.sqrt(ss / Math.max(sw, 1e-3)));
  //
  const clump = (x, z) => {
    const u = (x * 0.8 - z * 0.6) / 34,
      v = (x * 0.6 + z * 0.8) / 34;
    return vn(u, v) * 0.7 + vn(u * 2.1 + 7.3, v * 2.1 + 7.3) * 0.3;
  };
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (zw[k] <= 1e-3) continue;
      const x = x0 + (i + 0.5) * c,
        z = z0 + (j + 0.5) * c;
      const w = cl(
        (clump(x - sx * 10, z - sz * 10) - clump(x + sx * 10, z + sz * 10)) * 4 + (clump(x, z) - 0.5) * 4,
        -2.5,
        2.5,
      );
      Z[k] = cl((Z[k] * g + 0.8 * w) / 1.25, -2.5, 2.5);
    }
  const at2 = (x, z) => {
    const fx = cl((x - x0) / c - 0.5, 0, W - 2),
      fz = cl((z - z0) / c - 0.5, 0, H - 2),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * W + i;
    return (Z[k] * (1 - u) + Z[k + 1] * u) * (1 - v) + (Z[k + W] * (1 - u) + Z[k + W + 1] * u) * v;
  };
  return { x0, z0, c, W, H, Z, at: at2 };
}

export function massUpload(ctx, P, views = []) {
  const X = ctx.engine?.xMass;
  if (!X) return;
  const t0 = performance.now(),
    sun = ctx.layout.SUN_DIR;
  const A = broadField(P, sun, [-1200, -1250, 650, 450], FINE, 10),
    B = broadField(P, sun, null, MAXC - FINE, 30);
  if (!A || !B) return;
  const bytes = new Uint8Array(X.buf, HEAD * 16);
  const put = (G, h, off) => {
    X.F.set([G.x0, G.z0, 1 / G.c, 1], h);
    X.U[h + 4] = G.W;
    X.U[h + 5] = G.H;
    X.U[h + 6] = off;
    for (let k = 0; k < G.Z.length; k++) bytes[off + k] = Math.round((G.Z[k] / 5 + 0.5) * 255);
  };
  put(A, 32, 0);
  put(B, 40, FINE);
  //
  X.F.fill(0, 48, 96);
  X.stats.shots = [];
  const n = P.length / 4,
    step = Math.max(1, Math.floor(n / 30000));
  views.slice(0, 12).forEach((S, si) => {
    let w = 0,
      m = 0,
      m2 = 0;
    for (const cam of S.cams)
      for (let i = 0; i < n; i += step) {
        const o = i * 4,
          h = P[o + 3],
          dx = P[o] - cam.p[0],
          dy = P[o + 1] + h * 0.5 - cam.p[1],
          dz = P[o + 2] - cam.p[2];
        const d = dx * cam.f[0] + dy * cam.f[1] + dz * cam.f[2];
        if (d < 5 || d > 1500) continue;
        if (
          Math.abs(dx * cam.r[0] + dz * cam.r[2]) > d * cam.th * 1.78 ||
          Math.abs(dx * cam.u[0] + dy * cam.u[1] + dz * cam.u[2]) > d * cam.th
        )
          continue;
        const wt = Math.min((h / d) ** 2, 0.05),
          v = A.at(P[o], P[o + 2]);
        w += wt;
        m += wt * v;
        m2 += wt * v * v;
      }
    const mu = w > 0 ? m / w : 0,
      sd = w > 0 ? Math.sqrt(Math.max(0, m2 / w - mu * mu)) : 1;
    X.F.set(
      [
        si === Math.min(views.length, 12) - 1 ? 1e9 : S.t1,
        cl(mu, -1.5, 1.5),
        cl(1 / Math.max(sd, 0.3), 0.8, 1.8),
        10 + (TRIM[S.t0] || 0),
      ],
      48 + si * 4,
    );
    X.stats.shots.push([+mu.toFixed(2), +sd.toFixed(2)]);
  });
  ctx.device.queue.writeBuffer(X.ub, 128, X.buf, 128);
  Object.assign(X.stats, { n: P.length / 4, c: A.c, c2: B.c, ms: (X.stats.ms || 0) + performance.now() - t0 });
}

export const MASS_DECL = `@group(0) @binding(31) var<uniform> x_mass_U: array<vec4u, ${NV}>;
fn xmClear() -> f32 { return ${K('wClear')}; }
fn xmWater() -> vec4f { return bitcast<vec4f>(x_mass_U[4]); }
`;

export const MASS_WGSL =
  MASS_DECL +
  `
fn xmCell(k: u32) -> f32 { let w = k >> 2u; let v = x_mass_U[${HEAD}u + (w >> 2u)][w & 3u]; return f32((v >> ((k & 3u) * 8u)) & 255u) / 255.0 * 5.0 - 2.5; }
fn xmHash(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn xmNoise(p: vec2f) -> f32 { let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(xmHash(i), xmHash(i + vec2f(1.0, 0.0)), u.x), mix(xmHash(i + vec2f(0.0, 1.0)), xmHash(i + vec2f(1.0, 1.0)), u.x), u.y); }
fn xmGrid(p: vec2f, h: u32) -> vec2f {
  let g = bitcast<vec4f>(x_mass_U[h]); if (g.w < 0.5) { return vec2f(0.0); }
  let D = x_mass_U[h + 1u]; let W = D.x; let sz = vec2f(f32(D.x) - 2.0, f32(D.y) - 2.0);
  let f0 = (p - g.xy) * g.z - 0.5; let f = clamp(f0, vec2f(0.0), sz);
  let i = vec2u(f); let t = f - vec2f(i); let k = D.z + i.y * W + i.x;
  let e = min(min(f0.x, f0.y), min(sz.x - f0.x, sz.y - f0.y)) / g.z;
  return vec2f(mix(mix(xmCell(k), xmCell(k + 1u), t.x), mix(xmCell(k + W), xmCell(k + W + 1u), t.x), t.y), smoothstep(60.0, 160.0, e));
}
fn xmField(p: vec2f) -> f32 { let a = xmGrid(p, 8u); if (a.y >= 1.0) { return a.x; } return mix(xmGrid(p, 10u).x, a.x, a.y); }
fn xmShot() -> vec4f {
  for (var i = 0u; i < 12u; i++) { let s = bitcast<vec4f>(x_mass_U[12u + i]); if (s.w < 0.5) { break; } if (frame.camPos.w < s.x) { return vec4f(s.y, s.z, s.w - 10.0, 0.0); } }
  return vec4f(0.0, 1.0, 0.0, 0.0);
}
// x: mass exposure, y: stand hue -1..1, z: sun reaching the tree, w: reach
fn xmTree(p: vec3f, h: f32, sunv: f32) -> vec4f {
  let q = p.xz; let sh = xmShot();
  var z = (xmField(q) - sh.x) * mix(1.0, sh.y, ${K('mScale')});
  z = 1.6 * tanh(z * 1.8 / 1.6);
  let r = vec2f(q.x * 0.6 + q.y * 0.8, q.y * 0.6 - q.x * 0.8);
  let own = xmHash(floor(q * 2.0)) - 0.5;
  let hue = clamp((xmNoise(r / 30.0 + 3.1) - 0.5) * 3.6 + (xmNoise(r / 11.0 + 9.7) - 0.5) * 1.8 + own * 0.6, -1.0, 1.0);
  let d = distance(p, frame.camPos.xyz);
  return vec4f(z, hue, saturate(sunv * 1.4), 1.0 - 0.5 * smoothstep(1000.0, 2400.0, d));
}
// m: xmTree. form: 0..1, flank and height inside the crown. rel: -1..1 bough relief.
fn xmApply(c: vec3f, m: vec4f, larch: bool, form: f32, rel: f32) -> vec3f {
  let on = ${K('mass')}; if (on <= 0.0) { return c; }
  let E = max(lum(frame.sunE.rgb), 1e-3);
  let y0 = max(lum(c), 1e-6) / E;
  let piv = select(0.012, 0.06, larch);
  let sv = m.z;
  // single crowns give up some of their own contrast to the mass
  let calm = ${K('mCalm')} * sv * m.w;
  var o = c * clamp(pow(max(y0, piv * 0.1) / piv, -calm), 0.6, 1.7);
  if (larch) {
    // ochre, amber, russet
    let early = frame.camPos.w < 18.5;
    let h = m.y; let hk = ${K('mHue')} * mix(0.7, 1.0, m.w) * select(1.0, ${K('mHueE')}, early);
    let yo = lum(o);
    let ochre = vec3f(1.0, 0.72, 0.20); let amber = select(vec3f(1.0, 0.58, 0.13), vec3f(1.0, 0.62, 0.15), early); let russet = select(vec3f(1.0, 0.46, 0.10), vec3f(1.0, 0.53, 0.11), early);
    var t = select(mix(amber, ochre, -h), mix(amber, russet, h), h > 0.0);
    t /= lum(t);
    let val = select(mix(1.0, 1.1, -h), mix(1.0, 0.88, h), h > 0.0);
    let own = o / max(yo, 1e-6);
    o = mix(own, t, saturate(${K('mMix')} * hk)) * yo * mix(1.0, val * 1.04, saturate(hk));
  }
  let ms = select(${K('mFir')}, ${K('mLarch')}, larch) * mix(${K('mShade')}, 1.0, sv) * m.x * m.w * select(1.0, ${K('mEarly')}, frame.camPos.w < 18.5);
  let st = select(${K('mBot')} * tanh(ms / ${K('mBot')}), ${K('mTop')} * tanh(ms / ${K('mTop')}), ms > 0.0);
  let mw = clamp(st, -1.5, 1.0) * ${K('mWarm')};
  let g = select(${K('mGain')}, ${K('mLGain')}, larch) * mix(0.5, 1.0, sv) * m.w;
  o *= exp2(st + g + xmShot().z * ${K('mTrim')} * m.w) * vec3f(1.0 + 0.03 * mw, 1.0, 1.0 - 0.08 * mw);
  let y1 = lum(o) / E;
  if (larch) {
    let kn = max(${K('mKnee')}, y0);
    if (y1 > kn) { let x = (y1 - kn) / kn; o *= (kn * (1.0 + x / (1.0 + 2.0 * x))) / y1; }
    let deep = 1.0 - smoothstep(0.002, 0.012 * ${K('mDeep')}, y1);
    o += vec3f(1.25, 0.95, 0.7) * E * 0.004 * deep * (0.4 + 1.0 * form) * ${K('mOpen')} * mix(1.0, 0.4, sv);
  } else {
    // open, coloured form in the darkest conifer shade
    let deep = 1.0 - smoothstep(0.0015, 0.010 * ${K('mDeep')}, y1);
    let f = saturate(form + 0.25 * rel);
    let tint = mix(vec3f(0.95, 1.05, 0.72), vec3f(0.72, 1.06, 1.18), f);
    o += tint * E * 0.004 * deep * (0.2 + 1.8 * f * f) * ${K('mOpen')} * mix(1.3, 0.5, sv);
  }
  return mix(c, max(o, vec3f(0.0)), saturate(on));
}
`;
