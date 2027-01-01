import { CH, extract } from './lib.js';

const bare = (g) => {
  const o = { index: g.index };
  for (const c in CH) o[c] = g[c];
  return o;
};
const hiddenM = (M, o) =>
  Math.abs(M[o]) +
    Math.abs(M[o + 1]) +
    Math.abs(M[o + 2]) +
    Math.abs(M[o + 4]) +
    Math.abs(M[o + 5]) +
    Math.abs(M[o + 6]) <
  1e-6;

export function refPose(act) {
  const P = act.data.pose,
    nb = act.bones,
    W = nb * 12,
    R = [];
  for (let k = 0; k < nb; k++) {
    let f = 0;
    while (f < act.data.n && hiddenM(P, f * W + k * 12)) f++;
    R.push(
      f < act.data.n
        ? Array.from(P.subarray(f * W + k * 12, f * W + k * 12 + 12))
        : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
    );
  }
  return R;
}
function posed(R, P, N, B, v, o, q) {
  const A = R[B[v * 3]] || R[0],
    C = R[B[v * 3 + 1]] || R[0],
    w = B[v * 3 + 2],
    x = P[v * 3],
    y = P[v * 3 + 1],
    z = P[v * 3 + 2];
  for (let r = 0; r < 3; r++) {
    const m = r * 4;
    o[q + r] =
      w * (A[m] * x + A[m + 1] * y + A[m + 2] * z + A[m + 3]) +
      (1 - w) * (C[m] * x + C[m + 1] * y + C[m + 2] * z + C[m + 3]);
  }
  if (N) {
    const a = N[v * 3],
      b = N[v * 3 + 1],
      c = N[v * 3 + 2];
    let l = 0;
    for (let r = 0; r < 3; r++) {
      const m = r * 4;
      const s = w * (A[m] * a + A[m + 1] * b + A[m + 2] * c) + (1 - w) * (C[m] * a + C[m + 1] * b + C[m + 2] * c);
      o[q + 3 + r] = s;
      l += s * s;
    }
    l = Math.sqrt(l) || 1;
    for (let r = 0; r < 3; r++) o[q + 3 + r] /= l;
  }
}

export function evMesh(p, j, C) {
  const g = { ...bare(p.geometry), color: p.geometry.color.slice(), gain: p.geometry.gain };
  if (g.gain && !p.material) C.plain(g, j.o.spill ?? 0.5);
  delete g.gain;
  return { geometry: g, bind: p.geometry.bind, mat: p.mat, material: p.material };
}

export function poseMesh(M, nb, m) {
  const g = m.geometry,
    n = g.position.length / 3,
    bind = m.bind instanceof Float32Array ? m.bind.slice() : Float32Array.from(m.bind),
    pos = new Float32Array(n * 3),
    nor = new Float32Array(n * 3),
    tmp = new Float32Array(6);
  for (let v = 0; v < n; v++) {
    for (let k = 0; k < 2; k++) {
      const b = Math.round(bind[v * 3 + k]);
      bind[v * 3 + k] = b >= 0 && b < nb ? b : 0;
    }
    bind[v * 3 + 2] = Math.min(1, Math.max(0, bind[v * 3 + 2]));
    posed(M, g.position, g.normal, bind, v, tmp, 0);
    pos[v * 3] = tmp[0];
    pos[v * 3 + 1] = tmp[1];
    pos[v * 3 + 2] = tmp[2];
    nor[v * 3] = tmp[3];
    nor[v * 3 + 1] = tmp[4];
    nor[v * 3 + 2] = tmp[5];
  }
  return { bind, pos, nor };
}

