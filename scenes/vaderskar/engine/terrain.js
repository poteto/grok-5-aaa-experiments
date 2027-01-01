import { toHalf, fromHalf } from './half.js';
import { readTexture } from './shell/gpu.js';
export const COVER = ['rock', 'grass', 'dry', 'shrub', 'forest', 'path', 'shore', 'built'];

export function sampleLayout(L, n = 1024) {
  const b = L.bounds,
    sx = b.maxX - b.minX,
    sz = b.maxZ - b.minZ;
  let g = L.heightGrid;
  if (!g && L.grid?.height && L.grid.n && L.grid.cell && !L.gridEdited) {
    const q = L.grid,
      e = q.cell / 2;
    g = {
      width: q.n,
      height: q.n,
      data: q.height,
      bounds: { minX: q.minX - e, minZ: q.minZ - e, maxX: q.minX - e + q.n * q.cell, maxZ: q.minZ - e + q.n * q.cell },
    };
  }
  let w,
    h,
    heights,
    bounds = { ...b };
  if (g && g.data) {
    w = g.width;
    h = g.height;
    heights = Float32Array.from(g.data);
    if (g.bounds) bounds = { ...g.bounds };
  } else {
    const m = Math.max(sx, sz);
    w = Math.max(16, Math.round((n * sx) / m));
    h = Math.max(16, Math.round((n * sz) / m));
    heights = new Float32Array(w * h);
    for (let j = 0; j < h; j++) {
      const z = b.minZ + ((j + 0.5) / h) * sz;
      for (let i = 0; i < w; i++) heights[j * w + i] = L.height(b.minX + ((i + 0.5) / w) * sx, z);
    }
  }
  const cg = L.coverGrid && L.coverGrid.width && (L.coverGrid.data || L.coverGrid.channels) ? L.coverGrid : null;
  const cs = Math.min(1, (L.coverRes || 1024) / Math.max(w, h)),
    cw = cg ? cg.width : Math.max(1, Math.round(w * cs)),
    chh = cg ? cg.height : Math.max(1, Math.round(h * cs));
  const bx = bounds.maxX - bounds.minX,
    bz = bounds.maxZ - bounds.minZ;
  let cover;
  if (cg) cover = packCover(cg, cw, chh);
  else {
    cover = new Uint8Array(cw * chh * 8);
    const N = cw * chh * 4,
      tmp = {};
    for (let j = 0; j < chh; j++)
      for (let i = 0; i < cw; i++) {
        const c = L.cover(bounds.minX + ((i + 0.5) / cw) * bx, bounds.minZ + ((j + 0.5) / chh) * bz, tmp) || tmp;
        const q = (j * cw + i) * 4;
        for (let k = 0; k < 8; k++) {
          const v = (c[COVER[k]] || 0) * 255;
          cover[(k < 4 ? 0 : N) + q + (k & 3)] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
        }
      }
  }
  stampBuildings(cover, cw, chh, bounds, L.buildings);
  const dn = 512,
    coast = new Float32Array(dn * dn);
  for (let j = 0; j < dn; j++)
    for (let i = 0; i < dn; i++) {
      const x = bounds.minX + ((i + 0.5) / dn) * bx,
        z = bounds.minZ + ((j + 0.5) / dn) * bz;
      coast[j * dn + i] = L.coastDist
        ? L.coastDist(x, z)
        : Math.max(
            -60,
            Math.min(60, heights[Math.floor(((j + 0.5) / dn) * h) * w + Math.floor(((i + 0.5) / dn) * w)] * 8),
          );
    }
  let far = null;
  if (L.farBounds) {
    const F = L.farBounds,
      fn = 512,
      fs = Math.max(F.maxX - F.minX, F.maxZ - F.minZ),
      fh = new Float32Array(fn * fn),
      ff = new Float32Array(fn * fn),
      c = {};
    for (let j = 0; j < fn; j++)
      for (let i = 0; i < fn; i++) {
        const x = F.minX + ((i + 0.5) / fn) * fs,
          z = F.minZ + ((j + 0.5) / fn) * fs;
        fh[j * fn + i] = L.height(x, z);
        ff[j * fn + i] = (L.cover(x, z, c) || c).forest || 0;
      }
    far = {
      bounds: { minX: F.minX, minZ: F.minZ, maxX: F.minX + fs, maxZ: F.minZ + fs },
      n: fn,
      size: fs,
      heights: fh,
      forest: ff,
    };
  }
  return {
    bounds,
    width: w,
    height: h,
    heights,
    coverWidth: cw,
    coverHeight: chh,
    cover,
    buildings: L.buildings,
    coast,
    coastN: dn,
    far,
    baseHeight: (x, z) => L.height(x, z),
  };
}

