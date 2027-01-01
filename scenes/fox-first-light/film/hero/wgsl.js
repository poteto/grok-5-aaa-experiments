import { GROWN_U, GROWN_HEAD, GROWN_FN } from './grownwgsl.js';
import { LOD_WGSL } from '../lod/wgsl.js';
import * as ST_ from './dense/shade-trunk.js';
import * as SD_ from './dense/shade-dead.js';
import * as SC_ from './dense/shade-crown.js';
import * as FW_ from './fine/shade.js';
export const HEAD = /* wgsl */ `
struct HwU {
  a: vec4f,   // metres per pixel at 1 m, wind, ambient gain, bark gain
  b: vec4f,   // twig gain, twig translucency, min twig width px, twig coverage
  c: vec4f,   // relief, self shadow, snow gain, twig shadow
  d: vec4f,   // sun gain, rime, dust, crust gain
  e: vec4f,   // peel translucency, snow translucency, depth cut, ao strength
  f: vec4f,   // crown sun, crown ambient, warmth, spray density
  g: vec4f,   // bark fill, flank light, spray shadow, stand-in fog
  h: vec4f,   // surface detail, share of the sun's colour kept on crowns, light off open snow onto low wood
${GROWN_U}  lx: vec4f, ly: vec4f, lz: vec4f,
};
@group(2) @binding(0) var<uniform> hwU: HwU;
@group(2) @binding(1) var hwAlb: texture_2d_array<f32>;
@group(2) @binding(2) var hwNrm: texture_2d_array<f32>;
struct HwSeg { a: vec4f, b: vec4f, c: vec4u };
@group(2) @binding(3) var<storage, read> hwSegs: array<HwSeg>;
@group(2) @binding(4) var hwSpr: texture_2d<f32>;
fn hwTile(t: u32, uv: vec2f) -> vec2f { return vec2f((f32(t) + clamp(uv.x, 0.004, 0.996)) / 8.0, clamp(uv.y, 0.004, 0.996)); }
const HW_SNOW = vec3f(0.93, 0.95, 0.97);
${GROWN_HEAD}`;

