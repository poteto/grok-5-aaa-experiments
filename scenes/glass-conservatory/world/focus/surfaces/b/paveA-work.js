import '../../../../fast/boot/relay.js';

import * as W from '../../../layout.js';
import { Mesh, makeRng } from '../../../gen/kit.js';
import * as CL from '../../../lighting/clouds.js';
import { grit as pebble } from '../../../gen/ground-dress.js';
import { prep } from '../../../gen/ground-util.js';
import { FM } from '../floor-map.js';
const { clamp, mix, ss, noise, fbm } = W;

const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot2 = (a, b) => a[0] * b[0] + a[1] * b[1];
const crs = (a, b) => a[0] * b[1] - a[1] * b[0];
const len2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / l, a[1] / l];
};
const area = (q) => {
  let s = 0;
  for (let i = 0; i < q.length; i++) s += crs(q[i], q[(i + 1) % q.length]);
  return s / 2;
};
const ctr = (q) => [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4];
const bil = (q, a, b) => lp(lp(q[0], q[1], a), lp(q[3], q[2], a), b);
const dims = (q) => [(len2(q[0], q[1]) + len2(q[3], q[2])) / 2, (len2(q[0], q[3]) + len2(q[1], q[2])) / 2];
function segD(p, a, b) {
  const ex = b[0] - a[0],
    ez = b[1] - a[1],
    wx = p[0] - a[0],
    wz = p[1] - a[1],
    t = clamp((wx * ex + wz * ez) / (ex * ex + ez * ez || 1), 0, 1);
  return Math.hypot(wx - ex * t, wz - ez * t);
}
const inside = (q, p) => {
  for (let i = 0; i < 4; i++) {
    const a = q[i],
      b = q[(i + 1) & 3];
    if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0) return false;
  }
  return true;
};
const quadD = (q, p) =>
  inside(q, p) ? 0 : Math.min(segD(p, q[0], q[1]), segD(p, q[1], q[2]), segD(p, q[2], q[3]), segD(p, q[3], q[0]));

function inset(q, g) {
  const L = q.map((a, i) => {
    const d = nrm(sub2(q[(i + 1) & 3], a)),
      o = g[i];
    return [[a[0] - d[1] * o, a[1] + d[0] * o], d];
  });
  return q.map((p, i) => meet(L[(i + 3) & 3], L[i]) || p);
}
function meet([a, d], [b, e]) {
  const k = crs(d, e);
  if (Math.abs(k) < 1e-6) return null;
  const t = crs(sub2(b, a), e) / k;
  return [a[0] + d[0] * t, a[1] + d[1] * t];
}

function pieces(g) {
  const I = g.index,
    nv = g.position.length / 3,
    par = new Int32Array(nv);
  for (let i = 0; i < nv; i++) par[i] = i;
  const f = (i) => {
    while (par[i] !== i) i = par[i] = par[par[i]];
    return i;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = f(I[t]);
    par[f(I[t + 1])] = a;
    par[f(I[t + 2])] = a;
  }
  const id = new Int32Array(nv).fill(-1),
    of = new Int32Array(I.length / 3),
    cnt = [];
  for (let t = 0; t < of.length; t++) {
    const r = f(I[t * 3]);
    if (id[r] < 0) {
      id[r] = cnt.length;
      cnt.push(0);
    }
    of[t] = id[r];
    cnt[id[r]]++;
  }
  const list = cnt.map((n) => ({ tris: new Int32Array(n), n: 0 }));
  for (let t = 0; t < of.length; t++) {
    const c = list[of[t]];
    c.tris[c.n++] = t * 3;
  }
  return list;
}

function hull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const h = [],
    turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  for (const p of pts) {
    while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 1e-9) h.pop();
    h.push(p);
  }
  const lo = h.length + 1;
  for (let i = pts.length - 2; i >= 0; i--) {
    const p = pts[i];
    while (h.length >= lo && turn(h[h.length - 2], h[h.length - 1], p) <= 1e-9) h.pop();
    h.push(p);
  }
  h.pop();
  return h;
}

function fitQuad(H) {
  if (H.length < 4) return null;
  let E = H.map((a, i) => [a, nrm(sub2(H[(i + 1) % H.length], a))]);
  const cost = (i) => {
    const n = E.length,
      A = E[(i + n - 1) % n],
      B = E[i],
      C = E[(i + 1) % n];
    if (crs(A[1], C[1]) < 0.05) return 1e9;
    const m = meet(A, C);
    if (!m) return 1e9;
    return Math.abs(crs(sub2(B[0], m), sub2(C[0], m))) / 2;
  };
  while (E.length > 4) {
    let bi = 0,
      bc = 1e18;
    for (let i = 0; i < E.length; i++) {
      const c = cost(i);
      if (c < bc) {
        bc = c;
        bi = i;
      }
    }
    if (bc > 1e8) return null;
    const n = E.length,
      A = E[(bi + n - 1) % n],
      C = E[(bi + 1) % n];
    C[0] = meet(A, C);
    E.splice(bi, 1);
  }
  const q = E.map((e, i) => meet(E[(i + 3) & 3], e));
  return q.every(Boolean) ? q : null;
}

const PP = W.pathPoints || [
    [0, 1],
    [0, 0],
  ],
  ACC = [0];
