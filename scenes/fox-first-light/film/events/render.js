import * as W from './wgsl.js';
import { withLight } from './fl-shim-1.js';
import { sampleBones } from './bake.js';
import { packAir, window_ } from './pack.js';

export const LOOK = {
  on: 1,
  wood: 1,
  snow: 1,
  grass: 1,
  minPx: 0.45,
  shadow: 1,
  form: 1,
  air: 1,
  grains: 0.75,
  fine: 0.8,
  density: 1.2,
  glint: 1,
  sun: 1,
  ambient: 1,
  visFloor: 0.35,
  size: 1,
  cover: 2,
  spread: 1,
  shutter: 1 / 160,
  hold: 0,
  shift: 0,
  only: 0,
  quality: 1,
};

const HDR = 'rgba16float',
  VEL = 'rg16float',
  DEPTH = 'depth32float';
const DS = { format: DEPTH, depthWriteEnabled: true, depthCompare: 'greater' };

function buf(dev, data, usage, label) {
  const b = dev.createBuffer({
    size: Math.max(16, Math.ceil(data.byteLength / 4) * 4),
    usage: usage | GPUBufferUsage.COPY_DST,
    label,
    mappedAtCreation: true,
  });
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  b.unmap();
  return b;
}
function shader(dev, code, label) {
  const m = dev.createShaderModule({ code, label });
  m.getCompilationInfo().then((i) => {
    for (const x of i.messages)
      if (x.type === 'error') console.error(`[shader ${label}] ${x.message}\n${code.split('\n')[x.lineNum - 1]}`);
  });
  return m;
}

function rect(M, lo, hi, ortho) {
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    behind = 0;
  for (let i = 0; i < 8; i++) {
    const x = i & 1 ? hi[0] : lo[0],
      y = i & 2 ? hi[1] : lo[1],
      z = i & 4 ? hi[2] : lo[2];
    const w = M[3] * x + M[7] * y + M[11] * z + M[15];
    if (w <= 0.01 && !ortho) {
      behind++;
      continue;
    }
    const cx = (M[0] * x + M[4] * y + M[8] * z + M[12]) / w,
      cy = (M[1] * x + M[5] * y + M[9] * z + M[13]) / w;
    x0 = Math.min(x0, cx);
    x1 = Math.max(x1, cx);
    y0 = Math.min(y0, cy);
    y1 = Math.max(y1, cy);
  }
  if (behind === 8) return null;
  if (behind) return [-1, -1, 1, 1];
  if (x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1) return null;
  return [Math.max(-1, x0), Math.max(-1, y0), Math.min(1, x1), Math.min(1, y1)];
}

function layoutIndex(e) {
  const w = e.wood,
    s = e.snow,
    B = e.bake,
    I = new Uint32Array(w.ni + s.ni);
  let a = 0,
    b = w.ni;
  for (let i = 0; i < w.ni; i += 3) {
    const v = w.I[i] * 20,
      k = w.V[v + 11],
      fine = (k === 1 && w.V[v + 10] < 0.0016) || k === 3 || (k === 4 && (w.V[v + 10] < 0.0012 || w.V[v + 15] === 0));
    if (fine) {
      b -= 3;
      I[b] = w.I[i];
      I[b + 1] = w.I[i + 1];
      I[b + 2] = w.I[i + 2];
    } else {
      I[a++] = w.I[i];
      I[a++] = w.I[i + 1];
      I[a++] = w.I[i + 2];
    }
  }
  const span = new Map(),
    G = new Map();
  for (let i = 0; i < s.ni; i += 3) {
    const bone = s.V[s.I[i] * 20 + 3];
    let g = span.get(bone);
    if (!g) {
      let f0 = -1,
        f1 = -1;
      for (let f = 0; f < B.N; f++)
        if (B.D[(f * B.nb + bone) * 8 + 3] > 0.005) {
          if (f0 < 0) f0 = f;
          f1 = f;
        }
      const q0 = f0 <= 0 ? -1 : Math.floor(f0 / 6),
        q1 = f1 >= B.N - 1 ? 1e6 : Math.ceil(f1 / 6),
        key = q1 * 1e4 + q0;
      g = G.get(key);
      if (!g) G.set(key, (g = { key, a: q0 < 0 ? -1e9 : q0 * 6, b: q1 >= 1e6 ? 1e9 : q1 * 6, L: [] }));
      if (f0 < 0) g = { L: [] };
      span.set(bone, g);
    }
    g.L.push(s.I[i] + w.nv, s.I[i + 1] + w.nv, s.I[i + 2] + w.nv);
  }
  const groups = [...G.values()].sort((x, y) => x.key - y.key);
  let o = w.ni;
  for (const g of groups) {
    g.i = o;
    g.n = g.L.length;
    I.set(g.L, o);
    o += g.n;
    g.L = null;
  }
  return { I, groups, nCast: a };
}

