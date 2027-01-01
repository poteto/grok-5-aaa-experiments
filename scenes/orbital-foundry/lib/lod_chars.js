//
//
//
import * as A from './api.js';
import * as L from './lod_shared.js';
import { buildChain, weld } from './lod_cluster.js';
import { densify, interpolate, normalsOf } from './lod_densify.js';
import * as G from './lod_chars_geom.js';
import * as EX from './lod_chars_example.js';
import { boxOf } from './chars.js';
import * as SKN from './lod_chars_skin.js';
import { reduceChain } from './lod_chars_reduce.js';
import * as VW from './lod_chars_view.js';

const { LOD, warn } = L;
const { list, isObj, f32, u32 } = G;
const now = () => performance.now();
const HALF = { version: 2, items: [], ms: 0, frameMs: 0 };
LOD.halves.chars = HALF;
globalThis.__lod = Object.assign(globalThis.__lod || {}, { chars: HALF, has: (k) => !!LOD.halves[k] });
HALF.info = () => ({
  ms: HALF.ms,
  frameMs: +HALF.frameMs.toFixed(3),
  cost: Object.fromEntries(Object.entries(HALF.cost).map(([k, v]) => [k, Math.round(v)])),
  left: { ...HALF.left },
  trimmed: { ...HALF.trimmed },
  items: HALF.items.map((st) => {
    const h = st.it.h || {};
    return {
      id: st.it.I.id,
      base: st.R.C.n,
      stored: st.R.C2.n - st.R.C.n,
      active: st.gpu ? st.gpu.count : st.R.C2.n,
      selective: !!st.gpu,
      drawn: (h.indexCount || 0) / 3,
      shadow: (h.lodShadow?.count ?? h.indexCount ?? 0) / 3,
      shadowMode: st.it.shadow,
      visible: !!h.visible,
    };
  }),
});
const COST = (HALF.cost = {
  view: 0,
  build: 0,
  displace: 0,
  bind: 0,
  reduce: 0,
  measure: 0,
  shadow: 0,
  assemble: 0,
  pack: 0,
});
HALF.left = { sources: 0, levels: 0, triangles: 0 };
HALF.trimmed = { levels: 0, triangles: 0 };
const spent = (k, t) => {
  COST[k] += now() - t;
};

//
//
const BODIES = new WeakMap(); //
const denseOf = (p) => (p && p.dense) || null;
const bodyOf = (src) => (src && (BODIES.get(src) || (src.mesh?.positions && BODIES.get(src.mesh.positions)))) || null;
//
function link(data, kind, body, pieces, off, native) {
  native = native || !!data.crewShapes || !!body?.denseOff;
  if (native) off = null;
  const rec = {
    kind,
    body,
    native,
    off: off || null,
    pieces: pieces.map((piece) => ({ piece, off: off || null, kind })),
  };
  BODIES.set(data, rec);
  if (data.mesh?.positions) BODIES.set(data.mesh.positions, rec);
  if (!native)
    pieces.forEach((p, k) => {
      const part = data.parts?.[k],
        d = denseOf(p);
      if (part && d && !part.dense) part.dense = d;
    });
  return rec;
}
const ckey = (c) => `${c.joint}.${c.channel || 'flex'}.${c.from ?? 0}.${c.to ?? 90}${c.lin ? '.l' : ''}`;
/*                                                        */
function crewTable(C) {
  if (C.src?.crewShapes) return C.src.crewShapes;
  const sh = bodyOf(C.src)?.body?.skin?.shapes;
  if (!sh) return null;
  const t = {};
  let i = 0;
  for (const s of sh) {
    const k = `${s.joint}.${s.channel}.${s.from}.${s.to}${s.lin ? '.l' : ''}`;
    if (!(k in t)) t[k] = 's' + i++;
  }
  return t;
}
const orderOf = (B) => {
  const o = B.skin.ranges.map((r) => ({ p: r.piece }));
  for (const [bi, ps] of B.rigid) for (const p of ps) if (p.indices.length) o.push({ p, bi });
  return o;
};
HALF.crew = {
  body(B, data, order, native) {
    try {
      order ||= orderOf(B);
      if (
        link(
          data,
          'body',
          B,
          order.map((e) => e.p),
          null,
          native,
        ).native
      )
        return;
      const d = B.dense;
      if (d && !data.dense)
        data.dense =
          isObj(d) && !KINDS.some((k) => d[k] != null) && !d.positions
            ? Object.entries(d).flatMap(([from, s]) =>
                list(s).map((q) => ({
                  ...(typeof q === 'function' ? { build: q } : Array.isArray(q) ? { levels: q } : q),
                  parts: q.parts ?? ((p, i) => order[i]?.p.from === from),
                })),
              )
            : d;
    } catch (e) {
      warn('crew body', e);
    }
  },
  prop(T, data, order, native) {
    try {
      if (
        link(
          data,
          'prop',
          T,
          order.map((e) => e.p),
          null,
          native,
        ).native
      )
        return;
      if (T.dense && !data.dense) data.dense = T.dense;
    } catch (e) {
      warn('crew prop', e);
    }
  },
  soft(s, data, pieces, off, native) {
    try {
      if (link(data, 'soft', s, pieces, off, native).native) return;
      if (s.dense && !data.dense) data.dense = s.dense;
    } catch (e) {
      warn('crew soft', e);
    }
  },
  wants: (pieces) => LOD.cfg.on && list(pieces).some((p) => denseOf(p?.p || p)),
  example: (B, id, shot) => {
    try {
      EX.crew?.(B, id, shot);
    } catch (e) {
      warn('example', e);
    }
  },
};
const pieceOf = (C, i) => bodyOf(C.src)?.pieces[i] || null;
//
function relink(it) {
  const C = it.C,
    src = C.src;
  if (!src?.parts || bodyOf(src) || !/^crew-/.test(C.name)) return;
  const tagged = (d) => list(d).some((q) => q?.team === 'crew'),
    native = !!src.crewShapes || tagged(src.dense) || src.parts.some((p) => tagged(p.dense));
  const id = String(it.I.id);
  for (const shot of it.on) {
    const s = globalThis.__outside?.[shot]?.built?.astro?._crew?.s;
    if (!s) continue;
    const fits = (ps) =>
      ps.length === C.parts.length &&
      ps.every((p, i) => p.indices.length === (C.parts[i].src.count ?? p.indices.length));
    for (const w in s.bodies || {})
      if (id.endsWith('astro.' + w)) {
        const B = s.bodies[w];
        if (!B?.skin?.ranges) continue;
        HALF.crew.example(B, 'astro.' + w, shot);
        const o = orderOf(B);
        if (fits(o.map((e) => e.p))) {
          const nat = native || !!B.denseOff;
          HALF.crew.body(B, src, o, nat);
          if (nat)
            o.forEach((e, k) => {
              if (e.p._lodExample && !src.parts[k].dense) src.parts[k].dense = e.p.dense;
            });
          return;
        }
      }
    for (const k in s.propBodies || {}) {
      const T = s.propBodies[k];
      if (!T?.pieces || !(id.endsWith('crew.' + k) || id.endsWith('.tool-' + k))) continue;
      const o = T.pieces.filter((p) => p.indices.length).map((p) => ({ p }));
      if (fits(o.map((e) => e.p))) {
        HALF.crew.prop(T, src, o, native);
        return;
      }
    }
  }
}

//
const KINDS = ['mesh', 'levels', 'displace', 'build', 'chunks', 'instances'];
const isMesh = (m) => isObj(m) && !!(m.positions || (m.v && m.i));
const isChar = (m) => isObj(m) && !!(m.mesh?.positions || m.meshes || m.pieces || m.__char);
const triCount = (m) => {
  const g = m?.mesh?.positions ? m.mesh : m;
  return (g?.indices || g?.i)?.length / 3 || (g?.positions?.length || 0) / 9;
};
const OPTS = [
  'far',
  'farError',
  'add',
  'flat',
  'bias',
  'group',
  'keepSmall',
  'shadow',
  'maxTriangles',
  'team',
  'reduce',
];
const hasOpts = (x) =>
  ['far', 'farError', 'add', 'bias', 'keepSmall', 'maxTriangles', 'reduce'].some(
    (k) => x[k] != null && typeof x[k] !== 'object',
  );
const pickOpts = (x) => {
  const o = {};
  for (const k of OPTS) if (x[k] != null) o[k] = x[k];
  return o;
};
function sources(d) {
  if (!d) return [];
  if (typeof d === 'function') return [{ kind: 'build', build: d }];
  if (Array.isArray(d)) {
    //
    if (
      d.length === 1 &&
      isObj(d[0]) &&
      !d[0].positions &&
      d[0].mesh &&
      !d[0].bones &&
      !isObj(d[0].parts?.[0]) &&
      d[0].error == null &&
      hasOpts(d[0])
    )
      return sources(d[0]);
    const lv =
      d.length > 0 &&
      d.every(
        (x) =>
          (isMesh(x) || isChar(x)) &&
          !x.add &&
          !KINDS.some((k) => k !== 'mesh' && x[k] != null) &&
          (isMesh(x) || x.parts || x.meshes || x.pieces || x.error != null),
      );
    if (lv) return [{ kind: 'levels', levels: d }];
    return d.flatMap(sources);
  }
  if (!isObj(d)) return [];
  if (isMesh(d)) return [hasOpts(d) ? { ...pickOpts(d), kind: 'mesh', mesh: d } : { kind: 'mesh', mesh: d }];
  for (const k of ['build', 'displace', 'levels', 'chunks', 'instances']) if (d[k] != null) return [{ ...d, kind: k }];
  if (d.mesh) return isChar(d) && (d.parts || d.bones) ? [{ kind: 'mesh', mesh: d }] : [{ ...d, kind: 'mesh' }];
  if (d.meshes || d.pieces) return [{ kind: 'mesh', mesh: d }];
  warn('chars: unknown dense source with keys ' + Object.keys(d).join(','));
  return [];
}
const optsOf = (s) => {
  const { kind, mesh, levels, displace, build, chunks, instances, ...o } = s;
  return o;
};
async function resolve(lst, makeInfo, depth = 0) {
  const out = [];
  for (const s of lst) {
    if (s.kind !== 'build') {
      out.push(s);
      continue;
    }
    if (depth > 3) continue;
    try {
      const info = makeInfo(s);
      if (!info) continue;
      const t0 = now(),
        r = await s.build(info);
      spent('build', t0);
      if (!r) continue;
      const o = optsOf(s);
      out.push(
        ...(await resolve(
          sources(r).map((q) => ({ ...o, ...q, _info: info })),
          makeInfo,
          depth + 1,
        )),
      );
    } catch (e) {
      warn('chars: build failed', e);
    }
  }
  return out;
}

const JK = ['skinIndex', 'joints', 'boneIndices', 'skinJoints', 'jointIndices', 'skinIndices'],
  WK = ['weights', 'skinWeight', 'boneWeights', 'skinWeights'];
const first = (o, ks) => {
  for (const k of ks) if (o?.[k] != null) return o[k];
  return null;
};
/*                                                                            */
function norm(m, off) {
  if (!m) return null;
  let src = m;
  if (m.__char)
    src = {
      positions: m.P,
      normals: m.N,
      uvs: m.UV,
      ao: m.AO,
      mask: m.MK,
      indices: m.I,
      joints: m.J,
      weights: m.W,
      shapes: m.shapes.map((s) => ({ name: s.name, positions: s.d, normals: s.dn })),
      error: m.error,
    };
  else if (!m.positions && m.mesh?.positions)
    src = { ...m, ...m.mesh, joints: m.joints || m.mesh.joints, mask: m.mask || m.mesh.mask, mesh: undefined };
  let o;
  if (!src.positions && src.v && src.i) {
    o = L.toMesh(src);
    o.mask = o.edges;
  } else {
    const P = f32(src.positions);
    if (!P || !P.length) return null;
    const n = P.length / 3,
      I = src.indices ? u32(src.indices) : Uint32Array.from({ length: n }, (_, i) => i);
    const fit = (a, s) => {
      a = a && a.length !== undefined ? f32(a) : null;
      return a && a.length === n * s ? a : null;
    };
    o = {
      positions: P,
      normals: fit(src.normals, 3),
      uvs: fit(src.uvs || src.uv, 2),
      ao: fit(src.ao, 1),
      mask: fit(src.mask, 1) || fit(src.edges, 1),
      indices: I,
      n,
      error: src.error,
      partIds: src.partIds?.length === n ? u32(src.partIds) : null,
    };
    let J = first(src, JK),
      W = first(src, WK),
      table = null;
    if (isObj(src.skin) && src.skin.joints && src.skin.weights) {
      table = src.skin.names;
      J = src.skin.joints;
      W = src.skin.weights;
    }
    if (isObj(W)) {
      table = W.joints || W.bones || W.names;
      J = W.index || W.indices || W.idx;
      W = W.weight || W.weights || W.w;
    }
    if (
      J &&
      W &&
      J.length &&
      J.length === W.length &&
      J.length % n === 0 &&
      (typeof J[0] === 'number' || typeof J[0] === 'string')
    ) {
      o.J = J;
      o.W = f32(W);
      o.K = J.length / n;
      const tb =
        table ||
        (Array.isArray(src.jointNames)
          ? src.jointNames
          : Array.isArray(src.bones) && src.bones.length
            ? src.bones
            : null);
      if (tb) o.table = tb.map((b) => (Array.isArray(b) ? b[0] : (b?.name ?? b)));
    } else if (typeof src.bone === 'string' || typeof src.bone === 'number') o.bone = src.bone;
    const sh = shapeListOf(src, n);
    if (sh.length) o.shapes = sh;
    const cr = [
      ...list(src.correctives),
      ...list(Array.isArray(src.shapes) ? src.shapes : []).filter((s) => s && s.joint != null && s.name == null),
    ].filter((c) => c && c.joint != null);
    if (cr.length)
      o.corr = cr.map((c) => ({ key: ckey(c), name: c.name ?? c.id, d: G.denseDelta(c, n) })).filter((c) => c.d);
    const b = src.bind || src.binding;
    if (isObj(b)) {
      const v = b.v || b.tri || b.indices,
        w = b.w || b.bary || b.weights;
      if (v?.length === n * 3 && w?.length === n * 3) o.bind = { tri: u32(v), bary: f32(w), given: true };
      else if (typeof b.shapes === 'function' && (b.count == null || b.count === n)) {
        //
        const have = new Set((o.shapes || []).map((q) => q.name)),
          more = shapeListOf({ shapes: b.shapes(), positions: P }, n).filter((q) => !have.has(q.name));
        if (more.length) o.shapes = [...(o.shapes || []), ...more];
      }
    }
    if (src.driven?.length)
      o.driven = src.driven
        .filter((d) => d?.drive && (d.positions || d.deltas || d.delta)?.length === n * 3)
        .map((d) => ({
          drive: d.drive,
          d: f32(d.positions || d.deltas || d.delta),
          dn: d.normals?.length === n * 3 ? f32(d.normals) : null,
        }));
  }
  if (o.error == null && m.error != null) o.error = m.error;
  for (let i = 0; i < o.indices.length; i++) if (o.indices[i] >= o.n) throw new Error('index out of range');
  if (off && (off[0] || off[1] || off[2])) {
    const P = Float32Array.from(o.positions);
    for (let i = 0; i < P.length; i += 3) {
      P[i] -= off[0];
      P[i + 1] -= off[1];
      P[i + 2] -= off[2];
    }
    o.positions = P;
  }
  if (!o.normals) {
    const g = G.groups(o.positions, null, o.n, 1e-5);
    o.normals = G.pick(G.groupNormals(o.positions, o.indices, g.group, g.nG), 3, g.group);
    for (let i = 0; i < o.n; i++)
      if (!o.normals[i * 3] && !o.normals[i * 3 + 1] && !o.normals[i * 3 + 2]) o.normals[i * 3 + 1] = 1;
  }
  return o;
}
function shapeListOf(src, n) {
  const out = [];
  let raw = src.shapes || src.morphs || src.targets;
  if (typeof raw === 'function') raw = raw();
  if (Array.isArray(raw)) raw = raw.filter((s) => s && !(s.joint != null && s.name == null));
  for (const s of G.shapeList(raw)) {
    let d = G.denseDelta(s, n);
    if (!d) continue;
    let dn = s.normals ? G.denseDelta(s, n, s.normals) : null;
    if (s.absolute) {
      const P = f32(src.positions);
      d = Float32Array.from(d, (v, i) => v - P[i]);
      if (dn && src.normals) {
        const N = f32(src.normals);
        dn = Float32Array.from(dn, (v, i) => v - N[i]);
      }
    }
    out.push({ name: s.name, d, dn });
  }
  return out;
}
/*                             */
function sub(m, idx) {
  const c = G.compact(idx, m.n),
    p = (a, s) => G.pick(a, s, c.map);
  const o = {
    ...m,
    positions: p(m.positions, 3),
    normals: p(m.normals, 3),
    uvs: p(m.uvs, 2),
    ao: p(m.ao, 1),
    mask: p(m.mask, 1),
    partIds: p(m.partIds, 1),
    indices: c.indices,
    n: c.n,
  };
  if (m.J) {
    o.J =
      Array.isArray(m.J) && typeof m.J[0] === 'string'
        ? Array.from(c.map).flatMap((v) => Array.from(m.J.slice(v * m.K, v * m.K + m.K)))
        : p(m.J, m.K);
    o.W = p(m.W, m.K);
  }
  if (m.shapes) o.shapes = m.shapes.map((s) => ({ name: s.name, d: p(s.d, 3), dn: p(s.dn, 3) }));
  if (m.corr) o.corr = m.corr.map((s) => ({ ...s, d: p(s.d, 3) }));
  if (m.bind) o.bind = { tri: p(m.bind.tri, 3), bary: p(m.bind.bary, 3) };
  if (m.driven) o.driven = m.driven.map((d) => ({ drive: d.drive, d: p(d.d, 3), dn: p(d.dn, 3) }));
  if (m.bind) o.bind = { ...o.bind, given: m.bind.given };
  return o;
}

