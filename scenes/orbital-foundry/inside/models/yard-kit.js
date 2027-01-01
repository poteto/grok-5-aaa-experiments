//
import { Geo, mmul, I4, VS, sharedXf } from './yard-geo.js';
import { rng, defineMaterials } from './yard-base.js';
import { aliasMat, defineYardMaterials } from './yard-materials.js';

//
export class Part {
  constructor(name, nlod) {
    this.name = name;
    this.nlod = nlod;
    this.layers = new Map(); //
    this.lod = 0;
    this.xfs = [];
  }
  //
  g(mat, o = {}) {
    mat = aliasMat(mat);
    const sp = this.split ? this.split() : false;
    const key = mat + (o.tag ? ':' + o.tag : '') + (sp ? '|' + sp : '');
    let L = this.layers.get(key);
    if (!L) {
      L = {
        key,
        mat,
        tint: o.tint || null,
        geos: [],
        castShadow: o.castShadow ?? true,
        paint: !!o.paint,
        extra: o.extra,
      };
      L.split = sp;
      this.layers.set(key, L);
    }
    if (!L.geos[this.lod]) {
      if (!this.xfs[this.lod]) this.xfs[this.lod] = sharedXf();
      L.geos[this.lod] = new Geo().joinXf(this.xfs[this.lod]);
    }
    return L.geos[this.lod];
  }
}

export class Kit {
  constructor(world, seed = 1) {
    this.world = world;
    this.parts = new Map();
    this.places = []; //
    this.chunks = new Map();
    this.groups = [{ name: 'static', m: I4(), prev: I4(), dynamic: false }];
    this.rand = rng(seed * 7919 + 13);
    this.chunkSize = 150;
    this.chunkYZ = false; //
    this.stats = { parts: 0, placements: 0 };
  }
  //
  //
  define(name, fn, o = {}) {
    if (this.parts.has(name)) return this.parts.get(name);
    const nlod = o.lods || 1;
    const p = new Part(name, nlod);
    for (let l = 0; l < nlod; l++) {
      p.lod = l;
      fn(p, l);
    }
    p.lod = 0;
    //
    for (const [k, L] of p.layers) {
      for (let l = 0; l < nlod; l++)
        if (!L.geos[l]) L.geos[l] = l > 0 && o.fillMissing !== false ? L.geos[l - 1] : new Geo(1);
      if (L.geos.every((g) => g.ni === 0)) p.layers.delete(k);
    }
    //
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (const L of p.layers.values()) {
      const g = L.geos[0];
      for (let k = 0; k < g.nv; k++)
        for (let a = 0; a < 3; a++) {
          const x = g.v[k * VS + a];
          if (x < min[a]) min[a] = x;
          if (x > max[a]) max[a] = x;
        }
    }
    if (min[0] === Infinity) {
      min.fill(0);
      max.fill(0);
    }
    p.center = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    p.radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;
    p.min = min;
    p.max = max;
    p.lodDist = o.lodDist || [120, 400];
    p.cullDist = o.cullDist || Infinity; //
    p.shadowLod = o.shadowLod ?? 1; //
    p.minShadowSize = o.minShadowSize ?? 0;
    p.tris = [...Array(nlod).keys()].map((l) => {
      let t = 0;
      for (const L of p.layers.values()) t += L.geos[l].ni / 3;
      return t;
    });
    this.parts.set(name, p);
    return p;
  }
  group(name) {
    const g = { name, m: I4(), prev: I4(), dynamic: true, index: this.groups.length };
    this.groups.push(g);
    return g;
  }
  //
  place(name, m, o = {}) {
    const p = this.parts.get(name);
    if (!p) throw new Error('no part ' + name);
    const rec = {
      part: p,
      m,
      tint: o.tint || null,
      seed: o.seed ?? this.rand(),
      extra: o.extra ?? 1,
      group: o.group || 0,
      lodBias: o.lodBias || 1,
      maxDist: o.maxDist || Infinity,
      castShadow: o.castShadow ?? true,
    };
    this.places.push(rec);
    return rec;
  }
  //
  once(name, m, fn, o = {}) {
    const key = name + '#' + (this._once = (this._once || 0) + 1);
    this.define(key, fn, o);
    return this.place(key, m, o);
  }
  //
  merge(m, fn, o = {}) {
    const p = new Part('merge', 1);
    fn(p, o.lod || 0);
    const at = o.at || [m[12], m[13], m[14]];
    for (const L of p.layers.values()) {
      const g = L.geos[0];
      if (!g || !g.ni) continue;
      const sg = L.split && ((this.splitGroups ||= {})[L.split] ||= this.group('castHot:' + L.split).index);
      this.sink(L.mat, at, { group: sg || o.group, castShadow: L.castShadow, tag: o.tag || '', tint: L.tint }).append(
        g,
        m,
      );
    }
  }
  //
  sink(mat, at, o = {}) {
    mat = aliasMat(mat);
    const cs = this.chunkSize;
    //
    const key =
      (o.group || 0) +
      '|' +
      mat +
      '|' +
      (o.tint ? o.tint.join(',') : '') +
      '|' +
      (o.extra ?? '') +
      '|' +
      Math.floor(at[0] / cs) +
      ',' +
      (this.chunkYZ ? Math.floor(at[1] / cs) + ',' + Math.floor(at[2] / cs) : '') +
      '|' +
      (o.castShadow === false ? 0 : 1);
    let c = this.chunks.get(key);
    if (!c) {
      c = {
        key,
        mat,
        geo: new Geo(1024),
        group: o.group || 0,
        castShadow: o.castShadow ?? true,
        tint: o.tint || null,
        extra: o.extra,
      };
      this.chunks.set(key, c);
    }
    return c.geo;
  }
  //
  bake(name, m, o = {}) {
    const p = this.parts.get(name);
    const at = [m[12], m[13], m[14]];
    for (const L of p.layers.values()) {
      const g = this.sink(L.mat, at, {
        group: o.group,
        castShadow: L.castShadow,
        tag: o.tag || L.key,
        tint: o.tint || L.tint,
      });
      g.append(L.geos[o.lod || 0], m);
    }
  }
}

