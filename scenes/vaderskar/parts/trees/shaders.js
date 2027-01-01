import { TB, NV, TS } from './tufts.js';
const f = (x) => (+x).toFixed(5);
const v3 = (a) => `vec3f(${a.map(f).join(',')})`;

export const CHUNK = 64,
  BCHUNK = 32;

export const COMMON = /* wgsl */ `
const PI = 3.14159265;
const NV = ${NV}u; const TS = ${f(TS)};
const WCAP = 512u;
var<private> TVD: array<vec3f, ${NV}> = array<vec3f, ${NV}>(${TB.map((b) => v3(b.d)).join(',')});
var<private> TVU: array<vec3f, ${NV}> = array<vec3f, ${NV}>(${TB.map((b) => v3(b.u)).join(',')});
var<private> TVR: array<vec3f, ${NV}> = array<vec3f, ${NV}>(${TB.map((b) => v3(b.r)).join(',')});

struct Tuft { c: vec4f, q: vec4f, k: vec4u, e: vec4f };
struct TProto { a: vec4f, b: vec4u, c: vec4u };
struct GT { c: vec4f, q: vec4f, b: vec4f, l: vec4f, o: vec4f, t: vec4f, m: vec4f, id: vec4u, cv: vec4u };
fn turnOf(x: f32) -> u32 { return u32(x) & 3u; }
fn prioOf(x: f32) -> f32 { return f32(u32(x) >> 2u); }
struct Model { a: vec4u, b: vec4f, c: vec4f, d: vec4u, e: vec4u, g: vec4f, h: vec4f, x: vec4f, y: vec4f };
struct Spec {
  R: vec4f, T: vec4f, Rb: vec4f, Y: vec4f, twig: vec4f, fruit: vec4f, wind: vec4f, bark: vec4f, bl: vec4f, bh: vec4f, bm: vec4f, sw: vec4f
};
struct Tree { a: vec4f, b: vec4f, c: vec4f, d: vec4f };

fn qrot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn qinv(q: vec4f) -> vec4f { return vec4f(-q.xyz, q.w); }
fn un4(u: u32) -> vec4f { return unpack4x8unorm(u); }
fn hu(x: u32) -> f32 {
  var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; v = (v >> 22u) ^ v;
  return f32(v) / 4294967296.0;
}
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn corner(i: u32) -> vec2f {
  var k = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  return k[i % 6u];
}
fn pickView(v: vec3f) -> u32 {
  var b = 0u; var bd = -2.0; for (var i = 0u; i < NV; i++) { let d = dot(v, TVD[i]); if (d > bd) { bd = d; b = i; } }
  return b;
}
fn sunLocal(k: u32, s: vec3f) -> vec3f {
  var c = array<vec2f, 4>(vec2f(1, 0), vec2f(0, 1), vec2f(-1, 0), vec2f(0, -1)); let t = c[k];
  return vec3f(t.x * s.x + t.y * s.z, s.y, -t.y * s.x + t.x * s.z);
}
fn atlasUV(t: u32, cols: u32, rows: u32, tile: f32, uv: vec2f, lod: f32) -> vec2f {
  let m = min(0.5, 0.5 * exp2(ceil(lod)) / tile);
  return (vec2f(f32(t % cols), f32(t / cols)) + clamp(uv, vec2f(m), vec2f(1.0 - m))) / vec2f(f32(cols), f32(rows));
}

fn impRight(tv: vec3f) -> vec3f {
  let r = cross(vec3f(0, 1, 0), tv); if (dot(r, r) < 1e-5) { return vec3f(1, 0, 0); }
  return normalize(r);
}

fn aggN(n: vec3f, o: vec3f) -> vec3f { return normalize(n * 0.6 + o + vec3f(0, 1e-3, 0)); }
fn gph(c: f32) -> f32 { let x = saturate(0.5 + 0.5 * c); return 0.6667 * x * sqrt(x) * (1.0 - 0.23 * (1.0 - x)); }
fn aggResp(m: vec3f, L: vec3f, v: vec3f, flat_: f32) -> vec2f {
  let mu = dot(v, L); let d = dot(m, L);
  let iso = vec2f(gph(mu), gph(-mu));
  let w = 0.2;
  let dir = vec2f(saturate((d + w) / (1.0 + w)), saturate((w - d) / (1.0 + w)));
  let k = 0.65 + 0.2 * flat_;
  return mix(iso, dir * vec2f(1.0, 0.7), k);
}
fn leafAlb(S: Spec, tone: f32) -> vec3f {
  let a = mix(S.R.rgb * vec3f(0.74, 0.8, 0.9), S.R.rgb, saturate(tone * 2.0));
  return mix(a, S.Y.rgb, saturate(tone * 2.0 - 1.0) * 0.8);
}
fn barkAlb(S: Spec, hm: f32, dead: f32) -> vec3f {
  let c = mix(S.bl.rgb, S.bh.rgb, smoothstep(S.bark.z - S.bark.w, S.bark.z + S.bark.w, hm));
  return mix(c, vec3f(0.2, 0.19, 0.175), dead * 0.8);
}
`;