export const SOLID = /* wgsl */ `
struct HwVI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) uv: vec2f, @location(3) c: vec4f, @location(4) x: vec4f, @location(5) t: vec4f, @location(6) e: vec4f, @location(7) gd: vec3f, @location(8) gn: vec4f, @location(9) gb: vec4f, @location(10) gc: vec4f, @location(11) gu: vec2f };
struct HwVO {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) c: vec4f,
  @location(4) x: vec4f, @location(5) t: vec4f, @location(6) e: vec4f, @location(7) @interpolate(flat) mat: i32,
  @location(8) gb: vec4f, @location(9) gc: vec4f, @location(10) gu: vec2f, @location(13) fw: vec4f, @location(11) @interpolate(flat) lv: f32,
};
@vertex fn hwVs(v: HwVI, @builtin(instance_index) ii: u32) -> HwVO {
  var o: HwVO; o.lv = f32(ii); o.wp = v.p; o.n = v.n.xyz; o.uv = v.uv; o.c = vec4f(v.c.rgb * v.c.rgb, v.c.a); o.x = v.x; o.t = v.t; o.e = v.e;
  o.mat = i32(round(v.n.w * 127.0));
  o.gb = v.gb; o.gc = v.gc; o.gu = v.gu;
  let gp = hwGrownP(v.p, v.gd, v.gn.w);
  o.wp = gp.xyz;
  if (hwU.i.x > 0.0 && dot(v.gn.xyz, v.gn.xyz) > 0.25) { o.n = normalize(mix(v.n.xyz, v.gn.xyz, saturate(hwU.i.x) * 0.7)); }
${FW_.VERT}  o.pos = select(vec4f(0.0, 0.0, -1.0, 1.0), frame.viewProj * vec4f(select(gp.xyz, o.wp, o.fw.w > 0.5), 1.0), gp.w > 0.5); return o;
}
fn hwA(uv: vec2f, l: i32, gx: vec2f, gy: vec2f) -> vec4f { return textureSampleGrad(hwAlb, repeatSmp, uv, l, gx, gy); }
fn hwN(uv: vec2f, l: i32, gx: vec2f, gy: vec2f) -> vec4f { return textureSampleGrad(hwNrm, repeatSmp, uv, l, gx, gy); }
fn hwCrust(c: f32, o: f32, w: f32) -> f32 { return select(select(smoothstep(-w, w, c * 1.25 - 0.125 - o), 1.0, c >= 0.995), 0.0, c <= 0.004); }
fn hwLoss(c: f32, o: f32, w: f32) -> f32 { return select(select(smoothstep(-w, w, c * 1.2 - 0.1 - o), 1.0, c >= 0.995), 0.0, c <= 0.004); }

// Relief in the height map shading itself: march a few steps toward the sun.
fn hwSelf(uv: vec2f, l: i32, h0: f32, lt: vec3f, depth: f32, lod: f32, j: f32) -> f32 {
  let run = length(lt.xy); if (lt.z <= 0.0 || run < 1e-3) { return 1.0; }
  // uv units per metre of height (one repeat of layer l is 0.8 m)
  let k = (depth / 0.8) / max(lt.z, 0.12);
  let dir = lt.xy / run * run * k;
  var occ = 0.0;
  for (var i = 0; i < 5; i++) {
    let s = (f32(i) + 0.5 + j * 0.5) / 5.0; let dh = s * s * 0.8 + 0.04;
    let h = textureSampleLevel(hwAlb, repeatSmp, uv + dir * dh, l, lod).a;
    occ = max(occ, saturate((h - (h0 + dh)) * 5.0));
  }
  return 1.0 - occ;
}

// Share of a gated mask that shows at amount amt: features ranked highest appear first.
fn hwGate(rank: f32, amt: f32) -> f32 { let th = mix(1.0, 0.05, saturate(amt)); return smoothstep(th - 0.07, th + 0.07, rank) * step(0.01, amt); }
// band-limited stripe: fades to its mean once a period nears a pixel
fn hwBand(x: f32, fw: f32) -> f32 { return mix(0.5 + 0.5 * sin(x * 6.2832), 0.5, smoothstep(0.15, 0.5, fw)); }

${GROWN_FN}
${LOD_WGSL}
${ST_.FN}
${SD_.FN}
${FW_.FN}
@fragment fn hwFs(i: HwVO, @builtin(front_facing) ff: bool) -> GOut {
  let wp = i.wp; let toC = frame.camPos.xyz - wp; let V = normalize(toC); let L = frame.sunDir.xyz;
  let gx = dpdx(i.uv); let gy = dpdy(i.uv);
  let ux = dpdx(i.gu); let uy = dpdy(i.gu); let wx = dpdx(i.wp); let wy = dpdy(i.wp);
  let gk = saturate(hwU.i.x);
  var gThrough = vec3f(0.0); var gShade = 1.0; var gFrost = 0.0; var gOpen = 1.0; var gPale = 0.0;
  let mat = i.mat;
  var ng = normalize(i.n);
  if (!ff && (mat == 5 || mat == 1 || mat == 3 || mat == 2)) { ng = -ng; }
  var n = ng; var alb = i.c.rgb; var ao = i.c.a; var rough = i.e.x;
  var snow = 0.0; var vis = 1.0; var trans = 0.0; var f0 = 0.04; var wrap = 0.0; var cls = FL_BARK;
  let foot = max(length(gx), length(gy)) * 1024.0;
  let lod = log2(max(foot, 1.0));
  let dk = hwU.h.x;
  var T = i.t.xyz - ng * dot(i.t.xyz, ng); T = T / max(length(T), 1e-4);
  let B = cross(ng, T) * select(-1.0, 1.0, i.t.w > 0.0) * select(1.0, -1.0, !ff && mat != 0);
  if (mat <= 1 && gk > 0.0) {
    let gfoot = max(length(ux), length(uy)) * 1024.0; let glod = log2(max(gfoot, 1.0));
    let gw = 0.025 + 0.12 * smoothstep(1.5, 5.0, glod);
    let G = gWood(i.gu, ux, uy, alb, i.x, i.e, i.gb, i.gc, ng, mat, gw, hwA(i.uv, 3, gx, gy));
    if (i.e.w > 0.9) { gOpen = hwU.k.z; }
    gPale = G.pale;
    alb = min(G.alb * hwU.a.w * mix(1.0, G.cav, 0.6), vec3f(0.9));
    ao *= mix(1.0, G.cav, 0.8);
    rough = G.rough; snow = G.snow; gFrost = G.frost;
    let tn = G.tn * hwU.i.y * hwU.c.x * (1.0 - 0.8 * snow);
    n = normalize(ng + T * tn.x + B * tn.y);
    let near = 1.0 - smoothstep(3.0, 5.5, glod);
    if (near > 0.0 && hwU.c.y > 0.0 && dot(ng, L) > -0.1) {
      let lt = vec3f(dot(L, T), dot(L, B), dot(L, ng));
      vis = mix(1.0, gSelf(i.gu, G.layer, G.h, lt, G.depth * hwU.i.y, max(glod, 1.0), ignT(i.pos.xy)), hwU.c.y * near * (1.0 - snow));
    }
    // the sky is brighter overhead and toward the sun, so relief still reads in shade
    let kd = normalize(vec3f(L.x * 0.8, 0.9, L.z * 0.8));
    gShade = clamp(1.0 + hwU.k.x * (dot(n, kd) - dot(ng, kd)), 0.45, 1.8) * mix(1.0, 0.8 + 0.4 * G.h, saturate(hwU.k.x) * select(0.3, 1.0, G.layer > 0));
    alb = mix(alb, vec3f(0.78, 0.82, 0.88), gFrost * 0.5);
    alb = mix(alb, HW_SNOW * hwU.c.z, snow);
    rough = mix(rough, 0.6, snow); f0 = mix(0.04, 0.018, snow);
    if (snow > 0.5) { cls = FL_SNOW; }
  } else if (mat == 2 && gk > 0.0) {
    // heaped clumps, projected from above and from the side and blended
    let sc = 0.8; let e = 0.015;
    let sl = clamp(log2(max(max(length(wx), length(wy)) * sc * 1024.0, 1.0)) + 1.0, 2.5, 6.0);
    let qy = wp.xz * sc + 0.37; let qs = vec2f(wp.x * 0.8 + wp.z * 0.6, wp.y) * sc + 0.71;
    let s0 = gL(qy, 7, sl); let s1 = gL(qy + vec2f(e, 0.0), 7, sl); let s2 = gL(qy + vec2f(0.0, e), 7, sl);
    let t0 = gL(qs, 7, sl); let t1 = gL(qs + vec2f(e, 0.0), 7, sl); let t2 = gL(qs + vec2f(0.0, e), 7, sl);
    let wt = smoothstep(0.3, 0.8, abs(ng.y));
    let amp = 0.02 / e * hwU.k.y;
    let pert = -(vec3f(s1.b - s0.b, 0.0, s2.b - s0.b) * wt + vec3f(0.8 * (t1.b - t0.b), t2.b - t0.b, 0.6 * (t1.b - t0.b)) * (1.0 - wt)) * amp;
    n = normalize(ng + pert - ng * dot(pert, ng));
    let sh0 = mix(t0.b, s0.b, wt);
    alb = HW_SNOW * hwU.c.z * (0.98 + 0.04 * sh0); snow = 1.0; rough = 0.6; f0 = 0.018; cls = FL_SNOW;
    ao = ao * mix(0.8, 1.0, i.gc.x);
    gShade = clamp(1.0 + 0.8 * hwU.k.y * (n.y - ng.y), 0.85, 1.15);
    // sunlight that crossed the pillow: visibility is read where it entered, and the longer the path
    // the more red the ice has taken
    let tr = i.gb.y;
    if (tr > 0.01 && hwU.j.x > 0.0) {
      let path = i.gb.x * 0.5;
      let sv = flSunVisCheap(wp + L * (path + 0.25) + vec3f(0.0, 0.08, 0.0));
      let tint = exp(-vec3f(2.5, 1.4, 1.0) * path);
      let away = 1.0 - smoothstep(-0.1, 0.2, dot(ng, L));
      let fwd = 0.6 + 1.2 * pow(saturate(dot(V, -L)), 3.0);
      let rim = 0.7 + 0.6 * pow(1.0 - saturate(dot(n, V)), 2.0);
      gThrough = flSunColor() / PI * tint * (tr * sv * away * fwd * rim * hwU.j.x) * (0.9 + 0.25 * sh0);
    }
    // skylight too passes through thin lips
    gThrough += flAmbient(wp, vec3f(0.0, 1.0, 0.0), 1.0) * vec3f(0.85, 0.93, 1.0) * (0.25 * i.gb.w * (1.0 - smoothstep(0.0, 0.4, i.gb.z)) * hwU.j.x * saturate(0.5 - ng.y));
  } else if (mat <= 1) {
    let uv2 = i.uv * 2.0; let g2x = gx * 2.0; let g2y = gy * 2.0;
    let w = 0.05 + 0.2 * smoothstep(1.0, 5.0, lod);
    let m4 = hwA(i.uv, 3, gx, gy);
    var tn = vec2f(0.0); var h = 0.5; var layer = 0; var depth = 0.0; var rk = 0.0;
    // mid-scale structure; thin marks keep some contrast as they shrink below a pixel
    let ds = vec2f(max(abs(i.t.w), 0.3), mix(1.0, max(abs(i.t.w), 0.3), 0.5)); let du = i.uv * ds;
    let dA = hwN(du, 3, gx * ds, gy * ds); let dB = hwA(du, 4, gx * ds, gy * ds); let dN = hwN(du, 4, gx * ds, gy * ds);
    let boost = 1.0 + 0.8 * smoothstep(0.5, 3.5, lod);
    let dtn = (dN.xy * 2.0 - 1.0) * dk; let cav = 1.0 - dN.a;
    if (mat == 0) {
      let a0 = hwA(uv2, 0, g2x, g2y); let n0 = hwN(uv2, 0, g2x, g2y);
      let pap = a0.rgb * a0.rgb * 2.0;
      let base = alb; let yg = i.x.w; let old = 1.0 - yg;
      let isLog = select(0.0, 1.0, i.e.w > 0.9); let deadK = smoothstep(0.5, 0.7, i.e.w);
      let wear = i.e.x * dk; let lich = i.e.y * dk;
      alb = mix(alb * pap, alb * (0.8 + 0.4 * a0.a) + n0.a * 0.12, yg);
      tn = (n0.xy * 2.0 - 1.0) * 0.8; rough = n0.b; h = a0.a;

      // weathering: broad grey and tan staining where water runs and the paper has aged
      let stain = smoothstep(0.45, 0.85, m4.g * 0.6 + m4.b * 0.4 + (wear - 0.5) * 0.4) * saturate(wear * 1.3) * old;
      alb *= mix(vec3f(1.0), mix(vec3f(0.86, 0.84, 0.81), vec3f(0.88, 0.83, 0.77), deadK), stain);
      // weathered bark on dead wood: dull tan to grey, mottled at 2-6 cm with a narrow spread
      let wth = deadK * old * saturate(dk);
      alb = mix(alb, base * mix(vec3f(0.93, 0.92, 0.9), vec3f(1.0, 0.88, 0.74), smoothstep(0.3, 0.7, m4.g)) * (0.74 + 0.5 * m4.a + 0.15 * (pap.g - 0.9)), wth * 0.85);

      // patches where the outer paper has gone, showing the warmer bark beneath
      let pg = hwGate(dA.a, 0.15 + wear * mix(0.6, 0.45, deadK)) * old * step(0.01, dk);
      let pm = dA.b * pg;
      // pink inner bark through to grey weathered flecks
      let inner = mix(mix(vec3f(0.50, 0.32, 0.27), vec3f(0.58, 0.46, 0.38), smoothstep(0.3, 0.7, dN.b)), vec3f(0.40, 0.39, 0.38), smoothstep(0.75, 0.9, dN.b));
      let innerD = mix(inner, mix(vec3f(0.40, 0.31, 0.23), vec3f(0.50, 0.45, 0.39), dN.b), deadK);
      alb = mix(alb, innerD * (0.75 + 0.3 * pap.g) * (base.g / 0.62), pm * 0.85);
      rough = mix(rough, 0.5, pm);

      // lenticels: a bold sparse set everywhere, a dense set in bands that come and go along the stem
      let zone = smoothstep(0.3, 0.7, m4.g + (wear - 0.5) * 0.6);
      let lm = saturate((dA.r * mix(1.0, 0.75, deadK) + dA.g * zone * mix(0.3, 1.0, saturate(wear * 1.3)) * (1.0 - 0.85 * deadK)) * boost) * (1.0 - 0.4 * pm) * saturate(dk);
      let lc = mix(vec3f(0.08, 0.066, 0.058), vec3f(0.13, 0.11, 0.095), deadK) * (0.8 + 0.5 * m4.a);
      alb = mix(alb, lc, lm * old * mix(0.85, 0.7, deadK));
      alb += vec3f(0.10, 0.085, 0.07) * lm * yg;
      rough = mix(rough, 0.85, lm);
      var rel = max(pg, 0.5 * saturate(dk)) * old;

      // dark scars running round the stem, baked as coverage so they keep their share at every distance
      if (i.e.w > 0.9) {
        // fallen trunks: fewer, thinner and greyer marks
        let sc = vec2f(1.0, 1.5);
        let m5 = hwA(i.uv * sc + vec2f(0.37, 0.11), 3, gx * sc, gy * sc);
        let hm = m5.r * old * 0.55 * mix(0.5, 1.0, smoothstep(0.35, 0.65, m4.g));
        alb = mix(alb, vec3f(0.14, 0.132, 0.125) * (0.8 + 0.4 * m4.a), hm); rough = mix(rough, 0.85, hm);
      } else if (i.e.w > 0.01) {
        let hm = saturate(m4.r * (0.6 + i.e.w)) * old * 0.9;
        alb = mix(alb, vec3f(0.06, 0.056, 0.053) * (0.7 + 0.6 * m4.a), hm); rough = mix(rough, 0.9, hm);
      }
      var cm = 0.0;
      if (i.x.x > 0.004) {
        let n1 = hwN(uv2, 1, g2x, g2y); let m = hwCrust(i.x.x, n1.a, w); cm = m;
        // the paper just outside a crust patch is stained and roughened
        let halo = saturate(1.0 - abs(i.x.x * 1.25 - 0.125 - n1.a + 0.08) / 0.1) * (1.0 - m) * saturate(dk) * (1.0 - 0.6 * isLog);
        alb *= mix(vec3f(1.0), vec3f(0.78, 0.72, 0.68), halo);
        if (m > 0.0) {
          let a1 = hwA(uv2, 1, g2x, g2y);
          var cc = a1.rgb * a1.rgb * 0.6 * hwU.d.w + vec3f(0.02, 0.019, 0.018);
          if (i.e.w > 0.9) { cc = cc * 1.3 + vec3f(0.07, 0.066, 0.062); }
          alb = mix(alb, cc, m); tn = mix(tn, n1.xy * 2.0 - 1.0, m); rough = mix(rough, n1.b, m);
          if (m > 0.5) { h = a1.a; layer = 1; depth = 0.03; rk = m; }
          ao *= mix(1.0, 0.62 + 0.38 * smoothstep(0.0, 0.7, a1.a), m * (1.0 - i.e.z * 0.4));
        }
      }
      // cracks along the grain, with a bruised margin
      let cg = hwGate(dB.a, (wear - mix(0.55, 0.2, deadK)) * mix(1.2, 1.5, deadK)) * (1.0 - 0.7 * yg);
      let crk = saturate(dB.b * cg * boost);
      alb = mix(alb, mix(vec3f(0.07, 0.058, 0.05), vec3f(0.06, 0.045, 0.035), deadK), crk * 0.92);
      ao *= 1.0 - 0.3 * crk; rough = mix(rough, 0.95, crk);
      rel = max(rel * (1.0 - cm), cg);

      var lsm = 0.0;
      if (i.x.y > 0.004) {
        let n2 = hwN(uv2, 2, g2x, g2y); let m = hwLoss(i.x.y, n2.a, w); lsm = m;
        let e = i.x.y * 1.2 - 0.1 - n2.a;
        // torn rim of the bark shell around exposed wood
        let rim = saturate(1.0 - abs(e + 0.05) / (0.06 + w)) * saturate(dk);
        alb *= 1.0 - 0.35 * rim;
        if (m > 0.0) {
          let a2 = hwA(uv2, 2, g2x, g2y);
          // rot showing through the shell of dead wood is dark
          var wc = a2.rgb * a2.rgb * mix(0.8, 0.5, deadK * saturate(dk) * (1.0 - 0.7 * yg));
          // shadow of the shell's edge inside the opening, and deep checks in the wood
          wc *= mix(1.0, 0.55 + 0.45 * smoothstep(0.0, 0.15, e), saturate(dk) * step(i.x.y, 0.99));
          wc *= 1.0 - 0.6 * saturate(dB.b * boost) * saturate(dk);
          alb = mix(alb, wc, m); tn = mix(tn, n2.xy * 2.0 - 1.0, m); rough = mix(rough, n2.b, m);
          if (m > 0.5) { h = a2.a; layer = 2; depth = 0.018; rk = m; }
        }
      }
      // lichen rosettes over bark and crust alike, sitting on the ridges of the crust
      // on living bark lichen keeps mostly to the crust
      let lg = hwGate(dB.g, lich * mix(mix(0.75, 1.4, cm), 1.1, deadK)) * (1.0 - 0.8 * lsm) * mix(1.0, smoothstep(0.2, 0.6, h), cm * 0.8);
      let lic = saturate(dB.r * lg * (1.0 + 0.3 * (boost - 1.0)));
      let lcol = mix(vec3f(0.13, 0.145, 0.115), vec3f(0.42, 0.45, 0.38), smoothstep(0.35, 1.0, dN.b)) * mix(vec3f(1.0), vec3f(0.97, 1.0, 0.9), deadK);
      rel = max(rel, lg);
      alb *= 1.0 - cav * rel * saturate(dk) * 0.9;
      tn += dtn * rel * 0.9;
      alb = mix(alb, lcol, lic * 0.92);
      rough = mix(rough, 0.95, lic);
      if (i.x.z > 0.004) { snow = smoothstep(0.35, 0.6, i.x.z * hwU.d.z + (m4.a - 0.5) * 0.6 + (m4.g - 0.5) * 0.4 - (h - 0.5) * 0.3 * rk - crk * 0.3); }
    } else {
      let a2 = hwA(uv2, 2, g2x, g2y); let n2 = hwN(uv2, 2, g2x, g2y);
      alb = alb * a2.rgb * a2.rgb * 0.8 / vec3f(0.28, 0.235, 0.19);
      tn = n2.xy * 2.0 - 1.0; rough = n2.b; h = a2.a; layer = 2; depth = 0.012; rk = 1.0;
      let k = saturate(dk);
      if (i.x.w > 0.5) {
        // fracture face: growth rings about the pith, checks in the wood, rot in the heart, pale sapwood at the rim
        let fq = max(length(gx), length(gy)) * 1.6 / 0.15;
        let rr = i.x.y + (m4.g - 0.5) * 0.12 + (m4.a - 0.5) * 0.03;
        let ring = hwBand(rr * 16.0, fq * 16.0); let ring2 = hwBand(rr * 5.0 + 0.3, fq * 5.0);
        alb *= mix(1.0, 0.82 + 0.3 * ring + 0.3 * (ring2 - 0.5), k);
        let chk = saturate(dB.b * 1.8 * boost) * k;
        let heart = (1.0 - smoothstep(0.2, 0.8, i.x.y + (m4.g - 0.5) * 0.5)) * smoothstep(0.3, 0.8, i.x.x);
        alb = mix(alb, alb * vec3f(0.6, 0.48, 0.4), heart * k);
        alb *= mix(1.0, 1.0 + 0.4 * smoothstep(0.7, 0.95, i.x.y) - 0.25 * dA.b, k);
        alb *= 1.0 - 0.75 * chk; ao *= 1.0 - 0.4 * chk;
        tn += dtn * 0.8;
      } else {
        // split fibres along splinters and chips
        let fib = hwA(i.uv * vec2f(3.0, 0.7), 3, gx * vec2f(3.0, 0.7), gy * vec2f(3.0, 0.7));
        alb *= mix(1.0, 0.7 + 0.6 * fib.b, k);
        alb *= 1.0 - 0.6 * saturate(dB.b * boost) * k;
        tn += dtn * 0.6;
      }
      if (i.x.z > 0.004) { snow = smoothstep(0.35, 0.6, i.x.z * hwU.d.z + (m4.a - 0.5) * 0.6); }
    }
    alb = min(alb * hwU.a.w, vec3f(0.9));
    tn *= 0.8 * hwU.c.x * (1.0 - 0.7 * snow);
    n = normalize(ng + T * tn.x + B * tn.y);
    let near = 1.0 - smoothstep(2.0, 4.5, lod);
    if (rk > 0.0 && near > 0.0 && hwU.c.y > 0.0 && dot(ng, L) > 0.0) {
      let lt = vec3f(dot(L, T), dot(L, B), dot(L, ng));
      vis = mix(1.0, hwSelf(uv2, layer, h, lt, depth * (1.0 - 0.5 * i.e.z), max(lod + 1.0, 0.0), ignT(i.pos.xy)), hwU.c.y * near * (1.0 - snow));
    }
    alb = mix(alb, HW_SNOW * hwU.c.z, snow);
    rough = mix(rough, 0.6, snow); f0 = mix(0.04, 0.018, snow);
    if (snow > 0.5) { cls = FL_SNOW; }
  } else if (mat == 2 || mat == 6) {
    // fine grain of settled snow
    let q = wp.xz + vec2f(wp.y * 0.7, wp.y * 0.4);
    let fade = 1.0 - smoothstep(1.0, 4.0, lod);
    let g3 = hwA(q * 0.9, 3, gx, gy);
    var bump = (vec2f(g3.a, g3.g) - 0.5) * 0.35 * fade;
    var tone = 0.97 + 0.05 * g3.a;
    if (mat == 2) {
      // soft lumps and wind scour on loads resting on wood
      let g4 = hwA(q * 2.3 + 0.31, 3, gx * 2.3, gy * 2.3); let g5 = hwA(q.yx * 2.3 + 0.67, 3, gx.yx * 2.3, gy.yx * 2.3);
      bump += (vec2f(g4.g, g5.g) - 0.5) * 0.3 * saturate(dk);
      tone *= mix(1.0, 0.95 + 0.08 * g4.g, saturate(dk));
    }
    n = normalize(ng + vec3f(bump.x, 0.0, bump.y));
    alb = HW_SNOW * hwU.c.z * tone; snow = 1.0; rough = 0.6; f0 = 0.018; cls = FL_SNOW;
    if (mat == 2) { trans = hwU.e.y * (1.0 - i.x.x * 0.6); }
  } else if (mat == 5) {
    let a0 = hwA(i.uv * 1.3, 0, gx * 1.3, gy * 1.3);
    let pap = a0.rgb * a0.rgb * 2.0;
    alb = alb * mix(vec3f(1.0), pap, 0.6);
    let k = saturate(dk);
    let su = i.uv * 0.9; let dA = hwN(su, 3, gx * 0.9, gy * 0.9); let g3 = hwA(su * 1.7, 3, gx * 1.7, gy * 1.7);
    let innerF = i.x.x;
    // lenticels run through the sheet; the inner face shows them fainter and browner
    let lm = saturate(dA.r + dA.g * 0.4);
    alb = mix(alb, mix(vec3f(0.09, 0.075, 0.065), alb * 0.55, innerF), lm * 0.85 * k);
    // fine striation along the strip, grime toward the free end and the torn edges
    let st = hwA(vec2f(i.uv.x * 0.5, i.uv.y * 3.0), 3, gx * vec2f(0.5, 3.0), gy * vec2f(0.5, 3.0)).a;
    alb *= mix(1.0, 0.85 + 0.3 * st + 0.2 * (g3.g - 0.5), k);
    let edge = max(smoothstep(0.6, 1.0, i.x.y), smoothstep(0.7, 1.0, abs(i.x.z * 2.0 - 1.0)) * 0.7);
    alb *= mix(vec3f(1.0), vec3f(0.72, 0.66, 0.6), edge * k * (0.6 + 0.6 * g3.a));
    let n0 = hwN(i.uv * 1.3, 0, gx * 1.3, gy * 1.3);
    let tn = (n0.xy * 2.0 - 1.0) * 1.2 * k;
    n = normalize(ng + T * tn.x + B * tn.y);
    alb = min(alb * hwU.a.w, vec3f(0.9));
    trans = hwU.e.x * (1.0 - 0.6 * lm * k); wrap = 0.2;
    if (gk > 0.0) {
      // weathered curls: faded tan, lit like the paper they hang from
      gPale = saturate(hwU.l.x) * (1.0 - smoothstep(0.5, 0.7, i.e.w)) * 0.8;
      alb = mix(alb, dot(alb, vec3f(0.3, 0.6, 0.1)) * vec3f(1.08, 1.0, 0.92) * 0.8, 0.8 * gPale); trans *= 1.0 - 0.7 * gPale;
    }
  } else if (mat == 3) {
    let k = saturate(dk);
    let kind = i.x.x; let sd = i.x.y * 7.0; let size = max(i.x.w * 0.2, 0.03);
    // texture space in about the same metres as the bark
    let sc = vec2f(size * 3.0, size * 1.6) / 1.6 * 2.5;
    let fu = i.uv * sc + vec2f(sd, sd * 1.7); let fx = gx * sc; let fy = gy * sc;
    let g3 = hwA(fu, 3, fx, fy); let g4 = hwA(fu * 2.3 + 0.3, 3, fx * 2.3, fy * 2.3);
    let c4 = hwA(fu * 1.5, 4, fx * 1.5, fy * 1.5); let c5 = hwN(fu * 1.5, 4, fx * 1.5, fy * 1.5);
    let t = saturate((i.uv.y - 0.25) / 0.75); let top = step(0.25, i.uv.y);
    let fv = max(abs(gx.y), abs(gy.y)) / 0.75;
    var c = alb * (0.85 + 0.3 * g3.a);
    var bump = vec2f(0.0);
    // growth zones parallel to the rim, wandering with the lobes
    let nz = mix(9.0, 5.0, kind); let zz = t * nz + (g3.g - 0.5) * 1.2 + sd;
    let band = hwBand(zz, fv * nz); let band2 = hwBand(zz * 2.7 + g4.a, fv * nz * 2.7);
    let amp = mix(0.55, 0.3, kind);
    c *= mix(1.0, 1.0 + amp * (band - 0.5) * 1.6 + 0.18 * (band2 - 0.5), top * k);
    bump.y = (band - 0.5) * mix(0.9, 0.4, kind) * top * (1.0 - smoothstep(0.15, 0.5, fv * nz));
    // mottled skin, darker and mossier toward the old crown
    c *= mix(1.0, 0.75 + 0.5 * g4.g + 0.2 * (g4.a - 0.5), k);
    let moss = c4.r * smoothstep(0.45, 0.8, t) * (1.0 - kind * 0.7) * k;
    c = mix(c, vec3f(0.16, 0.18, 0.10) * (0.6 + 0.8 * c5.b), moss * 0.8);
    // pale rolled margin
    let rim = (1.0 - smoothstep(0.02, mix(0.12, 0.2, kind), t + (g3.a - 0.5) * 0.08)) * top;
    c = mix(c, mix(vec3f(0.45, 0.36, 0.26), vec3f(0.62, 0.55, 0.45), kind), rim * 0.6 * k);
    // cracks: radial on the cap, a crazed net on the pore face
    let crk = saturate(c4.b * 1.8) * k;
    // the pore face is read in plan, so its crazing does not fan out from the root
    let pa = (i.uv.x - 0.5) * 3.1416; let pr = 0.15 + 0.85 * saturate(i.uv.y / 0.25);
    let pu = vec2f(sin(pa), cos(pa)) * pr * size * 3.0 + sd; let pf = max(length(gx), length(gy)) * size * 6.0;
    let w2 = hwA(pu, 2, vec2f(pf, 0.0), vec2f(0.0, pf));
    let craze = 1.0 - smoothstep(0.3, 0.5, w2.a);
    c *= 1.0 - 0.6 * crk * top;
    c = mix(alb * (0.8 + 0.3 * w2.a) * (1.0 - 0.5 * craze), c, max(top, 1.0 - k));
    bump += (c5.xy * 2.0 - 1.0) * 0.7 * top;
    n = normalize(ng + (T * bump.x + B * bump.y) * k);
    snow = select(i.x.z, smoothstep(0.3, 0.6, i.x.z + (g3.g - 0.5) * 0.7 + (g4.a - 0.5) * 0.4) * step(0.02, i.x.z), k > 0.0);
    n = normalize(mix(n, ng, snow));
    alb = min(c * hwU.a.w, vec3f(0.9));
    alb = mix(alb, HW_SNOW * hwU.c.z, snow);
    if (snow > 0.5) { cls = FL_SNOW; }
  }
  if (i.gc.w > 0.0 && hwU.lx.y > 0.0) { let sh = i.gc.w * hwU.lx.y; vis *= 1.0 - sh; gShade *= 1.0 - 0.35 * sh; }
  ${ST_.BODY}
  ${SD_.BODY}
  wrap = max(wrap, 0.25 * (1.0 - snow));
${FW_.BODY}
  var s = flSurf(wp, n, alb);
  s.ng = ng; s.rough = clamp(rough, 0.25, 1.0); s.ao = mix(1.0, ao, hwU.e.w); s.f0 = f0; s.trans = trans; s.snow = snow; s.vis = vis; s.wrap = wrap;
  let o = flLight(s, i.pos.xy);
  // light off the snow all round keeps the shaded flank of a stem open
  let wood = 1.0 - snow;
  // fill and flank light follow the relief, so furrows stay dark under them
  let up = normalize(vec3f(ng.x * 0.5, 0.8, ng.z * 0.5));
  let fill = alb * flAmbient(wp, up, 1.0) * hwU.g.x * wood * mix(0.4, 1.0, s.ao) * clamp(1.0 + 1.2 * (dot(n, up) - dot(ng, up)), 0.6, 1.4) * (1.0 - 0.7 * saturate(dot(o.direct, vec3f(0.3, 0.6, 0.1)) * 2.0));
  let fl = saturate(dot(normalize(vec3f(ng.x, 0.0, ng.z) + 1e-5), normalize(vec3f(L.x, 0.0, L.z) + 1e-5)) * 0.75 + 0.6);
  var kick = vec3f(0.0);
  if (fl > 0.0 && hwU.g.y > 0.0 && wood > 0.0) { kick = alb * flSunColor() / PI * (fl * fl * hwU.g.y * wood) * flSunVisCheap(wp + L * 0.6 + vec3f(0.0, 0.1, 0.0)) * s.ao * vis * clamp(1.0 + 1.5 * (dot(n, L) - dot(ng, L)), 0.5, 1.5); }
  if (gk > 0.0) { kick *= mix(1.0, gShade, 0.7); }
  var amb = (o.ambient * mix(hwU.a.z, 1.0, snow) + fill) * gShade * mix(gOpen, 1.0, snow);
  if (gPale > 0.0) {
    // open snow all round throws light back onto the shaded side of a pale stem
    let lw3 = vec3f(0.2126, 0.7152, 0.0722);
    let sy = max(L.y, 0.06); let E = flSunColor();
    let sky = flAmbient(wp, vec3f(0.0, 1.0, 0.0), 1.0);
    let ref_ = flP(46).z;
    let lit = select(4.6 * dot(E, lw3) * (0.6 * sy + 0.4 * (sy + 0.3) / 1.3) / PI + dot(sky, lw3), ref_ * 1.25, ref_ > 0.0);
    let hue = mix(vec3f(1.0), sky / max(dot(sky, lw3), 1e-4), 0.35);
    let nh = normalize(vec3f(n.x, 0.0, n.z) + 1e-5); let lh = normalize(vec3f(L.x, 0.0, L.z) + 1e-5);
    let round_ = 0.55 + 0.65 * smoothstep(-0.9, 0.9, dot(nh, lh));
    let want = alb * hue * (lit * hwU.l.y * round_ * mix(0.6, 1.0, s.ao)) * gShade;
    let have = dot(o.direct + kick, lw3);
    amb += max(want - amb, vec3f(0.0)) * gPale * wood * (1.0 - saturate(have / max(dot(want, lw3), 1e-4)));
  }
  if (gk > 0.0 && gFrost > 0.01) { kick += flSunColor() / PI * (gFrost * 0.12 * o.vis * pow(saturate(dot(V, -L) * 0.5 + 0.5), 3.0)); }
  if (i.e.w > 0.92 && i.e.w < 0.98 && wood > 0.0) {
    // low wood lying in open snow takes light thrown back off the lit snow all around it
    let lv = flSunVisCheap(wp + vec3f(0.0, 0.6, 0.0));
    let E = flSunColor(); let Ew = mix(vec3f(dot(E, vec3f(0.2126, 0.7152, 0.0722))), E, 0.6);
    let sky = flAmbient(wp, vec3f(0.0, 1.0, 0.0), 1.0);
    let shape = 0.75 + 0.35 * saturate(n.y * 0.5 + 0.5) + 0.3 * saturate(dot(n, L) * 0.5 + 0.5);
    amb += alb * (sky * 1.2 + Ew / PI * 0.16 * mix(0.4, 1.0, lv)) * shape * hwU.h.z * wood * s.ao;
  }
  let col = (o.direct + kick) * mix(hwU.d.x, 1.0, snow) + amb + gThrough;
  if (hwU.lx.x > 0.5) { setAmbientFraction(vec3f(0.0), vec3f(1.0)); return flOut(lodShade(hwU.lx.x, max(i.lv - 1.0, 0.0), wp, ng, i.c.a, col), staticVelocity(wp), ng, 0.8, cls); }
  setAmbientFraction(amb, col);
  return flOut(col, staticVelocity(wp), n, s.rough, cls);
}
`;