for (let i = 1; i < PP.length; i++) ACC.push(ACC[i - 1] + len2(PP[i], PP[i - 1]));
function onWalk(p) {
  let best = 1e9,
    bi = 0,
    bt = 0;
  for (let i = 0; i < PP.length - 1; i++) {
    const a = PP[i],
      b = PP[i + 1],
      ex = b[0] - a[0],
      ez = b[1] - a[1];
    const t = clamp(((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1),
      d = Math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ez * t);
    if (d < best) {
      best = d;
      bi = i;
      bt = t;
    }
  }
  const s = mix(ACC[bi], ACC[bi + 1], bt);
  return { s, dir: nrm(sub2(walkAt(s + 0.6), walkAt(s - 0.6))) };
}
function walkAt(s) {
  s = clamp(s, 0, ACC[ACC.length - 1] - 1e-6);
  let i = 0;
  while (i < PP.length - 2 && ACC[i + 1] < s) i++;
  return lp(PP[i], PP[i + 1], (s - ACC[i]) / (ACC[i + 1] - ACC[i] || 1));
}

function orient(q, dir) {
  let best = 0,
    bs = -9;
  for (let k = 0; k < 4; k++) {
    const a = q[k],
      b = q[(k + 1) & 3],
      c = q[(k + 2) & 3],
      d = q[(k + 3) & 3],
      s = dot2(nrm(sub2(lp(c, d, 0.5), lp(a, b, 0.5))), dir);
    if (s > bs) {
      bs = s;
      best = k;
    }
  }
  return [0, 1, 2, 3].map((k) => q[(k + best) & 3]);
}

function recover(g, zMin) {
  const { position: P, normal: N, index: I, color: C, extra: X } = g,
    flags = [],
    rest = [],
    skirts = [],
    mark = new Uint8Array(P.length / 3);
  for (const pc of pieces(g)) {
    const T = pc.tris,
      v0 = I[T[0]];
    if (P[v0 * 3 + 2] < zMin) {
      rest.push(pc);
      continue;
    }
    const vs = [],
      col = [0, 0, 0];
    let top = 0,
      wet = 0,
      y0 = 9,
      y1 = -9;
    for (const t of T) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      for (let e = 0; e < 3; e++) {
        const v = I[t + e];
        if (!mark[v]) {
          mark[v] = 1;
          vs.push(v);
          const y = P[v * 3 + 1];
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
      if (N[a + 1] <= 0.7 || N[b + 1] <= 0.7 || N[c + 1] <= 0.7) continue;
      const ar = Math.abs((P[b] - P[a]) * (P[c + 2] - P[a + 2]) - (P[c] - P[a]) * (P[b + 2] - P[a + 2])) / 2;
      top += ar;
      for (let e = 0; e < 3; e++) {
        const v = I[t + e] * 4,
          k = (C[v + 3] * ar) / 3;
        col[0] += C[v] * k;
        col[1] += C[v + 1] * k;
        col[2] += C[v + 2] * k;
        wet += (X[v + 2] * ar) / 3;
      }
    }
    pc.vs = vs;
    pc.rnd = X[v0 * 4 + 3];
    pc.y0 = y0;
    if (top < 0.01) {
      skirts.push(pc);
      continue;
    }
    if ((y1 - y0 < 1e-5 && T.length <= 4) || top < 0.05 || y1 > 0.1) {
      rest.push(pc);
      continue;
    }
    const face = vs.filter((v) => N[v * 3 + 1] > 0.97),
      n = face.length;
    const H = hull(
        vs
          .filter((v) => y1 - y0 < 0.02 || P[v * 3 + 1] < y0 + 0.015 || N[v * 3 + 1] < 0.97)
          .map((v) => [P[v * 3], P[v * 3 + 2]]),
      ),
      q0 = n && fitQuad(H);
    if (!q0 || Math.abs(area(q0) - area(H)) > 0.12 * area(H) + 0.01) {
      rest.push(pc);
      continue;
    }
    const c = ctr(q0);
    let y = 0;
    for (const v of face) y += P[v * 3 + 1] / n;
    flags.push({
      q: orient(q0, onWalk(c).dir),
      c,
      rnd: pc.rnd,
      col: col.map((v) => v / top),
      wet: wet / top,
      area: top,
      y,
      parts: [pc],
      bot: y0,
    });
  }
  for (const s of skirts) {
    const v = s.vs[0],
      p = [P[v * 3], P[v * 3 + 2]],
      f = flags.find((f) => f.rnd === s.rnd && quadD(f.q, p) < 0.03);
    if (f) {
      f.parts.push(s);
      f.bot = Math.min(f.bot, s.y0);
    } else rest.push(s);
  }
  return { flags: mend(flags), rest };
}

function mend(F) {
  const out = [];
  for (const f of F) {
    const o = out.find((o) => o.rnd === f.rnd && quadD(o.q, f.c) < 0.6 && f.q.some((p) => quadD(o.q, p) < 0.05));
    const q0 = o && fitQuad(hull([...o.q, ...f.q]));
    if (!q0) {
      out.push(f);
      continue;
    }
    const c = ctr(q0),
      k = f.area / (o.area + f.area);
    Object.assign(o, {
      q: orient(q0, onWalk(c).dir),
      c,
      col: o.col.map((v, i) => mix(v, f.col[i], k)),
      wet: mix(o.wet, f.wet, k),
      y: mix(o.y, f.y, k),
      area: o.area + f.area,
    });
    o.parts.push(...f.parts);
  }
  return out;
}

const across = (q) => nrm([q[1][0] - q[0][0] + (q[2][0] - q[3][0]), q[1][1] - q[0][1] + (q[2][1] - q[3][1])]);
const along = (q) => {
  const e = across(q);
  return [-e[1], e[0]];
};
const span = (q, o, d) => {
  let a = 1e9,
    b = -1e9;
  for (const p of q) {
    const t = dot2(sub2(p, o), d);
    a = Math.min(a, t);
    b = Math.max(b, t);
  }
  return [a, b];
};

function courses(F) {
  const par = F.map((_, i) => i),
    f = (i) => (par[i] === i ? i : (par[i] = f(par[i])));
  for (let i = 0; i < F.length; i++)
    for (let j = i + 1; j < F.length; j++) {
      const A = F[i],
        B = F[j];
      if (len2(A.c, B.c) > 2.6 || A.fixed !== B.fixed) continue;
      const d = along(A.q),
        e = across(A.q);
      if (dot2(d, along(B.q)) < 0.97) continue;
      const [a0, a1] = span(A.q, A.c, d),
        [b0, b1] = span(B.q, A.c, d),
        ov = Math.min(a1, b1) - Math.max(a0, b0);
      if (ov < 0.8 * Math.min(a1 - a0, b1 - b0)) continue;
      const [c0, c1] = span(A.q, A.c, e),
        [d0, d1] = span(B.q, A.c, e);
      if (Math.max(c0, d0) - Math.min(c1, d1) < 0.08) par[f(j)] = f(i);
    }
  const G = new Map();
  F.forEach((x, i) => {
    const r = f(i);
    (G.get(r) || G.set(r, []).get(r)).push(x);
  });
  const out = [];
  for (const list of G.values()) {
    const e = across(list[0].q),
      d = along(list[0].q),
      o = list[0].c;
    const ext = list.map((x) => [x, span(x.q, o, e), span(x.q, o, d)]);
    const lo = Math.min(...ext.map((x) => x[1][0])),
      hi = Math.max(...ext.map((x) => x[1][1]));
    const L = ext.filter((x) => x[1][0] < lo + 0.06).sort((a, b) => a[2][0] - b[2][0]),
      R = ext.filter((x) => x[1][1] > hi - 0.06).sort((a, b) => a[2][0] - b[2][0]);
    const q = [L[0][0].q[0], R[0][0].q[1], R.at(-1)[0].q[2], L.at(-1)[0].q[3]];
    const fill = list.reduce((s, x) => s + area(x.q), 0) / Math.max(area(q), 1e-6),
      c = ctr(q);
    out.push({ list, q, s: onWalk(c).s, ok: fill > 0.9 && fill < 1.08 && !list[0].fixed });
  }
  out.sort((a, b) => a.s - b.s);
  for (let i = 0; i + 1 < out.length; i++) {
    const A = out[i],
      B = out[i + 1];
    if (!A.ok || !B.ok) continue;
    const da = nrm(sub2(A.q[2], A.q[3])),
      db = nrm(sub2(B.q[1], B.q[0]));
    if (dot2(da, db) < 0.99) continue;
    const ma = lp(A.q[3], A.q[2], 0.5),
      mb = lp(B.q[0], B.q[1], 0.5);
    if (Math.abs(crs(da, sub2(mb, ma))) > 0.06) continue;
    const L = [lp(ma, mb, 0.5), nrm([da[0] + db[0], da[1] + db[1]])];
    const snap = (q, i, j) => {
      const m = meet(L, [q[j], nrm(sub2(q[i], q[j]))]);
      if (m && len2(m, q[i]) < 0.06) q[i] = m;
    };
    A.q = A.q.slice();
    B.q = B.q.slice();
    snap(A.q, 3, 0);
    snap(A.q, 2, 1);
    snap(B.q, 0, 3);
    snap(B.q, 1, 2);
    A.sn1 = B.sn0 = true;
  }
  return out;
}

function joins(A, B, tol) {
  if (!A.ok || !B.ok) return false;
  const e = across(A.q),
    d = along(A.q);
  const l = sub2(B.q[0], A.q[3]),
    r = sub2(B.q[1], A.q[2]);
  return (
    Math.abs(dot2(l, e)) < tol &&
    Math.abs(dot2(r, e)) < tol &&
    Math.abs(dot2(l, d)) < 0.06 &&
    Math.abs(dot2(r, d)) < 0.06 &&
    dot2(e, across(B.q)) > 0.99
  );
}

function split(R, Wd, Dp, rng, out, marks, depth = 0) {
  const [u0, v0, u1, v1] = R,
    w = (u1 - u0) * Wd,
    h = (v1 - v0) * Dp,
    A = w * h,
    lo = Math.min(w, h),
    hi = Math.max(w, h);
  const MIN = 0.33,
    r = rng();
  const want = r < 0.45 ? rng.range(0.65, 0.9) : r < 0.62 ? rng.range(0.15, 0.25) : rng.range(0.38, 0.58);
  const canU = w > 2 * MIN,
    canV = h > 2 * MIN;
  if ((!canU && !canV) || depth > 5 || (A < want * 1.2 && hi < 1.2 && hi / lo < 2.8)) {
    out.push(R);
    return;
  }
  let ax = w > h ? 0 : 1;
  if (canU && canV && (depth === 0 ? rng() < 0.6 : hi / lo < 1.8 && rng() < 0.35)) ax = depth === 0 ? 0 : ax ^ 1;
  if (ax === 0 && !canU) ax = 1;
  if (ax === 1 && !canV) ax = 0;
  const L = ax ? h : w,
    S = ax ? Dp : Wd,
    a0 = ax ? v0 : u0,
    a1 = ax ? v1 : u1;
  let best = 0.5,
    bs = -9;
  for (let k = 0; k < 16; k++) {
    const t = (MIN + rng() * (L - 2 * MIN)) / L,
      at = mix(a0, a1, t);
    let gap = 1;
    for (const m of marks) if (m[0] === ax) gap = Math.min(gap, Math.abs(m[1] - at) * S);
    const sc = Math.min(gap, 0.18) * 10 - (gap < 0.08 ? 3 : 0) + rng() * 0.6 - (Math.abs(t - 0.5) < 0.07 ? 0.8 : 0);
    if (sc > bs) {
      bs = sc;
      best = t;
    }
  }
  const at = mix(a0, a1, best);
  marks.push([ax, at]);
  split(ax ? [u0, v0, u1, at] : [u0, v0, at, v1], Wd, Dp, rng, out, marks, depth + 1);
  split(ax ? [u0, at, u1, v1] : [at, v0, u1, v1], Wd, Dp, rng, out, marks, depth + 1);
}

function relay(F, rng, [tol, gap, most, single]) {
  const C = courses(F),
    out = [];
  let prev = [];
  for (let i = 0; i < C.length;) {
    const c = C[i];
    if (!c.ok) {
      for (const f of c.list) out.push({ q: f.q, src: [f], fixed: f.fixed, kept: true, old: f });
      prev = [];
      i++;
      continue;
    }
    const B = [c];
    let dp = dims(c.q)[1];
    while (i + B.length < C.length && B.length < 3) {
      const n = C[i + B.length],
        d2 = dims(n.q)[1];
      if (
        !joins(B.at(-1), n, tol) ||
        dp + d2 > most ||
        (dp > 0.75 && rng() < 0.45) ||
        (B.length === 1 && rng() < single)
      )
        break;
      B.push(n);
      dp += d2;
    }
    i += B.length;
    const a = B[0].q,
      b = B.at(-1).q;
    let q = [a[0], a[1], b[2], b[3]];
    if (B.length > 1) {
      let gl = 0,
        gr = 0;
      const dl = nrm(sub2(q[3], q[0])),
        dr = nrm(sub2(q[2], q[1]));
      for (const k of B) {
        for (const p of [k.q[0], k.q[3]]) gl = Math.max(gl, -crs(dl, sub2(p, q[0])));
        for (const p of [k.q[1], k.q[2]]) gr = Math.max(gr, crs(dr, sub2(p, q[1])));
      }
      q = inset(q, [0, gr * 0.6, 0, gl * 0.6]);
    }
    q = inset(q, [B[0].sn0 ? 0 : -gap, -gap, B.at(-1).sn1 ? 0 : -gap, -gap]);
    const [Wd, Dp] = dims(q),
      R = [],
      marks = prev.map((p) => [0, dot2(sub2(p, q[0]), across(q)) / Wd]);
    split([0, 0, 1, 1], Wd, Dp, rng, R, marks);
    prev = R.filter((r) => r[3] > 0.999 && r[2] < 0.999).map((r) => bil(q, r[2], 1));
    const src = B.flatMap((k) => k.list);
    for (const r of R)
      out.push({ q: [bil(q, r[0], r[1]), bil(q, r[2], r[1]), bil(q, r[2], r[3]), bil(q, r[0], r[3])], src });
  }
  return out;
}

const sites = W.SITES || [];

const HOLD = sites.filter((s) => s.act && s.to && s.to[1] < 0.2).map((s) => [s.to[0], s.to[2]]);
const holdD = (p) => HOLD.reduce((d, h) => Math.min(d, len2(h, p)), 99);
const PERCH = sites
  .filter((s) => (s.kind === 'perch' || s.id === 'perch') && s.center)
  .map((s) => [s.center[0], s.center[2]]);
const clayZ = W.CORRIDOR?.shopZ != null ? W.CORRIDOR.shopZ - 0.17 : -1e9;
const inArch = (p) => W.L.wz1 != null && p[1] < W.L.z0 + 0.15 && p[1] > W.L.wz1 - 0.12;

const SRC = [
  ...(CL.RUNS || []).filter((r) => !r.pool).map((r) => [r.x, r.z, 1.5, 1]),
  ...(W.ROOF_LEAKS || []).map((r) => [r.x + 0.4, r.z, 1.4, 0.8]),
  ...(W.LEAKS || [])
    .filter((l) => /vent|hose|puddle|drip/.test(l.kind || ''))
    .map((l) => [l.x, l.z, 1.2, l.strength || 0.6]),
];
if (CL.OPENS?.door) {
  const [a, b, z] = CL.OPENS.door;
  SRC.push([(a + b) / 2, z - 1, 2.6, 1]);
}
const waterAt = (x, z) => {
  let k = 0;
  for (const s of SRC) {
    const d = ((x - s[0]) ** 2 + (z - s[1]) ** 2) / (s[2] * s[2]);
    if (d < 6) k = Math.max(k, s[3] * Math.exp(-d));
  }
  return k;
};

function fields() {
  const c = 0.1,
    M = new Map(),
    o = [0, 0, 0, 0];
  const get = (i, j) => {
    const k = i * 4096 + j;
    let v = M.get(k);
    if (!v) {
      const x = i * c,
        z = j * c;
      M.set(k, (v = [W.pathInfo(x, z).d, W.pathSD(x, z), W.moisture(x, z), waterAt(x, z)]));
    }
    return v;
  };
  let li = NaN,
    lj,
    a,
    b,
    d,
    e;
  return (x, z) => {
    const fx = x / c,
      fz = z / c,
      i = Math.floor(fx),
      j = Math.floor(fz),
      u = fx - i,
      v = fz - j;
    if (i !== li || j !== lj) {
      li = i;
      lj = j;
      a = get(i, j);
      b = get(i + 1, j);
      d = get(i, j + 1);
      e = get(i + 1, j + 1);
    }
    for (let k = 0; k < 4; k++) o[k] = mix(mix(a[k], b[k], u), mix(d[k], e[k], u), v);
    return o;
  };
}

class Index {
  constructor(list) {
    this.m = new Map();
    for (const f of list) {
      const xs = f.q.map((p) => p[0]),
        zs = f.q.map((p) => p[1]);
      for (let i = Math.floor((Math.min(...xs) - 0.1) * 2); i <= Math.floor((Math.max(...xs) + 0.1) * 2); i++)
        for (let j = Math.floor((Math.min(...zs) - 0.1) * 2); j <= Math.floor((Math.max(...zs) + 0.1) * 2); j++) {
          const k = i * 4096 + j;
          (this.m.get(k) || this.m.set(k, []).get(k)).push(f);
        }
    }
  }
  at(p, pad = 0.012) {
    let best = null,
      bd = pad;
    for (const f of this.m.get(Math.floor(p[0] * 2) * 4096 + Math.floor(p[1] * 2)) || []) {
      const d = quadD(f.q, p);
      if (d <= bd) {
        bd = d;
        best = f;
        if (!d) break;
      }
    }
    return best;
  }
}

const isProp = (p) => p.gen === 'props' && p.geometry?.position && !p.instances && !/soil|leaf/.test(p.mat);
function contacts(parts, old) {
  const c = 0.08,
    S = new Set(),
    cols = W.COLUMNS || [];
  for (const p of parts) {
    if (!isProp(p)) continue;
    const P = p.geometry.position;
    for (let i = 0; i < P.length; i += 3) {
      const y = P[i + 1];
      if (y > 0.06 || y < -0.03) continue;
      const k = Math.floor(P[i] / c) * 8192 + Math.floor(P[i + 2] / c);
      if (!S.has(k) && old.at([P[i], P[i + 2]], 0)) S.add(k);
    }
  }
  return (p) => {
    if (cols.some((q) => len2(q, p) < 0.45)) return true;
    const i = Math.floor(p[0] / c),
      j = Math.floor(p[1] / c);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (S.has((i + a) * 8192 + j + b)) return true;
    return false;
  };
}

function sampler(g, f) {
  const { position: P, normal: N, index: I } = g,
    T = [];
  for (const pc of f.parts)
    for (const t of pc.tris) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      if (Math.min(N[a + 1], N[b + 1], N[c + 1]) < 0.5) continue;
      const ux = P[b] - P[a],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vz = P[c + 2] - P[a + 2],
        det = ux * vz - vx * uz;
      if (Math.abs(det) > 1e-10)
        T.push([
          P[a],
          P[a + 2],
          ux / det,
          uz / det,
          vx / det,
          vz / det,
          P[a + 1],
          P[b + 1] - P[a + 1],
          P[c + 1] - P[a + 1],
        ]);
    }
  let last = 0;
  const hit = (k, x, z) => {
    const t = T[k],
      px = x - t[0],
      pz = z - t[1],
      u = px * t[5] - t[4] * pz,
      v = t[2] * pz - px * t[3];
    return u < -1e-4 || v < -1e-4 || u + v > 1.0001 ? null : t[6] + t[7] * u + t[8] * v;
  };
  const at = (x, z) => {
    if (!T.length) return f.y;
    let h = hit(last, x, z);
    if (h != null) return h;
    for (let k = 0; k < T.length; k++) {
      h = hit(k, x, z);
      if (h != null) {
        last = k;
        return h;
      }
    }
    return f.y;
  };
  return (x, z) => {
    const dx = f.c[0] - x,
      dz = f.c[1] - z,
      l = Math.hypot(dx, dz) || 1;
    return Math.max(at(x, z), at(x + (dx / l) * 0.015, z + (dz / l) * 0.015));
  };
}

function lines(L, step) {
  const s = 0.04,
    n = Math.max(1, Math.round((L - 2 * s) / step)),
    o = [0, 0.015];
  for (let i = 0; i <= n; i++) o.push(s + ((L - 2 * s) * i) / n);
  o.push(L - 0.015, L);
  return o.map((v) => v / L);
}

function fracture(rng, a0, a1, len, K = 14) {
  const o = new Float64Array(K + 1);
  let w = 0,
    v = 0;
  const bow = rng.range(-0.025, 0.025);
  for (let i = 0; i <= K; i++) {
    const t = i / K;
    v = v * 0.5 + rng.range(-1, 1) * 0.004;
    w = w * 0.7 + v + (rng() < 0.2 ? rng.range(-0.012, 0.012) : 0);
    const e = t * t * (3 - 2 * t),
      env = Math.sin(Math.PI * t);
    o[i] = mix(a0, a1, mix(t, e, 0.4)) + ((w * 1.3 + bow * env) * Math.min(1, env * 3)) / len;
  }
  return (t) => {
    const x = clamp(t, 0, 1) * K,
      i = Math.min(K - 1, Math.floor(x));
    return mix(o[i], o[i + 1], x - i);
  };
}

function buildPaving(parts, opt = {}) {
  const seed = opt.seed ?? 4021,
    F = fields();
  const src = parts.filter(
    (p) =>
      p.mat === 'pave' &&
      !p.instances &&
      !p.material &&
      !p.rig &&
      p.geometry?.index &&
      p.geometry.extra &&
      p.geometry.color &&
      p.geometry.normal,
  );
  const rec = src.map((p) => ({ p, ...recover(p.geometry, clayZ) })).filter((r) => r.flags.length);
  if (!rec.length) return null;
  const oldAll = rec.flatMap((r) => r.flags),
    old = new Index(oldAll),
    touch = contacts(parts, old);
  const stats = { old: oldAll.length, flags: 0, cracked: 0, settled: 0, held: 0, tris: 0 };
  const out = [],
    soil = new Mesh(8192),
    grit = prep(new Mesh(1024));
  for (const R of rec) {
    const g = R.p.geometry,
      wing = R.flags[0].c[1] < (W.L.wz1 ?? -1e9),
      rng = makeRng(seed + (wing ? 977 : 0));
    let A = 0;
    const mean = { col: [0, 0, 0], y: 0 };
    for (const f of R.flags) {
      A += f.area;
      for (let k = 0; k < 3; k++) mean.col[k] += f.col[k] * (0.82 + 0.36 * f.rnd) * f.area;
      mean.y += f.y * f.area;
    }
    mean.col = mean.col.map((v) => v / A);
    mean.y /= A;
    for (const f of R.flags) {
      f.held = HOLD.some((h) => quadD(f.q, h) < 0.62);
      f.fixed = f.held || inArch(f.c) || f.c[1] < clayZ + 0.4;
    }
    const L = relay(R.flags, rng, wing ? [0.05, 0.005, 1.7, 0.12] : [0.08, 0.008, 1.6, 0.15]);
    const idx = new Index(L);
    const m = new Mesh(30000),
      proxy = new Mesh(2000);
    copyPieces(m, g, R.rest);
    copyPieces(proxy, g, R.rest);
    for (const f of R.flags) for (const pc of f.parts) stats.tris -= pc.tris.length;
    const t0 = m.tris,
      v0 = m.n;
    for (const f of L) {
      f.c = ctr(f.q);
      [f.la, f.lb] = dims(f.q);
      f.A = f.la * f.lb;
      f.w = onWalk(f.c);
      const [d, , , wa] = F(f.c[0], f.c[1]);
      f.d = d;
      let o = f.old;
      if (!o) {
        let bd = 1e9;
        for (const s of f.src) {
          const k = quadD(s.q, f.c);
          if (k < bd) {
            bd = k;
            o = s;
          }
        }
      }
      f.o = o;
      f.held = !!o.held && !!f.kept;
      f.wing = wing;
      f.touch = false;
      for (let i = 0; i <= 4 && !f.touch; i++)
        for (let j = 0; j <= 4; j++)
          if (touch(bil(f.q, i / 4, j / 4))) {
            f.touch = true;
            break;
          }
      f.nb = [0, 1, 2, 3].map((i) => {
        const a = f.q[i],
          b = f.q[(i + 1) & 3],
          e = nrm(sub2(b, a));
        let n = 0;
        for (const t of [0.2, 0.5, 0.8]) {
          const p = lp(a, b, t);
          if (idx.at([p[0] + e[1] * 0.04, p[1] - e[0] * 0.04], 0.01)) n++;
        }
        return n / 3;
      });
      const a = Math.max(f.la, f.lb),
        b = Math.min(f.la, f.lb),
        y1 = 0.06 / a,
        y2 = b / a;
      f.risk =
        (1 - y1 * y2) * (1.25 - y2) * ss(0.4, 0.9, a) * (0.6 + 0.8 * Math.exp((-d * d) / 0.5)) * (0.7 + 0.6 * wa) +
        rng() * 0.35;
      f.sink = rng() * 0.6 + wa * 0.5 + ss(0.1, 0.7, d) * 0.2;
      f.free = !f.fixed && !f.touch;
    }
    const free = L.filter((f) => f.free);
    free
      .filter((f) => Math.min(f.la, f.lb) > 0.3)
      .sort((a, b) => b.risk - a.risk)
      .slice(0, Math.round(free.length * 0.11))
      .forEach((f) => (f.crack = true));
    free
      .filter((f) => !f.crack)
      .sort((a, b) => b.sink - a.sink)
      .slice(0, Math.round(free.length * 0.13))
      .forEach((f) => (f.settled = true));
    let acc = 0,
      aa = 0;
    L.forEach((f, i) => {
      f.tone = clamp(rng.gauss() * 0.15, -0.26, 0.26);
      f.hue = clamp(rng.gauss() * 0.6, -1, 1);
      f.hard = rng();
      f.rnd = rng();
      f.id = i;
      acc += f.tone * f.A;
      aa += f.A;
    });
    for (const f of L) {
      f.tone -= acc / aa;
      if (f.held) {
        f.rnd = f.o.rnd;
        f.tone *= 0.8;
      }
    }
    if (wing)
      for (const f of L.slice()) {
        const nb = L.filter((o) => o.id < f.id && len2(o.c, f.c) < 1.6 && f.q.some((p) => quadD(o.q, p) < 0.02));
        if (nb.some((o) => Math.abs(o.tone - f.tone) < 0.07))
          f.tone = clamp(
            f.tone + (nb.reduce((s, o) => s + o.tone, 0) > f.tone * nb.length ? -0.07 : 0.07),
            -0.22,
            0.22,
          );
        if (f.kept || f.A < 0.58) continue;
        const q = f.q,
          x = f.la > f.lb,
          ends = (t) => (x ? [lp(q[0], q[1], t), lp(q[3], q[2], t)] : [lp(q[0], q[3], t), lp(q[1], q[2], t)]);
        const clear = (t) =>
          Math.min(...ends(t).flatMap((p) => L.flatMap((o) => (o === f ? [] : o.q.map((c) => len2(c, p))))));
        const t = [0.42, 0.58, 0.36, 0.64].reduce((m, t) =>
            Math.min(clear(t), 0.15) > Math.min(clear(m), 0.15) ? t : m,
          ),
          [a, b] = ends(t);
        const h = {
          ...f,
          q: x ? [a, q[1], q[2], b] : [a, b, q[2], q[3]],
          nb: f.nb.slice(),
          id: L.length,
          tone: f.tone > 0 ? f.tone - 0.13 : f.tone + 0.13,
          rnd: (f.rnd + 0.37) % 1,
          settled: false,
        };
        f.q = x ? [q[0], a, b, q[3]] : [q[0], q[1], b, a];
        f.nb[x ? 1 : 2] = h.nb[x ? 3 : 0] = 1;
        if (f.crack) {
          f.crack = false;
          const o = free
            .filter((o) => !o.crack && o.A < 0.58 && Math.min(o.la, o.lb) > 0.3)
            .sort((a, b) => b.risk - a.risk)[0];
          if (o) {
            o.crack = true;
            o.settled = false;
          }
        }
        for (const o of [f, h]) {
          o.c = ctr(o.q);
          [o.la, o.lb] = dims(o.q);
          o.A = o.la * o.lb;
        }
        L.push(h);
      }
    const gone = new Uint8Array(g.index.length / 3),
      ranges = [];
    for (const f of R.flags) if (!f.held) for (const pc of f.parts) for (const t of pc.tris) gone[t / 3] = 1;
    const env = { F, m, proxy, soil, grit, mean, stats, wing, ranges };
    for (const f of L) {
      if (f.held) f.exact = sampler(g, f.o);
      env.rng = makeRng(seed * 31 + f.id * 7919 + (wing ? 5 : 0));
      env.rng2 = makeRng(seed * 17 + f.id * 104729 + (wing ? 5 : 0));
      layFlag(f, env);
    }
    balance(
      m,
      t0 * 3,
      v0,
      mean.col.map((v, k) => v * (wing ? [0.945, 0.925, 0.89] : [0.89, 0.875, 0.835])[k]),
    );
    stats.tris += m.tris - t0;
    out.push({ part: R.p, geometry: m.build(), proxy: proxy.build(), gone, ranges });
  }
  stats.tris += soil.tris + grit.tris;
  return { out, soil: soil.ni ? soil.build() : null, grit: grit.ni ? grit.build() : null, stats, old };
}

function balance(m, i0, v0, want) {
  const D = m.d,
    I = m.idx,
    s = [0, 0, 0];
  let A = 0;
  for (let t = i0; t < m.ni; t += 3) {
    const a = I[t] * 20,
      b = I[t + 1] * 20,
      c = I[t + 2] * 20;
    if (D[a + 4] <= 0.7 || D[b + 4] <= 0.7 || D[c + 4] <= 0.7) continue;
    const ar = Math.abs((D[b] - D[a]) * (D[c + 2] - D[a + 2]) - (D[c] - D[a]) * (D[b + 2] - D[a + 2])) / 6;
    A += ar * 3;
    for (let e = 0; e < 3; e++) {
      const v = I[t + e] * 20,
        k = (0.82 + 0.36 * D[v + 19]) * D[v + 11] * ar;
      s[0] += D[v + 8] * k;
      s[1] += D[v + 9] * k;
      s[2] += D[v + 10] * k;
    }
  }
  if (!A) return;
  const g = s.map((v, q) => clamp((want[q] * A) / v, 0.7, 1.4));
  for (let o = v0 * 20; o < m.n * 20; o += 20)
    for (let q = 0; q < 3; q++) D[o + 8 + q] = Math.min(1, D[o + 8 + q] * g[q]);
}

function copyPieces(m, g, list) {
  if (!list.length) return;
  const { position: P, normal: N, uv: U, color: C, wind: Wd, extra: X, index: I } = g,
    map = new Int32Array(P.length / 3).fill(-1);
  while (m.cap < P.length / 3 + 30000) m.grow();
  const take = (v) => {
    if (map[v] >= 0) return map[v];
    const k = m.n++,
      D = m.d,
      o = k * 20;
    for (let c = 0; c < 3; c++) {
      D[o + c] = P[v * 3 + c];
      D[o + 3 + c] = N[v * 3 + c];
    }
    if (U) {
      D[o + 6] = U[v * 2];
      D[o + 7] = U[v * 2 + 1];
    }
    for (let c = 0; c < 4; c++) {
      D[o + 8 + c] = C[v * 4 + c];
      D[o + 12 + c] = Wd ? Wd[v * 4 + c] : 0;
      D[o + 16 + c] = X[v * 4 + c];
    }
    return (map[v] = k);
  };
  for (const pc of list) for (const t of pc.tris) m.tri(take(I[t]), take(I[t + 1]), take(I[t + 2]));
}

function layFlag(f, env) {
  const { rng, mean, wing, F } = env,
    o = f.o;
  env.stats.flags++;
  if (f.held) env.stats.held++;
  if (f.settled) env.stats.settled++;
  let q = f.q;
  if (!f.kept) {
    const g0 = wing ? rng.range(0.0012, 0.0022) : rng.range(0.002, 0.0042);
    q = inset(
      q,
      f.nb.map((n) => (n ? g0 * rng.range(0.7, 1.4) + (rng() < 0.12 && !wing ? 0.0025 : 0) : 0.003)),
    );
    const sk = f.fixed ? 0 : wing ? 0.001 : 0.003;
    q = q.map((p) => {
      const d = sub2(f.c, p),
        l = Math.hypot(d[0], d[1]),
        k = (rng() * sk) / l;
      return [p[0] + d[0] * k, p[1] + d[1] * k];
    });
  } else
    q = inset(
      q,
      f.nb.map((n) => (n ? -0.0018 : 0)),
    );
  const comp = 1 / (0.82 + 0.36 * f.rnd),
    own = o.col.map((v) => v * (0.82 + 0.36 * o.rnd));
  const tn = 1 + f.tone,
    hue = [1 + 0.07 * f.hue, 1, 1 - 0.09 * f.hue];
  f.col = mean.col.map((v, k) => mix(v, own[k], 0.45) * tn * hue[k] * comp);
  f.wet = o.wet;
  const still = f.touch || f.held ? 0 : f.fixed ? 0.5 : 1,
    y0 = mix(mean.y, o.y, 0.5);
  f.y0 = (f.touch ? o.y : y0 + 0.003) + (f.settled ? -rng.range(0.004, 0.007) : rng.range(-0.0015, 0.002)) * still;
  const ta = rng() * 6.283,
    tm = (f.settled ? rng.range(0.008, 0.013) : rng.range(0.001, 0.006)) * still;
  f.tx = Math.cos(ta) * tm;
  f.tz = Math.sin(ta) * tm;
  const walk = Math.exp((-f.d * f.d) / 0.45);
  let best = f.c,
    bd = 1e9;
  for (let i = 1; i < 6; i++)
    for (let j = 1; j < 6; j++) {
      const p = bil(q, i / 6, j / 6),
        d = F(p[0], p[1])[0] + len2(p, f.c) * 0.8;
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
  f.dc = lp(f.c, best, 0.7);
  f.dish = (0.0015 + 0.004 * walk) * (1.3 - 0.6 * f.hard) * still * clamp(Math.min(f.la, f.lb) / 0.45, 0.5, 1.2);
  f.dr = [clamp(f.la * 0.5, 0.15, 0.4), clamp(f.lb * 0.62, 0.18, 0.55)];
  f.age = clamp(0.1 + 0.65 * (1 - f.hard) * rng.range(0.5, 1.3) + 0.35 * walk, 0, 1) * (wing ? 0.75 : 1);
  f.bev = mix(0.002, 0.008, f.age) * (wing ? 0.6 : 1);
  f.deep = rng.range(0.3, 0.55);
  f.seal = rng.range(0.0005, 0.003);
  rng();
  const S = (a, b) => bil(q, a, b);
  if (f.crack) {
    env.stats.cracked++;
    const cross = f.la >= f.lb,
      L = cross ? f.la : f.lb;
    const corner = rng() < 0.08;
    let a0 = rng.range(0.36, 0.64),
      a1 = clamp(a0 + rng.range(-0.16, 0.16), 0.28, 0.72);
    if (corner) {
      a0 = rng.range(0.62, 0.7);
      a1 = rng.range(0.8, 0.86);
      if (rng() < 0.5) [a0, a1] = [a1, a0];
    }
    const C = fracture(rng, a0, a1, L),
      gp = rng.range(0.0012, 0.0022) / L,
      open = rng.range(0, 0.002) / L,
      flip = rng() < 0.5;
    const G = (t) => gp + open * (flip ? t : 1 - t);
    const map = (s, t) => (cross ? S(s, t) : S(t, s));
    const e = nrm(sub2(map(1, 0.5), map(0, 0.5))),
      drop = rng.range(0.0015, 0.003),
      lean = rng.range(0.004, 0.008) * rng.sign();
    for (const k of [0, 1]) {
      const at = (u, t) => (k ? map(mix(C(t) + G(t), 1, u), t) : map(u * (C(t) - G(t)), t)),
        w = L * (k ? 1 - a0 : a0),
        l = lean * (k ? 1 : -0.4);
      piece(f, env, {
        S: (u, v) => (cross ? at(u, v) : at(v, u)),
        la: cross ? w : f.la,
        lb: cross ? f.lb : w,
        cut: (cross ? [1, 3] : [2, 0])[k],
        dy: k ? -drop : 0.0005,
        tx: e[0] * l,
        tz: e[1] * l,
      });
    }
    return;
  }
  piece(f, env, { S, la: f.la, lb: f.lb, cut: -1, dy: 0, tx: 0, tz: 0 });
}

function piece(f, env, pc) {
  const { F, rng, m, wing } = env,
    { S, la, lb, cut } = pc;
  const hold = f.held,
    still = f.touch ? 0.3 : 1;
  const step = cut >= 0 ? 0.045 : 0.06;
  const U = lines(Math.max(la, 0.14), step),
    V = lines(Math.max(lb, 0.14), step),
    nu = U.length,
    nv = V.length;
  const loop = [];
  for (let i = 0; i < nu - 1; i++) loop.push([i, 0, 0]);
  for (let j = 0; j < nv - 1; j++) loop.push([nu - 1, j, 1]);
  for (let i = nu - 1; i > 0; i--) loop.push([i, nv - 1, 2]);
  for (let j = nv - 1; j > 0; j--) loop.push([0, j, 3]);
  const n = loop.length,
    P = loop.map(([i, j]) => S(U[i], V[j])),
    ps = [0];
  for (let k = 0; k < n; k++) ps.push(ps[k] + len2(P[k], P[(k + 1) % n]));
  const per = ps[n],
    cI = [0, nu - 1, nu - 1 + nv - 1, 2 * (nu - 1) + nv - 1];
  const cn = [S(0, 0), S(1, 0), S(1, 1), S(0, 1)],
    inw = cn.map((a, i) => {
      const e = nrm(sub2(cn[(i + 1) & 3], a));
      return [-e[1], e[0]];
    });
  const free = (k) => (hold ? ss(0.62, 0.85, holdD(P[k])) : 1);
  const chips = [],
    dmg = (0.4 + 1.2 * f.age) * (wing ? 0.7 : 1) * (f.touch ? 0.5 : 1) * (f.fixed && !hold ? 0.6 : 1);
  const lim = Math.min(wing ? 0.016 : 0.026, 0.1 * Math.min(la, lb));
  const nC = rng() < 0.25 ? 0 : Math.round(per * 1.3 * dmg * rng.range(0.4, 1.5));
  for (let c = 0; c < nC; c++) {
    const corner = rng() < 0.4,
      vol = Math.exp(rng.gauss() * 0.9),
      sz = Math.min(3.2, Math.cbrt(vol));
    const at = corner ? ps[cI[rng.int(0, 3)]] + rng.range(-0.02, 0.02) : rng() * per;
    const dep = Math.min(lim, (corner ? 0.012 : 0.006) * sz),
      wid = Math.max(0.04, dep * rng.range(2.5, 4.5));
    chips.push([(at + per) % per, wid, dep, rng.range(0.25, 0.6), rng() < 0.35 ? 1 : 0.4]);
  }
  const cr = [0, 1, 2, 3].map((i) =>
    i === cut || ((i + 3) & 3) === cut
      ? 0.004
      : Math.min(lim, (0.003 + 0.014 * f.age) * rng.range(0.5, 1.4) * (wing ? 0.7 : 1)),
  );
  const bite = new Float64Array(n),
    chip = new Float64Array(n),
    bev = new Float64Array(n),
    sd = f.id * 3.7;
  for (let k = 0; k < n; k++) {
    const side = loop[k][2],
      onCut = side === cut,
      fr = free(k);
    let b = onCut || wing ? 0 : 0.0015 * noise(P[k][0] * 4 + sd, P[k][1] * 5, 17) * dmg,
      ch = 0,
      sc = 0;
    for (const c of chips) {
      let d = Math.abs(ps[k] - c[0]);
      d = Math.min(d, per - d);
      if (d < c[1]) {
        const r = 1 - d / c[1],
          v = c[2] * Math.pow(r, 0.7) * (onCut ? 0.15 : 1);
        if (v > b) {
          b = v;
          ch = c[4] * Math.min(1, r * 1.5);
          sc = c[3];
        }
      }
    }
    bite[k] = b * fr;
    chip[k] = ch * fr;
    bev[k] = (onCut ? 0.002 : f.bev * (0.6 + 0.8 * noise(P[k][0] * 5, P[k][1] * 5 + sd, 23))) + b * sc * 0.4 * fr;
    if (hold) bev[k] = mix(0.005, bev[k], fr);
  }
  const prof = [0, 1, 2, 3].map((s) => {
    const L = s & 1 ? nv : nu;
    return { b: new Float64Array(L), c: new Float64Array(L) };
  });
  const put = (k, s) => {
    const [i, j] = loop[k],
      q = prof[s],
      t = s & 1 ? j : i;
    q.b[t] = bite[k] + bev[k];
    q.c[t] = chip[k];
  };
  for (let k = 0; k < n; k++) put(k, loop[k][2]);
  for (let c = 0; c < 4; c++) put(cI[c], (c + 3) & 3);
  for (let c = 0; c < 4; c++) {
    const r = cr[c] * free(cI[c]);
    if (r < 0.003) continue;
    for (const s of [c, (c + 3) & 3]) {
      const T = s & 1 ? V : U,
        L = s & 1 ? lb : la,
        end = s & 1 ? c >= 2 : c === 1 || c === 2;
      for (let t = 0; t < T.length; t++) {
        const d = (end ? 1 - T[t] : T[t]) * L;
        if (d < r) {
          const x = 1 - d / r;
          prof[s].b[t] += r * 0.5 * (1 - Math.sqrt(Math.max(0, 1 - x * x)));
        }
      }
    }
  }
  for (let s = 0; s < 4; s++) {
    const T = s & 1 ? V : U,
      L = s & 1 ? lb : la,
      B = prof[s].b,
      K = 0.75;
    for (let t = 1; t < T.length; t++) B[t] = Math.max(B[t], B[t - 1] - K * (T[t] - T[t - 1]) * L);
    for (let t = T.length - 2; t >= 0; t--) B[t] = Math.max(B[t], B[t + 1] - K * (T[t + 1] - T[t]) * L);
  }
  const G = new Float64Array(nu * nv * 3),
    CH = new Float32Array(nu * nv);
  const remap = (t, L, b0, b1) => {
    const cap = L * 0.22;
    b0 = Math.min(b0, cap);
    b1 = Math.min(b1, cap);
    const R = Math.min(L / 2, Math.max(0.2, 4 * Math.max(b0, b1))),
      d = t * L;
    if (d < R) return (b0 + d * (1 - b0 / R)) / L;
    if (L - d < R) return (L - b1 - (L - d) * (1 - b1 / R)) / L;
    return t;
  };
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const g = j * nu + i;
      const p = S(remap(U[i], la, prof[3].b[j], prof[1].b[j]), remap(V[j], lb, prof[0].b[i], prof[2].b[i]));
      G[g * 3] = p[0];
      G[g * 3 + 2] = p[1];
      const f4 = (c, d) => c * Math.max(0, 1 - d / 0.045);
      CH[g] = Math.max(
        f4(prof[0].c[i], V[j] * lb),
        f4(prof[2].c[i], (1 - V[j]) * lb),
        f4(prof[3].c[j], U[i] * la),
        f4(prof[1].c[j], (1 - U[i]) * la),
      );
    }
  const dir = f.w.dir,
    H = (x, z) => {
      const rx = x - f.c[0],
        rz = z - f.c[1],
        ex = x - f.dc[0],
        ez = z - f.dc[1],
        al = (ex * dir[0] + ez * dir[1]) / f.dr[1],
        ac = (ez * dir[0] - ex * dir[1]) / f.dr[0];
      const dish = Math.exp(-(al * al + ac * ac) * 1.3);
      let h =
        f.y0 +
        pc.dy +
        (f.tx + pc.tx) * rx +
        (f.tz + pc.tz) * rz -
        f.dish * dish +
        (noise(x * 2.3 + sd, z * 2.3, 5) - 0.5) * 0.0025 * still;
      h = clamp(h, f.y0 - 0.011, f.y0 + 0.006);
      if (hold) {
        const k = ss(0.62, 0.9, holdD([x, z]));
        return k <= 0 ? f.exact(x, z) : mix(f.exact(x, z), h, k);
      }
      return h;
    };
  pc.H = H;
  const b0 = m.n,
    i0 = m.ni,
    tag = -(4 + f.id + (wing ? 1000 : 0) + 0.1 + 0.8 * f.age),
    off = [0, 1, 2, 3].map((s) => (s === cut ? 8 : 0));
  const col = [0, 0, 0],
    ex = [0, 0, 0, f.rnd],
    wd = [tag, 0, 0, 0];
  m.col = col;
  m.ex = ex;
  m.wind = wd;
  const mossK = wing ? 0.25 : 1;
  const paint = (x, z, e, ch, ring) => {
    const [d, pd, mo, wa] = F(x, z),
      nz = noise(x * 2.4 + 1.3, z * 2.4, 61),
      walk = Math.exp((-d * d) / 0.3),
      outer = ss(-0.4, 0, pd);
    const rimK = 1 - ss(0.0, 0.05 + 0.08 * outer, e);
    const wear = clamp(walk * (0.85 + 0.5 * (nz - 0.5)) * (1 - 0.6 * rimK) * (0.8 + 0.4 * (1 - f.hard)), 0, 1);
    const moss = clamp(
      rimK * (0.45 + outer) * (0.5 + mo) * ss(0.4, 0.62, nz + 0.1 * outer + 0.08 * wa) * (1.1 - walk) * mossK,
      0,
      0.85,
    );
    const k = (0.88 + 0.24 * noise(x * 4.5 + sd, z * 4.5, 9)) * (1 + 0.12 * ch) * (ring > 1 ? 0.93 : 1);
    const dirt = clamp(
      ((rimK > 0 ? rimK * (0.25 + 0.7 * noise(x * 9, z * 9, 63)) * (1 - 0.6 * walk) : 0) +
        outer * ss(0.4, 0.7, nz + 0.2 * outer) * 0.6) *
        (wing ? 0.12 : 0.55),
      0,
      0.6,
    );
    col[0] = Math.min(1, mix(f.col[0] * k, 0.085, dirt));
    col[1] = Math.min(1, mix(f.col[1] * k, 0.07, dirt));
    col[2] = Math.min(1, mix(f.col[2] * k, 0.052, dirt));
    m.ao = ring > 1 ? 0.93 : 1 - 0.12 * dirt;
    ex[0] = wing ? 0.66 + 0.3 * wear : wear * 0.9;
    ex[1] = moss;
    ex[2] = f.wet;
    wd[2] = -(1 + wear);
  };
  const uv = [0, 0],
    setD = (i, j) => {
      const a = U[i] * la,
        b = V[j] * lb;
      wd[1] = b + off[0];
      wd[3] = lb - b + off[2];
      uv[0] = a + off[3];
      uv[1] = la - a + off[1];
    };
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const g = j * nu + i,
        x = G[g * 3],
        z = G[g * 3 + 2];
      const e = Math.min(U[i] * la, (1 - U[i]) * la, V[j] * lb, (1 - V[j]) * lb);
      setD(i, j);
      let y = H(x, z);
      const ease = hold ? ss(0.62, 0.9, holdD([x, z])) : 1;
      y -= ease * (0.001 * f.age * (1 - ss(0, 0.04, e)) + CH[g] * 0.0025);
      G[g * 3 + 1] = y;
      paint(x, z, e, CH[g], 0);
      m.v(x, y, z, 0, 1, 0, uv[0], uv[1]);
    }
  for (let j = 0; j < nv - 1; j++)
    for (let i = 0; i < nu - 1; i++) {
      const a = b0 + j * nu + i,
        b = a + 1,
        c = a + nu + 1,
        d = a + nu;
      if ((i + j) & 1) {
        m.tri(a, c, b);
        m.tri(a, d, c);
      } else {
        m.tri(a, d, b);
        m.tri(b, d, c);
      }
    }
  m.smooth(b0, i0);
  let prev = loop.map(([i, j]) => b0 + j * nu + i);
  const bot = Math.min(f.o.bot, -0.04),
    rings = [
      [0.6, 0.3, 0.95],
      [1, 1, 0.8],
      [1, -1, 0.05],
    ];
  const outN = loop.map(([i, j, s], k) => {
    const a = inw[s];
    if (!cI.includes(k)) return [-a[0], -a[1]];
    const b = inw[(s + 3) & 3];
    return nrm([-a[0] - b[0], -a[1] - b[1]]);
  });
  rings.forEach(([fo, dr, up], r) => {
    const cur = [];
    for (let k = 0; k < n; k++) {
      const [i, j] = loop[k],
        g = j * nu + i,
        w = bev[k],
        o = w * fo * (cI.includes(k) ? 1.3 : 1);
      const x = G[g * 3] + outN[k][0] * o,
        z = G[g * 3 + 2] + outN[k][1] * o,
        y = dr < 0 ? Math.min(bot, G[g * 3 + 1] - 0.03) : G[g * 3 + 1] - Math.max(0.0012, w * dr * f.deep);
      setD(i, j);
      paint(x, z, 0, chip[k], r + 1);
      const hn = Math.sqrt(1 - up * up);
      cur.push(m.v(x, y, z, outN[k][0] * hn, up, outN[k][1] * hn, uv[0], uv[1]));
    }
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n;
      m.quad(prev[k], prev[k2], cur[k2], cur[k]);
    }
    prev = cur;
  });
  {
    const d = m.d;
    for (let k = 0; k < n; k++) {
      const [i, j] = loop[k],
        o = (b0 + j * nu + i) * 20 + 3,
        t = 0.03 + 0.07 * f.age;
      d[o] += outN[k][0] * t;
      d[o + 2] += outN[k][1] * t;
      const l = Math.hypot(d[o], d[o + 1], d[o + 2]);
      d[o] /= l;
      d[o + 1] /= l;
      d[o + 2] /= l;
    }
  }
  {
    const X = env.proxy,
      a = clamp(Math.round(la / 0.12), 2, 9),
      b = clamp(Math.round(lb / 0.12), 2, 9),
      s0 = X.n,
      t0 = X.ni,
      hc = H(f.c[0], f.c[1]);
    X.col = f.col;
    X.ao = 1;
    X.ex = [0, 0, f.wet, f.rnd];
    X.wind = [0, 0, 0, 0];
    for (let j = 0; j <= b; j++)
      for (let i = 0; i <= a; i++) {
        const p = S(i / a, j / b),
          e = Math.min(i / a, 1 - i / a) * la,
          e2 = Math.min(e, Math.min(j / b, 1 - j / b) * lb);
        paint(p[0], p[1], Math.max(e2, 0.03), 0, 0);
        X.ex[0] = ex[0];
        X.ex[1] = ex[1] * 0.5;
        const h = (X.wind[1] = H(p[0], p[1]));
        X.v(p[0], Math.max(h, hc - 0.002), p[1], 0, 1, 0, 0, 0);
      }
    for (let j = 0; j < b; j++)
      for (let i = 0; i < a; i++) {
        const v = s0 + j * (a + 1) + i;
        X.quad(v, v + a + 1, v + a + 2, v + 1);
      }
    if (!hold) env.ranges.push([t0, X.ni, f.seal]);
  }
  dress(f, env, pc, cn, inw);
}

