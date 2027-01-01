import { SPOTS4 } from '../p4close/spots.js';
//
//
//
import { rng, clamp, ss, mix, noise3, norm } from './util.js';
import { fragment, fragmentKit, rest, emit, solidTop } from './stone.js';
import { slab } from './flint-crown-slab.js';
import { CROWN } from '../chisel/flint-crown-knobs.js';

//
//
export const PILES = SPOTS4.piles;

const CS = 0.15;
export function fillBody(H, [cx, cz, R, depth, , hold, floor, ceil, chute], O) {
  const E = R * 1.2 + 0.6,
    n = Math.ceil((2 * E) / CS),
    x0 = cx - E,
    z0 = cz - E,
    N = n * n;
  const G = new Float32Array(N),
    F = new Float32Array(N),
    S = new Float32Array(N),
    inside = new Uint8Array(N),
    edge = new Float32Array(N);
  const slope = Math.tan((O.repose * Math.PI) / 180) * hold,
    dep = depth * O.depth;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        x = x0 + i * CS,
        z = z0 + j * CS,
        g = Math.max(-40, H(x, z));
      const d = Math.hypot(x - cx, z - cz) / R + (noise3(x * 0.45 + cx, 3.3, z * 0.45) - 0.5) * 0.4;
      G[k] = g;
      edge[k] = ss(1.0, 0.5, d);
      inside[k] = d < 1 && g >= floor && g <= ceil && i > 1 && j > 1 && i < n - 2 && j < n - 2 ? 1 : 0;
    }
  const a = slope * CS,
    b = a * 1.4142,
    W = Math.round(0.9 / CS);
  //
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      F[k] = -1e9;
      S[k] = inside[k] ? 1e9 : G[k];
      if (!inside[k]) continue;
      let wall = 0;
      for (let e = 0; e < 8; e++) {
        const ii = clamp(i + Math.round(Math.cos(e * 0.785) * W), 0, n - 1),
          jj = clamp(j + Math.round(Math.sin(e * 0.785) * W), 0, n - 1);
        wall = Math.max(wall, G[jj * n + ii] - G[k]);
      }
      const x = x0 + i * CS,
        z = z0 + j * CS;
      F[k] =
        G[k] +
        Math.max(
          Math.min(dep, wall * 0.9) * (0.6 + 0.4 * edge[k]),
          dep * O.bed * edge[k] * (0.5 + noise3(x * 0.6, 7.7, z * 0.6)),
        );
    }
  for (let k = n; k < N - n; k++)
    if (!inside[k]) {
      let lip = -1e9;
      for (const q of [k - 1, k + 1, k - n, k + n]) if (inside[q] && G[q] > G[k] + 0.4) lip = Math.max(lip, G[q]);
      if (lip > -1e8) S[k] = lip + O.toe;
    }
  const sweep = (fn) => {
    for (let it = 0; it < 3; it++) {
      for (let j = 1; j < n - 1; j++)
        for (let i = 1; i < n - 1; i++) {
          const k = j * n + i;
          fn(k, k - 1, a);
          fn(k, k - n, a);
          fn(k, k - n - 1, b);
          fn(k, k - n + 1, b);
        }
      for (let j = n - 2; j > 0; j--)
        for (let i = n - 2; i > 0; i--) {
          const k = j * n + i;
          fn(k, k + 1, a);
          fn(k, k + n, a);
          fn(k, k + n + 1, b);
          fn(k, k + n - 1, b);
        }
    }
  };
  sweep((k, q, s) => {
    if (inside[k] && F[q] - s > F[k]) F[k] = F[q] - s;
  });
  //
  const hs = O.hold;
  sweep((k, q, s) => {
    if (!inside[k]) return;
    const v = Math.max(S[q], G[q]) + s * hs;
    if (v < S[k]) S[k] = v;
  });
  for (let k = 0; k < N; k++) F[k] = inside[k] ? Math.max(G[k], Math.min(F[k], S[k], G[k] + dep * 1.3)) : G[k];
  if (chute) {
    const l = Math.hypot(chute[0], chute[1]);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (!inside[k]) continue;
        const x = x0 + i * CS - cx,
          z = z0 + j * CS - cz,
          u = (x * chute[0] + z * chute[1]) / l,
          v = (z * chute[0] - x * chute[1]) / l;
        const y =
          chute[2] +
          (O.depth - 1) -
          (u * chute[3] * slope) / 0.65 / hold +
          chute[4] * v * v +
          (noise3(x * 0.8 + cx, 5.5, z * 0.8) - 0.5) * 0.7;
        const body = Math.max(G[k], Math.min(G[k] + dep, mix(G[k], y, ss(0, 0.6, edge[k]))));
        F[k] = hold > 1.1 ? body : Math.max(F[k], Math.min(body, S[k] + 0.8));
      }
  }
  const smp = (A, x, z) => {
    const fx = clamp((x - x0) / CS, 0, n - 1.001),
      fz = clamp((z - z0) / CS, 0, n - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * n + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + n] * (1 - u) + A[k + n + 1] * u) * v;
  };
  const at = (x, z) => smp(F, x, z);
  return {
    n,
    x0,
    z0,
    G,
    F,
    at,
    thick: (x, z) => smp(F, x, z) - smp(G, x, z),
    grad: (x, z, r = 0.3) => [
      clamp((at(x + r, z) - at(x - r, z)) / (2 * r), -1.5, 1.5),
      clamp((at(x, z + r) - at(x, z - r)) / (2 * r), -1.5, 1.5),
    ],
  };
}

