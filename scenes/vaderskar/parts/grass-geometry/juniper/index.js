import { traceView, viewPoint, stepOf, RES_EPS, RES_A, RES_B } from './light.js';
import { viewBasis } from './views.js';
import { shader } from './shader.js';

export const claims = ['s0', 's1', 's2', 's6', 's9', 's14', 's15'];

async function loadBin(env, f) {
  if (env.load) return env.load(f);
  let b = await (await fetch(new URL('./' + f, import.meta.url))).arrayBuffer();
  const h = new Uint8Array(b);
  if (h[0] === 0x1f && h[1] === 0x8b)
    b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return b;
}
async function loadPixels(env, f) {
  const b = await loadBin(env, f);
  const img = await createImageBitmap(new Blob([b], { type: 'image/webp' }), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const k = /^[ab]\./.test(f) ? 2 : 1,
    cv = new OffscreenCanvas(img.width * k, img.height * k),
    cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(img, 0, 0, cv.width, cv.height);
  img.close?.();
  return cx.getImageData(0, 0, cv.width, cv.height).data;
}

export async function createGrass(env) {
  const none = { update() {}, stats: () => ({ instances: 0 }), dispose() {}, liveSun: true };
  if (env.layers && env.layers.shrubs === false) return none;
  const { device: dev, ground: G, layout: L } = env;
  const t0 = performance.now();
  const P = (k, d) => (env.param ? +env.param(k, d) : d);
  const want = env.claims ? new Set(env.claims) : new Set(claims);
  const heroes = (G.heroes || L.shrubs || []).filter(
    (h) => h && want.has(h.id) && (h.species ?? 'juniper') === 'juniper',
  );
  if (!heroes.length) return none;
  const [raw, IA, IB, IC, ID] = await Promise.all([
    loadBin(env, 'juniper.bin'),
    loadPixels(env, 'a.webp'),
    loadPixels(env, 'b.webp'),
    loadPixels(env, 'c.webp'),
    loadPixels(env, 'd.webp'),
  ]);
  const jl = new DataView(raw).getUint32(4, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, jl)));
  const base = 8 + jl,
    AW = meta.AW,
    AH = meta.AH;
  const tLoad = performance.now() - t0;
  const K = {
    selfShadow: [1, 0, 2.5],
    translucency: [1, 0, 3],
    sway: [1, 0, 4],
    gain: [1, 0.3, 3],
    sky: [1, 0, 3],
    form: [0.7, 0, 1],
    grain: [1, 0, 3],
    sheen: [0.6, 0, 4],
  };
  const prm = { debug: 0, ext: 1, cover: 1.15 },
    knobs = { debug: 0 };
  for (const k in K) {
    prm[k] = K[k][0];
    knobs[k] = { value: K[k][0], min: K[k][1], max: K[k][2], step: 0.01 };
  }
  for (const k in prm) prm[k] = P(k, prm[k]);
  const T0 = new Uint8Array(AW * AH * 4),
    T1 = new Uint8Array(AW * AH * 4),
    DP = new Uint8Array(AW * AH),
    HW = AW >> 1;
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const j = y * AW + x,
        i = j * 4,
        c = ((y >> 1) * HW + (x >> 1)) * 4;
      T0[i] = IA[i + 1];
      T0[i + 1] = IA[i];
      T0[i + 2] = IB[i + 1];
      T0[i + 3] = ID[c + 2];
      T1[i] = IB[i];
      T1[i + 1] = IB[i + 2];
      T1[i + 2] = IC[c + 1];
      DP[j] = ID[c + 1];
    }
  const plants = [];
  for (const h of heroes) {
    let m = meta.plants.find((q) => q.id === h.id && (!h.form || q.form === h.form));
    if (!m) m = meta.plants.find((q) => q.form === h.form);
    if (!m) continue;
    const vw = L.views?.[h.view];
    let fx = 0,
      fz = -1;
    if (vw) {
      fx = h.x - vw.position[0];
      fz = h.z - vw.position[2];
      const l = Math.hypot(fx, fz) || 1;
      fx /= l;
      fz /= l;
    }
    const rx = -fz,
      rz = fx;
    const sy = (h.h || m.h) / m.h,
      sx = (h.r || m.r) / m.r;
    plants.push({ h, m, rx, rz, sx, sy, y: G.heightAt(h.x, h.z), idx: plants.length });
  }
  if (!plants.length) return none;
  const toW = (pl, v) => [pl.rx * v[0] - pl.rz * v[2], v[1], pl.rz * v[0] + pl.rx * v[2]];
  const toL = (pl, v) => [pl.rx * v[0] + pl.rz * v[2], v[1], -pl.rz * v[0] + pl.rx * v[2]];
  const verts = [],
    inds = [],
    vdata = [];
  const occluders = [];
  let nv = 0;
  for (const pl of plants) {
    const { h, m, sx, sy } = pl;
    const H = (m.ground ? m.h : m.hi[1]) * sy,
      drape = m.drape ?? 0.25;
    const gn = 21,
      gx0 = m.lo[0] * sx - 0.3,
      gz0 = m.lo[2] * sx - 0.3,
      gdx = ((m.hi[0] - m.lo[0]) * sx + 0.6) / (gn - 1),
      gdz = ((m.hi[2] - m.lo[2]) * sx + 0.6) / (gn - 1);
    const gg = new Float32Array(gn * gn);
    for (let j = 0; j < gn; j++)
      for (let i = 0; i < gn; i++) {
        const w = toW(pl, [gx0 + i * gdx, 0, gz0 + j * gdz]);
        gg[j * gn + i] = Math.max(-2.5, Math.min(2.5, G.heightAt(h.x + w[0], h.z + w[2]) - pl.y));
      }
    const MG = m.ground;
    const bAt = (x, z) => {
      const a = Math.max(0, Math.min(MG.n - 1.001, (x - MG.x0) / MG.dx)),
        b = Math.max(0, Math.min(MG.n - 1.001, (z - MG.z0) / MG.dz)),
        i = a | 0,
        j = b | 0,
        u = a - i,
        v = b - j,
        o = j * MG.n + i,
        g = MG.g;
      return (g[o] * (1 - u) + g[o + 1] * u) * (1 - v) + (g[o + MG.n] * (1 - u) + g[o + MG.n + 1] * u) * v;
    };
    const gAt = (x, z) => {
      const a = Math.max(0, Math.min(gn - 1.001, (x - gx0) / gdx)),
        b = Math.max(0, Math.min(gn - 1.001, (z - gz0) / gdz)),
        i = a | 0,
        j = b | 0,
        u = a - i,
        v = b - j,
        o = j * gn + i;
      return (gg[o] * (1 - u) + gg[o + 1] * u) * (1 - v) + (gg[o + gn] * (1 - u) + gg[o + gn + 1] * u) * v;
    };
    const place = (p) => {
      const x = p[0] * sx,
        y = p[1] * sy,
        z = p[2] * sx;
      if (MG) {
        const w = toW(pl, [x, 0, z]);
        return [h.x + w[0], pl.y + (p[1] - bAt(p[0], p[2])) * sy + gAt(x, z), h.z + w[2]];
      }
      let f = Math.max(0, Math.min(1, y / (H * 0.6)));
      f = f * f * (3 - 2 * f);
      const k = drape >= 1 ? 1 : 0.85 + (drape - 0.85) * f;
      const w = toW(pl, [x, 0, z]);
      return [h.x + w[0], pl.y + y + k * gAt(x, z), h.z + w[2]];
    };
    pl.views = [];
    for (const v of m.views) {
      const { V, X, Y } = viewBasis(v.V);
      const vi = vdata.length / 16;
      const Vw = toW(pl, V),
        Xw = toW(pl, X),
        Yw = toW(pl, Y);
      vdata.push(...Vw, pl.idx, ...Xw, 0, ...Yw, 0, ...place(m.c), MG ? 0 : 1);
      const basis = { V, X, Y },
        at = (u, w, d) => viewPoint(m.c, v, basis, u, w, d, [0, 0, 0]);
      const dep = (x, y) => v.z0 + (DP[(v.y + y) * AW + v.x + x] / 255) * (v.z1 - v.z0);
      const cs = Math.max(8, Math.round(Math.max(v.W, v.H) / 24));
      const gw = Math.ceil(v.W / cs),
        gh = Math.ceil(v.H / cs);
      const cov = new Float32Array(gw * gh),
        ds = new Float32Array(gw * gh);
      for (let y = 0; y < v.H; y++)
        for (let x = 0; x < v.W; x++) {
          const a = T0[((v.y + y) * AW + v.x + x) * 4] / 255;
          if (a < 0.04) continue;
          const c = ((y / cs) | 0) * gw + ((x / cs) | 0);
          cov[c] += a;
          ds[c] += a * dep(x, y);
        }
      let mean = 0,
        mt = 0;
      for (let c = 0; c < gw * gh; c++) {
        mean += ds[c];
        mt += cov[c];
      }
      mean /= mt || 1;
      const vw1 = gw + 1,
        vh1 = gh + 1,
        cellM = (cs * 2 * v.hw) / v.W;
      let Z = new Float32Array(vw1 * vh1);
      const Wt = new Float32Array(vw1 * vh1);
      for (let j = 0; j < vh1; j++)
        for (let i = 0; i < vw1; i++) {
          let s = 0,
            w = 0;
          for (let b = -1; b <= 0; b++)
            for (let a = -1; a <= 0; a++) {
              const cx = i + a,
                cy = j + b;
              if (cx < 0 || cy < 0 || cx >= gw || cy >= gh) continue;
              const c = cy * gw + cx;
              s += ds[c];
              w += cov[c];
            }
          const k = j * vw1 + i;
          Wt[k] = Math.min(1, w / (cs * cs));
          Z[k] = w > 0 ? s / w : mean;
        }
      const Z0 = Z.slice(),
        hk = MG ? 0.6 : 0.12;
      for (let it = 0; it < 24; it++)
        for (let jj = 0; jj < vh1; jj++)
          for (let ii = 0; ii < vw1; ii++) {
            const i = it & 1 ? gw - ii : ii,
              j = it & 1 ? gh - jj : jj,
              k = j * vw1 + i;
            let s = 0,
              n = 0;
            if (i > 0) {
              s += Z[k - 1];
              n++;
            }
            if (i < gw) {
              s += Z[k + 1];
              n++;
            }
            if (j > 0) {
              s += Z[k - vw1];
              n++;
            }
            if (j < gh) {
              s += Z[k + vw1];
              n++;
            }
            const hold = Wt[k] * hk;
            Z[k] = (s / n) * (1 - hold) + Z0[k] * hold;
          }
      if (!MG) {
        const lim = cellM * 0.9;
        const ease = (k, o) => {
          const d = Z[o] - Z[k],
            e = Math.abs(d) - lim;
          if (e > 0) {
            const q = Math.sign(d) * e * 0.5;
            Z[k] += q;
            Z[o] -= q;
          }
        };
        for (let it = 0; it < 6; it++)
          for (let j = 0; j < vh1; j++)
            for (let i = 0; i < vw1; i++) {
              const k = j * vw1 + i;
              if (i < gw) ease(k, k + 1);
              if (j < gh) ease(k, k + vw1);
            }
      }
      const first = inds.length,
        vmap = new Int32Array(vw1 * vh1).fill(-1);
      const vert = (i, j) => {
        const k = j * vw1 + i;
        if (vmap[k] >= 0) return vmap[k];
        const u = Math.min(1, (i * cs) / v.W),
          t = Math.min(1, (j * cs) / v.H);
        const lp = at(u, t, Z[k]),
          wp = place(lp);
        verts.push(
          wp[0],
          wp[1],
          wp[2],
          (v.x + u * v.W) / AW,
          (v.y + t * v.H) / AH,
          vi,
          Math.max(0, (MG ? lp[1] - bAt(lp[0], lp[2]) : lp[1]) * sy),
          0,
        );
        return (vmap[k] = nv++);
      };
      for (let j = 0; j < gh; j++)
        for (let i = 0; i < gw; i++) {
          if (cov[j * gw + i] < 0.3) continue;
          const a = vert(i, j),
            b = vert(i + 1, j),
            c = vert(i, j + 1),
            d = vert(i + 1, j + 1);
          inds.push(a, c, b, b, c, d);
        }
      pl.views.push({ v, V, X, Y, Vw, at, dep, first, count: inds.length - first, vi, lit: -1 });
    }
    const o = m.occ,
      ob = new Uint8Array(raw, base + o.off, o.n * 4);
    pl.opos = new Float32Array(o.n * 3);
    pl.oarea = new Float32Array(o.n);
    pl.occ = { pos: pl.opos, area: pl.oarea, cs: o.cs };
    for (let i = 0; i < o.n; i++) {
      for (let k = 0; k < 3; k++) pl.opos[i * 3 + k] = o.lo[k] + (ob[i * 4 + k] / 255) * (o.hi[k] - o.lo[k]);
      pl.oarea[i] = (ob[i * 4 + 3] / 255) ** 2 * o.amax;
    }
    pl.c = place(m.c);
    pl.H = H;
    pl.R = Math.hypot((m.hi[0] - m.lo[0]) * sx, (m.hi[1] - m.lo[1]) * sy, (m.hi[2] - m.lo[2]) * sx) / 2 + 0.3;
    pl.rh = (Math.max(m.hi[0] - m.lo[0], m.hi[2] - m.lo[2]) * sx) / 2;
    if (MG)
      for (const [ox, oz, r] of m.occs || [[m.c[0], m.c[2], (pl.rh * 0.6) / sx]]) {
        const w = toW(pl, [ox * sx, 0, oz * sx]);
        occluders.push({
          x: h.x + w[0],
          y: G.heightAt(h.x + w[0], h.z + w[2]),
          z: h.z + w[2],
          h: H * 0.8,
          r: r * sx,
          density: 0.5,
        });
      }
    else
      occluders.push({
        x: pl.c[0],
        y: G.heightAt(pl.c[0], pl.c[2]),
        z: pl.c[2],
        h: H * 0.9,
        r: Math.max(0.3, pl.rh * 0.8),
        density: 0.6,
      });
  }
  const U = GPUBufferUsage,
    S = GPUShaderStage,
    TU = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
  const mk = (data, usage) => {
    const b = dev.createBuffer({ size: Math.max(16, data.byteLength), usage: usage | U.COPY_DST });
    dev.queue.writeBuffer(b, 0, data);
    return b;
  };
  const vb = mk(new Float32Array(verts), U.VERTEX),
    ib = mk(new Uint32Array(inds), U.INDEX);
  verts.length = inds.length = 0;
  const PD = new Float32Array(plants.length * 20);
  for (const pl of plants) {
    const t = pl.m.tint || [1, 1, 1];
    const m = pl.m;
    PD.set(
      [
        pl.c[0],
        pl.y,
        pl.c[2],
        pl.H,
        ...t,
        m.k2 ?? 1,
        pl.rh,
        m.sway ?? 1,
        pl.idx * 1.7,
        m.sky ?? 1,
        m.wood ?? 1,
        m.ground ? 1 : 0,
        m.tr ?? 1,
        m.grain ?? 1,
        m.hot ?? 0,
        m.warm ?? 0,
        m.lift ?? 0,
        m.relief ?? 0,
      ],
      pl.idx * 20,
    );
  }
  const pb = mk(PD, U.STORAGE),
    vdb = mk(new Float32Array(vdata), U.STORAGE);
  const NM = 5;
  const t0x = dev.createTexture({ size: [AW, AH], mipLevelCount: NM, format: 'rgba8unorm', usage: TU });
  const t1x = dev.createTexture({ size: [AW, AH], mipLevelCount: NM, format: 'rgba8unorm', usage: TU });
  const t2x = dev.createTexture({ size: [HW, AH >> 1], format: 'rgba8unorm', usage: TU });
  dev.queue.writeTexture({ texture: t2x }, ID, { bytesPerRow: HW * 4 }, [HW, AH >> 1]);
  const down = (src, cov, w, h, first) => {
    const w2 = w >> 1,
      h2 = h >> 1,
      d = new Uint8Array(w2 * h2 * 4),
      r = w * 4;
    for (let y = 0; y < h2; y++)
      for (let x = 0; x < w2; x++) {
        const a = (y * 2 * w + x * 2) * 4,
          b = a + 4,
          c = a + r,
          e = c + 4,
          q = (y * w2 + x) * 4;
        const wa = cov[a] + 1,
          wb = cov[b] + 1,
          wc = cov[c] + 1,
          we = cov[e] + 1,
          iw = 1 / (wa + wb + wc + we);
        for (let k = 0; k < 4; k++)
          d[q + k] = (src[a + k] * wa + src[b + k] * wb + src[c + k] * wc + src[e + k] * we) * iw + 0.5;
        if (first) d[q] = (src[a] + src[b] + src[c] + src[e] + 2) >> 2;
      }
    return d;
  };
  const grab = (T, v) => {
    const d = new Uint8Array(v.W * v.H * 4);
    for (let y = 0; y < v.H; y++)
      d.set(T.subarray(((v.y + y) * AW + v.x) * 4, ((v.y + y) * AW + v.x + v.W) * 4), y * v.W * 4);
    return d;
  };
  const upload = (tex, v, d, covs) => {
    let w = v.W,
      h = v.H;
    for (let l = 0; l < NM; l++) {
      dev.queue.writeTexture({ texture: tex, mipLevel: l, origin: [v.x >> l, v.y >> l] }, d, { bytesPerRow: w * 4 }, [
        w,
        h,
      ]);
      if (l < NM - 1) {
        d = down(d, covs[l], w, h, false);
        w >>= 1;
        h >>= 1;
      }
    }
  };
  const done = new Set();
  for (const pl of plants)
    for (const vw of pl.views) {
      const v = vw.v;
      let d = grab(T0, v),
        w = v.W,
        h = v.H;
      vw.covs = [d];
      for (let l = 0; l < NM; l++) {
        if (!done.has(v))
          dev.queue.writeTexture(
            { texture: t0x, mipLevel: l, origin: [v.x >> l, v.y >> l] },
            d,
            { bytesPerRow: w * 4 },
            [w, h],
          );
        if (l < NM - 1) {
          d = down(d, d, w, h, true);
          vw.covs.push(d);
          w >>= 1;
          h >>= 1;
        }
      }
      done.add(v);
    }
  let sun = [0, 1, 0],
    gen = 0,
    relightMs = 0;
  const fineK = P('fine', 1);
  function light(pl, vw) {
    if (vw.lit === gen) return;
    vw.lit = gen;
    const ta = performance.now();
    const v = vw.v,
      Ls = toL(pl, sun),
      cov = vw.covs[0],
      n = v.W * v.H;
    if (!vw.cv) {
      vw.cv = new Uint8Array(n);
      vw.dp = new Uint8Array(n);
      for (let y = 0; y < v.H; y++) {
        vw.dp.set(DP.subarray((v.y + y) * AW + v.x, (v.y + y) * AW + v.x + v.W), y * v.W);
      }
      for (let i = 0; i < n; i++) vw.cv[i] = cov[i * 4];
    }
    const step = stepOf(v),
      T = traceView(pl.m.c, v, vw, vw.cv, vw.dp, pl.occ, Ls, pl.m.k, step);
    let mean = 0,
      cnt = 0;
    for (let i = 0; i < T.vis.length; i++)
      if (T.vis[i] >= 0) {
        mean += T.vis[i];
        cnt++;
      }
    mean /= cnt || 1;
    const d = grab(T1, v),
      k0 = (fineK * RES_A) / 127.5,
      kx = ((fineK * RES_B) / 127.5) * Ls[0],
      kz = ((fineK * RES_B) / 127.5) * Ls[2];
    for (let y = 0; y < v.H; y++) {
      const r = ((y / step) | 0) * T.w;
      for (let x = 0; x < v.W; x++) {
        const i = y * v.W + x,
          g = (v.y + y) * AW + v.x + x,
          hc = (((v.y + y) >> 1) * HW + ((v.x + x) >> 1)) * 4;
        let c = T.vis[r + ((x / step) | 0)];
        if (c < 0) c = mean;
        const f =
          (c + RES_EPS) * Math.exp((IA[g * 4 + 2] - 127.5) * k0 + (IC[hc] - 127.5) * kx + (IC[hc + 2] - 127.5) * kz) -
          RES_EPS;
        d[i * 4 + 3] = Math.sqrt(Math.max(0, Math.min(1, f))) * 255;
      }
    }
    upload(t1x, v, d, vw.covs);
    relightMs += performance.now() - ta;
  }
  const setDir = (d) => {
    const l = Math.hypot(d[0], d[1], d[2]);
    sun = [d[0] / l, d[1] / l, d[2] / l];
    gen++;
    for (const pl of plants) {
      let b = pl.views[0],
        bd = -2;
      for (const vw of pl.views) {
        const s = vw.Vw[0] * sun[0] + vw.Vw[1] * sun[1] + vw.Vw[2] * sun[2];
        if (s > bd) {
          bd = s;
          b = vw;
        }
      }
      pl.shadow = b;
      light(pl, pl.last || pl.views[0]);
    }
  };
  setDir(env.sun.dir);
  const samp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const ub = dev.createBuffer({ size: 128, usage: U.UNIFORM | U.COPY_DST });
  const alb = [P('ar', 0.088), P('ag', 0.104), P('ab', 0.042)],
    tip = [P('tr', 0.14), P('tg', 0.142), P('tb', 0.05)];
  const writeU = () =>
    dev.queue.writeBuffer(
      ub,
      0,
      new Float32Array([
        prm.selfShadow,
        prm.translucency,
        prm.sway,
        prm.gain,
        prm.sky,
        prm.form,
        prm.grain,
        prm.sheen,
        prm.debug,
        prm.ext,
        prm.cover,
        0,
        ...alb,
        0,
        ...tip,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
      ]),
    );
  writeU();
  const fb = dev.createBuffer({ size: 64 * 16, usage: U.STORAGE | U.COPY_DST });
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: S.VERTEX | S.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: S.VERTEX | S.FRAGMENT, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: S.VERTEX | S.FRAGMENT, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: S.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: S.FRAGMENT, texture: {} },
      { binding: 5, visibility: S.FRAGMENT, texture: {} },
      { binding: 6, visibility: S.FRAGMENT, sampler: {} },
      { binding: 7, visibility: S.FRAGMENT, texture: {} },
    ],
  });
  const bg = dev.createBindGroup({
    layout: bgl,
    entries: [
      { buffer: ub },
      { buffer: pb },
      { buffer: vdb },
      { buffer: fb },
      t0x.createView(),
      t1x.createView(),
      samp,
      t2x.createView(),
    ].map((resource, binding) => ({ binding, resource })),
  });
  const list = [],
    FD = new Float32Array(64 * 4);
  const turn = P('turn', 0.6),
    band = P('band', 0.07);
  const nearest = (pl, d) => {
    let a = null,
      b = null,
      da = 9,
      db = 9;
    for (const vw of pl.views) {
      let an = Math.acos(Math.max(-1, Math.min(1, vw.Vw[0] * d[0] + vw.Vw[1] * d[1] + vw.Vw[2] * d[2])));
      if (vw.v.key) an = Math.max(0, an - 0.03);
      if (an < da) {
        b = a;
        db = da;
        a = vw;
        da = an;
      } else if (an < db) {
        b = vw;
        db = an;
      }
    }
    return [a, b, da, db];
  };
  const dirTo = (pl, e) => {
    const d = [e[0] - pl.c[0], e[1] - pl.c[1], e[2] - pl.c[2]],
      l = Math.hypot(...d) || 1;
    return [d[0] / l, d[1] / l, d[2] / l];
  };
  const yaw = (vw, d) => {
    if (!turn || vw.Vw[1] > 0.95) return 0;
    const c = vw.Vw[2] * d[0] - vw.Vw[0] * d[2],
      s = vw.Vw[0] * d[0] + vw.Vw[2] * d[2];
    return Math.max(-0.3, Math.min(0.3, Math.atan2(c, s) * turn));
  };
  function select(f) {
    list.length = 0;
    const M = f.viewProj,
      cam = f.camPos,
      held = f.shot && f.lodEye ? f.lodEye : null;
    for (const pl of plants) {
      const [x, y, z] = pl.c;
      if (M) {
        let out = false;
        for (let k = 0; k < 4 && !out; k++) {
          const a = k >> 1,
            sg = k & 1 ? -1 : 1;
          const A = M[3] + sg * M[a],
            B = M[7] + sg * M[4 + a],
            C = M[11] + sg * M[8 + a],
            D = M[15] + sg * M[12 + a];
          if ((A * x + B * y + C * z + D) / (Math.hypot(A, B, C) || 1) < -pl.R) out = true;
        }
        if (out) continue;
      }
      if (list.length > 60) break;
      const d = dirTo(pl, cam);
      const [a, b, da, db] = nearest(pl, held ? dirTo(pl, held) : d);
      const w = b && !held ? Math.min(1, 0.5 + (0.5 * (db - da)) / band) : 1;
      light(pl, a);
      pl.last = a;
      if (w < 0.98) {
        light(pl, b);
        list.push([a, w, yaw(a, d)], [b, -w, yaw(b, d)]);
      } else list.push([a, 1, yaw(a, d)]);
    }
    list.forEach((e, i) => {
      FD[i * 4] = e[1];
      FD[i * 4 + 1] = Math.cos(e[2]);
      FD[i * 4 + 2] = Math.sin(e[2]);
    });
    if (list.length) dev.queue.writeBuffer(fb, 0, FD, 0, list.length * 4);
  }
  const src = env.commonWGSL || '';
  const handle = env.addDrawable({
    label: 'juniper',
    code: shader({ fast: /fn\s+gSunVis1\s*\(/.test(src), gust: /fn\s+gGust\s*\(/.test(src), lit: !!env.hasLit }),
    bindGroupLayout: bgl,
    bindGroup: bg,
    castShadow: true,
    maxCascade: 3,
    bake: false,
    cullMode: 'none',
    contactClass: 'shrub',
    vertexBuffers: [
      {
        arrayStride: 32,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x2' },
          { shaderLocation: 2, offset: 20, format: 'float32x3' },
        ],
      },
    ],
    draw(p, f) {
      select(f);
      if (!list.length) return;
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      list.forEach(([vw], i) => p.drawIndexed(vw.count, 1, vw.first, 0, i));
    },
    drawShadow(p, f) {
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      for (const pl of plants) p.drawIndexed(pl.shadow.count, 1, pl.shadow.first, 0, 0);
    },
  });
  const ms = Math.round(performance.now() - t0);
  return {
    update() {},
    setSun(dir, s) {
      setDir(dir?.dir || s?.dir || dir);
    },
    occluders,
    params: knobs,
    setParams(o) {
      for (const k in o) if (k in prm) prm[k] = +o[k];
      writeU();
    },
    stats: () => ({
      instances: plants.length,
      views: vdata.length / 16,
      triangles: list.reduce((a, e) => a + e[0].count / 3, 0),
      atlas: AW + 'x' + AH,
      ms,
      loadMs: Math.round(tLoad),
      relightMs: Math.round(relightMs),
    }),
    dispose() {
      handle.hidden = true;
      for (const b of [vb, ib, pb, vdb, ub, fb, t0x, t1x, t2x]) b.destroy();
    },
  };
}
