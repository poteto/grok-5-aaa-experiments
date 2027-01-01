import { sstep } from '../util.js';

export const REACH = 0.035;
export const ROOM = 400000;
export const KNOBS = { on: 1, lodScale: 1, room: ROOM, reach: 1, gain: 1, cover: 1, snow: 1, form: 1, dust: 1 };
export const TOL = 1.6;

export const wanted = (ctx) => {
  const O = ctx.options?.boughs;
  return !(O === false || O === 0);
};
export const knobsOf = (ctx) => {
  const O = ctx.options?.boughs;
  return { ...KNOBS, ...(O && typeof O === 'object' ? O : {}) };
};

export function lookOf(r, f) {
  const c = f.cam,
    e = c.position,
    t = c.target || [e[0], e[1], e[2] - 1];
  const dl = Math.hypot(t[0] - e[0], t[1] - e[1], t[2] - e[2]) || 1,
    fwd = [(t[0] - e[0]) / dl, (t[1] - e[1]) / dl, (t[2] - e[2]) / dl];
  let lens = null;
  try {
    lens = r.lens?.(f);
  } catch {}
  const focus = c.focusDist || c.filmFocus || lens?.focus || dl;
  const ty = Math.tan(c.fovY / 2),
    M = f.viewProjNJ,
    asp = f.aspect || 16 / 9;
  return {
    eye: e,
    fwd,
    focus,
    at(x, y, z, rad, o) {
      const w = M
        ? M[3] * x + M[7] * y + M[11] * z + M[15]
        : (x - e[0]) * fwd[0] + (y - e[1]) * fwd[1] + (z - e[2]) * fwd[2];
      if (w < -rad) {
        o.mid = 0;
        o.soft = 0;
        return o;
      }
      const zz = Math.max(w, 0.1),
        span = rad / (zz * ty);
      const nx = M ? (M[0] * x + M[4] * y + M[8] * z + M[12]) / zz : 0,
        ny = M ? (M[1] * x + M[5] * y + M[9] * z + M[13]) / zz : 0;
      const rx = Math.max(span / asp, 1e-3),
        ry = Math.max(span, 1e-3);
      o.mid = 1 - Math.min(1, Math.max(0, Math.hypot(nx, ny) - span));
      o.soft = w < 0.1 ? sstep(-rad, 0.1, w) : 1 - sstep(1, 1.5, Math.max(Math.abs(nx) - rx, Math.abs(ny) - ry));
      return o;
    },
  };
}

export function build(url, local) {
  let w = null;
  const stop = () => {
    w?.terminate();
    w = null;
  };
  const done = new Promise((ok, no) => {
    const here = () => {
      stop();
      setTimeout(() => {
        try {
          ok(local());
        } catch (e) {
          no(e);
        }
      }, 0);
    };
    if (typeof Worker === 'undefined') return here();
    try {
      w = new Worker(url, { type: 'module' });
      w.onmessage = (e) => {
        stop();
        if (e.data.err) no(new Error(e.data.err));
        else ok(e.data.r);
      };
      w.onerror = (e) => {
        e.preventDefault?.();
        if (w) here();
      };
      w.postMessage({});
    } catch {
      here();
    }
  });
  return { done, stop };
}

export function awayFrom(shots, f) {
  const c = f.cam;
  if (!shots?.length || c.shotId !== undefined) return 1;
  const e = c.position,
    t = c.target,
    l = Math.hypot(t[0] - e[0], t[1] - e[1], t[2] - e[2]) || 1;
  const dx = (t[0] - e[0]) / l,
    dy = (t[1] - e[1]) / l,
    dz = (t[2] - e[2]) / l;
  let best = 1;
  for (const s of shots) {
    const g = f.time >= s.t0 && f.time < s.t1 ? 1.25 : 1;
    for (let k = 0; k < s.all.length; k += 4) {
      const v = s.all[k],
        p = v.cam.position,
        R = Math.min(40, Math.max(12, v.focus)) * g;
      const mv = Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]) / R;
      if (mv > 1.4) continue;
      const fr = Math.abs(Math.log(c.fovY / v.cam.fovY)) / (0.4 * g),
        dt = dx * v.dir[0] + dy * v.dir[1] + dz * v.dir[2];
      best = Math.min(best, Math.max((mv - 1) / 0.4, (fr - 1) / 0.6, (0.3 - dt) / 0.4));
      if (best <= 0) return 0;
    }
  }
  return sstep(0, 1, best);
}
