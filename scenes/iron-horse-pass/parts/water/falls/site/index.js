import { ROCK, WET, CUT, CUTW } from './wgsl.js';
import { banks, watch, join } from './banks.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const KNOBS = [
  ['gain', 24, 1.4],
  ['dark', 25, 0.5],
  ['sheen', 26, 1],
  ['bump', 27, 1],
  ['form', 28, 1],
  ['face', 29, 0.55],
  ['joints', 30, 1],
  ['streaks', 31, 1],
  ['blocks', 32, 2.9],
  ['wet', 33, 1],
  ['facet', 34, 0.5],
  ['flow', 35, 1],
  ['seam', 39, 1.25],
  ['sky', 19, 1],
  ['soak', 40, 1],
  ['wall', 41, 1],
  ['debug', 7, 0],
];

function rect(b, m, w, h) {
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    out = 31,
    behind = false;
  for (let k = 0; k < 8; k++) {
    const x = b[k & 1 ? 3 : 0],
      y = b[k & 2 ? 4 : 1],
      z = b[k & 4 ? 5 : 2];
    const X = m[0] * x + m[4] * y + m[8] * z + m[12],
      Y = m[1] * x + m[5] * y + m[9] * z + m[13],
      W = m[3] * x + m[7] * y + m[11] * z + m[15];
    out &= (X < -W ? 1 : 0) | (X > W ? 2 : 0) | (Y < -W ? 4 : 0) | (Y > W ? 8 : 0) | (W < 0 ? 16 : 0);
    if (W < 0.2) {
      behind = true;
      continue;
    }
    x0 = Math.min(x0, X / W);
    x1 = Math.max(x1, X / W);
    y0 = Math.min(y0, Y / W);
    y1 = Math.max(y1, Y / W);
  }
  if (out) return null;
  if (behind) return [0, 0, w, h];
  const X0 = clamp(Math.floor((x0 * 0.5 + 0.5) * w) - 2, 0, w),
    X1 = clamp(Math.ceil((x1 * 0.5 + 0.5) * w) + 2, 0, w),
    Y0 = clamp(Math.floor((0.5 - y1 * 0.5) * h) - 2, 0, h),
    Y1 = clamp(Math.ceil((0.5 - y0 * 0.5) * h) + 2, 0, h);
  return X1 > X0 && Y1 > Y0 ? [X0, Y0, X1 - X0, Y1 - Y0] : null;
}