function dress(f, env, pc, cn, inw) {
  const { F, rng2: rng, soil, grit } = env,
    { S, la, lb, cut, H } = pc;
  const col = [0, 0, 0],
    ex = [0, 0, 0.3, 0.5];
  soil.col = col;
  soil.ex = ex;
  soil.ao = 0.7;
  for (let s = 0; s < 4; s++) {
    const L = s & 1 ? lb : la,
      isCut = s === cut,
      nb = isCut ? 1 : f.nb[s];
    if (!nb && !f.wing) continue;
    const at = (t) => (s === 0 ? S(t, 0) : s === 1 ? S(1, t) : s === 2 ? S(1 - t, 1) : S(0, 1 - t));
    const N = Math.max(2, Math.round(L / 0.1)),
      o = [-inw[s][0], -inw[s][1]],
      reach = nb ? 0.03 : 0.012;
    let prev = -1;
    for (let i = 0; i <= N; i++) {
      const t = i / N,
        p = at(t),
        e = nrm(sub2(cn[(s + 1) & 3], cn[s])),
        ext = i === 0 ? -0.02 : i === N ? 0.02 : 0;
      const x = p[0] + e[0] * ext,
        z = p[1] + e[1] * ext,
        [d, pd, mo, wa] = F(x, z),
        walk = Math.exp((-d * d) / 0.2),
        outer = ss(-0.45, 0, pd);
      const nz = fbm(x * 3.1, z * 3.1, 301, 2),
        mossy = ss(0.45, 0.65, fbm(x * 2.6, z * 2.6, 303, 2) + 0.1 * outer + 0.1 * (mo - 0.5) - 0.15 * walk);
      const full = ss(
        0.34,
        0.56,
        nz + (f.wing ? 0.08 : 0.03) + 0.1 * outer - 0.06 * walk + 0.2 * (noise(x * 7, z * 7, 305) - 0.5),
      );
      let y = H(x, z) - (isCut ? mix(0.006, 0.003, full) : mix(0.008, f.wing ? 0.003 : 0.002, full));
      if (f.held) y = Math.min(y, f.exact(x, z) - 0.003);
      const k = (0.9 + 0.4 * noise(x * 14, z * 14, 302)) * mix(0.9, 1.3, full) * (f.wing ? 1.5 : 1.1),
        gm = mossy * 0.5;
      soil.ao = mix(0.85, 1, full);
      col[0] = mix(0.085 * k, 0.05, gm);
      col[1] = mix(0.07 * k, 0.06, gm);
      col[2] = mix(0.055 * k, 0.025, gm);
      ex[1] = mossy * 0.6;
      ex[2] = 0.25 + 0.3 * wa;
      const b = soil.v(x - o[0] * 0.03, y - 0.01, z - o[1] * 0.03, 0, 1, 0, x, z);
      soil.v(x, y, z, 0, 1, 0, x, z);
      soil.v(x + o[0] * reach, y - 0.008, z + o[1] * reach, 0, 1, 0, x, z);
      if (prev >= 0) {
        soil.quad(prev, b, b + 1, prev + 1);
        soil.quad(prev + 1, b + 1, b + 2, prev + 2);
      }
      prev = b;
    }
    if (!nb || isCut || holdD(lp(cn[s], cn[(s + 1) & 3], 0.5)) < 0.75 + L / 2 || PERCH.some((c) => len2(c, f.c) < 1))
      continue;
    if (s > 1 && rng() < 0.5) continue;
    const mid = at(0.5),
      [d, pd, mo, wa] = F(mid[0], mid[1]),
      walk = Math.exp((-d * d) / 0.2);
    const ng = Math.floor(
      L * (1 + 5 * (1 - walk)) * (f.wing ? 0.5 : 1) * rng() * (fbm(mid[0] * 2, mid[1] * 2, 77, 2) > 0.47 ? 1.6 : 0.2),
    );
    const cl = rng();
    for (let g = 0; g < ng; g++) {
      const t = clamp(cl + rng.gauss() * 0.12, 0.02, 0.98),
        p = at(t),
        r = 0.003 + 0.009 * rng() ** 2,
        oo = rng.range(0.0, 0.012);
      const k = rng.range(0.7, 1.3);
      pebble(grit, rng, p[0] + o[0] * oo, H(p[0], p[1]) - 0.01, p[1] + o[1] * oo, r, [0.11 * k, 0.097 * k, 0.08 * k]);
    }
    const grow = (1 - walk) * (0.4 + mo) * (0.6 + 0.8 * wa) + ss(-0.4, 0, pd) * 0.4;
    if (rng() < grow * 0.4 * Math.min(1.5, L / 0.5)) {
      const t = rng() < 0.6 ? (rng() < 0.5 ? rng.range(0, 0.12) : rng.range(0.88, 1)) : rng(),
        e = sub2(cn[(s + 1) & 3], cn[s]);
      const cnt = rng.int(1, 3);
      for (let c = 0; c < cnt; c++) {
        const q = at(clamp(t + (c ? rng.range(-0.15, 0.15) : 0), 0, 1)),
          r = rng.range(0.025, 0.06) * (c ? 0.6 : 1);
        cushion(soil, rng, q[0] + o[0] * 0.006, H(q[0], q[1]) - 0.004, q[1] + o[1] * 0.006, r, Math.atan2(e[1], e[0]));
      }
      soil.col = col;
      soil.ex = ex;
      soil.ao = 0.7;
    }
  }
}

