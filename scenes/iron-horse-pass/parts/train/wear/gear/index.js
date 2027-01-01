//
//
import { readSections, decodeImage, texBinding } from '../../hero/kit.js';
import { LOCO as L } from '../../model/locoSpec.js';
import { SB, gear } from '../../model/locoRig.js';
import { RAIL_C } from '../../model/parts.js';
import { WHEEL, TAG } from '../../model/locoWheel.js';
import { K, COOL } from '../../hero/locoMap.js';
import { CH, AW, AH, SLOPE, CYL, CHEST, HEFT, TILE, WT, ROD } from './map.js';

//
export const TUNE = {
  rod: 1.15,
  farRod: 1.4,
  web: 1.05,
  gear: 1.3,
  webR: 0.45,
  cake: 0.9,
  weight: 0.48,
  farW: 1.9,
  wGloss: 1.3,
  tyre: 0.6,
  cyl: 1.1,
  cGl: 1.2,
  cover: 1.1,
  lime: 0.6,
  cFar: 0.6,
  rim: 1.5,
  pilot: 0.8,
  wCoat: 0.7,
  wWarm: 0.5,
  wBev: 0.5,
  webCov: 0.65,
  haze: 0.75,
  grime: 0.9,
  edge: 0.45,
  crown: 0.85,
  oilC: 0.25,
  wFill: 0.5,
  fl: 0.6,
  cFill: 0.7,
  farFill: 1.3,
  scr: 1.1,
  edge0: 0.05,
  wDark: 1.3,
  pin: 0.45,
  wD: 1.9,
  iOil: 1.5,
  damp: 0.7,
  cOil: 0.8,
  rCap: 0.5,
  fCov: 0.2,
  eCov: 0.35,
  sheen: 0.1,
  flR: 0.32,
  wAO: 0.7,
  wMark: 0.65,
  dull: 0.55,
  xh: 0.8,
  xhC: 0.55,
  lnk: 0.75,
  wFl: 0.85,
  wTilt: 0.2,
  wGrad: 0.3,
  wAlb: 0.009,
  fOil: 1.2,
  dA: 1.3,
  eSun: 0.5,
  pG: 0.9,
  sDust: 0.065,
  sDk: 0.45,
  sOil: 0.4,
  gDull: 0.6,
  gGain: 0.6,
  iChip: 0.055,
  iK: 0.9,
  cMat: 0.1,
  hiCap: 0.55,
  oCt: 0.2,
  wOm: 0.5,
  hCov: 0.45,
  hGain: 1.3,
  sAlb: 0.012,
  lev: 0.35,
};
//
let DEV = false;
const TK = Object.keys(TUNE);
let NU = 0;
const U = (k) => {
  const i = TK.indexOf(k);
  if (i < 0) throw new Error(k);
  return DEV ? `wgU[${i >> 2}].${'xyzw'[i & 3]}` : `(${TUNE[k].toFixed(3)})`;
};

