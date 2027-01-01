import { groundBedLook } from '../lod/rock/ground/index.js';

import { loadAsset } from '../engine/util.js';
import { unpack } from '../materials/codec.js';
import { worldJob } from '../fast/world/pool.js';
import { LAYERS } from '../materials/lib.js';
import * as LAVA from '../materials/lava.js';

export const LOOK = {
  crease: 42,
  alb: [0.082, 0.079, 0.078],
  ox: [0.096, 0.077, 0.072],
  sun: 0.72,
  aoMin: 0.62,
  aoMax: 1.25,
  bump: 0.95,
  vary: 0.9,
  tone: 1.0,
  rough: 0.86,
  spec: 0.028,
  bed: 1.0,
  cast: 0.9,
  bend: 0.5,
  rubK: 0.95,
  fine: 0.4,
  pit: 0.35,
  quiet: 0.7,
  massK: 0.72,
  quietK: 0.95,
  qfloor: 0.15,
  calm: 0.35,
};
const NAMES = ['face', 'clink', 'grit'];
const GAIN = { face: 1.0, clink: 0.9, grit: 1.1 };
let META = null;

export async function loadBasaltTex() {
  const url = new URL('./assets/basalt-tex.bin', import.meta.url).href;
  const res = await worldJob('basaltTex', [url], {
    prio: 1,
    local: async () => {
      const pack = unpack(await loadAsset(url));
      for (const n of NAMES) {
        const h = pack.planes[n + '.h'];
        let s = 0;
        for (let i = 0; i < h.length; i++) s += h[i];
        s /= h.length;
        const k = Math.min(1.6, 0.5 / Math.max(s, 1 - s, 0.2));
        for (let i = 0; i < h.length; i++) h[i] = Math.min(1, Math.max(0, 0.5 + (h[i] - s) * k));
        pack.meta[n].depth /= k;
      }
      return { pack, layers: NAMES, cav: { face: 0.8, clink: 0.45, grit: 0.6 } };
    },
  });
  META = res.pack.meta;
  return res;
}
const f = (x) => (+x).toFixed(4),
  v3 = (a) => `vec3f(${a.map(f).join(',')})`;

