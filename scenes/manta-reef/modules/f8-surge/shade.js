const BEND = `
struct GU { a: vec4f, b: vec4f, c: vec4f }; // a: gain, translucency, saturation, sway. b: time, relief, fill, debug
@group(GRP) @binding(0) var<uniform> GU_: GU;
// per rod: root xyz, length; rest axis xyz, flutter
@group(GRP) @binding(4) var<storage, read> gRods: array<vec4f>;
// per rod and joint: offset xyz and limb sway x; rotation vector xyz and limb sway z
@group(GRP) @binding(3) var<storage, read> gJoints: array<vec4f>;
var<private> gRot: vec4f; // axis and angle of the last bend, for turning normals with it
fn gTurn(v: vec3f) -> vec3f { let k = gRot.xyz; let cs = cos(gRot.w); let sn = sin(gRot.w); return v * cs + cross(k, v) * sn + k * dot(k, v) * (1.0 - cs); }
fn gBend(p: vec3f, w: f32, ph: f32, e: vec4f) -> vec3f {
  gRot = vec4f(0.0, 1.0, 0.0, 0.0);
  let id = u32(e.y * 255.0 + 0.5) + u32(e.z * 255.0 + 0.5) * 256u;
  let R0 = gRods[id * 2u]; let R1 = gRods[id * 2u + 1u];
  let f = clamp(w, 0.0, 1.0) * 8.0;
  let j = min(u32(f), 7u); let s = f - f32(j);
  let b = id * 16u + j * 2u;
  var o0 = vec4f(0.0); var r0 = vec4f(0.0);
  if (j > 0u) { o0 = gJoints[b - 2u]; r0 = gJoints[b - 1u]; }
  let O = mix(o0, gJoints[b], s); let Q = mix(r0, gJoints[b + 1u], s);
  let off = O.xyz + vec3f(O.w, 0.0, Q.w) * ph; let rv = Q.xyz;
  // the slice of crown at this height turns with the rod
  let c = R0.xyz + R1.xyz * (R0.w * clamp(w, 0.0, 1.0));
  let r = p - c;
  let ang = length(rv);
  var turn = vec3f(0.0);
  if (ang > 1e-4) { let k = rv / ang; gRot = vec4f(k, ang * GU_.a.w); let cs = cos(ang); let sn = sin(ang); turn = (r * cs + cross(k, r) * sn + k * dot(k, r) * (1.0 - cs)) - r; }
  let t = GU_.b.x;
  let q = p * 5.0 + f32(id) * 1.7;
  let fl = vec3f(sin(t * 6.0 + q.x + q.y), sin(t * 4.7 + q.z * 1.3) * 0.6, sin(t * 5.3 + q.y + q.x * 0.7)) * R1.w * w * w;
  return (off + turn + fl) * GU_.a.w;
}
`;
export const shadowWGSL = () =>
  BEND.replace(/GRP/g, '1') +
  `
@vertex fn vsShadow(@location(0) pos: vec3f, @location(1) n: vec4f, @location(4) g: vec4f, @location(5) e: vec4f) -> @builtin(position) vec4f { return shadowView.viewProj * vec4f(pos + gBend(pos, n.w, g.w, e), 1.0); }`;

