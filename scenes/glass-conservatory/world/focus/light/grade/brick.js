import { L, CORRIDOR } from '../../../plan/ground.js';
import { readProbes, lut } from './mass.js';

export const FLOOR_Z = (CORRIDOR?.shopZ ?? -20) - 0.17;

export const SURF = [
  {
    name: 'side',
    ax: 0,
    nu: 8,
    nv: 4,
    k: 0.052,
    spread: 0.9,
    at: (u, v) => [L.wx0, 0.5 + v * 4.5, -17.5 + u * (L.wz0 + 17.5)],
  },
  {
    name: 'end',
    ax: 2,
    nu: 4,
    nv: 4,
    k: 0.055,
    spread: 0.6,
    at: (u, v) => [L.wx0 + u * (L.wx1 - L.wx0), 0.5 + v * 4.5, L.wz0],
  },
  {
    name: 'floor',
    ax: 1,
    nu: 4,
    nv: 8,
    k: 0.07,
    spread: 0.65,
    at: (u, v) => [-4.5 + u * 4, 0, FLOOR_Z + v * (L.wz0 - FLOOR_Z)],
  },
];
export const CELLS = SURF.reduce((s, q) => s + q.nu * q.nv, 0);

const f = (v) => (+v).toFixed(4);
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const knee = (y, k, a) => (y <= k || a <= 0 ? y : k + (y - k) / (1 + ((y - k) * a) / k));

export function brickWGSL(first) {
  let o = 0;
  const off = SURF.map((s) => {
    const a = o;
    o += s.nu * s.nv;
    return a;
  });
  const grid = (i, u, v) => `heirCell(${off[i]}, ${SURF[i].nu}, ${SURF[i].nv}, vec2f(${u}, ${v}))`;
  return /* wgsl */ `
fn heirGain(i: i32) -> f32 { return G[${first} + i / 4][i % 4]; }
fn heirCell(o: i32, nu: i32, nv: i32, uv: vec2f) -> f32 {
  let q = clamp(uv * vec2f(f32(nu), f32(nv)) - 0.5, vec2f(0.0), vec2f(f32(nu - 1), f32(nv - 1)));
  let a = min(vec2i(q), vec2i(nu - 2, nv - 2)); let t = q - vec2f(a); let i = o + a.y * nu + a.x;
  return mix(mix(heirGain(i), heirGain(i + 1), t.x), mix(heirGain(i + nu), heirGain(i + nu + 1), t.x), t.y);
}
fn heirBrick(wp: vec3f, al: vec3f) -> vec2f {
  if (wp.z > -17.0 || wp.z < ${f(L.wz0 - 0.2)} || wp.x < ${f(L.wx0 - 0.3)} || wp.x > ${f(L.wx1)}) { return vec2f(0.0, 1.0); }
  let v = (wp.y - 0.5) / 4.5;
  if (wp.y < 0.12) { let w = (1.0 - smoothstep(0.07, 0.12, abs(wp.y))) * (1.0 - smoothstep(${f(FLOOR_Z - 0.1)}, ${f(FLOOR_Z + 0.1)}, wp.z));
    if (w <= 0.0) { return vec2f(0.0, 1.0); }
    return vec2f(w, ${grid(2, '(wp.x + 4.5) / 4.0', `(wp.z - ${f(FLOOR_Z)}) / ${f(L.wz0 - FLOOR_Z)}`)});
  }
  let up = smoothstep(0.12, 0.3, wp.y) * (1.0 - smoothstep(${f(L.wTop)}, ${f(L.wTop + 0.3)}, wp.y));
  let end = 1.0 - smoothstep(${f(L.wz0 + 0.08)}, ${f(L.wz0 + 0.14)}, wp.z);
  if (end > 0.0) { return vec2f(end * up * smoothstep(1.15, 1.4, al.r / max(al.g, 1e-4)), ${grid(1, `(wp.x - ${f(L.wx0)}) / ${f(L.wx1 - L.wx0)}`, 'v')}); }
  let side = (1.0 - smoothstep(${f(L.wx0 + 0.3)}, ${f(L.wx0 + 0.4)}, wp.x)) * (1.0 - smoothstep(-18.0, -17.0, wp.z)) * up;
  if (side <= 0.0) { return vec2f(0.0, 1.0); }
  return vec2f(side, ${grid(0, `(wp.z + 17.5) / ${f(L.wz0 + 17.5)}`, 'v')});
}
`;
}

