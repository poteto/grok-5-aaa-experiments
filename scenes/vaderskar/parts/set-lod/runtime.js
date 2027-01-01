// coarsest level whose measured geometric error projects to at most set-lod.error pixels. Vertices morph

import { f, v2, chartWGSL, parseShader, detailWGSL, SLOPE_WGSL } from './lodwgsl.js';
import { makeBaker, tileBake, fieldBake, latticeBake, downBake, packBake, surfWGSL, errBake } from './lodbake.js';
import { preparePieces, buildPieces } from './lodpieces.js';
import { buildOuter } from './lodouter.js';

const TUNE = {
  edge: 0.18,
  rms: 2.5,
  peak: 0.4,
  gap: 0.6,
  morph: 0.6,
  maxLattice: 16e6,
  maxTotal: 32e6,
  aoK: 1.0,
  shK: 0.85,
  G: 16,
  aniso: 4,
  extra: 2,
  ceil: 0.45,
};

const mipCount = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
const layerView = (t, l) => ({
  format: t.format,
  view: t.createView({ dimension: '2d', baseMipLevel: 0, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 }),
});

export async function createRuntime(env, sources) {
  const t0 = performance.now();
  const { ctx, device, knobs, E } = env;
  const tune = { ...TUNE, ...(globalThis.__lodTune || {}) };
  const charts = await env.charts();
  const baker = makeBaker(device);
  const live = [],
    errors = [];
  const shared = [];
  let gpuBytes = 0;
  const mkTex = (w, h, format, layers = 1, mips = true) => {
    const t = device.createTexture({
      size: [w, h, layers],
      format,
      mipLevelCount: mips ? mipCount(w, h) : 1,
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.RENDER_ATTACHMENT |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.COPY_SRC,
    });
    return [t, w * h * layers * (format === 'rgba16float' ? 8 : 4) * (mips ? 1.334 : 1)];
  };
  const G = {
    env,
    ctx,
    device,
    tune,
    baker,
    cache: new Map(),
    tmp: (data, usage = 'storage') => ctx.buffer(data, usage),
    sharedTex(...a) {
      const [t, n] = mkTex(...a);
      shared.push(t);
      gpuBytes += n;
      return t;
    },
    clampS: device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      maxAnisotropy: tune.aniso,
    }),
    repS: device.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      maxAnisotropy: tune.aniso,
    }),
    grids: new Map(),
  };
  G.grid = (g, flip) => {
    const key = g + ':' + flip;
    if (G.grids.has(key)) return G.grids.get(key);
    const idx = new Uint16Array(g * g * 6);
    let k = 0;
    const B = Math.min(8, g);
    for (let bj = 0; bj < g; bj += B)
      for (let bi = 0; bi < g; bi += B)
        for (let j = bj; j < bj + B; j++)
          for (let i = bi; i < bi + B; i++) {
            const a = j * (g + 1) + i,
              b = a + 1,
              c = a + g + 1,
              d = c + 1;
            idx.set(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d], k);
            k += 6;
          }
    const ib = ctx.buffer(idx, 'index');
    shared.push(ib);
    const r = { ib, n: idx.length };
    G.grids.set(key, r);
    return r;
  };
  const fail = (s, e) => {
    errors.push(`${s?.chart}: ${e?.message || e}`);
    ctx.warn(`lod ${s?.chart}: ${e?.stack || e}`);
  };
  const plans = [],
    seen = new Set();
  for (const s of sources) {
    try {
      if (!s || !s.disp || !(s.w >= 2) || !(s.h >= 2) || s.disp.length < s.w * s.h) throw new Error('bad source');
      if (seen.has(s.chart)) throw new Error('chart already taken');
      const c = charts.find((q) => q.name === s.chart);
      if (!c) throw new Error('no chart ' + s.chart);
      plans.push(plan(env, c, s, tune));
      seen.add(s.chart);
    } catch (e) {
      fail(s, e);
    }
  }
  chooseDensity(plans);
  const size = (p) => p.area * 4 ** p.S;
  for (const p of plans) while (p.S > 1 && size(p) > tune.maxLattice) p.S--;
  const byFar = plans.slice().sort((a, b) => b.dist - a.dist);
  let total = plans.reduce((a, p) => a + size(p), 0);
  while (total > tune.maxTotal) {
    const p = byFar.find((q) => q.S > 1 && size(q) > tune.maxTotal / (plans.length * 2)) || byFar.find((q) => q.S > 1);
    if (!p) break;
    total -= size(p);
    p.S--;
    total += size(p);
  }
  const owned = [];
  const one = async (p, scoped) => {
    const mine = [];
    let bytes = 0;
    const R = {
      ...G,
      buf(data, usage) {
        const b = ctx.buffer(data, usage);
        mine.push(b);
        bytes += b.size;
        return b;
      },
      tex(...a) {
        const [t, n] = mkTex(...a);
        mine.push(t);
        bytes += n;
        return t;
      },
    };
    let rec = null,
      err = null;
    if (scoped) device.pushErrorScope('validation');
    R.vkFail = (e) => {
      fail(p.s, e);
      const i = live.indexOf(rec);
      if (i >= 0) live.splice(i, 1);
    };
    try {
      rec = await buildChart(R, p);
    } catch (e) {
      err = e;
    }
    if (scoped) {
      const ve = await device.popErrorScope();
      if (ve && !err) err = new Error(ve.message);
    }
    if (err) {
      rec?.fail();
      fail(p.s, err);
      for (const o of mine) {
        try {
          o.destroy();
        } catch {}
      }
      return null;
    }
    rec.gpu = bytes;
    rec.mine = mine;
    return rec;
  };
  device.pushErrorScope('validation');
  let built = await Promise.all(plans.map((p) => one(p, false)));
  const ve = await device.popErrorScope();
  if (ve) {
    ctx.warn('lod: rebuilding charts one at a time after: ' + ve.message);
    for (const r of built)
      if (r) {
        r.fail();
        r.restore();
        for (const o of r.mine) o.destroy();
      }
    for (const o of shared.splice(0)) o.destroy();
    G.cache.clear();
    G.grids.clear();
    gpuBytes = 0;
    errors.length = 0;
    built = [];
    for (const p of plans) built.push(await one(p, true));
  }
  for (const r of built)
    if (r) {
      live.push(r);
      gpuBytes += r.gpu;
      owned.push(...r.mine);
    }
  const initMs = Math.round(performance.now() - t0);
  for (const r of live) r.release();
  for (const p of plans) {
    p.s.disp = p.s.mask = null;
    for (const t of p.det) t.disp = t.tone = null;
  }
  for (const c of charts) {
    c.H = c.C = null;
    if (c.ground) c.ground.g = c.ground.gm = null;
  }
  return {
    update(F) {
      const v = F.main;
      if (!v) return;
      const eye = F.camPos || v.camPos;
      const ss = E.T && E.T.outH && E.T.h ? E.T.h / E.T.outH : 1;
      const pa = (F.pixelAngle || v.pixelAngle || (2 * (v.tanY || 0.4)) / (F.height || v.height || 1080)) * ss;
      const view = {
        eye,
        pa,
        planes: v.planes,
        vp: F.viewProjStable || v.stable || F.viewProj,
        tau: Math.max(0.02, +knobs.error || 1),
        k: Math.max(0, knobs.strength ?? 1),
        debug: Math.round(knobs.debug || 0),
        v,
      };
      for (const r of live) {
        if (r.dead) continue;
        try {
          r.update(view);
        } catch (e) {
          r.fail();
          errors.push(`${r.name}: ${e?.message || e}`);
          ctx.warn(`lod ${r.name} off: ${e?.stack || e}`);
        }
      }
    },
    stats() {
      const cs = live.map((r) => r.stats());
      const sum = (k) => cs.reduce((a, c) => a + (c[k] || 0), 0);
      return {
        sourceTriangles: sum('sourceTriangles'),
        drawnTriangles: sum('drawnTriangles'),
        clusters: sum('clusters'),
        gpuMB: +(gpuBytes / 1048576).toFixed(1),
        initMs,
        selectMs: +sum('selectMs').toFixed(2),
        errors,
        charts: cs,
      };
    },
    dispose() {
      for (const r of live) r.fail();
      for (const o of [...owned, ...shared]) {
        try {
          o.destroy();
        } catch {}
      }
      owned.length = shared.length = 0;
    },
    charts: live,
  };
}

