export const HEAD = 1.5;

export const FILM0 = { crag: 0, pier: 6.2, cove: 10 };
export const SHOT_NO = { crag: 1, pier: 2, cove: 3 };
export const relT = (a) => a - 24 * Math.floor((a + 12) / 24);
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const SPANS = {};
let last = null,
  lastT = 0;

export function initSpans(VIEWS) {
  for (const id in VIEWS) {
    const V = VIEWS[id],
      off = V.t0 - (FILM0[id] ?? 0);
    SPANS[id] = {
      id,
      s0: V.t0,
      cut: V.t0 + V.d,
      s1: V.t0 + V.d,
      end: V.t0 + V.d + HEAD,
      off0: off,
      off,
      t0: FILM0[id] ?? 0,
      t1: (FILM0[id] ?? 0) + V.d,
      shot: null,
    };
  }
  return SPANS;
}

export function shotKey(id) {
  if (id === undefined || id === null) return undefined;
  if (SPANS[id]) return id;
  const s = String(id).toLowerCase();
  for (const k in SPANS) if (s.includes(k)) return k;
  return undefined;
}

export function useEdit(list, offOf) {
  for (const S of list || []) {
    const id = shotKey(S.id);
    if (!id || S.t0 === undefined || S.t1 === undefined) continue;
    const P = SPANS[id],
      off = offOf ? offOf(S) : S.simOffset;
    if (!Number.isFinite(off)) continue;
    const s0 = P.s0 + relT(S.t0 + off - P.s0),
      s1 = s0 + (S.t1 - S.t0);
    Object.assign(P, { s0, s1: Math.max(P.cut, s1), off, t0: S.t0, t1: S.t1, shot: S });
    P.end = P.s1 + HEAD;
  }
}
let editJob = null;
export function loadEdit() {
  return (editJob ||= import('../../core/edit.js').then(
    (E) => {
      useEdit(E.SHOT_LIST, E.simOffsetOf);
      return E;
    },
    () => null,
  ));
}

export function pickSet(t, shot) {
  const k = shotKey(shot);
  if (k) return k;
  if (last && relT(t - lastT) >= -0.05 && relT(t - lastT) < 0.5) {
    const P = SPANS[last],
      u = relT(t - P.s0);
    if (u >= -0.05 && u <= P.end - P.s0) return last;
  }
  let best = null,
    bd = 1e9;
  for (const id in SPANS) {
    const P = SPANS[id],
      u = relT(t - P.s0),
      len = P.s1 - P.s0;
    const d =
      u >= 0 && u < len
        ? 0
        : u >= len && u < len + HEAD
          ? 1 + (u - len)
          : 10 + Math.min(Math.abs(u), Math.abs(u - len));
    if (d < bd) {
      bd = d;
      best = id;
    }
  }
  return best || 'crag';
}
export function noteSet(t, set) {
  last = set;
  lastT = t;
}

export function crestSpan(c) {
  const P = SPANS[c.view];
  let life = c.life,
    dur = c.dur;
  if (!P || c.ride) return [life, dur];
  const cut = relT(P.cut - c.t),
    end = cut + (P.end - P.cut);
  if (life - 3 >= cut - 0.01 && life - 3 < end) life = Math.max(life, Math.min(12, end + 3));
  if (c.b + dur - 2 >= cut - 0.01 && c.b + dur - 2 < end) dur = end + 2 - c.b;
  return [life, dur];
}

export function patchEnd(s, set) {
  const P = SPANS[shotKey(s.shot) || set];
  if (!P || s.t1 === undefined) return s.t1;
  const d = relT(s.t1 - P.cut);
  return d > -0.3 && d < P.end - P.cut ? s.t1 - d + (P.end - P.cut) : s.t1;
}

export function strikeShot(api, m) {
  const k = shotKey(m.shotId);
  if (k) return k;
  const mid = 0.5 * (m.film0 + (m.film1 ?? m.film0 + m.frames / m.fps)),
    sim = mid + (m.simOffset ?? 2.1);
  const ids = Object.keys(SPANS).sort(
    (a, b) =>
      Math.abs(relT(sim - (SPANS[a].s0 + SPANS[a].s1) / 2)) - Math.abs(relT(sim - (SPANS[b].s0 + SPANS[b].s1) / 2)),
  );
  for (const id of ids) {
    const P = SPANS[id],
      c = (P.s0 + P.s1) / 2,
      d = relT(sim - c);
    if (Math.abs(d) > P.s1 - P.s0 + HEAD) continue;
    const s = c + d;
    for (const off of [P.off, P.off0]) {
      const shot = { ...(P.shot || {}), id, simOffset: off };
      try {
        if (api.active({ t: s, filmT: s - off, shot }) > 0) return id;
      } catch {
        /* next */
      }
    }
  }
  return ids[0] || 'cove';
}

export const sinceContact = (id, film, sim0) => relT(film + SPANS[id].off0 - sim0);

export function tailSource(src, api, film1) {
  const P = SPANS[src.shot];
  if (!P) return src;
  const cut = relT(P.cut - src.sim0),
    end = cut + (P.end - P.cut);
  const c1 = film1 - src.contact;
  src.tail = { cut, end, births: src.shot !== 'cove' };
  if (c1 < cut - 0.75) {
    src.tail.births = false;
    return src;
  }
  const clock = src.clock,
    fade = Math.max(0.05, Math.min(1, api.module?.cfg?.fade || 0));
  const probe = Math.min(c1 - fade, cut) - 0.05;
  src.clock = (fr, t) => {
    const c = clock(fr, t);
    if (!(c.t >= cut) || c.t > end + 1 || c.w >= 1 || !fr || fr.t === undefined) return c;
    const id = fr.shot?.id;
    if (id !== undefined && shotKey(id) !== src.shot) return c;
    const back = c.t - probe,
      g = { ...fr, t: fr.t - back };
    if (fr.filmT !== undefined) g.filmT = fr.filmT - back;
    const w0 = clock(g, t === undefined ? t : t - back).w || 0;
    if (w0 > 0) c.w = Math.max(c.w || 0, w0 * (1 - sm(end, end + 1, c.t)));
    return c;
  };
  return src;
}

export function report(sea, info) {
  const f = sea.fx;
  f.savings = info;
  if (f.savingsLogged) return info;
  f.savingsLogged = true;
  console.log(
    'lens-fx savings: ' +
      Object.entries(info)
        .map(([k, v]) => `${k} ${v.active ? 'on' : 'off'}${v.note ? ' (' + v.note + ')' : ''}`)
        .join('; '),
  );
  return info;
}