//
function baseOf(C) {
  const np = C.parts.length,
    cnt = new Uint32Array(np + 1),
    nT = C.tPart.length;
  for (let t = 0; t < nT; t++) cnt[C.tPart[t] + 1] += 3;
  for (let i = 0; i < np; i++) cnt[i + 1] += cnt[i];
  const fill = cnt.slice(0, np),
    idx = new Uint32Array(nT * 3);
  for (let t = 0; t < nT; t++) {
    const o = fill[C.tPart[t]];
    fill[C.tPart[t]] += 3;
    idx[o] = C.I[t * 3];
    idx[o + 1] = C.I[t * 3 + 1];
    idx[o + 2] = C.I[t * 3 + 2];
  }
  const B = { C, idx: C.parts.map((_, i) => idx.subarray(cnt[i], cnt[i + 1])), parts: [], live: null };
  B.part = (i) => (B.parts[i] ||= makeBase(B, B.idx[i], i));
  //
  B.touch = (i) => {
    if (!B.live) {
      B.live = C.parts.map(() => []);
      const seen = new Int32Array(np).fill(-1);
      C.shapes.forEach((s, k) => {
        const hit = (v) => {
          const p = C.owner[v];
          if (seen[p] !== k) {
            seen[p] = k;
            B.live[p].push(k);
          }
        };
        const on = (v) =>
          s.d[v * 3] ||
          s.d[v * 3 + 1] ||
          s.d[v * 3 + 2] ||
          (s.dn && (s.dn[v * 3] || s.dn[v * 3 + 1] || s.dn[v * 3 + 2]));
        if (s.idx) {
          for (const v of s.idx) if (on(v)) hit(v);
        } else for (let v = 0; v < C.n; v++) if (on(v)) hit(v);
      });
    }
    return B.live[i];
  };
  return B;
}
function makeBase(B, gidx, part) {
  const C = B.C,
    c = G.compact(gidx, C.n),
    p = (a, s) => G.pick(a, s, c.map);
  const m = {
    positions: p(C.P, 3),
    normals: p(C.N, 3),
    uvs: p(C.UV, 2),
    ao: p(C.AO, 1),
    mask: p(C.MK, 1),
    indices: c.indices,
    n: c.n,
    map: c.map,
    gidx,
    part,
  };
  m.box = G.box(m.positions);
  //
  const acc = new Float64Array(C.bones.length);
  for (let i = 0; i < c.n; i++) for (let q = 0; q < C.K; q++) acc[C.J[c.map[i] * C.K + q]] += C.W[c.map[i] * C.K + q];
  let b = 0,
    tot = 0;
  for (let k = 0; k < acc.length; k++) {
    tot += acc[k];
    if (acc[k] > acc[b]) b = k;
  }
  m.bone = b;
  m.rigid = acc[b] > tot * 0.999;
  m.owners = [...new Set(Array.from(c.map, (v) => C.owner[v]))];
  m.shapes = () => (m._sh ||= [...new Set(m.owners.flatMap((o) => B.touch(o)))]);
  m.find = () => (m._find ||= G.locator(m.positions, m.indices));
  m.border = () => (m._b ||= G.border(m.positions, m.indices));
  m.edge = () => (m._e ||= G.meanEdge(m.positions, m.indices));
  return m;
}

//
function stateAt(it, fr) {
  if (!it.on.has(fr.shot.id)) return null;
  let st;
  try {
    st = it.I.at(fr.local + it.from, fr);
  } catch {
    return null;
  }
  if (!st || !it.host) return st;
  const h = it.host(fr);
  if (!h) return null;
  return { ...st, m: A.m4mul(h, st.m) };
}
/*                                                                                                                      */
function endViews(ctx, views = []) {
  const out = views.slice(),
    camAt = ctx.camAt || ctx.film.cameraAt;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm = (a) => {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    };
  try {
    ctx.film.shots.forEach((s, si) => {
      const ts = [0.001, Math.max(0, s.duration - 0.001)];
      if (s.duration > 6) for (let k = 1; k < 8; k++) ts.push((s.duration * k) / 8); //
      for (const t of ts) {
        const c = camAt(s.start + t),
          f = norm(sub(c.target, c.position)),
          r = norm(cross(f, c.up || [0, 1, 0]));
        out.push({
          pos: [...c.position],
          fwd: f,
          right: r,
          up: cross(r, f),
          fov: c.fovY,
          tanY: Math.tan((c.fovY * Math.PI) / 360),
          shot: s.id,
          shotIndex: si,
          t,
          time: s.start + t,
        });
      }
    });
  } catch {
    return [];
  }
  return out;
}
function samplesOf(ctx, items, views) {
  const out = [];
  for (const it of items)
    for (const v of views) {
      if (!it.on.has(v.shot)) continue;
      const st = stateAt(it, ctx.W.fAt(v.time, v.shotIndex));
      if (st) out.push({ v, st });
    }
  return out;
}
const boneM = (st, b) => (st.S && b >= 0 ? A.m4mul(st.m, st.S.subarray(b * 16, b * 16 + 16)) : st.m);
/*                                                               */
function viewsFor(S, base, off) {
  const out = [];
  for (const { v, st } of S) {
    let M = boneM(st, base.bone);
    if (!st.S && base.n) {
      //
      const P = posedBase(base, st);
      if (P) {
        const c = G.box(P).sphere;
        M = A.m4mul(st.m, A.m4([c[0] - base.box.sphere[0], c[1] - base.box.sphere[1], c[2] - base.box.sphere[2]]));
      }
    }
    const q = L.localView(v, M);
    if (off) q.pos = [q.pos[0] + off[0], q.pos[1] + off[1], q.pos[2] + off[2]];
    out.push(q);
  }
  return out;
}
function cacheFrame(C, st) {
  if (st.P) return { P: st.P, o: 0 };
  if (!C.cache) return null;
  const K = C.cache;
  let f = Math.round((st.t - K.start) * K.fps);
  f = K.loop ? ((f % K.frames) + K.frames) % K.frames : Math.max(0, Math.min(K.frames - 1, f));
  return { P: K.data, o: f * C.n0 * 3 };
}
function posedBase(base, st) {
  const C = base.C,
    F = cacheFrame(C, st);
  if (!F) return null;
  const step = Math.max(1, Math.floor(base.n / 64)),
    out = [];
  for (let i = 0; i < base.n; i += step) {
    const g = base.map[i],
      j = F.o + (C.from ? C.from[g] : g) * 3;
    out.push(F.P[j], F.P[j + 1], F.P[j + 2]);
  }
  return out;
}

/*                                   */
function infoBase(X, base) {
  if (base.info) return base.info;
  const C = X.C,
    pc = base.part >= 0 ? X.pieces[base.part] : null,
    p = base.part >= 0 ? C.parts[base.part] : null;
  let o;
  const off = base.off,
    same = pc?.piece && !base.cut && pc.piece.positions?.length === base.n * 3;
  if (same) {
    o = { ...pc.piece, n: base.n };
    if (X.native) o.positions = base.positions;
    if (!o.edges && base.mask) o.edges = base.mask;
  } else {
    o = {
      ...(pc?.piece && !base.cut
        ? { ...pc.piece, joints: undefined, weights: undefined, correctives: undefined, fallbackSkin: undefined }
        : {}),
      name: pc?.piece?.name ?? p?.name ?? C.name,
      positions: off ? Float32Array.from(base.positions, (v, i) => v + off[i % 3]) : base.positions,
      normals: base.normals,
      uvs: base.uvs,
      ao: base.ao,
      edges: base.mask,
      mask: base.mask,
      indices: base.indices,
      n: base.n,
    };
    if (!X.crewBody) {
      const C0 = C.plain || C;
      o.joints = o.skinIndex = G.pick(C0.J, C.K, base.map);
      o.weights = o.skinWeight = G.pick(C0.W, C.K, base.map);
      o.bones = C0.bones.map((b) => ({ name: b.name, parent: b.parent, at: b.at }));
      let sh;
      Object.defineProperty(o, 'shapes', {
        enumerable: true,
        configurable: true,
        get: () =>
          (sh ||= base
            .shapes()
            .filter((k) => !C.shapes[k].fold)
            .map((k) => ({ name: C.shapes[k].name, positions: G.pick(C.shapes[k].d, 3, base.map) }))),
        set: (v) => {
          sh = v;
        },
      });
    }
  }
  if (o.dense) {
    const dsc = Object.getOwnPropertyDescriptors(o);
    delete dsc.dense;
    o = Object.defineProperties({}, dsc);
  }
  if (p && o.material === undefined) o.material = p.spec;
  if (!same)
    Object.defineProperty(o, 'modelVertex', {
      value: C.from ? Uint32Array.from(base.map, (v) => C.from[v]) : base.map,
      enumerable: false,
    });
  if (base.part < 0) {
    o.partIds = Uint32Array.from(base.map, (v) => C.owner[v]);
    o.parts = C.parts.map((q, i) => ({ ...q.src, dense: undefined, index: i }));
  }
  return (base.info = o);
}
function infoFor(X, src, base, bounds) {
  const views = (base.views ||= viewsFor(X.S, base, base.off));
  const ib = infoBase(X, base);
  const m = { positions: ib.positions.length === base.n * 3 ? f32(ib.positions) : base.positions };
  const info = L.buildInfo(src.cover === 'all' ? { ...src, reach: Infinity } : src, m, views, {
    bounds,
    budget: src.maxTriangles || Math.min(2e5, Math.max(2e4, (base.indices.length / 3) * 8)),
  });
  if (info) {
    info.base = ib;
    info.character = X.C.name;
    info.part = base.part >= 0 ? X.C.parts[base.part].name : null;
    const pc = base.part >= 0 ? X.pieces[base.part]?.piece : null;
    info.piece = pc || ib;
    if (X.proxy) info.proxy = X.proxy;
    info.shot = X.shot;
    info.views.forEach((v, i) => {
      v.right = views[i].right;
      v.up = views[i].up;
    });
    //
    const cov = coverOf(X, base, src),
      plain = info.pixelAt,
      o = base.off || [0, 0, 0];
    info.pixels = cov ? cov.px.slice() : new Float32Array(base.n).fill(info.pixel);
    info.pixelAt = cov
      ? (x, y, z, nx) => {
          if (nx === undefined) return plain(x, y, z);
          const p = cov.at(x - o[0], y - o[1], z - o[2]);
          return p < 0 ? plain(x, y, z) : p;
        }
      : (x, y, z) => plain(x, y, z);
  }
  return info;
}
const everywhere = (src) =>
  LOD.cfg.cover === 'all' ||
  (LOD.cfg.force != null && LOD.cfg.force !== 'base') ||
  src?.cover === 'all' ||
  src?.displace?.cover === 'all';
/*                                                                                      */
function coverOf(X, base, src) {
  if (everywhere(src) || !X.S?.length || !base.n) return null;
  if (!base.cov) {
    const t0 = now();
    X.S2 ||= [...X.S, ...samplesOf(X.ctx, X.items, X.ends)];
    const c = (base.cov = VW.coverage(X.C, base, X.S2, (st) => basePose(X, base, st), X.two));
    let f;
    c.at = (x, y, z) => (f ||= VW.fieldOf(base, c.px, -1))(x, y, z);
    spent('view', t0);
  }
  return base.cov;
}
function pixelFor(X, base) {
  if (base.pixel !== undefined) return base.pixel;
  const views = (base.views ||= viewsFor(X.S, base, base.off)),
    s = base.box.sphere,
    o = base.off || [0, 0, 0];
  let px = L.pixelAt(views, s[0] + o[0], s[1] + o[1], s[2] + o[2], s[3]);
  const all = LOD.cfg.cover === 'all' || (LOD.cfg.force != null && LOD.cfg.force !== 'base');
  if (all && !(px < 0.0015)) px = 0.0015;
  return (base.pixel = px);
}

//
function displace(X, base, d, src) {
  const flat = new Set(list(src.flat)),
    off = base.off || [0, 0, 0];
  let edge = d.edge;
  const cov = coverOf(X, base, src);
  if (cov) {
    if (!(cov.min < Infinity)) {
      HALF.left.sources++;
      return null;
    }
    //
    const k = (edge == null ? 4 : 3) * Math.min(4, Math.max(1, LOD.cfg.error * (src.bias || 1))),
      e0 = edge,
      at = cov.at;
    const want =
      typeof e0 === 'function' ? (base.off ? (x, y, z) => e0(x + off[0], y + off[1], z + off[2]) : e0) : () => e0 || 0;
    edge = (x, y, z) => {
      let p = at(x, y, z);
      if (p < 0) p = cov.min;
      return Math.max(want(x, y, z), p * k);
    };
  } else if (edge == null) {
    const px = pixelFor(X, base);
    edge = isFinite(px) ? px * 4 : base.edge() / 3;
  } else if (typeof edge === 'function' && base.off) {
    const e0 = edge;
    edge = (x, y, z) => e0(x + off[0], y + off[1], z + off[2]);
  }
  const cap = d.maxTriangles || src.maxTriangles || 2.5e5;
  const D = densify(
    { positions: base.positions, normals: base.normals, indices: base.indices },
    { edge, smooth: d.smooth || 0, maxTriangles: Math.max(cap, base.indices.length / 3) },
  );
  const n = D.positions.length / 3,
    I = D.indices,
    B = G.parentBind(D.parents, D.sourceCount, n);
  const flatMask = flat.has('mask') || flat.has('edges');
  const m = {
    positions: D.positions.slice(),
    normals: D.normals,
    indices: I,
    n,
    bind: B,
    displaced: true,
    uvs: base.uvs ? interpolate(D, base.uvs, 2, 2, 0, flat.has('uvs')) : null,
    ao: base.ao ? interpolate(D, base.ao, 1) : null,
    mask: base.mask ? interpolate(D, base.mask, 1, 1, 0, flatMask) : null,
  };
  const W = weld({ positions: D.positions, indices: I, weldTolerance: 1e-6 }),
    id = W.id,
    nw = W.count;
  let pin = new Uint8Array(nw);
  if (d.pinBorder !== false) {
    pin = G.openVerts(I, id, nw);
    if (d.smooth)
      for (let i = 0; i < n; i++)
        if (pin[id[i]])
          for (let k = 0; k < 3; k++) {
            let v = 0;
            for (let q = 0; q < 3; q++) v += base.positions[B.tri[i * 3 + q] * 3 + k] * B.bary[i * 3 + q];
            m.positions[i * 3 + k] = v;
          }
  }
  const R = m.positions.slice(),
    N = D.normals,
    GN = new Float32Array(nw * 3),
    rep = new Int32Array(nw).fill(-1);
  for (let i = 0; i < I.length; i++) {
    const g = id[I[i]];
    if (rep[g] < 0) rep[g] = I[i];
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) GN[id[i] * 3 + k] += N[i * 3 + k];
  for (let g = 0; g < nw * 3; g += 3) {
    const l = Math.hypot(GN[g], GN[g + 1], GN[g + 2]) || 1;
    GN[g] /= l;
    GN[g + 1] /= l;
    GN[g + 2] /= l;
  }
  const at = { u: 0, v: 0, vertex: 0, edge: 0, modelVertex: 0 },
    CF = X.C.from;
  //
  const fade = cov && cov.share < 1 ? interpolate(D, VW.fadeOf(cov, base.indices), 1) : null;
  const field = (Ly) => {
    const S = Ly.map ? L.sampler({ height: Ly.map.width, ...Ly.map }) : null,
      fn = Ly.fn,
      F = new Float32Array(nw * 3),
      O = new Float32Array(n * 3);
    if (!S && !fn) return O;
    for (let g = 0; g < nw; g++) {
      const i = rep[g];
      if (i < 0 || pin[g]) continue;
      const fw = fade ? fade[i] : 1;
      if (fw <= 0) continue;
      at.u = m.uvs ? m.uvs[i * 2] : 0;
      at.v = m.uvs ? m.uvs[i * 2 + 1] : 0;
      at.vertex = B.tri[i * 3];
      at.edge = D.edge[i];
      at.modelVertex = CF ? CF[base.map[at.vertex]] : base.map[at.vertex];
      const nx = GN[g * 3],
        ny = GN[g * 3 + 1],
        nz = GN[g * 3 + 2];
      let h = S ? S(at.u, at.v) : 0;
      const r = fn ? fn(R[i * 3] + off[0], R[i * 3 + 1] + off[1], R[i * 3 + 2] + off[2], nx, ny, nz, at) : 0;
      if (typeof r === 'number') h += r;
      h = h || 0;
      const vec = r && typeof r === 'object';
      F[g * 3] = (nx * h + (vec ? +r[0] || 0 : 0)) * fw;
      F[g * 3 + 1] = (ny * h + (vec ? +r[1] || 0 : 0)) * fw;
      F[g * 3 + 2] = (nz * h + (vec ? +r[2] || 0 : 0)) * fw;
    }
    for (let i = 0; i < n; i++) {
      const g = id[i] * 3;
      O[i * 3] = F[g];
      O[i * 3 + 1] = F[g + 1];
      O[i * 3 + 2] = F[g + 2];
    }
    return O;
  };
  const full = R.slice(),
    driven = [];
  const top = d.fn || d.map,
    shared = (!top && d.drive) || src.drive || null;
  for (const Ly of [...(top ? [d] : []), ...list(d.layers)]) {
    if (!Ly) continue;
    const O = field(Ly),
      dr = Ly.drive || shared;
    for (let i = 0; i < n * 3; i++) full[i] += O[i];
    if (dr && X.skinned && driveSlot(X, dr, base) >= 0) {
      const lo = Math.max(0, Math.min(1, dr.min ?? Ly.min ?? d.min ?? 0));
      for (let i = 0; i < n * 3; i++) {
        m.positions[i] += O[i] * lo;
        O[i] *= 1 - lo;
      }
      driven.push({ drive: dr, d: O });
    } else for (let i = 0; i < n * 3; i++) m.positions[i] += O[i];
  }
  let depth = 0;
  for (let i = 0; i < n * 3; i += 3)
    depth = Math.max(depth, Math.hypot(full[i] - R[i], full[i + 1] - R[i + 1], full[i + 2] - R[i + 2]));
  m.depth = depth;
  //
  const g = G.groups(R, N, n, 1e-5),
    g0 = G.groupNormals(R, I, g.group, g.nG);
  let agree = 0;
  for (let i = 0; i < n; i += 7) for (let k = 0; k < 3; k++) agree += g0[g.group[i] * 3 + k] * N[i * 3 + k];
  const sg = agree < 0 ? -1 : 1;
  const bend = (P) => {
    const g1 = G.groupNormals(P, I, g.group, g.nG),
      o = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const q = g.group[i] * 3;
      const x = N[i * 3] + sg * (g1[q] - g0[q]),
        y = N[i * 3 + 1] + sg * (g1[q + 1] - g0[q + 1]),
        z = N[i * 3 + 2] + sg * (g1[q + 2] - g0[q + 2]),
        l = Math.hypot(x, y, z) || 1;
      o[i * 3] = x / l;
      o[i * 3 + 1] = y / l;
      o[i * 3 + 2] = z / l;
    }
    return o;
  };
  m.normals = bend(m.positions);
  if (driven.length) {
    for (const q of driven) {
      const P = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i++) P[i] = m.positions[i] + q.d[i];
      const n1 = bend(P);
      for (let i = 0; i < n * 3; i++) n1[i] -= m.normals[i];
      q.dn = n1;
    }
    m.driven = driven;
    m.full = full;
  }
  if (d.ao) {
    const k = d.ao === true ? 0.5 : +d.ao;
    m.ao = m.ao ? m.ao.slice() : new Float32Array(n).fill(1);
    for (let i = 0; i < n; i++) {
      const h =
        (full[i * 3] - R[i * 3]) * N[i * 3] +
        (full[i * 3 + 1] - R[i * 3 + 1]) * N[i * 3 + 1] +
        (full[i * 3 + 2] - R[i * 3 + 2]) * N[i * 3 + 2];
      if (h < 0 && depth > 0) m.ao[i] *= 1 - k * Math.min(1, -h / depth);
    }
  }
  return m;
}

