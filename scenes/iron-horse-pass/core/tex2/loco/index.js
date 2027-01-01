//
//
//
//
import { tex2 } from '../index.js';
import { GEN, N, TILE } from './gen.js';
import { build } from './plates.js';
import { wgsl, AT, BIND, PBIND, UBIND, NU } from './wgsl.js';

const COARSE = 3,
  MIPS = Math.log2(N) + 1,
  STRIP = 64,
  FAR = 0.04,
  BUDGET = 65536;
let S = null,
  atlas = null,
  REG = null;

/*                                                                              */
export function attach(mods, hq) {
  try {
    const i = mods.indexOf(hq);
    if (i < 0) return;
    mods[i] = { ...hq, load: (ctx, dev) => (atlas = Promise.resolve().then(() => hq.load(ctx, dev))) };
    mods.push({ load });
  } catch (e) {
    console.warn('train: fine finish unavailable', e?.message || e);
  }
}
export const live = () => !!S;

//
const BOX = [
  [
    [-14.6, 0, -1.5],
    [0, 4.6, 1.5],
  ],
  [
    [-9.2, 0, -1.5],
    [0, 3.6, 1.5],
  ],
];
function foot(rig, t, cam, scale) {
  let best = Infinity;
  for (let v = 0; v < 2; v++) {
    const o = rig.apply(v, t, [0, 0, 0]),
      d = [cam[0] - o[0], cam[1] - o[1], cam[2] - o[2]];
    let q = 0;
    for (let a = 0; a < 3; a++) {
      const A = rig.apply(v, t, [a === 0 ? 1 : 0, a === 1 ? 1 : 0, a === 2 ? 1 : 0]);
      const x = d[0] * (A[0] - o[0]) + d[1] * (A[1] - o[1]) + d[2] * (A[2] - o[2]);
      const e = Math.max(BOX[v][0][a] - x, 0, x - BOX[v][1][a]);
      q += e * e;
    }
    best = Math.min(best, Math.sqrt(q));
  }
  return Math.max(best, 0.3) / scale;
}

