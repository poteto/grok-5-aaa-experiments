//
//
//
//
//
export const MORE = { sink: 0, grove: 0, hold: 0, gilt: 0, crag: 0, loco: 0, farEv: 0, relief: 0, skyEv: 0, body: 0 };
export const MORE_F = { ease: 0, mass: 0, low: 0, deep: 0 };
export const MF = Object.keys(MORE),
  MG = Object.keys(MORE_F);
export const moreDecl = (L, a, at) =>
  L.map((k, i) => `fn bm_${k}() -> f32 { return pu.${a}[${at + (i >> 2)}][${i & 3}]; }`).join('\n');

export const MORE_FOG = /*wgsl*/ `
fn bm_arch(p: vec3f) -> f32 {
  if (bm_crag() <= 0.0) { return 0.0; }
  let q = (p - vec3f(20.0, -45.0, 5.0)) / vec3f(170.0, 70.0, 90.0);
  return bm_crag() * (1.0 - smoothstep(0.6, 1.2, length(q)));
}
fn bm_head(p: vec3f, tc: vec4f) -> f32 {
  if (bm_loco() <= 0.0 || tc.w < 0.5) { return 0.0; }
  let ds = tc.x - frame.trainPos.w; let h = p.y - tc.z; let ahead = 15.0 * bm_body();
  return bm_loco() * smoothstep(-90.0, -30.0, ds) * (1.0 - smoothstep(8.0 + ahead, 35.0 + ahead, ds)) * (1.0 - smoothstep(5.0, 22.0, abs(tc.y))) * smoothstep(-40.0, -10.0, h) * (1.0 - smoothstep(8.0, 18.0, h));
}
fn bm_gain(c: vec3f, c0: vec3f, G: BG, y: f32, lit: f32, rock: f32, sat: f32) -> vec3f {
  let sh = G.s / max(bk_shade() * bk_cover(), 0.05);
  // extra light in a pool falls mostly on what the sun reaches, and carries its warmth
  let bo = G.boost * select(1.0, mix(0.35 + 0.65 * G.fill, 1.0, lit), G.boost > 0.0);
  var ev = bo - bm_sink() * sh + G.head * mix(select(0.5, 0.35, bm_body() > 0.0), 1.3, G.onTrain);
  if (G.arch > 0.0) { ev -= clamp(log2(y / 0.2), -2.5, 2.5) * G.arch * rock; }
  var o = c * exp2(clamp(ev, -3.0, 3.0)) * mix(vec3f(1.0), vec3f(1.12, 1.0, 0.82), saturate(bo + G.head));
  // fill on the train alone, strongest on the engine and in its dark ironwork
  if (bm_body() > 0.0 && G.onTrain > 0.0) {
    let w = G.onTrain * mix(0.25, 1.0, saturate(G.head / max(bm_loco(), 0.01)));
    let dk = 1.0 - smoothstep(-2.5, 0.5, log2(max(lum(o), 1e-5)));
    o *= exp2(bm_body() * w * mix(0.6, 1.0, dk)) * mix(vec3f(1.0), vec3f(0.97, 1.0, 1.05), w);
  }
  let im = 1.0 / max(max(c0.r, c0.g), 1e-4); let rg = (c0.r - c0.g) * im; let gb = (c0.g - c0.b) * im;
  let off = 1.0 - G.works; let hue = smoothstep(0.3, 0.45, c0.g * im);
  let k = bm_grove() * off * G.near * sh;
  if (k > 0.0) {
    let l2 = smoothstep(0.3, 0.55, sat) * smoothstep(-0.12, 0.05, rg) * hue;
    let wood = max(l2, 0.6 * smoothstep(-0.05, 0.15, gb) * smoothstep(0.2, 0.45, sat));
    let e = clamp(log2(y / 0.12), -2.0, 2.0);
    let warm = max(mix(vec3f(lum(o)), o, 1.0 + 0.35 * l2), vec3f(0.0)) * mix(vec3f(1.15, 1.02, 0.78), vec3f(1.3, 1.0, 0.68), l2);
    o = mix(o, warm * exp2(0.21 + 0.21 * l2 + e * 0.18 + G.fm * 0.24), saturate(k * wood));
  }
  let in1 = saturate(G.boost * 4.0) * off; let g = bm_gilt() * in1;
  if (g > 0.0) {
    let fir = smoothstep(0.0, 0.12, -rg) * smoothstep(0.1, 0.3, gb);
    let lar = smoothstep(0.45, 0.7, sat) * smoothstep(-0.04, 0.1, rg) * hue;
    o = mix(o, max(mix(vec3f(lum(o)), o, 0.8), vec3f(0.0)) * vec3f(0.9, 1.0, 1.05) * exp2(-0.25 * bm_gilt()), fir * in1);
    o = mix(o, max(mix(vec3f(lum(o)), o, 1.35), vec3f(0.0)) * vec3f(1.08, 0.98, 0.8), lar * g);
  }
  if (bm_hold() > 0.0) {
    let h = max(log2(max(lum(o), 1e-5) / 0.177), 0.0);
    o *= exp2(-bm_hold() * h * h / (h + 0.8) * G.near * (1.0 - G.onTrain));
  }
  return o;
}
// the range after the air is laid over it
fn bm_range(c: vec3f, t: f32) -> vec3f {
  let r = bm_relief(); let f = bm_farEv();
  if ((r <= 0.0 && f == 0.0) || t < 1200.0 || mdFar(t) || bd_on() <= 0.0) { return c; }
  let w = smoothstep(1200.0, 3500.0, t) * bd_on();
  let e = clamp(log2(max(lum(c), 1e-4) / 0.244), -1.5, 1.5);
  let q = c * exp2(clamp(e * r + f, -2.0, 1.5) * w);
  let warm = max(mix(vec3f(lum(q)), q, 0.6), vec3f(0.0)) * vec3f(1.08, 1.0, 0.9);
  return mix(q, warm, smoothstep(-0.2, 0.8, e) * min(r * 0.9, 1.0) * w);
}
`;

