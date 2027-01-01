import { region, heightFn } from './region.js';
import { kindName, hueOf } from './garden.js';
import { stockFor, isKitId, kitFor, growKit, loadKits, stockName, growInPlace } from './stock.js';
import { faces, wallFaces, norm3 } from './surface.js';
import * as Wd from './world.js';
import { about, aboutUp, yawTo, mul, ap, clamp, mix, ss, rng, hashStr, noise, Grid } from './util.js';

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const range = (v, r, d = 1) => (v == null ? d : Array.isArray(v) ? mix(v[0], v[1], r()) : v);
const reg = (o) => o.in ?? o.region ?? o.area;
const FIXED = new Set(['hanging', 'climber', 'lily']);
const grounded = (p) =>
  !FIXED.has(p.kind) && !p.s.pot && !p.host && !p.wall && (p.s.above == null || p.s.above < 0.6 || p.copy || p.added);
const h0 = (o) => (Array.isArray(o.height) ? o.height[1] * 0.7 : o.height != null ? o.height * 0.7 : null);
const xz = (a) => (a.length === 3 ? [a[0], a[2]] : [a[0], a[1]]);

export const isGeo = (g) =>
  !!g &&
  typeof g === 'object' &&
  !!(
    g.geometry ||
    g instanceof RegExp ||
    (Array.isArray(g)
      ? g.some((q) => q && (q.geometry || typeof q === 'string' || q instanceof RegExp))
      : Array.isArray(g.parts))
  );

function spot(a, o) {
  if (Array.isArray(a) || ArrayBuffer.isView(a))
    return a.length < 6 && o.pockets && !o.normal
      ? { p: [a[0], a[1], a[2]], n: [0, 1, 0], level: true, r: 0.3 }
      : { p: [a[0], a[1], a[2]], n: norm3(a.length >= 6 ? [a[3], a[4], a[5]] : o.normal || [0, 1, 0]) };
  if (a.x != null && a.z != null && !a.p && !a.pos && !a.at) {
    const q = norm3(a.n || [0, 1, 0]),
      d = o.drop ?? 0.12;
    return { p: [a.x + q[0] * 0.05, a.y - d, a.z + q[2] * 0.05], n: norm3([q[0], 0.35, q[2]]), r: 0.3 };
  }
  const p = a.p || a.pos || a.at;
  let n = norm3(a.n || a.normal || o.normal || [0, 1, 0]);
  const level = a.kind === 'top' || a.kind === 'foot';
  if (a.out && !a.n && !level) {
    const q = norm3(a.out);
    n = norm3([q[0], a.kind === 'crevice' ? 0.2 : 0.6, q[2]]);
  }
  return { p: [p[0], p[1], p[2]], n, r: a.r, level };
}

function leanXf(s, from, to, yaw, k, n, lean, jitter = 0) {
  const hz = Math.hypot(n[0], n[2]);
  if (s.wall && hz > 0.2) {
    const slope = Math.atan2(n[1], hz),
      a = -slope * lean * 0.7 + (s.wall ? 0.12 : 0),
      ux = n[0] / hz,
      uz = n[2] / hz;
    return aboutUp(from, to, yawTo(ux, uz) + jitter, k, [ux * Math.sin(a), Math.cos(a), uz * Math.sin(a)]);
  }
  const a = Math.acos(clamp(n[1], -1, 1)) * lean;
  if (hz < 1e-4 || a < 1e-3) return about(from, to, yaw, k);
  return aboutUp(from, to, yaw, k, [(n[0] / hz) * Math.sin(a), Math.cos(a), (n[2] / hz) * Math.sin(a)]);
}

function target(G, to, from, o) {
  if (!to) return from.slice();
  if (to.length === 3) return to[1] == null ? [to[0], G.ground(to[0], to[2]), to[2]] : to.slice();
  const f =
    o.on != null && o.op !== 'copy' && o.op !== 'move'
      ? G.surface(o.on, o)
      : o.ground != null
        ? heightFn(o.ground)
        : (x, z) => G.ground(x, z);
  return [to[0], f(to[0], to[1]) + (o.dy || 0), to[1]];
}
function pivot(L, o) {
  if (o.pivot) return o.pivot.length === 3 ? o.pivot : [o.pivot[0], 0, o.pivot[1]];
  if (L.length === 1) return L[0].root.slice();
  const c = [0, 0, 0];
  for (const p of L) for (let k = 0; k < 3; k++) c[k] += p.root[k] / L.length;
  return c;
}
const sel = (G, o, more = {}) => G.select({ ...o, ...more });
const chosen = (o) =>
  ['in', 'region', 'area', 'on', 'id', 'near', 'at', 'from', 'tag', 'where'].some((k) => o[k] != null);
const named = (o) => o.tag != null || o.id != null || o.src != null || o.kinds != null || o.species != null;
const need = (o, what) => {
  if (!chosen(o)) throw new Error(`${what} needs a region (in) or a plant (near, id); use in: 'all' for everything`);
};

function wantsKit(G, o) {
  const k = o.kit ?? o.use ?? G.o.kit;
  if (k === 'stock' || k === false || k == null) return null;
  return k === true || k === 'kit' ? 'auto' : k;
}
async function source(G, what, o, r, at) {
  const kit = wantsKit(G, o) || ((o.kit ?? o.use ?? G.o.kit) == null && isKitId(G, what) ? 'auto' : null),
    h = o.height != null ? range(o.height, r) : null;
  const choose = (L) => {
    if (!L.length) return null;
    if (o.variant != null) return L[o.variant % L.length];
    if (h) {
      const S = L.slice()
        .sort((a, b) => Math.abs(Math.log((a.height || h) / h)) - Math.abs(Math.log((b.height || h) / h)))
        .slice(0, Math.min(o.spread ?? (L.length > 14 ? 5 : 3), L.length));
      return S[(r() * S.length) | 0];
    }
    return L[(r() * L.length) | 0];
  };
  if (kit && !o.pool) {
    G.kits ||= await loadKits({ kits: G.o.kits, engine: G.engine });
    const sp = choose(kitFor(G.kits, what, { kit, height: h }));
    if (sp) {
      let lod = o.lod;
      if (lod == null) {
        G._eyes ||= Wd.eyes(2);
        let d = 1e9;
        for (const e of G._eyes) d = Math.min(d, Math.hypot(e.eye[0] - at[0], e.eye[1] - at[1], e.eye[2] - at[2]));
        lod = d < 2 ? 0 : d < 7 ? 1 : 2;
      }
      const s = await growKit(G, sp, {
        seed: (r() * 1e6) | 0,
        lod,
        height: h || undefined,
        more: o.grow && typeof o.grow === 'object' ? o.grow : undefined,
      });
      if (s) {
        G.stats.kit = (G.stats.kit || 0) + 1;
        return { s, from: null, k: h ? clamp(h / s.height, 0.7, 1.4) : 1 };
      }
    }
    if (kit === 'only' || o.fallback === false) return null;
    G.stats.fallback = (G.stats.fallback || 0) + 1;
  }
  let L = o.pool || stockFor(G, o.fallback && typeof o.fallback === 'string' ? o.fallback : what, h);
  if (o.maxTris) {
    const F = L.filter((e) => e.tris <= o.maxTris);
    if (F.length) L = F;
  }
  let e = choose(L);
  if (e && !e.s) e = choose(L.filter((q) => !q.grown));
  if (!e) {
    if (!(G._miss ||= new Set()).has(what)) {
      G._miss.add(what);
      G.warn(`no plant for '${what}'`);
    }
    return null;
  }
  return { s: e.s, from: e.from, k: h ? clamp(h / e.s.height, o.fit?.[0] ?? 0.6, o.fit?.[1] ?? 1.6) : 1 };
}

