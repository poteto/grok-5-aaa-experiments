import { GI_STRENGTH } from './strength.js';
import { GI_CREW_ON, GI_CREW_WGSL, GI_ENV_WGSL, GI_SUN_WGSL } from '../hook.js';
import { SHADOW } from '../../look/shadow/settings.js';
const G = globalThis,
  cfg = G.__cfg || {};
const S1 = +(cfg.giStrength ?? GI_STRENGTH);
export const ON = S1 > 0;
const H0 = 51,
  CR = 63,
  ROWS = H0 + 4000 * CR + 131072,
  ND = 64;
const FD = Array.from({ length: ND }, (_, k) => {
  const z = 1 - (2 * (k + 0.5)) / ND,
    r = Math.sqrt(1 - z * z),
    a = k * 2.39996;
  return [r * Math.cos(a), z, r * Math.sin(a)];
});

let CI, CW, CO;
function weights() {
  const I = [],
    W = [];
  CO = [0];
  for (let y = 0; y < 11; y++)
    for (let x = 0; x < 11; x++) {
      let u = x / 5 - 1,
        v = y / 5 - 1;
      const z = 1 - Math.abs(u) - Math.abs(v);
      if (z < 0) {
        const a = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1),
          b = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1);
        u = a;
        v = b;
      }
      const l = Math.hypot(u, v, z),
        s0 = W.length;
      let s = 0;
      for (let k = 0; k < ND; k++) {
        const c = (u * FD[k][0] + v * FD[k][1] + z * FD[k][2]) / l;
        if (c > 0) {
          I.push(k * 4);
          W.push(c);
          s += c;
        }
      }
      for (let j = s0; j < W.length; j++) W[j] /= s;
      CO.push(W.length);
    }
  CI = Int32Array.from(I);
  CW = Float32Array.from(W);
}
let load = null,
  slot = null;
function fetchAll() {
  return (load ||= (async () => {
    let b = new Uint8Array(await (await fetch(new URL('./data/gi.bin', import.meta.url))).arrayBuffer());
    if (b[0] === 0x1f && b[1] === 0x8b)
      b = new Uint8Array(
        await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
      );
    const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true),
      J = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n)));
    const lut = new Float32Array(256);
    for (let i = 0; i < 256; i++) lut[i] = (i / 255) ** 2 * J.maxv;
    return {
      shots: Object.fromEntries(J.shots.map((s) => [s.id, s])),
      body: b.subarray(4 + n),
      lut,
      left: J.shots.length,
    };
  })());
}

const early = {};
if (ON && typeof document !== 'undefined')
  fetchAll()
    .then(async (A) => {
      for (const id in A.shots) {
        await new Promise((r) => setTimeout(r, 0));
        if (!(id in early)) early[id] = build(A, A.shots[id]);
      }
    })
    .catch(() => {});
