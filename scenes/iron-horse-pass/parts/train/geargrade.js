//
//
//
import { SB } from './model/locoRig.js';
import { WHEEL } from './model/locoWheel.js';

export const GEAR_GRADE = true;

//
//
const MEMBERS = [
  [SB.cpl[0], 0.95, 1.0, 0.0],
  [SB.cpl[1], 0.78, 1.6, 0.15],
  [SB.cpl[2], 1.0, 0.8, -0.05],
  [SB.main, 1.05, 1.2, 0.0],
  [SB.xhead, 0.85, 1.0, 0.15],
  [SB.ecc, 0.68, 1.2, 0.1],
  [SB.link, 0.62, 1.0, 0.1],
  [SB.die, 0.9, 1.0, 0.0],
  [SB.radius, 0.74, 1.0, 0.0],
  [SB.lever, 0.64, 1.3, 0.1],
  [SB.union, 0.6, 1.3, 0.1],
  [SB.valve, 0.95, 1.0, 0.0],
  [SB.lift, 0.66, 0.9, 0.0],
  [SB.arm, 0.6, 1.0, 0.1],
];

function gearGradeSrc() {
  const P = {
    gain: 0.95,
    knee: 1.05,
    sat: 0.5,
    alb: 0.03,
    rough: 0.34,
    dif: 0.55,
    spec: 0.6,
    wheel: 0.012,
    tyre: 0.05,
  };
  const f = (v) => (+v).toFixed(3);
  const pre = `var<private> rlGG: vec2f = vec2f(1.0, 0.0); // gain, weight
var<private> rlGK: f32 = ${f(P.knee)}; // ceiling
var<private> rlGS: f32 = 1.0; // scale on the sun lobe before the highlight limit
// soft ceiling on bright steel and less colour from the light it returns
fn rlGrade(c: vec3f) -> vec3f {
  if (rlGG.y <= 0.0) { return c; }
  let l = max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 1e-5);
  let x = l * rlGG.x; let y = rlGK * x / sqrt(rlGK * rlGK + x * x);
  return mix(c, matSat(c, ${f(P.sat)}) * (y / l), rlGG.y);
}
// Dark painted casting of a wheel centre. c0: the library's own response.
fn rlWheel(c0: Surf, m0: MatIn, d: vec4f) -> Surf {
  var c = c0; let q = m0.q; let qn = m0.qn; let r = length(q.xy); let w = abs(q.z) - d.y;
  let out_ = qn.z * sign(q.z);
  let fr = smoothstep(0.35, 0.9, out_);
  let cham = saturate(1.0 - abs(out_ - 0.7) * 3.0);
  let rr = r / d.z;
  let pin = vec2f(cos(d.w), sin(d.w)) * d.x;
  let nz = noise3(vec3f(q.xy * 0.9 + m0.seed * 3.0, 0.4)).x - 0.5;
  // oil flung outward from the crank pin and the hub
  let dp = length(q.xy - pin) + nz * 0.12;
  var oil = (1.0 - smoothstep(0.12, 0.24 * d.z / 0.75 + 0.04, r + nz * 0.1)) * 0.8;
  if (d.x > 0.0) { oil = max(oil, 1.0 - smoothstep(0.16, 0.34, dp)); }
  // a little brake dust toward the rim
  let dust = smoothstep(0.45, 0.9, rr + nz * 0.2) * (1.0 - oil);
  c.albedo = mix(vec3f(${f(P.wheel)}, ${f(P.wheel)}, ${f(P.wheel * 1.05)}), vec3f(0.028, 0.027, 0.026), dust * 0.7);
  c.albedo = mix(c.albedo, vec3f(0.012, 0.0115, 0.011), oil * 0.8);
  c.f0 = vec3f(0.035);
  c.rough = mix(mix(0.38, 0.5, dust), 0.28, oil);
  c.coat = (mix(0.25, 0.9, oil) * mix(0.3, 1.0, fr)) + 0.4 * cham; c.coatR = mix(0.26, 0.16, oil);
  // shade gathers down the flanks of the spokes
  let deep = saturate((${f(WHEEL.face)} - w) / 0.11) * (1.0 - fr);
  c.albedo *= mix(0.45, 1.0, fr) + 0.5 * cham;
  c.ao = mix(1.0 - 0.55 * deep, 1.0, fr);
  // near-black paint; flanks of the spokes fall away
  c.albedo *= rlM(0.750) * mix(rlM(0.500), 1.0, max(fr, cham * 0.6)); c.ao *= mix(rlM(0.500), 1.0, fr);
   rlGE = rlM(0.700) * mix(rlM(0.500), 1.0, fr); rlGR = 0.4; rlGP = rlM(0.700);
  return c;
}
`;
  const body = `  if (mid == 4u) {
    // neutral worked steel on the tyre face, with a brighter rubbed edge at the tread
    if (sub == 1u) {
      let out_ = qn.z * sign(q.z);
      let ew = 0.022; let e = max(ew, m.px);
      let edge = saturate((rad - (d.z - 0.004 - e)) / m.px + 0.5) * mix(1.0, ew / e, 0.5) * step(0.5, out_);
      let nz = noise3(vec3f(q.xy * 0.8 + m.seed, 0.7)).y;
      s.albedo = mix(vec3f(${f(P.tyre)}) * (0.85 + 0.3 * nz) * rlM(0.600), vec3f(0.09), edge);
      s.f0 = mix(vec3f(0.16) * rlM(0.600), vec3f(0.45), edge); rlGE = mix(1.0, 1.000, edge); s.rough = mix(0.5, 0.36, edge); s.aniso = 0.0;
      if (out_ < 0.5) { s.albedo *= 0.5; s.f0 *= 0.5; }
    } else {
      let w = abs(q.z) - d.y;
      let worn2 = select(1.0 - smoothstep(0.02, 0.06, w), 0.6, sub == 2u);
      s.albedo = mix(vec3f(0.03), vec3f(0.06), worn2); s.f0 = mix(vec3f(0.1), vec3f(0.4), worn2); s.rough = mix(0.5, 0.34, worn2); rlGE = mix(1.0, 1.000, worn2);
    }
    s.ao = max(s.ao, 0.85);
    rlGG = vec2f(1.0, 1.0); rlGS = 0.6;
    return s;
  }
  if (hy < 2.2) {
    let rl = (bi + 140u - RL_SIDE0) % 14u; let moving = k == 1u || k == 2u;
    var g = select(${f(P.gain)}, ${f(P.gain * 1.15)}, !moving);
    if (moving) {
      var M = vec3f(1.0, 1.0, 0.0);
      switch rl { ${MEMBERS.map(([i, a, b, c]) => `case ${i}u: { M = vec3f(${f(a)}, ${f(b)}, ${f(c)}); }`).join(' ')} default: {} }
      g *= M.x;
      let u = m.q.xy; let zz = abs(m.q.z) - d.y;
      // long, fine lanes drawn along the member
      let lane = (noise3(vec3f(u.x / 5.0, (u.y + zz) / 0.22, m.seed * 7.0)).y - 0.5) * 1.8 * 1.000;
      let fine = 1.000 * (noise3(vec3f(u.x / 3.0, (u.y + zz) / 0.09, m.seed * 3.0)).x - 0.5) * (1.0 - smoothstep(0.003, 0.01, m.px));
      let cham = saturate(1.0 - abs(abs(qn.z) - 0.7) * 3.5);
      let edge = max(cham, saturate(m0.edge));
      if (kind == 2u) {
        // sliding faces stay polished
        s.f0 = vec3f(0.5) * (1.0 + fine * 0.2); s.albedo = vec3f(0.04); s.rough = max(0.26, min(0.16 + m.px * 3.0, 0.36)); s.aniso = 0.6; s.tang = m.ax; s.coat = 0.0; g *= 0.75; rlGK = 0.8;
      } else {
        let big = d.z > 0.0;
        var hd = d.w; var span = d.x;
        if (rl == ${SB.main}u) { hd = mix(0.135, 0.096, saturate(u.x / d.x)); } else if (big) { hd = 0.092; } else { hd = max(d.w, 0.03) * 1.3; }
        let yy = u.y / hd;
        var dp = length(u);
        if (k == 1u && span > 0.0) { dp = min(dp, length(u - vec2f(span, 0.0))); }
        var oil = 0.0; var pol = 0.0;
        if (k == 1u && span > 0.3) {
          // grease creeps out of each eye along the shank, furthest along the lower edge
          let reach = select(0.3, 0.7, big) * M.y * (1.0 + 0.45 * saturate(-yy) + lane * 0.9) * select(1.0, select(0.8, 1.7, u.x < span * 0.5), rl == ${SB.main}u);
          oil = 1.0 - smoothstep(reach * 0.5, reach * 1.2, dp);
          // a film of oil drawn along the lower flange
          oil = max(oil, 0.55 * saturate(0.3 - yy + lane * 1.2));
          pol = smoothstep(0.55, 0.95, abs(yy)) * (1.0 - oil);
          if (sub == 5u) {
            // the flute holds grease in its lower half
            oil = max(oil, 0.6 + 0.4 * (1.0 - smoothstep(-0.4, 0.4, yy + lane * 0.5))); pol = 0.0;
          } else if (big) { pol = max(pol, 0.5 * smoothstep(0.1, 0.5, lane) * (1.0 - oil)); }
          // crown across the face so that it catches a gradient
          s.n = normalize(m0.n + m.ay * clamp(yy, -1.0, 1.0) * 0.2 * face + m.ax * lane * 0.06);
        } else {
          // crosshead, link and lever: grease about the pivots
          oil = 0.9 * (1.0 - smoothstep(0.1, 0.28 * M.y, dp + lane * 0.12));
          if (rl == ${SB.xhead}u) { oil = max(max(oil, 0.85 * smoothstep(${f(0.08)}, ${f(0.14)}, abs(u.y) + lane * 0.05)), 0.6 * smoothstep(0.05, 0.25, -u.x + lane * 0.1)); }
          if (rl == ${SB.lever}u) { oil = max(oil, 0.3 * saturate(-u.x / max(span, 0.3))); }
          pol = 0.5 * saturate(lane) * (1.0 - oil); oil = max(oil, 0.25);
          s.n = normalize(m0.n + m.ay * lane * 0.06);
        }
        if (sub == 1u) { oil = max(oil, 0.6); }
        if (sub == 3u && big) { oil = max(oil, 0.7); }
        oil = saturate(oil + M.z) * 1.000;
        pol = saturate(max(pol, edge * 0.9)) * (1.0 - 0.7 * oil);
        let base = select(0.17, 0.2, big);
        s.f0 = mix(mix(vec3f(base), vec3f(0.36), pol) * (1.0 + fine * 0.25 + lane * 0.2), vec3f(0.06, 0.059, 0.058), oil * 0.9);
        s.albedo = mix(vec3f(${f(P.alb)}) * (0.8 + 0.5 * pol), vec3f(0.01), oil * 0.9);
        s.rough = max(mix(mix(0.38, 0.3, pol), 0.32, oil) + fine * 0.06, min(0.16 + m.px * 3.0, 0.4));
        s.aniso = select(0.0, 0.5, big && sub != 3u && sub != 1u); s.tang = m.ax;
        s.coat = mix(0.25, 0.7, oil); s.coatR = 0.16;
        s.ao = select(1.0, 0.6, sub == 5u);
        g *= mix(1.0, 1.3, edge) * mix(1.0, 0.5, oil); rlGK = mix(0.28, 0.42, max(pol, edge));
      }
      // oil film on chamfers and sliding faces keeps a small sharp glint above the broad lobe
      let film = saturate(select(max(cham, saturate(m0.edge)), 0.7, kind == 2u) * 0.800);
      s.f0 = mix(s.f0, vec3f(0.45), film); s.rough = mix(s.rough, max(0.22, min(0.16 + m.px * 4.0, 0.32)), film);
      let near = 1.0 - smoothstep(0.008, 0.02, m.px);
      rlGG = vec2f(g * mix(1.0, 1.200, near), 1.0); rlGK = mix(rlGK * mix(1.0, 1.100, near), 1.2, film); rlGS = select(${f(P.spec)}, 1.0, kind == 2u); rlGE = mix(1.0, 1.500, near) * (1.0 + 0.5 * film);
      return s;
    }
    s.albedo *= mix(1.0, ${f(P.dif)}, select(work, 0.3, kind == 2u));
    // the return crank and pin caps sit in grease
    if (k == 3u) { let wet = select(0.5, 0.85, sub == 3u); s.f0 *= 1.0 - 0.75 * wet; s.albedo *= 1.0 - 0.85 * wet; g *= 1.0 - 0.55 * wet; s.coat = 0.6; s.coatR = 0.15; }
    if (k == 0u && kind == 2u) { g *= 0.7; rlGK = 0.8; }
    if (k == 3u) { rlGK = 0.3; }
    if (kind != 2u) { s.rough = max(s.rough, ${f(P.rough)}); g *= mix(1.0, 1.2, (1.0 - face) * work); }
    let w = 1.0 - smoothstep(1.9, 2.2, hy) * select(0.0, 1.0, k == 0u);
    rlGG = vec2f(g, w); rlGS = mix(1.0, select(${f(P.spec)}, 1.0, kind == 2u), w);
  }
  return s;
}`;
  return { pre, body };
}

export function gradeGear(src, side0) {
  if (!GEAR_GRADE || !src) return src;
  const { pre, body } = gearGradeSrc();
  return (
    pre +
    src
      .replace('vis: f32, seed: f32) -> Surf {', 'vis: f32, seed: f32, hy: f32) -> Surf {')
      .replace(
        /if \(mid == 2u\) \{ m\.col[^]*?return c; \}/,
        'if (mid == 2u) { return rlWheel(surf(vec3f(0.02), 0.45, 0.0, m.n), m0, select(d, vec4f(0.0, d.y, max(length(q.xy), 0.5), 0.0), k != 3u)); }',
      )
      .replace(/return s;\s*}$/, () => body.replace('RL_SIDE0', side0 + 'u'))
  );
}
export const gradeBrdf = (b, on) =>
  on ? b.replace('env *= rlEnvT; cenv *= rlEnvT;', 'env *= rlEnvT; cenv *= rlEnvT; spec *= rlGS;') : b;
