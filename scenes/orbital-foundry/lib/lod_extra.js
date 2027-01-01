//
//
import { cavity, normalsOf } from './lod_densify.js';

const G = globalThis;
const R = () => G[Symbol.for('of.lod')];
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
/*                                                                         */
export const setting = (k) => R()?.cfg?.[k] ?? G.__dense?.cfg?.[k] ?? G.__cfg?.lod?.[k];

//
export const CLOSE = 3; //
const num = (v, d) => (v === true ? CLOSE : v === false ? 1 : +v > 0 ? Math.min(8, Math.max(0.25, +v)) : d);
const perShot = (v, shot) => (isObj(v) ? (v[shot] ?? v['*'] ?? v.all) : v);

/* 
                                                                          
                                                                                                            
                                                                                                               
                                              
 */
export function zoomOf(src, team, shot) {
  const own = perShot(src?.zoom, shot);
  if (own != null) {
    const z = num(own, 1);
    return { keep: z, gen: z };
  }
  const g = perShot(setting('zoom'), shot);
  if (g != null) {
    const z = num(g, 1);
    return { keep: z, gen: z };
  }
  if (setting('zoom') != null) return { keep: 1, gen: 1 };
  return { keep: (team || src?.team || 'owner') === 'owner' && !/^wide/.test(String(shot ?? '')) ? CLOSE : 1, gen: 1 };
}
/*                                                */
export function zoomOver(src, team, views) {
  let keep = 0,
    gen = 0;
  const seen = new Set();
  for (const v of views || []) {
    const s = typeof v === 'string' ? v : v?.shot;
    if (seen.has(s)) continue;
    seen.add(s);
    const z = zoomOf(src, team, s);
    keep = Math.max(keep, z.keep);
    gen = Math.max(gen, z.gen);
  }
  return keep ? { keep, gen } : zoomOf(src, team, undefined);
}
/*                                                                                  */
export function shotError(shot) {
  const e = setting('shotError');
  const v = isObj(e) ? +e[shot] : 0;
  return v > 0 ? v : 1;
}

//
const NAMES = {
  ao: 'ao',
  cavity: 'ao',
  edges: 'edges',
  edge: 'edges',
  uvs: 'uvs',
  uv: 'uvs',
  normals: 'normals',
  normal: 'normals',
  mask: 'mask',
};
/* 
                                                                                           
                                                                           
                                                
 */
export function preserveOf(src = {}, team) {
  let p = src.preserve ?? setting('preserve');
  const d = src.displace;
  if (p == null) {
    if ((team || src.team || 'owner') === 'owner' || src.bake || (d && (d.ao != null || d.cavity != null))) p = true;
    else return null;
  }
  if (p === false || p === 0) return null;
  const out = {};
  if (p === true || typeof p === 'number') {
    const k = p === true ? 1 : +p;
    if (!(k > 0)) return null;
    out.ao = k;
    out.mask = k;
  } else if (Array.isArray(p)) {
    for (const k of p) if (NAMES[k]) out[NAMES[k]] = 1;
  } else if (isObj(p))
    for (const k in p) {
      const v = p[k] === true ? 1 : +p[k];
      if (NAMES[k] && v > 0) out[NAMES[k]] = v;
    }
  for (const f of [].concat(src.flat || [])) delete out[NAMES[f]];
  return Object.keys(out).length ? out : null;
}

function meanEdge(P, I) {
  let s = 0,
    c = 0;
  const st = 3 * Math.max(1, Math.floor(I.length / 3 / 3000));
  for (let t = 0; t + 2 < I.length; t += st) {
    const a = I[t] * 3,
      b = I[t + 1] * 3;
    s += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
    c++;
  }
  return c ? s / c : 0;
}
/*                                                                                            */
export const attrScale = (m) => Math.min(0.01, Math.max(0.001, meanEdge(m.positions, m.indices)));

