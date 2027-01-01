//
//
//
//
import { GI, CUTS, shotOf } from './state.js';
import { shotSource, shotShare } from './canopy-shot.js';
import { patchForest } from './canopy-forest.js';
import { patchMedia } from './canopy-media.js';

const ASSET = 'light-gi-canopy.bin';
//
//
//
//
//
//
export const CK = {
  on: 1,
  resp: 1.0,
  stand: 0.8,
  scat: 1.2,
  blue: 0.5,
  open: 1.8,
  comp: 1,
  live: 0.8,
  spill: 1.6,
  glow: 1.0,
  form: 0.35,
  mix: 0.5,
  air: 0.7,
  airRef: 0.85,
  water: 1.0,
  dbg: 0,
};
//
//
let S = null;

function decode(buf) {
  const n = new DataView(buf).getUint32(0, true),
    H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const src = new Uint8Array(buf, 4 + n),
    N = H.W * H.H * H.NZ,
    px = new Uint8Array(N * 4);
  for (let c = 0; c < 4; c++) {
    let a = 0;
    for (let i = 0, o = c * N; i < N; i++) {
      if (i % H.W === 0) a = 0;
      a = (a + src[o + i]) & 255;
      px[i * 4 + c] = a;
    }
  }
  return { H, px };
}
function write() {
  const U = GI.U,
    o = 52 * 4;
  if (!S) {
    U.fill(0, o, o + 48);
    U[o + 24] = CK.air;
    U[o + 25] = CK.airRef;
    U[o + 26] = CK.water;
    return;
  }
  const H = S.H;
  H.levels.forEach((L, i) => {
    U.set([L.x0, L.z0, 1 / L.cell, L.ox], o + i * 8);
    U.set([L.w, L.h, 1 / H.W, 1 / H.H], o + i * 8 + 4);
  });
  U.set([CK.on, 0.45 / Math.max(H.meanT, 0.1), 1.0, 0], o + 16);
  U.set([CK.comp, CK.mix, CK.dbg, CK.scat * H.SMAX * GI.K.bounce], o + 20);
  U.set([CK.air, CK.airRef, CK.water, 1.0], o + 24);
  U.set([CK.resp, CK.stand, H.mK, 0], o + 28);
  U.set([CK.blue, CK.open, CK.dbg, S.shot >= 0 ? CK.live : 0, CK.spill, CK.glow, CK.form, 0], o + 32);
}