export const FRAME =
  COMMON +
  /* wgsl */ `
struct FU {
  eye: vec4f,
  fwd: vec4f,
  right: vec4f,
  up: vec4f,
  sun: vec4f,
  lod: vec4f,
  cap: vec4f,
  atl: vec4f,
  wind: vec4f,
  look: vec4f,
  look2: vec4f,
  tint: vec4f,
  look3: vec4f,
  geo: vec4f,
  lf: vec4f,
  leye: vec4f,
  hold: vec4f,
  close: vec4f,
  close2: vec4f,
};
@in uniform U: FU;
@in ro models: array<Model>; @in ro specs: array<Spec>;
struct Vis { a: vec4f, b: vec4f, c: vec4f, d: vec4f, s0: vec4f, s1: vec4f, k: vec4f, q: vec4f };

fn toW(V: Vis, l: vec3f) -> vec3f {
  return vec3f((V.b.x * l.x - V.b.y * l.z) * V.b.z, l.y, (V.b.y * l.x + V.b.x * l.z) * V.b.z);
}
fn toL(V: Vis, w: vec3f) -> vec3f { return vec3f(V.b.x * w.x + V.b.y * w.z, w.y, -V.b.y * w.x + V.b.x * w.z); }
fn lodMpp(d: f32) -> f32 { return d / U.leye.w * U.geo.w; }
fn held() -> bool { return U.hold.x > 0.5; }
fn inFr(c: vec3f, R: f32, eye: vec3f, f: vec3f, rt: vec3f, up: vec3f) -> bool {
  let r = c - eye; let z = dot(r, f);
  if (z < -R) { return false; }
  let tx = length(rt); let ty = length(up);
  return abs(dot(r, rt / tx)) <= z * tx + R * 1.3 && abs(dot(r, up / ty)) <= z * ty + R * 1.3;
}
fn geoOver(dem: f32) -> f32 { return max(dem / (U.geo.y * ${f(32 * 0.8)}), 1.0); }
fn fineLim(needle: bool) -> f32 { return U.lod.z * select(1.0, 0.85, needle); }
fn fineAt(needle: bool) -> f32 { return fineLim(needle) / select(1.0, U.hold.z, held()); }
fn geoLim(needle: bool, prio: f32, over: f32) -> f32 {
  if (needle) { return fineAt(true); }
  return U.geo.x * mix(1.0, U.geo.z, prio) / mix(pow(over, 0.7), 1.0 + (over - 1.0) * 0.3, prio);
}
fn geoKeep(mpp: f32, needle: bool, over: f32) -> f32 {
  let q = 0.012 / max(mpp, 1e-4); return clamp(pow(q, 1.1), 0.55, 1.0) / sqrt(over);
}
fn bendK(y: f32) -> f32 { let q = y * y; return 0.7 * q + 0.3 * q * q; }
fn world(V: Vis, l: vec3f) -> vec3f { return V.a.xyz + (l + vec3f(V.d.x, 0, V.d.y) * max(l.y, 0.0)) * V.a.w; }

fn swingKey(i: i32, s: u32) -> f32 {
  let k = bitcast<u32>(i) * 2654435761u + s * 40503u;
  let burst = hu((bitcast<u32>(i >> 2u)) * 2246822519u + s * 977u);
  let a = (0.25 + 0.75 * hu(k)) * (0.45 + 0.75 * burst);
  let sg = select(-1.0, 1.0, (i & 1) == 0);
  return sg * select(a, a * 0.2 - 0.3, hu(k + 77u) < 0.04);
}
fn swing(t: f32, hz: f32, s: u32) -> f32 {
  var x = t * hz * 2.0 + f32(s % 97u) * 0.37;
  x += 0.45 * sin(x * 0.71 + f32(s % 13u)) + 0.3 * sin(x * 0.293 + f32(s % 7u));
  let i = i32(floor(x)); let f = x - floor(x);
  return mix(swingKey(i, s), swingKey(i + 1, s), 0.5 - 0.5 * cos(3.14159 * f)) * 1.7;
}
fn gustSoft(xz: vec2f, t: f32) -> f32 {
  let q = xz - frame.windDir * (t * max(frame.windSpeed, 0.5) * 1.1);
  let side = vec2f(-frame.windDir.y, frame.windDir.x);
  let r = vec2f(dot(q, frame.windDir), dot(q, side));
  let a = noiseTex(r / vec2f(160.0, 260.0), 4.0).r;
  let b = noiseTex(r / vec2f(47.0, 71.0) + vec2f(t * 0.013, 0.37), 5.0).g;
  return clamp(0.25 + 1.5 * (a * 0.65 + b * 0.35), 0.0, 1.6);
}
fn gustAt(p: vec2f, t: f32) -> f32 {
  if (U.hold.w <= 0.0) { return saturate((windGust(p, t) - 0.55) / 0.9); }
  var g = 0.0;
  for (var k = -2; k <= 2; k++) { g += gustSoft(p, t + f32(k) * 0.3) * (3.0 - abs(f32(k))); }
  return saturate((g / 9.0 - 0.55) / 0.9);
}
fn swayAt(T: Tree, S: Spec, t: f32) -> vec4f {
  let g = gustAt(T.a.xz, t); let g2 = gustAt(T.a.xz, t - 0.7);
  let hz = S.wind.x * (0.85 + 0.3 * fract(T.c.w * 7.13));
  let sd = u32(T.c.w * 65536.0);
  let amp = U.wind.z * T.d.w * (1.3 - S.bl.w * 0.8);
  let along = (0.3 + 0.7 * g2) * 0.6 + (0.25 + 0.75 * g) * swing(t, hz, sd) * 0.6;
  let side = (0.2 + 0.6 * g) * swing(t, hz * 0.83, sd + 101u) * 0.3;
  let d = U.wind.xy;
  let o = (d * along + vec2f(-d.y, d.x) * side) * amp * 0.014;
  return vec4f(o.x, 0, o.y, g * U.wind.z * T.d.w);
}
fn treeClip(p: vec3f, lift: f32) -> vec4f {
  let toE = U.eye.xyz - p; let de = max(length(toE), 1e-3); let r = toE / de;
  let k = smoothstep(0.55, 0.85, r.y) * smoothstep(200.0, 500.0, de) * select(1.0, 0.0, U.cap.z > 0.5);
  return toClip(p + r * min((1.0 + min(lift, 0.5)) * k, de * 0.5));
}
fn moveAt(V: Vis, M: Model, S: Spec, l: vec3f, ph: f32, reach: f32, sw: vec4f, t: f32) -> vec3f {
  let y = max(l.y / M.b.x, 0.0); let b = bendK(y);
  var o = sw.xyz * b * M.b.x * V.a.w;
  if (reach > 0.0) {
    let hz = S.wind.y * (0.85 + 0.3 * ph) * (1.15 - 0.3 * reach);
    let sd = u32(ph * 255.0) * 131u + u32(V.c.w * 4096.0);
    let r = reach * 4.0; let arm = min(r * r / (r + 0.8) / 1.2, 1.6);
    let a = arm * S.sw.x * (0.6 + 0.8 * sw.w) * min(U.wind.z * 1.2, 1.4) * V.d.w;
    let ang = ph * 6.2832; let ax = normalize(U.wind.xy + vec2f(cos(ang), sin(ang)) * 0.9);
    let s1 = swing(t, hz, sd) + 0.25 * swing(t, hz * 2.17, sd + 7u); let s2 = 0.45 * swing(t, hz * 0.87, sd + 13u);
    let h = ax * s1 + vec2f(-ax.y, ax.x) * s2 + U.wind.xy * sw.w * 0.9;
    o += vec3f(h.x, S.sw.y * swing(t, hz * 1.13, sd + 29u) - 0.2 * sw.w, h.y) * a;
  }
  return o;
}
`;

export const SHARED_LIGHT = /* wgsl */ `
fn otherShadow(V: Vis, M: Model, p: vec3f) -> f32 {
  if ((u32(U.wind.w) & 4u) != 0u) { return 1.0; }
  let L = frame.sunDir;
  let c = world(V, toW(V, vec3f(M.x.x, M.b.w, M.x.y))).xz; let R = M.x.z * V.a.w * V.b.z * 0.95;
  let ll = max(length(L.xz), 1e-3); let d = L.xz / ll;
  let rel = p.xz - c; let b = dot(rel, d); let cc = dot(rel, rel) - R * R;
  let exitd = max(-b + sqrt(max(b * b - cc, 0.0)), 0.0) / ll;
  let topd = max(V.a.y + M.b.x * V.a.w - p.y, 0.0) / max(L.y, 0.1);
  let q = p + L * (min(exitd, topd) + 0.5);
  let o = vec3f(d.y, 0, -d.x) * 0.35;
  var s = 0.0;
  for (var k = 0; k < 2; k++) { s += sunShadowFast(q + o * (f32(k) * 2.0 - 1.0)); }
  return 0.5 * s;
}
fn tintOf(V: Vis, S: Spec) -> vec3f {
  let k = U.look3.z;
  let t = (V.c.y - 0.5) * 0.4 * k; let h = saturate(0.5 + (V.c.z - 0.5) * k);
  let g = select(U.look3.y, U.look3.x, S.T.w > 0.5);
  return (1.0 + t * vec3f(1.0, 0.9, 0.7)) * mix(vec3f(0.94, 1.0, 1.08), vec3f(1.1, 1.0, 0.88), h) * U.tint.rgb * g * models[u32(V.b.w)].y.rgb;
}
fn nearTint(V: Vis, S: Spec) -> vec3f { return tintOf(V, S) * models[u32(V.b.w)].h.rgb; }
fn off(bit: u32) -> bool { return (u32(U.wind.w) & bit) != 0u; }
fn sunVis(x: f32) -> f32 {
  if (off(1u)) { return 1.0; }
  let v = saturate(x); return pow(mix(v, smoothstep(0.08, 0.85, v), 0.7), U.look2.w);
}
fn occOf(x: f32) -> f32 { if (off(2u)) { return 1.0; } return saturate(1.0 - (1.0 - x) * U.look2.x); }
struct TL { a: vec4f, b: vec4f };
fn tuftLight(V: Vis, M: Model, p: vec3f, o: vec3f, sv: f32, osh: f32) -> TL {
  let hy = max((M.b.x - M.b.z) * 0.5, 0.5);
  let rel = (p - world(V, toW(V, vec3f(M.x.x, M.b.w, M.x.y)))) / max(vec3f(M.x.z * V.b.z, hy, M.x.z * V.b.z) * V.a.w, vec3f(0.3));
  let t = vk_cvTuft(p, o, rel, normalize(U.eye.xyz - p), sv, osh);
  return TL(t.a, t.b);
}
fn pk(v: vec4f) -> u32 { return pack4x8unorm(vec4f(sqrt(saturate(v.rgb / 6.0)), v.w)); }
fn upk(v: u32) -> vec4f { let q = unpack4x8unorm(v); return vec4f(q.rgb * q.rgb * 6.0, q.w); }
`;

