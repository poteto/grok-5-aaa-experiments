import { GI_N, GI_L, GI_LEVELS, GI_HMIN, GI_H0 } from './giwgsl.js';
import { toHalf, lum, hue, mul3, sat3, clamp } from './gpu.js';

import { BOLD } from './boldplace.js';
const num = (v, d) => (Number.isFinite(v) ? v : d),
  w2 = (v) => Math.min(2, Math.max(0.5, v));

const SUN = num(BOLD.sunGain, 1.21),
  SUNSAT = num(BOLD.sunSat, 1.0);
export const BOLD_MUL = {
  sun: SUN,
  sunSat: SUNSAT,
  haze: num(BOLD.airDensity, 1),
  rlMist: num(BOLD.airDensity, 1),
  airLight: num(BOLD.airSky, 1),
  rlMistSun: num(BOLD.airSun, 1) / num(BOLD.airSky, 1),
  ...(BOLD.mul || {}),
};
export const BOLD_K = {
  rlShade: 1,
  rlField: 1,
  rlFieldSnow: 1,
  rlKeep: 3,
  coatShape: 0.45,
  roll: 3.5,
  coatSun: 0.95,
  coatSunSat: 0.8,
  coatSat: 1.5,
  coatRich: 1.1,
  coatHold: 0.6,
  coatKnee: 0.19,
  coatGriz: 0.95,
  coatCool: -0.12,
  rlBark: 0.4,
  crown: 1.7,
  ...(BOLD.k || {}),
};

export const BOLD_GRADE = {
  contrast: 1.62,
  toe: 0.95,
  fill: 0.08,
  orangeSat: 1.0,
  orangeHue: 0.0,
  shoulder: 0.1,
  snowLift: 0,
};
export const BOLD_TUNE = {
  'form.seatCool': 0,
  'form.seatDesat': 0,
  'form.paleCool': 0.15,
  'groom.fillRel': 0.25,
  'groom.sunSat': 1.2,
  'form.sunSat': 1.15,
  'herowood.sun': 1.0,
  'herowood.bark': 0.9,
  'herowood.gPale': 0.6,
  'herowood.gPaleMark': 1.8,
  'herowood.gShade': 1.8,
  'herowood.lx1': 0.6,
  'herowood.gThrough': 0.3,
  'herowood.gForm': 1.2,
  'herowood.lx3': 1.5,
  'herowood.lx4': 1.5,
};
export const GI_KNOBS = {
  gi: 1,
  giSky: w2(num(BOLD.skyWeight, 0.85)),
  giBounce: w2(num(BOLD.bounceWeight, 0.55)),
  giSkyGain: num(BOLD.skyGain, 1.35),
  giSkySat: num(BOLD.skySat, 1.8),
  giSkyHue: num(BOLD.skyHue, 0.1),
  giSunGain: 1.0,
  giSunSat: 0.85,
  giEv: num(BOLD.giEv, 0),
  giBark: 1.1,
  giStand: 2.2,
  giPale: 1.1,
  giForm: 1.6,
  giStem: 1,
  giTone: 0.2,
  giKick: 0,
  giDepth: 0.4,
  giRelief: 0.5,
  giWood: 0.1,
  giCoat: 0.6,
  giCoatKeep: 0,
  giCoatSat: 0.5,
  giCoatWarm: 0.75,
  giWoodCap: 1.0,
  giLift: 0.4,
  giView: 0,
  giOff: 0,
};
for (const k in BOLD) if (k in GI_KNOBS && Number.isFinite(BOLD[k])) GI_KNOBS[k] = BOLD[k];

export const GI_PLAN = [[0, 0]];
export const GI_COST = [
  [0, 0],
  [0.5, 0.2],
  [1, 0.4],
];

export const GI_EV = {
  establish: 0.17,
  stalk: 0.3,
  listen: 0.22,
  hunt: 0.18,
  catch: 0.16,
  exit: 0.12,
  ...(BOLD.ev || {}),
};

for (const [k, v] of Object.entries({
  establish: -0.05,
  stalk: -0.25,
  listen: 0.1,
  catch: -0.07,
  hunt: -0.5,
  exit: -0.38,
}))
  GI_EV[k] += v;
const COAT = 0.9;
const SNOW = [0.978, 1.0, 1.033];

const C = 12,
  PER = GI_N * GI_N * GI_L,
  N = PER * 2;
const SIGNED = new Set([1, 2, 3, 4, 6, 7, 8, 9]);
const layerH = (k) => GI_HMIN + GI_H0 * (2 ** k - 1);

