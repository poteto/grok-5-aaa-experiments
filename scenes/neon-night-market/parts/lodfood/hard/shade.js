import { COLORS_WGSL } from '../lod-contract.js';
import { AW, AH_USED, GUT } from './layout.js';
import { HMAX, SMAX } from './relief.js';
import { DENSE, STRIDE } from './mesh.js';

const f = (x) => (+x).toFixed(5);

export const LOOK = {
  1: [1.0, 1.7, 1.0, 1.0, 0.8, 0.5, 2.0],
  2: [1.0, 1.8, 1.2, 1.0, 1.0, 0.5, 3.0],
  3: [0.6, 0.8, 0.8, 0.5, 0.5, 0.0, 1.6],
  4: [1.0, 1.3, 1.0, 0.8, 0.8, 0.0, 2.2],
  5: [0.6, 0.8, 0.8, 0.6, 0.7, 0.3, 1.6],
  6: [1.0, 1.3, 1.0, 0.6, 1.0, 1.0, 0.8],
  7: [1.0, 1.2, 1.0, 0.5, 0.8, 0.0, 2.0],
  8: [0.8, 0.9, 0.9, 0.6, 0.7, 0.6, 1.5],
  9: [1.0, 1.6, 1.2, 1.0, 1.0, 0.0, 2.0],
  10: [0.8, 1.5, 1.0, 0.8, 0.8, 0.5, 1.4],
  11: [1.0, 1.7, 1.0, 0.8, 0.8, 0.5, 1.4],
  12: [0.4, 0.7, 0.7, 0.5, 0.5, 0.0, 1.4],
  13: [0.7, 0.8, 0.8, 0.6, 0.6, 0.0, 1.5],
  14: [0.8, 1.3, 1.0, 0.6, 0.8, 0.0, 2.0],
  15: [1.0, 1.6, 1.0, 1.0, 0.7, 0.0, 2.0],
  16: [0.7, 1.0, 0.9, 0.7, 0.8, 0.3, 3.0],
  17: [0.6, 1.1, 1.0, 0.7, 0.8, 0.3, 6.0],
  18: [0.6, 1.2, 1.0, 0.5, 0.8, 0.5, 2.5],
};

export const ISL = 2 + 64 + 40;

