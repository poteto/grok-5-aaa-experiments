export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const FAMILY = { machined: 0.6, foil: 0.6, solar: 0.6 };
const NAMED = {
  kWhite: [0.7, 0.7, 0.68],
  kGrey: [0.35, 0.35, 0.36],
  kDark: [0.08, 0.08, 0.08],
  kAlloy: [0.4, 0.4, 0.42],
  kIso: [0.4, 0.4, 0.42],
  kFoil: [0.45, 0.33, 0.15],
  kSilver: [0.45, 0.45, 0.46],
  kCloth: [0.65, 0.64, 0.6],
  kRad: [0.75, 0.75, 0.75],
  kSolar: [0.06, 0.07, 0.1],
  kCarbon: [0.06, 0.06, 0.06],
  kNozzle: [0.2, 0.2, 0.2],
  kHandle: [0.5, 0.35, 0.1],
  kRed: [0.4, 0.08, 0.06],
};
/*                                                                                                                         */
export function partAlbedo(p, FM, dflt) {
  if (!p) return [0.3, 0.3, 0.3];
  if (p.role === 'melt') return null;
  const tag = p.fxSurface !== undefined ? p.fxSurface : dflt;
  if (tag === false) return [0, 0, 0];
  let c,
    metal = 0;
  const u = p.user;
  if (u && u.length >= 2 && u[0] >>> 24 === 3) {
    c = [(u[1] & 255) / 255, ((u[1] >>> 8) & 255) / 255, ((u[1] >>> 16) & 255) / 255];
    metal = ((u[0] >>> 4) & 63) / 63;
  } else {
    const nm = String(p.name || '').replace(/^fg-/, '');
    if (NAMED[nm] || NAMED[p.finish]) c = NAMED[nm] || NAMED[p.finish];
    else {
      const f = FM[(p.finishId ?? 1) & 15] || FM[1] || FM[0],
        tn = p.tint || [1, 1, 1];
      c = [f[0] * tn[0], f[1] * tn[1], f[2] * tn[2]];
      metal = f[4] || 0;
    }
  }
  const fam = typeof tag === 'string' ? tag : tag?.family,
    k =
      Math.min(FAMILY[fam] ?? 1, 1 - 0.4 * metal) *
      (typeof tag === 'object' && tag?.shadow != null ? +tag.shadow || 0 : 1);
  return [c[0] * k, c[1] * k, c[2] * k];
}
/*                                                           */
export async function voxelize(scene, api, s, min, size, N) {
  const cell = size / N,
    inv = 1 / cell,
    ca = cell * cell;
  const A = new Float32Array(N * N * N),
    C = new Float32Array(N * N * N * 3);
  const mx = min[0],
    my = min[1],
    mz = min[2];
  let seed = 12345,
    tris = 0;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const splat = (x, y, z, w, r, g, b) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z);
    if (i < 0 || j < 0 || k < 0 || i >= N || j >= N || k >= N) return;
    const o = (k * N + j) * N + i;
    A[o] += w;
    C[o * 3] += r * w;
    C[o * 3 + 1] += g * w;
    C[o * 3 + 2] += b * w;
  };
  const tri = (P, a, b, c, r, g, bl) => {
    const ax = P[a],
      ay = P[a + 1],
      az = P[a + 2],
      bx = P[b] - ax,
      by = P[b + 1] - ay,
      bz = P[b + 2] - az,
      cx = P[c] - ax,
      cy = P[c + 1] - ay,
      cz = P[c + 2] - az;
    if (
      (ax < 0 && ax + bx < 0 && ax + cx < 0) ||
      (ay < 0 && ay + by < 0 && ay + cy < 0) ||
      (az < 0 && az + bz < 0 && az + cz < 0)
    )
      return;
    if (
      (ax > N && ax + bx > N && ax + cx > N) ||
      (ay > N && ay + by > N && ay + cy > N) ||
      (az > N && az + bz > N && az + cz > N)
    )
      return;
    const nx = by * cz - bz * cy,
      ny = bz * cx - bx * cz,
      nz = bx * cy - by * cx,
      ar = 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(ar > 1e-6)) return;
    tris++;
    const ext = Math.max(
      Math.abs(bx),
      Math.abs(by),
      Math.abs(bz),
      Math.abs(cx),
      Math.abs(cy),
      Math.abs(cz),
      Math.abs(bx - cx),
      Math.abs(by - cy),
      Math.abs(bz - cz),
    );
    if (ext < 0.7) {
      splat(ax + (bx + cx) / 3, ay + (by + cy) / 3, az + (bz + cz) / 3, ar, r, g, bl);
      return;
    }
    const n = Math.min(6000, Math.ceil(Math.max(ar * 3, ext * 1.5))),
      w = ar / n;
    for (let i = 0; i < n; i++) {
      let u = rnd(),
        v = rnd();
      if (u + v > 1) {
        u = 1 - u;
        v = 1 - v;
      }
      splat(ax + bx * u + cx * v, ay + by * u + cy * v, az + bz * u + cz * v, w, r, g, bl);
    }
  };
  const FM = api?.FINISH_MEAN || [
    [0.3, 0.3, 0.3, 0.5, 0],
    [0.3, 0.3, 0.3, 0.5, 0],
  ];
  const seen = new Set(),
    byId = new Map();
  for (const I of scene.instances || [])
    if (!byId.has(I.id) || !I.shots || I.shots.includes(s.shot.id)) byId.set(I.id, I);
  let g = null;
  try {
    g = await scene.geometry({ lod: 2, shot: s.shot.id });
  } catch (e) {
    g = null;
  }
  if (g?.indices?.length) {
    const Q = g.positions,
      P = new Float32Array(Q.length),
      X = g.indices,
      K = g.albedo,
      MT = g.metal;
    for (let i = 0; i < Q.length; i += 3) {
      P[i] = (Q[i] - mx) * inv;
      P[i + 1] = (Q[i + 1] - my) * inv;
      P[i + 2] = (Q[i + 2] - mz) * inv;
    }
    const plain = (t0, t1) => {
      for (let t = t0; t < t1; t += 3) {
        const a = X[t] * 3,
          k = MT ? 1 - 0.4 * MT[X[t]] : 1;
        tri(P, a, X[t + 1] * 3, X[t + 2] * 3, K ? K[a] * k : 0.3, K ? K[a + 1] * k : 0.3, K ? K[a + 2] * k : 0.3);
      }
    };
    if (!g.ranges?.length) plain(0, X.length);
    let end = 0;
    for (const r of g.ranges || []) {
      seen.add(r.batch || r.id);
      const t0 = r.start,
        t1 = r.start + r.count;
      if (t0 > end) plain(end, t0);
      end = Math.max(end, t1);
      const I = !r.batch && byId.get(r.id),
        m = I && ((I.lods || [])[2] || (I.lods || []).filter(Boolean).pop() || I.model),
        ids = m?.mesh?.partIds;
      if (ids && m.parts?.length && m.mesh.indices.length === r.count) {
        const base = X[t0] - m.mesh.indices[0],
          cols = m.parts.map((p) => partAlbedo(p, FM, m.meta?.fxSurface));
        for (let t = t0; t < t1; t += 3) {
          const c = cols[ids[X[t] - base]];
          if (c === null) continue;
          const q = c || [0.3, 0.3, 0.3];
          tri(P, X[t] * 3, X[t + 1] * 3, X[t + 2] * 3, q[0], q[1], q[2]);
        }
      } else plain(t0, t1);
    }
    if (g.ranges?.length && end < X.length) plain(end, X.length);
  }
  const f = scene.frameAt ? scene.frameAt(s.t, s.i) : s.t;
  for (const I of scene.instances || []) {
    if (seen.has(I.id) || !I.moving || I.castShadow === false) continue;
    try {
      if (!scene.visibleAt(I.id, f)) continue;
      const m = (I.lods || []).filter(Boolean).pop() || I.model,
        M = m?.mesh;
      if (!M?.indices?.length) continue;
      const parts = m.parts || [],
        groups = new Map(),
        mats = [],
        cols = [];
      for (const p of parts) {
        const gn = p.group || 'root';
        if (!groups.has(gn)) groups.set(gn, Array.from(scene.poseAt(I.id, f, gn)));
        mats.push(groups.get(gn));
        cols.push(partAlbedo(p, FM, m.meta?.fxSurface));
      }
      const root = Array.from(scene.poseAt(I.id, f)),
        Q = M.positions,
        ids = M.partIds,
        P = new Float32Array(Q.length);
      for (let i = 0, v = 0; i < Q.length; i += 3, v++) {
        const R = (ids && mats[ids[v]]) || root,
          x = Q[i],
          y = Q[i + 1],
          z = Q[i + 2];
        P[i] = (R[0] * x + R[4] * y + R[8] * z + R[12] - mx) * inv;
        P[i + 1] = (R[1] * x + R[5] * y + R[9] * z + R[13] - my) * inv;
        P[i + 2] = (R[2] * x + R[6] * y + R[10] * z + R[14] - mz) * inv;
      }
      const X = M.indices;
      for (let t = 0; t < X.length; t += 3) {
        const c = ids && cols[ids[X[t]]] !== undefined ? cols[ids[X[t]]] : [0.3, 0.3, 0.3];
        if (!c) continue;
        tri(P, X[t] * 3, X[t + 1] * 3, X[t + 2] * 3, c[0], c[1], c[2]);
      }
    } catch (e) {
      /*          */
    }
  }
  const out = new Uint32Array(N * N * N);
  let filled = 0;
  const mean = [0, 0, 0];
  let wsum = 0;
  for (let o = 0; o < A.length; o++) {
    const a = A[o];
    if (a <= 0) continue;
    const r = Math.min(1, C[o * 3] / a),
      gg = Math.min(1, C[o * 3 + 1] / a),
      b = Math.min(1, C[o * 3 + 2] / a);
    const op = 1 - Math.exp(-a * 1.1);
    const q = Math.max(1, Math.round(op * 255));
    out[o] = (Math.round(r * 255) | (Math.round(gg * 255) << 8) | (Math.round(b * 255) << 16) | (q << 24)) >>> 0;
    filled++;
    mean[0] += r * op;
    mean[1] += gg * op;
    mean[2] += b * op;
    wsum += op;
  }
  return { data: out, tris, filled, albedo: mean.map((v) => v / (wsum || 1)), N, cell };
}
export const VN = 96,
  PN = 32,
  RAYS = 96;

