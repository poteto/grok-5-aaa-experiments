import { f, v2 } from '../engine/util.js';
import { readTexture } from '../engine/host/gpu.js';
import { EXT, FARX, CORE_C, CORE_S, NEAR_S } from './data.js';

export function f16(src) {
  if (typeof Float16Array !== 'undefined') return new Uint16Array(new Float16Array(src).buffer);
  const out = new Uint16Array(src.length),
    a = new Float32Array(1),
    u = new Uint32Array(a.buffer);
  for (let i = 0; i < src.length; i++) {
    a[0] = src[i];
    const x = u[0],
      s = (x >>> 16) & 0x8000,
      e = ((x >>> 23) & 0xff) - 112,
      m = x & 0x7fffff;
    out[i] = e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | (m >>> 13);
  }
  return out;
}
const put = (g, t, data, bpp, layer = 0) =>
  g.d.queue.writeTexture({ texture: t.t, origin: [0, 0, layer] }, data, { bytesPerRow: t.w * bpp }, [t.w, t.h, 1]);
const u8 = (n, ch, sc = [1, 1, 1, 1]) => {
  const N = n * n,
    o = new Uint8Array(N * 4),
    q = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
  ch.forEach((A, c) => {
    const s = sc[c];
    if (typeof A === 'number') {
      const b = q(A * s);
      for (let k = 0; k < N; k++) o[k * 4 + c] = b;
    } else
      for (let k = 0, i = c; k < N; k++, i += 4) {
        const v = A[k] * s;
        o[i] = v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0;
      }
  });
  return o;
};
const f4 = (n, ch) => {
  const N = n * n,
    o = new Float32Array(N * 4);
  ch.forEach((A, c) => {
    if (typeof A === 'number') {
      if (A !== 0 || 1 / A < 0) for (let k = 0; k < N; k++) o[k * 4 + c] = A;
    } else for (let k = 0, i = c; k < N; k++, i += 4) o[i] = A[k];
  });
  return f16(o);
};

const mipCode = (fmt, arr) =>
  arr
    ? `@in texA src; @out texA dst: ${fmt}; @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { let d = textureDimensions(dst); if (id.x >= d.x || id.y >= d.y) { return; } let p = vec2i(id.xy) * 2;
 textureStore(dst, id.xy, id.z, 0.25 * (textureLoad(src, p, id.z, 0) + textureLoad(src, p + vec2i(1, 0), id.z, 0) + textureLoad(src, p + vec2i(0, 1), id.z, 0) + textureLoad(src, p + vec2i(1, 1), id.z, 0))); }`
    : `@in tex src; @out tex dst: ${fmt}; @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { let d = textureDimensions(dst); if (id.x >= d.x || id.y >= d.y) { return; } let p = vec2i(id.xy) * 2;
 textureStore(dst, id.xy, 0.25 * (textureLoad(src, p, 0) + textureLoad(src, p + vec2i(1, 0), 0) + textureLoad(src, p + vec2i(0, 1), 0) + textureLoad(src, p + vec2i(1, 1), 0))); }`;

async function makeMipper(g) {
  const P = {};
  await Promise.all(
    [
      ['r32float', 0],
      ['rgba8unorm', 1],
      ['rgba16float', 1],
      ['rgba16float', 0],
    ].map(async ([fmt, a]) => {
      P[fmt + a] = await g.compute('world/mip', mipCode(fmt, a));
    }),
  );
  return (t) =>
    g.run((e) => {
      const c = e.beginComputePass(),
        p = P[t.format + (t.layers > 1 ? 1 : 0)];
      c.setPipeline(p.pipe);
      for (let m = 1; m < t.mips; m++) {
        c.setBindGroup(0, p.bind({ src: t.mip(m - 1), dst: t.mip(m) }));
        const s = Math.ceil(Math.max(1, t.w >> m) / 8);
        c.dispatchWorkgroups(s, s, t.layers);
      }
      c.end();
    });
}