//
/*                                                                                                              */
function givenBind(X, base, m) {
  const { tri, bary } = m.bind,
    P = base.positions,
    Q = m.positions,
    n = m.n,
    st = Math.max(1, Math.floor(n / 200));
  const err = (T) => {
    let e = 0,
      c = 0;
    for (let i = 0; i < n; i += st) {
      let x = 0,
        y = 0,
        z = 0;
      for (let k = 0; k < 3; k++) {
        const v = T[i * 3 + k],
          w = bary[i * 3 + k];
        if (!(v >= 0 && v < base.n)) return Infinity;
        x += P[v * 3] * w;
        y += P[v * 3 + 1] * w;
        z += P[v * 3 + 2] * w;
      }
      e += Math.hypot(x - Q[i * 3], y - Q[i * 3 + 1], z - Q[i * 3 + 2]);
      c++;
    }
    return e / (c || 1);
  };
  const ok = Math.max(base.edge() * 2, 0.01);
  let best = tri,
    be = err(tri);
  if (be > base.edge() * 0.5) {
    const C = X.C,
      inv = new Int32Array(C.n).fill(-1);
    for (let i = 0; i < base.n; i++) inv[base.map[i]] = i;
    const seen = G.compact(base.gidx, C.n, false).map;
    const tries = [(v) => (v < seen.length ? inv[seen[v]] : -1), (v) => (v < C.n ? inv[v] : -1)];
    for (const f of tries) {
      const T = Int32Array.from(tri, f),
        e = err(T);
      if (e < be * 0.5) {
        be = e;
        best = T;
      }
    }
  }
  return be <= Math.max(ok, base.box.sphere[3] * 0.25)
    ? { tri: best instanceof Uint32Array ? best : Uint32Array.from(best), bary }
    : null;
}
let BOUND = new Map(); //
const same = (a, b) => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
function bindMesh(X, base, m) {
  if (m.bind && !m.bind.lazy) {
    if (!m.bind.given) return m.bind;
    const g = givenBind(X, base, m);
    if (g) return (m.bind = g);
    m.bind = null;
  }
  const P = m.positions,
    BI = base.indices,
    had = BOUND.get(P);
  if (had) for (const e of had) if (same(e.I, BI) && same(e.P, base.positions)) return (m.bind = e.b);
  const t0 = now();
  const find = base.find(),
    n = m.n,
    tri = new Uint32Array(n * 3),
    bary = new Float32Array(n * 3),
    dist = new Float32Array(n),
    o = { tri: -1, b: [1, 0, 0], d: 0 };
  for (let i = 0; i < n; i++) {
    find(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], o);
    const t = Math.max(o.tri, 0) * 3,
      j = i * 3;
    tri[j] = BI[t];
    tri[j + 1] = BI[t + 1];
    tri[j + 2] = BI[t + 2];
    bary[j] = o.b[0];
    bary[j + 1] = o.b[1];
    bary[j + 2] = o.b[2];
    dist[i] = o.d < Infinity ? o.d : 0;
  }
  spent('bind', t0);
  const b = { tri, bary, dist };
  if (had) had.push({ I: BI, P: base.positions, b });
  else BOUND.set(P, [{ I: BI, P: base.positions, b }]);
  return (m.bind = b);
}
/*                                                                                    */
function solid(base) {
  if (base._solid !== undefined) return base._solid;
  const C = base.C,
    K = C.K;
  let ok = base.rigid && base.n > 0 && !C.softPress && !base.shapes().length;
  if (ok) {
    const g = base.map[0] * K,
      j = C.J[g];
    for (let i = 0; i < base.n && ok; i++) {
      const o = base.map[i] * K;
      if (C.J[o] !== j || !(C.W[o] > 0.9999)) ok = false;
    }
  }
  return (base._solid = ok);
}
const even = (a) => {
  if (!a) return true;
  for (let i = 1; i < a.length; i++) if (a[i] !== a[0]) return false;
  return true;
};
/*                                                                           */
function lazyBind(X, base, m, src, hasUv, flat) {
  const C = X.C;
  if (m.bind || !X.skinned || src.drive || m.driven || m.n < 1000 || !solid(base)) return null;
  if ((!m.uvs && C.UV) || (!m.ao && C.AO && !even(base.ao)) || (!m.mask && C.MK && !even(base.mask))) return null;
  const t0 = now(),
    find = base.find(),
    BI = base.indices,
    P = m.positions,
    st = Math.max(1, Math.floor(m.n / 300)),
    k = Math.ceil(m.n / st);
  const tri = new Uint32Array(k * 3),
    bary = new Float32Array(k * 3),
    uv = new Float32Array(k * 2),
    dist = new Float64Array(k),
    o = { tri: -1, b: [1, 0, 0], d: 0 };
  for (let i = 0, j = 0; i < m.n; i += st, j++) {
    find(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], o);
    const t = Math.max(o.tri, 0) * 3;
    for (let q = 0; q < 3; q++) {
      tri[j * 3 + q] = base.map[BI[t + q]];
      bary[j * 3 + q] = o.b[q];
    }
    uv[j * 2] = m.uvs ? m.uvs[i * 2] : 0;
    uv[j * 2 + 1] = m.uvs ? m.uvs[i * 2 + 1] : 0;
    dist[j] = o.d < Infinity ? o.d : 0;
  }
  const own =
    !(C.TG && hasUv && m.uvs && !flat.has('uvs') && !src.add && src.tangents !== 'own') ||
    !G.sameLayout(uv, tri, bary, C.UV, base);
  spent('bind', t0);
  if (!own) return null;
  const T = new Uint32Array(m.n * 3),
    W = new Float32Array(m.n * 3);
  for (let i = 0; i < m.n * 3; i += 3) {
    T[i] = BI[0];
    T[i + 1] = BI[1];
    T[i + 2] = BI[2];
    W[i] = 1;
  }
  return (m.bind = { tri: T, bary: W, lazy: dist });
}

/*                                                                                                */
function seamOf(base, m, B) {
  const bd = base.border();
  if (!bd.edges.length) return null;
  const on = new Uint8Array(m.n),
    tol = Math.max(2e-4, base.edge() * 0.05);
  let any = false;
  let fb = null;
  const far = base.edge() * 0.5;
  for (let i = 0; i < m.n; i++) {
    let w = 0;
    for (let k = 0; k < 3; k++) if (bd.on[B.tri[i * 3 + k]]) w += B.bary[i * 3 + k];
    if (
      w > 0.98 &&
      (!B.dist || B.dist[i] < tol || (B.dist[i] < far && (fb ||= G.border(m.positions, m.indices)).on[i]))
    ) {
      on[i] = 1;
      any = true;
    }
  }
  return any ? on : null;
}

function ownSkin(X, m, src) {
  const C = X.C,
    nb = C.bones.length,
    n = m.n,
    K = m.J && m.K > 4 ? 8 : C.K;
  if (C.jointHelp) return null;
  const J = new Uint16Array(n * K),
    W = new Float32Array(n * K);
  if (!m.J) {
    if (m.bone == null || X.crew || src.bind === 'cage') return null;
    const b = typeof m.bone === 'number' ? m.bone : C.bIndex.get(m.bone);
    if (b == null || b >= nb) return null;
    for (let i = 0; i < n; i++) {
      J[i * K] = b;
      W[i * K] = 1;
    }
    return { J, W, K };
  }
  const map = m.table ? m.table.map((b) => (typeof b === 'number' ? b : (C.bIndex.get(b) ?? -1))) : null;
  const k = m.K,
    ord = Array.from({ length: k }, (_, i) => i);
  for (let i = 0; i < n; i++) {
    if (k > K) ord.sort((a, b) => m.W[i * k + b] - m.W[i * k + a]);
    let s = 0;
    for (let q = 0; q < Math.min(k, K); q++) {
      const w = Math.max(0, m.W[i * k + ord[q]] || 0);
      if (!w) continue;
      let j = m.J[i * k + ord[q]];
      if (typeof j === 'string') j = C.bIndex.get(j) ?? -1;
      else if (map) j = map[j] ?? -1;
      if (!(j >= 0 && j < nb)) return null;
      J[i * K + q] = j;
      W[i * K + q] = w;
      s += w;
    }
    if (s > 0) for (let q = 0; q < K; q++) W[i * K + q] /= s;
    else return null;
  }
  return { J, W, K };
}
const widen = (a, n, k0, k1) => {
  if (k0 === k1) return a;
  const o = new a.constructor(n * k1);
  for (let i = 0; i < n; i++) for (let q = 0; q < k0; q++) o[i * k1 + q] = a[i * k0 + q];
  return o;
};

/*                                                                                              */
function dress(X, base, m, src) {
  if (m.dressed) return m;
  const C = X.C,
    K = C.K,
    flat = new Set(list(src.flat));
  const hasUv = !!C.UV && (base.part < 0 || C.parts[base.part].uv !== false);
  let B = lazyBind(X, base, m, src, hasUv, flat) || bindMesh(X, base, m),
    U = null;
  if (!m.uvs && hasUv && !m.displaced && !flat.has('uvs')) {
    const t0 = now();
    U = G.carryUv(base, m, B);
    spent('bind', t0);
    if (U) {
      const dist = B.dist ? G.pick(B.dist, 1, U.from) : undefined;
      Object.assign(m, grow(m, U.from, U.indices));
      B = m.bind = { tri: G.pick(B.tri, 3, U.from), bary: G.pick(B.bary, 3, U.from), dist };
      m.uvs = U.uvs;
    }
  }
  const n = m.n;
  const gtri = new Uint32Array(n * 3);
  for (let i = 0; i < n * 3; i++) gtri[i] = base.map[B.tri[i]];
  const bary = B.bary;
  m.gtri = gtri;
  m.bary = bary;
  const cage = m.displaced || src.bind === 'cage' || !X.skinned;
  //
  const asked = src.bind === 'own' || src.bind === 'skin';
  const trust = !X.crewBody || asked || (X.native && !m.whole);
  let seam;
  const lock = () => (seam === undefined ? (seam = src.add ? null : seamOf(base, m, B)) : seam);
  let sk = cage || !trust ? null : ownSkin(X, m, src);
  m.ownSkin = !!sk;
  if (sk) {
    const on = lock();
    if (on) {
      const at = [];
      for (let i = 0; i < n; i++) if (on[i]) at.push(i);
      const map = Uint32Array.from(at),
        inh = G.carrySkin(G.pick(gtri, 3, map), G.pick(bary, 3, map), map.length, C.J, C.W, K),
        k2 = sk.K;
      for (let j = 0; j < map.length; j++) {
        const i = map[j];
        for (let q = 0; q < k2; q++) {
          sk.J[i * k2 + q] = q < K ? inh.J[j * K + q] : 0;
          sk.W[i * k2 + q] = q < K ? inh.W[j * K + q] : 0;
        }
      }
    }
  } else {
    sk = G.carrySkin(gtri, bary, n, C.J, C.W, K);
    sk.K = K;
  }
  m.sJ = sk.J;
  m.sW = sk.W;
  m.sK = sk.K;
  if (!m.uvs && C.UV) {
    m.uvs = G.carry(gtri, bary, n, C.UV, 2, flat.has('uvs'));
    m.baseUv = !flat.has('uvs');
  }
  //
  if (C.TG && hasUv && m.uvs && !B.lazy && !flat.has('uvs') && !src.add && src.tangents !== 'own') {
    const t = U ? U.tri.map((v) => base.map[v]) : gtri,
      w = U ? U.bary : bary;
    m.tg = G.carryTangents(m, t, w, C.TG, m.baseUv || m.displaced || U ? null : C.UV, base);
  }
  if (!m.ao && C.AO) m.ao = G.carry(gtri, bary, n, C.AO, 1);
  if (!m.mask && C.MK) m.mask = G.carry(gtri, bary, n, C.MK, 1, flat.has('mask') || flat.has('edges'));
  //
  const sh = new Map(),
    own = new Map();
  if (!cage && trust && m.shapes)
    for (const s of m.shapes) {
      const k = C.sIndex.get(s.name) ?? C.sIndex.get(X.table?.[s.name]);
      if (k !== undefined) own.set(k, s);
    }
  if (!cage && m.corr && X.table && !m.whole)
    for (const c of m.corr) {
      const k = C.sIndex.get(X.table[c.key]);
      if (k === undefined) continue;
      const e = own.get(k);
      own.set(k, { d: e ? Float32Array.from(e.d, (v, i) => v + c.d[i]) : c.d, dn: null });
    }
  for (const k of new Set([...base.shapes(), ...own.keys()])) {
    const s = C.shapes[k],
      o = own.get(k);
    let d, dn;
    if (o) {
      d = o.d;
      dn = o.dn;
      const on = lock();
      if (on) {
        d = d.slice();
        for (let i = 0; i < n; i++)
          if (on[i])
            for (let q = 0; q < 3; q++)
              d[i * 3 + q] =
                s.d[gtri[i * 3] * 3 + q] * bary[i * 3] +
                s.d[gtri[i * 3 + 1] * 3 + q] * bary[i * 3 + 1] +
                s.d[gtri[i * 3 + 2] * 3 + q] * bary[i * 3 + 2];
      }
    } else {
      d = G.carry(gtri, bary, n, s.d, 3);
      dn = s.dn ? G.carry(gtri, bary, n, s.dn, 3) : null;
    }
    sh.set(k, { d, dn });
  }
  if (src.drive && !m.displaced && !m.driven && X.skinned && driveSlot(X, src.drive, base) >= 0) {
    //
    const R0 = G.carry(gtri, bary, n, C.P, 3),
      lo = Math.max(0, Math.min(1, src.drive.min ?? 0)),
      d = new Float32Array(n * 3),
      P0 = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) {
      const v = m.positions[i] - R0[i];
      P0[i] = R0[i] + v * lo;
      d[i] = v * (1 - lo);
    }
    m.full = m.positions;
    m.positions = P0;
    m.driven = [{ drive: src.drive, d }];
  }
  m.ownShapes = own.size;
  if (m.driven && X.skinned)
    for (const q of m.driven) {
      const k = driveSlot(X, q.drive, base);
      if (k < 0) continue;
      const e = sh.get(k);
      if (e) {
        const d = e.d.slice();
        for (let i = 0; i < n * 3; i++) d[i] += q.d[i];
        let dn = e.dn || q.dn || null;
        if (e.dn && q.dn) {
          dn = e.dn.slice();
          for (let i = 0; i < n * 3; i++) dn[i] += q.dn[i];
        }
        sh.set(k, { d, dn });
      } else sh.set(k, { d: q.d, dn: q.dn || null });
    }
  m.sh = sh;
  m.dressed = true;
  return m;
}

