export const CHUNK = 64;
export const COMMON = /* wgsl */ `
struct BgU { a: vec4f, b: vec4f };
// a: cards, gain, cover, snow   b: mode, form contrast, dusting, 0
struct BgIn { i: u32, s: u32, keep: f32, fade: f32, lo: f32, hi: f32, lv: f32, hw: f32 };
struct BgCard { o: vec4f, x: vec4f, y: vec4f, z: vec4f, a0: vec4f, a1: vec4f, d0: vec4f, d1: vec4f, sn: vec4f, air: vec4f, n: vec4f, k: vec4f };
// o origin, scale   x, y, z axes (y full length)   a0/a1 ambient at root and tip   d0/d1 sun   sn snow light, amount   air
// x.w opacity  y.w width  z.w level  a0.w lo  a1.w hi  d0.w vis  d1.w seed  air.w kind  n crown normal
@group(2) @binding(12) var<uniform> bgU: BgU;
`;

const OWN = /* wgsl */ `
  let ca = unpack4x8unorm(g.c.x); let ao = ca.a;
  var alb = ca.rgb * ca.rgb;
  let cc = ipos(I, A.f.xyz);
  var n = normalize((P - cc) / vec3f(1.0, 1.6, 1.0) + vec3f(0, 0.3, 0));
  let selfV = dot(unpack4x8unorm(g.c.z).xyz, visW(I));
  let vis = tCrownVis(I, P, selfV);
  let isW = smoothstep(0.2, 0.4, alb.g);
  alb = tRigAlb(alb * mix(tintOf(I, con), vec3f(1.0), isW), con);
  let amb = crownAmb(P, normalize(n + vec3f(0, 0.5, 0)));
  let L = frame.sunDir.xyz; let c = dot(V, L); let ph = acos(clamp(c, -1.0, 1.0));
  let lam = (sin(ph) + (PI - ph) * c) / PI;
  let side = saturate(dot(n, L) * 0.5 + 0.5);
  let E0 = tSun() * (1.0 - I.e.z * U.e.w) * tCalm(P);
  let E = E0 * mix(tRigSun(P), min(tRigSun(P), vec3f(1.0)), isW);
  var cd = alb * E * crownK(c, lam, side, con) * mix(1.0, 0.45, isW) + E * crownSheen(c, con);
  let occ = mix(0.5, 1.25, ao * ao);
  o.d = cd * vis; var am = alb * amb * occ;
  o.sn = vec4f(0.0);
  if (con > 0.5) {
    let up = normalize(vec3f(n.x, 1.2, n.z));
    o.sn = vec4f(vec3f(0.88, 0.9, 0.94) * (E0 * min(tRigSun(P), vec3f(1.0)) * vis * (0.08 + 0.4 * saturate(dot(up, L) + 0.25)) / PI + crownAmb(P, up) * mix(0.4, 1.0, ao)), U.d.x);
  }
  let aq = tAirLT(P);
  o.air = aq.rgb;
  o.d = (o.d + am) * aq.w; o.sn = vec4f(o.sn.rgb * aq.w, o.sn.w);
`;
export function cardLight(src) {
  const f = src.indexOf('fn strandV('),
    end = f < 0 ? -1 : src.indexOf('\n}', f);
  const fn = end < 0 ? '' : src.slice(f, end);
  const at = fn.lastIndexOf('o.pos = frame.viewProj'),
    i = at < 0 ? -1 : fn.indexOf('let ca = ', at),
    j = fn.lastIndexOf('return o;');
  if (i < 0 || j < i) return null;
  const body = fn.slice(i, j);
  return /\bvar am\b/.test(body) && /\bvis\b/.test(body) && /\bn\b/.test(body) && !/\breturn\b/.test(body)
    ? body
    : null;
}
export const lightOf = (body) => /* wgsl */ `
@group(2) @binding(13) var<storage, read> bgIn: array<BgIn>;
@group(2) @binding(14) var<storage, read_write> bgOut: array<BgCard>;
struct BgO0 { pos: vec4f, uv: vec4f, d: vec3f, k: vec4f, air: vec3f, sn: vec4f, fx: vec4f };
struct BgL { am: vec3f, cd: vec3f, sn: vec3f, air: vec3f, vis: f32, n: vec3f, amt: f32 };
fn bgLight(I: Inst, A: Arch, g: Strand, D: Draw, pa: vec3f, pb: vec3f, u: f32) -> BgL {
  var o: BgO0;
  let q = vec2f(u, 0.0);
  let tpl = g.c.y & 255u; let sw = f32((g.c.y >> 8u) & 255u) / 255.0; var gain = f32(g.c.y >> 24u) / 255.0 * 4.0;
  var kw = vec2f(1.0);
  let con = A.e.z;
  let a0 = ipos(I, g.a.xyz); let b0 = ipos(I, g.b.xyz);
  let d = pb - pa; let T = d / max(length(d), 1e-5);
  let P = mix(pa, pb, q.x);
  let tc = frame.camPos.xyz - P; let dist = length(tc); let V = tc / dist;
  let vz = max(dot(-tc, frame.camFwd.xyz), 0.1); let pxW = vz * U.a.x;
  let m = sMode(g);
  var S = cross(T, V); let sl = length(S); S = select(vec3f(1, 0, 0), S / max(sl, 1e-5), sl > 1e-3);
  if (m >= 2u) { let F = irot(I, unpack4x8snorm(g.c.w).xyz); S = F; }
  var r = mix(g.a.w, g.b.w, q.x) * I.a.w;
  var X = P;
  let fade = D.fade;
  o.k = vec4f(f32(tpl), 1.0, 0.6, con);
  ${body || OWN}
  let bgA = clamp(am * aq.w, vec3f(0.0), max(o.d, vec3f(0.0)));
  return BgL(bgA, max(o.d - bgA, vec3f(0.0)), o.sn.rgb, o.air, vis, n, o.sn.w);
}
@compute @workgroup_size(64) fn bgPrep(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= u32(bgU.a.x)) { return; }
  let B = bgIn[i]; let g = strands[B.s]; let I = insts[B.i]; let A = archs[u32(I.c.w)];
  let sw = f32((g.c.y >> 8u) & 255u) / 255.0; let gain = f32(g.c.y >> 24u) / 255.0 * 4.0;
  let rank = f32((g.c.y >> 16u) & 255u) / 255.0;
  var kw = vec2f(1.0);
  if (B.keep < 0.999) { kw = vec2f(saturate((B.keep - rank) / (0.25 * B.keep + 0.02) + 0.5), 1.0 / max(B.keep, 0.05)); }
  let a0 = ipos(I, g.a.xyz); let b0 = ipos(I, g.b.xyz);
  let pa = a0 + sway(a0, sw * 0.6, frame.camPos.w, I.c.x); let pb = b0 + sway(b0, min(1.0, sw * 1.3), frame.camPos.w, I.c.x);
  let grow = min(pow(kw.y, 0.24), 1.3);
  let d = pb - pa; let len = max(length(d), 1e-4); let T = d / len;
  let m = sMode(g);
  let h = f32((B.s * 2654435761u + B.i * 40503u) >> 16u) / 65536.0;
  var S: vec3f; var Z: vec3f;
  if (m >= 2u) {
    S = normalize(irot(I, unpack4x8snorm(g.c.w).xyz));
    S = normalize(S - T * dot(S, T));
    Z = cross(S, T); if (Z.y < 0.0) { Z = -Z; }
    if ((m & 1u) == 1u) { S = -S; }
  } else {
    // a fixed frame, so the bough holds still as the eye moves
    let u = normalize(cross(T, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(T.y) > 0.95)));
    let v = cross(T, u); S = u * cos(h * 6.283) + v * sin(h * 6.283); Z = cross(S, T);
  }
  let wx = g.a.w * I.a.w / B.hw * grow;
  let D = Draw(B.i, 1.0, B.keep, 1.0);
  let l0 = bgLight(I, A, g, D, pa, pb, 0.0); let l1 = bgLight(I, A, g, D, pa, pb, 1.0);
  let thick = gain * min(kw.y / (grow * grow), 1.2) * (1.0 - I.e.w);
  let fade = B.fade * kw.x;
  var c: BgCard;
  c.o = vec4f(pa - d * 0.5 * (grow - 1.0), len * grow);
  c.x = vec4f(S * wx, fade); c.y = vec4f(d * grow, clamp(thick, 0.3, 1.6) * bgU.a.z); c.z = vec4f(Z * len * grow, B.lv);
  c.a0 = vec4f(l0.am * bgU.a.y, B.lo); c.a1 = vec4f(l1.am * bgU.a.y, B.hi);
  c.d0 = vec4f(l0.cd * bgU.a.y, 0.5 * (l0.vis + l1.vis)); c.d1 = vec4f(l1.cd * bgU.a.y, h);
  c.sn = vec4f(0.5 * (l0.sn + l1.sn), l0.amt * bgU.a.w);
  c.air = vec4f(0.5 * (l0.air + l1.air), f32(m));
  c.n = vec4f(normalize(l0.n + l1.n), 0.0);
  if (bgU.b.x > 0.5) {
    let P = 0.5 * (pa + pb);
    let cl = lodShade(bgU.b.x, B.lv, P, normalize(l1.n + normalize(frame.camPos.xyz - P)), 1.0, vec3f(0.0));
    c.a0 = vec4f(cl, B.lo); c.a1 = vec4f(cl, B.hi); c.d0 = vec4f(0.0, 0.0, 0.0, 0.0); c.d1 = vec4f(0.0, 0.0, 0.0, h); c.sn = vec4f(cl * 1.3, c.sn.w); c.air = vec4f(0.0, 0.0, 0.0, f32(m));
  }
  bgOut[i] = c;
}
`;

