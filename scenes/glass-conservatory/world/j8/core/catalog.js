import { boxOf } from './mesh.js';

const r3 = (v) => Math.round(v * 1000) / 1000;
const opt = async (p) => {
  try {
    return await import(p);
  } catch {
    return null;
  }
};

export const teamOf = (owner, p) => {
  const o = String(owner || '');
  if (/^atelier/.test(o) || p?.atNew || /^atelier/.test(p?.hrFol || '')) return 'atelier';
  if (/^bot/.test(o) || p?.botTag || p?.botCarried || /^bot/.test(p?.hrFol || '')) return 'botanist';
  if (p?.hrAfter) return p.hrAfter;
  return ['beds', 'more', 'bloom', 'lily', 'dress', 'canopy'].includes(o) ? 'heir' : 'house';
};

export const empty = (g) =>
  !g?.position || !g.index || g.index.length < 3 || (g.index.length === 3 && g.index[0] === g.index[1]);

export function piecesOf(q) {
  if (q.j8) return q.j8;
  const out = [];
  if (q.part) {
    const T = new Uint32Array((q.i1 - q.i0) / 3);
    for (let i = 0; i < T.length; i++) T[i] = q.i0 + i * 3;
    out.push({ part: q.part, T, wood: false });
  } else if (q.sprays) {
    const by = new Map();
    for (let i = 0; i < q.sprays.length; i += 2)
      (by.get(q.sprays[i]) || by.set(q.sprays[i], []).get(q.sprays[i])).push(q.sprays[i + 1]);
    for (const [rec, ks] of by) out.push({ rec, ks });
  } else if (q.p) {
    const M = new Map(),
      N = new Map(),
      S = new Map();
    const get = (m, k) => m.get(k) || m.set(k, []).get(k);
    for (const g of q.p.s.groups || []) {
      for (let i = 0; i < g.runs.length; i += 2) {
        const X = g.runs[i],
          r = g.runs[i + 1],
          L = get(M, X);
        for (let t = X.R.T0[r]; t < X.R.T0[r + 1]; t += 3) L.push(t);
      }
      for (let i = 0; i < g.inst.length; i += 2) get(N, g.inst[i]).push(g.inst[i + 1]);
      for (let i = 0; i < g.sprays.length; i += 2) get(S, g.sprays[i].rec).push(g.sprays[i + 1]);
    }
    for (const [X, L] of M) out.push({ part: X.p, T: Uint32Array.from(L).sort(), wood: !!X.wood });
    for (const [X, L] of N) out.push({ part: X.p, inst: L, wood: !!X.wood });
    for (const [rec, ks] of S) out.push({ rec, ks: ks.filter((k) => rec.sprays[k * 16 + 9] > 0 && !rec.hidden?.[k]) });
  }
  return (q.j8 = out.filter((c) => !c.ks || c.ks.length));
}

export const pieceTris = (c) =>
  c.T
    ? c.T.length
    : c.inst
      ? (c.inst.length * c.part.geometry.index.length) / 3
      : c.ks.reduce((s, k) => s + c.rec.sprays[k * 16 + 9] * 2, 0);

function measure(pieces, root) {
  const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9],
    pts = [];
  let tris = 0;
  for (const c of pieces) tris += pieceTris(c);
  const st = Math.max(1, Math.floor(tris / 1500));
  const add = (x, y, z, keep) => {
    if (x < b[0]) b[0] = x;
    if (y < b[1]) b[1] = y;
    if (z < b[2]) b[2] = z;
    if (x > b[3]) b[3] = x;
    if (y > b[4]) b[4] = y;
    if (z > b[5]) b[5] = z;
    if (keep) pts.push(x, y, z);
  };
  for (const c of pieces) {
    if (c.T) {
      const { position: P, index: I } = c.part.geometry;
      for (let i = 0; i < c.T.length; i++)
        for (let k = 0; k < 3; k++) {
          const o = I[c.T[i] + k] * 3;
          add(P[o], P[o + 1], P[o + 2], !k && i % st === 0);
        }
    } else if (c.inst) {
      const { position: P, index: I } = c.part.geometry,
        M = c.part.instances;
      for (const n of c.inst)
        for (let t = 0, o = n * 16; t < I.length; t += 3) {
          const v = I[t] * 3,
            x = P[v],
            y = P[v + 1],
            z = P[v + 2];
          add(
            M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3],
            M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7],
            M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11],
            (t / 3) % st === 0,
          );
        }
    } else {
      const A = c.rec.leaves,
        B = c.rec.sprays;
      for (const k of c.ks)
        for (let j = B[k * 16 + 8], e = j + B[k * 16 + 9]; j < e; j++) {
          const i = j * 16;
          if (A[i + 3] > 0) add(A[i], A[i + 1], A[i + 2], j % st === 0);
        }
    }
  }
  const r = root ? [root[0], root[1], root[2]] : [(b[0] + b[3]) / 2, b[1], (b[2] + b[5]) / 2],
    d = [];
  for (let i = 0; i < pts.length; i += 3) d.push(Math.hypot(pts[i] - r[0], pts[i + 2] - r[2]));
  d.sort((u, v) => u - v);
  return {
    root: r.map(r3),
    box: b.map(r3),
    height: r3(Math.max(0.02, b[4] - r[1])),
    radius: r3(Math.max(0.03, d[Math.floor(d.length * 0.92)] || 0.1)),
    tris,
    pts: Float32Array.from(pts),
  };
}