const MEAN = [
  [0.72, 0.71, 0.68],
  [0.3, 0.31, 0.32],
  [0.62, 0.36, 0.06],
  [0.05, 0.05, 0.055],
  [0.7, 0.68, 0.62],
  [0.9, 0.62, 0.25],
  [0.85, 0.86, 0.88],
  [0.75, 0.76, 0.78],
  [0.9, 0.68, 0.35],
  [0.66, 0.66, 0.67],
  [0.32, 0.31, 0.3],
  [0.5, 0.46, 0.42],
  [0.08, 0.07, 0.065],
  [0.05, 0.05, 0.055],
  [0.78, 0.78, 0.78],
  [0.04, 0.05, 0.1],
];
const LAYER = {
  alu: [0.8, 0.81, 0.82, 1],
  ti: [0.55, 0.52, 0.5, 1],
  engineBell: [0.3, 0.3, 0.32, 1],
  deck: [0.27, 0.26, 0.25, 0.9],
  rad: [0.78, 0.78, 0.77, 0],
  radSkin: [0.6, 0.6, 0.6, 0],
  hullSkin: [0.68, 0.68, 0.68, 0.2],
  ringSkin: [0.38, 0.38, 0.39, 0.2],
  mli: [0.8, 0.8, 0.8, 1],
  dark: [0.1, 0.1, 0.1, 0],
  trim: [0.5, 0.5, 0.5, 1],
  sphereSkin: [0.72, 0.72, 0.72, 0.3],
};

