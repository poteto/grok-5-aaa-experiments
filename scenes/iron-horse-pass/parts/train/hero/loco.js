//
//
import { readSections, decodeImage, texBinding } from './kit.js';
import { LOCO as L } from '../model/locoSpec.js';
import { LB, SB, gear } from '../model/locoRig.js';
import { RAIL_C } from '../model/parts.js';
import { WHEEL, TAG } from '../model/locoWheel.js';
import { K, CH, TC, AW, AH, TW, TH, BANDS, SHEETS, TANK, PUMP } from './locoMap.js';

import { wearLoad, wearSrc } from '../wear/index.js';
//
export const TUNE = {
  rod: 0.55,
  rodSun: 0.1,
  rodCap: 1.5,
  rodHaze: 0.2,
  wheel: 0.8,
  tyre: 1.0,
  jacket: 1.0,
  gloss: 1.0,
  smoke: 1.0,
  paint: 1.0,
  front: 2.2,
  lime: 1.0,
  bump: 1.0,
  ao: 1.0,
  tender: 0.65,
  coal: 1.0,
  fill: 1.0,
  self: 1.0,
  brass: 0.6,
  dbg: 0,
  shape: 0.85,
  crown: 0.4,
  glint: 2.5,
  door: 1.0,
  farGloss: 1.0,
  farGear: 1.7,
  tGloss: 0.7,
  tDust: 0.6,
  jR: 0.145,
  jSun: 0.7,
  jEnv: 1.05,
  wOil: 0.5,
};
const TK = Object.keys(TUNE);
const U = (k) => {
  const i = TK.indexOf(k);
  return `hlU[${i >> 2}].${'xyzw'[i & 3]}`;
};
let ready = false;

