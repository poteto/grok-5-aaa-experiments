//
import { sub, mul, dot, dist, clamp, norm, toL, fromMat, frameZY, mat } from './math.js';
import { strapDefs, unitHandle } from './straps.js';
import { toFrame } from './contacts.js';
import { handsOf } from './path.js';

const qrot = ([x, y, z, w], v) => {
  const tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
/*                                                             */
export function anyMat(v) {
  if (!v) return null;
  if (v.length === 16) return v;
  if (v.matrix?.length === 16) return v.matrix;
  const q = v.q || v.quat || v.quaternion || v.rotation,
    p = v.p || v.position || v.pos;
  if (q?.length === 4 && p?.length === 3)
    return mat({ p, x: qrot(q, [1, 0, 0]), y: qrot(q, [0, 1, 0]), z: qrot(q, [0, 0, 1]) });
  return null;
}

/*                                                                                                */
export function readGuide(bf, crew, spans, dur, spec) {
  const get = (t) => {
    try {
      return bf(clamp(t, 0, dur));
    } catch (e) {
      return null;
    }
  };
  const v0 = get(0);
  if (!v0 || !toFrame(v0)) return null;
  const size = v0.size?.length === 3 ? Array.from(v0.size) : null;
  const raw = (t) => {
    const v = get(t);
    if (!v) return null;
    const m = anyMat(v);
    if (m) return fromMat(m);
    const F = toFrame(v);
    return F && { ...F, loose: !(v.forward || v.z), up: v.up };
  };
  const framed = !raw(0).loose;
  const c = spans.find((s) => s.kind === 'catch');
  let perm = null,
    dims = size || spec.size;
  if (framed && c && crew.at(c.who, 0)) {
    //
    const tq = Math.min(dur, (c.t ?? c.t0) + 0.5),
      F = raw(tq),
      J = crew.at(c.who, tq),
      into = mul(J.F.z, -1);
    const ax = [F.x, F.y, F.z],
      dz = ax.map((a) => dot(a, into));
    const zi = [0, 1, 2].sort((a, b) => Math.abs(dz[b]) - Math.abs(dz[a]))[0];
    const rest = [0, 1, 2].filter((i) => i !== zi),
      yi = Math.abs(dot(ax[rest[0]], J.F.y)) > Math.abs(dot(ax[rest[1]], J.F.y)) ? rest[0] : rest[1],
      xi = rest.find((i) => i !== yi);
    perm = { zi, zs: Math.sign(dz[zi]) || 1, yi, ys: Math.sign(dot(ax[yi], J.F.y)) || 1 };
    //
    if (
      spec.unit &&
      (v0.keepFrame || c.keepFrame || spans.some((s) => s.spec?.handles) || onGrips(raw, crew, spans, dur, spec, dims))
    )
      perm = null;
    else dims = [dims[xi], dims[yi], dims[zi]];
  }
  const at = (t) => {
    const F = raw(t);
    if (!F || !perm) return F;
    const ax = [F.x, F.y, F.z];
    return frameZY(F.p, mul(ax[perm.zi], perm.zs), mul(ax[perm.yi], perm.ys));
  };
  return { at, size: dims, framed, kept: framed && !perm };
}

const holdTime = (s, dur) =>
  s.kind === 'hold' ? Math.max(s.t0 ?? 0, Math.min(dur, s.t1 ?? dur) - 0.3) : Math.min(dur, (s.t ?? s.t0) + 0.1);
/*                                                                      */
function onGrips(raw, crew, spans, dur, spec, dims) {
  const G = spec.handles.filter((H) => H.at).map((H) => H.at.map((v, i) => (v * dims[i]) / spec.size[i]));
  let on = 0,
    all = 0;
  for (const s of spans) {
    if (!s.who || !['hold', 'catch'].includes(s.kind)) continue;
    const t = holdTime(s, dur),
      F = raw(t),
      J = crew.at(s.who, t);
    if (!F || !J) continue;
    for (const k of handsOf(s.hands)) {
      const l = toL(F, J['hand' + k]);
      all++;
      if (G.some((g) => dist(g, l) < 0.06)) on++;
    }
  }
  return all > 0 && on * 2 >= all;
}

/*                                                                               */
export function refineCatch(spans, guide, crew, dur, events = []) {
  const c = spans.find((s) => s.kind === 'catch');
  if (!c || !crew.at(c.who, 0)) return;
  const t1 = c.t ?? c.t0;
  if (c.touch == null && !c.exact) {
    const gap = (t) => {
      const J = crew.at(c.who, t),
        F = guide.at(t);
      return F && J ? dot(sub(F.p, J.chest), J.F.z) : 0;
    };
    const g0 = gap(t1);
    let gm = g0,
      tm = t1;
    for (let t = t1; t <= Math.min(dur, t1 + 1); t += 1 / 60) {
      const g = gap(t);
      if (g < gm) {
        gm = g;
        tm = t;
      }
    }
    if (g0 - gm > 0.06) {
      let tc = tm;
      for (let t = t1; t <= tm; t += 1 / 60)
        if (gap(t) - gm < 0.25 * (g0 - gm)) {
          tc = t;
          break;
        }
      if (tc - t1 > 0.06) {
        c.touch = t1;
        c.t = c.t0 = tc;
      }
    }
  }
  if (c.again === undefined) {
    const e = (Array.isArray(events) ? events : []).find(
      (e) =>
        (e.who == null || e.who === c.who) &&
        e.t > (c.t ?? c.t0) + 0.3 &&
        /tether|stop|check|taut/i.test(String(e.what || e.kind || e.type || e.name || '')),
    );
    if (e) c.again = e.t;
  }
}

/*                                              */
export function handsOn(J, F, h, J2, F2) {
  const near = (k) => {
    const l = toL(F, J['hand' + k]),
      g = Math.hypot(...[0, 1, 2].map((i) => Math.max(0, Math.abs(l[i]) - h[i])));
    if (g > 0.2) return false;
    //
    if (J2 && F2 && dist(F.p, F2.p) > 0.05 && dist(l, toL(F2, J2['hand' + k])) > Math.max(0.08, 0.6 * dist(F.p, F2.p)))
      return false;
    return true;
  };
  const s = (near('L') ? 'L' : '') + (near('R') ? 'R' : '');
  return s || null;
}

/*                                                                */
export function fitHandles(spec, path, crew, dur, shape, own) {
  const h = spec.h,
    spots = [],
    kept = [];
  const fixed = shape ? strapDefs(spec, shape).filter((s) => s.kind === 'handle') : [];
  for (const s of path.spans) {
    if (!s.who || !['hold', 'catch'].includes(s.kind)) continue;
    const t =
      s.kind === 'hold' ? Math.max(s.t0, Math.min(dur, s.t1) - 0.3) : Math.min(dur, s.t0 + (spec.unit ? 0.3 : 0));
    const F = path.at(t).F,
      J = crew.at(s.who, t);
    for (const k of handsOf(s.hands)) {
      let g0 = null;
      try {
        g0 = crew.grip?.(s.who, t, k);
      } catch (e) {
        /* none */
      }
      const l = toL(
        F,
        spec.unit && g0?.held && g0.point?.length === 3 && dist(g0.point, J['hand' + k]) < 0.15
          ? g0.point
          : J['hand' + k],
      );
      if (Math.hypot(...[0, 1, 2].map((i) => Math.max(0, Math.abs(l[i]) - h[i]))) > 0.25) continue;
      //
      const hit = fixed.find((d) => dist(d.U ? d.U.grip : d.pts[d.pts.length >> 1], l) < (own ? 0.02 : 0.06));
      if (hit) {
        if (!kept.includes(hit.def)) kept.push(hit.def);
        continue;
      }
      if (spots.some((q) => dist(q.l, l) < 0.16)) continue;
      const g = g0;
      const axis =
        g?.axis?.length === 3 && g.kind
          ? norm(sub(toL(F, [F.p[0] + g.axis[0], F.p[1] + g.axis[1], F.p[2] + g.axis[2]]), [0, 0, 0]))
          : null;
      spots.push({ l, who: s.who, axis, push: g?.kind === 'push' });
    }
  }
  if (!spots.length) return;
  if (spec.unit) {
    //
    const fitted = spots
      .filter((q) => !q.push)
      .map(({ l, who, axis }) => {
        const u = l.map((v, i) => v / h[i]),
          ax =
            Math.abs(u[0]) >= 0.6 || Math.abs(u[0]) > Math.max(Math.abs(u[1]), Math.abs(u[2]))
              ? 0
              : Math.abs(u[1]) > Math.abs(u[2]) || u[2] > 0
                ? 1
                : 2;
        const sg = u[ax] >= 0 ? 1 : -1,
          at = l.map((v, i) => (i === ax ? sg * clamp(Math.abs(v), h[i] + 0.04, h[i] + 0.12) : clamp(v, -h[i], h[i])));
        const d = [0, 0, 0];
        d[ax === 1 ? 0 : 1] = 1;
        const H = {
          face: (sg > 0 ? '+' : '-') + 'xyz'[ax],
          at,
          axis: axis || d,
          rise: 0.06,
          w: 0.026,
          side: ax === 0 ? sg : 0,
          hold: true,
          who,
        };
        const U = unitHandle(spec, H);
        H.a = U.feet[0].map((v, i) => v / h[i]);
        H.b = U.feet[1].map((v, i) => v / h[i]);
        return H;
      });
    //
    const spare = spec.handles.filter(
      (d) =>
        !kept.includes(d) &&
        d.at &&
        !fitted.some((f) => dist(f.at, d.at) < 0.2 || Math.sign(f.at[2]) === Math.sign(d.at[2])),
    );
    spec.handles = [
      ...kept,
      ...fitted,
      ...(own && fitted.length + kept.length >= 3 ? [] : spare.map((d) => ({ ...d, hold: false }))),
    ];
    return;
  }
  const fitted = spots
    .filter((q) => !q.push)
    .map(({ l, who, axis }) => {
      const u = l.map((v, i) => v / h[i]),
        ax =
          Math.abs(u[0]) >= 0.6 || Math.abs(u[0]) > Math.max(Math.abs(u[1]), Math.abs(u[2]))
            ? 0
            : Math.abs(u[1]) > Math.abs(u[2]) || u[2] > 0
              ? 1
              : 2;
      const sg = u[ax] >= 0 ? 1 : -1,
        o1 = (ax + 1) % 3,
        o2 = (ax + 2) % 3;
      const along = axis ? (Math.abs(axis[o1]) >= Math.abs(axis[o2]) ? o1 : o2) : ax === 1 ? 0 : 1,
        other = 3 - ax - along;
      const half = 0.11 / h[along],
        lim = Math.max(0, 0.85 - half);
      const c = [0, 0, 0];
      c[ax] = sg;
      c[along] = clamp(u[along], -lim, lim);
      c[other] = clamp(u[other], -0.7, 0.7);
      const a = c.slice(),
        b = c.slice();
      a[along] -= half;
      b[along] += half;
      const rise = clamp(Math.abs(l[ax]) - h[ax] - 0.02, 0.05, 0.12);
      return {
        face: (sg > 0 ? '+' : '-') + 'xyz'[ax],
        a,
        b,
        rise,
        lean: [0, 0, 0],
        w: 0.026,
        side: ax === 0 ? sg : 0,
        hold: true,
        who,
      };
    });
  const used = new Set(fitted.map((f) => f.face));
  spec.handles = [
    ...kept.map((d) => ({ ...d, hold: true })),
    ...fitted,
    ...spec.handles.filter((d) => !d.hold && !used.has(d.face) && !kept.includes(d)),
  ];
}
