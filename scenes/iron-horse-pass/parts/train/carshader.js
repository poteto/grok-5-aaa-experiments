import { LOOK } from './look.js';
import { FLAP, flapBodies } from './model/flap.js';
import { SHADE_ROWS } from './cloth.js';
const BAY = flapBodies();
const n2 = (v) => (+v).toFixed(3),
  v3 = (c) => `vec3f(${c.map(n2).join(', ')})`;
export const CARW = `
  m = matCarIn(m, vp, (H.b.w - 1.0) / 7.0); m.soot *= H.a.y * 1.3;`;
export const CARC = `
    case 0u: { // tender sheets
      o.id = MAT_paintBlack; m.seed = H.a.x; m.age = 0.4; m.rust = 0.05; m.ext.z = 0.15 * dirtV * (1.0 - smoothstep(1.2, 2.4, vp.y));
      m.ext.y = 0.7 * rlRun(vp.xy, vec2f(-6.6, 3.0), 0.45, 1.6) + 0.4 * rlRun(vp.xy, vec2f(-5.4, 3.0), 0.15, 1.0);
      m.soot = max(m.soot, (0.5 - 0.4 * smoothstep(0.0, 1.3, 3.2 - vp.y)) * step(-5.2, vp.x) * step(vp.x, -0.4));
    }
    case 2u, 8u: {
      o.id = MAT_paint; m.col = max(rlLin(tint), vec3f(0.028, 0.027, 0.026)); m.ext.z = (0.15 + low * 0.4) * dirtV; m.rust = 0.12;
      if (sub == 1u || sub == 3u) { m.oil = 0.2; }
      if (sub == 5u) { m.col = max(rlLin(tint), vec3f(0.024)); m.age = 0.6; m.rust = 0.25; m.wear = 0.3; m.oil = 0.0; m.ext.z = 0.08; }
    }
    case 3u, 21u: { o.id = MAT_gear; m.q += vec3f(3.0, 1.5, 0.0); m.tint = clamp(tint, vec3f(0.6), vec3f(1.0)) * 0.88; m.ext = vec4f(0.0, 0.0, 0.2, 0.0); m.oil = select(0.4, 0.0, mid == 21u); }
    case 17u: { o.id = select(MAT_castIron, MAT_iron, sub == 1u); if (sub >= 3u) { m.tint = tint * 0.6; m.age = 0.6; m.ext.z = 0.0; m.rust = select(0.05, 0.25, sub == 3u); break; } m.tint = max(tint, vec3f(0.6)); if (sub == 1u) { m.age = 0.8; } if (sub == 2u) { m.oil = 0.8; } m.ext.z = (0.15 + low * 0.35) * dirtV; }
    case 7u: {
      o.id = MAT_woodPaint;
      m.col = (matSat(max(rlLin(tint), vec3f(0.02)), ${n2(LOOK.woodSat)}) * ${n2(LOOK.woodGain)} + 0.004) / vec3f(1.08, 0.88, 0.82);
      m.seed = fract(H.a.x + 0.31); // one weathering field over the whole car
      m.vary = select(0.0, (piece - 0.5) * 0.16, sub == 2u); m.age = 0.36 + 0.2 * (H.a.w - 0.6);
      var eave = H.ext.z; if (eave > 0.0 && vp.y > eave + 0.1) { eave += 1.05; }
      m.ext = vec4f(select(select(0.083, 0.14, sub == 1u), -1.0, sub == 2u), max(vp.y - 1.22, 0.001), select(0.0, max(eave - vp.y, 0.001), eave > 0.0), select(0.8, 0.0, sub == 0u || abs(rlGrain(code).y) > 0.7));
      m.soot += 0.16 * H.a.y * smoothstep(2.4, 3.8, vp.y);
      // sills and level trim keep more of their paint; without the library's hold, younger and less wicked film
      if (!RL_HOLD && m.ext.w > 0.0) { m.ext.y += 0.5; m.age *= 0.75; m.wear *= 0.4; m.ext.w = 0.0; }
      let a = select(rlGrain(code), vec3f(0, 1, 0), sub == 0u); m = rlFrame(m, a, rlSide(a));
    }
    case 13u, 10u: {
      if (mid == 10u && sub < 2u) {
        o.id = MAT_roof; m.seed = H.a.x; m.age = 0.45; m.ext = vec4f(select(0.9, 0.75, sub == 1u), 0.0, 0.0, 0.0); m.tint = max(tint, vec3f(0.7)) * 1.05;
        m.soot = max(m.soot, 0.25) * (0.6 + 0.6 * H.a.y); m.rust = select(0.0, 0.25 * H.a.w, sub == 1u);
        m = rlFrame(m, vec3f(0, 0, 1), vec3f(0, 1, 0));
      } else {
        m.tint = clamp(tint * vec3f(1.0, 1.04, 1.08), vec3f(0.4), vec3f(1.2)) * 1.05;
        if (mid == 10u || sub >= 2u) {
          o.id = MAT_deck; m.wear = select(0.15, 0.3, mid == 10u);
          if (mid == 10u) { m.soot = max(m.soot, 0.35) * 1.1; m.tint = vec3f(0.85); }
          if (code == 3u) { m = rlFrame(m, vec3f(0, 0, 1), vec3f(0, 1, 0)); }
          // off the axis, so the worn strip meant for footbridges stays off the deck
          m.q = vec3f(m.q.x, select(lp.y - 1.24, 0.03, mid == 10u), m.q.z + 40.0);
          if (sub == 3u) { m.ext.w = 0.2; }
        } else {
          o.id = MAT_timber; m.vary = -0.25; let a = rlGrain(code); m = rlFrame(m, a, rlSide(a)); m.q = vec3f(uv.x, uv.zw);
        }
      }
    }
    case 14u, 19u: {
      let R = f32(code) * 0.0025; m.edge = 0.0; m.seed = piece; m.soot *= 0.8; o.id = MAT_log;
      if (mid == 19u) { m.q = vec3f(lp.x, uv.xy * 2.0); m.qn = vec3f(1, 0, 0) * sign(ln.x); m.ext.x = R * 1.3 + 0.05; m.tint = tint * vec3f(0.9, 1.0, 1.12) * ${n2(LOOK.endGain)}; m.vary = 0.5; }
      else if (sub > 0u) { fl = vec4f(MATC_log * tint * 0.85, 0.9); }
      else { m.q = vec3f(lp.x, normalize(uv.zw) * R); m.ext.x = R; m.tint = tint * 1.05; m.vary = fract(piece * 7.3) - 0.55; }
    }
    case 9u: {
      o.id = MAT_glass; let sz = max(uv.zw, vec2f(0.05)); let e = min(min(uv.x, sz.x - uv.x), min(uv.y, sz.y - uv.y));
      m.edge = 1.0 - smoothstep(0.0, 0.1, e); m.seed = piece; m.soot *= 0.5;
      var c = vec3f(0.0);
      if (sub == 3u && abs(ln.z) > 0.7) { c = rlInterior(lp, ln, -matQ(m, normalize(rlCam() - p)), H, uv.xy, sz, sub, piece, vec3f(0.25, 0.27, 0.3), saturate(0.5 + abs(dot(ng, rlSunDir())))); }
      o.em = c * (1.0 - 0.5 * m.edge);
    }
    case 15u: { let c = select(vec3f(0.035, 0.032, 0.03), vec3f(0.09, 0.05, 0.025), sub == 2u) * tint; fl = vec4f(c, 0.7); o.em = c * vec3f(1.5, 0.9, 0.45) * H.b.z; }
    case 20u: {
      m.edge = 0.0; m.seed = piece;
      if (sub >= 7u || (sub == 3u && H.b.w == 2.0)) { o.id = MAT_canvas; fl = vec4f(RL_CANVAS, 0.9); }
      else if (sub < 3u && sub > 0u) { fl = vec4f(vec3f(0.06, 0.03, 0.02) * tint, 0.6); }
      else if (sub == 4u) { o.id = MAT_sacking; m.tint = tint * 0.9; m.ext.x = -1.0; m.vary = 0.5; }
      else if (sub == 5u) { o.id = MAT_rope; m.framed = 0.0; m.tint = tint * vec3f(0.58, 0.54, 0.5); m.vary = 0.8; m.px = max(m.px, 0.02); }
      else {
        let isF = sub == 3u; o.id = select(MAT_canvas, MAT_canvasFlap, isF); m.col = select(RL_CANVAS, RL_FLAP, isF); m.tint = tint; m.age = max(H.a.w, 0.7);
        m.ext = vec4f(-1.0, 0.02, 0.0, 0.0); m.vary = 1.0;
        if (sub != 6u) {
          // flattened sheet, q = (v, 0, u), so that seams cross the load
          let du = normalize(m.ax * select(1.0, -1.0, isF) + m.ay * 0.05);
          m.ax = normalize(cross(ng, du)); m.ay = ng; m.q = vec3f(uv.y, 0.0, uv.x); m.qn = vec3f(0, 1, 0);
          if (isF) { m.ext = vec4f(1.2, max(min(min(uv.x, uv.z - uv.x), min(uv.y, uv.w - uv.y)), 0.001) + 0.022, 0.0, 0.0); m.vary = 0.6 + 0.4 * smoothstep(0.8, 1.6, uv.y); m.soot = 0.08; }
          else { m.ext = vec4f(0.92, uv.z + select(0.0, 0.02, H.b.w > 1.5 && H.b.w < 2.5 && abs(uv.z - 0.6) > 0.002), 0.0, 0.0); m.vary = 0.45 + 0.55 * max(uv.w, select(0.0, 1.0 - smoothstep(0.0, 0.7, uv.z), uv.z > 0.0)); m.ao = 1.0 - 0.25 * uv.w; m.soot = max(m.soot, 0.16 * H.a.y * saturate(ln.y)) * 1.2; }
        }
      }
    }`;
