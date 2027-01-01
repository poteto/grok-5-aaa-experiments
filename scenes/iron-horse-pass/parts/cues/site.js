//
import * as V from '../../world/geo/vast.js';
import { SUN_DIR } from '../../world/sun.js';
import * as SH from '../../vista/slots.js';
import * as STAGE from '../../vista/stage.js';

export { V, SUN_DIR };
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function camOf(c) {
  const f = norm(sub(c.target, c.position)),
    r = norm(cross(f, [0, 1, 0])),
    u = cross(r, f),
    ty = Math.tan((c.fovY * Math.PI) / 360),
    tx = (ty * 16) / 9;
  return {
    o: c.position,
    f,
    r,
    u,
    tx,
    ty,
    t: c.t,
    //
    proj(p) {
      const d = sub(p, c.position),
        z = dot(d, f);
      return [0.5 + (0.5 * dot(d, r)) / z / tx, 0.5 - (0.5 * dot(d, u)) / z / ty, z];
    },
    dir(x, y) {
      return norm([0, 1, 2].map((i) => f[i] + r[i] * (x * 2 - 1) * tx + u[i] * (1 - y * 2) * ty));
    },
  };
}
export function filmCam(t, train) {
  let c;
  try {
    c = SH.filmCamera ? SH.filmCamera(t, train) : SH.shotCamera(t, train);
  } catch {
    c = SH.shotCamera(t);
  }
  return camOf({ ...c, t });
}
//
export const stagedSite = (S) => ({
  ...S,
  cam: (t) => camOf({ ...STAGE.filmCamera(t, S.ctx.train), t }),
  shots: STAGE.FILM_SHOTS.map((s, i) => ({ i, t0: s.t0, t1: s.t1, name: s.name })),
});
export const keptShot = (i) => STAGE.FILM_SHOTS[i]?.eye === SH.FILM_SHOTS[i]?.eye;
export const shots = () => (SH.FILM_SHOTS || SH.SHOTS).map((s, i) => ({ i, t0: s.t0, t1: s.t1, name: s.name }));

//
export function groundOf(T) {
  if (T.farTopAt) {
    const T0 = T;
    T = { alpsHeightAt: T0.alpsHeightAt, heightAt: (x, z) => T0.farTopAt(x, z) ?? T0.heightAt(x, z) };
  } //
  const A = T.alpsHeightAt;
  if (typeof A !== 'function') return (x, z) => T.heightAt(x, z);
  return (x, z) => {
    if (x * x + z * z > 1.96e6) {
      const h = A(x, z);
      if (h != null && Number.isFinite(h)) return h;
    }
    return T.heightAt(x, z);
  };
}

export function makeSite(ctx) {
  const T = ctx.terrain,
    H = groundOf(T);
  const hl = Math.hypot(SUN_DIR[0], SUN_DIR[2]),
    sx = SUN_DIR[0] / hl,
    sz = SUN_DIR[2] / hl,
    rise = SUN_DIR[1] / hl;
  const S = {
    H,
    T,
    ctx,
    //
    sun(p, soft = 0.02) {
      let m = 1e9;
      for (let d = 6; d < 5000; d *= 1.18) {
        const x = p[0] + sx * d,
          z = p[2] + sz * d;
        const c = (p[1] + rise * d - H(x, z)) / d;
        if (c < m) m = c;
        if (m < -soft) return 0;
      }
      return sm(-soft, soft, m);
    },
    //
    sees(a, b, pad = 2) {
      const d = sub(b, a),
        L = len(d),
        n = Math.min(160, Math.ceil(L / 12));
      for (let i = 1; i < n; i++) {
        const u = i / n;
        if (L * (1 - u) < 15) break;
        const x = a[0] + d[0] * u,
          y = a[1] + d[1] * u,
          z = a[2] + d[2] * u;
        if (H(x, z) > y + pad) return false;
      }
      return true;
    },
    grad(x, z, e = 10) {
      return [(H(x + e, z) - H(x - e, z)) / (2 * e), (H(x, z + e) - H(x, z - e)) / (2 * e)];
    },
    normal(x, z, e = 6) {
      const g = S.grad(x, z, e);
      return norm([-g[0], 1, -g[1]]);
    },
    //
    hit(o, d, max = 6000) {
      let t = 5,
        prev = 0;
      while (t < max) {
        const p = add(o, d, t),
          c = p[1] - H(p[0], p[2]);
        if (c < 0) {
          let a = prev,
            b = t;
          for (let i = 0; i < 12; i++) {
            const m = (a + b) / 2,
              q = add(o, d, m);
            if (q[1] < H(q[0], q[2])) b = m;
            else a = m;
          }
          return add(o, d, b);
        }
        prev = t;
        t += Math.max(4, c * 0.5);
      }
      return null;
    },
  };
  const L = shots(),
    last = L[L.length - 1];
  S.shots = L;
  S.cam = (t) => filmCam(t, ctx.train);
  const was = STAGE.FILM_SHOTS[STAGE.FILM_SHOTS.length - 1] || last;
  S.close = [0.1, 0.5, 0.9].map((u) => {
    const t = mix(was.t0, was.t1, u);
    return camOf({ ...STAGE.filmCamera(t, ctx.train), t });
  });
  S.inFrame = (c, p, m = 0.03) => {
    const q = c.proj(p);
    return q[2] > 0 && q[0] > m && q[0] < 1 - m && q[1] > m && q[1] < 1 - m;
  };
  return S;
}
