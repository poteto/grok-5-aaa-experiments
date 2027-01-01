import * as W from '../../layout.js';

export const WL = W.L?.water ?? -0.22;
const isPad = (e) => e > 6.99 && e < 7.99;
const isPetal = (E, v) => E[v * 4] === 4 && Math.abs(E[v * 4 + 1] - 0.3) < 2e-3 && E[v * 4 + 2] < 32;

function find(P, a) {
  while (P[a] !== a) {
    P[a] = P[P[a]];
    a = P[a];
  }
  return a;
}

export function readLilies(parts) {
  const pads = [],
    blooms = [],
    buds = [],
    crowns = [],
    cuts = new Map(),
    petals = [];
  let tris = 0;
  for (const p of parts) {
    const g = p.geometry;
    if (
      p.mat !== 'leaf' ||
      p.material ||
      p.instances ||
      p.far ||
      p.rig ||
      p.skin ||
      p.dynamic ||
      !g?.index ||
      !g.extra ||
      !g.uv ||
      !g.color ||
      g.skin
    )
      continue;
    const P = g.position,
      U = g.uv,
      E = g.extra,
      C = g.color,
      I = g.index,
      n = P.length / 3;
    let any = false;
    for (let v = 0; v < n; v++)
      if (isPad(E[v * 4]) && P[v * 3 + 1] < WL + 0.3) {
        any = true;
        break;
      }
    if (!any) continue;
    const kind = new Uint8Array(n),
      drop = new Uint8Array(n),
      U2 = new Int32Array(n).fill(-1);
    for (let v = 0; v < n; v++) {
      const y = P[v * 3 + 1];
      if (y > WL + 0.3) continue;
      if (isPad(E[v * 4])) {
        kind[v] = 1;
        drop[v] = 1;
        U2[v] = v;
      } else if (isPetal(E, v) && W.poolSD(P[v * 3], P[v * 3 + 2]) < 0.2) {
        kind[v] = 2;
        U2[v] = v;
      }
    }
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t];
      if (!kind[a]) continue;
      if (kind[a] === 1) tris++;
      const r = find(U2, a),
        b = find(U2, I[t + 1]);
      if (b !== r) U2[b] = r;
      const c = find(U2, I[t + 2]),
        r2 = find(U2, r);
      if (c !== r2) U2[c] = r2;
    }
    const groups = new Map();
    for (let v = 0; v < n; v++) {
      if (!kind[v]) continue;
      const r = find(U2, v);
      let G = groups.get(r);
      if (!G) groups.set(r, (G = []));
      G.push(v);
    }
    for (const G of groups.values()) {
      if (G.length < 4) continue;
      const v = G[0],
        e = E[v * 4];
      let cx = 0,
        cy = 0,
        cz = 0,
        lo = 1e9,
        hi = -1e9;
      for (const k of G) {
        cx += P[k * 3];
        cy += P[k * 3 + 1];
        cz += P[k * 3 + 2];
        lo = Math.min(lo, P[k * 3 + 1]);
        hi = Math.max(hi, P[k * 3 + 1]);
      }
      cx /= G.length;
      cy /= G.length;
      cz /= G.length;
      if (kind[v] === 1) {
        if (e > 7.93) {
          if (lo < WL - 0.1 && G.length >= 12) {
            let sx = 0,
              sz = 0,
              m = 0;
            for (const k of G)
              if (P[k * 3 + 1] < lo + 0.01) {
                sx += P[k * 3];
                sz += P[k * 3 + 2];
                m++;
              }
            sx /= m;
            sz /= m;
            const o = crowns.find((o) => Math.hypot(o.x - sx, o.z - sz) < 0.35);
            if (o) {
              o.x = (o.x * o.n + sx) / (o.n + 1);
              o.z = (o.z * o.n + sz) / (o.n + 1);
              o.n++;
            } else crowns.push({ x: sx, y: lo - WL, z: sz, n: 1 });
          }
          continue;
        }
        if (G.length < 60) continue;
        let c0 = -1;
        for (const k of G)
          if (Math.abs(U[k * 2] - 0.5) < 1e-4 && Math.abs(U[k * 2 + 1] - 0.5) < 1e-4) {
            c0 = k;
            break;
          }
        if (c0 < 0) continue;
        const x = P[c0 * 3],
          z = P[c0 * 3 + 2];
        let sc = 0,
          sn = 0,
          nn = 0,
          cr = 0,
          cg = 0,
          cb = 0,
          ao = 0,
          rim = 0,
          nr = 0;
        for (const k of G) {
          const b = U[k * 2] * 2 - 1,
            a = U[k * 2 + 1] * 2 - 1,
            dx = P[k * 3] - x,
            dz = P[k * 3 + 2] - z,
            q = a * a + b * b;
          sc += a * dx + b * dz;
          sn += a * dz - b * dx;
          nn += q;
          cr += C[k * 4];
          cg += C[k * 4 + 1];
          cb += C[k * 4 + 2];
          ao += C[k * 4 + 3];
          if (q > 0.99) {
            rim += Math.hypot(dx, dz);
            nr++;
          }
        }
        if (nn < 1e-6) continue;
        const m = G.length,
          R = nr > 8 ? rim / nr : Math.hypot(sc, sn) / nn;
        if (pads.some((o) => Math.abs(o.x - x) < 1e-4 && Math.abs(o.z - z) < 1e-4)) continue;
        pads.push({
          x,
          z,
          y: P[c0 * 3 + 1] - WL,
          top: hi - WL,
          R,
          yaw: Math.atan2(sn, sc),
          age: E[v * 4 + 1],
          wear: e - 7,
          rnd: E[v * 4 + 2] - Math.floor(E[v * 4 + 2]),
          col: Math.floor(E[v * 4 + 2]),
          rgb: [cr / m, cg / m, cb / m],
          ao: ao / m,
          wind: g.wind ? Array.from(g.wind.subarray(v * 4, v * 4 + 4)) : [0, 0, 0, 0.9],
          gen: p.gen,
          order: pads.length,
        });
        continue;
      }
      const tr = E[v * 4 + 3];
      if (Math.abs(tr - 0.35) < 2e-3 && G.length >= 30) {
        let r = 0;
        for (const k of G) r = Math.max(r, Math.hypot(P[k * 3] - cx, P[k * 3 + 2] - cz));
        blooms.push({ x: cx, z: cz, y: lo - WL, top: hi - WL, R: r / (0.24 * 1.15), ext: 0, n: 0 });
      } else if (Math.abs(tr - 0.3) < 2e-3 && G.length === 108)
        buds.push({ x: cx, z: cz, y: lo - WL, top: hi - WL, R: (hi - lo) / 1.3 / 2.8 });
      else petals.push({ x: cx, y: cy - WL, z: cz, lo: lo - WL, hi: hi - WL, G, P, sepal: Math.abs(tr - 0.3) < 2e-3 });
    }
    cuts.set(p, drop);
  }
  for (const q of petals) {
    let best = null,
      bd = 0.3;
    for (const b of blooms) {
      const d = Math.hypot(b.x - q.x, b.z - q.z);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    if (!best) continue;
    best.n++;
    for (let i = 0; i < q.G.length; i += 2) {
      const k = q.G[i];
      const d = Math.hypot(q.P[k * 3] - best.x, q.P[k * 3 + 2] - best.z);
      if (d > best.ext) best.ext = d;
    }
  }
  for (const b of blooms)
    if (b.ext > 0.03) b.R = b.ext / 1.3;
    else b.ext = b.R * 1.3;
  return { pads, blooms, buds, crowns, cuts, petals, tris };
}