export const crownHooks = (common) =>
  common.includes('fn flCrownSun(') && common.includes('fn flCrownAmb(') && common.includes('fn flCrownAlb(')
    ? `fn hwCSun(p: vec3f) -> vec3f { return flCrownSun(p) / 1.35; }
fn hwCAmb(p: vec3f, n: vec3f) -> vec3f { return flCrownAmb(p, n); }
`
    : `fn hwCSun(p: vec3f) -> vec3f { return flSunColor(); }
fn hwCAmb(p: vec3f, n: vec3f) -> vec3f { return flAmbient(p, n, 1.0); }
`;

export const GEO = /* wgsl */ `
fn hwSway(p: vec3f, w: f32, t: f32) -> vec3f {
  let k = w * w * hwU.a.y * (0.4 + frame.wind.z);
  let ph = dot(p, vec3f(0.37, 0.21, 0.29));
  let gust = 0.6 + 0.4 * sin(t * 0.7 + ph * 0.3);
  let a = sin(t * 1.9 + ph) * 0.6 + sin(t * 3.7 + ph * 2.3) * 0.25;
  let d = vec3f(frame.wind.x, 0.0, frame.wind.y);
  return (d * (0.5 + a) * gust + vec3f(-d.z, 0.3, d.x) * sin(t * 2.6 + ph * 1.7) * 0.35) * k * 0.06;
}
fn hwIsCard(g: HwSeg) -> bool { return (g.c.w >> 24u) > 127u; }
fn hwSide(T: vec3f, V: vec3f) -> vec4f { let S = cross(T, V); let sl = length(S); return vec4f(select(vec3f(1.0, 0.0, 0.0), S / max(sl, 1e-5), sl > 1e-3), sl); }
struct HwG { clip: vec4f, rib: vec4f, p: vec3f, pp: vec3f, T: vec3f, V: vec3f, N: vec3f, S: vec3f, side: f32 };
fn hwGeo(g: HwSeg, vi: u32) -> HwG {
  var o: HwG;
  let end = (vi & 2u) != 0u; let side = f32(vi & 1u) * 2.0 - 1.0;
  let cm = unpack4x8unorm(g.c.y); let gain = (1.0 + cm.z * 15.0) * hwU.b.w;
  let P0 = select(g.a.xyz, g.b.xyz, end); let w = select(cm.x, cm.y, end);
  let P = P0 + hwSway(P0, w, frame.camPos.w);
  let d = g.b.xyz - g.a.xyz; let T = d / max(length(d), 1e-5);
  let tc = frame.camPos.xyz - P; let V = normalize(tc);
  let S = hwSide(T, V).xyz;
  let vz = max(dot(-tc, frame.camFwd.xyz), 0.1); let pxW = vz * hwU.a.x;
  let ld = select(cm.w, unpack4x8unorm(g.c.w).z, end);
  // snow lying on a limb adds to its depth
  let wid = 2.0 * select(g.a.w, g.b.w, end) * (1.0 + 0.45 * ld) / pxW;
  // survivors of a thinned crown widen a little and carry the rest of the lost area as opacity
  let wk = mix(clamp(gain, 1.0, 1.5), 1.0, smoothstep(0.6, 2.0, wid));
  let rest = max(gain, 0.05) / wk;
  let wpx = wid * wk;
  let grow = mix(clamp(rest, 1.0, 2.0), 1.0, smoothstep(1.0, 3.0, wid));
  let wd = max(wpx * grow, max(wpx, hwU.b.z));
  let fw = mix(2.4, 1.6, smoothstep(2.0, 5.0, wd));
  let hq = 0.5 * (wd + fw);
  let op = select(1.0 - pow(1.0 - min(wpx / wd, 0.999), rest), 1.0, wpx >= wd && rest >= 1.0);
  // overlap the joints a little so chains stay closed
  let ext = select(-1.0, 1.0, end) * min(0.5 * wd, 1.5) * pxW * 0.5;
  o.clip = frame.viewProj * vec4f(P + S * side * hq * pxW + T * ext, 1.0);
  o.rib = vec4f(side * hq, op * smoothstep(0.3, 0.8, vz), 0.5 * wd, fw);
  o.p = P; o.pp = P0 + hwSway(P0, w, frame.misc.z);
  o.T = T; o.V = V; o.S = S; o.side = side;
  let nn = V - T * dot(V, T); o.N = select(V, normalize(nn + 1e-5), dot(nn, nn) > 1e-5);
  return o;
}
fn hwCov(r: vec4f, fw: f32) -> f32 { let f = 0.5 * fw; return max(min(r.x + f, r.z) - max(r.x - f, -r.z), 0.0) / fw * r.y; }
`;

