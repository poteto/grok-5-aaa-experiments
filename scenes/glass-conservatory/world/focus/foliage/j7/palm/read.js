import { anyPalm as __hr_anyPalm } from '../../../../heir/plant/lean.js';

import { editable, xfP } from '../geo.js';

const clsOf = (E, v) => {
  const c = Math.floor(E[v * 4 + 2] / 32);
  return c === 1 || c === 2 ? c : 0;
};

function runs(g) {
  const I = g.index,
    E = g.extra,
    out = [];
  let t = 0;
  if (!__hr_anyPalm(E)) return out;
  while (t < I.length) {
    const t0 = t;
    let lo = I[t],
      hi = lo;
    for (; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        l = a < b ? (a < c ? a : c) : b < c ? b : c,
        h = a > b ? (a > c ? a : c) : b > c ? b : c;
      if (t > t0 && (l > hi || h < lo)) break;
      if (l < lo) lo = l;
      if (h > hi) hi = h;
    }
    const c = clsOf(E, lo);
    if (c) out.push({ lo, hi, t0, t1: t, c });
  }
  out.sort((a, b) => a.lo - b.lo);
  return out;
}
function area(g, r, step = 1) {
  const I = g.index,
    P = g.position;
  let A = 0;
  for (let t = r.t0; t < r.t1; t += 3 * step) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    A += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  return A * 0.5 * step;
}
const pt = (P, v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export function readPart(g) {
  const E = g.extra,
    P = g.position,
    U = g.uv,
    R = runs(g),
    fr = [],
    loose = [];
  let F = null;
  for (const r of R) {
    const o = r.lo * 4,
      mode = Math.floor(E[o] + 0.005),
      dead = E[o] - mode > 0.9,
      n = r.hi - r.lo + 1;
    const pipe = mode === 3 && Math.abs(U[r.lo * 2] - 0.6) < 1e-3 && Math.abs(U[r.lo * 2 + 1] - 0.2) < 1e-3;
    if (pipe || (mode === 3 && !dead && n >= 12)) {
      const S = [];
      const K = 6;
      for (let k = 0; k <= K; k++) {
        const c = Math.round(r.lo + ((n - 1) * k) / K),
          a = Math.max(r.lo, Math.min(r.hi - 4, c - 2)),
          q = [0, 0, 0];
        for (let v = a; v < a + 5; v++) for (let j = 0; j < 3; j++) q[j] += P[v * 3 + j] / 5;
        S.push(q);
      }
      let L = 0;
      for (let k = 1; k <= K; k++) L += d3(S[k], S[k - 1]);
      F = { cls: r.c, S, root: S[0], len: L * 1.03, area: 0, dead, runs: [r], v: r.hi, nl: 0, g };
      fr.push(F);
      continue;
    }
    const a = pt(P, r.lo),
      spear = mode === 0 && Math.abs(E[o + 1] - 0.1) < 1e-4 && E[o + 3] <= 0.41 && n === 30;
    if (
      F &&
      F.cls === r.c &&
      mode !== 3 &&
      !spear &&
      r.lo - F.runs[F.runs.length - 1].hi < 4000 &&
      d3(a, F.root) < F.len * 1.3 + 0.2
    ) {
      F.runs.push(r);
      F.area += area(g, r, r.t1 - r.t0 > 60 ? 2 : 1);
      if ((F.nl++ & 7) === 4) F.v = r.hi;
      continue;
    }
    if (mode !== 3 || !dead || n > 8) F = null;
    loose.push({ cls: r.c, at: a, end: pt(P, r.hi), run: r, dead, spear, g, area: area(g, r) });
  }
  return { fr, loose };
}

export function survey(parts) {
  const fronds = [],
    loose = [];
  for (const p of parts) {
    if (!editable(p)) continue;
    const g = p.geometry,
      E = g.extra;
    if (p.instances && !/palm/.test(p.name || '')) {
      let any = false;
      for (let i = 2; i < E.length; i += 4 * 16) {
        const c = Math.floor(E[i] / 32);
        if (c === 1 || c === 2) {
          any = true;
          break;
        }
      }
      if (!any) continue;
    } else if (!p.instances && p.gen !== 'canopy' && p.gen !== 'understory' && p.gen !== 'detail') continue;
    const { fr, loose: lo } = readPart(g);
    if (!fr.length && !lo.length) continue;
    const M = p.instances;
    if (!M) {
      for (const F of fr) fronds.push({ ...F, src: { p, i: -1, F } });
      for (const l of lo) loose.push({ ...l, src: { p, i: -1 } });
      continue;
    }
    for (let i = 0; i < M.length / 16; i++) {
      const o = i * 16,
        sc = Math.hypot(M[o], M[o + 4], M[o + 8]);
      for (const F of fr) {
        const S = F.S.map((q) => xfP(M, o, q[0], q[1], q[2]));
        fronds.push({
          cls: F.cls,
          S,
          root: S[0],
          len: F.len * sc,
          area: F.area * sc * sc,
          dead: F.dead,
          v: F.v,
          g,
          nl: F.nl,
          src: { p, i, F },
        });
      }
    }
  }
  const cell = 0.5,
    H = new Map(),
    key = (x, y, z) => ((x + 256) * 512 + (y + 256)) * 512 + (z + 256);
  for (const f of fronds) {
    if (f.src.i >= 0) continue;
    const seen = new Set();
    for (let k = 0; k < 12; k++) {
      const a = f.S[k >> 1],
        b = f.S[(k >> 1) + 1],
        w = (k & 1) * 0.5,
        q = key(
          Math.floor((a[0] + (b[0] - a[0]) * w) / cell),
          Math.floor((a[1] + (b[1] - a[1]) * w) / cell),
          Math.floor((a[2] + (b[2] - a[2]) * w) / cell),
        );
      if (seen.has(q)) continue;
      seen.add(q);
      let L = H.get(q);
      if (!L) H.set(q, (L = []));
      L.push(f);
    }
  }
  const rest = [];
  for (const l of loose) {
    const [x, y, z] = l.at,
      cx = Math.floor(x / cell),
      cy = Math.floor(y / cell),
      cz = Math.floor(z / cell);
    let best = null,
      bd = 0.12;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const L = H.get(key(cx + i, cy + j, cz + k));
          if (!L) continue;
          for (const f of L) {
            if (f.cls !== l.cls) continue;
            for (let s = 1; s < 6; s++) {
              const a = f.S[s],
                b = f.S[s + 1],
                ex = b[0] - a[0],
                ey = b[1] - a[1],
                ez = b[2] - a[2];
              const t = Math.max(
                0,
                Math.min(
                  1.3,
                  ((x - a[0]) * ex + (y - a[1]) * ey + (z - a[2]) * ez) / (ex * ex + ey * ey + ez * ez || 1),
                ),
              );
              const qx = x - a[0] - ex * t,
                qy = y - a[1] - ey * t,
                qz = z - a[2] - ez * t;
              if (qx * qx + qy * qy + qz * qz > bd * bd + 1e-9) continue;
              const d = Math.hypot(qx, qy, qz) + (f.nl > 20 && !f.more ? 0.05 : 0);
              if (d < bd) {
                bd = d;
                best = f;
              }
            }
          }
        }
    if (best && !l.spear) {
      (best.more ||= []).push(l);
      best.area += l.area;
      if (best.more.length === 20) best.lv = l;
    } else rest.push(l);
  }
  return { fronds, loose: rest };
}

