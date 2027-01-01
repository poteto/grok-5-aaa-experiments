import { cutOf } from '../../scene/b-cut.js';
import { holdSway, particleWGSL, PN } from './bridge.js';
import { SET } from './set.js';
import { clamp, shotField, carried, give } from './field.js';
import { softGrowth, fans, lifeGrowth } from './growth.js';

export const DEFAULTS = { swing: 68, soft: 1, fans: 1, growth: 1, particles: 0.8, sway: 0.1, across: 0.7 };

const off = (ctx) => ctx.options?.surge === false || ctx.options?.host === false || ctx.options?.surge?.host === false;

export function install(ctx) {
  holdSway(null);
  if (off(ctx)) return;
  const S = ctx.shared?.physics?.surge;
  if (S?.particlesWGSL) S.particlesWGSL = particleWGSL(S.particlesWGSL);
}

const load = (p) => import(p).catch(() => null);

export default async function create(ctx) {
  const mod = { name: 'f10-host' };
  holdSway(null);
  if (off(ctx) || !ctx.shared) return mod;
  mod.link = async (c) => {
    const shared = c.shared || ctx.shared,
      engine = c.engine || ctx.engine,
      S = shared.surge;
    if (!S?.velocity || !S.SHOTS?.length || !S.K) return;
    const t0 = performance.now(),
      K = S.K,
      dev = engine.device,
      cut = cutOf(c);
    if (K.host === undefined) K.host = 1;
    if (K.ride === undefined) K.ride = 1;
    const obj = (v) => (v && typeof v === 'object' ? v : {});
    const opt = { ...obj(ctx.options?.surge?.host), ...obj(ctx.options?.host) };
    const O = { ...DEFAULTS, ...SET, ...(S.hostOptions || {}), ...opt };
    const amp = () => {
      const a = +(S.amp ?? S.AMP ?? K.amp ?? 1);
      return Number.isFinite(a) ? a : 1;
    };
    const num = (v) => (v === undefined ? 1 : +v || 0);
    const clear = cut.canyon?.sdf ? (x, y, z) => cut.canyon.sdf(x, y, z) : () => 9;
    const T = c.layout?.DURATION || engine.duration || cut.duration || 36;
    const F = S.SHOTS.map((_, i) => shotField(S, cut, i, clear));
    const find = (t) => {
      for (let i = 0; i < F.length; i++) if (t >= F[i].t0 - 1e-6 && t < F[i].t1 - 1e-6) return i;
      return -1;
    };
    const live = (t) => (num(K.on) ? find(t) : -1);
    const amt = () => Math.max(0, num(K.flow) * num(K.host) * amp());
    const view = cut.view;
    const project = view?.project
      ? (t, p) => view.project(t, p)
      : (t, p) => F[Math.max(0, find(t))].view.at(p[0], p[1], p[2]);
    const env = { dev, F, T, O, project, amp: amp() };
    const stats = { amp: env.amp, swing: O.swing, skipped: [] };
    const part = (name, fn) => {
      try {
        const r = fn();
        if (!r) stats.skipped.push(name);
        return r;
      } catch (e) {
        console.warn('f10-host: ' + name + ' skipped', e?.message || e);
        stats.skipped.push(name);
        return null;
      }
    };
    const byName = (n) => engine.modules.find((m) => m.name === n);
    const softMod = byName('soft'),
      growMod = byName('life-growth'),
      items = shared.heroLife?.items;
    const [mMotion, mDrive, mSim] = await Promise.all([
      softMod?.baked?.buf ? load('../soft/core/motion.js') : null,
      items?.length ? load('../soft/hero/drive.js') : null,
      growMod?.f10 ? load('../life-growth/sim.js') : null,
    ]);
    const parts = {
      soft: part('soft', () => softGrowth(env, softMod, mMotion)),
      fans: part('fans', () => fans(env, items, mDrive)),
      growth: part('growth', () => lifeGrowth(env, growMod, mSim)),
    };
    const N = PN[0] * PN[1] * PN[2],
      P = new Float32Array((2 + N * 2) * 4);
    const lat = F.map((f) => {
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (const v of f.views)
        for (const d of [0, 14])
          for (const sx of [-1, 1])
            for (const sy of [-1, 1])
              for (let a = 0; a < 3; a++) {
                const w = d ? d : 3,
                  q = v.p[a] + v.f[a] * d + v.r[a] * sx * w * v.ty * 1.6 + v.u[a] * sy * w * v.ty;
                lo[a] = Math.min(lo[a], q);
                hi[a] = Math.max(hi[a], q);
              }
      const sp = lo.map((v, a) => Math.max(0.5, (hi[a] - v) / (PN[a] - 1))),
        cells = [],
        q = [0, 0, 0];
      for (let k = 0; k < PN[2]; k++)
        for (let j = 0; j < PN[1]; j++)
          for (let i = 0; i < PN[0]; i++) {
            const p = [lo[0] + i * sp[0], lo[1] + j * sp[1], lo[2] + k * sp[2]];
            for (let e = 0; e < 10 && clear(p[0], p[1], p[2]) < 0.6; e++) p[1] += 0.5;
            cells.push(
              carried(
                (t, o) => {
                  f.open(t, q);
                  f.vel(p[0], p[1], p[2], t, o);
                  for (let a = 0; a < 3; a++) o[a] = 0.6 * o[a] + 0.4 * q[a];
                  return o;
                },
                f.t0,
                f.len,
                f.carry,
              ),
            );
          }
      return { lo, sp, cells };
    });
    const o6 = [0, 0, 0, 0, 0, 0];
    const pm = byName('particles'),
      expr = pm?.surgeInfo?.expr,
      ready = !pm || !expr || String(expr).includes('surgeAtOld');
    if (!ready) stats.skipped.push('particles');
    const particles = (t, buf) => {
      const s = live(t);
      if (s < 0 || !ready || !buf || buf.size < P.byteLength) return false;
      const L = lat[s],
        k = amt() * O.particles;
      P.set(L.lo, 0);
      P.set(L.sp, 4);
      for (let i = 0; i < N; i++) {
        L.cells[i].at(t, o6);
        const o = 8 + i * 8;
        P[o] = o6[0] * k;
        P[o + 1] = o6[1] * k;
        P[o + 2] = o6[2] * k;
        P[o + 4] = o6[3] * k;
        P[o + 5] = o6[4] * k;
        P[o + 6] = o6[5] * k;
      }
      dev.queue.writeBuffer(buf, 0, P);
      stats.particles = true;
      return true;
    };
    const q6 = [0, 0, 0, 0, 0, 0];
    const open = (t) => {
      const s = live(t);
      if (s < 0) return null;
      F[s].main.at(t, q6);
      const k = amt();
      for (let e = 0; e < 6; e++) q6[e] *= k;
      return q6;
    };
    shared.f10host = { particles, open, fields: F, options: O };
    if (!S.open) S.open = open;
    if (!S.particles) S.particles = particles;
    const G = F.map((f) => give(f, O.sway));
    const sway = (cam, t) => {
      if (!cam || !num(K.on) || !num(K.ride)) return cam;
      const s = find(t);
      if (s < 0) return cam;
      const r = G[s](t),
        k = clamp(num(K.ride), 0, 1.2),
        p = cam.position,
        g = cam.target;
      return {
        ...cam,
        position: [p[0] + r[0] * k, p[1] + r[1] * k, p[2] + r[2] * k],
        target: [g[0] + r[0] * k, g[1] + r[1] * k, g[2] + r[2] * k],
      };
    };
    shared.f10host.sway = sway;
    if (O.sway > 0) holdSway({ shared, sway });
    stats.shots = F.map((f, s) => {
      let px = 0,
        lo = 1e9,
        hi = -1e9;
      for (let t = f.t0; t < f.t1; t += 0.2) {
        const r = G[s](t),
          v = f.view,
          side = Math.hypot(r[0] * v.r[0] + r[2] * v.r[2], r[0] * v.u[0] + r[1] * v.u[1] + r[2] * v.u[2]);
        px = Math.max(px, (side * v.focal) / 6);
        f.main.at(t, o6);
        const a = (o6[0] * f.axis[0] + o6[2] * f.axis[1]) * O.particles * env.amp;
        lo = Math.min(lo, a);
        hi = Math.max(hi, a);
      }
      const e = { id: f.id, peakFlow: +f.ref.toFixed(2), camPx: +px.toFixed(1), particleM: +(hi - lo).toFixed(2) };
      for (const n in parts) if (parts[n]) e[n] = parts[n].stats[s];
      return e;
    });
    for (const n in parts) if (parts[n]) stats[n] = parts[n].count;
    stats.ms = Math.round(performance.now() - t0);
    if (!S.stats) S.stats = {};
    S.stats.host = stats;
    mod.stats = stats;
    const update = (st) => {
      const s = live(st.time),
        k = amt();
      for (const n in parts) parts[n]?.show(s, k);
    };
    if (engine.updaters) engine.updaters.push(update);
    else mod.preUpdate = update;
    const have = new Set((engine.look?.params || []).map((p) => p.name));
    for (const m of engine.modules) for (const p of m.look || []) have.add(p.name);
    mod.look = [
      ['surgeHost', 'host', 'canyon growth and particles following the flow'],
      ['surgeRide', 'ride', 'camera sway'],
    ]
      .filter(([n]) => !have.has(n))
      .map(([name, k, about]) => ({
        name,
        about,
        min: 0,
        max: 3,
        default: K[k],
        set: (x) => {
          K[k] = x;
        },
      }));
  };
  return mod;
}
