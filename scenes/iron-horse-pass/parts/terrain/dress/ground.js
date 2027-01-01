//
//
//
import { upload } from '../range/gpu.js';
import { boxBlur, downsample, ss } from '../range/grid.js';
import { param, dressed, HANDOVER, coverReader } from './cover.js';
import { detailTiles, siteMaps, shotEyes, detailWGSL, DETAIL } from './detail.js';
import { rimField, drawRim } from './rim.js';
import * as D from './plan.js';
import { BRAID, braidMap } from './braid.js';
import { ledgeInit } from '../ledge/index.js';

export const LOOK = { rock: 0.115, joint: 0.8, gravel: 0.27, canopy: 1.0, crag: 1.0, shade: 0.8, fill: 0.4, detail: 1 };

const f = (v) => (+v).toFixed(4),
  v3 = (c) => `vec3f(${c.map(f).join(',')})`;

//
export function riverRows() {
  const o = new Float32Array(D.NZ * 8),
    T = D.table,
    C = D.COLS;
  for (let i = 0; i < D.NZ; i++) {
    const a = i * C;
    o.set([T[a + 5], T[a + 7], T[a + 6], T[a + 11], T[a + 8], T[a + 9], T[a + 10], T[a + 13]], i * 8);
  }
  return o;
}

//
export async function dressLand(ctx, land, r) {
  await ledgeInit(ctx, land, r);
  //
  if (ctx.terrain && dressed(ctx))
    ctx.terrain.valleyQueries = async (E, opts) => (await import('../../forest/valley.js')).valleyQueries(ctx, E, opts);
  const dg = await dressGround(ctx, land, r);
  if (!dg) return ctx;
  {
    const b = await (await import('./banks.js')).dressBanks(ctx, land, r, dg);
    r.shaderHook = b.hook;
    return b.wrap(ctx);
  }
}

//
//
//
//
//
//
//
export async function dressGround(ctx, land, r = {}) {
  let own = r.rockShade || ctx.terrain?.rockShade || null,
    old = !own && r.shaderHook?.wgsl ? r.shaderHook : null;
  if (ctx.baking || !ctx.device || old?.replaceDress || !dressed(ctx) || !param(ctx, 'dressground', 1)) return null;
  //
  if (!own && !old && param(ctx, 'granite', 1)) own = (await import('../granite.js')).graniteShade(ctx);
  const ext = own || old;
  const K = { ...LOOK };
  for (const k in K) K[k] = param(ctx, 'dg_' + k, K[k]);
  const dev = ctx.device,
    P = land.grids.map((g) => g.vcover),
    n = P[1].n;
  //
  const O = P[2],
    oc = (2 * O.half) / O.n;
  let cx = 0;
  for (const a of D.V.AXIS) cx += a[1] / D.V.AXIS.length;
  const cz = (D.V.AXIS[0][0] + D.V.AXIS.at(-1)[0]) / 2;
  const oi = Math.max(0, Math.min(O.n - n, Math.round((cx + O.half) / oc - n / 2))),
    oj = Math.max(0, Math.min(O.n - n, Math.round((cz + O.half) / oc - n / 2)));
  const crop = (A) => {
    const o = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) o.set(A.subarray(((j + oj) * O.n + oi) * 4, ((j + oj) * O.n + oi + n) * 4), j * n * 4);
    return o;
  };
  const fit = (p, A) => {
    if (p.n === n) return A;
    const o = new Uint8Array(n * n * 4),
      s = new Uint32Array(A.buffer),
      d = new Uint32Array(o.buffer);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) d[j * n + i] = s[(((j * p.n) / n) | 0) * p.n + (((i * p.n) / n) | 0)];
    return o;
  };
  const [A0, C0] = extend(land.grids[0], P[0]),
    [A1, C1] = extend(land.grids[1], P[1]);
  const layers = [
    fit(P[0], A0),
    fit(P[0], P[0].B),
    fit(P[0], C0),
    A1,
    P[1].B,
    C1,
    ...['A', 'B', 'C'].map((k) => crop(O[k])),
    braidMap(n, D.riverHalf),
  ];
  const Hat = ctx.terrain?.heightAt || (() => 0),
    eyes = await shotEyes(),
    near5 = eyes.find((e) => e.close);
  const rim = near5 ? rimField(Hat, near5) : null;
  layers.push(
    ...[...detailTiles(), ...siteMaps(Hat, coverReader(land.grids, true).at), ...(rim ? [rim.map] : [])].map((A) =>
      fit({ n: DETAIL }, A),
    ),
  );
  const view = upload(dev, 'dressCover', n, layers, Math.log2(n) + 1);
  if (rim && ctx.terrain)
    try {
      await drawRim(ctx, rim, near5.close, near5.t0, near5.t1);
    } catch (err) {
      console.warn('dress rim:', err);
    }
  const rows = ctx.buffer(riverRows(), 128);
  const bindings = [
    ...(ext?.bindings || []),
    {
      binding: 14,
      layout: { visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } },
      resource: view,
    },
    { binding: 15, layout: { visibility: 2, buffer: { type: 'read-only-storage' } }, resource: { buffer: rows } },
  ];
  const win = { x0: -O.half + oi * oc, z0: -O.half + oj * oc, size: n * oc };
  const mode = own
    ? { scree: !!own.scree, call: 'rockShade(I)' }
    : old
      ? { scree: !!old.scree, call: 'dgFromSurf(I)' }
      : null;
  const code = wgsl(K, P, win, rim?.box, mode, eyes) + (own ? '\n' + own.wgsl + '\n' : '');
  const hook = old
    ? { ...old, bindings }
    : {
        bindings,
        matFamilies: own?.matFamilies,
        wgsl: 'struct RockSurf { albedo: vec3f, n: vec3f, rough: f32, ao: f32 };\nfn rockSurface(p: vec3f, n: vec3f, rockW: f32, baseAlbedo: vec3f) -> RockSurf { return RockSurf(baseAlbedo, n, 0.9, 1.0); }',
      };
  return { hook, wrap: (c) => wrap(c, code, !!old) };
}

//
//
function extend(g, P) {
  const n = P.n,
    f = g.n / n,
    c = (2 * g.half) / n,
    N = n * n;
  const w = new Float32Array(N);
  for (let k = 0; k < N; k++) w[k] = P.C[k * 4] / 255;
  const near = boxBlur(w, n, Math.max(1, Math.round(50 / c)), 2),
    H = f > 1 ? downsample(g.heights, g.n, f) : g.heights;
  const A = P.A.slice(),
    C = P.C.slice();
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      if (w[k] > 0.7 || near[k] < 0.01) continue;
      const o = (j * f * g.n + i * f) * 4,
        rock = g.maskA[o] / 255,
        scree = g.maskA[o + 1] / 255;
      const sl = Math.hypot(H[k + 1] - H[k - 1], H[k + n] - H[k - n]) / (2 * c);
      const e = ss(0.01, 0.12, near[k]) * ss(0.2, 0.6, rock + scree) * ss(0.4, 0.8, sl);
      if (e <= w[k] * 0.5) continue;
      const m = 1 - ss(0.2, 0.7, w[k]);
      A[k * 4] += (rock * 255 - A[k * 4]) * m;
      A[k * 4 + 1] += (scree * 255 - A[k * 4 + 1]) * m;
      C[k * 4] = Math.max(C[k * 4], e * 255);
      C[k * 4 + 2] += (128 - C[k * 4 + 2]) * m;
      C[k * 4 + 3] += (128 - C[k * 4 + 3]) * m;
    }
  return [A, C];
}

