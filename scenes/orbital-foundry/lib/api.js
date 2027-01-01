//
import { add, sub, mul, cross, dot, norm, len, qbasis, qrot, QI } from './math.js';
export * from './math.js';

export const FINISH_NAMES = [
  'paint-white',
  'paint-grey',
  'paint-safety',
  'paint-black',
  'mli-cloth',
  'mli-gold',
  'mli-silver',
  'anodised',
  'anodised-gold',
  'brushed',
  'steel',
  'furnace-alloy',
  'slag',
  'carbon',
  'radiator',
  'solar',
];
//
export const FINISH_MEAN = [
  [0.72, 0.71, 0.68, 0.5, 0],
  [0.3, 0.31, 0.32, 0.5, 0],
  [0.62, 0.36, 0.06, 0.5, 0],
  [0.05, 0.05, 0.055, 0.7, 0],
  [0.7, 0.68, 0.62, 0.85, 0],
  [0.9, 0.62, 0.25, 0.3, 1],
  [0.85, 0.86, 0.88, 0.3, 1],
  [0.75, 0.76, 0.78, 0.35, 1],
  [0.9, 0.68, 0.35, 0.35, 1],
  [0.66, 0.66, 0.67, 0.38, 1],
  [0.32, 0.31, 0.3, 0.55, 0.6],
  [0.5, 0.46, 0.42, 0.4, 1],
  [0.08, 0.07, 0.065, 0.85, 0],
  [0.05, 0.05, 0.055, 0.35, 0],
  [0.78, 0.78, 0.78, 0.6, 0],
  [0.04, 0.05, 0.1, 0.15, 0],
];
export const ROLES = { window: 1, lamp: 2, glass: 3, melt: 4, weld: 5 };
export const finishIndex = (f) => (typeof f === 'number' ? f : Math.max(0, FINISH_NAMES.indexOf(f)));

