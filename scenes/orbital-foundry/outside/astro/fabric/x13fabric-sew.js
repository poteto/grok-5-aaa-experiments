import {
  x13texsuitSew,
  x13texsuitSewCode,
  x13texsuitSewRead,
  x13texsuitSewPost,
  x13texsuitSewFold,
} from './x13texsuit-mid.js';
import { x13texsaveInstall } from './x13texsave.js';
const ST = (globalThis.__x13fabric ||= { on: false });
const K = {
  slope: 1.15,
  torso: 1.25,
  arm: 1.0,
  leg: 1.35,
  fill: 1.5,
  sun: 0.55,
  cav: 0.42,
  cast: 0.5,
  grime: 0.4,
  hold: 0.02,
};
const f3 = (v) => (+v).toFixed(3);
export function registerSew(T) {
  if (ST.on) return true;
  if (!T?.textures || globalThis.__texkitReg?.sealed) return false;
  T.textures('x13fabric', {
    sew: x13texsuitSew({
      src: new URL('../../x13/fabric/assets/sew.bin', import.meta.url),
      width: 1024,
      height: 1024,
      layers: 8,
      format: 'rgba8',
      compress: false,
      wrap: 'repeat',
      fallback: [128 / 255, 128 / 255, 128 / 255, 0],
    }),
  });
  x13texsaveInstall();
  return (ST.on = true);
}
export const sewCode = () => x13texsuitSewCode(sewCode0());
const sewCode0 = () =>
  !ST.on
    ? ''
    : TRIM_CODE +
      /* wgsl */ `
var<private> x13fabric_fill: vec4f;
var<private> x13fabric_o: vec4f; //                                       
//                                                                            
fn x13fabric_lit(g: vec2f, l: vec3f, facing: f32) -> f32 { let n = normalize(vec3f(-g, 1.0)); return facing * (dot(n, l) - l.z); }
fn x13fabric_lim(s: f32, lim: f32) -> f32 { return lim * s / sqrt(lim * lim + s * s); }
//                                                                                                  
fn x13fabric_rip(p: vec2f, f: f32) -> f32 {
  let vis = 1.0 - smoothstep(0.0012, 0.003, f);
  if (vis <= 0.0) { return 0.0; }
  let P = 0.0125; let d = (fract(p / P + 0.5) - 0.5) * P; let w = max(0.0009, f * 0.6);
  let l = (1.0 - smoothstep(vec2f(0), vec2f(w * 1.5), abs(d))) * (0.0009 / w);
  return (max(l.x, l.y) - 0.2) * vis;
}
//                                                          
fn x13fabric_sew(i: MkIn, q: vec2f, sc: vec2f, lay: u32, L: vec4f, f: f32, fold: f32) -> vec2f {
  let m = tx_layer(TX_x13fabric_sew, q, lay, i.duvx * sc, i.duvy * sc);
  // construction gives way inside deep folds
  let k = select(select(${f3(K.leg)}, ${f3(K.arm)}, lay < 2u || lay == 7u), ${f3(K.torso)}, lay == 5u) * (1.0 - select(0.8, 0.45, lay >= 2u) * smoothstep(0.15, 0.65, fold));
  let g = (m.xy - 128.0 / 255.0) * (2.4 * ${f3(K.slope)} * k);
  let c = (m.z - 128.0 / 255.0) * 2.0 * k;
  let known = L.w > 0.0;
  let lit = select(0.5, smoothstep(-0.1, 0.3, L.z), known);
  //                                                                                                         
  var fl = select(vec3f(0.3, -0.6, 0.7), x13fabric_fill.xyz, x13fabric_fill.w > 0.0);
  let fl2 = fl.xy / max(length(fl.xy), 0.05);
  fl = normalize(vec3f(fl2 * 0.85, 0.55));
  let sl2 = L.xy / max(length(L.xy), 0.05);
  let sl = normalize(vec3f(sl2 * 0.85, 0.55));
  var sh = 0.0;
  if (known && L.z > 0.0 && f < 0.005 && abs(c) + dot(g, g) > 0.002) {
    let rise = L.z / max(length(L.xy), 0.05);
    for (var n = 1; n <= 3; n++) {
      let d = 0.0022 * f32(n * n) * 0.6 + 0.001;
      var qs = q + sl2 * d * sc; qs.y = clamp(qs.y, 0.004, 0.996);
      let h = (tx_layer(TX_x13fabric_sew, qs, lay, i.duvx * sc, i.duvy * sc).z - 128.0 / 255.0) * 0.008 * k;
      sh = max(sh, saturate((h - c * 0.004 - rise * d * 0.6) / (0.0008 + d * 0.15)));
    }
    sh *= smoothstep(0.0, 0.12, L.z) * (1.0 - smoothstep(0.003, 0.005, f));
  }
  //                                                                                                      
  let lg = select(select(1.0, 1.3, lay < 2u), 2.4, lay >= 2u && lay <= 4u);
  let stops = mix(x13fabric_lit(g, fl, ${f3(K.fill)}), x13fabric_lit(g, sl, ${f3(K.sun)} * max(lg, 1.5)), lit) + c * ${f3(K.cav)} * mix(1.25 * min(lg, 1.3), max(lg, 1.25), lit) + ${f3(K.hold)} * lg;
  x13fabric_o = vec4f(exp2(x13fabric_lim(stops, 0.9 * min(lg, 2.0))), m.w * ${f3(K.grime)}, min(1.0, max(sh * ${f3(K.cast)}, select(0.12, 0.7, lg > 2.0) * smoothstep(0.05, 0.9, -c))), saturate(-c));
  return g * mix(0.7, 1.0, lit);
}
`;
export const SEW_READ = x13texsuitSewRead(`x13fabric_o = vec4f(1.0, 0.0, 0.0, 0.0);
    var x13q = q; var x13s = sc; var x13l = select(lay % 6u, 5u, lay == 11u);
    if (lay == 5u) {
      x13l = 99u;
      if (role == 5u || role == 6u) {
        x13l = 6u; x13s = vec2f(1.0 / 0.45, 1.0 / 0.36);
        //                                                  
        let gaiter = role == 5u && abs(uv.y - i.pos.z) > 0.003;
        x13q = select(vec2f(select(uv.x, 0.1 + uv.x, role == 6u), uv.y + 0.12), vec2f(uv.x, 0.03 + uv.y * 0.2), gaiter) * x13s;
      }
      else if (role == 9u) { x13l = 7u; x13s = vec2f(1.0 / 0.82, 1.0 / 0.08); x13q = vec2f(uv.x, uv.y - 0.05) * x13s; }
      x13q.y = clamp(x13q.y, 0.004, 0.996);
    }
    if (x13l < 8u) { K.g += x13fabric_sew(i, x13q, x13s, x13l, Ls, f, ${x13texsuitSewFold('select(K.cav + 0.35 * length(K.g), 0.0, x13l >= 5u)')}); S.stiff = max(S.stiff, x13fabric_o.w); }`);
