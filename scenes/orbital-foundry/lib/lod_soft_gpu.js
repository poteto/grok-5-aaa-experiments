import * as SH from './lod_shared.js';
import { half } from './mesh_geom.js';

function unoct(p, o, k) {
  let x = Math.max(-1, ((p << 16) >> 16) / 32767),
    y = Math.max(-1, (p >> 16) / 32767),
    z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  const l = Math.sqrt(x * x + y * y + z * z) || 1;
  o[k] = x / l;
  o[k + 1] = y / l;
  o[k + 2] = z / l;
}

const fb = new Float32Array(1),
  ub = new Uint32Array(fb.buffer);
const enc = (v) => {
  if (!(v > 0)) return 0;
  fb[0] = v;
  const c = Math.round((ub[0] / 8388608 - 127 + 17) * 15.9) + 1;
  return c < 1 ? 1 : c > 255 ? 255 : c;
};
/*                                                                                                    */
function cover(P, lists, cell = 0.008) {
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9,
    cnt = 0;
  for (const I of lists)
    for (let i = 0; i < I.length; i++) {
      const a = I[i] * 3,
        x = P[a],
        y = P[a + 1],
        z = P[a + 2];
      cnt++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
  if (!cnt || !(x1 >= x0)) return null;
  while (((x1 - x0) / cell + 4) * ((y1 - y0) / cell + 4) * ((z1 - z0) / cell + 4) > 6e6) cell *= 1.25;
  const k = 1 / cell;
  x0 -= 2 * cell;
  y0 -= 2 * cell;
  z0 -= 2 * cell;
  const nx = Math.ceil((x1 - x0) * k) + 3,
    ny = Math.ceil((y1 - y0) * k) + 3,
    nz = Math.ceil((z1 - z0) * k) + 3,
    nxy = nx * ny,
    G = new Uint8Array(nxy * nz);
  for (const I of lists)
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ax = (P[a] - x0) * k,
        ay = (P[a + 1] - y0) * k,
        az = (P[a + 2] - z0) * k;
      const bx = (P[b] - x0) * k - ax,
        by = (P[b + 1] - y0) * k - ay,
        bz = (P[b + 2] - z0) * k - az,
        cx = (P[c] - x0) * k - ax,
        cy = (P[c + 1] - y0) * k - ay,
        cz = (P[c + 2] - z0) * k - az;
      const l = Math.max(Math.abs(bx) + Math.abs(by) + Math.abs(bz), Math.abs(cx) + Math.abs(cy) + Math.abs(cz));
      const n = Math.min(12, Math.ceil(l)),
        s = n ? 1 / n : 0;
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n - i; j++) {
          const u = i * s,
            v = j * s;
          G[((ax + bx * u + cx * v) | 0) + ((ay + by * u + cy * v) | 0) * nx + ((az + bz * u + cz * v) | 0) * nxy] = 1;
        }
    }
  return (x, y, z) => {
    const fx = (x - x0) * k - 0.5,
      fy = (y - y0) * k - 0.5,
      fz = (z - z0) * k - 0.5;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= nx - 1 || fy >= ny - 1 || fz >= nz - 1) return 0;
    const i = fx | 0,
      j = fy | 0,
      m = fz | 0,
      o = i + j * nx + m * nxy,
      u = fx - i,
      v = fy - j,
      w = fz - m;
    const s =
      (1 - w) * ((1 - v) * ((1 - u) * G[o] + u * G[o + 1]) + v * ((1 - u) * G[o + nx] + u * G[o + nx + 1])) +
      w *
        ((1 - v) * ((1 - u) * G[o + nxy] + u * G[o + nxy + 1]) +
          v * ((1 - u) * G[o + nxy + nx] + u * G[o + nxy + nx + 1]));
    return s > 0.4 ? 1 : s * 2.5;
  };
}

function analyse(A, topos, partOf) {
  const Z = analyser(A, partOf);
  for (const T of topos) Z.one(T);
  return Z.out;
}
function analyser(A, partOf) {
  const { P, AU, n } = A,
    AF = new Float32Array(AU.buffer, AU.byteOffset, AU.length);
  const out = new Uint32Array(n * 2);
  const loc = new Int32Array(n).fill(-1);
  const at = { u: 0, v: 0, vertex: 0, edge: 0, part: null };
  let lastG = -1,
    lastF = null;
  const pc = new Map();
  const info = (g) => {
    if (g === lastG) return lastF;
    let f = pc.get(g);
    if (!f) pc.set(g, (f = partOf(g)));
    lastG = g;
    return (lastF = f);
  };
  const twins = new Map();
  const one = (T) => {
    const I = T.I,
      m = I.length;
    if (m < 3) return;
    const grid = T.grid;
    let sig = null,
      base = 0;
    if (!grid && !T.cover && m > 3000) {
      base = I[0];
      let h = m | 0,
        ok = true;
      const st = Math.max(3, ((m / 3 / 97) | 0) * 3);
      for (let i = 0; i < m; i += st) {
        const v = I[i],
          f = info(AU[v * 8 + 4]);
        if (f.own) {
          ok = false;
          break;
        }
        h =
          Math.imul(h ^ (v - base), 0x9e3779b1) ^
          AU[v * 8] ^
          AU[v * 8 + 2] ^
          Math.imul(f.src + f.keep * 7 + f.keepS * 13, 0x85ebca6b) ^
          Math.round(P[v * 3] * 1e5) ^
          Math.round(P[v * 3 + 1] * 7e4);
      }
      if (ok) {
        sig = h + ':' + m + ':' + (T.scale || 1);
        const o = twins.get(sig);
        if (o) {
          const d = base - o.base;
          let same = true;
          for (let i = 0; i < m; i++)
            if (I[i] - o.I[i] !== d) {
              same = false;
              break;
            }
          if (same) {
            for (let i = 0; i < m; i++) {
              const v = I[i],
                w = o.I[i] * 2;
              if (out[v * 2 + 1]) continue;
              const a = out[w];
              out[v * 2] = (((a & 0xffffff) + d) | (a & 0xff000000)) >>> 0;
              out[v * 2 + 1] = out[w + 1];
            }
            return;
          }
        }
      }
    }
    let vs,
      nv = 0;
    if (grid) {
      nv = grid.nr * (grid.nc + 1);
      vs = new Int32Array(nv);
      for (let i = 0; i < nv; i++) vs[i] = grid.v + i;
    } else {
      vs = new Int32Array(m);
      for (let i = 0; i < m; i++) {
        const v = I[i];
        if (loc[v] < 0) {
          loc[v] = nv;
          vs[nv++] = v;
        }
      }
    }
    const W = new Int32Array(nv),
      Q = new Float32Array(nv * 3),
      N = new Float32Array(nv * 3),
      F = new Array(nv),
      FS = new Uint8Array(nv);
    for (let i = 0; i < nv; i++) {
      const v = vs[i],
        o = v * 3,
        k = i * 3;
      Q[k] = P[o];
      Q[k + 1] = P[o + 1];
      Q[k + 2] = P[o + 2];
      unoct(AU[v * 8 + 7] || AU[v * 8 + 3], N, k);
      const f = (F[i] = info(AU[v * 8 + 4]));
      FS[i] = f.src;
      W[i] = i;
    }
    if (grid) {
      const w = grid.nc + 1;
      for (let r = 0; r < grid.nr; r++) {
        const a = r * w,
          b = a + grid.nc;
        if (
          Math.abs(Q[a * 3] - Q[b * 3]) +
            Math.abs(Q[a * 3 + 1] - Q[b * 3 + 1]) +
            Math.abs(Q[a * 3 + 2] - Q[b * 3 + 2]) <
          1.5e-4
        )
          W[b] = a;
      }
    } else {
      let cap = 1;
      while (cap < nv * 2) cap <<= 1;
      const tab = new Int32Array(cap).fill(-1),
        q = 2e4,
        mask = cap - 1,
        K3 = new Int32Array(nv * 3);
      for (let i = 0; i < nv; i++) {
        const x = (K3[i * 3] = Math.round(Q[i * 3] * q)),
          y = (K3[i * 3 + 1] = Math.round(Q[i * 3 + 1] * q)),
          z = (K3[i * 3 + 2] = Math.round(Q[i * 3 + 2] * q));
        let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask;
        for (;;) {
          const j = tab[h];
          if (j < 0) {
            tab[h] = i;
            break;
          }
          if (K3[j * 3] === x && K3[j * 3 + 1] === y && K3[j * 3 + 2] === z) {
            W[i] = j;
            break;
          }
          h = (h + 1) & mask;
        }
      }
    }
    const R = new Float32Array(nv).fill(1),
      S = new Float32Array(nv).fill(1),
      L = new Float32Array(nv),
      C = new Float32Array(nv),
      K = new Uint16Array(nv);
    for (let i = 0; i < nv; i++) {
      const j = W[i];
      if (j === i) continue;
      const a = vs[i],
        b = vs[j],
        A1 = F[i];
      const d = N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2];
      if (d < 0.8) {
        S[j] = 0;
        R[j] = 0;
        continue;
      }
      if (FS[i] !== FS[j]) {
        R[j] = 0;
        continue;
      }
      if (A1.free) continue;
      let du = Math.abs(AF[a * 8] - AF[b * 8]);
      const dv = Math.abs(AF[a * 8 + 1] - AF[b * 8 + 1]);
      if (A1.wrap > 0) {
        du %= A1.wrap;
        du = Math.min(du, A1.wrap - du);
      }
      if (du > 1e-3 || dv > 1e-3 || (A1.perPart && AU[a * 8 + 4] !== AU[b * 8 + 4])) R[j] = 0;
    }
    const ea = new Int32Array(m),
      eb = new Int32Array(m);
    let ne = 0;
    const edge = (a, b) => {
      ea[ne] = a;
      eb[ne++] = b;
      const va = a * 3,
        vb = b * 3,
        dx = Q[vb] - Q[va],
        dy = Q[vb + 1] - Q[va + 1],
        dz = Q[vb + 2] - Q[va + 2],
        l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const sag = Math.abs((N[vb] - N[va]) * dx + (N[vb + 1] - N[va + 1]) * dy + (N[vb + 2] - N[va + 2]) * dz) * 0.125;
      L[a] += l;
      L[b] += l;
      K[a]++;
      K[b]++;
      if (sag > C[a]) C[a] = sag;
      if (sag > C[b]) C[b] = sag;
    };
    if (grid) {
      const w = grid.nc + 1,
        nr = grid.nr;
      for (let r = 0; r < nr; r++)
        for (let c = 0; c <= grid.nc; c++) {
          const i = r * w + c,
            a = W[i];
          if (c < grid.nc) {
            const b = W[i + 1];
            if (a !== b) edge(a, b);
          }
          if (a !== i) continue;
          if (r === 0 || r === nr - 1 || (c === 0 && W[i + grid.nc] !== i) || c === grid.nc) {
            R[a] = 0;
            S[a] = 0;
          }
          if (r < nr - 1) {
            const b = i + w;
            edge(a, b);
            if (FS[a] !== FS[b]) {
              R[a] = R[b] = 0;
            } else if (F[a].perPart && AU[vs[a] * 8 + 4] !== AU[vs[b] * 8 + 4]) R[a] = R[b] = 0;
          }
        }
    } else {
      const head = new Int32Array(nv).fill(-1),
        next = new Int32Array(m),
        en = new Uint8Array(m),
        es = new Uint8Array(m);
      for (let t = 0; t < m; t += 3) {
        const i0 = loc[I[t]],
          i1 = loc[I[t + 1]],
          i2 = loc[I[t + 2]],
          s0 = FS[i0],
          w0 = W[i0],
          w1 = W[i1],
          w2 = W[i2];
        for (let e = 0; e < 3; e++) {
          let a = e === 0 ? w0 : e === 1 ? w1 : w2,
            b = e === 0 ? w1 : e === 1 ? w2 : w0;
          if (a === b) continue;
          if (a > b) {
            const x = a;
            a = b;
            b = x;
          }
          let h = head[a];
          while (h >= 0 && eb[h] !== b) h = next[h];
          if (h >= 0) {
            if (en[h] < 255) en[h]++;
            if (es[h] !== s0) {
              R[a] = 0;
              R[b] = 0;
            }
            continue;
          }
          next[ne] = head[a];
          head[a] = ne;
          en[ne] = 1;
          es[ne] = s0;
          edge(a, b);
        }
      }
      for (let i = 0; i < ne; i++)
        if (en[i] !== 2) {
          R[ea[i]] = R[eb[i]] = 0;
          S[ea[i]] = S[eb[i]] = 0;
        }
    }
    const cv = T.cover;
    for (let i = 0; i < nv; i++) {
      const f = F[i],
        j = W[i],
        v = vs[i];
      let r = f.keep,
        s = f.keepS;
      if (f.src && (f.pinAt || (cv && f.under))) {
        const x = Q[i * 3],
          y = Q[i * 3 + 1],
          z = Q[i * 3 + 2];
        let w = 0;
        if (f.pinAt) {
          at.u = AF[v * 8];
          at.v = AF[v * 8 + 1];
          at.vertex = v;
          at.edge = AF[v * 8 + 2];
          at.part = f.part;
          w = f.pinAt(x, y, z, at);
        }
        if (cv && f.under && w < 1) {
          const c = cv(x, y, z) * f.under;
          if (c > w) w = c;
        }
        r *= 1 - w;
        s *= 1 - w;
      }
      if (r < R[j]) R[j] = r;
      if (s < S[j]) S[j] = s;
    }
    let mean = 0,
      mk = 0;
    for (let i = 0; i < nv; i++)
      if (K[i]) {
        L[i] /= K[i];
        mean += L[i];
        mk++;
        C[i] = Math.min(C[i], L[i] * 0.12);
      }
    mean /= mk || 1;
    const fade = T.fade || 0.012,
      rings = Math.max(2, Math.min(4, Math.ceil(fade / Math.max(mean, 1e-4)))),
      step = Math.min(1, Math.max(0.2, mean / fade));
    for (let r = 0; r < rings; r++) {
      const sm = r < 2;
      for (let ii = 0; ii < ne; ii++) {
        const i = r & 1 ? ne - 1 - ii : ii,
          a = ea[i],
          b = eb[i],
          ra = R[a],
          rb = R[b];
        if (ra + step < rb) R[b] = ra + step;
        else if (rb + step < ra) R[a] = rb + step;
        if (sm) {
          if (S[a] + 0.5 < S[b]) S[b] = S[a] + 0.5;
          else if (S[b] + 0.5 < S[a]) S[a] = S[b] + 0.5;
        }
      }
    }
    const L2 = L.slice(),
      C2 = C.slice();
    for (let i = 0; i < ne; i++) {
      const a = ea[i],
        b = eb[i];
      L2[a] += L[b];
      C2[a] += C[b];
      L2[b] += L[a];
      C2[b] += C[a];
    }
    for (let i = 0; i < nv; i++)
      if (K[i]) {
        const k = 1 / (K[i] + 1);
        L[i] = L2[i] * k;
        C[i] = Math.max(C2[i] * k, C[i] * 0.7);
      }
    const sc = T.scale || 1;
    for (let i = 0; i < nv; i++) {
      const v = vs[i],
        j = W[i];
      if (!grid) loc[v] = -1;
      const r = (R[j] * 255 + 0.5) | 0,
        s = (S[j] * 255 + 0.5) | 0;
      if (out[v * 2 + 1]) {
        const o = (out[v * 2] & 0xffffff) * 2;
        if (r < out[o] >>> 24) out[o] = ((out[o] & 0xffffff) | (r << 24)) >>> 0;
        if (s < (out[o + 1] & 255)) out[o + 1] = ((out[o + 1] & ~255) | s) >>> 0;
        continue;
      }
      if (!(L[j] > 0)) {
        out[v * 2] = v;
        continue;
      }
      out[v * 2] = (vs[j] | (r << 24)) >>> 0;
      out[v * 2 + 1] = (s | (enc(L[j] / sc) << 8) | (enc(C[j] / (sc * sc)) << 16)) >>> 0;
    }
    if (sig && !twins.has(sig)) twins.set(sig, { base, I });
  };
  return { one, out };
}

const SRC = 32,
  PART = 12,
  DEF = 16,
  SEG = 8,
  NB = 32,
  NC = 8,
  MAXSRC = 64,
  MAXDEF = 64;

