const NP = 3;
export const LAYN = 12 + 4 * (32 + 12 + 8 + 8 + 16 + 1 + 12 + 192 + 16);
export const KNOBS = {
  churn: 2.0,
  spray: 0.7,
  fine: 0,
  raft: 0,
  bright: 2.0,
  size: 1,
  spread: 1.0,
  streak: 1,
  floor: 0.3,
  skyPow: 1.0,
  form: 1.6,
  depthK: 0.4,
  mist: 1.0,
  haze: 1.0,
  mistL: 0.91,
  erode: 1.3,
  csize: 1.2,
  ssize: 1,
  rag: 1,
  ragH: 1.1,
  thin: 0.9,
  crisp: 0.65,
  grain: 1,
  debug: 0,
  mistC: 1.0,
  front: 0.4,
  lift: 0,
  ragS: 0.97,
  mscale: 1.0,
  mthr: 0.0,
  tall: 0.85,
  lump: 1.5,
  vary: 0.6,
  bounce: 0.3,
  wrapK: 0.7,
  knee: 1.3,
  kids: 1,
  res: 1,
  hide: 0.3,
  ragE: 1.2,
  contrast: 1.0,
  fan: 1.2,
  tail: 1,
  roll: 1.5,
  cav: 1,
  body: 2.4,
  drops: 1,
  ragW: 0.85,
  rise: 1,
  cbright: 1.05,
  sbright: 0.98,
  top: 1,
  foam: 1,
  fsize2: 0.9,
  fstretch: 0.8,
  fboil: 1.0,
  flife: 1.15,
  ffresh: 1.0,
  fhold: 0.75,
  fwide: 1.0,
  burst: 1.0,
  gloss: 1,
  vel: 1,
  cool: 0.8,
  peak: 1.5,
  ragL: 0.15,
  sheaf: 1,
  side: 1,
  lobes: 0.9,
  lsize: 1.2,
  shadow: 1.3,
  blur: 0.8,
  edge: 0.78,
  edgeW: 0.26,
  froth: 1,
  relief: 2.0,
  mbase: 0.45,
  mplume: 1.7,
  mrise: 1,
  msize: 1.0,
  ragB: 1,
  mclear: 1.0,
  mcap: 1.05,
  mnear: 0.45,
  ragF: 0.75,
  mspeed: 1,
  mfold: 2.0,
  msteps: 0.9,
  mwarm: 0,
  linger: 0.28,
  seam: 0.4,
  turn: 1,
  mound: 1,
  fold: 1.3,
  veil: 1,
  billow: 1.8,
  vopen: 1,
  vthin: 0.8,
  vwide: 0,
  vz: 4,
  mtau: 0.7,
  mgap: 1,
  wisp: 1,
  mveil: 1.4,
  gcut: 0.25,
  gfloor: 0.4,
  gamp: 1.7,
  gside: -0.05,
  ginner: 0.6,
  guneven: 1.0,
  ggain: 1.8,
  gdown: 0,
  ghigh: 1.15,
  gwave: 0.6,
  gseam: 0.08,
  gnear: 1.0,
  hold: 1,
  reachX: 22,
  reachZ: 30,
  follow: 1,
  soft: 1.2,
  coreK: 0.7,
  lay: 1,
  farK: 1,
  ftall: 0.88,
  fchurn: 0.95,
  fmain: 0.96,
  fwd: 0.5,
  vlow: 0.5,
  vamt: 0.6,
  pgain: 1.05,
  pcap: 0.8,
  brk: 1,
  ffold: 1.15,
  pover: 0.15,
  pmix: 0,
  solved: 1,
  auth: 1,
  wide: 1,
  fscale: 1,
  stage: 1,
  steady: 1,
  tame: 1,
  bwhite: 0.5,
  mfit: 1,
  mback: 1,
  wells: 1,
  msurge: 1,
  fbody: 1.0,
  fgrain: 1.2,
  ragC: 1.0,
  ragY: 1.1,
};
const names = Object.keys(KNOBS);
export const CHUNK = 8;
export const LINGER = 3.2;
const NL = 8;
const U = /*wgsl*/ `
struct PU { lo: vec4f, ext: vec4f, tm: vec4f, ao: vec4f, an: vec4f, vw: vec4f, blo: vec4f, bhi: vec4f, seg: array<vec4u, 8>, k: array<vec4f, ${names.length / 4}>, lim: vec4f, kd: vec4f, lay: vec4f, lay2: vec4f, lay3: vec4f, col: array<vec4f, 32>, cell: array<vec4f, 12>, wall: array<vec4f, 8>, main: array<vec4f, 8>, cmap: array<vec4f, 16>, sg0: vec4f, cell2: array<vec4f, 12>, sg: array<vec4f, 192>, rag: array<vec4f, 16> };





@group(2) @binding(0) var<uniform> pu: PU;
${names.map((k, i) => `fn K_${k}() -> f32 { return pu.k[${i >> 2}].${'xyzw'[i & 3]}; }`).join('\n')}
struct Car { p: vec4f, v: vec4f, c: vec4f, m: vec4f, n: vec4f, a: vec4f, o: vec4f, md: vec4f, ex: vec4f, sv: vec4f };


fn pHash(v0: vec3u) -> vec3f {
  var v = v0 * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3f(v >> vec3u(8u)) / 16777216.0;
}
fn pPx(z: f32) -> f32 { return 2.0 * z * frame.res.w / length(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y)); }
fn pRight() -> vec3f { return normalize(vec3f(frame.viewProj[0].x, frame.viewProj[1].x, frame.viewProj[2].x)); }
fn pUp() -> vec3f { return normalize(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y)); }
fn pHG(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * c, 1e-3), 1.5); }


fn pSky() -> f32 {
  var s = 0.0;
  for (var i = 0; i < 6; i++) { let g = vec3f(f32(1 + (i % 3) * 2) + 0.5, f32(1 + (i / 3) * 3), 1.0); s += lum(fProbe(g, 0).rgb); }
  return max(s / 6.0, 0.05);
}
fn pE(lit: f32) -> f32 { let f = max(K_floor(), 0.05); return f * pow(K_peak() / f, saturate(lit)); }

fn pY(E: f32, gain: f32) -> f32 { let e = pow(max(E, 0.02), K_contrast()); let k = K_knee(); return select(e, k + (e - k) / (1.0 + (e - k) * 1.5), e > k) * gain; }
fn pKey() -> vec3f { return normalize(pu.kd.xyz); }
fn farAt(d: f32) -> f32 { return smoothstep(pu.lay.z * K_farK(), pu.lay.w * K_farK(), d); }
fn colAt(x: f32) -> vec4f { let f = clamp((x - pu.lay.x) / max(pu.lay.y - pu.lay.x, 1.0) * 32.0 - 0.5, 0.0, 30.999); let i = u32(f); return mix(pu.col[i], pu.col[i + 1u], f - f32(i)); }
fn mainAt(x: f32) -> f32 { let f = clamp((x - pu.lay.x) / max(pu.lay.y - pu.lay.x, 1.0) * 32.0 - 0.5, 0.0, 30.999); let i = u32(f); let j = i + 1u; return mix(pu.main[i / 4u][i % 4u], pu.main[j / 4u][j % 4u], f - f32(i)); }
fn wallAt(z: f32) -> vec2f { let f = clamp((z - pu.lay2.x) / max(pu.lay2.y, 0.1), 0.0, 6.999); let i = u32(f); return mix(pu.wall[i].xy, pu.wall[i + 1u].xy, f - f32(i)); }

fn faceZ(c: vec4f, y: f32) -> f32 { let s = clamp((c.x - c.z) / max(0.4 * c.w, 4.0), 0.3, 0.6); return c.x - s * clamp(y, 0.0, c.w * 1.2); }

fn faceHit(lo: vec3f, ld: vec3f, z0: f32, off: f32, tmin: f32, tmax: f32) -> f32 {
  let iz = 1.0 / min(ld.z, -1e-3);
  var t = clamp((z0 + off - lo.z) * iz, tmin, tmax);
  for (var i = 0; i < 2; i++) { let q = lo + ld * t; t = clamp((faceZ(colAt(q.x), q.y) + off - lo.z) * iz, tmin, tmax); }
  return t;
}

fn ragK() -> f32 { return saturate(K_rag()) * saturate(K_auth()) * mix(0.25, 1.0, farAt(pu.vw.x + 40.0)); }
fn ragI(i: u32) -> vec2f { let v = pu.rag[i / 2u]; return select(v.xy, v.zw, (i & 1u) == 1u); }
fn rag2(x: f32) -> vec2f { let f = clamp((x - pu.lay.x) / max(pu.lay.y - pu.lay.x, 1.0) * 32.0 - 0.5, 0.0, 30.999); let i = u32(f); return mix(ragI(i), ragI(i + 1u), f - f32(i)); }
fn ragAt(x: f32) -> f32 { return saturate(0.5 + (rag2(x).x * 1.1 - 0.45) * K_ragC()); }
fn kpos(a: u32) -> vec3f { return pu.lo.xyz + vec3f(f32(a & 2047u) / 2047.0, f32((a >> 11u) & 1023u) / 1023.0, f32(a >> 21u) / 2047.0) * pu.ext.xyz; }


fn surge(x: f32, age: f32) -> f32 {
  let ph = (pu.tm.x - age) / pu.lo.w * 6.2832;
  let a = sin(x * 0.42 + ph * 3.0) + 0.7 * sin(x * 0.27 - ph * 4.0 + 1.3) + 0.4 * sin(x * 0.9 + ph * 5.0 + 2.1);
  return smoothstep(-1.1, 1.1, a);
}


fn moundAt(x: f32, age: f32) -> vec4f {
  let cs = 8.5;
  let xw = x + 2.2 * sin(x * 0.17 + 0.7);
  var c = floor(xw / cs); var f = xw / cs - c - 0.5;
  var h = pHash(vec3u(u32(c + 512.0), 5u, 9u));
  let un = K_guneven();
  var sz = mix(0.7 + 0.6 * h.z, 0.55 + 0.9 * h.z, un);
  let n = u32(pu.lay2.z);
  if (n > 0u && K_follow() > 0.0) {

    let ci = u32(clamp((x - pu.lay.x) / max(pu.lay.y - pu.lay.x, 1.0) * 64.0, 0.0, 63.0));
    let bi = u32(pu.cmap[ci / 4u][ci % 4u]); let C = pu.cell[bi];
    h = pHash(vec3u(bi + 77u, 5u, 9u)); h.y = C.w; h.z = fract(C.w * 7.13);
    f = clamp((x - C.x) / C.y, -1.0, 1.0) * 0.5;
    sz = mix(sz, C.z, saturate(K_follow()));
  }
  let cyc = 3.0 + floor(h.x * 3.0);
  let u = fract((pu.tm.x - age) / pu.lo.w * cyc + h.y);
  let s = sin(3.14159 * pow(u, 0.8));
  return vec4f(f * 2.0, mix(0.15, 0.0, un) + mix(0.85, 1.0, un) * s * s * (3.0 - 2.0 * s), sz, fract(h.x * 3.7 + h.z));
}

fn sgI(i: u32) -> f32 { return pu.sg[i / 4u][i % 4u]; }
fn sgAt(x: f32, ago: f32) -> f32 {
  let f = clamp((x - pu.sg0.x) / max(pu.sg0.y - pu.sg0.x, 1.0) * 16.0 - 0.5, 0.0, 14.999); let c = u32(f);
  let u = fract((pu.tm.x - ago) / pu.lo.w + 4.0) * 48.0 + 47.5; let k = u32(u) % 48u; let k2 = (k + 1u) % 48u; let a = fract(u);
  return mix(mix(sgI(c * 48u + k), sgI(c * 48u + k2), a), mix(sgI(c * 48u + 48u + k), sgI(c * 48u + 48u + k2), a), f - f32(c));
}

fn heaveOf(s: f32, amp: f32) -> vec4f {
  let hv = tanh(s * 0.65 * amp);
  let pk = smoothstep(0.5, 1.3, s) * min(amp, 1.5);
  return vec4f(max(1.0 + hv, 0.15) * (1.0 + 0.5 * pk), clamp(1.0 + 0.4 * hv, 0.75, 1.25), clamp(0.7 + 0.32 * s * amp, 0.1, 1.0) / 0.7, pk);
}
fn solvedK() -> f32 { return select(0.0, max(K_solved(), 0.0), pu.sg0.z > 0.5); }
fn authK() -> f32 { return saturate(K_auth()); }
fn flowS(e: f32) -> f32 { return clamp(pow(max(pu.sg0.w, 0.2), e * K_fscale()), 0.5, 1.6); }
fn cellI(x: f32) -> u32 { let ci = u32(clamp((x - pu.lay.x) / max(pu.lay.y - pu.lay.x, 1.0) * 64.0, 0.0, 63.0)); return u32(pu.cmap[ci / 4u][ci % 4u]); }
fn vuv(p: vec3f) -> vec3f { return (p - pu.ao.xyz) / (pu.an.xyz * pu.ao.w); }
`;
const KEYS = /*wgsl*/ `
@group(2) @binding(2) var<storage, read> KEY: array<vec2u>;
fn riseAt(b: vec3f) -> f32 { return K_rise() * mix(1.0, 0.75 + 0.35 * ragAt(b.x), ragK()) * flowS(0.3) * mix(1.0, mix(1.0, 0.8, mainAt(b.x)), farAt(distance(fWorld(b), frame.camPos.xyz)) * saturate((1.0 - K_ftall()) * 8.0)); }
var<private> riseK: f32 = 1.0;
fn pathR(src: u32, u: f32) -> vec3f { var p = pathAt(src, u); let y0 = kpos(KEY[src * u32(pu.ext.w)].x).y; p.y = y0 + (p.y - y0) * riseK; return p; }
fn pathAt(src: u32, u: f32) -> vec3f {
  let nk = u32(pu.ext.w); let x = saturate(u) * f32(nk - 1u); let j = min(u32(x), nk - 2u); let f = x - f32(j);
  let b = src * nk + j;
  let p1 = kpos(KEY[b].x); let p2 = kpos(KEY[b + 1u].x);
  let p0 = select(2.0 * p1 - p2, kpos(KEY[max(b, 1u) - 1u].x), j > 0u);
  let p3 = select(2.0 * p2 - p1, kpos(KEY[min(b + 2u, src * nk + nk - 1u)].x), j + 2u < nk);
  let m1 = (p2 - p0) * 0.5; let m2 = (p3 - p1) * 0.5; let f2 = f * f; let f3 = f2 * f;
  return (2.0 * f3 - 3.0 * f2 + 1.0) * p1 + (f3 - 2.0 * f2 + f) * m1 + (-2.0 * f3 + 3.0 * f2) * p2 + (f3 - f2) * m2;
}
`;

