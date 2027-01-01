import { rebase } from '../physics/rebase.js';
import { entries, report, keyOf } from './registry.js';
import { extract, complete, nearest, pieces as comps, boxOf, join } from './mesh.js';
import * as carry from './carry.js';

const OWNER = {
  'fig-leaves': 'botanist',
  'fig-ferns': 'botanist',
  'perch-ferns': 'botanist',
  'fig-wood': 'nave',
  fig: 'heir',
  figs: 'heir',
  twig: 'heir',
  fronds: 'heir',
};

function roleOf(act, g) {
  const D = act.data,
    name = g.part.name || '';
  if (D.crt || /^crt-dress/.test(name)) return () => 'perch-ferns';
  if (!D.frondTint) return null;
  const free = new Set(D.free || []),
    struck = (b) => D.frondTint.some((F) => b >= F[0] && b < F[0] + F[1]);
  return (b) =>
    free.has(b)
      ? 'fig'
      : struck(b)
        ? 'fronds'
        : name === 'drop-skin'
          ? 'figs'
          : name === 'drop-leaf'
            ? 'fig-leaves'
            : name === 'drop-bark'
              ? b >= 2 && b < 10
                ? 'twig'
                : 'fig-wood'
              : 'fig-ferns';
}

function split(act, R) {
  const out = [],
    by = new Map();
  for (const g of R.groups) {
    const role = roleOf(act, g);
    if (!role) continue;
    const I = g.geometry.index,
      L = new Map();
    for (let t = 0; t < I.length; t += 3) {
      const r = role(g.bind[I[t] * 3]);
      (L.get(r) || L.set(r, []).get(r)).push(t);
    }
    for (const [r, tris] of L) {
      const key = `${r}.${g.kind}.${g.mat}`;
      (by.get(key) || by.set(key, { r, list: [] }).get(key)).list.push({
        g,
        ...extract(g.geometry, tris, { bind: [g.bind, 3] }),
      });
    }
  }
  for (const [key, { r, list }] of by) {
    const g = list[0].g,
      geometry = join(list.map((q) => q.geometry)),
      bind = new Float32Array(geometry.position.length);
    let o = 0;
    for (const q of list) {
      bind.set(q.bind, o);
      o += q.bind.length;
    }
    out.push({
      id: key,
      act: act.id || act.kind,
      role: r,
      owner: OWNER[r],
      mat: g.mat,
      material: g.part.material || null,
      moving: g.kind !== 'still',
      kind: g.kind,
      tris: geometry.index.length / 3,
      box: boxOf(geometry.position),
      geometry,
      bind,
      src: g,
      R,
      A: act,
    });
  }
  return out;
}

function cutPieces(G) {
  const g = G.geometry,
    I = g.index,
    E = g.extra;
  let id, n;
  if (G.role === 'fig-leaves' && E) {
    const nv = g.position.length / 3;
    id = new Int32Array(nv);
    n = 0;
    let blade = false,
      key = NaN;
    for (let v = 0; v < nv; v++) {
      const stem = Math.floor(E[v * 4] + 0.005) === 3,
        k = E[v * 4 + 2];
      if (v && (stem ? blade : blade && k !== key)) n++;
      if (!stem) key = k;
      blade = !stem;
      id[v] = n;
    }
    n = nv ? n + 1 : 0;
  } else ({ id, n } = comps(g));
  const L = Array.from({ length: n }, (_, i) => ({ i, t: [], box: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] })),
    P = g.position;
  for (let t = 0; t < I.length; t += 3) {
    const q = L[id[I[t]]];
    q.t.push(t);
    for (let j = 0; j < 3; j++) {
      const v = I[t + j] * 3;
      for (let k = 0; k < 3; k++) {
        if (P[v + k] < q.box[k]) q.box[k] = P[v + k];
        if (P[v + k] > q.box[k + 3]) q.box[k + 3] = P[v + k];
      }
    }
  }
  G._id = id;
  return L.filter((q) => q.t.length).map((q) => {
    const v = I[q.t[q.t.length - 1]],
      v0 = I[q.t[0]];
    return {
      i: q.i,
      group: G.id,
      tris: q.t.length,
      box: q.box,
      center: [0, 1, 2].map((k) => (q.box[k] + q.box[k + 3]) / 2),
      base: [P[v0 * 3], P[v0 * 3 + 1], P[v0 * 3 + 2]],
      bone: G.bind[v * 3],
      bind: Array.from(G.bind.subarray(v * 3, v * 3 + 3)),
      extra: E ? Array.from(E.subarray(v * 4, v * 4 + 4)) : null,
      color: g.color ? Array.from(g.color.subarray(v * 4, v * 4 + 4)) : null,
      _t: q.t,
    };
  });
}

