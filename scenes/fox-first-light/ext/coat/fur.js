import { GN, GC, G0, NSLAB } from './blend.js';

export const FUR_KNOBS = {
  fur: 1,
  calm: 0.65,
  tips: 0.8,
  tipK: 0.7,
  tipLen: 1,
  tipWid: 0.9,
  tipGrey: 0.5,
  uncomb: 1.15,
  grizzle: 0.85,
  grizDeep: 0.6,
  mute: 0.4,
  tipComp: 0.8,
  white: 0.5,
  whiteForm: 1,
  whiteTex: 1.5,
  feather: 1.2,
  tailTone: 0.6,
  even: 0.55,
  blend: 1,
  weave: 0.6,
  wisp: 1,
  sunGrey: 0.6,
  tailTip: 1,
  fine: 1,
  beside: 1,
};

export const BESIDE = {
  grizzle: 0.35,
  grizDeep: 0,
  mute: 0,
  sunGrey: 0.3,
  tailTone: 0.4,
  tips: 0.6,
  tipK: 0.8,
  fine: 0.4,
  white: 0,
  whiteForm: 0.5,
  whiteTex: 0.5,
};
export function packFur(d, row, K0, master, q, means, grid, beside) {
  let K = K0;
  if (beside) {
    K = { ...K0 };
    for (const n in BESIDE) K[n] = K0[n] * (1 + (BESIDE[n] - 1) * beside);
  }
  d.set(
    [
      Math.max(0, K.fur) * master,
      Math.min(1, K.calm),
      K.tips,
      K.tipK,
      Math.max(0.4, K.tipLen),
      K.tipWid,
      Math.min(1, K.tipGrey),
      K.uncomb,
      K.grizzle,
      K.grizDeep,
      K.mute,
      K.tipComp,
      K.white,
      K.whiteForm,
      K.whiteTex,
      K.feather,
      K.tailTone,
      q,
      means ? 1 : 0,
      Math.min(1, K.even),
      Math.min(1.5, K.blend),
      Math.min(1, K.weave),
      Math.min(2, K.wisp),
      grid ? 1 : 0,
      K.sunGrey,
      K.tailTip,
      K.fine,
      0,
    ],
    row * 4,
  );
}

const half = (x) => {
  const e = (x >> 10) & 31,
    m = x & 1023,
    s = x & 0x8000 ? -1 : 1;
  return e === 0 ? s * m * 5.96e-8 : s * (1 + m / 1024) * 2 ** (e - 15);
};
const LIN = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);

export function tuftMeans(head, pts) {
  const H = new Uint32Array(head.buffer, head.byteOffset, head.byteLength >> 2),
    P = new Uint32Array(pts.buffer, pts.byteOffset, pts.byteLength >> 2);
  const nH = Math.floor(H.length / 12);
  if (nH < 100 || H[7] !== 0 || H[19] !== 5) return null;
  const acc = new Float32Array(4096 * 4),
    step = Math.max(1, Math.floor(nH / 100000));
  for (let s = 0; s < nH; s += step) {
    const o = 12 * s,
      b = H[o + 7];
    if (b !== 5 * s) break;
    if ((H[o + 11] >> 8) & 255) continue;
    const q = 4 * b;
    if (q + 20 > P.length) break;
    const ti = half(P[q + 13] >>> 16) + 1024 * half(P[q + 17] >>> 16);
    if (!(ti >= 0 && ti < 4096)) continue;
    const a = 4 * ti,
      c = P[q + 14];
    acc[a] += LIN[c & 255];
    acc[a + 1] += LIN[(c >> 8) & 255];
    acc[a + 2] += LIN[(c >> 16) & 255];
    acc[a + 3]++;
  }
  let n = 0;
  for (let i = 0; i < 4096; i++) {
    const c = acc[4 * i + 3];
    if (c > 0) n = i + 1;
    if (c >= 4) {
      for (let j = 0; j < 3; j++) acc[4 * i + j] /= c;
      acc[4 * i + 3] = 1;
    } else acc.fill(0, 4 * i, 4 * i + 4);
  }
  return n ? acc.subarray(0, 4 * n) : null;
}

