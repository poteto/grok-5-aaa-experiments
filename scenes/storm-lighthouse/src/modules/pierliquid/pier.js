import { TUNE } from './tune.js';

export const PIER = {
  shot: 'pier',
  shift: 4,
  simOffset: -9.3,
  hostOffset: -5.3,
  film: [6.2, 10.6],
  span: [10.2, 14.6],
  at: [-28, 40],
  hit: 2.0,
  ...(TUNE.clock || {}),
};
export const OFF_ALL = 'pierliquid';

export function inPier(fr, engine) {
  const s = fr?.shot ?? engine?.frameInfo?.shot;
  if (s && s.id !== undefined) return s.id === PIER.shot;
  const ft = fr?.filmT ?? engine?.frameInfo?.filmT;
  if (ft !== undefined) return ft >= PIER.film[0] && ft < PIER.film[1];
  return false;
}

export function pierOffset(fr, off = PIER.simOffset) {
  return inPier(fr) ? off : 1e6;
}

export function pierFilm(fr) {
  const t = fr?.filmT;
  return t === undefined ? undefined : t + PIER.shift;
}
export function isOff(engine, part) {
  const o = engine?.off;
  return !!o && (o.has(OFF_ALL) || (!!part && (Array.isArray(part) ? part.some((k) => o.has(k)) : o.has(part))));
}

const SVC = { seam: 'pierSeam', liquid: 'pierliquid' };
const svc = (k) => (typeof k === 'string' && Object.hasOwn(SVC, k) ? SVC[k] : k);
const idOf = (id) => (typeof id === 'string' && id.startsWith('liquid.') ? 'pier.' + id.slice(7) : id);

const views = new WeakMap();
function servicesView(S) {
  if (!S || typeof S !== 'object') return S;
  let v = views.get(S);
  if (!v) {
    v = new Proxy(S, {
      get: (t, k) => t[svc(k)],
      set: (t, k, x) => {
        t[svc(k)] = x;
        return true;
      },
      has: (t, k) => svc(k) in t,
      deleteProperty: (t, k) => delete t[svc(k)],
      defineProperty: (t, k, d) => Reflect.defineProperty(t, svc(k), d),
      getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, svc(k)),
    });
    views.set(S, v);
  }
  return v;
}
function ctxView(ctx) {
  if (!ctx || !ctx.services) return ctx;
  const c = Object.create(ctx);
  Object.defineProperty(c, 'services', { value: servicesView(ctx.services), enumerable: true, configurable: true });
  for (const k of ['module', 'hasModule', 'whenPublished']) {
    Object.defineProperty(c, k, {
      configurable: true,
      enumerable: true,
      get: () => {
        const f = ctx[k];
        return typeof f === 'function' ? (id, ...r) => f(idOf(id), ...r) : f;
      },
    });
  }
  return c;
}

