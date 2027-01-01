import { clamp, sstep, mix, noise3, fbm3, noise2 } from './util.js';
import { VS } from './mesh.js';

export function columns(pos, tri, cell, pad, K = 4) {
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (let i = 0; i < pos.length; i += 3) {
    x0 = Math.min(x0, pos[i]);
    x1 = Math.max(x1, pos[i]);
    z0 = Math.min(z0, pos[i + 2]);
    z1 = Math.max(z1, pos[i + 2]);
  }
  x0 -= pad;
  z0 -= pad;
  x1 += pad;
  z1 += pad;
  const nx = Math.ceil((x1 - x0) / cell) + 1,
    nz = Math.ceil((z1 - z0) / cell) + 1,
    N = nx * nz;
  let cap = N * 3,
    hc = new Int32Array(cap),
    hy = new Float32Array(cap),
    hn = new Float32Array(cap),
    nh = 0;
  const push = (c, y, n) => {
    if (nh === cap) {
      cap *= 2;
      const a = new Int32Array(cap);
      a.set(hc);
      hc = a;
      const b = new Float32Array(cap);
      b.set(hy);
      hy = b;
      const d = new Float32Array(cap);
      d.set(hn);
      hn = d;
    }
    hc[nh] = c;
    hy[nh] = y;
    hn[nh] = n;
    nh++;
  };
  const top = new Float32Array(N).fill(-1e9),
    bot = new Float32Array(N).fill(1e9);
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3,
      b = tri[t + 1] * 3,
      c = tri[t + 2] * 3;
    const ax = pos[a],
      ay = pos[a + 1],
      az = pos[a + 2],
      bx = pos[b],
      by = pos[b + 1],
      bz = pos[b + 2],
      cx = pos[c],
      cy = pos[c + 1],
      cz = pos[c + 2];
    const ux = bx - ax,
      uy = by - ay,
      uz = bz - az,
      vx = cx - ax,
      vy = cy - ay,
      vz = cz - az;
    const fx = uy * vz - uz * vy,
      fy = uz * vx - ux * vz,
      fz = ux * vy - uy * vx,
      fl = Math.hypot(fx, fy, fz);
    if (fl < 1e-12) continue;
    const ny = fy / fl;
    const ia = Math.round((ax - x0) / cell),
      ka = Math.round((az - z0) / cell),
      ca = ka * nx + ia;
    if (ay > top[ca]) top[ca] = ay;
    if (ay < bot[ca]) bot[ca] = ay;
    const ar = ux * vz - uz * vx;
    if (Math.abs(ar) < 1e-12) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / cell)),
      i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / cell));
    const k0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / cell)),
      k1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / cell));
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const px = x0 + i * cell - ax,
          pz = z0 + k * cell - az;
        const w1 = (px * vz - pz * vx) / ar,
          w2 = (ux * pz - uz * px) / ar;
        if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
        const y = ay + uy * w1 + vy * w2,
          q = k * nx + i;
        if (y > top[q]) top[q] = y;
        if (y < bot[q]) bot[q] = y;
        push(q, y, ny);
      }
  }
  const cnt = new Int32Array(N + 1);
  for (let i = 0; i < nh; i++) cnt[hc[i] + 1]++;
  for (let i = 0; i < N; i++) cnt[i + 1] += cnt[i];
  const ord = new Int32Array(nh),
    fill = cnt.slice(0, N);
  for (let i = 0; i < nh; i++) ord[fill[hc[i]]++] = i;
  return { nx, nz, x0, z0, cell, top, bot, cnt, ord, hy, hn };
}

