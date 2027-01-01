import { ROOM, SHELL, toRoom, dirToRoom, toWorld } from '../room.js';
import {
  assemble,
  applyWindows,
  fingerprint,
  inside,
  openings,
  outerDoor,
  PAINT_MODULES,
  GEO_MODULES,
} from './build.js';
import * as SH from './shader.js';
import * as RELIEF from '../relief/index.js';
import * as RFL from '../reflect/index.js'; /*reflect*/
import * as CZ from './compact.js'; /*compact*/
import * as SUNL from './sun.js'; /*sunlight*/
import * as PG from '../stream/index.js';

export const params = {
  exposure: { value: 1, min: 0.25, max: 4, label: 'Interior exposure trim' },
  sky: { value: 1, min: 0, max: 3, label: 'Sky light through windows' },
  sun: { value: 1, min: 0, max: 3, label: 'Sun light' },
  bounce: { value: 1, min: 0, max: 3, label: 'Bounced sun light' },
  albedo: { value: 1, min: 0.5, max: 1.6, label: 'Albedo gain' },
  relief: { value: 1, min: 0, max: 3, label: 'Relief strength' },
  roughness: { value: 1, min: 0.4, max: 1.6, label: 'Roughness' },
  sheen: { value: 1, min: 0, max: 2, label: 'Window reflections on surfaces' },
  occlusion: { value: 1, min: 0, max: 1.5, label: 'Material occlusion' },
  exterior: { value: 1, min: 0, max: 2, label: 'Compression of the view outside' },
};

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
const VS = 18;

function undelta(B, w, rows) {
  for (let r = 0; r < rows; r++) {
    const b = r * w,
      e = b + w;
    let acc = B[b];
    for (let i = b + 1; i < e; i++) {
      acc = (acc + B[i]) & 255;
      B[i] = acc;
    }
  }
}

function decodeLight(meta, buf, flat = false) {
  if (meta.v !== 4) throw new Error('old light format');
  const { width: W, height: H, charts: nC, tris, corners, stops, grid: G, fine, halfPlanes: HP } = meta,
    N = W * H;
  let o = 0;
  const charts = new Float32Array(buf, o, nC * 12);
  o += nC * 48;
  const tc = new Int32Array(buf, o, tris);
  o += tris * 4;
  for (let i = 1; i < tris; i++) tc[i] += tc[i - 1];
  const corner = new Int32Array(buf, o, corners * 3);
  o += corners * 12;
  for (let i = 1; i < corner.length; i++) corner[i] += corner[i - 1];
  const lut = (mx) =>
    Float32Array.from({ length: 256 }, (_, q) =>
      q ? Math.max(0, mx * (2 ** ((q / 255 - 1) * stops) - 2 ** -stops)) : 0,
    );
  const sL = lut(meta.skyMax),
    uL = lut(meta.sunMax),
    luts = meta.max.map(lut);
  const gn = G[0] * G[1] * G[2],
    gq = new Uint8Array(buf, o, gn * 37);
  o += gn * 37;
  const grid = new Float32Array(gn * 37);
  for (let i = 0; i < grid.length; i++) {
    const k = i % 37;
    grid[i] = k === 36 ? gq[i] : k % 6 < 3 ? sL[gq[i]] : uL[gq[i]];
  }
  const planes = (w, h, n) => {
    const B = new Uint8Array(buf, o, w * h * n);
    o += w * h * n;
    if (!flat) undelta(B, w, n * h);
    return B;
  };
  const B = planes(W, H, meta.terms),
    C = planes(W >> 1, H >> 1, HP),
    A = planes(W * fine, H * fine, 1),
    V = planes(W, H, 4),
    RV = planes(...meta.refl);
  return { buf, /*sunlight*/ meta, W, H, charts, tc, corner, grid, B, C, A, V, RV, N, luts };
}

function probe(L, p, n, out) {
  const { grid: G, gridLo: lo, gridHi: hi } = L.meta,
    g = L.grid;
  const f = [0, 1, 2].map((k) => ((p[k] + n[k] * 0.15 - lo[k]) / (hi[k] - lo[k])) * G[k] - 0.5),
    b = f.map(Math.floor);
  out.fill(0);
  let ws = 0;
  for (let R = 1; R <= 3 && ws <= 0; R++)
    for (let z = 1 - R; z <= R; z++)
      for (let y = 1 - R; y <= R; y++)
        for (let x = 1 - R; x <= R; x++) {
          const i = b[0] + x,
            j = b[1] + y,
            k = b[2] + z;
          if (i < 0 || j < 0 || k < 0 || i >= G[0] || j >= G[1] || k >= G[2]) continue;
          const o = ((k * G[1] + j) * G[0] + i) * 37;
          if (g[o + 36] < 0.5) continue;
          const w = 1 / (0.1 + (i - f[0]) ** 2 + (j - f[1]) ** 2 + (k - f[2]) ** 2);
          ws += w;
          for (let a = 0; a < 3; a++) {
            const c = n[a],
              fc = o + (a * 2 + (c < 0 ? 1 : 0)) * 6;
            for (let q = 0; q < 6; q++) out[q] += g[fc + q] * c * c * w;
          }
        }
  if (ws > 0) for (let q = 0; q < 6; q++) out[q] /= ws;
  else {
    out[0] = out[1] = out[2] = L.meta.meanSky;
    out[3] = out[4] = out[5] = L.meta.meanSun;
  }
  return out;
}