export const EVAL =
  U +
  KEYS +
  /*wgsl*/ `
@group(2) @binding(1) var<storage, read> HD: array<vec4u>;
@group(2) @binding(3) var<storage, read_write> OUT: array<Car>;
@group(2) @binding(4) var<storage, read_write> SLOT: array<u32>;
@group(2) @binding(5) var<storage, read_write> CNT: array<atomic<u32>>;
@group(2) @binding(6) var tO: texture_3d<f32>;
fn katt(b: u32) -> vec3f { return vec3f(f32(b & 63u), f32((b >> 6u) & 63u), f32((b >> 12u) & 63u)) / 63.0; }
fn knrm(b: u32) -> vec3f { let x = f32((b >> 18u) & 127u) / 127.0 * 2.0 - 1.0; let z = f32(b >> 25u) / 127.0 * 2.0 - 1.0; return vec3f(x, sqrt(max(1.0 - x * x - z * z, 0.05)), z); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= u32(pu.bhi.w)) { return; }
  var o: Car;
  var src = 0u; var found = false;
  for (var s = 0u; s < 8u; s++) { let g = pu.seg[s]; if (i >= g.z && i < g.z + g.y) { src = g.x + i - g.z; found = true; break; } }
  if (!found) { return; }
  let h = HD[src];
  let L = pu.lo.w; let t0 = f32(h.x & 65535u) / 65535.0 * L; let life = f32(h.x >> 16u) / 1000.0;
  var age = pu.tm.x - t0; if (age < 0.0) { age += L; }
  let kind = h.y & 15u;

  var lingers = false;
  let rank = f32(h.w >> 24u) / 255.0; let staged = kind == 1u && rank > 0.01 && K_stage() > 0.0;

  let give = select(0.0, smoothstep(0.3, 1.0, rank) * 0.4 * min(K_stage(), 1.5), staged);
  if (staged) { lingers = give > 0.05 && ((h.z >> 8u) % 2u) == 0u && K_linger() * K_mist() > 0.01; }
  else if (kind == 1u && ((h.z >> 8u) % 3u) == 0u && K_linger() * K_mist() > 0.01) {

    let b0 = kpos(KEY[src * u32(pu.ext.w)].x);
    let outer = smoothstep(0.15, 0.6, abs((b0.x - pu.lay.x) / max(pu.lay.y - pu.lay.x, 1.0) - 0.5) * 2.0);
    let light = 1.0 - smoothstep(1.05, 1.45, f32(h.y >> 24u) / 255.0 * 2.0);
    let pick = fract(f32((h.z >> 12u) & 1023u) * 0.618034);
    lingers = pick < 0.1 + 0.65 * outer + 0.3 * light && !(light < 0.05 && outer < 0.5);
  }
  let extra = select(0.0, select(0.9, pu.lim.w, lingers), kind == 1u);
  if (age >= life + extra) { return; }
  let late = age >= life + 0.9;
  let size = f32((h.y >> 16u) & 255u) / 255.0 * 4.0; let mass = f32(h.y >> 24u) / 255.0 * 2.0; let clump = f32(h.z & 255u) / 255.0;
  let aux = unpack4x8unorm(h.w);
  let nk = u32(pu.ext.w); let u = min(age / life, 1.0); let x = u * f32(nk - 1u); let j = min(u32(x), nk - 2u); let f = x - f32(j);
  let b = src * nk + j;
  let A = KEY[b]; let B = KEY[b + 1u];
  var lp = pathAt(src, u);
  let du = 0.5 / f32(nk - 1u); let ua = max(u - du, 0.0); let ub = min(u + du, 1.0);
  let vel = fDirW((pathAt(src, ub) - pathAt(src, ua)) / ((ub - ua) * life));
  let at = mix(katt(A.y), katt(B.y), f);
  var gain = K_churn(); var chunks = 6.0;
  if (kind == 1u) { gain = K_spray(); chunks = 8.0; }
  if (kind > 1u) { return; }
  let sheaf = kind == 0u && mass > 1.7;
  let well = kind == 0u && mass < 0.7;
  var wgt = at.z * select(mass, 1.3, sheaf) * gain;
  let sk = solvedK(); let au = authK(); let sm = mix(1.0, saturate(sk), au);
  var sv = vec4f(1.0, 1.0, 0.0, 0.0);
  if (well) { wgt = K_wells() * gain * au; chunks = 1.0; }
  if (kind == 0u && au < 0.5) { if (sheaf) { return; } wgt = gain * 1.2 * smoothstep(0.0, 0.3, u) * (1.0 - smoothstep(0.7, 1.0, u)); chunks = 1.0; }
  if (kind == 1u) {
    let born = kpos(KEY[src * nk].x);
    let hv = heaveOf(sgAt(born.x, age), sk);
    let old = mix(1.0, 0.55 + 0.9 * surge(born.x, age), saturate(K_turn()));
    wgt *= mix(old, mix(0.75, 1.15, saturate((hv.z - 0.15) / 1.28)), sm);

    var top = 0.5; var ty = -1e3;
    for (var q = 1u; q < nk - 1u; q++) { let y = kpos(KEY[src * nk + q].x).y; if (y > ty) { ty = y; top = f32(q) / f32(nk - 1u); } }
    sv = vec4f(select(0.5, rank, staged), top, give, mix(1.0, hv.z, sm));
    if (lingers) { wgt = max(wgt, mass * gain * 0.6); }
    wgt *= mix(1.0, mix(0.6, 1.15, ragAt(born.x)), ragK());
    if (late) { chunks = 0.0; lp = kpos(KEY[src * nk + nk / 2u].x); }
  }
  if (wgt < 0.005) { return; }
  let n = fDirW(normalize(mix(knrm(A.y), knrm(B.y), f)));
  var sp = lp;
  if (kind == 0u) { lp.y += K_lift(); sp = lp + vec3f(0.0, 0.5 + aux.x * 6.0, 0.0); }
  else { let b1 = kpos(KEY[src * nk].x); lp.y = b1.y + (lp.y - b1.y) * riseAt(b1); sp = lp; }
  if (kind == 0u && au < 0.5) { lp = kpos(KEY[src * nk].x); }
  let p = fWorld(lp);
  let cl = frame.viewProj * vec4f(p, 1.0);
  let mg = cl.w + 8.0;
  if (cl.w < -6.0 || abs(cl.x) > mg * 1.1 || abs(cl.y) > mg * 1.2) { return; }
  let l = fLight(fWorld(sp) + vec3f(0.0, 1.0, 0.0));
  let V = normalize(p - frame.camPos.xyz);

  let vl = fDirL(-V); var occ = 0.0;
  for (var s = 0; s < 8; s++) { let d = 3.0 + f32(s) * (1.2 + 0.3 * f32(s)); occ += smoothstep(0.5, 1.0, textureSampleLevel(tO, sLin, vuv(sp + vl * d), 0.0).x) * (1.2 + 0.6 * f32(s)); }
  var seen = exp(-occ * 0.8 * K_hide() * select(1.0, 0.3, late));
  if (late) { seen = min(seen, 1.0 - 0.7 * saturate(occ * 0.3) * saturate(K_mback())); }
  if (seen < 0.03) { return; }
  let vis = pow(at.x, K_skyPow());
  let kd = pu.kd.xyz;
  let mu = dot(V, frame.sunDir.xyz);
  let ph = 0.75 + 0.25 * min(pHG(mu, 0.5), 3.0);
  let skyG = pSky();
  let lvl = mix(1.0, clamp(lum(l.sky) / skyG, 0.7, 1.3), 0.25);
  var lit0 = 0.15 * (vis - 0.6) + 0.15 * (dot(n, kd) - 0.5) * K_wrapK() + (clump - 0.5) * 0.3 * K_vary() * au;
  var gainL = K_cbright();
  var addL = min(lum(l.bounce) / skyG * K_bounce() * 0.3, 0.15) + min(lum(l.sun) / skyG * (0.25 + 0.75 * at.y) * ph * 0.8, 0.6);
  if (kind == 0u) {

    let hv = normalize(kd - V);
    addL += 0.3 * K_gloss() * pow(saturate(dot(n, hv)), 12.0);
  }
  if (kind == 1u) { gainL = K_sbright(); }

  let c = vec3f(gainL * lvl, lit0, addL);
  let nc = u32(clamp(round(chunks * pu.blo.w * K_kids()), 1.0, 15.0));
  let ci = atomicAdd(&CNT[0], 1u); let si = atomicAdd(&CNT[1], nc);
  if (ci >= u32(pu.lim.x) || si + nc > u32(pu.lim.y)) { return; }
  for (var q = 0u; q < nc; q++) { SLOT[si + q] = (ci << 8u) | (q << 4u) | nc; }
  let b2 = kpos(KEY[src * nk].x);
  o.md = vec4f(0.0, 0.5, 1.0, 0.5); o.ex = vec4f(1.0, 0.5, b2.x, 0.0);
  if (kind == 0u) {

    let fk = farAt(pu.vw.x + 40.0);
    var md = moundAt(b2.x, age); var s01 = surge(b2.x, age);
    var c2 = vec4f(1.0, 1.0, 0.0, 0.0); if (pu.lay2.z > 0.5) { c2 = pu.cell2[cellI(b2.x)]; }

    let lag = 0.35 * abs(md.x) + 0.5 * aux.w;
    let ago = select(max(age - 0.5, 0.0), 0.0, au < 0.5) + lag;
    var hv = heaveOf(sgAt(b2.x, ago), sk);

    let crest = hv.w * (1.0 - smoothstep(0.35, 0.95, abs(md.x)));
    hv.x = hv.x / (1.0 + 0.5 * hv.w) * (1.0 + 0.5 * crest); hv.w = crest;

    let hs_ = 2.9 * hv.x / (1.0 + 0.08 * min(sk, 1.5));
    let y_ = (hs_ - 0.8) / 4.5;
    md.y = mix(md.y, max(y_, -0.1), sm);
    md.z = mix(c2.x, md.z, au);
    md.w = mix(0.4, md.w, au);
    s01 = mix(s01, saturate(0.5 + 0.6 * (hv.x - 1.0)), sm);
    sv = vec4f(mix(1.0, hv.y, sm) * flowS(0.4), hv.z, hv.w * sm, sm);
    let rg = ragK();
    let ra = ragAt(b2.x);
    let hj = fract(f32((h.z >> 10u) & 1023u) * 0.618034);
    let rh = mix(1.0, mix(0.6, 1.25, ra * ra * (3.0 - 2.0 * ra)) * (0.7 + 0.6 * hj) * K_ragH(), rg);
    wgt *= mix(1.0, mix(0.6, 1.25, smoothstep(0.2, 0.8, ra)) * mix(1.0, rag2(b2.x).y, 0.6) * (0.7 + 0.6 * fract(hj * 7.31)), rg * saturate(K_ragB()));
    o.md = md; o.ex = vec4f(rh * mix(1.0, K_ftall(), fk) * mix(1.0, K_fmain(), mainAt(b2.x) * fk) * flowS(0.6), s01, b2.x, saturate(K_wide()) * (0.25 + 0.75 * select(c2.z, c2.w, md.x > 0.0)));
  } else if (kind == 1u) { o.ex.x = riseAt(b2); }
  o.sv = sv;
  o.p = vec4f(p, wgt * seen);
  o.v = vec4f(vel, size);
  o.c = vec4f(c, bitcast<f32>(((((h.y >> 4u) & 4095u) | ((h.z >> 8u) << 12u)) & 0x7fffffu) | 0x3f800000u));
  o.m = vec4f(f32(kind) + select(0.0, 0.25, sheaf) + select(0.0, 0.4, well) + select(0.0, 0.25, lingers), age, u, clump);
  o.n = vec4f(n, life);
  o.a = aux;
  o.o = vec4f(fWorld(kpos(KEY[src * nk].x)), bitcast<f32>(src | 0x3f800000u));
  OUT[ci] = o;
}`;

