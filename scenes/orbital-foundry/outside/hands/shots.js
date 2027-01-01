//
import { sub, add, mul, madd, dot, len, norm, mix, lerp, clamp, sstep } from './math.js';

/* 
                                                                                                             
                                                                                                                      
                                                                                                                    
                                                                                                                      
                                                                                                                        
                                                                                                               
                                                                                             
 */
export const SHOTS = {
  wide: { near: [], duration: 5 },
  work: { near: ['A'], duration: 7 },
  //
  'work-2': { near: ['A', 'B'], duration: 7, carry: 'strap', strain: 0.5 },
  //
  close: {
    near: ['B'],
    all: true,
    lod: 1,
    duration: 5,
    carry: 'strap',
    trigger: true,
    strain: 0.7,
    show: 27,
    showTool: 12,
    fist: true,
    live: 0.6,
    tool: true,
  },
  //
  lock: {
    near: ['C'],
    all: true,
    lod: 1,
    duration: 6,
    carry: 'webbing',
    press: 'cushion',
    keep: true,
    strain: 0.7,
    live: 0.5,
    follow: 0.04,
  },
};

/*                                                                                                          */
export const PACE = { close: 0.5, lead: 0.4, open: 0.4, early: 0.25, trigger: 0.3, rise: 0.8, fall: 1.0 };

/*                                                                                      */
export function shotOf(id) {
  if (!id) return null;
  const s = String(id);
  if (SHOTS[s]) return SHOTS[s];
  const k = /^(close|lock)/i.exec(s)?.[1]?.toLowerCase();
  return k ? SHOTS[k] : null;
}
/*                                                                                          */
export function cheapIn(id, who) {
  const S = shotOf(id);
  if (S) return S.all ? false : !S.near.includes(who);
  if (id) return false;
  return who === 'C' || who === 'B';
}

/*                                                           */
export function energyOf(...src) {
  for (const v of src) if (typeof v === 'number' && Number.isFinite(v) && v > 0) return clamp(v, 0.3, 2);
  try {
    const G = globalThis.__cfg || {},
      q = globalThis.location?.search ? new URLSearchParams(globalThis.location.search).get('energy') : null;
    const v = +(G.energy ?? q ?? G.outside?.energy ?? NaN);
    if (v > 0) return clamp(v, 0.3, 2);
  } catch {}
  return 1;
}

//
const SOFT_ON = /bag|stow|sack|pouch|ctb|duffel|soft|web|bundle|cloth|blanket/i;
const HARD_ON = /cargo|unit|battery|batt|oru|box|module/i;
const RAIL_ON = /rail|sill|rim|hatch|anchor|bar$|brace|bay|hull|wall|rack|ladder|^(fwd|aft|push)$/i;
const TOOL_ON = /pgt|driver|drill|pistol|housing|steady/i;
export const names = {
  soft: (s) => SOFT_ON.test(String(s ?? '')),
  hard: (s) => HARD_ON.test(String(s ?? '')),
  rail: (s) => RAIL_ON.test(String(s ?? '')),
  tool: (s) => TOOL_ON.test(String(s ?? '')),
};

/* 
                                                                                                                        
                                                             
 */