function plan(env, c, s, tune) {
  const rect = (s.rect || [0, 0, c.nx - 1, c.ny - 1]).map(Number);
  if (!(rect.length === 4 && rect[2] > rect[0] && rect[3] > rect[1])) throw new Error('bad rect');
  if (rect[2] <= 0 || rect[3] <= 0 || rect[0] >= c.nx - 1 || rect[1] >= c.ny - 1) throw new Error('rect outside chart');
  const rw = rect[2] - rect[0],
    rh = rect[3] - rect[1];
  const cellM = c.cell((rect[0] + rect[2]) / 2, rect[1] + rh * 0.3),
    cm = Math.sqrt(cellM[0] * cellM[1]);
  const det = (s.detail || []).slice(0, 3).filter((t) => t && t.n >= 2 && t.size > 0 && t.disp);
  let dist = 10;
  try {
    const cam = env.stage?.shots?.[c.shot]?.cam,
      e = cam?.position || cam?.pos;
    if (e) {
      dist = 1e9;
      for (let q = 0; q <= 4; q++) {
        const i = rect[0] + (rw * q) / 4,
          j = rect[1] + rh * 0.15,
          w = c.toWorld(i, j);
        dist = Math.min(dist, Math.hypot(w[0] - e[0], w[1] - e[2]));
      }
    }
  } catch {}
  const src = cm / Math.sqrt(((s.w - 1) / rw) * ((s.h - 1) / rh));
  return { c, s, rect, rw, rh, cellM, cm, det, dist, src, S: 1, area: (rw + 4) * (rh + 4) };
}
function chooseDensity(plans) {
  for (const p of plans) {
    const near = Math.min(...plans.filter((q) => q.c.shot === p.c.shot).map((q) => q.dist));
    const rel = Math.max(1, p.dist / Math.max(near, 1));
    const useful = 0.0032 * Math.pow(rel, 1.3);
    let target = Math.max(p.src, Math.min(useful, p.src * 1.5));
    if (p.det.length)
      target = Math.min(target, Math.max(p.src / 2, useful, Math.min(...p.det.map((t) => t.size / t.n)) * 1.5));
    p.S = Math.max(1, Math.min(5, Math.round(Math.log2(p.cm / target) + (rel < 1.2 ? 0.25 : 0.1))));
  }
}

async function fullMesh(env, c, d) {
  const [x, z] = c.toWorld(c.nx / 2, c.ny / 2),
    eye = [x, c.H[(c.ny >> 1) * c.nx + (c.nx >> 1)] + 2, z];
  const orig = d.__orig || d.draw;
  const probe = Object.create(d);
  let vb = null;
  probe.__orig = (pass, v, F) =>
    orig(
      new Proxy(
        {},
        {
          get: (_, k) =>
            k === 'setVertexBuffer'
              ? (sl, b) => {
                  if (sl === 0) vb = b;
                  pass.setVertexBuffer(sl, b);
                }
              : pass[k],
        },
      ),
      { ...v, camPos: eye, lodEye: eye },
      F,
    );
  try {
    const m = await env.mesh(probe);
    if (m.vertices && m.indices?.length) return { ...m, vb };
  } catch {}
  return env.mesh(d);
}

function readBase(c, mesh) {
  const N = c.nx * c.ny,
    st = mesh.stride;
  if (!mesh.vertices || !mesh.indices || !st || mesh.vertices.byteLength < N * st) throw new Error('unexpected mesh');
  const attrs = mesh.layout?.attributes || [];
  const pa = attrs.find((a) => a.shaderLocation === 0),
    na = attrs.find((a) => a.shaderLocation === 1);
  if (!pa || pa.format !== 'float32x3' || !na) throw new Error('unexpected vertex layout');
  const V = new Float32Array(mesh.vertices, 0, mesh.vertices.byteLength >> 2),
    I8 = new Int8Array(mesh.vertices);
  const H = new Float32Array(N),
    NR = new Float32Array(N * 3),
    W4 = new Float32Array(N);
  const sf = st / 4,
    po = pa.offset / 4,
    no = na.offset / 4;
  for (let k = 0; k < N; k++) {
    H[k] = V[k * sf + po + 1];
    let x, y, z;
    if (na.format === 'snorm8x4') {
      const q = k * st + na.offset;
      x = I8[q] / 127;
      y = I8[q + 1] / 127;
      z = I8[q + 2] / 127;
      W4[k] = Math.max(0, I8[q + 3] / 127);
    } else if (na.format === 'float32x3' || na.format === 'float32x4') {
      const q = k * sf + no;
      x = V[q];
      y = V[q + 1];
      z = V[q + 2];
      if (na.format === 'float32x4') W4[k] = V[q + 3];
    } else throw new Error('unexpected normal format ' + na.format);
    const l = Math.hypot(x, y, z) || 1;
    NR[k * 3] = x / l;
    NR[k * 3 + 1] = y / l;
    NR[k * 3 + 2] = z / l;
  }
  for (const k of [0, N >> 1, N - 1]) {
    const w = c.toWorld(k % c.nx, Math.floor(k / c.nx));
    if (Math.hypot(w[0] - V[k * sf + po], w[1] - V[k * sf + po + 2]) > 0.05)
      throw new Error('mesh does not match chart');
  }
  const cell = new Uint8Array(N),
    I = mesh.indices,
    nx = c.nx;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      d = I[t + 2],
      lo = Math.min(a, b, d),
      hi = Math.max(a, b, d);
    const i0 = Math.min(a % nx, b % nx, d % nx),
      j0 = Math.floor(lo / nx),
      k = j0 * nx + i0;
    if (hi - k > nx + 1 || Math.floor(hi / nx) - j0 !== 1) throw new Error('mesh is not a unit grid');
    const has0 = a === k || b === k || d === k,
      has3 = a === k + nx + 1 || b === k + nx + 1 || d === k + nx + 1;
    cell[k] = 1 | (has0 && has3 ? 2 : 0);
  }
  return { H, NR, W4, cell };
}

function tileKey(det, DN) {
  return (
    DN +
    '|' +
    det
      .map((t) => {
        let h = 0;
        const n = t.disp.length;
        for (let i = 0; i < 64; i++)
          h += t.disp[Math.floor((i * 0.618034 * n) % n)] * (i + 1) + (t.tone ? t.tone[(i * 977) % n] * 1e-3 : 0);
        return `${t.n},${t.size},${t.rot || 0},${h}`;
      })
      .join(';')
  );
}

function detailSet(R, det) {
  if (!R.cache.has('det')) R.cache.set('det', new Map());
  const cache = R.cache.get('det');
  let DN = 4;
  if (det.length) {
    DN = 16;
    const m = Math.min(1024, Math.max(...det.map((t) => t.n)));
    while (DN < m) DN *= 2;
  }
  const key = tileKey(det, DN);
  if (!cache.has(key))
    cache.set(
      key,
      (async () => {
        const { ctx, baker, env } = R;
        let A0 = R.sharedTex(DN, DN, 'rgba8unorm', 3);
        const A1 = R.sharedTex(DN, DN, 'rgba16float', 3);
        let amp = 0;
        const tone = [],
          temps = [];
        await Promise.all(
          det.map((t, li) => {
            const A = new Float32Array(DN * DN * 2),
              n = t.n;
            let tv = 0;
            for (let j = 0; j < DN; j++)
              for (let i = 0; i < DN; i++) {
                let h,
                  tn = 128;
                if (n === DN) {
                  h = t.disp[j * n + i];
                  if (t.tone) tn = t.tone[j * n + i];
                } else {
                  const x = ((i + 0.5) / DN) * n - 0.5,
                    y = ((j + 0.5) / DN) * n - 0.5,
                    x0 = Math.floor(x),
                    y0 = Math.floor(y),
                    u = x - x0,
                    v = y - y0;
                  const X0 = ((x0 % n) + n) % n,
                    X1 = (X0 + 1) % n,
                    Y0 = ((y0 % n) + n) % n,
                    Y1 = (Y0 + 1) % n;
                  const a = Y0 * n + X0,
                    b = Y0 * n + X1,
                    c = Y1 * n + X0,
                    d = Y1 * n + X1;
                  const D = t.disp;
                  h = (D[a] * (1 - u) + D[b] * u) * (1 - v) + (D[c] * (1 - u) + D[d] * u) * v;
                  if (t.tone) {
                    const T = t.tone;
                    tn = (T[a] * (1 - u) + T[b] * u) * (1 - v) + (T[c] * (1 - u) + T[d] * u) * v;
                  }
                }
                const o = (j * DN + i) * 2;
                A[o] = h;
                A[o + 1] = tn / 255;
                if (Math.abs(h) > amp) amp = Math.abs(h);
                if (Math.abs(tn - 128) > tv) tv = Math.abs(tn - 128);
              }
            tone[li] = tv > 3;
            const b = R.tmp(A);
            temps.push(b);
            return baker.draw(tileBake(t, DN, env.sun), [b], [layerView(A0, li), layerView(A1, li)]);
          }),
        );
        ctx.genMips(A0);
        ctx.genMips(A1);
        const stats = await Promise.all(
          det.map(async (_, i) => {
            const px = await ctx.readTexture(A0, 4, { mip: A0.mipLevelCount - 1, layer: i });
            return [px[2] / 255, px[3] / 255];
          }),
        );
        for (const b of temps) b.destroy();
        if (ctx.device.vkBC7) {
          const c0 = await ctx.device.vkBC7(A0, 1);
          if (c0 !== A0) {
            A0 = c0;
          }
        }
        return { DN, A0, A1, amp, tone, stats };
      })(),
    );
  return cache.get(key);
}

