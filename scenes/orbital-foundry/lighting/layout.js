import { Geometry, buildBVH } from './geom.js';
import { makeLevels, placeCells } from './cache.js';
export function intake(desc) {
  const G = new Geometry();
  if (desc.solids)
    G.addSolids(desc.solids, desc.count ?? desc.solids.length / 16, desc.materials, { minSize: desc.minSize || 0 });
  for (const m of desc.meshes || []) G.addMesh(m, { emitScale: desc.meshEmitScale ?? 1 });
  if (desc.merged) G.addMerged(desc.merged);
  if (desc.extraFixtures) G.fixtures.push(...desc.extraFixtures);
  return G;
}
function cellsFor(G, desc, entries, bounds, ref) {
  const focus = (
    desc.focus || [
      {
        center: bounds.min.map((v, k) => (v + bounds.max[k]) / 2),
        radius: Math.hypot(...bounds.min.map((v, k) => bounds.max[k] - v)) / 4,
      },
    ]
  )
    .slice()
    .sort((a, b) => a.radius - b.radius)
    .slice(0, 6);
  const regions = desc.regions || focus.map((f) => ({ center: f.center, half: f.radius, cell: f.radius / 36 }));
  const levels = makeLevels(regions, bounds);
  const big = focus[focus.length - 1];
  const C = placeCells(G, levels, {
    maxEntries: entries,
    probeSpec: desc.probes || [{ center: big.center, half: big.radius * 1.6, n: 16 }],
    ref,
  });
  return { bounds, focus, levels, C };
}
export function arrange(G, desc, entries, mark = () => {}, ref = false) {
  const bvh = buildBVH(G);
  const bf = new Float32Array(bvh.nodes.buffer),
    bounds = desc.bounds || { min: [...bf.slice(0, 3)], max: [...bf.slice(4, 7)] };
  mark('bvh');
  const { focus, levels, C } = cellsFor(G, desc, entries, bounds, ref);
  mark('cells');
  return { bvh, bounds, focus, levels, C };
}
export const arrangeCells = (G, desc, entries) => cellsFor(G, desc, entries, desc.bounds, false);
const spawn = () => new Worker(new URL('./layout_worker.js', import.meta.url), { type: 'module' });

export function arrangeAhead(G, { bounds, focus, regions, probes }, entries, fast = true) {
  if (globalThis.__giSaveOut?.()) {
    queueMicrotask(() => {
      globalThis.__mf?.(G.u);
    });
    return Promise.resolve(null);
  }
  if (typeof Worker === 'undefined') return Promise.resolve(null);
  if (fast && bounds && G.n >= 20000) return arrangeWide(G, { bounds, focus, regions, probes }, entries);
  return new Promise((ok) => {
    let w;
    const end = (v) => {
      w?.terminate();
      ok(v);
    };
    try {
      w = spawn();
      w.onmessage = (e) => end({ ...e.data, G });
      w.onerror = w.onmessageerror = (e) => {
        e.preventDefault?.();
        end(null);
      };
      const u = G.u.slice(0, G.n * 16);
      w.postMessage({ u, n: G.n, desc: { bounds, focus, regions, probes }, entries, ref: !fast }, [u.buffer]);
    } catch {
      end(null);
    }
  });
}
function arrangeWide(G, desc, entries) {
  return new Promise((ok) => {
    const all = [];
    let over = false,
      bvh = null,
      cells = null;
    const end = (v) => {
      if (over) return;
      over = true;
      for (const w of all) w.terminate();
      ok(v);
    };
    const add = () => {
      const w = spawn();
      all.push(w);
      w.onerror = w.onmessageerror = (e) => {
        e.preventDefault?.();
        end(null);
      };
      return w;
    };
    const join = () => {
      if (bvh && cells) end({ bvh, bounds: cells.bounds, focus: cells.focus, levels: cells.levels, C: cells.C, G });
    };
    try {
      const wb = add(),
        wc = add(),
        u = G.u.slice(0, G.n * 16),
        u2 = u.slice();
      wb.onmessage = (e) => {
        bvh = e.data.bvh;
        join();
      };
      wc.onmessage = (e) => {
        cells = e.data;
        join();
      };
      wb.postMessage({ job: 'bvh', u, n: G.n }, [u.buffer]);
      wc.postMessage({ job: 'cells', u: u2, n: G.n, desc, entries }, [u2.buffer]);
    } catch {
      end(null);
    }
  });
}
