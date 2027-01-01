export const SUN_N = 128,
  SUN_Z = 48,
  SKY_N = 40,
  SKY_Z = 32,
  NSKY = 12;
export const SUNMAX = 1.25,
  SKYMAX = 1.5;

export const SKYDIRS = (() => {
  const o = [];
  for (let i = 0; i < NSKY; i++) {
    const y = 0.08 + 0.9 * (1 - (i + 0.5) / NSKY),
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    o.push([r * Math.cos(a), y, r * Math.sin(a)]);
  }
  return o;
})();

const HEAD = /* wgsl */ `
struct Prim { c: vec4f, a: vec4f, n: u32, k: u32, o: f32, h: f32 };
struct Tuft { c: vec4f, q: vec4f, k: vec4u, e: vec4f };
struct EP { c: vec4f, a: vec4f, n: vec4f, m: vec4f };
struct EL { s: vec4f, k: vec4f, b: vec4f };
struct BP {
  cnt: vec4u,
  cnt2: vec4u,
  ctr: vec4f,
  ext: vec4f,
  look: vec4f,
  crown: vec4f,
  crown2: vec4f,
  look2: vec4f,
  sun: array<vec4f, 4>,
};
struct Dir { d: vec4f, r: vec4f, u: vec4f, e: vec4f };
@in uniform P: BP;
fn qrot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn hu(x: u32) -> f32 {
  var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; v = (v >> 22u) ^ v;
  return f32(v) / 4294967296.0;
}
fn gfun(E: EP, L: vec3f) -> f32 {
  let k = u32(E.m.x);
  if (k == 0u) { return max(abs(dot(E.n.xyz, L)), 0.2); }
  if (k == 1u) { return 0.75; }
  return 0.8;
}
`;

export const EXPAND =
  HEAD +
  /* wgsl */ `
@in ro prims: array<Prim>; @in ro table: array<vec4u>; @in ro tufts: array<Tuft>; @in ro wood: array<EP>;
@in rw eps: array<EP>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= P.cnt2.z) { return; }
  var E: EP; E.a.w = 0.0;
  let nI = P.cnt.y; let nf = nI * P.cnt.z; let nt = nI * P.cnt.w;
  if (i >= nf + nt) { eps[i] = wood[P.cnt2.x + i - nf - nt]; return; }
  let twig = i >= nf; let q = select(i, i - nf, twig); let K = select(P.cnt.z, P.cnt.w, twig);
  let inst = q % nI; let j = q / nI;
  let F = tufts[P.cnt.x + inst]; let T = table[F.k.w];
  let n = select(T.y, T.w, twig);
  if (j >= n) { eps[i] = E; return; }
  let seed = inst * 7919u + P.cnt2.w * 104729u;
  let off = select(u32(hu(seed) * f32(n)), 0u, twig);
  let R = prims[T.x + select(0u, T.z, twig) + (j + off) % n];
  let s = F.c.w;
  let g = select(sqrt(f32(n) / f32(min(n, K))), 1.0, twig) * select(P.look.x, 1.0, twig);
  let nt4 = unpack4x8unorm(R.n); let kk = unpack4x8unorm(F.k.z);
  E.c = vec4f(F.c.xyz + qrot(F.q, R.c.xyz) * s, R.c.w * s * g);
  E.a = vec4f(qrot(F.q, R.a.xyz) * s * g, max(R.a.w * s * s * g * g, 1e-7));
  let h = hu(seed + j * 31u + 5u);
  var nrm = qrot(F.q, normalize(nt4.xyz * 2.0 - 1.0 + vec3f(0, 1e-4, 0)));
  let tone = saturate(nt4.w * 0.55 + kk.x * 0.45 + (kk.y - 0.5) * P.crown2.w + (h - 0.5) * 0.25);
  E.n = vec4f(nrm, tone);
  let cn = unpack4x8unorm(F.k.y);
  let cq = vec3u(cn.xyz * 63.0 + 0.5);
  E.m = vec4f(f32(R.k), R.o, h, f32(cq.x | (cq.y << 6u) | (cq.z << 12u) | (u32(hu(seed + 3u) * 63.0) << 18u)));
  eps[i] = E;
}`;