function texture(dev, imgs) {
  const w = imgs[0].width,
    h = imgs[0].height,
    n = Math.floor(Math.log2(Math.max(w, h))) + 1;
  const tex = dev.createTexture({
    size: [w, h, imgs.length],
    format: 'rgba8unorm',
    mipLevelCount: n,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  imgs.forEach((im, k) => {
    let src = im,
      W = w,
      H = h;
    for (let m = 0; m < n; m++) {
      if (m) {
        const c = new OffscreenCanvas(W, H),
          x = c.getContext('2d');
        x.imageSmoothingQuality = 'high';
        x.drawImage(src, 0, 0, W, H);
        src = c;
      }
      dev.queue.copyExternalImageToTexture({ source: src }, { texture: tex, mipLevel: m, origin: [0, 0, k] }, [W, H]);
      W = Math.max(1, W >> 1);
      H = Math.max(1, H >> 1);
    }
  });
  return tex;
}

export async function load(ctx, dev) {
  ready = false;
  if (ctx.param && !+ctx.param('lochero', 1)) return null;
  const wrP = wearLoad(ctx, dev);
  const S = await readSections('train-loco-surf.bin');
  if (!S) return null;
  const im = await Promise.all([0, 1, 2, 3].map((i) => decodeImage(S(i, Uint8Array))));
  const a = texture(dev, im.slice(0, 2)),
    b = texture(dev, im.slice(2));
  const ub = dev.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const set = (o) => {
    Object.assign(TUNE, o);
    dev.queue.writeBuffer(ub, 0, new Float32Array(TK.map((k) => TUNE[k])));
  };
  set({});
  if (ctx.train) ctx.train.locoTune = set;
  const wr = await wrP;
  ready = true;
  const r0 = {
    bindings: [
      texBinding(20, a),
      texBinding(21, b),
      {
        layout: { binding: 22, visibility: 2, buffer: { type: 'uniform' } },
        entry: { binding: 22, resource: { buffer: ub } },
      },
    ],
    res: [a, b, ub],
  };
  return {
    bindings: [...r0.bindings, ...wr.bindings],
    res: [...r0.res, ...wr.res],
    update: wr.ups.length ? (t, p) => wr.ups.forEach((u) => u(t, p)) : undefined,
  };
}

const f = (v) => (+v).toFixed(4),
  v3 = (c) => `vec3f(${c.map(f).join(', ')})`;
const k = (n) => `${K[n] ?? TAG[n]}u`;
const chart = (
  name,
  c,
  W,
  H,
) => `fn hc_${name}(q: vec2f) -> vec2f { let t = clamp((q - vec2f(${f(c.e[0])}, ${f(c.e[1])})) / vec2f(${f(c.e[2] - c.e[0])}, ${f(c.e[3] - c.e[1])}), vec2f(0.004), vec2f(0.996)); return (vec2f(${f(c.r[0])}, ${f(c.r[1])}) + t * vec2f(${f(c.r[2])}, ${f(c.r[3])})) / vec2f(${f(W)}, ${f(H)}); }
const hd_${name} = ${f(Math.log2(c.r[2] / Math.abs(c.e[2] - c.e[0])))};`;

const COMMON = /* wgsl */ `
@group(1) @binding(20) var hlT: texture_2d_array<f32>;
@group(1) @binding(21) var hlD: texture_2d_array<f32>;
@group(1) @binding(22) var<uniform> hlU: array<vec4f, 8>;
// base layer: conductor (f0, r) or paint (alb, r); cov = share of the dielectric cover (calb, cr); coat over both
struct HM { alb: vec3f, r: f32, f0: vec3f, met: f32, calb: vec3f, cov: f32, cr: f32, coat: f32, coatR: f32, ao: f32, n: vec3f, gain: f32, sun: f32, cap: f32, haze: f32, tang: vec3f, aniso: f32, fill: f32, sheen: f32 };
fn hm(n: vec3f) -> HM { return HM(vec3f(0.02), 0.5, vec3f(0.04), 0.0, vec3f(0.02), 0.0, 0.7, 0.0, 0.2, 1.0, n, 1.0, 1.0, 8.0, 0.4, vec3f(1, 0, 0), 0.0, 1.0, 0.0); }
var<private> gm: HM;
fn hlCover(c: vec3f, r: f32, w: f32) { let x = saturate(w); let c0 = gm.cov; let t = c0 + x * (1.0 - c0); let q = select(x / max(t, 1e-4), 1.0, c0 <= 0.0); gm.calb = mix(gm.calb, c, q); gm.cr = mix(gm.cr, r, q); gm.cov = t; }
// Tokuyoshi & Kaplanyan: widen the lobe by the variance of the normal inside the pixel
fn hlAA(r: f32, kv: f32) -> f32 { let a = r * r; return sqrt(sqrt(saturate(a * a + kv))); }
// overlap of the visibility cone about the bent normal and the specular cone (Jimenez 2016, Chan 2018)
fn hlCone(R: vec3f, bent: vec3f, vis: f32, r: f32) -> f32 {
  // half angles in radians: visibility cone from cosine-weighted visibility, specular cone from the lobe width
  let v = clamp(vis, 0.0, 1.0); let tv = asin(sqrt(v)); let ts = clamp(atan(2.5 * r * r), 0.05, 1.2);
  let b = acos(clamp(dot(R, bent), -0.999, 0.999));
  let lo = abs(tv - ts); let o = 1.0 - smoothstep(lo, tv + ts + 0.01, b);
  let k = saturate(o * min(1.0, tv * tv / (ts * ts)));
  return mix(k, v, 0.4);
}
fn hF(f0: vec3f, r: f32, nv: f32) -> vec3f { return clamp(envBRDF(f0, r, nv), vec3f(0.0), vec3f(1.0)); }
fn hlGGX(n: vec3f, v: vec3f, l: vec3f, r: f32) -> f32 {
  let nl = max(dot(n, l), 0.0); let nv = max(dot(n, v), 1e-3); let h = normalize(v + l); let nh = max(dot(n, h), 0.0);
  let a = max(r * r, 0.003); let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; let D = a2 / (3.14159 * d * d);
  let V = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2) + 1e-5);
  return min(D * V * nl * 3.14159, 60.0);
}
`;

const SHADE = /* wgsl */ `
struct HL { v: vec3f, l: vec3f, E: vec3f, sv: f32, amb: vec3f, vis: f32, bent: vec3f, occ: vec3f, kv: f32, eg: f32, avg: vec3f, up: vec3f, selfk: f32, hz: f32 };
var<private> Li: HL;
fn hLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn hNeutral(c: vec3f, k: f32) -> vec3f { return mix(vec3f(hLum(c)), c, k); }
fn hlEnv(p: vec3f, R: vec3f, r: f32, ao: f32) -> vec3f {
  let o = hlCone(R, Li.bent, Li.vis * ao, r) * Li.selfk;
  return mix(Li.occ, hNeutral(envSpec(p, R, r) * Li.eg, 0.6), o);
}
// Surroundings as worked steel shows them: dark ballast below, a bright band at the skyline, open sky above.
// The probe supplies the detail; the profile restores the contrast its coarse mips lose.
fn hSteelEnv(p: vec3f, R: vec3f, r: f32) -> f32 {
  let w = 0.03 + r * r * 1.2;
  let e = hLum(envSpec(p, R, r)) * Li.eg; let a = max(hLum(Li.avg) * Li.eg, 1e-4);
  let sky = smoothstep(-w - 0.02, w + 0.02, R.y);
  let band = exp(-abs(R.y - 0.14) / (0.07 + w));
  let prof = mix(0.1 + 0.2 * smoothstep(-0.6, 0.0, R.y), 0.55 + 2.6 * band, sky);
  return mix(e, a * prof * clamp(0.55 + 0.6 * e / a, 0.6, 1.8), ${U('shape')});
}
fn hTail(tn: f32, r: f32) -> f32 { let a4 = max(r * r * r * r, 1e-4); let c = 1.0 / (1.0 + tn / a4); return mix(1.0, 0.08 + 0.92 * c * c, smoothstep(0.16, 0.4, r)); }
fn hlShade(p: vec3f, gn: vec3f) -> vec3f {
  var n = gm.n; let v = Li.v; let l = Li.l;
  let nv0 = dot(n, v); if (nv0 < 0.03) { n = normalize(n + v * (0.03 - nv0)); }
  let nv = max(dot(n, v), 1e-3); let nl = max(dot(n, l), 0.0);
  let sv = Li.sv * smoothstep(-0.1, 0.15, dot(gn, l));
  let A = Li.amb * gm.ao * gm.fill;
  var R = reflect(-v, n);
  let t = normalize(gm.tang - n * dot(n, gm.tang) + vec3f(1e-5, 2e-5, 3e-5));
  if (gm.aniso > 0.0) { let b = cross(n, t); let at = cross(cross(b, v), b); if (dot(at, at) > 1e-4) { R = reflect(-v, normalize(mix(n, normalize(at), gm.aniso * 0.5))); } }
  let r = hlAA(gm.r, Li.kv);
  let hz = saturate(1.0 + 1.3 * dot(R, gn));
  let hv = normalize(v + l); let vh = max(dot(v, hv), 0.0); let fr5 = pow(saturate(1.0 - vh), 5.0); let nh = max(dot(n, hv), 0.0); let tn = (1.0 - nh * nh) / max(nh * nh, 1e-4);
  var c = vec3f(0.0);
  let base = 1.0 - gm.cov;
  if (base > 0.01) {
    if (gm.met > 0.5) {
      // core and haze (Yu et al. 2026): alpha_c = r^2.6, alpha_h = 1.6 r^1.6
      let rc = hlAA(pow(gm.r, 1.3), Li.kv); let rh = min(sqrt(1.6 * pow(gm.r, 1.6)), 0.9);
      let w = saturate(${U('rodHaze')} * gm.haze / 0.45);
      let F = hF(gm.f0, r, nv); let ms = 1.0 + gm.f0 * (1.0 / max(1.0 - 0.6 * r * r, 0.4) - 1.0);
      let o1 = mix(0.35, 1.0, hlCone(R, Li.bent, Li.vis * gm.ao, rc)) * mix(0.25, 1.0, Li.selfk) * mix(0.4, 1.0, gm.ao);
      let e1 = hSteelEnv(p, R, rc) * o1;
      let e2 = hLum(mix(Li.avg, Li.up, saturate(R.y * 0.5 + 0.5))) * Li.eg * mix(0.5, 1.0, o1);
      var s = F * ms * mix(e1, e2, w) * hz * hz * gm.gain;
      if (sv > 0.0 && nl > 0.0) {
        let Fs = gm.f0 + (1.0 - gm.f0) * fr5;
        var d = 0.0;
        if (gm.aniso > 0.0) { let a = max(rc * rc, 0.01); d = matAniso(n, t, v, l, max(a * (1.0 - 0.5 * gm.aniso), 0.01), min(a * (1.0 + 2.0 * gm.aniso), 1.0)); }
        else { d = hlGGX(n, v, l, max(rc, 0.12)); }
        s += Fs * mix(min(d, 30.0), hlGGX(n, v, l, rh) * 0.5, w) * hNeutral(Li.E, 0.35) * sv * gm.sun * mix(0.5, 1.0, gm.ao);
      }
      let sl = max(hLum(s), 1e-5); let K = gm.cap;
      c = s * (K / sqrt(K * K + sl * sl)) * base;
    } else {
      let F = hF(gm.f0, r, nv) * mix(1.0, 0.35, smoothstep(0.3, 0.7, r));
      let s = gm.alb * (A + Li.E * nl * sv);
      var sp = F * A * 1.1 * gm.gain;
      if (gm.coat < 0.05 && r < 0.75) { sp = F * hlEnv(p, R, r, gm.ao) * gm.gain * hz * hz; }
      if (sv > 0.0 && nl > 0.0) { sp += (gm.f0 + (1.0 - gm.f0) * fr5) * hlGGX(n, v, l, max(r, 0.15)) * Li.E * sv * gm.sun * hTail(tn, r); }
      c = (s * (1.0 - F) + sp) * base;
    }
  }
  if (gm.cov > 0.01) {
    let F = hF(vec3f(0.04), gm.cr, nv) * mix(0.8, 0.35, smoothstep(0.4, 0.9, gm.cr));
    c += (gm.calb * (A + Li.E * nl * sv) + F * A * 0.5) * gm.cov;
  }
  if (gm.coat > 0.01) {
    let cr = hlAA(gm.coatR, Li.kv); let fc = min(hF(vec3f(0.04), cr, nv).x * gm.coat, 0.3);
    let Rc = reflect(-v, n);
    var e: vec3f; var cs = vec3f(0.0);
    let ca = max(cr * cr * cr * cr, 1e-4); let cc = 1.0 / (1.0 + tn / (ca * 0.5));
    if (gm.sheen > 0.0) {
      // varnished jacket: open to the sky, a broad bright lobe and a softer halo around it
      let o = saturate(0.25 + 1.4 * Li.vis * gm.ao) * mix(0.5, 1.0, Li.selfk);
      e = mix(Li.occ, hNeutral(envSpec(p, Rc, cr), 0.8) * Li.eg * vec3f(0.95, 1.0, 1.08), o);
      e *= 0.22 + 1.18 * smoothstep(0.0, 0.42, Rc.y);
      if (sv > 0.0 && nl > 0.0) {
        let Fs = 0.04 + 0.96 * fr5;
        let d1 = hlGGX(n, v, l, max(cr, 0.1)) * mix(0.6, 0.1 + 0.9 * cc * cc, 0.5 + 0.5 * smoothstep(0.16, 0.3, cr));
        let d2 = hlGGX(n, v, l, 0.35) * 0.07;
        cs = Fs * (d1 + d2) * Li.E * sv * gm.coat * gm.sun; cs = cs / (1.0 + cs / 8.0);
      }
      c = c * (1.0 - fc) + fc * e * hz * hz * gm.gain + cs;
    } else {
      e = hlEnv(p, Rc, cr, gm.ao);
      if (sv > 0.0 && nl > 0.0) { cs = (0.04 + 0.96 * fr5) * hlGGX(n, v, l, max(cr, 0.1)) * Li.E * sv * gm.coat * gm.sun * (0.1 + 0.9 * cc * cc); cs = cs / (1.0 + cs / 4.0); }
      c = c * (1.0 - fc) + fc * e * hz * hz * gm.gain * mix(1.0, mix(0.5, 1.2, smoothstep(-0.05, 0.45, Rc.y)), Li.hz) + cs;
    }
  }
  return clamp(c, vec3f(0.0), vec3f(30.0));
}
`;

function locoSrc() {
  const G = gear().g;
  const charts = Object.entries(CH)
    .filter(([n]) => n !== 'rods')
    .map(([n, c]) => chart(n, c, AW, AH))
    .join('\n');
  const rods = [0, 1, 2, 3]
    .map((i) =>
      chart(
        'rod' + i,
        { r: [CH.rods.r[0], CH.rods.r[1] + i * 160, CH.rods.r[2], 160], e: [-0.35, 0.3, 3.5, -0.3] },
        AW,
        AH,
      ),
    )
    .join('\n');
  //
  const gx0 = -L.main + G.xb - 0.37,
    gx1 = -L.main + G.xf + 0.27;
  const gland = -(L.cyl + L.cylLen / 2) - 0.18,
    pr0 = gland - (-L.main + G.xf),
    pr1 = gland - (-L.main + G.xb);
  return /* wgsl */ `${COMMON}${SHADE}${charts}${rods}
${Object.entries(TC)
  .map(([n, c]) => chart('t' + n, c, TW, TH))
  .join('\n')}
var<private> hA: vec3f; var<private> hG: vec2f; var<private> hO: f32; var<private> hL: f32;
fn hTap(uv: vec2f, d: f32) { let l = max(hL + d, 0.0); hA = textureSampleLevel(hlT, smc, uv, 0, l).rgb; let b = textureSampleLevel(hlT, smc, uv, 1, l).rgb; hG = (b.xy - 0.502) * 0.5 * ${U('bump')}; hO = b.z; }
const STEEL = vec3f(0.53, 0.56, 0.61);
const GREASE = vec3f(0.0045, 0.005, 0.006);
const DUST = vec3f(0.06, 0.058, 0.056);
const LIME = vec3f(0.06, 0.06, 0.06);
const SOOTC = vec3f(0.016, 0.0155, 0.015);
fn hSteel(r: f32) { gm.met = 1.0; gm.f0 = STEEL; gm.r = r; gm.gain = ${U('rod')}; gm.sun = ${U('rodSun')}; gm.cap = ${U('rodCap')}; gm.haze = 0.45; }
fn hPaint(a: f32, r: f32) { gm.alb = vec3f(a, a, a * 1.04); gm.r = r; gm.f0 = vec3f(0.04); gm.gain = ${U('paint')}; gm.sun = 0.7; }
fn hOil(w: f32) { gm.coat = max(gm.coat, 0.9 * w); gm.coatR = mix(gm.coatR, 0.12, w); gm.alb *= 1.0 - 0.4 * w; }

fn hSurf(mid: u32, sub: u32, tg: u32, sd: u32, bi: u32, q: vec3f, qn: vec3f, vp: vec3f, col: vec4f, edge: f32, px: f32) {
  gm = hm(qn); let st = -vp.x; let az = abs(vp.z); let side = select(-1.0, 1.0, vp.z >= 0.0);
  let near = 1.0 - smoothstep(0.008, 0.03, px);
  gm.ao = mix(1.0, col.a, ${U('ao')});
  hA = vec3f(0.0); hG = vec2f(0.0); hO = 1.0;
  let isWheel = (bi >= 1u && bi <= 4u) || bi == ${LB.leadWheel}u || bi == ${LB.trailWheel}u;
  let moving = bi >= ${LB.side(0)}u && bi < ${LB.side(1) + 14}u;
  let rl = (bi + 140u - ${LB.side(0)}u) % 14u;
  var g3 = vec3f(0.0);

  if (isWheel && (mid == 4u || mid == 2u)) {
    let R = select(select(${f(L.R)}, ${f(L.Rl)}, bi == ${LB.leadWheel}u), ${f(L.Rt)}, bi == ${LB.trailWheel}u);
    var w = q.xy; if (q.z < 0.0 && bi <= 4u) { w = vec2f(q.y, -q.x); }
    let rot = f32(bi) * 1.3; var wq = w * (${f(L.R)} / R);
    if (bi > 4u) { wq = vec2f(wq.x * cos(rot) - wq.y * sin(rot), wq.x * sin(rot) + wq.y * cos(rot)); }
    if (bi == 3u) { hTap(hc_wheel2(wq), hd_wheel2); } else { hTap(hc_wheel(wq), hd_wheel); }
    let out_ = qn.z * sign(q.z); let rad = length(q.xy); let wz = abs(q.z) - ${f(RAIL_C)};
    let fr = smoothstep(0.3, 0.85, out_);
    let far = 1.0 - near;
    if (mid == 4u) {
      gm.met = 1.0; gm.gain = ${U('rod')} * ${U('tyre')} * mix(1.0, ${U('farGear')}, far); gm.sun = ${U('rodSun')} * 3.0; gm.cap = ${U('rodCap')} * 1.3; gm.haze = 0.25;
      gm.tang = normalize(vec3f(-q.y, q.x, 0.0) + 1e-5);
      if (sub == 1u) {
        // turned side face, scored and dusty toward the bore; a bright worn lip where it meets the tread
        let th = select(${f(WHEEL.tyre)}, 0.07, bi > 4u); let t = (R - rad) / th;
        let ew = max(0.24, px / th);
        let lip = (1.0 - smoothstep(ew * 0.7, ew * 1.2, t + (hA.z - 0.5) * 0.15)) * mix(1.0, 0.24 / ew, 0.5) * step(0.3, out_);
        gm.f0 = STEEL * mix(0.55, 1.1, lip); gm.r = mix(0.34, 0.16, lip); gm.aniso = 0.5;
        gm.gain *= mix(0.3, 1.6, lip);
        hlCover(vec3f(0.014, 0.014, 0.015) * (0.7 + 0.6 * hA.z), 0.7, (1.0 - lip) * mix(0.65, 0.92, smoothstep(0.3, 1.0, t + (hA.z - 0.5) * 0.6)));
        if (out_ < 0.3) { gm.cov = 0.9; }
        // the lip rolls over toward the tread
        gm.n = normalize(qn + vec3f(q.xy / max(rad, 1e-3), 0.0) * (1.0 - saturate(t / ew)) * 0.6 * step(0.3, out_));
      } else {
        // running band polished by the rail
        let worn = select(1.0 - smoothstep(0.04, 0.07, wz), 0.8, sub == 2u);
        gm.f0 = STEEL * 1.1; gm.r = mix(0.35, 0.16, worn); gm.aniso = 0.6; gm.gain *= 1.4;
        hlCover(vec3f(0.03, 0.026, 0.022), 0.7, (1.0 - worn) * 0.8);
      }
      gm.ao = max(gm.ao, 0.85);
      return;
    }
    // painted cast centre under an oily sheen
    hPaint(0.007 * ${U('wheel')}, 0.6); gm.alb *= vec3f(0.85, 1.0, 1.25);
    gm.f0 = vec3f(0.015); gm.sheen = 1.0; gm.coat = 0.6; gm.coatR = 0.22; gm.gain = 0.6 * ${U('wheel')} * ${U('wOil')}; gm.sun = 0.6 * ${U('wOil')}; gm.fill = 0.75;
    gm.ao = min(gm.ao, mix(1.0, hO, 0.8 * fr));
    // flanks fall away into the depth of the casting
    let deep = saturate((${f(WHEEL.face)} - wz) / 0.13);
    gm.ao *= mix(1.0, 0.3, deep * (1.0 - 0.6 * fr));
    if (tg == ${k('spoke')}) { gm.coat = 0.8; gm.coatR = 0.22; gm.gain *= 1.3; }
    if (tg == ${k('rim')}) { gm.coat = 0.8; gm.gain *= 1.2; }
    if (tg == ${k('weight')}) { // crowned casting face
      let rr = (rad - (R - 0.27)) / 0.14; g3 = -vec3f(q.xy / max(rad, 1e-3), 0.0) * clamp(rr, -1.0, 1.0) * 0.2 * fr; gm.gain *= 0.7; }
    // brake dust and grime toward the rim, in crisp patches
    let grime = smoothstep(0.35, 0.6, hA.x + (hA.z - 0.5) * 0.4) * fr;
    hlCover(vec3f(0.016, 0.015, 0.015), 0.8, grime * 0.6);
    gm.coat *= 1.0 - gm.cov;
    hOil(hA.y); gm.gain *= 1.0 + 1.2 * hA.y; gm.alb *= 1.0 - 0.5 * hA.y;
    if (tg == ${k('hub')}) { hlCover(vec3f(0.012, 0.0105, 0.0095), 0.6, 0.5 * smoothstep(0.3, 0.7, hA.z)); }
    if (bi > 4u) { gm.coat *= 0.7; }
    if (q.z * qn.z > 0.0) { var gg = hG; if (q.z < 0.0 && bi <= 4u) { gg = vec2f(-gg.y, gg.x); } g3 += vec3f(gg * 0.6, 0.0); }
    gm.n = normalize(qn - g3);
    return;
  }

  if (mid == 3u || mid == 21u) {
    let face = smoothstep(0.5, 0.9, abs(qn.z));
    hSteel(0.3);
    var u = q.xy; var tu = vec3f(1, 0, 0); var tv = vec3f(0, -1, 0);
    var grease = 0.0; var pol = 0.0; var slide = 0.0;
    let cham = saturate(1.0 - abs(abs(qn.z) - 0.7) * 3.5);
    if (moving || tg == ${k('slide')}) { gm.gain *= mix(1.0, ${U('farGear')}, 1.0 - near); }
    if (moving) {
      if (rl <= 3u) {
        switch rl { case 0u: { hTap(hc_rod0(u), hd_rod0); } case 1u: { hTap(hc_rod1(u), hd_rod1); } case 2u: { hTap(hc_rod2(u), hd_rod2); } default: { hTap(hc_rod3(u), hd_rod3); } }
        // each flange is crowned on its own, so that a band of sky runs along it
        let hd = select(0.104, mix(0.152, 0.108, saturate((u.x - 0.3) / 2.92)), rl == 3u);
        let fl = select(0.104 * 0.36, 0.05, rl == 3u);
        let yy = (abs(u.y) - (hd - fl * 0.5)) / (fl * 0.5) * sign(u.y);
        let onFl = select(0.0, 1.0, sub == 0u);
        g3.y = -mix(clamp(u.y / (hd * 1.6), -1.0, 1.0) * 0.25, clamp(yy, -1.0, 1.0) * ${U('crown')}, onFl) * face;
        gm.aniso = 0.4 * face * onFl;
        grease = max(hA.y, 0.15 + 0.3 * hA.z); pol = hA.x * 0.7; gm.gain *= 1.15;
        if (sub == 3u && tg != ${k('machined')}) { grease = max(grease, 0.8 + 0.2 * hA.z); }
      } else if (rl == ${SB.xhead}u) {
        hTap(hc_xhead(u), hd_xhead); grease = max(hA.y * 0.75, 0.3); pol = hA.x * 0.6; gm.gain *= 0.8; gm.r = 0.36;
        g3.y = -clamp(u.y / 0.15, -1.0, 1.0) * 0.3 * face;
        if (abs(u.y) > ${f(L.guide - 0.065)} && u.x < 0.3) { grease *= 0.5; pol = max(pol, 0.5); }
      } else {
        if (rl == ${SB.lever}u) { u = vec2f(-q.y, q.x); tu = vec3f(0, -1, 0); tv = vec3f(-1, 0, 0); }
        let o = fract(vec2f(f32(rl) * 0.37, f32(rl) * 0.61));
        hTap(hc_detail(abs(fract((u + vec2f(0.0, q.z)) / vec2f(1.2, 1.0) * 0.5 + o) * 2.0 - 1.0) * vec2f(1.2, 1.0)), hd_detail);
        hO = 1.0; hG = vec2f(0.0);
        var L2 = vec2f(9.0, 0.05);
        switch rl { ${[
          [SB.ecc, G.Lecc, 0.046 * 1.3 * 1.05],
          [SB.radius, G.Lr, 0.04 * 1.3 * 1.05],
          [SB.lever, G.a + G.b, 0.05],
          [SB.union, G.Lu, 0.034 * 1.3 * 1.05],
          [SB.lift, G.Llift, 0.032 * 1.3 * 1.05],
          [SB.arm, G.Larm, 0.042 * 1.3 * 1.05],
        ]
          .map(([i, l, h]) => `case ${i}u: { L2 = vec2f(${f(l)}, ${f(h)}); }`)
          .join(' ')} default: {} }
        let dp = min(length(u), length(u - vec2f(L2.x, 0.0)));
        grease = max(hA.y * 0.7, 1.0 - smoothstep(0.1, 0.3, dp + (hA.z - 0.5) * 0.15)); pol = hA.x * 0.5;
        if (L2.x < 5.0) { g3 = -tv * clamp(u.y / L2.y, -1.0, 1.0) * -${U('crown')} * face; gm.aniso = 0.3 * face; gm.tang = tu; }
        else { grease = max(grease, 0.55); gm.gain *= 0.7; }
        gm.gain *= 0.6; gm.sun *= 0.6; pol *= 0.6; grease = max(grease, 0.3);
      }
      gm.ao = min(gm.ao, mix(1.0, hO, face));
      gm.r = 0.26 + (hA.z - 0.5) * 0.12;
      if (tg == ${k('web')} || sub == 5u) { gm.r = 0.4; gm.f0 *= 0.6; grease = max(grease, 0.7 + 0.3 * hA.z); gm.ao *= 0.6; pol = 0.0; g3 = vec3f(0.0); }
      else if (tg == ${k('edge')}) { pol = 1.0; grease *= 0.35; }
      else { pol = max(pol, max(edge, cham) * 0.8); }
      if (sub == 1u) { grease = max(grease, 0.4); }
      if (tg == ${k('key')}) { grease *= 0.6; pol = max(pol, 0.4); }
      if (tg == ${k('machined')}) { grease *= 0.45; pol = 0.6; }
      if (sub == 2u) {
        // piston rod: mirror bright where it runs through the gland
        slide = 1.0; if (rl == ${SB.xhead}u) { slide = smoothstep(${f(pr0 - 0.05)}, ${f(pr0 + 0.05)}, q.x); }
        grease = (1.0 - slide) * 0.7; g3 = vec3f(0.0); pol = slide;
      } else { g3 += (tu * hG.x + tv * hG.y) * face * 0.4; }
    } else {
      hTap(hc_detail(abs(fract(vec2f(vp.x, vp.y + vp.z) / vec2f(2.4, 2.0)) * 2.0 - 1.0) * vec2f(1.2, 1.0)), hd_detail);
      gm.r = 0.34 + (hA.z - 0.5) * 0.12;
      grease = hA.y * 0.7; pol = max(edge, cham) * 0.6;
      if (tg == ${k('slide')} || sub == 2u) {
        // slide bars: polished over the path the slippers sweep
        slide = select(1.0, smoothstep(${f(gx0 - 0.04)}, ${f(gx0 + 0.08)}, vp.x) * (1.0 - smoothstep(${f(gx1 - 0.08)}, ${f(gx1 + 0.04)}, vp.x)), tg == ${k('slide')});
        grease = (1.0 - slide) * 0.8 + hA.y * 0.15; pol = slide;
        let gy = (abs(vp.y - ${f(L.R)}) - ${f(L.guide + 0.025)}) / 0.025 * sign(vp.y - ${f(L.R)});
        if (tg == ${k('slide')}) { g3.y = -clamp(gy, -1.0, 1.0) * ${U('crown')} * face; }
      } else if (tg == ${k('guide')}) { grease = max(grease, 0.75); gm.r = 0.38; pol *= 0.5; }
      else if (tg == ${k('band')}) { gm.f0 = STEEL * 0.6; gm.r = 0.32; gm.gain *= 0.4; grease = 0.25; hlCover(SOOTC, 0.8, smoothstep(3.3, 3.9, vp.y) * 0.7); }
      else if (tg == ${k('rail')} || tg == ${k('grab')}) { gm.r = 0.3; grease = 0.15; gm.gain *= 0.55; }
      else if (tg == ${k('machined')} || tg == ${k('key')}) { gm.r = 0.28; grease = max(grease * 0.6, 0.35); gm.gain *= 0.6; }
      else if (tg == ${k('lube')}) { gm.gain *= 0.5; gm.sun *= 0.5; pol *= 0.5; grease = 0.35 + 0.3 * hA.y; }
      else { gm.gain *= 0.7; grease = max(grease, 0.4); if (mid == 21u) { gm.r = 0.5; } }
      if (isWheel) { grease = max(grease, select(0.6, 0.7, sub == 3u)); gm.gain *= 0.8; if (tg == ${k('machined')}) { grease = 0.95; gm.gain *= 0.4; } }
    }
    pol = saturate(pol) * (1.0 - 0.8 * saturate(grease));
    gm.r = mix(gm.r + 0.05, 0.2, pol); gm.f0 = mix(gm.f0 * 0.85, vec3f(0.62, 0.65, 0.7), pol);
    gm.gain *= 1.0 + ${U('glint')} * pol; gm.sun *= 1.0 + 3.0 * pol; gm.haze = mix(0.4, 0.15, pol); gm.cap *= 1.0 + pol;
    if (slide > 0.0) { gm.r = mix(gm.r, 0.12 + (hA.z - 0.5) * 0.04, slide); gm.aniso = 0.6; gm.gain *= mix(1.0, 0.85, slide); g3 *= 1.5; }
    // thin oil film at the fringe, caked grease in the core
    // at a distance the bright steel has to carry the gear
    grease *= mix(0.6, 1.0, near);
    let film = smoothstep(0.1, 0.5, grease); let cake = smoothstep(0.5, 0.8, grease);
    gm.f0 *= mix(1.0, 0.5, film);
    hlCover(mix(GREASE, vec3f(0.013, 0.0115, 0.0105), smoothstep(0.4, 0.8, hA.z) * 0.8), 0.6, cake * 0.92);
    gm.coat = film * mix(0.5, 0.4, cake); gm.coatR = 0.16; gm.sun = mix(gm.sun, 0.3, cake); gm.gain *= mix(1.0, 0.6, cake); gm.fill = mix(1.0, 0.7, cake);
    gm.n = normalize(qn - (g3 - qn * dot(g3, qn)));
    return;
  }

  if (mid == 5u || mid == 16u) {
    gm.met = 1.0; gm.haze = 0.4; gm.gain = ${U('brass')}; gm.sun = 0.3; gm.cap = 1.2;
    if (mid == 5u) { gm.f0 = select(vec3f(0.91, 0.74, 0.42), vec3f(0.62, 0.46, 0.26), sub == 1u); gm.r = select(0.22, 0.34, sub == 1u); }
    else { gm.f0 = vec3f(0.42, 0.3, 0.25); gm.r = 0.42; gm.gain *= 0.45; gm.sun = 0.15; gm.cap = 0.6; hlCover(vec3f(0.03, 0.022, 0.018), 0.6, 0.35); }
    if (tg == ${k('bright')}) { gm.gain *= 1.6; }
    if (moving) { hlCover(GREASE, 0.5, 0.6); gm.gain *= 0.6; }
    hlCover(vec3f(0.05, 0.04, 0.03), 0.7, (1.0 - smoothstep(0.4, 0.8, col.a)) * 0.6);
    return;
  }

  // ---- body
  let dy = vp.y - ${f(L.boilerY)};
  let arc = select(1.5708 - dy, atan2(az, dy), dy >= 0.0);
  let onShell = tg == ${k('shell')} || tg == ${k('fire')} || tg == ${k('stay')} || (tg == ${k('seam')} && vp.y > 1.6 && st > ${f(L.sbBack - 2.6)} && az < 1.1 && !(vp.y < 1.7));
  if (onShell && (mid == 0u || mid == 1u)) {
    hTap(hc_shell(vec2f(st, arc)), hd_shell);
    let tdir = select(vec3f(0, -1, 0), vec3f(0, -sin(arc), cos(arc) * side), dy >= 0.0);
    g3 = vec3f(-1, 0, 0) * hG.x + tdir * hG.y;
    gm.ao = min(gm.ao, mix(1.0, hO, ${U('ao')}));
    if (mid == 0u) {
      let ci = min(sd, 4u); var gl = array<f32, 5>(${SHEETS.map((s) => f(s[0])).join(', ')});
      let gs = select(gl[ci], 0.8, st > ${f(L.barrelBack)});
      hPaint(0.006 * ${U('jacket')}, 0.6);
      gm.f0 = vec3f(0.012); gm.coat = 1.0; gm.sheen = 1.0; gm.coatR = ${U('jR')} / gs; gm.gain = ${U('jEnv')} * ${U('gloss')} * gs * mix(1.0, ${U('farGloss')}, 1.0 - near); gm.sun = ${U('jSun')};
      // soot and heat dull the gloss
      gm.coat *= 1.0 - 0.65 * hA.z; gm.coatR += 0.22 * hA.z; gm.gain *= 1.0 - 0.25 * hA.z;
      hlCover(SOOTC * 0.8, 0.85, hA.z * 0.5);
      hOil(hA.y);
      hlCover(LIME * ${U('lime')}, 0.85, hA.x * 0.6);
      gm.coat *= 1.0 - 0.9 * hA.x;
    } else {
      hGraphite(1.0);
      if (tg == ${k('fire')} || (st > ${f(L.barrelBack)})) { gm.alb *= 0.8; gm.r = 0.6; gm.coat = 0.2; gm.coatR = 0.3; }
      hlCover(SOOTC * 1.5, 0.9, hA.z * 0.6);
      hOil(hA.y * 0.7);
      hlCover(LIME * ${U('lime')}, 0.85, hA.x * 0.55);
      if (tg == ${k('stay')}) { gm.alb *= 1.25; g3 = vec3f(0.0); }
    }
    gm.n = normalize(qn - (g3 - qn * dot(g3, qn)));
    return;
  }
  if (mid == 1u) {
    hGraphite(1.0);
    if (sub == 2u) { // stack
      let s = smoothstep(4.1, 4.6, vp.y); hlCover(SOOTC * 1.4, 0.9, 0.25 + 0.6 * s);
    } else if (tg == ${k('door')} || tg == ${k('ring')} || tg == ${k('dog')}) {
      hTap(hc_door(vec2f(vp.z, dy)), hd_door);
      gm.ao = min(gm.ao, mix(1.0, hO, 0.9)); gm.fill = ${U('front')} * ${U('door')};
      gm.alb = vec3f(0.04, 0.041, 0.044); gm.gain = 1.4; gm.r = 0.5; gm.f0 = vec3f(0.05);
      // burnished graphite on the dish, darker ring, worn dogs
      if (tg == ${k('door')}) { gm.coat = 0.7; gm.coatR = 0.28; gm.sheen = 1.0; }
      if (tg == ${k('dog')}) { gm.alb = vec3f(0.075, 0.075, 0.078); gm.r = 0.4; gm.f0 = vec3f(0.07); gm.coat = 0.6; gm.coatR = 0.25; }
      if (tg == ${k('ring')}) { gm.alb = vec3f(0.026, 0.027, 0.029); }
      hlCover(SOOTC * 1.5, 0.9, hA.z * 0.6);
      hlCover(vec3f(0.1), 0.9, hA.x * 0.4);
      if (tg != ${k('dog')}) { g3 = vec3f(0, -hG.y, hG.x); }
    }
    gm.n = normalize(qn - (g3 - qn * dot(g3, qn)));
    return;
  }
  if (mid == 0u) {
    hPaint(0.008 * ${U('jacket')}, 0.6); gm.f0 = vec3f(0.015); gm.coat = 0.9; gm.coatR = 0.18; gm.sheen = 1.0; gm.gain = ${U('gloss')} * ${U('jEnv')} * 0.6 * mix(1.0, ${U('farGloss')}, 1.0 - near); gm.sun = 0.8;
    if ((tg == ${k('lag')} || tg == ${k('seam')}) && vp.y < 1.7 && st < 5.0) {
      let chest = vp.y > ${f(L.R + 0.36)};
      let c = vec2f(vp.y - select(${f(L.R)}, ${f(L.R + 0.58)}, chest), az - select(${f(L.cylZ)}, ${f(L.cylZ - 0.02)}, chest));
      let a = atan2(-c.x, c.y); let x = vp.x + ${f(L.cyl)};
      if (chest) { hTap(hc_chest(vec2f(x, a)), hd_chest); } else { hTap(hc_cyl(vec2f(x, a)), hd_cyl); }
      gm.ao = min(gm.ao, hO); gm.coatR = 0.2;
      gm.coat *= 1.0 - 0.5 * hA.z;
      hOil(hA.y);
      hlCover(vec3f(0.035, 0.034, 0.033), 0.9, hA.x * 0.6); gm.coat *= 1.0 - hA.x;
      g3 = vec3f(hG.x, 0, 0) + vec3f(0, -cos(a), -sin(a) * side) * hG.y;
    } else if (tg == ${k('dome')}) {
      let s = smoothstep(0.2, 0.9, qn.x) * 0.6 + smoothstep(0.5, 0.95, qn.y) * 0.5; gm.coat *= 1.0 - 0.7 * s; gm.coatR += 0.2 * s;
    } else if (sub == 2u) {
      gm.coat = 0.6; gm.coatR = 0.26; gm.alb = vec3f(0.012); gm.gain *= 0.5;
      if (abs(qn.z) > 0.7 && az > 1.4) { hTap(hc_cab(vec2f(st, vp.y)), hd_cab); gm.ao = min(gm.ao, hO); gm.coat *= 1.0 - 0.7 * hA.z; hlCover(DUST * 0.7, 0.85, hA.x * 0.6); hOil(hA.y); g3 = vec3f(-hG.x, -hG.y, 0); }
      if (tg == ${k('trim')}) { gm.alb *= 1.6; gm.coat = 0.8; }
    } else if (tg == ${k('lag')}) { gm.coatR = 0.2; }
    gm.n = normalize(qn - (g3 - qn * dot(g3, qn)));
    return;
  }
  if (mid == 9u) { gm.alb = vec3f(0.012, 0.011, 0.01); gm.r = 0.08; gm.f0 = vec3f(0.05); gm.gain = 1.2; return; }
  if (mid == 15u) { gm.alb = select(vec3f(0.06, 0.055, 0.05), vec3f(0.1, 0.07, 0.045), sub == 2u) * col.rgb; gm.r = 0.7; gm.fill = 2.5; gm.ao = 1.0;
    return; }
  if (mid == 18u) { gm.alb = vec3f(0.018); gm.r = 0.95; return; }
  if (mid == 11u) { gm.alb = vec3f(0.025); gm.r = 0.6; return; }
  if (mid == 13u || mid == 7u) { gm.alb = vec3f(0.12, 0.1, 0.08) * col.rgb; gm.r = 0.85; return; }
  if (mid == 20u) { gm.alb = vec3f(0.06, 0.03, 0.018); gm.r = 0.45; return; }

  // ---- painted and bare ironwork
  let up = smoothstep(0.5, 0.9, qn.y);
  hTap(hc_side(vec2f(st, vp.y)), hd_side);
  let outer = smoothstep(0.6, 1.0, az) * select(0.0, 1.0, bi == 0u);
  let oil = hA.y * outer; let lime = hA.x * outer; let dust = hA.z;
  switch tg {
    case ${k('red')}: { gm.alb = vec3f(0.2, 0.03, 0.02); gm.r = 0.45; gm.coat = 0.3; gm.coatR = 0.25; gm.fill = ${U('front')}; if (vp.y < 1.5) { gm.alb = vec3f(0.13, 0.03, 0.02); hlCover(DUST, 0.85, dust * 0.5); } return; }
    case ${k('letter')}: { gm.alb = vec3f(0.62, 0.5, 0.3); gm.r = 0.4; gm.fill = 1.5 * ${U('front')}; return; }
    case ${k('lining')}: { gm.alb = vec3f(0.4, 0.28, 0.1); gm.r = 0.4; return; }
    case ${k('bright')}: { gm.alb = vec3f(0.12, 0.118, 0.115); gm.r = 0.5; gm.fill = ${U('front')}; hlCover(DUST, 0.85, 0.3 + dust * 0.3); return; }
    case ${k('roof')}: { gm.alb = vec3f(0.06, 0.024, 0.018); gm.r = 0.65; let s = (1.0 - smoothstep(0.2, 1.3, az)) * (1.0 - smoothstep(12.0, 14.5, st) * 0.6); hlCover(SOOTC * 1.5, 0.9, s * 0.6 * up); return; }
    case ${k('awning')}: { gm.alb = vec3f(0.2, 0.17, 0.12); gm.r = 0.9; gm.f0 = vec3f(0.02); hlCover(SOOTC * 2.0, 0.9, 0.3); return; }
    case ${k('sashwood')}: { gm.alb = vec3f(0.16, 0.08, 0.035); gm.r = 0.5; gm.coat = 0.4; return; }
    case ${k('lagged')}: { // cloth-wrapped, painted lagging
      gm.alb = vec3f(0.022, 0.023, 0.025); gm.r = 0.8; gm.f0 = vec3f(0.03);
      let wrap = sin((vp.x + vp.y * 0.7 + vp.z * 0.5) * 60.0) * near; gm.alb *= 1.0 + 0.12 * wrap;
      hlCover(SOOTC * 0.7, 0.9, 0.3 + 0.3 * up); hOil(oil * 0.5); return; }
    default: {}
  }
  if (mid == 17u) {
    // blackened iron: dark oxide with a dull sheen, burnished on arrises
    hPaint(0.012, 0.5); gm.f0 = vec3f(0.035); gm.coat = 0.25 + 0.4 * edge; gm.coatR = 0.3; gm.gain *= 0.6; gm.sun = 0.5;
    if (sub == 1u) { gm.alb = vec3f(0.022, 0.017, 0.014); gm.coat = 0.0; gm.r = 0.75; }
    if (tg == ${k('cool')}) { gm.alb = vec3f(0.008); gm.f0 = vec3f(0.02); gm.coat = 0.3; gm.coatR = 0.32; gm.gain *= 0.6; gm.sun = 0.3; }
    if (tg == ${k('nut')}) { gm.alb = vec3f(0.02); gm.coat = 0.5; }
    if (tg == ${k('shoe')}) { gm.alb = vec3f(0.025, 0.021, 0.019); }
  } else {
    hPaint(0.011, 0.55); gm.f0 = vec3f(0.025); gm.coat = 0.3; gm.coatR = 0.28; gm.gain *= 0.6;
    if (sub == 2u) { gm.alb = max(col.rgb * col.rgb, vec3f(0.02)); }
    if (tg == ${k('cover')} || tg == ${k('pump')}) { gm.alb = vec3f(0.018); gm.coat = 0.5; gm.coatR = 0.22; }
    if (tg == ${k('board')}) { gm.coat = 0.2; }
    if (tg == 21u) { gm.alb = vec3f(0.05); gm.fill = ${U('front')}; gm.coat = 0.5; }
    // chipped arrises show burnished iron
    if (edge > 0.3 && tg != ${k('board')}) { gm.alb = mix(gm.alb, vec3f(0.035), edge * 0.6); gm.coat = max(gm.coat, 0.6 * edge); }
  }
  if (vp.y < ${f(L.runY)} && st > ${f(L.cyl + 0.7)} && st < ${f(L.cabFront)}) { gm.fill = 0.7; gm.gain *= 0.7; gm.sun *= 0.6; gm.alb *= vec3f(0.7, 0.8, 0.95); }
  if (st < ${f(L.cyl - 0.6)} && vp.y < 2.3) { gm.fill = max(gm.fill, ${U('front')}); gm.alb *= 1.3; }
  // dust on upward faces and low down
  let dk = saturate(up * 0.15 * smoothstep(0.5, 0.9, col.a) * step(${f(L.runY - 0.05)}, vp.y) + dust * 0.2) * (1.0 - oil);
  hlCover(DUST * 0.6, 0.85, dk);
  gm.coat *= 1.0 - dk;
  hlCover(LIME, 0.85, lime * 0.6);
  hOil(max(oil * 0.6, select(0.0, 0.5, sub == 2u && mid == 17u)));
  if (moving || isWheel) { hOil(0.6); }
  return;
}
fn hGraphite(s: f32) { gm.alb = vec3f(0.016, 0.0175, 0.02) * ${U('smoke')} * s * mix(1.0, 0.75, smoothstep(0.012, 0.03, exp2(hL))); gm.r = 0.62; gm.f0 = vec3f(0.03, 0.031, 0.034); gm.gain = 0.6; gm.sun = 0.6; }

// ---- tender
fn hTender(mid: u32, sub: u32, tg: u32, sd: u32, bi: u32, q: vec3f, qn: vec3f, vp: vec3f, col: vec4f, edge: f32, px: f32) {
  gm = hm(qn); let st = -vp.x; let h = fract(f32(sd) * 0.618 + 0.13);
  gm.ao = mix(1.0, col.a, ${U('ao')}); hA = vec3f(0.0); hG = vec2f(0.0); hO = 1.0;
  let tk = ${U('tender')};
  if (mid == 6u) {
    // coal: fresh fracture faces glint, others carry dust
    let fresh = step(0.5, fract(h * 7.31)) * select(0.25, 1.0, tg == 1u);
    gm.alb = vec3f(0.016, 0.016, 0.0165) * (0.8 + 0.5 * h); gm.r = mix(0.75, 0.3, fresh); gm.f0 = vec3f(0.05);
    gm.coat = fresh * ${U('coal')}; gm.coatR = max(0.14, min(0.1 + px * 5.0, 0.3)); gm.gain = 1.3; gm.ao = mix(0.5, 1.0, gm.ao) * select(0.7, 1.0, tg == 1u);
    return;
  }
  if (mid == 4u) {
    hSteel(0.3); gm.gain *= ${U('tyre')};
    let lip = select(0.8, 1.0 - smoothstep(0.012, 0.03 + px, 0.42 - length(q.xy)), sub == 1u);
    hlCover(vec3f(0.02), 0.6, (1.0 - lip) * 0.85); return;
  }
  if (mid == 3u || mid == 21u) { hSteel(0.32); gm.gain *= 0.7; hlCover(GREASE, 0.6, select(0.25, 0.6, mid == 21u)); return; }
  if (mid == 5u) { gm.met = 1.0; gm.f0 = vec3f(0.62, 0.46, 0.26); gm.r = 0.34; gm.gain = ${U('brass')}; gm.sun = 0.3; gm.cap = 2.0; return; }
  if (mid == 18u || mid == 11u) { gm.alb = vec3f(0.015); gm.r = 0.8; return; }
  hPaint(0.011 * tk, 0.6); gm.alb *= vec3f(0.92, 1.0, 1.1); gm.f0 = vec3f(0.015); gm.coat = 0.8; gm.coatR = 0.2; gm.sheen = 1.0; gm.gain = 1.2 * ${U('tGloss')}; gm.sun = 0.5;
  if (mid == 8u) {
    if (tg == ${k('board')}) {
      let gr = noise3(vec3f(vp.x * 0.3 + vp.z * 0.3, vp.y * 9.0, h)).x;
      gm.alb = vec3f(0.05, 0.045, 0.04) * (0.7 + 0.6 * gr) * (0.8 + 0.4 * h); gm.r = 0.85; gm.coat = 0.0; gm.f0 = vec3f(0.03);
      hlCover(SOOTC, 0.9, 0.4 * smoothstep(0.4, 0.7, noise3(vp * 0.8).y)); return;
    }
    var g3 = vec3f(0.0);
    if (abs(qn.y) > 0.7 && st > 5.6) { tTap(hc_tdeck(vec2f(st, vp.z)), hd_tdeck); g3 = vec3f(-hG.x, 0, hG.y); }
    else if (abs(qn.x) > 0.7) { tTap(hc_tend(vec2f(vp.z, vp.y)), hd_tend); g3 = vec3f(0, -hG.y, hG.x); }
    else { tTap(hc_ttank(vec2f(st, vp.y)), hd_ttank); g3 = vec3f(-hG.x, -hG.y, 0); }
    gm.coat = 0.75 + 0.25 * h; gm.coatR = 0.17 + 0.07 * h; gm.gain *= 0.85 + 0.3 * h;
    // each plate bellies between its seams and so carries its own sweep of sky
    if (abs(qn.z) > 0.7 && vp.y < ${f(TANK.y1)}) { let fy = select((vp.y - ${f((TANK.lap + TANK.y1) / 2)}) / 0.42, (vp.y - ${f((TANK.lap + TANK.y0) / 2)}) / 0.27, vp.y < ${f(TANK.lap)}); g3.y -= clamp(fy, -1.0, 1.0) * 0.08; }
    if (tg == ${k('seam')} || tg == ${k('stay')}) { gm.alb *= 2.2; gm.coat = 1.0; gm.gain *= 2.0; g3 = vec3f(0.0); }
    if (tg == ${k('deck')}) { gm.coat = 1.0; }
    gm.ao = min(gm.ao, hO);
    // road dust, coal dust, water streaks
    let td = hA.x * ${U('tDust')};
    hlCover(DUST * 0.7, 0.85, td * 0.5); gm.coat *= 1.0 - td;
    hlCover(SOOTC * 0.6, 0.9, hA.z * 0.7); gm.coat *= 1.0 - 0.8 * hA.z;
    hlCover(LIME * 0.6, 0.7, hA.y * 0.4); gm.coat = max(gm.coat, hA.y); gm.coatR = mix(gm.coatR, 0.1, hA.y);
    gm.n = normalize(qn - (g3 - qn * dot(g3, qn)));
    return;
  }
  gm.alb = vec3f(0.016); gm.coat = 0.4 + 0.4 * edge; gm.coatR = 0.25; gm.gain *= 0.6;
  if (tg == ${k('cover')} || tg == ${k('clamp')}) { gm.alb = vec3f(0.03); gm.coat = 0.8; }
  if (mid == 17u && sub == 1u) { gm.alb = vec3f(0.022, 0.017, 0.014); gm.coat = 0.0; }
  if (tg == ${k('box')}) { hOil(0.6); }
  if (vp.y < 1.3) { hlCover(DUST * 0.5, 0.85, 0.25); }
}
fn tTap(uv: vec2f, d: f32) { let l = max(hL + d, 0.0); hA = textureSampleLevel(hlD, smc, uv, 0, l).rgb; let b = textureSampleLevel(hlD, smc, uv, 1, l).rgb; hG = (b.xy - 0.502) * 0.5 * ${U('bump')}; hO = b.z; }

fn hlMain(i: VO, ng: vec3f, kv: f32) -> vec3f {
  let mid = i.mat.x; let sub = i.mat.y; let tg = i.mat.z;
  let H = rlV(i.bi.y); let B = bn[i.bi.x]; let Rv = bn[i.bi.z]; let bi = i.bi.x - i.bi.z;
  let px = matPx(i.wp); hL = log2(px);
  let qn = normalize(i.ln); let vn = rlXi(Rv, ng);
  let tender = i.bi.y == 1u;
  if (tender) { hTender(mid, sub, tg, i.mat.w, bi, i.lp.xyz, qn, i.vp, i.col, i.lp.w, px); }
  else { hSurf(mid, sub, tg, i.mat.w, bi, i.lp.xyz, qn, i.vp, i.col, i.lp.w, px); }
  gm.n = normalize(rlXd(B, gm.n)); gm.tang = rlXd(B, gm.tang);
  var t = rlTransfer(H, i.vp, vn);
  let wheelC = mid == 2u && sub == 3u; let steel = mid == 3u || mid == 4u;
  let st = -i.vp.x;
  if (wheelC || mid == 4u) { let held = mix(0.3, 0.55, smoothstep(0.2, 0.9, vn.z * sign(i.vp.z) + 0.4 * max(vn.y, 0.0))); t.vis = max(t.vis, held); t.bent = normalize(mix(t.bent, vn, 0.6)); }
  if (mid == 3u) { t.vis = max(t.vis, 0.6); t.bent = normalize(mix(t.bent, vn, 0.7)); }
  if (tg == ${k('kit')} || tg == ${k('pump')}) { t.vis = max(t.vis, 0.4); }
  let below = (1.0 - smoothstep(1.2, 2.15, i.vp.y)) * select(select(1.0, 0.3, wheelC || tg == ${k('kit')}), 0.0, steel) * 0.7 * select(step(${f(L.cyl - 0.3)}, st), 0.5, tender);
  t.vis *= 1.0 - 0.5 * below; t.bounce *= 1.0 - 0.6 * below;
  let E = rlEnv(i.bi.y, i.wp, i.vp);
  // light balance carried over from the earlier build
  let lw = mix(0.25, 1.0, 1.0 - smoothstep(0.008, 0.02, px));
  let keyd = normalize(vec3f(rlSunDir().x, 0.8, rlSunDir().z));
  let kd = 1.0 + 0.3 * lw * (dot(ng, keyd) * 1.4 - 0.3);
  let od = mix(1.0, mix(0.55, 1.15, smoothstep(0.15, 0.7, t.vis)), lw);
  let nose = select(1.0 - smoothstep(${f(L.sbFront + 0.6)}, ${f(L.cyl - 0.3)}, st), 0.0, tender);
  let la = mix(mix(1.0, 0.6, lw) * max(kd, 0.2) * od, 1.0, nose);
  let gl = dot(ng, rlSunDir()); var sv = 0.0;
  if (gl > -0.12 && E.sun > 0.0) { sv = rlSun(i.wp + ng * ((0.03 + 0.06 * (1.0 - saturate(gl * 2.0))) * (1.0 + 2.0 * smoothstep(0.01, 0.06, px))), ng, E.sun); }
  sv = mix(sv, smoothstep(0.15, 0.85, sv / max(E.sun, 1e-3)) * E.sun, lw);
  let F = field(i.wp); Li.v = normalize(rlCam() - i.wp); Li.l = rlSunDir(); Li.E = rlSunE() * mix(1.0, 1.3, lw);
  Li.sv = sv * mix(0.55, 1.0, smoothstep(0.1, 0.6, t.vis)) * (1.0 - 0.4 * below);
  let avg = fieldM(F); Li.avg = avg; Li.up = fieldE(F, vec3f(0, 1, 0));
  Li.amb = (rlLightIn(F, rlXd(Rv, t.bent), avg, E.sun, t) + E.bounce * (t.vis * saturate(0.4 + 0.55 * dot(ng, E.bdir))) * mix(1.0, 0.6, lw)) * la * ${U('fill')};
  Li.hz = lw * (1.0 - nose); Li.vis = saturate(t.vis * 1.3); Li.bent = rlXd(Rv, t.bent); Li.kv = kv; Li.eg = E.gain;
  Li.occ = avg * vec3f(0.05, 0.048, 0.046) + Li.amb * 0.05;
  // the engine in its own reflections: running board overhead, wheels and frame inboard, its shadow on the ground
  let R = rlXi(Rv, reflect(-Li.v, gm.n)); var sk = 1.0;
  let soft = 0.05 + gm.r * 0.4;
  if (!tender && i.vp.y < ${f(L.runY)} && st > ${f(L.sbFront)} && st < ${f(L.cabFront)}) {
    let az = abs(i.vp.z); let rz = R.z * sign(i.vp.z);
    if (R.y > 0.01) { let zh = az + rz * (${f(L.runY)} - i.vp.y) / R.y; sk *= smoothstep(1.42 - soft, 1.42 + soft, zh); }
    if (rz < -0.01 && az > 0.85) { let yh = i.vp.y + R.y * (az - 0.8) / -rz; sk *= 1.0 - smoothstep(-soft, soft, yh); }
  }
  Li.selfk = mix(1.0, sk, ${U('self')});
  if (mid == 12u) { let lc = saturate(length(i.uv.xy)); var e = select(vec3f(9.0, 6.6, 3.8) * (0.12 + 0.88 * exp(-lc * lc * 6.0)), vec3f(3.08, 2.4, 1.54), tender); if (sub == 1u) { e = vec3f(6.0, 0.4, 0.15); } if (sub == 2u) { e = vec3f(6.0, 3.2, 0.6); } if (sub == 3u) { e = vec3f(0.6, 0.45, 0.3); } return e * H.b.y * (1.0 - 0.6 * lc) + Li.amb * 0.05; }
  if (mid == 22u) { return vec3f(0.3, 0.05, 0.006) * H.b.x; }
  if (mid == 15u && sub == 1u) { return vec3f(12.0, 4.5, 0.9) * H.b.x; }
  var c = hlShade(i.wp, ng);
  if (mid == 15u) { let d = i.vp - vec3f(${f(-L.fireboxBack - 0.1)}, 2.27, 0.0); c += vec3f(0.1, 0.04, 0.012) / (0.4 + dot(d, d)); }
  if (tg == ${k('letter')} && !tender) { c += vec3f(0.03, 0.025, 0.015); }
  if (${U('dbg')} > 0.5) { c = select(select(vec3f(gm.ao), hA, ${U('dbg')} > 1.5), vec3f(gm.cov, gm.coat, gm.met), ${U('dbg')} > 2.5) * 0.3; }
  return c;
}
fn hlVar(ng: vec3f) -> f32 { let a = dpdx(ng); let b = dpdy(ng); return min(0.318 * (dot(a, a) + dot(b, b)), 0.18); }
`;
}

let SRC = '';
const src = () => SRC || (SRC = wearSrc(locoSrc()));
/*                                                                                     */
//
const BLUR = `fn hlPrev(i: VO) -> vec3f { let b = i.bi.x - i.bi.z; if (b < ${LB.side(0)}u || b >= ${LB.side(1) + 14}u) { return i.pp; }
  let R0 = bn[i.bi.z]; let body = rlXq(R0, i.vp); return mix(body, i.pp, select(0.5, 0.3, (b - ${LB.side(0)}u) % 14u == ${SB.xhead}u)); }`;
export const body = (env) =>
  ready
    ? env +
      src() +
      BLUR +
      '\n@fragment fn fs(i: VO) -> GOut { let ng = normalize(i.n); let kv = hlVar(ng); return makeOut(hlMain(i, ng, kv), i.wp, hlPrev(i)); }'
    : '';
/*                                                                                  */
export function splice(code, cond) {
  const head = '@fragment fn fs(i: VO) -> GOut {';
  if (!ready || !code.includes(head)) return code;
  return code.replace(
    head,
    () =>
      `${src()}\n${head}\n  { let hn = normalize(i.n); let hk = hlVar(hn); if (${cond}) { return makeOut(hlMain(i, hn, hk), i.wp, i.pp); } }`,
  );
}

export const help = (o) => '';
export const pre = (o) => '';
export const late = (o) => '';
export const light = (o) => '';
export const post = (o) => '';