export function snowCaps(C, o = {}) {
  const { nx, nz, x0, z0, cell, cnt, ord, hy, hn, top } = C,
    N = nx * nz,
    K = 4;
  const H0 = o.depth ?? 0.18,
    minNy = o.minNy ?? 0.55,
    ground = o.ground || (() => -1e9),
    seed = o.seed || 0;
  const gap = Math.max(H0 * 1.5, cell * 3);
  const LY = new Float32Array(N * K).fill(-1e9),
    LN = new Float32Array(N * K),
    LC = new Float32Array(N * K),
    LCount = new Uint8Array(N);
  const tmp = [];
  for (let q = 0; q < N; q++) {
    const s = cnt[q],
      e = cnt[q + 1];
    if (s === e) continue;
    tmp.length = 0;
    for (let i = s; i < e; i++) tmp.push(ord[i]);
    tmp.sort((a, b) => hy[b] - hy[a]);
    let n = 0,
      last = 1e9,
      ceil = 1e9;
    const gx = x0 + (q % nx) * cell,
      gz = z0 + ((q / nx) | 0) * cell,
      g = ground(gx, gz);
    for (let i = 0; i < tmp.length && n < K; i++) {
      const y = hy[tmp[i]],
        ny = hn[tmp[i]];
      if (ny > 0.05) {
        if (last - y > gap || n === 0) {
          if (n > 0 && ceil - y < gap) {
            last = y;
            continue;
          }
          if (y < g - 0.02) break;
          LY[q * K + n] = y;
          LN[q * K + n] = ny;
          LC[q * K + n] = n === 0 ? 1e9 : ceil - y;
          n++;
          last = y;
          ceil = y;
        } else ((last = Math.min(last, y)), (ceil = Math.min(ceil, y)));
      } else {
        ceil = Math.min(ceil, y);
        if (n === 0) {
        }
      }
    }
    LCount[q] = n;
  }
  const tol = Math.max(cell * 1.3, 0.02);
  const nbOf = (q, l, dq) => {
    const y = LY[q * K + l],
      r = q + dq;
    let best = -1,
      bd = tol;
    for (let m = 0; m < LCount[r]; m++) {
      const d = Math.abs(LY[r * K + m] - y);
      if (d < bd) {
        bd = d;
        best = r * K + m;
      }
    }
    return best;
  };
  const D4 = [1, -1, nx, -nx];
  const NB = new Int32Array(N * K * 4).fill(-1),
    WALL = new Uint8Array(N * K);
  const inside = (q, d) => {
    const i = q % nx;
    return !((d === 1 && i === nx - 1) || (d === -1 && i === 0) || q + d < 0 || q + d >= N);
  };
  for (let q = 0; q < N; q++)
    for (let l = 0; l < LCount[q]; l++)
      for (let d = 0; d < 4; d++) if (inside(q, D4[d])) NB[(q * K + l) * 4 + d] = nbOf(q, l, D4[d]);
  let Y = LY.slice(),
    Y2 = new Float32Array(N * K);
  const act = [];
  for (let q = 0; q < N; q++) for (let l = 0; l < LCount[q]; l++) act.push(q * K + l);
  const smooth = (A, B, it) => {
    for (let t = 0; t < it; t++) {
      for (const i of act) {
        let s = A[i] * 2,
          w = 2;
        for (let d = 0; d < 4; d++) {
          const j = NB[i * 4 + d];
          if (j >= 0) {
            s += A[j];
            w++;
          }
        }
        B[i] = s / w;
      }
      for (const i of act) A[i] = B[i];
    }
  };
  smooth(Y, Y2, 3);
  const M = new Float32Array(N * K);
  const cover = o.cover ?? 1,
    ns = 1 / (o.noiseScale || Math.max(1, H0 * 8));
  const SH = o.uneven ? new Float32Array(N * K) : null;
  if (SH) {
    const rr = Math.max(2, Math.round((H0 * 3) / cell));
    for (const i of act) {
      const q = (i / K) | 0,
        qi = q % nx,
        qk = (q / nx) | 0;
      let s = 0;
      for (let a = 0; a < 8; a++) {
        const ii = Math.min(nx - 1, Math.max(0, qi + Math.round(Math.cos(a * 0.785) * rr))),
          kk = Math.min(nz - 1, Math.max(0, qk + Math.round(Math.sin(a * 0.785) * rr)));
        const t = top[kk * nx + ii];
        s += clamp((Math.max(t, Y[i] - H0 * 4) - Y[i]) / (H0 * 3), -1, 1);
      }
      SH[i] = s / 8;
    }
  }
  for (const i of act) {
    const q = (i / K) | 0,
      x = x0 + (q % nx) * cell,
      z = z0 + ((q / nx) | 0) * cell;
    const gx = NB[i * 4] >= 0 && NB[i * 4 + 1] >= 0 ? (Y[NB[i * 4]] - Y[NB[i * 4 + 1]]) / (2 * cell) : 0,
      gz = NB[i * 4 + 2] >= 0 && NB[i * 4 + 3] >= 0 ? (Y[NB[i * 4 + 2]] - Y[NB[i * 4 + 3]]) / (2 * cell) : 0;
    const ny = Math.min(1 / Math.sqrt(1 + gx * gx + gz * gz), LN[i] + 0.25);
    const nz_ = fbm3(x * ns + seed, Y[i] * ns, z * ns, 3);
    let m = sstep(minNy - 0.08, minNy + 0.12, ny + nz_ * 0.15);
    if (SH) {
      const big = fbm3(x * ns * 0.45 + seed * 3.1, 7.7, z * ns * 0.45, 2);
      m = sstep(minNy - 0.1, minNy + 0.1, ny + nz_ * 0.12 + Math.max(SH[i], -0.3) * 0.2);
      const brk = noise3(x * ns * 3.1 + seed, 1.9, z * ns * 3.1);
      m *= sstep(-0.06, 0.14, cover - 0.5 + 0.22 + big * 0.9 + nz_ * 1.0 + brk * 0.45 + Math.max(SH[i], -0.25) * 0.6);
    } else m *= sstep(-0.1, 0.25, cover - 0.5 + nz_ * 0.9 + 0.25);
    if (LC[i] < 1e8) m *= sstep(gap, gap * 6, LC[i]) * (SH ? 0.9 : 0.6);
    M[i] = m;
    for (let d = 0; d < 4; d++)
      if (NB[i * 4 + d] < 0 && inside(q, D4[d])) {
        const r = q + D4[d];
        if (top[r] > Y[i] + tol && C.bot[r] < Y[i] + tol) WALL[i] = 1;
      }
  }
  for (let it = 0; it < 2; it++) {
    for (const i of act) {
      let c = 0,
        n = 0;
      for (let d = 0; d < 4; d++) {
        const j = NB[i * 4 + d];
        if (j >= 0) {
          n++;
          if (M[j] >= 0.5) c++;
        }
      }
      Y2[i] = M[i];
      if (M[i] >= 0.5 && c <= 1 && n >= 2) Y2[i] = 0;
      else if (M[i] < 0.5 && c >= 3) Y2[i] = 0.6;
    }
    for (const i of act) M[i] = Y2[i];
  }
  const comps = [];
  {
    const seen = new Uint8Array(N * K),
      minA = Math.max(6, (o.minArea ?? H0 * H0 * 1.5) / (cell * cell));
    for (const i of act) {
      if (seen[i] || M[i] < 0.5) continue;
      const comp = [i];
      seen[i] = 1;
      for (let h = 0; h < comp.length; h++)
        for (let d = 0; d < 4; d++) {
          const j = NB[comp[h] * 4 + d];
          if (j >= 0 && !seen[j] && M[j] >= 0.5) {
            seen[j] = 1;
            comp.push(j);
          }
        }
      if (comp.length < minA) for (const j of comp) M[j] = 0;
      else comps.push(comp);
    }
  }
  const dist = new Float32Array(N * K).fill(1e9);
  let front = [];
  for (const i of act) {
    if (M[i] < 0.5) {
      dist[i] = 0;
      continue;
    }
    let edge = false;
    const q = (i / K) | 0;
    for (let d = 0; d < 4; d++) {
      const j = NB[i * 4 + d];
      if (j >= 0) {
        if (M[j] < 0.5) edge = true;
      } else if (inside(q, D4[d])) {
        const r = q + D4[d];
        if (!(top[r] > Y[i] + tol && C.bot[r] < Y[i] + tol)) edge = true;
      }
    }
    if (edge) {
      dist[i] = 0.5;
      front.push(i);
    }
  }
  const maxC = Math.ceil((H0 * 2.5) / cell) + 2;
  for (let it = 0; it < maxC && front.length; it++) {
    const nf = [];
    for (const i of front)
      for (let d = 0; d < 4; d++) {
        const j = NB[i * 4 + d];
        if (j >= 0 && dist[j] > dist[i] + 1) {
          dist[j] = dist[i] + 1;
          nf.push(j);
        }
      }
    front = nf;
  }
  if (o.minWidth)
    for (const comp of comps) {
      let mx = 0;
      for (const j of comp) if (dist[j] > mx) mx = dist[j];
      if (mx * cell < o.minWidth)
        for (const j of comp) {
          M[j] = 0;
          dist[j] = 0;
        }
    }
  const T = new Float32Array(N * K),
    we = H0 * (o.edgeW ?? 1.6);
  for (const i of act) {
    if (M[i] < 0.5) continue;
    const q = (i / K) | 0,
      x = x0 + (q % nx) * cell,
      z = z0 + ((q / nx) | 0) * cell;
    const u = Math.min(1, (dist[i] * cell) / we),
      prof = 1 - (1 - u) ** 4;
    const var_ = 0.75 + 0.5 * (fbm3(x * ns * 0.7, 3.3 + seed, z * ns * 0.7, 2) + 0.5);
    if (SH) {
      const v2 = clamp(
        0.95 +
          1.2 * fbm3(x * ns * 0.8, 3.3 + seed, z * ns * 0.8, 3) +
          0.3 * noise3(x * ns * 4, 5.1 + seed, z * ns * 4) +
          SH[i] * 0.8,
        0.3,
        1.7,
      );
      const uu = Math.min(1, (dist[i] * cell) / (we * (0.7 + 0.6 * v2)));
      T[i] = Math.min(H0 * v2 * (0.15 + 0.85 * uu * (2 - uu)) * (0.6 + 0.4 * M[i]), LC[i] * 0.5);
      continue;
    }
    T[i] = Math.min(H0 * var_ * (0.4 + 0.6 * prof) * (0.6 + 0.4 * M[i]), LC[i] * 0.5);
  }
  const S = new Float32Array(N * K);
  for (const i of act) S[i] = Y[i] + T[i];
  const sm = Math.max(2, Math.round(((H0 * (SH ? 0.5 : 0.8)) / cell) ** 2));
  for (let t = 0; t < Math.min(sm, 14); t++) {
    for (const i of act) {
      if (T[i] <= 0) {
        Y2[i] = S[i];
        continue;
      }
      let s = S[i] * 2,
        w = 2;
      for (let d = 0; d < 4; d++) {
        const j = NB[i * 4 + d];
        if (j >= 0 && T[j] > 0) {
          s += S[j];
          w++;
        }
      }
      Y2[i] = Math.max(s / w, LY[i] + T[i] * (t < 6 ? 0.5 : 0.3));
    }
    for (const i of act) S[i] = Y2[i];
  }
  const minT = SH ? H0 * 0.06 : Math.max(0.01, H0 * 0.12);
  const P = [],
    I = [],
    TH = [];
  const vid = new Int32Array(N * K).fill(-1);
  const has = (i) => i >= 0 && T[i] > minT;
  const X = (i) => x0 + (((i / K) | 0) % nx) * cell,
    Z = (i) => z0 + ((((i / K) | 0) / nx) | 0) * cell;
  const quads = [];
  const used = new Uint8Array(N * K);
  for (const i of act) {
    if (!has(i)) continue;
    const a = NB[i * 4],
      c = NB[i * 4 + 2];
    if (!has(a) || !has(c)) continue;
    let d = NB[a * 4 + 2];
    if (!has(d)) d = NB[c * 4];
    if (!has(d)) continue;
    quads.push(i, c, d, a);
    used[i] = used[a] = used[c] = used[d] = 1;
  }
  const lip = new Map();
  for (const i of act)
    if (used[i]) {
      vid[i] = P.length / 3;
      P.push(X(i), S[i], Z(i));
      TH.push(Math.max(0.005, S[i] - LY[i]));
    }
  const edgeCount = new Map();
  const key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
  for (let q = 0; q < quads.length; q += 4)
    for (let k = 0; k < 4; k++) {
      const kk = key(quads[q + k], quads[q + ((k + 1) % 4)]);
      edgeCount.set(kk, (edgeCount.get(kk) || 0) + 1);
    }
  const out = new Map();
  const bEdges = [];
  for (let q = 0; q < quads.length; q += 4) {
    const a = quads[q],
      c = quads[q + 1],
      d = quads[q + 2],
      b = quads[q + 3];
    I.push(vid[a], vid[c], vid[d], vid[a], vid[d], vid[b]);
    for (let k = 0; k < 4; k++) {
      const u = quads[q + k],
        v = quads[q + ((k + 1) % 4)];
      if (edgeCount.get(key(u, v)) !== 1) continue;
      bEdges.push(u, v);
      const ex = X(v) - X(u),
        ez = Z(v) - Z(u),
        ox = -ez,
        oz = ex;
      for (const w of [u, v]) {
        const o_ = out.get(w) || [0, 0];
        o_[0] += ox;
        o_[1] += oz;
        out.set(w, o_);
      }
    }
  }
  const over = o.lip ?? 0.45;
  const bnb = new Map();
  for (let e = 0; e < bEdges.length; e += 2) {
    const u = bEdges[e],
      v = bEdges[e + 1];
    (bnb.get(u) || bnb.set(u, []).get(u)).push(v);
    (bnb.get(v) || bnb.set(v, []).get(v)).push(u);
  }
  const BP = new Map();
  for (const [i] of out) {
    let hiY = LY[i];
    for (let d = 0; d < 4; d++) {
      const j = NB[i * 4 + d];
      if (j >= 0) hiY = Math.max(hiY, LY[j]);
    }
    const yt = Math.max(S[i], Math.min(hiY, LY[i] + cell * 0.5) + T[i] * 0.5);
    BP.set(i, [X(i), yt, Z(i), Math.max(T[i], yt - LY[i]), Math.min(LY[i], Y[i]), WALL[i]]);
  }
  for (let it = 0; it < (SH ? 6 : 16); it++) {
    const nx_ = new Map();
    for (const [i, p] of BP) {
      const L = bnb.get(i);
      if (!L || L.length !== 2) {
        nx_.set(i, p);
        continue;
      }
      const a = BP.get(L[0]),
        b = BP.get(L[1]);
      nx_.set(
        i,
        p.map((v, k) => v * 0.5 + (a[k] + b[k]) * 0.25),
      );
    }
    for (const [i, p] of nx_) BP.set(i, p);
  }
  for (let it = 0; it < 4; it++) {
    const nx_ = new Map();
    for (const [i, d] of out) {
      let x = d[0],
        z = d[1];
      const l0 = Math.hypot(x, z) || 1;
      x /= l0;
      z /= l0;
      for (const j of bnb.get(i) || []) {
        const q = out.get(j),
          l = Math.hypot(q[0], q[1]) || 1;
        x += q[0] / l;
        z += q[1] / l;
      }
      nx_.set(i, [x, z]);
    }
    for (const [i, d] of nx_) out.set(i, d);
  }
  for (const [i, d] of out) {
    const l = Math.hypot(d[0], d[1]) || 1,
      ox = d[0] / l,
      oz = d[1] / l;
    const [x, ytop, z, th, yb, wl] = BP.get(i);
    const vi = vid[i] * 3;
    P[vi] = x;
    P[vi + 1] = ytop;
    P[vi + 2] = z;
    const wq = 0.25 / H0,
      wob = 0.8 + 0.5 * noise3(x * wq + seed, yb * wq, z * wq);
    const wall = sstep(0.3, 0.8, wl);
    const ov = mix(Math.max(cell * 1.1, (th * over * 1.5 + H0 * 0.15 + cell * 0.6) * wob), cell * 1.2, wall),
      tuck = mix(0.55, 1, wall);
    const base = P.length / 3,
      tt = Math.max(th, ytop - yb);
    if (SH) {
      const o2 = mix(cell * (1.0 + 0.8 * wob), cell * 1.2, wall);
      P.push(x + ox * o2 * 0.5, ytop - tt * 0.35, z + oz * o2 * 0.5);
      TH.push(th * 0.6);
      P.push(x + ox * o2, yb + tt * 0.1, z + oz * o2);
      TH.push(th * 0.3);
      P.push(x + ox * o2 * 0.8, yb - Math.max(tt * 0.5, H0 * 0.25), z + oz * o2 * 0.8);
      TH.push(th * 0.1);
      lip.set(i, base);
      continue;
    }
    P.push(x + ox * ov * 0.7, ytop - tt * 0.18, z + oz * ov * 0.7);
    TH.push(th * 0.8);
    P.push(x + ox * ov, ytop - tt * 0.65, z + oz * ov);
    TH.push(th * 0.5);
    P.push(x + ox * ov * tuck, yb - tt * 0.6 - 0.01, z + oz * ov * tuck);
    TH.push(th * 0.2);
    lip.set(i, base);
  }
  for (let e = 0; e < bEdges.length; e += 2) {
    const u = bEdges[e],
      v = bEdges[e + 1];
    let a = vid[u],
      b = vid[v];
    for (let r = 0; r < 3; r++) {
      const a2 = lip.get(u) + r,
        b2 = lip.get(v) + r;
      I.push(a, a2, b2, a, b2, b);
      a = a2;
      b = b2;
    }
  }
  return { pos: new Float32Array(P), tri: new Uint32Array(I), thick: new Float32Array(TH) };
}