export async function brickGains(r, l, tex = r.probeTex) {
  const info = r.probeInfo,
    out = new Float32Array(CELLS).fill(1);
  if (!info || !(l.fillEase > 0)) return out;
  const P = await readProbes(r, tex),
    T = lut(),
    [nx, ny, nz] = info.dims,
    inv = info.invSize[0],
    gi = r.env.giStrength ?? 1;
  const Y = (x, y, z, s) => {
    const c = ((z * ny * 2 + y + (s >= 3 ? ny : 0)) * nx * 3 + x + (s % 3) * nx) * 4;
    return 0.2126 * T[P[c]] + 0.7152 * T[P[c + 1]] + 0.0722 * T[P[c + 2]];
  };
  const amb = (p, ax) => {
    const g = p.map((v, i) =>
        Math.min([nx, ny, nz][i] - 1.001, Math.max(0, (v - info.min[i]) * inv + (i === ax ? 0.5 : 0))),
      ),
      b = g.map(Math.floor),
      t = g.map((v, i) => v - b[i]);
    let s = 0;
    for (let k = 0; k < 8; k++) {
      const d = [k & 1, (k >> 1) & 1, k >> 2],
        w = d.reduce((m, e, i) => m * (e ? t[i] : 1 - t[i]), 1),
        q = b.map((v, i) => v + d[i]);
      s += w * Math.max(0, Y(...q, 0) + Y(...q, ax + 1));
    }
    return s * gi;
  };
  const fill = (y, al) => {
    const rel = Math.log2(Math.max(y / Math.max(al, 0.03), 1e-3) / l.pivot),
      s = rel * (l.slope - 1),
      m = Math.max(Math.log2(s > 0 ? (l.limUp ?? l.lim) : l.lim), 1e-3);
    const k = 2 ** (m * Math.tanh(Math.min(8, Math.max(-8, s / m))) * (s > 0 ? l.upHard : 1)),
      fg = l.fill[1] + (1 - l.fill[1]) * l.spareHard * ss(0, 1.5, rel);
    return y * fg * k;
  };
  let o = 0;
  for (const S of SURF) {
    const k = l.brickK?.[S.name] ?? S.k,
      raw = new Float32Array(S.nu * S.nv);
    for (let j = 0; j < S.nv; j++)
      for (let i = 0; i < S.nu; i++) {
        let a = 0;
        for (let q = 0; q < 4; q++)
          a += amb(S.at((i + 0.25 + 0.5 * (q & 1)) / S.nu, (j + 0.25 + 0.5 * (q >> 1)) / S.nv), S.ax) / 4;
        raw[j * S.nu + i] = a;
      }
    for (let j = 0; j < S.nv; j++)
      for (let i = 0; i < S.nu; i++) {
        let a = 0,
          w = 0;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const x = i + di,
              y = j + dj;
            if (x < 0 || y < 0 || x >= S.nu || y >= S.nv) continue;
            const g = (di ? 0.5 : 1) * (dj ? 0.5 : 1);
            a += g * raw[y * S.nu + x];
            w += g;
          }
        let s0 = 0,
          s1 = 0;
        for (let q = -4; q <= 4; q++) {
          const z = q / 2,
            g = Math.exp((-z * z) / 2),
            y = (a / w) * k * 2 ** (z * S.spread - S.spread * S.spread * 0.3466),
            n = fill(y, 0.06);
          s0 += g * n;
          s1 += g * knee(n, l.fillKnee, l.fillEase);
        }
        out[o++] = Math.min(1, Math.max(0.3, s1 / Math.max(s0, 1e-6)));
      }
  }
  return out;
}
