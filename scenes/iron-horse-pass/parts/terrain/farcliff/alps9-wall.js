//
//
//
//
import { layout } from './ridge/layout.js';
import { unpackChart, refine } from './ridge/chart.js';

export const DATA = 'terrain-alps9-wall.bin';
export const TUNE = {
  sun: 0.56,
  amb: 0.55,
  alb: 1.0,
  con: 1.15,
  bounce: 0.08,
  cool: 0.2,
  warm: 1.0,
  veg: 1.0,
  grain: 0.55,
  gsize: 40,
  edge: 0.25,
  on: 1,
  hand: 1.0,
  sky: 1.0,
  lift: 0.0,
  dbg: 0,
};
const f = (v) => (+v).toFixed(5),
  v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

async function gray(bytes, w, h) {
  const im = await createImageBitmap(new Blob([bytes], { type: bytes[4] === 0x66 ? 'image/avif' : 'image/webp' }), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0, w, h);
  im.close();
  return new Uint32Array(g.getImageData(0, 0, w, h).data.buffer);
}
//
async function decode(Z) {
  const { w, h, layers } = Z.meta,
    names = [...new Set(layers.flat())];
  const ch = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await gray(Z['i_' + n], w, h)])));
  return layers.map((L) => {
    const [a, b, c, d] = L.map((n) => ch[n]),
      o = new Uint32Array(w * h);
    for (let k = 0; k < o.length; k++)
      o[k] = (a[k] & 255) | ((b[k] & 255) << 8) | ((c[k] & 255) << 16) | ((d[k] & 255) << 24);
    return new Uint8Array(o.buffer);
  });
}

export async function preload(ctx, pre, P) {
  if (!+(ctx.param?.('c9', 1) ?? 1) || !pre?.charts || ctx.query?.get?.('rkonly')) return null;
  let Z = null;
  try {
    const b = await ctx.loadAsset?.(DATA, true);
    Z = b ? ctx.unpack(b) : null;
  } catch {
    Z = null;
  }
  if (!Z?.meta) return null;
  c9 = null;
  const rf = layout(null, pre, ctx)
    .map((S, i) => refine(S, unpackChart(S, pre['g' + i])))
    .filter((r) => !r[0].slope);
  const list = rf.map((r) => r[0]),
    data = rf.map((r) => r[1]);
  const kept = list.map((S) => ({ geoC: Z['geo_' + S.name], clrC: Z['clr_' + S.name], shade: 0 }));
  if (kept.some((k) => !k.geoC)) return null;
  const live = !ctx.baking && typeof createImageBitmap !== 'undefined';
  if (!Z.det) return null;
  const st = (c9 = { Z });
  const jobs = (live ? Promise.all([decode(Z), gray(Z.det, Z.meta.dn, Z.meta.dn)]) : Promise.resolve([null, null]))
    .then(([L, D]) => {
      st.L = L;
      return [...kept, D ? new Uint8Array(D.buffer) : null];
    })
    .catch((e) => {
      console.warn('alps9-wall: ' + e);
      return null;
    });
  return { pre, P, list, data, c9: st, jobs };
}
let c9 = null;