export async function loadGI(name = './gi.bin') {
  const res = await fetch(new URL(name, import.meta.url));
  const buf = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const hl = new DataView(buf.buffer).getUint32(0, true),
    H = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + hl)));
  const D = buf.subarray(4 + hl),
    A = new Float32Array(N * C);
  for (let c = 0; c < C; c++) {
    const lut = new Float32Array(256);
    for (let q = 0; q < 256; q++) lut[q] = (SIGNED.has(c) ? (q - 128) / 127 : (q / 255) ** 2) * H.scale[c];
    let v = 0;
    for (let p = 0; p < N; p++) {
      v = (p % GI_N ? v + D[c * N + p] : D[c * N + p]) & 255;
      A[p * C + c] = lut[v];
    }
  }
  const E = new Float32Array(N * 5);
  if (H.s2) {
    for (let c = 0; c < 5; c++) {
      let v = 0;
      for (let p = 0; p < N; p++) {
        const d = D[(C + c) * N + p];
        v = (p % GI_N ? v + d : d) & 255;
        E[p * 5 + c] = c < 3 ? (v / 255) ** 2 * H.s2 : ((v - 128) / 127) * E[p * 5 + 2];
      }
    }
  } else
    for (let p = 0; p < N; p++) {
      const o = p * C + 5;
      E.set([ev(A, o, 0, 1, 0), ev(A, o, 0, -1, 0), ev(A, o, 0, 0, 0), A[o + 1], A[o + 3]], p * 5);
    }
  return { A, E, ref: H.ref, stem: H.stem };
}

const ev = (A, o, x, y, z) =>
  Math.max(0, A[o] + A[o + 1] * x + A[o + 2] * y + A[o + 3] * z + A[o + 4] * (1.5 * y * y - 0.5));
const W2 = (v) => clamp(v, 0.5, 2);

export function giBudget(W, S, opts = {}) {
  const url = null;
  const fixed = Number.isFinite(opts.q)
    ? opts.q
    : url !== null && url !== '' && Number.isFinite(+url)
      ? +url
      : Number.isFinite(opts.tune?.['gi.quality'])
        ? opts.tune['gi.quality']
        : null;
  let driven = fixed !== null,
    last = -1;
  const apply = (q) => {
    driven = true;
    S.quality = last = clamp(q, 0, 1);
  };
  if (fixed !== null) apply(fixed);
  const consumer = { name: 'gi', kind: 'gi', cost: GI_COST, weight: 1, min: 0, max: 1, apply };
  if (opts.giElastic) (W.budgetQueue ||= []).push(consumer);
  return {
    consumer,
    frame(t) {
      if (last >= 0 && S.quality !== last) driven = true;
      if (driven) return;
      let q = 0;
      for (const [t0, v] of GI_PLAN) if (t >= t0) q = v;
      S.quality = last = q;
    },
  };
}

