import * as C from './lod-contract.js';

const off = (v) => v === 0 || v === false || v === '0' || v === 'off';

export async function make(host, K, ctx, FFX) {
  const S = host.S || {};
  let raw = S.opts ? S.opts.lodfood : undefined;
  if (off(raw) || !FFX || !FFX.impl || !ctx.split || !ctx.ALT || !ctx.ALT.ok) return null;
  const dev = !!S.opts?.light?.dev;
  const c0 = C.cfg(S, 'food');
  if (!c0.on && !dev) return null;
  let o = raw && typeof raw === 'object' ? { ...raw } : {};
  let food = null,
    hard = null,
    n = 0,
    hooked = false;
  const hcfg = () => {
    let c = C.cfg(S, 'food');
    if (c.gain > 1) c = { ...c, gain: 1 };
    if (!c.on && o.clay) c = { ...c, on: true, pin: 99, gain: 0, debug: false };
    return { tau: c.err, pin: c.pin === 0, debug: !!c.debug, clay: !!o.clay, strength: c.gain, opts: o, c };
  };
  const buildFood = async (tag) => {
    if (off(o.food)) return null;
    const M = await import('./core.js' + tag);
    return M.build(host, K, ctx, FFX, { gain0: dev ? C.cfg(S, 'food').gain : c0.gain, ...o }, tag);
  };
  const buildHard = async (tag) => {
    if (off(o.hard)) return null;
    let M;
    try {
      M = await import('./hard/index.js' + tag);
    } catch (e) {
      if (dev) console.warn('lodfood hard: ' + e);
      return null;
    }
    const { splice } = await import('../kitchen/alt/comp.js');
    const src = splice(ctx.ALT.src.hard, ctx.ALT.cfg, 'hard') || ctx.ALT.src.hard;
    return M.makeHard(host, K, { ...ctx, src }, hcfg());
  };
  const guard = (p, what) =>
    p.catch((e) => {
      console.warn(`lodfood ${what}: ` + ((e && e.stack) || e));
      return null;
    });
  [food, hard] = await Promise.all([guard(buildFood(''), 'food'), guard(buildHard(''), 'hard')]);
  if (!food && !hard && !dev) return null;
  let hardOn = false;
  const select = (e, t, cam, W, H) => {
    hooked = true;
    const c = C.cfg(S, 'food');
    if (food) food.select(t, cam, W, H, c, o.clay);
    hardOn = !!(hard && (c.on || o.clay) && (!FFX.live || FFX.live()));
    if (hardOn) {
      const r = hard.select(e, t, cam, W, H, hcfg());
      if (r === false) hardOn = false;
    }
  };
  const wrap = (I) => {
    if (!I || I.lodWrapped) return;
    I.lodWrapped = true;
    const pre = I.pre,
      draw = I.draw;
    I.pre = function (p, t, cam, L, O) {
      if (!hooked) (select(null, t, cam, ctx.U[20], ctx.U[21]), (hooked = false));
      if (food && food.st.active) food.pre(p);
      else pre.call(I, p, t, cam, L, O);
    };
    I.draw = function (p, t, cam, L, O, g1) {
      if (food && food.st.active) food.draw(p, g1);
      else draw.call(I, p, t, cam, L, O, g1);
    };
  };
  wrap(FFX.impl);
  const report = () => {
    const a = food ? food.report() : { source: 0, drawn: 0, base: 0, mb: 0, ms: 0, loadMs: 0, parts: {} };
    const b = hard && hard.info ? hard.info() || {} : {};
    const out = { parts: { ...a.parts, ...(b.parts || {}) } };
    for (const f of ['source', 'drawn', 'base', 'mb', 'ms', 'loadMs'])
      out[f] = +((+a[f] || 0) + (+b[f] || 0)).toFixed(3);
    out.loadMs = Math.max(+a.loadMs || 0, +b.loadMs || 0);
    if (b.source && !b.parts) out.parts.hard = { source: b.source, drawn: b.drawn };
    return out;
  };
  C.report('food', report);
  const api = {
    ctx,
    host,
    K,
    select,
    report,
    get food() {
      return food;
    },
    get hardImpl() {
      return hard;
    },
    get o() {
      return o;
    },
    hard() {
      return hardOn;
    },
    pre(p) {
      hard.pre(p);
    },
    draw(p, g1) {
      hard.draw(p, g1);
    },
    shadow(p, i) {
      if (hardOn && hard.shadow) hard.shadow(p, i);
    },
    set(v) {
      C.set(S, v, 'food');
      return C.cfg(S, 'food');
    },
    opts(x) {
      o = { ...o, ...x };
      return o;
    },
    async reload(x) {
      o = { ...(raw && typeof raw === 'object' ? raw : {}), ...(x || {}) };
      const tag = '?r=' + Date.now() + '_' + n++;
      wrap(FFX.impl);
      const [f2, h2] = await Promise.all([buildFood(tag), guard(buildHard(tag), 'hard')]);
      if (food) food.dispose();
      if (hard && hard.dispose) hard.dispose();
      food = f2;
      hard = h2;
      return { food: food && food.info, hard: hard && hard.info && hard.info() };
    },
  };
  K.lodfood = api;
  if (dev) globalThis.__lodfood = api;
  return api;
}