/*                                                                                                              */
export function attrChannels(m, w) {
  if (!w || !m?.positions) return null;
  const n = m.positions.length / 3,
    S = attrScale(m),
    C = [];
  const add = (A, st, k, scale, lim) => {
    if (!A || A.length < n * st) return;
    let lo = Infinity,
      hi = -Infinity;
    const step = Math.max(1, Math.floor(m.indices.length / 20000));
    for (let i = 0; i < m.indices.length; i += step) {
      let v = A[m.indices[i] * st + k];
      if (lim) v = lim(v);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (hi - lo > 1e-4) C.push({ A, st, k, scale, lim });
  };
  if (w.ao) add(m.ao, 1, 0, S * w.ao);
  if (w.mask && m.mask !== m.edges) add(m.mask, 1, 0, S * w.mask);
  if (w.edges) add(m.edges, 1, 0, S * w.edges, (v) => (v > 50 ? 1 : Math.min(1, Math.max(0, v))));
  if (w.normals) for (let k = 0; k < 3; k++) add(m.normals, 3, k, S * 0.5 * w.normals);
  if (w.uvs && m.uvs) {
    //
    const P = m.positions,
      U = m.uvs,
      I = m.indices;
    let a = 0,
      b = 0;
    const st = 3 * Math.max(1, Math.floor(I.length / 3 / 2000));
    for (let t = 0; t + 2 < I.length; t += st) {
      const i = I[t],
        j = I[t + 1];
      a += Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]);
      b += Math.hypot(U[i * 2] - U[j * 2], U[i * 2 + 1] - U[j * 2 + 1]);
    }
    if (b > 0) for (let k = 0; k < 2; k++) add(U, 2, k, (a / b) * 0.25 * w.uvs);
  }
  if (!C.length) return null;
  const data = new Float32Array(n * C.length);
  C.forEach((c, q) => {
    for (let i = 0; i < n; i++) {
      let v = c.A[i * c.st + c.k];
      if (c.lim) v = c.lim(v);
      data[i * C.length + q] = (v || 0) * c.scale;
    }
  });
  return { n: C.length, data };
}

//
/*                                                                              */
export const belowOf = (src) => {
  const b = src?.below;
  return !b ? 0 : b === true ? 0.25 : +b > 0 ? Math.min(1, Math.max(0.02, +b)) : 0;
};
/*                                                               */
export function ratiosTo(n0, floor, max = 10) {
  const out = [];
  for (let r = 0.5; out.length < max; r /= 2) {
    if (n0 * r < 12) break;
    if (n0 * r < floor * 0.8) {
      const last = out.length ? out[out.length - 1] : 1;
      if (floor / n0 < last * 0.75) out.push(floor / n0);
      break;
    }
    out.push(r);
  }
  return out;
}

//
/* 
                                                                                                          
                                                                                                  
                                                      
 */
export function pinOf(spec) {
  if (!spec) return null;
  if (typeof spec === 'function')
    return (x, y, z, at) => {
      const v = +spec(x, y, z, at);
      return v > 0 ? Math.min(1, v) : 0;
    };
  let L = isObj(spec) ? spec.shapes || spec.list || [...(spec.spheres || []), ...(spec.capsules || [])] : spec,
    fade = isObj(spec) ? spec.fade : undefined;
  if (!Array.isArray(L) || !L.length) return null;
  if (typeof L[0] === 'number') L = [L];
  const S = L.filter((q) => q && q.length >= 4).map((q) =>
    q.length >= 7 ? [...q.slice(0, 7)] : [q[0], q[1], q[2], q[0], q[1], q[2], q[3]],
  );
  if (!S.length) return null;
  return (x, y, z) => {
    let best = 0;
    for (const s of S) {
      const ax = s[3] - s[0],
        ay = s[4] - s[1],
        az = s[5] - s[2],
        l2 = ax * ax + ay * ay + az * az;
      let t = l2 > 0 ? ((x - s[0]) * ax + (y - s[1]) * ay + (z - s[2]) * az) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - s[0] - ax * t, y - s[1] - ay * t, z - s[2] - az * t) - s[6],
        f = fade ?? s[6] * 0.5;
      if (d <= 0) return 1;
      if (d < f) {
        const u = 1 - d / f,
          w = u * u * (3 - 2 * u);
        if (w > best) best = w;
      }
    }
    return best;
  };
}
/*                                                                    */
export function pinWeights(m, spec) {
  const f = pinOf(spec);
  if (!f || !m?.positions) return null;
  const P = m.rest || m.positions,
    n = P.length / 3,
    W = new Float32Array(n),
    at = { u: 0, v: 0, vertex: 0, edge: 0 };
  let any = false;
  for (let i = 0; i < n; i++) {
    at.vertex = i;
    if (m.uvs) {
      at.u = m.uvs[i * 2];
      at.v = m.uvs[i * 2 + 1];
    }
    const w = f(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], at);
    W[i] = w;
    if (w > 0) any = true;
  }
  return any ? W : null;
}

