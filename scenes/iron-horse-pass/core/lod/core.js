//

export const BUDGET = {
  //
  rock: { tris: 2.5e6, MB: 220, data: 3.5, code: 60, ms: 0.6 },
  stone: { tris: 0.8e6, MB: 60, data: 1.5, code: 35, ms: 0.2 },
  timber: { tris: 0.8e6, MB: 60, data: 2.0, code: 40, ms: 0.25 },
  train: { tris: 0.5e6, MB: 50, data: 2.0, code: 40, ms: 0.3 },
  trees: { tris: 0.6e6, MB: 40, data: 1.0, code: 35, ms: 0.15 },
};
export const TAU = 1.0; //
export const SHADOW_TAU = 2.0; //

let S = null;
//
export function lod(ctx) {
  if (S && (!ctx || S.dev === ctx.device)) return S;
  const st = { dev: ctx?.device, on: true, tau: TAU, debug: 0, ref: false, parts: {}, off: {} };
  const P = (k, d, f) => {
    if (ctx?.watch) ctx.watch(k, d, f);
    else f(ctx?.param ? ctx.param(k, d) : d);
  };
  P('lod', 1, (v) => (st.on = v > 0));
  P('lod.err', TAU, (v) => (st.tau = Math.max(0, +v)));
  P('lod.debug', 0, (v) => (st.debug = v | 0));
  P('lod.ref', 0, (v) => (st.ref = v > 0));
  st.active = (name) => st.on && (ctx?.param ? ctx.param('lod.' + name, 1) > 0 : true);
  //
  st.limit = (name, bias = 1) => (st.ref ? 0 : st.tau * bias);
  st.report = (name, r) => {
    st.parts[name] = Object.assign(st.parts[name] || {}, r);
  };
  st.stats = () => ({ on: st.on, tau: st.tau, ref: st.ref, debug: st.debug, parts: st.parts });
  S = st;
  globalThis.__lod = st;
  st.stage = 'start';
  ctx?.device?.lost?.then?.((i) => {
    if (i.reason !== 'destroyed') console.error(`lod: GPU lost during ${st.stage}: ${i.message}`);
  });
  if (ctx?.engine) {
    const show = () => {
      if (st.debug === 3 && !st.overlay)
        import('./overlay.js').then((m) => m.overlay(ctx)).catch((e) => console.warn('lod overlay:', e));
    };
    if (ctx.watch) ctx.watch('lod.debug', 0, show);
    else show();
  }
  return st;
}

//
export const scaleAt = (view, d) => (view.pxScale || 1300) / Math.max(d, 0.05);
//
export const pxErr = (view, e, d) => e * scaleAt(view, d);
//
export const allow = (view, d, tau) => (tau * Math.max(d, 0.05)) / (view.pxScale || 1300);
//
export const shadowAllow = (view, tau = SHADOW_TAU) => (view.texel || 0.05) * tau;

//
export function pick(errs, max) {
  let l = 0;
  while (l + 1 < errs.length && errs[l + 1] <= max) l++;
  return l;
}
//
export function pickBlend(errs, max, band = 0.25) {
  const l = pick(errs, max);
  if (l + 1 >= errs.length) return [l, 0];
  const a = errs[l + 1] * (1 - band),
    w = (max - a) / (errs[l + 1] - a);
  return [l, w < 0 ? 0 : w > 1 ? 1 : w];
}
export function sphereIn(planes, x, y, z, r) {
  if (planes)
    for (let i = 0; i < planes.length; i++) {
      const p = planes[i];
      if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) return false;
    }
  return true;
}
export function boxIn(planes, lo, hi, pad = 0) {
  if (planes)
    for (let i = 0; i < planes.length; i++) {
      const q = planes[i];
      if (
        q[0] * (q[0] > 0 ? hi[0] : lo[0]) +
          q[1] * (q[1] > 0 ? hi[1] : lo[1]) +
          q[2] * (q[2] > 0 ? hi[2] : lo[2]) +
          q[3] <
        -pad
      )
        return false;
    }
  return true;
}
export function boxDist(c, lo, hi) {
  let s = 0;
  for (let i = 0; i < 3; i++) {
    const v = Math.max(lo[i] - c[i], 0, c[i] - hi[i]);
    s += v * v;
  }
  return Math.sqrt(s);
}

//
//
export function fit(count, cap, steps = 6) {
  let k = 1;
  if (!cap) return k;
  for (let i = 0; i < steps && count(k) > cap; i++) k *= 1.35;
  return k;
}

//
export const COLORS = [
  [1, 0.1, 0.1],
  [1, 0.55, 0.05],
  [0.95, 0.95, 0.1],
  [0.2, 0.9, 0.2],
  [0.1, 0.8, 0.9],
  [0.2, 0.35, 1],
  [0.7, 0.25, 1],
  [0.6, 0.6, 0.6],
];
export const DEBUG_WGSL = /*wgsl*/ `
fn lodColor(l: f32) -> vec3f {
  var C = array<vec3f, 8>(${COLORS.map((c) => `vec3f(${c.map((v) => v.toFixed(2)).join(',')})`).join(',')});
  return C[clamp(i32(l + 0.5), 0, 7)];
}
// Plain shading of raw geometry: face normal from derivatives under the sun plus a fixed sky.
fn lodClay(p: vec3f, V: vec3f, L: vec3f) -> vec3f {
  var n = normalize(cross(dpdx(p), dpdy(p))); if (dot(n, V) < 0.0) { n = -n; }
  return vec3f(0.5) * (max(dot(n, L), 0.0) * 2.2 + 0.25 + 0.2 * n.y);
}`;

//
export async function filmPath(step = 0.5, H = 1080) {
  const M = await import('../../shots.js').catch(() => import('../../vista/slots.js')).catch(() => null);
  if (!M?.FILM_SHOTS || !M.filmCamera) return [];
  const out = [],
    { played } = await import('../../vista/open-cam.js');
  M.FILM_SHOTS.forEach((s, i) => {
    const n = Math.max(1, Math.ceil((s.t1 - s.t0) / step));
    for (let k = 0; k <= n; k++) {
      const t = s.t0 + (s.t1 - s.t0) * Math.min(0.999, k / n);
      try {
        const c = played(t, M.filmCamera(t));
        const p = Array.from(c.position),
          q = Array.from(c.target);
        const f = q.map((v, j) => v - p[j]),
          l = Math.hypot(...f) || 1;
        out.push({
          t,
          shot: i,
          p,
          f: f.map((v) => v / l),
          pxScale: H / (2 * Math.tan(((c.fovY || s.fov || 40) * Math.PI) / 360)),
        });
      } catch (e) {}
    }
  });
  return out;
}