function roofFit(G, S, at, k, o) {
  const H = S.s.height * k;
  if (o.roof === false || G.o.roof === false || H < 3 || !Wd.indoors(at[0], 1, at[2], 0)) return k;
  const room = Wd.roofAt(at[0], at[2]) - (o.headroom ?? 0.4) - at[1];
  return room < H && room > 1 ? k * Math.max(0.5, room / H) : k;
}

function fitInPlace(G, S, at, k, o, yaw) {
  const mode = o.room ?? G.o.room;
  if (!S.s.recipe || mode === false || o.roof === false || G.o.roof === false || !Wd.indoors(at[0], 1, at[2], 0))
    return null;
  const iron = mode === true || mode === 'iron' || (!G.planned && mode !== 'shell'),
    free = (x, y, z) => Wd.roomAt(x, y, z, iron);
  if (mode !== true && mode !== 'shell') {
    const A = S.s.pts,
      c = Math.cos(yaw) * k,
      n = Math.sin(yaw) * k;
    let hit = 0;
    for (let i = 0; i < A.length; i += 3) {
      if (A[i + 1] * k < 1) continue;
      if (free(at[0] + c * A[i] + n * A[i + 2], at[1] + A[i + 1] * k, at[2] - n * A[i] + c * A[i + 2]) < 0.1) hit++;
    }
    if (hit < (A.length / 3) * 0.03) return null;
  }
  return growInPlace(G, S.s, at, k, free, Wd.roofAt, Math.round(yaw * 100));
}
function put(G, S, at, o, r, scale, face) {
  let yaw = o.yaw != null && !Array.isArray(o.yaw) ? o.yaw : Array.isArray(o.yaw) ? range(o.yaw, r) : r() * Math.PI * 2;
  const sink = o.sink ?? (FIXED.has(S.s.kind) ? 0 : S.s.height > 3 ? 0.05 : 0.02);
  let k = roofFit(G, S, at, scale * S.k, o);
  let T,
    n = face || (o.normal || o.up ? norm3(o.normal || o.up) : null);
  if (!n && !o.tilt && S.s.recipe) {
    const f = fitInPlace(G, S, [at[0], at[1] - sink, at[2]], k, o, yaw);
    if (f) {
      S = { s: f, from: null, k: 1 };
      k = f.fit;
      yaw = 0;
    }
  }
  if (!n && o.align) n = G.normalAt(at[0], at[2], clamp(S.s.radius * k * 0.4, 0.12, 0.5));
  if (n && (face || o.normal || o.up || n[1] < 0.995)) {
    const lean = range(
      o.lean ?? (face || o.normal ? (S.s.wall ? 1 : 0.6) : o.up ? 1 : o.align === true ? 0.5 : o.align),
      r,
    );
    const to = [at[0] - n[0] * sink, at[1] - n[1] * sink, at[2] - n[2] * sink];
    T = leanXf(S.s, S.s.root, to, yaw, k, n, lean, S.s.wall ? (r() - 0.5) * 0.5 : 0);
  } else T = about(S.s.root, [at[0], at[1] - sink, at[2]], yaw, k, o.tilt);
  const base = S.from
    ? {
        s: S.s,
        M: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
        guests: o.guests ? S.from.guests.map((g) => ({ s: g.s, M: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] })) : [],
      }
    : S.s;
  return G.clone(base, T, o);
}

function volumes(o, sun) {
  const V = [];
  if (sun) {
    const S = o.dir || Wd.sunDir(),
      len = o.len ?? 16,
      w = o.r ?? o.w ?? 1,
      back = o.back ?? 0.2;
    for (const a of Array.isArray(o.at?.[0]) ? o.at : [o.at])
      V.push(
        region({
          capsule: [
            a[0] - S[0] * back,
            a[1] - S[1] * back,
            a[2] - S[2] * back,
            a[0] + S[0] * len,
            a[1] + S[1] * len,
            a[2] + S[2] * len,
            w,
            o.r1 ?? w,
          ],
        }),
      );
    return V;
  }
  const cams = o.shot
    ? [0.1, 0.5, 0.9].map((u) => Wd.camera(o.shot, u))
    : o.t != null
      ? [Wd.camera(o.t)]
      : [{ eye: o.eye || o.from, at: o.at || o.to, fov: o.fov ?? 0.8 }];
  for (const c of cams) {
    const e = o.eye || c.eye,
      a = o.at || o.to || c.at,
      d = [a[0] - e[0], a[1] - e[1], a[2] - e[2]],
      L = Math.hypot(...d) || 1,
      len = o.len ?? L;
    const r0 = o.r0 ?? o.r ?? 0.35,
      r1 = o.r1 ?? o.r ?? Math.max(r0, len * Math.tan((c.fov || 0.8) / 2) * (o.open ?? 0.35));
    V.push(
      region({ capsule: [...e, e[0] + (d[0] / L) * len, e[1] + (d[1] / L) * len, e[2] + (d[2] / L) * len, r0, r1] }),
    );
  }
  return V;
}

