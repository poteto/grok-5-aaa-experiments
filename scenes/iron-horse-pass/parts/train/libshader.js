//
//
import { LOCO as L, ANCHORS as A } from './model/locoSpec.js';
import { LOOK } from './look.js';
import { gear, LB, SB } from './model/locoRig.js';
import { RAIL_C } from './model/parts.js';
import { GROUPS } from './groups.js';
import { gradeBrdf, gradeGear } from './geargrade.js';
import { heroHook } from './hero/index.js';
import { body as heroBody, splice as heroSplice } from './hero/loco.js';
import { ascFill } from '../../core/lit/ascentlight.js';
import { locoHelp, locoPre, locoLight, locoPost, tenderSource } from './locohooks.js';
//
const carURL = new URL('./carshader.js', import.meta.url).href;
const cars = await import(carURL).catch(async (e) => {
  const missing =
    e.code === 'ERR_MODULE_NOT_FOUND'
      ? String(e.url || e.message).includes('carshader.js')
      : typeof fetch === 'function' &&
        (await fetch(carURL, { method: 'HEAD' }).then(
          (r) => r.status === 404,
          () => false,
        ));
  if (!missing) throw e;
  return import('./model/locoCarBase.js');
});
const { CARW, CARC, FINC, CAR_BAY, CAR_FLAP, carHelp, carPre, carLight, carPost } = cars;
const n2 = (v) => (+v).toFixed(3),
  v3 = (c) => `vec3f(${c.map(n2).join(', ')})`;

export const LIB_FAMS = { loco: ['metal'], cars: ['metal', 'wood', 'cloth'] };
const NEEDS = [
  'jacket',
  'paintBlack',
  'paint',
  'smokebox',
  'steel',
  'gear',
  'tyre',
  'brass',
  'copper',
  'coal',
  'glass',
  'castIron',
  'iron',
  'woodPaint',
  'timber',
  'deck',
  'roof',
  'log',
  'canvas',
  'canvasFlap',
  'sacking',
  'rope',
];
const FNS = [
  'matInLocal',
  'matLocoIn',
  'matCarIn',
  'matSurface',
  'shadeSurfOcc',
  'surf',
  'matLayer',
  'matSoot',
  'matSat',
  'matW',
  'matQ',
  'matBase',
  'matMetal',
  'matCol',
];
export const libUsable = (lib, code) =>
  !!code &&
  (lib.MAT_VERSION || 0) >= 2 &&
  NEEDS.every((k) => lib.MAT?.[k] !== undefined) &&
  FNS.every((f) => code.includes(`fn ${f}(`));

/*
 */
function locoBrdf(code, lite) {
  const m = /fn shadeSurfOcc\([^)]*\) -> vec3f \{[^]*?\n\}/.exec(code || '');
  if (!m) return '';
  let b = m[0];
  const swaps = [
    ['fn shadeSurfOcc(', 'fn rlBrdf('],
    ['mix(0.45, 1.0, core_)', 'mix(0.12, 1.0, core_ * core_)'],
    [
      'c = (c * (1.0 - fe)',
      'env *= rlEnvT; cenv *= rlEnvT; let sl = dot(spec + cs, vec3f(0.2126, 0.7152, 0.0722)); let sk = 1.0 / (1.0 + sl / rlCap); spec *= sk; cs *= sk; fc = min(fc, 0.3); c = (c * (1.0 - fe)',
    ],
    ['let tail = ', 'let rlT = mix(0.5, 1.0, max(metal, 1.0 - smoothstep(0.25, 0.5, r))); let tail = rlT * '],
  ];
  for (const [a, c] of swaps) {
    if (!b.includes(a) || !b.includes('cenv')) return '';
    b = b.replace(a, c);
  }
  return (
    (lite
      ? 'const rlEnvT = vec3f(1.0); const rlCap = 3.0;\n'
      : 'var<private> rlEnvT: vec3f; var<private> rlCap: f32;\n') + b
  );
}

/*                                                                                                         */
//
const LITV = `var<private> rlLS: f32 = 1.0; var<private> rlLA: f32 = 1.0; var<private> rlLE: f32 = 1.0;
var<private> rlGE: f32 = 1.0; var<private> rlGA: f32 = 1.0; var<private> rlGR: f32 = 1.0;
var<private> rlGP: f32 = 1.0; var<private> rlLH: f32 = 0.0;
// reflections from the sky stay; those from the horizon and the ground are held back
var<private> rlMW: f32 = 1.0; // weight of the darker finish
fn rlM(x: f32) -> f32 { return mix(1.0, x, rlMW); }
fn rlHz(R: vec3f) -> f32 { return mix(1.0, mix(0.450, 1.25, smoothstep(-0.05, 0.45, R.y)), rlLH); }
`;
const litBrdf = (b) =>
  !b
    ? b
    : b
        .replace(
          'env *= rlEnvT; cenv *= rlEnvT;',
          'let hz_ = rlHz(R) * rlLE; env *= rlEnvT * rlGE * hz_; cenv *= rlEnvT * rlGE * hz_; spec *= rlGP; cs *= rlGP;',
        )
        .replace('let E = frame.sunE.rgb;', 'let E = frame.sunE.rgb * rlLS;')
        .replace('let A = amb * s.ao', 'let A = amb * rlLA * rlGA * s.ao');
