import { U, B } from '../../../engine/frame/base.js';
import { COMMON_WGSL } from '../../../engine/shaders/common.js';

export const MAXR = 24,
  NK = 15,
  NR = 5;
const KU = `K:array<vec4f, ${NK + MAXR * NR}>`;

const SPACE = /* wgsl */ `
fn fsWorld(v: vec3f) -> vec3f { return P.right.xyz * v.x + P.up.xyz * v.y + P.fwd.xyz * v.z; }
fn fsView(w: vec3f) -> vec3f { return vec3f(dot(w, P.right.xyz), dot(w, P.up.xyz), dot(w, P.fwd.xyz)); }
fn fsUV(v: vec3f) -> vec2f { return (v.xy / v.z * P.pr.xy - vec2f(-1.0, 1.0)) / vec2f(2.0, -2.0); }
fn fsZ(p: vec2i) -> f32 { let d = textureLoad(dep, p, 0); return select(1e4, P.pr.z / max(d, 1e-9), d > 0.0); }
fn fsAt(p: vec2f, z: f32) -> vec3f { return vpos(p * P.res.zw, z); }
`;

export const KEY =
  COMMON_WGSL +
  U(1) +
  B(['dep:d', KU], 1) +
  SPACE +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let cell = P.res.xy / vec2f(64.0, 36.0);
  var zmin = 1e4; var best = i.uv * P.res.xy;
  for (var k = 0; k < 4; k++) {
    let q = clamp(i.uv * P.res.xy + (vec2f(f32(k & 1), f32(k >> 1)) - 0.5) * cell * 0.7, vec2f(0.5), P.res.xy - 0.5);
    let z = fsZ(vec2i(q)); if (z < zmin) { zmin = z; best = q; }
  }
  if (zmin > K[6].w * 1.3) { return vec4f(0.0); }
  let v = fsAt(best, zmin);
  let wp = K[6].xyz + fsWorld(v - normalize(v) * 0.15);
  var key = vec3f(0.0, 0.6, 0.0);
  if (F.probeMin.w > 0.5) {
    let g = probeGrid(wp + vec3f(0.0, 0.15, 0.0));
    let c0 = max(lum(probeSlab(g, 0u).rgb), 1e-4);
    key = mix(vec3f(lum(probeSlab(g, 1u).rgb), lum(probeSlab(g, 2u).rgb), lum(probeSlab(g, 3u).rgb)) / c0, key, probeOutside(g));
  }
  return vec4f(fsView(key), 1.0);
}`;

const REGION = /* wgsl */ `
struct Reg { w: f32, reach: f32, a: vec4f, b: vec4f, far: f32, petal: f32 };
fn fsRegion(wp: vec3f, leaf: f32, mpp: f32, bloom: f32) -> Reg {
  var o = Reg(0.0, 0.0, vec4f(0.0), vec4f(0.0), 0.0, 0.0); var ws = 0.0;
  let n = min(i32(K[3].y), ${MAXR});
  for (var r = 0; r < ${MAXR}; r++) {
    if (r >= n) { break; }
    let b0 = ${NK} + r * ${NR};
    let c = K[b0]; let h = K[b0 + 1];
    let d = length(max(abs(wp - c.xyz) - h.xyz, vec3f(0.0)));
    if (d >= c.w) { continue; }
    let A = K[b0 + 2]; let Bv = K[b0 + 3]; let C = K[b0 + 4];
    //
    var sel = select(1.0, select(1.0 - leaf, leaf, Bv.w > 0.0), abs(Bv.w) > 0.5);
    if (Bv.w > 1.5) { sel = select(1.0, leaf, Bv.w < 2.5) * (1.0 - bloom); }
    //
    let w = (1.0 - smoothstep(0.0, c.w, d)) * sel * (1.0 - smoothstep(C.y * 0.6, C.y, mpp));
    if (w <= 0.0) { continue; }
    let g = w * w * (1.0 + 0.05 / max(h.w, 0.005));   //
    o.w = max(o.w, w * A.z); o.reach += h.w * g; o.a += A * g; o.b += Bv * g; o.far = max(o.far, C.x * w); o.petal += C.z * g; ws += g;
  }
  if (ws > 0.0) { o.reach /= ws; o.a /= ws; o.b /= ws; o.petal /= ws; }
  return o;
}
`;

const PACK = /* wgsl */ `
fn fsPack(v: f32, w: f32) -> f32 { return (15.0 - floor(saturate(w) * 15.0 + 0.5)) * 2.0 + (1.0 - saturate(v)); }
fn fsUnpack(x: f32) -> vec2f { let q = floor(x * 0.5 + 0.01); return vec2f(1.0 - saturate(x - q * 2.0), (15.0 - q) / 15.0); }
const NONE = vec4f(0.0, 31.0, 0.0, -1.0);
`;

const STEPS = 4,
  SUN = 5;

export const TRACE =
  U(0) +
  B(['dep:d', 'nrm', 'col', 'ind', 'alb', 'key', 'sm:s', KU]) +
  SPACE +
  REGION +
  PACK +
  /* wgsl */ `
