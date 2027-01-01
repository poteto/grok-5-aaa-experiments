import { startBuild, prepareDraw, createDraw } from '../fish/xtr-draw.js';
import { lightCode, withLight } from './light.js';
import { emit, layKeys, BHZ, CH } from './school.js';

export const KNOBS = { hold: 0, fill: 0, vary: 0.2, sat: 0.7, deep: 1.15 };
const ST = 24;

export const LIFT = 0.0;

export function preload() {
  return Promise.resolve({ xtr: startBuild() });
}
const pipes = (ctx) => withLight(ctx, prepareDraw(ctx), lightCode(ctx.engine.sharedWGSL(), ctx.options?.wallLife?.sky));
export function prepare(ctx) {
  return pipes(ctx);
}

const HOOKS = ['update', 'afterShadow', 'drawOpaque', 'drawTransparent', 'stats'];

export default async function create(ctx) {
  const mod = {
    name: 'wall-life',
    async link() {
      const m = await build(ctx);
      if (m) for (const h of HOOKS) mod[h] = m[h];
    },
  };
  return mod;
}

export async function attach(ctx, host) {
  if (ctx.engine.modules.some((m) => m.name === 'wall-life')) return;
  const m = await build({ ...ctx, prepared: null, preloaded: null });
  if (!m) return;
  for (const h of HOOKS.slice(0, 4)) {
    const f = host[h];
    host[h] = f
      ? function (a, b) {
          f.call(this, a, b);
          m[h](a, b);
        }
      : m[h];
  }
}

export async function build(ctx) {
  const { engine, shared } = ctx,
    opt = (ctx.options && ctx.options.wallLife) ?? {};
  if (opt === false || shared.wallLife) return null;
  const t0 = performance.now();
  const big = shared.fish && shared.fish.big;
  if (!big || !big.groups.length) return null;
  const W = big.world,
    { groups, info } = big;
  let N = 0;
  for (const g of groups) {
    g.start = N;
    N += g.n;
  }
  const form = new Int16Array(N);
  for (const g of groups) form.set(g.form, g.start);
  const D = new Float32Array(N * ST);
  const prep = await (ctx.prepared || pipes(ctx));
  const draw = await createDraw(
    {
      ...ctx,
      options: {
        ...ctx.options,
        xtrdraw: {
          own: true,
          shade: true,
          noShadow: true,
          lod: [120, 48, 0],
          minPx: 1.5,
          knobs: { ...KNOBS, ...(opt.knobs || {}) },
        },
      },
    },
    prep,
    (ctx.preloaded && ctx.preloaded.xtr) || startBuild(),
    { count: N, species: new Uint8Array(N), xtrform: form, groups: [], evaluate() {} },
    ST,
  );
  for (const g of groups) {
    const M = Math.ceil(g.K / BHZ) + 1;
    g.B = new Float32Array(M * 4);
    for (let m = 0; m < M; m++) {
      const k = Math.min(g.K - 1, m * BHZ),
        lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < g.n; i++)
        for (let c = 0; c < 3; c++) {
          const v = g.D[(i * g.K + k) * CH + c];
          lo[c] = Math.min(lo[c], v);
          hi[c] = Math.max(hi[c], v);
        }
      g.B.set(
        [
          (lo[0] + hi[0]) / 2,
          (lo[1] + hi[1]) / 2,
          (lo[2] + hi[2]) / 2,
          Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 2.5,
        ],
        m * 4,
      );
    }
  }
  for (const g of groups) layKeys(g);
  const planes = new Float32Array(20);
  const extract = (m) => {
    for (let i = 0; i < 5; i++) {
      const r = i >> 1,
        sg = i & 1 ? -1 : 1;
      let l = 0;
      const p = [0, 0, 0, 0];
      for (let c = 0; c < 4; c++) p[c] = m[c * 4 + 3] + sg * m[c * 4 + r];
      l = Math.hypot(p[0], p[1], p[2]);
      for (let c = 0; c < 4; c++) planes[i * 4 + c] = p[c] / l;
    }
  };
  const inFrustum = (x, y, z, rad) => {
    for (let i = 0; i < 5; i++)
      if (planes[i * 4] * x + planes[i * 4 + 1] * y + planes[i * 4 + 2] * z + planes[i * 4 + 3] < -rad) return false;
    return true;
  };
  const never = () => false;
  const lift = (g, cp) => {
    const K = g.cloud ? 1 : Math.max(1, Math.round(g.n / 120)),
      per = g.n / K,
      L = g.lift || (g.lift = new Float32Array(K));
    for (let k = 0; k < K; k++) {
      const o = (g.start + Math.floor((k + 0.5) * per)) * ST;
      let op = W.open(cp, D[o], D[o + 1], D[o + 2]);
      op = Math.min(1, Math.max(0, (op - 0.05) / 0.5));
      L[k] = (1 - op) * (api.lift ?? LIFT) * (g.cloud ? 0.6 : 1);
    }
    for (let i = 0; i < g.n; i++) {
      const f = Math.min(K - 1, Math.max(0, i / per - 0.5)),
        k = Math.min(K - 1, f | 0),
        u = f - k;
      D[(g.start + i) * ST + 21] += L[k] + (L[Math.min(K - 1, k + 1)] - L[k]) * u;
    }
  };
  const api = (shared.wallLife = {
    N,
    groups,
    info,
    draw,
    D,
    ST,
    world: W,
    ms: Math.round(performance.now() - t0),
    only: null,
    solved: !!prep.own,
  });
  return {
    name: 'wall-life',
    update(enc, st) {
      const cam = engine.camera,
        t = st.time;
      extract(engine.viewProj);
      const focal = 540 / Math.tan((cam.fovY * Math.PI) / 360);
      const flat = (api.lift ?? LIFT) === 0;
      for (const g of groups) {
        const b = Math.min(g.B.length / 4 - 1, Math.max(0, Math.round(t))) * 4;
        if ((api.only && !api.only(g)) || !inFrustum(g.B[b], g.B[b + 1], g.B[b + 2], g.B[b + 3])) {
          if (!g.off) {
            for (let i = 0; i < g.n; i++) D[(g.start + i) * ST + 3] = 0;
            g.off = true;
          }
          continue;
        }
        g.off = false;
        emit(g, t, D, g.start, ST, flat);
        if (!flat) lift(g, cam.position);
      }
      draw.update(D, inFrustum, never, cam.position, focal);
    },
    afterShadow(enc) {
      draw.afterShadow(enc);
    },
    drawOpaque(pass) {
      draw.drawOpaque(pass);
    },
    drawTransparent(pass) {
      draw.drawTransparent(pass);
    },
    stats: () => ({ count: N, ms: api.ms, ...draw.stats(), info }),
  };
}
