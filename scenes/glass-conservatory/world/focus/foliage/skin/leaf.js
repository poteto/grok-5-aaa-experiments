import { bakeLeafAtlas } from './bake.js';

const f = (v) => (Math.round(v * 1e4) / 1e4).toFixed(4);

const head = (K) => /* wgsl */ `
const LF_K: f32 = ${f(K)};
const FOL_K: f32 = LF_K;

fn folPick(mode: i32, cls: u32, rnd: f32, lr: f32, sx: f32) -> vec4f {
  let h = fract(vec3f(rnd * 17.31, rnd * 7.77 + sx * 0.31, rnd * 5.13 + sx * 0.57) + vec3f(0.21, 0.4, 0.63));
  if (mode == 0) { return vec4f(5.0 + floor(h.x * 2.0), 1.3, h.z, 0.0); }
  if (mode == 2) { return vec4f(7.0, select(0.6, 1.3, cls == 11u) * (0.85 + 0.3 * h.x), h.z, 0.0); }
  let strip = select(floor(h.y * 3.0), 3.0 + floor(h.y * 2.0), cls - 8u < 3u);
  return vec4f(strip, 9.0 / 16.0, (lr * 5.0 + floor(h.z * 16.0)) / 16.0, 1.0);
}
fn folSample(pk: vec4f, a: f32, v: f32, sx: f32, ux: vec2f, uy: vec2f) -> vec4f {
  let ac = min(a, 1.2);
  let sh = pk.w * (2.2 + 1.6 * ac) / 9.0;
  let uv = vec2f(pk.x * 0.125 + 0.005 + saturate(a) * 0.115, (v - pk.w * (ac * 2.2 + ac * ac * 0.8) / 9.0) * pk.y + pk.z);
  let lim = vec2f(0.02, 0.05);
  let gx = vec2f(ux.x * 0.23 * sx, (ux.y - sh * ux.x * 2.0 * sx) * pk.y);
  let gy = vec2f(uy.x * 0.23 * sx, (uy.y - sh * uy.x * 2.0 * sx) * pk.y);
  return textureSampleGrad(matTex1, repSamp, uv, clamp(gx, -lim, lim), clamp(gy, -lim, lim));
}

fn folSpots(p: vec2f, seed: f32, asp: f32, rag: f32) -> f32 {
  let c0 = hash22(vec2f(seed * 113.0, 7.1));
  let ctr = vec2f((c0.x * 1.6 - 0.8) * asp, 0.35 + 0.6 * c0.y);
  var o = 0.0;
  for (var i = 0; i < 3; i++) {
    let h = hash33(vec3f(seed * 71.0, f32(i) * 3.7, 1.9));
    let c = ctr + (h.xy - 0.5) * vec2f(asp * 0.9, 0.25);
    let r = 0.01 + 0.018 * h.z * h.z;
    let d = length((p - c) * vec2f(1.0, 0.8)) / r + rag;
    o = max(o, saturate(1.6 - d));
  }
  return o;
}
`;

const STRUCT = /* wgsl */ `
let fern = (bit & 1792u) != 0u;
var folLat = 0.0;
let folH = fract(rnd * vec4f(91.7, 57.3, 23.9, 71.1) + vec4f(0.31, 0.77, 0.19, 0.53));
let folPar = mode == 0;
let folPalm = folPar && (cls < 4u || cls == 18u);
let folNear = saturate(1.6 - max(fu, fv * 1.5) * 5.0) * plain;
var folV = vec4f(0.5, 0.5, 0.0, 0.5);
if (folNear > 0.0) { folV = folSample(folPick(mode, cls, rnd, lr0, sx), a, q.y, sx, ux, uy); }
let folG = (folV.xy * 2.0 - 1.0) * folNear;
let folT = clamp((folV.w - 0.5) * 2.8, -1.0, 1.2) * folNear;
{
  let tipK = smoothstep(0.0, 0.08, q.y) * (1.0 - 0.5 * smoothstep(0.85, 1.0, q.y));
  let rk = select(select(0.45, 0.8, fern), 0.9, folPar) * (0.7 + 0.6 * folH.x) * FOL_K * folKB().z;
  let shr = select(0.0, (2.2 + 1.6 * min(a, 1.2)) * 0.07, mode == 1);
  gq += vec2f(sx * (folG.x - folG.y * shr), folG.y) * rk * tipK;
  folLat = folV.z * folNear * tipK;
  if (mode == 1) { lat = folV.z * folNear * select(1.0, 0.75, fern); load = -folT * 0.12 - 0.02; }
  let rp = sin(q.y * (7.0 + 9.0 * folH.y) + folH.z * 40.0 + sx * 1.7 + folT * 2.0);
  gq += vec2f(sx * 0.3, 1.0) * rp * smoothstep(0.4, 1.0, a) * select(0.2, 0.08, folPar) * folNear * FOL_K;
}
`;