export function tables(Lo, look, out) {
  Lo.tiles.forEach((t, i) => {
    const [x, y, w, h] = t.rect,
      iw = w - 2 * GUT,
      ih = h - 2 * GUT;
    out.set(
      [
        (x + GUT) / AW,
        (y + GUT) / AH_USED,
        iw / AW,
        ih / AH_USED,
        Math.sqrt((t.mm[0] / iw) * (t.mm[1] / ih)),
        t.wrap[0],
        t.wrap[1],
        0,
      ],
      8 + i * 8,
    );
  });
  for (let p = 0; p < 20; p++) {
    const l = look[p] || [0, 0, 0, 0, 0, 0, 1];
    out.set([...l, 0], (66 + p * 2) * 4);
  }
}
export function common(zones, B) {
  return /* wgsl */ `
//
//
//
//
@group(2) @binding(0) var<storage, read> HF: array<vec4f>;
@group(2) @binding(1) var<storage, read> HX: array<vec4f>;
@group(2) @binding(2) var<storage, read> HP: array<vec4u>;
@group(2) @binding(3) var HT: texture_2d<f32>;
@group(2) @binding(4) var HT2: texture_2d<f32>;
@group(2) @binding(5) var HS: sampler;
const H_DENSE = ${DENSE}u;
const H_ISL = ${ISL}u;
fn hTile(t: u32) -> vec4f { return HF[2u + t * 2u]; }
fn hInfo(t: u32) -> vec4f { return HF[3u + t * 2u]; }
fn hLook(p: u32) -> vec4f { return HF[66u + p * 2u]; }
fn hLook2(p: u32) -> vec4f { return HF[67u + p * 2u]; }
fn hUV(t: u32, uv: vec2f) -> vec2f { let r = hTile(t); let w = hInfo(t);
  let q = vec2f(select(clamp(uv.x, 0.0, 1.0), fract(uv.x), w.y > 0.5), select(clamp(uv.y, 0.0, 1.0), fract(uv.y), w.z > 0.5));
  return r.xy + q * r.zw;
}
fn hH(t: u32, uv: vec2f, lod: f32) -> f32 { return (textureSampleLevel(HT, HS, hUV(t, uv), lod).z - 0.5) * ${f(HMAX * 2)}; }
fn hss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
//
fn hRel(w: vec3f) -> f32 {
  if (HF[0].z > 0.5) { return 100.0; }
  return HF[1].x * HF[0].y / max(distance(w, u.eye.xyz), 1e-3);
}
fn hGeoW(w: vec3f) -> f32 { return hss(1.0, 1.55, hRel(w)); }
fn hShW(w: vec3f) -> f32 { return hss(1.0, 1.5, hRel(w)); }

struct HPatch { a: u32, b: u32, c: u32, d: u32, nu: u32, nv: u32, quad: bool, isl: u32, part: u32, tile: u32 };
fn hFac(s: u32, l: u32) -> u32 { return select(max(1u, s >> l), 1u, l >= 3u); }
struct HCorner { i: vec3u, w: vec3f };
fn hCorner(P: HPatch, s: f32, t: f32) -> HCorner {
  if (!P.quad) { return HCorner(vec3u(P.a, P.b, P.c), vec3f(1.0 - s - t, s, t)); }
  if (s >= t) { return HCorner(vec3u(P.a, P.b, P.c), vec3f(1.0 - s, s - t, t)); }
  return HCorner(vec3u(P.a, P.c, P.d), vec3f(1.0 - t, s, t - s));
}
fn hMixV(c: HCorner, k: u32) -> vec4f {
  return V[c.i.x * 5u + k] * c.w.x + V[c.i.y * 5u + k] * c.w.y + V[c.i.z * 5u + k] * c.w.z;
}
fn hMixX(c: HCorner, k: u32) -> vec4f {
  return HX[c.i.x * 4u + k] * c.w.x + HX[c.i.y * 4u + k] * c.w.y + HX[c.i.z * 4u + k] * c.w.z;
}
fn hMap(c: HCorner, t: u32, ref_: vec2f) -> vec2f {
  let w = hInfo(t).yz; var a = HX[c.i.x * 4u + 1u].xy; var b = HX[c.i.y * 4u + 1u].xy; var d = HX[c.i.z * 4u + 1u].xy;
  a -= round(a - ref_) * w; b -= round(b - ref_) * w; d -= round(d - ref_) * w;
  return a * c.w.x + b * c.w.y + d * c.w.z;
}
//
fn hLimit(part: u32, uv: vec2f, h: f32, g: f32) -> f32 {
  if (part == 9u || part == 15u) {
    //
    let z = select(vec2f(${f(zones[0])}, ${f(zones[1])}), vec2f(${f(zones[2])}, ${f(zones[3])}), part == 15u);
    let free = 1.0 - hss(z.x - 0.1, z.x, uv.y) * hss(z.y + 0.1, z.y, uv.y);
    let held = -0.3 * (1.0 - exp(-max(0.2 - h, 0.0) * 3.0));
    return mix(held * min(g, 1.0), clamp(h * g, -2.0, 0.5), free);
  }
  if (part == 3u) { return clamp(h, -0.7, 0.7) * min(g, 1.3) * hss(0.05, 0.25, uv.y) * hss(0.75, 0.5, uv.y); }
  return h * g;
}
//
const H_B = vec3f(${f(B.x)}, ${f(B.top)}, ${f(B.z)});
fn hTriW(n: vec3f) -> vec3f { let w = pow(abs(n), vec3f(4)); return w / (w.x + w.y + w.z + 1e-6); }
fn hTriS(part: u32) -> f32 { return select(0.16, 0.064, part == 18u); }
fn hTriH(t: u32, part: u32, p: vec3f, n: vec3f, lod: f32) -> f32 { let q = (p - H_B) / hTriS(part); let w = hTriW(n);
  return hH(t, q.zy, lod) * w.x + hH(t, q.xz + 0.37, lod) * w.y + hH(t, q.xy + 0.71, lod) * w.z;
}
struct HOff { o: vec3f, p: vec3f };
fn hOffset(P: HPatch, s: f32, t: f32, fr: u32, ref_: vec2f) -> HOff {
  let c = hCorner(P, s, t);
  let pa = V[c.i.x * 5u].xyz; let pb = V[c.i.y * 5u].xyz; let pc = V[c.i.z * 5u].xyz;
  let p = pa * c.w.x + pb * c.w.y + pc * c.w.z;
  let w = xf(fr, p); let gw = hGeoW(w) * HF[0].x;
  if (gw <= 0.0) { return HOff(vec3f(0), p); }
  let X = hMixX(c, 0u); let l1 = hLook(P.part); let l2 = hLook2(P.part);
  let uv = hMap(c, P.tile, ref_);
  //
  let fp = select(1000.0 * distance(w, u.eye.xyz) / HF[0].y, 0.0, HF[0].z > 0.5);
  let sp = max(l2.z, fp * 4.0);
  let lod = clamp(log2(sp / hInfo(P.tile).x) - 0.5, 0.0, 4.0);
  var h0: f32; if (P.part >= 16u) { h0 = hTriH(P.tile, P.part, p, X.xyz, lod); } else { h0 = hH(P.tile, uv, lod); }
  let h = hLimit(P.part, uv, h0 * l1.x * X.w, gw);
  var o = normalize(X.xyz + 1e-9) * h * 0.001;
  if (P.part <= 3u) {
    let kn = vec2f(hMixX(c, 2u).w, hMixX(c, 3u).w) * 0.001 * min(gw, 1.5); let rd = normalize(p.xz + 1e-6);
    o += vec3f(-rd.x * kn.y, -kn.x, -rd.y * kn.y);
  }
  if (l2.y > 0.0) { //
    let na = V[c.i.x * 5u + 1u].xyz; let nb = V[c.i.y * 5u + 1u].xyz; let nc = V[c.i.z * 5u + 1u].xyz;
    let q = (p - na * dot(p - pa, na)) * c.w.x + (p - nb * dot(p - pb, nb)) * c.w.y + (p - nc * dot(p - pc, nc)) * c.w.z;
    var sm_ = (q - p) * l2.y * min(X.w, 1.0); let sl = length(sm_); if (sl > 0.0012) { sm_ *= 0.0012 / sl; }
    o += sm_ * min(gw, 1.0);
  }
  return HOff(o, p);
}
struct HV { p: vec3f, b: vec3f, c: HCorner, fr: u32, P: HPatch, uv: vec2f, lvl: f32 };
fn hVert(vi: u32) -> HV {
  let k = vi - H_DENSE; let pi = k / ${STRIDE}u; let li = k % ${STRIDE}u; let i = li % 17u; let j = li / 17u;
  let A = HP[pi * 2u]; let B = HP[pi * 2u + 1u];
  let st = HF[H_ISL + B.y]; let l = u32(st.x);
  var P: HPatch; P.a = A.x; P.b = A.y; P.c = A.z; P.d = A.w; P.quad = (B.x >> 16u) == 1u; P.isl = B.y; P.part = B.z;
  P.tile = u32(HX[A.x * 4u + 1u].z);
  let n0u = B.x & 255u; let n0v = (B.x >> 8u) & 255u; P.nu = hFac(n0u, l); P.nv = hFac(n0v, l);
  let fr = u32(V[A.x * 5u].w); let ref_ = HX[A.x * 4u + 1u].xy;
  let inv = 1.0 / vec2f(f32(P.nu), f32(P.nv)); let s = f32(i) * inv.x; let t = f32(j) * inv.y;
  let O = hOffset(P, s, t, fr, ref_); var o = O.o;
  if (st.y > 0.0) {
    let cu = hFac(n0u, l + 1u); let cv = hFac(n0v, l + 1u);
    let ru = P.nu / cu; let rv = P.nv / cv; let mu = i % ru; let mv = j % rv;
    if (mu != 0u || mv != 0u) {
      let i0 = f32(i - mu) * inv.x; let j0 = f32(j - mv) * inv.y; let du = f32(ru) * inv.x; let dv = f32(rv) * inv.y;
      var e0: vec2f; var e1: vec2f; var m: f32;
      if (mv == 0u) { e0 = vec2f(i0, j0); e1 = vec2f(i0 + du, j0); m = f32(mu) / f32(ru); }
      else if (mu == 0u) { e0 = vec2f(i0, j0); e1 = vec2f(i0, j0 + dv); m = f32(mv) / f32(rv); }
      else { e0 = vec2f(i0, j0); e1 = vec2f(i0 + du, j0 + dv); m = 0.5 * (f32(mu) / f32(ru) + f32(mv) / f32(rv)); }
      let co = mix(hOffset(P, e0.x, e0.y, fr, ref_).o, hOffset(P, e1.x, e1.y, fr, ref_).o, m);
      o = mix(o, co, st.y);
    }
  }
  var r: HV; r.b = O.p; r.p = O.p + o; r.c = hCorner(P, s, t); r.fr = fr; r.P = P; r.uv = hMap(r.c, P.tile, ref_);
  r.lvl = st.x; return r;
}
`;
}

