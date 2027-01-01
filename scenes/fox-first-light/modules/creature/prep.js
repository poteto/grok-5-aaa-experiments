const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const F = new Float32Array(1),
  U = new Uint32Array(F.buffer);
function h16(v) {
  F[0] = v;
  const x = U[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | ((e << 10) + (((x & 0x7fffff) + 0x1000) >> 13));
}

export function packPoseForm(mesh, form) {
  const n = mesh.count || mesh.pos.length / 3,
    P = mesh.pos,
    I = mesh.index;
  const shapes = (form?.shapes || []).filter((s) => s?.delta?.length >= 3 * n).slice(0, 24);
  if (!shapes.length) return null;
  const G0 = new Float32Array(3 * n);
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t],
      b = 3 * I[t + 1],
      c = 3 * I[t + 2],
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    G0[a] += x;
    G0[a + 1] += y;
    G0[a + 2] += z;
    G0[b] += x;
    G0[b + 1] += y;
    G0[b + 2] += z;
    G0[c] += x;
    G0[c + 1] += y;
    G0[c + 2] += z;
  }
  const count = new Uint32Array(n + 1),
    keep = shapes.map((s) => {
      const D = s.delta,
        N = new Float32Array(3 * n),
        on = new Uint8Array(n),
        acc = new Float32Array(3 * n);
      const moved = (i) => D[i] || D[i + 1] || D[i + 2];
      for (let t = 0; t < I.length; t += 3) {
        const a = 3 * I[t],
          b = 3 * I[t + 1],
          c = 3 * I[t + 2];
        if (!(moved(a) || moved(b) || moved(c))) continue;
        let ux = P[b] - P[a],
          uy = P[b + 1] - P[a + 1],
          uz = P[b + 2] - P[a + 2],
          vx = P[c] - P[a],
          vy = P[c + 1] - P[a + 1],
          vz = P[c + 2] - P[a + 2];
        const x0 = uy * vz - uz * vy,
          y0 = uz * vx - ux * vz,
          z0 = ux * vy - uy * vx;
        ux += D[b] - D[a];
        uy += D[b + 1] - D[a + 1];
        uz += D[b + 2] - D[a + 2];
        vx += D[c] - D[a];
        vy += D[c + 1] - D[a + 1];
        vz += D[c + 2] - D[a + 2];
        const x = uy * vz - uz * vy - x0,
          y = uz * vx - ux * vz - y0,
          z = ux * vy - uy * vx - z0;
        acc[a] += x;
        acc[a + 1] += y;
        acc[a + 2] += z;
        acc[b] += x;
        acc[b + 1] += y;
        acc[b + 2] += z;
        acc[c] += x;
        acc[c + 1] += y;
        acc[c + 2] += z;
      }
      for (let v = 0; v < n; v++) {
        const i = 3 * v,
          d2 = D[i] ** 2 + D[i + 1] ** 2 + D[i + 2] ** 2;
        const l0 = Math.hypot(G0[i], G0[i + 1], G0[i + 2]);
        let dn = 0;
        if (l0 > 0 && (acc[i] || acc[i + 1] || acc[i + 2])) {
          const x = G0[i] + acc[i],
            y = G0[i + 1] + acc[i + 1],
            z = G0[i + 2] + acc[i + 2],
            l1 = Math.hypot(x, y, z) || 1;
          const sg = G0[i] * mesh.nrm[i] + G0[i + 1] * mesh.nrm[i + 1] + G0[i + 2] * mesh.nrm[i + 2] < 0 ? -1 : 1;
          N[i] = sg * (x / l1 - G0[i] / l0);
          N[i + 1] = sg * (y / l1 - G0[i + 1] / l0);
          N[i + 2] = sg * (z / l1 - G0[i + 2] / l0);
          dn = Math.abs(N[i]) + Math.abs(N[i + 1]) + Math.abs(N[i + 2]);
        }
        if (d2 > 4e-8 || dn > 0.08) {
          on[v] = 1;
          count[v + 1]++;
        }
      }
      return { D, N, on };
    });
  for (let v = 0; v < n; v++) count[v + 1] += count[v];
  const base = (n + 4) & ~3,
    out = new Uint32Array(base + 4 * count[n]),
    cur = count.slice();
  out.set(count);
  keep.forEach(({ D, N, on }, s) => {
    for (let v = 0; v < n; v++)
      if (on[v]) {
        const o = base + 4 * cur[v]++,
          i = 3 * v;
        out[o] = s;
        out[o + 1] = (h16(D[i]) | (h16(D[i + 1]) << 16)) >>> 0;
        out[o + 2] = (h16(D[i + 2]) | (h16(N[i]) << 16)) >>> 0;
        out[o + 3] = (h16(N[i + 1]) | (h16(N[i + 2]) << 16)) >>> 0;
      }
  });
  return {
    data: out,
    count: shapes.length,
    base,
    driver: form.driver ?? null,
    names: shapes.map((s) => s.name || ''),
    entries: count[n],
    index: shapes.map((s) => form.shapes.indexOf(s)),
  };
}

