//
import { Build, D2R, strHash, mix } from './kit.js';
import { bead, strip, KINDS } from './weld.js';
import { hullOf, weldLayout, hullRun } from './layout.js';
import * as FT from './features.js';

export const LEVELS = [
  [0, 1],
  [1, 0.5],
  [2, 0.28],
];
const CHUNK = 0.5;
/*                                                                                                          */
export const SWITCH = [0.0014, 0.003, 0.0065];

/*                                                              */
export function featureLayout(env, given) {
  if (given?.features) return { from: 'd.layout.features', list: given };
  const m = env.mods?.features || {};
  if (typeof m.placements === 'function' && !m.legacy) {
    try {
      const L =
        globalThis.__skinFeatures?.layout ||
        (typeof m.handOver === 'function' && typeof m.layout === 'function' ? m.layout(env) : null) ||
        m.placements(env, {
          ...(m.defaults || {}),
          ...(env.all?.features || {}),
          ...(globalThis.__cfg?.features || {}),
        });
      if (L?.features) return { from: 'features.placements', list: L };
    } catch (e) {
      console.warn('dense-steel: features.placements', e);
    }
  }
  return { from: 'none', list: null };
}

export function plan(env, cfg = {}) {
  const H = hullOf(env),
    strength = cfg.strength ?? 1;
  const site = { x0: 2, x1: 21, th0: 20, th1: 100, ...(cfg.site || {}) };
  const full360 = site.th1 - site.th0 >= 359,
    a0 = full360 ? -1e3 : H.arcOf(site.th0),
    a1 = full360 ? 1e3 : a0 + (site.th1 - site.th0) * D2R * H.R;
  const only = cfg.only ? new RegExp(cfg.only) : null;
  const want = (id) => !only || only.test(id);
  //
  const FL = featureLayout(env, cfg.layout);
  const feats = [],
    covers = FT.foreign(H, FL.list, cfg);
  for (const f of FT.collect(H, FL.list, cfg)) {
    if (f.covers) covers.push(f.covers);
    if (cfg.features === false || (!want(f.id) && !want(f.kind))) continue;
    const th = Math.atan2(f.c[2], f.c[1]) / D2R;
    if (cfg.keep) {
      if (!cfg.keep(f)) continue;
    } else if (
      !only &&
      (f.c[0] < site.x0 - 1 - f.r * 0.5 || f.c[0] > site.x1 + 1 + f.r * 0.5 || th < site.th0 - 5 || th > site.th1 + 5)
    )
      continue;
    feats.push(f);
  }
  //
  const WL = cfg.welds === false ? { from: 'off', list: [] } : weldLayout(env, H, cfg.paths),
    runs = [];
  const shape = cfg.crown ? { crown: cfg.crown } : {};
  const blocked = (x, a) => {
    if (Math.abs(a) > H.steelHalf(x) + (cfg.under ?? 0.25)) return true;
    const th = H.thOf(a);
    for (const o of H.openings) if (H.openDist(o, x, th) < (cfg.clear?.[o.id] ?? 0.1)) return true;
    for (const o of H.windows) if (Math.abs(o.x - x) < 1 && H.openDist(o, x, th) < (o.frame || 0.1) + 0.02) return true;
    for (const c of covers) if (c(x, th)) return true;
    for (const f of H.fittings) {
      if (f.kind === 'raceway') {
        if (x > f.x0 && x < f.x1 && Math.abs(a - H.arcOf(f.th)) < f.w * 0.45) return true;
        continue;
      }
      if (f.x === undefined || f.kind === 'door') continue;
      if (Math.abs(x - f.x) < (f.len || 0.5) / 2 && Math.abs(a - H.arcOf(f.th)) < (f.w || 0.5) / 2) return true;
    }
    for (const F of H.flaps)
      if (F.xa !== undefined && x > F.xa - (F.aft || 0) && x < F.xb + (F.fore || 0)) {
        const d = ((H.arcOf(F.th) - a) * Math.sign(F.th || 1) * H.radius(x)) / H.R;
        if (d < (F.lee || 0.4) - 0.05 && d > -1) return true;
      }
    return false;
  };
  if (cfg.welds !== false) {
    const all = WL.list.map((w) => ({
      ...w,
      ...shape,
      ...(cfg.crown ? { crown: cfg.crown * (KINDS[w.kind]?.h ?? 1) } : {}),
    }));
    const around = all.filter((w) => w.around);
    for (const w of all) {
      if (!want(w.id) && !want('weld') && !want(w.kind)) continue;
      let A = [...w.a],
        B = [...w.b];
      //
      const clipAx = (k, lo, hi) => {
        const d = B[k] - A[k];
        if (Math.abs(d) < 1e-9) return A[k] >= lo && A[k] <= hi;
        let t0 = (lo - A[k]) / d,
          t1 = (hi - A[k]) / d;
        if (t0 > t1) [t0, t1] = [t1, t0];
        t0 = Math.max(0, t0);
        t1 = Math.min(1, t1);
        if (t1 <= t0) return false;
        const P = (t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
        [A, B] = [P(t0), P(t1)];
        return true;
      };
      if (!clipAx(0, site.x0, site.x1) || !clipAx(1, a0, a1)) continue;
      const full = hullRun(H, w);
      //
      const sub = hullRun(H, { ...w, a: A, b: B });
      const off = Math.hypot(A[0] - w.a[0], A[1] - w.a[1]) < 1e-9 ? 0 : hullRun(H, { ...w, b: A }).len;
      const run = {
        ...full,
        s0: off,
        s1: off + sub.len,
        B: bead({ ...full, restarts: cfg.restarts?.[w.id] }, strength),
      };
      //
      if (!w.around) {
        const ends = [w.a, w.b].map((p) =>
          around.find(
            (r) =>
              Math.abs(r.a[0] - p[0]) < 0.01 &&
              p[1] > Math.min(r.a[1], r.b[1]) - 0.01 &&
              p[1] < Math.max(r.a[1], r.b[1]) + 0.01,
          ),
        );
        run.ends = ends;
        const twin = around.find((r) => r.twin && r.a[0] > w.a[0] && r.a[0] - w.a[0] < 0.2);
        if (twin) run.s0 = Math.max(run.s0, twin.a[0] - w.a[0]);
        const st0 = twin ? twin.a[0] - w.a[0] : 0;
        if (ends[0] || twin) {
          run.s0 = Math.max(run.s0, st0 + 0.002);
          run.f0 = st0 + 0.036;
        }
        if (ends[1]) {
          run.s1 = Math.min(run.s1, full.len - 0.002);
          run.f1 = full.len - 0.036;
        }
        run.under = true;
      } else {
        const nb = around.filter((r) => r !== w && Math.abs(r.a[0] - w.a[0]) < 0.1);
        //
        for (const r of nb) {
          const d = (r.a[0] - w.a[0]) * (w.b[1] > w.a[1] ? 1 : -1);
          run.flank ||= [-run.B.reach, run.B.reach];
          if (d > 0) run.flank[1] = Math.min(run.flank[1], d / 2);
          else run.flank[0] = Math.max(run.flank[0], d / 2);
        }
      }
      runs.push(run);
    }
    //
    for (const r of runs)
      if (r.around) {
        const X = runs.filter(
          (q) =>
            q.under &&
            (Math.abs(q.a[0] - r.a[0]) < 0.01 ||
              Math.abs(q.b[0] - r.a[0]) < 0.01 ||
              (q.a[0] < r.a[0] && q.b[0] > r.a[0])),
        );
        if (!X.length) continue;
        const k = H.radius(r.a[0]) / H.R,
          sg = r.b[1] > r.a[1] ? 1 : -1;
        const xs = X.map((q) => ({ s: (q.a[1] - r.a[1]) * k * sg, hw: q.B.hw0 * 1.4, h: q.B.H * 0.35 }));
        r.over = (s, d) => {
          let z = 0;
          for (const q of xs) {
            const e = (s - q.s) / q.hw;
            if (Math.abs(e) < 3) z = Math.max(z, q.h * Math.exp(-e * e));
          }
          return z * Math.max(0, 1 - (d / r.B.hw0) ** 2);
        };
      }
  }
  //
  const chunks = [];
  //
  //
  const SW = cfg.switch || SWITCH,
    errs = () => [0, SW[2]];
  const seen = cfg.seen;
  for (const r of runs) {
    //
    const spans = [];
    let st = null;
    const step = 0.02;
    for (let s = r.s0; ; s = Math.min(r.s1, s + step)) {
      const [x, a] = r.at(s),
        free = !blocked(x, a);
      if (free && st === null) st = s;
      if (!free && st !== null) {
        spans.push([st, s - step]);
        st = null;
      }
      if (s >= r.s1) {
        if (st !== null) spans.push([st, r.s1]);
        break;
      }
    }
    for (const [p, q] of spans) {
      if (q - p < 0.04) continue;
      const whole = r.closed && p <= 1e-6 && q >= r.len - 1e-6;
      const n = Math.max(1, Math.round((q - p) / CHUNK));
      const o = {
        e0: p,
        e1: q,
        taper: whole ? [0, 0] : [0.012, 0.012],
        flank: r.flank,
        over: r.over,
        lift: 0.0003 + (r.around ? 0.00015 : 0),
        narrow: !!cfg.narrow,
      };
      for (let i = 0; i < n; i++) {
        const s0 = mix(p, q, i / n),
          s1 = mix(p, q, (i + 1) / n),
          [x, a] = r.at((s0 + s1) / 2);
        const rad = (s1 - s0) / 2 + 0.04;
        if (seen && !seen(x, H.thOf(a), SW[2], rad)) continue;
        const cache = [];
        chunks.push({
          id: `${r.id}#${chunks.length}`,
          run: r,
          s0,
          s1,
          c: H.point(x, a),
          r: rad,
          errors: errs(r.B),
          level() {
            return (cache[0] ||= { ...strip(r.B, r.map, s0, s1, 0, o).out(), error: 0 });
          },
        });
      }
    }
  }
  for (const f of feats) {
    const cache = [];
    f.level = (l) => {
      if (cache[l]) return cache[l];
      const b = new Build(LEVELS[l][0], LEVELS[l][1] * (cfg.density ?? 1), strHash(f.id));
      b.strength = strength;
      f.build?.(b);
      return (cache[l] = b.out(f.err[l]));
    };
  }
  return { H, runs, chunks, feats, from: { welds: WL.from, features: FL.from } };
}

/*                                                         */
export const levelsOf = (piece) => (piece.run ? [0] : [0, 1, 2]).map((l) => piece.level(l));
