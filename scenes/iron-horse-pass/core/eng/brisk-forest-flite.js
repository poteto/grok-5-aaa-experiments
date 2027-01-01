//
//
//
//
//
//
//
//
import { register } from './brisk-trim.js';
import { wantBC, bcWarm, bcBytes, bcTexture, bcEncode, bcDone } from './brisk-forest-bc.js';

//
export const FILES = [
  'rt/parts/forest/fir/close/host.js',
  'rt/parts/forest/trees/grove/index.js',
  'rt/parts/forest/trees/grove/cards.js',
  'rt/parts/forest/fir/close/slices.js',
  'rt/parts/forest/trees/grove/spraywgsl.js',
];

//
//
const cov = (f, c) => ({ f, ch: [c, 8, 8, 8] });
const sun = (d) => ({ f: 'bc5', ch: [1, 2, 8, 8], d });
const rest = (d) => ({ f: 'bc7', ch: [4, 5, 6, 3], d, rot: 4, w: [0.5, 0.7, 0.5, 2] });
const rgb = (d) => ({ f: 'bc7', ch: [0, 1, 2, 9], d, w: [1, 1.4, 0.8, 0.05] });
const LEVELS = {
  1: { crowns: [cov('r8', 0), sun(0), rest(1)], grove: [cov('r8', 3), rgb(0)] },
  2: { crowns: [cov('bc4', 0), sun(0), rest(1)], grove: [{ f: 'bc5', ch: [3, 10, 8, 8] }, rgb(2)] },
  3: { crowns: [cov('bc4', 0), sun(1), rest(2)], grove: [{ f: 'bc5', ch: [3, 10, 8, 8] }, rgb(2)] },
};

let S,
  skip = null,
  lv = 1;
const on = (k) => !!S?.on && !(skip && skip.test(k));
const tot = {},
  r1 = (v) => Math.round(v / 1e5) / 10;
const saved = (k, n) => {
  tot[k] = (tot[k] || 0) + n;
  S.stats[k] = r1(tot[k]);
  S.stats.MB = r1((tot.crowns || 0) + (tot.grove || 0));
  S.use(k);
};
const why = (k, r) => {
  if (S?.on) (S.stats.skip ||= {})[k] = r;
};
const edited = new Set();

//<DEF>
const no = (m) => {
  throw new Error(m);
};
function ed(src) {
  const E = {
    s: src,
    at(a) {
      const i = E.s.indexOf(a);
      if (i < 0 || E.s.indexOf(a, i + 1) >= 0) no('anchor ' + a.slice(0, 40));
      return i;
    },
    has(...L) {
      L.forEach(E.at);
      return E;
    },
    is(re, k) {
      const n = (E.s.match(re) || []).length;
      if (n !== k) no(`${re} x${n}`);
      return E;
    },
    rep(a, b) {
      const i = E.at(a);
      E.s = E.s.slice(0, i) + b + E.s.slice(i + a.length);
      return E;
    },
  };
  return E;
}
const lodOf = (P, l) => (P.d ? `max(${l} - ${P.d}.0, 0.0)` : l);

function crownCode(code, L) {
  const E = ed(code),
    D = '@group(1) @binding(5) var fcTex: texture_2d_array<f32>;';
  E.is(/\bfcTex\b/g, 5)
    .is(/@group\(1\) @binding\((7|8)\)/g, 0)
    .is(/\bfl[A-Z]/g, 0);
  const smp = (t, i) => `textureSampleLevel(${t}, fcSmp, uv, l, ${lodOf(L[i], 'lod')})`;
  E.rep(
    D,
    `${D}
@group(1) @binding(7) var flT1: texture_2d_array<f32>;
@group(1) @binding(8) var flT2: texture_2d_array<f32>;
fn flS(uv: vec2f, l: i32, lod: f32) -> vec2f { return ${smp('flT1', 1)}.rg; }
fn flR(uv: vec2f, l: i32, lod: f32) -> vec4f { return ${smp('flT2', 2)}; }
fn flC(uv: vec2f, l: i32, lod: f32) -> vec4f { return vec4f(0.0, flS(uv, l, lod), flR(uv, l, lod).a); }`,
  );
  E.rep(
    'let A = textureSampleLevel(fcTex, fcSmp, uv, lay, lod);',
    'var A = vec4f(textureSampleLevel(fcTex, fcSmp, uv, lay / 2, lod).r, 0.0, 0.0, 0.0);',
  );
  E.rep(
    'let B = textureSampleLevel(fcTex, fcSmp, uv, lay + 1, lod);',
    'let B = flR(uv, lay / 2, lod); A = vec4f(A.r, flS(uv, lay / 2, lod), B.a);',
  );
  E.rep(
    'let C = textureSampleLevel(fcTex, fcSmp, slUV(i.uv.xy, sl, l2), lay, l2);',
    'let C = flC(slUV(i.uv.xy, sl, l2), lay / 2, l2);',
  );
  E.rep('1.5), i32(i.k + 0.5), 1.5).r;', '1.5), i32(i.k + 0.5) / 2, 1.5).r;');
  return E.s;
}

