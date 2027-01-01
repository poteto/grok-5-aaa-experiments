import { rng } from '../../core/mesh.js';

const wrap = (i, per) => (((i % per) + per) % per) & 255;
function vnoise(seed) {
  const R = rng(seed),
    T = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) T[i] = R();
  const n = (x, y, per = 256) => {
    const xi = Math.floor(x),
      yi = Math.floor(y);
    let fx = x - xi,
      fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const x0 = wrap(xi, per),
      x1 = wrap(xi + 1, per),
      y0 = wrap(yi, per) * 256,
      y1 = wrap(yi + 1, per) * 256;
    return (T[y0 + x0] * (1 - fx) + T[y0 + x1] * fx) * (1 - fy) + (T[y1 + x0] * (1 - fx) + T[y1 + x1] * fx) * fy;
  };
  n.T = T;
  return n;
}
const fbm = (n, x, y, o = 5, per = 256) => {
  let s = 0,
    a = 0.5,
    t = 0;
  for (let i = 0; i < o; i++) {
    s += a * n(x, y, per);
    t += a;
    x *= 2;
    y *= 2;
    per = Math.min(256, per * 2);
    a *= 0.5;
  }
  return s / t;
};

function fbmTile(n, S, kx, ky, o, per) {
  const T = n.T,
    acc = new Float64Array(S * S),
    X0 = new Int32Array(S),
    X1 = new Int32Array(S),
    FX = new Float64Array(S);
  let a = 0.5,
    t = 0,
    m = 1;
  for (let i = 0; i < o; i++) {
    for (let x = 0; x < S; x++) {
      const f = (x / S) * kx * m,
        k = Math.floor(f),
        u = f - k;
      X0[x] = wrap(k, per);
      X1[x] = wrap(k + 1, per);
      FX[x] = u * u * (3 - 2 * u);
    }
    for (let y = 0, q = 0; y < S; y++) {
      const f = (y / S) * ky * m,
        k = Math.floor(f),
        v = f - k,
        fy = v * v * (3 - 2 * v),
        y0 = wrap(k, per) * 256,
        y1 = wrap(k + 1, per) * 256;
      for (let x = 0; x < S; x++, q++) {
        const x0 = X0[x],
          x1 = X1[x],
          fx = FX[x];
        acc[q] +=
          a * ((T[y0 + x0] * (1 - fx) + T[y0 + x1] * fx) * (1 - fy) + (T[y1 + x0] * (1 - fx) + T[y1 + x1] * fx) * fy);
      }
    }
    t += a;
    m *= 2;
    per = Math.min(256, per * 2);
    a *= 0.5;
  }
  for (let q = 0; q < acc.length; q++) acc[q] /= t;
  return acc;
}
const u8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

function stroke(A, S, x0, y0, x1, y1, bend, w, k, wrap) {
  const L = Math.hypot(x1 - x0, y1 - y0),
    n = Math.ceil(L),
    nx = -(y1 - y0) / L,
    ny = (x1 - x0) / L;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      b = Math.sin(t * Math.PI) * bend,
      x = x0 + (x1 - x0) * t + nx * b,
      y = y0 + (y1 - y0) * t + ny * b,
      f = k * Math.sin(t * Math.PI) ** 0.5;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        let px = Math.round(x) + dx,
          py = Math.round(y) + dy;
        const d = Math.hypot(px - x, py - y),
          c = Math.max(0, 1 - d / w) * f;
        if (c <= 0) continue;
        if (wrap) {
          px = (px + S) % S;
          py = (py + S) % S;
        } else if (px < 0 || py < 0 || px >= S || py >= S) continue;
        const o = py * S + px;
        if (c > A[o]) A[o] = c;
      }
  }
}
function blob(A, S, cx, cy, r, k, wrap, sq = 1) {
  const R = Math.ceil(r * 1.5);
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      let px = Math.round(cx) + dx,
        py = Math.round(cy) + dy;
      const d = Math.hypot(dx, dy * sq) / r;
      if (d > 1) continue;
      const c = k * Math.min(1, (1 - d) * 3);
      if (wrap) {
        px = ((px % S) + S) % S;
        py = ((py % S) + S) % S;
      } else if (px < 0 || py < 0 || px >= S || py >= S) continue;
      const o = py * S + px;
      A[o] = Math.max(A[o], c);
    }
}

