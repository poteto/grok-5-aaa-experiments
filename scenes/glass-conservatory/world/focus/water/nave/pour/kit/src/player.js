import { later as fastLater, canWork } from '../../../../../../../fast/cpu/job.js';

const DRY = -100;
import { isCoded, unpackLiquid } from '../../../../../../../fast/assets/liquid.js';

function describeGrid(g) {
  const origin = [...g.origin],
    dims = [...g.dims],
    dx = g.dx;
  const size = dims.map((d) => d * dx);
  return { ...g, origin, dx, dims, size, min: [...origin], max: origin.map((o, i) => o + size[i]) };
}

function timeRange(m) {
  const fps = m.fps || 30,
    frames = m.frames || 1,
    t0 = m.t0 || 0;
  return { fps, frames, t0, t1: t0 + (frames - 1) / fps, duration: (frames - 1) / fps };
}

function frameAt(R, t, loop) {
  let f = (t - R.t0) * R.fps;
  if (Math.abs(f - Math.round(f)) < 1e-4) f = Math.round(f);
  const last = R.frames - 1;
  if (!(last > 0)) return 0;
  if (loop) {
    f = ((f % last) + last) % last;
  }
  return f < 0 ? 0 : f > last ? last : f;
}

function sortDrops(d) {
  const n = (d.length / 12) | 0;
  let sorted = true;
  for (let i = 1; i < n; i++)
    if (d[i * 12] < d[i * 12 - 12]) {
      sorted = false;
      break;
    }
  if (sorted) return d;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => d[a * 12] - d[b * 12]);
  const o = new Float32Array(n * 12);
  idx.forEach((s, i) => o.set(d.subarray(s * 12, s * 12 + 12), i * 12));
  return o;
}

class ByteReader {
  constructor(u8) {
    this.b = u8;
    this.o = 0;
  }
  u8() {
    return this.b[this.o++];
  }
  bytes(n) {
    const r = this.b.subarray(this.o, this.o + n);
    this.o += n;
    return r;
  }
  uv() {
    let v = 0,
      s = 1,
      c;
    do {
      c = this.b[this.o++];
      v += (c & 127) * s;
      s *= 128;
    } while (c & 128);
    return v;
  }
  sv() {
    const v = this.uv();
    return v % 2 ? -(v + 1) / 2 : v / 2;
  }
}
const unzz = (v) => (v & 1 ? -((v + 1) >> 1) : v >> 1);

function readChannel(u8, nb, nk, store) {
  const r = new ByteReader(u8);
  const kind = r.bytes(nb);
  let nsc = 0,
    nsf = 0,
    nd = 0;
  for (let i = 0; i < nb; i++) {
    const k = kind[i];
    if (k === 0) nsc++;
    else if (k === 1) nsf++;
    else nd++;
  }
  const sc = r.bytes(nsc),
    sf = r.bytes(nsf * 64);
  const modes = r.bytes(nd * nk);
  let nc = 0,
    nfu = 0,
    nh = 0;
  for (let i = 0; i < modes.length; i++) {
    const m = modes[i];
    if (m === 0) nc++;
    else if (m === 2) nfu++;
    else if (m === 3) nh++;
  }
  const cv = r.bytes(nc),
    fb = r.bytes(nfu * 64),
    hb = r.bytes(nh * 8);
  const table = new Uint32Array(nb * nk);
  const dyn = new Int32Array(nd);
  let a = 0,
    b = 0,
    d = 0;
  const base = new Uint32Array(nb);
  for (let i = 0; i < nb; i++) {
    if (kind[i] === 0) base[i] = sc[a++];
    else if (kind[i] === 1) {
      base[i] = (1 << 30) | store.full(sf, b * 64);
      b++;
    } else dyn[d++] = i;
  }
  let ci = 0,
    fi = 0,
    hi = 0;
  const cur = new Uint32Array(nd);
  for (let k = 0; k < nk; k++) {
    const o = k * nb;
    table.set(base, o);
    for (let j = 0; j < nd; j++) {
      const m = modes[k * nd + j];
      if (m === 0) cur[j] = cv[ci++];
      else if (m === 2) cur[j] = (1 << 30) | store.full(fb, 64 * fi++);
      else if (m === 3) cur[j] = (2 << 30) | store.half(hb, 8 * hi++);
      table[o + dyn[j]] = cur[j];
    }
  }
  return table;
}

class BlockStore {
  constructor(cap = 1 << 20) {
    this.buf = new Uint8Array(cap);
    this.n = 0;
  }
  grow(k) {
    if (this.n + k > this.buf.length) {
      const nb = new Uint8Array(Math.max(this.buf.length * 2, this.n + k));
      nb.set(this.buf.subarray(0, this.n));
      this.buf = nb;
    }
  }
  full(src, o) {
    this.grow(64);
    this.buf.set(src.subarray(o, o + 64), this.n);
    this.n += 64;
    return this.n / 8 - 8;
  }
  half(src, o) {
    this.grow(8);
    this.buf.set(src.subarray(o, o + 8), this.n);
    this.n += 8;
    return this.n / 8 - 1;
  }
}

function readVel(u8, cd, nk) {
  const n = cd[0] * cd[1] * cd[2],
    src = new Int8Array(u8.buffer, u8.byteOffset, u8.byteLength);
  const out = new Int8Array(nk * n * 4),
    prev = new Int8Array(n);
  for (let c = 0; c < 3; c++) {
    prev.fill(0);
    for (let k = 0; k < nk; k++) {
      const o = (c * nk + k) * n;
      for (let i = 0; i < n; i++) {
        prev[i] = prev[i] + src[o + i];
        out[(k * n + i) * 4 + c] = prev[i];
      }
    }
  }
  return out;
}

function readSurf(u8, S) {
  const [w, h] = S.dims,
    n = w * h,
    nk = S.keys.length,
    r = new ByteReader(u8);
  const out = new Float32Array(nk * n * 4);
  const dryStatic = S.dry === 'static' ? r.bytes(n) : null;
  for (let c = 0; c < 4; c++) {
    const C = S.ch[c];
    const prev = new Int32Array(n);
    const lo = r.bytes(nk * n),
      hi = C.wide ? r.bytes(nk * n) : null;
    for (let k = 0; k < nk; k++) {
      for (let j = 0; j < h; j++) {
        let left = 0;
        for (let i = 0; i < w; i++) {
          const p = i + j * w,
            q = k * n + p;
          if (hi) {
            left += unzz(lo[q] | (hi[q] << 8));
            prev[p] += left;
          } else {
            left = (left + lo[q]) & 255;
            prev[p] = (prev[p] + left) & 255;
          }
          out[q * 4 + c] = C.min + prev[p] * C.step;
        }
      }
    }
  }
  if (dryStatic) {
    for (let k = 0; k < nk; k++) for (let p = 0; p < n; p++) if (dryStatic[p]) out[(k * n + p) * 4] = -100;
  } else if (S.dry === 'dynamic') {
    const m = r.bytes(nk * n);
    for (let q = 0; q < nk * n; q++) if (m[q]) out[q * 4] = -100;
  }
  return out;
}

function hash32(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

function readDrops(u8, D) {
  const n = D.count,
    out = new Float32Array(n * 12),
    r = new ByteReader(u8);
  let t = 0;
  for (let i = 0; i < n; i++) {
    t += r.uv();
    out[i * 12] = D.t0 + t * D.tstep;
  }
  for (const C of D.cols) {
    const lo = r.bytes(n),
      hi = C.bits > 8 ? r.bytes(n) : null;
    for (let i = 0; i < n; i++) {
      const q = hi ? lo[i] | (hi[i] << 8) : lo[i];
      const v = C.min + q * C.step;
      out[i * 12 + C.c] = C.log ? Math.exp(v) : v;
    }
  }
  for (let i = 0; i < n; i++) out[i * 12 + 11] = D.seedMin + (hash32(i + 1) / 4294967296) * D.seedRange;
  if (D.seedInt) for (let i = 0; i < n; i++) out[i * 12 + 11] = Math.floor(out[i * 12 + 11]);
  return out;
}

function readSolid(u8, Sd) {
  const n = Sd.dims[0] * Sd.dims[1] * Sd.dims[2],
    src = new Int8Array(u8.buffer, u8.byteOffset, n),
    out = new Float32Array(n);
  const w = Sd.dims[0];
  let prev = 0;
  const acc = new Int8Array(n);
  for (let i = 0; i < n; i++) {
    prev = i % w === 0 ? (i >= w ? acc[i - w] : 0) : acc[i - 1];
    acc[i] = prev + src[i];
    out[i] = acc[i] * Sd.step;
  }
  return out;
}

function predictKnot(p0, p1, da, db, gq) {
  return p1 + Math.round(((p1 - p0) / da) * db - 0.5 * gq * db * (da + db));
}
function readKnots(u8, T, last) {
  if (u8.b0) return u8;
  const rs = [];
  let o = 0;
  for (const n of T.parts) {
    rs.push(new ByteReader(u8.subarray(o, o + n)));
    o += n;
  }
  const [sA, sB, sC, sD, e0, e1, e2, sF, sG, sH] = rs,
    sE = [e0, e1, e2];
  const cls = new Uint8Array(T.count);
  const n = T.count,
    nk = T.knots;
  const b0 = new Int32Array(n),
    len = new Int32Array(n),
    off = new Int32Array(n),
    id = new Float32Array(n);
  const pos = new Int32Array(nk * 3),
    f = new Int32Array(nk),
    mode = new Uint8Array(nk),
    aer = new Uint8Array(nk);
  let pb = 0,
    k = 0,
    pa = 0,
    pid = 0;
  const pp = [0, 0, 0],
    pv = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    pb += T.signedStart ? sA.sv() : sA.uv();
    const L = sA.uv() + 2;
    b0[i] = pb;
    len[i] = L;
    off[i] = k;
    f[k] = Math.min(pb * T.bin, last);
    for (let q = 1; q < L; q++) {
      const s = sB.u8();
      f[k + q] = f[k + q - 1] + (s >> 1);
      mode[k + q - 1] = s & 1;
    }
    for (let c = 0; c < 3; c++) {
      pp[c] += sC.sv();
      pos[k * 3 + c] = pp[c];
    }
    const d0 = f[k + 1] - f[k];
    for (let c = 0; c < 3; c++) {
      const d = Math.round(pv[c] * d0) + sD.sv();
      pos[k * 3 + 3 + c] = pp[c] + d;
      pv[c] = d / d0;
    }
    for (let q = 2; q < L; q++) {
      const a = k + q,
        da = f[a - 1] - f[a - 2],
        db = f[a] - f[a - 1];
      for (let c = 0; c < 3; c++)
        pos[a * 3 + c] =
          predictKnot(pos[a * 3 - 6 + c], pos[a * 3 - 3 + c], da, db, c === 1 && mode[a - 1] ? T.gq : 0) + sE[c].sv();
    }
    pa += sF.sv();
    let a = pa;
    aer[k] = a;
    for (let q = 1; q < L; q++) {
      a += sF.sv();
      aer[k + q] = a;
    }
    if (T.ids) {
      pid += sG.sv();
      id[i] = pid;
    } else id[i] = i;
    if (T.classes) cls[i] = sH.u8();
    k += L;
  }
  return { n, b0, len, off, id, pos, f, mode, aer, cls };
}

