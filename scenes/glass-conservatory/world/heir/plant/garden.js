import { find, noteLedger } from './find.js';
import { surface } from './surface.js';
import { region, heightFn } from './region.js';
import * as Wd from './world.js';
import {
  kindName,
  ID,
  KINDS,
  CH,
  mul,
  ap,
  ad,
  about,
  scaleOf,
  isShift,
  clamp,
  mix,
  rng,
  hashStr,
  fract,
  extract,
  concat,
  bakeXf,
  Grid,
  runs,
} from './util.js';

export const GROUPS = {
  all: KINDS,
  canopy: ['tree', 'palm', 'treefern'],
  under: ['fern', 'maidenhair', 'broadleaf', 'shrub', 'flower'],
  low: ['fern', 'maidenhair', 'broadleaf', 'flower', 'cover'],
  ferns: ['fern', 'maidenhair'],
  ground: ['fern', 'maidenhair', 'treefern', 'palm', 'broadleaf', 'shrub', 'flower', 'cover', 'tree'],
};
export { kindName };
const GROUND_GROUPS = new Set([
  'ground',
  'bed',
  'coping',
  'tops',
  'walls',
  'banks',
  'cascade',
  'stairs',
  'foot',
  'ravine',
  'weirs',
]);
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

export function matcher(f) {
  if (f == null || f === '*' || f === 'all') return () => true;
  if (typeof f === 'function') return f;
  const K = new Set(),
    S = new Set();
  for (const k of list(f)) {
    if (k === 'ferns') {
      GROUPS.ferns.forEach((q) => K.add(q));
      continue;
    }
    if (GROUPS[k]) {
      GROUPS[k].forEach((q) => K.add(q));
      continue;
    }
    const n =
      k === 'wallfern'
        ? 'rockfern'
        : ['aroid', 'tallpalm', 'talltreefern', 'bigfern', 'fanpalm', 'bamboo'].includes(k)
          ? k
          : kindName(k);
    if (KINDS.includes(n)) K.add(n);
    else S.add(n);
  }
  const tall = S.has('tallpalm') || S.has('talltreefern') || S.has('bigfern');
  return (p) =>
    K.has(p.kind) ||
    (tall &&
      ((S.has('tallpalm') && p.kind === 'palm' && p.height >= 3.8) ||
        (S.has('talltreefern') && p.kind === 'treefern' && p.height >= 3.8) ||
        (S.has('bigfern') && p.kind === 'fern' && p.height >= 0.95))) ||
    S.has(p.species) ||
    S.has(p.taxon) ||
    S.has(p.src) ||
    (p.s?.x && S.has(p.s.x)) ||
    (p.tags && p.tags.some((t) => S.has(t))) ||
    (S.has('aroid') && /alocasia|colocasia|monstera|philodendron|aroid/.test(p.species));
}

