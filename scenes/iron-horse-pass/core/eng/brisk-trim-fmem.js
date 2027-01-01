//
//
//
//
import { register } from './brisk-trim.js';
//<DEF>
const no = (m) => {
  throw new Error(m);
};
function ed(src) {
  const E = {
    s: src,
    at(a) {
      const i = E.s.indexOf(a);
      if (i < 0 || E.s.indexOf(a, i + 1) >= 0) no('anchor ' + a.slice(0, 50));
      return i;
    },
    has(...L) {
      for (const a of L) E.at(a);
      return E;
    },
    is(re, k, from, to) {
      const t = from ? E.s.slice(E.at(from), to ? E.at(to) : undefined) : E.s,
        n = (t.match(new RegExp(re, 'g')) || []).length;
      if (n !== k) no(`${re} x${n}`);
      return E;
    },
    rep(a, b) {
      const i = E.at(a);
      E.s = E.s.slice(0, i) + b + E.s.slice(i + a.length);
      return E;
    },
    before(a, b) {
      return E.rep(a, b + a);
    },
  };
  return E;
}
//
const DEFS = [
  {
    id: 'cast',
    f: 'parts/forest/trees/grove/index.js',
    go: (E) => {
      E.has(
        'const E = new Uint32Array(NL * NS * SW);',
        'bufE = ctx.buffer(E, U.STORAGE),',
        'bufL = ctx.buffer(LIB, U.STORAGE),',
        'makeCards(ctx, bufE,',
        'if (swAtlas?.stale()) stale = true;',
        'p.draw(SCN * 3, N);',
        'const w = { dev, l1, l2, l3, d2,',
      );
      E.is('\\bbufE\\b', 3);
      E.is('stale = true', 3);
      E.is('atlas\\.bake\\(', 1);
      E.is('\\bCAST\\b', 2);
      E.rep('code: CAST,', 'code: __fm.cast(ctx, CAST, NS, SCN),');
      E.rep(
        'bufL = ctx.buffer(LIB, U.STORAGE),',
        '__fmE = __fm.keep(ctx, E, NL, NS, SW, SCN), bufL = ctx.buffer(LIB, U.STORAGE),',
      );
      E.rep(
        `P.d2.bindGroup = mkG(dev, P.l2, [
      [0, bufT],
      [1, bufE],
    ]);`,
        `P.d2.bindGroup = mkG(dev, P.l2, [
      [0, bufT],
      [1 , __fm.bind(__fmE, P.d2, bufE) ],
    ]);`,
      );
      E.rep('if (atlas && stale) {', 'if (__fm.spent(__fmE, atlas, stale)) stale = false; if (atlas && stale) {');
    },
  },
  {
    id: 'second',
    f: 'parts/forest/trees/second.js',
    go: (E) => {
      E.has(
        'const eb = new ArrayBuffer(SPECS.length * NSPR * 48),',
        'const F = new Float32Array(N * 24),',
        'r,\n        s,\n        Math.cos(la) * lean',
      );
      E.is('elems\\[', 2);
      E.is('elems\\[u32\\(T\\.r\\.w\\) \\* \\$\\{NSPR\\}u \\+ e\\]', 2);
      E.is('T\\.r\\.w', 2);
      E.has('bufE = ctx.buffer(eu, U.STORAGE);');
      E.before('const bufT = ctx.buffer(F, U.STORAGE),', '__fm.second(ctx, F, eu, NSPR * 12); ');
    },
  },
  {
    id: 'drape',
    f: 'parts/cover/drape.js',
    go: (E) => {
      E.has('const VS = 16;', 'arrayStride: VS * 4,', 'pass.drawIndexed(c.n, 1, c.start);');
      E.is('vertex_index', 0);
      E.is('\\bD\\b', 5, 'export function drawDrape(', 'export function traceDrape(');
      E.rep(
        `const vb = ctx.buffer(D.V, 32),
    ib = ctx.buffer(D.I, 16),`,
        `const  __fmD = __fm.drape(D, VS), vb = ctx.buffer( __fmD .V, 32),
    ib = ctx.buffer( __fmD .I, 16),`,
      );
    },
  },
  {
    id: 'repeat',
    f: 'parts/forest/fir/close/host.js',
    far: [
      ['parts/forest/fir/close/dense.js', 'export const TW = 256, TH = 512, NSL = 3, NMIP = 6,'],
      ['parts/forest/fir/close/slices.js', 'export const LAYERS = 2;'],
      ['parts/forest/fir/close/slices.js', 'o = (c * h * S + k) * w;'],
      ['parts/forest/fir/close/slices.js', 'O.k = vec4f(Z.w * 8.0 + f32(sl), lod, blend, Z.z);'],
      ['parts/forest/fir/close/slices.js', 'let lay = i32(kk / 8u); let sl = f32(kk % 8u);'],
      [
        'parts/forest/fir/close/slices.js',
        'export const sliceSize = n => ({ w: TW * (NSL + 2), h: TH, layers: n * 2, mips: NMIP });',
      ],
    ],
    go: (E) => {
      //
      //
      const p0 = 'function pipes(ctx, M, cache) {',
        p1 = 'export async function prebuildClose(',
        i0 = 'async function initOne(ctx, {';
      const pipe =
        "P.l1 = dev.createBindGroupLayout({ entries: ent }); P.list = [];\n  P.d1 = ctx.addDrawable({ label: 'close-trees', code: sliceDraw(K, COMMON), bindGroupLayout: P.l1, castsStaticShadow: true, draw(p, v) { for (const o of P.list) o(p, v); } });";
      const bd =
        'const bufD = dev.createBuffer({ size: D.byteLength, usage: U.STORAGE | U.COPY_DST }); dev.queue.writeBuffer(bufD, 0, D);';
      const mk =
        "tex = dev.createTexture({ size: [A.w, A.h, A.layers], format: 'rgba8unorm', mipLevelCount: A.mips, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });\n    sliceAtlas(got, tex, dev.queue);";
      E.has(
        "import { sliceAtlas, sliceSize, sliceDraw, LAYERS, SLICE_K } from './slices.js';",
        'const dev = ctx.device, P = lightPipe(ctx, cache); if (P.d1 && ctx.engine?.drawables?.includes(P.d1) !== false) return P;',
        'C.slices ? ids.indexOf(s) * LAYERS : 0',
        'const D = new Float32Array(NK + N * 12);',
        'const dev = ctx.device, U = GPUBufferUsage;',
        'let tex = null;\n  if (C.slices) {\n    const A = sliceSize(got.length);\n    ' +
          mk +
          ' for (const b of got) b.mips = null;\n  }',
        "const Q = P || pipes(ctx, M, cache);\n      const res = [bufT, bufE, bufV, bufF, bufD].map((buffer, binding) => ({ binding, resource: { buffer } }));\n      res.push({ binding: 5, resource: tex.createView({ dimension: '2d-array' }) }, { binding: 6, resource: dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }) });\n      const bg = dev.createBindGroup({ layout: Q.l1, entries: res });",
      );
      E.is('\\b(got|mips|sliceAtlas|sliceSize|sliceDraw)\\b', 17)
        .is('\\btex\\b', 4)
        .is('\\bbufD\\b', 5)
        .is('create(Texture|BindGroup)', 5)
        .is('\\.l1\\b', 3)
        .is('\\b(ent|K)\\b', 6, p0, p1)
        .is('\\b(P|Q|bg)\\b', 15, i0)
        .is('__fm', 0);
      E.has(
        pipe,
        "ent.push({ binding: 5, visibility: VF, texture: { viewDimension: '2d-array' } }, { binding: 6, visibility: VF, sampler: {} });",
      )
        .rep(
          'P.l1 = dev.createBindGroupLayout({ entries: ent });',
          'const __fmC = __fm.rep(ctx, sliceDraw(K, COMMON), P, ent, [pipes, initOne, sliceAtlas, sliceSize], LAYERS); P.l1 = dev.createBindGroupLayout({ entries: ent });',
        )
        .rep('code: sliceDraw(K, COMMON),', 'code: __fmC,');
      E.rep(
        bd,
        'const __fmP = __fm.room(C.slices, P, () => pipes(ctx, M, cache), got.length, D.byteLength); ' +
          bd.replace('D.byteLength,', 'D.byteLength + (__fmP ? __fmP.n : 0),'),
      );
      E.before('const bg = dev.createBindGroup({ layout: Q.l1, entries: res });', '__fm.views(__fmP, res); ');
      E.rep(mk, 'tex = __fm.atlas(__fmP, dev, got, bufD); if (!tex) { ' + mk + ' }');
      if (typeof repSeen === 'function') repSeen(E.s);
    },
  },
];
function rewrite(D, s) {
  const E = ed(s);
  D.go(E);
  return E.s;
}
//</DEF>