fn fsBayer(p: vec2u, f: u32) -> f32 {
  let x = p.x & 3u; let y = p.y & 3u; let a = x ^ y;
  let v = ((a & 1u) << 3u) | ((y & 1u) << 2u) | (a & 2u) | ((y & 2u) >> 1u);
  return fract((f32(v) + 0.5) / 16.0 + f32(f & 63u) * 0.618034);
}
fn fsBits(m: u32) -> vec4f { return vec4f(vec4u(countOneBits(m & 0xffu), countOneBits(m & 0xff00u), countOneBits(m & 0xff0000u), countOneBits(m >> 24u))) / 8.0; }

@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  var g = vec2i(i.pos.xy);
  if (K[11].z > 0.5) { g.x = g.x * 2 + ((g.y + i32(K[11].z)) & 1); }
  let p = min(g * i32(K[9].w) + vec2i(K[9].yz), vec2i(P.res.xy) - 1);
  let pc = vec2f(p) + 0.5;
  if (any(pc < K[8].xy) || any(pc > K[8].zw)) { return NONE; }
  let z = fsZ(p);
  if (z > K[6].w) { return NONE; }
  let fp = 2.0 * z / (P.pr.y * P.res.y);            //
  let mpp = fp * P.res.y / 810.0;
  let fade = 1.0 - smoothstep(K[2].w, K[3].x, mpp);
  if (fade <= 0.0) { return NONE; }
  let p0 = fsAt(pc, z);
  let A = textureLoad(alb, p, 0);
  if (A.r + A.g + A.b <= 0.0) { return NONE; }
  let leaf = step(0.5, A.a);
  let wp = K[6].xyz + fsWorld(p0);
  let nong = saturate(1.5 - (A.g / max(max(A.r, A.b), 1e-3) - 1.0) * 8.0);
  let bloom = leaf * nong * smoothstep(0.3, 0.45, max(A.r, max(A.g, A.b)));
  let G = fsRegion(wp, leaf, mpp, bloom);
  let w = G.w * fade;
  if (w <= 0.04) { return NONE; }
  let N4 = textureLoad(nrm, p, 0);
  let N = normalize(fsView(N4.xyz * 2.0 - 1.0) + vec3f(0.0, 0.0, -1e-4));
  let V = -normalize(p0);
  let kk = textureSampleLevel(key, sm, pc * P.res.zw, 0.0);
  let kv = kk.xyz / max(kk.w, 0.05); let kl = length(kv);
  let S = K[7].xyz; let nl = dot(N, S);

  //
  let c = textureLoad(col, p, 0).rgb; let I = min(textureLoad(ind, p, 0).rgb, c);
  let yc = max(lum(c), 1e-5); let share = saturate(lum(I) / yc);
  //
  let fill = share + (1.0 - share) * leaf * saturate(share * K[12].x / max(1.0 - share, 1e-3));
  let lit = smoothstep(0.15, 0.6, 1.0 - fill);

  //
  let L = normalize(kv + vec3f(P.right.y, P.up.y, P.fwd.y) * 0.15);
  let Lk = normalize(mix(L, S, lit * 0.8) + vec3f(0.0, 1e-4, 0.0));
  let dirK = max(clamp(kl * 1.6, 0.5, 1.0), lit);

  let rpx = clamp(G.reach / fp, K[5].y, K[5].x);
  let R = rpx * fp;
  let thick = R * select(G.a.x, min(G.a.x, 0.3), leaf > 0.5);
  let f = u32(P.fr.x); let pu = vec2u(i.pos.xy);
  let n1 = fsBayer(pu, f); let n2 = fsBayer(pu.yx + vec2u(1u, 2u), f * 3u + 1u);
  let hi = P.res.xy - 1.0;
  let lobe = K[0].w * dirK * G.b.y;
  let cavPx = clamp(G.reach * 0.2 / fp, 3.0, K[10].z);

  var e0 = 0.0; var e1 = 0.0; var cav = 0.0; var hor = 0.0; var vis = 0.0; var bent = vec3f(0.0); var Nb = N * 0.5;
  let ns = i32(K[13].x); let per = 2.0 / f32(ns);
  for (var s = 0; s < 2; s++) {
    if (s >= ns) { break; }
    let ang = select((f32(s) + n1) * 1.5707963, (n1 * 0.5 + f32(((pu.x >> 1u) + (pu.y >> 1u) + f) & 1u) * 0.5) * 3.14159265, ns == 1);
    let dir = vec2f(cos(ang), sin(ang));
    let ax = normalize(cross(vec3f(dir.x, -dir.y, 0.0), V));
    let T = cross(V, ax);
    let pn = vec2f(dot(N, T), dot(N, V)); let pl = max(length(pn), 1e-3);
    let sn = pn.x / pl; let cn = pn.y / pl;
    var mask = 0u; var near = 0u; var hz = vec2f(0.0);
    for (var k = 0; k < ${STEPS * 2}; k++) {
      let side = select(-1.0, 1.0, (k & 1) == 0);
      let st = k >> 1;
      let u = (f32(st) + n2) / ${STEPS}.0;
      let uu = max(u - 0.25, 0.0) / 0.75;
      let rr = select(cavPx + (rpx - cavPx) * uu * (0.4 + 0.6 * uu), 1.5 + n2 * (cavPx - 1.5), st == 0);
      let q = floor(pc + dir * side * rr) + 0.5;
      if (any(q < vec2f(0.0)) || any(q > hi)) { continue; }
      let d0 = fsAt(q, fsZ(vec2i(q))) - p0;
      let dist = length(d0);
      if (dist > R * 1.5 || dist < 1e-6) { continue; }
      if (st == ${STEPS - 1}) { Nb += fsView(textureLoad(nrm, vec2i(q), 0).xyz * 2.0 - 1.0) * (1.0 - smoothstep(R * 0.8, R * 1.5, dist)); }
      let fall = 1.0 - smoothstep(R * 0.7, R * 1.5, dist);
      let a0 = vec2f(dot(d0, T), dot(d0, V)) / dist;
      let a1 = normalize(vec2f(a0.x * dist, a0.y * dist - thick) + vec2f(0.0, -1e-7));
      let s0 = a0.x * cn - a0.y * sn; let c0 = a0.y * cn + a0.x * sn;
      let s1 = a1.x * cn - a1.y * sn; let c1 = a1.y * cn + a1.x * sn;
      let h0 = select(sign(s0 + 1e-6), s0, c0 > 0.0);
      let h1 = mix(h0, select(side, s1, c1 > 0.0), fall);
      let lo = 0.5 + 0.5 * min(h0, h1); let hh = 0.5 + 0.5 * max(h0, h1);
      let b0 = u32(lo * 32.0 + 0.5); let cnt = u32(max(floor(hh * 32.0 + 0.5) - f32(b0), 0.0));
      let m = select(select(0xffffffffu, (1u << min(cnt, 31u)) - 1u, cnt < 32u) << min(b0, 31u), 0u, b0 > 31u);
      mask |= m;
      let el = max(c0, 0.0) * fall * (1.0 - smoothstep(thick, thick * 3.0 + R * 0.1, a0.y * dist));
      if ((k & 1) == 0) { hz.x = max(hz.x, el); } else { hz.y = max(hz.y, el); }
      if (st == 0) { near |= m; }
    }
    hor += (hz.x + hz.y) * 0.25 * per;
    let free = 1.0 - fsBits(mask);
    let sb = vec4f(-0.75, -0.25, 0.25, 0.75); let cb = vec4f(0.6614, 0.9682, 0.9682, 0.6614);
    let lt = dot(L, T); let lv = dot(L, V);
    let al = max(sb * (lt * cn - lv * sn) + cb * (lt * sn + lv * cn), vec4f(0.0));
    let wb = (vec4f(1.0) + lobe * 3.0 * al * al) * pl;
    e0 += dot(wb, vec4f(1.0)); e1 += dot(wb, free);
    vis += dot(free, vec4f(0.25)) * per; cav += f32(countOneBits(near)) / 32.0 * per;
    let bs = dot(free, sb); let bc = dot(free, cb);
    bent += (T * (bs * cn + bc * sn) + V * (bc * cn - bs * sn)) * pl;
  }
  //
  let pet = select(bloom, leaf * nong, G.petal > 0.5);
  let op = G.a.y * mix(1.0, K[4].x, leaf);
  let seen = mix(1.0, e1 / max(e0, 1e-4), op);
  let open = mix(1.0, vis * 0.5, op);
  let Bn = normalize(bent + N * 0.5);
  let occ0 = K[0].x * G.b.x * (log2(max(seen, 0.08)) - K[10].w * hor * op * mix(1.0, 0.6, leaf)) - K[0].y * G.b.x * cav * 0.5 * op;
  //
  let face = clamp(dot(normalize(mix(N, Bn, 0.35)), Lk) - dot(normalize(Nb), Lk), -0.7, 0.7);
  let form = K[0].z * G.b.y * dirK * face * (1.0 + 0.3 * pet * (1.0 - G.petal));
  let rough = N4.w; let NoV = saturate(dot(N, V));
  let gl = pow(saturate(dot(reflect(-V, N), Lk) * 0.5 + 0.5), mix(12.0, 5.0, rough)) * (1.0 - rough * 0.6);
  let rim = pow(1.0 - NoV, 3.0) * saturate(dot(N, Lk) * 0.5 + 0.6);
  let sheen = K[1].x * G.b.z * (gl * 1.6 + rim * 0.8) * open * open * dirK;

  var sv = 1.0;
  if (G.a.w > 0.0 && K[1].y > 0.0 && (nl > 0.02 || leaf > 0.5) && 1.0 - fill > 0.12) {
    //
    let ck = max(G.far, 1.0) * select(mix(1.0, K[11].w, leaf), 1.0, G.far > 1.05);
    let Rs = clamp(G.reach * K[1].w * ck, fp * 8.0, fp * K[10].x * ck);
    let t1 = normalize(cross(S, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(S.y) > 0.9))); let t2 = cross(S, t1);
    let ja = n1 * 6.2832; let jr = sqrt(fract(n2 * 5.0 + n1 * 3.0)) * K[1].z;
    let D = normalize(S + (t1 * cos(ja) + t2 * sin(ja)) * jr);
    let o0 = p0 + select(N, -N, nl < 0.0) * fp * K[10].y;
    let th = max(thick, R * 0.3) + fp * 2.0; let b0s = fp * (0.5 + leaf);
    var occ = 0.0;
    for (var k = 0; k < ${SUN}; k++) {
      let u = (f32(k) + n2) / ${SUN}.0; let t = Rs * (u * u * 0.75 + u * 0.25) + fp;
      let q = o0 + D * t;
      if (q.z < P.pr.z) { break; }
      let sp = fsUV(q) * P.res.xy;
      if (any(sp < vec2f(0.0)) || any(sp > hi)) { break; }
      let dz = q.z - fsZ(vec2i(sp));
      let pen = fp + t * K[1].z * 1.5;
      let tt = th + t * 0.5;
      let hit = saturate((dz - b0s) / pen) * (1.0 - smoothstep(tt, tt * 1.7, dz));
      occ = max(occ, hit * (1.0 - smoothstep(0.6, 1.0, u)));
    }
    let back = select(1.0, mix(0.5, 1.0, smoothstep(-0.2, 0.2, nl)), leaf > 0.5);
    sv = 1.0 - occ * saturate(K[1].y * G.a.w) * mix(1.0, K[4].y, leaf) * back;
  }
  //
  //
  let oc = occ0 + K[13].y * G.b.x * op * K[0].x;
  let gf = exp2(clamp(oc + form + sheen * 1.44 - 0.1 * K[1].x / 0.35, -4.0, 2.0));
  let gd = sv * exp2(clamp(oc * K[5].w + form * K[12].y + sheen * 0.7 + K[13].z * G.a.w * K[1].y, -3.0, 1.5));
  //
  return vec4f(log2(max(fill * gf + (1.0 - fill) * gd, 0.05)), fsPack(sv, w), select(sheen, -sheen - 0.02, pet > 0.5), z);
}`;

export const MEAN =
  U(0) +
  B(['src', 'alb', 'old', 'oldP', KU]) +
  PACK +
  /* wgsl */ `