/*                                        */
function grow(m, map, indices) {
  const p = (a, s) => G.pick(a, s, map);
  const o = {
    positions: p(m.positions, 3),
    normals: p(m.normals, 3),
    ao: p(m.ao, 1),
    mask: p(m.mask, 1),
    partIds: p(m.partIds, 1),
    indices,
    n: map.length,
  };
  if (m.J) {
    o.J =
      Array.isArray(m.J) && typeof m.J[0] === 'string'
        ? Array.from(map).flatMap((v) => Array.from(m.J.slice(v * m.K, v * m.K + m.K)))
        : p(m.J, m.K);
    o.W = p(m.W, m.K);
  }
  if (m.shapes) o.shapes = m.shapes.map((s) => ({ name: s.name, d: p(s.d, 3), dn: p(s.dn, 3) }));
  if (m.corr) o.corr = m.corr.map((s) => ({ ...s, d: p(s.d, 3) }));
  if (m.driven) o.driven = m.driven.map((d) => ({ drive: d.drive, d: p(d.d, 3), dn: p(d.dn, 3) }));
  return o;
}

//
function driveSlot(X, d, base) {
  if (X.drives.has(d)) return X.drives.get(d);
  const C = X.C,
    fn = driveFn(C, d, X, base);
  let k = -1;
  if (fn) {
    k = C.shapes.length + X.extra.length;
    X.extra.push({ name: 'lod.drive.' + X.extra.length, fn });
  } else warn(`chars: ${C.name}: drive ${JSON.stringify(d)} names nothing known`);
  X.drives.set(d, k);
  return k;
}
const ramp = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a || 1e-6)));
function parentOf(C, b) {
  if (C.bones[b].parent >= 0) return C.bones[b].parent;
  //
  const nm = C.bones[b].name,
    m = /^(.*?)(_[LR])?$/.exec(nm),
    s = m[2] || '';
  const up = {
    forearm: 'upperarm',
    hand: 'forearm',
    upperarm: 'clavicle',
    shin: 'thigh',
    foot: 'shin',
    thigh: 'pelvis',
    head: 'chest',
    neck: 'chest',
    chest: 'waist',
    waist: 'pelvis',
    clavicle: 'chest',
    toe: 'foot',
  }[m[1]];
  for (const c of up ? [up + s, up] : []) if (C.bIndex.has(c)) return C.bIndex.get(c);
  const f = /^(.*?)(\d)(_[LR])$/.exec(nm);
  if (f) {
    const c = +f[2] > 1 ? `${f[1]}${+f[2] - 1}${f[3]}` : `hand${f[3]}`;
    if (C.bIndex.has(c)) return C.bIndex.get(c);
  }
  return C.bIndex.get('pelvis') ?? (b > 0 ? 0 : -1);
}
function bendDeg(S, b, p) {
  const o = b * 16;
  let tr;
  const col = (q, c) => {
    const l = Math.hypot(S[q + c], S[q + c + 1], S[q + c + 2]) || 1;
    return [S[q + c] / l, S[q + c + 1] / l, S[q + c + 2] / l];
  };
  if (p >= 0) {
    tr = 0;
    for (let c = 0; c < 12; c += 4) {
      const a = col(o, c),
        e = col(p * 16, c);
      tr += a[0] * e[0] + a[1] * e[1] + a[2] * e[2];
    }
  } else tr = col(o, 0)[0] + col(o, 4)[1] + col(o, 8)[2];
  return (Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) * 180) / Math.PI;
}
function aliasOf(C, name, base) {
  const m = /^([a-zA-Z]+?\d?)[_.\-]?([LRlr])?$/.exec(name);
  if (!m) return null;
  const b =
    { elbow: 'forearm', knee: 'shin', wrist: 'hand', shoulder: 'upperarm', hip: 'thigh', ankle: 'foot' }[
      m[1].toLowerCase()
    ] || m[1].toLowerCase();
  const s = (m[2] || (base && base.box.sphere[0] < 0 ? 'R' : 'L')).toUpperCase();
  return C.bIndex.has(b) ? b : C.bIndex.has(`${b}_${s}`) ? `${b}_${s}` : null;
}
function driveFn(C, d, X, base) {
  if (typeof d === 'string') d = C.sIndex.has(d) || X?.table?.[d] ? { shape: d } : { bone: d };
  if (typeof d === 'function') return (st) => ramp(+d(st.t, st) || 0, 0, 1);
  if (Array.isArray(d)) {
    const fs = d.map((q) => driveFn(C, q, X, base)).filter(Boolean);
    return fs.length ? (st) => Math.max(...fs.map((f) => f(st))) : null;
  }
  if (!isObj(d)) return null;
  const val = d.value ?? d.fn ?? d.at;
  if (typeof val === 'function') return (st) => ramp(+val(st.t, st) || 0, d.from ?? 0, d.to ?? 1);
  if (typeof d.value === 'number') return () => ramp(d.value, 0, 1);
  const T = X?.table;
  if (d.shape != null) {
    if (Array.isArray(d.shape))
      return driveFn(
        C,
        d.shape.map((shape) => ({ ...d, shape })),
        X,
        base,
      );
    const k = typeof d.shape === 'number' ? d.shape : (C.sIndex.get(d.shape) ?? C.sIndex.get(T?.[d.shape]));
    if (k == null || k >= C.shapes.length) return null;
    const a = d.from ?? 0,
      b = d.to ?? 1,
      ab = !!d.abs;
    return (st) => {
      const w = st.w?.[k] || 0;
      return ramp(ab ? Math.abs(w) : w, a, b);
    };
  }
  if (T && d.joint != null && d.bone == null) {
    const k = C.sIndex.get(T[ckey(d)]);
    if (k !== undefined) return (st) => ramp(st.w?.[k] || 0, 0, 1);
  }
  let bn = d.bone ?? d.joint;
  if (typeof bn === 'string' && !C.bIndex.has(bn)) bn = aliasOf(C, bn, base) ?? bn;
  if (bn != null) {
    const b = typeof bn === 'number' ? bn : C.bIndex.get(bn);
    if (b == null || b >= C.bones.length) return null;
    const p = parentOf(C, b);
    return (st) => (st.S ? ramp(bendDeg(st.S, b, p), d.from ?? 0, d.to ?? 90) : 0);
  }
  return null;
}

//
function poseMesh(C, P, J, W, sh, n, st) {
  const o = Float32Array.from(P),
    K = W.length / n;
  if (st.w && sh)
    for (const [k, s] of sh) {
      const w = st.w[k];
      if (w) for (let i = 0; i < n * 3; i++) o[i] += s.d[i] * w;
    }
  if (!st.S) return o;
  const S = st.S;
  for (let i = 0; i < n; i++) {
    const x = o[i * 3],
      y = o[i * 3 + 1],
      z = o[i * 3 + 2];
    let a = 0,
      b = 0,
      c = 0;
    for (let q = 0; q < K; q++) {
      const w = W[i * K + q];
      if (!w) continue;
      const e = J[i * K + q] * 16;
      a += w * (S[e] * x + S[e + 4] * y + S[e + 8] * z + S[e + 12]);
      b += w * (S[e + 1] * x + S[e + 5] * y + S[e + 9] * z + S[e + 13]);
      c += w * (S[e + 2] * x + S[e + 6] * y + S[e + 10] * z + S[e + 14]);
    }
    o[i * 3] = a;
    o[i * 3 + 1] = b;
    o[i * 3 + 2] = c;
  }
  return o;
}
function basePose(X, base, st) {
  const C = X.C;
  if (!st.S) {
    const F = cacheFrame(C, st);
    if (!F) return base.positions;
    const o = new Float32Array(base.n * 3);
    for (let i = 0; i < base.n; i++) {
      const g = base.map[i],
        j = F.o + (C.from ? C.from[g] : g) * 3;
      o[i * 3] = F.P[j];
      o[i * 3 + 1] = F.P[j + 1];
      o[i * 3 + 2] = F.P[j + 2];
    }
    return o;
  }
  base.sk ||= {
    J: G.pick(C.J, C.K, base.map),
    W: G.pick(C.W, C.K, base.map),
    sh: new Map(base.shapes().map((k) => [k, { d: G.pick(C.shapes[k].d, 3, base.map) }])),
  };
  return poseMesh(C, base.positions, base.sk.J, base.sk.W, base.sk.sh, base.n, st);
}
/*                                                                  */
function extreme(X, base) {
  if (base.ext !== undefined) return base.ext;
  base.ext = null;
  if (LOD.cfg.poses === false || (X.skinned && base.rigid && !base.shapes().length) || !X.S.length) return null;
  let best = 0;
  const step = Math.max(1, Math.floor(base.n / 48)),
    smp = [];
  for (let i = 0; i < base.n; i += step) smp.push(i);
  for (const { st } of X.S) {
    const P = basePose(X, base, st);
    //
    let e = 0;
    const a = smp[0] * 3;
    for (const i of smp) {
      const j = i * 3,
        r = Math.hypot(
          base.positions[j] - base.positions[a],
          base.positions[j + 1] - base.positions[a + 1],
          base.positions[j + 2] - base.positions[a + 2],
        ),
        q = Math.hypot(P[j] - P[a], P[j + 1] - P[a + 1], P[j + 2] - P[a + 2]);
      e += Math.abs(r - q);
    }
    e /= smp.length;
    if (e > best) {
      best = e;
      base.ext = { st, P };
    }
  }
  if (best < 1e-3) base.ext = null;
  return base.ext;
}
function meshPose(X, base, m, E) {
  if (E.st.S) return poseMesh(X.C, m.positions, m.sJ, m.sW, m.sh, m.n, E.st);
  return follow(m, base.positions, E.P);
}
/*                                                   */
function follow(m, R, P) {
  const o = new Float32Array(m.n * 3),
    T = m.bind.tri,
    B = m.bind.bary;
  for (let i = 0; i < m.n; i++)
    for (let k = 0; k < 3; k++) {
      let d = 0;
      for (let q = 0; q < 3; q++) {
        const v = T[i * 3 + q] * 3 + k;
        d += (P[v] - R[v]) * B[i * 3 + q];
      }
      o[i * 3 + k] = m.positions[i * 3 + k] + d;
    }
  return o;
}

//
const KEEP = /glove|finger|thumb|hand|handle|grip|rail|strap|tether|cable|antenna|hose|tool|knob|switch|buckle|clip/i;
const noReduce = (src) => {
  const r = src.reduce;
  return r === false || r === 0 || r === 'none' || r === 'off';
};
function chain(X, base, m, src, stop) {
  const n0 = m.indices.length / 3,
    nb = base.indices.length / 3;
  if (noReduce(src)) return [{ m, indices: m.indices, error: 0 }];
  const ratios = [0.5, 0.25, 0.12, 0.06].filter(
    (r) => n0 * r >= 24 && (src.add || src.far === 'last' || n0 * r >= nb * 0.9),
  );
  if (!ratios.length || n0 < 200) return [{ m, indices: m.indices, error: 0 }];
  const name = base.part >= 0 ? X.C.parts[base.part].name : '';
  const keep = src.keepSmall ?? (KEEP.test(name) || !!X.pieces[base.part]?.piece?.glove);
  const E = extreme(X, base),
    t0 = now();
  const flat = list(src.flat).map((k) => (k === 'edges' ? 'mask' : k));
  const P = m.full || m.positions,
    sep = L.separateIds(m, flat),
    posed = E ? meshPose(X, base, m, E) : null;
  //
  const part = base.part >= 0 ? X.C.parts[base.part] : null,
    uvs = m.uvs && part?.uv !== false && !flat.includes('uvs') ? m.uvs : null;
  const aoK = src.aoWeight ?? LOD.cfg.aoWeight ?? 1;
  let lv =
    LOD.cfg.reducer === 'shared'
      ? null
      : reduceChain(posed && !m.full ? posed : P, m.indices, {
          ratios,
          stop,
          separate: sep,
          uvs,
          ao: aoK > 0 ? m.ao : null,
          aoScale: 0.005 * aoK,
        });
  //
  if (!lv || (lv.length < 2 && !(stop < Infinity && lv.stopped)))
    lv = buildChain(
      { positions: P, indices: m.indices },
      {
        ratios,
        lockBorder: true,
        dropSmall: keep ? 0 : 0.5,
        separate: sep,
        ...(uvs ? { looseFallback: false } : {}),
        ...(posed ? { poses: [posed] } : {}),
      },
    ).levels;
  spent('reduce', t0);
  let prev = 0;
  return lv.map((l, i) => ({
    m,
    indices: i ? l.indices : m.indices,
    error: (prev = i ? Math.max(l.error, prev * 1.0001 + 1e-6) : 0),
  }));
}
const findIn = (m) => (m._find ||= G.locator(m.positions, m.indices));
function errBetween(X, base, a, b) {
  const t0 = now();
  let e = G.measureError(a, b, 600, findIn(a), findIn(b));
  const E = extreme(X, base);
  if (E) {
    const pa = a === base ? E.P : (a._posed ||= meshPose(X, base, a, E)),
      pb = b === base ? E.P : (b._posed ||= meshPose(X, base, b, E));
    const fa = (a._pf ||= G.locator(pa, a.indices)),
      fb = (b._pf ||= G.locator(pb, b.indices));
    e = Math.max(
      e,
      G.measureError({ positions: pa, indices: a.indices }, { positions: pb, indices: b.indices }, 400, fa, fb),
    );
  }
  spent('measure', t0);
  return e;
}
function authored(X, base, ms, src) {
  let prev = 0;
  return ms.map((m, i) => {
    dress(X, base, m, src);
    let e = 0;
    if (i) {
      e = m.error ?? errBetween(X, base, ms[0], m);
      e = Math.max(e, prev * 1.0001 + 1e-6);
    }
    prev = e;
    return { m, indices: m.indices, error: e };
  });
}
/*                                                             */
function gapOf(base, m) {
  if (m.gap !== undefined) return m.gap;
  const t0 = now();
  let e;
  if (m.depth != null) e = Math.max(m.depth * 0.7, 1e-5);
  else if (m.bind?.dist || m.bind?.lazy) {
    //
    const D = m.bind.dist || m.bind.lazy,
      st = Math.max(1, Math.floor(D.length / 2000)),
      ds = new Float64Array(Math.ceil(D.length / st));
    let c = 0;
    for (let i = 0; i < D.length; i += st) ds[c++] = D[i];
    ds.sort();
    e = Math.max(ds[Math.floor(ds.length * 0.95)] || 0, G.oneWay(base, findIn(m), 500, false));
  } else e = G.measureError(m, base, 600, findIn(m), base.find());
  spent('measure', t0);
  return (m.gap = e);
}
function farFor(X, base, lv, src) {
  const far = src.far || (src.add ? 'none' : 'base'),
    last = lv[lv.length - 1].error,
    m = lv[0].m;
  if (far === 'last') return { far, farError: Infinity };
  let e = src.farError;
  if (e == null || e !== e) {
    if (far === 'none') {
      const b = G.box(m.positions);
      e = Math.max(
        last * 2,
        src.reach || Math.min(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]),
        0.001,
      );
    } else {
      e = gapOf(base, m);
      //
      if (lv.length === 1 && (src.kind === 'levels' || noReduce(src)) && m.indices.length > base.indices.length * 1.5)
        e = Math.max(e, Math.min(G.meanEdge(m.positions, m.indices) * 0.25, 0.002));
    }
    e = Math.max(e || 0, last, 1e-5);
  }
  return { far, farError: e };
}

