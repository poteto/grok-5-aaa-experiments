import { recorder, tapSource, fnNames } from './record.js';
import { buildFamily } from './build.js';
import * as mesh from './mesh.js';
import * as forms from './forms.js';
import { pages } from './pack.js';

export function patch(rel, src, fams) {
  if (rel === '/vact/instinct/lumen-kit.js')
    src = src.replace(
      'export function bothSides(from, to) {',
      'export function bothSides(from, to) { if (globalThis.__fgTap) globalThis.__fgTap.twice(from, to);',
    );
  if (rel === '/vact/instinct/lumen.js')
    src = src.replace(
      "if (k.startsWith('instinctF|')) {\n        b.n = 0;\n        b.m = 0;\n      }",
      "if (k.startsWith('instinctF|')) { b.n = 0; b.m = 0; if (globalThis.__fgTap) globalThis.__fgTap.clear(b); }",
    );
  for (const f of fams) {
    const t = f.taps && f.taps[rel];
    if (t) src = tapSource(src, t.prefix || '', t.names || fnNames(src).filter((n) => !(t.skip || []).includes(n)));
    for (const [a, b] of (f.edits && f.edits[rel]) || []) src = src.replace(a, () => b);
  }
  return src;
}

function sight(cams) {
  const V = cams
    .filter((c) => c.subject !== 'macro')
    .map((c) => {
      const f = mesh.norm(mesh.sub(c.at, c.p)),
        r = mesh.norm(mesh.cross(f, [0, 1, 0]));
      return { id: c.id, p: c.p, f, r, u: mesh.cross(r, f), t: c.tan };
    });
  return (C, R = 0, only) => {
    let best = Infinity;
    for (const v of V) {
      if (only && !only.includes(v.id)) continue;
      const d = mesh.sub(C, v.p),
        z = mesh.dot(d, v.f);
      if (z < -R) continue;
      const zz = Math.max(z, 1),
        h = zz * v.t;
      if (Math.abs(mesh.dot(d, v.r)) > h * (16 / 9) + R || Math.abs(mesh.dot(d, v.u)) > h + R) continue;
      best = Math.min(best, (Math.max(zz - R * 0.5, 20) * v.t) / 540);
    }
    return best;
  };
}

export async function generate(imp, fams, opts = {}) {
  const t0 = performance.now();
  await imp('materials/engine/bridge.js');
  const geo = await imp('forge/set/geo.js');
  const set = await imp('forge/set/index.js');
  const { views } = await imp('forge/set/layout.js');
  const { PLAN } = await imp('forge/plan.js');
  const cams = views().cams;
  const ctx = { geo, imp, mesh, forms, cams, PLAN, sun: PLAN.sun.dir, footprint: sight(cams), opts, mods: {} };
  for (const f of fams) for (const m of f.needs || []) ctx.mods[m] = await imp(m);
  const rec = recorder(geo, { want: (K) => !/^(out|litter)$/.test(K.group) });
  let K, F;
  try {
    ({ K, F } = set.generate());
  } finally {
    rec.stop();
  }
  const genMs = performance.now() - t0;
  ctx.orig = rec.orig;
  ctx.tap = globalThis.__actTap;
  ctx.K = K;
  ctx.F = F;
  ctx.rec = rec;
  const nodes = [],
    reports = [];
  if (!opts.test)
    ctx.pack = (n) => {
      if (n.mesh) {
        n.pages = pages(n);
        n.mesh = null;
        n.dense = null;
      }
    };
  const prune = (i) => {
    if (ctx.pack && fams.every((f) => f.groups))
      rec.prune([...K.bufs].filter(([k]) => fams.slice(i).some((f) => f.groups.test(k))).map(([, b]) => b));
  };
  for (let i = 0; i < fams.length; i++) {
    const f = fams[i],
      t1 = performance.now();
    prune(i);
    try {
      const r = f.build ? await f.build(ctx) : buildFamily(f, rec, K, F, ctx);
      if (ctx.pack) for (const n of r.nodes) ctx.pack(n);
      nodes.push(...r.nodes);
      reports.push({ ...r.report, ms: Math.round(performance.now() - t1) });
    } catch (e) {
      reports.push({ name: f.name, failed: String((e && e.stack) || e) });
    }
  }
  prune(fams.length);
  return { nodes, reports, genMs: Math.round(genMs), calls: rec.calls.length };
}
