//
//
//
//
import { GI } from './state.js';
import { CACHE } from '../config.js';
import { MID } from './world-codec.js';

const AW = MID.nx,
  AH = MID.nz,
  AD = MID.ny + CACHE.reduce((s, c) => s + c.nz, 0) + 2;
const W = AW * 3,
  H = AH,
  PER = W * H;
const ZB = AD,
  NB = Math.ceil(AD / 3); //
const ZR = ZB + NB,
  NR = 2; //
const ZI = ZR + NR,
  NI = 24; //
const D = ZI + NI;
const HOST = 73,
  SIDE = { 74: 'b', 76: 'r', 78: 'i' };

const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
const half = (v) => {
  f32[0] = v;
  const x = u32[0],
    e = (x >> 23) & 255;
  return e < 113 ? 0 : e > 142 ? 0x7bff : ((x >>> 16) & 0x8000) | ((e - 112) << 10) | ((x >> 13) & 1023);
};
const UN = Uint16Array.from({ length: 256 }, (_, i) => half(i / 255));
const f = (v) => (+v).toFixed(1);

export const folds = (list) =>
  list.some((e) => e.binding === HOST) && list.filter((e) => SIDE[e.binding]).every((e) => e.layout?.texture);
export const foldLayout = (list) => (folds(list) ? list.filter((e) => !SIDE[e.binding]) : list);

//
const LIB = /*wgsl*/ `
fn giFoldB(c: vec3f) -> vec4f {
  // trilinear read of the shot's share, whose slices lie three abreast
  let z = clamp(c.z * ${f(AD)} - 0.5, 0.0, ${f(AD - 1)}); let z0 = floor(z); let z1 = min(z0 + 1.0, ${f(AD - 1)});
  let xy = clamp(c.xy * vec2f(${f(AW)}, ${f(AH)}), vec2f(0.5), vec2f(${f(AW - 0.5)}, ${f(AH - 0.5)}));
  let r0 = floor(z0 / 3.0); let r1 = floor(z1 / 3.0);
  let a = textureSampleLevel(giWA, sLin, vec3f((xy.x + (z0 - r0 * 3.0) * ${f(AW)}) / ${f(W)}, xy.y / ${f(H)}, (${f(ZB)} + r0 + 0.5) / ${f(D)}), 0.0);
  let b = textureSampleLevel(giWA, sLin, vec3f((xy.x + (z1 - r1 * 3.0) * ${f(AW)}) / ${f(W)}, xy.y / ${f(H)}, (${f(ZB)} + r1 + 0.5) / ${f(D)}), 0.0);
  return mix(a, b, z - z0);
}
fn giFoldAt(i: i32, z: i32) -> vec4f { let s = i / ${PER}; let r = i - s * ${PER}; let y = r / ${W}; return textureLoad(giWA, vec3i(r - y * ${W}, y, z + s), 0); }
fn giFoldR(uv: vec2f) -> vec4f {
  let n = vec2i(giU[2].xy);
  if (n.x < 1) { return vec4f(0.0); }
  let q = clamp(uv * vec2f(n) - 0.5, vec2f(0.0), vec2f(n - 1)); let i = vec2i(floor(q)); let j = min(i + 1, n - 1); let w = q - vec2f(i);
  let a = mix(giFoldAt(i.y * n.x + i.x, ${ZR}), giFoldAt(i.y * n.x + j.x, ${ZR}), w.x);
  let b = mix(giFoldAt(j.y * n.x + i.x, ${ZR}), giFoldAt(j.y * n.x + j.x, ${ZR}), w.x);
  return mix(a, b, w.y);
}
fn giFoldI(c: vec3i) -> vec4f {
  let n = vec3i(giU[3].xyz);
  if (any(c < vec3i(0)) || any(c >= n)) { return vec4f(0.0); }
  return giFoldAt((c.z * n.y + c.y) * n.x + c.x, ${ZI});
}
`;
function close(s, i) {
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '(') d++;
    else if (s[j] === ')' && --d === 0) return j;
  }
  return -1;
}
function args(a) {
  const o = [];
  let d = 0,
    s = 0;
  for (let i = 0; i < a.length; i++) {
    const c = a[i];
    if (c === '(') d++;
    else if (c === ')') d--;
    else if (c === ',' && !d) {
      o.push(a.slice(s, i).trim());
      s = i + 1;
    }
  }
  o.push(a.slice(s).trim());
  return o;
}
function calls(s, fn, tex, to) {
  const re = new RegExp(`\\b${fn}\\(\\s*${tex}\\s*,`, 'g');
  let out = '',
    at = 0,
    m;
  while ((m = re.exec(s))) {
    const a0 = m.index + fn.length,
      a1 = close(s, a0);
    out += s.slice(at, m.index) + to(args(s.slice(a0 + 1, a1)));
    at = re.lastIndex = a1 + 1;
  }
  return at ? out + s.slice(at) : s;
}
export function foldCode(s) {
  if (!s.includes('@binding(7')) return s;
  const decl = (b, n) => new RegExp(`@group\\(0\\)\\s*@binding\\(${b}\\)\\s*var\\s+${n}\\s*:[^;]*;`);
  let any = false;
  if (decl(HOST, 'giWA').test(s)) {
    s = calls(
      s,
      'textureSampleLevel',
      'giWA',
      (a) => `textureSampleLevel(giWA, ${a[1]}, (${a[2]}) * vec3f(1.0, 1.0, ${(AD / D).toFixed(8)}), ${a[3]})`,
    );
    any = true;
  }
  if (decl(74, 'giWB').test(s)) {
    s = calls(s.replace(decl(74, 'giWB'), ''), 'textureSampleLevel', 'giWB', (a) => `giFoldB(${a[2]})`);
    any = true;
  }
  if (decl(76, 'gtRoute').test(s)) {
    s = calls(s.replace(decl(76, 'gtRoute'), ''), 'textureSampleLevel', 'gtRoute', (a) => `giFoldR(${a[2]})`);
    any = true;
  }
  if (decl(78, 'gnI').test(s)) {
    s = calls(s.replace(decl(78, 'gnI'), ''), 'textureLoad', 'gnI', (a) => `giFoldI(${a[1]})`);
    any = true;
  }
  if (!any) return s;
  return s + (decl(HOST, 'giWA').test(s) ? '' : `\n@group(0) @binding(${HOST}) var giWA: texture_3d<f32>;\n`) + LIB;
}