async function buildChart(R, pl) {
  const { env, ctx, device, tune, baker } = R;
  const { c, s, rect, rw, rh, cellM, det, S } = pl;
  const tStart = performance.now();
  const d = env.find(c.owner, c.label);
  if (!d) throw new Error('no draw ' + c.label);
  const P = parseShader(d);
  const detP = detailSet(R, det);
  detP.catch(() => {});
  const mesh = await fullMesh(env, c, d);
  const base = readBase(c, mesh),
    meshTris = mesh.indices.length / 3;
  const look = { normal: 1, ao: 1, shadow: 1, gain: 1, detailShadow: 1, rough: 0 };
  for (const [k, v] of Object.entries(s.look || {}))
    if (v !== null && v !== undefined && Number.isFinite(+v)) look[k] = +v;
  const maxTex = device.limits.maxTextureDimension2D;
  if (s.w > maxTex || s.h > maxTex) throw new Error('source larger than texture limit');
  const sun = env.sun;
  const temps = [];
  const tmp = (x, u) => {
    const b = R.tmp(x, u);
    temps.push(b);
    return b;
  };
  const NS = s.w * s.h;
  let lo = 0,
    hi = 0,
    sq = 0,
    cnt = 0;
  for (let i = 0; i < NS; i += 3) {
    const v = s.disp[i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
    sq += v * v;
    cnt++;
  }
  if (!Number.isFinite(sq)) throw new Error('non-finite displacement');
  const amp = Math.max(-lo, hi, 0.002),
    rmsD = Math.sqrt(sq / cnt);
  let mask = s.mask && s.mask.length >= NS * 4 ? s.mask : null;
  const hasMask = !!mask;
  if (!mask) {
    mask = new Uint8Array(NS * 4);
    new Uint32Array(mask.buffer).fill(det.length ? 0x0000ff80 : 0x00000080);
  } else if (!(mask instanceof Uint8Array) && !(mask instanceof Uint8ClampedArray)) mask = Uint8Array.from(mask);
  const fx = 1 << S,
    fy = fx,
    G = tune.G;
  let X = 0;
  while (X < tune.extra && pl.cm * (2 << X) <= 0.05 && S + X < 7) X++;
  const K = S + X,
    Q = 1 << X;
  let CC = Q;
  while (CC * fx < 8 || (CC * 2 * pl.cm <= 0.45 && CC < 64)) CC *= 2;
  let ox = Math.max(0, Math.floor(rect[0])),
    oy = Math.max(0, Math.floor(rect[1]));
  const ex = Math.min(c.nx - 1, Math.ceil(rect[2])),
    ey = Math.min(c.ny - 1, Math.ceil(rect[3]));
  const ncx = Math.ceil((ex - ox) / CC),
    ncy = Math.ceil((ey - oy) / CC);
  const cw = ncx * CC,
    ch = ncy * CC;
  if (ox + cw > c.nx - 1) ox = Math.max(0, c.nx - 1 - cw);
  if (oy + ch > c.ny - 1) oy = Math.max(0, c.ny - 1 - ch);
  const vw = Math.min(cw, c.nx - 1 - ox),
    vh = Math.min(ch, c.ny - 1 - oy);
  const top = G * Q,
    nbx = Math.ceil(cw / top),
    nby = Math.ceil(ch / top);
  const L = {
    K,
    S,
    X,
    fx,
    fy,
    G,
    org: [ox, oy],
    cw,
    ch,
    lw: cw * fx,
    lh: ch * fy,
    lv: [],
    ncx,
    ncy,
    cx: CC * fx,
    cy: CC * fy,
    edge: hasMask ? 2 : Math.max(4, 0.3 / (cellM[0] / ((s.w - 1) / rw))),
  };
  let off = 0;
  for (let k = 0; k <= K; k++) {
    const w = L.lw >> k,
      h = L.lh >> k;
    L.lv.push({ off, w, h });
    off += (w + 1) * (h + 1);
  }
  const BW = cw + 1,
    BH = ch + 1;
  let BB = new ArrayBuffer(BW * BH * 16),
    BF = new Float32Array(BB),
    BU = new Uint32Array(BB);
  const seam = [ox > 0, oy > 0, ox + cw < c.nx - 1, oy + ch < c.ny - 1];
  const q16 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767) & 0xffff;
  const fadeW = Math.max(1, Math.min(6, 0.15 / Math.max(cellM[0], cellM[1])));
  for (let j = 0; j < BH; j++)
    for (let i = 0; i < BW; i++) {
      const gi = Math.min(c.nx - 1, ox + i),
        gj = Math.min(c.ny - 1, oy + j),
        k = gj * c.nx + gi,
        o = (j * BW + i) * 4;
      BF[o] = base.H[k];
      BU[o + 1] = (q16(base.NR[k * 3]) | (q16(base.NR[k * 3 + 2]) << 16)) >>> 0;
      BU[o + 2] = (i < vw && j < vh ? base.cell[k] : 0) | (Math.round(Math.min(1, base.W4[k]) * 255) << 8);
      BF[o + 3] = base.NR[k * 3 + 1];
    }
  const baseBuf = R.buf(BU, 'storage');
  const COV = new Uint8Array(BW * BH);
  for (let k = 0; k < COV.length; k++) COV[k] = BU[k * 4 + 2] & 1;
  const baseCode = `
fn lBi(i: vec2i) -> vec4u { let q = clamp(i, vec2i(0), vec2i(${cw}, ${ch})); return lB[q.y * ${BW} + q.x]; }
fn lBn(b: vec4u) -> vec3f { let n = unpack2x16snorm(b.y); return vec3f(n.x, bitcast<f32>(b.w), n.y); }
fn lBaseN(g: vec2f) -> vec3f { let q = clamp(g - ${v2(L.org)}, vec2f(0.0), ${v2([cw - 0.001, ch - 0.001])}); let i = vec2i(q); let t = fract(q);
  return normalize(mix(mix(lBn(lBi(i)), lBn(lBi(i + vec2i(1, 0))), t.x), mix(lBn(lBi(i + vec2i(0, 1))), lBn(lBi(i + vec2i(1, 1))), t.x), t.y) + vec3f(0.0, 1e-5, 0.0));
}
struct LBase { h: f32, n: vec3f, w: f32 };
fn lBw(b: vec4u) -> f32 { return f32((b.z >> 8u) & 255u) / 255.0; }
fn lBase(g: vec2f) -> LBase {
  let q = clamp(g - ${v2(L.org)}, vec2f(0.0), ${v2([vw, vh])});
  let i = min(vec2i(q), vec2i(${vw - 1}, ${vh - 1})); let t = q - vec2f(i);
  let k = i.y * ${BW} + i.x;
  let A = lB[k]; let Bq = lB[k + 1]; let C = lB[k + ${BW}]; let Dq = lB[k + ${BW + 1}];
  var w4: vec4f;
  if ((A.z & 2u) != 0u) {
    if (t.x >= t.y) { w4 = vec4f(1.0 - t.x, t.x - t.y, 0.0, t.y); } else { w4 = vec4f(1.0 - t.y, 0.0, t.y - t.x, t.x); }
  }
  else {
    if (t.x + t.y <= 1.0) { w4 = vec4f(1.0 - t.x - t.y, t.x, t.y, 0.0); } else { w4 = vec4f(0.0, 1.0 - t.y, 1.0 - t.x, t.x + t.y - 1.0); }
  }
  var o: LBase;
  o.h = dot(w4, vec4f(bitcast<f32>(A.x), bitcast<f32>(Bq.x), bitcast<f32>(C.x), bitcast<f32>(Dq.x)));
  o.n = lBn(A) * w4.x + lBn(Bq) * w4.y + lBn(C) * w4.z + lBn(Dq) * w4.w;
  o.w = dot(w4, vec4f(lBw(A), lBw(Bq), lBw(C), lBw(Dq)));
  return o;
}`;
  const kx = (s.w - 1) / rw,
    ky = (s.h - 1) / rh;
  const dispAt = (i, j) => {
    const a = (i - rect[0]) * kx,
      b = (j - rect[1]) * ky;
    return a < 0 || b < 0 || a > s.w - 1 || b > s.h - 1 ? 0 : env.sampleGrid(s.disp, s.w, s.h, a, b);
  };
  let pieces = null;
  const OC = new Float32Array(NS);
  try {
    pieces = preparePieces(R, c, s, base, rect, dispAt, OC);
  } catch (e) {
    ctx.warn(`lod ${c.name} pieces: ${e.message}`);
    pieces = null;
    OC.fill(0);
  }
  const srcM = Math.min(cellM[0] / kx, cellM[1] / ky);
  const dBuf = tmp(s.disp instanceof Float32Array ? s.disp.subarray(0, NS) : Float32Array.from(s.disp));
  const mU8 = new Uint8Array(mask.buffer, mask.byteOffset, NS * 4);
  const mBuf = tmp(mU8),
    oBuf = tmp(OC);
  const T0 = R.tex(s.w, s.h, 'rgba8unorm');
  const aoReach = Math.min(0.4, Math.max(0.08, rmsD * 14 + 0.06));
  const sunReach = Math.min(0.8, Math.max(0.15, (amp * 2) / 0.4));
  const pyr = tmp(off * 4);
  const fieldJob = baker
    .draw(
      fieldBake(
        c,
        s,
        rect,
        sun,
        { code: baseCode },
        { aoReach, sunReach, c0: srcM, amp: amp + (pieces ? pieces.maxH : 0) },
      ),
      [dBuf, oBuf, baseBuf],
      [layerView(T0, 0)],
    )
    .then(() => ctx.genMips(T0));
  fieldJob.catch(() => {});
  if (globalThis.__vkL2?.lod && baker.vkWarm)
    try {
      let dn = 4;
      if (det.length) {
        dn = 16;
        const m = Math.min(1024, Math.max(...det.map((t) => t.n)));
        while (dn < m) dn *= 2;
      }
      baker.vkWarm(latticeBake(c, s, rect, L, det, dn), downBake, packBake, errBake(L));
    } catch {}
  const DS = await detP,
    DN = DS.DN,
    detAmp = DS.amp;
  const pyrJob = (async () => {
    await baker.run(
      latticeBake(c, s, rect, L, det, DN),
      [dBuf, mBuf, pyr, DS.A1.createView({ dimension: '2d-array' }), ctx.samplers.repeat],
      L.lw + 1,
      L.lh + 1,
    );
    for (let k = 1; k <= K; k++) {
      const a = L.lv[k - 1],
        b = L.lv[k];
      await baker.run(
        downBake,
        [tmp(new Uint32Array([a.off, a.w, a.h, b.off, b.w, b.h, 0, 0]), 'uniform'), pyr],
        b.w + 1,
        b.h + 1,
      );
    }
    const nPacked = Math.ceil(off / 2),
      packed = R.buf(nPacked * 4, 'storage');
    await baker.run(packBake, [pyr, packed], 4096, Math.ceil(nPacked / 4096));
    const eBuf = tmp(ncx * ncy * K * 8);
    await baker.run(errBake(L), [pyr, eBuf], ncx * 8, ncy * 8, K);
    return { packed, eBuf };
  })();
  pyrJob.catch(() => {});
  let T1;
  if (hasMask || det.length) {
    T1 = R.tex(s.w, s.h, 'rgba8unorm');
    device.queue.writeTexture({ texture: T1 }, mU8, { bytesPerRow: s.w * 4 }, [s.w, s.h]);
    ctx.genMips(T1);
  } else {
    T1 = R.tex(1, 1, 'rgba8unorm', 1, false);
    device.queue.writeTexture({ texture: T1 }, new Uint8Array([128, 0, 0, 0]), { bytesPerRow: 4 }, [1, 1]);
  }
  const IW = cw + 1;
  let SAT = new Int32Array(IW * (ch + 1));
  for (let j = 0; j < ch; j++) {
    let r = 0;
    for (let i = 0; i < cw; i++) {
      r += BU[(j * BW + i) * 4 + 2] & 1;
      SAT[(j + 1) * IW + i + 1] = SAT[j * IW + i + 1] + r;
    }
  }
  const sat = (x0, y0, x1, y1) => SAT[y1 * IW + x1] - SAT[y0 * IW + x1] - SAT[y1 * IW + x0] + SAT[y0 * IW + x0];
  const tree = [];
  for (let k = 0; k <= K; k++) {
    const nx = nbx << (K - k),
      ny = nby << (K - k);
    tree.push({
      nx,
      ny,
      box: new Float32Array(nx * ny * 6),
      cov: new Uint8Array(nx * ny),
      lin: new Float32Array(nx * ny),
      lists: new Map(),
    });
  }
  for (let k = 0; k <= K; k++) {
    const T = tree[k],
      ext = (G << k) / fx;
    for (let j = 0; j < T.ny; j++)
      for (let i = 0; i < T.nx; i++) {
        const n = j * T.nx + i,
          o = n * 6;
        if (i * ext >= vw || j * ext >= vh) continue;
        const x0 = Math.floor(i * ext),
          y0 = Math.floor(j * ext),
          x1 = Math.min(cw, Math.ceil((i + 1) * ext)),
          y1 = Math.min(ch, Math.ceil((j + 1) * ext));
        const cv = sat(x0, y0, x1, y1);
        if (!cv) continue;
        T.cov[n] = cv === (x1 - x0) * (y1 - y0) && (i + 1) * ext <= vw && (j + 1) * ext <= vh ? 2 : 1;
        const b = T.box;
        if (k > 0) {
          const C = tree[k - 1];
          b[o] = b[o + 1] = b[o + 2] = 1e9;
          b[o + 3] = b[o + 4] = b[o + 5] = -1e9;
          for (let q = 0; q < 4; q++) {
            const m = (j * 2 + (q >> 1)) * C.nx + i * 2 + (q & 1);
            if (!C.cov[m]) continue;
            for (let a = 0; a < 3; a++) {
              if (C.box[m * 6 + a] < b[o + a]) b[o + a] = C.box[m * 6 + a];
              if (C.box[m * 6 + a + 3] > b[o + a + 3]) b[o + a + 3] = C.box[m * 6 + a + 3];
            }
          }
          continue;
        }
        let h0 = 1e9,
          h1 = -1e9;
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const h = BF[(y * BW + x) * 4];
            if (h < h0) h0 = h;
            if (h > h1) h1 = h;
          }
        let X0 = 1e9,
          X1 = -1e9,
          Z0 = 1e9,
          Z1 = -1e9;
        for (let q = 0; q < 4; q++) {
          const w = c.toWorld(ox + Math.min(vw, (i + (q & 1)) * ext), oy + Math.min(vh, (j + (q >> 1)) * ext));
          X0 = Math.min(X0, w[0]);
          X1 = Math.max(X1, w[0]);
          Z0 = Math.min(Z0, w[1]);
          Z1 = Math.max(Z1, w[1]);
        }
        b[o] = X0;
        b[o + 1] = h0;
        b[o + 2] = Z0;
        b[o + 3] = X1;
        b[o + 4] = h1;
        b[o + 5] = Z1;
      }
  }
  const all = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  {
    const T = tree[K];
    for (let n = 0; n < T.cov.length; n++)
      if (T.cov[n])
        for (let a = 0; a < 3; a++) {
          all[a] = Math.min(all[a], T.box[n * 6 + a]);
          all[a + 3] = Math.max(all[a + 3], T.box[n * 6 + a + 3]);
        }
  }
  if (all[0] > all[3]) throw new Error('nothing covered in rect');
  const NPX = ncx + 1,
    NPY = ncy + 1,
    KS = 8;
  const baseE = new Float32Array(ncx * ncy * Math.max(1, X));
  const cap = new Float32Array(NPX * NPY).fill(K + 1);
  if (X > 0) {
    const lock = new Uint8Array(NPX * NPY);
    const Hb = (i, j) => BF[(j * BW + i) * 4];
    for (let cj = 0; cj < ncy; cj++)
      for (let ci = 0; ci < ncx; ci++) {
        const x0 = ci * CC,
          y0 = cj * CC,
          cv = sat(x0, y0, x0 + CC, y0 + CC);
        const edgeLock =
          (ci === 0 && seam[0]) ||
          (cj === 0 && seam[1]) ||
          (x0 + CC >= vw && (seam[2] || vw % Q || x0 + CC > vw)) ||
          (y0 + CC >= vh && (seam[3] || vh % Q || y0 + CC > vh));
        if (cv < CC * CC || edgeLock) for (let q = 0; q < 4; q++) lock[(cj + (q >> 1)) * NPX + ci + (q & 1)] = 1;
        if (cv < CC * CC) continue;
        for (let x = 1; x <= X; x++) {
          const st = 1 << x;
          let s2 = 0,
            mx = 0,
            n = 0,
            nd = 0;
          for (let j = y0; j < y0 + CC; j += st)
            for (let i = x0; i < x0 + CC; i += st) {
              const a = Hb(i, j),
                b = Hb(i + st, j),
                cc = Hb(i, j + st),
                dd = Hb(i + st, j + st),
                ka = ((oy + j) * c.nx + ox + i) * 3;
              for (let v = 0; v < st; v++)
                for (let u = 0; u < st; u++) {
                  if (!u && !v) continue;
                  const fu = u / st,
                    fv = v / st;
                  const hh =
                    fu + fv <= 1 ? a + (b - a) * fu + (cc - a) * fv : dd + (cc - dd) * (1 - fu) + (b - dd) * (1 - fv);
                  const e = Math.abs(Hb(i + u, j + v) - hh);
                  s2 += e * e;
                  if (e > mx) mx = e;
                  n++;
                  const kb = ka + (v * c.nx + u) * 3;
                  nd +=
                    1 -
                    (base.NR[ka] * base.NR[kb] + base.NR[ka + 1] * base.NR[kb + 1] + base.NR[ka + 2] * base.NR[kb + 2]);
                }
            }
          baseE[(cj * ncx + ci) * X + x - 1] = Math.max(
            Math.min(mx, Math.max(Math.sqrt(s2 / n) * tune.rms * 1.3, mx * 0.35)),
            Math.sqrt(Math.max(nd / n, 0)) * pl.cm * st * 0.5,
          );
        }
      }
    for (let p = 0; p < cap.length; p++) if (lock[p]) cap[p] = S;
    const rate = Math.max(0.5, Math.min(2, (CC * pl.cm) / 0.25));
    for (let it = 0; it < 4; it++)
      for (let j = 0; j < NPY; j++)
        for (let i = 0; i < NPX; i++) {
          const p = j * NPX + i;
          let m = cap[p];
          if (i > 0) m = Math.min(m, cap[p - 1] + rate);
          if (i < NPX - 1) m = Math.min(m, cap[p + 1] + rate);
          if (j > 0) m = Math.min(m, cap[p - NPX] + rate);
          if (j < NPY - 1) m = Math.min(m, cap[p + NPX] + rate);
          cap[p] = m;
        }
  }
  const outer = buildOuter(c, base, mesh.indices, [ox, oy, ox + cw, oy + ch]);
  const [{ packed, eBuf }] = await Promise.all([pyrJob, fieldJob]);
  const cmip = Math.max(0, Math.min(T0.mipLevelCount - 1, Math.floor(Math.log2(Math.max(s.w, s.h) / 48))));
  const kl = Math.max(0, Math.min(S, K - 2)),
    sl = L.lv[kl];
  let [ERR, coarse, seatA] = await Promise.all([
    ctx.readBuffer(eBuf, eBuf.size, Float32Array),
    ctx.readTexture(T0, 4, { mip: cmip }),
    pieces ? ctx.readBuffer(pyr, (sl.w + 1) * (sl.h + 1) * 4, Float32Array, sl.off * 4) : null,
  ]);
  const seat = seatA
    ? (i, j) => env.sampleGrid(seatA, sl.w + 1, sl.h + 1, ((i - ox) * fx) / (1 << kl), ((j - oy) * fy) / (1 << kl))
    : null;
  for (const b of temps) b.destroy();
  L.compMip = cmip;
  const comp = compensation(
    env,
    c,
    s,
    rect,
    base,
    coarse,
    Math.max(1, s.w >> cmip),
    Math.max(1, s.h >> cmip),
    mask,
    DS.stats,
    look,
    tune,
  );
  const spacing = pl.cm / fx;
  const gather = (get) => {
    const mx = new Float32Array(NPX * NPY * K),
      av = new Float32Array(NPX * NPY * K),
      nn = new Float32Array(NPX * NPY);
    for (let j = 0; j < ncy; j++)
      for (let i = 0; i < ncx; i++)
        for (let k = 0; k < K; k++) {
          const e = get(j * ncx + i, k);
          for (let q = 0; q < 4; q++) {
            const p = (j + (q >> 1)) * NPX + i + (q & 1);
            if (!k) nn[p]++;
            av[p * K + k] += e;
            if (e > mx[p * K + k]) mx[p * K + k] = e;
          }
        }
    for (let q = 0; q < mx.length; q++) mx[q] = 0.5 * mx[q] + (0.5 * av[q]) / nn[(q / K) | 0];
    for (let it = 0; it < 2; it++) {
      const src = mx.slice();
      for (let j = 0; j < NPY; j++)
        for (let i = 0; i < NPX; i++)
          for (let k = 0; k < K; k++) {
            const q = (j * NPX + i) * K + k;
            let m = src[q];
            if (i > 0) m = Math.max(m, src[q - K] * 0.6);
            if (i < NPX - 1) m = Math.max(m, src[q + K] * 0.6);
            if (j > 0) m = Math.max(m, src[q - NPX * K] * 0.6);
            if (j < NPY - 1) m = Math.max(m, src[q + NPX * K] * 0.6);
            mx[q] = m;
          }
    }
    return mx;
  };
  const rawE = gather((n, k) => {
    const o = (n * K + k) * 2;
    return Math.min(ERR[o + 1], Math.max(ERR[o] * tune.rms, ERR[o + 1] * tune.peak));
  });
  const rawB = X ? gather((n, k) => (k >= S ? baseE[n * X + k - S] : 0)) : null;
  const TH = new Float32Array(NPX * NPY * KS),
    thBuf = R.buf(TH.byteLength, 'storage');
  let thK = -1;
  const setThresholds = (str) => {
    thK = str;
    for (let p = 0; p < NPX * NPY; p++) {
      const cm_ = c.cell(0, Math.min(c.ny - 1, oy + ((p / NPX) | 0) * CC)),
        sp = Math.sqrt(cm_[0] * cm_[1]) / fx;
      let prev = -1e9;
      for (let k = 1; k <= K; k++) {
        const ed = rawE[p * K + k - 1] * str,
          eb = rawB ? rawB[p * K + k - 1] : 0;
        const spk = sp * (1 << k);
        const em = Math.sqrt(ed * ed + eb * eb),
          lo_ = k > S ? 0.12 : tune.edge * (em > spk * 0.02 ? 1 : 0.5),
          hi_ = k > S ? 0.3 : tune.ceil;
        const e = Math.max(Math.min(em, spk * hi_), spk * lo_, 1e-6);
        const t = Math.max(Math.log2(e), prev + tune.gap);
        TH[p * KS + k - 1] = t;
        prev = t;
      }
      TH[p * KS + 7] = cap[p];
    }
    device.queue.writeBuffer(thBuf, 0, TH);
    for (let k = 1; k <= K; k++) {
      const T = tree[k],
        w = (G << k) / L.cx;
      for (let j = 0; j < T.ny; j++)
        for (let i = 0; i < T.nx; i++) {
          const n = j * T.nx + i;
          if (!T.cov[n]) continue;
          const a0 = Math.floor(i * w),
            a1 = Math.min(NPX - 1, Math.ceil((i + 1) * w)),
            b0 = Math.floor(j * w),
            b1 = Math.min(NPY - 1, Math.ceil((j + 1) * w));
          let m = -1e9,
            cp = 1e9;
          for (let b = b0; b <= b1; b++)
            for (let a = a0; a <= a1; a++) {
              const o = (b * NPX + a) * KS;
              if (TH[o + k - 1] > m) m = TH[o + k - 1];
              if (TH[o + 7] < cp) cp = TH[o + 7];
            }
          T.lin[n] = k > S && (cp < k || T.cov[n] !== 2) ? 3e38 : 2 ** m;
        }
    }
  };
  setThresholds(1);
  let outVB = null,
    outIB = null;
  let outRuns = null;
  if (outer) {
    outVB = mesh.vb || R.buf(new Uint8Array(mesh.vertices), 'vertex');
    outIB = R.buf(outer.indices, 'index');
    outRuns = new Uint32Array(outer.chunks.length * 2);
  }
  const MAXN = Math.min(32768, Math.max(4096, tree[0].cov.length)),
    VPP = (G + 1) * (G + 1);
  const nodes = new Uint32Array(MAXN * 4),
    nb = R.buf(nodes.byteLength, 'storage');
  const U = new Float32Array(16),
    ub = R.buf(U, 'uniform');
  const o0 = c.toWorld(ox, oy),
    o1 = c.toWorld(ox + 1, oy),
    o2 = c.toWorld(ox, oy + 1);
  const flip = (o2[1] - o0[1]) * (o1[0] - o0[0]) - (o2[0] - o0[0]) * (o1[1] - o0[1]) < 0;
  const grid = R.grid(G, flip);
  let partCap = 1 << 16,
    partIdx = new Uint32Array(partCap),
    partBuf = R.buf(partCap * 4, 'index');
  const arr = (t) => ({ texture: t, dim: '2d-array' });
  const bg = ctx.bindGroup([
    { uniform: ub },
    baseBuf,
    nb,
    packed,
    thBuf,
    T0,
    T1,
    arr(DS.A0),
    arr(DS.A1),
    R.clampS,
    R.repS,
  ]);
  const grp = (d.layouts || []).length + 1;
  const common = `${chartWGSL(c)}${detailWGSL(det, DN)}${SLOPE_WGSL}
@group(${grp}) @binding(0) var<uniform> lU: array<vec4f, 4>;
@group(${grp}) @binding(1) var<storage, read> lB: array<vec4u>;
@group(${grp}) @binding(2) var<storage, read> lN: array<vec4u>;
@group(${grp}) @binding(3) var<storage, read> lP: array<u32>;
@group(${grp}) @binding(4) var<storage, read> lTh: array<vec4f>;
@group(${grp}) @binding(5) var lT0: texture_2d<f32>;
@group(${grp}) @binding(6) var lT1: texture_2d<f32>;
@group(${grp}) @binding(7) var lD0: texture_2d_array<f32>;
@group(${grp}) @binding(8) var lD1: texture_2d_array<f32>;
@group(${grp}) @binding(9) var lSC: sampler;
@group(${grp}) @binding(10) var lSR: sampler;
${baseCode}
fn lD(i: u32) -> f32 { let v = unpack2x16float(lP[i >> 1u]); return select(v.x, v.y, (i & 1u) == 1u); }
${surfWGSL(L)}
const LRECT = ${v2(rect)}; const LRSIZE = ${v2([rw, rh])}; const LFS = ${v2([s.w, s.h])};
fn lF(g: vec2f) -> vec2f { return ((g - LRECT) / LRSIZE * (LFS - 1.0) + 0.5) / LFS; }
fn lEdge(g: vec2f) -> f32 {
  let q = (g - LRECT) / LRSIZE * (LFS - 1.0); return min(min(q.x, q.y), min(LFS.x - 1.0 - q.x, LFS.y - 1.0 - q.y));
}
fn lTone(t: f32) -> f32 { return 1.0 + (t * 255.0 - 128.0) / 256.0; }
${P.glue}`;
  const shade = shadeWGSL({ look, tune, L, det, DS, P, hasMask });
  const vert = `
fn lLevel(p: vec2u, a: f32) -> f32 {
  let q = vec2f(p) / ${f(L.cx)}; let i = min(vec2u(q), vec2u(${NPX - 2}u, ${NPY - 2}u)); let t = q - vec2f(i);
  let o = (i.y * ${NPX}u + i.x) * 2u; let r = ${NPX * 2}u;
  var lam = 0.0; var prev = -1e9; var cp = 100.0;
  for (var h = 0u; h < ${K > 4 || X ? 2 : 1}u; h++) {
    let th = mix(mix(lTh[o + h], lTh[o + 2u + h], t.x), mix(lTh[o + r + h], lTh[o + r + 2u + h], t.x), t.y);
    if (h == 1u) { cp = th.w; }
    for (var m = 0u; m < 4u; m++) {
      if (h * 4u + m >= ${K}u) { break; }
      let tk = th[m]; let w = min(${f(tune.morph)}, tk - prev);
      lam += saturate((a - (tk - w)) / w); prev = tk;
    }
  }
  return min(lam, cp);
}
fn lSeam(p: vec2u) -> f32 {
  let q = vec2f(p) / ${f(fx)}; var e = 1e9;
  ${seam[0] ? 'e = min(e, q.x);' : ''} ${seam[1] ? 'e = min(e, q.y);' : ''} ${seam[2] ? `e = min(e, ${f(cw)} - q.x);` : ''} ${seam[3] ? `e = min(e, ${f(ch)} - q.y);` : ''}
  return saturate(e / ${f(fadeW)});
}
${
  X
    ? `//
