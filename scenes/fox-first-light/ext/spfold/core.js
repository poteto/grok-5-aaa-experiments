import { H } from './hook.js';
import { fold } from './fold.js';
import { bindings, entries, layoutOf, track, knownOf } from './layout.js';

const now = () => performance.now();
export const warn = (...a) => console.warn('[spfold]', ...a);

const FMOVING = [
  'camPos',
  'camFwd',
  'resolution',
  'jitter',
  'cascadeSplits',
  'cascadeTexel',
  'cascadeDepth',
  'wind',
  'misc',
];
const UMOVING = /^(center|ground|skin|con|pw|ms)$/;
const OPT = { pass: 1, track: 1, once: 1, bake: 1, more: 1, only: 1 };

export function makeCore(r, cfg = {}) {
  const dev = r.device;
  const shapes = new Map(),
    units = new Map();
  let nid = 0;
  function shape(M, entry, stage) {
    if (!entry) {
      const E = entries(M.code).filter((e) => e.stage === stage);
      if (E.length !== 1) return null;
      entry = E[0].name;
    }
    const key = M.id + '.' + entry;
    if (shapes.has(key)) return shapes.get(key);
    let S = null;
    try {
      S = { key, M, entry, stage, B: [] };
      for (const b of bindings(M.code)) {
        if (b.space !== 'uniform') continue;
        const L = layoutOf(M.code, b.ty);
        if (L && L.words !== Infinity) S.B.push({ ...b, L });
      }
    } catch (e) {
      warn(M.label, e?.message || e);
      S = null;
    }
    shapes.set(key, S);
    return S;
  }
  const shapeOf = (k) => (k.S !== undefined ? k.S : (k.S = shape(k.M, k.entry, k.c ? 'compute' : 'fragment')));
  const slot = (s, b) => {
    const g = s.g[b.g],
      G = g && H.groups.get(g),
      q = G && G.e[b.b];
    if (!q) return null;
    let off = q.off;
    if (q.dyn >= 0) off += s.o[b.g]?.[q.dyn] || 0;
    return { M: q.M, off: off >> 2, n: Math.min(q.size >> 2, q.M.u.length - (off >> 2)) };
  };
  let stamp = 0,
    fam = () => null,
    tag = null;
  const touched = new Set();
  function rec(k, s, m, a, b) {
    const f = k.fam === undefined ? (k.fam = fam(k) || null) : k.fam;
    if (!f) return;
    const S = shapeOf(k);
    if (!S) return;
    const work = /Indirect/.test(m) ? 1000 : (a || 0) * (b ?? 1);
    if (!work) return;
    let U = k.stamp === stamp && k.U && bound(k.U, s) ? k.U : null;
    if (U) {
      U.work += work;
      return;
    }
    let key = S.key;
    const got = [];
    for (const q0 of S.B) {
      const q = slot(s, q0);
      if (!q) continue;
      q.M.id ||= ++nid;
      key += `|${q0.g}.${q0.b}=${q.M.id}@${q.off}`;
      got.push([q0, q]);
    }
    U = units.get(key);
    if (!U) {
      U = {
        key,
        fam: f,
        S,
        label: k.label,
        pipes: new Set(),
        slots: [],
        frames: 0,
        work: 0,
        stamp: -1,
        snaps: [],
        V: null,
        g: s.g.slice(),
        c: k.c,
        claim: k.claim || null,
        blind: /Indirect/.test(m),
      };
      for (const [b0, q] of got)
        U.slots.push({
          name: b0.name,
          g: b0.g,
          b: b0.b,
          L: b0.L,
          M: q.M,
          off: q.off,
          n: Math.min(q.n, b0.L.words, 4096),
          ty: b0.ty,
          T: null,
        });
      units.set(key, U);
    }
    U.pipes.add(k);
    k.U = U;
    k.stamp = stamp;
    touched.add(k);
    if (!tag?.extra) U.work += work;
    if (U.stamp === stamp) return;
    U.stamp = stamp;
    if (!tag?.extra) U.frames++;
    U.snaps.push({ ...tag, d: U.slots.map((q) => q.M.u.slice(q.off, q.off + q.n)) });
  }
  const begin = (f) => {
    fam = f;
    H.rec = rec;
    H.live = true;
  };
  const next = (t) => {
    stamp++;
    tag = t;
  };
  const end = () => {
    H.rec = null;
    for (const k of touched) k.U = null;
    touched.clear();
  };
  function settle(U, snaps = U.snaps) {
    return U.slots.map((q, j) => {
      const T = track(q.n);
      for (const s of snaps) T.add(s.d[j]);
      if (q.M.lost || !q.M.wrote || !snaps.length) {
        T.moved.fill(1);
        return T;
      }
      const skip = (n) => {
        const e = q.L.at([n]);
        if (e) T.moved.fill(1, e.i, e.i + e.n);
      };
      if (q.M.b === r.frameBuf) FMOVING.forEach(skip);
      else if (q.M.b.label === 'heroU') for (const n of q.L.fields()) if (UMOVING.test(n)) skip(n);
      return T;
    });
  }
  function foldStage(U, S, o, T, x = {}) {
    const slots = [];
    for (const b of S.B) {
      if (x.skip?.includes(b.name)) continue;
      let j = U.slots.findIndex((q) => q.g === b.g && q.b === b.b && q.ty === b.ty);
      if (j < 0 && x.loose) j = U.slots.findIndex((q) => q.name === b.name && q.ty === b.ty && q.L.words === b.L.words);
      if (j < 0) continue;
      slots.push({ name: b.name, L: b.L, T: T[j], used: new Map(), q: U.slots[j] });
    }
    const roots = new Set(slots.filter((s) => s.L.at([])).map((s) => s.name)),
      K = knownOf(slots);
    const known = x.known ? (p, c) => x.known(p, c) || K(p, c) : K;
    const R = fold(x.code || S.M.code, S.entry, known, {
      ...OPT,
      ...o,
      roots,
      ...(x.store ? { store: new Set(x.store) } : {}),
    });
    return R && { code: R.code, cut: R.cut, slots, fixed: slots.reduce((a, s) => a + s.used.size, 0) };
  }
  function guards(list) {
    const used = new Map();
    for (const X of list)
      if (X)
        for (const s of X.slots) {
          let m = used.get(s.q);
          if (!m) used.set(s.q, (m = new Map()));
          for (const [i, v] of s.used) m.set(i, v);
        }
    return [...used]
      .filter(([, m]) => m.size)
      .map(([q, m]) => {
        const at = Uint32Array.from([...m.keys()].sort((a, b) => a - b));
        return { q, at: at.map((i) => i + q.off), v: Uint32Array.from(at, (i) => m.get(i)), ver: -1, ok: false };
      });
  }
  const tries = () =>
    cfg.more === false ? [{ more: 0 }, { more: 0, bake: 0 }] : [{}, { more: 0 }, { more: 0, bake: 0 }];
  const LAST = { more: 0, bake: 0, pass: 0, track: 0, once: 0 };
  const mod = (code, label) => H.raw.createShaderModule.call(dev, { code, label });
  async function compile(d, c) {
    dev.pushErrorScope('validation');
    let pr;
    try {
      pr = H.raw[c ? 'createComputePipelineAsync' : 'createRenderPipelineAsync'].call(dev, d);
    } finally {
      dev.popErrorScope().catch(() => {});
    }
    return await pr;
  }
  const why = async (m, code, e) => {
    try {
      const x = (await m.getCompilationInfo()).messages.find((x) => x.type === 'error');
      if (x) return (x.message + ' @ ' + (code.split('\n')[x.lineNum - 1] || '').trim()).slice(0, 240);
    } catch {}
    return String(e?.message || e).slice(0, 240);
  };
  async function build(U, o = {}) {
    const t0 = now(),
      k0 = [...U.pipes][0],
      T = o.T || U.T;
    const VS = o.vs && !k0.c && k0.V ? shape(k0.V, k0.d.vertex.entryPoint, 'vertex') : null;
    let err = null;
    const list = tries();
    for (let i = 0; i < list.length; i++) {
      const tr = list[i];
      let F, W;
      try {
        F =
          o.fs === false
            ? null
            : foldStage(U, U.S, o.facts ? { ...tr, facts: o.facts } : tr, T, { code: o.pre, skip: o.skip });
        W = VS ? foldStage(U, VS, tr, T) : null;
      } catch (e) {
        err = String(e?.message || e).slice(0, 240);
        if (tr === LAST) break;
        list.splice(i + 1, list.length, LAST);
        continue;
      }
      if (F && o.edit) F.code = o.edit(F.code) || F.code;
      if (!F && !W) throw new Error('no entry');
      if (F && !F.fixed && W?.fixed) F = null;
      if (W && !W.fixed) W = null;
      const G = guards([F, W]);
      const fixed = G.reduce((a, g) => a + g.at.length, 0);
      if (fixed < (o.min ?? 1)) throw new Error('nothing to fix');
      const foldMs = Math.round(now() - t0),
        t1 = now(),
        label = 'spf.' + U.label;
      let fm = null,
        vm = null;
      dev.pushErrorScope('validation');
      try {
        if (F) fm = mod(F.code, label);
        if (W) vm = mod(W.code, label + '.v');
      } finally {
        dev.popErrorScope().catch(() => {});
      }
      try {
        const map = new Map();
        await Promise.all(
          [...U.pipes].map(async (k) => {
            const d = { ...k.d, label };
            if (k.c) d.compute = { ...k.d.compute, module: fm, entryPoint: U.S.entry };
            else {
              if (fm) d.fragment = { ...k.d.fragment, module: fm, entryPoint: U.S.entry };
              if (vm) {
                if (k.V !== k0.V || k.d.vertex.entryPoint !== k0.d.vertex.entryPoint) {
                  if (!fm) return;
                } else d.vertex = { ...k.d.vertex, module: vm, entryPoint: VS.entry };
              }
            }
            map.set(k, await compile(d, k.c));
          }),
        );
        return {
          U,
          G,
          map,
          fixed,
          code: F?.code,
          vcode: cfg.keep ? W?.code : null,
          live: 0,
          miss: 0,
          info: {
            fixed,
            cut: (F?.cut || 0) + (W?.cut || 0),
            kb: Math.round(((F?.code.length || 0) + (W?.code.length || 0)) / 1024),
            foldMs,
            ms: Math.round(now() - t1),
            ...(W ? { vs: 1 } : {}),
            ...(tr.more === 0 ? { plain: tr === LAST ? 3 : tr.bake === 0 ? 2 : 1 } : {}),
          },
        };
      } catch (e) {
        err = await why(fm || vm, (F || W).code, e);
        if (vm && fm) {
          const e2 = await why(vm, W.code, '');
          if (e2) err = e2;
        }
        warn(U.label + ' refused:', err);
        if (i === list.length - 1 && tr !== LAST) list.push(LAST);
      }
    }
    throw new Error(err);
  }
  const holds = (V) => {
    const G = V.G;
    for (let j = 0; j < G.length; j++) {
      const g = G[j],
        M = g.q.M;
      if (M.lost) return false;
      if (g.ver !== M.ver) {
        const u = M.u,
          at = g.at,
          v = g.v;
        let ok = true;
        for (let i = 0; i < at.length; i++)
          if (u[at[i]] !== v[i]) {
            ok = false;
            break;
          }
        g.ver = M.ver;
        g.ok = ok;
      }
      if (!g.ok) return false;
    }
    return true;
  };
  const differs = (V) => {
    const out = [];
    for (const g of V.G)
      for (let i = 0; i < g.at.length; i++)
        if (g.q.M.u[g.at[i]] !== g.v[i]) out.push(g.q.name + g.q.L.name(g.at[i] - g.q.off));
    return out;
  };
  const bound = (U, s) => {
    const L = U.slots;
    for (let j = 0; j < L.length; j++) {
      const q = L[j],
        g = s.g[q.g];
      if (g === q.g0) continue;
      const G = g && H.groups.get(g),
        e = G && G.e[q.b];
      if (!e || e.M !== q.M) return false;
      let off = e.off;
      if (e.dyn >= 0) off += s.o[q.g]?.[e.dyn] || 0;
      if (off >> 2 !== q.off) return false;
      if (e.dyn < 0) q.g0 = g;
    }
    return true;
  };
  return {
    H,
    units,
    begin,
    next,
    end,
    settle,
    build,
    holds,
    differs,
    bound,
    shape,
    shapeOf,
    foldStage,
    guards,
    tries,
    compile,
    mod,
    slot,
    why,
  };
}
