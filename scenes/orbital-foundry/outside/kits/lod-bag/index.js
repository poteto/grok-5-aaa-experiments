import * as __L1 from '../../../lib/l1snap.js';

import { gather } from './gather.js';
import { asWas as x13clipAsWas } from '../../gear/x13clip-f2-suit-lock.js';
import { buildBag, curve as __curve } from './build.js';
import { readCage } from './cage.js';
import * as shade from './shade.js';
const G = globalThis;
const off = (v) => v === false || v === 0 || v === 'off' || v === 'false';
export const stats = (G.__lodBag ||= {});
function settings(C) {
  const c = G.__cfg || {};
  if (off(c.lod) || off(c.dense) || off(c.denseBag) || G.__dense?.on === false || c.lod?.teams?.owner === false)
    return null;
  let d = c.denseBag ?? c.outside?.parts?.['lod-bag'] ?? (c.dense && typeof c.dense === 'object' ? c.dense.bag : null);
  if (off(d)) return null;
  d = d && typeof d === 'object' ? { ...d } : {};
  if (d.on === false) return null;
  d.strength =
    +(c.formStrength ?? C?.cfg?.formStrength ?? C?.formStrength ?? C?.dense?.strength ?? G.__dense?.strength ?? 1) || 1;
  return d;
}
const lib = (f) => import(new URL('../../../lib/' + f, import.meta.url).href);
export async function attachDense(C, D) {
  if (D && D.on === false) return;
  const o = settings(C);
  if (!o || !C?.items) return;
  const it = C.byId?.get?.('soft.stow') || C.items.find((i) => i.id === 'soft.stow');
  if (!it?.o?.deform) return;
  const model = [].concat(it.model)[0];
  if (!model?.mesh || model.dense || model.parts?.some((p) => p.dense)) return;
  try {
    let L, soft;
    try {
      const [sh, sub, cl, so] = await Promise.all(
        ['lod_shared.js', 'lod_soft_sub.js', 'lod_cluster.js', 'soft.js'].map(lib),
      );
      if (sh.isOn && !sh.isOn('owner')) return;
      L = { locator: sh.locator, refine: sub.refine, buildChain: cl.buildChain };
      soft = so;
    } catch {
      stats.skipped = 'no level-of-detail system in this build';
      return;
    }
    let cage = readCage(model);
    if (!cage) {
      stats.skipped = 'bag layout not recognised';
      return;
    }
    let LP = null;
    try {
      LP = await import(new URL('../../soft/lockplan.js', import.meta.url).href);
    } catch {}
    if (model.mesh.ao)
      for (const f of cage.faces)
        for (const v of f.V)
          if (model.mesh.ao[v] < 0.9) {
            stats.skipped = 'cage occlusion in the way';
            return;
          }
    const lid = cage.byKey[4],
      gr = (LP?.GRIPS || []).slice(0, 2).map((g) => g?.point && [g.point[lid.u] * lid.us, g.point[lid.v] * lid.vs]);
    const st = Math.max(0, o.strength - 1);
    const lit =
      o.shade !== false &&
      cage.faces.every((f) => shade.can(model.parts[f.pi])) &&
      shade.install({
        grips: gr.length === 2 && gr.every(Boolean) ? gr : null,
        shadow: 0.3,
        ...(o.shade || {}),
        clay: !!o.clay,
      });
    if (lit) for (const f of cage.faces) shade.mark(model.parts[f.pi]);
    let made;
    cage = null;
    const build = (info) => {
      if (made !== undefined) return made;
      made = null;
      try {
        const t0 = performance.now();
        const px = info?.closePixel ?? (info?.pixel ? info.pixel / 2 : 0.0006);
        let B0;
        const BK = __L1.once('lodbag', px + ':' + model.mesh.positions.length, () => {
          const S = x13clipAsWas(C.items, () => gather(C, it, soft, LP, o));
          B0 = S && buildBag(model, S, L, { plain: !lit, edge: Math.min(0.004, Math.max(0.0026, px * 4)), ...o });
          if (!B0) return null;
          try {
            const cv = new Map(),
              one = (d) => {
                const v = d.drive?.value;
                if (!v?.B) throw new Error('drive');
                if (!cv.has(v)) cv.set(v, [v.B, v.hz]);
                return { ...d, drive: { ...d.drive, value: cv.get(v) } };
              };
            const seen = new Map();
            return {
              x13: 1,
              stats: B0.stats,
              levels: B0.levels.map((l) => {
                if (!l.driven) return l;
                if (!seen.has(l.driven)) seen.set(l.driven, l.driven.map(one));
                return { ...l, driven: seen.get(l.driven) };
              }),
            };
          } catch {
            return { unstorable() {} };
          }
        });
        let B = B0;
        if (B === undefined) {
          B = BK;
          if (B?.x13) {
            const cv = new Map(),
              seen = new Set();
            for (const l of B.levels) {
              if (!l.driven || seen.has(l.driven)) continue;
              seen.add(l.driven);
              for (const d of l.driven) {
                const v = d.drive.value;
                if (!cv.has(v)) cv.set(v, __curve(v[0], v[1]));
                d.drive.value = cv.get(v);
              }
            }
          } else if (B) {
            const dr = B.levels[0].driven[0].drive;
            dr.value = __curve(dr.value[0], dr.value[1]);
          }
        }
        const tg = performance.now() - t0;
        if (!B) {
          stats.skipped = 'nothing built';
          return null;
        }
        Object.assign(stats, B.stats, { gatherMs: Math.round(tg), pixel: info?.pixel });
        const map = info?.base?.map;
        if (map) {
          const inv = new Int32Array(model.mesh.positions.length / 3).fill(-1);
          map.forEach((v, i) => (inv[v] = i));
          const tri = Uint32Array.from(B.levels[0].bind.tri, (v) => inv[v]),
            bind = { tri, bary: B.levels[0].bind.bary };
          for (const l of B.levels) l.bind = bind;
        }
        made = { levels: B.levels };
        setTimeout(() => {
          made = undefined;
        }, 20000);
      } catch (e) {
        stats.error = String(e?.stack || e);
        console.warn('[outside] lod-bag: ' + (e?.message || e));
      }
      return made;
    };
    model.dense = {
      name: 'bag-cloth',
      team: 'owner',
      build,
      reach: 0.02,
      farError: o.far ?? 0.01,
      join: true,
      group: 'bag-cloth',
      shadow: o.shadow ?? 'same',
      maxTriangles: 400000,
      hold: true,
      bias: o.bias ?? 1,
    };
    stats.attached = true;
    if (o.eager) build(null);
  } catch (e) {
    stats.error = String(e?.stack || e);
    console.warn('[outside] lod-bag: ' + (e?.message || e));
  }
}