export function crowns(fronds, rad = 0.16) {
  const C = [];
  for (const f of fronds) {
    if (f.dead) continue;
    let best = null,
      bd = 1e9;
    for (const c of C) {
      if (c.cls !== f.cls) continue;
      const rr = f.cls === 1 ? rad * 1.8 : rad,
        dh = Math.hypot(c.at[0] - f.root[0], c.at[2] - f.root[2]),
        dy = Math.abs(c.at[1] - f.root[1]);
      if (dh < rr && dy < rr * 1.6 && dh + dy < bd) {
        bd = dh + dy;
        best = c;
      }
    }
    if (!best) C.push((best = { cls: f.cls, at: f.root.slice(), F: [] }));
    best.F.push(f);
    const n = best.F.length;
    for (let j = 0; j < 3; j++) best.at[j] += (f.root[j] - best.at[j]) / n;
  }
  for (const c of C) {
    c.len = c.F.reduce((s, f) => s + f.len, 0) / c.F.length;
    c.area = c.F.reduce((s, f) => s + f.area, 0);
  }
  return C;
}

export function stems(parts) {
  const all = [];
  for (const p of parts) {
    const g = p?.geometry;
    if (
      p?.mat !== 'bark' ||
      p.instances ||
      p.rig ||
      p.skin ||
      p.bind ||
      p.dynamic ||
      !g?.extra ||
      !g.index ||
      !g.wind ||
      (p.gen !== 'canopy' && p.gen !== 'understory')
    )
      continue;
    const I = g.index,
      P = g.position,
      E = g.extra,
      W = g.wind;
    let t = 0;
    while (t < I.length) {
      const t0 = t;
      let lo = I[t],
        hi = lo;
      for (; t < I.length; t += 3) {
        const a = I[t],
          b = I[t + 1],
          c = I[t + 2],
          l = Math.min(a, b, c),
          h = Math.max(a, b, c);
        if (t > t0 && (l > hi || h < lo)) break;
        if (l < lo) lo = l;
        if (h > hi) hi = h;
      }
      const s0 = E[lo * 4],
        s1 = E[hi * 4],
        n = hi - lo + 1;
      if (n < 6 || !(s0 === 1 || s0 === 2 || s0 === 3)) continue;
      let rc = 1;
      const v0 = g.uv[lo * 2 + 1];
      while (rc < n && rc < 40 && Math.abs(g.uv[(lo + rc) * 2 + 1] - v0) < 1e-6) rc++;
      const m = Math.max(3, Math.min(rc, n >> 1));
      const cen = (v) => {
        const q = [0, 0, 0];
        for (let i = v; i < v + m; i++) for (let j = 0; j < 3; j++) q[j] += P[i * 3 + j] / m;
        return q;
      };
      const a = cen(lo),
        b = cen(hi - m + 1);
      let r = 0;
      const mid = lo + (n >> 1);
      const cm = cen(Math.min(mid, hi - m + 1));
      for (let i = 0; i < m; i++) r += d3(pt(P, Math.min(mid, hi - m + 1) + i), cm) / m;
      all.push({ p, lo, hi, t0, t1: t, n, s0, s1, foot: a, top: b, r, ph: W[hi * 4 + 1] });
    }
  }
  const out = all.filter((s) => s.s0 === 1 && s.s1 === 3 && s.n >= 30 && s.top[1] - s.foot[1] > 0.08);
  for (const s of out) s.more = [];
  for (const s of all) {
    if (s.s0 === 1 || s.n > 40) continue;
    for (const o of out)
      if (o.p === s.p && Math.abs(o.ph - s.ph) < 1e-5 && d3(o.top, s.foot) < 0.6) {
        o.more.push(s);
        break;
      }
  }
  return out;
}
