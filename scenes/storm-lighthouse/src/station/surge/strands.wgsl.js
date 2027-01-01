import { NODE } from './sheets.wgsl.js';

export const LANES = 16,
  PTS = 5,
  RSTR = 3 + PTS;

const RCOM = /* wgsl */ `
const LANES = ${LANES}u; const PTS = ${PTS}u; const RSTR = ${RSTR}u;
`;

export const SGEN =
  NODE +
  RCOM +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: Uni;
@group(1) @binding(1) var<storage, read> N_: array<vec4f>;
@group(1) @binding(2) var<storage, read> IX: array<i32>;
@group(1) @binding(3) var<storage, read> COL: array<vec4f>;
@group(1) @binding(4) var<storage, read> seg: array<u32>;
@group(1) @binding(5) var<storage, read_write> RB: array<vec4f>;
@group(1) @binding(6) var dens: texture_3d<f32>;
@group(1) @binding(7) var nT: texture_3d<f32>;

fn D3(p: vec3f) -> vec4f { return textureSampleLevel(dens, sampClamp, vuv(p), 0.0); }
fn h3(a: u32, b: u32, c: u32) -> vec3f { return vec3f(pcg3(vec3u(a, b, c))) / 4294967295.0; }
//
fn MN(x: f32, te: f32, z: f32, sx: f32, k: f32) -> vec4f { return textureSampleLevel(nT, sampRepeat, vec3f(x * sx, te / 24.0 * k, z), 0.0); }
fn ctr(v: f32, g: f32) -> f32 { return (v - 0.5) * g; }

var<private> bA: u32; var<private> bB: u32; var<private> bC: u32; var<private> bD: u32;
var<private> L4: vec4f; var<private> qq: vec2f;
fn pathAt(a: f32) -> vec3f {
  //
  let f = clamp(vec4f(a) / L4, vec4f(0.0), vec4f(1.0));
  return mix(mix(nkey(bA, f.x), nkey(bB, f.y), qq.x), mix(nkey(bC, f.z), nkey(bD, f.w), qq.x), qq.y);
}
fn nbi(id: u32, s: u32) -> u32 { return u32(max(IX[id * NS + s], 0)) * NST; }

