//
//
//
const KINDS = {
  hull: 1,
  flat: 1,
  flap: 2,
  cover: 2,
  auto: 3,
  model: 4,
  modeled: 4,
  modelled: 4,
  geo: 4,
  geometry: 4,
  dense: 4,
  weld: 4,
  bead: 4,
  fitting: 4,
  feature: 4,
  relief: 5,
  denseHull: 5,
};
const STEEL_TAG =
  /^(steel|weld|welds|weldbead|bead|beads|fitting|fittings|featuresteel|steelfeature|hullsteel|densesteel|steeldense|modelsteel|modeledsteel|steel(weld|fitting|dense|model)|(weld|fitting|dense|model|feature)[-_ ]?steel)$/i;
const GATE = 57,
  DENSE = 1 << 21;
const ownOf = (p) => {
  const u = (p.user?.[0] || 0) >>> 0;
  return u >>> 24 === GATE ? { k: u & 15, dense: !!(u & DENSE) } : null;
};

const listOf = (d) =>
  !d
    ? []
    : typeof d === 'function'
      ? [{ build: d }]
      : Array.isArray(d)
        ? d[0] && (d[0].v || d[0].positions) && !d[0].levels && !d[0].chunks
          ? [{ levels: d }]
          : d.filter(Boolean)
        : [d];
function picks(sel, p, i) {
  if (sel == null) return true;
  if (typeof sel === 'function') {
    try {
      return !!sel(p, i);
    } catch {
      return false;
    }
  }
  if (sel instanceof RegExp) return sel.test(p.name || '');
  if (Array.isArray(sel)) return sel.some((s) => picks(s, p, i));
  if (typeof sel === 'number') return i === sel;
  if (typeof sel === 'string' && sel.includes('*'))
    return new RegExp(
      '^' +
        sel
          .split('*')
          .map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
          .join('.*') +
        '$',
    ).test(p.name || '');
  return p.name === sel;
}
const carries = (p, m, i) => !!p.dense || (!!m?.dense && listOf(m.dense).some((s) => picks(s.part ?? s.parts, p, i)));

//
const SEEN = (globalThis[Symbol.for('mirror.dense')] ||= { parts: new WeakSet(), names: new Set() });
const keyOf = (m, p) => `${m?.name}|${p.name}`;
export function noteDense(items) {
  for (const it of items || [])
    for (const m of [].concat(it?.model || [])) {
      if (!m?.parts) continue;
      m.parts.forEach((p, i) => {
        if (p && carries(p, m, i)) {
          SEEN.parts.add(p);
          SEEN.names.add(keyOf(m, p));
        }
      });
    }
}
const lodOff = () => {
  const L = globalThis[Symbol.for('of.lod')]?.cfg || globalThis.__lod?.cfg;
  return !!L && (L.on === false || L.force === 'base' || L.teams?.surface === false);
};
const hasDense = (p, m, i) =>
  !lodOff() && (carries(p, m, i) || SEEN.parts.has(p) || SEEN.names.has(keyOf(m, p)) || /-dense$/.test(p.name || ''));

let claimRe = null,
  claimFor = null;
function asked(p, S, m, I) {
  const c = S.claim;
  if (!c) return 0;
  try {
    let r;
    if (typeof c === 'function') r = c(p, m, I);
    else {
      if (claimFor !== c) {
        claimFor = c;
        claimRe = c instanceof RegExp ? c : new RegExp(c);
      }
      r = claimRe.test(p.name || '');
    }
    return typeof r === 'string' ? KINDS[r] || 4 : r ? 4 : 0;
  } catch {
    return 0;
  }
}

