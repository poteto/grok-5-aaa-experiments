import { mix, smooth, snap, add, mul, norm, sub, len, qrot, lerp, madd, qslerp, wrap } from './math.js';
import { pose, chestOf } from './rig.js';
import { solveHold, ARM } from './arm.js';
const val = (v, t) => (typeof v === 'function' ? v(t) : v);
export function handTrack(side, holds, chestAt, free = () => [0.36, -0.15, 0.3], o = {}) {
  const k = ARM[side].k,
    T = o.T ?? 10,
    pace = o.pace ?? 1;
  holds = holds
    .slice()
    .sort((a, b) => a.t0 - b.t0)
    .map((h) => ({ ...h }));
  const fr = (h, t) => ({
    ch: chestAt(t),
    at: val(h.at, t),
    ax: val(h.axis || h.palm, t),
    ref: val(h.ref, t),
    clear: h.clear ? (p) => h.clear(p, t) : null,
  });
  for (const h of holds) {
    const a = Math.max(h.t0, 0),
      b = Math.min(h.t1, T);
    h.sol = solveHold(side, a, b, (t) => fr(h, t), {
      flat: !h.axis,
      sign: h.sign,
      pole: o.pole,
      sw: o.sw,
      strict: o.strict,
      ...(h.fit || {}),
    });
    h.sign = h.sol.sign;
  }
  const spec = (h, t) => {
    const f = { at: val(h.at, t), ax: val(h.axis || h.palm, t), ref: val(h.ref, t) };
    const r = h.sol.at(t, f);
    return {
      at: f.at,
      axis: h.axis ? f.ax : null,
      palm: h.axis ? null : f.ax,
      sign: h.sign,
      kind: h.kind || 'rail',
      r: h.r,
      q: r.q,
      sw: r.sw,
    };
  };
  const out = (t, chest) => {
    const r = raw(t, chest);
    if (o.pole) r.pole = o.pole;
    if (twr) r.twRef = twr(t);
    return r;
  };
  const kinds = new Set(holds.map((h) => h.kind || 'rail'));
  const oneKind = kinds.size === 1 ? [...kinds][0] : null;
  const REST = oneKind ? 0.12 : kinds.size ? 0 : 0.35,
    TOUCH = 0.6;
  const kindOf = (h) => h.kind || 'rail';
  let twr = null;
  const raw = (t, chest) => {
    const f = free(t);
    const fp = add(chest.pos, qrot(chest.quat, [f[0] * k, f[1], f[2]]));
    let prev = null,
      next = null,
      cur = null;
    for (const h of holds) {
      if (t >= h.t0 && t <= h.t1) {
        cur = h;
        break;
      }
      if (h.t1 < t) prev = h;
      else if (!next) next = h;
    }
    if (cur)
      return {
        ...spec(cur, t),
        w: 1,
        ow: 1,
        grip: lerp(
          TOUCH,
          cur.grip ?? 1,
          Math.min(smooth(cur.t0, cur.t0 + 0.15, t), 1 - smooth(cur.t1 - 0.15, cur.t1, t)),
        ),
        on: cur.on,
        held: true,
      };
    const tin = next ? (next.in ?? 0.45) * pace : 0,
      tout = prev ? (prev.out ?? 0.5) * pace : 0;
    if (prev && next && next.t0 - prev.t1 <= tin + tout + 0.15) {
      const u = smooth(prev.t1, next.t0, t),
        A = spec(prev, t),
        B = spec(next, t);
      const arc = Math.sin(Math.PI * u) * (next.arc ?? 0.1);
      const away = next.via || norm(sub(chest.pos, mix(A.at, B.at, u)));
      const S = u < 0.5 ? A : B,
        v = (t - prev.t1) / (next.t0 - prev.t1);
      const low = A.kind === B.kind ? 0.25 : 0;
      return {
        ...S,
        at: add(mix(A.at, B.at, u), mul(away, arc)),
        q: qslerp(A.q, B.q, u),
        sw: lerp(A.sw, B.sw, u),
        w: 1,
        ow: 1,
        grip: lerp(TOUCH, low, smooth(0, 0.4, v) * (1 - smooth(0.6, 1, v))),
        blend: true,
      };
    }
    const sh = add(chest.pos, qrot(chest.quat, ARM[side].sh));
    const toward = (P, u) => {
      const d = sub(P, sh),
        l = len(d),
        s0 = 0.5,
        r = 0.12;
      const ls = l > s0 ? s0 + r * (1 - Math.exp(-(l - s0) / r)) : l;
      const k = lerp(ls, l, smooth(0.3, 1, u));
      return mix(fp, madd(sh, d, k / l), u);
    };
    const ease = (u) => lerp(REST, TOUCH, smooth(0.15, 1, u));
    if (next && t > next.t0 - tin) {
      const u = snap(next.t0 - tin, next.t0, t, next.ease ?? lerp(1.0, 1.4, clamp01(2 - pace))),
        B = spec(next, t);
      if (next.lead === true) {
        const c = val(next.at, next.t0),
          v = mul(sub(c, val(next.at, next.t0 - 0.02)), 50),
          D = 0.2,
          x = clamp01(1 - (next.t0 - t) / D);
        B.at = madd(c, v, ((-0.7 * D) / 2) * (1 - x * x));
      }
      return { ...B, at: toward(B.at, u), w: 1, ow: u, sw: B.sw * u, grip: ease(u) };
    }
    if (prev && t < prev.t1 + tout) {
      const u = 1 - smooth(prev.t1, prev.t1 + tout, t),
        A = spec(prev, t);
      return { ...A, at: toward(A.at, u), w: 1, ow: u, sw: A.sw * u, grip: ease(u) };
    }
    const near = next || prev;
    return { at: fp, w: 1, ow: 0, grip: REST, kind: oneKind || (near ? kindOf(near) : 'open') };
  };
  /*                                                                                    */
  out.unwrap = (specAt, hz = 60) => {
    const n = Math.ceil(T * hz) + 1,
      a = [];
    for (let i = 0; i < n; i++) {
      const t = i / hz,
        s = specAt(t),
        probe = {};
      pose({ ...s, probe, hand: { [side]: out(t, chestOf(s)) } });
      let v = probe[side];
      if (i) v = a[i - 1] + wrap(v - a[i - 1]);
      a.push(v);
    }
    const h = holds[0];
    if (h) {
      const i = Math.min(n - 1, Math.max(0, Math.round(((Math.max(h.t0, 0) + Math.min(h.t1, T)) / 2) * hz))),
        sh = Math.round(a[i] / (2 * Math.PI)) * 2 * Math.PI;
      if (sh) for (let j = 0; j < n; j++) a[j] -= sh;
    }
    twr = (t) => {
      const u = Math.min(n - 1.001, Math.max(0, t * hz)),
        i = Math.floor(u);
      return lerp(a[i], a[i + 1], u - i);
    };
    out.roll = a;
    return out;
  };
  out.holds = holds;
  return out;
}
const clamp01 = (x) => Math.min(1, Math.max(0, x));