const VOL = (N, Z, ND) =>
  HEAD +
  /* wgsl */ `
const VN = ${N}u; const VZ = ${Z}u; const ND = ${ND}u;
@in ro eps: array<EP>; @in ro dirs: array<Dir>;
fn vcoord(D: Dir, p: vec3f) -> vec3f {
  let r = p - P.ctr.xyz;
  return vec3f(((dot(r, D.r.xyz) - D.r.w) / D.e.x * 0.5 + 0.5) * f32(VN), ((dot(r, D.u.xyz) - D.u.w) / D.e.y * 0.5 + 0.5) * f32(VN), (0.5 - (dot(r, D.d.xyz) - D.d.w) / D.e.z * 0.5) * f32(VZ));
}
fn vidx(d: u32, x: u32, y: u32, z: u32) -> u32 { return ((d * VN + y) * VN + x) * VZ + z; }
`;
const FIX = 4096;

export const SPLAT = (N, Z, ND, base) =>
  VOL(N, Z, ND) +
  /* wgsl */ `
@in rw vol: array<atomic<u32>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; let d = id.y; if (i >= P.cnt2.z) { return; }
  let E = eps[i]; if (E.a.w <= 0.0) { return; }
  let D = dirs[${base}u + d];
  let cellA = 4.0 * D.e.x * D.e.y / f32(VN * VN);
  var tau = E.a.w * gfun(E, D.d.xyz) / cellA;
  let len = length(E.a.xyz) * 2.0; let cs = sqrt(cellA);
  let ns = u32(clamp(ceil(len / cs), 1.0, 6.0));
  let amt = tau / f32(ns);
  for (var s = 0u; s < ns; s++) {
    let t = (f32(s) + 0.5) / f32(ns) * 2.0 - 1.0;
    var p = E.c.xyz + E.a.xyz * t;
    if (ns > 1u || E.c.w > cs) {
      let sd = normalize(cross(E.a.xyz, D.d.xyz) + vec3f(1e-5)); p += sd * (hu(i * 13u + s) - 0.5) * 2.0 * E.c.w;
    }
    let c = vcoord(D, p) - vec3f(0.5, 0.5, 0.0);
    let z = u32(clamp(c.z, 0.0, f32(VZ - 1u)));
    let f = floor(c.xy); let w = c.xy - f;
    for (var k = 0u; k < 4u; k++) {
      let o = vec2f(f32(k & 1u), f32(k >> 1u)); let xy = vec2i(f + o);
      if (xy.x < 0 || xy.y < 0 || xy.x >= i32(VN) || xy.y >= i32(VN)) { continue; }
      let ww = mix(1.0 - w, w, o);
      let v = u32(amt * ww.x * ww.y * ${FIX}.0 + hu(i + k * 977u + s * 31u + d));
      if (v > 0u) { atomicAdd(&vol[vidx(d, u32(xy.x), u32(xy.y), z)], v); }
    }
  }
}`;

export const PREFIX = (N, Z, ND) => /* wgsl */ `
const VN = ${N}u; const VZ = ${Z}u;
@in rw vol: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let col = id.x; if (col >= VN * VN * ${ND}u) { return; }
  var acc = 0u; let b = col * VZ;
  for (var z = 0u; z < VZ; z++) { let v = vol[b + z]; vol[b + z] = acc + v / 2u; acc += v; }
}`;

const READ = (N, Z, name, buf) => /* wgsl */ `
fn ${name}(D: Dir, d: u32, p: vec3f) -> f32 {
  let r = p - P.ctr.xyz;
  let c = vec3f(((dot(r, D.r.xyz) - D.r.w) / D.e.x * 0.5 + 0.5) * ${N}.0 - 0.5, ((dot(r, D.u.xyz) - D.u.w) / D.e.y * 0.5 + 0.5) * ${N}.0 - 0.5, (0.5 - (dot(r, D.d.xyz) - D.d.w) / D.e.z * 0.5) * ${Z}.0 - 0.5);
  if (c.z < -0.5) { return 0.0; }
  let cc = clamp(c, vec3f(0), vec3f(${N - 1}.001, ${N - 1}.001, ${Z - 1}.001));
  let i = min(vec3u(cc), vec3u(${N - 2}u, ${N - 2}u, ${Z - 2}u)); let f = cc - vec3f(i);
  var s = 0.0;
  for (var k = 0u; k < 4u; k++) {
    let o = vec2u(k & 1u, k >> 1u); let b = ((d * ${N}u + i.y + o.y) * ${N}u + i.x + o.x) * ${Z}u + i.z;
    let w = mix(1.0 - f.xy, f.xy, vec2f(o));
    s += w.x * w.y * mix(f32(${buf}[b]), f32(${buf}[b + 1u]), f.z);
  }
  return s / ${FIX}.0;
}`;

