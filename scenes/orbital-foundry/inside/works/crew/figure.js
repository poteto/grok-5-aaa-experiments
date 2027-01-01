import * as __fm from '../../join-fast/motion/setup.js';

import { buildBody } from './body.js';
import { boot } from './boots.js';
import { bake } from './bake.js';
import { hipFix } from './x13clip-in-suit-hip.js';
import { clothFix } from './x13clip-f2-in-cloth.js';
import { trim } from './trim.js';
import { fmSeams, fmSetSeams } from './folds.js';
import { packWeights, Skinned } from './skin.js';
import { prepare, drive, makeState, BONES, BI, AX, LEN } from './rig.js';
import { solve, BIND } from './skel.js';
import { sub, dot, len } from './util.js';
const cache = new Map();
const BODYMAT = new Set(['suit', 'suitDark', 'flex']);
/*                                              */
export function bodyData(lod = 0, o = {}) {
  const key = lod + (o.boots === false ? 'n' : 'b') + (o.gear || []).join();
  if (cache.has(key)) return cache.get(key);
  const B = buildBody(lod),
    g = B.g;
  const nBody = g.n;
  bake(B, lod);
  const follow = trim(B, lod, o);
  if (o.boots !== false) {
    boot(g, 'L', lod);
    boot(g, 'R', lod);
  }
  const mesh = g.mesh();
  mesh.parts = mesh.parts.map((p) => (BODYMAT.has(p.mat) ? { ...p, mat: { base: p.mat, pattern: 1 } } : p));
  const { idx, wt } = packWeights(g.W, g.n);
  const n = g.n,
    H = B.H,
    hinge = {
      id: new Int8Array(n).fill(-1),
      loc: new Float32Array(n * 3),
      w: new Float32Array(n),
      tw: new Float32Array(n),
      fold: new Float32Array(n),
      rest: new Float32Array(n),
    };
  for (let i = 0; i < nBody; i++) {
    const v = B.srcOf[i];
    if (H.id[v] < 0) continue;
    hinge.id[i] = H.id[v];
    hinge.loc.set(H.loc.subarray(v * 3, v * 3 + 3), i * 3);
    for (const k of ['w', 'tw', 'fold', 'rest']) hinge[k][i] = H[k][v];
  }
  const d = {
    mesh,
    g,
    nBody,
    skin: {
      P: mesh.positions,
      N: mesh.normals,
      I: mesh.indices,
      root: g.root,
      idx,
      wt,
      shapes: g.shapes.pack(),
      hinge,
      follow,
    },
  };
  cache.set(key, d);
  return d;
}
/*                                                                           */
function boneFor(j, p) {
  if (BI[j] != null) return BI[j];
  const m = /^(arm|fore|thigh|shin)([LR])$/.exec(j);
  if (!m) return 0;
  const a = dot(sub(p, BIND[j]), AX[j]) / LEN[m[1]];
  return BI[`${j}${Math.max(0, Math.min(3, Math.floor(a * 4)))}`];
}
function nearest(d) {
  const B = d.skin.P,
    cell = 0.04,
    grid = (d.grid ||= (() => {
      const G = new Map();
      for (let i = 0; i < d.nBody; i++) {
        if (d.skin.root[i] !== i) continue;
        const k = `${Math.floor(B[i * 3] / cell)},${Math.floor(B[i * 3 + 1] / cell)},${Math.floor(B[i * 3 + 2] / cell)}`;
        (G.get(k) || G.set(k, []).get(k)).push(i);
      }
      return G;
    })());
  return (x, y, z, far = 30) => {
    const cx = Math.floor(x / cell),
      cy = Math.floor(y / cell),
      cz = Math.floor(z / cell);
    let best = -1,
      bd = 1e9;
    for (let r = 1; r < far && (bd === 1e9 || r < 3); r++) {
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++)
          for (let c = -r; c <= r; c++) {
            if (r > 1 && Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) < r) continue;
            const L = grid.get(`${cx + a},${cy + b},${cz + c}`);
            if (!L) continue;
            for (const j of L) {
              const dd = (B[j * 3] - x) ** 2 + (B[j * 3 + 1] - y) ** 2 + (B[j * 3 + 2] - z) ** 2;
              if (dd < bd) {
                bd = dd;
                best = j;
              }
            }
          }
    }
    return [best, Math.sqrt(bd)];
  };
}
/*                                                */
export function bindExtra(d, mesh) {
  const P = Float32Array.from(mesh.positions),
    n = P.length / 3,
    B = d.skin.P;
  const idx = new Uint8Array(n * 4),
    wt = new Float32Array(n * 4),
    shapes = [],
    near = new Int32Array(n).fill(-1),
    find = nearest(d);
  const given = !!mesh.weights?.index;
  for (let i = 0; i < n; i++) {
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    if (given) {
      const W = mesh.weights,
        J = W.joints || [];
      let s = 0;
      for (let k = 0; k < 4; k++) {
        const w = W.weight[i * 4 + k] || 0;
        idx[i * 4 + k] = boneFor(J[W.index[i * 4 + k]] ?? 'pelvis', p);
        wt[i * 4 + k] = w;
        s += w;
      }
      if (s > 0) for (let k = 0; k < 4; k++) wt[i * 4 + k] /= s;
      else wt[i * 4] = 1;
      const o = [0, 1, 2, 3].sort((a, b) => wt[i * 4 + b] - wt[i * 4 + a]),
        I4 = o.map((k) => idx[i * 4 + k]),
        W4 = o.map((k) => wt[i * 4 + k]);
      idx.set(I4, i * 4);
      wt.set(W4, i * 4);
      const [j, dist] = find(p[0], p[1], p[2], 2);
      if (j >= 0 && dist < 0.035 && shares(idx, wt, i, d.skin, j)) near[i] = j;
    } else {
      const [j] = find(p[0], p[1], p[2]);
      const best = Math.max(0, j);
      near[i] = best;
      idx.set(d.skin.idx.subarray(best * 4, best * 4 + 4), i * 4);
      wt.set(d.skin.wt.subarray(best * 4, best * 4 + 4), i * 4);
    }
  }
  const users = new Map();
  for (let i = 0; i < n; i++) if (near[i] >= 0) (users.get(near[i]) || users.set(near[i], []).get(near[i])).push(i);
  for (const s of d.skin.shapes) {
    const I = [],
      D = [];
    s.idx.forEach((v, k) => {
      for (const i of users.get(v) || []) {
        I.push(i);
        D.push(s.d[k * 3], s.d[k * 3 + 1], s.d[k * 3 + 2]);
      }
    });
    if (I.length) shapes.push({ sig: s.sig, idx: Uint32Array.from(I), d: Float32Array.from(D) });
  }
  const H = d.skin.hinge;
  let hinge;
  if (H && near.some((v) => v >= 0 && H.id[v] >= 0)) {
    hinge = {
      id: new Int8Array(n).fill(-1),
      loc: new Float32Array(n * 3),
      w: new Float32Array(n),
      tw: new Float32Array(n),
      fold: new Float32Array(n),
      rest: new Float32Array(n),
    };
    for (let i = 0; i < n; i++) {
      const v = near[i];
      if (v < 0 || H.id[v] < 0) continue;
      hinge.id[i] = H.id[v];
      for (let k = 0; k < 3; k++) hinge.loc[i * 3 + k] = H.loc[v * 3 + k] + P[i * 3 + k] - B[v * 3 + k];
      for (const k of ['w', 'tw', 'fold']) hinge[k][i] = H[k][v];
    }
  }
  return { P, N: mesh.normals, I: Uint32Array.from(mesh.indices), idx, wt, shapes, hinge };
}
const limbOf = (b) => {
  const m = /^(arm|el|fore|wr|hand|sh\d?|thigh|kn|shin|an|foot|toe|hip\d?)([LR])/.exec(BONES[b]);
  return !m ? 'T' : (/^(arm|el|fore|wr|hand|sh)/.test(m[1]) ? 'A' : 'G') + m[2];
};
const LIMB = BONES.map((_, b) => limbOf(b));
function shares(idx, wt, i, S, j) {
  const a = LIMB[idx[i * 4]],
    b = LIMB[S.idx[j * 4]];
  return a === b || (a[0] !== 'A' && b[0] !== 'A' && (a === 'T' || b === 'T'));
}
/* 
                       
                                        
                                                                                                      
 */
