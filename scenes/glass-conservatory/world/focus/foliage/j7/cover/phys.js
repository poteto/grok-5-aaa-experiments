import { LEAF_F, SPRAY_F } from '../../../../sprays/kit.js';

export function solids(S, parts) {
  const { nx, nz, N, c, x0, z0, H } = S,
    lo = new Float32Array(N).fill(9),
    hi = new Float32Array(N).fill(-9),
    ic = 1 / c;
  let wood = false;
  const wc = new Uint16Array(N);
  const put = (x, y, z) => {
    const i = Math.floor((x - x0) * ic),
      j = Math.floor((z - z0) * ic);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return;
    const k = j * nx + i,
      h = y - H[k];
    if (h < 0.03 || h > 0.7) return;
    if (wood) {
      if (h > 0.45) return;
      wc[k]++;
    }
    if (y < lo[k]) lo[k] = y;
    if (y > hi[k]) hi[k] = y;
  };
  for (const p of parts) {
    const g = p.geometry;
    if (!g?.index || !g.position || p.far || p.instances || p.rig) continue;
    const n = p.name || '',
      gen = p.gen || '',
      m = p.mat;
    if (
      m === 'leaf' ||
      m === 'glass' ||
      m === 'water' ||
      m === 'soil' ||
      m === 'rope' ||
      /cushion|mosscore|litter|soilA/.test(n)
    )
      continue;
    wood = m === 'bark';
    if (
      !wood &&
      !(
        gen === 'props' ||
        gen === 'frame' ||
        gen === 'arch' ||
        gen === 'wing' ||
        gen === 'fountain' ||
        /props|dress/.test(n)
      )
    )
      continue;
    if (gen === 'wing' && (m === 'pave' || m === 'rock' || m === 'stone')) continue;
    const P = g.position,
      I = g.index;
    const step = wood ? 6 : 3;
    for (let t = 0; t < I.length; t += step) {
      const a = I[t] * 3,
        ay = P[a + 1];
      if (ay > 1.3 && (wood || P[I[t + 1] * 3 + 1] > 1.3)) continue;
      const b = I[t + 1] * 3,
        d = I[t + 2] * 3,
        by = P[b + 1],
        dy = P[d + 1];
      const e = Math.max(
        Math.abs(P[b] - P[a]) + Math.abs(by - ay) + Math.abs(P[b + 2] - P[a + 2]),
        Math.abs(P[d] - P[a]) + Math.abs(dy - ay) + Math.abs(P[d + 2] - P[a + 2]),
      );
      if (e < c) {
        put(P[a], ay, P[a + 2]);
        continue;
      }
      const s = Math.min(wood ? 3 : 16, Math.ceil(e / c));
      for (let u = 0; u <= s; u++)
        for (let v = 0; v <= s - u; v++) {
          const fu = u / s,
            fv = v / s;
          put(
            P[a] + (P[b] - P[a]) * fu + (P[d] - P[a]) * fv,
            ay + (by - ay) * fu + (dy - ay) * fv,
            P[a + 2] + (P[b + 2] - P[a + 2]) * fu + (P[d + 2] - P[a + 2]) * fv,
          );
        }
    }
  }
  for (let k = 0; k < N; k++) {
    if (hi[k] < -9) continue;
    if (wc[k] && wc[k] < 3) {
      lo[k] = 9;
      hi[k] = -9;
      continue;
    }
    if (lo[k] - H[k] < 0.12) lo[k] = H[k] - 1;
  }
  const near = new Uint8Array(N);
  for (let k = nx; k < N - nx; k++)
    if (hi[k] > -9) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) near[k + a + b * nx] = 1;
  SOLIDS.set(S, { lo, hi, near });
  bindSolids(S, SOLIDS.get(S));
}
const SOLIDS = new WeakMap();
export const solidsOf = (S) => SOLIDS.get(S) || null;
export function bindSolids(S, { lo, hi, near }) {
  const { nx, nz, c, x0, z0 } = S,
    ic = 1 / c;
  S.nearSolid = (x, z) => {
    const k = S.cell(x, z);
    return k >= 0 && near[k] === 1;
  };
  S.solid = (x, y, z) => {
    const i = Math.floor((x - x0) * ic),
      j = Math.floor((z - z0) * ic);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return false;
    const k = j * nx + i;
    return y > lo[k] - 0.01 && y < hi[k] + 0.01;
  };
}

const tipY = (A, b, v) =>
  A[b + 1] +
  A[b + 5] * v * A[b + 3] * (1 - 0.12 * A[b + 12] * A[b + 12] * v) -
  A[b + 9] * A[b + 12] * 0.5 * v * v * A[b + 3];
const along = (A, b, v, e) =>
  A[b + e] + A[b + 4 + e] * v * A[b + 3] - A[b + 8 + e] * A[b + 12] * 0.5 * v * v * A[b + 3];