export function consts(W) {
  return `
const w_MAIN = ${f(EXT)}; const w_FAR = ${f(FARX)}; const w_CORE = ${f(CORE_S)}; const w_NEAR = ${f(NEAR_S)};
const w_CC = ${v2(CORE_C)}; const w_NC = ${v2(W._.gN ? [W._.gN.cx, W._.gN.cz] : [0, 0])};
fn w_uv(p: vec2f, c: vec2f, s: f32) -> vec2f { return (p - c) / s + 0.5; }
fn w_ew(uv: vec2f) -> f32 { let e = abs(uv - 0.5) * 2.0; return 1.0 - smoothstep(0.85, 0.98, max(e.x, e.y)); }
`;
}
export const heights = (nm, tn) =>
  `
@in tex w_hF; @in tex w_hM; @in tex w_hC; @in tex ${tn};
fn ${nm}Coarse(xz: vec2f, fp: f32) -> f32 {
  let un = w_uv(xz, w_NC, w_NEAR); let wn = w_ew(un);
  if (wn >= 1.0 && fp < 2.0) {
    return textureSampleLevel(w_hN, sLin, un, clamp(log2(max(fp, 0.01) / 0.4375), 0.0, 6.0)).x;
  }
  let uc = w_uv(xz, w_CC, w_CORE); let wc = w_ew(uc); var h = 0.0;
  let lc = clamp(log2(max(fp, 0.01)), 0.0, 7.0);
  if (wc >= 1.0 && fp < 30.0) { h = textureSampleLevel(w_hC, sLin, uc, lc).x; } else {
    let um = xz / w_MAIN + 0.5; let wm = w_ew(um); let lm = clamp(log2(max(fp, 0.01) / 3.5), 0.0, 8.0);
    if (wm >= 1.0) { h = textureSampleLevel(w_hM, sLin, um, lm).x; } else {
      h = mix(textureSampleLevel(w_hF, sLin, xz / w_FAR + 0.5, clamp(lm - 3.5, 0.0, 6.0)).x, textureSampleLevel(w_hM, sLin, um, lm).x, wm);
    }
    if (wc > 0.0 && fp < 60.0) {
      h = mix(h, textureSampleLevel(w_hC, sLin, uc, lc).x, wc * (1.0 - smoothstep(30.0, 60.0, fp)));
    }
  }
  if (wn > 0.0 && fp < 4.0) {
    h = mix(h, textureSampleLevel(w_hN, sLin, un, clamp(log2(max(fp, 0.01) / 0.4375), 0.0, 6.0)).x, wn * (1.0 - smoothstep(2.0, 4.0, fp)));
  }
  return h;
}
fn ${nm}(xz: vec2f) -> f32 { return ${nm}Coarse(xz, 0.0); }
`.replaceAll('w_hN,', tn + ',');

export const chunk = (W) =>
  consts(W) +
  heights('worldHeight', 'w_hN') +
  POINT +
  (W._.top ? 'const w_TOPPED = true;\n' : 'const w_TOPPED = false;\n') +
  LAYERS;