export function strip(parts, cuts) {
  return parts.map((p) => {
    const drop = cuts.get(p);
    if (!drop) return p;
    const I = p.geometry.index,
      J = new Uint32Array(I.length);
    let n = 0;
    for (let t = 0; t < I.length; t += 3)
      if (!drop[I[t]]) {
        J[n++] = I[t];
        J[n++] = I[t + 1];
        J[n++] = I[t + 2];
      }
    return { ...p, geometry: { ...p.geometry, index: n ? J.slice(0, n) : new Uint32Array(3) }, bkWas: p.bkWas || p };
  });
}

export function readShore(parts, box, cell = 0.03) {
  const [x0, z0, x1, z1] = box,
    nx = Math.ceil((x1 - x0) / cell),
    nz = Math.ceil((z1 - z0) / cell),
    D = new Float32Array(nx * nz).fill(9);
  const mark = (x, z) => {
    const i = Math.floor((x - x0) / cell),
      j = Math.floor((z - z0) / cell);
    if (i >= 0 && j >= 0 && i < nx && j < nz) D[j * nx + i] = 0;
  };
  for (const p of parts) {
    const g = p.geometry;
    if (
      !g?.position ||
      !g.index ||
      p.far ||
      p.mat === 'water' ||
      p.mat === 'glass' ||
      /leaf|bloom|cut|blade/i.test(p.mat || '') ||
      /leaf|fol/i.test(p.material?.name || '')
    )
      continue;
    if (p.material?.giMode === 'foliage' || p.material?.translucentShadow) continue;
    const P = g.position,
      I = g.index,
      A = p.instances;
    if (!A) {
      let hit = false;
      for (let i = 0; i < P.length; i += 9)
        if (P[i] > x0 && P[i] < x1 && P[i + 2] > z0 && P[i + 2] < z1 && P[i + 1] < WL + 0.3) {
          hit = true;
          break;
        }
      if (!hit) continue;
    }
    for (let q = 0, nq = A ? A.length : 16; q < nq; q += 16) {
      if (
        A &&
        (A[q + 3] < x0 - 1 || A[q + 3] > x1 + 1 || A[q + 11] < z0 - 1 || A[q + 11] > z1 + 1 || A[q + 7] > WL + 1)
      )
        continue;
      const T = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (let t = 0; t < I.length; t += 3) {
        for (let k = 0; k < 3; k++) {
          const v = I[t + k] * 3,
            x = P[v],
            y = P[v + 1],
            z = P[v + 2];
          if (A) {
            T[k * 3] = A[q] * x + A[q + 1] * y + A[q + 2] * z + A[q + 3];
            T[k * 3 + 1] = A[q + 4] * x + A[q + 5] * y + A[q + 6] * z + A[q + 7];
            T[k * 3 + 2] = A[q + 8] * x + A[q + 9] * y + A[q + 10] * z + A[q + 11];
          } else {
            T[k * 3] = x;
            T[k * 3 + 1] = y;
            T[k * 3 + 2] = z;
          }
        }
        const hi = Math.max(T[1], T[4], T[7]) - WL,
          lo = Math.min(T[1], T[4], T[7]) - WL;
        if (hi < -0.02 || lo > 0.15) continue;
        if (
          Math.max(T[0], T[3], T[6]) < x0 ||
          Math.min(T[0], T[3], T[6]) > x1 ||
          Math.max(T[2], T[5], T[8]) < z0 ||
          Math.min(T[2], T[5], T[8]) > z1
        )
          continue;
        const L = Math.max(
            Math.hypot(T[3] - T[0], T[5] - T[2]),
            Math.hypot(T[6] - T[0], T[8] - T[2]),
            Math.hypot(T[6] - T[3], T[8] - T[5]),
          ),
          s = Math.min(24, 1 + Math.ceil(L / cell));
        for (let i = 0; i <= s; i++)
          for (let j = 0; j <= s - i; j++) {
            const u = i / s,
              w = j / s,
              y = T[1] + (T[4] - T[1]) * u + (T[7] - T[1]) * w - WL;
            if (y > -0.02 && y < 0.2)
              mark(T[0] + (T[3] - T[0]) * u + (T[6] - T[0]) * w, T[2] + (T[5] - T[2]) * u + (T[8] - T[2]) * w);
          }
      }
    }
  }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) if (W.poolSD(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell) > -0.06) D[j * nx + i] = 0;
  chamfer(D, nx, nz, cell);
  return (x, z) => {
    const i = Math.floor((x - x0) / cell),
      j = Math.floor((z - z0) / cell);
    return i < 0 || j < 0 || i >= nx || j >= nz ? 0 : D[j * nx + i];
  };
}

export function chamfer(D, nx, nz, c) {
  const d = c * 1.4142;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      let v = D[k];
      if (i) v = Math.min(v, D[k - 1] + c);
      if (j) {
        v = Math.min(v, D[k - nx] + c);
        if (i) v = Math.min(v, D[k - nx - 1] + d);
        if (i < nx - 1) v = Math.min(v, D[k - nx + 1] + d);
      }
      D[k] = v;
    }
  for (let j = nz - 1; j >= 0; j--)
    for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i;
      let v = D[k];
      if (i < nx - 1) v = Math.min(v, D[k + 1] + c);
      if (j < nz - 1) {
        v = Math.min(v, D[k + nx] + c);
        if (i < nx - 1) v = Math.min(v, D[k + nx + 1] + d);
        if (i) v = Math.min(v, D[k + nx - 1] + d);
      }
      D[k] = v;
    }
}