fn lHC(k: u32, p: vec2u, s: f32) -> f32 {
  let q = p >> vec2u(${S}u); return bitcast<f32>(lB[q.y * ${BW}u + q.x].x) + lTap(k, p) * s * lSeam(p);
}
fn lH(k: u32, p: vec2u, hb: f32, s: f32, sm: f32) -> f32 {
  if (k <= ${S}u) { return hb + lSurf(k, p) * s * sm; }
  let st = 1u << k; let a = p & vec2u(~(st - 1u)); let r = p - a;
  if ((r.x | r.y) == 0u) { return lHC(k, a, s); }
  let t = vec2f(r) / f32(st);
  if (r.y == 0u) { return mix(lHC(k, a, s), lHC(k, a + vec2u(st, 0u), s), t.x); }
  if (r.x == 0u) { return mix(lHC(k, a, s), lHC(k, a + vec2u(0u, st), s), t.y); }
  let b = lHC(k, a + vec2u(st, 0u), s); let c = lHC(k, a + vec2u(0u, st), s);
  if (r.x + r.y <= st) { let o = lHC(k, a, s); return o + (b - o) * t.x + (c - o) * t.y; }
  let o = lHC(k, a + vec2u(st, st), s); return o + (c - o) * (1.0 - t.x) + (b - o) * (1.0 - t.y);
}`
    : `fn lH(k: u32, p: vec2u, hb: f32, s: f32, sm: f32) -> f32 { return hb + lSurf(k, p) * s * sm; }`
}
@vertex fn l_vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LV {
  var slot = ii; var lv = vi;
  if (vi >= ${VPP}u) { slot = vi / ${VPP}u - 1u; lv = vi % ${VPP}u; }
  let nd = lN[slot];
  let p = min(nd.xy + (vec2u(lv % ${G + 1}u, lv / ${G + 1}u) << vec2u(nd.z)), vec2u(${vw * fx}u, ${vh * fy}u));
  let g = ${v2(L.org)} + vec2f(p) / ${f(fx)};
  let b = lBase(g); let w = lWorld(g); let bp = vec3f(w.x, b.h, w.y);
  let dist = max(distance(bp, lU[0].xyz), 0.05);
  let s = lU[0].w * (1.0 - smoothstep(lU[2].y, lU[2].z, dist));
  let lam = max(lLevel(p, log2(dist) + lU[1].x), f32(nd.z));
  let l0 = min(u32(lam), ${K}u); let m = lam - f32(l0);
  let sm = lSeam(p);
  var y = lH(l0, p, b.h, s, sm);
  if (m > 0.0 && l0 < ${K}u) { y = mix(y, lH(l0 + 1u, p, b.h, s, sm), m); }
  let uv = lF(g);
  let broad = textureSampleLevel(lT0, sLinear, uv, ${f(L.compMip)});
  ${det.length ? `let dw = textureSampleLevel(lT1, sLinear, uv, ${f(Math.min(L.compMip, 4))}).gba; let act = saturate((1.0 - broad.z) * 8.0 + (1.0 - broad.w) * 4.0 + max(dw.x, max(dw.y, dw.z)) * 0.5);` : 'let act = saturate((1.0 - broad.z) * 8.0 + (1.0 - broad.w) * 4.0);'}
  let wp = vec3f(w.x, y, w.y);
  return lWrap(bp, wp, b.n, b.w, lUV(g), vec4f(g, y - b.h, f32(nd.z)), vec4f(wp, 0.0), vec4f(act, 0.0, 0.0, 0.0));
}`;
  let nFull = 0,
    nPart = 0,
    nPartIdx = 0,
    handBack = true,
    selMs = 0,
    outTris = 0,
    nOut = 0,
    sig = 0;
  const last = new Float64Array(16).fill(NaN);
  const hist = new Array(K + 1).fill(0);
  let selCap = 4096,
    selD = new Float32Array(selCap),
    selN = new Uint32Array(selCap),
    nSel = 0;
  let order = new Uint32Array(selCap);
  const boxDist = (b, o, e) => {
    const dx = Math.max(b[o] - e[0], 0, e[0] - b[o + 3]),
      dy = Math.max(b[o + 1] - e[1], 0, e[1] - b[o + 4]),
      dz = Math.max(b[o + 2] - e[2], 0, e[2] - b[o + 5]);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  };
  const inView = (b, o, pl, pad) => {
    for (let q = 0; q < 5; q++) {
      const p = pl[q],
        x = p[0] > 0 ? b[o + 3] : b[o],
        y = p[1] > 0 ? b[o + 4] + pad : b[o + 1] - pad,
        z = p[2] > 0 ? b[o + 5] : b[o + 2];
      if (p[0] * x + p[1] * y + p[2] * z + p[3] < -0.05) return false;
    }
    return true;
  };
  const partList = (k, n) => {
    const T = tree[k];
    let l = T.lists.get(n);
    if (l) return l;
    const i = n % T.nx,
      j = (n / T.nx) | 0,
      out = [],
      x0 = (i * G) << k,
      y0 = (j * G) << k;
    for (let y = 0; y < G; y++)
      for (let x = 0; x < G; x++) {
        const ci = (x0 + (x << k)) >> S,
          cj = (y0 + (y << k)) >> S;
        if (ci >= vw || cj >= vh || !COV[cj * BW + ci]) continue;
        const a = y * (G + 1) + x,
          b = a + 1,
          cc = a + G + 1,
          dd = cc + 1;
        if (flip) out.push(a, b, cc, b, dd, cc);
        else out.push(a, cc, b, b, cc, dd);
      }
    l = Uint16Array.from(out);
    T.lists.set(n, l);
    return l;
  };
  const relief = Math.max(rmsD * 3, detAmp, 0.004),
    maxD = amp + detAmp;
  for (let k = Math.max(0, S - 2); k <= S; k++) {
    const T = tree[k];
    for (let n = 0; n < T.cov.length; n++) if (T.cov[n] === 1) partList(k, n);
  }
  let E3, PL, PAD, L2, LIN;
  const visit = (k, i, j, inside) => {
    const T = tree[k],
      n = j * T.nx + i;
    if (!T.cov[n]) return;
    const o = n * 6,
      b = T.box;
    if (!inside) {
      inside = true;
      for (let q = 0; q < 5; q++) {
        const p = PL[q],
          px = p[0],
          py = p[1],
          pz = p[2];
        const cx = (b[o] + b[o + 3]) * 0.5,
          cy = (b[o + 1] + b[o + 4]) * 0.5,
          cz = (b[o + 2] + b[o + 5]) * 0.5;
        const r =
          Math.abs(px) * (b[o + 3] - cx) + Math.abs(py) * (b[o + 4] - cy + PAD) + Math.abs(pz) * (b[o + 5] - cz);
        const dd = px * cx + py * cy + pz * cz + p[3];
        if (dd < -r - 0.05) return;
        if (dd < r) inside = false;
      }
    }
    const dist = boxDist(b, o, E3);
    if (k > 0 && (dist > 0.05 ? dist : 0.05) * LIN < T.lin[n]) {
      const i2 = i * 2,
        j2 = j * 2,
        k1 = k - 1;
      visit(k1, i2, j2, inside);
      visit(k1, i2 + 1, j2, inside);
      visit(k1, i2, j2 + 1, inside);
      visit(k1, i2 + 1, j2 + 1, inside);
      return;
    }
    if (nSel === selCap) {
      selCap *= 2;
      const a = new Float32Array(selCap);
      a.set(selD);
      selD = a;
      const b = new Uint32Array(selCap);
      b.set(selN);
      selN = b;
      order = new Uint32Array(selCap);
    }
    selD[nSel] = dist;
    selN[nSel] = k * 16777216 + n;
    nSel++;
  };
  const NB = 256,
    bc = new Uint32Array(NB + 1);
  const rec = {
    name: c.name,
    dead: false,
    d,
    L,
    signature: () => `${nFull}/${nPart}/${nPartIdx}/${nOut}/${sig >>> 0}`,
    restore() {
      d.visible = vis0;
      nd?.remove();
    },
    release() {
      mesh.vertices = mesh.indices = null;
      if (outer) outer.indices = null;
      BB = BF = BU = seatA = mask = SAT = null;
    },
    fail() {
      rec.dead = true;
      handBack = true;
      if (rec.pieces) rec.pieces.remove();
    },
    update(V) {
      const e = V.eye,
        vp = V.vp;
      const kk = [
        e[0],
        e[1],
        e[2],
        V.pa,
        V.tau,
        V.k,
        V.debug,
        vp[0],
        vp[1],
        vp[2],
        vp[5],
        vp[6],
        vp[9],
        vp[10],
        vp[12],
        vp[14],
      ];
      let same = true;
      for (let q = 0; q < 16; q++)
        if (last[q] !== kk[q]) {
          same = false;
          last[q] = kk[q];
        }
      if (same) return;
      const ts = performance.now();
      if (V.k !== thK) setThresholds(V.k);
      const far1 = Math.max(40, Math.min(140, (relief * 2) / (V.pa * Math.max(V.tau, 0.5)))),
        far0 = far1 * 0.7;
      const dAll = boxDist(all, 0, e);
      nFull = nPart = nPartIdx = nOut = outTris = sig = 0;
      hist.fill(0);
      PAD = maxD * Math.max(1, V.k) + 0.05 + (pieces ? pieces.maxH + pieces.maxR : 0);
      handBack = dAll > far1 || (V.k <= 0 && !V.debug) || !inView(all, 0, V.planes, PAD + 1);
      if (handBack) {
        rec.pieces?.clear();
        selMs = performance.now() - ts;
        return;
      }
      L2 = Math.log2(V.pa * V.tau);
      E3 = e;
      PL = V.planes;
      PAD = maxD * Math.max(1, V.k) + 0.02;
      U[0] = e[0];
      U[1] = e[1];
      U[2] = e[2];
      U[3] = V.k;
      U[4] = L2;
      U[5] = V.debug;
      U[6] = V.pa;
      U[7] = V.tau;
      U[8] = comp.gain;
      U[9] = far0;
      U[10] = far1;
      device.queue.writeBuffer(ub, 0, U);
      const T0p = tree[K];
      for (let tries = 0; ; tries++) {
        nSel = 0;
        LIN = 2 ** L2;
        for (let j = 0; j < T0p.ny; j++) for (let i = 0; i < T0p.nx; i++) visit(K, i, j, false);
        if (nSel <= MAXN || tries > 12) break;
        L2 += 0.5;
        U[4] = L2;
        device.queue.writeBuffer(ub, 0, U);
      }
      let dmax = dAll + 1e-3;
      for (let q = 0; q < nSel; q++) if (selD[q] > dmax) dmax = selD[q];
      const sc = (NB - 1) / Math.sqrt(dmax - dAll + 1e-6);
      bc.fill(0);
      for (let q = 0; q < nSel; q++) {
        const b = (Math.sqrt(Math.max(0, selD[q] - dAll)) * sc) | 0;
        selD[q] = b;
        bc[b + 1]++;
      }
      for (let b = 0; b < NB; b++) bc[b + 1] += bc[b];
      for (let q = 0; q < nSel; q++) order[bc[selD[q]]++] = selN[q];
      let slot = 0;
      const put = (code) => {
        const k = code >>> 24,
          n = code & 0xffffff,
          T = tree[k];
        nodes[slot * 4] = ((n % T.nx) * G) << k;
        nodes[slot * 4 + 1] = (((n / T.nx) | 0) * G) << k;
        nodes[slot * 4 + 2] = k;
        slot++;
        hist[k]++;
        sig = (Math.imul(sig, 31) + code) | 0;
      };
      for (let q = 0; q < nSel && slot < MAXN; q++) {
        const code = order[q];
        if (tree[code >>> 24].cov[code & 0xffffff] === 2) put(code);
      }
      nFull = slot;
      for (let q = 0; q < nSel && slot < MAXN; q++) {
        const code = order[q],
          k = code >>> 24,
          n = code & 0xffffff;
        if (tree[k].cov[n] !== 1) continue;
        const l = partList(k, n);
        if (!l.length) continue;
        if (nPartIdx + l.length > partCap) {
          while (nPartIdx + l.length > partCap) partCap *= 2;
          const nn = new Uint32Array(partCap);
          nn.set(partIdx);
          partIdx = nn;
          partBuf.destroy();
          partBuf = R.buf(partCap * 4, 'index');
        }
        const o = (slot + 1) * VPP;
        put(code);
        for (let m = 0; m < l.length; m++) partIdx[nPartIdx + m] = o + l[m];
        nPartIdx += l.length;
        nPart++;
      }
      if (slot) device.queue.writeBuffer(nb, 0, nodes, 0, slot * 4);
      if (nPartIdx) device.queue.writeBuffer(partBuf, 0, partIdx, 0, nPartIdx);
      if (outer) {
        const kpx = V.pa * V.tau,
          chs = outer.chunks;
        for (let q = 0; q < chs.length; q++) {
          const ch_ = chs[q];
          if (!inView(ch_.bb, 0, V.planes, 0)) continue;
          const allow = boxDist(ch_.bb, 0, e) * kpx;
          let pick = 0;
          while (pick + 1 < ch_.lv.length && ch_.lv[pick + 1].err <= allow) pick++;
          const l = ch_.lv[pick];
          outTris += l.n / 3;
          if (nOut && outRuns[nOut * 2 - 2] + outRuns[nOut * 2 - 1] === l.first) outRuns[nOut * 2 - 1] += l.n;
          else {
            outRuns[nOut * 2] = l.first;
            outRuns[nOut * 2 + 1] = l.n;
            nOut++;
          }
        }
      }
      rec.pieces?.update(V, far0, far1);
      selMs = performance.now() - ts;
    },
    stats() {
      const ps = rec.pieces ? rec.pieces.stats() : { source: 0, drawn: 0, count: 0 };
      const gt = nFull * G * G * 2 + nPartIdx / 3;
      return {
        name: c.name,
        sourceTriangles: (s.w - 1) * (s.h - 1) * 2 + ps.source,
        latticeTriangles: L.lw * L.lh * 2,
        originalTriangles: meshTris,
        drawnTriangles: gt + outTris + ps.drawn,
        gridTriangles: gt,
        outsideTriangles: outTris,
        outsideDraws: nOut,
        pieceTriangles: ps.drawn,
        pieces: ps.count,
        clusters: nFull + nPart,
        levels: hist.slice(),
        originalLevel: S,
        spacingMM: +(spacing * 1000).toFixed(2),
        handedBack: handBack,
        gain: +comp.gain.toFixed(3),
        gpuMB: +((rec.gpu || 0) / 1048576).toFixed(1),
        initMs: rec.ms,
        selectMs: +selMs.toFixed(2),
      };
    },
  };
  const desc = { layouts: [...(d.layouts || []), bg.layout], bindGroups: [...(d.bindGroups || []), bg.group] };
  const vis0 = d.visible;
  const pj = pieces
    ? buildPieces(R, pieces, { c, d, P, common, shade, desc, seat, vis0, active: () => !rec.dead && !handBack }).then(
        (r) => {
          rec.pieces = r;
          if (rec.dead) r.remove();
        },
        (e) => {
          ctx.warn(`lod ${c.name} pieces off: ${e.message}`);
        },
      )
    : null;
  let nd = null;
  try {
    nd = await env.replace(d, {
      vkFail: (e) => {
        rec.fail();
        (R.vkFail || ((x) => ctx.warn(`lod ${c.name}: ${x?.message || x}`)))(e);
      },
      code: P.code + common + shade + vert,
      vs: 'l_vs',
      fs: 'l_fs',
      buffers: [],
      cull: d.cull === 'back' && !d.frontFace ? 'back' : 'none',
      ...desc,
      keepOriginal: () => handBack || rec.dead,
      draw(pass, v) {
        try {
          if (nFull) {
            pass.setIndexBuffer(grid.ib, 'uint16');
            pass.drawIndexed(grid.n, nFull);
          }
          if (nPartIdx) {
            pass.setIndexBuffer(partBuf, 'uint32');
            pass.drawIndexed(nPartIdx);
          }
          if (nOut) {
            pass.setPipeline((env.E.dbg && d.debugPipe) || d.pipeline);
            (d.bindGroups || []).forEach((g, i) => pass.setBindGroup(i + 1, typeof g === 'function' ? g(v) : g));
            pass.setVertexBuffer(0, outVB);
            pass.setIndexBuffer(outIB, 'uint32');
            for (let q = 0; q < nOut; q++) pass.drawIndexed(outRuns[q * 2 + 1], 1, outRuns[q * 2]);
          }
        } catch (e) {
          rec.fail();
        }
      },
    });
    await pj;
  } catch (e) {
    rec.fail();
    throw e;
  }
  rec.ms = Math.round(performance.now() - tStart);
  return rec;
}