const LOOKUP = /*wgsl*/ `
@group(0) @binding(79) var gcTex: texture_3d<f32>;
fn gcOn() -> bool { return giU[56].x > 0.5 && giU[0].x > 0.5; }
fn gcLv(i: i32, q: vec2f, b: f32) -> vec4f {
  let A = giU[52 + i * 2]; let B = giU[53 + i * 2];
  let c = clamp((q - A.xy) * A.z, vec2f(0.5), B.xy - 0.5);
  return textureSampleLevel(gcTex, sLin, vec3f((c + vec2f(A.w, 0.0)) * B.zw, (b + 0.5) / 7.0), 0.0);
}
fn gcEdge(i: i32, q: vec2f) -> f32 {
  let A = giU[52 + i * 2]; let B = giU[53 + i * 2]; let c = (q - A.xy) * A.z;
  return min(min(c.x, c.y), min(B.x - c.x, B.y - c.y)) / A.z;
}
// colour of light the foliage sends on, at unit luminance
fn gcHue(g: f32) -> vec3f { return mix(vec3f(0.85, 1.08, 0.70), vec3f(1.62, 0.90, 0.16), g); }
// The column around q: x stops of sunlight on the stand against its surroundings (on its surface and through
// the crowns), y scattered sunlight over the crowns, z sky visibility of the crowns against its mean,
// w share of passed light that comes from larch.
fn gcRaw(q: vec2f) -> vec4f {
  let e0 = saturate(gcEdge(0, q) / 60.0);
  var v = vec4f(0.5, 0.0, 0.4, 0.0);
  if (e0 < 1.0) { v = mix(v, gcLv(1, q, 5.0), saturate(gcEdge(1, q) / 100.0)); }
  if (e0 > 0.0) { v = mix(v, gcLv(0, q, 5.0), e0); }
  return v;
}
fn gcCol(q: vec2f) -> vec4f { let v = gcRaw(q); return vec4f(v.x * 5.0 - 2.5, v.y * v.y, v.z * 2.5, saturate((v.w - 0.2) * 1.25)); }
`;
export const WGSL =
  LOOKUP +
  /*wgsl*/ `
// t: sun transmittance. k: difference in sky light from the caches. w: coverage. r: response.
struct GcL { t: f32, k: f32, w: f32, r: f32 };
fn gcBand(h: f32) -> f32 {
  if (h < 6.0) { return max(h - 1.0, 0.0) / 5.0; }
  if (h < 11.0) { return 1.0 + (h - 6.0) / 5.0; }
  if (h < 17.0) { return 2.0 + (h - 11.0) / 6.0; }
  return 3.0 + min((h - 17.0) / 8.0, 1.0);
}
fn gcAt(q: vec2f, h: f32) -> GcL {
  var o = GcL(1.0, 1.0, 0.0, 1.0);
  if (!gcOn()) { return o; }
  let b = gcBand(h); let e0 = saturate(gcEdge(0, q) / 60.0);
  var v = vec4f(0.0);
  if (e0 > 0.0) { v = gcLv(0, q, b); o.w = 1.0; }
  if (e0 < 1.0) { let e1 = saturate(gcEdge(1, q) / 100.0); v = mix(gcLv(1, q, b), v, e0); o.w = max(e0, e1); }
  let K = giU[56];
  o.t = v.x;
  o.k = mix(1.0, sqrt(clamp(v.y * 2.0, 0.8, 1.8)), K.z * o.w);
  return o;
}
// The near renderers were fitted with a low response to indirect light (host). Move it back toward the albedo.
fn gcResp(L0: GcL, host: f32, larch: bool) -> GcL {
  var L = L0; if (!gcOn()) { return L; }
  let full = 1.0 / clamp(host, 0.25, 2.0);
  L.r = clamp(pow(full, giU[59].x * select(1.4, 0.8, larch)), 0.8, 4.0);
  return L;
}
// added response reaches the open upper crown; the gaps low between crowns stay darker
fn gcGap(L0: GcL, u: f32) -> GcL { var L = L0; let o = smoothstep(0.1, 0.9, u); L.r = mix(min(L.r, 1.0), L.r, mix(0.6, 1.0, o)); return L; }
fn gcSky(L: GcL, a: vec3f) -> vec3f { return a * L.k * L.r; }
fn gcGround(q: vec2f, h: f32, a: vec3f) -> vec3f { return a * gcAt(q, h).k; }
// stops of direct sun from the solved stand: light on its surface and through the crowns around
fn gcStand(q: vec2f) -> f32 { return clamp(giU[59].y * (gcCol(q).x - 0.1), -1.4, 0.4); }
`;
//
//
const COMP =
  LOOKUP +
  /*wgsl*/ `
fn giCanopyComp(c: vec3f, p: vec3f, n: vec3f, t: f32, s: f32, ind: f32) -> vec3f {
  if (!gcOn() || giU[57].x < 0.5 || t > 2200.0) { return c; }
  let q = p.xz;
  var lv = 0;
  if (gcEdge(0, q) <= 0.0) { if (gcEdge(1, q) <= 0.0) { return c; } lv = 1; }
  let v = gcLv(lv, q, 5.0);
  let cov = saturate(v.w * 5.0);
  if (cov <= 0.0) { return c; }
  let W = vec3f(0.2126, 0.7152, 0.0722);
  let mx = max(c.r, max(c.g, c.b)); let mn = min(c.r, min(c.g, c.b)); let im = 1.0 / max(mx, 1e-5); let sat = (mx - mn) * im;
  // foliage and the floor under it; grey stone and timber are left to the shared bounce
  let leaf = max(smoothstep(0.25, 0.45, sat), smoothstep(0.0, 0.1, (c.g - c.r) * im));
  let k = cov * leaf;
  if (k <= 0.0) { return c; }
  let K = giU[60]; let K2 = giU[61];
  let g = max(giU[17].z, 1e-3);
  let sky = giSky / g;
  let full = max(dot(giI0 - sky, W), 1e-4) / max(giU[8].y, 0.05);
  let shot = max(dot(giI1 - giSky, W), 0.0) / g;
  // light between crowns comes from close by: the share this shot's openings leave over the crowns around,
  // joined with the traced share of the broader bounce
  var r = clamp(shot / full, 0.0, 3.0);
  var gold = saturate((v.w - 0.2) * 1.25);
  var gl = 0.0;
  if (K.w > 0.0) {
    let m = gcLv(lv, q, 6.0);
    // the side of a crown turned toward the lit stand takes more of it
    let face = clamp(1.0 + 1.2 * dot(n.xz, m.zw * 2.0 - 1.0), 0.4, 1.8);
    r = mix(r, m.x * 4.0 * face, K.w);
    gl = m.y * m.y * face * K2.x;
  }
  let sunE = frame.sunE.rgb * mix(vec3f(1.0), vec3f(1.16, 0.99, 0.78), giU[19].w);
  let I1 = giI1 + vec3f(dot(giSky, W) * giU[16].x * s * 4.0);
  let i1 = max(dot(I1, W), 1e-4);
  let S = sunE * gcHue(gold) * (v.y * v.y * giU[57].w);
  // how much light sunlit larch sends here in this shot
  let warm = mix(smoothstep(0.05, 0.4, dot(S, W) * r * smoothstep(0.1, 0.6, gold) / i1), smoothstep(0.03, 0.3, gl), K.w);
  let y = max(dot(c, W), 1e-6);
  let shade = saturate(ind * 1.4 - 0.2);
  // conifer: greener or bluer than red once the colour of the light on it is taken out
  let lc = I1 / i1; let cr = c.r / max(lc.r, 0.3); let cg = c.g / max(lc.g, 0.3);
  let con = smoothstep(-0.22, -0.02, (cg - cr) / max(max(cr, cg), 1e-5));
  if (K.z > 5.5) { return select(vec3f(r * 0.3, warm * 0.3, 0.0), vec3f(gl, con * 0.3, shade * 0.3), K.z > 6.5); }
  // spill shows in shade beside the openings; inside them direct sun leads
  let out = saturate(shade * (0.3 + 0.7 * s));
  // the same albedo answers this light, so it scales the indirect share and keeps its detail;
  // waxy conifer needles return gold light less green than their pigment
  let add = min(S * r / i1, vec3f(3.0)) * mix(0.25, 1.0, con) * out * k;
  let ci = c * ind;
  var o = c + mix(ci, vec3f(dot(ci, W)), 0.6 * con) * add;
  // conifer shade beside a sunlit larch stand reads gold
  let yo = max(dot(o, W), 1e-6);
  let wk = saturate(con * warm * k * out);
  o = mix(o, vec3f(1.7, 0.88, 0.16) * yo * (1.0 + K2.y * warm), saturate(wk * 1.15) * 0.88);
  // the composite already gives sky light its blue; open conifer crowns take a little more of it
  let open = saturate(0.4 + 0.6 * n.y) * clamp(v.z * 2.5, 0.5, 1.2);
  o *= mix(vec3f(1.0), vec3f(0.9, 1.0, 1.25), saturate(con * shade * k * (1.0 - warm) * K.x * open));
  // Deep shade in the near foreground keeps its detail. The gain follows the broad light, so the contrast
  // between neighbouring crowns is kept.
  let near = 1.0 - smoothstep(150.0, 500.0, t);
  let deep = 1.0 - smoothstep(0.15, 1.0, i1);
  o *= 1.0 + K.y * near * deep * shade * k;
  // The composite eases the albedo it reads back, which flattens crowns. Give back part of that contrast
  // about a typical foliage albedo.
  let ay = max(y * ind / i1, 1e-3);
  return o * mix(1.0, clamp(pow(ay / 0.1, K2.z), 0.6, 1.6), shade * k);
}
`;
const layout = [{ binding: 79, layout: { texture: { viewDimension: '3d' } } }];
export default {
  assets: [ASSET],
  layout,
  comp: COMP,
  bindings(dev, lt, eng) {
    const buf = eng.xAssets?.[ASSET];
    S = null;
    try {
      if (buf) S = decode(buf);
    } catch (e) {
      console.warn('canopy:', e);
      S = null;
    }
    const size = S ? [S.H.W, S.H.H, 7] : [1, 1, 1];
    const tex = dev.createTexture({
      size,
      dimension: '3d',
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    if (S) {
      const H = S.H,
        n = H.W * H.H * 4;
      dev.queue.writeTexture({ texture: tex }, S.px.subarray(0, n * 6), { bytesPerRow: H.W * 4, rowsPerImage: H.H }, [
        H.W,
        H.H,
        6,
      ]);
      S.src = H.NZ > 6 && H.sun ? shotSource(H, S.px.subarray(n * 6)) : null;
      S.px = null;
      S.tex = tex;
      S.shot = -1;
      S.shots = [];
    }
    GI.canopy = {
      K: CK,
      head: S?.H || null,
      write: () => {
        write();
        dev.queue.writeBuffer(GI.ub, 0, GI.U);
      },
      reshoot: () => {
        if (S) {
          S.shots = [];
          S.shot = -1;
        }
      },
    };
    GI.U[4] = GI.K.bounce;
    GI.U[5] = GI.K.sky;
    write();
    dev.queue.writeBuffer(GI.ub, 0, GI.U);
    return [{ ...layout[0], resource: tex.createView() }];
  },
  patch(code, label, swap) {
    let s = patchForest(code, swap);
    if (s !== code) s += WGSL;
    return patchMedia(s, swap);
  },
  init(eng) {
    const share = (i) => (S.shots[i] ||= shotShare(S.H, S.src, eng.bold, CUTS[i], GI.LK?.thru ?? 0.08));
    return {
      //
      ready() {
        if (S?.src && eng.bold?.SHOTS) {
          const t0 = performance.now();
          CUTS.forEach((_, i) => share(i));
          GI.stats.canopyShotMs = Math.round(performance.now() - t0);
        }
      },
      frameUniform(U, fr) {
        if (S?.src && eng.bold?.SHOTS && fr) {
          const i = shotOf(fr.t);
          if (i !== S.shot && !(GI.anchor && S.shot >= 0)) {
            const H = S.H;
            share(i);
            eng.device.queue.writeTexture(
              { texture: S.tex, origin: [0, 0, 6] },
              S.shots[i],
              { bytesPerRow: H.W * 4, rowsPerImage: H.H },
              [H.W, H.H, 1],
            );
            S.shot = i;
          }
        }
        write();
      },
      dispose: () => {
        S?.tex?.destroy();
        S = null;
      },
    };
  },
};
