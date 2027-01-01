//
//
//
//
//
//
//
//
//
//
//
//
import { add, sub, mul, mad, dot, len, dist, norm, mix, clamp, smooth, toL, fromMat, frameZY } from './math.js';

/*                                                                */
export const TABLE = {};

const num = (...v) => v.find((x) => typeof x === 'number' && isFinite(x));
const who = (v) =>
  v == null
    ? v
    : String(v)
        .replace(/^(astro|crew|ev)[-_ ]?/i, '')
        .replace(/^([a-d])$/i, (s) => s.toUpperCase());

/*                                                     */
export function normalise(list) {
  if (!list) return null;
  if (!Array.isArray(list)) {
    //
    const o = list,
      out = [];
    const b = o.bag || o.cargo || o.handoff || o.heave || o;
    const rel = num(b.release, b.tRelease, b.releaseT, b.throw, b.push, b.t0),
      cat = num(b.catch, b.tCatch, b.catchT, b.contact, b.impact, b.t1);
    if (rel != null && cat != null)
      out.push(
        { bag: 'cargo', kind: 'hold', who: b.from || b.thrower || 'B', hands: b.fromHands || 'LR', t0: 0, t1: rel },
        {
          bag: 'cargo',
          kind: 'catch',
          who: b.to || b.catcher || 'A',
          hands: b.toHands || b.hands,
          t: cat,
          touch: num(b.touch, b.grab),
          against: 'chest',
        },
      );
    for (const k of ['contacts', 'events', 'list']) if (Array.isArray(o[k])) out.push(...o[k]);
    const T = o.tethers || o.anchors;
    if (T)
      for (const [k, v] of Object.entries(T))
        out.push(Array.isArray(v) || v.length === 3 ? { tether: k, anchor: v } : { tether: k, ...v });
    list = out;
  }
  const out = [];
  let open = {};
  for (const c0 of list) {
    if (!c0 || typeof c0 !== 'object') continue;
    if (typeof c0.hand === 'number' && c0.bag == null && c0.tether == null) continue;
    const c = { ...c0 },
      k = String(c.kind || c.type || c.event || c.what || c.name || '').toLowerCase();
    if (c.tether != null || /tether/.test(k)) {
      out.push({ ...c, tether: who(c.tether === true || c.tether == null ? c.who : c.tether) });
      continue;
    }
    c.bag = c.bag === true || c.bag == null ? c.object || c.prop || 'cargo' : c.bag;
    if (c.type && !['cargo', 'tool', 'hip'].includes(c.type)) delete c.type;
    c.who = who(c.who ?? c.by ?? c.astro ?? c.actor);
    c.hands ??= c.hand ?? c.grip?.hands;
    if (c.hands != null) {
      const one = (v) =>
        v === 0 ? 'L' : v === 1 ? 'R' : /^(left|l)$/i.test(v) ? 'L' : /^(right|r)$/i.test(v) ? 'R' : v;
      c.hands = Array.isArray(c.hands) ? c.hands.map(one) : one(c.hands);
    }
    const t = num(c.t, c.time, c.t0, c.start);
    if (/release|throw|heave|push|toss|launch/.test(k) && c.t1 == null) {
      const p = open[c.bag];
      if (p) p.t1 = t;
      else out.push((open[c.bag] = { ...c, kind: 'hold', who: c.who || 'B', t0: 0, t1: t }));
      continue;
    }
    if (/catch|receive|impact|contact/.test(k)) {
      out.push((open[c.bag] = { ...c, kind: 'catch', who: c.who || 'A', t, t0: t }));
      continue;
    }
    if (/grab|touch|grip/.test(k) && c.t1 == null && c.end == null) {
      out.push({ ...c, kind: '_touch', t });
      continue;
    }
    if (/hook|hang|stow|place|rest|attach|clip/.test(k)) {
      const p = open[c.bag];
      if (p && p.t1 == null) p.t1 = t;
      out.push((open[c.bag] = { ...c, kind: 'stow', t0: t ?? 0, from: p }));
      continue;
    }
    if (/hold|carry|held/.test(k)) {
      out.push((open[c.bag] = { ...c, kind: 'hold', t0: t ?? 0, t1: num(c.t1, c.end) }));
      continue;
    }
    if (['wear', 'path'].includes(k)) out.push({ ...c, kind: k });
  }
  //
  return out.filter((c) => {
    if (c.kind !== '_touch') return true;
    const k = out.find((d) => d.kind === 'catch' && d.bag === c.bag && d.t >= c.t - 0.05 && d.t - c.t < 1.2);
    if (k) {
      k.touch = Math.min(k.touch ?? 9e9, c.t);
      k.hands ??= c.hands;
      return false;
    }
    Object.assign(c, { kind: 'catch', t0: c.t, against: c.against || 'chest' });
    return true;
  });
}

