import { LAYERS, SLOPE, RS, LIKE, SKIN0 } from './relief.js';
import { HOOK_WGSL, HOOK_ALBEDO, HOOK_LIGHT } from '../../grown/look.js';
import { BODY_WGSL } from '../../grown/common-look.js';
import { RMAX } from './growth.js';
import { filmWGSL } from '../../../geolod/film/shade.js';
import { SKEL } from './palette.js';
import { ftHook } from '../../finetex/shade.js';

export const TUNE = {
  gain: 0.83,
  dens: 1.0,
  relief: 1.05,
  depth: 1.0,
  cav: 1.15,
  self: 0.5,
  grow: 1.1,
  tip: 1.6,
  acc: 0.6,
  expo: 1.0,
  sat: 1.0,
  trans: 1.6,
  wet: 0.6,
  fuzz: 0.6,
  broad: 0.35,
  keep: 0.6,
  canopy: 1.0,
  brk: 1.25,
  scale: 1.0,
  hpig: 1.2,
  mid0: 8.0,
  mid1: 16.0,
  midK: 0.4,
  farG: 0.83,
  trK: 0.55,
  crown: 1.5,
  model: 0.25,
  bias: 1.4,
  even: 0.8,
  own: 0.5,
  acc0: 7.0,
  acc1: 13.0,
  cap: 0.7,
  capLen: 0.05,
  capW: 1.5,
  capFar: 0.3,
  lt: 0.6,
  ltD: 0.6,
  ltG: 1.05,
  brNear: 0.7,
  band: 1.0,
};
const f1 = (v) => (Number.isInteger(+v) ? (+v).toFixed(1) : String(+(+v).toFixed(5)));
const NL = LAYERS.length;