export function gripFor(asked, K, on, S, canon, known, moves) {
  const own = K && (K.hold || K.kind),
    said = typeof own === 'string' ? own : null;
  let n = canon(asked);
  //
  if (said) {
    const m = canon(said);
    if (known(m) && (m === 'webbing' || m === 'cushion')) return m;
  }
  if (own && typeof own === 'object' && (own.soft || own.webbing || own.flexible)) return 'webbing';
  if (K?.soft === true || K?.webbing) return n === 'push' ? 'cushion' : 'webbing';
  on = on ?? K?.on;
  const carry = S?.carry || 'strap',
    softThing = S?.carry === 'webbing' ? !names.rail(on) : names.soft(on) && !names.hard(on);
  if (known(n)) {
    if (n === 'strap') return softThing && (S?.carry === 'webbing' || (on && names.soft(on))) ? 'webbing' : 'strap';
    if (n === 'push') {
      if (names.tool(on) || (S?.tool && on === 'tool')) return 'push';
      //
      if (/^(rail:)?push$/i.test(String(on ?? '')) || K?.rail) return 'rail';
      return S?.press && softThing ? S.press : on && names.soft(on) && !names.hard(on) ? 'cushion' : 'push';
    }
    return n;
  }
  const w = String(asked ?? '');
  if (/web|strap|loop|lanyard|tether|cord|rope|haul|tug/i.test(w)) return 'webbing';
  if (/press|push|shove|squeez|stuff|lean|pat$|rest|touch|forearm|palm|flat/i.test(w))
    return S?.tool && (on === 'tool' || names.tool(on)) ? 'push' : S?.press || (softThing ? 'cushion' : 'push');
  if (/tool|drill|driv|bolt|gun/i.test(w) && !/bag/i.test(w)) return 'tool';
  if (/^(rail:)?push$/i.test(String(on ?? ''))) return 'rail';
  if (S?.tool && (on === 'tool' || names.tool(on) || /stead|brace|support/i.test(w))) return 'push';
  const onN = typeof on === 'string' ? on.replace(/^(rail|bag|unit|cargo):.*$/i, '$1') : on;
  if (onN && known(canon(onN)) && canon(onN) !== 'tool')
    return canon(onN) === 'strap' && S?.carry === 'webbing' ? 'webbing' : canon(onN);
  if (/^rail:/i.test(String(on ?? ''))) return 'rail';
  if (/rail|bar|anchor|hold(fast)?$/i.test(w) && !/pad|bump/i.test(w)) return 'rail';
  if (names.rail(on)) return 'rail';
  if (S?.carry === 'webbing') return 'webbing';
  if (on && names.soft(on) && !names.hard(on)) return 'webbing';
  return on || moves ? carry : 'rail';
}

//
const isV = (v) => v && v.length === 3 && Number.isFinite(v[0]);
const toW = (F, v) => [0, 1, 2].map((i) => F.p[i] + F.x[i] * v[0] + F.y[i] * v[1] + F.z[i] * v[2]);
const dirW = (F, v) => [0, 1, 2].map((i) => F.x[i] * v[0] + F.y[i] * v[1] + F.z[i] * v[2]);

/* 
                                                                                                             
                                                                                                                    
 */