export const ARGS =
  U +
  /*wgsl*/ `
@group(2) @binding(1) var<storage, read> CNT: array<u32>;
@group(2) @binding(2) var<storage, read_write> ARG: array<u32>;
@compute @workgroup_size(1) fn main() {
  ARG[0] = 4u; ARG[1] = min(CNT[1], u32(pu.lim.y)) * ${CHUNK}u; ARG[2] = 0u; ARG[3] = 0u;
  ARG[4] = 4u; ARG[5] = min(CNT[0], u32(pu.lim.x)) * ${NL}u; ARG[6] = 0u; ARG[7] = 0u;
}`;

const BOIL = /*wgsl*/ `



struct Clump { p0: vec3f, v0: vec3f, t: f32, T: f32, r: f32, tb: f32, id: f32, h: f32, g: f32, core: bool, sg: f32, md: vec4f };
fn clumpAt(seed: u32, k: u32, C: Car) -> Clump {
  let h = pHash(vec3u(seed, k, 77u)); let h2 = pHash(vec3u(seed, k, 78u));
  var o: Clump;
  let md = C.md;
  let mk = saturate(K_mound());
  let fk = farAt(pu.vw.x + 40.0);
  let low = C.ex.x;
  o.md = vec4f(md.xy, md.z * low, md.w);
  let brk = saturate(K_brk());
  let wd = C.ex.w; let au = authK(); let sm = C.sv.w; let rg = ragK();

  let dome = mix(mix(pow(sqrt(max(1.0 - md.x * md.x, 0.0)), 1.0 + 0.8 * brk), pow(max(1.0 - md.x * md.x * md.x * md.x, 0.0), 0.6), 0.6 * wd), 0.75, 0.8 * rg);
  let sg = mix(C.ex.y, saturate(md.y), 0.6 * mk); o.sg = sg;

  let R = mix(1.0, C.v.w, au) * K_size() * K_spread() * mix(0.9 + 0.25 * sg, 1.02, sm) * C.sv.x * mix(1.0, md.z, mk) * mix(1.0, 0.95, fk);
  let foot = mix(mix(0.25, 0.15, K_guneven()), 0.35, wd);
  let Hh = mix(mix(C.a.x * 8.0, 2.6, 0.25 * saturate(K_turn())) * mix(1.0, 0.55 + 0.95 * sg, saturate(K_turn())), max(mix(1.3 + 3.8 * md.y, 0.8 + 4.5 * md.y, K_guneven()), 0.3) * md.z * (foot + (1.0 - foot) * dome) * mix(1.0, 0.85 + 0.06 * C.a.x * 8.0, au) , mk) * K_tall() * low;
  let ox = (C.a.z - 0.5) * 2.5; let oz = C.a.w;
  let thrown = C.m.x > 0.1;
  let core = k < 3u && !thrown;
  o.core = core;

  let hc = pHash(vec3u(seed, 0u, 70u));
  o.h = max(Hh * select(select(1.3 + 0.5 * h.x, 0.75 + 0.2 * h.x, thrown), mix(select(0.55 + 0.3 * h.x, 1.0 + 0.15 * h.x + 0.25 * C.sv.z, k == 0u), 0.35 + 1.1 * h.x * h.x + 0.2 * C.sv.z, rg), core), 0.25);

  if (core && o.h > 4.0) { o.h = 4.0 + (o.h - 4.0) / (1.0 + (o.h - 4.0) * 0.35); }
  o.g = 9.81;
  let vy = sqrt(2.0 * o.g * o.h);
  o.T = min(2.0 * vy / o.g * select(1.0, 1.25, core), max(C.n.w - 0.6, 0.4));
  let an = h.y * 6.2832;
  let ow = select((0.5 + 1.3 * h2.x) * (0.6 + 0.2 * Hh) * K_sheaf(), 0.3 + 0.6 * h2.x, core);
  let head = vec2f((hc.x - 0.5) * 1.8 + ox * 1.3 + md.x * (1.2 + 0.8 * sm * sg) * mk, 1.0 + 2.2 * hc.y + 0.8 * sm * sg) * select(K_sheaf() * (0.7 + 0.2 * Hh), 1.5 + 0.6 * smoothstep(3.0, 6.0, Hh), core);
  let lv = vec3f(cos(an) * ow + head.x, vy, sin(an) * ow * 0.6 + head.y + 0.3 * oz);
  o.v0 = fDirW(lv * mix(vec3f(1.0), vec3f(1.2 * K_ragW(), 1.0, 1.2), rg));
  let d = R * select(0.5, 0.9, core) * sqrt(h2.z) * mix(select(1.0, 0.3, k == 0u), 1.5, rg);
  o.p0 = C.p.xyz + fDirW(vec3f(cos(an + 1.0) * d * 1.3, -0.2, sin(an + 1.0) * d * 0.9 + 1.0 * K_seam() + K_fwd() * fk + (md.w - 0.4) * (2.0 + 2.5 * brk) * mk) - vec3f(md.x * (1.4 + 0.8 * brk) * mk * mix(1.0, 0.35, wd) * (1.0 - rg) - md.x * (C.sv.x - 1.0) * 6.0 * sm, 0.0, 0.0));
  o.t = C.m.y - h.z * 0.12;
  o.r = R * select(0.45 + 0.2 * h2.y, mix(0.7 + 0.3 * h2.y, (0.45 + 0.7 * h2.y * h2.y) * K_ragS(), rg), core);
  o.tb = o.T * (0.25 + 0.3 * fract(h.x * 7.3 + h2.z * 3.1));
  o.id = mix(mix(hc.z, h2.x, 0.35), md.w, 0.6 * mk * (1.0 - rg));
  if (au < 0.5) {

    o.h = max(Hh, 0.25); if (o.h > 4.0) { o.h = 4.0 + (o.h - 4.0) / (1.0 + (o.h - 4.0) * 0.35); }
    o.r = R * 0.9; o.T = 1.0; o.t = 0.5; o.id = 0.5; o.tb = 0.4;
    o.p0 = C.p.xyz + fDirW(vec3f((f32(k) - 1.0) * 0.5 * R + md.x * (C.sv.x - 1.0) * 6.0, -0.2, 1.0 * K_seam() + K_fwd() * fk));
    o.v0 = fDirW(vec3f(md.x * 1.5 * sg, 0.0, 1.5 * sg));
  }
  return o;
}
fn fly(c: Clump, t: f32) -> vec3f {
  let tt = clamp(t, 0.0, c.T);
  if (K_auth() < 0.5) { return c.p0 + c.v0 * 0.5 + vec3f(0.0, c.h * 0.85, 0.0); }
  if (c.core) {

    let u = tt / c.T; let s = sin(3.14159 * pow(u, 0.75));
    return c.p0 + vec3f(c.v0.x, 0.0, c.v0.z) * c.T * (u * u * 0.5 + u * 0.5) + vec3f(0.0, c.h * s * (0.85 + 0.15 * s), 0.0);
  }
  return c.p0 + c.v0 * tt - vec3f(0.0, 0.5 * c.g * tt * tt, 0.0);
}
fn boilN(C: Car, c: Clump, dir: vec3f) -> vec3f {

  let ox = (C.a.z - 0.5) * 2.5;
  let gn = fDirW(vec3f(ox * 1.3, 0.7, 0.5 + 0.5 * C.a.w));
  let own = normalize(gn + dir * 0.6 + (c.p0 - C.p.xyz) * 0.4 + C.n.xyz * 0.3);
  let mn = fDirW(vec3f(c.md.x * 1.3, 0.9 - 0.6 * abs(c.md.x), 0.6));
  return normalize(mix(own, normalize(mn + dir * 0.4), 0.75 * saturate(K_mound()) * (1.0 - 0.8 * ragK())));
}

fn boilLit(C: Car, p: vec3f, nrm: vec3f, id: f32, s: f32) -> f32 {
  let Hh = C.a.x * 8.0 * K_tall() * mix(1.0, K_ftall() * 0.9, farAt(pu.vw.x + 40.0));
  let hrel = saturate((p.y - C.p.y) / max(Hh, 1.5));
  let lam = dot(nrm, pKey());
  return 0.6 + 0.1 * K_bwhite() + 0.15 * (C.a.y - 0.6) + K_lump() * mix(1.0, 0.85, saturate(K_bwhite())) * (0.6 * (lam - 0.5) + 0.45 * (hrel - 0.5) * K_top() * K_cav() + 0.3 * (id - 0.5) + 0.5 * (0.35 - s));
}
`;
export const FRONT =
  U +
  BOIL +
  /*wgsl*/ `
@group(2) @binding(1) var<storage, read> CAR: array<Car>;
@group(2) @binding(2) var tN: texture_3d<f32>;
struct FV { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) @interpolate(flat) v: vec4f, @location(2) @interpolate(flat) l: vec4f };
struct FOut { @location(0) c: vec4f, @builtin(frag_depth) d: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> FV {
  var o: FV; o.pos = vec4f(2.0, 2.0, 0.5, 1.0);
  let C = CAR[ii / ${NL}u]; if (C.m.x > 0.3 || C.p.w < 0.3) { return o; }
  let seed = bitcast<u32>(C.c.w); let n = ii % ${NL}u; let k = n % 4u; let j = n / 4u;
  let c = clumpAt(seed, k, C);
  let core = c.core;
  if (!core) { return o; }
  let h = pHash(vec3u(seed, n, 91u)); let h2 = pHash(vec3u(seed, n, 92u));
  let s = (f32(j) + 0.8 * h.x) / 2.0;
  let feed = select(0.25 + 0.2 * c.id, 0.3, core) * K_tail() * clamp(c.T, 0.6, 1.3);
  let t = c.t - s * feed;
  if (t < 0.0 || t > c.T) { return o; }
  let uu = t / c.T;
  let dir = normalize(h2 * 2.0 - 1.0 + vec3f(1e-3));
  var p = c.p0 + (fly(c, t) - c.p0) * (1.0 - 0.12 * s) + dir * c.r * 0.6 * vec3f(1.2, 0.7, 1.0);
  if (core && j == 1u) { p.y = mix(c.p0.y + 0.2 * c.r, p.y, 0.4); }
  let env = smoothstep(0.0, 0.15, uu) * (1.0 - smoothstep(0.85, 1.0, uu));
  let r = c.r * (0.7 + 0.5 * h.y) * K_lsize() * env * select(1.4, 1.0, core);
  if (r < 0.05) { return o; }
  let v = C.v.xyz + c.v0 - vec3f(0.0, c.g * t, 0.0);
  let vd = normalize(p - frame.camPos.xyz);

  let tp = v - vd * dot(v, vd);
  let up = pUp(); let rt = pRight();
  var a2 = vec2f(dot(tp, rt), dot(tp, up));
  let sp = length(a2);
  a2 = normalize(mix(vec2f(0.0, 1.0), a2 / max(sp, 1e-3) * select(1.0, -1.0, a2.y < 0.0), 0.6 * saturate(sp / 4.0)) + vec2f((h.z - 0.5) * 0.6, 0.0));
  let ax = rt * a2.x + up * a2.y; let sd = rt * a2.y - up * a2.x;
  let el = select(1.5 + 0.8 * h2.x, 0.9 + 0.4 * h2.x, core);
  let kk = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let cp = frame.viewProj * vec4f(p, 1.0);
  o.pos = frame.viewProj * vec4f(p + sd * kk.x * r + ax * kk.y * r * el, 1.0);
  o.q = vec4f(kk, cp.w, r);
  let dt = clamp(frameTime() - framePrevTime(), 0.0, 0.1);
  let nrm = boilN(C, c, dir);
  let E = pY(pE(boilLit(C, p, nrm, c.id, s) + C.c.y + 0.2 * (h.z - 0.5)) + C.c.z, C.c.x);
  o.v = vec4f(motion(p, p - v * 0.6 * dt * K_vel()), E, h.x * 7.0 + t * 0.05 * K_roll());
  let kd = pKey();
  o.l = vec4f(dot(sd, kd), dot(ax, kd), -dot(vd, kd), 0.0);
  return o;
}
@fragment fn fs(i: FV) -> FOut {
  let q = i.q.xy;
  let nc = vec3f(q * 0.3 + i.v.w, i.v.w * 0.37);
  let n1 = textureSampleLevel(tN, sRep, nc, 0.0);
  let au = authK();
  let r2 = dot(q, q) + au * ((n1.r - 0.5) * 1.2 + (n1.b - 0.5) * 1.0 + (n1.a - 0.5) * 0.7);
  if (r2 >= 0.8) { discard; }
  let dome = sqrt(saturate(1.0 - r2 / 0.8));
  let sh = 1.0 + K_lump() * (0.35 * dot(q + (n1.gr - 0.5) * 0.6 * au, i.l.xy) + au * (0.35 * (n1.b - 0.5) + 0.25 * (n1.r - 0.5)));
  let z = i.q.z - dome * i.q.w * 0.5;
  let d = max(400.0 - (z - pu.vw.x), 1.0);
  return FOut(vec4f(d, i.v.xy, max(i.v.z * clamp(sh, 0.6, 1.25), 0.05)), saturate(d / 600.0));
}`;

