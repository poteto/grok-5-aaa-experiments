import * as M from '../math.js';
import { fromRows, invert, frustumPlanes } from '../util.js';
import { normalizeCamera, makeView } from '../shell/math.js';

export function createCapture(E) {
  const { device, g } = E;
  let count = 0;
  const slotOf = (d) => d.slot || E.parts.find((p) => p.name === d.owner)?.slot || d.owner;
  function frameFor(v, t = 0) {
    const cam = makeView(
      normalizeCamera({ position: v.camPos, target: M.add(v.camPos, M.mul(v.fwd, 50)), up: v.up, fovY: 60 }, 'deg'),
      v.width,
      v.height,
      { near: 0.1 },
    );
    const F = {
      t,
      time: t,
      prevT: t,
      prevTime: t,
      dt: 0,
      index: 0,
      accum: 0,
      reset: true,
      continuous: false,
      still: true,
      bake: true,
      width: v.width,
      height: v.height,
      cam,
      camera: cam,
      camPos: cam.position,
      camFwd: cam.fwd,
      fovY: cam.fovY,
      near: 0.1,
      view: cam.view,
      proj: cam.proj,
      viewProj: v.viewProj,
      viewProjStable: v.viewProj,
      invViewProj: v.inv,
      prevViewProj: v.viewProj,
      main: v,
      pixelAngle: v.pixelAngle || v.texel / 50 || 0.001,
      lodScale: v.lodScale,
      exposure: E.host.params.values['post.exposure'],
      focus: 50,
      params: E.host.params.values,
      override: true,
      shared: (k = 'lit') => E.bindGroup(v.key, k),
    };
    v.frame = F;
    return F;
  }
  async function capture(o) {
    const mode = o.mode || 'albedo',
      fwd = M.norm(o.fwd || [0, -1, 0]);
    const hint = o.up || (Math.abs(fwd[1]) > 0.99 ? [0, 0, -1] : [0, 1, 0]);
    const right = M.norm(M.cross(fwd, hint)),
      up = M.cross(right, fwd);
    const W = o.size || 1024,
      H = o.height || W,
      hx = o.half,
      hy = o.halfH || (hx * H) / W,
      range = o.depth || 200;
    const c = o.center,
      eye = M.sub(c, M.mul(fwd, range / 2));
    const row = (a, k, off = 0) => [...M.mul(a, k), -M.dot(a, c) * k + off];
    const vp = fromRows(row(right, 1 / hx), row(up, 1 / hy), row(fwd, -1 / range, 0.5), [0, 0, 0, 1]);
    const texel = (2 * hx) / W;
    const v = {
      key: o.key || 'bake' + (count++ % 4),
      kind: mode === 'depth' ? 'shadow' : mode === 'lit' ? 'reflection' : 'bake',
      index: o.index ?? 3,
      fixed: true,
      bake: true,
      viewProj: vp,
      inv: invert(vp),
      planes: frustumPlanes(vp, true),
      camPos: eye,
      fwd,
      right,
      up,
      texel: o.detail || texel,
      radius: hx,
      center: c,
      width: W,
      height: H,
      ortho: true,
      lodEye: c,
      lodScale: 1,
      bakeLod: o.lod,
      pixelAngle: 0,
      tanY: 0,
    };
    const F = frameFor(v, o.t || 0);
    const prevF = E.F;
    E.F = F;
    const pick = (d) => {
      if (d.enabled === false || d.pass !== 'opaque' || d.bake === false || E.disabled.has(d.owner)) return false;
      const s = slotOf(d);
      if (o.slots && !o.slots.includes(s)) return false;
      if (o.exclude?.includes(s)) return false;
      if (o.filter && !o.filter(d, s)) return false;
      return mode === 'depth' ? !!d.shadowPipeline : !!d.pipeline;
    };
    const items = E.draws.filter(pick);
    const depth = g.tex(W, H, 'depth32float'),
      color = mode === 'depth' ? null : g.tex(W, H, 'rgba16float', { nostore: 1 }),
      aux = mode === 'depth' ? null : g.tex(W, H, 'rgba16float', { nostore: 1 });
    const owners = new Set(items.map((d) => d.owner));
    const enc = device.createCommandEncoder();
    try {
      if (o.update !== false)
        for (const p of E.parts)
          if (owners.has(p.name) && p.api.update) {
            try {
              p.api.update(F, enc);
            } catch (e) {
              E.host.warn(`[${p.name}] update for bake: ${e.message}`);
            }
          }
      E.writeView(v, F);
      const sets = new Set(items.map((d) => d.cullSet));
      E.cullFor(enc, [v], (s) => sets.has(s) || (s.external && owners.has(s.owner)));
      E.beforeView(enc, v, items);
      const rp = mode === 'depth' ? E.depthPass(enc, depth.view, true) : E.colorPass(enc, color, aux, depth, true);
      E.drawList(rp, v, items, mode === 'depth' ? 'depth' : 'lit');
      rp.end();
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
    } finally {
      E.F = prevF;
    }
    return {
      color,
      aux,
      depth,
      view: v,
      range,
      center: c,
      texel,
      items: items.map((d) => d.name),
      dispose() {
        depth.destroy();
        color?.destroy();
        aux?.destroy();
      },
    };
  }
  return capture;
}