export const m4id = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export function m4(p = [0, 0, 0], q = QI, s = 1, o = new Float32Array(16)) {
  const [x, y, z, w] = q,
    sx = s.length ? s[0] : s,
    sy = s.length ? s[1] : s,
    sz = s.length ? s[2] : s;
  o[0] = (1 - 2 * (y * y + z * z)) * sx;
  o[1] = 2 * (x * y + z * w) * sx;
  o[2] = 2 * (x * z - y * w) * sx;
  o[3] = 0;
  o[4] = 2 * (x * y - z * w) * sy;
  o[5] = (1 - 2 * (x * x + z * z)) * sy;
  o[6] = 2 * (y * z + x * w) * sy;
  o[7] = 0;
  o[8] = 2 * (x * z + y * w) * sz;
  o[9] = 2 * (y * z - x * w) * sz;
  o[10] = (1 - 2 * (x * x + y * y)) * sz;
  o[11] = 0;
  o[12] = p[0];
  o[13] = p[1];
  o[14] = p[2];
  o[15] = 1;
  return o;
}
export function m4mul(a, b, o = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4],
      b1 = b[c * 4 + 1],
      b2 = b[c * 4 + 2],
      b3 = b[c * 4 + 3];
    for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
  }
  return o;
}
export function m4inv(m) {
  const a = [m[0], m[1], m[2]],
    b = [m[4], m[5], m[6]],
    c = [m[8], m[9], m[10]],
    t = [m[12], m[13], m[14]];
  const id = 1 / (dot(a, cross(b, c)) || 1),
    r0 = mul(cross(b, c), id),
    r1 = mul(cross(c, a), id),
    r2 = mul(cross(a, b), id);
  return new Float32Array([
    r0[0],
    r1[0],
    r2[0],
    0,
    r0[1],
    r1[1],
    r2[1],
    0,
    r0[2],
    r1[2],
    r2[2],
    0,
    -dot(r0, t),
    -dot(r1, t),
    -dot(r2, t),
    1,
  ]);
}
export const m4p = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
export const m4d = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
];
export function m4split(m) {
  const a = [m[0], m[1], m[2]],
    b = [m[4], m[5], m[6]],
    c = [m[8], m[9], m[10]];
  return { position: [m[12], m[13], m[14]], quat: qbasis(norm(a), norm(b), norm(c)), scale: [len(a), len(b), len(c)] };
}
export function eulerQuat(r = [0, 0, 0]) {
  //
  const h = r.map((v) => ((v || 0) * Math.PI) / 360),
    [cx, cy, cz] = h.map(Math.cos),
    [sx, sy, sz] = h.map(Math.sin);
  return [
    sx * cy * cz - cx * sy * sz,
    cx * sy * cz + sx * cy * sz,
    cx * cy * sz - sx * sy * cz,
    cx * cy * cz + sx * sy * sz,
  ];
}
//
export function kelvinRadiance(K) {
  if (!(K > 800)) return [0, 0, 0];
  const x = Math.min(3, (K - 800) / 1000),
    i = 2.5 * x * x * x + 0.02 * x,
    h = Math.min(1, Math.max(0, (K - 1000) / 1200));
  return [i, i * (0.18 + 0.4 * h), i * (0.02 + 0.16 * h * h)];
}
export async function loadBin(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('cannot load ' + url);
  const b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b)
    return await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return b.buffer;
}
//
export function normalizeModel(m) {
  const M = m.mesh,
    n = M.positions.length / 3;
  M.positions = M.positions instanceof Float32Array ? M.positions.slice() : Float32Array.from(M.positions);
  M.indices = M.indices instanceof Uint32Array ? M.indices.slice() : Uint32Array.from(M.indices);
  if (!M.normals) {
    const N = (M.normals = new Float32Array(n * 3)),
      P = M.positions;
    for (let i = 0; i < M.indices.length; i += 3) {
      const a = M.indices[i] * 3,
        b = M.indices[i + 1] * 3,
        c = M.indices[i + 2] * 3;
      const f = cross(
        [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]],
        [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]],
      );
      for (const q of [a, b, c]) {
        N[q] += f[0];
        N[q + 1] += f[1];
        N[q + 2] += f[2];
      }
    }
    for (let i = 0; i < n * 3; i += 3) {
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    }
  }
  const noUv = !M.uvs;
  M.uvs ||= new Float32Array(n * 2);
  M.edges ||= new Float32Array(n).fill(100);
  M.ao ||= new Float32Array(n).fill(1);
  M.partIds ||= new Uint32Array(n);
  if (!m.bounds) {
    const lo = [1e30, 1e30, 1e30],
      hi = [-1e30, -1e30, -1e30];
    for (let i = 0; i < n * 3; i++) {
      const k = i % 3,
        v = M.positions[i];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
    m.bounds = { min: lo, max: hi };
  }
  m.parts ||= [
    {
      id: 0,
      name: 'body',
      group: 'root',
      finish: m.finish || 'paint-grey',
      tint: m.tint,
      emit: m.emit,
      role: m.role,
      start: 0,
      count: M.indices.length,
      ...(m.part || {}),
    },
  ];
  m.parts.forEach((p, i) => {
    p.id ??= i;
    p.group ||= 'root';
    p.finishId ??= finishIndex(p.finish ?? 1);
    p.finish ||= FINISH_NAMES[p.finishId];
    p.tint ||= [1, 1, 1];
    p.emit ||= [0, 0, 0];
    p.age ??= 0.4;
    p.contact ??= 0;
    p.seed ??= (i * 0.618034) % 1;
    p.flags = (p.flags || 0) | (noUv ? 1 : 0);
    p.extent ||= [0, 0];
    if (typeof p.emit === 'number') p.emit = [p.emit, p.emit, p.emit];
  });
  for (const k of ['joints', 'sockets', 'zones', 'lights', 'bodies', 'views']) m[k] ||= [];
  m.meta ||= {};
  m.triangles ??= M.indices.length / 3;
  m.lod ??= 0;
  return m;
}