export function eventApi(acts, engine = null) {
  const R = new Map(),
    groups = [];
  for (const a of acts) {
    if (!a.parts?.length) continue;
    const r = rebase(a);
    R.set(a, r);
    groups.push(...split(a, r));
  }
  const state = new Map(groups.map((g) => [g, { hide: new Uint8Array(g.tris) }]));
  const added = [];
  const one = (x) =>
    typeof x === 'string' ? groups.find((g) => g.id === x) || groups.find((g) => g.role === x) || null : x;
  const list = (x) =>
    x == null
      ? groups.slice()
      : typeof x === 'function'
        ? groups.filter(x)
        : groups.filter((g) => g.role === x || g.act === x || g.id === x || g.owner === x);
  const pcs = (x) => {
    const g = one(x);
    return (g._p ||= cutPieces(g));
  };
  const pick = (g, p) => {
    if (p == null) return null;
    const all = pcs(g),
      m = (g._m ||= new Map(all.map((q) => [q.i, q])));
    return []
      .concat(p)
      .map((q) => (typeof q === 'number' ? m.get(q) : q))
      .filter(Boolean);
  };
  const geometry = (x, p) => {
    const g = one(x),
      L = pick(g, p);
    const tris = L ? L.flatMap((q) => q._t) : Array.from({ length: g.tris }, (_, i) => i * 3);
    return extract(g.geometry, tris, { bind: [g.bind, 3] });
  };
  const source = (x, p) => {
    const g = one(x);
    if (p == null) return (g._s ||= { geometry: g.geometry, bind: g.bind, near: nearest(g.geometry.position, 0.02) });
    const s = geometry(g, p);
    s.near = nearest(s.geometry.position, 0.01);
    return s;
  };
  const bindTo = (G, x, p) => {
    const s = source(x, p),
      P = G.position,
      out = new Float32Array(P.length);
    for (let v = 0; v < P.length; v += 3) {
      const u = s.near(P[v], P[v + 1], P[v + 2]) * 3;
      out[v] = s.bind[u];
      out[v + 1] = s.bind[u + 1];
      out[v + 2] = s.bind[u + 2];
    }
    return out;
  };
  const drop = acts.find((a) => a.data?.frondTint);
  let fall = null;
  if (drop) {
    const D = drop.data,
      m = D.metrics,
      W = D.bones * 12,
      hero = groups.find((g) => g.role === 'fig' && g.mat === 'matte'),
      path = [];
    if (hero) {
      const c = [0, 1, 2].map((k) => (hero.box[k] + hero.box[k + 3]) / 2),
        M = R.get(drop).pose;
      for (let f = 0; f < D.n; f += 3) {
        const o = f * W + 12;
        path.push([
          ...[0, 4, 8].map((r) => M[o + r] * c[0] + M[o + r + 1] * c[1] + M[o + r + 2] * c[2] + M[o + r + 3]),
          D.start + f / D.fps,
        ]);
      }
    }
    fall = { hang: m.hang, hit: m.hit, rest: m.rest, width: m.figWidth, timing: D.timing, path };
  }
  const pose = (act, t) => {
    const a = acts.find((q) => (q.id || q.kind) === act),
      D = a.data,
      W = D.bones * 12,
      f = Math.min(D.n - 1, Math.max(0, Math.round((t - D.start) * D.fps)));
    return R.get(a).pose.slice(f * W, f * W + W);
  };
  function api(e, st, log) {
    const hide = (x, o = {}) => {
      let n = 0;
      for (const g of typeof x === 'string' && !groups.some((q) => q.id === x) ? list(x) : [one(x)].filter(Boolean)) {
        if (g.owner === 'heir' && e.team !== 'heir') throw new Error(`${g.id} belongs to heir`);
        const H = state.get(g).hide,
          L = pick(g, o.pieces),
          P = g.geometry.position,
          I = g.geometry.index,
          val = o.drop ? 2 : 1;
        const mark = (t) => {
          if (o.where) {
            const a = I[t] * 3,
              b = I[t + 1] * 3,
              c = I[t + 2] * 3;
            if (
              !o.where(
                (P[a] + P[b] + P[c]) / 3,
                (P[a + 1] + P[b + 1] + P[c + 1]) / 3,
                (P[a + 2] + P[b + 2] + P[c + 2]) / 3,
                t / 3,
              )
            )
              return;
          }
          if (!H[t / 3]) {
            H[t / 3] = val;
            log.push([H, t / 3]);
            n++;
          }
        };
        if (L) for (const q of L) q._t.forEach(mark);
        else for (let t = 0; t < I.length; t += 3) mark(t);
      }
      st.removed += n;
      return n;
    };
    const add = (mesh, o = {}) => {
      let tris = 0;
      for (const m of [].concat(mesh)) {
        if (!m) continue;
        const raw = m.geometry || m;
        if (!raw.index?.length) continue;
        const from = one(o.from ?? m.from ?? o.piece?.group);
        if (!from) throw new Error('E.add needs o.from, the group it replaces or joins');
        const what = `event ${keyOf(e)}`,
          G = complete(raw, what, undefined, m.own),
          n = G.position.length / 3,
          nb = from.A.bones;
        let bind = m.bind
          ? m.bind instanceof Float32Array
            ? m.own?.has('bind')
              ? m.bind
              : new Float32Array(m.bind)
            : Float32Array.from(m.bind)
          : null;
        if (!raw.color || !raw.extra || (!bind && o.bone == null)) {
          const s = source(from, o.piece);
          const fill = !bind && o.bone == null;
          if (fill) bind = new Float32Array(n * 3);
          for (let v = 0; v < n; v++) {
            const u = s.near(G.position[v * 3], G.position[v * 3 + 1], G.position[v * 3 + 2]);
            if (fill) for (let k = 0; k < 3; k++) bind[v * 3 + k] = s.bind[u * 3 + k];
            for (const ch of ['color', 'extra'])
              if (!raw[ch] && s.geometry[ch]) for (let k = 0; k < 4; k++) G[ch][v * 4 + k] = s.geometry[ch][u * 4 + k];
          }
        }
        if (!bind) {
          bind = new Float32Array(n * 3);
          for (let v = 0; v < n * 3; v += 3) {
            bind[v] = o.bone;
            bind[v + 1] = o.bone;
            bind[v + 2] = 1;
          }
        }
        if (bind.length !== n * 3) throw new Error(`${what}: bind needs 3 values per vertex`);
        for (let v = 0; v < n; v++)
          if (!(bind[v * 3] >= 0 && bind[v * 3] < nb && bind[v * 3 + 1] >= 0 && bind[v * 3 + 1] < nb))
            throw new Error(`${what}: bone out of range`);
        const mat = m.mat || from.mat,
          material = m.material || (m.mat && m.mat !== from.mat ? undefined : from.material) || undefined;
        const lod = carry.placed(
          carry.record('event', e, carry.merge(e.dlod, m.dlod, o.dlod), raw),
          null,
          (g) => carry.levelOf(g, (x) => complete(x, what)),
          G,
        );
        added.push({
          from,
          e,
          geometry: G,
          bind,
          mat,
          material,
          cast: !!o.cast,
          name: o.name || m.name || from.role,
          lod,
        });
        tris += G.index.length / 3;
      }
      st.added += tris;
      return { tris };
    };
    return {
      engine,
      tune: engine?.options?.tune || {},
      mats: engine?.mats || {},
      groups,
      get: one,
      list,
      pieces: pcs,
      geometry,
      hide,
      add,
      bind: bindTo,
      pose,
      fall,
      replace: (x, mesh, o = {}) => {
        const g = one(x);
        hide(x, o);
        return add(mesh, { ...o, from: o.from || g, piece: o.piece ?? o.pieces });
      },
    };
  }
  return { api, groups, state, added, R };
}

