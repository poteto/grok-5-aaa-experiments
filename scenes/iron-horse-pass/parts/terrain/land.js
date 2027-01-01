//
import * as L from '../../layout.js';
import { bayLoose } from './bay.js';
import {
  gorgeAt,
  gorgeWeight,
  GORGE,
  GZ0,
  GZ1,
  UZ0,
  UZ1,
  inGorge,
  gorgeX,
  gorgeHalf,
  gorgeLevel,
  gorgeClear,
} from './gorge.js';
import { gridInner, heightFrom, sampleGrid } from '../../core/util.js';
import { generateParallel, prestart } from './genpar.js';
import { riv, across, warpZ } from './form.js';
import { RANGE_LAYOUT, rangeBindEntries, rangeWGSL, upload } from './range/gpu.js';
import { landWGSL } from './shade.js';
import { fringeMap } from './fringe.js';
import { makeFloor } from './floor.js';
import { LAND8 } from './land8.js';
import { writeLayers } from './range/gpu.js';
import { FALLS } from '../../world/geo/site.js';
import * as VAST from '../../world/geo/vast.js';
import { vastWater, vRiverX, vRiverY, vRiverHalf, inRiver, valleyAt, vAxisX, vHalf } from './vast.js';
import { canopyLayers, canopyFloorWGSL, canopyFloorBody } from './canopyfloor.js';
import { landDraw } from './dress/landdraw.js';

let mats = null;
const lib = async () => mats || (mats = await import('../../lib/materials/index.js').catch(() => ({})));

//
const palette = () => lib().then((M) => M.ALBEDO || {});
export const prebuildLand = () => prestart(palette);

export async function buildLand(ctx) {
  const t0 = performance.now();
  const land = await generateParallel(palette);
  for (const g of land.grids) {
    delete g.shadow;
    g.baseH = g.heights.slice();
  }
  land.floor = LAND8.floor ? makeFloor(land.grids[0]) : null;
  land.genMs = performance.now() - t0;
  return land;
}

export function makeApi(land) {
  const grids = land.grids,
    inner = grids.map(gridInner);
  const heightAt = (x, z) => heightFrom(grids, x, z);
  const pick = (x, z) => {
    const m = Math.max(Math.abs(x), Math.abs(z));
    return m < inner[0] ? 0 : m < inner[1] ? 1 : 2;
  };
  const rd = (name, c, x, z) => {
    const g = grids[pick(x, z)],
      n = g.n,
      a = g[name];
    if (!a) return 0;
    const fx = Math.min(n - 1.001, Math.max(0, (((x + g.half) / g.half) * n) / 2 - 0.5)),
      fz = Math.min(n - 1.001, Math.max(0, (((z + g.half) / g.half) * n) / 2 - 0.5));
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = (j * n + i) * 4 + c,
      k2 = k + n * 4;
    return ((a[k] * (1 - u) + a[k + 4] * u) * (1 - v) + (a[k2] * (1 - u) + a[k2 + 4] * u) * v) / 255;
  };
  const waterAt = (x, z) => {
    const y = vastWater(x, z);
    if (y < -1e8) return null;
    const h = heightAt(x, z);
    return h < y ? { y, depth: y - h } : null;
  };
  const api = {
    grids,
    heightAt,
    waterAt,
    paintsTurf: true,
    floor: land.floor,
    surfaceAt: (x, z) => heightAt(x, z),
    boulders: (land.boulders || []).slice(),
    falls: FALLS,
    normalAt(x, z) {
      const e = Math.max(0.75, grids[pick(x, z)].half / 512);
      const nx = heightAt(x - e, z) - heightAt(x + e, z),
        nz = heightAt(x, z - e) - heightAt(x, z + e),
        l = Math.hypot(nx, 2 * e, nz);
      return [nx / l, (2 * e) / l, nz / l];
    },
    coverAt(x, z) {
      const rock = rd('maskA', 0, x, z),
        scree = rd('maskA', 1, x, z),
        soil = rd('maskA', 2, x, z),
        snow = rd('maskB', 1, x, z);
      return {
        rock: rock + scree,
        soil,
        grass: Math.max(0, 1 - rock - scree - soil),
        wet: rd('maskA', 3, x, z),
        scree,
        snow,
        forest: rd('maskB', 2, x, z),
        lush: rd('maskB', 3, x, z),
        sward: rd('maskC', 3, x, z),
      };
    },
    rockAt: (x, z) => rd('maskA', 0, x, z),
    screeAt: (x, z) => rd('maskA', 1, x, z),
    snowAt: (x, z) => rd('maskB', 1, x, z),
    //
    gorge: null,
    gorgeAt: () => null,
    gorgeWeight: () => 0,
    gorgeClear: () => 0,
    gorgeLevelAt: (x, z) => (inRiver(z) ? vRiverY(z) : null),
    riverPath: L.RIVER,
    valley: {
      version: VAST.VAST.version,
      plan: VAST,
      at: (z) => valleyAt(z, heightAt),
      axisX: vAxisX,
      floorHalf: vHalf,
      riverX: vRiverX,
      riverY: vRiverY,
      riverHalf: vRiverHalf,
      weightAt: (x, z) => {
        const g = grids[pick(x, z)];
        return g.vast ? sampleGrid(g, g.vast, x, z) : 0;
      },
    },
    gullyAt: (x, z) => rd('maskB', 0, x, z),
    forestAt: (x, z) => rd('maskB', 2, x, z),
    //
    apronAt: (x, z) => (grids[0].bay && pick(x, z) === 0 ? sampleGrid(grids[0], grids[0].bay, x, z) : 0),
    flowAt(x, z) {
      const w = waterAt(x, z);
      if (!w) return [0, 0];
      const cxAt = vRiverX,
        cyAt = vRiverY;
      const tx = (cxAt(z + 4) - cxAt(z - 4)) / 8,
        l = Math.hypot(tx, 1),
        sl = Math.max(0.002, (cyAt(z - 4) - cyAt(z + 4)) / 8);
      const v = Math.min(9, 0.6 + 14 * Math.pow(sl, 0.6) * Math.sqrt(Math.min(1.5, w.depth)) * 0.6);
      return [(tx / l) * v, v / l];
    },
  };
  return api;
}