export const LIGHT =
  HEAD +
  /* wgsl */ `
@in ro eps: array<EP>; @in ro dirs: array<Dir>; @in ro vsun: array<u32>; @in ro vsky: array<u32>; @in rw els: array<EL>;
${READ(SUN_N, SUN_Z, 'tauSun', 'vsun')}
${READ(SKY_N, SKY_Z, 'tauSky', 'vsky')}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= P.cnt2.z) { return; }
  let E = eps[i]; var O: EL;
  if (E.a.w <= 0.0) { els[i] = O; return; }
  let kind = u32(E.m.x); let n = E.n.xyz;
  let loc = mix(1.0, E.m.y, P.look2.y);
  let rel = (E.c.xyz - P.crown.xyz) / vec3f(P.crown.w, P.crown2.x, P.crown.w);
  let radial = normalize(rel + vec3f(0, 0.15, 0));
  var cl = radial; var th = E.m.z;
  if (kind < 4u) {
    let q = u32(E.m.w);
    cl = normalize(vec3f(f32(q & 63u), f32((q >> 6u) & 63u), f32((q >> 12u) & 63u)) / 31.5 - 1.0 + vec3f(0, 1e-3, 0));
    th = f32(q >> 18u) / 63.0;
  }
  var sv = vec4f(0);
  for (var k = 0u; k < 4u; k++) {
    let D = dirs[k]; let L = D.d.xyz;
    let push = select(0.03, E.c.w + 0.03, kind >= 3u);
    let tau = tauSun(D, k, E.c.xyz + L * push) * P.ext.x;
    var v = exp(-tau / loc);
    let coh = P.look2.z;
    let h = mix(fract(E.m.z * 7.31 + f32(k) * 0.37), fract(th + f32(k) * 0.37), mix(0.45, 0.8, coh));
    let hard = smoothstep(h - 0.15, h + 0.15, v * 1.3 - 0.15);
    v = mix(v, hard, P.ext.z * select(1.0, 0.3, kind >= 3u));
    let form = saturate(0.55 + 0.75 * dot(radial, L));
    v = mix(v, v * (0.35 + 1.1 * form), P.look.w);
    let cf = saturate(0.5 + 0.8 * dot(cl, L));
    sv[k] = mix(v, v * (0.3 + 1.4 * cf), P.look2.x * select(1.0, 0.0, kind == 4u));
  }
  O.s = saturate(sv);
  var fr = 0.0; var bk = 0.0; var op = 0.0; var ws = 0.0; var bent = vec3f(0);
  for (var k = 0u; k < ${NSKY}u; k++) {
    let D = dirs[4u + k]; let L = D.d.xyz; let w = 0.6 + 0.6 * L.y;
    let v = exp(-tauSky(D, k, E.c.xyz + L * 0.05) * P.ext.y);
    let c = dot(n, L);
    fr += w * v * max(c, 0.0); bk += w * v * max(-c, 0.0); op += w * v; ws += w; bent += L * v * w;
  }
  let nrm = 1.0 / (ws * 0.62);
  let ck = mix(1.0, 0.55 + 0.9 * saturate(0.5 + 0.7 * cl.y), P.look2.x * select(1.0, 0.0, kind == 4u)) * loc;
  O.k = vec4f(fr * nrm * ck, bk * nrm * ck, op / ws * ck, 0.0);
  O.b = vec4f(normalize(mix(normalize(bent + radial * 0.3 * ws * 0.2 + vec3f(0, 1e-3, 0)), cl, 0.6 * P.look2.x)), 0.0);
  els[i] = O;
}`;

