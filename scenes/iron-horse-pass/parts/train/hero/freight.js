import { readSections, decodeImage, arrayTexture, texBinding } from './kit.js';
import { META } from './freightMeta.js';
import { carPre } from './freightCar.js';
export const FR = { gain: 1.06, cav: 0.85, sheen: 0.06, trans: 0.08, sun: 0.22 };
export async function load(ctx, dev) {
  let a, d;
  try {
    const S = await readSections('train-freight-tex.bin');
    const im = await Promise.all([0, 1, 2, 3, 4].map((i) => decodeImage(S(i, Uint8Array))));
    a = arrayTexture(dev, im.slice(0, 3), META.AW, META.AH);
    d = arrayTexture(dev, im.slice(3), 512, 512);
  } catch (e) {
    console.warn('train: freight textures unavailable', e?.message || e);
    const one = (c) => new Uint8Array([...c, 255]);
    a = arrayTexture(dev, [one([128, 255, 128]), one([140, 130, 115]), one([255, 128, 128])], 1, 1);
    d = arrayTexture(dev, [one([128, 128, 128]), one([128, 128, 128])], 1, 1);
  }
  return { bindings: [texBinding(24, a), texBinding(25, d)], res: [a, d] };
}
const f = (v) => (+v).toFixed(5);
const on = (o) => o.has(20) && !o.loco;
const G = '(i.bi.y == 2u || i.bi.y == 7u) && mid == 20u && (sub == 7u || sub == 8u || sub == 3u)';
export const help = (o) =>
  !on(o)
    ? ''
    : `
@group(1) @binding(24) var frTex: texture_2d_array<f32>;
@group(1) @binding(25) var frDet: texture_2d_array<f32>;
// width, full length, seam pitch, seam offset
fn frSheet(k: u32) -> vec4f { switch k { ${META.sheets.map((s, i) => `case ${i}u: { return vec4f(${[s.Lu, s.Lv, s.seam, s.seam0].map(f).join(', ')}); }`).join(' ')} default: { return vec4f(4.0, 4.0, 0.9, 0.4); } } }
var<private> frOn: f32 = 0.0;
var<private> frAo: f32 = 1.0;
var<private> frTr: vec3f = vec3f(0.0);
var<private> frSh: vec3f = vec3f(0.0);
var<private> frBack: f32 = 0.0;
var<private> frOut: vec3f = vec3f(0.0);
fn frLine(d: f32, w: f32, px: f32) -> f32 { let ww = max(w, px); return saturate((ww * 0.5 - abs(d)) / px + 0.5) * (w / ww); }
// Charlie sheen (Estevez and Kulla 2017) with Neubelt visibility
fn frSheen(n: vec3f, v: vec3f, l: vec3f, r: f32) -> f32 {
  let h = normalize(v + l); let nh = saturate(dot(n, h)); let nl = saturate(dot(n, l)); let nv = max(dot(n, v), 0.05);
  let D = (2.0 + 1.0 / r) * pow(max(1.0 - nh * nh, 1e-4), 0.5 / r) * 0.5;
  return min(D / (4.0 * (nl + nv - nl * nv)), 4.0) * nl;
}
`;
export const pre = (o) => (!on(o) ? '' : clothPre(o)) + (o.loco ? '' : carPre(o));
const clothPre = (o) => `
  let frDx = dpdx(i.wp); let frDy = dpdy(i.wp); let frUx = dpdx(i.uv); let frUy = dpdy(i.uv);
  if (${G}) {
    frOn = 1.0;
    let uv = i.uv.xy; let q = i.uv.zw; let qx = frUx.zw; let qy = frUy.zw; let sid = i.mat.w;
    var gx = frUx.xy; var gy = frUy.xy;
    let rest = rlXd(B, normalize(i.ln));
    var now = normalize(i.n);
    let back = sub == 8u || (isFlap && dot(now, ng) < 0.0);
    let lim = vec2f(0.01); gx = clamp(gx, -lim, lim); gy = clamp(gy, -lim, lim);
    let tn = textureSampleGrad(frTex, smc, uv, 0, gx, gy).xyz * 2.0 - 1.0;
    let ta = textureSampleGrad(frTex, smc, uv, 1, gx, gy).xyz;
    let tm = textureSampleGrad(frTex, smc, uv, 2, gx, gy).xyz;
    var alb = ta * ta * 0.5 * ${f(FR.gain)};
    // tangent frame from screen derivatives
    let c1 = cross(frDy, ng); let c2 = cross(ng, frDx);
    var T = c1 * qx.x + c2 * qy.x; var Bt = c1 * qx.y + c2 * qy.y;
    let im = inverseSqrt(max(max(dot(T, T), dot(Bt, Bt)), 1e-30)); T *= im; Bt *= im;
    var n = rlXd(B, normalize(tn));
    if (isFlap) {
      // turn the baked normal with the moving sheet
      let ax = cross(rest, now); let cs = dot(rest, now);
      n = normalize(n * cs + cross(ax, n) + ax * dot(ax, n) / max(1.0 + cs, 0.05));
      if (back) { n = ng; }
    } else if (back) { n = ng; } else { n = normalize(n + (now - rest)); }
    let thick = step(0.62, tm.z); let brass = 1.0 - step(0.1, tm.z);
    let strain = tm.y * 2.0 - 1.0;
    // weave: 1.25 mm pitch, resolved only up close; its lost slope goes into roughness
    let SH = frSheet(sid);
    let kw = saturate(0.00125 / px * 0.8 - 0.5);
    var rough = 0.98;
    if (!${o.far ? 'true' : 'false'}) {
      let sl = textureSampleGrad(frDet, sm, q / 1.3, 1, qx / 1.3, qy / 1.3).xyz - 0.5;
      alb *= 1.0 + sl.x * 0.1 + sl.y * 0.06 + sl.z * 0.1;
      rough += sl.z * 0.06;
      if (kw > 0.0) { let w = textureSampleGrad(frDet, sm, q / 0.08, 0, qx / 0.08, qy / 0.08).xyz - 0.5; n = normalize(n + (T * w.x + Bt * w.y) * 0.5 * kw); alb *= 1.0 + w.z * 0.5 * kw; }
      rough += 0.04 * (1.0 - kw);
      // double rows of stitching beside each seam and along the hem
      let ks = saturate(0.012 / px - 0.6);
      if (ks > 0.0) {
        let sd = q.x - SH.w - round((q.x - SH.w) / SH.z) * SH.z; let hem = min(min(q.x, SH.x - q.x), min(q.y, SH.y - q.y));
        let along = select(q.y, q.x + q.y, hem < 0.08);
        let dash = smoothstep(0.1, 0.25, abs(fract(along / 0.008) - 0.5) * 2.0 - 0.3);
        let st = max(frLine(abs(sd) - 0.011, 0.0016, px), frLine(abs(hem - 0.03) - 0.006, 0.0016, px)) * dash * ks;
        alb = mix(alb, alb * 1.5 + 0.02, st * 0.7);
      }
    }
    if (back) { alb *= 0.85; }
    let ao = tm.x;
    // multiple scattering inside folds
    let aoC = ao / (1.0 - 0.15 + 0.15 * ao);
    s = surf(alb, clamp(rough, 0.6, 1.0), 0.0, n);
    s.gn = normalize(n + rlSunDir() * 0.35); s.wrap = 0.25; s.f0 = vec3f(0.01); s.ao = aoC; s.fuzz = 0.0; s.tang = T;
    s.shade = mix(1.0, aoC, ${f(FR.cav)});
    if (!back) { // carry relief further under the frontal sun of shot 4
      let o = rlXi(Rv, n); let L = rlXi(Rv, rlSunDir()); let sup = normalize(vec3f(i.col.r * 2.0 - 1.0, 0.5 + max(o.y, 0.0), i.col.g * 2.0 - 1.0));
      let fm = clamp((dot(o, L) - dot(sup, L)) * 0.5, -0.35, 0.2); s.shade *= 1.0 + fm; s.ao *= 1.0 + fm + clamp((o.y - sup.y + 0.3) * 0.4, -0.2, 0.2); }
    // taut cloth lies a little smoother
    if (brass > 0.5) { s.f0 = vec3f(0.5, 0.38, 0.2); s.albedo *= 0.3; s.rough = 0.45; }
    frOut = rlXd(B, normalize(vec3f(i.col.r * 2.0 - 1.0, 0.6, i.col.g * 2.0 - 1.0)));
    frAo = aoC; frBack = select(0.0, 1.0, back);
    frSh = (alb * 1.6 + 0.03) * ${f(FR.sheen)} * (1.0 - brass);
    let open = select(saturate(i.col.a * 1.5 + 0.25), 0.6, isFlap);
    frTr = alb * vec3f(1.25, 1.0, 0.7) * ${f(FR.trans)} * open * (1.0 - 0.5 * thick);
  }`;
