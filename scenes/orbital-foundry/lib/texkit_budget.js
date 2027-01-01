const G = globalThis;
const KEYS = ['detail', 'relief'],
  ALL = ['detail', 'relief', 'user'];
const num = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(+v);
const fit = (k, v) => Math.min(1, Math.max(k === 'relief' ? 0 : -1, +v));

const COST = {
  out: [
    [-1, -0.05],
    [0, 0],
    [1, 0.05],
  ],
  in: [
    [-1, -0.02],
    [0, 0],
    [1, 0.02],
  ],
  relief: [
    [0, 0],
    [0.5, 0.21],
    [1, 0.26],
  ],
};
/*                                                           */
export function controls(d, aniso, o = {}) {
  o.bias = d < 0 ? -d : d > 0 ? -0.5 * d : 0;
  o.aniso = d < 0 ? aniso + (aniso - Math.min(aniso, 2)) * d : aniso;
  o.rate = d < 0 ? 1 + 0.6 * d : 1 + d;
  return o;
}
export const Q_WGSL = `
fn tx_q() -> f32 { return bitcast<f32>(tx_fb[4]); }
fn tx_qRelief() -> f32 { return bitcast<f32>(tx_fb[7]); }
fn tx_qDetail() -> f32 { return bitcast<f32>(tx_fb[8]); }
`;
const parse = (v) =>
  typeof v === 'string' && v.includes('=') ? Object.fromEntries(v.split(',').map((s) => s.split('='))) : v;
function fixedOf() {
  const C = G.__cfg || {};
  let v = C.budget?.q ?? (num(C.budget) ? C.budget : undefined) ?? C.q;
  if (v == null)
    try {
      const u = new URLSearchParams(G.location?.search || '');
      v = u.get('budget') === '0' ? 0 : u.get('q');
    } catch {}
  return parse(v);
}
const pick = (v, k) => {
  const x = v && typeof v === 'object' ? (v[k] ?? v['stream.' + k] ?? v['*']) : v;
  return num(x) ? +x : undefined;
};
const qOf = (h) => (num(h) ? +h : h && num(h.q) ? +h.q : undefined);