export const drawWGSL = (hasFill) =>
  BEND.replace(/GRP/g, '2') +
  `
struct GIn { @location(0) pos: vec3f, @location(1) n: vec4f, @location(2) c: vec4f, @location(3) m: vec4f, @location(4) g: vec4f, @location(5) e: vec4f };
@group(2) @binding(1) var gTex: texture_2d<f32>;
@group(2) @binding(2) var gSamp: sampler;
fn gFill(p: vec3f, N: vec3f, Ng: vec3f, legacy: vec3f, sun: vec3f) -> vec3f {
  ${hasFill ? 'return fillIrradiance(p, N, Ng, legacy, sun);' : 'return legacy;'}
}
struct GOut {
  @builtin(position) clip: vec4f,
  @location(0) lit: vec3f,   // light that does not depend on caustics
  @location(1) dir: vec4f,   // direct light, w caustic share
  @location(2) rp: vec3f,
  @location(3) n: vec4f,     // w detail strength
  @location(4) @interpolate(flat) sc: f32,
};
@vertex fn vs(v: GIn) -> GOut {
  var o: GOut;
  let bend = gBend(v.pos, v.n.w, v.g.w, v.e);
  let p = v.pos + bend;
  o.clip = frame.viewProj * vec4f(p, 1.0);
  let toC = frame.camPos.xyz - p; let dist = length(toC); let V = toC / dist;
  let L = frame.sunDir.xyz;
  let mat = u32(v.m.z * 255.0 / 32.0 + 0.5);
  let thin = v.e.x;
  var N = normalize(v.n.xyz);
  var Gm = normalize(v.g.xyz + N * 0.15 + bend * 1.0);
  N = normalize(N + bend * 0.8);
  // soft coral turns its normals with the crown, so light moves over each bough as it leans
  N = normalize(gTurn(normalize(v.n.xyz))); Gm = normalize(gTurn(normalize(v.g.xyz + v.n.xyz * 0.15)));
  let body = select(0.0, clamp(v.m.w * 2.0 - 1.0, 0.0, 1.0), mat == 1u);
  if (mat == 1u || mat == 5u) { if (dot(Gm, V) < 0.0 && body < 0.05) { Gm = vec3f(-Gm.x, Gm.y, -Gm.z); } if (dot(N, V) < 0.0) { N = -N; } }
  var alb = v.c.rgb * v.c.rgb * 2.0;
  let lum = luminance(alb);
  alb = max(mix(vec3f(lum), alb, GU_.a.z), vec3f(0.0)) * GU_.a.x * 0.85;
  let ao = v.c.a; var trans = v.m.x * GU_.a.y;
  // polyp sprays carry their own share of transmission about 0.75; light passes less at a glancing angle
  if (mat == 2u) { trans *= 1.34 * mix(1.06, 0.9, 1.0 - abs(dot(Gm, V))); } let selfV = v.m.y; let fuzz = v.m.w;
  let Ns = normalize(mix(N, Gm, 0.3 + 0.4 * thin));
  let sun = sunIrradiance(p);
  let sp = p + L * (0.08 + 0.2 * thin + select(select(0.0, 0.3, mat == 5u), 0.45, mat == 1u)) + Gm * 0.05;
  let sh = 0.5 * (sunShadowTap(sp) + sunShadowTap(sp + select(vec3f(0.04, 0.03, -0.03), vec3f(0.12, 0.06, -0.1), mat == 1u)));
  let ndl = dot(Ns, L);
  let wrap = 0.1 + 0.35 * min(trans, 1.0);
  let dif = max((ndl + wrap) / (1.0 + wrap), 0.0);
  let peak = max(max(alb.r, max(alb.g, alb.b)), 1e-3);
  let hue = alb / peak;
  let amb = ambientIrradiance(p, Ns);
  let sky = 0.42 + 0.9 * clamp(Ns.y * 0.5 + 0.5, 0.0, 1.0);
  let fill = gFill(p, Ns, Gm, sun * (0.15 * clamp(ndl * 0.6 + 0.5, 0.0, 1.0) + 0.07), sun) * GU_.b.z;
  let occ = ao * (0.75 + 0.35 * ao);
  let occC = occ * mix(vec3f(1.0), 0.7 + 0.6 * hue, 0.5 * (1.0 - ao));
  let vis = mix(0.25, 1.0, selfV);
  let mdl = 1.0 + GU_.c.y * clamp(dot(Gm, normalize(vec3f(0.0, 1.0, 0.0) + L * 0.8)) - 0.45, -1.0, 0.6);
  var lit = alb * (amb * sky + fill) * occC * mdl;
  var dir = alb * sun * sh * dif * vis * mix(0.36, 1.05, occ) * mdl;
  // light carried through tissue leaves deeper in hue
  let gz = 1.0 - clamp(abs(dot(Gm, V)), 0.0, 1.0); let rim = gz * gz;
  let back = max(max((dot(Gm, L) + 0.7) / 1.7, 0.0) - max(ndl, 0.0), 0.0);
  let fwd = max(dot(-V, L), 0.0);
  let tc = mix(alb, hue * hue * peak * 0.8, 0.5) * trans;
  dir += tc * sun * sh * mix(0.4, 1.0, selfV) * (0.15 + back * 0.8 + 0.5 * fwd * fwd) * 0.8;
  lit += tc * (amb + sun * 0.12 + fill * 0.3) * (0.35 * ao * (0.5 + rim));
  // the live sun with its bearing weighted up, so that a high sun still gives a colony a lit and a shaded side
  let Ls = normalize(vec3f(L.x * 2.4, L.y * 0.7 + 0.05, L.z * 2.4));
  if (mat == 1u) {
    // A fan is lit as one curved sheet. Thick limbs stay a little deeper than the fine net between them, which
    // gathers light from both faces and passes it on, deeper in hue. Shade cast by the reef around it reaches it.
    let skyA = ambientIrradiance(p, normalize(vec3f(0.0, 1.0, 0.0) + Gm * 0.8));
    let face = 0.3 + 0.85 * clamp(dot(Gm, normalize(L + vec3f(0.0, 0.5, 0.0))) * 0.9 + 0.5, 0.0, 1.0);
    let tw = clamp(v.m.x, 0.0, 1.0);
    let shf = mix(0.38, 1.08, sh) * mix(0.55, 1.12, selfV);
    let round = 0.85 + 0.2 * clamp(dot(N, normalize(L + V * 0.5)) * 0.5 + 0.5, 0.0, 1.0);
    lit = alb * mix(vec3f(1.0), hue, 0.2) * (skyA * mix(0.86, 1.03, sh) + fill * 0.9 + sun * 0.08) * ao * mix(0.7, 1.05, ao) * round;
    dir = alb * mix(vec3f(1.0), hue, 0.2 * tw) * sun * shf * face * ao * round * (0.28 + 0.57 * tw * GU_.a.y) * (0.85 + 0.4 * fwd * fwd) * GU_.c.z;
    lit *= GU_.c.z;
    if (body > 0.05) {
      // The colony takes the host's sun as one rounded mass, with a lit side and a shaded side. The sun's
      // bearing is weighted up so that a high sun still divides the mass.
      let side = smoothstep(-0.45, 0.7, dot(Gm, Ls));
      let deep = mix(vec3f(1.0), 0.75 + 0.5 * hue, 0.35);
      lit *= mix(vec3f(1.0), mix(0.6, 1.25, side) * mix(deep, vec3f(1.0), side), body);
      dir *= mix(1.0, mix(0.45, 1.4, side) * mix(0.85, 1.05, selfV), body);
    }
  }
  if (mat == 5u) {
    let skyF = ambientIrradiance(p, normalize(vec3f(0.0, 1.0, 0.0) + Gm));
    lit = alb * (skyF * 0.8 + fill * 0.5 + sun * 0.05) * ao;
    dir = alb * mix(vec3f(1.0), hue, 0.35) * sun * mix(0.45, 1.0, sh) * (0.25 + 0.55 * clamp(dot(Gm, L) * 0.6 + 0.5, 0.0, 1.0)) * ao * mix(0.45, 1.0, selfV) * GU_.a.y * (0.85 + 0.4 * fwd * fwd);
  }
  if (mat == 0u || mat == 2u) {
    // inflated soft tissue scatters light through the whole crown, so crowns stay readable against rock
    let skyT = ambientIrradiance(p, normalize(vec3f(0.0, 1.0, 0.0) + Gm));
    let up = clamp(Gm.y * 0.6 + 0.55, 0.0, 1.0);
    lit += alb * (skyT * 0.25 + sun * 0.06) * ao * (0.3 + 0.9 * up) * min(trans, 1.2);
    dir += alb * mix(vec3f(1.0), hue, 0.3) * sun * mix(0.3, 1.0, sh) * (0.26 * up) * ao * min(trans, 1.2);
    let sideB = smoothstep(-0.5, 0.85, dot(Gm, Ls));
    lit *= mix(0.8, 1.15, sideB); dir *= mix(0.7, 1.25, sideB);
  }
  if (mat == 7u) {
    // Leather coral under its coat of polyps: light wraps far around each lobe, creases stay open and warm,
    // and the coat catches a soft sheen toward the outline.
    let Nl = normalize(mix(N, Gm, 0.35));
    let wl = max((dot(Nl, L) + 0.5) / 1.5, 0.0);
    let ol = mix(0.2, 1.05, ao);
    let vl = mix(0.38, 1.0, selfV);
    let shl = mix(0.2, 1.0, sh);
    let ml = mix(1.0, mdl, 0.85);
    let skyL = ambientIrradiance(p, normalize(vec3f(0.0, 1.0, 0.0) + Gm));
    let warm = mix(vec3f(1.0), 0.75 + 0.5 * hue, 0.6 * (1.0 - ao));
    lit = alb * (amb * sky + fill) * ol * warm * ml + alb * (skyL * 0.35 + sun * 0.07) * ol * min(trans, 1.2);
    dir = alb * sun * shl * wl * vl * mix(0.45, 1.05, ao) * ml * 0.95 + tc * sun * shl * vl * (0.15 + back * 0.6 + 0.4 * fwd * fwd) * 0.7;
    let sheen = smoothstep(0.25, 1.0, 1.0 - clamp(abs(dot(Nl, V)), 0.0, 1.0)) * ao * fuzz;
    lit += alb * sheen * (amb + skyL * 0.5) * 0.45;
    dir += alb * sheen * sun * shl * vl * 0.3;
  } else if (mat != 1u) {
    lit += alb * fuzz * rim * ao * (amb + sun * 0.1) * 0.4;
    dir += alb * fuzz * rim * ao * sun * sh * 0.15 * vis;
  }
  // growth takes on the colour of the water around it
  let wc = ambientIrradiance(p, vec3f(0.0, 1.0, 0.0)); let wh = wc / max(luminance(wc), 1e-4);
  let wk = GU_.c.x * (0.7 + 0.5 * smoothstep(3.0, 10.0, dist));
  let tintW = mix(vec3f(1.0), clamp(wh, vec3f(0.5), vec3f(1.8)), 0.3 * wk);
  lit = mix(lit, vec3f(luminance(lit)), 0.12 * wk) * tintW + wc * (0.03 * wk * ao);
  dir = mix(dir, vec3f(luminance(dir)), 0.12 * wk) * tintW;
  // Highlights roll off against the light falling here, so sunlit tips keep some colour and do not go chalky.
  {
    let lref = max(luminance(sun + wc), 1e-5); let l0 = luminance(lit + dir) / lref;
    let knee = select(0.14, 0.085, mat == 1u);
    let over = max(l0 - knee, 0.0); let l1 = min(l0, knee) + over / (1.0 + over / knee);
    let g = l1 / max(l0, 1e-5); lit *= g; dir *= g;
  }
  o.lit = lit / PI;
  o.dir = vec4f(dir / PI, 1.0 / (1.0 + 0.5 + thin + trans) * select(0.7, 0.25, mat == 1u) * (1.0 - 0.6 * smoothstep(6.0, 14.0, dist)));
  o.rp = v.pos;
  var k = 0.0; var s = 4.0;
  switch mat { case 0u: { k = 0.35; s = 3.0; } case 2u: { k = 0.8; s = 5.0; } case 3u: { k = 1.0; s = 3.0; } case 6u: { k = 1.0; s = 2.5; } case 7u: { k = 0.8; s = 2.6; } default: {} }
  o.n = vec4f(N, k * GU_.b.y * (1.0 - 0.6 * smoothstep(6.0, 13.0, dist))); o.sc = s * 0.7;
  if (GU_.b.w > 0.5) { o.lit = select(vec3f(ao), vec3f(selfV), GU_.b.w > 1.5) * 0.6; o.dir = vec4f(0.0); }
  return o;
}
@fragment fn fs(i: GOut) -> @location(0) vec4f {
  let N = normalize(i.n.xyz);
  let an = abs(N);
  // one projection, chosen by the dominant axis
  var uv = i.rp.xz; if (an.x > an.y && an.x > an.z) { uv = i.rp.zy; } else if (an.z > an.y) { uv = i.rp.xy; }
  let t = textureSample(gTex, gSamp, uv * i.sc);
  let t2 = textureSample(gTex, gSamp, uv * i.sc * 0.23 + 0.37);
  let k = i.n.w;
  let bump = (t.x - 0.5) * 0.8 + (t.y - 0.5) * 1.2 + (t2.y - 0.5) * 0.8;
  let cav = mix(1.0, 0.55 + 0.75 * t.z, k) * mix(1.0, 0.85 + 0.3 * t.w, k) * mix(1.0, 0.8 + 0.35 * t2.z, k);
  var c = causticFactor(i.rp, normalize(mix(N, frame.sunDir.xyz, 0.5))).x - 1.0;
  c = 1.0 + c * i.dir.w * 1.5 / (1.0 + abs(c));
  let col = (i.lit * (1.0 + 0.5 * bump * k) + i.dir.rgb * c * max(1.0 + 1.2 * bump * k, 0.2)) * cav;
  return vec4f(applyMedium(max(col, vec3f(0.0)), i.rp), 1.0);
}`;