struct MeanOut { @location(0) m: vec4f, @location(1) p: vec4f };
@fragment fn fs(i: FSOut) -> MeanOut {
  let dim = vec2f(textureDimensions(src)); var m = vec4f(0.0); var mp = vec2f(0.0);
  let rot = fract(dot(floor(i.pos.xy), vec2f(0.7548777, 0.5698403)) + floor(P.fr.x * 0.25) * 0.618034 * step(8.0, P.fr.x)) * 6.2832;
  for (var k = 0; k < 32; k++) {
    let a = f32(k) * 2.39996 + rot; let rr = sqrt((f32(k) + 0.5) / 32.0);
    let uv = i.uv + vec2f(cos(a), sin(a) * 1.7778) * rr * K[12].w;
    let g = exp(-2.0 * rr * rr);
    let h = textureLoad(src, vec2i(clamp(uv * dim, vec2f(0.0), dim - 1.0)), 0);
    if (h.w < 0.0) { continue; }
    let w = fsUnpack(h.y).y * g;
    let leaf = step(0.5, textureLoad(alb, vec2i(clamp(uv * P.res.xy, vec2f(0.0), P.res.xy - 1.0)), 0).a);
    let kn = mix(K[11].x, K[11].y, leaf); let y = select(h.x, -kn + (h.x + kn) * 0.5, h.x < -kn);
    if (h.z < -0.005) { mp += vec2f(h.x, 1.0) * w; continue; }
    m += vec4f(y, 1.0, 0.0, 0.0) * (w * (1.0 - leaf)) + vec4f(0.0, 0.0, y, 1.0) * (w * leaf);
  }
  m /= 12.0; mp /= 12.0;
  //
  if (K[9].x < 0.5) { let q = vec2i(i.pos.xy); let k = max(0.25, 1.0 / (P.fr.x + 1.0));
    m = mix(textureLoad(old, q, 0), m, k); mp = mix(textureLoad(oldP, q, 0).xy, mp, k); }
  return MeanOut(m, vec4f(mp, 0.0, 0.0));
}`;

export const ACCUM =
  U(0) +
  B(['cur', 'hist', 'mv', 'ind', 'col', 'alb', 'mean', 'meanP', 'sm:s', KU]) +
  PACK +
  /* wgsl */ `
