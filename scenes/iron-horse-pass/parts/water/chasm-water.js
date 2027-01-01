import { fallsHost } from './falls/host.js';
//
import { CHASM } from '../../world/geo/chasm.js';
import { eastW } from '../../world/geo/forge-seam.js';
import { clamp, ss, mix, toHalf } from './util.js';
import { fogHook } from './shader.js';
import { fitFalls, buildFalls, ribbon, FSTRIDE, PSTRIDE } from './chasm-water-fall.js';
import { buildTeeth } from './chasm-water-rock.js';
import { layRiver } from './chasm-water-river.js';
import { chasmShade } from './chasm-water-shade.js';
import { buildSide, ravineCourse } from './chasm-water-side.js';
import { tieMist } from '../terrain/scarp4/mix-drop-fall.js';
import { mistPlan, mistCount, mistAt, MSTRIDE } from './chasm-water-mist.js';
import { lattice, skyBox } from './chasm-water-light.js';
import { SKYTAB } from './chasm-water-sky.js';
import { fallCode, sprayCode, mistCode, compCode } from './chasm-water-wgsl.js';

const ASSET = 'water-chasm-fx.bin';
//
const KNOBS = [
  ['cwLight', 0, 1],
  ['cwSun', 1, 1],
  ['cwBounce', 2, 1],
  ['cwDisp', 3, 1],
  ['cwGlass', 4, 1],
  ['cwVeil', 5, 1],
  ['cwSpray', 6, 1],
  ['cwMist', 8, 1],
  ['cwRise', 9, 1],
  ['cwDrift', 10, 1],
  ['cwMistLight', 11, 1],
  ['cwContrast', 15, 1],
];
const MSCALE = 2;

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
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) === 0x58465743) {
    const hl = dv.getUint32(4, true),
      H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))),
      base = 8 + hl;
    const sl = (r) => (r ? new Uint8Array(buf, base + r[0], r[1]) : null);
    const decT = (m) => __decTiled(sl(m.b), m.live, m.ca, m.tcols, m.gtw, m.gth, m.tw, m.th);
    const decO = (m) => __decImg(sl(m.b), m.tw, m.th);
    const untile = (px, w, h, L, cols, tw) => {
      const dst = new Uint8Array(w * h * L * 4);
      for (let l = 0; l < L; l++) {
        const tx = (l % cols) * w,
          ty = ((l / cols) | 0) * h,
          b0 = l * w * h * 4;
        for (let y = 0; y < h; y++)
          dst.set(px.subarray(((ty + y) * tw + tx) * 4, ((ty + y) * tw + tx + w) * 4), b0 + y * w * 4);
      }
      return dst;
    };
    const [pTex, pHi, pSh, pMi, pVo, tBuf] = await Promise.all([
      decT(H.tex),
      decT(H.hi),
      decT(H.sheet),
      decO(H.mist),
      decO(H.vol),
      new Response(new Blob([sl(H.tracks.b)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    ]);
    const { nx, ny, nz, nk, tw, cols } = H.mist,
      slices = nz * nk,
      mData = new Uint8Array(nx * ny * slices);
    for (let s = 0; s < slices; s++) {
      const ti = (s / 3) | 0,
        ch = s % 3,
        tx = (ti % cols) * nx,
        ty = ((ti / cols) | 0) * ny,
        baseS = s * nx * ny;
      for (let y = 0; y < ny; y++) {
        const sRow = baseS + y * nx,
          dRow = (ty + y) * tw + tx;
        for (let x = 0; x < nx; x++) mData[sRow + x] = pMi[(dRow + x) * 4 + ch];
      }
    }
    const vn = H.vol.n,
      vData = new Uint8Array(vn * vn * vn * 2);
    for (let z = 0; z < vn; z++) {
      const tx = (z % 8) * vn,
        ty = ((z / 8) | 0) * vn;
      for (let y = 0; y < vn; y++)
        for (let x = 0; x < vn; x++) {
          const di = ((z * vn + y) * vn + x) * 2,
            o = ((ty + y) * H.vol.tw + (tx + x)) * 4;
          vData[di] = pVo[o];
          vData[di + 1] = pVo[o + 1];
        }
    }
    return {
      tex: { ...H.tex, data: untile(pTex, H.tex.n, H.tex.n, H.tex.layers, H.tex.cols, H.tex.tw) },
      hi: { ...H.hi, data: untile(pHi, H.hi.n, H.hi.n, H.hi.layers, H.hi.cols, H.hi.tw) },
      sheet: { ...H.sheet, data: untile(pSh, H.sheet.nx, H.sheet.ny, H.sheet.nk, H.sheet.cols, H.sheet.tw) },
      mist: { ...H.mist, len: mData.length, data: mData },
      vol: { ...H.vol, len: vData.length, data: vData },
      tracks: { len: tBuf.byteLength, data: new Uint8Array(tBuf) },
    };
  }
  buf = __fsv(buf);
  const hl = new DataView(buf).getUint32(0, true),
    H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))),
    o = {};
  for (const k in H) o[k] = { ...H[k], data: new Uint8Array(buf, 4 + hl + H[k].off, H[k].len) };
  return o;
}
function mips(src, n) {
  const out = [src];
  while (n > 1) {
    const h = n >> 1,
      d = new Uint8Array(h * h * 4),
      s = out[out.length - 1];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < h; x++)
        for (let c = 0; c < 4; c++) {
          const o = (2 * y * n + 2 * x) * 4 + c;
          d[(y * h + x) * 4 + c] = (s[o] + s[o + 4] + s[o + 4 * n] + s[o + 4 * n + 4] + 2) >> 2;
        }
    out.push(d);
    n = h;
  }
  return out;
}
function up2(s, n) {
  const m = n * 2,
    d = new Uint8Array(m * m * 4),
    M = n - 1;
  for (let y = 0; y < m; y++)
    for (let x = 0; x < m; x++) {
      const i = x >> 1,
        j = y >> 1,
        i1 = (i + (x & 1 ? 1 : -1)) & M,
        j1 = (j + (y & 1 ? 1 : -1)) & M;
      const a = (j * n + i) * 4,
        b = (j * n + i1) * 4,
        c = (j1 * n + i) * 4,
        e = (j1 * n + i1) * 4,
        o = (y * m + x) * 4;
      for (let k = 0; k < 4; k++) d[o + k] = (9 * s[a + k] + 3 * s[b + k] + 3 * s[c + k] + s[e + k] + 8) >> 4;
    }
  return d;
}
const attrs = (n, inst) => [
  {
    arrayStride: 16 * n,
    stepMode: inst ? 'instance' : 'vertex',
    attributes: Array.from({ length: n }, (_, i) => ({ shaderLocation: i, offset: 16 * i, format: 'float32x4' })),
  },
];