export function centroids(M, src, drop) {
  const P0 = src.geometry.position,
    I0 = src.geometry.index,
    B0 = src.bind,
    tmp = new Float32Array(6),
    out = new Float64Array(drop.length * 3);
  for (let i = 0; i < drop.length; i++) {
    const t = drop[i];
    let x = 0,
      y = 0,
      z = 0;
    for (let j = 0; j < 3; j++) {
      posed(M, P0, null, B0, I0[t + j], tmp, 0);
      x += tmp[0] / 3;
      y += tmp[1] / 3;
      z += tmp[2] / 3;
    }
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
  return out;
}
const OWN = new Set(['position', 'normal', 'wind', 'bind']),
  ALL = new Set([...OWN, 'index', ...Object.keys(CH)]);
const samePose = (A, B) => {
  if (!A || A.length !== B.length) return false;
  for (let k = 0; k < A.length; k++) for (let i = 0; i < 12; i++) if (!Object.is(A[k][i], B[k][i])) return false;
  return true;
};

export function applyEvents(E, edits, slot) {
  const R = (E.engine.j8 ||= {});
  for (const e of edits) {
    const groups = E.groups.filter(
      (g) => g.act === e.act && g.owner === 'botanist' && g.mat === 'leaf' && (g.src?.part?.name ?? e.part) === e.part,
    );
    if (!groups.length) continue;
    const act = groups[0].A || E.engine.acts.find((a) => a.id === e.act),
      M = refPose(act),
      nb = act.bones;
    const mine = e.items.filter((i) => i.slot === slot);
    if (!mine.length) continue;
    const Q = 500,
      key = (x, y, z, o) =>
        (Math.imul(Math.floor(x * Q + o), 73856093) ^
          Math.imul(Math.floor(y * Q + o), 19349663) ^
          Math.imul(Math.floor(z * Q + o), 83492791)) |
        0;
    let nr = 0;
    for (const it of mine) nr += it.drop.length;
    let cap = 1024;
    while (cap < nr * 2) cap *= 2;
    const mask = cap - 1,
      RX = new Float64Array(nr * 3),
      RI = new Int32Array(nr),
      H = [new Int32Array(cap).fill(-1), new Int32Array(cap).fill(-1)],
      NX = [new Int32Array(nr), new Int32Array(nr)];
    const ready = mine.map((it) => !!it.ahead && samePose(it.ahead.M, M));
    let at = 0;
    mine.forEach((it, q) => {
      RX.set(ready[q] ? it.ahead.C : centroids(M, e.src, it.drop), at * 3);
      RI.fill(q, at, at + it.drop.length);
      at += it.drop.length;
    });
    for (let i = nr - 1; i >= 0; i--)
      for (let h = 0; h < 2; h++) {
        const k = key(RX[i * 3], RX[i * 3 + 1], RX[i * 3 + 2], h * 0.5) & mask;
        NX[h][i] = H[h][k];
        H[h][k] = i;
      }
    const find = (x, y, z) => {
      for (let h = 0; h < 2; h++) {
        const kk = key(x, y, z, h * 0.5);
        for (let i = H[h][kk & mask]; i >= 0; i = NX[h][i]) {
          const a = RX[i * 3],
            b = RX[i * 3 + 1],
            c = RX[i * 3 + 2];
          if (
            Math.abs(a - x) < 5e-5 &&
            Math.abs(b - y) < 5e-5 &&
            Math.abs(c - z) < 5e-5 &&
            key(a, b, c, h * 0.5) === kk
          )
            return mine[RI[i]];
        }
      }
      return null;
    };
    const boneGroup = new Map();
    for (const g of groups) {
      const B = g.bind;
      let last = NaN;
      for (let i = 0; i < B.length; i += 3) {
        const k = B[i + 2] >= 0.5 ? B[i] : B[i + 1];
        if (k === last) continue;
        last = k;
        if (!boneGroup.has(k) || g.moving) boneGroup.set(k, g);
      }
    }
    let hid = 0,
      total = 0;
    for (const g of groups) {
      const I = g.geometry.index,
        P = g.geometry.position,
        sets = [[], []];
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3,
          b = I[t + 1] * 3,
          c = I[t + 2] * 3,
          it = find(
            (P[a] + P[b] + P[c]) / 3,
            (P[a + 1] + P[b + 1] + P[c + 1]) / 3,
            (P[a + 2] + P[b + 2] + P[c + 2]) / 3,
          );
        if (it) sets[it.o?.drop ? 1 : 0].push(t);
      }
      sets.forEach((T, k) => {
        if (!T.length) return;
        hid += T.length;
        if (T.length === g.tris) E.hide(g, { drop: !!k });
        else {
          const S = new Uint8Array(g.tris);
          for (const t of T) S[t / 3] = 1;
          E.hide(g, { drop: !!k, where: (x, y, z, i) => S[i] === 1 });
        }
      });
    }
    for (let q = 0; q < mine.length; q++) {
      const it = mine[q],
        ahead = ready[q] ? it.ahead : null;
      total += it.drop.length;
      const skins = new Map(),
        skinOf = (base) => {
          if (!it.o?.skin || !base) return undefined;
          if (!skins.has(base)) {
            let m = null;
            try {
              m = it.o.skin(base, { engine: E.engine, tune: E.tune || {} });
            } catch (err) {
              console.warn(`botanist8 ${slot} skin skipped: ` + err);
            }
            skins.set(
              base,
              m && m !== base
                ? {
                    ...m,
                    name: m.name && m.name !== base.name ? m.name : (base.name || 'leaf') + '-b8' + slot,
                    doubleSided: true,
                  }
                : undefined,
            );
            const st = R['botanist_' + slot];
            if (st) st.skin = skins.get(base) ? base.name || 'leaf' : 'unchanged:' + (base.name || 'leaf');
          }
          return skins.get(base);
        };
      for (const m of it.add) {
        const g = m.geometry,
          n = g.position.length / 3,
          { bind, pos, nor } = (ahead && m.ahead) || poseMesh(M, nb, m);
        const G = { ...bare(g), position: pos, normal: nor, wind: new Float32Array(n * 4), bind },
          by = new Map(),
          I = G.index;
        const tab = Array.from({ length: nb }, (_, b) => boneGroup.get(b) || groups[0]);
        const of = (v) => tab[bind[v * 3 + 2] >= 0.5 ? bind[v * 3] : bind[v * 3 + 1]] || groups[0];
        let cur = null,
          L = null;
        for (let t = 0; t < I.length; t += 3) {
          let f = of(I[t]);
          if (!f.moving) {
            const f1 = of(I[t + 1]),
              f2 = of(I[t + 2]);
            f = f1.moving ? f1 : f2.moving ? f2 : f;
          }
          if (f !== cur) {
            cur = f;
            L = by.get(f);
            if (!L) by.set(f, (L = []));
          }
          L.push(t);
        }
        for (const [f, T] of by) {
          const { bind: bb, ...q } = by.size === 1 ? G : extract(G, T);
          const mat = m.material || skinOf(f.material || E.mats?.leaf);
          E.add(
            {
              geometry: q,
              bind: bb,
              own: by.size === 1 ? OWN : ALL,
              ...(mat ? { material: mat } : {}),
              ...(m.mat && m.mat !== 'leaf' ? { mat: m.mat } : {}),
            },
            { from: f, name: m.tag ? `${it.name}-${m.tag}` : it.name, cast: !!it.o?.cast, dlod: false },
          );
        }
      }
      it.ahead = null;
    }
    const st = R['botanist_' + slot];
    if (st) {
      st.evHidden = (st.evHidden || 0) + hid;
      st.evWanted = (st.evWanted || 0) + total;
    }
  }
}
