import { load } from '../core.js';
import { solution } from '../bake/shared.js';
import { LOOK } from './emit.js';
import { readWGSL } from './field.js';
import { resources, makeSolver } from './solve.js';
import * as SP from './splice.js';

const ENT = [{ buffer: { type: 'uniform' } }, { texture: { viewDimension: '3d' } }, { sampler: {} }];
const clampW = (x) => Math.min(4, Math.max(0, x));

export async function world(G, cfg) {
  const t0 = performance.now();
  const [D, sol] = await Promise.all([load(new URL('./fire.bin', import.meta.url)), solution()]);
  const H = D.H,
    L = { ...LOOK, ...(cfg.look || {}) },
    out = (sol && sol.H.out) || H.out || 1.15;
  for (const k of ['direct', 'bounce', 'steam', 'spec']) L[k] = clampW(L[k]);
  let calm = null;
  try {
    calm = await import('../../wokfire/calm.js');
  } catch (e) {}
  let R = null,
    S = null,
    d = null,
    steamOn = false,
    mode = null,
    q = 0;
  const res = () => [R.ub, R.view, R.smp];
  const claim = (target, part = 'fire', i0 = 0) => ENT.map((e, i) => G.claim(target, part, i0 + i, e, () => res()[i]));
  const bS = claim('stall'),
    bK = claim('kitchen');
  bS.push(
    G.claim(
      'stall',
      'fire',
      3,
      { texture: { viewDimension: '2d-array', sampleType: 'unfilterable-float' } },
      () => R.dview,
    ),
  );
  const isCalm = (t, cam) => !!((cam && cam.calm) || (calm && calm.isCalm(t)));
  const level = (t, cam) => (S && !isCalm(t, cam) ? S.E.level(t) : 0);
  const setMode = (m) => {
    if (R.U[12] !== m) {
      R.U[12] = m;
      d.queue.writeBuffer(R.ub, 48, R.U, 12, 4);
    }
  };
  const sharp = cfg.sharp ?? 1;
  const info = { rev: H.rev, loadMs: 0, gpuMB: 0, emitters: 0, solved: 0 };
  const api = (G.fire = {
    wgsl: (b) => SP.decl(b) + readWGSL(H, L),
    claim(target, part, i0 = 0) {
      return api.wgsl(claim(target, part, i0));
    },
    bindings: (group, i0 = 0) => ({
      wgsl: api.wgsl(ENT.map((_, i) => `@group(${group}) @binding(${i0 + i})`)),
      layout: ENT.map((e, i) => ({ binding: i0 + i, visibility: 6, ...e })),
      entries: () => res().map((r, i) => ({ binding: i0 + i, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    }),
    level,
    out,
    look: L,
    shared: () => (R ? { H, D, R } : null),
    live: cfg.sharpLive ? +cfg.sharpLive : 0,
    centre: () => (S ? S.cen.slice(0, 3) : null),
    emitters: () => (S ? S.clusters : null),
    lights: (t) =>
      S && S.solve(isCalm(t) ? -1 : t)
        ? [0, 1, 2, 3].map((q) => {
            const o = q * 8,
              U = S.four;
            return { pos: [U[o], U[o + 1], U[o + 2]], r: U[o + 3], I: [U[o + 4], U[o + 5], U[o + 6]] };
          })
        : [],
    steamRes: () => (steamOn ? [R.ub, R.view] : []),
    plates: {
      dark: false,
      layout: ENT.map((e, i) => ({ binding: 8 + i, visibility: 2, ...e })),
      get group() {
        return res().map((r, i) => ({ binding: 8 + i, resource: r instanceof GPUBuffer ? { buffer: r } : r }));
      },
      keys(T) {
        if (S) S.keys(T);
      },
      draw(t, k) {
        mode = t === null ? null : { t, k };
      },
      use(s, t, cam, baking, fx) {
        if (!S) return;
        if (!baking) api.drawn = true;
        if (s.FT && s.FT.length) S.keys(s.FT, api.plates.dark ? null : fx);
        S.solve(api.plates.dark || (!baking && isCalm(t, cam)) ? -1 : t);
        if (!s.drift && !s.list && cam && G.host) {
          const B = G.host.basis(cam),
            th = Math.tan(cam.fovY / 2),
            asp = G.host.w / G.host.h;
          R.U.set(
            [
              ...cam.position,
              R.U[35],
              ...B.f,
              R.U[39],
              ...B.r.map((x) => x * th * asp),
              R.U[43],
              ...B.u.map((x) => x * th),
              R.U[47],
            ],
            32,
          );
          d.queue.writeBuffer(R.ub, 128, R.U, 32, 16);
        }
      },
    },
  });
  G.add('fire', {
    info,
    cost: [
      [0, 0.1],
      [0.5, 0.45],
      [1, 1.0],
    ],
    quality(v) {
      q = v;
      if (S) S.quality(v);
    },
    bind(dev) {
      d = dev;
      R = resources(d, H, D);
    },
    async init(host) {
      const t1 = performance.now();
      S = await makeSolver(d, D, L, R);
      S.quality(q);
      api.solver = S;
      const rf = G.parts.refl;
      S.kspec = rf && !rf.dead && rf.look && rf.look.flame > 0 && rf.kitchen ? 0 : 1;
      S.steamK = G.steam && G.steam.gain > 0 ? G.steam.gain : 1;
      S.solve(H.F.tPeak);
      info.emitters = S.count;
      info.gpuMB = +(S.bytes / 1e6).toFixed(1);
      S.solve(-1);
      const K = G.S.kitchen;
      if (K) {
        const r0 = K.rig;
        K.rig = (t, list, x) => {
          const o = (r0 ? r0(t, list, x) : list) || list;
          return o.filter((l) => !(l && (l.fire === 1 || l.fire === 3)));
        };
      }
      const st = G.S.stall2;
      if (st && (st.plates === undefined || st.plates === null)) st.plates = {};
      if (st && st.plates && typeof st.plates === 'object')
        st.plates.cfg = { fireKeys: 3, driftFireKeys: 3, ...(cfg.plates || {}), ...(st.plates.cfg || {}) };
      info.loadMs = Math.round(performance.now() - t1 + info.readMs);
    },
    frame(e, t, cam) {
      if (S) {
        setMode(0);
        if (S.solve(isCalm(t, cam) ? -1 : t)) info.solved++;
      }
    },
    stallDraw(e, t, cam) {
      if (!S) return;
      if (mode) {
        setMode(sharp);
        S.solve(mode.k === 0 ? -1 : t);
        return;
      }
      setMode(api.live | 0);
      S.solve(isCalm(t, cam) ? -1 : t);
    },
    stall(E, i) {
      SP.stall(E, i, H, L, bS);
    },
    kitchen(E, i) {
      SP.kitchen(E, i, H, L, bK, out);
    },
    any(E, i) {
      if (i.label.startsWith('plates-')) {
        SP.plates(E, H, L);
        return;
      }
      if (cfg.steam !== 0 && E.has('const ORG') && SP.steam(E, H, L, out) && E.has('var gfT')) steamOn = true;
    },
    dispose() {
      if (S) S.dispose();
      if (R) {
        R.tex.destroy();
        R.dt.destroy();
        R.ub.destroy();
      }
      S = null;
      if (G.fire === api) G.fire = null;
    },
  });
  info.readMs = Math.round(performance.now() - t0);
}
