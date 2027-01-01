function pieces(g, mine) {
  const I = g.index,
    P = g.position,
    n = P.length / 3,
    par = new Int32Array(n).fill(-1);
  const f = (i) => {
    while (par[i] !== i) {
      par[i] = par[par[i]];
      i = par[i];
    }
    return i;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (!mine(a)) continue;
    if (par[a] < 0) par[a] = a;
    if (par[b] < 0) par[b] = b;
    if (par[c] < 0) par[c] = c;
    const ra = f(a);
    par[f(b)] = ra;
    par[f(c)] = ra;
  }
  const at = new Int32Array(n).fill(-1),
    out = [];
  for (let i = 0; i < n; i++) {
    if (par[i] < 0) continue;
    const r = f(i);
    let k = at[r];
    if (k < 0) {
      k = at[r] = out.length;
      out.push({ vs: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] });
    }
    const c = out[k];
    c.vs.push(i);
    for (let j = 0; j < 3; j++) {
      const v = P[i * 3 + j];
      if (v < c.lo[j]) c.lo[j] = v;
      if (v > c.hi[j]) c.hi[j] = v;
    }
  }
  for (const c of out) c.len = Math.hypot(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]);
  return { out };
}

const PROP = /^props-dressA-core-/;
const CELL = 0.04,
  PAD = 0.02;
const key = (i, j) => (i + 2048) * 4096 + j + 2048;
const ci = (v) => Math.floor(v / CELL);

function sample(g, f, step = CELL * 0.7) {
  const P = g.position,
    I = g.index;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const l = Math.max(
      Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]),
      Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]),
      Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2]),
    );
    const n = Math.max(1, Math.min(30, Math.ceil(l / step)));
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const u = i / n,
          v = j / n;
        f(
          P[a] + u * (P[b] - P[a]) + v * (P[c] - P[a]),
          P[a + 1] + u * (P[b + 1] - P[a + 1]) + v * (P[c + 1] - P[a + 1]),
          P[a + 2] + u * (P[b + 2] - P[a + 2]) + v * (P[c + 2] - P[a + 2]),
        );
      }
  }
}

function volumes(props) {
  const cols = new Map();
  for (const p of props) {
    if (p.mat === 'soil') continue;
    sample(p.geometry, (x, y, z) => {
      if (y > 1.3) return;
      const i = ci(x),
        j = ci(z),
        k = key(i, j);
      let c = cols.get(k);
      if (!c) cols.set(k, (c = { i, j, lo: y, hi: y }));
      else {
        if (y < c.lo) c.lo = y;
        if (y > c.hi) c.hi = y;
      }
    });
  }
  for (const p of props)
    if (p.mat === 'soil')
      sample(p.geometry, (x, y, z) => {
        const c = cols.get(key(ci(x), ci(z)));
        if (c && y > c.hi && y < 1.3) c.hi = y;
      });
  const seen = new Set(),
    solid = new Map();
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9,
    top = 0;
  for (const c of cols.values()) {
    if (seen.has(c)) continue;
    const G = [c];
    seen.add(c);
    for (let q = 0; q < G.length; q++)
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const d = cols.get(key(G[q].i + a, G[q].j + b));
          if (d && !seen.has(d)) {
            seen.add(d);
            G.push(d);
          }
        }
    let lo = 1e9,
      i0 = 1e9,
      i1 = -1e9,
      j0 = 1e9,
      j1 = -1e9;
    for (const d of G) {
      lo = Math.min(lo, d.lo);
      i0 = Math.min(i0, d.i);
      i1 = Math.max(i1, d.i);
      j0 = Math.min(j0, d.j);
      j1 = Math.max(j1, d.j);
    }
    if (lo > 0.08 || G.length < 6) continue;
    i0--;
    j0--;
    const W = i1 - i0 + 2,
      H = j1 - j0 + 2,
      M = new Array(W * H).fill(null),
      out = new Uint8Array(W * H);
    for (const d of G) M[(d.i - i0) * H + d.j - j0] = d;
    const st = [0];
    out[0] = 1;
    while (st.length) {
      const q = st.pop(),
        u = (q / H) | 0,
        v = q % H;
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const s = u + a,
          t = v + b;
        if (s < 0 || t < 0 || s >= W || t >= H) continue;
        const r = s * H + t;
        if (!out[r] && !M[r]) {
          out[r] = 1;
          st.push(r);
        }
      }
    }
    for (let u = 1; u < W - 1; u++)
      for (let v = 1; v < H - 1; v++) {
        const q = u * H + v;
        if (M[q] || out[q]) continue;
        let l = -1e9,
          h = 1e9;
        for (const [a, b] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          let s = u,
            t = v;
          while (!M[s * H + t]) {
            s += a;
            t += b;
          }
          const d = M[s * H + t];
          l = Math.max(l, d.lo);
          h = Math.min(h, d.hi);
        }
        G.push({ i: u + i0, j: v + j0, lo: l, hi: Math.max(l, h) });
      }
    for (const d of G) {
      if (d.hi - lo < 0.06) continue;
      solid.set(key(d.i, d.j), [d.lo < 0.12 ? -1 : d.lo, d.hi]);
      x0 = Math.min(x0, d.i * CELL);
      x1 = Math.max(x1, d.i * CELL + CELL);
      z0 = Math.min(z0, d.j * CELL);
      z1 = Math.max(z1, d.j * CELL + CELL);
      top = Math.max(top, d.hi);
    }
  }
  if (!solid.size) return null;
  const near = (x, z, r) => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r;
  const inside = (x, y, z) => {
    if (y > top + PAD || !near(x, z, 0)) return false;
    const s = solid.get(key(ci(x), ci(z)));
    return !!s && y > s[0] - PAD && y < s[1] + PAD;
  };
  return { near, inside, size: solid.size };
}