let S,
  skip = null,
  tot = {};
const on = (k) => !!S.on && !(skip && skip.test(k));
const mb = (v) => Math.round(v / 1e5) / 10;
function count(k, n) {
  if (!(n > 0)) return;
  tot[k] = (tot[k] || 0) + n;
  S.stats.gpu[k] = mb(tot[k]);
  let t = 0;
  for (const q in tot) t += tot[q];
  S.stats.MB = mb(t);
  S.use(k);
}
const safe =
  (k, f, dflt) =>
  (...a) => {
    if (!on(k)) return dflt(...a);
    try {
      return f(...a);
    } catch (e) {
      (S.stats.err ||= []).push(k + ': ' + (e?.message || e));
      return dflt(...a);
    }
  };
const aside = (ctx) => !ctx || ctx.baking || ctx.quality === 'ref' || ctx.engine?.isolate;

const casts = new Set();

const api = {
  //
  cast(ctx, code, NS, SCN) {
    if (!on('cast') || aside(ctx) || !(SCN > 0 && SCN < NS)) return code;
    const a = `fe[u32(T.r.w) * ${NS}u + e]`;
    if (code.split(a).length !== 2 || (code.match(/\bfe\b/g) || []).length !== 2 || !code.includes('let e = vi / 3u;'))
      return code;
    const c = code.replace(a, `fe[u32(T.r.w) * ${SCN}u + e]`);
    casts.add(c);
    return c;
  },
  keep(ctx, E, NL, NS, SW, SCN) {
    if (!casts.size || !(SCN > 0 && SCN < NS) || E.length !== NL * NS * SW) return null;
    const n = SCN * SW,
      K = new Uint32Array(NL * n);
    for (let l = 0; l < NL; l++) K.set(E.subarray(l * NS * SW, l * NS * SW + n), l * n);
    return { ctx, K };
  },
  bind(k, d, full) {
    if (!casts.has(d.code)) return full;
    k.full = full;
    const b = k.ctx.buffer(k.K, 128);
    k.saved = full.size - b.size;
    k.K = null;
    return b;
  },
  //
  spent(k, atlas, stale) {
    if (!k || !atlas) return false;
    if (k.full && !stale) {
      count('cast', k.saved);
      k.full.destroy();
      k.full = null;
      k.gone = 1;
    }
    if (k.gone && stale) {
      if (!k.told) {
        k.told = 1;
        console.warn('brisk fmem: grove cards cannot be baked again after load; use ?brisk.fmem.skip=cast');
      }
      return true;
    }
    return false;
  },

  //
  //
  second(ctx, F, eu, W) {
    const [G, U] = api.pack(F, eu, W);
    if (U === eu) return;
    const b0 = ctx.buffer;
    let left = 2;
    const b1 = (d, u) => {
      const r = d === F ? G : d === eu ? U : d;
      if (r !== d && !--left) {
        if (ctx.buffer === b1) ctx.buffer = b0;
        count('second', eu.byteLength - U.byteLength);
      }
      return b0(r, u);
    };
    try {
      ctx.buffer = b1;
    } catch {}
  },
  pack: safe(
    'second',
    (F, eu, W) => {
      const N = F.length / 24,
        all = eu.length / W,
        map = new Map();
      for (let i = 0; i < N; i++) {
        const s = F[i * 24 + 7];
        if (!(s >= 0 && s < all && s === (s | 0))) return [F, eu];
        if (!map.has(s)) map.set(s, map.size);
      }
      if (!map.size || map.size === all) return [F, eu];
      const G = F.slice(),
        U = new Uint32Array(map.size * W);
      for (const [s, j] of map) U.set(eu.subarray(s * W, s * W + W), j * W);
      for (let i = 0; i < N; i++) G[i * 24 + 7] = map.get(F[i * 24 + 7]);
      return [G, U];
    },
    (F, eu) => [F, eu],
  ),

  //
  drape: safe(
    'drape',
    (D, VS) => {
      const { V, I } = D,
        n = V.length / VS,
        map = new Int32Array(n).fill(-1);
      let k = 0;
      for (let i = 0; i < I.length; i++) {
        const a = I[i];
        if (a >= n) return D;
        if (map[a] < 0) {
          map[a] = 0;
          k++;
        }
      }
      if (k > n * 0.9) return D;
      const W = new Float32Array(k * VS),
        J = new Uint32Array(I.length);
      k = 0;
      for (let a = 0; a < n; a++)
        if (map[a] === 0) {
          map[a] = k;
          W.set(V.subarray(a * VS, a * VS + VS), k++ * VS);
        }
      for (let i = 0; i < I.length; i++) J[i] = map[I[i]];
      count('drape', V.byteLength - W.byteLength);
      return { V: W, I: J };
    },
    (D) => D,
  ),
  //
  rep(ctx, code, P, ent, [pipes, initOne, atlas, size], L) {
    repOn.delete(P);
    if (!on('repeat') || aside(ctx)) return code;
    try {
      const A = size(3);
      if (!(ctx.device.limits?.maxSampledTexturesPerShaderStage >= 32)) {
        repSkip('texture limit');
        return code;
      }
      if (
        L !== 2 ||
        A.w !== TW * NC ||
        A.h !== TH ||
        A.mips !== NM ||
        A.layers !== 6 ||
        flat(atlas) !== ATLAS0 ||
        flat(size) !== SIZE0
      ) {
        repSkip('atlas layout changed');
        return code;
      }
      if (ent.length !== 7 || ent.some((e, i) => e.binding !== i)) {
        repSkip('bindings changed');
        return code;
      }
      if (!repSrc.includes(String(pipes)) || !repSrc.includes(String(initOne))) {
        repSkip('host changed by another step');
        return code;
      }
      const c = repCode(code);
      for (const binding of [7, 8]) ent.push({ binding, visibility: 2, texture: { viewDimension: '2d-array' } });
      repOn.add(P);
      return c;
    } catch (e) {
      repSkip(e);
      return code;
    }
  },
  room(slices, P, make, n, at) {
    if (!slices || !on('repeat')) return null;
    return repOn.has(P || make()) ? { n: n * NC * 16, at } : null;
  },
  atlas(R, dev, got, bufD) {
    if (!R) return null;
    const t0 = performance.now();
    R.tex = repAtlas(dev, got, bufD, R.at);
    S.stats.repMs = Math.round((S.stats.repMs || 0) + performance.now() - t0);
    return R.tex[0];
  },
  views(R, res) {
    if (R)
      for (const i of [1, 2]) res.push({ binding: 6 + i, resource: R.tex[i].createView({ dimension: '2d-array' }) });
  },
};

