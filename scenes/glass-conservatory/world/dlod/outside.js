const num = (v) => {
  if (typeof v === 'function') v = v();
  return typeof v === 'number' && isFinite(v) ? v : null;
};
const sum = (L, f) => {
  let s = 0;
  for (const x of L) s += f(x) || 0;
  return s;
};
const LIVE_TAG = /lv\d+x\d+/;
const NAVE_ALIAS = { rocks: 'path' };

export function ownLevels(e, p) {
  const team = e?.team || p?.j8dlod?.team || (typeof p?.j8 === 'string' ? p.j8.split('_')[0] : '');
  if (e?.j8bed) return true;
  if (team === 'botanist' || team === 'nave') return true;
  if (team === 'heir' && (e?.part === 'fig' || e?.part === 'wing')) return true;
  if (!p) return false;
  if (p.j8n || p.j8nOwner || p.j8nLod || p.j8nCaster || p.j8LitterShed != null || p.b8 || p.botTag) return true;
  const n = p.name || '';
  return (
    /^j8n_/.test(n) ||
    /^j8-fig-/.test(n) ||
    /^creature-swallowtail/.test(n) ||
    (/(^|-)b8-|botanist_/.test(n) && LIVE_TAG.test(n))
  );
}

function taken(r) {
  const T = new Set();
  for (const A of r?.lod?.assets || []) if (A.engaged) T.add(`${A.team}_${A.part}`);
  return T;
}

function planesOf(r) {
  const m = r?.uvp || r?.viewProj;
  if (!m || m.length < 16) return null;
  const row = (i) => [m[i], m[i + 4], m[i + 8], m[i + 12]],
    w = row(3),
    x = row(0),
    y = row(1),
    z = row(2);
  if (!w.some((v) => v)) return null;
  return [
    w.map((v, i) => v + x[i]),
    w.map((v, i) => v - x[i]),
    w.map((v, i) => v + y[i]),
    w.map((v, i) => v - y[i]),
    w.map((v, i) => v - z[i]),
  ].map((p) => {
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    return p.map((v) => v / l);
  });
}

function boxIn(P, B, k) {
  for (const p of P)
    if (
      p[0] * B[k] + p[1] * B[k + 1] + p[2] * B[k + 2] + p[3] <
      -(Math.abs(p[0]) * B[k + 3] + Math.abs(p[1]) * B[k + 4] + Math.abs(p[2]) * B[k + 5])
    )
      return false;
  return true;
}

function tiled(P, it) {
  const o = it.o,
    C = o?.cull;
  if (!P || C?.kind !== 'chunks' || !C.B || !C.ranges || !(C.n > 0)) return it.drawn;
  if (!shown(P, o)) return 0;
  let n = 0;
  for (let i = 0; i < C.n; i++) if (C.ranges[i * 2 + 1] && boxIn(P, C.B, i * 6)) n += C.ranges[i * 2 + 1];
  return n / 3;
}
function inView(P, o) {
  const b = o?.worldBounds;
  if (!P || !b?.center || o.noCull) return true;
  const c = b.center,
    rad = b.radius || 0;
  for (const p of P) if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -rad) return false;
  return true;
}
const shown = (P, o) => o.visible !== false && !o.j8nOff && !o.j8ghost && (o.instCount ?? 1) > 0 && inView(P, o);
const tris = (o) =>
  ((o.indexCount ?? (o.geometry?.index?.length || 0)) / 3) * (o.skin ? 1 : Math.max(0, o.instCount ?? 1));
function pathOf(L, what = 'own selector') {
  if (!L.length) return what;
  const gs = L.filter((o) => o.gs).length;
  const how =
    gs === L.length
      ? L.some((o) => o.gdraws?.[0]?.eng)
        ? 'gpu scene, deferred'
        : 'gpu scene'
      : gs
        ? 'gpu scene and forward'
        : L.some((o) => o.skin || o.dynamic)
          ? 'forward, rigged'
          : 'forward';
  return `${what}, ${how}`;
}
const keyOf = (o) =>
  typeof o.j8 === 'string'
    ? o.j8
    : o.j8dlod?.team
      ? `${o.j8dlod.team}_${o.j8dlod.part}`
      : o.j8 === true
        ? /-j8-([^-]+)-/.exec(o.name || '')?.[1] || null
        : null;
const ours = (o) => o.dlod || o.dlodHide || o.dlodRest || o.dlodFast;
const hidden = (o) => o.j8ghost || o.j8extra || o.j8shown || o.j8was || o.j8proxy;