export async function load(ctx, dev) {
  S = null;
  const res = [];
  let scoped = false;
  const errors = () => {
    scoped = false;
    return Promise.all([dev.popErrorScope(), dev.popErrorScope()]);
  };
  try {
    if (ctx.baking || !ctx.engine) return null;
    const T = tex2(ctx);
    if (T.off) return null;
    const t0 = performance.now();
    const pipe = await dev.createComputePipelineAsync({
      label: 't2l-gen',
      layout: 'auto',
      compute: { module: dev.createShaderModule({ code: GEN, label: 't2l-gen' }), entryPoint: 'main' },
    });
    const compileMs = Math.round(performance.now() - t0);
    if (!(await atlas.catch(() => null))) return null;
    dev.pushErrorScope('out-of-memory');
    dev.pushErrorScope('validation');
    scoped = true;
    const keep = (r) => (res.push(r), r);
    const TU = GPUTextureUsage,
      BU = GPUBufferUsage;
    const tex = keep(
      dev.createTexture({
        label: 't2l.finish',
        size: [N, N],
        format: 'rgba8unorm',
        mipLevelCount: MIPS,
        usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING,
      }),
    );
    const { D, reg } = build();
    REG = reg;
    const pb = keep(dev.createBuffer({ label: 't2l.plates', size: D.byteLength, usage: BU.STORAGE | BU.COPY_DST }));
    dev.queue.writeBuffer(pb, 0, D);
    const ub = keep(dev.createBuffer({ label: 't2l.u', size: NU * 16, usage: BU.UNIFORM | BU.COPY_DST }));
    const jobs = [];
    let nj = 0;
    for (let l = 0; l < MIPS; l++) {
      const n = N >> l,
        c = Math.ceil(n / STRIP);
      jobs.push({ at: nj, c, n });
      nj += c;
    }
    const jd = new Uint32Array(nj * 64);
    jobs.forEach((j) => {
      for (let s = 0; s < j.c; s++) jd.set([s * STRIP, j.n, 0, 0], (j.at + s) * 64);
    });
    const jb = keep(dev.createBuffer({ label: 't2l.jobs', size: jd.byteLength, usage: BU.UNIFORM | BU.COPY_DST }));
    dev.queue.writeBuffer(jb, 0, jd);
    const lay = pipe.getBindGroupLayout(0),
      groups = new Array(nj);
    const run = (pass, l, s) => {
      const j = jobs[l],
        k = j.at + s;
      groups[k] ||= dev.createBindGroup({
        layout: lay,
        entries: [
          { binding: 0, resource: { buffer: jb, offset: k * 256, size: 16 } },
          { binding: 1, resource: tex.createView({ baseMipLevel: l, mipLevelCount: 1 }) },
        ],
      });
      pass.setBindGroup(0, groups[k]);
      const rows = Math.min(STRIP, j.n);
      pass.dispatchWorkgroups(Math.ceil(j.n / 8), Math.ceil(rows / 8));
      return j.n * rows;
    };
    {
      const e = dev.createCommandEncoder(),
        c = e.beginComputePass();
      c.setPipeline(pipe);
      for (let l = COARSE; l < MIPS; l++) for (let s = 0; s < jobs[l].c; s++) run(c, l, s);
      c.end();
      dev.queue.submit([e.finish()]);
    }
    const view = tex.createView();
    const bad = (await errors()).find(Boolean);
    if (bad) throw new Error(bad.message);
    const st = { res: COARSE, part: 0, shown: COARSE, want: COARSE, pre: COARSE };
    const stats = { generated: 0, total: 0, prefetched: 0, footprintMm: 0, compileMs };
    const U = new Float32Array(NU * 4),
      last = new Float32Array(NU * 4).fill(-1);
    const levelFor = (m, bias) =>
      m > FAR ? COARSE : Math.max(0, Math.min(COARSE, Math.floor(Math.log2((m * N) / TILE) + bias - 0.75)));
    let preKey = null,
      preFoot = Infinity;
    function frame(fr, rig) {
      if (!fr || !fr.camPos || !rig) return;
      const on = +T.on('loco') || 0,
        bias = +T.bias() || 0;
      stats.generated = 0;
      let live = on;
      if (on > 0) {
        const scale = (fr.pxScale || 1300) * (fr.height && fr.outHeight ? fr.height / fr.outHeight : 1);
        const m = foot(rig, fr.t, fr.camPos, scale);
        if (!(m >= 0)) throw new Error('no position');
        stats.footprintMm = +(m * 1000).toFixed(2);
        const settle = T.settle(fr),
          ah = settle ? null : T.ahead?.(fr);
        if (ah) {
          if (preKey !== ah.t) {
            preKey = ah.t;
            preFoot = foot(rig, ah.t, ah.camPos, (scale * (ah.pxScale || fr.pxScale)) / (fr.pxScale || 1300));
          }
        } else preFoot = Infinity;
        st.want = levelFor(m, bias);
        st.pre = ah ? levelFor(preFoot, bias) : COARSE;
        const target = Math.min(st.want, st.pre);
        if (st.res > target) {
          const e = dev.createCommandEncoder(),
            c = e.beginComputePass({ label: 't2l' });
          c.setPipeline(pipe);
          let used = 0;
          const cap = T.knob('loco', 'budget', BUDGET);
          while (st.res > target && (settle || used < cap)) {
            const l = st.res - 1;
            used += run(c, l, st.part++);
            stats.generated++;
            stats.total++;
            if (l < st.want) stats.prefetched++;
            if (st.part >= jobs[l].c) {
              st.res = l;
              st.part = 0;
            }
          }
          c.end();
          dev.queue.submit([e.finish()]);
        }
        st.shown = settle ? st.res : Math.max(st.res, st.shown - Math.min(0.1, fr.histDt || 0) * 4);
        if (m > FAR * 1.1) live = 0;
      }
      U[0] = live;
      U[1] = bias;
      U[2] = st.shown;
      let same = true;
      for (let i = 0; i < U.length; i++)
        if (U[i] !== last[i]) {
          same = false;
          break;
        }
      if (!same) {
        last.set(U);
        dev.queue.writeBuffer(ub, 0, U);
      }
    }
    const poolMB = +(((N * N * 4 * 4) / 3 + D.byteLength) / 1048576).toFixed(1);
    const api = T.add('loco', {
      stats: () => ({
        poolMB,
        used: COARSE - st.res,
        perLevel: [0, 1, 2, 3].map((l) => (st.res <= l ? 1 : 0)),
        resident: st.res,
        want: st.want,
        ahead: st.pre,
        ...stats,
      }),
      rig: null,
    });
    const off = () => {
      S = null;
      try {
        U[0] = 0;
        dev.queue.writeBuffer(ub, 0, U);
      } catch {}
    };
    S = {
      frame: (fr, rig) => {
        api.rig = rig;
        frame(fr, rig);
      },
      off,
    };
    return {
      bindings: [
        { layout: { binding: BIND, visibility: 2, texture: {} }, entry: { binding: BIND, resource: view } },
        {
          layout: { binding: PBIND, visibility: 2, buffer: { type: 'read-only-storage' } },
          entry: { binding: PBIND, resource: { buffer: pb } },
        },
        {
          layout: { binding: UBIND, visibility: 2, buffer: { type: 'uniform' } },
          entry: { binding: UBIND, resource: { buffer: ub } },
        },
      ],
      res: [
        ...res,
        {
          destroy() {
            S = null;
          },
        },
      ],
    };
  } catch (e) {
    console.warn('train: fine finish unavailable', e?.message || e);
    if (scoped) errors().catch(() => {});
    S = null;
    for (const r of res)
      try {
        r.destroy();
      } catch {}
    return null;
  }
}