export const SPLAT =
  U +
  KEYS +
  BOIL +
  /*wgsl*/ `
@group(2) @binding(1) var<storage, read> CAR: array<Car>;
@group(2) @binding(3) var tN: texture_3d<f32>;
@group(2) @binding(4) var tF: texture_2d<f32>;
@group(2) @binding(5) var<storage, read> SLOT: array<u32>;
struct VO { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) e: vec4f, @location(3) @interpolate(flat) s: vec4f, @location(4) @interpolate(flat) b: vec4f, @location(5) @interpolate(flat) m: f32 };

struct FO { @location(0) a: vec4f, @location(1) b: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; o.pos = vec4f(2.0, 2.0, 2.0, 1.0); o.m = 0.0;
  let sl = SLOT[ii / ${CHUNK}u];
  let C = CAR[sl >> 8u];
  let ch = ((sl >> 4u) & 15u) * ${CHUNK}u + ii % ${CHUNK}u; let K = f32((sl & 15u) * ${CHUNK}u);
  let kind = u32(C.m.x + 0.5);
  riseK = C.ex.x;
  var softK = -1.0; var msh = 0.0;
  let seed = bitcast<u32>(C.c.w);
  let h = pHash(vec3u(seed, ch, 1u)); let h2 = pHash(vec3u(seed, ch, 2u));
  let jit = h + h2 - 1.0;
  let age = C.m.y; let u = C.m.z; let size = C.v.w * K_size(); let life = C.n.w;
  var vel = C.v.xyz;
  var p = C.p.xyz; var r = 0.2; var area = 0.0; var col = C.c.rgb; var stretch = 0.0; var er = 0.0; var soft = 0.3;
  var sh = 1.0; var wk = 1.0; var nrm = vec3f(0.0, 1.0, 0.0); var lumpK = 0.0; var el = 1.0; var imp = vec4f(0.0); var eoff = h.xy * 5.0 + age * 0.05;
  let vd = normalize(p - frame.camPos.xyz);
  let kd = pKey(); var lit = 0.6;
  let lod = sqrt(48.0 / K);
  let au = authK(); let tame = saturate(K_tame());
  if (kind == 0u && C.m.x > 0.3) {

    if (ch >= 6u) { return o; }
    let an = f32(ch) * 1.2566 + h.x; let ring = select(0.55 + 0.25 * u, 0.0, ch == 0u);
    let R0 = size * (0.55 + 0.6 * sqrt(u)) * C.sv.x;
    let env = smoothstep(0.0, 0.3, u) * (1.0 - smoothstep(0.55, 1.0, u));
    let out_ = fDirW(vec3f(cos(an), 0.0, sin(an)));
    p = C.p.xyz + out_ * ring * R0 + vec3f(0.0, 0.1 + C.a.x * 8.0 * env * select(0.5, 1.0, ch == 0u), 0.0);
    vel = out_ * 1.5 + C.v.xyz;
    r = R0 * select(0.5, 0.7, ch == 0u);
    area = r * r * 1.6 * env * min(C.p.w, 2.5) * 0.5 * mix(1.0, K_fchurn(), farAt(pu.vw.x + 40.0));
    er = 1.5; soft = 1.0; el = 0.55; wk = 0.5; lumpK = 0.3; softK = 0.6;
    lit = 0.7 + 0.1 * K_bwhite() + 0.2 * (h2.y - 0.5); msh = 0.3;
  } else if (kind == 0u && au < 0.5) {
    let k = ch % 3u; let j = ch / 3u;
    if (j > 1u) { return o; }
    let c = clumpAt(seed, k, C);
    p = fly(c, 0.5); if (j == 1u) { p.y = mix(c.p0.y + 0.3 * c.r, p.y, 0.4); }
    vel = c.v0;
    r = c.r * 1.1 * K_csize();
    area = 10.0 * C.p.w * c.r * c.r * 0.3 * K_body() * 0.8 * mix(1.0, K_fchurn(), farAt(pu.vw.x + 40.0));
    er = 0.01; el = 1.1; lumpK = 0.4; wk = 0.6; soft = 0.4 + r * 0.5 + 0.8 * K_seam();
    imp = vec4f(1.0, 0.0, 0.0, c.r);
    lit = boilLit(C, p, boilN(C, c, vec3f(0.0, 1.0, 0.0)), 0.5, 0.3);
    msh = 0.35 * (1.0 - saturate((p.y - C.p.y) / max(c.h, 1.0))) + 0.15;
  } else if (kind == 0u && ch == 3u && C.m.x < 0.1 && K_seam() > 0.0 && (seed & 1u) == 0u) {

    let sg = C.ex.y;
    let env = smoothstep(0.0, 0.25, u) * (1.0 - smoothstep(0.6, 1.0, u));
    p = C.p.xyz + fDirW(vec3f((h.x - 0.5) * 3.0, 0.4 + 1.3 * h.y * (0.6 + 0.8 * sg) + 0.5 * u, 1.2 + 1.5 * u + h.z));
    r = (1.6 + 1.0 * h2.x) * (0.8 + 0.4 * u) * (0.85 + 0.3 * sg) * K_size();
    area = r * r * 0.75 * (0.6 + 0.7 * sg) * env * min(C.p.w, 2.5) * 0.6 * K_seam() * sqrt(K / 64.0 + 0.3) / 1.1;
    area *= 1.8 * 48.0 / K * mix(1.0, 0.3 + 1.0 * sg * sg, saturate(K_brk()));
    er = 1.4; soft = 1.2; el = 0.8; wk = 0.3; lumpK = 0.3; softK = 0.45;
    lit = 0.62 + 0.3 * (h2.y - 0.5);
    vel = fDirW(vec3f(0.0, 0.5, 1.0));
  } else if (kind == 0u && (ch % 4u == 3u || C.m.x > 0.1)) {

    let k = ch % 4u;
    let hb = pHash(vec3u(seed, k, 91u)); let hb2 = pHash(vec3u(seed, k, 92u));

    let sg = mix(0.5, C.ex.y, saturate(K_turn()));

    let share = mix(0.35 + 0.7 * sg, 0.7 * C.sv.y, C.sv.w);
    let share2 = mix(share, max(share * 1.15, 0.55), saturate(K_steady()));
    if (hb2.z > share2 * K_drops() && C.m.x < 0.1) { return o; }
    let Hh0 = C.a.x * 8.0 * K_tall();
    let Hh = mix(Hh0, max(0.8 + 4.5 * C.md.y, 0.5) * C.md.z * K_tall(), 0.7 * C.sv.w) * mix(1.0, clamp(C.ex.x, 0.5, 1.2), ragK());
    let ox = (C.a.z - 0.5) * 2.5;
    let power = (0.7 + mix(0.45, 0.3, tame) * hb.z * hb.z) * (0.85 + 0.3 * sg) * (1.0 + 0.08 * C.sv.z);

    let along = 0.72 + 0.33 * h.y;
    let up = min(sqrt(2.0 * 9.81 * max(min(Hh * 1.4, mix(6.5, 5.2, tame)), 1.8) * mix(1.0, K_ftall(), farAt(pu.vw.x + 40.0))) * power * along * 1.1, 4.9 * max(life - 0.2, 0.4));
    let outv = up * (0.12 + 0.2 * hb2.y + 0.08 * tame) * (0.9 + 0.2 * h.z) * K_sheaf();
    let an = 1.5708 + (hb.y - 0.5) * (2.4 + 0.8 * tame) - ox * 0.6 + (h.x - 0.5) * 0.3;
    let v0 = fDirW(vec3f(cos(an) * outv, up, sin(an) * outv));
    let T = 2.0 * up / 9.81;
    let t = age - h2.x * 0.15;
    if (t < 0.0 || t > T) { return o; }
    p = C.p.xyz + fDirW(vec3f(0.0, 0.0, 1.0 * K_seam())) + vec3f((h2.y - 0.5) * 0.6, -0.1, (h2.z - 0.5) * 0.6) + v0 * t - vec3f(0.0, 4.905 * t * t, 0.0);
    vel = C.v.xyz + v0 - vec3f(0.0, 9.81 * t, 0.0);

    r = (0.022 + mix(0.035, 0.028, tame) * h2.y * h2.y * h2.y) * K_grain() * sqrt(max(64.0 / K, 1.0));
    area = r * r * (1.6 + 1.4 * h.z) * min(C.p.w, 2.5) * min(K_drops(), 1.5) * mix(1.0, 0.85, tame);
    stretch = mix(0.03, 0.024, tame) * (0.8 + 0.6 * h.x); er = 0.0; wk = 1.0;
    lit = 0.8 + mix(0.2, 0.12, tame) * h.x * h.x;
    soft = 0.3;
  } else if (kind == 0u) {
    let k = ch % 4u; let j = ch / 4u; let nj = max(K / 4.0, 1.0);
    let c = clumpAt(seed, k, C);
    let R = size * K_spread();
    let fk = farAt(pu.vw.x + 40.0); let rg = ragK();
    let A = 10.0 * C.p.w * R * R * mix(1.0, K_fchurn(), fk);
    let core = c.core;
    let nb = select(2u, 3u, core);
    let bodyC = j < nb;

    let fib = j % 4u; let fh = pHash(vec3u(seed, k * 8u + fib, 41u));
    let s = select(pow((f32(j - min(j, nb)) + h.x) / max(nj - f32(nb), 1.0), 1.15), (f32(j) + 0.2) / f32(nb) * 0.9, bodyC);
    let feed = select(0.3 + 0.2 * c.id, 0.35, core) * K_tail() * clamp(c.T, 0.6, 1.3) * select(0.8 + 0.4 * fh.z, 1.0, bodyC);
    let t = c.t - s * feed;
    if (t < 0.0 || t > c.T) { return o; }
    let uu = t / c.T;
    let spk = (1.0 - 0.12 * s) * select(0.93 + 0.1 * fh.x, 1.0, bodyC);
    var q = c.p0 + (fly(c, t) - c.p0) * spk;
    vel = C.v.xyz + (c.v0 - vec3f(0.0, c.g * t, 0.0)) * spk;
    let fa = fh.y * 6.2832 + f32(fib) * 1.7;
    let fd = vec3f(cos(fa), (fh.z - 0.5) * 0.8, sin(fa));
    let dir = select(normalize(fd + jit * 0.5 + vec3f(1e-3)), normalize(jit + vec3f(1e-3)), bodyC);
    let since = max(t - c.tb * (0.85 + 0.3 * fh.x), 0.0);
    let burst = (1.0 - exp(-since * 3.0)) * select(1.0, select(0.75, 0.4, bodyC), core);
    let loose = select(0.0, 1.0, h2.z > 0.85 && !bodyC && !core);
    let kick = (0.4 + 0.9 * fh.z + 0.4 * h.y) * (0.6 + 0.2 * c.h) * K_burst() * mix(0.6, 1.4, loose) * select(1.0, 0.3, bodyC);
    let prof = 0.55 + 0.45 * smoothstep(0.0, 0.3, s) + 0.4 * uu;
    let spreadR = c.r * prof * (0.5 + 0.7 * h.z);
    let off = dir * (spreadR * select(1.0, 0.5, bodyC) + kick * burst * 0.6);

    q += off * select(vec3f(1.0, 0.8, 1.0), vec3f(1.25, 0.95, 1.1), core) + vec3f(0.0, select(0.0, 0.5 * burst * h.y * (1.0 - s), core && !bodyC), 0.0) - vec3f(0.0, 0.8 * since * since * loose, 0.0);
    vel += dir * kick * 1.8 * exp(-since * 3.0) * step(1e-4, since) * select(1.0, 0.4, core);

    if (core && (j == 2u || (!bodyC && (j % 4u) == 0u))) { q.y = mix(c.p0.y + 0.3 * c.r, q.y, select(0.5 * h.y, 0.35, bodyC)); }
    p = q;
    let big = h.z * h.z;
    let fall = smoothstep(0.5, 1.0, uu);
    let per = A / 3.0 * (0.7 + 0.5 * c.sg) * mix(1.0, 1.2 - (0.6 + 0.45 * saturate(K_brk())) * mix(1.0, 0.6, C.ex.w) * c.md.x * c.md.x, saturate(K_mound()) * (1.0 - rg)) * select(0.9, 1.2, k == 0u) * select(0.8, 1.0 + 0.12 * c.h, core);
    if (bodyC) {
      r = c.r * (0.8 + 0.3 * uu + 0.25 * burst) * K_csize() * select(1.1, 1.0, core) * mix(1.0, 0.92, fk);
      area = per * 0.3 * K_body() * mix(1.0, 0.8, fk * saturate(K_brk())) * mix(1.0, K_fbody(), rg) * (1.0 - 0.3 * fall) * (1.1 - 0.4 * s);
      er = 1.6; stretch = 0.02; el = mix(select(1.7, 1.1, core), 0.8 + 1.0 * fract(h.y * 5.3), rg); lumpK = 0.4; wk = 0.6;
      imp = vec4f(1.0, t, c.id + f32(j) * 0.3 + f32(k) * 0.17, c.r);
    } else {


      let hiF = tame * smoothstep(3.0, 6.0, p.y - C.p.y);
      let fg = mix(1.0, K_fgrain(), rg);
      r = fg * (0.05 + 0.09 * big) * (0.9 + 0.5 * c.r) * K_grain() * sqrt(max(12.0 / nj, 1.0)) * mix(1.0, 0.75, loose) * mix(1.0, 0.6, hiF);
      area = min(fg * per * 0.45 / max(nj - f32(nb), 1.0) * (0.5 + 1.5 * big) * (1.5 - 0.9 * s), 6.0 * r * r) * mix(1.0, 0.5, loose) * (1.0 - 0.4 * fall);
      stretch = 0.008 * (0.6 + 0.8 * h.y); el = select(1.5 + 0.7 * h2.y, 1.15 + 0.4 * h2.y, core); er = 0.8; lumpK = 0.2;
      wk = (0.4 + 2.5 * fh.x * fh.x) * (0.6 + 0.8 * h2.x) * (1.3 - 0.6 * s);
    }

    p.y -= c.r * 1.1 * (1.0 - smoothstep(0.0, 0.2, uu) * (1.0 - smoothstep(0.8, 1.0, uu)));
    nrm = boilN(C, c, dir);
    lit = boilLit(C, p, nrm, c.id, s) + 0.15 * (c.sg - 0.5) - 0.3 * c.md.x * c.md.x * saturate(K_mound()) * (1.0 - rg) + K_ragL() * rg + K_lump() * select(0.1 + 0.25 * (fh.z - 0.5) + 0.15 * (h2.x - 0.5), -0.1, bodyC);
    wk *= 0.5 + 1.2 * saturate(dot(nrm, -vd) + 0.4);
    soft = 0.4 + r * 0.5 + 0.8 * K_seam();

    let mtop = max(mix(1.3 + 3.8 * c.md.y, 0.8 + 4.5 * c.md.y, K_guneven()), 0.3) * c.md.z * K_tall();
    let hr = saturate((p.y - C.p.y) / max(mtop, 1.0));
    let kl = fDirL(kd);
    let mn = normalize(vec3f(c.md.x * 1.4, 0.3 + hr, 0.7));
    let lamM = saturate(dot(mn, normalize(vec3f(kl.x * 1.5, kl.y, kl.z * 0.5))) * 0.9 + 0.1);
    msh = saturate(1.0 - (0.15 + 0.6 * lamM + 0.45 * hr - 0.35 * c.md.x * c.md.x + 0.15 * (c.md.w - 0.5) + 0.1 * (h.x - 0.5)));
    msh = mix(msh, saturate(0.6 - 0.6 * hr - 0.4 * (dot(nrm, kd) - 0.4) + 0.5 * (fract(h2.z * 3.7) - 0.5) + 0.35 * (0.9 - C.ex.x)), rg);
  } else if (kind == 1u && C.m.x > 1.1 && ch < 4u) {

    let src = bitcast<u32>(C.o.w) & 0x7fffffu;
    let stg = saturate(K_stage()) * step(0.001, C.sv.z);

    let t0 = mix(life * (0.45 + 0.08 * f32(ch) + 0.1 * fract(f32(seed & 255u) * 0.37)), min(life * C.sv.y + 0.1 + 0.12 * f32(ch) + 0.35 * fract(f32(seed & 255u) * 0.37), life * 0.85), stg);
    let span = life + pu.lim.w - t0;
    let a2 = age - t0;
    if (a2 < 0.0 || a2 >= span) { return o; }
    let uu = a2 / span;
    let q0 = fWorld(pathR(src, t0 / life));
    let v0 = (fWorld(pathR(src, t0 / life + 0.05)) - q0) / (0.05 * life);
    let go = (1.0 - exp(-a2 * 3.0)) / 3.0;
    let lx = fLocal(C.o.xyz).x - 0.5 * (pu.lay.x + pu.lay.y); let flank = smoothstep(0.35, 0.75, abs(lx) / max(0.5 * (pu.lay.y - pu.lay.x), 4.0));
    let air = fDirW(vec3f(0.6 + (h.x - 0.5) * 1.2 + -sign(lx) * 0.2 * flank, (1.0 + 1.2 * h.y) * (0.35 + 1.0 * flank), 1.4)) * mix(0.4 + 1.1 * h.z, 0.25 + 1.4 * h.z, stg);
    p = q0 + v0 * go * 0.6 + air * a2 * (0.5 + 0.5 * uu) + jit * (0.5 + 1.0 * uu) * (0.7 + size);
    vel = v0 * exp(-a2 * 3.0) * 0.6 + air + (h2 - 0.5) * 1.5;
    r = (1.0 + 0.6 * size) * (0.6 + 1.4 * sqrt(uu)) * (0.8 + 0.4 * h2.x);
    let far = farAt(distance(p, frame.camPos.xyz));
    area = r * r * 0.3 * min(C.p.w * 1.4, 1.5) * smoothstep(0.0, 0.25, uu) * (1.0 - smoothstep(0.35, 1.0, uu)) * K_linger() * min(pow(max(K_mist(), 0.0), 1.4), 2.5) * mix(0.6, 1.15, far) * mix(0.18, 1.2, flank) * mix(1.0, 0.5 + 1.6 * C.sv.z, stg);
    er = 1.3; soft = 2.5; el = 1.25 + 0.4 * h2.z * K_wisp(); wk = 0.3; lumpK = 0.15; softK = 0.0;
    eoff = h.xy * 5.0 + vec2f(0.03, 0.06) * a2;
    lit = 0.7 + 0.15 * (h2.y - 0.5) - 0.08 * stg;
  } else if (kind == 1u) {

    let src = bitcast<u32>(C.o.w) & 0x7fffffu;
    let feed = C.a.x * K_tail() * 1.8;
    let fib = ch % 5u; let fh = pHash(vec3u(seed, fib, 9u));
    let s = pow((f32(ch) + h.x) / K, 1.25);
    let bodyC = (ch % 6u) == 0u;
    let free = select(0.0, 1.0, h2.z > 0.8 && !bodyC);
    let lag = s * feed * (0.75 + 0.5 * fh.x);
    let a2 = age - lag;
    if (a2 < 0.0 || a2 >= life) { return o; }
    let u2 = a2 / life;
    let q0 = fWorld(pathR(src, u2));
    let q1 = fWorld(pathR(src, u2 + 0.04 / life));
    vel = select((q1 - q0) / 0.04, C.v.xyz, u2 > 0.97);
    let spk = mix(1.0, 0.86, s) * (0.95 + 0.07 * fh.y);
    let an = fh.z * 6.2832 + (h.y - 0.5) * mix(0.35, 2.0, free);
    let fanV = (0.2 + 0.45 * C.a.y) * K_fan() * (1.0 + 0.25 * tame) * (0.4 + fh.x) * mix(1.0, 1.5, free);
    let lat = vec3f(cos(an), (h2.x - 0.5) * 0.6, sin(an)) * fanV;

    let tb = life * (0.2 + 0.3 * fract(fh.y * 5.1 + C.a.z));
    let since = max(a2 - tb, 0.0);
    let burst = 1.0 - exp(-since * 2.5);
    let dir = normalize(jit + vec3f(1e-3));
    let kick = (0.5 + 1.2 * h.z) * K_burst() * mix(0.5, 1.5, free) * (0.6 + size);

    let disp = q0 - C.o.xyz;

    let stg = saturate(K_stage());
    let topT = life * C.sv.y;
    let clock = (0.25 * fract(fh.y * 5.1 + C.a.z) + 0.15 * h2.y) * life;
    let strand = smoothstep(0.05, 0.3 + clock / life, u2);
    let fineS = smoothstep(topT * 0.8 + clock, topT + clock + 0.35 * life, a2);
    let give = C.sv.z * smoothstep(topT + 0.1 + clock, topT + 0.7 + clock, a2);
    let hold_ = mix(1.0, mix(0.35, 1.15, fineS) * mix(0.6, 1.0, strand), stg);
    let offv = (lat * a2 * (1.0 - 0.2 * u2) * mix(1.0, 0.5 + 0.7 * strand, stg) + (jit * size * (0.2 + 0.35 * a2) * K_spread() + dir * kick * burst * 0.4) * hold_);
    let land = 1.0 - smoothstep(0.75, 1.0, u2);
    p = C.o.xyz + vec3f(disp.x * spk, disp.y * mix(spk, 1.0, 1.0 - land), disp.z * spk) + offv * vec3f(1.0, land, 1.0);
    vel = vel * spk + lat + dir * kick * 1.2 * (1.0 - burst) * step(1e-4, since);
    let A = 5.5 * C.p.w * size * flowS(0.4) * mix(1.0, 1.25, stg) * smoothstep(0.0, 0.08, a2);
    let big = h.z * h.z;
    let tear = smoothstep(0.1, 0.9, a2);

    if (bodyC) {

      let gone = mix(smoothstep(0.4, 1.0, u2), saturate(give * 3.0) * 0.8, stg);
      r = size * (0.25 + 0.35 * min(a2, 1.5) + 0.25 * burst + 0.7 * gone) * K_ssize() * lod;
      area = A / K * 1.2 * (1.3 - 0.6 * s) * mix(1.2, 0.8, tear) * (1.0 + 1.2 * gone);
      p.y += 1.2 * gone * gone * size; p += fDirW(vec3f(0.3, 0.0, 1.0)) * gone * 1.2;
      er = mix(1.2, 0.8, gone); stretch = 0.04 * (1.0 - gone); el = mix(1.6, 1.0, gone); soft = mix(0.3, 1.2, gone) + 0.8 * K_seam();

      let keepC = 1.0 - smoothstep(0.1, 0.5, C.sv.x);
      let hiC = tame * smoothstep(4.0, 8.0, disp.y);
      r *= mix(1.0, mix(1.15, 0.7, strand) * mix(1.0, mix(0.6, 0.9, keepC), fineS * (1.0 - gone)), stg) * mix(1.0, 0.7, hiC);
      area *= mix(1.0, mix(1.2, mix(0.45, 1.3, keepC), fineS * (1.0 - gone)), stg) * mix(1.0, 0.65, hiC);
      el = mix(el, mix(mix(1.1, 2.6, strand), 1.0, max(fineS, gone)), stg);
      stretch = mix(stretch, 0.07 * strand * (1.0 - fineS), stg);
    } else {
      r = (0.025 + mix(0.04, 0.03, tame) * big) * K_ssize() * K_grain() * lod * mix(1.15, 0.75, smoothstep(0.4, 0.9, u2));
      area = min(A / K * 0.5 * (0.7 + 0.8 * big) * (1.3 - 0.5 * s), 3.0 * r * r) * mix(1.0, 0.7, free);
      stretch = 0.03 * (0.8 + 0.6 * h.y); el = 1.3; er = 0.0;
      let mid = strand * (1.0 - fineS);
      r *= mix(1.0, mix(1.5, 0.85, fineS), stg);
      area *= mix(1.0, mix(0.6, 1.35, fineS) * (1.0 - give), stg);

      stretch = mix(stretch, mix(0.015 + 0.03 * h.y, 0.07, mid), stg); el = mix(el, 1.3 + 1.2 * mid, stg);
    }
    nrm = normalize(lat + vec3f(0.0, 0.8 - 1.0 * s, 0.0) + C.n.xyz * 0.6);
    lit = select(0.9, 0.85, bodyC) - 0.06 * tame * smoothstep(3.0, 8.0, disp.y) + K_lump() * (0.3 * (dot(nrm, kd) - 0.35) + 0.1 - 0.3 * s + 0.2 * (fh.y - 0.5));
    wk = 0.5 + 1.5 * fh.x + saturate(dot(nrm, -vd));
    lumpK = 0.3;
  }
  col = vec3f(pY(pE(lit + C.c.y) + C.c.z, C.c.x));
  let c0 = frame.viewProj * vec4f(p, 1.0);
  if (c0.w < 1.0 || area <= 1e-5) { return o; }
  let pm = pPx(c0.w) / pu.lim.z;
  let drop = er == 0.0;
  let rr = max(r, pm * select(0.8, 0.65, drop));
  let k = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  var ax: vec3f; var sd: vec3f; var sx = rr; var sy = rr;
  if (kind == 0u && imp.x > 0.5) {
    sd = pRight(); ax = pUp();
    sx = rr * mix(select(1.1, 0.9, el > 1.2), 1.1 * K_ragW() / sqrt(el), ragK()); sy = rr * mix(el, 1.0, abs(vd.y));
  } else {
    let tp = vel - vd * dot(vel, vd); let tl = length(tp);
    ax = select(pUp(), tp / max(tl, 1e-4), tl > 0.05); sd = normalize(cross(vd, ax));
    sy = rr * mix(1.0, el, saturate(tl / max(length(vel), 0.1))) + min(tl * stretch * K_streak(), 0.5);
  }
  o.pos = frame.viewProj * vec4f(p + sd * k.x * sx + ax * k.y * sy, 1.0);

  let tau = select(min(area / (1.3 * sx * sy), 5.0), min(area / (1.3 * r * r) * mix(r * r / (sx * sy), 1.0, 0.3), 1.4), drop);
  o.q = vec4f(k, c0.w, rr);
  o.c = vec4f(col, tau);
  o.b = imp;
  o.m = msh;
  o.e = vec4f(eoff, select(0.0, er, rr > pm * 2.5), wk);
  o.s = vec4f(vec2f(dot(sd, kd), dot(ax, kd)) * lumpK * K_lump(), select(select(select(0.0, 0.2, kind == 1u), select(1.0, 0.2, er == 0.0), kind == 0u), softK, softK >= 0.0), soft);
  return o;
}
@fragment fn fs(i: VO) -> FO {
  let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; }
  let fp = i.pos.xy / pu.lim.z;
  let d = textureLoad(fDep, min(vec2i(fp), vec2i(frame.res.xy) - 1), 0);
  let zs = pu.vw.y / max(d, 1e-7);
  let g = 1.0 - r2;
  var z = i.q.z;
  var f = mix(g * g * 1.5, smoothstep(0.0, 0.6, g) * 0.9, i.s.z * 0.8);
  var col = i.c.rgb; var mshade = i.m;
  if (i.b.x > 0.5) {
    let rt = pRight(); let up = pUp();

    let q = i.q.xy; let ph = i.b.y * 0.08 * K_roll();
    let sc = 0.2 + 0.15 * i.b.w;
    let rf = ragK();
    let nc = vec3f(q * mix(vec2f(sc * 1.2, sc), vec2f(sc * 0.9, sc * 0.4), rf) + vec2f(i.b.z * 3.1, i.b.z * 1.7 + ph), i.b.z + ph * 0.6);
    let n1 = textureSampleLevel(tN, sRep, nc, 0.0);
    let n2 = textureSampleLevel(tN, sRep, nc * 3.1 + 0.41, 0.0);
    let bump = authK() * ((n1.r - 0.5) * 1.5 + (n1.b - 0.5) * 1.2 + (n2.b - 0.5) * 1.1 * K_froth() + (n2.a - 0.5) * 1.0 * K_froth());
    let rg = ragK() * K_ragE();
    let e = g + bump * (1.1 + 0.7 * rg) - 0.2 - 0.1 * rg;
    f = smoothstep(0.0, 0.32, e) * 1.2;
    let kc = pKey();
    let l2 = normalize(vec2f(dot(rt, kc), dot(up, kc)) + 1e-3);
    let n3 = textureSampleLevel(tN, sRep, nc + vec3f(l2 * 0.05, 0.0), 0.0);
    let relief = authK() * ((n1.b * 0.6 + n1.r) - (n3.b * 0.6 + n3.r));
    let sh = 1.0 + K_lump() * (0.3 * dot(q, l2) + 1.1 * relief + 0.25 * bump);
    col *= clamp(sh, 0.6, 1.25);
    mshade = saturate(mshade - 0.3 * dot(q, l2) * (1.0 - 0.7 * rf) - (0.3 + 0.5 * rf) * relief - 0.4 * rf * bump);
    z -= sqrt(g) * i.b.w * 0.4;
  } else {
    var n = 0.0;
    if (i.e.z > 0.0) {
      let nz = textureSampleLevel(tN, sRep, vec3f(i.q.xy * 0.25 + i.e.xy, i.e.x * 0.7), 0.0);
      n = (nz.r - 0.5) * 1.6 + (nz.b - 0.5) * 1.6 + (nz.a - 0.5) * 0.8;
      f *= saturate(1.0 + n * i.e.z * (0.5 + r2));
    }
    let lg = length(i.s.xy);
    col *= clamp(1.0 + 0.35 * dot(i.q.xy, i.s.xy) + 0.2 * n * min(lg * 1.5, 1.0), 0.75, 1.2);
  }
  let vis = saturate((zs - z + i.s.w) / (0.4 + i.q.w));
  if (vis <= 0.0) { discard; }
  let w = f * i.c.w * vis;
  let rel = clamp(z - pu.vw.x, -100.0, 400.0);
  let fr = textureLoad(tF, min(vec2i(fp) / 2, vec2i(pu.vw.zw) - 1), 0).x;
  let behind = select(0.0, max(rel - (400.0 - fr), 0.0), fr > 0.0);
  let k = max(exp(-behind / (K_depthK() * mix(2.5, 1.0, i.s.z))), 0.02) * i.e.w;
  return FO(vec4f(col * w * k, w * k), vec4f(w, w * i.s.z, w * clamp(rel, -50.0, 200.0) * 0.05, w * i.s.z * mshade));
}`;

