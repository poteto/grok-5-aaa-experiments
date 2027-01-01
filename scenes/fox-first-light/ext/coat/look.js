import { PATCH_WGSL, SITES, CUT } from './patch.js';
import {
  FUR_HEAD,
  furSetup,
  FUR_OFF,
  furPre,
  FUR_ALB,
  FUR_PT,
  FUR_POST,
  FUR_COV,
  furGrid,
  FUR_HOST,
  FUR_DEP,
} from './fur.js';
import { GROWS } from './blend.js';

export const ROW_U = 48,
  ROW_T2 = 16,
  ROW_T3 = 32;
export const ROW_S = ROW_U + 4096 * 4,
  ROW_F = ROW_S + 4 * SITES,
  ROW_L = ROW_F + 8,
  ROW_M = ROW_L + 8,
  ROW_G = ROW_M + 4096;
export const EXTRA = ROW_G + GROWS;

export const HEAD = /* wgsl */ `
const CT_X = ${EXTRA}u;
var<private> ctOn: bool = false;
var<private> ctB: u32;
var<private> ctP: vec4f;   // grain, dust, short-fur share, merged
var<private> ctA: vec4f;   // centre of the crumb along the hair, 1 / half length, seat, clear tip
var<private> ctC: vec4f;   // shading in stops, level, shoulder, gain of the scene hue
var<private> ctAmb: vec3f;
var<private> ctSun: vec3f;
var<private> ctNear: f32;  // shade on fur just below a deposit
var<private> ctW: f32 = 1.0;
var<private> ctLift: f32 = 0.0;
fn ctK4(i: u32) -> vec4f { return inert[ctB + i]; }
fn ctZ(p: vec3f) -> f32 { return (fxn(p) - 0.5) * 5.43; }
fn ctGauss(u: f32) -> f32 { let v = clamp(u, 0.004, 0.996); return log(v / (1.0 - v)) / 1.702; }
fn ctR(x: f32) -> f32 { return 1.0 / (1.0 + exp(-clamp(x, -12.0, 12.0))); }
fn ctTheta2(m: f32, row: u32) -> f32 {
  let x = sqrt(saturate(m / 0.9)) * 63.0; let i = min(u32(x), 62u); let j = i + 1u;
  return mix(inert[ctB + row + i / 4u][i & 3u], inert[ctB + row + j / 4u][j & 3u], x - f32(i));
}
${PATCH_WGSL}
// The light the scene's snow receives from direction n.
fn ctEnv(p: vec3f, n: vec3f) -> vec3f { return CT_ENV; }
fn ctHue(c: vec3f) -> vec3f { return c / max(dot(c, LW), 1e-5); }
// Share of the scene's warm-sun, cool-shade split that a screen pass withholds from fur. Rows found at load.
fn ctSplit(row: f32, kept: f32) -> vec3f { CT_SPLIT }
`;

