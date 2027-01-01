import { clear } from './clear.js';
import { OPENINGS, SUN_DIR, SUN_V, openD } from '../../../plan/light.js';
import { inside } from '../../../plan/ground.js';
import { eventSites, perchMoved } from '../../../heir/extra/sun.js';

let OPEN = null;
function openings() {
  if (OPEN) return OPEN;
  OPEN = OPENINGS;
  const s = eventSites().find((q) => q.id === 'perch'),
    o = OPENINGS.find((q) => q.site === 'perch');
  if (s && o && perchMoved(s.center) && (!o.clear || openD(o, ...s.center, 0) + o.m > o.clear[1] - 0.3)) {
    const c = s.center,
      r = 0.4,
      hl = Math.hypot(SUN_DIR[0], SUN_DIR[2]);
    OPEN = [
      ...OPENINGS,
      {
        ...o,
        id: 'perch-lane',
        at: c,
        w: r,
        h: r,
        m: r,
        c: 1,
        s: 0,
        clear: [0.8, r],
        u0: (-c[0] * SUN_DIR[2] + c[2] * SUN_DIR[0]) / hl,
        v0: c[0] * SUN_V[0] + c[1] * SUN_V[1] + c[2] * SUN_V[2],
        t0: c[0] * SUN_DIR[0] + c[1] * SUN_DIR[1] + c[2] * SUN_DIR[2],
      },
    ];
  }
  return OPEN;
}

const up = (o, t, v = 0) => o.at.map((x, i) => x + SUN_DIR[i] * t + SUN_V[i] * v);
export function wells() {
  return openings()
    .filter((o) => o.clear)
    .flatMap((o) => {
      let t1 = o.clear[0];
      while (t1 < 14 && inside(...up(o, t1), 0)) t1 += 0.25;
      const offs = o.h > o.w * 2.5 ? [-0.55 * o.h, 0, 0.55 * o.h] : [0];
      return offs.map((v) => ({
        a: up(o, o.clear[0], v),
        b: up(o, Math.max(t1, o.clear[0] + 0.5), v),
        radius: o.clear[1],
        radius1: o.clear[1] * 1.15,
      }));
    });
}
const on = (e) => e.options.tune?.veil !== 0 && !e.genOpts?.draft;
function cut(parts, engine, tag) {
  if (!on(engine)) return parts;
  const t0 = performance.now(),
    rep = {},
    own = (p) => p.gen === 'veil' || p.gen === 'hrCanopy' || /^hrExtra/.test(p.name || ''),
    mine = parts.filter(own),
    rest = parts.filter((p) => !own(p));
  const out = clear(rest, wells(), { report: rep });
  engine.loadLog?.push(`veil.${tag}: ${Math.round(performance.now() - t0)} ms ${JSON.stringify(rep)}`);
  return [...out, ...mine];
}
export const early = {
  prepare: (parts, { engine }) => {
    if (on(engine) && (parts.some((p) => p.records?.hrCovers) || (engine.canopyRecs || []).some((r) => r?.hrCovers)))
      engine.hrCovers = true;
    return cut(parts, engine, 'early');
  },
};
export const late = {
  prepare(parts, { engine }) {
    if (!on(engine)) return parts;
    const W = openings().filter((o) => o.clear);
    for (const rec of engine.canopyRecs || []) {
      if (rec.veil || rec.hrExtra || rec.hrCanopy) continue;
      const B = rec.sprays;
      for (let b = 0; b < B.length; b += 16) {
        const x = (B[b] + B[b + 4]) / 2,
          y = (B[b + 1] + B[b + 5]) / 2,
          z = (B[b + 2] + B[b + 6]) / 2,
          t = x * SUN_DIR[0] + y * SUN_DIR[1] + z * SUN_DIR[2];
        for (const o of W)
          if (t - o.t0 > o.clear[0] && openD(o, x, y, z, 0) < Math.min(0, o.clear[1] - o.m)) {
            B[b + 9] = 0;
            break;
          }
      }
    }
    return parts;
  },
};