const sizeOf = (lv) => {
  let s = 0;
  for (const l of lv) s += l.indices.length / 3;
  return s;
};
const MODES = ['coarse', 'same', 'base'];
/*                                                                     */
const forcedShadow = () => {
  const s = LOD.cfg.charShadow ?? LOD.cfg.shadow;
  return MODES.includes(s) ? s : null;
};
const shadowMode = (src) => forcedShadow() || (MODES.includes(src.shadow) ? src.shadow : 'coarse');
/*                                         */
function unit(X, base, src, owner, pre) {
  const t0 = now();
  let lv,
    dropped = 0;
  //
  const cov = src.group == null && !src.add ? coverOf(X, base, src) : null;
  const far0 = src.far || (src.add ? 'none' : 'base'),
    slack = cov ? (cov.reach * 1.5) / (LOD.cfg.error * (src.bias || 1)) : Infinity;
  if (cov && far0 !== 'last' && (!(cov.reach > 0) || (src.farError != null && src.farError * slack * 1.34 <= 1))) {
    HALF.left.sources++;
    return null;
  }
  if (src.kind === 'levels') {
    const raw = pre || list(src.levels);
    let from = 0;
    if (cov)
      while (from + 1 < raw.length && raw[from + 1]?.error > 0 && raw[from + 1].error * slack <= 1) {
        HALF.left.levels++;
        HALF.left.triangles += triCount(raw[from]);
        from++;
      }
    const ms = (pre ? pre.slice(from) : raw.slice(from).map((l) => norm(l, base.off))).filter(
      (m) => m && m.indices.length,
    );
    if (!ms.length) return null;
    dropped = from;
    lv = authored(X, base, ms, src);
  } else {
    const t1 = now();
    let m =
      pre?.[0] ||
      (src.kind === 'displace'
        ? displace(X, base, src.displace, src)
        : src.kind === 'instances'
          ? bakeInstances(src.instances, base.off)
          : norm(src.mesh, base.off));
    if (src.kind === 'displace') spent('displace', t1);
    if (!m || !m.indices.length) return null;
    dress(X, base, m, src);
    const far = src.far || (src.add ? 'none' : 'base');
    lv = chain(
      X,
      base,
      m,
      src,
      far === 'last' ? Infinity : (src.farError ?? (far === 'base' ? gapOf(base, m) : Infinity)),
    );
  }
  if (src.maxTriangles && src.kind !== 'displace') {
    let cut = 0,
      gone = 0;
    while (lv.length > 1 && sizeOf(lv) > src.maxTriangles) {
      cut++;
      gone += lv.shift().indices.length / 3;
    }
    if (cut) {
      dropped += cut;
      HALF.trimmed.levels += cut;
      HALF.trimmed.triangles += gone;
      warn(
        `chars: ${X.C.name}/${X.C.parts[owner].name}: dropped ${cut} finest level${cut > 1 ? 's' : ''} (${gone} triangles) to fit maxTriangles ${src.maxTriangles}`,
      );
    }
  }
  const { far, farError } = farFor(X, base, lv, src);
  //
  if (src.kind !== 'levels') while (lv.length > 1 && lv[lv.length - 1].error >= farError) lv.pop();
  if (cov) {
    if (farError * slack * 1.34 <= 1) {
      HALF.left.sources++;
      HALF.left.triangles += lv.reduce((s, l) => s + l.indices.length / 3, 0);
      return null;
    }
    while (lv.length > 1 && lv[1].error * slack <= 1) {
      dropped++;
      HALF.left.levels++;
      HALF.left.triangles += lv.shift().indices.length / 3;
    }
  }
  if (lv[0].indices !== lv[0].m.indices) shed(lv);
  const u = {
    base,
    src,
    owner,
    lv,
    dropped,
    errors: lv.map((l) => l.error),
    far,
    farError,
    add: !!src.add,
    bias: src.bias || 1,
    group: src.group ?? null,
    shadow: shadowMode(src),
    team: src.team || X.team,
    ms: now() - t0 + (src._ms || 0),
  };
  u.bounds = boundsFor(X, u);
  return u;
}

/*                                                            */
function shed(lv) {
  const m = lv[0].m,
    c = G.compact(lv[0].indices, m.n),
    p = (a, s) => G.pick(a, s, c.map),
    inv = new Uint32Array(m.n);
  for (let i = 0; i < c.n; i++) inv[c.map[i]] = i;
  const o = {
    ...m,
    positions: p(m.positions, 3),
    normals: p(m.normals, 3),
    uvs: p(m.uvs, 2),
    ao: p(m.ao, 1),
    mask: p(m.mask, 1),
    tg: p(m.tg, 4),
    partIds: p(m.partIds, 1),
    indices: c.indices,
    n: c.n,
    gtri: p(m.gtri, 3),
    bary: p(m.bary, 3),
    sJ: p(m.sJ, m.sK),
    sW: p(m.sW, m.sK),
    bind: { tri: p(m.bind.tri, 3), bary: p(m.bind.bary, 3) },
    sh: new Map([...m.sh].map(([k, s]) => [k, { d: p(s.d, 3), dn: p(s.dn, 3) }])),
  };
  lv.forEach((l, i) => {
    l.m = o;
    l.indices = i ? l.indices.map((v) => inv[v]) : c.indices;
  });
}

function bakeInstances(I, off) {
  const shapes = list(I.shapes).map((s) => {
    const q = sources(s)[0];
    return q ? norm(q.kind === 'levels' ? q.levels[0] : q.mesh) : null;
  });
  const L2 =
    I.list ||
    Array.from({ length: (I.matrix?.length || 0) / 16 }, (_, i) => ({
      shape: I.shape?.[i] || 0,
      matrix: I.matrix.slice(i * 16, i * 16 + 16),
      uvOffset: I.uvOffset ? [I.uvOffset[i * 2], I.uvOffset[i * 2 + 1]] : null,
      ao: I.ao?.[i],
    }));
  let n = 0,
    ni = 0;
  for (const it of L2) {
    const s = shapes[it.shape || 0];
    if (s) {
      n += s.n;
      ni += s.indices.length;
    }
  }
  if (!ni) return null;
  const o = {
    positions: new Float32Array(n * 3),
    normals: new Float32Array(n * 3),
    uvs: shapes.some((s) => s?.uvs) ? new Float32Array(n * 2) : null,
    ao: new Float32Array(n).fill(1),
    mask: null,
    indices: new Uint32Array(ni),
    n,
  };
  let v = 0,
    w = 0;
  const f = off || [0, 0, 0];
  for (const it of L2) {
    const s = shapes[it.shape || 0];
    if (!s) continue;
    const M = it.matrix;
    for (let i = 0; i < s.n; i++) {
      for (let k = 0; k < 3; k++) {
        o.positions[(v + i) * 3 + k] =
          M[k] * s.positions[i * 3] +
          M[4 + k] * s.positions[i * 3 + 1] +
          M[8 + k] * s.positions[i * 3 + 2] +
          M[12 + k] -
          f[k];
        o.normals[(v + i) * 3 + k] =
          M[k] * s.normals[i * 3] + M[4 + k] * s.normals[i * 3 + 1] + M[8 + k] * s.normals[i * 3 + 2];
      }
      if (o.uvs && s.uvs) {
        o.uvs[(v + i) * 2] = s.uvs[i * 2] + (it.uvOffset?.[0] || 0);
        o.uvs[(v + i) * 2 + 1] = s.uvs[i * 2 + 1] + (it.uvOffset?.[1] || 0);
      }
      o.ao[v + i] = (s.ao ? s.ao[i] : 1) * (it.ao ?? 1);
    }
    for (let i = 0; i < s.indices.length; i++) o.indices[w + i] = s.indices[i] + v;
    v += s.n;
    w += s.indices.length;
  }
  return o;
}

/*                                                               */
function boundsFor(X, u) {
  const m = u.lv[0].m,
    K = m.sK,
    acc = new Map();
  const add = (P, J, W, n) => {
    for (let i = 0; i < n; i++) {
      let b = J[i * K],
        w = W[i * K];
      for (let q = 1; q < K; q++)
        if (W[i * K + q] > w) {
          w = W[i * K + q];
          b = J[i * K + q];
        }
      let e = acc.get(b);
      if (!e) acc.set(b, (e = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30, 0]));
      for (let k = 0; k < 3; k++) {
        const v = P[i * 3 + k];
        if (v < e[k]) e[k] = v;
        if (v > e[k + 3]) e[k + 3] = v;
      }
      e[6]++;
    }
  };
  add(m.positions, m.sJ, m.sW, m.n);
  let grow = 0;
  for (const s of m.sh.values())
    for (let i = 0; i < s.d.length; i += 9)
      grow = Math.max(grow, Math.abs(s.d[i]) + Math.abs(s.d[i + 1]) + Math.abs(s.d[i + 2]));
  grow = Math.min(grow, 0.2) * 0.3;
  const out = [];
  for (const [b, e] of acc)
    out.push(
      b * 16,
      (e[0] + e[3]) / 2,
      (e[1] + e[4]) / 2,
      (e[2] + e[5]) / 2,
      (e[3] - e[0]) / 2 + grow,
      (e[4] - e[1]) / 2 + grow,
      (e[5] - e[2]) / 2 + grow,
    );
  const smp = [],
    st = Math.max(1, Math.floor(u.base.n / 32));
  for (let i = 0; i < u.base.n; i += st) smp.push(u.base.map[i]);
  return { L: Float32Array.from(out), smp: Uint32Array.from(smp) };
}

