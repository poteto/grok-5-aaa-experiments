import { clamp } from './util.js';
import { regroupSprays, regroupMesh } from './crown.js';
import { gather, read, regroup } from './bed.js';

const EYE = [1.425, 1.7, -4.15];

export async function late(parts, ctx, data, H) {
  const bold = clamp(H.k('bold', 1), 0, 1.5);
  if (!(bold > 0.02)) return;
  const of = (g) => {
    const v = H.k(g, 1);
    return clamp(bold * H.k(g + '_bold', 1) * (v > 0 ? v : 1), 0, 1.5);
  };
  const bt = of('stree'),
    bl = of('slow');
  const trees = bt > 0.02 ? await H.group('stree') : [],
    low = bl > 0.02 ? await H.group('slow') : [];
  if (!trees.length && !low.length) return;
  const t0 = performance.now(),
    cam = H.cam('door');
  const hero = H.k('hero', 1) !== 0 && Math.hypot(cam.e[0] - EYE[0], cam.e[1] - EYE[1], cam.e[2] - EYE[2]) < 0.6;
  const keepOut = hero
    ? (q) => {
        const s = cam.at(q[0], q[1], q[2]);
        return !!s && s[0] > 0.49 && s[0] < 0.57 && s[1] > 0.36 && s[1] < 0.6;
      }
    : null;
  const o = { cam, sun: H.sun, bold: bt, hero, K: (n, d) => H.k(n, d), keepOut },
    ol = { ...o, bold: bl };
  const st = {};
  const T = [];
  for (const p of trees) {
    if (!H.free(p)) continue;
    const rec = H.copySprays(p),
      mesh = H.partsOf(p, { leaves: true });
    if (!rec && !mesh.length) continue;
    if (H.remove(p, { keepWood: true })) T.push({ p, rec, mesh });
  }
  const G = [];
  for (const g of gather(low, ol)) {
    const M = read(H, g).filter((m) => H.remove(m.p));
    if (M.length) G.push({ g, M });
  }
  for (const { p, rec, mesh } of T) {
    if (rec) {
      const R = regroupSprays(H, p, rec, o);
      H.addSprays(R ? R.rec : rec);
      if (mesh.length) H.add(...mesh);
      if (R) st.sprays = R.info;
      continue;
    }
    const R = regroupMesh(H, p, mesh, o);
    H.add(...(R ? R.parts : mesh));
    if (R) st.fig = R.info;
  }
  let masses = 0;
  for (const { g, M } of G) {
    const R = regroup(H, g, M, ol);
    if (R?.parts.length) {
      H.add(...R.parts);
      masses++;
    } else for (const m of M) H.add(m.part, ...m.rest);
  }
  if (G.length) st.masses = masses;
  st.own = Math.round(performance.now() - t0);
  H.stat(st);
}
