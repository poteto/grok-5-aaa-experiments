import { createPipes, createDrawable } from './render.js';
import { grow } from './grow.js';
import { unpackRig, curvesFrom, driver } from './drive.js';
import { chooseSites, palette } from './sites.js';
import { add, clamp } from './geo.js';

export function prepare(ctx) {
  return ctx.options.herolife === false ? null : createPipes(ctx.engine);
}

async function growAll(jobs, useWorkers) {
  const out = [];
  if (!jobs.length) return out;
  const n =
    useWorkers && typeof Worker !== 'undefined'
      ? Math.min(jobs.length, clamp(Math.floor((navigator.hardwareConcurrency || 4) / 2), 1, 4))
      : 0;
  if (!n) return jobs.map(grow);
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      try {
        let broken = false;
        while (next < jobs.length) {
          const id = next++;
          out[id] =
            (!broken &&
              (await new Promise((res, rej) => {
                w.onmessage = (m) => (m.data.error ? rej(new Error(m.data.error)) : res(m.data.g));
                w.onerror = (e) => {
                  e.preventDefault?.();
                  broken = true;
                  res(null);
                };
                w.postMessage({ id, job: jobs[id] });
              }))) ||
            grow(jobs[id]);
        }
      } finally {
        w.terminate();
      }
    }),
  );
  return out;
}

const BEND = 0.22,
  REF = 0.6;

export const CRISP = {
  mesh: 2.1,
  rib: 1.6,
  g0: 0.16,
  join: 0.85,
  look: {
    gain: 0.92,
    warmth: 0.1,
    trans: 0.45,
    fade: 0.42,
    filter: 0.8,
    dense: 0.15,
    girth: 1.3,
    relief: 1,
    tone: 0.7,
    sheet: 0.3,
    shade: 1,
    far: 0.8,
    clear: 0,
    crisp: 1,
  },
};