function stampBuildings(cover, cw, chh, bounds, buildings) {
  const N = cw * chh * 4,
    bx = bounds.maxX - bounds.minX,
    bz = bounds.maxZ - bounds.minZ;
  for (const q of buildings || []) {
    const hw = (q.w || 0) / 2,
      hd = (q.d || 0) / 2,
      R = Math.hypot(hw, hd),
      co = Math.cos(q.rotY || 0),
      si = Math.sin(q.rotY || 0);
    const i0 = Math.max(0, Math.floor(((q.x - R - bounds.minX) / bx) * cw)),
      i1 = Math.min(cw - 1, Math.ceil(((q.x + R - bounds.minX) / bx) * cw));
    const j0 = Math.max(0, Math.floor(((q.z - R - bounds.minZ) / bz) * chh)),
      j1 = Math.min(chh - 1, Math.ceil(((q.z + R - bounds.minZ) / bz) * chh));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = bounds.minX + ((i + 0.5) / cw) * bx - q.x,
          dz = bounds.minZ + ((j + 0.5) / chh) * bz - q.z;
        if (Math.abs(co * dx - si * dz) <= hw && Math.abs(si * dx + co * dz) <= hd)
          cover[N + (j * cw + i) * 4 + 3] = 255;
      }
  }
}

function packCover(g, w, h) {
  const out = new Uint8Array(w * h * 8),
    N = w * h * 4,
    gw = g.width,
    gh = g.height;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const s =
        Math.min(gh - 1, Math.floor(((j + 0.5) / h) * gh)) * gw + Math.min(gw - 1, Math.floor(((i + 0.5) / w) * gw));
      for (let k = 0; k < 8; k++) {
        const named = g.channels && !Array.isArray(g.channels);
        const src = named ? g.channels[COVER[k]] : g.data;
        if (!src) continue;
        const v = named ? src[s] : src[s * (g.stride || 8) + k];
        out[(k < 4 ? 0 : N) + (j * w + i) * 4 + (k & 3)] =
          src instanceof Uint8Array || src instanceof Uint8ClampedArray
            ? v
            : Math.max(0, Math.min(255, Math.round(v * 255)));
      }
    }
  return out;
}