export const CULL =
  FRAME +
  /* wgsl */ `
@in ro trees: array<Tree>;
@in rw vis: array<Vis>;
@in rw args: array<atomic<u32>>;
@in rw chunks: array<vec2u>;
@in rw wlist: array<u32>;
@in ro plan: array<vec4f>;
struct Seen { px: f32, dist: f32, ok: bool };
fn see(T: Tree, M: Model) -> Seen {
  var s = Seen(0, 0, false);
  let h = M.b.x * T.a.w; let R = max(h * 0.55, M.b.y * T.a.w * T.b.z) + 0.5;
  let c = T.a.xyz + vec3f(0, h * 0.5, 0);
  if (!inFr(c, R, U.eye.xyz, U.fwd.xyz, U.right.xyz, U.up.xyz)) { return s; }
  s.dist = max(length(c - U.leye.xyz), 0.5);
  s.px = max(h, M.x.z * T.a.w * 2.0) / s.dist * U.leye.w;
  s.ok = s.px >= 1.5;
  return s;
}
fn keepOf(M: Model, px: f32, prio: f32) -> f32 {
  let q = px / U.lod.y * mix(1.0, 1.8, prio);
  return clamp(q * q * clamp(1200.0 / max(f32(M.a.y), 1.0), 0.6, 2.5), 0.25, 1.0);
}
@compute @workgroup_size(64) fn demand(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (f32(i) >= U.sun.w || U.cap.z > 0.5) { return; }
  let T = trees[i]; let M = models[u32(T.b.w)]; let s = see(T, M);
  if (!s.ok || s.px < select(U.lod.x, U.atl.y, prioOf(T.c.x) > 0.5) * 0.8) { return; }
  let needle = specs[M.e.x].T.w > 0.5; let prio = prioOf(T.c.x); let kp = keepOf(M, s.px, prio);
  atomicAdd(&args[16], u32(f32(M.a.y) * kp));
  let R = M.x.z * T.a.w; let mpp = lodMpp(max(s.dist - R * 0.5, 0.5));
  let lim = geoLim(needle, prio, 1.0);
  if (!needle && mpp < lim * 1.25) {
    let share = saturate((lim * 1.2 - mpp) / max(lodMpp(R * 1.5) + lim * 0.4, 1e-4)) * select(0.85, 0.6, s.dist < R * 2.0);
    let per = ceil(max(bitcast<f32>(M.e.w) * geoKeep(max(mpp, U.lod.z), needle, 1.0), 1.0) / 32.0 - 0.2) * 32.0;
    atomicAdd(&args[19], u32(f32(M.a.y) * kp * share * per));
  }
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (f32(i) >= U.sun.w) { return; }
  let T = trees[i]; let mi = u32(T.b.w); let M = models[mi]; let s = see(T, M);
  if (!s.ok) { return; }
  let S = specs[M.e.x]; let px = s.px;
  var V: Vis; V.a = T.a; V.b = T.b; V.c = T.c; V.d = T.d;
  let wk = smoothstep(60.0, 200.0, px) * select(1.0, 0.0, U.cap.z > 0.5);
  if (wk > 0.0) { V.s0 = swayAt(T, S, U.eye.w) * wk; V.s1 = swayAt(T, S, U.fwd.w) * wk; }
  let budget = U.look3.w;
  let over = max(f32(atomicLoad(&args[16])) / budget, 1.0);
  let farPx = select(U.lod.x, U.atl.y, prioOf(T.c.x) > 0.5) * pow(over, 0.3);
  var fade = select(smoothstep(farPx * 0.85, farPx * 1.15, px), 0.0, U.cap.z > 0.5);
  var keep = max(keepOf(M, px, prioOf(T.c.x)) / pow(over, mix(0.6, 0.2, prioOf(T.c.x))), 0.15);
  var nt = u32(ceil(f32(M.a.y) * keep));
  var lod = select(1u, 0u, (s.dist - M.x.z) * 1150.0 / U.leye.w < U.lod.w);
  if (held() && U.cap.z < 0.5) {
    let Q = plan[i]; fade = select(0.0, 1.0, Q.x > 0.0); keep = select(1.0, Q.x, Q.x > 0.0); nt = u32(Q.y);
    lod = u32(Q.w); V.q = Q;
  }
  var nc = 0u; var at = 0u;
  if (fade > 0.0) {
    nc = (nt + ${CHUNK - 1}u) / ${CHUNK}u;
    at = atomicAdd(&args[17], nc);
    if (f32(at + nc) > U.cap.x) { fade = 0.0; nc = 0u; }
  }
  V.k = vec4f(fade, keep, px, f32(i));
  let slot = atomicAdd(&args[1], 1u);
  vis[slot] = V;
  if (fade > 0.0) {
    for (var k = 0u; k < nc; k++) { chunks[at + k] = vec2u(slot, k); }
    let w = mi * 2u + lod; let n = atomicAdd(&args[25u + w * 8u], 1u);
    if (n < WCAP) { wlist[w * WCAP + n] = slot; }
  }
}`;

export const FINISH =
  FRAME +
  /* wgsl */ `
@in rw args: array<u32>; @in rw disp: array<u32>;
@compute @workgroup_size(1) fn main() {
  let n = min(args[17], min(u32(U.cap.x), 65535u)); args[17] = n;
  disp[0] = n; disp[1] = 1u; disp[2] = 1u;
  let nw = arrayLength(&models) * 2u;
  for (var w = 0u; w < nw; w++) { args[25u + w * 8u] = min(args[25u + w * 8u], WCAP); }
}
/**/@compute @workgroup_size(1) fn fin2() { args[9] = min(args[18], u32(U.cap.y)); args[13] = min(args[20], u32(U.geo.y));  let dsx = 24u + arrayLength(&models) * 16u; args[dsx] = 6u; args[dsx + 1u] = args[5]; args[dsx + 8u] = ${BCHUNK * 6}u; args[dsx + 9u] = args[13]; }/*/dspeed-trees*/`;

