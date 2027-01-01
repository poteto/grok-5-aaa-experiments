import { CULL, fill, LIGHT, march, COMP_WGSL, AUX_WGSL, HOLD_WGSL } from './gridshade.js';
import { dot, sub } from './util.js';
export function invert(m) {
  const a = [0, 1, 2, 3].map((r) => [
    m[r],
    m[4 + r],
    m[8 + r],
    m[12 + r],
    +(r === 0),
    +(r === 1),
    +(r === 2),
    +(r === 3),
  ]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    const v = a[c][c] || 1e-20;
    for (let k = 0; k < 8; k++) a[c][k] /= v;
    for (let r = 0; r < 4; r++)
      if (r !== c) {
        const f = a[r][c];
        for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k];
      }
  }
  const o = new Float32Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c];
  return o;
}
export const corners = (P) => {
  const r = [];
  for (let k = 0; k < 8; k++) {
    const a = k & 1 ? P.hi[0] : P.lo[0],
      b = k & 2 ? P.hi[1] : P.lo[1],
      c = k & 4 ? P.hi[2] : P.lo[2];
    r.push([0, 1, 2].map((i) => P.o[i] + P.x[i] * a + P.y[i] * b + P.z[i] * c));
  }
  return r;
};
function screenRect(m, pts, pad = 1) {
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    beh = 0;
  for (const w of pts) {
    const cw = m[3] * w[0] + m[7] * w[1] + m[11] * w[2] + m[15];
    if (cw < 0.1) {
      beh++;
      continue;
    }
    const cx = (m[0] * w[0] + m[4] * w[1] + m[8] * w[2] + m[12]) / cw,
      cy = (m[1] * w[0] + m[5] * w[1] + m[9] * w[2] + m[13]) / cw;
    x0 = Math.min(x0, cx);
    x1 = Math.max(x1, cx);
    y0 = Math.min(y0, cy);
    y1 = Math.max(y1, cy);
  }
  if (beh === pts.length) return null;
  if (beh) return [-1, -1, 1, 1];
  if (x1 < -pad || x0 > pad || y1 < -pad || y0 > pad) return null;
  const cl = (v) => Math.max(-1, Math.min(1, v));
  return [cl(x0), cl(y0), cl(x1), cl(y1), x1 > -1 && x0 < 1 && y1 > -1 && y0 < 1];
}
export async function makeGridRenderer(ctx) {
  const d = ctx.device,
    ref = ctx.quality === 'ref',
    BU = GPUBufferUsage,
    F = GPUShaderStage.FRAGMENT,
    C = GPUShaderStage.COMPUTE;
  const cap = ref ? 200 : 64;
  const [mh, ma, mc, mf, ml, mm, mk] = await Promise.all(
    [
      [HOLD_WGSL, 'hold'],
      [AUX_WGSL, 'aux'],
      [CULL, 'cull'],
      [fill(), 'fill'],
      [ctx.commonWGSL + LIGHT(/fn\s+fogApply\s*\(/.test(ctx.commonWGSL)), 'light'],
      [march(cap), 'march'],
      [COMP_WGSL, 'comp'],
    ].map(([c, n]) => ctx.shader(c, 'fx-' + n)),
  );
  const L = (vis, spec) =>
    d.createBindGroupLayout({
      entries: [...spec].map((s, binding) => {
        const e = { binding, visibility: vis };
        if (s === 'u') e.buffer = {};
        else if (s === 'r') e.buffer = { type: 'read-only-storage' };
        else if (s === 'w') e.buffer = { type: 'storage' };
        else if (s === 's') e.sampler = {};
        else if (s === '3') e.texture = { viewDimension: '3d' };
        else if (s === '2') e.texture = {};
        else if (s === 'd') e.texture = { sampleType: 'depth' };
        else if (s === 'o') e.storageTexture = { format: 'rgba16float', viewDimension: '3d' };
        return e;
      }),
    });
  const lC = L(C, 'urw'),
    lF = L(C, 'urr3so3s'),
    lL = L(C, 'u3o'),
    lM = L(F, 'u333ssd3r'),
    lK = L(F, '2du'),
    lA = L(F, '2u'),
    lH = L(F, 'ud');
  const pl = (...g) => d.createPipelineLayout({ bindGroupLayouts: g });
  const cp = (module, layout, entryPoint = 'main') =>
    d.createComputePipelineAsync({ layout, compute: { module, entryPoint } });
  const bl = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const rp = (module, l, format, alpha = bl) =>
    d.createRenderPipelineAsync({
      layout: pl(l),
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format, blend: { color: bl, alpha } }] },
    });
  const keepA = { srcFactor: 'zero', dstFactor: 'one' };
  const LL = pl(ctx.frameBGL, lL);
  const tgt = [{ format: 'rgba16float', blend: { color: bl, alpha: bl } }];
  const mrt = d.createRenderPipelineAsync({
    layout: pl(lM),
    vertex: { module: mm, entryPoint: 'vs' },
    fragment: { module: mm, entryPoint: 'fs', targets: [tgt[0], tgt[0]] },
  });
  const [pH, pA, pC, pF, pL, pM, pK] = await Promise.all([
    rp(mh, lH, 'rgba16float'),
    d.createRenderPipelineAsync({
      layout: pl(lA),
      vertex: { module: ma, entryPoint: 'vs' },
      fragment: { module: ma, entryPoint: 'fs', targets: tgt },
    }),
    cp(mc, pl(lC)),
    cp(mf, pl(lF)),
    cp(ml, LL, 'fxMain'),
    mrt,
    rp(mk, lK, 'rgba16float', keepA),
  ]);
  const G = (layout, res) =>
    d.createBindGroup({
      layout,
      entries: res.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  return (noise, simV) => {
    const sR = d.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        addressModeW: 'repeat',
      }),
      sL = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const nV = noise.createView(),
      sV = simV || nV;
    const scale = clampI(ctx.param('fx.scale', ref ? 1 : 2));
    const buf = (size, usage) => d.createBuffer({ size, usage: usage | BU.COPY_DST });
    const kB = buf(16, BU.UNIFORM),
      aB = buf(16, BU.UNIFORM);
    d.queue.writeBuffer(kB, 0, new Float32Array([scale, 0, 0, 0]));
    const tex3 = (size) =>
      d.createTexture({
        size,
        dimension: '3d',
        format: 'rgba16float',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
      });
    const doms = [],
      kp = { rgba16float: pK };
    let T = null;
    function domain(o) {
      const dims = o.dims,
        ld = dims.map((v) => Math.ceil(v / (o.lscale || 1)));
      const vf = tex3(dims),
        vl = tex3(ld),
        fg = tex3([2, 1, 1]),
        vfv = vf.createView(),
        vlv = vl.createView(),
        fgv = fg.createView();
      const uB = buf(432, BU.UNIFORM),
        pB = buf(64 * 256, BU.STORAGE),
        mB = buf(((dims[0] * dims[1] * dims[2]) / 512) * 8, BU.STORAGE);
      const D = {
        o,
        list: [],
        n: 0,
        U: new Float32Array(108),
        data: new Float32Array(64 * 64),
        res: [vf, vl, fg, uB, pB, mB],
        gC: G(lC, [uB, pB, mB]),
        gF: G(lF, [uB, pB, mB, nV, sR, vfv, sV, sL]),
        gL: G(lL, [uB, vfv, vlv]),
        gFog: G(lL, [uB, vfv, fgv]),
        bindM: (dv) => {
          D.gM = G(lM, [uB, vfv, vlv, nV, sR, sL, dv, fgv, mB]);
        },
        build(fr, fr0, force) {
          const o = D.o;
          D.n = 0;
          let list = D.list;
          if (!list.length) return;
          const { x: X, y: Y, z: Z, o: O } = fr0,
            toL = (v) => [dot(v, X), dot(v, Y), dot(v, Z)];
          const lo = [1e9, 1e9, 1e9],
            hi = [-1e9, -1e9, -1e9];
          let rect = null;
          if (force) {
            for (const P of list) P.cs = corners(P);
            rect = [0, 0, 0.02, 0.02];
          } else
            list = list.filter((P) => {
              P.cs = corners(P);
              const r = screenRect(fr.viewProj, P.cs, 1.3);
              if (r && r[4] !== false)
                rect = rect
                  ? [Math.min(rect[0], r[0]), Math.min(rect[1], r[1]), Math.max(rect[2], r[2]), Math.max(rect[3], r[3])]
                  : r;
              return !!r;
            });
          if (!rect) return;
          if (list.length > 64) list = list.slice(-64);
          for (const P of list)
            for (const c of P.cs) {
              const l = toL(sub(c, O));
              for (let i = 0; i < 3; i++) {
                lo[i] = Math.min(lo[i], l[i]);
                hi[i] = Math.max(hi[i], l[i]);
              }
            }
          const size = [0, 1, 2].map((i) => {
            const e = Math.max(o.min?.[i] || 2, (hi[i] - lo[i]) * 1.02);
            return Math.pow(1.15, Math.ceil(Math.log(e + (e * 2.6) / dims[i]) / Math.log(1.15)));
          });
          for (let i = 0; i < 3; i++) {
            const v = size[i] / dims[i];
            lo[i] = Math.floor(((lo[i] + hi[i]) / 2 - size[i] / 2) / v) * v;
          }
          const OO = [0, 1, 2].map((i) => O[i] + X[i] * lo[0] + Y[i] * lo[1] + Z[i] * lo[2]);
          list.forEach((P, i) => {
            const a = D.data,
              b = i * 64,
              s4 = (k, v, w = 0) => {
                a[b + k * 4] = v[0];
                a[b + k * 4 + 1] = v[1];
                a[b + k * 4 + 2] = v[2];
                a[b + k * 4 + 3] = w;
              };
            s4(0, toL(sub(P.o, OO)), P.kind);
            s4(1, toL(P.x), P.seed);
            s4(2, toL(P.y), P.age || 0);
            s4(3, toL(P.z));
            if (P.kind === 5) a.fill(0, b + 44, b + 60);
            s4(4, P.lo, P.k ?? 1);
            s4(5, P.hi);
            a.set(P.A, b + 24);
            a.set(P.B, b + 28);
            a.set(P.C || [0, 0, 0, 0], b + 32);
            a.set(P.D || [0, 0, 0, 0], b + 36);
            a.set(P.E || [0, 0, 0, 0], b + 40);
            if (P.F) a.set(P.F, b + 44);
            if (P.kind === 10 && P.adv)
              s4(
                13,
                [0, 1, 2].map((i) => (lo[i] % 512) - P.adv[i]),
                0,
              );
            if (P.kind === 8)
              s4(
                8,
                [0, 1, 2].map((i) => (lo[i] % 512) - P.adv[i]),
                P.C[0],
              );
          });
          D.n = list.length;
          D.rect = rect;
          const ctr = [0, 1, 2].map((i) => OO[i] + (X[i] * size[0] + Y[i] * size[1] + Z[i] * size[2]) / 2);
          D.dist = Math.hypot(...sub(ctr, fr.camPos));
          const fov = ((fr.cam?.fovY || 40) * Math.PI) / 180,
            t = fr.t,
            wl = toL(o.wind || [0, 0, 0]);
          D.U.set([
            ...OO,
            D.n,
            ...X,
            o.alb ? 1 : 0,
            ...Y,
            0,
            ...Z,
            o.steam ? 1 : 0,
            ...size,
            scale,
            ...dims,
            0,
            ...fr.camPos,
            (2 * Math.tan(fov / 2) * scale) / fr.height,
            ...(o.alb || [1, 1, 1]),
            o.sim ? -4 : o.shear ? 1 : o.puff ? -1 : o.cloud ? -3 : o.soft ? -2 : 0,
            ...[0, 1, 2].map((i) => (lo[i] % 512) - wl[i] * (t % 256)),
            o.freq || 0.8,
            ctx.param('fx.amb', 1.4),
            ctx.param('fx.sun', 1.1),
            (fr.frame ?? 0) % 64,
            cap * (ref ? 0.9 : 0.75),
          ]);
          D.U.set(fr.inv, 40);
          D.U.set(
            [
              ...(o.aniso || [1, 1, 1]),
              0,
              ...[
                (o.step || 0.08) * (ref ? 0.5 : 1) * ctx.param('fx.step', 1),
                (o.lsc || 1) * ctx.param('fx.lsc', 1),
                o.fine ?? 0.5,
                o.relief ?? 0.3,
              ],
            ],
            56,
          );
          {
            const sun = ctx.layout.SUN_DIR || [0, 1, 0],
              rl = o.rl || 0.15,
              l = toL(sun),
              U = D.U;
            U[11] = l[0] * rl;
            U[23] = l[1] * rl;
            U[59] = l[2] * rl;
            U[63] *= ctx.param('fx.relief', 1);
            U[62] *= ctx.param('fx.fine', 1);
          }
          {
            const P_ = (n, d) => ctx.param('fx.' + n, d);
            D.U.set(
              [
                P_('sharp', 1.4),
                P_('sh', 3),
                P_('ms', 1.3),
                P_('occ', 0.7),
                P_('er', 1),
                P_('fq', 1),
                P_('fs', 1),
                P_('a', 1.3),
              ],
              64,
            );
            if (o.look) for (let i = 0; i < 4; i++) D.U[64 + i] *= o.look[i];
            D.U[35] *= D.U[70];
          }
          D.U.set(fr.viewProj, 72);
          D.U.set(fr.prevViewProj || fr.viewProj, 88);
          {
            const v = o.vel || [0, 0, 0],
              dt = fr.dt ?? 1 / 60;
            D.U.set([v[0] * dt, v[1] * dt, v[2] * dt, o.shear ? wl[2] / Math.max(1, -wl[1]) : 0], 104);
            if (o.shear) D.U[31] = 11 + clamp11(wl[0] / Math.max(1, -wl[1]));
          }
          d.queue.writeBuffer(uB, 0, D.U);
          d.queue.writeBuffer(pB, 0, D.data, 0, D.n * 64);
        },
        ld,
      };
      doms.push(D);
      if (T) D.bindM(T.key);
      return D;
    }
    const sc = (r, W, H) => {
      const x = Math.max(0, Math.floor((r[0] * 0.5 + 0.5) * W) - 2),
        y = Math.max(0, Math.floor((0.5 - r[3] * 0.5) * H) - 2);
      return [
        x,
        y,
        Math.max(0, Math.min(W, Math.ceil((r[2] * 0.5 + 0.5) * W) + 2) - x),
        Math.max(0, Math.min(H, Math.ceil((0.5 - r[1] * 0.5) * H) + 2) - y),
      ];
    };
    const hB = buf(368, BU.UNIFORM),
      hU = new Float32Array(92);
    let hKey = null,
      hG = null;
    const hold = (e, tg) => {
      const H = R.held;
      if (!H || !H.segs.length || ctx.param('fx.aux', 1) <= 0) return;
      const n = Math.min(4, H.segs.length),
        pts = [];
      for (let i = 0; i < n; i++) {
        const s = H.segs[i];
        for (const [c, r] of [
          [s.a, s.ra],
          [s.b, s.rb],
        ])
          for (let k = 0; k < 8; k++)
            pts.push([c[0] + (k & 1 ? r : -r), c[1] + (k & 2 ? r : -r), c[2] + (k & 4 ? r : -r)]);
      }
      const rect = screenRect(tg.viewProj, pts);
      if (!rect) return;
      const A = ctx.lensAux?.acquire?.('fx', e, { clear: true });
      if (!A?.view || (A.format || 'rgba16float') !== 'rgba16float') return;
      if (hKey !== tg.depthView) {
        hKey = tg.depthView;
        hG = G(lH, [hB, hKey]);
      }
      hU.set(tg.viewProj, 0);
      hU.set(tg.prevViewProj || tg.viewProj, 16);
      hU.set(invert(tg.viewProj), 32);
      hU.set([...H.cam, n, ...H.mv, H.k, A.width, A.height, 0, 0], 48);
      for (let i = 0; i < n; i++) {
        const s = H.segs[i];
        hU.set([...s.a, s.ra, ...s.b, s.rb], 60 + i * 8);
      }
      d.queue.writeBuffer(hB, 0, hU);
      const p = e.beginRenderPass({ colorAttachments: [{ view: A.view, loadOp: 'load', storeOp: 'store' }] });
      p.setPipeline(pH);
      p.setBindGroup(0, hG);
      p.setScissorRect(...sc(rect, A.width, A.height));
      p.draw(3);
      p.end();
    };
    const targets = (tg, W, H, w, h) => {
      if (!T || T.key !== tg.depthView || T.w !== w || T.h !== h) {
        T?.tex.destroy();
        T?.ax.destroy();
        const mkT = () =>
            d.createTexture({
              size: [w, h],
              format: 'rgba16float',
              usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
            }),
          tex = mkT(),
          view = tex.createView(),
          ax = mkT(),
          av = ax.createView();
        d.queue.writeBuffer(aB, 0, new Float32Array([W, H, scale, 0]));
        T = { key: tg.depthView, tex, view, ax, av, ga: G(lA, [av, aB]), w, h, g: G(lK, [view, tg.depthView, kB]) };
        doms.forEach((D) => D.bindM(tg.depthView));
      }
    };
    const warm = (e, tg) => {
      const fmt = tg.format || 'rgba16float';
      if (!kp[fmt] || !doms.length) return;
      const W = tg.width,
        H = tg.height,
        w = Math.ceil(W / scale),
        h = Math.ceil(H / scale);
      targets(tg, W, H, w, h);
      const c = e.beginComputePass();
      c.setPipeline(pC);
      for (const D of doms) {
        c.setBindGroup(0, D.gC);
        c.dispatchWorkgroups(...D.o.dims.map((v) => Math.ceil(v / 32)));
      }
      c.setPipeline(pF);
      for (const D of doms) {
        c.setBindGroup(0, D.gF);
        c.dispatchWorkgroups(...D.o.dims.map((v) => v / 4));
      }
      c.setBindGroup(0, tg.frameBG);
      c.setPipeline(pL);
      for (const D of doms) {
        c.setBindGroup(1, D.gL);
        c.dispatchWorkgroups(...D.ld.map((v) => Math.ceil(v / 4)));
      }
      for (const D of doms) {
        c.setBindGroup(1, D.gFog);
        c.dispatchWorkgroups(1);
      }
      c.end();
      const one = (views, loadOp = 'clear') =>
        e.beginRenderPass({
          colorAttachments: views.map((view) => ({ view, loadOp, storeOp: 'store', clearValue: [0, 0, 0, 0] })),
        });
      let p = one([T.view, T.av]);
      p.setPipeline(pM);
      p.setScissorRect(0, 0, Math.min(w, 64), Math.min(h, 64));
      for (const D of doms) {
        p.setBindGroup(0, D.gM);
        p.draw(3);
      }
      p.end();
      one([T.view, T.av]).end();
      p = one([tg.colorView], 'load');
      p.setPipeline(kp[fmt]);
      p.setBindGroup(0, T.g);
      p.setScissorRect(0, 0, 1, 1);
      p.draw(3);
      p.end();
      if (hKey !== tg.depthView) {
        hKey = tg.depthView;
        hG = G(lH, [hB, hKey]);
      }
      const A = ctx.param('fx.aux', 1) > 0 ? ctx.lensAux?.acquire?.('fx', e, { clear: true }) : null;
      if (A?.view && (A.format || 'rgba16float') === 'rgba16float') {
        p = one([A.view], 'load');
        p.setScissorRect(0, 0, 1, 1);
        p.setPipeline(pA);
        p.setBindGroup(0, T.ga);
        p.draw(3);
        p.setPipeline(pH);
        p.setBindGroup(0, hG);
        p.draw(3);
        p.end();
      } else {
        p = one([T.av]);
        p.setScissorRect(0, 0, 1, 1);
        p.setPipeline(pH);
        p.setBindGroup(0, hG);
        p.draw(3);
        p.end();
      }
    };
    const R = {
      held: null,
      domain,
      doms,
      scale,
      cold: true,
      share: {
        pL,
        pK,
        pA,
        gL: (u, i, o) => G(lL, [u, i, o]),
        gK: (v, dv, k) => G(lK, [v, dv, k]),
        gA: (v, k) => G(lA, [v, k]),
      },
      draw(e, tg) {
        if (R.cold) {
          R.cold = false;
          warm(e, tg);
          R.warmed?.();
        }
        R.drawVol(e, tg);
        hold(e, tg);
      },
      drawVol(e, tg) {
        const act = doms.filter((D) => D.n).sort((a, b) => b.dist - a.dist);
        if (!act.length) return;
        const W = tg.width,
          H = tg.height,
          w = Math.ceil(W / scale),
          h = Math.ceil(H / scale),
          fmt = tg.format || 'rgba16float';
        if (!(fmt in kp)) {
          kp[fmt] = null;
          rp(mk, lK, fmt, keepA).then((p) => (kp[fmt] = p));
        }
        if (!kp[fmt]) return;
        targets(tg, W, H, w, h);
        const c = e.beginComputePass({ timestampWrites: ctx.timing?.('fx.fill') });
        c.setPipeline(pC);
        for (const D of act) {
          c.setBindGroup(0, D.gC);
          c.dispatchWorkgroups(...D.o.dims.map((v) => Math.ceil(v / 32)));
        }
        c.setPipeline(pF);
        for (const D of act) {
          c.setBindGroup(0, D.gF);
          c.dispatchWorkgroups(...D.o.dims.map((v) => v / 4));
        }
        c.setBindGroup(0, tg.frameBG);
        c.setPipeline(pL);
        for (const D of act) {
          c.setBindGroup(1, D.gL);
          c.dispatchWorkgroups(...D.ld.map((v) => Math.ceil(v / 4)));
        }
        for (const D of act) {
          c.setBindGroup(1, D.gFog);
          c.dispatchWorkgroups(1);
        }
        c.end();
        let p = e.beginRenderPass({
          colorAttachments: [T.view, T.av].map((view) => ({
            view,
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [0, 0, 0, 0],
          })),
          timestampWrites: ctx.timing?.('fx.march'),
        });
        p.setPipeline(pM);
        for (const D of act) {
          p.setBindGroup(0, D.gM);
          p.setScissorRect(...sc(D.rect, w, h));
          p.draw(3);
        }
        p.end();
        const r = act.reduce(
          (a, D) => [
            Math.min(a[0], D.rect[0]),
            Math.min(a[1], D.rect[1]),
            Math.max(a[2], D.rect[2]),
            Math.max(a[3], D.rect[3]),
          ],
          [1, 1, -1, -1],
        );
        p = e.beginRenderPass({ colorAttachments: [{ view: tg.colorView, loadOp: 'load', storeOp: 'store' }] });
        p.setPipeline(kp[fmt]);
        p.setBindGroup(0, T.g);
        p.setScissorRect(...sc(r, W, H));
        p.draw(3);
        p.end();
        const A = ctx.param('fx.aux', 1) > 0 ? ctx.lensAux?.acquire?.('fx', e, { clear: true }) : null;
        if (A?.view && (A.format || 'rgba16float') === 'rgba16float') {
          p = e.beginRenderPass({ colorAttachments: [{ view: A.view, loadOp: 'load', storeOp: 'store' }] });
          p.setPipeline(pA);
          p.setBindGroup(0, T.ga);
          p.setScissorRect(...sc(r, A.width, A.height));
          p.draw(3);
          p.end();
        }
      },
      dispose() {
        for (const D of doms) D.res.forEach((r) => r.destroy());
        T?.tex.destroy();
        T?.ax.destroy();
        kB.destroy();
        aB.destroy();
        hB.destroy();
      },
    };
    return R;
  };
}
const clamp11 = (v) => Math.max(-1.5, Math.min(1.5, v));
const clampI = (v) => Math.max(1, Math.min(4, Math.round(v) || 2));