export const FINC = `
  if (mid == 0u) { // the tender shares the engine's black
    let up = smoothstep(0.6, 0.9, ng.y);
    s.coat = mix(0.3, 0.15, up) * 0.50; s.coatR = 0.3; s.f0 *= vec3f(0.6, 0.68, 0.85) * (1.0 - 0.25 * smoothstep(0.008, 0.04, px)); s.albedo = matSat(s.albedo, 0.5) * mix(0.2, 0.5, up) * mix(0.8, 1.6, noise3(lp / 3.0).x * up + (1.0 - up) * 0.25); s.rough = 0.75; s.f0 = min(s.f0, vec3f(0.04)) * 0.5; s.fuzz = 0.0; }
  else if (mid == 2u && sub == 5u) { // freight tank: weathered black iron, dull rust running down from the seams
    let g = noise3(lp / vec3f(1.0, 0.9, 0.9) + 0.37); let run = noise3(vec3f(lp.x / 0.7, lp.y / 2.2, lp.z / 0.7 + 0.4));
    let rust = smoothstep(0.5, 0.72, g.x * 0.65 + run.y * 0.5 - 0.05);
    s.albedo = matSat(s.albedo, 0.5); s.f0 = matSat(s.f0, 0.5);
    s = matLayer(s, I.m.col * (0.7 + 1.8 * saturate(g.z * 1.6 - 0.3)) + 0.004, 0.5 + 0.25 * g.w, 0.7);
    s = matLayer(s, vec3f(0.07, 0.045, 0.031) * (0.7 + 0.6 * run.w), 0.85, rust * 0.6);
    s.coat = 0.3 * (1.0 - rust); s.coatR = 0.34;
  } else if (mid == 7u) { // chalked, sun-faded paint
    let fade = saturate(0.55 + (noise3(lp / 7.0 + H.a.x * 11.0).x - 0.5) * 2.0) * smoothstep(1.2, 3.0, lp.y) * H.a.w;
    s.albedo = mix(s.albedo, matSat(s.albedo, 0.75) * 1.2 + 0.008, fade * 0.6);
  } else if (mid == 13u && sub >= 2u) { // contact grime and litter under and around the load
    var d0 = 9.0; for (var j = 9u; j < 12u; j++) { let f = vraw[i.bi.y * RL_VS + j]; if (f.w > 0.0) { let e = vec2f(max(f.x - lp.x, lp.x - f.y), abs(lp.z) - f.z); d0 = min(d0, length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0)); } }
    let g = noise3(lp / 2.2 + H.a.x * 9.0); let d = d0 + (g.x - 0.5) * 1.2; let c = 1.0 - smoothstep(-0.05, 0.6, d);
    s.albedo = mix(s.albedo, vec3f(0.045, 0.037, 0.03) * (0.6 + 0.8 * g.z), saturate(c * 0.75 * (0.7 + 0.5 * g.y)));
    s.albedo = mix(s.albedo, vec3f(0.08, 0.055, 0.038), (1.0 - smoothstep(0.2, 1.1, d)) * smoothstep(0.62, 0.72, g.w * 0.5 + g.z * 0.5 + 0.1) * 0.8);
    s.rough = mix(s.rough, 0.88, c); s.ao *= 1.0 - 0.3 * c;
  } else if (mid == 20u && sub == 3u && i.bi.y != 2u) {
    s.n = normalize(mix(ng, s.n, 0.55));
        s.trans = max(s.trans, s.albedo * vec3f(0.4, 0.32, 0.2)); s.fuzz *= 0.7;
  } else if (mid == 20u && sub == 0u && i.uv.z > 0.0) {
    s.n = normalize(mix(ng, s.n, 0.65));
    let nz = noise3(vec3f(i.uv.xy / 3.0, H.a.x + f32(i.mat.w) * 0.1)).x;
    s.albedo = mix(s.albedo, vec3f(0.075, 0.064, 0.052), (1.0 - smoothstep(0.0, 0.8, i.uv.z + (nz - 0.5))) * 0.6 * H.a.z);
    s.albedo *= (1.0 - 0.25 * i.uv.w) * mix(vec3f(1.0), vec3f(0.8, 0.78, 0.76), smoothstep(0.5, 0.65, nz)); s.fuzz *= 0.7;
  } else if (mid == 20u && sub == 5u) { // lay of the strands along the rope
    let kl = 1.0 - smoothstep(0.004, 0.012, matPx(i.wp)); s.albedo *= 1.0 + (abs(sin((i.uv.x + i.uv.y) * 110.0)) - 0.6) * 0.35 * kl; s.fuzz *= 0.5; }`;