const hits = (A, b, S) => {
  for (let s = 0; s <= 2; s++) {
    const v = s * 0.5;
    if (S.solid(along(A, b, v, 0), tipY(A, b, v), along(A, b, v, 2))) return s + 1;
  }
  return 0;
};
function turn(A, b, ang) {
  const c = Math.cos(ang),
    s = Math.sin(ang);
  for (const o of [4, 8]) {
    const x = A[b + o],
      z = A[b + o + 2];
    A[b + o] = x * c - z * s;
    A[b + o + 2] = x * s + z * c;
  }
}
const TURNS = [1.2, 1.2, 1.4, 1.2];

export function contact(K, S, fix) {
  const A = K.L.a,
    nl = K.count,
    st = { floor: 0, solid: 0, lifted: 0, turned: 0, cut: 0, gone: 0 };
  const dead = fix ? new Uint8Array(nl) : null;
  for (let i = 0; i < nl; i++) {
    const b = i * LEAF_F;
    if (A[b + 12] > 5) continue;
    const L = A[b + 3];
    if (L > 0.1 || S.nearSolid(A[b], A[b + 2])) {
      let hit = hits(A, b, S);
      if (hit) {
        st.solid++;
        if (fix) {
          if (hit > 1) {
            for (const t of TURNS) {
              turn(A, b, t);
              hit = hits(A, b, S);
              if (!hit) {
                st.turned++;
                break;
              }
            }
          }
          if (hit === 3 && L >= 0.02) {
            A[b + 3] = L * 0.5;
            A[b + 7] *= 0.7;
            st.cut++;
          } else if (hit) {
            dead[i] = 1;
            st.gone++;
            continue;
          }
        }
      }
    }
    if (A[b + 1] - A[b + 3] * 1.1 > S.h(A[b], A[b + 2])) continue;
    const x1 = along(A, b, 1, 0),
      z1 = along(A, b, 1, 2),
      g1 = S.h(x1, z1),
      xm = along(A, b, 0.5, 0),
      zm = along(A, b, 0.5, 2),
      gm = S.h(xm, zm);
    const pen = Math.max(g1 - tipY(A, b, 1), gm - tipY(A, b, 0.5));
    if (pen <= 0.004) continue;
    st.floor++;
    if (!fix) continue;
    const L2 = A[b + 3],
      g0 = S.h(A[b], A[b + 2]);
    if (L2 > 0.12) continue;
    if (A[b + 1] < g0 + 0.004) A[b + 1] = g0 + 0.004;
    A[b + 12] = Math.min(A[b + 12], 0.15);
    for (let it = 0; it < 2; it++) {
      const need = Math.max(
        S.h(along(A, b, 1, 0), along(A, b, 1, 2)) + 0.004 - tipY(A, b, 1),
        (S.h(along(A, b, 0.5, 0), along(A, b, 0.5, 2)) + 0.003 - tipY(A, b, 0.5)) * 2,
      );
      if (need <= 0) break;
      let dx = A[b + 4],
        dy = Math.min(A[b + 5] + need / L2, 1.5),
        dz = A[b + 6],
        m = Math.sqrt(dx * dx + dy * dy + dz * dz);
      dx /= m;
      dy /= m;
      dz /= m;
      let ux = A[b + 8],
        uy = A[b + 9],
        uz = A[b + 10];
      const d = ux * dx + uy * dy + uz * dz;
      ux -= dx * d;
      uy -= dy * d;
      uz -= dz * d;
      m = Math.sqrt(ux * ux + uy * uy + uz * uz);
      if (m > 0.1) {
        A[b + 4] = dx;
        A[b + 5] = dy;
        A[b + 6] = dz;
        A[b + 8] = ux / m;
        A[b + 9] = uy / m;
        A[b + 10] = uz / m;
      }
    }
    st.lifted++;
  }
  if (fix && st.gone) {
    const B = K.S.a;
    let w = 0;
    for (let k = 0; k < K.sprays; k++) {
      const q = k * SPRAY_F,
        f = B[q + 8],
        n = B[q + 9];
      B[q + 8] = w;
      const w0 = w,
        p0 = A[f * LEAF_F + 11],
        stem0 = A[f * LEAF_F + 12] > 5;
      let live = 0;
      for (let i = f; i < f + n; i++) {
        if (dead[i]) continue;
        if (A[i * LEAF_F + 12] < 5) live++;
        if (w !== i) A.copyWithin(w * LEAF_F, i * LEAF_F, i * LEAF_F + LEAF_F);
        w++;
      }
      if (!live && w - w0 < n) w = w0;
      else if (dead[f] && !stem0 && w > w0 && A[w0 * LEAF_F + 12] < 5) A[w0 * LEAF_F + 11] = p0;
      B[q + 9] = w - w0;
    }
    K.L.n = w * LEAF_F;
  }
  return st;
}

export function canopyTop(K, S) {
  const A = K.L.a,
    T = new Float32Array(S.N).fill(-9);
  for (let b = 0; b < K.L.n; b += LEAF_F) {
    if (A[b + 12] > 5) continue;
    const c = S.cell(along(A, b, 0.5, 0), along(A, b, 0.5, 2));
    if (c < 0) continue;
    const y = tipY(A, b, 0.5);
    if (y > T[c]) T[c] = y;
  }
  return (x, z) => {
    const c = S.cell(x, z);
    return Math.max(S.h(x, z), c < 0 ? -9 : T[c]);
  };
}
