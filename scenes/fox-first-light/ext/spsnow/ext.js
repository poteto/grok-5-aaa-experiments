import { foldRelief, deadTrans } from './edits.js';

const S = { live: true, K: null, R: {}, key: null, leave: null };
const half = (h) => {
  const e = (h >> 10) & 31,
    m = h & 1023;
  return (h & 0x8000 ? -1 : 1) * (e ? (1 + m / 1024) * 2 ** (e - 15) : (m / 1024) * 2 ** -14);
};
const FAM = new Set(['open', 'fill', 'snow']);

export const ext = {
  name: 'spsnow',
  order: 2890,
  async early(ctx, api) {
    S.leave?.();
    S.leave = null;
    const o = ctx.options?.spsnow,
      cfg = o && typeof o === 'object' ? o : {};
    S.K = Object.assign(api.params, { on: 1, relief: 1, trans: 1 });
    for (const k of ['on', 'relief', 'trans']) {
      const v = ctx.options?.tune?.['spsnow.' + k] ?? cfg[k];
      if (v !== undefined && Number.isFinite(+v)) S.K[k] = +v;
    }
    S.live = true;
    S.key = null;
    S.labels = new Set();
    S.R = { did: [], skip: [] };
    S.ctx = ctx;
    if (o === false || o === 0 || !(S.K.on > 0)) {
      S.R.off = 'switched off at mount';
      return;
    }
    try {
      const [sh, env] = await Promise.all([
        import('../../film/rsnow/shade.js'),
        import('../../modules/volumetric/envmap.js'),
      ]);
      S.keys = sh.KEYS;
      S.P = sh.P;
      S.to16 = (a) => Array.from(env.f32to16(Float32Array.from(a)), half);
    } catch (e) {
      S.keys = null;
      S.R.skip.push('relief: ' + (e?.message || e));
    }
    const q = (globalThis.__spfoldUse ||= []);
    const user = { name: 'spsnow', pre: (code, u) => pre(code, u) };
    if (globalThis.__spfold?.use) S.leave = globalThis.__spfold.use(user);
    else {
      q.push(user);
      S.leave = () => {
        user.__dead = true;
      };
    }
  },
  async create(ctx) {
    ctx.world.spsnow = S.R;
    if (S.R.off) return null;
    const H = globalThis.__spfHooks,
      F = globalThis.__spfold;
    if (!H || !F?.ready) {
      S.R.off = 'no specialized snow shaders';
      return null;
    }
    F.ready.then((ok) => {
      if (!ok || !H.pick) {
        S.R.off = 'no specialized snow shaders';
        return;
      }
      const pick = H.pick,
        st = globalThis.__spsnowBs;
      H.pick = (k, s) => {
        const p = pick(k, s);
        if (!p || !S.R.did.length) return p;
        if (
          !(S.live && S.K.on > 0) ||
          (S.key !== null && st.last !== S.key && !(st.live && st.W?.light?.state?.metering))
        ) {
          if (S.labels?.has(p.label)) return null;
        }
        return p;
      };
      console.log('[spsnow]', JSON.stringify(S.R));
    });
    return null;
  },
  off(v) {
    S.live = !!v;
  },
};

function pre(code, u) {
  if (!FAM.has(u.family)) return code;
  (S.labels ||= new Set()).add('spf.' + u.label);
  const step = (name, f) => {
    try {
      const c = f(code);
      code = c;
      const t = name + ':' + u.family;
      if (!S.R.did.includes(t)) S.R.did.push(t);
    } catch (e) {
      const t = name + ': ' + (e?.message || e);
      if (!S.R.skip.includes(t)) {
        S.R.skip.push(t);
        console.warn('[spsnow] skipped', t);
      }
    }
  };
  const st = globalThis.__spsnowBs;
  if (S.K.relief > 0 && S.keys && st?.tex && code.includes('fn bs_par('))
    step('relief', (c) => {
      const Q = st.api.params,
        v = S.keys.map((k) => (Number.isFinite(+Q[k]) ? +Q[k] : S.P[k]));
      v[0] = Math.max(0, Math.min(3, v[0]));
      const out = foldRelief(c, S.keys, S.to16(v));
      S.key = v.join();
      return out;
    });
  else if (S.K.relief > 0 && !st && !S.R.skip.includes('relief: no state')) S.R.skip.push('relief: no state');
  if (S.K.trans > 0) step('trans', deadTrans);
  return code;
}
