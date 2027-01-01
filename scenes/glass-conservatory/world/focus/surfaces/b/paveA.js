import { dataTex } from '../bkit.js';
import { shadePaving, shadeFilm } from './paveA-shade.js';

const KEYS = ['position', 'normal', 'uv', 'color', 'wind', 'extra', 'index'];
const pick = (p, i) => {
  const g = p.geometry;
  if (!g?.index || p.instances || p.material || p.rig) return null;
  const keys =
    p.mat === 'pave'
      ? KEYS
      : p.gen === 'props'
        ? ['position']
        : (p.mat === 'soil' || p.mat === 'rock') && p.gen === 'ground'
          ? ['position', 'index']
          : null;
  return (
    keys && {
      i,
      name: p.name,
      mat: p.mat,
      gen: p.gen,
      geometry: Object.fromEntries(keys.filter((k) => g[k]).map((k) => [k, g[k]])),
    }
  );
};
const here = (parts, opt) => import('./paveA-work.js').then((m) => m.work(parts, opt));
function start(parts, opt, next) {
  if (typeof Worker === 'undefined') {
    next?.done(null);
    return here(parts, opt);
  }
  return new Promise((res, rej) => {
    const w = new Worker(new URL('./paveA-work.js', import.meta.url), { type: 'module' });
    let got = false;
    w.onmessage = ({ data }) => {
      if (got) {
        w.terminate();
        next.done(data.flags);
        return;
      }
      if (next && data && !data.error) {
        got = true;
        res(data);
        return;
      }
      w.terminate();
      next?.done(null);
      data?.error ? rej(new Error(data.error)) : res(data);
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      w.terminate();
      next?.done(null);
      if (!got) here(parts, opt).then(res, rej);
    };
    w.postMessage(next ? { parts, opt, flags: next.o } : { parts, opt });
  });
}

export default {
  materials(M, { engine, K }) {
    const m = shadePaving(M.pave, K);
    if (!m) return;
    M.pave = m;
    engine.paveA = {};
    const add = engine.addObject;
    if (add)
      engine.addObject = (o) =>
        add(
          o?.name === 'puddles' && o.material?.name === 'puddle' && o.material.wgsl
            ? { ...o, material: { ...o.material, wgsl: shadeFilm(o.material.wgsl, K) } }
            : o,
        );
  },
  prepare(parts, ctx) {
    const st = ctx.engine?.paveA,
      t = ctx.tune || {};
    if (!st || ctx.opts?.draft) return parts;
    st.src = parts;
    st.job = start(parts.map(pick).filter(Boolean), { seed: t.paveA_seed }, st.chain?.());
    st.job.catch(() => 0);
    return parts;
  },
  async late(parts, ctx) {
    const st = ctx.engine?.paveA;
    if (!st?.job) return parts;
    const R = await st.job,
      src = st.src;
    st.job = st.src = null;
    if (!R) return parts;
    st.stats = R.stats;
    ctx.r.setExt(36, dataTex(ctx.device || ctx.engine.device, R.map.nx, R.map.nz, R.map.data).createView());
    const swap = new Map(R.swap.map((s) => [src[s.i].geometry.index, s]));
    st.film = new Map();
    const out = parts.map((p) => {
      const s = p.geometry && swap.get(p.geometry.index);
      if (!s) return p;
      if (s.index) return { ...p, geometry: { ...p.geometry, index: s.index } };
      st.film.set(s.geometry, { ...p, geometry: s.proxy });
      return { ...p, geometry: s.geometry, lod: false };
    });
    for (const [k, mat] of [
      ['soil', 'soil'],
      ['grit', 'rock'],
    ])
      if (R[k]) out.push({ name: 'paveA-' + k, mat, geometry: R[k], gen: R.gen, lod: false, castShadow: false });
    return out;
  },
  object(p, o, engine) {
    const st = engine?.paveA;
    if (st?.film && engine.parts) {
      const F = st.film;
      st.film = null;
      engine.parts = engine.parts.map((q) => F.get(q.geometry) || q);
    }
    return o;
  },
};