const hash = (k) => {
  let h = Math.imul(k, 0x9e3779b1) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca77) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
};
const q12 = (v) => (v >= 1 ? 4095 : v > 0 ? (Math.sqrt(v) * 4095 + 0.5) | 0 : 0);
const pk = (a, b) => q12(a) | (q12(b) << 12);
function build(A, S) {
  if (!CI) weights();
  const t = Math.min(1, Math.max(0, (S1 - 1) / 0.5)),
    [m0, m1] = S.mix,
    l = (x, y) => x + (y - x) * t;
  const g = m0.g.map((c, i) => c.map((v, j) => l(v, m1.g[i][j]))),
    ex = l(m0.ex, m1.ex),
    T = {};
  for (const k in m0.tone) T[k] = l(m0.tone[k], m1.tone[k]);
  const sat = (c) => {
    const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    for (let j = 0; j < 3; j++) c[j] = Math.max(0, y + (c[j] - y) * T.sat);
    return c;
  };
  const lut = A.lut,
    B = A.body,
    vols = S.vol.map((v) => v.n[0] * v.n[1] * v.n[2]);
  let cap = 1024;
  while (cap < S.N * 1.6 && cap < 131072) cap *= 2;
  const T0 = H0 + (vols[0] + vols[1]) * CR,
    F = new Float32Array((T0 + cap) * 4);
  const set = (i, a, b, c, d) => {
    F[i * 4] = a;
    F[i * 4 + 1] = b;
    F[i * 4 + 2] = c;
    F[i * 4 + 3] = d;
  };
  set(0, 1, 0, 0, 0);
  set(1, ...S.sun, S.W0);
  set(2, ...m0.wb.map((v, j) => l(v, m1.wb[j])), ex);
  for (let i = 0; i < 3; i++) set(3 + i, ...S.org[i], 1 / S.c[i]);
  set(6, ...S.B[0][0], T.knee * S.W0);
  set(7, ...S.B[0][1], T.room * S.W0);
  set(8, ...S.B[1][0], T.sun);
  set(9, ...S.B[1][1], T.contrast);
  set(10, T0, cap - 1, T.toe, T.toeAt);
  for (let a = 0; a < 6; a++) set(15 + a, ...S.open[a].map((v, j) => v * g[0][j]), 1);
  const bw = 0.2126 * g[1][0] + 0.7152 * g[1][1] + 0.0722 * g[1][2];
  F[50 * 4 + 3] = bw;
  set(21, T.tile ?? 1, T.sheen ?? 1, 0, 0);
  const E = sat([...S.tE]).map((v, j) => v * g[0][j]),
    Lm = sat([...S.tL]).map((v, j) => v * g[3][j]);
  let row = H0;
  const Rb = new Float32Array(ND * 4),
    c1 = [0, 0, 0],
    c2 = [0, 0, 0];
  const tint = (o, c, w) => {
    const r = B[o] / 100,
      b = B[o + 1] / 100;
    c[0] = r;
    c[1] = Math.max(0, (1 - 0.2126 * r - 0.0722 * b) / 0.7152);
    c[2] = b;
    sat(c);
    for (let j = 0; j < 3; j++) c[j] *= w[j];
  };
  S.vol.forEach((v, vi) => {
    const n = vols[vi],
      K = n * ND,
      at = v.at;
    set(11 + vi * 2, ...v.lo, 1 / v.c);
    set(12 + vi * 2, ...v.n, row);
    for (let i = 0; i < n; i++) {
      const to = at + K * 5 + i * 5;
      tint(to, c1, g[1]);
      tint(to + 2, c2, g[2]);
      let mx = 0,
        my = 0,
        mz = 0,
        mr = 0,
        mg = 0,
        mb = 0;
      for (let k = 0; k < ND; k++) {
        const j = at + i * ND + k,
          e = lut[B[j]] * 5,
          a = lut[B[j + K]] * 5,
          b = lut[B[j + 2 * K]] * 5,
          m = lut[B[j + 3 * K]] * 5;
        for (let u = 0; u < 3; u++) Rb[k * 4 + u] = e * E[u] + a * c1[u] + b * c2[u] + m * Lm[u];
        Rb[k * 4 + 3] = B[j + 4 * K] / 252;
        const y = Rb[k * 4 + 1];
        mx += FD[k][0] * y;
        my += FD[k][1] * y;
        mz += FD[k][2] * y;
        mr += Rb[k * 4];
        mg += y;
        mb += Rb[k * 4 + 2];
      }
      const o = (row + i * CR) * 4;
      for (let d = 0; d < 121; d++) {
        let r = 0,
          gg = 0,
          b = 0,
          w = 0;
        for (let j = CO[d], e = CO[d + 1]; j < e; j++) {
          const c = CW[j],
            k = CI[j];
          r += Rb[k] * c;
          gg += Rb[k + 1] * c;
          b += Rb[k + 2] * c;
          w += Rb[k + 3] * c;
        }
        F[o + d * 2] = pk(r * 0.25, gg * 0.25);
        F[o + d * 2 + 1] = pk(b * 0.25, w);
      }
      const iy = 1 / Math.max(mg, 1e-6);
      set(row + i * CR + 61, mx * iy, my * iy, mz * iy, B[to + 4] / 255);
      set(row + i * CR + 62, mr / ND, mg / ND, mb / ND, bw);
    }
    row += n * CR;
  });
  const N = S.N,
    at = S.at,
    q = (k, i) => lut[B[at + k * N + i]],
    cc = [0, 0, 0],
    lr = g[2][1] / g[1][1];
  for (let i = 0; i < N; i++) {
    const x = B[at + i],
      y = B[at + N + i],
      z = B[at + 2 * N + i],
      tag = B[at + 3 * N + i];
    let h = hash((x | (y << 8) | (z << 16) | (tag << 24)) >>> 0) & (cap - 1),
      s = 0;
    while (F[(T0 + h) * 4 + 3] > 0 && s < 12) {
      h = (h + 1) & (cap - 1);
      s++;
    }
    if (s >= 12) continue;
    const e = q(4, i),
      m = q(11, i);
    for (let j = 0; j < 3; j++) cc[j] = q(5 + j, i) + q(8 + j, i) * lr;
    sat(cc);
    for (let j = 0; j < 3; j++) cc[j] *= g[1][j];
    const c = (j) => 0.25 * (e * E[j] + cc[j] + m * Lm[j]);
    set(T0 + h, pk(c(0), c(1)), pk(c(2), B[at + 12 * N + i] / 252), x | (y << 8), (z | (tag << 8)) + 1);
  }
  return { F, ex, local: T.local };
}
function shared(device) {
  if (slot?.device !== device)
    slot = {
      device,
      buf: device.createBuffer({
        label: 'gi-data',
        size: ROWS * 16,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      }),
      crew: null,
      cur: null,
    };
  return slot;
}