function loopSignature(tabs, luts, store, bricks, nk, j0) {
  const [bx, by, bz] = bricks,
    nb = bx * by * bz,
    G = 2;
  const cx = Math.ceil(bx / G),
    cy = Math.ceil(by / G),
    cz = Math.ceil(bz / G),
    nc = cx * cy * cz;
  const mean = (e, lut) => {
    const md = e >>> 30,
      p = e & 0x3fffffff;
    if (md === 0) return lut[p] || 0;
    let s = 0;
    const o = p * 8;
    if (md === 1) for (let i = 0; i < 8; i++) s += lut[store.buf[o + i * 9]];
    else for (let i = 0; i < 8; i++) s += lut[store.buf[o + i]];
    return s / 8;
  };
  const sig = [];
  for (let k = 0; k < nk; k++) {
    const v = new Float32Array(nc * 2 + 2);
    for (let z = 0, b = 0; z < bz; z++)
      for (let y = 0; y < by; y++)
        for (let x = 0; x < bx; x++, b++) {
          if (y < j0) continue;
          const f = mean(tabs[0][k * nb + b], luts[0]);
          if (f <= 0) continue;
          const a = tabs[1] ? f * mean(tabs[1][k * nb + b], luts[1]) : 0;
          const c = 2 * (((x / G) | 0) + cx * (((y / G) | 0) + cy * ((z / G) | 0)));
          v[c] += f;
          v[c + 1] += a;
          v[nc * 2] += f;
          v[nc * 2 + 1] += a;
        }
    sig.push(v);
  }
  return sig;
}

function pickLoop(last, fps, keys, sig, count, cfg = {}) {
  const step = Math.max(1, cfg.align || 1);
  const al = (x) => Math.max(step, Math.round(x / step) * step);
  let overlap = al(Math.min((cfg.overlap ?? 0.4) * fps, last / 4));
  const maxP = Math.floor((last - overlap) / step) * step;
  if (cfg.period) {
    const s = Math.min(Math.round(((cfg.start || 0) * fps) / step) * step, Math.max(0, maxP - 2 * overlap));
    return { start: s, period: Math.max(2 * overlap, Math.min(maxP - s, al(cfg.period * fps))), overlap };
  }
  const minP = Math.max(al(overlap * 2), al(maxP - (cfg.search ?? 0.5) * fps));
  const at = (f) => {
    let k = 0;
    while (k < keys.length - 1 && Math.abs(keys[k + 1] - f) <= Math.abs(keys[k] - f)) k++;
    return k;
  };
  let scaleF = 1e-6,
    scaleA = 1e-6,
    scaleC = 1e-6;
  if (sig) {
    const n = sig[0].length;
    for (const v of sig) {
      scaleF += v[n - 2] / sig.length;
      scaleA += v[n - 1] / sig.length;
    }
  }
  if (count) {
    for (let f = 0; f < last; f++) scaleC += count(f) / last;
  }
  const cache = new Map();
  const dist = (f, g) => {
    let d = 0;
    if (count) d += (Math.abs(count(f) - count(g)) / scaleC) * 2;
    if (sig) {
      const a = at(f),
        b = at(g),
        key = a * 4096 + b;
      let e = cache.get(key);
      if (e === undefined) {
        const A = sig[a],
          B = sig[b],
          n = A.length - 2;
        let ef = 0,
          ea = 0;
        for (let i = 0; i < n; i += 2) {
          ef += Math.abs(A[i] - B[i]);
          ea += Math.abs(A[i + 1] - B[i + 1]);
        }
        e = ef / scaleF + ea / scaleA + 2 * (Math.abs(A[n] - B[n]) / scaleF + Math.abs(A[n + 1] - B[n + 1]) / scaleA);
        cache.set(key, e);
      }
      d += e;
    }
    return d;
  };
  const cost = (s, p) => {
    let c = 0,
      n = 0;
    for (let u = 0; u <= overlap; u += Math.max(1, overlap >> 2)) {
      c += dist(s + u, Math.min(last, s + p + u));
      n++;
    }
    return c / n;
  };
  let best = { start: 0, period: maxP, overlap, cost: cost(0, maxP) };
  const plain = best.cost;
  let bestMerit = plain;
  for (let p = maxP; p >= minP; p -= step)
    for (let s = 0; s + p + overlap <= last; s += step) {
      const c = cost(s, p),
        merit = c * (1 + (1.0 * (maxP - p)) / Math.max(1, maxP));
      if (merit < bestMerit) {
        bestMerit = merit;
        best = { start: s, period: p, overlap, cost: c };
      }
    }
  best.plainCost = plain;
  return best;
}

function loopDrops(d, t0, start, period) {
  const n = (d.length / 12) | 0,
    out = [];
  for (let i = 0; i < n; i++) {
    const a = d[i * 12] - t0 - start;
    if (a < 0 || a >= period) continue;
    const r = Array.from(d.subarray(i * 12, i * 12 + 12));
    r[1] = Math.min(r[1], period);
    r[0] = t0 + a;
    out.push(...r);
    if (a + r[1] > period) {
      r[0] -= period;
      out.push(...r);
    }
  }
  return Float32Array.from(out);
}

const INTERP_WGSL = /* wgsl */ `
struct U {
  alpha: f32, dt: f32, advect: f32, velScale: f32, dims: vec3f, dx: f32, wScale: f32, mode: f32, pad0: f32, pad1: f32
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var fa: texture_3d<f32>;
@group(0) @binding(2) var fb: texture_3d<f32>;
@group(0) @binding(3) var va: texture_3d<f32>;
@group(0) @binding(4) var vb: texture_3d<f32>;
@group(0) @binding(5) var smp: sampler;
@group(0) @binding(6) var fo: texture_storage_3d<rgba8unorm, write>;
@group(0) @binding(7) var vo: texture_storage_3d<rgba16float, write>;

fn dec(v: vec4f) -> vec4f { return vec4f(v.xyz * u.velScale, v.w * u.wScale); }
fn occ(f: vec4f) -> f32 { return max(f.x, max(f.z, f.w * 0.5)); }
fn blendF(a: vec4f, b: vec4f, t: f32) -> vec4f {
  var o = mix(a, b, t);
  let wa = (1.0 - t) * (a.x + 0.02); let wb = t * (b.x + 0.02);
  o.y = (a.y * wa + b.y * wb) / (wa + wb);
  return o;
}
fn blendV(a: vec4f, b: vec4f, oa: f32, ob: f32, t: f32) -> vec4f {
  let wa = (1.0 - t) * (oa + 0.01); let wb = t * (ob + 0.01);
  return vec4f((a.xyz * wa + b.xyz * wb) / (wa + wb), mix(a.w, b.w, t));
}
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let dims = vec3u(u.dims);
  if (any(id >= dims)) { return; }
  let p = vec3i(id);
  let a = textureLoad(fa, p, 0);
  let b = textureLoad(fb, p, 0);
  let uvw = (vec3f(id) + 0.5) / u.dims;
  let v0 = dec(textureSampleLevel(va, smp, uvw, 0.0));
  let v1 = dec(textureSampleLevel(vb, smp, uvw, 0.0));
  let t = u.alpha;
  var f = blendF(a, b, t);
  var v = blendV(v0, v1, occ(a), occ(b), t);
  if (u.advect > 0.0 && t > 0.0 && t < 1.0) {
    let d = v.xyz * (u.dt * u.advect / u.dx) / u.dims;
    let ua = uvw - d * t; let ub = uvw + d * (1.0 - t);
    let ma = textureSampleLevel(fa, smp, ua, 0.0);
    let mb = textureSampleLevel(fb, smp, ub, 0.0);
    let fm = blendF(ma, mb, t);
    var w = 1.0;
    if (u.mode > 0.5) {
      let ec = dot(abs(a - b), vec4f(1.0, 0.5, 1.0, 0.5));
      let em = dot(abs(ma - mb), vec4f(1.0, 0.5, 1.0, 0.5));
      w = clamp(0.5 + 4.0 * (ec - em), 0.0, 1.0);
    }
    f = mix(f, fm, w);
    let mva = dec(textureSampleLevel(va, smp, ua, 0.0));
    let mvb = dec(textureSampleLevel(vb, smp, ub, 0.0));
    v = mix(v, blendV(mva, mvb, occ(ma), occ(mb), t), w);
  }
  textureStore(fo, p, f);
  textureStore(vo, p, v);
}`;