const both = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const d = v['*'] ?? v.default ?? Object.values(v)[0];
  return d === undefined ? v : { ...v, '*': d, default: d };
};
/*                             */
export function createQuality({ cfg = {}, reg = {}, inside = false, relief = false, stats } = {}) {
  const fixed = fixedOf(),
    mine = parse(cfg.q),
    over = (reg.quality ||= {});
  let b = null,
    seen,
    dead = false,
    cut = false,
    n = 0,
    K,
    knob,
    own;
  const got = {},
    H = {},
    cur = { detail: 0, relief: 0, user: 0 };
  const readKnob = (v) => {
    K = v && typeof v === 'object' ? v : null;
    knob = String((K ? K.name : v) || 'stream.detail');
    own = KEYS.find((k) => 'stream.' + k === knob);
  };
  readKnob(cfg.qKnob);
  let late = reg.opts?.qKnob;
  const drop = (k) => {
    try {
      H[k]?.remove?.();
    } catch {}
    delete H[k];
    delete got[k];
  };
  const detach = () => {
    for (const k in H) drop(k);
    b = null;
  };
  function add(k, s) {
    const B = b;
    try {
      H[k] = b.add({
        ...s,
        cost: both(s.cost),
        weight: both(s.weight),
        apply(q, f) {
          if (dead || b !== B) return;
          got[k] = +q;
          if (f?.cut) cut = true;
          s.apply?.(q, f);
        },
      });
    } catch (e) {
      console.warn(`stream budget: ${s.name}: ${e?.message || e}`);
    }
  }
  const addUser = () => {
    if (b && K && !own) add('user', { kind: 'shading', weight: 1, min: 0, max: 1, ...K, name: knob });
  };
  function attach() {
    let B = G.__budget;
    if (B?.hosts) B = B.hosts[inside ? 'in' : 'out'] || B;
    if (B !== seen && !dead && cfg.budget !== false) {
      detach();
      seen = B;
      if (typeof B?.add === 'function') {
        b = B;
        const R = reg.reliefKnob;
        add('detail', {
          name: 'stream.detail',
          kind: 'texture',
          cost: COST[inside ? 'in' : 'out'],
          weight: 1,
          min: -1,
          max: 1,
          stats,
          ...cfg.knobs?.detail,
        });
        if (relief)
          add('relief', {
            name: 'stream.relief',
            kind: 'shading',
            weight: 1,
            min: 0,
            max: 1,
            ...R,
            cost: !R?.cost || (inside && R.cost.lock) ? R?.cost?.default || COST.relief : R.cost,
            ...cfg.knobs?.relief,
          });
        addUser();
      }
    }
    const v = reg.opts?.qKnob;
    if (v !== late) {
      late = v;
      drop('user');
      readKnob(v);
      addUser();
    }
  }
  const call = (f, ...a) => {
    try {
      return typeof b[f] === 'function' ? qOf(b[f](...a)) : undefined;
    } catch {}
  };
  const read = (name) => call('qOf', name) ?? call('q', name);
  const live = (k, name = 'stream.' + k) => (k in H ? (qOf(H[k]) ?? (num(got[k]) ? got[k] : read(name))) : undefined);
  const steering = () =>
    !!b && !b.standIn && !b.capture && typeof b.state === 'string' && !/^(fixed|capture|off)$/.test(b.state);
  /*                                                                        */
  function target(t = 0, plan = false, from) {
    attach();
    const S = typeof cfg.qAt === 'function' ? cfg.qAt(t) : undefined,
      o = {},
      F = b ? undefined : fixed;
    let A;
    const at = (name) => {
      if (!plan || !b) return undefined;
      if (typeof b.at === 'function') return call('at', t, name);
      if (A === undefined) {
        A = null;
        try {
          if (from !== undefined) A = b.ahead?.(Math.max(0, t - from))?.perConsumer || null;
        } catch {}
      }
      return qOf(A?.[name]);
    };
    for (const k of KEYS) {
      let v = over[k] ?? pick(S, k) ?? pick(mine, k) ?? pick(F, k);
      if (v === undefined && b) {
        v = (k in H ? (at('stream.' + k) ?? live(k)) : undefined) ?? 0;
        if (plan && k === 'detail' && steering()) v += 0.3;
      }
      o[k] = fit(k, v ?? (k === 'relief' ? 0.5 : 0));
    }
    let u = own ? o[own] : (pick(S, knob) ?? pick(mine, knob) ?? pick(F, knob));
    if (u === undefined && b) u = at(knob) ?? ('user' in H ? live('user', knob) : read(knob));
    if (u === undefined && K) u = num(K.idle) ? +K.idle : 0;
    o.user = fit('user', u ?? o.detail);
    return o;
  }
  attach();
  Object.assign(cur, target(0));
  cut = false;
  const set = (o) => {
    cut = false;
    for (const k of ALL) cur[k] = o[k];
    return cur;
  };
  return {
    cur,
    target,
    set,
    same: (a, c) => a === c || (!!a && !!c && ALL.every((k) => a[k] === c[k])),
    /*                                                                                           */
    ease(o, dt) {
      if (cut) return set(o);
      const f = steering() ? 4 : 1;
      for (const k of ALL) {
        const d = o[k] - cur[k];
        if (!d) continue;
        const m = (d > 0 ? 1 : 2) * (over[k] === undefined ? f : 1) * dt;
        cur[k] = Math.abs(d) <= m ? o[k] : cur[k] + Math.sign(d) * m;
      }
      return cur;
    },
    /*                                                                               */
    left() {
      if (!b || b.standIn) return undefined;
      if (typeof b.at !== 'function' && stats && !(n++ % 60))
        try {
          b.report?.({ pages: stats().pages });
        } catch {}
      const g = b.generating;
      if (g === false) return 0;
      const v = call('spareMs') ?? call('left');
      return v === undefined ? undefined : Math.max(g ? 0.01 : 0, v);
    },
    dispose() {
      detach();
      dead = true;
    },
  };
}
/*                                          */
export function override(reg, o) {
  const over = (reg.quality ||= {});
  if (o === null) for (const k of KEYS) delete over[k];
  else if (num(o)) for (const k of KEYS) over[k] = fit(k, o);
  else if (o)
    for (const k of KEYS) {
      if (num(o[k])) over[k] = fit(k, o[k]);
      else if (k in o && o[k] == null) delete over[k];
    }
  return over;
}
