//
//
//
import { clamp, sat, ss, mix } from '../ledge/kit.js';
import { WALLS, CRAG } from '../flint-gorge-frame.js';
import { cragStones } from '../flint-gorge-crag.js';
import { deepOn, FLOORY, SHELLS, PILES } from './scarp-alt-ground.js';
import { hasJoin, buildJoin } from './mix-join-rock.js';

const STEP = 0.25,
  OFF = 24;
const TUNE = { rib: 1.3, wet: 0.15, sky: 1.8, brk: 0.6 };

function smooth(A, r) {
  const n = A.length,
    o = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0,
      c = 0;
    for (let k = -r; k <= r; k++) {
      s += A[clamp(i + k, 0, n - 1)];
      c++;
    }
    o[i] = s / c;
  }
  return o;
}
const sp = (c, s, q) => {
  const x = clamp(s, 0, c.n - 1.001),
    i = x | 0;
  return mix(c.span[i * 2 + q], c.span[i * 2 + 2 + q], x - i);
};

//
function lineFrame(Q) {
  const L = [0];
  for (let i = 1; i < Q.length; i++) L.push(L[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
  const n = Math.floor(L[L.length - 1] / STEP) + 1;
  let X = new Float32Array(n),
    Z = new Float32Array(n);
  const Y = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const s = i * STEP;
    while (j < Q.length - 2 && L[j + 1] < s) j++;
    const f = (s - L[j]) / (L[j + 1] - L[j]);
    X[i] = mix(Q[j][0], Q[j + 1][0], f);
    Z[i] = mix(Q[j][1], Q[j + 1][1], f);
    Y[i] = mix(Q[j][2], Q[j + 1][2], f);
  }
  X = smooth(X, 10);
  Z = smooth(Z, 10);
  const NX = new Float32Array(n),
    NZ = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 24),
      b = Math.min(n - 1, i + 24),
      tx = X[b] - X[a],
      tz = Z[b] - Z[a],
      l = Math.hypot(tx, tz) || 1;
    NX[i] = -tz / l;
    NZ[i] = tx / l;
  }
  return { n, step: STEP, X, Z, Y, NX, NZ };
}

//
function feetOf(covers) {
  const out = [];
  for (const { Fr, nx, D, j0, j1, Wl } of covers)
    for (let i = 0; i < nx; i += 2) {
      const j = Math.min(j1[i], j0[i] + 6),
        d = D[j * nx + i];
      if (!d) continue;
      out.push([Fr.X[i] + Fr.NX[i] * d, Wl.y0 + j0[i] * STEP, Fr.Z[i] + Fr.NZ[i] * d]);
    }
  return out;
}

/*                                                          */
export function graftCrags(hero, R, site, F, Lt) {
  if (!hero || !deepOn || !R.crag) return hero;
  try {
    if (hasJoin(R)) buildJoin(hero.O, hero.covers, R, site, F, Lt);
    else build(hero, R, site, F, Lt);
  } catch (e) {
    console.warn('scarp alt rock:', e?.stack || e);
  }
  return hero;
}