//
export function mapMaterial(m, tint = [1, 1, 1], gain = 1) {
  if (m.pin) return { finishId: m.pin.finishId, tint: m.pin.tint.slice() };
  if (m.hot) return { finishId: 'furnace-alloy', tint: [1, 1, 1], emit: m.hot.map((v) => v * gain) };
  const L = m.layer;
  if (m.emissiveMode === 1 && m.untextured)
    return { finishId: 0, tint: [1, 1, 1], emit: m.emissive.map((v) => v * 0.5 * gain), role: 'lamp' };
  if (L === 'windows') return { finishId: 3, tint: [1, 1, 1], role: 'glass' };
  if (L === 'solar') return { finishId: 15, tint: [1, 1, 1] };
  const base = LAYER[L] || [0.72, 0.72, 0.72, 0.3],
    col = m.color || [1, 1, 1];
  let c,
    metal = m.metal ?? (m.paintOver || m.untextured || m.paintize ? 0 : base[3]);
  if (m.finish || m.colorize || m.paintOver || m.untextured) c = col.slice();
  else c = col.map((v, i) => v * base[i]);
  c = c.map((v, i) => Math.min(0.95, v * tint[i]));
  const l = 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2],
    warm = c[0] - c[2] > 0.12 * Math.max(c[0], 0.3);
  let f;
  if (L === 'rad' || L === 'radSkin') {
    f = 14;
    c = c.map((v, i) => v * (L === 'rad' ? 1 : 0.62) * [1, 0.97, 0.93][i]);
  } else if (L === 'blanketSkin' || L === 'mli' || L === 'sphereSkin') f = metal > 0.4 ? (warm ? 5 : 6) : 4;
  else if (m.heat >= 1 && metal > 0.4) f = l > 0.4 ? 11 : 10;
  else if (metal > 0.4) f = l > 0.7 ? 7 : l > 0.48 ? (warm ? 8 : 9) : 10;
  else f = warm && l < 0.65 ? 2 : l > 0.48 ? 0 : l > 0.13 ? 1 : 3;
  return {
    finishId: f,
    tint: c.map((v, i) => Math.min(4, Math.max(0.1, v / MEAN[f][i]))),
    age: Math.min(1, 0.2 + (m.grime ?? 0.3)),
    ...(L === 'hullSkin' || L === 'ringSkin' ? { zone: 'service' } : {}),
  };
}

//
export function makeMats() {
  const M = new Map();
  const lib = {
    add(n, d) {
      if (!M.has(n)) M.set(n, { name: n, ...d });
      return n;
    },
    get(n) {
      return n;
    },
    has: (n) => M.has(n),
    M,
  };
  defineMaterials(lib);
  defineYardMaterials(lib);
  return M;
}
const ZONES = ['service', 'armour', 'cargo', 'service', 'refit'];
const TONE = [
  [0.82, 0.8, 0.78],
  [0.95, 0.93, 0.9],
  [0.72, 0.74, 0.78],
  [1.0, 0.95, 0.88],
  [0.86, 0.88, 0.9],
];