//
const SLOT = [
  'c0',
  'c1',
  'c2',
  'main',
  'xh',
  'ecc',
  'link',
  'lev',
  'rad',
  'lev',
  'rad',
  'lev',
  'rad',
  'ecc',
  'w0',
  'w1',
  'w2',
  'cyl',
  'chest',
  'guide',
  'frame',
  'pump',
  'cover',
];
const slot = (n) => `${SLOT.indexOf(n, 14)}u`;
let ready = false,
  ok = false;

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
  DEV = !!(ctx.param && +ctx.param('wglive', 0));
  NU = DEV ? Math.ceil(TK.length / 4) : 0;
  const S = await readSections('train-wear-gear-surf.bin');
  if (!S) return null;
  const im = await Promise.all([0, 1, 2].map((i) => decodeImage(S(i, Uint8Array))));
  const a = texture(dev, im.slice(0, 2)),
    b = texture(dev, im.slice(2));
  const D = new Float32Array((NU + SLOT.length * 2) * 4);
  SLOT.forEach((n, i) => {
    const { e, r } = CH[n],
      sx = r[2] / (e[2] - e[0]) / AW,
      sy = r[3] / (e[3] - e[1]) / AH;
    D.set(
      [
        sx,
        sy,
        r[0] / AW - e[0] * sx,
        r[1] / AH - e[1] * sy,
        (r[0] + 1) / AW,
        (r[1] + 1) / AH,
        (r[0] + r[2] - 1) / AW,
        (r[1] + r[3] - 1) / AH,
      ],
      (NU + i * 2) * 4,
    );
  });
  const ub = dev.createBuffer({ size: D.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  if (DEV) {
    globalThis.wgTune = (o) => {
      Object.assign(TUNE, o);
      D.set(TK.map((k) => TUNE[k]));
      dev.queue.writeBuffer(ub, 0, D);
    };
    globalThis.wgTune({});
  } else dev.queue.writeBuffer(ub, 0, D);
  ready = true;
  return {
    bindings: [
      texBinding(34, a),
      texBinding(35, b),
      {
        layout: { binding: 36, visibility: 2, buffer: { type: 'uniform' } },
        entry: { binding: 36, resource: { buffer: ub } },
      },
    ],
    res: [a, b, ub],
  };
}

const f = (v) => (+v).toFixed(4);
const k = (n) => `${K[n] ?? TAG[n] ?? WT[n]}u`;

//
const AT = {
  wheel: '  if (isWheel && (mid == 4u || mid == 2u)) {\n',
  steel: '  if (mid == 3u || mid == 21u) {\n',
  cladTap: '      if (chest) { hTap(hc_chest(vec2f(x, a)), hd_chest); } else { hTap(hc_cyl(vec2f(x, a)), hd_cyl); }\n',
  cladEnd: '      g3 = vec3f(hG.x, 0, 0) + vec3f(0, -cos(a), -sin(a) * side) * hG.y;\n',
  iron: '  if (moving || isWheel) { hOil(0.6); }\n  return;\n}\n',
  guide: '    grease *= mix(0.6, 1.0, near);\n',
  cake: 'gm.fill = mix(1.0, 0.7, cake);',
  wTap: '    if (bi == 3u) { hTap(hc_wheel2(wq), hd_wheel2); } else { hTap(hc_wheel(wq), hd_wheel); }\n',
  wEnd: '    gm.n = normalize(qn - g3);\n    return;\n',
};
//
const REF = {
  farGear: /if \(moving \|\| tg == \d+u\) \{ gm\.gain \*= mix\(1\.0, (hlU\[\d\]\.\w)/,
  glint: /gm\.gain \*= 1\.0 \+ (hlU\[\d\]\.\w) \* pol/,
  crown: /clamp\(yy, -1\.0, 1\.0\) \* (hlU\[\d\]\.\w)/,
  tyre: /gm\.gain = (hlU\[\d\]\.\w) \* (hlU\[\d\]\.\w) \* mix/,
  wheel: /hPaint\(0\.007 \* (hlU\[\d\]\.\w)/,
  wOil: /gm\.sun = 0\.6 \* (hlU\[\d\]\.\w)/,
};
const H = {};
export const edit = (code) => {
  ok = false;
  if (!ready) return code;
  for (const [n, s] of Object.entries(AT))
    if (!code.includes(s)) {
      console.warn('train: gear patch missed', n);
      return code;
    }
  for (const [n, re] of Object.entries(REF)) {
    const m = re.exec(code);
    if (!m) {
      console.warn('train: gear patch missed', n);
      return code;
    }
    H[n] = m[1];
    if (n === 'tyre') {
      H.rod = m[1];
      H.tyre = m[2];
    }
  }
  const i0 = code.indexOf(AT.cladTap),
    i1 = code.indexOf(AT.cladEnd) + AT.cladEnd.length;
  if (i1 < i0 || i1 - i0 > 600) {
    console.warn('train: gear patch missed clad');
    return code;
  }
  code = code.slice(0, i0) + '      wgClad(chest, x, a, side, qn, near); return;\n' + code.slice(i1);
  code = code.replace(
    AT.wheel,
    () =>
      AT.wheel +
      `    if (bi <= 4u && (mid == 4u || tg == ${k('weight')} || tg >= ${k('bev')})) { wgWheel(mid, sub, tg, bi, q, qn, edge, px, near); return; }\n`,
  );
  code = code.replace(
    AT.steel,
    () => AT.steel + '    if (moving && sub != 2u) { wgMotion(sub, tg, rl, q, qn, edge, near); return; }\n',
  );
  code = code.replace(
    AT.guide,
    () =>
      `    if (!moving && (tg == ${TAG.slide}u || tg == ${k('guide')})) { grease = max(grease, wgGuide(vp, qn)); }\n    if (bi == 0u && tg == ${k('machined')} && st < 5.0 && vp.y < 1.7) { let rk = mix(${U('rim')}, 1.0, wgClose()); gm.gain *= rk; grease /= rk; }\n    if (bi >= 1u && bi <= 4u) { let pk = mix(1.0, ${U('pin')}, wgClose()); gm.gain *= pk; gm.sun *= pk; grease = max(grease, 1.0 - pk * 0.5); wgPin(q, sub); }\n` +
      AT.guide,
  );
  code = code.replace(
    AT.iron,
    () =>
      `  if (moving || isWheel) { hOil(0.6); }\n  if (px < 0.04 && (mid == 2u || mid == 17u) && tg != 19u && (tg < 90u || tg > 99u) && wGear(mid, sub, tg, bi, vp)) { wgIron(mid, sub, tg, bi, q, qn, vp, edge, px); }\n  return;\n}\n`,
  );
  code = code.replace(
    AT.wTap,
    () => '    if (bi <= 4u) { wgTap(wgWc(bi), select(q.xy, q.yx, q.z < 0.0), 0.0); } else {' + AT.wTap + '}\n',
  );
  code = code.replace(AT.wEnd, () => '    if (bi <= 4u) { wgSpoke(fr); }\n' + AT.wEnd);
  code = code.replace(
    AT.cake,
    () =>
      AT.cake +
      ' if (wgP.x > 0.0) { gm.gain *= mix(1.0, mix(1.5, 0.35, wgP.y), wgP.x); gm.cov = mix(gm.cov, mix(0.3, 0.95, wgP.y), wgP.x); gm.calb = mix(gm.calb, vec3f(0.004), wgP.x * wgP.y); gm.fill *= mix(1.0, 0.4, wgP.x * wgP.y); gm.coat = mix(gm.coat, 0.5, wgP.x * wgP.y); gm.sun *= mix(1.0, 0.4, wgP.x * wgP.y); }',
  );
  ok = true;
  return code;
};

export const src = () => {
  if (!ready || !ok) return '';
  const G = gear().g;
  const small = [
    [SB.ecc, G.Lecc, 0.063 * HEFT.link],
    [SB.radius, G.Lr, 0.055],
    [SB.lever, G.a + G.b, 0.05],
    [SB.union, G.Lu, 0.046 * HEFT.link],
    [SB.lift, G.Llift, 0.044],
    [SB.arm, G.Larm, 0.057],
  ];
  return /* wgsl */ `
@group(1) @binding(34) var wgT: texture_2d_array<f32>;
@group(1) @binding(35) var wgD: texture_2d_array<f32>;
@group(1) @binding(36) var<uniform> wgU: array<vec4f, ${NU + SLOT.length * 2}>;
var<private> wgB: vec2f; var<private> wgP: vec2f;
// crank pins: grease caked round the rim of each pin end, and flung out over the crank that carries it
fn wgPin(q: vec3f, sub: u32) {
  let w = select(q.xy, q.yx, q.z < 0.0); var d = w - vec2f(${f(L.crank)}, 0.0); var r = length(d); var e = 0.062; let cr = sub == 3u;
  if (cr) {
    let d2 = w - vec2f(-0.01, 0.2); e = 0.122;
    if (length(d2) < r) { d = d2; r = length(d2); e = 0.07; }
  } else if (r > 0.13 || sub != 1u) { return; }
  let a = atan2(d.y, d.x);
  e += (0.018 * sin(a + 1.0) + 0.008 * sin(a * 5.0 + 2.0) + 0.005 * sin(a * 11.0)) * select(1.0, 1.5, cr);
  if (cr) { e += 0.06 * pow(saturate(sin(a * 7.0 + 2.0 * sin(a * 3.0))), 6.0); }
  let m = smoothstep(e - 0.006, e + 0.006, r);
  wgP = vec2f(wgClose() * ${U('pG')} * select(1.0, 1.0 - m, cr), select(m, 1.0, cr));
}
fn wgTap(c: u32, q: vec2f, bias: f32) {
  let m = wgU[${NU}u + c * 2u]; let b = wgU[${NU + 1}u + c * 2u];
  let uv = clamp(q * m.xy + m.zw, b.xy, b.zw);
  let l = clamp(hL + log2(abs(m.x) * ${f(AW)}) + bias, 0.0, 4.5);
  hA = textureSampleLevel(wgT, smc, uv, 0, l).rgb;
  let t = textureSampleLevel(wgT, smc, uv, 1, l).rgb;
  wgB = t.xy; hG = (t.xy - 0.502) * ${f(2 * SLOPE)}; hO = t.z;
}
// 1 at the scale of the close pass, 0 where the whole engine is in view
fn wgClose() -> f32 { return 1.0 - smoothstep(-7.0, -6.4, hL); }
fn wgWc(bi: u32) -> u32 { return select(select(${slot('w0')}, ${slot('w1')}, (bi & 1u) == 0u), ${slot('w2')}, bi == 3u); }
fn wgBend(n: vec3f, g: vec3f) { gm.n = normalize(n - (g - n * dot(g, n))); }

// ---- motion: satin machined steel. The flute floor stays light enough to show short oil marks and grime in its corners;
// the sheen of the flanges comes and goes along their length.
fn wgMotion(sub: u32, tg: u32, rl: u32, q: vec3f, qn: vec3f, edge: f32, near: f32) {
  let face = smoothstep(0.5, 0.9, abs(qn.z));
  let cham = saturate(1.0 - abs(abs(qn.z) - 0.7) * 3.5);
  hSteel(0.3);
  var u = q.xy; var tu = vec3f(1, 0, 0); var tv = vec3f(0, -1, 0);
  if (rl == ${SB.lever}u) { u = vec2f(-q.y, q.x); tu = vec3f(0, -1, 0); tv = vec3f(-1, 0, 0); }
  let cl = wgClose(); wgTap(rl, u, -0.3 + 0.2 * cl);
  var web = tg == ${k('web')} || sub == 5u; var forged = sub == 3u;
  var g3 = vec3f(0.0); var pol = 0.0;
  let rub = hA.z;
  let scr = hA.x * cl * ${U('scr')} * face;
  let wear = mix(0.4, ${U('edge0')} + rub * ${U('edge')}, cl);
  var oil = saturate(mix(max(wgB.x, hA.y) * ${U('fOil')}, smoothstep(0.1, 0.85, hA.y), cl));
  let grime = saturate(wgB.y * ${U('grime')}) * cl;
  var film = ${U('fl')}; var cov = 0.0; var cc = vec3f(0.007, 0.0068, 0.007);
  gm.gain *= mix(${H.farGear}, 1.0, near) * mix(${U('farRod')}, ${U('rod')}, cl);
  gm.r = mix(0.3, ${U('flR')}, cl); gm.haze = mix(0.45, 0.4, cl);
  if (rl <= 3u) {
    // each flange is crowned on its own, so that a band of sky runs along it
    let hd = select(${f(ROD.cpl.h)}, mix(${f(ROD.main.h0)}, ${f(ROD.main.h1)}, saturate((u.x - ${f(ROD.main.x0)}) / ${f(G.L - 0.08 - ROD.main.x0)})), rl == 3u);
    let fl = select(${f(ROD.cpl.fl)}, ${f(ROD.main.fl)}, rl == 3u);
    let yy = (abs(u.y) - (hd - fl * 0.5)) / (fl * 0.5) * sign(u.y);
    // beyond the ends of the flute the neck is forged in one with the end
    let e0 = select(select(${f(ROD.cpl.e)}, 0.57, rl < 2u), ${f(ROD.main.e0)}, rl == 3u);
    let e1 = select(${f(L.pitch - ROD.cpl.e)}, ${f(G.L - ROD.main.e1)}, rl == 3u);
    let inFl = smoothstep(e0 - 0.06, e0 + 0.04, u.x) * (1.0 - smoothstep(e1 - 0.04, e1 + 0.06, u.x));
    if (web && (u.x < e0 || u.x > e1)) { web = false; forged = true; }
    let onFl = select(0.0, 1.0, sub == 0u) * inFl;
    // round ends swell gently about their pin
    let pc = u - vec2f(select(0.0, select(${f(L.pitch)}, ${f(G.L)}, rl == 3u), u.x > 0.8), 0.0);
    let swell = -clamp(pc / 0.22, vec2f(-1.0), vec2f(1.0)) * vec2f(0.2 * (1.0 - smoothstep(0.2, 0.4, abs(pc.x))), 0.2);
    g3 = vec3f(mix(swell, vec2f(0.0, -clamp(yy, -1.0, 1.0) * ${H.crown} * mix(0.8, ${U('crown')}, cl)), onFl) * face, 0.0);
    if (sub == 0u) { cov = (1.0 - inFl) * 0.7; film = mix(1.0, film, inFl); }
    gm.aniso = 0.4 * face * onFl; gm.gain *= 1.15;
    // between rubbed stretches a dull film holds the sheen down
    let hold = (1.0 - rub) * cl * onFl;
    gm.gain *= mix(1.0, ${U('dull')}, hold); gm.sun *= mix(1.0, 0.5, hold); gm.cap *= mix(1.0, ${U('rCap')}, hold);
    cov += ${U('fCov')} * hold; film = mix(film, 0.8, hold); pol = ${U('sheen')} * onFl * cl * (0.2 + 0.8 * rub); gm.cap *= mix(1.0, ${U('hiCap')}, cl);
    gm.r += 0.08 * hold;
  } else if (rl == ${SB.xhead}u) {
    // an even satin finish; occlusion traced at a few hidden corners would smear across the cheek
    gm.ao = max(gm.ao, 0.85); forged = false;
    gm.gain *= ${U('xh')}; g3.y = -clamp(u.y / 0.18, -1.0, 1.0) * mix(0.3, 0.15, cl) * face; film = mix(0.8, 0.6, cl); cov = mix(0.3, ${U('xhC')}, cl); gm.r = mix(0.3, 0.38, cl); gm.haze = mix(0.45, 0.9, cl);
    if (abs(u.y) > ${f(L.guide - 0.065)} && u.x < 0.3) { pol = mix(0.3, 0.15, cl); cov = 0.2; }
    if (sub == 1u) { gm.gain *= 0.8; }
  } else {
    var L2 = vec2f(9.0, 0.05);
    switch rl { ${small.map(([i, l, h]) => `case ${i}u: { L2 = vec2f(${f(l)}, ${f(h)}); }`).join(' ')} default: {} }
    film = 0.7;
    if (L2.x < 5.0) {
      g3 = tv * clamp(u.y / L2.y, -1.0, 1.0) * ${H.crown} * face; gm.aniso = 0.3 * face; gm.tang = tu;
      if (rl > 9u) { oil = max(oil, 0.9 * (1.0 - smoothstep(0.07, 0.085, min(length(u), length(u - vec2f(L2.x, 0.0)))))); }
      let hold = (1.0 - rub) * cl; gm.gain *= mix(1.0, 0.75, hold); cov = 0.2 * hold; pol = 0.2 * rub * cl; gm.cap *= mix(1.0, ${U('hiCap')}, cl);
    } else { gm.gain *= mix(0.7, ${U('lnk')}, cl); film = 1.0; cov = mix(0.4, 0.2, cl); }
    gm.gain *= 0.6 * mix(1.0, ${U('gear')}, cl) * (1.0 - 0.4 * max(edge, cham) * cl); gm.sun *= 0.6;
  }
  gm.ao = min(gm.ao, mix(1.0, hO, face));
  if (web) {
    // flat milled floor in satin steel
    gm.r = mix(0.4, ${U('webR')}, cl); gm.f0 *= 0.65 * mix(1.0, ${U('web')}, cl); gm.ao = mix(gm.ao * 0.75, max(gm.ao, ${U('wAO')}), cl); film = mix(1.0, ${U('wFl')}, cl); pol = 0.0;
    let wy = clamp(u.y / select(0.05, 0.1, rl <= 3u), -1.0, 1.0) * cl; g3 = tv * wy * ${U('wTilt')}; gm.gain *= (1.0 + ${U('wGrad')} * wy) * mix(1.0, select(0.85, 1.0, rl == 3u), cl);
    cov = mix(0.6 * mix(0.7, 1.0, near), ${U('webCov')}, cl); gm.haze = mix(0.7, ${U('haze')}, cl);
    cc = mix(cc, vec3f(0.85, 1.0, 1.25) * ${U('wAlb')} * (1.0 + ${U('wGrad')} * wy) * select(0.8, 1.0, rl == 3u), cl);
    let wl = (1.0 - face) * cl; gm.gain *= mix(1.0, 0.6, wl); gm.sun *= mix(1.0, 0.6, wl); cov = mix(cov, 0.9, wl); cc *= mix(1.0, 0.3, wl);
  } else if (sub == 1u) { film = 1.0; pol = select(0.0, 0.25, tg == ${k('key')}); cov = 0.25; }
  else {
    let ed = tg == ${k('edge')}; let ce = select(max(edge, cham), 1.0, ed); let hd2 = ce * cl * (1.0 - rub);
    pol = max(pol, ce * wear * select(0.7, 1.0, ed) * select(1.0, 0.6, rl > 4u));
    if (ed) { oil *= mix(0.4, 1.0, cl); film = mix(film * 0.4, 1.0, hd2); }
    cov = max(cov, ${U('eCov')} * hd2); gm.gain *= mix(1.0, ${U('damp')}, hd2); gm.sun *= mix(1.0, ${U('damp')}, hd2);
  }
  if (forged) {
    if (tg == ${k('machined')}) { film = 0.8; pol = 0.15; cov = 0.3; gm.gain *= 0.8; }
    else { film = mix(1.4, 1.0, cl); cov = max(cov, mix(0.45 * mix(0.7, 1.0, near), ${U('hCov')}, cl)); gm.gain *= mix(1.0, ${U('hGain')}, cl); }
  }
  // bare steel keeps a grey body under its sheen
  if (!web) { cc = mix(cc, vec3f(0.85, 1.0, 1.25) * ${U('sAlb')}, cl); }
  film = saturate((film + oil) * mix(0.6, 1.0, near));
  pol = saturate(pol + scr * 0.2) * (1.0 - 0.9 * oil);
  cov = saturate(cov * (1.0 - 0.7 * saturate(scr))); gm.gain *= 1.0 + scr * 1.2;
  let ok = saturate(oil * mix(0.8, ${U('cake')}, cl));
  gm.r = clamp(mix(gm.r + 0.05, 0.2, pol) + grime * 0.25, 0.14, 0.8); gm.f0 = mix(gm.f0 * 0.85, vec3f(0.62, 0.65, 0.7), pol);
  gm.gain *= 1.0 + ${H.glint} * pol; gm.sun *= (1.0 + 3.0 * pol) * mix(1.0, ${U('eSun')}, cl * max(edge, cham));
  gm.haze = mix(gm.haze, 0.15, pol) + grime * 0.6; gm.cap *= 1.0 + pol;
  gm.f0 *= mix(1.0, 0.5, film);
  // grey road dust over the steel, dark oil over both
  let c1 = cov + grime * (1.0 - cov); cc = mix(cc, vec3f(0.02, 0.0215, 0.0245) * ${U('dA')}, grime / max(c1, 1e-3));
  let c2 = c1 + ok * (1.0 - c1); cc = mix(cc, vec3f(0.003, 0.0035, 0.0048), ok / max(c2, 1e-3));
  gm.calb = cc; gm.cr = mix(0.6, 0.9, grime); gm.cov = c2;
  gm.coat = mix(film * 0.45 * (1.0 - grime), mix(0.7, ${U('oCt')}, cl), ok); gm.coatR = mix(0.2, 0.14, ok); gm.sun = mix(gm.sun, 0.3, ok);
  gm.gain *= mix(1.0, mix(0.55, 0.4, cl), ok) * (1.0 - 0.4 * grime);
  gm.fill = mix(mix(1.0, ${U('cFill')}, cov), 1.0, grime) * mix(1.0, mix(0.5, ${U('oilC')}, cl), ok);
  // the upright lever catches the low sun along its whole edge
  if (rl == ${SB.lever}u) { let lv = mix(1.0, ${U('lev')} * (0.8 + 0.6 * rub), cl); gm.sun *= lv; gm.calb *= lv; gm.cap *= mix(1.0, 0.6, cl); }
  wgBend(qn, g3);
}
// slide bars: a softer sheen that comes and goes along the stroke
fn wgGuide(vp: vec3f, qn: vec3f) -> f32 {
  wgTap(${slot('guide')}, vp.xy, 0.0);
  let face = smoothstep(0.5, 0.85, abs(qn.z)); let cl = wgClose(); let d = hA.x * cl;
  gm.gain *= (1.0 - (1.0 - hO) * face) * mix(1.0, ${U('gGain')}, cl) * (1.0 - ${U('gDull')} * d); gm.cap *= mix(1.0, 0.6, cl) * (1.0 - 0.5 * d); gm.sun *= 1.0 - 0.6 * d;
  return max(hA.y, d * 0.7);
}
// brake dust toward the rim and oil along some spokes, over the finish of hero/loco.js
fn wgSpoke(fr: f32) {
  let cl = wgClose() * (0.4 + 0.6 * fr);
  let d = smoothstep(0.2, 0.8, hA.x) * cl * ${U('sDk')}; let o = hA.y * cl * ${U('sOil')};
  hlCover(vec3f(0.85, 1.0, 1.3) * ${U('sDust')}, 0.9, d); gm.coat *= 1.0 - d; gm.gain *= 1.0 - 0.5 * d;
  gm.coat = max(gm.coat, 0.9 * o); gm.coatR = mix(gm.coatR, 0.16, o); gm.gain *= 1.0 + 0.8 * o; gm.alb *= 1.0 - 0.5 * o;
}

// ---- drivers: tyres and counterweights. Spokes, rim and hub keep the finish of hero/loco.js.
fn wgWheel(mid: u32, sub: u32, tg: u32, bi: u32, q: vec3f, qn: vec3f, edge: f32, px: f32, near: f32) {
  let mir = q.z < 0.0; var w = q.xy; if (mir) { w = q.yx; }
  let cl = wgClose();
  wgTap(wgWc(bi), w, 0.0);
  let out_ = qn.z * sign(q.z); let rad = length(q.xy); let wz = abs(q.z) - ${f(RAIL_C)};
  let fr = smoothstep(0.3, 0.85, out_); let dir = vec3f(q.xy / max(rad, 1e-3), 0.0);
  let tone = hA.z - 0.5; let far = 1.0 - near;
  if (mid == 4u) {
    hSteel(0.3); gm.gain *= ${H.tyre} * mix(1.0, ${H.farGear}, far); gm.sun *= 3.0; gm.cap *= 1.3; gm.haze = 0.25;
    gm.tang = normalize(vec3f(-q.y, q.x, 0.0) + 1e-5);
    if (sub == 1u) {
      let t = (${f(L.R)} - rad) / ${f(WHEEL.tyre)}; let ew = max(0.24, px / ${f(WHEEL.tyre)});
      let lip = (1.0 - smoothstep(ew * 0.7, ew * 1.2, t + tone * 0.15)) * mix(1.0, 0.24 / ew, 0.5) * step(0.3, out_);
      gm.f0 = STEEL * mix(0.55, 1.1, lip); gm.r = mix(0.34, 0.16, lip); gm.aniso = 0.5; gm.gain *= mix(0.3, 1.6, lip);
      // turned band and wear-limit groove inside the lip
      let sc = tone * smoothstep(0.25, 0.4, t) * fr * ${U('tyre')}; let gr = saturate((1.0 - hO) * 1.25) * fr * cl;
      gm.calb = mix(vec3f(0.014, 0.014, 0.015) * (1.0 + tone * 0.6) * (1.0 + sc * 1.5), vec3f(0.004), gr); gm.cr = 0.7;
      gm.cov = mix(saturate((1.0 - lip) * mix(0.65, 0.92, smoothstep(0.3, 1.0, t + tone * 0.6)) - max(sc, 0.0) * 1.2), 0.97, gr);
      gm.cov = mix(gm.cov, 0.9, hA.y * fr * 0.6);
      gm.gain *= 1.0 + max(sc, 0.0) * 2.0; gm.fill = 1.0 - 0.5 * gr;
      if (out_ < 0.3) { gm.cov = 0.9; }
      gm.n = normalize(qn + dir * (1.0 - saturate(t / ew)) * 0.6 * step(0.3, out_));
    } else {
      let worn = select(1.0 - smoothstep(0.04, 0.07, wz), 0.8, sub == 2u);
      gm.f0 = STEEL * 1.1; gm.r = mix(0.35, 0.16, worn); gm.aniso = 0.6; gm.gain *= 1.4;
      gm.calb = vec3f(0.03, 0.026, 0.022); gm.cr = 0.7; gm.cov = (1.0 - worn) * 0.8;
    }
    gm.ao = max(gm.ao, 0.85);
    return;
  }
  hPaint(0.007 * ${H.wheel}, 0.6); gm.alb *= vec3f(0.85, 1.0, 1.25);
  gm.f0 = vec3f(0.015); gm.sheen = 1.0; gm.coat = 0.6; gm.coatR = 0.22; gm.gain = 0.6 * ${H.wheel} * ${H.wOil} * ${U('wGloss')}; gm.sun = 0.6 * ${H.wOil}; gm.fill = 0.75;
  let deep = saturate((${f(WHEEL.face)} - wz) / 0.13);
  let d = saturate(hA.x); let o = saturate(hA.y);
  let col = mix(vec3f(0.7, 1.0, 1.5), vec3f(1.05, 1.0, 0.95), ${U('wWarm')});
  let wk = mix(${U('farW')}, ${U('weight')}, cl);
  var g3 = vec3f(0.0); var dk = 0.6; var ok = 1.0; var od = 0.0;
  gm.cr = 0.85;
  {
    // the counterweight: one heavy crescent of dark cast steel, lighter than the spokes, with a lit chamfer
    gm.alb = vec3f(0.02) * col * wk * (1.0 + tone * 1.5); gm.fill = mix(0.68, ${U('wFill')}, cl) * (1.0 + tone * 0.8); gm.coat = ${U('wCoat')} * (1.0 + tone * 2.0); gm.coatR = clamp(0.32 - tone * 0.3, 0.15, 0.5); gm.gain *= max(1.2 + tone * 3.0, 0.2);
    gm.calb = vec3f(0.033, 0.037, 0.045) * wk * mix(1.0, ${U('wD')}, cl); dk = 0.85 * ${U('wMark')}; ok = ${U('wMark')}; od = 0.2 * ${U('wDark')};
    if (tg == ${k('bev')}) { gm.alb *= 1.0 + 1.2 * ${U('wBev')}; gm.fill *= 1.0 + 0.4 * ${U('wBev')}; gm.coat = 0.6; gm.coatR = 0.26; gm.gain *= 1.0 + 0.6 * ${U('wBev')}; dk = 0.3; ok = 0.5; }
    else if (tg == ${k('wall')}) { gm.alb *= 0.7; gm.coat = 0.25; gm.ao *= mix(1.0, 0.5, deep); dk = 0.2; ok = 0.5; }
    else {
      let gr = saturate((1.0 - hO) * 2.0) * fr; gm.alb *= 1.0 - 0.6 * gr; gm.fill *= 1.0 - 0.4 * gr; gm.coat *= 1.0 - gr;
      var gg = vec2f(hG.x, -hG.y) * fr; if (mir) { gg = gg.yx; } g3 = vec3f(gg, 0.0);
    }
  }
  gm.fill *= mix(${U('farFill')}, 1.0, cl);
  // dry grime dulls the casting; oil darkens it and brings back a wet sheen
  let dd = d * dk * (0.4 + 0.6 * fr); let oo = o * ok * (0.5 + 0.5 * fr);
  gm.cov = dd * (1.0 - oo); gm.coat *= 1.0 - 0.6 * dd; gm.gain *= 1.0 - 0.3 * dd;
  gm.alb *= 1.0 - 0.8 * oo; gm.fill *= 1.0 - min(0.95, (0.45 + od) * oo); gm.coat = max(gm.coat, 0.9 * oo); gm.coatR = mix(gm.coatR, 0.15, oo); gm.gain *= 1.0 - ${U('wOm')} * oo * cl;
  gm.coat = saturate(gm.coat);
  wgBend(qn, g3);
}

// ---- cylinder and chest cladding
fn wgClad(chest: bool, x: f32, a: f32, side: f32, qn: vec3f, near: f32) {
  let cl = wgClose();
  wgTap(select(${slot('cyl')}, ${slot('chest')}, chest), vec2f(x, a * select(${f(CYL.r)}, ${f(CHEST.r)}, chest)), mix(1.5, -0.2, cl));
  // far off only the slow waviness and the set of each sheet remain, so the highlight stays whole
  let kf = mix(${U('cFar')}, 1.0, cl);
  let gl = (hA.z - 0.5) * ${U('cGl')} * mix(1.5, 1.0, cl); hA *= vec3f(kf, kf, 1.0);
  gm.ao = min(gm.ao, hO);
  gm.coat = saturate(0.9 + gl); gm.coatR = clamp(0.2 - gl * 0.3 + ${U('cMat')} * cl, 0.1, 0.5);
  gm.gain *= (1.0 + gl * 1.8) * mix(1.0, ${U('cyl')}, cl);
  gm.calb = vec3f(0.07, 0.068, 0.064) * ${U('lime')}; gm.cr = 0.8; gm.cov = saturate(hA.x * 0.7); gm.coat *= 1.0 - hA.x;
  let o = hA.y; gm.alb *= 1.0 - 0.4 * o; gm.cov *= 1.0 - o; gm.coat = max(gm.coat, 0.9 * o); gm.coatR = mix(gm.coatR, 0.14, o); gm.gain *= 1.0 + mix(1.3, ${U('cOil')}, cl) * o; gm.calb = mix(gm.calb, vec3f(0.02, 0.018, 0.016), o * cl); gm.cov = max(gm.cov, o * 0.6 * cl);
  wgBend(qn, (vec3f(hG.x, 0, 0) + vec3f(0, -cos(a), -sin(a) * side) * hG.y) * mix(1.6, 1.0, cl));
}

// ---- castings, covers, compressor, cooling bank
fn wgIron(mid: u32, sub: u32, tg: u32, bi: u32, q: vec3f, qn: vec3f, vp: vec3f, edge: f32, px: f32) {
  let st = -vp.x; let az = abs(vp.z); let side = select(-1.0, 1.0, vp.z >= 0.0);
  if (mid == 2u && sub == 1u && tg == 0u && st < 2.46 && vp.y > 1.0 && vp.y < 2.2) { return; } // stair stringers: body
  let on = 1.0 - smoothstep(0.03, 0.04, px);
  if (tg == ${k('cool')}) {
    // cooling passes: heat-dulled toward the compressor, each pass with its own sheen
    let heat = smoothstep(${f(COOL.s0)}, ${f(COOL.s1)}, st);
    let p = fract(floor((vp.y - ${f(COOL.y0 - 0.04)}) / ${f((COOL.y1 - COOL.y0) / (COOL.n - 1))}) * 0.618 + 0.3);
    gm.alb *= mix(vec3f(1.0), mix(vec3f(1.0, 1.05, 1.15), vec3f(1.5, 1.2, 1.0), heat) * (0.8 + 0.5 * p), on);
    gm.gain *= mix(1.0, 1.3 + 1.2 * p, on);
    return;
  }
  let near = 1.0 - smoothstep(0.008, 0.012, px);
  var c = 99u; var u = vp.xy; var tu = vec3f(1, 0, 0); var tv = vec3f(0, -1, 0); var proj = smoothstep(0.5, 0.85, abs(qn.z));
  if (bi == 0u) {
    if (tg == ${k('pump')}) { c = ${slot('pump')}; proj = smoothstep(-0.2, 0.4, qn.z); }
    else if ((tg == ${k('cover')} || tg == ${k('nut')}) && st > 3.2 && st < 4.65) {
      let chest = vp.y > ${f(L.R + 0.4)};
      c = ${slot('cover')}; u = vec2f(az - select(${f(CYL.z)}, ${f(CHEST.z)}, chest), vp.y - select(${f(CYL.y)}, ${f(CHEST.y)}, chest)) * select(1.0, ${f(CYL.r / CHEST.r)}, chest);
      tu = vec3f(0, 0, side); proj = smoothstep(0.2, 0.7, abs(qn.x));
      // covers are rubbed graphite: the dish and the faced flange stand out from the black cladding
      let ck = ${U('cover')} * on * mix(1.0, 0.5, wgClose());
      gm.alb += vec3f(0.016, 0.0165, 0.018) * ck * select(1.0, 1.3, tg == ${k('nut')}); gm.gain *= 1.0 + ck; gm.fill *= 1.0 + 0.3 * ck;
    } else if (near > 0.0 && az > 0.9 && az < 1.22 && tg != ${k('kit')} && st > 4.5 && st < 7.46) {
      if (vp.y > 1.26) { c = ${slot('frame')}; } else if (vp.y < 1.1 && vp.y > 0.4 && st < 6.32 && az > 0.95) { c = ${slot('guide')}; }
    }
  }
  if (c != 99u) { wgTap(c, u, 0.0); }
  else {
    // broad differences between kinds of ironwork carry at a distance
    if (tg == ${k('spring')}) { gm.alb *= mix(vec3f(1.0), vec3f(1.3, 1.08, 0.92), on); }
    if (tg == ${k('hanger')}) { gm.gain *= mix(1.0, 1.5, on); gm.coat = mix(gm.coat, 0.5, on); }
    if (tg == ${k('pilot')} || tg == ${k('step')}) { gm.coat = mix(gm.coat, 0.8, on * saturate(${U('pilot')})); gm.coatR = mix(gm.coatR, 0.2, on * saturate(${U('pilot')})); gm.gain *= 1.0 + on * ${U('pilot')}; }
    if (tg == ${k('cast')}) { gm.coat = mix(gm.coat, 0.45, on); gm.gain *= mix(1.0, 1.2, on); }
    if (near <= 0.0) { return; }
    let an = abs(qn); u = q.xy;
    if (an.x > an.z && an.x > an.y) { u = q.zy; } else if (an.y > an.z) { u = q.xz; }
    let t = textureSampleLevel(wgD, sm, u * ${f(1 / TILE.m)}, 0, max(hL + ${f(Math.log2(TILE.n / TILE.m))}, 0.0)).rgb;
    let zone = smoothstep(4.4, 5.0, st) * (1.0 - smoothstep(11.0, 11.6, st)) * (1.0 - smoothstep(1.3, 1.9, vp.y));
    let ew = smoothstep(0.1, 0.6, edge);
    let worn = select(ew, max(smoothstep(0.5, 0.9, qn.y), 0.4), tg == ${k('step')} || tg == ${k('pilot')});
    hA = vec3f(max(t.x * max(worn, 0.25), ew * t.z * 0.7), t.y * zone * (1.0 - step(an.z, an.y) * step(an.x, an.y)), 0.5);
    hG = vec2f(0.0); hO = 1.0; proj = near * select(1.0, 0.4, tg == ${k('nut')} || tg == ${k('kit')});
  }
  let tone = (hA.z - 0.5) * proj * select(1.0, 1.6, c == ${slot('cover')}); let d = hA.x * proj * select(1.0, 0.0, mid == 17u && c == ${slot('guide')}); let o = hA.y * proj; let ao = mix(1.0, hO, proj);
  gm.alb *= (1.0 + tone); gm.gain *= 1.0 + tone; gm.coatR = clamp(gm.coatR - tone * 0.3, 0.12, 0.6);
  gm.ao *= ao;
  if (tg == ${k('pump')}) { gm.gain *= 1.15; }
  let pale = c == ${slot('cover')} || c == ${slot('pump')};
  hlCover(select(vec3f(0.85, 1.0, 1.25) * ${U('iChip')}, vec3f(0.07, 0.068, 0.064) * ${U('lime')}, pale), select(0.6, 0.85, pale), d * ${U('iK')});
  gm.coat *= 1.0 - d;
  gm.alb *= 1.0 - 0.5 * o; gm.cov *= 1.0 - o; gm.coat = max(gm.coat, 0.9 * o); gm.coatR = mix(gm.coatR, 0.14, o); gm.gain *= 1.0 + ${U('iOil')} * o;
  if (c != 99u) { wgBend(gm.n, (tu * hG.x + tv * hG.y) * proj * on * near); }
}
`;
};

//