function groveCode(code, L) {
  const E = ed(code),
    D = '@group(1) @binding(7) var tA: texture_2d<f32>;';
  E.is(/\btA\b/g, 6)
    .is(/@group\(1\) @binding\((9|10)\)/g, 0)
    .is(/\bfl[A-Z]/g, 0)
    .has('textureDimensions(tA)');
  const smp = (t, i) => `textureSampleLevel(${t}, sLin, uv, ${lodOf(L[i], 'lod')})`;
  let body = `return vec4f(${smp('flT1', 1)}.rgb, textureSampleLevel(tA, sLin, uv, lod).r);`,
    decl = '@group(1) @binding(9) var flT1: texture_2d<f32>;';
  if (L[0].f === 'bc5') {
    body = `let a = textureSampleLevel(tA, sLin, uv, lod); let y = a.g; let c = ${smp('flT1', 1)}.rgb; let m = dot(c, vec3f(0.375, 0.375, 0.25));
  return vec4f(select(vec3f(y), min(c * (y / max(m, 0.002)), vec3f(1.0)), m > 0.002), a.r);`;
  }
  E.rep(D, `${D}\n${decl}\nfn flA(uv: vec2f, lod: f32) -> vec4f { ${body} }`);
  const first = 'var A = textureSampleLevel(tA, sLin, uv, lt);',
    both = 'A = mix(textureSampleLevel(tA, sLin, uvA, la), textureSampleLevel(tA, sLin, uvB, lb), i.k.z); }';
  const cut = 'if (a <= fract(n0 + i.id.z * 7.31)) { discard; }';
  const i0 = E.at(first),
    i1 = E.at(cut);
  if (i1 < i0 || /\bA\b(?!\.a\b)/.test(E.s.slice(i0 + first.length, i1).replace(both, ''))) no('use of A');
  E.rep(first, 'var A = vec4f(0.0, 0.0, 0.0, textureSampleLevel(tA, sLin, uv, lt).r);');
  E.rep(both, 'A.a = mix(textureSampleLevel(tA, sLin, uvA, la).r, textureSampleLevel(tA, sLin, uvB, lb).r, i.k.z); }');
  E.rep(
    cut,
    `${cut}\n  if (blend) { A = vec4f(mix(flA(uvA, la).rgb, flA(uvB, lb).rgb, i.k.z), A.a); } else { A = vec4f(flA(uv, lt).rgb, A.a); }`,
  );
  E.rep('let W2 = textureSampleLevel(tA, sLin, uv, ', 'let W2 = flA(uv, ');
  return E.s;
}