function around(parts, x, y, z, r) {
  const C = 0.04,
    cells = new Set(),
    k3 = (a, b, c) => (Math.floor(a / C) + 2048) * 1.7e7 + (Math.floor(b / C) + 2048) * 4096 + Math.floor(c / C) + 2048;
  for (const p of parts) {
    const g = p.geometry;
    if (
      p.instances ||
      !g?.index ||
      p.far ||
      /^props-dressA/.test(p.name || '') ||
      !/^(arch|frame|wing|props|fountain)$/.test(p.gen || '') ||
      /soil|pave|glass|water/.test(p.mat || '')
    )
      continue;
    const P = g.position,
      I = g.index,
      J = [];
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      if (
        Math.max(P[a], P[b], P[c]) < x - r ||
        Math.min(P[a], P[b], P[c]) > x + r ||
        Math.max(P[a + 2], P[b + 2], P[c + 2]) < z - r ||
        Math.min(P[a + 2], P[b + 2], P[c + 2]) > z + r ||
        Math.max(P[a + 1], P[b + 1], P[c + 1]) < y + 0.1 ||
        Math.min(P[a + 1], P[b + 1], P[c + 1]) > y + r
      )
        continue;
      J.push(I[t], I[t + 1], I[t + 2]);
    }
    if (J.length)
      sample(
        { position: P, index: J },
        (a, b, c) => {
          if (b > y + 0.1 && Math.abs(a - x) < r && Math.abs(c - z) < r) cells.add(k3(a, b, c));
        },
        C,
      );
  }
  return (a, b, c) => cells.has(k3(a, b, c));
}

const xf = (M, m, P, v, o) => {
  for (let k = 0; k < 3; k++)
    o[k] = M[m + k * 4] * P[v] + M[m + k * 4 + 1] * P[v + 1] + M[m + k * 4 + 2] * P[v + 2] + M[m + k * 4 + 3];
  return o;
};