export const FUR_HEAD = /* wgsl */ `
var<private> fuOn: bool = false;
var<private> fuOff: vec3f;   // tip offset, world
var<private> fuG: vec4f;     // extra length, width scale, calm, share of lock gathering taken back
var<private> fuT: vec4f;     // tip gain, segment length in t, tip width scale, grey
var<private> fuC: vec4f;     // gain, saturation kept, albedo gain, feather fade
var<private> fuWh: vec4f;    // white gain, white texture, white share, ramp along the hair
var<private> fuB: vec4f;     // colour this hair takes across the boundary, share
var<private> fuS: vec4f;     // softened whiteness, weight, outline fade, wisp
var<private> fuF: vec4f;     // fine grain in stops, its place along the hair, share of white tail tip, -

fn fuR(h: u32) -> vec4f { return vec4f(vec4u(h, h >> 8u, h >> 16u, h >> 24u) & vec4u(255u)) / 255.0; }
fn fuH(c: vec3i) -> u32 { let q = vec3u(c + vec3i(2048)); return hashU((q.x * 73856093u) ^ (q.y * 19349663u) ^ (q.z * 83492791u)); }
// Place of point i along the hair. On a hair with a pale tip the last two segments are short.
fn fuAt(i: u32, n: u32) -> f32 {
  let t = f32(i) / f32(n);
  if (fuT.y <= 0.0) { return t; }
  let d = fuT.y;
  if (i + 2u >= n) { return 1.0 - d * f32(n - i); }
  return (1.0 - 2.0 * d) * f32(i) / f32(n - 2u);
}
`;

export const furGrid = (g) => /* wgsl */ `
fn fuG1(i: u32) -> f32 { return ctK4(${g + 2 * NSLAB}u + i / 4u)[i & 3u]; }
// Share of white fur around rest point p.
fn fuGrid(p: vec3f) -> f32 {
  let q = clamp((vec3f(p.xy, abs(p.z)) - vec3f(${G0.map((v) => v.toFixed(4)).join(', ')})) / ${GC}, vec3f(0.0), vec3f(${GN[0] - 1.01}, ${GN[1] - 1.01}, ${GN[2] - 1.01}));
  let f = floor(q); let w = q - f; let c = vec3u(f); let i = c.x + ${GN[0]}u * (c.y + ${GN[1]}u * c.z);
  let a = mix(mix(fuG1(i), fuG1(i + 1u), w.x), mix(fuG1(i + ${GN[0]}u), fuG1(i + ${GN[0] + 1}u), w.x), w.y);
  let j = i + ${GN[0] * GN[1]}u;
  let b = mix(mix(fuG1(j), fuG1(j + 1u), w.x), mix(fuG1(j + ${GN[0]}u), fuG1(j + ${GN[0] + 1}u), w.x), w.y);
  return mix(a, b, w.z);
}
fn fuWhite(c: vec3f) -> f32 { let mx = max(max(c.r, c.g), max(c.b, 1e-4)); return (1.0 - smoothstep(0.3, 0.7, (mx - min(min(c.r, c.g), c.b)) / mx)) * smoothstep(0.12, 0.25, dot(c, LW)); }
`;

