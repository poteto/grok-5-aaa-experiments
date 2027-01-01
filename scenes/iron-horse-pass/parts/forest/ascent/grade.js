//
//
import { MUTE_K, MUTE_FN, muteCall, pale, AIR } from './mute.js';
export const GRADE = {
  gain: 0.67,
  fgain: 0.65,
  amb: 1.0,
  lift: 0.2,
  sat: 1.3,
  fsat: 1.6,
  tint: [1.12, 0.94, 0.55],
  ftint: [1.15, 0.925, 0.5],
  vary: 0.03,
  fcov: 0.76,
  dim: 0.38,
  //
  sunFrom: 0.12,
  sunTo: 0.7,
  sunSide: 0.6,
  //
  keen: 0.4,
  //
  ease: 0.28,
  //
  deep: 0.22,
  foot: 0.1,
  //
  grp: 0.16,
  //
  fir: { tint: [0.88, 1.04, 0.95], sat: 1.15, gain: 0.88, amb: 0.95 },
  //
  leaf: [
    [0.46, 0.31, 0.09],
    [1.15, 0.72, 0.1],
    [0.38, 0.33, 0.11],
  ],
};
const f = (v) => (+v).toFixed(4),
  v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const G = GRADE,
  MU = MUTE_K > 0;
//
//
const q = (v, n = 15) => Math.round(Math.max(0, Math.min(1, v)) * n);
export const ascPack = (k, lift, dim, sun = 0) => 1 + q(k) + 16 * q(lift) + 256 * q(dim) + 4096 * q(sun);
//
//
export const ascCast = (lift, dim, shift, ease, gain) =>
  1 +
  q(ease / G.ease, 7) +
  16 * q(lift) +
  256 * q(dim) +
  4096 * q(shift * 0.5 + 0.5, 31) +
  131072 * q((gain - 0.8) / 0.45, 63) +
  8388608;
export const ASC_FN =
  `fn ascGrade(c: vec3f, big: f32, k: f32, h: f32) -> vec3f {
  let o = c * mix(vec3f(1.0), mix(${v3(G.ftint)}, ${v3(G.tint)}, big), k) * vec3f(1.0 + ${f(G.vary)} * h, 1.0 - ${f(G.vary * 0.7)} * h, 1.0);
  return max(vec3f(0.0), mix(vec3f(lum(o)), o, mix(1.0, mix(${f(G.fsat)}, ${f(G.sat)}, big), k))); }` +
  (MU
    ? '\n' +
      MUTE_FN +
      `
fn ascGrp(p: vec2f) -> f32 { let q = p / 45.0; return 0.6 * sin(q.x * 1.3 + 1.7 * sin(q.y * 0.9)) + 0.4 * sin(q.y * 2.1 - q.x * 1.1 + 1.3); }`
    : '');
//
export const ASC_VS = `${MU ? 'O.d.w = ascAir(dist); ' : ''}if (mn.w > 0.2) { let ap = u32(max(T.nb2.w - 1.0, 0.0) + 0.5); let ak = f32(ap & 15u) / 15.0; let al = f32((ap >> 4u) & 15u) / 15.0; let ad = 1.0 - ${f(G.dim)} * f32((ap >> 8u) & 15u) / 15.0;
    if (mn.w < 0.45) { O.k.w += 400.0; O.d = vec4f(O.d.rgb * ${f(G.fir.gain)} * ad, O.d.w); O.a = vec4f(O.a.rgb * ${f(G.fir.amb)} * mix(1.0, ad, 0.6), O.a.w);${
      MU
        ? `
      { let fk = ${f(AIR.fir)} * O.d.w; let ck = ${f(AIR.con * 0.5)} * O.d.w; O.a = vec4f(ascFade(O.a.rgb + O.d.rgb * ck * 0.5, fk), O.a.w); O.d = vec4f(ascFade(O.d.rgb * (1.0 - ck), fk), O.d.w); }`
        : ''
    } }
    else if (mn.w < 0.9) { let kd = clamp(round((mn.w - 0.6) * 10.0), 0.0, 2.0); O.k.w += 200.0 + 20.0 * kd + 2.0 * round(saturate(X.y * 0.5 + 0.5) * 7.0);
      O.a = vec4f(O.a.rgb * (1.0 + ${f(G.lift)} * al), O.a.w);
      if (kd > 0.5 && kd < 1.5) { O.w = vec4f(O.w.rgb * 1.6, O.w.w); } }
    else { let cs1 = ap >= 8388608u; let gk = select(ak, 1.0, cs1);
    O.k.w += 4.0 + 2.0 * (round(ak * 7.0) + 8.0 * round(saturate(X.y * 0.5 + 0.5) * 7.0));
    O.k.y = max(0.0, O.k.y - ${f(G.keen)} * smoothstep(80.0, 140.0, hpx));
    O.d = vec4f(O.d.rgb * mix(1.0, mix(${f(G.fgain)}, ${f(G.gain)}, big), gk) * ad, O.d.w); O.a = vec4f(O.a.rgb * (${f(G.amb)} + ${f(G.lift)} * al) * mix(1.0, ad, 0.6), O.a.w);
    ${
      MU
        ? `let ts = select(select(7.0, 15.0, ap > 4095u), round(f32((ap >> 12u) & 31u) / 31.0 * 14.0), cs1); let tg = select(1.0, 0.8 + 0.45 * f32((ap >> 17u) & 63u) / 63.0, cs1);
    O.k.w = fract(O.k.w) + 1000.0 + 2.0 * (ts + 16.0 * round(select(0.0, f32(ap & 7u), cs1) / 7.0 * 3.0) + 64.0 * round(saturate(X.y * 0.5 + 0.5) * 3.0));
    let tv = tg * (1.0 + ${f(G.grp)} * ascGrp(T.p.xz)); let ck = ${f(AIR.con * 0.6)} * O.d.w;
    O.a = vec4f((O.a.rgb + O.d.rgb * ck * 0.6) * tv, O.a.w); O.d = vec4f(O.d.rgb * (1.0 - ck) * tv, O.d.w);`
        : ''
    }
    if (!cs1 && ap > 4095u) { let gs = max(f32((ap >> 12u) & 15u) / 15.0 * smoothstep(${f(G.sunFrom)}, ${f(G.sunTo)}, u) * mix(1.0, smoothstep(-0.6, 0.6, fl), ${f(G.sunSide)}) - sh, 0.0);
      var gd = frame.sunE.rgb * gs * (alb * refl * 0.561 + alb2 * fw * 0.2772 + ms * 0.63);
      gd = gd / (1.0 + lum(gd) / max(0.306 * lum(frame.sunE.rgb), 1e-4)) * 1.3 * low;
      if (x_leaf_on()) { gd = x_leaf_bcrown(gd, vec3f(0.0), T.col.rgb, P, fw2 / 0.9, V, u, 0.0, 0.0, x_leaf_seed(T), gs, x_leaf_big(T.p.xyz, H), 1.0, 1.06).d; }
      O.d = vec4f(O.d.rgb + gd * $gain * j * ${f(G.gain)} * ad, O.d.w); } } }`;