export const SEW_APPLY = `c *= 1.0 - 0.035 * x13fabric_rip(uv, f) * (1.0 - loop_);
  c *= x13fabric_o.x * mix(vec3f(1), select(vec3f(0.80), vec3f(0.95), red), saturate(x13fabric_o.y));`;
export const SEW_POST = x13texsuitSewPost(
  `o.selfShadow = max(o.selfShadow, x13fabric_o.z); o.occl *= 1.0 - 0.3 * x13fabric_o.w;`,
);
export const sewOn = () => ST.on;

const TRIM_CODE = /* wgsl */ `
fn x13fabric_trim(i: MkIn, x: MkExtra) -> MkOut {
  var o: MkOut; var s = mk_default_surf(i.ng);
  let m = u32(max(i.edge - 1195.0, 0.0) / 10.0);
  let pk = unpack4x8unorm(x.user.y); let was = pk.rgb * pk.rgb;
  let red = ((x.user.x >> 6u) & 1u) == 1u;
  let cloth = select(FAB_WHITE * (was / 0.64), was * 1.1, red);
  let p = i.uv; let ao = saturate(i.ao);
  let mid = fab_n(p / 0.05) - 0.5;
  var c = cloth * (1.04 + mid * 0.05);
  s.rough = 0.86; s.sheen = 0.3; s.f0 = 0.035; s.metal = 0.0;
  if (m == 1u || m == 4u) {
    c = select(FAB_WHITE * vec3f(0.80, 0.79, 0.76), vec3f(0.36, 0.36, 0.35), m == 4u) * (1.0 + mid * 0.06);
    s.rough = 0.8; s.sheen = 0.2;
  } else if (m == 2u || m == 5u) {
    c = select(vec3f(0.55, 0.55, 0.56), vec3f(0.22, 0.22, 0.23), m == 5u);
    s.rough = select(0.38, 0.45, m == 5u); s.sheen = 0.0; s.metal = 1.0; s.f0 = 0.04;
  }
  let occ = 1.0 - smoothstep(0.25, 0.95, ao);
  s.albedo = c * i.tint * (1.0 - 0.35 * occ); s.cavity = 1.0;
  o.s = s; o.emit = vec3f(0); o.occl = ao; o.selfShadow = 0.6 * occ;
  return o;
}
`;
