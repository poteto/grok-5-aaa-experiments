import { wrap } from '../bkit.js';

const HELP = /* wgsl */ `
struct SrfPaveA {
  k: f32, h: vec3f, h2: vec3f, e: vec2f, l: vec2f, sz: vec2f, cut: vec2f, wear: f32, age: f32, wing: f32, fw: vec2f, fp: f32
};
var<private> srfPaveA: SrfPaveA;
fn srfPaveAKnob(i: i32) -> f32 { return max(1.0 + srfPaveAD(i), 0.0); }
fn srfPaveARead(si: SurfaceIn) -> f32 {
  let raw = vec4f(si.uv, gVary.yw);
  let cut4 = step(vec4f(6.0), raw); let d = raw - cut4 * 8.0;
  let fp = max(length(dpdx(si.wp.xz)), length(dpdy(si.wp.xz))); let fw = fwidth(d.xz);
  var o: SrfPaveA;
  o.k = select(0.0, min(srfPaveAK(), 1.5), gVary.x < -3.5 && fp > 0.0 && srfPaveAK() > 0.0);
  if (o.k > 0.0) {
    let id = floor(-gVary.x - 4.0);
    o.age = saturate((-gVary.x - 4.1 - id) / 0.8); o.wing = step(999.5, id);
    o.h = hash33(vec3f(id * 0.731, id * 1.37 + 3.0, 5.0)); o.h2 = hash33(vec3f(id * 1.91 + 11.0, 7.0, id * 0.37));
    o.sz = max(d.xz + d.yw, vec2f(0.05)); o.l = d.xz; o.e = max(min(d.xz, d.yw), vec2f(0.0));
    o.cut = select(cut4.xz, cut4.yw, d.yw < d.xz); o.wear = saturate(-gVary.z - 1.0); o.fp = fp;
    o.fw = clamp(fw, vec2f(0.0008), vec2f(max(fp * 1.2, 0.0008)));
  }
  srfPaveA = o; return o.k;
}
`;