const runGear = (code) => gradeGear(runGear0(code), LB.side(0));
function runGear0(code) {
  if (!/fn matRunGear\(/.test(code || '')) return '';
  const G = gear().g || gear();
  const v4 = (a) => `vec4f(${[0, 1, 2, 3].map((i) => (+(a[i] || 0)).toFixed(4)).join(', ')})`;
  const rods = [
    ['cpl', L.pitch, L.zCpl, 0.014, 0.08],
    ['main', L.mainRod, L.zMain, 0.016, 0.08],
    ['xhead', 0, L.zMain, 0, 0.1],
    ['ecc', G.Lecc, L.zEcc, 0, 0.035],
    ['link', 0.6, L.zLink, 0, 0.05, 1],
    ['die', 0, L.zLink, 0, 0],
    ['radius', G.Lr, L.zLink, 0, 0.03],
    ['lever', G.a + G.b, L.zLink + 0.035, 0, 0.04, 1],
    ['union', G.Lu, L.zLink + 0.05, 0, 0.025],
    ['valve', 0, L.zLink, 0, 0],
    ['lift', G.Llift, L.zLink - 0.04, 0, 0.025],
    ['arm', G.Larm, L.zLink - 0.04, 0, 0.035],
  ];
  const side = rods
    .map(
      ([n, ...d]) =>
        `case ${[]
          .concat(SB[n])
          .map((i) => i + 'u')
          .join(', ')}: { d = ${v4(d)}; k = ${d[4] ? 2 : 1}u; }`,
    )
    .join('\n    ');
  return `fn rlGear(m0: MatIn, mid: u32, sub: u32, bi: u32, tint: vec3f, vis: f32, seed: f32) -> Surf {
  var m = m0; var d = vec4f(0.0); var k = 0u;
  if (bi >= ${LB.side(0)}u && bi < ${LB.side(1) + 14}u) { switch (bi - ${LB.side(0)}u) % 14u {
    ${side}
    default: {} } }
  else if (bi >= 1u && bi <= 4u) { d = ${v4([L.crank, RAIL_C, L.R])}; k = 3u; }
  else if (bi == ${LB.leadWheel}u) { d = ${v4([0, RAIL_C, L.Rl])}; k = 3u; } else if (bi == ${LB.trailWheel}u) { d = ${v4([0, RAIL_C, L.Rt])}; k = 3u; }
  m.seed = fract(f32(bi) * 0.37 + seed); m.ao = 1.0 - 0.5 * saturate((0.75 - vis) * 1.6); m.px = max(matPx(m.p) * 1.1, 2e-4); m.oil = 0.05; m.edge = max(m.edge, 0.15);
  let q = m.q; let qn = m.qn;
  if (k == 2u) { m.q = vec3f(-q.y, q.x, q.z); m.qn = vec3f(-qn.y, qn.x, qn.z); m.ax = -m0.ay; m.ay = m0.ax; }
  if (k == 3u) { d.w = select(0.0, 1.5708, q.z < 0.0); }
  var kind = 0u;
  if (mid == 4u) { kind = select(select(3u, 5u, sub == 1u), 4u, sub == 2u); m.tint = vec3f(0.85) * tint; m.oil = 0.0; }
  else {
    m.tint = clamp(tint, vec3f(0.6), vec3f(1.1));
    kind = select(select(0u, 1u, sub == 1u || k == 3u), 2u, sub == 2u);
    if (k == 0u && sub != 2u) { kind = 7u; }
    if (sub == 2u && k > 0u && abs(qn.z) > 0.8 && q.x < 0.3) { kind = 0u; }
  }
  if (mid == 2u) { m.col = vec3f(0.02, 0.02, 0.022); m.tint = vec3f(1.0); m.oil = 0.4; var c = matRunGear(m, 6u, select(d, vec4f(0.0, d.y, max(length(q.xy), 0.5), 0.0), k != 3u)); c.albedo = matSat(c.albedo, 0.5) * 0.8 * 0.50; c.coat = 0.0;
    // shade gathers on the flanks of spokes and inside the rim
    let rec = max(1.0 - smoothstep(0.4, 0.9, qn.z * sign(q.z)), 0.7 * (1.0 - smoothstep(0.03, 0.06, abs(q.z) - ${RAIL_C.toFixed(4)}))) * 1.00;
    c.albedo *= 1.0 - 0.5 * rec; c.ao *= 1.0 - 0.6 * rec; c.f0 *= 1.0 - 0.5 * rec;
    return c; }
  var s = matRunGear(m, kind, d);
  let rad = length(q.xy);
  if (mid == 4u) {
    // Where the rail and brake shoes bear, steel stays bright. The rest of the tread and the whole face carry
    // dark brake dust, so that only a narrow line of worked steel shows round the wheel.
    let w = abs(q.z) - d.y;
    let worn = select(select(1.0 - smoothstep(0.005, 0.035, w), 0.75 * smoothstep(d.z - 0.014, d.z - 0.004, rad), sub == 1u), 0.45, sub == 2u);
    s.f0 = matSat(s.f0, 0.3) * 0.85; s.albedo = matSat(s.albedo, 0.3) * 0.5; s.rough += 0.04; s.aniso = select(0.42, 0.0, sub == 1u); s.coat = 0.0; let keep = s.aniso;
    s = matLayer(s, vec3f(0.024, 0.024, 0.025) * (0.8 + 6.0 * s.albedo.g), 0.62, 1.0 - worn); s.aniso = keep;
    return s;
  }
  // scuffed, neutral steel on the working faces of the motion; grease keeps the joints and flutes
  let face = smoothstep(0.6, 0.95, abs(qn.z)); let met = smoothstep(0.1, 0.3, s.f0.g);
  let work = select(select(select(0.6, 1.0, kind == 0u || kind == 2u), 0.8, kind == 1u), 0.35, kind == 7u) * (0.55 + 0.45 * face);
  s.f0 = min(matSat(s.f0, 0.35) * mix(1.05, 1.3, work * met), vec3f(0.7));
  s.albedo = matSat(s.albedo, 0.45);
  // fine cross-scuffing scatters some light out of the mirror direction
  // oil gathers about the pins; shanks between them stay wiped bright
  var oilk = 0.0;
  if ((k == 1u || k == 2u) && sub != 2u && d.x > 0.3) {
    let oo = noise3(vec3f(m.q.x / 3.0, (m.q.y + m.q.z) / 0.8, m.seed * 5.0)).x;
    let dpin = min(rad, select(9.0, length(q.xy - vec2f(d.x, 0.0)), k == 1u && d.w > 0.0));
    oilk = (1.0 - smoothstep(0.12, 0.5, dpin + (oo - 0.5) * 0.6)) * 0.85 * select(1.0, 0.5, k == 2u);
    oilk = max(oilk, select(0.0, 0.4 * 0.85, sub == 3u || sub == 1u));
  }
  s.albedo += vec3f(0.1, 0.102, 0.108) * work * met * (1.10 * (1.0 - oilk)); s.rough = mix(s.rough, max(s.rough, 0.3), 0.6 * work);
  s.f0 *= 1.0 - 0.55 * oilk;
  // oil and dirt darken the bottom of the flutes
  if (sub == 5u) { s.albedo *= 0.35; s.f0 *= 0.6; s.ao *= 0.6; }
  // end faces across a flute and broad forgings scatter less into the eye
  if (kind == 0u && k > 0u && k < 3u && abs(qn.x) > 0.7) { s.albedo *= 0.5; }
  if (kind == 0u && d.w > 0.0) { s.n = normalize(s.n + matW(m, vec3f(0.0, 1.0, 0.0)) * clamp(m.q.y / d.w, -1.0, 1.0) * 0.08 * face); }
  return s;
}`;
}

const HELP = /* wgsl */ `
// scale run hanging below source s and drifting rearward
fn rlRun(p: vec2f, s: vec2f, w: f32, l: f32) -> f32 {
  let d = max(s.y - p.y, 0.0); let x = (p.x - s.x + d * 0.12) / (w * (0.7 + d));
  return exp(-x * x) * smoothstep(-0.06, 0.04, s.y - p.y) * (1.0 - smoothstep(0.0, l, d));
}
fn rlLin(c: vec3f) -> vec3f { return c * c * (c * 0.3 + 0.7); }
// re-express m with q.x along object axis a and q.y along b
fn rlFrame(m0: MatIn, a: vec3f, b: vec3f) -> MatIn {
  var m = m0; let c = cross(a, b);
  m.q = vec3f(dot(m0.q, a), dot(m0.q, b), dot(m0.q, c)); m.qn = vec3f(dot(m0.qn, a), dot(m0.qn, b), dot(m0.qn, c)); m.ax = matW(m0, a); m.ay = matW(m0, b); return m;
}
// grain axis coded by model/frames.js
fn rlGrain(c: u32) -> vec3f {
  if (c < 2u) { return vec3f(1, 0, 0); } if (c == 2u) { return vec3f(0, 1, 0); } if (c == 3u) { return vec3f(0, 0, 1); }
  let p = (c - 4u) / 80u; let a = f32((c - 4u) % 80u) * (3.14159265 / 80.0); let s = vec2f(cos(a), sin(a));
  if (p == 0u) { return vec3f(s, 0.0); } if (p == 1u) { return vec3f(0.0, s); } return vec3f(s.y, 0.0, s.x);
}
fn rlSide(a: vec3f) -> vec3f { let r = select(vec3f(0, 1, 0), vec3f(0, 0, 1), abs(a.y) > 0.9); return normalize(r - a * dot(r, a)); }
struct RlIn { m: MatIn, id: u32, em: vec3f, fl: f32, k: f32 };
`;

const LOCOW = /* wgsl */ `
  m = matLocoIn(m, vp); m.ext.y = 0.0;
  // wheels turn: hold their weather even
  if (bi > 0u && (bi <= 4u || bi == 6u || bi == 36u)) { m.oil = 0.4; m.ext.z = 0.2; m.soot = 0.0; m.wear = 0.0; }`;

const LOCOC = /* wgsl */ `
    case 0u: {
      o.id = MAT_jacket; m.seed = H.a.x; let p = vp.xy;
      // lime below this engine's own clack, safety valves and washout plugs
      m.ext.y = saturate(rlRun(p, vec2f(${n2(-L.clack)}, 2.72), 0.2, 0.75) + 0.7 * rlRun(p, vec2f(${n2(A.safety[0])}, ${n2(A.safety[1] - 0.45)}), 0.3, 1.9)
        + 0.6 * rlRun(p, vec2f(-8.9, 3.47), 0.14, 1.2) + 0.6 * rlRun(p, vec2f(-5.6, 3.57), 0.12, 1.0) + 0.5 * rlRun(p, vec2f(-9.7, 3.2), 0.14, 0.9)) * (1.0 - smoothstep(0.8, 0.95, ng.y));
      if (sub == 2u) { o.id = MAT_paintBlack; m.age = 0.35; m.ext.z = 0.0; }
      else { // wiped and neglected patches across the barrel
        let g1 = noise3(vp / vec3f(5.0, 3.0, 3.0)); let g2 = noise3(vp / vec3f(1.6, 6.0, 4.0) + 0.3);
        o.k = saturate(1.0 - 2.2 * (g1.x - 0.45) - 1.0 * (g2.x - 0.5)); m.age = 0.4;
        m.ext.z += 0.22 * (1.0 - o.k) * (1.2 - smoothstep(2.2, 3.4, vp.y)) * (0.5 + g2.y);
        m.soot = max(m.soot * 0.55, 0.16 * saturate((g2.y - 0.45) * 3.0 + (g1.z - 0.5)));
      }
    }
    case 1u: { o.id = MAT_smokebox; m.seed = H.a.x; if (sub == 2u) { m.soot = max(m.soot, 0.45 + 0.4 * smoothstep(3.9, 4.6, vp.y)); m.ext.x = max(m.ext.x, 0.55); } }
    case 2u, 8u: {
      o.id = MAT_paint; m.col = max(rlLin(tint), vec3f(0.016, 0.016, 0.017)); m.age = 0.4; m.ext.z = -0.05;
      if (sub == 1u || sub == 3u) { m.oil = max(m.oil, 0.5); m.wear *= 0.5; } else { m.oil *= 0.3; }
      if (sub == 4u) { m.soot = max(m.soot, 0.3); m.wear = 0.25; m.col = matSat(m.col, 0.7); }
    }
    case 3u, 21u: {
      // keep the library's finish mostly metallic; distinct grease is laid on afterwards
      o.id = MAT_gear; m.col = vec3f(0.42, 0.415, 0.41); m.tint = clamp(tint, vec3f(0.6), vec3f(1.05)); m.ext = vec4f(0.0); m.oil = 0.0; m.age = 0.45; m.wear = 0.35; o.k = 0.45;
      let pinned = bi >= 7u && bi <= 34u && dot(uv.zw, uv.zw) > 0.0;
      if (pinned) { o.k += 0.6 * (1.0 - smoothstep(0.08, 0.5, length(lp.xy - uv.zw))) + 0.5 * (1.0 - smoothstep(0.08, 0.4, length(lp.xy))); } else { m.q += vec3f(3.0, 1.5, 0.0); }
      if (code == 2u) { m = rlFrame(m, vec3f(0, -1, 0), vec3f(1, 0, 0)); }
      switch sub {
        case 0u: { o.id = MAT_steel; m.col = vec3f(0.0); m.tint *= 1.15; o.k -= 0.15; }
        case 1u: { if (bi == 0u || bi == 5u || bi == 35u) { m.tint *= 0.75; } else { o.k += 0.15; } }
        case 2u: { o.id = MAT_steel; m.col = vec3f(0.0); m.wear = 0.75; m.age = 0.3; o.k = 0.0; }
        case 3u: { m.tint *= 0.95; m.edge = max(m.edge, 0.2); o.k += 0.05; }
        case 5u: { m.tint *= 0.75; m.wear = 0.0; o.k = 0.9; }
        default: {}
      }
      if (mid == 21u) { o.k = 0.3; m.tint *= 0.8; }
    }
    case 13u, 7u: { fl = vec4f(vec3f(0.14, 0.11, 0.09) * tint, 0.85); }
    case 10u: { // soot-darkened cab roof
      let g1 = noise3(vp / vec3f(2.5, 1.0, 1.2)).x; fl = vec4f(vec3f(0.042, 0.038, 0.035) * (0.7 + 0.6 * g1), 0.7); }
    case 20u: { fl = vec4f(vec3f(0.05, 0.025, 0.015) * tint, 0.5); }
    case 9u: { o.id = MAT_glass; }
    case 17u: { o.id = select(MAT_castIron, MAT_iron, sub == 1u); if (sub >= 3u) { m.tint = tint * 0.6; m.age = 0.6; m.ext.z = 0.0; m.rust = select(0.05, 0.25, sub == 3u); break; } m.tint = max(tint, vec3f(0.6)); m.age = 0.4; m.ext.z = -0.05; if (sub == 2u) { m.oil = 0.8; } }
    case 15u: {
      let c = select(vec3f(0.035, 0.032, 0.03), vec3f(0.09, 0.05, 0.025), sub == 2u) * tint; fl = vec4f(c, 0.7); let d = vp - ${v3(A.firehole)};
      o.em = select(c * vec3f(1.6, 0.72, 0.22) / (0.4 + dot(d, d)) * H.b.x, vec3f(14.0, 5.0, 1.0) * H.b.x * 0.9, sub == 1u);
    }`;

//
const FAR = /* wgsl */ `
fn rlFar(id: u32, m: MatIn) -> Surf {
  var s = matBase(id, m);
  if (id == MAT_steel || id == MAT_gear || id == MAT_tyre) { s = matMetal(s, vec3f(select(0.22, 0.3, id != MAT_gear)) * m.tint, 0.8); s.rough = 0.42; }
  if (id == MAT_castIron || id == MAT_iron) { s.albedo = matCol(id, m) * select(0.7, 0.4, m.ext.z < 0.0); s.f0 = vec3f(0.05); s.rough = 0.7; }
  if (id == MAT_jacket) { s.coat = 0.7; s.coatR = 0.24; s.rough = 0.5; s.f0 = vec3f(0.015); }
  if (id == MAT_paintBlack || id == MAT_smokebox) { s.f0 = vec3f(0.025, 0.028, 0.035); s.rough = 0.5; if (id == MAT_paintBlack) { s.albedo *= 0.5; s.f0 *= 0.6; s.rough = 0.75; } }
  if (id == MAT_log && abs(m.qn.x) > 0.7) { s.albedo = ${v3(LOOK.logEnd)} * m.tint / ${n2(LOOK.endGain)}; }
  if (id < MAT_timber) { s.albedo = mix(s.albedo, vec3f(0.075, 0.071, 0.068), saturate(m.ext.z * 0.45)); }
  if (id == MAT_paint && m.ext.z < 0.0) { s.albedo *= 0.65; }
  if (id == MAT_woodPaint) { s.albedo = mix(s.albedo * vec3f(1.08, 0.88, 0.82), vec3f(0.13, 0.11, 0.09), 0.3 * (1.0 - smoothstep(0.0, 1.0, m.ext.y)) + 0.05); }
  if (id == MAT_canvas || id == MAT_sacking) { s.albedo *= 0.9; }
  s.trans = vec3f(0.0);
  return matSoot(s, saturate(m.soot) * 0.7);
}`;

const FINL = /* wgsl */ `
  if (mid == 0u && id == MAT_jacket) {
    s.coat = min(max(s.coat, 0.55) * mix(0.75, 1.25, k) * (1.0 - 0.12 * dn), 1.0); s.coatR = max(s.coatR + (1.0 - k) * 0.06 - 0.07 * k, 0.12); s.f0 *= mix(vec3f(0.85, 0.95, 1.1), vec3f(1.0), 0.60) * (1.0 - 0.3 * dn);
    s.albedo = matSat(s.albedo, 0.3) * 0.5 * mix(vec3f(0.92, 1.0, 1.15), vec3f(1.0), 0.60) * 0.75;
    // soot swept back along the barrel, and sooty runs below the domes and bands break up the even gloss
    let onB = step(abs(lp.z), 1.2) * step(${n2(L.boilerY - 1.1)}, lp.y) * step(lp.x, ${n2(-L.sbBack + 0.1)}) * step(${n2(-L.fireboxBack)}, lp.x);
    let sa = noise3(lp / vec3f(9.0, 3.0, 3.0) + 0.17); let sb = noise3(vec3f(lp.x / 4.0, lp.y / 10.0, lp.z / 4.0) + 0.53);
    let course = fract(sin((step(-5.7, lp.x) + step(-6.72, lp.x) + step(-7.48, lp.x) + step(-8.8, lp.x) + step(-10.05, lp.x) + step(-11.2, lp.x) + 1.0) * 12.9898) * 437.585);
    let down = saturate((${n2(L.boilerY + 1.0)} - lp.y) / 2.0);
    let soot = onB * smoothstep(0.46, 0.68, sa.x * 0.7 + sb.x * 0.37 + 0.12 * (course - 0.5) + 0.08 * (1.0 - down));
    let dull = onB * smoothstep(0.5, 0.75, sb.z * 0.5 + sa.w * 0.6);
    s.coat *= 1.10 * (1.0 - 0.4 * soot - 0.1 * dull); s.coatR += 0.12 * soot + 0.04 * dull + onB * 0.05 * (course - 0.5);
    s.rough += 0.2 * soot; s.f0 *= 1.0 - 0.4 * soot;
    s.albedo = mix(s.albedo * mix(1.0, 0.75 + 0.6 * course, onB), vec3f(0.016, 0.0155, 0.015), 0.6 * soot) + vec3f(0.02, 0.018, 0.016) * dull;
  } else if (mid == 3u && k > 0.0 && !geared) { // smeared grease over the motion, leaving islands of worked steel
    let g = noise3(I.m.q / vec3f(1.8, 0.22, 0.9) + f32(i.bi.x) * 0.37); let g2 = noise3(I.m.q / vec3f(0.6, 0.07, 0.5));
    let n_ = g.x + (g2.y - 0.5) * 0.22 * (1.0 - dn) + k * 0.16 - 0.06; let w_ = 0.06 + px * 2.0;
    let gr = smoothstep(0.56 - w_, 0.56 + w_, n_);
    s.f0 *= mix(vec3f(1.0, 1.02, 1.05), vec3f(0.6, 0.6, 0.6), smoothstep(0.42, 0.56, n_)); s.rough -= 0.03;
    s = matLayer(s, vec3f(0.016, 0.015, 0.015), 0.4, gr * 0.85); s.coat = mix(s.coat * 0.3, 0.8, gr); s.coatR = 0.2;
  } else if (mid == 0u || mid == 1u || mid == 2u || mid == 8u || mid == 17u) { // deep, oily black ironwork
    let met = smoothstep(0.12, 0.3, s.f0.g);
    s.albedo = mix(matSat(s.albedo, select(0.5, 1.0, sub == 4u && mid == 2u)) * select(0.6, 0.5, mid == 17u), s.albedo, met) * vec3f(0.95, 1.0, 1.1);
    if (mid == 17u) { s.f0 = mix(s.f0 * vec3f(0.55, 0.58, 0.65), s.f0 * 0.8, met); s.rough -= 0.05; s.coat = max(s.coat, 0.45 * (1.0 - met)); s.coatR = 0.26; }
    else if (mid == 1u) {
      s.f0 *= vec3f(0.75, 0.8, 0.95) * (1.0 - 0.25 * dn); s.rough -= 0.04;
      // cylinder oil and graphite on the unjacketed smokebox; soot reclaims the stack and the door
      let g = noise3(vec3f(lp.x / 2.4, (lp.y - abs(lp.z)) / 1.8, lp.z)) ;
      let runs = noise3(vec3f(lp.x / 1.0 + lp.z, lp.y / 7.0, 0.4)).x;
      let kept = select(select(1.0, 0.75, sub == 3u), select(0.6, 1.0 - 0.8 * smoothstep(4.0, 4.5, i.vp.y), sub == 2u), sub == 1u || sub == 2u) * (1.0 - 0.3 * smoothstep(0.6, 0.95, i.ln.y));
      let gr = 0.06 * kept * (0.8 + 0.4 * g.x) * (0.85 + 0.3 * runs);
      s.albedo += max(gr - 0.02, 0.0) * clamp(0.6 + s.albedo.g * 20.0, 0.6, 1.3) * vec3f(0.98, 1.0, 1.03);
    }
    else { s.coat = max(s.coat, select(select(0.8, 0.65, sub == 0u), 0.85, mid == 0u)); s.coatR = select(select(0.24, 0.2, sub != 3u), 0.2, mid == 0u); s.f0 = min(s.f0, vec3f(0.2)); }
    if (mid == 0u) { s.albedo *= 0.5; s.f0 *= 0.6; s.coat = min(s.coat, 0.4); s.rough = max(s.rough, 0.75); s.fuzz = 0.0; }
    else if (mid != 1u) { 
      let low = 1.0 - smoothstep(1.5, 2.15, i.vp.y);
      // walked-on plate of running boards, treads and pilot deck holds cinders and dust
      let walked = smoothstep(0.8, 0.95, ng.y) * smoothstep(0.75, 0.95, abs(i.vp.z)) * max(1.0 - step(0.05, abs(i.vp.y - ${n2(L.runY)})), step(${n2(-L.cyl)}, i.vp.x) * step(1.2, i.vp.y) * step(i.vp.y, ${n2(L.runY)})) * select(0.0, 1.0, mid == 2u);
      let g = noise3(vec3f(i.vp.x / 3.0, i.vp.y, i.vp.z / 1.2)).x;
      s.albedo = mix(s.albedo, s.albedo * 0.50, low);
      s.albedo = mix(s.albedo, max(vec3f(0.98, 0.99, 1.0) * 0.06 * (0.7 + 0.6 * g), s.albedo), walked);
      s.coat *= (1.0 - walked) * mix(1.0, 0.50, low); s.rough = mix(s.rough, 0.8, walked);
    }
  }`;

const SHARED = /* wgsl */ `
    case 4u: { o.id = MAT_tyre; m.oil = 0.0; m.soot = 0.0; m.wear = 0.0; m.ext = vec4f(0.0, 0.0, select(0.12, 0.4, sub == 2u), 0.0); m.tint = vec3f(0.72, 0.71, 0.7) * tint; if (sub == 1u) { m.qn = vec3f(0, 0, 1); } o.k = select(select(0.5, 0.97, sub == 1u), 0.7, sub == 2u); }
    case 5u: { o.id = MAT_brass; m.age = select(0.4, 0.8, sub == 1u); m.wear = 0.0; }
    case 16u: { o.id = MAT_copper; m.tint = max(tint, vec3f(0.6)); m.wear = 0.0; }
    case 6u: { o.id = MAT_coal; m.ext = vec4f(0.0, 0.0, 0.0, f32(code)); }
    case 11u: { fl = vec4f(vec3f(0.025) * tint, 0.6); }
    case 12u: {
      fl = vec4f(0.04, 0.04, 0.04, 0.1); let lc = saturate(length(uv.xy));
      // by day the lens shows a small warm core inside a duller reflector
      var e = select(vec3f(9.0, 6.6, 3.8) * (0.12 + 0.88 * exp(-lc * lc * 6.0)), vec3f(3.08, 2.4, 1.54), H.b.w == 1.0) * H.b.y;
      if (sub == 1u) { e = vec3f(6.0, 0.4, 0.15); } if (sub == 2u) { e = vec3f(6.0, 3.2, 0.6); } if (sub == 3u) { e = vec3f(0.6, 0.45, 0.3); }
      o.em = e * (1.0 - 0.6 * saturate(length(uv.xy)));
    }
    case 18u: { fl = vec4f(0.02, 0.0195, 0.019, 0.95); }
    case 22u: { fl = vec4f(0.02, 0.02, 0.02, 0.9); o.em = select(vec3f(10.0, 3.4, 0.6), vec3f(3.2, 0.9, 0.15), sub == 1u) * H.b.x * (0.85 + 0.15 * sin(rlTime() * 9.0 + lp.x * 3.0)); }
    default: { fl = vec4f(vec3f(0.1) * tint, 0.8); }`;
//
const takes = (G, all, k) => !G || (G.ids ? G.ids.includes(k) : !all.some((g) => g.ids?.includes(k)));
const only = (src, G, all) =>
  src
    .split(/\n(?=    (?:case|default))/)
    .filter((c) => {
      const m = /^    case ([^:]+):/.exec(c);
      return !m || m[1].split(',').some((x) => takes(G, all, parseInt(x)));
    })
    .join('\n');
//
const chain = (src, has) =>
  src
    .split(/\}\s*else (?=if \(mid == )/)
    .map((c, i, a) => c.trim() + (i < a.length - 1 ? '\n  }' : ''))
    .filter((c) =>
      /^if \(([^{]*)\{/
        .exec(c)[1]
        .match(/mid == (\d+)u/g)
        .some((x) => has(+x.slice(7, -1))),
    )
    .join('\n  else ');
const input = (loco, G) => /* wgsl */ `
fn rlIn${loco ? 'L' : 'C'}(mt: vec4u, col: vec4f, edge: f32, uv: vec4f, lp: vec3f, vp: vec3f, p: vec3f, ng: vec3f, bi: u32, H: Vh, m0: MatIn) -> RlIn {
  var o: RlIn; var m = m0; var fl = vec4f(0.0);
  let mid = mt.x; let sub = mt.y; let code = mt.z; let ln = m0.qn; let tint = col.rgb;
  let piece = fract(f32(mt.w) * 0.618 + H.a.x); let dirtV = H.a.z; let low = 1.0 - smoothstep(0.8, 2.2, vp.y);
  m.seed = fract(H.a.x + f32(mt.w) * 0.137 + f32(bi) * 0.173); m.edge = edge * 0.8; m.age = H.a.w; m.ao = col.a;
  ${loco ? LOCOW : CARW}
  m.sky = 1.0; o.id = MAT_castIron;
  switch mid {${only((loco ? LOCOC : CARC) + SHARED, loco && G?.name === 'gear' && G.ids ? { ...G, ids: [...G.ids, 2] } : G, loco ? GROUPS.loco : GROUPS.cars)}
  }
  if (fl.w > 0.0) { m.col = fl.rgb; }
  o.fl = fl.w; o.m = m; return o;
}`;

/*                                                                                */
//
let apart = false;
export const libApart = (env, dbg) => (apart = !dbg && !!heroBody(env));
const libSplice = (...a) => {
  if (apart) return libBody0(...a);
  const [, , kind, , dbg, , , G0] = a,
    out = libBody0(...a);
  if (dbg || (out.includes('fn hlMain(') && kind === 'loco')) return out;
  if (kind === 'far') return heroSplice(out, 'i.bi.y <= 1u');
  if (kind === 'cars' && (!G0 || G0.name === 'iron')) return heroSplice(out, 'i.bi.y == 1u');
  return out;
};
export const libBody = (...a) => ascFill(libBodyA(...a), apart && a[2] !== 'loco');
const libBodyA = (...a) => {
  let out = libSplice(...a);
  const m = /@fragment fn fs\(i: VO\) -> GOut \{\n(\s*\{ let hn[^\n]*\n)/.exec(out);
  if (!m) return out;
  const cut = m.index + m[0].length,
    pre = [];
  const rest = out
    .slice(cut)
    .replace(/let (\w+) = ((?:dpdx|dpdy|fwidth)(?:Fine|Coarse)?\(i\.\w+(?:\.\w+)?\));/g, (s) => {
      pre.push(s);
      return '';
    });
  return (
    out.slice(0, m.index) +
    '@diagnostic(off, derivative_uniformity) @fragment fn fs(i: VO) -> GOut {\n  ' +
    pre.join(' ') +
    '\n' +
    m[1] +
    rest
  );
};
const libBody0 = (FLAPV, interior, kind, env, dbg, code, useGear, G0) => {
  const G = G0 || null;
  if (kind === 'loco' && !dbg) {
    const hb = heroBody(env);
    if (hb) return hb;
  }
  const far = kind === 'far',
    loco = kind === 'loco',
    split = kind === 'loco' && G && useGear && /fn matRunGear\(/.test(code || ''),
    own = loco ? locoBrdf(code, split && G.name === 'gear') : '',
    rg = loco && useGear && G?.name !== 'paint' && G?.name !== 'misc' ? runGear(code) : '';
  //
  const allGear = !!rg && G?.name === 'gear' && !!G.ids;
  const has = (k) => takes(G, loco ? GROUPS.loco : GROUPS.cars, k) || (loco && !rg && G?.name === 'gear' && k === 2);
  const fin = far
    ? ''
    : loco
      ? 'let dn = smoothstep(0.008, 0.04, px);\n  ' + (allGear ? '' : chain(FINL, has))
      : chain(FINC, has);
  if ((fin.match(/\{/g) || []).length !== (fin.match(/\}/g) || []).length) throw new Error('train: unbalanced finish');
  const moving =
    (has(7) || has(14)) && !loco && !far && /fn matWoodMoving\(/.test(code || '')
      ? 'if (id >= MAT_timber && id < MAT_canvas) { matWoodMoving(H.a.x); }'
      : '';
  const sheets = !far && has(0);
  const tender = !far && !loco && (!G || G.name === 'iron');
  const HO = { far, has, G, own: !!own, lit: !!!!own },
    hook = (a, b) => (far ? '' : (loco ? a : b)(HO)),
    hero = (k) => heroHook(k, HO, loco);
  const call = (w) => `rlIn${w}(mt, i.col, i.lp.w, i.uv, i.lp.xyz, i.vp, i.wp, ng, i.bi.x - i.bi.z, H, m0)`;
  return /* wgsl */ `
const RL_CANVAS = ${v3(LOOK.canvas)}; const RL_FLAP = ${FLAPV};
const RL_HOLD = ${/fn matWoodPaint\([^]*?\n\}/.exec(code || '')?.[0].includes('ext.w') ? 'true' : 'false'};
${loco || !has(9) ? '' : interior}${env}${HELP}${hook(locoHelp, carHelp)}
${hero('help')}
${tender ? tenderSource() : ''}${loco ? LITV : ''}${litBrdf(gradeBrdf(own, rg.includes('fn rlGrade')))}${rg}${far ? FAR + input(true) + input(false) : input(loco, G)}
@fragment fn fs(i: VO) -> GOut {
  let mid = ${G?.ids?.length === 1 ? G.ids[0] + 'u' : 'i.mat.x'}; let mt = vec4u(mid, i.mat.yzw); let sub = i.mat.y; let lp = i.lp.xyz; var ng = normalize(i.n);
  let isFlap = ${!has(20) || loco ? 'false' : 'mid == 20u && sub == 3u'};
  if (isFlap && dot(ng, rlCam() - i.wp) < 0.0) { ng = -ng; }
  let H = rlV(i.bi.y); let B = bn[i.bi.x];
  let m0 = matInLocal(i.wp, ng, lp, i.ln, rlXd(B, vec3f(1, 0, 0)), rlXd(B, vec3f(0, 1, 0)));
  ${far ? `var I: RlIn; if (i.bi.y == 0u) { I = ${call('L')}; } else { I = ${call('C')}; }` : `${allGear ? 'let I = RlIn(m0, MAT_gear, vec3f(0.0), 0.0, 0.0);' : `let I = ${call(loco ? 'L' : 'C')};`}`}
  let id = I.id; let k = I.k; let px = m0.px;
  var s: Surf;${loco ? ' rlMW = mix(0.250, 1.0, 1.0 - smoothstep(0.008, 0.02, px));' : ''}
  let Rv = bn[i.bi.z]; var t = rlTransfer(H, i.vp, rlXi(Rv, ng));
  ${rg ? `let geared = ${G?.name === 'gear' && G.ids ? 'true' : 'mid == 3u || mid == 4u || (mid == 2u && sub == 3u)'};` : 'let geared = false;'} ${moving}
  ${G?.ids && !has(14) && !has(20) ? 'if (false) {}' : 'if (I.fl > 0.0) { s = surf(I.m.col, I.fl, 0.0, ng); s.ao = I.m.ao; }'} ${rg ? 'else if (geared) { s = rlGear(m0, mid, sub, i.bi.x - i.bi.z, i.col.rgb, t.vis, H.a.x' + (rg.includes('fn rlGrade') ? ', select(0.0, i.vp.y, i.bi.x == i.bi.z)' : '') + '); }' : ''} else { s = ${far ? 'rlFar' : 'matSurface'}(id, I.m); }
  s.sky = 1.0;
    if (mid == 4u && !geared) { s.f0 = matSat(s.f0, 0.3); s.albedo = matSat(s.albedo, 0.3); s = matLayer(s, vec3f(0.022, 0.021, 0.02), 0.55, k); s.rough += 0.04; s.aniso *= 0.6; }
  ${fin}
  ${hook(locoPre, carPre)}
  ${hero('pre')}
${tender ? '  if (i.bi.y == 1u) { s = lcTender(s, m0, mid, sub, i.mat.z, i.bi.x - i.bi.z, i.vp); }' : ''}
  if (!isFlap) { s.trans = vec3f(0.0); }
  ${
    !sheets
      ? ''
      : `// Flat sheets of cab and tender seen at a grazing angle: film weight and one flat normal would mirror the
  // bright sky across a whole panel. Uneven film and slight waviness break that up.
  var sheet = 0.0; let deep = select(1.0, ${loco ? '0.6' : '0.60'}, ${loco ? 'mid == 0u && sub == 2u' : 'mid == 0u'}); ${!loco ? 'let deepc = select(1.0, 0.52, mid == 0u);' : ''}
  if ((${loco ? 'mid == 0u && sub == 2u' : 'mid == 0u'}) && abs(i.ln.y) < 0.5) {
    let nv = abs(dot(ng, normalize(rlCam() - i.wp))); sheet = 1.0 - smoothstep(0.15, 0.6, nv);
    let wv = noise3(lp / vec3f(2.6, 1.8, 2.0));
    s.n = normalize(s.n + rlXd(B, vec3f(wv.x - 0.5, wv.y - 0.5, 0.0)) * 0.04);
    s.coat *= mix(1.0, 0.4, sheet) * (0.6 + 0.8 * wv.z); s.coatR = max(clamp(s.coatR, 0.28, 0.4) + 0.08 * (wv.w - 0.5) + 0.1 * sheet, 0.28);
    s.f0 *= mix(1.0, 0.6, sheet);
  }`
  }
  ${has(20) && !loco ? 'if (isFlap) { t.vis = max(t.vis, 0.55); }' : ''}
  ${loco || !(has(13) || has(17) || has(20)) ? '' : CAR_BAY}
  ${
    loco
      ? `// The baked volume is coarse beside a spoke: hold the outer faces of the wheels open.
  let wheelC = mid == 2u && sub == 3u; let tyreC = mid == 4u;
  if (wheelC || tyreC) { let vn = rlXi(Rv, ng); let held = mix(0.28, 0.48, smoothstep(0.2, 0.9, vn.z * sign(i.vp.z) + 0.4 * max(vn.y, 0.0) + 0.3 * max(vn.x, 0.0)));
    t.vis = max(t.vis, mix(t.vis, held * rlM(0.800), 0.8)); t.bent = normalize(mix(t.bent, vn, 0.6)); }`
      : ''
  }
  ${loco ? 's.shade = mix(0.55, 1.0, smoothstep(0.1, 0.6, t.vis));' : ''}
  ${
    loco && !far
      ? `// the body overhangs its running gear
  let below = (1.0 - smoothstep(1.2, 2.15, i.vp.y)) * select(select(1.0, 0.3, wheelC || i.mat.z == 25u), 0.0, mid == 3u || mid == 4u) * 0.70;
  t.vis *= 1.0 - 0.5 * below; t.bounce *= 1.0 - 0.6 * below; s.shade *= 1.0 - 0.4 * below;`
      : ''
  }
  ${hero('late')}
  let E = rlEnv(i.bi.y, i.wp, i.vp);
${
  !!own
    ? `  // Stronger key and less fill on the engine, fullest in close views.
  let rlLW = mix(0.250, 1.0, 1.0 - smoothstep(0.008, 0.02, px));
  rlLS = mix(1.0, 1.300, rlLW);
  // sky light favours faces turned up and toward the sun
  let keyd = normalize(vec3f(rlSunDir().x, 0.8, rlSunDir().z));
  let kd = 1.0 + 0.300 * rlLW * (dot(ng, keyd) * 1.4 - 0.3);
  let od = mix(1.0, mix(0.55, 1.15, smoothstep(0.15, 0.7, t.vis)), saturate(1.000 * rlLW));
  rlLA = mix(1.0, 0.600, rlLW) * max(kd, 0.2) * od;
  // the exposed front end ahead of the cylinders keeps its fill
  let nose = 1.0 - smoothstep(${n2(L.sbFront + 0.6)}, ${n2(L.cyl - 0.3)}, -i.vp.x);
  rlLA = mix(rlLA, 1.0, nose);
  rlLE = mix(mix(1.0, 0.600, rlLW) * od, 1.0, nose); rlLH = rlLW * (1.0 - nose);`
    : ''
}
  // lighting at a slight offset keeps raking sun free of acne from the coarser caster
  let gl = dot(ng, rlSunDir()); var sv = 0.0;
  if ((gl > -0.12 || isFlap) && E.sun > 0.0) { let fr_ = gl > -0.12; sv = rlSun(select(i.wp - ng * 0.06 + rlSunDir() * 0.1, i.wp + ng * ((0.03 + 0.06 * (1.0 - saturate(gl * 2.0))) * (1.0 + 2.0 * smoothstep(0.01, 0.06, px))), fr_), select(-ng, ng, fr_), E.sun); }
  let Fld = field(i.wp);
  var amb = rlLightIn(Fld, rlXd(Rv, t.bent), fieldM(Fld), E.sun, t) + E.bounce * (t.vis * saturate(0.4 + 0.55 * dot(ng, E.bdir)))${!!own ? ' * mix(1.0, 0.6, rlLW)' : ''};
  var occ = mix(0.22, 1.0, saturate(t.vis * 1.4));
  ${
    loco
      ? `if (H.dim.x > 1.0) { let rf = reflect(-normalize(rlCam() - i.wp), s.n); let dv = rlCubeDir(rlCube(H, i.vp + rlXi(Rv, ng) * H.org.w * 0.8), rlXi(Rv, rf));
    let rr = select(s.rough, min(s.rough, s.coatR), s.coat > 0.3); occ = min(1.0, 0.1 + mix(saturate(mix(dv, t.vis, rr) * 1.6 - 0.05), saturate(mix(dv, t.vis, rr) * 1.3), rr) * 0.9 + t.bounce); }`
      : ''
  }
  ${own && loco && !(split && G.name === 'gear') ? `rlEnvT = select(vec3f(1.0), select(mix(vec3f(0.78, 0.88, 1.08), vec3f(0.9), 0.60), mix(vec3f(1.4, 1.6, 1.9), vec3f(1.6, 1.6, 1.62), 0.60) * mix(0.8, 1.1, k), id == MAT_jacket), mid <= 2u || mid == 8u || mid == 17u); rlCap = select(4.0, 3.0, mid == 3u);` : ''}
  ${hook(locoLight, carLight)}
  ${hero('light')}
  ${!!own ? 'sv = mix(sv, smoothstep(0.15, 0.85, sv / max(E.sun, 1e-3)) * E.sun, rlLW);' : ''}
${loco ? '  if (wheelC || tyreC) { occ = max(occ, mix(0.22, 1.0, saturate(t.vis * 1.4))); }' : ''}
  var c = ${own ? 'rlBrdf' : 'shadeSurfOcc'}(s, i.wp, sv, amb, occ * E.gain${!sheets ? '' : ' * (1.0 - 0.45 * sheet) * deep'}) + I.em${loco ? ' * select(vec3f(1.0), vec3f(0.03, 0.016, 0.01) * (0.3 + 1.4 * noise3(i.vp * 3.0).x), mid == 22u)' : ''} + rlRim(i.wp, normalize(rlCam() - i.wp), s.n, select(s.rough, s.coatR, s.coat > 0.5), occ * s.ao${!sheets ? '' : ' * (1.0 - 0.6 * sheet)'}, Fld, E, ${loco ? (!!own ? 'mix(1.0, 0.5, rlLW) * rlGR' : '1.0') : 'select(0.0, 1.0, id < MAT_timber)'});
  ${rg.includes('fn rlGrade') ? 'c = rlGrade(c);' : ''}
  ${!sheets ? '' : loco ? 'c *= 0.4 + 0.6 * deep;' : 'c *= deepc;'}
  ${has(20) && !loco && !far ? CAR_FLAP : ''}
  ${hero('post')}
  ${G?.own && carPost(HO) ? `if (${G.own.map((k) => `mid == ${k}u`).join(' || ')}) {${carPost(HO)}}` : hook(locoPost, carPost)}${tender ? 'if (i.bi.y == 1u && mid == 2u && i.bi.x == i.bi.z && i.vp.y < 1.45) { c *= 0.7; }' : ''}
  ${dbg ? 'if (H.ext.x < 1.5) { c = vec3f(t.vis); } else if (H.ext.x < 2.5) { c = amb; } else { c = s.albedo + s.f0 * 0.5; }' : ''}
  return makeOut(c, i.wp, i.pp);
}`;
};
