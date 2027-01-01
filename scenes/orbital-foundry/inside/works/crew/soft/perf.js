import { L } from '../layout.js';
let MOD = null;
const load = async (p) => {
  try {
    const m = await import(p);
    return m && m.perform && !m.PLACEHOLDER ? m : null;
  } catch {
    return null;
  }
};
export async function loadMotion() {
  if (MOD !== null) return MOD || null;
  MOD = (await load('../motion/index.js')) || (await load('../fb-motion.js')) || false;
  return MOD || null;
}
const near = (a, b) => {
  if (!a || !b) return false;
  const p = (r) => r.sat?.pos || r.a?.pos || r.b?.pos;
  const x = p(a),
    y = p(b);
  if (!x || !y) return !x && !y;
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 1e-4;
};
/* 
                                                                                              
 */
export async function take(o = {}) {
  const shot = o.shot || 'work',
    dur = o.duration || L.shots?.[shot] || 5,
    energy = o.energy ?? 1;
  let own = o.perform;
  if (own && own.length >= 2 && !o.ctx) {
    const f = own;
    own = (t) => f(shot, t, { energy });
  }
  const mod = o.motion || (await loadMotion());
  const safe = (f, t) => {
    try {
      return f(t) || {};
    } catch {
      return {};
    }
  };
  let full = null;
  if (mod) {
    const g = (s, t) => safe((u) => mod.perform(s, u, { energy }), t);
    if (!own || (near(safe(own, 1), g(shot, 1)) && near(safe(own, 3.3), g(shot, 3.3)))) full = g;
  }
  own ||= full ? (t) => full(shot, t) : () => ({});
  const w = L.shots?.work || 5,
    w2 = L.shots?.work2 || 5;
  if (full && (shot === 'work' || shot === 'work2')) {
    const off = shot === 'work2' ? w : 0;
    return {
      at: (T) => (T < w ? full('work', Math.max(0, T)) : full('work2', Math.min(w2, T - w))),
      t0: 0,
      t1: w + w2,
      off,
      key: `take|${energy}`,
      mod,
      events: mod.EVENTS || [],
    };
  }
  return {
    at: (T) => safe(own, Math.min(dur, Math.max(0, T))),
    t0: 0,
    t1: dur,
    off: 0,
    key: full ? `${shot}|${energy}` : null,
    mod: full ? mod : null,
    events: [],
  };
}
