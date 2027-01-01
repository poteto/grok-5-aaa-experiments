import { N, WALLS } from './atlas.js';
export const f = (v) => (+v).toFixed(4);
export const rect = (r) => `vec4f(${r.map((v) => f(v / N)).join(',')})`;

export const tight = (s) =>
  s
    .replace(/\/\/[^\n]*/g, '')
    .replace(/\n\s+/g, '\n')
    .replace(/\n+/g, '\n');

export function need(src, anchor) {
  if (!src.includes(anchor)) throw new Error('stone: missing anchor ' + anchor);
  return src;
}
export const before = (src, a, code) => need(src, a).replace(a, () => code + '\n' + a);
export const swapIn = (src, a, b) => need(src, a).replace(a, () => b);

export const COMMON = (K, tex) =>
  K.wgsl +
  /* wgsl */ `
fn srfNaveStoneT(i: i32) -> f32 { return max(1.0 + srfNaveStoneD(i), 0.0); }
fn srfNaveStoneLod(fp: f32, tpm: f32) -> f32 { return log2(max(fp * tpm, 1.0)); }
// Cover of a ranked field r for amount a, with a crisp edge that softens with distance.
fn srfNaveStoneCov(a: f32, r: f32, w: f32) -> f32 {
  return smoothstep(1.0 - a - w, 1.0 - a + w, r) * smoothstep(0.0, 0.08, a);
}
struct SrfNaveStoneS { g: vec3f, h: vec2f, m: vec3f };

fn srfNaveStoneTri(p: vec3f, n: vec3f, l: i32, lod: f32) -> SrfNaveStoneS {
  var w = pow(abs(n) + 1e-4, vec3f(8.0)); w /= (w.x + w.y + w.z); w = max(w - 0.1, vec3f(0.0)); w /= (w.x + w.y + w.z);
  var r: SrfNaveStoneS;
  if (w.x > 0.0) {
    let a = srfLod(p.zy, l, lod); r.g += vec3f(0.0, a.y - 0.5, a.x - 0.5) * w.x; r.h += a.zw * w.x;
    r.m += srfLod(p.zy, l + 1, lod).rgb * w.x;
  }
  if (w.y > 0.0) {
    let q = p.xz + 0.37; let a = srfLod(q, l, lod); r.g += vec3f(a.x - 0.5, 0.0, a.y - 0.5) * w.y; r.h += a.zw * w.y;
    r.m += srfLod(q, l + 1, lod).rgb * w.y;
  }
  if (w.z > 0.0) {
    let q = p.xy + 0.71; let a = srfLod(q, l, lod); r.g += vec3f(a.xy - 0.5, 0.0) * w.z; r.h += a.zw * w.z;
    r.m += srfLod(q, l + 1, lod).rgb * w.z;
  }
  r.g = (r.g - n * dot(r.g, n)) * 2.0; return r;
}

fn srfNaveStoneSh(uv: vec2f, l: i32, l2: vec2f, nl: f32, h: f32, depth: f32, lod: f32) -> f32 {
  if (nl < 0.04) { return 0.0; }
  var o = 0.0; let run = l2 * depth / max(nl, 0.2);
  for (var i = 1; i <= 5; i++) {
    let t = f32(i * i) * 0.025 + 0.03; let hs = srfLod(uv + run * t, l, lod).z; o = max(o, saturate((hs - h - t) * 8.0));
  }
  return o;
}
fn srfNaveStoneAux(a: vec4f, sh: f32, ind: f32, sp: f32) -> vec4f {
  if (a.w == 2.0) { return vec4f(max(a.x, sh), a.y + ind, a.z + sp, 2.0); }
  if (a.w == 0.0) { return vec4f(sh, ind, sp, 2.0); } return a;
}
`;

export const WALLFN = () => {
  const one = (w) => {
    const u = w.axis === 'z' ? 'p.z' : 'p.x';
    return `{ let q = clamp(vec2f((${u} - ${f(w.u0)}) / ${f(w.u1 - w.u0)}, (${f(w.y1)} - p.y) / ${f(w.y1 - w.y0)}), vec2f(0.0), vec2f(1.0)); let r = ${rect(w.rect)}; return vec4f(r.xy + q * r.zw, 1.0, ${f(w.rect[2] / (w.u1 - w.u0))}); }`;
  };
  const [a, b, c, d] = WALLS;
  return /* wgsl */ `
fn srfNaveStoneWall(p: vec3f, n: vec3f) -> vec4f {
  let side = abs(n.x) > abs(n.z);
  if (p.z < -27.2 && (p.x > -5.0 || !side)) ${one(c)}
  if (p.z > -9.8 && p.z < -8.4 && (p.x > -5.0 || !side)) ${one(d)}
  if (p.x < -4.2) { if (p.z < -9.25) ${one(a)} ${one(b)} }
  return vec4f(0.0);
}
`;
};