export async function eventActs(engine, acts) {
  const tune = engine.options?.tune || {},
    jobs = entries(tune).filter((e) => e.event);
  if (!jobs.length || !acts.length) return acts;
  const X = eventApi(acts, engine);
  for (const e of jobs) {
    const st = report(engine, e),
      log = [],
      a0 = X.added.length,
      r0 = st.removed,
      d0 = st.added,
      t0 = performance.now();
    try {
      await e.event(X.api(e, st, log));
      st.event = { removed: st.removed - r0, added: st.added - d0, ms: Math.round(performance.now() - t0) };
    } catch (err) {
      for (const [H, i] of log) H[i] = 0;
      X.added.length = a0;
      st.removed = r0;
      st.added = d0;
      st.error = String(err?.message || err);
      if (tune.hstrict) throw err;
      console.warn(`j8 event ${keyOf(e)} skipped: ` + (err?.stack || err));
    }
  }
  const lods = new Map();
  const res = acts.map((a) => {
    const R = X.R.get(a),
      mine = X.groups.filter((g) => g.A === a),
      fresh = X.added.filter((q) => q.from.A === a);
    if (!R || !mine.length || (!fresh.length && !mine.some((g) => X.state.get(g).hide.some(Boolean)))) return a;
    const out = [];
    for (const g of mine) {
      const H = X.state.get(g).hide,
        sets = [[], []];
      for (let i = 0; i < H.length; i++) if (H[i] < 2) sets[H[i]].push(i * 3);
      sets.forEach((T, k) => {
        if (!T.length) return;
        const q =
          T.length === g.tris
            ? { geometry: { ...g.geometry }, bind: g.bind }
            : extract(g.geometry, T, { bind: [g.bind, 3] });
        out.push({
          ...g.src,
          ...q,
          along: new Float32Array(q.bind.length / 3),
          ...(k ? { j8: { ghost: true, key: 'ghost' } } : {}),
        });
      });
    }
    const bins = new Map();
    fresh.forEach((q, i) => {
      const g = q.from,
        key = `${keyOf(q.e)}|${q.name}|${q.cast ? 1 : 0}|${q.material?.name || ''}`;
      const Q = {
        name: q.name,
        mat: q.mat,
        geometry: q.geometry,
        bind: q.bind,
        along: new Float32Array(q.bind.length / 3),
        kind: g.kind,
        wet: null,
        part: { ...g.src.part, material: q.material },
        j8: { key, cast: q.cast, name: `j8-${keyOf(q.e)}-${q.name}` },
      };
      const kind = g.kind === 'still' || g.kind === 'free' ? g.kind : 'rooted',
        b = `${kind}|${q.mat}|${Q.part.wetness ?? ''}|${key}`;
      if (!bins.has(b)) {
        bins.set(b, { at: out.length, kind, L: [] });
        out.push(Q);
      }
      bins.get(b).L.push({ Q, lod: q.lod });
    });
    for (const { at, kind, L } of bins.values()) {
      const Q = out[at];
      let lod = L[0].lod;
      if (L.length > 1) {
        lod = carry.joined(L.map((x) => x.lod));
        const bind = new Float32Array(lod.nv * 3);
        let v = 0;
        for (const x of L) {
          bind.set(x.Q.bind, v);
          v += x.Q.bind.length;
        }
        Object.assign(Q, { geometry: join(L.map((x) => x.Q.geometry)), bind, along: new Float32Array(lod.nv) });
      }
      Q.geometry = carry.dress(Q.geometry, lod);
      Q.j8.dlod = lod;
      lods.set(`phys-${a.id || a.kind}-${kind}-${Q.mat}-${Q.j8.name}`, lod);
    }
    return Object.assign(Object.create(a), { j8: { ...R, groups: out } });
  });
  if (lods.size) handOn(engine, lods);
  return res;
}

