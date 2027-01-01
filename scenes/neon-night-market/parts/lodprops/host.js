import * as LOD from './lod-contract.js';

export function makeHost(E) {
  const { d, S, host, G, ub, rb, XS } = E;
  let cur = null,
    active = null,
    keep = null,
    F = null,
    k0 = -1,
    done = 0;
  const api = {
    async scene(D, sc) {
      if (cur && cur.dispose) cur.dispose();
      cur = null;
      active = null;
      globalThis.__lodprops.live = null;
      const x = XS.find((q) => q.P === S.stall2Props && q.D && q.pipe);
      if (!x) return;
      k0 = 3 + 2 * x.slot;
      const mine = D.H.chunks.filter((c) => c.kind === k0 || c.kind === k0 + 1);
      if (!mine.length) return;
      const src = x.D.H.chunks,
        v0 = mine[0].v0 - src[0].v0,
        i0 = mine[0].i0 - src[0].i0;
      const chunks = mine.map((c, i) => ({ ...c, cut: c.kind === k0 + 1, spot: src[i] && src[i].spot }));
      api.x = x;
      api.byI = new Map(chunks.map((c) => [c.i0, c]));
      try {
        cur = await globalThis.__lodprops.attach({
          d,
          S,
          host,
          G,
          ub,
          rb,
          vb: sc.vb,
          ib: sc.ib,
          g0: sc.g0,
          gR: sc.gR,
          D,
          pack: x.D,
          v0,
          i0,
          chunks,
          tex: x.tex,
          g1: () => x.g1,
          gP: () => x.gP,
          pipe: x.pipe,
          lod: LOD,
        });
      } catch (e) {
        console.error('lodprops: ' + (e.stack || e));
        cur = null;
      }
    },
    frame(e, t, cam, Fr, list, W, H) {
      active = null;
      done = 0;
      globalThis.__lodprops.live = null;
      if (!cur) return;
      const c = LOD.cfg(S, 'props');
      if (!c.on) return;
      const chunks = [];
      for (const q of list) if (q.kind === k0 || q.kind === k0 + 1) chunks.push(api.byI.get(q.i0) || q);
      F = { t, cam, eye: cam.position, F: Fr, W, H, k: LOD.scale(cam.fovY, H), c, chunks };
      try {
        keep = cur.frame(e, F);
        if (keep) {
          active = cur;
          globalThis.__lodprops.live = api;
        }
      } catch (err) {
        console.error('lodprops: ' + (err.stack || err));
        cur = null;
      }
    },
    kept(p, x, depth, cutPipe, bg) {
      if (!active || x !== api.x) return false;
      let on = false;
      for (const c of keep)
        if (c.kind === k0) {
          if (!on) {
            p.setPipeline(depth ? G.pZ : x.pipe.pS);
            if (!depth) p.setBindGroup(1, bg);
            on = true;
          }
          p.drawIndexed(c.ni, 1, c.i0);
        }
      if (cutPipe) {
        on = false;
        for (const c of keep)
          if (c.kind === k0 + 1) {
            if (!on) {
              p.setPipeline(x.pipe.pC);
              p.setBindGroup(1, bg);
              on = true;
            }
            p.drawIndexed(c.ni, 1, c.i0);
          }
      }
      if (typeof GPURenderPassEncoder === 'undefined' || p instanceof GPURenderPassEncoder)
        api.inside(p, depth ? 'depth' : 'shade');
      return true;
    },
    inside(p, mode, pz) {
      if (!active) return;
      if (mode === 'shade') {
        if (!(done & 1)) return;
        done |= 2;
        active.draw(p, 'shade', F);
      } else {
        done |= 1;
        active.draw(p, 'depth', F, pz);
      }
    },
  };
  return api;
}