//
let host = null,
  dev0 = null,
  put = null;
const made = new Map(),
  side = new Map();
const dims = (s) =>
  Array.isArray(s) ? [s[0], s[1] ?? 1, s[2] ?? 1] : [s.width, s.height ?? 1, s.depthOrArrayLayers ?? 1];

//
export function watch(dev, fn) {
  const own = Object.hasOwn(dev, 'createTexture'),
    mk = dev.createTexture;
  dev.createTexture = (d) => {
    const t = mk.call(dev, d),
      cv = t.createView.bind(t),
      dim = dims(d.size);
    if (d.dimension === '3d' && dim[1] === AH && dim[2] === AD) {
      if (d.format === 'rgba16float' && dim[0] === W) side.set(t, { k: 'h', dim });
      else if (dim[0] === AW) side.set(t, { k: 'b', dim, f: d.format });
    }
    t.createView = (v) => {
      const r = cv(v);
      made.set(r, { t, d });
      return r;
    };
    return t;
  };
  try {
    return fn();
  } finally {
    if (own) dev.createTexture = mk;
    else delete dev.createTexture;
  }
}
const bytes = (data, T) =>
  ArrayBuffer.isView(data) ? new T(data.buffer, data.byteOffset, data.byteLength / T.BYTES_PER_ELEMENT) : new T(data);
