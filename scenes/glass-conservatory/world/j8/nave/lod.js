import { buildLods } from '../../../engine/perf/simplify.js';

const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };
const DEF = { color: 1 };
export const ERRORS = [0.00025, 0.0005, 0.001, 0.002, 0.004, 0.008];
const u32 = (a) => (a instanceof Uint32Array ? a : Uint32Array.from(a));

export function autoLevels(g, errors = ERRORS, hard = true) {
  const out = [{ index: u32(g.index), error: 0 }];
  for (const l of buildLods({ ...g, index: out[0].index }, { errors, hard })) {
    const p = out[out.length - 1];
    if (l.error > p.error && l.index.length < p.index.length * 0.85) out.push({ index: l.index, error: l.error });
  }
  return out;
}

function sub(g, I) {
  const map = new Map(),
    J = new Uint32Array(I.length),
    src = [];
  for (let i = 0; i < I.length; i++) {
    let v = map.get(I[i]);
    if (v === undefined) {
      v = src.length;
      src.push(I[i]);
      map.set(I[i], v);
    }
    J[i] = v;
  }
  const o = { index: J };
  for (const c in CH)
    if (g[c]) {
      const s = CH[c],
        A = (o[c] = new Float32Array(src.length * s));
      for (let i = 0; i < src.length; i++) for (let k = 0; k < s; k++) A[i * s + k] = g[c][src[i] * s + k];
    }
  return { o, src };
}

export function lodPart(part, tiles, opts = {}) {
  const shared = opts.geometry,
    errors = opts.errors || ERRORS,
    hard = opts.hard ?? true;
  tiles = tiles
    .map((t) => (t.position ? { geometry: t } : t))
    .filter((t) => (t.index || t.geometry?.index || t.levels?.[0]?.index)?.length);
  if (!tiles.length) return null;
  let g = shared;
  if (!shared) {
    let n = 0;
    for (const t of tiles) {
      t.base = n;
      n += t.geometry.position.length / 3;
    }
    g = {};
    for (const c in CH) {
      if (!tiles.some((t) => t.geometry[c])) continue;
      const s = CH[c],
        A = (g[c] = new Float32Array(n * s));
      if (DEF[c]) A.fill(DEF[c]);
      for (const t of tiles) if (t.geometry[c]) A.set(t.geometry[c], t.base * s);
    }
  }
  const T = tiles.map((t) => {
    const I0 = u32(t.index || t.geometry?.index || t.levels[0].index);
    let L = t.levels?.map((l) => ({ index: u32(l.index), error: l.error || 0 }));
    if (L && L[0].error > 0) L.unshift({ index: I0, error: 0 });
    if (!L) {
      if (shared) {
        const { o, src } = sub(shared, I0);
        L = autoLevels(o, errors, hard).map((l, i) =>
          i ? { index: l.index.map((v) => src[v]), error: l.error } : { index: I0, error: 0 },
        );
      } else L = autoLevels(t.index ? { ...t.geometry, index: I0 } : t.geometry, errors, hard);
    }
    return { L, base: t.base || 0 };
  });
  const maxL = Math.max(...T.map((t) => t.L.length));
  let total = 0,
    first = 0;
  for (const t of T) {
    for (const l of t.L) total += l.index.length;
    first += t.L[0].index.length;
  }
  const all = new Uint32Array(total),
    ranges = new Uint32Array(T.length * maxL * 2),
    err = new Float32Array(T.length * maxL).fill(Infinity),
    box = new Float32Array(T.length * 6);
  let w = 0;
  for (let k = 0; k < maxL; k++)
    T.forEach((t, i) => {
      const l = t.L[k],
        q = i * maxL + k;
      if (!l) {
        ranges[q * 2] = ranges[q * 2 - 2];
        ranges[q * 2 + 1] = ranges[q * 2 - 1];
        return;
      }
      ranges[q * 2] = w;
      ranges[q * 2 + 1] = l.index.length;
      err[q] = l.error;
      for (let j = 0; j < l.index.length; j++) all[w++] = l.index[j] + t.base;
    });
  const P = g.position;
  T.forEach((t, i) => {
    const mn = [1e9, 1e9, 1e9],
      mx = [-1e9, -1e9, -1e9],
      s = ranges[i * maxL * 2],
      e = s + ranges[i * maxL * 2 + 1];
    for (let j = s; j < e; j++)
      for (let c = 0; c < 3; c++) {
        const v = P[all[j] * 3 + c];
        if (v < mn[c]) mn[c] = v;
        if (v > mx[c]) mx[c] = v;
      }
    for (let c = 0; c < 3; c++) {
      box[i * 6 + c] = (mn[c] + mx[c]) / 2;
      box[i * 6 + 3 + c] = (mx[c] - mn[c]) / 2;
    }
  });
  const geometry = {};
  for (const c in CH) if (g[c]) geometry[c] = g[c];
  geometry.index = all.slice(0, first);
  return {
    ...part,
    geometry,
    j8n: 'new',
    j8nLod: {
      kind: 'tiles',
      all,
      ranges,
      err,
      box,
      n: T.length,
      nl: maxL,
      far: opts.far || Infinity,
      bias: opts.bias || 1,
      source: first / 3,
    },
  };
}