export const CAR_BAY = `// daylight through the canvas fills the open bay around the tank
  if (false && i.bi.y == ${FLAP.carrier}u && i.vp.y > 1.28 && i.vp.y < ${n2(FLAP.origin[1] + 0.3)} && i.vp.x > ${n2(BAY.open - 0.35)} && i.vp.x < ${n2(FLAP.origin[0] + 0.3)}) { t.vis = max(t.vis, 0.3 + 0.2 * saturate((i.vp.z - ${n2(BAY.wall - 1)}) * 0.8)); }`;
export const CAR_FLAP = `// The hanging face sees less of the sky than the shoulder over the drum, in sun as in shade.
  if (false && isFlap) { let o = select(ng, -ng, rlXi(Rv, ng).z < 0.0); c *= mix(0.9, 1.04, smoothstep(-0.25, 0.45, o.y)); }`;
const DR = BAY.drum;
export const carHelp = (o) =>
  !o.has(20) && !o.has(13) && !o.has(2)
    ? ''
    : `
const CV_N = ${SHADE_ROWS}u;
fn cvAt() -> u32 { return arrayLength(&vraw) - (CV_N * 2u + 1u); }
fn cvGap(p: vec3f) -> f32 { let dx = max(max(${n2(DR.a[0])} - p.x, p.x - ${n2(DR.b[0])}), 0.0); return length(vec3f(dx, p.y - ${n2(DR.a[1])}, p.z - ${n2(DR.a[2])})) - ${n2(DR.radius)}; }
// How much light the flap keeps off a point beside or behind it.
fn cvShade(p: vec3f) -> f32 {
  let o = cvAt(); let top = vraw[o]; let bot = vraw[o + CV_N * 2u - 2u];
  if (top.w < 0.5) { return 0.0; }
  var r = 0u; for (var k = 1u; k < CV_N - 1u; k++) { if (vraw[o + k * 2u].z > p.y) { r = k; } }
  let a = vraw[o + r * 2u]; let b = vraw[o + r * 2u + 2u];
  let w = saturate((a.z - p.y) / max(a.z - b.z, 0.01));
  let e = mix(a, b, w); let zz = mix(vraw[o + r * 2u + 1u], vraw[o + r * 2u + 3u], w);
  let u = saturate(((e.x - p.x) / max(e.x - e.y, 0.1) - 0.08) / 0.28 * 0.3333) * 3.0;
  let z = select(select(mix(zz.z, zz.w, u - 2.0), mix(zz.y, zz.z, u - 1.0), u < 2.0), mix(zz.x, zz.y, u), u < 1.0);
  // on the tank count how far the cloth stands off its shell
  let onT = 1.0 - smoothstep(0.0, 0.1, cvGap(p));
  let gap = mix(max(z - p.z, 0.0), max(cvGap(vec3f(clamp(p.x, e.y, e.x), p.y, z)) - 0.03, 0.0), onT);
  let out2 = vec2f(max(max(e.y - p.x, p.x - e.x), 0.0), max(bot.z - p.y, 0.0));
  let d = length(out2);
  let reach = 0.32 + 0.5 * min(gap, 0.5);
  let near = 1.0 - smoothstep(0.03, reach, d);
  let core = 1.0 - smoothstep(0.03, 0.16 + 0.3 * min(gap, 0.4), d);
  return (0.55 * near + 0.45 * core) * (1.0 - smoothstep(0.15, 0.9, gap)) * step(p.z, z + 0.06);
}
// slope of one train of creases; x: phase in cycles
fn cvRidge(x: f32) -> f32 { let f = fract(x) * 2.0 - 1.0; return sign(f) * (1.0 - abs(f)) * smoothstep(0.0, 0.18, abs(f)); }
`;
export const carPre = (o) =>
  !o.has(20)
    ? ''
    : `
  if (i.bi.y == ${FLAP.carrier}u && mid == 20u && sub == 0u && i.uv.z > 0.0) {
    let kp = 1.0 - smoothstep(0.012, 0.04, px);
    let ln2 = rlXi(Rv, ng); var g = vec3f(0.0);
    if (isFlap) {
      let tm = vraw[cvAt() + CV_N * 2u].x; let q = i.uv.xy;
      let free = 0.15 + 0.85 * smoothstep(0.03, 0.3, cvGap(i.vp));
      let a = cvRidge(q.x * 2.3 - q.y * 0.9 - tm * 1.9 + 0.35 * sin(q.y * 3.1 + tm * 1.3));
      let b = cvRidge(q.x * 3.4 + q.y * 1.3 - tm * 2.6 + 0.4 * sin(q.x * 2.3 - tm * 1.1));
      g = vec3f(a * 0.14 + b * 0.09, -a * 0.05 + b * 0.035, 0.0) * free * smoothstep(0.03, 0.3, q.y) * kp;
      // carry the modelled folds a little further under frontal sun
      let o = select(ln2, -ln2, ln2.z < 0.0); g += vec3f(clamp(o.x, -0.4, 0.4) * 0.5, 0.0, 0.0);
    } else if (abs(i.uv.z - 0.6) > 0.002) {
      let hd = i.uv.z; let side = abs(ln2.z) > abs(ln2.x);
      let x = select(i.vp.z + 5.0, i.vp.x, side);
      let m1 = smoothstep(0.35, 0.75, 0.5 + 0.5 * sin(x * 2.3 + hd * 1.7) * sin(x * 1.1 - hd * 2.9 + 1.0));
      let m2 = smoothstep(0.35, 0.75, 0.5 + 0.5 * sin(x * 1.9 - hd * 2.1 + 2.0) * sin(x * 1.4 + hd * 1.3));
      let a = cvRidge(x * 3.1 + hd * 2.2 + 0.3 * sin(hd * 2.0 + x)) * m1;
      let b = cvRidge(x * 2.7 - hd * 2.4 + 0.3 * sin(hd * 1.7 - x * 1.3)) * m2;
      let k = 0.16 * kp * (1.0 - smoothstep(0.9, 2.0, hd)) * (1.0 - smoothstep(0.5, 0.85, ln2.y));
      let h = (a + b) * k; g = select(vec3f(0.0, (a - b) * k * 0.7, h), vec3f(h, (a - b) * k * 0.7, 0.0), side);
    }
    var w = rlXd(Rv, g); w -= ng * dot(w, ng);
    s.n = normalize(s.n + w);
    let dw = clamp(dot(w, normalize(rlSunDir() + vec3f(0.0, 0.7, 0.0))) * 0.9, -0.22, 0.16);
    s.shade *= 1.0 + dw; s.ao *= 1.0 + dw;
  }`;
export const carLight = (o) => '';
export const carPost = (o) =>
  !o.has(13) && !o.has(2)
    ? ''
    : `
  if (i.bi.y == ${FLAP.carrier}u && !isFlap && i.vp.y > 1.2 && i.vp.y < ${n2(FLAP.origin[1] + 0.05)} && i.vp.x > ${n2(BAY.open - 0.3)} && i.vp.x < ${n2(FLAP.origin[0] + 0.25)} && i.vp.z > ${n2(BAY.wall - 0.5)}) {
    c *= 1.0 - 0.88 * cvShade(i.vp);
  }`;