//
/*                                   */
export function bakeOf(b) {
  if (!b) return null;
  const o = b === true ? {} : typeof b === 'number' ? { strength: b } : isObj(b) ? b : null;
  if (!o) return null;
  return {
    radius: o.radius,
    strength: o.strength ?? 1,
    shadow: o.shadow ?? 0.5,
    floor: o.floor ?? 0.3,
    sun: o.sun ?? true,
    reach: o.reach,
  };
}
//
function sunBake(P, N, I, sun, texel, reach) {
  const nv = P.length / 3,
    out = new Float32Array(nv).fill(1);
  const l = Math.hypot(sun[0], sun[1], sun[2]);
  if (!(l > 0) || !I.length) return out;
  const L = [sun[0] / l, sun[1] / l, sun[2] / l];
  let A = Math.abs(L[1]) < 0.99 ? [L[2], 0, -L[0]] : [0, -L[2], L[1]];
  const al = Math.hypot(A[0], A[1], A[2]);
  A = A.map((v) => v / al);
  const B = [L[1] * A[2] - L[2] * A[1], L[2] * A[0] - L[0] * A[2], L[0] * A[1] - L[1] * A[0]];
  const S = new Float32Array(nv * 3);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (let i = 0; i < nv * 3; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    S[i] = x * A[0] + y * A[1] + z * A[2];
    S[i + 1] = x * B[0] + y * B[1] + z * B[2];
    S[i + 2] = x * L[0] + y * L[1] + z * L[2];
  }
  for (let t = 0; t < I.length; t++) {
    const i = I[t] * 3;
    if (S[i] < x0) x0 = S[i];
    if (S[i] > x1) x1 = S[i];
    if (S[i + 1] < y0) y0 = S[i + 1];
    if (S[i + 1] > y1) y1 = S[i + 1];
  }
  if (!(x1 >= x0)) return out;
  const ts = Math.max(texel, Math.max(x1 - x0, y1 - y0) / 1536),
    W = Math.ceil((x1 - x0) / ts) + 5,
    H = Math.ceil((y1 - y0) / ts) + 5;
  const Z = new Float32Array(W * H).fill(-Infinity);
  for (let i = 0; i < nv * 3; i += 3) {
    S[i] = (S[i] - x0) / ts + 2;
    S[i + 1] = (S[i + 1] - y0) / ts + 2;
  }
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ax = S[a],
      ay = S[a + 1],
      az = S[a + 2],
      ux = S[b] - ax,
      uy = S[b + 1] - ay,
      uz = S[b + 2] - az,
      vx = S[c] - ax,
      vy = S[c + 1] - ay,
      vz = S[c + 2] - az;
    let o = (ay | 0) * W + (ax | 0);
    if (az > Z[o]) Z[o] = az;
    const i0 = Math.ceil(ax + Math.min(0, ux, vx) - 0.5),
      i1 = Math.floor(ax + Math.max(0, ux, vx) - 0.5),
      j0 = Math.ceil(ay + Math.min(0, uy, vy) - 0.5),
      j1 = Math.floor(ay + Math.max(0, uy, vy) - 0.5);
    if (i1 < i0 || j1 < j0) continue;
    const det = ux * vy - vx * uy;
    if (Math.abs(det) < 1e-9) continue;
    const inv = 1 / det;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = i + 0.5 - ax,
          py = j + 0.5 - ay,
          u = (px * vy - vx * py) * inv,
          v = (ux * py - px * uy) * inv;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = az + uz * u + vz * v;
        o = j * W + i;
        if (z > Z[o]) Z[o] = z;
      }
  }
  const done = new Uint8Array(nv);
  for (let t = 0; t < I.length; t++) {
    const v = I[t];
    if (done[v]) continue;
    done[v] = 1;
    const i = v * 3;
    const nx = N[i],
      ny = N[i + 1],
      nz = N[i + 2],
      nl = nx * L[0] + ny * L[1] + nz * L[2];
    const sx = S[i] + (nx * A[0] + ny * A[1] + nz * A[2]),
      sy = S[i + 1] + (nx * B[0] + ny * B[1] + nz * B[2]),
      sz = S[i + 2] + nl * ts;
    const bs = ts * (1.5 + Math.min(8, (1.3 * Math.sqrt(Math.max(0, 1 - nl * nl))) / Math.max(Math.abs(nl), 0.1)));
    let lit = 0;
    for (let k = 0; k < 4; k++) {
      const ii = Math.min(W - 1, Math.max(0, (sx + (k & 1 ? 0.6 : -0.6)) | 0)),
        jj = Math.min(H - 1, Math.max(0, (sy + (k & 2 ? 0.6 : -0.6)) | 0));
      const d = Z[jj * W + ii] - sz - bs;
      //
      lit += d <= 0 ? 1 : d >= reach ? 1 : d > reach * 0.6 ? (d - reach * 0.6) / (reach * 0.4) : 0;
    }
    out[v] = lit / 4;
  }
  return out;
}
/* 
                                                            
                                                                                                    
                                                                                                                 
 */