export const DRAW = /* wgsl */ `
@group(2) @binding(14) var<storage, read> bgC: array<BgCard>;
@group(2) @binding(15) var<storage, read> bgE: array<vec4u>;
@group(2) @binding(16) var<storage, read> bgK: array<vec4u>;
// chunk: card, first element, count
struct BgO {
  @builtin(position) pos: vec4f,
  @location(0) rib: vec4f,     // across px, half width px, along, opacity
  @location(1) col: vec4f,     // colour, filter
  @location(2) air: vec4f,     // air, snow dusting
  @location(3) sn: vec4f,      // snow colour, length px
  @location(4) @interpolate(flat) k: vec4f,   // kind, seed, up sign, sun side
};
@vertex fn bgVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> BgO {
  var o: BgO; o.pos = vec4f(0.0, 0.0, -1.0, 1.0);
  let K = bgK[ii]; let e = vi >> 2u; if (e >= K.z) { return o; }
  let C = bgC[K.x];
  let w0 = bgE[(K.y + e) * 2u]; let w1 = bgE[(K.y + e) * 2u + 1u];
  let bits = w1.w; let kind = bits & 15u;
  let tone = f32((bits >> 4u) & 255u) / 127.5; let ao = f32((bits >> 12u) & 255u) / 255.0;
  let rank = f32((bits >> 20u) & 255u) / 255.0; let grp = f32(bits >> 28u);
  // while two levels overlap each shoot crosses over from one to the other in its turn
  let gs = (fract(grp * 0.618034 + C.d1.w) * 0.75 + hashUf((K.y + e) * 747796405u) * 0.25);
  let bw = 0.15; let gx = bw + gs * (1.0 - 2.0 * bw);
  let xo = select(1.0, smoothstep(gx - bw, gx + bw, C.a1.w), C.a1.w < 1.5) * select(1.0, 1.0 - smoothstep(gx - bw, gx + bw, C.a0.w), C.a0.w > -0.5);
  if (xo <= 0.003 || C.x.w <= 0.0) { return o; }
  let la = bitcast<vec3f>(w0.xyz); let lb = vec3f(bitcast<f32>(w0.w), bitcast<vec2f>(w1.xy));
  var rr = unpack2x16float(w1.z) * C.o.w;
  let pa = C.o.xyz + C.x.xyz * la.x + C.y.xyz * la.y + C.z.xyz * la.z;
  let pb = C.o.xyz + C.x.xyz * lb.x + C.y.xyz * lb.y + C.z.xyz * lb.z;
  let t = f32((vi >> 1u) & 1u); let side = f32(vi & 1u) * 2.0 - 1.0;
  let snowK = saturate(C.sn.w * 1.6);
  if (kind == 3u) { rr *= smoothstep(rank - 0.15, rank + 0.15, snowK * 1.1); if (max(rr.x, rr.y) <= 1e-5) { return o; } }
  else if (kind == 0u || kind == 2u) { rr *= C.y.w; }
  let dv = pb - pa; let len = max(length(dv), 1e-5); let T = dv / len;
  let mid = 0.5 * (pa + pb);
  let tc = frame.camPos.xyz - mid; let V = normalize(tc);
  var S = cross(T, V); let sl = length(S); S = select(vec3f(1.0, 0.0, 0.0), S / max(sl, 1e-5), sl > 1e-3);
  let pxW = max(dot(-tc, frame.camFwd.xyz), 0.05) * U.a.x;
  // a load is a low slab: broad from above, thin from the side
  let slab = abs(S.y);
  if (kind == 3u) { rr *= mix(1.35, 0.8, slab); }
  let r = mix(rr.x, rr.y, t) / pxW;
  let rmax = max(rr.x, rr.y) / pxW;
  let shaped = kind == 2u || kind == 4u;
  let rd = max(select(r, rmax, shaped), 0.6);
  let fw = mix(1.6, 1.2, smoothstep(1.0, 4.0, rmax));
  let hq = rd + 0.5 * fw;
  let lpx = len * max(sl, 0.05) / pxW;
  var ext = 0.0; if (kind == 1u) { ext = min(r * 0.5, 1.5); } if (kind == 3u) { ext = min(r * 0.3, 2.0); }
  // a needle seen end on keeps a little length
  let short = max(1.0 - lpx, 0.0) * 0.5;
  let P = mix(pa, pb, t);
  let along = select(T, normalize(cross(V, S)), sl < 0.05);
  o.pos = frame.viewProj * vec4f(P + S * side * hq * pxW + along * (t * 2.0 - 1.0) * (ext + short) * pxW, 1.0);
  let op = min(select(r, rmax, kind == 3u) / 0.6, 1.0) * C.x.w * xo;
  o.rib = vec4f(side * hq, max(r, 0.6), t, op);

  // light on this element, about the light of the whole bough
  let u = saturate(mix(la.y, lb.y, t));
  let L = frame.sunDir.xyz;
  let am = mix(C.a0.rgb, C.a1.rgb, u); let cd = mix(C.d0.rgb, C.d1.rgb, u);
  let fk = bgU.b.y;
  let tl = dot(T, L); let cyl = sqrt(max(1.0 - tl * tl, 0.0));
  let facing = dot(T, L) * 0.5 + 0.5;
  let upw = T.y;
  let seed = hashUf((K.y + e) * 2654435761u);
  var c = am * tone * ao * (1.0 + fk * 0.25 * upw) + cd * tone * ao * max(1.0 + fk * ((cyl - 0.8) * 1.2 + (facing - 0.5) * 0.8 + (seed - 0.5) * 0.6), 0.1);
  var dust = 0.0;
  let white = saturate(rank * C.sn.w * bgU.b.z);
  if (kind == 0u) { c *= mix(0.8, 1.2, t); dust = saturate(white * 1.6) * mix(1.0, 0.55, t); }
  else if (kind == 1u) { c = (am + cd) * vec3f(2.2, 1.5, 1.5) * tone * ao; }
  else if (kind == 2u) { dust = white; }
  else if (kind == 3u) { c = C.sn.rgb; }
  else if (kind == 4u) { c = (am + cd) * vec3f(3.2, 1.7, 1.2); }
  if (bgU.b.x > 0.5) { c = am * (0.55 + 0.6 * ao * (0.7 + 0.3 * seed) + 0.3 * upw); dust = 0.0; }
  if (C.air.w < 1.5) { dust = 0.0; }
  o.col = vec4f(c, fw);
  o.air = vec4f(C.air.rgb, dust);
  o.sn = vec4f(C.sn.rgb, select(lpx, ao + t * tone * 0.5, kind == 3u));
  o.k = vec4f(f32(kind), select(seed, fract(rank * 7.31 + grp * 0.37) + 2.0 * floor(slab * 15.0), kind == 3u), select(-1.0, 1.0, S.y >= 0.0), dot(S, L));
  return o;
}
fn bgCov(x: f32, r: f32, f: f32) -> f32 { return max(min(x + 0.5 * f, r) - max(x - 0.5 * f, -r), 0.0) / f; }
// half width and shade of a shaped element at this point
fn bgShape(i: BgO) -> vec3f {
  let kind = u32(i.k.x + 0.5); let t = i.rib.z; var r = i.rib.y; var sh = 1.0; var dust = i.air.w;
  let u = i.rib.x / max(r, 0.5);
  let res = smoothstep(1.5, 5.0, r);
  if (kind == 0u) { sh = mix(1.0, 0.85 + 0.3 * (1.0 - abs(u)) + 0.2 * u * i.k.w, res); }
  if (kind == 2u) {
    // a whole shoot: needles swept forward along both edges
    let per = max(i.sn.w / max(r * 0.9, 2.5), 2.0);
    let ph = fract(t * per - abs(u) * 0.8 + i.k.y + select(0.0, 0.5, u > 0.0));
    let tooth = mix(1.0, 0.6 + 0.6 * ph, res);
    r *= tooth * mix(1.0, 1.0 - 0.5 * smoothstep(0.75, 1.0, t), 0.5);
    sh = mix(1.0, (0.75 + 0.45 * ph) * (0.85 + 0.3 * abs(u)), res) * (1.0 + 0.25 * u * i.k.w * res);
    let blot = 0.5 + 0.5 * sin(t * 9.0 + i.k.y * 40.0 + u * 2.0);
    dust *= mix(1.0, smoothstep(-0.3, 0.7, u * i.k.z + 0.2) * smoothstep(0.2, 0.7, blot) * 3.0, res);
  } else if (kind == 3u) {
    let slab = floor(i.k.y / 2.0) / 15.0; let sd = fract(i.k.y);
    let up = u * i.k.z;
    // a smooth crown above, a broken edge below where needles show through; the pattern runs on across pieces
    let x = i.sn.w;
    let rag = 0.14 * sin(x * 47.0 + sd * 50.0) + 0.1 * sin(x * 113.0 + sd * 9.0);
    let soft = 0.07 * sin(x * 23.0 + sd * 20.0);
    let lower = mix(1.0, 1.0 - smoothstep(-0.2, 0.2, up), slab);
    let ends = sqrt(saturate(min(x, 1.0 - x) / 0.12));
    r *= ends * (0.88 + mix(soft, rag, lower) * res);
    let sideSh = 0.72 + 0.36 * smoothstep(-0.8, 0.5, up);
    let topSh = 1.0 - 0.12 * u * u;
    sh = mix(topSh, sideSh, slab) + 0.08 * u * i.k.w;
  } else if (kind == 4u) {
    r *= sqrt(max(sin(3.14159 * clamp(t, 0.02, 0.98)), 0.0)) * 1.2;
    let q = fract(vec2f(t * 7.0 + u, t * 7.0 - u));
    sh = mix(1.0, 0.6 + 0.7 * min(q.x, q.y), res);
  } else if (kind == 1u) {
    sh = mix(1.0, 1.1 - 0.4 * u * u + 0.3 * u * i.k.w, res);
  }
  return vec3f(r, sh, saturate(dust));
}
@fragment fn bgFs(i: BgO) -> @location(0) vec4f {
  let s = bgShape(i);
  var a = bgCov(i.rib.x, s.x, i.col.w) * i.rib.w;
  if (u32(i.k.x + 0.5) == 3u) { a *= mix(0.6, 1.0, smoothstep(0.0, 0.45, 1.0 - abs(i.rib.x) / max(s.x, 0.5))); }
  if (a < 0.006) { discard; }
  let c = mix(i.col.rgb * s.y, i.sn.rgb, s.z) + i.air.rgb;
  return vec4f(c * a, a);
}
`;
