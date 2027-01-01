import * as perch from './perch.js';
import * as drop from './drop.js';
const ALL = { perch, drop };
const r3 = (v) => Math.round(v * 1000) / 1000;
const len = (n, d) => Math.min(5, Math.max(2.5, ALL[n].LEN ?? d));

const EDIT = [
  ['clearing', 6],
  ['perch', len('perch', 3.6), 1, 0],
  ['doorway', 5.8],
  ['corridor', 5.6],
  ['drop', len('drop', 3.4), 1, 0.6],
];
const WAS = [
  [0, 6],
  [6, 9.6],
  [9.6, 15.4],
  [15.4, 21],
  [21, 24.4],
];

export const CUT = {};
{
  let t = 0;
  for (const [n, d] of EDIT) {
    CUT[n] = [t, r3(t + d)];
    t = r3(t + d);
  }
}
export const END = CUT[EDIT.at(-1)[0]][1];

export function retime(t) {
  if (END === 24.4 && CUT.perch[1] === 9.6 && CUT.drop[0] === 21) return t;
  for (let i = 0; i < WAS.length; i++) {
    const [a, b] = WAS[i],
      [c, d] = CUT[EDIT[i][0]];
    if (t < b || i === WAS.length - 1)
      return r3(Math.abs(b - a - (d - c)) < 1e-6 ? c + (t - a) : c + ((t - a) / (b - a)) * (d - c));
  }
  return t;
}
const PLAN = EDIT.map(([n, , s, q], i) => (s ? { n, i, t0: CUT[n][0], t1: CUT[n][1], q } : null)).filter(Boolean);
function move(S, p) {
  const H = (S.SITES || [])[0],
    sp = H?.show?.span || [-1.5, 1.5],
    L = p.t1 - p.t0;
  const lead =
    p.lead ??
    S.LEAD ??
    Math.min(Math.max(0, S.T1 - S.T0 - L), Math.max(0, H.event + (sp[0] + sp[1]) / 2 - L / 2 - S.T0));
  const dt = p.t0 - S.T0 - lead,
    sh = (o, ks) => {
      const n = { ...o };
      for (const k of ks) if (typeof n[k] === 'number') n[k] = r3(n[k] + dt);
      return n;
    };
  const cut = (o) => ({
    ...o,
    ...(o.hidden ? {} : { start: o.start ?? o.t0, duration: o.duration ?? r3(o.t1 - o.t0) }),
    t0: p.t0,
    t1: p.t1,
  });
  return {
    ...S,
    n: p.n,
    T0: p.t0,
    T1: p.t1,
    quiet: p.q,
    SITES: (S.SITES || []).map((o) => ({ ...cut(sh(o, ['t0', 't1', 'event', 'start', 'leaveAt'])), shot: p.i })),
    SIGHTLINES: (S.SIGHTLINES || []).map((o) => ({ ...o, shot: p.i })),
    VISITS: (S.VISITS || []).map((o) => ({
      ...sh(o, ['landAt', 'leaveAt']),
      ...(Array.isArray(o.flutters)
        ? { flutters: o.flutters.map(([a, b, ...r]) => [r3(a + dt), r3(b + dt), ...r]) }
        : {}),
    })),
    SHELTERS: S.SHELTERS || [],
    SHOT: { ...S.SHOT, t0: p.t0, t1: p.t1, staged: p.n, ...(S.TRIM ? { trim: S.TRIM } : {}) },
  };
}
export const STAGES = PLAN.map((p) => move(ALL[p.n], p));
export const gather = (k, n) => STAGES.filter((s) => !n || s.n === n).flatMap((s) => s[k] || []);
export const stageShot = (n) => STAGES.find((s) => s.n === n)?.SHOT;
