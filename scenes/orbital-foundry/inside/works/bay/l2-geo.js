import { Geo, VS, rng, xp } from './geo.js';
import { L2, q, add, off, forced, usable } from '../l2/kit.js';
import '../l2/lod-rules.js';
const hash = (s) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  },
  SKIP = new Set([
    'cap',
    'buf',
    'f',
    'u',
    'nv',
    'idx',
    'ni',
    'stack',
    'r',
    'l2',
    'l2in',
    '__lod',
    'dense',
    'box',
    'lathe',
    'tube',
    'sweep',
    'plate',
    'ngon',
    'arc',
    'use',
    'face',
    'poly',
    'pipe',
    'grid',
    'strap',
  ]),
  OWN = new Set([
    'levels',
    'error',
    'owner',
    'at',
    'radius',
    'solid',
    'add',
    'pin',
    'name',
    'center',
    'range',
    'first',
    'top',
  ]);
function snapOf(g) {
  const s = {};
  for (const k of Object.keys(g)) SKIP.has(k) || (s[k] = g[k]);
  return ((s.m = Array.from(g.m)), s);
}
function side(s, seed) {
  const h = Object.assign(new Geo(s.mats, 0, seed), s);
  return ((h.m = s.m.slice()), (h.stack = []), (h.mid = !1), (h.eqDry = !1), (h.l2side = !0), (h.r = rng(seed)), h);
}
const __mfD = (h) => {
    const d = h.data();
    globalThis.__mf?.(h.buf, h.idx);
    return d;
  },
  isData = (o, h) => o && o !== h && o.idx && o.u;