const POST = /* wgsl */ `
  let pa = srfPaveA;
  if (pa.k > 0.0) {
    let k = pa.k; let k1 = min(k, 1.0); let pool = s.model.y; let dry = 1.0 - pool;
    let far = 1.0 - smoothstep(0.04, 0.14, pa.fp); let mid = 1.0 - smoothstep(0.012, 0.05, pa.fp);
    let nA = tnoise4(si.wp.xz * 0.9 + 0.31) - 0.5; let nB = tnoise4(si.wp.xz * 3.7 + pa.h.xy) - 0.5; let nC = (tnoise4(si.wp.xz * 11.0 + 0.7) - 0.5) * mid;
    let e = min(pa.e.x, pa.e.y); let isCut = select(pa.cut.x, pa.cut.y, pa.e.y < pa.e.x);
    let cv = k * srfPaveAKnob(0) * far * (1.0 - 0.35 * pool);
    var c = s.albedo * (1.0 + (pa.h.x - 0.5) * (0.26 + 0.06 * pa.wing) * cv) * (1.0 + vec3f(0.05, 0.0, -0.06) * (pa.h.y - 0.5) * cv);
    let along = select(pa.l, pa.l.yx, pa.sz.y > pa.sz.x); let u = pa.l / pa.sz - 0.5;
    let bed = tnoise4(along * vec2f(0.5, 1.3) + pa.h2.xy * 7.0) - 0.5;
    let blot = smoothstep(-0.02, 0.1, bed.y + nB.w * 0.5 + nC.x * 0.25) - 0.35;
    c *= 1.0 + (bed.x * 0.3 + dot(u, pa.h2.xy - 0.5) * 0.25 - blot * 0.12 * (0.4 + pa.age)) * k1 * far * (1.0 - 0.4 * pool);
    let q = (u + (pa.h.yz - 0.5) * 0.3) * 2.0;
    let pol = saturate(pa.wear * 1.3) * smoothstep(-0.1, 0.6, saturate(1.0 - dot(q, q) * 0.8) * 0.7 + nA.x * 1.2) * k1 * srfPaveAKnob(5);
    c = mix(c, mix(c, vec3f(luma(c)), 0.06) * 1.1, pol * dry);
    let marg = 1.0 - smoothstep(0.1, 0.9, srfFloor(si.wp.xz).b);
    let gate = smoothstep(-0.12, 0.12, nA.z + (pa.age - 0.5) * 0.15 - 0.15 * pa.wing);
    let reach = (0.005 + 0.08 * marg + 0.04 * (1.0 - pa.wear)) * gate * (0.5 + pa.h.z) * srfPaveAKnob(2);
    let sw = 0.005 + pa.fp;
    let soil = smoothstep(-sw, sw * 2.0, reach - e + (nA.y * 0.08 + nB.x * 0.05 + nC.y * 0.02) * (0.3 + reach * 8.0)) * gate * (1.0 - 0.7 * isCut) * (1.0 - 0.6 * pa.wear) * k1 * dry * far;
    c *= mix(vec3f(1.0), vec3f(0.74, 0.73, 0.68), soil * 0.7);
    c *= 1.0 + (pa.h2.z - 0.5) * 0.14 * saturate(max(s.model.x * 1.5, si.extra.z * 2.0)) * k1 * dry;
    let jw = mix(vec2f(0.0026 + 0.0024 * pa.age - 0.0004 * pa.wing), vec2f(0.003), pa.cut) * (0.6 + 0.9 * saturate(nB.z * 2.5 + 0.5)) * srfPaveAKnob(1);
    let hw = pa.fw * 0.6; let jb = saturate((min(pa.e + hw, jw) - max(pa.e - hw, -jw)) / (2.0 * hw));
    let js = mix(mix(0.35 + 0.3 * pa.wing, 1.0, smoothstep(-0.1, 0.15, nA.w + nB.y * 0.8)), 0.6 + 0.4 * smoothstep(-0.15, 0.1, nB.y), isCut);
    let joint = max(jb.x, jb.y) * js * k1 * (1.0 - smoothstep(0.06, 0.16, pa.fp));
    s.albedo = c * (1.0 - mix(0.37, 0.45, isCut) * joint * (1.0 - 0.3 * pool)) * (1.0 + (0.11 + srfPaveAD(4) * 0.1) * k1);
    let g = ((pa.h2.xy - 0.5) * 0.035 + si.n.xz * 0.8) * k * srfPaveAKnob(3) * smoothstep(0.3, 0.75, si.n.y) * dry * far;
    s.n = norm_safe(mix(s.n, si.n, saturate(0.3 * pol) * dry) + vec3f(g.x, 0.0, g.y));
    s.roughness = clamp(s.roughness + ((pa.h.y - 0.5) * 0.1 - 0.05 * pol + 0.1 * soil) * k1 * dry, min(s.roughness, 0.3), 1.0);
    let V = 1.0 - 0.35 * joint * dry; let vis = saturate(dot(si.n, F.sunDir.xyz) / sqrt(max(1.0 - V, 1e-4)));
    let rho = luma(s.albedo); let lit = clamp(dot(g, normalize(F.sunDir.xz + 1e-4)) * 0.0, -0.5, 0.5);
    let sp = ((pa.h2.x - 0.5) * 0.5 + 0.2 * pol - 0.4 * soil - 0.5 * joint) * k1 * (1.0 - 0.6 * pool);
    s.aux = vec4f(max(s.aux.x, (1.0 - vis * vis) * 0.8), s.aux.y + (V / (1.0 - rho + rho * V) - 1.0) * 0.8 + lit * 0.5, s.aux.z + sp, 2.0);
  }`;

const subs = (s, L) => L.reduce((s, [a, b]) => s.replace(a, () => b), s);