export function handlesOf(soft) {
  if (!soft) return null;
  if (typeof soft === 'function') return soft;
  const sol = soft.solution,
    bags = sol?.bags && typeof sol.bags === 'object' ? Object.values(sol.bags) : [];
  const usable = bags.filter((b) => b?.rec?.F && Array.isArray(b.straps) && b.srec);
  const plain = typeof soft.grips === 'function' ? soft.grips : null;
  const tag = (h, i, id) => {
    const pts = h.pts || h.path || h.points || h.curve;
    return {
      ...h,
      bag: h.bag ?? id,
      key: h.key ?? h.id ?? `${id}:${i}`,
      ...(pts?.length > 2 && isV(pts[0]) ? { pts } : {}),
      soft: !!(h.soft || h.webbing || h.flexible || h.rigid === false || (pts?.length > 2 && h.rigid !== true)),
    };
  };
  //
  const rec = soft.rec;
  if (!usable.length && !plain && rec?.grip && rec.nf && typeof soft.bag === 'function') {
    const hz = rec.hz || 30,
      per = (rec.grip.length / rec.nf / 3) | 0;
    const read = (t) => {
      const M = soft.bag(t)?.matrix;
      if (!M) return [];
      const f = clamp(Math.round(t * hz), 0, rec.nf - 1),
        out = [];
      const W = (v) => [0, 1, 2].map((i) => M[12 + i] + M[i] * v[0] + M[4 + i] * v[1] + M[8 + i] * v[2]);
      for (let m = 0; m < per; m++) {
        const g = [rec.grip[f * per * 3 + m * 3], rec.grip[f * per * 3 + m * 3 + 1], rec.grip[f * per * 3 + m * 3 + 2]],
          pts = [];
        //
        for (let i = 0; i <= 14; i++) {
          const u = i / 14,
            k = (1 - sstep(0.45, 1, Math.abs(u * 2 - 1))) * 0.85 + Math.sin(Math.PI * u) * 0.15;
          pts.push(W([g[0] + (u * 2 - 1) * 0.085, g[1], g[2] - 0.032 * (1 - k)]));
        }
        out.push({
          point: pts[7],
          axis: norm([M[0], M[1], M[2]]),
          up: norm([M[8], M[9], M[10]]),
          size: [0.044, 0.016],
          padded: true,
          soft: true,
          pts,
          bag: 'stow',
          key: `stow:${m}`,
          hold: true,
        });
      }
      return out;
    };
    read.all = read;
    read.knows = () => true;
    read.guessed = true;
    if (typeof soft.plan?.load === 'function') {
      const most = soft.plan.D || 0.13;
      read.load = (t) => clamp(soft.plan.load(t) / most, 0, 1.3);
    } else if (rec.press?.length)
      read.load = (t) => clamp(rec.press[clamp(Math.round(t * hz), 0, rec.nf - 1)] / 0.9, 0, 1.3);
    return read;
  }
  if (!usable.length) {
    if (!plain) return null;
    const read = (t, id) => plain(t, id);
    read.all = (t, id) => {
      let L = plain(t, id);
      if (!L?.length && id != null) L = plain(t);
      return (Array.isArray(L) ? L : []).filter(Boolean).map((h, i) => tag(h, i, id));
    };
    read.plain = true;
    if (typeof soft.plan?.load === 'function') {
      const most = soft.plan.D || 0.13;
      read.load = (t) => clamp(soft.plan.load(t) / most, 0, 1.3);
    }
    return read;
  }
  const hz = sol.hz || usable[0].rec.hz || 60;
  const of = (b, t) => {
    const n0 = b.rec.F.length,
      x = clamp(t * hz, 0, n0 - 1),
      f = Math.min(n0 - 1, Math.floor(x)),
      g = Math.min(n0 - 1, f + 1),
      u = x - f,
      out = [];
    b.straps.forEach((s, i) => {
      if (s.kind !== 'handle' || !s.pts?.length || !b.srec[i]) return;
      const n = s.pts.length - 1,
        R = b.srec[i];
      const at = (k, fr) => {
        const o = (fr * (n + 1) + k) * 3;
        return toW(b.rec.F[fr], [R[o], R[o + 1], R[o + 2]]);
      };
      const pts = [];
      for (let k = 0; k <= n; k++) pts.push(u > 1e-3 ? mix(at(k, f), at(k, g), u) : at(k, f));
      const m = n >> 1,
        flex = !s.rooted && !b.spec?.unit;
      const axis = n >= 2 ? norm(sub(pts[Math.min(n, m + 1)], pts[Math.max(0, m - 1)])) : [1, 0, 0];
      out.push({
        point: pts[m],
        axis: flex ? axis : s.axis ? axis : norm(sub(pts[n], pts[0])),
        chord: norm(sub(pts[n], pts[0])),
        up: dirW(b.rec.F[f], s.n || [0, 1, 0]),
        size: [s.w || 0.026, s.thick || s.def?.thick || 0.009],
        soft: flex,
        pts,
        bag: b.id,
        key: `${b.id}:${i}`,
        who: s.def?.who,
        hold: !!s.def?.hold,
        ...(s.def?.padded ? { padded: true } : {}),
      });
    });
    return out;
  };
  const all = (t, id) => {
    const b = id != null && usable.find((q) => q.id === id);
    return b ? of(b, t) : usable.flatMap((q) => of(q, t));
  };
  //
  const read = plain ? (t, id) => plain(t, id) : all;
  read.all = all;
  read.knows = (id) => usable.some((q) => q.id === id);
  return read;
}

/*                                                                      */
export function nearestOn(pts, p) {
  let best = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i],
      e = sub(pts[i + 1], a),
      l2 = dot(e, e) || 1e-12,
      u = clamp(dot(sub(p, a), e) / l2),
      q = madd(a, e, u),
      d = len(sub(p, q));
    if (!best || d < best.d) best = { p: q, x: norm(e), d, i };
  }
  return best;
}

/* 
                                                                                                                     
                                                                          
 */
export function throughFist(pts, p, half = 0.05) {
  const c = nearestOn(pts, p);
  if (!c) return null;
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + len(sub(pts[i], pts[i - 1])));
  const s0 = acc[c.i] + len(sub(c.p, pts[c.i])),
    L = acc[acc.length - 1];
  const at = (s) => {
    s = clamp(s, 0, L);
    let i = 0;
    while (i < pts.length - 2 && acc[i + 1] < s) i++;
    return mix(pts[i], pts[i + 1], clamp((s - acc[i]) / (acc[i + 1] - acc[i] || 1)));
  };
  const h = Math.max(0.01, Math.min(half, s0, L - s0)),
    a = at(s0 - h),
    b = at(s0 + h);
  const axis = norm(sub(b, a)),
    mid = mix(a, b, 0.5);
  //
  const off = sub(mid, c.p),
    e = Math.max(0.015, h - 0.02);
  let bend = mul(off, 1 / (e * e));
  const k = len(bend);
  if (k > 12) bend = mul(bend, 12 / k);
  return { p: c.p, axis, bend, d: c.d };
}