export const SETUP = /* wgsl */ `
  if (ctUse) {
    snowK = 0.0;
    let k0 = ctK4(0u);
    if (!whisk && K >= 5u && kind == 0u && k0.w > 0.5) {
      let cj = min(u32(unpack2x16float(pts[h1.w + 3u].y).y) + 1024u * u32(unpack2x16float(pts[h1.w + 4u].y).y), 4095u);
      let cr = ctB + ${ROW_U}u + cj * 4u;
      let c0 = inert[cr];
      // c0.x is coverage with the region's gain and the sweep applied, -1 where only a remnant may lie
      if (c0.x != 0.0) {
        let c3 = inert[cr + 3u];
        let c1 = inert[cr + 1u];
        let reg = c3.y; let isHead = reg < 1.5; let isLeg = reg > 2.5;
        let pa = anr + mid.o * 0.8;
        let l1 = ctK4(${ROW_L + 1}u);
        // remnants of the shake: a few small, uneven flecks. Each tuft lists the two nearest.
        var xr = -9.0;
        if (c3.w > 0.0) {
          let site = c3.w;
          let ids = u32(c3.z);
          for (var sj = 0u; sj < 2u; sj++) {
            let id = (ids >> (5u * sj)) & 31u; if (id == 0u) { break; }
            let si = id - 1u;
            let S0 = ctK4(${ROW_S}u + 4u * si);
            var dv = pa - S0.xyz;
            let rad = S0.w * l1.x * (0.6 + 0.3 * min(site, 2.0));
            if (dot(dv, dv) > rad * rad * 6.0) { continue; }
            let S1 = ctK4(${ROW_S + 1}u + 4u * si); let S2 = ctK4(${ROW_S + 2}u + 4u * si); let S3 = ctK4(${ROW_S + 3}u + 4u * si);
            dv -= S1.xyz * (S3.y * 0.7 * dot(dv, S1.xyz)); dv -= S2.xyz * (0.75 * dot(dv, S2.xyz));
            // a second, smaller crumb beside the first, and a torn outline
            let bx = cross(S2.xyz, S1.xyz);
            let d2 = dv - (S1.xyz * 0.9 + bx * (S3.z - 0.5) * 1.6) * rad;
            let e = min(length(dv) / rad, length(d2) / (rad * (0.45 + 0.25 * S3.w)));
            let tear = ctZ(dv / rad * 1.4 + S3.x);
            xr = max(xr, min((1.0 - e) * 3.0 + 0.6 * l1.y * clamp(tear, -1.6, 1.6), 1.2) - (1.0 - S1.w) * 1.5 - (1.0 - saturate(site * 2.0)) * 3.0);
          }
        }
        if (c0.x > 0.0 || xr > -2.2) {
          let q9 = ctK4(9u); let q11 = ctK4(11u); let q12 = ctK4(12u); let q13 = ctK4(13u);
          let e0 = u.eyes[0].center; let e1 = u.eyes[1].center;
          var clear = 1.0;
          if (e0.w > 0.0 && isHead) { clear = smoothstep(1.15, 2.1, min(distance(anr, e0.xyz), distance(anr, e1.xyz)) / e0.w); }
          var xb = -9.0; var zf = 0.0;
          if (c0.x > 0.0 && clear > 0.01) {
            let m = max(c0.x + clamp(dot(c0.yzw, anr - c1.xyz), -0.6 * c0.x, 0.6 * c0.x + 0.01), 0.0);
            let wq = ctWarp(pa, q12.xyz, q9.w, isLeg);
            let nz = select(select(q13.xy, q13.zw, isLeg), q11.xy, isHead);
            let th = ctTheta2(m, select(${ROW_T3}u, ${ROW_T2}u, isHead));
            let fb = ctBroad(wq);
            // the finest octave adds at most 0.18
            if ((fb + 0.18 - nz.x) * nz.y - th > -${CUT.toFixed(2)}) {
              let ff = ctFine(wq);
              xb = (fb + ff - nz.x) * nz.y - th;
              zf = clamp((ff - 0.09) * nz.y * 2.5, -1.5, 1.5);
            }
          }
          let remK = saturate((xr - xb) * 1.5 + 0.5) * step(-3.0, xr);
          xb = max(xb, xr) - (1.0 - clear) * 4.0;
          if (xb > -${CUT.toFixed(2)} && clear > 0.01) {
            let q10 = ctK4(10u);
            let l0 = ctK4(${ROW_L}u); let l2 = ctK4(${ROW_L + 2}u); let l3 = ctK4(${ROW_L + 3}u); let l4 = ctK4(${ROW_L + 4}u);
            let hs = hashU(s * 13u + 977u);
            let r1 = f32(hs & 1023u) / 1023.0; let r2 = f32((hs >> 10u) & 1023u) / 1023.0; let r3 = f32((hs >> 20u) & 1023u) / 1023.0;
            let lng = smoothstep(0.004, 0.014, wl.y);
            // The crumb this hair runs through. Every hair reads the crumbs at the same share of its length and
            // holds its snow where it passes nearest the crumb's centre, so a crumb stays one compact lump.
            let t0 = mix(0.6, 0.72, lng);
            let gp = anr + mid.o * (2.0 * t0);
            let gq = gp - Nr * (0.8 * dot(gp - anr, Nr));
            let fine = (1.0 - smoothstep(0.002, 0.005, pix)) * k0.z;
            let hr = ctGauss(r1);
            // snow settles into the gaps between hairs; hairs that stand proud carry less
            let open = clamp((mid.d.x - 0.8) * 3.0 + (2.0 * mid.d.w - 1.0) * 0.6, -1.5, 1.5);
            let seatK = l0.y * 0.3 * open * lng;
            var ga = 0.0; var gr = r3; var ce = 0.5; var cs = 1.0; var rad = 0.4;
            var tc0 = t0 + 0.25 * (r2 - 0.5) * lng;
            var grain = 0.0;
            let capk = q9.z * clear * saturate((xb + ${CUT.toFixed(2)}) * 1.6) * select(1.0, 0.85, isLeg) * mix(1.0, l1.z, remK);
            let xi = xb + remK * (1.2 + 0.6 * lng) - seatK;
            if (k0.z > 0.5) {
              ga = ctZ(gq * l4.y + 71.0);
              // a fine warp breaks the round outline of each grain
              let wq2 = gq * (l0.z * 1.7);
              let wa = fxn(wq2 + 5.0) - 0.5; let wb = fxn(wq2.zxy + 31.0) - 0.5;
              let cb = ctCrumb(gq * l0.z + 13.0 + l4.z * vec3f(wa, wb, wa - wb));
              gr = cb.r; ce = cb.e; cs = cb.s;
              let xx = xi + q10.y * ga;
              rad = ctGrainR(xx, cb.r, l0.x * (1.0 + 0.4 * remK), l3.x, l3.y);
              if (rad > 0.0) { grain = (0.8 + 0.2 * fract(cb.r * 3.17)) * ctR(q9.y * (rad - cb.e + 0.07 * q12.w * hr)); }
              // below a few pixels the grains give way to their mean
              grain = mix(saturate(rad * rad * rad * 4.0), grain, fine);
              let ax = mid.o - Nr * (0.8 * dot(mid.o, Nr));
              tc0 = clamp(t0 - dot(cb.d / l0.z, ax) / max(dot(ax, ax), 1e-7) * 0.5, 0.45, 0.95);
              let sg = f32(Mm - 1u); tc0 = mix(tc0, clamp(round(tc0 * sg), 1.0, sg) / sg, 0.7 * lng);
            } else {
              ga = ctGauss(fract(r2 * 5.71 + r3 * 1.3));
              grain = 0.85 * step(r3, saturate(0.18 + 0.14 * (xi + q10.y * ga)));
            }
            let dust = capk * q10.x * ctR(1.6 * (xi + q10.y * ga + 0.3 + 0.3 * q12.w * hr)) * (1.0 - grain) * (1.0 - 0.6 * remK);
            grain *= capk;
            if (grain + dust > 0.02) {
            ctOn = true;
            let k4 = ctK4(4u); let k5 = ctK4(5u); let k6 = ctK4(6u);
            // half length of a grain along the hair, in t: about the grain's own radius
            let hl = clamp(l2.z * (max(rad, 0.2) * cs / l0.z) / max(wl.y, 0.004), max(0.12, 0.45 / f32(Mm - 1u)), 1.0);
            ctP = vec4f(grain, dust, 1.0 - lng, l4.x);
            let seat = 0.6 - 0.12 * saturate(c1.w) + 0.1 * k6.z * c3.x + 0.12 * (seed - 0.5);
            ctA = vec4f(tc0, 1.0 / hl, seat, l0.w * saturate(0.2 + 0.8 * r3));
            ctW = q10.z * mix(1.1, 1.4, lng) * (0.8 + 0.4 * gr) * (1.0 + 0.3 * remK * lng);
            ctLift = q10.w * saturate(xb * 0.8) * 0.002 * clear;
            let lh = normalize(vec3f(u.light.x + 1e-5, 0.0, u.light.z)); let vh = normalize(vec3f(V.x + 1e-5, 0.0, V.z));
            var sd = lh - vh * dot(lh, vh); sd = sd / max(length(sd), 0.35);
            let key = normalize(sd * 0.55 + vh * 0.35 + vec3f(0.0, 1.0, 0.0));
            var ev = k4.w * (0.9 * (dot(N, key) - 0.5) + 0.6 * clamp(gForm, -0.6, 0.6)) + 0.3 * (r3 - 0.5);
            ev += q11.w * (0.25 * clamp(ga, -2.0, 2.0) + 0.25 * zf) + 0.1 * clamp(xb, -1.0, 1.0);
            // each crumb is domed: brighter at its crown, dimmer toward its rim
            ev += l1.w * fine * (clamp((0.6 - ce / max(rad, 0.15)) * 0.8, -0.5, 0.4) + 0.6 * (fract(gr * 3.7) - 0.5));
            ctNear = k5.z * 0.5 * ctR(3.0 * (xb + 0.3)) * clear * saturate(k0.y);
            let sc = saturate(k5.x * k0.y);
            let sp = ctK4(8u);
            let env = max(ctEnv(an, normalize(N + vec3f(0.0, 0.6, 0.0))), vec3f(1e-4));
            ctAmb = ctHue(mix(vec3f(1.02, 1.0, 0.98), clamp(ctHue(env), vec3f(0.6), vec3f(1.7)), l3.w) * mix(vec3f(1.0), ctSplit(sp.y, sp.x), saturate(l3.w * 1.3)));
            ctSun = mix(vec3f(1.0), ctHue(vec3f(0.93, 0.95, 0.97) / vec3f(0.82, 0.84, 0.88)) * ctSplit(sp.x, sp.x), sc) * l2.w;
            ctC = vec4f(ev, k4.x * l2.x, l3.z, sc);
            }
          }
        }
      }
    }
  }
`;