function linear(src, n, z0) {
  for (let o = 0, z = z0; o < n; o += PER, z++) {
    const k = Math.min(PER, n - o),
      rows = Math.ceil(k / W),
      buf = new Uint16Array(rows * W * 4);
    buf.set(src.subarray(o * 4, (o + k) * 4));
    put({ texture: host, origin: [0, 0, z] }, buf, { bytesPerRow: W * 8 }, [W, rows, 1]);
  }
}
//
let spare = null;
function packB(S, data, out, z0, z1) {
  const [w, h] = S.dim,
    src = bytes(data, Uint16Array);
  for (let z = z0; z < z1; z++) {
    const base = ((z / 3) | 0) * PER + (z % 3) * AW;
    for (let y = 0; y < h; y++) {
      const i = (z * h + y) * w * 4;
      out.set(src.subarray(i, i + w * 4), (base + y * W) * 4);
    }
  }
}
export function stage(tex, data, part) {
  const S = side.get(tex);
  if (!S || S.k !== 'b' || S.f !== 'rgba16float' || !host) return;
  spare ||= {
    tex: dev0.createTexture({ label: 'gi-next', size: [W, H, NB], dimension: '3d', format: 'rgba16float', usage: 3 }),
    out: new Uint16Array(PER * NB * 4),
    of: null,
    n: 0,
  };
  if (spare.of !== data) {
    spare.of = data;
    spare.n = 0;
  }
  const to = Math.min(NB, Math.ceil(part * NB), spare.n + 4);
  if (to <= spare.n) return;
  packB(S, data, spare.out, spare.n * 3, Math.min(S.dim[2], to * 3));
  put(
    { texture: spare.tex, origin: [0, 0, spare.n] },
    spare.out.subarray(spare.n * PER * 4, to * PER * 4),
    { bytesPerRow: W * 8, rowsPerImage: H },
    [W, H, to - spare.n],
  );
  spare.n = to;
}
export function staged(tex, data) {
  if (!spare || spare.of !== data || spare.n < NB || !host || !side.has(tex)) return false;
  const e = dev0.createCommandEncoder();
  e.copyTextureToTexture({ texture: spare.tex }, { texture: host, origin: [0, 0, ZB] }, [W, H, NB]);
  dev0.queue.submit([e.finish()]);
  return true;
}
function take(S, data) {
  const [w, h, d] = S.dim,
    n = w * h * d;
  if (S.k === 'b') {
    const out = new Uint16Array(PER * NB * 4),
      hf = S.f === 'rgba16float',
      nc = S.f === 'rgba8unorm' || hf ? 4 : 2;
    const src = bytes(data, hf ? Uint16Array : Uint8Array);
    for (let z = 0; z < d; z++) {
      const base = ((z / 3) | 0) * PER + (z % 3) * AW;
      for (let y = 0; y < h; y++) {
        let i = (z * h + y) * w * nc,
          o = (base + y * W) * 4;
        if (hf) {
          out.set(src.subarray(i, i + w * 4), o);
          continue;
        }
        for (let x = 0; x < w; x++, i += nc, o += 4) for (let c = 0; c < nc; c++) out[o + c] = UN[src[i + c]];
      }
    }
    put({ texture: host, origin: [0, 0, ZB] }, out, { bytesPerRow: W * 8, rowsPerImage: H }, [W, H, NB]);
  } else if (S.k === 'r') {
    if (n > PER * NR) {
      console.warn('gi: route strip too large');
      return;
    }
    linear(bytes(data, Uint16Array), n, ZR);
    GI.U.set([w, h, 0, 0], 8);
  } else {
    if (n > PER * NI) {
      console.warn('gi: brick table too large');
      return;
    }
    const src = bytes(data, Uint8Array),
      out = new Uint16Array(n * 4);
    for (let i = 0; i < n * 4; i++) out[i] = UN[src[i]];
    linear(out, n, ZI);
    GI.U.set([w, h, d, 0], 12);
  }
  if (GI.ub) dev0.queue.writeBuffer(GI.ub, 0, GI.U);
}
//
export function begin(dev) {
  dev0 = dev;
  made.clear();
  side.clear();
  GI.U.fill(0, 8, 16);
  host = dev.createTexture({ label: 'gi-atlas', size: [W, H, D], dimension: '3d', format: 'rgba16float', usage: 6 });
  const q = dev.queue;
  if (q.__giFold) {
    q.__giFold.length = 0;
    return;
  }
  const early = (q.__giFold = []),
    orig = q.writeTexture.bind(q);
  put = orig;
  q.writeTexture = (dst, data, lay, size) => {
    const S = side.get(dst.texture);
    if (S) {
      if (S.k === 'h') return orig(S.dim[0] === W ? { ...dst, texture: host } : dst, data, lay, size);
      take(S, data);
      if (S.k !== 'r') return;
    } else if (q.__giOpen) early.push([dst, data, lay, size]);
    return orig(dst, data, lay, size);
  };
}
export function open(dev, on) {
  dev.queue.__giOpen = on;
}
export function end(dev, list) {
  const q = dev.queue;
  q.__giOpen = false;
  GI.mb = (GI.mb || 0) + (PER * (D - AD) * 8) / 1e6;
  const out = [];
  for (const e of list) {
    const m = made.get(e.resource),
      k = e.binding === HOST ? 'h' : SIDE[e.binding];
    if (k && m) side.set(m.t, { k, dim: dims(m.d.size), f: m.d.format });
    if (k === 'h')
      out.push({ binding: HOST, layout: { texture: { viewDimension: '3d' } }, resource: host.createView() });
    else if (!k) out.push(e);
  }
  for (const [dst, data, lay, size] of q.__giFold.splice(0)) {
    const S = side.get(dst.texture);
    if (!S) continue;
    if (S.k === 'h') {
      if (S.dim[0] === W) put({ ...dst, texture: host }, data, lay, size);
    } else take(S, data);
  }
  made.clear();
  return out;
}
export function dispose() {
  spare?.tex.destroy();
  spare = null;
  host?.destroy();
  host = null;
  side.clear();
}