function cushion(m, rng, x, y, z, r, ang) {
  const K = 9,
    ca = Math.cos(ang),
    sa = Math.sin(ang),
    el = rng.range(0.4, 0.65),
    th = rng.range(0.006, 0.011),
    tone = rng.range(0.8, 1.2),
    b0 = m.n,
    i0 = m.ni;
  m.ex = [0, 1, 0.35, rng()];
  m.col = [0.062 * tone, 0.074 * tone, 0.028 * tone];
  m.ao = 1;
  const c = m.v(x, y + th, z, 0, 1, 0, x, z),
    R = Array.from({ length: K }, () => r * rng.range(0.7, 1.25));
  [
    [0.6, 0.75, 0.9],
    [1, -0.8, 0.6],
  ].forEach(([s, hh, k], j) => {
    m.col = [0.058 * tone * k, 0.07 * tone * k, 0.026 * tone * k];
    m.ao = 0.9 - 0.2 * j;
    m.ex = [0, j ? 0.7 : 1, 0.35, 0.5];
    for (let i = 0; i < K; i++) {
      const a = (i / K) * 6.2832,
        u = Math.cos(a) * R[i] * s,
        v = Math.sin(a) * R[i] * s * el;
      m.v(x + u * ca - v * sa, y + th * hh, z + u * sa + v * ca, 0, 1, 0, x, z);
    }
  });
  for (let i = 0; i < K; i++) {
    const a = c + 1 + i,
      b = c + 1 + ((i + 1) % K);
    m.tri(c, b, a);
    m.tri(a, b, b + K);
    m.tri(a, b + K, a + K);
  }
  m.smooth(b0, i0);
}