export const POINT = /* wgsl */ `
    if (ctOn) {
      // short fur is buried nearly to the root; in long fur a lone crumb holds one short stretch of the hair
      // and merged crumbs fill the outer coat
      let dg = (t - ctA.x) * ctA.y;
      let win = saturate(1.3 - 1.1 * dg * dg);
      let longA = smoothstep(ctA.z - 0.4, ctA.z + 0.1, t) * (1.0 - (0.25 + 0.5 * ctA.w) * smoothstep(0.7, 1.2, t));
      let shortA = smoothstep(0.0, 0.4, t) * (1.0 - 0.35 * ctA.w * smoothstep(0.7, 1.1, t));
      let along = mix(longA, shortA, ctP.z);
      let hold = mix(max(win * smoothstep(0.1, 0.4, t), ctP.w * along), along, ctP.z);
      gSnow = min(1.0, ctP.x * hold + ctP.y * along);
      CT_LIFT
    }
`;

export const PRE = /* wgsl */ `
  var ctFo = o; var ctFa = a;
  if (ctOn) {
    let cs = 1.0 - 0.4 * ctNear * (1.0 - gSnow) * smoothstep(0.2, 0.7, gH);
    o *= cs; a *= cs; ctFo = o; ctFa = a;
  }
`;
export const POST = /* wgsl */ `
  if (ctOn && gSnow > 0.002) {
    let k4 = ctK4(4u); let k5 = ctK4(5u); let mk = saturate(ctK4(0u).y);
    let inv = 1.0 / max(gSnow, 1e-3);
    let a0 = max((a - ctFa * (1.0 - gSnow)) * inv, vec3f(0.0));
    let o0 = max((o - ctFo * (1.0 - gSnow)) * inv, vec3f(0.0));
    // depth in the coat, in stops around the mean of the visible snow
    let hgt = clamp((gH - 0.73) * 3.5 + (dep.x - 0.85) * 2.0, -1.6, 1.3);
    // interreflection inside snow fills cavities: V / (1 - alb (1 - V))
    let V0 = clamp(0.6 + 0.32 * hgt, 0.15, 1.0);
    let cav = log2(V0 / (1.0 - 0.5 * (1.0 - V0))) + 0.42;
    let g = exp2(clamp(k4.y * 1.2 * cav + ctC.x, -1.6, 1.2) * mk) * ctC.y;
    let l0 = dot(a0, LW);
    // light that has travelled further inside snow comes out bluer
    let deep = exp(-vec3f(1.0, 0.75, 0.5) * (0.6 * (0.6 - V0) * k4.y * saturate(k5.x) * mk));
    var a1 = mix(a0, ctAmb * l0, ctC.w) * ctHue(deep);
    // thin powder picks up a little of the fur beneath
    let hue = C / max(max(C.r, max(C.g, C.b)), 0.02);
    a1 *= mix(vec3f(1.0), hue / max(dot(hue, LW), 0.3), 0.25 * k5.y * (1.0 - gSnow) * mk);
    // forward scatter through thin powder on the outer coat, seen against the sun
    let bk = saturate(-lv);
    let fwd = k5.w * mk * bk * bk * smoothstep(0.65, 0.95, gH) * vis.y * exp(-0.3 * tau) * (1.0 - 0.5 * gSnow);
    var a2 = a1 * g; var o2 = (o0 * g + vec3f(0.82, 0.84, 0.88) * E / PI * (0.3 * fwd)) * ctSun;
    if (ctC.z > 0.0) {
      // a soft shoulder keeps shading inside the brightest grains
      let lt = dot(a2 + o2, LW); let kn = ctC.z * max(dot(E, LW) / PI, 0.2);
      if (lt > kn) { let sh2 = (kn + (lt - kn) / (1.0 + (lt - kn) / kn)) / lt; a2 *= sh2; o2 *= sh2; }
    }
    a = mix(ctFa, a2, gSnow);
    o = mix(ctFo, o2, gSnow);
  }
`;