const H = {
  curve: 0,
  cnt: MAXSRC * 16,
  delta: MAXSRC * 16 + 64,
  hist: MAXSRC * 16 + 128,
  args: MAXSRC * 16 + 256,
  draw: MAXSRC * 16 + 320,
  stat: MAXSRC * 16 + 320 + MAXDEF * 4,
  by: MAXSRC * 16 + 320 + MAXDEF * 8,
  end: MAXSRC * 17 + 320 + MAXDEF * 8,
};
const HEAD = /* wgsl */ `
struct LsIn { p: vec3f, n: vec3f, uv: vec2f, edge: f32, wear: f32, ao: f32, user: u32, user2: u32, extra: vec4f, ext: vec2f, drive: f32, k: vec4f, t: f32, src: u32 };
struct U { vp: mat4x4f, a: vec4f, b: vec4u, c: vec4u, d: vec4u, e: vec4f, o: vec4u, w: vec4u, x: vec4u, f: vec4u, g: vec4f, sun: vec4f, k: vec4f, m: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> pos: array<f32>;
@group(0) @binding(2) var<storage, read_write> attr: array<u32>;
@group(0) @binding(3) var<storage, read_write> idx: array<u32>;
@group(0) @binding(4) var<storage, read_write> prev: array<vec4f>;
@group(0) @binding(5) var<storage, read> S: array<u32>;
@group(0) @binding(6) var<storage, read> D: array<u32>;
@group(0) @binding(7) var<storage, read_write> W: array<atomic<u32>>;
@group(0) @binding(8) var<storage, read_write> FR: array<u32>;
@group(0) @binding(9) var<uniform> cfg: array<vec4u, 2>;

fn sf(i: u32) -> f32 { return bitcast<f32>(S[i]); }
fn df(i: u32) -> f32 { return bitcast<f32>(D[i]); }
fn wl(i: u32) -> u32 { return atomicLoad(&W[i]); }
fn ws(i: u32, v: u32) { atomicStore(&W[i], v); }
fn wf(i: u32) -> f32 { return bitcast<f32>(atomicLoad(&W[i])); }
fn af(v: u32, k: u32) -> f32 { return bitcast<f32>(attr[v * 8u + k]); }
fn wrapN(v: vec2f) -> vec2f { return (1.0 - abs(v.yx)) * select(vec2f(-1.0), vec2f(1.0), v >= vec2f(0.0)); }
fn packN(n0: vec3f) -> u32 { let l = abs(n0.x) + abs(n0.y) + abs(n0.z); if (l <= 1e-12) { return 0u; } let n = n0 / l; var e = n.xy; if (n.z < 0.0) { e = wrapN(e); } return max(pack2x16snorm(e), 1u); }
fn unpackN(p: u32) -> vec3f { if (p == 0u) { return vec3f(0.0, 1.0, 0.0); } let e = unpack2x16snorm(p); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) { n = vec3f(wrapN(n.xy), n.z); } return normalize(n); }
fn unit(v: vec3f, f: vec3f) -> vec3f { let l = dot(v, v); return select(f, v * inverseSqrt(max(l, 1e-30)), l > 1e-24); }
fn P(v: u32) -> vec3f { return vec3f(pos[v * 3u], pos[v * 3u + 1u], pos[v * 3u + 2u]); }
fn dec(b: u32) -> f32 { return select(exp2(f32(b) / 15.9 - 17.0629), 0.0, b == 0u); }

//                             
fn ls_hash(p: vec3f) -> f32 { var q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.x + q.y) * q.z); }
fn ls_hash2(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn ls_noise(p: vec3f) -> f32 {
  let c = floor(p); let f = fract(p); let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ls_hash(c), ls_hash(c + vec3f(1, 0, 0)), s.x), mix(ls_hash(c + vec3f(0, 1, 0)), ls_hash(c + vec3f(1, 1, 0)), s.x), s.y),
             mix(mix(ls_hash(c + vec3f(0, 0, 1)), ls_hash(c + vec3f(1, 0, 1)), s.x), mix(ls_hash(c + vec3f(0, 1, 1)), ls_hash(c + vec3f(1, 1, 1)), s.x), s.y), s.z);
}
fn ls_noise2(p: vec2f) -> f32 {
  let c = floor(p); let f = fract(p); let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(ls_hash2(c), ls_hash2(c + vec2f(1, 0)), s.x), mix(ls_hash2(c + vec2f(0, 1)), ls_hash2(c + vec2f(1, 1)), s.x), s.y);
}
// share of a feature of size \`size\` metres that an edge of \`edge\` metres can carry
fn ls_keep(size: f32, edge: f32) -> f32 { return smoothstep(1.5, 3.5, size / max(edge, 1e-6)); }

//              
fn so(s: u32) -> u32 { return u.o.y + s * ${SRC}u; }
fn texel(o: u32, i: u32) -> f32 { let w = unpack2x16float(S[o + (i >> 1u)]); return select(w.x, w.y, (i & 1u) == 1u); }
fn ls_map(s: LsIn, uv: vec2f) -> f32 {
  let r = so(s.src); let o = S[r + 20u]; let wh = S[r + 21u]; let w = wh & 0xffffu; let h = wh >> 16u;
  if (w == 0u) { return 0.0; }
  var q = (uv - vec2f(sf(r + 22u), sf(r + 23u))) * vec2f(sf(r + 24u), sf(r + 25u));
  let rep = (S[r + 1u] & 4u) != 0u;
  q = select(clamp(q, vec2f(0), vec2f(1)), fract(q), rep) * vec2f(f32(w), f32(h)) - 0.5;
  let fl = floor(q); let f = q - fl; let i0 = vec2i(fl);
  var a = clamp(i0, vec2i(0), vec2i(i32(w) - 1, i32(h) - 1)); var b = clamp(i0 + 1, vec2i(0), vec2i(i32(w) - 1, i32(h) - 1));
  if (rep) { let m = vec2i(i32(w), i32(h)); a = (i0 + m) % m; b = (i0 + 1 + m) % m; }
  let A = vec2u(a); let B = vec2u(b);
  return mix(mix(texel(o, A.y * w + A.x), texel(o, A.y * w + B.x), f.x), mix(texel(o, B.y * w + A.x), texel(o, B.y * w + B.x), f.x), f.y);
}
var<private> ls_cur: LsIn;
var<private> lodr_k: vec4f;
fn lodr_map(uv: vec2f) -> f32 { return ls_map(ls_cur, uv); }
fn ls_data(s: LsIn, i: u32) -> f32 { return sf(S[so(s.src) + 26u] + i); }
`;
const body = (fns, count) =>
  HEAD +
  fns +
  /* wgsl */ `
fn relief(s: LsIn) -> f32 {
  let r = so(s.src); var h = 0.0;
  switch S[r] {
${Array.from({ length: count }, (_, i) => `    case ${i + 1}u: { h = lsr_${i}(s); }`).join('\n')}
    default: { if ((S[r + 1u] & 2u) != 0u) { h = ls_map(s, s.uv); } }
  }
  return clamp(h * sf(r + 2u) + sf(r + 31u), -sf(r + 4u), sf(r + 3u) + max(sf(r + 31u), 0.0));
}
fn po(v: u32) -> u32 { let g = attr[v * 8u + 4u]; return u.o.x + (clamp(g, u.o.z, u.o.w) - u.o.z) * ${PART}u; }
fn vr(v: u32) -> u32 { return (max(v - u.b.x, u.x.x) - u.x.x) * 2u; }
fn repOf(v: u32) -> u32 { let i = vr(v); return select(v, (S[i] & 0xffffffu) + u.b.x, S[i + 1u] != 0u && v - u.b.x >= u.x.x); }
fn restOf(v: u32) -> vec3f { return prev[v - u.b.x + u.b.y].xyz; }
fn xf(d: u32, p: vec3f) -> vec3f { let o = d * ${DEF}u; let h = vec4f(p, 1.0);
  return vec3f(dot(vec4f(df(o), df(o + 1u), df(o + 2u), df(o + 3u)), h), dot(vec4f(df(o + 4u), df(o + 5u), df(o + 6u), df(o + 7u)), h), dot(vec4f(df(o + 8u), df(o + 9u), df(o + 10u), df(o + 11u)), h)); }
fn driveOf(d: u32, s: u32) -> f32 { return df(u.f.w + d * ${MAXSRC}u + s); }

//                                   
fn curve(s: u32, l: f32) -> f32 {
  let x = clamp(log2(max(l, 1e-6)) + 12.0, 0.0, ${NC - 1}.0); let i = min(u32(x), ${NC - 2}u);
  return mix(wf(${H.curve}u + s * 16u + i), wf(${H.curve}u + s * 16u + i + 1u), x - f32(i));
}

fn input(v: u32, s: u32, drive: f32) -> LsIn {
  var i: LsIn; let p = po(v); let r = so(s);
  i.p = restOf(v); i.n = unpackN(attr[v * 8u + 7u]); i.uv = vec2f(af(v, 0u), af(v, 1u)); i.wear = af(v, 2u); i.ao = f32(attr[v * 8u + 6u] & 0xffffu) / 65535.0;
  i.user = S[p + 1u]; i.user2 = S[p + 2u]; i.extra = vec4f(sf(p + 4u), sf(p + 5u), sf(p + 6u), sf(p + 7u)); i.ext = unpack2x16float(attr[v * 8u + 5u]);
  i.drive = drive; i.k = vec4f(sf(r + 16u), sf(r + 17u), sf(r + 18u), sf(r + 19u)); i.t = u.e.x; i.src = s; i.edge = sf(r + 9u);
  return i;
}

//                                                                                                          
@compute @workgroup_size(64) fn measure(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= D[0]) { return; }
  let o = 4u + g.x * 4u; let s = D[o + 3u];
  let a = input(D[o], s, 1.0); let b = input(D[o + 1u], s, 1.0); let c = input(D[o + 2u], s, 1.0);
  let e1 = b.p - a.p; let e2 = c.p - a.p; let l1 = length(e1); if (l1 < 1e-6) { return; }
  let t1 = e1 / l1; let t2 = unit(cross(a.n, t1), vec3f(0, 1, 0));
  //                          
  let x2 = dot(e2, t1); let y2 = dot(e2, t2); if (abs(y2) < 1e-7) { return; }
  let du1 = (b.uv - a.uv) / l1; let du2 = ((c.uv - a.uv) - du1 * x2) / y2;
  let ang = f32(g.x) * 2.39996; let dir = vec2f(cos(ang), sin(ang));
  let j0 = vec2f(fract(f32(g.x) * 0.618), fract(f32(g.x) * 0.382)) * 0.5;
  var m = a; m.p = a.p + e1 * j0.x + e2 * j0.y; m.uv = a.uv + (b.uv - a.uv) * j0.x + (c.uv - a.uv) * j0.y;
  let dp = t1 * dir.x + t2 * dir.y; let duv = du1 * dir.x + du2 * dir.y;
  let h0 = relief(m);
  atomicAdd(&W[${H.curve}u + s * 16u + 15u], 1u);
  atomicMax(&W[${H.curve}u + s * 16u + 14u], u32(abs(h0) * 1e6)); atomicMax(&W[${H.curve}u + s * 16u + 13u], u32(max(-h0, 0.0) * 1e6));
  for (var k = 0u; k < ${NC}u; k++) {
    let l = exp2(f32(k) - 12.0) * 0.5;
    var q = m; q.p = m.p + dp * l; q.uv = m.uv + duv * l; let h1 = relief(q);
    q.p = m.p - dp * l; q.uv = m.uv - duv * l; let h2 = relief(q);
    let e = abs(h0 - 0.5 * (h1 + h2));
    atomicAdd(&W[${H.curve}u + s * 16u + k], u32(min(e * 2e6, 4e5)));
  }
}
@compute @workgroup_size(64) fn settle(@builtin(global_invocation_id) g: vec3u) {
  let s = g.x; if (s >= ${MAXSRC}u) { return; }
  let o = ${H.curve}u + s * 16u; let n = max(f32(wl(o + 15u)), 1.0); let r = so(s);
  var last = 0.0;
  for (var k = 0u; k < ${NC}u; k++) {
    //                                                          
    var e = f32(wl(o + k)) / 2e6 / n * 3.0;
    let given = sf(r + 27u); if (given > 0.0) { e = given * min(1.0, exp2(2.0 * (f32(k) - 12.0 - log2(sf(r + 28u))))); }
    e = max(e, last * 1.05); last = e; ws(o + k, bitcast<u32>(e));
  }
  //                                                           
  let deep = f32(wl(o + 13u)) / 1e6;
  ws(o + 12u, bitcast<u32>(deep));
}

//                                                                                       
fn demand(v: u32, d: u32, sc: f32) -> f32 {
  if (v - u.b.x < u.x.x) { return -8.0; }
  let w0 = S[vr(v)]; let w1 = S[vr(v) + 1u];
  let L = dec((w1 >> 8u) & 255u) * sc; if (L <= 0.0) { return -8.0; }
  let rv = (w0 & 0xffffffu) + u.b.x; let s = S[po(rv)]; if (s == 0u) { return -8.0; }
  let r = so(s);
  if (u.d.z > 0u) { return f32(u.d.z); }
  let wr = f32(w0 >> 24u) / 255.0; let wsm = f32(w1 & 255u) / 255.0;
  let c = xf(d, P(rv)); let dist = max(length(c), 0.03);
  let kpx = u.a.x / dist * df(d * ${DEF}u + 12u);
  //                          
  var rc = u.a.z + sf(r + 8u);
  if (sf(r + 30u) > 0.0) { let ra = sf(r + 29u); let rb = sf(r + 30u); let qq = max(u.g.z, 0.0); rc = log2(max(select(mix(ra, rb, qq), ra * pow(rb / max(ra, 1e-9), qq), ra > 0.0), 1e-7) * (1.0 + 0.4 * min(u.g.z, 0.0))) + u.k.w; }
  let lk = log2(kpx);
  var lim = min(min((rc + lk) * 3.0, log2(L / u.a.w) + lk), min(log2(L / sf(r + 10u)), sf(r + 11u) + 4.0));
  if (sf(r + 30u) <= 0.0) { lim = min(lim, u.m.z); }
  if (lim < -1.0) { return -2.0; }
  let k = kpx * u.a.y * sf(r + 7u);
  let ec = min(dec((w1 >> 16u) & 255u) * sc * sc, L * sf(r + 12u)) * sf(r + 5u) * wsm;
  let gr = wr * driveOf(d, s) * u.e.y;
  let e0 = log2(max(max(ec, curve(s, L) * gr) * k, 1e-4));
  let e1 = log2(max(max(ec * 0.25, curve(s, L * 0.5) * gr) * k, 1e-4));
  var lv = 0.0;
  if (e0 <= 0.0) { lv = e0 / max(e0 - e1, 0.7); }
  else if (e1 <= 0.0) { lv = e0 / max(e0 - e1, 0.3); }
  else {
    let e2 = log2(max(max(ec * 0.0625, curve(s, L * 0.25) * gr) * k, 1e-4));
    if (e2 <= 0.0) { lv = 1.0 + e1 / max(e1 - e2, 0.3); }
    else { let e3 = log2(max(max(ec * 0.015625, curve(s, L * 0.125) * gr) * k, 1e-4));
      lv = select(3.0 + e3 / max(e2 - e3, 0.7), 2.0 + e2 / max(e2 - e3, 0.3), e3 <= 0.0); }
  }
  //                                     
  if (lv > -3.0) {
    let mo = d * ${DEF}u; let n = vec4f(unpackN(attr[rv * 8u + 3u]), 0.0);
    let nw = vec3f(dot(vec4f(df(mo), df(mo + 1u), df(mo + 2u), 0.0), n), dot(vec4f(df(mo + 4u), df(mo + 5u), df(mo + 6u), 0.0), n), dot(vec4f(df(mo + 8u), df(mo + 9u), df(mo + 10u), 0.0), n));
    let nv = abs(dot(nw, c)) / max(length(nw) * length(c), 1e-9);
    lv += 0.6 * (1.0 - smoothstep(0.1, 0.6, nv)) * saturate(max(wr, wsm)) * saturate(lv + 3.0);
  }
  return clamp(min(lv + u.e.z, lim), -8.0, 8.0);
}
fn levelOf(c: f32, top: f32) -> u32 { return u32(clamp(ceil(min(c, top) - 0.02), 0.0, 3.0)); }
fn nverts(l: u32) -> u32 { let n = 1u << l; return select((n + 1u) * (n + 2u) / 2u, 0u, l == 0u); }

const STEP = 0.1875;
var<workgroup> hist: array<atomic<u32>, ${NB}>;
var<workgroup> misc: array<atomic<u32>, 4>;

// chunk: D[u.f.y + c*2] = seg, +1 = first tri in the frame's list
@compute @workgroup_size(64) fn classify(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let ch = wg.x + wg.y * 32768u; if (ch >= u.c.z) { return; }
  if (li < ${NB}u) { atomicStore(&hist[li], 0u); } if (li < 4u) { atomicStore(&misc[li], 0u); }
  workgroupBarrier();
  let co = u.f.y + ch * 4u; let sg = u.f.x + D[co] * ${SEG}u; let t0 = D[co + 1u]; let n = D[co + 2u];
  if (li < n) {
    let t = t0 + li; let si = D[sg] + (D[co + 3u] + li) * 3u; let d = D[sg + 2u];
    let a = idx[si]; let b = idx[si + 1u]; let c = idx[si + 2u];
    var vis = true;
    var top = 0.0; var cm = -8.0; var cs = vec3f(-8.0);
    if (vis) {
      let pa = xf(d, P(a)); let pb = xf(d, P(b)); let pc = xf(d, P(c));
      let ca = u.vp * vec4f(pa, 1.0); let cb = u.vp * vec4f(pb, 1.0); let cc = u.vp * vec4f(pc, 1.0);
      let m = 1.08;
      if ((ca.x > ca.w * m && cb.x > cb.w * m && cc.x > cc.w * m) || (ca.x < -ca.w * m && cb.x < -cb.w * m && cc.x < -cc.w * m) ||
          (ca.y > ca.w * m && cb.y > cb.w * m && cc.y > cc.w * m) || (ca.y < -ca.w * m && cb.y < -cb.w * m && cc.y < -cc.w * m) ||
          (ca.w < 0.0 && cb.w < 0.0 && cc.w < 0.0)) { vis = false; }
      let fl = D[d * ${DEF}u + 13u];
      if (vis && (fl & 1u) == 0u) {
        let fn_ = cross(pb - pa, pc - pa); let ar = length(fn_);
        let cen = (pa + pb + pc) / 3.0; let ext = max(length(pb - pa), max(length(pc - pa), length(pc - pb)));
        //                                                                       
        if (ar > 0.0 && dot(fn_, cen) / ar > ext * 1.5 + u.g.x) { vis = false; }
      }
      if (vis) {
        let sc = df(sg + 5u);
        cs = vec3f(demand(a, d, sc), demand(b, d, sc), demand(c, d, sc));
        cm = max(cs.x, max(cs.y, cs.z));
        if (S[vr(a) + 1u] == 0u || S[vr(b) + 1u] == 0u || S[vr(c) + 1u] == 0u) { cs = vec3f(-8.0); cm = -8.0; }
        let s = S[po(repOf(a))]; top = min(sf(so(s) + 11u), f32(u.d.w));
      }
    }
    let o = u.w.x + t * 2u;
    if (!vis) { ws(o, 0xffffffffu); ws(o + 1u, 0u); }
    else {
      let cq = clamp(cs, vec3f(-2.0), vec3f(8.0));
      ws(o, pack2x16float(cq.xy)); ws(o + 1u, pack2x16float(vec2f(cq.z, top + 1.0)));
      atomicAdd(&misc[0], 1u);
      atomicAdd(&misc[1], 1u << (2u * levelOf(cm, top)));
      if (cm > 0.02 && top >= 1.0) {
        //                                                           
        let tl = min(u32(top), 3u);
        for (var l = 1u; l <= tl; l++) {
          let x = (cm - 0.02 - f32(l - 1u)) / STEP; if (x <= 0.0) { break; }
          let k = min(u32(ceil(x)) - 1u, ${NB - 1}u);
          atomicAdd(&hist[k], nverts(l) - nverts(l - 1u));
        }
      }
    }
  }
  workgroupBarrier();
  if (li < ${NB}u) { let h = atomicLoad(&hist[li]); if (h > 0u) { atomicAdd(&W[${H.hist}u + li], h); } }
  if (li < 2u) { atomicAdd(&W[${H.cnt}u + li], atomicLoad(&misc[li])); }
}

@compute @workgroup_size(1) fn solve() {
  //                                               
  var acc = 0u; var tot: array<f32, ${NB}>;
  for (var k = i32(${NB - 1}); k >= 0; k--) { acc += wl(${H.hist}u + u32(k)); tot[k] = f32(acc); }
  let cap = f32(u.c.x) * 0.94; let capT = f32(u.c.y) - f32(wl(${H.cnt}u));
  var lim = min(cap, capT * 0.62);
  //                                                   
  if (u.m.x > 0.0) { lim = min(lim, max(f32(wl(${H.cnt}u)), 6000.0) * u.m.x * 0.8); }
  var dl = 0.0;
  if (tot[0] > lim) {
    dl = f32(${NB}) * STEP + 8.0;
    for (var k = 1; k < ${NB}; k++) {
      if (tot[k] <= lim) { let f = (tot[k - 1] - lim) / max(tot[k - 1] - tot[k], 1.0); dl = (f32(k - 1) + f + 0.35) * STEP; break; }
    }
  }
  ws(${H.delta}u, bitcast<u32>(dl)); ws(${H.delta + 1}u, u32(tot[0]));
}

fn triLevel(t: u32, dl: f32) -> vec2u {
  let o = u.w.x + t * 2u; let a = wl(o); if (a == 0xffffffffu) { return vec2u(9u, 0u); }
  let x = unpack2x16float(a); let y = unpack2x16float(wl(o + 1u));
  return vec2u(levelOf(max(x.x, max(x.y, y.x)) - dl, y.y - 1.0), 0u);
}
//                                                
@compute @workgroup_size(64) fn count(@builtin(global_invocation_id) g: vec3u) {
  let ch = g.x; if (ch >= u.c.z) { return; }
  let co = u.f.y + ch * 4u; let t0 = D[co + 1u]; let n = D[co + 2u]; let dl = wf(${H.delta}u); var v = vec2u(0u);
  for (var i = 0u; i < n; i++) { let l = triLevel(t0 + i, dl).x; if (l < 9u) { v += vec2u(nverts(l), 1u << (2u * l)); } }
  ws(u.w.y + ch * 2u, v.x); ws(u.w.y + ch * 2u + 1u, v.y);
}

var<workgroup> sc2: array<vec2u, 256>;
@compute @workgroup_size(256) fn scan(@builtin(local_invocation_index) li: u32) {
  let n = u.c.z; let per = (n + 255u) / 256u; let b = li * per; let e = min(b + per, n);
  var acc = vec2u(0u);
  for (var i = b; i < e; i++) { acc += vec2u(wl(u.w.y + i * 2u), wl(u.w.y + i * 2u + 1u)); }
  sc2[li] = acc; workgroupBarrier();
  for (var s = 1u; s < 256u; s <<= 1u) { var x = vec2u(0u); if (li >= s) { x = sc2[li - s]; } workgroupBarrier(); sc2[li] += x; workgroupBarrier(); }
  var run = sc2[li] - acc;
  for (var i = b; i < e; i++) { let c = vec2u(wl(u.w.y + i * 2u), wl(u.w.y + i * 2u + 1u)); ws(u.w.y + i * 2u, run.x); ws(u.w.y + i * 2u + 1u, run.y); run += c; }
  if (li == 255u) { ws(u.w.y + n * 2u, sc2[255].x); ws(u.w.y + n * 2u + 1u, sc2[255].y); ws(${H.cnt + 2}u, sc2[255].x); ws(${H.cnt + 3}u, sc2[255].y); }
}

@compute @workgroup_size(64) fn place(@builtin(global_invocation_id) g: vec3u) {
  let ch = g.x; if (ch >= u.c.z) { return; }
  let co = u.f.y + ch * 4u; let t0 = D[co + 1u]; let n = D[co + 2u];
  let over = wl(${H.cnt + 2}u) > u.c.x || wl(${H.cnt + 3}u) > u.c.y;
  var at = vec2u(wl(u.w.y + ch * 2u), wl(u.w.y + ch * 2u + 1u));
  if (!over && at.y == wl(u.w.y + ch * 2u + 3u)) { return; }
  let sg = u.f.x + D[co] * ${SEG}u; let s0 = D[sg] + D[co + 3u] * 3u; let dl = wf(${H.delta}u);
  var byS = 0u; var byN = 0u;
  for (var i = 0u; i < n; i++) {
    let t = t0 + i; let l = triLevel(t, dl).x; if (l == 9u) { continue; }
    let si = s0 + i * 3u;
    if (over) {
      //                                                   
      if (t < u.c.y) { let o = u.b.w + t * 3u; idx[o] = idx[si]; idx[o + 1u] = idx[si + 1u]; idx[o + 2u] = idx[si + 2u]; }
      continue;
    }
    let io = u.b.w + at.y * 3u; let vo = u.b.z + at.x; let nt = 1u << (2u * l);
    at += vec2u(nverts(l), nt);
    if (l == 0u) { idx[io] = idx[si]; idx[io + 1u] = idx[si + 1u]; idx[io + 2u] = idx[si + 2u]; continue; }
    let k = atomicAdd(&W[${H.cnt + 4}u + l], 1u);
    let bs = S[po(repOf(idx[si]))]; if (bs != byS) { if (byN > 0u) { atomicAdd(&W[${H.by}u + byS], byN); } byS = bs; byN = 0u; } byN += nt;
    //                                                          
    var slot = k; if (l == 2u) { slot = u.x.y - 1u - k; } else if (l == 3u) { slot = u.x.y + k; }
    let o = u.w.z + slot * 4u;
    ws(o, t); ws(o + 1u, si); ws(o + 2u, vo); ws(o + 3u, io);
    ws(u.w.w + slot, D[co]);
  }
  if (byN > 0u) { atomicAdd(&W[${H.by}u + byS], byN); }
}

@compute @workgroup_size(64) fn finish(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; let over = wl(${H.cnt + 2}u) > u.c.x || wl(${H.cnt + 3}u) > u.c.y;
  if (i < 3u) {
    let n = wl(${H.cnt + 5}u + i); let per = 8u >> (i + select(0u, 1u, i == 2u)); let groups = (n + per - 1u) / per;
    ws(${H.args}u + i * 4u, min(groups, 32768u)); ws(${H.args}u + i * 4u + 1u, (groups + 32767u) / 32768u); ws(${H.args}u + i * 4u + 2u, 1u);
  }
  if (i < u.c.w) {
    let sg = u.f.x + i * ${SEG}u; let row = D[sg + 3u];
    if (row != 0u) {
      let c0 = D[sg + 4u]; let c1 = c0 + (D[sg + 1u] + 63u) / 64u;
      var a = wl(u.w.y + c0 * 2u + 1u); var b = wl(u.w.y + c1 * 2u + 1u);
      if (over) { a = D[u.f.y + c0 * 4u + 1u]; b = a + D[sg + 1u]; }
      FR[row * 4u] = u.b.w + a * 3u; FR[row * 4u + 1u] = u.b.w + b * 3u; FR[row * 4u + 2u] = bitcast<u32>(f32((D[sg + 7u] >> 8u) & 255u)); FR[row * 4u + 3u] = bitcast<u32>(f32(D[sg + 7u] >> 16u) / 1000.0);
    }
  }
  if (i >= u.x.w && i < 64u && u.e.w > 0.0) { let row = u32(u.e.w) + i; FR[row * 4u] = u.b.w + u.c.y * 3u; FR[row * 4u + 1u] = u.b.w + u.c.y * 3u; }
  if (i < u.d.x) {
    let c0 = D[i * ${DEF}u + 14u]; let c1 = D[i * ${DEF}u + 15u];
    var a = wl(u.w.y + c0 * 2u + 1u); var b = wl(u.w.y + c1 * 2u + 1u);
    if (over) { a = D[u.f.y + c0 * 4u + 1u]; b = select(D[u.f.y + c1 * 4u + 1u], u.x.z, c1 >= u.c.z); }
    let o = ${H.draw}u + i * 4u; ws(o, (b - a) * 3u); ws(o + 1u, 1u); ws(o + 2u, u.b.w + a * 3u); ws(o + 3u, 0u);
    ws(${H.stat}u + i * 2u, b - a); ws(${H.stat}u + i * 2u + 1u, wl(u.w.y + c1 * 2u) - wl(u.w.y + c0 * 2u));
  }
}

//          
fn gidx(i: u32, j: u32, n: u32) -> u32 { return i * (n + 1u) - (i * (i + 1u)) / 2u + i + j; }
var<workgroup> shO: array<vec4f, 64>;
var<workgroup> shG: array<vec4f, 64>;
var<workgroup> shC: array<f32, 64>;

fn turnv(a: vec3f, b: vec3f, v: vec3f) -> vec3f {
  let k = cross(a, b); let d = dot(a, b); if (d < -0.95) { return v; }
  return v * d + cross(k, v) + k * (dot(k, v) / (1.0 + d));
}
fn edgeMix(a: f32, b: f32, c: f32, w: vec3f) -> f32 {
  let lo = min(a, min(b, c)); let hi = max(a, max(b, c));
  if (hi - lo > 1.01 && hi > 3.0) { return a; }
  if (hi > 50.0 && hi - lo > 1.9) { return a; }
  return dot(w, vec3f(a, b, c));
}

fn emit(l: u32, wg: vec3u, li: u32) {
  let n = 1u << l; let nv = (n + 1u) * (n + 2u) / 2u;
  let lanes = select(select(64u, 16u, l == 2u), 8u, l == 1u); let per = 64u / lanes;
  let k = (wg.x + wg.y * 32768u) * per + li / lanes; let me = li % lanes; let base = (li / lanes) * lanes;
  let live = k < wl(${H.cnt + 4}u + l); let on = live && me < nv;
  var slot = k; if (l == 2u) { slot = u.x.y - 1u - min(k, u.x.y - 1u); } else if (l == 3u) { slot = u.x.y + k; }
  let o = u.w.z + slot * 4u;
  var gi = 0u; var gj = 0u;
  if (on) { var rem = me; var row = n + 1u; for (var z = 0u; z < 9u; z++) { if (rem < row) { break; } rem -= row; row--; gi++; } gj = rem; }
  var va = 0u; var vb = 0u; var vc = 0u; var vo = 0u; var io = 0u;
  var bc = vec3f(0); var cv = vec3f(0); var inp: LsIn; var h = 0.0; var off = vec3f(0); var nrm = vec3f(0, 1, 0); var nr = nrm;
  var pp = vec3f(0); var r = 0u; var gdir = vec3f(0); var gT = vec3f(0); var gB = vec3f(0); var wr = 0.0; var cw = 0.0;
  var ra = 0u; var rb = 0u; var rc = 0u; var occ = 0.0; var hm = 0.0;
  if (on) {
    let t = wl(o); let si = wl(o + 1u); vo = wl(o + 2u); io = wl(o + 3u);
    let sg = u.f.x + wl(u.w.w + slot) * ${SEG}u; let d = D[sg + 2u];
    va = idx[si]; vb = idx[si + 1u]; vc = idx[si + 2u];
    ra = repOf(va); rb = repOf(vb); rc = repOf(vc);
    let x = unpack2x16float(wl(u.w.x + t * 2u)); let y = unpack2x16float(wl(u.w.x + t * 2u + 1u));
    let dl = wf(${H.delta}u); let top = y.y - 1.0;
    cv = min(vec3f(x, y.x) - dl, vec3f(top));
    bc = vec3f(f32(n - gi - gj), f32(gi), f32(gj)) / f32(n);
    cw = dot(bc, cv);
    let s = S[po(ra)]; r = so(s);
    let pa = P(ra); let pb = P(rb); let pc = P(rc);
    let na = unpackN(attr[ra * 8u + 3u]); let nb = unpackN(attr[rb * 8u + 3u]); let nc = unpackN(attr[rc * 8u + 3u]);
    pp = pa * bc.x + pb * bc.y + pc * bc.z; nrm = unit(na * bc.x + nb * bc.y + nc * bc.z, na);
    let w0 = vec3u(S[vr(ra)], S[vr(rb)], S[vr(rc)]); let w1 = vec3u(S[vr(ra) + 1u], S[vr(rb) + 1u], S[vr(rc) + 1u]);
    let wsm = dot(bc, vec3f(w1 & vec3u(255u))) / 255.0 * sf(r + 5u);
    if (wsm > 0.0) {
      var sm = -(na * (bc.x * dot(pp - pa, na)) + nb * (bc.y * dot(pp - pb, nb)) + nc * (bc.z * dot(pp - pc, nc))) * wsm;
      let lim = dot(bc, vec3f(dec((w1.x >> 8u) & 255u), dec((w1.y >> 8u) & 255u), dec((w1.z >> 8u) & 255u))) * df(sg + 5u) * sf(r + 12u) * 1.5; let sl = length(sm);
      if (sl > lim) { sm *= lim / sl; }
      let dn = dot(sm, nrm); if (dn < 0.0 && u.sun.w >= 0.0) { sm -= nrm * min(dn + min(u.sun.w, 0.0004), 0.0); }
      off = sm;
    }
    wr = dot(bc, vec3f(w0 >> vec3u(24u))) / 255.0 * u.e.y;
    let drv = driveOf(d, s);
    let qa = restOf(ra); let qb = restOf(rb); let qc = restOf(rc);
    let ma = unpackN(attr[ra * 8u + 7u]); nr = unit(ma * bc.x + unpackN(attr[rb * 8u + 7u]) * bc.y + unpackN(attr[rc * 8u + 7u]) * bc.z, ma);
    //                                                                                         
    let idle = l > 0u && ((gi | gj) & 1u) == 1u && cw <= f32(l - 1u);
    if (wr > 0.0 && !idle && (S[r + 1u] & 1u) != 0u) {
      let free = (S[r + 1u] & 8u) != 0u;
      let ua = select(va, ra, free); let ub = select(vb, rb, free); let uc = select(vc, rc, free);
      inp = input(select(va, ra, free), s, drv);
      inp.p = qa * bc.x + qb * bc.y + qc * bc.z; inp.n = nr;
      let A = vec2f(af(ua, 0u), af(ua, 1u)); let B = vec2f(af(ub, 0u), af(ub, 1u)); let C = vec2f(af(uc, 0u), af(uc, 1u));
      inp.uv = A * bc.x + B * bc.y + C * bc.z;
      inp.wear = dot(bc, vec3f(af(ua, 2u), af(ub, 2u), af(uc, 2u)));
      inp.ao = dot(bc, vec3f(f32(attr[ua * 8u + 6u] & 0xffffu), f32(attr[ub * 8u + 6u] & 0xffffu), f32(attr[uc * 8u + 6u] & 0xffffu))) / 65535.0;
      let Lc = dot(bc, vec3f(dec((w1.x >> 8u) & 255u), dec((w1.y >> 8u) & 255u), dec((w1.z >> 8u) & 255u))) * df(sg + 5u);
      inp.edge = max(Lc * exp2(-max(cw, 0.0)), sf(r + 9u));
      h = relief(inp) * wr;
      //                                                                                     
      let al = u.sun.w; hm = h; if (al >= 0.0 && (S[r + 1u] & 16u) == 0u) { hm = max(h + clamp(wf(${H.curve}u + s * 16u + 12u) * 1.2 - al, 0.0, 0.008) * wr * drv, -al); }
      let ns = sf(r + 6u);
      if (ns > 0.0) {
        //                                         
        let e1 = qb - qa; let e2 = qc - qa; let fnr = cross(e1, e2); let a2 = dot(fnr, fnr);
        if (a2 > 1e-24) {
          gT = unit(e1 - nr * dot(e1, nr), vec3f(1, 0, 0)); gB = cross(nr, gT);
          let g1 = cross(e2, fnr) / a2; let g2 = cross(fnr, e1) / a2;
          let st = max(inp.edge * 0.5, 2e-4);
          var q = inp; var dt = gT * st;
          q.p = inp.p + dt; q.uv = inp.uv + (B - A) * dot(g1, dt) + (C - A) * dot(g2, dt); let h1 = relief(q) * wr;
          dt = gB * st; q.p = inp.p + dt; q.uv = inp.uv + (B - A) * dot(g1, dt) + (C - A) * dot(g2, dt); let h2 = relief(q) * wr;
          var gr = (gT * (h1 - h) + gB * (h2 - h)) / st * ns; let gl = length(gr); if (gl > 1.2) { gr *= 1.2 / gl; }
          gdir = gr;
          //                                                 
          let cav = sf(r + 13u) * u.m.y; let shd = sf(r + 14u) * u.m.y; let rad = sf(r + 15u);
          if (cav > 0.0) {
            //                                                 
            var acc = (h1 + h2 - 2.0 * h) * min(rad / st, 3.0) * 0.5;
            for (var z = 0u; z < 2u; z++) {
              let dd = select(gB, gT, z == 0u) * -rad;
              q = inp; q.p = inp.p + dd; q.uv = inp.uv + (B - A) * dot(g1, dd) + (C - A) * dot(g2, dd);
              acc += (relief(q) * wr - h) * 0.5;
            }
            occ = cav * saturate(acc / (rad * 0.35));
          }
          if (shd > 0.0) {
            let mo = d * ${DEF}u;
            let lw = u.sun.xyz; let lo = vec3f(dot(vec3f(df(mo), df(mo + 4u), df(mo + 8u)), lw), dot(vec3f(df(mo + 1u), df(mo + 5u), df(mo + 9u)), lw), dot(vec3f(df(mo + 2u), df(mo + 6u), df(mo + 10u)), lw));
            let lr = unit(turnv(nrm, nr, lo), nr); let up = dot(lr, nr);
            if (up > 0.02) {
              let tl = lr - nr * up; let tlen = max(length(tl), 1e-3); let rise = up / tlen; var hit = 0.0;
              for (var z = 1u; z <= 4u; z++) {
                let dist = rad * 0.6 * f32(z); let dd = tl / tlen * dist;
                q = inp; q.p = inp.p + dd; q.uv = inp.uv + (B - A) * dot(g1, dd) + (C - A) * dot(g2, dd);
                hit = max(hit, saturate((relief(q) * wr - h - rise * dist) / (rad * 0.15)));
              }
              occ = max(occ, shd * hit * smoothstep(0.02, 0.2, up));
            }
          }
        }
      }
    }
  }
  //                                       
  var lvl = 0u; var stp = n;
  if (on) { let z = gi | gj; for (var q = 1u; q <= l; q++) { if ((z & ((n >> q) - 1u)) == 0u && ((gi | gj) % (n >> (q - 1u))) != 0u) { lvl = q; stp = n >> q; break; } } }
  let w0m = select(1.0, saturate(cw * u.g.y), lvl == 0u);
  shO[li] = vec4f(off + nrm * hm, h) * w0m; shG[li] = vec4f(gdir * w0m, cw); shC[li] = occ * w0m;
  workgroupBarrier();
  for (var q = 1u; q <= l; q++) {
    if (on && lvl == q) {
      let w = saturate((cw - f32(q - 1u)) * u.g.y);
      if (w < 1.0) {
        let oi = (gi / stp) & 1u; let oj = (gj / stp) & 1u; var i0 = 0u; var i1 = 0u;
        if (oi == 1u && oj == 0u) { i0 = gidx(gi - stp, gj, n); i1 = gidx(gi + stp, gj, n); }
        else if (oi == 0u) { i0 = gidx(gi, gj - stp, n); i1 = gidx(gi, gj + stp, n); }
        else { i0 = gidx(gi + stp, gj - stp, n); i1 = gidx(gi - stp, gj + stp, n); }
        shO[li] = mix(0.5 * (shO[base + i0] + shO[base + i1]), shO[li], w);
        shG[li] = vec4f(mix(0.5 * (shG[base + i0].xyz + shG[base + i1].xyz), shG[li].xyz, w), cw); shC[li] = mix(0.5 * (shC[base + i0] + shC[base + i1]), shC[li], w);
      }
    }
    workgroupBarrier();
  }
  if (!on) { return; }
  let O = shO[li]; let v = vo + me; let p = pp + O.xyz;
  pos[v * 3u] = p.x; pos[v * 3u + 1u] = p.y; pos[v * 3u + 2u] = p.z;
  let e = v - u.b.x; let ea = va - u.b.x; let eb = vb - u.b.x; let ec = vc - u.b.x; let st = u.b.y;
  let pv = prev[ea] * bc.x + prev[eb] * bc.y + prev[ec] * bc.z;
  prev[e] = vec4f(pv.xyz + O.xyz, pv.w);
  let ra4 = prev[ea + st];
  prev[e + st] = vec4f(ra4.xyz * bc.x + prev[eb + st].xyz * bc.y + prev[ec + st].xyz * bc.z, ra4.w);
  if ((u.f.z & 1u) != 0u) {
    let qa = prev[ea + 2u * st]; var qb = prev[eb + 2u * st]; var qc = prev[ec + 2u * st];
    if (dot(qa, qb) < 0.0) { qb = -qb; } if (dot(qa, qc) < 0.0) { qc = -qc; }
    prev[e + 2u * st] = qa * bc.x + qb * bc.y + qc * bc.z;
    let ta = prev[ea + 3u * st]; prev[e + 3u * st] = vec4f(ta.xyz * bc.x + prev[eb + 3u * st].xyz * bc.y + prev[ec + 3u * st].xyz * bc.z, ta.w);
  }
  let A = va * 8u; let B = vb * 8u; let C = vc * 8u; let V = v * 8u;
  attr[V] = bitcast<u32>(dot(bc, vec3f(af(va, 0u), af(vb, 0u), af(vc, 0u))));
  attr[V + 1u] = bitcast<u32>(dot(bc, vec3f(af(va, 1u), af(vb, 1u), af(vc, 1u))));
  attr[V + 2u] = bitcast<u32>(edgeMix(af(va, 2u), af(vb, 2u), af(vc, 2u), bc));
  let sa = unpackN(attr[A + 3u]); var sn = unit(sa * bc.x + unpackN(attr[B + 3u]) * bc.y + unpackN(attr[C + 3u]) * bc.z, sa);
  let g = shG[li].xyz;
  if (dot(g, g) > 1e-10) { sn = unit(sn - turnv(nr, nrm, g), sn); }
  attr[V + 3u] = packN(sn);
  attr[V + 4u] = attr[A + 4u]; attr[V + 5u] = attr[A + 5u];
  var ao = dot(bc, vec3f(f32(attr[A + 6u] & 0xffffu), f32(attr[B + 6u] & 0xffffu), f32(attr[C + 6u] & 0xffffu))) / 65535.0;
  ao *= 1.0 - shC[li];
  attr[V + 6u] = (attr[A + 6u] & 0xffff0000u) | u32(saturate(ao) * 65535.0 + 0.5);
  let za = unpackN(attr[A + 7u]);
  attr[V + 7u] = select(packN(unit(za * bc.x + unpackN(attr[B + 7u]) * bc.y + unpackN(attr[C + 7u]) * bc.z, za)), 0u, attr[A + 7u] == 0u);
  //                                                       
  if (gi + gj < n) {
    let c0 = io + (gi * (2u * n - gi) + 2u * gj) * 3u;
    let i0 = vo + me; let i1 = vo + gidx(gi + 1u, gj, n); let i2 = vo + me + 1u;
    idx[c0] = i0; idx[c0 + 1u] = i1; idx[c0 + 2u] = i2;
    if (gi + gj + 1u < n) { idx[c0 + 3u] = i1; idx[c0 + 4u] = i1 + 1u; idx[c0 + 5u] = i2; }
  }
}
@compute @workgroup_size(64) fn emit1(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) { emit(1u, wg, li); }
@compute @workgroup_size(64) fn emit2(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) { emit(2u, wg, li); }
@compute @workgroup_size(64) fn emit3(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) { emit(3u, wg, li); }
`;
const G = globalThis,
  LOD = SH.LOD,
  KEY = Symbol.for('of.lodsoft');
