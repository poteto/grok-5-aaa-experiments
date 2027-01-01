import { readPack, unpackE } from './pack.js';
import { decode, CB } from './codec.js';
import { sunRaster, sunDepth } from './trace.js';
import { typeTable } from './types.js';
import { leafShader, MESH, CHUNK } from './leafshader.js';

const CLASSES = ['fine', 'mid', 'far', 'card'];

export function loadPlants(buf) {
  const K = readPack(buf);
  let total = 0;
  for (const m of K.H.models) total += m.n;
  const D = new Uint32Array(Math.max(1, total) * 4);
  let at = 0;
  const byName = {};
  for (const m of K.H.models) {
    m.first = at;
    m.D = D.subarray(at * 4, (at + m.n) * 4);
    decode(K.u8(m.off, m.n * CB), m.n, m.D);
    at += m.n;
    m.baked = (m.suns || []).map((s) => ({ dir: s.dir, v: K.u8(s.off, m.n) }));
    byName[m.name] = m;
  }
  return { K, D, models: K.H.models, byName, total, H: K.H };
}

export function lightModel(m, d) {
  let hit = m.baked.find((s) => s.dir[0] * d[0] + s.dir[1] * d[1] + s.dir[2] * d[2] > 0.999);
  if (!hit) {
    m.E ||= unpackE(m.D, m.n, m.lo, m.size);
    const u = new Uint8Array(m.n),
      nf = m.nl + m.nc;
    const part = (a, b, fn, o) => {
      if (b > a) u.set(fn(m.E.subarray(a * 12, b * 12), b - a, d, o), a);
    };
    part(
      0,
      m.nl,
      m.soft ? sunDepth : sunRaster,
      m.soft ? { cell: 0.05, maxN: 200, k: 0.8, bias: 0.05 } : { ...(m.trace || {}), cell: 0.012, maxN: 500 },
    );
    part(m.nl, nf, sunDepth, { cell: 0.08, maxN: 128, k: 0.7, bias: 0.1 });
    if (m.nw) part(nf, m.n, sunDepth, { cell: 0.05, maxN: 128, k: 1 });
    hit = { dir: d.slice(), v: u };
    m.baked.push(hit);
    if (m.baked.length > 8) m.baked.splice(4, 1);
  }
  if (m.cur === hit) return false;
  m.cur = hit;
  const D = m.D,
    v = hit.v;
  for (let i = 0; i < m.n; i++) D[i * 4 + 3] = ((D[i * 4 + 3] & 0xff00ffff) | (v[i] << 16)) >>> 0;
  return true;
}