export function wgsl(M, box, at) {
  const F = M.frame,
    [gw, gh] = M.gate;
  return /*wgsl*/ `
@group(1) @binding(0) var<uniform> c9U: array<vec4f, ${4 + (gw * gh) / 2}>;
@group(1) @binding(1) var c9T: texture_2d_array<f32>;
@group(1) @binding(2) var c9S: sampler;
@group(1) @binding(3) var c9D: texture_2d<f32>;
const C9O = ${v3(F.o)}; const C9U = ${v3(F.U)}; const C9V = ${v3(F.V)}; const C9N = ${v3(F.N)};
const C9E = ${f(F.eye)}; const C9SH = vec2f(${f(F.sh[0])}, ${f(F.sh[1])});
const C9R = vec4f(${f(F.u0)}, ${f(F.v0)}, ${f(1 / F.W)}, ${f(1 / F.H)});
const C9M = vec4f(${at.map(f).join(', ')});
var<private> c9W: f32; var<private> c9A: vec4f; var<private> c9B: vec4f; var<private> c9Q: vec2f; var<private> c9G: vec4f; var<private> c9X: vec3f; var<private> c9Y: vec3f;
fn c9Proj(p: vec3f) -> vec3f {
  let r = p - C9O; let d = dot(r, C9N); let s = C9E / max(C9E - d, 50.0);
  return vec3f(vec2f(dot(r, C9U), dot(r, C9V)) * s + C9SH * d, d);
}
fn c9Gate(i: vec2i) -> vec2f { let k = clamp(i.y, 0, ${gh - 1}) * ${gw} + clamp(i.x, 0, ${gw - 1}); let g = c9U[4 + k / 2]; return select(g.xy, g.zw, (k & 1) == 1); }
fn c9Find(p: vec3f, dx: vec3f, dy: vec3f) {
  c9W = 0.0;
  if (p.x < ${f(box[0])} || p.z < ${f(box[1])} || p.x > ${f(box[2])} || p.z > ${f(box[3])}) { return; }
  let q = c9Proj(p); let t = (q.xy - C9R.xy) * C9R.zw;
  if (t.x <= 0.0 || t.y <= 0.0 || t.x >= 1.0 || t.y >= 1.0) { return; }
  let g = c9Gate(vec2i(t * vec2f(${gw}.0, ${gh}.0)));
  let gate = smoothstep(g.x - 30.0, g.x, q.z) * (1.0 - smoothstep(g.y, g.y + 30.0, q.z));
  if (gate <= 0.0) { return; }
  let a = (c9Proj(p + dx).xy - q.xy); let b = (c9Proj(p + dy).xy - q.xy);
  let uv = C9M.xy + t * C9M.zw; let ga = a * C9R.zw * C9M.zw * 0.8; let gb = b * C9R.zw * C9M.zw * 0.8;
  c9B = textureSampleGrad(c9T, c9S, uv, 1, ga, gb);
  let e = c9U[2].z;
  c9W = smoothstep(0.5 - e, 0.5 + e, c9B.z) * gate * c9U[2].w;
  if (c9W <= 0.0) { return; }
  c9A = textureSampleGrad(c9T, c9S, uv, 0, ga, gb);
  c9Q = q.xy; c9G = vec4f(a, b); c9X = dx; c9Y = dy;
}
fn c9Alb() -> vec3f {
  let h = c9A.w; let wm = (h - 0.5) * 2.0 * c9U[1].z;
  let rock = vec3f(1.02, 1.0, 0.97) + vec3f(0.07, 0.0, -0.09) * wm;
  let veg = mix(mix(vec3f(0.74, 1.12, 0.56), vec3f(1.04, 1.05, 0.64), saturate(h * 2.0)), vec3f(1.3, 0.97, 0.55), saturate(h * 2.0 - 1.0)) * c9U[1].w;
  return mix(rock, veg, c9B.x) * c9A.z * 0.32 * c9U[0].z;
}
fn c9Key(p: vec3f, n: vec3f) -> f32 {
  let s = 1.0 / c9U[2].y;
  var D = (textureSampleGrad(c9D, rgRep, c9Q * s, c9G.xy * s, c9G.zw * s).xyz - 0.5) * 4.0;
  var e = max(1.0 + (c9A.x * 2.0 - 1.0) * c9U[0].w, 0.0);
  var k = c9U[2].x * (0.3 + 0.7 * c9B.y);
  // where texels still stretch on screen, hand the fine relief to grain laid in the world on the plane facing it
  let A = dot(c9G.xy, c9G.xy); let B = dot(c9G.zw, c9G.zw); let C = dot(c9G.xy, c9G.zw);
  let m = 0.5 * (A + B); let r = sqrt(max(m * m - (A * B - C * C), 0.0));
  let st = (m + r) / max(m - r, 1e-8);
  let h = smoothstep(2.6, 5.0, st) * c9U[3].x;
  if (h > 0.0) {
    let an = round(atan2(n.z, n.x) / 0.5236) * 0.5236;
    let T = vec3f(-sin(an), 0.0, cos(an));
    let up = n.y > 0.8;
    let V = select(normalize(cross(T, vec3f(cos(an), 0.0, sin(an))) + vec3f(0.0, 1e-4, 0.0)), vec3f(0.0, 0.0, 1.0), up);
    let T2 = select(T, vec3f(1.0, 0.0, 0.0), up);
    let w = s * 0.7;
    let q = vec2f(dot(p, T2), dot(p, V)) * w;
    let E = (textureSampleGrad(c9D, rgRep, q, vec2f(dot(c9X, T2), dot(c9X, V)) * w, vec2f(dot(c9Y, T2), dot(c9Y, V)) * w).xyz - 0.5) * 4.0;
    D = mix(D, E, h); k = mix(k, k * 1.8, h);
    e = mix(e, 1.0 + (e - 1.0) * 0.8, h);
  }
  return e * clamp(1.0 + mix(D.y, D.x, c9B.y) * k, 0.4, 1.6);
}
fn c9Light(p: vec3f, N0: vec3f) -> vec3f {
  let alb = c9Alb(); let e = c9Key(p, N0);
  let sk = max(1.0 + (c9A.y * 2.0 - 1.0) * c9U[3].y, 0.1);
  let sun = frame.sunE.rgb * sunAtt(p);
  // sky light from one open point before the wall, so the coarse ground cache draws no streaks
  var amb = mix(groundAmbient(p, N0, N0), ambient(C9O + C9N * 120.0 + vec3f(0.0, 60.0, 0.0), normalize(C9N + vec3f(0.0, 0.5, 0.0))), c9U[3].x);
  amb = mix(amb, vec3f(dot(amb, vec3f(0.3, 0.6, 0.1))), c9U[1].y);
  let bo = c9B.w * 2.0 * c9U[1].x;
  if (c9U[3].w > 0.5) { return select(vec3f(e), vec3f(sk), c9U[3].w > 1.5) * 0.3; }
  return alb * (sun * (e * c9U[0].x + bo + c9U[3].z) + amb * sk * c9U[0].y);
}
fn farCover(p: vec3f, n: vec3f, fw: f32, bare: f32) -> f32 { return mix(bare, 1.0 - c9B.x, c9W); }
fn farWeight(p: vec3f) -> f32 { return c9W; }
fn farShade(I: DgRockIn) -> DgRockOut { return DgRockOut(c9Alb(), I.n, 0.9, c9A.y * 2.0, c9A.x * 2.0 * c9U[0].x); }
`;
}