function compile(ctx, dev) {
  const V = 3;
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V, buffer: {} },
      { binding: 1, visibility: V, texture: { viewDimension: '2d-array' } },
      { binding: 2, visibility: V, texture: { viewDimension: '3d' } },
      { binding: 3, visibility: V, texture: { viewDimension: '2d-array' } },
      { binding: 4, visibility: V, sampler: {} },
      { binding: 5, visibility: V, texture: {} },
      { binding: 6, visibility: V, texture: { viewDimension: '2d-array' } },
      { binding: 7, visibility: V, texture: { viewDimension: '3d' } },
      { binding: 8, visibility: V, buffer: { type: 'read-only-storage' } },
    ],
  });
  const sbgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V, texture: {} },
      { binding: 1, visibility: V, texture: { sampleType: 'depth' } },
    ],
  });
  const layout = dev.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, bgl, sbgl] });
  const over = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  };
  const pre = ctx.commonWGSL + fogHook(ctx.commonWGSL),
    c = 'rgba16float',
    d = 'depth32float';
  const mk = async (label, code, buffers, targets, depthStencil) => {
    const module = await (ctx.shader
      ? ctx.shader(pre + code, label)
      : dev.createShaderModule({ code: pre + code, label }));
    return dev.createRenderPipelineAsync({
      label,
      layout,
      vertex: { module, entryPoint: 'vs', buffers },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      fragment: { module, entryPoint: 'fs', targets },
      ...(depthStencil ? { depthStencil } : {}),
    });
  };
  const blend = [{ format: c, blend: over }],
    test = { format: d, depthCompare: 'greater-equal', depthWriteEnabled: false };
  return Promise.all([
    mk('chasm-fall', fallCode(false), attrs(FSTRIDE / 4), [{ format: c }, { format: 'rg16float' }], {
      format: d,
      depthCompare: 'greater-equal',
      depthWriteEnabled: true,
    }),
    mk('chasm-fallsoft', fallCode(true), attrs(FSTRIDE / 4), blend, test),
    mk('chasm-spray', sprayCode, attrs(PSTRIDE / 4, true), blend, test),
    mk('chasm-mist', mistCode, attrs(MSTRIDE / 4, true), blend),
    mk('chasm-mistcomp', compCode, [], blend),
  ]).then(([solid, soft, spray, mist, comp]) => ({ bgl, sbgl, solid, soft, spray, mist, comp }));
}

