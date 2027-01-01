import { add, sub, mul, mad, dot, len, dist, norm, mix, mix3, clamp, ss, g3, cross } from './v3.js';
import { BONES } from '../../modules/creature/keyed/canon.js';
import { moved } from './carry.js';
import { vec, sided } from './rig-math.js';
import { nearest } from './rig-grow.js';
import { adaptForms } from './rig-forms.js';
import { seatVole } from './rig-vole.js';

export const DEF = {
  pivot: 1,
  eyeGain: 1,
  eyeMax: 0,
  earGain: 1,
  earMax: 0,
  earTip: 1,
  earCarry: null,
  earAbs: -1,
  eyeAbs: 1,
  forms: 1,
  damp: 0.7,
  formSmooth: 6,
  skin: 1,
  reskin: 0.5,
  follow: 0,
  sway: 1,
  marks: 1,
  vole: {},
};

const mm = (v) => +(v * 1000).toFixed(1);
const r5 = (v) => v.map((x) => +x.toFixed(5));
const wOf = (m, v, b) => {
  let w = 0;
  for (let j = 4 * v; j < 4 * v + 4; j++) if (m.boneIdx[j] === b) w += m.boneW[j];
  return w;
};

export function pick(o, side, bone, i) {
  if (!o || typeof o !== 'object') return null;
  if (Array.isArray(o)) {
    if (o.length === 3 && typeof o[0] === 'number') return o;
    const by = o.find(
      (e) => e && typeof e === 'object' && (e.bone === bone || e.side === side || e.side === (side > 0 ? 'R' : 'L')),
    );
    if (by) return by;
    const byZ = o.find((e) => {
      const c = vec(e) || vec(e?.pivot || e?.c || e?.center || e?.base);
      return c && c[2] * side > 0;
    });
    return byZ || (o.length === 1 ? o[0] : o[i]) || null;
  }
  const k = side > 0 ? ['R', 'r', 'right', 'eyeR', 'earR', '1'] : ['L', 'l', 'left', 'eyeL', 'earL', '-1'];
  for (const q of k) if (o[q] && typeof o[q] === 'object') return o[q];
  return o;
}

function point(o, side, keys, shared) {
  if (!o) return null;
  let v = vec(o);
  if (!v)
    for (const k of keys) {
      v = vec(o[k]);
      if (v) break;
    }
  if (!v) return null;
  return shared || v[2] * side < 0 ? sided(v, side) : v;
}
const isShared = (o, e) => o === e || (Array.isArray(o) && o.length === 1);

function meanMove(ctx, V) {
  const P = ctx.m.pos,
    B = ctx.base.pos;
  let s = 0,
    c = 0;
  for (const v of V) {
    if (v >= ctx.n0) {
      s += 0.01;
      c++;
      continue;
    }
    s += Math.hypot(P[3 * v] - B[3 * v], P[3 * v + 1] - B[3 * v + 1], P[3 * v + 2] - B[3 * v + 2]);
    c++;
  }
  return c ? s / c : 0;
}
const live = (ctx, k, s) => ctx.verts(k, s).filter((v) => !ctx.hidden?.[v]);

function eyeJoints(ctx, O, info) {
  const { spec, base, A, fx } = ctx,
    J = [];
  const F = fx.eyes,
    src = F && !Array.isArray(F) ? F.pivots || F.pivot || F.eyes || F.list || F : F;
  (spec.eyes || []).forEach((e, i) => {
    const side = e.center[2] >= 0 ? 1 : -1,
      b = e.bone,
      o = BONES[b]?.head;
    if (!o) return;
    const ent = pick(src, side, b, i),
      sh = isShared(src, ent);
    let c = point(ent, side, ['pivot', 'c', 'center', 'centre'], sh),
      from = 'fx';
    const b0 = base.eyes[i]?.center || e.center,
      geo = meanMove(ctx, live(ctx, 1, side));
    if (!c) {
      c = vec(e.center);
      from = 'spec';
    }
    if (from === 'spec' && dist(c, b0) < 1e-5 && geo > 5e-4 && vec(A?.eye?.c)) {
      c = sided(A.eye.c, side);
      from = 'A';
    }
    const mv = Math.max(dist(c, b0), geo),
      k = O.pivot * (O.always ? 1 : ss(5e-5, 3e-4, mv)),
      moved = dist(c, b0);
    if (from !== 'fx') c = mix3(add(o, sub(c, b0)), c, clamp(O.eyeAbs));
    const gain = ent?.gain ?? F?.gain ?? O.eyeGain,
      max = ent?.max ?? F?.max ?? O.eyeMax;
    J.push({
      name: BONES[b].name,
      kind: 'eye',
      side,
      b,
      p: ctx.BI.head,
      o: r5(o),
      c: r5(mix3(o, c, clamp(k))),
      at: r5(c),
      gain,
      max,
      from,
    });
    if (side > 0) info.eye = { moved: mm(moved), shift: mm(dist(o, c) * clamp(k)), from };
  });
  return J;
}