//
const bare = (s) => String(s ?? '').replace(/^crew\./, '');
function matchParts(C, sel) {
  if (sel == null) return C.parts.map((_, i) => i);
  const f = sel instanceof RegExp ? (p) => sel.test(p.name) || sel.test(bare(p.name)) : L.matcher(sel);
  return C.parts.map((p, i) => (f({ ...p.src, name: p.name, index: i }, i) ? i : -1)).filter((i) => i >= 0);
}
/*                                                              */
function splitLevel(X, l, covered, off) {
  const C = X.C,
    out = new Map();
  const byName = new Map();
  for (const i of covered) {
    byName.set(C.parts[i].name, i);
    byName.set(bare(C.parts[i].name), i);
  }
  const find = (nm) => byName.get(nm) ?? byName.get(bare(nm));
  if (Array.isArray(l) || (!l.positions && !l.mesh?.positions && (l.meshes || l.pieces))) {
    for (const q of Array.isArray(l) ? l : l.meshes || l.pieces) {
      const i = find(q.name);
      if (i === undefined) continue;
      const m = norm({ bones: Array.isArray(l.bones) ? l.bones : undefined, ...q }, off);
      if (m) {
        m.error = l.error;
        out.set(i, m);
      }
    }
    return out;
  }
  const m = norm(l, off);
  if (!m) return out;
  m.whole = !!(l.parts || l.model?.parts || l.crewShapes);
  const parts = l.parts || l.model?.parts,
    nT = m.indices.length / 3;
  const buckets = new Map();
  const put = (i, t) => {
    if (i === undefined || i < 0) return;
    let b = buckets.get(i);
    if (!b) buckets.set(i, (b = []));
    b.push(m.indices[t * 3], m.indices[t * 3 + 1], m.indices[t * 3 + 2]);
  };
  if (Array.isArray(parts) && parts.length && parts.some((p) => p.count > 0)) {
    const named = parts.some((p) => find(p.name) !== undefined);
    parts.forEach((p, j) => {
      const i = named ? find(p.name) : parts.length === C.parts.length && covered.includes(j) ? j : undefined;
      for (let t = (p.start || 0) / 3; t < Math.min(nT, ((p.start || 0) + (p.count || 0)) / 3); t++) put(i, t);
    });
  } else if (m.partIds) {
    const set = new Set(covered),
      ids = Array.isArray(parts) ? new Map(parts.map((p, j) => [p.id ?? j, find(p.name)])) : null;
    for (let t = 0; t < nT; t++) {
      const id = m.partIds[m.indices[t * 3]],
        i = ids ? ids.get(id) : id;
      if (set.has(i)) put(i, t);
    }
  } else if (covered.length === 1) {
    out.set(covered[0], m);
    return out;
  } else {
    //
    const all = X.B.whole(covered),
      f = all.find(),
      o = { tri: -1, b: [0, 0, 0], d: 0 },
      P = m.positions;
    for (let t = 0; t < nT; t++) {
      const a = m.indices[t * 3] * 3,
        b = m.indices[t * 3 + 1] * 3,
        c = m.indices[t * 3 + 2] * 3;
      f((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3, o);
      put(C.owner[all.map[all.indices[Math.max(0, o.tri) * 3]]], t);
    }
  }
  for (const [i, idx] of buckets) {
    const s = sub(m, Uint32Array.from(idx));
    s.error = l.error ?? m.error;
    out.set(i, s);
  }
  return out;
}

//
function sourcesOn(it) {
  const C = it.C,
    src = C.src || {},
    ad = it.I.adopted?.model;
  let whole = src.dense || C.model?.dense || ad?.dense || it.I.o?.dense || null;
  const per = C.parts.map((p, i) => p.src.dense || src.parts?.[i]?.dense || null);
  //
  const ms = src.meshes || src.pieces;
  if (Array.isArray(ms) && ms.some((m) => m?.dense)) {
    const by = new Map(ms.filter((m) => m?.dense).map((m) => [m.name, m.dense]));
    C.parts.forEach((p, i) => {
      if (!per[i] && by.has(p.name)) per[i] = by.get(p.name);
    });
  }
  if (ad?.parts && ad.parts.some((p) => p.dense)) {
    const by = new Map(ad.parts.filter((p) => p.dense).map((p) => [p.name, p.dense]));
    C.parts.forEach((p, i) => {
      if (!per[i] && by.has(p.name)) per[i] = by.get(p.name);
    });
  }
  return whole || per.some(Boolean) ? { whole, per } : null;
}
//
function onlyAllowed(it, s) {
  const info = bodyOf(it.C.src);
  if (!info || !info.pieces.some((p) => p.piece._lodExample)) return s;
  if ([...it.on].some((shot) => EX.allows(String(it.I.id), shot))) return s;
  const per = s.per.map((d, i) => (info.pieces[i]?.piece._lodExample ? null : d));
  return s.whole || per.some(Boolean) ? { whole: s.whole, per } : null;
}
const teamFor = (it) => {
  const C = it.C,
    id = String(it.I.id);
  return /^crew-/.test(C.name) ||
    C.parts.some((p) => /^crew\./.test(p.name)) ||
    /(^|[.:/])(astro|soft|crew)\./.test(id) ||
    ['astro', 'gear', 'hands', 'soft'].includes(it.I.slot)
    ? 'crew'
    : 'owner';
};

async function plan(ctx, C, items, S0, views, ends = []) {
  const it0 = items[0],
    B = baseOf(C);
  const info = bodyOf(C.src);
  const pieces = C.parts.map((_, i) => pieceOf(C, i));
  const crewNamed = C.parts.some((p) => /^crew\./.test(p.name));
  const crewBody =
    info?.kind === 'body' ||
    pieces.some((p) => p?.kind === 'body') ||
    (!info && crewNamed && C.bones.length > 8 && (C.plain || C).bones.every((b) => b.parent < 0));
  const S = samplesOf(ctx, items, views);
  const skinned = !C.cache && !items.some((it) => it.I.o?.deform) && !S.some((s) => s.st.P);
  const tagged = (d) => list(d).some((q) => q?.team === 'crew');
  const native = !!(info?.native || C.src?.crewShapes || tagged(S0.whole) || S0.per.some(tagged));
  //
  let proxy = C.src?.proxy || null;
  const lk = globalThis.__lockSoft?.proxy;
  if (
    !proxy &&
    lk?.bind &&
    lk.positions &&
    (lk.positions === C.src?.positions ||
      (lk.positions.length === C.n0 * 3 && lk.positions[0] === C.P[0] && lk.positions[4] === C.P[4]))
  )
    proxy = lk;
  const X = {
    ctx,
    items,
    ends,
    two: items.some((it) => it.I.o?.doubleSided),
    proxy,
    shot: [...it0.on][0],
    C,
    B,
    S,
    pieces,
    crewBody,
    crew: crewNamed || !!info,
    native,
    table: crewBody ? crewTable(C) : null,
    skinned,
    team: teamFor(it0),
    drives: new Map(),
    extra: [],
    units: [],
  };
  const prep = (b, off) => {
    b.C = C;
    b.off = off && (off[0] || off[1] || off[2]) ? off : null;
    return b;
  };
  const partBase = (i) => prep(B.part(i), pieces[i]?.off);
  B.whole = (cov) => {
    const key = cov.join(',');
    B.w ||= new Map();
    if (!B.w.has(key)) {
      let n = 0;
      for (const i of cov) n += B.idx[i].length;
      const g = new Uint32Array(n);
      let o = 0;
      for (const i of cov) {
        g.set(B.idx[i], o);
        o += B.idx[i].length;
      }
      B.w.set(key, prep(makeBase(B, g, -1), info?.off));
    }
    return B.w.get(key);
  };
  const taken = new Set(); //
  const on = (s) => L.isOn(s.team || X.team);
  const guard = async (name, f) => {
    try {
      await f();
    } catch (e) {
      warn(`chars: ${C.name}/${name}`, e);
    }
  };
  const timed = async (lst, mk) => {
    const t0 = now(),
      r = await resolve(lst.filter(on), mk);
    const ms = now() - t0;
    for (const s of r) s._ms = ms / r.length;
    return r.filter(on);
  };
  const addTo = async (i, src, pre) => {
    const base = partBase(i);
    if (!base.indices.length) return;
    if (src.kind === 'chunks') return chunks(i, base, src);
    if (!src.add && taken.has(i)) src = { ...src, add: true }; //
    const u = unit(X, base, src, i, pre);
    if (!u) return;
    if (!u.add) taken.add(i);
    X.units.push(u);
  };
  const chunks = async (i, base, src) => {
    if (taken.has(i)) return;
    let left = Array.from(base.gidx);
    const o = optsOf(src);
    for (const c0 of list(src.chunks))
      await guard(C.parts[i].name, async () => {
        const c = sources(c0)[0];
        if (!c) return;
        let bd = c.bounds;
        const inb = (b, x, y, z) =>
          b.length >= 4
            ? Math.hypot(x - b[0], y - b[1], z - b[2]) <= b[3]
            : x >= b.min[0] && y >= b.min[1] && z >= b.min[2] && x <= b.max[0] && y <= b.max[1] && z <= b.max[2];
        const cut = (b) => {
          const a = [],
            r = [],
            f = base.off || [0, 0, 0];
          for (let t = 0; t < left.length; t += 3) {
            const p = [0, 1, 2].map(
              (k) => (C.P[left[t] * 3 + k] + C.P[left[t + 1] * 3 + k] + C.P[left[t + 2] * 3 + k]) / 3 + f[k],
            );
            (inb(b, ...p) ? a : r).push(left[t], left[t + 1], left[t + 2]);
          }
          return [Uint32Array.from(a), r];
        };
        let cb = base,
          rest = left;
        if (bd) {
          const [a, r] = cut(bd);
          if (!a.length) return;
          cb = prep(makeBase(B, a, i), base.off);
          cb.cut = true;
          rest = r;
        }
        const [s] = await timed([{ ...o, ...c }], (q) => infoFor(X, q, cb, bd));
        if (!s) return;
        let pre;
        if (!bd) {
          pre =
            s.kind === 'levels'
              ? list(s.levels).map((l) => norm(l, base.off))
              : s.kind === 'mesh'
                ? [norm(s.mesh, base.off)]
                : null;
          if (!pre?.[0]) return;
          const b = G.box(pre[0].positions),
            f = base.off || [0, 0, 0],
            e = 1e-4;
          const [a, r] = cut({ min: b.min.map((v, k) => v + f[k] - e), max: b.max.map((v, k) => v + f[k] + e) });
          if (!a.length) return;
          cb = prep(makeBase(B, a, i), base.off);
          cb.cut = true;
          rest = r;
        }
        const u = unit(X, cb, s, i, pre);
        if (!u) return;
        if (!u.add) {
          left = rest;
          u.chunk = true;
        }
        X.units.push(u);
      });
    if (left.length < base.gidx.length) {
      taken.add(i);
      (X.rest ||= []).push(Uint32Array.from(left));
    }
  };
  for (let i = 0; i < C.parts.length; i++)
    if (S0.per[i])
      await guard(C.parts[i].name, async () => {
        const base = partBase(i);
        if (!base.indices.length) {
          warn(`chars: ${C.parts[i].name} has no base triangles`);
          return;
        }
        for (const s of await timed(sources(S0.per[i]), (q) => infoFor(X, q, base)))
          await guard(C.parts[i].name, () => addTo(i, s));
      });
  if (S0.whole)
    for (const w of sources(S0.whole))
      await guard('*', async () => {
        const cov0 = matchParts(C, w.parts).filter((i) => B.idx[i].length);
        if (!cov0.length) return;
        for (const s of await timed([w], (q) => infoFor(X, q, B.whole(cov0))))
          await guard('*', async () => {
            const cov = s.parts !== w.parts ? matchParts(C, s.parts).filter((i) => B.idx[i].length) : cov0;
            if (s.add) {
              const own = s.part != null ? matchParts(C, s.part)[0] : undefined;
              const all = B.whole(cov);
              const ms =
                s.kind === 'levels'
                  ? list(s.levels).map((l) => norm(l, all.off))
                  : [s.kind === 'instances' ? bakeInstances(s.instances, all.off) : norm(s.mesh, all.off)];
              if (!ms[0]) return;
              let owner = own;
              if (owner === undefined) {
                const c = G.box(ms[0].positions).sphere,
                  o = all.find()(c[0], c[1], c[2]);
                owner = C.owner[all.map[all.indices[Math.max(0, o.tri) * 3]]];
              }
              const u = unit(X, all, s, owner, ms);
              if (u) X.units.push(u);
              return;
            }
            const free = cov.filter((i) => !taken.has(i));
            if (s.kind === 'displace' || s.kind === 'chunks') {
              for (const i of free) await guard(C.parts[i].name, () => addTo(i, s));
              return;
            }
            const lv = (s.kind === 'levels' ? list(s.levels) : [s.mesh]).map((l) => splitLevel(X, l, free, info?.off));
            for (const i of free) {
              const ms = lv.map((m) => m.get(i)).filter(Boolean);
              if (ms.length && lv[0].has(i)) await guard(C.parts[i].name, () => addTo(i, s, ms));
            }
          });
      });
  X.taken = taken;
  cullGroups(X);
  if (!X.units.length) return null;
  return X;
}
/*                                                              */
function release(X, u) {
  const i = X.units.indexOf(u);
  if (i < 0) return;
  X.units.splice(i, 1);
  if (u.add) return;
  if (u.chunk) (X.rest ||= []).push(u.base.gidx);
  else X.taken.delete(u.owner);
}
/*                                                                   */
function families(X) {
  const out = [],
    by = new Map();
  for (const u of X.units) {
    if (u.group == null) {
      out.push([u]);
      continue;
    }
    let g = by.get(u.group);
    if (!g) {
      by.set(u.group, (g = []));
      out.push(g);
    }
    g.push(u);
  }
  return out;
}
/*                                                                                                                    */
function dropFinest(F) {
  let n = 0;
  for (const u of F) n = Math.max(n, u.lv.length);
  if (n < 2) return 0;
  let freed = 0;
  for (const u of F)
    if (u.lv.length === n) {
      freed += u.lv.shift().indices.length / 3;
      u.errors.shift();
      u.dropped++;
      u.cut = true;
    }
  return freed;
}
function resettle(X) {
  for (const u of X.units)
    if (u.cut) {
      u.cut = false;
      if (u.lv[0].indices !== u.lv[0].m.indices) shed(u.lv);
    }
}
/*                                                                           */
function cullGroups(X) {
  for (const F of families(X)) {
    if (F[0].group == null || F.every((u) => u.add) || F.some((u) => u.far === 'last' || everywhere(u.src))) continue;
    let s = 0,
      ok = true;
    for (const u of F) {
      const c = coverOf(X, u.base, u.src);
      if (!c) {
        ok = false;
        break;
      }
      s = Math.max(s, (c.reach * 1.5) / (LOD.cfg.error * u.bias));
    }
    if (!ok) continue;
    if (F.every((u) => !(s > 0) || u.farError * s * 1.34 <= 1)) {
      for (const u of F) {
        HALF.left.sources++;
        HALF.left.triangles += sizeOf(u.lv);
        release(X, u);
      }
      continue;
    }
    for (;;) {
      const n = Math.max(...F.map((u) => u.lv.length));
      if (n < 2) break;
      //
      if (!F.every((u) => u.farError * s <= 1 || (u.lv.length > 1 && u.errors[1] * s <= 1))) break;
      HALF.left.levels += F.filter((u) => u.lv.length === n).length;
      HALF.left.triangles += dropFinest(F);
    }
  }
  resettle(X);
}

//
function assemble(X, gpu) {
  const C = X.C,
    sets = [];
  let n = C.n;
  for (const u of X.units)
    for (const l of u.lv)
      if (l.m.v0 === undefined || l.m.own !== u.owner) {
        if (l.m.v0 !== undefined) l.m = { ...l.m };
        l.m.v0 = n;
        l.m.own = u.owner;
        l.m.top = l.indices;
        sets.push(l.m);
        n += l.m.n;
      }
  const grow = (a, s, T = Float32Array, fillv = 0) => {
    const o = new T(n * s);
    if (fillv) o.fill(fillv);
    if (a) o.set(a.subarray ? a.subarray(0, C.n * s) : a);
    return o;
  };
  const K = Math.max(C.K, ...sets.map((m) => m.sK));
  const P = grow(C.P, 3),
    N = grow(C.N, 3),
    J = grow(widen(C.J, C.n, C.K, K), K, Uint16Array),
    W = grow(widen(C.W, C.n, C.K, K), K),
    owner = grow(C.owner, 1, Int32Array),
    group = grow(C.group, 1, Int32Array);
  const UV = C.UV || sets.some((m) => m.uvs) ? grow(C.UV, 2) : null,
    AO = C.AO || sets.some((m) => m.ao) ? grow(C.AO, 1, Float32Array, 1) : null,
    MK = C.MK || sets.some((m) => m.mask) ? grow(C.MK, 1, Float32Array, 100) : null;
  const TG = UV ? grow(C.TG, 4) : null;
  //
  let nG = C.nG,
    nA = C.adj.length;
  for (const m of sets) {
    const need = C.parts[m.own].mode !== 0 || !X.skinned;
    m.g = need ? G.groups(m.positions, m.normals, m.n, C.size * 2e-5) : { group: null, nG: m.n };
    m.need = need;
    nG += m.g.nG;
    if (need) nA += m.top.length * 2;
  }
  const GN = new Float32Array(nG * 3),
    gStart = new Uint32Array(nG + 1),
    adj = new Uint32Array(nA);
  GN.set(C.GN);
  gStart.set(C.gStart);
  adj.set(C.adj);
  let g0 = C.nG,
    a0 = C.adj.length / 2;
  for (const m of sets) {
    const v = m.v0;
    P.set(m.positions, v * 3);
    J.set(widen(m.sJ, m.n, m.sK, K), v * K);
    W.set(widen(m.sW, m.n, m.sK, K), v * K);
    owner.fill(m.own, v, v + m.n);
    for (let i = 0; i < m.n * 3; i += 3) {
      const x = m.normals[i],
        y = m.normals[i + 1],
        z = m.normals[i + 2],
        l = Math.sqrt(x * x + y * y + z * z);
      if (l > 1e-9) {
        N[v * 3 + i] = x / l;
        N[v * 3 + i + 1] = y / l;
        N[v * 3 + i + 2] = z / l;
      } else N[v * 3 + i + 1] = 1;
    }
    if (UV && m.uvs) {
      UV.set(m.uvs, v * 2);
      TG.set(m.tg || G.tangents(m.positions, m.normals, m.uvs, m.top, m.n), v * 4);
    } else if (TG) for (let i = 0; i < m.n; i++) TG[(v + i) * 4 + 3] = 1;
    if (AO && m.ao) AO.set(m.ao, v);
    if (MK && m.mask) MK.set(m.mask, v);
    const { group: gr, nG: ng } = m.g;
    for (let i = 0; i < m.n; i++) group[v + i] = g0 + (gr ? gr[i] : i);
    if (m.need) {
      const I = m.top,
        cnt = new Uint32Array(ng + 1);
      GN.set(G.groupNormals(m.positions, I, gr, ng), g0 * 3);
      for (let i = 0; i < I.length; i++) cnt[gr[I[i]] + 1]++;
      for (let g = 0; g < ng; g++) {
        cnt[g + 1] += cnt[g];
        gStart[g0 + g + 1] = a0 + cnt[g + 1];
      }
      for (let t = 0; t < I.length; t += 3)
        for (let k = 0; k < 3; k++) {
          const o = (a0 + cnt[gr[I[t + k]]]++) * 2;
          adj[o] = v + I[t + ((k + 1) % 3)];
          adj[o + 1] = v + I[t + ((k + 2) % 3)];
        }
      a0 += I.length;
    } else for (let g = 0; g < ng; g++) gStart[g0 + g + 1] = a0;
    g0 += ng;
  }
  //
  const used = new Map();
  for (const m of sets)
    for (const [k, s] of m.sh) {
      let e = used.get(k);
      if (!e) used.set(k, (e = []));
      e.push([m, s]);
    }
  const all = [...C.shapes, ...X.extra.map((e) => ({ name: e.name, d: null, dn: null, drive: null, weight: 0 }))];
  let shapes = all,
    sparse = null;
  if (gpu)
    sparse = all.map((s, k) => {
      const o = s.d ? [{ v0: 0, n: C.n, d: s.d, dn: s.dn, idx: s.idx }] : [];
      for (const [m, q] of used.get(k) || []) o.push({ v0: m.v0, n: m.n, d: q.d, dn: q.dn });
      return o;
    });
  else
    shapes = all.map((s, k) => {
      const e = used.get(k);
      if (!e) return s.d ? s : { ...s, d: new Float32Array(3) };
      const end = Math.max(...e.map(([m]) => m.v0 + m.n)),
        d = new Float32Array(end * 3);
      if (s.d) d.set(s.d);
      const dn = s.dn || e.some(([, q]) => q.dn) ? new Float32Array(end * 3) : null;
      if (dn && s.dn) dn.set(s.dn);
      for (const [m, q] of e) {
        d.set(q.d, m.v0 * 3);
        if (dn && q.dn) dn.set(q.dn, m.v0 * 3);
      }
      return { ...s, d, dn, idx: undefined };
    });
  //
  let softPress = C.softPress;
  if (softPress) {
    const Q = softPress,
      of = grow(Q.of, 1, Uint8Array),
      dirs = grow(Q.dirs, 3),
      amt = grow(Q.amt, 1);
    for (const m of sets) {
      for (let i = 0; i < m.n; i++) of[m.v0 + i] = Q.of[m.gtri[i * 3]];
      dirs.set(G.carry(m.gtri, m.bary, m.n, Q.dirs, 3), m.v0 * 3);
      amt.set(G.carry(m.gtri, m.bary, m.n, Q.amt, 1), m.v0);
    }
    softPress = { ...Q, of, dirs, amt };
  }
  //
  const fixed = [];
  let nf = 0;
  C.parts.forEach((_, i) => {
    if (!X.taken.has(i) && X.B.idx[i].length) {
      fixed.push(X.B.idx[i]);
      nf += X.B.idx[i].length;
    }
  });
  for (const r of X.rest || []) {
    fixed.push(r);
    nf += r.length;
  }
  const keep = new Uint32Array(nf);
  {
    let o = 0;
    for (const f of fixed) {
      keep.set(f, o);
      o += f.length;
    }
  }
  let cap = nf;
  for (const u of X.units) {
    u.gi = u.lv.map((l) => {
      const o = new Uint32Array(l.indices.length),
        v = l.m.v0;
      for (let i = 0; i < o.length; i++) o[i] = l.indices[i] + v;
      return o;
    });
    u.gi.push(u.add || u.far === 'none' ? new Uint32Array(0) : u.base.gidx);
    if (u.caster) {
      const I = u.caster.indices,
        o = new Uint32Array(I.length),
        v = u.caster.m.v0;
      for (let i = 0; i < o.length; i++) o[i] = I[i] + v;
      u.gi.push(o);
    }
    u.baseIdx = u.add ? new Uint32Array(0) : u.base.gidx;
    u.stored = sizeOf(u.lv);
    let nv = 0,
      ns = 0,
      na = 0;
    for (const m of new Set(u.lv.map((l) => l.m))) {
      nv += m.n;
      if (m.need) na += m.top.length;
      for (const s of m.sh.values()) {
        const d = s.d,
          st = d.length > 6000 ? 12 : 3;
        let c = 0;
        for (let i = 0; i < d.length; i += st) if (d[i] || d[i + 1] || d[i + 2]) c++;
        ns += (c * st) / 3;
      }
    }
    //
    u.bytes =
      nv * (96 + 32 + 12 + 64 + 8 + (X.skinned ? 0 : 32)) +
      na * 8 +
      ns * 32 +
      (u.caster ? u.caster.indices.length * 4 : 0);
    cap += Math.max(u.baseIdx.length, ...u.gi.map((g) => g.length));
  }
  const C2 = {
    ...C,
    n,
    K,
    P,
    N,
    J,
    W,
    owner,
    group,
    nG,
    GN,
    gStart,
    adj,
    UV,
    AO,
    MK,
    TG,
    shapes,
    softPress,
    lodBase: C,
  };
  if (X.extra.length) C2.sIndex = new Map(shapes.map((s, i) => [s.name, i]));
  //
  if (!C.boneBoxes) {
    const I4 = new Float32Array(C.bones.length * 16);
    for (let b = 0; b < C.bones.length; b++) I4.set(A.m4id(), b * 16);
    boxOf(C, { S: I4 });
  }
  C2.boneBoxes = { W, L: C.boneBoxes.L };
  if (!C.uvm) {
    const a3 = new Float64Array(C.parts.length),
      a2 = new Float64Array(C.parts.length);
    if (C.UV)
      for (let t = 0; t < C.tPart.length; t++) {
        const p = C.tPart[t],
          i = C.I[t * 3],
          j = C.I[t * 3 + 1],
          k = C.I[t * 3 + 2],
          Q = C.P,
          U = C.UV;
        const ux = Q[j * 3] - Q[i * 3],
          uy = Q[j * 3 + 1] - Q[i * 3 + 1],
          uz = Q[j * 3 + 2] - Q[i * 3 + 2],
          vx = Q[k * 3] - Q[i * 3],
          vy = Q[k * 3 + 1] - Q[i * 3 + 1],
          vz = Q[k * 3 + 2] - Q[i * 3 + 2];
        a3[p] += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        a2[p] += Math.abs(
          (U[j * 2] - U[i * 2]) * (U[k * 2 + 1] - U[i * 2 + 1]) - (U[k * 2] - U[i * 2]) * (U[j * 2 + 1] - U[i * 2 + 1]),
        );
      }
    C.uvm = Array.from(a3, (v, p) => (a2[p] > 1e-12 && v > 0 ? Math.sqrt(v / a2[p]) : 1));
  }
  C2.uvm = C.uvm;
  const R = {
    X,
    C,
    C2,
    keep,
    cap,
    units: X.units,
    drives: X.extra.map((e) => e.fn),
    sparse,
    normals: !X.skinned || C.parts.some((p) => p.mode !== 0),
  };
  if (gpu) {
    let bind = null;
    if (!X.skinned) {
      //
      const buf = new ArrayBuffer((n - C.n) * 32),
        U = new Uint32Array(buf),
        F = new Float32Array(buf);
      bind = U;
      for (const m of sets)
        for (let i = 0; i < m.n; i++) {
          const v = m.v0 + i,
            o = (v - C.n) * 8,
            a = m.gtri[i * 3],
            b = m.gtri[i * 3 + 1],
            c = m.gtri[i * 3 + 2],
            sum = m.bary[i * 3] + m.bary[i * 3 + 1] + m.bary[i * 3 + 2] || 1,
            x = m.bary[i * 3] / sum,
            y = m.bary[i * 3 + 1] / sum,
            z = 1 - x - y;
          U[o] = a;
          U[o + 1] = b;
          U[o + 2] = c;
          F[o + 3] = x;
          F[o + 4] = y;
          for (let k = 0; k < 3; k++)
            F[o + 5 + k] = P[v * 3 + k] - (C.P[a * 3 + k] * x + C.P[b * 3 + k] * y + C.P[c * 3 + k] * z);
        }
    }
    activeLists(R, sets, bind);
  } else if (!X.skinned) {
    //
    const src = new Uint32Array(n * 3),
      bw = new Float32Array(n * 3),
      dl = new Float32Array(n * 3),
      f = (v) => (C.from ? C.from[v] : v);
    for (let i = 0; i < C.n; i++) {
      src[i * 3] = src[i * 3 + 1] = src[i * 3 + 2] = f(i);
      bw[i * 3] = 1;
    }
    for (const m of sets)
      for (let i = 0; i < m.n; i++) {
        const o = (m.v0 + i) * 3;
        for (let q = 0; q < 3; q++) {
          src[o + q] = f(m.gtri[i * 3 + q]);
          bw[o + q] = m.bary[i * 3 + q];
        }
      }
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) {
        let r = 0;
        for (let q = 0; q < 3; q++) r += C.P[src[i * 3 + q] * 3 + k] * bw[i * 3 + q];
        dl[i * 3 + k] = P[i * 3 + k] - r;
      }
    const expand = (Q, o, out, oo) => {
      for (let i = 0; i < n * 3; i += 3) {
        const a = o + src[i] * 3,
          b = o + src[i + 1] * 3,
          c = o + src[i + 2] * 3,
          x = bw[i],
          y = bw[i + 1],
          z = bw[i + 2];
        out[oo + i] = Q[a] * x + Q[b] * y + Q[c] * z + dl[i];
        out[oo + i + 1] = Q[a + 1] * x + Q[b + 1] * y + Q[c + 1] * z + dl[i + 1];
        out[oo + i + 2] = Q[a + 2] * x + Q[b + 2] * y + Q[c + 2] * z + dl[i + 2];
      }
      return out;
    };
    R.expand = (Q) => expand(Q, 0, new Float32Array(n * 3), 0);
    C2.from = null;
    C2.n0 = n;
    if (C.cache) {
      const F = C.cache.frames,
        data = new Float32Array(F * n * 3);
      for (let k = 0; k < F; k++) expand(C.cache.data, k * C.n0 * 3, data, k * n * 3);
      C2.cache = { ...C.cache, data };
    }
  }
  for (const m of sets) {
    m.sh = null;
    m.g = null;
    m.tg = null;
    m.gtri = null;
    m.full = null;
    m.driven = null;
    m.shapes = null;
    m.corr = null;
    m._find = m._pf = m._posed = null;
    m.bind = null;
    m.bary = null;
    m.sJ = m.sW = null;
  }
  for (const u of X.units) {
    u.base._find = u.base._pf = u.base.ext = u.base.sk = u.base.cov = u.base.islands = null;
  }
  X.S = X.S2 = X.ctx = X.items = X.ends = null;
  return R;
}

