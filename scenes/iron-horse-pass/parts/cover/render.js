import { cullVP } from '../../core/eng/open-spread-cull.js';
import { LAND8 } from '../terrain/land8.js';
//
import { KINDS, K } from './shapes.js';
import { coverSeen } from './coverseen.js';
import { STRIDE } from './place.js';
import { PALETTES } from './verge-plants.js';
import { MEADOW_PAL } from './meadow.js';
import { WAKE_PAL, WAKE_CULL, WAKE_VERT } from './wake-plants.js';
import { WPAL } from './wear/index.js';

const v3 = (c) => `vec3f(${c.map((x) => (+x).toFixed(4)).join(',')})`;
export function palettes(M) {
  const A = (k, d) => M?.ALBEDO?.[k] || d,
    sc = (c, k) => c.map((x, i) => x * (k[i] ?? k[0]));
  const grass = A('grass', [0.25, 0.195, 0.105]),
    scrub = A('scrub', [0.17, 0.085, 0.045]),
    fern = A('fern', [0.13, 0.11, 0.055]);
  const twig = A('twig', [0.11, 0.09, 0.07]),
    wood = A('timber', [0.185, 0.165, 0.145]),
    dead = A('deadwood', [0.27, 0.26, 0.245]),
    bark = A('bark', [0.12, 0.095, 0.078]);
  const lit = A('litter', [0.155, 0.102, 0.058]),
    moss = A('moss', [0.065, 0.08, 0.035]);
  const bl = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t),
    lush = sc(bl(fern, moss, 0.45), [1.0, 1.15, 0.7]),
    straw = sc(grass, [0.9, 0.93, 0.85]); //
  const gl = 0.3 * grass[0] + 0.6 * grass[1] + 0.1 * grass[2],
    cure = sc(bl(grass, [gl, gl, gl], 0.15), [1.0, 1.0, 1.0]);
  //
  return {
    ...PALETTES,
    meadow: MEADOW_PAL,
    ...WAKE_PAL,
    ...WPAL,
    //
    grass: [straw, bl(lush, straw, 0.15), sc(grass, [0.7, 0.68, 0.72]), lush, twig, sc(grass, [1.05, 1.08, 1.1])],
    sheaf: [
      straw,
      bl(lush, straw, 0.3),
      sc(grass, [0.72, 0.7, 0.75]),
      bl(lush, straw, 0.1),
      twig,
      sc(grass, [1.0, 1.03, 1.05]),
    ],
    turf: [sc(straw, [0.7]), lush, bl(lush, straw, 0.4), sc(grass, [0.65, 0.6, 0.6]), twig, grass],
    sedge: [
      sc(grass, [0.9, 0.85, 0.7]),
      sc(fern, [0.8, 1.0, 0.85]),
      sc(scrub, [1.0, 1.3, 1.1]),
      sc(fern, [0.9, 1.1, 1]),
      twig,
      sc(scrub, [0.6, 0.7, 0.8]),
    ],
    weed: [[0.15, 0.07, 0.04], [0.16, 0.1, 0.045], [0.1, 0.065, 0.04], [0.12, 0.06, 0.035], twig, [0.24, 0.23, 0.21]],
    berry: LAND8.floor
      ? [[0.12, 0.066, 0.042], [0.08, 0.09, 0.035], [0.14, 0.11, 0.045], [0.07, 0.08, 0.035], [0.09, 0.06, 0.04], twig]
      : [
          bl(sc(scrub, [0.8, 0.85, 1.0]), fern, 0.35),
          sc(scrub, [0.8, 1.1, 0.95]),
          [0.14, 0.11, 0.045],
          [0.07, 0.08, 0.035],
          [0.09, 0.06, 0.04],
          twig,
        ],
    hummock: LAND8.floor
      ? [
          sc(cure, [0.82, 0.8, 0.76]),
          bl(lush, cure, 0.3),
          sc(lush, [1.1, 1.15, 1.0]),
          sc(cure, [0.75, 0.72, 0.68]),
          twig,
          grass,
        ]
      : [cure, bl(lush, cure, 0.4), sc(cure, [0.5, 0.48, 0.45]), sc(lush, [0.6]), twig, grass],
    heath: LAND8.floor
      ? [
          [0.062, 0.076, 0.032],
          [0.135, 0.066, 0.04],
          [0.115, 0.085, 0.04],
          [0.09, 0.082, 0.036],
          sc(twig, [0.8]),
          sc(cure, [0.8]),
        ]
      : [[0.042, 0.056, 0.026], [0.062, 0.072, 0.03], [0.085, 0.05, 0.028], [0.065, 0.07, 0.03], sc(twig, [0.8]), twig],
    mat: LAND8.floor
      ? [[0.055, 0.07, 0.03], [0.12, 0.065, 0.04], [0.08, 0.08, 0.03], [0.11, 0.08, 0.04], twig, twig]
      : [[0.055, 0.07, 0.03], [0.07, 0.065, 0.03], [0.13, 0.05, 0.03], [0.1, 0.08, 0.03], twig, twig],
    alder: [[0.17, 0.13, 0.04], [0.1, 0.11, 0.04], [0.13, 0.08, 0.035], [0.08, 0.09, 0.035], [0.12, 0.11, 0.1], twig],
    seedling: [
      M?.larchColor?.(0.45) || A('larch', [0.27, 0.205, 0.04]),
      A('fir', [0.06, 0.086, 0.044]),
      M?.larchColor?.(0.15) || A('larch', [0.2, 0.18, 0.04]),
      A('pine', [0.066, 0.082, 0.04]),
      bark,
      twig,
    ],
    litter: [
      sc(lit, [1.35, 1.05, 0.7]),
      sc(lit, [1.2, 1.04, 0.88]),
      sc(lit, [0.94, 0.9, 0.8]),
      [0.11, 0.075, 0.045],
      [0.1, 0.07, 0.05],
      twig,
    ],
    wood: [sc(bark, [1.1, 1.1, 1.1]), sc(dead, [0.7, 0.7, 0.7]), bark, dead, bark, sc(dead, [0.9, 0.85, 0.8])],
    stone: [
      A('rock', [0.25, 0.24, 0.228]),
      sc(A('rock', [0.25, 0.24, 0.228]), [0.7, 0.7, 0.72]),
      wood,
      wood,
      wood,
      wood,
    ],
  };
}

//
function clumpShade(P, sun, on = () => true) {
  const D = P.data,
    out = new Float32Array(P.n),
    hl = Math.hypot(sun[0], sun[2]) || 1,
    dx = sun[0] / hl,
    dz = sun[2] / hl,
    rise = sun[1] / hl,
    C = 0.9,
    N = 410;
  const U = (x) => {
      const o = x * STRIDE;
      return (D[o] - P.cx) * dx + (D[o + 2] - P.cz) * dz;
    },
    V = (x) => {
      const o = x * STRIDE;
      return (D[o + 2] - P.cz) * dx - (D[o] - P.cx) * dz;
    };
  const W = 2 * N + 20,
    top = new Float32Array(W * 2 * N).fill(-1e5),
    ci = (x) => (Math.floor(V(x) / C) + N) * W + Math.floor(U(x) / C) + N;
  const tall = (o) => {
    const k = KINDS[D[o + 7] >> 2];
    return k.tall
      ? D[o + 5] * k.tall * 0.8
      : k.i === K.hummock
        ? D[o + 5] * 0.55
        : k.i === K.heath
          ? D[o + 5] * 0.22
          : k.i === K.sheaf
            ? D[o + 5] * 0.6
            : k.i === K.headed || k.i === K.sedge
              ? D[o + 5] * 1.0
              : k.name === 'berry' || k.name === 'alder'
                ? D[o + 5] * 0.8
                : k.i === K.tussock
                  ? D[o + 5] * 0.8
                  : D[o + 5] * 0.6;
  };
  for (let i = 0; i < P.n; i++) {
    const o = i * STRIDE;
    if (!on(i) || !KINDS[D[o + 7] >> 2].flex || D[o + 7] >> 2 === K.turf) continue;
    const k = ci(i),
      y = D[o + 1] + tall(o),
      w = KINDS[D[o + 7] >> 2].mass ? Math.floor((D[o + 3] * 0.7) / C) : 0;
    for (let j = -w; j <= w; j++) top[k + j * W] = Math.max(top[k + j * W], y);
  }
  for (let i = 0; i < P.n; i++) {
    const o = i * STRIDE;
    if (!KINDS[D[o + 7] >> 2].flex) continue;
    const k = ci(i),
      h = Math.max(0.15, tall(o));
    let sh = 0;
    for (let j = KINDS[D[o + 7] >> 2].mass ? Math.max(1, Math.ceil(D[o + 3] / C)) : 1; j <= 12; j++)
      sh = Math.max(sh, (top[k + j] - j * C * rise - D[o + 1]) / h);
    out[i] = Math.min(1, sh) * (LAND8.floor ? 0.6 : 1);
  }
  return out;
}