export function followField(spec, D, nb, reach = 0.045) {
  const m = spec.mesh,
    P = m.pos,
    N = m.nrm,
    C = m.comb,
    n = nb.length,
    B = spec.bones,
    out = new Uint32Array(n);
  for (let v = 0; v < n; v++) out[v] = v;
  if (!C) return out;
  const part = B.map((b) =>
    /^tail/.test(b.name)
      ? 2
      : /^(pelvis|spine|chest|neck)|_scap/.test(b.name)
        ? 1
        : /^[FH][RL]_/.test(b.name)
          ? 3 + ['FR', 'FL', 'HR', 'HL'].indexOf(b.name.slice(0, 2))
          : 0,
  );
  const ok = (a, b) => a && b && (a === b || (a <= 2 && b <= 2));
  const cell = 0.008,
    key = (x, y, z) =>
      ((Math.floor(x / cell) + 512) * 1024 + Math.floor(y / cell) + 512) * 1024 + Math.floor(z / cell) + 512,
    G = new Map();
  for (let v = 0; v < n; v++) {
    if (!part[nb[v]] || !(D[v] > 0.012) || Math.round(m.mat[4 * v]) !== 0) continue;
    const k = key(P[3 * v], P[3 * v + 1], P[3 * v + 2]);
    if (!G.has(k)) G.set(k, v);
  }
  for (let v = 0; v < n; v++) {
    const i = 3 * v,
      a = part[nb[v]];
    if (!a || !(D[v] > 0.012)) continue;
    for (let s = reach; s > 0.012; s *= 0.6) {
      let best = -1,
        bd = 1e9;
      for (const dn of [0.004, 0.014, -0.006]) {
        const x = P[i] + C[i] * s - N[i] * dn,
          y = P[i + 1] + C[i + 1] * s - N[i + 1] * dn,
          z = P[i + 2] + C[i + 2] * s - N[i + 2] * dn;
        for (let q = 0; q < 8; q++) {
          const w = G.get(
            key(x + (q & 1 ? 0.5 : -0.5) * cell, y + (q & 2 ? 0.5 : -0.5) * cell, z + (q & 4 ? 0.5 : -0.5) * cell),
          );
          if (w === undefined || w === v) continue;
          const j = 3 * w;
          if (!ok(a, part[nb[w]]) || N[i] * N[j] + N[i + 1] * N[j + 1] + N[i + 2] * N[j + 2] < 0.3) continue;
          const d = (P[j] - x) ** 2 + (P[j + 1] - y) ** 2 + (P[j + 2] - z) ** 2 + dn * dn * 0.5;
          if (d < bd) {
            bd = d;
            best = w;
          }
        }
      }
      if (best >= 0) {
        out[v] = best;
        break;
      }
    }
  }
  return out;
}