const shadeFns = /* wgsl */ `
${COLORS_WGSL}
var<private> hK: f32;      //
var<private> hG: vec3f;    //
var<private> hCav: f32; var<private> hWear: f32; var<private> hGrime: f32; var<private> hOpen: f32; var<private> hHt: f32; var<private> hPart: u32; var<private> hN0: vec3f; var<private> hFace: f32; var<private> hFar: f32;
fn hDec(a: vec2f) -> vec2f { let e = a * 2.0 - 1.0; return e * abs(e) * ${f(SMAX)}; }
fn hFetch(i: VO) {
  hK = 0.0; hFace = 0.0; hN0 = vec3f(0, 1, 0); hG = vec3f(0); hCav = 0.0; hWear = 0.0; hGrime = 0.0; hOpen = 0.0; hHt = 0.0; hPart = 0u;
  if (i.hx.w < 0.5) { return; }
  let code = u32(i.hx.w + 0.5) - 1u; let t = code & 63u; let part = (code >> 6u) & 31u; let fr = code >> 11u;
  let k = hShW(i.w) * HF[0].x; if (k <= 0.0) { return; }
  let fp = 1000.0 * distance(i.w, u.eye.xyz) / HF[1].z;
  let lod = clamp(log2(max(fp, 1e-3) / hInfo(t).x), 0.0, 4.0);
  var A: vec4f; var B: vec4f; var G: vec3f;
  if (part >= 16u) {
    let q = (i.l - H_B) / hTriS(part); let w = hTriW(normalize(i.hu + 1e-6));
    let ux = hUV(t, q.zy); let uy = hUV(t, q.xz + 0.37); let uz = hUV(t, q.xy + 0.71);
    let ax = textureSampleLevel(HT, HS, ux, lod); let ay = textureSampleLevel(HT, HS, uy, lod); let az = textureSampleLevel(HT, HS, uz, lod);
    A = ax * w.x + ay * w.y + az * w.z;
    B = textureSampleLevel(HT2, HS, ux, lod) * w.x + textureSampleLevel(HT2, HS, uy, lod) * w.y + textureSampleLevel(HT2, HS, uz, lod) * w.z;
    let gx = hDec(ax.xy); let gy = hDec(ay.xy); let gz = hDec(az.xy);
    G = vec3f(0, gx.y, gx.x) * w.x + vec3f(gy.x, 0, gy.y) * w.y + vec3f(gz.x, gz.y, 0) * w.z;
    G *= 1.0 + (1.0 - max(w.x, max(w.y, w.z)));
  } else {
    let uv = hUV(t, i.hx.xy);
    A = textureSampleLevel(HT, HS, uv, lod); B = textureSampleLevel(HT2, HS, uv, lod);
    let g = hDec(A.xy); G = i.hu.xyz * g.x + i.hv.xyz * g.y;
  }
  let l1 = hLook(part); let l2 = hLook2(part);
  //
  let far = 1.0 + select(0.5, 0.8, part <= 2u) * hss(0.35, 1.0, fp); hFar = hss(0.35, 1.0, fp);
  hG = xd(fr, G) * l1.y * k * far;
  let k1 = min(k, 1.5);
  hHt = (A.z - 0.5) * ${f(HMAX * 2)}; hCav = sat(A.w * l1.z * k1); hWear = sat(B.x * l1.w * k1); hGrime = sat(B.y * l2.x * k1); hOpen = sat(B.z * k1);
  hK = min(k, 1.0); hPart = part;
}
fn hTilt(n: vec3f, s: f32) -> vec3f { let g = (hG - n * dot(hG, n)) * s; let l = length(g); return normalize(n - g * min(1.0, 1.6 / max(l, 1e-4))); }

//
fn hFacing(n0: vec3f, n1: vec3f, w: vec3f) -> f32 {
  var L = vec3f(0.25, 1.0, 0.2);
  if (u.res.w > 0.5) { L = normalize(u.L[0].p.xyz - w) + vec3f(0, 0.6, 0); }
  L = normalize(L + 1e-5);
  let t = L - n0 * dot(L, n0); let tl = length(t);
  return dot(n1 - n0, t / max(tl, 0.25));
}
fn hMat(s0: S, i: VO, n0: vec3f) -> S {
  var s = s0; if (hK <= 0.0) { return s; }
  let p = hPart; let cav = hCav; let wear = hWear; let gr = hGrime;
  hFace = clamp(hFacing(hN0, n0, i.w), -0.5, 0.5);
  s.ao *= 1.0 - select(0.6, 0.3, p <= 2u) * cav;
  if (p == 1u) {
    let inv = 1.0 / max(u.k6.x, 0.05);
    //
    let keep = 1.0 - sat((s.rough - 0.5) * 2.0);
    s.f0 = mix(s.f0, max(s.f0, vec3f(0.15, 0.13, 0.11) * inv), wear * 0.5 * keep);
    s.alb = mix(s.alb, max(s.alb, vec3f(0.07, 0.058, 0.048) * inv), wear * 0.45 * keep) * (1.0 - 0.25 * gr);
    s.metal = mix(s.metal, max(s.metal, 0.7), wear * 0.6 * keep);
    s.f0 *= 1.0 - 0.2 * gr;
    //
    let pool = sat(-hHt * 2.0) * hK * (1.0 - gr * 0.5);
    s.coat = s.coat * (1.0 + 0.3 * pool - 0.15 * wear); s.wet = sat(s.wet + 0.15 * pool * step(0.05, s.wet));
  } else if (p == 2u) {
    s.alb *= (1.1 + 0.6 * wear + 0.2 * hOpen) * (1.0 - 0.35 * gr);
    s.f0 = s.f0 * (1.0 + 0.8 * wear + 0.3 * hOpen) * (1.0 - 0.4 * gr); s.metal = max(s.metal, wear * 0.4);
    s.rough = mix(s.rough, 0.8, gr * 0.5);
  } else if (p == 3u) {
    let bare = vec3f(0.2, 0.185, 0.17) * u.k6.x;
    s.f0 = mix(s.f0, max(s.f0, bare), wear * 0.8); s.metal = mix(s.metal, 1.0, wear * 0.8); s.rough = mix(s.rough, 0.36, wear * 0.7);
    s.ao = mix(s.ao, max(s.ao, 1.0), wear * 0.6);
    s.f0 *= 1.0 - 0.4 * gr; s.alb *= 1.0 - 0.4 * gr;
  } else if (p == 9u || p == 15u) {
    //
    s.alb *= mix(vec3f(1.05), vec3f(1.65, 1.55, 1.4), wear) * mix(1.0, 0.3, gr * gr * 0.6 + gr * 0.4);
    s.alb *= 1.0 - 0.35 * cav;
    s.rough = clamp(s.rough - 0.12 * wear + 0.3 * gr, 0.2, 0.95); s.coat = s.coat * (1.0 - gr) + 0.15 * wear;
  } else if (p >= 16u) {
    let lift = select(0.0, hK, p == 16u);
    s.alb *= (1.0 + 0.35 * lift + 0.9 * hOpen + 0.7 * wear) * (1.0 - 0.45 * gr) * (1.0 - 0.3 * cav);
    s.alb = mix(s.alb, s.alb * vec3f(1.25, 1.0, 0.8), wear * 0.6);
    s.f0 *= (1.0 + 0.3 * lift + 0.6 * hOpen) * (1.0 - 0.4 * cav); s.rough = mix(s.rough, 0.8, gr * 0.5);
  } else if (p >= 10u) {
    s.f0 = s.f0 * (1.0 + 0.4 * wear) * (1.0 - 0.5 * gr); s.alb *= 1.0 - 0.4 * gr;
    s.rough = clamp(s.rough - 0.06 * wear + 0.15 * gr, 0.15, 1.0); s.metal *= 1.0 - 0.4 * gr;
    s.ao *= 1.0 - 0.3 * gr;
  } else {
    //
    let steel = p == 6u || p == 7u;
    if (steel) { s.f0 = mix(s.f0 * (1.0 + 0.2 * wear), s.f0 * vec3f(0.25, 0.2, 0.16), gr * 0.85); s.rough = clamp(s.rough + 0.25 * gr - 0.05 * wear, 0.1, 1.0); }
    else { s.f0 = mix(s.f0, max(s.f0, vec3f(0.2, 0.18, 0.16) * u.k6.y), wear * 0.5) * (1.0 - 0.5 * gr); s.metal = mix(s.metal, 0.85, wear * 0.5) * (1.0 - 0.5 * gr);
      s.alb *= (1.0 - 0.5 * gr) * (1.0 + 0.3 * hOpen); s.rough = clamp(s.rough - 0.1 * wear + 0.2 * gr, 0.2, 1.0); }
  }
  return s;
}
//
fn hPost(c: vec3f) -> vec3f {
  if (hK <= 0.0) { return c; }
  let p = hPart; var k = 1.0;
  if (p == 1u) { k = exp2(hFace * (3.0 + 2.4 * hFar)) * (1.0 + 0.3 * hWear - 0.18 * hGrime) * (1.0 - 0.15 * hCav); }
  else if (p == 2u) { k = exp2(hFace * 2.2) * (1.02 + 0.2 * hWear - 0.15 * hGrime); }
  else if (p == 9u || p == 15u) { k = exp2(hFace * 1.2) * (1.0 - 0.3 * hGrime * hGrime); }
  else if (p >= 16u) { k = exp2(hFace * 1.5) * select(1.0, 1.15, p == 16u); }
  else { k = exp2(hFace * 1.6) * (1.0 - 0.2 * hCav); }
  return c * mix(1.0, clamp(k, 0.45, 2.4), hK);
}
fn hClay(i: VO, n: vec3f, v: vec3f) -> vec3f {
  let side = normalize(cross(vec3f(0, 1, 0), v) + vec3f(1e-4, 0, 0)); let up = cross(v, side);
  let L = normalize(v * 0.35 - side * 0.7 + up * 0.7);
  let d = max(dot(n, L), 0.0); let fill = 0.5 + 0.5 * dot(n, normalize(up + side * 0.5));
  let ao = 1.0 - 0.8 * hCav;
  let sp = pow(max(dot(n, normalize(L + v)), 0.0), 24.0) * 0.08;
  let rake = 1.0 + clamp(dot(n - hN0, normalize(up - side * 0.8)) * 1.5, -0.5, 0.6);
  return vec3f(((0.55 * d + 0.14 * fill + 0.08) * rake) * ao + sp * ao);
}
`;

