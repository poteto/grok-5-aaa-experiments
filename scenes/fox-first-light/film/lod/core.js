import { makeView, select, gather, frustum, pickLevel, THRESHOLDS } from './kit/lod.js';
import { BUDGET, viewOf } from './build.js';
import { LOD_WGSL } from './wgsl.js';
import { withExtra, extraViews } from './paths.js';
import { prepare, choose, memo, density, below } from './pick.js';
import { COARSE, coarseCut } from './sphook.js';
import { makeVis, fill } from './vis.js';
import { mul, lookAt, perspectiveRevInf } from '../../engine/math.js';
export { BUDGET };

export const KNOBS = {
  on: 1,
  k: 1,
  err: 1,
  errTrunk: 0.5,
  errDead: 1,
  errBole: 1,
  errRock: 1,
  errCover: 1,
  debug: 0,
  clay: 0,
  shadow: 3,
  cast: 0.5,
  speck: 2,
  below: 1,
  blur: 0.15,
  fit: 1,
  frame: 3.6,
  self: 1,
  cull: 1,
  save: 1,
  far: 1,
  trunk: 1,
  dead: 1,
  bole: 1,
  crown: 1,
  cover: 1,
  rock: 1,
  grid: 1,
  cache: 2,
};

export { LOD_WGSL, THRESHOLDS };

const OWN = { trunk: 'errTrunk', dead: 'errDead', bole: 'errBole', rock: 'errRock', cover: 'errCover' };

const asF32 = (a) => (a instanceof ArrayBuffer ? new Float32Array(a) : a);
const pack3 = (P, st) => {
  P = asF32(P);
  if (st === 3) return P;
  const n = (P.length / st) | 0,
    o = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    o[i * 3] = P[i * st];
    o[i * 3 + 1] = P[i * st + 1];
    o[i * 3 + 2] = P[i * st + 2];
  }
  return o;
};
export { pack3 };

function foreign(f) {
  const m = f.viewProjNJ,
    V = f.view,
    N = f.projNJ;
  if (!m || !V || !N) return false;
  for (let c = 0; c < 16; c += 4)
    for (let r = 0; r < 4; r++) {
      if (r === 2) continue;
      const e = N[r] * V[c] + N[4 + r] * V[c + 1] + N[8 + r] * V[c + 2] + N[12 + r] * V[c + 3];
      if (Math.abs(e - m[c + r]) > 1e-4 * (1 + Math.abs(e))) return true;
    }
  return false;
}