const ASSETS = new Set(TUNE.assets || []);
export function pierFetch(u, ...r) {
  const s = typeof u === 'string' ? u : u instanceof URL ? u.href : null;
  if (s) {
    const m = /(^|\/)assets\/liquid-([^/?#]+)/.exec(s);
    if (m && ASSETS.has(OFF_ALL + '-' + decodeURIComponent(m[2])))
      u = s.replace(m[0], `${m[1]}assets/${OFF_ALL}-${m[2]}`);
  }
  return globalThis.fetch(u, ...r);
}

const DRAW = [
  'prepare',
  'drawVolume',
  'drawWater',
  'drawTransparent',
  'drawPostTransparent',
  'drawOpaque',
  'drawPostTAA',
  'drawSky',
  'drawShadow',
  'renderEnv',
];
const isDraw = (k) => DRAW.includes(k);
const frameOf = (args, e) => {
  for (const a of args)
    if (
      a &&
      typeof a === 'object' &&
      (a === e?.currentFrame || (typeof a.t === 'number' && (a.shot !== undefined || a.cam !== undefined)))
    )
      return a;
  return e?.currentFrame;
};

function idle(e, keys, self, f, args) {
  const o = e?.off;
  if (!o) return;
  const added = keys.filter((k) => !o.has(k));
  added.forEach((k) => o.add(k));
  try {
    return f.apply(self, args);
  } finally {
    added.forEach((k) => o.delete(k));
  }
}
const quietState = (m) => {
  if (m.state && typeof m.state === 'object' && 'active' in m.state) m.state.active = false;
};

function wrap(k, f, G) {
  if (f.__pier) return f;
  const w =
    k === 'prepare'
      ? function (...args) {
          const e = this.__pierEngine || this.engine,
            fr = frameOf(args, e);
          if (!inPier(fr, e)) {
            if (this.__pierIdle) return;
            this.__pierIdle = true;
            try {
              return idle(e, G.keys, this, f, args);
            } finally {
              quietState(this);
            }
          }
          this.__pierIdle = false;
          return isOff(e, G.keys) ? idle(e, G.keys, this, f, args) : f.apply(this, args);
        }
      : function (...args) {
          const e = this.__pierEngine || this.engine,
            fr = frameOf(args, e);
          if (!inPier(fr, e)) {
            quietState(this);
            return;
          }
          if (!isOff(e, G.keys)) return f.apply(this, args);
          if (!G.own) {
            quietState(this);
            return;
          }
          return idle(e, G.keys, this, f, args);
        };
  Object.assign(w, f);
  w.__pier = true;
  return w;
}

function merge(o, v) {
  if (!o || !v) return;
  for (const [k, x] of Object.entries(v))
    o[k] = x && typeof x === 'object' && !Array.isArray(x) && o[k] && typeof o[k] === 'object' ? { ...o[k], ...x } : x;
}

export function gate(Cls, opt, after, before) {
  if (typeof Cls !== 'function' || !Cls.prototype) return Cls;
  const P = Cls.prototype;
  if (Object.hasOwn(P, '__pierGate')) return Cls;
  const G = {
    keys: [OFF_ALL, opt.off, ...[].concat(opt.alias || [])].filter(Boolean),
    own: opt.own !== false,
    part: opt.part,
  };
  Object.defineProperty(P, '__pierGate', { value: G, configurable: true });
  if (/liquid/i.test(Cls.name || ''))
    try {
      Object.defineProperty(Cls, 'name', { value: Cls.name.replace(/liquid/gi, 'Pier'), configurable: true });
    } catch {}
  if (typeof Cls.id === 'string') {
    if (Cls.id.startsWith('liquid.')) Cls.id = idOf(Cls.id);
    else if (!Cls.id.startsWith('pier.')) Cls.id = 'pier.' + opt.part + (opt.n ? '.' + opt.n : '');
  } else Cls.id = 'pier.' + opt.part + (opt.n ? '.' + opt.n : '');
  if (Array.isArray(Cls.needs)) Cls.needs = Cls.needs.map(idOf);
  for (const k of Object.getOwnPropertyNames(P))
    if (isDraw(k) && typeof Object.getOwnPropertyDescriptor(P, k).value === 'function') P[k] = wrap(k, P[k], G);
  const init = P.init;
  P.init = async function (ctx, ...r) {
    this.__pierEngine = ctx.engine;
    if (before)
      try {
        await before();
      } catch {}
    const out = await init?.call(this, ctxView(ctx), ...r);
    for (const k of Object.keys(this)) if (isDraw(k) && typeof this[k] === 'function') this[k] = wrap(k, this[k], G);
    if (this.ready !== false && !isOff(ctx.engine, G.keys)) globalThis.__pierliquidOn = true;
    try {
      const T = TUNE[opt.part] || {};
      if (
        Array.isArray(this.cfg?.shot) &&
        this.cfg.shot.length === 2 &&
        this.cfg.shot[0] === 10 &&
        this.cfg.shot[1] === 17
      )
        this.cfg.shot = PIER.span.slice();
      merge(this.cfg || this.look, T.cfg);
      merge(this.look, T.look);
      merge(this.sheets?.look, T.sheets);
      await after?.(this, ctx, T);
    } catch (e) {
      console.warn('[pierliquid] tuning skipped', e);
    }
    return out;
  };
  return Cls;
}

export function plumeMuted(x, z, t, big, box) {
  if (!box) return false;
  const s = ((((t + 12) % 24) + 24) % 24) - 12;
  return s > 0.9 - 1.5 && s < 5.3 && x > box[0] && x < box[2] && z > box[1] && z < box[3];
}
