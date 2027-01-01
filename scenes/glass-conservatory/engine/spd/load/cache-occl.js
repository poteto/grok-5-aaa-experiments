import { Hash, Writer, Reader, hex, load, unload, cacheOn, recorder, count } from './cache.js';
import { usable } from '../../../world/focus/foliage/skin/occl-geo.js';
import { response, encode as enc, canWrap } from '../../../world/focus/foliage/skin/occl-shade.js';
import { BSDF_WGSL } from '../../shade/bsdf-wgsl.js';
import { open, expand } from '../../../fast/assets/occl.js';

const FILE = 'occl',
  ON = cacheOn('occl');
const opt = (o, k, d) => {
  const v = o?.[k];
  return v == null || v === '' || !Number.isFinite(+v) ? d : +v;
};
const LEAFY = /^(leaf|leav|foliag|blade|frond|fern|petal|flower|bloom|blossom|grass|needle)/i;
const CLEAR = /glass|water|liquid|glaz|iron|metal|rope|brass|wire/i;
const rkey = (p) => p.material || (p.mat === 'bladecut' ? 'blade' : p.mat);

export function startOccl() {
  if (ON) load(FILE);
}

function makeResp(p, m, mats, useWrap) {
  const src = m?.wgsl || '';
  const R = response(
    src ||
      (p.mat === 'leaf'
        ? 's.ao = si.col.a * 0.93 (si.col.a - 0.88) * 1.2000, -0.6, 0.3000) s.aux = vec4f(even, occl'
        : 's.ao = si.col.a * 0.93'),
    BSDF_WGSL,
  );
  const r = { R, wrap: useWrap && (m ? canWrap(m) : !mats) };
  r.tab = R.cls.map((c) => {
    const T = new Float32Array(513);
    for (let i = 0; i <= 512; i++) T[i] = c.log(i / 512);
    return T;
  });
  r.enc = R.cls.map((c) => {
    const T = new Float32Array(2049);
    for (let i = 0; i <= 2048; i++) {
      const l = (i / 2048 - 0.5) * 8;
      T[i] = r.wrap ? enc(c.toU(l)) : c.toC(l);
    }
    return T;
  });
  return r;
}

const typed = (a) => {
  if (a != null && !ArrayBuffer.isView(a)) throw new Error('untyped');
  return a;
};

