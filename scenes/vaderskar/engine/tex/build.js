import { createBC, bcFormat, bcBytes, BC_FORMAT } from './bc.js';
import { createMipper, mipCount, CH, NCH, NSRC, MODE, F_EXTRA } from './mips.js';
import { inflate, sniff } from './decode.js';

export function texBytes(format, w, h, layers, mips) {
  const bc = /^bc(\d)/.exec(format),
    bpp = bc
      ? bc[1] === '1' || bc[1] === '4'
        ? 8
        : 16
      : {
          r8unorm: 1,
          rg8unorm: 2,
          r16float: 2,
          rg16float: 4,
          rgba16float: 8,
          r32float: 4,
          rg32float: 8,
          rgba32float: 16,
        }[format] || 4;
  let n = 0;
  for (let m = 0; m < mips; m++) {
    const a = Math.max(1, w >> m),
      b = Math.max(1, h >> m);
    n += bc ? Math.ceil(a / 4) * Math.ceil(b / 4) * bpp : a * b * bpp;
  }
  return n * layers;
}

const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
export function toHalf(v) {
  f32[0] = v;
  const x = u32[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 0xff) - 112,
    m = x & 0x7fffff;
  if (e >= 31) return s | 0x7bff;
  if (e <= 0) return e < -10 ? s : s | ((m | 0x800000) >> (14 - e));
  return s | (e << 10) | (m >> 13);
}
const fromHalf = (x) => {
  const e = (x >> 10) & 31,
    m = x & 1023,
    s = x & 32768 ? -1 : 1;
  return e ? s * (1 + m / 1024) * 2 ** (e - 15) : (s * m) / 16777216;
};
let LUT = null;

export function halfArray(src) {
  const out = new Uint16Array(src.length),
    u = new Uint32Array(src.buffer, src.byteOffset, src.length);
  for (let i = 0; i < src.length; i++) {
    const x = u[i],
      s = (x >>> 16) & 0x8000,
      e = ((x >>> 23) & 0xff) - 112,
      m = x & 0x7fffff;
    out[i] =
      e >= 31 ? s | 0x7bff : e <= 0 ? (e < -10 ? s : s | ((m | 0x800000) >> (14 - e))) : s | (e << 10) | (m >> 13);
  }
  return out;
}
const u16half = () => {
  if (!LUT) {
    LUT = new Uint16Array(65536);
    for (let i = 0; i < 65536; i++) LUT[i] = toHalf(i / 65535);
  }
  return LUT;
};

export function unplane16(bytes, w, h, c) {
  const n = w * h,
    out = new Uint16Array(n * c),
    row = new Uint16Array(n);
  for (let k = 0; k < c; k++) {
    const lo = k * 2 * n,
      hi = lo + n;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x,
          r = bytes[lo + i] | (bytes[hi + i] << 8),
          d = (r >>> 1) ^ -(r & 1);
        const a = x ? row[i - 1] : 0,
          b = y ? row[i - w] : a,
          cc = x && y ? row[i - w - 1] : b;
        const mn = a < b ? a : b,
          mx = a < b ? b : a,
          p = cc >= mx ? mn : cc <= mn ? mx : a + b - cc;
        row[i] = (p + d) & 0xffff;
      }
    for (let i = 0; i < n; i++) out[i * c + k] = row[i];
  }
  return out;
}

export function toFloat(d) {
  if (d instanceof Float32Array) return d;
  if (d instanceof Uint16Array) return Float32Array.from(d, (v) => v / 65535);
  if (d instanceof Float64Array) return Float32Array.from(d);
  return Float32Array.from(d, (v) => v / 255);
}
const RAW = { u8: Uint8Array, u16: Uint16Array, f16: Uint16Array, f32: Float32Array };