export function createTerrain(device, grid) {
  const T = { version: 0, channels: COVER };
  const upload = (g) => {
    T.heightTexture?.destroy();
    T.coverTexture?.destroy();
    Object.assign(T, {
      bounds: { ...g.bounds },
      width: g.width,
      rows: g.height,
      heights: g.heights,
      coverWidth: g.coverWidth,
      coverHeight: g.coverHeight,
      coverData: g.cover,
    });
    T.sizeX = T.bounds.maxX - T.bounds.minX;
    T.sizeZ = T.bounds.maxZ - T.bounds.minZ;
    T.texel = T.sizeX / T.width;
    let lo = Infinity,
      hi = -Infinity;
    for (const v of T.heights) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    T.minHeight = lo;
    T.maxHeight = hi;
    const U = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC;
    T.heightTexture = device.createTexture({
      label: 'terrain.height',
      size: [T.width, T.rows],
      format: 'r32float',
      usage: U,
    });
    device.queue.writeTexture({ texture: T.heightTexture }, T.heights, { bytesPerRow: T.width * 4 }, [T.width, T.rows]);
    T.coverTexture = device.createTexture({
      label: 'terrain.cover',
      size: [T.coverWidth, T.coverHeight, 2],
      format: 'rgba8unorm',
      usage: U,
    });
    device.queue.writeTexture(
      { texture: T.coverTexture },
      T.coverData,
      { bytesPerRow: T.coverWidth * 4, rowsPerImage: T.coverHeight },
      [T.coverWidth, T.coverHeight, 2],
    );
    T.heightView = T.heightTexture.createView();
    T.coverView = T.coverTexture.createView({ dimension: '2d-array' });
    T.version++;
  };
  upload(grid);
  const bil = (H, w, h, u0, v0) => {
    const a = Math.min(w - 1, Math.max(0, u0 * w - 0.5)),
      b = Math.min(h - 1, Math.max(0, v0 * h - 0.5));
    const i = Math.floor(a),
      j = Math.floor(b),
      i1 = Math.min(w - 1, i + 1),
      j1 = Math.min(h - 1, j + 1),
      u = a - i,
      v = b - j;
    return (H[j * w + i] * (1 - u) + H[j * w + i1] * u) * (1 - v) + (H[j1 * w + i] * (1 - u) + H[j1 * w + i1] * u) * v;
  };
  T.far = grid.far;
  T.coast = grid.coast;
  {
    const U = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
    T.coastTexture = device.createTexture({
      label: 'terrain.coast',
      size: [grid.coastN, grid.coastN],
      format: 'r16float',
      usage: U,
    });
    device.queue.writeTexture(
      { texture: T.coastTexture },
      Uint16Array.from(grid.coast, toHalf),
      { bytesPerRow: grid.coastN * 2 },
      [grid.coastN, grid.coastN],
    );
    T.coastView = T.coastTexture.createView();
    if (T.far) {
      const F = T.far,
        d = new Uint16Array(F.n * F.n * 2);
      for (let i = 0; i < F.n * F.n; i++) {
        d[i * 2] = toHalf(F.heights[i]);
        d[i * 2 + 1] = toHalf(F.forest[i]);
      }
      F.texture = device.createTexture({ label: 'terrain.far', size: [F.n, F.n], format: 'rg16float', usage: U });
      device.queue.writeTexture({ texture: F.texture }, d, { bytesPerRow: F.n * 4 }, [F.n, F.n]);
      F.view = F.texture.createView();
    }
  }
  T.coastDist = (x, z) =>
    bil(T.coast, grid.coastN, grid.coastN, (x - T.bounds.minX) / T.sizeX, (z - T.bounds.minZ) / T.sizeZ);
  T.inside = (x, z) => x >= T.bounds.minX && x <= T.bounds.maxX && z >= T.bounds.minZ && z <= T.bounds.maxZ;
  T.details = [];
  const inD = (x, z) => {
    for (const D of T.details)
      if (x > D.bounds.minX && x < D.bounds.maxX && z > D.bounds.minZ && z < D.bounds.maxZ) return D;
    return null;
  };
  T.height = (x, z) => {
    if (T.far && !T.inside(x, z)) {
      const F = T.far,
        u = (x - F.bounds.minX) / F.size,
        v = (z - F.bounds.minZ) / F.size;
      return u < 0 || v < 0 || u > 1 || v > 1 ? -16 : bil(F.heights, F.n, F.n, u, v);
    }
    if (T.exact) return T.exact(x, z);
    const D = T.details.length ? inD(x, z) : null;
    if (D) return bil(D.heights, D.width, D.rows, (x - D.bounds.minX) / D.sizeX, (z - D.bounds.minZ) / D.sizeZ);
    return bil(T.heights, T.width, T.rows, (x - T.bounds.minX) / T.sizeX, (z - T.bounds.minZ) / T.sizeZ);
  };
  T.normal = (x, z) => {
    const D = T.details.length ? inD(x, z) : null,
      e = D ? D.texel : T.far && !T.inside(x, z) ? T.far.size / T.far.n : T.texel,
      nx = T.height(x - e, z) - T.height(x + e, z),
      nz = T.height(x, z - e) - T.height(x, z + e),
      l = Math.hypot(nx, 2 * e, nz);
    return [nx / l, (2 * e) / l, nz / l];
  };
  T.cover = (x, z, out = {}) => {
    const w = T.coverWidth,
      h = T.coverHeight,
      C = T.coverData,
      N = w * h * 4;
    const a = Math.min(w - 1, Math.max(0, ((x - T.bounds.minX) / T.sizeX) * w - 0.5)),
      b = Math.min(h - 1, Math.max(0, ((z - T.bounds.minZ) / T.sizeZ) * h - 0.5));
    const i = Math.floor(a),
      j = Math.floor(b),
      u = a - i,
      v = b - j,
      q = (j * w + i) * 4,
      dx = i < w - 1 ? 4 : 0,
      dz = j < h - 1 ? w * 4 : 0;
    for (let k = 0; k < 8; k++) {
      const o = (k < 4 ? 0 : N) + q + (k & 3);
      out[COVER[k]] =
        ((C[o] * (1 - u) + C[o + dx] * u) * (1 - v) + (C[o + dz] * (1 - u) + C[o + dz + dx] * u) * v) / 255;
    }
    return out;
  };
  T.heightAt = T.height;
  T.baseHeight =
    grid.baseHeight ||
    ((x, z) =>
      bil(
        grid.heights,
        grid.width,
        grid.height,
        (x - grid.bounds.minX) / (grid.bounds.maxX - grid.bounds.minX),
        (z - grid.bounds.minZ) / (grid.bounds.maxZ - grid.bounds.minZ),
      ));
  T.offsetAt = (x, z) => (T.published && T.inside(x, z) ? T.height(x, z) - T.baseHeight(x, z) : 0);
  T.published = false;
  const shape = (g) => {
    const tex = g.texture?.t || g.texture;
    const w = g.width ?? g.n ?? g.nx ?? tex?.width,
      h = (typeof g.height === 'number' ? g.height : undefined) ?? g.rows ?? g.nz ?? g.n ?? tex?.height ?? w;
    let bounds = g.bounds;
    const x0 = g.x0 ?? g.minX,
      z0 = g.z0 ?? g.minZ;
    if (!bounds && g.cell && x0 !== undefined)
      bounds = {
        minX: x0 - g.cell / 2,
        minZ: z0 - g.cell / 2,
        maxX: x0 - g.cell / 2 + w * g.cell,
        maxZ: z0 - g.cell / 2 + h * g.cell,
      };
    let heights = g.heights || g.data || (typeof g.height === 'object' ? g.height : null);
    if (heights && !(heights instanceof Float32Array)) heights = Float32Array.from(heights);
    return { w, h, bounds, heights, tex };
  };
  const sampleFn = (fn, b, w, h) => {
    const H = new Float32Array(w * h),
      sx = (b.maxX - b.minX) / w,
      sz = (b.maxZ - b.minZ) / h;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) H[j * w + i] = fn(b.minX + (i + 0.5) * sx, b.minZ + (j + 0.5) * sz);
    return H;
  };
  const readTex = async (tex) => {
    const ch = {
      r32float: [1, 4],
      rg32float: [2, 4],
      rgba32float: [4, 4],
      r16float: [1, 2],
      rg16float: [2, 2],
      rgba16float: [4, 2],
    }[tex.format];
    if (!ch) throw new Error(`terrain height texture must be a float format, got ${tex.format}`);
    if (!(tex.usage & GPUTextureUsage.COPY_SRC))
      throw new Error('terrain height texture needs COPY_SRC usage, or pass heights as well');
    const bytes = await readTexture(device, tex, ch[0] * ch[1]),
      n = tex.width * tex.height,
      out = new Float32Array(n);
    const src = ch[1] === 4 ? new Float32Array(bytes.buffer) : new Uint16Array(bytes.buffer);
    for (let i = 0; i < n; i++) out[i] = ch[1] === 4 ? src[i * ch[0]] : fromHalf(src[i * ch[0]]);
    return out;
  };
  const apply = (g) => {
    const fn = g.heightAt || g.fn || (typeof g.height === 'function' ? g.height : null);
    let { w, h, bounds, heights } = shape(g);
    if (fn) {
      T.exact = fn;
      if (!heights) {
        w ??= T.width;
        h ??= T.rows;
        bounds ||= T.bounds;
        heights = sampleFn(fn, bounds, w, h);
      }
    } else if (heights) T.exact = null;
    const list = g.details || (g.detail ? [g.detail] : null);
    if (list) {
      const L4 = list.slice(0, 4).map((d) => {
        const s = shape(d);
        const df = d.heightAt || d.fn;
        if (!s.heights && df) s.heights = sampleFn(df, s.bounds, s.w, s.h);
        if (!s.heights || s.heights.length !== s.w * s.h) throw new Error('terrain.set: detail heights size mismatch');
        return {
          bounds: { ...s.bounds },
          width: s.w,
          rows: s.h,
          heights: s.heights,
          sizeX: s.bounds.maxX - s.bounds.minX,
          sizeZ: s.bounds.maxZ - s.bounds.minZ,
        };
      });
      const W = Math.max(1, ...L4.map((d) => d.width)),
        H = Math.max(1, ...L4.map((d) => d.rows));
      T.detailTexture?.destroy();
      T.detailTexture = device.createTexture({
        label: 'terrain.detail',
        size: [W, H, Math.max(1, L4.length)],
        format: 'r32float',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      L4.forEach((d, l) => {
        if (d.width !== W || d.rows !== H) {
          const o = new Float32Array(W * H);
          for (let j = 0; j < H; j++)
            for (let i = 0; i < W; i++) o[j * W + i] = bil(d.heights, d.width, d.rows, (i + 0.5) / W, (j + 0.5) / H);
          d.heights = o;
          d.width = W;
          d.rows = H;
        }
        d.texel = d.sizeX / W;
        device.queue.writeTexture({ texture: T.detailTexture, origin: [0, 0, l] }, d.heights, { bytesPerRow: W * 4 }, [
          W,
          H,
        ]);
      });
      T.details = L4;
      T.detail = L4[0] || null;
      T.detailView = T.detailTexture.createView({ dimension: '2d-array' });
    }
    if (heights || list) T.published = true;
    if (!heights && !g.cover) {
      T.version++;
      T.onChange?.();
      return T;
    }
    const width = heights ? (w ?? T.width) : T.width,
      height = heights ? (h ?? T.rows) : T.rows;
    heights ||= T.heights;
    if (heights.length !== width * height)
      throw new Error(`terrain.set: ${heights.length} heights for ${width}x${height}`);
    const nb = bounds || T.bounds;
    let cw = T.coverWidth,
      ch = T.coverHeight,
      cover = T.coverData;
    if (g.cover) {
      cw = g.cover.width ?? g.cover.n;
      ch = g.cover.height ?? g.cover.n ?? cw;
      cover = packCover({ ...g.cover, width: cw, height: ch }, cw, ch);
      stampBuildings(cover, cw, ch, nb, grid.buildings);
      T.coverPublished = true;
    } else if (
      nb.minX !== T.bounds.minX ||
      nb.minZ !== T.bounds.minZ ||
      nb.maxX !== T.bounds.maxX ||
      nb.maxZ !== T.bounds.maxZ
    ) {
      const N = cw * ch * 4,
        o = new Uint8Array(N * 2);
      for (let j = 0; j < ch; j++)
        for (let i = 0; i < cw; i++) {
          const x = nb.minX + ((i + 0.5) / cw) * (nb.maxX - nb.minX),
            z = nb.minZ + ((j + 0.5) / ch) * (nb.maxZ - nb.minZ);
          const si = Math.min(cw - 1, Math.max(0, Math.floor(((x - T.bounds.minX) / T.sizeX) * cw))),
            sj = Math.min(ch - 1, Math.max(0, Math.floor(((z - T.bounds.minZ) / T.sizeZ) * ch)));
          for (let k = 0; k < 4; k++) {
            o[(j * cw + i) * 4 + k] = cover[(sj * cw + si) * 4 + k];
            o[N + (j * cw + i) * 4 + k] = cover[N + (sj * cw + si) * 4 + k];
          }
        }
      cover = o;
    }
    upload({ bounds: nb, width, height, heights, coverWidth: cw, coverHeight: ch, cover });
    T.onChange?.();
    return T;
  };
  T.set = (g) => {
    const need = (d) => d && d.texture && !(d.heights || d.data || typeof d.height === 'object');
    const list = g.details || (g.detail ? [g.detail] : []);
    if (!need(g) && !list.some(need)) return apply(g);
    const fill = async (d) => (need(d) ? { ...d, heights: await readTex(d.texture.t || d.texture) } : d);
    return (async () =>
      apply({
        ...(await fill(g)),
        ...(list.length && { details: await Promise.all(list.map(fill)), detail: undefined }),
      }))();
  };
  T.publish = T.set;
  const LAYERS = ['canopy', 'surface'],
    LN = 1024;
  T.layers = {};
  T.setLayer = (name, src) => {
    const l = LAYERS.indexOf(name);
    if (l < 0) throw new Error(`unknown terrain layer '${name}'`);
    if (!T.layerTexture) {
      T.layerTexture = device.createTexture({
        label: 'terrain.layers',
        size: [LN, LN, 2],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      T.layerView = T.layerTexture.createView({ dimension: '2d-array' });
    }
    const view = T.layerTexture.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1 });
    T.layers[name] = { view, size: LN, format: 'rgba8unorm' };
    if (src?.data) {
      const w = src.width,
        h = src.height ?? w,
        f = src.data instanceof Float32Array ? 255 : 1;
      let d = src.data;
      if (w !== LN || h !== LN || f !== 1) {
        d = new Uint8Array(LN * LN * 4);
        for (let j = 0; j < LN; j++)
          for (let i = 0; i < LN; i++) {
            const q = (Math.floor(((j + 0.5) / LN) * h) * w + Math.floor(((i + 0.5) / LN) * w)) * 4;
            for (let k = 0; k < 4; k++) d[(j * LN + i) * 4 + k] = Math.max(0, Math.min(255, src.data[q + k] * f));
          }
      }
      device.queue.writeTexture({ texture: T.layerTexture, origin: [0, 0, l] }, d, { bytesPerRow: LN * 4 }, [LN, LN]);
    }
    T.onLayer?.();
    return T.layers[name];
  };
  return T;
}