fn landAt(L: f32) -> f32 {
  //
  let top = pathAt(0.0); let bot = pathAt(L);
  var sw = clamp(oceanHeightAt(mix(top, bot, 0.7).xz), -20.0, top.y);
  var a = 0.0; var b = L;
  for (var i = 0; i < 6; i++) { let m = 0.5 * (a + b); if (pathAt(m).y > sw) { a = m; } else { b = m; } }
  sw = clamp(oceanHeightAt(pathAt(b).xz), -20.0, top.y);
  a = max(b - L * 0.3, 0.0); b = min(b + L * 0.3, L);
  for (var i = 0; i < 5; i++) { let m = 0.5 * (a + b); if (pathAt(m).y > sw) { a = m; } else { b = m; } }
  return b;
}
fn pale(c: vec3f, k: f32) -> vec3f { return mix(c, vec3f(luminance(c)), k); }
fn secN(a: f32, L: f32, tn: vec3f, dn: vec3f) -> vec3f {
  let v = pathAt(min(a + 0.03, L)) - pathAt(max(a - 0.03, 0.0));
  return normalize(cross(tn, normalize(v + vec3f(0, -1e-4, 0))) + dn * 1e-3);
}

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let si = g.x / LANES; let k = g.x % LANES;
  if (si >= u32(u.a.z)) { return; }
  let o = g.x * RSTR;
  RB[o] = vec4f(0.0);
  let sg = seg[si]; let id = sg >> 8u; let s = sg & 255u; let s1 = (s + NS - 1u) % NS;
  let c0 = COL[id * 2u]; let c1 = COL[id * 2u + 1u]; let d0 = COL[id * 2u + 2u]; let d1 = COL[id * 2u + 3u];
  let fall = c0.w > 0.5;
  bA = nbi(id, s); bB = nbi(id + 1u, s); bC = nbi(id, s1); bD = nbi(id + 1u, s1);
  let hA = N_[bA]; let hB = N_[bB]; let hC = N_[bC]; let hD = N_[bD];
  if (max(max(hA.x, hB.x), max(hC.x, hD.x)) < 0.03) { return; }
  L4 = vec4f(hA.y, hB.y, hC.y, hD.y);
  //
  let ck = k / 4u; let sub = k % 4u;
  var grp = h3(sg, ck, 5u); var grp2 = h3(sg, ck, 91u);
  let lane = h3(id, k, 11u); let r = h3(sg, k, 23u); let r2 = h3(sg, k, 37u);
  let body = k >= 12u;                          //
  if (body) { qq = vec2f(select(lane.x, r2.x, fall), fract(r.x + lane.y)); }
  else if (fall) { grp = h3(id * 977u + s / 2u, ck, 5u); grp2 = h3(id * 977u + s / 2u, ck, 91u); qq = clamp(vec2f((f32(ck) + grp.x) / 3.0 + (r.x - 0.5) * 0.4, r.y + (grp.y - 0.5) * 0.5), vec2f(-0.2), vec2f(1.2)); }
  else { qq = clamp(grp.xy + (r.xy - 0.5) * 0.5, vec2f(-0.3, -0.3), vec2f(1.3)); }
  let qc = clamp(qq, vec2f(0.0), vec2f(1.0));
  var H = mix(mix(hA, hB, qc.x), mix(hC, hD, qc.x), qc.y);
  H.w = hA.w;
  let gate = mix(N_[bA + 1u].w, N_[bB + 1u].w, qc.x);
  let te = (f32(s) - qq.y) / 10.0;
  let age = fract((u.a.x - te) / 24.0 + 1.5) * 24.0 - 12.0;
  var life = H.y; let amt = H.x; let th = H.z;
  if (amt < 0.03 || age < -0.02 || age > life + 1.0) { return; }
  let dn = vec3f(c0.x, 0.0, c0.y); let tn = vec3f(-c0.y, 0.0, c0.x);
  let along = mix(c0.z, d0.z, qq.x);
  let span = distance(nkey(bA, 0.0), nkey(bB, 0.0));
  let bx = select(mix(c1.w, d1.w, qq.x), mix(N_[bA + 2u].w, N_[bB + 2u].w, qc.x), fall);
  var gainF = select(u.look.y, u.look.y * u.look2.w, fall);
  if (!fall && u.look2.z < 1.0) { if (!body && fract(grp2.x * 7.31) > u.look2.z) { return; } gainF /= sqrt(u.look2.z); }
  //
  let jx = (qq.x - qc.x) * span * tn; let ja = (qq.y - qc.y) * 0.1;
  qq = qc;
  let Ld = normalize(frame.keyDir.xyz * vec3f(1, 0.6, 1) + vec3f(0, 1.0, 0));

  var P: array<vec4f, ${PTS}>;
  var mc = vec2f(along, te); var mlen = 0.0;
  var tone0 = 0.0; var col = vec3f(0.0); var tau = 0.0; var kind = 0.0; var wgt = 1.0; var brk = 0.0;
  let churner = fall && k >= 14u;
  var landed = false;
  if (fall) {
    if (sub > 1u || k == 13u || k == 4u) { return; }
    if (sub == 1u && !body && r2.x > 0.45) { return; }
    if (H.w < 1.5) { life = landAt(H.y); }
    if (life < 0.25) { return; }
    landed = age > life || churner;
  }

  if (fall && !landed) {
    let a0 = max(age, 0.0);
    let pm = pathAt(a0) + jx;
    let toCam = frame.camPos.xyz - pm; let dist = length(toCam); let V = toCam / dist;
    if (dot(-toCam, frame.camFwd.xyz) < 2.0) { return; }
    let fine = !body && sub == 1u;
    let lvl = select(grp.z, r2.z, body) * 2.0 - 1.0;
    let rk = step(1.5, c1.y); let loose = mix(c1.y, 0.8, rk); let power = c1.z;
    let br = saturate((age - 0.2 - 0.3 * saturate(amt - 0.4) + 0.2 * loose) / mix(1.2, 1.0, loose)); let gi0 = max(age - 0.5, 0.0);
    let gx = along;
    let nl = MN(gx, te, 0.31, 0.1, 9.0);
    let nm = MN(gx + lvl * 0.2, te, 0.63, 0.3, 14.0);
    let persist = ctr(MN(gx, te, 0.11, 0.1, 6.0).a, 2.4);
    let field = ctr(nl.g, 2.6) * 0.55 + ctr(nl.r, 2.5) * 0.2 + ctr(nm.g, 2.5) * 0.35 + persist * 0.6;
    let edgeK = (1.0 - smoothstep(0.2, 0.7, amt + ctr(nl.a, 0.7))) * 0.6;
    //
    let tear = MN(gx + ctr(nl.a, 1.5), te, 0.47, 0.06, 6.0);
    let seam = smoothstep(0.48, 0.78, tear.a + ctr(tear.r, 0.9)) * smoothstep(0.15, 0.8, age) * (1.3 - 0.4 * saturate(gate));
    //
    let surgeN = MN(gx + ctr(tear.b, 2.0), te, 0.17, 0.04, 8.0); let heave = ctr(surgeN.a, 2.4) + ctr(surgeN.r, 2.0);
    let solid = saturate((amt - 0.55) * 2.0) * saturate(gate + 0.3); let fillv = (mix(0.95, 0.55, br) + 0.1 * solid) * (0.3 + 0.8 * amt) + field * (1.0 - 0.1 * solid) * 1.3 * (1.2 + (1.0 + 0.8 * loose) * br) + heave * (0.35 + 0.5 * smoothstep(0.1, 0.8, age)) + ctr(MN(gx, te, 0.71, 0.06, 9.0).g, 2.6) * 0.5 - edgeK * (0.4 + 0.3 * br) - seam * 1.6;
    var pres = smoothstep(0.2, 0.5, fillv);
    if (fine) { pres = smoothstep(-0.4, 0.2, fillv) * smoothstep(0.25, 0.6, age) * step(0.9 - 0.2 * saturate(gi0), r.z); }
    if (body) { pres = smoothstep(0.15, 0.6, fillv) * 0.7 * (1.0 - 0.7 * br) * smoothstep(0.3, 0.7, amt); }
    if (rk > 0.5 && !fine) { pres *= smoothstep(0.4, 0.6, MN(gx, te, 0.9, 0.02, 2.0).a + 0.15 * (amt - 0.8)); }
    if (pres < 0.03 || sub > 1u || ((k == 4u || k == 13u))) { return; }
    let sc = (0.5 + 0.8 * th) * clamp(0.6 + span * 0.8, 0.7, 1.45);
    let gs = 0.7 + 0.8 * grp2.x;          //
    let dep = select(select(0.35, -0.45, ck == 2u) + (grp.z - 0.5) * 0.3, -0.1, body) + select(0.0, sign(lvl) * 0.5, fine);
    var len = select(0.12 + 0.1 * rk, 0.04 + 0.06 * r.y, fine);
    var wid = select(0.36 * gs * sc * (0.7 + 0.4 * pres) * (1.0 - 0.25 * br * loose), (0.03 + 0.05 * r2.y * r2.y) * 1.3, fine);
    if (body) { len = 0.12; wid = 0.45 * sc; if (rk > 0.5) { return; } }
    let edgeSoft = smoothstep(0.95, 0.35, amt); wid *= (1.0 + 0.35 * edgeSoft) * (1.0 + 0.1 * rk);
    let fanv = (grp2.y - 0.5) * 0.5 + (r2.z - 0.5) * 0.1 + select(0.0, bx * 0.6 + (r.z - 0.5), fine);
    let lead = ((grp2.z - 0.5) * 0.1 * (0.5 + loose) + select(0.0, (r.x - 0.5) * 0.06, fine) + ctr(nl.g, 0.25) + ctr(tear.b, 0.35) + heave * 0.1) * (0.2 + br);
    let nn0 = secN(clamp(a0, 0.03, life - 0.03), life, tn, dn);
    for (var i = 0u; i < PTS; i++) {
      let f = f32(i) / f32(PTS - 1u);
      let ar = age + ja + lead - f * len; let ai = clamp(ar, 0.0, life);
      //
      let pa = pathAt(ai) + jx + (dn * 3.0 + vec3f(0, 0.1, 0)) * max(min(ar, 0.0), -0.25);
      var nn = nn0;
      nn = secN(clamp(ai, 0.03, life - 0.03), life, tn, dn);
      let gi = saturate((ai - 0.15) / 1.0);
      //
      let tb = MN(gx, te + f * len, 0.8, 0.2, 16.0);
      let thk = th * mix(0.25, 1.1, smoothstep(0.0, 0.8, ai));
      let g2i = max(ai - 0.35, 0.0) * (0.5 + loose); var off = (tn * (r2.y - 0.5 + bx) + nn * (r.z - 0.5)) * g2i * select(0.5, 1.4, fine) * sc + nn * (dep * thk + ctr(tb.r, 1.4) * sc * gi) + tn * (fanv * gi * gi * 1.6 * sc + ctr(tb.g, 0.5) * sc * gi + ctr(tear.g, 1.8) * gi * sc + bx * heave * 0.7 * gi + bx * gi * 0.5) + nn * heave * 0.3 * gi;
      if (fine) { off += vec3f(WINDV.x, 0.0, WINDV.y) * gi * gi * 0.8 * r.z; }
      let prof = select(1.0 + 0.25 * clamp(heave, -1.0, 1.0), mix(1.15, 0.5, f), fine) * mix(0.6, 1.0, smoothstep(-0.2, 0.3, ar)) * (1.0 + 0.3 * smoothstep(0.7, 1.0, ai / life));
      P[i] = vec4f(pa + off, wid * prof);
    }
    let rn = normalize(tn * bx * 1.2 + nn0 * (dep + 0.35) + vec3f(0, 0.3, 0));
    let rnd0 = tn * bx * (th * 1.5) + nn0 * dep * th;
    wgt = exp(clamp(dot(rnd0, V) / (0.2 + th * 0.4), -2.0, 1.5) * 2.0);
    let sh = max(keyVis(pm + rn * 0.6), 0.25);
    let outer = saturate(length(vec2f(bx, dep)));
    let crest = saturate(0.5 + field * 1.4 + (grp2.x - 0.5) * 0.5);
    let cn = MN(gx + ctr(nl.a, 2.0), te, 0.9, 0.07, 10.0); let clrn = ctr(cn.r, 4.0) + ctr(cn.a, 1.5);
    var air = 0.65 + 0.45 * br + (crest - 0.5) * 1.1 + outer * 0.2 + clrn * 0.55 - 0.25 * saturate((th - 0.4) * 2.0) * (1.0 - br);
    air = saturate(air * (1.3 - 0.6 * u.look2.x));
    if (fine) { air = max(air, 0.85); }
    if (body) { air = max(air * 0.75, 0.35); }
    let form = 0.7 + 0.55 * saturate(dot(rn, Ld) * 0.8 + 0.5);
    let mass = ctr(MN(gx, te, 0.23, 0.08, 16.0).r, 3.5);
    col = pale(waterLight(pm, normalize(rn + tn * mass * 0.8), V, 1.0, 1.0, sh, air, 1.0 - saturate(th)), 0.45) * u.look.x * 1.25; tone0 = (form - 1.0) * 0.9 + (crest - 0.55) * 0.6 + mass * 0.4 + select(0.0, -0.15, body) + (power - 1.0) * 0.3 - 0.1;
    //
    let mac = MN(gx + ctr(nl.a, 2.0) + dep * 0.6, te, 0.57, 0.035, 10.0);
    let macv = ctr(mac.a, 3.2) + ctr(mac.r, 2.5);
    let rib = ctr(MN(gx + ctr(mac.b, 1.5), te, 0.83, 0.07, 6.0).a, 3.0);
    let dens = saturate(0.62 + macv * 0.7 + rib * 0.5 - abs(bx) * 0.3);
    let ldir = dot(normalize(vec3f(frame.keyDir.x, 0.0, frame.keyDir.z) + 1e-4), tn);
    tone0 += (dens - 0.6) * 1.15 - 0.12 * rk + bx * ldir * 0.35 - 0.06 + dep * 0.15;
    col *= mix(vec3f(0.8, 0.84, 0.85), vec3f(1.0), dens);
    tau = select(select(1.5, 1.5, fine), 0.9, body) * mix(mix(0.7, 1.7, dens), mix(0.4, 1.0, dens), rk) * mix(0.55, 1.1, smoothstep(0.25, 0.85, amt)) * smoothstep(0.25, 0.5, life) * pres * clamp(0.25 + 0.75 * power, 0.4, 1.3) * mix(1.0, 0.6, br * loose) * mix(0.55, 1.0, air) * smoothstep(0.0, 0.1 + 0.1 * r.z + 0.25 * rk, age) * (1.0 - smoothstep(life - 0.15, life, age));
    if (body) { wgt *= 0.25; }
    kind = select(1.0, 3.0, fine); brk = select(min(br * (1.0 - 0.5 * solid), 0.95), br + 10.0, body); mlen = len;
  } else if (fall) {
    //
    let ca = age - life;
    let cl = 0.6 + 0.2 * grp.x;
    if (ca < 0.0 || ca > cl || (!churner && (sub > 1u || body || ck > 1u))) { return; }
    let f = ca / cl;
    let pe = pathAt(life) + jx;
    let toCam = frame.camPos.xyz - pe; let V = normalize(toCam);
    let drop = saturate(life / 1.2);
    if (!churner && r2.z > c1.z - 0.5) { return; }
    let E = (0.8 + th * 1.3) * (0.5 + 0.7 * drop) * saturate(amt * 1.4) * c1.z;
    let lump = MN(along, te, 0.5, 0.12, 12.0);
    let hop = saturate(ctr(lump.r, 2.5) + 0.55 + (grp2.x - 0.5) * 0.5);
    let an = (grp.y - 0.5) * 3.4 + bx * 0.7 + (r.x - 0.5) * 0.6;
    let dir = dn * cos(an) + tn * sin(an);
    let splash = !churner && sub == 0u; if (splash && grp.z < 0.75) { return; }
    let hs = select(0.8 + 2.4 * grp2.y, 1.2 + 1.8 * r2.y, splash) * (0.6 + 0.5 * E) * (0.8 + 0.4 * r.y);
    let up = select(0.4 * hop * hop, (0.25 + 0.5 * hop) * (0.5 + drop), splash) * (0.5 + 0.6 * E) * (0.7 + 0.6 * r2.z);
    var base = pe + tn * (r2.x - 0.5) * th * 1.5 + dn * (r.z - 0.5) * th;
    let wid = select(0.3 + 0.3 * r2.x, 0.08 + 0.1 * r2.x, splash) * (0.6 + 0.5 * E) * select(0.7 + 0.8 * f, 1.0, splash);
    let tl = select(0.35, 0.07, splash);
    let onSea = H.w < 1.5;
    for (var i = 0u; i < PTS; i++) {
      let q = f32(i) / f32(PTS - 1u);
      let t = max(ca - q * tl, 0.0); let ff = t / cl;
      let rr = hs * (1.0 - exp(-t * 2.5)) / 1.5;
      let hh = select(up * sin(min(ff * 1.4 + 0.1, 1.0) * 3.1416) * 0.9, up * 4.0 * ff * (1.0 - ff), splash);
      var pp = base + dir * rr;
      P[i] = vec4f(pp + vec3f(0, hh, 0), wid * mix(1.0, select(0.85, 0.4, splash), q));
    }
    if (onSea) { let dy = oceanHeightAt(P[0].xz) - pe.y - 0.1; for (var i = 0u; i < PTS; i++) { P[i].y += clamp(dy, -1.5, 1.5); } }
    let sh = max(keyVis(base + vec3f(0, 0.8, 0)), 0.25);
    let nrm = normalize(dir * 0.5 + vec3f(0, 1, 0));
    col = pale(fLight(base, nrm, V, 0.8, 1.0, sh), 0.4) * u.look.x * 1.25; tone0 = (hop - 0.5) * 0.4;
    tau = 1.1 * saturate(amt * 1.5) * clamp(c1.z * c1.z, 0.3, 1.4) * saturate(0.3 + hop) * smoothstep(0.0, 0.1, f) * (1.0 - smoothstep(0.35, 1.0, f));
    kind = select(4.0, 5.0, splash); brk = 0.1 + 0.9 * f; wgt = 1.5 + up;
  } else {
    if (age < 0.0 || age > life + 0.1) { return; }
    let a0 = min(age, life);
    let pm = pathAt(a0) + jx;
    let toCam = frame.camPos.xyz - pm; let V = normalize(toCam);
    if (dot(-toCam, frame.camFwd.xyz) < 2.0) { return; }
    let vel0 = pathAt(min(a0 + 0.03, life)) - pathAt(max(a0 - 0.03, 0.0));
    let vd = vel0 / max(length(vel0), 1e-3);
    var nn = normalize(cross(tn, vd) + dn * 1e-3);
    let fine = !body && (sub >= 2u);
    let lvl = grp.z * 2.0 - 1.0 + (r2.x - 0.5) * 0.6;
    let br = saturate((age - 0.35) / 1.1); let down = smoothstep(1.0, -5.0, vel0.y / 0.06);
    let nl = MN(along, te, 0.21, 0.06, 14.0);
    let nm = MN(along, te, 0.71 + lvl * 0.1, 0.14, 30.0);
    let field = ctr(nl.r, 3.0) * 0.6 + ctr(nl.g, 2.0) * 0.35 + ctr(nm.r, 2.8) * 0.45 + (grp2.x - 0.5) * 0.2;
    let fillv = mix(0.75, 0.4, br) * (0.45 + amt) + field * (1.1 + 0.6 * br) - 0.25 * down * br;
    var pres = smoothstep(0.15, 0.55, fillv);
    if (fine) { pres = smoothstep(-0.3, 0.3, fillv); }
    if (pres < 0.03 || k >= 13u || sub == 3u) { return; }
    let sc = 0.8 + th;
    let gs = 0.6 + 1.1 * grp2.x * grp2.x;
    //
    let fg = MN(along, te, 0.55, 0.09, 6.0);
    let lead = (ctr(fg.r, 0.45) + ctr(nl.a, 0.2) + (grp2.z - 0.5) * 0.06) * smoothstep(0.2, 1.0, age) + (r.x - 0.5) * 0.04;
    //
    let kick = ctr(fg.g, 5.0) * 0.7 + ctr(fg.a, 6.0) + (grp2.z - 0.5) * 1.2 + select(0.0, 1.5 * r.y, fine);
    var len = select((0.09 + 0.08 * r.y) * (0.7 + 0.5 * gs), 0.04 + 0.06 * r.y, fine);
    var wid = select((0.15 + 0.18 * r2.y) * gs * sc * (0.7 + 0.5 * pres), (0.06 + 0.1 * r2.y * r2.y), fine);
    if (body) { wid = 0.38 * sc; len = 0.12; }
    let dep = select(lvl, lvl * 0.4, body);
    let spread = ((grp2.y - 0.5) * 1.6 + (r.z - 0.5) * 0.7 + ctr(nm.a, 1.2)) * select(1.0, 1.6, fine);
    let rise = kick;
    for (var i = 0u; i < PTS; i++) {
      let f = f32(i) / f32(PTS - 1u);
      let ai = clamp(age + ja + lead - f * len, 0.0, life);
      let gi = saturate((ai - 0.2) / 1.3);
      let pa = pathAt(ai) + jx;
      let tk = max(ai - 0.4, 0.0); var off = nn * dep * th * (0.8 + 0.8 * gi) + tn * spread * gi + vec3f(0, rise * tk * max(1.0 - 0.6 * tk, 0.0), 0) + dn * rise * 0.5 * tk;
      if (fine) { off += vec3f(WINDV.x, -0.3, WINDV.y) * gi * gi * r.y; }
      P[i] = vec4f(pa + off, wid * select(mix(1.15, 0.5, f), 1.0, body));
    }
    let pe = P[1].xyz;
    wgt = exp(clamp(dot(pe - pm, V) / (0.5 + th), -2.0, 1.5) * 1.8);
    let e = 1.3;
    let gr = vec3f(D3(pe + vec3f(e, 0, 0)).x - D3(pe - vec3f(e, 0, 0)).x, D3(pe + vec3f(0, e, 0)).x - D3(pe - vec3f(0, e, 0)).x, D3(pe + vec3f(0, 0, e)).x - D3(pe - vec3f(0, 0, e)).x);
    let dd = D3(pe);
    let rn = normalize(-gr / (length(gr) + 0.2) + nn * dep * 0.6 + vec3f(0, 0.4, 0) + V * 0.2);
    let sh = max(keyVis(pe), 0.25) * mix(0.5, 1.0, dd.y);
    let vis = saturate(0.5 * dd.z + 0.5 * dd.y);
    let crest = saturate(0.5 + field * 1.3);
    var air = saturate((0.7 + 0.5 * br + (crest - 0.5) * 0.9 + 0.15 * dep) * (1.3 - 0.6 * u.look2.x));
    if (fine) { air = max(air, 0.9); }
    let form = 0.75 + 0.45 * saturate(dot(rn, Ld) * 0.8 + 0.4);
    col = pale(waterLight(pe, rn, V, 1.0, mix(0.7, 1.1, vis), sh, air, 1.0 - saturate(th)), 0.3) * u.look.x * 0.9; tone0 = (form - 0.95) * 1.2 + (crest - 0.55) * 0.45 + (grp2.y - 0.5) * 0.25 + (vis - 0.6) * 0.35;
    tau = select(select(1.8, 2.2, fine), 1.2, body) * pres * smoothstep(0.05, 0.3, age) * (1.0 - smoothstep(life - 0.4, life, age)) * (1.0 - 0.4 * down);
    if (body) { tau *= 1.0 - 0.6 * br; }
    kind = select(2.0, 3.0, fine); brk = max(br, 0.35); mlen = len; mc.x += grp.z * 20.0; mc.y = te - lead;
  }
  tau *= gainF;
  if (tau < 0.01) { return; }
  RB[o] = vec4f(col, tau);
  RB[o + 1u] = vec4f(r.z * 7.0 + lane.x * 3.0, kind + 0.45 + clamp(tone0, -0.6, 0.6) * 0.6, wgt, brk);
  { let v0 = normalize(P[2].xyz - frame.camPos.xyz); let sd0 = cross(v0, P[0].xyz - P[4].xyz + vec3f(0, -1e-3, 0)); RB[o + 2u] = vec4f(mc, mlen, select(1.0, -1.0, dot(sd0, tn) < 0.0) + select(0.0, 10.0, !fall)); }
  for (var i = 0u; i < PTS; i++) { RB[o + 3u + i] = P[i]; }
}`;
const SCOM =
  RCOM +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: Uni;
@group(2) @binding(1) var<storage, read> RB: array<vec4f>;
@group(2) @binding(2) var grainT: texture_2d<f32>;
@group(2) @binding(3) var flowT: texture_2d<f32>;
struct RV { @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) q: vec4f, @location(2) @interpolate(flat) m: vec4f, @location(3) e: vec4f, @location(4) w: vec3f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> RV {
  var o: RV; o.pos = vec4f(2, 2, 2, 1);
  let b = ii * RSTR; let c = RB[b];
  if (c.a <= 0.0) { return o; }
  let i = vi >> 1u; let sx = f32(vi & 1u) * 2.0 - 1.0;
  let P = RB[b + 3u + i]; let A = RB[b + 3u + max(i, 1u) - 1u]; let B = RB[b + 3u + min(i + 1u, PTS - 1u)];
  let H0 = RB[b + 3u].xyz; let H1 = RB[b + 2u + PTS].xyz;
  let toC = P.xyz - frame.camPos.xyz; let z = dot(toC, frame.camFwd.xyz); let vd = normalize(toC);
  var ax = A.xyz - B.xyz;
  if (dot(ax, ax) < 1e-6) { ax = H0 - H1; }
  let ap = ax - vd * dot(ax, vd);
  let f = f32(i) / f32(PTS - 1u);
  let dirv = normalize(ap + vec3f(0, -0.01, 0) + frame.camUp.xyz * -0.004);
  let sd = normalize(cross(vd, dirv));
  let px = 2.0 * max(z, 1.0) * frame.camRight.w * frame.resolution.w;
  let r = max(P.w, px * 1.1);
  let tot = distance(H0, H1);
  //
  let ext = select(0.0, select(-1.0, 1.0, i == 0u), i == 0u || i == PTS - 1u) * RB[b + 4u].w;
  let e = RB[b + 2u];
  o.pos = frame.viewProj * vec4f(P.xyz + sd * sx * r * 1.15 + dirv * ext, 1.0);
  o.c = vec4f(c.rgb, c.a * (P.w / r));
  o.q = vec4f(sx, (clamp(f, 0.0, 1.0) * tot + (select(0.0, select(1.0, -1.0, i == 0u), i == 0u || i == PTS - 1u) + 1.0) * RB[b + 4u].w) / (tot + 2.0 * RB[b + 4u].w + 1e-4), z, r);
  o.m = RB[b + 1u];
  let ld = normalize(frame.keyDir.xyz * 0.6 + vec3f(0, 1, 0));
  o.e = vec4f(clamp(tot / max(RB[b + 4u].w, 0.01), 0.0, 40.0), dot(sd, ld), log2(max(px / max(RB[b + 4u].w, 0.03), 1e-3)), px);
  //
  let isTh = e.w > 5.0; let sg = select(e.w, e.w - 10.0, isTh);
  o.w = vec3f(e.x + sx * r * 1.15 * sg, e.y + f * e.z - ext * 0.12, select(0.0, 1.0, isTh));
  return o;
}
struct Fr { T: f32, shade: f32, tone: f32 };
fn frag(i: RV) -> Fr {
  let z = i.q.z; let r = i.q.w;
  let dd = linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0)) - z;
  let df = saturate((dd + r * 0.2) / (0.15 + r * 0.8));
  if (df <= 0.0) { discard; }
  let kind = floor(i.m.y); let tone0 = (fract(i.m.y) - 0.45) / 0.6; let back = i.m.w > 5.0; let br = i.m.w % 10.0; let f = i.q.y; let x = i.q.x;
  let asp = i.e.x;
  //
  //
  let L = asp + 2.0; let y = f * L;
  let tailL = select(max(1.0, L * 0.6), max(1.0, L * 0.4), kind == 1.0);
  let dy = max(max(1.15 - y, 0.0) * 1.0, max(y - (L - tailL), 0.0) / tailL);
  let across = saturate(1.0 - (x * x * 1.0 + dy * dy));
  let env = 1.0;
  let seed = vec2f(i.m.x * 0.731, fract(i.m.x * 1.37) * 3.17 + i.m.x);
  //
  let sc = select(0.09, 0.16, kind == 2.0);
  let uv = vec2f(x * sc, f * L * 0.5 * sc * select(0.35, 0.6, kind == 2.0)) + seed;
  let lod = max(i.e.z + log2(sc * 1024.0) - 0.3, 0.0);
  var relit = 0.0; var shared_ = 0.0; var tex: f32; var tex2: f32; var dots: f32;
  if (kind == 4.0) {
    let cuv = vec2f(x, f * 2.0 * min(asp, 3.0)) * 0.12 + seed;
    let n1 = textureSampleLevel(grainT, sampRepeat, cuv, max(i.e.z + 6.0, 0.0));
    let n2 = textureSampleLevel(grainT, sampRepeat, cuv * 2.3 + 0.4, max(i.e.z + 7.2, 0.0));
    tex = n1.r * 0.5 + textureSampleLevel(flowT, sampRepeat, cuv, max(i.e.z + 7.0, 0.0)).g * 0.5; tex2 = n2.r; dots = n1.g + n2.b;
  } else if (kind == 5.0 || kind == 3.0) {
    let n1 = textureSampleLevel(flowT, sampRepeat, uv, lod);
    let n2 = textureSampleLevel(flowT, sampRepeat, uv * 2.1 + 0.37, lod + 1.0);
    let g1 = textureSampleLevel(grainT, sampRepeat, vec2f(uv.y, uv.x) * 1.3, max(lod - 0.6, 0.0));
    tex = n1.g; tex2 = n2.g * 0.6 + g1.r * 0.4; dots = g1.g + g1.b * 0.6;
  } else {
    let th2 = i.w.z > 0.5;
    let ks = select(vec2f(1.0 / 3.6, 44.0 / 24.0), vec2f(1.0 / 4.0, 36.0 / 24.0), th2);
    let m = i.w.xy * ks;
    let l2 = max(log2(i.e.w * ks.x * 1024.0) - 0.2, 0.0);
    let n1 = textureSampleLevel(flowT, sampRepeat, m, l2);
    let n2 = textureSampleLevel(flowT, sampRepeat, m * vec2f(2.3, 2.0) + 0.37, l2 + 1.2);
    let g1 = textureSampleLevel(grainT, sampRepeat, vec2f(m.y, m.x), max(l2 - 1.3, 0.0));
    let g2 = textureSampleLevel(grainT, sampRepeat, m * vec2f(2.0, 3.0) + 0.2, max(l2 + 0.3, 0.0));
    let n0 = textureSampleLevel(flowT, sampRepeat, m * vec2f(0.37, 0.5) + 0.61, max(l2 - 1.2, 0.0)); tex = select(n1.r * 0.08 + n1.g * 0.3 + g1.r * 0.14 + (n0.r * 0.15 + n0.g * 0.45 + n0.a * 0.4) * 0.5, n1.g * 0.7 + n0.g * 0.3, th2);
    tex2 = select(n2.g * 0.6 + n1.b * 0.4, n2.g * 0.6 + g2.r * 0.4, th2);
    dots = g1.g + g2.b * 0.7;
    shared_ = 1.0;
    let lo2 = vec2f(sign(i.e.y) * 0.03, -0.03);
    let n3 = textureSampleLevel(flowT, sampRepeat, m + lo2 * 0.6, l2); relit = select((n1.r - n3.r) * 0.4 + (n1.g - n3.g) * 1.0, n1.g - n3.g, th2) * 0.6;
  }
  let shell = across * env;
  let tk = select(1.0, 0.6, kind != 4.0); let t = ((tex - 0.5) * 2.6 + (tex2 - 0.5) * 1.6) * tk * select(1.3, 1.2, kind == 1.0);
  var fld = shell * 1.2 + t * (0.7 + 0.5 * br) - 0.4 - 0.15 * br;
  var soft = select(0.22, 0.4, kind == 4.0);
  if (kind == 1.0) {
    fld = shell * 0.9 + 0.15 + t * (1.2 + 1.0 * br) - 0.12 - 0.5 * br; soft = 0.7;
    if (back) { fld += 0.35; soft = 0.5; }
  }
  if (kind == 4.0) { fld = shell * 1.2 + t * 1.6 - 0.45 - 0.6 * br + 0.25; soft = 0.65; }
  if (kind == 2.0) { fld = shell * 1.2 + t * (1.2 + 0.6 * br) - 0.5 - 0.25 * br; }
  let body = smoothstep(0.0, soft, fld);
  let fringe = smoothstep(-0.6, -0.05, fld) * smoothstep(0.25, 0.8, dots) * (1.0 - body) * br;
  let inner = saturate(0.85 + t * 0.5);
  let T = min((body * inner + fringe * 0.8) * smoothstep(0.0, 0.2, shell) * df * i.c.a, 5.0);
  if (T < 0.004) { discard; }
  let shade = 1.0 + x * i.e.y * 0.4 + (0.35 - f) * select(0.3, 0.0, kind == 1.0);
  let tone = clamp(tone0 + t * 0.5 + clamp(relit * 4.0, -0.35, 0.35) + select((0.3 - f) * 0.35, 0.0, kind == 1.0), -0.7, 0.5);
  return Fr(T, shade, tone);
}`;

