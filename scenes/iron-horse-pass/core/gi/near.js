//
//
import { GI, shotOf } from './state.js';
import { unpack } from '../util.js';
import { strip } from './near-strip.js';
import { BR, SLABS, layout, mixTexels, shotTexels, slabSize } from './near-cache.js';
import { CACHE } from '../config.js';
import { MID } from './world-codec.js';

const FILE = 'light-gi-near.bin';
//
//
//
//
//
//
//
//
//
//
//
//
//
export const NK = {
  firm: 0.6,
  wear: 0.45,
  wood: 0.5,
  wearFar: 0.7,
  woodFar: 0.25,
  pay: 0.6,
  relief: 1.4,
  contact: 0.5,
  dbg: 0,
  turn: 2.4,
  works: 1,
  rock: 1,
  held: 0.15,
  body: 1.4,
  open: 0.8,
  mass: 0.8,
  sky: 1,
  bounce: 1,
  cloud: 1,
  drawn: 0.6,
  deepW: 1,
  deepR: 1,
  rockSky: 1,
  rockSun: 1,
  knee: 1e9,
  chroma: 1,
};
let Y = null,
  dev = null,
  texA = null,
  texI = null,
  mixed = '',
  loadMs = 0,
  shot = 0,
  shown = '',
  shotBuf = null,
  ahead = null;
const NAMES = ['works', 'rock'];

const put = () => {
  GI.U.set([NK.relief, NK.contact, NK.dbg, NK.turn], 160);
  GI.U.set([NK.works, NK.rock, NK.held, NK.body], 164);
  GI.U.set([NK.open, NK.mass, NK.cloud, Y ? 1 : 0], 188);
  GI.U.set([NK.wear, NK.wood, NK.wearFar, NK.woodFar, NK.pay, rockSky(), 0, 0], 192);
  if (Y) Y.doms.forEach((d) => GI.U.set([...d.lo, 1 / d.cell, ...d.nb, d.z0], 168 + NAMES.indexOf(d.name) * 8));
  if (Y) GI.U.set([1 / Y.A[0], 1 / Y.A[1], 1 / Y.A[2], Y.az * (BR + 1)], 184);
};
//
const rockSky = () => Math.min(NK.rockSky, 2 / Math.max(GI.K.sky * NK.sky, 0.1));
const gains = () => [GI.K.sky * NK.sky, Math.min(2, GI.K.bounce * NK.bounce)];
//
const kept = new Map();
function shotOfN(i) {
  const k = [mixed, NK.cloud, NK.firm].join();
  if (kept.k !== k) {
    kept.clear();
    kept.k = k;
  }
  if (!kept.has(i)) kept.set(i, shotTexels(Y, i, NK.drawn, NK.cloud, NK.firm, new Uint32Array(slabSize(Y) * 2)));
  return kept.get(i);
}
function remix() {
  if (!Y) return;
  const g = gains(),
    k = [...g, NK.deepW, NK.deepR, NK.rockSky, NK.rockSun, NK.knee, NK.chroma, NK.drawn].join(),
    lay = { bytesPerRow: Y.A[0] * 4, rowsPerImage: Y.A[1] },
    zs = Y.az * (BR + 1);
  if (k !== mixed) {
    mixed = k;
    shown = '';
    ahead = null;
    const t0 = performance.now();
    const form = { works: [NK.deepW, 1, 1], rock: [NK.deepR, rockSky(), Math.min(1, NK.rockSun), NK.knee, NK.chroma] };
    dev.queue.writeTexture({ texture: texA }, mixTexels(Y, g[0], g[1], form, NK.drawn), lay, [
      Y.A[0],
      Y.A[1],
      zs * (SLABS + 2),
    ]);
    loadMs += performance.now() - t0;
  }
  const ks = [shot, NK.cloud, NK.firm].join();
  if (GI.anchor) return;
  if (ks !== shown) {
    shown = ks;
    const t0 = performance.now(),
      B = shotOfN(shot),
      dst = { texture: texA, origin: [0, 0, zs * (SLABS + 2)] };
    if (ahead?.of === B && ahead.n === zs * 2) {
      const e = dev.createCommandEncoder();
      e.copyTextureToTexture({ texture: ahead.tex }, dst, [Y.A[0], Y.A[1], zs * 2]);
      dev.queue.submit([e.finish()]);
    } else dev.queue.writeTexture(dst, B, lay, [Y.A[0], Y.A[1], zs * 2]);
    if (GI.near) GI.near.swapMs = Math.round(performance.now() - t0);
  }
  //
  if (GI.soon > 0) {
    const B = shotOfN(shot + 1),
      per = Y.A[0] * Y.A[1];
    shotBuf ||= dev.createTexture({
      label: 'gi-next',
      size: [Y.A[0], Y.A[1], zs * 2],
      dimension: '3d',
      format: 'rg11b10ufloat',
      usage: 3,
    });
    if (ahead?.of !== B) ahead = { tex: shotBuf, of: B, n: 0 };
    const to = Math.min(zs * 2, Math.ceil(GI.soon * zs * 2), ahead.n + 8);
    if (to > ahead.n) {
      dev.queue.writeTexture({ texture: shotBuf, origin: [0, 0, ahead.n] }, B.subarray(ahead.n * per, to * per), lay, [
        Y.A[0],
        Y.A[1],
        to - ahead.n,
      ]);
      ahead.n = to;
    }
  }
}