const WET = (K) => [
  [
    'let sOwn = sShape * 1.9 + (sM.a - 0.5) * 0.25 + sA.z * 0.12;',
    `let paW = saturate(${K.k}) * (1.0 - clay); let sOwn = sShape * (1.9 - 0.4 * paW) + (sM.a - 0.5) * 0.25 + sA.z * (0.12 + 0.16 * paW) + sB.y * 0.08 * paW;`,
  ],
  ['0.015 * sP;', '(0.015 + 0.03 * paW) * sP + 0.03 * paC;'],
  [
    'let sL1 = mix(sL0, sHeld + sOwn, sP);',
    `let sL1 = mix(sL0, sHeld + sOwn, sP);
  let paC = paW * (1.0 - smoothstep(-10.5, -9.0, p.y));
  let paR = (tnoise4(p * 1.3 + 0.71).xy - 0.5) * 1.6 + vec2f(sA.y, sB.z) * 0.5;
  let paE = 1.0 - smoothstep(0.05, 0.75, sM.g + paR.y * 0.5);
  let paL = select(sL1, 0.12 + (sL1 - 0.12) * 0.25, sL1 > 0.12) + (paR.x * 0.5 + fine.y * 0.3) * 0.8 - paE * 0.3 - 0.04;`,
  ],
  ['sL1, sOn);', 'mix(sL1, paL, paC), sOn);'],
];
const N0 = 'let n = normalize(vec3f(-sl.x, 1.0, -sl.y));',
  R0 = 'refl = refl / (1.0 + luma(refl) * (mix(0.03, 0.08, clay) + 0.03 * fP';

export function shadeFilm(src, K) {
  if (!src.includes('let sOwn = ') || src.includes('let paW')) return src;
  return (
    K.wgsl +
    subs(src, [
      ...WET(K),
      [
        N0,
        `let paF = saturate(srfPaveAK()) * (1.0 - clay) * max(1.0 + srfPaveAD(6), 0.0);
  let paN = tnoise4(p * 1.1 + 0.53) - 0.5;
  sl += (fract(srfFloor(p).a * vec2f(7.13, 3.71)) - 0.5) * 0.014 * paF * (1.0 - 0.6 * far) + paN.xy * 0.012 * paF;
  ${N0}`,
      ],
      [
        R0,
        `let paG = (1.0 - clay) * (1.0 - smoothstep(-10.5, -9.0, p.y)); a *= 1.0 - paG * 0.3 * (0.6 + 0.4 * smoothstep(-0.6, 0.6, fA.z)); a *= 1.0 - paF * (0.3 * smoothstep(-0.05, 0.2, paN.z + fB.y * 0.12) - 0.06); ${R0} + 0.04 * paF + 0.08 * paG`,
      ],
    ])
  );
}

export function shadePaving(m, K) {
  const A = 'let ang = rnd * 6.283;',
    E = '(1.0 - smoothstep(0.02, 0.3, M4.g + nz.x * 0.25))';
  if (!m?.wgsl?.includes(A) || !m.wgsl.includes('fn srfFloor(')) return null;
  const wgsl = subs(m.wgsl, [
    ...WET(K),
    [A, `let paK = srfPaveARead(si); ${A}`],
    ['let rp = Rm * uv * ', 'let rp = Rm * uv * mix(1.0, 0.8 + 0.5 * srfPaveA.h.z, paK) * '],
    ['wear + (a0.z - 0.5) * 0.5);', 'wear + (a0.z - 0.5) * 0.5 + paK * (srfPaveA.h2.y - 0.5) * 0.3);'],
    ['polish); por = 0.5;', 'polish); por = 0.5 + paK * (0.5 - srfPaveA.h2.z) * 0.4;'],
    [
      E,
      `mix(${E}, (0.2 + 0.5 * srfPaveA.age) * (1.0 - 0.6 * srfPaveA.wing) * (1.0 - smoothstep(0.0, 0.08, min(srfPaveA.e.x, srfPaveA.e.y) + nz.x * 0.14)), min(srfPaveA.k, 1.0))`,
    ],
  ]);
  return wrap({ ...m, wgsl }, POST, K.wgsl + HELP, 'srfPaveA');
}