const REG = (G[KEY] ||= { queue: [] });
const C0 = G.__cfg || {};
const offv = (v) => v === false || v === 0 || v === 'off' || v === 'false';
let user = C0.lodSoft ?? C0.lod?.soft ?? {};
const ON = !offv(user) && !offv(C0.lod) && !offv(C0.dense) && typeof GPUDevice !== 'undefined';
if (typeof user !== 'object' || !user) user = {};
const cfg = {
  pool: 0.8e6,
  tris: 1.6e6,
  err: [1.75, 1, 0.5],
  reach: [0.00045, 0.0007, 0.003],
  grow: [1.5, 3, 12],
  share: [0.09, 0.18, 1],
  nearCap: [1e5, 2.5e5, 1.5e6],
  nearShare: [0.25, 0.4, 1],
  nearFree: 1.5e5,
  zoomFrom: 1.3,
  inFilm: false,
  minPx: 1.8,
  sink: 0.0006,
  castBack: 3,
  shift: [0, 0.4, 0.9],
  morph: 1.4,
  gain: 1,
  force: 0,
  maxLevel: 3,
  stored: true,
  cull: true,
  off: false,
  q: null,
  ...user,
};
const errAt = (q) =>
  q >= 0 ? cfg.err[1] * Math.pow(cfg.err[2] / cfg.err[1], q) : cfg.err[1] + (cfg.err[0] - cfg.err[1]) * -q;
