import { buildField } from './field.js';
export const aerial = true;

const ON = true;
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const e8 = (v) => (sat(v) * 255 + 0.5) | 0;

function enabled(env) {
  const o = env.ctx && env.ctx.options,
    a = (o && o.aerial) || {};
  const v = a.ground ?? (env.opts && env.opts.aerial);
  return v === undefined ? ON : !!v && v !== '0' && v !== 'false';
}

export function prepare(env) {
  const S = (env.ctx && env.ctx.layout && env.ctx.layout.stage) || globalThis.__vkStage;
  if (!S) return null;
  S.aerialGround = null;
  if (!enabled(env) || !S.shots || !S.shots.island || !env.grids || !env.grids.length) return null;
  const L = env.L;
  if (!(L.buildings || []).some((b) => b.id === 'boathouse-red')) return null;
  try {
    build(env, S);
  } catch (e) {
    S.aerialGround = null;
    console.warn('aerial ground: ' + e.message);
  }
  return null;
}

function build(env, S) {
  const t0 = performance.now(),
    { grids, ctl, L } = env;
  const pick = (x, z) => {
    for (let l = grids.length - 1; l > 0; l--) {
      const g = grids[l];
      if (g.cell > 0.1 && x > g.x0 && z > g.z0 && x < g.x0 + g.size && z < g.z0 + g.size) return g;
    }
    return grids[0];
  };
  const cellOf = (g, x, z) =>
    Math.min(g.n - 1, Math.max(0, ((z - g.z0) / g.cell) | 0)) * g.n +
    Math.min(g.n - 1, Math.max(0, ((x - g.x0) / g.cell) | 0));
  const src = {
    heightAt: env.heightAt,
    rockAt: (x, z) => {
      const g = pick(x, z);
      return ss(0.4, 0.6, g.M0[cellOf(g, x, z) * 4] / 255);
    },
    dryAt: (x, z) => {
      const g = pick(x, z);
      return g.M1[cellOf(g, x, z) * 4] / 255;
    },
    forestAt: (x, z) => (ctl && ctl.C && ctl.at ? ctl.at(ctl.C[4], x, z) : 0),
  };
  const F = buildField(
    src,
    S,
    env.ctx && env.ctx.layout && env.ctx.layout.buildings ? { ...L, buildings: env.ctx.layout.buildings } : L,
  );
  const size = F.n * F.cell,
    swap = new Map();
  for (const g of grids) {
    if (g.cell < 0.1) continue;
    const i0 = Math.max(0, Math.floor((F.x0 - g.x0) / g.cell)),
      i1 = Math.min(g.n, Math.ceil((F.x0 + size - g.x0) / g.cell));
    const j0 = Math.max(0, Math.floor((F.z0 - g.z0) / g.cell)),
      j1 = Math.min(g.n, Math.ceil((F.z0 + size - g.z0) / g.cell));
    if (i0 >= i1 || j0 >= j1) continue;
    const M0 = g.M0.slice(),
      M1 = g.M1.slice(),
      M2 = g.M2.slice();
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const x = g.x0 + (i + 0.5) * g.cell,
          z = g.z0 + (j + 0.5) * g.cell,
          k = F.idx(x, z);
        if (k < 0 || F.W[k] <= 0) continue;
        const q = (j * g.n + i) * 4,
          w = F.at(F.W, x, z),
          cut = F.at(F.CUT, x, z),
          tr = F.at(F.TREAD, x, z),
          vg = F.at(F.VERGE, x, z);
        const r0 = M0[q] / 255;
        if (cut > 0.02) {
          const r = 0.5 + (cut - 0.5) * 0.9;
          if (r > r0) {
            M0[q] = e8(r);
            const b = ss(0.3, 0.7, cut);
            M0[q + 1] = e8(mix(M0[q + 1] / 255, 0.56 + 0.12 * (1 - F.BARE[k]) + 0.25 * F.fbm(x / 6, z / 6, 77, 2), b));
            M0[q + 2] = e8((M0[q + 2] / 255) * (1 - 0.7 * b));
            M1[q + 1] = e8(mix(M1[q + 1] / 255, 0.2, b));
            M2[q] = Math.max(M2[q], e8(0.55 * b));
            M2[q + 1] = e8(mix(M2[q + 1] / 255, Math.min(M2[q + 1] / 255, 0.6), b));
          }
        }
        if (r0 < 0.5) M1[q] = e8(mix(M1[q] / 255, F.at(F.DRY, x, z), w * 0.8));
        if (vg > 0 || tr > 0) {
          const p = Math.max(0.3 * sat(vg), tr > 0.05 ? 0.3 + 0.7 * sat(tr * 1.3) : 0);
          if (p * 255 > M1[q + 2]) M1[q + 2] = e8(p);
          if (tr > 0.05 && M1[q + 1] > 60) M1[q + 1] = e8(mix(M1[q + 1] / 255, 0.15, sat(tr * 1.5)));
        }
      }
    swap.set(g.M0, M0);
    swap.set(g.M1, M1);
    swap.set(g.M2, M2);
  }
  const Q = env.device.queue,
    own = Object.prototype.hasOwnProperty.call(Q, 'writeTexture'),
    orig = Q.writeTexture;
  const restore = () => {
    if (Q.writeTexture !== hook) return;
    if (own) Q.writeTexture = orig;
    else delete Q.writeTexture;
  };
  const hook = function (dst, data, ...rest) {
    const d = swap.get(data);
    if (d) {
      swap.delete(data);
      F.uploaded++;
      if (!swap.size) restore();
    }
    return orig.call(Q, dst, d || data, ...rest);
  };
  F.uploaded = 0;
  F.restore = restore;
  Q.writeTexture = hook;
  setTimeout(restore, 0);
  F.ms = Math.round(performance.now() - t0);
  S.aerialGround = F;
}

export function add(ctx) {
  const S = (ctx.layout && ctx.layout.stage) || globalThis.__vkStage,
    F = S && S.aerialGround;
  if (!F) return null;
  F.restore();
  delete F.restore;
  if (!F.uploaded) {
    F.CUT.fill(0);
    F.TREAD.fill(0);
  }
  return { stats: { aerial: true, ms: F.ms, uploaded: F.uploaded } };
}