/*                                                                                                                         */
export function emitKit(kit, mats, b, W, { lod = 0, groupMap = () => 'root', hotX = -320, gain = 1 } = {}) {
  const minSize = [0, 2.2, 6.8][lod] ?? 3.5,
    buckets = new Map();
  const put = (mat, g, m, grp, tint, seedT) => {
    if (!g || !g.ni) return;
    const def = mats.get(mat) || { name: mat };
    const emissive = !!def.hot || (def.emissiveMode === 1 && def.untextured) || def.layer === 'windows';
    const V = g.v,
      I = g.i,
      sc = Math.hypot(m[0], m[1], m[2]);
    const split = new Map();
    for (let t = 0; t < g.ni; t += 3) {
      const a = I[t] * VS,
        sz = V[a + 15];
      if (!emissive && sz > 0 && sz * sc < minSize) continue;
      let k = 0;
      if (!emissive && !def.pin) {
        const r = V[a + 14] || seedT;
        k = Math.floor(((r * 7.31) % 1) * 5);
      }
      let B = split.get(k);
      if (!B) {
        const x = m[0] * V[a] + m[4] * V[a + 1] + m[8] * V[a + 2] + m[12],
          cell = emissive ? 0 : Math.floor((x + 800) / 260);
        const key = grp + '|' + mat + '|' + k + '|' + cell + (tint ? tint.join() : '');
        B = buckets.get(key);
        if (!B) buckets.set(key, (B = { def, k, cell, grp, tint, emissive, x, list: [] }));
        B = { out: B, g, m };
        split.set(k, B);
        B.out.list.push(B);
        B.idx = [];
      }
      B.idx.push(I[t], I[t + 1], I[t + 2]);
    }
  };
  for (const c of kit.chunks.values()) {
    const G = kit.groups[c.group];
    put(c.mat, c.geo, c.group ? mmul(W, G.m) : W, groupMap(G.name), c.tint, 0.13 * (c.key.length % 7) + 0.05);
  }
  for (const pl of kit.places) {
    const p = pl.part,
      l = Math.min(lod, p.nlod - 1),
      G = kit.groups[pl.group];
    if (lod && p.radius < minSize * 1.5 && [...p.layers.values()].every((L) => L.castShadow)) continue;
    const m = mmul(pl.group ? mmul(W, G.m) : W, pl.m);
    for (const L of p.layers.values())
      put(L.mat, L.geos[l], m, groupMap(G.name), (L.paint || pl.tintAll) && pl.tint ? pl.tint : L.tint, pl.seed);
  }
  const g0 = b.group;
  for (const B of buckets.values()) {
    if (!B.grp) continue;
    const tn = B.tint || [1, 1, 1],
      T5 = TONE[B.k];
    const q = mapMaterial(B.def, B.emissive ? tn : tn.map((v, i) => v * T5[i]), gain);
    b.group = B.grp;
    b.mat(q.finishId, {
      name: B.def.name,
      tint: q.tint,
      emit: q.emit,
      role: q.role,
      age: 0.42 + 0.08 * B.k + 0.03 * (B.cell % 3),
      keep: true,
    });
    const part = b._part(0, [0, 0]);
    if (B.def.pin) {
      if (B.def.pin.zone) {
        part.zone = B.def.pin.zone;
        part.layoutScale = B.def.pin.ls;
      }
      part.batch = 7 + B.cell;
    } else if (
      !B.emissive &&
      q.finishId < 12 &&
      q.finishId !== 2 &&
      q.finishId !== 8 &&
      !['dChord', 'dRam'].includes(B.def.name)
    ) {
      const hot = B.x < hotX;
      part.zone = B.def.name.startsWith('nSkin')
        ? ['cargo', 'service', 'cargo', 'refit', 'service'][B.k]
        : q.finishId === 11
          ? 'engine'
          : q.finishId === 4
            ? B.k % 2
              ? 'insulated'
              : 'plain'
            : q.finishId >= 5 && q.finishId <= 6
              ? 'plain'
              : hot && B.k < 2 && q.finishId >= 7
                ? 'engine'
                : q.finishId >= 9
                  ? 'bare'
                  : ZONES[(B.k + B.cell) % 5];
      part.layoutScale = 1.6;
      part.batch = B.k + 1 + 5 * B.cell;
    }
    for (const S of B.list) {
      const V = S.g.v,
        m = S.m,
        X = S.idx,
        map = new Int32Array(S.g.nv).fill(-1);
      const flip =
        m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) <
        0;
      for (let t = 0; t < X.length; t += 3) {
        const o = [0, 0, 0];
        for (let c = 0; c < 3; c++) {
          const i = X[t + c];
          let v = map[i];
          if (v < 0) {
            const s = i * VS,
              x = V[s],
              y = V[s + 1],
              z = V[s + 2],
              nx = V[s + 3],
              ny = V[s + 4],
              nz = V[s + 5];
            const px = m[0] * x + m[4] * y + m[8] * z + m[12],
              py = m[1] * x + m[5] * y + m[9] * z + m[13],
              pz = m[2] * x + m[6] * y + m[10] * z + m[14];
            b.P.push(px, py, pz);
            const a1 = m[0] * nx + m[4] * ny + m[8] * nz,
              a2 = m[1] * nx + m[5] * ny + m[9] * nz,
              a3 = m[2] * nx + m[6] * ny + m[10] * nz,
              l = 1 / (Math.sqrt(a1 * a1 + a2 * a2 + a3 * a3) || 1);
            b.N.push(a1 * l, a2 * l, a3 * l);
            b.U.push(V[s + 6], V[s + 7]);
            b.E.push(V[s + 13] > 0.5 ? 0.05 : 1.5);
            b.AO[b.ID.length] = V[s + 12];
            v = map[i] = b.ID.push(part.id) - 1;
          }
          o[c] = v;
        }
        if (flip) b.T.push(o[0], o[2], o[1]);
        else b.T.push(o[0], o[1], o[2]);
      }
      part.count += X.length;
    }
  }
  b.group = g0;
}