const lerp3 = (a, q) => (q >= 0 ? a[1] * Math.pow(a[2] / a[1], q) : a[1] * Math.pow(a[0] / a[1], -q));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const warn = (m, e) => SH.warn('soft gpu: ' + m, e);
const ST = {
  q: 0.5,
  qs: 0.5,
  ready: false,
  defs: [],
  srcs: [null],
  last: null,
  ms: 0,
  bytes: 0,
  active: false,
  frame: 0,
};
const subs = [],
  tell = () => {
    const q = qNow();
    for (const f of subs)
      try {
        f(q);
      } catch (e) {
        warn('listener', e);
      }
  };
const API = (G.__lodSoft = {
  version: 1,
  cfg,
  queue: REG.queue,
  /*                                                                            */
  owns: ON ? { halves: ['soft', 'suit', 'refine'], consumer: 'lod.soft', zoom: 8 } : null,
  /*                                               */
  listen(fn) {
    subs.push(fn);
    fn(qNow());
    return () => {
      const i = subs.indexOf(fn);
      if (i >= 0) subs.splice(i, 1);
    };
  },
  /*                                                               */
  add(s) {
    for (const x of [].concat(s || [])) if (x) REG.queue.push(x);
    return API;
  },
  get q() {
    return qNow();
  },
  /*                                                                  */
  scale: () => ST.k || 1,
  stats: () => stats(),
  read: () => readNow(),
  set(o) {
    if (o === null || typeof o === 'number') cfg.q = o;
    else Object.assign(cfg, o);
    tell();
  },
  sources: () =>
    ST.srcs
      .slice(1)
      .map((s) => ({
        name: s.name,
        dq: s.dq,
        dropped: s.bad || undefined,
        parts: s.parts,
        error: s.curve,
        peak: s.peak,
      })),
  _st: ST,
});
for (const x of [].concat(G.__lodSoftQueue || [])) REG.queue.push(x);
G.__lodSoftQueue = { push: (...a) => REG.queue.push(...a) };
if (G.__lod) G.__lod.refine = API;
const qNow = () => clamp(cfg.q ?? ST.q, -1, 1);
const fixedQ = () => {
  let v = C0.q ?? C0.budget?.q;
  if (v == null)
    try {
      v = new URLSearchParams(G.location?.search || '').get('q');
    } catch {}
  return v != null && isFinite(+v) ? +v : null;
};
let consumer = null;
function register(deformers) {
  if (consumer) return;
  const c = (m) => [
    [-1, -0.1],
    [0, 0],
    [0.5, +(m * 0.4).toFixed(2)],
    [1, +m.toFixed(2)],
  ];
  const add = {},
    suit = {},
    SUIT = { work: [0.6, 1.15], close: [0.65, 0.95], 'work-2': [1.4, 1.75] };
  if (G.__x13dsuit)
    for (const h of deformers) {
      const s = h.ch?.denseSuit?.x13d && h.ch.denseSuit.who?.shot;
      if (SUIT[s]) suit[s] = SUIT[s];
    }
  for (const r of LOD.halves.soft?.recs || []) {
    let x = 0;
    for (const u of r.units || [])
      if ((u.src?.dq || u.src?.elastic) && u.idx.length > 1)
        x += Math.max(0, u.idx[0].length - u.idx[Math.min(2, u.idx.length - 1)].length) / 3;
    for (const s of r.R?.X?.on || []) add[s] = (add[s] || 0) + x * 0.5e-6 * 1.15;
  }
  const cost = Object.fromEntries(
    ['wide', 'lock', 'work', 'close', 'work-2'].map((s) => {
      const k = c(Math.min(3, 0.02 + (add[s] || 0))),
        x = suit[s];
      if (x) {
        k[2][1] = +(k[2][1] + x[0]).toFixed(2);
        k[3][1] = +(k[3][1] + x[1]).toFixed(2);
      }
      return [s, k];
    }),
  );
  const B = G.__budget;
  if (B?.add)
    consumer = B.add({
      name: 'lod.soft',
      kind: 'geometry',
      min: -1,
      max: 1,
      cost: cfg.cost || cost,
      weight: { wide: 0.5, lock: 1, '*': 1.5 },
      rate: 1,
      apply: (v, f) => {
        ST.q = v;
        if (f?.cut || f?.capture || G.__budget?.capture) ST.cutQ = true;
        if (subs.length) tell();
      },
      stats: () => {
        const s = stats();
        return {
          triangles: s.triangles + s.stored,
          trianglesMax: s.trianglesMax + s.stored,
          covered: s.covered,
          gpuMB: s.gpuMB,
        };
      },
    });
  else {
    ST.q = fixedQ() ?? 0.5;
    consumer = {};
  }
}

const KNOWN = ['mesh', 'levels', 'displace', 'build', 'chunks', 'instances'];
const isGpu = (s) =>
  s &&
  typeof s === 'object' &&
  !Array.isArray(s) &&
  !!(s.refine || s.gpu === true || s.wgsl || s.displace?.gpu || s.displace?.wgsl);
const layered = (s) => !!s.refine && KNOWN.some((k) => s[k] != null);
function norm(o) {
  o = { ...o };
  if (o.max >= 1) {
    o.maxLevel ??= Math.round(Math.log2(o.max));
    delete o.max;
  }
  if (o.depth != null) o.max ??= o.depth;
  if (typeof o.normals === 'string') o.normals = 1;
  if (o.res && !o.maxTexels) o.maxTexels = o.res * o.res;
  o.range ??= o.dqRange;
  return o;
}
const fromDense = (s) => {
  const d = s.refine && typeof s.refine === 'object' ? s.refine : s.displace || {};
  const o = {};
  for (const k in s)
    if (
      !KNOWN.includes(k) &&
      !['refine', 'gpu', 'kind', 'error', 'farError', 'shadow', 'add', 'maxTriangles'].includes(k)
    )
      o[k] = s[k];
  if (layered(s))
    for (const k of ['pin', 'bias', 'smooth', 'cavity', 'normals', 'max', 'range', 'dqRange', 'bounds']) delete o[k];
  delete o.zoom;
  const { gpu: g2, ...r } = d;
  return norm({ ...o, ...r });
};
const rest = (s) => {
  const { refine, ...r } = s;
  return r;
};
/*                                                  */
function strip(d, put) {
  if (!d || typeof d !== 'object') return d;
  if (Array.isArray(d)) {
    if (!d.some(isGpu)) return d;
    const keep = [];
    for (const s of d) {
      if (!isGpu(s)) {
        keep.push(s);
        continue;
      }
      put(fromDense(s));
      if (layered(s)) keep.push(rest(s));
    }
    return keep.length ? keep : undefined;
  }
  if (isGpu(d)) {
    put(fromDense(d));
    return layered(d) ? rest(d) : undefined;
  }
  return d;
}
const attached = new Map();
function stripModel(m) {
  if (!m?.parts || !Array.isArray(m.parts)) return;
  const put = (i) => (s) => {
    let L = attached.get(m);
    if (!L) attached.set(m, (L = []));
    L.push({ i, s });
  };
  const one = (o, i) => {
    if (!o.dense) return;
    const r = strip(o.dense, put(i));
    if (r !== o.dense) {
      if (r === undefined) delete o.dense;
      else o.dense = r;
    }
  };
  one(m, -1);
  m.parts.forEach((p, i) => p && one(p, i));
}
/*                                               */
LOD.refineTake = (s, model, parts) => {
  if (!isGpu(s)) return false;
  if (ON && model) {
    let L = attached.get(model);
    if (!L) attached.set(model, (L = []));
    const n = fromDense(s);
    for (const i of parts) if (!L.some((e) => e.i === i)) L.push({ i, s: n });
  }
  if (layered(s)) {
    delete s.refine;
    return false;
  }
  return true;
};
if (ON) {
  LOD.halves.refine = { version: 1, stats: () => stats() };
  LOD.hooks.frame.push(frame);
  LOD.hooks.prepare.unshift(async function refine(ctx) {
    ST.ctx = ctx;
    try {
      for (const d of ctx.W.deformers || []) {
        const X = d.X;
        if (!X) continue;
        const I = ctx.W.instances.find((I) => I.soft?.includes(X));
        if (!I) continue;
        for (const m of [I.model, ...(I.lods || [])]) stripModel(m);
      }
      for (const k in G.__outside || {})
        for (const it of G.__outside[k]?.items || [])
          if (it?.o?.deform) for (const m of [].concat(it.model || [])) stripModel(m);
    } catch (e) {
      warn('sources', e);
    }
    const flat = [];
    for (const x of REG.queue.splice(0)) {
      let v = x;
      try {
        if (typeof v === 'function') v = await v(ctx);
        if (v?.default) v = v.default;
        if (typeof v === 'function') v = await v(ctx);
        for (const s of [].concat(v || []))
          if (s) {
            const x = await s;
            flat.push(x.refine || x.displace ? fromDense(x) : norm(x));
          }
      } catch (e) {
        warn('source failed', e);
      }
    }
    REG.queue.push(...flat);
  });
}