async function __decImg(b, w, h) {
  const ty =
    b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[4] === 0x66 && b[5] === 0x74 ? 'image/avif' : 'image/webp';
  const im = await createImageBitmap(new Blob([b], { type: ty }), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0);
  im.close();
  return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
}
async function __decTiled(b, live, ca, cols, tw, th, w, h) {
  const out = new Uint8Array(w * h * 4);
  for (let c = 0; c < 4; c++) if (ca[c] >= 0) for (let i = c; i < out.length; i += 4) out[i] = ca[c];
  if (!live.length) return out;
  const px = await __decImg(b, tw, th);
  live.forEach((c, idx) => {
    const ox = (idx % cols) * w,
      oy = ((idx / cols) | 0) * h;
    for (let y = 0; y < h; y++) {
      const src = ((oy + y) * tw + ox) * 4,
        dst = y * w * 4 + c;
      for (let x = 0; x < w; x++) out[dst + x * 4] = px[src + x * 4];
    }
  });
  return out;
}
async function __decSplit(rgbB, aB, ca, w, h) {
  if (aB) {
    const [r, a] = await Promise.all([__decImg(rgbB, w, h), __decImg(aB, w, h)]);
    for (let i = 3; i < r.length; i += 4) r[i] = a[i - 3];
    return r;
  }
  const r = await __decImg(rgbB, w, h);
  if (ca !== 255) for (let i = 3; i < r.length; i += 4) r[i] = ca;
  return r;
}
async function unpack(buf) {
  const hl = new DataView(buf).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))),
    base = 4 + hl;
  const blob = (n, T) => {
    const b = head.blobs[n];
    return b ? new T(buf, base + b[0], b[1] / T.BYTES_PER_ELEMENT) : null;
  };
  const unv = (b, n) => {
    const o = new Uint32Array(n);
    let p = 0;
    for (let i = 0; i < n; i++) {
      let v = 0,
        s = 0,
        c;
      do {
        c = b[p++];
        v |= (c & 127) << s;
        s += 7;
      } while (c & 128);
      o[i] = v;
    }
    return o;
  };
  const unp = (b, nv, nc) => {
    const o = new Uint8Array(b);
    for (let c = 0; c < nc; c++) for (let v = 1; v < nv; v++) o[c * nv + v] += o[c * nv + v - 1];
    return o;
  };
  const mesh2 = (m) => {
    const AQ = m.aq || [63, 31, 31, 20, 31, 31, 31, 31],
      nv = m.nv,
      d = unv(blob(m.name + '.i', Uint8Array), m.ni),
      dp = unv(blob(m.name + '.p', Uint8Array), nv * 3),
      n = unp(blob(m.name + '.n', Uint8Array), nv, 3),
      a = unp(blob(m.name + '.a', Uint8Array), nv, 8);
    const P = new Float32Array(nv * 3),
      N = new Float32Array(nv * 3),
      A = new Uint8Array(nv * 8),
      I = new Uint32Array(m.ni),
      pr = new Int32Array(nv).fill(-1),
      seen = new Uint8Array(nv),
      q = new Int32Array(nv * 3);
    let top = 0;
    for (let i = 0; i < m.ni; i++) {
      const v = (I[i] = top - d[i]);
      if (v >= top) top = v + 1;
      if (!seen[v]) {
        seen[v] = 1;
        const t = i - (i % 3);
        for (let e = 0; e < i - t; e++)
          if (I[t + e] !== v) {
            pr[v] = I[t + e];
            break;
          }
        if (pr[v] < 0) pr[v] = v - 1;
      }
    }
    for (let v = 0; v < nv; v++) {
      for (let c = 0; c < 3; c++) {
        const z = dp[c * nv + v];
        q[3 * v + c] = (z & 1 ? -((z + 1) / 2) : z / 2) + (pr[v] >= 0 ? q[3 * pr[v] + c] : 0);
        P[3 * v + c] = m.lo[c] + q[3 * v + c] * m.sc[c];
        N[3 * v + c] = (n[c * nv + v] - 64) / 63;
      }
      for (let c = 0; c < 8; c++) A[8 * v + c] = Math.round((a[c * nv + v] / AQ[c]) * 255);
    }
    return { P, N, A, I, nv, piece: m.piece, cut: m.cut, yaw0: m.yaw0 };
  };
  const mesh = mesh2;
  const rgba = (n) => {
    const a = blob(n, Uint8Array),
      m = a.length / 4,
      o = new Uint8Array(a.length);
    const T = head.tex?.[n];
    if (T) {
      const w = T[0];
      for (let c = 0; c < 4; c++) {
        const L = (1 << T[1 + c]) - 1,
          r = new Int16Array(w);
        for (let i = 0; i < m; i++) {
          const x = i % w,
            l = x ? r[x - 1] : r[x],
            u = i >= w ? r[x] : l,
            v = (a[c * m + i] + ((l + u + 1) >> 1)) & 255;
          r[x] = v;
          o[4 * i + c] = Math.round((v / L) * 255);
        }
      }
      return o;
    }
    for (let i = 0; i < m; i++) for (let c = 0; c < 4; c++) o[4 * i + c] = a[c * m + i] + (a[c * m + i] >> 6);
    return o;
  };
  const dRgba = {},
    dWet = { v: null };
  if (head.dietTex) {
    await Promise.all(
      Object.entries(head.dietTex).map(async ([k, m]) => {
        const px = await __decTiled(blob(k, Uint8Array), m.live, m.ca, m.cols, m.tw, m.th, m.w, m.h);
        if (k === 'wet') {
          const { nx, ny, nz, gcols } = m,
            WN = nx * ny * nz,
            o = new Uint8Array(WN * 2);
          for (let z = 0; z < nz; z++) {
            const ox = (z % gcols) * nx,
              oy = ((z / gcols) | 0) * ny;
            for (let y = 0; y < ny; y++)
              for (let x = 0; x < nx; x++) {
                const di = x + nx * (y + ny * z),
                  si = ((oy + y) * m.w + ox + x) * 4;
                o[di] = px[si];
                o[WN + di] = px[si + 1];
              }
          }
          dWet.v = o;
        } else dRgba[k] = px;
      }),
    );
  }
  const blob2 = (n, T) => (n === 'wet' && dWet.v ? dWet.v : blob(n, T));
  const rgba2 = (n) => dRgba[n] || rgba(n);
  return { head, blob: blob2, mesh, rgba: rgba2 };
}
function pack(list) {
  let nv = 0,
    ni = 0;
  for (const m of list) {
    nv += m.nv;
    ni += m.I.length;
  }
  const ab = new ArrayBuffer(nv * 24),
    F = new Float32Array(ab),
    S8 = new Int8Array(ab),
    U8 = new Uint8Array(ab),
    I = new Uint32Array(ni);
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  let v0 = 0,
    i0 = 0;
  for (const m of list) {
    for (let v = 0; v < m.nv; v++) {
      const o = (v0 + v) * 24;
      for (let c = 0; c < 3; c++) {
        const x = m.P[3 * v + c];
        F[o / 4 + c] = x;
        if (x < lo[c]) lo[c] = x;
        if (x > hi[c]) hi[c] = x;
        S8[o + 12 + c] = Math.round(clamp(m.N[3 * v + c], -1, 1) * 127);
      }
      const h = m.Hh ? m.Hh[v] : m.piece ? 5 : -1;
      S8[o + 15] = Math.round(clamp((h + 2) / 4 - 1, -1, 1) * 127);
      U8.set(m.A.subarray(8 * v, 8 * v + 8), o + 16);
    }
    for (let i = 0; i < m.I.length; i++) I[i0 + i] = m.I[i] + v0;
    v0 += m.nv;
    i0 += m.I.length;
  }
  return { V: new Uint8Array(ab), I, lo, hi };
}