export function kindOf(p, S, m, i, I) {
  if (!p || p.mirror === false || p.filmClaim === false) return 0;
  const say =
    typeof p.mirror === 'string' ? p.mirror : p.mirror === undefined && typeof m?.mirror === 'string' ? m.mirror : null;
  const own = ownOf(p);
  if (say && KINDS[say]) {
    //
    const built = S.modeled !== false && ((own && (own.dense || own.k === 13 || own.k === 15)) || hasDense(p, m, i));
    if (say === 'hull' && built) return 5;
    if ((say === 'flap' || say === 'cover') && S.modeled !== false && ((own && own.dense) || hasDense(p, m, i)))
      return 6;
    return KINDS[say];
  }
  const yes = !!(p.mirror || m?.mirror === true);
  const r = p.shipSkin;
  if (r) {
    if (r === 'hullSteel') return hasDense(p, m, i) ? 5 : 1;
    if (r === 'flapSteel' || r === 'coverSteel') return hasDense(p, m, i) ? 6 : 2;
    if (r === 'door') return S.door || p.filmClaim || yes ? 2 : 0;
    return yes || (/steel|weld/i.test(r) && !/tile/i.test(r)) ? 4 : 0;
  }
  const tag = p.skin ?? (typeof m?.skin === 'string' ? m.skin : undefined);
  const tagged = typeof tag === 'string' && STEEL_TAG.test(tag);
  //
  if (own && (tagged || (tag === undefined && [1, 8, 13, 15].includes(own.k)))) {
    if (own.dense) return 4;
    if (own.k === 1) return hasDense(p, m, i) ? 5 : 1;
    if (own.k === 8) return 3;
    return 4;
  }
  if (tagged) {
    if (tag !== 'steel' || yes || hasDense(p, m, i)) return 4;
    //
    const b = p.bounds;
    if (b?.min && b.max && b.max[0] - b.min[0] > 20) return 3;
    return 4;
  }
  if (yes || p.filmClaim === true) return 4;
  return asked(p, S, m, I);
}

export function partTable(c, i, S) {
  const list = c?.scene?.instances;
  if (!list) return null;
  const id = c.film?.shots?.[i]?.id,
    rows = [];
  let n = 0,
    count = 0,
    modeled = 0;
  const names = [];
  for (const I of list) {
    if ((I.shots && !I.shots.includes(id)) || I.spec?.character || I.model?.meta?.character) continue;
    //
    const all = [
      ...new Map(
        Object.values(I.assets || {})
          .filter((as) => as?.m?.parts && as.a?.parts?.length)
          .map((as) => [as.a, as]),
      ).values(),
    ];
    const on = [];
    for (const as of all) {
      const byId = new Map(as.a.parts.map((p) => [p.id, p])),
        byName = new Map(),
        used = new Set();
      as.m.parts.forEach((p, k) => {
        const t = kindOf(p, S, as.m, k, I);
        if (!t) return;
        if (p.name) byName.set(p.name, t);
        const q = byId.get(p.id ?? k);
        if (!q) return;
        used.add(q);
        on.push([q.globalId, t]);
        if (t >= 4) {
          modeled++;
          if (names.length < 40) names.push(`${p.name}:${t}`);
        }
      });
      //
      if (byName.size && as.a.parts.length > as.m.parts.length)
        for (const q of as.a.parts) {
          if (used.has(q) || !q.name) continue;
          let t = byName.get(q.name);
          if (!t)
            for (const [nm, v] of byName)
              if (q.name.startsWith(nm) && /^[-_:#.@~/]/.test(q.name.slice(nm.length))) {
                t = v === 1 ? 5 : v === 2 ? 6 : v;
                break;
              }
          if (t) {
            on.push([q.globalId, t]);
            modeled++;
          }
        }
    }
    if (!on.length) continue;
    let first = Infinity,
      last = -Infinity;
    for (const as of all)
      for (const p of as.a.parts) {
        if (p.globalId < first) first = p.globalId;
        if (p.globalId > last) last = p.globalId;
      }
    const cnt = last - first + 1;
    rows.push({ k: I.index, first, cnt, on: on.map(([g, t]) => [g - first, t]) });
    n += cnt;
    count += on.length;
  }
  if (!rows.length) return null;
  const N = list.reduce((a, I) => Math.max(a, I.index + 1), 0),
    T = new Uint32Array(1 + N * 3 + n);
  T[0] = N;
  let at = 1 + N * 3;
  for (const r of rows) {
    T.set([r.first, r.cnt, at], 1 + r.k * 3);
    for (const [j, t] of r.on) T[at + j] = t;
    at += r.cnt;
  }
  return { T, count, modeled, names };
}
