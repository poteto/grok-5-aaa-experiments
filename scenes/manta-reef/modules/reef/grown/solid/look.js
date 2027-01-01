import { K as DCORAL } from '../../cover-heads.js';
export const LAYERS = [
  { name: 'lattice', tile: 0.7, depth: 0.06, like: 7, cal: [0.6, 0.2, 0.55] },
  { name: 'pitted', tile: 0.9, depth: 0.05, like: 0, cal: [0.5, 0.2, 0.45] },
  { name: 'meander', tile: 0.48, depth: 0.045, like: 3, cal: [0.44, 0.18, 0.33] },
  { name: 'cerioid', tile: 0.3, depth: 0.035, like: 1, cal: [0.4, 0.18, 0.2] },
  { name: 'plocoid', tile: 0.3, depth: 0.035, like: 2, cal: [0.4, 0.18, 0.22] },
  { name: 'valleys', tile: 0.5, depth: 0.04, like: 3, cal: [0.42, 0.18, 0.33] },
];

export const WGSL = `
fn faceQ(r: vec3f, n: vec3f) -> vec2f {
  let w = abs(n);
  if (w.y >= w.x && w.y >= w.z) { return r.xz; }
  if (w.x >= w.z) { return r.zy + 0.37; }
  return r.xy + 0.71;
}`;

const GROOVE =
  DCORAL.on && DCORAL.cut && DCORAL.grooves > 0
    ? `
    let gR = clamp((h - 0.5) * ${(0.9 * Math.min(1.5, DCORAL.grooves)).toFixed(2)} * (1.0 + 0.6 * keepK) * lv, -0.32, 0.22);
    alb *= vec3f(1.0 + 0.7 * gR, 1.0 + gR, 1.0 + 1.2 * gR);`
    : '';
const WEAR =
  DCORAL.on && DCORAL.cut && DCORAL.wear > 0
    ? `
    {
      //
      let wq = faceQ(i.r / i.sc.x, i.q) + look.y * 3.0;
      let wt = textureSampleLevel(texA, linearRepeat, wq * 0.8, 10, clamp(log2(max(pix * 205.0, 1.0)) + 1.0, 1.5, 6.0));
      let wm = clamp((wt.w - 0.5) * 1.6 + (wt.z - 0.5) * 0.8, -1.0, 1.0) * ${Math.min(1.5, DCORAL.wear).toFixed(2)} * lv * select(1.0, 0.5, look.w > 20.5);
      alb *= vec3f(1.0 + 0.08 * wm, 1.0 + 0.13 * wm, 1.0 + 0.15 * wm);
      
    }`
    : '';

export const ALBEDO = `
if (look.x == 7.25 && tag == 1 && lay == 7) {
  //
  alb *= 1.0 + 0.12 * smoothstep(0.86, 0.98, youth) * smoothstep(0.1, 0.5, a.y) * (0.6 + 0.8 * h);
}
if (look.x == 7.25 && tag > 0 && lay != 7) {
  //
  let keepK = 0.55;
  alb *= clamp(1.0 + (h - 0.5) * 0.8 * keepK * lv, 0.75, 1.25);
  let mk = keepK * look.z * select(1.0, 0.4, lay >= 1 && lay <= 4);
  if (mk > 0.01) {
    //
    let q = faceQ(i.r / i.sc.x, i.q);
    let src = select(10, raw, lay == 0);
    let sc = select(0.9, 0.75, lay == 0);
    let t = textureSampleLevel(texA, linearRepeat, q * sc + f32(ci % 7u) * 0.13, src, clamp(log2(max(pix * 256.0 * sc, 1.0)) + 0.3, 0.0, 6.0));
    let c = (t.z - 0.5) * mk;
    alb *= clamp(1.0 + c * 2.2, 0.55, 1.45);
    alb *= mix(vec3f(1.0), vec3f(0.95, 1.0, 0.92), clamp((t.w - 0.4) * 2.0, 0.0, 1.0) * mk);
    Nb = normalize(Nb + vec3f(t.x - 0.5, 0.0, t.y - 0.5) * (2.2 * mk));
  }
  if (look.w > 19.0) {
    //
    alb *= clamp(1.0 + ((h - 0.5) * 0.4 * (1.0 - 0.5 * keepK) + broad * 0.5) * lv, 0.8, 1.18);${GROOVE}${WEAR}
  } else if (look.w > 1.0) {
    //
    if (lay >= 1 && lay <= 4) { alb *= clamp(1.0 + ((h - 0.5) * (0.8 + 0.5 * keepK) + broad * 0.6) * (0.5 + 0.5 * keepK) * lv, 0.7, 1.25); }
    //
    let q = faceQ(i.r / i.sc.x, i.q) + look.y * 3.0;
    let t = textureSampleLevel(texA, linearRepeat, q * 1.7, 10, clamp(log2(max(pix * 435.0, 1.0)) + 1.0, 1.5, 6.0));
    let t2 = textureSampleLevel(texA, linearRepeat, q.yx * 4.3 + 0.3, 13, clamp(log2(max(pix * 1100.0, 1.0)) + 0.5, 0.5, 6.0));
    let m = (t.w - 0.5) * 1.6 + (t.z - 0.5) * 0.8;
    let nearH = 0.6;
    alb *= clamp(1.0 + m * 0.25 + (t2.z - 0.5) * 0.3 * nearH, 0.75, 1.25);
    Nb = normalize(mix(Nb, G, clamp(0.1 + m * 0.3, 0.0, 0.25) * nearH) + vec3f(t2.x - 0.5, 0.0, t2.y - 0.5) * 0.5 * nearH);
  }
  if (a.z > 0.02 && lay < 5) {
    //
    let front = smoothstep(0.15, 0.45, a.z) * (1.0 - dead) * step(0.3, look.y);
    alb *= 1.0 + 0.12 * front;
    let sed = select(smoothstep(0.45, 0.7, dc.w) * 0.5, 0.3 + 0.4 * smoothstep(0.4, 0.7, dc.w), tag == 5);
    let turf = mix(vec3f(0.2, 0.12, 0.075), vec3f(0.19, 0.125, 0.075), smoothstep(0.35, 0.65, dc.w)) * (0.7 + 0.6 * dc.z);
    alb = mix(alb, turf * (1.0 + 0.35 * sed * smoothstep(0.75, 0.97, N0.y)), dead);
  }
}
`;
export const LIGHT = '';