export class Garden {
  constructor(parts, o = {}) {
    this.parts = parts;
    this.o = o;
    this.engine = o.engine || null;
    this.recs = o.recs || this.engine?.canopyRecs || [];
    this.planned = Wd.usePlan(Wd.planFor(this.engine, o) && (o.plan ?? o.late !== false));
    this.garden = o.ctx?.garden || this.engine?.hrGarden || null;
    this.old = o.oldGround || Wd.oldGround;
    const t0 = performance.now();
    this.F = find(parts, this.recs, {
      ground: this.old,
      coverRec: o.coverRec || this.engine?.coverEdge?.rec,
      potted: Wd.potted,
      known: o.known,
      litter: o.litter,
      adopt: o.adopt,
      moved: this.planned ? Wd.v15Ground : null,
    });
    this.events = Wd.events(o.eventRadius ?? 1.5);
    this.allowEvents = !!o.events;
    this.layers = [];
    this.skinOps = [];
    this.keepOut = [];
    this.stats = {
      plants: this.F.plants.length,
      findMs: Math.round(performance.now() - t0),
      removed: 0,
      moved: 0,
      added: 0,
      spared: 0,
      ops: [],
      warn: [],
    };
    this.seed = o.seed ?? 1;
    this.nOp = 0;
    this.plants = this.F.plants.map((src) => this.wrap(src, null));
    for (const p of this.plants) {
      if (p.s.host) p.host = this.plants[p.s.host.id];
      p.guests = p.s.guests.map((g) => this.plants[g.id]);
    }
    for (const p of this.plants) p.event = this.eventOf(p);
    for (const p of this.plants) if (p.host?.event && !p.event) p.event = p.host.event;
    this.orig = this.plants.slice();
    this.late = o.late ?? true;
    this.pass = (this.engine?.hrPlantPass || 0) + 1;
    for (const s of this.F.plants) if (s.led?.pass >= this.pass) this.pass = s.led.pass + 1;
    if (this.engine) this.engine.hrPlantPass = this.pass;
    for (const p of this.plants) {
      const e = p.s.led;
      if (!e) continue;
      p.id = e.id;
      p.tags = e.tags ? e.tags.slice() : null;
      p.wall = !!e.wall;
      p.added = !!e.added;
      if (e.event) p.event = e.event;
      if (e.tint) p.tinted = e.tint;
    }
    this.stock = null;
    this.kits = null;
    this.surfaces = new Map();
  }
  wrap(s, M, copy = false) {
    const p = {
      id: s.name || (s.id != null ? `${s.kind}-${s.id}` : 'kit'),
      s,
      kind: s.kind,
      species: s.species,
      taxon: s.taxon,
      src: s.src,
      M: M || ID(),
      dead: false,
      copy,
      moved: false,
      guests: [],
      host: null,
      tags: null,
      event: null,
      tint: null,
    };
    this.place0(p);
    return p;
  }
  place0(p) {
    const s = p.s;
    p.root = ap(p.M, ...s.root);
    p.scale = scaleOf(p.M);
    p.height = s.height * p.scale;
    p.radius = s.radius * p.scale;
    p.tris = s.tris;
  }
  warn(m) {
    if (this.stats.warn.length < 30) this.stats.warn.push(m);
    if (this.o.strict) throw new Error('plant: ' + m);
    console.warn('plant: ' + m);
  }
  eventOf(p) {
    if (p.s.event) return p.s.event;
    for (const E of this.events) {
      const d = Math.hypot(p.root[0] - E.c[0], p.root[2] - E.c[2]);
      if (d < E.r) return E.id;
      if (p.s.comp && d < E.r + 1.5) return E.id;
      if (this.o.eventSight !== false && d < 6 && !p.s.patch && !p.s.litter && this.share(p, E.sight, 0.25) >= 0.25)
        return E.id;
    }
    return null;
  }
  intrudes(p, o = {}) {
    if (this.allowEvents || o.events) return false;
    for (const E of this.events) {
      const d = Math.hypot(p.root[0] - E.c[0], p.root[2] - E.c[2]);
      if (d < E.r) return true;
      if (d - p.radius > 14) continue;
      if (d < 6 + p.radius && this.share(p, E.sight, 0.02) > 0.02) return true;
      if (p.height > 1.2 && this.o.eventSun !== false && this.share(p, E.sun, 0.1) > 0.1) return true;
    }
    return false;
  }
  free(p, o) {
    if (!p.event || this.allowEvents || o?.events) return true;
    this.stats.spared++;
    return false;
  }
  ground(x, z) {
    let h = this.old(x, z);
    for (const L of this.layers)
      if (L.R.has(x, h, z) || (!L.R.flat && L.R.has(x, (L.R.box[1] + L.R.box[4]) / 2, z))) h = L.f(x, z, h);
    return h;
  }
  onNew(x, z) {
    if (!this.layers.length) return false;
    const h = this.old(x, z);
    return this.layers.some(
      (L) =>
        (L.bed || L.fresh) &&
        (L.R.has(x, h, z) || (!L.R.flat && L.R.has(x, (L.R.box[1] + L.R.box[4]) / 2, z))) &&
        (L.bed || Math.abs(L.f(x, z, h) - h) > 0.05),
    );
  }
  setGround(R, G, o = {}) {
    if (
      G &&
      typeof G === 'object' &&
      (G.geometry || Array.isArray(G.parts) || (Array.isArray(G) && G.some((q) => q && q.geometry)))
    ) {
      G = this.surface(G, o);
      if (G.empty) return;
      if (R == null || R === 'all') R = G.region;
      o = { bed: true, ...o };
    }
    const f = heightFn(G),
      rel = !!o.relative,
      S = G && G.__surface ? G : null,
      all = R == null || R === 'all' || R.all;
    const g = S
      ? (x, z, h) => {
          const v = S.at(x, z);
          return v === v ? (o.over ? Math.max(v, h) : v) : h;
        }
      : rel
        ? (x, z, h) => h + f(x, z)
        : (x, z, h) => {
            const v = f(x, z);
            return Number.isFinite(v) ? v : h;
          };
    this.layers.push({ R: region(R), f: g, rel, S, bed: o.bed ?? !all, fresh: o.bed !== false });
  }
  surface(on, o = {}) {
    if (on && on.__surface) return on;
    on = this.taken(on);
    const q = {
      cell: o.cell,
      below: o.below,
      above: o.above,
      mat: o.mat,
      skip: o.skip,
      offset: o.offset,
      step: o.step,
      all: o.all,
    };
    const key =
      typeof on === 'string' || (Array.isArray(on) && on.every((s) => typeof s === 'string'))
        ? JSON.stringify([on, q])
        : null;
    let S = key && this.surfaces.get(key);
    if (S) return S;
    const t = performance.now();
    S = surface(this.parts, on, { ...q, fallback: (x, z) => this.ground(x, z) });
    this.stats.surfaceMs = Math.round((this.stats.surfaceMs || 0) + performance.now() - t);
    if (S.empty) this.warn(`no geometry matches '${typeof on === 'string' ? on : 'on'}'`);
    if (key) this.surfaces.set(key, S);
    return S;
  }
  taken(on) {
    if (
      !this.planned ||
      !Array.isArray(this.engine?.heir) ||
      !(typeof on === 'string' || (Array.isArray(on) && on.every((s) => typeof s === 'string')))
    )
      return on;
    const L = typeof on === 'string' ? on.split(',').map((s) => s.trim()) : on,
      add = [];
    for (const [n, s] of this.engine.heir) {
      if (!s?.replaces || n === 'water' || n === 'outside' || n === 'plant') continue;
      let R;
      try {
        R = (typeof s.replaces === 'function' ? s.replaces(this.engine) : s.replaces) || [];
      } catch {
        continue;
      }
      if (
        R.some(
          (g) =>
            GROUND_GROUPS.has(g) &&
            L.some((q) => {
              q = q.toLowerCase();
              const full = `terrace-${g}-`;
              return (
                q === g ||
                (q.startsWith('t') &&
                  (q.includes('*')
                    ? new RegExp(
                        '^' +
                          q
                            .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
                            .split('*')
                            .join('.*') +
                          '$',
                      ).test(full + 'x')
                    : full.startsWith(q)))
              );
            }),
        )
      )
        add.push('hr' + n);
    }
    return add.length ? [...L, ...add] : on;
  }
  normalAt(x, z, r = 0.15) {
    const sx = (this.ground(x + r, z) - this.ground(x - r, z)) / (2 * r),
      sz = (this.ground(x, z + r) - this.ground(x, z - r)) / (2 * r),
      l = Math.hypot(sx, 1, sz);
    return [-sx / l, 1 / l, -sz / l];
  }
  pts(p) {
    const A = p.s.pts;
    if (!p.moved && !p.copy) return A;
    if (p._m === p.M) return p._p;
    const B = new Float32Array(A.length),
      m = p.M;
    for (let i = 0; i < A.length; i += 3) {
      const x = A[i],
        y = A[i + 1],
        z = A[i + 2];
      B[i] = m[0] * x + m[1] * y + m[2] * z + m[3];
      B[i + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
      B[i + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
    }
    p._m = p.M;
    return (p._p = B);
  }
  share(p, Rs, stop = 2) {
    const reach = p.radius * 1.8 + 0.3,
      [x, y, z] = p.root,
      y0 = p.kind === 'hanging' ? y - p.height - 0.3 : y - 0.6,
      y1 = y + p.height + 0.4;
    const L = Rs.filter((R) => {
      const b = R.box;
      return b[0] < x + reach && b[3] > x - reach && b[2] < z + reach && b[5] > z - reach && b[1] < y1 && b[4] > y0;
    });
    if (!L.length) return 0;
    const A = this.pts(p),
      n = A.length / 3;
    let k = 0;
    for (let i = 0; i < A.length; i += 3)
      for (let j = 0; j < L.length; j++)
        if (L[j].d(A[i], A[i + 1], A[i + 2]) <= 0) {
          if (++k / n > stop) return k / n;
          break;
        }
    return k / n;
  }
  select(o = {}, pool = this.plants) {
    if (Array.isArray(o)) return o.map((q) => (typeof q === 'string' ? this.get(q) : q)).filter((q) => q && !q.dead);
    let RR = o.in ?? o.region ?? o.area;
    if (RR == null && o.on != null) {
      const S = this.surface(o.on, o);
      if (S.empty) return [];
      RR = S.region;
    }
    const R = RR != null ? region(RR) : null,
      yes = matcher(o.kind ?? o.kinds ?? o.species),
      no = o.except ? matcher(o.except) : null;
    const ids = o.id != null ? new Set(list(o.id)) : null,
      near = o.near || (['move', 'copy', 'rotate', 'scale', 'transform'].includes(o.op) ? o.at || o.from : null);
    const N =
      near && Array.isArray(near) && typeof near[0] === 'number'
        ? near.length === 3
          ? [near[0], near[2]]
          : near
        : null;
    const hit = o.hit === true ? 0 : o.hit === 'any' ? 0 : typeof o.hit === 'number' ? o.hit : null;
    const wantLitter =
      o.litter ??
      ((o.kind == null && o.kinds == null && o.species == null) ||
        []
          .concat(o.kind ?? o.kinds ?? o.species)
          .some((k) => k === 'cover' || k === 'litter' || k === 'all' || k === '*'));
    let out = [];
    for (const p of pool) {
      if (p.dead && !o.dead) continue;
      if (ids) {
        if (ids.has(p.id)) out.push(p);
        continue;
      }
      if (!yes(p) || (no && no(p))) continue;
      if (p.s.litter && !wantLitter) continue;
      if (o.src && !list(o.src).includes(p.src)) continue;
      if (o.tag && !(p.tags && p.tags.includes(o.tag))) continue;
      if (o.copies === false && (p.copy || p.added)) continue;
      if (o.copies === 'only' && !p.copy && !p.added) continue;
      if (o.pots === false && p.s.pot) continue;
      if (o.pots === 'only' && !p.s.pot) continue;
      if (o.height && (p.height < o.height[0] || p.height > o.height[1])) continue;
      if (o.radius && (p.radius < o.radius[0] || p.radius > o.radius[1])) continue;
      if (o.where && !o.where(p)) continue;
      if (o.hue && !list(o.hue).includes(hueOf(p.s.petal))) continue;
      if (R && !R.has(p.root[0], p.root[1], p.root[2]) && !(hit != null && this.share(p, [R], hit) > hit)) continue;
      if (N) {
        const d = Math.hypot(p.root[0] - N[0], p.root[2] - N[1]);
        if (d > (o.r ?? (o.group ? 1 : 1.5))) continue;
        p._d = d;
      }
      out.push(p);
    }
    if (N && !ids) {
      out.sort((a, b) => a._d - b._d);
      if ((!o.group && o.r == null) || o.one) {
        const main = out.filter((p) => !p.s.patch && !p.s.litter && !p.s.stump && !p.host);
        const pick = main.length ? main : out;
        out = pick.length ? [o.tallest ? pick.reduce((a, b) => (b.height > a.height ? b : a)) : pick[0]] : [];
      }
    }
    if (o.tallest && out.length > 1 && o.one) out = [out.reduce((a, b) => (b.height > a.height ? b : a))];
    if (o.max != null && out.length > o.max) out = out.slice(0, o.max);
    return out;
  }
  get(id) {
    return this.plants.find((p) => p.id === id) || null;
  }
  remove(p, o) {
    if (p.dead || !this.free(p, o)) return 0;
    p.dead = true;
    this.stats.removed++;
    let n = 1;
    for (const g of p.guests)
      if (!g.dead) {
        g.dead = true;
        this.stats.removed++;
        n++;
      }
    return n;
  }
  xform(p, T, o) {
    if (p.dead || !this.free(p, o)) return 0;
    this.apply(p, T);
    let n = 1;
    for (const g of p.guests)
      if (!g.dead) {
        this.apply(g, T);
        n++;
      }
    return n;
  }
  apply(p, T) {
    p.M = mul(T, p.M);
    if (!p.moved && !p.copy) this.stats.moved++;
    p.moved = true;
    this.place0(p);
  }
  clone(src, T, o = {}) {
    const s = src.s || src,
      M = src.s ? mul(T, src.M) : T,
      p = this.wrap(s, M, true);
    p.id = `${s.kind}+${this.pass > 1 ? this.pass + '.' : ''}${this.plants.length}`;
    p.ph = fract(hashStr(p.id + this.seed) / 4294967296);
    p.tags = o.tag ? list(o.tag) : null;
    p.tint = o.tint || src.tint || null;
    p.vary = o.vary;
    p.wall = !!(o.wall || src.wall);
    if (
      !o.force &&
      (this.intrudes(p, o) || (this.keepOut.length && !o.ignoreKeepOut && this.share(p, this.keepOut, 0.03) > 0.03))
    ) {
      this.stats.spared++;
      return null;
    }
    this.plants.push(p);
    this.stats.added++;
    if (o.guests !== false)
      for (const g of src.guests || [])
        if (!g.dead) {
          const q = this.wrap(g.s, mul(T, g.M), true);
          q.id = `${g.kind}+${this.pass > 1 ? this.pass + '.' : ''}${this.plants.length}`;
          q.ph = p.ph;
          q.host = p;
          q.tags = p.tags;
          p.guests.push(q);
          this.plants.push(q);
        }
    return p;
  }
  rand(o) {
    return rng((o.seed ?? this.seed) * 7919 + this.nOp++ * 104729);
  }
  commit() {
    const t0 = performance.now(),
      F = this.F,
      out = this.parts.slice();
    const st = F.groups.map((G) => {
      const p = this.orig[G.plant.id];
      return p.dead ? 0 : p.moved || p.tint ? p : 1;
    });
    const keepL = this.o.ledger ?? this.late,
      LED = new Map();
    const led = (p) => {
      let e = LED.get(p);
      if (e) return e;
      const s = p.s,
        info = {
          kind: s.kind,
          species: s.species,
          taxon: s.taxon,
          src: p.copy ? (s.grown ? 'grown' : s.kit ? s.src : s.src) : s.src,
          root: p.root.slice(),
        };
      for (const k of [
        'pot',
        'hosted',
        'comp',
        'known',
        'stamped',
        'slot',
        'small',
        'litter',
        'patch',
        'regrown',
        'rough',
        'wall',
        'grown',
        'bare',
        'x',
        'whole',
      ])
        if (s[k]) info[k] = s[k];
      info.stump = !!s.stump;
      if (s.event) info.event = s.event;
      if (p.tint && s.petal) info.petal = p.tint.color || s.petal;
      e = {
        key: this.pass + ':' + LED.size,
        pass: this.pass,
        id: p.id,
        info,
        tags: p.tags,
        wall: p.wall,
        added: p.copy || p.added,
        event: p.event,
        tint: p.tint || p.tinted,
        host: null,
      };
      LED.set(p, e);
      if (p.host && !p.host.dead) e.host = led(p.host).key;
      return e;
    };
    const ledG = (g) => (g < 0 ? null : led(this.orig[F.groups[g].plant.id]));
    for (const S of F.meshes) {
      const g = S.p.geometry,
        R = S.R,
        own = S.own;
      let mv = false,
        cut = false,
        rot = false,
        tint = false;
      let LG = null;
      if (keepL) {
        LG = { n: g.position.length / 3, list: [] };
        let cur = -2;
        for (let r = 0; r < R.n; r++) {
          const q = own[R.V0[r]],
            id = q < 0 || st[q] === 0 ? -1 : F.groups[q].plant.id;
          if (id === cur) {
            LG.list[LG.list.length - 1][1] = R.V1[r] + 1;
            continue;
          }
          cur = id;
          LG.list.push([R.V0[r], R.V1[r] + 1, id < 0 ? null : ledG(q)]);
        }
      }
      for (let r = 0; r < R.n; r++) {
        const q = st[own[R.V0[r]]];
        if (q === 0) cut = true;
        else if (q !== 1 && q) {
          if (q.moved) {
            mv = true;
            if (!isShift(q.M)) rot = true;
          }
          if (q.tint) tint = true;
        }
      }
      if (!mv && !cut && !tint) {
        if (LG) {
          if (S.p.hrLedger) out[S.pi] = { ...S.p, hrLedger: LG };
          else noteLedger(S.p, LG);
        }
        continue;
      }
      const G = { ...g };
      if (mv) {
        const P = (G.position = g.position.slice()),
          N = rot && g.normal ? (G.normal = g.normal.slice()) : null;
        for (let r = 0; r < R.n; r++) {
          const q = st[own[R.V0[r]]];
          if (!q || q === 1 || !q.moved) continue;
          const m = q.M,
            k = 1 / (q.scale || 1);
          for (let v = R.V0[r] * 3, e = R.V1[r] * 3; v <= e; v += 3) {
            const x = P[v],
              y = P[v + 1],
              z = P[v + 2];
            P[v] = m[0] * x + m[1] * y + m[2] * z + m[3];
            P[v + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
            P[v + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
            if (N) {
              const a = N[v],
                b = N[v + 1],
                c = N[v + 2];
              N[v] = (m[0] * a + m[1] * b + m[2] * c) * k;
              N[v + 1] = (m[4] * a + m[5] * b + m[6] * c) * k;
              N[v + 2] = (m[8] * a + m[9] * b + m[10] * c) * k;
            }
          }
        }
      }
      if (tint && g.color) {
        const C = (G.color = g.color.slice());
        for (let r = 0; r < R.n; r++) {
          const q = st[own[R.V0[r]]];
          if (q && q !== 1 && q.tint) tintRange(C, g.extra, R.V0[r], R.V1[r], q.tint, S);
        }
      }
      if (cut) {
        const I = g.index,
          J = new Uint32Array(I.length);
        let n = 0;
        for (let r = 0; r < R.n; r++) {
          if (st[own[R.V0[r]]] === 0) continue;
          const a = R.T0[r],
            b = R.T0[r + 1];
          J.set(I.subarray(a, b), n);
          n += b - a;
        }
        G.index = n ? J.slice(0, n) : new Uint32Array(3);
      }
      const q = { ...S.p, geometry: G };
      if (q.bkSpans) delete q.bkSpans;
      if (LG) q.hrLedger = LG;
      out[S.pi] = q;
    }
    const addI = new Map(),
      addS = new Map(),
      protos = new Map(),
      fresh = [],
      addL = new Map();
    let added = 0;
    for (const p of this.plants) {
      if (!p.copy || p.dead) continue;
      const s = p.s;
      added += s.tris;
      for (const G of s.groups || []) {
        for (let i = 0; i < G.inst.length; i += 2) {
          const S = G.inst[i],
            o = G.inst[i + 1] * 16,
            A = S.p.instances;
          let L = addI.get(S);
          if (!L) {
            addI.set(S, (L = []));
            addL.set(S, []);
          }
          if (keepL) addL.get(S).push(led(p));
          L.push(
            ...mul(p.M, A, o),
            S.fam === 'litter' ? A[o + 12] : fract(A[o + 12] + p.ph),
            S.fam === 'litter' ? A[o + 13] : fract(A[o + 13] + p.ph * 0.618),
            A[o + 14],
            A[o + 15],
          );
        }
        for (let i = 0; i < G.sprays.length; i += 2) {
          const S = G.sprays[i];
          let L = addS.get(S);
          if (!L) addS.set(S, (L = []));
          L.push(G.sprays[i + 1], p);
        }
      }
      for (const S of s.extraSprays || []) {
        let L = addS.get(S);
        if (!L) addS.set(S, (L = []));
        for (let k = 0; k < S.rec.sprays.length / 16; k++) L.push(k, p);
      }
      const key = p.tint ? s.id + ':' + (s.name || '') + JSON.stringify(p.tint) : s;
      let E = protos.get(key);
      if (!E) protos.set(key, (E = { s, tint: p.tint, list: [] }));
      E.list.push(p);
    }
    for (const S of F.insts) {
      const A = S.p.instances,
        add = addI.get(S);
      let ch = !!add;
      if (!ch)
        for (let i = 0; i < S.own.length; i++)
          if (S.own[i] >= 0 && st[S.own[i]] !== 1) {
            ch = true;
            break;
          }
      if (!ch) {
        if (keepL) {
          const L = { n: S.own.length, list: Array.from(S.own, ledG) };
          if (S.p.hrLedger) out[S.pi] = { ...S.p, hrLedger: L };
          else noteLedger(S.p, L);
        }
        continue;
      }
      const B = new Float32Array(A.length + (add ? add.length : 0)),
        LL = [];
      let n = 0;
      for (let i = 0; i < S.own.length; i++) {
        const q = S.own[i] < 0 ? 1 : st[S.own[i]],
          o = i * 16;
        if (q === 0) continue;
        if (keepL) LL.push(ledG(S.own[i]));
        B.set(A.subarray(o, o + 16), n);
        if (q !== 1 && q.moved) B.set(mul(q.M, A, o), n);
        n += 16;
      }
      if (add) {
        B.set(add, n);
        n += add.length;
        if (keepL) for (const e of addL.get(S)) LL.push(e);
      }
      out[S.pi] = n
        ? { ...S.p, instances: B.slice(0, n) }
        : S.p.anchors
          ? { ...S.p, geometry: { ...S.p.geometry, index: new Uint32Array(3) }, perf: undefined, hrLedger: undefined }
          : null;
      if (n && keepL) out[S.pi].hrLedger = { n: n / 16, list: LL };
    }
    let np = 0;
    const merged = new Map();
    for (const E of protos.values()) {
      const P = this.proto(E.s);
      if (!P.length) continue;
      for (const pr of P) {
        let g = pr.geometry;
        if (E.tint && g.color) {
          g = { ...g, color: g.color.slice() };
          tintRange(g.color, g.extra, 0, g.position.length / 3 - 1, E.tint, pr);
        }
        const base = {
          ...pr.part,
          name: `hrplant-${E.s.kind}-${this.pass > 1 ? 'p' + this.pass + '-' : ''}${np++}`,
          geometry: g,
        };
        if (pr.placed || this.o.merge || (E.list.length === 1 && this.o.merge !== false)) {
          const k = [
            base.mat,
            base.gen,
            base.occlCoded,
            base.castShadow,
            base.lod,
            base.noLod,
            base.doubleSided,
            base.keep,
            base.bkTag,
            base.hrFol,
            base.botTag,
            base.atNew,
            base.material ? matId(base.material) : '',
            Object.keys(g).sort().join(),
          ].join('|');
          let M = merged.get(k);
          if (!M) merged.set(k, (M = { base, list: [], L: [], nv: 0 }));
          for (const p of E.list) {
            let c = { ...g, position: g.position.slice(), normal: g.normal.slice() };
            bakeXf(c, mul(p.M, pr.back));
            if (g.wind) {
              c.wind = g.wind.slice();
              const d = p.ph;
              for (let i = 1; i < c.wind.length; i += 4)
                if (c.wind[i] > 0 || (pr.fam === 'kit' && (c.wind[i - 1] > 0 || c.wind[i + 1] > 0)))
                  c.wind[i] = 0.01 + 0.98 * fract(c.wind[i] + d);
            }
            if (pr.fam === 'kit' && base.mat === 'leaf' && g.extra && p.vary !== false) {
              const X = (c.extra = g.extra.slice()),
                sh = (p.ph * 977) | 0;
              for (let i = 2; i < X.length; i += 4) {
                const z = X[i];
                if (z >= 32) {
                  const t = Math.floor(z + 1e-4);
                  X[i] = (t & ~31) + (((t & 31) + sh) & 31) + Math.min(0.998, fract(z - t + p.ph * 0.618));
                }
              }
            }
            if (pr.placed) {
              for (const ch in c)
                if (c[ch] === g[ch] && ch !== 'index' && ArrayBuffer.isView(c[ch])) c[ch] = c[ch].slice();
              try {
                const q = { ...base, geometry: c },
                  r =
                    pr.placed(q, {
                      at: p.root.slice(),
                      yaw: Math.atan2(-p.M[8], p.M[0]),
                      scale: p.scale,
                      matrix: p.M.slice(),
                    }) || q;
                if (r.mat !== base.mat || r.material !== base.material || r.instances) {
                  const q = { ...r, name: `${base.name}-${p.id}` };
                  if (keepL && q.geometry?.position) {
                    const nv = q.geometry.position.length / 3;
                    q.hrLedger = q.instances
                      ? { n: q.instances.length / 16, list: new Array(q.instances.length / 16).fill(led(p)) }
                      : { n: nv, list: [[0, nv, led(p)]] };
                  }
                  fresh.push(q);
                  continue;
                }
                c = r.geometry || c;
              } catch (e) {
                if (!this._placedErr) {
                  this._placedErr = 1;
                  this.warn('kit placed(): ' + (e.message || e));
                }
              }
            }
            M.list.push(c);
            if (keepL) {
              const nv = c.position.length / 3;
              M.L.push([M.nv, M.nv + nv, led(p)]);
              M.nv += nv;
            }
          }
          continue;
        }
        const I = new Float32Array(E.list.length * 16);
        E.list.forEach((p, i) => {
          I.set(mul(p.M, pr.back), i * 16);
          I[i * 16 + 12] = p.ph;
          I[i * 16 + 13] = p.vary === false ? 0 : fract(p.ph * 7.13) * (this.o.vary ?? 1);
        });
        const q = { ...base, instances: I };
        if (keepL) q.hrLedger = { n: E.list.length, list: E.list.map(led) };
        fresh.push(q);
      }
    }
    for (const M of merged.values()) {
      if (!M.list.length) continue;
      const q = { ...M.base, geometry: concat(M.list) };
      if (keepL) q.hrLedger = { n: M.nv, list: M.L };
      fresh.push(q);
    }
    const newRecs = [];
    for (const S of [...F.sprays, ...[...addS.keys()].filter((S) => S.extra)]) {
      const rec = S.rec,
        A = rec.leaves,
        B = rec.sprays,
        ns = B.length / 16,
        add = addS.get(S) || [];
      let ch = add.length > 0;
      if (!S.extra && S.own.length < ns) {
        const o2 = new S.own.constructor(ns).fill(-2);
        o2.set(S.own);
        S.own = o2;
      }
      if (!ch && !S.extra)
        for (let k = 0; k < ns; k++)
          if (S.own[k] >= 0 && st[S.own[k]] !== 1) {
            ch = true;
            break;
          }
      if (!ch) {
        if (keepL && !S.extra) {
          const L = { n: ns, list: Array.from(S.own, ledG) };
          if (rec.hrLedger) rec.hrLedger = L;
          else noteLedger(rec, L);
        }
        continue;
      }
      let nl = 0;
      const keep = S.extra ? 0 : ns,
        LL = [];
      for (let k = 0; k < keep; k++) if (S.own[k] === -2 || st[S.own[k]] !== 0) nl += B[k * 16 + 9];
      for (let i = 0; i < add.length; i += 2) nl += B[add[i] * 16 + 9];
      const L = new Float32Array(nl * 16),
        T = new Float32Array((keep + add.length / 2) * 16);
      let w = 0,
        t = 0;
      const put = (k, m, sc, par, ph) => {
        const b = k * 16,
          o = t * 16,
          f = B[b + 8],
          n = B[b + 9];
        T.set(B.subarray(b, b + 16), o);
        T[o + 8] = w;
        T[o + 10] = par;
        if (m) {
          for (const j of [0, 4]) {
            const x = B[b + j],
              y = B[b + j + 1],
              z = B[b + j + 2];
            T[o + j] = m[0] * x + m[1] * y + m[2] * z + m[3];
            T[o + j + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
            T[o + j + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
          }
        }
        if (ph) T[o + 12] = fract(B[b + 12] + ph);
        L.set(A.subarray(f * 16, (f + n) * 16), w * 16);
        if (m) {
          const ik = 1 / (sc || 1);
          for (let j = 0; j < n; j++) {
            const i = (w + j) * 16,
              x = L[i],
              y = L[i + 1],
              z = L[i + 2];
            L[i] = m[0] * x + m[1] * y + m[2] * z + m[3];
            L[i + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
            L[i + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
            L[i + 3] *= sc;
            L[i + 7] *= sc;
            for (const d of [4, 8]) {
              const a = L[i + d],
                c = L[i + d + 1],
                e = L[i + d + 2];
              L[i + d] = (m[0] * a + m[1] * c + m[2] * e) * ik;
              L[i + d + 1] = (m[4] * a + m[5] * c + m[6] * e) * ik;
              L[i + d + 2] = (m[8] * a + m[9] * c + m[10] * e) * ik;
            }
          }
        }
        w += n;
        t++;
      };
      for (let k = 0; k < keep; k++) {
        const q = S.own[k] === -2 ? 1 : S.own[k] < 0 ? 0 : st[S.own[k]],
          b = k * 16;
        if (keepL) LL.push(q === 0 ? null : ledG(S.own[k]));
        if (q === 0) {
          T.set(B.subarray(b, b + 16), t * 16);
          T[t * 16 + 8] = w;
          T[t * 16 + 9] = 0;
          t++;
          continue;
        }
        put(k, q !== 1 && q.moved ? q.M : null, q.scale, B[b + 10], 0);
      }
      const map = new Map();
      let cur = null;
      for (let i = 0; i < add.length; i += 2) {
        const k = add[i],
          p = add[i + 1];
        if (p !== cur) {
          map.clear();
          cur = p;
        }
        map.set(k, t);
        const par = B[k * 16 + 10];
        put(k, p.M, p.scale, par >= 0 && map.has(par) ? map.get(par) : -1, p.ph);
        if (keepL) LL.push(led(p));
      }
      const LG = keepL ? { n: t, list: LL } : undefined;
      if (S.extra) newRecs.push({ ...rec, leaves: L, sprays: T, hrLedger: LG, hrKeep: true });
      else {
        rec.leaves = L;
        rec.sprays = T;
        rec.hrLedger = LG;
      }
    }
    for (const r of newRecs) this.recs.push(r);
    if (newRecs.length && this.engine && !this.engine.canopyRecs) this.engine.canopyRecs = this.recs;
    if (this.skinOps.length)
      for (const S of F.skins) {
        const q = this.skin(S.p);
        if (q !== S.p) out[S.pi] = q;
      }
    const bySlot = new Map();
    for (const p of this.orig) if (p.s.slot != null) bySlot.set(p.s.slot, p);
    out.forEach((q, i) => {
      if (!q?.anchors) return;
      let ch = false;
      const A = q.anchors.map((a) => {
        if (a.rig || a.phase == null) return a;
        const p = bySlot.get(Math.round(a.phase * 4096));
        if (!p) return a;
        if (p.dead) {
          ch = true;
          return null;
        }
        if (!p.moved) return a;
        ch = true;
        const u = ad(p.M, ...(a.up || [0, 1, 0])),
          l = Math.hypot(...u) || 1;
        return { ...a, pos: ap(p.M, ...a.pos), up: u.map((v) => v / l) };
      });
      if (ch) out[i] = { ...q, anchors: A.filter(Boolean) };
    });
    this.stats.addedTris = Math.round(added);
    this.stats.newParts = fresh.length;
    this.stats.commitMs = Math.round(performance.now() - t0);
    return out.filter(Boolean).concat(fresh, this.extraParts || []);
  }
  proto(s) {
    if (s._proto) return s._proto;
    const r = s.root,
      back = [1, 0, 0, r[0], 0, 1, 0, r[1], 0, 0, 1, r[2]],
      to = [1, 0, 0, -r[0], 0, 1, 0, -r[1], 0, 0, 1, -r[2]];
    if (s.kit) return (s._proto = s.kit.map((k) => ({ ...k, back })));
    const by = new Map();
    for (const G of s.groups)
      for (let i = 0; i < G.runs.length; i += 2) {
        const S = G.runs[i],
          q = G.runs[i + 1];
        let L = by.get(S);
        if (!L) by.set(S, (L = []));
        for (let t = S.R.T0[q]; t < S.R.T0[q + 1]; t += 3) L.push(t);
      }
    const bins = new Map();
    for (const [S, L] of by) {
      const p = S.p,
        k = [p.mat, p.gen, p.occlCoded, p.castShadow, p.lod, p.doubleSided, p.material ? matId(p.material) : ''].join(
          '|',
        );
      let b = bins.get(k);
      if (!b) {
        const part = { mat: p.mat, gen: p.gen, doubleSided: p.doubleSided };
        for (const f of [
          'occlCoded',
          'castShadow',
          'lod',
          'noLod',
          'keep',
          'bk',
          'bkTag',
          'settle',
          'meta',
          'boundsPad',
          'material',
          'botTag',
          'atNew',
          'botCarried',
          'hrFol',
        ])
          if (p[f] != null) part[f] = p[f];
        bins.set(k, (b = { part, list: [], wood: S.wood, fam: S.fam }));
      }
      b.list.push(extract(S.p.geometry, L));
    }
    return (s._proto = [...bins.values()].map((b) => ({
      part: b.part,
      wood: b.wood,
      fam: b.fam,
      geometry: bakeXf(b.list.length > 1 ? concat(b.list) : b.list[0], to),
      back,
    })));
  }
  skin(p) {
    const g = p.geometry,
      P0 = g.position,
      I = g.index,
      n = P0.length / 3;
    let P = null,
      drop = null;
    const cache = new Map();
    for (let v = 0; v < n; v++) {
      const x = P0[v * 3],
        y = P0[v * 3 + 1],
        z = P0[v * 3 + 2];
      const key = Math.round(x * 20) * 100000 + Math.round(z * 20);
      let c = cache.get(key);
      if (!c) {
        c = [0, 0];
        if (!this.events.some((E) => !this.allowEvents && Math.hypot(E.c[0] - x, E.c[2] - z) < E.r))
          for (const O of this.skinOps) {
            if (!O.R.has(x, y + c[0], z)) continue;
            if (O.cut) {
              c[1] = 1;
              break;
            }
            c[0] += O.dy(x, z, c[0]);
          }
        cache.set(key, c);
      }
      if (c[1]) (drop ||= new Uint8Array(n))[v] = 1;
      else if (c[0]) {
        P ||= P0.slice();
        P[v * 3 + 1] = y + c[0];
      }
    }
    if (!P && !drop) return p;
    const G = { ...g, position: P || P0 };
    if (drop) {
      const J = new Uint32Array(I.length);
      let m = 0;
      for (let t = 0; t < I.length; t += 3)
        if (!drop[I[t]] && !drop[I[t + 1]] && !drop[I[t + 2]]) {
          J[m++] = I[t];
          J[m++] = I[t + 1];
          J[m++] = I[t + 2];
        }
      G.index = m ? J.slice(0, m) : new Uint32Array(3);
    }
    return { ...p, geometry: G };
  }
}

const matIds = new WeakMap();
let nMat = 0;
const matId = (m) => {
  let i = matIds.get(m);
  if (!i) matIds.set(m, (i = ++nMat));
  return i;
};

export function hueOf(c) {
  if (!c) return 'none';
  const [r, g, b] = c,
    mx = Math.max(r, g, b),
    mn = Math.min(r, g, b);
  if (mx <= 0 || (mx - mn) / mx < 0.3) return 'white';
  if (r >= g && r >= b) {
    const G = g / r,
      B = b / r;
    if (G > 0.68) return 'yellow';
    if (B > G * 1.1) return G < 0.3 ? 'red' : 'pink';
    return G < 0.46 ? 'red' : 'orange';
  }
  if (b >= r && b >= g) return r > g * 1.3 ? 'purple' : 'blue';
  return 'green';
}

function tintRange(C, E, a, b, T, S) {
  if (S.wood) return;
  const bk = S.fam === 'bk',
    only = T.petals !== false;
  for (let v = a; v <= b; v++) {
    const o = v * 4;
    if (only && E) {
      const md = Math.floor(E[o] + 0.005);
      if (bk ? md !== 1 : md !== 4) continue;
    }
    let r = C[o],
      g = C[o + 1],
      bl = C[o + 2];
    const l = 0.3 * r + 0.6 * g + 0.1 * bl;
    if (T.color) {
      const c = T.color,
        cl = 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2] || 1,
        k = T.keepLum === false ? 1 : l / cl,
        m = T.mix ?? 1;
      r = mix(r, c[0] * k, m);
      g = mix(g, c[1] * k, m);
      bl = mix(bl, c[2] * k, m);
    }
    let s = T.sat ?? 1,
      k = T.gain ?? 1;
    if (T.pale) {
      s *= 1 - 0.6 * T.pale;
      k *= 1 + 1.2 * T.pale;
    }
    C[o] = clamp((l + (r - l) * s) * k);
    C[o + 1] = clamp((l + (g - l) * s) * k);
    C[o + 2] = clamp((l + (bl - l) * s) * k);
  }
}
