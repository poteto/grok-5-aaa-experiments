//
import { CODE, SWAY } from './shader.js';
import { W } from './grow.js';
import * as PLACE from './place.js';
import { bakeLight } from './light.js';
import { makeCapture, fieldFrom, loadSeams } from './surface.js';
import * as LODM from './lod.js';

export const order = 46;
export const params = {
  gain: { value: 1, min: 0.4, max: 2 },
  trans: { value: 1, min: 0, max: 2.5 },
  sway: { value: 1, min: 0, max: 3 },
  occ: { value: 1, min: 0, max: 1 },
  lod: { value: 1, min: 0, max: 1 },
  lodErr: { value: 1, min: 0.1, max: 8 },
  lodForce: { value: -1, min: -1, max: 3 },
  lodShow: { value: 0, min: 0, max: 1 },
};
const TOPO = [
  [2, 1],
  [4, 2],
  [8, 2],
  [6, 1],
];
function indices() {
  const I = [],
    R = [];
  for (const [segs, cols] of TOPO) {
    const first = I.length,
      w = cols + 1;
    for (let r = 0; r < segs; r++)
      for (let c = 0; c < cols; c++) {
        const a = r * w + c,
          b = a + 1,
          d = a + w,
          e = d + 1;
        I.push(a, b, e, a, e, d);
      }
    R.push([first, I.length - first]);
  }
  return { I: new Uint16Array(I), R };
}