function contrastWGSL(rho, amount) {
  return INTERP_WGSL.replace(
    '@group(0) @binding(7) var vo: texture_storage_3d<rgba16float, write>;',
    `@group(0) @binding(7) var vo: texture_storage_3d<rgba16float, write>;
@group(0) @binding(8) var fm: texture_3d<f32>;
fn keepC(x: vec4f, mu: vec4f, t: f32, amt: f32) -> vec4f {
  let rho = vec4f(${rho.map((r) => r.toFixed(3)).join(',')});
  let s = (1.0 - t) * (1.0 - t) + t * t;
  let g = inverseSqrt(s + 2.0 * rho * t * (1.0 - t));
  return clamp(mu + (x - mu) * mix(vec4f(1.0), g, amt), vec4f(0.0), vec4f(1.0));
}

fn sharp(uvw: vec3f) -> vec3f {
  let c = uvw * u.dims - 0.5; let i = floor(c); let f = clamp((c - i - 0.5) * 2.5 + 0.5, vec3f(0.0), vec3f(1.0));
  return (i + f + 0.5) / u.dims;
}`,
  )
    .replace('textureSampleLevel(fa, smp, ua, 0.0)', 'textureSampleLevel(fa, smp, sharp(ua), 0.0)')
    .replace('textureSampleLevel(fb, smp, ub, 0.0)', 'textureSampleLevel(fb, smp, sharp(ub), 0.0)')
    .replace(
      'var f = blendF(a, b, t);',
      `let mu = textureLoad(fm, p, 0);
  var f = keepC(blendF(a, b, t), mu, t, ${amount.toFixed(3)});`,
    )
    .replace('let fm = blendF(ma, mb, t);', `let fmv = keepC(blendF(ma, mb, t), mu, t, ${(amount * 0.85).toFixed(3)});`)
    .replace('f = mix(f, fm, w);', 'f = mix(f, fmv, w);');
}

function seamWGSL(code, rho, hasMean) {
  return code
    .replace(
      '@compute @workgroup_size(4, 4, 4)',
      `@group(0) @binding(9) var sa: texture_3d<f32>;
@group(0) @binding(10) var sv: texture_3d<f32>;
${hasMean ? '' : '@group(0) @binding(8) var fm: texture_3d<f32>;'}
fn h4(x: vec4f) -> vec4f { return vec4f(unpack2x16float(pack2x16float(x.xy)), unpack2x16float(pack2x16float(x.zw))); }
@compute @workgroup_size(4, 4, 4)`,
    )
    .replace(
      /textureStore\(fo, p, f\);\s*textureStore\(vo, p, v\);/,
      `{
    let qf = unpack4x8unorm(pack4x8unorm(f)); let qv = h4(v);
    let kf = textureLoad(sa, p, 0); let kv = textureLoad(sv, p, 0);
    let sw = u.pad1 > 0.5;
    let a = select(kf, qf, sw); let b = select(qf, kf, sw); let u0 = select(kv, qv, sw); let u1 = select(qv, kv, sw);
    let mu = textureLoad(fm, p, 0); let w = u.pad0;
    let rho = vec4f(${rho.map((r) => r.toFixed(3)).join(',')});
    let g = inverseSqrt((1.0 - w) * (1.0 - w) + w * w + 2.0 * rho * w * (1.0 - w));
    var x = mix(a, b, w);
    let wa = (1.0 - w) * (a.x + 0.02); let wb = w * (b.x + 0.02);
    x.y = (a.y * wa + b.y * wb) / (wa + wb);
    let m = vec4f(mu.x, select(x.y, mu.y, mu.x > 0.01), mu.z, mu.w);
    textureStore(fo, p, clamp(m + (x - m) * g, vec4f(0.0), vec4f(1.0)));
    let oa = (1.0 - w) * (max(a.x, a.z) + 0.01); let ob = w * (max(b.x, b.z) + 0.01);
    textureStore(vo, p, vec4f((u0.xyz * oa + u1.xyz * ob) / (oa + ob), mix(u0.w, u1.w, w)));
  }`,
    );
}
const SEAM2_WGSL = /* wgsl */ `
@group(0) @binding(0) var<uniform> w4: vec4f;
@group(0) @binding(1) var sa: texture_2d<f32>;
@group(0) @binding(2) var sb: texture_2d<f32>;
@group(0) @binding(3) var so: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(sa))) { return; }
  let p = vec2i(id.xy); let a = textureLoad(sa, p, 0); let b = textureLoad(sb, p, 0);
  var o = mix(a, b, w4.x);
  if (a.x < -50.0 || b.x < -50.0) { o = select(a, b, w4.x >= 0.5); }
  textureStore(so, p, o);
}`;

async function gunzip(u8) {
  if (isCoded(u8)) return unpackLiquid(u8);
  if (u8.length < 2 || u8[0] !== 0x1f || u8[1] !== 0x8b) return u8;
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
function resolveUrl(url) {
  const base = typeof location !== 'undefined' ? location.href : import.meta.url;
  let s = url == null ? './' : String(url);
  const b = url == null ? import.meta.url : base;
  if (!/\.json($|\?)/.test(s) && !s.endsWith('/')) s += '/';
  const u = new URL(/\.json($|\?)/.test(s) ? s : s + 'manifest.json', b);
  return u;
}

const _f = new Float32Array(1),
  _u = new Uint32Array(_f.buffer);
function toHalf(v) {
  _f[0] = v;
  const x = _u[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112,
    m = x & 0x7fffff;
  if (e <= 0) {
    if (e < -10) return s;
    return s | (((m | 0x800000) + (1 << (13 - e))) >> (14 - e));
  }
  if (e >= 31) return s | 0x7bff;
  return s + (e << 10) + ((m + 0x1000) >> 13);
}
function toHalfArray(f) {
  const o = new Uint16Array(f.length);
  for (let i = 0; i < f.length; i++) o[i] = toHalf(f[i]);
  return o;
}

async function makePipe(device, code, label) {
  const module = device.createShaderModule({ code, label });
  return device.createComputePipelineAsync({ label, layout: 'auto', compute: { module, entryPoint: 'main' } });
}
function bindGroup(device, pipe, list) {
  return device.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: list
      .map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r }))
      .filter((e) => e.resource),
  });
}
function makeBuffer(device, data, usage, label) {
  const size = Math.max(256, Math.ceil((typeof data === 'number' ? data : data.byteLength) / 16) * 16);
  const b = device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC, label });
  if (typeof data !== 'number' && data.byteLength)
    device.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength & ~3);
  return b;
}

const UHEAD = `struct U { alpha: f32, dt: f32, advect: f32, velScale: f32, dims: vec3f, dx: f32, wScale: f32, mode: f32, n0: f32, n1: f32, ex: vec4f };`;

const decodeWGSL = (half) => /* wgsl */ `
struct D {
  dims: vec3u, nb: u32, bd: vec3u, nch: u32, cd: vec3u, toff: u32, voff: u32, vscale: f32, inv: f32, pad: f32
};
@group(0) @binding(0) var<uniform> d: D;
@group(0) @binding(1) var<storage, read> tab: array<u32>;
@group(0) @binding(2) var<storage, read> blk: array<u32>;
@group(0) @binding(3) var<storage, read> lut: array<f32>;
@group(0) @binding(4) var<storage, read> vel: array<u32>;
@group(0) @binding(5) var fo: texture_storage_3d<rgba8unorm, write>;
@group(0) @binding(6) var vo: texture_storage_3d<rgba16float, write>;
fn byteAt(i: u32) -> u32 { return (blk[i >> 2u] >> ((i & 3u) * 8u)) & 255u; }
fn hw(i: u32) -> f32 { return clamp((f32(i) - 0.5) * 0.5, 0.0, 1.0); }
fn chan(c: u32, b: u32, l: vec3u) -> f32 {
  var e = tab[c * d.nb + b];
  if ((e >> 30u) == 3u) { e = tab[d.toff + (e & 0x3fffffffu)]; }
  let m = e >> 30u; let p = e & 0x3fffffffu; let L = c * 256u;
  if (m == 0u) { return lut[L + p]; }
  if (m == 1u) { return lut[L + byteAt(p * 8u + l.x + l.y * 4u + l.z * 16u)]; }
  let w0 = blk[p * 2u]; let w1 = blk[p * 2u + 1u];
  let u = hw(l.x); let v = hw(l.y); let w = hw(l.z);
  let a = mix(mix(lut[L + (w0 & 255u)], lut[L + ((w0 >> 8u) & 255u)], u), mix(lut[L + ((w0 >> 16u) & 255u)], lut[L + (w0 >> 24u)], u), v);
  let bb = mix(mix(lut[L + (w1 & 255u)], lut[L + ((w1 >> 8u) & 255u)], u), mix(lut[L + ((w1 >> 16u) & 255u)], lut[L + (w1 >> 24u)], u), v);
  return mix(a, bb, w);
}
fn vat(i: vec3i) -> vec3f {
  let q = vec3u(clamp(i, vec3i(0), vec3i(d.cd) - 1));
  return unpack4x8snorm(vel[d.voff + q.x + d.cd.x * (q.y + d.cd.y * q.z)]).xyz;
}
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= d.dims)) { return; }
  let g = id >> vec3u(2u); let l = id & vec3u(3u);
  let b = g.x + d.bd.x * (g.y + d.bd.y * g.z);
  textureStore(fo, vec3i(id), vec4f(chan(0u, b, l), chan(1u, b, l), chan(2u, b, l), chan(3u, b, l)));
  ${
    half
      ? `  if (any((id & vec3u(1u)) != vec3u(0u))) { return; }
  var w = 0.0;
  if (d.nch > 4u) { for (var k = 0u; k < 8u; k++) { w += chan(4u, b, l + vec3u(k & 1u, (k >> 1u) & 1u, k >> 2u)); } w *= 0.125; }
  let c = (vec3f(id) + 1.0) * d.inv - 0.5;`
      : `  var w = 0.0;
  if (d.nch > 4u) { w = chan(4u, b, l); }
  let c = (vec3f(id) + 0.5) * d.inv - 0.5;`
  }
  let i = vec3i(floor(c)); let f = c - floor(c);
  let v = mix(mix(mix(vat(i), vat(i + vec3i(1, 0, 0)), f.x), mix(vat(i + vec3i(0, 1, 0)), vat(i + vec3i(1, 1, 0)), f.x), f.y),
    mix(mix(vat(i + vec3i(0, 0, 1)), vat(i + vec3i(1, 0, 1)), f.x), mix(vat(i + vec3i(0, 1, 1)), vat(i + vec3i(1, 1, 1)), f.x), f.y), f.z);
  textureStore(vo, vec3i(id)${half ? ' >> vec3u(1u)' : ''}, vec4f(v * d.vscale, w));
}`;