const FINISH = /* wgsl */ `
var folOcc = 0.0; var folFilm = 0.0;
{
  let KA = folKA(); let KB = folKB(); let KC = folKC(); let KD = folKD();
  let k1 = saturate(FOL_K);
  let k = FOL_K * mix(0.4, 1.0, green);
  let far2 = saturate(fw * 40.0);
  let vk = saturate((folLat - mix(0.4, 0.22, far2)) * mix(2.0, 3.0, far2)) * live;
  let vk2 = saturate(folLat * 2.5) * (1.0 - vk) * live;
  let gl2 = green * live;
  let ac = min(a, 1.0);
  let figL = false;
  let folH2 = fract(rnd * vec4f(113.1, 37.9, 151.3, 83.7) + vec4f(0.61, 0.13, 0.29, 0.87));
  let dome = (select(select(select(0.2, 0.3, mode == 2), 0.15, fern), 0.22, folPar) - ac * ac) * 0.8 + (smoothstep(0.0, 0.45, q.y) - 0.74) * 0.7;
  let form = dome * select(select(0.9, 1.1, fern), 1.0, folPar) * plain * k * KB.y;
  folOcc = form * select(0.8, 0.5, fern);
  let spread = (folH.z - 0.5) * select(1.0, 1.3, folPar);
  let grad = (q.y - 0.5) * (folH.w - 0.5) * 2.6 + q.x * (folH.x - 0.5) * 1.0;
  let sp1 = oxTri(dot(wp, vec3f(1.9, 1.3, 1.5)) + po * 3.1 + g2 * 0.4) * 0.6 + oxTri(dot(wp, vec3f(-1.4, 1.7, 1.8)) - po) * 0.6;
  let spray = oxSmooth(clamp(sp1 * 1.3 + spread * 0.8, -1.0, 1.0)) * gk * (0.5 + 0.5 * saturate(fw * 30.0));
  let tone = (folT * 0.4 + spread * 0.85 + spray * 0.55 + grad * 0.7 * plain) * k;
  let hue = ((folH.y - 0.5) * 1.0 + folT * 0.2 + grad * 0.4 + (q.y - 0.45) * 0.6 - spray * 0.5) * k * gl2;
  let calm = KD.x * gl2 * select(0.6, 1.0, folPalm || fern);
  alb *= mix(vec3f(1.0), exp2((tone * 0.9 + form * 0.4 - 0.02 * k) * vec3f(1.0) + hue * vec3f(0.22, 0.0, -0.18) + calm * vec3f(-0.10, 0.0, 0.16)), live);
  T *= exp2((tone * 0.4 - 0.02 * k) * live + calm * vec3f(-0.06, 0.0, 0.2));

  let shoot = oxSmooth(clamp(oxTri(dot(wp, vec3f(0.83, 0.52, -0.71)) * 1.1 + po * 5.3) * 0.8 + oxTri(dot(wp, vec3f(-0.45, 0.91, 0.66)) * 1.3 - po * 2.1) * 0.7, -1.0, 1.0));
  let fresh = oxSmooth(clamp(P.z * 1.1 + P.x * 0.7 + shoot * 0.75 * mix(0.5, 1.0, gk) + (folH2.x - 0.5) * 0.9 - (ex.y - 0.4) * 0.8, -1.0, 1.0));
  let olive = oxSmooth(clamp(P.y * 1.6 - g3 * 0.5 + (folH2.y - 0.5) * 0.7, -1.0, 1.0));
  let cv = KA.z * gl2;
  let fr2 = select(fresh, fresh * 0.7, fresh > 0.0);
  let cR = fr2 * vec3f(0.38, 0.34, 0.18) + olive * vec3f(0.05, -0.05, 0.14) + vec3f(0.0, 0.02, 0.0);
  alb *= exp2(cR * cv);
  T *= exp2((fr2 * vec3f(0.2, 0.2, 0.16) + olive * vec3f(0.04, -0.04, 0.08)) * cv);

  let vs = select(select(select(select(mix(0.8, 1.1, far2), 0.5, mode == 2), 0.6, fern), 0.5, folPar), 1.25, figL) * (0.8 + 0.4 * folH.w) * k;
  let ribW = (0.05 - 0.038 * q.y);
  let rib2 = (1.0 - smoothstep(ribW * 0.5, ribW * 1.2 + fu, a)) * plain * live / (1.0 + fu * 6.0);
  let vcol = mix(alb * 1.6, vec3f(luma(alb)) * vec3f(1.9, 2.0, 1.35), 0.35);
  alb = mix(alb, vcol, saturate(vk * 0.7 * vs + rib2 * 0.6 * vs));
  alb *= 1.0 + vk2 * 0.15 * vs;
  if (under && folPar) { alb = mix(alb, alb * vec3f(0.86, 0.9, 0.92), k1); }

  let ag = KA.w * green * plain;
  let oldS = mat * 0.55 + (ex.y - 0.4) * 0.8 + (folH2.z - 0.5) * 1.5 - fresh * 0.3;
  let sen = saturate((oldS - (1.2 - 0.25 * KA.w)) * 5.0) * saturate(ag * 2.0);
  let senM = sen * saturate(0.35 + 0.9 * q.y + 0.4 * ac - 0.6 * saturate(folLat * 1.5) - 0.8 * rib2 + folT * 0.3);
  let senC = mix(vec3f(0.20, 0.16, 0.025), vec3f(0.15, 0.12, 0.03), folH2.w) * select(1.0, 1.2, under);
  alb = mix(alb, senC * (0.85 + 0.3 * folT), senM * 0.75);
  T = mix(T, vec3f(0.30, 0.20, 0.03) * max(tr, 0.4), senM * 0.6);
  let expo = saturate((si.col.a - 0.6) * 2.5);
  let worn = saturate((folH.x * 0.5 + mat * 0.25 + 0.1 + min(ex.y, 0.7) * 0.6 + min(dmg, 0.3) + expo * 0.1 + sen * 0.3 - (1.08 - 0.22 * KA.w)) * 8.0) * saturate(ag * 2.0);
  var dead2 = 0.0;
  if (worn > 0.0) {
    var sp = 0.0;
    if (folNear > 0.0 && !folPar) {
      let asp = select(0.25, 0.12, fern); sp = folSpots(vec2f(q.x * asp, q.y), rnd, asp, folT * 0.15) * folNear;
    }
    let les = smoothstep(0.55, 0.65, sp) * worn;
    let ring = smoothstep(0.25, 0.55, sp) * worn * (1.0 - les);
    let tipOn = step(select(0.45, 0.2, folPar), folH.y) * worn;
    let reach = select(0.08, 0.14, folPar) * folH2.w + 0.03;
    let scorch = select(0.0, 0.5 * smoothstep(0.55, 1.0, q.x * select(-1.0, 1.0, folH2.x > 0.5)) * smoothstep(0.3, 0.7, q.y) * step(0.6, folH2.y), !folPar);
    let te = q.y + ac * ac * 0.06 + q.x * (folH.w - 0.5) * 0.12 + nz * 0.02 + folT * 0.015 + reach - 1.0 + scorch * 0.4;
    let ew = 0.012 + fv;
    let dry = smoothstep(0.0, ew, te) * tipOn;
    let dryR = smoothstep(-0.10, 0.0, te) * tipOn * (1.0 - dry);
    dead2 = max(les, dry); let ring2 = max(ring, dryR) * gl2;
    alb = mix(alb, vec3f(0.17, 0.14, 0.03), ring2 * 0.55);
    let straw = mix(vec3f(0.09, 0.06, 0.033), vec3f(0.17, 0.125, 0.075), smoothstep(0.0, 0.12, te) * select(0.6, 1.0, folPar));
    alb = mix(alb, straw * (0.8 + 0.4 * folH.z + 0.2 * folT), dead2 * 0.9);
    T = mix(T, vec3f(0.05, 0.03, 0.012) * tr, dead2 * 0.9);
    gq *= 1.0 - 0.5 * dead2;
  }

  let keep = saturate(KD.y) * select(0.25, 1.0, folPalm || fern);
  let gb = saturate(KB.x) * (1.0 - 0.6 * keep);
  let fam = select(select(select(select(0.8, 1.25, (bit & 4288u) != 0u), 1.1, folPalm), 0.3, fern), 0.35, figL);
  let gsel = folH.w * 0.75 + (spray * 0.5 + 0.5) * 0.25 + (fam - 0.8) * 0.3;
  let gloss = smoothstep(0.55, 0.8, gsel) * saturate(fam) * select(1.0, 0.0, under);
  let up = saturate(si.n.y * 1.5 - 0.3) * select(1.0, 0.0, under);
  let dust = up * expo * saturate(ex.y * 1.6 - 0.3 + (folH.z - 0.5) * 0.8) * saturate(0.6 + (1.0 - q.y) * 0.4) * k1 * live;
  let seg = saturate(1.0 - abs(q.y - (0.3 + 0.45 * folH.y)) * 2.6);
  let vph = select(q.y * 9.0 - a * 2.2 - a * a * 0.8 + lr0 * 5.0, q.y * 5.0 + folH.z * 3.0, folPar);
  let vi0 = floor(vph); let vf = smoothstep(0.0, 1.0, fract(vph));
  let seedP = vec2f(sx * 7.0 + floor(rnd * 997.0), 3.0);
  let ph3 = mix(hash33(vec3f(vi0, seedP)), hash33(vec3f(vi0 + 1.0, seedP)), vf) - 0.5;
  let pk = saturate(1.5 - fv * 50.0) * plain * smoothstep(0.0, 0.25, a);
  let wax = saturate(0.55 + folT * 0.7 + ph3.z * 1.0 * pk - ac * ac * 0.3 + select(0.0, seg * 0.8 - 0.3, folPalm));
  let worn2 = max(dead2, senM * 0.6);
  let clean = (1.0 - 0.6 * vk) * (1.0 - 0.3 * dust) * (1.0 - 0.8 * worn2);
  let dspec = (KC.z * select(1.0, 0.6, under && !folPar) + KC.x * gloss * (0.3 + 1.4 * wax)) * clean;
  let hush = select(0.0, KD.w, fern);
  folSpec = vec4f(mix(1.0, dspec, gb), gloss * gb, hush * 1.5, hush * 0.6);
  folTilt = ph3.xy * 0.28 * pk * gb;
  even *= mix(1.0, (0.55 + 0.7 * gloss) * (0.6 + 0.7 * wax) * select(1.0, 0.6, under && !folPar) * clean, gb);
  s2 = mix(s2, mix(max(s2, 0.16), 0.035 + 0.02 * folH2.x, gloss * (0.4 + 0.6 * wax)), gb * select(1.0, 0.0, under));
  s2 = mix(s2, 0.35, worn2);
  sky = mix(sky, sky * (0.2 + 1.3 * gloss * wax), gb) * (1.0 - vk) * (1.0 - 0.5 * dust) * (1.0 - worn2);
  let damp = saturate((folH2.y * 0.8 + g1 * 0.35 + expo * 0.3 - 0.85) * 5.0) * select(1.0, 0.0, under) * saturate(fam) * (0.3 + 0.9 * wax) * (1.0 - worn2);
  folFilm = saturate(KA.y) * (1.0 - 0.8 * saturate(damp)) * (1.0 - 0.7 * keep);
  alb = max(mix(vec3f(luma(alb)), alb, 1.0 - 0.16 * saturate(KB.x) * (0.5 + 0.5 * gl2) - 0.1 * calm), vec3f(0.0)) * (1.0 + KB.w * gb * (1.0 - gloss * 0.5));

  let dist = saturate((length(wx) + length(wy) - 0.004) * 120.0);
  folOcc += clamp((si.n.y - 0.2) * 0.45, -0.2, 0.2) * dist * k * KB.y;
  folOcc += clamp((si.col.a - 0.8) * 1.0, -0.25, 0.15) * k * KB.y;
  let fold = (folH.y - 0.3) * select(0.6, 1.1, folPalm);
  gq.x += q.x * fold * plain * k;
  gq.y += ((q.y - 0.5) * (folH.z - 0.5) * 0.8 + q.x * (folH.w - 0.5) * 0.4) * plain * k;
  alb *= 1.0 + KC.y;
}
`;

