import { lodOf } from '../../film/lod/core.js';
import { footprint, viewOf } from '../../film/lod/build.js';
import { PATH } from '../../film/rsnow/snowgridpath.js';
import { gridWGSL } from './cdlodwgsl.js';
import { gridView } from './snowgridview.js';
import { KNOBS, buildGrid, atlas, camView, castView, selectFit, fitShot } from './snowgrid.js';

const TRIS = 2048,
  CAP = 480,
  FULL = 1600;

const SAVE = new Set(['hunt', 'exit']);

export function snowGrid(ctx, { lod, hf, near, cache, impact }) {
  const L = lodOf(ctx),
    W = ctx.world,
    r = ctx.renderer,
    O = ctx.options?.snowgrid;
  if (!L.loaded || O === false || !lod.field || !lod.root || !hf.near || !hf.far) return null;
  const K = ((W.tunables ||= {}).snowgrid = { ...KNOBS, ...(O && typeof O === 'object' ? O.knobs : {}) });
  let S,
    A,
    shots = [];
  try {
    try {
      shots = L.shots(5);
    } catch {
      shots = [];
    }
    const views = [...shots.flatMap((s) => s.views), ...PATH.map((p) => viewOf(p.slice(0, 3), p.slice(3, 6), p[6]))];
    S = buildGrid({
      hf,
      near,
      cache,
      impact,
      root: lod.root,
      views,
      shots,
      foot: footprint(views, { margin: 2, off: Infinity }),
      opt: O?.build,
    });
    A = atlas(S, lod.field);
  } catch (e) {
    console.warn('[rsnow] grid off:', e?.stack || e);
    return null;
  }
  console.log('[rsnow] grid', Math.round(S.ms), 'ms', JSON.stringify(S.T), 'tiles', S.G.tiles);
  const mb = +(A.data.byteLength / 1048576).toFixed(2);
  L.part('grid', { budget: K.budget });
  L.report('grid', { source: S.source, buildMs: Math.round(S.ms), mb, clusters: 0, draws: 0 });
  const scratch = new Float32Array(16);
  let solved = '',
    fit = {};
  const strength = () => Math.max(0.1, (+K.k || 1) * (L.params.k > 0 ? +L.params.k : 1));
  const tauOf = () => (L.params.err > 0 ? (L.params.err * K.px) / Math.pow(strength(), 0.8) : 0);
  const budget = () => K.budget * strength();
  const fitOf = (id, tau, H) => {
    if (!(L.params.fit > 0) || id == null || !(tau > 0)) return 1;
    const key = [tau, K.px, K.edge, K.span, K.far, budget(), H].join();
    if (key !== solved) {
      solved = key;
      fit = {};
      for (const s of shots)
        if (SAVE.has(s.id)) fit[s.id] = fitShot(lod, S, K, s, tau, H, budget(), scratch, (r.outW || r.width) / H);
      L.stats.thr.grid = Object.fromEntries(Object.entries(fit).map(([a, b]) => [a, +(b * L.params.err).toFixed(2)]));
    }
    return fit[id] || 1;
  };
  const lensOf = (v) => {
    const l = v.lens;
    if (!l || !(L.params.blur > 0)) return null;
    const f = l.focus,
      a = (L.soft(v, f * 2) - 1) * 2,
      b = L.soft(v, f * 0.5) - 1;
    const k = Math.min(a, b);
    if (!(k > 0.01)) return null;
    return [f, k, Math.max(0, L.soft(v, 1e4) - 1, L.soft(v, f * 0.25) - 1)];
  };
  if (shots.length) fitOf(shots[0].id, tauOf(), L.height());
  let view = null,
    split = null,
    mode = 0;
  const base = {};
  const api = {
    S,
    K,
    field: A,
    code: (c) => gridWGSL(c, A),
    bind(device, mod, desc, sp) {
      view = gridView(device, mod, desc, L.wgsl, -2);
      split = sp;
    },
    update(f, sel, put, old) {
      mode = L.mode();
      const t0 = performance.now(),
        cam = f.cam.position,
        id = f.cam.shotId ?? 'free';
      if (!L.on('grid') || !SAVE.has(f.cam.shotId)) {
        old();
        return;
      }
      const H = L.height(),
        tau = tauOf(),
        k = fitOf(f.cam.shotId, tau, H);
      const v = L.view(f, 'grid'),
        ppu = v.ppu;
      lod.setFrustum(f.viewProjNJ || f.viewProj);
      const V = camView(S, K, f.time, tau * k, ppu, lensOf(v));
      const n = selectFit(lod, S, cam, V, sel, tau > 0 ? CAP : FULL);
      split?.order(sel, n);
      put(0, n);
      let sh = 0;
      for (let c = 0; c < 4; c++) {
        lod.setFrustum(r.cascades.mats[c]);
        const m = selectFit(lod, S, cam, castView(S, K, r.cascades.texels[c], L.params.shadow, ppu), sel, CAP);
        put(c + 1, m);
        sh += m;
      }
      const ms = performance.now() - t0;
      if (base[id] === undefined) base[id] = old(true) * TRIS;
      L.report('grid', {
        drawn: n * TRIS,
        base: base[id],
        shadow: sh * TRIS,
        clusters: n,
        draws: split?.on ? 3 : 1,
        ms: +ms.toFixed(2),
        thr: +(L.params.err * k).toFixed(2),
      });
    },
    seen(n, sh) {
      L.report('grid', {
        drawn: n * TRIS,
        base: n * TRIS,
        shadow: sh * TRIS,
        clusters: n,
        draws: split?.on ? 3 : 1,
        ms: 0,
        thr: 0,
      });
    },
    draw(pass, n) {
      if (!mode || !view) return false;
      const p = view(mode);
      if (!p) return false;
      pass.setPipeline(p);
      pass.drawIndexed(TRIS * 3, n);
      return true;
    },
  };
  W.snowgrid = api;
  return api;
}