export const ASC_COV = `if (i.k.w > 2.0 && (i.k.w < 390.0${MU ? ' || i.k.w > 900.0' : ''})) { a *= mix(${f(G.fcov)}, 1.0, i.m.w); }`;
export const ASC_COL = `${
  MU
    ? `if (i.k.w > 900.0) { let mq = floor((i.k.w - 1000.0) * 0.5 + 0.01); let mh = floor(mq / 64.0 + 0.001); let me = floor((mq - mh * 64.0) / 16.0 + 0.001); let ms = (mq - mh * 64.0 - me * 16.0) / 7.0 - 1.0;
    let air = i.d.w; let lit = saturate((dmul - 0.3) / 1.1); let dep = mix(1.0 - ${f(G.deep)}, 1.0 + ${f(G.deep * 0.2)}, lit) * mix(1.0 - ${f(G.foot)}, 1.06, smoothstep(0.1, 0.75, i.uv.w));
    col = mix(col * dep, i.d.rgb * 0.85 + i.a.rgb, ${f(AIR.con)} * air);
    col = ascGrade(col, i.m.w, 1.0, mh / 1.5 - 1.0);
    if (ms > 1.05) { col = ${muteCall('arch', 'col', '0.6 - 0.8 * lit', pale('0.6 * lit - 0.3'), 'air')}; } else { col = ${muteCall('near', 'col', '0.7 * ms + 0.6 - 1.0 * lit', pale('me / 3.0 - 0.3 + 0.6 * (lit - 0.5)'), 'air')}; } }
  else `
    : ''
}if (i.k.w > 390.0) { let o = col * ${v3(G.fir.tint)}; col = max(vec3f(0.0), mix(vec3f(lum(o)), o, ${f(G.fir.sat)})); }
  else if (i.k.w > 150.0) { let kd = floor((i.k.w - 200.0) / 20.0 + 0.001); let ah = floor((i.k.w - 200.0 - kd * 20.0) * 0.5 + 0.01) / 3.5 - 1.0;
    let lc = select(select(${v3(G.leaf[0])}, ${v3(G.leaf[1])}, kd > 0.5), ${v3(G.leaf[2])}, kd > 1.5) * vec3f(1.0 + 0.25 * ah, 1.0 - 0.08 * ah, 1.0);
    col = mix(lum(col) * lc, col * 0.7, 0.12) * mix(0.7, 1.15, saturate(dmul * 0.8));${MU ? ` if (kd > 0.5 && kd < 1.5) { col = ${muteCall('near', 'col', '-0.2')}; }` : ''} }
  else if (i.k.w > 2.0) { let aq = floor((i.k.w - 4.0) * 0.5 + 0.01); let ah = floor(aq / 8.0 + 0.01);
    let lit = saturate((dmul - 0.3) / 1.1); let dep = mix(1.0 - ${f(G.deep)}, 1.0 + ${f(G.deep * 0.2)}, lit) * mix(1.0 - ${f(G.foot)}, 1.06, smoothstep(0.1, 0.75, i.uv.w));
    col = ascGrade(col * dep * mix(vec3f(1.02, 0.98, 0.85), vec3f(1.0), lit), i.m.w, (aq - ah * 8.0) / 7.0, ah / 3.5 - 1.0); }`;
