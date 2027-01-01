import { load, mkBuf, compile } from '../core.js';
import { solution, irradiance } from '../bake/shared.js';
import * as W from './wgsl.js';

const LOOK = {
  steel: 0.1,
  steelR: 0.14,
  film: 1.0,
  filmR: 0.07,
  patchy: 0.85,
  flat: 0.4,
  crown: 0.8,
  crust: 0.9,
  foodAA: 0.15,
  hardAA: 0.4,
  floor: 0.35,
  ladle: 1.4,
  ladleR: 0.7,
  food: 1.6,
  foodR: 0.1,
  flame: 0.1,
  stallR: 0.7,
  stallF: 1.4,
  stallC: 1.6,
  matte: 0.6,
  wetR: 0.1,
  occK: 6,
  occG: 0.6,
  occF: 0.6,
  wetK: 1.2,
  aniso: 1,
  coatR: 0.8,
  wetP: 0.5,
  satR: 0.5,
  satF: 0.9,
  satW: 0.32,
  alR: 0.55,
  alF: 2.2,
  alAn: 0.8,
  alW: 0.27,
};

const hf = new Float32Array(1),
  hu = new Uint32Array(hf.buffer);
const half = (x) => {
  hf[0] = x;
  const b = hu[0],
    e = ((b >>> 23) & 255) - 112;
  return e <= 0 ? 0 : e > 30 ? 0x7bff : (e << 10) | ((b >>> 13) & 1023);
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const DEC = Float32Array.from({ length: 256 }, (_, i) => (2 ** ((i / 255) * 12) - 1) / 64);
const DECH = Uint16Array.from(DEC, half);
const DIST = Float32Array.from({ length: 256 }, (_, i) => (2 ** ((i / 255) * 8) - 1) / 8);

function build(d, D) {
  const H = D.H,
    N = H.N,
    np = H.probes.length,
    nt = np * 6 * N * N,
    R = { own: [], mb: 0 };
  const tex = (o, bytes) => {
    const t = d.createTexture(o);
    R.own.push(t);
    R.mb += bytes / 1e6;
    return t;
  };
  const SM = 5,
    src = d.createTexture({ size: [N, N, np * 6], mipLevelCount: SM, format: 'rgba16float', usage: 6 });
  let cur = new Float32Array(nt * 4);
  for (let i = 0; i < nt; i++) {
    cur[i * 4] = DEC[D.pc[i]];
    cur[i * 4 + 1] = DEC[D.pc[nt + i]];
    cur[i * 4 + 2] = DEC[D.pc[2 * nt + i]];
    cur[i * 4 + 3] = DIST[D.pd[i]];
  }
  for (let m = 0, n = N; m < SM; m++, n >>= 1) {
    const h = new Uint16Array(cur.length);
    for (let i = 0; i < cur.length; i++) h[i] = half(cur[i]);
    d.queue.writeTexture({ texture: src, mipLevel: m }, h, { bytesPerRow: n * 8, rowsPerImage: n }, [n, n, np * 6]);
    const k = n >> 1,
      nx = new Float32Array(np * 6 * k * k * 4);
    for (let f = 0; f < np * 6; f++)
      for (let y = 0; y < k; y++)
        for (let x = 0; x < k; x++) {
          const a = ((f * n + 2 * y) * n + 2 * x) * 4,
            o = ((f * k + y) * k + x) * 4;
          for (let c = 0; c < 4; c++)
            nx[o + c] = 0.25 * (cur[a + c] + cur[a + 4 + c] + cur[a + n * 4 + c] + cur[a + n * 4 + 4 + c]);
        }
    cur = nx;
  }
  R.src = src;
  R.env = tex({ size: [N, N, np * 6], mipLevelCount: W.MIPS, format: 'rgba16float', usage: 4 | 16 | 2 }, nt * 8 * 1.34);
  R.envV = R.env.createView({ dimension: 'cube-array' });
  {
    let [nx, ny, nz] = H.field.n;
    const n = nx * ny * nz,
      L = 4;
    R.field = tex(
      { size: [nx, ny, nz], dimension: '3d', mipLevelCount: L, format: 'rgba16float', usage: 6 },
      n * 8 * 1.15,
    );
    let c = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) c[i * 4 + k] = DEC[D.fb[k * n + i]];
      c[i * 4 + 3] = D.fb[3 * n + i] / 255;
    }
    for (let m = 0; m < L; m++) {
      const h = new Uint16Array(c.length);
      for (let i = 0; i < c.length; i++) h[i] = half(c[i]);
      d.queue.writeTexture({ texture: R.field, mipLevel: m }, h, { bytesPerRow: nx * 8, rowsPerImage: ny }, [
        nx,
        ny,
        nz,
      ]);
      if (m === L - 1) break;
      const ax = nx >> 1,
        ay = ny >> 1,
        az = nz >> 1,
        o = new Float32Array(ax * ay * az * 4);
      for (let z = 0; z < az; z++)
        for (let y = 0; y < ay; y++)
          for (let x = 0; x < ax; x++) {
            const q = ((z * ay + y) * ax + x) * 4;
            let w = 0;
            for (let j = 0; j < 8; j++) {
              const s = (((2 * z + (j >> 2)) * ny + 2 * y + ((j >> 1) & 1)) * nx + 2 * x + (j & 1)) * 4,
                k = c[s] + c[s + 1] > 0 ? 1.25 - c[s + 3] : 0;
              o[q] += c[s] * k;
              o[q + 1] += c[s + 1] * k;
              o[q + 2] += c[s + 2] * k;
              o[q + 3] += c[s + 3] / 8;
              w += k;
            }
            if (w > 0) {
              o[q] /= w;
              o[q + 1] /= w;
              o[q + 2] /= w;
            }
          }
      c = o;
      nx = ax;
      ny = ay;
      nz = az;
    }
    R.fieldV = R.field.createView();
  }
  {
    const [nx, ny, nz] = H.vis.n,
      n = nx * ny * nz,
      m = H.lights.length,
      S = Math.max(1, Math.ceil(m / 4)),
      b = new Uint8Array(n * S * 4);
    for (let k = 0; k < m; k++) {
      const o = (k >> 2) * n * 4 + (k & 3);
      for (let i = 0; i < n; i++) b[o + i * 4] = D.vb[k * n + i];
    }
    R.vis = tex({ size: [nx, ny, nz * S], dimension: '3d', format: 'rgba8unorm', usage: 6 }, b.length);
    d.queue.writeTexture({ texture: R.vis }, b, { bytesPerRow: nx * 4, rowsPerImage: ny }, [nx, ny, nz * S]);
    R.visV = R.vis.createView();
  }
  {
    const [nx, ny, nz] = H.kgrid.n;
    R.kg = tex({ size: [nx, ny, nz], dimension: '3d', format: 'rgba8unorm', usage: 6 }, D.kb.length);
    d.queue.writeTexture({ texture: R.kg }, D.kb, { bytesPerRow: nx * 4, rowsPerImage: ny }, [nx, ny, nz]);
    R.kgV = R.kg.createView();
  }
  {
    const [nx, ny, nz] = H.gvis.n,
      S = [nx, ny, nz * Math.max(1, Math.ceil((H.far || []).length / 4))];
    R.gv = tex({ size: S, dimension: '3d', format: 'rgba8unorm', usage: 6 }, D.gb.length);
    d.queue.writeTexture({ texture: R.gv }, D.gb, { bytesPerRow: nx * 4, rowsPerImage: ny }, S);
    R.gvV = R.gv.createView();
  }
  {
    const n = H.food.n,
      h = new Uint16Array(n * n * 4);
    for (let i = 0; i < n * n; i++) {
      for (let c = 0; c < 3; c++) h[i * 4 + c] = DECH[D.food[i * 4 + c]];
      h[i * 4 + 3] = half((D.food[i * 4 + 3] / 255) * 0.2);
    }
    R.food = tex({ size: [n, n], format: 'rgba16float', usage: 6 }, h.byteLength);
    d.queue.writeTexture({ texture: R.food }, h, { bytesPerRow: n * 8 }, [n, n]);
    R.foodV = R.food.createView();
  }
  return R;
}

