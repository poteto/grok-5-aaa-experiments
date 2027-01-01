import { DURATION, BEATS, TIMELINE } from '../../world/layout.js';

const sm = (x) => ((x = Math.min(1, Math.max(0, x))), x * x * (3 - 2 * x));

export function findSpans(world) {
  const out = [],
    cues = world?.motion?.cues;
  if (Array.isArray(cues))
    for (const c of cues) if (/^(toss|blur)$/i.test(c?.kind) && c.t1 > c.t0) out.push([c.t0, c.t1]);
  const prey = world?.fox?.prey || world?.motion?.prey;
  if (!out.length && prey?.at) {
    let a = null,
      held = false,
      last = null,
      top = 0;
    for (let t = BEATS.impact; t <= DURATION; t += 1 / 30) {
      const q = prey.at(t),
        vis = q?.p && (q.v ?? 1) > 0.3;
      const free =
        vis &&
        held &&
        q.held != null &&
        +q.held < 0.5 &&
        last &&
        Math.hypot(q.p[0] - last[0], q.p[1] - last[1], q.p[2] - last[2]) < 0.5;
      if (vis && +q.held >= 0.5) held = true;
      if (free && a === null) {
        a = t - 0.06;
        top = 0;
      }
      if (free) top = Math.max(top, Math.abs(q.p[1] - last[1]) * 30);
      if (!free && a !== null) {
        if (t - a < 2 && top > 1) out.push([a, t + 0.03]);
        a = null;
      }
      last = vis ? q.p : null;
    }
  }
  const pk = world?.fox?.beats?.moments?.tossPeak ?? TIMELINE.cues.tossPeak;
  if (!out.length && Number.isFinite(pk)) out.push([pk - 0.25, pk + 0.25]);
  return out;
}

export function blurSpans(world) {
  let key = null,
    S = [];
  return (t) => {
    const k = world?.fox?.prey || world?.motion || world?.fox;
    if (k !== key) {
      key = k;
      S = findSpans(world);
    }
    let w = 0;
    for (const [a, b] of S) w = Math.max(w, sm((t - a + 0.15) / 0.15) * sm((b + 0.2 - t) / 0.2));
    return w;
  };
}
