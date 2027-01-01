import { add, sub, scale, madd, dot, cross, len, norm } from '../../../../engine/math.js';
import { noise } from '../../../layout.js';
import { STAGE } from '../../../gen/arch-wing-plan.js';
import { pieces, Buf, ATTR, hash, clamp, mix } from './woodA-util.js';

const at = (A, v) => [A[v * 3], A[v * 3 + 1], A[v * 3 + 2]];
export const BENCH = [3.75, 0.45, -0.1];

function frameOf(g, q) {
  const P = g.position,
    U = g.uv,
    I = g.index;
  let best = null,
    ba = 0,
    area = 0;
  const F = [];
  for (const t of q.tris) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      e1 = sub(at(P, b), at(P, a)),
      e2 = sub(at(P, c), at(P, a)),
      n = cross(e1, e2),
      A = len(n) / 2;
    if (A < 1e-9) continue;
    area += A;
    const u1 = U[b * 2] - U[a * 2],
      u2 = U[c * 2] - U[a * 2],
      det = u1 * (U[c * 2 + 1] - U[a * 2 + 1]) - u2 * (U[b * 2 + 1] - U[a * 2 + 1]);
    const f = {
      n: scale(n, 0.5 / A),
      A,
      d: Math.abs(det) > 1e-12 ? norm(scale(sub(scale(e2, u1), scale(e1, u2)), Math.sign(det))) : null,
    };
    F.push(f);
    if (f.d && A > ba) {
      ba = A;
      best = f;
    }
  }
  if (!best) return null;
  let T = best.d;
  let N = best.n,
    na = 0;
  const cand = [];
  for (const c of F.slice().sort((a, b) => b.A - a.A)) {
    if (cand.length < 6 && !cand.some((o) => Math.abs(dot(o.n, c.n)) > 0.97)) cand.push(c);
  }
  for (const c of cand) {
    if (Math.abs(dot(c.n, T)) > 0.5) continue;
    let s = 0;
    for (const f of F) if (Math.abs(dot(f.n, c.n)) > 0.97) s += f.A;
    if (s > na) {
      na = s;
      N = c.n;
    }
  }
  let S = norm(cross(N, T)),
    Up = cross(T, S);
  const ext = (ax) => {
    let lo = 1e9,
      hi = -1e9;
    for (const v of q.verts) {
      const d = P[v * 3] * ax[0] + P[v * 3 + 1] * ax[1] + P[v * 3 + 2] * ax[2];
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    return [lo, hi];
  };
  let es = ext(S),
    eu = ext(Up),
    et = ext(T);
  if (eu[1] - eu[0] > (es[1] - es[0]) * 1.05) {
    const o = S;
    S = Up;
    Up = scale(o, -1);
    [es, eu] = [eu, [-es[1], -es[0]]];
  }
  const c0 = q.lo.map((l, i) => (l + q.hi[i]) / 2);
  const face = Math.abs(Up[1]) > 0.5 ? [0, 1, 0] : [c0[0] > -1 ? -1 : 1, 0, 0];
  if (dot(Up, face) < 0) {
    Up = scale(Up, -1);
    S = scale(S, -1);
    es = [-es[1], -es[0]];
    eu = [-eu[1], -eu[0]];
  }
  const hw = (es[1] - es[0]) / 2,
    ht = (eu[1] - eu[0]) / 2,
    L = et[1] - et[0];
  const o = add(add(scale(S, (es[0] + es[1]) / 2), scale(Up, (eu[0] + eu[1]) / 2)), scale(T, et[0]));
  const box = 4 * (hw * L + ht * L + hw * ht);
  return { S, U: Up, T, o, hw, ht, L, fill: area / box, c: c0 };
}

function roleOf(b) {
  const [x, y, z] = b.c;
  if (Math.hypot(x - BENCH[0], z - BENCH[2]) < 0.8 && b.L > 0.8) return y < 0.5 ? 1 : 2;
  if (x > STAGE.x0 - 0.1 && x < STAGE.x1 + 0.1 && z > STAGE.z0 - 0.1 && z < STAGE.z1 + 0.1) return 3;
  return 0;
}

