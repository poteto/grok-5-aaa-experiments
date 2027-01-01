import { tagsOf, fitModel, NS, NA } from './fit.js';
import { tilesWgsl } from './shader.js';
export const CAP = 4096,
  SHOTS = 32,
  GATE = 0x54,
  HEAD = 1 + SHOTS * 2;
const SIG = /\(\s*\w+\s*:\s*MkIn\s*,\s*\w+\s*:\s*vec3(?:f|<f32>)\s*,\s*\w+\s*:\s*MkExtra\s*\)\s*->\s*MkOut\s*\{/;
const dropped = (w) => !!w && ((w.on && !w.on('tiles')) || [].concat(w.off || []).includes('tiles'));
const kitOf = (q) => {
  const a = q.fxKit,
    b = q.whole?.fxKit;
  if (b === false || (a === false && (b === undefined || b === null))) return false;
  return (b && b.tiles !== undefined ? b.tiles : a ? a.tiles : undefined) ?? q.shot?.look?.fx_tiles;
};
export function createHost(cfg, resolve) {
  const per = {},
    packs = {};
  let dflt = { ...cfg.look, auto: cfg.auto },
    any = false,
    known = false;
  const star = (globalThis.__star ??= {});
  const api = (star.tiles = { frames: {}, stats: { models: 0, parts: 0, ms: 0, rows: 0 } });
  const scan = (models) => {
    for (const m of Object.values(models || {}).flat()) {
      if (typeof m === 'function') {
        host.later = true;
        continue;
      }
      if (m?.parts && tagsOf(m, dflt)) return true;
    }
    return false;
  };
  const host = {
    shot(q) {
      const s = (per[q.id] = resolve(cfg, dropped(q.whole) ? false : kitOf(q), q.id));
      packs[q.id] = q;
      if (!s.on) return;
      if (!known || (!Object.keys(dflt).some((k) => k !== 'auto') && Object.keys(s.look).length)) {
        dflt = { ...s.look, auto: s.auto || dflt.auto };
        known = true;
      }
      if (s.auto) dflt.auto = true;
      if (!any && scan(q.models)) any = true;
      if (
        q.stageContent
          ? q.stageContent.raw?.length
          : q.works
            ? q.assemble && !Object.keys(q.models || {}).length
            : q.createMovers || q.build
      )
        host.later = true;
      if (q.works?.parts)
        for (const p of Object.values(q.works.parts))
          if (p && (p.raw || p.createMovers || p.contacts)) host.later = true;
    },
    film(f) {
      if (f && host.f !== f) {
        host.f = f;
        host.push?.();
      }
    },
    wrap(M, ctx) {
      if (!M?.wgsl || !M.layoutEntries || !M.bindEntries || M.__tiles || !ctx?.device) return;
      const ids = Object.keys(per);
      if (ids.length && !ids.some((i) => per[i].on)) return;
      if (!any && !host.later && !cfg.o.always) return;
      const inner = M.prepareModel,
        innerPart = M.preparePart;
      if (innerPart && !inner) return;
      M.__tiles = true;
      const device = ctx.device;
      const buf = new ArrayBuffer(CAP * 16),
        f = new Float32Array(buf),
        u = new Uint32Array(buf);
      const ub = device.createBuffer({
        label: 'tiles table',
        size: CAP * 16,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      let at = HEAD;
      const alloc = (n) => {
        if (at + n > CAP) {
          if (!host.full) console.warn('tiles: table full');
          host.full = true;
          return 0;
        }
        const r = at;
        at += n;
        return r;
      };
      const F4 = (r, a, b, c, d) => {
        const o = r * 4;
        f[o] = a;
        f[o + 1] = b;
        f[o + 2] = c;
        f[o + 3] = d;
      };
      const up = (a, b) => {
        if (b > a) device.queue.writeBuffer(ub, a * 16, buf, a * 16, (b - a) * 16);
      };
      const first = ids.map((i) => per[i]).find((s) => s.on) || resolve(cfg, undefined);
      host.push = () => {
        const shots = (host.f?.shots || []).slice(0, SHOTS);
        f.fill(0, 0, HEAD * 4);
        F4(0, shots.length, first.k, first.low ? 1 : 0, 0);
        shots.forEach((s, i) => {
          const w = cfg.wholeOf?.(s.id);
          let k = packs[s.id]
            ? resolve(cfg, kitOf(packs[s.id]), s.id)
            : resolve(cfg, kitOf({ whole: w, fxKit: s.fxKit, shot: s }), s.id);
          if (dropped(w)) k = { on: false, k: 0 };
          let sun = [0.3, 0.8, 0.5];
          try {
            sun = host.f.sunAt((s.start + s.end) / 2).dir || sun;
          } catch {}
          F4(1 + i * 2, i === shots.length - 1 ? 1e9 : s.end, k.on ? k.k : 0, k.low ? 1 : 0, 0);
          F4(2 + i * 2, sun[0], sun[1], sun[2], 0);
        });
        if (!shots.length) F4(2, 0.3, 0.8, 0.5, 0);
        up(0, HEAD);
      };
      host.push();
      const done = new Map(),
        same = new Map();
      const writeHull = (H, B) => {
        if (done.has(B)) return done.get(B);
        const key = [
          ...H.origin,
          ...H.ax,
          ...H.belly,
          H.L,
          H.rmax,
          H.arc[NS >> 1],
          ...B.list.flatMap((b) => [b.n, b.rows, b.m1]),
          B.cov[0],
          B.cov[NS >> 1],
          B.cov[NS - 1],
          B.swap ? 1 : 0,
        ]
          .map((v) => (+v).toFixed(3))
          .join();
        if (same.has(key)) {
          done.set(B, same.get(key));
          return same.get(key);
        }
        const cov = B.cov.some((c) => c < 3.2),
          nb = B.list.length;
        const r = alloc(4 + NS + nb + (cov ? NS / 4 : 0) + (H.remap ? 2 * (NA / 4) : 0));
        if (!r) return 0;
        const bAt = r + 4 + NS,
          cAt = cov ? bAt + nb : 0,
          mAt = H.remap ? bAt + nb + (cov ? NS / 4 : 0) : 0;
        F4(r, ...H.origin, H.L);
        F4(r + 1, ...H.ax, H.rmax);
        F4(r + 2, ...H.belly, nb);
        u.set([bAt, cAt, mAt, B.swap ? 1 : 0], (r + 3) * 4);
        for (let i = 0; i < NS; i++) F4(r + 4 + i, H.R[i], H.arc[i], H.off[i], B.idx[i]);
        B.list.forEach((b, i) => F4(bAt + i, b.m0, b.m1, b.n, b.rows));
        if (cov) f.set(B.cov, cAt * 4);
        if (H.remap) {
          for (let i = 0; i < NA; i++) {
            f[mAt * 4 + i] = H.remap[i];
            f[mAt * 4 + NA + i] = H.shape[i];
          }
        }
        done.set(B, r);
        same.set(key, r);
        return r;
      };
      const cache = new WeakMap();
      const plan = (model) => {
        if (!model || typeof model !== 'object') return null;
        if (cache.has(model)) return cache.get(model);
        let out = null;
        try {
          const tags = model.mesh?.positions && model.mesh.indices && model.parts?.length ? tagsOf(model, dflt) : null;
          if (tags) {
            const t0 = performance.now(),
              from = at,
              R = fitModel(model, tags);
            for (const H of R.hulls)
              api.frames[model.name || 'model' + api.stats.models] = {
                axis: H.ax,
                origin: H.origin,
                radius: H.radius,
                length: H.length,
                belly: H.belly,
                round: !H.remap,
              };
            out = R.parts.map((p) => {
              if (!p) return 0;
              const h = p.hull ? writeHull(p.hull, p.bands) : 0;
              const r = alloc(5 + p.planes.length * 4);
              if (!r) return 0;
              const t = p.tag,
                cov = !!h && p.bands.cov.some((c) => c < 3.2);
              u.set(
                [
                  (h ? 1 : 0) |
                    (p.mixed ? 2 : 0) |
                    (cov ? 4 : 0) |
                    (p.uv ? 8 : 0) |
                    (t.edge === 'zigzag' ? 16 : 0) |
                    (p.own ? 32 | (p.own.swap ? 64 : 0) | (p.own.byEdge ? 128 : 0) : 0) |
                    (p.planes.length << 8),
                  p.seed,
                  h,
                  r + 5,
                ],
                r * 4,
              );
              F4(r + 1, ...t.color, t.size);
              F4(r + 2, t.wear, t.glaze, t.rough, t.vary);
              if (p.own) f[(r + 4) * 4 + 2] = p.own.scale;
              const a = (t.rotate * Math.PI) / 180;
              F4(r + 3, t.seat, t.gap, Math.cos(a), Math.sin(a));
              p.planes.forEach((q, i) => {
                const o = r + 5 + i * 4;
                F4(o, ...q.c, q.hu);
                F4(o + 1, ...q.u, q.hv);
                F4(o + 2, ...q.v, q.hn);
                F4(o + 3, ...q.n, q.plain ? 1 : q.wrap ? 2 : 0);
              });
              api.stats.parts++;
              return { r, cov };
            });
            up(from, at);
            api.stats.models++;
            api.stats.ms += performance.now() - t0;
            api.stats.rows = at;
            api.plans = api.plans || {};
            api.plans[model.name || 'model'] = R.parts
              .map(
                (p, i) =>
                  p && {
                    name: model.parts[i].name,
                    hull: !!p.hull,
                    own: !!p.own,
                    mixed: p.mixed,
                    planes: p.planes.length,
                    bands: p.bands?.list.map((b) => b.n + 'x' + b.rows).join(' '),
                  },
              )
              .filter(Boolean);
          }
        } catch (e) {
          console.error('tiles: ' + (e?.stack || e));
          out = null;
        }
        cache.set(model, out);
        return out;
      };
      M.prepareModel = (model) => {
        const P = plan(model);
        if (!P) return inner ? inner.call(M, model) : null;
        let base = null;
        if (inner) {
          const held = [];
          if (M.reflectWrapped || globalThis.__reflect)
            model.parts.forEach((p, i) => {
              if (P[i] && !P[i].cov) {
                held.push([p, p.fxSurface]);
                p.fxSurface = { family: 'tiles', reflect: 0 };
              }
            });
          try {
            base = inner.call(M, model);
          } finally {
            for (const [p, t] of held) {
              if (t === undefined) delete p.fxSurface;
              else p.fxSurface = t;
            }
          }
        }
        return model.parts.map((p, i) => {
          const b = base?.[i] || null,
            q = P[i];
          if (!q) return b;
          const us = b?.user ?? p.user,
            U = typeof us === 'number' ? [us, 0] : us || [0, 0];
          u[(q.r + 4) * 4] = U[0] >>> 0;
          u[(q.r + 4) * 4 + 1] = U[1] >>> 0;
          up(q.r + 4, q.r + 5);
          return { ...(b || {}), user: [((GATE << 24) | q.r) >>> 0, U[1] >>> 0] };
        });
      };
      const E = M.layoutEntries({ base: 0 }) || [],
        NB = Math.max(E.length, ...E.map((e) => e.binding + 1));
      const w0 = M.wgsl,
        l0 = M.layoutEntries,
        b0 = M.bindEntries,
        d0 = M.dispose;
      const live = ids.map((i) => per[i]).filter((s) => s.on);
      const low = live.length ? live.every((s) => s.low) : cfg.low;
      M.wgsl = (o = {}) => {
        const src = w0.call(M, o),
          i = src.search(/fn of_material\s*\(/);
        if (i < 0) return src;
        const m = SIG.exec(src.slice(i, i + 200));
        if (!m) return src;
        const code = tilesWgsl({
          group: o.group ?? 1,
          bind: (o.base ?? 0) + NB,
          CAP,
          SHOTS,
          NS,
          NA,
          GATE,
          low,
          tune: cfg.tune || {},
          emit: /fn ofm_out\s*\(/.test(src),
        });
        return src.slice(0, i) + 'fn tiles_base' + src.slice(i + m.index) + '\n' + code;
      };
      M.layoutEntries = (o = {}) => [
        ...l0.call(M, o),
        {
          binding: (o.base ?? 0) + NB,
          visibility: o.visibility ?? GPUShaderStage.COMPUTE | GPUShaderStage.FRAGMENT,
          buffer: {},
        },
      ];
      M.bindEntries = (o = {}) => [...b0.call(M, o), { binding: (o.base ?? 0) + NB, resource: { buffer: ub } }];
      M.dispose = () => {
        ub.destroy();
        d0?.call(M);
      };
    },
  };
  return host;
}
