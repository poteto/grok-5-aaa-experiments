const DEFAULTS = {};

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const offWord = (v) => v === false || v === 0 || v === '0' || v === 'off' || v === 'none' || v === 'false';
const onWord = (v) => v === undefined || v === null || v === true || v === '' || v === 'on' || v === 'true';

export function fxOptions(v, defaults = DEFAULTS) {
  if (offWord(v)) return null;
  let o;
  if (onWord(v)) o = { ...defaults };
  else if (isObj(v)) o = { ...defaults, ...v };
  else if (Number.isFinite(+v)) o = { ...defaults, strength: +v };
  else {
    console.warn(`fxfire: option ${JSON.stringify(v)} not understood, using the defaults`);
    o = { ...defaults };
  }
  if (o.on !== undefined && offWord(o.on)) return null;
  if (o.off === 1 || o.off === true) return null;
  if (o.strength !== undefined) {
    o.strength = +o.strength;
    if (!(o.strength > 0)) return null;
  }
  return o;
}

const msg = (e) => String((e && e.message) || e).slice(0, 1500);
function fail(S, e) {
  const st = (S.fxfire ||= {});
  Object.assign(st, { state: 'failed', on: false, error: msg(e), fx: null });
  console.warn('fxfire: falling back to the base fire: ' + st.error);
}

export function world(S) {
  if (!S || typeof GPUBufferUsage === 'undefined') return;
  const o = S.opts || {};
  if (o.clay || o.preview) return;
  const opts = fxOptions(o.fxfire);
  if (!opts) {
    S.fxfire = { state: 'off', on: false };
    return;
  }
  const K = S.kitchen;
  if (!K) return fail(S, 'this build has no kitchen');
  if (!K.fire) return fail(S, 'this build has no kitchen fire');
  S.fxfire = { state: 'waiting', on: false, opts };
  (S.sceneExt ||= {}).fxfire = {
    order: 1e8,
    passes: [
      async (host) => {
        try {
          await mount(S, host, opts);
        } catch (e) {
          fail(S, e);
        }
        return null;
      },
    ],
  };
}

async function mount(S, host, opts) {
  const K = S.kitchen,
    G = K && K.fgpu,
    d = host && (host.d || host.device);
  if (!d) throw new Error('no GPU device');
  if (!G || typeof G.draw !== 'function') throw new Error('this build has no kitchen fire renderer (K.fgpu.draw)');
  const st = (S.fxfire = { state: 'waiting', on: false, opts });
  const t0 = performance.now();
  const m = await import('./fxfire/fx.js');
  if (typeof m.make !== 'function') throw new Error('fx.js exports no make()');
  const own = Object.prototype.hasOwnProperty.call(G, 'draw'),
    raw = G.draw,
    draw0 = raw.bind(G);
  const restore = () => {
    if (own) G.draw = raw;
    else delete G.draw;
  };
  const rt = () => host.RT || K.__rt || null;
  K.__d = d;
  try {
    Object.defineProperty(K, '__rt', { configurable: true, enumerable: false, get: () => host.RT || null, set() {} });
  } catch (e) {}
  const look0 = isObj(G.look) ? { ...G.look } : null;
  const undo = (fx) => {
    try {
      if (fx && typeof fx.destroy === 'function') fx.destroy();
    } catch (e) {}
    try {
      restore();
      if (look0 && isObj(G.look)) {
        for (const k in G.look) if (!(k in look0)) delete G.look[k];
        Object.assign(G.look, look0);
      }
    } catch (e) {
      /* frozen */
    }
  };
  const watched = [
    ['K', K],
    ['K.O', K.O],
    ['fire', K.fire],
    ['fgpu', G],
    ['S', S],
    ['lightRig', S.lightRig],
    ['rig', S.lightRig && S.lightRig.rig],
    ['stall2', S.stall2],
  ];
  const snap = () =>
    watched.map(([, o]) => {
      const m = new Map();
      try {
        if (o && typeof o === 'object')
          for (const k of Object.keys(o)) {
            const q = Object.getOwnPropertyDescriptor(o, k);
            if (q && 'value' in q) m.set(k, q.value);
          }
      } catch (e) {}
      return m;
    });
  const before = snap();
  const outside = () => {
    const now = snap(),
      out = [];
    now.forEach((m, i) => {
      for (const [k, v] of m) {
        if (k.startsWith('__') || (i === 3 && k === 'draw')) continue;
        const w = before[i].get(k);
        if (w === v || (typeof w === 'number' && typeof v === 'number' && i !== 1)) continue;
        if (!before[i].has(k) && typeof v !== 'function' && i === 0) continue;
        out.push(watched[i][0] + '.' + k);
      }
    });
    return out.slice(0, 12);
  };
  let scoped = false;
  try {
    if (d.pushErrorScope) {
      d.pushErrorScope('validation');
      scoped = true;
    }
  } catch (e) {
    scoped = false;
  }
  const pop = async () => {
    if (!scoped) return null;
    scoped = false;
    try {
      return await d.popErrorScope();
    } catch (e) {
      return null;
    }
  };
  let fx = null;
  try {
    fx = await m.make({ d, S, K, fire: K.fire, base: G, draw0, opts, rt, host });
    if (!fx || typeof fx.draw !== 'function') throw new Error('make() returned no draw()');
    const err = await pop();
    if (err) throw new Error('GPU validation: ' + err.message);
  } catch (e) {
    await pop();
    undo(fx);
    throw e;
  }
  const touched = outside();
  let live = true,
    held = false;
  const stop = () => {
    if (!live) return;
    live = false;
    restore();
    st.on = false;
    st.fx = null;
    try {
      if (typeof fx.destroy === 'function') fx.destroy();
    } catch (e) {
      console.warn('fxfire: destroy: ' + msg(e));
    }
  };
  const draw = (e, F) => {
    if (!live || held) return draw0(e, F);
    try {
      return fx.draw(e, F, draw0);
    } catch (err) {
      live = false;
      restore();
      fail(S, 'draw: ' + msg(err));
      return draw0(e, F);
    }
  };
  try {
    G.draw = draw;
  } catch (e) {}
  if (G.draw !== draw) {
    undo(fx);
    throw new Error('K.fgpu.draw cannot be wrapped');
  }
  for (const k of ['destroy', 'dispose'])
    if (typeof G[k] === 'function') {
      const f0 = G[k];
      try {
        G[k] = function (...a) {
          stop();
          return f0.apply(this, a);
        };
      } catch (e) {}
    }
  Object.assign(st, {
    state: 'on',
    on: true,
    fx,
    base: G,
    draw0,
    ms: Math.round(performance.now() - t0),
    info:
      typeof fx.info === 'string'
        ? fx.info
        : fx.info && typeof fx.info === 'object'
          ? (() => {
              try {
                return JSON.stringify(fx.info).slice(0, 500);
              } catch (e) {
                return '';
              }
            })()
          : '',
    touched,
    hold(v) {
      held = !!v;
    },
    destroy() {
      stop();
      st.state = 'off';
    },
  });
}