function tex2(H, data, w, h) {
  const dev = H.dev,
    mips = Math.floor(Math.log2(Math.max(w, h))) + 1;
  const t = H.own(dev.createTexture({ size: [w, h], format: 'rgba8unorm', mipLevelCount: mips, usage: 6 }));
  let cur = data;
  for (let m = 0; m < mips; m++) {
    dev.queue.writeTexture({ texture: t, mipLevel: m }, cur, { bytesPerRow: w * 4 }, [w, h]);
    if (m === mips - 1) break;
    const W = Math.max(1, w >> 1),
      Hh = Math.max(1, h >> 1),
      nx = new Uint8Array(W * Hh * 4);
    for (let j = 0; j < Hh; j++)
      for (let i = 0; i < W; i++) {
        const a = 4 * (Math.min(2 * i, w - 1) + w * Math.min(2 * j, h - 1)),
          b = 4 * (Math.min(2 * i + 1, w - 1) + w * Math.min(2 * j, h - 1)),
          c = 4 * (Math.min(2 * i, w - 1) + w * Math.min(2 * j + 1, h - 1)),
          d = 4 * (Math.min(2 * i + 1, w - 1) + w * Math.min(2 * j + 1, h - 1));
        for (let k = 0; k < 4; k++)
          nx[4 * (i + W * j) + k] = (cur[a + k] + cur[b + k] + cur[c + k] + cur[d + k] + 2) >> 2;
      }
    cur = nx;
    w = W;
    h = Hh;
  }
  return t.createView();
}
function stones(V, I) {
  const nv = V.length / 16,
    out = [];
  let s = 0;
  const close = (e) => {
    let x0 = 1e9,
      x1 = -1e9,
      y0 = 1e9,
      y1 = -1e9,
      z0 = 1e9,
      z1 = -1e9,
      wl = 0,
      reach = 0,
      tone = 0;
    for (let v = s; v < e; v++) {
      const o = 16 * v;
      x0 = Math.min(x0, V[o]);
      x1 = Math.max(x1, V[o]);
      y0 = Math.min(y0, V[o + 1]);
      y1 = Math.max(y1, V[o + 1]);
      z0 = Math.min(z0, V[o + 2]);
      z1 = Math.max(z1, V[o + 2]);
      wl += V[o + 1] - V[o + 3];
      reach += V[o + 10];
      tone += V[o + 7];
    }
    const n = e - s,
      o = 16 * s;
    out.push({
      s,
      e,
      x: (x0 + x1) / 2,
      z: (z0 + z1) / 2,
      ex: (x1 - x0) / 2,
      ez: (z1 - z0) / 2,
      top: y1,
      bot: y0,
      wl: wl / n,
      reach: reach / n,
      tone: tone / n,
      seed: V[o + 12],
      yaw: V[o + 13],
      r: Math.abs(V[o + 14]),
      foam: V[o + 15],
      rib: V[o + 9] === 0.25 && V[o + 10] === Math.fround(1.2),
    });
    s = e;
  };
  for (let v = 1; v < nv; v++) {
    const o = 16 * v;
    if (V[o + 12] !== V[o - 4] || V[o + 13] !== V[o - 3]) close(v);
  }
  if (nv) close(nv);
  return out;
}
const looksLikeRocks = (V) => {
  const nv = V.length / 16;
  if (!Number.isInteger(nv) || nv < 8) return false;
  for (let k = 0; k < 16; k++) {
    const o = 16 * Math.floor((k * (nv - 1)) / 15),
      l = Math.hypot(V[o + 4], V[o + 5], V[o + 6]);
    if (
      !(Math.abs(l - 1) < 0.05) ||
      !(V[o + 7] > 0 && V[o + 7] < 2) ||
      !(V[o + 8] >= 0 && V[o + 8] <= 1.5) ||
      !(Math.abs(V[o + 14]) < 50)
    )
      return false;
  }
  return true;
};

