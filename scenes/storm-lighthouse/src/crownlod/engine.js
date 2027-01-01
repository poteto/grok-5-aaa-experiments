import { unpackU8 } from '../engine/zstd.js';

import { createBuffer, storageBuffer, uniformBuffer } from '../engine/gpu.js';
import { layout, bg, pipeC, pipeR, toHalf } from '../station/surface/util.js';
import { GEO_WGSL } from '../stonefx/geology.js';
import { lodControl, LOD_WGSL } from '../lodcore/control.js';
import { filmShot } from '../lodcore/onpath.js';
import { COMMON_WGSL, AMP } from './common.js';
import { prepare, fields, readFields, cluster, stitch } from './mesh.js';
import { filmCameras, visibility, makeView } from './views.js';
import * as SH from './shaders.js';
import CFG from './config.js';
import rock from './rock.js';
import turf from './turf.js';
import light from './light.js';

const GF = ['rgba16float', 'rg32float', 'rgba8unorm', 'rgba8unorm', 'rg16float'];
const u8 = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
const nvOf = (L) => {
  const S = 1 << L;
  return ((S + 1) * (S + 2)) / 2;
};
const oct = (x, y, z) => {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let a = x / s,
    b = y / s;
  if (z < 0) {
    const A = (1 - Math.abs(b)) * (a >= 0 ? 1 : -1),
      B = (1 - Math.abs(a)) * (b >= 0 ? 1 : -1);
    a = A;
    b = B;
  }
  return ((Math.round(a * 32767) & 0xffff) | ((Math.round(b * 32767) & 0xffff) << 16)) >>> 0;
};
const decl = (res, g) =>
  res
    .map(
      (r, i) =>
        `@group(${g}) @binding(${i}) ` +
        (r.type === 'u'
          ? `var<uniform> ${r.name}: ${r.wgsl};`
          : r.type === 's'
            ? `var<storage, read> ${r.name}: ${r.wgsl};`
            : `var ${r.name}: ${r.wgsl};`) +
        '\n',
    )
    .join('');