const kindOf = (id) =>
  /glove/i.test(id)
    ? 'glove'
    : /astro\.[^.:]+(:|$)/.test(id)
      ? 'suit'
      : /line|tether|cable|rope/i.test(id)
        ? 'tether'
        : /soft\.|bag|stow|cargo/i.test(id)
          ? 'bag'
          : 'other';
const KINDS = ['suit', 'glove', 'bag', 'tether', 'other', 'all'];
function onMatch(sel, D) {
  if (sel == null || sel === 'all' || sel === '*') return true;
  if (Array.isArray(sel)) return sel.some((s) => onMatch(s, D));
  if (typeof sel === 'function') return !!sel(D.info);
  if (sel instanceof RegExp) {
    sel.lastIndex = 0;
    return sel.test(D.id);
  }
  const s = String(sel).replace(/s$/, (m) => (KINDS.includes(String(sel).slice(0, -1)) ? '' : m));
  if (KINDS.includes(s)) return s === 'all' || D.kind === s;
  return (
    D.id === sel ||
    D.host === sel ||
    D.host.endsWith('/' + sel) ||
    (sel.includes('*') && SH.matcher(sel)({ name: D.host }))
  );
}
function partMatch(sel, p, i) {
  if (sel == null) return true;
  if (Array.isArray(sel)) return sel.some((s) => partMatch(s, p, i));
  if (typeof sel === 'function') return !!sel(p, i);
  if (sel instanceof RegExp) {
    sel.lastIndex = 0;
    const a = sel.test(p.name || '');
    sel.lastIndex = 0;
    return a || (p.piece != null && sel.test(p.piece));
  }
  if (typeof sel === 'string' && (p.piece === sel || p.name === sel)) return true;
  return SH.matcher(sel)(p, i);
}
const HARD =
  /metal|gold|anod|steel|alu|plate|blue|dark|yellow|label|tag|stencil|switch|zip|brass|knob|shell|glass|visor|buckle|ring\b/i;
const CONTACT = /palm|pad|grip|handle|sole|tread/i;

let pool = null;
export function reserve(device, deformers, nV, nI, defBase, chars) {
  pool = null;
  if (!ON || !LOD.cfg.on || !deformers.some((h) => h.ch)) return { v: 0, i: 0, trim: false };
  const any = REG.queue.length || attached.size;
  ST.M = { deformers };
  ST.softSet = new Set((LOD.halves.soft?.recs || []).map((r) => r.h));
  register(deformers);
  if (!any) return { v: 0, i: 0, trim: false };
  const lim = Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize) * 0.97;
  const v = Math.max(0, Math.min(cfg.pool, Math.floor(lim / 32 - nV))) | 0;
  const t = Math.max(0, Math.min(cfg.tris, Math.floor((lim / 4 - nI) / 3) - 4)) | 0;
  if (v < 5e4 || t < 1e5) {
    warn('no room in the mesh buffers');
    return { v: 0, i: 0, trim: false };
  }
  const pad = (3 - (nI % 3)) % 3;
  const trim =
    !!chars && cfg.trim !== false && deformers.every((h) => !h.ch || h.ch.exact) && !LOD.halves.chars?.plans?.length;
  pool = { v0: nV, v, i0: nI + pad, t, defBase, trim };
  return { v, i: t * 3 + pad + 3, trim };
}

