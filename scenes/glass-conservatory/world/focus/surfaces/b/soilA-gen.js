import { Mesh, tube, mix3 } from '../../../gen/kit.js';
import { catalogue, build, wearOf } from './soilA-forms.js';
import { unpack, xform } from './soilA-data.js';

async function load() {
  const url = new URL('../../../../assets/focus/surfaces/b/soilA-litter.bin', import.meta.url);
  let b;
  if (url.protocol === 'file:') b = globalThis.process.getBuiltinModule('fs').readFileSync(url);
  else {
    const r = await fetch(url);
    if (!r.ok) return null;
    b = await r.arrayBuffer();
  }
  return unpack(
    new Uint8Array(
      await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer(),
    ),
  );
}

function relief(D, fit) {
  const [x0, z0, c, nx] = D.grid,
    m = new Mesh(D.cells.length + 8),
    idx = new Map(),
    ch = D.ch;
  for (let i = 0; i < D.cells.length; i++) {
    const q = D.cells[i],
      x = x0 + ((q % nx) + 0.5) * c,
      z = z0 + (((q / nx) | 0) + 0.5) * c;
    let y = D.top[i];
    if (fit) {
      if (fit.blocked(x, z)) continue;
      const rel = (ch[5][i] - 128) / 2000,
        g = y - rel,
        h = fit.H(x, z);
      if (h > -8 && Math.abs(h - g) < 0.03) y = h + rel;
    }
    m.col = [ch[0][i] / 1000, ch[1][i] / 1000, ch[2][i] / 1000];
    m.ao = ch[4][i] / 255;
    m.ex = [0, 0, (ch[3][i] / 255) * 0.6, 0.5];
    idx.set(q, m.v(x, y, z, 0, 1, 0, x, z));
  }
  for (let i = 0; i < D.cells.length; i++) {
    const q = D.cells[i],
      a = idx.get(q),
      b = idx.get(q + 1),
      d = idx.get(q + nx),
      e = idx.get(q + nx + 1);
    if (a === undefined || b === undefined || d === undefined || e === undefined) continue;
    m.quad(a, d, e, b);
  }
  m.smooth();
  return m;
}

function roots(D) {
  const m = new Mesh(1024);
  for (const r of D.roots) {
    const P = [],
      Rr = [];
    for (let i = 0; i < r.p.length; i += 4) {
      P.push([r.p[i], r.p[i + 1], r.p[i + 2]]);
      Rr.push(r.p[i + 3]);
    }
    const col = mix3(r.c, [0.09, 0.07, 0.055], 0.5);
    m.ex = [0, 0.1, 0.3, ((P[0][0] * 7.13) % 1) * 0.5 + 0.5];
    tube(m, P, (t, i) => Rr[i], 5, {
      fn: (t) => {
        m.col = mix3(col, [0.06, 0.045, 0.032], t * 0.6);
        m.ao = 0.9 - 0.3 * t;
      },
    });
  }
  return m;
}

function plan(items) {
  const C = catalogue(),
    count = new Map();
  for (const it of items) count.set(it.id, (count.get(it.id) || 0) + 1);
  return { C, inst: (e) => !e.small && count.get(e.id) >= 12 };
}

const keyOf = (P, it) => it.id * 4 + (P.inst(P.C[it.id]) ? (it.lod > 1 ? 2 : 1) : it.lod);

export function assemble(D, protos, o = {}) {
  const P = plan(D.all || D.items),
    out = [],
    groups = new Map(),
    merged = new Map(),
    split = o.split;
  for (const it of D.items) {
    const e = P.C[it.id];
    if (!e) continue;
    const tier = split ? it.tier : 0;
    if (P.inst(e)) {
      const k = keyOf(P, it) * 4 + tier;
      (groups.get(k) || groups.set(k, []).get(k)).push(it);
      continue;
    }
    const k = tier * 2 + (e.small ? 0 : 1);
    let m = merged.get(k);
    if (!m) merged.set(k, (m = new Mesh(8192)));
    const wc = wearOf(e, it.decay, it.seed);
    m.add(protos.get(keyOf(P, it)), xform(it), (d, q) => {
      const dec = Math.min(1, Math.max(0, it.decay + d[q + 18]));
      d[q + 16] += dec * 0.95;
      d[q + 17] = (it.seed + d[q + 17] * 0.618) % 1;
      d[q + 18] = it.wet;
      d[q + 19] += wc;
      d[q + 11] *= it.ao;
    });
  }
  const geos = new Map();
  for (const [k, L] of groups) {
    const id = k >> 2,
      tier = k & 3,
      e = P.C[id >> 2];
    if (!geos.has(id)) {
      const src = protos.get(id),
        m = new Mesh(src.n);
      m.add(src);
      const g = m.build(),
        E = g.extra;
      for (let i = 0; i < E.length; i += 4) {
        E[i] += Math.min(0.95, Math.max(0, 0.5 + E[i + 2]) * 0.95);
        E[i + 2] = 0;
      }
      geos.set(id, g);
    }
    const I = new Float32Array(L.length * 16);
    L.forEach((it, i) => {
      I.set(xform(it), i * 16);
      I.set([Math.min(it.seed, 0.999) + wearOf(e, it.decay, it.seed), it.decay - 0.5, it.wet, it.ao], i * 16 + 12);
    });
    out.push({
      name: `soilA-${e.name}-${id & 3}-${tier}`,
      mat: 'matte',
      doubleSided: true,
      geometry: geos.get(id),
      instances: I,
      lod: false,
      castShadow: true,
      meta: { soilA: 1, tier },
    });
  }
  for (const [k, m] of merged)
    out.push({
      name: `soilA-set-${k}`,
      mat: 'matte',
      doubleSided: true,
      geometry: m.build(),
      lod: false,
      castShadow: !!(k & 1),
      meta: { soilA: 1, tier: k >> 1 },
    });
  if (D.cells.length)
    out.push({
      name: 'soilA-relief',
      mat: 'soil',
      geometry: relief(D, o.fit).build(),
      castShadow: false,
      lod: false,
      meta: { soilA: 2, tier: 0 },
    });
  if (D.roots.length)
    out.push({ name: 'soilA-roots', mat: 'bark', geometry: roots(D).build(), lod: false, meta: { soilA: 3, tier: 0 } });
  for (const p of out) p.gen = 'soilALitter';
  return out.filter((p) => p.geometry.index.length);
}

async function litter(rng, opts = {}) {
  const D = await load();
  if (!D) return [];
  const P = plan(D.items),
    protos = new Map();
  for (const it of D.items) {
    const e = P.C[it.id];
    if (!e) continue;
    const k = keyOf(P, it);
    if (!protos.has(k)) {
      const m = build(e, k & 3);
      protos.set(k, { d: m.d.slice(0, m.n * 20), n: m.n, idx: m.idx.slice(0, m.ni), ni: m.ni });
    }
  }
  if (typeof WorkerGlobalScope !== 'undefined' && !opts.soilA_early) {
    const m = new Mesh(4);
    m.tri(m.v(0, -5, 0, 0, 1, 0), m.v(0, -5, 0.01, 0, 1, 0), m.v(0.01, -5, 0, 0, 1, 0));
    return [
      {
        name: 'soilA-carry',
        mat: 'matte',
        geometry: m.build(),
        castShadow: false,
        meta: { soilA: 9 },
        soilACarry: { D, protos },
      },
    ];
  }
  return assemble(D, protos, { split: true });
}
export const GENS = { soilALitter: litter };
