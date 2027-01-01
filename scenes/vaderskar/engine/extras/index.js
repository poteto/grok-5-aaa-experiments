import { createHarbourExtra } from './harbour.js';
import { COSTS } from './costs.js';

const clamp01 = (q) => (Number.isFinite(q) ? Math.max(0, Math.min(1, q)) : 0);

export function installExtras(E) {
  if (E.host?.options?.extras === false) return;
  let job = null;
  const begin = () => {
    job ||= setup(E).catch((e) => {
      E.host.warn?.('extras off: ' + (e?.message || e));
    });
  };
  begin.label = 'extras.begin';
  const start = async () => {
    begin();
    await job;
  };
  start.label = 'extras.compile';
  (E.lateInit ||= []).push(begin);
  queueMicrotask(() => E.lateInit.push(start));
}

async function setup(E) {
  const part = E.parts.find((p) => p.slot === 'water' && !p.standin),
    H = part?.api?.extras?.shore;
  if (!H || !E.layout.shots?.some((s) => s.name === 'harbour')) return;
  const X = await createHarbourExtra(E, H);
  const R = (globalThis.__vkQuality ||= { list: [] });
  const c = COSTS['harbour-reflections'];
  let q = 1;
  const entry = {
    name: 'harbour-reflections',
    kind: 'shading',
    weight: c.weight,
    min: 0,
    max: 1,
    shots: ['harbour'],
    cost: c.harbour,
    costAt: { harbour: c.harbour },
    extra: true,
    stay: true,
    rate: 0.5,
    device: E.device,
    apply: (v) => {
      q = clamp01(v);
    },
  };
  const shotOf = (F) => (F.shot || E.layout.shotAt?.(F.t))?.name;
  E.extras = { harbour: X, entries: [entry], error: null };
  H.draw = (enc, F, view, plain) => {
    if (q <= 0.002 || shotOf(F) !== 'harbour' || E.dbg) return plain();
    try {
      X.draw(enc, F, view, q);
    } catch (e) {
      H.draw = null;
      E.extras.error = String(e?.message || e);
      E.host.warn?.('extras off: ' + E.extras.error);
      plain();
    }
  };
  R.list.push(entry);
  E.modules.push({
    name: 'host.extras',
    dispose() {
      H.draw = null;
      const i = R.list.indexOf(entry);
      if (i >= 0) R.list.splice(i, 1);
      X.dispose();
    },
  });
}