export function snowDrift(C, o = {}) {
  const { nx, nz, x0, z0, cell, top, bot } = C,
    N = nx * nz,
    ground = o.ground || (() => 0);
  const A = o.height ?? 0.3,
    R = o.reach ?? 1.0,
    wind = o.wind || [0.8, 0.6],
    seed = o.seed || 0;
  const foot = new Uint8Array(N),
    dist = new Float32Array(N).fill(1e9),
    src = new Int32Array(N).fill(-1);
  let any = false;
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const q = k * nx + i;
      if (top[q] < -1e8) continue;
      const g = ground(x0 + i * cell, z0 + k * cell);
      if (top[q] > g + 0.02 && bot[q] < g + A * 1.2) {
        foot[q] = 1;
        dist[q] = 0;
        src[q] = q;
        any = true;
      }
    }
  if (!any) return null;
  const pass = (i0, i1, di, k0, k1, dk, nb) => {
    for (let k = k0; k !== k1; k += dk)
      for (let i = i0; i !== i1; i += di) {
        const q = k * nx + i;
        for (const [a, b, w] of nb) {
          const ii = i + a,
            kk = k + b;
          if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) continue;
          const r = kk * nx + ii;
          if (dist[r] + w < dist[q]) {
            dist[q] = dist[r] + w;
            src[q] = src[r];
          }
        }
      }
  };
  pass(0, nx, 1, 0, nz, 1, [
    [-1, 0, 1],
    [0, -1, 1],
    [-1, -1, 1.414],
    [1, -1, 1.414],
  ]);
  pass(nx - 1, -1, -1, nz - 1, -1, -1, [
    [1, 0, 1],
    [0, 1, 1],
    [1, 1, 1.414],
    [-1, 1, 1.414],
  ]);
  const Hh = new Float32Array(N);
  const wl = Math.hypot(wind[0], wind[1]) || 1,
    wx = wind[0] / wl,
    wz = wind[1] / wl;
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const q = k * nx + i,
        x = x0 + i * cell,
        z = z0 + k * cell,
        s = src[q];
      const sx = x0 + (s % nx) * cell,
        sz = z0 + ((s / nx) | 0) * cell,
        d = Math.hypot(x - sx, z - sz);
      const g = ground(x, z),
        rockH = Math.max(0.05, top[s] - ground(sx, sz));
      const lee = d > 1e-6 ? ((x - sx) * wx + (z - sz) * wz) / d : 0;
      const n1 = fbm3(x / (R * 1.5) + seed, 1.7, z / (R * 1.5), 3);
      const reach = R * (1 + (o.lee ?? 0.45) * lee) * (0.9 + 0.35 * n1);
      const amp = Math.min(A, rockH * 0.45 + (o.fill ? 0.06 : 0.02)) * (0.85 + 0.35 * n1 + 0.2 * lee);
      const u = clamp(d / Math.max(reach, 1e-3));
      let h = amp * (1 - u) ** 2.2;
      h += amp * 0.06 * noise3((x / R) * 2, 7 + seed, (z / R) * 2) * (1 - u);
      const border = Math.min(i, k, nx - 1 - i, nz - 1 - k) * cell;
      h *= sstep(0, R * 0.3, border);
      Hh[q] = h - (o.sink ?? 0.04) * sstep(0.5, 1, u) - (u >= 1 ? 0.05 : 0);
      if (foot[q])
        Hh[q] = o.fill
          ? Math.min(A * 0.8, Math.max(0, top[q] - g) * 0.5 + 0.04)
          : Math.min(amp, Math.max(0, top[q] - g) + 0.0);
    }
  const T = new Float32Array(N);
  for (let it = 0; it < 5; it++) {
    for (let k = 1; k < nz - 1; k++)
      for (let i = 1; i < nx - 1; i++) {
        const q = k * nx + i;
        T[q] = (Hh[q] * 4 + Hh[q - 1] + Hh[q + 1] + Hh[q - nx] + Hh[q + nx]) / 8;
      }
    for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) Hh[k * nx + i] = T[k * nx + i];
  }
  if (o.fieldOnly) return { h: Hh, nx, nz, x0, z0, cell };
  const st = o.stride || 1,
    P = [],
    I = [],
    TH = [],
    id = new Int32Array(N).fill(-1);
  const V = (i, k) => {
    const q = k * nx + i;
    if (id[q] < 0) {
      id[q] = P.length / 3;
      const x = x0 + i * cell,
        z = z0 + k * cell;
      P.push(x, ground(x, z) + Hh[q], z);
      TH.push(Hh[q]);
    }
    return id[q];
  };
  for (let k = 0; k + st < nz; k += st)
    for (let i = 0; i + st < nx; i += st) {
      const q = k * nx + i,
        m = Math.max(Hh[q], Hh[q + st], Hh[q + st * nx], Hh[q + st * nx + st]);
      if (m < 0.004) continue;
      if (!o.fill && foot[q] && foot[q + st] && foot[q + st * nx] && foot[q + st * nx + st]) {
        const g = ground(x0 + i * cell, z0 + k * cell);
        if (Math.min(top[q], top[q + st], top[q + st * nx], top[q + st * nx + st]) - g > A * 1.5) continue;
      }
      const a = V(i, k),
        b = V(i + st, k),
        c = V(i, k + st),
        d = V(i + st, k + st);
      I.push(a, c, d, a, d, b);
    }
  return { pos: new Float32Array(P), tri: new Uint32Array(I), thick: new Float32Array(TH) };
}