function halfVel(code, dims, vd) {
  const s = dims.map((d, i) => (d / (2 * vd[i])).toFixed(7)).join(',');
  const even = 'all((id & vec3u(1u)) == vec3u(0u))';
  return code
    .replace(
      /textureSampleLevel\((v[ab]), smp, (\w+), 0\.0\)/g,
      (_, t, c) => `textureSampleLevel(${t}, smp, ${c} * vec3f(${s}), 0.0)`,
    )
    .replace('textureStore(vo, p, v);', `if (${even}) { textureStore(vo, p >> vec3u(1u), v); }`)
    .replace('textureLoad(sv, p, 0)', 'textureLoad(sv, p >> vec3u(1u), 0)')
    .replace(/textureStore\(vo, p, (vec4f.*)\);/, (_, x) => `if (${even}) { textureStore(vo, p >> vec3u(1u), ${x}); }`);
}

const ACC_WGSL = (last, n) => /* wgsl */ `
@group(0) @binding(0) var fi: texture_3d<f32>;
@group(0) @binding(1) var<storage, read_write> acc: array<vec4f>;
${last ? '@group(0) @binding(2) var mo: texture_storage_3d<rgba8unorm, write>;' : ''}
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let d = textureDimensions(fi);
  if (any(id >= d)) { return; }
  let i = id.x + d.x * (id.y + d.y * id.z);
  let f = textureLoad(fi, vec3i(id), 0);
  let s = acc[i] + vec4f(f.x, f.y * f.x, f.z, f.w);
  ${last ? `textureStore(mo, vec3i(id), vec4f(s.x / ${n}.0, s.y / max(s.x, 1e-4), s.z / ${n}.0, s.w / ${n}.0));` : 'acc[i] = s;'}
}`;

const PSURF_WGSL =
  UHEAD +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> S: array<vec2u>;
@group(0) @binding(2) var so: texture_storage_2d<rgba16float, write>;
fn ld(i: u32) -> vec4f { let s = S[i]; return vec4f(unpack2x16float(s.x), unpack2x16float(s.y)); }
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let dims = textureDimensions(so);
  if (any(id.xy >= dims)) { return; }
  let n = dims.x * dims.y; let i = u32(u.ex.y) * n + id.x + id.y * dims.x;
  let a = ld(i); var b = a;
  if (u.ex.x > 0.0) { b = ld(i + n); }
  var o = mix(a, b, u.ex.x);
  if (a.x < -50.0 || b.x < -50.0) { o = select(a, b, u.ex.x >= 0.5); }
  textureStore(so, vec2i(id.xy), o);
}`;

const knotAccess = (lay) =>
  lay
    ? /* wgsl */ `
@group(0) @binding(1) var<storage, read> kn: array<vec2u>;
struct Kn { p: vec3f, a: f32, f: f32, mode: bool, last: bool, cls: bool, first: bool };
fn bits(k: vec2u, o: u32, n: u32) -> u32 {
  var v: u32;
  if (o >= 32u) { v = k.y >> (o - 32u); } else if (o + n <= 32u) { v = k.x >> o; } else { v = (k.x >> o) | (k.y << (32u - o)); }
  return v & ((1u << n) - 1u);
}
fn K(i: u32) -> Kn {
  let k = kn[i]; var r: Kn;
  let x = bits(k, 0u, ${lay.x}u); let y = bits(k, ${lay.x}u, ${lay.y}u); let z = bits(k, ${lay.x + lay.y}u, ${lay.z}u);
  r.p = ORG + vec3f(f32(x), f32(y), f32(z)) * STEP;
  var o = ${lay.x + lay.y + lay.z}u;
  r.f = f32(bits(k, o, ${lay.f}u)); o += ${lay.f}u;
  r.a = f32(bits(k, o, ${lay.a}u)) / AMAX; o += ${lay.a}u;
  let fl = bits(k, o, 4u);
  r.mode = (fl & 1u) != 0u; r.last = (fl & 2u) != 0u; r.cls = (fl & 4u) != 0u; r.first = (fl & 8u) != 0u;
  return r;
}

fn past(i: u32, f: f32) -> bool { let k = kn[i]; return f32(bits(k, ${lay.x + lay.y + lay.z}u, ${lay.f}u)) <= f && (bits(k, ${lay.x + lay.y + lay.z + lay.f + lay.a + 1}u, 1u) == 0u); }`
    : /* wgsl */ `
@group(0) @binding(1) var<storage, read> kn: array<vec4u>;
struct Kn { p: vec3f, a: f32, f: f32, mode: bool, last: bool, cls: bool, first: bool };
fn K(i: u32) -> Kn {
  let k = kn[i]; var r: Kn;
  r.p = ORG + vec3f(f32(k.x & 65535u), f32(k.x >> 16u), f32(k.y & 65535u)) * STEP;
  r.a = f32((k.y >> 16u) & 255u) / AMAX; r.mode = (k.y >> 24u) == 1u;
  r.f = f32(k.z & 65535u); r.last = ((k.z >> 16u) & 1u) == 1u; r.cls = ((k.z >> 17u) & 1u) == 1u;
  r.first = ((k.z >> 18u) & 1u) == 1u;
  return r;
}
fn past(i: u32, f: f32) -> bool { let k = kn[i].z; return f32(k & 65535u) <= f && ((k >> 16u) & 1u) == 0u; }`;

const trackWGSL = (T, fps, LP, lay) =>
  UHEAD +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(2) var<storage, read> act: array<vec2u>;
@group(0) @binding(3) var<storage, read_write> dst: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> scl: array<f32>;
const POOLK = ${((T.poolSpacing || T.spacing) / T.spacing).toFixed(4)};
const ORG = vec3f(${T.origin.map((v) => v.toFixed(7)).join(',')});
const STEP = ${T.step.toExponential(8)};
const AMAX = ${(T.alevels - 1).toFixed(1)};
const GQ = ${(0.5 * T.gq * T.step).toExponential(8)};
const FPS = ${(+fps).toFixed(4)};
${knotAccess(lay)}
fn segV(k0: Kn, k1: Kn, t: f32) -> vec3f {
  let d = k1.f - k0.f;
  var v = (k1.p - k0.p) / d;
  if (k0.mode) { v.y += GQ * d * (1.0 - 2.0 * t); }
  return v;
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x + id.y * 65535u * 64u;
  if (i >= u32(u.n0)) { return; }
  let e = act[i];
  var q = e.x >> 1u;
  let fr = u.ex.z${LP ? ` + ${LP.start}.0 + select(0.0, ${LP.period}.0, (e.x & 1u) == 1u)` : ''};
  var k1 = K(q + 1u);
  for (var s = 0; s < 16; s++) { if (k1.f > fr || k1.last) { break; } q++; k1 = K(q + 1u); }
  let k0 = K(q);
  let d = k1.f - k0.f;
  let t = clamp((fr - k0.f) / d, 0.0, 1.0);
  var p = mix(k0.p, k1.p, t);
  var v = (k1.p - k0.p) / d;
  if (k0.mode) { let g = GQ * d * d; p.y += g * t * (1.0 - t); v.y += g * (1.0 - 2.0 * t) / d; }
  if (t < 0.5 && !k0.first) { v += (segV(K(q - 1u), k0, 1.0) - segV(k0, k1, 0.0)) * (0.5 - t); }
  if (t >= 0.5 && !k1.last) { v += (segV(k1, K(q + 2u), 0.0) - segV(k0, k1, 1.0)) * (t - 0.5); }
  dst[i * 2u] = vec4f(p, mix(k0.a, k1.a, t));
  dst[i * 2u + 1u] = vec4f(v * FPS, bitcast<f32>(e.y));
  scl[i] = select(1.0, POOLK, k0.cls);
}`;