export const EXPAND =
  FRAME +
  /* wgsl */ `
@in ro vis: array<Vis>; @in ro tufts: array<Tuft>; @in ro protos: array<TProto>;
@in rw args: array<atomic<u32>>;
@in ro chunks: array<vec2u>;
@in rw cards: array<vec2u>;
@in rw bch: array<vec2u>;
@in rw gts: array<GT>;
` +
  SHARED_LIGHT +
  /* wgsl */ `
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let ch = chunks[wg.x]; let V = vis[ch.x]; let M = models[u32(V.b.w)];
  let pi = ch.y * ${CHUNK}u + li;
  var nt = ceil(f32(M.a.y) * V.k.y); var geoOn = V.k.x >= 1.0;
  if (held()) { nt = V.q.y; geoOn = V.q.z > 0.5; }
  if (f32(pi) >= nt) { return; }
  let ti = M.a.x + pi; let F = tufts[ti]; let P = protos[F.k.w];
  let l = toW(V, F.c.xyz);
  let p = world(V, l); let rad = P.a.x * F.c.w * V.a.w;
  let r = p - U.eye.xyz; let z = dot(r, U.fwd.xyz);
  if (z < -rad) { return; }
  let tx = length(U.right.xyz); let ty = length(U.up.xyz);
  if (abs(dot(r, U.right.xyz / tx)) > z * tx + rad * 1.5 || abs(dot(r, U.up.xyz / ty)) > z * ty + rad * 1.5) { return; }
  let d = length(p - U.leye.xyz);
  let needle = P.b.w == 1u;
  let mpp = lodMpp(d);
  let prio = prioOf(V.c.x);
  let hsh = hu(ti * 31u + u32(V.k.w) * 7919u);
  let jit = 0.75 + 0.5 * hsh;
  let over = select(geoOver(f32(atomicLoad(&args[19]))), U.hold.y, held());
  let lim = geoLim(needle, prio, over);
  let fine = fineAt(needle);
  let bund = needle && M.h.w == 1.0 && mpp < U.atl.z && P.c.y > 0u;
  let cl = held() && V.q.z > 1.5;
  if (select(bund || mpp < lim * jit, mpp < U.close.x && P.c.y > 0u, cl) && geoOn) {
    let isFine = !bund && !cl && (needle || mpp < fine * jit);
    var keep: f32; var first: u32; var cnt: u32;
    if (bund) { keep = U.lf.w; first = P.c.x; cnt = P.c.y; }
    else if (cl) { keep = U.close.y / sqrt(over); first = P.c.x; cnt = P.c.y; }
    else if (isFine) {
      let q = mpp / fine; let full = select(0.5, 0.25, needle);
      keep = clamp(full * full / max(q * q, 1e-4), select(0.35, 0.12, needle), 1.0) * U.atl.w / select(1.0, U.hold.z, held());
      first = P.b.x; cnt = P.b.y;
    } else {
      keep = geoKeep(mpp, needle, over) * U.atl.w;
      first = P.c.x; cnt = P.c.y;
    }
    keep = clamp(keep, 0.05, 1.0);
    let n = max(1u, u32(f32(cnt) * keep)); let nc = (n + ${BCHUNK - 1}u) / ${BCHUNK}u;
    let slot = select(20u, 18u, isFine); let cap = select(u32(U.geo.y), u32(U.cap.y), isFine);
    var at = 0xffffffffu;
    if (atomicLoad(&args[slot]) < cap) { at = atomicAdd(&args[slot], nc); }
    if (at != 0xffffffffu && at + nc <= cap) {
      let g = atomicAdd(&args[21], 1u);
      let S = specs[M.e.x]; let kk = un4(F.k.z); let oa = un4(F.k.y);
      let m0 = moveAt(V, M, S, l, kk.y, kk.z, V.s0, U.eye.w); let m1 = moveAt(V, M, S, l, kk.y, kk.z, V.s1, U.fwd.w);
      var G: GT;
      G.c = vec4f(p + m0, F.c.w * V.a.w * pow(V.k.y, -0.4));
      G.q = F.q;
      G.b = vec4f(V.b.xyz, rad);
      let osh = otherShadow(V, M, p);
      G.l = vec4f(sunVis(un4(F.k.x)[turnOf(V.c.x)]) * osh, osh, oa.w * V.d.z, f32(n) / f32(cnt));
      G.o = vec4f(normalize(toW(V, oa.xyz * 2.0 - 1.0)), kk.x);
      G.t = vec4f(nearTint(V, S) * select(vec3f(1.0), vec3f(U.close2.w, 1.0, 2.0 - U.close2.w) * U.close.z * select(1.0, U.close2.z, V.q.z > 2.5), cl), kk.w);
      G.m = vec4f(m1 - m0, V.s0.w);
      let tl = tuftLight(V, M, p, G.o.xyz, G.l.x, osh);
      G.cv = vec4u(pk(tl.a), pk(tl.b), 0u, 0u);
      G.id = vec4u(first, n, M.e.x | (u32(saturate(M.y.w) * 255.0) << 8u) | select(0u, 65536u, cl), ti);
      gts[g] = G;
      let base = select(u32(U.cap.y), 0u, isFine);
      for (var k = 0u; k < nc; k++) { bch[base + at + k] = vec2u(g, k); }
      return;
    }
    if (at != 0xffffffffu) {
      let base = select(u32(U.cap.y), 0u, isFine);
      for (var k = at; k < cap; k++) { bch[base + k] = vec2u(0xffffffffu, 0u); }
    }
  }
  let s = atomicAdd(&args[5], 1u); cards[s] = vec2u(ch.x, ti);
  let oa = un4(F.k.y); let osh = otherShadow(V, M, p);
  var tl = tuftLight(V, M, p, normalize(toW(V, oa.xyz * 2.0 - 1.0)), un4(F.k.x)[turnOf(V.c.x)] * osh, osh);
  tl.b.w *= osh;
  cards[u32(U.cap.x) * ${CHUNK}u + s] = vec2u(pk(tl.a), pk(tl.b));
}`;

export const LIGHT =
  SHARED_LIGHT +
  /* wgsl */ `
@in ro vis: array<Vis>;
fn dither(p: vec2f, s: f32) -> f32 { return fract(frameNoise(p) + s * 0.7548); }
fn covTest(a: f32, nz: f32, soft: f32) -> bool {
  let spread = mix(0.35, 1.0, soft);
  return a > max(0.5 + (nz - 0.5) * spread, 0.02);
}
struct Sh { d: vec3f, i: vec3f };
fn shadeFoliage(tl: TL, alb: vec3f, tr: vec3f, m: vec3f, v: vec3f, r: vec2f, sv: f32, ao: f32, rough: f32, leaf: f32, agg: f32, gl: f32) -> Sh {
  let L = frame.sunDir; let E = frame.sunColor * (saturate(sv) * 2.160 * tl.b.w);
  let T = tr * U.look.z * leaf;
  var o: Sh;
  let cu = vk_cvTuftU(tl.a.w);
  o.d = E * (alb * r.x + T * r.y) + vk_cvTuftT(T, cu.y, ao);
  let w = alb + T;
  o.i = (alb * tl.a.rgb + T * tl.b.rgb * mix(1.0, 0.7, agg)) * vk_cvAmb(vk_cvDeep(ao, 1.000), w) + vk_cvMS(w, cu.x * leaf * 0.35);
  if (agg > 0.5) {
    let hv = normalize(L + v);
    o.d += E * (0.04 + 0.96 * vk_p5(1.0 - max(dot(hv, v), 0.0))) * 0.25 * (0.3 + 1.2 * r.x) * leaf;
    o.i += tl.a.rgb * 0.012 * ao * ao * leaf;
  } else {
    o.d += E * min(ggxSpecular(m, v, L, rough, vec3f(0.035)), vec3f(3.0)) * gl;
    o.i += tl.a.rgb * envBRDF(vec3f(0.035), rough, max(dot(m, v), 0.0)) * ao * ao * gl;
  }
  return o;
}
fn emit(o: Sh, p: vec3f, pp: vec3f, reactive: f32) -> SurfaceOut {
  let air = airLight(p);
  let c = (o.d + o.i) * air.transmittance + air.inscatter;
  return makeOutputLit(c, 1.0, p, pp, reactive, vkLuma(o.d * air.transmittance) / max(vkLuma(c), 1e-5));
}
`;

