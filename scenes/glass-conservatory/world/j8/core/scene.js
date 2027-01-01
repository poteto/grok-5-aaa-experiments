import { pick } from './mesh.js';
import { attach } from '../carry.js';
import { ghost as hideDraw } from '../mesh.js';
import { buffer } from '../../../engine/gpu.js';
import { fitSun } from '../../../engine/shadows/fit.js';
import { bounds } from '../../../engine/geometry.js';
import { SW, withTails } from '../../sprays/pack.js';

const IDENT = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0]);
const centroid = (P, I, s) => {
  const a = I[s] * 3,
    b = I[s + 1] * 3,
    c = I[s + 2] * 3;
  return [(P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3];
};

function trace(G, g) {
  const P = G.position,
    I = G.index,
    Q = g.position,
    J = g.index,
    n = J.length / 3,
    N = I.length / 3,
    out = new Int32Array(n).fill(-1);
  const same = (a, b) => {
    for (let c = 0; c < 3; c++) {
      const u = I[a * 3 + c] * 3,
        v = J[b * 3 + c] * 3;
      if (P[u] !== Q[v] || P[u + 2] !== Q[v + 2]) return false;
    }
    return true;
  };
  let a = 0,
    hit = 0;
  for (let b = 0; b < n; b++) {
    let k = a;
    while (k < N && !same(k, b)) k++;
    if (k === N) break;
    out[b] = k;
    a = k + 1;
    hit++;
  }
  return hit && hit >= Math.min(n, 8) * 0.9 ? { out, hit } : null;
}

function remap(ed, g) {
  const G = ed.part.geometry,
    n = g.index.length / 3,
    m = new Uint8Array(n);
  if (g.index === G.index) return ed.mask;
  const T = trace(G, g);
  if (T) {
    for (let i = 0; i < T.hit; i++) m[i] = ed.mask[T.out[i]];
    if (T.hit < n) {
      const V = g.uv,
        J = g.index,
        by = new Map(),
        code = (i) => Math.floor((V[J[i * 3] * 2] - 100) / 2);
      if (V) {
        for (let i = 0; i < T.hit; i++) {
          const c = code(i),
            e = by.get(c) || by.set(c, [0, 0, 0]).get(c);
          e[0]++;
          if (m[i]) {
            e[1]++;
            e[2] = m[i];
          }
        }
        for (let i = T.hit; i < n; i++) {
          const e = by.get(code(i));
          if (e && e[1] * 2 >= e[0]) m[i] = e[2];
        }
      }
    }
    return m;
  }
  if (n === ed.mask.length && g.position.length === G.position.length) return ed.mask;
  const exact = ed.ops.length > 0;
  let cells = null;
  const C = 0.04,
    key = (x, y, z) => `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`;
  if (!exact) {
    cells = new Map();
    for (let i = 0; i < ed.mask.length; i++)
      if (ed.mask[i]) cells.set(key(...centroid(G.position, G.index, i * 3)), ed.mask[i]);
  }
  for (let i = 0; i < n; i++) {
    const [x, y, z] = centroid(g.position, g.index, i * 3);
    if (cells) {
      m[i] = cells.get(key(x, y, z)) || 0;
      continue;
    }
    for (const o of ed.ops)
      if (o.all || o.w(x, y, z, i)) {
        m[i] = o.v;
        break;
      }
  }
  return m;
}

function split(o, m) {
  const g = o.geometry,
    I = o.instances;
  let keep = 0,
    hide = 0;
  for (let i = 0; i < m.length; i++) {
    if (!m[i]) keep++;
    else if (m[i] === 1) hide++;
  }
  if (keep === m.length) return null;
  const was = { geometry: g, instances: I || null };
  const ghost = (x) => {
    const q = { ...o, ...x, name: o.name, noLod: true, j8ghost: true };
    delete q.perf;
    delete q.inertRig;
    delete q.rig;
    return q;
  };
  if (I) {
    const A = new Float32Array(keep * 16),
      B = new Float32Array(hide * 16);
    let a = 0,
      b = 0;
    for (let i = 0; i < m.length; i++) {
      if (!m[i]) A.set(I.subarray(i * 16, i * 16 + 16), a++ * 16);
      else if (m[i] === 1) B.set(I.subarray(i * 16, i * 16 + 16), b++ * 16);
    }
    if (!keep && hide === m.length) return { main: ghost({ j8was: was }), extra: null };
    if (!keep) return { main: hide ? ghost({ instances: B, j8was: was }) : gone(o, was), extra: null };
    return { main: { ...o, instances: A, j8was: was }, extra: hide ? ghost({ instances: B, j8extra: true }) : null };
  }
  if (!keep && hide === m.length) return { main: ghost({ j8was: was }), extra: null };
  const J = new Uint32Array(keep * 3),
    T = [];
  let w = 0;
  for (let i = 0; i < m.length; i++) {
    const s = i * 3;
    if (!m[i]) {
      J[w++] = g.index[s];
      J[w++] = g.index[s + 1];
      J[w++] = g.index[s + 2];
    } else if (m[i] === 1) T.push(s);
  }
  const H = hide ? pick(g, T).geometry : null;
  if (!keep) return { main: H ? ghost({ geometry: H, j8was: was }) : gone(o, was), extra: null };
  return {
    main: { ...o, geometry: { ...g, index: J }, j8was: was },
    extra: H ? ghost({ geometry: H, j8extra: true }) : null,
  };
}

const gone = (o, was) => {
  const q = {
    ...o,
    geometry: { ...o.geometry, index: new Uint32Array(3) },
    instances: undefined,
    castShadow: false,
    noGI: true,
    noLod: true,
    j8ghost: true,
    j8was: { ...was, cast: o.castShadow },
  };
  delete q.perf;
  delete q.inertRig;
  delete q.rig;
  return q;
};

function holdFit(S) {
  if (!S?.casters || S.j8held) return;
  S.j8held = true;
  const prev = Object.getOwnPropertyDescriptor(S, 'fit');
  let cur = S.fit;
  const get = prev?.get || (() => cur),
    set =
      prev?.set ||
      ((f) => {
        cur = f;
      });
  Object.defineProperty(S, 'fit', {
    configurable: true,
    enumerable: true,
    get,
    set(f) {
      const casters = S.casters,
        r = S.r,
        back = [];
      try {
        const L = [];
        for (const o of r.objects) {
          if (o.j8extra || o.j8new) continue;
          const w = o.j8was,
            cast = w && 'cast' in w ? (w.cast ?? (o.layer === 'opaque' || o.layer === 'cutout')) : o.castShadow;
          if (!(cast && o.visible && !o.dynamic && !o.pl.transparent && o.instCount > 0)) continue;
          if (w) {
            const g = o.geometry,
              held = S.naveBarkHeld?.get(w.geometry.position);
            back.push([o, g, o.instData, o.instCount, o.localBounds]);
            o.geometry = held ? { ...w.geometry, position: held } : w.geometry;
            if (w.instances) {
              o.instData = w.instances;
              o.instCount = w.instances.length / 16;
            } else if (o.instData.length !== 16) {
              o.instData = IDENT();
              o.instCount = 1;
            }
            if (w.geometry.position !== g.position) o.localBounds = w.bounds ||= bounds(w.geometry);
          }
          L.push(o);
        }
        Object.assign(
          f,
          fitSun(r.env.sunDir, L, {
            texels: S.P.texels,
            align: 128,
            maxDim: Math.min(8192, S.d.limits.maxTextureDimension2D),
          }),
        );
        S.casters = () => L;
        set(f);
      } catch (e) {
        console.warn('j8 fit: ' + e);
        set(f);
      } finally {
        S.casters = casters;
        for (const [o, g, d, n, b] of back) {
          o.geometry = g;
          o.instData = d;
          o.instCount = n;
          o.localBounds = b;
        }
      }
    },
  });
}

export function scene({ E, ctx, edits, sprays, fresh, link }) {
  const r = ctx.renderer || E.renderer,
    byIndex = new Map(),
    byInst = new Map(),
    extra = [],
    derived = [];
  for (const ed of edits.values()) {
    if (!ed.mask.some((v) => v)) continue;
    const p = ed.part;
    if (p.instances) byInst.set(p.instances, ed);
    else byIndex.set(p.geometry.index, ed);
  }
  let recs = (E.canopyRecs || []).slice(),
    built = null;
  const S = { before: false, ghosts: 0, added: 0, edits: byIndex.size + byInst.size };
  const apply = (o, m) => {
    const s = split(o, m);
    if (!s) return o;
    if (s.main.j8ghost) S.ghosts++;
    if (s.extra) {
      S.ghosts++;
      extra.push([s.main, s.extra]);
    }
    return s.main;
  };
  S.prepare = async () => {
    for (const [rec, m] of sprays)
      for (let k = 0; k < m.length; k++)
        if (m[k] === 2) {
          const B = rec.sprays,
            A = rec.leaves,
            f = B[k * 16 + 8],
            n = B[k * 16 + 9];
          (rec.hidden ||= new Uint8Array(B.length / 16))[k] = 1;
          for (let j = 0; j < n; j++) {
            A[(f + j) * 16 + 3] = 0;
            A[(f + j) * 16 + 7] = 0;
          }
        }
    const perf = (await import('../../perf/module.js')).default;
    if (fresh.length)
      try {
        await perf.finish.call(perf, fresh, { ...ctx, hrPlantReplay: true });
      } catch (e) {
        console.warn('j8 clusters: ' + e);
      }
    if (link.MODULES && !link.MODULES.some((m) => m.name === 'j8')) {
      const i = link.MODULES.findIndex((m) => m.name === 'extra');
      link.MODULES.splice(i + 1, 0, {
        name: 'j8',
        build: (c) => (c.engine.j8scene ? c.engine.j8scene.build(c) : null),
      });
    }
  };
  S.post = (p, o) => {
    if (!o) return o;
    const ed = edits.get(p) || (p.instances ? byInst.get(p.instances) : byIndex.get(p.geometry?.index));
    if (!ed || !ed.mask.some((v) => v)) return o;
    if (o.dynamic || o.skin || o.soft) {
      console.warn(`j8: ${p.name} is simulated and stays drawn`);
      return o;
    }
    if (p.instances) return o.instances && o.instances.length / 16 === ed.mask.length ? apply(o, ed.mask) : o;
    if (o.geometry.index !== p.geometry.index) derived.push(ed);
    return o.geometry.index.length ? apply(o, remap(ed, o.geometry)) : o;
  };
  S.build = () => {
    const objects = [];
    for (const [, x] of extra) objects.push(x);
    const pv = E.naveBrickPaver;
    if (pv?.objs?.length)
      for (const ed of derived) {
        const soil = ed.part.name === 'arch-wing-soil';
        pv.objs = pv.objs.flatMap((o) => {
          if (!o.geometry?.index?.length || /-bed/.test(o.name) !== soil) return [o];
          const s = split(o, remap(ed, o.geometry));
          if (!s) return [o];
          S.ghosts += (s.main.j8ghost ? 1 : 0) + (s.extra ? 1 : 0);
          return s.extra ? [s.main, s.extra] : [s.main];
        });
      }
    for (const p of fresh) {
      try {
        let o = link.partToObject(p, E.mats);
        for (const [n, m] of link.ORDER) if (o && m.object && n !== 'j8') o = m.object(p, o, E);
        if (!o) continue;
        o.j8 = o.j8new = p.j8;
        o.castShadow = !!p.castShadow;
        o.noGI = p.noGI !== false;
        if (p.j8src) o.j8src = p.j8src;
        for (const k of ['hardLod', 'lodBias', 'noCull', 'giMode', 'layer', 'air']) if (p[k] != null) o[k] = p[k];
        for (const k of ['liveLod', 'liveShadow', ...(p.j8aired || [])])
          if (p[k] !== undefined && o[k] === undefined) o[k] = p[k];
        if (p.j8proxy) {
          for (const k in p) if (o[k] === undefined && !/^(mat|j8|hrPlantSkip)/.test(k)) o[k] = p[k];
          o.j8proxy = p.j8proxy;
        }
        if (p.j8dlod) attach(E, o, p.j8dlod);
        delete o.folFit;
        delete o.atFit;
        objects.push(o);
        S.added++;
      } catch (e) {
        if (E.options?.tune?.hstrict) throw e;
        console.warn(`j8 ${p.name} skipped: ` + (e?.stack || e));
      }
    }
    if (r) hideDraw(r, {});
    if (S.edits || fresh.some((p) => p.castShadow)) holdFit(r?.shadows);
    const mains = new Map(extra.map(([m, x]) => [x, m])),
      live = new Map();
    for (const o of r?.objects || []) if (o.j8was) live.set(o.j8was, o);
    return (built = {
      objects,
      finalizeOrder: 151,
      onAdded(ob, o) {
        const m = mains.get(o),
          host = m && live.get(m.j8was);
        if (host)
          Object.defineProperty(ob, 'visible', {
            configurable: true,
            enumerable: true,
            get: () => host.visible,
            set() {},
          });
      },
      async finalize() {
        try {
          hideSprays(E, recs, sprays);
        } catch (e) {
          console.warn('j8 sprays: ' + e);
        }
      },
    });
  };
  S.release = () => {
    const live = new Map();
    for (const o of r?.objects || []) if (o.j8new) live.set(o.name, o);
    edits = new Map();
    sprays = new Map();
    fresh = [];
    ctx = null;
    recs = [];
    byIndex.clear();
    byInst.clear();
    extra.length = 0;
    derived.length = 0;
    if (built) {
      for (const o of built.objects)
        if (o?.j8new) {
          o.perf = null;
          const l = live.get(o.name);
          if (l) for (const k of ['j8src', 'j8dlod', 'air']) if (o[k]) o[k] = l[k];
        }
      built.onAdded = undefined;
      built = null;
    }
    S.release = undefined;
  };
  S.show = (on) => {
    S.before = !on;
    S.swapSprays?.(on);
    for (const o of r.objects) {
      if (o.j8was || o.j8extra) {
        if (o.j8ghost || o.j8shown) {
          o.j8ghost = !!on;
          o.j8shown = !on;
        }
      } else if (o.j8new) o.visible = !!on;
    }
    return on;
  };
  return S;
}

function hideSprays(E, recs, sprays) {
  const C = E.canopy;
  if (!C?.K || !sprays.size) return;
  const order = withTails(recs),
    tails = recs.filter((r) => r.tail).map((r) => r.tail),
    U = C.K.SU.slice();
  let base = 0,
    n = 0;
  const d = E.device;
  order.forEach((R, i) => {
    const rec = i < recs.length ? R : tails[i - recs.length],
      m = sprays.get(rec),
      ns = R.sprays.length / 16;
    if (m)
      for (let k = 0; k < ns; k++)
        if (m[k] === 1) {
          U[(base + k) * SW + 9] = 0;
          n++;
        }
    base += ns;
  });
  if (!n || base !== C.K.ns) {
    if (n) console.warn('j8: spray layout changed, sprays stay drawn');
    return;
  }
  const b = buffer(d, U, GPUBufferUsage.STORAGE, 'j8-sprays');
  const res = [C.cu, b, C.poses, C.args, C.list, C.actB];
  const was = C.cbg,
    now = (C.cbg = d.createBindGroup({
      layout: C.cl,
      entries: res.map((x, i) => ({ binding: i, resource: { buffer: x } })),
    }));
  E.j8scene.sprays = n;
  E.j8scene.swapSprays = (on) => {
    C.cbg = on ? now : was;
  };
}