export function findSplit(code) {
  const m =
    /let (\w+) = flP\((\d+)\);\s*let (\w+) = flP\((\d+)\);[^}]{0,200}?mix\(\1\.rgb, \3\.rgb,[^;]*;\s*if \(onFox\) \{[^}]*mix\(vec3f\(1\.0\), \w+, \1\.w\)/.exec(
      code,
    );
  if (m) return [+m[2], +m[4]];
  const w = /if \(onFox\) \{\s*\w+ = mix\(vec3f\(1\.0\), \w+, (\w+)\.w\)/.exec(code);
  if (!w) return null;
  const pre = code.slice(Math.max(0, w.index - 1500), w.index);
  const q = [...pre.matchAll(new RegExp(`let ${w[1]} = flP\\((\\d+)\\);\\s*let \\w+ = flP\\((\\d+)\\);`, 'g'))].pop();
  return q ? [+q[1], +q[2]] : null;
}
const sub = (c, a, b) => c.replace(a, () => b);
export const ANCH = {
  host: 'let fxB = arrayLength(&inert) - 1025u;',
  gate: 'if (inert[fxB].x > 0.5) {',
  loop: '  for (var i = 0u; i < Mm; i++) {\n    let t = f32(i) / f32(Mm - 1u);\n    let q = spt(h1.w, K, t * f32(K - 1u));\n    var qc',
  pt: 'gSnow = snowK * smoothstep(0.15 + 0.3 * seed, 0.8, t);',
  w: '(1.0 + 1.6 * gSnow)',
};
const FA = {
  off: 'var off = R * q.o',
  pre: 'var taus: array<f32,',
  post: 'if (u.misc.w > 0.5) { col = dbgCol',
  alb: 'var qc = q.c.rgb * vmul;',
  t: 'let t = f32(i) / f32(Mm - 1u);',
  cov: 'let cov = no.w * wpx / draw;',
};
export const furFits = (code) =>
  Object.values(FA).every((a) => code.includes(a)) &&
  code.split(FA.t).length === 3 &&
  [
    'm8:',
    'fn vnoise3',
    'grainK.y =',
    'gTail',
    'let width ',
    'let gloss ',
    'var col = l.c',
    'gSeed',
    'var vmul',
    'let lk =',
    '+ lk * (t * (0.4 + 0.6 * t))',
    'let bone ',
  ].every((a) => code.includes(a));
const SH = /if \(gSnow > 0\.0\) \{\s*let S = vec3f[^}]*\}/;
export function strandCode(code) {
  const A = ANCH;
  for (const k of ['host', 'loop', 'pt', 'w'])
    if (!code.includes(A[k])) {
      console.warn('[coat] strand anchor missing: ' + k);
      return null;
    }
  for (const k of [
    'let kind ',
    'gForm',
    'gH',
    'let mid ',
    'let V ',
    'let pix ',
    'eyes',
    'fn hashU(',
    'fn skyIrradiance',
    'fn fxn',
  ])
    if (!code.includes(k)) {
      console.warn('[coat] strand name missing: ' + k);
      return null;
    }
  const sh = SH.exec(code);
  if (!sh) {
    console.warn('[coat] strand anchor missing: shade');
    return null;
  }
  const env = /fn flAmbient\(/.test(code) ? 'flAmbient(p, n, 1.0)' : 'skyIrradiance(n)';
  const split = /fn flP\(i: i32\)/.test(code)
    ? 'if (kept < 0.5) { return vec3f(1.0); } let w = saturate(flP(i32(kept)).w); let c = clamp(flP(i32(row)).rgb, vec3f(0.6), vec3f(1.4)); return c / mix(vec3f(1.0), c, w);'
    : 'return vec3f(1.0);';
  code = code.slice(0, sh.index) + PRE + sh[0] + POST + code.slice(sh.index + sh[0].length);
  const at = code.lastIndexOf('@compute', code.indexOf(A.host));
  code = code.slice(0, at) + HEAD.replace('CT_ENV', env).replace('CT_SPLIT', split) + code.slice(at);
  code = sub(
    code,
    A.host,
    A.host +
      ' ctB = fxB - CT_X; let ctUse = inert[fxB].x > 0.5 && inert[ctB].x > 0.5; let ctOwn = ctUse && inert[ctB].x < 1.5;',
  );
  code = sub(code, A.gate, 'if (inert[fxB].x > 0.5 && !ctOwn) {');
  const fur = furFits(code);
  code = sub(
    code,
    A.loop,
    (fur ? furPre(code.includes('var fgRel')) : '') + SETUP.replace('if (ctUse) {', 'if (ctOwn) {') + A.loop,
  );
  code = sub(
    code,
    A.pt,
    A.pt +
      POINT.replace(
        'CT_LIFT',
        /var P: array<vec3f,/.test(code) ? 'if (ctLift > 0.0) { P[i] += N * (ctLift * t * gSnow); }' : '',
      ),
  );
  code = sub(code, A.w, (fur ? 'fuWd * ' : '') + '(1.0 + select(1.6, ctW, ctOn) * gSnow)');
  if (fur) {
    const at2 = code.indexOf('const CT_X');
    code = code.slice(0, at2) + FUR_HEAD + furGrid(ROW_G) + code.slice(at2);
    for (const [a, b] of [...FUR_HOST, FUR_DEP]) code = sub(code, a, b);
    code = code.split(FA.t).join('let t = fuAt(i, Mm - 1u);');
    const o = code.indexOf(FA.off),
      e = code.indexOf(';', o) + 1;
    code = code.slice(0, e) + FUR_OFF + code.slice(e);
    code = sub(code, FA.pre, furSetup(ROW_F, ROW_M, ROW_G) + FA.pre);
    code = sub(code, FA.alb, FA.alb + FUR_ALB);
    const g = code.indexOf('grainK.y =');
    const ge = code.indexOf(';', g) + 1;
    code = code.slice(0, ge) + FUR_PT + code.slice(ge);
    code = sub(code, FA.post, FUR_POST + FA.post);
    code = sub(code, FA.cov, 'var cov = no.w * wpx / draw;' + FUR_COV);
  }
  return code;
}