export const MORE_FIN = /*wgsl*/ `
fn bm_local(l: f32, a0: f32, v: f32) -> f32 {
  let d = l - a0;
  var ev = -clamp(d, -2.0, 2.0) * bm_ease() * exp(-d * d * 0.12);
  ev += clamp(a0 + 2.6, -2.5, 2.5) * bm_mass();
  if (bm_deep() > 0.0) { ev -= bm_deep() * (1.0 - smoothstep(-6.0, -2.5, mix(l, a0, 0.5))); }
  return ev - bm_low() * smoothstep(0.6, 1.0, v);
}
`;

//
const KNOBS = {
  0: {
    sink: 0.1,
    con: 0.3,
    sky: 0.9,
    skyG: 0.4,
    ev: 1.12,
    sun: 1.3,
    gilt: 0.8,
    grove: 0.7,
    split: 1,
    bwarm: 1.2,
    hold: 0.3,
    ease: 0.13,
    clar: 0.1,
    deep: 0.45,
  },
  4.5: { con: 0.27, sky: 0.9, skyG: 0.4, ev: 1.2 },
  7.5: {
    sun: 1.3,
    ev: 1.17,
    sky: 0.9,
    skyG: 0.4,
    gilt: 0.8,
    hold: 0.4,
    grove: 0.7,
    split: 1,
    bwarm: 1.2,
    ease: 0.14,
    clar: 0.1,
    deep: 0.4,
  },
  12.5: {
    sink: 0.1,
    con: 0.3,
    sun: 1.35,
    ev: 1.1,
    sky: 0.9,
    skyG: 0.4,
    leLo: 0.25,
    gilt: 0.8,
    hold: 0.3,
    grove: 0.65,
    split: 1,
    bwarm: 1.2,
    ease: 0.16,
    clar: 0.1,
    shape: 0.4,
    deep: 0.25,
  },
  16: {
    tilt: 0,
    sun: 1.5,
    ev: 1.54,
    cover: 0.95,
    shade: 1,
    floor: 0.32,
    clar: 0.08,
    rock: 0.55,
    rockHi: 0.5,
    ease: 0.15,
    crag: 0.15,
    gilt: 0.7,
    sink: 0.1,
    loco: 0.15,
    body: 0.35,
    grove: 0.35,
    deep: 0.1,
  },
  18.5: {
    shade: 1,
    cover: 1,
    floor: 0.34,
    sun: 1.6,
    ev: 2.08,
    leLo: 0.3,
    leHi: 0.45,
    tilt: 0,
    shape: 0.7,
    rock: 0.72,
    rockHi: 0.7,
    con: 0.28,
    clar: 0.08,
    crag: 0.25,
    mass: 0.28,
    ease: 0.1,
    hold: 1,
    gilt: 1.2,
    sink: 0.15,
    falls: 0.7,
    loco: 0.6,
  },
  22.3: {
    farEv: -0.6,
    skyEv: -0.45,
    sky: 1,
    skyG: 1,
    ev: 1.15,
    farG: 0.3,
    foot: 0.3,
    low: 0.5,
    clar: 0.1,
    toe: 0.018,
    relief: 0.9,
  },
  24.7: {
    tilt: 0,
    sun: 1.6,
    ev: 1.95,
    cover: 0.95,
    shade: 1,
    floor: 0.32,
    clar: 0.1,
    mass: 0.15,
    crag: 0.2,
    hold: 0.6,
    gilt: 1.1,
    sink: 0.15,
  },
  26.8: {
    tilt: 0,
    farEv: -0.25,
    skyEv: -0.2,
    ev: 1.1,
    sun: 1.3,
    sky: 0.9,
    gilt: 0.9,
    hold: 0.5,
    ease: 0.12,
    loco: 1.1,
    grove: 0.7,
    body: 0.65,
  },
};
//
const FOCUS = {
  0: [0.6, 0.68, 0.8],
  4.5: [0.6, 0.5, 0.9],
  7.5: [0.6, 0.65, 0.8],
  12.5: [0.6, 0.72, 0.8],
  16: [0.45, 0.6, 0.8],
  18.5: [0.52, 0.58, 0.9],
  22.3: [0.38, 0.62, 0.8],
  24.7: [0.45, 0.6, 0.8],
  26.8: [0.5, 0.68, 0.7],
};
const POOLS = {
  0: [
    [-140, -12, 35, 1, 70, 32, -22, 45],
    [-240, 20, -165, 1, 115, 125, 0, 160, 0.15, 0.3],
    [-500, 90, -270, 1, 150, 130, 0, 180, 0.1, 0.3],
    [-125, -20, -210, 0.7, 55, 65, 0, 140, 0.1, 0.6],
    [-1100, 400, -1300, 0.8, 250, 200, 0, 300],
  ],
  7.5: [
    [-105, -10, 23, 1, 60, 26, -20, 40],
    [-245, 20, -180, 1, 110, 120, 0, 160, 0.15, 0.3],
    [-140, 0, -140, 0.7, 50, 55, 0, 140, 0.1, 0.6],
    [-460, 120, -310, 1, 140, 120, 0, 180, 0.1, 0.3],
    [-950, 280, -80, 0.8, 180, 150, 0, 250],
  ],
  12.5: [
    [-85, -10, 20, 1, 70, 30, -15, 40],
    [-210, 20, -180, 1, 110, 115, 0, 160, 0.15, 0.3],
    [-410, 130, -345, 0.9, 125, 120, 0, 180, 0.1, 0.3],
    [120, -55, -480, 0.9, 200, 120, -80, 180, 0.8, 1],
    [-900, 450, -1200, 0.7, 250, 200, 0, 300],
    [-25, -20, 8, 1, 40, 30, -11, 50, 0.8],
    [220, 10, -900, 0.8, 220, 200, 0, 200, 0.6, 1],
  ],
  16: [
    [-40, -15, 10, 1, 105, 45, -12, 50],
    [-220, 10, -180, 1, 120, 140, 0, 150, 0.35],
    [-1000, 250, -650, 0.8, 200, 160, 0, 250],
    [-60, -22, 36, 0, 40, 30, -12, 25, -0.35, 0.5],
  ],
  18.5: [
    [-15, -20, 5, 1, 130, 55, -11, 55],
    [140, 15, -270, 1, 110, 190, 0, 220, 0.4],
    [-75, -12, 32, -0.15, 75, 42, -15, 50, -1.1],
    [240, 25, -95, 0.6, 60, 60, 0, 100, -0.55],
    [98, 0, -142, -0.5, 16, 22, 0, 30, -0.5],
  ],
  24.7: [
    [10, -20, -5, 1, 120, 50, -12, 60],
    [-170, 0, -200, 1, 110, 170, -30, 160, 0.4],
    [-450, 200, -500, 0.7, 150, 150, 0, 250],
    [-60, -20, -250, 1, 80, 130, 0, 150, 0.35],
  ],
  26.8: [
    [20, -20, 0, 1, 130, 55, -11, 60, 0.2],
    [130, 10, -250, 1, 110, 160, 0, 180, 0.3],
    [235, 20, -90, 0.6, 60, 60, 0, 140, -0.1],
    [-180, -30, -430, 1, 180, 150, 0, 150, 0.3],
    [480, 90, -1000, 0.8, 220, 200, 0, 250],
    [-110, -30, -230, 0, 100, 130, 0, 120, 0.8, 1],
  ],
};
const SWAP = { 4.5: { 0: [-108, -2, 24, 1, 40, 25, -22, 30] }, 22.3: { 7: [0, -10, 0, 1, 70, 40, -11, 40] } };
export function fit(K, SHOTS, KO, OVR, n) {
  for (const t in KNOBS) KO[t] = { ...KO[t], ...KNOBS[t] };
  for (const s of SHOTS) if (FOCUS[s[0]]) s.splice(4, 3, ...FOCUS[s[0]]);
  for (const t in SWAP) OVR[t] = { ...OVR[t], ...SWAP[t] };
  for (const t in POOLS) {
    OVR[t] = {};
    for (let i = 0; i < n; i++) OVR[t][i] = POOLS[t][i] || [0, 0, 0, 0, 1, 1, 0, 1];
  }
}