const SCALE = {};
const val = (v, d) => (v == null || v === '' ? d : +v);
export function lodState(e) {
  if (e.j8nLod) return e.j8nLod;
  const t = e.options?.tune || {};
  const S = (e.j8nLod = {
    px: val(t.j8_nave_px, 1),
    full: !!val(t.j8_nave_full, 0),
    level: val(t.j8_nave_level, -1),
    stats: {},
    items: [],
    scale: { ...SCALE },
  });
  for (const k in t) if (k.startsWith('j8_nave_px_')) S.scale[k.slice(11)] = val(t[k], 1);
  S.set = (o) => {
    Object.assign(S, o);
    for (const it of S.items) it.key = '';
    return { px: S.px, full: S.full, level: S.level };
  };
  return S;
}

export function attach(e, r, o) {
  const D = o.j8nLod,
    S = lodState(e);
  if (!D) return;
  if (D.kind === 'tiles') {
    const ib = r.device.createBuffer({
      size: Math.max(16, D.all.byteLength),
      usage: GPUBufferUsage.INDEX | GPUBufferUsage.STORAGE,
      mappedAtCreation: true,
      label: o.name + ':lod',
    });
    new Uint32Array(ib.getMappedRange()).set(D.all);
    ib.unmap();
    o.ib.destroy();
    o.ib = ib;
    o.ibOff = 0;
    const B = D.box.slice();
    for (let i = 0; i < D.n; i++) for (let c = 3; c < 6; c++) B[i * 6 + c] += 0.05;
    o.cull = {
      kind: 'chunks',
      B,
      ranges: new Uint32Array(D.n * 2),
      n: D.n,
      out: new Uint32Array(D.n * 2),
      m: 0,
      total: 0,
    };
    for (let i = 0; i < D.n; i++) {
      const q = (i * D.nl + D.nl - 1) * 2;
      o.cull.ranges[i * 2] = D.ranges[q];
      o.cull.ranges[i * 2 + 1] = D.ranges[q + 1];
    }
    S.items.push({
      o,
      D,
      owner: o.j8nOwner,
      source: D.source,
      bytes: (o.geometry.position.length / 3) * 80 + D.all.byteLength,
      drawn: 0,
      key: '',
    });
    let caster = null;
    if (o.j8nCast) {
      const I = [];
      for (let i = 0; i < D.n; i++) {
        const q = (i * D.nl + pick({}, D.err, i * D.nl, D.nl, 0.003)) * 2;
        for (let j = 0; j < D.ranges[q + 1]; j++) I.push(D.all[D.ranges[q] + j]);
      }
      if (I.length)
        caster = {
          name: o.name + '-cast',
          material: o.material,
          geometry: { ...o.geometry, index: Uint32Array.from(I) },
          castShadow: true,
          noGI: true,
          noLod: true,
          j8nOff: true,
          j8nCaster: o.j8nOwner,
        };
    }
    D.all = null;
    return caster;
  } else {
    const K = D.kit;
    K.objs[D.i] = o;
    o.cull?.buf?.destroy();
    o.cull = null;
    o.instCount = 0;
    if (!K.item) {
      const c = new Float32Array(K.n * 4),
        b = o.localBounds;
      for (let i = 0; i < K.n; i++) {
        const m = K.inst,
          q = i * 16,
          [x, y, z] = b.center;
        for (let k = 0; k < 3; k++)
          c[i * 4 + k] = m[q + k * 4] * x + m[q + k * 4 + 1] * y + m[q + k * 4 + 2] * z + m[q + k * 4 + 3];
        c[i * 4 + 3] = Math.max(
          Math.hypot(m[q], m[q + 4], m[q + 8]),
          Math.hypot(m[q + 1], m[q + 5], m[q + 9]),
          Math.hypot(m[q + 2], m[q + 6], m[q + 10]),
        );
      }
      K.c = c;
      K.r = b.radius;
      K.buf = K.err.map(() => new Float32Array(K.n * 16));
      S.items.push((K.item = { K, owner: o.j8nOwner, source: K.source, bytes: 0, drawn: 0, key: '' }));
    }
    K.item.bytes += (o.geometry.position.length / 3) * 80 + o.geometry.index.length * 4 + K.n * 64;
    if (o.j8nCast && D.i === K.err.length - 1)
      return {
        name: o.name + '-cast',
        material: o.material,
        geometry: o.geometry,
        instances: K.inst,
        castShadow: true,
        noGI: true,
        noLod: true,
        j8nOff: true,
        j8nCaster: o.j8nOwner,
      };
  }
}