function nave(E, r, out, seen, skip, P) {
  const S = E.j8nLod,
    names = new Set([...(E.j8nLive || []).map((x) => x.n), ...(S?.items || []).map((i) => i.owner)]);
  for (const n of names) {
    const key = 'nave_' + (NAVE_ALIAS[n] || n),
      rep = E.j8?.[key] || {},
      own = E.j8nStats?.[n] || {};
    seen.add(key);
    seen.add('nave_' + n);
    const items = (S?.items || []).filter((i) => i.owner === n);
    const on = () => {
      const K = E.j8n?.[n];
      return !K?.strength || K.strength() > 0.01;
    };
    let source,
      drawn,
      objs = [];
    if (items.length) {
      source = sum(items, (i) => i.source);
      drawn = () => sum(items, (i) => tiled(P, i));
      objs = items.flatMap((i) => (i.o ? [i.o] : (i.K?.objs || []).filter(Boolean)));
    } else if (num(own.source) != null) {
      source = num(own.source);
      drawn = () => num(own.drawn) ?? 0;
      objs = (r?.objects || []).filter(
        (o) => o.name?.startsWith(`j8n_${n}-`) && o.layer !== 'particle' && !/-rest/.test(o.name),
      );
    } else if (num(rep.added) > 0) {
      source = rep.added;
      objs = (r?.objects || []).filter((o) => o.j8nOwner === n && o.j8n > 0);
      drawn = objs.length ? () => sum(objs, (o) => (shown(P, o) ? tris(o) : 0)) : () => rep.added;
    } else continue;
    out.push({ name: NAVE_ALIAS[n] || n, team: 'nave', source, drawn: () => (on() ? drawn() : 0), draw: pathOf(objs) });
  }
}

