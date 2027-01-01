import { smooth } from '../../physics/util.js';

const ALIAS = {
  stalk: ['stalk', 'approach', 'walk'],
  listen: ['listen', 'stop', 'freeze'],
  gather: ['gather', 'crouch'],
  flight: ['pounce', 'flight', 'leap', 'jump'],
  impact: ['impact', 'land', 'landing'],
  dig: ['struggle', 'dig'],
  emerge: ['emerge', 'reveal', 'haul'],
  shake: ['shake', 'headShake'],
  calm: ['rest', 'handle', 'scan'],
  exit: ['exit', 'leave', 'trot'],
};
const BY_ROLE = { stalk: ['travel'], listen: ['tension'], flight: ['action'], calm: ['calm'], exit: ['closing'] };

export function makeWindows(timeline, perf = {}) {
  const duration = timeline.duration,
    B = timeline.beats || {};
  const m = perf.beats,
    own = m && (Array.isArray(m) ? m : m.beats || m.list);
  const list = (Array.isArray(own) && own.length ? own : timeline.list || []).slice();
  const cues = { ...(timeline.cues || {}), ...((m && !Array.isArray(m) && (m.moments || m.cues)) || {}) };
  const spans = Array.isArray(perf.cues)
    ? perf.cues.filter((c) => c && Number.isFinite(c.t0) && Number.isFinite(c.t1))
    : [];
  const byId = (names) => {
    for (const n of names) {
      const b = list.find((q) => q.id === n);
      if (b) return b;
    }
    return null;
  };
  const byCue = (names) => spans.find((c) => names.includes(c.kind)) || null;
  const num = (...names) => {
    for (const n of names) if (Number.isFinite(cues[n])) return cues[n];
    return undefined;
  };
  const find = (k) =>
    byId(ALIAS[k]) ||
    byCue(ALIAS[k]) ||
    (BY_ROLE[k] &&
      list.find((q) =>
        k === 'exit' ? q.role === 'closing' && q === list[list.length - 1] : BY_ROLE[k].includes(q.role),
      )) ||
    null;
  const stalk = find('stalk'),
    listen = find('listen'),
    gather = find('gather'),
    flight = find('flight');
  const imp = find('impact'),
    dig = find('dig'),
    emerge = find('emerge'),
    calm = find('calm'),
    exit = find('exit');
  const shake = byCue(ALIAS.shake) || byId(ALIAS.shake);
  const ev = (perf.contactEvents || []).find((e) => e.kind === 'impact');
  const impact = perf.impact?.t ?? ev?.t0 ?? num('impact', 'land') ?? imp?.t0 ?? flight?.t1 ?? null;
  const action = impact !== null;
  const launch =
    num('liftOff', 'takeoff', 'launch') ?? byCue(['air'])?.t0 ?? byId(['flight'])?.t0 ?? (action ? B.launch : null);
  const push =
    flight && flight !== byId(['flight']) ? flight.t0 : action ? Math.min(B.crouchEnd ?? launch, launch) : null;
  const body = (perf.contactEvents || [])
    .filter((e) => e.kind === 'body' || e.kind === 'nose' || e.kind === 'impact')
    .reduce((a, e) => Math.max(a, e.t1), -Infinity);
  const clear = action
    ? Math.max(
        num('headClear', 'reveal') ??
          byCue(['buried'])?.t1 ??
          byId(['reveal'])?.t0 ??
          Math.max(B.emerge ?? impact, imp?.t1 ?? 0, dig?.t1 ?? 0),
        impact,
      )
    : null;
  const out = action ? Math.max(clear, emerge?.t1 ?? 0) : null;
  const leave = num('firstStepAway', 'leave') ?? exit?.t0 ?? (action ? B.restEnd : undefined) ?? duration;
  const stop = num('stop') ?? stalk?.t1 ?? listen?.t0 ?? push ?? duration;
  const keep = Array.isArray(perf.keep)
    ? perf.keep.map((k) => ({ fade: 0.3, ...k }))
    : action
      ? [{ t0: Math.min(push ?? impact, impact) - 0.2, t1: Math.max(out, leave), fade: 0.4 }]
      : list.filter((b) => b.role === 'action').map((b) => ({ t0: b.t0, t1: b.t1, fade: 0.4 }));
  const band = (t, a, b, r = 0.3) => smooth(a - r, a + r, t) * (1 - smooth(b - r, b + r, t));
  const shakeOn = (t, r = 0.15) => (shake ? band(t, shake.t0 + r, Math.max(shake.t0 + r, shake.t1 - r), r) : 0);
  return {
    duration,
    list,
    keep,
    action,
    impact,
    launch,
    push,
    clear,
    out,
    leave,
    stop,
    shake: shake ? { t0: shake.t0, t1: shake.t1 } : null,
    travel: [
      [stalk ? stalk.t0 : (list[0]?.t0 ?? 0), Math.min(stop, leave)],
      [leave, duration],
    ].filter(([a, b]) => b - a > 0.5),
    held: (t) => keep.some((k) => t > k.t0 && t < k.t1),
    free: (t) =>
      keep.reduce((f, k) => {
        const d = Math.max(k.t0 - t, t - k.t1, 0);
        return Math.min(f, d <= 0 ? 0 : k.fade > 0 ? smooth(0, k.fade, d) : 1);
      }, 1),
    authority: (t) =>
      action ? 1 - smooth(impact - 0.05, impact + 0.02, t) * (1 - smooth(clear - 0.55, clear - 0.25, t)) : 1,
    buried: (t) => action && t > impact - 0.05 && t < clear - 0.3,
    inside: (t) => (action ? smooth(impact - 0.1, impact, t) * (1 - smooth(impact + 0.85, impact + 1.25, t)) : 0),
    supports: (t) => action && t > impact - 0.05 && t < Math.max(clear, Math.min(body, out)),
    relax: (t) =>
      Math.max(
        stalk || !list.length ? 1 - smooth(stop - 0.2, stop + 0.6, t) : 0,
        action
          ? 0.8 *
              (shake ? smooth(shake.t1 + 0.4, shake.t1 + 1.2, t) : smooth(out + 0.4, out + 1.2, t)) *
              (1 - smooth(leave - 0.1, leave + 0.4, t))
          : calm
            ? 0.8 * band(t, calm.t0, calm.t1)
            : 0,
      ),
    stiff: (t) => {
      if (!action) return shakeOn(t);
      const end = shake ? shake.t1 : out;
      return smooth(push - 0.3, push + 0.05, t) * (1 - smooth(end, end + 0.6, t));
    },
    work: (t) => (action ? smooth(impact + 0.75, impact + 1.15, t) * (1 - smooth(clear, clear + 0.3, t)) : 0),
    brisk: (t) => (exit || leave < duration ? smooth(leave + 0.2, leave + 0.8, t) : 0),
    release: (t) => {
      if (!action) return 0.5 + 6 * shakeOn(t);
      const from = push ?? impact,
        until = shake ? shake.t0 : out;
      return (t > from + 0.5 && t < until ? 0.12 : 0.5) + 6 * shakeOn(t);
    },
  };
}