const tuftCommon = /* wgsl */ `
@in ro tufts: array<Tuft>; @in ro protos: array<TProto>;
`;

export const CARD =
  FRAME +
  LIGHT +
  tuftCommon +
  /* wgsl */ `
@in ro cards: array<vec2u>;
@in tex ta; @in tex tb;
struct CO {
  @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) p: vec3f, @location(2) @interpolate(flat) id: vec4u,
  @location(3) @interpolate(flat) q: vec4f, @location(4) @interpolate(flat) l: vec4f, @location(5) @interpolate(flat) o: vec4f, @location(6) mv: vec3f, @location(7) g: f32, @location(8) @interpolate(flat) ca: vec4f, @location(9) @interpolate(flat) cb: vec4f
  };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> CO {
  var o: CO; let cd = cards[ii]; let V = vis[cd.x]; let F = tufts[cd.y]; let P = protos[F.k.w];
  let M = models[u32(V.b.w)]; let S = specs[M.e.x];
  let kk = un4(F.k.z); let oa = un4(F.k.y);
  let l = toW(V, F.c.xyz); let w0 = world(V, l);
  let m0 = moveAt(V, M, S, l, kk.y, kk.z, V.s0, U.eye.w);
  let fl = sin(U.eye.w * S.wind.z * 3.0 + f32(cd.y) * 1.7) * 0.006 * S.wind.w * (0.3 + V.s0.w) * kk.w * min(U.wind.z, 1.5);
  let ctr = w0 + m0 + vec3f(0, fl, 0);
  let m1 = moveAt(V, M, S, l, kk.y, kk.z, V.s1, U.fwd.w);
  let tv = normalize(U.eye.xyz - ctr);
  let k = pickView(qrot(qinv(F.q), toL(V, normalize(U.leye.xyz - w0))));
  let u0 = toW(V, qrot(F.q, TVU[k])); var r = cross(u0, tv); if (dot(r, r) < 1e-4) { r = normalize(U.right.xyz); }
  r = normalize(r); let u = cross(tv, r);
  let grow = pow(V.k.y, select(-0.5, -0.42, S.T.w > 0.5)) * U.look2.z;
  let rad = P.a.x * F.c.w * V.a.w * grow;
  let c = corner(vi);
  let p = ctr + (r * c.x + u * c.y) * rad;
  o.pos = treeClip(p, 0.0); o.p = p; o.mv = m1 - m0;
  o.g = dot(r * c.x + u * c.y, frame.sunDir) * 1.6;
  o.uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
  o.id = vec4u(cd.x, F.k.w * NV + k, M.e.x, cd.y); o.q = F.q;
  let sv = un4(F.k.x)[turnOf(V.c.x)];
  let lod = clamp(log2(TS * length(U.eye.xyz - ctr) / U.right.w / (2.0 * rad)), -2.0, 4.0);
  let cl = cards[u32(U.cap.x) * ${CHUNK}u + ii]; o.ca = upk(cl.x); o.cb = upk(cl.y);
  o.l = vec4f(sv, o.cb.w, kk.x, lod);
  o.o = vec4f(normalize(toW(V, oa.xyz * 2.0 - 1.0)), oa.w);
  return o;
}
@fragment fn fs(i: CO) -> SurfaceOut {
  let V = vis[i.id.x];
  if (V.k.x < 1.0 && dither(i.pos.xy + 17.0, 0.3) >= V.k.x) { discard; }
  let cr = U.hold.w;
  let lod = max(i.l.w - 0.4 * cr, 0.0);
  let uv = atlasUV(i.id.y, u32(U.cap.w), u32(U.atl.x), TS, i.uv, lod);
  let A = textureSampleLevel(ta, sLinear, uv, lod);
  let nz = dither(i.pos.xy, f32(i.id.w % 61u) * 0.37);
  if (!covTest(A.a, nz, saturate(0.6 + i.l.w * 0.4 - 0.3 * cr))) { discard; }
  let B = textureSampleLevel(tb, sLinear, uv, lod) / A.a;
  let S = specs[i.id.z]; let M = models[u32(V.b.w)];
  let n = normalize(toW(V, qrot(i.q, A.rgb / A.a * 2.0 - 1.0)));
  let m = select(aggN(n, i.o.xyz), normalize(n * 0.75 + i.o.xyz * 1.1 + vec3f(0, 1e-3, 0)), cr > 0.0);
  let v = normalize(U.eye.xyz - i.p);
  let tone = saturate(B.x * 0.6 + i.l.z * 0.4);
  let calm = mix(0.6, 0.85, cr) + mix(0.4, 0.15, cr) * V.k.y;
  let tn = nearTint(V, S);
  var alb = leafAlb(S, 0.5 + (tone - 0.5) * calm);
  alb = mix(alb, S.Rb.rgb * (alb / max(S.R.rgb, vec3f(1e-3))), S.bh.w) * tn;
  alb = mix(alb, S.fruit.rgb, B.w); alb = mix(alb, S.twig.rgb, max(B.z * 0.7, S.Y.w));
  let ao = occOf(saturate(i.o.w * (0.4 - 0.15 * cr + (0.9 + 0.3 * cr) * B.y)) * V.d.z);
  let r = aggResp(m, frame.sunDir, v, S.fruit.w);
  var inner = clamp(0.85 + 0.06 * cr + i.g * (0.6 + 0.25 * cr) + (B.y - 0.6) * (1.6 + 0.8 * cr), 0.25, 1.0);
  if (off(8u)) { inner = 0.8; }
  let sv = sunVis(mix(M.g.z, i.l.x, calm)) * inner;
  let c = shadeFoliage(TL(i.ca, i.cb), alb, S.T.rgb * tn * (1.0 - B.w), m, v, r, sv, ao, S.R.w, 1.0 - B.z * 0.7, 1.0, 1.0);
  return emit(c, i.p, i.p + i.mv, 0.0);
}`;