export function bakeLight(m, o = {}) {
  const q = bakeOf(o === true || typeof o === 'number' ? o : { ...o }) || bakeOf(true),
    P = m.positions,
    n = P.length / 3;
  const I = m.indices || Uint32Array.from({ length: n }, (_, i) => i);
  const N = m.normals && m.normals.length === n * 3 ? m.normals : normalsOf(P, I, n, null, 0).per;
  const e = meanEdge(P, I) || 0.005;
  let radius = q.radius;
  if (!(radius > 0)) {
    //
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (let t = 0, st = Math.max(1, (I.length / 5000) | 0); t < I.length; t += st) {
      const i = I[t] * 3,
        x = P[i],
        y = P[i + 1],
        z = P[i + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    radius = Math.min(e * 12, Math.max(e * 4, (Math.max(x1 - x0, y1 - y0, z1 - z0) || e * 100) * 0.05));
  }
  const ao = cavity(
    { positions: P, normals: N, indices: I, edge: m.localEdge || [e] },
    { radius, strength: q.strength, floor: q.floor },
  );
  const sun =
    q.sun && q.sun.length >= 3 ? q.sun : q.sun && typeof q.sun.x === 'number' ? [q.sun.x, q.sun.y, q.sun.z] : null;
  const shadow = sun
    ? sunBake(P, N, I, sun, Math.max(e * 0.3, radius / 40), q.reach > 0 ? q.reach : radius * 3)
    : new Float32Array(n).fill(1);
  const k = Math.min(1, Math.max(0, +q.shadow || 0)),
    shade = new Float32Array(n);
  for (let i = 0; i < n; i++) shade[i] = Math.max(q.floor, ao[i] * (1 - k * (1 - shadow[i])));
  return { ao, shadow, shade };
}

//
/*                                                         */
export function keepOpts(m, src = {}, team) {
  const out = {};
  const A = attrChannels(m, preserveOf(src, team || src.team));
  if (A) {
    out.attrs = A;
    out.attrError = 0.2;
  }
  const W = m.pinned || pinWeights(m, src.pin ?? src.displace?.pin);
  if (W) {
    const L = new Uint8Array(W.length);
    let any = false;
    for (let i = 0; i < W.length; i++)
      if (W[i] > 0.5) {
        L[i] = 1;
        any = true;
      }
    if (any) out.lock = L;
  }
  return out;
}
const ids = new WeakMap();
let nid = 0;
const keyOf = (v) =>
  v == null
    ? ''
    : typeof v === 'function'
      ? 'f' + (ids.get(v) || (ids.set(v, ++nid), nid))
      : JSON.stringify(v, (k, x) =>
          typeof x === 'function'
            ? keyOf(x)
            : ArrayBuffer.isView(x)
              ? Array.from(x.subarray ? x.subarray(0, 64) : x)
              : x,
        );
/*                                                          */
export function optKey(src = {}) {
  const d = src.displace || {};
  const L = [src.preserve, src.below, src.pin, src.hold, src.zoom, src.bake, d.pin, d.ao, d.cavity, d.bake];
  return L.some((v) => v != null) ? L.map(keyOf).join(';') : '';
}