export const TERR = heights('w_terr', 'w_tN');
const LAYERS = /* wgsl */ `
@in texA w_ly; @in texA w_lv; @in texA w_lm; @in tex w_oc;
struct WorldLayers {
  age: f32, lava: f32, lavaDist: f32, ash: f32, scoria: f32, oldFlow: f32, debris: f32, drain: f32, fracture: f32, snow: f32, open: f32, flowS: f32, flow: vec2f, extra0: vec4f, extra1: vec4f,
  sulfur: f32, lichen: f32, strata: f32, hardness: f32, erosion: f32, grain: f32, sediment: f32, cavity: f32, shelter: f32, lavaDepth: f32, shear: f32, lavaTemp: f32, lavaThick: f32 };
fn w_cov(sd: f32, fp: f32) -> f32 { return clamp(0.5 - sd / max(fp, 1.0), 0.0, 1.0); }
fn worldLava(xz: vec2f) -> vec4f {
  let uc = w_uv(xz, w_CC, w_CORE);
  if (max(abs(uc.x - 0.5), abs(uc.y - 0.5)) < 0.49) {
    let a = textureSampleLevel(w_lv, sLin, uc, 0, 0.0); return vec4f(a.x, a.y, a.z, w_cov(a.x, 1.0));
  }
  let um = xz / w_MAIN + 0.5; if (w_ew(um) <= 0.0) { return vec4f(1500.0, 0.0, 0.0, 0.0); }
  let a = textureSampleLevel(w_lm, sLin, um, 0, 0.0); return vec4f(a.x, a.y, a.z, 0.0);
}
fn worldOccluder(xz: vec2f, fp: f32) -> f32 {
  let h = worldHeightCoarse(xz, fp); let un = w_uv(xz, w_NC, w_NEAR);
  if (w_ew(un) > 0.0) {
    return max(h, textureSampleLevel(w_oc, sLin, un, clamp(log2(max(fp, 0.01) / 0.4375), 0.0, 6.0)).x);
  }
  return h;
}
fn worldLayersAt(xz: vec2f, fp: f32) -> WorldLayers {
  var o: WorldLayers; let um = xz / w_MAIN + 0.5; let wm = w_ew(um);
  let lm = clamp(log2(max(fp, 0.01) / 7.0), 0.0, 6.0);
  var soff = 0.0;
  o.lavaDist = 1500.0; o.age = 1.0;
  if (wm > 0.0) {
    let a = textureSampleLevel(w_ly, sLin, um, 0, lm); let b = textureSampleLevel(w_ly, sLin, um, 1, lm);
    let c = textureSampleLevel(w_ly, sLin, um, 2, lm); let d = textureSampleLevel(w_ly, sLin, um, 3, lm);
    o.age = a.x; o.scoria = a.y; o.oldFlow = a.z; o.debris = a.w; o.drain = b.x; o.ash = b.y; o.fracture = b.z;
    o.snow = b.w;
    o.sulfur = c.x; o.lichen = c.y; o.hardness = c.z; o.erosion = c.w; o.grain = d.x; o.sediment = d.y; o.shelter = d.z;
    o.cavity = d.w * 2.0 - 1.0;
    let uc = w_uv(xz, w_CC, w_CORE); let m1 = textureSampleLevel(w_lm, sLin, um, 1, 0.0); soff = m1.z;
    o.lavaThick = m1.w;
    if (max(abs(uc.x - 0.5), abs(uc.y - 0.5)) < 0.49) {
      let lc = clamp(log2(max(fp, 0.01) / 2.0), 0.0, 6.0);
      let l0 = textureSampleLevel(w_lv, sLin, uc, 0, lc); o.lavaDist = l0.x; o.open = l0.y; o.flowS = l0.z;
      o.lavaDepth = l0.w; o.lava = w_cov(l0.x, fp);
      if (l0.x < 200.0 || o.oldFlow > 0.0) {
        let l1 = textureSampleLevel(w_lv, sLin, uc, 1, lc); o.flow = l1.xy; o.shear = l1.z; o.lavaTemp = l1.w;
      }
    } else {
    let l0 = textureSampleLevel(w_lm, sLin, um, 0, 0.0); o.lavaDist = l0.x; o.open = l0.y; o.flowS = l0.z;
    o.flow = m1.xy;
    }
  }
  let h = worldHeightCoarse(xz, max(fp, 2.0));
  o.strata = h + soff;
  if (wm < 1.0) {
    let uf = xz / w_FAR + 0.5; let q = textureSampleLevel(w_ly, sLin, uf, 4, clamp(lm - 2.5, 0.0, 6.0));
    o.age = mix(1.0, o.age, wm); o.drain = mix(q.x, o.drain, wm); o.debris = mix(q.y, o.debris, wm);
    o.snow = mix(q.z, o.snow, wm);
    o.hardness = mix(0.5, o.hardness, wm); o.erosion = mix(0.4, o.erosion, wm); o.grain = mix(0.4, o.grain, wm);
    o.shelter = mix(0.4, o.shelter, wm); o.cavity = mix(q.w * 2.0 - 1.0, o.cavity, wm);
    o.scoria *= wm; o.oldFlow *= wm; o.ash *= wm; o.fracture *= wm; o.sulfur *= wm; o.lichen *= wm; o.sediment *= wm;
    o.lavaThick *= wm;
  }
  o.extra0 = vec4f(o.hardness, o.erosion, o.grain, o.sediment);
  o.extra1 = vec4f(o.strata, o.cavity, o.shear, o.lavaDepth);
  return o;
}
fn worldLayers(xz: vec2f) -> WorldLayers { return worldLayersAt(xz, 0.0); }`;