export function wokTex(S = 1024) {
  const R = rng(21),
    n = vnoise(3),
    n2 = vnoise(8),
    H = new Float32Array(S * S),
    SC = new Float32Array(S * S);
  for (let k = 0; k < 700; k++) {
    const r = Math.sqrt(R()) * 0.98,
      a = R() * 6.283,
      cx = (0.5 + 0.5 * r * Math.cos(a)) * S,
      cy = (0.5 + 0.5 * r * Math.sin(a)) * S,
      rad = S * (0.02 + 0.03 * R()),
      dep = 1 + 2 * R();
    for (let y = Math.max(0, (cy - rad) | 0); y < Math.min(S, cy + rad); y++)
      for (let x = Math.max(0, (cx - rad) | 0); x < Math.min(S, cx + rad); x++) {
        const d = ((x - cx) ** 2 + (y - cy) ** 2) / (rad * rad);
        if (d < 1) H[y * S + x] -= dep * (1 - d) ** 2;
      }
  }
  for (let g = 0; g < 40; g++) {
    const r = Math.sqrt(R()) * 0.8,
      a = R() * 6.283,
      cx = 0.5 + 0.5 * r * Math.cos(a),
      cy = 0.5 + 0.5 * r * Math.sin(a),
      dir = (R() < 0.6 ? Math.PI / 2 : R() * 3.14) + (R() - 0.5) * 0.8,
      L = (0.05 + R() * 0.2) * S,
      bend = (R() - 0.5) * L * 0.5,
      m = 3 + ((R() * 14) | 0),
      sp = 1.5 + R() * 5;
    for (let i = 0; i < m; i++) {
      const o = (i - m / 2) * sp + R() * 2,
        l = L * (0.5 + 0.5 * R()),
        x = cx * S - Math.sin(dir) * o,
        y = cy * S + Math.cos(dir) * o;
      stroke(
        SC,
        S,
        x - (Math.cos(dir) * l) / 2,
        y - (Math.sin(dir) * l) / 2,
        x + (Math.cos(dir) * l) / 2,
        y + (Math.sin(dir) * l) / 2,
        bend,
        1.1,
        0.2 + 0.6 * R() * R(),
      );
    }
  }
  const out = new Uint8Array(S * S * 4),
    h = (x, y) => {
      const o = Math.min(S - 1, Math.max(0, y)) * S + Math.min(S - 1, Math.max(0, x));
      return H[o] - SC[o] * 0.15;
    };
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const o = y * S + x,
        u = x / S,
        v = y / S;
      const gx = (h(x + 1, y) - h(x - 1, y)) * 2.5,
        gy = (h(x, y + 1) - h(x, y - 1)) * 2.5;
      const p = fbm(n, u * 6, v * 6, 6) * 0.88 + fbm(n2, u * 24, v * 24, 2) * 0.12;
      out[o * 4] = u8(0.5 - gx);
      out[o * 4 + 1] = u8(0.5 - gy);
      out[o * 4 + 2] = u8((p - 0.5) * 2.0 + 0.5);
      out[o * 4 + 3] = u8(SC[o]);
    }
  return out;
}

