const WIDE = 16 / 9,
  NEAR = 0.003,
  SPAN = 1,
  STEP = 0.05;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const tan = (f) => Math.tan((f * Math.PI) / 360);
/*                                                                                              */
export function inside(c, ref, asp, viewOf) {
  if (!(c.fovY > 0) || !(ref.fovY > 0) || !(asp > 0)) return false;
  const a = viewOf(c),
    b = viewOf(ref),
    ta = tan(c.fovY),
    tb = tan(ref.fovY);
  const my = tb * Math.min(1.04, tan(ref.fovY * 1.08) / tb),
    mx = my * WIDE;
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const d = [0, 1, 2].map((i) => a.f[i] + a.r[i] * sx * ta * asp + a.u[i] * sy * ta),
        z = dot(d, b.f);
      if (!(z > 1e-6) || Math.abs(dot(d, b.r)) / z > mx || Math.abs(dot(d, b.u)) / z > my) return false;
    }
  return true;
}
function toSeg(p, a, b) {
  const ab = sub(b, a),
    ap = sub(p, a),
    L = dot(ab, ab),
    u = L > 0 ? Math.min(1, Math.max(0, dot(ap, ab) / L)) : 0;
  return Math.hypot(ap[0] - ab[0] * u, ap[1] - ab[1] * u, ap[2] - ab[2] * u);
}
/*                                     */
export function deferEarth(gpu, { camAt, aspect, viewOf, shotAt }) {
  const asleep = () => !!gpu?.asleep?.() && !globalThis.__fast?.gpu?.woke;
  let last = null,
    held = null,
    hooked = null;
  const real = new WeakMap();
  function onPath(p, t, ref) {
    if (toSeg(p, ref.position, ref.position) <= NEAR) return true;
    if (
      last &&
      last.p[0] === p[0] &&
      last.p[1] === p[1] &&
      last.p[2] === p[2] &&
      Math.abs(last.t - t) <= SPAN &&
      shotAt(last.t) === shotAt(t)
    )
      return true;
    const i = shotAt(t);
    for (const dir of [-1, 1]) {
      let a = ref.position;
      for (let k = 1; k * STEP <= SPAN + 1e-9; k++) {
        const u = t + dir * k * STEP;
        if (u < 0 || shotAt(u) !== i) break;
        const b = camAt(u, WIDE).position;
        if (toSeg(p, a, b) <= NEAR) {
          last = { p: [p[0], p[1], p[2]], t: u };
          return true;
        }
        a = b;
      }
    }
    return false;
  }
  function keeps(t, c) {
    try {
      if (!c?.position || !c.target) return false;
      const ref = camAt(t, WIDE);
      return !!ref && inside(c, ref, aspect(), viewOf) && onPath(c.position, t, ref);
    } catch {
      return false;
    }
  }
  function hook() {
    const E = globalThis.__earthHost?.impl;
    if (!E || E === hooked) return !!E;
    const r = E.render;
    if (typeof r !== 'function') return false;
    const w = function (f) {
      if (held && f?.t === held.t && asleep()) gpu.setFree(false);
      return r.call(this, f);
    };
    try {
      E.render = w;
    } catch {
      return false;
    }
    if (E.render !== w) return false;
    hooked = E;
    return true;
  }
  return {
    /*                                                                                 */
    frame(free, t, c) {
      held = free && asleep() && keeps(t, c) && hook() ? { t } : null;
    },
    /*                                                                                                    */
    settle: (settle) => (t, c) => {
      if (!asleep() || !keeps(t, c)) return settle(t, c);
      const ref = { ...camAt(t, aspect()) };
      real.set(ref, c);
      return settle(t, ref);
    },
    real: (c) => (c && real.get(c)) || c,
  };
}