struct AccOut { @location(0) h: vec4f, @location(1) g: vec4f };
fn fsNone() -> AccOut { return AccOut(NONE, vec4f(1.0, 1.0, 1.0, -1.0)); }

fn fsGain(o: vec3f, wt: f32, p: vec2i, uv: vec2f) -> vec3f {
  let m = textureSampleLevel(mean, sm, uv, 0.0);
  let c = textureLoad(col, p, 0).rgb;
  let A = textureLoad(alb, p, 0); let al = A.rgb * A.rgb; let leaf = step(0.5, A.a);
  let w = min(wt, 1.0) * K[3].z;
  let mp = textureSampleLevel(meanP, sm, uv, 0.0).xy;
  let isP = o.z < -0.005;
  let mc = select(mix(m.xy, m.zw, leaf), mp, isP); let all_ = (m.x + m.z + mp.x) / max(m.y + m.w + mp.y, 0.01);
  var sure = 1.0; var anchor = (mc.x + all_ * 0.02) / (mc.y + 0.02);
  if (isP) {
    //
    let hd = vec2f(textureDimensions(hist)); let fresh0 = P.fr.y > 0.5 || K[9].x > 0.5;
    let pw = select(0.3, 4.0, fresh0);
    var pa = vec2f(mp.x, mp.y) * pw + vec2f(o.x, 1.0) * 0.05;
    let rot = fract(dot(floor(vec2f(p)), vec2f(0.7548777, 0.5698403))) * 6.2832;
    for (var k = 0; k < 16; k++) {
      let a = f32(k) * 2.39996 + rot; let rr = sqrt((f32(k) + 0.5) / 16.0);
      let u = uv + vec2f(cos(a), sin(a) * 1.7778) * rr * K[14].x;
      if (fresh0) { break; }
      if (any(u < vec2f(0.0)) || any(u > vec2f(1.0))) { continue; }
      let t = textureLoad(hist, vec2i(min(u * hd, hd - 1.0)), 0);
      if (t.w >= 0.0 && t.z < -0.005) { pa += vec2f(t.x, 1.0) * (fsUnpack(t.y).y * exp(-1.5 * rr * rr)); }
    }
    anchor = pa.x / pa.y; sure = select(smoothstep(0.3, 2.0, pa.y), 1.0, fresh0);
  }
  var s = o.x - anchor * K[2].x;
  var lim = select(K[2].y, K[2].z, s > 0.0);
  if (isP) { lim = K[14].y; s *= sure; }
  s = lim * s / sqrt(lim * lim + s * s);
  //
  let lvl = log2(max(lum(c) * K[13].w, 1e-5) / 0.18);
  s *= mix(K[4].z, 1.0, smoothstep(-4.5, -1.5, lvl));
  let g = exp2(s * w);
  //
  let y = max(lum(al), 0.02);
  let petal = select(0.0, 1.0, isP);
  let x = vec3f(min(g, 1.0));
  let mb = max(x, ((x * (2.0404 * al - 0.3324) + (-4.7951 * al + 0.6417)) * x + (2.7552 * al + 0.6903)) * x);
  var gf = mix(x, mb, mix(K[5].z, 1.0, petal)); gf *= mix(1.0, g / max(lum(gf), 1e-3), 0.7); gf = select(gf, vec3f(g), g > 1.0);
  let hue = clamp(al / y, vec3f(0.5), vec3f(1.6));
  gf *= mix(vec3f(1.0), hue / max(lum(hue), 0.5), petal * saturate(-s * w) * K[12].z);
  //
  let tint = mix(vec3f(1.0), clamp(vec3f(y) / max(al, vec3f(0.02)), vec3f(0.85), vec3f(1.2)), saturate(o.z * 1.2 * w));
  return gf * tint / max(lum(tint), 0.5);
}

