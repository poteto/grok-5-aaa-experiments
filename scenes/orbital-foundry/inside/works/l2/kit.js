import { PLAN, COST } from './plan.js';
import { split } from './lod-mesh.js';
const G = globalThis,
  cfg = () => G.__cfg?.l2 || {},
  KIT = G.__texkit?.streamSurface ? G.__texkit : await import('../../lib/texkit.js').catch(() => null),
  ROOT = new URL('../../lib/', import.meta.url).href,
  sreg = () => G.__streamRegs?.[ROOT] || G.__streamReg,
  sapi = () => sreg()?.api || G.__stream,
  clampQ = (v) => Math.min(1, Math.max(-1, v)),
  num = (v) => typeof v == 'number' && isFinite(v),
  L2 = (G.__l2 ||= { consumers: {}, surfaces: {}, models: [], bay: null, stats: {}, shot: 'work', t: 0 }),
  off = (owner) => !!cfg().off || (owner != null && [].concat(cfg().skip || []).includes(owner));
function fixedQ(name) {
  let c = cfg().q ?? G.__cfg?.q ?? G.__cfg?.budget?.q ?? G.__cfg?.budget;
  typeof c == 'string' && (c = c.includes('=') ? Object.fromEntries(c.split(',').map((s) => s.split('='))) : c);
  const v = c && typeof c == 'object' ? (c[name] ?? c['*']) : c;
  return v != null && v !== '' && typeof v != 'object' && isFinite(+v) ? clampQ(+v) : null;
}
const host = () => {
    const b = G.__budget;
    return b && typeof b.add == 'function' ? b : null;
  },
  hostQ = (b, name) => {
    let v;
    try {
      ((v = name != null ? b.qOf?.(name) : void 0), num(v) || (v = typeof b.q == 'function' ? b.q(name) : b.q));
    } catch {}
    return num(v) ? clampQ(v) : 0;
  },
  clampC = (c, v) => (c ? Math.min(c.max, Math.max(c.min, v)) : v),
  KNOB = 'interior.tex',
  users = new Set(),
  v4 = () => (sapi()?.version ?? 0) >= 4 && !!KIT?.streamConfig,
  knobName = () => {
    const k = sreg()?.opts?.qKnob;
    return (typeof k == 'string' ? k : k?.name) || KNOB;
  };
let dead = !1;
const folded = (name) => !dead && users.has(name) && v4() && !!host() && knobName() === KNOB && !L2.consumers[name]?.h,
  TEX = {
    'in.soft': [0.3, 0.4],
    'in.hard': [0.02, 0.02],
    'in.suittex': [0.03, 0.12],
    'in.paytex': [0.08, 0.02],
    'in.foil': [0.02, 0.03],
  },
  SHOTS = ['work', 'work2'];