function strip(g, old) {
  const { position: P, index: I } = g,
    drop = new Uint8Array(I.length / 3);
  let n = 0;
  for (const { tris: T } of pieces(g)) {
    if (T.length > 400) continue;
    const v0 = I[T[0]] * 3;
    if (P[v0 + 1] > 0.05 || !old.m.has(Math.floor(P[v0] * 2) * 4096 + Math.floor(P[v0 + 2] * 2))) continue;
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9,
      y1 = -9,
      sx = 0,
      sz = 0;
    for (const t of T)
      for (let e = 0; e < 3; e++) {
        const v = I[t + e] * 3,
          x = P[v],
          z = P[v + 2];
        sx += x;
        sz += z;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
        if (P[v + 1] > y1) y1 = P[v + 1];
      }
    if (y1 > 0.05 || x1 - x0 > 1.8 || z1 - z0 > 1.8) continue;
    const c = [sx / T.length / 3, sz / T.length / 3];
    if (!old.at(c, 0.03)) continue;
    let k = 0;
    for (let a = 0; a < 8; a++)
      if (old.at([c[0] + Math.cos(a * 0.785) * 0.09, c[1] + Math.sin(a * 0.785) * 0.09], 0.015)) k++;
    if (k < 6) continue;
    for (const t of T) drop[t / 3] = 1;
    n += T.length;
  }
  if (!n) return null;
  const J = new Uint32Array(I.length - n * 3);
  let w = 0;
  for (let t = 0; t < drop.length; t++)
    if (!drop[t]) {
      J[w++] = I[t * 3];
      J[w++] = I[t * 3 + 1];
      J[w++] = I[t * 3 + 2];
    }
  return { ...g, index: J };
}