function compensation(env, c, s, rect, base, px, w, h, mask, detStats, look, tune) {
  const L = env.sun,
    lum = (a) => 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  const sunL = env.E.light?.sunColor ? lum(env.E.light.sunColor) : 4,
    skyL = (env.E.light?.skyColor ? lum(env.E.light.skyColor) : 0.4) * 1.3;
  let before = 0,
    after = 0,
    act = 0;
  const rw = rect[2] - rect[0],
    rh = rect[3] - rect[1];
  const kx = (s.w - 1) / rw,
    ky = (s.h - 1) / rh;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4,
        ao = px[o + 2] / 255,
        vis = px[o + 3] / 255;
      const u = (x + 0.5) / w,
        v = (y + 0.5) / h,
        gi = rect[0] + u * rw,
        gj = rect[1] + v * rh;
      const ci = Math.min(c.nx - 2, Math.max(0, Math.floor(gi))),
        cj = Math.min(c.ny - 2, Math.max(0, Math.floor(gj))),
        k = cj * c.nx + ci;
      if (!(base.cell[k] & 1)) continue;
      const n = [base.NR[k * 3], base.NR[k * 3 + 1], base.NR[k * 3 + 2]];
      const a = Math.min(s.w - 2, Math.max(1, Math.floor(u * s.w))),
        b = Math.min(s.h - 2, Math.max(1, Math.floor(v * s.h))),
        q = b * s.w + a;
      let dA = 1,
        dV = 1,
        dw = 0;
      detStats.forEach((st, i) => {
        const wt = mask[q * 4 + 1 + i] / 255;
        dw = Math.max(dw, wt);
        dA *= 1 + (st[0] - 1) * wt;
        dV *= 1 + (st[1] - 1) * wt * look.detailShadow;
      });
      const A = Math.max(0, 1 - (1 - ao * dA) * look.ao * tune.aoK),
        S = Math.max(0, 1 - (1 - vis * dV) * look.shadow * tune.shK);
      const cm = c.cell(gi, gj);
      const gx = ((s.disp[q + 1] - s.disp[q - 1]) / ((2 * cm[0]) / kx)) * look.normal,
        gy = ((s.disp[q + s.w] - s.disp[q - s.w]) / ((2 * cm[1]) / ky)) * look.normal;
      const wx = c.right[0] * gx + c.fwd[0] * gy,
        wz = c.right[1] * gx + c.fwd[1] * gy;
      let m = [n[0] - wx * n[1], n[1], n[2] - wz * n[1]];
      const ml = Math.hypot(...m);
      m = m.map((t) => t / ml);
      const d0 = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) * sunL,
        d1 = Math.max(0, m[0] * L[0] + m[1] * L[1] + m[2] * L[2]) * sunL;
      const i0 = skyL * (0.6 + 0.4 * n[1]),
        i1 = skyL * (0.6 + 0.4 * m[1]);
      const af = d1 * S + i1 * A;
      before += d0 + i0;
      after += af;
      act += af * activity(ao, vis, dw);
    }
  if (!before || act < 1e-3) return { gain: 0 };
  return { gain: Math.max(-0.15, Math.min(0.8, ((before - after) / act) * (tune.comp ?? 0.85))) };
}
const activity = (ao, vis, dw) => Math.min(1, (1 - ao) * 8 + (1 - vis) * 4 + dw * 0.5);