export const BAKE = /* wgsl */ `
const VN = ${VN}; const PN = ${PN}; const RAYS = ${RAYS};
struct BU { sun: vec4f, sunE: vec4f, k: vec4f }
@group(0) @binding(0) var<uniform> U: BU;
@group(0) @binding(1) var<storage, read> vox: array<u32>;
@group(0) @binding(2) var<storage, read_write> lit: array<f32>;
@group(0) @binding(3) var<storage, read_write> prb: array<vec4f>;
@group(0) @binding(4) var envT: texture_2d_array<f32>;
@group(0) @binding(5) var envS: sampler;
fn oct(d: vec3f) -> vec2f { var p = d.xz / (abs(d.x) + abs(d.y) + abs(d.z)); if (d.y < 0.0) { p = (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)); } return p * 0.5 + 0.5; }
fn vi(c: vec3i) -> i32 { return (c.z * VN + c.y) * VN + c.x; }
fn inside(c: vec3i) -> bool { return all(c >= vec3i(0)) && all(c < vec3i(VN)); }
fn skyAt(d: vec3f) -> vec3f { return textureSampleLevel(envT, envS, oct(d), i32(U.sun.w) * 6 + 3, 0.0).rgb * U.sunE.w; }
fn occAt(p: vec3f) -> f32 { let q = vec3i(floor(p)); if (!inside(q)) { return 0.0; } return unpack4x8unorm(vox[vi(q)]).a; }

@compute @workgroup_size(4, 4, 4) fn sunv(@builtin(global_invocation_id) g: vec3u) {
  let c = vec3i(g); if (!inside(c)) { return; }
  let o = vi(c); if (vox[o] == 0u) { lit[o] = 1.0; return; }
  var p = vec3f(c) + 0.5 + U.sun.xyz * 1.5; var T = 1.0;
  for (var i = 0; i < VN * 2; i++) {
    let q = vec3i(floor(p)); if (!inside(q) || T < 0.02) { break; }
    T *= 1.0 - unpack4x8unorm(vox[vi(q)]).a * 0.9; p += U.sun.xyz;
  }
  lit[o] = T;
}

@compute @workgroup_size(4, 4, 4) fn gather(@builtin(global_invocation_id) g: vec3u) {
  let c = vec3i(g); if (any(c >= vec3i(PN))) { return; }
  let sc = f32(VN) / f32(PN); var o = vec3f(c) * sc + sc * 0.5;
  //                                                    
  var occ = occAt(o);
  if (occ > 0.3) { let o0 = o;
    for (var k = 0; k < 6; k++) { var dv = vec3f(0); dv[k / 2] = select(1.0, -1.0, (k & 1) == 1); let q = o0 + dv * 1.2; let a = occAt(q); if (a < occ - 0.2) { occ = a; o = q; } } }
  var B: array<vec3f, 6>; var S: array<vec3f, 6>; var W: array<f32, 6>; var O: array<f32, 6>;
  let reach = U.k.x;
  for (var r = 0; r < RAYS; r++) {
    let z = 1.0 - (2.0 * f32(r) + 1.0) / f32(RAYS); let rr = sqrt(max(0.0, 1.0 - z * z)); let ph = f32(r) * 2.39996323;
    let d = vec3f(rr * cos(ph), z, rr * sin(ph));
    var T = 1.0; var acc = vec3f(0); var t = 0.75; var st = 0.8;
    //                                                                
    let face = clamp(0.2 - 1.1 * dot(d, U.sun.xyz), 0.0, 1.0);
    for (var i = 0; i < 72; i++) {
      let q = vec3i(floor(o + d * t)); if (!inside(q)) { break; }
      let k = vi(q); let w = vox[k];
      if (w != 0u) {
        let v = unpack4x8unorm(w); let a = 1.0 - pow(1.0 - min(v.a, 0.98), st);
        let near = 1.0 - smoothstep(reach * 0.5, reach * 1.6, t) * U.k.y;
        acc += v.rgb * (T * a * lit[k] * face * near);
        T *= 1.0 - a; if (T < 0.03) { T = 0.0; break; }
      }
      t += st; st = min(st * 1.04, 2.0);
    }
    let b = acc * U.sunE.rgb; let sk = skyAt(d) * T;
    for (var a = 0; a < 3; a++) {
      //                                                 
      for (var sgn = 0; sgn < 2; sgn++) {
        let cw = max(select(d[a], -d[a], sgn == 1), 0.0); let f = a * 2 + sgn;
        B[f] += b * cw; S[f] += sk * cw; O[f] += T * cw; W[f] += cw;
      }
    }
  }
  let base = ((c.z * PN + c.y) * PN + c.x) * 12;
  for (var f = 0; f < 6; f++) { let iw = 1.0 / max(W[f], 1e-4); prb[base + f] = vec4f(B[f] * iw, O[f] * iw); prb[base + 6 + f] = vec4f(S[f] * iw, occ); }
}`;
const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
export function half(v) {
  f32[0] = v;
  const x = u32[0],
    s = (x >>> 16) & 0x8000;
  let e = ((x >>> 23) & 255) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return s;
  if (e > 30) return s | 0x7bff;
  return s | (e << 10) | (m >>> 13);
}
const AX = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/*                                                                                                                   */
export function groups(raw, vox, albedo = 0.3) {
  const n = PN * PN * PN,
    sc = VN / PN;
  const near = new Uint8Array(n);
  for (let z = 0; z < PN; z++)
    for (let y = 0; y < PN; y++)
      for (let x = 0; x < PN; x++) {
        let hit = 0;
        for (let k = -1; k <= sc && !hit; k++)
          for (let j = -1; j <= sc && !hit; j++)
            for (let i = -1; i <= sc; i++) {
              const a = x * sc + i,
                b = y * sc + j,
                c = z * sc + k;
              if (a < 0 || b < 0 || c < 0 || a >= VN || b >= VN || c >= VN) continue;
              if (vox[(c * VN + b) * VN + a] >>> 24 > 40) {
                hit = 1;
                break;
              }
            }
        near[(z * PN + y) * PN + x] = hit;
      }
  const Y = (o) => 0.2126 * raw[o] + 0.7152 * raw[o + 1] + 0.0722 * raw[o + 2];
  let E = new Float32Array(n * 18);
  const hb = [0, 0, 0],
    hs = [0, 0, 0];
  let mb = 0,
    ms = 0,
    cnt = 0;
  const W = new Float32Array(n),
    open = new Float32Array(n);
  let free = -1,
    freeO = -1;
  for (let i = 0; i < n; i++) {
    const occ = raw[(i * 12 + 6) * 4 + 3];
    let o6 = 0;
    for (let f = 0; f < 6; f++) {
      const o = (i * 12 + f) * 4,
        q = o + 24,
        b = Y(o),
        k = Y(q);
      E[i * 18 + f] = b;
      E[i * 18 + 6 + f] = k;
      E[i * 18 + 12 + f] = raw[o + 3];
      o6 += raw[o + 3];
      if (near[i] && occ < 0.5) {
        mb += b;
        ms += k;
        cnt++;
        for (let c = 0; c < 3; c++) {
          hb[c] += raw[o + c];
          hs[c] += raw[q + c];
        }
      }
    }
    open[i] = o6 / 6;
    if (open[i] > freeO) {
      freeO = open[i];
      free = i;
    }
    W[i] = (occ > 0.6 ? 0.05 : 1 - 0.8 * occ) * (open[i] < 0.02 ? 0.02 : 1);
  }
  const sky = Array.from({ length: 6 }, (_, f) =>
    free >= 0 ? E[free * 18 + 6 + f] / Math.max(E[free * 18 + 12 + f], 0.3) : 0,
  );
  mb /= cnt || 1;
  ms /= cnt || 1;
  const nb = (i, f) => {
    const x = i % PN,
      y = Math.floor(i / PN) % PN,
      z = Math.floor(i / (PN * PN)),
      a = AX[f],
      X = x + a[0],
      Y2 = y + a[1],
      Z = z + a[2];
    return X < 0 || Y2 < 0 || Z < 0 || X >= PN || Y2 >= PN || Z >= PN ? -1 : (Z * PN + Y2) * PN + X;
  };
  for (let it = 0; it < 2; it++) {
    const O = new Float32Array(E.length),
      W2 = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const buried = W[i] < 0.1;
      let ws = W[i] * 2;
      for (let e = 0; e < 18; e++) O[i * 18 + e] = E[i * 18 + e] * ws;
      let best = W[i];
      for (let f = 0; f < 6; f++) {
        const j = nb(i, f);
        if (j < 0) continue;
        const w = W[j] * (buried ? 4 : 0.5);
        ws += w;
        best = Math.max(best, W[j] * 0.6);
        for (let e = 0; e < 18; e++) O[i * 18 + e] += E[j * 18 + e] * w;
      }
      for (let e = 0; e < 18; e++) O[i * 18 + e] /= ws;
      W2[i] = buried ? best : W[i];
    }
    E = O;
    W.set(W2);
  }
  const hue = (h) => {
    const y = lum(h);
    return y > 0 ? h.map((v) => v / y) : [1, 1, 1];
  };
  return { E, near, mb, ms, sky, albedo, count: cnt / 6, hueB: hue(hb), hueS: hue(hs) };
}
/*                                                                                                                     */
export function survey(G, { min, size, cam, fwd, right, up, tanY }) {
  const { E, near } = G,
    n = PN * PN * PN;
  let seen = [];
  for (let i = 0; i < n; i++) {
    if (!near[i]) continue;
    const c = [i % PN, Math.floor(i / PN) % PN, Math.floor(i / PN / PN)].map(
      (v, k) => min[k] + ((v + 0.5) / PN) * size - cam[k],
    );
    const z = dot(c, fwd);
    if (z <= 0) continue;
    if (Math.abs(dot(c, right)) < z * tanY * 1.9 && Math.abs(dot(c, up)) < z * tanY * 1.1) seen.push(i);
  }
  if (seen.length < 50) {
    seen = [];
    for (let i = 0; i < n; i++) if (near[i]) seen.push(i);
  }
  const B = [0, 0, 0, 0, 0, 0],
    S = [0, 0, 0, 0, 0, 0];
  let O = 0;
  const lb = [],
    ls = [];
  for (const i of seen) {
    let b = 0,
      s = 0;
    for (let f = 0; f < 6; f++) {
      B[f] += E[i * 18 + f];
      S[f] += E[i * 18 + 6 + f];
      O += E[i * 18 + 12 + f];
      b = Math.max(b, E[i * 18 + f]);
      s = Math.max(s, E[i * 18 + 6 + f]);
    }
    lb.push(b);
    ls.push(s);
  }
  const c = seen.length || 1;
  lb.sort((a, b) => a - b);
  ls.sort((a, b) => a - b);
  const q = (l, k) => (l.length ? l[Math.floor(k * (l.length - 1))] : 0);
  const axis = (A) => nrm([A[0] - A[1], A[2] - A[3], A[4] - A[5]]);
  return {
    seen,
    bounce: B.reduce((a, b) => a + b, 0) / 6 / c,
    sky: S.reduce((a, b) => a + b, 0) / 6 / c,
    open: O / 6 / c,
    b50: q(lb, 0.5),
    b90: q(lb, 0.9),
    s50: q(ls, 0.5),
    s90: q(ls, 0.9),
    dB: axis(B),
    dS: axis(S),
    B: B.map((v) => v / c),
    S: S.map((v) => v / c),
  };
}
export function skyShape(c, P) {
  const lo = Math.min(...c) * P.planetCut;
  return c.map((v) => Math.max(v - lo, 0) * P.planet);
}
const ss = (x, a, b) => {
  x = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
/*                                                                                         */
export const enclosure = (L) => (L ? ss(1 - L.open, 0.45, 0.75) : 0);
/*
 */
export function mixer(G, L, P) {
  const rho = Math.min(0.75, Math.max(0.25, G.albedo)),
    c6 = [0, 0, 0, 0, 0, 0],
    enc = enclosure(L);
  const sp = P.spread + (P.spreadIn - P.spread) * enc,
    mb = L.bounce;
  const held = Math.max(mb, 0.5 * (mb + 0.35 * L.b90)),
    gainIn = 1 + P.multi * enc;
  return (i, out) => {
    const E = G.E,
      o = i * 18;
    let op = 0;
    for (let f = 0; f < 6; f++) {
      op += E[o + 12 + f];
      c6[f] = E[o + 6 + f];
    }
    op /= 6;
    const multi = gainIn / (1 - Math.min(0.6, rho * (1 - op)));
    const S = skyShape(c6, P),
      reach = Math.min(1.4, 0.4 + (0.6 * op) / Math.max(L.open, 0.05));
    let tb = 0,
      ts = 0;
    for (let f = 0; f < 6; f++) {
      const wide = ((L.B[f] / Math.max(mb, 1e-6)) * (1 - P.even) + P.even) * held * reach;
      const b = (E[o + f] * (1 - sp) + wide * sp) * P.bounce * multi,
        s = S[f];
      out[f] = b + s;
      tb += b;
      ts += s;
    }
    out[6] = op;
    out[7] = tb / Math.max(tb + ts, 1e-7);
    return out;
  };
}
/*                                                                                                                  */
export function pack(G, L, P) {
  const n = PN * PN * PN,
    out = new Uint16Array(n * 8),
    mix = mixer(G, L, P),
    v = new Float32Array(8);
  for (let i = 0; i < n; i++) {
    mix(i, v);
    for (let f = 0; f < 4; f++) {
      out[i * 4 + f] = half(Math.min(v[f], 4));
      out[(n + i) * 4 + f] = half(Math.min(v[4 + f], 4));
    }
  }
  return out;
}