//</DEF>
//
const state = new WeakMap();
function use(k, ctx, probe) {
  const dev = ctx?.device;
  if (!on(k) || !dev) return null;
  let M = state.get(dev);
  if (!M) state.set(dev, (M = {}));
  if (k in M) return M[k];
  let U = null;
  try {
    const bad =
      ctx.baking || ctx.options?.baking || ctx.quality === 'ref' || ctx.engine?.isolate
        ? 'aside'
        : k === 'grove' && !(edited.has('grove') && edited.has('cards'))
          ? 'cards'
          : bcWarm(dev);
    if (bad) why(k, bad);
    else {
      const L = LEVELS[lv][k];
      (k === 'crowns' ? crownCode : groveCode)(probe(), L);
      U = { L, dev };
    }
  } catch (e) {
    why(k, String(e.message || e));
  }
  return (M[k] = U);
}
const planes = (dev, L, w, h, n, mips, was) => {
  let b = bcBytes('rgba8', w, h, n * was, mips);
  const T = L.map((P) => {
    const d = P.d || 0;
    b -= bcBytes(P.f, w >> d, h >> d, n, mips - d);
    return bcTexture(dev, P.f, w >> d, h >> d, n, mips - d);
  });
  return {
    T,
    b,
    put(e, src, o = {}) {
      L.forEach((P, i) => {
        const d = P.d || 0;
        for (let m = d; m < mips; m++) bcEncode(dev, e, src, m, T[i], m - d, P, { ...o, dstY: (o.y || 0) >> m });
      });
    },
  };
};
const TU = () => GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;

const api = {
  //
  cpipe(ctx, ent, code) {
    const U = use('crowns', ctx, () => code);
    if (!U) return code;
    const c = crownCode(code, U.L);
    for (const binding of [7, 8])
      ent.push({ binding, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } });
    return c;
  },
  crowns(ctx, list, A, fill, probe) {
    const U = use('crowns', ctx, probe);
    if (!U) return null;
    const { dev, L } = U,
      n = list.length,
      t0 = performance.now();
    const X = planes(dev, L, A.w, A.h, Math.max(1, n), A.mips, 2),
      K = Math.min(4, Math.max(1, n));
    const tmp = dev.createTexture({
      size: [A.w, A.h, K * 2],
      format: 'rgba8unorm',
      mipLevelCount: A.mips,
      usage: TU(),
    });
    for (let i = 0; i < n; i += K) {
      const part = list.slice(i, i + K);
      fill(part, tmp, dev.queue);
      const e = dev.createCommandEncoder();
      X.put(e, tmp, { n: part.length, step: 2, dstLayer: i });
      dev.queue.submit([e.finish()]);
    }
    tmp.destroy();
    bcDone(dev);
    saved('crowns', X.b);
    S.stats.cpuMs = Math.round((S.stats.cpuMs || 0) + performance.now() - t0);
    const v = X.T.map((t) => t.createView({ dimension: '2d-array' }));
    return {
      createView: () => v[0],
      more: [
        { binding: 7, resource: v[1] },
        { binding: 8, resource: v[2] },
      ],
    };
  },
  //
  gpipe(ctx, code, spec) {
    const U = use('grove', ctx, () => code);
    if (!U) return { code, spec };
    for (let i = 1; i < U.L.length; i++) spec.push([8 + i, 't', GPUShaderStage.FRAGMENT]);
    return { code: groveCode(code, U.L), spec };
  },
  grove(ctx, W, H, sh, mips) {
    const U = state.get(ctx.device)?.grove;
    if (!U) return null;
    const { dev, L } = U,
      X = planes(dev, L, W, H, 1, mips, 1);
    saved('grove', X.b);
    const more = X.T.slice(1).map((t, i) => [9 + i, t.createView()]);
    return {
      A: { createView: () => X.T[0].createView(), more },
      begin(B) {
        const mk = () =>
          dev.createTexture({
            size: [W, sh],
            format: 'rgba8unorm',
            mipLevelCount: mips,
            usage: GPUTextureUsage.RENDER_ATTACHMENT | TU() | GPUTextureUsage.COPY_SRC,
          });
        const a = mk(),
          b = mk(),
          va = [],
          vb = [];
        for (let m = 0; m < mips; m++) {
          va.push(a.createView({ baseMipLevel: m, mipLevelCount: 1 }));
          vb.push(b.createView({ baseMipLevel: m, mipLevelCount: 1 }));
        }
        return {
          a,
          b,
          va,
          vb,
          put(e, y) {
            X.put(e, a, { y });
            for (let m = 1; m < mips; m++)
              e.copyTextureToTexture({ texture: b, mipLevel: m }, { texture: B, mipLevel: m, origin: [0, y >> m] }, [
                W >> m,
                sh >> m,
              ]);
          },
          end() {
            a.destroy();
            b.destroy();
            bcDone(dev);
          },
        };
      },
    };
  },
};