function shadeWGSL({ look, tune, L, det, DS, P, hasMask }) {
  const alb = /@group\(1\)\s*@binding\(0\)\s*var\s+(\w+)\s*:\s*texture_2d<f32>/.exec(P.code)?.[1];
  const one = (i) => `{
      let w = wts[${i}] * keepD;
      let tl = lDTex(${i});
      let fp = foot / tl;
      if (w > 0.01) {
        if (fp < ${f(DS.DN / 8)}) {
          let du = lDUV(wp.xz, ${i});
          let da = textureSampleGrad(lD0, lSR, du, ${i}, lDUV(wx, ${i}), lDUV(wy, ${i}));
          dg += lDec(da.xy) * w; ao *= mix(1.0, da.z, w); vis *= mix(1.0, saturate(1.0 - (1.0 - da.w) * ${f(look.detailShadow)}), w);
          ${DS.tone[i] ? `tone *= mix(1.0, textureSampleLevel(lD1, sRepeat, du, ${i}, max(log2(fp), 0.0)).y, w);` : ''}
        } else { ao *= mix(1.0, ${f(DS.stats[i][0])}, w); vis *= mix(1.0, saturate(1.0 - (1.0 - ${f(DS.stats[i][1])}) * ${f(look.detailShadow)}), w); }
      }
    }`;
  return `
fn l_shade(s0: Surface) -> SurfaceOut {
  var s = s0;
  let g = lX.xy; let uv = lF(g);
  let gx = dpdx(uv); let gy = dpdy(uv);
  let wx = dpdx(s.pos.xz); let wy = dpdy(s.pos.xz);
  ${alb ? 'let auv0 = lUV(g); let ax = dpdx(auv0); let ay = dpdy(auv0);' : ''}
  let k = lU[0].w;
  let dbg = i32(lU[1].y);
  let wp = lY.xyz;
  s.pos = wp; s.prevPos = wp;
  if (dbg == 3) { return makeOutput(vec3f(1.0, 0.0, 1.0) * 4.0 / max(frame.exposure, 1e-3), wp, wp); }
  if (lY.w > 0.5) {
    let n = normalize(lZ.xyz);
    let bn = s.geoNormal;
    let grain = s.normal - bn * dot(s.normal, bn);
    s.normal = normalize(n + grain * 0.5);
    s.geoNormal = normalize(mix(bn, n, 0.5));
    s.albedo *= lX.z * ${f(look.gain)};
    s.ao *= mix(0.5, 1.0, lX.w);
    s.wrap *= 0.3;
    s.roughness = clamp(s.roughness + ${f(look.rough)}, 0.05, 1.0);
    s.shadowOffset += lZ.w;
  } else {
    let edge = lEdge(g);
    let fadeF = 1.0 - smoothstep(lU[2].y, lU[2].z, distance(wp, lU[0].xyz));
    if (edge > 0.0 && k > 0.0 && fadeF > 0.0) {
      let a = textureSampleGrad(lT0, lSC, uv, gx, gy);
      ${hasMask || det.length ? 'let mk = textureSampleGrad(lT1, sLinear, uv, gx, gy);' : 'let mk = vec4f(128.0 / 255.0, 0.0, 0.0, 0.0);'}
      let kk = k * fadeF; let k1 = min(kk, 1.0);
      var gu = lDec(a.xy) * kk * ${f(look.normal)};
      let steepU = length(gu);
      gu *= 1.0 / sqrt(1.0 + steepU * steepU / 3.0) * 1.08;
      var ao = a.z; var vis = a.w; var tone = lTone(mk.r);
      var dg = vec2f(0.0);
      ${
        det.length
          ? `let wts = mk.gba * smoothstep(0.0, ${f(L.edge)}, edge);
      let keepD = 1.0 - smoothstep(0.5, 1.3, steepU);   //
      let lx_ = length(wx); let ly_ = length(wy); let foot = max(min(lx_, ly_), max(lx_, ly_) * 0.25);
      ${det.map((_, i) => one(i)).join('\n')}`
          : ''
      }
      let gr = gu + dg * kk * ${f(look.normal)};
      let n0 = s.geoNormal; let n = s.normal;
      let gb = -n0.xz / max(n0.y, 0.25);
      let nb = normalize(vec3f(-gb.x, 1.0, -gb.y));
      let nd = normalize(vec3f(-(gb.x + gr.x), 1.0, -(gb.y + gr.y)));
      let riser = smoothstep(0.45, 1.4, steepU);
      var nn = normalize(n0 + (n - n0) * (1.0 - 0.35 * saturate(length(gr)) - 0.4 * riser) + (nd - nb));
      let V = viewDir(wp); let nv = dot(nn, V); if (nv < 0.05) { nn = normalize(nn + V * (0.05 - nv)); }
      s.normal = nn;
      let ka = min(kk, 2.0);
      let occA = saturate((1.0 - ao) * ${f(look.ao * tune.aoK)} * ka);
      let occS = saturate((1.0 - vis) * ${f(look.shadow * tune.shK)} * ka);
      let ao0 = s.ao;
      s.ao = ao0 * (1.0 - occA * mix(0.45, 1.0, ao0));
      let so0 = s.sunOcclusion;
      s.sunOcclusion = min(so0, so0 * (1.0 - occS) + (1.0 - so0) * occS * so0 * 0.5);
      ${
        alb
          ? `let softW = riser * smoothstep(0.75, 0.92, n0.y);
      if (softW > 0.05) {
        let auv = lUV(g);
        let sharp = vkLuma(textureSampleGrad(${alb}, sLinear, auv, ax, ay).rgb);
        let soft = vkLuma(textureSampleLevel(${alb}, sLinear, auv, 4.0).rgb);
        s.albedo *= mix(1.0, clamp((soft + 0.01) / (sharp + 0.01), 0.5, 2.0), softW * 0.85);
      }`
          : ''
      }
      s.albedo *= mix(1.0, tone, k1) * (1.0 + lU[2].x * lZ.x * min(ka, 1.5)) * mix(1.0, ${f(look.gain)}, k1);
      s.roughness = clamp(s.roughness + ${f(look.rough)} * k1, 0.05, 1.0);
      let sunk = max(-lX.z, 0.0);
      s.shadowOffset += select(0.0, (sunk / max(frame.sunDir.y, 0.25)) * 1.2 + 0.004 * k1, sunk > 0.0);
      if (dbg == 2) { return makeOutput(vec3f(ao, vis, 0.5 + lX.z * 10.0) / max(frame.exposure, 1e-3), wp, wp); }
    }
  }
  if (dbg == 1) {
    let l = select(lX.w, 9.0, lY.w > 0.5);
    s.albedo = mix(s.albedo, (0.5 + 0.5 * cos(6.283 * (l * 0.17 + vec3f(0.0, 0.33, 0.67)))) * 0.6, 0.75);
  }
  if (dbg == 4) { s.geoNormal = s.normal; }
  return shade(s);
}`;
}