const FS =
  U +
  /*wgsl*/ `
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0); }
`;
const PLUMES = /*wgsl*/ `
@group(2) @binding(2) var<storage, read> SP: array<vec4f>;
@group(2) @binding(3) var tP: texture_3d<f32>;
@group(2) @binding(4) var tW: texture_3d<f32>;
fn plAt(q: vec3f, t: f32) -> f32 {
  let mv = PL[2].xyz; let mn = PL[2].w;
  let f = fract(t / PL[3].x) * mn; let k = floor(f); let a = f - k; let k1 = (k + 1.0) % mn;
  let c = clamp(q, 0.5 / mv, 1.0 - 0.5 / mv);
  let v = mix(textureSampleLevel(tP, sLin, vec3f(c.xy, (c.z + k) / mn), 0.0).x, textureSampleLevel(tP, sLin, vec3f(c.xy, (c.z + k1) / mn), 0.0).x, a);
  return v * v;
}
fn plAt1(q: vec3f, t: f32) -> f32 {
  let mv = PL[2].xyz; let mn = PL[2].w;
  let k = floor(fract(t / PL[3].x) * mn + 0.5) % mn; let c = clamp(q, 0.5 / mv, 1.0 - 0.5 / mv);
  let v = textureSampleLevel(tP, sLin, vec3f(c.xy, (c.z + k) / mn), 0.0).x; return v * v;
}
fn plKnee(c: vec3f) -> vec3f { let l = max(lum(c), 1e-4); let k = 0.85; let y = select(l, k + (l - k) / (1.0 + (l - k)), l > k); return c * (y / l); }
fn plAmb(l: FLight) -> vec3f { return mix(l.sky, vec3f(lum(l.sky)), 0.35) * 0.83 + l.bounce * 0.75; }
fn veilAt(x: f32) -> f32 {
  let E = PL[6]; let f = clamp((x - E.x) / max(E.y - E.x, 1.0) * 16.0 - 0.5, 0.0, 14.999); let i = u32(f);
  return mix(PL[7u + i / 4u][i % 4u], PL[7u + (i + 1u) / 4u][(i + 1u) % 4u], f - f32(i));
}

fn acrossAt(x: f32) -> f32 {
  let a = pu.lay3.x; let b = pu.lay3.y; let m = 0.5 * (a + b); let h = max(0.5 * (b - a), 1.0);
  let d = (x - m) / h; let s = abs(d);
  if (s <= 1.0) { return d * 0.75; }
  let o = max(select(a - pu.lay.x, pu.lay.y - b, d > 0.0), 2.0);
  return sign(d) * (0.75 + (s - 1.0) * h / o * 0.25);
}
struct PlOut { c: vec4f, z: f32 };
fn plume(i: u32, lo: vec3f, ld: vec3f, tz: f32, jit: f32, nearK: f32) -> PlOut {
  var o: PlOut; o.c = vec4f(0.0); o.z = 0.0;
  let s0 = SP[4u * i]; let s1 = SP[4u * i + 1u]; let s2 = SP[4u * i + 2u]; let s3 = SP[4u * i + 3u];
  if (s0.w <= 0.001) { return o; }
  let A = s0.xyz; let len = max(length(s1.xyz), 1.0); let ax = s1.xyz / len; let pull = s2.xyz; let rad = max(abs(s1.w), 1.0);
  let ex = normalize(cross(ax, vec3f(0.3, 0.1, 1.0))) * sign(s1.w); let ez = cross(ex, ax);
  let M = A + s1.xyz * 0.5 + pull * 0.5;
  let pad = rad * 0.95 + length(pull) * 0.5;
  let E = vec3f(pad, len * 0.5, pad);
  let rel = lo - M;
  let bo = vec3f(dot(rel, ex), dot(rel, ax), dot(rel, ez)) / E; let bd = vec3f(dot(ld, ex), dot(ld, ax), dot(ld, ez)) / E;
  let inv = 1.0 / (bd + vec3f(1e-7));
  let ta = (-1.0 - bo) * inv; let tb = (1.0 - bo) * inv;
  let tn = min(ta, tb); let tf = max(ta, tb);
  let t0 = max(max(tn.x, tn.y), max(tn.z, 0.0)); let t1 = min(min(tf.x, tf.y), min(tf.z, tz));
  if (t1 <= t0) { return o; }
  let l0 = fLight(fWorld(A + s1.xyz * 0.15 + vec3f(0.0, 3.0, 0.0))); let l1 = fLight(fWorld(A + s1.xyz * 0.7));
  let ind = plAmb(l0); let top = plAmb(l1);
  let K = fDirL(normalize(l0.skyDir + l1.skyDir)); let L = fDirL(frame.sunDir.xyz);
  let cth = dot(ld, L);
  let clk = PL[3].y + s2.w;
  let toQ = vec3f(0.5 / rad, 1.0 / len, 0.5 / rad);
  let Lq = vec3f(dot(L, ex), dot(L, ax), dot(L, ez)) * toQ;
  let Kq = vec3f(dot(K, ex), dot(K, ax), dot(K, ez)) * toQ;
  let heap = s3.y > 0.5;
  let NS = i32(clamp(mix(11.0, 8.0, smoothstep(pu.lay.z * 0.9, pu.lay.w * 1.35, t0)) * select(1.0, 0.7, heap) * K_msteps(), 4.0, 32.0));
  let dt = (t1 - t0) / f32(NS);
  let ext = dt * s0.w * 0.17 * pow(max(K_mist(), 0.0), 1.6) * nearK * select(K_pgain(), 1.0, heap);
  let ph0 = min(mix(pHG(cth, 0.5), pHG(cth, -0.25), 0.35), 2.5);
  let sunC = mix(frame.sunE.rgb, vec3f(lum(frame.sunE.rgb)), 0.9) * (0.8 + 0.2 * ph0) * 0.8;
  let seed = s3.x;
  let pl = PL[0]; let xm = 0.5 * (pl.x + pl.y); let hw = 0.46 * (pl.y - pl.x); let sc = clamp(pl.z / 32.0, 0.6, 1.4);
  let ns = 32.0 * K_mscale();
  let scroll = PL[3].z * len / 8.0;
  var Tr = 1.0; var acc = vec3f(0.0); var zacc = 0.0; var sv = 0.0; var fresh = true;
  let lim = PL[4];
  let EX = PL[6]; let xe = 0.5 * (EX.x + EX.y); let he = max(0.5 * (EX.y - EX.x), 1.0);

  let reach = clamp(K_mist() - 1.0, -0.6, 1.0) * 0.2;

  let facing = ld.z < -0.2;
  let tf0 = select(1e5, faceHit(lo, ld, pl.w, (K_vz() - 3.0) * sc, t0, t1 + 70.0), facing);
  let nk = 1.0 - farAt(distance(vec3f(xm, 10.0, pl.w + 15.0), lo));
  let hold = saturate(K_hold());
  let soft = K_soft();
  let obl = smoothstep(0.14, 0.22, (lo.x - xm) * EX.w / max(lo.z - pl.w, 10.0));
  for (var s = 0; s < 32; s++) {
    if (s >= NS) { break; }
    let tk = t0 + (f32(s) + jit) * dt; let p = lo + ld * tk;
    let r = p - A; let u = dot(r, ax) / len; let uc = saturate(u);
    let off = r - ax * (u * len) - pull * (4.0 * uc * (1.0 - uc));
    let w = rad * (0.8 + 0.5 * uc);
    let q = vec3f(dot(off, ex) / w * 0.5 + 0.5, u, dot(off, ez) / w * 0.5 + 0.5);
    if (any(q <= vec3f(0.0)) || any(q >= vec3f(1.0))) { continue; }
    let tf2 = select(tk, clamp(tf0, tk, tk + 70.0), facing);
    let pf = lo + ld * mix(tk, tf2, 0.9);
    let across0 = (pf.x - xe) / he;
    let across = mix(across0, acrossAt(pf.x), K_pmix() * saturate(K_lay()) * select(1.0, 0.4, across0 * EX.w < 0.0));
    let cf = colAt(pf.x); let cp = colAt(p.x);
    let FH = mix(pl.z, cf.w, saturate(K_lay()));
    let lean = reach * 0.3 - select(0.0, 0.3 * obl, across * EX.w < 0.0 && pu.lay3.w < 0.5);
    if (K_mclear() > 0.85 && abs(across) < K_edge() - 0.3 - lean && pf.y > FH * 0.3 && pf.y < FH) { continue; }
    let along = dot(r, ax) - scroll;
    let nq = vec3f(dot(r, ex), along * 0.8, dot(r, ez)) / ns + seed;
    let n = textureSampleLevel(tW, sRep, nq, 0.0).xy;
    let rr = length(q.xz - 0.5) * 2.0;

    let d0 = plAt(q + vec3f(n.x - 0.5, 0.0, n.y - 0.5) * (0.08 + 0.16 * q.y), clk) + s3.w * saturate(1.0 - rr * rr * 1.6) * (1.0 - smoothstep(0.3, 0.8, q.y));

    let spine = select(K_coreK() * exp(-rr * rr * 5.0) * smoothstep(0.0, 0.1, q.y) * (1.0 - smoothstep(0.4, 0.8, q.y)), 0.0, heap);
    if (d0 < 0.006 && spine < 0.05) { continue; }
    let n2 = textureSampleLevel(tW, sRep, nq * vec3f(2.3, 2.0, 2.3) + 0.37, 0.0).xy;
    let age = q.y;
    let high = s3.z;
    let e = sqrt(d0) - 0.28 - K_mthr() - mix(0.32, 0.27, high) * age - select(0.2, 0.3, heap) * rr * rr + ((n.x - 0.5) * (0.55 + 0.45 * age) * (0.4 + 0.6 * K_billow()) + (n.y - 0.5) * (0.4 + 0.4 * age) + (n2.y - 0.5) * 0.4 + (n2.x - 0.5) * 0.25) * K_erode();
    var dn = smoothstep(-0.15 + 0.1 * K_billow() - 0.08 * soft, 0.5 + 0.6 * age - 0.15 * K_billow() + 0.1 * soft, e) * (0.2 + 0.8 * saturate(e * 1.5));
    dn = max(dn, spine * (0.12 + 0.2 * n.x * (0.5 + n2.x)));
    dn *= (1.0 - select(mix(0.62, 0.55, high), 0.72, heap) * smoothstep(0.25 + 0.1 * high, 1.0, age)) * (1.0 - smoothstep(0.8, 1.0, rr)) * (1.0 - smoothstep(0.8, 1.0, age)) * smoothstep(0.0, 0.06, age) * smoothstep(-1.5, 3.5, p.y + 5.0 * (n.x - 0.5)) * saturate((tz - tk) / 7.0 + 0.1);

    let wobF = ((n.x - 0.5) * 0.16 + (n.y - 0.5) * 0.08 + (n2.x - 0.5) * 0.05) * FH;
    let taper = (0.08 * (1.0 - K_vopen()) + 0.1) * (1.0 - smoothstep(0.0, 0.25, pf.y / FH)) - K_vwide();

    let over = smoothstep(0.95, 1.3, pf.y / FH);
    let inside = (1.0 - smoothstep(K_edge() - K_edgeW() - lean - taper, K_edge() + 0.5 * K_edgeW() - lean - taper, abs(across) + wobF / he + K_pover() * over * (1.0 - 0.5 * high)));

    let sway = sin(pf.x * 0.45 / sc + PL[3].y * 0.7) * 0.5 + sin(pf.x * 0.23 / sc - PL[3].y * 0.45 + 1.7) * 0.5;
    let vl = veilAt(pf.x + 2.0 * sin(PL[3].y * 0.4));
    let vk = mix(1.0, K_vlow(), 0.4 + 0.6 * mainAt(pf.x));
    let vtop = max(FH * (0.03 + (0.24 * vl + 0.1 * sway) * K_mveil()) * K_veil() * vk + FH * 0.2 * smoothstep(0.5 + 0.15 * K_vopen(), 0.95 + 0.1 * K_vopen(), abs(across) + lean) + wobF * 0.6 * vk, 0.0);
    let above = smoothstep(vtop * 0.5, vtop + 0.09 * FH, pf.y);
    let gap = (1.0 - smoothstep(0.05, 0.5, vl + 0.25 * sway)) * smoothstep(mix(0.0, -0.04, saturate(K_msurge())) * FH, 0.08 * FH, pf.y);
    dn *= 1.0 - inside * max(max(above, (0.7 + 0.25 * K_vopen()) * gap), max(K_vthin(), 1.0 - K_vamt()) * smoothstep(0.0, 0.1 * FH, pf.y)) * saturate(K_mclear());
    let wob = 5.0 * (n.y - 0.5);

    if (heap) { dn *= 1.0 - smoothstep(FH * 0.14, FH * 0.33, p.y + wob * 0.5 + FH * 0.08 * (0.5 - vl) * saturate(K_msurge())); }
    else { dn *= 1.0 - smoothstep(FH * mix((0.95 - 0.05 * high) * K_ghigh(), 0.6 * K_gnear(), nk), FH * mix((1.35 - 0.05 * high) * K_ghigh(), 0.95 * K_gnear(), nk), p.y + wob * 2.0); }
    let inset = 4.0 * nk * sc;
    let wl = wallAt(p.z);
    let lx0 = max(lim.x, min(wl.x - 14.0 * sc, EX.x - 12.0 * sc)); let lx1 = min(lim.y, max(wl.y + 14.0 * sc, EX.y + 12.0 * sc));
    let outL = lx0 + inset - p.x + wob; let outR = p.x - lx1 + inset + wob;
    dn *= 1.0 - smoothstep(-lim.z - 6.0, 8.0 - lim.z * 0.5, outL);
    dn *= 1.0 - smoothstep(-lim.w - 6.0, 8.0 - lim.w * 0.5, outR);

    let side = max(abs(across0) - 1.0, 0.0) * he;
    let fwd = p.z - faceZ(cp, p.y);


    let rx = K_reachX() * sc * mix(1.2, 0.9, smoothstep(0.1, 0.9, pf.y / FH)) * mix(1.0, 0.82, nk);
    let rz = K_reachZ() * sc * mix(1.2, 0.9, smoothstep(0.1, 0.9, p.y / FH));
    let ahead = max(fwd - max(p.z - off.z - faceZ(cp, p.y), 0.0) * 0.8 * (1.0 - nk), 0.0);
    let away = (1.0 - smoothstep(0.4 * rx, rx * 1.4, side + wob * 0.6)) * (1.0 - smoothstep(0.5 * rz, rz * 1.5, ahead + wob * 0.8));
    dn *= mix(1.0, away, hold);

    if (pu.lay3.z > 0.0) { let b = pu.lay3.z - pl.w; dn *= 1.0 - smoothstep(pl.w + 0.45 * b, pl.w + 0.9 * b, p.z + wob); }

    if (facing && fwd < 0.0) { dn *= 1.0 - 0.7 * saturate(K_mback()) * smoothstep(0.4, 0.9, cp.y) * (1.0 - smoothstep(-6.0, -1.0, fwd)) * (1.0 - smoothstep(0.9, 1.05, p.y / cp.w)) * (1.0 - smoothstep(0.95, 1.1, abs(across0))); }
    if (dn < 0.003) { continue; }
    let a = 1.0 - exp(-dn * ext);
    let k1 = plAt1(q + Kq * 7.0, clk);
    let open = 1.0 / (1.0 + k1 * (3.0 + 2.5 * K_billow()) * s0.w);
    let nl = textureSampleLevel(tW, sRep, nq + Kq * vec3f(2.0 * rad, len * 0.8, 2.0 * rad) * (4.0 / ns), 0.0).x;

    let sideL = dot(off / w, K);
    let sky = saturate(mix(0.6, 0.15 + 0.8 * open + K_billow() * (0.7 * sideL + 0.5 * (n.y - 0.5)) + K_mfold() * (2.2 * (n.x - nl) + 0.5 * (n.x - 0.5) + 0.4 * (n2.x - 0.5)), K_mistC()));
    var c = mix(ind, top, saturate(age * 1.4)) * mix(mix(vec3f(1.05, 1.14, 1.33), vec3f(1.15, 1.17, 1.24), saturate(K_mwarm())) * (1.0 - 0.25 * K_billow()), vec3f(2.45 + 0.3 * K_billow()), sky);
    if (fresh || (s & 3) == 0) { sv = fProbe(saturate((p - fu.lo.xyz) / (fu.hi.xyz - fu.lo.xyz)) * PL[5].xyz, 0).a; fresh = false; }
    if (sv > 0.01) {
      let tau = plAt1(q + Lq * 6.0, clk) * 3.85 * s0.w;
      c = c * (1.0 - 0.4 * sv) + sunC * sv * (0.06 + 0.28 * saturate((0.35 * exp(-tau * 1.2) + 0.65 / (1.0 + tau * 0.5)) + 0.8 * (n.x - nl)));
    }
    acc += Tr * a * c; zacc += Tr * a * tk; Tr *= 1.0 - a;
    if (Tr < 0.1) { break; }
  }
  let al0 = 1.0 - Tr;
  if (al0 < 0.004) { return o; }
  let al = select(1.0, 0.25, s3.z > 0.2 && s3.z < 0.5) * (1.0 - 0.25 * obl * s3.z) * saturate(al0 * (1.0 - 0.2 * al0) * K_mcap() * clamp(0.75 + 0.25 * K_mist(), 0.5, 1.15)) * smoothstep(0.0, 0.04, al0);
  let c0 = plKnee(acc / al0);
  let cn = mix(lum(c0) * vec3f(0.95, 1.0, 1.08), c0, 0.25);
  let col = fFog(cn * K_mistL() * mix(vec3f(1.0), vec3f(1.06, 1.0, 0.93), K_mwarm()), l1, fWorld(M));
  o.c = vec4f(finite3(col) * al, al); o.z = zacc / al0;
  return o;
}
`;

