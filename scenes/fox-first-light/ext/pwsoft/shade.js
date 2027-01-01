import { texels } from './pack.js';
import { MAPS } from './stage.js';
const f = (v) => (+v).toFixed(4);
export const ML = 7,
  WN = 256;
const MT = MAPS.map((m) => texels(m.n, ML));
export const OFF = [0, MT[0], MT[0] + MT[1]];
export const STORE = OFF[2] + WN * WN;

export const K = { k: 1, form: 1, soft: 1, glow: 1, grain: 1 };

export const O = {
  far: 1.0,
  near: 1.0,
  grainK: 1.0,
  midK: 1.0,
  midV: 0.6,
  midC: 0.15,
  lump: 0.6,
  tilt: 0.25,
  depth: 0.9,
  lift: 0.5,
  rise: 0.5,
  brk: 1,
  hold: 0.35,
  keepD: 0.4,
  shadeG: 1.0,
  sky: 0.8,
  cast: 1.8,
  thru: 0.2,
  fill: 0.2,
  fillW: 0.35,
  warm: 0.0,
  liftW: 0.8,
  gain: 1.0,
  spare: 0.7,
  ambG: 1.0,
  crest: 0.2,
  tips: 0.2,
  glint: 1.0,
  aniso: 8.0,
  carry: 0.5,
  anchor: 0.0,
};
export const KEYS = Object.keys(O);
export const ROWS = 3 + Math.ceil(KEYS.length / 4);