function curveAt(c, x, shot) {
  if (typeof c == 'function') return c(x);
  if (
    num(c) ||
    (c && !Array.isArray(c) && (c = c[shot] ?? c['*'] ?? c.default ?? c.work ?? Object.values(c)[0]), num(c))
  )
    return c * x;
  if (!c?.length) return 0;
  const p = [...c].sort((a, b) => a[0] - b[0]);
  if (x <= p[0][0]) return p[0][0] > 0 ? (p[0][1] * x) / p[0][0] : p[0][1];
  for (let i = 1; i < p.length; i++)
    if (x <= p[i][0]) return p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (x - p[i - 1][0])) / (p[i][0] - p[i - 1][0] || 1);
  return p[p.length - 1][1];
}
function knob() {
  if (!v4() || !users.size) return;
  const R = sreg();
  if (R?.opts?.qKnob && !L2.knob) return;
  const cs = [...users].map((n) => L2.consumers[n]).filter((c) => c && !c.h),
    sum = (sh) => [0, 0.5, 1].map((x) => [x, +cs.reduce((s, c) => s + curveAt(c.cost, x, sh), 0).toFixed(3)]),
    cost = cs.length
      ? { work: sum('work'), work2: sum('work2'), default: sum('work2') }
      : [
          [0, 0],
          [1, [...users].some((n) => L2.consumers[n]?.h) ? 0.01 : 0.3],
        ],
    w = cs.length ? cs.reduce((s, c) => s + (num(c.weight) ? c.weight : 1), 0) / cs.length : 1;
  L2.knob = {
    name: KNOB,
    kind: 'shading',
    cost: COST[KNOB] || cost,
    weight: +w.toFixed(2),
    min: 0,
    max: 1,
    idle: PLAN.all ?? 0.7,
  };
  const o = { qKnob: L2.knob };
  !host() &&
    fixedQ(KNOB) == null &&
    (!R?.opts?.qAt || L2.qAt) &&
    (o.qAt = L2.qAt = (t) => (host() ? void 0 : { [KNOB]: PLAN[t >= 9 ? 'work2' : 'work'] ?? PLAN.all ?? 0.7 }));
  try {
    KIT.streamConfig(o);
  } catch {
    console.warn('l2: qKnob refused');
  }
}
function join(c) {
  const b = host();
  if (!b || c.joined === b) return;
  if (((c.joined = b), folded(c.name))) {
    ((c.fold = !0), knob());
    return;
  }
  ((c.min ??= 0), (c.max ??= 1));
  const o = {
    name: c.name,
    kind: c.kind,
    cost: COST[c.name] || c.cost,
    weight: c.weight,
    min: c.min,
    max: c.max,
    apply: (v, f) => set(c, v, f),
  };
  for (const k of ['atCut', 'cut', 'onCut', 'steps', 'stats', 'rate']) c[k] != null && (o[k] = c[k]);
  try {
    ((c.h = b.add(o)), num(c.h?.q) && set(c, c.h.q));
  } catch {
    ((c.joined = null), (c.refused = !0), console.warn('l2: budget refused ' + c.name));
  }
}
function set(c, v, f) {
  ((v = clampC(c, v)), v !== c.q && ((c.q = v), c.apply?.(v, f)));
}
function add(o) {
  const c = (L2.consumers[o.name] = {
      kind: 'texture',
      cost: [
        [0, 0],
        [1, 0.3],
      ],
      weight: 1,
      min: 0,
      max: 1,
      ...o,
      q: NaN,
    }),
    m = TEX[o.name];
  return (
    m &&
      (Array.isArray(c.cost) || num(c.cost)) &&
      ((c.cost = Object.fromEntries(
        SHOTS.map((sh, i) => [
          sh,
          [
            [0, 0],
            [1, m[i]],
          ],
        ]),
      )),
      (c.cost.default = c.cost.work2)),
    join(c),
    isFinite(c.q) || set(c, q(o.name)),
    c
  );
}
function q(name) {
  const c = name && L2.consumers[name],
    b = host(),
    f = fixedQ(name);
  return f != null
    ? clampC(c, f)
    : (c && !c.joined && !c.refused && join(c),
      c?.fold && b
        ? (set(c, hostQ(b, KNOB)), c.q)
        : c && c.joined && (num(c.h?.q) && set(c, c.h.q), isFinite(c.q))
          ? c.q
          : b
            ? clampC(c, hostQ(b, name === 'in.geo' && G.__lod ? 'lod.in' : name))
            : clampC(c, PLAN[L2.shot] ?? PLAN.all ?? 0.7));
}
function tick(f) {
  const id =
    f.shot?.id || f.shotId || (typeof f.shot == 'string' ? f.shot : null) || ((f.t ?? 0) >= 9 ? 'work2' : 'work');
  ((L2.shot = id), (L2.t = f.t ?? 0), (L2.frame = f));
  for (const k in L2.consumers) set(L2.consumers[k], q(k));
}
const fl = (v) => (+v).toFixed(3),
  idOf = (o) => String(o).replace(/^in\./, '').replace(/\W/g, '_'),
  DEF = /fn\s+l2q_(\w+)\s*\(\s*\)\s*->\s*f32\s*\{[^{}]*\}/g,
  atLoad = (name) => fixedQ(name) ?? (host() || L2.consumers[name] ? q(name) : (PLAN.all ?? 0.7));