function fitOut(G, p, V, tol, o) {
  const M0 = p.M,
    min = o.minScale ?? 0.6;
  for (const s of [1, 0.9, 0.8, 0.7, 0.6, 0.5].filter((s) => s >= min - 1e-6))
    for (let i = 0; i < 12; i++) {
      if (s === 1 && !i) continue;
      const T = about(p.root, p.root, ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 6, s);
      p.M = mul(T, M0);
      const was = p.moved;
      p.moved = true;
      const sh = G.share(p, V, tol);
      p.M = M0;
      p.moved = was;
      if (sh <= tol) return T;
    }
  return null;
}
function openUp(G, o, V) {
  const tol = o.tol ?? 0.04,
    mode = o.mode || 'fit';
  let n = 0;
  for (const p of sel(G, { ...o, in: reg(o), at: null, from: null, near: null, r: null, litter: false })) {
    if (p.dead || p.host || (p.s.patch && !o.cover)) continue;
    if (G.share(p, V, tol) <= tol) continue;
    if (!G.free(p, o)) continue;
    if (mode !== 'remove' && !p.guests.length) {
      const T = fitOut(G, p, V, tol, o);
      if (T) {
        G.xform(p, T, o);
        n++;
        continue;
      }
      if (mode === 'shrink') continue;
    } else if (mode === 'shrink') continue;
    n += G.remove(p, o);
  }
  if (o.keep !== false && mode !== 'shrink') G.keepOut.push(...V);
  return n;
}