export function rubble(RG, { HF, parent, lightAt, clear, skew = 0.5, avoid = () => false, sunAt = () => 1 }) {
  const O = CROWN.rubble;
  if (!O.on) return 0;
  const r = rng(O.seed),
    FK = fragmentKit(O.seed + 7, skew);
  let count = 0;
  for (const P of PILES) {
    const n0 = RG.n,
      m0 = RG.m,
      c0 = count;
    const [cx, cz, R, , big] = P,
      chute = P[5] > 1.1,
      B = fillBody(HF.at, P, O),
      { n, x0, z0, G, F } = B;
    const cells = [];
    let lo = 1e9,
      hi = -1e9;
    for (let k = n + 1; k < n * n - n - 1; k++)
      if (
        F[k] - G[k] > 0.12 &&
        Math.max(Math.abs(F[k + 1] - F[k - 1]), Math.abs(F[k + n] - F[k - n])) < (chute ? 0.6 : 0.45)
      ) {
        cells.push(k);
        lo = Math.min(lo, F[k]);
        hi = Math.max(hi, F[k]);
      }
    if (cells.length < 20) continue;
    const area = cells.length * CS * CS,
      cy = (lo + hi) / 2;
    const lk = parent(cx, cy, cz, 3.5, 8),
      li = lightAt(cx, hi, cz);
    const lit = sunAt(cx, hi + 0.3, cz),
      dim = 1 - lit,
      wm = [1 + 0.1 * dim, 1, 1 - 0.12 * dim],
      tint = (c) => c.map((v, i) => v * wm[i]);
    const look = { ...lk, body: tint(lk.body), fresh: tint(lk.fresh), old: tint(lk.old) };
    RG.sky = Math.max(li.sky, O.sky);
    RG.bent0 = li.bent;
    //
    const vid = new Int32Array(n * n).fill(-1),
      bed = look.body.map((v) => v * (O.gap + 0.2));
    {
      RG.rough = 0.95;
      RG.ax[0] = 1;
      RG.ax[1] = 0;
      RG.ax[2] = 0.8;
      RG.ax[3] = 0;
      RG.cav = 0.6;
      RG.bn[0] = li.bent[0];
      RG.bn[1] = li.bent[1];
      RG.bn[2] = li.bent[2];
      const V = (k) => {
        if (vid[k] >= 0) return vid[k];
        const x = x0 + (k % n) * CS,
          z = z0 + ((k / n) | 0) * CS,
          t = F[k] - G[k],
          g = B.grad(x, z, 0.2),
          nn = norm([-g[0], 1, -g[1]]);
        RG.u = x;
        RG.w = z;
        return (vid[k] = RG.v(
          x,
          t > 0.08 ? F[k] - Math.min(0.25, t * 0.6) + (noise3(x * 5, 2.5, z * 5) - 0.5) * 0.1 : G[k] - 0.06,
          z,
          nn[0],
          nn[1],
          nn[2],
          bed,
          0.6 + 0.9 * noise3(x * 6, 1.5, z * 6),
          0.6,
          0.5,
        ));
      };
      for (let j = 0; j < n - 1; j++)
        for (let i = 0; i < n - 1; i++) {
          const k = j * n + i,
            q = [k, k + 1, k + n, k + n + 1];
          if (!q.some((c) => F[c] - G[c] > 0.08)) continue;
          const hiF = Math.max(...q.map((c) => F[c]));
          if (hiF - Math.min(...q.map((c) => F[c])) > (chute ? 0.9 : 0.5)) continue;
          RG.t(V(k), V(k + n), V(k + 1));
          RG.t(V(k + 1), V(k + n), V(k + n + 1));
        }
      RG.cav = -1;
    }
    //
    const list = [],
      M = Math.min(O.max, big * O.size);
    let cover = 0;
    list.push(M * r.range(0.85, 1));
    cover += M * M * 2.4;
    if (area > 4) {
      list.push(M * r.range(0.65, 0.8));
      cover += M * M * 1.3;
    }
    while (cover < area * O.cover * (chute ? 1.6 : 1) && list.length < 1200) {
      const s = Math.min(M * 0.8, O.min * Math.pow(1 - r() * 0.985, -O.skew));
      list.push(s);
      cover += s * s * 1.3;
    }
    list.sort((a, b) => b - a);
    const solids = [],
      age = r.range(0.25, 0.5);
    //
    const T = Float32Array.from(F, (v) => v - 0.08),
      Hs = (x, z) => smpT(x, z);
    const smpT = (x, z) =>
      T[clamp(Math.round((z - z0) / CS), 0, n - 1) * n + clamp(Math.round((x - x0) / CS), 0, n - 1)];
    const stamp = (b) => {
      const m = Math.ceil((b.R * 1.3) / CS),
        ci = Math.round((b.x - x0) / CS),
        cj = Math.round((b.z - z0) / CS);
      for (let j = Math.max(0, cj - m); j <= Math.min(n - 1, cj + m); j++)
        for (let i = Math.max(0, ci - m); i <= Math.min(n - 1, ci + m); i++) {
          const t = solidTop(b, x0 + i * CS, z0 + j * CS),
            k = j * n + i;
          if (t > T[k]) T[k] = t;
        }
    };
    for (const s of list) {
      for (let t = 0; t < (s > 0.3 ? 30 : 6); t++) {
        //
        let k = cells[(r() * cells.length) | 0];
        if (s <= 0.3)
          for (let e = 0; e < 3; e++) {
            const c = cells[(r() * cells.length) | 0];
            if (T[c] - F[c] < T[k] - F[k]) k = c;
          }
        const x = x0 + (k % n) * CS + r() * CS,
          z = z0 + ((k / n) | 0) * CS + r() * CS,
          th = F[k] - G[k],
          u = (F[k] - lo) / Math.max(0.5, hi - lo);
        if (clear(x, z) < -0.5 || avoid(x, F[k], z, s)) continue;
        //
        if (s > 0.25 && t < 15 && (r() < u * 0.5 || th < s * 0.3)) continue;
        if (s > 0.2 && solids.some((b) => b.R > 0.2 && Math.hypot(b.x - x, b.z - z) < (b.R + s) * 0.6)) continue;
        const g = B.grad(x, z, Math.max(0.25, s));
        if (s > 0.25) {
          let ok = true;
          for (let e = 0; e < 6 && ok; e++) {
            const dx = Math.cos(e * 1.047) * s * 0.8,
              dz = Math.sin(e * 1.047) * s * 0.8;
            if (B.at(x + dx, z + dz) < F[k] - s * 1.3 - 0.3) ok = false;
          }
          if (!ok) continue;
        }
        const kind = s < 0.1 ? 'chip' : r.pick(['block', 'wedge', 'slab', 'block', 'wedge']);
        const fr = s > 0.4 ? (r() < 0.5 ? slab(r, skew, 1.5) : fragment(r, kind, skew, 1.2)) : r.pick(FK[kind]);
        const sol = rest(r, fr, s, x, z, s > 0.2 || t > 2 ? (a, b) => B.at(a, b) - 0.08 : Hs, {
          grad: g,
          sink: s > 0.2 ? r.range(0.15, 0.35) : r.range(0.05, 0.25),
          roll: 0.35,
          tilt: [r.g() * 0.3, r.g() * 0.3],
        });
        if (sol.top - F[k] > s * 1.8 + 0.5 || sol.ground < F[k] - 0.6) continue;
        const tone = mix(O.tone, O.toneShade, dim) * r.range(1 - O.vary, 1 + O.vary);
        emit(RG, r, sol, look, {
          crisp: O.crisp,
          detail: s > 0.28 ? 1 : 0,
          age: clamp(age + r.g() * 0.3),
          tone,
          cap: 1.4,
          soil: 0.15,
          gap: O.gap,
          model: O.model * dim,
        });
        if (s > 0.2) solids.push(sol);
        stamp(sol);
        count++;
        break;
      }
    }
    //
    if (P === PILES[1]) {
      RG.n = n0;
      RG.m = m0;
      count = c0;
    }
  }
  RG.sky = 1;
  RG.bent0 = [0, 1, 0];
  return count;
}
//
export const inPile = (x, z, k = 0.8, y = -99) =>
  CROWN.rubble.on && PILES.some((p) => Math.hypot(x - p[0], z - p[1]) < p[2] * k && y > p[6] && y < p[7]);
