//
//
import { LOCO as L } from './model/locoSpec.js';
import { TAG } from './model/locoWheel.js';
import { TWEAR } from './model/tenderWear.js';

const f = (v) => (+v).toFixed(4);
const v4 = (c) => `vec4f(${c.map(f).join(', ')})`;
const T = (k) => `${TAG[k]}u`;

const BANDS = [L.sbBack + 0.05, 5.7, L.cone0 - 0.03, L.cone1 + 0.03, 8.8, L.barrelBack - 0.05];
//
//
const COURSES = [
  [0.8, 0.04, 0, 0.9],
  [0.6, 0.1, 0.04, 0.75], //
  [1.0, 0.0, -0.04, 1.0],
  [1.3, -0.04, 0.05, 1.35], //
  [1.0, 0.01, -0.035, 1.0],
  [0.7, 0.07, 0.03, 0.82], //
  [0.7, 0.07, 0.0, 0.82], //
];
//
const OILY = [
  [L.clack, Math.acos((2.72 - L.boilerY) / 0.99), 0.3],
  [8.9, 1.05, 0.22],
  [5.3, 1.9, 0.22],
];
//
const PLATES = [
  [1.5, 0.8],
  [1.0, 1.2],
  [1.1, 1.2],
  [0.75, 2.0],
  [1.1, 1.2],
  [1.3, 0.7],
  [1.2, 0.7],
];