export const SFRONT =
  SCOM +
  /* wgsl */ `
@fragment fn fs(i: RV) -> @location(0) vec4f {
  if (i.c.a < 0.6) { discard; }
  let F = frag(i); if (F.T < 0.45) { discard; }
  return vec4f(i.q.z, 0, 0, 1);
}`;
export const SDRAW =
  SCOM +
  /* wgsl */ `
@group(2) @binding(4) var frontT: texture_2d<f32>;
struct SO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(i: RV) -> SO {
  let F = frag(i); let z = i.q.z;
  let z0 = textureLoad(frontT, vec2i(i.pos.xy), 0).x;
  let w = F.T * (0.08 + exp(-max(z - z0, 0.0) / (0.35 + z * 0.004))) * sqrt(clamp(i.m.z, 0.2, 5.0));
  return SO(vec4f(min(i.c.rgb * F.shade, vec3f(8.0)) * w, F.T), vec4f(w, z * w * 0.01, F.tone * w, 0.0));
}`;

export const STEX = /* wgsl */ `
@group(1) @binding(0) var outT: texture_storage_2d<rgba16float, write>;
fn hh2(i: vec2i, per: vec2i, s: u32) -> vec3f { let w = ((i % per) + per) % per; return vec3f(pcg3(vec3u(vec2u(w), s))) / 4294967295.0; }
fn g2(p: vec2f, per: vec2i, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r = array<f32, 4>();
  for (var k = 0; k < 4; k++) { let o = vec2i(k & 1, k >> 1); r[k] = dot(normalize(hh2(i + o, per, s).xy - 0.5 + 1e-3), f - vec2f(o)); }
  return mix(mix(r[0], r[1], w.x), mix(r[2], r[3], w.x), w.y);
}
fn f2(uv: vec2f, per: vec2i, oct: i32, s: u32) -> f32 { var a = 0.5; var r = 0.0; var q = per; for (var i = 0; i < 6; i++) { if (i >= oct) { break; } r += a * g2(uv * vec2f(q), q, s + u32(i)); q *= 2; a *= 0.55; } return r; }
fn drops(uv: vec2f, per: vec2i, s: u32, stretch: f32) -> f32 {
  let p = uv * vec2f(per); let i = vec2i(floor(p)); let f = fract(p); var m = 0.0;
  for (var y = -3; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let h = hh2(i + o, per, s);
    let c = f - vec2f(o) - h.xy; let rad = 0.35 + 0.5 * h.z * h.z + 0.1;
    let yy = select(c.y, c.y / stretch, c.y > 0.0);
    let d = length(vec2f(c.x, yy)) / rad;
    m = max(m, saturate(1.0 - d) * (0.6 + 0.6 * h.z));
  } }
  return m;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / 1024.0;
  let w = vec2f(f2(uv, vec2i(4), 4, 3u), f2(uv, vec2i(4), 4, 13u));
  let q = uv + w * vec2f(0.06, 0.1);
  let ridge = f2(q, vec2i(10, 2), 5, 21u) * 2.4;
  let d1 = drops(q, vec2i(10, 10), 5u, 3.0); let d2 = drops(q + 0.3, vec2i(22, 22), 6u, 2.5);
  let R = saturate(0.5 + ridge * 0.9 + (d1 - 0.35) * 0.7 + (d2 - 0.35) * 0.35);
  let q2 = uv + w * 0.14;
  let b1 = drops(q2, vec2i(7, 7), 7u, 1.6); let b2 = drops(q2, vec2i(15, 15), 8u, 1.5); let b3 = drops(q2, vec2i(34, 34), 9u, 1.4);
  let fb = f2(q2, vec2i(6), 6, 31u);
  let G = saturate(0.5 + (b1 * 0.5 + b2 * 0.35 + b3 * 0.25 - 0.42) * 1.3 + fb * 1.3);
  let B = saturate(0.5 + f2(q, vec2i(32, 16), 4, 41u) * 2.4);
  let A = saturate(0.5 + f2(uv + w * 0.2, vec2i(4, 2), 4, 51u) * 2.4);
  textureStore(outT, g.xy, vec4f(R, G, B, A));
}`;