export function snowField(spec) {
  const E = spec.eyes || [],
    nz = spec.nose?.center || spec.marks.nose,
    nr = spec.nose?.size || 0.02;
  const ec = E.length ? [0, 1, 2].map((k) => E.reduce((a, e) => a + e.center[k], 0) / E.length) : spec.marks.head;
  let ax = [nz[0] - ec[0], nz[1] - ec[1], nz[2] - ec[2]];
  const L = Math.hypot(...ax) || 0.09;
  ax = ax.map((v) => v / L);
  const h = (x, y, z) => {
    let k = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    k = Math.imul(k ^ (k >>> 15), 0x2c1b3c6d);
    k = Math.imul(k ^ (k >>> 12), 0x297a2d39);
    return ((k ^ (k >>> 15)) >>> 0) / 4294967296;
  };
  const vn = (x, y, z) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z),
      a = ss(0, 1, x - i),
      b = ss(0, 1, y - j),
      c = ss(0, 1, z - k),
      l = (p, q, t) => p + (q - p) * t;
    return l(
      l(l(h(i, j, k), h(i + 1, j, k), a), l(h(i, j + 1, k), h(i + 1, j + 1, k), a), b),
      l(l(h(i, j, k + 1), h(i + 1, j, k + 1), a), l(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), a), b),
      c,
    );
  };
  return (x, y, z, up) => {
    const dx = x - ec[0],
      dy = y - ec[1],
      dz = z - ec[2],
      u = (dx * ax[0] + dy * ax[1] + dz * ax[2]) / L;
    let w = ss(-1.3, -0.5, u) * (0.65 + 0.35 * ss(-0.6, 0.6, u)) * (0.45 + 0.55 * ss(-0.7, 0.4, up));
    if (w <= 0) return 0;
    for (const e of E)
      w *= ss(e.radius * 1.5, e.radius * 2.6, Math.hypot(x - e.center[0], y - e.center[1], z - e.center[2]));
    w *= ss(nr * 1.1, nr * 2.2, Math.hypot(x - nz[0], y - nz[1], z - nz[2]));
    if (w <= 0) return 0;
    const q = 0.65 * vn(x * 55 + 40, y * 70 + 40, z * 70 + 40) + 0.35 * vn(x * 170 + 90, y * 200 + 90, z * 200 + 90);
    return Math.min(1, w * ss(0.33, 0.72, q) * 1.25);
  };
}

export function buildProxy(rest, mesh, dom, B) {
  const n = dom.length,
    I = mesh.index,
    map = new Int32Array(n),
    cells = new Map(),
    rep = [],
    sum = [];
  const grp = B.map((b) =>
    /^[FH][RL]/.test(b.name) ? b.name[0] + b.name[1] : /^ear/.test(b.name) ? b.name.slice(0, 4) : '',
  );
  for (let v = 0; v < n; v++) {
    const o = 20 * v,
      reg = rest[o + 15],
      g = grp[dom[v]],
      c =
        reg === 7 || reg === 8 || (g && grp[dom[v]][0] !== 'e' && reg === 9)
          ? 0.006
          : reg === 1 || reg === 6 || reg === 3 || g
            ? 0.009
            : 0.014;
    const ax = Math.abs(rest[o + 4]),
      ay = Math.abs(rest[o + 5]),
      az = Math.abs(rest[o + 6]),
      f = ax > ay && ax > az ? +(rest[o + 4] > 0) : ay > az ? 2 + (rest[o + 5] > 0) : 4 + (rest[o + 6] > 0);
    const key = `${g}${reg}/${f >> 1 === (reg === 2 || reg === 10 ? 0 : 2) ? f : 9}/${Math.floor(rest[o] / c)},${Math.floor(rest[o + 1] / c)},${Math.floor(rest[o + 2] / c)}`;
    let k = cells.get(key);
    if (k === undefined) {
      k = rep.length;
      cells.set(key, k);
      rep.push(v);
      sum.push([0, 0, 0, 0, 0, 0, 0]);
    }
    map[v] = k;
    const s = sum[k];
    s[0] += rest[o];
    s[1] += rest[o + 1];
    s[2] += rest[o + 2];
    s[3] += rest[o + 4];
    s[4] += rest[o + 5];
    s[5] += rest[o + 6];
    s[6]++;
  }
  const m = rep.length,
    data = new Float32Array(20 * m),
    skinIndex = new Uint16Array(4 * m),
    skinWeight = new Float32Array(4 * m),
    tris = [];
  rep.forEach((v, k) => {
    const o = 20 * k,
      s = sum[k];
    data.set(rest.subarray(20 * v, 20 * v + 20), o);
    const l = Math.hypot(s[3], s[4], s[5]) || 1;
    for (let e = 0; e < 3; e++) {
      data[o + e] = s[e] / s[6];
      data[o + 4 + e] = s[3 + e] / l;
    }
    const ord = [0, 1, 2, 3].sort((a, b) => mesh.boneW[4 * v + b] - mesh.boneW[4 * v + a]),
      ws = ord.reduce((a, j) => a + mesh.boneW[4 * v + j], 0) || 1;
    ord.forEach((j, i) => {
      skinIndex[4 * k + i] = mesh.boneIdx[4 * v + j];
      skinWeight[4 * k + i] = mesh.boneW[4 * v + j] / ws;
    });
  });
  for (let t = 0; t < I.length; t += 3) {
    const a = map[I[t]],
      b = map[I[t + 1]],
      c = map[I[t + 2]];
    if (a !== b && b !== c && a !== c) tris.push(a, b, c);
  }
  return { vertexCount: m, data, skinIndex, skinWeight, indices: Uint32Array.from(tris) };
}