//
//
const TW = 256,
  TH = 512,
  NC = 5,
  NM = 6,
  RMAX = 2;
const words = (d) =>
  d.byteOffset & 3 ? new Uint32Array(d.slice().buffer) : new Uint32Array(d.buffer, d.byteOffset, d.byteLength >> 2);
//
function repeats(a, b, l, s) {
  const w = TW >> l,
    h = TH >> l,
    W = w * NC,
    V = W >> 1,
    hw = w >> 1,
    hh = h >> 1;
  //
  for (let i = 0; i < 256; i++) {
    const y = (hh >> 1) + ((i * 37) % (hh >> 1)) - (hh >> 2),
      x = (hw >> 1) + ((i * 23) % (hw >> 1)) - (hw >> 2);
    const o = y * 2 * W + s * w + x * 2,
      v = b[y * V + s * hw + x];
    if (a[o] !== v || a[o + 1] !== v || a[o + W] !== v || a[o + W + 1] !== v) return false;
  }
  for (let c = 0; c < 2; c++)
    for (let y = 0; y < hh; y++) {
      let o = (c * h + y * 2) * W + s * w,
        p = (c * hh + y) * V + s * hw;
      for (const e = p + hw; p < e; p++, o += 2) {
        const v = b[p];
        if (a[o] !== v || a[o + 1] !== v || a[o + W] !== v || a[o + W + 1] !== v) return false;
      }
    }
  return true;
}
const colBytes = (r) => {
  let n = 0;
  for (let l = r; l < NM; l++) n += (TW >> l) * (TH >> l) * 8;
  return n;
};