/*                                                                                                 */
export function inferHandoff(crew, dur, from = 'B', to = 'A') {
  if (!crew.ids.includes(from) || !crew.ids.includes(to)) return null;
  const n = Math.round(dur * 30),
    S = [];
  for (let i = 0; i <= n; i++) {
    const t = i / 30,
      b = crew.at(from, t),
      a = crew.at(to, t),
      dir = norm(sub(a.chest, b.chest)),
      mid = mix(b.handL, b.handR, 0.5);
    S.push({
      t,
      ext: dot(sub(mid, b.chest), dir),
      sep: dist(b.handL, b.handR),
      gap: dist(a.chest, b.chest),
      aL: dot(sub(a.handL, a.chest), mul(dir, -1)),
      aR: dot(sub(a.handR, a.chest), mul(dir, -1)),
      dL: dist(a.handL, a.chest),
      dR: dist(a.handR, a.chest),
    });
  }
  if (S[n >> 1].gap > 6) return null;
  //
  let best = -1,
    bi = -1;
  for (let i = 6; i < n - 6; i++) {
    const v = ((S[i + 4].ext - S[i - 4].ext) * 30) / 8;
    if (v > best) {
      best = v;
      bi = i;
    }
  }
  if (best < 0.25) return null;
  let r = bi;
  while (r < n - 3 && S[r + 2].ext - S[r].ext > (best / 30) * 0.6) r++;
  //
  const merit = (k) => {
    let mx = -9,
      mi = r;
    for (let i = Math.max(0, r - 10); i < Math.min(n, r + 45); i++)
      if (S[i]['a' + k] > mx) {
        mx = S[i]['a' + k];
        mi = i;
      }
    let mn = 9,
      mj = mi;
    for (let i = mi; i < Math.min(n, mi + 40); i++)
      if (S[i]['d' + k] < mn) {
        mn = S[i]['d' + k];
        mj = i;
      }
    return { k, mi, mj, amt: mx - S[mj]['a' + k], mn };
  };
  const L = merit('L'),
    R = merit('R'),
    h = L.amt > R.amt ? L : R,
    o = h === L ? R : L;
  const both = o.amt > h.amt * 0.6 && o.mn < 0.6;
  let c = h.mj;
  for (let i = h.mi; i <= h.mj; i++)
    if (S[i]['a' + h.k] < S[h.mj]['a' + h.k] + 0.25 * h.amt) {
      c = i;
      break;
    }
  const tR = S[r].t,
    tC = clamp(S[c].t, tR + 0.25, Math.min(dur - 0.3, tR + 1.5)),
    tT = clamp(S[h.mi].t, tR, tC);
  return [
    { bag: 'cargo', kind: 'hold', who: from, hands: 'LR', t0: 0, t1: tR, inferred: true },
    {
      bag: 'cargo',
      kind: 'catch',
      who: to,
      hands: both ? 'LR' : h.k,
      t: tC,
      touch: tC - tT > 0.08 ? tT : undefined,
      against: 'chest',
      inferred: true,
    },
  ];
}

export function toFrame(v, fallback) {
  if (!v) return fallback;
  if (v.x && v.p && v.x.length === 3) return v;
  if (v.length === 16) return fromMat(v);
  if (v.matrix?.length === 16) return fromMat(v.matrix);
  const p = v.length === 3 ? Array.from(v) : v.position || v.pos || v.p || v.at || v.center;
  if (!p) return fallback;
  if (v.forward || v.z) return frameZY(Array.from(p), v.forward || v.z, v.up || v.y || [0, 1, 0]);
  return { ...(fallback || frameZY(p, [0, 0, 1], [0, 1, 0])), p: Array.from(p) };
}