export function createGI(r, G, over = {}, shared = null) {
  const atlas = new Float32Array(768 * 608 * 4);
  const api = { on: 0, skyC: [0, 0, 0], sunC: [0, 0, 0], K: {}, shared };
  let written = false;
  const write = () => {
    const A = G.A.slice(),
      E = G.E.slice(),
      NN = GI_N * GI_N,
      [N0, F0] = GI_LEVELS;
    for (let k = 0; k < GI_L; k++)
      for (let j = 0; j < GI_N; j++)
        for (let i = 0; i < GI_N; i++) {
          const u = (i + 0.5) / GI_N,
            v = (j + 0.5) / GI_N,
            e = clamp((Math.min(u, v, 1 - u, 1 - v) - 0.01) * 10, 0, 1);
          if (e >= 1) continue;
          const x = N0.x0 + u * N0.size,
            z = N0.z0 + v * N0.size;
          const fu = ((x - F0.x0) / F0.size) * GI_N - 0.5,
            fv = ((z - F0.z0) / F0.size) * GI_N - 0.5,
            a = fu | 0,
            b = fv | 0,
            s = fu - a,
            t = fv - b;
          const o = ((k * GI_N + j) * GI_N + i) * C,
            q = (PER + (k * GI_N + b) * GI_N + a) * C;
          {
            const o5 = (o / C) * 5,
              q5 = (q / C) * 5;
            for (let c = 0; c < 5; c++) {
              const g = G.E,
                f =
                  (g[q5 + c] * (1 - s) + g[q5 + 5 + c] * s) * (1 - t) +
                  (g[q5 + GI_N * 5 + c] * (1 - s) + g[q5 + (GI_N + 1) * 5 + c] * s) * t;
              E[o5 + c] = f + (E[o5 + c] - f) * e;
            }
          }
          for (let c = 0; c < C; c++) {
            const f =
              (G.A[q + c] * (1 - s) + G.A[q + C + c] * s) * (1 - t) +
              (G.A[q + GI_N * C + c] * (1 - s) + G.A[q + (GI_N + 1) * C + c] * s) * t;
            A[o + c] = f + (A[o + c] - f) * e;
          }
        }
    for (let p = 0; p < N; p++) {
      const o = p * C,
        t = ((p / NN) | 0) * 3,
        i = p % GI_N,
        j = ((p / GI_N) | 0) % GI_N;
      const at = (c) => {
        const tt = t + c;
        return ((((tt / 8) | 0) * GI_N + j) * 768 + (tt % 8) * GI_N + i) * 4;
      };
      let a = at(0);
      atlas[a] = A[o];
      atlas[a + 1] = A[o + 1];
      atlas[a + 2] = A[o + 2];
      atlas[a + 3] = A[o + 3];
      const e5 = p * 5;
      a = at(1);
      atlas[a] = 0.5 * E[e5 + 2] + 0.25 * (E[e5] + E[e5 + 1]);
      atlas[a + 1] = E[e5 + 3];
      atlas[a + 2] = E[e5];
      atlas[a + 3] = E[e5 + 4];
      a = at(2);
      atlas[a] = A[o + 4];
      atlas[a + 1] = E[e5 + 1];
      atlas[a + 2] = ev(A, o, 0, 1, 0);
      atlas[a + 3] = A[o + 11];
    }
    atlas.fill(0, 768 * 480 * 4);
    if (G.stem) {
      const { box: B, ring: RG, list } = G.stem,
        cs = B.size / B.n,
        cells = new Map();
      list.slice(0, 1024).forEach((S, id) => {
        S.forEach((R, k) => {
          const o = ((480 + (id >> 3)) * 768 + 128 + (id & 7) * 80 + k * 10) * 4;
          atlas.set([R[0], R[1], R[2], 0], o);
          for (let a = 0; a <= RG; a++) {
            atlas[o + 4 + a * 4] = R[3 + (a % RG)];
            atlas[o + 5 + a * 4] = R[3 + RG + (a % RG)];
          }
          const Q = S[Math.min(k + 1, S.length - 1)],
            n = Math.ceil(Math.hypot(Q[0] - R[0], Q[1] - R[1]) / 0.25) + 1,
            reach = R[2] + 0.6;
          for (let s = 0; s < n; s++) {
            const x = R[0] + ((Q[0] - R[0]) * s) / n,
              z = R[1] + ((Q[1] - R[1]) * s) / n;
            for (let j = Math.max(0, ((z - reach) / cs) | 0); j <= Math.min(B.n - 1, ((z + reach) / cs) | 0); j++)
              for (let i = Math.max(0, ((x - reach) / cs) | 0); i <= Math.min(B.n - 1, ((x + reach) / cs) | 0); i++) {
                const d = Math.hypot((i + 0.5) * cs - x, (j + 0.5) * cs - z) - R[2];
                if (d > 0.95) continue;
                const key = j * B.n + i;
                let m = cells.get(key);
                if (!m) cells.set(key, (m = new Map()));
                if (!(m.get(id) <= d)) m.set(id, d);
              }
          }
        });
      });
      for (const [key, m] of cells)
        [...m]
          .sort((a, b) => a[1] - b[1])
          .slice(0, 4)
          .forEach(([id], i) => {
            atlas[((480 + ((key / B.n) | 0)) * 768 + (key % B.n)) * 4 + i] = id + 1;
          });
    }
    r.device.queue.writeTexture(
      { texture: r.keyMap, origin: [0, 3456, 0] },
      toHalf(atlas),
      { bytesPerRow: 768 * 8 },
      [768, 608],
    );
    written = true;
  };
  api.swap = async (name) => {
    G = await loadGI(name);
    write();
  };
  api.shape = (P, st) => {
    const S = shared || {};
    api.on = P.gi > 0 && (S.on ?? 1) > 0 ? 1 : 0;
    if (!api.on) return;
    if (!written) write();
    const view = (api.view = P.giOff > 0 ? -1 : P.giView || S.view || 0);
    S.direct = view < 0 ? 1 : 0;
    const ws = W2(P.giSky * (S.sky ?? 1)),
      wb = W2(P.giBounce * (S.bounce ?? 1));
    api.ws = ws;
    api.wb = wb;
    api.bold = BOLD;
    api.skyC = mul3(
      hue(sat3(st.skyUp, P.giSkySat).map((v, i) => v * [1 + P.giSkyHue, 1 - P.giSkyHue, 1][i])),
      view === 3 || view < 0 ? 0 : lum(st.skyUp) * P.giSkyGain * ws,
    );
    api.sunC = mul3(
      hue(sat3(st.sunE, P.giSunSat)).map((v, i) => v * SNOW[i]),
      view === 2 || view < 0 ? 0 : (lum(st.sunE) * P.giSunGain * wb * (P.sunGain ?? 1)) / Math.PI,
    );
    Object.assign(api.K, {
      lift: P.giLift,
      woodCap: P.giWoodCap,
      stand: P.giStand,
      pale: P.giPale,
      form: P.giForm,
      tone: view > 1 || view < 0 ? 0 : P.giTone,
      stem: G.stem ? P.giStem : 0,
      kick: P.giKick,
      bark: P.giBark,
      depth: P.giDepth,
      relief: P.giRelief,
      wood: P.giWood,
      coatKeep: P.giCoatKeep,
      ev: P.giEv,
      trim: GI_EV,
      inv: 1 / Math.max(P.coatFill * COAT * W2(P.giCoat), 1e-3),
    });
  };
  const tmp = new Float32Array(C),
    tmpE = new Float32Array(5),
    accE = new Float32Array(5);
  api.raw = (x, z, h) => {
    const L = GI_LEVELS[0],
      { A } = G;
    const u = clamp(((x - L.x0) / L.size) * GI_N - 0.5, 0, GI_N - 1.001),
      v = clamp(((z - L.z0) / L.size) * GI_N - 0.5, 0, GI_N - 1.001);
    const w = clamp(Math.log2(Math.max(h - GI_HMIN, 0) / GI_H0 + 1), 0, GI_L - 1.001);
    const i = u | 0,
      j = v | 0,
      k = w | 0,
      fu = u - i,
      fv = v - j,
      fw = w - k;
    tmp.fill(0);
    tmpE.fill(0);
    for (let c = 0; c < 8; c++) {
      const a = c & 1,
        b = (c >> 1) & 1,
        d = c >> 2,
        wt = (a ? fu : 1 - fu) * (b ? fv : 1 - fv) * (d ? fw : 1 - fw),
        o = (((k + d) * GI_N + j + b) * GI_N + i + a) * C;
      for (let q = 0; q < C; q++) tmp[q] += A[o + q] * wt;
      for (let q = 0; q < 5; q++) tmpE[q] += G.E[(o / C) * 5 + q] * wt;
    }
    return tmp;
  };
  const acc = new Float32Array(C);
  api.coat = (D, P, st, c, h, level, tint) => {
    const L = r.sun.dir,
      hl = Math.hypot(L[0], L[2]) || 1;
    acc.fill(0);
    accE.fill(0);
    for (const [dx, dz] of [
      [0, 0],
      [0.3, 0],
      [-0.3, 0],
      [0, 0.3],
      [0, -0.3],
    ]) {
      const a = api.raw(c[0] + dx, c[2] + dz, Math.max(h, 0.3));
      for (let q = 0; q < C; q++) acc[q] += a[q] / 5;
      for (let q = 0; q < 5; q++) accE[q] += tmpE[q] / 5;
    }
    const g = ((level * COAT) / Math.max(lum(st.skyUp), 1e-5)) * W2(P.giCoat);
    const sc = sat3(api.skyC, P.giCoatSat).map((v, i) => v * tint[i] * g),
      bc = sat3(api.sunC, P.giCoatWarm).map((v, i) => v * tint[i] * g);
    const c0 = [],
      cx = [],
      cy = [],
      cz = [],
      q = [];
    const sU = ev(acc, 0, 0, 1, 0),
      sD = ev(acc, 0, 0, -1, 0),
      sM = ev(acc, 0, 0, 0, 0),
      ref = [];
    for (let i = 0; i < 3; i++) {
      const s = sc[i],
        b = bc[i],
        m = sM * s + accE[2] * b,
        u = sU * s + accE[0] * b,
        d = sD * s + accE[1] * b;
      c0.push(m);
      cy.push(u - m);
      q.push(d - m);
      cx.push(acc[1] * s + accE[3] * b);
      cz.push(acc[3] * s + accE[4] * b);
      ref.push(m + 0.3 * (u - m));
    }
    api.coatF = [c0, cx, cy, cz, q];
    D(40, ...c0, q[0]);
    D(41, ...cy, L[0] / hl);
    D(42, ...ref, L[2] / hl);
    D(101, ...cx, q[1]);
    D(104, ...cz, q[2]);
  };
  api.rows = (D, P) => {
    D(52, ...api.skyC, api.on);
    D(91, ...api.sunC, api.on ? api.view : 0);
  };
  return api;
}
