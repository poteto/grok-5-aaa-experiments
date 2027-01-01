export const MODE = 'rich';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
const H2 = (i, j, s) => {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function vn(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  return mix(mix(H2(i, j, s), H2(i + 1, j, s), a), mix(H2(i, j + 1, s), H2(i + 1, j + 1, s), a), b);
}
const fbm = (x, y, s = 0, o = 3) => {
  let t = 0,
    a = 0.5,
    n = 0;
  for (let k = 0; k < o; k++) {
    t += a * vn(x, y, s + k);
    n += a;
    const q = 1.7 * x - 1.1 * y + 5.3;
    y = 1.1 * x + 1.7 * y + 1.7;
    x = q;
    a *= 0.5;
  }
  return t / n;
};

const cell = { id: 0, x: 0, z: 0, d: 0, e: 0 };
function vor(x, z, s) {
  const i = Math.floor(x - 0.5),
    j = Math.floor(z - 0.5);
  let d1 = 9,
    bi = 0,
    bj = 0;
  for (let b = 0; b <= 1; b++)
    for (let a = 0; a <= 1; a++) {
      const h = H2(i + a, j + b, s),
        cx = i + a + 0.2 + 0.6 * h,
        cz = j + b + 0.2 + 0.6 * ((h * 977.13) % 1),
        d = (cx - x) * (cx - x) + (cz - z) * (cz - z);
      if (d < d1) {
        d1 = d;
        bi = i + a;
        bj = j + b;
      }
    }
  cell.d = Math.sqrt(d1);
  cell.id = H2(bi, bj, s + 2);
  cell.e = H2(bi, bj, s + 3);
  cell.x = H2(bi, bj, s + 4);
  return cell;
}

export const TUNE = {
  clear: 0.06,
  tiers: 1.0,
  contrast: 1.0,
  sharpen: 0.3,
  skirt: 0.68,
  crown: 1.25,
  tip: 0.14,
  gain: 0.95,
  gainSun: 0.92,
  farA: 0.86,
  farS: 0.74,
  vary: 1.0,
  colour: 1.0,
  light: 1.2,
  dead: 0.45,
};

const FORMS = [
  { name: 'mature', tiers: 9, pull: 0.26, lop: 0.07, top: 0.95, low: 1.18, gaps: 0.07, lift: 0, cone: 0.6 },
  { name: 'old', tiers: 7, pull: 0.34, lop: 0.15, top: 1.0, low: 1.15, gaps: 0.14, lift: 0, cone: 0.4 },
  { name: 'young', tiers: 10, pull: 0.24, lop: 0.05, top: 0.9, low: 1.2, gaps: 0.03, lift: -0.08, cone: 0.65 },
];

function derive(m, src, form, seed) {
  if (/flag/.test(m.name || '')) form = { ...form, lop: 0, gaps: 0.04, top: 1, low: 1, cone: 0.3 };
  else if (/flat/.test(m.name || '')) form = { ...form, cone: form.cone * 0.6 };
  const n = m.count,
    D = new Float32Array(src.subarray(m.first * 16, (m.first + n) * 16)),
    R = rng(seed);
  const pine = m.kind === 'pine';
  let y0 = 1,
    y1 = 0,
    cx = 0,
    cz = 0,
    nl = 0;
  for (let k = 0; k < n; k++) {
    const o = k * 16;
    if (D[o + 13] >= 4) continue;
    const y = (D[o + 1] + D[o + 5]) / 2;
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
    cx += D[o];
    cz += D[o + 2];
    nl++;
  }
  if (nl < 100) return null;
  cx /= nl;
  cz /= nl;
  const span = Math.max(0.2, y1 - y0);
  const PB = 16,
    prof = new Float32Array(PB);
  for (let k = 0; k < n; k++) {
    const o = k * 16;
    if (D[o + 13] >= 4) continue;
    const b = clamp((((D[o + 5] - y0) / span) * PB) | 0, 0, PB - 1);
    prof[b] = Math.max(prof[b], Math.hypot(D[o + 4] - cx, D[o + 6] - cz));
  }
  for (let b = 1; b < PB; b++) if (!prof[b]) prof[b] = prof[b - 1];
  for (let b = PB - 2; b >= 0; b--) if (!prof[b]) prof[b] = prof[b + 1];
  const T = Math.max(4, Math.round(form.tiers * (pine ? 0.8 : 1.1) * (0.6 + 0.5 * span)));
  const edge = [0];
  for (let t = 0; t < T; t++) edge.push(edge[t] + (0.7 + 0.6 * R()) * (1.25 - 0.5 * (t / T)));
  for (let t = 0; t <= T; t++) edge[t] /= edge[T];
  const S = pine ? 5 : 6,
    B = [];
  for (let t = 0; t < T; t++)
    for (let s = 0; s < S; s++)
      B.push({
        reach: 0.86 + 0.28 * R(),
        gone: t < T - 2 && R() < form.gaps,
        tone: R(),
        lit: 0.85 + 0.3 * R(),
        droop: (R() - 0.5) * 0.9,
      });
  const twist = Array.from({ length: T }, () => R() * 6.283),
    la = R() * 6.283,
    lx = Math.cos(la),
    lz = Math.sin(la);
  const pull = form.pull * TUNE.tiers,
    K = TUNE.contrast;
  const lift = (form.lift - (y0 > 0.2 ? 0.2 : 0)) * span;
  let pmax = 0;
  for (let b = 0; b < PB; b++) pmax = Math.max(pmax, prof[b]);
  const coneK = new Float32Array(PB);
  for (let b = 0; b < PB; b++) {
    const u = (b + 0.5) / PB,
      want = pmax * (0.12 + 1.15 * Math.pow(1 - u, 0.9));
    coneK[b] = mix(1, clamp(want / Math.max(prof[b], 0.02), 0.6, 1.1), form.cone * ss(0.4, 0.7, u));
  }
  const coneAt = (u) => {
    const x = clamp(u * PB - 0.5, 0, PB - 1.001),
      b = x | 0;
    return mix(coneK[b], coneK[b + 1], x - b);
  };
  const shape = (x, y, z) => {
    const u = clamp((y - y0) / span),
      dx = x - cx,
      dz = z - cz,
      r = Math.hypot(dx, dz) || 1e-5;
    const side = (dx * lx + dz * lz) / r;
    return {
      u,
      dx,
      dz,
      r,
      k:
        mix(form.low, form.top, u * u * 0.6 + u * 0.4) *
        coneAt(u) *
        (1 + form.lop * side * ss(0, 0.3, u) * (1 - ss(0.6, 0.95, u))),
    };
  };
  const tierOf = (u) => {
    let t = 0;
    while (t < T - 1 && u > edge[t + 1]) t++;
    return t;
  };
  let a0 = 0,
    a1 = 0,
    s0 = 0,
    s1 = 0,
    wsum = 0;
  const rec = new Float32Array(n * 2);
  for (let k = 0; k < n; k++) {
    const o = k * 16,
      leaf = D[o + 13] < 4;
    const mx = (D[o] + D[o + 4]) / 2,
      my = (D[o + 1] + D[o + 5]) / 2,
      mz = (D[o + 2] + D[o + 6]) / 2;
    const q = shape(mx, my, mz),
      pr = Math.max(0.03, prof[clamp((q.u * PB) | 0, 0, PB - 1)]);
    if (!leaf && (q.r < 0.03 || my < y0)) continue;
    const ang = Math.atan2(q.dz, q.dx),
      out = clamp(q.r / pr);
    const uu = clamp(q.u + ((out * 0.5 + 0.7 * Math.sin(ang * 3 + la + q.u * 7)) / T) * 0.8);
    const t = tierOf(uu),
      th = edge[t + 1] - edge[t],
      f = clamp((uu - edge[t]) / th);
    const s = Math.floor((((((ang + twist[t]) / 6.2832) % 1) + 1) % 1) * S) % S,
      b = B[t * S + s];
    const calm = 1 - 0.7 * ss(0.6, 0.95, q.u);
    let reach = mix(1, b.reach, ss(0.1, 0.7, out) * calm);
    let shift = 0;
    if (b.gone && out > 0.4) {
      if (!leaf) reach *= 0.45;
      else if (t > 0) shift = -th * 0.7;
      else reach *= 0.6;
    }
    const g = 0.5 + (f - 0.5) * (1 - pull * calm * ss(0.15, 0.6, out) * (t === T - 1 ? 0.4 : 1));
    const dy = ((g - f) * th + shift + b.droop * th * out * 0.5 * calm) * span + lift * (1 - q.u);
    const kk = Math.min(q.k * reach, Math.max(1, (m.radius * 1.02) / q.r));
    if (!leaf) {
      for (const e of [o, o + 4]) {
        const w = ss(0.02, 0.08, Math.hypot(D[e] - cx, D[e + 2] - cz)),
          k2 = mix(1, Math.min(kk, 1.05) * 0.95, w);
        D[e] = cx + (D[e] - cx) * k2;
        D[e + 2] = cz + (D[e + 2] - cz) * k2;
        D[e + 1] += dy * w;
      }
      continue;
    }
    for (const e of [o, o + 4]) {
      D[e] = cx + (D[e] - cx) * kk;
      D[e + 2] = cz + (D[e + 2] - cz) * kk;
      D[e + 1] += dy;
    }
    const fat = 1.05 + 0.1 * pull * out + 0.25 * ss(0.7, 1, q.u);
    D[o + 3] *= fat;
    D[o + 7] *= fat;
    const top = ss(0.15, 0.95, f),
      tip = ss(0.45, 1.0, out);
    const ka = mix(1, (0.6 + 0.8 * top) * (0.7 + 0.55 * tip) * b.lit * (0.75 + 0.6 * q.u), K);
    const ks = mix(1, (0.55 + 0.9 * top) * (0.7 + 0.65 * tip) * b.lit * (0.8 + 0.5 * q.u), K);
    rec[k * 2] = ka;
    rec[k * 2 + 1] = ks;
    const w = 0.15 + out * out;
    wsum += w;
    a0 += D[o + 12] * w;
    a1 += D[o + 12] * ka * w;
    const sv = D[o + 8] + D[o + 9] + D[o + 10] + D[o + 11];
    s0 += sv * w;
    s1 += sv * ks * w;
    D[o + 15] = clamp(0.65 * b.tone + 0.35 * D[o + 15] + (tip - 0.5) * 0.2);
  }
  const na = (a0 / Math.max(a1, 1e-6)) * TUNE.gain,
    ns = (s0 / Math.max(s1, 1e-6)) * TUNE.gainSun;
  let rad = 0.02,
    lo = m.y0;
  for (let k = 0; k < n; k++) {
    const o = k * 16;
    if (D[o + 13] < 4) {
      D[o + 12] = Math.min(1.0, D[o + 12] * rec[k * 2] * na);
      for (let c = 8; c < 12; c++) D[o + c] = Math.min(1.0, D[o + c] * rec[k * 2 + 1] * ns);
    }
    rad = Math.max(rad, Math.hypot(D[o], D[o + 2]) + D[o + 3], Math.hypot(D[o + 4], D[o + 6]) + D[o + 7]);
    lo = Math.min(lo, D[o + 1], D[o + 5]);
  }
  return {
    D,
    rad: Math.min(rad, m.radius * 1.03),
    y0: Math.max(lo, -0.1),
    y0c: y0,
    meanA: (a0 / wsum) * TUNE.gain,
    meanS: (s0 / wsum / 4) * TUNE.gainSun,
  };
}

export function crowns(models, data, total) {
  const cheap = MODE === 'cheap',
    t0 = performance.now(),
    base = models.length,
    map = [],
    parts = [data];
  if (MODE !== 'rich' && !cheap) throw new Error('forest detail: unknown mode ' + MODE);
  let at = total;
  for (let i = 0; i < base; i++) {
    const m = models[i];
    map.push([]);
    if (m.kind !== 'fir' && m.kind !== 'pine' && m.kind !== 'young') continue;
    const twin = i > 0 && models[i - 1].species === m.species;
    if (cheap && twin) {
      map[i] = map[i - 1];
      continue;
    }
    const forms = m.kind === 'young' ? [2] : [twin ? 1 : 0];
    for (const fi of forms) {
      const d = derive(m, data, FORMS[fi], 101 + i * 7 + fi);
      if (!d) continue;
      map[i].push(models.length);
      models.push({
        ...m,
        look: m.look,
        first: at,
        radius: d.rad,
        y0: d.y0,
        src: i,
        form: FORMS[fi].name,
        grow: d.rad / m.radius,
        vd: [cheap ? 0.001 : TUNE.sharpen, d.meanA, d.meanS, clamp(d.y0c)],
      });
      parts.push(d.D);
      at += m.count;
    }
  }
  const out = new Float32Array(at * 16);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  if (at === total) throw new Error('forest detail: no conifer models to derive crowns from');
  return { data: out, total: at, map, base, ms: Math.round(performance.now() - t0) };
}

const q4 = (x) => clamp(Math.round((x * 0.5 + 0.5) * 15), 0, 15);
export const pack = (tint, val, hue, sun) => clamp(tint, 0, 0.999) + 2 * (1 + q4(val) + 16 * q4(hue) + 256 * q4(sun));

export function replant(W, P, models, CR, cfg, film) {
  const t0 = performance.now(),
    cheap = MODE === 'cheap';
  if (!P.ctx || !P.grid) throw new Error('forest detail: place() returned no site context');
  const src = P.trees,
    N = src.length,
    { N: G, C, X0, seen, hgt, age, slope } = P.grid,
    X = P.ctx;
  const R = rng((cfg.seed || 5) + 4242);
  const has = (k) => !!(W.layers && W.layers[k]);
  const Q = (k, d = 0) => (has(k) ? (x, z) => W.sample(k, x, z) : () => d);
  const qDeb = Q('debris'),
    qDr = Q('drain'),
    qSh = Q('shelter', 0.5),
    qAsh = Q('ash'),
    qHard = Q('hardness', 0.5),
    qEro = Q('erosion'),
    qCav = Q('cavity'),
    qOld = Q('oldFlow');
  const gi = (x) => clamp(Math.floor((x - X0) / C), 0, G - 1),
    gx = (i) => X0 + (i + 0.5) * C;
  const bil = (A, x, z) => {
    const fx = clamp((x - X0) / C - 0.5, 0, G - 1.001),
      fz = clamp((z - X0) / C - 0.5, 0, G - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * G + i;
    return mix(mix(A[k], A[k + 1], u), mix(A[k + G], A[k + G + 1], u), v);
  };
  const wind = W.wind || [0.8, 0.6],
    wl = Math.hypot(wind[0], wind[1]) || 1,
    wx = wind[0] / wl,
    wz = wind[1] / wl;
  const sun = cfg.sun || [-0.9, 0.3, -0.2],
    shl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / shl,
    sz = sun[2] / shl;
  const toYoung = X.toYoung,
    lava = X.lava;
  const live = new Uint8Array(N),
    cellOf = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    const t = src[i];
    cellOf[i] = gi(t.z) * G + gi(t.x);
    if (t.hero || t.kind === 'shrub') continue;
    live[i] = 1;
  }
  const occ = new Float32Array(G * G);
  for (let i = 0; i < N; i++) occ[cellOf[i]] += 1;
  const blur = (A, r) => {
    const T = new Float32Array(G * G),
      O = new Float32Array(G * G),
      w = 1 / (2 * r + 1);
    for (let j = 0; j < G; j++) {
      let s = 0;
      const o = j * G;
      for (let i = -r; i <= r; i++) s += A[o + clamp(i, 0, G - 1)];
      for (let i = 0; i < G; i++) {
        T[o + i] = s * w;
        s += A[o + Math.min(G - 1, i + r + 1)] - A[o + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < G; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += T[clamp(j, 0, G - 1) * G + i];
      for (let j = 0; j < G; j++) {
        O[j * G + i] = s * w;
        s += T[Math.min(G - 1, j + r + 1) * G + i] - T[Math.max(0, j - r) * G + i];
      }
    }
    return O;
  };
  const near = blur(occ, 1),
    wide = blur(occ, 4),
    hS = blur(hgt, 3);
  const F = {
    chute: new Float32Array(G * G),
    rock: new Float32Array(G * G),
    young: new Float32Array(G * G),
    gap: new Float32Array(G * G),
    expo: new Float32Array(G * G),
    moist: new Float32Array(G * G),
    heat: new Float32Array(G * G),
    dx: new Float32Array(G * G),
    dz: new Float32Array(G * G),
    ash: new Float32Array(G * G),
    s1: new Float32Array(G * G),
    s2: new Float32Array(G * G),
    s3: new Float32Array(G * G),
    lobe: new Float32Array(G * G),
    open: new Float32Array(G * G),
    kill: new Float32Array(G * G),
    merit: new Float32Array(G * G),
    cause: new Uint8Array(G * G),
  };
  const RING = [2, 1, 0, -1, -2, -1, 0, 1].map((a, n) => a + G * [0, 1, 2, 1, 0, -1, -2, -1][n]);
  const cells = [];
  const site = (k) => {
    const i = k % G,
      j = (k / G) | 0;
    const x = gx(i),
      z = gx(j),
      sl = slope[k];
    const ddx = (hS[k + 1] - hS[k - 1]) / (2 * C),
      ddz = (hS[k + G] - hS[k - G]) / (2 * C),
      dl = Math.hypot(ddx, ddz) || 1;
    F.dx[k] = -ddx / dl;
    F.dz[k] = -ddz / dl;
    const cav = qCav(x, z),
      rel = (hgt[k] - hS[k]) / 6,
      deb = qDeb(x, z),
      dr = qDr(x, z),
      sh = qSh(x, z),
      hard = qHard(x, z),
      ero = qEro(x, z),
      ash = qAsh(x, z),
      a = age[k];
    const steep = ss(0.15, 0.55, sl);
    F.chute[k] =
      (ss(0.05, -0.5, cav) * 0.8 + ss(0, -1.2, rel) * 0.6 + ss(0.05, 0.25, dr) * 0.7 + ss(0.2, 0.9, ero) * 0.6) *
      (0.25 + steep);
    F.rock[k] =
      (ss(0.0, 0.4, cav) * 0.8 + ss(0.2, 1.2, rel) * 0.7) * (0.4 + 0.8 * ss(0.4, 0.9, hard)) * (0.3 + steep) +
      ss(0.6, 1, deb) * 0.35 * steep +
      ss(0.55, 0.85, sl) * 0.6;
    const ty = toYoung ? toYoung[k] : 1e4,
      ld = lava ? lava[k] : 1e4;
    F.young[k] = ss(0.95, 0.5, a) + ss(120, 20, ty) * 0.6;
    F.heat[k] = Math.max(ss(700, 300, ld), ss(160, 30, ty) * 0.8, ss(0.55, 0.8, ash) * 0.6);
    F.expo[k] = clamp(
      0.5 * (1 - sh) + 0.5 * ss(-0.2, 0.4, cav) + 0.3 * ss(0, 1, rel) + 0.25 * -(F.dx[k] * wx + F.dz[k] * wz) * steep,
    );
    F.moist[k] = clamp(0.5 * sh + 0.4 * ss(0.1, -0.4, cav) + 0.5 * ss(0.01, 0.15, dr) - 0.2 * ss(0.3, 0.7, sl));
    F.ash[k] = ash + 0.3 * qOld(x, z);
    const u = (x * wx + z * wz) / 95,
      v = (-x * wz + z * wx) / 50;
    F.gap[k] = fbm(u, v, 61, 2) + 0.12 * (F.expo[k] - 0.5);
    const st = vor((x + (vn(x / 90, z / 90, 5) - 0.5) * 80) / 150, (z + (vn(x / 90, z / 90, 6) - 0.5) * 80) / 150, 300);
    F.s1[k] = clamp(st.id * 0.7 + 0.15 + (vn(x / 400, z / 400, 33) - 0.5) * 0.8);
    F.s2[k] = st.e;
    F.s3[k] = st.x;
    F.kill[k] = ss(0.72, 0.85, vn(x / 60, z / 60, 77));
    let empty = 0;
    for (let n = 0; n < 8; n++) if (occ[k + RING[n]] === 0) empty++;
    F.open[k] = empty;
    if (empty >= 2 || ty < 140) F.lobe[k] = fbm(x / 70, z / 70, 91, 2) * 0.75 + vn(x / 24, z / 24, 95) * 0.25;
    else F.lobe[k] = 0.5;
    if (occ[k] > 0) cells.push(k);
  };
  for (let k = 0; k < G * G; k++)
    if (occ[k] > 0 && k % G > 1 && k % G < G - 2 && k >= 2 * G && k < G * (G - 2)) site(k);
  const QC = new Map();
  const quant = (A, q) => {
    let s = QC.get(A);
    if (!s) {
      const L = [];
      for (let i = 0; i < N; i += 23) if (live[i]) L.push(A[cellOf[i]]);
      QC.set(A, (s = Float32Array.from(L).sort()));
    }
    return s[Math.floor(s.length * q)] || 0;
  };
  const nrm = (A) => {
    const lo = quant(A, 0.5),
      hi = Math.max(lo + 1e-3, quant(A, 0.97));
    return (v) => clamp((v - lo) / (hi - lo), 0, 1.3);
  };
  const densLo = quant(wide, 0.2),
    densHi = Math.max(densLo + 1e-3, quant(wide, 0.55));
  const mMoist = quant(F.moist, 0.5);
  const nC = nrm(F.chute),
    nR = nrm(F.rock),
    nY = nrm(F.young),
    nG = nrm(F.gap);
  for (const k of cells) {
    const x = gx(k % G),
      z = gx((k / G) | 0);
    const a = Math.round(Math.atan2(F.dz[k], F.dx[k]) / 0.7854) * 0.7854,
      c = Math.cos(a),
      s = Math.sin(a);
    const c0 =
      nC(F.chute[k]) +
      0.75 * ss(0.25, 0.5, slope[k]) * ss(0.62, 0.85, vn((x * c + z * s) / 160, (-x * s + z * c) / 26, 71));
    const c1 = nR(F.rock[k]),
      c2 = nY(F.young[k]) * 0.8,
      c3 = nG(F.gap[k]) * 1.05;
    let m = c0,
      w = 0;
    if (c1 > m) {
      m = c1;
      w = 1;
    }
    if (c2 > m) {
      m = c2;
      w = 2;
    }
    if (c3 > m) {
      m = c3;
      w = 3;
    }
    F.merit[k] = m - 0.8 * (1 - ss(densLo, densHi, wide[k]));
    F.cause[k] = w;
  }
  const cut = quant(F.merit, 1 - TUNE.clear);
  const merit = new Float32Array(N),
    cause = new Uint8Array(N),
    edgeOf = new Float32Array(N);
  const out = [];
  for (let i = 0; i < N; i++) {
    const t = src[i];
    out.push(
      live[i]
        ? {
            x: t.x,
            y: t.y,
            z: t.z,
            h: t.h,
            w: t.w,
            m: t.m,
            base: -1,
            r: t.r,
            turn: t.turn,
            jit: t.jit,
            tint: t.tint,
            lx: t.lean[0],
            lz: t.lean[1],
            shade: t.shade + 1e-9,
            crowd: t.crowd + 1e-9,
            dry: t.dry + 1e-9,
            kind: t.kind,
            out: 0,
            val: 0.5,
            hue: 0.5,
            lit: 0.5,
          }
        : t,
    );
  }
  const BC = 32,
    key = (i, j) => (i + 2048) * 4096 + (j + 2048),
    bk = new Map();
  const put = (i) => {
    const t = out[i],
      k = key(Math.floor(t.x / BC), Math.floor(t.z / BC));
    let L = bk.get(k);
    if (!L) bk.set(k, (L = []));
    L.push(i);
  };
  const moved = [];
  for (let i = 0; i < N; i++) {
    if (!live[i]) continue;
    const t = out[i],
      k = cellOf[i],
      empty = F.open[k],
      lb = F.lobe[k];
    merit[i] = bil(F.merit, t.x, t.z) + (R() - 0.5) * 0.25;
    cause[i] = F.cause[k];
    edgeOf[i] = empty / 8;
    const ty = toYoung ? toYoung[k] : 1e4;
    const bay =
      (empty >= 3 && empty <= 6 && wide[k] > densLo && lb < 0.36 + 0.08 * edgeOf[i] && R() < 0.8) ||
      (ty < 90 && ty < (0.52 - lb) * 400 && R() < 0.85);
    if (t.kind !== 'snag' && t.kind !== 'krummholz' && (merit[i] > cut || bay)) {
      moved.push(i);
      if (merit[i] <= cut) cause[i] = 4;
    } else put(i);
  }
  const Hg = W.ground || W.height;
  const seat = (x, z, h) => {
    const e = 0.8;
    return Math.min(Hg(x, z), Hg(x + e, z), Hg(x, z + e)) - 0.02 * h - 0.1;
  };
  const ok = X.ok;
  const stats = { moved: 0, kept: 0, outliers: 0, snags: 0, dying: 0, causes: [0, 0, 0, 0, 0] };
  const findNear = (x, z, rad, test) => {
    const ci = Math.floor(x / BC),
      cj = Math.floor(z / BC);
    for (let tries = 0; tries < 8; tries++) {
      const r = rad + ((tries / 3) | 0),
        a = Math.floor(R() * (2 * r + 1)) - r,
        b = Math.floor(R() * (2 * r + 1)) - r;
      const L = bk.get(key(ci + a, cj + b));
      if (!L || !L.length) continue;
      const j = L[(R() * L.length) | 0];
      if (!test || test(j)) return j;
    }
    return -1;
  };
  const host = new Int32Array(N).fill(-1);
  for (const i of moved) {
    const t = out[i];
    const j = findNear(
      t.x,
      t.z,
      1,
      (j) =>
        out[j].kind !== 'snag' &&
        out[j].kind !== 'krummholz' &&
        (cause[i] !== 4 || (edgeOf[j] < 0.3 && (!toYoung || toYoung[gi(out[j].z) * G + gi(out[j].x)] > 60))),
    );
    if (j < 0) {
      stats.kept++;
      put(i);
      continue;
    }
    const h = out[j],
      a = R() * 6.283,
      d = (1.2 + 1.8 * R()) * Math.max(3, h.r);
    let x = h.x + Math.cos(a) * d,
      z = h.z + Math.sin(a) * d;
    const k = gi(z) * G + gi(x);
    if (occ[k] === 0 || !ok(x, z, t.h, t.r, false)) {
      x = h.x + (x - h.x) * 0.4;
      z = h.z + (z - h.z) * 0.4;
      if (!ok(x, z, t.h, t.r, false)) {
        stats.kept++;
        put(i);
        continue;
      }
    }
    t.x = x;
    t.z = z;
    t.y = seat(x, z, t.h);
    host[i] = j;
    cellOf[i] = gi(z) * G + gi(x);
    edgeOf[i] = edgeOf[j];
    stats.moved++;
    stats.causes[cause[i]]++;
    merit[i] = merit[j];
  }
  if (!cheap)
    for (let i = 0; i < N; i++) {
      if (!live[i] || host[i] >= 0 || edgeOf[i] < 0.25 || edgeOf[i] > 0.75) continue;
      const t = out[i];
      if (t.kind === 'snag' || t.kind === 'krummholz') continue;
      if (F.lobe[cellOf[i]] < 0.56 || R() > 0.3) continue;
      const e = 24,
        ox = bil(near, t.x - e, t.z) - bil(near, t.x + e, t.z),
        oz = bil(near, t.x, t.z - e) - bil(near, t.x, t.z + e),
        ol = Math.hypot(ox, oz);
      if (ol < 1e-4) continue;
      const d = 10 + 30 * R() * R() + 6,
        x = t.x + (ox / ol) * d + (R() - 0.5) * 8,
        z = t.z + (oz / ol) * d + (R() - 0.5) * 8;
      if (!ok(x, z, t.h, t.r, true)) continue;
      t.x = x;
      t.z = z;
      t.y = seat(x, z, t.h);
      t.out = 1;
      cellOf[i] = gi(z) * G + gi(x);
      edgeOf[i] = 0.8;
      stats.outliers++;
    }
  const by = (re) => {
    const L = [];
    for (let i = 0; i < CR.base; i++) if (re.test(models[i].name || '')) L.push(i);
    return L;
  };
  const anyK = (k) => {
    const L = [];
    for (let i = 0; i < CR.base; i++) if (models[i].kind === k) L.push(i);
    return L;
  };
  const or = (L, k) => (L.length ? L : anyK(k));
  const SP = {
    spire: or(by(/subalpine/), 'fir'),
    fir: or(by(/red-fir/), 'fir'),
    oldfir: or(by(/ragged/), 'fir'),
    pine: or(by(/ponderosa-pine/), 'pine'),
    black: or(by(/black/), 'pine'),
    flat: or(by(/flat/), 'pine'),
    flag: or(by(/flag/), 'pine'),
    ypine: or(by(/young/), 'young'),
    pole: or(by(/lodgepole/), 'young'),
    snag: or(by(/charred|skeleton/), 'snag'),
    char: or(by(/charred/), 'snag'),
    stub: or(by(/snapped/), 'snag'),
  };
  const pick = (L) => L[(R() * L.length) | 0];
  const area = (t) => models[t.m].radius * t.w * t.h * t.h;
  let A0 = 0,
    A1 = 0;
  const V = TUNE.vary,
    C1 = TUNE.colour,
    KL = TUNE.light,
    KD = TUNE.dead;
  const yHi = [quant(hgt, 0.6), quant(hgt, 0.97) + 1];
  const grow = (i) => {
    if (!live[i]) return;
    const t = out[i],
      m0 = models[t.m];
    if (t.kind === 'krummholz' || t.kind === 'snag') {
      t.val = (R() - 0.5) * 0.6;
      t.hue = 0;
      t.lit = 0;
      return;
    }
    const x = t.x,
      z = t.z,
      k = cellOf[i];
    A0 += area(t);
    const moist = F.moist[k],
      expo = F.expo[k],
      heat = F.heat[k],
      yng = clamp(F.young[k]),
      sl = slope[k],
      high = ss(yHi[0], yHi[1], t.y);
    const rimGap = ss(cut - 0.35, cut, merit[i]),
      edge = ss(0.15, 0.6, edgeOf[i]);
    const sid = F.s1[k],
      sid2 = F.s2[k],
      sid3 = F.s3[k];
    let cid, cd, cid2;
    if (cheap) {
      cid = H2(k, 1, 400);
      cd = 0.4;
      cid2 = (cid * 31.7) % 1;
    } else {
      const cl = vor(x / 26, z / 26, 400);
      cid = cl.id;
      cd = cl.d;
      cid2 = cl.e;
    }
    const vigour = clamp(
      0.55 + 0.5 * (moist - mMoist) - 0.35 * (expo - 0.45) - 0.4 * yng - 0.3 * ss(0.4, 0.8, sl) - 0.3 * high,
    );
    const cohort = clamp(0.6 * sid + 0.4 * vigour);
    const u = R();
    let cls;
    const dom = 0.12 + 0.2 * cohort + 0.15 * edge;
    cls = u < dom ? 2 : u < dom + 0.22 + 0.15 * rimGap + 0.1 * (1 - cohort) ? 0 : 1;
    if (host[i] >= 0 && cls === 2 && R() < 0.6) cls = 0;
    let hm = cls === 2 ? 1.28 + 0.3 * R() : cls === 1 ? 0.9 + 0.22 * R() : 0.55 + 0.25 * R();
    hm *= mix(0.76, 1.2, cohort) * (0.78 + 0.44 * cid) * (1.06 - 0.15 * ss(0.2, 0.8, cd));
    hm *= 1 - 0.18 * rimGap - 0.12 * edge * (1 - cohort);
    if (toYoung && toYoung[k] < 120) hm *= mix(1, mix(0.7, 1.05, F.lobe[k]), ss(120, 30, toYoung[k]));
    if (t.out) hm *= 0.6 + 0.4 * R();
    const was = t.kind === 'fir' ? 0.45 : t.kind === 'pine' ? -0.45 : 0;
    const firP =
      0.6 +
      was +
      1.0 * (moist - mMoist) +
      0.4 * (high - 0.2) +
      0.8 * (sid2 - 0.5) +
      0.5 * (cid2 - 0.5) -
      0.3 * heat -
      0.3 * yng;
    const isFir = firP + (R() - 0.5) * 0.5 > 0.5;
    const old = cohort > 0.55 && cls > 0,
      r2 = R();
    let L;
    if ((cls === 0 && r2 < 0.3) || (t.kind === 'young' && cls < 2 && r2 < 0.7))
      L = isFir && r2 < 0.3 ? SP.pole : SP.ypine;
    else if (yng > 0.5 && r2 < 0.4) L = SP.pole;
    else if (isFir)
      L =
        old && r2 < 0.25
          ? SP.oldfir
          : (high > 0.3 || sid3 < 0.45) && r2 < 0.7
            ? SP.spire
            : r2 < 0.95
              ? SP.fir
              : SP.oldfir;
    else if (expo > 0.65 && (high > 0.3 || sl > 0.5) && r2 < 0.3) L = SP.flag;
    else
      L =
        (old || cls === 2) && r2 < 0.35
          ? SP.flat
          : r2 > 0.95
            ? SP.flag
            : sid3 < 0.5
              ? r2 < 0.7
                ? SP.pine
                : SP.black
              : r2 < 0.7
                ? SP.black
                : SP.pine;
    if (!L.length) L = [t.m];
    const mi = pick(L),
      m1 = models[mi];
    const rel = t.h / m0.height;
    let h = clamp(mix(t.h, m1.height * rel, 0.35) * mix(1, hm, V), t.h * 0.5, t.h * 1.65);
    const wm =
      (cls === 2 ? 1.0 : 1.02) * (1 + 0.12 * edge + 0.08 * rimGap) * (0.88 + 0.24 * R()) * mix(0.95, 1.06, cohort);
    const r0 = m0.radius * t.w,
      r1 = m1.radius * t.w;
    let w = (mix(r1, r0, 0.7) / m1.radius) * mix(1, wm, V);
    w = clamp(Math.max(w, 0.19 / m1.radius), t.w * 0.75, Math.max(t.w * 1.35, 1.3));
    const pocket = F.kill[k] * ss(0.4, 0.7, sid3 + 0.2 * expo);
    const stress = clamp(
      heat * 0.9 +
        pocket +
        ss(0.6, 0.9, expo) * 0.35 +
        (cause[i] === 3 || cause[i] === 1 ? rimGap * 0.4 : 0) +
        (cls === 0 ? 0.08 : 0),
    );
    const pd = (0.004 + 0.16 * stress * stress) * KD,
      roll = R();
    let model = mi;
    if (roll < pd && SP.snag.length) {
      model =
        heat > 0.4 && SP.char.length ? pick(SP.char) : R() < 0.2 && SP.stub.length ? pick(SP.stub) : pick(SP.snag);
      h = Math.max(h, t.h * 0.9);
      if (SP.stub.includes(model)) h *= 0.6;
      w = Math.min(t.w, 1.8);
      stats.snags++;
      t.m = model;
      t.kind = 'snag';
      t.h = h;
      t.w = w;
      t.dry = 0;
      t.r = models[model].radius * h * w * 0.7;
      t.val = 0;
      t.hue = 0;
      t.lit = 0;
      A1 += r0 * t.h * t.h;
      return;
    }
    t.dry = roll < pd * 2.5 ? 0.4 + 0.4 * R() : t.dry;
    if (roll < pd * 2.5) stats.dying++;
    let pickM = mi;
    if (L.length > 1 && !cheap) pickM = L[(old && R() < 0.55) || R() < 0.1 ? 1 : 0];
    const vars = CR.map[pickM];
    model = pickM;
    if (vars.length) model = vars[0];
    t.m = model;
    t.kind = m1.kind;
    t.h = h;
    t.w = w;
    t.base = pickM;
    const ln = 0.01 + 0.03 * expo * (0.3 + high);
    t.lx = wx * ln + (R() - 0.5) * 0.06 + F.dx[k] * 0.02 * sl;
    t.lz = wz * ln + (R() - 0.5) * 0.06 + F.dz[k] * 0.02 * sl;
    t.hue = clamp(
      ((sid3 - 0.5) * 1.3 +
        (mMoist - moist) * 1.2 +
        (isFir ? -0.25 : 0.25) +
        (cid2 - 0.5) * 0.6 +
        (R() - 0.5) * 0.7 +
        heat * 0.4) *
        C1,
      -1,
      1,
    );
    t.val = clamp(
      ((sid2 - 0.5) * 0.9 +
        (cid - 0.5) * 0.8 +
        (R() - 0.5) * 1.1 +
        (cls === 0 ? 0.25 : 0) -
        (cohort - 0.5) * 0.5 +
        (F.ash[k] - 0.35) * 0.6) *
        C1,
      -1,
      1,
    );
    t.lit = clamp(
      ((cid - 0.5) * 1.0 + (R() - 0.5) * 1.0 + (cls - 1) * 0.5 + (F.dx[k] * sx + F.dz[k] * sz) * sl * 1.2) * KL,
      -1,
      1,
    );
    t.tint = clamp(0.5 + (t.tint - 0.5) * 0.8);
    A1 += m1.radius * w * h * h;
  };
  for (let i = 0; i < N; i++) grow(i);
  const fix = clamp(Math.sqrt((A0 * (cheap ? 1.12 : 1.18)) / Math.max(A1, 1)), 0.8, 1.25);
  for (let i = 0; i < N; i++) {
    const t = out[i];
    if (!live[i] || t.base < 0) continue;
    const s = src[i];
    let h = t.h * fix;
    const k = cellOf[i];
    if (h > s.h && seen[k] < 0.6) h = Math.min(h, Math.max(s.h, 0.095 * 1080 * seen[k]));
    t.h = h;
    t.r = Math.max(0.5, models[t.base].radius * h * t.w * 0.7);
  }
  stats.fix = +fix.toFixed(3);
  if (cheap) {
    for (let i = 0; i < N; i++) {
      if (!live[i]) continue;
      const t = out[i],
        o = host[i] >= 0 ? src[host[i]] : src[i];
      t.shade = clamp((o.shade * o.h) / t.h, 0, 1.2);
      t.crowd = o.crowd;
    }
  } else shade(out, live, N, G * C, X0, sx, sz, sun[1] / shl);
  let s0 = 0,
    s1 = 0,
    c0 = 0,
    c1 = 0;
  for (let i = 0; i < N; i++)
    if (live[i]) {
      s0 += src[i].shade;
      s1 += out[i].shade;
      c0 += src[i].crowd;
      c1 += out[i].crowd;
    }
  const ks = clamp(s0 / Math.max(s1, 1e-3), 0.6, 1.6),
    kc = clamp(c0 / Math.max(c1, 1e-3), 0.6, 1.6);
  let mv = 0,
    mh = 0,
    ml = 0,
    cnt = 0;
  for (let i = 0; i < N; i++)
    if (live[i]) {
      mv += out[i].val;
      mh += out[i].hue;
      ml += out[i].lit;
      cnt++;
    }
  mv /= cnt || 1;
  mh /= cnt || 1;
  ml /= cnt || 1;
  for (let i = 0; i < N; i++)
    if (live[i]) {
      const t = out[i];
      t.shade = clamp(t.shade * ks, 0, 1.2);
      if (t.shade > 0.75) t.shade = 0.75 + (t.shade - 0.75) * 0.6;
      t.crowd = clamp(t.crowd * kc);
      t.val = clamp(t.val - mv, -1, 1);
      t.hue = clamp(t.hue - mh, -1, 1);
      t.lit = clamp(t.lit - ml, -1, 1);
    }
  stats.ms = Math.round(performance.now() - t0);
  stats.crownMs = CR.ms;
  stats.variants = models.length - CR.base;
  return { trees: out, live, stats };
}

function shade(out, live, N, span, X0, sx, sz, rise) {
  const GC = 8,
    GW = Math.ceil(span / GC) + 2,
    head = new Int32Array(GW * GW).fill(-1),
    next = new Int32Array(N),
    A = new Float32Array(N * 5);
  const gc = (v) => {
    const c = Math.floor((v - X0) / GC);
    return c < 0 ? 0 : c >= GW ? GW - 1 : c;
  };
  for (let i = 0; i < N; i++) {
    const t = out[i];
    A[i * 5] = t.x;
    A[i * 5 + 1] = t.z;
    A[i * 5 + 2] = t.y;
    A[i * 5 + 3] = t.h;
    A[i * 5 + 4] = t.r * 1.1 + 0.5;
    if (t.kind === 'shrub' || t.kind === 'snag') continue;
    const k = gc(t.z) * GW + gc(t.x);
    next[i] = head[k];
    head[k] = i;
  }
  const reach = Math.min(48, 14 / Math.max(rise, 0.15));
  const one = (i) => {
    const x = A[i * 5],
      z = A[i * 5 + 1],
      y0 = A[i * 5 + 2],
      h = A[i * 5 + 3];
    let top = -1e9,
      crowd = 0;
    for (let s = 4; s < reach; s += 7) {
      for (let j = head[gc(z + sz * s) * GW + gc(x + sx * s)]; j >= 0; j = next[j]) {
        if (j === i) continue;
        const o = j * 5,
          dx = A[o] - x,
          dz = A[o + 1] - z,
          al = dx * sx + dz * sz;
        if (al < 0.5) continue;
        const pe = Math.abs(dx * sz - dz * sx),
          rr = A[o + 4];
        if (pe > rr) continue;
        const y = A[o + 2] + A[o + 3] * (0.95 - 0.4 * (pe / rr)) - al * rise;
        if (y > top) top = y;
      }
    }
    const ci = gc(x),
      cj = gc(z),
      oi = (x - X0) / GC - ci < 0.5 ? -1 : 1,
      oj = (z - X0) / GC - cj < 0.5 ? -1 : 1;
    for (let a = 0; a < 2; a++)
      for (let b = 0; b < 2; b++) {
        const ii = ci + a * oi,
          jj = cj + b * oj;
        if (ii < 0 || jj < 0 || ii >= GW || jj >= GW) continue;
        for (let j = head[jj * GW + ii]; j >= 0; j = next[j])
          if (j !== i) crowd += clamp((A[j * 5 + 2] + A[j * 5 + 3] - y0) / (h + 1));
      }
    out[i].shade = clamp((top - y0) / h, 0, 1.2);
    out[i].crowd = clamp(crowd / 6);
  };
  for (let i = 0; i < N; i++) if (live[i]) one(i);
}

export function instances(D, ID) {
  const O = new Float32Array(ID);
  for (let i = 0; i < D.trees.length; i++) {
    if (!D.live[i]) continue;
    const t = D.trees[i],
      o = i * 16;
    O[o] = t.x;
    O[o + 1] = t.y;
    O[o + 2] = t.z;
    O[o + 3] = t.h;
    O[o + 6] = t.w;
    O[o + 7] = t.m;
    O[o + 9] = pack(t.tint, t.val, t.hue, t.lit);
    O[o + 10] = t.shade;
    O[o + 11] = t.crowd;
    O[o + 12] = t.lx;
    O[o + 13] = t.lz;
    O[o + 14] = t.dry;
    if (!Number.isFinite(t.h + t.w + t.y + t.shade + t.crowd + O[o + 9]))
      throw new Error('forest detail: bad tree ' + i);
  }
  let cur = 1,
    hold = 0;
  return {
    data: O,
    stats: D.stats,
    trees: D.trees,
    set(dev, buf, v) {
      const want = v > 0.5 ? 1 : 0;
      if (want !== cur) {
        cur = want;
        dev.queue.writeBuffer(buf, 0, want ? O : ID);
        hold = 3;
      }
      if (hold > 0) {
        hold--;
        return true;
      }
      return false;
    },
  };
}

const f = (x) => (+x).toFixed(4);

export const CULL = /* wgsl */ `
fn vd_unpack(p: f32) -> vec4f {
  if (p < 1.5) { return vec4f(p, 0.0, 0.0, 0.0); }
  let c = floor(p * 0.5); let q = u32(c) - 1u;
  return vec4f(p - c * 2.0, vec3f(f32(q & 15u), f32((q >> 4u) & 15u), f32((q >> 8u) & 15u)) / 7.5 - 1.0);
}
fn vd_tint(d: vec4f) -> vec3f {

  let hue = mix(vec3f(0.86, 1.02, 1.1), vec3f(1.07, 1.01, 0.88), d.z * 0.5 + 0.5);
  let n = hue / dot(hue, vec3f(0.2126, 0.7152, 0.0722));
  return n * (1.0 + ${f(0.3)} * d.y);
}
`;
export const CULL_PRE = `let vd = vd_unpack(I.c.y); I.c.y = vd.x;`;
export const CULL_POST = `if (vd.y != 0.0 || vd.z != 0.0 || vd.w != 0.0) { let vt = vd_tint(vd); V.amb = vec4f(V.amb.rgb * vt * (1.0 + 0.2 * vd.w), V.amb.w); V.sun = vec4f(V.sun.rgb * vt * (1.0 + 0.35 * vd.w), V.sun.w); V.ind = vec4f(V.ind.rgb * vt, V.ind.w); }`;

export const FAR_FN = /* wgsl */ `
fn vd_crown(e: vec4f, am: f32, sn: f32, lod: f32, leaf: f32, y: f32) -> vec2f {
  if (e.x <= 0.0) { return vec2f(am, sn); }
  let k = e.x * leaf * smoothstep(0.3, 1.5, lod) * (1.0 - smoothstep(3.0, 4.5, lod));
  let ma = e.y * 1.25; let ms = e.z * 1.5;
  let up = smoothstep(e.w, 0.95, y);
  let g = mix(1.0, mix(${f(TUNE.skirt)}, ${f(TUNE.crown)}, up), leaf * (0.5 + 0.5 * smoothstep(0.5, 2.0, lod)));
  return vec2f(max(am + (am - ma) * k, am * 0.45) * ${f(TUNE.farA)} * g, max(sn + (sn - ms) * k * 0.8, sn * 0.4) * ${f(TUNE.farS)} * mix(1.0, g, 0.6));
}

fn vd_thr(e: vec4f, thr: f32, nz: f32, far: f32, y: f32) -> f32 {
  if (e.x <= 0.0) { return thr; }
  let d = (nz - 0.5) * mix(0.3, 0.25, far);
  return thr - d * 0.4 - ${f(TUNE.tip)} * smoothstep(0.55, 0.95, y) * (0.4 + 0.6 * far);
}
`;