export function lodOf(ctx) {
  const W = ctx.world;
  if (W.lod) return W.lod;
  const r = ctx.renderer,
    F = ctx.film || W.film,
    O = ctx.options?.lod;
  const P = { ...KNOBS, ...(F?.layout?.meta?.lod || {}), ...(typeof O === 'object' ? O : {}) };
  if (O === false || O === 0) P.on = 0;
  const stats = {
    parts: {},
    tris: 0,
    source: 0,
    cpuMs: 0,
    thr: {},
    frame: 0,
    passes: { main: 0, shadow: 0 },
    culled: 0,
    saved: {},
  };
  const parts = {};
  const K = () => Math.min(8, Math.max(0.1, +P.k || 1));
  const base = () => P.err * Math.pow(K(), -0.77);
  const cap = (p) => p.budget * K();
  const own = (part) => {
    if (part == null) return 1;
    const v = OWN[part] ? +P[OWN[part]] : 1;
    return (v > 0 ? v : 1) * (parts[part]?.scale ?? 1);
  };
  const owns = () =>
    Object.values(OWN)
      .map((k) => P[k])
      .join();
  let solved = '',
    gen = 0;
  const lensFor = (q, id) => {
    if (!(P.blur > 0 && P.err > 0)) return null;
    try {
      const c = q.cam,
        cam = {
          position: [...c.position],
          target: [...c.target],
          fovY: (c.fovY * Math.PI) / 180,
          up: c.up,
          shotId: id,
          filmFocus: c.focusDist,
          filmStop: c.fStop,
        };
      const l = r.stages?.post?.lens?.({ cam, time: q.t, dt: 1 / 60, renderer: r, aspect: 16 / 9, fwd: q.fwd });
      return l && l.focus > 0 ? l : null;
    } catch {
      return null;
    }
  };
  const search = (cost, t, lim) => {
    if (cost(t) <= lim) return t;
    let lo = t,
      hi = t * 2;
    for (let i = 0; i < 6 && cost(hi) > lim; i++) {
      lo = hi;
      hi *= 2;
    }
    for (let i = 0; i < 5; i++) {
      const m = Math.sqrt(lo * hi);
      if (cost(m) > lim) lo = m;
      else hi = m;
    }
    return hi;
  };
  function solve() {
    const key = [P.err, P.k, P.blur, P.frame, gen, api.height(), owns()].join(':');
    if (solved === key) return;
    solved = key;
    const b = base(),
      list = Object.values(parts).filter((p) => p.cost);
    for (const p of list) p.thr = {};
    if (list.length)
      for (const s of api.shots(3)) {
        const lens = lensFor(s.views[1], s.id);
        const V = s.views.map((q) => ({ ...api.viewFrom(q.cam, b), lens, shot: s.id, full: false }));
        const memoC = new Map();
        const cost = (p, t, sharp) => {
          const k = p.name + t + (sharp ? 's' : '');
          let c = memoC.get(k);
          if (c === undefined) {
            c = 0;
            for (const v of V) c = Math.max(c, p.cost({ ...v, threshold: t, lens: sharp ? null : lens }) || 0);
            memoC.set(k, c);
          }
          return c;
        };
        const T = list.map((p) => search((t) => cost(p, t, true), b * own(p.name), cap(p)));
        const lim = P.frame * 1e6 * K();
        if (lim > 0 && list.length > 1) {
          const at = (i, g) => T[i] * Math.pow(g, 1 / Math.max(0.1, list[i].weight || 1));
          const g = search((g) => list.reduce((n, p, i) => n + cost(p, at(i, g)), 0), 1, lim);
          if (g > 1)
            list.forEach((p, i) => {
              T[i] = at(i, g);
            });
        }
        list.forEach((p, i) => {
          p.thr[s.id] = T[i] / (b * own(p.name));
        });
      }
    for (const p of list)
      stats.thr[p.name] = Object.fromEntries(
        Object.entries(p.thr).map(([a, c]) => [a, +(c * b * own(p.name)).toFixed(2)]),
      );
  }
  const casters = new WeakMap();
  const api = {
    params: P,
    stats,
    budget: BUDGET,
    wgsl: LOD_WGSL,
    loaded: P.on > 0,
    on: (part) => P.on > 0 && (P[part] ?? 1) > 0,
    saving: () => P.on > 0 && P.save > 0,
    mode: () => (P.clay > 0 ? 2 : P.debug > 0 ? 1 : 0),
    height: () => r.outH || r.height,
    part(name, o = {}) {
      const p = (parts[name] ||= { name, thr: {}, solved: '', budget: BUDGET[name]?.drawn || 300000, weight: 1 });
      Object.assign(p, o);
      p.solved = '';
      if (o.cost || o.budget || o.weight) gen++;
      if (o.err !== undefined || o.shading !== undefined) {
        const s = o.err ?? THRESHOLDS[o.shading] ?? 1;
        p.scale = s > 0 ? s : 1;
        gen++;
      }
      stats.parts[name] ||= {
        source: 0,
        drawn: 0,
        draws: 0,
        clusters: 0,
        ms: 0,
        buildMs: 0,
        mb: 0,
        thr: 1,
        shadow: 0,
        culled: 0,
      };
      return p;
    },
    report(name, o) {
      const s = stats.parts[name] || (api.part(name), stats.parts[name]);
      if (o.pass && o.pass !== 'main' && o.pass !== 'color' && o.pass !== 'opaque') {
        const { drawn, pass, ...rest } = o;
        Object.assign(s, rest);
        if (drawn !== undefined) {
          if (pass === 'shadow') s.shadow = drawn;
          else (s.passes ||= {})[pass] = drawn;
        }
      } else Object.assign(s, o);
      let t = 0,
        q = 0,
        sh = 0,
        cu = 0,
        ms = 0;
      const ps = stats.passes;
      for (const k in ps) ps[k] = 0;
      for (const k in stats.parts) {
        const e = stats.parts[k];
        t += e.drawn;
        q += e.source;
        sh += e.shadow || 0;
        cu += e.culled || 0;
        ms += e.ms || 0;
        if (e.passes) for (const n in e.passes) ps[n] = (ps[n] || 0) + e.passes[n];
      }
      stats.tris = t;
      stats.source = q;
      stats.culled = cu;
      stats.cpuMs = +ms.toFixed(2);
      ps.main = t;
      ps.shadow = sh;
    },
    shots(n = 5) {
      const out = [],
        a = F.cut?.t0 ?? 0,
        b = F.cut?.t1 ?? 20;
      for (const s of F.shots || []) {
        const t0 = Math.max(s.t0, a),
          t1 = Math.min(s.t1, b);
        if (!(t1 > t0)) continue;
        const views = [];
        for (let i = 0; i < n; i++) {
          const t = t0 + (t1 - t0) * (0.02 + (0.96 * i) / Math.max(1, n - 1)),
            c = s.at(t);
          views.push({ ...viewOf(c.position, c.target, c.fovY, 16 / 9, s.id), t, cam: c });
        }
        out.push({ id: s.id, t0, t1, views });
      }
      return out;
    },
    views(n = 3) {
      return withExtra(api.filmViews(n));
    },
    filmViews(n = 3) {
      return api
        .shots(n)
        .flatMap((s) => s.views.map(({ eye, fwd, right, up, tx, ty, id }) => ({ eye, fwd, right, up, tx, ty, id })));
    },
    extraViews,
    viewFrom(c, thr = 1) {
      const fov = (c.fovY * Math.PI) / 180,
        H = api.height(),
        asp = (r.outW || r.width) / H;
      return makeView({
        eye: [...c.position],
        fovY: fov,
        height: H,
        viewProj: mul(perspectiveRevInf(fov, asp, 0.05), lookAt(c.position, c.target, c.up || [0, 1, 0])),
        threshold: thr,
      });
    },
    view(f, part, pad = 0) {
      const thr = api.threshold(f, part);
      const v = makeView({
        eye: f.cam.position,
        fovY: f.cam.fovY,
        height: api.height(),
        viewProj: f.viewProjNJ,
        threshold: thr,
        pad,
      });
      const full = !(P.err > 0);
      let lens = null;
      if (P.blur > 0 && !full)
        try {
          lens = r.lens?.(f);
        } catch {}
      v.lens = lens && lens.focus > 0 ? lens : null;
      v.full = full;
      v.shot = f.cam.shotId ?? null;
      v.wide = foreign(f);
      v.part = part;
      v.vp = f.viewProjNJ;
      v.path = vis.count ? vis.pathFor(v) : null;
      return v;
    },
    shotView(q, id, thr, widen = 1) {
      const c = q.cam,
        fov = (c.fovY * Math.PI) / 180,
        H = ctx.options?.height || api.height(),
        asp = ctx.options?.width ? ctx.options.width / H : (r.outW || r.width) / H;
      const m = mul(
        perspectiveRevInf(2 * Math.atan(Math.tan(fov / 2) * widen), asp, 0.05),
        lookAt(c.position, c.target, c.up || [0, 1, 0]),
      );
      const v = makeView({ eye: [...c.position], fovY: fov, height: H, viewProj: m, threshold: thr });
      v.lens = lensFor(q, id);
      v.shot = id;
      v.full = false;
      v.vp = m;
      return v;
    },
    soft(v, d) {
      const l = v.lens;
      if (!l) return 1;
      const k = 1080 / api.height();
      const c = l.cocAt
        ? l.cocAt(d)
        : Math.min(l.maxCoc || 20, Math.abs(((l.cocInf || 0) * (d - l.focus)) / Math.max(d, 0.1)));
      const s = 1 + P.blur * Math.max(0, Math.min(c * k, 30));
      return s > 1 ? Math.pow(2, Math.floor(Math.log2(s) * 16) / 16) : 1;
    },
    density: (h, base) => (base >= 4000 ? density(h, base) : null),
    below(D, v, d, thr, unit = 1) {
      if (!D || !(P.below > 0) || !(thr > 0)) return 1;
      const q = api.height() / 1080;
      return below(D, ((d / v.ppu) * q) / unit, thr / q, +P.below);
    },
    resolve() {
      solved = '';
    },
    shotThreshold(id, part) {
      if (!(P.err > 0)) return 0;
      const p = parts[part];
      let k = 1;
      if (p && P.fit > 0 && p.cost && id != null) {
        solve();
        k = p.thr[id] || 1;
      }
      return base() * own(part) * k;
    },
    err: (part) => (P.err > 0 ? P.err * own(part) : 0),
    errScale: own,
    threshold(f, part) {
      return api.shotThreshold(f.cam.shotId, part);
    },
    sig: () =>
      [
        P.on,
        P.k,
        P.err,
        P.fit,
        P.blur,
        P.frame,
        P.cull,
        P.save,
        P.far,
        P.below,
        api.mode(),
        stats.vis?.gen || 0,
        owns(),
      ].join(),
    px: (v, e, d) => (e / Math.max(d, 0.05)) * v.ppu,
    pick: (chain, v, c, s = 1) => pickLevel(chain, v, c, s, -1, 0),
    count: (h, v, thr = v.threshold) => choose(h, v, thr).triangles,
    shadowView(c) {
      const C = r.cascades;
      if (!C) return null;
      return makeView({
        eye: [0, 0, 0],
        ortho: true,
        pixelsPerUnit: 1 / C.texels[c],
        threshold: Math.max(0.01, P.shadow),
        planes: frustum(C.mats[c]),
      });
    },
    castErr(c, k = 1) {
      const t = r.cascades?.texels?.[c];
      if (!t) return 0;
      return Math.pow(2, Math.floor(Math.log2(t * Math.max(0.05, P.shadow * k)) * 2 + 0.25) / 2);
    },
    casts(c, size) {
      const t = r.cascades?.texels?.[c];
      return !(t > 0 && P.speck > 0) || size >= P.speck * t;
    },
    caster(h, c, o = {}) {
      const e = api.castErr(c, o.k || 1) / (o.scale || 1);
      if (!e) return null;
      if (o.speck !== false && !api.casts(c, 2 * prepare(h).bound[3] * (o.scale || 1))) return EMPTY;
      let m = casters.get(h);
      if (!m) casters.set(h, (m = new Map()));
      const key = e + ':' + (o.max || 60000);
      let I = m.get(key);
      if (!I) m.set(key, (I = castCut(h, e, o.max || 60000)));
      return I;
    },
    cut: (h, o = {}) => makeCut(r.device, h, o, api),
  };
  const vis = (api.vis = makeVis(api));
  W.lod = api;
  (W.tunables ||= {}).worldlod = P;
  (W.probeFeatures ||= {}).lod = (on) => {
    P.on = on ? 1 : 0;
  };
  return api;
}