function dense(g, name, coarse, fine, o = {}) {
  if (g.lod || g.l2side || g.l2in || g.eqDry || off(o.owner)) return coarse ? coarse() : void 0;
  const i0 = g.ni;
  g.l2in = !0;
  let r;
  try {
    r = coarse ? coarse() : void 0;
  } finally {
    g.l2in = !1;
  }
  const i1 = g.ni;
  if (coarse && i1 === i0 && !o.add && !o.at) return r;
  const list = (g.l2 ||= []),
    seed = hash(name + ':' + list.length),
    s0 = g.seed,
    src = fine && typeof fine == 'object' ? fine : o.displace ? { displace: o.displace } : null,
    rec = {};
  for (const k in o) OWN.has(k) || (rec[k] = o[k]);
  let c,
    rad = o.radius;
  if (o.at || i1 === i0) ((c = xp(g.m, o.at || [0, 0, 0])), (rad ??= 0.3));
  else {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = i0; i < i1; i++) {
      const b = g.idx[i] * VS;
      for (let a = 0; a < 3; a++) {
        const x = g.f[b + a];
        (x < lo[a] && (lo[a] = x), x > hi[a] && (hi[a] = x));
      }
    }
    ((c = lo.map((x, a) => (x + hi[a]) / 2)), (rad ??= Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2));
  }
  if (
    (Object.assign(rec, {
      name,
      owner: o.owner,
      center: c,
      radius: rad,
      range: [i0, i1 - i0],
      add: !!o.add,
      pin: o.pin,
      first: i1 > i0 ? g.idx[i0] : -1,
      levels: [],
    }),
    src)
  ) {
    let snap = null;
    const make = (k, fn) => (info) => {
        const h = side((snap ||= snapOf(g)), seed + k),
          out = fn(h, info, s0);
        return isData(out, h) ? out : __mfD(h);
      },
      wrap = (s, k = 0) => {
        if (!s || typeof s != 'object') return s;
        if (Array.isArray(s)) return s.map((x, i) => wrap(x, i + 1));
        const t = { ...rec, ...s };
        for (const f of ['name', 'center', 'radius', 'range', 'first', 'levels', 'dense']) delete t[f];
        s.levels && (t.levels = s.levels);
        for (const f in t) (t[f] === void 0 || (f === 'add' && !t[f])) && delete t[f];
        if ((o.error != null && t.reach == null && t.farError == null && (t.reach = +[].concat(o.error)[0]), t.levels))
          t.levels = t.levels.map((l, i) =>
            typeof l == 'function' ? { build: make(i + 1, l) } : l.build ? { ...l, build: make(i + 1, l.build) } : l,
          );
        else if (typeof t.build == 'function') {
          const b = make(k + 1, t.build);
          t.build = (info) => {
            const v = b(info);
            return v?.idx ? { mesh: v } : wrap(v, k + 7);
          };
        }
        return t;
      };
    ((Array.isArray(src) || src.build || src.levels) && (snap = snapOf(g)), (rec.dense = wrap(src)));
  } else {
    const n = o.levels || (Array.isArray(o.error) ? o.error.length : 1),
      err = Array.isArray(o.error)
        ? o.error
        : Array.from({ length: n }, (_, k) => (o.error || o.reach || 0.002) / (1 + k)),
      snap = snapOf(g);
    rec.levels = err.map((error, k) => ({
      error,
      ...(o.top && k === n - 1 ? { top: !0 } : {}),
      build: () => {
        const h = side(snap, seed + k + 1),
          out = fine(h, k + 1, s0);
        return isData(out, h) && !h.ni ? out : __mfD(h);
      },
    }));
  }
  return (list.push(rec), r);
}
function __memInFree(g, D) {
  if (g.l2?.length && D?.u && D.u.buffer !== g.u?.buffer && D.idx?.buffer !== g.idx?.buffer) {
    globalThis.__mf?.(g.buf, g.idx);
    g.buf = g.f = g.u = g.idx = null;
  }
  return D;
}
function finish(g, D) {
  return __memInFree(g, __memInDone(g, D));
}
function __memInDone(g, D) {
  return (
    g.l2?.length &&
      ((D.l2 = g.l2.filter(
        (p) => p.range[1] === 0 || (p.range[0] + p.range[1] <= D.idx.length && D.idx[p.range[0]] === p.first),
      )),
      D.l2.sort((a, b) => a.range[0] - b.range[0]),
      (L2.bay = globalThis.__lod ? { l2: D.l2 } : D)),
    D
  );
}
function runtime(device, D, W) {
  if (!D.l2?.length) return null;
  if (globalThis.__lod)
    try {
      return globalThis.__lod.bay?.(device, D, W) || null;
    } catch (e) {
      return (console.error('l2: lod failed', e), null);
    }
  const t0 = performance.now(),
    parts = [D];
  let nv = D.nv,
    extra = 0;
  const P = [],
    cap = (globalThis.__cfg?.l2?.maxTris || 25e5) * 3;
  for (const p of D.l2) {
    const N = usable(p.levels);
    if (!N || extra > cap) continue;
    const lv = [];
    try {
      for (const l of p.levels.slice(0, N)) {
        const d = l.build();
        if (extra + d.idx.length > cap && !globalThis.__cfg?.l2?.top) break;
        (lv.push({ error: l.error, d, base: nv }), parts.push(d), (nv += d.nv), (extra += d.idx.length));
      }
      if (!lv.length) continue;
      P.push({ ...p, lv, cur: 0 });
    } catch (e) {
      console.error(`l2: ${p.name} failed: ${e?.stack || e}`);
    }
  }
  const U = new Uint32Array(nv * VS);
  let o = 0;
  for (const d of parts) (U.set(d.u.subarray(0, d.nv * VS), o), (o += d.nv * VS));
  for (const p of P) for (const l of p.lv) ((l.idx = l.d.idx.map((i) => i + l.base)), (l.d = null));
  const mk = (size, usage) =>
      device.createBuffer({ size: Math.max(16, size), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
    vb = mk(U.byteLength);
  device.queue.writeBuffer(vb, 0, U);
  const I = new Uint32Array(D.idx.length + extra),
    ib = mk(I.byteLength),
    G = { vb, ib, n: 0 },
    fill = () => {
      let n = 0,
        at = 0;
      for (const p of P) {
        const [s, c] = p.range;
        if (
          (s > at && (I.set(D.idx.subarray(at, s), n), (n += s - at)),
          (!p.cur || p.add) && (I.set(D.idx.subarray(s, s + c), n), (n += c)),
          p.cur)
        ) {
          const x = p.lv[p.cur - 1].idx;
          (I.set(x, n), (n += x.length));
        }
        at = Math.max(at, s + c);
      }
      (I.set(D.idx.subarray(at), n),
        (n += D.idx.length - at),
        device.queue.writeBuffer(ib, 0, I, 0, n),
        (G.n = n),
        (L2.stats.bay = {
          pieces: P.length,
          fine: P.filter((p) => p.cur).length,
          drawn: n / 3,
          base: D.idx.length / 3,
          stored: (D.idx.length + extra) / 3,
          buildMs: Math.round(ms),
        }));
    };
  add({
    name: 'in.geo',
    kind: 'geometry',
    cost: [
      [0, 0.1],
      [1, 1],
    ],
    weight: 1,
    min: -1,
    max: 1,
  });
  const ms = performance.now() - t0;
  return (
    fill(),
    (G.select = (f) => {
      const C = f.camera,
        H = f.height || f.targets?.height || 1080,
        k = (2 * (C.tanHalfY || Math.tan((C.fovY * Math.PI) / 360))) / H,
        gain = 2 ** (2 * q('in.geo') - 1),
        F = forced(),
        fw = C.forward;
      let moved = !1;
      for (const p of P) {
        let want = 0;
        if (F === 'max') want = p.lv.length;
        else if (typeof F == 'number') want = Math.min(F, p.lv.length);
        else {
          const c = xp(W, p.center),
            d = [c[0] - C.position[0], c[1] - C.position[1], c[2] - C.position[2]],
            z = fw ? d[0] * fw[0] + d[1] * fw[1] + d[2] * fw[2] : Math.hypot(...d);
          if (z > -p.radius) {
            const px = Math.max(z - p.radius * 0.5, 0.05) * k;
            let seen = !0;
            if (fw && C.right && C.up) {
              const ty = (C.tanHalfY || 0.4) * Math.max(z, 0),
                tx = ty * (C.aspect || 16 / 9),
                m = p.radius * 1.5;
              seen =
                Math.abs(d[0] * C.right[0] + d[1] * C.right[1] + d[2] * C.right[2]) < tx + m &&
                Math.abs(d[0] * C.up[0] + d[1] * C.up[1] + d[2] * C.up[2]) < ty + m;
            }
            if (seen)
              for (let i = 0; i < p.lv.length; i++)
                px < p.lv[i].error * gain * (p.cur > i && !f.reset ? 1.15 : 1) && (want = i + 1);
          }
        }
        want !== p.cur && ((p.cur = want), (moved = !0));
      }
      moved && fill();
    }),
    G
  );
}
export { dense, finish, runtime };