function fnCode(src, i) {
  let w = String(src.wgsl).trim();
  const four =
    /\bfn\s+(\w+)\s*\(\s*\w+\s*:\s*vec3(?:f|<f32>)\s*,\s*\w+\s*:\s*vec3(?:f|<f32>)\s*,\s*\w+\s*:\s*vec2(?:f|<f32>)\s*,\s*\w+\s*:\s*f32\s*\)\s*->\s*f32/.exec(
      w,
    );
  if (four && !src.entry) {
    const ids = [...w.matchAll(/\b(?:fn|const|struct|alias|var<private>)\s+(\w+)/g)].map((m) => m[1]);
    for (const id of new Set(ids)) w = w.replace(new RegExp('\\b' + id + '\\b', 'g'), `lsr${i}_${id}`);
    return (
      w +
      `\nfn lsr_${i}(s: LsIn) -> f32 { ls_cur = s; lodr_k = s.k; return lsr${i}_${four[1]}(s.p, s.n, s.uv, s.edge); }\n`
    );
  }
  const name = src.entry || (/\bfn\s+(\w+)\s*\(\s*\w+\s*:\s*LsIn\s*\)\s*->\s*f32/.exec(w) || [])[1];
  if (!name) return `fn lsr_${i}(s: LsIn) -> f32 {\n${/return/.test(w) ? w : 'return ' + w + ';'}\n}\n`;
  return w + `\nfn lsr_${i}(s: LsIn) -> f32 { return ${name}(s); }\n`;
}
/*                                                                   */
function bake(src, A, tris) {
  const { P, AU } = A,
    AF = A.AF;
  let u0 = 1e9,
    v0 = 1e9,
    u1 = -1e9,
    v1 = -1e9,
    area = 0,
    uarea = 0;
  for (let t = 0; t < tris.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const v = tris[t + k] * 8;
      u0 = Math.min(u0, AF[v]);
      u1 = Math.max(u1, AF[v]);
      v0 = Math.min(v0, AF[v + 1]);
      v1 = Math.max(v1, AF[v + 1]);
    }
    const a = tris[t],
      b = tris[t + 1],
      c = tris[t + 2];
    const e = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]],
      f = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    area += Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]);
    uarea += Math.abs(
      (AF[b * 8] - AF[a * 8]) * (AF[c * 8 + 1] - AF[a * 8 + 1]) -
        (AF[c * 8] - AF[a * 8]) * (AF[b * 8 + 1] - AF[a * 8 + 1]),
    );
  }
  if (!(uarea > 0 && area > 0)) return null;
  const per = Math.sqrt(uarea / area) * (src.texel || (typeof src.edge === 'number' ? src.edge * 0.5 : 0.001));
  let w = Math.ceil((u1 - u0) / per),
    h = Math.ceil((v1 - v0) / per);
  const mx = src.maxTexels || 160000,
    k = Math.min(1, Math.sqrt(mx / (w * h)));
  w = clamp(Math.round(w * k), 4, 2048);
  h = clamp(Math.round(h * k), 4, 2048);
  const out = new Float32Array(w * h),
    hit = new Uint8Array(w * h),
    N = new Float32Array(9),
    at = { u: 0, v: 0, vertex: 0, edge: per / Math.sqrt(uarea / area) / k, part: src._part };
  const sx = w / (u1 - u0),
    sy = h / (v1 - v0);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t],
      b = tris[t + 1],
      c = tris[t + 2];
    const ax = (AF[a * 8] - u0) * sx,
      ay = (AF[a * 8 + 1] - v0) * sy,
      bx = (AF[b * 8] - u0) * sx,
      by = (AF[b * 8 + 1] - v0) * sy,
      cx = (AF[c * 8] - u0) * sx,
      cy = (AF[c * 8 + 1] - v0) * sy;
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(det) < 1e-9) continue;
    unoct(AU[a * 8 + 7], N, 0);
    unoct(AU[b * 8 + 7], N, 3);
    unoct(AU[c * 8 + 7], N, 6);
    const X0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)) - 1),
      X1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)) + 1),
      Y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)) - 1),
      Y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)) + 1);
    for (let y = Y0; y <= Y1; y++)
      for (let x = X0; x <= X1; x++) {
        const o = y * w + x;
        if (hit[o] === 2) continue;
        const px = x + 0.5,
          py = y + 0.5;
        let l0 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / det,
          l1 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / det,
          l2 = 1 - l0 - l1;
        const inside = l0 >= 0 && l1 >= 0 && l2 >= 0;
        if (!inside && hit[o]) continue;
        if (!inside) {
          l0 = Math.max(0, l0);
          l1 = Math.max(0, l1);
          l2 = Math.max(0, l2);
          const s = l0 + l1 + l2 || 1;
          l0 /= s;
          l1 /= s;
          l2 /= s;
        }
        const m = (Q, j) => Q[a * 3 + j] * l0 + Q[b * 3 + j] * l1 + Q[c * 3 + j] * l2,
          n = (j) => N[j] * l0 + N[3 + j] * l1 + N[6 + j] * l2;
        at.u = u0 + px / sx;
        at.v = v0 + py / sy;
        at.vertex = a;
        at.wear = AF[a * 8 + 2];
        const r = src.fn(m(P, 0), m(P, 1), m(P, 2), n(0), n(1), n(2), at);
        out[o] = (typeof r === 'number' ? r : r ? r[0] * n(0) + r[1] * n(1) + r[2] * n(2) : 0) || 0;
        hit[o] = inside ? 2 : 1;
      }
  }
  return { width: w, height: h, data: out, rect: [u0, v0, u1, v1], scale: 1 };
}
export function commit(M) {
  if (!pool) return;
  const t0 = performance.now();
  try {
    const job = build(M);
    if (job) ST.compiling = compile(job);
  } catch (e) {
    warn('off: ' + (e.stack || e));
    ST.ready = false;
    pool = null;
  }
  REG.queue.length = 0;
  attached.clear();
  ST.ctx = null;
  ST.ms = performance.now() - t0;
}
function build(M) {
  const { device, scene, deformers, attr, pos } = M,
    { defBase } = pool,
    n = pool.v0 - defBase;
  Object.assign(ST, {
    M: { deformers, chars: M.chars },
    device,
    scene,
    pool,
    srcs: [null],
    defs: [],
    ready: false,
    anyRange: false,
    casts: !!M.casts,
  });
  const A = { P: pos.subarray(defBase * 3, pool.v0 * 3), AU: attr.subarray(defBase * 8, pool.v0 * 8), n };
  A.AF = new Float32Array(attr.buffer, attr.byteOffset + defBase * 32, n * 8);
  const soft = new Map((LOD.halves.soft?.recs || []).map((r) => [r.h, r]));
  const late = [];
  for (const x of REG.queue) {
    try {
      let v = typeof x === 'function' ? x(ST.ctx) : x;
      v = v?.default || v;
      for (const y of [].concat(v || [])) if (y && !y.then) late.push(y.refine || y.displace ? fromDense(y) : norm(y));
    } catch (e) {
      warn('source failed', e);
    }
  }
  const list = late.filter((s) => s && s.enabled !== false && !(s.dq && !dqOn(s.dq)));
  const fns = [],
    fnIx = new Map(),
    libs = [],
    maps = new Map(),
    byKey = new Map();
  const addSrc = (s, key, extra) => {
    if (byKey.has(key)) return byKey.get(key);
    if (ST.srcs.length >= MAXSRC) {
      warn('more than ' + (MAXSRC - 1) + ' sources');
      return 0;
    }
    const o = { ...s, ...extra, id: ST.srcs.length, parts: 0, name: s.name || 'source' + ST.srcs.length, samples: [] };
    if (s.wgsl) {
      const k = (s.lib || '') + s.wgsl + (s.entry || '');
      if (!fnIx.has(k)) {
        fnIx.set(k, fns.length + 1);
        fns.push(fnCode(s, fns.length));
        libs.push(s.lib || '');
      }
      o.fn1 = fnIx.get(k);
    }
    ST.srcs.push(o);
    byKey.set(key, o.id);
    return o.id;
  };
  let pmin = Infinity,
    pmax = 0;
  const info = new Map(),
    topos = [],
    seenBlocks = new Map();
  for (const h of deformers) {
    const R = h.ch;
    if (!R || !h.committed || !R.X) continue;
    const id = String(R.X.d.id),
      host = String(R.X.host ?? id),
      D = {
        h,
        R,
        id,
        host,
        kind: kindOf(host),
        shots: [...R.X.on],
        soft: soft.get(h),
        suit: R.denseSuit,
        srcs: new Set(),
      };
    const g = R.asset?.g,
      model = R.model;
    if (!g || !model) continue;
    D.info = { id: host, kind: D.kind, shots: D.shots, model };
    const mine = list.filter(
      (s) => onMatch(s.on ?? s.target ?? s.id, D) && (!s.shots || [].concat(s.shots).some((q) => D.shots.includes(q))),
    );
    const own = attached.get(model) || [];
    if (!mine.length && !own.length) continue;
    const rel = h.v0 - defBase,
      T = [],
      sh = (I, o = rel) => {
        const r = new Uint32Array(I.length);
        for (let i = 0; i < I.length; i++) r[i] = I[i] + o;
        return r;
      };
    if (D.suit) {
      T.push({ I: sh(D.suit.rest) });
      for (const t of D.suit.tubes) {
        const over = t.x13?.idx ? [sh(t.x13.idx)] : null;
        T.push({ I: sh(t.base) });
        for (const l of t.levels)
          T.push({
            I: sh(l.I),
            over,
            grid:
              l.nr > 1 && l.nc > 2 && l.cnt === l.nr * (l.nc + 1) && l.I.length === (l.nr - 1) * l.nc * 6 && isGrid(l)
                ? { v: l.v + rel, nr: l.nr, nc: l.nc }
                : null,
          });
      }
    } else if (D.soft) {
      T.push({ I: sh(D.soft.fixed) });
      for (const u of D.soft.units) {
        const o = u.block.v0 - defBase,
          n0 = u.idx[0].length;
        u.lsScale = u.idx.map((I) => Math.sqrt(n0 / Math.max(1, I.length)));
        if (u.replaced?.length) T.push({ I: sh(u.replaced) });
        if (seenBlocks.has(u.block)) continue;
        seenBlocks.set(u.block, D);
        (D.blocks ||= []).push(u.block);
        u.idx.forEach((I, l) => T.push({ I: sh(I, o), scale: u.lsScale[l] }));
      }
    } else T.push({ I: sh(h.idx.subarray(0, h.indexCount)) });
    const used = new Map(),
      needAll = [...mine, ...own.map((e) => e.s)].some((s) => s.fn);
    for (const t of T) {
      const I = t.I,
        st = needAll ? 3 : 3 * Math.max(1, (I.length / 3000) | 0);
      let lp = -1,
        L = null;
      for (let i = 0; i < I.length; i += st) {
        const p = A.AU[I[i] * 8 + 4];
        if (p !== lp) {
          lp = p;
          L = used.get(p);
          if (!L) used.set(p, (L = []));
        }
        if (L.length < 3e5) L.push(I[i], I[i + 1], I[i + 2]);
      }
    }
    const hard = new Set();
    const partsHere = g.outParts.map((q, k) => ({ q, k, gp: R.asset.p0 + k }));
    for (const { q, k, gp } of partsHere) {
      const mi = model.parts.findIndex((p, i) => (p.id ?? i) === q.id),
        mp = model.parts[mi] || q;
      let s = own.find((e) => e.i === mi)?.s || own.find((e) => e.i < 0 && partMatch(e.s.parts ?? e.s.part, mp, mi))?.s;
      if (!s)
        for (let i = mine.length - 1; i >= 0; i--) {
          const c = mine[i];
          if (c.parts == null && c.part == null && HARD.test(mp.name || '')) continue;
          if (partMatch(c.parts ?? c.part, mp, mi)) {
            s = c;
            break;
          }
        }
      let sid = 0;
      const tris = used.get(gp) || [];
      if (s && (s.off || (s.dq && !dqOn(s.dq)))) s = null;
      else if (s) {
        let made = s;
        if (typeof s.build === 'function' || typeof s.forPart === 'function') {
          try {
            made = (s.build || s.forPart)({ ...D.info, part: mp, index: mi });
          } catch (e) {
            warn(s.name || 'build', e);
            made = null;
          }
          if (made) made = { ...s, build: null, forPart: null, ...made };
        }
        if (made && typeof made.fn === 'function' && !made.map && !made.wgsl) {
          const key = made.key
            ? typeof made.key === 'function'
              ? made.key(mp, D.info)
              : made.key
            : (made.name || list.indexOf(s)) + '|' + mp.name + '|' + (mp.piece || '');
          if (byKey.has(key)) sid = byKey.get(key);
          else if (tris.length) {
            try {
              const map = bake({ ...made, _part: mp }, A, tris);
              if (map) sid = addSrc(made, key, { map, perPart: true });
            } catch (e) {
              warn('fn of ' + (made.name || mp.name), e);
            }
          }
        } else if (made)
          sid = addSrc(
            made,
            made === s ? s : made.key ? (typeof made.key === 'function' ? made.key(mp, D.info) : made.key) : made,
          );
      }
      if (!sid) {
        if (D.kind !== 'suit' && D.kind !== 'glove') hard.add(gp);
        continue;
      }
      const S1 = ST.srcs[sid];
      S1.parts++;
      D.srcs.add(sid);
      const lying = D.kind === 'bag' && /web|trim|band|seam|strap|grip|handle|velcro/i.test(mp.name || '');
      if (lying) hard.add(gp);
      const contact = S1.autoPin !== false && CONTACT.test(mp.name || '');
      const pins = [];
      const custom = !!(S1.pin || S1.mask || S1.region || S1.bounds);
      const pf = S1.pin && SH.pinOf ? SH.pinOf(S1.pin) : null;
      if (pf) pins.push(pf);
      if (S1.mask) {
        const f = S1.mask;
        pins.push((x, y, z, at) => 1 - clamp(+f(x, y, z, at) || 0, 0, 1));
      }
      const reg = S1.region || S1.bounds;
      if (reg) {
        const f =
          typeof reg === 'function'
            ? reg
            : SH.pinOf(reg.length === 6 && typeof reg[0] === 'number' ? null : reg.min ? boxPin(reg) : reg);
        if (f) pins.push((x, y, z, at) => 1 - clamp(+f(x, y, z, at) || 0, 0, 1));
      }
      if (S1.autoPin !== false) {
        if (D.kind === 'glove')
          pins.push((x, y, z, at) =>
            at.edge < 50 ? clamp((at.edge - Math.floor((at.edge + 1) / 4) * 4) * 1.5 - 0.3, 0, 1) : 0,
          );
        if (D.kind === 'suit' && /^arm/.test(mp.piece || '')) {
          const C = q.extra?.[0] || 0.56,
            right = /R$/.test(mp.piece),
            cu = (right ? 0.75 : 0.25) * C;
          pins.push((x, y, z, at) => {
            let du = Math.abs(at.u - cu) % C;
            du = Math.min(du, C - du);
            const e = Math.max(du - 0.06, Math.abs(at.v - 0.06) - 0.055);
            return Math.max(
              clamp((at.v - 0.43) / 0.03, 0, 1),
              clamp(1 - e / 0.03, 0, 1),
              clamp(1 - (Math.abs(at.v - 0.135) - 0.012) / 0.02, 0, 1),
            );
          });
        }
        if (D.kind === 'suit' && /^leg/.test(mp.piece || ''))
          pins.push((x, y, z, at) => clamp((at.v - 0.76) / 0.04, 0, 1));
      }
      const pinAt =
        pins.length > 1
          ? (x, y, z, at) => {
              let w = 0;
              for (let i = 0; i < pins.length; i++) {
                const v = pins[i](x, y, z, at);
                if (v > w) w = v;
              }
              return w;
            }
          : pins[0] || null;
      const u = typeof q.user === 'number' ? [q.user, 0] : q.user || [0, 0];
      info.set(gp, {
        src: sid,
        own: custom,
        part: mp,
        q,
        u,
        keep: contact ? (S1.contact ?? 0) : 1,
        keepS: contact ? (S1.contactSmooth ?? 0.5) : 1,
        pinAt,
        free: S1.space === 'rest',
        wrap: S1.wrap || 0,
        perPart: !!S1.perPart,
        under: S1.autoPin === false || lying ? 0 : (S1.under ?? (D.kind === 'suit' ? 0.6 : 1)),
      });
      if (u[0] >>> 24 === 61 && (u[0] & 143) === 139) S1.coded = true;
      pmin = Math.min(pmin, gp);
      pmax = Math.max(pmax, gp);
      const step = Math.max(1, Math.floor(tris.length / 3 / 300));
      for (let i = 0; i < tris.length; i += step * 3)
        if (S1.samples.length < 4 * 6000)
          S1.samples.push(tris[i] + defBase, tris[i + 1] + defBase, tris[i + 2] + defBase, sid);
    }
    if (!D.srcs.size) {
      for (const b of D.blocks || []) seenBlocks.delete(b);
      continue;
    }
    ST.defs.push(D);
    const none = (I, o = rel) => {
      if (!I) return;
      for (let i = 0; i < I.length; i += 3) if (info.has(A.AU[(I[i] + o) * 8 + 4])) return;
      PLAIN.add(I);
    };
    if (D.suit) {
      none(D.suit.rest);
      for (const t of D.suit.tubes) {
        none(t.base);
        for (const l of t.levels) none(l.I);
      }
    } else if (D.soft) {
      none(D.soft.fixed);
      for (const u of D.soft.units) {
        none(u.replaced);
        for (const I of u.idx) none(I, u.block.v0 - defBase);
      }
    }
    let cv = null;
    if (hard.size && cfg.under !== false) {
      const L = [];
      for (const t of T) {
        if (t.scale > 1) continue;
        for (let i = 0; i < t.I.length; i += 3)
          if (hard.has(A.AU[t.I[i] * 8 + 4])) L.push(t.I[i], t.I[i + 1], t.I[i + 2]);
      }
      if (L.length) cv = cover(A.P, [L]);
    }
    const memo = new Map();
    for (const t of T) {
      let anyT = false;
      const st = t.I.length > 3000 ? 9 : 3;
      for (let i = 0; i < t.I.length && !anyT; i += st) anyT = info.has(A.AU[t.I[i] * 8 + 4]);
      if (!anyT) continue;
      t.cover = cv;
      if (t.over && cfg.under !== false) {
        if (!memo.has(t.over)) memo.set(t.over, cover(A.P, t.over, 0.006));
        t.cover = memo.get(t.over);
      }
      topos.push(t);
    }
  }
  if (!ST.defs.length) return null;
  const NONE = { src: 0, keep: 0, keepS: 0 },
    ta = performance.now();
  const V = analyse(A, topos, (p) => info.get(p) || NONE);
  ST.ams = performance.now() - ta;
  let lo = n;
  for (const D of ST.defs) {
    lo = Math.min(lo, D.h.v0 - defBase);
    for (const u of D.soft?.units || []) lo = Math.min(lo, u.block.v0 - defBase);
  }
  if (lo >= n || lo < 0) lo = 0;
  const np = pmax - pmin + 1,
    oP = (n - lo) * 2,
    oS = oP + np * PART;
  let words = oS + MAXSRC * SRC;
  for (const s of ST.srcs)
    if (s) {
      if (s.map?.data) {
        const k = maps.get(s.map);
        if (k) {
          s.mo = k;
          s.shared = true;
        } else {
          s.mo = words;
          maps.set(s.map, words);
          words += Math.ceil((s.map.width * s.map.height) / 2);
        }
      }
      if (s.data?.length) {
        s.do = words;
        words += s.data.length;
      }
    }
  const buf = new ArrayBuffer(words * 4 + 16),
    U = new Uint32Array(buf),
    F = new Float32Array(buf);
  U.set(V.subarray(lo * 2));
  ST.lo = lo;
  for (const [gp, f] of info) {
    const o = oP + (gp - pmin) * PART;
    U[o] = f.src;
    U[o + 1] = f.u[0] >>> 0;
    U[o + 2] = f.u[1] >>> 0;
    for (let k = 0; k < 4; k++) F[o + 4 + k] = +(f.q.extra?.[k] ?? 0) || 0;
  }
  let maxOut = 0.002;
  for (const s of ST.srcs) {
    if (!s) continue;
    const o = oS + s.id * SRC,
      m = s.map,
      has = !!(s.fn1 || m);
    let peak = s.max ?? s.depth ?? s.amplitude;
    if (m?.data) {
      const w = m.width,
        h = m.height,
        d = m.data,
        sc =
          d instanceof Uint8Array || d instanceof Uint8ClampedArray
            ? 1 / 255
            : d instanceof Uint16Array
              ? 1 / 65535
              : 1,
        ch = Math.max(1, Math.round(d.length / (w * h)));
      const k = m.scale ?? m.depth ?? 1,
        b = m.bias ?? 0;
      let pk = 0;
      if (s.shared) pk = maps.get(d) || 0;
      else {
        for (let i = 0; i < w * h; i++) {
          const v = (d[i * ch] * sc - b) * k;
          if (Math.abs(v) > pk) pk = Math.abs(v);
          U[s.mo + (i >> 1)] |= half(v) << ((i & 1) * 16);
        }
        maps.set(d, pk);
      }
      const r = m.rect || [0, 0, 1, 1];
      U[o + 20] = s.mo;
      U[o + 21] = w | (h << 16);
      F[o + 22] = r[0];
      F[o + 23] = r[1];
      F[o + 24] = 1 / (r[2] - r[0]);
      F[o + 25] = 1 / (r[3] - r[1]);
      peak ??= pk * (s.gain ?? 1) + 1e-5;
    }
    if (s.do) (F.set(s.data, s.do), (U[o + 26] = s.do));
    peak ??= 0.006;
    peak = Math.min(peak, 0.05);
    const out = Math.min(s.maxOut ?? peak, 0.05),
      inn = Math.min(s.maxIn ?? peak, 0.05);
    maxOut = Math.max(maxOut, out);
    const edge = typeof s.edge === 'number' ? s.edge : 0.0008;
    U[o] = s.fn1 || 0;
    U[o + 1] =
      (has ? 1 : 0) |
      (m ? 2 : 0) |
      (m?.repeat || m?.wrap ? 4 : 0) |
      (s.space === 'rest' ? 8 : 0) |
      (s.sink === true ? 16 : 0);
    F[o + 2] = s.gain ?? 1;
    F[o + 3] = out;
    F[o + 4] = inn;
    F[o + 5] = s.smooth ?? 0.6;
    F[o + 6] = s.normals ?? 1;
    F[o + 7] = 1 / (s.bias || 1);
    F[o + 8] = Math.log2(s.reach || 1);
    {
      const r2 = rangeOf(s.range);
      s.range = r2;
      if (r2) {
        F[o + 29] = r2[0];
        F[o + 30] = Math.max(r2[1], 1e-3);
      }
    }
    F[o + 9] = edge * 0.5;
    F[o + 10] = edge * 0.7;
    F[o + 11] = clamp(s.maxLevel ?? 3, 0, 3);
    F[o + 12] = s.bulge ?? 0.1;
    F[o + 13] = s.coded ? 0 : s.cavity === true ? 0.3 : +s.cavity || 0;
    F[o + 14] = s.coded ? 0 : s.selfShadow === true ? 0.3 : +s.selfShadow || 0;
    F[o + 31] = s.lift || 0;
    F[o + 15] = s.radius || Math.max(0.002, peak * 2.5);
    if ((F[o + 13] || F[o + 14]) && !(F[o + 6] > 0)) F[o + 6] = 1e-6;
    for (let k = 0; k < 4; k++) F[o + 16 + k] = s.params?.[k] ?? 0;
    if (s.error > 0) {
      F[o + 27] = s.error;
      F[o + 28] = s.errorAt || 0.01;
    }
    if (s.range != null) ST.anyRange = true;
    ST.srcs[s.id] = {
      id: s.id,
      name: s.name,
      dq: s.dq,
      parts: s.parts,
      fn1: s.fn1,
      has,
      samples: s.samples,
      range: s.range,
      drive: s.drive,
      smooth: s.smooth,
      reachK: s.reach || 1,
      deep: Math.max(0, inn - (s.lift || 0)),
    };
  }
  ST.maxOut = maxOut;
  const BU = GPUBufferUsage,
    Q = device.queue;
  ST.owned = [];
  ST.bytes = pool.v * (44 + (pool.trim || !M.chars ? 32 : 64)) + pool.t * 12;
  ST.saved = pool.trim ? n * 32 : 0;
  const mk = (label, size, usage, data) => {
    const b = device.createBuffer({
      label: 'lod soft gpu ' + label,
      size: Math.max(256, Math.ceil(size / 16) * 16),
      usage: usage | BU.COPY_DST,
    });
    ST.owned.push(b);
    ST.bytes += b.size;
    if (data) Q.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
    return b;
  };
  const per = {};
  for (const D of ST.defs) {
    const c =
      (D.suit
        ? D.suit.x13d
          ? Math.min(
              D.suit.maxI,
              (D.suit.baseCount || 0) +
                D.suit.tubes.reduce((a, t) => a + (t.levels[0]?.I.length || 0) + (t.x13?.idx.length || 0), 0),
            )
          : D.suit.maxI
        : D.soft
          ? D.soft.cap
          : D.h.indexCount) / 3;
    for (const s of D.shots) per[s] = (per[s] || 0) + c;
  }
  const maxT = Math.ceil(Math.max(...Object.values(per))) + 64,
    maxC = Math.ceil(maxT / 64) + 512,
    l12 = Math.ceil(pool.v / 6) + 8,
    l3 = Math.ceil(pool.v / 45) + 8;
  const wT = H.end,
    wC = wT + maxT * 2,
    wL = wC + (maxC + 1) * 2,
    wS = wL + (l12 + l3) * 4,
    wEnd = wS + l12 + l3;
  Object.assign(ST, { maxT, maxC, l12, wT, wC, wL, wS, oP, oS, pmin, pmax });
  ST.sb = mk('table', buf.byteLength, BU.STORAGE, U);
  ST.dcap = 32768 + maxC * 4;
  ST.dbuf = new ArrayBuffer(ST.dcap * 4);
  ST.DU = new Uint32Array(ST.dbuf);
  ST.DF = new Float32Array(ST.dbuf);
  ST.db = mk('frame', ST.dcap * 4, BU.STORAGE);
  ST.wb = mk('work', wEnd * 4, BU.STORAGE | BU.COPY_SRC);
  ST.ab = mk('args', (H.end - H.args) * 4, BU.INDIRECT);
  ST.ub = mk('params', 512, BU.UNIFORM);
  ST.ubuf = new ArrayBuffer(512);
  ST.UU = new Uint32Array(ST.ubuf);
  ST.UF = new Float32Array(ST.ubuf);
  ST.dummy = mk('none', 256, BU.STORAGE);
  ST.lb = mk('list', MAXDEF * 256, BU.STORAGE);
  ST.LU = new Uint32Array(MAXDEF * 64);
  const E = (binding, type) => ({ binding, visibility: 4, buffer: { type } });
  ST.lay = device.createBindGroupLayout({
    entries: [
      E(0, 'uniform'),
      E(1, 'storage'),
      E(2, 'storage'),
      E(3, 'storage'),
      E(4, 'storage'),
      E(5, 'read-only-storage'),
      E(6, 'read-only-storage'),
      E(7, 'storage'),
      E(8, 'storage'),
      E(9, 'uniform'),
    ],
  });
  ST.groups = new WeakMap();
  ST.views = new WeakMap();
  ST.defSet = new Set(ST.defs.map((D) => D.h));
  ST.byCast = new Map(ST.defs.map((D) => [M.batches[D.h.lodBatch >= 0 ? D.h.lodBatch : D.h.batch], D]));
  ST.byBatch = new Map(ST.defs.map((D) => [M.batches[D.h.batch], D]));
  for (const D of ST.defs) {
    D.info = D.blocks = null;
    const dq = [...D.srcs].map((i) => ST.srcs[i].dq).find(Boolean);
    D.rec = SH.report({
      team: 'owner',
      name: D.id + '/refined',
      kind: 'generated',
      half: 'refine',
      stored: 0,
      bytes: 0,
      levels: 3,
      at: [0, 0, 0, 0],
      shot: D.shots[0],
      ...(dq ? { dq } : {}),
    });
  }
  if (ST.defs[0]) {
    ST.defs[0].rec.bytes = ST.bytes;
  }
  ST.tags = Array.from({ length: 64 }, (_, i) => ({ start: pool.i0 + i * 3, count: 3, level: 0, blend: 0 }));
  return { fns, libs };
}
async function compile({ fns, libs }) {
  const device = ST.device,
    Q = device.queue,
    oS = ST.oS,
    pl = device.createPipelineLayout({ bindGroupLayouts: [ST.lay] });
  ST.P = {};
  const names = [
    'measure',
    'settle',
    'classify',
    'solve',
    'count',
    'scan',
    'place',
    'finish',
    'emit1',
    'emit2',
    'emit3',
  ];
  const shader = (bad) =>
    body(
      [...new Set(libs.filter((l, i) => l && !bad.has(i)))].join('\n') +
        '\n' +
        fns.map((f, i) => (bad.has(i) ? `fn lsr_${i}(s: LsIn) -> f32 { return 0.0; }` : f)).join('\n'),
      fns.length,
    );
  const errors = async (code) => {
    device.pushErrorScope('validation');
    const mod = device.createShaderModule({ code, label: 'lod soft gpu' });
    const e = await device.popErrorScope();
    if (!e) return { mod };
    const i = await mod.getCompilationInfo();
    const m = i.messages.find((m) => m.type === 'error');
    return { err: m ? `${m.message} | ${(code.split('\n')[m.lineNum - 1] || '').trim().slice(0, 120)}` : e.message };
  };
  try {
    const bad = new Set();
    let r = await errors(shader(bad));
    if (r.err) {
      for (let i = 0; i < fns.length; i++) {
        const one = await errors(HEAD + libs[i] + '\n' + fns[i]);
        if (!one.err) continue;
        bad.add(i);
        for (const s of ST.srcs)
          if (s && s.fn1 === i + 1) {
            s.bad = one.err;
            s.has = false;
            Q.writeBuffer(ST.sb, (oS + s.id * SRC + 1) * 4, new Uint32Array(1));
            Q.writeBuffer(ST.sb, (oS + s.id * SRC + 11) * 4, new Float32Array(1));
          }
        warn(`source ${ST.srcs.find((s) => s?.fn1 === i + 1)?.name} dropped: ${one.err}`);
      }
      r = await errors(shader(bad));
      if (r.err) {
        for (let i = 0; i < fns.length; i++) bad.add(i);
        for (const s of ST.srcs)
          if (s?.fn1) {
            s.bad ||= r.err;
            s.has = false;
            Q.writeBuffer(ST.sb, (oS + s.id * SRC + 11) * 4, new Float32Array(1));
          }
        warn('sources clash, all dropped: ' + r.err);
        r = await errors(shader(bad));
      }
      if (r.err) throw new Error(r.err);
    }
    await Promise.all(
      names.map((e) =>
        device
          .createComputePipelineAsync({
            label: 'lod soft gpu ' + e,
            layout: pl,
            compute: { module: r.mod, entryPoint: e },
          })
          .then((p) => {
            ST.P[e] = p;
          }),
      ),
    );
    measure();
    ST.ready = true;
  } catch (e) {
    ST.failed = true;
    warn('pipelines', e);
  }
}
const isGrid = (l) => {
  const I = l.I,
    w = l.nc + 1;
  for (let i = 0; i < I.length; i += 3 * 37) {
    const a = I[i] - l.v,
      b = I[i + 1] - l.v,
      c = I[i + 2] - l.v,
      lo = Math.min(a, b, c),
      hi = Math.max(a, b, c);
    if (lo < 0 || hi >= l.cnt || hi - lo > w + 1) return false;
  }
  return true;
};
const dqOn = (p) =>
  !offv(C0.denseGeo) && !(C0.denseOff && String(C0.denseOff).split(',').includes(p)) && (!G.__dq?.has || G.__dq.has(p));