export const late = (o) =>
  !on(o)
    ? ''
    : `
  if (frOn > 0.5) {
    s.trans = frTr;
    let ln_ = rlXi(Rv, s.n);
    t.bent = normalize(mix(t.bent, ln_, 0.6));
    t.vis = max(t.vis, 0.5);
  }`;
export const light = (o) =>
  !on(o)
    ? ''
    : `
  if (frOn > 0.5) {
    // the shadow caster is a coarser mesh: look the sun up clear of it
    if ((gl > -0.12 || dot(s.n, rlSunDir()) > -0.2 || dot(frOut, rlSunDir()) > 0.0) && E.sun > 0.0) { sv = rlSun(i.wp + (frOut * 0.16 + ng * 0.06) * (1.0 + 2.0 * smoothstep(0.01, 0.06, px)) + rlSunDir() * 0.2, frOut, E.sun); }
    amb *= 1.2; // fill keeps the shaded faces readable
    sv *= 1.0 - ${f(FR.sun)} * smoothstep(0.4, 0.95, dot(s.n, rlSunDir()));
    if (gl <= -0.12 && !isFlap && sv <= 0.0 && frTr.r > 0.004 && E.sun > 0.0 && i.col.a > 0.3) { sv = rlSun(i.wp - ng * 0.08 + rlSunDir() * 0.1, -ng, E.sun) * 0.6; }
  }`;
export const post = (o) =>
  !on(o)
    ? ''
    : `
  if (frOn > 0.5) {
    let V = normalize(rlCam() - i.wp); let L = rlSunDir(); let nv = saturate(dot(s.n, V));
    // directional albedo of the sheen lobe at r = 0.5
    let Ea = mix(0.6, 0.11, sqrt(nv));
    c = c * (1.0 - 0.25 * Ea * ${f(FR.sheen)}) + frSh * (rlSunE() * sv * s.shade * frSheen(s.n, V, L, 0.6) + amb * frAo * Ea * 0.8);
  }`;
