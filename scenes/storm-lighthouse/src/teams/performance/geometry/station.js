import { build, createScene } from './gpu.js';

export const STATION_LOD = { enabled: true, pixelError: 0.6, shadowError: 0.6, beamError: 1.0, cull: true };

const settingsFor = (ctx, extra) => ({
  ...STATION_LOD,
  ...(ctx.engine.profile?.geometry || {}),
  ...(ctx.options?.geometry || {}),
  ...extra,
});

export function describeStation(scene, lamp, cfg) {
  const meshes = [];
  scene.pages.forEach((pg, p) =>
    pg.items.forEach(({ m, v0, i0 }) => {
      if (m.proxyOnly) return;
      const g = m.geo,
        bytes = new Uint8Array(pg.V.buffer, pg.V.byteOffset + v0 * 32, g.nv * 32),
        S8 = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length),
        inst = m.inst || null;
      let sway = 0,
        spin = false,
        isway = 0;
      for (let v = 0; v < g.nv; v++) if (S8[v * 32 + 15] > sway) sway = S8[v * 32 + 15];
      if (inst)
        for (let k = 0; k < inst.length; k += 16) {
          if (inst[k + 15] !== 0) spin = true;
          if (inst[k + 14] > isway) isway = inst[k + 14];
        }
      const wind = bytes[24] & 192;
      const e = {
        bytes,
        nv: g.nv,
        idx: g.idx.subarray(0, g.ni),
        offset: v0,
        vb: p,
        inst,
        shadow: m.shadow !== false,
        maxDist: m.lod || 0,
        pad: sway / 127 + 0.02,
        fixed: !!(m.soft || m.noLod || spin),
        tag: { spin, name: m.name },
        group: cfg.cull ? (wind === 0 ? 1 : wind === 64 ? 2 : 0) : 0,
      };
      if (inst) e.shared = i0;
      if (isway > 0) e.instPad = (T) => 0.6 * T[14];
      if (spin) {
        e.noChunk = true;
        e.bounds = (b) => {
          const r =
            1.5 *
            Math.max(
              Math.abs(b[0] - lamp[0]),
              Math.abs(b[3] - lamp[0]),
              Math.abs(b[2] - lamp[2]),
              Math.abs(b[5] - lamp[2]),
            );
          b[0] = lamp[0] - r;
          b[3] = lamp[0] + r;
          b[2] = lamp[2] - r;
          b[5] = lamp[2] + r;
        };
      }
      meshes.push(e);
    }),
  );
  return meshes;
}

export async function startStationGeometry(ctx, scene, lamp, extra = {}) {
  const E = ctx.engine,
    cfg = settingsFor(ctx, extra);
  const release = () =>
    scene.pages.forEach((pg) => {
      pg.V = null;
    });
  if (!cfg.enabled || (E.profile?.off || []).includes('geoLod') || !scene.pages[0]?.V) {
    release();
    return null;
  }
  const t0 = performance.now();
  try {
    const plan = await build(describeStation(scene, lamp || E.services?.lighthouse?.lampPosition || [0, 0, 0], cfg), {
      workers: cfg.workers,
      ...(cfg.build || {}),
    });
    release();
    let P = null,
      cwDesc = null;
    const G = createScene(ctx.device, plan, {
      vertexBuffers: scene.pages.map((pg) => pg.vb),
      sharedIndices: scene.pages.map((pg) => pg.ib),
      bind: (pass, g, spec) => {
        if (P && !spec.shadow) {
          if (g === 2 && !P[2] && cwDesc) P[2] = ctx.device.createRenderPipeline(cwDesc);
          pass.setPipeline(P[g]);
        }
      },
      restore: (pass, spec) => {
        if (P && !spec.shadow) pass.setPipeline(P[0]);
      },
    });
    const noSpin = (g) => !g.tag.spin;
    const any = Float32Array.of(1 / 110, 0, 0, 0, 0, 1 / 110, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
    const api = {
      scene: G,
      cfg,
      off: false,
      buildMs: Math.round(performance.now() - t0),
      on: () => !api.off && !E.off?.has('geoLod'),
      async attach(desc, pipeline) {
        if (!cfg.cull || !desc) return api;
        const mk = (frontFace) =>
          ctx.device.createRenderPipelineAsync({
            ...desc,
            label: (desc.label || 'sfGbuf') + '.' + frontFace,
            primitive: { cullMode: 'back', frontFace },
          });
        cwDesc = { ...desc, label: (desc.label || 'sfGbuf') + '.cw', primitive: { cullMode: 'back', frontFace: 'cw' } };
        try {
          P = [pipeline, await mk('ccw'), null];
        } catch (e) {
          console.warn('[geometry] culling pipelines failed', e.message);
          P = null;
        }
        return api;
      },
      draw(pass, fr, info) {
        const f = fr.frame.views;
        return G.draw(pass, 'main', {
          matrix: f.viewProjNJ || f.viewProj,
          height: cfg.internal ? fr.height : E.outH || fr.height,
          eye: f.camPos,
          cull: !info?.noCull,
          error: cfg.pixelError,
        });
      },
      drawShadow(pass, fr, i, known = true) {
        const f = fr.frame.views,
          r =
            i === 0
              ? G.draw(pass, known ? 'key' : 'ext', {
                  matrix: known ? f.keyShadowMat : any,
                  height: known ? E.keyShadowSize || 4096 : E.beamShadowSize || 1024,
                  shadow: true,
                  far: true,
                  cull: known,
                  error: cfg.shadowError,
                })
              : G.draw(pass, 'beam' + i, {
                  matrix: f['beamShadowMat' + (i - 1)],
                  height: E.beamShadowSize || 1024,
                  shadow: true,
                  far: true,
                  filter: noSpin,
                  error: cfg.beamError,
                });
        api['shadowTris' + i] = r.drawn;
        return r;
      },
      set(o) {
        Object.assign(cfg, o);
        G.version++;
        if (E.budget?.cache) E.budget.cache.mat = null;
      },
      dispose() {
        G.dispose();
      },
    };
    const perf = (ctx.services.perf ||= {});
    perf.geometryLod = api;
    return api;
  } catch (e) {
    release();
    console.warn('[geometry] LOD build failed; drawing full detail.', e);
    return null;
  }
}
