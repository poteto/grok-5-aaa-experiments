//
//
import { clamp, mix, num, vec, norm, chan, kelvinCh, ease, point, pace, frameOf } from './melt_model.js';

export const SMOOTH = /* wgsl */ `
struct SU { org: vec4f, ax: vec4f, ux: vec4f, uy: vec4f, prm: vec4f, prm2: vec4f, grid: vec4u };
@group(0) @binding(0) var<uniform> u: SU;
@group(0) @binding(1) var<storage, read> src: array<f32>;     //                 
@group(0) @binding(2) var<storage, read_write> dst: array<f32>;
@compute @workgroup_size(64) fn relax(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; let na = u.grid.x; let nr = u.grid.y;
  if (i >= na * nr) { return; }
  let r = i32(i / na); let k = i32(i % na);
  var acc = vec3f(0.0);
  for (var a = -2; a <= 2; a++) {
    let rr = clamp(r + a, 0, i32(nr) - 1);
    for (var b = -1; b <= 1; b++) {
      let kk = (k + b * i32(u.grid.z) + i32(na) * 2) % i32(na);
      let j = 3u * (u32(rr) * na + u32(kk));
      let w = (3.0 - abs(f32(a))) * (2.0 - abs(f32(b)));
      acc += vec3f(src[j], src[j + 1u], src[j + 2u]) * w;
    }
  }
  let l = length(acc);
  let own = vec3f(src[3u * i], src[3u * i + 1u], src[3u * i + 2u]);
  let n = select(own, acc / max(l, 1e-8), l > 1e-5);
  dst[3u * i] = n.x; dst[3u * i + 1u] = n.y; dst[3u * i + 2u] = n.z;
}`;

export const MESH = /* wgsl */ `
struct SU { org: vec4f, ax: vec4f, ux: vec4f, uy: vec4f, prm: vec4f, prm2: vec4f, grid: vec4u };
@group(1) @binding(0) var<uniform> u: SU;
@group(1) @binding(1) var<storage, read> V: array<f32>;   //                                         
fn v3(o: u32) -> vec3f { return vec3f(V[o], V[o + 1u], V[o + 2u]); }
struct MV { @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) q: vec3f, @location(3) a: vec3f };
@vertex fn mvs(@builtin(vertex_index) i: u32) -> MV {
  let N = u.grid.w; var o: MV;
  o.p = v3(3u * N + 3u * i) * u.org.w + u.org.xyz;
  o.n = v3(3u * i);
  o.q = v3(6u * N + 3u * i) * u.ax.w;
  //                                                                 
  let T = u.prm.x + (V[9u * N + i] - u.ux.w) * u.prm.y;
  o.a = vec3f(T, V[10u * N + i], V[11u * N + i]);
  o.pos = g.vp * vec4f(o.p, 1.0);
  return o;
}
fn meshShade(in: MV) -> Shaded {
  var s: SurfIn;
  let dist = max(length(in.p), 1e-4);
  s.v = -in.p / dist;
  var n = nsafe(in.n, s.v);
  s.n = n;
  s.toW = mat3x3f(u.ax.xyz, u.ux.xyz, u.uy.xyz);
  s.q = in.q + vec3f(0.0, u.uy.w, u.uy.w * 0.7);
  s.el = u.prm2.x;
  let facing = saturate(dot(n, s.v));
  s.fp = dist * g.fwd.w / u.prm.z / max(sqrt(facing), 0.45);
  //                                                           
  let ax = dot(s.v, u.ax.xyz);
  s.limb = saturate(facing / max(sqrt(1.0 - ax * ax * 0.6), 0.5));
  s.T = in.a.x; s.crust = saturate(in.a.y * u.prm2.y + u.prm2.z); s.strain = clamp(mix(1.0, in.a.z, 0.6), 0.75, 1.6);
  s.clk = u.prm2.w; s.agit = 1.0; s.gain = u.prm.w;
  setFrame(s);
  return shadeMelt(s);
}
@fragment fn mfs(in: MV) -> @location(0) vec4f {
  if (dot(in.p, g.fwd.xyz) > sceneZ(in.pos.xy)) { discard; }
  let o = meshShade(in);
  return vec4f(safe(o.emit + o.refl), 1.0);
}
@fragment fn mgs(in: MV) -> GOut { return gbuf(meshShade(in)); }
`;