export function createBuilder(dev, decoder, cfg, stats) {
  let gpu = null,
    active = 0,
    idleT = 0;
  const init = () =>
    (gpu ||= Promise.all([
      createMipper(dev),
      cfg.bc
        ? createBC(dev).catch((e) => {
            cfg.warn('BC encoder unavailable: ' + e.message);
            return null;
          })
        : null,
    ]).then(([mip, bc]) => ({ mip, bc })));
  const hold = () => {
    active++;
    clearTimeout(idleT);
  };
  const drop = () => {
    if (--active === 0)
      idleT = setTimeout(async () => {
        if (active || !gpu) return;
        const g = await gpu;
        if (active) return;
        g.mip.release();
        g.bc?.release();
        decoder.idle();
      }, 1500);
  };
  function rawSource(data, w, h, c, half) {
    let fmt, out, bpp;
    const n = w * h;
    if (data instanceof Uint8Array || data instanceof Uint8ClampedArray) {
      if (c === 4) {
        fmt = 'rgba8unorm';
        out = data;
        bpp = 4;
      } else if (c === 3) {
        fmt = 'rgba8unorm';
        bpp = 4;
        out = new Uint8Array(n * 4);
        for (let i = 0; i < n; i++) {
          out[i * 4] = data[i * 3];
          out[i * 4 + 1] = data[i * 3 + 1];
          out[i * 4 + 2] = data[i * 3 + 2];
          out[i * 4 + 3] = 255;
        }
      } else {
        fmt = c === 1 ? 'r8unorm' : 'rg8unorm';
        out = data;
        bpp = c;
      }
    } else {
      const oc = c === 3 ? 4 : c;
      fmt = ['', 'r16float', 'rg16float', '', 'rgba16float'][oc];
      bpp = oc * 2;
      let src = data;
      if (!half) {
        if (data instanceof Uint16Array) {
          const L = u16half();
          src = new Uint16Array(data.length);
          for (let i = 0; i < data.length; i++) src[i] = L[data[i]];
        } else src = halfArray(data instanceof Float32Array ? data : Float32Array.from(data));
      }
      if (oc === c) out = src;
      else {
        out = new Uint16Array(n * oc);
        for (let i = 0; i < n; i++) {
          for (let k = 0; k < c; k++) out[i * oc + k] = src[i * c + k];
          if (oc === 4 && c === 3) out[i * 4 + 3] = 0x3c00;
        }
      }
    }
    const t = dev.createTexture({ size: [w, h], format: fmt, usage: 4 | 2 });
    dev.queue.writeTexture(
      { texture: t },
      out.buffer ? new Uint8Array(out.buffer, out.byteOffset, out.byteLength) : out,
      { bytesPerRow: w * bpp },
      [w, h],
    );
    return { t, w, h, c, own: true };
  }
  function imageSource(img, keep) {
    const t = dev.createTexture({ size: [img.width, img.height], format: 'rgba8unorm', usage: 4 | 2 | 16 });
    dev.queue.copyExternalImageToTexture({ source: img }, { texture: t, premultipliedAlpha: false }, [
      img.width,
      img.height,
    ]);
    const s = { t, w: img.width, h: img.height, c: 4, own: true };
    if (!keep) img.close?.();
    return s;
  }
  async function decode(s) {
    if (s.gpu) return s;
    if (s.data) return s;
    if (s.image) return s;
    let bytes = s.bytes || (await s.fetch());
    if (s.f) {
      if (s.z) bytes = await inflate(bytes, s.z);
      const c = s.c || 1;
      let data;
      if (s.delta === 2) data = unplane16(bytes, s.w, s.h, c);
      else {
        const T = RAW[s.f] || Uint8Array,
          copy = bytes.byteOffset % T.BYTES_PER_ELEMENT ? bytes.slice() : bytes;
        data = new T(copy.buffer, copy.byteOffset, Math.floor(copy.byteLength / T.BYTES_PER_ELEMENT));
        if (s.delta) for (let i = 1; i < data.length; i++) data[i] = (data[i] + data[i - 1]) & 0xffff;
      }
      const lv = s.lv || 65535;
      if (s.range) {
        const o = new Float32Array(data.length);
        for (let k = 0; k < c; k++) {
          const lo = s.range[k * 2],
            sc = (s.range[k * 2 + 1] - lo) / lv;
          for (let i = k; i < o.length; i += c) o[i] = lo + data[i] * sc;
        }
        data = o;
      } else if (lv < 65535) {
        const o = new Float32Array(data.length),
          sc = 1 / lv;
        for (let i = 0; i < o.length; i++) o[i] = data[i] * sc;
        data = o;
      }
      const r = { data, w: s.w, h: s.h, c, half: s.f === 'f16' };
      Object.assign(s, r);
      return r;
    }
    if (!sniff(bytes)) throw new Error(`unsupported image data${s.url ? ' in ' + s.url : ''}`);
    const t0 = performance.now();
    const image = await decoder.decode(bytes, s.t);
    stats.decodeMs += performance.now() - t0;
    stats.images++;
    return { image, w: image.width, h: image.height };
  }
  function upload(d) {
    if (d.gpu) {
      const f = d.gpu.format;
      return {
        t: d.gpu,
        w: d.gpu.width,
        h: d.gpu.height,
        c: /^r\d/.test(f) ? 1 : /^rg\d/.test(f) ? 2 : 4,
        own: false,
        view:
          d.view ||
          d.gpu.createView({
            dimension: '2d',
            baseMipLevel: 0,
            mipLevelCount: 1,
            baseArrayLayer: d.layer || 0,
            arrayLayerCount: 1,
          }),
      };
    }
    if (d.image) return imageSource(d.image, d.keep);
    const c = d.c || Math.round(d.data.length / (d.w * d.h));
    return rawSource(d.data, d.w, d.h, c, d.half);
  }
  function choose(kind, w, h, want) {
    if (want === false || want === 'none' || want === 'off' || /^(rgba|rg|r)8/.test(want) || !cfg.bc) return null;
    if (w & 3 || h & 3 || w < 4 || h < 4) return null;
    if (typeof want === 'string') {
      const k = want.toLowerCase().slice(0, 3);
      if (BC_FORMAT[k]) return k;
    }
    return kind;
  }
  function target(w, h, layers, mips, bc, srgb, label, plain = 'rgba8unorm') {
    const format = bc ? bcFormat(bc, srgb) : srgb ? 'rgba8unorm-srgb' : plain;
    const texture = dev.createTexture({ label, size: [w, h, layers], mipLevelCount: mips, format, usage: 4 | 2 | 1 });
    const bytes = texBytes(format, w, h, layers, mips),
      raw = texBytes(
        bc === 'bc4' ? 'r8unorm' : bc === 'bc5' ? 'rg8unorm' : srgb ? 'rgba8unorm' : plain,
        w,
        h,
        layers,
        mips,
      );
    stats.bytes += bytes;
    stats.rawBytes += raw;
    stats.textures++;
    return { texture, format, bytes, raw, bc, w, h, mips, layers };
  }
  async function build({
    w,
    h,
    layers,
    mode,
    planes,
    mips = true,
    label = 'tex',
    gain = 1,
    quality = 1,
    measure = false,
    into = null,
    z0 = 0,
    total = 0,
  }) {
    hold();
    try {
      const G = init();
      const M = mips === false ? 1 : typeof mips === 'number' ? Math.min(mips, mipCount(w, h)) : mipCount(w, h);
      const ahead = Math.max(2, Math.min(8, Math.floor((48 << 20) / (w * h))));
      const pend = [];
      const kick = (i) => {
        if (i < layers.length && !pend[i]) {
          pend[i] = Promise.resolve(layers[i]).then(async (L) => ({ L, d: await Promise.all(L.srcs.map(decode)) }));
          pend[i].catch(() => {});
        }
      };
      for (let i = 0; i < ahead; i++) kick(i);
      const { mip, bc } = await G;
      const outs =
        into ||
        planes.map((p) => {
          if (!p) return null;
          const k = p.skip || 0,
            pw = Math.max(1, w >> k),
            ph = Math.max(1, h >> k);
          return {
            ...p,
            skip: k,
            ...target(
              pw,
              ph,
              total || layers.length,
              Math.max(1, M - k),
              bc ? (p.loose ? choose(p.bc, w, h, p.want) : choose(p.bc, pw, ph, p.want)) : null,
              p.srgb,
              `${label}.${p.name}`,
            ),
          };
        });
      if (measure && bc) bc.resetStats();
      const t0 = performance.now();
      let inflight = [];
      for (let i = 0; i < layers.length; i++) {
        const { L, d } = await pend[i];
        pend[i] = 0;
        kick(i + ahead);
        const S = d.map(upload);
        const ins = new Array(NCH).fill(null);
        for (const [k, v] of Object.entries(L.ch)) {
          const c = CH[k];
          if (c === undefined || v === undefined || v === null) continue;
          if (typeof v === 'number') ins[c] = [-1, 0, 0, v];
          else {
            let ch = v[1] || 0;
            if (S[v[0]].c === 1) ch = 0;
            ins[c] = [v[0], ch, v[2] ?? 1, v[3] ?? 0, v[4]];
          }
        }
        const ratio = Math.max(1, ...S.map((s) => s.w / w));
        const enc = dev.createCommandEncoder({ label: 'tex.build' });
        const st = mip.run(enc, {
          w,
          h,
          mips: M,
          mode,
          flags: L.flags | (outs.length > 3 ? F_EXTRA : 0),
          cutoff: L.cutoff,
          swap: L.swap,
          gain,
          derive: L.derive,
          strength: L.strength,
          taps: ratio >= 1.9 ? Math.min(4, Math.round(ratio)) : 1,
          ins,
          views: S.map((s) => s.view || s.t.createView({ dimension: '2d', mipLevelCount: 1, baseMipLevel: 0 })),
        });
        const z = (L.z ?? i) + z0;
        outs.forEach((o, k) => {
          if (!o || !st[k]) return;
          const n = Math.min(o.mips, M - o.skip);
          if (o.bc)
            bc.encode(enc, st[k], o.texture, o.bc, {
              dstLayer: z,
              srcMip0: o.skip,
              mips: n,
              quality,
              measure,
              slot: k,
            });
          else
            for (let m = 0; m < n; m++)
              enc.copyTextureToTexture(
                { texture: st[k], mipLevel: m + o.skip },
                { texture: o.texture, mipLevel: m, origin: [0, 0, z] },
                [Math.max(1, o.w >> m), Math.max(1, o.h >> m), 1],
              );
        });
        dev.queue.submit([enc.finish()]);
        mip.flush();
        for (const s of S) if (s.own) s.t.destroy();
        inflight.push(dev.queue.onSubmittedWorkDone());
        if (inflight.length > 2) await inflight.shift();
      }
      await Promise.all(inflight);
      stats.gpuMs += performance.now() - t0;
      if (measure && bc && outs.some((o) => o && o.bc)) {
        const each = {};
        for (let k = 0; k < outs.length; k++)
          if (outs[k] && outs[k].bc) each[outs[k].name] = await bc.readStats(outs[k].bc, k);
        const first = Object.values(each)[0];
        outs.measure = outs.length > 1 ? { ...first, planes: each } : first;
      }
      return outs;
    } finally {
      drop();
    }
  }
  async function buildFloat({ w, h, layers, channels = 1, mips = true, label = 'tex', format, flipY, into, z0 = 0 }) {
    const dec = await Promise.all(
      layers.map(async (s) => {
        let d = await decode(s);
        if (!d.data) {
          const u = upload(d),
            r = await read(u.t, { layer: d.layer || 0 });
          if (u.own) u.t.destroy();
          d = { data: r.data, w: r.width, h: r.height, c: 4 };
        }
        return d;
      }),
    );
    if (!format && !into) {
      let big = 0;
      for (const d of dec)
        if (d.data instanceof Float32Array || d.data instanceof Float64Array) {
          const st = Math.max(1, d.data.length >> 14);
          for (let i = 0; i < d.data.length; i += st) {
            const v = Math.abs(d.data[i]);
            if (v > big) big = v;
          }
        }
      if (big > 8) format = ['', 'r32float', 'rg32float', 'rgba32float', 'rgba32float'][channels];
    }
    if (into) format = into[0].format;
    const oc = format ? (/^rgba/.test(format) ? 4 : /^rg/.test(format) ? 2 : 1) : channels === 3 ? 4 : channels;
    format ||= ['', 'r16float', 'rg16float', '', 'rgba16float'][oc];
    const is32 = /32/.test(format),
      M = into
        ? into[0].mips
        : mips === false
          ? 1
          : typeof mips === 'number'
            ? Math.min(mips, mipCount(w, h))
            : mipCount(w, h);
    const o = into ? into[0] : target(w, h, layers.length, M, null, false, label, format);
    for (let z = 0; z < dec.length; z++) {
      const d = dec[z];
      const src = d.half ? Float32Array.from(d.data, fromHalf) : toFloat(d.data);
      const c = d.c || Math.round(src.length / (d.w * d.h));
      let cur;
      if (c === oc && d.w === w && d.h === h && !flipY) cur = src;
      else {
        cur = new Float32Array(w * h * oc);
        const same = d.w === w && d.h === h;
        for (let y = 0; y < h; y++) {
          const yy = flipY ? h - 1 - y : y;
          for (let x = 0; x < w; x++) {
            const t = (y * w + x) * oc;
            if (same) {
              const si = (yy * w + x) * c;
              for (let k = 0; k < oc; k++) cur[t + k] = k < c ? src[si + k] : k === 3 ? 1 : 0;
              continue;
            }
            const fx = Math.min(d.w - 1, Math.max(0, ((x + 0.5) * d.w) / w - 0.5)),
              fy = Math.min(d.h - 1, Math.max(0, ((yy + 0.5) * d.h) / h - 0.5));
            const x0 = fx | 0,
              y0 = fy | 0,
              x1 = Math.min(d.w - 1, x0 + 1),
              y1 = Math.min(d.h - 1, y0 + 1),
              ax = fx - x0,
              ay = fy - y0;
            for (let k = 0; k < oc; k++) {
              if (k >= c) {
                cur[t + k] = k === 3 ? 1 : 0;
                continue;
              }
              const p = src[(y0 * d.w + x0) * c + k],
                q = src[(y0 * d.w + x1) * c + k],
                r = src[(y1 * d.w + x0) * c + k],
                s = src[(y1 * d.w + x1) * c + k];
              cur[t + k] = (p + (q - p) * ax) * (1 - ay) + (r + (s - r) * ax) * ay;
            }
          }
        }
      }
      let cw = w,
        chh = h;
      for (let m = 0; m < M; m++) {
        dev.queue.writeTexture(
          { texture: o.texture, mipLevel: m, origin: [0, 0, z + z0] },
          is32 ? cur : halfArray(cur),
          { bytesPerRow: cw * oc * (is32 ? 4 : 2) },
          [cw, chh, 1],
        );
        if (m + 1 < M) {
          const nw = Math.max(1, cw >> 1),
            nh = Math.max(1, chh >> 1),
            nx = new Float32Array(nw * nh * oc);
          for (let y = 0; y < nh; y++) {
            const r0 = Math.min(chh - 1, y * 2) * cw,
              r1 = Math.min(chh - 1, y * 2 + 1) * cw;
            for (let x = 0; x < nw; x++) {
              const x0 = Math.min(cw - 1, x * 2),
                x1 = Math.min(cw - 1, x * 2 + 1),
                t = (y * nw + x) * oc;
              for (let k = 0; k < oc; k++)
                nx[t + k] =
                  0.25 *
                  (cur[(r0 + x0) * oc + k] +
                    cur[(r0 + x1) * oc + k] +
                    cur[(r1 + x0) * oc + k] +
                    cur[(r1 + x1) * oc + k]);
            }
          }
          cur = nx;
          cw = nw;
          chh = nh;
        }
      }
    }
    return [o];
  }
  const readers = {};
  async function read(t, { mip = 0, layer = 0, float = false } = {}) {
    const key = float ? 1 : 0;
    readers[key] ||= (() => {
      const layout = dev.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: 4, texture: { sampleType: 'unfilterable-float' } },
          { binding: 1, visibility: 4, buffer: { type: 'storage' } },
          { binding: 2, visibility: 4, buffer: { type: 'uniform' } },
        ],
      });
      return dev.createComputePipelineAsync({
        layout: dev.createPipelineLayout({ bindGroupLayouts: [layout] }),
        compute: {
          entryPoint: 'main',
          module: dev.createShaderModule({
            code: `
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> o: array<${float ? 'vec4f' : 'u32'}>;
@group(0) @binding(2) var<uniform> k: vec4u;
fn enc(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(t); if (g.x >= n.x || g.y >= n.y) { return; }
  var c = textureLoad(t, g.xy, 0); if (k.x == 1u) { c = vec4f(enc(c.rgb), c.a); } o[g.y * n.x + g.x] = ${float ? 'c' : 'pack4x8unorm(c)'}; }`,
          }),
        },
      });
    })();
    const p = await readers[key],
      w = Math.max(1, t.width >> mip),
      h = Math.max(1, t.height >> mip),
      size = w * h * (float ? 16 : 4);
    const b = dev.createBuffer({ size, usage: 128 | 4 }),
      r = dev.createBuffer({ size, usage: 9 }),
      k = dev.createBuffer({ size: 16, usage: 64 | 8 });
    dev.queue.writeBuffer(k, 0, new Uint32Array([!float && /srgb/.test(t.format) ? 1 : 0, 0, 0, 0]));
    const g = dev.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: [
        {
          binding: 0,
          resource: t.createView({
            dimension: '2d',
            baseMipLevel: mip,
            mipLevelCount: 1,
            baseArrayLayer: layer,
            arrayLayerCount: 1,
          }),
        },
        { binding: 1, resource: { buffer: b } },
        { binding: 2, resource: { buffer: k } },
      ],
    });
    const e = dev.createCommandEncoder(),
      cp = e.beginComputePass();
    cp.setPipeline(p);
    cp.setBindGroup(0, g);
    cp.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
    cp.end();
    e.copyBufferToBuffer(b, 0, r, 0, size);
    dev.queue.submit([e.finish()]);
    await r.mapAsync(1);
    const data = float ? new Float32Array(r.getMappedRange().slice(0)) : new Uint8Array(r.getMappedRange().slice(0));
    b.destroy();
    r.destroy();
    k.destroy();
    return { width: w, height: h, data };
  }
  return {
    init,
    build,
    buildFloat,
    decode,
    read,
    choose,
    target,
    async bc() {
      return (await init()).bc;
    },
    hold,
    drop,
    dispose() {
      clearTimeout(idleT);
      gpu?.then((g) => {
        g.mip.dispose();
        g.bc?.dispose();
      });
    },
  };
}
export * from './mips.js';
export { bcBytes };