export const furSetup = (row, mrow, g) => /* wgsl */ `
  if (ctUse && !whisk && ((h2.w >> 8u) & 255u) == 0u && K >= 5u) {
    let f0 = ctK4(${row}u);
    if (f0.x > 0.0) {
      let f1 = ctK4(${row + 1}u); let f2 = ctK4(${row + 2}u); let f3 = ctK4(${row + 3}u); let f4 = ctK4(${row + 4}u); let f5 = ctK4(${row + 5}u); let f6 = ctK4(${row + 6}u);
      let k = min(f0.x, 2.0);
      let fx = (anr.x - u.m8.x) / max(u.m8.y - u.m8.x, 0.05);   // 0 rump .. 1 chest
      let dn = u.m8.z - anr.y;                                   // below the spine
      let tail = saturate(gTail * 3.0);
      var C0 = mid.c.rgb;
      let tipO = rpt(h1.w + K - 1u).o;
      let hs = hashU(s * 29u + 7717u); let hr = fuR(hs); let hr2 = fuR(hashU(hs ^ 0x2c1b3c6du));
      fuB = vec4f(0.0); fuS = vec4f(0.0); fuF = vec4f(0.0);
      // softer boundary between white and russet: hairs take the mix found nearby, partly hair by hair
      if (f5.w > 0.5 && f5.x > 0.0 && anr.x > 0.1 && bone < 26u && !(bone >= 10u && bone < 16u)) {
        let bp = anr + tipO * 0.75;
        let gw = fuGrid(bp);
        let band = smoothstep(0.02, 0.22, min(gw, 1.0 - gw));
        let c3 = rpt(h1.w + 3u).c.rgb; let l3 = dot(c3, LW);
        if (band > 0.0 && l3 > 0.09) {
          let ow = fuWhite(c3);
          let sl = clamp((bp.x - ${G0[0]}) / ${((GN[0] - 1) * GC).toFixed(4)} * ${NSLAB}.0 - 0.5, 0.0, ${NSLAB - 1}.0);
          let s0 = u32(sl); let s1 = min(s0 + 1u, ${NSLAB - 1}u); let sf = sl - f32(s0);
          let cw = mix(ctK4(${g}u + 2u * s0).rgb, ctK4(${g}u + 2u * s1).rgb, sf);
          let cr = mix(ctK4(${g + 1}u + 2u * s0).rgb, ctK4(${g + 1}u + 2u * s1).rgb, sf);
          // small groups of hairs cross the boundary together
          let gr = fuR(fuH(vec3i(floor(bp / vec3f(0.01, 0.004, 0.004))))).y;
          let jit = mix(hr2.x, gr, 0.5);
          let pick = smoothstep(-0.15, 0.15, gw - (0.1 + 0.8 * jit));
          let tw = mix(gw, pick, f5.y);
          let rel = clamp(l3 / max(dot(mix(cr, cw, ow), LW), 1e-3), 0.75, 1.25);
          var keep = 1.0;
          let e0 = u.eyes[0].center; let e1 = u.eyes[1].center;
          if (e0.w > 0.0) { keep = smoothstep(1.3, 2.4, min(distance(anr, e0.xyz), distance(anr, e1.xyz)) / e0.w) * (1.0 - smoothstep(e0.y, e0.y + 0.02, anr.y)); }
          let amt = saturate(f5.x * min(k, 1.0)) * band * keep * smoothstep(0.09, 0.14, l3) * smoothstep(0.13, 0.17, bp.x);
          // mix in a perceptual space so the middle stays warm and light
          let tgt = mix(sqrt(cr), sqrt(cw), tw);
          // a hair that stays on its own side keeps its own colour
          let stay = 1.0 - saturate(abs(tw - ow) * 2.5);
          fuB = vec4f(mix(tgt * tgt * rel, c3, stay), amt);
          fuS = vec4f(tw, amt, 0.0, 0.0);
          C0 = mix(C0, fuB.rgb, amt);
        }
      }
      let l0c = dot(C0, LW);
      let mx = max(max(C0.r, C0.g), max(C0.b, 1e-4));
      let pale = smoothstep(0.25, 0.45, l0c) * (1.0 - smoothstep(0.3, 0.55, (mx - min(min(C0.r, C0.g), C0.b)) / mx));
      let head = select(0.0, 1.0, bone >= 8u && bone < 16u);
      let lng = smoothstep(0.012, 0.028, wl.y);
      let lod = 1.0 - smoothstep(0.0018, 0.0045, pix);          // fine terms hold in the hunt, thin out in the stalk
      fuOn = true; fuOff = vec3f(0.0); fuT = vec4f(0.0); fuWh = vec4f(1.0, 0.0, 0.0, 0.0);
      let body = max((1.0 - smoothstep(0.1, 0.17, dn)), tail);
      let trunk = lng * body * (1.0 - head);

      // grizzled saddle: back and rump, blending out over several centimetres toward the flank and neck
      let n1 = vnoise3(anr * vec3f(7.0, 10.0, 9.0) + 41.0) - 0.5;
      let dz = dn + 0.05 * n1;
      let saddle = smoothstep(0.09, -0.03, dz) * (1.0 - smoothstep(0.7, 1.15, fx));
      let rump = (1.0 - smoothstep(0.1, 0.6, fx)) * smoothstep(0.16, 0.02, dz);
      let zone = max(saddle, 0.85 * rump) * (1.0 - tail) * (1.0 - head);
      let rus = (1.0 - pale) * smoothstep(0.04, 0.09, l0c);
      let gz = f2.x * k * zone * rus;
      let tz = f4.x * k * tail * rus * (0.5 + 0.5 * smoothstep(-0.4, 0.6, Nr.y));
      // seen from the sun's side the coat turns brighter and more orange; hold the grey there
      let lh = normalize(vec3f(u.light.x + 1e-5, 0.0, u.light.z)); let vh = normalize(vec3f(V.x + 1e-5, 0.0, V.z));
      let sunSide = smoothstep(-0.1, 0.6, dot(vh, lh)) * f6.x * k * rus * (1.0 - 0.5 * head);
      let mu = f2.z * k * rus * (1.0 - 0.3 * head);
      var gain = exp2(-0.3 * f2.y * gz - 0.3 * tz - 0.12 * sunSide * (0.4 + 0.6 * zone) + 0.12 * mu);
      var sat = max(0.3, 1.0 - 0.25 * gz - 0.2 * tz - 0.2 * mu - 0.1 * sunSide);

      // even out part of the hair-to-hair contrast that reads as long streaks
      var ag = 1.0;
      let calm = saturate(f0.y * k) * trunk * (1.0 - 0.8 * pale) * (1.0 - 0.3 * tail);
      if (f4.z > 0.5 && trunk > 0.0) {
        let ti = min(u32(unpack2x16float(pts[h1.w + 3u].y).y) + 1024u * u32(unpack2x16float(pts[h1.w + 4u].y).y), 4095u);
        let mm = ctK4(${mrow}u + ti);
        let c3 = rpt(h1.w + 3u).c.rgb; let a = max(dot(c3, LW), 1e-3); let b = max(dot(mm.rgb, LW), 1e-3);
        let same = mm.w * (1.0 - smoothstep(0.25, 0.7, length(c3 / a - mm.rgb / b)));
        ag = pow(clamp(b / a, 0.4, 2.5), f4.w * min(k, 1.5) * trunk * same * (1.0 - 0.7 * pale) * (1.0 - fuB.w));
      }

      // less even combing
      var own = tipO - Nr * dot(tipO, Nr); own = own / max(length(own), 1e-4);
      let side = cross(Nr, own);
      let uc = f1.w * min(k, 1.5) * trunk * lod * (1.0 - 0.4 * tail);
      var o = side * ((hr.x - 0.5) * 0.55 * wl.y * uc) + Nr * ((hr.y - 0.5) * 0.12 * wl.y * uc);
      var ext = (hr.z - 0.5) * 0.3 * uc;
      var wsc = 1.0; var fade = 0.0;

      // looser tail: hairs fan apart in loose groups, some reach further out and all thin toward their ends
      let fe = f3.w * min(k, 1.5) * tail;
      if (fe > 0.0) {
        let fo = hr2.x * hr2.x;
        let gp = anr + tipO * 0.6;
        let sw1 = vnoise3(gp * vec3f(22.0, 40.0, 40.0) + 17.0) - 0.5;
        ext += fe * (0.25 * fo - 0.05);
        o += (Nr * (0.12 * fo - 0.02 + 0.2 * sw1) + side * ((hr2.y - 0.5) * 0.25 + 0.5 * sw1)) * (wl.y * fe);
        fade = min(1.0, fe * (0.4 + 0.4 * fo));
        // the white tip reaches a little further up the tail
        let tt = smoothstep(-0.535, -0.565, (anr + tipO * 0.8).x + 0.02 * (hr2.z - 0.5)) * f6.y * min(k, 1.0) * tail;
        fuF.z = saturate(tt) * (1.0 - pale);
      }

      // wispy outline: a few fine hairs stand off the coat, and outer fur thins where it is seen edge on
      let wk0 = f5.z * min(k, 1.5) * smoothstep(0.01, 0.025, wl.y) * (1.0 - tail) * select(1.0, 0.0, bone >= 10u && bone < 16u) * smoothstep(0.12, 0.2, anr.y);
      if (wk0 > 0.0) {
        let hw = fuR(hashU(hs ^ 0x68e31da4u));
        let edge = 1.0 - smoothstep(0.1, 0.6, abs(dot(N, V)));
        let far = 1.0 - smoothstep(0.003, 0.007, pix);
        if (hw.x < 0.12) {
          let reach = (0.5 + 0.5 * hw.y) * wk0 * far;
          ext += 0.18 * reach;
          o += (Nr * 0.13 + side * ((hw.z - 0.5) * 0.4)) * (wl.y * reach);
          fuS.w = reach;
        }
        fuS.z = saturate(wk0) * edge * (0.6 + 0.4 * hw.w);
      }

      // short pale tips, one hair at a time
      let share = mix(0.15, 1.0, zone) * trunk * (1.0 - 0.6 * tail) * (1.0 - pale) * smoothstep(0.03, 0.07, l0c);
      let dens = min(0.5, 0.07 * f0.z * min(k, 1.5) * share * clamp(j1.x, 1.0, 3.0) * (0.6 + 0.8 * saturate(0.5 + 2.0 * n1)));
      let tg = 1.3 * f0.w;
      let gd = select(0.5, 1.4, gloss > 0.5);
      if (Mm >= 4u && lod > 0.0 && hr.w < dens * gd) {
        let d = clamp(0.0045 * f1.x * (0.7 + 0.7 * hr2.z) / max(wl.y, 0.01), 0.07, 1.0 / f32(Mm - 1u));
        let wd = max(0.0019, 1.5 * pix) * f1.y * (0.8 + 0.4 * hr2.w);
        fuT = vec4f(tg * (0.6 + 0.8 * hr2.y) * lod, d, clamp(wd / max(width, 1e-5), 1.0, 4.0), f1.z);
        o += side * ((hr2.w - 0.5) * 0.3 * wl.y * uc) + Nr * (0.06 * wl.y);
      }
      gain /= 1.0 + 0.3 * dens * tg * lod * f2.w * clamp(f1.y * f1.x, 0.3, 2.5);
      // fine grain: each hair carries a short lighter or darker stretch at its own place
      fuF.x = (fract(hr.w * 7.13 + hr2.z) - 0.5) * 0.7 * f6.z * min(k, 1.5) * trunk * lod * (1.0 - pale) * mix(0.6, 1.0, zone);
      fuF.y = 0.45 + 0.45 * fract(hr.x * 5.31 + hr2.w);

      // white fur on cheek and chest
      let wk = pale * (1.0 - tail) * min(k, 1.5);
      if (wk > 0.01) {
        var sd = lh - vh * dot(lh, vh); sd = sd / max(length(sd), 0.35);
        let key = dot(N, normalize(sd * 0.25 + vh * 0.6 + vec3f(0.0, 1.0, 0.0)));
        // white fur mostly faces down; centre on its measured mean
        let form = 0.5 * (key + 0.25) + 0.2 * clamp(gForm, -1.0, 1.0);
        // small groups of hairs, drawn out along the lie: back along the cheek, down the chest
        let gp = anr + tipO * 0.7;
        let ch = 1.0 - smoothstep(0.24, 0.3, anr.x);
        let cs = mix(vec3f(0.012, 0.004, 0.005), vec3f(0.006, 0.016, 0.006), step(0.5, ch));
        let cr = fuR(fuH(vec3i(floor(gp / cs))));
        let soft = vnoise3(gp / (cs * 1.6) + 3.0) - 0.5;
        let tex = ((cr.x - 0.5) * 0.9 + soft * 1.5 + (hr2.z - 0.5) * 0.9) * mix(1.4, 0.9, ch);
        fuWh = vec4f(exp2(wk * (-0.3 * f3.x + f3.y * clamp(form, -0.35, 0.3))), wk * f3.z * tex * lod, wk, wk * f3.z * lng);
      }
      fuOff = R * o;
      fuG = vec4f(ext, wsc, calm, 0.5 * saturate(uc));
      fuC = vec4f(gain, sat, ag, fade);
    }
  }
`;