const whash = (i, k) => {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 7, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
const { x0, z0, c } = FM,
  NX = Math.ceil((FM.x1 - x0) / c),
  NZ = Math.ceil((FM.z1 - z0) / c);
const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

function dist(d) {
  const D = 1.4142;
  for (const s of [1, -1])
    for (let k = s > 0 ? NX + 1 : d.length - NX - 2, e = s > 0 ? d.length : 0; k !== e; k += s) {
      let v = d[k];
      if (!v) continue;
      const r = k - s * NX;
      let w = d[k - s] + 1;
      if (w < v) v = w;
      w = d[r] + 1;
      if (w < v) v = w;
      w = d[r - 1] + D;
      if (w < v) v = w;
      w = d[r + 1] + D;
      if (w < v) v = w;
      d[k] = v;
    }
}

function bakeWater(parts, swaps) {
  const N = NX * NZ,
    id = new Int32Array(N).fill(-1),
    top = new Float32Array(N).fill(-9),
    own = new Float32Array(N);
  let base = 0,
    cur = 0,
    first = 1e9,
    wa = 0,
    wb = 0,
    we = 0;
  const raster = (P, a, b, e) => {
    const ax = (P[3 * a] - x0) / c,
      az = (P[3 * a + 2] - z0) / c,
      ux = (P[3 * b] - x0) / c - ax,
      uz = (P[3 * b + 2] - z0) / c - az,
      vx = (P[3 * e] - x0) / c - ax,
      vz = (P[3 * e + 2] - z0) / c - az;
    const det = ux * vz - vx * uz;
    if (Math.abs(det) < 1e-9) return;
    const i0 = Math.max(0, Math.floor(ax + Math.min(0, ux, vx))),
      i1 = Math.min(NX - 1, Math.ceil(ax + Math.max(0, ux, vx))),
      j0 = Math.max(0, Math.floor(az + Math.min(0, uz, vz))),
      j1 = Math.min(NZ - 1, Math.ceil(az + Math.max(0, uz, vz)));
    const ya = P[3 * a + 1],
      yb = P[3 * b + 1],
      ye = P[3 * e + 1],
      inv = 1 / det;
    for (let j = j0; j <= j1; j++) {
      const pz = j + 0.5 - az;
      for (let i = i0; i <= i1; i++) {
        const px = i + 0.5 - ax,
          u = (px * vz - vx * pz) * inv,
          v = (ux * pz - px * uz) * inv;
        if (u < -0.01 || v < -0.01 || u + v > 1.01) continue;
        const k = j * NX + i,
          w = 1 - u - v,
          y = ya * w + yb * u + ye * v;
        if (cur >= first) {
          if (id[k] >= first || (id[k] >= 0 && y <= top[k])) continue;
          own[k] = wa * w + wb * u + we * v;
        } else if (y <= top[k]) continue;
        top[k] = y;
        id[k] = cur;
      }
    }
  };
  for (const p of parts) {
    if (p.mat !== 'pave' || p.instances || !p.geometry?.index) continue;
    const { position: P, normal: Nn, index: I } = p.geometry,
      nv = P.length / 3,
      gone = swaps.get(p.geometry)?.gone;
    const par = new Int32Array(nv),
      map = new Int32Array(nv).fill(-1);
    for (let i = 0; i < nv; i++) par[i] = i;
    const f = (i) => {
      while (par[i] !== i) i = par[i] = par[par[i]];
      return i;
    };
    for (let t = 0; t < I.length; t += 3) {
      const a = f(I[t]);
      par[f(I[t + 1])] = a;
      par[f(I[t + 2])] = a;
    }
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t];
      if (Nn[3 * a + 1] < 0.6 || P[3 * a + 1] > 0.25) continue;
      const r = f(a);
      if (map[r] < 0) map[r] = base++;
      if (gone && gone[t / 3]) continue;
      cur = map[r];
      raster(P, a, I[t + 1], I[t + 2]);
    }
  }
  first = base;
  const seal = [];
  for (const sw of swaps.values()) {
    const { position: P, index: I, wind: Wd } = sw.proxy;
    for (const [t0, t1, sl] of sw.ranges) {
      cur = base++;
      seal[cur] = sl;
      for (let t = t0; t < t1; t += 3) {
        const a = I[t],
          b = I[t + 1],
          e = I[t + 2];
        wa = Wd[4 * a + 1];
        wb = Wd[4 * b + 1];
        we = Wd[4 * e + 1];
        raster(P, a, b, e);
      }
    }
  }
  const J0 = 1,
    J1 = NZ - 2;
  const add = [];
  for (let pass = 0; pass < 2; pass++) {
    add.length = 0;
    for (let j = J0; j <= J1; j++)
      for (let i = 1, k = j * NX + 1; i < NX - 1; i++, k++) {
        if (id[k] >= 0) continue;
        const q =
          id[k - 1] >= 0 ? k - 1 : id[k + 1] >= 0 ? k + 1 : id[k - NX] >= 0 ? k - NX : id[k + NX] >= 0 ? k + NX : -1;
        if (q >= 0) add.push(k, q);
      }
    for (let n = 0; n < add.length; n += 2) {
      id[add[n]] = id[add[n + 1]];
      own[add[n]] = own[add[n + 1]];
      top[add[n]] = top[add[n + 1]];
    }
  }
  const S = new Float64Array(base * 5),
    dj = new Float32Array(N),
    dm = new Float32Array(N);
  for (let j = J0; j <= J1; j++)
    for (let i = 1, k = j * NX + 1; i < NX - 1; i++, k++) {
      const s = id[k];
      if (s < 0) continue;
      const o = s * 5;
      S[o] += i;
      S[o + 1] += j;
      S[o + 2] += i * i;
      S[o + 3] += j * j;
      S[o + 4]++;
      dm[k] = 1e6;
      if (id[k + 1] === s && id[k + NX] === s) dj[k] = 1e6;
    }
  const F = new Float32Array(base * 10);
  for (let s = 0; s < base; s++) {
    const o = s * 5,
      n = S[o + 4];
    if (!n) continue;
    const mx = S[o] / n,
      mz = S[o + 1] / n,
      ang = whash(s, 1) * 6.283,
      tilt = 0.45 * (0.5 + 0.8 * whash(s, 2)),
      big = n * c * c > 0.08;
    F.set(
      [
        mx,
        mz,
        1 / Math.max(2, Math.sqrt(Math.max(1, S[o + 2] / n - mx * mx + S[o + 3] / n - mz * mz)) * 1.7),
        Math.cos(ang) * tilt,
        Math.sin(ang) * tilt,
        big ? 0.5 * whash(s, 3) : -1,
        (whash(s, 4) - 0.5) * 0.8,
        (whash(s, 5) - 0.5) * 0.8,
        (whash(s, 6) - 0.5) * (big ? 0.5 : 0.35),
        q8(whash(s, 7)),
      ],
      s * 10,
    );
  }
  dist(dj);
  dist(dm);
  const flow = route(id, first, own, top, dj, seal, F);
  const data = new Uint8Array(N * 4);
  new Uint32Array(data.buffer).fill(0x80000080);
  for (let j = J0; j <= J1; j++)
    for (let i = 1, k = j * NX + 1; i < NX - 1; i++, k++) {
      const s = id[k];
      if (s < 0) continue;
      const q = s * 10,
        o = k * 4;
      let v = F[q + 8];
      if (s >= first) v = flow[k];
      else if (F[q + 5] >= 0) {
        const x = (i - F[q]) * F[q + 2],
          z = (j - F[q + 1]) * F[q + 2],
          ex = x - F[q + 6],
          ez = z - F[q + 7];
        v += x * F[q + 3] + z * F[q + 4] + (0.35 - (ex * ex + ez * ez)) * F[q + 5];
      }
      data[o] = q8(0.5 + v * 0.6);
      data[o + 1] = q8((dj[k] * c) / 0.25);
      data[o + 2] = q8((dm[k] * c) / 0.6);
      data[o + 3] = F[q + 9];
    }
  return { data, nx: NX, nz: NZ, flow: flow.stats };
}