const bg = (dev, layout, ...x) =>
  dev.createBindGroup({
    layout,
    entries: x.map((e, binding) => ({ binding, resource: e instanceof GPUBuffer ? { buffer: e } : e })),
  });

const built = new WeakMap();
export function pipelines(r, opts = {}, air = true) {
  const dev = r.device,
    legacy = r.commonWGSL.includes('fn flShade(') || opts.hosted ? 0 : 1;
  const common = opts.wgsl || withLight(r.commonWGSL);
  let G = built.get(r);
  if (!G || G.common !== common || G.legacy !== legacy) {
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const T = {
      u: { buffer: { type: 'uniform' } },
      r: { buffer: { type: 'read-only-storage' } },
      d: { texture: { sampleType: 'depth' } },
    };
    const lay = (s, vis) =>
      dev.createBindGroupLayout({ entries: [...s].map((c, binding) => ({ binding, visibility: vis, ...T[c] })) });
    const Lsol = lay('urr', VF),
      Ld = lay('urrd', VF);
    const mS = shader(dev, W.solidCode(common, legacy), 'events.solid');
    const mSh = shader(dev, W.SHADOW, 'events.shadow');
    const pS = dev.createRenderPipeline({
      label: 'events.solid',
      layout: r.pipelineLayout([Lsol]),
      vertex: { module: mS, entryPoint: 'vs' },
      fragment: { module: mS, entryPoint: 'fs', targets: [{ format: HDR }, { format: VEL }, { format: HDR }] },
      depthStencil: DS,
      primitive: { cullMode: 'none' },
    });
    const pSh = dev.createRenderPipeline({
      label: 'events.shadow',
      layout: r.pipelineLayout([Lsol], true),
      vertex: { module: mSh, entryPoint: 'vss' },
      depthStencil: DS,
      primitive: { cullMode: 'none' },
    });
    G = { common, legacy, Lsol, Ld, pS, pSh, pD: null };
    built.set(r, G);
  }
  if (air && !G.pD) {
    const mD = shader(dev, W.airCode(common, legacy), 'events.air');
    const bl = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
    G.pD = dev.createRenderPipeline({
      label: 'events.air',
      layout: r.pipelineLayout([G.Ld]),
      vertex: { module: mD, entryPoint: 'vs' },
      fragment: {
        module: mD,
        entryPoint: 'fs',
        targets: [
          { format: HDR, blend: { color: bl, alpha: bl } },
          { format: VEL, writeMask: 0 },
        ],
      },
      primitive: { topology: 'triangle-strip' },
      depthStencil: { format: DEPTH, depthWriteEnabled: false, depthCompare: 'greater' },
    });
  }
  return G;
}