function earBands(P, V, bi, bw, b1, b2) {
  const r = [0, 0, 0],
    q = [0, 0, 0],
    all = [0, 0, 0];
  let wr = 0,
    wq = 0;
  for (const v of V) {
    let a = 0,
      c = 0;
    for (let j = 4 * v; j < 4 * v + 4; j++) {
      if (bi[j] === b1) a += bw[j];
      else if (bi[j] === b2) c += bw[j];
    }
    const e = Math.min(1, a + c),
      k1 = 4 * e * (1 - e),
      k2 = 4 * c * (1 - Math.min(1, c));
    for (let i = 0; i < 3; i++) {
      const x = P[3 * v + i];
      r[i] += k1 * x;
      q[i] += k2 * x;
      all[i] += x;
    }
    wr += k1;
    wq += k2;
  }
  if (wr < 1e-3) return null;
  const root = mul(r, 1 / wr),
    mid = wq > 1e-3 ? mul(q, 1 / wq) : null,
    cen = mul(all, 1 / V.length);
  const ax = norm(sub(mid || cen, root));
  let tip = root,
    far = -1;
  for (const v of V) {
    const p = g3(P, v),
      d = dot(sub(p, root), ax);
    if (d > far) {
      far = d;
      tip = p;
    }
  }
  return { root, mid: mid || mix3(root, tip, 0.45), tip };
}

function earJoints(ctx, O, info, marks) {
  const { m, base, A, fx, keep, BI } = ctx,
    J = [];
  const F = fx.ears,
    src = F && !Array.isArray(F) ? F.pivots || F.pivot || F.ears || F.list || F : F;
  [1, -1].forEach((side, i) => {
    const S = side > 0 ? 'R' : 'L',
      b1 = BI['ear' + S + '1'],
      b2 = BI['ear' + S + '2'];
    if (b1 == null || b2 == null) return;
    const o1 = BONES[b1].head,
      o2 = BONES[b2].head;
    const V0 = ctx.verts(5, side).filter((v) => v < ctx.n0),
      V1 = live(ctx, 5, side);
    const E0 = earBands(base.pos, V0, keep.boneIdx, keep.boneW, b1, b2),
      E1 = V1.length ? earBands(m.pos, V1, m.boneIdx, m.boneW, b1, b2) : null;
    if (!E0 || !E1) return;
    const ent = pick(src, side, b1, i),
      sh = isShared(src, ent);
    const ex1 = vec(ent) || point(ent, side, ['pivot', 'p1', 'root'], sh),
      hint = ex1 ? null : point(ent, side, ['base', 'c'], sh);
    const ex2 = vec(ent) ? null : point(ent, side, ['pivot2', 'mid', 'joint', 'p2'], sh);
    const aB = sided(A?.ear?.base, side),
      aT = sided(A?.ear?.tip, side);
    const mv = Math.max(meanMove(ctx, V1), dist(E0.root, E1.root)),
      L1 = dist(E1.root, E1.tip);
    const k = clamp(O.pivot * (O.always || ex1 ? 1 : ss(2e-4, 2e-3, mv)));
    const d1 = sub(E1.root, E0.root),
      sc = clamp(L1 / (dist(E0.root, E0.tip) || 1), 0.5, 2);
    let c1 = add(E1.root, mul(sub(o1, E0.root), sc)),
      c2 = add(E1.mid, mul(sub(o2, E0.mid), sc)),
      from = 'mesh';
    let rew = 0;
    for (const v of V1) {
      if (v >= ctx.n0) {
        rew++;
        continue;
      }
      for (let j = 4 * v; j < 4 * v + 4; j++)
        if (m.boneIdx[j] !== keep.boneIdx[j] || Math.abs(m.boneW[j] - keep.boneW[j]) > 1e-3) {
          rew++;
          break;
        }
    }
    const ab = O.earAbs >= 0 ? clamp(O.earAbs) : Math.max(ss(0.1, 0.5, rew / V1.length), ss(0.006, 0.02, len(d1)));
    const near = (q, r) => q && dist(q, r) < 0.012;
    const tgt = near(hint, E1.root) ? hint : near(aB, E1.root) ? aB : O.earAbs > 0 && aB ? aB : E1.root;
    if (ex1) {
      c1 = ex1;
      from = 'fx';
    } else if (ab > 0) {
      c1 = mix3(c1, tgt, ab);
      from = ab < 0.5 ? 'mesh' : tgt === hint ? 'fx' : tgt === aB ? 'A' : 'root';
    }
    if (ex2 && (ex1 || near(ex2, E1.mid))) c2 = ex2;
    else c2 = mix3(c2, E1.mid, ex1 ? 1 : ab);
    const g = (key, d) => ent?.[key] ?? F?.[key] ?? d;
    const carry = vec(g('carry', O.earCarry));
    J.push({
      name: BONES[b1].name,
      kind: 'ear',
      side,
      b: b1,
      p: BI.head,
      o: r5(o1),
      c: r5(mix3(o1, c1, k)),
      at: r5(c1),
      root: r5(E1.root),
      gain: g('gain', O.earGain),
      max: g('max', O.earMax),
      carry,
      from,
    });
    J.push({
      name: BONES[b2].name,
      kind: 'ear2',
      side,
      b: b2,
      p: b1,
      o: r5(o2),
      c: r5(mix3(o2, c2, k)),
      at: r5(c2),
      gain: g('tipGain', O.earTip),
      max: 0,
      from,
    });
    if (side > 0) {
      const tip = vec(ent?.tip) || (aT && dist(aT, E1.tip) < 0.03 ? aT : E1.tip);
      marks.ear = { base: r5(hint || ex1 || (near(aB, E1.root) ? aB : E1.root)), tip: r5(tip) };
      info.ear = { moved: mm(len(d1)), shift: mm(dist(o1, c1) * k), from };
    }
  });
  return J;
}