function clearPlants(parts, V, was, stats) {
  const out = [],
    o = [0, 0, 0];
  const keep = (p, q) => {
    was.set(q.instances || q.geometry, p);
    return q;
  };
  const lose = (p) => (was.lost ||= []).push(p);
  for (const p of parts) {
    const g = p.geometry;
    const litter = p.meta?.soilA === 1,
      plant =
        !!p.instances &&
        (p.gen === 'understory' || (p.gen === 'detail' && p.mat === 'leaf')) &&
        !p.rig &&
        !p.keep &&
        !p.skin;
    if (!g?.index || !g.position || !(litter || plant)) {
      out.push(p);
      continue;
    }
    const P = g.position;
    if (p.instances) {
      const M0 = p.instances;
      let M = null,
        R = -1;
      const drop = new Set();
      for (let m = 0; m < M0.length; m += 16) {
        const x = M0[m + 3],
          z = M0[m + 11];
        if (R < 0) {
          R = 0;
          for (let v = 0; v < P.length; v += 3) R = Math.max(R, Math.hypot(P[v], P[v + 1], P[v + 2]));
        }
        const sc = Math.hypot(M0[m], M0[m + 4], M0[m + 8]);
        if (sc < 1e-4 || !V.near(x, z, R * sc)) continue;
        const count = (A, test, stop = 1e9) => {
          let n = 0;
          for (let v = 0; v < P.length; v += 3) {
            xf(A, 0, P, v, o);
            if (test(o[0], o[1], o[2]) && ++n >= stop) break;
          }
          return n;
        };
        const A0 = M0.subarray(m, m + 16);
        if (count(A0, V.inside, 4) < (litter ? 1 : 4)) continue;
        M ||= M0.slice();
        if (litter) {
          drop.add(m);
          stats.removed++;
          continue;
        }
        const wall = around(parts, x, A0[7], z, R * sc),
          h0 = count(A0, wall);
        let best = null;
        for (const s of [1, 0.92, 0.85, 0.75]) {
          for (let d = 0; d <= 180 && !best; d += 15)
            for (const sg of d && d < 180 ? [1, -1] : [1]) {
              const a = (sg * d * Math.PI) / 180,
                c = Math.cos(a) * s,
                n = Math.sin(a) * s,
                A = A0.slice();
              for (let k = 0; k < 3; k++) {
                const X = A0[k],
                  Z = A0[8 + k];
                A[k] = X * c - Z * n;
                A[4 + k] = A0[4 + k] * s;
                A[8 + k] = X * n + Z * c;
              }
              if (!count(A, V.inside, 1) && count(A, wall, h0 + 1) <= h0) {
                best = A;
                break;
              }
            }
          if (best) break;
        }
        if (best) {
          M.set(best, m);
          stats.turned++;
        } else {
          drop.add(m);
          stats.removed++;
        }
      }
      if (!M) {
        out.push(p);
        continue;
      }
      if (drop.size) {
        let n = 0;
        for (let m = 0; m < M.length; m += 16)
          if (!drop.has(m)) {
            M.copyWithin(n, m, m + 16);
            n += 16;
          }
        M = M.slice(0, n);
      }
      if (M.length) out.push(keep(p, drop.size ? { ...p, instances: M, perf: undefined } : { ...p, instances: M }));
      else lose(p);
      continue;
    }
    const I = g.index,
      J = [],
      cut = new Uint8Array(P.length / 3);
    let any = false;
    for (let t = 0; t < I.length; t += 3) {
      const v = I[t] * 3;
      if (V.near(P[v], P[v + 2], 0.4)) J.push(I[t], I[t + 1], I[t + 2]);
    }
    if (J.length)
      for (const c of pieces({ position: P, index: J }, () => true).out)
        if (c.vs.some((v) => V.inside(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]))) {
          any = true;
          stats.removed++;
          for (const v of c.vs) cut[v] = 1;
        }
    if (!any) {
      out.push(p);
      continue;
    }
    const K = [];
    for (let t = 0; t < I.length; t += 3) if (!cut[I[t]]) K.push(I[t], I[t + 1], I[t + 2]);
    if (K.length) out.push(keep(p, { ...p, geometry: { ...g, index: Uint32Array.from(K) }, perf: undefined }));
    else lose(p);
  }
  return out;
}

function clearSprays(recs, V, stats) {
  for (const r of recs || []) {
    const A = r.leaves,
      B = r.sprays;
    if (!A || !B) continue;
    const ns = B.length / 16,
      gone = new Uint8Array(ns);
    for (let k = 0; k < ns; k++) {
      const b = k * 16,
        f = B[b + 8],
        n = B[b + 9],
        par = B[b + 10];
      let drop = par >= 0 && par < k && gone[par] === 1;
      if (!drop && n && V.near(B[b], B[b + 2], 0.6)) {
        let h = 0;
        for (let j = 0; j < n && h < 2; j++) {
          const i = (f + j) * 16,
            l = A[i + 3] * 0.7;
          if (
            V.inside(A[i], A[i + 1], A[i + 2]) ||
            V.inside(A[i] + A[i + 4] * l, A[i + 1] + A[i + 5] * l, A[i + 2] + A[i + 6] * l)
          )
            h++;
        }
        drop = h >= Math.min(2, n);
      }
      if (drop) {
        gone[k] = 1;
        B[b + 9] = 0;
        stats.sprays++;
      }
    }
  }
}