//
function activeLists(R, sets, bind) {
  const { C, C2 } = R,
    U = R.units,
    at = SKN.tableAt(C2.n);
  //
  const gOwner = new Int32Array(C.nG).fill(-1);
  for (let i = 0; i < C.n; i++) {
    const g = C.group[i],
      o = C.owner[i];
    gOwner[g] = gOwner[g] === -1 || gOwner[g] === o ? o : -2;
  }
  const mixed = new Uint8Array(C.parts.length);
  for (let i = 0; i < C.n; i++) if (gOwner[C.group[i]] === -2) mixed[C.owner[i]] = 1;
  const slot = new Int32Array(C.parts.length).fill(-1);
  U.forEach((u, i) => {
    if (!u.add && !u.chunk && u.base.part >= 0 && !mixed[u.base.part]) slot[u.base.part] = i;
  });
  const always = [],
    own = U.map(() => []);
  for (let i = 0; i < C.n; i++) {
    const s = slot[C.owner[i]];
    (s >= 0 ? own[s] : always).push(i);
  }
  const plain = (used, v0, ref) => {
    const a = new Uint32Array(used.length * 2);
    for (let j = 0; j < used.length; j++) {
      a[j * 2] = v0 + used[j];
      a[j * 2 + 1] = ref;
    }
    return a;
  };
  R.always = plain(always, 0, SKN.OWN);
  //
  let size = bind ? bind.length : 0;
  const plans = [];
  for (const u of U)
    u.lv.forEach((l) => {
      const m = l.m;
      if (m.need && l.indices !== m.top) {
        l.used = usedOf(l.indices, m.n);
        plans.push({ l, m });
        size += l.used.length * 5 + l.indices.length * 2;
      }
    });
  const buf = new ArrayBuffer(Math.max(4, size) * 4),
    T = new Uint32Array(buf),
    F = new Float32Array(buf);
  let o = 0;
  if (bind) {
    T.set(bind);
    o = bind.length;
    R.bindAt = 0;
  }
  for (const { l, m } of plans) {
    const { group: gr, nG: ng } = m.g,
      I = l.indices,
      gn = G.groupNormals(m.positions, I, gr, ng),
      cnt = new Uint32Array(ng + 1);
    for (let i = 0; i < I.length; i++) cnt[gr[I[i]] + 1]++;
    for (let g = 0; g < ng; g++) cnt[g + 1] += cnt[g];
    const used = l.used,
      rec = o,
      adj0 = o + used.length * 5,
      fill = cnt.slice(0, ng);
    for (let t = 0; t < I.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const q = adj0 + fill[gr[I[t + k]]]++ * 2;
        T[q] = m.v0 + I[t + ((k + 1) % 3)];
        T[q + 1] = m.v0 + I[t + ((k + 2) % 3)];
      }
    const act = new Uint32Array(used.length * 2);
    for (let j = 0; j < used.length; j++) {
      const v = used[j],
        r = rec + j * 5,
        g = gr[v],
        w = m.v0 + v;
      T[r] = at + adj0 + cnt[g] * 2;
      T[r + 1] = cnt[g + 1] - cnt[g];
      if (gn[g * 3] || gn[g * 3 + 1] || gn[g * 3 + 2])
        for (let k = 0; k < 3; k++) F[r + 2 + k] = C2.N[w * 3 + k] - gn[g * 3 + k];
      act[j * 2] = w;
      act[j * 2 + 1] = at + r;
    }
    o = adj0 + I.length * 2;
    l.act = act;
  }
  R.table = T;
  U.forEach((u, i) => {
    u.act = u.lv.map((l) => {
      const m = l.m;
      if (!l.act) {
        //
        l.used = usedOf(l.indices, m.n);
        if (m.need && l.used.length < m.n) {
          const on = new Uint8Array(m.g.nG);
          for (const v of l.used) on[m.g.group[v]] = 1;
          const all = [];
          for (let k = 0; k < m.n; k++) if (on[m.g.group[k]]) all.push(k);
          l.used = Uint32Array.from(all);
        }
        l.act = plain(l.used, m.v0, m.need ? SKN.OWN : SKN.NONE);
      }
      l.sact = m.need ? plain(l.used, m.v0, SKN.NONE) : l.act;
      return l.act;
    });
    u.act.push(plain(own[i], 0, SKN.OWN));
    u.sact = [...u.lv.map((l) => l.sact), plain(own[i], 0, SKN.NONE)];
    if (u.caster) {
      const a = plain(usedOf(u.caster.indices, u.caster.m.n), u.caster.m.v0, SKN.NONE);
      u.act.push(a);
      u.sact.push(a);
    }
    u.bytes += u.lv.reduce(
      (s, l) => s + (l.indices !== l.m.top && l.m.need ? l.used.length * 20 + l.indices.length * 8 : 0),
      0,
    );
    for (const l of u.lv) l.used = null;
  });
}
function usedOf(I, n) {
  const f = new Uint8Array(n);
  let c = 0;
  for (let i = 0; i < I.length; i++)
    if (!f[I[i]]) {
      f[I[i]] = 1;
      c++;
    }
  const o = new Uint32Array(c);
  c = 0;
  for (let i = 0; i < n; i++) if (f[i]) o[c++] = i;
  return o;
}

function fillActive(st) {
  const { R, gpu } = st,
    out = gpu.list;
  let o = 0;
  out.set(R.always, 0);
  o = R.always.length;
  R.units.forEach((u, i) => {
    const n = u.lv.length,
      forced = LOD.cfg.force === 'base',
      l = forced ? n : st.lv[i],
      s = !st.two ? l : forced ? n : st.sl[i];
    const a = u.act[l];
    out.set(a, o);
    o += a.length;
    if (s === l) return;
    const b = u.sact[s];
    if (l < n && s !== n && u.lv[l].m === (s > n ? u.caster.m : u.lv[s].m)) {
      const mark = (st.mark ||= new Uint8Array(R.C2.n));
      for (let j = 0; j < a.length; j += 2) mark[a[j]] = 1;
      for (let j = 0; j < b.length; j += 2)
        if (!mark[b[j]]) {
          out[o++] = b[j];
          out[o++] = SKN.NONE;
        }
      for (let j = 0; j < a.length; j += 2) mark[a[j]] = 0;
    } else {
      out.set(b, o);
      o += b.length;
    }
  });
  gpu.count = o / 2;
}

//
async function prepare(ctx) {
  const set = ctx.chars;
  HALF.items = [];
  HALF.set = set;
  if (!set?.items?.length || !LOD.cfg.on) return;
  const t0 = now();
  for (const it of set.items)
    try {
      if (it.C && !it.C.lodBase) relink(it);
    } catch (e) {
      warn('chars: crew link', e);
    }
  const by = new Map();
  for (const it of set.items) {
    if (!it.C || it.C.lodBase) continue;
    let s;
    try {
      s = sourcesOn(it);
      if (s && EX.allows) s = onlyAllowed(it, s);
    } catch (e) {
      warn('chars', e);
    }
    if (!s) continue;
    let e = by.get(it.C);
    if (!e) by.set(it.C, (e = { C: it.C, items: [], s }));
    e.items.push(it);
  }
  if (!by.size) return;
  const views = L.filmViews(ctx, 8),
    ends = endViews(ctx),
    plans = [];
  for (const e of by.values()) {
    try {
      const X = await plan(ctx, e.C, e.items, e.s, views, ends);
      if (X) plans.push({ X, items: e.items });
    } catch (err) {
      warn(`chars: ${e.C.name}`, err);
    }
  }
  trim(plans);
  casters(plans);
  BOUND = new Map();
  //
  let sk = null;
  if (
    plans.length &&
    ctx.device &&
    !LOD.cfg.skinAll &&
    typeof set.commit === 'function' &&
    typeof set.flush === 'function' &&
    typeof set.frame === 'function'
  )
    try {
      sk = SKN.skinner(ctx.device);
    } catch (e) {
      warn('chars: skinning every vertex', e);
      sk = null;
    }
  for (const { X, items } of plans) {
    try {
      const t1 = now();
      const R = assemble(X, !!sk && (X.skinned || sk.follow)),
        share = (now() - t1) / R.units.length;
      spent('assemble', t1);
      for (const u of R.units) u.ms += share;
      items.forEach((it, j) => {
        it.C = R.C2;
        if (it.H && it.H.charHost === it) it.H.charHost = Object.create(it, { C: { value: R.C } });
        const st = {
          it,
          R,
          lv: new Int16Array(R.units.length).fill(-1),
          sl: new Int16Array(R.units.length).fill(-1),
          buf: null,
          ext: new WeakMap(),
        };
        st.rec = R.units.map((u) =>
          L.report({
            team: u.team,
            name: `${it.I.id}/${X.C.parts[u.owner].name}${u.add ? '+' : ''}`,
            kind: u.src.kind,
            half: 'chars',
            stored: j ? 0 : u.stored,
            bytes: j ? 0 : u.bytes,
            ms: j ? 0 : Math.round(u.ms),
            levels: u.lv.length,
            errors: u.errors.map((e) => +e.toFixed(6)),
            farError: isFinite(u.farError) ? +u.farError.toFixed(6) : null,
            far: u.far,
            bias: u.bias,
            tris: u.gi.slice(0, u.lv.length + 1).map((g) => g.length / 3),
            at: [0, 0, 0, 0],
            shot: it.on.size === 1 ? [...it.on][0] : [...it.on],
          }),
        );
        st.groups = new Map();
        R.units.forEach((u, i) => {
          if (u.group != null) {
            let g = st.groups.get(u.group);
            if (!g) st.groups.set(u.group, (g = []));
            g.push(i);
          }
        });
        st.k = new Float32Array(R.units.length);
        st.want = new Int16Array(R.units.length);
        st.vis = new Uint8Array(R.units.length);
        it.lod = st;
        HALF.items.push(st);
        keepQueries(set, it, R);
      });
    } catch (e) {
      warn(`chars: ${X.C.name}`, e);
    }
  }
  if (!HALF.items.length) return;
  const attach = set.attach;
  set.attach = function (...a) {
    const r = attach.apply(this, a);
    for (const st of HALF.items) {
      const h = st.it.h;
      if (!h) continue;
      const two = st.it.shadow !== false && st.R.units.some((u) => u.shadow !== 'same');
      const idx = new Uint32Array(st.R.cap * (two ? 2 : 1));
      idx.set(st.R.C.I);
      if (two) idx.set(st.R.C.I, st.R.cap);
      h.idx = idx;
      h.indexCount = st.R.C.I.length;
      st.buf = new Uint32Array(idx.length);
      st.two = two;
      if (two) h.lodShadow = { first: 0, count: h.indexCount, fresh: true };
    }
    return r;
  };
  const commit = set.commit;
  set.commit = function (sc, stride, ...a) {
    const mine = sk ? HALF.items.filter((st) => st.R.sparse) : [];
    //
    for (const st of mine) {
      const R = st.R;
      st.it.C = R.stub ||= { ...R.C2, n: 0, TG: null, adj: new Uint32Array(0), cache: null };
    }
    let r;
    try {
      r = commit.call(this, sc, stride, ...a);
    } finally {
      for (const st of mine) st.it.C = st.R.C2;
    }
    for (const st of HALF.items) {
      const h = st.it.h;
      if (h?.lodShadow) h.lodShadow.first = h.i0;
      st.lv.fill(-1);
      st.sl.fill(-1);
      st.ready = false;
    }
    const t1 = now();
    for (const st of mine) {
      sk.attach(st, sc, stride);
      st.zero = st.R.zero ||= Object.create(st.R.C2, { n: { value: 0 }, from: { value: null } });
    }
    spent('pack', t1);
    return r;
  };
  const flush = set.flush;
  set.flush = function (enc) {
    if (!sk) return flush.call(this, enc);
    const todo = [],
      held = [];
    for (const st of HALF.items) {
      const it = st.it;
      if (st.gpu && it.todo) {
        it.C = st.zero;
        held.push(st);
      }
    }
    //
    try {
      flush.call(this, enc);
    } finally {
      for (const st of held) st.it.C = st.R.C2;
    }
    for (const st of held)
      if (!st.it.todo) {
        st.gpu.dirty = true;
        if (st.gpu.gb) sk.give(st);
      }
    for (const st of HALF.items) {
      const it = st.it;
      if (st.gpu && st.gpu.dirty && st.ready && it.h?.visible && it.last && !it.todo) todo.push(st);
    }
    sk.run(enc, todo);
  };
  const frame0 = set.frame;
  set.frame = function (enc, cam) {
    const sw = [];
    for (const st of HALF.items) {
      const h = st.it.h;
      if (h?.lodShadow && h.lodShadow.first !== h.i0) {
        sw.push([h, h.i0, h.indexCount]);
        h.i0 = h.lodShadow.first;
        h.indexCount = h.lodShadow.count;
      }
    }
    try {
      return frame0.call(this, enc, cam);
    } finally {
      for (const [h, i0, c] of sw) {
        h.i0 = i0;
        h.indexCount = c;
      }
    }
  };
  const dispose = set.dispose;
  set.dispose = function (...a) {
    sk?.dispose();
    sk = null;
    return dispose.apply(this, a);
  };
  HALF.skinner = () => sk;
  try {
    HALF.shadowSize = set.stats?.().shadowSize;
  } catch {}
  HALF.ms = Math.round(now() - t0);
}