const TWIG0 = /* wgsl */ `
// Light on a mass of fine twigs, in the same terms the surrounding stand uses.
const HW_FROST = vec3f(0.80, 0.83, 0.88);
struct HwL { c: vec3f, fr: vec4f, air: vec3f };
fn hwAir(c: vec3f, p: vec3f) -> vec3f {
  if (hwU.g.w < 0.0) { return flAir(c, p); }
  let T = exp(-hwU.g.w * min(distance(p, frame.camPos.xyz), 140.0));
  return c * T + 0.6 * skyIrradiance(vec3f(0.0, 1.0, 0.0)) * (1.0 - T);
}
fn hwCrown(p: vec3f, V: vec3f, n: vec3f, alb: vec3f, ao: f32, k: vec4f, round_: f32, nc: vec3f) -> HwL {
  let L = frame.sunDir.xyz;
  let vis = flSunVisCheap(p + L * (0.25 + k.y * 3.5)) * mix(1.0, k.x, 0.75);
  let warm = mix(vec3f(1.0), vec3f(1.08, 1.0, 0.8), hwU.f.z); let cool = mix(vec3f(1.0), vec3f(0.92, 1.0, 1.14), hwU.f.z);
  // bare winter twigs hold only part of the gold of low sun and read brown to violet
  var E = hwCSun(p) * hwU.f.x * warm;
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  E = mix(vec3f(dot(E, lw)) * vec3f(1.03, 0.99, 1.0), E, hwU.h.y);
  var amb = hwCAmb(p, normalize(n + vec3f(0.0, 0.5, 0.0))) * hwU.f.y * cool;
  amb *= mix(vec3f(1.04, 0.98, 1.02), vec3f(1.0), hwU.h.y);
  let c = dot(V, L); let ph = acos(clamp(c, -1.0, 1.0));
  let lam = (sin(ph) + (PI - ph) * c) / PI;
  let side = saturate(dot(n, L) * 0.5 + 0.5);
  let back = pow(saturate(-c), 8.0);
  let kk = (0.26 + 0.6 * lam) * mix(0.55, 1.3, side) + hwU.b.y * (0.22 * saturate(-c) + 0.8 * back);
  var d = alb * E * kk / PI + E * (0.004 * hwU.b.y * pow(saturate(-c), 12.0));
  d = mix(d, alb / PI * max(dot(nc, L), 0.0) * E, round_);
  let occ = mix(0.5, 1.0, ao);
  let a1 = hwAir(vec3f(0.0), p); let T = hwAir(vec3f(1.0), p).g - a1.g;
  var o: HwL;
  o.c = (d * vis + alb * amb * occ) * T; o.air = a1;
  let fk = (0.22 + 0.45 * lam + 0.9 * pow(saturate(-c), 6.0)) / PI;
  o.fr = vec4f(HW_FROST * (E * vis * fk * mix(0.6, 1.1, side) + amb * occ) * T, saturate(hwU.d.y * mix(0.35, 1.0, smoothstep(0.4, 1.0, ao))));
  return o;
}

// rib: ribbon coordinates, or card uv, gain and -1. col: colour and the ribbon's up sign, or the card's light.
// sn: snow on a ribbon, or frost on a card.
struct HwTO { @builtin(position) pos: vec4f, @location(0) rib: vec4f, @location(1) col: vec4f, @location(2) sn: vec4f, @location(3) air: vec3f };
@vertex fn hwVsT(@builtin(vertex_index) vi: u32) -> HwTO {
  let g = hwSegs[vi >> 2u];
  let ca = unpack4x8unorm(g.c.x); let cm = unpack4x8unorm(g.c.y); let k = unpack4x8unorm(g.c.w);
  let n = normalize(unpack4x8snorm(g.c.z).xyz + vec3f(0.0, 1e-3, 0.0));
  let alb = ca.rgb * ca.rgb * hwU.b.x; let ao = mix(1.0, ca.a, hwU.e.w);
  var o: HwTO; var p: vec3f; var V: vec3f; var nc: vec3f; var rnd = 0.0;
  let card = hwIsCard(g);
  if (card) {
    // spray cards turn about their own axis to face the eye
    let q = vec2f(f32((vi >> 1u) & 1u), f32(vi & 1u) * 2.0 - 1.0);
    let id = (g.c.y >> 16u) & 255u;
    let pa = g.a.xyz + hwSway(g.a.xyz, cm.x, frame.camPos.w); let pb = g.b.xyz + hwSway(g.b.xyz, cm.y, frame.camPos.w);
    let d = pb - pa; let T = d / max(length(d), 1e-5);
    p = mix(pa, pb, q.x);
    V = normalize(frame.camPos.xyz - p);
    // one axis for the whole card, and cards seen nearly end-on fade out before they can turn over
    let S = hwSide(T, normalize(frame.camPos.xyz - 0.5 * (pa + pb))); let r = g.a.w;
    let X = p + cross(S.xyz, V) * (q.x * 2.0 - 1.0) * r * (1.0 - S.w) * 0.6 + S.xyz * q.y * r;
    o.pos = frame.viewProj * vec4f(X, 1.0);
    o.rib = vec4f(hwTile(id & 15u, vec2f(select(q.y, -q.y, id >= 16u) * 0.5 + 0.5, q.x)), g.b.w * hwU.f.w * (1.0 + 0.3 * hwU.d.y) * smoothstep(0.1, 0.35, S.w), -1.0);
    nc = n;
  } else {
    let G = hwGeo(g, vi);
    p = G.p; V = G.V; nc = normalize(G.N + G.S * G.side * 1.3); rnd = smoothstep(1.5, 4.0, G.rib.z);
    o.pos = G.clip; o.rib = G.rib; o.col.w = select(-1.0, 1.0, G.S.y >= 0.0);
  }
  let l = hwCrown(p, V, n, alb, ao, k, rnd, nc);
  if (card) { o.col = vec4f(l.c, 0.0); o.air = l.air; o.sn = vec4f(l.fr.rgb, saturate(l.fr.w + cm.w)); return o; }
  let end = (vi & 2u) != 0u;
  let r = select(g.a.w, g.b.w, end);
  o.col = vec4f(mix(l.c, l.fr.rgb, l.fr.w * 0.5 * (1.0 - smoothstep(0.003, 0.015, r))) + l.air, o.col.w);
  // snow along the upper edge of a limb
  var sn = vec3f(0.0);
  if (max(cm.w, k.z) > 0.01) {
    let up = normalize(vec3f(n.x * 0.3, 1.0, n.z * 0.3));
    let L = frame.sunDir.xyz; let vis = flSunVisCheap(p + L * 0.3 + vec3f(0.0, 0.1, 0.0));
    sn = hwAir(HW_SNOW * hwU.c.z * (flSunColor() * vis * (0.1 + 0.5 * saturate(dot(up, L) + 0.2)) / PI + flAmbient(p, up, 1.0)), p);
  }
  o.sn = vec4f(sn, select(cm.w, k.z, end));
  return o;
}
@fragment fn hwFsT(i: HwTO) -> @location(0) vec4f {
  let gx = dpdx(i.rib.xy) * 1.19; let gy = dpdy(i.rib.xy) * 1.19;
  if (i.rib.w < 0.0) {
    // a slight positive bias keeps fine strands from crawling
    let t = textureSampleGrad(hwSpr, linearSmp, i.rib.xy, gx, gy);
    let a = 1.0 - pow(1.0 - min(t.a, 0.995), i.rib.z);
    if (a < 0.004) { discard; }
    let inv = 1.0 / max(t.a, 1e-3);
    let c = i.col.rgb * (t.r * inv * 2.0 * mix(0.8, 1.2, t.b * inv));
    return vec4f((mix(c, i.sn.rgb, saturate(t.g * inv * 1.6 * i.sn.w)) + i.air) * a, a);
  }
  let a = hwCov(i.rib, i.rib.w);
  var c = i.col.rgb;
  let u = clamp(i.rib.x / max(i.rib.z, 1e-3), -1.0, 1.0);
  c *= mix(1.0, 1.08 - 0.3 * u * u, smoothstep(1.5, 4.0, i.rib.z));
  if (i.sn.w > 0.01) { let e = 0.5 - 0.9 * i.sn.w; c = mix(c, i.sn.rgb, smoothstep(0.05, 0.4, i.sn.w) * mix(0.55 * i.sn.w + 0.15, smoothstep(e - 0.25, e + 0.25, u * i.col.w), smoothstep(0.7, 2.0, i.rib.z))); }
  return vec4f(c * a, a);
}
`;