//
const ease = (u) => {
  u = clamp(u);
  return u * u * (3 - 2 * u);
};
/* 
                                                                                                                   
                                                                                                                 
                                                                                                               
                                                                                                                  
                                                
                                                                             
 */
export function closureOf(
  K,
  {
    prev,
    next,
    before = 9,
    after = 9,
    lead: l0 = 0,
    tail: t_ = 0,
    shut = 0,
    T = 9,
    close = PACE.close,
    open = PACE.open,
    joined = [false, false],
  } = {},
) {
  const t0 = K.t0,
    t1 = K.t1,
    span = Math.max(0.05, t1 - t0);
  const gapA = prev ? Math.max(0, t0 - prev.t1) : 9,
    gapB = next ? Math.max(0, next.t0 - t1) : 9;
  let a0 = -Infinity,
    a1 = -Infinity,
    b0 = Infinity,
    b1 = Infinity;
  //
  if (t0 > 0.05 && !joined[0]) {
    const D = Math.min(close, Math.max(0.12, span * 0.8 + Math.min(gapA * 0.5, close)));
    const lead = Math.min(Math.max(D * PACE.lead, Math.min(l0, 0.5)), gapA * 0.5, before);
    a0 = t0 - lead;
    a1 = t0 + Math.min(shut || Math.max(D - lead, D * 0.5), span * 0.5);
  }
  if (t1 < T - 0.02 && !joined[1]) {
    const D = Math.min(open, Math.max(0.12, span * 0.6 + Math.min(gapB * 0.5, open)));
    const tail = Math.min(Math.max(D * (1 - PACE.early), Math.min(t_, 0.6)), gapB * 0.5, after);
    b1 = t1 + tail;
    b0 = Math.max(a1, t1 - Math.min(Math.max(D - tail, D * PACE.early), span * 0.35, 0.2));
  }
  return {
    a0,
    a1,
    b0,
    b1,
    at: (t) =>
      (t >= a1 ? 1 : t <= a0 ? 0 : ease((t - a0) / (a1 - a0))) *
      (t <= b0 ? 1 : t >= b1 ? 0 : 1 - ease((t - b0) / (b1 - b0))),
  };
}

//
const words = (e) => String(e?.what || e?.kind || e?.type || e?.name || e?.label || '');
const startOf = (e) => e.t ?? e.t0,
  endOf = (e, d) => e.t1 ?? startOf(e) + (e.dur ?? e.duration ?? d);
const timed = (list, who) =>
  Array.isArray(list)
    ? list
        .filter((e) => e && Number.isFinite(startOf(e)) && (!e.who || !who || e.who === who))
        .sort((p, q) => startOf(p) - startOf(q))
    : [];
/*                                                                                                        */
export function driveSpans(K, perf, events, who, beats) {
  const one = (q) => (Array.isArray(q) ? q : [startOf(q), endOf(q, 1.5)]);
  const span = (v) =>
    Array.isArray(v) ? (typeof v[0] === 'number' ? [v] : v.map(one)) : v && typeof v === 'object' ? [one(v)] : null;
  for (const v of [K?.drive, K?.drives, K?.fire, perf?.drive, perf?.drives, perf?.info?.drive]) {
    const s = span(v);
    if (s?.length && s.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]))) return s;
  }
  for (const list of [perf?.events, events, beats]) {
    const L = timed(list, who);
    const s = L.filter(
      (e) =>
        /driv|torq|unscrew|loosen|tighten|trigger|runs? (the )?(bolt|tool|driver)|turns? (the )?bolt|bolt(s|ing)\b/i.test(
          words(e),
        ) && !/stow|moves to|across|unit (in|across|out)|kicks|bag|press/i.test(words(e)),
    )
      .filter(
        (e) =>
          !/kick|follow|seat|draw|swing|off\b|wind|takes? the|strain|lift|aside|away|clear/i.test(words(e)) ||
          ((/^(driv|driving)/i.test(words(e)) || /\b(and|then) (driv|unscrew|loosen|turn)/i.test(words(e))) &&
            !/driver/i.test(words(e).slice(0, 6))),
      )
      .map((e) => {
        const a = startOf(e),
          nx = L.find((q) => startOf(q) > a + 0.2);
        return [a, endOf(e, nx ? startOf(nx) - a : 1.5)];
      });
    if (s.length) return s;
  }
  return null;
}
/*                                                                                             */
export function routeDrive(route, E = 1) {
  const c = (Array.isArray(route?.contacts) ? route.contacts : []).filter(
    (q) =>
      q &&
      /tool|pgt|driver/i.test(String(q.limb)) &&
      /bolt/i.test(String(q.on)) &&
      Number.isFinite(q.t0) &&
      Number.isFinite(q.t1),
  );
  if (c.length) return c.map((q) => [q.t0, q.t1]);
  const ks = Object.keys(route?.energy || {})
    .filter((k) => typeof route.energy[k]?.drive === 'number')
    .sort((a, b) => Math.abs(a - E) - Math.abs(b - E));
  if (!ks.length) return null;
  const m = route.energy[ks[0]],
    end = [m.kick, m.driven, m.driveEnd, m.done, m.off, m.draw, m.aside, m.stow].find(
      (v) => typeof v === 'number' && v > m.drive,
    );
  return end != null ? [[m.drive, end]] : null;
}
/* 
                                                                                                                     
                                  
 */