async function prefilter(d, R, H) {
  const mod = await compile(d, W.FILTER, 'refl-filter');
  const pipe = await d.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module: mod, entryPoint: 'vq' },
    fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
  });
  const smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }),
    sv = R.src.createView({ dimension: 'cube-array' });
  const np = H.probes.length,
    cnt = np * W.MIPS * 6,
    U = new Float32Array(cnt * 64),
    ub = mkBuf(d, U.byteLength, 64),
    e = d.createCommandEncoder();
  let i = 0;
  for (let k = 0; k < np; k++)
    for (let m = 0; m < W.MIPS; m++)
      for (let f = 0; f < 6; f++, i++) {
        const n = H.N >> m,
          r = W.roughOf(m);
        U.set([f, n, r * r, k, H.N, m < 3 ? 48 : 96, m, 0], i * 64);
        const g = d.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: ub, offset: i * 256, size: 32 } },
            { binding: 1, resource: sv },
            { binding: 2, resource: smp },
          ],
        });
        const p = e.beginRenderPass({
          colorAttachments: [
            {
              view: R.env.createView({
                dimension: '2d',
                baseArrayLayer: k * 6 + f,
                arrayLayerCount: 1,
                baseMipLevel: m,
                mipLevelCount: 1,
              }),
              loadOp: 'clear',
              storeOp: 'store',
            },
          ],
        });
        p.setPipeline(pipe);
        p.setBindGroup(0, g);
        p.draw(3);
        p.end();
      }
  d.queue.writeBuffer(ub, 0, U);
  d.queue.submit([e.finish()]);
  d.queue.onSubmittedWorkDone().then(() => {
    ub.destroy();
    R.src.destroy();
  });
}