@fragment fn fs(i: FSOut) -> AccOut {
  let p = vec2i(i.pos.xy); let dim = vec2i(textureDimensions(hist)) - 1;
  let full = min(p * i32(K[9].w) + vec2i(K[9].yz), vec2i(P.res.xy) - 1);
  let alt = K[11].z > 0.5; let ph = i32(K[11].z) & 1;
  let cd = vec2i(textureDimensions(cur)) - 1;
  let sx = select(0u, 1u, alt);
  let here = !alt || ((p.x + p.y + ph) & 1) == 0;
  var c = NONE; var z = -1.0; var wt = 0.0;
  if (here) { c = textureLoad(cur, min(vec2i(p.x >> sx, p.y), cd), 0); if (c.w < 0.0) { return fsNone(); } z = c.w; }
  else {
    let pc = vec2f(full) + 0.5;
    if (any(pc < K[8].xy) || any(pc > K[8].zw)) { return fsNone(); }
    z = textureLoad(ind, full, 0).a; if (z > K[6].w || z <= 0.0) { return fsNone(); }
  }
  let cw = fsUnpack(c.y);
  let fp = 2.0 * z / (P.pr.y * P.res.y);
  let tol = 1.0 / (fp * 8.0 + 0.0004);
  let c3 = vec3f(c.x, cw.x, c.z);
  var m1 = vec3f(0.0); var m2 = vec3f(0.0); var ws = 0.0; var wsum = 0.0;
  if (here) { m1 = c3; m2 = c3 * c3; ws = 1.0; wt = cw.y; }
  let fresh = P.fr.y > 0.5 || K[9].x > 0.5;
  let spread = select(1, 2, fresh || P.fr.x < 3.0);
  var aa = array<vec2i, 16>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1), vec2i(2, 1), vec2i(-2, -1), vec2i(-1, 2), vec2i(1, -2),
    vec2i(1, 1), vec2i(-1, -1), vec2i(-1, 1), vec2i(1, -1), vec2i(2, 0), vec2i(-2, 0), vec2i(0, 2), vec2i(0, -2));
  var nt = select(4, 8, fresh || P.fr.x < 6.0); var rot = select(0, 4, (i32(P.fr.x) & 1) == 1 && nt == 4);
  if (alt) { nt = 4; rot = select(0, select(8, 12, (i32(P.fr.x) & 2) == 2), here); }
  for (var k = 0; k < 8; k++) {
    if (k >= nt) { break; }
    let q = clamp(p + aa[k + rot] * spread, vec2i(0), dim);
    let t = textureLoad(cur, min(vec2i(q.x >> sx, q.y), cd), 0);
    let g = exp(-abs(t.w - z) * tol) * step(0.0, t.w) * 0.8;
    let u = fsUnpack(t.y); let s = vec3f(t.x, u.x, t.z);
    m1 += s * g; m2 += s * s * g; ws += g; wsum += u.y * g;
  }
  let uv = i.uv + textureLoad(mv, full, 0).xy;
  var h = vec3f(0.0); var hw = 0.0; var hwt = 0.0; var loose = false;
  if (!(fresh || any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)))) {
    let b = uv * vec2f(dim + 1) - 0.5; let b0 = floor(b); let fr = b - b0;
    //
    let soft = select(0.0, 1.0, textureLoad(alb, full, 0).a > 0.5);
    var h2 = vec3f(0.0); var hw2 = 0.0; var hwt2 = 0.0;
    for (var k = 0; k < 4; k++) {
      let q = vec2f(f32(k & 1), f32(k >> 1)); let t = textureLoad(hist, clamp(vec2i(b0 + q), vec2i(0), dim), 0);
      let bw = (mix(1.0 - fr.x, fr.x, q.x) * mix(1.0 - fr.y, fr.y, q.y) + 1e-3) * step(0.0, t.w);
      let dz = abs(t.w - z) / z;
      let g = bw * (1.0 - smoothstep(0.012, 0.035, dz));
      let u = fsUnpack(t.y); let s = vec3f(t.x, u.x, t.z);
      h += s * g; hw += g; hwt += u.y * g;
      let g2 = bw * soft * (1.0 - smoothstep(0.08, 0.25, dz));
      h2 += s * g2; hw2 += g2; hwt2 += u.y * g2;
    }
    if (hw < 0.3 && hw2 > 0.05) { h = h2; hw = hw2; hwt = hwt2; loose = true; }
  }
  var o: vec3f;
  if (!here && ws < 0.05) {
    if (hw <= 0.3) { return fsNone(); }
    o = h / hw; wt = hwt / hw * 0.8;
    if (wt < 0.07) { return fsNone(); }
  } else {
    if (!here) { wt = select(wsum / ws, hwt / max(hw, 1e-4), hw > 0.3); }
    m1 /= ws; let sd = sqrt(max(m2 / ws - m1 * m1, vec3f(0.0))) + vec3f(0.25, 0.1, 0.03);
    o = m1;
    if (hw > 0.05) {
      let k = select(select(2.0, 2.5, alt), 1.5, loose);
      let held = clamp(h / hw, m1 - sd * k, m1 + sd * k);
      if (here) { o = mix(held, mix(c3, m1, 0.6), max(K[4].w * select(1.0, 1.5, alt), 1.0 / (P.fr.x + 1.0))); }
      else { o = mix(held, m1, 0.05); }
    }
  }
  return AccOut(vec4f(o.x, fsPack(o.y, wt), o.z, z), vec4f(fsGain(o, wt, full, i.uv), z));
}`;

const FETCH = /* wgsl */ `
fn fsFetch(px: vec2f, z: f32) -> vec3f {
  let dim = vec2f(textureDimensions(src)); let bs = K[9].w;
  let b = (px - 0.5) / bs - 0.25 * (bs - 1.0); let b0 = floor(b); let f = b - b0;
  var h = vec3f(0.0); var ws = 0.0; var best = vec3f(1.0); var bd = 1e9;
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1), f32(k >> 1)); let t = textureLoad(src, vec2i(clamp(b0 + o, vec2f(0.0), dim - 1.0)), 0);
    let dz = select(0.05, abs(t.w - z) / z, t.w >= 0.0);
    let e = dz * 120.0;
    let g = (mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 0.02) / (1.0 + e * e);
    h += t.rgb * g; ws += g;
    if (dz < bd) { bd = dz; best = t.rgb; }
  }
  return select(best, h / max(ws, 1e-6), ws > 0.02);
}
`;
export const APPLY =
  U(0) +
  B(['src', 'ind', KU]) +
  FETCH +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  if (any(i.pos.xy < K[8].xy) || any(i.pos.xy > K[8].zw)) { return vec4f(1.0); }
  let z = textureLoad(ind, vec2i(i.pos.xy), 0).a;
  if (z > K[6].w) { return vec4f(1.0); }
  return vec4f(fsFetch(i.pos.xy, z), 1.0);
}`;