export function wearTex(wear, S = 256) {
  const n = vnoise(5),
    src = (x, y) => wear[Math.min(127, Math.max(0, y)) * 128 + Math.min(127, Math.max(0, x))] / 255;
  const blur = (rad) => {
    const o = new Float32Array(128 * 128);
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        let s = 0,
          w = 0;
        for (let j = -rad; j <= rad; j++)
          for (let i = -rad; i <= rad; i++) {
            const k = Math.exp(-(i * i + j * j) / (rad * rad * 0.5));
            s += src(x + i, y + j) * k;
            w += k;
          }
        o[y * 128 + x] = s / w;
      }
    return o;
  };
  const A = blur(6),
    B = blur(8);
  let ma = 1e-6,
    mb = 1e-6;
  for (let i = 0; i < A.length; i++) {
    ma = Math.max(ma, A[i]);
    mb = Math.max(mb, B[i]);
  }
  const smp = (M, u, v) => {
    const x = u * 128 - 0.5,
      y = v * 128 - 0.5,
      i = Math.max(0, Math.min(126, Math.floor(x))),
      j = Math.max(0, Math.min(126, Math.floor(y))),
      fx = Math.min(1, Math.max(0, x - i)),
      fy = Math.min(1, Math.max(0, y - j));
    return (
      (M[j * 128 + i] * (1 - fx) + M[j * 128 + i + 1] * fx) * (1 - fy) +
      (M[j * 128 + 128 + i] * (1 - fx) + M[j * 128 + 129 + i] * fx) * fy
    );
  };
  const out = new Uint8Array(S * S * 4),
    R = rng(12),
    SM = new Float32Array(S * S),
    BD = new Float32Array(S * S);
  for (let g = 0; g < 110; g++) {
    const a = R() * 6.283,
      r = Math.sqrt(R()) * 0.75,
      cx = (0.5 + 0.5 * r * Math.cos(a)) * S,
      cy = (0.5 + 0.5 * r * Math.sin(a)) * S,
      dir = Math.PI / 2 + (R() - 0.5) * 1.6,
      L = (0.08 + R() * 0.25) * S,
      bend = (R() - 0.5) * L * 0.8,
      m = 4 + ((R() * 12) | 0),
      k = 0.3 + 0.7 * R();
    for (let i = 0; i < m; i++) {
      const o = (i - m / 2) * (S / 300),
        l = L * (0.4 + 0.6 * R()),
        x = cx - Math.sin(dir) * o,
        y = cy + Math.cos(dir) * o;
      stroke(
        SM,
        S,
        x - (Math.cos(dir) * l) / 2,
        y - (Math.sin(dir) * l) / 2,
        x + (Math.cos(dir) * l) / 2,
        y + (Math.sin(dir) * l) / 2,
        bend,
        2.2,
        k * (0.5 + 0.5 * R()),
      );
    }
  }
  let ca = 0,
    cr = 0.5;
  for (let i = 0; i < 160; i++) {
    if (i % 12 === 0) {
      ca = R() * 6.283;
      cr = 0.35 + 0.55 * R();
    }
    const a = ca + (R() + R() - 1) * 0.35,
      r = Math.min(0.97, cr + (R() + R() - 1) * 0.12);
    blob(
      BD,
      S,
      (0.5 + 0.5 * r * Math.cos(a)) * S,
      (0.5 + 0.5 * r * Math.sin(a)) * S,
      (S / 512) * (1.2 + 4 * R() ** 4),
      0.3 + 0.5 * R(),
      false,
      0.7 + R() * 0.6,
    );
  }
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S,
        v = (y + 0.5) / S,
        r = Math.hypot(u - 0.5, v - 0.5) * 2,
        o = (y * S + x) * 4;
      const a = smp(A, u, v) / ma,
        b = smp(B, u, v) / mb,
        streak = fbm(n, u * 30, v * 5, 4),
        m = fbm(n, u * 8 + 50, v * 8, 4);
      out[o] = u8(Math.max(a * a * 1.2, (0.8 - r) * 0.8));
      out[o + 1] = u8(Math.min(1, (b * 1.3 + Math.max(0, 0.6 - r)) * (0.6 + 0.7 * streak) + (m - 0.5) * 0.4));
      const q = y * S + x,
        fine = fbm(n, u * 40 + 9, v * 14, 3);
      out[o + 2] = u8(
        Math.min(1, SM[q] * (0.5 + b) * (0.5 + fine) + Math.max(0, (streak - 0.5) * 2.5) * (0.3 + b) * 0.8),
      );
      out[o + 3] = u8(BD[q]);
    }
  return out;
}

export function detTex(S = 1024) {
  const R = rng(77),
    n = vnoise(9),
    SP = new Float32Array(S * S),
    SC = new Float32Array(S * S);
  for (let c = 0; c < 26; c++) {
    const cx = R() * S,
      cy = R() * S,
      sp = 20 + R() * 100,
      m = 6 + R() * 30;
    for (let i = 0; i < m; i++) {
      const a = R() * 6.283,
        d = sp * Math.sqrt(-Math.log(R() + 1e-3)) * 0.6;
      blob(
        SP,
        S,
        cx + Math.cos(a) * d,
        cy + Math.sin(a) * d,
        0.8 + 5 * R() ** 4,
        0.4 + 0.6 * R(),
        true,
        0.7 + R() * 0.6,
      );
    }
  }
  for (let i = 0; i < 500; i++) {
    const x = R() * S,
      y = R() * S,
      a = R() < 0.5 ? Math.PI / 2 + (R() - 0.5) * 0.5 : R() * 3.14,
      l = 20 + R() * 200;
    stroke(
      SC,
      S,
      x,
      y,
      x + Math.cos(a) * l,
      y + Math.sin(a) * l,
      (R() - 0.5) * l * 0.4,
      1,
      0.15 + 0.7 * R() ** 3,
      true,
    );
  }
  const out = new Uint8Array(S * S * 4),
    A = fbmTile(n, S, 8, 8, 5, 8),
    G = fbmTile(n, S, 16, 16, 4, 16),
    B1 = fbmTile(n, S, 8, 256, 1, 256),
    B2 = fbmTile(n, S, 16, 128, 1, 128);
  for (let o = 0; o < S * S; o++) {
    out[o * 4] = u8((A[o] - 0.5) * 2.2 + 0.5);
    out[o * 4 + 1] = u8((B1[o] * 0.5 + B2[o] * 0.5 - 0.5) * 1.5 + 0.5);
    out[o * 4 + 2] = u8(Math.max(SP[o], Math.max(0, (G[o] - 0.55) * 2.5)));
    out[o * 4 + 3] = u8(SC[o]);
  }
  return out;
}