export function frame(fr, rig) {
  if (!S) return;
  try {
    S.frame(fr, rig);
  } catch (err) {
    console.warn('train: fine finish stopped', err?.message || err);
    S?.off();
  }
}

/*                                                                                                      */
export function wrap(src) {
  let code = src;
  if (!S) return code;
  try {
    const need = [
      AT.pick,
      AT.out,
      'fn hqArc(',
      'var<private> hqLtr',
      'var<private> hqDt',
      'var<private> hqL2',
      'var<private> hqLod',
      'var<private> hqW',
      'var<private> hqA',
    ];
    if (!need.every((x) => code.includes(x))) {
      console.warn('train: fine finish not fitted');
      return src;
    }
    const tap = /fn hqTap\(c: u32, p: vec2f\) \{\s*let m = hqU\[(\d+)u \+ c \* 2u\]/.exec(code);
    const has = {
      body:
        code.includes(AT.body) &&
        code.includes('var<private> wE: vec3f') &&
        code.includes('var<private> wG: vec2f') &&
        code.includes('var<private> wA: vec3f'),
      gloss: code.includes(AT.gloss) && code.includes('var<private> wbJ: vec3f'),
      cab: code.includes(AT.cab) && code.includes('var<private> wE: vec3f'),
      tank: code.includes(AT.tank),
      work: code.includes(AT.work) && code.includes('var<private> hqWk2'),
      slot: tap && code.includes('var hqT:') ? +tap[1] + 36 : 0,
    };
    const put = (a, b, after) => {
      code = code.replace(a, () => (after ? a + b : b + a));
    };
    put(AT.pick, '  t2l(i, mid, sub, tg, bi, tender, qn, px);\n');
    put(AT.out, '  c *= t2lO;\n', 1);
    if (has.body) put(AT.body, ' t2lBody();', 1);
    if (has.gloss) put(AT.gloss, ' t2lGloss();', 1);
    if (has.cab) put(AT.cab, ' t2lCab();', 1);
    if (has.tank) put(AT.tank, '  t2lTank();\n', 1);
    if (has.work) put(AT.work, ' t2lWork();', 1);
    return code + '\n' + wgsl(REG, has);
  } catch (e) {
    console.warn('train: fine finish not fitted', e?.message || e);
    return src;
  }
}