export const POINT = /* wgsl */ `
fn worldPoint(p: vec3f, n: vec3f, fp: f32, attrs: vec4f) -> SurfacePoint {
  var s = surfacePoint(p, n, select(4.0, 5.0, attrs.w > 0.5), SURFACE_ROCK);
  let um = p.xz / w_MAIN + 0.5; let g = worldHeight(p.xz); let up = max(p.y - g, 0.0);
  s.fp = fp; s.attrs = attrs;
  s.occ = select(mix(0.6, 1.0, smoothstep(0.0, select(1.2, 6.0, attrs.w > 0.5), up)), 1.0, w_TOPPED && attrs.w > 0.5);
  s.snow = textureSampleLevel(w_ly, sLin, um, 1, 1.0).w * smoothstep(0.35, 0.8, n.y);
  s.lavaDist = length(vec2f(max(worldLava(p.xz).x, 0.0), up));
  return s;
}
`;

export const REFINE = (src) => /* wgsl */ `
@in tex w_src; @in texA w_ly; @in texA w_lv; @in uniform w_U: array<vec4f, 3>; @out tex w_o: r32float;
fn w_ld(p: vec2i) -> f32 { return textureLoad(w_src, clamp(p, vec2i(0), vec2i(i32(w_U[0].w) - 1)), 0).x; }
fn w_cub(q: vec2f) -> f32 {
  let i = vec2i(floor(q)); let t = fract(q); let w0 = t * (-0.5 + t * (1.0 - 0.5 * t));
  let w1 = 1.0 + t * t * (-2.5 + 1.5 * t); let w2 = t * (0.5 + t * (2.0 - 1.5 * t)); let w3 = t * t * (-0.5 + 0.5 * t);
  var r = vec4f(0);
  for (var k = 0; k < 4; k++) {
    let y = i.y + k - 1;
    r[k] = w_ld(vec2i(i.x - 1, y)) * w0.x + w_ld(vec2i(i.x, y)) * w1.x + w_ld(vec2i(i.x + 1, y)) * w2.x + w_ld(vec2i(i.x + 2, y)) * w3.x;
  }
  return dot(r, vec4f(w0.y, w1.y, w2.y, w3.y)); }
fn w_ridge(p0: vec2f) -> f32 {
  var p = p0; var a = 1.0; var s = 0.0;
  for (var k = 0; k < 4; k++) {
    s += a * (0.22 - abs(gnoise(p, 0))); p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p + 5.1; a *= 0.5;
  }
  return s;
}

fn w_blocks(p: vec2f) -> f32 { let i = vec2i(floor(p)); let fr = fract(p); var md = 9.0; var m2 = 9.0; var hgt = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let o = vec2i(x, y); let c = i + o; let r = vec2f(o) + h22(c) * 0.9 + 0.05 - fr; let d = dot(r, r);
    if (d < md) {
      m2 = md; md = d; let tl = h22(c + 31) * 2.0 - 1.0; hgt = (h21(c + 7) - 0.5) + dot(tl, r) * 0.7;
    } else if (d < m2) { m2 = d; }
    }
    }
  return hgt - 0.35 * (1.0 - smoothstep(0.0, 0.25, m2 - md)); }
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let N = w_U[1].x; let uv = (vec2f(id.xy) + 0.5) / N; let p = (uv - 0.5) * w_U[0].z + w_U[0].xy; let sn = w_U[0].w;
  let amp = w_U[1].y; let sc = w_U[1].z;
  let q = uv * sn - 0.5; var h = w_cub(q);
  let qi = vec2i(q);
  let gr = vec2f(w_ld(qi + vec2i(2, 0)) - w_ld(qi - vec2i(2, 0)), w_ld(qi + vec2i(0, 2)) - w_ld(qi - vec2i(0, 2))) / (4.0 * w_U[0].z / sn);
  let sl = length(gr);
  let um = p / w_MAIN + 0.5; let wq = p + vec2f(fbm(p / 18.0, 2), fbm(p / 18.0 + 7.0, 2)) * 10.0;
  let a = textureSampleLevel(w_ly, sLin, wq / w_MAIN + 0.5, 0, 0.0); let b = textureSampleLevel(w_ly, sLin, um, 1, 0.0);
  let uc = w_uv(p, w_CC, w_CORE); var sd = 500.0;
  if (max(abs(uc.x - 0.5), abs(uc.y - 0.5)) < 0.49) { let l = textureSampleLevel(w_lv, sLin, uc, 0, 0.0); sd = l.x; }
  let fresh = a.z * (1.0 - smoothstep(0.1, 0.7, a.x)); let old = a.z - fresh;
  let rock = sat(1.0 - max(a.y, a.z)) * (1.0 - a.w * 0.7);
  let steep = smoothstep(0.35, 1.1, sl); let clump = smoothstep(-0.25, 0.3, fbm(p / (60.0 * sc), 3));
  let wp = p + vec2f(gnoise(p / (9.0 * sc), 0), gnoise(p / (9.0 * sc) + 3.3, 0)) * sc;
  var d = 0.0;
  if (sc < 0.8) {
    d += rock * (w_blocks(wp / (7.0 * sc)) * (0.3 + 0.7 * steep) * (0.5 + 0.7 * clump) + w_ridge(wp / (16.0 * sc)) * (0.2 + 0.6 * steep) * (0.4 + 0.6 * clump) + fbm(p / (7.0 * sc), 3) * 0.5);
  } else {
    d += rock * (w_blocks(wp / (9.0 * sc)) * (0.1 + 1.0 * steep) * (0.2 + 0.6 * clump) * (0.4 + steep) + w_ridge(p / (22.0 * sc)) * (0.3 + 1.4 * steep));
  }

  let heap = smoothstep(0.0, 0.35, fbm(p / (110.0 * sc) + 9.0, 3));
  d += fresh * (0.25 + 1.1 * heap) * (fbm(wp / (11.0 * sc), 3) * 1.6 + w_blocks(wp / (6.0 * sc)) * 0.7);
  d += old * (fbm(wp / (24.0 * sc) + 4.0, 3) * 1.6 * (0.2 + 0.9 * heap));
  d += a.y * fbm(p / (12.0 * sc), 3) * 0.5;
  d += a.w * (1.0 - a.z) * (max(w_blocks(wp / (5.0 * sc)), -0.1) * 0.5 * clump * clump + fbm(p / (9.0 * sc), 3) * 0.8);
  d *= (1.0 - 0.6 * smoothstep(0.4, 0.9, b.y)) * (1.0 - 0.4 * smoothstep(0.4, 0.8, b.w));
  let lev = (1.0 - smoothstep(0.0, 10.0, sd)) * smoothstep(-0.5, 1.5, sd) * clump;
  d = d * amp * sc * w_ew(uv) * smoothstep(0.0, 6.0, sd) + lev * 0.4 * abs(fbm(p / 7.0, 2) * 3.0) * w_ew(uv);

  d *= mix(1.0, 0.0, 1.0 - smoothstep(w_U[2].z * 0.7, w_U[2].z + 0.01, length(p - w_U[2].xy + vec2f(5.0, 2.0))));
  textureStore(w_o, id.xy, vec4f(h + d));
}`;