export const OPS = {
  clear(G, o) {
    if (!chosen(o) && o.kind == null && o.kinds == null && o.src == null && o.species == null) need(o, 'clear');
    if (reg(o) == null && o.on != null) {
      const S = G.surface(o.on, o);
      if (S.empty) return 0;
      o = { ...o, in: S.region };
    }
    const R = region(reg(o));
    let n = 0;
    const r = G.rand(o);
    for (const p of sel(G, o)) {
      if (o.share != null && r() >= o.share) continue;
      n += G.remove(p, o);
    }
    if (
      o.skin ??
      (reg(o) != null &&
        o.kind == null &&
        o.kinds == null &&
        o.species == null &&
        o.share == null &&
        !o.except &&
        !o.where &&
        !o.height &&
        !o.tag)
    )
      G.skinOps.push({ R, cut: true });
    return n;
  },
  keepout(G, o) {
    G.keepOut.push(region(reg(o)));
    return 0;
  },
  protect(G, o) {
    let n = 0;
    for (const p of sel(G, o)) {
      p.event = p.event || 'protected';
      n++;
    }
    return n;
  },
  ground(G, o) {
    if (o.on != null) {
      const S = G.surface(o.on, o);
      if (!S.empty) G.setGround(reg(o) ?? S.region, S, { bed: o.bed ?? true, over: o.over });
      return 0;
    }
    G.setGround(reg(o), o.ground ?? o.by ?? o.to, {
      relative: o.relative ?? (o.ground == null && o.by != null),
      bed: o.bed,
    });
    return 0;
  },
  lift(G, o) {
    need(o, 'lift');
    const S = o.on != null ? G.surface(o.on, o) : null;
    if (S?.empty) return 0;
    const RR = reg(o) ?? S.region,
      R = region(RR),
      gsrc = S || (o.ground ?? o.to),
      rel = gsrc == null,
      f0 = heightFn(rel ? (o.by ?? 0) : gsrc);
    const before = G.layers.slice(),
      prev = (x, z) => {
        let h = G.old(x, z);
        for (const L of before) if (L.R.has(x, h, z)) h = L.f(x, z, h);
        return h;
      };
    const f = S
      ? (x, z) => {
          const v = S.at(x, z);
          return v === v ? (o.over ? Math.max(v, prev(x, z)) : v) : prev(x, z);
        }
      : rel
        ? f0
        : (x, z) => {
            const v = f0(x, z);
            return Number.isFinite(v) ? v : prev(x, z);
          };
    const dy = (x, z) => (rel ? f(x, z) : f(x, z) - prev(x, z));
    let n = 0;
    const align = o.align ? (o.align === true ? 0.5 : o.align) : 0;
    for (const p of sel(G, { ...o, in: R })) {
      if (p.host) continue;
      if (!(o.fixed || (o.kind != null && FIXED.has(p.kind)) || (o.pots && p.s.pot)) && !grounded(p)) continue;
      const [x, y, z] = p.root;
      if (S && !S.has(x, z)) continue;
      if (o.maxSlope != null) {
        const e = 0.15,
          sl = Math.atan(Math.hypot(f(x + e, z) - f(x - e, z), f(x, z + e) - f(x, z - e)) / (2 * e));
        if (sl > o.maxSlope) {
          if (o.drop !== false) n += G.remove(p, o);
          continue;
        }
      }
      let d = o.mode === 'snap' ? (rel ? prev(x, z) + f(x, z) : f(x, z)) - y - (o.sink ?? 0.02) : dy(x, z);
      if (align && p.height < 2.5 && !p.s.patch && !p.s.litter) {
        const e = clamp(p.radius * 0.4, 0.12, 0.5),
          sx = (f(x + e, z) - f(x - e, z)) / (2 * e),
          sz = (f(x, z + e) - f(x, z - e)) / (2 * e);
        n += G.xform(p, leanXf(p.s, p.root, [x, y + d, z], 0, 1, norm3([-sx, 1, -sz]), align), o);
        continue;
      }
      if (Math.abs(d) < (o.tol ?? (S ? 0.04 : 1e-5))) continue;
      if (o.maxMove != null && Math.abs(d) > o.maxMove) {
        if (o.drop === true) n += G.remove(p, o);
        continue;
      }
      if (o.roof !== false && p.height > 1.5 && d > 0) {
        const room = Wd.roofAt(x, z) - 0.3 - (y + d);
        if (room < p.height && o.roof === 'fit') {
          const s = clamp(room / p.height, 0.5, 1);
          n += G.xform(p, about(p.root, [x, y + d, z], 0, s), o);
          continue;
        }
      }
      n += G.xform(p, [1, 0, 0, 0, 0, 1, 0, d, 0, 0, 1, 0], o);
    }
    const whole = RR != null && o.kind == null && o.kinds == null && o.tag == null && o.id == null && o.src == null;
    if (o.skin ?? (whole && !(S && G.planned))) G.skinOps.push({ R, dy });
    if (o.remember ?? whole)
      G.setGround(RR, S || f, { relative: rel, bed: o.bed ?? (S ? true : undefined), over: o.over });
    return n;
  },
  move(G, o) {
    need(o, 'move');
    const L = sel(G, o).filter((p) => !p.host || o.id || o.near);
    if (!L.length) {
      if (o.near || o.id || o.at) G.warn('move: nothing matches ' + JSON.stringify(o.near || o.id || o.at));
      return 0;
    }
    const r = G.rand(o),
      each = o.each || (!o.to && !o.by && !o.pivot && (Array.isArray(o.yaw) || Array.isArray(o.scale)));
    let n = 0;
    if (each) {
      for (const p of L) {
        const to = o.by ? p.root.map((v, i) => v + o.by[i]) : p.root;
        n += G.xform(p, about(p.root, to, range(o.yaw, r, 0), range(o.scale, r, 1), o.tilt), o);
      }
      return n;
    }
    const c = pivot(L, o),
      to = o.by ? c.map((v, i) => v + (o.by[i] || 0)) : target(G, o.to, c, o);
    if (o.to && o.to.length === 2 && L.length > 1) to[1] += c[1] - G.ground(c[0], c[2]);
    const T = about(c, to, range(o.yaw, r, 0), range(o.scale, r, 1), o.tilt);
    for (const p of L)
      n += G.xform(
        p,
        L.length > 1 && o.settle !== false && grounded(p) && !(o.to?.length === 3) && !o.by ? settle(G, p, T) : T,
        o,
      );
    return n;
  },
  copy(G, o) {
    need(o, 'copy');
    const L = sel(G, { ...o, litter: o.litter ?? false, dead: o.dead }, { op: 'copy' }).filter(
      (p) => !p.host && !p.s.stump,
    );
    if (!L.length) {
      G.warn('copy: nothing matches');
      return 0;
    }
    const r = G.rand(o),
      c = pivot(L, o),
      tos = Array.isArray(o.to?.[0]) ? o.to : [o.to];
    let n = 0;
    for (const t of tos) {
      const yaw = range(o.yaw, r, 0),
        s = range(o.scale, r, 1),
        to = o.by && !t ? c.map((v, i) => v + o.by[i]) : target(G, t, c, o);
      if (t && t.length === 2 && L.length > 1) to[1] += c[1] - G.ground(c[0], c[2]);
      const T = about(c, to, yaw, s, o.tilt);
      for (const p of L)
        if (
          G.clone(
            p,
            L.length > 1 && o.settle !== false && grounded(p) && t?.length !== 3 && !o.by ? settle(G, p, T) : T,
            o,
          )
        )
          n++;
    }
    return n;
  },
  async place(G, o) {
    const r = rng((o.seed ?? 1) * 31 + (hashStr(String(o.plant ?? o.kind)) % 9973));
    let a = o.at || [o.x, o.y, o.z];
    if (a && !Array.isArray(a) && !ArrayBuffer.isView(a)) {
      const q = spot(a, o);
      a = q.p;
      if (!q.level && !o.normal) o = { ...o, normal: q.n };
    }
    const at = target(G, a, a, o);
    if (o.y == null && a.length === 3 && kindName(o.plant ?? o.what ?? o.kind) === 'lily' && o.ground == null)
      at[1] = Wd.waterY(at[0], at[2]);
    const S = await source(G, o.plant ?? o.what ?? o.kind, o, r, at);
    if (!S) return 0;
    let face = null;
    if (!o.normal && o.on != null && o.align) face = G.surface(o.on, o).normal(at[0], at[2]);
    return put(
      G,
      S,
      at,
      o.normal
        ? { wall: true, sink: 0.03, ...o }
        : face
          ? { ...o, lean: o.lean ?? (o.align === true ? 0.5 : o.align) }
          : o,
      r,
      range(o.scale, r, 1),
      face,
    )
      ? 1
      : 0;
  },
  async scatter(G, o) {
    if (o.wall || o.faces || (o.slope && o.on != null && o.slope[0] >= 0.6)) return OPS.cling(G, o);
    const S0 = o.on != null ? G.surface(o.on, o) : null;
    if (S0?.empty) return 0;
    if (!S0 && reg(o) == null) throw new Error('scatter needs a region (in) or geometry (on)');
    const R = region(reg(o) ?? S0.region),
      r = G.rand(o),
      b = R.box;
    let mixL = o.mix || o.plant || o.kind || o.kinds || 'fern';
    mixL =
      typeof mixL === 'string'
        ? [[mixL, 1]]
        : Array.isArray(mixL)
          ? mixL.map((m) => (Array.isArray(m) ? m : [m, 1]))
          : Object.entries(mixL);
    const tot = mixL.reduce((s, m) => s + m[1], 0);
    let pool = null;
    if (o.from) {
      const F = o.from,
        q =
          typeof F === 'object' &&
          !Array.isArray(F) &&
          ['in', 'kind', 'kinds', 'id', 'near', 'src', 'where', 'species'].some((k) => F[k] != null)
            ? { ...F }
            : { in: F };
      if (q.kind == null && q.kinds == null && q.species == null && q.id == null && (o.kind || o.kinds || o.plant))
        q.kind = o.kind || o.kinds || o.plant;
      pool = G.select({ litter: false, dead: true, ...q }, G.orig)
        .filter((p) => !p.s.stump && !p.host && !p.s.patch && !p.s.pot && p.s.tris > 60)
        .map((p) => ({ s: p.s, from: p, height: p.s.height, tris: p.s.tris }));
      if (!pool.length) {
        G.warn('scatter: empty source');
        return 0;
      }
      if (o.maxTris) {
        const C = pool.filter((e) => e.tris <= o.maxTris);
        if (C.length) pool = C;
      }
      const nv = o.variants ?? 20;
      if (pool.length > nv) {
        for (let i = pool.length - 1; i > 0; i--) {
          const j = (r() * (i + 1)) | 0;
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        pool = pool.slice(0, nv);
      }
    }
    const want = Math.round(
        o.count ?? (o.density ?? 2) * (S0 && reg(o) != null ? Math.min(R.area, S0.region.area) : R.area),
      ),
      gf = S0 ? S0 : o.ground != null ? heightFn(o.ground) : (x, z) => G.ground(x, z);
    const avoid = list(o.avoid).map(region),
      cl = o.cluster == null ? null : typeof o.cluster === 'number' ? { k: o.cluster } : { k: 0.8, ...o.cluster };
    const rnd = () => [mix(b[0], b[3], r()), mix(b[2], b[5], r())];
    const inside = (x, z) => R.has(x, R.flat ? 0 : (b[1] + b[4]) / 2, z) && (!S0 || S0.has(x, z));
    const pickKind = () => {
      let u = r() * tot;
      for (const m of mixL) if ((u -= m[1]) <= 0) return m[0];
      return mixL[0][0];
    };
    let centres = [];
    if (cl) {
      const nc = cl.n ?? Math.max(1, Math.round(want / (cl.per ?? 8)));
      for (let i = 0; i < nc * 20 && centres.length < nc; i++) {
        const [x, z] = rnd();
        if (inside(x, z)) centres.push([x, z, pickKind(), (cl.r ?? 0.8) * mix(0.7, 1.3, r())]);
      }
    }
    const occ = new Grid(1),
      gap = o.spacing ?? 0.55;
    const buried = (p) => {
      if (!S0 && o.ground == null && !G.layers.length) return false;
      const [x, y, z] = p.root;
      if (x < b[0] - 2 || x > b[3] + 2 || z < b[2] - 2 || z > b[5] + 2) return false;
      const h = S0 ? S0.at(x, z) : gf(x, z);
      return h - y > Math.max(0.25, p.height * 0.5);
    };
    if (o.avoidPlants !== false)
      for (const p of G.plants)
        if (!p.dead && !p.s.patch && !p.s.litter && !p.s.stump && !p.host && grounded(p) && !buried(p))
          occ.add(p.root[0], p.root[2], [
            p.root[0],
            p.root[2],
            p.kind === 'tree' || p.kind === 'palm' || p.kind === 'treefern' ? 0.3 : p.radius * (o.crowd ?? 0.6),
          ]);
    let soil =
      o.anywhere || S0 || (o.ground != null && !o.where)
        ? () => true
        : o.where ||
          G.o.plantable ||
          (G.layers.length ? (x, z) => G.onNew(x, z) || Wd.plantable(x, z) : (x, z) => Wd.plantable(x, z));
    if (G.planned && !o.anywhere) {
      const bed = o.where || G.o.plantable || ((x, z) => Wd.plantable(x, z));
      if (S0) {
        if (o.where || o.beds || (o.beds !== false && new Set(S0.parts.map((q) => q.hrGroup).filter(Boolean)).size > 2))
          soil = bed;
        else if (o.beds !== false) soil = (x, z) => Wd.waterD(x, z) > 0.05;
      } else if (o.ground == null)
        soil = G.layers.some((L) => !L.S && L.bed)
          ? (x, z) => bed(x, z) || G.layers.some((L) => !L.S && L.bed && L.R.has(x, G.old(x, z), z))
          : bed;
    }
    const slope = o.slope || (o.maxSlope != null ? [0, o.maxSlope] : null),
      nrm = (x, z) => {
        const e = 0.15,
          sx = (gf(x + e, z) - gf(x - e, z)) / (2 * e),
          sz = (gf(x, z + e) - gf(x, z - e)) / (2 * e);
        return norm3([-sx, 1, -sz]);
      };
    const outside = !Wd.indoors(R.c[0], 1, R.c[1], 0);
    const seed = (r() * 1e4) | 0;
    let n = 0,
      tris = 0;
    const budget = o.budget ?? G.o.budget ?? 1.5e6;
    const opts = { ...o, pool, kind: null, height: o.size ?? o.height, on: null, align: null, wall: false };
    const tries = want * (o.count != null && (S0 || G.planned) ? 40 : 12);
    for (let i = 0; i < tries && n < want; i++) {
      let [x, z] = rnd(),
        what = pickKind(),
        edge = 0;
      if (centres.length && r() < cl.k) {
        const c = centres[(r() * centres.length) | 0],
          a = r() * 6.283,
          d = Math.sqrt(-2 * Math.log(1 - r() * 0.95)) * c[3] * 0.6;
        x = c[0] + Math.cos(a) * d;
        z = c[1] + Math.sin(a) * d;
        edge = d / c[3];
        if (cl.mixed !== true) what = c[2];
      }
      if (!inside(x, z) || avoid.some((A) => A.has(x, 0.5, z))) continue;
      if (o.noise && noise(x / (o.noise[1] || 2), z / (o.noise[1] || 2), seed) < o.noise[0]) continue;
      if (o.mask && r() > o.mask(x, z)) continue;
      if (o.fade && r() > ss(0, -o.fade, S0 && R === S0.region ? -S0.inset(x, z, o.fade) : R.d(x, 0, z))) continue;
      const lily = kindName(what) === 'lily';
      if (lily ? !(o.anywhere || o.ground != null || S0 || Wd.inWater(x, z)) : !soil(x, z)) continue;
      const y = lily && o.ground == null && !S0 ? Wd.waterY(x, z) : gf(x, z) + (o.dy || 0),
        at = [x, y, z];
      if (!Number.isFinite(y)) continue;
      if (o.clear != null && G.garden?.clearD && G.garden.clearD(x, y + 0.6, z) < (o.clear === true ? 0 : o.clear))
        continue;
      if (o.sun != null && G.garden?.sunD && G.garden.sunD(x, y + (h0(o) ?? 2), z) < (o.sun === true ? 0 : o.sun))
        continue;
      let face = null;
      if (slope || o.align) {
        const n = nrm(x, z);
        if (slope) {
          const sl = Math.acos(clamp(n[1], -1, 1));
          if (sl < slope[0] || sl > slope[1]) continue;
        }
        if (o.align) face = n;
      }
      const S = await source(G, what, opts, r, at);
      if (!S) {
        if (mixL.length === 1 || pool) break;
        continue;
      }
      let s = range(o.scale ?? [0.8, 1.2], r);
      if (cl && cl.taper !== false) s *= mix(1.1, 0.8, clamp(edge));
      if (o.scaleBy) s *= o.scaleBy(x, z);
      const rad = S.s.radius * s * S.k;
      let hit = false;
      occ.each(x, z, Math.max(2, rad + 1), (q) => {
        if (!hit && Math.hypot(q[0] - x, q[1] - z) < (q[2] + rad) * gap) hit = true;
      });
      if (hit) continue;
      if (o.indoors !== false && !Wd.indoors(x, y + Math.min(1, S.s.height * s * S.k * 0.5), z, 0.1)) {
        if (o.indoors === true) continue;
        const fresh = S0 || G.onNew(x, z) || (o.anywhere && outside);
        if (!fresh && !(o.ground != null && (o.anywhere || Wd.indoors(x, 1, z, 0)))) continue;
      }
      if (tris + S.s.tris > budget) {
        G.warn(`scatter stopped at ${n} of ${want}: triangle budget ${budget}`);
        break;
      }
      const p = put(
        G,
        S,
        at,
        face ? { ...opts, lean: o.lean ?? (o.align === true ? 0.5 : o.align) } : opts,
        r,
        s,
        face,
      );
      if (!p) continue;
      occ.add(x, z, [x, z, rad]);
      n++;
      tris += S.s.tris;
    }
    return n;
  },
  async cling(G, o) {
    const r = G.rand(o),
      R = reg(o) != null ? region(reg(o)) : null,
      avoid = list(o.avoid).map(region);
    let F;
    if (o.spots != null) {
      const sp = G.garden?.spots || {};
      let P0 = typeof o.spots === 'string' ? sp[o.spots] || [] : o.spots;
      if (P0[0]?.path)
        P0 = P0.flatMap((q) => q.path.map((a, i) => ({ x: a[0], y: q.h, z: a[1], n: q.n?.[i] || q.n, lo: q.lo })));
      o = { ...o, pockets: P0 };
    }
    let P = o.points || o.pockets || (o.on?.pockets && o.usePockets ? o.on.pockets : null);
    if (P && o.only) {
      const K = list(o.only);
      P = P.filter((q) => K.includes(q.kind));
    }
    if (P && R && !o.points)
      P = P.filter((q) => {
        const a = spot(q, o).p;
        return R.has(a[0], a[1], a[2]);
      });
    if (P && o.share != null) P = P.filter(() => r() < o.share);
    if (P && o.count != null && P.length > o.count && !o.points) {
      P = P.map((q) => [r(), q])
        .sort((a, b) => a[0] - b[0])
        .slice(0, o.count)
        .map((q) => q[1]);
    }
    if (P) {
      o = { ...o, points: P };
      F = { area: P.length, n: P.length, sample: (q, i) => spot(P[i % P.length], o) };
    } else if (o.wall) {
      const W = (Array.isArray(o.wall) && typeof o.wall[0] === 'object' ? o.wall : [o.wall]).map((w) =>
          wallFaces(w, o),
        ),
        A = W.reduce((s, w) => s + w.area, 0);
      F = {
        area: A,
        n: W.length,
        sample: (q) => {
          let u = q() * A;
          for (const w of W) if ((u -= w.area) <= 0) return w.sample(q);
          return W[0].sample(q);
        },
      };
    } else if (o.on != null)
      F = faces(G.parts, G.taken(o.on), {
        all: o.all,
        in: R,
        slope: o.slope,
        facing: o.facing,
        mat: o.mat,
        skip: o.skip,
        flip: o.flip,
      });
    else throw new Error('cling needs on, wall or points');
    if (!F.n) {
      G.warn('cling: no faces found');
      return 0;
    }
    let mixL = o.mix || o.plant || o.kind || o.kinds || 'wallfern';
    mixL =
      typeof mixL === 'string'
        ? [[mixL, 1]]
        : Array.isArray(mixL)
          ? mixL.map((m) => (Array.isArray(m) ? m : [m, 1]))
          : Object.entries(mixL);
    const tot = mixL.reduce((s, m) => s + m[1], 0),
      pickKind = () => {
        let u = r() * tot;
        for (const m of mixL) if ((u -= m[1]) <= 0) return m[0];
        return mixL[0][0];
      };
    const S0 = o.on != null && !o.points && o.exposed !== false ? G.surface(o.on, o) : null;
    const [y0, y1] = o.y || [-1e9, 1e9];
    const open = (p, N) => {
      const [x, y, z] = p;
      if (y < y0 || y > y1 || (R && !R.has(x, y, z)) || avoid.some((A) => A.has(x, y, z))) return null;
      if (S0 && !S0.empty) {
        const hz = Math.hypot(N[0], N[2]) || 1,
          ux = N[0] / hz,
          uz = N[2] / hz;
        let hf = S0.at(x + ux * 0.2, z + uz * 0.2),
          hb = S0.at(x - ux * 0.2, z - uz * 0.2);
        if (!o.facing && hf === hf && hf > y + 0.2 && !(hb > y + 0.1)) {
          N = [-N[0], -N[1], -N[2]];
          [hf, hb] = [hb, hf];
        }
        if (hf === hf && hf > y + 0.35 && Math.abs(N[1]) < 0.6) return null;
        const sg = N[0] * ux + N[2] * uz < 0 ? -1 : 1,
          h2 = S0.at(x + sg * ux * 0.45, z + sg * uz * 0.45);
        if (h2 === h2 && h2 > y + 0.6 && Math.abs(N[1]) < 0.6) return null;
        if (Math.abs(N[1]) < 0.85 && hf === hf && hb === hb) {
          const q = S0.normal(x, z, 0.2),
            qh = Math.hypot(q[0], q[2]);
          if (qh > 0.3 && (q[0] * N[0] + q[2] * N[2]) / (qh * hz) > 0.3)
            N = norm3([mix(N[0] / hz, q[0] / qh, 0.6) * hz, N[1], mix(N[2] / hz, q[2] / qh, 0.6) * hz]);
        }
      }
      if (!o.points && y < G.old(x + N[0] * 0.2, z + N[2] * 0.2) + (o.above ?? 0.05)) return null;
      if (o.clear != null && G.garden?.clearD && G.garden.clearD(x, y, z) < (o.clear === true ? 0 : o.clear))
        return null;
      if (o.indoors !== false && !o.anywhere && !Wd.indoors(x + N[0] * 0.3, y + 0.1, z + N[2] * 0.3, 0)) return null;
      return N;
    };
    let area = F.area;
    if (o.count == null && !o.points) {
      const q = rng(77);
      let k = 0;
      for (let i = 0; i < 300; i++) {
        const s = F.sample(q, i);
        if (open(s.p, s.n)) k++;
      }
      area *= Math.max(0.02, k / 300);
      if (S0 && !S0.empty)
        area = Math.min(
          area,
          Math.max(
            0.3,
            S0.steep(o.slope?.[0] ?? 0.8, G.old, (x, y, z) => y > y0 - 0.3 && y < y1 + 0.3 && (!R || R.has(x, y, z))),
          ),
        );
    }
    const want = Math.round(o.count ?? (o.points ? o.points.length : (o.density ?? 1.5) * area)),
      seed = (r() * 1e4) | 0;
    const cl =
        o.cluster == null ? (o.points ? 0 : 0.6) : typeof o.cluster === 'number' ? o.cluster : (o.cluster.k ?? 0.8),
      cs = o.cluster?.r ?? 0.9;
    const occ = new Grid(1),
      gap = o.spacing ?? 0.6,
      budget = o.budget ?? G.o.budget ?? 600000;
    const opts = {
      ...o,
      kind: null,
      on: null,
      wall: true,
      align: null,
      sink: o.sink ?? 0.03,
      height: o.size ?? o.height,
    };
    let n = 0,
      tris = 0;
    for (
      let i = 0;
      i < (o.points ? o.points.length : Math.min(want * 30 * Math.min(6, F.area / Math.max(area, 1e-6)), 20000)) &&
      n < want;
      i++
    ) {
      let { p, n: N, r: pr, level } = F.sample(r, i);
      const [x, y, z] = p;
      if (cl > 0) {
        const v =
          0.65 * noise((x + z * 0.7) / cs, y / (cs * 0.6) + (z / cs) * 0.5, seed) +
          0.35 * noise((x - z) / (cs * 0.35), y / (cs * 0.3), seed + 1);
        if (r() > mix(1, ss(0.42, 0.62, v), cl)) continue;
      }
      N = open(p, N);
      if (!N) continue;
      if (o.mask && r() > o.mask(x, y, z, N)) continue;
      const what = level && !(o.mix || o.plant || o.kind || o.kinds) ? 'fern' : pickKind();
      const S = await source(
        G,
        what,
        pr && opts.height == null ? { ...opts, height: clamp(pr * 1.5, 0.25, 0.9) } : opts,
        r,
        p,
      );
      if (!S) {
        if (mixL.length === 1) break;
        continue;
      }
      const s = range(o.scale ?? (o.points ? (pr ? [0.85, 1.15] : 1) : [0.7, 1.2]), r),
        rad = S.s.radius * s * S.k;
      let hit = false;
      if (!o.points)
        occ.each(x, z, 1.5, (q) => {
          if (!hit && Math.hypot(q[0] - x, q[1] - y, q[2] - z) < (q[3] + rad) * gap) hit = true;
        });
      if (hit) continue;
      if (tris + S.s.tris > budget) {
        G.warn(`cling stopped at ${n} of ${want}: triangle budget ${budget}`);
        break;
      }
      if (!(level ? put(G, S, p, { ...opts, wall: false, sink: o.sink ?? 0.02 }, r, s) : put(G, S, p, opts, r, s, N)))
        continue;
      occ.add(x, z, [x, y, z, rad]);
      n++;
      tris += S.s.tris;
    }
    return n;
  },
  async calm(G, o) {
    const r = G.rand(o),
      hues = o.hue === 'all' || o.only === 'all' ? null : list(o.hue ?? o.only ?? ['red', 'pink', 'orange']);
    const every = sel(G, {
      kind: 'flower',
      ...o,
      hue: null,
      height: null,
      radius: null,
      at: null,
      pots: undefined,
    }).filter((p) => !p.host && !p.s.stump && (!hues || hues.includes(hueOf(p.s.petal))));
    const all = every.filter((p) => o.pots === true || !p.s.pot);
    const L = all.filter((p) => G.free(p, o));
    const R = o.r ?? 1.6,
      D = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
    let C = [];
    if (o.at)
      C = (Array.isArray(o.at[0]) ? o.at : [o.at]).map((a) => {
        const [x, z] = xz(a);
        return [x, 0, z];
      });
    else {
      const want = typeof o.drifts === 'number' ? o.drifts : 3,
        E = (G._eyes ||= Wd.eyes(2));
      const seen = (c) => {
        let v = 0;
        for (const e of E) {
          const dx = c[0] - e.eye[0],
            dz = c[2] - e.eye[2],
            d = Math.hypot(dx, dz),
            fx = e.at[0] - e.eye[0],
            fz = e.at[2] - e.eye[2],
            fl = Math.hypot(fx, fz) || 1;
          if (d > 2 && d < 11 && (dx * fx + dz * fz) / (d * fl) > 0.75) v = Math.max(v, 1 - Math.abs(d - 5.5) / 8);
        }
        return v;
      };
      const cand = L.map((p) => {
        const nb = L.filter((q) => D(q.root, p.root) < R);
        return { c: p.root, s: Math.min(nb.length, 8) * (0.4 + seen(p.root)) * (0.85 + 0.3 * r()) };
      }).sort((a, b) => b.s - a.s);
      for (const q of cand) {
        if (C.length >= want) break;
        if (C.every((c) => D(c, q.c) > (o.apart ?? 4))) C.push(q.c);
      }
    }
    const per = o.per ?? 5,
      gap = o.gap ?? 0.55,
      kept = new Set(),
      drift = new Map();
    C.forEach((c, i) => {
      const cand = L.filter((p) => !kept.has(p) && D(p.root, c) < R * 1.3),
        tally = {};
      for (const p of cand) {
        const h = hueOf(p.s.petal);
        tally[h] = (tally[h] || 0) + 1;
      }
      const lead = Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0];
      const near = cand
        .map((p) => [D(p.root, c) / R + r() * 0.6 + (o.colors || hueOf(p.s.petal) === lead ? 0 : 0.8), p])
        .sort((a, b) => a[0] - b[0]);
      const mine = [];
      for (const [, p] of near) {
        if (mine.length >= per) break;
        if (mine.some((q) => D(q.root, p.root) < gap)) continue;
        mine.push(p);
        kept.add(p);
        drift.set(p, i);
      }
    });
    const W = list(o.with ?? ['fern', 'fern', 'maidenhair']),
      pal = o.colors || (o.color ? [o.color] : null),
      pale = o.pale ?? 0.5;
    let n = 0;
    const base = { kit: o.kit, fallback: o.fallback, events: o.events, tag: o.as, sink: 0.02, fit: [0.6, 1.4] };
    for (const p of L) {
      if (kept.has(p)) {
        const i = drift.get(p),
          c = pal ? pal[i % pal.length] : null;
        if (o.into) {
          const S = await source(G, list(o.into)[i % list(o.into).length], { ...base, height: p.height }, r, p.root);
          if (S) {
            G.remove(p, o);
            put(G, S, p.root, { ...base, tint: c || pale ? { color: c, pale } : null }, r, 1);
            n++;
            continue;
          }
        }
        if (c || pale) p.tint = { color: c || undefined, pale, mix: o.amount ?? 0.8 };
        if (o.shrink !== 1) {
          const s = (o.shrink ?? 0.9) * mix(0.85, 1.1, r());
          G.xform(p, about(p.root, p.root, (r() - 0.5) * 1.5, s), o);
        }
        (p.tags ||= []).push('drift');
        n++;
        continue;
      }
      if (o.keep && r() < o.keep) continue;
      const S =
        o.with === null || o.with === false
          ? null
          : await source(
              G,
              W[(r() * W.length) | 0],
              { ...base, height: clamp(p.height * mix(0.8, 1.15, r()), 0.3, 1.0) },
              r,
              p.root,
            );
      G.remove(p, o);
      n++;
      if (S) put(G, S, p.root, base, r, 1);
    }
    if (o.at && o.fill !== false)
      for (let i = 0; i < C.length; i++) {
        let have = 0;
        for (const v of drift.values()) if (v === i) have++;
        if (have >= Math.min(2, per)) continue;
        const c = pal ? pal[i % pal.length] : null,
          what = o.into ? list(o.into)[i % list(o.into).length] : 'flower',
          mine = [];
        const pool = o.into
          ? null
          : stockFor(G, 'flower').filter((e) => !e.s.pot && (!hues || hues.includes(hueOf(e.s.petal))));
        if (pool && !pool.length) continue;
        const lead = pool && pool[(r() * pool.length) | 0],
          kin = pool && pool.filter((e) => hueOf(e.s.petal) === hueOf(lead.s.petal));
        for (let t = 0; t < 60 && have + mine.length < per; t++) {
          const a = r() * 6.283,
            d = R * Math.sqrt(r()) * 0.8,
            x = C[i][0] + Math.cos(a) * d,
            z = C[i][2] + Math.sin(a) * d;
          if (
            !(o.anywhere || G.onNew(x, z) || Wd.plantable(x, z)) ||
            mine.some((q) => Math.hypot(q[0] - x, q[2] - z) < gap)
          )
            continue;
          const at = [x, G.ground(x, z), z],
            S = await source(G, what, { ...base, pool: kin, height: o.into ? 0.6 : undefined }, r, at);
          if (!S) break;
          if (
            put(
              G,
              S,
              at,
              { ...base, tag: 'drift', tint: c || pale ? { color: c || undefined, pale, mix: o.amount ?? 0.8 } : null },
              r,
              mix(0.8, 1.05, r()),
            )
          ) {
            mine.push(at);
            n++;
          }
        }
      }
    if (o.pots !== true && o.pots !== false && (pale || pal))
      for (const p of every)
        if (p.s.pot && G.free(p, o)) {
          p.tint = { color: pal ? pal[0] : undefined, pale: pale || 0.5, mix: o.amount ?? 0.8 };
          n++;
        }
    G.stats.drifts = C.map((c) => [+c[0].toFixed(2), +c[2].toFixed(2)]);
    return n;
  },
  sightline(G, o) {
    return openUp(G, o, volumes(o, false));
  },
  sun(G, o) {
    return openUp(G, o, volumes(o, true));
  },
  thin(G, o) {
    const r = G.rand(o),
      keep = o.keep ?? 1 - (o.drop ?? 0.5),
      L = sel(G, { kind: named(o) ? null : 'flower', ...o }).filter((p) => !p.host);
    const order = L.map((p) => [
      o.drifts ? noise(p.root[0] / o.drifts, p.root[2] / o.drifts, (o.seed ?? 1) + 17) + r() * 0.15 : r(),
      p,
    ]).sort((a, b) => b[0] - a[0]);
    const k = Math.round(L.length * keep);
    let n = 0;
    for (let i = k; i < order.length; i++) n += G.remove(order[i][1], o);
    return n;
  },
  async swap(G, o) {
    const r = G.rand(o),
      L = sel(G, { kind: named(o) ? null : 'flower', ...o, height: o.only }).filter((p) => !p.host && !p.s.stump);
    let n = 0;
    const W = list(o.with ?? o.to ?? 'fern'),
      base = { ...o, height: undefined, tag: o.as };
    for (const p of L) {
      if (o.share != null && r() >= o.share) continue;
      if (!G.free(p, o)) continue;
      const what = W[(r() * W.length) | 0],
        S = await source(
          G,
          what,
          {
            ...base,
            height: o.height ?? (o.fit === false ? undefined : p.height),
            fit: Array.isArray(o.fit) ? o.fit : [0.6, 1.5],
          },
          r,
          p.root,
        );
      if (!S) continue;
      G.remove(p, o);
      if (put(G, S, p.root, { ...base, sink: 0 }, r, range(o.scale, r, 1))) n++;
    }
    return n;
  },
  tint(G, o) {
    let n = 0;
    const T = {
      color: o.color,
      sat: o.sat,
      gain: o.gain,
      mix: o.amount,
      petals: o.petals,
      keepLum: o.keepLum,
      pale: o.pale,
    };
    for (const p of sel(G, { kind: 'flower', ...o }))
      if (G.free(p, o)) {
        p.tint = T;
        n++;
      }
    return n;
  },
  async run(G, o) {
    return (await o.fn(G)) || 0;
  },
};
OPS.remove = OPS.clear;
OPS.settle = (G, o) =>
  OPS.lift(G, {
    mode: 'snap',
    ...(o.ground == null && o.by == null && o.to == null && o.on == null
      ? { by: 0, skin: false, remember: false }
      : {}),
    ...o,
  });