export const slim = (common) => {
  const m = /struct Frame \{[\s\S]*?\n\};/.exec(common);
  return (
    m &&
    `const PI: f32 = 3.14159265359;\n${m[0]}\n@group(0) @binding(0) var<uniform> frame: Frame;\n@group(0) @binding(3) var linearSmp: sampler;\n`
  );
};

export const TWIG_D = /* wgsl */ `
struct HwDO { @builtin(position) pos: vec4f, @location(0) rib: vec4f, @location(1) vel: vec2f };
@vertex fn hwVsD(@builtin(vertex_index) vi: u32) -> HwDO {
  let g = hwSegs[vi >> 2u]; let G = hwGeo(g, vi); var o: HwDO; o.pos = G.clip; o.rib = G.rib;
  if (min(g.a.w, g.b.w) / (max(distance(g.a.xyz, frame.camPos.xyz), 0.1) * hwU.a.x) < 1.0) { o.pos = vec4f(0.0, 0.0, -1.0, 1.0); }
  let c = frame.viewProjNJ * vec4f(G.p, 1.0); let p = frame.prevViewProjNJ * vec4f(G.pp, 1.0);
  o.vel = (c.xy / c.w - p.xy / p.w) * vec2f(0.5, -0.5);
  return o;
}
@fragment fn hwFsD(i: HwDO) -> @location(0) vec2f { if (hwCov(i.rib, 1.5) < max(hwU.e.z, 0.5)) { discard; } return i.vel; }
`;

