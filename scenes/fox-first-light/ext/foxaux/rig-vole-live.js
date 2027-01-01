import { xp, xd } from './rig-math.js';
import { fits, frameOf, matrices, bakeSwing, NJ } from './rig-grip.js';

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export async function seatLive(ctx, I) {
  const V = I?.spec?.fx?.foxaux?.rig?.vole,
    W = ctx.world,
    r = ctx.renderer;
  if (!V?.seat || !W.fox) return null;
  const mod = r.modules?.find((m) => m.name === 'vole'),
    prey = W.fox.prey || W.motion?.prey;
  if (!mod?.update || !mod.stats?.sim || typeof prey?.at !== 'function' || ctx.options?.prey?.rig) return null;
  const VM = await import('../../modules/animation/vole2/mesh.js');
  const mesh = VM.buildMesh(prey.size || {}, ctx.seed || 1);
  if (!fits(VM, mesh) || mesh.vertexCount !== mod.stats.vertices) {
    console.warn('[foxaux] vole layout unknown; left as the host holds it');
    return null;
  }
  const { seat: S, K, head: hb } = V,
    R = NJ * 12,
    LEN = 12 + 2 * R;
  const raw = (t) => (I.raw ? I.raw(t) : I.hero.boneMatrices(t));
  const frame = (M) =>
    frameOf(
      S,
      K,
      (p) => xp(M, hb, p),
      (d) => xd(M, hb, d),
    );
  const held = (t) => {
    const q = prey.at(t);
    if (!q) return 0;
    const h = q.held == null ? 1 : +q.held || 0,
      v = q.v == null ? 1 : +q.v || 0;
    return Math.min(1, h) * sm(0, 0.8, v);
  };
  const ground = (x, z) => {
    let g = NaN;
    try {
      g = W.powder?.at?.(x, z);
    } catch {}
    if (!Number.isFinite(g)) g = W.terrain?.height?.(x, z);
    return Number.isFinite(g) ? g : -1e9;
  };
  const dur = +(W.timeline?.duration || W.motion?.duration || 20);
  let a = -1,
    b = -1;
  for (let t = 0; t <= dur; t += 0.1)
    if (prey.at(t)) {
      if (a < 0) a = t;
      b = t;
    }
  if (a < 0) return null;
  {
    const tm = 0.5 * (a + b),
      q = prey.at(tm),
      c = xp(raw(tm), hb, S.c);
    if (q?.p && Math.hypot(q.p[0] - c[0], q.p[1] - c[1], q.p[2] - c[2]) > 0.12) {
      console.warn('[foxaux] vole is carried elsewhere; left as the host holds it');
      return null;
    }
  }
  const t0 = Math.max(0, a - 0.1);
  const wild = I.take?.ch?.includes?.('shake') && I.chan ? (t) => I.chan(t, 'shake') : null;
  const swing = bakeSwing(mesh, S, K, (t) => frame(raw(t)), t0, Math.min(b + 0.2, t0 + 30), wild);
  const mo = { ...(I.take?.meta?.beats?.moments || {}), ...(I.take?.meta?.moments || {}) },
    tr = mo.preyRegrip;
  const U = new Float32Array(LEN);
  const pose = (t, M, o) => {
    const G = frame(M);
    matrices(mesh, S, K, G, swing(t), ground(G.c[0], G.c[2]), U, o);
    return G;
  };
  const pick = (M, t) => {
    const B = raw(t);
    if (!M) return B;
    const p = xp(M, hb, S.c),
      q = xp(B, hb, S.c);
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.05 ? M : B;
  };
  const Q = r.device.queue,
    up = mod.update;
  let on = true;
  mod.update = function (f) {
    if (!on) return up.call(this, f);
    const own = Object.prototype.hasOwnProperty.call(Q, 'writeBuffer'),
      w = Q.writeBuffer;
    Q.writeBuffer = function (buf, off, d, ...rest) {
      if (
        on &&
        !off &&
        d instanceof Float32Array &&
        d.length === LEN &&
        (buf.label === 'preyU' || buf.label === undefined || buf.label === '')
      ) {
        try {
          if (held(f.time) > 0) {
            U.set(d.subarray(0, 12));
            const live = I.f && I.f.time === f.time && I.M,
              dt = f.historyValid === false ? 0 : (f.dt ?? 1 / 60);
            const G = pose(f.time, pick(live && I.M, f.time), 12);
            U[0] = G.c[0];
            U[1] = G.c[1];
            U[2] = G.c[2];
            if (dt) pose(f.time - dt, pick(live && I.dt && I.Mp, f.time - dt), 12 + R);
            else U.copyWithin(12 + R, 12, 12 + R);
            return w.call(this, buf, 0, U);
          }
        } catch (e) {
          on = false;
          console.error('[foxaux] vole pose', e?.stack || e);
        }
      }
      return w.call(this, buf, off, d, ...rest);
    };
    try {
      return up.call(this, f);
    } finally {
      if (own) Q.writeBuffer = w;
      else delete Q.writeBuffer;
    }
  };
  const gape = (t) => {
    if (!on) return 0;
    const h = held(t);
    return h > 0 && tr ? h * (1 + 0.12 * Math.exp(-(((t - tr) / 0.07) ** 2))) : h;
  };
  const api = {
    gape,
    shape: V.shape,
    set on(v) {
      on = !!v;
    },
    get on() {
      return on;
    },
    pose: (t) => {
      pose(t, raw(t), 12);
      return U.slice(12, 12 + R);
    },
  };
  I.rigVole = api;
  W.foxauxVole = api;
  return api;
}