function pick(S, err, off, nl, allow) {
  if (S.full) return 0;
  if (S.level >= 0) {
    let k = Math.min(S.level, nl - 1);
    while (k > 0 && err[off + k] === Infinity) k--;
    return k;
  }
  let k = 0;
  while (k + 1 < nl && err[off + k + 1] <= allow) k++;
  return k;
}

export function select(e, r, cam) {
  const S = e.j8nLod;
  if (!S?.items.length || !cam) return;
  const [ex, ey, ez] = cam.position,
    H = r.oh || r.h || 1080,
    per = ((2 * Math.tan(cam.fovY / 2)) / H) * S.px;
  let fx = cam.target[0] - ex,
    fy = cam.target[1] - ey,
    fz = cam.target[2] - ez;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  const ty = Math.tan(cam.fovY / 2),
    tx = ty * ((r.ow || 16) / (r.oh || 9)),
    cone = Math.cos(Math.min(3, Math.atan(Math.hypot(tx, ty)) + 0.1));
  const V = (S.view ||= new Float64Array(8).fill(NaN));
  if (
    V[0] !== ex ||
    V[1] !== ey ||
    V[2] !== ez ||
    V[3] !== fx ||
    V[4] !== fy ||
    V[5] !== fz ||
    V[6] !== per ||
    V[7] !== cone
  ) {
    V[0] = ex;
    V[1] = ey;
    V[2] = ez;
    V[3] = fx;
    V[4] = fy;
    V[5] = fz;
    V[6] = per;
    V[7] = cone;
    S.rev = (S.rev || 0) + 1;
  }
  const key = S.rev;
  for (const k in S.stats) S.stats[k].drawn = 0;
  for (const it of S.items) {
    const st = (S.stats[it.owner] ||= { source: 0, drawn: 0, bytes: 0 });
    if (!it.counted) {
      it.counted = true;
      st.source += it.source;
      st.bytes += it.bytes;
    }
    const own = S.scale[it.owner] ?? 1;
    if (it.key !== key || it.own !== own) {
      it.key = key;
      it.own = own;
      let drawn = 0;
      const sc = per * own;
      if (it.D) {
        const { D, o } = it,
          R = o.cull.ranges,
          B = D.box;
        for (let i = 0; i < D.n; i++) {
          const b = i * 6;
          const dx = Math.max(0, Math.abs(ex - B[b]) - B[b + 3]),
            dy = Math.max(0, Math.abs(ey - B[b + 1]) - B[b + 4]),
            dz = Math.max(0, Math.abs(ez - B[b + 2]) - B[b + 5]);
          const d = Math.hypot(dx, dy, dz);
          if (d > D.far && !S.full) {
            R[i * 2 + 1] = 0;
            continue;
          }
          const q = (i * D.nl + pick(S, D.err, i * D.nl, D.nl, d * sc * D.bias)) * 2;
          R[i * 2] = D.ranges[q];
          R[i * 2 + 1] = D.ranges[q + 1];
          const vx = B[b] - ex,
            vy = B[b + 1] - ey,
            vz = B[b + 2] - ez,
            l = Math.hypot(vx, vy, vz) || 1,
            rad = Math.hypot(B[b + 3], B[b + 4], B[b + 5]);
          if ((vx * fx + vy * fy + vz * fz + rad) / l > cone - rad / l) drawn += R[i * 2 + 1] / 3;
        }
      } else {
        const K = it.K,
          nl = K.err.length,
          cnt = (K.cnt ||= new Int32Array(nl)).fill(0);
        for (let i = 0; i < K.n; i++) {
          const c = i * 4,
            s = K.c[c + 3],
            rad = K.r * s,
            vx = K.c[c] - ex,
            vy = K.c[c + 1] - ey,
            vz = K.c[c + 2] - ez,
            l = Math.hypot(vx, vy, vz) || 1e-6,
            d = Math.max(0, l - rad);
          if (d > K.far && !S.full) continue;
          if (l > rad + 0.1 && (vx * fx + vy * fy + vz * fz) / l < cone - rad / l - 0.05) continue;
          const k = pick(S, K.err, 0, nl, (d * sc * K.bias) / (s || 1));
          {
            const o = cnt[k]++ * 16,
              A = K.buf[k];
            for (let j = 0; j < 16; j++) A[o + j] = K.inst[i * 16 + j];
          }
        }
        for (let k = 0; k < nl; k++) {
          const o = K.objs[k];
          if (!o) continue;
          o.instCount = cnt[k];
          if (cnt[k]) r.device.queue.writeBuffer(o.instBuf, 0, K.buf[k], 0, cnt[k] * 16);
          drawn += cnt[k] * K.tris[k];
        }
      }
      it.drawn = drawn;
    }
    st.drawn += it.drawn;
  }
}