export const BV = 12;
const GEO =
  FRAME +
  SHARED_LIGHT +
  /* wgsl */ `
@in ro bch: array<vec2u>;
@in ro gts: array<GT>;
struct Blade { a: vec4f, b: vec3f, n: u32, k: u32, h: f32, e: u32, x: f32 };
@in ro blades: array<Blade>;
fn gw(G: GT, v: vec3f) -> vec3f {
  let l = qrot(G.q, v); return vec3f((G.b.x * l.x - G.b.y * l.z) * G.b.z, l.y, (G.b.y * l.x + G.b.x * l.z) * G.b.z);
}
fn flutter(G: GT, S: Spec, h: f32) -> f32 {
  let t = U.eye.w; let gate = saturate(sin(t * 0.9 + h * 91.0 + f32(G.id.w)) * 1.5 - 0.3 + G.m.w);
  let fw = 6.2832 * S.wind.z * (0.7 + 0.6 * h);
  return sin(t * fw + h * 100.0) * S.wind.w * (0.15 + 0.85 * gate) * min(U.wind.z * 1.2, 1.5) * G.t.w;
}
`;
export const BLADE =
  GEO +
  LIGHT.replace(SHARED_LIGHT, '').replace('@in ro vis: array<Vis>;', '') +
  /* wgsl */ `
@in arr shapes;
struct LO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) p: vec3f, @location(2) n: vec3f,
  @location(3) @interpolate(flat) alb: vec4f, @location(4) @interpolate(flat) tr: vec4f, @location(5) @interpolate(flat) id: vec2u, @location(6) l: vec4f, @location(7) mv: vec3f,
  @location(8) @interpolate(flat) ax: vec4f, @location(9) @interpolate(flat) ca: vec4f, @location(10) @interpolate(flat) cb: vec4f
  };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LO {
  var o: LO; o.pos = vec4f(2, 2, 0, 1);
  let ch = bch[ii]; if (ch.x == 0xffffffffu) { return o; }
  let G = gts[ch.x]; let bi = ch.y * ${BCHUNK}u + vi / ${BV}u;
  if (bi >= G.id.y) { return o; }
  let Bd = blades[G.id.x + bi]; let S = specs[G.id.z & 255u];
  let kind = Bd.k & 15u; let nt = un4(Bd.n); let ex = un4(Bd.e);
  let fold = ex.x * 2.0 - 1.0; let curl = ex.y * 2.0 - 1.0;
  let keep = G.l.w; let sc = G.c.w;
  let grow = select(inverseSqrt(keep), 1.0, kind == 3u);
  let base = G.c.xyz + gw(G, Bd.a.xyz) * sc;
  let ax = gw(G, Bd.b) * sc;
  var n = normalize(gw(G, nt.xyz * 2.0 - 1.0));
  let len = max(length(ax), 1e-5); let d = ax / len;
  let ctr = base + ax * 0.5;
  let tvv = U.eye.xyz - ctr; let dist = length(tvv); let tv = tvv / dist; let mpp = dist / U.right.w;
  let qi = (vi % ${BV}u) / 6u; let c = corner(vi);
  var along = (f32(qi) + c.x * 0.5 + 0.5) * 0.5; var across = c.y;
  var p: vec3f; var nn = n; var cov = 1.0;
  let fl = flutter(G, S, Bd.h);
  if (kind == 0u) {
    var sd = normalize(cross(d, n));
    let tw = fl * 0.4 * (0.4 + 0.6 * along);
    let sd2 = normalize(sd + n * tw); let n2 = normalize(cross(sd2, d));
    let g = min(grow, 1.8); let L2 = len * g; let hw = Bd.a.w * 0.5 * sc * g;
    let b0 = ctr - d * L2 * 0.5;
    let cu = curl * 1.5 + fl * 0.12;
    let bend = cu * along * along * L2;
    p = b0 + d * along * L2 + sd2 * across * hw + n2 * bend;
    nn = normalize(n2 - d * cu * 2.0 * along);
  } else {
    var sd = cross(d, tv); if (dot(sd, sd) < 1e-6) { sd = normalize(U.right.xyz); } sd = normalize(sd);
    var hw = Bd.a.w * 0.5 * sc;
    if (kind == 1u) {
      hw *= min(grow * grow, 5.0) * 0.9; let L2 = len * min(1.0 + (grow - 1.0) * 0.2, 1.3);
      let taper = mix(1.0, 0.35, along * along);
      let w = max(hw * taper, mpp * 0.5); cov = saturate(hw * taper / w);
      p = base + d * along * L2 + sd * across * w + n * (curl * along * along * L2 + fl * 0.05 * along * L2);
      nn = normalize(n + sd * across * 0.5 + tv * 0.3);
    } else if (kind == 3u) {
      let w = max(hw, mpp * 0.5); cov = saturate(hw / w);
      p = base + d * along * len + sd * across * w; nn = normalize(sd * across * 0.8 + tv * 0.6);
    } else {
      let prof = 0.35 + 0.65 * sin(along * PI);
      let up2 = normalize(cross(tv, sd));
      p = ctr + up2 * (along - 0.5) * max(len, hw * 2.0) * min(grow, 1.5) + sd * across * hw * prof * min(grow, 1.5);
      nn = normalize(tv + sd * across + up2 * (along - 0.5) * 2.0);
    }
  }
  o.pos = toClip(p); o.p = p; o.n = nn; o.uv = vec2f(across, along); o.mv = G.m.xyz;
  let L = frame.sunDir;
  let rel = (ctr - G.c.xyz) / max(G.b.w, 0.05);
  let inner = saturate(0.5 + 0.5 * dot(rel, L));
  let tone = saturate(nt.w * 0.6 + G.o.w * 0.4 + (Bd.h - 0.5) * 0.2);
  let tn = G.t.rgb;
  var alb = leafAlb(S, tone) * tn;
  var tr = pow(max(S.T.rgb, vec3f(1e-3)), vec3f(0.85 + 0.35 * fract(Bd.h * 7.7))) * tn;
  if (kind == 1u) { alb *= vec3f(1.0, 1.08, 1.05); tr *= 1.2; }
  if (kind == 2u) { alb = S.fruit.rgb * (0.8 + 0.4 * Bd.h); tr = alb * 0.2; }
  if (kind == 3u) { alb = S.twig.rgb * U.tint.w; tr = vec3f(0); }
  o.alb = vec4f(alb, G.l.x);
  o.tr = vec4f(tr, S.R.w);
  o.id = vec2u(kind, u32(S.Rb.w) + (Bd.k >> 4u) + (G.id.z & 255u) * 256u);
  o.l = vec4f(saturate(mix(0.35, 1.25, inner) * mix(0.75, 1.1, ex.z)), occOf(saturate(G.l.z * (0.6 + 0.5 * saturate(0.5 + 0.5 * dot(rel, G.o.xyz))) * mix(0.8, 1.1, ex.z))), cov, G.l.y);
  o.ax = vec4f(normalize(cross(d, n) + vec3f(1e-5)), fold); o.ca = upk(G.cv.x); o.cb = upk(G.cv.y);
  return o;
}
@fragment fn fs(i: LO) -> SurfaceOut {
  let kind = i.id.x; let S = specs[i.id.y >> 8u];
  let v = normalize(U.eye.xyz - i.p); let L = frame.sunDir;
  var n = normalize(i.n); var alb = i.alb.rgb; var tr = i.tr.rgb; var rough = i.tr.w;
  let duv = vec2f(i.uv.x * 0.5 + 0.5, i.uv.y);
  if (kind == 0u) {
    let s = textureSample(shapes, sLinear, duv, i32(i.id.y & 255u));
    if (s.a < 0.5) { discard; }
    n = normalize(n - i.ax.xyz * (sign(i.uv.x) * i.ax.w * 1.2 + (s.r - 0.5) * 0.8 * i.uv.x));
    let front = dot(n, v) > 0.0;
    let tv_ = 0.85 + 0.3 * s.b;
    if (!front) {
      alb = mix(alb, S.Rb.rgb * (alb / max(S.R.rgb, vec3f(1e-3))), 0.8); rough = min(rough + 0.2, 1.0); n = -n;
    }
    alb *= tv_ * (1.0 + 0.25 * s.g);
    tr *= 1.0 - 0.5 * s.g;
    rough = clamp(rough + (s.r - 0.5) * 0.3 + s.g * 0.15, 0.25, 1.0);
  } else if (kind != 2u) {
    if (i.l.z < 1.0 && dither(i.pos.xy, i.uv.y) > i.l.z) { discard; }
  }
  let d = dot(n, L);
  var r: vec2f; var leaf = 1.0; var agg = 0.0;
  if (kind == 0u) { r = vec2f(saturate(d), saturate(-d)); }
  else if (kind == 1u) { r = vec2f(saturate((d + 0.4) / 1.4) * 0.85, saturate((0.4 - d) / 1.4) * 0.7); agg = 1.0; }
  else { r = vec2f(saturate(d), 0.1); leaf = select(0.0, 0.5, kind == 2u); }
  let sv = saturate(i.alb.w * i.l.x);
  let c = shadeFoliage(TL(i.ca, i.cb), alb, tr, n, v, r, sv, i.l.y, rough, leaf, agg, 1.0);
  return emit(c, i.p, i.p + i.mv, 0.0);
}`;