export function patch(src, zones, B) {
  let s = src;
  const rep = (a, b) => {
    if (!s.includes(a)) throw new Error('lodfood hard: shader anchor missing: ' + a);
    s = s.replace(a, () => b);
  };
  const opt = (a, b) => {
    if (s.includes(a)) s = s.split(a).join(b);
  };
  const vsRe = /@vertex fn vs\(@builtin\(vertex_index\) i: u32\) -> VO \{([\s\S]*?)\n\}/;
  const preRe =
    /@vertex fn vpre\(@builtin\(vertex_index\) i: u32\) -> @builtin\(position\) @invariant vec4f \{([^\n]*)\}/;
  const mv = vsRe.exec(s),
    mp = preRe.exec(s);
  if (!mv || !mp || !/@location\(7\) t: vec3f \};/.test(s) || /@location\((8|9|10)\)/.test(s))
    throw new Error('lodfood hard: unknown vertex layout');
  rep(
    '@location(7) t: vec3f };',
    '@location(7) t: vec3f, @location(8) hx: vec4f, @location(9) hu: vec3f, @location(10) hv: vec3f };',
  );
  s = s.replace(
    vsRe,
    (_, body) => `fn hVs0(i: u32) -> VO {${body}\n}
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  if (i < H_DENSE) { return hVs0(i); }
  let h = hVert(i); var o: VO; let w = xf(h.fr, h.p);
  o.pos = u.vp * vec4f(w, 1); o.w = xf(h.fr, h.b); o.n = normalize(xd(h.fr, hMixV(h.c, 1u).xyz) + 1e-9); o.t = normalize(xd(h.fr, vec3f(0, 0, 1)) + 1e-9);
  o.l = h.b; o.uv = hMixV(h.c, 2u).xy; o.c = hMixV(h.c, 3u); o.q = hMixV(h.c, 4u); o.m = u32(V[h.P.a * 5u + 2u].w + 0.5);
  o.hx = vec4f(h.uv, h.lvl, f32(1u + (h.P.tile | (h.P.part << 6u) | (h.fr << 11u)))); o.hu = hMixX(h.c, 2u).xyz; o.hv = hMixX(h.c, 3u).xyz;
  return o;
}`,
  );
  s = s.replace(
    preRe,
    (_, body) => `
fn hPre0(i: u32) -> vec4f {${body}}
@vertex fn vpre(@builtin(vertex_index) i: u32) -> @builtin(position) @invariant vec4f {
  if (i < H_DENSE) { return hPre0(i); }
  let h = hVert(i); let w = xf(h.fr, h.p); return u.vp * vec4f(w, 1);
}
`,
  );
  opt(
    's.n = st_tilt(n0, g, u.k15.z*u.k19.y*(0.6+0.4*det));',
    's.n = st_tilt(n0, g, u.k15.z*u.k19.y*(0.6+0.4*det)*(1.0-0.4*hK));',
  );
  opt('s.cn = st_tilt(n0, og, u.k15.z*u.k19.y);', 's.cn = st_tilt(n0, og, u.k15.z*u.k19.y*(1.0-0.5*hK));');
  opt('-g, 0.6*u.k19.y);', '-g, 0.6*u.k19.y*(1.0-0.7*hK));');
  opt('grad3(P*12.0, 0)+grad3(P*50.0,1)*0.5+', '(grad3(P*12.0, 0)+grad3(P*50.0,1)*0.5)*(1.0-0.6*hK)+');
  opt(
    'let work = ss(0.9, 0.3, length(q - vec2f(0, 0.4)));',
    'let work = ss(0.9, 0.3, length(q - vec2f(0, 0.4))); let hg0 = hg * (1.0 - 0.8*hK);',
  );
  if (s.includes('let hg0')) s = s.replace(/hg\.x/g, 'hg0.x').replace(/hg\.y/g, 'hg0.y');
  opt(
    's.n = bumpN(n0, grad3(vec3f(P.x*150.0, P.y*150.0, P.z*15.0),0), 0.15);',
    's.n = bumpN(n0, grad3(vec3f(P.x*150.0, P.y*150.0, P.z*15.0),0), 0.15*(1.0-0.7*hK));',
  );
  opt('0.3*(1-worn*0.7));', '0.3*(1-worn*0.7)*(1.0-0.6*hK));');
  opt('s.n = bumpN(n0, grad3(P*40.0,1), 0.3); }', 's.n = bumpN(n0, grad3(P*40.0,1), 0.3*(1.0-0.6*hK)); }');
  const m = /var s = ([^;]*material\(i, n0, v, fw\)[^;]*);/.exec(s);
  if (!m) throw new Error('lodfood hard: no material call');
  s = s.replace(
    m[0],
    () => `hFetch(i); hN0 = n0;
  let hFlags = u32(HF[0].w);
  if (hFlags != 0u && i.hx.w > 0.5) { let hn = hTilt(n0, 1.0); var hc = hClay(i, hn, v);
    if ((hFlags & 1u) != 0u) { hc = lodColor(u32(i.hx.z + 0.5)) * (0.25 + hc * 1.1); }
    return vec4f(hc * HF[1].y, 1);
}
  if (hK > 0.0) { n0 = hTilt(n0, 1.0); }
  var s = hMat(${m[1]}, i, n0);
`,
  );
  opt('shadowAt(i32(L.I.w)-1, i.w, n0, j, L.x.w)', 'shadowAt(i32(L.I.w)-1, i.w, select(n0, hN0, hK > 0.0), j, L.x.w)');
  const fi = s.indexOf('@fragment fn fs('),
    ri = s.lastIndexOf('return vec4f(col, 1);');
  if (fi >= 0 && ri > fi) s = s.slice(0, ri) + 'col = hPost(col);\n  ' + s.slice(ri);
  const dl = '// diffuse with wrap for scattering';
  opt(
    dl,
    `if (hCav > 0.0 && hPart > 2u) { let ap = 1.0 - hCav; sh *= sat(abs(ndl) + 2.0 * ap * ap - 1.0 + 0.35); }\n    ${dl}`,
  );
  return s + '\n' + common(zones, B) + shadeFns;
}
