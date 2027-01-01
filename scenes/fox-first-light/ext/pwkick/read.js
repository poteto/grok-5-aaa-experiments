export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export function rng(seed) {
  let a = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0 || 7;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (lo, hi) => lo + (hi - lo) * f();
  f.g = (s = 1) => clamp(Math.sqrt(-2 * Math.log(f() + 1e-9)) * Math.cos(6.2832 * f()), -2.5, 2.5) * s;
  return f;
}
export const quant = (A, q) => {
  if (!A.length) return 0;
  const s = Float64Array.from(A).sort();
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

export const ease = (v, m, over = 0.4) => (v <= m ? v : m + over * m * Math.tanh((v - m) / (over * m)));

const GK = ['t', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'r', 'life'],
  CK = ['t', 'x', 'z', 'r'];
function rows(L, keys, need) {
  if (!L || !L.length) return [];
  const n = keys.length,
    out = [];
  const push = (a) => {
    for (let i = 0; i < need; i++) if (!Number.isFinite(a[i])) return;
    for (let i = need; i < n; i++) if (!Number.isFinite(a[i])) a[i] = 0;
    out.push(a);
  };
  if (typeof L[0] === 'number') {
    for (let o = 0; o + n <= L.length; o += n) push(Array.from({ length: n }, (_, i) => +L[o + i]));
    return out;
  }
  for (const e of L) {
    if (!e) continue;
    if (typeof e.length === 'number') push(keys.map((_, i) => (e[i] === undefined || e[i] === null ? NaN : +e[i])));
    else {
      const p = e.p || e.pos,
        v = e.v || e.vel,
        g = { ...e };
      if (p) {
        g.x = p[0];
        if (n === 9) {
          g.y = p[1];
          g.z = p[2];
        } else g.z = p[p.length - 1];
      }
      if (v) {
        g.vx = v[0];
        g.vy = v[1];
        g.vz = v[2];
      }
      g.r ??= g.radius;
      g.life ??= g.t1 !== undefined ? g.t1 - g.t : undefined;
      push(keys.map((k) => (g[k] === undefined || g[k] === null ? NaN : +g[k])));
    }
  }
  return out;
}
export const readGrains = (L) => rows(L, GK, 7);
export const readCrumbs = (L) => rows(L, CK, 3);

export function cover(sim, PW, O = {}) {
  const hdr = sim.hdr || {};
  const span = Array.isArray(hdr.span)
    ? (typeof hdr.span[0] === 'number' ? [hdr.span] : hdr.span).filter((s) => s && s.length >= 2)
    : [];
  const full = sim.full ?? (!!hdr.full || !span.length);
  const inSpan =
    typeof sim.inSpan === 'function' ? (t) => !!sim.inSpan(t) : (t) => full || span.some((s) => t >= s[0] && t <= s[1]);
  const hold = [Math.min(PW.push - 0.1, PW.impact - 0.8) - (O.holdPre || 0), PW.shake[1] + 0.3 + (O.holdPost || 0)];
  const held = (t) => t > hold[0] && t < hold[1];
  const pre = O.pre ?? 0.05,
    post = O.post ?? 0.35;
  const near = (t) => full || span.some((s) => t >= s[0] - pre && t <= s[1] + post) || (!span.length && inSpan(t));
  const secs = full ? hold[0] - 0.4 + (17.6 - hold[1]) : span.reduce((a, s) => a + Math.max(0, s[1] - s[0]), 0);
  return { full, span, inSpan, near, held, hold, secs };
}