const STOCK_V = `let folS = folSample(folPick(1, 0u, rnd, fract(si.extra.z), sx), a, q.y, sx, dux, duy); let V = vec4f(0.5 + (folS.xy - 0.5) * 0.8, folS.z, 1.0 - folS.w);`;

export function leafSource(src, K = 1) {
  const at = src.indexOf('fn baseSurface');
  if (at < 0) return null;
  const cut = src.search(/fn materialSurface\s*\(/);
  if (cut < 0) return null;
  let stock = src.slice(0, cut),
    opt = src.slice(cut);
  const R1 =
    /if \(mode == 1\) \{[\s\S]*?\n  \} else if (\(mode == 0\) \{[\s\S]*?\n  \})\n(?=\s*gq = select\(gq, -gq, under\);)/;
  const R2 = /let c2 = cross\(wy, si\.n\);/;
  const R3 = /let V = textureSampleGrad\(matTex1[\s\S]*?\);\n/;
  const R4 = /s\.albedo = alb; s\.roughness = rough;/;
  const R5 = /(s\.aux = vec4f\(even, occl[^\n]*;)/;
  const need = [
    'let mid',
    'var lat',
    'var load',
    'var gq',
    'let plain',
    'let rnd',
    'let cls',
    'let tr',
    'let green',
    'var alb',
    'var T',
    'var live',
    'var s2',
    'var even',
    'var sky',
    'let sx',
    'let fv',
    'let fw',
    'let wp',
    'let po',
    'let g2',
    'let gk',
    'let nz',
    'let lr0',
    'let under',
    'let mat',
    'let dmg',
  ];
  if (
    !R1.test(opt) ||
    !R2.test(opt) ||
    !R3.test(stock) ||
    !R4.test(stock) ||
    need.some((n) => !opt.includes(n + ' ')) ||
    !/let petal/.test(stock)
  )
    return null;
  opt = opt
    .replace(
      R1,
      (m, rest) =>
        `  { let gq0 = gq; if ${rest}\n    gq = gq0; }\n` +
        (/let fern /.test(opt) ? STRUCT.replace('let fern = (bit & 1792u) != 0u;', '') : STRUCT),
    )
    .replace(R2, (m) => FINISH + '  ' + m)
    .replace(
      R5,
      '$1\n  s.aux.y = clamp(s.aux.y + folOcc, -0.65, 0.35); s.aux.w = folFilm;\n  folN = normalize(s.n - t1 * (inverseSqrt(max(dot(t1, t1), 1e-30)) * folTilt.x) - t2 * (inverseSqrt(max(dot(t2, t2), 1e-30)) * folTilt.y));',
    );
  stock = stock.replace(R3, () => STOCK_V + '\n');
  const out = head(K) + stock + opt;
  return (out.match(/matTex1/g) || []).length === 1 ? out : null;
}

export function installLeaf(M, engine, K = 1) {
  const m = M?.leaf;
  if (!(K > 0) || !m?.wgsl || !engine?.device) return false;
  const wgsl = leafSource(m.wgsl, Math.min(K, 2));
  if (!wgsl) {
    console.warn('leaf surface layer skipped');
    return false;
  }
  M.leaf = { ...m, wgsl, folSrc: wgsl, folBase: m.wgsl, tex1: bakeLeafAtlas(engine.device) };
  return true;
}
