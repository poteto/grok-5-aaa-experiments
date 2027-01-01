import CFG from './config.js';
import { meshKey } from './mesh.js';
import { layout, field, TEX, inside, release } from './forms.js';

const REC = 5;
const F32 = new Float32Array(1),
  U32 = new Uint32Array(F32.buffer);
const f16 = (v) => {
  F32[0] = v;
  const x = U32[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | ((e << 10) + ((m + 0x1000) >> 13));
};
const h2 = (a, b) => (f16(a) | (f16(b) << 16)) >>> 0;
const u8 = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));

export function bake(M, { bold = false, gain = 1 } = {}) {
  const lim = bold ? 3.2 : 2.2,
    sites = layout(M, { bold, gain }),
    F = field(M, sites, lim);
  let nt = 0;
  for (const s of sites) nt += s.W * s.H;
  const list = [];
  for (let w = 0; w < M.nw; w++) if (F.dir[w * 3] || F.dir[w * 3 + 1] || F.dir[w * 3 + 2]) list.push(w);
  const info = {
    forms: sites.length,
    meanH: +F.mean.toFixed(3),
    meanAbsH: +F.abs.toFixed(3),
    peakH: +F.peak.toFixed(2),
    list: sites.map((s) => ({
      name: s.name,
      kind: s.kind,
      shot: s.cam ? 'cove' : 'opening',
      at: s.o,
      ext: s.ext.map((v) => +v.toFixed(2)),
      fp: +s.fp.toFixed(3),
      w: +s.w.toFixed(2),
    })),
  };
  const meta = new TextEncoder().encode(JSON.stringify(info)),
    mw = Math.ceil(meta.length / 4);
  const gpu = sites.length * REC * 4 + nt * 2;
  const U = new Uint32Array(8 + mw + gpu + list.length * 2),
    Fl = new Float32Array(U.buffer);
  U.set([0x374d5246, M.nw, sites.length, gpu, list.length, meta.length, mw, meshKey(M.g, 0)]);
  new Uint8Array(U.buffer, 32, meta.length).set(meta);
  const g0 = 8 + mw;
  let at = sites.length * REC * 2;
  sites.forEach((s, i) => {
    Fl.set(
      [...s.o, s.hw, ...s.u, s.hh, ...s.n, s.zr, s.W, s.H, at, Math.hypot(s.hw, s.hh, s.zr), ...s.dir, s.edge],
      g0 + i * REC * 4,
    );
    for (let k = 0; k < s.W * s.H; k++, at++) {
      U[g0 + at * 2] = h2(s.h[k], Math.max(-8, Math.min(8, s.gx[k])));
      U[g0 + at * 2 + 1] = (f16(Math.max(-8, Math.min(8, s.gy[k]))) | (u8(s.t[k]) << 16) | (u8(s.k[k]) << 24)) >>> 0;
    }
  });
  let o = g0 + gpu;
  const q = (v) => Math.round((v * 0.5 + 0.5) * 255);
  for (const w of list) {
    U[o++] = w;
    U[o++] = (q(F.dir[w * 3]) | (q(F.dir[w * 3 + 1]) << 8) | (q(F.dir[w * 3 + 2]) << 16) | (F.busy[w] << 24)) >>> 0;
  }
  return new Uint8Array(U.buffer);
}