function build({ O, covers }, R, site, F, Lt) {
  const at = R.atc || R.at,
    ground = (x, z) => site.at(site.H0, x, z),
    feet = feetOf(covers),
    mine = [];
  for (const g of SHELLS) {
    let S = R.crag.find((c) => c.name === g.src[0]) || R.crag[0];
    const SW = WALLS.find((w) => w.name === S.name);
    if (!SW) continue;
    const Fr = lineFrame(g.path),
      nx = Fr.n,
      len = (nx - 1) * STEP;
    //
    let top = new Float32Array(nx),
      base = new Float32Array(nx),
      under = new Float32Array(nx);
    for (let i = 0; i < nx; i++) {
      const x = Fr.X[i],
        z = Fr.Z[i],
        bx = Fr.NX[i],
        bz = Fr.NZ[i];
      let best = 1e9,
        f = null;
      for (const q of feet) {
        const dx = q[0] - x,
          dz = q[2] - z,
          al = Math.abs(dx * bz - dz * bx),
          o = dx * bx + dz * bz;
        if (al < 1.5 && o > -9 && o < 8 && al + Math.abs(o) * 0.2 < best) {
          best = al + Math.abs(o) * 0.2;
          f = q;
        }
      }
      if (f) {
        top[i] = f[1] + 2;
        base[i] = (f[0] - x) * bx + (f[2] - z) * bz;
        under[i] = 1;
      } else {
        top[i] = Math.min(Fr.Y[i] + 1.5, Math.max(Fr.Y[i] - 4, ground(x - bx * 2, z - bz * 2) + 0.3));
        base[i] = 0.5;
      }
    }
    top = smooth(smooth(top, 8), 8);
    base = smooth(smooth(base, 10), 10);
    under = smooth(under, 10);
    let hi = -1e9;
    for (let i = 0; i < nx; i++) hi = Math.max(hi, top[i]);
    const y0 = FLOORY - 5,
      yTop = hi + 1.5,
      rows = Math.ceil((yTop - y0) / STEP) + 1;
    const s0 = clamp(g.src[1], 1, Math.max(1, S.n - 2 - len));
    //
    let v0 = g.src[2],
      lo0 = 0;
    for (let u = 0; u <= len; u += 2) {
      v0 = Math.min(v0, sp(S, s0 + u, 1) - 5);
      lo0 = Math.max(lo0, sp(S, s0 + u, 0) + 10);
    }
    if (v0 - lo0 < 20) lo0 = v0 - 20;
    const room = Math.max(8, v0 - lo0),
      need = yTop - (FLOORY + 1),
      kv = Math.min(1, room / need);
    const D = new Float32Array(nx * rows),
      M = new Float32Array(nx * rows),
      P = new Float32Array(nx * rows * 3),
      id = new Int32Array(nx * rows).fill(-1),
      j0 = new Int32Array(nx),
      j1 = new Int32Array(nx);
    const su = (i) => clamp(s0 + i * STEP, 0.5, S.n - 1.5),
      sv = (y) => clamp(v0 - (yTop - y) * kv, 0.3, SW.h - 0.3);
    for (let i = 0; i < nx; i++) {
      const s = i * STEP,
        u = s / len,
        H = Math.max(1, top[i] - FLOORY),
        ek = ss(0, 4, Math.min(s, len - s));
      j0[i] = 1;
      j1[i] = clamp(
        Math.ceil((top[i] + (1 - under[i]) * (0.8 * Math.sin(s * 0.45) + 0.5 * Math.sin(s * 1.3 + 1)) - y0) / STEP),
        2,
        rows - 2,
      );
      for (let j = 0; j <= Math.min(rows - 1, j1[i] + 1); j++) {
        const y = y0 + j * STEP,
          k = j * nx + i,
          down = top[i] - y;
        const rel = 4 * Math.tanh((g.gain * S.gain * at(SW.u0 + su(i), SW.v0 + sv(y), 1)) / 4);
        //
        let m = 0;
        for (const [c, w, o, st] of g.ribs) {
          const a = (s - c * len - 0.08 * down) / w,
            q = sat(1.25 - Math.abs(a) * (a < 0 ? 1.1 : 0.8));
          m = Math.max(m, o * Math.min(1, q * 1.4) * ss(st - 1, st + 1.5, down + rel * 0.4));
        }
        const [lf, lo, lt] = g.ledge;
        m +=
          lo *
          ss(-0.6, 0.8, down - (lf + lt * (u - 0.5)) * H + rel * 0.5) *
          (0.4 + 0.6 * sat(0.5 + Math.sin(s * 0.23 + len)));
        m *= TUNE.rib * ek;
        M[k] = m;
        let d = base[i] + 0.8 + g.lean * Math.max(0, down) + rel + m;
        d = mix(d, base[i] - mix(3, 1.5, under[i]), 1 - ss(-0.5, 3, down));
        d -= 4.5 * (1 - ek);
        D[k] = Math.max(0.3, d + OFF);
        P[k * 3] = Fr.X[i] + Fr.NX[i] * d;
        P[k * 3 + 1] = y;
        P[k * 3 + 2] = Fr.Z[i] + Fr.NZ[i] * d;
      }
    }
    for (let i = 0; i < nx; i++) {
      const u = su(i),
        ia = Math.max(0, i - 6),
        ib = Math.min(nx - 1, i + 6);
      for (let j = j0[i]; j <= j1[i]; j++) {
        const k = j * nx + i,
          x = P[k * 3],
          wy = P[k * 3 + 1],
          z = P[k * 3 + 2];
        const kl = i > 0 && D[k - 1] ? k - 1 : k,
          kr = i < nx - 1 && D[k + 1] ? k + 1 : k,
          kd = k - nx,
          ku = k + nx;
        const ux = P[kr * 3] - P[kl * 3],
          uz = P[kr * 3 + 2] - P[kl * 3 + 2],
          vx = P[ku * 3] - P[kd * 3],
          vy = 2 * STEP,
          vz = P[ku * 3 + 2] - P[kd * 3 + 2];
        let gx = -uz * vy,
          gy = uz * vx - ux * vz,
          gz = ux * vy;
        const gl = Math.hypot(gx, gy, gz) || 1;
        gx /= gl;
        gy /= gl;
        gz /= gl;
        //
        const sl = clamp((M[j * nx + ib] - M[j * nx + ia]) / ((ib - ia) * STEP || 1), -1.2, 1.2);
        let bx = Fr.NX[i] - Fr.NZ[i] * sl,
          bz = Fr.NZ[i] + Fr.NX[i] * sl;
        const bl = Math.hypot(bx, bz);
        bx /= bl;
        bz /= bl;
        const v = sv(wy),
          wet = TUNE.wet * sat(F.wet[site.k(x, z)]);
        const tilt = clamp((M[Math.max(1, j - 4) * nx + i] - M[Math.min(j1[i], j + 4) * nx + i]) / (8 * STEP), -1, 1);
        id[k] = O.v(
          x,
          wy,
          z,
          gx,
          gy,
          gz,
          wet,
          bx,
          0,
          bz,
          CRAG,
          255 * (0.85 + 0.15 * Lt.ao(x, wy, z, bx, bz)),
          255 * Math.max(0.75, sat(Lt.sky(x + bx * 5, z + bz * 5) * TUNE.sky)),
          128 + 127 * bz,
          TUNE.brk * S.brk[clamp(Math.round(v), 0, S.ny - 1) * S.n + clamp(Math.round(u), 0, S.n - 1)],
          255 * (0.35 + 0.65 * ss(0, 8, top[i] - wy)),
          128 + 63 * tilt,
          0,
          128 - 127 * bx,
          SW.u0 + u,
          SW.v0 + v,
        );
      }
    }
    for (let i = 0; i < nx - 1; i++)
      for (let j = Math.max(j0[i], j0[i + 1]); j < Math.min(j1[i], j1[i + 1]); j++) {
        const a = j * nx + i,
          b = a + 1,
          c2 = a + nx,
          d = c2 + 1;
        if (Math.abs(D[a] - D[d]) < Math.abs(D[b] - D[c2])) O.I.push(id[a], id[b], id[d], id[a], id[d], id[c2]);
        else O.I.push(id[a], id[b], id[c2], id[b], id[d], id[c2]);
      }
    const G = 6;
    for (let i = 0; i + G < nx; i += G)
      for (let j = 0; j + G < rows; j += G) {
        const jj = Math.max(j, j0[i], j0[i + G]),
          jt = Math.min(j + G, j1[i], j1[i + G]);
        if (jt <= jj) continue;
        const a = id[jj * nx + i],
          b = id[jj * nx + i + G],
          c2 = id[jt * nx + i],
          d = id[jt * nx + i + G];
        O.I2.push(a, b, d, a, d, c2);
      }
    const X2 = new Float32Array(nx),
      Z2 = new Float32Array(nx);
    for (let i = 0; i < nx; i++) {
      X2[i] = Fr.X[i] - Fr.NX[i] * OFF;
      Z2[i] = Fr.Z[i] - Fr.NZ[i] * OFF;
    }
    mine.push({
      Fr: { n: nx, step: STEP, X: X2, Z: Z2, NX: Fr.NX, NZ: Fr.NZ },
      nx,
      rows,
      D,
      j0,
      j1,
      Wl: { y0, reach: 50, ahead: 12 },
    });
  }
  covers.push(...mine);
  //
  let sd = 7311;
  const Rn = () => (sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296;
  const B = [];
  const put = (x, z, r) => {
    const [rx, ry, rh] = site.riverAt(z),
      e = Math.abs(x - rx) - rh;
    if (e < -7) return;
    let y = ground(x, z);
    if (y > FLOORY + 16) return;
    if (e < 2) y = Math.max(y, ry - r * 0.45);
    B.push(x, y + r * 0.15, z, r, Rn() * 6.28, (Rn() - 0.5) * 1.1, Rn(), (Rn() * 12) | 0);
  };
  const group = (x, z, big, n, spread) => {
    put(x, z, big);
    if (big > 3) put(x + big * 1.1, z + big * 0.5, big * 0.65);
    for (let i = 0; i < n; i++) {
      const a = Rn() * 6.28,
        d = spread * Math.pow(Rn(), 0.8) + big * 0.6;
      put(
        x + Math.cos(a) * d,
        z + Math.sin(a) * d * 0.8,
        0.6 + big * 0.45 * Math.pow(Rn(), 2.2) * (1 - (0.5 * d) / (spread + big)),
      );
    }
  };
  for (const [x, z, h, r] of PILES) {
    const [rx] = site.riverAt(z),
      sg = x < rx ? 1 : -1;
    group(x + sg * r * 0.25, z + r * 0.45, 2.2 + h * 0.22, Math.round(h * 5), r * 0.7);
    if (h > 9) group(x + sg * r * 0.75, z + r * 0.2, 3.2, 18, r * 0.4);
  }
  //
  for (const [z, sg, e, big, n] of [
    [50, -1, -1, 4.2, 14],
    [58, 1, 0, 3.6, 12],
    [66, -1, 1, 3.0, 10],
    [46, 1, -2, 3.0, 8],
  ]) {
    const [rx, , rh] = site.riverAt(z);
    group(rx + sg * (rh + e), z, big, n, 6);
  }
  cragStones(O, Float32Array.from(B), B.length / 8, Lt);
}
