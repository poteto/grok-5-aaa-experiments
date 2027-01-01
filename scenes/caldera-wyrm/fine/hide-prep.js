export const MAP = 1024,
  BIN = 256,
  PROBE = 128,
  PROF = 72;
const AT = 4096,
  PAD = 12,
  NV = 40,
  SF = 20;

export function prepHide(KS) {
  const B = KS?.bake;
  if (!B?.A?.corners || !B.scales || !B.V) return null;
  const A = B.A,
    V = B.V,
    D = B.scales,
    C = A.corners,
    CU = new Uint32Array(C.buffer, C.byteOffset, C.length),
    info = A.binfo,
    charts = A.charts;
  const N = MAP * MAP,
    S = MAP / AT;
  const map = new Uint32Array(N * 4),
    mapF = new Float32Array(map.buffer),
    pri = new Uint8Array(N).fill(9);
  const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
  const ch = new Float32Array(charts.length * 16 + PROF * 4);
  const ax = charts.map((c, i) => {
    const u = c.u,
      v = c.v,
      w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    ch.set(
      [
        u[0],
        u[1],
        u[2],
        1 / c.k,
        v[0],
        v[1],
        v[2],
        c.x0 - (c.ox + PAD) / c.k,
        w[0],
        w[1],
        w[2],
        c.y0 - (c.oy + PAD) / c.k,
        c.ox,
        c.oy,
        c.ox + c.w,
        c.oy + c.h,
      ],
      i * 16,
    );
    return w;
  });
  const f = new Float32Array(12);
  const FI = [3, 16, 18, 19, 21, 36, 11, 15, 26, 22, 37, 24];
  const DF = B.detail?.F,
    DS = B.detail?.SF;
  const ss = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let t = 0; t < info.length; t++) {
    const id = info[t] >> 2,
      dep = info[t] & 3,
      c = charts[id],
      w = ax[id],
      o = t * 9;
    const x0 = C[o] * S,
      y0 = C[o + 1] * S,
      x1 = C[o + 3] * S,
      y1 = C[o + 4] * S,
      x2 = C[o + 6] * S,
      y2 = C[o + 7] * S;
    const i0 = CU[o + 2] * NV,
      i1 = CU[o + 5] * NV,
      i2 = CU[o + 8] * NV;
    const den = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(den) < 1e-9) continue;
    const inv = 1 / den,
      e = 0.75;
    const ax0 = Math.max(Math.floor(Math.min(x0, x1, x2) - e), Math.ceil(c.ox * S)),
      ax1 = Math.min(Math.ceil(Math.max(x0, x1, x2) + e), Math.floor((c.ox + c.w) * S) - 1, MAP - 1);
    const ay0 = Math.max(Math.floor(Math.min(y0, y1, y2) - e), Math.ceil(c.oy * S)),
      ay1 = Math.min(Math.ceil(Math.max(y0, y1, y2) + e), Math.floor((c.oy + c.h) * S) - 1, MAP - 1);
    const d0 = V[i0] * w[0] + V[i0 + 1] * w[1] + V[i0 + 2] * w[2],
      d1 = V[i1] * w[0] + V[i1 + 1] * w[1] + V[i1 + 2] * w[2],
      d2 = V[i2] * w[0] + V[i2 + 1] * w[1] + V[i2 + 2] * w[2];
    let filled = false;
    for (let y = ay0; y <= ay1; y++)
      for (let x = ax0; x <= ax1; x++) {
        const px = x + 0.5 - x0,
          py = y + 0.5 - y0;
        let b = (px * (y2 - y0) - (x2 - x0) * py) * inv,
          cc = ((x1 - x0) * py - px * (y1 - y0)) * inv,
          a = 1 - b - cc;
        const inside = a >= 0 && b >= 0 && cc >= 0,
          rank = dep * 2 + (inside ? 0 : 1),
          k = y * MAP + x;
        if (rank >= pri[k]) continue;
        pri[k] = rank;
        if (!inside) {
          a = Math.max(a, 0);
          b = Math.max(b, 0);
          cc = Math.max(cc, 0);
          const s = 1 / (a + b + cc);
          a *= s;
          b *= s;
          cc *= s;
        }
        if (!filled) {
          for (let j = 0; j < 12; j++) f[j] = V[i0 + FI[j]];
          filled = true;
          const px_ = Math.abs(V[i0]),
            py_ = V[i0 + 1],
            pz_ = V[i0 + 2],
            vi = CU[o + 2] * 8;
          const arm = DF ? DF[vi + 6] : V[i0 + 27],
            leg = DF ? DF[vi + 7] : 0;
          const neck = ss(-7.9, -7.0, pz_) * ss(-2.4, -3.6, pz_) * ss(0.9, 0.2, f[11]);
          f[5] = Math.max(
            neck,
            f[5] * 1.5,
            0.8 * f[9],
            0.7 * leg * ss(-2.6, -1.6, py_) * ss(-0.2, -1.0, py_),
            0.6 * arm * ss(4.6, 3.8, px_) * ss(2.6, 3.4, px_),
          );
          f[11] = arm > 0.5 ? 1 : leg > 0.5 ? 0.5 : 0;
          if (DF) f[1] = Math.max(f[1], DF[vi + 1]);
        }
        let nx = V[i0 + 4] * a + V[i1 + 4] * b + V[i2 + 4] * cc,
          ny = V[i0 + 5] * a + V[i1 + 5] * b + V[i2 + 5] * cc,
          nz = V[i0 + 6] * a + V[i1 + 6] * b + V[i2 + 6] * cc;
        const l1 = 1 / (Math.abs(nx) + Math.abs(ny) + Math.abs(nz) || 1);
        nx *= l1;
        ny *= l1;
        nz *= l1;
        let ox = nx,
          oz = nz;
        if (ny < 0) {
          ox = (1 - Math.abs(nz)) * (nx >= 0 ? 1 : -1);
          oz = (1 - Math.abs(nx)) * (nz >= 0 ? 1 : -1);
        }
        const m = k * 4;
        mapF[m] = d0 * a + d1 * b + d2 * cc;
        map[m + 1] = (id + 1) | (b8(ox * 0.5 + 0.5) << 16) | (b8(oz * 0.5 + 0.5) << 24);
        map[m + 2] =
          b8(V[i0 + 10] * a + V[i1 + 10] * b + V[i2 + 10] * cc) | (b8(f[1]) << 8) | (b8(f[2]) << 16) | (b8(f[3]) << 24);
        map[m + 3] =
          b8(Math.max(f[4], f[10] * 1.3)) |
          (b8(Math.max(f[5], 0.6 * f[9])) << 8) |
          (b8(f[6]) << 16) |
          (b8(f[11]) << 24);
      }
  }
  {
    const lo = new Float32Array(PROF).fill(9),
      hi = new Float32Array(PROF).fill(-9),
      wd = new Float32Array(PROF);
    for (let i = 0; i < V.length / NV; i++) {
      const o = i * NV,
        ax = Math.abs(V[o]);
      if (ax > 2.6 || (DF ? DF[i * 8 + 6] + DF[i * 8 + 7] > 0.05 : V[o + 27] > 0.05)) continue;
      const k = Math.floor(((V[o + 2] + 11) / 27) * PROF);
      if (k < 0 || k >= PROF) continue;
      if (ax < 0.4) {
        lo[k] = Math.min(lo[k], V[o + 1]);
        hi[k] = Math.max(hi[k], V[o + 1]);
      }
      wd[k] = Math.max(wd[k], ax);
    }
    const fill = (A, bad) => {
      let last = -1;
      for (let k = 0; k < PROF; k++) {
        if (bad(A[k])) continue;
        if (last < 0) A.fill(A[k], 0, k);
        else for (let j = last + 1; j < k; j++) A[j] = A[last] + ((A[k] - A[last]) * (j - last)) / (k - last);
        last = k;
      }
      if (last < 0) A.fill(0);
      else A.fill(A[last], last);
      return A;
    };
    fill(lo, (v) => v > 8);
    fill(hi, (v) => v < -8);
    fill(wd, (v) => v <= 0);
    for (let k = 0; k < PROF; k++) {
      let l = 0,
        h = 0,
        w = 0,
        n = 0;
      for (let d = -2; d <= 2; d++) {
        const q = Math.min(PROF - 1, Math.max(0, k + d)),
          g = 3 - Math.abs(d);
        l += lo[q] * g;
        h += hi[q] * g;
        w += wd[q] * g;
        n += g;
      }
      ch.set([(l + h) / 2 / n, Math.max(0.1, (h - l) / 2 / n), Math.max(0.1, w / n), 0], charts.length * 16 + k * 4);
    }
  }
  const ns = D.length / SF,
    BS = AT / BIN;
  const cnt = new Uint32Array(BIN * BIN + 1);
  const bb = new Float32Array(charts.length * 6);
  for (let i = 0; i < charts.length; i++) bb.set([1e9, 1e9, 1e9, -1e9, -1e9, -1e9], i * 6);
  for (let y = 0; y < MAP; y += 2)
    for (let x = 0; x < MAP; x += 2) {
      const m = (y * MAP + x) * 4,
        id = (map[m + 1] & 0xffff) - 1;
      if (id < 0) continue;
      const o = id * 16,
        k = ch[o + 3],
        u = ((x + 0.5) / S) * k + ch[o + 7],
        v = ((y + 0.5) / S) * k + ch[o + 11],
        d = mapF[m];
      for (let j = 0; j < 3; j++) {
        const p = ch[o + j] * u + ch[o + 4 + j] * v + ch[o + 8 + j] * d;
        if (p < bb[id * 6 + j]) bb[id * 6 + j] = p;
        if (p > bb[id * 6 + 3 + j]) bb[id * 6 + 3 + j] = p;
      }
    }
  const G = new Map(),
    gk = (x, y, z) => ((x + 64) * 128 + (y + 64)) * 256 + (z + 128);
  for (let i = 0; i < ns; i++) {
    const q = i * SF;
    if (D[q + 3] < 0.004) continue;
    const k = gk(Math.floor(D[q] * 2), Math.floor(D[q + 1] * 2), Math.floor(D[q + 2] * 2));
    let l = G.get(k);
    if (!l) G.set(k, (l = []));
    l.push(i);
  }
  const pairs = [];
  charts.forEach((c, id) => {
    const o = id * 16,
      lo = bb.subarray(id * 6, id * 6 + 3),
      hi = bb.subarray(id * 6 + 3, id * 6 + 6);
    if (lo[0] > hi[0]) return;
    const w = ax[id];
    for (let gx = Math.floor((lo[0] - 0.3) * 2); gx <= Math.floor((hi[0] + 0.3) * 2); gx++)
      for (let gy = Math.floor((lo[1] - 0.3) * 2); gy <= Math.floor((hi[1] + 0.3) * 2); gy++)
        for (let gz = Math.floor((lo[2] - 0.3) * 2); gz <= Math.floor((hi[2] + 0.3) * 2); gz++) {
          const l = G.get(gk(gx, gy, gz));
          if (!l) continue;
          for (const i of l) {
            const q = i * SF,
              x = D[q],
              y = D[q + 1],
              z = D[q + 2];
            const u = (x * c.u[0] + y * c.u[1] + z * c.u[2] - ch[o + 7]) * c.k,
              v = (x * c.v[0] + y * c.v[1] + z * c.v[2] - ch[o + 11]) * c.k;
            const lim = Math.max(D[q + 3], D[q + 7]),
              r = (lim * (D[q + 12] === 3 ? 1.2 : 2.0) + 0.01) * c.k;
            if (u + r < c.ox || v + r < c.oy || u - r > c.ox + c.w || v - r > c.oy + c.h) continue;
            const mx = Math.min(MAP - 1, Math.max(0, Math.floor(Math.min(c.ox + c.w - 1, Math.max(c.ox, u)) * S))),
              my = Math.min(MAP - 1, Math.max(0, Math.floor(Math.min(c.oy + c.h - 1, Math.max(c.oy, v)) * S)));
            const m = (my * MAP + mx) * 4;
            if (
              (map[m + 1] & 0xffff) - 1 === id &&
              Math.abs(x * w[0] + y * w[1] + z * w[2] - mapF[m]) > lim * 1.8 + 0.12
            )
              continue;
            const bx0 = Math.max(0, Math.floor(Math.max(c.ox, u - r) / BS)),
              bx1 = Math.min(BIN - 1, Math.floor(Math.min(c.ox + c.w, u + r) / BS));
            const by0 = Math.max(0, Math.floor(Math.max(c.oy, v - r) / BS)),
              by1 = Math.min(BIN - 1, Math.floor(Math.min(c.oy + c.h, v + r) / BS));
            for (let by = by0; by <= by1; by++)
              for (let bx = bx0; bx <= bx1; bx++) {
                const k = by * BIN + bx;
                cnt[k + 1]++;
                pairs.push(k, i);
              }
          }
        }
  });
  for (let i = 0; i < BIN * BIN; i++) cnt[i + 1] += cnt[i];
  const bins = new Uint32Array(cnt.length + cnt[BIN * BIN]);
  bins.set(cnt);
  const fill = cnt.slice();
  for (let i = 0; i < pairs.length; i += 2) bins[cnt.length + fill[pairs[i]]++] = pairs[i + 1];
  const H = KS.meshes[0],
    P = new Map();
  const used = new Uint8Array(H.count);
  for (let i = 0; i < H.index.length; i++) used[H.index[i]] = 1;
  for (let i = 0; i < H.count; i++) {
    if (!used[i]) continue;
    const u = H.attr0[i * 4] * PROBE,
      v = H.attr0[i * 4 + 1] * PROBE,
      k = Math.min(PROBE - 1, v | 0) * PROBE + Math.min(PROBE - 1, u | 0);
    let p = P.get(k);
    if (!p) {
      P.set(
        k,
        (p = {
          k,
          n: 0,
          x: 0,
          y: 0,
          z: 0,
          nx: 0,
          ny: 0,
          nz: 0,
          ...lead(H, i),
          kd: charts[H.attr2[i * 4 + 2] | 0]?.k || 135,
          u0: 1e9,
          v0: 1e9,
          u1: -1e9,
          v1: -1e9,
        }),
      );
    }
    p.n++;
    p.x += H.pos[i * 3];
    p.y += H.pos[i * 3 + 1];
    p.z += H.pos[i * 3 + 2];
    p.nx += H.nrm[i * 3];
    p.ny += H.nrm[i * 3 + 1];
    p.nz += H.nrm[i * 3 + 2];
    p.u0 = Math.min(p.u0, u);
    p.v0 = Math.min(p.v0, v);
    p.u1 = Math.max(p.u1, u);
    p.v1 = Math.max(p.v1, v);
  }
  for (let t = 0; t < H.index.length; t += 3) {
    const a = H.index[t],
      b = H.index[t + 1],
      c = H.index[t + 2],
      U = H.attr0;
    const u0 = Math.min(U[a * 4], U[b * 4], U[c * 4]) * PROBE,
      u1 = Math.max(U[a * 4], U[b * 4], U[c * 4]) * PROBE,
      v0 = Math.min(U[a * 4 + 1], U[b * 4 + 1], U[c * 4 + 1]) * PROBE,
      v1 = Math.max(U[a * 4 + 1], U[b * 4 + 1], U[c * 4 + 1]) * PROBE;
    if ((u0 | 0) === (u1 | 0) && (v0 | 0) === (v1 | 0)) continue;
    for (let y = v0 | 0; y <= (v1 | 0); y++)
      for (let x = u0 | 0; x <= (u1 | 0); x++) {
        const k = y * PROBE + x;
        let p = P.get(k);
        if (!p) {
          P.set(
            k,
            (p = {
              k,
              n: 1,
              x: (H.pos[a * 3] + H.pos[b * 3] + H.pos[c * 3]) / 3,
              y: (H.pos[a * 3 + 1] + H.pos[b * 3 + 1] + H.pos[c * 3 + 1]) / 3,
              z: (H.pos[a * 3 + 2] + H.pos[b * 3 + 2] + H.pos[c * 3 + 2]) / 3,
              nx: H.nrm[a * 3],
              ny: H.nrm[a * 3 + 1],
              nz: H.nrm[a * 3 + 2],
              ...lead(H, a),
              kd: charts[H.attr2[a * 4 + 2] | 0]?.k || 135,
              u0: 1e9,
              v0: 1e9,
              u1: -1e9,
              v1: -1e9,
            }),
          );
        }
        p.u0 = Math.min(p.u0, Math.max(x, u0));
        p.v0 = Math.min(p.v0, Math.max(y, v0));
        p.u1 = Math.max(p.u1, Math.min(x + 1, u1));
        p.v1 = Math.max(p.v1, Math.min(y + 1, v1));
      }
  }
  const arr = [...P.values()].sort((a, b) => a.bone - b.bone || a.k - b.k);
  const probes = new Float32Array(arr.length * 12),
    dens = new Float32Array(arr.length),
    mix = new Float32Array(arr.length * 2);
  arr.forEach((p, i) => {
    mix[i * 2] = p.b2;
    mix[i * 2 + 1] = p.w2;
    dens[i] = Math.log2(p.kd / 135.39);
    const l = Math.hypot(p.nx, p.ny, p.nz) || 1;
    probes.set(
      [
        p.x / p.n,
        p.y / p.n,
        p.z / p.n,
        p.bone,
        p.nx / l,
        p.ny / l,
        p.nz / l,
        l / p.n,
        p.u0 / PROBE,
        p.v0 / PROBE,
        p.u1 / PROBE,
        p.v1 / PROBE,
      ],
      i * 12,
    );
  });
  return { map, charts: ch, bins, scales: pack(D, DS), probes, dens, mix };
}

function lead(H, i) {
  const W = H.weights,
    o = i * 4;
  let a = 0,
    b = -1;
  for (let j = 1; j < 4; j++) if (W[o + j] > W[o + a]) a = j;
  for (let j = 0; j < 4; j++) if (j !== a && (b < 0 || W[o + j] > W[o + b])) b = j;
  const s = W[o + a] + W[o + b] || 1;
  return { bone: H.bones[o + a], b2: H.bones[o + b], w2: W[o + b] / s };
}

function pack(D, DS) {
  const o = D.slice();
  for (let i = 0; i < o.length / SF; i++) o[i * SF + 18] = DS ? DS[i * 4] : 0;
  return o;
}