function tangents(V, I) {
  const nv = V.length / 12,
    T = new Float32Array(nv * 3),
    Bt = new Float32Array(nv * 3);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 12,
      b = I[i + 1] * 12,
      c = I[i + 2] * 12;
    const u1 = V[b + 6] - V[a + 6],
      v1 = V[b + 7] - V[a + 7],
      u2 = V[c + 6] - V[a + 6],
      v2 = V[c + 7] - V[a + 7];
    const d = u1 * v2 - u2 * v1;
    if (Math.abs(d) < 1e-12) continue;
    const r = 1 / d;
    const oa = I[i] * 3,
      ob = I[i + 1] * 3,
      oc = I[i + 2] * 3;
    for (let k = 0; k < 3; k++) {
      const e1 = V[b + k] - V[a + k],
        e2 = V[c + k] - V[a + k];
      const t = (e1 * u2 * 0 + e1 * v2 - e2 * v1) * r,
        bt = (e2 * u1 - e1 * u2) * r;
      T[oa + k] += t;
      Bt[oa + k] -= bt;
      T[ob + k] += t;
      Bt[ob + k] -= bt;
      T[oc + k] += t;
      Bt[oc + k] -= bt;
    }
  }
  const out = new Float32Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    const nx = V[i * 12 + 3],
      ny = V[i * 12 + 4],
      nz = V[i * 12 + 5];
    let tx = T[i * 3],
      ty = T[i * 3 + 1],
      tz = T[i * 3 + 2];
    if (tx * tx + ty * ty + tz * tz < 1e-20) {
      if (Math.abs(ny) < 0.9) {
        tx = 1 * nz - 0 * ny;
        ty = 0 * nx - 0 * nz;
        tz = 0 * ny - 1 * nx;
      } else {
        tx = 1;
        ty = 0;
        tz = 0;
      }
    }
    const d = nx * tx + ny * ty + nz * tz;
    tx = tx - nx * d;
    ty = ty - ny * d;
    tz = tz - nz * d;
    const l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    const s =
      (ny * tz - nz * ty) * Bt[i * 3] + (nz * tx - nx * tz) * Bt[i * 3 + 1] + (nx * ty - ny * tx) * Bt[i * 3 + 2] < 0
        ? -1
        : 1;
    out[i * 4] = tx;
    out[i * 4 + 1] = ty;
    out[i * 4 + 2] = tz;
    out[i * 4 + 3] = s;
  }
  return out;
}

function packLight(L, lm, hl, hd, h1, hc) {
  const { W: LW, H: LH, N, B, C, V } = L,
    HW = LW >> 1,
    HN = N >> 2,
    [A0, A1, A2, A3, A4] = lm;
  const [l0, l1, l2, l3, l4, l5, l6, l7] = hl;
  for (let i = 0, o = 0; i < N; i++, o += 4) {
    A0[o] = l0[B[i]];
    A0[o + 1] = l1[B[N + i]];
    A0[o + 2] = l2[B[2 * N + i]];
    A0[o + 3] = l7[B[7 * N + i]];
    A1[o] = l3[B[3 * N + i]];
    A1[o + 1] = l4[B[4 * N + i]];
    A1[o + 2] = l5[B[5 * N + i]];
    A1[o + 3] = l6[B[6 * N + i]];
    A3[o] = h1[V[i]];
    A3[o + 1] = h1[V[N + i]];
    A3[o + 2] = h1[V[2 * N + i]];
    A3[o + 3] = h1[V[3 * N + i]];
  }
  for (let y = 0; y < LH; y++)
    for (let x = 0; x < LW; x++) {
      const o = (y * LW + x) * 4,
        h = (y >> 1) * HW + (x >> 1);
      A2[o] = hd[C[4 * HN + h]];
      A2[o + 1] = hd[C[5 * HN + h]];
      A2[o + 2] = hd[C[6 * HN + h]];
      A4[o] = hc[C[2 * HN + h]];
      A4[o + 1] = hc[C[3 * HN + h]];
      A4[o + 2] = hc[C[h]];
      A4[o + 3] = hc[C[HN + h]];
    }
}