const NB = 16;
function careSkin(ctx, O, D, info) {
  const { m, n, n0, part, base, BI } = ctx,
    P = m.pos,
    B = base.pos;
  const zone = new Float32Array(n);
  let cnt = 0;
  const kb0 = ctx.keep.boneIdx,
    kw0 = ctx.keep.boneW,
    N0 = base.nrm,
    slide = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    if (part[v] || P[3 * v] < 0.15) continue;
    const h = ctx.headW[v];
    if (!(h < 0.995 && h + ctx.neckW[v] > 0.05)) continue;
    if (v >= n0 || O.skinAll) {
      zone[v] = slide[v] = 1;
      cnt++;
      continue;
    }
    const i = 3 * v,
      r = D[i] * N0[i] + D[i + 1] * N0[i + 1] + D[i + 2] * N0[i + 2],
      t = Math.hypot(D[i] - r * N0[i], D[i + 1] - r * N0[i + 1], D[i + 2] - r * N0[i + 2]);
    let ed = 0;
    for (let j = 4 * v; j < 4 * v + 4; j++)
      if (m.boneIdx[j] !== kb0[j] || Math.abs(m.boneW[j] - kw0[j]) > 1e-3) {
        ed = 1;
        break;
      }
    slide[v] = ss(0.012, 0.03, t);
    zone[v] = Math.max(slide[v], ed);
    if (zone[v] > 0) cnt++;
  }
  if (cnt < 20) return;
  const Z = ctx.smooth(zone, 1, 12, 0.6);
  const act = [];
  for (let v = 0; v < n; v++)
    if (!part[v] && (Z[v] > 0.02 || zone[v] > 0) && ctx.headW[v] + ctx.neckW[v] > 0.02) act.push(v);
  const W = new Float32Array(NB * n),
    other = new Float32Array(n);
  const read = (v, o, k = 1, bi = m.boneIdx, bw = m.boneW, s = v) => {
    for (let j = 0; j < 4; j++) {
      const b = bi[4 * s + j],
        w = bw[4 * s + j] * k;
      if (b < NB) o[b] += w;
      else other[v] += w;
    }
  };
  const inA = new Uint8Array(n);
  for (const v of act) inA[v] = 1;
  const adj = ctx.getAdj(),
    ring = new Set(act);
  for (const v of act) for (let e = adj.off[v]; e < adj.off[v + 1]; e++) ring.add(adj.A[e]);
  for (const v of ring) read(v, W.subarray(NB * v, NB * v + NB));
  if (O.reskin > 0) {
    const cell = 0.015,
      G = new Map(),
      id = (x, y, z) =>
        (Math.floor(x / cell) + 100) * 40000 + (Math.floor(y / cell) + 100) * 200 + Math.floor(z / cell) + 100;
    for (let v = 0; v < n0; v++)
      if (!part[v] && B[3 * v] > 0.12 && B[3 * v + 1] > 0.18) {
        const q = id(B[3 * v], B[3 * v + 1], B[3 * v + 2]);
        let a = G.get(q);
        if (!a) G.set(q, (a = []));
        a.push(v);
      }
    const tmp = new Float32Array(NB),
      kb = ctx.keep.boneIdx,
      kw = ctx.keep.boneW;
    for (const v of act) {
      const k = O.reskin * O.skin * slide[v];
      if (k <= 0 || other[v] > 0.01) continue;
      const x = P[3 * v],
        y = P[3 * v + 1],
        z = P[3 * v + 2];
      tmp.fill(0);
      let ws = 0,
        bad = 0;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const L = G.get(id(x + a * cell, y + b * cell, z + c * cell));
            if (!L) continue;
            for (const s of L) {
              const d2 = (B[3 * s] - x) ** 2 + (B[3 * s + 1] - y) ** 2 + (B[3 * s + 2] - z) ** 2;
              if (d2 > cell * cell) continue;
              const w = (1 - d2 / (cell * cell)) ** 2;
              ws += w;
              for (let j = 0; j < 4; j++) {
                const bb = kb[4 * s + j];
                if (bb < NB) tmp[bb] += w * kw[4 * s + j];
                else bad += w * kw[4 * s + j];
              }
            }
          }
      if (ws < 0.5 || bad > 0.02 * ws) continue;
      const kk = k * ss(0.5, 3, ws);
      for (let b = 0; b < NB; b++) W[NB * v + b] = mix(W[NB * v + b], tmp[b] / ws, kk);
    }
  }
  const used = [];
  for (let b = 0; b < NB; b++)
    for (const v of ring)
      if (W[NB * v + b] > 0) {
        used.push(b);
        break;
      }
  let S = W,
    T = W.slice();
  for (let it = 0; it < 10; it++) {
    for (const v of act) {
      const a = adj.off[v],
        e1 = adj.off[v + 1];
      if (a === e1) continue;
      const l = 0.5 * O.skin * Math.max(zone[v], Math.min(1, Z[v] * 2));
      for (const b of used) {
        let s = 0;
        for (let e = a; e < e1; e++) s += S[NB * adj.A[e] + b];
        T[NB * v + b] = S[NB * v + b] + (s / (e1 - a) - S[NB * v + b]) * l;
      }
    }
    [S, T] = [T, S];
  }
  let done = 0;
  for (const v of act) {
    if (other[v] > 0.01) continue;
    const L = used
        .map((b) => [b, S[NB * v + b]])
        .filter((q) => q[1] > 1e-3)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4),
      s = L.reduce((a, q) => a + q[1], 0);
    if (s <= 0) continue;
    for (let j = 0; j < 4; j++) {
      m.boneIdx[4 * v + j] = L[j] ? L[j][0] : 0;
      m.boneW[4 * v + j] = L[j] ? L[j][1] / s : 0;
    }
    ctx.dom[v] = L[0][0];
    done++;
  }
  info.reskinned = done;
}