export default {
  name: 'site',
  order: 5,
  async load(H) {
    H.shared.siteData?.unhook?.();
    H.shared.siteData = null;
    const buf = await H.load('water-falls-site.bin', true);
    if (!buf) return;
    const D = await unpack(buf);
    H.shared.siteData = D;
    D.taken = [];
    D.placed = 0;
    D.rank = H.up ? 1 : 0;
    D.unhook = () => {};
    const { head } = D;
    const O = head.origin,
      [fx, fz] = head.dir;
    D.toW = (p) => [O[0] + fz * p[0] + fx * p[2], O[1] + p[1], O[2] - fx * p[0] + fz * p[2]];
    D.toL = (p) => {
      const x = p[0] - O[0],
        z = p[2] - O[2];
      return [fz * x - fx * z, p[1] - O[1], fx * x + fz * z];
    };
    const P = head.pool;
    D.inPool = (s) => {
      const l = D.toL([s.x, s.wl, s.z]);
      return (
        !s.rib &&
        l[2] > P.z0 &&
        l[2] < (H.reach > 0 ? Math.min(P.z1, H.reach - 12) : P.z1) &&
        Math.abs(l[0]) < P.x &&
        l[1] < 6 &&
        l[1] > -12 &&
        s.top - s.bot < 30 &&
        s.ex < 15 &&
        s.ez < 15
      );
    };
    D.swap = H.param('site.swap', 1) > 0 && head.blocks.length > 0;
    if (D.swap && H.teeth?.I?.length && looksLikeRocks(H.teeth.V)) {
      const { V, I } = H.teeth,
        drop = new Uint8Array(V.length / 16);
      let n = 0;
      for (const s of stones(V, I))
        if (D.inPool(s)) {
          drop.fill(1, s.s, s.e);
          D.taken.push(s);
          n++;
        }
      if (n) {
        const K = [];
        for (let i = 0; i < I.length; i += 3) if (!drop[I[i]]) K.push(I[i], I[i + 1], I[i + 2]);
        H.teeth = { V, I: Uint32Array.from(K) };
      }
    }
  },
  async init(H) {
    const S = H.shared.siteData;
    if (!S) {
      banks.stop();
      return null;
    }
    const { ctx, dev } = H,
      eng = ctx.engine,
      { head } = S;
    if (!eng || !ctx.frameBGL) return null;
    if (S.swap) {
      S.unhook = catchStones(H, S);
      H.own({ destroy: () => S.unhook() });
    }
    const G = head.wet,
      wv = S.blob('wet', Uint8Array),
      WN = G.n[0] * G.n[1] * G.n[2],
      rg = new Uint8Array(WN * 2);
    for (let i = 0; i < WN; i++) {
      rg[2 * i] = wv[i];
      rg[2 * i + 1] = wv[WN + i];
    }
    const wetT = H.own(dev.createTexture({ size: G.n, dimension: '3d', format: 'rg8unorm', usage: 6 }));
    dev.queue.writeTexture({ texture: wetT }, rg, { bytesPerRow: G.n[0] * 2, rowsPerImage: G.n[1] }, G.n);
    const wetAt = (p, c = 0) => {
      const q = [0, 1, 2].map((i) => Math.floor((p[i] - G.o[i]) / G.dx));
      return q.some((v, i) => v < 0 || v >= G.n[i]) ? 0 : wv[c * WN + q[0] + G.n[0] * (q[1] + G.n[1] * q[2])] / 252;
    };
    const det = tex2(H, S.rgba('det'), head.det, head.det);
    const fm = head.face,
      face = fm ? tex2(H, S.rgba('face'), fm.n[0], fm.n[1]) : tex2(H, new Uint8Array([128, 128, 160, 128]), 1, 1);
    const flow =
      fm && head.blobs.flow
        ? tex2(H, S.rgba('flow'), ...(fm.fn || fm.n))
        : tex2(H, new Uint8Array([0, 0, 128, 0]), 1, 1);
    const smp = dev.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      maxAnisotropy: 4,
    });
    const wsz = G.n.map((n) => n * G.dx);
    try {
      return await build(H, S, { wetT, wetAt, det, face, flow, smp, wsz, G });
    } catch (e) {
      S.unhook();
      banks.stop();
      throw e;
    }
  },
};