export function code() {
  const decl = KEYS.map(
    (k, i) => `fn pws_${k}() -> f32 { return ex_pwsoft_data(${3 + (i >> 2)}).${'xyzw'[i & 3]}; }`,
  ).join('\n');
  const M0 = MAPS[0],
    M1 = MAPS[1];
  const wgsl = /* wgsl */ `
${decl}
const PWS_LW = vec3f(0.2126, 0.7152, 0.0722);
var<private> pwsK: f32;      // weight of the form light
var<private> pwsW: vec4f;    // height raised, slope raised (x, z)
var<private> pwsL: vec4f;    // baked light of the pillows: sun, carried light, sky, crown
var<private> pwsQ: f32;      // share of sun the pillows leave here
var<private> pwsD: f32;      // the host's detail about its base

// height and slope the pillows add to the ground, and where middle relief gathers
fn pws_world(p: vec2f) -> vec4f {
  let uv = (p - vec2f(${f(M0.x0)}, ${f(M0.z0)})) / ${f(M0.size)};
  if (any(uv <= vec2f(0.0)) || any(uv >= vec2f(1.0))) { return vec4f(0.0); }
  let c = clamp(uv * ${f(WN)} - 0.5, vec2f(0.0), vec2f(${f(WN - 1.01)}));
  let i = vec2i(c); let t = c - vec2f(i); let o = ${OFF[2]} + i.y * ${WN} + i.x;
  return mix(mix(ex_pwsoft_store(o), ex_pwsoft_store(o + 1), t.x), mix(ex_pwsoft_store(o + ${WN}), ex_pwsoft_store(o + ${WN + 1}), t.x), t.y);
}
fn pws_lv(uv: vec2f, l: i32, base: i32, N: i32) -> vec4f {
  let n = N >> u32(l);
  let off = base + (N * N - n * n) / 3 * 4;
  let c = clamp(uv * f32(n) - 0.5, vec2f(0.0), vec2f(f32(n) - 1.01)); let i = vec2i(c); let t = c - vec2f(i);
  let o = off + i.y * n + i.x;
  let s = t * t * (3.0 - 2.0 * t);
  return mix(mix(ex_pwsoft_store(o), ex_pwsoft_store(o + 1), s.x), mix(ex_pwsoft_store(o + n), ex_pwsoft_store(o + n + 1), s.x), s.y);
}
// two taps along the long side of the pixel keep forms apart at grazing views
fn pws_map(p: vec2f, o: vec2f, S: f32, base: i32, N: i32, fp: f32, ax: vec2f) -> vec4f {
  let lod = clamp(log2(max(fp, 1e-5) / S * f32(N)), 0.0, ${f(ML - 1)});
  let uv = (p - o) / S;
  if (dot(ax, ax) < fp * fp * 4.0) {
    let l0 = i32(lod); let fr = lod - f32(l0);
    var r = pws_lv(uv, l0, base, N);
    if (fr > 0.03) { r = mix(r, pws_lv(uv, min(l0 + 1, ${ML - 1}), base, N), fr); }
    return r;
  }
  let d = ax / S * 0.25; let l1 = i32(min(lod + 0.5, ${f(ML - 1)}));
  return 0.5 * (pws_lv(uv - d, l1, base, N) + pws_lv(uv + d, l1, base, N));
}
fn pws_edge(p: vec2f, o: vec2f, S: f32, w: f32) -> f32 { let q = p - o; return smoothstep(0.0, w, min(min(q.x, q.y), min(S - q.x, S - q.y))); }
`;
  const at = {
    base: `
  let st0 = ex_pwsoft_data(0);
  pwsK = saturate(ex_pwsoft_k()) * st0.x * pws_edge(p, vec2f(${f(M0.x0)}, ${f(M0.z0)}), ${f(M0.size)}, 0.5);
  pwsW = vec4f(0.0); pwsL = vec4f(0.0); pwsQ = 1.0; pwsD = 0.0;
  if (pwsK > 0.0) {
    pwsW = pws_world(p);
    // the host lights the slope its ground had, so its own relief and tone stay as they were
    gb0 -= pwsW.yz * (1.0 - pws_tilt() * ex_pwsoft_data(1).w) * pwsK;
  }`,
    detail: `
  if (pwsK > 0.0) {
    let st0 = ex_pwsoft_data(0);
    let fp = sqrt(fmin * min(fmax, fmin * pws_aniso()));
    let ax = select(dpx, dpy, fb > fa) * min(1.0, fmin * pws_aniso() * 2.0 / fmax);
    var L = vec4f(0.0); var wn = 0.0;
    if (st0.y > 0.5) {
      wn = pws_edge(p, vec2f(${f(M1.x0)}, ${f(M1.z0)}), ${f(M1.size)}, 1.5);
      if (wn > 0.0) { L = pws_map(p, vec2f(${f(M1.x0)}, ${f(M1.z0)}), ${f(M1.size)}, ${OFF[1]}, ${M1.n}, fp, ax) * pws_near(); }
    }
    if (wn < 1.0) { L += pws_map(p, vec2f(${f(M0.x0)}, ${f(M0.z0)}), ${f(M0.size)}, ${OFF[0]}, ${M0.n}, fp, ax) * (1.0 - wn) * mix(pws_far(), pws_near(), st0.y); }
    pwsL = L * ex_pwsoft_form() * st0.z;
    // the host's own grain and lumps, trimmed only as far as needed to hold their presence
    let gk2 = mix(1.0, pws_grainK() * ex_pwsoft_grain() * ex_pwsoft_data(1).x, pwsK);
    // the host's lumps gather over the mounds and around brush, trees and logs, and lie calmer on open snow
    let bz = max(pwsW.w, saturate(pwsL.w * 1.6) * (0.6 + 0.6 * vnoise(p * 1.7 + 13.0)));
    // seen at a grazing angle, added relief would smear, so it eases off there
    let gz = 1.0 - 0.5 * smoothstep(5.0, 12.0, fmax / fmin);
    let mk2 = mix(1.0, pws_midK() * ex_pwsoft_data(1).z * max(1.0 + pws_midV() * bz * gz - pws_midC() * (1.0 - saturate(bz)), 0.2), pwsK);
    var gm = gLm * mk2;
    // their baked self-shadow follows their strength
    lvis = pow(max(lvis, 0.05), mk2);
    // smaller lumps and dips from the same settled snow, never rotated, so their baked self-shadow holds
    let pk = pws_lump() * pwsK * saturate(keep) * (0.1 + 0.9 * bz) * (1.0 - smoothstep(0.01, 0.03, fp)) * gz;
    if (pk > 0.01) {
      let tl = textureSampleGrad(tMid, repSmp, p / 0.83 + vec2f(0.17, 0.61), dpx * (min(1.0, fmin * 4.0 / fa) / 0.83), dpy * (min(1.0, fmin * 4.0 / fb) / 0.83));
      gm += tl.xy * pk; lvis *= mix(1.0, tl.w, saturate(pk) * 0.5);
    }
    gDet = gm + (gDet - gLm) * gk2;
    gDetSoft = gm + (gDetSoft - gLm) * gk2;
    gLm = gm;
  }`,
    vis: `
  if (pwsK > 0.0) {
    // crowns stand above the host ground's own small self-shadows
    let up = saturate(pwsL.w * 1.5) * (1.0 - saturate(-pwsL.x * 2.0)) * pws_rise() * pwsK;
    driftVis = mix(driftVis, 1.0, saturate(up));
  }`,
    irr: `
  if (pwsK > 0.0) {
    let st0 = ex_pwsoft_data(0);
    let ly = max(l.y, 0.06); let f00 = 0.6 * ly + 0.4 * (ly + 0.3) / 1.3;
    let lh = normalize(l.xz + vec2f(1e-5, 0.0));
    // the smooth base of the host's light here, and its detail about that base
    let nG = dot(nGeo, l); let gate = smoothstep(-0.03, 0.08, nG);
    let i0 = mix(mix(max(nG, 0.0), max((nG + 0.3) / 1.3, 0.0) * gate, 0.4), f00, PWS_POOL) * b.z;
    let il = dot(irr, PWS_LW);
    let open = 1.0 - saturate(max(kT, dist01 * 2.0));
    let base = mix(il, i0, open);
    let det = il - base;
    pwsD = clamp(-dot(gDet, lh) * 6.0, -1.0, 1.0);
    // lumps of the host's own relief catch the sun a little early or late, which breaks up the turn to shade
    var x = pwsL.x;
    let turn = 4.0 * saturate(-x) * (1.0 - saturate(-x));
    x += clamp(-dot(gLm, lh), -0.2, 0.2) * pws_brk() * turn;
    let sf = max(ex_pwsoft_soft(), 0.3);
    let dn = pow(saturate(-x), sf);
    let st2 = ex_pwsoft_data(2);
    var d = select(1.0 + pws_lift() * st2.w * x / (1.0 + 0.8 * x), 1.0 - min(pws_depth() * st2.z, 1.0) * dn, x < 0.0);
    d = mix(1.0, max(d, 0.0), pwsK * mix(pws_carry(), 1.0, open));
    pwsQ = d;
    // In bright light the base is eased and the detail widened against the tone curve.
    // In partial shade some of the detail's contrast is held.
    // Gain lifts the midtones and spares the brightest snow, where the tone curve would flatten its grain.
    let g0 = mix(1.0, pws_gain() * st0.w, pwsK);
    let room = 1.0 - 0.7 * smoothstep(0.8, 1.5, il * d / f00);
    // and leaves the core of the lee shade alone, so forms keep their depth
    let g = select(g0, 1.0 + (g0 - 1.0) * room * mix(1.0, smoothstep(0.2, 0.9, d), pws_spare()), g0 > 1.0);
    let up2 = max(d * g - 1.0, 0.0);
    let dk = select(mix(d, sqrt(d), pws_keepD()), d, d >= 1.0) * (1.0 + pws_hold() * smoothstep(0.0, 0.3, up2));
    let o2 = max(base * d + det * dk, 0.0) * g;
    irr = select(irr * (o2 / max(il, 1e-4)), vec3f(o2), il < 1e-3);
  }`,
    end: `
  if (pwsK > 0.0) {
    let open = 1.0 - saturate(max(kT, dist01 * 2.0));
    let wc = pwsK * mix(pws_carry(), 1.0, open);
    let st0 = ex_pwsoft_data(0); let st1 = ex_pwsoft_data(1); let st2 = ex_pwsoft_data(2);
    let ly = max(l.y, 0.06); let f00 = 0.6 * ly + 0.4 * (ly + 0.3) / 1.3;
    let lit = smoothstep(0.1, 1.0, outer) * b.z;
    let shade = saturate(1.0 - pwsQ);
    let gk3 = ex_pwsoft_glow();
    // extra sun bleaches in the tone curve; give back the warmth it takes, at equal brightness
    let up2 = max(pwsQ * pws_gain() * st0.w - 1.0, 0.0);
    let wm = (pws_warm() + st1.y + pws_liftW() * up2 * 4.0) * pwsK;
    // red is near the top of the tone curve, so warmth comes mostly from less blue
    let wt = vec3f(1.0 + 0.04 * wm, 1.0 + 0.01 * wm, exp(-0.45 * wm));
    sunL *= wt / dot(wt, PWS_LW);
    // form in sky light, and the host's detail carried into the pillows' shade.
    // Crowns take no extra sky light where the sun is on them, so lit snow keeps its warmth.
    let sunOn = lit * (1.0 - shade);
    let sk = pwsL.z * (1.0 - 0.8 * sunOn) * mix(pws_cast() * st2.x, pws_sky(), lit);
    let fm = clamp(1.0 + sk * wc * (1.0 + 0.4 * pwsD) + 0.12 * pws_shadeG() * pwsD * (shade * lit + 0.6 * saturate(abs(sk) * 3.0) * (1.0 - lit)), 0.55, 1.7);
    // sky light is trimmed only off sunlit snow, so lit snow keeps its warmth
    amb *= fm * mix(mix(1.0, pws_ambG() * st2.y, pwsK), 1.0, sunOn);
    // light carried through crowns past the terminator, and bounced into the lee from lit snow nearby
    let sl = dot(E * (f00 / PI) * alb * frame.params2.x, PWS_LW);
    let hue = skyOpen / max(dot(skyOpen, PWS_LW), 1e-4);
    let shue = E / max(dot(E, PWS_LW), 1e-4);
    let carried = (max(pwsL.y, 0.0) * pws_thru() * wc + shade * pws_fill()) * lit * gk3 * (1.0 + 0.3 * pwsD);
    amb += mix(hue, shue, pws_fillW()) * carried * sl;
    PWS_RS
  }`,
  };
  const patch = (c) => {
    c = c.replace('PWS_POOL', c.includes('let flq0 = ') ? 'flq0' : '0.0');
    c = c.replace(
      'PWS_RS',
      c.includes('var rsE = ')
        ? 'rsE *= mix(1.0, pws_glint(), pwsK) * smoothstep(0.3, 0.7, pwsQ); rsIn *= mix(1.0, 0.7, shade);'
        : '',
    );
    c = c.replace(
      'let h0 = baseH(p); let ha = baseH(p + rsLh * e); let hb = baseH(p - rsLh * e);',
      'let pwk2 = pwsK * (1.0 - pws_crest()); let h0 = baseH(p) - pwsW.x * pwk2; let ha = baseH(p + rsLh * e) - pws_world(p + rsLh * e).x * pwk2; let hb = baseH(p - rsLh * e) - pws_world(p - rsLh * e).x * pwk2;',
    );
    c = c.replace(
      'let rsHere = dot(irr, RS_LW) / rsFlat;',
      'let rsHere = dot(irr, RS_LW) / rsFlat / max(mix(min(pwsQ, 1.0), 1.0, pws_tips()), 0.1);',
    );
    c = c.replace(
      'let left = dot(sunL, RS_LW) / rsSl;',
      'let left = dot(sunL, RS_LW) / rsSl / max(mix(min(pwsQ, 1.0), 1.0, pws_tips()), 0.1);',
    );
    if (c.includes('var<private> gCaster') && c.includes('return h + d;')) {
      c = c.replace('return h + d;', 'if (gCaster) { d -= pws_world(p).x; }\n  return h + d;');
      c = c.replace(/(let|var) sv = sunVis\(wp,/, '$1 sv = sunVis(wp - vec3f(0.0, pwsW.x * pws_anchor(), 0.0),');
    }
    return c;
  };
  return { wgsl, at, patch };
}