export const shadeCode = (c) =>
  ON
    ? c.replace(
        'var osCav = min(osNearV, osBroadV) * mix(1.0, max(osNearV, osBroadV), 0.5 * osG);',
        'var osCav = select(osNearV, min(osNearV, osBroadV) * mix(1.0, max(osNearV, osBroadV), 0.5 * osG), osSteel > 0.0);',
      )
    : c;
if (ON) {
  Object.assign(SHADOW, { body: 0, roomFolds: 0 });
  const prev = G.__gi || {};
  G.__gi = Object.assign(prev, {
    part: 'out-a',
    data: (d) => shared(d).buf,
    frame: (enc, c) => c?.rec?.giAFrame?.(),
    crewData:
      prev.crewData ||
      ((d) => {
        const s = shared(d);
        return (s.crew ||= d.createBuffer({
          label: 'gi-crew-empty',
          size: 256,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        }));
      }),
  });
}
/*                                                                                             */
export async function attach(device, rec) {
  if (!ON) return null;
  const A = await fetchAll(),
    S = A.shots[rec.id];
  if (!S) return null;
  const s = shared(device),
    C = early[rec.id] || build(A, S),
    size = C.F.byteLength;
  early[rec.id] = null;
  const own = device.createBuffer({ label: 'gi-shot', size, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(own, 0, C.F);
  globalThis.__mf?.(C.F);
  C.F = null;
  if (--A.left <= 0) {
    if (Object.keys(A.shots).every((k) => k in early)) {
      globalThis.__mf?.(A.body);
    }
    load = null;
    CI = CW = CO = null;
  }
  G.__budget?.merged?.('gi');
  if (rec.S?.grade && typeof rec.S.grade === 'object')
    rec.S.grade = {
      ...rec.S.grade,
      exposure: (rec.S.grade.exposure ?? 1) * C.ex,
      local: (rec.S.grade.local ?? 0) + C.local,
    };
  rec.giAFrame = () => {
    if (s.cur !== own) {
      const e = device.createCommandEncoder();
      e.copyBufferToBuffer(own, 0, s.buf, 0, size);
      device.queue.submit([e.finish()]);
      s.cur = own;
    }
  };
  return rec.giAFrame;
}
export const code = (R) =>
  !ON
    ? ''
    : /* wgsl */ `
@group(1) @binding(12) var<storage, read> giData: array<vec4f>;
@group(1) @binding(13) var<storage, read> giCrewData: array<vec4f>;
${GI_ENV_WGSL}
${GI_SUN_WGSL}
${GI_CREW_WGSL}
var<private> giAMover: f32;
var<private> giAOut: vec2u;
// Without the crew part: each body capsule removes the cached light behind it and adds what the body returns.
//                                                           
${
  GI_CREW_ON
    ? ''
    : `fn giABodies(p: vec3f, n: vec3f, e: vec3f, mover: f32, cell: i32) -> vec4f {
  var keep = 1.0; var add = vec3f(0); let L = giData[1].xyz; let D = giData[cell + 61].xyz; let M = giData[cell + 62];
  let ey = max(e.g, 1e-4);
  for (var k = 0; k < min(i32(K(8).x), 4); k++) {
    let B = K(${R.fig} + k * 2); let C = K(${R.fig + 1} + k * 2);
    if (distance(p, B.xyz) > B.w + 1.4) { continue; }
    let sv = max(giSunVis(B.xyz), giSunVis(B.xyz + L * 0.4));
    for (var i = 0; i < min(i32(C.x), 12); i++) {
      let j = ${R.cap} + (k * ${R.ns} + i) * 3; let a = K(j); let b = K(j + 1);
      let c = lkNear(p, a.xyz, b.xyz); let dv = c - p; let d = max(length(dv), 1e-3); let l = dv / d; let r = a.w * 1.2;
      if (d > 1.6) { continue; }
      let own = select(1.0, smoothstep(r * 0.27, r * 2.57, d), mover > 0.5);
      let sr = min(r / d, 1.0); let cs = dot(n, l);
      let ff = min(min(sr * sr * (1.0 + min(b.w / max(d, r), 3.0) * 0.5), 0.9) * saturate((cs + sr) / (1.0 + sr)) * own * (1.0 - smoothstep(1.0, 1.6, d)) * 1.2, 0.95);
      if (ff < 0.003) { continue; }
      let rad = max(M.g * (1.0 + 3.6 * dot(D, l)), 0.0);
      let behind = min(mix(ff, min(1.0, ff * rad / ey), 0.3), 0.95);
      let mu = clamp(-dot(l, L), -1.0, 1.0); let ph = (sqrt(max(1.0 - mu * mu, 0.0)) + (3.14159 - acos(mu)) * mu) / 3.14159;
      add += K(j + 2).rgb * (vec3f(ph * 0.667 * 0.31 * sv * M.w) + M.rgb * 0.71) * (ff * keep);
      keep *= 1.0 - behind;
    }
  }
  return vec4f(e * keep + add, keep);
}
`
}
fn giATone(c: vec3f) -> vec3f {
  let y = dot(c, vec3f(0.2126, 0.7152, 0.0722)); let k = giData[9].w; let T = giData[10].zw;
  if (y <= 1e-7 || (k == 1.0 && T.x == 0.0)) { return c; }
  var y2 = 0.18 * pow(y / 0.18, k);
  if (T.x > 0.0) { let u = y2 / T.y; y2 *= pow(u * u / (1.0 + u * u), T.x * 0.5); }
  return c * (y2 / y);
}
fn giAGather(pc: vec3f, n: vec3f) -> LkI {
  let p = pc + OF.cam.xyz; let mv = giAMover;
  var o: LkI; o.vis = 1.0; o.ins = 0.0; o.dir = vec3f(0); giAOut = vec2u(0);
  if (mv > 0.5) { let f = giAField(p + n * 0.05, n); o.e = f.rgb; o.open = f.w; }
  else { let s = giAStatic(p, n, false); o.e = s.e; o.open = s.open; }
  let cell = giAAt(select(1, 0, giAIn(p) > 0.0), p + n * 0.05);
  ${GI_CREW_ON ? '' : '{ let b = giABodies(p, n, o.e, mv, cell); o.e = b.rgb; o.vis = b.w; }'}
  o.e = giCrew(p, n, o.e, mv);
  if (mv > 0.5) {
    //                                                             
    giAOut = vec2u(u32(cell) + 1u, bitcast<u32>(clamp((o.e.g + 0.003) / (giAGrid(cell, n).g + 0.003), 0.25, 3.0)));
  }
  o.open = saturate(o.open);
  return o;
}
`;
