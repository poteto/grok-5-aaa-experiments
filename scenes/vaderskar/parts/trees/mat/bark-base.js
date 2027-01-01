import { hash, mix, sat, ss, clamp } from '../gen/util.js';
export const BARKS = ['pine_low', 'pine_high', 'spruce', 'birch', 'birch_low', 'rowan', 'alder', 'dead'];

function tn(x, y, px, py, s) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  const H = (p, q) => hash(((p % px) + px) % px, ((q % py) + py) % py, s);
  return mix(mix(H(i, j), H(i + 1, j), a), mix(H(i, j + 1), H(i + 1, j + 1), a), b);
}
function tf(u, v, px, py, s, o = 4) {
  let t = 0,
    w = 0.5,
    n = 0;
  for (let k = 0; k < o; k++) {
    t += w * tn(u * px, v * py, px, py, s + k);
    n += w;
    w *= 0.5;
    px *= 2;
    py *= 2;
  }
  return t / n;
}

function vor(u, v, px, py, s, out) {
  const x = u * px,
    y = v * py,
    i = Math.floor(x),
    j = Math.floor(y);
  let d1 = 9,
    d2 = 9,
    id = 0;
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const ci = i + a,
        cj = j + b,
        wi = ((ci % px) + px) % px,
        wj = ((cj % py) + py) % py;
      const dx = ci + 0.15 + 0.7 * hash(wi, wj, s) - x,
        dy = cj + 0.15 + 0.7 * hash(wi, wj, s + 1) - y,
        d = Math.sqrt(dx * dx + dy * dy);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = hash(wi, wj, s + 2);
      } else if (d < d2) d2 = d;
    }
  out[0] = d2 - d1;
  out[1] = id;
  return out;
}
const P = {
  pine_low: {
    c: [9, 5],
    a: [0.2, 0.13, 0.09],
    b: [0.3, 0.17, 0.1],
    f: [0.05, 0.035, 0.03],
    gap: 0.28,
    depth: 1,
    m: [0.8, 1.6],
    r: 0.9,
  },
  pine_high: {
    c: [14, 16],
    a: [0.42, 0.17, 0.07],
    b: [0.5, 0.25, 0.12],
    f: [0.22, 0.09, 0.04],
    gap: 0.12,
    depth: 0.35,
    m: [0.6, 1.2],
    r: 0.7,
  },
  spruce: {
    c: [16, 22],
    a: [0.13, 0.1, 0.085],
    b: [0.19, 0.15, 0.13],
    f: [0.06, 0.045, 0.04],
    gap: 0.15,
    depth: 0.5,
    m: [0.6, 1.2],
    r: 0.85,
  },
  birch: {
    c: [4, 30],
    a: [0.62, 0.6, 0.56],
    b: [0.5, 0.47, 0.43],
    f: [0.04, 0.035, 0.03],
    gap: 0,
    depth: 0.2,
    m: [0.6, 1.2],
    r: 0.6,
    lent: 1,
  },
  birch_low: {
    c: [8, 6],
    a: [0.1, 0.095, 0.09],
    b: [0.35, 0.34, 0.32],
    f: [0.03, 0.03, 0.03],
    gap: 0.35,
    depth: 1,
    m: [0.6, 1.2],
    r: 0.9,
  },
  rowan: {
    c: [6, 24],
    a: [0.17, 0.155, 0.14],
    b: [0.22, 0.2, 0.18],
    f: [0.1, 0.09, 0.08],
    gap: 0.05,
    depth: 0.15,
    m: [0.5, 1.0],
    r: 0.55,
    lent: 0.4,
  },
  alder: {
    c: [12, 12],
    a: [0.09, 0.08, 0.07],
    b: [0.13, 0.12, 0.105],
    f: [0.035, 0.03, 0.028],
    gap: 0.22,
    depth: 0.7,
    m: [0.6, 1.2],
    r: 0.9,
  },
  dead: {
    c: [20, 3],
    a: [0.24, 0.22, 0.2],
    b: [0.32, 0.3, 0.27],
    f: [0.08, 0.07, 0.065],
    gap: 0.15,
    depth: 0.6,
    m: [0.6, 1.2],
    r: 0.85,
  },
};
const srgb = (x) => Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055));
export function barkTile(name, S = 256) {
  const p = P[name] || P.spruce,
    H = new Float32Array(S * S),
    C = new Float32Array(S * S * 3),
    o = [0, 0],
    seed = name.length * 13 + name.charCodeAt(1);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S,
        v = y / S,
        i = y * S + x;
      const wu = u + 0.04 * (tf(u, v, 4, 4, seed) - 0.5),
        wv = v + 0.04 * (tf(u, v, 4, 4, seed + 9) - 0.5);
      vor(wu, wv, p.c[0], p.c[1], seed, o);
      const fine = tf(u, v, 32, 16, seed + 3, 3),
        broad = tf(u, v, 3, 3, seed + 5, 3);
      let plate = p.gap ? ss(0.02, p.gap, o[0] + (fine - 0.5) * 0.15) : 1;
      let h = plate * (0.6 + 0.4 * o[1]) * 0.8 + fine * 0.2;
      let t = sat(o[1] * 0.6 + broad * 0.6 - 0.1);
      let col = [0, 1, 2].map((k) => mix(p.f[k], mix(p.a[k], p.b[k], t), plate) * (0.8 + 0.4 * fine));
      if (p.lent) {
        const l = tn(u * 12, v * 90, 12, 90, seed + 20),
          l2 = tn(u * 5, v * 40, 5, 40, seed + 21);
        const m =
          ss(0.72, 0.8, l) * p.lent +
          (p.lent > 0.5 ? ss(0.62, 0.7, tf(u, v, 3, 6, seed + 30)) * 0.9 : 0) +
          ss(0.8, 0.85, l2) * 0.5 * p.lent;
        col = col.map((c, k) => mix(c, p.f[k], sat(m)));
        h = 0.6 - 0.4 * sat(m) + fine * 0.1;
      }
      H[i] = h;
      C.set(col, i * 3);
    }
  const albedo = new Uint8Array(S * S * 4),
    normal = new Uint8Array(S * S * 4),
    mean = [0, 0, 0];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x,
        g = (a, b) => H[((y + b + S) % S) * S + ((x + a + S) % S)];
      const k = (6 * p.depth * S) / 256,
        dx = (g(1, 0) - g(-1, 0)) * k,
        dy = (g(0, 1) - g(0, -1)) * k,
        l = Math.hypot(dx, dy, 1);
      for (let c = 0; c < 3; c++) {
        albedo[i * 4 + c] = srgb(sat(C[i * 3 + c]));
        mean[c] += C[i * 3 + c] / (S * S);
      }
      albedo[i * 4 + 3] = 255 * mix(1, 0.35 + 0.65 * H[i], p.depth);
      normal[i * 4] = 127.5 - (127 * dx) / l;
      normal[i * 4 + 1] = 127.5 - (127 * dy) / l;
      normal[i * 4 + 2] = 255 * sat(p.r - 0.1 * H[i]);
      normal[i * 4 + 3] = 255 * sat(H[i]);
    }
  return { albedo, normal, meters: p.m, mean };
}
export function barkFor(sp) {
  return (
    {
      pine: { low: 'pine_low', high: 'pine_high', split: 0.4, blend: 0.15 },
      spruce: { low: 'spruce', high: 'spruce', split: 0.5, blend: 0.1 },
      birch: { low: 'birch_low', high: 'birch', split: 0.12, blend: 0.08 },
      rowan: { low: 'rowan', high: 'rowan', split: 0.5, blend: 0.1 },
      alder: { low: 'alder', high: 'alder', split: 0.5, blend: 0.1 },
    }[sp] || { low: 'dead', high: 'dead', split: 0.5, blend: 0.1 }
  );
}
