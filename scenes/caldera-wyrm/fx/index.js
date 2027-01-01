import { SPEED as spdState } from './speed/state.js';
import { spdMarcher } from './speed/march.js';

import LOOK from './look.js';
import { columnShape, MIP3 } from './column.js';
import { buildDetail, buildLobes } from './detail.js';
import { adoptLobes } from './speed/noise.js';
import { createWisp } from './wisp/index.js';
import * as V from './volume.js';
import { interleave } from './interleave.js';
import * as ST from './steam.js';
import { buildHeat, HW, HH } from './haze.js';
import { createParticles } from './particles/index.js';
import { ERUPT_WGSL, eruptTable, erupt, schedule } from './eruption.js';
import { buildCauli } from './cauli.js';
import { dustResources, dustWGSL, createDust } from './dustvol.js';

function mips3(g, pipe, t) {
  g.run((e) => {
    const c = e.beginComputePass();
    c.setPipeline(pipe.pipe);
    for (let m = 1; m < t.mips; m++) {
      c.setBindGroup(0, pipe.bind({ fx_a: t.mip(m - 1), fx_o: t.mip(m) }));
      c.dispatchWorkgroups(
        Math.ceil(t.w / (4 << m)),
        Math.ceil(t.h / (4 << m)),
        Math.ceil(t.t.depthOrArrayLayers / (4 << m)),
      );
    }
    c.end();
  });
}