function qWgsl(owner) {
  const id = idOf(owner),
    c = L2.consumers['in.' + id];
  return (
    users.add('in.' + id),
    c?.h && typeof c.h.remove == 'function' && v4() && (c.h.remove(), (c.h = null), (c.fold = !0)),
    knob(),
    `
fn l2q_${id}() -> f32 { return ${fl(atLoad('in.' + id))}; }
`
  );
}
let hooked = null;
function hookBackend(R) {
  if (hooked === R) return !0;
  const def = (B) => {
      if (!B || typeof B.wgsl != 'string' || B.wgsl.includes('fn l2q_live')) return;
      const live = /fn\s+tx_q\s*\(/.test(B.wgsl);
      if (((L2.stats.qLive = live ? 'tx_q' : 'const'), !live)) {
        dead = !0;
        for (const c of Object.values(L2.consumers)) c.fold && ((c.fold = !1), (c.joined = null), join(c));
      }
      B.wgsl += `
fn l2q_live() -> f32 { return ${live ? 'tx_q()' : fl(atLoad(KNOB))}; }
`;
    },
    d = Object.getOwnPropertyDescriptor(R, 'live');
  if (d && !d.configurable) return !1;
  let cur = R.live;
  return (
    def(cur),
    Object.defineProperty(R, 'live', {
      configurable: !0,
      enumerable: !0,
      get: () => cur,
      set: (B) => {
        ((cur = B), def(B));
      },
    }),
    (hooked = R),
    !0
  );
}
function qFix(code) {
  if (!code.includes('l2q_')) return code;
  const own = new Map();
  let body = code.replace(DEF, (m, id) => (own.has(id) || own.set(id, m), ''));
  for (const m of body.matchAll(/\bl2q_(\w+)\s*\(/g)) own.has(m[1]) || (own.set(m[1], null), users.add('in.' + m[1]));
  knob();
  const R = sreg(),
    b = host();
  let head = '',
    live = null;
  const perOwner = [...own.keys()].some((id) => fixedQ('in.' + id) !== fixedQ(KNOB));
  (v4() &&
    R?.list?.size &&
    !R.opts?.off &&
    !G.__cfg?.stream?.off &&
    !perOwner &&
    cfg().q == null &&
    hookBackend(R) &&
    (live = 'l2q_live()'),
    live || (L2.stats.qLive = 'const'));
  for (const [id, m] of own) {
    const name = 'in.' + id,
      c = L2.consumers[name];
    live
      ? (head += `fn l2q_${id}() -> f32 { return ${c ? `clamp(${live}, ${fl(c.min)}, ${fl(c.max)})` : live}; }
`)
      : (head +=
          (users.has(name) || !m ? `fn l2q_${id}() -> f32 { return ${fl(atLoad(name))}; }` : m) +
          `
`);
  }
  return head + body;
}
((G.__l2qFix = qFix),
  (G.__l2qWrap = (me) => {
    const d = me && Object.getOwnPropertyDescriptor(me, 'wgsl');
    if (!d?.get || d.get.l2q) return;
    const get = function () {
      return qFix(d.get.call(this));
    };
    ((get.l2q = !0), Object.defineProperty(me, 'wgsl', { ...d, get }));
  }));
for (let m = G.__forgeSurf, i = 0; m && i < 8; m = m.prev, i++) m.crewMine && G.__l2qWrap(m);
function stream(name, spec) {
  if (!KIT?.streamSurface || off(String(name).split('.')[0])) return null;
  const sym = KIT.streamSurface(name, {
    texel: 14e-5,
    resident: !1,
    ...(/^(soft|hard)\./.test(name) && spec?.rect && spec.far == null ? { far: 1 } : {}),
    ...spec,
  });
  return ((L2.surfaces[name] = sym), sym);
}
const streamOn = () => !!KIT?.streamSurface,
  forced = () => cfg().level;
function usable(list) {
  if (cfg().top) return list.length;
  let n = 0;
  for (; n < list.length && !list[n].top && !(n > 0 && list[n].error < 0.0017);) n++;
  return n;
}
const trisOf = (m) => {
    if (!m || typeof m != 'object') return 0;
    if (Array.isArray(m)) return m.reduce((s, x) => s + trisOf(x), 0);
    const I = (m.mesh?.positions ? m.mesh : m).indices;
    return I
      ? I.length / 3
      : Object.values(m.models || {}).reduce((s, x) => s + trisOf(x), 0) +
          trisOf(m.meshes) +
          (m.models ? 0 : trisOf(m.model));
  },
  attached = new WeakMap(),
  isSrc = (f) => !!f && typeof f == 'object' && !Array.isArray(f) && !!(f.displace || f.chunks || f.refine || f.lazy);
function levels(name, coarse, fine, o = {}) {
  const src = isSrc(fine) || (Array.isArray(fine) && fine.length && fine.every(isSrc)) ? fine : null,
    list = src ? [] : [].concat(fine || []).map((f2) => (typeof f2 == 'function' ? { build: f2 } : f2)),
    rec = { ...o, name, coarse, levels: list };
  (src && (rec.dense = src),
    rec.dense &&
      o.error != null &&
      !Array.isArray(rec.dense) &&
      rec.dense.reach == null &&
      rec.dense.farError == null &&
      (rec.dense = { ...rec.dense, reach: +[].concat(o.error)[0] }),
    L2.models.push(G.__lod ? { name, owner: o.owner } : rec));
  const direct = rec.dense || rec.displace || rec.chunks || rec.build || rec.refine;
  if ((!list.length && !direct) || off(o.owner)) return coarse;
  if (G.__lod || L2.modelHook) {
    const sys = G.__lod ? G.__lod.model : L2.modelHook;
    try {
      if (!G.__lod || !sys || !coarse || typeof coarse != 'object') return sys?.(rec) || coarse;
      const had = attached.get(coarse);
      if (had?.has(name)) return coarse;
      (had || attached.set(coarse, new Set()).get(coarse)).add(name);
      const { split: sp, ...R } = rec;
      return (
        sp &&
          list.length &&
          ((R.dense = split(coarse, list, typeof sp == 'object' ? sp : { cell: sp === !0 ? 0.5 : sp })),
          (R.levels = [])),
        sys(R) || coarse
      );
    } catch (e) {
      return (console.error('l2: lod failed for ' + name, e), coarse);
    }
  }
  if (!list.length) return coarse;
  const f = forced(),
    v = fixedQ(o.consumer || 'in.geo') ?? PLAN[o.shot] ?? PLAN.all ?? 0.7,
    N = usable(list);
  let k =
    f === 'max'
      ? N
      : typeof f == 'number'
        ? Math.min(f, N)
        : Math.min(N, o.pick ?? Math.ceil(Math.max(0, v) * N - 0.25));
  if (k <= 0) return coarse;
  try {
    let r = list[k - 1].build();
    for (; k > 1 && !cfg().top && trisOf(r) > (cfg().maxTris || 4e5);) r = list[--k - 1].build();
    return ((rec.chosen = k), r ?? coarse);
  } catch (e) {
    return (console.error(`l2: ${name} level ${k} failed: ${e?.stack || e}`), coarse);
  }
}
{
  const LC = COST['lod.in'];
  if (LC) {
    const LR = G[Symbol.for('of.lodin')];
    if (LR?.cfg) LR.cfg.cost ||= LC;
    else {
      const T = (G.__cfg ||= {});
      (T.lod == null || typeof T.lod == 'object') && (T.lod = { cost: LC, ...T.lod });
    }
  }
}
export { L2, add, forced, levels, off, q, qFix, qWgsl, stream, streamOn, tick, usable };