const TGT = [
  [-0.06, 0.27],
  [-0.16, 0.27],
];
function route(id, first, own, top, dj, seal, F) {
  const N = NX * NZ,
    k0 = Math.max(1, Math.floor((clayZ - z0) / c)) * NX,
    cells = [],
    D4 = [-1, 1, -NX, NX];
  const [h, L, V, Wd, T, out] = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(N)),
    par = new Int32Array(N).fill(-2),
    dep = new Int32Array(N).fill(-1);
  const zOf = (k) => z0 + ((k / NX) | 0) * c,
    inside = (q) => q >= k0 && id[q] >= 0 && (id[q] >= first || top[q] > -0.012);
  let sup = 0,
    kept = 0,
    wet = 0,
    mx = 0;
  for (let k = k0; k < N - NX; k++) {
    if (!inside(k)) continue;
    const s = id[k];
    cells.push(k);
    const x = x0 + (k % NX) * c,
      z = zOf(k),
      sh = (s * 7.31) % 50;
    h[k] =
      (s >= first ? own[k] : top[k]) +
      (fbm(x * 3.2 + sh, z * 3.2, 411, 3) - 0.5) * 0.004 +
      (noise(x * 11 + sh, z * 11, 412) - 0.5) * 0.0004 +
      (dj[k] < 1.5 ? (seal[s] ?? 0.0015) : 0);
    sup += V[k] = 0.002 * Math.max(0, waterAt(x, z) - 0.05) + 0.0002;
  }
  const H = [],
    sw = (a, b) => {
      const t = H[a];
      H[a] = H[b];
      H[b] = t;
    };
  const push = (k) => {
    let i = H.push(k) - 1;
    for (let p; i && L[H[(p = (i - 1) >> 1)]] > L[k]; i = p) sw(i, p);
  };
  const pop = () => {
    const k = H[0],
      e = H.pop();
    if (!H.length) return k;
    H[0] = e;
    for (let i = 0, m; ; i = m) {
      m = i;
      for (const a of [2 * i + 1, 2 * i + 2]) if (a < H.length && L[H[a]] < L[H[m]]) m = a;
      if (m === i) return k;
      sw(i, m);
    }
  };
  for (const k of cells)
    if (D4.some((d) => !inside(k + d))) {
      L[k] = h[k];
      par[k] = -1;
      push(k);
    }
  const order = [],
    basins = [];
  while (H.length) {
    const k = pop();
    order.push(k);
    for (const d of D4) {
      const q = k + d;
      if (!inside(q) || par[q] !== -2) continue;
      par[q] = k;
      L[q] = Math.max(h[q], L[k] + 1e-6);
      if (L[q] - h[q] > 2e-5) {
        dep[q] = dep[k] >= 0 ? dep[k] : basins.push({ root: q, C: [], v: 0 }) - 1;
        basins[dep[q]].C.push(q);
      }
      push(q);
    }
  }
  for (let n = order.length - 1; n >= 0; n--) {
    const k = order[n];
    let v = (T[k] = Math.max(0, V[k] - 1e-5));
    if (dep[k] >= 0) {
      const B = basins[dep[k]],
        C = B.C;
      B.v += v;
      v = 0;
      if (k === B.root) {
        C.sort((a, b) => h[a] - h[b]);
        let lev = h[C[0]],
          i = 1;
        v = B.v;
        for (; i <= C.length; i++) {
          const up = Math.max(0, (i < C.length ? h[C[i]] : L[k]) - lev);
          if (up * i > v) {
            lev += v / i;
            v = 0;
            break;
          }
          v -= up * i;
          lev += up;
        }
        for (let q = 0; q < Math.min(i, C.length); q++) {
          const w = (Wd[C[q]] = lev - h[C[q]]);
          kept += w;
          if (w > 5e-4) wet++;
          if (w > mx) mx = w;
        }
      }
    }
    if (par[k] >= 0) V[par[k]] += v;
  }
  const acc = new Float64Array(F.length),
    st = [
      [0, 0, 0],
      [0, 0, 0],
    ],
    reg = (k) => (zOf(k) < (W.L.wz1 ?? -1e9) ? 1 : 0),
    mine = cells.filter((k) => id[k] >= first);
  for (const k of mine) {
    const s = id[k] * 3;
    acc[s] += h[k];
    acc[s + 1] += Wd[k];
    acc[s + 2]++;
  }
  for (const k of mine) {
    const s = id[k],
      o = s * 3,
      n = acc[o + 2],
      a = st[reg(k)];
    const v = (out[k] =
      (Math.min(Wd[k], 0.005) - (acc[o + 1] / n) * 0.6 + acc[o] / n - h[k]) * 100 +
      Math.min(1, Math.log1p(T[k] / 0.002) / 4) * 0.15 +
      F[s * 10 + 8] * 0.8);
    a[0] += v;
    a[1] += v * v;
    a[2]++;
  }
  for (const k of mine) {
    const g = reg(k),
      [s, q, n] = st[g],
      m = s / n;
    out[k] = TGT[g][0] + ((out[k] - m) / Math.sqrt(Math.max(q / n - m * m, 1e-9))) * TGT[g][1];
  }
  const A = c * c * 1000;
  out.stats = {
    supplyL: sup * A,
    keptL: kept * A,
    cover: wet / cells.length,
    meanMm: (kept / (wet || 1)) * 1000,
    maxMm: mx * 1000,
    basins: basins.length,
  };
  return out;
}