export const DEBUG =
  U(0) +
  B(['src', 'ind', KU, 'hist', 'nrm', 'key', 'sm:s']) +
  FETCH +
  PACK +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); let z = textureLoad(ind, p, 0).a; let g = fsFetch(i.pos.xy, z); let d = K[3].w;
  let e = 0.3 / K[7].w;
  let t = textureLoad(hist, min(p / i32(K[9].w), vec2i(textureDimensions(hist)) - 1), 0);
  let u = fsUnpack(t.y); let on = t.w >= 0.0;
  var o = vec3f(0.5);
  if (d < 1.5) { o = g * 0.5; }
  else if (d < 2.5) { o = vec3f(exp2(select(0.0, t.x, on)) * 0.5); }
  else if (d < 3.5) { o = vec3f(select(1.0, u.x, on)); }
  else if (d < 4.5) { o = vec3f(select(0.0, abs(t.z), on) * 3.0); }
  else if (d < 5.5) { o = vec3f(select(0.0, u.y, on), 0.1, 0.1); }
  else {
    let n = textureLoad(nrm, p, 0).xyz * 2.0 - 1.0;
    let N = normalize(vec3f(dot(n, P.right.xyz), dot(n, P.up.xyz), dot(n, P.fwd.xyz)) + vec3f(0.0, 0.0, -1e-4));
    let L = normalize(textureSampleLevel(key, sm, i.uv, 0.0).xyz + vec3f(P.right.y, P.up.y, P.fwd.y) * 0.3 + vec3f(0.0, 0.0, -0.2));
    o = vec3f(0.25 + 0.75 * saturate(dot(N, L) * 0.6 + 0.4));
    if (d < 6.5) { o *= g; }
  }
  return vec4f(o * e, 1.0);
}`;