export function buildTemplates(ctx) {
  const T = [],
    V = [],
    I = [],
    Rt = [];
  let nv = 0,
    ni = 0;
  for (const k of KINDS)
    for (let v = 0; v < 4; v++)
      for (let l = 0; l < 3; l++) {
        if (v >= k.nv) {
          T.push({ first: 0, count: 0, rug: 0, base: 0, bound: 1 });
          continue;
        }
        const m = k.make(100 + k.i * 10 + v, l);
        let b = 0,
          top = 0;
        for (let i = 0; i < m.v.length; i += 12) {
          b = Math.max(b, Math.hypot(m.v[i], m.v[i + 1], m.v[i + 2]));
          top = Math.max(top, m.v[i + 1]);
        }
        T.push({ top, first: ni, count: m.i.length, rug: (k.mass && m.rug) || 0, base: nv, bound: b + 0.2 });
        V.push(new Float32Array(m.v));
        {
          const own = k.flex >= 0.6;
          const r = new Float32Array(m.n * 3);
          if (own)
            for (let i = 0; i < m.n; i++) {
              r[i * 3] = m.r[i * 3];
              r[i * 3 + 1] = m.r[i * 3 + 1];
              r[i * 3 + 2] = m.r[i * 3 + 2];
            }
          Rt.push(r);
        }
        I.push(new Uint32Array(m.i));
        nv += m.n;
        ni += m.i.length;
      }
  const va = new Float32Array(nv * 12),
    ia = new Uint32Array(ni);
  let o = 0,
    p = 0;
  for (const a of V) {
    va.set(a, o);
    o += a.length;
  }
  const ra = new Float32Array(nv * 3);
  o = 0;
  for (const a of Rt) {
    ra.set(a, o);
    o += a.length;
  }
  for (const a of I) {
    ia.set(a, p);
    p += a.length;
  }
  return { T, va, ia, ra };
}

function lightWGSL(ctx) {
  const w = ctx.commonWGSL || '',
    has = (f) => new RegExp(`fn\\s+${f}\\s*\\(`).test(w);
  const up = `let up = p + vec3f(0.0, 0.35, 0.0);`;
  const sun =
    has('terrainVisN') && has('objShadow1') && has('dynShadow1') && has('sunAtt')
      ? `${up} var s = terrainVisN(up, vec3f(0.0, 1.0, 0.0)); if (s > 0.0) { let o = frame.sunDir.xyz * 0.4; s *= (objShadow1(up) + objShadow1(up + o + vec3f(0.1, 0.3, 0.0))) * 0.5 * dynShadow1(up) * sunAtt(up); } return s;`
      : `return sunVisVolume(p + vec3f(0.0, 0.5, 0.0));`;
  return `fn cvSun(p: vec3f) -> f32 { ${sun} }
fn cvAmb(p: vec3f, n: vec3f) -> vec3f { return groundAmbient(p + vec3f(0.0, 0.2, 0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0, 1.0, 0.0)) * trainOcc(p, n); }`;
}