function bindParts(ctx, info) {
  const { m, spec } = ctx;
  let fixed = 0;
  for (const l of ctx.list) {
    if (!l.k || l.k === 5 || l.k === 7) continue;
    const eye = l.k === 1 ? (spec.eyes || []).find((e) => (e.center[2] >= 0 ? 1 : -1) === l.side) : null;
    for (let v = l.i0; v < l.i1; v++) {
      if (ctx.hidden?.[v]) continue;
      let h = 0;
      for (let j = 0; j < 4; j++) {
        const b = m.boneIdx[4 * v + j];
        if (b >= 8 && b < 16) h += m.boneW[4 * v + j];
      }
      if (eye && wOf(m, v, eye.bone) < 0.99 && l.added) {
        ctx.bind(v, { [eye.bone]: 1 });
        fixed++;
      } else if (h < 0.5 && l.added) {
        ctx.bind(v, { head: 1 });
        fixed++;
      }
    }
  }
  if (fixed) info.rebound = fixed;
}

export function build(ctx) {
  const O = { ...DEF, ...(ctx.P.rig || {}) },
    { spec, m, n, n0, A, base } = ctx,
    info = {},
    marks = {};
  const D = moved(ctx);
  const sunk = ctx.keep.sinkD;
  if (sunk)
    for (let i = 0; i < Math.min(D.length, sunk.length); i++)
      if (sunk[i]) {
        D[i] -= sunk[i];
        if (Math.abs(D[i]) < 2e-6) D[i] = 0;
      }
  let maxD = 0,
    anyW = 0;
  for (let v = 0; v < n0; v++) {
    const d = ctx.hidden?.[v] ? 0 : Math.hypot(D[3 * v], D[3 * v + 1], D[3 * v + 2]);
    if (d > maxD) maxD = d;
    if (ctx.w[v] > anyW) anyW = ctx.w[v];
  }
  let W = ctx.w;
  if (!anyW && maxD > 0) {
    W = new Float32Array(n);
    for (let v = 0; v < n; v++) W[v] = v >= n0 ? 1 : ss(0.001, 0.008, Math.hypot(D[3 * v], D[3 * v + 1], D[3 * v + 2]));
  }
  const changed = maxD > 2e-4 || n > n0;
  info.maxMove = mm(maxD);
  const joints = [...eyeJoints(ctx, O, info), ...earJoints(ctx, O, info, marks)];
  if (changed) {
    bindParts(ctx, info);
    if (O.skin > 0) careSkin(ctx, O, D, info);
  }
  const nose = vec(A?.nose?.c) || vec(spec.nose?.center) || vec(spec.marks.nose);
  marks.nose = r5(nose);
  if (A?.L) {
    marks.L = {};
    for (const k in A.L) {
      const p = vec(A.L[k]);
      if (p) marks.L[k] = r5(p);
    }
    if (marks.L.chin) marks.chin = marks.L.chin;
    if (marks.L.zyg) marks.cheek = marks.L.zyg;
  }
  if (vec(A?.eye?.c)) marks.eye = r5(A.eye.c);
  const R = (ctx.fx.rig = {
    ...(ctx.fx.rig || {}),
    v: 1,
    n0,
    n,
    changed: changed ? 1 : 0,
    joints,
    marks,
    sway: O.sway,
    head: ctx.BI.head,
  });
  ctx.fx.pivots = Object.fromEntries(joints.map((j) => [j.name, j.c]));
  ctx.rig = { O, D, W, info, changed, sunk };
  try {
    seatVole(ctx, O, R, info);
  } catch (e) {
    (ctx.fx.info.err ||= []).push('rig.vole: ' + (e?.stack || e));
  }
  marks.mouth = r5(R.vole?.seat?.c || R.vole?.at || vec(A?.mouth) || spec.marks.mouth);
  ctx.fx.info.rig = info;
}