function sampled(P, S) {
  if (!P || !S?.length) return true;
  for (let i = 0; i < S.length; i += 3) {
    let ok = true;
    for (const p of P) {
      const d = p[0] * S[i] + p[1] * S[i + 1] + p[2] * S[i + 2] + p[3];
      if (d < -0.1 - 0.15 * Math.hypot(S[i] - P.eye[0], S[i + 1] - P.eye[1], S[i + 2] - P.eye[2]) * P.tan) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

function withEye(P, r) {
  const m = r?.uvp || r?.viewProj;
  if (!P) return P;
  const a = P[0],
    b = P[2],
    c = [m[3], m[7], m[11], m[15]];
  const cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
    dt = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const bc = cr(b, c),
    ca = cr(c, a),
    ab = cr(a, b),
    det = dt(a, bc);
  if (!det) return null;
  P.eye = [0, 1, 2].map((i) => -(a[3] * bc[i] + b[3] * ca[i] + c[3] * ab[i]) / det);
  P.tan = 1 / (Math.hypot(m[1], m[5], m[9]) || 1);
  return P;
}

function botanist(E, r, out, seen, skip, P) {
  let Q;
  for (const key in E.j8 || {}) {
    const st = E.j8[key];
    if (!key.startsWith('botanist_') || !st || typeof st !== 'object' || num(st.source) == null) continue;
    seen.add(key);
    if (skip.has(key) || !st.source) continue;
    const slot = key.slice(9),
      groups = (E.b8live?.groups || []).filter((g) => g.slot === slot);
    const L = r?.b8lod || E.b8live?.state,
      before = !!E.j8scene?.before;
    const mine = (r?.objects || []).filter((o) => !ours(o) && !hidden(o) && keyOf(o) === key);
    const plain = mine.filter((o) => !LIVE_TAG.test(o.name || ''));
    const left = new Map();
    for (const g of groups) left.set(g.name, (left.get(g.name) || 0) + 1);
    let fixed = num(st.drawn) ?? 0;
    if (groups.length && Array.isArray(st.items)) {
      fixed = 0;
      for (const it of st.items) {
        const k = left.get(it.id) || 0;
        if (k) left.set(it.id, k - 1);
        else fixed += it.levels?.[it.level] || 0;
      }
    }
    const fixedEv = num(st.event?.added) ?? 0;
    const live = (L?.groups || []).filter((g) => g.slot === slot);
    const objs = [...plain, ...live.flatMap((g) => g.objs?.[Math.max(0, g.level)] || [])];
    out.push({
      name: slot,
      team: 'botanist',
      source: st.source,
      draw: pathOf(objs),
      drawn: () => {
        let n = plain.length
          ? sum(plain, (o) => (shown(P, o) ? tris(o) : 0))
          : before
            ? Math.min(fixed, fixedEv)
            : fixed;
        const S = r?.b8lod || E.b8live?.state;
        if (!S) return n;
        for (const g of S.groups || []) {
          if (g.slot !== slot) continue;
          if (g.level < 0) {
            if (before) for (const V of g.objs || []) for (const o of V) if (shown(P, o)) n += tris(o);
            continue;
          }
          if (S.shot >= 0) {
            if (g.shots?.[S.shot] === Infinity) continue;
          } else {
            if (Q === undefined) Q = withEye(planesOf(r), r);
            if (Q && !sampled(Q, g.S)) continue;
          }
          n += g.tris[g.level] || 0;
        }
        return n;
      },
    });
  }
}

function fig(E, r, out, seen, skip, P) {
  const S = E.j8fig;
  if (!S?.parts) return;
  seen.add('heir_fig');
  if (typeof S.only === 'function' && !S.dlodOnly) {
    const only = S.only,
      st = (S.dlodOnly = [1, 1, 1]);
    S.only = (k = {}) => {
      const res = only(k);
      ['body', 'twig', 'fronds'].forEach((n, i) => (st[i] = k[n] == null ? 1 : +!!k[n]));
      return res;
    };
  }
  for (const p of S.parts)
    out.push({
      name: p.name === 'fig' ? 'fig' : 'fig-' + p.name,
      team: 'heir',
      source: p.tris?.[0] ?? (p.lv?.[0]?.count || 0) / 3,
      drawn: () => (S.on && S.dlodOnly?.[p.kind] !== 0 && inView(P, p.o) ? p.drawn || 0 : 0),
      draw: 'own selector, forward, rigged',
    });
}

function wing(E, r, out, seen) {
  const st = E.j8?.heir_wing,
    S = st?.stats || E.crt?.creatures?.j8;
  if (!S?.levels || !S.now) return;
  seen.add('heir_wing');
  out.push({
    name: 'wing',
    team: 'heir',
    source: S.levels[0],
    drawn: () => S.now.tris || 0,
    draw: 'own selector, forward, rigged',
  });
}

function bed(E, r, out, seen, skip) {
  for (const L of E.j8bed?.live || []) {
    const key = 'atelier_' + L.name;
    seen.add(key);
    if (skip.has(key)) continue;
    out.push({
      name: L.name,
      team: 'atelier',
      source: num(E.j8?.[key]?.source) ?? sum(L.units || [], (u) => (u.levels[0]?.count || 0) / 3),
      drawn: () => {
        if (!L.o || L.o.visible === false) return 0;
        if (!L.cull) return (L.o.indexCount || 0) / 3;
        const R = L.cull.ranges;
        let n = 0;
        for (let i = 1; i < R.length; i += 2) n += R[i];
        return n / 3;
      },
    });
  }
}

function others(E, r, out, seen, skip, P) {
  const plain = new Map(),
    why = new Map();
  for (const A of r?.lod?.assets || []) if (!A.engaged && A.why) why.set(A.name, A.why);
  for (const o of r?.objects || []) {
    if (ours(o) || hidden(o)) continue;
    const key = keyOf(o);
    if (!key || seen.has(key)) continue;
    let L = plain.get(key);
    if (!L) plain.set(key, (L = []));
    L.push(o);
  }
  const counts = (s) => (s && typeof s === 'object' && num(s.source) != null && num(s.drawn) != null ? s : null);
  for (const key of new Set([...Object.keys(E.j8 || {}), ...plain.keys()])) {
    const st = E.j8?.[key] || {},
      i = key.indexOf('_');
    if (seen.has(key) || i < 1 || typeof st !== 'object') continue;
    const team = key.slice(0, i),
      name = key.slice(i + 1),
      c = counts(st) || counts(st.stats);
    if (c) {
      if (!skip.has(key)) out.push({ name, team, source: num(c.source), drawn: () => num(c.drawn) ?? 0 });
      continue;
    }
    const L = plain.get(key);
    if (L) {
      const w = L.map((o) => why.get(o.name)).find(Boolean);
      out.push({
        name,
        team,
        source: sum(L, tris),
        drawn: () => sum(L, (o) => (shown(P, o) ? tris(o) : 0)),
        draw: pathOf(
          L,
          w
            ? 'not adopted: ' + w
            : L.every((o) => o.j8dlod && !o.j8dlod.opt)
              ? 'as authored (dlod: false)'
              : 'as authored',
        ),
      });
      continue;
    }
    const perch = num(st.perch?.added);
    if (perch > 0 && !skip.has(key)) out.push({ name, team, source: perch, drawn: () => perch, draw: 'as authored' });
  }
  for (const team in r?.lodReports || {}) {
    if (out.some((x) => x.team === team) || [...skip].some((k) => k.startsWith(team + '_'))) continue;
    let c;
    try {
      c = counts(r.lodReports[team]());
    } catch {
      continue;
    }
    if (c) out.push({ name: team, team, source: num(c.source), drawn: () => num(r.lodReports[team]()?.drawn) ?? 0 });
  }
}

export function outside(engine, r) {
  const E = engine || {};
  r ||= E.renderer;
  const out = [],
    seen = new Set(),
    skip = taken(r),
    P = planesOf(r);
  const self = new Set(
    [...(r?.lod?.outside || []), ...(E.dlodOutside || []), ...(r?.dlodOutside || [])]
      .filter(Boolean)
      .map((x) => `${x.team}_${x.name}`),
  );
  for (const k of self) seen.add(k);
  for (const f of [nave, botanist, fig, wing, bed, others]) {
    try {
      f(E, r, out, seen, skip, P);
    } catch (e) {
      console.warn(`dlod outside ${f.name}: ` + e);
    }
  }
  return self.size ? out.filter((x) => !self.has(`${x.team}_${x.name}`)) : out;
}
export default outside;