OPS.raise = OPS.lift;
OPS.rotate = OPS.scale = OPS.transform = OPS.move;
OPS.fill = OPS.scatter;
OPS.view = OPS.sightline;
OPS.corridor = OPS.sun;
OPS.replace = OPS.swap;
OPS.wall = OPS.crevice = OPS.cling;
OPS.calmFlowers = OPS.flowers = OPS.calm;

function settle(G, p, T) {
  const q = ap(T, ...p.root),
    off = p.root[1] - G.ground(p.root[0], p.root[2]);
  const U = T.slice();
  U[7] += G.ground(q[0], q[2]) + off - q[1];
  return U;
}

export async function apply(G, ops) {
  if (G.planned != null && Wd.planOn() !== G.planned) Wd.usePlan(G.planned);
  for (const o of [].concat(ops || [])) {
    if (!o || o.off) continue;
    if (Array.isArray(o)) {
      await apply(G, o);
      continue;
    }
    if (o.ops) {
      const { ops: inner, ...d } = o;
      await apply(
        G,
        inner.map((q) => ({ ...d, ...q })),
      );
      continue;
    }
    const f = OPS[o.op];
    if (!f) {
      G.warn(`unknown op '${o.op}'`);
      continue;
    }
    const t = performance.now();
    try {
      const n = await f(
        G,
        o.on == null && (isGeo(o.ground) || typeof o.ground === 'string')
          ? { ...o, on: o.ground, ground: undefined, in: o.in === 'all' ? undefined : o.in }
          : o,
      );
      G.stats.ops.push([o.name || o.op, n, Math.round(performance.now() - t)]);
    } catch (e) {
      if (G.o.strict) throw e;
      G.warn(`${o.name || o.op}: ${e.message || e}`);
    }
  }
  return G;
}