const CH = 64;
function chunkIndex(lod) {
  //
  const m = CH / lod + 1,
    out = [];
  for (let j = 0; j < m - 1; j++)
    for (let i = 0; i < m - 1; i++) {
      const k = j * m + i;
      out.push(k, k + m + 1, k + 1, k, k + m, k + m + 1);
    }
  const ring = ringIdx(m),
    B = m * m;
  for (let q = 0; q < ring.length; q++) {
    const a = ring[q],
      b = ring[(q + 1) % ring.length],
      c = B + q,
      d = B + ((q + 1) % ring.length);
    out.push(a, b, d, a, d, c);
  }
  return out;
}
function ringIdx(m) {
  const r = [];
  for (let i = 0; i < m - 1; i++) r.push(i);
  for (let j = 0; j < m - 1; j++) r.push(j * m + m - 1);
  for (let i = m - 1; i > 0; i--) r.push((m - 1) * m + i);
  for (let j = m - 1; j > 0; j--) r.push(j * m);
  return r;
}

//
function drawB(g) {
  const o = g.maskB.slice(),
    n = g.n,
    c = (2 * g.half) / n;
  for (let k = 0; k < n * n; k++)
    o[k * 4 + 3] =
      g.bay && g.bay[k] > 0
        ? (255 * Math.min(1, bayLoose(g.bay[k], ((k % n) + 0.5) * c - g.half, (((k / n) | 0) + 0.5) * c - g.half)) +
            0.5) |
          0
        : 0;
  return o;
}
export async function drawLand(ctx, land, opts = {}) {
  if (ctx.baking) return {};
  const d = ctx.device,
    grids = land.grids,
    t0 = performance.now(),
    ref = ctx.quality === 'ref';
  //
  for (const g of grids) {
    const n = g.n,
      H = g.heights;
    if (!g.baseH || !g.geo) continue;
    let ch = false;
    for (let k = 0; k < H.length; k++)
      if (H[k] !== g.baseH[k]) {
        ch = true;
        break;
      }
    if (!ch) continue;
    const c = (4 * g.half) / n;
    for (let j = 1; j < n - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        const k = j * n + i;
        if (
          H[k - 1] === g.baseH[k - 1] &&
          H[k + 1] === g.baseH[k + 1] &&
          H[k - n] === g.baseH[k - n] &&
          H[k + n] === g.baseH[k + n]
        )
          continue;
        const a = (H[k - 1] - H[k + 1]) / c,
          b = (H[k - n] - H[k + n]) / c,
          l = 1 / Math.hypot(a, 1, b);
        g.geo[k * 4] = Math.round((0.5 + 0.5 * a * l) * 255);
        g.geo[k * 4 + 1] = Math.round((0.5 + 0.5 * b * l) * 255);
      }
  }
  const hook = opts.shaderHook && opts.shaderHook.wgsl ? opts.shaderHook : null,
    hide = opts.hide;
  let pre = '';
  if (hook && hook.matFamilies) {
    const M = await lib();
    if (M.matWGSL) pre = M.matWGSL(ctx, [...new Set(['land', ...[].concat(hook.matFamilies)])]) + '\n';
    else if (M.MAT_WGSL) pre = M.MAT_WGSL + '\n';
  }
  const dense = ctx.param?.('landcanopy', 1300) ?? 1300;
  const cfl = land.floor ? canopyLayers(ctx, grids[0].n, grids[0]) : null;
  const code =
    pre +
    landWGSL({
      cf: cfl ? { fns: canopyFloorWGSL(ctx, 11, grids[0].half), body: canopyFloorBody } : null,
      range: rangeWGSL(dense, dense + 600, !!land.range.baked),
      hook: hook ? '\n' + hook.wgsl + '\n' : '',
      grids,
      ref,
      forceOwn: !!ctx.param?.('landsun', 0),
      clay: !!ctx.param?.('landclay', 0),
      floor: !!land.floor,
    });
  const hb = hook?.bindings || [];
  const bgl = d.createBindGroupLayout({
    entries: [
      ...RANGE_LAYOUT,
      { binding: 4, visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } },
      { binding: 5, visibility: 2, sampler: { type: 'filtering' } },
      ...hb.map((b) => ({ ...b.layout, binding: b.binding })),
    ],
  });
  //
  const layers = grids.flatMap((g, i) =>
    i < 2 ? [g.geo, g.maskA, drawB(g), fringeMap(g, i, hide, ctx.terrain)] : [g.geo],
  );
  const fl = land.floor,
    upF = (A) => {
      const n = grids[0].n,
        o = new Uint32Array(n * n),
        s = new Uint32Array(A.buffer);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) o[j * n + i] = s[(j >> 1) * fl.n + (i >> 1)];
      return new Uint8Array(o.buffer);
    };
  if (fl) layers.push(upF(fl.A), upF(fl.B));
  let ltex;
  if (cfl) {
    layers.push(...cfl.blank);
    layers[0] = cfl.geo;
  }
  const bg = d.createBindGroup({
    layout: bgl,
    entries: [
      ...rangeBindEntries(d, land.range),
      {
        binding: 4,
        resource: upload(d, 'lMaps', grids[0].n, layers, 6, (t) => {
          ltex = t;
        }),
      },
      {
        binding: 5,
        resource: d.createSampler({
          magFilter: 'linear',
          minFilter: 'linear',
          mipmapFilter: 'linear',
          maxAnisotropy: 8,
          addressModeU: 'repeat',
          addressModeV: 'repeat',
        }),
      },
      ...hb.map((b) => ({ binding: b.binding, resource: b.resource })),
    ],
  });
  const LODS = [1, 2, 4, 8];
  const shared = [],
    sOff = [];
  let so = 0;
  for (const l of LODS) {
    const ix = chunkIndex(l);
    sOff.push([so, ix.length]);
    so += ix.length;
    for (const v of ix) shared.push(v);
  }
  const idx = shared,
    chunks = [];
  let nv = 0;
  const maxV = 768 * 6100;
  const V = new Float32Array(maxV * 3);
  grids.forEach((g, gi) => {
    const n = g.n,
      c = (2 * g.half) / n,
      H = g.heights,
      X = (i) => -g.half + (Math.min(i, n - 1) + 0.5) * c;
    const hole = gi ? gridInner(grids[gi - 1]) : -1;
    const hAt = (i, j) => {
      const k = Math.min(j, n - 1) * n + Math.min(i, n - 1);
      return H[k];
    };
    const C = n / CH;
    for (let cj = 0; cj < C; cj++)
      for (let ci = 0; ci < C; ci++) {
        const i0 = ci * CH,
          j0 = cj * CH,
          x0 = X(i0),
          x1 = X(i0 + CH),
          z0 = X(j0),
          z1 = X(j0 + CH);
        const eMax = Math.max(Math.abs(x0), Math.abs(x1), Math.abs(z0), Math.abs(z1)),
          eMin = Math.max(
            x0 < 0 && x1 > 0 ? 0 : Math.min(Math.abs(x0), Math.abs(x1)),
            z0 < 0 && z1 > 0 ? 0 : Math.min(Math.abs(z0), Math.abs(z1)),
          );
        if (eMax < hole) continue;
        const edge = eMin < hole;
        let hidden = false;
        const hid = (i, j) => {
          if (gi !== 0 || !hide) return 0;
          if (hide.n === n && hide.half === g.half) return hide.mask[Math.min(n - 1, j) * n + Math.min(n - 1, i)];
          const a = Math.min(hide.n - 1, Math.max(0, Math.floor((((X(i) + hide.half) / hide.half) * hide.n) / 2))),
            b = Math.min(hide.n - 1, Math.max(0, Math.floor((((X(j) + hide.half) / hide.half) * hide.n) / 2)));
          return hide.mask[b * hide.n + a];
        };
        if (gi === 0 && hide)
          for (let j = j0; j <= Math.min(n - 1, j0 + CH) && !hidden; j++)
            for (let i = i0; i <= Math.min(n - 1, i0 + CH); i++)
              if (hid(i, j) === 1) {
                hidden = true;
                break;
              }
        let lo = 1e9,
          hi = -1e9;
        for (let j = 0; j <= CH; j += 4)
          for (let i = 0; i <= CH; i += 4) {
            const h = hAt(i0 + i, j0 + j);
            if (h < lo) lo = h;
            if (h > hi) hi = h;
          }
        const ch = {
          x0,
          x1,
          z0,
          z1,
          lo: lo - c * 4,
          hi: hi + c * 2,
          c,
          lv: [],
          rough: Math.min(2, 0.7 + (hi - lo) / (CH * c)),
        };
        const minD = Math.max(0, eMin - 300);
        LODS.forEach((l, li) => {
          if ((hidden || edge) && li > 0) return;
          if (!(hidden || edge) && li < 3 && !ref && gi === 1 && (c * 9000 * ch.rough) / Math.max(1, minD) <= 0.5 / l) {
            ch.lv.push(null);
            return;
          }
          const m = CH / l + 1,
            base = nv,
            skirt = c * l * 3 + (hi - lo) * 0.05;
          for (let j = 0; j < m; j++)
            for (let i = 0; i < m; i++) {
              V[nv * 3] = X(i0 + i * l);
              V[nv * 3 + 1] = hAt(i0 + i * l, j0 + j * l);
              V[nv * 3 + 2] = X(j0 + j * l);
              nv++;
            }
          for (const q of ring[li]) {
            V[nv * 3] = V[(base + q) * 3];
            V[nv * 3 + 1] = V[(base + q) * 3 + 1] - skirt;
            V[nv * 3 + 2] = V[(base + q) * 3 + 2];
            nv++;
          }
          if (hidden || edge) {
            const s = idx.length;
            for (let j = 0; j < m - 1; j++)
              for (let i = 0; i < m - 1; i++) {
                const a = i0 + i,
                  b = j0 + j;
                if (hidden && hid(a, b) === 1 && hid(a + 1, b) === 1 && hid(a, b + 1) === 1 && hid(a + 1, b + 1) === 1)
                  continue;
                if (edge && Math.max(Math.abs(X(a)), Math.abs(X(a + 1)), Math.abs(X(b)), Math.abs(X(b + 1))) < hole)
                  continue;
                const k = j * m + i;
                idx.push(k, k + m + 1, k + 1, k, k + m, k + m + 1);
              }
            const inHole = (k) => Math.max(Math.abs(V[(base + k) * 3]), Math.abs(V[(base + k) * 3 + 2])) < hole;
            if (!hidden)
              for (let q = sOff[0][0] + (m - 1) * (m - 1) * 6; q < sOff[0][0] + sOff[0][1]; q += 3) {
                //
                if (inHole(idx[q]) && inHole(idx[q + 1]) && inHole(idx[q + 2])) continue;
                idx.push(idx[q], idx[q + 1], idx[q + 2]);
              }
            ch.lv.push([s, idx.length - s, base, (nv - base) * 12]);
          } else ch.lv.push([sOff[li][0], sOff[li][1], base, (nv - base) * 12]);
          if (!hidden && edge && l === 1) {
            //
            for (let q = base; q < nv; q++)
              if (Math.max(Math.abs(V[q * 3]), Math.abs(V[q * 3 + 2])) < hole) V[q * 3 + 1] -= c * 0.15;
          }
        });
        if (!ch.lv[0] || ch.lv[0][1]) chunks.push(ch);
      }
  });
  const vb = ctx.buffer(V.subarray(0, nv * 3), 32),
    ib = ctx.buffer(new Uint32Array(idx), 16);
  const detailPx = ref ? 1.5 : ctx.param?.('landpx', 5) || 5;
  let lastEye = [NaN, 0, 0];
  const LD = landDraw(ctx, land, chunks, detailPx);
  //
  //
  ctx.addDrawable({
    label: 'land',
    code,
    bindGroupLayout: bgl,
    bindGroup: bg,
    cullMode: 'back',
    order: 2,
    vertexBuffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
    draw(p, view) {
      p.setIndexBuffer(ib, 'uint32'); //
      const [ex, ey, ez] = view.camPos,
        pl = view.planes,
        sc = (view.pxScale || 1500) / detailPx;
      let mid = land.interleave?.run || null;
      const midD = land.interleave?.at || 0;
      if (!(Math.abs(ex - lastEye[0]) + Math.abs(ez - lastEye[2]) < 8)) {
        lastEye = [ex, ey, ez];
        for (const c of chunks) c.dist = Math.hypot((c.x0 + c.x1) / 2 - ex, (c.z0 + c.z1) / 2 - ez);
        chunks.sort((a, b) => a.dist - b.dist);
      }
      for (const c of chunks) {
        let vis = true;
        if (pl)
          for (const q of pl) {
            if (
              q[0] * (q[0] > 0 ? c.x1 : c.x0) +
                q[1] * (q[1] > 0 ? c.hi : c.lo) +
                q[2] * (q[2] > 0 ? c.z1 : c.z0) +
                q[3] <
              0
            ) {
              vis = false;
              break;
            }
          }
        if (!vis) continue;
        let L_ = c.lv[0];
        if (c.lv.length > 1) {
          const dx = Math.max(c.x0 - ex, 0, ex - c.x1),
            dy = Math.max(c.lo - ey, 0, ey - c.hi),
            dz = Math.max(c.z0 - ez, 0, ez - c.z1);
          const px = (c.c * sc * c.rough) / Math.max(1, Math.hypot(dx, dy, dz));
          let q = px > 0.5 ? 0 : px > 0.25 ? 1 : px > 0.125 ? 2 : 3;
          while (!c.lv[q]) q++;
          L_ = c.lv[q];
          if (LD) L_ = c.lv[LD.level(c, q, ex, ey, ez, sc)];
        }
        if (mid && c.dist >= midD) {
          mid(p, view);
          mid = null;
          p.setIndexBuffer(ib, 'uint32');
        }
        p.setVertexBuffer(0, vb, L_[2] * 12, L_[3]);
        p.drawIndexed(L_[1], 1, L_[0]);
      }
      if (mid) mid(p, view);
    },
  });
  //
  const IL = land.interleave;
  if (IL?.d) {
    const own = IL.d.draw,
      ld = ctx.engine?.drawables?.find((x) => x.label === 'land');
    if (ld && own) {
      let pend = false;
      const ldDraw = ld.draw;
      IL.d.draw = (p, view) => {
        if (view.kind === 'main' && ctx.engine.visible?.(ld) && ctx.engine.drawables.includes(ld)) pend = true;
        else own(p, view);
      };
      ld.draw = (p, view) => {
        if (pend) {
          pend = false;
          const [ex, , ez] = view.camPos;
          IL.at = Math.hypot(Math.max(IL.x0 - ex, 0, ex - IL.x1), Math.max(IL.z0 - ez, 0, ez - IL.z1));
          IL.run = (q, v) => {
            q.setPipeline(IL.d.pipe);
            q.setBindGroup(1, IL.d.bindGroup);
            own(q, v);
            q.setPipeline(ld.pipe);
            q.setBindGroup(1, ld.bindGroup);
          };
        }
        try {
          ldDraw(p, view);
        } finally {
          IL.run = null;
        }
      };
    }
  }
  land.drawMs = performance.now() - t0;
  ctx.terrain.landStats = { genMs: land.genMs, drawMs: land.drawMs };
  if (!fl) return {};
  fl.onChange = () => writeLayers(d, ltex, grids[0].n, [upF(fl.A), upF(fl.B)], 6, 9);
  return {
    lateInit: (c) => {
      const F = (c || ctx).forest;
      fl.addTrees(F);
      cfl?.fill(F?.canopyMaps, (L2) => writeLayers(d, ltex, grids[0].n, L2, 6, 11));
    },
  };
}
const ring = [1, 2, 4, 8].map((l) => ringIdx(CH / l + 1));
