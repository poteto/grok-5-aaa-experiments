import { cameraAt } from '../../camera.js';
import { PICK } from './config.js';
import { TUNE } from './tune.js';
import { num, choose, mppOf, shotViews, overShot } from './pick.js';
import { GpuScene } from '../../../engine/perf/gpuscene.js';

export function liveOn(tune) {
  return !!num(tune.b8_live, PICK.live ?? 0);
}

export function registry(E) {
  return (E.b8live ||= { groups: [] });
}
export function group(E, job, tune) {
  const R = registry(E),
    P = job.plan,
    force = num(tune[`b8_${job.slot}_level`] ?? tune.b8_level, -1);
  const keep = force >= 0 ? P.tris.map((t, i) => i) : P.keep;
  const g = {
    id: R.groups.length,
    slot: job.slot,
    name: job.name,
    S: P.S,
    keep,
    errs: keep.map((i) => P.errs[i]),
    tris: keep.map((i) => P.tris[i]),
    source: P.tris[0],
    objs: keep.map(() => []),
    level: -1,
    shots: [],
  };
  R.groups.push(g);
  return g;
}

export const tagOf = (g, lv) => `lv${g.id}x${lv}`;

export function start(E) {
  const R = E.b8live,
    r = E.renderer;
  if (!R || !r?.frameHooks || R.started) return;
  R.started = true;
  const tune = { ...TUNE, ...(E.options?.tune || {}) };
  for (const o of r.objects) {
    const m = /lv(\d+)x(\d+)/.exec(o.name || '');
    if (!m || !/b8|botanist/.test(o.name)) continue;
    const g = R.groups[+m[1]];
    if (g?.objs[+m[2]]) g.objs[+m[2]].push(o);
  }
  const G = R.groups.filter((g) => g.objs.every((L) => L.length));
  for (const g of R.groups)
    if (!G.includes(g))
      g.objs.forEach((L, i) => {
        if (i !== g.objs.findIndex((q) => q.length)) for (const o of L) o.visible = false;
      });
  const shared = num(tune.dlod_px, 1) > 0 ? num(tune.dlod_px, 1) : 1;
  const state = {
    tau: num(tune.b8_tau, PICK.tau * shared),
    force: num(tune.b8_level, num(tune.dlod_full, 0) ? 0 : -1),
    hold: !!num(tune.b8_hold, 1),
    drawn: 0,
    source: G.reduce((s, g) => s + g.source, 0),
    resident: G.reduce((s, g) => s + g.tris.reduce((a, b) => a + b, 0), 0),
    groups: G,
    lost: R.groups.length - G.length,
  };
  const shots = shotViews();
  for (const g of G) {
    g.shots = Float64Array.from(shots.map((v) => overShot(g.S, v)));
    g.held = g.shots.slice();
    g.force = num(tune[`b8_${g.slot}_level`], -1);
  }
  let aspect = 16 / 9;
  const fit = () => {
    const a = r.w > 0 && r.h > 0 ? r.w / r.h : 16 / 9,
      w = a > 16 / 9 + 0.01 ? a : 16 / 9;
    if (Math.abs(w - aspect) < 0.005) return;
    aspect = w;
    for (const v of shots) for (const b of v.B) b.th = b.tv * w;
    for (const g of G)
      for (let i = 0; i < shots.length; i++)
        g.shots[i] = g.held[i] !== Infinity || w === 16 / 9 ? g.held[i] : overShot(g.S, shots[i]);
  };
  if (GpuScene && !GpuScene.prototype.b8) {
    const P = GpuScene.prototype,
      build = P._build;
    P.b8 = true;
    P._build = function (...a) {
      const out = build.apply(this, a);
      this.b8spans = this.first;
      return out;
    };
  }
  let scratch = new Uint32Array(256);
  const wake = (o) => {
    const S = o.gs;
    if (!S?.seen) return;
    const sp = S.b8spans?.get(o);
    if (!sp) {
      S.fresh = true;
      return;
    }
    if (sp[1] > scratch.length) scratch = new Uint32Array(sp[1] * 2);
    scratch.fill(S.now + 1, 0, sp[1]);
    r.device.queue.writeBuffer(S.seen, sp[0] * 4, scratch, 0, sp[1]);
  };
  const show = (g, k) => {
    if (g.level === k) return;
    const was = g.level;
    g.level = k;
    for (let i = 0; i < g.objs.length; i++) {
      const L = g.objs[i];
      for (let j = 0; j < L.length; j++) {
        const o = L[j];
        o.visible = i === k;
        if (i === k && was !== -1) wake(o);
      }
    }
  };
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const onFilm = (c, t) => {
    const q = cameraAt(t);
    return d2(q.position, c.position) < 0.0004 && Math.abs(q.fovY - c.fovY) < 0.005 && d2(q.target, c.target) < 0.0025;
  };
  const B = { e: [0, 0, 0], f: [0, 0, 0], r: [0, 0, 0], u: [0, 0, 0], tv: 0, th: 0 };
  const aim = (c) => {
    const e = c.position,
      q = c.target,
      f = B.f,
      R = B.r,
      u = B.u;
    for (let i = 0; i < 3; i++) {
      B.e[i] = e[i];
      f[i] = q[i] - e[i];
    }
    const l = Math.hypot(f[0], f[1], f[2]) || 1;
    for (let i = 0; i < 3; i++) f[i] /= l;
    const rl = Math.hypot(f[0], f[2]) || 1;
    R[0] = -f[2] / rl;
    R[2] = f[0] / rl;
    u[0] = -R[2] * f[1];
    u[1] = R[2] * f[0] - R[0] * f[2];
    u[2] = R[0] * f[1];
    B.tv = Math.tan(c.fovY / 2);
    B.th = B.tv * aspect;
  };
  const step = (c, t) => {
    if (!c?.position) return;
    if (E.j8scene?.before) {
      for (let i = 0; i < G.length; i++) G[i].level = -1;
      return;
    }
    fit();
    let si = -1;
    if (state.hold && onFilm(c, t))
      for (let i = 0; i < shots.length; i++)
        if (t >= shots[i].t0 && t < shots[i].t1 + 1e-6) {
          si = i;
          break;
        }
    if (si < 0) aim(c);
    let drawn = 0;
    for (let i = 0; i < G.length; i++) {
      const g = G[i],
        f = g.force >= 0 ? g.force : state.force;
      let k = 0;
      const m = si >= 0 ? g.shots[si] : mppOf(g.S, B, 0.15);
      if (f >= 0) {
        k = g.keep.length - 1;
        for (let j = 0; j < g.keep.length; j++)
          if (g.keep[j] >= f) {
            k = j;
            break;
          }
      } else k = m === Infinity ? g.errs.length - 1 : choose(g.errs, m, state.tau);
      if (state.only != null && g.slot !== state.only) {
        show(g, -2);
        continue;
      }
      show(g, k);
      if (m !== Infinity) drawn += g.tris[k];
    }
    state.drawn = drawn;
    state.shot = si;
  };
  state.step = step;
  R.state = state;
  r.b8lod = state;
  const pathOf = (g) =>
    g.objs[0].every((o) => o.gs)
      ? 'gpu scene'
      : g.objs[0].some((o) => o.gs)
        ? 'mixed'
        : g.objs[0].some((o) => o.skin)
          ? 'rigged'
          : 'forward';
  state.report = () => {
    let mb = 0;
    const seen = new Set();
    for (const g of G)
      for (const L of g.objs)
        for (const o of L)
          for (const b of [o.vb, o.ibShared ? null : o.ib])
            if (b && !seen.has(b)) {
              seen.add(b);
              mb += (b.size || 0) / 1e6;
            }
    return {
      drawn: state.drawn,
      source: state.source,
      resident: state.resident,
      mb: +mb.toFixed(1),
      lost: state.lost,
      shot: state.shot,
      tau: state.tau,
      groups: G.map((g) => ({
        slot: g.slot,
        id: g.name,
        level: g.keep[g.level],
        tris: g.tris[g.level],
        source: g.source,
        path: pathOf(g),
        seen: state.shot < 0 || g.shots[state.shot] !== Infinity,
      })),
    };
  };
  r.frameHooks.push(step);
}