export const SPRIG =
  GEO +
  LIGHT.replace(SHARED_LIGHT, '').replace('@in ro vis: array<Vis>;', '') +
  /* wgsl */ `
@in arr shapes;
struct PO {
  @builtin(position) pos: vec4f, @location(0) @interpolate(flat) c: vec4f, @location(1) p: vec3f, @location(2) @interpolate(flat) mv: vec3f, @location(3) uv: vec3f
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> PO {
  var o: PO; o.pos = vec4f(2, 2, 0, 1);
  let ch = bch[u32(U.cap.y) + ii]; if (ch.x == 0xffffffffu) { return o; }
  let G = gts[ch.x]; let bi = ch.y * ${BCHUNK}u + vi / 6u;
  if (bi >= G.id.y) { return o; }
  let Bd = blades[G.id.x + bi]; let S = specs[G.id.z & 255u];
  let kind = Bd.k & 15u; let nt = un4(Bd.n); let ex = un4(Bd.e);
  let sc = G.c.w; let grow = min(pow(G.l.w, -0.45), 1.5);
  let base = G.c.xyz + gw(G, Bd.a.xyz) * sc;
  let ax = gw(G, Bd.b) * sc;
  let len = max(length(ax), 1e-5); let d = ax / len;
  let ctr = base + ax * 0.5;
  let tvv = U.eye.xyz - ctr; let dist = length(tvv); let tv = tvv / dist; let mpp = dist / U.right.w;
  let k = corner(vi);
  var n = normalize(gw(G, nt.xyz * 2.0 - 1.0));
  if (kind == 4u) {
    let L = frame.sunDir; let g2 = min(inverseSqrt(G.l.w), 1.6);
    let h2 = fract(Bd.h * 13.37 + f32(G.id.w) * 0.618); let h3 = fract(Bd.h * 71.13 + f32(G.id.w) * 0.377);
    var sd = cross(d, tv); if (dot(sd, sd) < 1e-4) { sd = normalize(U.right.xyz); } sd = normalize(sd);
    let up2 = cross(tv, sd); let along = k.x * 0.5 + 0.5;
    let pl = max(length(d - tv * dot(d, tv)), 0.7);
    let fl = sin(U.eye.w * 7.0 + h2 * 40.0) * 0.006 * G.t.w * min(U.wind.z, 1.5) * (0.4 + G.m.w);
    let hw = max(Bd.a.w * 0.5 * sc * g2, mpp * 0.9);
    let p = ctr + up2 * sign(dot(up2, d) + 1e-4) * k.x * 0.5 * len * pl * g2 + sd * (k.y * hw + fl * along);
    let rel = (ctr - G.c.xyz) / max(G.b.w, 0.05);
    let m = aggN(normalize(n + tv * 0.3 + (vec3f(h2, h3, Bd.h) - 0.5) * 0.3), G.o.xyz);
    let tone = saturate(nt.w * 0.6 + G.o.w * 0.4);
    let alb = mix(leafAlb(S, tone), S.twig.rgb, S.Y.w) * G.t.rgb * (1.0 + (h2 - 0.5) * 0.3);
    let r = aggResp(m, L, tv, S.fruit.w);
    let op = saturate(0.45 + 0.5 * ex.z + 0.25 * dot(rel, tv));
    let inner = clamp(0.85 + dot(rel, L) * 0.96 + (op - 0.6) * 1.6, 0.25, 1.0);
    let pv = saturate(G.l.x * inner);
    let sv = mix(pv, smoothstep(h3 - 0.12, h3 + 0.12, pv * 1.24 - 0.12), 0.55);
    let ao = occOf(saturate(G.l.z * (0.4 + 0.9 * op)));
    let c = shadeFoliage(TL(upk(G.cv.x), upk(G.cv.y)), alb, S.T.rgb * G.t.rgb, m, tv, r, sv, ao, S.R.w, 1.0, 1.0, 1.0);
    let air = airLight(ctr);
    let col = (c.d + c.i) * air.transmittance + air.inscatter;
    o.c = vec4f(col, vkLuma(c.d * air.transmittance) / max(vkLuma(col), 1e-5));
    o.pos = toClip(p); o.p = p; o.mv = G.m.xyz; o.uv = vec3f(k.y, along, -1.0 - h2);
    return o;
  }
  let fl = flutter(G, S, Bd.h);
  var sd: vec3f; let L2 = len * grow; var hw = Bd.a.w * 0.5 * sc * grow;
  let L = frame.sunDir;
  let tone = saturate(nt.w * 0.6 + G.o.w * 0.4 + (Bd.h - 0.5) * 0.2);
  let h2 = fract(Bd.h * 13.37 + f32(G.id.w) * 0.618); let h3 = fract(Bd.h * 71.13 + f32(G.id.w) * 0.377);
  var alb = leafAlb(S, tone) * G.t.rgb * (1.0 + (h2 - 0.5) * U.lf.z); var tr = S.T.rgb * G.t.rgb;
  let far_ = (G.id.z & 65536u) != 0u; let ag = select(U.lf.x, min(U.lf.x + U.close2.x, 0.66), far_);
  var r: vec2f; var leaf = 1.0; var m = n;
  if (kind == 0u) {
    sd = normalize(cross(d, n) + n * fl * 0.5); n = normalize(cross(sd, d));
    let hv_ = normalize(U.leye.xyz - ctr); let f = dot(n, hv_);
    if (abs(f) < 0.35) {
      var s2 = cross(d, hv_);
      if (dot(s2, s2) > 1e-4) {
        sd = normalize(mix(sd * sign(dot(sd, s2) + 1e-4), normalize(s2), 0.5));
      }
    }
    if (f < 0.0 || h2 < S.bh.w) {
      alb = mix(alb, S.Rb.rgb * (alb / max(S.R.rgb, vec3f(1e-3))), mix(0.8, 0.3, U.lf.x) * select(1.0, U.close2.y, far_));
    }
    if (f < 0.0) { n = -n; }
    let nl = dot(n, L);
    let ma = aggN(n, G.o.xyz);
    m = normalize(mix(n, ma, ag * 1.5));
    r = mix(vec2f(saturate(nl), saturate(-nl)), aggResp(ma, L, tv, S.fruit.w), ag);
    tr = pow(max(S.T.rgb, vec3f(1e-3)), vec3f(0.85 + 0.35 * fract(Bd.h * 7.7))) * G.t.rgb;
  } else {
    sd = cross(d, tv); if (dot(sd, sd) < 1e-6) { sd = normalize(U.right.xyz); } sd = normalize(sd);
    alb = S.fruit.rgb; tr = alb * 0.2; leaf = 0.5; m = tv; r = vec2f(0.5, 0.1);
  }
  hw = max(hw, mpp * 0.5);
  let along = k.x * 0.5 + 0.5;
  let p = ctr + d * k.x * 0.5 * L2 + sd * k.y * hw + n * fl * 0.1 * along * L2;
  let rel = (ctr - G.c.xyz) / max(G.b.w, 0.05);
  var inner = saturate((0.88 + dot(rel, L) * 0.7) * mix(0.7, 1.15, ex.z));
  if (off(8u)) { inner = 0.8; }
  let ao = occOf(saturate(G.l.z * (0.55 + 0.65 * saturate(0.5 + 0.5 * dot(rel, G.o.xyz))) * mix(0.75, 1.1, ex.z)));
  let pv = saturate(G.l.x * inner);
  let dap = U.lf.y * f32(G.id.z >> 8u) / 255.0 * (1.0 - smoothstep(0.02, 0.04, lodMpp(length(G.c.xyz - U.leye.xyz))) * 0.6);
  let sv = mix(pv, smoothstep(h3 - 0.08, h3 + 0.08, pv * 1.16 - 0.08), dap);
  let c = shadeFoliage(TL(upk(G.cv.x), upk(G.cv.y)), alb, tr, m, tv, r, sv, ao, S.R.w, leaf, 0.0, select(1.0, min(U.close.w, 1.0), far_));
  let air = airLight(ctr);
  let col = (c.d + c.i) * air.transmittance + air.inscatter;
  o.c = vec4f(col, vkLuma(c.d * air.transmittance) / max(vkLuma(col), 1e-5));
  o.pos = toClip(p); o.p = p; o.mv = G.m.xyz;
  o.uv = vec3f(k.y * 0.5 + 0.5, along, S.Rb.w + f32(Bd.k >> 4u));
  return o;
}
@fragment fn fs(i: PO) -> SurfaceOut {
  let sa = textureSample(shapes, sLinear, i.uv.xy, max(i32(i.uv.z + 0.5), 0)).a;
  if (i.uv.z >= 0.0) { if (sa < 0.45) { discard; } }
  else {
    let u = i.uv.x; let v = i.uv.y; let h = -1.0 - i.uv.z;
    let sp = 0.1 + 0.65 * v; let w = 0.3 * (1.0 - 0.5 * v);
    let a = abs(u) < w && v < 0.8 + 0.2 * h;
    let b = abs(u - sp) < w && v < 0.65 + 0.35 * fract(h * 7.1);
    let c = abs(u + sp) < w && v < 0.65 + 0.35 * fract(h * 3.3);
    if (!(a || b || c)) { discard; }
  }
  return makeOutputLit(i.c.rgb, 1.0, i.p, i.p + i.mv, 0.0, i.c.a);
}
`;