const code = (count, lim) => /* wgsl */ `
const RK_N = ${count}u; const RK_TEX = ${TEX.toFixed(3)}; const RK_LIM = ${lim.toFixed(2)};
fn rkF(i: u32) -> vec4f { return bitcast<vec4f>(vec4u(rkBuf[i * 2u], rkBuf[i * 2u + 1u])); }
fn rkTex(i: u32) -> vec4f { let q = rkBuf[i]; return vec4f(unpack2x16float(q.x), unpack2x16float(q.y & 0xffffu).x, f32((q.y >> 16u) & 255u) / 255.0); }
fn rkK(i: u32) -> f32 { return f32(rkBuf[i].y >> 24u) / 255.0; }
struct rkL { o: u32, w: u32, f: vec2f, g: f32 };
fn rkLoc(i: u32, I: LodIn) -> rkL {
  var L = rkL(0u, 0u, vec2f(0.0), 0.0);
  let A = rkF(i * 5u); let E = rkF(i * 5u + 3u); let r = I.P - A.xyz;
  if (dot(r, r) > E.w * E.w) { return L; }
  let B = rkF(i * 5u + 1u); let C = rkF(i * 5u + 2u);
  let x = dot(r.xz, B.xz); let y = r.y; let z = dot(r.xz, C.xz);
  if (abs(x) >= A.w || abs(y) >= B.w || abs(z) >= C.w) { return L; }
  L.g = (1.0 - smoothstep(C.w * 0.65, C.w, abs(z))) * mix(1.0 - smoothstep(0.3, 0.8, I.turf), 1.0, rkF(i * 5u + 4u).w);
  let t = clamp(vec2f(x + A.w, y + B.w) / RK_TEX, vec2f(0.0), E.xy - 1.01);
  L.w = u32(E.x); L.f = fract(t); L.o = u32(E.z) + u32(t.x) + u32(t.y) * L.w;
  return L;
}
fn rkS(L: rkL) -> vec4f { return mix(mix(rkTex(L.o), rkTex(L.o + 1u), L.f.x), mix(rkTex(L.o + L.w), rkTex(L.o + L.w + 1u), L.f.x), L.f.y); }
fn rockH(I: LodIn) -> f32 {
  var h = 0.0;
  for (var i = 0u; i < RK_N; i++) {
    let L = rkLoc(i, I); if (L.g <= 0.0) { continue; }
    h += L.g * rkS(L).x * dot(rkF(i * 5u + 4u).xyz, I.N);
  }
  return clamp(h, -I.amp, I.amp);
}
fn rockS(I: LodIn, Ld: vec3f) -> LodOut {
  var o = lodNone(I);
  let sc = smoothstep(0.15, 0.8, I.amp);
  if (sc <= 0.0) { return o; }
  var h = 0.0; var g = vec3f(0.0); var tr = 0.0; var k = 0.0; var m = 0.0; var fr = vec3f(0.0); var lift = 0.0;
  for (var i = 0u; i < RK_N; i++) {
    let L = rkLoc(i, I); if (L.g <= 0.0) { continue; }
    let s = rkS(L) * L.g;
    let kk = L.g * mix(mix(rkK(L.o), rkK(L.o + 1u), L.f.x), mix(rkK(L.o + L.w), rkK(L.o + L.w + 1u), L.f.x), L.f.y);
    let D = rkF(i * 5u + 4u);
    h += s.x * dot(D.xyz, I.N);
    let U = rkF(i * 5u + 1u).xyz; g += U * s.y + vec3f(0.0, s.z, 0.0); fr += rkF(i * 5u + 2u).xyz * L.g;
    if (D.w < 0.5) { m = max(m, saturate(abs(s.x) / 0.6)); } else if (D.y > 0.5) { lift = max(lift, s.w); }
    tr = max(tr, s.w); k = max(k, kk);
  }
  let gl = length(g); if (gl > 2.0) { g *= 2.0 / gl; }
  o.h = clamp(h, -I.amp, I.amp);
  o.n = normalize(I.N - g * sc);
  if (dot(fr, fr) > 1e-6) { o.alb = normalize(fr); } else { o.alb = I.N; }
  o.ao = 1.0 - 0.9 * saturate(k) * sc; o.sh = 1.0 - m;
  o.wet = (saturate(tr) + 0.6 * lift) * sc;
  o.fresh = max(m, max(tr, k)) * sc;
  return o;
}
`;

const makeHas = (busy) => (x, y, z, w) => busy[w] === 1;

export default {
  name: 'forms',
  late: true,
  inside: (x, y, z) => inside(x, y, z, !!CFG.bold),
  release: () => release(),
  async build(ctx, env) {
    const d = env.device,
      { M, cfg } = env.lod,
      bold = !!cfg.bold,
      lim = bold ? 3.2 : 2.2;
    let raw = env.prebaked?.forms,
      pre = true;
    const head = (b) => (b && b.byteLength > 32 ? new Uint32Array(b.buffer, b.byteOffset, 8) : null);
    let hd = head(raw);
    if (!hd || hd[0] !== 0x374d5246 || hd[1] !== M.nw || hd[7] !== meshKey(M.g, 0)) {
      raw = bake(M, { bold, gain: cfg.formGain ?? 1 });
      hd = head(raw);
      pre = false;
    }
    const [, , n, gpu, nv, ml, mw] = hd;
    const info = JSON.parse(new TextDecoder().decode(raw.subarray(32, 32 + ml)));
    const U = new Uint32Array(raw.buffer, raw.byteOffset, raw.byteLength >> 2),
      g0 = 8 + mw;
    const b = d.createBuffer({
      label: 'rkBuf',
      size: Math.max(16, gpu * 4),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    d.queue.writeBuffer(b, 0, U, g0, gpu);
    const busy = new Uint8Array(M.nw);
    for (let i = 0, o = g0 + gpu; i < nv; i++, o += 2) {
      const w = U[o],
        c = U[o + 1],
        x = (c & 255) / 127.5 - 1,
        y = ((c >> 8) & 255) / 127.5 - 1,
        z = ((c >> 16) & 255) / 127.5 - 1,
        l = Math.hypot(x, y, z) || 1;
      M.N[w * 3] = x / l;
      M.N[w * 3 + 1] = y / l;
      M.N[w * 3 + 2] = z / l;
      busy[w] = c >>> 24;
    }
    return {
      res: [{ name: 'rkBuf', type: 's', wgsl: 'array<vec2u>', value: b }],
      wgsl: code(n, lim),
      has: makeHas(busy),
      info: { ...info, prebaked: pre },
    };
  },
  wgsl: '',
};