export const DRAW =
  HEAD +
  /* wgsl */ `
struct BV { d: vec4f, r: vec4f, u: vec4f, e: vec4f, s: vec4f, t: vec4f, o: vec4f };
@in ro eps: array<EP>; @in ro els: array<EL>; @in ro bvs: array<BV>;
@in uniform bu: vec4u;
struct VO {
  @builtin(position) pos: vec4f, @location(0) @interpolate(flat) a: vec4f, @location(1) @interpolate(flat) b: vec4f, @location(2) c: vec4f, @location(3) cl: vec2f
};
fn gph(c: f32) -> f32 { let x = saturate(0.5 + 0.5 * c); return 0.6667 * x * sqrt(x) * (1.0 - 0.23 * (1.0 - x)); }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; o.pos = vec4f(2, 2, 0, 1);
  let V = bvs[bu.x + ii];
  var i = vi / 4u; let cn = vi % 4u;
  let nf = P.cnt.y * P.cnt.z;
  let drawn = min(nf, u32(f32(nf) * V.t.z));
  var grow = 1.0;
  if (i < drawn) { grow = V.t.w; } else { i = nf + (i - drawn); }
  if (i >= P.cnt2.z) { return o; }
  let E = eps[i]; if (E.a.w <= 0.0) { return o; }
  let Lt = els[i];
  let kind = u32(E.m.x); let tv = V.d.xyz;
  let steep = smoothstep(0.45, 1.3, asin(clamp(tv.y, -1.0, 1.0)));
  if (kind < 2u) { grow *= mix(1.0, P.crown2.y, steep); }
  var ax = E.a.xyz * grow; var hw = E.c.w * grow;
  let len = max(length(ax), 1e-5); let d = ax / len;
  var n = E.n.xyz; var sd: vec3f;
  let mpp = V.e.w;
  var under = 0.0;
  if (kind == 0u) {
    sd = normalize(cross(d, n) + vec3f(1e-6, 0, 0));
    let f = dot(n, tv);
    if (f < 0.0) { n = -n; under = 1.0; }
    if (fract(E.m.z * 3.17) < P.crown2.z) { under = 1.0; }
    let pl = length(sd - tv * dot(sd, tv));
    if (pl < 0.7) {
      var s2 = cross(d, tv);
      if (dot(s2, s2) > 1e-4) {
        s2 = normalize(s2) * sign(dot(sd, s2) + 1e-4); sd = normalize(mix(s2, sd, pl / 0.7 * 0.5));
      }
    }
    let pa = length(d - tv * dot(d, tv));
    if (pa < 0.6) {
      var a2 = cross(tv, sd);
      if (dot(a2, a2) > 1e-4) {
        a2 = normalize(a2) * sign(dot(d, a2) + 1e-4); ax = normalize(mix(a2, d, pa / 0.6 * 0.6)) * len;
      }
    }
  } else {
    sd = cross(d, tv); if (dot(sd, sd) < 1e-6) { sd = V.r.xyz; } sd = normalize(sd);
  }
  let minw = mpp * 0.6;
  if (hw < minw) {
    let keep = hw / minw;
    if (kind >= 3u) { if (fract(E.m.z * 5.3 + f32(ii) * 0.618) > keep * 1.3) { return o; } }
    else { if (fract(E.m.z * 5.3 + f32(ii) * 0.618) > max(keep, 0.25)) { return o; } }
    hw = minw;
  }
  if (len < minw) { ax = d * minw; }
  var p: vec3f;
  if (kind == 0u || kind == 2u) {
    var q = array<vec2f, 4>(vec2f(-1, 0), vec2f(-0.15, 1), vec2f(1, 0), vec2f(-0.15, -1));
    p = E.c.xyz + ax * q[cn].x + sd * q[cn].y * hw;
  } else {
    var q = array<vec2f, 4>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, 1));
    let tp = select(1.0, select(1.15, 0.7, q[cn].x > 0.0), kind == 1u);
    p = E.c.xyz + ax * q[cn].x + sd * q[cn].y * hw * tp;
  }
  let r = p - P.ctr.xyz;
  let tc = vec2f((dot(r, V.r.xyz) - V.r.w) / V.e.x, (dot(r, V.u.xyz) - V.u.w) / V.e.y);
  var z = (dot(r, tv) - V.d.w) / V.e.z;
  if (kind == 4u) {
    z += (E.c.w * 0.5 + P.look2.w - select(0.0, 0.1, E.m.w > 0.3 && E.m.w < 0.9 && E.c.w < 0.06)) / V.e.z;
  }
  let px = V.s.xy + vec2f(tc.x * 0.5 + 0.5, 0.5 - tc.y * 0.5) * V.s.zw;
  o.pos = vec4f(px.x / V.t.x * 2.0 - 1.0, 1.0 - px.y / V.t.y * 2.0, clamp(0.5 + 0.48 * z, 0.01, 0.99), 1.0);
  o.cl = tc;

  let kT = P.ext.w; let wrap = P.look.z;
  let coh = P.look2.z;
  let lv = 1.0 + (fract(E.m.z * 13.7) - 0.5) * mix(0.7, 0.4, coh);
  var sun = vec4f(0); var sky = 0.0; var tone = E.n.w; var wood = 0.0; var tr = 0.0;
  let front = select(Lt.k.x, Lt.k.y, dot(E.n.xyz, tv) < 0.0); let back = select(Lt.k.y, Lt.k.x, dot(E.n.xyz, tv) < 0.0);
  if (kind == 0u) {
    for (var k = 0u; k < 4u; k++) {
      let L = P.sun[k].xyz; let nl = dot(n, L); let mu = dot(tv, L);
      let nc = dot(normalize(n * 0.6 + Lt.b.xyz * 0.8), L);
      let gr = mix(mix(saturate(nl), saturate((nc + 0.3) / 1.3) * 0.85, mix(0.4, 0.65, coh)), gph(mu), wrap);
      let gt = mix(saturate(-nl), gph(-mu), wrap + 0.2);
      sun[k] = Lt.s[k] * (gr + kT * 0.8 * gt) * lv;
    }
    sky = (mix(front + kT * back, Lt.k.z * (0.8 + 0.5 * kT), mix(0.35, 0.55, coh)) + 0.08 * (1.0 + kT) * Lt.k.z) * lv;
    tr = under;
  } else if (kind == 1u) {
    let m = normalize(n + Lt.b.xyz * 0.6);
    for (var k = 0u; k < 4u; k++) {
      let L = P.sun[k].xyz; let mu = dot(tv, L); let nl = dot(m, L);
      let gr = mix(gph(mu), saturate((nl + 0.5) / 1.5) * 0.8, 0.45);
      let gt = mix(gph(-mu), saturate((0.3 - nl) / 1.3) * 0.5, 0.45);
      sun[k] = Lt.s[k] * (gr + kT * gt) * 1.25 * mix(1.0, lv, 0.6);
    }
    sky = Lt.k.z * (0.75 + 0.35 * dot(m, Lt.b.xyz)) * (1.0 + kT * 0.6);
  } else if (kind == 2u) {
    for (var k = 0u; k < 4u; k++) { sun[k] = Lt.s[k] * (0.25 + 0.5 * saturate(dot(tv, P.sun[k].xyz) * 0.5 + 0.5)); }
    sky = Lt.k.z; tr = 1.0; tone = 1.0;
  } else {
    wood = 1.0;
    for (var k = 0u; k < 4u; k++) {
      let L = P.sun[k].xyz;
      sun[k] = Lt.s[k] * (0.08 + 0.6 * saturate(dot(normalize(tv + vec3f(0, 0.3, 0)), L) * 0.6 + 0.4));
    }
    sky = Lt.k.z * 0.8;
    tone = select(0.0, E.n.w, kind == 4u);
    tr = select(0.45, E.m.w, kind == 4u);
  }
  o.a = saturate(sun / ${SUNMAX});
  o.b = vec4f(saturate(sky / ${SKYMAX}), tone, wood, 1.0);
  o.c = vec4f(saturate(z * 0.5 + 0.5), tr, 0.0, 1.0);
  return o;
}
struct FO { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f };
@fragment fn fs(i: VO) -> FO {
  if (abs(i.cl.x) > 0.995 || abs(i.cl.y) > 0.995) { discard; }
  return FO(i.a, i.b, i.c);
}`;