const CHUNK = 256;
const spanWGSL = (T, LP, lay, sl, nsp) =>
  UHEAD +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(2) var<storage, read_write> act: array<vec2u>;
@group(0) @binding(3) var<storage, read> tab: array<vec2u>;
const ORG = vec3f(0.0); const STEP = 1.0; const AMAX = 1.0;
${knotAccess(lay)}
struct Sp { q: u32, a: u32, n: u32, id: u32 };
${
  sl
    ? `@group(0) @binding(4) var<storage, read> spn: array<vec2u>;
fn S(i: u32) -> Sp {
  let k = spn[i];
  return Sp(bits(k, 0u, ${sl.q}u), bits(k, ${sl.q}u, ${sl.a}u), bits(k, ${sl.q + sl.a}u, ${sl.n}u), bitcast<u32>(f32(bits(k, ${sl.q + sl.a + sl.n}u, ${sl.id}u))));
}`
    : `@group(0) @binding(4) var<storage, read> spn: array<vec4u>;
fn S(i: u32) -> Sp { let k = spn[i]; return Sp(k.x, k.y, k.z, k.w); }`
}
var<workgroup> scan: array<u32, ${CHUNK}>;
@compute @workgroup_size(${CHUNK})
fn main(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_index) li: u32) {
  let c = wg.x + wg.y * nw.x; let nc = u32(u.ex.x);
  let e = tab[u32(u.ex.y) + min(c, nc - 1u)];
  let k = u32(u.ex.z);
  let i = e.x * ${CHUNK}u + li;
  var s = Sp(0u, 0u, 0u, 0u);
  if (c < nc && i < ${nsp}u) { s = S(i); }
  let live = select(0u, 1u, k >= s.a && k < s.a + s.n);
  scan[li] = live; workgroupBarrier();
  for (var d = 1u; d < ${CHUNK}u; d <<= 1u) {
    var v = 0u; if (li >= d) { v = scan[li - d]; }
    workgroupBarrier(); scan[li] += v; workgroupBarrier();
  }
  if (live == 0u) { return; }
  let tl = s.q & 1u; var q = s.q >> 1u;
  let fr = f32(k * ${T.bin}u${LP ? ' + ' + LP.start + 'u + tl * ' + LP.period + 'u' : ''});
  while (past(q + 1u, fr)) { q++; }
  act[e.y + scan[li] - 1u] = vec2u(q * 2u + tl, s.id);
}`;

function findKeyIdx(keys, f) {
  let lo = 0,
    hi = keys.length - 1;
  if (hi <= 0) return [0, 0];
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (keys[m] <= f) lo = m;
    else hi = m;
  }
  return [lo, Math.min(1, Math.max(0, (f - keys[lo]) / (keys[lo + 1] - keys[lo])))];
}

export async function decodePackedLiquid(doc, base, opts, bytes) {
  const M = doc.pack,
    m = doc.source,
    R0 = timeRange(m);
  if (!bytes) {
    const r = await fetch(new URL(M.file, base));
    if (!r.ok) throw new Error(`liquid: ${r.status} fetching ${M.file}`);
    bytes = await r.arrayBuffer();
  }
  const blob = new Uint8Array(bytes);
  const sec = {};
  await Promise.all(
    Object.entries(M.sections).map(async ([k, [o, n]]) => {
      sec[k] = await gunzip(blob.subarray(o, o + n));
    }),
  );
  const dims = m.grid.dims;
  const grid = describeGrid(m.grid);
  const surface = describeGrid(
    m.surface || { origin: [grid.origin[0], grid.origin[2]], dx: grid.size[0], dims: [1, 1] },
  );
  const V = M.vol || { keys: [0], bricks: dims.map((d) => Math.ceil(d / 4)), chans: [] };
  const nb = V.bricks[0] * V.bricks[1] * V.bricks[2],
    nk0 = V.keys.length,
    nch = Math.max(4, V.chans.length);
  const store = new BlockStore(4 << 20),
    lut = new Float32Array(nch * 256),
    tabs = [];
  V.chans.forEach((c, ci) => {
    if (!c) return;
    lut.set(c.lut, ci * 256);
    tabs[ci] = readChannel(sec['ch' + ci], nb, nk0, store);
  });
  const VM = M.vel || { dims: [1, 1, 1], div: 1, scale: 0 };
  const vn = VM.dims[0] * VM.dims[1] * VM.dims[2];
  const vel0 = M.vel ? readVel(sec.vel, VM.dims, nk0) : new Int8Array(4);
  let drops = M.drops ? readDrops(sec.drops, M.drops) : new Float32Array(0);
  const solid = M.solid
    ? {
        grid: describeGrid({ origin: M.solid.origin, dx: M.solid.dx, dims: M.solid.dims }),
        data: readSolid(sec.solid, M.solid),
      }
    : null;
  const T = M.liquid;
  const want =
    T && opts.keepOfSource && opts.keep < 1 ? Math.min(1, opts.keep / (T.keepAir || T.keep || 1)) : opts.keep;
  const keepP = want > 0 && want < 1 ? want : 1;
  const kept = (i) => keepP >= 1 || hash32((T.ids ? D.id[i] : i) * 2 + 777) / 4294967296 < keepP;
  const last = R0.frames - 1,
    D = T ? readKnots(sec.liquid, T, last) : null;
  let wantLoop = opts.seamless ?? (opts.loop === 'seamless' ? true : opts.loop === false ? false : !!M.loop?.on);
  if (R0.frames < 12 || nk0 <= 2) wantLoop = false;
  let seam = null;
  if (wantLoop) {
    const cfg = { ...(M.loop || {}), ...(typeof wantLoop === 'object' ? wantLoop : {}) };
    const kstep = nk0 > 1 ? V.keys[1] - V.keys[0] : 1,
      B = T ? T.bin : 1;
    let align = Math.max(kstep, B);
    while (align % B || align % kstep) align++;
    let cnt = null;
    if (D) {
      cnt = new Float32Array(last + 2);
      for (let i = 0; i < D.n; i++) {
        cnt[D.f[D.off[i]]]++;
        cnt[D.f[D.off[i] + D.len[i] - 1]]--;
      }
      for (let i = 1; i <= last; i++) cnt[i] += cnt[i - 1];
    }
    let L = null;
    if (last >= 6 * align) {
      const poolY = m.poolY ?? m.stats?.poolLevel ?? 0,
        j0 = Math.min(
          V.bricks[1] - 1,
          Math.max(0, Math.ceil((poolY + 4 * m.grid.dx - m.grid.origin[1]) / (4 * m.grid.dx))),
        );
      const sig = tabs[0]
        ? loopSignature(
            tabs,
            V.chans.map((c) => c && c.lut),
            store,
            V.bricks,
            nk0,
            j0,
          )
        : null;
      L = pickLoop(last, R0.fps, V.keys, sig, cnt && ((f) => cnt[Math.min(f, last - 1)]), { ...cfg, align });
    }
    if (L) {
      seam = { start: L.start, period: L.period, overlap: L.overlap, rho: cfg.rho || [0.3, 0.3, 0.3, 0.3] };
      drops = loopDrops(drops, R0.t0, L.start / R0.fps, L.period / R0.fps);
    }
  }
  const step0 = nk0 > 1 ? V.keys[1] - V.keys[0] : 1;
  const every = Math.max(1, Math.round((opts.volEvery || 1) / step0));
  const amount = opts.contrast ?? M.contrast?.amount ?? 0;
  const useMean = ((amount > 0 && M.contrast) || seam) && nk0 > 2;
  const NM = Math.min(nk0, 16),
    meanKeys = useMean ? Array.from({ length: NM }, (_, s) => Math.floor(((s + 0.5) / NM) * nk0)) : [];
  let sel = V.keys.map((_, i) => i);
  if (every > 1) {
    sel = sel.filter((i) => i % every === 0 || i === nk0 - 1);
  }
  const keys = sel.map((i) => V.keys[i]),
    nk = sel.length;
  const gpuKeys = [...sel, ...meanKeys.filter((i) => !sel.includes(i))];
  const slotOf = new Map(gpuKeys.map((k, i) => [k, i]));
  const stat = new Uint32Array(nch * nb),
    dynList = [];
  for (let c = 0; c < nch; c++) {
    const t = tabs[c];
    if (!t) continue;
    for (let b = 0; b < nb; b++) {
      const e0 = t[b];
      let dyn = false;
      for (let k = 1; k < nk0; k++)
        if (t[k * nb + b] !== e0) {
          dyn = true;
          break;
        }
      if (dyn) {
        stat[c * nb + b] = ((3 << 30) | dynList.length) >>> 0;
        dynList.push(c * nk0 * nb + b);
      } else stat[c * nb + b] = e0;
    }
  }
  const nd = dynList.length,
    table = new Uint32Array(nch * nb + nd * gpuKeys.length);
  table.set(stat);
  gpuKeys.forEach((k, g) => {
    for (let j = 0; j < nd; j++) {
      const x = dynList[j],
        c = Math.floor(x / (nk0 * nb));
      table[nch * nb + g * nd + j] = tabs[c][k * nb + (x - c * nk0 * nb)];
    }
  });
  let blocks = store;
  if (every > 1) {
    blocks = new BlockStore(1 << 20);
    const map = new Int32Array(store.n / 8 + 1).fill(-1);
    for (let i = 0; i < table.length; i++) {
      const e = table[i],
        md = e >>> 30;
      if (md !== 1 && md !== 2) continue;
      const p = e & 0x3fffffff;
      if (map[p] < 0) map[p] = md === 1 ? blocks.full(store.buf, p * 8) : blocks.half(store.buf, p * 8);
      table[i] = ((md << 30) | map[p]) >>> 0;
    }
  }
  let velData = vel0;
  if (M.vel && every > 1) {
    velData = new Int8Array(gpuKeys.length * vn * 4);
    gpuKeys.forEach((k, g) => velData.set(vel0.subarray(k * vn * 4, (k + 1) * vn * 4), g * vn * 4));
  }
  const du = new ArrayBuffer(256 * gpuKeys.length);
  for (let k = 0; k < gpuKeys.length; k++) {
    new Uint32Array(du, k * 256, 13).set([
      ...dims,
      nb,
      ...V.bricks,
      nch,
      ...VM.dims,
      nch * nb + k * nd,
      M.vel ? k * vn : 0,
    ]);
    new Float32Array(du, k * 256 + 52, 2).set([VM.scale * 127, 1 / VM.div]);
  }
  const ns = surface.dims[0] * surface.dims[1];
  let skeys = [0],
    sdata;
  if (M.surf) {
    skeys = M.surf.keys;
    sdata = toHalfArray(readSurf(sec.surf, M.surf));
    const se = Math.max(1, Math.round((opts.volEvery || 1) / (skeys.length > 1 ? skeys[1] - skeys[0] : 1)));
    if (se > 1) {
      const pick = skeys.map((_, i) => i).filter((i) => i % se === 0 || i === skeys.length - 1),
        o = new Uint16Array(pick.length * ns * 4);
      pick.forEach((k, i) => o.set(sdata.subarray(k * ns * 4, (k + 1) * ns * 4), i * ns * 4));
      sdata = o;
      skeys = pick.map((i) => skeys[i]);
    }
  } else {
    sdata = new Uint16Array(ns * 4);
    for (let i = 0; i < sdata.length; i += 4) sdata[i] = toHalf(DRY);
  }
  let liquidMax = 0,
    lay = null,
    counts = null,
    tr = null;
  if (T) {
    const B = T.bin,
      ni = seam ? Math.floor(seam.period / B) : T.nbins;
    counts = new Uint32Array(ni);
    const spans = [];
    const off = new Int32Array(D.n).fill(-1);
    let nk2 = 0;
    for (let i = 0; i < D.n; i++) {
      if (!kept(i)) continue;
      const o = D.off[i],
        L = D.len[i],
        f0 = D.f[o],
        f1 = D.f[o + L - 1];
      let any = false;
      const add = (a, b, tl) => {
        if (b > a) {
          spans.push(i, a, b, tl);
          for (let k = a; k < b; k++) counts[k]++;
          any = true;
        }
      };
      if (seam) {
        const ob = Math.floor(seam.overlap / B),
          h = 1 + Math.floor((hash32((T.ids ? D.id[i] : i) * 2 + 12345) / 4294967296) * Math.max(1, ob - 1));
        add(Math.max(h, Math.ceil((f0 - seam.start) / B)), Math.min(ni, Math.ceil((f1 - seam.start) / B)), 0);
        add(
          Math.max(0, Math.ceil((f0 - seam.start - seam.period) / B)),
          Math.min(h, Math.ceil((f1 - seam.start - seam.period) / B)),
          1,
        );
      } else add(D.b0[i], Math.min(ni, Math.ceil(f1 / B)), 0);
      if (any) {
        off[i] = nk2;
        nk2 += L;
      }
    }
    for (let k = 0; k < ni; k++) liquidMax = Math.max(liquidMax, counts[k]);
    let mx = 0,
      my = 0,
      mz = 0,
      ma = 0,
      mf = 0,
      neg = 0;
    for (let q = 0; q < T.knots; q++) {
      const x = D.pos[q * 3],
        y = D.pos[q * 3 + 1],
        z = D.pos[q * 3 + 2];
      neg |= x | y | z | D.f[q];
      if (x > mx) mx = x;
      if (y > my) my = y;
      if (z > mz) mz = z;
      if (D.aer[q] > ma) ma = D.aer[q];
      if (D.f[q] > mf) mf = D.f[q];
    }
    const nbts = (v) => Math.max(1, 32 - Math.clz32(v));
    lay = { x: nbts(mx), y: nbts(my), z: nbts(mz), f: nbts(mf), a: nbts(ma) };
    if (
      neg < 0 ||
      lay.x + lay.y + lay.z + lay.f + lay.a + 4 > 64 ||
      Object.values(lay).some((n) => n > 24) ||
      opts.wideKnots
    )
      lay = null;
    const kn = new Uint32Array(Math.max(1, nk2) * (lay ? 2 : 4));
    const wid = lay ? [lay.x, lay.y, lay.z, lay.f, lay.a, 4] : [],
      val = new Int32Array(6);
    for (let i = 0; i < D.n; i++) {
      if (off[i] < 0) continue;
      const L = D.len[i];
      for (let j = 0; j < L; j++) {
        const q = D.off[i] + j,
          w = off[i] + j,
          x = D.pos[q * 3],
          y = D.pos[q * 3 + 1],
          z = D.pos[q * 3 + 2];
        if (lay) {
          val[0] = x;
          val[1] = y;
          val[2] = z;
          val[3] = D.f[q];
          val[4] = D.aer[q];
          val[5] = (D.mode[q] ? 1 : 0) | (j === L - 1 ? 2 : 0) | (D.cls[i] ? 4 : 0) | (j === 0 ? 8 : 0);
          let lo = 0,
            hi = 0,
            o = 0;
          for (let c = 0; c < 6; c++) {
            const v = val[c],
              n = wid[c];
            if (o >= 32) hi |= v << (o - 32);
            else {
              lo |= v << o;
              if (o + n > 32) hi |= v >>> (32 - o);
            }
            o += n;
          }
          kn[w * 2] = lo;
          kn[w * 2 + 1] = hi;
        } else {
          kn[w * 4] = (x & 65535) | (y << 16);
          kn[w * 4 + 1] = (z & 65535) | (D.aer[q] << 16) | (D.mode[q] << 24);
          kn[w * 4 + 2] = D.f[q] | ((j === L - 1 ? 1 : 0) << 16) | (D.cls[i] << 17) | ((j === 0 ? 1 : 0) << 18);
        }
      }
    }
    const ids = new Uint32Array(D.id.buffer, D.id.byteOffset, D.id.length);
    const nsp0 = spans.length / 4;
    let pc = new Uint32Array(Math.max(1, nsp0 + (nsp0 >> 3)) * 4),
      nsp = 0,
      maxN = 1,
      maxId = 0,
      idOk = true;
    const push = (q, a, n, id) => {
      if (nsp * 4 === pc.length) {
        const g = new Uint32Array(pc.length * 2);
        g.set(pc);
        pc = g;
      }
      const w = nsp++ * 4;
      pc[w] = q;
      pc[w + 1] = a;
      pc[w + 2] = n;
      pc[w + 3] = id;
      if (n > maxN) maxN = n;
    };
    for (let s = 0; s < nsp0 * 4; s += 4) {
      const i = spans[s],
        a = spans[s + 1],
        b = spans[s + 2],
        tl = spans[s + 3],
        o = D.off[i],
        e = o + D.len[i] - 1,
        sh = off[i] - o;
      const base = seam ? seam.start + (tl ? seam.period : 0) : 0,
        id = D.id[i];
      if (!(id >= 0 && id < 16777216 && id === Math.floor(id))) idOk = false;
      else if (id > maxId) maxId = id;
      let q = o;
      while (q + 1 < e && D.f[q + 1] <= base + a * B) q++;
      let q0 = q,
        a0 = a;
      for (let k = a + 1; k < b; k++) {
        const fr = base + k * B;
        while (q + 1 < e && D.f[q + 1] <= fr) q++;
        if (q - q0 > 24) {
          push((q0 + sh) * 2 + tl, a0, k - a0, ids[i]);
          q0 = q;
          a0 = k;
        }
      }
      push((q0 + sh) * 2 + tl, a0, b - a0, ids[i]);
    }
    let sl = { q: nbts(nk2 * 2 + 1), a: nbts(ni), n: nbts(maxN), id: nbts(maxId) };
    if (!idOk || sl.q + sl.a + sl.n + sl.id > 64 || Object.values(sl).some((n) => n > 30) || opts.wideKnots) sl = null;
    let spData = pc.subarray(0, nsp * 4);
    if (sl) {
      spData = new Uint32Array(Math.max(1, nsp) * 2);
      const pf = new Float32Array(pc.buffer),
        sw = [sl.q, sl.a, sl.n, sl.id];
      for (let s = 0; s < nsp; s++) {
        let lo = 0,
          hi = 0,
          o = 0;
        for (let c = 0; c < 4; c++) {
          const v = c === 3 ? pf[s * 4 + 3] : pc[s * 4 + c],
            n = sw[c];
          if (o >= 32) hi |= v << (o - 32);
          else {
            lo |= v << o;
            if (o + n > 32) hi |= v >>> (32 - o);
          }
          o += n;
        }
        spData[s * 2] = lo;
        spData[s * 2 + 1] = hi;
      }
    }
    const nch2 = Math.ceil(nsp / CHUNK),
      perK = new Uint32Array(ni + 1),
      cc = new Uint16Array(ni);
    let pairs = new Uint32Array(1 << 16),
      np = 0;
    for (let c = 0; c < nch2; c++) {
      let lo = ni,
        hi = 0;
      for (let s = c * CHUNK, e = Math.min(nsp, s + CHUNK); s < e; s++) {
        const a = pc[s * 4 + 1],
          b = a + pc[s * 4 + 2];
        if (a < lo) lo = a;
        if (b > hi) hi = b;
        for (let k = a; k < b; k++) cc[k]++;
      }
      for (let k = lo; k < hi; k++)
        if (cc[k]) {
          if (np * 2 === pairs.length) {
            const g = new Uint32Array(pairs.length * 2);
            g.set(pairs);
            pairs = g;
          }
          pairs[np * 2] = k;
          pairs[np * 2 + 1] = c * 512 + cc[k];
          np++;
          perK[k + 1]++;
          cc[k] = 0;
        }
    }
    for (let k = 0; k < ni; k++) perK[k + 1] += perK[k];
    const tab = new Uint32Array(Math.max(1, np) * 2),
      fillK = perK.slice(0, ni),
      run = new Uint32Array(ni);
    for (let j = 0; j < np; j++) {
      const k = pairs[j * 2],
        v = pairs[j * 2 + 1],
        w = fillK[k]++ * 2;
      tab[w] = v >>> 9;
      tab[w + 1] = run[k];
      run[k] += v & 511;
    }
    tr = { kn, tab, spData, perK, listCode: liquidMax ? spanWGSL(T, seam, lay, sl, nsp) : null };
  }
  return {
    lut,
    solid,
    keepP,
    seam,
    amount,
    useMean,
    NM,
    meanKeys,
    keys,
    nk,
    slotOf,
    table,
    storeN: store.n,
    blk: blocks.buf.subarray(0, blocks.n),
    velData,
    du,
    skeys,
    sdata,
    liquidMax,
    lay,
    counts,
    tr,
    dropData: sortDrops(drops),
  };
}

async function loadPackedLiquid(device, doc, base, opts, pre) {
  const M = doc.pack,
    m = doc.source,
    R0 = timeRange(m),
    S = M.scales,
    T = M.liquid;
  const {
    lut,
    solid,
    keepP,
    seam,
    amount,
    useMean,
    NM,
    meanKeys,
    keys,
    nk,
    slotOf,
    table,
    storeN,
    blk,
    velData,
    du,
    skeys,
    sdata,
    liquidMax,
    lay,
    counts,
    tr,
    dropData,
  } = pre || (await decodePackedLiquid(doc, base, opts));
  const owned = [];
  const own = (x) => (owned.push(x), x);
  const SB = GPUBufferUsage.STORAGE,
    UB = GPUBufferUsage.UNIFORM;
  const dims = m.grid.dims,
    nvox = dims[0] * dims[1] * dims[2];
  const grid = describeGrid(m.grid);
  const surface = describeGrid(
    m.surface || { origin: [grid.origin[0], grid.origin[2]], dx: grid.size[0], dims: [1, 1] },
  );
  const TU = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC;
  const t3 = (format, label) => own(device.createTexture({ label, size: dims, dimension: '3d', format, usage: TU }));
  const half = !!opts.halfVel,
    vdims = half ? dims.map((d) => Math.ceil(d / 2)) : dims;
  const tv = (label) =>
    own(device.createTexture({ label, size: vdims, dimension: '3d', format: 'rgba16float', usage: TU }));
  const t2 = (label) => own(device.createTexture({ label, size: surface.dims, format: 'rgba16float', usage: TU }));
  const wg = [Math.ceil(dims[0] / 4), Math.ceil(dims[1] / 4), Math.ceil(dims[2] / 4)],
    wg2 = [Math.ceil(surface.dims[0] / 8), Math.ceil(surface.dims[1] / 8)];
  const limit = device.limits.maxStorageBufferBindingSize;
  if (storeN > limit || table.byteLength > limit)
    throw new Error(
      `liquid: packed volume needs ${storeN} bytes in one buffer; request a larger maxStorageBufferBindingSize`,
    );
  const bTab = own(makeBuffer(device, table, SB, 'liquid.table')),
    bBlk = own(makeBuffer(device, blk, SB, 'liquid.blocks'));
  const bLut = own(makeBuffer(device, lut, SB, 'liquid.lut')),
    bVel = own(makeBuffer(device, velData, SB, 'liquid.vel'));
  const bDU = own(makeBuffer(device, new Uint8Array(du), UB, 'liquid.du'));
  const ro = { buffer: { type: 'read-only-storage' } };
  const dLayout = device.createBindGroupLayout({
    entries: [
      { buffer: { hasDynamicOffset: true } },
      ro,
      ro,
      ro,
      ro,
      { storageTexture: { format: 'rgba8unorm', viewDimension: '3d' } },
      { storageTexture: { format: 'rgba16float', viewDimension: '3d' } },
    ].map((e, binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, ...e })),
  });
  const pD = await device.createComputePipelineAsync({
    label: 'liquid.decode',
    layout: device.createPipelineLayout({ bindGroupLayouts: [dLayout] }),
    compute: { module: device.createShaderModule({ code: decodeWGSL(half) }), entryPoint: 'main' },
  });
  const K = [0, 1].map((n) => {
    const f = t3('rgba8unorm', 'liquid.key'),
      v = tv('liquid.keyvel');
    const fv = f.createView(),
      vv = v.createView();
    const g = device.createBindGroup({
      layout: dLayout,
      entries: [
        { buffer: bDU, size: 64 },
        { buffer: bTab },
        { buffer: bBlk },
        { buffer: bLut },
        { buffer: bVel },
        fv,
        vv,
      ].map((resource, binding) => ({ binding, resource })),
    });
    return { n, f, v, fv, vv, g, at: -1 };
  });
  const decode = (pass, k, i) => {
    k.at = i;
    pass.setBindGroup(0, k.g, [i * 256]);
    pass.dispatchWorkgroups(...wg);
  };
  let mean = null,
    interpWGSL = null;
  if (useMean) {
    const acc = device.createBuffer({ size: nvox * 16, usage: SB });
    mean = t3('rgba8unorm', 'liquid.mean').createView();
    const [pa, pb] = await Promise.all([
      makePipe(device, ACC_WGSL(false, NM), 'liquid.acc'),
      makePipe(device, ACC_WGSL(true, NM), 'liquid.mean'),
    ]);
    const ga = bindGroup(device, pa, [K[0].fv, acc]),
      gb = bindGroup(device, pb, [K[0].fv, acc, mean]);
    const e = device.createCommandEncoder(),
      pass = e.beginComputePass();
    meanKeys.forEach((k, s) => {
      pass.setPipeline(pD);
      decode(pass, K[0], slotOf.get(k));
      pass.setPipeline(s === NM - 1 ? pb : pa);
      pass.setBindGroup(0, s === NM - 1 ? gb : ga);
      pass.dispatchWorkgroups(...wg);
    });
    pass.end();
    device.queue.submit([e.finish()]);
    device.queue.onSubmittedWorkDone().then(() => acc.destroy());
    if (amount > 0 && M.contrast) interpWGSL = contrastWGSL(M.contrast.rho, amount);
  }
  const bS = own(makeBuffer(device, sdata, SB, 'liquid.surfkeys'));
  let parts = null,
    lister = null;
  if (T) {
    const { kn, tab, spData, perK, listCode } = tr;
    const bK = own(makeBuffer(device, kn, SB, 'liquid.knots')),
      bA = own(makeBuffer(device, Math.max(1, liquidMax) * 8, SB, 'liquid.active'));
    parts = [bK, bA];
    if (liquidMax)
      lister = {
        code: listCode,
        bufs: [
          bK,
          bA,
          own(makeBuffer(device, tab, SB, 'liquid.chunks')),
          own(makeBuffer(device, spData, SB, 'liquid.spans')),
        ],
        perK,
        cur: -1,
        u: new Float32Array(16),
      };
  }
  const R = seam
    ? { ...R0, frames: seam.period + 1, t1: R0.t0 + seam.period / R0.fps, duration: seam.period / R0.fps }
    : R0;
  const tField = t3('rgba8unorm', 'liquid.field'),
    tVel = tv('liquid.vel'),
    tSurf = t2('liquid.surf');
  const vField = tField.createView(),
    vVel = tVel.createView(),
    vSurf = tSurf.createView();
  const sampler = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
    addressModeW: 'clamp-to-edge',
  });
  const dropCount = (dropData.length / 12) | 0;
  const liquid = own(makeBuffer(device, Math.max(1, liquidMax) * 32, SB | GPUBufferUsage.VERTEX, 'liquid.particles'));
  const liquidScale = own(
    makeBuffer(device, new Float32Array(Math.max(1, liquidMax)).fill(1), SB | GPUBufferUsage.VERTEX, 'liquid.scale'),
  );
  const spacing = T ? T.spacing * Math.cbrt(1 / keepP) : m.grid.dx * 0.5;
  const fit = (c) => (half ? halfVel(c, dims, vdims) : c);
  const [pI, pS, pP, p3, p2, pL] = await Promise.all([
    makePipe(device, fit(interpWGSL || INTERP_WGSL), 'liquid.interp'),
    makePipe(device, PSURF_WGSL, 'liquid.surf'),
    liquidMax ? makePipe(device, trackWGSL(T, R0.fps, seam, lay), 'liquid.particles') : null,
    seam ? makePipe(device, fit(seamWGSL(interpWGSL || INTERP_WGSL, seam.rho, !!interpWGSL)), 'liquid.seam') : null,
    seam ? makePipe(device, SEAM2_WGSL, 'liquid.seam2') : null,
    lister ? makePipe(device, lister.code, 'liquid.list') : null,
  ]);
  const U = new Float32Array(16),
    mode = opts.adaptive ?? 1;
  const stage = (f, v, s) => ({ buf: own(makeBuffer(device, 64, UB, 'liquid.u')), f, v, s, g: [], gs: null });
  const main = stage(vField, vVel, vSurf);
  main.gp = pP ? bindGroup(device, pP, [main.buf, ...parts, liquid, liquidScale]) : null;
  if (lister) {
    lister.buf = own(makeBuffer(device, 64, UB, 'liquid.u'));
    lister.g = bindGroup(device, pL, [lister.buf, ...lister.bufs]);
  }
  let sm = null;
  if (seam) {
    const A = stage(t3('rgba8unorm', 'liquid.seam').createView(), null, null),
      Bs = stage(vField, vVel, null);
    const sA = t2('liquid.seams').createView(),
      sB = t2('liquid.seams').createView();
    const wb = own(makeBuffer(device, 16, UB, 'liquid.seamw'));
    sm = {
      A,
      B: Bs,
      wb,
      g2: bindGroup(device, p2, [wb, sA, sB, vSurf]),
      sA: bindGroup(device, pS, [A.buf, bS, sA]),
      sB: bindGroup(device, pS, [Bs.buf, bS, sB]),
      set(v) {
        A.v = v;
        A.g = [];
        Bs.g = [];
        sm.ready = true;
      },
    };
    if (!opts.lendSeam) sm.set(tv('liquid.seamvel').createView());
  }
  const setU = (X, k, n, g, n1 = n) => {
    U[0] = k.alpha;
    U[1] = k.dt;
    U[2] = api.advect;
    U[3] = 1;
    U[4] = dims[0];
    U[5] = dims[1];
    U[6] = dims[2];
    U[7] = grid.dx;
    U[8] = 1;
    U[9] = mode ? 1 : 0;
    U[10] = n;
    U[11] = n1;
    U[12] = k.sa;
    U[13] = k.si;
    U[14] = g;
    U[15] = 0;
    device.queue.writeBuffer(X.buf, 0, U);
  };
  const prepare = (encoder, f, skip) => {
    const [i, alpha] = findKeyIdx(keys, f),
      j = Math.min(i + 1, nk - 1);
    const a = K[i & 1];
    let b = K[j & 1];
    if (a === b) b = K[1 - a.n];
    if ((a.at !== i || b.at !== j) && !skip) {
      const pass = encoder.beginComputePass({ label: 'liquid.decode' });
      pass.setPipeline(pD);
      if (a.at !== i) decode(pass, a, i);
      if (b.at !== j) decode(pass, b, j);
      pass.end();
    }
    const [si, sa] = findKeyIdx(skeys, f);
    return { a, b, alpha, dt: (keys[j] - keys[i]) / R0.fps, si, sa };
  };
  const held = (f) => {
    const [i] = findKeyIdx(keys, f),
      j = Math.min(i + 1, nk - 1);
    return (K[i & 1].at === i) + (K[j & 1].at === j);
  };
  const blend = (pass, X, k, gs, fused) => {
    const g =
      X.g[k.a.n] ||
      (X.g[k.a.n] = bindGroup(device, fused ? p3 : pI, [
        X.buf,
        k.a.fv,
        k.b.fv,
        k.a.vv,
        k.b.vv,
        sampler,
        X.f,
        X.v,
        ...(fused ? [mean, sm.A.f, sm.A.v] : interpWGSL ? [mean] : []),
      ]));
    pass.setPipeline(fused ? p3 : pI);
    pass.setBindGroup(0, g);
    pass.dispatchWorkgroups(...wg);
    pass.setPipeline(pS);
    pass.setBindGroup(0, gs || (X.gs = X.gs || bindGroup(device, pS, [X.buf, bS, X.s])));
    pass.dispatchWorkgroups(...wg2);
  };
  const loop = seam ? true : (opts.loop ?? !!(m.loop || m.seamless));
  const api = {
    manifest: seam ? { ...m, frames: R.frames, sourceFrames: m.frames } : m,
    grid,
    surface,
    field: vField,
    vel: vVel,
    surf: vSurf,
    drops: null,
    textures: { field: tField, vel: tVel, surf: tSurf },
    halfVel: half,
    lend(t) {
      if (sm && !sm.ready) sm.set(t.createView());
    },
    borrow() {
      return half
        ? {
            tex: K[0].v,
            dirty() {
              K[0].at = -1;
            },
          }
        : null;
    },
    sampler,
    velScale: 1,
    sprayMax: S.sprayMax,
    mistMax: S.mistMax,
    gravity: S.gravity,
    wind: S.wind,
    scales: { ...S },
    fps: R.fps,
    frames: R.frames,
    t0: R.t0,
    t1: R.t1,
    duration: R.duration,
    loop,
    dropCount,
    dropData,
    dropStride: 12,
    liquid,
    liquidCount: 0,
    liquidMax,
    liquidStride: 8,
    liquidSpacing: spacing,
    liquidScale,
    liquidPoolSpacing: T ? (T.poolSpacing || T.spacing) * Math.cbrt(1 / keepP) : 0,
    solid: null,
    solidGrid: solid ? solid.grid : null,
    solidData: solid ? solid.data : null,
    packed: true,
    time: R.t0,
    pack: M,
    keep: keepP,
    seamless: seam ? { start: seam.start / R.fps, period: seam.period / R.fps, overlap: seam.overlap / R.fps } : null,
    advect: opts.advect ?? M.advect ?? 0.5,
    update(encoder, t, holdVolume = false) {
      const f = frameAt(R, t, loop);
      const inSeam = sm && f < seam.overlap;
      if (sm && !sm.ready && api.ready) sm.set(tv('liquid.seamvel').createView());
      const g = f,
        pk = counts ? Math.min(Math.floor(g / T.bin), counts.length - 1) : 0,
        n = counts ? counts[pk] : 0;
      const sf = seam ? seam.start + f : f;
      if (inSeam && !holdVolume) {
        const ft = sf + seam.period,
          flip = held(sf) > held(ft),
          w = f / seam.overlap;
        const k1 = prepare(encoder, flip ? sf : ft, false);
        setU(sm.A, k1, 0, 0);
        let pass = encoder.beginComputePass({ label: 'liquid.seamside' });
        blend(pass, sm.A, k1, flip ? sm.sB : sm.sA);
        pass.end();
        const k2 = prepare(encoder, flip ? ft : sf, false);
        setU(sm.B, k2, w, 0, flip ? 1 : 0);
        device.queue.writeBuffer(sm.wb, 0, new Float32Array([w, 0, 0, 0]));
        pass = encoder.beginComputePass({ label: 'liquid.seam' });
        blend(pass, sm.B, k2, flip ? sm.sA : sm.sB, true);
        pass.setPipeline(p2);
        pass.setBindGroup(0, sm.g2);
        pass.dispatchWorkgroups(...wg2);
        pass.end();
      }
      const k = prepare(encoder, sf, inSeam || holdVolume);
      setU(main, k, n, g);
      const pass = encoder.beginComputePass({ label: 'liquid.update' });
      if (!inSeam && !holdVolume) blend(pass, main, k);
      if (pL && n > 0 && lister.cur !== pk) {
        lister.cur = pk;
        const c0 = lister.perK[pk],
          nc = lister.perK[pk + 1] - c0;
        lister.u[12] = nc;
        lister.u[13] = c0;
        lister.u[14] = pk;
        device.queue.writeBuffer(lister.buf, 0, lister.u);
        pass.setPipeline(pL);
        pass.setBindGroup(0, lister.g);
        pass.dispatchWorkgroups(Math.min(nc, 65535), Math.ceil(nc / 65535));
      }
      if (pP && n > 0) {
        pass.setPipeline(pP);
        pass.setBindGroup(0, main.gp);
        const w = Math.ceil(n / 64);
        pass.dispatchWorkgroups(Math.min(w, 65535), Math.ceil(w / 65535));
      }
      pass.end();
      api.liquidCount = n;
      api.time = R.t0 + f / R.fps;
      return api;
    },
    destroy() {
      for (const o of owned) o.destroy();
    },
  };
  const e = device.createCommandEncoder();
  api.update(e, R.t0, !!(sm && !sm.ready));
  device.queue.submit([e.finish()]);
  api.ready = true;
  return api;
}

const cpuOpts = (options) => {
  const o = {};
  for (const k of ['keepOfSource', 'keep', 'seamless', 'loop', 'volEvery', 'contrast', 'wideKnots'])
    if (options[k] !== undefined) o[k] = options[k];
  return o;
};
let early = null;

export function preloadLiquid(url, options, doc, bytes) {
  if (!canWork() || !doc?.codec || !doc.pack) return;
  const u = String(resolveUrl(url)),
    o = cpuOpts(options);
  early = {
    key: u + JSON.stringify(o),
    job: fastLater(
      './liquid-worker.js',
      { url: u, opts: o, doc, bytes },
      async () => {
        const d = structuredClone(doc);
        return { doc: d, dec: await decodePackedLiquid(d, u, o, bytes.slice(0)) };
      },
      500,
    ),
  };
}

export async function loadLiquid(device, url, options = {}) {
  const u = resolveUrl(url);
  if (canWork()) {
    const E = early;
    early = null;
    const pre = E && E.key === String(u) + JSON.stringify(cpuOpts(options)) ? await E.job : null;
    if (pre) return loadPackedLiquid(device, pre.doc, u, options, pre.dec);
  }
  const r = await fetch(u);
  if (!r.ok) throw new Error(`liquid: ${r.status} fetching ${u}`);
  const m = await r.json();
  if (!(m.codec && m.pack)) throw new Error('liquid: not a packed cache');
  return loadPackedLiquid(device, m, u, options);
}