export const basaltCommon = (L = LOOK) => /* wgsl */ `
const B_FACE = ${LAYERS.length}; const B_CLINK = ${LAYERS.length + 1}; const B_GRIT = ${LAYERS.length + 2};
const B_S = array<vec4f, 3>(${NAMES.map((n) => `vec4f(${f(META[n].size)}, ${f(META[n].depth)}, ${f(GAIN[n])}, 0)`).join(',')});
@in texD b_sh; @in smpC b_cmp; @in uniform b_sv: mat4x4f;
fn b_sun(p: vec3f, n: vec3f, fp: f32) -> f32 {
  let c = (b_sv * vec4f(p + n * (0.04 + fp) + SUN * 0.04, 1)).xyz; let e = max(abs(c.x), abs(c.y));
  if (e > 1.0) { return 1.0; }
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5; let r = max(1.0, fp * 20.0) / 4096.0;
  let s = textureSampleCompareLevel(b_sh, b_cmp, uv + vec2f(r, r * 0.4), c.z) + textureSampleCompareLevel(b_sh, b_cmp, uv + vec2f(-r, -r * 0.4), c.z)
        + textureSampleCompareLevel(b_sh, b_cmp, uv + vec2f(-r * 0.4, r), c.z) + textureSampleCompareLevel(b_sh, b_cmp, uv + vec2f(r * 0.4, -r), c.z);
  return mix(s * 0.25, 1.0, smoothstep(0.93, 1.0, e));
}
fn b_frame(p: vec3f, n: vec3f, v: vec3f, fp: f32) {
  m_f.p = p; m_f.n = n; m_f.v = v; m_f.fp = fp; m_f.lodf = log2(max(fp, 0.0025) * 1024.0);
  var rt = cross(v, n); rt = select(vec3f(1, 0, 0), normalize(rt), dot(rt, rt) > 1e-6);
  m_f.dx = rt * fp; m_f.dy = cross(n, rt) * fp / max(abs(dot(n, v)), 0.25);
}

fn sc_mat(id: i32, a0: i32, a1: i32, w1: f32, par: f32) -> MTx {
  let k = 0.600; let f0 = m_f; m_f.p = f0.p / k; m_f.fp = f0.fp / k * 0.850; m_f.dx = f0.dx / k; m_f.dy = f0.dy / k;
  let o = m_mat(id, a0, a1, w1, par); m_f = f0; return o;
}
fn b_dec(u: MUV, s: vec4f, k: f32) -> MTx {
  let g = m_unrot(u.r, s.xy * 4.0 - 2.0) * k;
  return MTx(m_axU(u.ax) * g.x + m_axV(u.ax) * g.y, s.z - 0.5, s.w * 2.0, 1.0);
}
fn b_tap(lay: i32, ax: i32, size: f32, off: vec2f, k: f32) -> MTx {
  let u = m_mk(lay, ax, m_pj(ax, m_f.p), vec2f(0), size, vec2f(1, 0), off);
  return b_dec(u, m_raw(u), k * B_S[lay - B_FACE].z);
}
fn b_cuv(lay: i32, ax: i32, c: vec2f, R: f32, size: f32, seed: f32) -> MUV {
  let h = m_hs(c, seed + f32(lay * 17 + ax * 101)); let a = h.z * 6.2831853;
  return m_mk(lay, ax, m_pj(ax, m_f.p), m_cellCentre(c, R), size, vec2f(cos(a), sin(a)), h.xy);
}

fn b_deep(lay: i32, ax: i32, size: f32, seed: f32, k: f32, shd: f32) -> MTx {
  let S = B_S[lay - B_FACE]; let R = size * 0.62; let C = m_cell(m_pj(ax, m_f.p), R);
  let ua = b_cuv(lay, ax, C.a, R, size, seed); let sa = m_raw(ua);
  var o = b_dec(ua, sa, k * S.z);
  if (C.w > 0.0) {
    let ub = b_cuv(lay, ax, C.b, R, size, seed); let sb = m_raw(ub);
    o = m_mix(o, b_dec(ub, sb, k * S.z), m_hb(C.w, sa.z, sb.z, 0.25));
  }
  let ns = dot(m_f.n, SUN);
  if (shd > 0.0 && ns > 0.0) {
    let lod = max(log2(max(m_f.fp * 1024.0 / size, 1e-3)), 0.0) + 1.0;
    let ts = m_rot(ua.r, m_pj(ax, SUN - m_f.n * ns)) / max(ns, 0.25) * S.y;
    var oc = 0.0; var st = 0.1;
    for (var i = 0; i < 3; i++) {
      let hh = textureSampleLevel(m_lib, sRep, ua.uv + ts * st, lay, lod).z; oc = max(oc, (hh - sa.z - st) / (0.1 + st));
      st *= 2.2;
    }
    o.sh = 1.0 - shd * saturate(oc);
  }
  return o;
}
fn b_colour(tone: f32, ox: f32) -> vec3f { return mix(${v3(L.alb)}, ${v3(L.ox)}, sat(ox)) * (1.0 + (tone - 0.5) * ${f(L.vary)}); }

fn b_finish(s: SurfacePoint, T: MTx, col: vec3f, occ: f32, rough: f32, sun: f32) -> Material {
  var m = defaultMaterial(s.n);
  let tone = T.t - 1.0;
  m.albedo = clamp(col * clamp(1.0 + tone * ${f(L.tone)} + T.h * 0.35, 0.35, 1.25), vec3f(0.01), vec3f(0.5));
  m.n = m_normal(s.n, T.g * ${f(L.bump)}, s.v);
  let cv = clamp(1.0 + (T.h * 0.3 + tone * 0.3) * 1.5, 0.5, 1.2);
  m.occ = occ * cv; m.rough = clamp(rough, 0.5, 1.0); m.spec = ${f(L.spec)};
  m.sunOcc = sun * clamp(T.sh * (1.0 + (cv - 1.0) * 0.6 + tone * 0.4), 0.3, 1.0) * ${f(L.sun)};
  return m;
}
`;