const S = BR + 1;
const LOOKUP = /*wgsl*/ `
@group(0) @binding(77) var gnA: texture_3d<f32>;
@group(0) @binding(78) var gnI: texture_3d<f32>;
var<private> gnQ: vec3f;
// Finds p in domain i. Returns the fade at the domain's border, 0 outside.
fn gnAt(i: i32, p: vec3f) -> f32 {
  let o = giU[42 + i * 2]; let g = giU[43 + i * 2];
  let c = (p - o.xyz) * o.w / ${BR}.0;
  if (any(c < vec3f(0.0)) || any(c >= g.xyz)) { return 0.0; }
  let b = floor(c);
  let t = textureLoad(gnI, vec3i(b) + vec3i(0, 0, i32(g.w)), 0);
  if (t.w < 0.5) { return 0.0; }
  gnQ = (round(t.xyz * 255.0) * ${S}.0 + (c - b) * ${BR}.0 + 0.5) * giU[46].xyz;
  let e = min(c, g.xyz - c);
  return smoothstep(0.0, 1.5, min(e.x, min(e.y, e.z)));
}
fn gnTap(f: f32) -> vec3f { return textureSampleLevel(gnA, sLin, gnQ + vec3f(0.0, 0.0, f * giU[46].w * giU[46].z), 0.0).rgb; }
var<private> gnB: vec3f; var<private> gnW: f32;
// coverage and broad facing where gnAt found p
fn gnCover() -> f32 {
  let t = gnTap(6.0); gnW = saturate(t.x); gnB = vec3f(0.0);
  if (gnW > 0.01) {
    let e = t.yz / gnW;
    if (e.y < 1.5) { let q = e * 2.0 - 1.0; var v = vec3f(q.x, 1.0 - abs(q.x) - abs(q.y), q.y);
      if (v.y < 0.0) { let o = (1.0 - abs(v.zx)) * select(vec2f(-1.0), vec2f(1.0), v.xz >= vec2f(0.0)); v = vec3f(o.x, v.y, o.y); }
      gnB = normalize(v); }
  }
  return gnW;
}
// irradiance and confidence for normal n where gnAt found p
fn gnCube(n: vec3f) -> vec4f {
  let w = gnCover();
  if (w < 0.02) { return vec4f(0.0); }
  let m = n * n;
  var s = vec3f(0.0); var ws = 0.0;
  if (m.x > 0.02) { s += gnTap(select(1.0, 0.0, n.x > 0.0)) * m.x; ws += m.x; }
  if (m.y > 0.02) { s += gnTap(select(3.0, 2.0, n.y > 0.0)) * m.y; ws += m.y; }
  if (m.z > 0.02) { s += gnTap(select(5.0, 4.0, n.z > 0.0)) * m.z; ws += m.z; }
  return vec4f(s / (ws * w), smoothstep(0.05, 0.5, w));
}
`;
const WGSL =
  LOOKUP +
  /*wgsl*/ `
fn gnShow(f: vec4f) -> vec3f { return select(f.rgb * select(4.0, 1.0, giU[40].z > 1.5), vec3f(4.0, 0.0, 4.0), f.w <= 0.0); }
fn gnRatio(a: vec3f, b: vec3f) -> vec3f { return (a + 0.004) / (b + 0.004); }
// Irradiance of the fine cache for the detailed normal n. G is the broad normal, or zero to take the broad
//                                                                                                       
// strengthened along the direction of the traced light.
fn gnFine(i: i32, q: vec3f, n: vec3f, G: vec3f, F: Field, w: f32) -> vec4f {
  let edge = gnAt(i, q);
  if (edge <= 0.0) { return vec4f(0.0); }
  let a = gnCube(n);
  if (a.w <= 0.0) { return a; }
  var B = G;
  if (dot(G, G) < 0.5) { B = select(n, gnB, dot(gnB, gnB) > 0.5); }
  let t = gnTurnW(gnRatio(fieldE(F, n), fieldE(F, B)), max(w - 0.6, 0.0));
  return vec4f(a.rgb * mix(vec3f(t.g), t, 0.4), a.w * edge);
}
fn gnWorks(p: vec3f, n0: vec3f, G: vec3f) -> vec3f {
  if (giU[41].x <= 0.0) { return ambient(p + G * 0.2, n0); }
  let n = normalize(n0 + gnTilt * giU[41].w);
  var f = vec4f(0.0);
  let edge = gnAt(0, p + G * 0.15);
  if (edge > 0.0) { f = gnCube(n); f.w *= edge; }
  if (giU[40].z > 0.5) { return gnShow(f); }
  let k = f.w * giU[41].x;
  if (k > 0.99) { return f.rgb; }
  return mix(ambient(p + G * 0.2, n), f.rgb, k);
}
fn gnRock(p: vec3f, n: vec3f, G: vec3f, off: vec3f, base: vec3f, F: Field) -> vec3f {
  var f = vec4f(0.0);
  if (giU[41].y > 0.0) { f = gnFine(1, p + off * 0.4, n, G, F, giU[40].w); }
  if (giU[40].z > 0.5) { return gnShow(f); }
  gnCov = f.w * giU[41].y;
  if (gnCov > 0.99) { return f.rgb; }
  return mix(base * gnShared(p + off * 3.0 + vec3f(0.0, 1.0, 0.0)), f.rgb, gnCov);
}
fn gnLedge(p: vec3f, n: vec3f, G: vec3f, base: vec3f) -> vec3f {
  let F = field(p + G * 4.0 + vec3f(0.0, 3.0, 0.0));
  return gnRock(p, n, G, G, base * gnTurnW(gnRatio(fieldE(F, n), fieldE(F, G)), giU[40].w), F);
}
fn gnCliff(p: vec3f, n: vec3f, G: vec3f, b0: vec3f) -> vec3f {
  let F = field(p + b0 * 2.0 + vec3f(0.0, 1.0, 0.0));
  return gnRock(p, n, vec3f(0.0), G, fieldE(F, G) * gnTurnW(gnRatio(fieldE(F, n), fieldE(F, G)), giU[40].w), F);
}
fn gnLand(p: vec3f, n: vec3f, G: vec3f, base: vec3f, rock: f32) -> vec3f {
  let w = saturate(max(rock, 1.0 - smoothstep(0.55, 0.8, G.y)));
  if (w <= 0.0 || giU[41].y <= 0.0) { return base; }
  let F = field(p + G * 3.0 + vec3f(0.0, 1.5, 0.0));
  let f = gnFine(1, p + G * 0.6, n, G, F, giU[40].w);
  if (giU[40].z > 0.5) { return gnShow(f); }
  let k = f.w * giU[41].y * w;
  if (k > 0.99) { return f.rgb; }
  return mix(base * mix(vec3f(1.0), gnShared(p + G * 3.0 + vec3f(0.0, 1.5, 0.0)), w), f.rgb, k);
}
`;