export function keyOf(parts, o, mats) {
  const h = new Hash('occl1');
  for (const k of Object.keys(o || {}).sort()) if (/^occl/.test(k)) h.str(k).str(String(o[k]));
  h.word(mats ? 1 : 0).str(BSDF_WGSL);
  const ids = new Map(),
    id = (x) => {
      if (!x) return -1;
      let i = ids.get(x);
      if (i === undefined) ids.set(x, (i = ids.size));
      return i;
    };
  const seenMat = new Map();
  h.word(parts.length);
  for (const p of parts) {
    if (!p || p.far || !usable(p.geometry)) {
      h.word(0);
      continue;
    }
    const g = p.geometry,
      m = p.material || mats?.[p.mat],
      mat = String(p.mat || '');
    const leaf = LEAFY.test(mat) || m?.giMode === 'foliage';
    if (!leaf) {
      if (CLEAR.test(mat) || p.castShadow === false || p.layer === 'glass' || p.layer === 'water') {
        h.word(1);
        continue;
      }
      h.word(2).arr(typed(g.position)).arr(typed(g.index)).arr(typed(p.instances));
      continue;
    }
    h.word(3)
      .any(p.mat)
      .word(id(g.color || g))
      .word(id(g.position))
      .word(p.material ? id(p.material) : -1);
    h.word(
      (p.rig ? 1 : 0) |
        (p.skin ? 2 : 0) |
        (g.skin ? 4 : 0) |
        (p.dynamic ? 8 : 0) |
        (p.soft ? 16 : 0) |
        (p.records != null ? 32 : 0) |
        (p.occl === false ? 64 : 0),
    );
    if (m) {
      h.word(4 | (m.vertexWgsl ? 8 : 0) | (m.alphaTest != null ? 16 : 0) | (m.layer ? 32 : 0) | (canWrap(m) ? 64 : 0));
      let s = seenMat.get(m);
      if (!s)
        seenMat.set(
          m,
          (s = new Hash('m')
            .str(
              (m.wgsl || '')
                .replace(
                  's.model = vec4f(0.0, -0.4, green, 11.0);',
                  's.model = vec4f(max(K0.w * shine * mix(bay, 1.0, 0.4), 0.0), -0.4, green, 10.0);',
                )
                .replace(
                  's.aux = vec4f(max(K0.z * (0.6000 + 0.8000 * fresh + 0.6 * wet) * (1.0 - 0.8 * occ) * (1.0 - 0.6 * spot), 0.0),',
                  's.aux = vec4f(max(K0.z * bay * (0.8 + 0.4 * gloss + 0.8 * wet) * (1.0 - 0.8 * occ), 0.0),',
                )
                .replace(
                  'folSpec = vec4f((0.7 + 0.5 * fresh) * 0.06, gloss * 0.6, 0.0, 0.0);',
                  'folSpec = vec4f(0.7 + 0.5 * fresh, gloss * 0.6, 0.0, 0.0);',
                )
                .replace(
                  's.ao = saturate(0.85 * 0.93 * (1.0 - major * 0.12));',
                  's.ao = saturate(si.col.a * 0.93 * (1.0 + along * 0.8000 * 0.5) * (1.0 - major * 0.12));',
                )
                .replace(
                  's.ao = si.col.a * 0.93 * 0.0 + 0.7905 * (1.0 - major',
                  's.ao = si.col.a * 0.93 * (1.0 - major',
                )
                .replace('var ao = mix(0.85, si.col.a, 0.5);', 'var ao = si.col.a;')
                .replace('s.ao = 0.79;', 's.ao = si.col.a * 0.93;')
                .replace('let occl = 0.0 * clamp((-grp', 'let occl = clamp((-grp')
                .replace(
                  'let occ = saturate((core * 0.65 + soft * 0.0) * K1.x);',
                  'let occ = saturate((core * 0.65 + soft * 0.35) * K1.x);',
                ),
            )
            .done()),
        );
      h.arr(s);
    } else h.word(5);
    h.arr(typed(g.position)).arr(typed(g.index)).arr(typed(g.normal)).arr(typed(p.instances)).arr(typed(g.extra));
    const C = typed(g.color);
    if (C) {
      const n = C.length >> 2,
        A = new Float32Array(n);
      for (let i = 0; i < n; i++) A[i] = C[i * 4 + 3];
      h.word(C.length).arr(A);
    } else h.word(-1);
  }
  return h.done();
}

const bits = (A) => new Uint32Array(A.buffer, A.byteOffset, A.length);

export function encode(parts, before, r) {
  const w = new Writer(1 << 20),
    at = new Map(parts.map((p, i) => [p, i]));
  const meta = new TextEncoder().encode(JSON.stringify({ stats: r.stats, shade: r.shade }));
  w.v(meta.length);
  w.raw(meta);
  const order = [],
    keys = new Map();
  for (const G of r.groups) {
    const k = rkey(G.parts[0]);
    if (!keys.has(k)) {
      keys.set(k, order.length);
      order.push(at.get(G.parts[0]));
    }
  }
  if (order.length !== r.resp.size || [...r.resp.keys()].some((k, i) => keys.get(k) !== i))
    throw new Error('resp order');
  w.v(order.length);
  for (const i of order) w.v(i);
  w.v(r.groups.length);
  const inv = new Map();
  for (const G of r.groups) {
    const rs = G.resp;
    w.v(keys.get(rkey(G.parts[0])));
    w.v(G.parts.length);
    for (const p of G.parts) w.v(at.get(p));
    let M = inv.get(rs);
    if (!M) {
      M = new Map();
      rs.enc.forEach((T, c) => {
        const U = bits(T);
        for (let x = 0; x < U.length; x++) if (!M.has(U[x])) M.set(U[x], c * 4096 + x);
      });
      inv.set(rs, M);
    }
    const U = bits(G.g.color),
      n = G.nv;
    let last = 0;
    for (let i = 0; i < n;) {
      const u = U[i * 4 + 3],
        v = M.get(u);
      if (v === undefined) throw new Error('value');
      let k = i + 1;
      while (k < n && U[k * 4 + 3] === u) k++;
      w.z(v - last);
      w.v(k - i - 1);
      last = v;
      i = k;
    }
  }
  const inst = [];
  parts.forEach((p, i) => {
    if (p && p.instances !== before[i][0]) inst.push(i);
  });
  w.v(inst.length);
  for (const i of inst) {
    const M = parts[i].instances,
      n = M.length >> 4,
      F = new Float32Array(n);
    for (let j = 0; j < n; j++) F[j] = M[j * 16 + 15];
    w.v(i);
    w.raw(F);
  }
  return w.done();
}