const EMPTY = new Uint32Array(0);

export function castCut(h, e, max = Infinity) {
  const v = { eye: [0, 0, 0], ppu: 1, ortho: true, planes: null, pad: 0 };
  let s = choose(h, v, e);
  for (let i = 0; i < 24 && s.triangles > max; i++) {
    e *= 1.25;
    s = choose(h, v, e);
  }
  return gather(h, s).slice();
}

export function makeCut(dev, h, o = {}, L = null) {
  const cap = Math.max(3, Math.min(o.cap || h.sourceTriangles, h.sourceTriangles) * 3);
  const most = Math.floor(Math.min(128 * 1048576, (dev.limits?.maxBufferSize || 268435456) / 2) / 12) * 3;
  let buf = null,
    cpu = null,
    held = null,
    heldDbg = false,
    I = h.indices;
  prepare(h);
  if (o.offset) {
    I = new Uint32Array(h.indices.length);
    const S = h.indices,
      d = o.offset;
    for (let i = 0; i < I.length; i++) I[i] = S[i] + d;
  }
  const M = memo(h);
  let Q = null,
    qv = null,
    qt = 0;
  let V = o.vis || null;
  if (!V && L && o.positions && L.loaded) {
    const b = h.fast.bound,
      part = o.part || 'rock';
    V = L.vis.add({
      part,
      h,
      P: pack3(o.positions, o.stride || 3),
      off: o.offset || 0,
      hide: o.hide,
      res: o.res,
      items: [{ id: 0, bound: b, view: o.view || ((v) => ({ ...v, pad: o.pad || 0 })) }],
    });
    if (L.settled) L.vis.run();
  }
  const C = {
    h,
    n: 0,
    tris: 0,
    clusters: 0,
    culled: 0,
    runs: null,
    sel: null,
    update(view, opt = {}) {
      const dbg = !!opt.debug;
      qv = null;
      let list, n, tris;
      if (Array.isArray(view) || opt.cull === false || !view.ppu || view.ortho) {
        const s = select(h, view, opt);
        list = s.clusters;
        n = list.length;
        tris = s.triangles;
        M.ok = false;
        M.changed = true;
        C.sel = s;
      } else {
        let t = opt.threshold ?? view.threshold;
        qv = dbg ? null : view;
        qt = t;
        M.get(view, t, null, 0);
        for (let k = 0; k < 10 && M.tris * 3 > most; k++) {
          t = Math.max(t, 0.25) * 2;
          M.get(view, t, null, 0);
        }
        list = M.buf;
        n = M.n;
        tris = M.tris;
        if (M.changed || !C.sel)
          C.sel = { clusters: M.buf.subarray(0, n), triangles: tris, threshold: opt.threshold ?? view.threshold };
      }
      const S = V && view.path != null && !dbg ? L.vis.get(V, view.path, 0) : null;
      if (!M.changed && S === held && dbg === heldDbg && (C.n || !n || C.culled)) return C;
      held = S;
      heldDbg = dbg;
      let cl = list;
      if (dbg) cl = Uint32Array.from(list.subarray(0, n)).sort((a, b) => h.level[a] - h.level[b] || a - b);
      const need = tris * 3;
      if (!buf || buf.size < need * 4) {
        buf?.destroy();
        const sz = Math.max(need, Math.min(cap, most, Math.max(need * 2, 90000))) | 0;
        buf = dev.createBuffer({
          size: Math.max(64, sz * 4),
          usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
          label: o.label || 'lodCut',
        });
        cpu = new Uint32Array(Math.max(16, sz));
      }
      let w = 0;
      const runs = [];
      if (dbg) {
        for (const c of cl) {
          const f = h.u32[c * 16 + 14],
            k = h.u32[c * 16 + 15];
          cpu.set(I.subarray(f, f + k), w);
          const l = Math.min(7, h.level[c]),
            q = runs[runs.length - 1];
          if (q && q.l === l) q.n += k;
          else runs.push({ l, i0: w, n: k });
          w += k;
        }
      } else w = fill(cpu, 0, h, I, cl, n, S);
      if (w) dev.queue.writeBuffer(buf, 0, cpu, 0, w);
      C.n = w;
      C.tris = w / 3;
      C.culled = tris - w / 3;
      C.clusters = n;
      C.runs = dbg ? runs : null;
      return C;
    },
    clear() {
      C.n = C.tris = C.clusters = C.culled = 0;
      M.ok = false;
      held = null;
    },
    draw(p, inst = 1, first = 0) {
      if (!C.n) return;
      if (COARSE.k > 1 && qv && qt > 0) {
        Q ||= coarseCut(dev, h, I);
        Q.get(qv, qt * COARSE.k, held);
        COARSE.was += C.n / 3;
        if (Q.n && Q.n < C.n) {
          COARSE.tris += Q.n / 3;
          p.setIndexBuffer(Q.buf, 'uint32');
          p.drawIndexed(Q.n, inst, 0, 0, first);
          return;
        }
        COARSE.tris += C.n / 3;
      }
      p.setIndexBuffer(buf, 'uint32');
      if (C.runs && !first && inst === 1) for (const q of C.runs) p.drawIndexed(q.n, 1, q.i0, 0, q.l + 1);
      else p.drawIndexed(C.n, inst, 0, 0, first);
    },
  };
  return C;
}

export const fixedCut = (h, view, opt) => gather(h, select(h, view, opt));