function blockEnd(code, from) {
  let i = code.indexOf('{', from),
    n = 0;
  for (; i < code.length; i++) {
    const c = code[i];
    if (c === '{') n++;
    else if (c === '}' && --n === 0) return i + 1;
  }
  return -1;
}
function drop(E, start) {
  const i = E.code.indexOf(start);
  if (i < 0) return false;
  const j = blockEnd(E.code, i);
  if (j < 0) return false;
  E.code = E.code.slice(0, i) + E.code.slice(j);
  return true;
}

export async function world(G, cfg) {
  const t0 = performance.now();
  const [D] = await Promise.all([load(new URL('./refl.bin', import.meta.url)), solution()]);
  const H = D.H,
    S = G.S,
    K = { ...LOOK, ...cfg };
  const useK = cfg.kitchen !== 0,
    useS = cfg.stall !== 0;
  if (useS) {
    const off = () => {
      const O = globalThis.__optics;
      if (O) {
        O.on = false;
        O.lay = O.grp = O.scene = null;
      }
    };
    off();
    if (S.opts) {
      try {
        S.opts.optics = 0;
      } catch (e) {}
    }
    G.__grOff = off;
    if (S.stall2) {
      S.stall2.user = S.stall2.user || {};
      S.stall2.user.refl = 0;
      S.stall2.user.reflDiv = 5;
    }
  }
  if (useK) S.lightMirror = { ...(S.lightMirror || {}), cards: [], keep: 0 };
  const ALL = [...H.lights, ...(H.far || [])],
    nl = Math.max(1, ALL.length),
    SIZE = (W.HEAD + nl * 5) * 4;
  const UK = new Float32Array(SIZE),
    US = new Float32Array(SIZE);
  const C = H.probes[0].p,
    E = [0, 0, 0];
  ALL.forEach((l, i) => {
    const kv = l.kv || 0,
      e = irradiance(l, C);
    for (let c = 0; c < 3; c++) E[c] += e[c] * kv;
    UK.set(
      [
        ...l.pos,
        l.r,
        ...l.I,
        l.size || l.r,
        ...(l.dir || [0, -1, 0]),
        l.dir ? (l.cone ? Math.cos(l.cone) : -3) : -2,
        l.cone ? Math.cos(l.inner ?? l.cone / 2) : -1,
        l.reach || 0,
        l.spill || 0,
        kv,
        ...(l.axis || [1, 0, 0]),
        l.rect ? -l.rect : l.axis && l.len ? l.len / 2 : 0,
      ],
      (W.HEAD + i * 5) * 4,
    );
    if (l.rect) UK[(W.HEAD + i * 5) * 4 + 14] = l.grad || 0;
  });
  H.probes.forEach((p, i) => UK.set([...p.p, lum(p.mean)], 32 + i * 4));
  const look = () => {
    const f0 = [K.steel, K.steel * 0.86, K.steel * 0.72];
    UK.set([K.steel, K.steelR, K.film, K.filmR, K.ladle, K.ladleR, K.food, K.foodR], 8);
    UK.set(
      [
        ...E.map((x) => (x * 0.02) / Math.PI),
        0,
        ...E.map((x) => (x * 0.03) / Math.PI),
        0,
        ...f0.map((x) => x + 0.03),
        0,
        ...E.map((x) => x / Math.PI),
        0,
      ],
      16,
    );
    UK[19] = K.patchy;
    UK[23] = K.flat;
    UK[27] = K.crown;
    const KO = (W.HEAD - 8) * 4;
    UK.set([0, 0, 0, 0, K.crust, K.foodAA, K.hardAA, 0, K.floor, 0, 0, 0], KO);
    UK[3] = H.out;
    UK[2] = K.debug || 0;
    UK[6] = K.only ? 1 : 0;
    UK[7] = K.dbg || 0;
    US.set(UK.subarray(8, 64), 8);
    US.set(UK.subarray(W.HEAD * 4), W.HEAD * 4);
    US.set(
      [
        K.occK,
        K.occG,
        0,
        K.occF,
        K.wetK,
        K.aniso,
        0,
        K.coatR,
        K.wetP,
        K.satR,
        K.satF,
        K.satW,
        K.alR,
        K.alF,
        K.alAn,
        K.alW,
      ],
      KO,
    );
    US[KO + 16] = K.live || 0;
    US[2] = K.debug || 0;
    US[3] = 1;
    US[6] = K.only ? 1 : 0;
    US[7] = K.dbg || 0;
    US[8] = K.stallR;
    US[9] = K.stallF;
    US[10] = K.stallC;
    US[11] = K.wetR;
    US[12] = K.matte;
  };
  look();
  let R = null,
    d = null,
    filtered = null,
    full = -1;
  const claim = (t) => [
    G.claim(t, 'refl', 0, { buffer: { type: 'uniform' } }, () => (t === 'stall' ? R.us : R.uk)),
    G.claim(t, 'refl', 1, { texture: { viewDimension: 'cube-array' } }, () => R.envV),
    G.claim(t, 'refl', 2, { texture: { viewDimension: '3d' } }, () => R.fieldV),
    G.claim(t, 'refl', 3, { texture: { viewDimension: '3d' } }, () => (t === 'stall' ? R.visV : R.kgV)),
    t === 'kitchen'
      ? G.claim(t, 'refl', 4, { texture: {} }, () => R.foodV)
      : G.claim(t, 'refl', 4, { texture: { viewDimension: '3d' } }, () => R.gvV),
  ];
  const BK = useK ? claim('kitchen') : null,
    BS = useS ? claim('stall') : null;
  const codeK = useK ? W.kitchen(H, BK) : '',
    codeS = useS ? W.stall(H, BS) : '';
  const put = () => {
    if (!R) return;
    d.queue.writeBuffer(R.uk, 0, UK);
    d.queue.writeBuffer(R.us, 0, US);
  };
  const ensure = () => (filtered ||= prefilter(d, R, H));
  const P = G.add('refl', {
    info: { rev: H.rev, lights: H.lights.length, probes: H.probes.length, loadMs: Math.round(performance.now() - t0) },
    cost: [
      [0, 0.7],
      [0.5, 0.9],
      [1, 1.5],
    ],
    look: Object.defineProperties(
      {},
      {
        ...Object.getOwnPropertyDescriptors(K),
        flame: { enumerable: true, get: () => (G.parts.fire && !G.parts.fire.dead ? 0 : K.flame) },
      },
    ),
    set(o) {
      Object.assign(K, o);
      look();
      full = -1;
      put();
    },
    quality(q) {
      UK[0] = K.level ?? (q < 0.25 ? 0 : q < 0.7 ? 1 : q < 0.95 ? 2 : 3);
      P.info.level = UK[0];
      if (R) d.queue.writeBuffer(R.uk, 0, UK, 0, 4);
    },
    bind(dev) {
      d = dev;
      if (G.__grOff) G.__grOff();
      const t1 = performance.now();
      R = build(d, D);
      R.uk = mkBuf(d, UK, 64);
      R.us = mkBuf(d, US, 64);
      R.own.push(R.uk, R.us);
      P.info.gpuMB = +R.mb.toFixed(1);
      P.info.buildMs = Math.round(performance.now() - t1);
      ensure().catch((e) => G.fail('refl', e));
    },
    async init() {
      await ensure();
      if (G.__grOff) G.__grOff();
    },
    dispose() {
      if (R) R.own.forEach((x) => x.destroy());
    },
    shared: () => (R ? { H, R, W, K } : null),
  });
  if (K.debug || K.only)
    P.post = (e) => {
      const t = G.host.RT.tex.col;
      if (!P.cap) P.cap = d.createTexture({ size: [t.width, t.height], format: t.format, usage: 1 | 2 | 4 });
      e.copyTextureToTexture({ texture: t }, { texture: P.cap }, [t.width, t.height]);
    };
  if (useK) {
    P.kitchenPre = (e, t, cam, F, X) => {
      const fire = X.K.fire;
      let n = 0;
      if (
        K.flame > 0 &&
        !P.fireOwned &&
        !(G.parts.fire && !G.parts.fire.dead) &&
        fire &&
        fire.lights &&
        !(cam && cam.calm) &&
        !K.debug
      ) {
        const lv = G.fire && G.fire.level ? G.fire.level(t) : fire.power(t);
        if (lv > 0.01) {
          const L = (fire.lights(t) || [])
            .filter((l) => lum(l.I) > 0.02)
            .sort((a, b) => lum(b.I) - lum(a.I))
            .slice(0, W.NF);
          for (const l of L) {
            UK.set([...l.pos, Math.max(0.08, l.r || 0.12), ...l.I.map((x) => x * K.flame), 0], 64 + n * 8);
            n++;
          }
        }
      }
      if (n || UK[4]) {
        UK[4] = n;
        d.queue.writeBuffer(R.uk, 16, UK, 4, 4);
        if (n) d.queue.writeBuffer(R.uk, 256, UK, 64, n * 8);
      }
    };
    P.kitchen = (E, info) => {
      if (E.has('gSp')) P.fireOwned = true;
      let pre = '',
        post = '';
      const GK = G.parts.kitchen;
      if (GK && E.has('let gkG = gkFetch(') && E.has('var gkCoat')) {
        const ids = (GK.info && GK.info.lights) || [],
          KO = (W.HEAD - 4) * 4;
        for (let k = 0; k < 16; k++) UK[KO + k] = H.lights[k] ? ids.indexOf(H.lights[k].id) : -1;
        put();
        const gone =
          !E.has('spec += gkA.s') ||
          E.opt('let ndl = dot(M.n, L.l);', 'if (gkU[0].x > -1.0) { return; } let ndl = dot(M.n, L.l);') ||
          E.opt(/spec \+= gkA\.s \* gkGain; wspec \+= gkA\.ws \* gkGain;/, '');
        if (gone) {
          const seen = E.has('var<private> gkSeenOn');
          pre = `${seen ? 'grGV4 = gkSeen; grGOn = gkSeenOn;' : 'grGV4 = gkG.vis; grGOn = true;'} grGOpen = select(1.0, max(gkG.open, 0.0), gkG.inner); var grM = s; if (food) { grM.coat = gkCoat; grM.crough = 0.0; } `;
          if (/gkGain = [0-9.]+ \* gkU\[0\]\.x/.test(E.code)) post = ' * gkU[0].x';
          P.info.kitchenCache = true;
        }
      }
      const i0 = E.code.indexOf('@fragment fn fs(');
      let head = E.code.slice(0, i0);
      E.code = E.code.slice(i0);
      const A = 'let r = reflect(-v, n);';
      if (!E.has(A)) throw new Error('missing ' + A);
      const a = E.code.indexOf(A);
      let b = E.code.indexOf('var pool = 1.0;', a);
      if (b < 0) {
        b = E.code.indexOf('col = (col + min(spec', a);
        if (b < 0) throw new Error('missing end of specular block');
        if (E.code.slice(b - 12, b) === 'let aD = col; '.slice(2)) b -= 12;
      }
      E.code =
        E.code.slice(0, a) +
        (pre
          ? `${pre}let grS = grKitchen(i, grM, n0, v, n, cn, kv)${K.debug ? '' : post};\n  `
          : 'let grS = grKitchen(i, s, n0, v, n, cn, kv);\n  ') +
        E.code.slice(b);
      E.opt('if (i.m == 10u) { spec = steelSpec(s, spec, wspec); }', 'spec += wspec;');
      E.opt('if (i.m == 27u) { spec += ladleSheen(s, i, n, v, nv, so); }', '');
      E.opt(
        'if (ndl > 0.0) {',
        K.flame > 0 ? 'if (ndl > 0.0 && fire && L.x.z > 1.5 && L.x.z < 2.5) {' : 'if (ndl > 0.0 && fire) {',
      );
      if (info.hard)
        E.rep(/var s = ([^;\n]*material\(i, n0, v, fw\)[^;\n]*);/, (_, x) => `var s = grMat(${x}, i, n0);`);
      let add = `\n  ${K.only ? 'col = vec3f(0);' : ''} col += min(grS, vec3f(60.0)) * grU.q.w;${K.debug ? ' return vec4f(grS, 1.0);' : ''}`;
      const m =
        /col = alt(Steel|Food)\([^;]*;( else \{[^}]*\})?/.exec(E.code) || /col = \(col \+ min\(spec[^;]*;/.exec(E.code);
      if (!m) throw new Error('missing sum');
      if (m[1] === 'Food' && head.includes('var<private> gkGloss')) {
        E.code = E.code.slice(0, m.index) + 'gkGloss = min(grS, vec3f(60.0)) * grU.q.w; ' + E.code.slice(m.index);
      } else E.code = E.code.slice(0, m.index + m[0].length) + add + E.code.slice(m.index + m[0].length);
      const body = E.code;
      E.code = head;
      for (const fn of ['cards', 'steelGlint', 'foodGlint', 'dishGlint', 'ladleSheen'])
        if (E.has('fn ' + fn + '(')) E.body(fn, 'return vec3f(0);');
      if (E.has('fn steelSpec(')) E.body('steelSpec', 'return spec0 + wspec0;');
      if (E.has('fn altSteel(')) E.body('altSteel', 'return plain;');
      if (E.has('fn fkPost(')) {
        E.opt(/const FK_GRADED = true;/, 'const FK_GRADED = false;');
        E.opt(/const FK_GRADED_OUT = true;/, 'const FK_GRADED_OUT = false;');
        E.opt(
          'return col * select(fkK, 1.0, (fkKind == 1u && FK_GRADED) || (fkKind == 2u && FK_GRADED_OUT));',
          'if (fkKind == 1u) { return fkTop(col * fkGloss()); } if (fkKind == 2u) { return fkOutL(col, vec3f(0)); } return col * fkK;',
        );
        if (E.has('var<private> gkSeen'))
          E.opt(
            'fn fkKey() -> f32 { return mix(0.4, 1.0, 1.0); }',
            'fn fkKey() -> f32 { return mix(0.4, 1.0, sat(gkSeen.x)); }',
          );
      }
      if (E.has('fn altPreSteel(')) E.body('altPreSteel', 'return s0;');
      E.body('env', 'return grTap(0, d, r);');
      E.code += codeK + W.kitchenMain(info.food, info.hard, (head + body).includes('var<private> hN0')) + '\n' + body;
      if (E.has('fn fkInW(') && E.has('fn fkInT('))
        E.opt(
          'let W = textureSampleLevel(wearT, lin, uv, 0.0); let T = textureSampleLevel(wokT, lin, uv, 0.0);',
          'let W = fkInW(textureSampleLevel(wearT, lin, uv, 0.0)); let T = fkInT(textureSampleLevel(wokT, lin, uv, 0.0));',
        );
    };
  }
  if (useS) {
    P.stallDraw = (e, t, cam, F, U) => {
      const host = G.host,
        rt = G.stallCtx && G.stallCtx.rt();
      const f =
        K.full !== undefined ? +K.full : (F && F.samples > 1) || (host && host.RT && rt && rt !== host.RT) ? 1 : 0;
      if (f !== full) {
        full = f;
        US[1] = f;
        d.queue.writeBuffer(R.us, 0, US, 0, 4);
        P.info[f ? 'plates' : 'free'] = (P.info[f ? 'plates' : 'free'] || 0) + 1;
      }
    };
    P.stall = (E, info) => {
      const i0 = E.code.indexOf('@fragment fn fs(');
      const head = E.code.slice(0, i0);
      E.code = E.code.slice(i0);
      E.opt('if (k < 3) { acc.s += t1.s; }', 'if (k < 3) { }');
      E.opt(
        /if \(L\.ax\.w > 0\.0 \|\| L\.p\.w > 0\.04\) \{ var t2: Acc;[^\n]*\} else \{ acc\.s \+= t1\.s; \}/,
        'if (k == 3) { acc.s += t1.s; }',
      );
      E.opt(
        'shade1(&acc, s, n, v, l, E * vis, a, ca, Tn, nv, min(0.25, L.p.w / d * 0.5)); }',
        '{ var t7: Acc; t7.d = vec3f(0); t7.s = vec3f(0); shade1(&t7, s, n, v, l, E * vis, a, ca, Tn, nv, 0.1); acc.d += t7.d; } }',
      );
      drop(E, 'if (dw > 0.05) { var t3: Acc;');
      drop(E, 'if (u.k7.x > 0.0 && i.w.y < 0.06');
      drop(E, 'if (u.k8.w > 0.0 && near');
      E.opt(/acc\.s \+= t6\.s[^;]*;/, '');
      E.cut(
        '// environment',
        'if (isGlass && u.k8.z > 0.0 && u.k3.z < 0.5) {',
        `// environment
  let so = sat(pow(nv + ao, exp2(-16.0 * s.rough - 1.0)) - 1.0 + ao);
  //
  let grM = s.metal;
  let grL0 = max(lum(s.f0), 1e-3);
  var grA0 = mix(a, max(a * grU.q3.x * grU.q3.x, min(a, 0.03)), grM);
  var grF0 = s.f0 * mix(1.0, min(grU.q3.y, max(1.0, 0.66 / grL0)), grM);
  var grT = vec4f(Tn, s.aniso * grU.k[1].y);
  var grW = -1.0;
  if (mat == 1u) {
    //
    let sr = grU.k[2].y; grA0 = mix(a, max(a * 0.8, sqrt(pow(sr, 4.0) + kv)), grM);
    grF0 = s.f0 * mix(1.0, grU.k[2].z, grM);
    grT.w *= 0.7; grW = grU.k[2].w;
    //
    if (abs(n0.y) < 0.6) {
      grA0 = mix(a, max(a * 0.55, 0.09), grM); grF0 = min(mix(s.f0, vec3f(lum(s.f0)), 0.3), vec3f(0.9));
      grT = vec4f(0, 1, 0, 0.9 * grM); grW = 0.22;
    }
  } else if (mat == 2u) {
    //
    let ar = grU.k[3].x; grA0 = mix(a, max(a * ar * ar, min(a, 0.03)), grM);
    grF0 = min(s.f0 * mix(1.0, min(grU.k[3].y, max(1.0, 0.85 / grL0)), grM), vec3f(0.92));
    if (abs(n0.y) < 0.7) { grT = vec4f(0, 1, 0, max(s.aniso, grU.k[3].z) * grM); }
    grW = grU.k[3].w;
  }
  //
  let grG = max(grA0, 0.002);
  let grA = select(grG, mix(a, grW * grW, grM), grW > 0.0);
  let grWet = wetM >= 0.0 || (i.w.y < 0.06 && mat == 15u);
  let grC = select(0.04, 0.025, grWet);
  var grK = select(min(1.0, s.coat * grU.q3.z), min(1.0, mix(s.coat, smoothstep(0.25, 0.75, s.coat), grU.k[2].x) * grU.k[1].x), grWet);
  var grCa = select(max(ca * grU.k[1].w * grU.k[1].w, min(ca, 0.006)), max(ca, grU.q3.w * grU.q3.w), grWet);
  grAn = grT;
  //
  let grB = select(grF0, grF0 * (1.0 - 0.7 * grK), grWet);
  var grI = lum(i.irr);
  for (var k = 0; k < 2; k++) {
    let L = u.L[k];
    if (L.I.w > 0.5 && i.vis[k] > 0.0) {
      let dv = L.p.xyz - i.w; let d2 = dot(dv, dv);
      grI += lum(L.I.rgb) / (d2 + L.p.w * L.p.w) * i.vis[k] * max(dot(n0, dv * inverseSqrt(d2)), 0.15) * 0.7;
    }
  }
  //
  let grS = grStall(i.w, n0, n, v, grB, grG, select(grK, 1.0, isGlass && s.coat > 0.5), grCa, select(grC, 0.05, isGlass), i.vis.xy, so, grI);
  grAn = vec4f(0);
  let envC = grS / max(grBRDF(vec3f(0.04), sqrt(ca), nv), vec3f(0.02));
  acc.s += grS * mix(1.0, cav, 0.7);
`,
      );
      E.opt(/acc\.s \+= envC \* \(0\.03 \+ 0\.35[^;]*;/, '');
      E.opt('acc.s += min(gcol, vec3f(8.0)) * gk; }', '}');
      E.opt(/if \(gk > 0\.01\) \{/, 'if (false) {');
      if (K.debug)
        E.rep(
          'return vec4f(col, 1.0);',
          K.debug > 1
            ? 'return vec4f(select(vec3f(lum(s.f0), s.rough, s.metal), vec3f(s.coat, s.coatRough, lum(s.alb)), grU.q.z > 1.5), 1.0);'
            : 'return vec4f(grS, 1.0);',
        );
      else if (K.only) E.rep('return vec4f(col, 1.0);', 'return vec4f(grS * u.k0.x, 1.0);');
      const body = E.code;
      E.code = head;
      if (E.has('fn wetGlint(')) E.body('wetGlint', 'return 0.0;');
      E.body('envAt', 'return grCheap(grPick(w), w, r, rough);');
      E.code += codeS + '\n' + body;
    };
  }
}