export function stillSpan(at, t0, t1) {
  const dt = 0.1,
    n = Math.floor((t1 - t0) / dt);
  if (n < 6) return null;
  const P = [];
  for (let i = 0; i <= n; i++) {
    const p = at(t0 + i * dt);
    if (!p) return null;
    P.push(p);
  }
  //
  const v = (i) => {
    const a = Math.max(0, i - 2),
      b = Math.min(n, i + 2);
    return len(sub(P[b], P[a])) / ((b - a) * dt);
  };
  let best = null,
    s0 = -1;
  for (let i = 0; i <= n + 1; i++) {
    const still = i <= n && v(i) < 0.06;
    if (still && s0 < 0) s0 = i;
    if (!still && s0 >= 0) {
      const L = (i - s0) * dt;
      if (L >= 0.8 && !best) best = [t0 + s0 * dt, t0 + (i - 1) * dt];
      s0 = -1;
    }
  }
  if (!best) return [[t0 + 0.3, t0 + Math.min(2, (t1 - t0) * 0.5)]];
  return [[best[0] + 0.3, Math.min(best[1] - 0.2, best[0] + 2.3)]];
}
/*                                   */
export function effortSpans(perf, events, who, beats) {
  const out = [];
  for (const list of [perf?.events, events, beats]) {
    for (const e of timed(list, who)) {
      const w = words(e),
        a = startOf(e),
        b = endOf(e, 1);
      if (/stow|driver|bolt|tool|torque|wind-?up|winds up|moves to|glide/i.test(w)) continue;
      else if (
        /catch(es)? on|caught|jam|rest on|comes to rest|both hold|hold(s|ing)? (it |the \w+ )?together|handover|hands? (it |the \w+ )?over|transfer/i.test(
          w,
        )
      )
        out.push([a, Math.max(b, a + 0.5), 0.5]);
      else if (/^(pulls?|pushes|push) off/i.test(w)) out.push([a, Math.max(b, a + 0.5), 1]);
      else if (
        /let(s)? go|release|relax|recover|withdraw|lifts? (both )?arms|draws? (the |both |her |his )?hands|hands? (back|clear|away)|^(she |he |[abc] )?eas(e|es|ing)\b/i.test(
          w,
        )
      )
        out.push([a, b, -0.5]);
      else if (
        /haul|pull|strain|heave|draw|tug|yank|driv|shove|push|press|squeez|stuff|absorb|load|lift|extract|bear|forc|seat(s)? the bag|catch|arrest|slows|stops?\b|to a stop/i.test(
          w,
        )
      )
        out.push([a, Math.max(b, a + 0.5), 1]);
      else if (/guid|carr|bring|pass|hold|receiv|takes/i.test(w)) out.push([a, Math.max(b, a + 0.5), 0.5]);
    }
    if (out.length) break;
  }
  return out;
}
export const inSpans = (spans, t, rise = 0.12, fall = 0.15) => {
  let v = 0;
  for (const [a, b, k = 1] of spans || []) {
    const w = sstep(a - rise * 0.3, a + rise * 0.7, t) * (1 - sstep(b - fall * 0.3, b + fall * 0.7, t));
    if (w) v += w * k;
  }
  return v;
};

/*                                                                                                         */
export const takeUp = (u) => (u <= 0 ? 0 : sstep(0, PACE.rise, u) * (1 - 0.5 * sstep(PACE.rise, PACE.rise + 1.5, u)));