export const RESOLVE = /* wgsl */ `
struct BV { d: vec4f, r: vec4f, u: vec4f, e: vec4f, s: vec4f, t: vec4f, o: vec4f };
@in ro bvs: array<BV>; @in uniform bu: vec4u;
@in tex sa; @in tex sb; @in tex sc;
@in out da: rgba8unorm; @in out db: rgba8unorm; @in out dc: rgba8unorm;
@in rw stat: array<atomic<u32>>;
var<workgroup> acc: array<atomic<u32>, 8>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) li: u32) {
  let V = bvs[bu.x + id.z]; let sz = vec2u(V.s.zw) / 2u;
  if (li < 8u) { atomicStore(&acc[li], 0u); }
  workgroupBarrier();
  if (id.x < sz.x && id.y < sz.y) {
    let p0 = vec2i(V.s.xy) + vec2i(id.xy) * 2;
    var a = vec4f(0); var b = vec4f(0);
    for (var k = 0; k < 4; k++) {
      let p = p0 + vec2i(k & 1, k >> 1); a += textureLoad(sa, p, 0); b += textureLoad(sb, p, 0);
    }
    let q = vec2i(V.o.xy) + vec2i(id.xy);
    textureStore(da, q, b * 0.25); textureStore(db, q, a * 0.25);
    if ((id.x & 1u) == 0u && (id.y & 1u) == 0u) {
      var h = vec4f(0);
      for (var k = 0; k < 16; k++) { h += textureLoad(sc, p0 + vec2i(k & 3, k >> 2), 0); }
      textureStore(dc, q / 2, vec4f(h.x, h.y, h.w, 16.0) / 16.0);
    }
    if (V.d.y > 0.99 && b.w > 0.0) {
      atomicAdd(&acc[6], u32((a.x + a.y + a.z + a.w) * 4.0)); atomicAdd(&acc[7], u32(b.w * 16.0));
    }
    if (V.d.y < 0.2 && b.w > 0.0 && ((id.x + id.y) & 1u) == 0u) {
      let s = vec4u(a * 16.0);
      atomicAdd(&acc[0], s.x); atomicAdd(&acc[1], s.y); atomicAdd(&acc[2], s.z); atomicAdd(&acc[3], s.w);
      atomicAdd(&acc[4], u32(b.w * 16.0)); atomicAdd(&acc[5], u32(b.x * 16.0));
    }
  }
  workgroupBarrier();
  if (li < 8u) { let v = atomicLoad(&acc[li]); if (v > 0u) { atomicAdd(&stat[bu.y * 8u + li], v); } }
}`;
export const MEANS = /* wgsl */ `
@in ro stat: array<u32>; @in rw means: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let o = id.x * 8u; if (o >= arrayLength(&stat)) { return; }
  let n = max(f32(stat[o + 4u]), 1.0);
  means[id.x * 2u] = vec4f(f32(stat[o]), f32(stat[o + 1u]), f32(stat[o + 2u]), f32(stat[o + 3u])) / n * ${SUNMAX};
  means[id.x * 2u + 1u] = vec4f(f32(stat[o + 5u]) / n * ${SKYMAX}, f32(stat[o + 6u]) / max(f32(stat[o + 7u]), 1.0) * ${SUNMAX}, 0.0, 0.0);
}`;

