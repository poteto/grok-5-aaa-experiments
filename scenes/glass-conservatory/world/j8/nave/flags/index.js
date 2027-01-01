import { lodPart } from '../lod.js';
import { pathX } from '../../../gen/arch-wing-plan.js';
import { make, split, unpackMade, Z0, Z1 } from './make.js';
import { recover } from './layout.js';
import { expectFlags, takeFlags } from '../../../../fast/cpu/flags.js';
import { seatMoss } from './seat.js';
import { stone, withTable } from './shade.js';

const MAT = 'j8n_flags',
  BIAS = 0.6;
const optsOf = (K) => {
  const k = K.strength();
  return { K: k > 0.05 ? Math.min(k, 2) : 1, density: Math.max(0.4, Math.min(1.6, 1 + K.get(6))) };
};

export default {
  clay: ['pave', MAT],
  materials(M, { engine, tex, K }) {
    const m = M.pave;
    if (!m?.wgsl) return;
    const S = stone(m.wgsl, K);
    if (!S) {
      console.warn('j8 nave flags: paving shader not recognised');
      return;
    }
    M[MAT] = { ...m, kind: 'custom', name: MAT, noMerge: true, noGI: true, translucentShadow: false, wgsl: S.wgsl };
    const st = (engine.j8nFlags = { miss: S.miss });
    if (engine.paveA) engine.paveA.chain = () => (st.early = expectFlags(optsOf(K)));
  },
  async late(parts, { engine, K }) {
    const st = engine.j8nFlags;
    if (!st) return parts;
    const src = parts.find((p) => p.name === 'arch-wing-pave' && p.geometry?.wind);
    if (!src) return parts;
    const o = optsOf(K),
      E = st.early;
    st.early = null;
    if (engine.paveA) engine.paveA.chain = null;
    const pre = E ? await takeFlags(E, o, () => recover(src.geometry, Z0, Z1)) : null;
    const R = pre ? unpackMade(pre) : make(src.geometry, pathX, o);
    if (!R) return parts;
    st.C = R.slabs.map((s) => s.C);
    const G = R.G,
      mine = new Set();
    for (const f of R.flags) for (const t of f.tris) mine.add(t);
    const inside = (g, t, m) => {
      const P = g.position,
        I = g.index;
      let x = 0,
        z = 0;
      for (let e = 0; e < 3; e++) {
        x += P[I[t + e] * 3];
        z += P[I[t + e] * 3 + 2];
      }
      x /= 3;
      z /= 3;
      const k = G.idx(x, z);
      return k >= 0 && G.MINE[k] * G.c < m;
    };
    let before = 0;
    const moss = {};
    const out = [];
    for (const p of parts) {
      const g = p.geometry;
      let cut = null;
      if (p === src) {
        const back = (t) => {
          const v = g.index[t];
          if (g.wind[v * 4] < -3.5 || Math.abs(g.position[v * 3 + 1] + 0.013) > 0.002) return false;
          for (let a = 0; a <= 4; a++)
            for (let b = 0; a + b <= 4; b++) {
              const I = g.index,
                P = g.position,
                w = (c) => (P[I[t] * 3 + c] * a + P[I[t + 1] * 3 + c] * b + P[I[t + 2] * 3 + c] * (4 - a - b)) / 4,
                k = G.idx(w(0), w(2));
              if (k >= 0 && G.MINE[k] === 0) return true;
            }
          return false;
        };
        cut = split(g, (t) => mine.has(t) || back(t));
        if (cut) {
          const low = split(g, back);
          if (low) {
            const Q = low.taken.position;
            for (let i = 1; i < Q.length; i += 3) Q[i] -= 0.03;
            const { perf, ...rest } = p;
            out.push({ ...rest, name: 'j8n_flags-under', geometry: low.taken, j8n: 'new' });
          }
        }
      } else if ((p.name === 'paveA-soil' || p.name === 'paveA-grit') && g?.index)
        cut = split(g, (t) => inside(g, t, 0.025));
      if (!cut) {
        out.push(p);
        continue;
      }
      before += cut.taken.index.length / 3;
      const { perf, ...rest } = p;
      if (cut.rest.index.length) out.push({ ...rest, geometry: cut.rest, j8nFrom: p });
      out.push({ ...rest, name: p === src ? 'j8n_flags-was' : p.name + '-was', geometry: cut.taken, j8n: 'old' });
    }
    const add = [
      lodPart(
        { name: MAT, mat: MAT, castShadow: true },
        [...R.slabs.map(({ geometry, levels }) => ({ geometry, levels })), ...R.bed, ...R.pebbles],
        { bias: BIAS },
      ),
    ].filter(Boolean);
    out.splice(0, out.length, ...seatMoss(out, split, moss));
    out.push(...add);
    engine.j8nGround = { ...(engine.j8nGround || {}), ...R.ground };
    const source = add.reduce((a, p) => a + p.j8nLod.source, 0),
      verts = add.reduce((a, p) => a + p.geometry.position.length / 3, 0);
    Object.assign((engine.j8nStats.flags ||= {}), {
      before,
      source,
      drawn: 0,
      moss,
      verts,
      lattice: R.lattice,
      pebbles: R.nPebbles,
      ms: R.ms,
      miss: st.miss,
      parts: Object.fromEntries(add.map((p) => [p.name, p.j8nLod.source])),
    });
    return out;
  },
  object(p, o, e) {
    const st = e.j8nFlags;
    if (!st?.C || o.material?.name !== MAT) return o;
    st.mat ||= { ...o.material, wgsl: withTable(o.material.wgsl, st.C) };
    o.material = st.mat;
    return o;
  },
  build({ engine }) {
    const S = engine.j8nStats?.flags;
    if (!S) return null;
    return {
      frame() {
        const L = engine.j8nLod?.stats?.flags;
        S.drawn = L ? L.drawn : 0;
      },
    };
  },
  afterLoad(engine) {
    if (engine.j8nFlags) engine.j8nFlags.C = engine.j8nFlags.mat = null;
  },
};