export function decode(parts, o, mats, bytes) {
  const r = new Reader(bytes),
    useWrap = opt(o, 'occlWrap', 1) > 0;
  const packed = bytes[0] === 0 ? open(bytes, 1) : null;
  if (packed) r.n = packed.end;
  const meta = JSON.parse(new TextDecoder().decode(r.raw(Uint8Array, r.v())));
  const resp = new Map(),
    list = [];
  for (let n = r.v(); n > 0; n--) {
    const p = parts[r.v()],
      x = makeResp(p, p.material || mats?.[p.mat], mats, useWrap);
    resp.set(rkey(p), x);
    list.push(x);
  }
  const commit = [],
    marks = new Map();
  for (let n = r.v(); n > 0; n--) {
    const ri = r.v(),
      rs = list[ri],
      ps = [];
    for (let k = r.v(); k > 0; k--) ps.push(parts[r.v()]);
    const g = ps[0].geometry,
      nv = (g.position.length / 3) | 0,
      V = new Float32Array(nv);
    let last = 0;
    if (packed && r.v()) expand(packed, ri, g.color, rs.enc, V);
    else
      for (let i = 0; i < nv;) {
        last += r.z();
        const e = i + r.v() + 1,
          T = rs.enc[last >> 12];
        if (e > nv || !T) throw new Error('run');
        const v = T[last & 4095];
        for (; i < e; i++) V[i] = v;
      }
    commit.push(() => {
      const C = g.color;
      for (let i = 0; i < nv; i++) C[i * 4 + 3] = V[i];
      if (rs.wrap)
        for (const p of ps) {
          p.occlCoded = 1;
          marks.set(p, rs);
        }
    });
  }
  for (let n = r.v(); n > 0; n--) {
    const p = parts[r.v()],
      M = p.instances.slice(),
      F = r.raw(Float32Array, M.length >> 4);
    for (let j = 0; j < F.length; j++) M[j * 16 + 15] = F[j];
    commit.push(() => {
      p.instances = M;
    });
  }
  r.end();
  for (const c of commit) c();
  return { marks, resp, shade: meta.shade, stats: meta.stats };
}

export async function cachedBake(bake, parts, o, mats) {
  globalThis.fastNeed?.(new URL('../../../assets/focus/engine/spd/occl.bin', import.meta.url));
  const map = recorder ? null : await load(FILE);
  unload(FILE);
  if (!map && !recorder) {
    count('occl', false);
    return bake(parts, o, mats);
  }
  let key = null;
  const t0 = performance.now();
  try {
    key = hex(keyOf(parts, o, mats));
  } catch (e) {
    key = null;
  }
  if (!key) {
    count('occl', false);
    return bake(parts, o, mats);
  }
  if (recorder) {
    const before = parts.map((p) => [p?.instances]);
    const t = performance.now(),
      r = await bake(parts, o, mats),
      ms = performance.now() - t;
    if (r)
      try {
        recorder.put(FILE, key, encode(parts, before, r), ms);
      } catch (e) {
        console.warn('spd record occl: ' + e.message);
      }
    return r;
  }
  const b = map.get(key);
  if (b)
    try {
      const r = decode(parts, o, mats, b);
      r.stats = { ...r.stats, ms: Math.round(performance.now() - t0), field: 0, probe: 0, write: 0 };
      count('occl', true);
      return r;
    } catch (e) {
      /* live */
    }
  count('occl', false);
  return bake(parts, o, mats);
}
export const occlCacheOn = ON;