export const MIST =
  FS +
  /*wgsl*/ `
@group(2) @binding(1) var<storage, read> PL: array<vec4f>;
` +
  PLUMES +
  /*wgsl*/ `
struct MO { @location(0) c: vec4f, @location(1) z: vec4f };
@fragment fn fs(@builtin(position) fc: vec4f) -> MO {
  let uv = fc.xy / pu.vw.zw;
  let ro = frame.camPos.xyz; let rd = normalize(fPosAt(uv, 0.5) - ro);
  let lo = fLocal(ro); let ld = fDirL(rd);
  let dep = fDepth(uv);
  let tz = select(1e5, distance(fPosAt(uv, dep), ro), dep > 0.0);
  var o: MO; o.c = vec4f(0.0); o.z = vec4f(0.0, min(tz, 60000.0), 0.0, 0.0);
  if (PL[1].z < 0.5 || K_mist() <= 0.0) { return o; }
  let cd = distance(vec3f(0.5 * (PL[0].x + PL[0].y), 10.0, PL[0].w + 15.0), lo);
  let nearK = mix(K_mnear(), 1.0, farAt(cd)) * mix(0.75, 1.0, smoothstep(40.0, 85.0, cd));

  let jit = pHash(vec3u(vec2u(fc.xy), u32(frame.sunDir.w) % 1024u)).x;
  var acc = vec4f(0.0); var zs = 0.0;
  for (var i = 0u; i < ${NP}u; i++) {
    let r = plume(i, lo, ld, tz, jit, nearK);
    if (r.c.w <= 0.0) { continue; }
    zs += (1.0 - acc.w) * r.c.w * r.z; acc += (1.0 - acc.w) * r.c;
  }
  o.z.x = zs / max(acc.w, 1e-5);

  var tau0 = -log(max(1.0 - acc.w, 0.02)) * K_ggain(); var tm = max(K_mtau(), 0.1) * clamp(0.6 + 0.4 * K_mist(), 0.6, 1.3);
  if (acc.w > 0.002) {

    let pl = PL[0]; let EX = PL[6]; let sc = clamp(pl.z / 32.0, 0.6, 1.4);
    let tp = select(o.z.x, faceHit(lo, ld, pl.w, 8.0 * sc, 0.0, o.z.x + 40.0), ld.z < -0.2);
    let q = lo + ld * tp; let t = PL[3].y;
    let cq = colAt(q.x); let FH = mix(pl.z, cq.w, saturate(K_lay()));
    let uvq = vec3f(q.x + pl.w * 0.3, q.y - t * 3.0 * sc, 0.0) / sc;
    let a1 = textureSampleLevel(tW, sRep, vec3f(uvq.x / 50.0, uvq.y / 80.0, 0.3 + t * 0.004), 0.0).xy;
    let a2 = textureSampleLevel(tW, sRep, vec3f(uvq.x / 30.0 + (a1.x - 0.5) * 0.3, uvq.y / 55.0, 0.7), 0.0).xy;
    let f = (a1.x - 0.5) * 1.3 + (a1.y - 0.5) * 0.9 + (a2.x - 0.5) * 0.7 + (a2.y - 0.5) * 0.5;
    let sx = mix((q.x - 0.5 * (EX.x + EX.y)) / max(0.5 * (EX.y - EX.x), 1.0), acrossAt(q.x), K_pmix() * saturate(K_lay()) * select(1.0, 0.4, (q.x - 0.5 * (EX.x + EX.y)) * EX.w < 0.0));
    let across = abs(sx) + K_gside() + select(0.0, K_gdown() - select(0.0, 0.28 * smoothstep(0.14, 0.22, (lo.x - 0.5 * (pl.x + pl.y)) * EX.w / max(lo.z - pl.w, 10.0)), pu.lay3.w < 0.5), sx * PL[1].x > 0.0);
    let hy = q.y / FH;

    let col1 = textureSampleLevel(tW, sRep, vec3f(q.x / (90.0 * sc) + t * 0.002, 0.4, 0.15), 0.0).xy;
    let cx = q.x / sc; let wave = sin(cx * 0.36 + 1.0 + 0.4 * sin(t * 0.3)) * 0.6 + sin(cx * 0.67 + 2.6 - t * 0.15) * 0.4;
    let vq = veilAt(q.x);

    let ms_ = K_msurge() * min(solvedK(), 1.5);
    let lift_ = select(0.0, 0.22 * tanh(0.65 * sgAt(q.x, 0.8)) * ms_, ms_ > 0.0);
    let wispH = saturate(0.4 + (col1.x - 0.5) * 1.6 + (col1.y - 0.5) * 0.7 + mix(0.3, 0.8, saturate(K_lay())) * vq - 0.15 * saturate(K_lay()) + K_gwave() * wave + lift_);
    let top = (0.02 + 0.32 * wispH * wispH) * K_mveil() * mix(1.0, K_vlow(), 0.4 + 0.6 * mainAt(q.x));
    let inner = smoothstep(0.45, 0.82, wispH + f * 0.28) * (1.0 - smoothstep(top * 0.45, top + 0.07, hy + f * 0.04));

    let seamK = K_gseam() * mix(1.0, 0.4 + 0.9 * cq.y, saturate(K_lay())) * (1.0 - smoothstep(0.0, 0.08 * mix(1.0, 0.3 + 1.4 * wispH, saturate(K_msurge())), hy + f * 0.03));
    let side = max(smoothstep(0.5, 0.85, across - 0.12 * (1.0 - smoothstep(0.0, 0.3, hy)) + f * 0.14), smoothstep(0.35, 0.6, hy));

    let rootK = (1.0 - smoothstep(0.05, 0.5, hy)) * smoothstep(0.6, 0.85, across) * (1.0 - smoothstep(1.0, 1.3, abs(sx)));
    let fl = mix(K_gfloor(), 0.75, rootK * saturate(K_hold()));
    let outer = fl + (1.4 - fl) * smoothstep(-0.55, 0.4, f * K_gamp() + K_gcut());
    tau0 *= mix(1.0, mix(max(inner * K_ginner(), seamK) * (0.5 + 0.7 * smoothstep(-0.5, 0.4, f)) * K_vamt(), outer, side), saturate(K_mgap()));
    tm *= mix(1.0, K_pcap() / max(K_mtau(), 0.1), side);
  }
  let al2 = 1.0 - exp(-tm * (1.0 - exp(-tau0 / tm)));
  o.c = acc * (al2 / max(acc.w, 1e-5));
  return o;
}`;
export const MBLUR =
  FS +
  /*wgsl*/ `
@group(2) @binding(1) var tM: texture_2d<f32>;
@group(2) @binding(2) var tZ: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let c = vec2i(fc.xy); let mx = vec2i(pu.vw.zw) - 1;
  let c0 = textureLoad(tM, c, 0);
  if (c0.w <= 0.0) {
    var any_ = 0.0;
    for (var k = 0; k < 4; k++) { let o = (vec2i(k & 1, k >> 1u) * 2 - 1) * 2; any_ += textureLoad(tM, clamp(c + o, vec2i(0), mx), 0).w; }
    if (any_ <= 0.0) { return vec4f(0.0); }
  }
  let z0 = max(textureLoad(tZ, c, 0).y, 1.0);
  var acc = vec4f(0.0); var ws = 0.0;
  for (var k = 0; k < 9; k++) {
    let o = select(vec2i((k % 3) - 1, (k / 3) - 1), vec2i((k % 3) - 1, (k / 3) - 1) * 2, ((k % 3) + (k / 3)) % 2 == 0);
    let q = clamp(c + o, vec2i(0), mx);
    let z = textureLoad(tZ, q, 0).y;
    let w = exp(-f32(o.x * o.x + o.y * o.y) * 0.3) / (0.03 + abs(z - z0) / z0);
    acc += textureLoad(tM, q, 0) * w; ws += w;
  }
  return acc / ws;
}`;