async function build(H, S, R) {
  const { ctx, dev } = H,
    eng = ctx.engine,
    { head } = S,
    st = head.stone,
    G = R.G,
    fm = head.face;
  const U = new Float32Array(44);
  U.set([...head.origin, head.H, ...head.dir, 0, 0, ...st.alb, st.contrast ?? 0.3, ...G.o, G.dx, ...R.wsz, 0]);
  U.set(fm ? [fm.o[0], fm.o[1], 1 / (fm.n[0] * fm.cell), 1 / (fm.n[1] * fm.cell)] : [0, 0, 1, 1], 20);
  const [fx, fz] = head.dir,
    dirW = (v) => [fz * v[0] + fx * v[2], v[1], -fx * v[0] + fz * v[2]];
  const k = head.key || [0.45, 0.75, 0.5],
    kl = Math.hypot(...k);
  U.set([...dirW(k.map((v) => v / kl)), 0], 36);
  const ubo = H.own(dev.createBuffer({ size: 176, usage: 72 }));
  const defs = { ...(st.knobs || {}), ...(head.knobs || {}) };
  const sync = (t) => {
    for (const [n, i, d] of KNOBS) U[i] = H.param('site.' + n, defs[n] ?? d);
    U[6] = t % 600;
    dev.queue.writeBuffer(ubo, 0, U);
  };
  sync(0);
  const ents = [
    { binding: 0, visibility: 3, buffer: {} },
    { binding: 1, visibility: 3, texture: { viewDimension: '3d' } },
    { binding: 2, visibility: 3, texture: {} },
    { binding: 3, visibility: 3, texture: {} },
    { binding: 4, visibility: 3, sampler: {} },
    { binding: 6, visibility: 3, texture: {} },
  ];
  const res = [{ buffer: ubo }, R.wetT.createView(), R.det, R.face, R.smp, R.flow];
  const bgl = dev.createBindGroupLayout({ entries: ents }),
    wbgl = dev.createBindGroupLayout({
      entries: [
        ...ents,
        { binding: 5, visibility: 2, texture: { sampleType: 'depth' } },
        { binding: 7, visibility: 2, texture: { sampleType: 'unfilterable-float' } },
      ],
    });
  const bg = (l, r) =>
    dev.createBindGroup({
      layout: l,
      entries: r.map((resource, i) => ({ binding: i < 5 ? i : i === 5 ? 6 : i === 6 ? 5 : 7, resource })),
    });
  const rbg = bg(bgl, res);
  const A = (shaderLocation, offset, format) => ({ shaderLocation, offset, format });
  const vbl = [
    {
      arrayStride: 24,
      attributes: [A(0, 0, 'float32x3'), A(1, 12, 'snorm8x4'), A(2, 16, 'unorm8x4'), A(3, 20, 'unorm8x4')],
    },
  ];
  const [rm, wm] = await Promise.all([
    ctx.shader(ctx.commonWGSL + ROCK, 'falls-site-rock'),
    ctx.shader(ctx.commonWGSL + WET, 'falls-site-wet'),
  ]);
  const [rpipe, wpipe] = await Promise.all([
    dev.createRenderPipelineAsync({
      label: 'falls-site-rock',
      layout: dev.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, bgl] }),
      vertex: { module: rm, entryPoint: 'vs', buffers: vbl },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      fragment: { module: rm, entryPoint: 'fs', targets: [{ format: 'rgba16float' }, { format: 'rg16float' }] },
      depthStencil: { format: 'depth32float', depthCompare: 'greater-equal', depthWriteEnabled: true },
    }),
    dev.createRenderPipelineAsync({
      label: 'falls-site-wet',
      layout: dev.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, wbgl] }),
      vertex: { module: wm, entryPoint: 'vs' },
      fragment: { module: wm, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
    }),
  ]);
  const wbox = (a, b) => {
    const r = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let q = 0; q < 8; q++) {
      const w = S.toW([q & 1 ? b[0] : a[0], q & 2 ? b[1] : a[1], q & 4 ? b[2] : a[2]]);
      for (let c = 0; c < 3; c++) {
        r[c] = Math.min(r[c], w[c]);
        r[c + 3] = Math.max(r[c + 3], w[c]);
      }
    }
    return r;
  };
  const draws = [];
  const upload = (list, name) => {
    if (!list.length) return;
    const m = pack(list);
    if (!m.I.length) return;
    let sum = 0;
    if (name === 'blocks') {
      const w = new Uint32Array(m.V.buffer);
      for (let i = 0; i < w.length; i++) sum = Math.imul(sum ^ w[i], 16777619);
    }
    draws.push({ name, vb: H.buf(m.V, 32), ib: H.buf(m.I, 16), n: m.I.length, box: wbox(m.lo, m.hi), sum });
  };
  const meshes = head.meshes.map(S.mesh);
  upload(
    meshes.filter((m) => !m.cut),
    'rock',
  );
  let cut = null;
  if (head.cut && meshes.some((m) => m.cut) && H.param('site.cut', 1) > 0) {
    try {
      cut = await makeCut(H, S, { bgl, rbg, rm, vbl, wbox });
      upload(
        meshes.filter((m) => m.cut),
        'cut',
      );
      cut.draw = draws[draws.length - 1];
    } catch (e) {
      console.warn('falls site: carve off', e);
      cut = null;
    }
  }
  const WA = head.wash;
  const washAt = (c, r) => {
    if (!WA?.sec?.length) return null;
    let best = null;
    WA.sec.forEach((s, i) => {
      const dx = c[0] - s[0],
        dz = c[2] - s[1],
        d = Math.max(0, Math.hypot(dx, dz) - r * 0.7),
        k = s[2] * (1 - ss(0.3 * WA.reach, WA.reach, d));
      if (k > 0.05 && (!best || k > best.k)) best = { k };
    });
    return best;
  };
  const lib = head.blocks.map(S.mesh);
  const place = (list) => {
    const out = [],
      kept = [];
    const rad = (s) => {
      const r = Math.sqrt(s.ex * s.ez) * 0.92;
      return s.r > 0.2 ? clamp(r, s.r * 0.7, s.r * 1.3) : r;
    };
    for (const s of [...list].sort((a, b) => rad(b) - rad(a))) {
      const r = rad(s),
        host = kept.find(
          (k) => Math.hypot(k.s.x - s.x, k.s.z - s.z) < k.r * 0.9 + r * 0.8 && Math.abs(k.s.wl - s.wl) < 2,
        );
      if (host) {
        host.area += r * r * 0.2;
        continue;
      }
      if (r < 0.8) continue;
      kept.push({ s, r, area: r * r });
    }
    const FT = head.foot,
      hide = (x, z, r, up) => {
        if (!FT?.pts?.length || H.param('site.foot', 1) <= 0) return 0;
        let worst = 0;
        for (const e of FT.cams) {
          const dz = e[2] - z;
          if (dz < 5) continue;
          for (const [px, pz] of FT.pts) {
            const L = e[2] - pz;
            if (z < pz - r - 2 || L < 10) continue;
            const t = clamp((z - pz) / L, 0, 0.95),
              rx = px + (e[0] - px) * t,
              ry = e[1] * t;
            if (ry > up + 0.5) continue;
            const o = r * 0.9 + 0.5 - Math.abs(x - rx);
            if (o > 0) worst = Math.max(worst, (o / Math.max(r, 1)) * (1 - 0.6 * ss(0, up + 0.5, ry)));
          }
        }
        return worst;
      };
    const mid = FT?.pts?.length ? (FT.pts[0][0] + FT.pts[FT.pts.length - 1][0]) / 2 : 0;
    kept.forEach((k, ki) => {
      const s = k.s,
        c = S.toL([s.x, s.wl, s.z]);
      let r = Math.min(Math.sqrt(k.area) * 0.92, k.r * 1.05 + 0.1, 4.2);
      const hgt = clamp(s.top - s.wl, 0.12, 6),
        dep = clamp(s.wl - s.bot, 0.6, 8);
      let up = clamp(hgt, r * 0.5, r * 0.85);
      if (hide(c[0], c[2], r, up) > 0.1) {
        const sd = c[0] < mid ? -1 : 1;
        let best = null;
        for (const sc of [1, 0.85, 0.7, 0.55]) {
          for (let m = 0; m <= Math.min(9, r * 1.8 + 1) && !best; m += 0.5)
            if (hide(c[0] + sd * m, c[2], r * sc, up * sc) <= 0.15) best = [m, sc];
          if (best) break;
        }
        if (!best) return;
        c[0] += sd * best[0];
        r *= best[1];
        up *= best[1];
      }
      const hs = Math.abs(Math.sin(s.seed * 917.13 + s.x * 0.37) * 43758.5) % 1;
      const M = lib[(ki * 5 + (ki >= 6 ? 1 : 0)) % lib.length];
      const yaw = k.r > 3 ? (M.yaw0 || 0) + (c[0] < 0 ? 0.35 : -0.35) + (hs - 0.5) * 0.4 : s.yaw + hs * 6.283,
        cy = Math.cos(yaw),
        sy = Math.sin(yaw);
      const sink = 0.05 * up,
        ky = up / r;
      const P = new Float32Array(M.nv * 3),
        N = new Float32Array(M.nv * 3),
        Aa = new Uint8Array(M.A),
        Hh = new Float32Array(M.nv);
      const wa = washAt(c, r),
        wk = wa ? clamp(wa.k * WA.k, 0, 1) : 0;
      const w0 = Math.max(R.wetAt([c[0], c[1] + 1, c[2]]) * 0.6, wk * 0.95),
        reach = clamp(up * (0.28 + 0.15 * Math.min(s.foam, 1) + 0.3 * wk), 0.25, 2.8);
      for (let v = 0; v < M.nv; v++) {
        const x = M.P[3 * v],
          y = M.P[3 * v + 1],
          z = M.P[3 * v + 2],
          yy = (y >= 0 ? y * up : y * dep) - sink;
        P[3 * v] = c[0] + (x * cy - z * sy) * r;
        P[3 * v + 1] = c[1] + yy;
        P[3 * v + 2] = c[2] + (x * sy + z * cy) * r;
        Hh[v] = yy;
        const a = M.N[3 * v],
          b = M.N[3 * v + 1] / ky,
          d = M.N[3 * v + 2],
          l = Math.hypot(a, b, d) || 1;
        N[3 * v] = (a * cy - d * sy) / l;
        N[3 * v + 1] = b / l;
        N[3 * v + 2] = (a * sy + d * cy) / l;
        Aa[8 * v] = Aa[8 * v] * (0.8 + 0.2 * ss(-0.2, 0.3 + 0.4 * up, yy));
        Aa[8 * v + 1] = 255 * 0.25 * ((hs * 3.7) % 1) + Aa[8 * v + 1] * 0.75;
        Aa[8 * v + 4] = 255 * w0;
        Aa[8 * v + 5] = (255 * reach) / 3;
        Aa[8 * v + 6] = 0;
        Aa[8 * v + 7] = 90 + 160 * hs;
      }
      out.push({ P, N, A: Aa, I: M.I, nv: M.nv, Hh });
    });
    upload(out, 'blocks');
    S.placed += out.length;
  };
  place(S.taken);
  S.place = place;
  const wbx = wbox(
    G.o,
    G.o.map((v, i) => v + R.wsz[i]),
  );
  let wkey = null,
    wT = null,
    wbg = null,
    dead = false,
    over = false;
  const skip = (k) => eng.skip?.has(k);
  const me = { rank: S.rank };
  const fitWet = (w, h, z) => {
    const T = me.J.get(0, w, h);
    if (wkey !== z || wT !== T) {
      wkey = z;
      wT = T;
      wbg = bg(wbgl, [...res, z, T.a[0].v]);
    }
    return T;
  };
  me.fit = (w, h, z) => {
    fitWet(w, h, z);
    cut?.fit(me.J, w, h, z);
  };
  me.end = () => {
    S.unhook();
    banks.stop();
    if (!over) {
      over = true;
      console.log(`falls site (${H.tierName || 'great'}): ${S.taken.length} pool stones swapped for ${S.placed} slabs`);
    }
  };
  const keep = (view) => ({ view, loadOp: 'load', storeOp: 'store' }),
    keepZ = (view) => ({ view, depthLoadOp: 'load', depthStoreOp: 'store' });
  me.warm = (e, E) => {
    const bind = (d, pipe) => {
      const p = e.beginRenderPass(d);
      p.setPipeline(pipe);
      p.end();
    };
    bind({ colorAttachments: [keep(E.copyV)] }, wpipe);
    bind({ colorAttachments: [keep(E.copyV), keep(E.velV)], depthStencilAttachment: keepZ(E.depthV) }, rpipe);
    cut?.warm(me.J, E, bind, keepZ);
  };
  me.run = (e, O) => {
    if (!over) me.end();
    if (dead || skip('falls') || skip('falls-site') || (H.up && skip('falls-low'))) return;
    try {
      const m = O.fr.viewProj,
        wr = skip('falls-site-wet') ? null : rect(wbx, m, O.width, O.height);
      const vis = skip('falls-site-rock')
        ? []
        : draws.filter((d) => rect(d.box, m, O.width, O.height) && !skip('falls-site-' + d.name));
      if (!wr && !vis.length) return;
      sync(O.fr.t || 0);
      if (cut && vis.includes(cut.draw) && !skip('falls-site-carve')) {
        const r = rect(cut.box, m, O.width, O.height);
        if (r) cut.run(me.J, e, O, r);
      }
      if (wr) {
        const T = fitWet(O.width, O.height, O.depthView);
        e.copyTextureToTexture(
          { texture: O.src, origin: [wr[0], wr[1]] },
          { texture: T.a[0].t, origin: [wr[0], wr[1]] },
          [wr[2], wr[3]],
        );
        const d = { colorAttachments: [keep(O.srcView)] },
          ts = H.timing('site-wet');
        if (ts) d.timestampWrites = ts;
        const p = e.beginRenderPass(d);
        p.setScissorRect(...wr);
        p.setPipeline(wpipe);
        p.setBindGroup(0, O.frameBG);
        p.setBindGroup(1, wbg);
        p.draw(3);
        p.end();
      }
      if (vis.length) {
        const d = {
            colorAttachments: [keep(O.srcView), keep(O.velocityView)],
            depthStencilAttachment: keepZ(O.depthView),
          },
          ts = H.timing('site-rock');
        if (ts) d.timestampWrites = ts;
        const p = e.beginRenderPass(d);
        p.setPipeline(rpipe);
        p.setBindGroup(0, O.frameBG);
        p.setBindGroup(1, rbg);
        for (const q of vis) {
          p.setVertexBuffer(0, q.vb);
          p.setIndexBuffer(q.ib, 'uint32');
          p.drawIndexed(q.n);
        }
        p.end();
      }
    } catch (err) {
      dead = true;
      console.warn('falls site failed:', err?.stack || err);
      (H.errors ||= []).push(String(err));
    }
  };
  const leave = join(eng, eng.device || dev, me);
  const dispose = () => {
    dead = true;
    S.unhook();
    S.place = null;
    leave();
  };
  const sig = () => {
    let h = 2166136261;
    const s = JSON.stringify([draws.map((d) => [d.name, d.n, d.sum]), S.taken.map((t) => [t.s, t.e]), banks.hidden]);
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return (h >>> 0).toString(16);
  };
  H.shared.site = {
    head,
    draws,
    swapped: () => [S.taken.length, S.placed],
    hidden: banks.hidden,
    stones: S.taken,
    wetAt: R.wetAt,
    U,
    sig,
    dispose,
  };
  H.own({ destroy: dispose });
  return null;
}
function catchStones(H, D) {
  let held = null;
  const teeth = () => (H.up || H).teeth?.V?.byteLength || -1;
  return watch(
    D.rank,
    'stones',
    (b) => (b.usage & 32 && b.size % 64 === 0 && b.size !== teeth()) || (b.usage & 16 && held && b.size % 12 === 0),
    (b, range) => {
      if (b.usage & 32) {
        const V = new Float32Array(range);
        if (!looksLikeRocks(V)) return;
        const h = (held = V.slice());
        queueMicrotask(() => {
          if (held === h) held = null;
        });
        return;
      }
      const V = held,
        I = new Uint32Array(range),
        nv = V.length / 16;
      held = null;
      for (let i = 0; i < I.length; i += 97) if (I[i] >= nv) return;
      const drop = new Uint8Array(nv),
        take = [];
      for (const s of stones(V))
        if (D.inPool(s)) {
          drop.fill(1, s.s, s.e);
          take.push(s);
        }
      if (!take.length) return;
      for (let i = 0; i < I.length; i += 3) if (drop[I[i]]) I[i + 1] = I[i + 2] = I[i];
      D.taken.push(...take);
      D.unhook();
      D.place?.(take);
    },
  );
}
async function makeCut(H, S, { bgl, rbg, rm, vbl, wbox }) {
  const { ctx, dev } = H,
    C = S.head.cut,
    size = C.n.map((n) => n * C.dx);
  const mt = H.own(dev.createTexture({ size: C.n, dimension: '3d', format: 'r8unorm', usage: 6 }));
  dev.queue.writeTexture(
    { texture: mt },
    S.blob('cutmask', Uint8Array),
    { bytesPerRow: C.n[0], rowsPerImage: C.n[1] },
    C.n,
  );
  const ub = H.buf(new Float32Array([...C.o, C.dx, ...size, 0]), 64);
  const cbgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, buffer: {} },
      { binding: 1, visibility: 2, texture: { viewDimension: '3d' } },
      { binding: 2, visibility: 2, texture: { sampleType: 'depth' } },
      { binding: 3, visibility: 2, texture: { sampleType: 'depth' } },
    ],
  });
  const wbgl = dev.createBindGroupLayout({
    entries: [{ binding: 0, visibility: 2, texture: { sampleType: 'unfilterable-float' } }],
  });
  const [cm, wm] = await Promise.all([
    ctx.shader(ctx.commonWGSL + CUT, 'falls-site-cut'),
    ctx.shader(CUTW, 'falls-site-cutw'),
  ]);
  const L = (...g) => dev.createPipelineLayout({ bindGroupLayouts: g });
  const [dp, mp, wp] = await Promise.all([
    dev.createRenderPipelineAsync({
      label: 'falls-site-cutd',
      layout: L(ctx.frameBGL, bgl),
      vertex: { module: rm, entryPoint: 'vs', buffers: vbl },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthCompare: 'greater-equal', depthWriteEnabled: true },
    }),
    dev.createRenderPipelineAsync({
      label: 'falls-site-cut',
      layout: L(ctx.frameBGL, bgl, cbgl),
      vertex: { module: cm, entryPoint: 'vs' },
      fragment: { module: cm, entryPoint: 'fs', targets: [{ format: 'r32float' }] },
    }),
    dev.createRenderPipelineAsync({
      label: 'falls-site-cutw',
      layout: L(wbgl),
      vertex: { module: wm, entryPoint: 'vs' },
      fragment: { module: wm, entryPoint: 'fs', targets: [] },
      depthStencil: { format: 'depth32float', depthCompare: 'always', depthWriteEnabled: true },
    }),
  ]);
  const mv = mt.createView();
  let T = null,
    key = null,
    cg = null,
    wg = null;
  const api = {
    box: wbox(
      C.o,
      C.o.map((v, i) => v + size[i]),
    ),
    fit(J, w, h, z) {
      const t = J.get(1, w, h, 1);
      if (t !== T) {
        T = t;
        key = null;
        wg = dev.createBindGroup({ layout: wbgl, entries: [{ binding: 0, resource: T.a[1].v }] });
      }
      if (key !== z) {
        key = z;
        cg = dev.createBindGroup({
          layout: cbgl,
          entries: [{ buffer: ub }, mv, z, T.a[0].v].map((resource, binding) => ({ binding, resource })),
        });
      }
    },
    warm(J, E, bind, keepZ) {
      bind({ colorAttachments: [], depthStencilAttachment: keepZ(T.a[0].v) }, dp);
      bind({ colorAttachments: [{ view: T.a[1].v, loadOp: 'clear', storeOp: 'store' }] }, mp);
      bind({ colorAttachments: [], depthStencilAttachment: keepZ(E.depthV) }, wp);
    },
    run(J, e, O, r) {
      api.fit(J, O.width, O.height, O.depthView);
      const q = api.draw;
      let p = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: T.a[0].v, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      p.setScissorRect(...r);
      p.setPipeline(dp);
      p.setBindGroup(0, O.frameBG);
      p.setBindGroup(1, rbg);
      p.setVertexBuffer(0, q.vb);
      p.setIndexBuffer(q.ib, 'uint32');
      p.drawIndexed(q.n);
      p.end();
      p = e.beginRenderPass({
        colorAttachments: [{ view: T.a[1].v, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      });
      p.setScissorRect(...r);
      p.setPipeline(mp);
      p.setBindGroup(0, O.frameBG);
      p.setBindGroup(1, rbg);
      p.setBindGroup(2, cg);
      p.draw(3);
      p.end();
      p = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: O.depthView, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      p.setScissorRect(...r);
      p.setPipeline(wp);
      p.setBindGroup(0, wg);
      p.draw(3);
      p.end();
    },
  };
  return api;
}