export function createRenderer(r, events, P, ground, opts = {}) {
  const dev = r.device;
  const { legacy, Lsol, Ld, pS, pSh, pD } = pipelines(
    r,
    opts,
    events.some((e) => e.air.parts.length),
  );
  const ubo = (n) => dev.createBuffer({ size: n * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const ST = GPUBufferUsage.STORAGE,
    trash = [];
  const keep = (x) => (trash.push(x), x);
  const E = events.map((e, ei) => {
    const sc = e.cfg.scale || 1,
      nb = e.bake.nb;
    const V = new Float32Array(e.wood.V.length + e.snow.V.length);
    V.set(e.wood.V);
    V.set(e.snow.V, e.wood.V.length);
    const { I, groups, nCast } = layoutIndex(e);
    const o = {
      e,
      idx: ei + 1,
      nb,
      ni: I.length,
      groups,
      nCast,
      draws: [],
      U: new Float32Array(12),
      bones: new Float32Array(nb * 16),
      key: '',
      vis: false,
      n: 0,
    };
    o.ub = keep(ubo(12));
    o.vb = keep(buf(dev, V, ST, 'ev.v'));
    o.ib = keep(buf(dev, I, GPUBufferUsage.INDEX, 'ev.i'));
    o.bb = keep(dev.createBuffer({ size: nb * 64, usage: ST | GPUBufferUsage.COPY_DST }));
    o.g = bg(dev, Lsol, o.ub, o.vb, o.bb);
    o.cur = o.bones.subarray(0, nb * 8);
    o.prev = o.bones.subarray(nb * 8);
    o.lo = e.lo.map((v) => v - 0.6 * sc);
    o.hi = e.hi.map((v) => v + 0.6 * sc);
    if (e.air.parts.length) {
      const A = (o.A = packAir(e.air, {
        sc,
        gain: e.cfg.airGain ?? 1,
        veil: e.cfg.veil,
        sun: r.sun?.dir ? [...r.sun.dir] : null,
      }));
      o.AU = new Float32Array(32);
      o.aub = keep(ubo(32));
      o.ab = [o.aub, keep(buf(dev, A.H, ST)), keep(buf(dev, A.S, ST))];
      o.aEnd = 0;
      for (const q of A.ranges) for (let i = 0; i < q.n; i++) o.aEnd = Math.max(o.aEnd, q.t0s[i] + q.maxL);
      o.aStart = Math.min(...A.ranges.filter((q) => q.n).map((q) => q.t0s[0]));
    }
    return o;
  });
  const state = { on: true, live: 0 };
  const sel = (o) => !P.only || P.only === o.idx;
  const timeOf = (o, f) => (P.hold && sel(o) ? o.e.tStart : f.time - o.e.at + (sel(o) ? P.shift : 0));
  const solid = {
    name: 'events',
    order: 30,
    fx: false,
    params: P,
    state,
    events: E.map((o) => o.e),
    update(f) {
      state.live = 0;
      for (const o of E) {
        o.n = 0;
        o.vis = false;
        o.act = false;
        if (!state.on || !P.on) continue;
        const off = o.e.hide;
        if (off && off.length) {
          let h = false;
          for (const q of off)
            if (f.time >= q[0] - 1e-7 && f.time < q[1] - 1e-7) {
              h = true;
              break;
            }
          if (h) continue;
        }
        const t = timeOf(o, f),
          B = o.e.bake,
          sc = o.e.cfg.scale || 1;
        o.vis = !!rect(f.viewProj, o.lo, o.hi);
        o.act = true;
        const tc = Math.min(o.e.tEnd, Math.max(o.e.tStart, t)),
          tp = (P.hold && sel(o)) || !f.historyValid ? tc : Math.min(o.e.tEnd, Math.max(o.e.tStart, t - f.dt));
        const key = tc + ',' + tp;
        if (key !== o.key) {
          o.key = key;
          sampleBones(B, tc, o.cur);
          sampleBones(B, tp, o.prev);
          dev.queue.writeBuffer(o.bb, 0, o.bones);
          const fr = (tc - B.t0) * B.hz;
          o.draws = [[0, o.e.wood.ni]];
          for (const g of o.groups)
            if (fr > g.a - 1 && fr < g.b + 1) {
              const l = o.draws[o.draws.length - 1];
              if (l[0] + l[1] === g.i) l[1] += g.n;
              else o.draws.push([g.i, g.n]);
            }
        }
        const uk = P.wood + ',' + P.snow + ',' + P.minPx + ',' + P.grass + ',' + P.form;
        if (uk !== o.uk) {
          o.uk = uk;
          o.U.set([
            P.wood * (o.e.cfg.woodGain ?? 1),
            P.snow * (o.e.cfg.snowGain ?? 1),
            P.minPx * ((o.e.cfg.minPx ?? 0.45) / 0.45),
            legacy,
            o.nb,
            0,
            P.grass * (o.e.cfg.grassGain ?? 1),
            P.form * (o.e.cfg.snowForm ?? 1),
            0,
            0,
            0,
            0,
          ]);
          dev.queue.writeBuffer(o.ub, 0, o.U);
        }
        if (o.A && o.vis && P.air > 0 && !(P.hold && sel(o)) && t >= o.aStart && t <= o.aEnd + 0.3) {
          const [a, g, c] = o.A.ranges.map((q) => window_(q, t));
          if (P.fine <= 0) a[1] = 0;
          if (P.grains <= 0) {
            g[1] = 0;
            c[1] = 0;
          }
          o.n = a[1] + g[1] + c[1];
          if (!o.n) continue;
          o.nf = a[1] * W.KF;
          o.ng = g[1] * W.KG + c[1] * W.KC;
          state.live += o.n;
          const k = o.e.cfg.airScale ?? 1;
          o.AU.set([
            t,
            o.A.hz,
            ...a,
            ...g,
            ...c,
            0,
            0,
            0,
            sc * k,
            1,
            0,
            0,
            P.shutter * (o.e.cfg.shutter ?? 1),
            P.grains * (o.e.cfg.grainGain ?? 1),
            P.fine * (o.e.cfg.fineGain ?? 1),
            P.density,
            P.glint * (o.e.cfg.glint ?? 1),
            P.sun,
            P.ambient,
            P.visFloor,
            legacy,
            o.n,
            P.size,
            P.cover,
            P.spread,
            o.e.cfg.streak ?? 0.5,
            o.e.cfg.scatter ?? 1,
            (o.e.cfg.form ?? 0.6) * P.form,
            o.e.cfg.soft ?? 0,
          ]);
          dev.queue.writeBuffer(o.aub, 0, o.AU);
        }
      }
    },
    drawShadow(pass, c) {
      if (!P.shadow || P.quality < 0.5) return;
      let set = false;
      const C = r.cascades;
      for (const o of E) {
        if (!o.act) continue;
        const sc = o.e.cfg.scale || 1;
        if (C.texels[c] > 0.04 * sc) continue;
        const M = C.mats[c];
        if (!rect(M, o.lo, o.hi, true)) continue;
        if (!set) {
          pass.setPipeline(pSh);
          set = true;
        }
        pass.setBindGroup(2, o.g);
        pass.setIndexBuffer(o.ib, 'uint32');
        for (let i = 0; i < o.draws.length; i++) {
          const [a, n] = o.draws[i];
          if (i === 0) {
            if (o.nCast) pass.drawIndexed(o.nCast);
            if (n > o.e.wood.ni) pass.drawIndexed(n - o.e.wood.ni, 1, o.e.wood.ni);
          } else pass.drawIndexed(n, 1, a);
        }
      }
    },
    drawOpaque(pass) {
      let set = false;
      for (const o of E) {
        if (!o.vis) continue;
        if (!set) {
          pass.setPipeline(pS);
          pass.setBindGroup(1, r.emptyBG);
          set = true;
        }
        pass.setBindGroup(2, o.g);
        pass.setIndexBuffer(o.ib, 'uint32');
        for (const [a, n] of o.draws) pass.drawIndexed(n, 1, a);
      }
    },
    dispose() {
      for (const b of trash) b.destroy();
    },
  };
  const air = {
    name: 'eventsAir',
    order: 22,
    fx: true,
    listed: true,
    drawTransparent(pass) {
      if (!state.live) return;
      pass.setPipeline(pD);
      pass.setBindGroup(1, r.emptyBG);
      for (const o of E)
        if (o.n) {
          if (o.dv !== r.views.depth) {
            o.dv = r.views.depth;
            o.gD = bg(dev, Ld, ...o.ab, o.dv);
          }
          pass.setBindGroup(2, o.gD);
          pass.draw(4, o.nf + o.ng);
        }
    },
  };
  return { solid, air };
}