function rebuild(g, q, b, buf, role, seed) {
  const P = g.position,
    { S, U, T, o, hw, ht, L } = b;
  const loc = (v) => {
    const d = sub(at(P, v), o);
    return [dot(d, S), dot(d, U), dot(d, T)];
  };
  const src = q.verts.map((v) => ({
    v,
    p: loc(v),
    n: [dot(at(g.normal, v), S), dot(at(g.normal, v), U), dot(at(g.normal, v), T)],
  }));
  const sides = [
    [0, 1, 0],
    [0, -1, 0],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
  ].map((d) => {
    const l = src.filter((s) => dot(s.n, d) > 0.8);
    return l.length ? l : src;
  });
  const top = sides[0][0],
    uv0 = g.uv[top.v * 2] - top.p[0],
    uv1 = g.uv[top.v * 2 + 1] - top.p[2];
  const tmp = new Float32Array(20);
  const thin = sides.map((l) => {
    l = l.slice().sort((a, b) => a.p[2] - b.p[2]);
    const st = Math.max(1, Math.floor(l.length / 48));
    return l.filter((_, i) => i % st === 0);
  });
  const sample = (side, p) => {
    const l = thin[side];
    let a = l[0],
      c = null,
      da = 1e9,
      dc = 1e9;
    for (let i = 0; i < l.length; i++) {
      const s = l[i].p,
        x = s[0] - p[0],
        y = s[1] - p[1],
        z = s[2] - p[2],
        d = x * x + y * y + z * z * 0.25;
      if (d < da) {
        c = a;
        dc = da;
        a = l[i];
        da = d;
      } else if (d < dc) {
        c = l[i];
        dc = d;
      }
    }
    const w = c && dc < 1e9 ? Math.sqrt(da) / (Math.sqrt(da) + Math.sqrt(dc) + 1e-9) : 0,
      v2 = (c || a).v;
    for (let k = 0; k < 4; k++) {
      tmp[8 + k] = mix(g.color[a.v * 4 + k], g.color[v2 * 4 + k], w);
      tmp[16 + k] = mix(g.extra[a.v * 4 + k], g.extra[v2 * 4 + k], w);
    }
    tmp[19] = g.extra[a.v * 4 + 3];
    tmp[12] = tmp[13] = tmp[14] = tmp[15] = 0;
  };
  const bench = role < 3;
  const cup =
    (hash(seed, 7) < 0.7 ? 1 : -1) *
    (bench ? 0.0016 + 0.0016 * hash(seed, 8) : 0.0012 + 0.0014 * hash(seed, 8)) *
    Math.min(1.3, hw / 0.04);
  const twist = (hash(seed, 9) - 0.5) * 0.002;
  const r0 = Math.min(ht * 0.6, bench ? 0.007 : 0.006);
  const nT = Math.max(6, Math.round(L / (bench ? 0.07 : 0.16))),
    nS = hw > 0.1 ? 8 : 4;
  const world = (s, u, t) => madd(madd(madd(o, S, s), U, u), T, t);
  const dir = (s, u, t) => [
    S[0] * s + U[0] * u + T[0] * t,
    S[1] * s + U[1] * u + T[1] * t,
    S[2] * s + U[2] * u + T[2] * t,
  ];
  const ts = [0, 0.004, 0.012];
  for (let i = 1; i < nT; i++) ts.push((i / nT) * L);
  ts.push(L - 0.012, L - 0.004, L);
  const rad = (t, side) => {
    const n = noise(t * 5 + seed * 40, side * 3.1, 5),
      m = Math.sin((Math.PI * t) / L);
    const worn = bench ? 0.6 + 0.9 * m * (role === 1 ? 1 : 0.6) : 0.5 + 0.5 * n;
    return Math.min(
      ht * 0.85,
      r0 * (0.7 + 0.8 * n) * (0.6 + 0.6 * worn) + (noise(t * 13 + seed * 9, side, 6) > 0.78 ? 0.003 : 0),
    );
  };
  const lift = (s, t) => {
    const k = s / hw;
    return cup * (k * k - 0.4) + twist * k * (t / L - 0.5);
  };
  const slope = (s, t) => (2 * cup * s) / (hw * hw) + (twist / hw) * (t / L - 0.5);
  let tag = null;
  const q32 = (x) => Math.floor(((((x / 0.8) % 1) + 1) % 1) * 32) & 31,
    off = 4 * (q32(uv0) + 32 * q32(uv1));
  const emit = (p, n, side, uu, vv) => {
    sample(side, p);
    const w = world(p[0], p[1] + lift(p[0], p[2]), p[2]);
    let nn = n;
    if (Math.abs(n[1]) > 0.3) nn = norm([n[0] - slope(p[0], p[2]) * n[1], n[1], n[2]]);
    const d = dir(...nn);
    tmp.set(w, 0);
    tmp.set(d, 3);
    tmp[6] = uu;
    tmp[7] = vv;
    tmp[16] -= 4 * (b.tone || 17);
    tmp[17] -= 4 * Math.max(1, Math.round(tag[2] * 1000));
    tmp[18] -= 4 * Math.max(1, Math.round(tag[1] * 1000));
    tmp[19] -= 4 * (tag[0] + off);
    return buf.add(tmp);
  };
  const quad = (a, b2, c, d) => {
    const D = buf.d,
      A = [D[a * 20], D[a * 20 + 1], D[a * 20 + 2]],
      e = cross(
        sub([D[b2 * 20], D[b2 * 20 + 1], D[b2 * 20 + 2]], A),
        sub([D[c * 20], D[c * 20 + 1], D[c * 20 + 2]], A),
      );
    if (dot(e, [D[a * 20 + 3], D[a * 20 + 4], D[a * 20 + 5]]) >= 0) buf.idx.push(a, b2, c, a, c, d);
    else buf.idx.push(a, c, b2, a, d, c);
  };
  const inset = (t) => {
    const e = Math.min(t, L - t);
    return e < 1e-6 ? 0.003 : e < 0.005 ? 0.0008 : 0;
  };
  const K = 3;
  const strips = [
    {
      side: 0,
      f: (t, e, ra, rb) => Array.from({ length: nS + 1 }, (_, i) => [mix(-hw + ra, hw - rb, i / nS), ht - e, 0, 1]),
    },
    {
      side: 0,
      f: (t, e, ra, rb) =>
        Array.from({ length: K + 1 }, (_, i) => {
          const a = ((i / K) * Math.PI) / 2;
          return [hw - rb + (rb - e) * Math.sin(a), ht - rb + (rb - e) * Math.cos(a), Math.sin(a), Math.cos(a)];
        }),
    },
    {
      side: 0,
      f: (t, e, ra) =>
        Array.from({ length: K + 1 }, (_, i) => {
          const a = ((i / K) * Math.PI) / 2;
          return [-hw + ra - (ra - e) * Math.sin(a), ht - ra + (ra - e) * Math.cos(a), -Math.sin(a), Math.cos(a)];
        }),
    },
    {
      side: 2,
      f: (t, e, ra, rb) => [
        [hw - e, ht - rb, 1, 0],
        [hw - e, -ht + 0.003, 1, 0],
        [hw - 0.003, -ht + e * 0.5, 0.7, -0.7],
      ],
    },
    {
      side: 3,
      f: (t, e, ra) => [
        [-hw + e, ht - ra, -1, 0],
        [-hw + e, -ht + 0.003, -1, 0],
        [-hw + 0.003, -ht + e * 0.5, -0.7, -0.7],
      ],
    },
    {
      side: 1,
      f: (t, e) => Array.from({ length: 3 }, (_, i) => [mix(-hw + 0.003, hw - 0.003, i / 2), -ht + e * 0.5, 0, -1]),
    },
  ];
  const R = ts.map((t) => [Math.max(0.004, rad(t, 0)), Math.max(0.004, rad(t, 1))]);
  const ring = [[], []];
  strips.forEach((st, si) => {
    let prev = null;
    const arc = si === 1 || si === 2,
      wd = arc ? r0 * 1.5 : st.side > 1 ? 2 * ht : 2 * hw;
    tag = [arc ? 3 : 1, wd, L];
    ts.forEach((t, i) => {
      const pr = st.f(t, inset(t), R[i][0], R[i][1]);
      const row = pr.map(([s, u, ns, nu], k) =>
        emit(
          [s, u, t],
          norm([ns, nu, 0]),
          st.side,
          arc ? (k / K) * wd : st.side > 1 ? clamp(u + ht, 0, wd) : clamp(s + hw, 0, wd),
          t,
        ),
      );
      if (prev) for (let k = 0; k < row.length - 1; k++) quad(prev[k], prev[k + 1], row[k + 1], row[k]);
      prev = row;
      if (i === 0) ring[0][si] = pr;
      if (i === ts.length - 1) ring[1][si] = pr;
    });
  });
  tag = [2, 2 * hw, 2 * ht];
  ring.forEach((rg, e) => {
    const t = e ? L : 0,
      sg = e ? 1 : -1;
    const loop = [
      ...rg[0],
      ...rg[1].slice(1),
      ...rg[3].slice(1),
      ...rg[5].slice(1, -1).reverse(),
      ...rg[4].slice(1).reverse(),
      ...rg[2].slice(1).reverse(),
    ];
    const ids = loop.map(([s, u]) => emit([s, u, t], [0, 0, sg], e ? 4 : 5, s + hw, u + ht));
    const c = emit([0, 0, t], [0, 0, sg], e ? 4 : 5, hw, ht),
      D = buf.d,
      P3 = (i) => [D[i * 20], D[i * 20 + 1], D[i * 20 + 2]];
    for (let k = 0; k < ids.length; k++) {
      const a = ids[k],
        b2 = ids[(k + 1) % ids.length];
      const nn = cross(sub(P3(a), P3(c)), sub(P3(b2), P3(c)));
      if (dot(nn, T) * sg >= 0) buf.idx.push(c, a, b2);
      else buf.idx.push(c, b2, a);
    }
  });
}