export async function init(ctx) {
  const S = ctx.layout.stage || globalThis.__vkStage;
  if (!S) return {};
  const sun = Array.from(S.sun.dir);
  const topo = indices(),
    ib = ctx.buffer(topo.I, 'index');
  const CV = GPUShaderStage.COMPUTE;
  const swayLayout = ctx.device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: CV, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: CV, buffer: { type: 'storage' } },
    ],
  });
  const swayPipe = await ctx.compute({ label: 'sway', code: SWAY, layouts: [swayLayout] });
  ctx.addPass({
    stage: 'pre',
    label: 'sway',
    run(enc, f) {
      if (f.bake) return;
      const p = enc.beginComputePass();
      p.setPipeline(swayPipe);
      p.setBindGroup(0, f.shared());
      for (const k in sets) {
        p.setBindGroup(1, sets[k].sg);
        p.dispatchWorkgroups(Math.ceil(sets[k].nr / 64));
      }
      p.end();
    },
  });
  let lodm = LODM,
    lodCode;
  let mod = PLACE,
    bake = bakeLight,
    code = CODE,
    sets = {},
    field = null,
    seams = null,
    cap = null,
    pending = null,
    shown = true;
  function build(make) {
    const t0 = performance.now();
    const groups = make();
    const t1 = performance.now();
    let total = 0,
      nroot = 0;
    for (const g of groups) {
      bake(g.B, sun, { cell: g.B.lod > 0.7 ? 0.035 : 0.06, ...(g.light || {}) });
      total += g.B.count;
      nroot += g.B.roots.length / 8;
    }
    const t2 = performance.now();
    let O = new Float32Array(Math.max(1, total) * W);
    const Rt = new Float32Array(Math.max(1, nroot) * 8);
    let oi = 0,
      ri = 0;
    const ranges = [];
    let lodSrc = null,
      lodOff = 0;
    for (const g of groups) {
      let skip = null;
      if (g.rec) {
        try {
          lodSrc = lodm.buildSource(g.rec);
          lodOff = ri;
          skip = new Set(lodSrc.roots);
        } catch (e) {
          ctx.warn('lod: ' + e.message);
          lodSrc = null;
        }
      }
      Rt.set(g.B.roots, ri * 8);
      const r = { cls: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] };
      for (const p of g.B.plants)
        for (let k = 0; k < 3; k++) {
          r.lo[k] = Math.min(r.lo[k], p.p[k]);
          r.hi[k] = Math.max(r.hi[k], p.p[k] + (k === 1 ? p.H : 0));
        }
      r.c = r.lo.map((v, k) => (v + r.hi[k]) / 2);
      r.r = Math.hypot(...r.lo.map((v, k) => r.hi[k] - v)) / 2 + 1;
      g.B.buf.forEach((b, cls) => {
        const n = b.length / W;
        if (!n) return;
        if (skip) {
          // plants that have a close level go in ranges of their own
          for (const own of [false, true]) {
            const s0 = oi;
            for (let i = 0; i < n; i++) {
              if (skip.has(b[i * W + 20]) !== own) continue;
              for (let k = 0; k < W; k++) O[oi * W + k] = b[i * W + k];
              O[oi * W + 20] += ri;
              oi++;
            }
            if (oi > s0) r.cls.push([cls, s0, oi - s0, own]);
          }
          return;
        }
        O.set(b, oi * W);
        for (let i = 0; i < n; i++) O[(oi + i) * W + 20] += ri;
        r.cls.push([cls, oi, n]);
        oi += n;
      });
      ri += g.B.roots.length / 8;
      if (r.cls.length) ranges.push(r);
    }
    const ob = ctx.buffer(O, 'storage'),
      rb = ctx.buffer(Rt, 'storage'),
      mb = +(O.byteLength / 1e6).toFixed(1);
    O = null;
    const nr = Math.max(1, nroot),
      sb = ctx.buffer(nr * 48, 'storage');
    const sg = ctx.bindGroup([rb, { rw: sb }], { visibility: CV, layout: swayLayout }).group;
    const bg = ctx.bindGroup([ob, rb, sb]);
    let lod = null;
    if (lodSrc) {
      try {
        lod = lodm.createLod(ctx, lodSrc, rb, sb, lodOff, lodCode);
        lod.state.on = shown && (ctx.params.lod ?? 1) > 0.5;
      } catch (e) {
        ctx.warn('lod: ' + e.message);
        lod = null;
      }
    }
    const draw = (pass, v) => {
      pass.setIndexBuffer(ib, 'uint16');
      const hide = lod && lod.state.on && lod.d?.pipeline && v.kind === 'main';
      for (const r of ranges) {
        if (v.planes && v.planes.some?.((p) => p[0] * r.c[0] + p[1] * r.c[1] + p[2] * r.c[2] + p[3] < -r.r)) continue;
        for (const [cls, first, n, own] of r.cls)
          if (!(own && hide)) pass.drawIndexed(topo.R[cls][1], n, topo.R[cls][0], 0, cls * 268435456 + first);
      }
    };
    const d = ctx.addDraw({
      label: 'flowers',
      code,
      layouts: [bg.layout],
      bindGroups: [bg.group],
      cull: 'none',
      alpha: 'coverage',
      shadow: 'static',
      maxCascade: 1,
      reflect: false,
      contactClass: 'turf',
      draw,
    });
    d.enabled = shown;
    const per = groups.map((g) => `${g.name}:${g.B.plants.length}/${g.B.count}`);
    for (const g of groups) {
      g.B.buf = [];
      if (g.rec) g.rec = null;
    }
    return {
      d,
      ob,
      rb,
      sb,
      sg,
      nr,
      groups,
      lod,
      stats: { organs: total, plants: nroot, growMs: Math.round(t1 - t0), lightMs: Math.round(t2 - t1), mb, per },
    };
  }
  const drop = (k) => {
    const s = sets[k];
    if (!s) return;
    s.lod?.dispose();
    s.d.remove();
    s.ob.destroy();
    s.rb.destroy();
    s.sb.destroy();
    delete sets[k];
  };
  const buildMain = () => {
    drop('main');
    sets.main = build(() => mod.compose(ctx, S));
  };
  const buildShore = () => {
    drop('shore');
    sets.shore = build(() => mod.composeShore(ctx, S, field, seams));
    ctx.invalidateShadows();
  };
  buildMain();
  seams = S.herbSeams = await loadSeams(ctx);
  if (seams) buildShore();
  else
    try {
      cap = await makeCapture(ctx, S.shots.shore);
    } catch (e) {
      ctx.warn('surface capture: ' + e.message);
      buildShore();
    }
  const settle = async () => {
    try {
      const pts = await cap.read(),
        o = S.shots.shore,
        [cx, cz] = o.xzAt(0.85, 13);
      const f = fieldFrom(pts, cap.cam, (x, z) => S.ground(x, z), cx, cz, 10);
      if (f.any > 200) field = f;
    } catch (e) {
      ctx.warn('surface read: ' + e.message);
    }
    buildShore();
    await sets.shore.d.ready;
    ctx.invalidateShadows();
  };
  return {
    prepare() {
      if (pending) return pending;
      const l = sets.main?.lod;
      if (l && !l.waited) {
        l.waited = true;
        return l.ready;
      }
      if (cap && cap.taken && !sets.shore) {
        pending = settle().finally(() => {
          pending = null;
        });
        return pending;
      }
    },
    stats: () => ({
      ...Object.fromEntries(Object.entries(sets).map(([k, s]) => [k, s.stats])),
      seated: seams ? 'seams' : field ? field.any : 0,
    }),
    get groups() {
      return Object.values(sets).flatMap((s) => s.groups);
    },
    get field() {
      return field;
    },
    show(on) {
      shown = on;
      for (const k in sets) {
        sets[k].d.enabled = on;
        if (sets[k].lod) sets[k].lod.state.on = on && (ctx.params.lod ?? 1) > 0.5;
      }
      ctx.invalidateShadows();
    },
    onParam(n, v) {
      if (n === 'lod' && sets.main?.lod) sets.main.lod.state.on = shown && v > 0.5;
    },
    get lod() {
      return sets.main?.lod || null;
    },
    async rebuild(m, b, c, l, lc) {
      mod = m;
      bake = b;
      code = c;
      if (l) {
        lodm = l;
        lodCode = lc;
      }
      buildMain();
      if (sets.shore) buildShore();
      await Promise.all(Object.values(sets).flatMap((s) => [s.d.ready, s.lod?.ready]));
      ctx.invalidateShadows();
      return this.stats();
    },
    dispose() {
      for (const k in sets) {
        sets[k].lod?.dispose();
        sets[k].ob.destroy();
        sets[k].rb.destroy();
        sets[k].sb.destroy();
      }
      ib.destroy();
      cap?.dispose();
    },
  };
}