export async function basaltWgsl(E, S) {
  const { g, device } = E,
    L = LOOK,
    spill = !!LAVA.loadSim;
  const shadow = g.tex(4096, 4096, 'depth32float'),
    ubo = g.ubo(64);
  const cmp = device.createSampler({ compare: 'greater', magFilter: 'linear', minFilter: 'linear' });
  Object.assign(g.named, { b_sh: shadow, b_cmp: cmp, b_sv: ubo });
  const code =
    basaltCommon() +
    /* wgsl */ `
fn meshSurface(i: MeshFrag) -> SurfaceOut {
  let loose = i.inst.w >= 0.0;
  var ao = i.attrs.x; var tone = i.attrs.y; var ox = i.attrs.z; var rub = i.attrs.w; var q = i.p; var near = 1.0;
  var n0 = i.n; var lift = 0.0;
  if (loose) {
    near = smoothstep(4.0, 24.0, i.scale / max(i.fp, 1e-5));
    let pk = floor(i.inst.xy * 0.5); let g2 = pk / 63.0 * 2.0 - 1.0;
    let gn = vec3f(g2.x, sqrt(max(1.0 - dot(g2, g2), 0.05)), g2.y);
    ao = i.inst.z * mix(0.95, 0.65 + 0.45 * i.attrs.x, near); tone = i.inst.x - pk.x * 2.0; ox = i.inst.y - pk.y * 2.0;
    rub = i.inst.w;
    q = i.p + vec3f(31.0, 17.0, 53.0) * fract(tone * 7.13 + ox);

    let small = 1.0 - smoothstep(0.6, 2.2, i.scale);
    n0 = normalize(mix(i.n, gn, ${f(L.bend)} * mix(0.35, 1.0, small)) + vec3f(0, 1e-4, 0));
    lift = small * i.scale * 0.8;
  }
  var s = surfacePoint(i.p, n0, 5.0, SURFACE_ROCK); s.fp = i.fp;
  b_frame(q, i.n, s.v, i.fp * (1.0 + ${f(L.calm)}));
  let q2 = vec2f(i.p.x + i.p.y * 0.83, i.p.z - i.p.y * 0.71);
  let mC = m_macro(q2.yx, 41.0, 5.4); let mD = m_macro(q2 + 7.0, 7.3, 2.9);
  let an = abs(i.n) + vec3f(mD.x, mD.y, -mD.x) * 0.06;
  var a0 = 1; var a1 = 0;
  if (an.x > an.y) { a0 = 0; a1 = 1; }
  if (an.z > an[a0]) { a1 = a0; a0 = 2; } else if (an.z > an[a1]) { a1 = 2; }
  let w1 = saturate(0.5 - (an[a0] - an[a1]) * 4.0);
  let sun = b_sun(i.p + n0 * lift, n0, i.fp);
  var T: MTx; var w = rub; var mass = 0.0;
  m_lo = false;
  if (loose) {
    let sz = clamp(i.scale * 3.0, 1.600, 4.500);
    let u = m_mk(select(M_ROCK, B_CLINK, rub > 0.5), a0, m_pj(a0, m_f.p), vec2f(0), sz, vec2f(1, 0), vec2f(0.57, 0.29));
    T = b_dec(u, m_raw(u), mix(0.6, 1.2, near));
    T.t = mix(1.0, T.t, 0.6 + 0.4 * near);
    {
      let G2 = b_tap(B_FACE, a0, 1.400, vec2f(0.41, 0.83), 0.700 * near); T.g += G2.g; T.h += G2.h * 0.3 * near;
      T.t *= mix(1.0, G2.t, 0.5 * near);
    }
  } else {
    let par = (1.0 - smoothstep(0.025, 0.06, i.fp)) * 0.6;
    let isM = 1.0 - smoothstep(0.15, 0.4, rub);
    let r = saturate(mix(${f(L.qfloor)}, 1.0, saturate((rub - 0.5) * 2.0)) + mD.x * 0.6);
    var A = m_zero(); var B = m_zero();
    if (isM > 0.5) {

      A = sc_mat(M_ROCK, a0, a1, w1, par);
      let F2 = b_tap(B_FACE, a0, 4.300, vec2f(0.57, 0.29), 1.1);
      let F3 = b_tap(B_CLINK, a0, 3.200, vec2f(0.31, 0.11), ${f(L.pit)});
      A.g = A.g * 1.2 + F2.g + F3.g; A.h += F2.h * 0.4 + F3.h * 0.3; A.t *= mix(1.0, F2.t * F3.t, 0.6);
      T = A; w = 0.0; mass = 1.0;
    } else {
      if (r < 0.95) {
        A = sc_mat(M_GRAVEL, a0, a1, w1, par); let Q = b_tap(B_FACE, a0, 6.500, vec2f(0.21, 0.63), 0.6);
        A.g = A.g * ${f(L.quiet)} + Q.g; A.h += Q.h * 0.5; A.t = mix(1.0, A.t * Q.t, 0.7);
      }
      if (r > 0.05) {
        m_lo = r < 0.6;
        B = sc_mat(M_CLINKER, a0, a1, w1, par);
        m_lo = false;
        let F2 = b_tap(B_CLINK, a0, 3.100, vec2f(0.13, 0.71), 0.750); B.g += F2.g; B.h += F2.h * 0.3;
        B.t *= mix(1.0, F2.t, 0.5);
      }
      w = select(select(m_hb(r, A.h, B.h, 0.2), 0.0, r <= 0.05), 1.0, r >= 0.95);
      T = m_mix(A, B, w);
    }

    {
      let G2 = b_tap(select(B_CLINK, B_FACE, mass > 0.5), a0, 2.000, vec2f(0.71, 0.37), 0.700 * clamp(0.8 + mD.y * 3.0, 0.3, 1.3));
      T.g += G2.g; T.h += G2.h * 0.35; T.t *= mix(1.0, G2.t, 0.6);
    }
  }
  var col = b_colour(tone, ox + mC.x * 0.5) * (1.0 + mC.y * 0.35 + mD.y * 0.25);
  col *= mix(select(${f(L.quietK)}, 1.0, loose), ${f(L.rubK)}, w) * mix(1.0, ${f(L.massK)} * mix(1.15, 0.8, smoothstep(0.0, 0.6, dot(i.n, SUN))), mass);
  let occ = mix(${f(L.aoMin)}, ${f(L.aoMax)}, sat(ao));
  var m = b_finish(s, T, col, occ, ${f(L.rough)} + 0.06 * w, sun);
  ${spill ? 'let up = max(i.p.y - worldHeight(i.p.xz), 0.0); let ld = length(vec2f(max(worldLava(i.p.xz).x, 0.0), up));\n  if (ld < 20.0) { m.emission += lvSpill(i.p, m.n) * min(m.albedo, vec3f(0.08)) * 20.0 * (1.0 - smoothstep(6.0, 20.0, ld)); }' : ''}
  return shadeSurface(s, m, vec4f(0));
}`;
  return {
    code,
    shadow,
    ubo,
    bind: {},
    dispose() {
      shadow.destroy();
      ubo.destroy();
    },
  };
}