//<DEF>
const P = 'parts/forest/';
const DEFS = [
  {
    id: 'crowns',
    f: P + 'fir/close/host.js',
    far: [
      P + 'fir/close/slices.js',
      'let A = textureSampleLevel(fcTex, fcSmp, uv, lay, lod);',
      'let B = textureSampleLevel(fcTex, fcSmp, uv, lay + 1, lod);',
      'let C = textureSampleLevel(fcTex, fcSmp, slUV(i.uv.xy, sl, l2), lay, l2);',
      '1.5), i32(i.k + 0.5), 1.5).r;',
      'export const LAYERS = 2;',
    ],
    go: (E) => {
      E.has('sliceAtlas(got, tex, dev.queue);', 'const Q = P || pipes(ctx, M, cache);');
      E.rep(
        `P.l1 = dev.createBindGroupLayout({ entries: ent });
  P.list = [];
  P.d1 = ctx.addDrawable({
    label: 'close-trees',
    code: sliceDraw(K, COMMON),`,
        ` const __c = __bfl.cpipe(ctx, ent, sliceDraw(K, COMMON)); P.l1 = dev.createBindGroupLayout({ entries: ent });
  P.list = [];
  P.d1 = ctx.addDrawable({
    label: 'close-trees',
    code:  __c ,`,
      );
      E.rep(
        `tex = dev.createTexture({
      size: [A.w, A.h, A.layers],
      format: 'rgba8unorm',
      mipLevelCount: A.mips,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    sliceAtlas(got, tex, dev.queue);
    `,
        `tex =  __bfl.crowns(ctx, got, A, sliceAtlas, () => sliceDraw({ nk: 1, kn: s => s, seam: '' }, COMMON)); if (!tex) { tex = dev.createTexture({
      size: [A.w, A.h, A.layers],
      format: 'rgba8unorm',
      mipLevelCount: A.mips,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    sliceAtlas(got, tex, dev.queue);
     } `,
      );
      E.rep(
        `res.push(
        { binding: 5, resource: tex.createView({ dimension: '2d-array' }) },`,
        ` if (tex.more) res.push(...tex.more); res.push(
        { binding: 5, resource: tex.createView({ dimension: '2d-array' }) },`,
      );
    },
  },
  {
    id: 'grove',
    f: P + 'trees/grove/index.js',
    far: [
      P + 'trees/grove/spraywgsl.js',
      'var A = textureSampleLevel(tA, sLin, uv, lt);',
      'A = mix(textureSampleLevel(tA, sLin, uvA, la), textureSampleLevel(tA, sLin, uvB, lb), i.k.z); }',
      'if (a <= fract(n0 + i.id.z * 7.31)) { discard; }',
      'let W2 = textureSampleLevel(tA, sLin, uv, ',
      'TW = 128, TH = 256, MIPS = 6,',
    ],
    go: (E) => {
      E.rep(
        `const l1 = mkLay(dev, [
      [0, 'r', V],
      [2, 'r', V],
      [3, 'r', V],
      [4, 'u', VF],
      [5, 'r', V],
      [6, 'r', V],
      [7, 't', FR],
      [8, 't', FR],
    ])`,
        `const  __g = __bfl.gpipe(ctx, DRAW(seamWGSL(ctx), BODY) , [
      [0, 'r', V],
      [2, 'r', V],
      [3, 'r', V],
      [4, 'u', VF],
      [5, 'r', V],
      [6, 'r', V],
      [7, 't', FR],
      [8, 't', FR],
    ]) , l1 = mkLay(dev, __g.spec) `,
      );
      E.rep('code: DRAW(seamWGSL(ctx), BODY), bindGroupLayout: l1,', 'code: __g.code, bindGroupLayout: l1,');
      E.rep(
        '[8, atlas.B.createView()],\n    ]);',
        `[8, atlas.B.createView()] , ...(atlas.A.more || []) ,
    ]);`,
      );
    },
  },
  {
    id: 'cards',
    of: 'grove',
    f: P + 'trees/grove/cards.js',
    go: (E) => {
      E.has('const per = 2,\n    strips = [];', "import { BAKE, HALF, TW, TH, MIPS, SPLIT } from './spraywgsl.js';");
      E.rep(
        'const A = atlas(),\n    B = atlas();',
        `const  __g = __bfl.grove(ctx, W, H, 2 * TH, MIPS), A = __g ? __g.A :  atlas(),
    B = atlas();`,
      );
      E.rep(
        'for (let r = 0; r < rows; r += per) {',
        `const __s = __g?.begin(B), __m = []; if (__s) for (let m = 1; m < MIPS; m++) __m.push(grp(__s.va[m - 1], __s.vb[m - 1]));
    for (let r = 0; r < rows; r += per) {`,
      );
      E.rep(
        `for (const [s, d] of [
        [q0, A],
        [q1, B],
      ])
        e.copyTextureToTexture({ texture: s }, { texture: d, origin: [0, r * TH] }, [W, per * TH]);`,
        ` if (__s) { e.copyTextureToTexture({ texture: q0 }, { texture: __s.a }, [W, per * TH]); e.copyTextureToTexture({ texture: q1 }, { texture: __s.b }, [W, per * TH]); e.copyTextureToTexture({ texture: q1 }, { texture: B, origin: [0, r * TH] }, [W, per * TH]);
      for (let m = 1; m < MIPS; m++) { const p = e.beginRenderPass({ colorAttachments: [att(__s.va[m]), att(__s.vb[m])] }); p.setPipeline(p2); p.setBindGroup(0, __m[m - 1]); p.draw(3); p.end(); }
      __s.put(e, r * TH); } else for (const [s, d] of [
        [q0, A],
        [q1, B],
      ])
        e.copyTextureToTexture({ texture: s }, { texture: d, origin: [0, r * TH] }, [W, per * TH]);`,
      );
      E.rep(
        `for (let m = 1; m < MIPS; m++) {
      const p = e.beginRenderPass({ colorAttachments: [att(mip(A, m)), att(mip(B, m))] });`,
        `for (let m = 1; !__s && m < MIPS; m++) {
      const p = e.beginRenderPass({ colorAttachments: [att(mip(A, m)), att(mip(B, m))] });`,
      );
      E.rep('return [s0, s1, sd, q0, q1];', 'return [s0, s1, sd, q0, q1, ...(__s ? [{ destroy: __s.end }] : [])];');
    },
  },
];
//</DEF>
const files = {};
for (const D of DEFS)
  if (['crowns', 'grove', 'cards'].includes(D.id))
    (files[D.f] ||= []).push((s) => {
      if (!on(D.of || D.id)) return null;
      try {
        const E = ed(s);
        D.go(E);
        edited.add(D.id);
        return E.s;
      } catch (e) {
        why(D.of || D.id, String(e.message || e));
        return null;
      }
    });

S = register({
  name: 'flite',
  alias: '__bfl',
  files,
  api,
  start: (S, q) => {
    const G = globalThis;
    for (const k of Object.keys(G))
      if (
        /^(flintRec|__forgeRec|__bm(Rec|Learn)|__(canopy|hidden)Probe|__brisk\w*(Rec|Probe|Check|Learn))$/.test(k) &&
        G[k]
      )
        throw 'recording';
    const k = q.get('brisk.flite.skip');
    try {
      skip = k ? new RegExp(k) : null;
    } catch {
      skip = null;
    }
    const l2 = q.get('brisk.flite2'),
      lite = l2 === '0' ? 0 : l2 ? +l2 + 1 : G.__briskFlite2 || 0;
    lv = +q.get('brisk.flite') > 1 ? +q.get('brisk.flite') : lite || 1;
    if (!LEVELS[lv]) lv = 1;
    if (G.__briskFlite2) (G.__briskStats ||= {}).flite2 = { on: lv > 1 ? 1 : 0, lv };
    Object.assign(S.stats, { lv, MB: 0, crowns: 0, grove: 0 });
    wantBC();
  },
});
export default S;