export default async function create(ctx, kit, P) {
  const { engine, shared, layout } = ctx;
  if (ctx.options.herolife === false) return null;
  const opt = ctx.options.herolife || {},
    t0 = performance.now(),
    T = layout?.DURATION || 36;
  let plan = opt.sites
    ? opt.sites.map((q) => ({ kind: 'fan', site: q, color: q.color, o: q.o || {} }))
    : opt.plan
      ? opt.plan(chooseSites(ctx, kit, { ...opt, extra: 0 }))
      : chooseSites(ctx, kit, opt);
  const t1 = performance.now();
  if (shared?.coverStations)
    plan = plan.filter((q) => {
      if (!q.site?.origin || !shared.coverStations.inside(q.site.origin, 0.3)) return true;
      if (q.hide) q.hide.disabled = true;
      return false;
    });
  const C = opt.crisp === false ? {} : { ...CRISP, ...(opt.crisp || {}) };
  const grown = await growAll(
    plan.map((q) => ({
      kind: 'fan',
      site: q.site,
      o: {
        ...q.o,
        ...(q.color === null ? {} : { pal: palette(q.color, opt.chroma ?? 1.1, opt.value ?? 1) }),
        ...(C.mesh
          ? { mesh: C.mesh * (q.o.fm?.gap ? Math.sqrt(1 / q.o.fm.gap) : 1), rib: C.rib, g0: C.g0, join: C.join }
          : {}),
        ...(typeof opt.fan === 'object' ? opt.fan : {}),
      },
    })),
    opt.workers !== false,
  );
  if (!grown.length) return null;
  const items = grown.map((G, i) => {
    const q = plan[i],
      org = { ...G, rig: unpackRig(G.rig) };
    org.axis = q.site.Z;
    const d = createDrawable(engine, P, org, { ...opt, look: { ...(C.look || {}), ...(opt.look || {}) } });
    Object.assign(d, {
      hide: q.hide,
      src: null,
      last: NaN,
      site: q.site,
      kind: 'fan',
      color: q.color,
      form: q.o.form,
      group: q.group,
    });
    org.strands = null;
    return d;
  });
  const sum = (f) => items.reduce((s, d) => s + f(d), 0);
  const stats = {
    ms: Math.round(performance.now() - t0),
    placeMs: Math.round(t1 - t0),
    MB: +(sum((d) => d.bytes) / 1e6).toFixed(1),
    items: items.map((d) => ({
      kind: d.kind,
      form: d.form,
      color: d.color,
      added: !d.hide,
      at: d.site.origin.map((v) => +v.toFixed(1)),
      H: +d.site.H.toFixed(2),
      tris: Math.round(d.tris),
    })),
  };
  const look0 = items.map((d) => ({ ...d.look }));
  const knob = (name, about, key, min, max) => ({
    name,
    about,
    min,
    max,
    default: 1,
    set: (v) =>
      items.forEach((d, i) => {
        d.look[key] = look0[i][key] * v;
        d.retune();
      }),
  });
  const ph = shared.physics?.soft?.detail || {},
    order = [];
  const api = {
    name: 'herolife',
    items,
    stats,
    enabled: true,
    quality: opt.quality ?? 1,
    taken: items.map((d) => ({
      kind: d.kind,
      pos: d.site.origin,
      center: add(d.site.origin, d.org.center),
      r: d.site.H * 0.6,
      height: d.site.H,
      replaces: d.hide ? d.hide.index : -1,
    })),
    async attach(rt) {
      const C = await curvesFrom(shared, rt, T);
      stats.motion = C.source;
      stats.peaks = [+C.fan.peak.toFixed(2)];
      const k =
        (C.source === 'physics' ? Math.sqrt(clamp(C.fan.peak / REF, 0.4, 3)) : 1) *
        (ph.gain?.fan ?? 1) *
        (opt.bend ?? 1);
      items.forEach((d, i) => {
        const own = 1 + 0.15 * clamp(1 - d.site.H, -1, 1) + 0.08 * Math.sin(i * 7.1);
        d.src =
          ph.driver?.({ kind: d.kind, origin: d.site.origin, rig: d.org.rig }) ||
          driver(
            d.org.rig,
            [C.fan],
            [BEND * k * own],
            C.travel(d.site.origin[0], d.site.origin[2]) + 0.1 * Math.sin(i * 12.99),
          );
      });
    },
    setEnabled(on) {
      api.enabled = on;
      for (const d of items) {
        d.on = on;
        if (d.hide && !on) d.hide.hidden = false;
      }
    },
    look: [
      knob('softGain', 'brightness of detailed sea fans', 'gain', 0.5, 1.6),
      knob('softTrans', 'light through detailed sea fans', 'trans', 0, 2.5),
    ],
    preUpdate(state) {
      for (const d of items) {
        d.cull(state.camera, engine.width / engine.height, api.quality);
        if (d.hide) d.hide.hidden = !d.away;
      }
    },
    update(enc, state) {
      for (const d of items) {
        if ((!d.vis && !d.near) || !d.src) continue;
        if (state.time !== d.last) {
          d.last = state.time;
          d.org.rig.update(d.src.sample(state.time));
          d.upload();
        }
      }
    },
    afterShadow(enc) {
      if (!items.some((d) => d.vis)) return;
      const p = enc.beginComputePass();
      p.setPipeline(P.probe);
      p.setBindGroup(0, engine.frameBG);
      p.setBindGroup(1, engine.lightBG);
      for (const d of items) if (d.vis) d.prepare(p);
      p.end();
    },
    drawShadow(p, c) {
      for (const d of items) d.drawShadow(p, c);
    },
    drawTransparent(p) {
      order.length = 0;
      for (const d of items) if (d.vis) order.push(d);
      order.sort((a, b) => b.dist - a.dist);
      for (const d of order) d.draw(p);
    },
    dispose() {
      for (const d of items) d.dispose();
    },
  };
  shared.heroLife = api;
  return api;
}