export function buildTufts(C, K, idx, dom, B, order) {
  const grp = B.map((b) =>
    /^[FH][RL]_/.test(b.name) && !/scap/.test(b.name)
      ? 1 + ['FR', 'FL', 'HR', 'HL'].indexOf(b.name.slice(0, 2))
      : /^ear|^eye/.test(b.name)
        ? 9
        : /^(head|jaw)/.test(b.name)
          ? 6
          : 0,
  );
  const cell = 0.03,
    G = new Map(),
    L = [],
    of = new Uint32Array(C ? C.count : 0);
  for (let s = 0; s < of.length; s++) {
    const r = 3 * K * s,
      b = dom[idx[3 * C.tri[s]]],
      nx = C.nrm[3 * s],
      ny = C.nrm[3 * s + 1],
      nz = C.nrm[3 * s + 2];
    const ax = Math.abs(nx),
      ay = Math.abs(ny),
      az = Math.abs(nz),
      f = ax > ay && ax > az ? +(nx > 0) : ay > az ? 2 + (ny > 0) : 4 + (nz > 0);
    const k =
      ((Math.floor(C.pos[r] / cell) + 128) * 256 * 256 +
        (Math.floor(C.pos[r + 1] / cell) + 128) * 256 +
        Math.floor(C.pos[r + 2] / cell) +
        128) *
        64 +
      grp[b] * 6 +
      f;
    let q = G.get(k);
    if (q === undefined) {
      q = L.length;
      G.set(k, q);
      L.push({ bone: b, c: [0, 0, 0], n: [0, 0, 0], o: [0, 0, 0], w: 0 });
    }
    const T = L[q],
      e = r + 3 * (K - 1);
    for (let j = 0; j < 3; j++) {
      T.c[j] += C.pos[r + j];
      T.n[j] += C.nrm[3 * s + j];
      T.o[j] += C.pos[e + j] - C.pos[r + j];
    }
    T.w++;
    of[s] = q;
  }
  const tufts = L.map((T) => {
    const l = Math.hypot(...T.n) || 1,
      normal = T.n.map((v) => v / l),
      root = T.c.map((v) => v / T.w),
      o = T.o.map((v) => v / T.w);
    return {
      bone: T.bone,
      root,
      tip: root.map((v, j) => v + o[j]),
      normal,
      loft: Math.max(0.006, o[0] * normal[0] + o[1] * normal[1] + o[2] * normal[2], 0.4 * Math.hypot(...o)),
    };
  });
  return { tufts, of: Uint32Array.from(order, (s) => of[s]) };
}