function handOn(engine, lods) {
  const all = (engine.j8dlod ||= new Map());
  for (const [k, v] of lods) all.set(k, v);
  const add = engine.addObject;
  if (typeof add !== 'function') return;
  const put = (o, r) => {
    if (o.geometry?.wind) r = carry.follow(r, o.geometry, (P) => nearest(P, 0.01));
    carry.attach(engine, o, r);
    carry.mend(engine, 'event', o.name, r);
  };
  const hook = (o) => {
    const ob = add(o),
      r = ob && lods.get(ob.name);
    if (r) {
      lods.delete(ob.name);
      try {
        put(ob, r);
      } catch (err) {
        console.warn('j8 event: ' + err);
      }
      if (!lods.size && engine.addObject === hook) engine.addObject = add;
    }
    return ob;
  };
  engine.addObject = hook;
  engine.modules?.push({
    name: 'j8-event',
    res: {
      cpuOnly: true,
      noMaterialDraw: true,
      finalizeOrder: -100,
      finalize() {
        if (engine.addObject === hook) engine.addObject = add;
        if (lods.size)
          for (const o of engine.renderer?.objects || []) {
            const r = lods.get(o.name);
            if (r) {
              lods.delete(o.name);
              try {
                put(o, r);
              } catch (err) {
                console.warn('j8 event: ' + err);
              }
            }
          }
      },
    },
  });
}