function boxPin(b) {
  const f = b.fade ?? 0.01;
  return (x, y, z) => {
    const d = Math.max(b.min[0] - x, x - b.max[0], b.min[1] - y, y - b.max[1], b.min[2] - z, z - b.max[2]);
    return d <= 0 ? 1 : Math.max(0, 1 - d / f);
  };
}
function group(fr) {
  let g = ST.groups.get(fr);
  if (g) return g;
  const sc = ST.scene;
  g = ST.device.createBindGroup({
    layout: ST.lay,
    entries: [ST.ub, sc.bs[0], sc.bs[1], sc.bs[2], sc.prev, ST.sb, ST.db, ST.wb, fr, sc.cfg].map((buffer, binding) => ({
      binding,
      resource: { buffer },
    })),
  });
  ST.groups.set(fr, g);
  return g;
}
function base() {
  const U = ST.UU;
  U.fill(0);
  U.set([pool.defBase, pool.v0 + pool.v - pool.defBase, pool.v0, pool.i0], 20);
  U.set([ST.oP, ST.oS, ST.pmin, ST.pmax], 36);
  U.set([ST.wT, ST.wC, ST.wL, ST.wS], 40);
}
function measure() {
  const all = [];
  for (const s of ST.srcs)
    if (s?.has) {
      const k = Math.max(1, Math.ceil(s.samples.length / 4 / 1500));
      for (let i = 0; i < s.samples.length; i += 4 * k)
        all.push(s.samples[i], s.samples[i + 1], s.samples[i + 2], s.samples[i + 3]);
    }
  for (const s of ST.srcs) if (s) s.samples = null;
  const n = Math.min(all.length / 4, (ST.dcap - 4) >> 2),
    d = new Uint32Array(4 + n * 4);
  d[0] = n;
  d.set(all.slice(0, n * 4), 4);
  base();
  const Q = ST.device.queue;
  Q.writeBuffer(ST.ub, 0, ST.ubuf);
  Q.writeBuffer(ST.db, 0, d);
  const enc = ST.device.createCommandEncoder(),
    p = enc.beginComputePass({ label: 'lod soft measure' });
  p.setBindGroup(0, group(ST.dummy));
  if (n) {
    p.setPipeline(ST.P.measure);
    p.dispatchWorkgroups(Math.ceil(n / 64));
  }
  p.setPipeline(ST.P.settle);
  p.dispatchWorkgroups(1);
  p.end();
  const rb = ST.device.createBuffer({ size: MAXSRC * 64, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  enc.copyBufferToBuffer(ST.wb, 0, rb, 0, MAXSRC * 64);
  Q.submit([enc.finish()]);
  ST.measured = rb.mapAsync(1).then(
    () => {
      const f = new Float32Array(rb.getMappedRange().slice(0)),
        u = new Uint32Array(f.buffer);
      rb.destroy();
      for (const s of ST.srcs)
        if (s) {
          s.curve = Array.from(f.subarray(s.id * 16, s.id * 16 + NC), (v) => +v.toPrecision(3));
          s.peak = u[s.id * 16 + 14] / 1e6;
          if (u[s.id * 16 + 15]) s.deep = u[s.id * 16 + 13] / 1e6;
        }
    },
    () => {},
  );
}

let lastShot = null,
  lastT = -1;
const errFor = (q, low) => (q >= 0 ? Math.pow(low, q) : errAt(q));
const lens = new Map();
/*                                                       */
function filmPpu(shot) {
  let p = lens.get(shot);
  if (p) return p;
  try {
    const X = LOD.ctx || ST.ctx,
      s = X.film.shots.find((s) => s.id === shot),
      c = (X.camAt || X.film.cameraAt)(s.start + s.duration / 2);
    p = 540 / Math.tan((c.fovY * Math.PI) / 360);
  } catch {
    return 1200;
  }
  lens.set(shot, p);
  return p;
}
let zv = null,
  zk = 1,
  zm = 0;
/*                                                                    */
function zoomNow(view) {
  if (!view?.tanY) return 1;
  if (view === zv) return zk;
  zv = view;
  zk = 1;
  zm = 0;
  try {
    const X = LOD.ctx || ST.ctx,
      c = (X.camAt || X.film.cameraAt)(view.t);
    zk = Math.tan((c.fovY * Math.PI) / 360) / view.tanY;
    zm = Math.hypot(c.position[0] - view.eye[0], c.position[1] - view.eye[1], c.position[2] - view.eye[2]);
  } catch {
    zk = 540 / view.tanY / filmPpu(view.shot);
  }
  return zk;
}
/*                                                                                                */
function easeIn(view) {
  if (cfg.inFilm) return 1;
  const z = zoomNow(view);
  return clamp(Math.max((z - cfg.zoomFrom) / 1.2, (zm - 0.3) / 1), 0, 1);
}
const reachIn = (q, shot, view) => (easeIn(view) > 0 ? reachNow(q) : 0);
const rangeAt = (r, q) => {
  const a = [].concat(r),
    x = +a[0] || 0,
    y = +(a[1] ?? x * 2) || 0;
  return q >= 0 ? (x > 0 && y > 0 ? x * Math.pow(y / x, q) : x + (y - x) * q) : x * (1 + 0.4 * q);
};
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const rangeOf = (r) =>
  typeof r === 'number' && r > 0
    ? [r, r * 2]
    : Array.isArray(r) && r[0] >= 0 && r[1] >= 0 && (r[0] > 0 || r[1] > 0)
      ? [+r[0], +r[1]]
      : null;

const pair = (r) =>
  typeof r === 'number' && r > 0
    ? [1, Math.max(r, cfg.err[2])]
    : Array.isArray(r) && r[0] > 0 && r[1] > 0
      ? [Math.max(+r[0], cfg.err[2]), Math.max(+r[1], cfg.err[2])]
      : null;
const ownErr = (r, shot) => (r == null ? null : isObj(r) ? pair(r[shot] ?? r['*'] ?? r.default) : pair(r));
const floorOf = () => cfg.err[2];
const perShot = (z, shot) => (isObj(z) ? +(z[shot] ?? z['*'] ?? z.all ?? 1) || 1 : z === false ? 1 : +z || 1);
/*                                                                                              */
LOD.softPrep = (s) => {
  if (!ON || s.elastic === false || s.kind === 'build' || s.kind === 'chunks') return s;
  const o = { ...s },
    r = rangeOf(s.dqRange ?? s.range);
  if (s.dqCap != null) o.maxTriangles = s.dqCap;
  else if ((s.maxTriangles === 4e5 || s.maxTriangles === 9e5) && Array.isArray(s.levels)) {
    let n = 0;
    for (const l of s.levels) {
      const g = l?.mesh?.positions || l?.mesh?.v ? l.mesh : l;
      n += ((g?.indices || g?.i)?.length || 0) / 3;
    }
    if (n > s.maxTriangles) o.maxTriangles = Math.min(4e6, Math.ceil(n) + 1);
  }
  if (r) {
    let p = 1200;
    try {
      const X = LOD.ctx || ST.ctx;
      p = Math.min(...X.film.shots.map((q) => filmPpu(q.id)));
    } catch {}
    const far = (Math.max(r[0], r[1]) / p) * (s.bias || 1);
    if (s.far === 'last') o.far = s.add ? 'none' : 'base';
    o.farError = far;
    o.reach = Math.max(s.reach || 0, far * 8);
  } else
    o.lsFar =
      1 /
      Math.min(
        floorOf('*'),
        ...Object.values(isObj(s.dqErr) ? s.dqErr : { a: s.dqErr })
          .map(pair)
          .filter(Boolean)
          .flat(),
      );
  return o;
};
LOD.softKeep = (s, shot, k) => {
  if (!ON || s.elastic === false) return k;
  const z =
      s.dqZoom != null ? perShot(s.dqZoom, shot) : isObj(s.zoom) ? perShot(s.zoom, shot) : Math.max(6, +s.zoom || 0),
    o = ownErr(s.dqErr, shot);
  return Math.max(k, Math.min(z, 8), 1.25 / (o ? Math.min(...o) : floorOf(shot)));
};
let seenView = null;
function latch(view) {
  if (!view || view === seenView) return;
  seenView = view;
  const f = LOD.frame,
    q = qNow();
  const z = zoomNow(view);
  let due = false;
  if (q < ST.qs - 0.02 || (q <= 0 && ST.qs > 0)) due = true;
  else if (q > ST.qs + 0.1 || (q >= 1 && ST.qs < 1)) {
    if (ST.upAt == null) ST.upAt = view.t;
    due = view.t - ST.upAt > (cfg.rise ?? 1.5);
  } else ST.upAt = null;
  if (
    due ||
    view.shot !== lastShot ||
    f?.reset ||
    Math.abs(view.t - lastT) > 0.5 ||
    cfg.live ||
    ST.cutQ ||
    (G.__budget?.capture && q !== ST.qs) ||
    Math.abs(Math.log2(z / (ST.zs || 1))) > 0.7 ||
    ST.wasOff !== !!cfg.off
  ) {
    ST.qs = q;
    ST.zs = z;
    ST.cutQ = false;
    ST.upAt = null;
    ST.wasOff = !!cfg.off;
    const fl = floorOf(view.shot),
      near = clamp(Math.log(z) / Math.log(4), 0, 1);
    ST.low = fl * Math.pow(Math.max(fl, cfg.err[2]) / fl, near);
    ST.kb = cfg.stored && !cfg.off && (z > 1.3 || (view.free && z > 1.1) || cfg.baseFilm) ? 1 / errAt(q) : 1;
    ST.k = ST.kb;
  }
  lastShot = view.shot;
  lastT = view.t;
  LOD.softQ = ST.qs;
}
function frame(view) {
  latch(view);
  if (ST.ready && pool && !ST.tagged) {
    SH.tag(ST, ST.tags);
    ST.tagged = true;
  }
}

Object.defineProperty(LOD, 'softK', {
  configurable: true,
  enumerable: true,
  get() {
    if (ON) latch(LOD.view);
    return ST.k || 1;
  },
  set(v) {
    ST.k = v;
  },
});
/*                                                    */
LOD.softPick = (u, k, view, d) => {
  const s = u.src || {};
  latch(view);
  if (u.dqe) return k;
  const fresh = !!(s.dq || s.elastic) && s.elastic !== false;
  if (u.lsF0 === undefined) u.lsF0 = u.opt.farError;
  if (cfg.off || !cfg.stored || s.elastic === false) {
    if (fresh) u.opt.farError = u.lsF0;
    return k;
  }
  const w = typeof s.elastic === 'number' ? s.elastic : 1,
    q = clamp(ST.qs * w, -1, 1);
  if (!fresh && (ST.kb || 1) === 1) return k;
  let e = errAt(q);
  if (fresh) {
    const o = ownErr(s.dqErr, view.shot);
    e = o ? (q >= 0 ? o[0] * Math.pow(o[1] / o[0], q) : o[0] * errAt(q)) : errFor(q, ST.low || 0.5);
  }
  let out = k / e;
  if (u.hold && (q > 0 || fresh) && d != null) out = Math.max(out, SH.pxPerM(d, view) / e);
  if (fresh && isFinite(u.lsF0)) {
    const r = rangeOf(s.dqRange ?? s.range);
    let f = u.lsF0;
    if (r) f = (rangeAt(r, q) / filmPpu(view.shot)) * (u.opt.bias || 1) * e;
    if (Array.isArray(s.shots) && !s.shots.includes(view.shot)) f = 0;
    u.opt.farError = f;
  }
  return out;
};
/*                                                                                        */
LOD.softFit = (live, view) => {
  ST.trim = 1;
  latch(view);
  if (cfg.off || !cfg.stored || !cfg.nearCap) return;
  const z = zoomNow(view);
  if (z < 1.5) return;
  const near = clamp(Math.log(z / 1.5) / Math.log(2), 0, 1),
    L = [];
  const cost = (u, l) => (l < u.idx.length ? Math.max(0, u.idx[l].length - u.replaced.length) / 3 : 0);
  let all = 0,
    low = 0;
  for (const r of live)
    for (const u of r.units) {
      const s = u.src;
      if (!u.seen || u.dqe || !(s.dq || s.elastic) || s.elastic === false || s.nearCap === false || u.l >= u.idx.length)
        continue;
      const stop = Math.min(
        u.idx.length - 1,
        Math.max(u.l, SH.choose(u.errors, (u.k0 ?? u.k) / z, { ...u.opt, farError: Infinity })),
      );
      L.push({ u, stop, g: s.group != null ? r.h.id + s.group : u });
      all += cost(u, u.l);
      low += cost(u, stop);
    }
  if (!L.length || all <= low) return;
  const q = ST.qs,
    cap = low + Math.min(lerp3(cfg.nearCap, q), Math.max(cfg.nearFree, (all - low) * lerp3(cfg.nearShare, q)));
  const lim = all + (cap - all) * near;
  if (all <= lim) return;
  const at = (e, f) =>
    Math.min(e.stop, Math.max(e.u.l, SH.choose(e.u.errors, e.u.k * f, { ...e.u.opt, farError: Infinity })));
  let f = 1;
  for (let i = 0; i < 24; i++) {
    f *= 0.8;
    let t = 0;
    for (const e of L) t += cost(e.u, at(e, f));
    if (t <= lim) {
      break;
    }
  }
  for (const e of L) e.u.l = at(e, f);
  ST.trim = f;
};
const reachNow = (q) => lerp3(cfg.reach, q);
/*                                                                                                         */
const PLAIN = new WeakSet();
function segments(D) {
  const h = D.h,
    out = [],
    total = h.indexCount;
  if (D.suit) {
    const S = D.suit;
    let o = 0,
      bl = 0;
    const push = (n, level, skip) => {
      if (n) out.push({ at: o, n, level, scale: 1, skip, blend: bl });
      o += n;
    };
    if (!S.key) return [{ at: 0, n: total, level: -1, scale: 1 }];
    push(S.rest.length, -1, PLAIN.has(S.rest));
    for (const T of S.tubes) {
      const lv = T.levels[T.level];
      bl = T.blend || 0;
      const g = S.x13d?.on && T.x13d?.g;
      if (g && lv) {
        const L = T.level + (T.spec.first || 0);
        push((g.nr - 1) * g.nc * 6, L, true);
        if (T.x13) push(T.x13.idx.length, L, !cfg.trimRefine);
      } else if (lv) {
        const L = T.level + (T.spec.first || 0);
        push(lv.I.length, L, PLAIN.has(lv.I));
        if (T.x13) push(T.x13.idx.length, L, !cfg.trimRefine);
      } else push((T.far ? T.low : T.base).length, -1, !!T.far || PLAIN.has(T.base));
    }
    return o === total ? out : tagged(D, S);
  }
  if (D.soft && D.soft.sig && !D.soft.dead) {
    const r = D.soft;
    let o = r.gFixed.length;
    if (o) out.push({ at: 0, n: o, level: -1, scale: 1, skip: PLAIN.has(r.fixed) });
    for (const u of r.units) {
      const l = u.draw,
        I = l < u.g.length ? u.g[l] : LOD.cfg.force === 'base' ? u.gBase : u.gFar;
      if (I.length)
        out.push({
          at: o,
          n: I.length,
          level: l < u.g.length ? l : -1,
          scale: l < u.g.length ? u.lsScale?.[l] || 1 : 1,
          blend: u.blend,
          skip: PLAIN.has(l < u.g.length ? u.idx[l] : u.replaced),
        });
      o += I.length;
    }
    return o === total ? out : tagged(D, r);
  }
  return [{ at: 0, n: total, level: -1, scale: 1 }];
}
/*                                                                                          */
function tagged(D, owner) {
  const h = D.h,
    total = h.indexCount,
    out = [];
  let o = 0;
  for (const t of [...(LOD.ranges?.get(owner) || [])].sort((a, b) => a.start - b.start)) {
    const a = t.start - h.i0,
      n = Math.min(t.count, total - a);
    if (a < o || n <= 0) continue;
    if (a > o) out.push({ at: o, n: a - o, level: -1, scale: 1 });
    out.push({ at: a, n, level: t.level, scale: 1, blend: t.blend });
    o = a + n;
  }
  if (o < total) out.push({ at: o, n: total - o, level: -1, scale: 1 });
  return out;
}
let draws = [];
export function encode(enc, V, f, X) {
  draws = [];
  ST.cut = 0;
  if (!ST.ready || ST.failed || cfg.off || LOD.cfg.force === 'base' || !V.calls.length) {
    idle();
    return;
  }
  try {
    run(enc, V, f, X);
  } catch (e) {
    ST.failed = true;
    draws = [];
    warn('frame failed: ' + (e.stack || e));
  }
}
function idle() {
  if (ST.active) {
    ST.active = false;
    for (const D of ST.defs) {
      D.rec.drawn = 0;
      D.rec.level = -1;
    }
  }
  ST.drawn = 0;
}
function run(enc, V, f, X) {
  const cam = f.camera,
    eye = cam.position,
    q = qNow(),
    shot = f.shot?.id;
  const ppu = LOD.view?.ppu || 540 / cam.tanHalfY,
    tol = errAt(q) * (LOD.cfg.error || 1),
    reach = reachIn(q, shot, LOD.view);
  const force = cfg.force | 0;
  const pick = [];
  for (const c of V.calls) {
    const D = ST.byBatch.get(c.b);
    if (!D || c.n !== 1 || !c.b.count || c.lg) continue;
    if (!force && nearness(D, eye, ppu, reach, q, shot) > 1) continue;
    if (pick.length < MAXDEF) pick.push([c, D]);
  }
  if (!pick.length) {
    idle();
    return;
  }
  const DU = ST.DU,
    DF = ST.DF;
  const oDrive = MAXDEF * DEF,
    oSeg = oDrive + pick.length * MAXSRC;
  let nSeg = 0;
  const plan = [];
  let nT = 0,
    nC = 0;
  for (const [c, D] of pick) {
    let segs = segments(D).filter((s) => s.n >= 3),
      plain = null;
    plain = segs.filter((s) => s.skip);
    if (plain.length) segs = segs.filter((s) => !s.skip);
    else plain = null;
    if (!segs.length) continue;
    let t = 0,
      ch = 0;
    for (const s of segs) {
      t += s.n / 3;
      ch += Math.ceil(s.n / 192);
    }
    if (nT + t > ST.maxT || nC + ch > ST.maxC) break;
    plan.push({ c, D, segs, plain });
    nT += t;
    nC += ch;
    nSeg += segs.length;
  }
  if (!plan.length) {
    idle();
    return;
  }
  const oCh = oSeg + nSeg * SEG;
  let oMask = oCh + (nC + 1) * 4;
  let row0 = 0;
  const tr = X.tableRow(),
    FU = X.F().u;
  if (ST.tagged && tr && FU[tr * 4] >= 64) {
    const r0 = FU[tr * 4 + 1],
      cnt = FU[tr * 4];
    const r = r0 + cnt - 64;
    if (FU[r * 4] === pool.i0 && FU[(r + 63) * 4] === pool.i0 + 189) row0 = r;
  }
  const dbg = cfg.debug || LOD.cfg.debug;
  let ci = 0,
    ti = 0,
    si = 0,
    nt = 0;
  const tm = f.local ?? 0;
  plan.forEach(({ c, D, segs }, di) => {
    const m = D.h.soft?.M || D.R.M,
      o = di * DEF;
    for (let r = 0; r < 3; r++) {
      DF[o + r * 4] = m[r];
      DF[o + r * 4 + 1] = m[4 + r];
      DF[o + r * 4 + 2] = m[8 + r];
      DF[o + r * 4 + 3] = m[12 + r] - eye[r];
    }
    DF[o + 12] = Math.hypot(m[0], m[1], m[2]) || 1;
    DU[o + 13] = c.side || cfg.cull === false ? 1 : 0;
    DU[o + 14] = ci;
    for (const s of D.srcs) {
      const S1 = ST.srcs[s];
      let w = 1;
      const dr = S1.drive;
      if (dr != null) {
        try {
          const fn = typeof dr === 'function' ? dr : dr.value;
          w = typeof fn === 'function' ? +fn(tm, { shot, id: D.host, t: f.t, q }) : +dr;
        } catch {
          w = 1;
        }
        w = clamp(w || 0, 0, 1);
        if (dr.min != null) w = dr.min + (1 - dr.min) * w;
      }
      DF[oDrive + di * MAXSRC + s] = w;
    }
    for (const s of segs) {
      const so = oSeg + si * SEG,
        n = (s.n / 3) | 0;
      let row = 0,
        lvl = s.level;
      if (dbg && lvl < 0 && !s.skip) lvl = 0;
      if (row0 && lvl >= 0 && nt < 64) row = row0 + nt++;
      DU[so] = c.b.first + s.at;
      DU[so + 1] = n;
      DU[so + 2] = di;
      DU[so + 3] = row;
      DU[so + 4] = ci;
      DF[so + 5] = s.scale;
      DU[so + 7] = ((clamp(lvl, 0, 255) << 8) | (Math.round(clamp(+s.blend || 0, 0, 60) * 1000) << 16)) >>> 0;
      for (let k = 0; k < n; k += 64) {
        const co = oCh + ci * 4;
        DU[co] = si;
        DU[co + 1] = ti + k;
        DU[co + 2] = Math.min(64, n - k);
        DU[co + 3] = k;
        ci++;
      }
      ti += n;
      si++;
    }
    DU[o + 15] = ci;
    ST.LU[di * 64] = X.slot(V, c);
  });
  base();
  const U = ST.UU,
    F = ST.UF;
  F.set(cam.viewProjNJ || cam.viewProj, 0);
  F.set([ppu, 1 / tol, Math.log2(Math.max(reach, 1e-7)), cfg.minPx], 16);
  const share = force ? 1 : lerp3(cfg.share, q);
  U.set(
    [
      Math.floor(pool.v * share),
      Math.min(pool.t, Math.max(ti + 1000, Math.floor(pool.t * Math.max(share, 0.5)))),
      ci,
      si,
    ],
    24,
  );
  U.set([plan.length, 0, force, cfg.maxLevel], 28);
  F.set(
    [
      f.t || 0,
      cfg.gain,
      typeof cfg.shift === 'number'
        ? cfg.shift
        : q >= 0
          ? cfg.shift[1] + (cfg.shift[2] - cfg.shift[1]) * q
          : cfg.shift[1] + (cfg.shift[0] - cfg.shift[1]) * -q,
      row0,
    ],
    32,
  );
  U.set([ST.lo, ST.l12, ti, nt], 44);
  U.set([oSeg, oCh, pool.trim || !ST.M.chars ? 0 : 1, oDrive], 48);
  F.set([ST.maxOut + 0.004, cfg.morph, q, 0], 52);
  F.set(
    [
      force || !cfg.grow ? 0 : lerp3(cfg.grow, q),
      force ? 1 : clamp(0.5 + q, 0, 1),
      force || easeIn(LOD.view) >= 1 ? 8 : easeIn(LOD.view) * 4.5 - 0.5,
      0,
    ],
    64,
  );
  const sun = f.sun?.dir || [0, 1, 0];
  const backed = ST.casts && cfg.castBack > 0;
  F.set([sun[0], sun[1], sun[2], cfg.sink === false ? -1 : backed ? cfg.sink : Math.min(cfg.sink, 0.0002)], 56);
  F.set([0, 0, 0, ST.anyRange ? -Math.log2(filmPpu(shot) * (SH.shotError?.(shot) || 1)) : 0], 60);
  const Q = ST.device.queue;
  Q.writeBuffer(ST.ub, 0, ST.ubuf);
  Q.writeBuffer(ST.db, 0, ST.dbuf, 0, oMask * 4);
  Q.writeBuffer(ST.lb, 0, ST.LU, 0, plan.length * 64);
  enc.clearBuffer(ST.wb, H.cnt * 4, (H.end - H.cnt) * 4);
  const p = enc.beginComputePass({ label: 'lod soft gpu' }),
    P = ST.P,
    gx = Math.min(ci, 32768),
    gy = Math.ceil(ci / 32768);
  p.setBindGroup(0, group(row0 ? X.FR() : ST.dummy));
  p.setPipeline(P.classify);
  p.dispatchWorkgroups(gx, gy);
  p.setPipeline(P.solve);
  p.dispatchWorkgroups(1);
  p.setPipeline(P.count);
  p.dispatchWorkgroups(Math.ceil(ci / 64));
  p.setPipeline(P.scan);
  p.dispatchWorkgroups(1);
  p.setPipeline(P.place);
  p.dispatchWorkgroups(Math.ceil(ci / 64));
  p.setPipeline(P.finish);
  p.dispatchWorkgroups(Math.ceil(Math.max(64, si) / 64));
  p.end();
  enc.copyBufferToBuffer(ST.wb, H.args * 4, ST.ab, 0, (H.stat - H.args) * 4);
  const e = enc.beginComputePass({ label: 'lod soft emit' });
  e.setBindGroup(0, group(row0 ? X.FR() : ST.dummy));
  [P.emit1, P.emit2, P.emit3].forEach((pp, i) => {
    e.setPipeline(pp);
    e.dispatchWorkgroupsIndirect(ST.ab, i * 16);
  });
  e.end();
  if (V.lg0 === undefined) V.lsg0 = X.pool().used - V.calls.reduce((a, c) => a + c.n, 0);
  const vb = X.pool().u;
  let vg = ST.views.get(vb);
  if (!vg) ST.views.set(vb, (vg = []));
  let cut = 0;
  plan.forEach(({ c, D, plain }, i) => {
    vg[i] ||= ST.device.createBindGroup({
      layout: X.viewL,
      entries: [
        { binding: 0, resource: { buffer: vb, size: 80 } },
        { binding: 1, resource: { buffer: ST.lb, offset: i * 256, size: 16 } },
      ],
    });
    cut += c.b.count / 3;
    if (plain) for (const s of plain) cut -= s.n / 3;
    draws.push({ g: vg[i], side: c.side, off: (H.draw - H.args + i * 4) * 4, plain, first: c.b.first });
    c.b = EMPTY;
    c.lg = null;
    D.on = i;
    D.rec.at = D.h.sphere;
  });
  ST.cur = plan.map((x) => x.D);
  ST.cut = cut;
  ST.active = true;
  ST.src = ti;
  ST.frame++;
  ST.tol = tol;
  ST.reach = reach;
  poll();
}
const EMPTY = { first: 0, count: 0 };
/*                                                                 */
function nearness(D, eye, ppu, reach, q, shot) {
  const s = D.h.sphere,
    d = Math.max(0.03, Math.hypot(s[0] - eye[0], s[1] - eye[1], s[2] - eye[2]) - s[3]),
    foot = d / ppu;
  let lim = 0;
  for (const i of D.srcs) {
    const S1 = ST.srcs[i];
    if (S1.bad) continue;
    lim = Math.max(
      lim,
      S1.range != null ? rangeAt(S1.range, q) / (filmPpu(shot) / (SH.shotError?.(shot) || 1)) : reach * S1.reachK,
    );
  }
  return lim > 0 ? foot / lim : Infinity;
}

const BACK = 0.006,
  NBACK = 256;
export function cast(V, f, vd, compare, vpool, viewL) {
  ST.casts = true;
  if (!ST.ready || ST.failed || cfg.off || !(cfg.castBack > 0) || LOD.cfg.force === 'base' || !f.camera) return null;
  let list = null;
  const cam = f.camera,
    q = qNow(),
    shot = f.shot?.id,
    ppu = LOD.view?.ppu || 540 / cam.tanHalfY,
    reach = reachIn(q, shot, LOD.view);
  for (const c of V.calls) {
    const D = ST.byCast.get(c.b);
    if (!D || c.n !== 1 || !c.b.count) continue;
    let w = 1;
    if (!cfg.force) {
      const n = nearness(D, cam.position, ppu, reach, q, shot);
      if (n > 1) continue;
      w = clamp((1 - n) / 0.3, 0, 1) * Math.min(1, easeIn(LOD.view) * 3);
    }
    let deep = 0;
    for (const i of D.srcs) {
      const S1 = ST.srcs[i];
      if (!S1.bad) deep = Math.max(deep, S1.has ? (S1.deep || 0) * cfg.gain : 0, (S1.smooth ?? 0.6) > 0 ? 0.0006 : 0);
    }
    const back = Math.min(BACK, Math.min(deep * 1.2, cfg.sink === false ? 1 : cfg.sink) * cfg.castBack + 0.0005) * w;
    if (back < 1e-4) continue;
    (list ||= []).push([c.b, c.first, back]);
    c.b = EMPTY;
  }
  if (!list) return null;
  const dev = ST.device;
  if (!ST.cb) {
    ST.cb = dev.createBuffer({
      label: 'lod soft gpu casters',
      size: NBACK * 256,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    ST.owned.push(ST.cb);
    ST.cbuf = new Float32Array(NBACK * 64);
    ST.ci = 0;
    ST.cg = new WeakMap();
  }
  let g = ST.cg.get(vpool.l);
  if (!g)
    ST.cg.set(
      vpool.l,
      (g = dev.createBindGroup({
        layout: viewL,
        entries: [
          { binding: 0, resource: { buffer: ST.cb, size: 80 } },
          { binding: 1, resource: { buffer: vpool.l } },
        ],
      })),
    );
  let dx = vd[3],
    dy = vd[7],
    dz = vd[11],
    l = Math.hypot(dx, dy, dz);
  if (l < 1e-6) {
    const k = compare.startsWith('greater') ? -1 : 1;
    dx = vd[2] * k;
    dy = vd[6] * k;
    dz = vd[10] * k;
    l = Math.hypot(dx, dy, dz) || 1;
  }
  dx /= l;
  dy /= l;
  dz /= l;
  const slots = list.map(([, , back]) => {
    const i = (ST.ci = (ST.ci + 1) % NBACK),
      o = i * 64;
    ST.cbuf.set(vd, o);
    ST.cbuf[o + 16] += dx * back;
    ST.cbuf[o + 17] += dy * back;
    ST.cbuf[o + 18] += dz * back;
    dev.queue.writeBuffer(ST.cb, i * 256, ST.cbuf, o, 20);
    return i * 256;
  });
  return (pass) =>
    list.forEach(([b, first], i) => {
      pass.setBindGroup(1, g, [slots[i]]);
      pass.drawIndexed(b.count, 1, b.first, 0, first);
    });
}
export function draw(pass, V, X) {
  if (!draws.length) return;
  pass.setBindGroup(0, X.g0);
  pass.setBindGroup(2, X.vsG());
  let side = -1;
  for (const d of draws) {
    if (d.side !== side) {
      side = d.side;
      pass.setPipeline(X.pipe(side));
    }
    pass.setBindGroup(1, d.g, [V.slot]);
    pass.drawIndirect(ST.ab, d.off);
    if (d.plain) for (const s of d.plain) pass.draw(s.n, 1, d.first + s.at, 0);
  }
}

function fetchHead() {
  const size = (H.end - H.cnt) * 4,
    rb = ST.rbFree?.pop() || ST.device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const cur = ST.cur,
    enc = ST.device.createCommandEncoder();
  enc.copyBufferToBuffer(ST.wb, H.cnt * 4, rb, 0, size);
  ST.device.queue.submit([enc.finish()]);
  return rb.mapAsync(1).then(() => {
    const u = new Uint32Array(rb.getMappedRange().slice(0)),
      f = new Float32Array(u.buffer);
    rb.unmap();
    (ST.rbFree ||= []).push(rb);
    const at = (k) => k - H.cnt;
    ST.last = {
      visible: u[0],
      wanted: u[1],
      vertices: u[2],
      triangles: u[3],
      patches: [u[5], u[6], u[7]],
      shift: f[at(H.delta)],
      per: {},
      by: {},
    };
    for (const s of ST.srcs)
      if (s) {
        const t = u[at(H.by) + s.id];
        if (t) {
          const k = s.dq || s.name;
          ST.last.by[k] = (ST.last.by[k] || 0) + t;
        }
      }
    for (const D of ST.defs) {
      D.rec.drawn = 0;
      D.rec.level = -1;
    }
    cur.forEach((D, i) => {
      const t = u[at(H.stat) + i * 2],
        v = u[at(H.stat) + i * 2 + 1];
      ST.last.per[D.id] = t;
      if (ST.active) {
        D.rec.drawn = v ? t : 0;
        D.rec.level = v ? 0 : -1;
      }
    });
    if (ST.active) ST.drawn = u[3];
  });
}
function poll() {
  if (ST.polling || ST.frame - (ST.polled || -99) < (cfg.poll || 6)) return;
  ST.polling = true;
  ST.polled = ST.frame;
  Promise.resolve()
    .then(() => new Promise((r) => setTimeout(r, 0)))
    .then(fetchHead)
    .catch(() => {})
    .finally(() => {
      ST.polling = false;
    });
}
async function readNow() {
  if (ST.measured) await ST.measured;
  if (ST.active) await fetchHead();
  return stats();
}
/*                                                        */
export const settled = () => (ST.active && ST.ready ? fetchHead().catch(() => {}) : null);
export const pending = () => ST.compiling;
API.sync = () => settled();
function stats() {
  let all = 0,
    cov = 0;
  const defs = ST.M?.deformers || [];
  for (const h of defs)
    if (h.visible && h.ch) {
      all += h.indexCount / 3;
    }
  let stored = 0;
  for (const r of LOD.halves.soft?.recs || [])
    if (r.h?.visible && !r.dead) for (const u of r.units) if (!u.dqe) stored += u.rec?.drawn || 0;
  for (const h of defs)
    if (h.visible && h.ch?.denseSuit) for (const T of h.ch.denseSuit.tubes) stored += T.rec?.drawn || 0;
  for (const h of defs)
    if (h.visible && h.ch && (h.ch.denseSuit || ST.softSet?.has(h) || ST.defSet?.has(h))) cov += h.indexCount / 3;
  const L = ST.active && ST.last ? ST.last : null;
  return {
    on: !!ST.ready,
    active: ST.active,
    failed: !!ST.failed,
    q: qNow(),
    errorPx: +errAt(qNow()).toFixed(3),
    reachMm: L ? +(ST.reach * 1000).toFixed(3) : 0,
    triangles: L ? L.triangles : 0,
    replaced: L ? ST.cut : 0,
    source: L ? ST.src : 0,
    visible: L ? L.visible : 0,
    trianglesMax: L ? L.wanted : 0,
    vertices: L ? L.vertices : 0,
    patches: L ? L.patches : [0, 0, 0],
    shift: L ? +L.shift.toFixed(3) : 0,
    covered: all ? +(cov / all).toFixed(3) : 0,
    gpuMB: Math.round(ST.bytes / 1048576),
    savedMB: Math.round((ST.saved || 0) / 1048576),
    buildMs: Math.round(ST.ms),
    analyseMs: Math.round(ST.ams || 0),
    pool: pool ? { vertices: pool.v, triangles: pool.t } : null,
    stored,
    trim: +(ST.trim || 1).toFixed(3),
    deformers: ST.defs.length,
    sources: ST.srcs.length - 1,
    per: L ? L.per : {},
    by: L ? L.by : {},
  };
}
export const drawnNow = () => (ST.active && ST.drawn ? ST.drawn - ST.cut : 0);
export function dispose() {
  for (const b of ST.owned || []) b.destroy();
  ST.owned = [];
  ST.ready = false;
  SH.tag(ST, null);
  ST.tagged = false;
}