export function makeSurface(d, i, st) {
  const surf = d.surface || d.clip || d.mesh;
  if (!surf) return null;
  const at = typeof surf.at === 'function' ? (t, o) => surf.at(t, o) : surf.positions ? () => surf : null;
  if (!at) return null;
  const meta = surf.meta || {};
  const clip = surf.fps && surf.frames && typeof surf.frame === 'function';
  const t0 = num(d.t0, 0);
  const lo = clip ? surf.start || 0 : -Infinity,
    hi = clip ? lo + (surf.frames - 1) / surf.fps : num(d.clipDuration ?? meta.duration, Infinity);
  const local = (t) => clamp(t - t0, lo, hi);
  let probe;
  try {
    probe = at(local(t0), undefined);
  } catch (e) {
    return null;
  }
  if (!probe || !probe.positions || !probe.indices) return null;
  const N = probe.count || probe.positions.length / 3;
  const scale = num(d.scale, 1);
  const Rm = num(meta.radius, 0) || num(d.radius, 0) / scale || 0.5;
  const S = {
    surf,
    at,
    meta,
    clip,
    local,
    N: N | 0,
    scale,
    R: Rm * scale,
    id: String(d.id ?? meta.name ?? 'surface' + i),
    kind: 'surface',
    st,
    off: point(d.offset, [0, 0, 0]),
    T0: num(meta.temperature, 1950),
  };
  S.K = ease(kelvinCh(d.kelvin ?? d.temperature, S.T0) || (() => S.T0 + (st.K - 1950)));
  S.I = ease(chan(d.intensity, 1)) || (() => 1);
  S.lightGain = num(d.light, 1);
  S.ax = norm(vec(meta.axis, [1, 0, 0]), [1, 0, 0]);
  [S.ux, S.uy] = frameOf(S.ax);
  if (meta.b && meta.c) {
    S.ux = vec(meta.b, S.ux);
    S.uy = vec(meta.c, S.uy);
  }
  const na = meta.radial | 0,
    nr = meta.rings | 0;
  const ix = probe.indices,
    isGrid = na > 2 && na * nr === S.N && ix.length === (nr - 1) * na * 6 && ix[0] === 0 && ix[1] === 1;
  S.grid = isGrid && num(d.smooth, 1) > 0 ? [na, nr] : null;
  const cr = chan(d.crust, 1);
  //
  S.crustK = st.crustC * 1.15 * (cr ? clamp(cr(0), 0, 4) : 1);
  S.crustB = st.crustC * 0.5 * (cr ? clamp(cr(0), 0, 2) : 1);
  S.idx = Uint32Array.from(probe.indices);
  S.out = clip ? undefined : {};
  S.pace = pace(S.R);
  S.seed = (num(meta.seed, 1) * 3.7) % 50;
  //
  const sampleAt = (t) => {
    const lt = local(t);
    if (typeof surf.profile === 'function') {
      try {
        const P = (S.pp = surf.profile(lt, S.pp));
        S.pp = P;
        if (P && P.center) {
          const n = P.count || P.radius.length,
            Lm = num(meta.length, 0) || 1;
          const a = clamp((P.tail ?? 0) / Lm, 0, 1),
            b = clamp((P.head ?? Lm) / Lm, 0, 1);
          let vis = P.visible === false ? 0 : b - a,
            a0 = a;
          if (meta.hasPool && P.visible !== false && b > 0.8) {
            vis = Math.max(vis, 0.3);
            a0 = Math.min(a, b - 0.12);
          } //
          const get = (f) => {
            const k = clamp(Math.round(f * (n - 1)), 0, n - 1) * 3;
            return [P.center[k], P.center[k + 1], P.center[k + 2]];
          };
          return { a: get(a0), b: get(Math.max(a, b)), fill: vis, T: P.temp ? P.temp[n >> 1] : S.T0 };
        }
      } catch (e) {
        S.noProf = true;
      }
    }
    return meshProbe(S, sample(S, t));
  };
  S.probeFast = typeof surf.profile === 'function' || clip;
  S.sampleAt = sampleAt;
  if (!S.probeFast) {
    //
    const D = clamp(num(d.clipDuration, 12), 1, 40),
      n = 25;
    S.track = Array.from({ length: n }, (_, k) => sampleAt(t0 + (k * D) / (n - 1)));
    S.trackD = D;
    S.t0 = t0;
  }
  return S;
}
export function meshProbe(S, m) {
  const N = m.count || S.N,
    P = m.positions;
  if (m.visible === false || !N) return { a: [0, 0, 0], b: [0, 0, 0], fill: 0, T: S.T0 };
  let lo = 1e30,
    hi = -1e30,
    A,
    B;
  const st = Math.max(1, (N / 200) | 0);
  for (let i = 0; i < N; i += st) {
    const v = P[3 * i] * S.ax[0] + P[3 * i + 1] * S.ax[1] + P[3 * i + 2] * S.ax[2];
    if (v < lo) {
      lo = v;
      A = i;
    }
    if (v > hi) {
      hi = v;
      B = i;
    }
  }
  const g = (i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
  return {
    a: g(A),
    b: g(B),
    fill: clamp((hi - lo) / (num(S.meta.length, 0) || (16 * S.R) / S.scale), 0, 1),
    T: m.temp ? m.temp[N >> 1] : S.T0,
  };
}
export function lightProbe(S, t) {
  if (S.track) {
    const n = S.track.length,
      x = clamp((t - S.t0) / S.trackD, 0, 1) * (n - 1),
      i = Math.min(n - 2, x | 0);
    return lerpP(S.track[i], S.track[i + 1], x - i);
  }
  return lerpP(S.sampleAt(t), lerpP(S.sampleAt(t - 0.2), S.sampleAt(t + 0.2), 0.5), 0.66);
}
function lerpP(x, y, w) {
  if (x.fill <= 0) return { ...y, fill: y.fill * w };
  if (y.fill <= 0) return { ...x, fill: x.fill * (1 - w) };
  const l = (a, b) => [mix(a[0], b[0], w), mix(a[1], b[1], w), mix(a[2], b[2], w)];
  return { a: l(x.a, y.a), b: l(x.b, y.b), fill: mix(x.fill, y.fill, w), T: mix(x.T, y.T, w) };
}

export function sample(S, t) {
  if (S.mt === t && S.m) return S.m;
  const lt = S.local(t);
  if (S.clip) {
    //
    const s = S.surf,
      f = (lt - (s.start || 0)) * s.fps,
      i = Math.min(s.frames - 1, Math.floor(f)),
      j = Math.min(s.frames - 1, i + 1),
      w = f - i;
    const A = s.frame(i),
      B = w > 1e-3 && j > i ? s.frame(j) : A;
    if (A === B) S.m = A;
    else {
      S.blend = S.blend || { indices: A.indices, count: A.count };
      for (const k of ['positions', 'normals', 'temp', 'crust', 'flow', 'coverage', 'strain']) {
        if (!A[k]) continue;
        const a = A[k],
          b = B[k],
          o = S.blend[k] || (S.blend[k] = new Float32Array(a.length));
        for (let q = 0; q < a.length; q++) o[q] = a[q] + (b[q] - a[q]) * w;
      }
      S.m = S.blend;
    }
  } else S.m = S.at(lt, S.out);
  S.mt = t;
  return S.m;
}
