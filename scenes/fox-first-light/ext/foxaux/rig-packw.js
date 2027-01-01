import { packSpecimen } from './rig-pack.js';

const at = (p) => new URL('../../modules/' + p, import.meta.url).href;
const SHARED = ['forge/groomk/knobs.js', 'decorate/look/params.js', 'creature/fix/tailroot.js'];
const mods = Promise.all([import(at('decorate/look/build.js')), ...SHARED.map((f) => import(at(f)).catch(() => null))]);
mods.then(
  () => postMessage({ ready: 1 }),
  () => postMessage({ ready: 1 }),
);

onmessage = async (e) => {
  try {
    const [LK, ...SH] = await mods;
    const { spec, o, look, set, skip } = e.data,
      t0 = performance.now();
    SHARED.forEach((f, i) => {
      const m = SH[i];
      if (m)
        for (const k in m) {
          const v = m[k],
            s = set?.[f + ':' + k];
          if (s && v && typeof v === 'object' && JSON.stringify(s) !== JSON.stringify(v)) {
            for (const q in v) if (!(q in s)) delete v[q];
            Object.assign(v, s);
          }
        }
    });
    const used = {};
    SHARED.forEach((f, i) => {
      const m = SH[i];
      if (m)
        for (const k in m) {
          const v = m[k];
          if (v && typeof v === 'object' && !Array.isArray(v)) used[f + ':' + k] = v;
        }
    });
    const usedText = JSON.stringify(used);
    const marks = spec.marks,
      nose = spec.nose;
    const P = packSpecimen(spec, o, skip);
    P.form = null;
    if (look) LK.buildLook(spec, P, P.order, { ...o, lookSet: look });
    if (P.index !== spec.mesh.index) throw new Error('unexpected index');
    P.index = null;
    const ownSet = !!look && P.look?.set === look;
    const out = { P, ownSet, set: usedText, ms: Math.round(performance.now() - t0), hc: spec.coat.groom?.hc };
    if (spec.marks !== marks) out.marks = spec.marks;
    if (spec.nose !== nose) out.nose = spec.nose;
    const bufs = new Set();
    const walk = (v) => {
      if (v instanceof ArrayBuffer) bufs.add(v);
      else if (ArrayBuffer.isView(v)) bufs.add(v.buffer);
      else if (Array.isArray(v)) {
        for (const x of v) if (x && typeof x === 'object') walk(x);
      } else if (v && typeof v === 'object') for (const k in v) walk(v[k]);
    };
    walk(P);
    postMessage(out, [...bufs]);
  } catch (err) {
    postMessage({ err: String(err?.message || err) });
  }
};
