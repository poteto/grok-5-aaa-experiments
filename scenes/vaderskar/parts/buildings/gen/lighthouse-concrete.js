import { makeRng, clamp, lerp, smooth } from '../core/geo.js';

export const CRUST = 0.68;

function h2(x, y, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const GX = new Float32Array(256),
  GY = new Float32Array(256),
  PERM = new Uint8Array(512);
for (let i = 0; i < 256; i++) {
  GX[i] = Math.cos((i / 256) * 6.2831853);
  GY[i] = Math.sin((i / 256) * 6.2831853);
  PERM[i] = i;
}
for (let i = 255; i > 0; i--) {
  const j = Math.floor(h2(i, 7, 3) * (i + 1));
  const t = PERM[i];
  PERM[i] = PERM[j];
  PERM[j] = t;
}
for (let i = 0; i < 256; i++) PERM[i + 256] = PERM[i];

function gn(x, y, per, s) {
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j;
  let i0 = i % per;
  if (i0 < 0) i0 += per;
  const i1 = i0 + 1 === per ? 0 : i0 + 1;
  const p0 = PERM[(i0 + s) & 255],
    p1 = PERM[(i1 + s) & 255],
    q = (j + (s >> 3)) & 255;
  let h = PERM[p0 + q];
  const a = GX[h] * fx + GY[h] * fy;
  h = PERM[p1 + q];
  const b = GX[h] * (fx - 1) + GY[h] * fy;
  h = PERM[p0 + q + 1];
  const c = GX[h] * fx + GY[h] * (fy - 1);
  h = PERM[p1 + q + 1];
  const d = GX[h] * (fx - 1) + GY[h] * (fy - 1);
  const u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.6;
}

export function concreteMap(o) {
  const { C, H } = o,
    cell = o.cell || 0.015,
    S = (o.seed || 1) & 0xffff;
  const W = Math.round(C / cell),
    R = Math.ceil(H / cell) + 1,
    du = C / W,
    dv = H / (R - 1);
  const N = W * R,
    rng = makeRng(S * 17 + 5);
  const tone = new Float32Array(N),
    rust = new Float32Array(N),
    pale = new Float32Array(N),
    rel = new Float32Array(N),
    warm = new Float32Array(N),
    edge = new Float32Array(N);
  const nz = (su, sv, s) => {
    const per = Math.max(1, Math.round(C / su));
    return (u, d) => gn((u / C) * per, d / sv + s * 3.1, per, S + s * 37);
  };
  const broad = nz(1.4, 0.7, 1),
    zone = nz(0.7, 0.5, 2),
    m1 = nz(0.5, 0.13, 3),
    m2 = nz(0.24, 0.07, 4),
    m3 = nz(0.09, 0.055, 5),
    m4 = nz(0.045, 0.04, 6);
  const rill = nz(0.06, 0.5, 7),
    rill2 = nz(0.14, 0.8, 8),
    lift = nz(1.1, 0.07, 9),
    hue = nz(0.5, 0.3, 10),
    bump = nz(0.2, 0.1, 11),
    bump2 = nz(0.08, 0.06, 12);
  const e1 = nz(0.36, 0.1, 13),
    e2 = nz(0.14, 0.06, 14),
    e3 = nz(0.8, 0.3, 15);
  const lifts = [
    [0.22, -0.22],
    [0.38, 0.18],
    [0.5, -0.25],
    [0.66, 0.12],
  ];
  for (let d = 0.7 + rng.range(0.18, 0.3); d < H; d += rng.range(0.18, 0.3)) lifts.push([d, rng.range(-0.18, 0.15)]);
  const liftAt = (dl, wob) => {
    let t = 0.2;
    for (const [ld, lt] of lifts) t = lerp(t, lt, smooth(ld - 0.025, ld + 0.025, dl + wob));
    return t;
  };
  const colCrust = new Float32Array(W),
    colShade = new Float32Array(W),
    colTide = new Float32Array(W),
    colFoot = new Float32Array(W);
  for (let i = 0; i < W; i++) {
    const u = i * du;
    colShade[i] = o.shade(u);
    colCrust[i] = o.crust ? o.crust(u) : 0;
    colTide[i] = o.tide(u);
    colFoot[i] = o.foot(u);
  }
  for (let j = 0; j < R; j++)
    for (let i = 0; i < W; i++) {
      const u = i * du,
        d = j * dv,
        k = j * W + i;
      const b = broad(u, d),
        z = zone(u, d),
        a1 = m1(u, d),
        a2 = m2(u, d),
        a3 = m3(u, d),
        a4 = m4(u, d);
      const busy = 0.6 + 0.8 * smooth(-0.5, 0.6, z);
      let t = 1.0 + 0.16 * b + busy * (0.16 * a1 + 0.16 * a2 + 0.1 * a3 + 0.05 * a4) + 0.14 * lift(u, d);
      const dl = d + 0.025 * a1 + 0.012 * a2;
      t += liftAt(dl, 0.03 * b) * (0.9 + 0.4 * smooth(-0.5, 0.5, e3(u, d)));
      for (const [ld] of lifts) {
        const e = Math.abs(dl - ld);
        if (e < 0.03) t -= 0.16 * (1 - e / 0.03) * smooth(-0.3, 0.4, a2 + z);
      }
      const r1 = rill(u, d),
        r2 = rill2(u, d);
      t -=
        (0.14 * smooth(0.15, 0.7, r1) + 0.14 * smooth(0.0, 0.7, r2)) * (1 - smooth(0.1, 0.7, d + 0.2 * a1 + 0.15 * z));
      t *= 1.12 - 0.36 * smooth(0.1, 0.75, d + 0.08 * a1);
      const td = d - colTide[i] + 0.1 * a1 + 0.05 * a2 + 0.02 * a3;
      t *= 1 - 0.1 * smooth(-0.05, 0.15, td);
      t *= 1 - 0.1 * colShade[i];
      const cr = clamp(
        colCrust[i] +
          (colCrust[i] > 0.01
            ? 0.12 * b + 0.08 * a1 + 0.05 * r2 + 0.12 * smooth(0.2, 0.8, d) * Math.min(1, colCrust[i] * 4)
            : 0),
      );
      t *= 1 - CRUST * cr;
      t *= 1 - 0.25 * smooth(-0.05, 0.05, d - colFoot[i] + 0.03 * a2);
      tone[k] = t;
      warm[k] = hue(u, d) * 0.7 + (o.warmAt ? o.warmAt(u, d) * 2 : 0) - cr;
      const f = 0.6 * e1(u, d) + 0.45 * e2(u, d) + 0.25 * a3 + 0.3 * z + 0.35 * smooth(0.2, 0.5, d) - 0.5 * cr;
      edge[k] = f - 0.56;
      pale[k] = Math.max(
        smooth(-0.4, 0.0, edge[k]) * 0.08,
        0.75 *
          (1 - smooth(0.035, 0.075 + 0.03 * a2 + 0.03 * a1, d)) *
          (0.6 + 0.5 * smooth(-0.5, 0.5, b + a1 * 0.5)) *
          (1 - 0.6 * cr),
      );
      rel[k] = 0.003 * bump(u, d) + 0.0015 * bump2(u, d);
    }
  const each = (u0, d0, ru, rd, fn) => {
    const i0 = Math.floor((u0 - ru) / du),
      i1 = Math.ceil((u0 + ru) / du),
      j0 = Math.max(0, Math.floor((d0 - rd) / dv)),
      j1 = Math.min(R - 1, Math.ceil((d0 + rd) / dv));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) fn(j * W + (((i % W) + W) % W), (i * du - u0) / ru, (j * dv - d0) / rd);
  };
  const run = (u0, d0, L, w, amt, arr, mode) => {
    const ph = rng() * 10;
    each(u0, d0 + L / 2, w * 3, L / 2, (k, x, y) => {
      const t = (y + 1) / 2;
      if (t < 0 || t > 1) return;
      const xx = x * 3 - Math.sin(t * 5 + ph) * 0.5 * t,
        ww = 0.7 + 0.8 * t;
      const f = Math.exp(-(xx * xx) / (ww * ww)) * Math.pow(1 - t, 1.2) * amt;
      if (mode) arr[k] *= 1 - f;
      else arr[k] = Math.max(arr[k], f);
    });
  };
  for (const u of o.bolts || [])
    if (rng() < 0.55)
      run(u + rng.jit(0.08), 0, rng.range(0.25, 0.7), rng.range(0.03, 0.07), rng.range(0.25, 0.5), rust, 0);
  for (let c = 0; c < 16; c++) {
    const u0 = rng() * C,
      n = rng.int(2, 6),
      kind = rng();
    for (let i = 0; i < n; i++) {
      const u = u0 + rng.gauss() * 0.18,
        L = rng.range(0.2, 0.8),
        w = rng.range(0.015, 0.05);
      if (kind < 0.7) run(u, rng() * 0.05, L, w, rng.range(0.15, 0.35), tone, 1);
      else run(u, rng() * 0.05, L * 0.7, w, rng.range(0.2, 0.4), pale, 0);
    }
  }
  for (let c = 0; c < 700; c++) {
    const u = rng() * C,
      d = rng() * H,
      s = 0.02 + 0.07 * Math.pow(rng(), 3),
      asp = rng.range(1.2, 2.6),
      amt = rng.range(0.06, 0.16) * (rng() < 0.55 ? -1 : 1);
    const gate = 0.5 + 0.8 * smooth(-0.5, 0.6, zone(u, d));
    each(u, d, s * asp, s, (k, x, y) => {
      const q = x * x + y * y;
      if (q < 1) tone[k] *= 1 + amt * gate * (1 - q * q);
    });
  }
  const at = (u, d, out) => {
    const fx = ((((u / C) % 1) + 1) % 1) * W,
      fy = clamp(d / dv, 0, R - 1.001);
    const i = Math.floor(fx),
      j = Math.floor(fy),
      x = fx - i,
      y = fy - j,
      i1 = (i + 1) % W;
    const k00 = j * W + (i % W),
      k10 = j * W + i1,
      k01 = k00 + W,
      k11 = k10 + W;
    const sm = (A) => (A[k00] * (1 - x) + A[k10] * x) * (1 - y) + (A[k01] * (1 - x) + A[k11] * x) * y;
    out[0] = sm(tone);
    out[1] = sm(rust);
    out[2] = sm(pale);
    out[3] = sm(rel);
    out[4] = sm(warm);
    out[5] = sm(edge);
    return out;
  };
  return { at, W, R, tone, rust, pale, rel, warm, edge };
}