export async function makeRenderer(ctx, P, tmpl, wind, M) {
  const d = ctx.device,
    ref = ctx.quality === 'ref',
    NT = tmpl.T.length,
    n = Math.max(1, P.n);
  const pal = palettes(M);
  const ratio = (n, d) => {
    const a = M?.ALBEDO?.[n],
      t = M?.TRANSMIT?.[n];
    return a && t ? a.map((x, i) => Math.min(1.2, t[i] / Math.max(x, 1e-3))) : d;
  };
  //
  const inst = new Float32Array(n * 16),
    counts = new Uint32Array(NT);
  const WK = P.wake,
    n0 = WK ? WK.first : P.n,
    wbinds0 = WK ? [...wind.bindings, WK.binding] : wind.bindings;
  const WV = P.wear ? P.wear.bind(ctx) : null,
    wbinds = WV ? [...wbinds0, WV.binding] : wbinds0;
  const sunD = ctx.layout.SUN_DIR || [0, 1, 0],
    sets = P.sets,
    shade = clumpShade(P, sunD, sets ? (i) => i < (WV ? P.wear.b : sets.split) : WK ? (i) => i < n0 : undefined);
  if (WV) shade.set(P.wear.G.shade, P.wear.b);
  if (sets)
    shade.set(
      clumpShade(P, sunD, (i) => i < sets.kept || (i >= sets.split && i < n0)).subarray(sets.split, n0),
      sets.split,
    );
  for (let i = 0; i < P.n; i++) {
    inst.set(P.data.subarray(i * STRIDE, i * STRIDE + 12), i * 16);
    const kv = P.data[i * STRIDE + 7];
    counts[kv * 3]++;
    if (!KINDS[kv >> 2].solid) {
      inst[i * 16 + 11] = Math.min(0.99, Math.max(0, inst[i * 16 + 11])) + Math.round(shade[i] * 15);
      if (P.seen) {
        const c = (((inst[i * 16 + 2] - P.Z0) / P.MC) | 0) * P.M + (((inst[i * 16] - P.X0) / P.MC) | 0);
        if (P.seen[c] < 240 && KINDS[kv >> 2].flex) inst[i * 16 + 11] += 16;
      }
    }
    if (KINDS[kv >> 2].flex) {
      const c = wind.cell(P.where[i * 2], P.where[i * 2 + 1]);
      inst.set(c, i * 16 + 12);
    }
  }
  //
  const args = new Uint32Array(NT * 5),
    tab = new Float32Array(NT * 4);
  //
  const OFF = new Uint32Array(NT);
  for (let t = 0; t < NT; t++) {
    const c = Math.min(counts[t - (t % 3)], t % 3 === 0 ? (ref ? 6000 : 2500) : 20000);
    OFF[t] = c;
  }
  let total = 0;
  for (let t = 0; t < NT; t++) {
    const c = OFF[t];
    OFF[t] = total;
    total += c;
    args.set([tmpl.T[t].count, 0, tmpl.T[t].first, tmpl.T[t].base, 0], t * 5);
    const k = KINDS[(t / 12) | 0];
    tab.set([OFF[t], c, k.lodD[t % 3], tmpl.T[t].bound], t * 4);
  }
  const ktab = new Float32Array(KINDS.length * 28);
  KINDS.forEach((k, i) => {
    pal[k.pal].forEach((c, j) => ktab.set([...c, k.sh && j ? k.sh[j - 1] : 0], i * 28 + j * 4));
    for (let v = 0; v < k.nv; v++) ktab[i * 28 + 3] = Math.max(ktab[i * 28 + 3], tmpl.T[(i * 4 + v) * 3].top);
    ktab.set(
      [
        k.flex,
        k.drape,
        k.solid ? 1 : k.name === 'litter' ? 2 : k.grit ? 3 : 0,
        k.pal === 'wood' ? 1 : k.pal === 'stone' ? 2 : 0,
      ],
      i * 28 + 24,
    );
  });
  const frameBG = ctx.frameBGL && ctx.engine?.mainView?.bg;
  const pre = !!frameBG && !ctx.param?.('cvnopre', 0);
  const REC = 6;
  const mk = (size, usage) => d.createBuffer({ size: Math.max(256, size), usage });
  const sb = ctx.buffer(inst, 128),
    tb = ctx.buffer(tab, 128),
    kb = ctx.buffer(ktab, 128),
    ob = mk(total * REC * 16, 128),
    ab = mk(args.byteLength, 128 | 256 | 8 | 4),
    ub = mk(256, 64 | 8);
  const va = new Float32Array((tmpl.va.length / 12) * 16),
    vu = new Uint32Array(va.buffer),
    ib = ctx.buffer(tmpl.ia, 16);
  const common = /*wgsl*/ `
struct CI { a: vec4f, b: vec4f, c: vec4f, w: vec4f };
struct CO { a: vec4f, cs: vec4f, c: vec4f, s0: vec4f, s1: vec4f, l: vec4f }; // cs: cos, sin, sy, kind; s0/s1: sway xyz + fade
struct CU { pl: array<vec4f, 5>, cam: vec4f, tm: vec4f, px: vec4f };
@group(1) @binding(0) var<uniform> cu: CU;
@group(1) @binding(3) var<storage, read> cvK: array<vec4f>;
`;
  const LW = lightWGSL(ctx);
  const scaleLod = ctx.param?.('cvlod', 1) ?? 1;
  const hide =
    pre &&
    !ref &&
    /fn\s+litTrack\s*\(/.test(ctx.commonWGSL) &&
    /fn\s+litBody\s*\(/.test(ctx.commonWGSL) &&
    !!(ctx.param?.('cvhide', 1) ?? 1);
  const ccode =
    (pre ? ctx.commonWGSL + LW : '') +
    common +
    wind.wgsl +
    (WK ? WAKE_CULL : '') +
    (WV ? WV.cull : '') +
    /*wgsl*/ `
@group(1) @binding(1) var<storage, read> cI: array<CI>;
@group(1) @binding(2) var<storage, read> cT: array<vec4f>;
@group(1) @binding(6) var<storage, read_write> cO: array<CO>;
@group(1) @binding(7) var<storage, read_write> cA: array<atomic<u32>>;
${
  hide
    ? `// Cover across the track that the train hides from a low camera beside the line. The sight line to the top of
// the plant must cross the consist well inside its ends and below the top of the nearest vehicle.
fn cvBehind(p: vec3f, top: f32, r: f32) -> bool {
  if (frame.flags.y <= 0.0 || tLit.dyn.x < 0.5) { return false; }
  let cc = litTrack(cu.cam.xyz); if (cc.w < 0.5 || abs(cc.y) < 2.5 || cu.cam.y - cc.z > 1.9 || cu.cam.y - cc.z < -1.5) { return false; }
  let tc = litTrack(p); if (tc.w < 0.5 || tc.y * cc.y > 0.0 || abs(tc.y) < 2.0) { return false; }
  let u = cc.y / (cc.y - tc.y); let back = frame.trainPos.w - mix(cc.x, tc.x, u); let m = 5.0 + r * u * 2.0;
  if (back < m + 4.0 || back > frame.flags.y - m) { return false; }
  let Q = litBody(mix(cu.cam.xyz, vec3f(p.x, top, p.z), u)); let i = i32(Q.x); if (i < 0) { return false; }
  return Q.z < min(tLit.body[i * 2 + 1].w * 0.7, 2.6) - r * u * 0.2;
}`
    : ''
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${P.n}u) { return; }${WV ? WV.test : ''}${
    WK
      ? `
  let wkOwn = g.x >= ${n0}u;`
      : ''
  }${
    sets
      ? `
  ${WK ? 'if (!wkOwn) {' : ''} if (cu.tm.z > 0.5) { if (g.x >= ${sets.kept}u && g.x < ${sets.split}u) { return; } } else if (g.x >= ${sets.split}u) { return; }${WK ? ' }' : ''}`
      : ''
  }
  let I = cI[g.x]; let kv = u32(I.b.w); let k = kv / 4u; let t0 = kv * 3u; let K = cvK[k * 7u + 6u];
  let s = max(I.a.w, I.b.y); let r = cT[t0].w * s + 0.2; let ctr = I.a.xyz + vec3f(0.0, r * 0.4, 0.0);
  for (var i = 0; i < 5; i++) { if (dot(cu.pl[i].xyz, ctr) + cu.pl[i].w < -r) { return; } }
  // distance scaled by focal length and, gently, by size; dressed ground keeps detail longer
  let dist = select(1.0, 0.85, I.c.w >= 16.0 && k < ${K.hummock}u) * distance(ctr, cu.cam.xyz) * cu.cam.w / sqrt(select(clamp(s / 0.6, 0.6, 3.0), clamp(s / 1.2, 0.8, 1.6), k >= ${K.hummock}u));
  let jit = 0.85 + 0.3 * fract(I.b.z * 7.31);
  let far = cT[t0 + 2u].z * cu.px.y * jit;
  // stochastic thinning with distance
  let thin = select(1.0 - 0.5 * smoothstep(cT[t0 + 1u].z, cT[t0 + 2u].z, dist), 1.0, K.z == 1.0 || cu.px.z > 0.5 || k == ${K.sheaf}u || k >= ${K.hummock}u);
  let keep = fract(I.b.z * 13.7);
  let fade = saturate((far - dist) / (far * 0.25)) * saturate((thin - keep) * 8.0 + select(0.0, 8.0, thin >= 1.0));
  if (fade <= 0.02) { return; }${hide ? '\n  if (cu.tm.w > 0.5 && cvBehind(I.a.xyz, I.a.y + I.b.y * cvK[k * 7u].w + 0.1, r)) { return; }' : ''}
  var l = 0u; if (dist > cT[t0].z * cu.px.x * jit) { l = 1u; } if (dist > cT[t0 + 1u].z * cu.px.x * jit) { l = 2u; }
  let b = t0 + l; let slot = atomicAdd(&cA[b * 5u + 1u], 1u);
  if (f32(slot) >= cT[b].y) { atomicMin(&cA[b * 5u + 1u], u32(cT[b].y)); return; }
  ${
    LAND8.floor
      ? `// masses enlarged for distant views return toward natural size when approached
  let lim = max(1.0, 0.9 + distance(ctr, cu.cam.xyz) * cu.cam.w / 45.0); let nat = select(1.0, min(1.0, lim / max(I.a.w, 0.01)), k >= ${K.hummock}u${WK ? ` && !wkOwn` : ''});`
      : 'let nat = 1.0;'
  }
  var o: CO; o.a = vec4f(I.a.xyz, I.a.w * nat * mix(0.6, 1.0, fade) * inverseSqrt(max(thin, 0.5)) ); o.cs = vec4f(cos(I.b.x), sin(I.b.x), I.b.y * nat * fade, f32(k)); o.c = I.c;
  var w0 = vec3f(0.0, 1.0, 0.0); var w1 = w0;
  if (K.x > 0.0) { w0 = cvSway(I.a.xyz, I.b.y, I.b.z, K.x, I.w, cu.tm.x, 0u); w1 = cvSway(I.a.xyz, I.b.y, I.b.z, K.x, I.w, cu.tm.y, 1u);${WK ? ' if (wkOwn) { w0 = wkSway(I.a.xyz, I.b.z, K.x, cu.tm.x); w1 = wkSway(I.a.xyz, I.b.z, K.x, cu.tm.y); o.c.w += 32.0; } else { w0 = wkGround(I.a.xyz, K.x, cu.tm.x, w0); w1 = wkGround(I.a.xyz, K.x, cu.tm.y, w1); }' : ''} }
  o.s0 = vec4f(w0, I.b.z); o.s1 = vec4f(w1, distance(ctr, cu.cam.xyz) * cu.px.w);
  ${pre ? `o.l = vec4f(cvAmb(I.a.xyz, vec3f(0.0, 1.0, 0.0)), cvSun(I.a.xyz + vec3f(0.0, select(0.0, 0.4 * I.b.y, k == ${K.sheaf}u || k >= ${K.hummock}u), 0.0)));` : 'o.l = vec4f(0.0);'}
  cO[u32(cT[b].x) + slot] = o;
}`;
  const B = (binding, type, vis = 4, extra = {}) => ({ binding, visibility: vis, buffer: { type, ...extra } });
  const clayout = [
      B(0, 'uniform'),
      B(1, 'read-only-storage'),
      B(2, 'read-only-storage'),
      B(3, 'read-only-storage'),
      ...wbinds.map((b) => ({ binding: b.binding, ...b.layout })),
      B(6, 'storage'),
      B(7, 'storage'),
    ],
    centries = [
      { binding: 0, resource: { buffer: ub } },
      { binding: 1, resource: { buffer: sb } },
      { binding: 2, resource: { buffer: tb } },
      { binding: 3, resource: { buffer: kb } },
      ...wbinds.map((b) => ({ binding: b.binding, resource: b.resource })),
      { binding: 6, resource: { buffer: ob } },
      { binding: 7, resource: { buffer: ab } },
    ];
  let CS = coverSeen(ctx, { n: P.n, n0, code: ccode, ref, clayout, centries }),
    csmod = null;
  if (CS)
    try {
      csmod = await ctx.shader(CS.code, 'cover-cull');
    } catch (e) {
      console.warn('cover: visibility test unavailable', e?.message || e);
      CS.dispose();
      CS = null;
    }
  const cbgl = d.createBindGroupLayout({ entries: [...clayout, ...(CS?.layout || [])] });
  const cbg = d.createBindGroup({ layout: cbgl, entries: [...centries, ...(CS?.entries || [])] });
  const cmod = csmod || (await ctx.shader(ccode, 'cover-cull'));
  const cpipe = await d.createComputePipelineAsync({
    label: 'cover-cull',
    layout: d.createPipelineLayout({
      bindGroupLayouts: pre ? [ctx.frameBGL, cbgl] : [d.createBindGroupLayout({ entries: [] }), cbgl],
    }),
    compute: { module: cmod, entryPoint: 'main' },
  });
  //
  const filled = tmpl.T.map((T, t) => t).filter((t) => tmpl.T[t].count);
  filled.forEach((t, j) => {
    const a = tmpl.T[t].base,
      b = j + 1 < filled.length ? tmpl.T[filled[j + 1]].base : va.length / 16;
    for (let i = a; i < b; i++) {
      for (let q = 0; q < 12; q++) va[i * 16 + q] = tmpl.va[i * 12 + q];
      vu[i * 16 + 12] = OFF[t];
      va.set(tmpl.ra.subarray(i * 3, i * 3 + 3), i * 16 + 13);
    }
  });
  const vb = ctx.buffer(va, 32);
  const charC = M?.ALBEDO?.char || [0.035, 0.033, 0.032];
  let matW = '',
    solidW = null;
  if (M?.matWGSL && M.MAT?.bark && M.MAT?.rock && M.MAT?.char && M.MAT?.deadwood) {
    try {
      try {
        matW = M.matWGSL(ctx, ['bark', 'char', 'deadwood', 'rock']);
      } catch {
        matW = M.matWGSL(ctx, ['wood', 'land']);
      }
      solidW = true;
    } catch {
      matW = '';
    }
  }
  const geom = /*wgsl*/ `
struct CVi { @location(0) p: vec4f, @location(1) o: vec4f, @location(2) n: vec4f, @location(3) base: u32, @location(4) stem: vec3f };
fn cvRot(O: CO, v: vec3f) -> vec3f { return vec3f(v.x * O.cs.x + v.z * O.cs.y, v.y, -v.x * O.cs.y + v.z * O.cs.x); }
fn cvLocal(O: CO, v: CVi, K: vec4f) -> vec3f {
  let sc = vec3f(O.a.w, O.cs.z, O.a.w); var q = cvRot(O, v.p.xyz * sc);
  let ol = length(v.o.xyz * sc);
  if (ol > 0.0) {
    let o = cvRot(O, v.o.xyz * sc); let px = O.s1.w;
    // keep thin blades near a pixel wide, and turn them partly toward the eye
    let mn = px * 0.27; let k = clamp(mn / ol, 1.0, 2.0); // widening
    var e = o * k;
    if (K.z == 0.0) { let toE = normalize(O.a.xyz - frame.camPos.xyz); let sd = normalize(cross(vec3f(0.0, 1.0, 0.0), toE) + vec3f(1e-4, 0.0, 0.0)); let sh = dot(o, sd); e += sd * sh * 0.3; }
    q += e;
  }
  q.y += dot(O.c.xy, q.xz) * K.y;
  return q;
}
// Bends one stem about its own root as an arch whose chord angle grows toward the tip (as in the shared blade response).
fn cvBend(q: vec3f, root: vec2f, sw: vec3f, flex: f32, h: f32, rnd: f32, t: f32) -> vec3f {
  if (flex <= 0.0 || h < 0.02) { return q; }
  let f = min(flex, 1.3);
  // per-stem stiffness and a little independent flutter; attached leaves share their stem's
  let r2 = fract(rnd * 31.17); let ph = t * (8.0 + 5.0 * r2) + rnd * 40.0;
  var b = sw.xz * (0.8 + 0.4 * fract(rnd * 117.3)) + vec2f(sin(ph), cos(ph * 0.77 + rnd * 9.0)) * (0.1 * length(sw.xz));
  let l2 = dot(b, b); b /= sqrt(sqrt(1.0 + l2 * l2 / 0.5));
  let m = length(b); if (m < 1e-5) { return q; }
  let dir = b / m; let r = q - vec3f(root.x, 0.0, root.y);
  let th = asin(min(m, 0.95)) / 0.8; let phi = th * (0.4 + 0.4 * f) * smoothstep(0.0, 0.25, f);
  // do not drive an already leaning stem under the ground
  let kk = clamp((1.0 - dot(r.xz, dir) / max(length(r), 1e-3)) * 1.5, ${wind.stemWGSL ? '0.45' : '0.25'}, 1.0);
  let a = phi * kk; let c = cos(a); let s = sin(a);
  let al = dot(r.xz, dir); let up = max(r.y, 0.0); let a2 = th * th * 0.16 * flex * flex * kk * kk; let sc = 1.0 - a2 / 6.0;
  let na = (al * c + up * s) * sc; let nu = (up * c - al * s) * sc;
  return vec3f(q.x + dir.x * (na - al), q.y + (nu - up), q.z + dir.y * (na - al));
}`;
  const vbinds = /*wgsl*/ `@group(1) @binding(5) var<storage, read> cO: array<CO>;`;
  const stems = !!wind.stemWGSL;
  const WS = WV ? WV.shade(stems) : { alb: '', lit: '' };
  const mkf = (cut) =>
    common +
    LW +
    vbinds +
    geom +
    (wind.stemWGSL || '') +
    (WK ? WAKE_VERT : '') +
    /*wgsl*/ `
struct CFV { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) pw: vec3f, @location(2) c: vec3f, @location(3) g: vec4f };
fn cvH(p: vec2f) -> vec3f { var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
// Packed grit between the modelled stones: each cell is one stone with a lit and a shaded side.
fn cvGrit(p: vec2f, sun: f32, fp: f32) -> f32 {
  let fade = 1.0 - smoothstep(0.25, 0.7, fp);
  if (fade <= 0.0) { return 0.9; }
  let ip = floor(p); let f = p - ip; var d1 = 9.0; var d2 = 9.0; var off = vec2f(0.0); var id = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let o = vec2f(f32(i), f32(j)); let h = cvH(ip + o); let r = o + 0.15 + 0.7 * h.xy - f; let d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; off = r; id = h.z; } else if (d < d2) { d2 = d; } } }
  let gap = smoothstep(0.02, 0.22, sqrt(d2) - sqrt(d1));
  let side = clamp(1.0 - dot(off, normalize(frame.sunDir.xz + vec2f(1e-4))) * 2.2 * (0.3 + sun), 0.4, 1.6);
  return mix(0.9, (0.5 + 1.0 * id) * side * mix(0.45, 1.0, gap) * mix(0.7, 1.1, step(0.25, fract(id * 7.0))), fade);
}
fn cvK_(c: f32) -> f32 { let x = saturate(0.5 + 0.5 * c); return 0.6667 * x * sqrt(x) * (1.0 - 0.23 * (1.0 - x)); }
@vertex fn vs(v: CVi, @builtin(instance_index) ii: u32) -> CFV {
  let O = cO[v.base + ii]; let k = u32(O.cs.w) * 7u; let K = cvK[k + 6u];
  let q = cvLocal(O, v, K); let h = O.cs.z;
  let rug = v.n.w > 6.99; let part = select(u32(v.n.w), 0u, rug); let rnd = fract(v.n.w);
  let root = cvRot(O, vec3f(v.stem.x, 0.0, v.stem.y) * O.a.w).xz; let sr = fract(v.stem.z + O.s0.w);
  ${
    stems
      ? `var s0 = O.s0.xyz; var s1 = O.s1.xyz;
  let near = 1.0 - smoothstep(0.012, 0.02, O.s1.w);${
    WK
      ? `
  let wk = O.c.w >= 32.0;`
      : ''
  }
  if (K.x >= 0.6 && v.p.w > 0.0 && near > 0.0${WK ? ' && !wk' : ''}) {
    let rp = O.a.xyz + vec3f(root.x, 0.0, root.y); let th = h * select(1.0, cvK[k].w, k >= ${K.sward * 7}u);
    // one correction serves both instants; the patch's own change carries the motion vector
    let g0 = cvStem(O.a.xyz, rp, th, sr, K.x, frameTime()) * near;
    s0 += g0; s1 += g0;
  }
${
  WK
    ? `var w: vec3f; var pw: vec3f;
  if (wk) { w = O.a.xyz + wkBend(q, root, s0.xz, v.p.w, h, sr, frameTime()); pw = O.a.xyz + wkBend(q, root, s1.xz, v.p.w, h, sr, framePrevTime()); }
  else { w = O.a.xyz + cvBend(q, root, s0, v.p.w, h, sr, frameTime()); pw = O.a.xyz + cvBend(q, root, s1, v.p.w, h, sr, framePrevTime()); } let shn = s0.y;`
    : `let w = O.a.xyz + cvBend(q, root, s0, v.p.w, h, sr, frameTime()); let pw = O.a.xyz + cvBend(q, root, s1, v.p.w, h, sr, framePrevTime()); let shn = s0.y;`
}`
      : `let w = O.a.xyz + cvBend(q, root, O.s0.xyz, v.p.w, h, sr, frameTime()); let pw = O.a.xyz + cvBend(q, root, O.s1.xyz, v.p.w, h, sr, framePrevTime()); let shn = O.s0.y;`
  }
  var alb: vec3f;
  let sel = select(O.c.z, step(0.55, O.c.z), k == ${KINDS.findIndex((x) => x.name === 'seedling') * 7}u);
  if (part == 0u) { alb = mix(cvK[k].rgb, cvK[k + 1u].rgb, sel); if (K.z == 0.0) { alb = mix(cvK[k + 2u].rgb * 0.8, alb, smoothstep(0.0, 0.7, v.p.w + 0.25)); } }
  else if (part == 1u) { alb = mix(cvK[k + 2u].rgb, cvK[k + 3u].rgb, sel); }
  else if (part == 2u) { alb = cvK[k + 4u].rgb; } else { alb = cvK[k + 5u].rgb; }
  let dq = O.c.w >= 16.0; let nb = (floor(O.c.w) - select(0.0, 16.0, dq)${WK ? ' - select(0.0, 32.0, wk)' : ''}) / 15.0; let tone = fract(O.s0.w * 5.77);
  // blade to blade and clump to clump variation
  if (K.z == 0.0 && k != ${K.seedling * 7}u && part < 2u) { alb = mix(alb, mix(cvK[k + part * 2u].rgb, cvK[k + part * 2u + 1u].rgb, step(0.5, fract(rnd * 7.13))), ${LAND8.floor ? `select(0.3, 0.2, k == ${K.heath * 7}u)` : '0.3'}); }
  alb *= select(0.72 + 0.56 * rnd, 0.62 + 0.76 * rnd, k >= ${K.hummock * 7}u) * select(0.8 + 0.4 * tone, 0.74 + 0.52 * tone, k >= ${K.hummock * 7}u) * (1.0 - 0.6 * fract(O.c.w));
  ${WS.alb}
  ${pre ? 'let Lt = O.l;' : 'let Lt = vec4f(cvAmb(O.a.xyz, vec3f(0,1,0)), cvSun(O.a.xyz));'}
  let L = frame.sunDir.xyz; let V = normalize(frame.camPos.xyz - w);
  var n = normalize(cvRot(O, v.n.xyz)); let leaf = K.z == 0.0 && part != 2u;
  let ao = mix(0.2, 1.0, v.o.w);
  let own = k >= ${K.sward * 7}u;
  let E = frame.sunE.rgb * Lt.w;
  var c: vec3f; var g = vec4f(0.0);
  if (K.z == 3.0) {
    // loose stone: crisp faces, dark gaps
    let sh = mix(0.3, 1.0, smoothstep(0.2, 1.0, v.o.w));
    c = alb * (Lt.rgb * ao * (0.6 + 0.4 * saturate(n.y)) + E * (max(dot(n, L), 0.0) * 1.3 + 0.12) * sh);
    g = vec4f(w * 6.0, 0.35);
    if (part == 2u) { c = alb * 1.4 * (Lt.rgb * 0.7 + E * 0.35); g = vec4f(w.x, w.z, Lt.w, 3.0); }
  ${WS.lit}} else if (leaf && own) {
    // the verge's own cover: dark at the root, lit at the tip
    let leafy = K.x < 0.6; let head = part == 3u;
    let tr = alb * select(select(vec3f(0.6, 0.5, 0.3), vec3f(0.55, 0.6, 0.2), leafy), vec3f(1.0, 0.85, 0.6), head);
    let ndl = dot(n, L); let cs = dot(V, L); let fl = saturate(ndl * 1.0 + 0.4);
    let mass = alb * cvK_(cs) + tr * cvK_(-cs);
    let body = alb * fl * fl * 1.4 + tr * 0.3 * saturate(-cs);
    let deep = smoothstep(0.05, 0.95, v.o.w);
    let up = saturate(v.p.y / 0.5);
    let vis = mix(0.06, 1.35, deep) * mix(0.6, 1.0, smoothstep(nb - 0.3, nb + 0.1, up + 0.3));
    if (v.p.w == 0.0) { let fr = smoothstep(0.015, 0.08, O.s1.w); g = vec4f(v.p.xyz * O.a.w * 2.5 + tone, 1.0 - 0.4 * fr);
      if (rug) { g = vec4f(w.x, w.z, v.p.y / mix(0.14, 0.2, saturate(O.s1.w / 0.04)), -1.0 - 0.99 * fr); } }
    c = (alb + tr * 0.4) * Lt.rgb * mix(0.2, 1.0, deep) * (0.7 + 0.3 * saturate(n.y));
    c += E * mix(body, mass, select(0.45, 0.3, leafy)) * select(1.0, 0.8, leafy) * vis * mix(1.0, shn, ${stems ? 'saturate(v.p.w * 1.6)' : 'saturate(v.p.w)'}) * ${(ctx.param?.('ggain', 1.45) ?? 1.45).toFixed(2)};${
      stems
        ? `
    // bowed blades open the canopy and turn their faces; part of that change reaches the sky-lit share too
    c *= mix(1.0, 1.0 + (shn - 1.07) * 0.6, saturate(v.p.w * 1.6));`
        : ''
    }
    if (head) { c += E * tr * 0.3 * pow(saturate(-cs), 4.0); }
  } else if (leaf && k >= ${K.hummock * 7}u) {
    // masses are lit as bodies: a bright sunward flank over a dark core
    let hd = k == ${K.heath * 7}u;
    let tr = alb * select(${v3(ratio('grass', [0.6, 0.5, 0.35]))} * vec3f(0.85, 0.88, 0.9), ${LAND8.floor ? 'vec3f(0.42, 0.38, 0.2)' : 'vec3f(0.3, 0.32, 0.15)'}, hd);
    let fl = saturate(dot(n, L) * 1.1 + 0.35); let cs = dot(V, L);
    let mass = alb * cvK_(cs) + tr * cvK_(-cs);
    let body = alb * fl * fl * select(1.4, 1.0, hd) + tr * 0.25 * saturate(-cs);
    let deep = smoothstep(0.15, 0.9, v.o.w);
    let up = saturate(v.p.y / select(0.5, 0.25, hd));
    let vis = mix(select(0.1, 0.25, hd), select(1.35, 1.3, hd), deep) * mix(${LAND8.floor ? '0.88, 1.08' : '0.78, 1.15'}, saturate(0.5 + dot(normalize(q + vec3f(0.0, 0.05, 0.0)), L))) * mix(select(0.35, 0.6, hd), 1.0, smoothstep(nb - 0.3, nb + 0.1, up + 0.3));
    let sheen = mix(1.0, shn, ${stems ? 'saturate(v.p.w * 1.6)' : 'saturate(v.p.w)'});
    if (v.p.w == 0.0) { let fr = smoothstep(0.015, 0.08, O.s1.w); g = vec4f(v.p.xyz * O.a.w * select(vec3f(2.5, 0.7, 2.5), vec3f(2.4), hd) * mix(1.0, 0.3, fr) + tone, 1.0 - 0.4 * fr);
      // carpet edges are torn in the fragment stage; the rim lies below ground level in the template
      if (rug) { g = vec4f(w.x, w.z, v.p.y / select(mix(0.13, 0.24, saturate(O.s1.w / 0.04)), mix(0.12, 0.16, fr), hd), -1.0 - 0.99 * fr - select(0.0, 2.0, hd)); } }
    c = (alb + tr * 0.5) * Lt.rgb * mix(0.2, 1.1, deep) * (0.7 + 0.3 * saturate(n.y));
    c += E * mix(body, mass * select(1.05, 0.7, hd), 0.5) * vis * mix(1.0, select(0.85, 1.0, hd), smoothstep(0.05, 0.12, O.s1.w)) * sheen * ${(ctx.param?.('cvgain', 1.55) ?? 1.55).toFixed(2)};
  } else if (leaf) {
    if (dot(n, V) < 0.0) { n = -n; }
    let ndl = dot(n, L); let cs = dot(V, L); let head = part == 3u;
    // transmittance relative to reflectance: dry grass about 0.6/0.5/0.33, leaves nearer 0.8/0.6/0.1
    var tr = alb * select(${v3(ratio('grass', [0.6, 0.5, 0.35]))}, ${v3(ratio('fern', [0.77, 0.7, 0.45]))}, K.x < 0.6);
    if (k == ${K.berry * 7}u) { tr = alb * ${v3(ratio('scrub', [0.76, 0.55, 0.36]))}; }
    if (head) { tr = alb * vec3f(1.0, 0.9, 0.7); }
    let leafR = alb * max(ndl, 0.0) + tr * max(-ndl, 0.0);
    let hot = 1.0 + 0.4 / (1.0 + sqrt(max(2.0 - 2.0 * cs, 0.0)) / 0.12);
    let mass = alb * cvK_(cs) * hot + tr * cvK_(-cs);
    let aggr = select(mix(0.65, 0.95, saturate(O.s1.w * 60.0)), 1.0, head);
    // the side of the clump turned from the sun and the part shaded by neighbours get less
    let rel = normalize(vec3f(q.x, q.y - 0.2 * h, q.z) + vec3f(0.0, 1e-3, 0.0));
    let sideS = mix(select(0.45, 0.3, K.x < 0.6), 1.25, saturate(0.55 + 0.9 * dot(rel, L)));
    var selfS = mix(select(0.1, 0.03, dq), select(1.1, 1.25, dq), smoothstep(select(0.3, 0.45, dq), 1.0, v.o.w)) * sideS * mix(0.2, 1.0, smoothstep(nb - 0.3, nb + 0.15, saturate(q.y / max(h, 0.1) * select(1.0, 1.5, k == ${K.sheaf * 7}u))));
    let sheen = mix(1.0, shn, ${stems ? 'saturate(v.p.w * 1.6)' : 'saturate(v.p.w)'});
    let wsum = alb + tr;
    c = (alb + tr * 0.7) * Lt.rgb * mix(0.3, 1.0, v.o.w) * 0.8 * (1.0 - 0.2 * nb);
    if (dq) { selfS *= 0.65 + 0.75 * tone; c *= 0.9; }
    c += E * (mix(leafR, mass, aggr) * selfS * sheen * 1.1 + wsum * wsum * 0.06 * mix(0.5, 1.2, v.o.w));
    if (head) { c += E * tr * 0.5 * pow(saturate(-cs), 6.0); }
    // faint grazing sheen on dry blades
    if (frame.tm.w < 0.5) { let hv = normalize(L + V); c += E * pow(saturate(dot(normalize(n + vec3f(0.0, 0.6, 0.0)), hv)), 10.0) * 0.02 * selfS * sheen; }
  } else {
    let gl = select(max(dot(n, L), 0.0), max(dot(n, L), 0.0) * 1.5, K.z == 2.0); c = alb * (Lt.rgb * ao + E * gl * mix(0.5, 1.0, ao));
  }
  ${ctx.param?.('gclay', 0) ? `c = vec3f(0.25) * (0.25 + 0.2 * n.y + max(dot(n, normalize(vec3f(0.6, 0.6, 0.5))), 0.0)) * (0.3 + 0.7 * ao); g = vec4f(0.0);` : ''}
  return CFV(frame.viewProj * vec4f(w, 1.0), w, pw, c, g);
}
@fragment fn fs(i: CFV) -> GOut {
  var c = i.c;
  // leaf and blade grain on the hearts of masses
  ${
    cut
      ? `{
    let f = -i.g.w - 1.0; let sh = step(1.5, f); let fr = f - 2.0 * sh;
    let big = noise3(vec3f(i.g.xy * mix(0.5, 0.12, fr), 0.37)); let sm = noise3(vec3f(i.g.xy * mix(3.0, 0.7, fr), 0.71));
    if (i.g.z < 0.45 - 0.2 * sh - 0.35 * fr + (big.x - 0.5) * mix(2.0, 1.3, fr) + (sm.w - 0.5) * 1.3) { discard; }
    c *= clamp(0.45 + 1.1 * sm.w + (big.y - 0.5) * mix(0.6, 1.4, sh), 0.35, 1.6) * (1.0 - 0.3 * sh * fr);
  }`
      : 'let gfp = fwidth(i.w.x) + fwidth(i.w.z); if (i.g.w > 2.0) { let gw = i.w.xz + (noise3(i.w * 1.3).xy - 0.5) * 0.05; c *= cvGrit(gw * 34.0, i.g.z, gfp * 24.0) * (0.7 + 0.6 * noise3(i.w * 0.7).x); } else if (i.g.w > 0.0) { let z = noise3(i.g.xyz); c *= mix(1.0, clamp(0.15 + 1.6 * z.w + (z.z - 0.5) * 1.2, 0.2, 1.8), i.g.w); }'
  }
  return makeOut(c, i.w, i.pw);
}`;
  const surfCode = solidW
    ? /*wgsl*/ `
  var m: MatIn;
  let seed = fract(i.l.w * 3.7); let kind = u32(i.q.w + 0.5);
  let ax = select(vec3f(0.0, 1.0, 0.0), i.ax, kind >= ${KINDS.findIndex((x) => x.name === 'limb')}u && kind < ${KINDS.findIndex((x) => x.name === 'stone')}u);
  if (kind == ${K.stone}u) { m = matIn(i.w, n); m.q = i.q.xyz + seed * 40.0; }
  else { m = matInAxis(i.w, n, i.o + vec3f(0.0, select(0.0, i.rad * 0.3, kind >= ${K.limb}u), 0.0), ax); }
  m.seed = seed; m.ao = mix(0.4, 1.0, i.l.y);
  let ch = i.l.z; let part = i.l.x; var id = MAT_bark; var charred = false;
  if (kind == ${K.stone}u) { m.age = 1.0; id = MAT_rock; }
  else {
    m.ext.x = max(i.rad, 0.01);
    if (ch > 0.35 + (fract(seed * 9.1) - 0.5) * 0.3) { id = MAT_char; charred = true; }
    else if (part > 3.5) { m.age = 0.85; id = MAT_deadwood; m.tint = vec3f(0.8); }
    else if (fract(seed * 5.3) > select(0.5, 0.75, kind >= ${K.limb}u)) { id = MAT_deadwood; m.tint = vec3f(0.75); }
  }
  var s = matSurface(id, m);
  if (kind == ${K.stone}u) { s.albedo = mix(vec3f(0.106, 0.08, 0.055), min(s.albedo, vec3f(0.26)) * vec3f(0.62, 0.6, 0.57) * (0.75 + 0.4 * i.l.z) * (0.6 + 0.8 * noise3(i.w * 0.3).x), smoothstep(0.0, 0.06 + 0.3 * i.rad, i.q.y + (s.albedo.r - 0.2) * 0.5)); s.shade *= 0.7 + 0.3 * noise3(i.w * 2.3).w; }
  if (charred) {
    // weathered wood shows through where the char has flaked
    let fl = noise3(vec3f(m.q.x * 0.5, m.q.y * 1.5, m.q.z * 1.5) + seed).x + (fract(seed * 7.7) - 0.5) * 0.3 - 0.2 * ch;
    s.albedo = mix(s.albedo * 1.1, vec3f(0.15, 0.13, 0.115) * (0.6 + 0.8 * noise3(m.q * 4.0).z), smoothstep(0.5, 0.62, fl) * 0.8 + select(0.0, 0.4, part > 3.5));
  }
  // grain, grit and growth creeping over weathered solids
  let np = i.w + seed * 31.0; let g1 = noise3(np * 0.45); let g2 = noise3(np * 1.6); let g3 = noise3(np * 5.0);
  let near = 1.0 - smoothstep(0.03, 0.1, m.px); let fine = 1.0 - smoothstep(0.01, 0.035, m.px);
  let grain = mix(1.0, 0.45 + 1.1 * g2.w, near) * mix(1.0, 0.65 + 0.7 * g3.w, fine);
  let bump = (vec3f(g2.x, g2.y, g2.z) - 0.5) * 1.6 * near + (vec3f(g3.z, g3.x, g3.y) - 0.5) * 1.2 * fine;
  s.n = normalize(s.n + bump - n * dot(bump, n));
  let moss = mix(vec3f(0.06, 0.07, 0.03), vec3f(0.11, 0.09, 0.045), g1.z) * grain;
  let grow = saturate(smoothstep(0.52, 0.62, g1.x + (g2.w - 0.5) * 0.3 + select(-0.03, -0.02, kind == ${K.stone}u) + 0.1 * n.y - select(0.0, 0.12, charred)) );
  if (kind >= ${K.limb}u && kind < ${K.stone}u && !charred) { s.albedo = min(s.albedo, vec3f(0.2)) * vec3f(0.72, 0.68, 0.64); }
  if (kind >= ${K.limb}u) { s.albedo = mix(s.albedo * grain, moss, select(0.65, 0.8, kind == ${K.stone}u) * grow); s.rough = max(s.rough, 0.8); s.ao *= saturate(mix(0.75, 1.05, g2.w)); }
  return makeOut(matLight(s, i.w), i.w, i.w);`
    : /*wgsl*/ `
  let L = frame.sunDir.xyz; var alb = mix(vec3f(0.15, 0.12, 0.1), ${v3(charC)}, i.l.z); if (i.l.x > 4.5) { alb = vec3f(0.22, 0.21, 0.2); }
  return makeOut(alb * (ambient(i.w, n) * i.l.y + frame.sunE.rgb * max(dot(n, L), 0.0) * sunVis(i.w, n)), i.w, i.w);`;
  const scode =
    matW +
    common +
    vbinds +
    geom +
    /*wgsl*/ `
struct CSV { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) l: vec4f, @location(3) @interpolate(flat) o: vec3f, @location(4) @interpolate(flat) ax: vec3f, @location(5) q: vec4f, @location(6) @interpolate(flat) rad: f32 };
@vertex fn vs(v: CVi, @builtin(instance_index) ii: u32) -> CSV {
  let O = cO[v.base + ii]; let K = cvK[u32(O.cs.w) * 7u + 6u]; let q = cvLocal(O, v, K); let w = O.a.xyz + q;
  let n = normalize(cvRot(O, v.n.xyz / vec3f(O.a.w, O.cs.z, O.a.w)));
  return CSV(frame.viewProj * vec4f(w, 1.0), w, n, vec4f(floor(v.n.w), v.o.w, select(O.c.w, O.c.z, K.w > 1.5), O.s0.w), O.a.xyz, vec3f(O.cs.x, 0.0, -O.cs.y), vec4f(q, O.cs.w), O.a.w * select(select(1.0, 0.024, u32(O.cs.w) == ${K.limb}u), 0.045, u32(O.cs.w) == ${K.bole}u));
}
@fragment fn fs(i: CSV) -> GOut { let n = normalize(i.n + vec3f(0.0, 1e-4, 0.0)); ${surfCode} }`;
  const layoutE = [
    { binding: 3, visibility: 1, buffer: { type: 'read-only-storage' } },
    { binding: 5, visibility: 1, buffer: { type: 'read-only-storage' } },
  ];
  const rbgl = d.createBindGroupLayout({ entries: layoutE });
  const rbg = d.createBindGroup({
    layout: rbgl,
    entries: [
      { binding: 3, resource: { buffer: kb } },
      { binding: 5, resource: { buffer: ob } },
    ],
  });
  const fbgl = stems
    ? d.createBindGroupLayout({ entries: [...layoutE, ...wbinds.map((b) => ({ binding: b.binding, ...b.layout }))] })
    : rbgl;
  const fbg = stems
    ? d.createBindGroup({
        layout: fbgl,
        entries: [
          { binding: 3, resource: { buffer: kb } },
          { binding: 5, resource: { buffer: ob } },
          ...wbinds.map((b) => ({ binding: b.binding, resource: b.resource })),
        ],
      })
    : rbg;
  const vbl = [
    {
      arrayStride: 64,
      attributes: [
        ...[0, 1, 2].map((i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })),
        { shaderLocation: 3, offset: 48, format: 'uint32' },
        { shaderLocation: 4, offset: 52, format: 'float32x3' },
      ],
    },
  ];
  const used_ = [...Array(NT).keys()].filter((t) => tab[t * 4 + 1] > 0);
  //
  const wvSkip = WV ? P.wear.skips(P, STRIDE, NT, tab) : null,
    live_ = (t) => !wvSkip || !wvSkip[P.wear.on ? 1 : 0][t];
  const drawSet = (solid) => (pass) => {
    pass.setVertexBuffer(0, vb);
    pass.setIndexBuffer(ib, 'uint32');
    for (const t of used_)
      if (!!KINDS[(t / 12) | 0].solid === solid && live_(t)) {
        pass.drawIndexedIndirect(ab, t * 20);
      }
  };
  ctx.addDrawable({
    label: 'cover-plants',
    code: mkf(false),
    vertexBuffers: vbl,
    bindGroupLayout: fbgl,
    bindGroup: fbg,
    draw: drawSet(false),
  });
  //
  const rugs = used_.filter((t) => tmpl.T[t].rug),
    rargs = new Uint32Array(rugs.length * 5),
    rb = mk(rargs.byteLength, 256 | 8);
  rugs.forEach((t, j) => {
    const T = tmpl.T[t];
    rargs.set([T.rug, 0, T.first, T.base, 0], j * 5);
    args.set([T.count - T.rug, 0, T.first + T.rug], t * 5);
  });
  d.queue.writeBuffer(rb, 0, rargs);
  if (rugs.length)
    ctx.addDrawable({
      label: 'cover-mats',
      code: mkf(true),
      vertexBuffers: vbl,
      bindGroupLayout: fbgl,
      bindGroup: fbg,
      draw: (pass) => {
        pass.setVertexBuffer(0, vb);
        pass.setIndexBuffer(ib, 'uint32');
        rugs.forEach((t, j) => {
          if (live_(t)) pass.drawIndexedIndirect(rb, j * 20);
        });
      },
    });
  ctx.addDrawable({
    label: 'cover-solids',
    code: scode,
    vertexBuffers: vbl,
    bindGroupLayout: rbgl,
    bindGroup: rbg,
    draw: drawSet(true),
  });
  //
  const nearCam = (i) => {
    const c = (((P.data[i * STRIDE + 2] - P.Z0) / P.MC) | 0) * P.M + (((P.data[i * STRIDE] - P.X0) / P.MC) | 0);
    return P.imp[c] < 45;
  };
  const casters = [];
  for (let i = 0; i < n0; i++) {
    const kv = P.data[i * STRIDE + 7];
    const kk = KINDS[kv >> 2];
    if (sets && i >= sets.kept && i < sets.split) continue;
    if ((kk.cast && (kk.solid || nearCam(i))) || (kk.i === K.hummock && nearCam(i))) casters.push(i);
  }
  casters.sort((a, b) => inst[a * 16 + 7] - inst[b * 16 + 7]);
  let shb = null;
  if (casters.length) {
    const rec = new Float32Array(casters.length * REC * 4),
      runs = [];
    casters.forEach((i, j) => {
      const s = inst.subarray(i * 16, i * 16 + 12),
        kv = s[7],
        k = kv >> 2;
      rec.set(
        [
          s[0],
          s[1],
          s[2],
          s[3],
          Math.cos(s[4]),
          Math.sin(s[4]),
          KINDS[k].mass ? s[5] * 0.75 : s[5],
          k,
          s[8],
          s[9],
          s[10],
          s[11],
        ],
        j * REC * 4,
      );
      let r = runs.at(-1);
      if (!r || r.kv !== kv) runs.push((r = { kv, s: j, n: 0 }));
      r.n++;
    });
    shb = ctx.buffer(rec, 128);
    const g = d.createBindGroup({
      layout: rbgl,
      entries: [
        { binding: 3, resource: { buffer: kb } },
        { binding: 5, resource: { buffer: shb } },
      ],
    });
    ctx.addDrawable({
      label: 'cover-shadow',
      code:
        common +
        vbinds +
        geom +
        `@vertex fn vs() -> @builtin(position) vec4f { return vec4f(0.0); } @fragment fn fs() -> GOut { return makeOut(vec3f(0.0), vec3f(0.0), vec3f(0.0)); }
@vertex fn vsShadow(v: CVi, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f { let O = cO[ii]; return shadowClip(O.a.xyz + cvLocal(O, v, cvK[u32(O.cs.w) * 7u + 6u])); }`,
      vertexBuffers: vbl,
      bindGroupLayout: rbgl,
      bindGroup: g,
      castsStaticShadow: true,
      draw(pass, view) {
        if (view.kind !== 'shadow' || view.level !== 0) return;
        pass.setVertexBuffer(0, vb);
        pass.setIndexBuffer(ib, 'uint32');
        for (const r of runs) {
          const T = tmpl.T[r.kv * 3 + (KINDS[r.kv >> 2].mass ? 2 : 1)];
          pass.drawIndexed(T.count, r.n, T.first, T.base, r.s);
        }
      },
    });
  }
  const U = new Float32Array(64);
  if (CS) {
    const full = args.slice();
    used_.forEach((t) => {
      const T = tmpl.T[t];
      full.set([T.count, 0, T.first, T.base, 0], t * 5);
    });
    CS.attach({
      cpipe,
      cbgl,
      geom,
      common,
      args: full,
      used: used_.filter((t) => tmpl.T[t].count),
      cull0: pre ? ctx.frameBGL : d.createBindGroupLayout({ entries: [] }),
      frameBG: pre ? frameBG : null,
      rbgl,
      rbg,
      vbl,
      vb,
      ib,
    });
  }
  return {
    pre,
    update(t, fr) {
      const m = fr.viewProj,
        cm = cullVP(fr);
      const row = (i) => [cm[i], cm[4 + i], cm[8 + i], cm[12 + i]],
        R3 = row(3);
      [
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [2, -1],
      ].forEach(([i, s], j) => {
        const r = row(i),
          p = R3.map((v, q) => v + s * r[q]),
          l = Math.hypot(p[0], p[1], p[2]) || 1;
        U.set(
          p.map((v) => v / l),
          j * 4,
        );
      });
      const fs = Math.hypot(m[1], m[5], m[9]) || 2.7,
        th = 1 / fs;
      U.set([fr.camPos[0], fr.camPos[1], fr.camPos[2], th / 0.364], 20);
      U.set(
        [t, fr.prevT ?? t, sets && sets.above(fr.camPos) ? 1 : 0, hide && !ctx.engine?.skip?.has?.('train') ? 1 : 0],
        24,
      );
      U.set([(ref ? 3 : 1) * scaleLod, ref ? 1.8 : 1, ref ? 1 : 0, (2 * th) / (fr.outHeight || fr.height)], 28);
      CS?.update(U, fr);
      d.queue.writeBuffer(ub, 0, U);
      WV?.update(fr, U);
      wind.update(t, fr);
    },
    prepare(enc) {
      d.queue.writeBuffer(ab, 0, args);
      const p = enc.beginComputePass({ label: 'cover-cull' });
      p.setPipeline(cpipe);
      if (pre) p.setBindGroup(0, frameBG);
      p.setBindGroup(1, cbg);
      p.dispatchWorkgroups(Math.min(65535, Math.ceil(P.n / 64)));
      p.end();
      rugs.forEach((t, j) => {
        if (live_(t)) enc.copyBufferToBuffer(ab, t * 20 + 4, rb, j * 20 + 4, 4);
      });
    },
    dispose() {
      CS?.dispose();
      WK?.dispose();
      WV?.dispose();
      for (const b of [sb, tb, kb, ob, ab, rb, ub, vb, ib, shb]) b?.destroy();
    },
  };
}