const C0 = CACHE[0],
  fx = (v) => (+v).toFixed(4);
//
const SHARED = /*wgsl*/ `
fn gnShared(p: vec3f) -> vec3f {
  let w = giU[49].y - 1.0;
  if (abs(w) < 0.01 || giU[8].x < 0.5 || max(abs(p.x), abs(p.z)) > ${fx(C0.half * 0.95)}) { return vec3f(1.0); }
  let a = giWA0(giWCasc(p, 0, ${fx(C0.half)}, ${fx(C0.top)}, ${fx(MID.ny)}, ${fx(C0.nz - 1)}));
  let b = giWCol(a.w * giU[8].y, giU[8].z, giU[8].w);
  return 1.0 + w * a.rgb / max(a.rgb + b, vec3f(1e-4));
}
`;
const NOSHARED = 'fn gnShared(p: vec3f) -> vec3f { return vec3f(1.0); }';

//
//
const COMP =
  LOOKUP +
  /*wgsl*/ `
fn gnFaces(a: vec3f, b: vec3f, n: vec3f, m: vec3f) -> f32 { return select(a.y, a.x, n.x > 0.0) * m.x + select(b.x, a.z, n.y > 0.0) * m.y + select(b.z, b.y, n.z > 0.0) * m.z; }
// x: light this shot leaves over light drawn, y: share of bounce in the drawn light, z: coverage
fn gnShot(n: vec3f) -> vec3f {
  let w = saturate(gnTap(6.0).x);
  if (w < 0.02) { return vec3f(0.0); }
  let m = n * n;
  let k = gnFaces(gnTap(9.0), gnTap(10.0), n, m) / w;
  let beta = gnFaces(gnTap(7.0), gnTap(8.0), n, m) / w;
  return vec3f(k, saturate(beta), smoothstep(0.05, 0.5, w));
}
fn giNearComp(c: vec3f, p: vec3f, n: vec3f, t: f32, s: f32, ind: f32) -> vec3f { return c; }
`;

