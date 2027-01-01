import { load, mkBuf, compile } from '../core.js';
import * as W from './wgsl.js';

const LOOK = {
  beams: {
    key: 0.5,
    'key-lamp': 0.6,
    'ledge-key': 0.3,
    'prep-lamp': 0.6,
    'back-lamp': 0.6,
    'floor-cool': 0.6,
    'lane-cool': 1.0,
    'side-tube': 0.5,
    'recess-tube': 0.5,
    'bench-tube': 0.6,
    'neon-red': 1.0,
    'neon-pink': 1.0,
    'neon-cyan': 1.0,
  },
  air: 0.02,
  fireAir: 0.008,
  bounce: 1.4,
  flame: 1.0,
  spec: 0.9,
  mirror: 1.5,
  wet: 1.6,
  scale: 0.5,
  debug: 0,
};
const hf = new Float32Array(1),
  hu = new Uint32Array(hf.buffer);
const half = (x) => {
  hf[0] = x;
  const b = hu[0],
    e = ((b >>> 23) & 255) - 112;
  return e <= 0 ? 0 : e > 30 ? 0x7bff : (e << 10) | ((b >>> 13) & 1023);
};

export async function world(G, cfg) {
  const K = { ...LOOK, ...cfg };
  const D = await load(new URL('./surf.bin', import.meta.url)),
    S = D.H;
  const U = new Float32Array(56);
  let d,
    R,
    F,
    T = null,
    TS = {},
    q = 1,
    lastFl = NaN,
    flGain = 0,
    host;
  const info = { frames: 0, fire: 0, level: 0 };
  const own = [];
  const lay = (L) => d.createBindGroupLayout({ entries: L.map((x, i) => ({ binding: i, visibility: 2, ...x })) });
  const grp = (l, res) =>
    d.createBindGroup({
      layout: l,
      entries: res.map((r, i) => ({ binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  const UB = { buffer: { type: 'uniform' } },
    TF = { texture: {} },
    TA = { texture: { viewDimension: '2d-array' } },
    T3 = { texture: { viewDimension: '3d' } },
    TZ = { texture: { sampleType: 'depth' } },
    SA = { sampler: {} };
  let P = {};
  function targets(w, h, fmt) {
    const sc = q >= 0.75 ? K.scale : q >= 0.25 ? K.scale * 0.75 : K.scale * 0.5;
    const tw = Math.max(8, Math.round((w * sc) / 2) * 2),
      th = Math.max(8, Math.round((h * sc) / 2) * 2);
    const key = [w, h, tw, th, fmt].join();
    if (TS[key]) return (T = TS[key]);
    for (const k in TS)
      if (TS[k].w !== w || TS[k].h !== h) {
        TS[k].own.forEach((t) => t.destroy());
        delete TS[k];
      }
    const o = [];
    const mk = (a, b) => {
      const t = d.createTexture({ size: [a, b], format: 'rgba16float', usage: 20 });
      o.push(t);
      return t.createView();
    };
    T = {
      w,
      h,
      tw,
      th,
      fmt,
      own: o,
      a: mk(tw, th),
      b: mk(tw, th),
      a2: mk(tw, th),
      b2: mk(tw, th),
      v: mk(tw / 2, th / 2),
      key: null,
    };
    TS[key] = T;
    return T;
  }
  async function compPipe(fmt) {
    return d.createRenderPipelineAsync({
      layout: P.l1,
      vertex: { module: P.m2, entryPoint: 'vq' },
      fragment: { module: P.m2, entryPoint: 'fcomp', targets: [{ format: fmt }] },
    });
  }
  function uploadFlame(t) {
    if (t === lastFl) return;
    lastFl = t;
    const E = G.fire.solver.E,
      Fm = F.H.F,
      s = E.sumAt(t);
    flGain = (E.gainAt(s) * Fm.emax) / Fm.cell ** 3;
    let [nx, ny, nz] = Fm.n,
      c = P.fl[0];
    for (let i = 0; i < c.length; i++) c[i] = E.cur[i] / Fm.emax;
    for (let m = 0; m < 4; m++) {
      const h = P.fh[m];
      for (let i = 0; i < c.length; i++) h[i] = half(c[i]);
      d.queue.writeTexture({ texture: P.flT, mipLevel: m }, h, { bytesPerRow: nx * 2, rowsPerImage: ny }, [nx, ny, nz]);
      if (m === 3) break;
      const ax = nx >> 1,
        ay = ny >> 1,
        az = nz >> 1,
        o = P.fl[m + 1];
      for (let z = 0; z < az; z++)
        for (let y = 0; y < ay; y++)
          for (let x = 0; x < ax; x++) {
            const i = (2 * z * ny + 2 * y) * nx + 2 * x,
              j = i + nx * ny;
            o[(z * ay + y) * ax + x] =
              0.125 * (c[i] + c[i + 1] + c[i + nx] + c[i + nx + 1] + c[j] + c[j + 1] + c[j + nx] + c[j + nx + 1]);
          }
      c = o;
      nx = ax;
      ny = ay;
      nz = az;
    }
  }
  const api = G.add('live', {
    info,
    look: K,
    cost: [
      [0, 0.8],
      [0.5, 1.8],
      [1, 3.5],
    ],
    quality(v) {
      q = v;
      info.level = v;
    },
    set(o) {
      Object.assign(K, o);
    },
    async init(h) {
      host = h;
      d = h.d;
      const rf = G.parts.refl;
      R = rf && !rf.dead && rf.shared && rf.shared();
      F = G.fire && G.fire.shared && G.fire.shared();
      if (!R || !F || !G.fire.solver) {
        api.dead = true;
        return;
      }
      F.L = G.fire.look;
      const [FW, SP, EM] = await Promise.all([
        import('../fire/field.js'),
        import('../fire/splice.js'),
        import('../fire/emit.js'),
      ]);
      const Fm = F.H.F,
        beams = R.H.lights.map((l, i) => [i, K.beams[l.id] || 0]).filter((b) => b[1] > 0 && R.H.lights[b[0]].cone);
      const src = W.code({
        R,
        F,
        FW: { ...FW, decl: SP.decl },
        S,
        beams,
        flame: { n: Fm.n, lo: Fm.lo, cell: Fm.cell, hot: EM.unit(F.L.hot), cool: EM.unit(F.L.cool) },
      });
      const [m1, m2] = await Promise.all([compile(d, src, 'live'), compile(d, W.POST, 'live-post')]);
      P.m2 = m2;
      P.g0 = lay([UB, TA, TZ, TF, SA, T3, T3]);
      P.g1 = lay([UB, { texture: { viewDimension: 'cube-array' } }, T3, T3, T3]);
      P.g2 = lay([UB, T3, SA, { texture: { viewDimension: '2d-array', sampleType: 'unfilterable-float' } }]);
      P.g3 = lay([UB, TF, TF, TF, TZ, TF]);
      const L0 = d.createPipelineLayout({ bindGroupLayouts: [P.g0, P.g1, P.g2] });
      P.l1 = d.createPipelineLayout({ bindGroupLayouts: [P.g3] });
      const two = [{ format: 'rgba16float' }, { format: 'rgba16float' }];
      const pipe = (layout, module, entryPoint, targets) =>
        d.createRenderPipelineAsync({
          layout,
          vertex: { module, entryPoint: 'vq' },
          fragment: { module, entryPoint, targets },
        });
      [P.trace, P.air, P.blur, P.comp] = await Promise.all([
        pipe(L0, m1, 'ftrace', two),
        pipe(L0, m1, 'fair', [two[0]]),
        pipe(P.l1, m2, 'fblur', two),
        compPipe('rgba16float'),
      ]);
      P.comps = { rgba16float: P.comp };
      P.ub = mkBuf(d, U, 64);
      own.push(P.ub);
      const nl = S.shots.length * 4;
      const st = d.createTexture({ size: [S.w, S.h, nl], format: 'rgba8unorm', usage: 6 });
      own.push(st);
      let px = D.s;
      if (S.planes) {
        const tot = px.length / 4,
          o = new Uint8Array(px.length);
        for (let c = 0; c < 4; c++) {
          let a = 0;
          for (let i = 0; i < tot; i++) {
            if (i % S.w === 0) a = 0;
            a = (a + px[c * tot + i]) & 255;
            o[i * 4 + c] = a;
          }
        }
        px = o;
      }
      d.queue.writeTexture({ texture: st }, px, { bytesPerRow: S.w * 4, rowsPerImage: S.h }, [S.w, S.h, nl]);
      P.sv = st.createView({ dimension: '2d-array' });
      const fn = R.H.field.n,
        at = d.createTexture({ size: fn, dimension: '3d', format: 'rgba8unorm', usage: 6 });
      own.push(at);
      d.queue.writeTexture({ texture: at }, D.alb, { bytesPerRow: fn[0] * 4, rowsPerImage: fn[1] }, fn);
      P.av = at.createView();
      P.flT = d.createTexture({ size: Fm.n, dimension: '3d', mipLevelCount: 4, format: 'r16float', usage: 6 });
      own.push(P.flT);
      P.fv = P.flT.createView();
      P.fl = [0, 1, 2, 3].map((m) => new Float32Array(Fm.n.reduce((a, x) => a * (x >> m), 1)));
      P.fh = P.fl.map((a) => new Uint16Array(a.length));
      P.smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
      P.b1 = grp(P.g1, [R.R.us, R.R.envV, R.R.fieldV, R.R.visV, R.R.gvV]);
      P.b2 = grp(P.g2, [F.R.ub, F.R.view, F.R.smp, F.R.dview]);
      info.gpuMB = +((D.s.length + D.alb.length) / 1e6).toFixed(1);
    },
    frame() {
      G.fire && (G.fire.drawn = false);
    },
    post(e, t, cam, Fr) {
      if (!P.trace || K.off || !cam || !cam.view || !Fr || Fr.samples > 1) return;
      const si = S.shots.findIndex((s) => s.name === cam.view);
      if (si < 0) return;
      const c = S.shots[si].cam,
        eye = Fr.eye || cam.position;
      if (Math.hypot(eye[0] - c[0], eye[1] - c[1], eye[2] - c[2]) > 0.3) return;
      if (!G.fire.drawn) return;
      const ct = Fr.colorTex;
      if (!ct) return;
      const cp = P.comps[ct.format];
      if (!cp) {
        if (cp === undefined) {
          P.comps[ct.format] = null;
          compPipe(ct.format).then(
            (x) => (P.comps[ct.format] = x),
            (er) => G.fail('live', er),
          );
        }
        return;
      }
      const X = targets(ct.width, ct.height, ct.format),
        snap = Fr.snapshot(e);
      if (X.key !== snap || X.z !== Fr.depth) {
        X.key = snap;
        X.z = Fr.depth;
        X.g0 = grp(P.g0, [P.ub, P.sv, Fr.depth, snap, P.smp, P.fv, P.av]);
        X.g3 = grp(P.g3, [P.ub, X.a, X.b, X.v, Fr.depth, snap]);
        X.g4 = grp(P.g3, [P.ub, X.a2, X.b2, X.v, Fr.depth, snap]);
      }
      const on = F.R.U[3] > 0;
      if (on) {
        uploadFlame(F.R.U[11]);
        info.fire++;
      }
      const lv = q >= 0.75 ? 2 : q >= 0.25 ? 1 : 0,
        sh = Fr.shift || [0, 0];
      U.set([
        ...eye,
        0,
        ...Fr.f,
        Fr.tanHalf,
        ...Fr.r,
        Fr.aspect,
        ...Fr.u,
        (cam.calmT ?? t) % 1000,
        c[0],
        c[1],
        c[2],
        si,
        c[4],
        c[5],
        c[6],
        c[3],
        c[7],
        c[8],
        c[9],
        0,
        c[10],
        c[11],
        c[12],
        0,
        X.w,
        X.h,
        X.tw,
        X.th,
        (on ? [8, 10, 12] : [10, 14, 20])[lv],
        K.bounce,
        K.air,
        G.fire.out,
        K.fireAir,
        [6, 8, 10][lv],
        (on ? [1, 1, K.rays || 1] : [2, 3, 4])[lv],
        [1, 1, K.brays || 2][lv],
        0,
        0,
        sh[0],
        sh[1],
        on ? flGain : 0,
        K.flame,
        K.spec,
        K.debug,
        K.wet,
        K.mirror,
        0,
        0,
      ]);
      d.queue.writeBuffer(P.ub, 0, U);
      const run = (views, pipe, ...gs) => {
        const p = e.beginRenderPass({
          colorAttachments: views.map((view) => ({
            view,
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [0, 0, 0, 0],
          })),
        });
        p.setPipeline(pipe);
        gs.forEach((g, i) => p.setBindGroup(i, g));
        p.draw(3);
        p.end();
      };
      run([X.a, X.b], P.trace, X.g0, P.b1, P.b2);
      run([X.v], P.air, X.g0, P.b1, P.b2);
      run([X.a2, X.b2], P.blur, X.g3);
      run([Fr.color], cp, X.g4);
      info.frames++;
      info.size = [X.tw, X.th];
    },
    dispose() {
      own.forEach((x) => x.destroy());
      for (const k in TS) TS[k].own.forEach((x) => x.destroy());
      TS = {};
    },
  });
}