function ledge(parts, lo, hi) {
  const C = 0.02,
    W = Math.ceil((hi[0] - lo[0]) / C) + 1,
    H = Math.ceil((hi[2] - lo[2]) / C) + 1,
    T = new Float32Array(W * H).fill(-1e9);
  for (const p of parts) {
    const g = p.geometry;
    if (p.instances || !g?.index || !/^(stone|brick|wood)$/.test(p.mat || '') || /^props-dressA/.test(p.name || ''))
      continue;
    const P = g.position,
      I = g.index;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ax = P[a],
        az = P[a + 2],
        bx = P[b] - ax,
        bz = P[b + 2] - az,
        cx = P[c] - ax,
        cz = P[c + 2] - az;
      const xa = Math.min(ax, P[b], P[c]),
        xb = Math.max(ax, P[b], P[c]),
        za = Math.min(az, P[b + 2], P[c + 2]),
        zb = Math.max(az, P[b + 2], P[c + 2]);
      if (
        xb < lo[0] ||
        xa > hi[0] ||
        zb < lo[2] ||
        za > hi[2] ||
        Math.min(P[a + 1], P[b + 1], P[c + 1]) > hi[1] ||
        Math.max(P[a + 1], P[b + 1], P[c + 1]) < lo[1]
      )
        continue;
      const d = bx * cz - bz * cx;
      if (Math.abs(d) < 1e-10) continue;
      for (let i = Math.max(0, Math.floor((xa - lo[0]) / C)); i <= Math.min(W - 1, Math.floor((xb - lo[0]) / C)); i++)
        for (
          let j = Math.max(0, Math.floor((za - lo[2]) / C));
          j <= Math.min(H - 1, Math.floor((zb - lo[2]) / C));
          j++
        ) {
          const px = lo[0] + (i + 0.5) * C - ax,
            pz = lo[2] + (j + 0.5) * C - az,
            u = (px * cz - pz * cx) / d,
            v = (bx * pz - bz * px) / d;
          if (u < -0.01 || v < -0.01 || u + v > 1.01) continue;
          const y = P[a + 1] + u * (P[b + 1] - P[a + 1]) + v * (P[c + 1] - P[a + 1]);
          if (y <= hi[1] && y > T[i * H + j]) T[i * H + j] = y;
        }
    }
  }
  return (x, z) => {
    const i = Math.floor((x - lo[0]) / C),
      j = Math.floor((z - lo[2]) / C);
    return i < 0 || j < 0 || i >= W || j >= H ? -1e9 : T[i * H + j];
  };
}

function hem(p, parts, stats) {
  const g = p.geometry,
    P0 = g.position,
    E = g.extra;
  if (!E) return p;
  const gs = [];
  for (const c of pieces(g, (v) => Math.floor(E[v * 4 + 3] + 0.02) === 0).out) {
    let G = gs.find((G) => [0, 1, 2].every((k) => c.lo[k] < G.hi[k] + 0.05 && c.hi[k] > G.lo[k] - 0.05));
    if (!G) gs.push((G = { vs: [], lo: c.lo.slice(), hi: c.hi.slice() }));
    for (const v of c.vs) G.vs.push(v);
    for (let k = 0; k < 3; k++) {
      G.lo[k] = Math.min(G.lo[k], c.lo[k]);
      G.hi[k] = Math.max(G.hi[k], c.hi[k]);
    }
  }
  let P = null;
  for (const G of gs) {
    const L = G.hi[1] - G.lo[1];
    if (L < 0.4 || G.lo[1] < 0.2) continue;
    const top = ledge(
      parts,
      [G.lo[0] - 0.02, G.lo[1] - 0.02, G.lo[2] - 0.02],
      [G.hi[0] + 0.02, G.lo[1] + 0.15, G.hi[2] + 0.02],
    );
    let deep = 0,
      s = 1;
    for (const v of G.vs) {
      const y = P0[v * 3 + 1],
        t = top(P0[v * 3], P0[v * 3 + 2]);
      if (t <= y) continue;
      deep = Math.max(deep, t - y);
      s = Math.min(s, (G.hi[1] - t - 0.012) / (G.hi[1] - y));
    }
    if (deep < 0.008 || s < 0.85) continue;
    P ||= P0.slice();
    for (const v of G.vs) P[v * 3 + 1] = G.hi[1] - (G.hi[1] - P0[v * 3 + 1]) * s;
    stats.hem++;
  }
  return P ? { ...p, geometry: { ...g, position: P } } : p;
}

export function tidy(parts, recs, was = new Map()) {
  const stats = { turned: 0, removed: 0, sprays: 0, hem: 0 };
  const props = parts.filter((p) => PROP.test(p.name || '') && p.geometry?.index && !p.instances);
  if (!props.length) return { parts, stats };
  let out = parts.map((p) => (PROP.test(p.name || '') && p.mat === 'dressASoft' ? hem(p, parts, stats) : p));
  const V = volumes(props);
  if (V) {
    out = clearPlants(out, V, was, stats);
    clearSprays(recs, V, stats);
  }
  return { parts: out, stats };
}