export function landCode(code) {
  const pre = 'if (dgW > 0.0 && bkF.w < 0.995) {',
    pre0 = 'if (dgW > 0.0) {';
  const out = /return makeOut\((farAir\(col, p\)|col), p, p\);/;
  const a = code.includes(pre) ? pre : code.includes(pre0) ? pre0 : null;
  if (!a || !out.test(code) || !code.includes('fn c9Find(')) {
    console.warn('alps9-wall: land shader changed');
    return code;
  }
  return code
    .replace(a, () => `c9Find(p, dx, dy);\n  ${a.replace(') {', ' && c9W < 0.999) {')}`)
    .replace(out, (m) => `if (c9W > 0.0) { col = mix(col, c9Light(p, N0), c9W); }\n  ${m}`);
}

//
export function chart() {
  const M = c9.Z.meta;
  return { C: { nu: M.w, nv: M.h }, L0: c9.L[0], L1: c9.L[1] };
}
export const ready = () => !!c9?.L;

export function finish(ctx, stats, claimAt, tex, dtex, at) {
  const Z = c9.Z,
    M = Z.meta,
    dev = ctx.device;
  c9.L = null;
  const names = Object.keys(TUNE),
    U = new Float32Array(16 + Z.gate.length);
  names.forEach((n, i) => (U[i] = +(ctx.param?.('c9_' + n, TUNE[n]) ?? TUNE[n])));
  U.set(Z.gate, 16);
  const ub = ctx.buffer(U, 64 | 8);
  names.forEach((n, i) =>
    ctx.watch?.('c9u_' + n, U[i], (v) => {
      U[i] = +v;
      dev.queue.writeBuffer(ub, 0, U);
    }),
  );
  const samp = dev.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  stats.c9 = M.info;
  return {
    stats,
    claimAt,
    landCode,
    shade: {
      wgsl: wgsl(M, M.box, at),
      scree: true,
      bindings: [
        { binding: 0, layout: { visibility: 2, buffer: { type: 'uniform' } }, resource: { buffer: ub } },
        {
          binding: 1,
          layout: { visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } },
          resource: tex.createView({ dimension: '2d-array' }),
        },
        { binding: 2, layout: { visibility: 2, sampler: { type: 'filtering' } }, resource: samp },
        { binding: 3, layout: { visibility: 2, texture: { sampleType: 'float' } }, resource: dtex.createView() },
      ],
    },
  };
}

export function detail(dev, px, halve) {
  let w = c9.Z.meta.dn,
    a = px;
  const n = Math.log2(w) + 1;
  const t = dev.createTexture({
    label: 'alps9-wall-detail',
    size: [w, w],
    format: 'rgba8unorm',
    mipLevelCount: n,
    usage: 4 | 2,
  });
  for (let m = 0; m < n; m++) {
    dev.queue.writeTexture({ texture: t, mipLevel: m }, a, { bytesPerRow: w * 4 }, [w, w, 1]);
    if (w > 1) {
      a = halve(a, w, w);
      w >>= 1;
    }
  }
  return t;
}