export const locoHelp = (o) =>
  o.G?.name === 'gear'
    ? ''
    : /* wgsl */ `
var<private> lcEnv: f32 = 1.0;
fn lcOil(s0: Surf, k0: f32) -> Surf { let k = saturate(k0); var s = s0; s.albedo *= 1.0 - 0.5 * k; s.coat = max(s.coat, 0.8 * k); s.coatR = mix(s.coatR, 0.16, k); return s; }
// Exhaust soot over the crown, spreading down the shoulders as it travels back from the stack.
fn lcSoot(st: f32, ang: f32, side: f32) -> f32 {
  let back = st - ${f(L.stack)};
  let n = noise3(vec3f(st / 9.0, ang / 3.0, side * 0.3)).x - 0.5;
  let reach = 0.6 + 0.6 * (1.0 - exp(-max(back, 0.0) / 2.5)) + n * 0.5;
  return smoothstep(-0.5, 0.4, back) * (1.0 - smoothstep(reach - 0.4, reach + 0.35, ang));
}
// Near-black paint over the body: less diffuse and less broad reflection, the coat's sheen kept.
${
  o.lit
    ? `fn lcBlack(s0: Surf, mid: u32, sub: u32, tg: u32, vp: vec3f) -> Surf {
  var s = s0; let st = -vp.x; let az = abs(vp.z);
  if (mid == 0u && sub != 2u) {
    s.albedo *= rlM(0.600); s.coat = min(s.coat * 1.250, 1.0); s.coatR = max(s.coatR + -0.050, 0.1); rlGE = rlM(1.000); rlGP = rlM(0.700);
  } else if (mid == 1u) { let k = rlM(select(0.450, max(0.450, 0.85), sub == 1u || sub == 3u)); s.albedo *= k; rlGE = rlM(0.650); rlGP = rlM(0.600);
  } else if (mid == 0u || mid == 2u || mid == 8u || mid == 17u) {
    if (tg == ${T('pilot')} || tg == ${T('mended')} || (st < ${f(L.cyl - 0.6)} && vp.y < 2.2)) { return s; }
    let met = smoothstep(0.12, 0.3, s.f0.g);
    s.albedo *= mix(rlM(0.600), 1.0, met); s.coatR = max(s.coatR + 0.000, 0.1);
    let inner = 1.0 - smoothstep(0.7, 1.25, az);
    let zone = (1.0 - smoothstep(${f(L.runY - 0.02)}, ${f(L.runY + 0.1)}, vp.y)) * smoothstep(${f(L.cyl + 0.6)}, ${f(L.cyl + 1.4)}, st) * (1.0 - smoothstep(${f(L.cabFront - 0.5)}, ${f(L.cabFront + 0.5)}, st));
    let k = mix(1.0, rlM(0.550), zone * mix(0.5, 1.0, inner)) * select(1.0, rlM(0.800), tg == ${T('kit')});
    // thin drain rods under the manifold: a broader, dimmer lobe keeps their highlights from flickering
    if (mid == 17u && tg == ${T('kit')} && abs(st - 7.25) < 0.17 && vp.y > 1.69 && vp.y < 1.83 && abs(az - 1.3) < 0.03) {
      s.coat = 0.0; s.rough = max(s.rough, 0.7); s.f0 = min(s.f0, vec3f(0.03)); s.n = s.gn;
      rlGE = 0.4; rlGP = 0.3; rlGA = k; rlGR = 0.0; return s;
    }
    rlGE = rlM(0.650) * k; rlGP = rlM(0.600); rlGA = k; rlGR = 0.6 * k;
  }
  return s;
}`
    : ''
}
fn lcBody(s0: Surf, m: MatIn, mid: u32, sub: u32, tg: u32, vp: vec3f) -> Surf {
  var s = s0; let n = m.qn; let st = -vp.x; let az = abs(vp.z); let side = select(-1.0, 1.0, vp.z >= 0.0);
  let ang = atan2(az, vp.y - ${f(L.boilerY)});
  if (mid == 0u && sub != 2u) {
    if (vp.y < 1.7 && st < 6.0) {
      // cylinder lagging: calm the stretched brushing and let oil creep forward from the gland
      s.aniso *= 0.3; s.n = normalize(mix(s.n, m.n, 0.7));
      let back = st - ${f(L.cyl - L.cylLen / 2)};
      let nz = noise3(vp / vec3f(1.5, 0.8, 0.8)).x - 0.5;
      s.albedo = mix(s.albedo, vec3f(0.016, 0.016, 0.017), 0.6);
      return lcOil(s, smoothstep(0.55, 1.05, back + nz * 0.4) * 0.85);
    }
    let ci = i32(${BANDS.map((b) => `step(${f(b)}, st)`).join(' + ')});
    var C = array<vec4f, 7>(${COURSES.map(v4).join(', ')});
    var B = array<f32, 8>(4.0, ${BANDS.map(f).join(', ')}, 13.3);
    let cs = C[ci];
    let barrel = 1.0 - smoothstep(${f(L.boilerY + 0.98)}, ${f(L.boilerY + 1.08)}, vp.y);
    let on = barrel * step(st, ${f(L.cabFront)});
    let fu = saturate((st - B[ci]) / max(B[ci + 1] - B[ci], 0.3));
    let fire = smoothstep(${f(L.barrelBack - 0.4)}, ${f(L.barrelBack + 0.4)}, st) * on;
    // each sheet sits at its own slight angle, bulges between its bands and carries gentle waves
    let ph = f32(ci) * 1.7 + side;
    let roll = cs.z + sin(st * 5.0 + ang * 2.0 + ph) * 0.03 + sin(st * 2.3 - ang * 3.1 + ph * 2.0) * 0.02;
    let bulge = mix((0.5 - fu) * 0.08, 0.0, fire) + sin(fu * 6.28 + ang * 2.5 + ph) * 0.025;
    // the wrapper sides pillow between rows of stays
    let pillow = vec2f(sin(st * 9.0 + vp.y * 2.0), sin(vp.y * 8.0 - st * 3.0)) * 0.025 * fire;
    let dw = matW(m, vec3f(bulge + pillow.x, -roll * sin(ang) + pillow.y, roll * cos(ang) * side)) * on;
    s.n = normalize(s.n + dw); s.gn = normalize(s.gn + dw);
    s.albedo = mix(s.albedo, min(matSat(s.albedo, 0.2), vec3f(0.016)) * vec3f(0.95, 1.0, 1.08), on);
    s.coat = min(s.coat * mix(1.0, cs.x, on), 1.0); s.coatR = max(s.coatR + cs.y * on, 0.1);
    lcEnv = mix(1.0, cs.w, on);
    // broad, gradual dulling over the fire bed
    let bed = (1.0 - smoothstep(0.2, 1.5, length(vec2f((st - 11.2) / 1.5, (vp.y - 2.4) / 0.75)))) * on;
    s.coat *= 1.0 - 0.5 * bed; s.coatR += 0.1 * bed; lcEnv *= 1.0 - 0.3 * bed;
    // soot from the exhaust dulls the crown; the domes take it on their leading faces
    var soot = lcSoot(st, ang, side) * on;
    soot = max(soot, (1.0 - barrel) * step(${f(L.stack)}, st) * mix(0.75, 0.4, saturate(-n.x)));
    s.coat *= 1.0 - 0.8 * soot; s.coatR += 0.15 * soot; s.f0 *= 1.0 - 0.5 * soot; s.rough = mix(s.rough, 0.85, soot);
    lcEnv *= 1.0 - 0.5 * soot;
    s.albedo = mix(s.albedo, vec3f(0.014, 0.014, 0.0145), soot * 0.8);
    // oil gathered round a few fittings, drawn a little downward and back
    var oil = 0.0;
    ${OILY.map(([a_, b_, r]) => `{ let q = vec2f(st - ${f(a_)}, ang - ${f(b_)}); let dq = vec2f((q.x - max(q.y, 0.0) * 0.3) / ${f(r)}, q.y / (${f(r)} * select(0.7, 1.8, q.y > 0.0))); oil = max(oil, 1.0 - smoothstep(0.3, 1.2, length(dq))); }`).join('\n    ')}
    oil *= on; s = lcOil(s, oil); lcEnv *= 1.0 - 0.35 * oil;
    return s;
  }
  if (mid == 1u) {
    if (sub == 0u) {
      // heat over the exhaust nozzle dulls the graphite; value stays neutral
      let hq = length(vec2f((st - ${f(L.cyl - 0.4)}) * 0.7, (ang - 1.6) * 1.1));
      let hot = 1.0 - smoothstep(0.2, 1.5, hq);
      s.albedo = matSat(s.albedo, 0.3) * (1.0 + 0.12 * hot);
      s.rough = mix(s.rough, 0.85, hot * 0.8); s.f0 *= 1.0 - 0.4 * hot;
      s.albedo *= 1.0 - 0.3 * lcSoot(st, ang * 1.2, side);
    }
    return s;
  }
  if (mid == 16u || mid == 5u) { // tarnish the brightest brass and copper
    let far = smoothstep(0.006, 0.03, m.px);
    let bright = smoothstep(0.3, 0.7, matL(s.f0));
    s.f0 = matSat(s.f0, 0.85) * mix(0.9, 0.62, bright) * (1.0 - 0.25 * far);
    s.rough = max(s.rough, mix(0.32, 0.5, far)); return s;
  }
  if (mid == 2u || mid == 8u || mid == 17u) {
    if (tg == ${T('board')} && abs(n.y) < 0.7) { // running-board edge in the body's black
      s.albedo = min(matSat(s.albedo, 0.3), vec3f(0.015)); s.coat = 0.0; s.f0 = vec3f(0.025); s.rough = 0.7; s.fuzz = 0.0;
    } else if (tg == ${T('pilot')} || tg == ${T('mended')}) {
      let low = 1.0 - smoothstep(0.2, 0.8, vp.y);
      s.albedo = mix(s.albedo, vec3f(0.04, 0.037, 0.034), low * 0.6); s.coat *= 1.0 - 0.6 * low;
      if (tg == ${T('mended')}) { s.albedo = vec3f(0.03); s.f0 = vec3f(0.1); s.rough = 0.5; s.coat = 0.0; }
    } else if (tg == ${T('box')}) { s = lcOil(s, 0.8);
    } else if (tg == ${T('kit')}) { s.albedo = max(matSat(s.albedo, 0.3), vec3f(0.03, 0.03, 0.032)); s.coat = max(s.coat, 0.6); s.coatR = 0.25;
    } else if (tg == 0u) {
      // sooty, trodden castings and deck ahead of the cylinders
      if (st < ${f(L.cyl - 0.5)} && vp.y < 2.1 && az < 0.9) { s.coat *= 0.25; s.coatR = max(s.coatR, 0.45); s.rough = max(s.rough, 0.6); s.f0 = min(s.f0, vec3f(0.03)); }
      // oil gathers round the piston and valve glands
      let gl = st - ${f(L.cyl + L.cylLen / 2)};
      if (gl > -0.15 && gl < 0.3 && az > 0.7 && vp.y < 1.7) {
        let g1 = length(vec2f(az - ${f(L.cylZ)}, vp.y - ${f(L.R)}));
        let g2 = length(vec2f(az - ${f(L.cylZ - 0.02)}, vp.y - ${f(L.R + 0.58)}));
        s = lcOil(s, 1.0 - smoothstep(0.15, 0.3, min(g1, g2 * 1.3)));
      }
    }
  }
  return s;
}
`;
export const locoPre = (o) =>
  o.G?.name === 'gear'
    ? ''
    : `if (!geared) { s = lcBody(s, m0, mid, sub, i.mat.z, i.vp); ${o.lit ? 's = lcBlack(s, mid, sub, i.mat.z, i.vp);' : ''} if (i.mat.z == ${T('kit')}) { t.vis = max(t.vis, 0.5); } }`;