export const TWIG_SH = /* wgsl */ `
struct HwSP { viewProj: mat4x4f, cascade: vec4f };
@group(1) @binding(0) var<uniform> hwSP: HwSP;
fn hwHash(x: u32) -> f32 { var v = x; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return f32(v & 0xffffffu) / 16777216.0; }
@vertex fn hwVsS(@location(0) p: vec3f, @location(7) gd: vec3f, @location(8) gn: vec4f) -> @builtin(position) vec4f { let gp = hwGrownP(p, gd, gn.w); return select(vec4f(0.0, 0.0, -1.0, 1.0), hwSP.viewProj * vec4f(gp.xyz, 1.0), gp.w > 0.5); }
struct HwHO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) k: vec4f };
@vertex fn hwVsTS(@builtin(vertex_index) vi: u32) -> HwHO {
  let id = vi >> 2u; let g = hwSegs[id]; var o: HwHO; o.k = vec4f(0.0, -1.0, 0.0, 0.0);
  var S = cross(g.b.xyz - g.a.xyz, frame.sunDir.xyz); S = S / max(length(S), 1e-6);
  let side = f32(vi & 1u) * 2.0 - 1.0;
  if ((g.c.w >> 24u) > 127u) {
    let q = f32((vi >> 1u) & 1u);
    o.uv = vec2f(side * 0.5 + 0.5, q);
    o.k = vec4f(f32((g.c.y >> 16u) & 15u), g.b.w * hwU.g.z * hwU.f.w, clamp(log2(max(1.0, 128.0 * hwSP.cascade.y / g.a.w)), 1.5, 5.0), hwHash(id * 7919u) * 64.0);
    o.pos = hwSP.viewProj * vec4f(mix(g.a.xyz, g.b.xyz, q) + S * side * g.a.w, 1.0);
    return o;
  }
  let gain = 1.0 + unpack4x8unorm(g.c.y).z * 15.0;
  let r = 0.5 * (g.a.w + g.b.w) * min(gain, 3.0) * hwU.c.w;
  var rr = r; let tx = hwSP.cascade.y * 0.6;
  if (r < tx) { if (hwHash(id * 7919u) * tx > r) { o.pos = vec4f(0.0, 0.0, -1.0, 1.0); return o; } rr = tx; }
  o.pos = hwSP.viewProj * vec4f(select(g.a.xyz, g.b.xyz, (vi & 2u) != 0u) + S * side * rr, 1.0);
  return o;
}
@fragment fn hwFsTS(i: HwHO) {
  if (i.k.y < 0.0) { return; }
  let t = textureSampleLevel(hwSpr, linearSmp, hwTile(u32(i.k.x + 0.5), i.uv), i.k.z).a;
  let a = 1.0 - pow(1.0 - min(t, 0.99), i.k.y);
  let cells = 256.0 / exp2(i.k.z);
  var p3 = fract(vec3f((floor(i.uv * vec2f(cells, cells * 1.25)) + i.k.w).xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33);
  if (a < fract((p3.x + p3.y) * p3.z) * 0.98 + 0.01) { discard; }
}`;

export const TWIG = SC_.patch(TWIG0);