//
function nearestRow(fr, NZ) {
  const S = 32,
    n = Math.ceil(NZ / S),
    bx = new Float64Array(4 * n);
  for (let q = 0; q < n; q++) {
    let x0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      z1 = -Infinity;
    for (let j = q * S; j < Math.min(NZ, q * S + S); j += 2) {
      const x = fr[4 * j],
        z = fr[4 * j + 1];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    bx[4 * q] = x0;
    bx[4 * q + 1] = z0;
    bx[4 * q + 2] = x1;
    bx[4 * q + 3] = z1;
  }
  let last = 0;
  return (x, z) => {
    let bj = 0,
      b = 1e18;
    for (let r = -1; r < n; r++) {
      const q = r < 0 ? last : r;
      if (r === last) continue;
      const o = 4 * q,
        ex = x < bx[o] ? bx[o] - x : x > bx[o + 2] ? x - bx[o + 2] : 0,
        ez = z < bx[o + 1] ? bx[o + 1] - z : z > bx[o + 3] ? z - bx[o + 3] : 0;
      if (ex * ex + ez * ez > b * 1.000001 + 1e-9) continue;
      for (let j = q * S, e = Math.min(NZ, j + S); j < e; j += 2) {
        const d = (fr[4 * j] - x) ** 2 + (fr[4 * j + 1] - z) ** 2;
        if (d < b || (d === b && j < bj && d < 1e18)) {
          b = d;
          bj = j;
        }
      }
    }
    last = (bj / S) | 0;
    return bj;
  };
}

//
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

//
export function chasmWater(ctx, lists) {
  const T = ctx.terrain,
    dev = ctx.device,
    P_ = (k, d) => (ctx.param ? +ctx.param(k, d) : d);
  if (
    !CHASM.on ||
    !T?.falls?.length ||
    !ctx.frameBGL ||
    !ctx.commonWGSL ||
    !ctx.features?.preTransparent ||
    !P_('waterPost', 1) ||
    !P_('chasmWater', 1)
  )
    return null;
  const dataP = ctx
    .loadAsset(ASSET, true)
    .then((b) => b && unpack(b))
    .catch((e) => {
      console.warn('chasm water: no data', e);
      return null;
    });
  //
  const courseOf = async () => {
    const own = await ravineCourse(T).catch(() => null);
    if (own?.live || !T.ledge?.form?.chasm) return own;
    return import('../../world/geo/chasm-land.js').then((m) => ravineCourse({ ravine: m.RAVINE })).catch(() => own);
  };
  const fh = fallsHost(ctx);
  let pipeP = null;
  const pipeGo = () =>
    (pipeP ||= compile(ctx, dev).catch((e) => {
      console.warn('chasm water: pipelines failed', e);
      return null;
    }));
  if (!fh.bare) pipeGo();
  const surf = lists.find((l) => l.label === 'water-surface');
  if (surf) {
    const mk = surf.mk;
    surf.mk = (p) => fh.shade(chasmShade(mk(p)));
  }
  const z0 = CHASM.level[0][0],
    z1 = CHASM.level[CHASM.level.length - 1][0];
  const scope = (x, z) => eastW(x - 20, z) * ss(z0 + 10, z0 + 70, z) * (1 - ss(z1 - 60, z1, z));
  const api = { falls: [], stats: {}, chunks: [] };
  //
  api.owns = (C) =>
    (C.falls || []).every((f) => {
      const j = (f.a + f.b) >> 1;
      return (
        !f.ramp && f.D >= 4 && T.falls.some((d) => Math.hypot(d.lip[0] - C.fr[4 * j], d.lip[2] - C.fr[4 * j + 1]) < 30)
      );
    });
  api.build = async (C, B, det) => {
    const t0 = performance.now();
    try {
      const D = await dataP;
      const t1 = performance.now();
      if (D) {
        const falls = fitFalls(C, B, T.falls)
          .filter((f) => scope(C.fr[4 * f.f.a], C.fr[4 * f.f.a + 1]) > 0.5)
          .slice(0, 4);
        if (falls.length) {
          const G = buildFalls(C, B, falls);
          fh.strip(C, B, falls, G);
          const rocks = (C.cascade?.rocks || C.cascade?.blocks || []).map((r) => ({
            a: r.a,
            s: r.s + C.mid,
            r: r.r,
            top: r.top ?? 0.5,
          }));
          const Rb = ribbon(C),
            near = nearestRow(C.fr, C.NZ);
          const waterAt = (x, z) => {
            const j = near(x, z),
              k = j * C.NX + Rb.ci((x - C.fr[4 * j]) * C.fr[4 * j + 3] - (z - C.fr[4 * j + 1]) * C.fr[4 * j + 2]);
            return B.extra[4 * k] > 0.1 ? B.surface[k] : null;
          };
          let side = null;
          try {
            const course = await courseOf();
            if (course && P_('cwSide', 1)) side = buildSide(T, course, waterAt, (x, z) => near(x, z) / C.NZ);
          } catch (e) {
            console.warn('chasm water: side cascade failed', e);
          }
          if (side && scope(side.mouth[0], side.mouth[2]) > 0.5) {
            const cat = (A, Bq, o = 0, Ty = Float32Array) => {
              const r = new Ty(A.length + Bq.length);
              r.set(A);
              for (let i = 0; i < Bq.length; i++) r[A.length + i] = Bq[i] + o;
              return r;
            };
            G.I = cat(G.I, side.I, G.V.length / FSTRIDE, Uint32Array);
            G.V = cat(G.V, side.V);
            G.P = cat(G.P, side.P);
            const j = near(side.mouth[0], side.mouth[2]);
            side.s = Rb.Z(j);
            side.a =
              (side.mouth[0] - C.fr[4 * j]) * C.fr[4 * j + 3] - (side.mouth[2] - C.fr[4 * j + 1]) * C.fr[4 * j + 2];
            api.side = side;
          }
          layRiver(
            C,
            B,
            falls.map((f) => ({ ...f, strands: f.groups })),
            scope,
            rocks,
            api.side,
          );
          //
          const keep = [],
            FV = B.FV;
          for (let q = 0; q < B.FI.length; q += 3) {
            const j = FV[B.FI[q] * 20 + 15] * C.NZ;
            if (!falls.some((f) => j > f.f.a - 60 && j < f.f.b + 60)) keep.push(B.FI[q], B.FI[q + 1], B.FI[q + 2]);
          }
          api.stock = B.FI;
          B.FI = new Uint32Array(keep);
          Object.assign(api, { falls, G, D, C, B });
          //
          for (const F of falls) {
            const r = F.span / 2 + 10;
            api.chunks.push({
              b: [F.foot[0] - r, F.yBot, F.foot[2] - r, F.foot[0] + r, F.yTop + 10, F.foot[2] + r + 20],
              v0: Math.max(0, F.f.a / C.NZ - 0.03),
              v1: Math.min(1, F.landS / (C.NZ * C.dx) + 0.06),
            });
          }
          api.teeth = buildTeeth(G.teeth, api.side?.stones || []);
          fh.H.teeth = api.teeth;
          api.teeth = (await fh.build()) || api.teeth;
          const cut = (S, l) => S.data.subarray(l * S.n * S.n * 4, (l + 1) * S.n * S.n * 4);
          api.n = D.hi.n;
          const low = Array.from({ length: D.tex.layers }, (_, l) => mips(cut(D.tex, l), D.tex.n));
          //
          const full = Array.from({ length: D.hi.layers }, (_, l) => mips(cut(D.hi, l), D.hi.n));
          api.mips = [full[0], full[1], [up2(low[0][0], D.tex.n), ...low[0]], full[2]];
          const raft = low[low.length - 1];
          if (det && det.length === 12 && det[0].length === raft.length)
            det[12] = raft.map((m) => {
              const f = new Float32Array(m.length);
              for (let i = 0; i < m.length; i++) f[i] = m[i] / 255;
              return toHalf(f);
            });
          api.stats = {
            wait: Math.round(t1 - t0),
            ms: Math.round(performance.now() - t1),
            falls: falls.map((f) => [f.name, +f.H.toFixed(1), +f.span.toFixed(1)]),
            tris: (G.I.length + G.SI.length) / 3,
            spray: G.P.length / PSTRIDE,
            teeth: api.teeth.I.length / 3,
            side: api.side?.len || 0,
          };
        }
      }
    } catch (e) {
      console.warn('chasm water: build failed', e);
      api.falls = [];
    }
    while (B.layers.length < 8) B.layers.push(new Uint16Array(C.NX * C.NZ * 4));
    if (api.falls.length) {
      if (!api.side && fh.bare?.(api.G, api.falls)) {
        pipeP = Promise.resolve({ bare: true });
        api.mips = api.D = null;
      } else pipeGo();
    }
    if (ctx.dev !== false) console.log('chasm water', JSON.stringify(api.stats));
  };
  //
  api.rocks = (fn, ctx, opts) => {
    if (!api.falls.length || !api.teeth.I.length) return fn(ctx, opts);
    const M = api.teeth,
      buf = (d, u) => opts.own(ctx.buffer(d, u)),
      vb = buf(M.V, 32),
      ib = buf(M.I, 16);
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = 0; i < M.V.length; i += 16)
      for (let c = 0; c < 3; c++) {
        b[c] = Math.min(b[c], M.V[i + c]);
        b[c + 3] = Math.max(b[c + 3], M.V[i + c]);
      }
    const vis = (pl) =>
      !pl ||
      pl.every((p) => p[0] * b[p[0] > 0 ? 3 : 0] + p[1] * b[p[1] > 0 ? 4 : 1] + p[2] * b[p[2] > 0 ? 5 : 2] + p[3] >= 0);
    const wrap = Object.create(ctx);
    Object.defineProperty(wrap, 'addDrawable', {
      value: (desc) => {
        const d0 = desc.draw;
        return ctx.addDrawable({
          ...desc,
          draw(p, view) {
            d0.call(this, p, view);
            if (vis(view.planes)) {
              p.setVertexBuffer(0, vb);
              p.setIndexBuffer(ib, 'uint32');
              p.drawIndexed(M.I.length);
            }
          },
        });
      },
    });
    const r = fn(wrap, opts);
    if (r) ctx.riverRocks = r;
    return r;
  };
  //
  api.attach = async (post, litTex, own, stock) => {
    if (!api.falls.length) return post;
    const pipes = await pipeGo();
    if (!post || !pipes || !post.lpipe) {
      if (stock && api.stock.length)
        await stock(own(ctx.buffer(api.B.FV, 32)), own(ctx.buffer(api.stock, 16)), api.stock.length);
      return post;
    }
    if (pipes.bare) {
      const frun = await fh.attach(post).catch((e) => {
        console.warn('falls host failed:', e?.stack || e);
        fh.H.errors = [String(e)];
        return null;
      });
      return {
        ...post,
        run: frun
          ? (enc, tg) => {
              post.run(enc, tg);
              frun(enc, tg);
            }
          : post.run,
        dispose() {
          fh.dispose();
          post.dispose();
        },
      };
    }
    const { G, D, falls, C, n } = api;
    const tex = own(
      dev.createTexture({
        size: [n, n, api.mips.length],
        format: 'rgba8unorm',
        mipLevelCount: api.mips[0].length,
        usage: 6,
      }),
    );
    api.mips.forEach((ms, l) =>
      ms.forEach((m, k) =>
        dev.queue.writeTexture({ texture: tex, mipLevel: k, origin: [0, 0, l] }, m, { bytesPerRow: (n >> k) * 4 }, [
          n >> k,
          n >> k,
        ]),
      ),
    );
    const vn = D.vol.n,
      vol = own(dev.createTexture({ size: [vn, vn, vn], dimension: '3d', format: 'rg8unorm', usage: 6 }));
    dev.queue.writeTexture({ texture: vol }, D.vol.data, { bytesPerRow: vn * 2, rowsPerImage: vn }, [vn, vn, vn]);
    const SH = D.sheet,
      sheet = own(dev.createTexture({ size: [SH.nx, SH.ny, SH.nk], format: 'rgba8unorm', usage: 6 }));
    dev.queue.writeTexture({ texture: sheet }, SH.data, { bytesPerRow: SH.nx * 4, rowsPerImage: SH.ny }, [
      SH.nx,
      SH.ny,
      SH.nk,
    ]);
    const MS = D.mist,
      mistV = own(
        dev.createTexture({ size: [MS.nx, MS.ny, MS.nz * MS.nk], dimension: '3d', format: 'r8unorm', usage: 6 }),
      );
    dev.queue.writeTexture({ texture: mistV }, MS.data, { bytesPerRow: MS.nx, rowsPerImage: MS.ny }, [
      MS.nx,
      MS.ny,
      MS.nz * MS.nk,
    ]);
    const ani = dev.createSampler({
      minFilter: 'linear',
      magFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      maxAnisotropy: 4,
    });
    const U = new Float32Array(16 + 96);
    for (const [k, i, d] of KNOBS) U[i] = P_(k, d);
    U[12] = falls.length;
    const Rb = ribbon(C);
    const plans = [],
      sd = Array.from(ctx.layout?.SUN_DIR || SKYTAB.sun);
    falls.forEach((F, i) => {
      const big = F.big,
        hw = F.span / 2,
        next = falls[i + 1];
      const far = Math.min(mix(60, 125, big), next ? next.landS - F.landS + 6 : 1e9);
      const [ex, ez] = Rb.world((F.a0 + F.a1) / 2, F.landS + far * 0.7);
      let fx = ex - F.foot[0],
        fz = ez - F.foot[2];
      const l = Math.hypot(fx, fz) || 1;
      fx /= l;
      fz /= l;
      const main = F.strands.reduce((a, b) => (b.g * b.w > a.g * a.w ? b : a)),
        mid = (F.a0 + F.a1) / 2,
        B = skyBox(F);
      U.set(
        [
          ...F.foot,
          F.H,
          fx,
          fz,
          hw,
          big,
          B.x0,
          B.x1,
          B.y0,
          B.y1,
          B.z0,
          B.z1,
          mix(0.7, 1, big),
          i * 0.37 + 0.2,
          0,
          1,
          0,
          0.6,
          0,
          1,
          0,
          0.1,
        ],
        16 + 24 * i,
      );
      //
      const wd = ctx.layout?.WIND || [0.6, 0, 1.4],
        wind = [wd[0] * fz - wd[2] * fx, wd[0] * fx + wd[2] * fz];
      const dk = ctx.layout?.trackAt?.(CHASM.riverS, 0, 0),
        deck = dk ? (dk[0] - F.foot[0]) * fx + (dk[2] - F.foot[2]) * fz : 28;
      const room = (side, z) => {
        let x = 4;
        for (; x < 80; x += 2) {
          const X = F.foot[0] + fz * side * x + fx * z,
            Z = F.foot[2] - fx * side * x + fz * z;
          if (T.heightAt(X, Z) > F.foot[1] + 14) break;
        }
        return x;
      };
      plans.push({ F, P: fh.owns(F) ? [] : mistPlan(F, far, main.c - mid, wind, deck, room, fx, fz), fx, fz });
    });
    tieMist(plans);
    for (const q of plans) if (fh.owns(q.F)) q.P.length = 0;
    //
    const LT = lattice(plans, api.side, T, sd, SKYTAB);
    const tr0 = new Float32Array(D.tracks.data.slice().buffer),
      both = new Float32Array(tr0.length + LT.sky.length);
    both.set(tr0);
    both.set(LT.sky, tr0.length);
    const trk = own(ctx.buffer(both, 128));
    const probe = own(dev.createTexture({ size: [8, LT.rows, 3], format: 'rgba16float', usage: 20 }));
    const pbg = dev.createBindGroup({
      layout: post.lbg0,
      entries: [{ binding: 0, resource: { buffer: own(ctx.buffer(LT.pos, 128)) } }],
    });
    const patt = [0, 1, 2].map((i) => ({
      view: probe.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
      loadOp: 'clear',
      storeOp: 'store',
      clearValue: [0, 0, 0, 0],
    }));
    const fill = (enc, fb) => {
      const p = enc.beginRenderPass({ colorAttachments: patt });
      p.setPipeline(post.lpipe);
      p.setBindGroup(0, fb);
      p.setBindGroup(1, pbg);
      p.draw(3);
      p.end();
    };
    const all = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = 0; i < G.V.length; i += FSTRIDE)
      for (let c = 0; c < 3; c++) {
        all[c] = Math.min(all[c], G.V[i + c] - 25);
        all[c + 3] = Math.max(all[c + 3], G.V[i + c] + 25);
      }
    const ubo = own(dev.createBuffer({ size: U.byteLength, usage: 72 }));
    const buf = (d, u) => own(ctx.buffer(d, u));
    const vb = buf(G.V, 32),
      ib = buf(G.I, 16),
      svb = buf(G.SV, 32),
      sib = buf(G.SI, 16),
      pb = buf(G.P.length ? G.P : new Float32Array(PSTRIDE), 32);
    const NM = mistCount(plans),
      MU = new Float32Array(NM * MSTRIDE),
      mtmp = [],
      mbox = [0, 0, 0, 0, 0, 0],
      mb = own(dev.createBuffer({ size: MU.byteLength || MSTRIDE * 4, usage: 40 }));
    const blank = own(dev.createTexture({ size: [1, 1], format: 'rgba16float', usage: 4 }));
    const views = [
      { buffer: ubo },
      tex.createView({ dimension: '2d-array' }),
      vol.createView(),
      probe.createView({ dimension: '2d-array' }),
      ani,
    ];
    const group = (low) =>
      dev.createBindGroup({
        layout: pipes.bgl,
        entries: [...views, low, sheet.createView({ dimension: '2d-array' }), mistV.createView(), { buffer: trk }].map(
          (resource, binding) => ({ binding, resource }),
        ),
      });
    const bg = group(blank.createView());
    let R = null;
    const free = () => {
      R?.low.destroy();
      R = null;
    };
    const target = (tg) => {
      free();
      const w = Math.ceil(tg.width / MSCALE),
        h = Math.ceil(tg.height / MSCALE),
        low = dev.createTexture({ size: [w, h], format: 'rgba16float', usage: 20 }),
        lv = low.createView();
      U[13] = w;
      U[14] = h;
      dev.queue.writeBuffer(ubo, 0, U);
      return (R = {
        key: tg.depthView,
        W: tg.width,
        w,
        h,
        low,
        lv,
        bg: group(lv),
        scene: dev.createBindGroup({
          layout: pipes.sbgl,
          entries: [
            { binding: 0, resource: tg.colorCopyView },
            { binding: 1, resource: tg.depthView },
          ],
        }),
      });
    };
    const ts = (name) => {
      try {
        return ctx.timing?.(name) || undefined;
      } catch {
        return undefined;
      }
    };
    const begin = (enc, d, name) => {
      const t = ts(name);
      if (t) d.timestampWrites = t;
      return enc.beginRenderPass(d);
    };
    const skip = (l) => ctx.engine?.skip?.has(l);
    const frun = await fh.attach(post).catch((e) => {
      console.warn('falls host failed:', e?.stack || e);
      fh.H.errors = [String(e)];
      return null;
    });
    const run = (enc, tg) => {
      post.run(enc, tg);
      const fr = tg.fr;
      if (!fr || !tg.depthView || !tg.colorCopyView || !tg.velocityView || !tg.frameBG) return;
      if (!R || R.key !== tg.depthView || R.W !== tg.width) target(tg);
      if (ctx.features?.liveParams) {
        let ch = false;
        for (const [k, i, d] of KNOBS) {
          const v = Math.fround(P_(k, d));
          if (Number.isFinite(v) && v !== U[i]) {
            U[i] = v;
            ch = true;
          }
        }
        if (ch) dev.queue.writeBuffer(ubo, 0, U, 0, 16);
      }
      const m = tg.viewProj || fr.viewProj,
        W = tg.width,
        H = tg.height,
        col = { view: tg.colorView, loadOp: 'load', storeOp: 'store' };
      const A = rect(all, m, W, H);
      let nm = 0,
        S = null;
      if (U[8] > 0 && !skip('chasm-mist')) {
        nm = mistAt(plans, fr.t ?? 0, fr.camPos, MU, [1, U[9], U[10]], mtmp, mbox);
        if (nm) S = rect(mbox, m, W, H);
      }
      if (!A && !S) return;
      tg.need?.();
      fill(enc, tg.frameBG);
      if (A) {
        if (!skip('chasm-fall')) {
          const p = begin(
            enc,
            {
              colorAttachments: [col, { view: tg.velocityView, loadOp: 'load', storeOp: 'store' }],
              depthStencilAttachment: { view: tg.depthView, depthLoadOp: 'load', depthStoreOp: 'store' },
            },
            'chasm-fall',
          );
          p.setBindGroup(0, tg.frameBG);
          p.setBindGroup(1, bg);
          p.setBindGroup(
            2,
            (R.scene0 ||= dev.createBindGroup({
              layout: pipes.sbgl,
              entries: [
                { binding: 0, resource: tg.colorCopyView },
                { binding: 1, resource: tg.depthCopyView },
              ],
            })),
          );
          p.setPipeline(pipes.solid);
          p.setVertexBuffer(0, vb);
          p.setIndexBuffer(ib, 'uint32');
          p.drawIndexed(G.I.length);
          p.end();
        }
        const p = begin(
          enc,
          { colorAttachments: [col], depthStencilAttachment: { view: tg.depthView, depthReadOnly: true } },
          'chasm-spray',
        );
        p.setBindGroup(0, tg.frameBG);
        p.setBindGroup(1, bg);
        p.setBindGroup(2, R.scene);
        if (!skip('chasm-fall')) {
          p.setPipeline(pipes.soft);
          p.setVertexBuffer(0, vb);
          p.setIndexBuffer(ib, 'uint32');
          p.drawIndexed(G.I.length);
          p.setVertexBuffer(0, svb);
          p.setIndexBuffer(sib, 'uint32');
          p.drawIndexed(G.SI.length);
        }
        if (!skip('chasm-spray')) {
          p.setPipeline(pipes.spray);
          p.setVertexBuffer(0, pb);
          p.draw(6, G.P.length / PSTRIDE);
        }
        p.end();
      }
      if (S) {
        dev.queue.writeBuffer(mb, 0, MU, 0, nm * MSTRIDE);
        const p = begin(
          enc,
          { colorAttachments: [{ view: R.lv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] },
          'chasm-mist',
        );
        p.setPipeline(pipes.mist);
        p.setBindGroup(0, tg.frameBG);
        p.setBindGroup(1, bg);
        p.setBindGroup(2, R.scene);
        const x = Math.floor(S[0] / MSCALE),
          y = Math.floor(S[1] / MSCALE);
        p.setScissorRect(
          x,
          y,
          Math.min(R.w, Math.ceil((S[0] + S[2]) / MSCALE)) - x,
          Math.min(R.h, Math.ceil((S[1] + S[3]) / MSCALE)) - y,
        );
        p.setVertexBuffer(0, mb);
        p.draw(6, nm);
        p.end();
        const q = begin(enc, { colorAttachments: [col] }, 'chasm-comp');
        q.setScissorRect(...S);
        q.setPipeline(pipes.comp);
        q.setBindGroup(0, tg.frameBG);
        q.setBindGroup(1, R.bg);
        q.setBindGroup(2, R.scene);
        q.draw(3);
        q.end();
      }
    };
    api.U = U;
    //
    let warmed = false;
    const warm = (...a) => {
      post.warm?.(...a);
      const fb = ctx.engine?.mainView?.bg;
      if (warmed || !fb || ctx.quality === 'ref') return;
      warmed = true;
      const mk = (format) => dev.createTexture({ size: [8, 8], format, usage: 20 }),
        tx = ['rgba16float', 'rg16float', 'depth32float', 'rgba16float', 'depth32float'].map(mk),
        [c, v, d, sc, sd] = tx.map((t) => t.createView());
      const scene = dev.createBindGroup({
        layout: pipes.sbgl,
        entries: [
          { binding: 0, resource: sc },
          { binding: 1, resource: sd },
        ],
      });
      dev.queue.writeBuffer(ubo, 0, U);
      const att = (view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }),
        enc = dev.createCommandEncoder();
      const go = (atts, dep, fn) => {
        const p = enc.beginRenderPass({ colorAttachments: atts, ...(dep ? { depthStencilAttachment: dep } : {}) });
        p.setBindGroup(0, fb);
        p.setBindGroup(1, bg);
        p.setBindGroup(2, scene);
        fn(p);
        p.end();
      };
      const mesh = (p, pp) => {
        p.setPipeline(pp);
        p.setVertexBuffer(0, vb);
        p.setIndexBuffer(ib, 'uint32');
        p.drawIndexed(Math.min(96, G.I.length));
      };
      fill(enc, fb);
      go([att(c), att(v)], { view: d, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' }, (p) =>
        mesh(p, pipes.solid),
      );
      go([att(c)], { view: d, depthReadOnly: true }, (p) => {
        mesh(p, pipes.soft);
        p.setPipeline(pipes.spray);
        p.setVertexBuffer(0, pb);
        p.draw(6);
      });
      go([att(c)], null, (p) => {
        p.setPipeline(pipes.mist);
        p.setVertexBuffer(0, mb);
        p.draw(6);
        p.setPipeline(pipes.comp);
        p.draw(3);
      });
      dev.queue.submit([enc.finish()]);
      dev.queue.onSubmittedWorkDone().then(
        () => tx.forEach((t) => t.destroy()),
        () => {},
      );
    };
    return {
      ...post,
      run: frun
        ? (enc, tg) => {
            run(enc, tg);
            frun(enc, tg);
          }
        : run,
      warm,
      dispose() {
        fh.dispose();
        free();
        post.dispose();
      },
    };
  };
  return api;
}
function __fsv(buf) {
  const u = new Uint8Array(buf),
    L = u.length,
    v = new DataView(buf),
    M = 0x31565346;
  if (L < 24 || v.getUint32(0, true) !== M || v.getUint32(L - 4, true) !== M) return buf;
  const g = (i) => v.getUint32(i, true),
    len = g(L - 12),
    n = g(L - 8),
    out = buf.slice(0, len),
    o = new Uint8Array(out);
  new DataView(out).setUint32(0, g(L - 16), true);
  for (let r = 0, t = L - 16 - n * 20; r < n; r++, t += 20) {
    const at = g(t),
      c = g(t + 8),
      w = g(t + 12),
      m = g(t + 16),
      N = g(t + 4) / c,
      W = w * c;
    for (let k = 0; k < c; k++) {
      let s = at + k * N,
        d = at + k;
      for (let y = 0; y < N; y += w) {
        if (m === 3) for (let x = 0; x < w; x++, d += c) o[d] = u[s++];
        else if (m === 0) {
          if (y) for (let x = 0; x < w; x++, d += c) o[d] = o[d - W] + u[s++];
          else for (let x = 0; x < w; x++, d += c) o[d] = u[s++];
        } else if (m === 1 || !y) {
          let a = 0;
          for (let x = 0; x < w; x++, d += c) o[d] = a = (a + u[s++]) & 255;
        } else {
          let q = o[d - W],
            a = (o[d] = (q + u[s++]) & 255);
          d += c;
          for (let x = 1; x < w; x++, d += c) {
            const b = o[d - W],
              lo = a < b ? a : b,
              hi = a < b ? b : a;
            let p = a + b - q;
            p = p < lo ? lo : p > hi ? hi : p;
            o[d] = a = (p + u[s++]) & 255;
            q = b;
          }
        }
      }
    }
  }
  return out;
}