export const COMP =
  FS +
  /*wgsl*/ `
@group(2) @binding(1) var tA: texture_2d<f32>;
@group(2) @binding(2) var tB: texture_2d<f32>;
@group(2) @binding(3) var tM: texture_2d<f32>;
@group(2) @binding(4) var tZ: texture_2d<f32>;
@group(2) @binding(5) var tF: texture_2d<f32>;
fn tz(uv: vec2f) -> f32 { return min(textureSampleLevel(tB, sLin, uv, 0.0).x, 6.0); }
fn lobeAt(uv: vec2f) -> vec4f { return textureLoad(tF, clamp(vec2i(uv * pu.vw.zw), vec2i(0), vec2i(pu.vw.zw) - 1), 0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let ip = vec2i(fc.xy); let uv = fc.xy * frame.res.zw;
  var A = textureSampleLevel(tA, sLin, uv, 0.0); var B = textureSampleLevel(tB, sLin, uv, 0.0);
  if (B.y > 0.01 && K_blur() > 0.0) {

    let Lb = lobeAt(uv); let mv = Lb.yz * frame.res.xy; let ml = length(mv);
    let dirb = select(vec2f(0.0, 1.0), mv / max(ml, 1e-4), ml > 0.05);
    let ob = dirb * frame.res.zw * clamp(0.7 + ml, 0.7, 2.5) * K_blur();
    A = A * 0.5 + 0.25 * (textureSampleLevel(tA, sLin, uv + ob, 0.0) + textureSampleLevel(tA, sLin, uv - ob, 0.0));
    B = B * 0.5 + 0.25 * (textureSampleLevel(tB, sLin, uv + ob, 0.0) + textureSampleLevel(tB, sLin, uv - ob, 0.0));
  }

  if (B.x < 0.002 && textureSampleLevel(tM, sLin, uv, 0.0).w < 0.001) { discard; }
  let dep = textureLoad(fDep, ip, 0);
  let z0 = select(60000.0, min(distance(fPosAt(uv, dep), frame.camPos.xyz), 60000.0), dep > 0.0);
  let g = uv * pu.vw.zw - 0.5; let b = floor(g); let f = g - b;
  var M = vec4f(0.0); var mz = 0.0; var ws = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1), f32(k >> 1u)); let q = vec2i(clamp(b + o, vec2f(0.0), pu.vw.zw - 1.0));
    let bw = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 0.02;
    let zz = textureLoad(tZ, q, 0).xy; let m = textureLoad(tM, q, 0);
    let w = bw / (0.02 + abs(zz.y - z0) / z0);
    M += m * w; mz += zz.x * m.w * w; ws += w;
  }
  mz /= max(M.w, 1e-6); M /= ws;
  if (B.x < 0.002 && M.w < 0.002) { discard; }
  var col = vec3f(0.0); var al = 0.0; var front = 0.5;
  if (B.x >= 0.002) {
    let tau = B.x;
    var E = A.r / max(A.w, 1e-5);
    let ch = B.y / tau; let rel = B.z / tau * 20.0; let z = rel + pu.vw.x;

    var shadow = 0.0; var relief = 0.0;
    if (ch > 0.05) {
      let L0 = lobeAt(uv); let px = 1.0 / pu.vw.zw;
      let z0 = select(400.0 - rel - 1.5, L0.x, L0.x > 0.0);
      if (L0.x > 0.0) {
        var acc = vec2f(L0.w, 1.0) * 2.0;
        for (var k = 0; k < 4; k++) { let o = vec2f(f32(k & 1), f32(k >> 1u)) * 2.0 - 1.0; let S = lobeAt(uv + o * px * 0.75); if (S.x > 0.0) { acc += vec2f(S.w, 1.0); } }
        E = mix(E, acc.x / acc.y, saturate(0.6 * K_lobes()) * ch);
      }
      let m2 = frame.res.zw / pPx(z);
      let ld = normalize(vec2f(dot(pRight(), pu.kd.xyz) * 0.8, -max(dot(pUp(), pu.kd.xyz), 0.3)));
      for (var k = 1; k <= 5; k++) {
        let r = 0.2 * f32(k) * (1.0 + 0.25 * f32(k));
        let o = ld * r + vec2f(-ld.y, ld.x) * r * 0.3 * sin(f32(k) * 2.4);
        let S = lobeAt(uv + o * m2);
        if (S.x > 0.0) { shadow += smoothstep(0.2, 1.2, S.x - z0 - 0.4 * r) * (1.0 - smoothstep(4.0, 8.0, S.x - z0)) * (1.15 - 0.15 * f32(k)); }
      }
      shadow = min(saturate(shadow / 2.2) * K_shadow() * mix(1.0, 0.7, ragK()), 1.3) * ch;

      var acc4 = vec4f(0.0);
      for (var k = 0; k < 4; k++) {
        let d = select(0.9, 2.0, k >= 2); let sg = select(1.0, -1.0, (k & 1) == 1);
        let S = textureSampleLevel(tB, sLin, uv + ld * d * sg * m2, 0.0);
        let zr = select(rel - 1.5, S.z / max(S.x, 1e-3) * 20.0, S.x > 0.2);
        acc4[k] = clamp(zr - rel, -4.0, 4.0) / d;
      }

      relief = clamp(((acc4.x - acc4.y) + (acc4.z - acc4.w)) * 0.25, -1.0, 1.0) * ch * K_relief();
    }
    al = 1.0 - exp(-tau * 1.2);
    al = mix(al, smoothstep(0.1, 1.6, tau), K_crisp() * (0.15 + 0.85 * ch));

    let tp = 3.0 * tau;
    E *= mix(K_thin(), 1.05, tp / (tp + 3.0));

    let m2 = frame.res.zw / pPx(z);
    let l2 = normalize(vec2f(dot(pRight(), pu.kd.xyz), -dot(pUp(), pu.kd.xyz)) + vec2f(0.0, -0.2)); let s2 = vec2f(-l2.y, l2.x);
    var up = 0.0; var dn = 0.0;
    for (var k = 0; k < 3; k++) {
      let d = 0.5 + 0.9 * f32(k) * (1.0 + 0.4 * f32(k)); let jx = s2 * (f32(k % 2) * 2.0 - 1.0) * d * 0.35;
      up += tz(uv + (l2 * d + jx) * m2); dn += tz(uv - (l2 * d - jx) * m2);
    }
    let wp = frame.camPos.xyz + (fPosAt(uv, 0.5) - frame.camPos.xyz) * (z / max((frame.viewProj * vec4f(fPosAt(uv, 0.5), 1.0)).w, 1e-3));
    var Y = E;
    Y *= mix(1.0, 1.0 + clamp((dn - up) / (up + dn + 3.0), -1.0, 0.6) * 0.3 * K_form() * mix(1.0, 0.5, smoothstep(0.1, 0.3, pPx(z))), 0.4 + 0.6 * ch);
    Y *= 1.0 - 0.32 * shadow;
    Y *= 1.0 + clamp(relief, -1.0, 0.6) * 0.25;

    Y = select(Y, 0.95 + (Y - 0.95) / (1.0 + (Y - 0.95) * 1.6), Y > 0.95);

    if (ch > 0.05) {
      var ms = B.w / max(B.y, 1e-3); var mw = 1.0;
      for (var k = 0; k < 4; k++) {
        let o = vec2f(f32(k & 1), f32(k >> 1u)) * 2.0 - 1.0;
        let S = textureSampleLevel(tB, sLin, uv + o * 0.7 * m2, 0.0);
        if (S.y > 0.1) { ms += S.w / S.y; mw += 1.0; }
      }
      ms /= mw;
      let nearF = mix(1.0, K_ffold(), farAt(z));
      let g = 1.02 - 0.48 * smoothstep(0.1, 0.9, ms) - 0.1 * min(shadow, 1.0);
      Y *= mix(1.0, g, saturate(ch) * K_fold() * nearF * mix(1.0, 0.75, K_bwhite()) * mix(1.0, K_ragF(), ragK()));
    }

    let dark = 1.0 - smoothstep(0.6, 1.3, Y);
    var tint = mix(vec3f(1.0), mix(vec3f(0.95, 1.0, 1.1), vec3f(0.9, 1.0, 1.2), 0.3 + 0.7 * dark), K_cool());
    var c = fFog(tint * Y * pSky() * K_bright() * 0.8 * mix(1.08, 0.82, farAt(z)) * (1.0 + 0.12 * K_bwhite() * saturate(ch)) * mix(1.0, K_ragY(), saturate(ch) * ragK()), fLight(wp), wp);
    if (K_debug() > 0.5) { c = vec3f(tau * 0.2, ch, 0.0); }
    col = c * al;

    let zr = z * distance(fPosAt(uv, 0.5), frame.camPos.xyz) / max((frame.viewProj * vec4f(fPosAt(uv, 0.5), 1.0)).w, 1e-3);
    front = saturate(K_front() + (zr - mz) / 10.0 + ch * mix(-0.25, 0.4, smoothstep(0.5, 4.0, fLocal(wp).y)));
  }
  col = M.rgb * front + col * (1.0 - M.w * front) + M.rgb * (1.0 - front) * (1.0 - al);
  al = 1.0 - (1.0 - al) * (1.0 - M.w);
  return vec4f(finite3(col), al);
}`;
export const VEL =
  FS +
  /*wgsl*/ `
@group(2) @binding(1) var tB: texture_2d<f32>;
@group(2) @binding(2) var tF: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec2f {
  let uv = fc.xy * frame.res.zw;
  let B = textureSampleLevel(tB, sLin, uv, 0.0);
  if (B.y < 1.2) { discard; }
  let q = min(vec2i(fc.xy) / 2, vec2i(pu.vw.zw) - 1);
  var f = textureLoad(tF, q, 0);
  if (f.x <= 0.0) { f = textureLoad(tF, min(q + vec2i(2, 2), vec2i(pu.vw.zw) - 1), 0); }
  if (f.x <= 0.0) { discard; }
  return f.yz;
}`;