export const locoLight = (o) =>
  o.G?.name === 'gear'
    ? ''
    : `${o.own ? 'rlEnvT *= lcEnv;' : 'occ *= min(lcEnv, 1.0);'} if (mid == 2u && i.mat.z == ${T('board')} && abs(i.ln.y) < 0.7) { occ *= 0.4; }`;
export const locoPost = (o) =>
  o.G?.name === 'gear' ? '' : `if (mid == 2u && i.mat.z == ${T('board')} && abs(i.ln.y) < 0.7) { c *= 0.7; }`;

//
//
export const tenderSource = () => /* wgsl */ `
fn lcTender(s0: Surf, m: MatIn, mid: u32, sub: u32, tg: u32, bi: u32, vp: vec3f) -> Surf {
  var s = s0; let n = m.qn; let st = -vp.x; let side = select(-1.0, 1.0, vp.z >= 0.0);
  let out_ = n.z * sign(m.q.z);
  if (bi >= 3u && bi <= 6u && (mid == 4u || mid == 2u)) {
    let r = length(m.q.xy); let px = max(m.px, 3e-4);
    var o = surf(vec3f(0.022, 0.022, 0.023), 0.42, 0.0, m.n);
    if (mid == 4u) {
      let ew = 0.02; let e = max(ew, px);
      let edge = select(0.7, saturate((r - (0.416 - e)) / px + 0.5) * mix(1.0, ew / e, 0.5) * step(0.5, out_), sub == 1u);
      o.albedo = mix(vec3f(0.05), vec3f(0.07), edge); o.f0 = mix(vec3f(0.1), vec3f(0.38), edge); o.rough = mix(0.5, 0.36, edge);
      return o;
    }
    let fr = smoothstep(0.35, 0.9, out_);
    o.albedo *= mix(0.6, 1.0, fr); o.coat = 0.35 * fr; o.coatR = 0.25; o.ao = m.ao;
    return o;
  }
  if (mid == 0u && abs(n.z) > 0.8 && vp.y < 2.7 && vp.y > 1.3) {
    let ci = clamp(i32(floor((st - 0.7) / ${f(8 / 7)})), 0, 6);
    var P = array<vec2f, 7>(${PLATES.map((p) => `vec2f(${p.map(f).join(', ')})`).join(', ')});
    s.albedo *= P[ci].x; s.coat *= P[ci].y;
    var g = vec2f(0.0);
    ${TWEAR.dents.map(([a, b, rx, ry, d, sd]) => `if (side * ${f(sd)} > 0.0) { let q = vec2f((st - ${f(a)}) / ${f(rx)}, (vp.y - ${f(b)}) / ${f(ry)}); g += q * exp(-dot(q, q) * 1.5) * ${f(d * 4)}; }`).join('\n    ')}
    let dw = matW(m, vec3f(-g.x, g.y, 0.0)); s.n = normalize(s.n + dw); s.gn = normalize(s.gn + dw);
    if (tg == ${T('patch')}) { s.albedo *= 0.7; s.coat *= 1.6; }
    let nz = noise3(vec3f(st / 8.0, vp.y / 4.0, side * 0.37));
    // road dust thrown up behind each truck
    let tr = max(1.0 - smoothstep(0.4, 2.2, abs(st - 2.6)), 1.0 - smoothstep(0.4, 2.0, abs(st - 7.9)));
    let dust = 1.0 - smoothstep(1.25, 1.6 + 0.4 * tr, vp.y + (nz.x - 0.5) * 0.9);
    s.albedo = mix(s.albedo, vec3f(0.045, 0.045, 0.046), dust * 0.55); s.coat *= 1.0 - dust;
    // coal dust under the coping
    let coal = (1.0 - smoothstep(5.0, 6.3, st)) * smoothstep(2.2, 2.7, vp.y + (nz.y - 0.5) * 0.8);
    s.albedo *= 1.0 - 0.5 * coal; s.coat *= 1.0 - coal; s.f0 *= 1.0 - 0.5 * coal;
  } else if (mid == 2u && bi == 0u && vp.y < 1.45) {
    // the sill belongs to the same black as the tank
    s.albedo = min(matSat(s.albedo, 0.3) * 0.3, vec3f(0.02)); s.f0 = min(s.f0, vec3f(0.03)); s.coat = 0.0; s.rough = max(s.rough, 0.7); s.fuzz = 0.0;
  } else if (mid == 17u && (bi == 1u || bi == 2u)) {
    s.albedo = matSat(s.albedo, 0.4) * 0.5; s.f0 = min(s.f0, vec3f(0.06));
    if (tg == ${T('box')}) { s.coat = 0.6; s.coatR = 0.2; }
  }
  return s;
}
`;