export const params = Object.fromEntries(
  V.TUNE.map((k) => ['fx.' + k, { value: LOOK[k], min: k === 'dGain' ? -1 : 0, max: k === 'softR' ? 200 : 4 }]),
);
export async function init(E) {
  const { g, device, W } = E,
    C = LOOK;
  schedule(E.film);
  g.named.er_tab = g.buf(1024, GPUBufferUsage.UNIFORM, eruptTable());
  let sun = (E.lightConfig?.sun || [-0.768, 0.07, 0.636]).slice();
  const sl = Math.hypot(...sun);
  sun = sun.map((x) => x / sl);
  const S = columnShape(W, C),
    core = E.wgsl('core');
  const wisp = await createWisp(E, sun, S);
  wisp.speed = spdState;
  const cauP = buildCauli(E);
  cauP.catch(() => {});
  const [det, lobes, pm] = await Promise.all([buildDetail(E), buildLobes(E), E.compute('mip3', MIP3)]);
  mips3(g, pm, det);
  mips3(g, pm, lobes);
  const cau = await cauP;
  mips3(g, pm, cau);
  g.named.fx_cau = cau;
  Object.assign(g.named, { fx_det: det, fx_lob: lobes });
  const U = g.ubo(80),
    ua = new Float32Array(20);
  g.named.fx_u0 = U;
  const sph = g.ubo(S.spheres.length * 16);
  device.queue.writeBuffer(sph, 0, new Float32Array(S.spheres.flat()));
  g.named.fx_sph = sph;
  const steam = ST.placeSteam(E);
  const SU = g.ubo(16 + ST.MAXS * 96),
    sa = new Float32Array(4 + ST.MAXS * 24),
    slt = g.tex(ST.MAXS * 3, 2, 'rgba16float');
  const heat = buildHeat(g, W);
  const hoff = g.tex(HW, HH, 'rgba16float');
  Object.assign(g.named, { fx_st: SU, fx_sl: slt, fx_hot: heat.tex, fx_hoff: hoff });
  const fused = typeof E.perf?.setDistortion === 'function';
  if (fused)
    E.perf.setDistortion({
      parts: [],
      wgsl: heat.apply + 'fn resolveDistort(uv: vec2f, z: f32) -> vec2f { return fx_hoffAt(uv, z); }',
      bind: {},
    });
  let heatOn = false,
    heatWas = true;
  for (const s of steam) {
    s.mid = ST.steamMid(s, 0.5);
    const e = ST.steamMid(s, 1);
    s.bound =
      Math.max(
        Math.hypot(e[0] - s.mid[0], e[1] - s.mid[1], e[2] - s.mid[2]),
        Math.hypot(s.mid[0] - s.position[0], s.mid[1] - s.position[1], s.mid[2] - s.position[2]),
      ) +
      s.radius * 3.2 +
      s.height * 0.15;
  }
  const order = [];
  let phys;
  let dust = null,
    dres = null;
  let P = null,
    R = null,
    parts = null,
    seq = 0,
    res,
    IL = null,
    ilOn = false;
  const fountain = (t) => 0.4 + 1.1 * erupt(t - 0.1) + 0.4 * ((parts?.fountain ? parts.fountain(t) : 1) - 1);
  const api = {
    cutAt: (eye) =>
      Math.max(
        Math.hypot(
          ...S.axis(300)
            .slice(0, 3)
            .map((v, i) => v - eye[i]),
        ) - 350,
        1,
      ),
    wgsl: wisp.wgsl,
    wisp,
    column: { base: S.base, height: Math.round(S.TOP), axis: S.axis, min: S.min, max: S.max },
    steam: steam.map(({ position, height, radius, strength, kind }) => ({ position, height, radius, strength, kind })),
    fountain,
    async ready() {
      schedule(E.film, W.vent);
      device.queue.writeBuffer(g.named.er_tab, 0, eruptTable());
      const lw = E.wgsl('light'),
        own = lw.includes('fn eruptAt(') ? '' : ERUPT_WGSL,
        has = (n) => new RegExp(`fn\\s+${n}\\s*\\(`).test(lw);
      const L = { ms: !!E.light?.mediaMultiScatter, haze: has('lightHaze'), undo: !!E.light?.probeHasFxShadow };
      const com = V.COMMON(C),
        mx = { srcFactor: 'one', dstFactor: 'one', operation: 'max' };
      const mw = V.marchWGSL(S, C, L, ST.steamWGSL(C), dustWGSL(false), E.light?.atmoMerge || '', wisp.march);
      IL = E.ctx?.options?.noInterleave ? null : interleave(mw, V.tempWGSL, E.ctx?.options?.interleave || {});
      const [tab, march, temp, comp, mask, pp, stl, hp] = await Promise.all([
        wisp.ready(lw),
        spdMarcher(E, wisp)('column', lw + own + com + (IL ? IL.march : mw)),
        E.compute('temporal', core + com + (IL ? IL.temp : V.tempWGSL)),
        E.render(
          'composite',
          core + V.compWGSL(fused ? '' : heat.apply),
          fused
            ? {
                depth: false,
                targets: [
                  {
                    format: 'rgba16float',
                    blend: {
                      color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
                      alpha: { srcFactor: 'zero', dstFactor: 'one' },
                    },
                  },
                ],
              }
            : { depth: false },
        ),
        E.capture &&
          E.render('mask', core + V.compWGSL(''), {
            depth: false,
            fs: 'fm',
            targets: [{ format: 'r16float', blend: { color: mx, alpha: mx } }],
          }),
        createParticles(E, { noise: det, occlusion: '', parts: ['media'], config: { gain: 0.7 } }),
        E.compute('steamLight', lw + ST.steamLightWGSL),
        E.compute('heat', core + com + heat.wgsl),
      ]);
      adoptLobes(E, wisp.source, lw + own + com + mw);
      wisp.bindBuild();
      P = { tab, march, temp, comp, mask, hp };
      parts = pp;
      dres = dustResources(g);
      dust = await createDust(E, dres, pp.bursts || [], lw, pp.phys, det);
      res = { tab: g.tex(V.NT + 3, V.NS, 'rgba16float') };
      res.s = stl.bind({ fx_so: slt });
      P.stl = stl;
      E.pass({
        stage: 'pre',
        name: 'sunMap',
        run(enc, f) {
          wisp.encode(enc, f, fountain(f.t));
        },
      });
      E.pass({
        stage: 'volume',
        name: 'column',
        order: 10,
        run(enc, f) {
          const c = enc.beginComputePass(),
            k = f.ping ?? 0;
          dust.run(c);
          wisp.table(c);
          if (order.length) {
            c.setPipeline(P.stl.pipe);
            c.setBindGroup(0, res.s);
            c.dispatchWorkgroups(1);
          }
          if (ilOn) g.disp(c, march, R.march, R.il[0], R.il[1]);
          else g.disp(c, march, R.march, R.w, R.h);
          g.disp(c, temp, R.temp[k], R.w, R.h);
          if (heatOn || heatWas) g.disp(c, hp, R.heat, HW, HH);
          c.end();
        },
      });
      E.pass({
        stage: 'composite',
        name: 'composite',
        order: 10,
        run(enc, f) {
          const T = f.T || E.T,
            k = f.ping ?? 0;
          if (R.src) enc.copyTextureToTexture({ texture: T.color.t }, { texture: R.src.t }, [T.w, T.h]);
          let rp = enc.beginRenderPass({
            colorAttachments: [{ view: T.color.view, loadOp: fused ? 'load' : 'clear', storeOp: 'store' }],
          });
          rp.setPipeline(comp.pipe);
          rp.setBindGroup(0, R.comp[k]);
          rp.draw(3);
          rp.end();
          if (mask) {
            rp = enc.beginRenderPass({ colorAttachments: [{ view: T.fxMask.view, loadOp: 'load', storeOp: 'store' }] });
            rp.setPipeline(mask.pipe);
            rp.setBindGroup(0, R.mask[k]);
            rp.draw(3);
            rp.end();
          }
        },
      });
    },
    resize(T) {
      E.light?.atmo?.resize(T);
      const w = Math.ceil(T.w / C.div),
        h = Math.ceil(T.h / C.div),
        mk = (a = w, b = h) => T.tex(a, b, 'rgba16float');
      const c = mk(),
        z = mk(),
        hist = [mk(), mk()],
        src = fused ? null : mk(T.w, T.h),
        d = { fx_depth: T.depth },
        z2 = IL ? mk() : z;
      R = {
        w,
        h,
        src,
        il: IL && IL.size(w, h),
        heat: P.hp.bind({ ...d, fx_ho: hoff }),
        march: P.march.bind({ ...wisp.bind(), ...d, fx_oc: c, fx_oz: z }),
        temp: [0, 1].map((k) =>
          P.temp.bind({ ...d, fx_c: c, fx_z: z, fx_prev: hist[k ^ 1], fx_o: hist[k], fx_zo: z2 }),
        ),
        comp: [0, 1].map((k) => P.comp.bind({ ...(src && { fx_src: src }), fx_c: hist[k], fx_z: z2, ...d })),
        mask: P.mask && [0, 1].map((k) => P.mask.bind({ fx_c: hist[k], fx_z: z2, ...d })),
      };
      parts?.resize?.(T);
    },
    update(f) {
      parts?.update?.(f);
      dust.update(f);
      seq = f.historyValid ? seq + 1 : 0;
      ua.set([((seq % 64) * 0.618034) % 1, fountain(f.t), C.evo, f.historyValid ? 1 : 0.75, Math.min(seq, 64), C.haze]);
      ilOn = !!IL && IL.frame(ua, seq, f.historyValid, f.dt);
      heatWas = heatOn;
      heatOn = C.haze > 0 && (2 * f.cam.ty) / (E.T?.h || 1080) <= 0.0014;
      V.TUNE.forEach((k, i) => (ua[8 + i] = f.params?.['fx.' + k] ?? C[k]));
      device.queue.writeBuffer(U, 0, ua);
      const { eye, f: fw, r: rt, u: up } = f.cam,
        tx = Math.hypot(...rt),
        ty = Math.hypot(...up);
      order.length = 0;
      for (const s of steam) {
        const v = [s.mid[0] - eye[0], s.mid[1] - eye[1], s.mid[2] - eye[2]],
          z = v[0] * fw[0] + v[1] * fw[1] + v[2] * fw[2],
          B = s.bound;
        if (z < -B || z > 6000) continue;
        const X = (v[0] * rt[0] + v[1] * rt[1] + v[2] * rt[2]) / tx,
          Y = (v[0] * up[0] + v[1] * up[1] + v[2] * up[2]) / ty;
        if (Math.abs(X) - z * tx > B * 1.5 || Math.abs(Y) - z * ty > B * 1.5) continue;
        s.z = z;
        order.push(s);
      }
      order.sort((a, b) => a.z - b.z);
      sa[0] = order.length;
      if (phys === undefined) {
        phys = E.physics?.active && typeof E.physics.wind === 'function' ? E.physics : null;
        if (phys)
          for (const s of steam) {
            const m = [0, 0];
            for (let k = 0; k < 10; k++) {
              const w = phys.wind(s.mid, k * 3);
              m[0] += (w?.[0] || 0) / 10;
              m[1] += (w?.[2] || 0) / 10;
            }
            s.mean = m;
          }
      }
      order.forEach((s, i) => {
        let px = 0,
          pz = 0;
        if (phys) {
          for (let k = 1; k <= 3; k++) {
            const w = phys.wind(s.mid, f.t - k);
            if (w) {
              px += (w[0] - s.mean[0]) / 3;
              pz += (w[2] - s.mean[1]) / 3;
            }
          }
          const lim = s.height * 0.15,
            sc = s.height / 30;
          px = Math.max(-lim, Math.min(lim, px * sc)) || 0;
          pz = Math.max(-lim, Math.min(lim, pz * sc)) || 0;
        }
        sa.set(
          [
            ...s.position,
            s.height,
            s.dir[0],
            s.dir[1],
            s.lean,
            s.grow,
            0,
            0,
            0,
            s.r0,
            s.dens,
            s.seed,
            s.crack,
            0,
            ...s.mid,
            s.bound,
            px,
            0,
            pz,
            0,
          ],
          4 + i * 24,
        );
      });
      device.queue.writeBuffer(SU, 0, sa);
    },
    stats: () => ({
      speed: spdState,
      steam: steam.length,
      dust: dust && {
        bakeMs: Math.round(dust.bakeMs),
        episodes: dust.eps.map((e) => ({
          t0: +e.t0.toFixed(2),
          span: +e.span.toFixed(1),
          c: e.c.map(Math.round),
          n: e.list.map((b) => [+b.t.toFixed(2), b.what || b.kind, +b.s.toFixed(2)].join(' ')),
        })),
      },
      particles: parts?.stats?.(),
    }),
    dispose() {
      wisp.dispose();
      parts?.dispose?.();
      dust?.destroy();
      dres?.destroy();
      det.destroy();
      g.named.fx_lob.destroy();
      res?.tab.destroy();
      for (const b of [U, sph, SU, slt, heat.tex, hoff]) b.destroy();
    },
  };
  return api;
}
