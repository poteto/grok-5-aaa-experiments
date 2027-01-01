import { COST } from './cost.js';
import { WALLS, ANCHORS } from './walls.js';

export const TUNE = { gain: 1.5, reach: 2.0, normal: 1.0, full: 0.8 };

const HEAD = 'fn ll_shade(s0: SurfacePoint) -> SurfaceOut {',
  EVAL = 'var m = evalMaterial(sm);',
  OUT = 'return shadeSurface(s, m, vec4f(0));';
const once = (s, a) => s.split(a).length === 2;

function fold(code) {
  const a = code.indexOf(HEAD);
  if (a < 0 || !once(code, ANCHORS.bed) || !ANCHORS.mask.test(code)) throw new Error('terrain shading not recognised');
  let e = code.indexOf('{', a),
    d = 0;
  for (; e < code.length; e++) {
    if (code[e] === '{') d++;
    else if (code[e] === '}' && --d === 0) break;
  }
  const body = code.slice(a, e);
  if (!once(body, EVAL) || !once(body, OUT)) throw new Error('terrain shading not recognised');
  const b2 = body
    .replace(EVAL, `gl_at = vec4f(0); ${EVAL}`)
    .replace(OUT, `if (gl_su.x > 0.0 && gl_at.z > 0.01) { gl_apply(&s, &m, s0.n); }\n  ${OUT}`);
  return (code.slice(0, a) + WALLS + b2 + code.slice(e)).replace(
    ANCHORS.mask,
    (t) => `${t} gl_bed = gb; gl_at = vec4f(sy - mB.x * 10.0, wy2, amt, lat);`,
  );
}

const idle = (why) => ({
  name: 'land',
  kind: 'shading',
  weight: 1,
  min: 0,
  max: 1,
  cost: [
    [0, 0],
    [1, 0],
  ],
  apply() {},
  tris: () => 0,
  stats: () => ({ active: false, why }),
  dispose() {},
});

export function create(E) {
  try {
    if (!E.shadeCache || !E.device || E.ctx?.options?.geoLand === false) return idle('no shade cache');
    return make(E);
  } catch (e) {
    console.warn('land off:', e?.message || e);
    return idle(String(e?.message || e));
  }
}

function make(E) {
  const g = E.g,
    K = E.shadeCache,
    dev = E.device;
  const T = { ...TUNE, ...(E.ctx?.options?.geoLand || {}) };
  const U = g.ubo(16),
    u = new Float32Array(4);
  g.named.gl_su = U;
  let q = 0,
    live = false,
    err = null;
  const fail = (e) => {
    err = String(e?.message || e);
    live = false;
    console.warn('land off:', err);
  };
  const write = () => {
    const t = Math.min(1, q / T.full);
    const w = t * (0.6 + 0.4 * t);
    u.set([T.gain * w, T.reach, T.normal]);
    dev.queue.writeBuffer(U, 0, u);
  };
  const surf = K.surface.bind(K);
  K.surface = (label, code, o, kind, cls) => {
    if (kind !== 'terrain' || cls !== 2 || live || err) return surf(label, code, o, kind, cls);
    const had = Object.prototype.hasOwnProperty.call(g, 'compute'),
      comp = g.compute;
    g.compute = (l, src, opt) => {
      if (l !== 'perf/cacheShade2') return comp.call(g, l, src, opt);
      let c2;
      try {
        c2 = fold(src);
      } catch (e) {
        fail(e);
        return comp.call(g, l, src, opt);
      }
      live = true;
      try {
        return comp.call(g, l, c2, opt).catch((e) => {
          fail(e);
          return comp.call(g, l, src, opt);
        });
      } catch (e) {
        fail(e);
        return comp.call(g, l, src, opt);
      }
    };
    try {
      return surf(label, code, o, kind, cls);
    } finally {
      if (had) g.compute = comp;
      else delete g.compute;
    }
  };
  const api = {
    name: 'land',
    kind: 'shading',
    weight: 1.2,
    min: 0,
    max: 1,
    cost: COST,
    tune: T,
    apply(v) {
      q = Math.min(1, Math.max(0, +v || 0));
      write();
    },
    set(o) {
      Object.assign(T, o);
      write();
      K.reset?.();
    },
    tris: () => 0,
    stats: () => ({ active: live, q, tris: 0, memMB: 0, ...(err && { error: err }) }),
    dispose() {
      live = false;
      U.destroy();
    },
  };
  api.apply(E.ctx?.options?.geoQ ?? 0);
  return api;
}