//
const REP_W = `@group(1) @binding(7) var fmT1: texture_2d_array<f32>;
@group(1) @binding(8) var fmT2: texture_2d_array<f32>;
struct FmQ { a: vec2f, b: vec2f, l: f32, t: f32 };
fn fmAt(lay: i32, s: f32) -> vec4f { return fcD[arrayLength(&fcD) - 1u - u32(lay >> 1u) * ${NC}u - u32(s)]; }
fn fmRaw(T: vec4f, q: vec2f, ch: i32, l: f32) -> vec4f {
  let a = i32(T.w) + ch;
  if (T.z < 0.5) { return textureSampleLevel(fcTex, fcSmp, q, a, l); }
  if (T.z < 1.5) { return textureSampleLevel(fmT1, fcSmp, q, a, l); }
  return textureSampleLevel(fmT2, fcSmp, q, a, l);
}
fn fmIn(uv: vec2f, lod: f32) -> vec2f { let e = 0.5 * exp2(ceil(lod)) / ${TW}.0; return vec2f(clamp(uv.x, e, 1.0 - e), uv.y); }
fn fmRep(T: vec4f, u: vec2f, l: f32) -> vec2f {
  if (l >= T.z) { return vec2f(T.x + u.x * T.y, u.y); }
  let fine = vec2f(${TW}.0, ${TH}.0) / exp2(l); let f = exp2(T.z - l);
  let q = (u * fine - 0.5 - (f - 1.0)) / f; let i = floor(q);
  let v = (i + min((q - i) * f, vec2f(1.0)) + 0.5) * f / fine; let e = 0.5 * f / fine.x;
  return vec2f(T.x + clamp(v.x, e, 1.0 - e) * T.y, v.y);
}
fn fmQ(T: vec4f, uv: vec2f, lod: f32) -> FmQ {
  let u = fmIn(uv, lod);
  if (lod >= T.z) { return FmQ(vec2f(T.x + u.x * T.y, u.y), vec2f(0.0), lod - T.z, 0.0); }
  let l = floor(lod); let a = fmRep(T, u, l);
  if (lod <= l) { return FmQ(a, a, 0.0, 0.0); }
  return FmQ(a, fmRep(T, u, l + 1.0), 0.0, lod - l);
}
fn fmS(T: vec4f, Q: FmQ, ch: i32) -> vec4f {
  let a = fmRaw(T, Q.a, ch, Q.l);
  if (Q.t <= 0.0) { return a; }
  return mix(a, fmRaw(T, Q.b, ch, 0.0), Q.t);
}
fn fmFar(T: vec4f, uv: vec2f, lod: f32) -> vec4f { let u = fmIn(uv, lod); return fmRaw(T, vec2f(T.x + u.x * T.y, u.y), 0, lod - T.z); }
fn fmSh(T: vec4f, uv: vec2f) -> vec4f { return fmS(T, fmQ(T, uv, 1.5), 0); }
`;
const once = (s, a, b) => {
  if (s.split(a).length !== 2) throw new Error('shader: ' + a.slice(0, 40));
  return s.replace(a, () => b);
};
function repCode(code) {
  const n = (re, s = code) => (s.match(re) || []).length;
  if (
    n(/\bfcTex\b/g) !== 5 ||
    n(/\bfcSmp\b/g) !== 5 ||
    n(/\bslUV\(/g) !== 4 ||
    n(/\b[fF]m[A-Z]/g) ||
    n(/arrayLength\(&fcD\)/g) ||
    n(/@group\(1\)\s*@binding\((?:[7-9]|\d\d)/g)
  )
    throw new Error('shader shape');
  if (
    !code.includes('@group(1) @binding(4) var<storage, read> fcD: array<vec4f>;') ||
    !code.includes('@group(1) @binding(5) var fcTex: texture_2d_array<f32>;') ||
    !code.includes('@group(1) @binding(6) var fcSmp: sampler;')
  )
    throw new Error('shader bindings');
  const fs = code.slice(code.indexOf('@fragment fn fs('), code.indexOf('struct SO'));
  if (
    n(/(?<![.\w])uv\b/g, fs) !== 3 ||
    !fs.includes('let l2 = select(min(lod + 3.0, 5.0), min(lod + 2.0, 4.0), i.xf.x < 0.0);')
  )
    throw new Error('shader uses');
  let c = once(
    code,
    `fn slUV(uv: vec2f, s: f32, lod: f32) -> vec2f { let e = 0.5 * exp2(ceil(lod)) / ${TW}.0; return vec2f((clamp(uv.x, e, 1.0 - e) + s) / ${NC}.0, uv.y); }`,
    REP_W,
  );
  c = once(c, 'let uv = slUV(i.uv.xy, sl, lod);', 'let fmC = fmAt(lay, sl); let fmP = fmQ(fmC, i.uv.xy, lod);');
  c = once(c, 'textureSampleLevel(fcTex, fcSmp, uv, lay, lod)', 'fmS(fmC, fmP, 0)');
  c = once(c, 'textureSampleLevel(fcTex, fcSmp, uv, lay + 1, lod)', 'fmS(fmC, fmP, 1)');
  c = once(c, 'textureSampleLevel(fcTex, fcSmp, slUV(i.uv.xy, sl, l2), lay, l2)', 'fmFar(fmC, i.uv.xy, l2)');
  return once(
    c,
    'textureSampleLevel(fcTex, fcSmp, slUV(i.uv, 3.0, 1.5), i32(i.k + 0.5), 1.5)',
    'fmSh(fmAt(i32(i.k + 0.5), 3.0), i.uv)',
  );
}

//
function repK(n, r, lim) {
  const maxR = (lim.maxTextureArrayLayers || 256) >> 1,
    maxK = Math.min(16, ((lim.maxTextureDimension2D || 8192) / (TW >> r)) | 0);
  let K = 0,
    best = Infinity;
  for (let k = Math.min(n, 3, maxK); k <= maxK; k++) {
    const rows = Math.ceil(n / k),
      c = k * rows + Math.abs(k - NC) * 0.01;
    if (rows <= maxR && c < best) {
      best = c;
      K = k;
    }
  }
  return K;
}

function repAtlas(dev, got, bufD, at) {
  const n = got.length,
    M = got.map((b) => b.mips.map(words));
  let lists = [[], [], []],
    Ks = [];
  try {
    for (let i = 0; i < n * NC; i++) {
      const m = M[(i / NC) | 0],
        s = i % NC;
      let r = 0;
      while (r < RMAX && repeats(m[r], m[r + 1], r, s)) r++;
      lists[r].push(i);
    }
    Ks = lists.map((L, r) => (L.length ? repK(L.length, r, dev.limits || {}) : 1));
    if (Ks.includes(0)) throw new Error('too many layers');
  } catch (e) {
    (S.stats.err ||= []).push('repeat: ' + (e?.message || e));
    lists = [Array.from({ length: n * NC }, (_, i) => i), [], []];
    Ks = [NC, 1, 1];
  }
  const tab = new Float32Array(n * NC * 4);
  let used = 0;
  const tex = lists.map((L, r) => {
    if (!L.length) return dev.createTexture({ size: [4, 4, 1], format: 'rgba8unorm', usage: 6 });
    const K = Ks[r],
      rows = Math.ceil(L.length / K),
      w = TW >> r,
      h = TH >> r;
    const t = dev.createTexture({ size: [w * K, h, rows * 2], format: 'rgba8unorm', mipLevelCount: NM - r, usage: 6 });
    used += K * rows * colBytes(r);
    let tmp = null;
    for (let p = 0; p < rows; p++) {
      //
      const runs = [];
      for (let k = 0; k < K && p * K + k < L.length; k++) {
        const i = L[p * K + k],
          q = runs[runs.length - 1];
        tab.set([k / K, 1 / K, r, p * 2], (n * NC - 1 - i) * 4);
        if (q && q[0] + q[2] === i && i % NC) q[2]++;
        else runs.push([i, k, 1]);
      }
      const whole = runs.length === 1 && runs[0][2] === NC && K === NC;
      if (!whole) tmp ||= new Uint32Array(w * K * h * 2);
      for (let l = r; l < NM; l++) {
        const cw = TW >> l,
          ch = TH >> l,
          W = cw * NC,
          O = cw * K;
        let src = tmp;
        if (whole) src = M[(runs[0][0] / NC) | 0][l];
        else
          for (const [i, k, len] of runs) {
            const d = M[(i / NC) | 0][l],
              c = cw * len;
            for (let y = 0, a = (i % NC) * cw, o = k * cw; y < ch * 2; y++, a += W, o += O)
              tmp.set(d.subarray(a, a + c), o);
          }
        dev.queue.writeTexture(
          { texture: t, mipLevel: l - r, origin: [0, 0, p * 2] },
          src,
          { bytesPerRow: O * 4, rowsPerImage: ch },
          [O, ch, 2],
        );
      }
    }
    return t;
  });
  dev.queue.writeBuffer(bufD, at, tab);
  count('repeat', n * NC * colBytes(0) - used);
  return tex;
}

let repSrc = '';
const repOn = new WeakSet();
const repSkip = (m) => {
  (S.stats.skip ||= {}).repeat = String(m?.message || m);
};
const flat = (f) => String(f).replace(/\s+/g, '');
const ATLAS0 = flat(
  'function sliceAtlas(list, tex, q) { const S = NSL + 2; list.forEach((b, i) => b.mips.forEach((d, m) => { const w = (TW >> m) * S, h = TH >> m; q.writeTexture({ texture: tex, mipLevel: m, origin: [0, 0, i * 2] }, d, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h, 2]); })); }',
);
const SIZE0 = flat('n => ({ w: TW * (NSL + 2), h: TH, layers: n * 2, mips: NMIP })');
function repSeen(s) {
  repSrc = s;
}
//
export const PATHS = [
  'rt/parts/forest/trees/grove/index.js',
  'rt/parts/forest/trees/second.js',
  'rt/parts/cover/drape.js',
  'rt/parts/forest/fir/close/host.js',
  'rt/parts/forest/fir/close/dense.js',
  'rt/parts/forest/fir/close/slices.js',
];
const files = {};
for (const D of DEFS)
  if (['cast', 'second', 'drape', 'repeat'].includes(D.id))
    (files[D.f] ||= []).push((s) => {
      if (!on(D.of || D.id)) return null;
      try {
        return rewrite(D, s);
      } catch (e) {
        (S.stats.skip ||= {})[D.id] = String(e.message || e);
        return null;
      }
    });

S = register({
  name: 'fmem',
  alias: '__fm',
  files,
  api,
  start: (S, q) => {
    const G = globalThis;
    //
    for (const k of Object.keys(G))
      if (
        /^(flintRec|__forgeRec|__bm(Rec|Learn)|__(canopy|hidden)Probe|__brisk\w*(Rec|Probe|Check|Learn))$/.test(k) &&
        G[k]
      )
        throw 'recording';
    const k = q.get('brisk.fmem.skip');
    try {
      skip = k ? new RegExp(k) : null;
    } catch {
      skip = null;
    }
    tot = {};
    Object.assign(S.stats, { MB: 0, gpu: {} });
  },
});
export default S;