export function createLeafRenderer(env, lib, plants, params, tex) {
  const dev = env.device,
    U = GPUBufferUsage,
    S = GPUShaderStage;
  const mk = (data, usage, bytes = data.byteLength) => {
    const b = dev.createBuffer({ size: Math.max(256, (bytes + 3) & ~3), usage: usage | U.COPY_DST });
    if (data) dev.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, bytes);
    return b;
  };
  const eb = mk(lib.D, U.STORAGE);
  const N = plants.length,
    PD = new Float32Array(Math.max(1, N) * 24),
    sph = new Float32Array(N * 4);
  plants.forEach((p, i) => {
    const m = p.m,
      sx = p.sx || 1,
      sy = p.sy || 1,
      c = Math.cos(p.rot || 0),
      s = Math.sin(p.rot || 0);
    PD.set(
      [
        p.x,
        p.y,
        p.z,
        sy,
        c,
        s,
        sx,
        p.drape || 0,
        ...m.lo,
        p.phase || 0,
        ...m.size,
        p.sway ?? 1,
        ...(p.tint || [1, 1, 1]),
        p.gloss ?? 1,
        m.ext * sx * 0.9,
        m.top * sy,
        p.rough || 0,
        p.age || 0,
      ],
      i * 24,
    );
    sph.set([p.x, p.y + m.top * sy * 0.5, p.z, Math.hypot(m.ext * sx, m.top * sy * 0.5) + 0.6], i * 4);
    p.g = (sx + sy) / 2;
    p.size = Math.max(m.top * sy, m.ext * sx * 1.6);
  });
  const pb = mk(PD, U.STORAGE);
  const maxC = 40000,
    maxS = 24000,
    CB4 = new Uint32Array(maxC * 4),
    CF = new Float32Array(CB4.buffer);
  const cb = dev.createBuffer({ size: (maxC + maxS) * 16, usage: U.STORAGE | U.COPY_DST });
  const ub = dev.createBuffer({ size: 64 + 96 * 16, usage: U.UNIFORM | U.COPY_DST });
  dev.queue.writeBuffer(ub, 64, typeTable());
  const writeU = () =>
    dev.queue.writeBuffer(
      ub,
      0,
      new Float32Array([
        params.albedo,
        params.translucency,
        params.selfShadow,
        params.sway,
        params.skyLight,
        params.gloss,
        params.ageing,
        params.debug,
        params.contrast,
        params.extShadow,
        params.tt || 0,
        0,
        params.bounce,
        params.wrap ?? 0.1,
        0,
        0,
      ]),
    );
  writeU();
  const samp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const T2 = { binding: 0, visibility: S.FRAGMENT, texture: { viewDimension: '2d-array' } };
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: S.VERTEX | S.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: S.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: S.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: S.VERTEX, buffer: { type: 'read-only-storage' } },
      { ...T2, binding: 4 },
      { binding: 5, visibility: S.FRAGMENT, sampler: {} },
      { ...T2, binding: 6 },
      { ...T2, binding: 7 },
    ],
  });
  const view = (t) => t.createView({ dimension: '2d-array' });
  const bg = dev.createBindGroup({
    layout: bgl,
    entries: [
      { buffer: ub },
      { buffer: eb },
      { buffer: pb },
      { buffer: cb },
      view(tex.a),
      samp,
      view(tex.b),
      view(tex.k),
    ].map((resource, binding) => ({ binding, resource })),
  });
  const fill = (M, base = 0) => {
    const a = new Uint16Array(CHUNK * M.i.length);
    for (let k = 0; k < CHUNK; k++) M.i.forEach((v, j) => (a[k * M.i.length + j] = base + v + k * M.v.length));
    return a;
  };
  const im = fill(MESH.mid),
    ifr = fill(MESH.far, CHUNK * MESH.mid.v.length),
    both = new Uint16Array(im.length + ifr.length);
  both.set(im);
  both.set(ifr, im.length);
  const bb = mk(both, U.INDEX),
    own = (c) => {
      const a = fill(MESH[c]);
      return { b: mk(a, U.INDEX), n: a.length, o: 0 };
    };
  const idx = [own('fine'), { b: bb, n: im.length, o: 0 }, { b: bb, n: ifr.length, o: im.length }, own('card')];
  const lists = CLASSES.map(() => ({ u: new Uint32Array(maxC * 4), n: 0 }));
  for (const l of lists) l.f = new Float32Array(l.u.buffer);
  const runs = CLASSES.map(() => [0, 0]);
  let drawn = 0,
    tris = 0,
    vis = 0;
  const emit = (ci, pi, first, count, grow, total, far = 0) => {
    const l = lists[ci],
      n = Math.min(total, Math.ceil(count)),
      per = ci === 1 || ci === 2 ? Math.floor(CHUNK / Math.max(1, far)) : CHUNK;
    for (let k = 0; k < n && l.n < maxC; k += per) {
      const c = Math.min(per, n - k),
        o = l.n * 4;
      l.u[o] = first + k;
      l.u[o + 1] = pi;
      l.u[o + 2] = c | (far << 8);
      l.f[o + 3] = grow;
      l.n++;
    }
    const q = n * (per < CHUNK ? far : 1);
    drawn += q;
    tris += (q * idx[ci].n) / CHUNK / 3;
  };
  function select(pl, eye, pa, held) {
    drawn = 0;
    tris = 0;
    vis = 0;
    for (const l of lists) l.n = 0;
    const q = params.detail / pa,
      force = params.forceLod ?? -1;
    for (let i = 0; i < N; i++) {
      const x = sph[i * 4],
        y = sph[i * 4 + 1],
        z = sph[i * 4 + 2],
        r = sph[i * 4 + 3];
      let out = false;
      for (let k = 0; k < 16; k += 4)
        if (pl[k] * x + pl[k + 1] * y + pl[k + 2] * z + pl[k + 3] < -r) {
          out = true;
          break;
        }
      if (out) continue;
      const p = plants[i],
        m = p.m;
      const d = Math.max(0.5, Math.hypot(x - eye[0], y - eye[1], z - eye[2]) - r * 0.4);
      const ppm = q / d;
      if (p.size * ppm < 1.5) continue;
      vis++;
      let bias = p.bias || 1;
      if (m.face && m.side) {
        const ex = eye[0] - x,
          ez = eye[2] - z,
          c = (ex * m.face[0] + ez * m.face[1]) / (Math.hypot(ex, ez) || 1);
        bias *= m.side + (1 - m.side) * Math.min(1, Math.max(0, (c - 0.3) / 0.4));
      }
      let w = 0;
      const lpx = m.leaf * p.g * ppm * bias,
        sw = m.sw || 3.0;
      if (m.nl)
        w =
          force >= 0
            ? force < 2
              ? 1
              : 0
            : held
              ? lpx > sw
                ? 1
                : 0
              : Math.min(1, Math.max(0, (lpx - sw * 0.85) / (sw * 0.3)));
      if (w > 0) {
        if (m.sprig) {
          const k0 = Math.min(1, Math.max(0.3, (lpx / (m.full || 9)) ** 2));
          emit(3, i, m.first, m.nl * k0 * w, Math.min(2, 1 / Math.sqrt(k0)), m.nl);
        } else {
          const k0 = Math.min(1, Math.max(0.3, (lpx / (m.full || params.fullPx || 5.5)) ** 2)),
            keep = k0 * w,
            grow = Math.min(2, 1 / Math.sqrt(k0));
          const real = m.leaf * p.g * grow,
            rpx = real * ppm;
          const split =
            m.split && force < 0 && rpx > 4
              ? Math.max(1, Math.min(m.split, Math.round((real / 0.055) ** 2), Math.floor((rpx / 3) ** 2)))
              : 1;
          if (split > 1)
            emit(
              (rpx * 1.12) / Math.sqrt(split) > (m.midPx || 4.5) ? 1 : 2,
              i,
              m.first,
              m.nl * keep,
              grow,
              m.nl,
              split,
            );
          else {
            const cls =
              force === 0 || (force < 0 && lpx > (params.finePx || 16)) ? 0 : lpx > (params.midPx || 9) ? 1 : 2;
            emit(cls, i, m.first, m.nl * keep, grow, m.nl);
          }
        }
        const nw = Math.round(m.nw * (m.allWood ? (lpx > 20 ? 1 : 0.5) : lpx > 12 ? 1 : lpx > 7 ? 0.4 : 0.15) * w);
        if (nw > 0) emit(lpx > 8 ? 1 : 2, i, m.first + m.nl + m.nc, nw, 1, nw);
      }
      if (w < 1 && m.nc) {
        const cpx = m.card * p.g * ppm * Math.max(0.7, bias);
        const k0 = Math.min(1, Math.max(Math.min(1, 6 / m.nc), (cpx / 7) ** 2)),
          keep = k0 * (1 - w);
        emit(3, i, m.first + m.nl, Math.max(w > 0 ? 0 : 1, m.nc * keep), Math.min(6, 1.05 / Math.sqrt(k0)), m.nc, 1);
      }
    }
    let o = 0;
    lists.forEach((l, c) => {
      const n = Math.min(l.n, maxC - o);
      CB4.set(l.u.subarray(0, n * 4), o * 4);
      runs[c][0] = o;
      runs[c][1] = n;
      o += n;
    });
    if (o) dev.queue.writeBuffer(cb, 0, CB4, 0, o * 4);
  }
  const sOff = new Uint32Array(N + 1);
  {
    const l = lists[3];
    l.n = 0;
    for (let i = 0; i < N; i++) {
      const m = plants[i].m;
      sOff[i] = l.n;
      if (l.n < maxS - 64) {
        const keep = Math.min(1, (plants[i].hero ? 400 : 90) / Math.max(1, m.nc));
        emit(
          3,
          i,
          m.first + m.nl,
          Math.floor(m.nc * keep),
          Math.min(4, 1.15 / Math.sqrt(keep)),
          Math.floor(m.nc * keep),
          1,
        );
      }
    }
    sOff[N] = l.n;
    if (l.n) dev.queue.writeBuffer(cb, maxC * 16, l.u, 0, l.n * 4);
    l.n = 0;
  }
  let sun = [0, 1, 0];
  const shadow = (pass, f) => {
    const sh = f.shadow || { center: f.camPos, radius: 60 },
      R = (sh.radius || 60) + 6,
      c = sh.center;
    const rl = Math.hypot(sun[2], sun[0]) || 1,
      rx = sun[2] / rl,
      rz = -sun[0] / rl,
      ux = sun[1] * rz,
      uy = sun[2] * rx - sun[0] * rz,
      uz = -sun[1] * rx;
    pass.setIndexBuffer(idx[3].b, 'uint16');
    let a = -1,
      b = -1;
    const flush = () => {
      if (a >= 0 && b > a) pass.drawIndexed(idx[3].n, b - a, 0, 0, maxC + a);
      a = -1;
    };
    for (let i = 0; i < N; i++) {
      const dx = sph[i * 4] - c[0],
        dy = sph[i * 4 + 1] - c[1],
        dz = sph[i * 4 + 2] - c[2];
      if (Math.abs(dx * rx + dz * rz) > R || Math.abs(dx * ux + dy * uy + dz * uz) > R) continue;
      if (a >= 0 && sOff[i] - b > 200) flush();
      if (a < 0) a = sOff[i];
      b = sOff[i + 1];
    }
    flush();
  };
  let onFrame = () => {};
  const handles = [0, 1, 3].map((ci) => {
    const c = CLASSES[ci];
    return env.addDrawable({
      label: 'shrubs-' + c,
      code: leafShader(c),
      alpha: c === 'fine' || c === 'card' ? 'coverage' : 'opaque',
      bindGroupLayout: bgl,
      bindGroup: bg,
      castShadow: ci === 3 && params.cast !== 0,
      maxCascade: 9,
      bake: false,
      cullMode: 'none',
      vertexBuffers: [],
      draw: (p, f) => {
        onFrame(f);
        let bound = false;
        for (let k = ci; k <= (ci === 1 ? 2 : ci); k++) {
          const [o, n] = runs[k];
          if (!n || (params.hide >> k) & 1) continue;
          if (!bound) {
            p.setIndexBuffer(idx[k].b, 'uint16');
            bound = true;
          }
          p.drawIndexed(idx[k].n, n, idx[k].o, 0, o);
        }
      },
      drawShadow: ci === 3 ? shadow : () => {},
    });
  });
  const used = [...new Set(plants.map((p) => p.m))];
  return {
    select,
    writeU,
    set onFrame(f) {
      onFrame = f;
    },
    relight(s) {
      sun = s;
      let any = false;
      for (const m of used) {
        const c = Math.cos(m.rot || 0),
          sn = Math.sin(m.rot || 0);
        if (lightModel(m, [c * s[0] - sn * s[2], s[1], sn * s[0] + c * s[2]])) any = true;
      }
      if (any) dev.queue.writeBuffer(eb, 0, lib.D);
    },
    stats: () => ({ instances: N, visible: vis, elements: drawn, triangles: Math.round(tris) }),
    dispose() {
      for (const h of handles) if (h) h.hidden = true;
      for (const b of [eb, pb, cb, ub, idx[0].b, bb, idx[3].b]) b.destroy();
    },
  };
}