function chartMesh(m, tan, isGlass, L, anyUV, tri) {
  const V = m.V,
    I = m.I,
    nv = V.length / 12,
    LW = L.W,
    LH = L.H,
    C = L.charts,
    hw = LW >> 1,
    svRow = L.meta.svBase / LW;
  const idx = new Uint32Array(I.length),
    owner = new Int32Array(nv).fill(-2),
    slot = new Int32Array(nv),
    remap = new Map();
  const first = new Int32Array(nv).fill(-1),
    firstSlot = new Int32Array(nv);
  let out = new Float32Array(Math.min(I.length, nv + (nv >> 2) + 16) * VS),
    count = 0;
  const emit = (v, u, w) => {
    if ((count + 1) * VS > out.length) {
      const g = new Float32Array(out.length * 2 + VS * 16);
      g.set(out);
      out = g;
    }
    const a = v * 12,
      o = count * VS,
      t = v * 4;
    for (let j = 0; j < 12; j++) out[o + j] = V[a + j];
    out[o + 12] = tan[t];
    out[o + 13] = tan[t + 1];
    out[o + 14] = tan[t + 2];
    out[o + 15] = tan[t + 3];
    out[o + 16] = u;
    out[o + 17] = w;
    return count++;
  };
  for (let i = 0; i < I.length; i += 3) {
    const c = isGlass ? -1 : L.tc[tri++];
    for (let k = 0; k < 3; k++) {
      const v = I[i + k];
      if (c <= -2) {
        const s = L.corner[(-2 - c) * 3 + k];
        let q;
        if (first[v] === s) q = firstSlot[v];
        else {
          const key = -(v * 262144 + s) - 1;
          q = first[v] < 0 ? undefined : remap.get(key);
          if (q === undefined) {
            const y = svRow + Math.floor(s / hw) * 2;
            q = emit(v, -((s % hw) * 2 + 1) / LW, (y + 1) / LH);
            if (first[v] < 0 && s >= 0) {
              first[v] = s;
              firstSlot[v] = q;
            } else remap.set(key, q);
          }
        }
        idx[i + k] = q;
        continue;
      }
      if (owner[v] === c) {
        idx[i + k] = slot[v];
        continue;
      }
      const key = v * 65536 + c + 1;
      let s = owner[v] === -2 ? undefined : remap.get(key);
      if (s === undefined) {
        let u = anyUV[0],
          w = anyUV[1];
        if (c >= 0) {
          const o = c * 12,
            a = v * 12,
            x = V[a],
            y = V[a + 1],
            z = V[a + 2],
            sc = C[o + 8];
          const wh = C[o + 11],
            cw = Math.floor(wh / 8192),
            ch = wh - cw * 8192;
          u =
            Math.min(
              C[o + 9] + cw + 0.4,
              Math.max(C[o + 9] - 0.4, (C[o] * x + C[o + 1] * y + C[o + 2] * z) * sc + C[o + 3]),
            ) / LW;
          w =
            Math.min(
              C[o + 10] + ch + 0.4,
              Math.max(C[o + 10] - 0.4, (C[o + 4] * x + C[o + 5] * y + C[o + 6] * z) * sc + C[o + 7]),
            ) / LH;
        } else if (m.backing) {
          u = 0;
          w = 0;
        }
        s = emit(v, u, w);
        if (owner[v] === -2) {
          owner[v] = c;
          slot[v] = s;
        } else remap.set(key, s);
      }
      idx[i + k] = s;
    }
  }
  return { V: out.subarray(0, count * VS), I: idx, m };
}

