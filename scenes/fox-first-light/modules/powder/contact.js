export const CONTACT = {
  trailSoft: 0.8,
  pitSoft: 0.0,
  hollow: 0.24,
  form: 0.45,
  legs: 0.4,
  body: 0.18,
  diffuse: 0.5,
  skirt: 0.4,
};

export const CONTACT_WGSL = /* wgsl */ `fn pwZone(p: vec2f) -> f32 { return 1.0 - smoothstep(TP.ct2.z * 0.7, max(TP.ct2.z, 0.01), distance(p, TP.ct2.xy)); }
// TP.ct2: xz of the plunge, keep radius, heading of the body
fn pwSoft(p: vec2f) -> f32 { return mix(TP.ct0.x, TP.ct0.y, pwZone(p)); }
fn pwShaft(p: vec2f) -> f32 {
  var o = 0.0;
  for (var j = 0; j < 4; j++) { let f = TP.feet[j]; let d = p - f.xy; o += f.z * exp(-dot(d, d) / 0.008); }
  let e = p - TP.body.xy; let u = TP.ct2.w; let ax = vec2f(cos(u), sin(u));
  let q = vec2f(dot(e, ax) / 0.4, dot(e, vec2f(-ax.y, ax.x)) / 0.16);
  return min(1.0, min(o, 1.0) * TP.ct1.x + TP.body.z * TP.ct1.y * exp(-dot(q, q)));
}
fn pwLight(depth: f32, wideD: f32, g: vec2f, l: vec3f, k: f32, kT: f32) -> f32 {
  // interiors lose sky with depth, and each wall keeps the broad shape of its slope
  let dk = TP.ct0.z * k * smoothstep(0.005, 0.08, depth);
  let fm = clamp(-dot(g, normalize(l.xz + vec2f(1e-4))), -1.0, 1.0) * 0.35 * TP.ct0.w * k * max(kT, 0.6 * smoothstep(0.004, 0.03, depth));
  let sk = TP.ct1.w * k * 0.5 * smoothstep(0.0, 0.04, wideD);
  let up = 0.08 * k * smoothstep(0.004, 0.02, -depth);
  return clamp(1.0 - max(dk, sk) + fm + up, 0.5, 1.4);
}
`;
export const CONTACT_EDITS = [
  [
    'wide = textureSampleLevel(fA, linearSmp, uv, 4.0).a;\n    reach = smoothstep(0.004, 0.08, wide);',
    'let pwW = textureSampleLevel(fA, linearSmp, uv, 4.0); wideD = -pwW.r; reach = smoothstep(0.004, 0.08, pwW.a); wide = mix(pwW.a, 0.2 * smoothstep(0.006, 0.035, -a.r), sat(TP.ct0.x * 1.5) * (1.0 - pwZone(p)));',
  ],
  ['var wide = 0.0;', 'var wideD = 0.0; var wide = 0.0;'],
  [
    'let dist01 = a.a;',
    'var dist01 = a.a; if (a.a > 0.0) { let z = pwZone(p); dist01 *= mix(mix(1.0, max(smoothstep(0.004, 0.022, -a.r), smoothstep(0.15, 0.6, length(b.xy)) * smoothstep(-0.004, 0.004, -a.r)), sat(TP.ct0.x * 1.5)), 1.0, z); }',
  ],
  [
    'let rl = max(lod0, lodFor(rad.y * 2.0 * TP.tune.y));',
    'let pwk = pwSoft(p);\n  let rl = max(lod0, lodFor(rad.y * 2.0 * TP.tune.y) + pwk * TP.ct1.z);',
  ],
  ['let rk = dist01 * TP.feat.w', 'let rk = (1.0 - 0.85 * pwk) * dist01 * TP.feat.w'],
  ['gS = mix(b.xy, bs.xy, 0.6); ao', 'gS = mix(b.xy, bs.xy, mix(0.6, 1.0, pwk)); ao'],
  ['* 9.0 * TP.tune2.w', '* 9.0 * (1.0 - 0.8 * pwk) * TP.tune2.w'],
  [
    'mix(diff, vec3f(cw.r), 0.35 * (1.0 - 0.7 * gVol))',
    'mix(diff, vec3f(cw.r), mix(0.35, 0.6, pwk) * (1.0 - 0.7 * gVol))',
  ],
  [
    '  let col = ',
    'if (inside && (reach > 0.0 || wideD > 0.0) && pwk > 0.0) { amb *= pwLight(-a.r, wideD, gS, l, pwk, kT); }\n  if (TP.body.z > 0.0) { let pe = p - TP.body.xy; if (dot(pe, pe) < 1.2) { amb *= 1.0 - pwShaft(p); } }\n  let col = ',
  ],
];

export function createContact(W, T, impact, keepR, tp, at, o = {}) {
  const P = { ...CONTACT, ...o },
    keys = Object.keys(CONTACT);
  let feet = null;
  try {
    if (W.physics.feet?.(0)?.[0]?.sole) feet = (t) => W.physics.feet(t);
  } catch {}
  const F = at + 12;
  return {
    params: P,
    update(t) {
      for (let i = 0; i < 8; i++) tp[at + i] = P[keys[i]];
      tp[at + 8] = impact ? impact.position[0] : 0;
      tp[at + 9] = impact ? impact.position[2] : 0;
      tp[at + 10] = impact ? keepR : 0;
      tp.fill(0, F, F + 20);
      if (!feet || !(P.legs > 0 || P.body > 0)) return;
      const L = feet(t);
      let cx = 0,
        cz = 0;
      for (let j = 0; j < 4; j++) {
        const s = L[j].sole,
          up = s[1] - T.height(s[0], s[2]);
        cx += s[0] / 4;
        cz += s[2] / 4;
        tp[F + j * 4] = s[0];
        tp[F + j * 4 + 1] = s[2];
        tp[F + j * 4 + 2] = Math.min(1, Math.max(0, 1 - (up + 0.03) / 0.12));
      }
      try {
        const e = W.fox.evaluate(t),
          c = e.com || e.root;
        if (c) {
          cx = c[0];
          cz = c[2];
          const hg = c[1] - T.height(cx, cz);
          tp[F + 16] = cx;
          tp[F + 17] = cz;
          tp[F + 18] = Math.min(1, Math.max(0, 1 - (hg - 0.25) / 0.4));
          if (e.fwd) tp[at + 11] = Math.atan2(e.fwd[2], e.fwd[0]);
        }
      } catch {}
    },
  };
}