export const DEPTHS = (G) => /* wgsl */ `
struct BV { d: vec4f, r: vec4f, u: vec4f, e: vec4f, s: vec4f, t: vec4f, o: vec4f };
@in ro bvs: array<BV>; @in uniform bu: vec4u; @in tex sc; @in rw grid: array<f32>;
const G = ${G}u;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = (G + 1u) * (G + 1u); if (id.x >= n) { return; }
  let V = bvs[bu.x + id.y];
  let g = vec2f(f32(id.x % (G + 1u)), f32(id.x / (G + 1u))) / f32(G);
  var s = 0.0; var w = 0.0; var s2 = 0.0; var w2 = 0.0;
  for (var j = -4; j <= 4; j++) { for (var i = -4; i <= 4; i++) {
    let o = vec2f(f32(i), f32(j)) / (f32(G) * 3.0);
    let uv = g + o; if (any(uv < vec2f(0)) || any(uv >= vec2f(1))) { continue; }
    let c = textureLoad(sc, vec2i(V.s.xy + uv * V.s.zw), 0);
    let k = exp(-f32(i * i + j * j) / 6.0) * c.w;
    s += c.x * k; w += k; s2 += c.x; w2 += c.w;
  } }
  let wide = select(0.5, s2 / max(w2, 1e-3), w2 > 0.0);
  let z = (s + wide * 0.5) / (w + 0.5);
  grid[u32(V.o.z) * n + id.x] = V.d.w + (z * 2.0 - 1.0) * V.e.z;
}`;