export const WOOD =
  FRAME +
  LIGHT +
  /* wgsl */ `
struct WV { p: vec3f, n: u32, uv: vec2f, s: u32, k: u32 };
@in ro wv: array<WV>; @in ro wlist: array<u32>;
@in arr barkA; @in arr barkN;
struct WO {
  @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) p: vec3f, @location(2) n: vec3f, @location(3) l: vec4f, @location(4) @interpolate(flat) id: vec2u, @location(5) mv: vec3f, @location(6) th: f32, @location(7) amb: vec3f
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> WO {
  var o: WO; let W = wv[vi];
  let ws = u32(floor(W.uv.x / 64.0));
  let slot = wlist[ws * WCAP + ii]; let V = vis[slot]; let M = models[u32(V.b.w)]; let S = specs[M.e.x];
  let nh = un4(W.n); let k = un4(W.k);
  let l = toW(V, W.p);
  let m0 = moveAt(V, M, S, l, k.y, k.z, V.s0, U.eye.w); let m1 = moveAt(V, M, S, l, k.y, k.z, V.s1, U.fwd.w);
  let w0 = world(V, l); let p = w0 + m0;
  o.pos = treeClip(p, 0.0); o.p = p; o.mv = m1 - m0; o.n = normalize(toW(V, nh.xyz * 2.0 - 1.0));
  o.uv = vec2f(W.uv.x - f32(ws) * 64.0, W.uv.y);
  o.l = vec4f(sunVis(un4(W.s)[turnOf(V.c.x)]) * otherShadow(V, M, w0), k.x * V.d.z, nh.w, step(0.75, k.w));
  o.th = select(saturate(k.w / 0.45), 0.0, k.w > 0.75) * S.twig.w;
  o.id = vec2u(slot, M.e.x);
  o.amb = vk_cvLight(vk_cvNear(w0), w0, o.n) * occOf(0.2 + 0.8 * k.x * V.d.z);
  return o;
}
@fragment fn fs(i: WO) -> SurfaceOut {
  let V = vis[i.id.x]; let S = specs[i.id.y];
  let uvA = vec2f(i.uv.x, i.uv.y / S.bm.y); let uvB = vec2f(i.uv.x, i.uv.y / S.bm.w);
  let la = i32(S.bark.x); let lb = i32(S.bark.y);
  let A0 = textureSample(barkA, sAniso, uvA, la); let N0 = textureSample(barkN, sAniso, uvA, la);
  let A1 = textureSample(barkA, sAniso, uvB, lb); let N1 = textureSample(barkN, sAniso, uvB, lb);
  let ng = normalize(i.n);
  let dpx = dpdx(i.p); let dpy = dpdy(i.p); let dux = dpdx(i.uv); let duy = dpdy(i.uv);
  if (V.k.x < 1.0 && dither(i.pos.xy + 17.0, 0.3) >= V.k.x) { discard; }
  let mixk = smoothstep(S.bark.z - S.bark.w, S.bark.z + S.bark.w, i.l.z + (N0.a - 0.5) * S.bark.w * 1.5);
  let A = mix(A0, A1, mixk); let N = mix(N0, N1, mixk);
  var alb = A.rgb * (0.9 + 0.2 * V.c.y);
  alb = mix(alb, S.twig.rgb * (0.6 + 0.8 * N.a), i.th);
  alb = mix(alb, vec3f(0.2, 0.19, 0.175) * (0.6 + 0.8 * N.a), i.l.w * 0.85);
  let r1 = cross(dpy, ng); let r2 = cross(ng, dpx);
  let T = r1 * dux.x + r2 * duy.x; let Bt = r1 * dux.y + r2 * duy.y;
  let im = inverseSqrt(max(max(dot(T, T), dot(Bt, Bt)), 1e-20));
  let t2 = N.xy * 2.0 - 1.0;
  let n = normalize(ng + (T * t2.x + Bt * t2.y) * im * 1.2);
  let L = frame.sunDir; let v = normalize(U.eye.xyz - i.p);
  let cav = A.a;
  let dif = saturate(dot(n, L)) * saturate(dot(ng, L) * 3.0 + 0.2);
  let E = frame.sunColor * U.look.x * i.l.x;
  alb *= U.tint.w;
  var o: Sh;
  o.d = E * (alb * dif * mix(0.6, 1.0, cav) + ggxSpecular(n, v, L, max(N.z, 0.4), vec3f(0.03)) * cav * step(0.0, dot(ng, L)));
  o.i = alb * i.amb * cav;
  return emit(o, i.p, i.p + i.mv, 0.0);
}`;

export const CASTCULL =
  COMMON +
  /* wgsl */ `
struct CU { m: mat4x4f, k: vec4f, t: vec4f };
@in uniform cu: CU;
@in ro models: array<Model>; @in ro trees: array<Tree>;
@in rw cargs: array<atomic<u32>>; @in rw clist: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (f32(i) >= cu.k.x) { return; }
  let T = trees[i]; let M = models[u32(T.b.w)];
  let c = cu.m * vec4f(T.a.xyz + vec3f(0, M.b.x * T.a.w * 0.5, 0), 1.0);
  let s = length(vec3f(cu.m[0].x, cu.m[1].x, cu.m[2].x));
  let r = (M.b.x * 0.6 + M.b.y) * T.a.w * s;
  if (abs(c.x) > 1.0 + r || abs(c.y) > 1.0 + r) { return; }
  clist[atomicAdd(&cargs[1], 1u)] = i;
}`;
