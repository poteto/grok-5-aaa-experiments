import * as SH from '../neartrees/shaders.js';
import { woodTextures, needleTexture, WS, rng } from './tex.js';
import { detailTree, release } from './grow.js';
import * as D from './shade.js';
import { QUALITY } from './quality.js';

export const params = { 'neartrees.detail': { value: 1, min: 0, max: 1 } };
const LOOK = {
  leaf: 1.0,
  sun: 1.05,
  sky: 1.0,
  traced: 0.4,
  wood: 1.0,
  relief: 1.0,
  brown: 1.0,
  tuft: 0.9,
  widen: 0.8,
  grey: 1.0,
  limb: 1.0,
};
const VS = 24;

import { worldTake } from '../fast/world/pool.js';
let ltTex = null;
export const ltRelease = () => {
  ltTex = null;
};
async function textureArray(g, dev, preTex) {
  const W = preTex || (await worldTake('wood', () => [...woodTextures(), needleTexture()]));
  ltTex = W.slice(0, 4);
  const t = g.tex(WS, WS, 'rgba8unorm', {
    mips: 10,
    layers: W.length,
    array: true,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  W.forEach((w, k) =>
    w.forEach((d, m) => {
      const s = WS >> m;
      dev.queue.writeTexture(
        { texture: t.t, mipLevel: m, origin: [0, 0, k] },
        d,
        { bytesPerRow: s * 4, rowsPerImage: s },
        [s, s, 1],
      );
    }),
  );
  return t;
}

export async function attach(E, film, cfg, X) {
  const t0 = performance.now(),
    g = E.g,
    dev = E.device,
    W = E.W;
  const cheap = (cfg.detail || QUALITY) === 'cheap';
  const light = E.wgsl('light');
  if (!SH.canCache(light)) throw new Error('treedetail: this light model is not supported');
  const P = D.parts(SH, cfg);
  const pipes = Promise.all([
    E.compute('treedetail/probe', light + SH.probe(cfg)),
    E.surface('treedetail/draw', light + D.draw(P, cfg, false, cheap), { cull: 'none' }),
    E.surface('treedetail/close', light + D.draw(P, cfg, true, cheap), { cull: 'none' }),
  ]);
  pipes.catch(() => {});
  let G, I, groups, CL, NC, cones, tufts, t1, ni;
  const preTD = X._pre?.td && X._pre.td.cheap === cheap && X._pre.lod ? X._pre.td : null;
  if (preTD) {
    G = preTD.G;
    I = preTD.I;
    groups = preTD.groups;
    CL = preTD.CL;
    NC = CL.length / 8;
    cones = preTD.cones;
    tufts = preTD.tufts;
    ni = I.length;
    t1 = performance.now();
  } else {
    const Hg = W.ground ? (x, z) => W.ground(x, z) : (x, z) => W.height(x, z);
    const sun = E.lightConfig.sun,
      wind = W.wind || [0.8, 0.6];
    const lavaD = W.layers && W.layers.lavaDist ? (x, z) => W.sample('lavaDist', x, z) : null;
    const sunA = Math.atan2(sun[2], sun[0]),
      windA = Math.atan2(wind[1], wind[0]);
    let cx = 0,
      cz = 0;
    for (const V of X.views || []) {
      cx += V.e[0];
      cz += V.e[2];
    }
    const nvw = (X.views || []).length;
    const R = rng(4242);
    const meshes = X.trees.map((t, k) => {
      const crowd = [];
      let ox = 0,
        oz = 0;
      for (const o of X.trees) {
        if (o === t) continue;
        const dx = o.x - t.x,
          dz = o.z - t.z,
          d = Math.hypot(dx, dz);
        if (d < 8 && d > 0.1) {
          const w = Math.min(1, (8 - d) / 5);
          crowd.push([dx / d, dz / d, w, (o.y + o.h - t.y) / t.h]);
          ox -= (dx / d) * w;
          oz -= (dz / d) * w;
        }
      }
      ox += Math.cos(sunA) * 0.5 + Math.cos(windA) * 0.3 + R.s(0.5);
      oz += Math.sin(sunA) * 0.5 + Math.sin(windA) * 0.3 + R.s(0.5);
      let heatA = null;
      if (t.burnt) {
        heatA = 0;
        if (lavaD) {
          const gx = lavaD(t.x - 8, t.z) - lavaD(t.x + 8, t.z),
            gz = lavaD(t.x, t.z - 8) - lavaD(t.x, t.z + 8);
          if (Math.hypot(gx, gz) > 1e-3) heatA = Math.atan2(gz, gx);
        }
      }
      const faceA = nvw ? Math.atan2(cz / nvw - t.z, cx / nvw - t.x) : R() * 6.28;
      return (X.grow || detailTree)(t.sp, {
        h: t.h,
        sun,
        sunA,
        windA,
        openA: Math.atan2(oz, ox),
        heatA,
        faceA,
        seed: 101 + k * 37,
        cheap,
        yaw: t.yaw,
        crop: [0.7, 0.2, 0, 1.6, 0.6, 0, 0.9, 0.3][k % 8] * (t.burnt ? 0.3 : 1),
        gap: !t.burnt && k % 3 !== 2,
        flag: !t.burnt && (k === 0 || k === 3 || k === 6),
        scar: k % 4 === 1,
        crowd(a, y) {
          let c = 0;
          const dx = Math.cos(a),
            dz = Math.sin(a);
          for (const q of crowd) if (y < q[3]) c = Math.max(c, q[2] * Math.max(0, (dx * q[0] + dz * q[1] - 0.3) / 0.7));
          return c;
        },
      });
    });
    release();
    t1 = performance.now();
    let nv = 0;
    ni = 0;
    for (const M of meshes) {
      nv += M.nv;
      ni += M.I.length;
    }
    G = new Float32Array(Math.max(1, nv) * VS);
    I = new Uint32Array(Math.max(3, ni));
    groups = [];
    const cell = cheap ? 1.5 : 1.1,
      map = new Map(),
      acc = [];
    let v0 = 0,
      i0 = 0;
    cones = 0;
    tufts = 0;
    X.trees.forEach((t, k) => {
      const M = meshes[k],
        w = t.h * t.wid,
        sc = 1 / Math.max(M.top, 0.9);
      cones += M.nCone;
      tufts += M.nTuft;
      for (let v = 0; v < M.nv; v++) {
        const o = (v0 + v) * VS,
          x = M.P[v * 3],
          y = M.P[v * 3 + 1],
          z = M.P[v * 3 + 2];
        const X_ = x * w * sc,
          Z_ = z * w * sc;
        let Y_ = y * t.h * sc;
        if (y < 0.07) {
          const q = Math.min(1, Math.hypot(x, z) / 0.07) * Math.min(1, (0.07 - y) / 0.06);
          Y_ += Math.max(-1.2, Math.min(1.2, Hg(t.x + X_, t.z + Z_) - t.y - 0.1)) * q;
        }
        const nx = M.N[v * 3],
          ny = M.N[v * 3 + 1],
          nz = M.N[v * 3 + 2],
          kind = M.A[v * 4 + 1],
          leaf = kind === 1 ? 1 : 0;
        G[o] = X_;
        G[o + 1] = Y_;
        G[o + 2] = Z_;
        G[o + 3] = t.slot;
        G[o + 4] = nx;
        G[o + 5] = ny;
        G[o + 6] = nz;
        const bin = Math.floor((Math.atan2(nz, nx) / 6.2832 + 1) * 6) % 6;
        const key =
          ((((k * 64 + Math.floor(X_ / cell) + 32) * 64 + Math.floor(Y_ / cell) + 8) * 64 +
            Math.floor(Z_ / cell) +
            32) *
            8 +
            bin) *
            2 +
          leaf;
        let q = map.get(key);
        if (q === undefined) {
          q = acc.length / 9;
          map.set(key, q);
          acc.push(0, 0, 0, t.slot, 0, 0, 0, leaf ? 0.6 : 0, 0);
        }
        const b = q * 9;
        acc[b] += X_;
        acc[b + 1] += Y_;
        acc[b + 2] += Z_;
        acc[b + 4] += nx;
        acc[b + 5] += ny;
        acc[b + 6] += nz;
        acc[b + 8]++;
        G[o + 7] = q;
        for (let j = 0; j < 4; j++) {
          G[o + 8 + j] = M.A[v * 4 + j];
          G[o + 12 + j] = M.X[v * 4 + j];
          G[o + 16 + j] = M.Y[v * 4 + j];
        }
        if (leaf) {
          G[o + 16] *= w * sc;
          G[o + 17] *= t.h * sc;
          G[o + 18] *= w * sc;
        }
        const ax = M.axis[Math.max(0, Math.min(10, Math.round(y * 10)))];
        G[o + 20] = (x - ax[0]) * t.wid;
        G[o + 21] = (z - ax[1]) * t.wid;
      }
      for (let j = 0; j < M.I.length; j++) I[i0 + j] = v0 + M.I[j];
      groups.push({
        x: t.x,
        y: t.y + t.h / 2,
        z: t.z,
        r: t.h * 0.8,
        h: t.h,
        a: i0,
        n: M.I.length,
        nf: M.far,
        ns: M.shared,
        d: 0,
        px: 0,
      });
      v0 += M.nv;
      i0 += M.I.length;
    });
    NC = acc.length / 9;
    CL = new Float32Array(Math.max(1, NC) * 8);
    for (let q = 0; q < NC; q++) {
      const o = q * 9,
        w = acc[o + 8],
        l = Math.hypot(acc[o + 4], acc[o + 5], acc[o + 6]) || 1;
      CL.set(
        [
          acc[o] / w,
          acc[o + 1] / w,
          acc[o + 2] / w,
          acc[o + 3],
          acc[o + 4] / l,
          acc[o + 5] / l,
          acc[o + 6] / l,
          acc[o + 7],
        ],
        q * 8,
      );
    }
  }
  const own = [],
    keep = (r) => (own.push(r), r),
    sbo = (a) => keep(g.sbo(a.byteLength, a));
  const t2 = performance.now(),
    tex = keep(await textureArray(g, dev, X._pre?.woodTex)),
    t3 = performance.now();
  const bI = keep(g.buf(I.byteLength, GPUBufferUsage.INDEX, I)),
    bK = keep(g.sbo(I.byteLength, I, GPUBufferUsage.INDEX));
  const U = new Float32Array(16),
    bU = keep(g.ubo(64)),
    TU = new Float32Array(16),
    bTU = keep(g.ubo(64));
  const bind = {
    nt_u: bU,
    nt_t: X.bind.nt_t,
    nt_sway: X.bind.nt_sway,
    nt_cl: sbo(CL),
    nt_lo: keep(g.sbo(Math.max(1, NC) * 64)),
    td_u: bTU,
    td_tex: tex,
    td_g: sbo(G),
  };
  const [[pP, pN, pK], pB] = await Promise.all([
    pipes,
    E.compute('treedetail/cut', E.wgsl() + D.bake(SH, cfg, I.length / 3)),
  ]);
  let cut = false;
  const gP = pP.bind(bind),
    gN = pN.bind(bind),
    gK = pK.bind(bind);
  const vis = [];
  const passes = [
    E.pass({
      stage: 'light',
      name: 'treedetail/probe',
      order: 61,
      run(enc, f) {
        vis.length = 0;
        const cam = f?.cam;
        for (const Q of groups) {
          if (cam) {
            const x = Q.x - cam.eye[0],
              y = Q.y - cam.eye[1],
              z = Q.z - cam.eye[2],
              d = x * cam.f[0] + y * cam.f[1] + z * cam.f[2];
            if (d < -Q.r) continue;
            const sx = Math.abs(x * cam.r[0] + y * cam.r[1] + z * cam.r[2]) / cam.tx,
              sy = Math.abs(x * cam.u[0] + y * cam.u[1] + z * cam.u[2]) / cam.ty;
            if (sx - d * cam.tx > Q.r * Math.hypot(1, cam.tx) || sy - d * cam.ty > Q.r * Math.hypot(1, cam.ty))
              continue;
            Q.d = d;
            Q.px = (Q.h / Math.max(d, 0.1) / cam.ty) * ((E.T?.h || 1080) * 0.5);
          }
          vis.push(Q);
        }
        if (!cut && passes[1].enabled !== false) {
          cut = true;
          g.dispatch(pB, { ...bind, nt_ix: bK }, Math.ceil(I.length / 3 / 64));
        }
        if (!vis.length) return;
        vis.sort((a, b) => a.d - b.d);
        const p = enc.beginComputePass();
        p.setPipeline(pP.pipe);
        p.setBindGroup(0, gP);
        p.dispatchWorkgroups(Math.ceil(NC / 64));
        p.end();
      },
    }),
    E.draw({
      stage: 'opaque',
      name: 'treedetail/draw',
      order: 12,
      draw(rp) {
        if (!vis.length) return;
        const near = cfg.closePx || 700;
        rp.setPipeline(pN.pipe);
        rp.setBindGroup(0, gN);
        rp.setIndexBuffer(bK, 'uint32');
        let any = false;
        for (const Q of vis) {
          if (Q.px > near) any = true;
          else rp.drawIndexed(Q.nf, 1, Q.a);
        }
        if (any) {
          rp.setPipeline(pK.pipe);
          rp.setBindGroup(0, gK);
          rp.setIndexBuffer(bI, 'uint32');
          for (const Q of vis)
            if (Q.px > near) {
              rp.drawIndexed(Q.ns, 1, Q.a);
              if (Q.n > Q.nf) rp.drawIndexed(Q.n - Q.nf, 1, Q.a + Q.nf);
            }
        }
      },
    }),
  ];
  const look = { ...LOOK };
  const stats = {
    quality: cheap ? 'cheap' : 'rich',
    tris: ni / 3,
    farTris: groups.reduce((s, q) => s + q.nf, 0) / 3,
    tufts,
    cones,
    probes: NC,
    growMs: Math.round(t1 - t0),
    texMs: Math.round(t3 - t2),
    ms: Math.round(performance.now() - t0),
  };
  return {
    stats,
    look,
    passes,
    inner: { bind, CL, G, I, groups, tex: ltTex, _preLod: preTD ? X._pre.lod : null },
    update(f) {
      const pr = f.params || {},
        on = (pr['neartrees.detail'] ?? 1) > 0.5,
        show = (pr['neartrees.show'] ?? 1) > 0.5;
      X.skip(on);
      for (const p of passes) p.enabled = on && show;
      U.set(X.U);
      U[11] = NC;
      dev.queue.writeBuffer(bU, 0, U);
      TU.set([
        look.leaf,
        look.sun,
        look.sky,
        look.traced,
        look.wood,
        look.relief,
        look.brown,
        look.tuft,
        look.widen,
        look.grey,
        look.limb,
        0,
      ]);
      dev.queue.writeBuffer(bTU, 0, TU);
    },
    retire() {
      cut = true;
      G = I = null;
      this.inner.G = this.inner.I = this.inner._preLod = null;
      passes[1].draw = () => {};
      passes[1].enabled = false;
      for (const r of [bind.td_g, bI, bK]) r.destroy();
    },
    dispose() {
      for (const r of own) r.destroy();
    },
  };
}