export async function init(ctx, man, look) {
  const t0 = performance.now(),
    dev = ctx.device,
    opt = ctx.options?.interior || {};
  const T = ctx.textures;
  if (man.windows) applyWindows(man.windows);
  const geoP = Promise.all(
    Object.entries(man.geo || {}).map(async ([m, g]) => {
      try {
        const [json, bin] = await Promise.all([g.json ? g.json : ctx.loadJSON(g.scene), ctx.load(g.bin)]);
        return [m, { json, bin: CZ.isPacked(bin) ? CZ.unpackMesh(bin) : bin }];
      } catch (e) {
        ctx.warn(`${m}: ${e.message}`);
        return [m, null];
      }
    }),
  );
  const lightP = man.light
    ? Promise.all([ctx.loadJSON(man.light + '.json'), ctx.load(man.light + '.bin')])
        .then(([m, b]) => (CZ.isPacked(b) ? { packed: [m, b] } : decodeLight(m, b)))
        .catch((e) => {
          ctx.warn('light: ' + e.message);
          return null;
        })
    : Promise.resolve(null);
  const sets = new Map();
  const loadSet = (M) => {
    if (!M.color && !M.normal && !M.orm && !M.height) return null;
    const key = [M.color, M.normal, M.orm, M.height, M.alphaMap, M.repeat, M.kind, M.depth].join('|');
    if (sets.has(key)) return sets.get(key);
    const s = { albedo: M.color || [1, 1, 1], roughness: 1, ao: 1, metal: 0, wrap: M.repeat ? 'repeat' : 'clamp' };
    if (M.normal) {
      s.normal = M.normal;
      if (M.flipGreen) s.flipGreen = true;
    }
    if (M.height) {
      s.height = M.height;
      s.sizeM = M.size;
      s.depthM = M.depth;
    }
    if (M.orm) {
      s.ao = { src: M.orm, channel: 'r' };
      s.roughness = { src: M.orm, channel: 'g' };
      if (!M.surface) s.metal = { src: M.orm, channel: 'b' };
    }
    if (M.kind === 'cutout') {
      s.cutoff = M.cutoff;
      if (M.alphaMap) s.alpha = M.alphaMap;
    }
    const p = (
      T
        ? T.loadSet(man.compact?.sets?.[key] || s, { clamp: !M.repeat, quality: 1, label: M.key })
        : Promise.reject(new Error('no ctx.textures'))
    ).catch((e) => {
      ctx.warn(`textures of ${M.key}: ${e.message}`);
      return null;
    });
    sets.set(key, p);
    return p;
  };
  if (man.paint)
    for (const M of assemble({ paint: man.paint, geo: {}, means: man.means, options: { standins: false } }).materials)
      loadSet(M);
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    FR = GPUShaderStage.FRAGMENT;
  const G = {
    origin: toWorld([0, 0, 0]),
    c: Math.cos(SHELL.rotY),
    s: Math.sin(SHELL.rotY),
    room: [ROOM.hw, ROOM.ceil, ROOM.hl],
    porchZ: ROOM.porch.z0,
    porch: [ROOM.porch.hw, ROOM.porch.z1, ROOM.porch.ridge],
    wall: ROOM.wall,
  };
  const plain = SH.opaque(G),
    rfB = man.light ? RFL.begin(ctx, plain) : null;
  const L1 = dev.createBindGroupLayout({
    entries: RELIEF.layout([
      { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
      { binding: 1, visibility: VF, texture: { viewDimension: '2d-array' } },
      { binding: 2, visibility: FR, texture: { sampleType: 'depth' } },
      { binding: 3, visibility: FR, sampler: { type: 'comparison' } },
      { binding: 4, visibility: FR, sampler: {} },
      { binding: 5, visibility: FR, sampler: {} },
      { binding: 6, visibility: VF, texture: {} },
      { binding: 7, visibility: FR, texture: { viewDimension: '2d-array' } },
      ...SUNL.layout(),
      ...(rfB ? RFL.layout() : []),
    ]),
  });
  const L2 = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: FR, buffer: { type: 'uniform' } },
      ...[1, 2, 3].map((binding) => ({ binding, visibility: FR, texture: {} })),
    ],
  });
  const attr = (shaderLocation, offset, format) => ({ shaderLocation, offset: offset * 4, format });
  const buffers = [
    {
      arrayStride: VS * 4,
      attributes: [
        attr(0, 0, 'float32x3'),
        attr(1, 3, 'float32x3'),
        attr(2, 6, 'float32x2'),
        attr(3, 8, 'float32x4'),
        attr(4, 12, 'float32x4'),
        attr(5, 16, 'float32x2'),
      ],
    },
  ];
  const base = { shadow: false, reflect: false, bake: false, contactClass: 'solid', buffers, cull: 'none' };
  const opq = {
    ...base,
    label: 'room',
    code: rfB ? rfB.code : plain,
    ...(rfB && { fallbackCode: plain }),
    layouts: [L1, L2],
    order: -10,
  };
  const gls = {
    ...base,
    label: 'panes',
    code: SH.glass(G),
    layouts: [L1],
    pass: 'transparent',
    blend: 'premultiplied',
  };
  const pgB = PG.begin(ctx, opq, JSON.stringify(man.geo || {}).includes('"cutout"'));
  const pipesP = Promise.all([pgB ? null : ctx.pipeline(opq), ctx.pipeline(gls)]);
  pipesP.catch(() => {});
  const geo = Object.fromEntries((await geoP).filter((g) => g[1]));
  const scene = assemble({
    paint: man.paint,
    geo,
    means: man.means,
    options: { standins: opt.standins, skip: opt.skip },
  });
  for (const w of scene.warnings.slice(0, 5)) ctx.warn(w);
  const setP = scene.materials.map(loadSet);
  let L = await lightP;
  if (L?.packed) {
    try {
      const u = await CZ.unpackLight(L.packed[0], L.packed[1], scene, undefined, true);
      L = decodeLight(L.packed[0], u.buf, u.flat);
      L.fp = u.fp;
      L.contact = u.contact;
    } catch (e) {
      ctx.warn('light: ' + e.message);
      L = null;
    }
  }
  const fresh = !!L && L.meta.fingerprint === CZ.sameGeometry(fingerprint(scene), L);
  if (L && !fresh) ctx.warn('baked light is stale for this geometry; using coarse probes');
  let LW, LH, lm, aoTex;
  const half = ctx.toHalf;
  if (fresh) {
    LW = L.W;
    LH = L.H;
    const N = L.N;
    lm = [0, 1, 2, 3, 4].map(() => new Uint16Array(N * 4));
    const hd = Uint16Array.from({ length: 256 }, (_, q) => half(q / 127.5 - 1)),
      h1 = Uint16Array.from({ length: 256 }, (_, q) => half(q / 255));
    const hc = Uint16Array.from({ length: 256 }, (_, q) => half(q / 127.5));
    const hl = L.luts.map((l) => Uint16Array.from(l, (v) => half(v)));
    packLight(L, lm, hl, hd, h1, hc);
    const K = L.meta.fine;
    aoTex = dev.createTexture({
      size: [LW * K, LH * K],
      format: 'r8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    dev.queue.writeTexture({ texture: aoTex }, L.A, { bytesPerRow: LW * K }, [LW * K, LH * K]);
  } else {
    let nv = 0;
    for (const m of scene.meshes) nv += m.V.length / 12;
    LW = 1024;
    LH = Math.max(4, Math.ceil(nv / LW) + 1);
    lm = [0, 1, 2, 3, 4].map(() => new Uint16Array(LW * LH * 4));
    aoTex = dev.createTexture({
      size: [1, 1],
      format: 'r8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    dev.queue.writeTexture({ texture: aoTex }, new Uint8Array([255]), { bytesPerRow: 1 }, [1, 1]);
  }
  let fbN = 0;
  const pr = new Float32Array(6);
  const fbTexel = (p, n) => {
    if (L) probe(L, p, n, pr);
    else {
      pr.fill(0);
      pr[0] = pr[1] = pr[2] = 0.012;
      pr[3] = pr[4] = pr[5] = 0.0015;
    }
    const i = fbN++,
      o = i * 4;
    const pl = (0.2126 * pr[0] + 0.7152 * pr[1] + 0.0722 * pr[2]) / 3;
    for (let k = 0; k < 3; k++) {
      lm[0][o + k] = half(pl * 0.6);
      lm[1][o + k] = half(pl * 0.4);
      lm[2][o + k] = half(n[k] * 0.6);
      lm[3][o + k] = half(0.4);
    }
    lm[2][o + 3] = half(0.7);
    for (let k = 0; k < 4; k++) lm[4][o + k] = half(1);
    lm[1][o + 3] = half(Math.min(pr[4], L ? L.meta.meanSun * 4 : 1));
    return [-((i % LW) + 0.5) / LW, (Math.floor(i / LW) + 0.5) / LH];
  };
  const byMat = new Map();
  let tri = 0;
  const glassList = [];
  let anyUV = [0.5, 0.5];
  if (fresh) {
    for (let c = 0; c < L.meta.charts; c++) {
      const wh = L.charts[c * 12 + 11],
        w = Math.floor(wh / 8192),
        h = wh - w * 8192;
      if (w > 20 && h > 20) {
        anyUV = [(L.charts[c * 12 + 9] + w / 2) / LW, (L.charts[c * 12 + 10] + h / 2) / LH];
      }
    }
  }
  for (const m of scene.meshes) {
    const M = scene.materials[m.mat],
      nv = m.V.length / 12,
      tan = tangents(m.V, m.I);
    const isGlass = M.kind === 'glass';
    let e;
    if (!fresh) {
      const out = new Float32Array(nv * VS);
      for (let v = 0; v < nv; v++) {
        const a = v * 12,
          o = v * VS;
        out.set(m.V.subarray(a, a + 12), o);
        out.set(tan.subarray(v * 4, v * 4 + 4), o + 12);
        const uv = fbTexel([m.V[a], m.V[a + 1], m.V[a + 2]], [m.V[a + 3], m.V[a + 4], m.V[a + 5]]);
        out[o + 16] = uv[0];
        out[o + 17] = uv[1];
      }
      e = { V: out, I: m.I, m };
    } else {
      e = chartMesh(m, tan, isGlass, L, anyUV, tri);
      if (!isGlass) tri += Math.ceil(m.I.length / 3);
    }
    const gk = m.mat * 2 + (!m.backing && (M.floor ?? /floor|dais/i.test(m.group || m.name)) ? 1 : 0);
    if (isGlass) glassList.push(e);
    else {
      if (!byMat.has(gk)) byMat.set(gk, []);
      byMat.get(gk).push(e);
    }
  }
  const card = new Float32Array(3 * VS);
  [
    [-1, -1],
    [3, -1],
    [-1, 3],
  ].forEach(([x, y], i) => card.set([x, y, 0, 0, 0, 1, 0, 0, 1, 1, 1, -1], i * VS));
  let nV = 3,
    nI = 3;
  for (const l of [...byMat.values(), glassList])
    for (const e of l) {
      nV += e.V.length / VS;
      nI += e.I.length;
    }
  let VB = new Float32Array(nV * VS),
    IB = new Uint32Array(nI);
  const draws = [];
  let v0 = 0,
    i0 = 0;
  const put = (l) => {
    const s = i0;
    for (const e of l) {
      VB.set(e.V, v0 * VS);
      for (let i = 0; i < e.I.length; i++) IB[i0 + i] = e.I[i] + v0;
      i0 += e.I.length;
      v0 += e.V.length / VS;
    }
    return [s, i0 - s];
  };
  const rank = (k) => {
    const M = scene.materials[k >> 1];
    return M.backing ? 2 : M.surface ? 1 : 0;
  };
  for (const k of [...byMat.keys()].sort((a, b) => rank(a) - rank(b)))
    draws.push({ mat: k >> 1, floor: k & 1, range: put(byMat.get(k)) });
  const nOpaque = i0,
    cardRange = put([{ V: card, I: [0, 1, 2] }]),
    glassRange = put(glassList);
  const vb = ctx.buffer(VB, 'vertex'),
    ib = ctx.buffer(IB, 'index');
  if (fresh) RELIEF.collect(ctx, scene, draws, byMat, IB);
  const lmTex = ctx.texture({ width: LW, height: LH, layers: 5, format: 'rgba16float', label: 'interior.light' });
  lm.forEach((d, l) =>
    dev.queue.writeTexture({ texture: lmTex, origin: [0, 0, l] }, d, { bytesPerRow: LW * 8, rowsPerImage: LH }, [
      LW,
      LH,
      1,
    ]),
  );
  const [RW, RH] = fresh ? L.meta.refl : [1, 1],
    rvN = RW * RH,
    rvD = new Uint8Array(rvN * 24).fill(128);
  if (fresh)
    for (let c = 0; c < 24; c++)
      for (let i = 0; i < rvN; i++) rvD[((c >> 2) * rvN + i) * 4 + (c & 3)] = L.RV[c * rvN + i];
  const rvTex = dev.createTexture({
    size: [RW, RH, 6],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  dev.queue.writeTexture({ texture: rvTex }, rvD, { bytesPerRow: RW * 4, rowsPerImage: RH }, [RW, RH, 6]);
  const SM = 2048;
  const smTex = dev.createTexture({
    size: [SM, SM],
    format: 'depth32float',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  });
  const smU = ctx.buffer(64, 'uniform');
  const smMod = dev.createShaderModule({ code: SH.SHADOW });
  const smPipe = await dev.createRenderPipelineAsync({
    layout: 'auto',
    vertex: {
      module: smMod,
      entryPoint: 'vs',
      buffers: [{ arrayStride: VS * 4, attributes: [attr(0, 0, 'float32x3')] }],
    },
    primitive: { cullMode: 'none' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
  });
  const smBG = dev.createBindGroup({
    layout: smPipe.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: smU } }],
  });
  const U = new Float32Array(156),
    ubo = ctx.buffer(U.byteLength, 'uniform');
  const ops = openings();
  const castSun = (dirW) => {
    const s = norm(dirToRoom(Array.from(dirW).slice(0, 3)));
    const lit = ops.filter((O) => dot(O.n, s) < -0.05);
    U.set([...s, lit.length ? 1 : 0], 16);
    if (!lit.length) return;
    const f = s.map((v) => -v),
      r = norm(cross(f, [0, 1, 0])),
      u = cross(r, f);
    let x0 = 1e9,
      x1 = -1e9,
      y0 = 1e9,
      y1 = -1e9,
      z0 = 1e9;
    for (const O of lit)
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          for (const d of [0, ROOM.wall + 0.1]) {
            const p = O.at(a * (O.hw + 0.05), b * (O.hh + 0.05), d);
            const x = dot(p, r),
              y = dot(p, u),
              z = dot(p, f);
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
            z0 = Math.min(z0, z);
          }
    const ext = Math.max(x1 - x0, y1 - y0),
      cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2,
      range = 14;
    z0 -= 0.5;
    const k = 2 / ext,
      M4 = new Float32Array(16);
    for (let c = 0; c < 3; c++) {
      M4[c * 4] = r[c] * k;
      M4[c * 4 + 1] = u[c] * k;
      M4[c * 4 + 2] = f[c] / range;
    }
    M4[12] = -cx * k;
    M4[13] = -cy * k;
    M4[14] = -z0 / range;
    M4[15] = 1;
    U.set(M4, 0);
    U.set([1 / SM, ext, range, 1.3], 20);
    dev.queue.writeBuffer(smU, 0, M4);
    ctx.submit((enc) => {
      const p = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: smTex.createView(),
          depthClearValue: 1,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
      p.setPipeline(smPipe);
      p.setBindGroup(0, smBG);
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      p.drawIndexed(nOpaque);
      p.end();
    });
  };
  castSun(ctx.sun.dir);
  const flightSun = (Array.isArray(ctx.suns) && ctx.suns[0]?.dir) || ctx.sun.dir;
  if (fresh && L.meta.sun && dot(norm(L.meta.sun), norm(dirToRoom(Array.from(flightSun).slice(0, 3)))) < 0.999)
    ctx.warn('light was baked for another sun');
  [...ops.slice(0, 3), outerDoor()].forEach((O, k) => {
    U.set(
      [...O.at(0, 0, O.depth ? 0.06 : ROOM.glassDepth), O.hw, ...O.r, O.hh, ...O.n, O.depth ? 1 : 0.85],
      32 + k * 12,
    );
    const wc = L?.meta.win?.[k] || [0.6, 0.6, 0.6, 0.03];
    U.set([wc[0], wc[1], wc[2], L?.meta.sky?.gain?.[k] ?? 1], 80 + k * 4);
  });
  const smp = (mode) =>
    dev.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: mode,
      addressModeV: mode,
      maxAnisotropy: 16,
    });
  const SLH = await SUNL.create(ctx, fresh ? L : null, ROOM.windows);
  const RFH = await RFL.create(ctx, rfB, rvTex, fresh, SLH);
  const BG1 = dev.createBindGroup(
    RELIEF.bind({
      layout: L1,
      entries: [
        { buffer: ubo },
        lmTex.createView({ dimension: '2d-array' }),
        smTex.createView(),
        dev.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' }),
        smp('clamp-to-edge'),
        smp('repeat'),
        aoTex.createView(),
        RFH ? RFH.sheen : rvTex.createView({ dimension: '2d-array' }),
        ...SLH.resources,
      ]
        .map((resource, binding) => ({ binding, resource }))
        .concat(RFH ? RFH.entries : []),
    }),
  );
  const loaded = await Promise.all(setP);
  const px = (c) => ctx.texture({ width: 1, height: 1, data: new Uint8Array(c) }).createView();
  const white = px([255, 255, 255, 255]),
    flat = px([128, 128, 255, 255]),
    dat = px([255, 255, 0, 0]);
  let texBytes = 0;
  const seen = new Set();
  for (const d of draws) {
    const M = scene.materials[d.mat],
      S = loaded[d.mat];
    if (S && !seen.has(S)) {
      seen.add(S);
      texBytes += S.bytes || 0;
    }
    const alb = S || !M.color ? M.albedo : M.mean;
    const rough = S && M.orm ? (M.roughScale ?? 1) : M.roughness;
    const em = Array.isArray(M.emission) ? M.emission : [0, 0, 0];
    const a = new Float32Array([
      ...alb,
      M.cutoff ?? 0.5,
      rough,
      M.metal || 0,
      M.normalStrength ?? 1,
      M.sheen || 0,
      S ? 1 : 0,
      M.repeat ? 1 : 0,
      M.kind === 'cutout' ? 1 : 0,
      M.specular ?? 0.04,
      M.boards?.[0] || 0,
      M.boards?.[1] || 0,
      M.orm && !M.surface && !/bc5|rg8/.test(S?.data?.format || '') ? 1 : 0,
      M.painted ? 1 : 0,
      ...em,
      d.floor,
      /^(pews|benches)$/.test(M.group || '') ? 1 : 0,
      M.key?.startsWith('floor:')
        ? 0.8
        : M.surface
          ? M.depth < 0.008
            ? 1.6
            : 1.2
          : M.key?.startsWith('wood:')
            ? 2.2
            : 0.8,
      lum(M.mean || alb),
      S && M.orm ? (M.meanRoughness || 0.65) * rough : rough,
    ]);
    d.bg = dev.createBindGroup({
      layout: L2,
      entries: [
        { buffer: ctx.buffer(a, 'uniform') },
        S ? S.color.view : white,
        S ? S.normal.view : flat,
        S ? S.data.view : dat,
      ].map((resource, binding) => ({ binding, resource })),
    });
  }
  let pg = null;
  if (pgB && !scene.materials.some((M) => M.kind === 'cutout')) {
    let C = null;
    try {
      C = PG.collect(scene, draws, byMat, nV);
    } catch (e) {
      ctx.warn('pages: ' + e.message);
    }
    pg = await PG.attach(ctx, pgB, C, { loaded, IB, vb, ib, count: nOpaque });
  }
  const [pO0, pG] = await pipesP,
    pO = pg ? pg.pipelines : pO0 || (await ctx.pipeline(opq));
  const vis = (v) => v.kind === 'main' && on;
  let on = false,
    still = null;
  const dO = ctx.addDraw({
    ...(pg ? pg.desc : opq),
    pipelines: pO,
    bindGroups: [BG1],
    visible: vis,
    draw(p) {
      if (pg) pg.bind(p);
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      for (const d of draws) {
        p.setBindGroup(2, d.bg);
        p.drawIndexed(d.range[1], 1, d.range[0]);
      }
    },
  });
  const dG = ctx.addDraw({
    ...gls,
    pipelines: pG,
    bindGroups: [BG1],
    visible: vis,
    draw(p) {
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      if (!dbg) p.drawIndexed(cardRange[1], 1, cardRange[0]);
      if (glassRange[1]) p.drawIndexed(glassRange[1], 1, glassRange[0]);
    },
  });
  dO.enabled = false;
  dG.enabled = false;
  const SHADE = {
    src: [1, 1, 1, 1],
    srcTint: [
      [1, 1, 1],
      [1, 1, 1],
      [1, 1, 1],
      [1, 1, 1],
    ],
    skyHue: 0,
    bounce: 1,
    sunBounce: 1,
    warm: [1, 1, 1],
    chroma: 1,
    sunChroma: 1,
    sunWarm: [1.15, 1, 0.8],
    shoulder: 2.6,
    soft: 2.2,
    contrast: 1,
    pivot: 1,
    toe: 0,
    lift: 0,
    knee: 8,
    roll: 3,
    rollAt: 0.8,
    relief: 1.6,
    contact: 1,
    contactDirect: 0.5,
    sheen: 0.5,
    other: 1,
    gloss: 0.65,
    aniso: 1.6,
    ambFloor: 0.5,
    sheenBump: 0.3,
    board: 1.2,
    lean: 3,
    wear: 1.2,
    extRef: 0.25,
    extLevel: 2.3,
    extSat: 0.65,
    extContrast: 0.6,
    extTint: [0.97, 1, 1.05],
    glow: 0.025,
    glowSize: 0.008,
    ...look.shade,
  };
  const skyCol = Array.from(ctx.sky.color).slice(0, 3),
    sunCol = Array.from(ctx.sun.color).slice(0, 3);
  const mD = L ? L.meta.meanDirect : 0.006,
    mI = L ? L.meta.meanIndirect : 0.003,
    mU = L ? L.meta.meanSun : 0.0015;
  const hostBase = ctx.exposure || 0.7;
  const shade = { ...SHADE, ...(opt.shade || {}) };
  let baseLook = { ...look.base },
    level,
    pre,
    trimK = look.trim ?? 1,
    target = look.target ?? 0.4;
  const levelOf = () => (mD + mI) * lum(skyCol) + mU * lum(sunCol);
  const solve = () => {
    level = levelOf();
    const want = (target / Math.max(level, 1e-4) / hostBase) * trimK;
    pre = Math.max(1, want / (look.split ?? 32));
    baseLook.exposure = want / pre;
  };
  solve();
  const perCam = (look.cams || []).map((c) => {
    const w = toWorld(c.position),
      t = toWorld(c.target || c.position);
    return { ...c, w, f: norm([t[0] - w[0], t[1] - w[1], t[2] - w[2]]) };
  });
  let over = { ...(opt.look || {}) },
    overShade = {},
    freeLook = false;
  const stillAt = (position, cam) => {
    if (freeLook || (cam && (cam.shotIndex !== undefined || cam.interiorMove === true))) return null;
    for (const c of perCam) {
      if (Math.hypot(c.w[0] - position[0], c.w[1] - position[1], c.w[2] - position[2]) > 0.02) continue;
      if (cam?.fwd && c.target && dot(c.f, cam.fwd) < 0.9999) continue;
      return c;
    }
    return null;
  };
  const stateAt = (position, cam) => {
    const p = toRoom(position);
    if (!inside(p)) return null;
    const o = { ...baseLook },
      sh = shade;
    let trim = 1;
    const c = stillAt(position, cam);
    if (c) trim = c.look.trim ?? 1;
    const { trim: t, ...rest } = over;
    Object.assign(o, rest);
    if (t !== undefined) trim = t;
    o.exposure = Math.min(64, Math.max(1, o.exposure));
    o.exterior = 0;
    return { o, trim, sh: { ...sh, ...overShade }, still: c?.name || null };
  };
  const lookAt = (position, cam) => stateAt(position, cam)?.o || null;
  const fl = SHELL.floor,
    P = ROOM.porch,
    g = ROOM.wall;
  const room = {
    origin: SHELL.origin.slice(),
    rotY: SHELL.rotY,
    boxes: [
      { min: [-ROOM.hw - g, fl - 0.15, -ROOM.hl - g], max: [ROOM.hw + g, fl + ROOM.ceil + 0.2, ROOM.hl + g] },
      { min: [-P.hw - 0.12, fl - 0.15, P.z0 - 0.05], max: [P.hw + 0.12, fl + P.ridge + 0.1, P.z1 + 0.12] },
    ],
  };
  const DBG = {
    contact: 13,
    albedo: 1,
    normal: 2,
    lighting: 3,
    sky: 4,
    sun: 5,
    roughness: 6,
    sheen: 7,
    ao: 8,
    bounce: 9,
    door: 10,
    relief: 11,
    vis: 12,
    diffuse: 14,
  };
  let dbg = DBG[opt.debug] || 0;
  let fallback = false,
    shell = null,
    shellOpen = false,
    wasOn = false,
    chapel = null,
    looked = false;
  const findShell = () => {
    looked = true;
    shell = null;
    chapel = null;
    try {
      const b = ctx.get?.('buildings'),
        c = ctx.get?.('buildings.chapel');
      if (c && typeof c === 'object') chapel = c;
      if (typeof b?.setChapelOpen === 'function') shell = (v) => b.setChapelOpen(v);
      else if (typeof c?.setOpen === 'function') shell = (v) => c.setOpen(v);
      if (chapel?.origin && Math.hypot(...chapel.origin.map((v, i) => v - SHELL.origin[i])) > 0.1)
        ctx.warn(`chapel shell stands at ${chapel.origin}, expected ${SHELL.origin}`);
    } catch (e) {
      ctx.warn('chapel shell: ' + e.message);
    }
  };
  const setShell = (v) => {
    if (v === wasOn) return;
    wasOn = v;
    if (!looked || (v && !shell)) findShell();
    let r = false;
    try {
      if (shell) {
        r = shell(v);
        if (r === undefined) r = chapel ? chapel.open !== false : true;
      }
    } catch (e) {
      ctx.warn('setChapelOpen: ' + e.message);
      r = false;
    }
    shellOpen = v && !!r;
  };
  const hasShell = () => !!(ctx.has?.('buildings') || ctx.has?.('hero'));
  if (L) L = { meta: L.meta };
  lm = VB = IB = null;
  for (const m of scene.meshes) m.V = m.I = null;
  const loadMs = Math.round(performance.now() - t0);
  const api = {
    lookAt,
    room,
    ready() {
      findShell();
    },
    tune(t = {}) {
      over = { ...(t.look || {}) };
      overShade = { ...(t.shade || {}) };
      dbg = DBG[t.debug] || 0;
      freeLook = !!t.free;
      if (t.target) {
        target = t.target;
        solve();
      }
    },
    ...(pg && { pages: pg, prepare: (cam, t, f) => (opt.off === true ? undefined : pg.prepare(cam, t, f)) }),
    update(F, enc) {
      const st = stateAt(F.camPos, F.cam);
      on = !!st && opt.off !== true;
      still = st?.still || null;
      if (pg) pg.update(F, enc, on);
      dO.enabled = on;
      dG.enabled = on;
      setShell(on);
      if (!on) {
        RFH?.off();
        return;
      }
      const lk = st.o,
        S = st.sh;
      const hostK = F.exposure / ((F.params && F.params['post.exposure']) || hostBase);
      fallback = F.interior === undefined ? lk.exposure > 2 && hostK < 1.9 : !F.interior;
      const g = (fallback ? lk.exposure / hostK : 1) * pre * st.trim * (ctx.params.exposure ?? 1);
      U.set([g, F.exposure, shellOpen || !hasShell() ? 0 : 1, dbg], 24);
      U.set([level, S.pivot, S.contrast, SLH.ok ? 1 : 0], 28);
      U[23] = S.soft;
      const tint = (c, t) => {
        const l = lum(c),
          tl = lum(t);
        return c.map((v, i) => (l / Math.max(v, 1e-6)) * (t[i] / tl));
      };
      const unit = (t) => {
        const l = lum(t);
        return t.map((v) => v / l);
      };
      const sl = lum(skyCol),
        cool = Math.log(skyCol[2] / skyCol[0]) * S.skyHue,
        hue = unit([Math.exp(-cool / 2), 1, Math.exp(cool / 2)]);
      for (let k = 0; k < 4; k++)
        U.set([...unit(S.srcTint[k] || [1, 1, 1]).map((v, i) => v * hue[i] * sl * (S.src[k] ?? 1)), 0], 96 + k * 4);
      U.set([...tint(sunCol, S.warm), S.bounce], 112);
      U.set([...tint(sunCol, S.sunWarm), S.shoulder], 116);
      U.set([S.lift, Math.min(2.5, Math.max(0.5, S.sunBounce)), S.knee, S.chroma], 120);
      U.set([S.relief, S.contact, S.contactDirect, S.sunChroma], 124);
      U.set([S.sheen, S.other, S.gloss, S.ambFloor], 128);
      U.set([S.sheenBump, S.board, S.lean, S.aniso], 132);
      RFH?.update(F, S, U);
      U.set([S.extRef, S.extLevel / 2 ** (2 * ((ctx.params.exterior ?? 1) - 1)), S.extSat, S.glow], 136);
      U.set([...S.extTint, S.extContrast], 140);
      U.set([lk.contrast ?? 1.05, fallback ? 1 : 0, S.glowSize, 0], 144);
      U.set([S.wear, S.toe, S.roll, S.rollAt], 148);
      U.set(L?.meta.sky?.prof || [0.5, 1.5, 0.15, 1], 152);
      dev.queue.writeBuffer(ubo, 0, U);
      SLH.update(S, U);
    },
    async setSun(s) {
      castSun(s.dir || s);
    },
    stats: () => ({
      ...(pg && { pages: pg.stats() }),
      sunlight: SLH.stats(),
      loadMs,
      tris: nI / 3,
      draws: draws.length,
      texMB: +(texBytes / 1048576).toFixed(1),
      light: fresh ? L.meta.quality : 'fallback',
      exposure: +baseLook.exposure.toFixed(1),
      preGain: +pre.toFixed(2),
      level,
      still,
      fallback,
      shellOpen,
      shell: chapel ? 'chapel' : shell ? 'switch' : 'none',
      standins: scene.missing,
      modules: man.versions,
    }),
    dispose() {
      pg?.dispose();
      SLH.dispose();
      setShell(false);
      dO.remove();
      dG.remove();
      vb.destroy();
      ib.destroy();
      lmTex.destroy();
      aoTex.destroy();
      rvTex.destroy();
      smTex.destroy();
    },
  };
  if (opt.tune) globalThis.interiorTune = api;
  return api;
}