function crowns(g) {
  const I = g.index,
    W = g.wind,
    out = [];
  if (!W) return [[0, I.length]];
  let a = 0;
  for (let t = 3; t <= I.length; t += 3)
    if (t === I.length || W[I[t] * 4 + 1] !== W[I[a] * 4 + 1]) {
      out.push([a, t]);
      a = t;
    }
  return out;
}
const span = (a, b) => {
  const T = new Uint32Array((b - a) / 3);
  for (let i = 0; i < T.length; i++) T[i] = a + i * 3;
  return T;
};

function byVertex(g, own, n) {
  const I = g.index,
    L = Array.from({ length: n }, () => []);
  for (let t = 0; t < I.length; t += 3) {
    const k = own[I[t]];
    if (k >= 0) L[k].push(t);
  }
  return L.map((a) => Uint32Array.from(a));
}

export async function extend(A, parts, E) {
  const { G, all, byId } = A,
    alias = new Map();
  const adopt = (q, list) => {
    if (!q || !list.length) return;
    q.kids = list;
    q.e.members = list.map((k) => k.e.id);
    for (const k of list) {
      k.parent = q;
      k.e.member = q.e.id;
      k.e.locked = q.e.locked || null;
      delete k.part;
      delete k.sprays;
    }
  };
  const evAt = (r) => G.events.find((v) => Math.hypot(r[0] - v.c[0], r[2] - v.c[2]) < v.r)?.id || null;
  const put = (e, pieces, root, pi) => {
    pieces = pieces.filter((c) => pieceTris(c) > 0);
    if (!pieces.length) return null;
    const { pts, ...m } = measure(pieces, root);
    while (byId.has(e.id)) e.id += 'b';
    const E1 = { group: '', locked: null, ...e, ...m };
    E1.species ||= E1.kind;
    E1.team ||= teamOf(E1.owner);
    const ev = evAt(E1.root);
    if (ev) E1.event = ev;
    const q = { e: E1, j8: pieces, pts, dead: false };
    const c = pieces[0];
    if (c.T && c.T[c.T.length - 1] - c.T[0] === (c.T.length - 1) * 3)
      Object.assign(q, { pi, part: c.part, i0: c.T[0], i1: c.T[c.T.length - 1] + 3 });
    else if (pieces.every((c) => c.rec)) q.sprays = pieces.flatMap((c) => c.ks.flatMap((k) => [c.rec, k]));
    all.push(q);
    byId.set(E1.id, q);
    return q;
  };
  const owner = new Map();
  for (const q of all) {
    let src = q.part || null;
    if (q.p)
      for (const g of q.p.s.groups || []) {
        for (const X of g.meshes) {
          if (!src || X.p.atNew || X.p.botTag) src = X.p;
          if (!owner.has(X.p)) owner.set(X.p, q);
        }
        for (let i = 0; i < g.inst.length; i += 2) {
          src ||= g.inst[i].p;
          if (!owner.has(g.inst[i].p)) owner.set(g.inst[i].p, q);
        }
      }
    else if (q.part && !owner.has(q.part)) owner.set(q.part, q);
    if (src?.hrAfter) q.e.owner = src.hrAfter;
    q.e.team = teamOf(q.e.owner, src);
    if (q.p?.s.nSpray) q.e.sprays = q.p.s.nSpray;
    const name = src?.hrPlant?.id;
    if (name && name !== q.e.id && !alias.has(String(name))) {
      alias.set(String(name), q);
      q.e.name = String(name);
    }
  }
  const groups = parts.some((p) => /^at-flowers-/.test(p?.name || ''))
    ? (await opt('../../focus/foliage/j7/atelier-flowers/groups.js'))?.GROUPS || []
    : [];
  const roots = E.hrBloom?.perch || [];
  parts.forEach((p, pi) => {
    if (!/^at-flowers-/.test(p?.name || '') || p.instances || empty(p.geometry)) return;
    const q = owner.get(p),
      S = crowns(p.geometry);
    if (q && !q.e.group) q.e.group = p.name.slice(11);
    if (S.length < 2) return;
    const gname = p.name.slice(11),
      L = groups.find((g) => g.name === gname),
      named = L && L.plants.length === S.length;
    const list = S.map(([a, b], i) => {
      const n = named ? L.plants[i].i : null;
      return put(
        {
          id: `atelier-${gname}-${i}`,
          kind: 'flower',
          species: L?.sp || gname,
          owner: 'atelier_flowers',
          team: 'atelier',
          group: gname,
          ...(n != null ? { was: 'perch-' + n } : {}),
        },
        [{ part: p, T: span(a, b) }],
        n != null && roots[n] ? roots[n] : null,
        pi,
      );
    }).filter(Boolean);
    adopt(q, list);
  });
  const bot = new Map();
  parts.forEach((p, pi) => {
    const g = p?.geometry;
    if (!p?.botSpans?.length || p.instances || empty(g)) return;
    const own = new Int32Array(g.position.length / 3).fill(-1);
    p.botSpans.forEach(([a, b], i) => own.fill(i, a, Math.min(b, own.length)));
    byVertex(g, own, p.botSpans.length).forEach((T, i) => {
      const h = p.botSpans[i][2];
      if (!T.length) return;
      const key = h?.id != null ? String(h.id) : `${p.name}-${i}`;
      let B = bot.get(key);
      if (!B) bot.set(key, (B = { key, h: h || {}, slot: p.botSlot, pi, pieces: [] }));
      B.pieces.push({ part: p, T, wood: p.mat === 'bark' });
    });
  });
  if (bot.size) {
    const byG = new Map(),
      mesh = new Map(G.F.meshes.map((S) => [S.p, S]));
    for (const q of all) if (q.p) for (const g of q.p.s.groups || []) byG.set(g.id, q);
    const per = new Map();
    for (const B of bot.values()) {
      const c = B.pieces[0],
        S = mesh.get(c.part),
        q = S && byG.get(S.own[c.part.geometry.index[c.T[0]]]);
      if (q) (per.get(q) || per.set(q, []).get(q)).push(B);
      else (per.get(null) || per.set(null, []).get(null)).push(B);
    }
    for (const [q, L] of per) {
      if (q && L.length === 1) {
        if (!alias.has(L[0].key) && !byId.has(L[0].key)) {
          alias.set(L[0].key, q);
          q.e.name ||= L[0].key;
        }
        continue;
      }
      if (q && piecesOf(q).some((c) => !c.part?.botSpans)) continue;
      const list = L.map((B) =>
        put(
          {
            id: 'bot-' + B.key,
            name: B.key,
            kind: B.h.kind || q?.e.kind || 'fern',
            species: B.h.species || q?.e.species || B.h.kind,
            owner: 'bot-' + B.slot,
            team: 'botanist',
          },
          B.pieces,
          B.h.root,
          B.pi,
        ),
      ).filter(Boolean);
      adopt(q, list);
    }
  }
  const D = E.hrDress,
    recs = E.canopyRecs || [];
  const dressRec = D?.rec && recs.find((r) => r?.sprays === D.rec.sprays);
  if (D?.groups) {
    const li = parts.findIndex((p) => p?.name === 'hrDress-leaf'),
      leaf = parts[li];
    let L = [];
    if (leaf && !empty(leaf.geometry)) {
      const own = new Int32Array(leaf.geometry.position.length / 3).fill(-1);
      D.groups.forEach((g, i) => {
        if (!g.off && g.leaf) own.fill(i, g.leaf[0], Math.min(g.leaf[1], own.length));
      });
      L = byVertex(leaf.geometry, own, D.groups.length);
    }
    const hard = new Map(),
      at = new Map(),
      total = new Map();
    const keyOf = (p) => (p.bent ? 'bent' : p.mat === 'dressASoft' && !E.mats?.dressASoft ? 'rope' : p.mat);
    for (const g of D.groups)
      if (!g.off)
        for (const p of g.parts || []) total.set(keyOf(p), (total.get(keyOf(p)) || 0) + p.geometry.index.length);
    for (const g of D.groups) {
      if (g.off) continue;
      const out = [];
      for (const p of g.parts || []) {
        const k = keyOf(p),
          part = parts.find((q) => q?.name === 'hrDress-' + k),
          a = at.get(k) || 0,
          n = p.geometry.index.length;
        at.set(k, a + n);
        if (part && part.geometry.index.length === total.get(k)) out.push({ part, T: span(a, a + n) });
      }
      hard.set(g, out);
    }
    D.groups.forEach((g, i) => {
      if (g.off) return;
      const pieces = [];
      if (L[i]?.length) pieces.push({ part: leaf, T: L[i] });
      if (dressRec && g.spray && g.spray[1] > g.spray[0]) {
        const ks = [];
        for (let k = g.spray[0]; k < g.spray[1]; k++)
          if (dressRec.sprays[k * 16 + 9] > 0 && !dressRec.hidden?.[k]) ks.push(k);
        pieces.push({ rec: dressRec, ks });
      }
      put(
        {
          id: 'dress-' + g.name,
          kind: g.hang != null ? 'hanging' : 'dress',
          species: 'dress',
          owner: 'dress',
          group: g.name,
        },
        pieces,
        g.at,
        li,
      );
      put(
        { id: 'prop-' + g.name, kind: 'prop', species: 'prop', owner: 'dress', group: g.name, prop: true },
        hard.get(g) || [],
        g.at,
        -1,
      );
    });
  }
  parts.forEach((p, pi) => {
    if (!p || owner.has(p) || empty(p.geometry) || !(p.hrAfter || p.atNew || p.botTag)) return;
    const g = p.geometry,
      pieces = [
        p.instances
          ? { part: p, inst: Array.from({ length: p.instances.length / 16 }, (_, i) => i) }
          : { part: p, T: span(0, g.index.length) },
      ];
    put(
      {
        id: p.name,
        kind: p.hrPlant?.kind || 'plant',
        species: p.hrPlant?.species,
        owner: p.hrAfter || p.hrFol || (p.botSlot ? 'bot-' + p.botSlot : 'added'),
        team: teamOf(p.hrFol, p),
      },
      pieces,
      p.hrPlant?.root,
      pi,
    );
  });
  const known = new Set(G.F.sprays.map((S) => S.rec));
  recs.forEach((rec, ri) => {
    if (!rec?.sprays || known.has(rec) || rec === dressRec || rec.veil || rec.hrCanopy || rec.hrExtra) return;
    const B = rec.sprays,
      ns = B.length / 16,
      cell = new Map(),
      top = new Array(ns);
    for (let k = 0; k < ns; k++) {
      const b = k * 16,
        par = B[b + 10];
      top[k] = par >= 0 && par < k ? top[par] : `${Math.floor(B[b] / 0.8)}_${Math.floor(B[b + 2] / 0.8)}`;
      if (!B[b + 9] || rec.hidden?.[k]) continue;
      (cell.get(top[k]) || cell.set(top[k], []).get(top[k])).push(k);
    }
    for (const [c, ks] of cell)
      put(
        { id: `spray-${ri}-${c}`, kind: 'cover', species: 'spray', owner: 'late', group: 'spray-' + ri, cover: true },
        [{ rec, ks }],
        null,
        -1,
      );
  });
  return { alias };
}

export function islands(g, weld = 0) {
  const P = g.position,
    I = g.index,
    n = P.length / 3,
    par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const f = (i) => {
    while (par[i] !== i) i = par[i] = par[par[i]];
    return i;
  };
  if (weld) {
    const m = new Map();
    for (let i = 0; i < n; i++) {
      const k = `${Math.round(P[i * 3] / weld)},${Math.round(P[i * 3 + 1] / weld)},${Math.round(P[i * 3 + 2] / weld)}`,
        j = m.get(k);
      if (j === undefined) m.set(k, i);
      else par[f(i)] = f(j);
    }
  }
  for (let t = 0; t < I.length; t += 3) {
    const a = f(I[t]);
    par[f(I[t + 1])] = a;
    par[f(I[t + 2])] = a;
  }
  const by = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const r = f(I[t]);
    (by.get(r) || by.set(r, []).get(r)).push(t);
  }
  return [...by.values()].map((L) => {
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (const t of L) boxOf(P, I, t, t + 3, b);
    return {
      T: Uint32Array.from(L),
      box: b,
      center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2],
      tris: L.length,
    };
  });
}