export function makeTexture(dev, w, h, layers, mips) {
  const t = dev.createTexture({
    size: [w, h, layers],
    mipLevelCount: mips.length,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  mips.forEach((m, l) =>
    dev.queue.writeTexture({ texture: t, mipLevel: l }, m, { bytesPerRow: (w >> l) * 4, rowsPerImage: h >> l }, [
      w >> l,
      h >> l,
      layers,
    ]),
  );
  return t;
}

export function mipChain(src, w, h, layers, keepCov) {
  const mips = [src];
  const cov0 = [];
  if (keepCov)
    for (let l = 0; l < layers; l++) {
      let c = 0;
      for (let i = 0; i < w * h; i++) if (src[(l * w * h + i) * 4 + 3] > 127) c++;
      cov0.push(c / (w * h));
    }
  let cur = src;
  while (w > 1 || h > 1) {
    const w2 = Math.max(1, w >> 1),
      h2 = Math.max(1, h >> 1),
      o = new Uint8Array(w2 * h2 * layers * 4);
    for (let l = 0; l < layers; l++) {
      const b0 = l * w * h * 4,
        b1 = l * w2 * h2 * 4;
      for (let y = 0; y < h2; y++)
        for (let x = 0; x < w2; x++) {
          const x0 = Math.min(w - 1, x * 2),
            x1 = Math.min(w - 1, x * 2 + 1),
            y0 = Math.min(h - 1, y * 2),
            y1 = Math.min(h - 1, y * 2 + 1);
          const i0 = b0 + (y0 * w + x0) * 4,
            i1 = b0 + (y0 * w + x1) * 4,
            i2 = b0 + (y1 * w + x0) * 4,
            i3 = b0 + (y1 * w + x1) * 4,
            q = b1 + (y * w2 + x) * 4;
          for (let k = 0; k < 4; k++) o[q + k] = (cur[i0 + k] + cur[i1 + k] + cur[i2 + k] + cur[i3 + k] + 2) >> 2;
        }
    }
    mips.push(o);
    cur = o;
    w = w2;
    h = h2;
    if (keepCov && w2 * h2 >= 16) {
      const c2 = o.slice();
      mips[mips.length - 1] = c2;
      for (let l = 0; l < layers; l++) {
        const b1 = l * w2 * h2 * 4,
          n = w2 * h2,
          hist = new Uint32Array(256);
        for (let i = 0; i < n; i++) hist[o[b1 + i * 4 + 3]]++;
        let acc = 0,
          th = 255;
        const want = cov0[l] * n;
        while (th > 8 && acc + hist[th] < want) acc += hist[th--];
        const g = 128 / Math.max(th, 16);
        for (let i = 0; i < n; i++) c2[b1 + i * 4 + 3] = Math.min(255, o[b1 + i * 4 + 3] * g);
      }
    }
  }
  return mips;
}
const unplane = (B, n) => {
  const o = new Uint8Array(n * 4);
  for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) o[i * 4 + k] = B[k * n + i];
  return o;
};
export function leafTextures(dev, lib) {
  const t = lib.H.tex,
    n = t.w * t.h * t.layers,
    k = lib.H.spr,
    kn = k.w * k.w * k.layers;
  return {
    a: makeTexture(dev, t.w, t.h, t.layers, mipChain(unplane(lib.K.u8(t.a, n * 4), n), t.w, t.h, t.layers, true)),
    b: makeTexture(dev, t.w, t.h, t.layers, mipChain(unplane(lib.K.u8(t.b, n * 4), n), t.w, t.h, t.layers, false)),
    k: makeTexture(dev, k.w, k.w, k.layers, mipChain(unplane(lib.K.u8(k.a, kn * 4), kn), k.w, k.w, k.layers, true)),
  };
}
