import { createCull } from './cull.js';

const wanted = (engine) => engine?.options?.geolod !== false;
const parts = () => {
  const g = (globalThis.geolod ||= { parts: {} });
  return (g.parts ||= {});
};

export function cullFor(engine, motion) {
  if (!wanted(engine)) return null;
  try {
    const c = createCull(engine);
    c.motion = motion;
    engine.geocull = c;
    return c;
  } catch (e) {
    console.warn('cull: left out,', e);
    return null;
  }
}

export async function cullStart(engine, c) {
  if (!c) return;
  if (!(await c.install())) {
    c.dispose();
    return;
  }
  const me = (parts().cull = {
    name: 'cull',
    kind: 'geometry',
    weight: 1,
    min: 0,
    max: 1,
    cost: [
      [0, 0],
      [1, 0],
    ],
    apply(q) {},
    get on() {
      return c.on;
    },
    set on(v) {
      c.on = !!v;
    },
    tris() {
      return c.active ? c.drawn() : 0;
    },
    stats: c.stats,
    impl: c,
  });
  const end = c.dispose;
  c.dispose = () => {
    end();
    if (parts().cull === me) delete parts().cull;
  };
}

export function cullDense(engine, api, C, x) {
  if (!wanted(engine)) return null;
  x.api = api;
  x.stats = api.stats;
  x.ok = () => api.cull !== false && !api.full && !api.hold && api.morph;
  const c = engine.geocull;
  c?.dense(x);
  api.cutOut = null;
  return {
    update(enc, state) {
      x.update(enc, state);
      if (c) c.step(enc, state);
    },
    draw(pass, state) {
      return c ? c.drawDense(x.draw, pass, state) : x.draw(pass, state);
    },
    before(list) {
      for (const it of list) for (const p of it.r?.P?.pages || []) if (p.i) p.len = p.i.length;
    },
  };
}