const FINE = {
  rock: 'gnLedge(p, n, bn, BASE)',
  flint: 'gnCliff(p, gnN, gnG, b0)',
  works: 'gnWorks(i.wpos, s.normal, G)',
  ascent: 'gnWorks(i.w, s.n, G)',
  land: 'gnLand(p, N, N0, groundAmbient(p, N, N0), rockW)',
};

function load(eng) {
  if (Y || !eng?.xAssets?.[FILE]) return Y;
  const t0 = performance.now();
  try {
    const P = unpack(eng.xAssets[FILE]);
    if (P.v === 2) Y = layout(P, NAMES, GI.L);
  } catch (e) {
    console.warn('gi near: ' + e);
    Y = null;
  }
  loadMs = performance.now() - t0;
  return Y;
}
const LAYOUT = [
  { binding: 77, layout: { texture: { viewDimension: '3d' } } },
  { binding: 78, layout: { texture: { viewDimension: '3d', sampleType: 'unfilterable-float' } } },
];

export default {
  assets: [FILE],
  layout: LAYOUT,
  comp: COMP,
  prepareLight(L, eng) {
    load(eng);
    put();
  },
  bindings(d, lt, eng) {
    dev = d;
    load(eng);
    mixed = '';
    texA = d.createTexture({ size: Y ? Y.A : [1, 1, 1], dimension: '3d', format: 'rg11b10ufloat', usage: 6 });
    texI = d.createTexture({ size: Y ? Y.I : [1, 1, 1], dimension: '3d', format: 'rgba8unorm', usage: 6 });
    if (Y) {
      d.queue.writeTexture({ texture: texI }, Y.table, { bytesPerRow: Y.I[0] * 4, rowsPerImage: Y.I[1] }, Y.I);
      remix();
      GI.mb = (GI.mb || 0) + (Y.A[0] * Y.A[1] * Y.A[2] * 4) / 1e6;
    }
    put();
    return [
      { ...LAYOUT[0], resource: texA.createView() },
      { ...LAYOUT[1], resource: texI.createView() },
    ];
  },
  patch(code, label, swap) {
    if (code.includes('fn bd_apply(')) return code;
    const s = strip(code, swap, FINE);
    return s !== code && /gn(Works|Ledge|Cliff|Land)\(/.test(s)
      ? s + (code.includes('fn giWCasc(') ? SHARED : NOSHARED) + WGSL
      : s;
  },
  init() {
    GI.NK = NK;
    GI.near = {
      Y,
      ms: Math.round(loadMs),
      stats: Y?.doms.map((d) => ({ name: d.name, nodes: d.n, bricks: d.bricks.length, ...d.stats })),
    };
    put();
    return {
      ready() {
        if (Y) for (let i = 0; i < 9; i++) shotOfN(i);
      },
      frameUniform(U, fr) {
        shot = shotOf(fr.t);
        put();
        remix();
      },
      dispose() {
        shotBuf?.destroy();
        texA?.destroy();
        texI?.destroy();
        kept.clear();
        Y = null;
        ((shotBuf = null), (ahead = null));
      },
    };
  },
};
