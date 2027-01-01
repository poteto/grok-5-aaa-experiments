import { index, snap, encoder, changes } from './graph.js';

const at = (p) => new URL('../../modules/' + p, import.meta.url).href;
const SHARED = ['forge/groomk/knobs.js', 'decorate/look/params.js', 'creature/fix/tailroot.js'];
const mods = Promise.all([
  import(at('creature/pack.js')),
  import(at('decorate/look/build.js')).catch(() => null),
  ...SHARED.map((f) => import(at(f)).catch(() => null)),
]);
mods.catch(() => {});

onmessage = async (e) => {
  try {
    const [PK, LK, ...SH] = await mods;
    const { spec, o, look, set } = e.data,
      t0 = performance.now();
    SHARED.forEach((f, i) => {
      const m = SH[i];
      if (m)
        for (const k in m) {
          const v = m[k],
            s = set[f + ':' + k];
          if (s && v && typeof v === 'object' && JSON.stringify(s) !== JSON.stringify(v)) {
            for (const q in v) if (!(q in s)) delete v[q];
            Object.assign(v, s);
          }
        }
    });
    const G = index(spec),
      S = snap(G);
    const P = PK.packSpecimen(spec, o);
    P.form = null;
    if (look) {
      if (!LK) throw new Error('no look');
      LK.buildLook(spec, P, P.order, { ...o, lookSet: look });
    }
    const ms = Math.round(performance.now() - t0),
      ownSet = !!look && P.look?.set === look;
    const E = encoder(G),
      C = changes(G, S, E);
    if (!C) throw new Error('packer edited the specimen in place');
    const p = E.put(P),
      out = { E: E.done(), C, p, n: G.list.length, ms, ownSet };
    const bufs = new Set();
    const walk = (v) => {
      if (v instanceof ArrayBuffer) bufs.add(v);
      else if (ArrayBuffer.isView(v)) bufs.add(v.buffer);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') for (const k in v) walk(v[k]);
    };
    walk(out.E.top);
    postMessage(out, [...bufs]);
  } catch (err) {
    postMessage({ err: String(err?.message || err) });
  }
};