export function forms(ctx, F) {
  if (ctx.rig) adaptForms(ctx, F);
}

export function weights(w, mats, t, I) {
  const V = I?.rigVole;
  if (V?.shape) w[V.shape] = V.gape(t);
}

export function packed(ctx, Pk) {
  const G = ctx.rig;
  if (!G?.changed || !(G.O.follow > 0) || !Pk.formB || !Pk.mesh) return;
  const { m, n, part, BI, C, K } = ctx,
    P = m.pos,
    N = m.nrm,
    hb = BI.head;
  const acc = new Float32Array(4 * n);
  for (let s = 0; s < C.count; s++) {
    const t = 3 * C.tri[s],
      v = m.index[t];
    if (part[v] || P[3 * v] < 0.15) continue;
    const r = 3 * K * s,
      e = r + 3 * (K - 1);
    for (let q = 0; q < 3; q++) {
      const u = m.index[t + q];
      for (let c = 0; c < 3; c++) acc[4 * u + c] += C.pos[e + c] - C.pos[r + c];
      acc[4 * u + 3]++;
    }
  }
  let cnt = 0;
  for (let v = 0; v < n; v++) {
    if (part[v] || ctx.dom[v] !== hb || Pk.formB[v] !== v || acc[4 * v + 3] < 1) continue;
    let h = wOf(m, v, hb);
    if (h > 0.97 || G.W[v] < 0.05) continue;
    const d = [acc[4 * v] / acc[4 * v + 3], acc[4 * v + 1] / acc[4 * v + 3], acc[4 * v + 2] / acc[4 * v + 3]],
      L = len(d);
    if (L < 0.015) continue;
    const p = g3(P, v),
      nn = g3(N, v),
      q = mad(add(p, mad(d, nn, -dot(d, nn))), nn, -0.004);
    const u = nearest(ctx, q, 0);
    if (u < 0 || u === v || dot(g3(N, u), nn) < 0.3) continue;
    if (dist(g3(P, u), p) < 0.01 || wOf(m, u, hb) > h - 0.05) continue;
    Pk.formB[v] = u;
    cnt++;
  }
  if (cnt) G.info.follow = cnt;
}