function wrap(ctx, code, keepOld) {
  const add = (desc) => {
    if (desc.label !== 'land' || !desc.code) return ctx.addDrawable(desc);
    let s = desc.code;
    const a = 'let near = M.c.x;',
      b = 'let own = smoothstep(-pen, pen, M.clr + 0.6 * pen);';
    if (!s.includes(a) || !s.includes(b)) {
      console.warn('dress: land shader changed, ground left as is');
      return ctx.addDrawable(desc);
    }
    const cf = s.includes('fn cfMap(');
    s = s.replace(/if \(rockW > 0\.0\) \{ let rs = rockSurface[^\n]*\n/, (m) =>
      keepOld ? m.replace('if (rockW > 0.0) {', 'if (rockW > 0.0 && dgW <= 0.0) {') : '\n',
    );
    s = s.replace(
      a,
      `var dgFill = 0.0; var col0 = vec3f(0.0);
  let dgW = dgSeam(dgWeight(p.xz), p.xz);
  let near = select(M.c.x, 1.0, dgW > 0.995);`,
    );
    s = s.replace('if (near > 0.001) {', 'if (near > 0.001 && dgW <= 0.995) {');
    //
    s = s
      .replace('let cfC = cfCalm(p.xz);', 'let cfC = cfCalm(p.xz) * (1.0 - dgW);')
      .replace('let cm = cfMap(p.xz);', 'let cm = cfMap(p.xz) * (1.0 - dgW);');
    s = s.replace(
      b,
      `if (dgW > 0.0) {
    let G = dgSurface(p, N0, V, dx, dy, fw, M.g.w, ${cf ? 'cfMap(p.xz)' : 'vec4f(0.0)'});
    alb = mix(alb, G.alb, dgW); N = normalize(mix(N, G.n, dgW)); ao = mix(ao, G.ao, dgW); micro = mix(micro, G.vis, dgW);
    wrap = mix(wrap, G.wrap, dgW); rough = mix(rough, G.rough, dgW); high = mix(high, G.high, dgW); model = mix(model, G.model, dgW);
    dgFill = G.fill * dgW;
  }
  ${b}`,
    );
    s = s.replace(
      'let nl = dot(N, frame.sunDir.xyz);',
      `let nl = dot(N, frame.sunDir.xyz);
  if (dgFill > 0.0) { col0 = alb * frame.sunE.rgb * vec3f(1.0, 1.0, 1.0) * dgFill * (1.0 - saturate(sun * 1.5)) * (0.55 + 0.45 * saturate(dot(N, normalize(vec3f(0.5, 0.8, 0.3))))); }`,
    );
    s = s.replace(
      'var col = alb * (frame.sunE.rgb * d * sun + amb);',
      'var col = alb * (frame.sunE.rgb * d * sun + amb) + col0;',
    );
    return ctx.addDrawable({ ...desc, code: s + '\n' + code });
  };
  return new Proxy(ctx, { get: (o, k) => (k === 'addDrawable' ? add : o[k]) });
}

const wgsl = (K, P, W, rim, ext, eyes) => /*wgsl*/ `
@group(1) @binding(14) var dgMaps: texture_2d_array<f32>;
@group(1) @binding(15) var<storage, read> dgRiv: array<vec4f>;
struct DgCov { a: vec4f, b: vec4f, c: vec4f };
struct DgOut { alb: vec3f, n: vec3f, ao: f32, vis: f32, wrap: f32, rough: f32, high: f32, model: f32, fill: f32 };
const DG_H0 = ${f(P[0].half)}; const DG_H1 = ${f(P[1].half)};
const DG_O = vec2f(${f(W.x0)}, ${f(W.z0)}); const DG_S = ${f(W.size)};
const DG_BED = ${v3(D.BED)};
fn dgTap(uv: vec2f, l: i32, lod: f32) -> vec4f { return textureSampleLevel(dgMaps, rgClamp, uv, l, lod); }
fn dgSet(uv: vec2f, l: i32, lod: f32) -> DgCov { return DgCov(dgTap(uv, l, lod), dgTap(uv, l + 1, lod), dgTap(uv, l + 2, lod)); }
fn dgMix(a: DgCov, b: DgCov, w: f32) -> DgCov { return DgCov(mix(a.a, b.a, w), mix(a.b, b.b, w), mix(a.c, b.c, w)); }
fn dgOuter(xz: vec2f) -> f32 { let u = (xz - DG_O) / DG_S; let e = min(min(u.x, u.y), min(1.0 - u.x, 1.0 - u.y)); return smoothstep(0.0, 0.04, e); }
fn dgWeight(xz: vec2f) -> f32 {
  let e = max(abs(xz.x), abs(xz.y));
  var w: f32;
  if (e < DG_H0 * 0.9) { w = dgTap(xz / (2.0 * DG_H0) + 0.5, 2, 0.0).x; }
  else if (e < DG_H1 * 0.95) { w = dgTap(xz / (2.0 * DG_H1) + 0.5, 5, 0.0).x; }
  else { w = dgTap((xz - DG_O) / DG_S, 8, 0.0).x * dgOuter(xz); }
  return smoothstep(0.1, 0.6, w);
}
fn dgCover(xz: vec2f, fw: f32) -> DgCov {
  let e = max(abs(xz.x), abs(xz.y));
  let l1 = clamp(log2(max(fw, 1e-3) / (2.0 * DG_H1 / ${f(P[1].n)})), 0.0, 4.0);
  if (e < DG_H0 * 0.97) {
    let a = dgSet(xz / (2.0 * DG_H0) + 0.5, 0, clamp(l1 + 3.0, 0.0, 4.0));
    let w = smoothstep(DG_H0 * 0.8, DG_H0 * 0.97, e);
    if (w > 0.0) { return dgMix(a, dgSet(xz / (2.0 * DG_H1) + 0.5, 3, l1), w); }
    return a;
  }
  if (e < DG_H1 * 0.98) {
    let a = dgSet(xz / (2.0 * DG_H1) + 0.5, 3, l1);
    let w = smoothstep(DG_H1 * 0.85, DG_H1 * 0.98, e);
    if (w > 0.0) { return dgMix(a, dgSet((xz - DG_O) / DG_S, 6, 0.0), w); }
    return a;
  }
  return dgSet((xz - DG_O) / DG_S, 6, clamp(l1 - 1.3, 0.0, 3.0));
}
struct DgR { a: vec4f, b: vec4f };
fn dgRiver(z: f32) -> DgR {
  let q = clamp((z - ${f(D.Z0)}) / ${f(D.DZ)}, 0.0, ${f(D.NZ - 1.01)}); let i = i32(q) * 2; let t = fract(q);
  return DgR(mix(dgRiv[i], dgRiv[i + 2], t), mix(dgRiv[i + 1], dgRiv[i + 3], t));
}
// broad normal of the land, for choosing projections
fn dgBroad(xz: vec2f, N0: vec3f) -> vec3f {
  let e = max(abs(xz.x), abs(xz.y));
  var t: vec2f;
  if (e < DG_H0) { t = textureSampleLevel(lMaps, rgClamp, xz / (2.0 * DG_H0) + 0.5, 0, 5.0).xy; }
  else if (e < DG_H1) { t = textureSampleLevel(lMaps, rgClamp, xz / (2.0 * DG_H1) + 0.5, 4, 3.0).xy; }
  else { return N0; }
  let nn = t * 2.0 - 1.00392;
  return normalize(vec3f(nn.x, sqrt(max(1.0 - dot(nn, nn), 0.01)), nn.y));
}
fn dgHash(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }
// noise on the dominant plane, centred on zero. Layer 3 of rgDet holds slopes in r and g and smooth noise in b and a;
// only the smooth channels are used, since slopes warp anything they offset.
fn dgN(uv: vec2f, a: vec2f, b: vec2f, s: f32) -> vec4f { return (textureSampleGrad(rgDet, rgRep, uv / s, 3, a / s, b / s).wzzw - 0.5) * 4.0; }

fn dgH2(c: vec2f) -> vec2f { var q = fract(vec3f(c.x, c.y, c.x) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
// Large rock masses: irregular cells, taller than wide. Returns the cell's two random values, the distance to its
// border (in cells) and the offset from its centre.
struct DgCell { r: vec2f, edge: f32, o: vec2f };
fn dgCell(q: vec2f) -> DgCell {
  let i = floor(q); let fq = fract(q);
  var d1 = 9.0; var d2 = 9.0; var best = vec2f(0.0); var off = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2f(f32(x), f32(y)); let h = dgH2(i + g + 100.0);
    let o = g + 0.1 + 0.8 * h - fq; let d = length(o * vec2f(1.0, 0.9));
    if (d < d1) { d2 = d1; d1 = d; best = h; off = o; } else if (d < d2) { d2 = d; }
  } }
  return DgCell(best, d2 - d1, off);
}
// The braid plain of the gorge: metres outside the gravel, dryness of the gravel, willow, old swale.
fn dgBraid(rd: f32, z: f32, lod: f32) -> vec4f {
  let b = dgTap(vec2f((rd - ${f(BRAID.d0)}) / ${f(BRAID.d1 - BRAID.d0)}, (z - ${f(BRAID.z0)}) / ${f(BRAID.z1 - BRAID.z0)}), 9, lod);
  return vec4f((b.x * 2.0 - 1.0) * ${f(BRAID.range)}, b.yzw);
}
${detailWGSL(10, eyes, K.detail, rim)}
// On the approach the seam with the older ground runs between tussocks instead of dissolving.
fn dgSeam(w: f32, xz: vec2f) -> f32 {
  if (w <= 0.0 || w >= 0.995) { return w; }
  let M = dgRim(xz); if (M.y <= 0.0) { return w; }
  let t = dgTap(xz / DG_RIM, DG_L0, 0.0);
  let e = smoothstep(0.4, 0.6, w + ((t.y - 0.5) * 1.2 + (t.x - 0.5)) * 4.0 * w * (1.0 - w));
  return mix(w, max(e, (1.0 - smoothstep(0.3, 0.45, M.x)) * smoothstep(0.0, 0.2, w)), M.y * DG_GAIN);
}
fn dgHill(xz: vec2f) -> f32 {
  let s = dot(xz, vec2f(${f(D.TRACK_DIR[0])}, ${f(D.TRACK_DIR[1])})); let l = dot(xz, vec2f(${f(-D.TRACK_DIR[1])}, ${f(D.TRACK_DIR[0])}));
  return smoothstep(${f(D.HILL_FROM - 25)}, ${f(D.HILL_FROM + 15)}, s) * (1.0 - smoothstep(${f(D.CROSS.s1 + 260)}, ${f(D.CROSS.s1 + 480)}, s)) * (1.0 - smoothstep(230.0, 420.0, abs(l)));
}

// What a replacement rock shader receives and returns.
// p world position; n geometric normal; nb broad normal; v toward the eye; dx, dy screen derivatives of p; fw pixel size in m;
// base mean albedo; w share of rock here; cav cavity (-1 ridge .. 1 hollow); occ occlusion; above height over the river; scree 1 on scree.
struct DgRockIn { p: vec3f, n: vec3f, nb: vec3f, v: vec3f, dx: vec3f, dy: vec3f, fw: f32, base: vec3f, w: f32, cav: f32, occ: f32, above: f32, scree: f32 };
// vis multiplies direct sun (self shadowing).
struct DgRockOut { albedo: vec3f, n: vec3f, rough: f32, ao: f32, vis: f32 };
fn dgRockDefault(I: DgRockIn) -> DgRockOut { return DgRockOut(I.base * (1.0 - 0.3 * saturate(I.cav)), I.n, 0.9, 1.0, 1.0); }
${ext && ext.call.startsWith('dgFrom') ? 'fn dgFromSurf(I: DgRockIn) -> DgRockOut { let S = rockSurface(I.p, I.n, I.w, I.base); return DgRockOut(S.albedo, normalize(S.n), S.rough, S.ao, 1.0); }' : ''}
var<private> dgRough: f32;

fn dgSurface(p: vec3f, N0: vec3f, V: vec3f, dx: vec3f, dy: vec3f, fw0: f32, occ: f32, cm: vec4f) -> DgOut {
  let dist = distance(p, frame.camPos.xyz);
  let fw = clamp(fw0, 1e-3, 60.0);
  let foot = sqrt(max(length(dx) * length(dy), 1e-6));
  let Nb = dgBroad(p.xz, N0);
  let L = frame.sunDir.xyz;
  // one projection per patch for the noise
  var T = vec3f(1.0, 0.0, 0.0); var B = vec3f(0.0, 0.0, 1.0);
  if (Nb.y < 0.72) {
    let an = round(atan2(Nb.z, Nb.x) / 0.7853982) * 0.7853982; let dn = vec3f(cos(an), 0.0, sin(an));
    T = vec3f(-dn.z, 0.0, dn.x); B = normalize(vec3f(0.0, 1.0, 0.0) - dn * 0.8);
  }
  let uv = vec2f(dot(p, T), dot(p, B)); let ua = vec2f(dot(dx, T), dot(dx, B)); let ub = vec2f(dot(dy, T), dot(dy, B));
  let n1 = dgN(p.xz + p.y * vec2f(0.4, -0.3), dx.xz, dy.xz, 420.0);
  let n0 = dgN(p.xz + p.y * vec2f(-0.5, 0.6) + 400.0, dx.xz, dy.xz, 1500.0);
  let n2 = dgN(uv + 31.0, ua, ub, 90.0);
  let n3 = dgN(uv.yx + 7.0, ua.yx, ub.yx, 19.0);
  let C = dgCover(p.xz + vec2f(n2.z, n2.w) * 2.5, fw);
  let cav = C.c.z * 2.0 - 1.0; let moist = C.c.w; let ledge = C.c.y;
  let larch = C.b.x; let ava = C.b.z; let mead = C.b.w;
  let R = dgRiver(p.z);
  let above = p.y - R.a.y;
  let rd = p.x - R.a.x; let re = abs(rd) * R.b.w - R.a.z;
  let slope = sqrt(max(1.0 - N0.y * N0.y, 0.0)) / max(N0.y, 0.15);
  // the shaded gorge upstream of the crossing
  let gorge = smoothstep(${f(D.GORGE.z0 + 60)}, ${f(D.GORGE.z1)}, p.z) * (1.0 - smoothstep(${f(-D.GORGE.z2)}, ${f(-D.GORGE.z3 - 100)}, -p.z + 60.0 * n1.z))
    * select(1.0 - smoothstep(90.0, 200.0, rd), 1.0 - smoothstep(280.0, 420.0, -rd), rd < 0.0) * (1.0 - smoothstep(90.0, 160.0, above));

  // ---- strata: beds of uneven thickness along one shared dip
  let sb = dot(p, DG_BED) + 3.0 * n1.z;
  let bedI = floor(sb / 9.0); let bedF = fract(sb / 9.0);
  let bedT = dgHash(bedI) - 0.5; let bedT2 = dgHash(floor(sb / 31.0) + 17.0) - 0.5;
  let bedK = 1.0 - smoothstep(1.5, 5.0, fw);

  // ---- crag relief in the range frame
  let rp = rgPos(p); let rn = rgDir(N0); let rdx = rgPos(dx); let rdy = rgPos(dy);
  var F = rgCragFrame(rgDir(Nb), rn, 0.06 * n1.z);
  if (Nb.y + 0.05 * n1.z > 0.86) { F.T = vec3f(1.0, 0.0, 0.0); F.V = vec3f(0.0, 0.0, 1.0); F.sel = TOPSEL; } else { F.V *= 1.5; }
  let farK = smoothstep(250.0, 1400.0, dist);
  let hill = dgHill(p.xz);
  let bare0 = saturate(C.a.x + C.a.y);
  var G = vec3f(0.0); var rel = 0.0; var tv = 0.0; var csh = 0.0;
  if (bare0 > 0.03 || (slope > 0.5 && hill < 0.9)) {
    let ck = ${f(K.crag)};
    let A = rgCrag(F, rp, rdx * 0.7, rdy * 0.7, 1.0 / 520.0, vec2f(0.1, 0.3), 1.0 * ck);
    var Bc: rgD; if (bare0 > 0.03) { Bc = rgCrag(F, rp, rdx * 0.7, rdy * 0.7, 1.0 / 150.0, vec2f(0.61, 0.17), 0.9 * ck); }
    let calm = mix(0.55, 0.8, farK);
    G = rgDir(A.g * mix(0.6, 1.1, farK) + Bc.g * 0.9 * calm); rel = A.h * mix(0.45, 0.6, farK) + Bc.h * 0.5 * calm; tv = A.aux * 0.35 * mix(0.6, 1.0, farK) + Bc.aux * 0.3 * calm;
    csh = 1.0 - (1.0 - A.sh * mix(0.4, 1.0, farK)) * (1.0 - Bc.sh * calm);
  }

  // ---- cover, cut crisply by the relief
  let filt = smoothstep(3.0, 25.0, fw);
  let bw = mix(0.1, 0.45, filt);
  let cut = mix(0.35 * rel + 0.3 * n2.z + 0.2 * n3.z + 0.25 * bedT * bedK, 0.25 * rel + 0.3 * n1.z, farK);
  let ek = saturate(4.0 * bare0 * (1.0 - bare0) * 1.4);
  var bare = smoothstep(0.5 - bw, 0.5 + bw, bare0 + cut * ek - 0.25 * ledge * ek);
  // small outcrops on steep turf, turf in pockets of the rock
  bare = max(bare, smoothstep(0.9, 1.2, slope * 0.6 + 0.35 * n2.w + 0.3 * rel) * 0.9 * smoothstep(0.7, 1.1, slope) * (1.0 - hill));
  bare *= 1.0 - 0.85 * (1.0 - smoothstep(0.3, 0.7, C.a.x) * (1.0 - farK)) * smoothstep(0.55, 0.7, 0.3 * n2.w - 0.25 * rel + 0.4 * cav + 0.9 * (N0.y - 0.62) + 0.25 + 0.2 * n3.w) * smoothstep(0.5, 0.65, N0.y) * (1.0 - smoothstep(450.0, 650.0, p.y));
  // On the high open slopes cover gathers in broad masses: turf holds the benches and hollows, rock the steep ribs.
  let alp = smoothstep(120.0, 260.0, above) * smoothstep(500.0, 900.0, length(p.xz)) * DG_GAIN;
  if (alp > 0.0) {
    let bsl = sqrt(max(1.0 - Nb.y * Nb.y, 0.0)) / max(Nb.y, 0.2);
    let calmB = smoothstep(0.44, 0.56, bare0 + 0.6 * (bsl - 0.72) - 0.4 * cav + 0.15 * n1.z + 0.12 * rel + 0.05 * n3.z);
    bare = mix(bare, mix(calmB, bare, 0.7 * smoothstep(0.85, 1.0, bare0)), alp);
  }
  // ---- surface detail at true size
  let fp = max(foot, 1e-3);
  let res = dgRes(3.0, fp);
  let gcut = (n3.z + 0.5 * n3.w) * 1.5 * res;
  let RM = dgRim(p.xz);
  let shelf = RM.y * DG_GAIN; var earth = 0.0;
  if (shelf > 0.0) {
    // on the approach growth holds where soil can rest and trails down the face in tongues, over a crumbling band of soil
    let hold = RM.x + 0.06 * n3.z;
    bare = mix(bare, 1.0 - smoothstep(0.46, 0.54, hold), shelf);
    earth = shelf * smoothstep(0.34, 0.5, hold + 0.04 * n3.w) * (1.0 - 0.6 * smoothstep(1.5, 3.5, slope));
  }
  let rs0 = max(C.a.x / max(bare0, 1e-3), shelf);
  let rs = mix(select(rs0, 1.0, bare0 < 0.05), smoothstep(0.35, 0.65, rs0 + 0.4 * rel), 4.0 * rs0 * (1.0 - rs0));
  // gravel: the corridor is redrawn per pixel so its edge stays crisp
  let bar = select(R.b.y, R.b.x, rd < 0.0);
  let ge = re - bar + (6.0 * n2.z + 2.5 * n3.z + 8.0 * n1.z) * smoothstep(3.0, 15.0, bar) + 1.5 * n3.z;
  let gw = 0.4 + fp;
  var grav = R.a.w * (1.0 - smoothstep(-gw, gw, ge + gcut)) * (1.0 - smoothstep(5.0, 10.0, above + 1.5 * n2.w));
  // on the gorge floor the braid plain decides
  var plain = 0.0; var BR = vec4f(16.0, 0.5, 0.0, 0.0);
  if (p.z > ${f(BRAID.z0)} && p.z < ${f(BRAID.z1)} && rd > ${f(BRAID.d0)} && rd < ${f(BRAID.d1)}) {
    plain = smoothstep(${f(BRAID.z1)}, ${f(BRAID.z1 - 80)}, p.z) * smoothstep(${f(BRAID.z0)}, ${f(BRAID.z0 + 160)}, p.z)
      * smoothstep(${f(BRAID.d0)}, ${f(BRAID.d0 + 30)}, rd) * (1.0 - smoothstep(${f(BRAID.d1 - 30)}, ${f(BRAID.d1)}, rd)) * (1.0 - smoothstep(11.0, 17.0, above + 2.0 * n2.w));
    if (plain > 0.0) {
      BR = dgBraid(rd, p.z, clamp(log2(max(foot, 0.5) / 1.2), 0.0, 4.0));
      let ew = 0.3 + 0.8 * fp;
      grav = mix(grav, R.a.w * (1.0 - smoothstep(-ew, ew, BR.x + gcut + 1.0 * n3.w)), plain);
    }
  }
  grav = max(grav, R.a.w * (1.0 - smoothstep(2.0, 3.0 + fp, re + n3.z + 0.5 * gcut)) * (1.0 - smoothstep(2.0, 5.0, above)));
  // cut banks: the current undercuts the outside of bends and leaves raw gravel on the steep faces
  let outer = saturate(0.5 - (R.b.y - R.b.x) * sign(rd) * 0.05);
  let bank = R.a.w * (1.0 - plain) * (1.0 - smoothstep(8.0, 18.0 + 10.0 * outer, re + 2.0 * gcut)) * (1.0 - smoothstep(3.0, 6.0 + 4.0 * outer, above + gcut + 1.5 * n2.w)) * smoothstep(0.3, 0.45, slope + 0.15 * n3.z);
  grav = max(grav, bank * (1.0 - C.a.x * 0.7));
  bare *= 1.0 - grav;
  let rock = bare * rs; let scree = bare - rock; let soil = max(1.0 - bare - grav, 0.0);

  var alb = vec3f(0.0); var g = vec3f(0.0); var ao = 0.0; var vis = 0.0; var wrap = 0.0;

  // fall-line frame for rills and debris: x across, y down the slope
  let fan = round(atan2(Nb.z, Nb.x + 1e-4) / 0.7853982) * 0.7853982; let dn = vec2f(cos(fan), sin(fan)); let ac = vec2f(-dn.y, dn.x);
  let fs2 = vec2f(1.0, 0.6) / DG_FLOW;
  let fq = vec2f(dot(p.xz, ac), dot(p.xz, dn) - p.y) * fs2;
  let fa = vec2f(dot(dx.xz, ac), dot(dx.xz, dn) - dx.y) * fs2; let fb = vec2f(dot(dy.xz, ac), dot(dy.xz, dn) - dy.y) * fs2;

  // ---- rock
  dgRough = -1.0;
  ${
    ext
      ? `let extW = rock${ext.scree ? ' + scree' : ''};
  if (extW > 0.01) {
    let I = DgRockIn(p, N0, Nb, V, dx, dy, fw, vec3f(${f(K.rock)}, ${f(K.rock * 0.99)}, ${f(K.rock * 0.98)}), extW, cav, occ, above, ${ext.scree ? 'scree / extW' : '0.0'});
    let S = ${ext.call};
    alb += S.albedo * extW; g += (N0 - normalize(S.n)) * extW; ao += S.ao * extW; vis += S.vis * extW; dgRough = mix(0.95, S.rough, extW);
  }`
      : ''
  }
  if (${ext ? 'false' : 'rock > 0.01'}) {
    let base = vec3f(${f(K.rock)}, ${f(K.rock * 0.99)}, ${f(K.rock * 0.98)});
    // plumb streaks
    let st = dgN(vec2f(uv.x, uv.y * 0.1), vec2f(ua.x, ua.y * 0.1), vec2f(ub.x, ub.y * 0.1), 90.0);
    let steep = 1.0 - smoothstep(0.6, 0.85, N0.y);
    let streak = smoothstep(0.3, 1.3, st.z + 0.5 * cav + 0.3 * st.w) * steep;
    var tone = 1.0 + 0.3 * bedT2 + 0.08 * bedT * bedK * farK + 0.3 * n1.w + 0.3 * n0.z;
    tone *= (1.0 - 0.25 * streak) * (1.0 - 0.4 * saturate(cav)) * (1.0 + 0.25 * saturate(-cav));
    var rc = base * max(tone * (1.0 + 0.45 * tv + 0.3 * rel), 0.35);
    rc *= mix(vec3f(1.0), vec3f(1.07, 1.0, 0.92), saturate(bedT2 + 0.5));
    var rg = G - N0 * dot(G, N0);
    // each bed leans its face a little, so the strata catch light in bands
    let upT = DG_BED - N0 * dot(DG_BED, N0);
    rg += upT * (bedT * 0.25 + (bedF - 0.5) * 0.15) * bedK * farK;
    var rao = 1.0 - 0.5 * saturate(-rel * 0.9);
    var rvis = 1.0 - 0.9 * csh;
    // A few large masses on the near faces: each a calm facet with its own lean and value, parted by dark clefts.
    let jk = steep * ${f(K.joint)} * (1.0 - smoothstep(900.0, 1800.0, dist));
    if (jk > 0.01) {
      // one continuous coordinate around the wall, so no seam shows where the projection turns
      let jT = normalize(vec3f(0.6, 0.0, 0.8));
      let jq = vec2f(dot(p, jT) + 0.25 * p.y, p.y);
      let M1 = dgCell(jq / vec2f(22.0, 36.0));
      let M2 = dgCell(jq / vec2f(11.0, 24.0) + 37.0);
      let brk = smoothstep(0.35, 0.7, fract(M1.r.x * 5.7 + M1.r.y * 3.1)); // some masses are broken, most are calm
      let cleft = (1.0 - smoothstep(0.0, 0.1 + fw * 0.05, M1.edge)) * smoothstep(0.0, 0.9, n1.w + 0.5 * n2.z);
      let cleft2 = 0.0;
      let tilt = (M1.r - 0.5) * vec2f(1.2, 0.6) + (M2.r - 0.5) * vec2f(0.9, 0.5) * (0.25 + brk);
      let M3 = dgCell(jq / vec2f(3.5, 8.0) + 71.0);
      let k3 = (1.0 - smoothstep(0.3, 1.2, fw)) * (0.3 + 0.7 * brk);
      let tl = tilt + (M3.r - 0.5) * vec2f(0.7, 0.5) * k3;
      rg = rg * mix(1.0, 0.6 + 0.8 * brk, jk) + (T * tl.x + vec3f(0.0, tl.y, 0.0)) * jk;
      // broad value: per mass, lighter toward the rim and on buttresses, darker in bays and at the foot
      let lift = mix(1.1, 1.05, smoothstep(5.0, 100.0, above));
      // in shade the facets still part by the sky each one faces
      let side = 1.0 + 0.15 * dot(T * tilt.x, normalize(vec3f(L.x, 0.0, L.z))) + 0.15 * tilt.y;
      let val = (0.7 + 0.6 * M1.r.y) * side * lift * (1.0 + 0.35 * clamp(-cav * 1.5, -1.0, 1.0)) * (1.0 + 0.3 * (M2.r.x - 0.5) * (0.3 + brk)) * (1.0 + 0.25 * (M3.r.y - 0.5) * k3 + 0.12 * n3.z);
      let warm = mix(vec3f(0.95, 1.0, 1.06), vec3f(1.08, 1.0, 0.9), M1.r.x);
      let dk = 1.0 - 0.4 * max(cleft, cleft2);
      rc *= mix(vec3f(1.0), warm * val * dk, jk);
      rao *= mix(1.0, (0.9 + 0.3 * M1.r.x) * lift * dk, jk);
      rvis *= mix(1.0, 1.0 - 0.6 * cleft, jk);
    }
    // moss and turf in patches on the near faces
    let moss = 0.6 * smoothstep(0.5, 0.8, n2.w * 0.8 + n1.z * 0.6 + 0.4 * n3.z + 0.5 * cav + 0.8 * ledge + 1.2 * (N0.y - 0.5)) * (1.0 - farK) * (1.0 - smoothstep(300.0, 500.0, p.y));
    rc = mix(rc, mix(vec3f(0.06, 0.075, 0.03), vec3f(0.11, 0.1, 0.05), saturate(0.5 + n3.w)) * (1.0 + 0.3 * n3.z), 0.85 * moss);
    alb += rc * rock; g += rg * rock; ao += rao * rock; vis += rvis * rock;
  }
  // ---- scree: tongues of fresh rubble run down the fall line; the big blocks travel farthest
  if (${ext?.scree ? 'false' : 'scree > 0.01'}) {
    let F = dgD(fq, fa, fb, 2);
    let toe = 1.0 - smoothstep(0.45, 0.8, slope);
    let k = dgRes(8.0, fp) * (1.0 - 0.5 * alp);
    let bl = (F.y - 0.5) * k * (0.8 + 0.6 * toe);
    let fresh = smoothstep(0.2, 0.7, F.x + 0.4 * ava) * k;
    var c = vec3f(0.155, 0.150, 0.143) * (1.0 + 0.1 * gorge) * max(1.0 + 0.5 * (F.z - 0.6) * k + 1.0 * bl + 0.15 * rel + 0.1 * n2.z + 0.2 * fresh, 0.5);
    // moss and turf creep in from the margins of old talus
    let old = smoothstep(0.55, 0.7, (1.0 - bare0) * 1.2 + 0.3 * toe * (1.0 - ava) + 0.5 * (F.z - 0.6) - 0.4 * fresh + 0.2 * n3.z) * (1.0 - 0.7 * alp);
    c = mix(c, vec3f(0.085, 0.088, 0.050) * (1.0 + bl), 0.7 * old);
    alb += c * scree; g += G * 0.3 * scree; ao += (1.0 + 0.5 * bl) * scree; vis += (1.0 - 0.4 * csh) * clamp(1.0 + bl, 0.7, 1.2) * scree;
  }
  // ---- gravel sorted by the current
  if (grav > 0.01) {
    let F = dgD(vec2f(rd, p.z) / DG_FLOW, dx.xz / DG_FLOW, dy.xz / DG_FLOW, 2);
    let fr = dgRes(10.0, fp);
    let dry0 = smoothstep(0.0, 5.0 + fw, re + 1.5 * n3.z) * smoothstep(0.1, 1.2, above + 0.3 * n3.w + 0.02 * re);
    let edgeD = mix(ge, BR.x, plain);
    let bh = (F.z - 0.6) * fr; let bl = (F.y - 0.5) * fr;
    let d0 = mix(0.2 + 0.55 * dry0, 0.15 + 0.95 * BR.y, plain);
    // water lingers in the low beds; crests dry pale
    let wetT = smoothstep(0.4, 0.9, F.x - 1.0 * (d0 - 0.3)) * fr * (1.0 - bank);
    let dry = saturate(d0 + 0.5 * bh - 0.4 * wetT);
    let base = mix(vec3f(1.0, 0.98, 0.95) * ${f(K.gravel)}, vec3f(0.245, 0.225, 0.195), plain) * (1.0 + 0.1 * n1.z);
    var c = base * mix(vec3f(0.55, 0.55, 0.57), vec3f(1.2, 1.17, 1.12), smoothstep(0.1, 0.9, dry)) * max(1.0 + 0.9 * bl, 0.5);
    c = mix(c, vec3f(0.060, 0.068, 0.068), 0.6 * wetT);
    // cut banks show beds of flood gravel laid one over another, earthier toward the top
    let bk = saturate(1.5 / fp - 0.5);
    let bed = mix(0.5, dgHash(floor((p.y + 0.4 * n3.z) / 0.9) + 3.0), bk);
    c = mix(c, mix(vec3f(0.150, 0.132, 0.110), vec3f(0.120, 0.098, 0.075), smoothstep(2.0, 7.0, above)) * (0.8 + 0.4 * bed) * (1.0 + bl), bank);
    // pioneers take the older crests first
    let age = mix(0.8 * smoothstep(6.0, 30.0, re) * smoothstep(-0.3, 0.7, n2.w + 0.6 * n1.w + 0.8 * smoothstep(-15.0, 0.0, ge)), 0.75 * smoothstep(-7.0, 0.0, BR.x) * smoothstep(5.0, 14.0, re), plain);
    let tuft = smoothstep(0.5, 0.62, age + 0.7 * bh + 0.3 * bl - 0.3 * bank) * (1.0 - wetT);
    c = mix(c, vec3f(0.110, 0.108, 0.058) * (1.0 + bl), 0.85 * tuft);
    // a dark line of stranded litter marks the last flood; boulders dropped by floods sit near the water
    c *= 1.0 - 0.35 * (1.0 - smoothstep(0.3, 0.8 + fp, abs(edgeD + 3.0) + gcut)) * saturate(2.0 / fp - 0.5) * smoothstep(3.0, 8.0, re);
    let bo = dgShow(F.w, saturate(0.25 + 0.5 * (1.0 - smoothstep(0.0, 25.0, re)) + 0.3 * bank), res, 0.05);
    c = mix(c, vec3f(0.20, 0.195, 0.19) * max(1.1 + 2.2 * bl, 0.3), bo);
    alb += c * grav; ao += (0.85 + 0.25 * dry + 0.4 * bl) * grav; vis += clamp(1.0 + 0.9 * bl, 0.7, 1.3) * grav;
  }
  // ---- soil: meadow, scrub, forest floor
  if (soil > 0.01) {
    let lu = moist + 0.25 * n1.z + 0.15 * n2.z + 0.25 * cav;
    let rust = smoothstep(0.0, 0.8, n1.w + 0.3 * n3.w + 0.6 * smoothstep(150.0, 450.0, p.y) - 0.3);
    let dens = C.a.w;
    // litter and shade darken the ground between crowns
    let fl = max(smoothstep(0.1, 0.5, dens + 0.2 * n2.z), smoothstep(0.1, 0.45, cm.z + 0.2 * n3.z)) * (1.0 - shelf);
    let SA = dgSite(p.xz, clamp(log2(fp / 2.5), 0.0, 5.0), vec4f(smoothstep(0.3, 0.75, lu + 0.3 * hill), 0.6 * smoothstep(0.1, 0.6, 0.25 + 0.4 * n2.w + 0.5 * smoothstep(0.2, 0.7, slope) + 0.5 * ava - 0.5 * mead), 0.12, 0.5));
    // growth hanging down the face below the lip is read on the face
    let hang = shelf * smoothstep(0.7, 1.3, slope);
    let onF = hang > 0.5; let close = shelf > 0.5; let high = alp > 0.5;
    let wq = select(p.xz + p.y * vec2f(0.35, 0.45), vec2f(p.x + p.z, p.y), onF);
    let wa = select(dx.xz, vec2f(dx.x + dx.z, dx.y), onF); let wb = select(dy.xz, vec2f(dy.x + dy.z, dy.y), onF);
    let ss1 = select(DG_SWARD, DG_RIM, close); let ks = select(DG_GROWTH, DG_RIM * 2.0, close);
    // on high slopes runoff cuts gullies down the fall line
    let gq = vec2f(1.0, 0.4) / DG_GULLY;
    let S = dgD(select(wq / ss1, fq / fs2 * gq, high), select(wa / ss1, fa / fs2 * gq, high), select(wb / ss1, fb / fs2 * gq, high), select(0, 2, high));
    let K = dgD(wq / ks + 0.37, wa / ks, wb / ks, 1);
    let kr = dgRes(ks / 40.0, fp);
    // quieter grain on the gorge floor, where the broad forms should lead
    let calm = max(plain, gorge);
    let sr = select(dgRes(ss1 / 32.0, fp), dgRes(14.0, fp), high);
    let k = sr * (1.0 - 0.3 * calm);
    let rl = select(S.x - 0.5, (S.y - 0.5) * 0.5, high) * k; let tn = select(S.y - 0.5, 0.0, high) * k * (1.0 - 0.4 * calm); let mr = SA.w - 0.5;
    let rill = select(0.0, smoothstep(0.45, 0.9, S.x + 0.25 * cav + 0.15 * n2.z), high) * sr;
    // water in rills and swales keeps the sward green; each group of tussocks has its own cure
    let cure = saturate(SA.x * 1.3 - 0.15 + 0.9 * tn + 0.1 * hill);
    var c = mix(vec3f(0.160, 0.134, 0.078), vec3f(0.080, 0.098, 0.044), cure);
    let alpine = 0.6 * smoothstep(550.0, 850.0, p.y);
    // meadows in the gorge and on the approach stay pale; openings on the hillside are duller
    let pale = max(max(gorge * smoothstep(0.3, 0.7, mead + 0.2 * n3.z), plain * smoothstep(0.1, 0.5, mead + 0.3)), 0.8 * shelf);
    c = mix(c, mix(vec3f(0.185, 0.158, 0.090), vec3f(0.098, 0.118, 0.052), cure) * (1.0 - 0.3 * shelf), pale);
    c = mix(c, vec3f(0.070, 0.062, 0.040), 0.6 * hang);
    c = mix(c, mix(vec3f(0.115, 0.105, 0.065), vec3f(0.070, 0.082, 0.042), cure), 0.8 * hill);
    // high turf: one even olive, greener in the gullies, cured on the ribs, raw earth in the rills
    c = mix(c, mix(vec3f(0.140, 0.118, 0.074), vec3f(0.078, 0.094, 0.050), saturate(0.55 + 0.7 * cav + 0.2 * n1.z + 0.15 * n2.z + 0.4 * rill)), 0.8 * alp);
    c = mix(c, vec3f(0.12, 0.112, 0.085), alpine);
    c = mix(c, mix(vec3f(0.060, 0.058, 0.052), vec3f(0.17, 0.165, 0.16), smoothstep(0.85, 1.0, S.x) * smoothstep(0.2, 0.8, n1.z + cav)), 0.9 * rill);
    let duff = mix(mix(vec3f(0.050, 0.046, 0.030), vec3f(0.085, 0.066, 0.038), saturate(max(larch, cm.w) * 0.8)), vec3f(0.038, 0.048, 0.026), cure);
    c = mix(c, duff, fl);
    c *= max(1.0 + 1.3 * rl + 0.9 * mr + 0.08 * n1.w, 0.4);
    var lit = 1.0 + 1.1 * rl + 0.6 * mr - 0.5 * rill; var occ2 = 1.0 + 0.6 * rl + 0.5 * mr - 0.4 * rill;
    let rimE = max(ek * (1.0 - alp), RM.z * shelf);
    // bare soil where hooves, frost or runoff broke the turf, and fallen wood near the stands
    let lo = select(sr, 0.0, high || close);
    c = mix(c, vec3f(0.115, 0.094, 0.070) * (1.0 + 0.8 * rl), 0.8 * dgShow(S.z, saturate(0.7 * SA.z + 0.4 * rimE), lo, 0.0));
    c = mix(c, mix(vec3f(0.23, 0.21, 0.185), vec3f(0.14, 0.115, 0.09), fl), 0.9 * dgShow(S.w, saturate(0.1 + 0.6 * fl + 0.6 * ava + 0.3 * plain), lo, 0.0));
    // boulders, each with a lit and a shaded facet and a shadow
    let bo = dgShow(K.z, saturate(0.9 * SA.z + 0.3 * rimE) * (1.0 - 0.5 * alp), kr, 0.0);
    let bb = smoothstep(0.47, 0.53, K.w);
    let bsh = bo * (1.0 - bb);
    c = mix(c * (1.0 - 0.4 * bsh), vec3f(0.17, 0.163, 0.152) * (0.6 + 2.2 * (K.w - 0.56)), bo * bb);
    lit = mix(lit * (1.0 - 0.55 * bsh), 0.7 + 1.4 * (K.w - 0.56), bo * bb);
    // shrubs in colonies, each crown lit on its sunny side and throwing a shadow
    let share = mix(mix(saturate(SA.y + 0.2 * rimE), saturate(0.1 + 0.6 * cav + 0.5 * rill), alp), max(RM.w * 0.9, hang), shelf) * (1.0 - alpine);
    let sh0 = dgShow(K.x, share * (1.0 - 0.5 * fl), kr, 0.5);
    let body = smoothstep(0.47, 0.53, K.y);
    let cr = sh0 * mix(0.7, body, kr); let shd = sh0 * (1.0 - body) * kr * saturate((0.5 - K.y) * 4.0);
    let kl = (K.y - 0.77) * 4.5 * kr;
    let tone = saturate(0.3 + 0.5 * rust + 0.3 * n3.w - 0.15 * SA.x + 0.2 * (S.y - 0.5));
    let kc = mix(mix(vec3f(0.046, 0.060, 0.027), vec3f(0.140, 0.115, 0.045), smoothstep(0.35, 0.65, tone)), vec3f(0.135, 0.072, 0.042), smoothstep(0.75, 1.0, tone));
    c = mix(c * (1.0 - 0.4 * shd), kc * (1.05 + 0.6 * kl), cr);
    lit = mix(lit * (1.0 - 0.6 * shd), 1.05 + 0.5 * kl, cr);
    occ2 = mix(occ2 * (1.0 - 0.25 * max(shd, bsh)), 1.0 + 0.35 * kl, cr);
    var gg = G * 0.25 * smoothstep(0.4, 1.0, slope) * (1.0 - 0.4 * alp);
    var a = 0.95 * clamp(occ2, 0.6, 1.3) * (1.0 - 0.35 * max(cm.y, fl * 0.6));
    var v = clamp(lit, 0.45, 1.4) * (1.0 - ${f(K.shade)} * max(cm.x, fl * 0.6 * smoothstep(600.0, 800.0, max(abs(p.x), abs(p.z)))));
    var w = 0.2;
    // painted canopy where placed trees thin out
    let dc = length(p.xz);
    let pk = smoothstep(${f(HANDOVER[0] * 0.6)}, ${f(HANDOVER[1])}, dc);
    let under = max(max(pk, 0.9 * smoothstep(450.0, 1100.0, dist)), 0.8 * smoothstep(500.0, 900.0, dc));
    if (under > 0.01 && dens > 0.02) {
      let o = p.xz + p.y * vec2f(0.3, -0.25);
      let K1 = textureSampleGrad(rgDet, rgRep, o / 260.0, 1, dx.xz / 260.0, dy.xz / 260.0);
      let K2 = textureSampleGrad(rgDet, rgRep, o / 610.0 + 0.4, 1, dx.xz / 610.0, dy.xz / 610.0);
      let cov = 1.0 - exp(-dens * 3.4 / max(dot(V, N0), 0.3));
      let res = 1.0 - smoothstep(3.0, 14.0, fw);
      let crown = mix(1.0, smoothstep(0.0, 0.4, K1.z + (dens - 0.45) * 0.8), res * 0.35);
      let k = saturate(cov * crown * 1.3) * under;
      let share = smoothstep(0.25, 0.75, larch + 0.15 * n1.z) * 0.7;
      let stand = 0.5 * (K1.z + K2.z);
      let cc = mix(vec3f(0.028, 0.042, 0.02), vec3f(0.11, 0.088, 0.045), share) * mix(0.8 + 0.4 * K2.z, 0.6 + 0.9 * stand, res) * max(1.0 + 0.4 * n0.w + 0.2 * n1.w, 0.5) * ${f(K.canopy)};
      c = mix(c, cc, k);
      let cs = (K1.xy + K2.xy) * 2.0 - 2.0;
      gg = mix(gg, vec3f(cs.x, 0.0, cs.y) * 0.8, k);
      a = mix(a, 0.65 + 0.4 * stand, k); v = mix(v, mix(0.9, 0.7 + 0.45 * K1.z, res), k); w = mix(w, 0.25, k);
    }
    c *= mix(1.0, 0.7, hill * fl);
    alb += c * soil; g += gg * soil; ao += a * soil; vis += v * soil; wrap += w * soil;
  }
  if (earth > 0.0) { alb = mix(alb, vec3f(0.085, 0.070, 0.052), 0.7 * earth * rock); }
  // wet margin
  let wet = R.a.w * (1.0 - smoothstep(0.2, 1.6, above + 0.3 * n3.z)) * (1.0 - smoothstep(6.0, 16.0, re));
  alb = mix(alb, 0.5 * alb / (1.0 - 0.47 * alb), wet * 0.8);
  // snow lingers high in hollows
  let sp = (p.y - ${f(D.SNOWLINE)}) / 150.0 + 0.5 * cav + 0.3 * n1.z - 0.3 * rel - 1.5 * smoothstep(0.9, 1.6, slope);
  let snow = smoothstep(-0.1, 0.1 + 0.2 * filt, sp);
  var o: DgOut;
  o.alb = mix(alb, vec3f(0.8, 0.81, 0.83), snow);
  g = mix(g, g * 0.3, snow);
  o.n = normalize(N0 - (g - N0 * dot(g, N0)));
  // the floor of the gorge near the crossing keeps some light
  let deepK = (1.0 - smoothstep(250.0, 600.0, length(p.xz))) * (1.0 - smoothstep(20.0, 110.0, above));
  o.ao = mix(ao, 1.0, snow) * mix(1.0, occ, 0.8 - 0.4 * deepK) * (1.0 + 0.7 * deepK);
  o.vis = mix(vis, 1.0, snow * 0.6) * (1.0 - ${f(K.shade)} * cm.x * (1.0 - soil));
  o.wrap = wrap * (1.0 - snow);
  o.rough = mix(select(0.95, dgRough, dgRough >= 0.0), 0.5, wet);
  // farther out the faceted response of the range keeps relief readable
  o.high = 0.85 * smoothstep(500.0, 1500.0, length(p.xz));
  o.fill = ${f(0.055 * K.fill)} * gorge * mix(1.0, ao, 0.6);
  o.model = clamp(-0.7 * cav - 0.35 * rel * rock, -1.2, 1.0);
  return o;
}
`;