const code = (b, role, ch = 8) => [
  8 + 4 * clamp(Math.round(b.hw / 0.003), 1, 127),
  8 + 4 * clamp(Math.round(b.L / 0.008), 1, 511),
  clamp(Math.round(b.ht / 0.0015), 1, 63) + 64 * role + 256 * ch,
];

const dec = (e) => e + (Math.ceil((2.5 - e) / 4) - 1) * 4;

const key = (e) => Math.floor(e * 200);

export function shapeTimber(g, orig, stats) {
  const src = orig || g;
  const id = orig ? (v) => src.extra[v * 4 + 3] : (v) => dec(g.extra[v * 4 + 3]);
  const list = pieces(src, id);
  const boards = [],
    byId = new Map();
  for (const q of list) {
    const b = frameOf(src, q);
    if (!b || b.L < 0.12 || b.hw < 0.008 || b.ht < 0.003 || b.hw > 0.38 || b.ht > 0.094 || b.L > 4.08) continue;
    b.q = q;
    b.role = roleOf(b);
    b.id = id(q.verts[0]);
    b.code = code(b, b.role);
    b.i = boards.length;
    boards.push(b);
    const k = key(b.id);
    if (!byId.has(k)) byId.set(k, []);
    byId.get(k).push(b);
  }
  const flat = (b) => b.U[1] > 0.9 && b.L > 1;
  for (const grp of [boards.filter((b) => b.role === 3 && flat(b)), boards.filter((b) => b.role === 3 && !flat(b))]) {
    grp.sort((a, b) => hash(a.id, 77) - hash(b.id, 77));
    grp.forEach((b, i) => {
      b.code = code(b, 3, Math.round((i / Math.max(1, grp.length - 1)) * 15));
    });
  }
  boards
    .filter((b) => b.role === 1)
    .sort((a, b) => a.c[0] - b.c[0])
    .forEach((b, i) => {
      b.code = code(b, 1, [12, 3, 10, 7, 4][i % 5]);
    });
  boards
    .filter((b) => b.role === 2)
    .sort((a, b) => a.c[1] - b.c[1])
    .forEach((b, i) => {
      b.code = code(b, 2, [4, 12, 7][i % 3]);
    });
  const near = new Map();
  const find = (e) => {
    const x = dec(e),
      k = key(x);
    let l = near.get(k);
    if (l === undefined) {
      l = [...(byId.get(k - 1) || []), ...(byId.get(k) || []), ...(byId.get(k + 1) || [])];
      if (!l.length) l = null;
      near.set(k, l);
    }
    return l;
  };
  const local = (b, P, v) => {
    const dx = P[v * 3] - b.o[0],
      dy = P[v * 3 + 1] - b.o[1],
      dz = P[v * 3 + 2] - b.o[2];
    return [
      (dx * b.S[0] + dy * b.S[1] + dz * b.S[2]) / b.hw,
      (dx * b.U[0] + dy * b.U[1] + dz * b.U[2]) / b.ht,
      (dx * b.T[0] + dy * b.T[1] + dz * b.T[2]) / b.L,
    ];
  };
  const fits = (l) => l[2] > -0.01 && l[2] < 1.01 && Math.abs(l[0]) < 1.05 && Math.abs(l[1]) < 1.6;
  let out = g;
  const redo = orig
    ? boards.filter(
        (b) =>
          b.fill > 0.85 &&
          b.fill < 1.1 &&
          b.L > 0.6 &&
          b.hw > 0.03 &&
          b.ht < 0.06 &&
          (b.role === 1 ||
            b.role === 2 ||
            (b.role === 3 &&
              ((b.U[1] > 0.9 && b.c[1] > 0.8 && b.ht < 0.025) ||
                (b.U[0] < -0.9 && b.c[0] < STAGE.x0 + 0.15 && b.c[1] > 0.7)))),
      )
    : [];
  if (redo.length) {
    for (const b of redo) b.redo = true;
    const keep = [],
      I = g.index;
    for (let t = 0; t < I.length; t += 3) {
      const v = I[t],
        L = find(g.extra[v * 4 + 3]);
      let drop = false;
      if (L)
        for (const b of L)
          if (b.redo && Math.abs(b.id - dec(g.extra[v * 4 + 3])) < 0.002 && fits(local(b, g.position, v))) {
            drop = true;
            const e = g.extra[v * 4];
            if (g.extra[v * 4 + 3] < -1) b.tone = Math.ceil((2.5 - e) / 4) - 1;
            break;
          }
      if (!drop) keep.push(v, I[t + 1], I[t + 2]);
    }
    const empty = {};
    for (const [k] of ATTR) empty[k] = new Float32Array(0);
    const buf = new Buf(empty);
    for (const b of redo) {
      const n0 = buf.idx.length;
      rebuild(orig, b.q, b, buf, b.role, b.id);
      stats.added += (buf.idx.length - n0) / 3 - b.q.tris.length;
      stats.rebuilt++;
    }
    const ng = buf.build();
    const n0 = g.position.length / 3;
    out = { ...g };
    for (const [k] of ATTR) {
      const a = (out[k] = new Float32Array(g[k].length + ng[k].length));
      a.set(g[k]);
      a.set(ng[k], g[k].length);
    }
    out.index = new Uint32Array(keep.length + ng.index.length);
    out.index.set(keep);
    for (let i = 0; i < ng.index.length; i++) out.index[keep.length + i] = ng.index[i] + n0;
  }
  const P = out.position,
    E = out.extra,
    n = P.length / 3,
    W = new Float32Array(out.wind);
  const I = out.index,
    own = new Int32Array(n).fill(-1);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      c = I[t + 1],
      d = I[t + 2];
    if (own[a] >= 0 && own[a] === own[c] && own[a] === own[d]) continue;
    const L = find(E[a * 4 + 3]);
    if (!L) continue;
    const idv = dec(E[a * 4 + 3]);
    for (const b of L) {
      if (Math.abs(b.id - idv) > 0.002) continue;
      const l = [local(b, P, a), local(b, P, c), local(b, P, d)];
      if (!l.every(fits)) continue;
      if ([a, c, d].some((v) => own[v] >= 0 && own[v] !== b.i)) break;
      for (let j = 0; j < 3; j++) {
        const v = I[t + j];
        if (own[v] >= 0) continue;
        own[v] = b.i;
        stats.verts++;
        W[v * 4] = -(b.code[0] + (l[j][0] + 1) / 2);
        W[v * 4 + 1] = l[j][1];
        W[v * 4 + 2] = -(b.code[1] + l[j][2]);
        W[v * 4 + 3] = b.code[2];
      }
      break;
    }
  }
  for (let pass = 0; pass < 2; pass++)
    for (let t = 0; t < I.length; t += 3) {
      const a = own[I[t]],
        b = own[I[t + 1]],
        c = own[I[t + 2]];
      if (a !== b || b !== c)
        for (let j = 0; j < 3; j++) {
          const v = I[t + j];
          own[v] = -1;
          W.set([0, 0, 0, 0], v * 4);
        }
    }
  return { ...out, wind: W };
}