export function tissueWGSL(over = {}, fine = true, raw = false) {
  return fine === null ? tissueBase(over) : ftHook(tissueBase(over), NL, fine, raw);
}
function tissueBase(over = {}) {
  const K = { ...TUNE, ...over };
  const k = (n, m = 1) => f1(K[n] * m);
  const DEP = K.depth > 0;
  const only = (c, s) => (c ? s : '');
  return filmWGSL(`
struct CIn {
  @location(0) pos: vec3f, @location(1) n: vec4f, @location(2) uv: vec2f, @location(3) a: vec4f, @location(4) t: vec4f,
  @location(5) id: u32, @location(6) y: vec4f,
};
struct C2 { c: vec4f, up: vec4f, body: vec4f, acc: vec4f, young: vec4f, fl: vec4f, hab: vec4f, dome: vec4f };
@group(2) @binding(0) var<storage, read> tcol: array<C2>;
@group(2) @binding(1) var texA: texture_2d_array<f32>;
@group(2) @binding(2) var<storage, read> tlook: array<vec4f>;
@group(2) @binding(3) var<storage, read> tknob: array<vec4f>;
${BODY_WGSL}
const LT = array<vec3f, ${NL}>(${LAYERS.map((l) => `vec3f(${f1(1 / l[1])}, ${f1(l[2])}, ${f1(l[3])})`).join(', ')});
const LIKE = array<i32, ${NL}>(${LIKE.join(', ')});
const SKEL = vec3f(${SKEL.map(f1).join(', ')});
const TSL = ${f1(2 * SLOPE)};

//
fn skinOf(raw: i32, lay: i32, br: bool, on: bool) -> i32 {
  if (!on) { return raw; }
  if (br) { return select(${SKIN0}, ${SKIN0 + 2}, lay == 6 || lay == 9 || lay == 0); }
  if (raw == 0 || raw == 13) { return ${SKIN0 + 1}; }
  if (lay == 7) { return ${SKIN0 + 3}; }
  return raw;
}

struct VO {
  @builtin(position) clip: vec4f,
  @location(0) @interpolate(perspective, centroid) p: vec3f,
  @location(1) @interpolate(perspective, centroid) n: vec3f,
  @location(2) @interpolate(perspective, centroid) q: vec3f,
  @location(3) @interpolate(perspective, centroid) a: vec4f,
  @location(4) @interpolate(flat) id: u32,
  @location(5) @interpolate(perspective, centroid) g: vec3f,
  @location(6) @interpolate(flat) sc: vec4f,
  @location(7) @interpolate(perspective, centroid) s: vec4f,
  @location(8) @interpolate(flat) f0: vec3f,
  @location(9) r: vec3f,
  @location(10) @interpolate(perspective, centroid) c: vec4f,
};
@vertex fn vs(v: CIn) -> VO {
  var o: VO;
  let ci = v.id & 0xffffu;
  let C = tcol[ci];
  o.clip = frame.viewProj * vec4f(v.pos, 1.0);
  o.p = v.pos; o.n = v.n.xyz; o.a = v.a; o.id = v.id;
  let cb = clamp(v.n.w, 0.0, 1.0);
  var lt = LT;
  let rawL = min((v.id >> 16u) & 31u, ${NL - 1}u);
  var lk = LIKE; let lay = u32(lk[rawL]);
  let skL = u32(skinOf(i32(rawL), i32(lay), cb > 0.0, k_on() > 0.5));
  let L = lt[skL];
  let s = L.x * select(clamp(v.uv.x * 32.767 * L.z, 0.75, 1.4), clamp(-v.uv.x * 32.767 * L.z, 0.3, 1.4), v.uv.x < 0.0) / select(1.0, k_grain(), cb > 0.0);
  let ax = C.up.xyz;
  let an = fract(f32(ci) * 0.618034) * 6.2832;
  let t0 = normalize(cross(ax, vec3f(0.31, 0.17, 0.93))); let b0 = cross(ax, t0);
  let t1 = t0 * cos(an) + b0 * sin(an);
  let F = mat3x3f(t1, ax, cross(ax, t1));
  o.f0 = t1;
  o.q = select(v.t.xyz, v.n.xyz, cb > 0.0) * F;
  let rel = v.pos - C.c.xyz;
  o.r = (rel * F) * s + fract(f32(ci) * vec3f(0.7548, 0.5698, 0.3217));
  let pk = u32(round(v.uv.y * 32767.0));
  o.sc = vec4f(s, f32(pk >> 13u) * 0.5, cb, L.y / s);
  let cr = dot(rel + ax * C.c.w * 0.25, normalize(ax + vec3f(0.0, 0.6, 0.0))) / max(C.c.w, 0.05);
  let solved = ((pk >> 12u) & 1u) == 1u;
  let vis = f32(pk & 63u) / 63.0; let thruS = f32((pk >> 6u) & 63u) / 63.0;
  let hasV = (pk & 63u) > 0u;
  let on = select(0.0, k_on(), solved);
  o.c = vec4f(vis, thruS, select(0.5, v.a.w, solved), on);
  if (solved) { o.a.w = 0.5; }
  o.s = vec4f(v.t.w, v.y.w, clamp(cr, -0.8, 0.8) * select(0.625, 0.1875, lay == 9u || lay == 11u) + 0.5, 0.0);
  let radial = normalize(rel + ax * C.c.w * 0.7 + vec3f(0.0, 1e-4, 0.0));
  let isT = hasV && cb > 0.0;
  let open = select(radial, normalize(v.t.xyz + vec3f(0.0, 0.02, 0.0)), isT);
  let crownN = normalize(mix(radial, normalize(open - vec3f(0.0, 0.35, 0.0)), select(0.0, 0.6 * ${k('lt')}, isT)));
  let g0 = normalize(mix(v.n.xyz, crownN, select(cb, cb * ${k('canopy')}, cb > 0.0)));
  //
  let domeN = normalize(rel + ax * C.c.w * 0.35 + vec3f(0.0, 1e-4, 0.0));
  let bodyN = normalize(mix(normalize(open - vec3f(0.0, 0.3, 0.0)), domeN, k_own()));
  o.g = normalize(mix(g0, normalize(mix(v.n.xyz, bodyN, k_body() * max(cb, 0.5))), select(0.0, on, cb > 0.0)));
  let ao = clamp(v.a.x, 0.0, 1.0) * C.up.w;
  var occ = ao * (0.75 + 0.35 * ao);
  if (isT) {
    let sideOn = clamp(0.55 + 0.75 * dot(o.g, open), 0.25, 1.3);
    let thru = pow(vis, ${k('ltD')}) * sideOn * ${k('ltG')} * C.up.w;
    occ = mix(occ, thru * mix(0.6, 1.05, smoothstep(0.2, 0.9, ao)), ${k('lt')});
  }
  o.s.w = occ;
  return o;
}

fn pick(v: vec3f, k: i32) -> vec2f { return select(select(v.xy, v.zx, k == 1), v.zy, k == 0); }
fn unpick(v: vec2f, k: i32) -> vec3f { return select(select(vec3f(v, 0.0), vec3f(v.y, 0.0, v.x), k == 1), vec3f(0.0, v.y, v.x), k == 0); }

${HOOK_WGSL}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let ci = i.id & 0xffffu;
  let raw = i32(min((i.id >> 16u) & 31u, ${NL - 1}u));
  var lkt = LIKE; let lay = lkt[raw];
  let tag = i32((i.id >> 21u) & 7u);
  let look = tlook[ci * 2u];
  let morph = tlook[ci * 2u + 1u];
  let up4 = tcol[ci].up;
  let p = i.p;
  let toCam = frame.camPos.xyz - p;
  let dist = length(toCam);
  let V = toCam / dist;
  let L = frame.sunDir.xyz;
  let G = normalize(i.g);
  let N0 = normalize(i.n);
  let isBr = i.sc.z > 0.0;
  let on = i.c.w;
  let pix = 2.0 * dist * frame.resolution.w / abs(frame.proj[1][1]);
  let nv0 = dot(N0, V); let nvs = max(abs(nv0), 0.3);
  let bias = ${k('bias', 0.9)} * select(select(1.05 + 0.5 * (1.0 - smoothstep(0.15, 0.6, nv0)), 1.0 + 0.35 * (1.0 - smoothstep(0.25, 0.75, nv0)), i.sc.y > 0.75), 1.15, isBr);
  let cxr = frame.invView[0].xyz; let cyr = frame.invView[1].xyz;
  let F = mat3x3f(i.f0, up4.xyz, cross(up4.xyz, i.f0));
  let dpx = ((cxr - V * (dot(N0, cxr) / nvs)) * (pix * bias * i.sc.x)) * F; let dpy = ((cyr - V * (dot(N0, cyr) / nvs)) * (pix * bias * i.sc.x)) * F;
  //
  let near = ${DEP ? `select((1.0 - smoothstep(0.004, 0.008, pix)) * smoothstep(0.3, 0.6, nv0), 0.0, isBr)` : '0.0'};
  let o3 = select(vec3f(0.0), ((-V + N0 * nv0) * (i.sc.w * ${k('depth')} * near / max(nv0, 0.35))) * F, near > 0.01);
  let nl0 = dot(N0, L);
  let l3 = select(vec3f(0.0), ((L - N0 * nl0) * (i.sc.w * ${k('depth', 0.4)} * near / max(nl0, 0.3))) * F, near > 0.01);

  let sk = skinOf(raw, lay, isBr, k_on() > 0.5);
  var hm = vec2f(0.0); var gr = vec3f(0.0); var lod = 0.0; var ss1 = 1.0; var broad = 0.0; var dc = vec4f(0.5, 0.5, 0.5, 0.5); var mac = 0.5;
  let solid = !isBr && (lay < 5 || lay == 9 || lay == 11);
  let bk = select(0.0, 1.0, solid) * ${k('broad')};
  let softv = select(i.s.x, 0.0, isBr);
  let worn = i.a.z > 0.01 || softv > 0.01;
  let mlod = log2(max(max(length(dpx), length(dpy)) / i.sc.x * ${f1(RS)}, 1e-3));
  let inv = 1.0 / i.sc.x;
  if (i.sc.y > 0.75) {
    //
    let dome = tcol[ci].dome;
    let rel = (p - dome.xyz) * F;
    let len = max(length(rel), 1e-3);
    let d = rel / len;
    let rho = length(d.xz);
    let r2 = select(vec2f(1.0, 0.0), d.xz / max(rho, 1e-5), rho > 1e-4);
    let rp = vec2f(-r2.y, r2.x);
    let th = acos(clamp(d.y, -0.95, 1.0));
    let S = mix(dome.w, len, 0.7) * i.sc.x;
    var uv = r2 * th * S + fract(f32(ci) * vec2f(0.7548, 0.5698));
    let tm = vec3f(r2.x * d.y, -rho, r2.y * d.y); let tp = vec3f(rp.x, 0.0, rp.y);
    let km = S / len; let kp = S * th / max(rho, 0.05) / len;
    let T0 = tm * (r2.x * km) + tp * (rp.x * kp); let T1 = tm * (r2.y * km) + tp * (rp.y * kp);
    let buv = uv * inv;
    let B0 = tm * r2.x + tp * rp.x; let B1 = tm * r2.y + tp * rp.y;
    let dx = vec2f(dot(dpx, T0), dot(dpx, T1)) * inv; let dy = vec2f(dot(dpy, T0), dot(dpy, T1)) * inv;
    lod = max(log2(max(max(length(dx), length(dy)), 1e-5) * ${f1(RS)}), 0.0);
${only(
  DEP,
  `    var lo = vec2f(0.0);
    if (near > 0.01) {
      //
      let run = vec2f(dot(o3, T0), dot(o3, T1));
      lo = vec2f(dot(l3, T0), dot(l3, T1));
      let g0 = textureSampleLevel(texA, linearRepeat, uv, sk, lod + 0.5).z - 0.5;
      let g1 = textureSampleLevel(texA, linearRepeat, uv - run * (g0 * 0.6), sk, lod + 0.5).z - 0.5;
      uv -= run * ((g0 + g1) * 0.3);
    }`,
)}
    let ta = textureSampleGrad(texA, linearRepeat, uv, sk, dx, dy);
    hm = ta.zw;
    var gs = (ta.xy - 0.5) * TSL;
${only(DEP, `    if (near > 0.01) { ss1 = 1.0 - clamp((textureSampleLevel(texA, linearRepeat, uv + lo, sk, lod + 0.7).z - ta.z - 0.25) * 4.0, 0.0, 1.0) * ${k('self')} * near; }`)}
    if (bk > 0.0) {
      //
      let own = lay >= 1 && lay <= 4;
      let bsc = select(1.5 * inv, 0.52, own); let bly = select(0, raw, own);
      let b = textureSampleLevel(texA, linearRepeat, (buv * i.sc.x).yx * bsc + 0.4, bly, max(log2(max(max(length(dx), length(dy)), 1e-5) * bsc * ${f1(RS)}) + select(2.0, 0.5, own), select(2.5, 1.0, own)));
      let bko = select(bk * select(1.0, ${k('own')} * smoothstep(2.0, 4.0, lod), own), 0.8 * smoothstep(1.8, 3.6, lod), look.w > 19.0);
      gs += (b.yx - 0.5) * (TSL * select(3.0, 1.6, own) * bko); broad = (b.z - 0.5) * bko;
    }
    gr = B0 * gs.x + B1 * gs.y;
    if (worn) { dc = textureSampleLevel(texA, linearRepeat, buv * 2.0 + 0.5, 10, max(mlod + 1.0, 0.0)); }
  } else {
    let qn = abs(i.q);
    var w = qn * qn; w = w * w; if (!isBr) { w = w * w; }
    let wl = min(w.x, min(w.y, w.z));
    let k0 = select(select(2, 1, w.y >= w.z), 0, w.x >= w.y && w.x >= w.z);
    let w0 = w[k0] - wl; w[k0] = -1.0;
    let k1 = select(select(2, 1, w.y >= w.z), 0, w.x >= w.y && w.x >= w.z);
    let w1 = max(w[k1] - wl, 0.0);
    let wb = w1 / max(w0 + w1, 1e-6);
    var uv = pick(i.r, k0); let buv = uv.yx * inv + 0.21;
    let dx = pick(dpx, k0); let dy = pick(dpy, k0);
    lod = max(log2(max(max(length(dx), length(dy)), 1e-5) * ${f1(RS)}), 0.0);
${only(
  DEP,
  `    if (near > 0.01) {
      let run = pick(o3, k0) * i.sc.x;
      let g0 = textureSampleLevel(texA, linearRepeat, uv, sk, lod + 0.5).z - 0.5;
      let g1 = textureSampleLevel(texA, linearRepeat, uv - run * (g0 * 0.6), sk, lod + 0.5).z - 0.5;
      uv -= run * ((g0 + g1) * 0.3);
    }`,
)}
    let ta = textureSampleGrad(texA, linearRepeat, uv, sk, dx, dy);
    hm = ta.zw;
    var gs = (ta.xy - 0.5) * TSL;
${only(DEP, `    if (near > 0.01) { ss1 = 1.0 - clamp((textureSampleLevel(texA, linearRepeat, uv + pick(l3, k0) * i.sc.x, sk, lod + 0.7).z - ta.z - 0.25) * 4.0, 0.0, 1.0) * ${k('self')} * near; }`)}
    if (wb > 0.03) {
      let t2 = textureSampleGrad(texA, linearRepeat, pick(i.r, k1) + 0.37, sk, pick(dpx, k1), pick(dpy, k1));
      let kb = clamp(wb + select((t2.z - ta.z) * 0.3, 0.0, isBr) * (1.0 - abs(wb * 2.0 - 1.0)), 0.0, 1.0);
      gs *= 1.0 - kb; gr = unpick((t2.xy - 0.5) * TSL, k1) * kb;
      hm = mix(hm, t2.zw, kb);
    }
    if (bk > 0.0) {
      let bb = bk * (1.0 - min(wb * 2.0, 1.0));
      if (look.w > 1.0 && look.x == 7.25 && lay >= 1 && lay <= 4) {
        //
        let bko = select(0.6, 0.8, look.w > 19.0) * smoothstep(1.8, 3.6, lod) * (1.0 - min(wb * 2.0, 1.0));
        let b = textureSampleLevel(texA, linearRepeat, uv.yx * 0.52 + 0.4, raw, max(lod - 0.44, 1.0));
        gs += (b.yx - 0.5) * (TSL * 1.6 * bko); broad = (b.z - 0.5) * bko;
      } else {
      let b = textureSampleLevel(texA, linearRepeat, buv * 1.5, 0, max(mlod + 2.585, 2.5));
      gs += (b.xy - 0.5) * (TSL * 3.2 * bb); broad = (b.z - 0.5) * bb;
      }
    }
    gr += unpick(gs, k0);
    if (worn) { dc = textureSampleLevel(texA, linearRepeat, buv * 2.0 + 0.5, 10, max(mlod + 1.0, 0.0)); }
  }
  if (bk <= 0.0 && !isBr) { mac = textureSampleLevel(texA, linearRepeat, (i.r.xy + i.r.z * vec2f(0.7, -0.5)) * (0.9 * inv), 10, 4.0).w; }
  let h = hm.x; let pm = hm.y;
  gr = F * gr;

  var a = clamp(i.a, vec4f(0.0), vec4f(1.0));
  let youth = clamp(i.s.y, 0.0, 1.0);
  var dead = select(0.0, smoothstep(0.4, 0.6, a.z + ((dc.w - 0.5) * 0.8 + (h - 0.5) * 0.3) * smoothstep(0.0, 0.3, a.z)), worn);
  let body4 = tcol[ci].body; let acc4 = tcol[ci].acc; let young4 = tcol[ci].young; let fl4 = tcol[ci].fl; let hab = tcol[ci].hab;

  //
  let mean = k_mean();
  let w = on * select(k_solid(), 1.0, isBr);
  let visR = clamp(i.c.x / max(mean.x, 0.05), 0.0, 2.2);
  let sunR = clamp(i.c.y / max(mean.y, 0.05), 0.0, 2.2);
  let proud = clamp((mean.z - i.c.z) * 5.0, -1.0, select(0.5, 1.0, isBr)) * w;   //

  let rk = hab.w * select(${k('relief')}, ${k('relief', K.brk)}, isBr) * (1.0 - 0.25 * dead) * (0.9 + ${k('keep')} * smoothstep(1.0, 4.0, lod) * select(1.0, 0.4, isBr)) * mix(1.0, select(k_rough(), k_limb(), isBr), k_on());
  let rkg = rk * select(mix(0.65, 1.0, smoothstep(0.15, 0.55, nv0)), 1.0, isBr || i.sc.y > 0.75);
  gr -= G * dot(gr, G);
  var Nb = normalize(G - gr * rkg);
  let hc = (h - 0.5) * rkg;

  let gdl = dot(G, L); let ndl = dot(Nb, L);
  let wr = k_wrap();
  //
  let ndv = max(dot(Nb, V), 0.0);
  let onl = max(ndl, 0.0);
  let sON = dot(L, V) - onl * ndv;
  let tON = select(1.0, max(onl, ndv), sON > 0.0);
  let rough = mix(1.0, 0.82 + 0.2 * sON / max(tON, 0.05) + 0.1, k_on());
  let nl = max((ndl + wr) / (1.0 + wr), 0.0) * smoothstep(-0.35, 0.15, gdl) * rough;
  let sun = sunIrradiance(p);
  let span = max(young4.w * ${k('grow')} * select(1.0, clamp(0.7 + i.s.x * 1.8, 0.8, 1.8), isBr), 0.02);
  let yl = max(clamp(1.0 - (1.0 - youth) / span, 0.0, 1.0), smoothstep(0.1, 0.9, a.y) * select(0.9, 0.5, i.sc.y > 0.75));
  let young = clamp(yl + hc * 0.2 * smoothstep(0.0, 0.2, yl), 0.0, 1.0);
  //
  let slim = select(0.0, 0.2 - 0.2 * smoothstep(${f1(0.006 / RMAX)}, ${f1(0.02 / RMAX)}, i.s.x), isBr);
  var thin = clamp(hab.z * ${k('trans')} * (0.05 + 0.6 * young + slim), 0.0, 1.2) * k_thru();
  var light = vec3f(0.0);
  if (nl > 0.0) {
    let shv = sunShadow(p + G * 0.03, G);
    if (shv > 0.0) { light = sun * causticFactor(p, G) * (shv * ss1); }
  } else if (thin > 0.1) {
    light = sun * sunShadowTap(p + L * 0.12);
  }

  //
  let expo0 = clamp(a.x * (0.8 + 0.3 * (gdl * 0.5 + 0.5)), 0.0, 1.0);
  let expo = mix(expo0, clamp(0.25 + 0.4 * visR + 0.25 * proud, 0.0, 1.0), w);
  var dens = ${k('dens')} * (1.0 + acc4.w * 0.12) * mix(1.15, 0.93, smoothstep(0.25, 0.95, expo));
  dens *= (1.0 - k_crowd() * 0.3 * proud) * (1.0 - (a.w - 0.5) * ${f1(0.28 * (1 - K.even))} + (mac - 0.5) * ${f1(0.4 - 0.25 * K.even)}) * (1.0 - hc * ${k('hpig', 0.45)} * k_pig()) * (1.06 - young * 0.3);
${only(
  K.band > 0,
  `  if (i.sc.y > 0.25 && i.sc.y < 0.75 && lay != 7) {
    let ph = (1.0 - youth) * 40.0;
    dens *= 1.0 + ${k('band', 0.1)} * (1.0 - smoothstep(0.004, 0.011, pix)) * smoothstep(0.0, 0.2, youth) * (sin(ph) * 0.7 + sin(ph * 0.41 + 1.3) * 0.6);
  }`,
)}
  let accK = clamp(pm * acc4.w * ${k('acc')}, 0.0, 1.0);
  let tau = select(mix(body4.rgb, acc4.rgb, accK), body4.rgb * (1.0 - 0.25 * accK), lay == 7);
  //
  let store = select(1.0, morph.x, morph.x > 0.5);
  let dd = max(dens, 0.3) - 1.0;
  let tm = max(tau.g + log(1.0 / store), 0.5);
  var alb = SKEL * store * exp(-tau - (vec3f(tm) * 0.5 + max(tau + log(1.0 / store), vec3f(0.2)) * 0.5) * dd) * (1.0 + broad * 1.1);
  let tipN = clamp(smoothstep(0.15, 1.25, young * (1.0 + 1.2 * hc)) * fl4.w * ${k('tip')}, 0.0, 1.0);
  let cl = ${k('capLen')} * k_tipLen() * clamp(0.6 + i.s.x * 2.2, 0.7, 1.3); let cw = max(cl, pix * ${k('capW')});
  let dt = (1.0 - youth) * 0.16;
  let capT = select(smoothstep(0.55, 1.0, a.y) * 0.8, (1.0 - smoothstep(cw * 0.4, cw * 1.3, dt)) * pow(cl / cw, ${k('capFar')}), isBr && youth > 0.01) * min(fl4.w * 1.4, 1.0);
  let tip = clamp(mix(tipN, capT, select(0.0, 0.85, isBr)) * k_tip(), 0.0, 1.0);
  alb = mix(alb, young4.rgb * (mix(vec3f(1.0), alb / max(luminance(alb), 0.04), 0.12) * clamp(1.0 + 0.7 * hc, 0.6, 1.3)), tip);
  let grade0 = mix(vec3f(0.76, 0.7, 0.66), vec3f(1.02), smoothstep(0.2, 0.9, a.x));
  let grade1 = mix(vec3f(0.8, 0.74, 0.7), vec3f(1.06, 1.05, 1.02), smoothstep(0.3, 1.5, visR));
  alb *= mix(vec3f(1.0), mix(vec3f(0.84, 0.8, 0.8), vec3f(1.08, 1.08, 1.04), i.s.z), ${k('crown')} * (1.0 + k_crown() * w)) * mix(grade0, grade1, w) * (${k('gain')} * k_gain());
  alb = max(mix(vec3f(luminance(alb)), alb, k_sat()), vec3f(0.0));
  var lv = 1.0;
  if (worn) {
    alb = mix(alb, mix(vec3f(0.2, 0.14, 0.09), vec3f(0.26, 0.19, 0.14), dc.w) * (0.65 + 0.7 * dc.z), dead);
    let soft = clamp(softv + ((dc.w - 0.5) + (h - 0.5) * 0.4) * 1.2 * smoothstep(0.0, 0.4, softv), 0.0, 1.0);
    alb = mix(alb, mix(vec3f(0.17, 0.145, 0.115), vec3f(0.24, 0.19, 0.17), dc.w) * (0.7 + 0.6 * dc.z), smoothstep(0.0, 1.0, soft) * 0.85);
    lv = (1.0 - dead) * (1.0 - soft * 0.8);
    thin *= lv;
  }

  ${HOOK_ALBEDO}
  let ck = k_cav() * select(1.0, 0.6 + 0.5 * k_limb(), isBr);
  let cav = clamp(0.84 + hc * select(${k('cav', 0.5)}, ${k('cav', 0.65)}, hc > 0.0) * ck, max(0.84 - 0.24 * ck, 0.3), 0.84 + 0.26 * ck);
  let ao = a.x * up4.w;
  let occ0 = select(ao * (0.75 + 0.35 * ao), i.s.w, isBr);
  //
  //
  let occ1 = clamp(0.72 * pow(max(visR, 0.02), k_sky()) * k_skyG(), 0.08, select(1.1, 1.5, isBr)) * mix(1.0, clamp(occ0 / 0.72, 0.4, 1.5), select(0.75, 0.45, isBr)) * (1.0 + select(0.12, 0.25, isBr) * proud);
  let occ = mix(occ0, occ1, w) * cav;
  let hue = alb / max(luminance(alb), 0.04) - 1.0;
  //
  let rho = clamp(alb * 2.2, vec3f(0.0), vec3f(0.8));
  let oc1 = min(occ, 1.0);
  let occC = mix(vec3f(occ), max(occ, 1.0) * oc1 / (1.0 - rho + rho * oc1) * 0.92, w);
  let sky = mix(0.42 + 0.9 * clamp(Nb.y * 0.5 + 0.5, 0.0, 1.0), (0.45 + 0.9 * clamp(Nb.y * 0.5 + 0.5, 0.0, 1.0)) * k_amb(), w);
  let key = normalize(vec3f(0.0, 0.8, 0.0) + L * 0.6);
  let rel1 = clamp(1.0 + dot(Nb - G, key) * 1.15, 0.6, 1.45);
  let amb0 = ambientIrradiance(p, Nb);
  //
  let direct0 = mix(0.36, 1.1, occ);
  let direct1 = select(mix(0.6, 1.15, clamp(occ0, 0.0, 1.0)) * mix(1.0, clamp(sunR, 0.4, 1.15), k_sun()), mix(1.0, clamp(sunR, 0.0, 1.4), k_sun()) * 0.85 * k_sunG(), isBr) * cav * mix(1.0, clamp(0.55 + 0.6 * occ0, 0.7, 1.15), 0.6);
  let direct = mix(direct0, direct1, w);
  let fill = sun * (0.15 * clamp(ndl * 0.6 + 0.5, 0.0, 1.0) + 0.07 * clamp(0.45 - Nb.y * 0.6, 0.0, 1.0)) * (occ * rel1 * k_fill());
  //
  let inner = clamp(1.0 - i.c.x, 0.0, 1.0) * w * k_bounce();
  let ab = min(alb, vec3f(0.85));
  let bnc = (sun * 0.35 + amb0 * 0.5) * ab * (0.8 * inner * cav) / (1.0 - 0.8 * ab);
  //
  let side = dot(G, normalize(vec3f(0.0, 0.6, 0.0) + L * 1.2));
  let glow = sun * (0.16 * k_glow() * w * select(0.4, 1.0, isBr) * smoothstep(-0.3, 0.8, side) * clamp(0.4 + 0.6 * sunR, 0.0, 1.3) * smoothstep(0.25, 0.9, a.x) * cav * rel1);
  let irr = light * (nl * direct) + amb0 * (occC * (sky * rel1)) + fill + bnc + glow;
  let mdl = max(0.45, 1.0 + (${k('model')} + k_form() * w) * clamp(side - mix(0.45, select(0.45, 0.4, isBr), w), -0.8, select(0.4, 0.6, isBr)) + k_fall() * w * clamp((i.s.z - 0.5) * 2.0, -0.8, 0.5));
  let back = max(max((gdl + 0.7) / 1.7, 0.0) - nl, 0.0);
  let fwd = max(-dot(V, L), 0.0);
  //
  let gapK = mix(saturate(a.x * 1.1), saturate(0.55 * a.x + 0.4 * visR + 0.2 * proud), w);
  //
  let wallK = select(0.0, saturate(morph.z), morph.x > 1.5);
  let deep = (1.0 - min(0.7, k_deep() * 0.45 + 0.3 * wallK) * (1.0 - smoothstep(0.3, 0.85 + 0.1 * wallK, gapK))) * (1.0 - 0.1 * wallK * smoothstep(0.3, 1.0, gdl));
  var col = alb * (irr * (mdl * deep) + ((1.0 + hue * 0.25) * thin) * (light * ((back + 0.4 * fwd * fwd) * 0.7) + amb0 * (0.25 * ao)));
  //
  let down = smoothstep(0.1, -0.45, N0.y) * step(2.0, morph.y);
  col += alb * (amb0 + sun * 0.08) * (k_under() * down * (0.6 + 0.6 * cav));
  if (morph.w > 0.0) { col += alb * (amb0 * 0.8 + sun * 0.12) * (1.3 * morph.w * (0.2 + 0.8 * (1.0 - smoothstep(-0.2, 0.6, gdl))) * (0.4 + 0.6 * a.x) * rel1 * cav); }

  ${HOOK_LIGHT}
  if (k_dbg() > 0.5) { col = select(select(vec3f(i.c.z), vec3f(i.c.y), k_dbg() < 2.5), vec3f(i.c.x), k_dbg() < 1.5) * (sun * 0.3 + 0.1); }
  if (k_dbg() > 3.5) { col = alb * (sun * 0.5 + 0.2); }
  return vec4f(applyMedium(col / PI, p), 1.0);
}`);
}