export function work(parts, opt) {
  const t0 = performance.now(),
    R = buildPaving(parts, opt);
  if (!R) return null;
  const map = bakeWater(parts, new Map(R.out.map((o) => [o.part.geometry, o])));
  const swap = R.out.map((o) => ({ i: o.part.i, geometry: o.geometry, proxy: o.proxy })),
    gens = new Set(R.out.map((o) => o.part.gen));
  for (const p of parts)
    if ((p.mat === 'soil' || p.mat === 'rock') && gens.has(p.gen) && p.gen !== 'wing') {
      const g = strip(p.geometry, R.old);
      if (g) swap.push({ i: p.i, index: g.index });
    }
  return {
    swap,
    map,
    soil: R.soil,
    grit: R.grit,
    gen: R.out[0].part.gen,
    stats: { ...R.stats, water: map.flow, ms: Math.round(performance.now() - t0) },
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope)
  self.onmessage = ({ data }) => {
    try {
      const R = work(data.parts, data.opt),
        tr = new Set();
      const scan = (o) => {
        for (const v of Object.values(o || {}))
          if (v?.buffer) tr.add(v.buffer);
          else if (v && typeof v === 'object') scan(v);
      };
      let F = null;
      if (data.flags && R) {
        const i = data.parts.find((p) => p.name === 'arch-wing-pave')?.i,
          g = R.swap.find((s) => s.i === i && s.geometry)?.geometry;
        if (g?.wind) F = structuredClone(g);
      }
      scan(R);
      self.postMessage(R, [...tr]);
      if (data.flags && R) {
        let out = [null, []];
        if (F)
          import('../../../../fast/cpu/flags-worker.js')
            .then((m) => {
              out = m.modelFlags(F, data.flags);
            })
            .catch(() => {})
            .then(() => {
              try {
                self.postMessage({ flags: out[0] }, out[1]);
              } catch {
                self.postMessage({ flags: null });
              }
            });
        else self.postMessage({ flags: null });
      }
    } catch (e) {
      self.postMessage({ error: String(e.stack || e) });
    }
  };