const disp = (p, n) => {
  const g = Math.ceil(n / 64);
  if (g > 0) p.dispatchWorkgroups(Math.min(g, 32768), Math.ceil(g / 32768));
};
async function readBack(d, buf, size) {
  const rb = d.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
    e = d.createCommandEncoder();
  e.copyBufferToBuffer(buf, 0, rb, 0, size);
  d.queue.submit([e.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const o = rb.getMappedRange().slice(0);
  rb.destroy();
  return o;
}

export const KNOBS = {
  clodOn: 1,
  clodK: 1,
  clodGain: 1,
  clodSlide: 1,
  clodFp: 1,
  clodDbg: 0,
  clodDbgG: 0,
  clodSc: 1,
  clodErr: -1,
  clodCheap: CFG.cheap ? 1 : 0,
  clodOld: CFG.oldRelief ?? 0.5,
  clodEdge: CFG.turfEdge ?? 1,
  ...(light.knobs || {}),
};
if (CFG.strength != null) KNOBS.llRock = (KNOBS.llRock ?? 1) * (0.5 + 0.5 * CFG.strength);
let SYS = null;

export async function build(env) {
  const ctx = env.ctx,
    d = ctx.device,
    E = ctx.engine,
    world = env.world,
    g = world.info?.stoneRock;
  const mesh = world.meshes.find((m) => m.geo === g);
  if (!g || !mesh) return null;
  const T = {},
    t00 = performance.now();
  let tl = t00;
  const lap = (k) => {
    const n = performance.now();
    T[k] = (T[k] || 0) + Math.round(n - tl);
    tl = n;
  };
  const C = lodControl(E);
  const content = [rock, turf],
    res = [];
  const cenv = {
    ...env,
    device: d,
    util: { layout, bg, pipeC, pipeR, createBuffer, storageBuffer, uniformBuffer },
    makeLayout: layout,
    bg,
    pipeC,
    pipeR,
    createBuffer,
    storageBuffer,
    uniformBuffer,
    COMMON_WGSL,
    GEO_WGSL,
  };
  const early = Promise.all(content.map((m) => (m.build && !m.late ? m.build(ctx, cenv) : {})));
  early.catch(() => {});
  lap('content');
  const load = (f) =>
    !CFG.prep
      ? null
      : fetch(new URL('../../assets/crownlod/' + f, import.meta.url))
          .then(async (r) => {
            if (!r.ok) return null;
            const raw = new Uint8Array(await r.arrayBuffer());
            return unpackU8(raw);
          })
          .catch(() => null);
  const prepP = load('prep.bin'),
    formP = load(CFG.bold ? 'forms-bold.bin' : 'forms.bin');
  const M = prepare(g);
  lap('weld');
  const views = (await filmCameras(ctx, 32)).slice(0, 31);
  for (const v of CFG.extraViews || [])
    if (views.length < 31) views.push(makeView(v.p, v.a, [0, 1, 0], v.fovY || 2 * Math.atan(12 / v.mm), -1, 9));
  const seen = await visibility(d, M.P, M.T, views);
  lap('visibility');
  const { P, T: TT, nw, nt, off, adj } = M;
  const fp = new Float32Array(nw).fill(1e9);
  const vk = views.map((v) => (2 * v.tan) / 1080);
  let nSeen = 0;
  for (let t = 0; t < nt; t++) {
    const s = seen[t];
    if (!s) continue;
    nSeen++;
    const a = TT[t * 3] * 3;
    let best = 1e9;
    for (let i = 0; i < views.length; i++)
      if (s & (1 << i)) {
        const v = views[i],
          z =
            (P[a] - v.position[0]) * v.f[0] + (P[a + 1] - v.position[1]) * v.f[1] + (P[a + 2] - v.position[2]) * v.f[2];
        best = Math.min(best, Math.max(z, 1) * vk[i]);
      }
    for (let k = 0; k < 3; k++) {
      const w = TT[t * 3 + k];
      if (best < fp[w]) fp[w] = best;
    }
  }
  const ring = new Uint8Array(nw).fill(255);
  let front = [];
  for (let w = 0; w < nw; w++)
    if (fp[w] < 1e8) {
      ring[w] = 0;
      front.push(w);
    }
  const GROW = CFG.grow ?? 6;
  for (let r = 1; r <= GROW; r++) {
    const nx = [];
    for (const w of front)
      for (let e = off[w]; e < off[w + 1]; e++)
        for (let k = 0; k < 3; k++) {
          const o = TT[adj[e] - (adj[e] % 3) + k];
          if (ring[o] === 255) {
            ring[o] = r;
            fp[o] = fp[w];
            nx.push(o);
          }
        }
    front = nx;
  }
  const K = new Float32Array(nw),
    list = [];
  const y0 = CFG.floor ?? -3;
  for (let w = 0; w < nw; w++)
    if (ring[w] !== 255) {
      list.push(w);
      let k = ring[w] <= 2 ? 1 : Math.max(0, 1 - (ring[w] - 2) / (GROW - 2));
      k *= Math.min(1, Math.max(0, (P[w * 3 + 1] - y0) / 2));
      if (CFG.patch) {
        const [x, y, z, r] = CFG.patch;
        k *= Math.min(1, Math.max(0, (r - Math.hypot(P[w * 3] - x, P[w * 3 + 1] - y, P[w * 3 + 2] - z)) / 3));
      }
      K[w] = k;
    }
  if (rock.inside && CFG.hidden !== false)
    for (let w = 0; w < nw; w++)
      if (K[w] < 1 && P[w * 3 + 1] > 1.5 && rock.inside(P[w * 3], P[w * 3 + 1], P[w * 3 + 2])) {
        if (ring[w] === 255) {
          list.push(w);
          fp[w] = 0.1;
          ring[w] = GROW;
        }
        K[w] = 1;
      }
  const L32 = Uint32Array.from(list);
  const baked = readFields(await prepP, M, L32, CFG.smooth ?? 3);
  const { curv, elen } = baked || fields(M, L32, CFG.smooth ?? 3);
  let det = [];
  for (let t = 0; t < nt; t++) {
    const a = TT[t * 3],
      b = TT[t * 3 + 1],
      c = TT[t * 3 + 2];
    if (a === b || b === c || a === c) continue;
    if (K[a] + K[b] + K[c] <= 0) continue;
    det.push(t);
  }
  lap('prepare');
  const built = await early;
  cenv.lod = { M, tris: det, curv, K, fp, cfg: CFG, views };
  cenv.prebaked = { forms: await formP };
  for (let i = 0; i < content.length; i++) if (content[i].late) built[i] = await content[i].build(ctx, cenv);
  for (const b of built) res.push(...(b?.res || []));
  const ccode = content
    .map((m, i) => [m.code ? m.code(built[i] || {}) : m.wgsl || '', built[i]?.wgsl || ''].join('\n'))
    .join('\n');
  let has = built[0]?.has;
  const busy = new Uint8Array(nw).fill(has ? 0 : 1);
  if (has) {
    for (const w of L32)
      busy[w] = (!turf.none && M.A[w * 6 + 3] > 0.004) || has(P[w * 3], P[w * 3 + 1], P[w * 3 + 2], w) ? 1 : 0;
    const grow = (src) => {
      const o = src.slice();
      for (const t of det) {
        const a = TT[t * 3],
          b = TT[t * 3 + 1],
          c = TT[t * 3 + 2];
        if (src[a] || src[b] || src[c]) o[a] = o[b] = o[c] = 1;
      }
      return o;
    };
    const inner = grow(grow(busy)),
      outer = grow(inner);
    det = det.filter((t) => inner[TT[t * 3]] || inner[TT[t * 3 + 1]] || inner[TT[t * 3 + 2]]);
    for (const w of L32) {
      if (!inner[w]) K[w] = 0;
      busy[w] = outer[w];
    }
  }
  rock.release?.();
  has = null;
  cenv.lod = null;
  cenv.prebaked = null;
  if (built[0]) built[0].has = null;
  lap('content');
  const maxL = Math.min(4, CFG.maxLevel ?? 3),
    vs = new Uint8Array(nw),
    tsOf = new Uint8Array(nt);
  let srcPx = CFG.sourcePx ?? 1.5,
    total = 0;
  for (let tries = 0; tries < 12; tries++) {
    for (const w of L32) {
      const want = Math.max(fp[w] * srcPx, CFG.minEdge ?? 0.03);
      vs[w] = busy[w]
        ? Math.max(Math.min(maxL, CFG.minLevel ?? 1), Math.min(maxL, Math.ceil(Math.log2(elen[w] / want) - 0.25)))
        : 1;
    }
    total = 0;
    for (const t of det) {
      const l = Math.max(vs[TT[t * 3]], vs[TT[t * 3 + 1]], vs[TT[t * 3 + 2]]);
      tsOf[t] = l;
      total += 1 << (2 * l);
    }
    if (total <= (CFG.maxSource ?? 8e6)) break;
    srcPx *= 1.15;
  }
  lap('density');
  const isDet = new Uint8Array(nt);
  for (const t of det) isDet[t] = 1;
  const order = [],
    clusters = [],
    runs = [];
  for (let l = 1; l <= maxL; l++) {
    const sub = Uint32Array.from(det.filter((t) => tsOf[t] === l));
    if (!sub.length) continue;
    const cl = cluster(M, sub, CFG.cluster ?? 64),
      base = order.length;
    runs.push({ l, first: base, count: sub.length });
    for (const t of cl.order) order.push(t);
    for (const [s, e] of cl.ranges) clusters.push({ first: base + s, count: e - s, plain: 0 });
  }
  const nD = order.length,
    nDC = clusters.length;
  if (!nD) return null;
  const isFolded = (t) => {
    const a = TT[t * 3] * 3,
      b = TT[t * 3 + 1] * 3,
      c = TT[t * 3 + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    return (
      ((uy * vz - uz * vy) * M.fn[t * 3] +
        (uz * vx - ux * vz) * M.fn[t * 3 + 1] +
        (ux * vy - uy * vx) * M.fn[t * 3 + 2]) *
        M.sign <
      0
    );
  };
  const rest = [[], []];
  for (let t = 0; t < nt; t++)
    if (!isDet[t]) {
      const a = TT[t * 3],
        b = TT[t * 3 + 1],
        c = TT[t * 3 + 2];
      if (a !== b && b !== c && a !== c) rest[isFolded(t) ? 1 : 0].push(t);
    }
  rest.forEach((R, k) => {
    if (!R.length) return;
    const cl = cluster(M, Uint32Array.from(R), 256),
      base = order.length;
    for (const t of cl.order) order.push(t);
    for (const [s, e] of cl.ranges) clusters.push({ first: base + s, count: e - s, plain: 1 + k * 2 });
  });
  const remap = new Int32Array(nw).fill(-1),
    used = [];
  for (let i = 0; i < nD; i++)
    for (let k = 0; k < 3; k++) {
      const w = TT[order[i] * 3 + k];
      if (remap[w] < 0) {
        remap[w] = used.length;
        used.push(w);
      }
    }
  const nW = used.length,
    T0 = nW * 8,
    V0 = T0 + nD * 8 + (nt - nD) * 3,
    P0 = V0 + nD;
  const pats = new Array(4 * 125 * 2).fill(0);
  for (let L = 1; L <= maxL; L++)
    for (let a = 0; a <= L; a++)
      for (let b = 0; b <= L; b++)
        for (let c = 0; c <= L; c++) {
          if (Math.max(a, b, c) !== L || Math.min(a, b, c) === L) continue;
          const T3 = stitch(L, [a, b, c]);
          if (!T3) continue;
          const k = ((L - 1) * 125 + a * 25 + b * 5 + c) * 2;
          pats[k] = P0 + pats.length;
          pats[k + 1] = T3.length * 3;
          for (const q of T3) for (const [i, j] of q) pats.push((j << 5) | i);
        }
  const U0 = (P0 + pats.length + 7) & ~3;
  const buf = new ArrayBuffer((U0 + nW * 2 + g.nv) * 4),
    B = new Uint32Array(buf),
    BF = new Float32Array(buf),
    B8 = new Uint8Array(buf);
  B.set(pats, P0);
  used.forEach((w, i) => {
    const o = i * 8,
      q = o * 4,
      A = M.A.subarray(w * 6, w * 6 + 6);
    BF[o] = P[w * 3];
    BF[o + 1] = P[w * 3 + 1];
    BF[o + 2] = P[w * 3 + 2];
    B[o + 3] = oct(M.N[w * 3], M.N[w * 3 + 1], M.N[w * 3 + 2]);
    B8[q + 16] = u8(A[0]);
    B8[q + 17] = u8(A[1]);
    B8[q + 18] = u8(A[2]);
    B8[q + 19] = u8(A[3]);
    B8[q + 20] = u8(A[4]);
    B8[q + 21] = u8(A[5]);
    B8[q + 22] = u8(curv[w] * 0.5 + 0.5);
    B8[q + 23] = u8(K[w]);
    B[o + 7] = (vs[w] | (Math.min(65535, Math.round((elen[w] / (1 << vs[w])) * 20000)) << 16)) >>> 0;
  });
  let nS = 0,
    srcTris = 0,
    area = 0;
  const capL = [0, 0, 0, 0];
  const I = new Uint32Array(g.idx.length),
    slot = new Int32Array(g.nv).fill(-1),
    vOf = new Uint32Array(g.nv);
  let nV = 0,
    nVD = 0;
  for (let i = 0; i < order.length; i++) {
    if (i === nD) nVD = nV;
    for (let k = order[i] * 3, e = k + 3; k < e; k++) {
      const v = g.idx[k];
      if (slot[v] < 0) {
        vOf[nV] = v;
        slot[v] = nV++;
      }
      I[k] = slot[v];
    }
  }
  if (order.length === nD) nVD = nV;
  if (built[0]?.face) {
    const { face, sharp, nrm: sn } = built[0];
    used.forEach((w, i) => {
      B[U0 + i * 2] = face[w];
      BF[U0 + i * 2 + 1] = sharp[w];
    });
    for (let i = 0; i < nVD; i++) {
      const v = vOf[i],
        x = sn[v * 3],
        y = sn[v * 3 + 1],
        z = sn[v * 3 + 2];
      if (x || y || z) B[U0 + nW * 2 + i] = oct(x, y, z) || 1;
    }
  }
  for (let i = 0; i < order.length; i++) {
    const t = order[i],
      o = i < nD ? T0 + i * 8 : T0 + nD * 8 + (i - nD) * 3 - 3;
    B[o + 3] = I[t * 3];
    B[o + 4] = I[t * 3 + 1];
    B[o + 5] = I[t * 3 + 2];
    if (i >= nD) continue;
    for (let k = 0; k < 3; k++) B[o + k] = remap[TT[t * 3 + k]];
    const l = tsOf[t];
    B[o + 6] = nS;
    nS += nvOf(l);
    srcTris += 1 << (2 * l);
    for (let k = 0; k < l; k++) capL[k]++;
    const a = TT[t * 3] * 3,
      b = TT[t * 3 + 1] * 3,
      c = TT[t * 3 + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const cx = uy * vz - uz * vy,
      cy = uz * vx - ux * vz,
      cz = ux * vy - uy * vx;
    const folded = (cx * M.fn[t * 3] + cy * M.fn[t * 3 + 1] + cz * M.fn[t * 3 + 2]) * M.sign < 0;
    area += 0.5 * Math.hypot(cx, cy, cz);
    B[o + 7] = l | (folded ? 256 : 0);
  }
  const density = (() => {
    const rows = [];
    for (let i = 0; i < nD; i += 7) {
      const t = order[i],
        w = TT[t * 3];
      if (ring[w] !== 0) continue;
      rows.push([fp[w], Math.hypot(M.fn[t * 3], M.fn[t * 3 + 1], M.fn[t * 3 + 2]) / 2, tsOf[t], busy[w]]);
    }
    rows.sort((x, y) => x[0] - y[0]);
    const band = (r) => {
      let A = 0,
        n = 0,
        f = 0,
        Ab = 0,
        nb = 0,
        mb = 0;
      for (const [q, a, l, b] of r) {
        A += a;
        n += 1 << (2 * l);
        f += q;
        if (b) {
          Ab += a;
          nb += 1 << (2 * l);
          mb++;
        }
      }
      const edge = (a, c) => +Math.sqrt((4 * a) / c / Math.sqrt(3)).toFixed(3);
      return {
        fp: +(f / r.length).toFixed(3),
        baseEdge: edge(A, r.length),
        basePerM2: +(r.length / A).toFixed(1),
        edge: edge(A, n),
        perM2: Math.round(n / A),
        busyEdge: edge(Ab, nb),
        busyPerM2: Math.round(nb / Ab),
      };
    };
    const k = Math.max(1, (rows.length / 10) | 0);
    return rows.length
      ? { near: band(rows.slice(0, k)), mid: band(rows.slice(k * 4, k * 6)), far: band(rows.slice(-k)) }
      : {};
  })();
  const nC = clusters.length,
    cb = new ArrayBuffer(nC * 64),
    CF = new Float32Array(cb),
    CU = new Uint32Array(cb);
  const vmask = new Uint32Array(nw);
  for (let t = 0; t < nt; t++) if (seen[t]) for (let k = 0; k < 3; k++) vmask[TT[t * 3 + k]] |= seen[t];
  const FN = M.fn,
    ORD = Uint32Array.from(order);
  clusters.forEach((c, ci) => {
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9,
      ax = 0,
      ay = 0,
      az = 0,
      mask = 0,
      bad = false;
    for (let i = c.first; i < c.first + c.count; i++) {
      const t = ORD[i];
      for (let k = 0; k < 3; k++) {
        const w = TT[t * 3 + k],
          x = P[w * 3],
          y = P[w * 3 + 1],
          z = P[w * 3 + 2];
        mask |= vmask[w];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      const fx = FN[t * 3],
        fy = FN[t * 3 + 1],
        fz = FN[t * 3 + 2],
        l = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
      ax += fx / l;
      ay += fy / l;
      az += fz / l;
      if (!c.plain && B[T0 + i * 8 + 7] & 256) bad = true;
    }
    const lo = [x0, y0, z0],
      hi = [x1, y1, z1];
    const al = Math.hypot(ax, ay, az) || 1,
      n = [ax / al, ay / al, az / al];
    let md = 1;
    for (let i = c.first; i < c.first + c.count; i++) {
      const t = ORD[i],
        fx = FN[t * 3],
        fy = FN[t * 3 + 1],
        fz = FN[t * 3 + 2],
        l = Math.sqrt(fx * fx + fy * fy + fz * fz);
      if (l > 0) md = Math.min(md, (fx * n[0] + fy * n[1] + fz * n[2]) / l);
    }
    const o = ci * 16,
      pad = c.plain ? 0.1 : AMP + 0.2;
    CF.set(
      [
        (lo[0] + hi[0]) / 2,
        (lo[1] + hi[1]) / 2,
        (lo[2] + hi[2]) / 2,
        Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + pad,
      ],
      o,
    );
    const cut =
      bad || md < 0.2 || c.plain === 3 ? 2 : Math.sqrt(1 - md * md) + (c.plain ? 0.1 : (CFG.coneSlack ?? 0.5));
    CF.set([n[0], n[1], n[2], cut], o + 4);
    CU.set([c.first, c.count, mask >>> 0, c.plain], o + 8);
    c.mask = mask >>> 0;
  });
  for (let it = 0; it < 2; it++) {
    const vm2 = vmask.slice();
    for (let t = 0; t < nt; t++) {
      const a = TT[t * 3],
        b = TT[t * 3 + 1],
        c = TT[t * 3 + 2],
        m = vmask[a] | vmask[b] | vmask[c];
      if (m) {
        vm2[a] |= m;
        vm2[b] |= m;
        vm2[c] |= m;
      }
    }
    vmask.set(vm2);
  }
  const cell = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512),
    CM = new Map(),
    CS = 4;
  for (let w = 0; w < nw; w++)
    if (vmask[w]) {
      const q = cell(Math.floor(P[w * 3] / CS), Math.floor(P[w * 3 + 1] / CS), Math.floor(P[w * 3 + 2] / CS));
      CM.set(q, (CM.get(q) || 0) | vmask[w]);
    }
  const CN = new Map();
  const cellMask = (w) => {
    const x = Math.floor(P[w * 3] / CS),
      y = Math.floor(P[w * 3 + 1] / CS),
      z = Math.floor(P[w * 3 + 2] / CS),
      q = cell(x, y, z);
    let m = CN.get(q);
    if (m === undefined) {
      m = 0;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) m |= CM.get(cell(x + i, y + j, z + k)) || 0;
      CN.set(q, m);
    }
    return m;
  };
  const spread = (c) => {
    let m = 0;
    for (let i = c.first; i < c.first + c.count; i += 4) m |= cellMask(TT[order[i] * 3]);
    return m;
  };
  for (let ci = 0; ci < nC; ci++) {
    const c = clusters[ci];
    let m = 0;
    for (let i = c.first; i < c.first + c.count; i++) for (let k = 0; k < 3; k++) m |= vmask[TT[order[i] * 3 + k]];
    CU[ci * 16 + 10] = ((c.plain ? m : m | spread(c)) | 0x80000000) >>> 0;
  }
  for (let it = 0; it < (CFG.triGrow ?? 1); it++) {
    const vm2 = vmask.slice();
    for (let i = 0; i < nD; i++) {
      const t = order[i],
        a = TT[t * 3],
        b = TT[t * 3 + 1],
        c = TT[t * 3 + 2],
        m = vmask[a] | vmask[b] | vmask[c];
      if (m) {
        vm2[a] |= m;
        vm2[b] |= m;
        vm2[c] |= m;
      }
    }
    vmask.set(vm2);
  }
  for (let i = 0; i < nD; i++) {
    const t = order[i] * 3;
    B[V0 + i] = (vmask[TT[t]] | vmask[TT[t + 1]] | vmask[TT[t + 2]] | cellMask(TT[t]) | 0x80000000) >>> 0;
  }
  lap('clusters');
  const DATA =
    SH.dataWGSL(T0, nD) +
    `const CLOD_U: u32 = ${U0}u; const CLOD_NW: u32 = ${nW}u; const CLOD_NV: u32 = ${g.nv}u; const CLOD_XD: u32 = ${nVD}u; const CLOD_SHARP: f32 = 1.0; const CLOD_SIGN: f32 = ${M.sign.toFixed(1)}; const CLOD_V: u32 = ${V0}u; const CLOD_J1: u32 = ${(nD + rest[1].length) * 3}u; const CLOD_P: u32 = ${P0}u; const CLOD_QS: u32 = ${capL.reduce((a, n) => a + Math.max(1, n), 0)}u; const CLOD_PEAK: f32 = ${(CFG.errPeak ?? 0.75).toFixed(3)};\n`;
  let gbuf = createBuffer(d, B, GPUBufferUsage.STORAGE, 'clodB');
  const XB = new ArrayBuffer(nV * 32 + nVD * 16),
    XU = new Uint32Array(XB),
    XF = new Float32Array(XB),
    GU = new Uint32Array(g.b.buffer, g.b.byteOffset, g.nv * 8);
  for (let i = 0; i < nV; i++) {
    const v = vOf[i],
      o = i * 8 + Math.min(i, nVD) * 4,
      q = v * 8,
      w = M.W[v] * 3;
    XF[o] = P[w];
    XF[o + 1] = P[w + 1];
    XF[o + 2] = P[w + 2];
    XU[o + 4] = oct(g.s[v * 32 + 12], g.s[v * 32 + 13], g.s[v * 32 + 14]);
    XU[o + 5] = GU[q + 6];
    XU[o + 6] = GU[q + 7];
    XU[o + 7] = (toHalf(g.f[q + 4] - 1000) | (toHalf(g.f[q + 5]) << 16)) >>> 0;
  }
  const xbuf = createBuffer(d, XU, GPUBufferUsage.STORAGE, 'clodX'),
    hbuf = storageBuffer(d, nS * 4, 'clodH'),
    ebuf = storageBuffer(d, Math.max(nD, 4096) * 16, 'clodE');
  const gl = layout(d, ['w', 'w', 'w', 'u']),
    rl = layout(
      d,
      res.map((r) => r.type),
    ),
    rg = bg(
      d,
      rl,
      res.map((r) => r.value),
    );
  const gcode =
    '// #include common\n' +
    SH.GEN +
    decl(res, 2) +
    GEO_WGSL +
    COMMON_WGSL +
    DATA +
    SH.GRID +
    ccode +
    SH.FIELD +
    SH.GEN_MAIN;
  const gmod = ctx.shader(gcode, 'clodGen'),
    gplay = d.createPipelineLayout({ bindGroupLayouts: [ctx.globalLayout, gl, rl] });
  const mkC = (module, lay, entryPoint, label) =>
    d.createComputePipelineAsync({ label, layout: lay, compute: { module, entryPoint } });
  let mark = 0;
  for (const pg of env.scene.pages)
    for (const it of pg.items) if (it.m === mesh && pg.V) mark = pg.V[it.v0 * 32 + 24] & 192;
  const cl = layout(d, ['u', 's', 's', 'w', 'w', 'w']),
    fl = layout(d, ['u', 'w', 'w']),
    xl = layout(d, ['s', 's', 'w']);
  const dl = d.createBindGroupLayout({
    entries: [0, 1, 2, 3, 4].map((binding) => ({
      binding,
      visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
      buffer: binding ? { type: 'read-only-storage' } : {},
    })),
  });
  const PL = (l) => ctx.device.createPipelineLayout({ bindGroupLayouts: [l] });
  const dmod = ctx.shader(
    '// #include common\n' +
      SH.DRAW +
      `const CLOD_MARK: u32 = ${mark}u;\n` +
      `const CLOD_T: u32 = ${T0}u; const CLOD_XD: u32 = ${nVD}u; const CLOD_QS: u32 = ${capL.reduce((a, n) => a + Math.max(1, n), 0)}u;\n` +
      SH.GRID +
      SH.DRAW_MAIN,
    'clodDraw',
  );
  const pipes = Promise.all([
    null,
    mkC(gmod, gplay, 'gen', 'clodGen'),
    mkC(gmod, gplay, 'measure', 'clodMeasure'),
    mkC(
      ctx.shader('// #include math\n' + SH.CULL.replace('struct ClodU', DATA + SH.GRID + 'struct ClodU'), 'clodCull'),
      PL(cl),
      'cull',
      'clodCull',
    ),
    mkC(
      ctx.shader(`const CLOD_J1: u32 = ${(nD + rest[1].length) * 3}u;\n` + SH.FINISH, 'clodFinish'),
      PL(fl),
      'finish',
      'clodFinish',
    ),
    ...[
      ['vs', 'fs'],
      ['vsS', 'fsS', 1],
      ['vsS', 'fsS'],
      ['vsJ', 'fs'],
    ].map(([entryPoint, fsE, cull]) =>
      d.createRenderPipelineAsync({
        label: 'clodDraw.' + entryPoint,
        layout: ctx.pipelineLayout(dl),
        vertex: { module: dmod, entryPoint },
        primitive: cull && mark !== 128 ? { cullMode: 'back', frontFace: mark === 64 ? 'cw' : 'ccw' } : {},
        fragment: { module: dmod, entryPoint: fsE, targets: GF.map((format) => ({ format })) },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
      }),
    ),
    null,
    mkC(
      ctx.shader('// #include math\n' + SH.CORNER + DATA + SH.GRID + SH.CORNER_MAIN, 'clodCorner'),
      PL(xl),
      'corner',
      'clodCorner',
    ),
  ]);
  const [, pGen, pMeas, pCull, pFin, pDraw, pStat, pStat2, pJoin, , pCorner] = await pipes;
  lap('compile');
  const tmp = [];
  const gbg = (a, b, c, e) => {
    const u = createBuffer(d, Uint32Array.of(a, b, c, e), GPUBufferUsage.UNIFORM);
    tmp.push(u);
    return bg(d, gl, [gbuf, hbuf, ebuf, u]);
  };
  {
    const enc = d.createCommandEncoder(),
      p = enc.beginComputePass();
    p.setBindGroup(0, E.globalBG);
    p.setBindGroup(2, rg);
    p.setPipeline(pGen);
    for (const r of runs) {
      p.setBindGroup(1, gbg(r.first, r.count, nW, r.l));
      disp(p, r.count * nvOf(r.l));
    }
    p.setPipeline(pMeas);
    p.setBindGroup(1, gbg(0, 0, nW, 0));
    disp(p, nD);
    p.setPipeline(pCorner);
    p.setBindGroup(0, bg(d, xl, [gbuf, hbuf, xbuf]));
    disp(p, nD);
    p.end();
    d.queue.submit([enc.finish()]);
  }
  const err = new Float32Array(await readBack(d, ebuf, nD * 16));
  for (const u of tmp) u.destroy();
  ebuf.destroy();
  lap('generate');
  const errStat = [0, 0, 0, 0],
    errN = [0, 0, 0, 0],
    CE = new Float32Array(nDC * 4);
  for (let ci = 0; ci < nDC; ci++) {
    const c = clusters[ci],
      l = tsOf[order[c.first]];
    for (let k = 0; k < l; k++) {
      const a = new Float32Array(c.count);
      for (let i = 0; i < c.count; i++) a[i] = err[(c.first + i) * 4 + k];
      a.sort();
      CE[ci * 4 + k] = a[Math.floor((c.count - 1) * (CFG.errPct ?? 0.8))];
      errStat[k] += CE[ci * 4 + k];
      errN[k]++;
    }
  }
  {
    const share = CFG.errShare ?? 0;
    const VE = new Float32Array(nW * 4);
    for (let ci = 0; ci < nDC; ci++) {
      const c = clusters[ci];
      for (let i = c.first; i < c.first + c.count; i++)
        for (let q = 0; q < 3; q++) {
          const w = B[T0 + i * 8 + q] * 4;
          for (let k = 0; k < 4; k++) {
            const e = Math.max(err[i * 4 + k], CE[ci * 4 + k] * share);
            if (e > VE[w + k]) VE[w + k] = e;
          }
        }
    }
    for (let i = 0; i < nW; i++) {
      const o = i * 4;
      for (let k = 2; k >= 0; k--) VE[o + k] = Math.max(VE[o + k], VE[o + k + 1] * 1.2);
      for (let k = 0; k < 4; k++) B8[i * 32 + 24 + k] = u8(Math.sqrt(VE[o + k] / 2.4));
    }
    gbuf.destroy();
    gbuf = createBuffer(d, B.subarray(0, U0), GPUBufferUsage.STORAGE, 'clodB');
    for (let ci = 0; ci < nDC; ci++) {
      const c = clusters[ci];
      let mx = 0;
      for (let i = c.first; i < c.first + c.count; i++)
        for (let q = 0; q < 3; q++) {
          const e = B8[B[T0 + i * 8 + q] * 32 + 24] / 255;
          mx = Math.max(mx, e * e * 2.4);
        }
      CF[ci * 16 + 12] = mx * 1.01 + 1e-5;
    }
  }
  lap('errors');
  for (const pg of env.scene.pages)
    for (const it of pg.items)
      if (it.m === mesh)
        for (const c of env.scene.clusters)
          if (c.page === pg && c.inst === 0 && c.first >= it.i0 && c.first < it.i0 + g.ni) c.clodHide = true;
  runtime({
    nJ0: rest[0].length * 3,
    nJ1: (nD + rest[1].length) * 3,
    res,
    ctx,
    d,
    E,
    C,
    T,
    views,
    nt,
    nD,
    nDC,
    nC,
    nSeen,
    nS,
    area,
    srcTris,
    srcPx,
    maxL,
    capL,
    runs,
    errStat,
    errN,
    mark,
    baked: !!baked,
    density,
    CU,
    cl,
    fl,
    dl,
    gbuf,
    hbuf,
    xbuf,
    pCull,
    pFin,
    pDraw,
    pStat,
    pStat2,
    pJoin,
    content: built[0]?.info,
    meshName: mesh.name,
  });
  T.total = Math.round(performance.now() - t00);
  const lcode = light.code ? light.code({}) : light.wgsl;
  const ST = env.prev;
  if (ST?.setCode && !ST.clodWrapped) {
    const set = ST.setCode;
    ST.clodWrapped = true;
    ST.setCode = wrapCode(set);
  }
  const wgsl = COMMON_WGSL + LOD_WGSL + SH.SHADE_HEAD + ccode + '\n/*clodWet*/\n' + lcode + SH.SHADE_MAIN;
  return { res, prep: true, wgsl };
}

function runtime({
  nJ0,
  nJ1,
  res,
  ctx,
  d,
  E,
  C,
  T,
  views,
  nt,
  nD,
  nDC,
  nC,
  nSeen,
  nS,
  area,
  srcTris,
  srcPx,
  maxL,
  capL,
  runs,
  errStat,
  errN,
  mark,
  baked,
  density,
  CU,
  cl,
  fl,
  dl,
  gbuf,
  hbuf,
  xbuf,
  pCull,
  pFin,
  pDraw,
  pStat,
  pStat2,
  pJoin,
  content,
  meshName,
}) {
  const capI = (CFG.maxDrawn ?? 6e6) * 3;
  const lim = capL.map((n) => Math.max(1, n));
  const capO = [0, lim[0], lim[0] + lim[1], lim[0] + lim[1] + lim[2]];
  const ub = uniformBuffer(d, 224),
    UA = new ArrayBuffer(224),
    UF = new Float32Array(UA),
    UU = new Uint32Array(UA);
  const cbuf = createBuffer(d, CU, GPUBufferUsage.STORAGE, 'clodC');
  const capJ = Math.min(srcTris, CFG.maxStitched ?? 1e6) * 3,
    jbuf = storageBuffer(d, (nJ0 + nJ1 + capJ) * 4, 'clodJ', GPUBufferUsage.INDEX),
    ibuf = createBuffer(d, pattern(), GPUBufferUsage.INDEX, 'clodI'),
    abuf = storageBuffer(d, 128, 'clodA');
  const dbuf = storageBuffer(d, 192, 'clodD', GPUBufferUsage.INDIRECT),
    qbuf = storageBuffer(d, (lim.reduce((a, b) => a + b) + nD) * 8, 'clodQ');
  const gC = bg(d, cl, [ub, gbuf, cbuf, jbuf, abuf, qbuf]),
    gF = bg(d, fl, [ub, abuf, dbuf]);
  const gD = bg(d, dl, [ub, gbuf, hbuf, xbuf, qbuf]);
  const bytes = [gbuf, hbuf, cbuf, ibuf, jbuf, xbuf, qbuf, ...res.map((r) => r.value)].reduce((s, b) => s + b.size, 0);
  const look = ctx.services.station.look;
  const tune = {
    scale: CFG.errScale ?? 1,
    cap: CFG.errCap ?? 100,
    view: CFG.viewWeight ?? 0,
    floor: CFG.viewFloor ?? 0.5,
    back: CFG.backLimit ?? 0.8,
    tri: CFG.triOccl ? 1 : 0,
  };
  const cheap = {
    scale: CFG.cheapScale ?? 2,
    cap: tune.cap,
    view: tune.view,
    floor: tune.floor,
    back: tune.back,
    tri: 1,
  };
  const sys = {
    active: false,
    cull: true,
    occl: true,
    times: T,
    views,
    tune,
    info: {
      baseTris: nt,
      seenTris: nSeen,
      detailTris: nD,
      detailArea: Math.round(area),
      sourceTris: srcTris,
      sourceSamples: nS,
      sourcePx: +srcPx.toFixed(2),
      clusters: nDC,
      runs: runs.map((r) => [r.l, r.count]),
      meanErr: errStat.map((e, k) => +(e / Math.max(1, errN[k])).toFixed(4)),
      gpuMB: +(bytes / 1048576).toFixed(1),
      cpuKB: +((UA.byteLength + 32 * 8 + views.length * 400 + 2048) / 1024).toFixed(1),
      mark,
      baked,
      density,
      content,
    },
  };
  const on = () => C.enabled() && !E.off?.has('crownlod') && (look.clodOn ?? 1) > 0.5;
  const morph = CFG.morph ?? 0.4,
    ds = new Float64Array(views.length),
    cullDesc = { label: 'clodCull' };
  const plane = (m, o, i, s) => {
    const x = m[3] + s * m[i],
      y = m[7] + s * m[i + 4],
      z = m[11] + s * m[i + 8],
      w = m[15] + s * m[i + 12],
      l = Math.hypot(x, y, z) || 1;
    UF[o] = x / l;
    UF[o + 1] = y / l;
    UF[o + 2] = z / l;
    UF[o + 3] = w / l;
  };
  UU[36] = nC;
  UU[37] = capI;
  UU[39] = nJ0;
  UU.set(capO, 40);
  UU.set(lim, 44);
  function record(enc, fr) {
    const f = fr.frame.views,
      m = f.viewProjNJ || f.viewProj,
      cp = f.camPos,
      fw = f.camFwd;
    plane(m, 0, 0, 1);
    plane(m, 4, 0, -1);
    plane(m, 8, 1, 1);
    plane(m, 12, 1, -1);
    plane(m, 16, 2, -1);
    const H = E.outH || fr.height,
      tau = look.clodErr >= 0 ? look.clodErr : C.error,
      Q = (look.clodCheap || 0) > 0.5 ? cheap : tune;
    UF[24] = cp[0];
    UF[25] = cp[1];
    UF[26] = cp[2];
    UF[27] = H / (2 * f.camRight[3]);
    UF[28] = fw[0];
    UF[29] = fw[1];
    UF[30] = fw[2];
    UF[31] = tau * Q.scale;
    UF[32] = look.clodGain ?? 1;
    UF[33] = morph;
    UF[34] = Math.max(C.debug, look.clodDbg || 0);
    UF[35] = sys.cull ? 1 : 0;
    let mask = 0xffffffff;
    if (sys.occl && filmShot(fr) >= 0) {
      let mm = 0,
        best = 1e9;
      for (let i = 0; i < views.length; i++) {
        const v = views[i],
          dd = Math.hypot(v.position[0] - cp[0], v.position[1] - cp[1], v.position[2] - cp[2]);
        const ok = dd < 12 && v.f[0] * fw[0] + v.f[1] * fw[1] + v.f[2] * fw[2] > 0.97 && f.camRight[3] < v.tan * 1.1;
        if (ok && dd < best) best = dd;
        ds[i] = ok ? dd : 1e9;
      }
      for (let i = 0; i < views.length; i++) if (ds[i] < 12 && ds[i] < best + 3.5) mm |= 1 << i;
      if (mm) mask = mm >>> 0;
    }
    UU[38] = mask;
    UF[48] = Q.cap;
    UF[49] = Q.view;
    UF[50] = Q.back;
    UF[51] = Q.tri;
    UF[52] = Q.floor;
    UF[53] = capJ;
    d.queue.writeBuffer(ub, 0, UA);
    enc.clearBuffer(abuf);
    const p = enc.beginComputePass(cullDesc);
    p.setPipeline(pCull);
    p.setBindGroup(0, gC);
    p.dispatchWorkgroups(Math.min(nC, 32768), Math.ceil(nC / 32768));
    p.setPipeline(pFin);
    p.setBindGroup(0, gF);
    p.dispatchWorkgroups(1);
    p.end();
  }
  if (CFG.error != null && !E.options?.lodcore) C.error = CFG.error;
  sys.pre = (fr) => {
    sys.active = on();
    const g = sys.active ? Math.max(C.debug, look.clodDbg || 0) : 0;
    if (look.clodDbgG !== g) look.clodDbgG = g;
  };
  sys.frame = (enc, fr) => {
    if (sys.active) record(enc, fr);
  };
  sys.keep = (c) => !sys.active || !c.clodHide;
  sys.attach = (geo) => {
    if (!geo?.scene) return;
    const G = geo.scene,
      orig = G.draw.bind(G),
      filt = (gr) => gr.tag?.name !== meshName;
    let was = false,
      f0 = null;
    const both = (gr) => filt(gr) && f0(gr);
    G.draw = (pass, name, spec) => {
      if (name !== 'main') return orig(pass, name, spec);
      if (was !== sys.active) {
        was = sys.active;
        G.version++;
      }
      if (!sys.active) return orig(pass, name, spec);
      if (Object.isFrozen(spec)) {
        const q = spec.filter;
        return orig(pass, name, { ...spec, filter: q ? (gr) => filt(gr) && q(gr) : filt });
      }
      const prev = f0;
      f0 = spec.filter;
      const had = 'filter' in spec;
      spec.filter = f0 ? both : filt;
      try {
        return orig(pass, name, spec);
      } finally {
        if (had) spec.filter = f0;
        else delete spec.filter;
        f0 = prev;
      }
    };
  };
  const draw = (p) => {
    p.setBindGroup(0, E.globalBG);
    p.setBindGroup(1, gD);
    p.setPipeline(pDraw);
    p.setIndexBuffer(ibuf, 'uint32');
    for (let l = 0; l < maxL; l++) if (capL[l]) p.drawIndexedIndirect(dbuf, l * 20);
    p.setIndexBuffer(jbuf, 'uint32');
    p.setPipeline(pJoin);
    p.drawIndexedIndirect(dbuf, 160);
    p.setPipeline(pStat2);
    p.drawIndexedIndirect(dbuf, 128);
    p.setPipeline(pStat);
    p.drawIndexedIndirect(dbuf, 96);
  };
  ctx.addGBufferDraw('crownlod', (p) => {
    if (sys.active && !ctx.services.station.surface?.hide) draw(p);
  });
  sys.stats = async () => {
    const a = new Uint32Array(await readBack(d, abuf, 128)),
      joined = Math.min(a[3], capJ) / 3,
      per = {};
    let sub = 0,
      nom = 0;
    for (let l = 1; l <= 4; l++) nom += a[15 + l] << (2 * l);
    for (let l = 1; l <= 4; l++) {
      per['x' + (1 << l)] = (a[7 + l] << (2 * l)) + Math.round(nom ? (joined * (a[15 + l] << (2 * l))) / nom : 0);
      sub += a[7 + l] << (2 * l);
    }
    const x1 = (a[1] + a[2]) / 3,
      drawn = sub + joined + x1;
    return {
      active: sys.active,
      source: srcTris,
      base: nt,
      drawn,
      stitched: joined,
      perLevel: { x1, ...per },
      overflow: a[12],
      ...sys.info,
      loadMs: T,
    };
  };
  C.register('rock', sys);
  ctx.services.crownlod = sys;
  SYS = sys;
}
export const sys = () => SYS;
const wrapCode = (set) => (c) => {
  c = c.replace('/*clodWet*/', /var<private>\s+gWet\b/.test(c) ? '' : 'var<private> gWet: vec4f;');
  if (c.includes('clod_prep(I);'))
    c = c.replace(/(var I: MatIn;[^\n]*\n)/, '$1  if (clodK > 0.0) { I.P = clodMatP(I.P); }\n');
  return set(c);
};

function pattern() {
  const o = [];
  for (let L = 1; L <= 4; L++) {
    const S = 1 << L,
      id = (i, j) => (L << 12) | (j << 5) | i;
    for (let j = 0; j < S; j++)
      for (let i = 0; i + j < S; i++) {
        o.push(id(i, j), id(i + 1, j), id(i, j + 1));
        if (i + j < S - 1) o.push(id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
      }
  }
  return Uint32Array.from(o);
}