//
function keepQueries(set, it, R) {
  const api = Array.isArray(globalThis.__chars) ? globalThis.__chars[set.items.indexOf(it)] : null;
  if (!api) return;
  for (const k of Object.keys(api)) {
    const f = api[k];
    if (typeof f !== 'function') continue;
    api[k] = function (...a) {
      const c = it.C;
      it.C = R.C;
      try {
        return f.apply(this, a);
      } finally {
        it.C = c;
      }
    };
  }
}

/*                                                                                                                       */
function trim(plans) {
  const teams = {};
  for (const { X } of plans) for (const F of families(X)) (teams[F[0].team] ||= []).push({ X, F });
  const size = (F) => F.reduce((s, u) => s + sizeOf(u.lv), 0),
    k = (v) => (v >= 1e4 ? Math.round(v / 1000) + 'k' : String(Math.round(v)));
  for (const t in teams) {
    const cap = LOD.cfg.budget?.[t]?.stored;
    if (!cap) continue;
    const E = teams[t];
    let tot = E.reduce((s, e) => s + size(e.F), 0);
    if (tot <= cap) continue;
    const was = tot;
    for (const e of E) e.px = Math.min(...e.F.map((u) => pixelFor(e.X, u.base)));
    E.sort((a, b) => (b.px === a.px ? 0 : b.px > a.px ? 1 : -1));
    let levels = 0;
    const hit = new Set();
    for (let pass = 0; pass < 8 && tot > cap; pass++) {
      let any = false;
      for (const e of E) {
        if (tot <= cap) break;
        const n = Math.max(...e.F.map((u) => u.lv.length));
        if (n < 2) continue;
        levels += e.F.filter((u) => u.lv.length === n).length;
        tot -= dropFinest(e.F);
        hit.add(e);
        any = true;
      }
      if (!any) break;
    }
    for (const { X } of plans) resettle(X);
    HALF.trimmed.levels += levels;
    HALF.trimmed.triangles += was - tot;
    const names =
      [...hit]
        .slice(0, 3)
        .map((e) => `${e.X.shot}/${e.X.C.name}/${e.X.C.parts[e.F[0].owner].name}`)
        .join(', ') + (hit.size > 3 ? ', ...' : '');
    const head = `chars: ${t} stored ${k(was)} triangles, over its allowance of ${k(cap)}`;
    if (!levels) warn(`${head}; every source has one level left, so nothing was dropped`);
    else
      warn(
        `${head}; dropped ${levels} finest level${levels > 1 ? 's' : ''}, leaving ${k(tot)}${tot > cap ? ' with one level per source' : ''} (${names})`,
      );
  }
}

//
const CAST_ERR = 0.0015; //
let castWork = 0,
  CAST = new Map();
/* 
                                                                                                              
                                                                                      
 */
function casters(plans) {
  castWork = 0;
  CAST = new Map();
  for (const { X, items } of plans) {
    if (items.every((it) => it.shadow === false)) continue;
    for (const u of X.units)
      try {
        casterFor(X, u);
      } catch (e) {
        warn(`chars: ${X.C.name}: shadow caster`, e);
      }
  }
  CAST = new Map();
}
function casterFor(X, u) {
  if (u.shadow !== 'coarse' || u.add) return;
  const l = u.lv[u.lv.length - 1],
    m = l.m,
    n = l.indices.length / 3;
  if (n < 3000) return;
  //
  if (!everywhere(u.src) && u.lv.length > 1 && X.S.length) {
    let lo = Infinity;
    for (const { v, st } of X.S) {
      const b = worldBox({ C: X.C }, u, st);
      if (!b) {
        lo = 0;
        break;
      }
      const e = v.pos,
        d = Math.hypot(
          Math.max(b[0] - e[0], 0, e[0] - b[3]),
          Math.max(b[1] - e[1], 0, e[1] - b[4]),
          Math.max(b[2] - e[2], 0, e[2] - b[5]),
        );
      lo = Math.min(lo, 540 / v.tanY / Math.max(d, 0.02) / (LOD.cfg.error * u.bias));
    }
    if (l.error * lo * 0.7 > 1) return;
  }
  const t0 = now();
  const had = CAST.get(l.indices);
  if ((had !== undefined || castWork < 4e5) && (l.indices === m.indices || u.lv.length === 1)) {
    let best = had;
    if (best === undefined) {
      castWork += n;
      const c = reduceChain(m.full || m.positions, l.indices, { ratios: [0.5, 0.3], stop: CAST_ERR, quick: true });
      best = c && c.length > 1 ? c[c.length - 1] : null;
      CAST.set(l.indices, best);
    }
    if (best && best.indices.length <= l.indices.length * 0.7)
      u.caster = { m, indices: best.indices, error: best.error };
  }
  if (!u.caster && u.far === 'base' && u.base.indices.length <= l.indices.length * 0.6 && !m.full) {
    const out = standOut(X, u.base, m);
    if (out <= CAST_ERR) u.castBase = out;
  }
  spent('shadow', t0);
  u.ms += now() - t0;
}
/*                                                                              */
function standOut(X, base, m) {
  const B = bindMesh(X, base, m),
    P = base.positions,
    Q = m.positions,
    N = m.normals,
    st = Math.max(1, Math.floor(m.n / 1500)),
    ds = [];
  for (let i = 0; i < m.n; i += st) {
    let d = 0;
    for (let k = 0; k < 3; k++) {
      let b = 0;
      for (let q = 0; q < 3; q++) b += P[B.tri[i * 3 + q] * 3 + k] * B.bary[i * 3 + q];
      d += (b - Q[i * 3 + k]) * N[i * 3 + k];
    }
    ds.push(d);
  }
  ds.sort((a, b) => a - b);
  return ds.length ? Math.max(0, ds[Math.floor((ds.length - 1) * 0.95)]) : Infinity;
}

//
function extend(st, a) {
  const R = st.R;
  if (!a) return a;
  let e = st.ext.get(a);
  if (e) return e;
  e = { ...a };
  if (R.drives.length && a.w) {
    const n0 = R.C.shapes.length,
      w = new Float32Array(n0 + R.drives.length);
    w.set(a.w.subarray(0, n0));
    R.drives.forEach((f, i) => {
      let v = 0;
      try {
        v = f(a);
      } catch {}
      w[n0 + i] = v;
    });
    e.w = w;
  }
  if (R.expand && a.P) {
    e.P = R.expand(a.P);
    e.P0 = a.P;
  }
  st.ext.set(a, e);
  st.ext.set(e, e);
  return e;
}
const BX = new Float64Array(6);
function worldBox(R, u, a) {
  const M = a.m,
    lo = BX;
  lo[0] = lo[1] = lo[2] = 1e30;
  lo[3] = lo[4] = lo[5] = -1e30;
  if (a.S) {
    const S = a.S,
      B = u.bounds.L;
    for (let j = 0; j < B.length; j += 7) {
      const m = B[j],
        x = B[j + 1],
        y = B[j + 2],
        z = B[j + 3],
        ex = B[j + 4],
        ey = B[j + 5],
        ez = B[j + 6];
      for (let k = 0; k < 3; k++) {
        const p = M[k],
          q = M[4 + k],
          s = M[8 + k];
        const aa = p * S[m] + q * S[m + 1] + s * S[m + 2],
          b = p * S[m + 4] + q * S[m + 5] + s * S[m + 6],
          c = p * S[m + 8] + q * S[m + 9] + s * S[m + 10];
        const v = aa * x + b * y + c * z + p * S[m + 12] + q * S[m + 13] + s * S[m + 14] + M[12 + k],
          r = Math.abs(aa) * ex + Math.abs(b) * ey + Math.abs(c) * ez;
        if (v - r < lo[k]) lo[k] = v - r;
        if (v + r > lo[k + 3]) lo[k + 3] = v + r;
      }
    }
  } else {
    const C = R.C,
      F = cacheFrame(C, a.P0 ? { P: a.P0 } : a);
    if (!F) return null;
    for (const g of u.bounds.smp) {
      const j = F.o + (C.from ? C.from[g] : g) * 3,
        x = F.P[j],
        y = F.P[j + 1],
        z = F.P[j + 2];
      for (let k = 0; k < 3; k++) {
        const v = M[k] * x + M[4 + k] * y + M[8 + k] * z + M[12 + k];
        if (v - 0.02 < lo[k]) lo[k] = v - 0.02;
        if (v + 0.02 > lo[k + 3]) lo[k + 3] = v + 0.02;
      }
    }
  }
  return lo;
}
function inView(view, x, y, z, r) {
  const c = LOD.frame?.camera;
  if (!c?.right || !c.forward) return true;
  const dx = x - view.eye[0],
    dy = y - view.eye[1],
    dz = z - view.eye[2],
    f = c.forward,
    R = c.right,
    U = c.up;
  const fz = dx * f[0] + dy * f[1] + dz * f[2];
  if (fz < -r) return false;
  const ty = view.tanY,
    tx = ty * view.aspect,
    px = r * Math.sqrt(1 + tx * tx),
    py = r * Math.sqrt(1 + ty * ty);
  return (
    Math.abs(dx * R[0] + dy * R[1] + dz * R[2]) <= Math.max(fz, 0) * tx + px &&
    Math.abs(dx * U[0] + dy * U[1] + dz * U[2]) <= Math.max(fz, 0) * ty + py
  );
}
const pickL = (u, k, mul) => L.choose(u.errors, k, { bias: u.bias * mul, farError: u.farError });
const idxOf = (u, l) => (LOD.cfg.force === 'base' ? u.baseIdx : u.gi[l]);

function select(st, mul) {
  const U = st.R.units;
  let extra = 0;
  for (let i = 0; i < U.length; i++) st.want[i] = pickL(U[i], st.k[i], mul);
  for (const g of st.groups.values()) {
    let m = 1e9;
    for (const i of g) m = Math.min(m, st.want[i] === U[i].lv.length ? 1e8 : st.want[i]);
    if (m < 1e8) for (const i of g) st.want[i] = Math.min(m, U[i].lv.length - 1);
  }
  for (let i = 0; i < U.length; i++) {
    const u = U[i];
    if (!st.vis[i] && LOD.cfg.force == null) st.want[i] = u.far === 'last' ? u.lv.length - 1 : u.lv.length;
    extra += (idxOf(u, st.want[i]).length - u.baseIdx.length) / 3;
  }
  return extra;
}

function frame(view) {
  if (!HALF.items.length || !LOD.scene) return;
  const t0 = now(),
    live = [],
    used = {};
  for (const st of HALF.items) {
    const it = st.it,
      h = it.h;
    if (!h || !h.committed || !h.visible || !it.a) {
      for (const r of st.rec) {
        r.drawn = 0;
        r.level = -1;
      }
      if (st.tagged) {
        L.tag(st, null);
        st.tagged = false;
      }
      continue;
    }
    if (st.R.drives.length || st.R.expand) {
      const a = it.a,
        b = it.b;
      it.a = extend(st, a);
      it.b = b === a ? it.a : extend(st, b);
    }
    const a = it.a,
      M = a.m,
      sc = Math.max(Math.hypot(M[0], M[1], M[2]), Math.hypot(M[4], M[5], M[6]), Math.hypot(M[8], M[9], M[10])) || 1;
    st.R.units.forEach((u, i) => {
      const b = worldBox(st.R, u, a);
      if (!b) {
        st.k[i] = 0;
        st.vis[i] = 1;
        return;
      }
      const e = view.eye,
        d = Math.hypot(
          Math.max(b[0] - e[0], 0, e[0] - b[3]),
          Math.max(b[1] - e[1], 0, e[1] - b[4]),
          Math.max(b[2] - e[2], 0, e[2] - b[5]),
        );
      const cx = (b[0] + b[3]) / 2,
        cy = (b[1] + b[4]) / 2,
        cz = (b[2] + b[5]) / 2,
        r = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2;
      const at = st.rec[i].at;
      at[0] = cx;
      at[1] = cy;
      at[2] = cz;
      at[3] = r;
      st.k[i] = L.pxPerM(d, view) * sc;
      st.vis[i] = inView(view, cx, cy, cz, r) ? 1 : 0;
    });
    st.texel = Math.max(0.001, ((h.sphere?.[3] || 1) * 2) / (HALF.shadowSize || 2048));
    const t = st.R.X.team;
    used[t] = (used[t] || 0) + select(st, 1);
    live.push(st);
  }
  //
  for (const t in used) {
    const cap = LOD.cfg.budget?.[t]?.drawn;
    if (!cap || used[t] <= cap || LOD.cfg.force != null) continue;
    let mul = 1;
    for (let k = 0; k < 12 && used[t] > cap; k++) {
      mul *= 1.4;
      used[t] = 0;
      for (const st of live) if (st.R.X.team === t) used[t] += select(st, mul);
    }
  }
  for (const st of live) write(st);
  HALF.frameMs = now() - t0;
}

//
function shadowOf(u, l, st) {
  const n = u.lv.length;
  if (u.shadow === 'base') return n;
  if (l >= n || u.shadow === 'same') return l;
  const tol = st.texel * 2;
  if (l + 1 < n) {
    const s = l + 1;
    if (u.errors[s] > tol) return l;
    //
    return u.lv[s].m === u.lv[l].m ||
      u.src.shadow === 'coarse' ||
      forcedShadow() ||
      u.gi[s].length <= u.gi[l].length * 0.5
      ? s
      : l;
  }
  if (u.caster) return u.caster.error <= tol ? n + 1 : l;
  return u.castBase !== undefined && u.castBase <= tol ? n : l;
}
function write(st) {
  const { it, R } = st,
    h = it.h,
    U = R.units,
    v0 = h.v0,
    Q = LOD.device.queue,
    ib = LOD.scene.bs[2];
  let dirty = false,
    sdirty = false;
  for (let i = 0; i < U.length; i++) {
    const u = U[i],
      l = st.want[i],
      n = u.lv.length;
    if (st.lv[i] !== l) {
      st.lv[i] = l;
      dirty = true;
    }
    if (st.two) {
      const s = shadowOf(u, l, st);
      if (st.sl[i] !== s) {
        st.sl[i] = s;
        sdirty = true;
      }
    }
    st.rec[i].drawn = l < n ? u.gi[l].length / 3 : 0;
    st.rec[i].level = l < n ? l : -1;
  }
  const put = (lv, o0) => {
    let o = o0;
    const cp = (g) => {
      for (let j = 0; j < g.length; j++) st.buf[o + j] = g[j] + v0;
      o += g.length;
    };
    cp(R.keep);
    for (let i = 0; i < U.length; i++) cp(idxOf(U[i], lv[i]));
    if (o > o0) Q.writeBuffer(ib, (h.i0 + o0) * 4, st.buf, o0, o - o0);
    return o - o0;
  };
  const forced = LOD.cfg.force === 'base';
  if (st.forced !== forced) {
    st.forced = forced;
    dirty = sdirty = true;
  }
  if (dirty) h.indexCount = put(st.lv, 0);
  if (st.two) {
    let same = true;
    for (let i = 0; i < U.length; i++)
      if (st.sl[i] !== st.lv[i]) {
        same = false;
        break;
      }
    if (same) {
      h.lodShadow.first = h.i0;
      h.lodShadow.count = h.indexCount;
      st.sw = false;
    } else {
      if (sdirty || !st.sw) {
        st.sc = put(st.sl, R.cap);
        st.sw = true;
      }
      h.lodShadow.first = h.i0 + R.cap;
      h.lodShadow.count = st.sc;
    }
  }
  if (st.gpu && (dirty || sdirty || !st.ready)) {
    fillActive(st);
    HALF.skinner().upload(st);
  }
  st.ready = true;
  const tags = [];
  let o = h.i0 + R.keep.length;
  for (let i = 0; i < U.length; i++) {
    const u = U[i],
      l = st.lv[i],
      c = idxOf(u, l).length;
    if (c && l < u.lv.length)
      tags.push({
        start: o,
        count: c,
        level: l + u.dropped,
        blend: L.blendOf(u.errors, l, st.k[i], { bias: u.bias, farError: u.farError }),
      });
    o += c;
  }
  if (tags.length || st.tagged) {
    L.tag(st, tags);
    st.tagged = tags.length > 0;
  }
}

Object.defineProperty(prepare, 'name', { value: 'chars' });
LOD.hooks.prepare.push(prepare);
LOD.hooks.frame.push(frame);