export function createFigure(o = {}) {
  const __k = 'body|' + (o.lod || 0) + (o.boots === false ? 'n' : 'b') + (o.gear || []).join();
  if (__fm.recording()) {
    const t = performance.now(),
      d = bodyData(o.lod || 0, o);
    if (!__fm.has(__k)) __fm.put(__k, { mesh: d.mesh, seams: fmSeams() }, performance.now() - t);
    return __fmFig(o);
  }
  const __b = __fm.once(__k);
  if (!__b) return __fmFig(o);
  const mesh = __b.mesh;
  fmSetSeams(__b.seams);
  const st2 = makeState(),
    gain = o.correctives ?? 1;
  let real = null;
  const live = () => (real ||= __fmFig(o));
  const f = {
    mesh,
    bones: BONES,
    solved: null,
    extras: (o.extras || []).map((m, i) => ({
      mesh: m,
      get positions() {
        return live().extras[i].positions;
      },
      get normals() {
        return live().extras[i].normals;
      },
    })),
    get positions() {
      return live().positions;
    },
    get normals() {
      return live().normals;
    },
    get skinned() {
      return live().skinned;
    },
    get state() {
      return live().state;
    },
    solve: (pose) => prepare(pose, o),
    drive(pose, solved) {
      drive(solved || prepare(pose, o), st2, pose);
      if (gain !== 1) for (let i = 0; i < st2.fold.length; i++) st2.fold[i] *= gain;
      return st2.fold;
    },
    pose(pose, solved, normals = true) {
      const r = live().pose(pose, solved, normals);
      f.solved = real.solved;
      return r;
    },
  };
  return f;
}
function __fmFig(o = {}) {
  const d = bodyData(o.lod || 0, o),
    sk = new Skinned(d.skin),
    st = makeState(),
    st2 = makeState();
  sk.gain = o.correctives ?? 1;
  const extras = (o.extras || []).map((m) => {
    const s = new Skinned(bindExtra(d, m));
    s.gain = sk.gain;
    return {
      mesh: m,
      sk: s,
      positions: new Float32Array(m.positions.length),
      normals: new Float32Array(m.positions.length),
    };
  });
  const f = {
    mesh: d.mesh,
    bones: BONES,
    state: st,
    skinned: sk,
    extras,
    solved: null,
    positions: new Float32Array(d.mesh.positions.length),
    normals: new Float32Array(d.mesh.positions.length),
    solve: (pose) => prepare(pose, o),
    /*                                       */
    drive(pose, solved) {
      drive(solved || prepare(pose, o), st2, pose);
      if (sk.gain !== 1) for (let i = 0; i < st2.fold.length; i++) st2.fold[i] *= sk.gain;
      return st2.fold;
    },
    pose(pose, solved, normals = true) {
      const S = (f.solved = solved || prepare(pose, o));
      drive(S, st, pose);
      sk.eval(st, f.positions, normals ? f.normals : null);
      for (const e of extras) e.sk.eval(st, e.positions, normals ? e.normals : null);
      return S.skin.pelvis;
    },
  };
  return clothFix(hipFix(f));
}