export const FUR_OFF = ' if (fuOn) { off += (off * fuG.x + fuOff) * (t * t) - lk * (fuG.w * t * (0.4 + 0.6 * t)); }';

export const furPre = (fg) => /* wgsl */ `
  if (fuOn && fuG.z > 0.0) {
    vmul = mix(vmul, vec3f(1.0), fuG.z);
    gSeed = mix(gSeed, 0.5, fuG.z);
    ${fg ? 'fgRel *= 1.0 - fuG.z;' : ''}
  }
`;
export const FUR_ALB =
  ' if (fuOn) { qc = mix(mix(qc * fuC.z, fuB.rgb, fuB.w * (0.75 + 0.25 * t)), vec3f(0.68, 0.64, 0.56), fuF.z); }';
export const FUR_PT = ' if (fuOn) { grainK.y *= 1.0 - fuG.z; gH = mix(gH, 0.28 + 0.64 * t, 0.5 * fuG.z); }';
export const FUR_DEP = [
  'vec4f(q.d.xyz, contactK(P[i]))',
  'vec4f(mix(q.d.xyz, vec3f(0.28 + 0.58 * sqrt(t), 0.5, 0.5), vec3f(0.4, 1.0, 1.0) * fuG.z), contactK(P[i]))',
];

export const FUR_POST = /* wgsl */ `
    var fuWd = 1.0;
    if (fuOn) {
      var c = col;
      let l = dot(c, LW);
      c = max(mix(vec3f(l), c, fuC.y), vec3f(0.0)) * fuC.x;
      if (fuF.x != 0.0) { let e = (t - fuF.y) * 4.0; c *= exp2(fuF.x * (saturate(1.0 - e * e) - 0.3)); }
      if (fuT.y > 0.0 && i + 3u >= Mm) {
        let w = select(select(0.0, 1.0, i + 2u == Mm), 0.55, i + 1u == Mm);
        if (w > 0.0) {
          let lc = dot(c, LW);
          let pc = mix(c, lc * vec3f(1.18, 0.97, 0.8), fuT.w) * (1.0 + fuT.x);
          c = mix(c, pc, w);
          fuWd = mix(1.0, fuT.z, w * saturate(fuT.x * 2.0));
        } else { c *= 1.0 - 0.15 * saturate(fuT.x); }
      }
      if (fuWh.z > 0.0) {
        let ramp = smoothstep(0.1, 0.9, t);
        let g = fuWh.x * exp2(clamp(0.45 * fuWh.y, -0.6, 0.5) * (0.5 + 0.5 * ramp) + 0.25 * fuWh.w * (ramp - 0.65));
        // shaded white fur leans cool
        c *= g * mix(vec3f(1.0), vec3f(0.97, 1.0, 1.04), saturate((1.0 - g) * 2.5));
      }
      col = mix(c, col, gSnow);
      fuWd *= fuG.y * (1.0 - 0.4 * saturate(fuS.w));
    }
`;
export const FUR_COV =
  ' if (fuC.w > 0.0) { cov *= 1.0 - saturate(fuC.w) * smoothstep(0.4, 1.0, t); } if (fuOn) { let ot = smoothstep(0.35, 1.0, t); cov *= (1.0 - 0.55 * fuS.z * ot) * (1.0 - 0.6 * saturate(fuS.w) * ot); }';

export const FUR_HOST = [
  [
    'let wh = fc.y; let sharp = smoothstep(0.3, 0.7, wh);',
    'let wh = mix(fc.y, fuS.x, fuS.y); let sharp = mix(smoothstep(0.3, 0.7, wh), wh, saturate(fuS.y * 1.5));',
  ],
  [
    'seatAt(anr, N, spt(h1.w, K, f32(K >> 1u)).c.rgb,',
    'seatAt(anr, N, mix(spt(h1.w, K, f32(K >> 1u)).c.rgb, fuB.rgb, fuB.w),',
  ],
  ['let fleck = select(0.0, u.m5.y *', 'let fleck = select(0.0, (1.0 - fuG.z) * u.m5.y *'],
  ['(min(tau, 8.0) - tauAvg) * 0.9 *', '(min(tau, 8.0) - tauAvg) * 0.9 * (1.0 - 0.6 * fuG.z) *'],
];