export const NRM = `@in tex w_src; @in uniform w_U: vec4f; @out tex w_o: rgba16float;
fn w_g(p: vec2i) -> f32 { return textureLoad(w_src, clamp(p, vec2i(0), vec2i(i32(w_U.w) - 1)), 0).x; }
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let ip = vec2i(id.xy); let tc = w_U.z / w_U.w; let uv = (vec2f(id.xy) + 0.5) / w_U.w; let h = w_g(ip);
  let n = normalize(vec3f(w_g(ip - vec2i(1, 0)) - w_g(ip + vec2i(1, 0)), 2.0 * tc, w_g(ip - vec2i(0, 1)) - w_g(ip + vec2i(0, 1))));

  let r2 = max(60.0, tc * 8.0);
  let c0 = (h - textureSampleLevel(w_src, sLin, uv, clamp(log2(max(4.0, tc * 3.0) / tc), 1.0, 6.0)).x) / max(1.2, tc);
  let c1 = (h - textureSampleLevel(w_src, sLin, uv, clamp(log2(12.0 / tc), 0.0, 6.0)).x) / 3.5;
  let c2 = h - textureSampleLevel(w_src, sLin, uv, clamp(log2(r2 / tc), 0.0, 6.5)).x;
  var occ = 1.0 + c1 * 0.3 * (1.0 - smoothstep(4.0, 12.0, tc)) + c2 / max(20.0, tc * 1.5) * 0.22 + c0 * 0.1;
  if (tc > 20.0) { occ = clamp(1.0 + c2 / 120.0, 0.5, 1.0); }
  textureStore(w_o, ip, vec4f(n.x, n.z, select(c2, h - textureSampleLevel(w_src, sLin, uv, 3.0).x, tc > 20.0), clamp(occ, 0.35, 1.0)));
}`;
export async function buildMaps(E, W, opts = {}) {
  const g = E.g,
    mips = await makeMipper(g),
    D = W._,
    Ly = W.layers,
    dev = g.d,
    all = [];
  const tex = (n, fmt, o = {}) => {
    const t = g.tex(n, n, fmt, o);
    all.push(t);
    return t;
  };
  const htex = (A, n, m = 9) => {
    const t = tex(n, 'r32float', { mips: m });
    put(g, t, A, 4);
    mips(t);
    return t;
  };
  const hM = htex(D.rawM, 2048),
    hF = htex(D.gF.data, 1024, 7);
  const ly = tex(1024, 'rgba8unorm', { mips: 7, layers: 5 });
  const cav = Ly.cavity.map((v) => v * 0.5 + 0.5);
  [
    [Ly.age, Ly.scoria, Ly.oldFlow, Ly.debris],
    [Ly.drain, Ly.ash, Ly.fracture, Ly.snow],
    [Ly.sulfur, Ly.lichen, Ly.hardness, Ly.erosion],
    [Ly.grain, Ly.sediment, Ly.shelter, cav],
  ].forEach((c, i) => put(g, ly, u8(1024, c), 4, i));
  {
    const F = D.far,
      H = F.h,
      o = [0, 1, 2, 3].map(() => new Float32Array(1 << 20));
    const [o0, o1, o2, o3] = o,
      Dr = F.drain,
      Db = F.debris,
      Ic = F.ice;
    for (let j = 0; j < 1024; j++) {
      const r = j * 1024,
        rm = (j > 0 ? j - 1 : 0) * 1024,
        rp = (j < 1023 ? j + 1 : 1023) * 1024,
        rm6 = Math.max(0, j - 6) * 1024,
        rp6 = Math.min(1023, j + 6) * 1024;
      for (let i = 0; i < 1024; i++) {
        const k = r + i,
          q = (j >> 1) * 512 + (i >> 1),
          y = H[k];
        const gx = (H[r + (i < 1023 ? i + 1 : 1023)] - H[r + (i > 0 ? i - 1 : 0)]) / 80,
          gz = (H[rp + i] - H[rm + i]) / 80,
          sl = Math.hypot(gx, gz);
        let m = 0;
        m += H[r + (i < 1018 ? i + 6 : 1023)] / 4;
        m += H[r + (i > 6 ? i - 6 : 0)] / 4;
        m += H[rp6 + i] / 4;
        m += H[rm6 + i] / 4;
        const c = Math.max(-1, Math.min(1, (y - m) / 120));
        o0[k] = Dr[q];
        o1[k] = Db[q];
        o2[k] = Math.max(
          Ic[q] * 0.9,
          Math.min(1, Math.max(0, 0.38 + (y - 300) / 2200 - c * 0.3 - Math.max(0, sl - 0.6) * 1.3)),
        );
        o3[k] = c * 0.5 + 0.5;
      }
    }
    put(g, ly, u8(1024, o), 4, 4);
  }
  mips(ly);
  const C = W.core.layers,
    lv = tex(1024, 'rgba16float', { mips: 7, layers: 2 });
  put(g, lv, f4(1024, [C.lavaDist, C.open, C.flowS, C.lavaDepth]), 8, 0);
  put(g, lv, f4(1024, [C.flowX, C.flowZ, C.shear, C.lavaTemp]), 8, 1);
  mips(lv);
  const half = (A) => {
    const o = new Float32Array(512 * 512);
    for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) o[j * 512 + i] = A[2 * j * 1024 + 2 * i];
    return o;
  };
  const lm = tex(512, 'rgba16float', { layers: 2 });
  put(g, lm, f4(512, [half(Ly.lavaDist), half(Ly.open), half(Ly.flowS), 0]), 8, 0);
  put(g, lm, f4(512, [half(Ly.flowX), half(Ly.flowZ), half(D.strataOff), half(Ly.lavaThick)]), 8, 1);
  Object.assign(g.named, { w_hM: hM, w_hF: hF, w_ly: ly, w_lv: lv, w_lm: lm });
  const rf = await g.compute('world/refine', consts(W) + '@in smp sLin;' + REFINE());
  const refine = (G, N, amp, sc, calm) => {
    const src = g.tex(G.n, G.n, 'r32float');
    put(g, src, G.data, 4);
    const o = tex(N, 'r32float', { mips: 8 });
    const u = g.ubo(48);
    dev.queue.writeBuffer(u, 0, new Float32Array([G.cx, G.cz, G.size, G.n, N, amp, sc, 0, ...calm, 0, 0].slice(0, 12)));
    g.dispatch(rf, { w_src: src, w_U: u, w_o: o }, N / 8, N / 8);
    mips(o);
    src.destroy();
    u.destroy();
    return o;
  };
  const srcN = D.gN.data;
  const hC = refine(D.gC, 2048, opts.coreAmp ?? 0.8, 1, [0, 0, 0]),
    hN = refine(D.gN, 1024, opts.nearAmp ?? 0.6, 0.45, [W.perch.position[0], W.perch.position[2], 20]);
  const fineP = readTexture(dev, hN.t, 4).then((b) => new Float32Array(b.buffer));
  const fcP = readTexture(dev, hC.t, 4).then((b) => new Float32Array(b.buffer));
  fineP.catch(() => {});
  fcP.catch(() => {});
  let tN = null,
    pN = hN;
  if (D.top) {
    tN = hN;
    pN = htex(
      srcN.map((v, k) => v + D.top.data[k]),
      1024,
      8,
    );
    const mk = await g.compute(
      'world/top',
      `@in tex a0; @in tex a1; @out tex o: r32float; @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { textureStore(o, id.xy, max(textureLoad(a0, id.xy, 0), textureLoad(a1, id.xy, 0))); }`,
    );
    const c = tex(1024, 'r32float', { mips: 8 });
    g.dispatch(mk, { a0: hN, a1: pN, o: c }, 128, 128);
    mips(c);
    pN.destroy();
    all.splice(all.indexOf(pN), 1);
    pN = c;
  }
  const oc = htex(opts.occ, 1024, 7);
  const normal = async (H, G, N) => {
    const o = tex(N, 'rgba16float', { mips: 8 });
    const u = g.ubo(16);
    dev.queue.writeBuffer(u, 0, new Float32Array([G.cx, G.cz, G.size, N]));
    g.dispatch(nk, { w_src: H, w_U: u, w_o: o }, N / 8, N / 8);
    mips(o);
    u.destroy();
    return o;
  };
  const nk = await g.compute('world/normals', consts(W) + '@in smp sLin;' + NRM);
  const nF = await normal(hF, D.gF, 1024),
    nM = await normal(hM, D.gM, 2048),
    nC = await normal(hC, D.gC, 2048),
    nN = await normal(hN, D.gN, 1024);
  Object.assign(g.named, { w_hC: hC, w_hN: pN, w_oc: oc });
  return { nF, nM, nC, nN, g, mips, hM, hF, hC, hN: pN, tN, ly, lv, lm, oc, tex, all, f4, f16, u8, put, fineP, fcP };
}