export const bedWgsl = () => groundBedLook(bedWgsl0());
const bedWgsl0 = () =>
  basaltCommon() +
  /* wgsl */ `
fn b_bed(s: SurfacePoint) -> Material {
  b_frame(s.p, s.n, s.v, max(s.fp, 0.002) * (1.0 + ${f(LOOK.calm)}));
  let K = m_contact(s);
  let sun = b_sun(s.p, s.n, s.fp);
  let q2 = vec2f(s.p.x + s.p.y * 0.83, s.p.z - s.p.y * 0.71);
  let mC = m_macro(q2.yx, 41.0, 5.4); let mac = m_macro(s.p.xz + 3.0, 13.0, 3.7);
  m_lo = false;
  let A = sc_mat(M_CLINKER, 1, 0, 0.0, 0.4);
  let G = b_deep(B_GRIT, 1, 2.200, 8.0, 1.0, 0.0);
  let r = m_hb(saturate(0.500 + mac.x * 2.5), G.h, A.h, 0.25);
  var T = m_mix(G, A, r);
  T.g *= 1.0 - 0.75 * K.w; T.sh = mix(T.sh, 1.0, K.w);
  var col = b_colour(0.5, 0.2 + mC.x * 0.5) * (1.0 + mC.y * 0.35) * ${f(LOOK.bed)};
  col = mix(col, col * vec3f(1.6, 1.5, 1.42), saturate(K.z + T.h * 1.5 * K.z * (1.0 - K.z)));
  col *= 1.0 - 0.5 * K.y;
  return b_finish(s, T, col, s.occ * 1.0 * (1.0 - 0.3 * K.y), 0.92, sun);
}
`;

export const grainWgsl = () =>
  `var<private> sc_k: f32 = 1.0;\nfn sc_grain(p: vec3f) -> f32 { return mix(0.700, 1.0, smoothstep(350.000, 700.000, distance(p.xz, vec2f(300.0, 150.0)))); }`;

export const debrisWgsl = () => /* wgsl */ `
fn b_debris(s: SurfacePoint, m0: Material) -> Material {
  var m = m0; let fp = max(s.fp, 0.004); let an = abs(s.n); var ax = 1;
  if (an.x > an.y) { ax = 0; } if (an.z > an[ax]) { ax = 2; }
  let size = 1.6; let lod = clamp(log2(fp * 1024.0 / size) + 0.5, 0.0, 10.0);
  let tx = textureSampleLevel(m_lib, sRep, m_pj(ax, s.p) / size + s.attrs.z * 3.1, ${LAYERS.length + 1}, lod);
  let g = tx.xy * 4.0 - 2.0; let h = tx.z - 0.5; let tone = tx.w * 2.0 - 1.0;
  let col = mix(${v3(LOOK.alb)}, ${v3(LOOK.ox)}, 0.3) * mix(0.75, 1.0, fract(s.attrs.z * 3.7));
  m.albedo = col * clamp(1.0 + tone * 1.6 + h * 0.6, 0.35, 1.3);
  m.n = m_normal(normalize(m.n + vec3f(0, 0.25, 0)), (m_axU(ax) * g.x + m_axV(ax) * g.y) * 1.3, s.v);
  m.occ = s.occ * clamp(0.95 + h * 0.8, 0.5, 1.15); m.rough = 0.92; m.spec = ${f(LOOK.spec)};
  m.sunOcc = ${f(LOOK.sun * 0.85)} * clamp(1.0 + h * 0.8, 0.5, 1.0);
  return m;
}
`;
