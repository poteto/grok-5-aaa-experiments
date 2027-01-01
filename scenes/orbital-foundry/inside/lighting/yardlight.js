//
//
//
//
//
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a) => Math.hypot(a[0], a[1], a[2]);
const nm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ss = (x, a, b) => {
  x = clamp((x - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
};
const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const isV = (v) => v && typeof v !== 'string' && v.length === 3;

//
//
export const YARD_DEFAULT = {
  gain: 1,
  furnace: {
    gain: 1,
    level: 1.3,
    hold: 0.5,
    up: 5,
    down: 0.3,
    reach: 0.2,
    soft: 0.65,
    fall: 2.6,
    knee: 5,
    hue: [1, 0.46, 0.09],
    tint: 0.6,
  },
  spot: { gain: 1, level: 0.35, hold: 0.6, up: 3, down: 0.3, reach: 0.5, soft: 0.25, fall: 3, knee: 1.4, sat: 1 },
  lamp: { gain: 1, level: 0.35, hold: 0.7, up: 2.5, down: 0.4, reach: 0.25, soft: 0.4, fall: 2, knee: 2, sat: 1 },
  arc: {
    gain: 1,
    level: 0.9,
    hold: 0.5,
    up: 4,
    down: 0.4,
    soft: 0.35,
    fall: 1.1,
    knee: 3,
    hue: [0.72, 0.78, 1],
    tint: 0.5,
  },
  night: 1.3,
  day: 0.7, //
  wide: 1.15, //
  bounce: 0.3, //
  bounceFloor: 0.25,
  heat: 0.6, //
  wrap: 0.5,
  metal: 0.5,
  leak: 0.03,
  sharp: 8,
  max: 16, //
  //
  //
  //
  reachK: 0,
  steep: 3,
  bfall: 2.6,
  peak: 0,
  shrink: 1,
  hue2: null,
  //
  under: 1,
  stopK: 1,
  coreK: 1,
  //
  //
  //
  //
  nearK: 1,
  nearSteep: 4,
  nearWrap: 0.15,
  companion: 2.5, //
};

const CLS = { furnace: 0, spot: 1, lamp: 2, arc: 3 };
const NY = 16,
  NG = 4;
export const YARDF = (NG + NY) * 4;
export const YARD_DECL = `, yd: array<vec4f, ${NG + NY}>`;

const merge = (a, b) => {
  if (!b || typeof b !== 'object') return a;
  const o = { ...a, ...b };
  for (const k in CLS) o[k] = { ...a[k], ...b[k] };
  return o;
};
const win = (d, R) => {
  const x = (d / R) ** 4,
    w = clamp(1 - x, 0, 1);
  return w * w;
};
//
const shape = (d, s, F, R) => win(d, R) / ((d * d + s * s) * (1 + (d / F) ** 2));

//
function caster(geo) {
  const sets = [];
  const take = (P, X, T, parts) => {
    if (!P?.length) return;
    X ||= Uint32Array.from({ length: P.length / 3 }, (_, i) => i);
    const W = new Float32Array(P.length),
      lo = [1e30, 1e30, 1e30],
      hi = [-1e30, -1e30, -1e30];
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i],
        y = P[i + 1],
        z = P[i + 2];
      for (let k = 0; k < 3; k++) {
        const v = T ? T[k] * x + T[4 + k] * y + T[8 + k] * z + T[12 + k] : P[i + k];
        W[i + k] = v;
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
    }
    sets.push({
      W,
      X,
      lo,
      hi,
      spans: (parts || [{ start: 0, count: X.length }]).map((p) => [p.start || 0, (p.start || 0) + p.count]),
    });
  };
  for (const m of geo?.meshes || []) take(m.mesh?.positions, m.mesh?.indices, m.transform, m.parts);
  if (geo?.merged) take(geo.merged.positions, geo.merged.indices);
  return (o, d, t0, t1) => {
    let best = t1;
    const [dx, dy, dz] = d;
    for (const { W, X, lo, hi, spans } of sets) {
      let a = t0,
        b = best;
      for (let k = 0; k < 3; k++) {
        const iv = 1 / (d[k] || 1e-12);
        let u = (lo[k] - o[k]) * iv,
          v = (hi[k] - o[k]) * iv;
        if (u > v) [u, v] = [v, u];
        a = Math.max(a, u);
        b = Math.min(b, v);
      }
      if (a > b) continue;
      for (const [s0, s1] of spans)
        for (let i = s0; i < s1; i += 3) {
          const A = X[i] * 3,
            B = X[i + 1] * 3,
            C = X[i + 2] * 3,
            ax = W[A],
            ay = W[A + 1],
            az = W[A + 2];
          const e1x = W[B] - ax,
            e1y = W[B + 1] - ay,
            e1z = W[B + 2] - az,
            e2x = W[C] - ax,
            e2y = W[C + 1] - ay,
            e2z = W[C + 2] - az;
          const px = dy * e2z - dz * e2y,
            py = dz * e2x - dx * e2z,
            pz = dx * e2y - dy * e2x,
            det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-10 && det < 1e-10) continue;
          const iv = 1 / det,
            sx = o[0] - ax,
            sy = o[1] - ay,
            sz = o[2] - az;
          const u = (sx * px + sy * py + sz * pz) * iv;
          if (u < 0 || u > 1) continue;
          const qx = sy * e1z - sz * e1y,
            qy = sz * e1x - sx * e1z,
            qz = sx * e1y - sy * e1x,
            v = (dx * qx + dy * qy + dz * qz) * iv;
          if (v < 0 || u + v > 1) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * iv;
          if (t > t0 && t < best) best = t;
        }
    }
    return best < t1 ? best : null;
  };
}

//
export function yardLights(scene, shots, C, K, geo) {
  const Y = scene?.yard;
  if (!Y || Y.id == null || C.yard === false) return null;
  const O = merge(YARD_DEFAULT, C.yard),
    root = String(Y.id);
  const owners = [root, ...list(Y.children).map(String)].map((i) => i + ':');
  const furnaces = list(Y.furnace),
    recOf = new Map(furnaces.map((f, i) => [`${root}${i || ''}:furnace`, f]));
  const owned = (id) => recOf.has(id) || owners.some((p) => id.startsWith(p));
  //
  const spotsAt = [...list(Y.arcs), ...list(Y.clusters)]
    .filter((c) => c && typeof c === 'object')
    .map((c) => {
      const a = isV(c.a) ? c.a : isV(c.position) ? c.position : isV(c.center) ? c.center : c.points?.[0];
      return a && { a, b: isV(c.b) ? c.b : a, size: c.scale ?? (c.size ? c.size * 0.5 : 1.5) };
    })
    .filter(Boolean);
  const nearSeg = (p, a, b) => {
    const s = sub(b, a),
      l2 = dot(s, s);
    return len(sub(p, add(a, s, l2 > 0 ? clamp(dot(sub(p, a), s) / l2, 0, 1) : 0)));
  };
  const cal = new Map(),
    cls = new Map(),
    steady = [];
  let cast = null;
  const classOf = (l, id) => {
    let c = cls.get(id);
    if (c !== undefined) return c;
    const m = /^(melt|weld):(.*)$/.exec(id),
      fx = m ? m[1] : null,
      own = fx ? m[2] : id;
    c = null;
    if (l.source !== 'plan') {
      const kind = l.kind || (l.end ? 'melt' : 'lamp');
      if (owned(own)) {
        if (kind !== 'plume' && kind !== 'fill')
          c = {
            cls: kind === 'melt' ? 'furnace' : kind === 'weld' ? 'arc' : l.direction && l.cone ? 'spot' : 'lamp',
            fx: !!fx,
            rec: recOf.get(own),
          };
      }
    }
    cls.set(id, c);
    return c;
  };
  const coneOf = (l) => {
    if (!l.direction || !l.cone || !isV(l.direction)) return null;
    let [i, o] = typeof l.cone === 'number' ? [l.cone * 0.6, l.cone] : [l.cone[0], l.cone[1]];
    if (!(o > 0)) return null;
    if (i > o) [i, o] = [o, i];
    o = clamp(o, 0.02, 3.1);
    i = clamp(i ?? o * 0.6, 0, o);
    const co = Math.cos(o);
    return { dir: nm(l.direction), out: co, in: Math.min(1, Math.max(Math.cos(i), co + 1e-3)), ang: i, angO: o };
  };
  const tintOf = (col, P, k) => {
    const y = lum(col);
    let h = col.map((v) => v / y);
    if (P.hue && (k === 'arc' ? h[2] > h[0] : h[0] > h[2] * 1.5)) {
      const t = lum(P.hue);
      h = h.map((v, j) => v + (P.hue[j] / t - v) * P.tint);
    }
    if (P.sat != null && P.sat !== 1) {
      h = h.map((v) => Math.max(0, 1 + (v - 1) * P.sat));
      const z = lum(h);
      h = h.map((v) => v / z);
    }
    return h;
  };
  function nearOf(l, ref) {
    const N = l.near,
      pos = Array.from(l.position || l.pos),
      end = l.end ? Array.from(l.end) : null,
      mid = end ? add(pos, sub(end, pos), 0.5) : pos;
    const D = Math.max(1, N.at || 12),
      soft = N.soft || D * 0.4,
      R = N.end || D * 3.5,
      E = (N.level ?? 1) * O.gain,
      h = D / Math.max(1, end ? len(sub(end, pos)) : 1);
    //
    const k0 = end ? (2 * Math.atan(0.5 / h) * h) / (D * D) : 1 / (D * D + soft * soft);
    return {
      at: mid,
      D,
      soft,
      F: 1e5,
      R,
      g: E / k0 / ref,
      stop: N.stop ?? 4,
      ref: E / k0,
      E,
      e: 1,
      cls: 'furnace',
      comp: false,
      seen: true,
      size: N.size || 3,
      knee: N.knee || 8,
      near: N,
    };
  }
  function calibrate(l, c, ref, seen = true) {
    if (c.cls === 'furnace' && l.near && typeof l.near === 'object' && O.nearK !== false) return nearOf(l, ref);
    const pos = Array.from(l.position || l.pos),
      end = l.end ? Array.from(l.end) : null,
      mid = end ? add(pos, sub(end, pos), 0.5) : pos;
    const R0 = Math.max(1, l.range || 10),
      r0 = Math.max(0.05, l.radius ?? 0.5),
      cone = coneOf(l),
      P = O[c.cls];
    let D = R0 * (P.reach ?? 0.15),
      comp = false;
    if (c.cls === 'furnace') {
      if (c.rec?.radius > 0) D = c.rec.radius;
      else D = Math.max(D, Math.min(r0 * 2, R0 * 0.4));
      if (c.fx) {
        comp = steady.some((q) => nearSeg(q.at, pos, end || pos) < q.D * 1.2);
        if (!comp) D = Math.max(D, r0 * 6);
      }
    } else if (c.cls === 'spot') {
      cast ||= caster(geo);
      const u = nm(cross(cone.dir, Math.abs(cone.dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
        v = cross(cone.dir, u),
        t = Math.tan(Math.min(1, (cone.ang + cone.angO) / 2)) * 0.6,
        hits = [];
      for (const [i, j] of [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const h = cast(pos, nm(add(add(cone.dir, u, i * t), v, j * t)), Math.max(r0, R0 * 0.04), R0 * 1.2);
        if (h) hits.push(h);
      }
      if (hits.length) D = clamp(hits.sort((a, b) => a - b)[hits.length >> 1], R0 * 0.1, R0);
    } else if (c.cls === 'arc') {
      const col = l.color;
      comp = c.fx && (!!end || col[0] > col[2]);
      if (c.fx) D = Math.max(3, r0 * 3.5);
      else D = Math.max(D, r0 * 2);
      const at = c.fx && spotsAt.find((q) => nearSeg(mid, q.a, q.b) < q.size * 4 + 4);
      if (at) D = Math.max(3, at.size * 3);
    } else D = Math.max(D, Math.min(r0 * 1.5, R0 * 0.5));
    D = clamp(D, 0.5, Math.max(0.5, R0 * 0.9));
    const soft = Math.max(Math.min(r0, D * 1.2), D * P.soft),
      F = D * P.fall;
    //
    let R = c.cls === 'arc' && c.fx ? D * 6 : Math.max(R0, D * (c.cls === 'spot' ? 1.8 : 2.2));
    const e = ref / (D * D);
    const want = O.gain * P.gain * clamp(P.level * (e / P.level) ** P.hold, e * P.down, e * P.up);
    const pre = want / Math.sqrt(Math.max(0.25, 1 - (want / P.knee) ** 2)); //
    const g = comp ? O.gain * O.companion * (c.cls === 'arc' ? 0.6 : 1) : pre / shape(D, soft, F, R) / ref;
    //
    if (!comp) {
      let d = R;
      while (d > D * 1.5 && ref * g * shape(d * 0.9, soft, F, R) < 0.004) d *= 0.9;
      R = Math.max(d, D * 1.5);
    }
    const g2 = comp ? g : pre / shape(D, soft, F, R) / ref;
    const stop =
      c.cls === 'furnace'
        ? Math.max(r0 * 1.5, D * 0.6)
        : c.cls === 'arc'
          ? r0 * 1.5
          : Math.max(r0 * 1.5, Math.min(D * 0.05, 6));
    const q = {
      at: mid,
      D,
      soft,
      F,
      R,
      g: g2,
      stop,
      ref: ref * g2,
      E: comp ? ref * g2 * shape(D, soft, F, R) : want,
      e,
      cls: c.cls,
      comp,
      seen,
      size: Math.min(Math.max(r0, soft * 0.5), D * 0.5),
    };
    if (c.cls === 'spot') q.hit = add(pos, cone.dir, D);
    return q;
  }
  const toCore = (l, id, c, q, col, y) => {
    const P = O[c.cls],
      cone = coneOf(l),
      I = y * q.g * K;
    if (!(I > 0)) return null;
    return {
      id,
      group: 'yard|' + id,
      kind: c.cls === 'arc' && c.fx && !q.comp ? 'weld' : 'yard',
      y: q,
      yard: c.cls,
      pos: l.position || l.pos,
      end: l.end || null,
      color: tintOf(col, P, c.cls).map((v) => v * I),
      radius: q.soft,
      range: q.R,
      stop: q.stop,
      dir: cone?.dir || null,
      cone: cone ? cone.out : null,
      inner: cone?.in ?? 1,
      fixed: false,
      r0: l.radius ?? 0.5,
    };
  };
  const um = Y.matrix,
    upward = um && um.length >= 12 && len([um[4], um[5], um[6]]) > 0.5 ? nm([um[4], um[5], um[6]]) : null;
  let ready = false,
    top = 0;
  const shotBy = new Map(shots.map((s) => [s.area, s]));
  const tuning = new Map();
  const tune = (s, look) => {
    const key = look.yard,
      over = s.shot.look?.yard;
    let t = tuning.get(s.i),
      sg = (look.sunGain ?? 1) * 100 + (look.restSun ?? 1);
    if (!t || t.key !== key || t.sg !== sg) {
      let T0 = YARD_DEFAULT;
      for (const q of s.ylook?.lights || []) T0 = merge(T0, q);
      const T = merge(merge(T0, key ?? C.yard), over);
      const dark = Math.max(ss(s.back || 0, 0.15, 0.75), 1 - ss(lum(s.info.irradiance || [1, 1, 1]), 0.05, 0.4));
      const wide = ss(s.area.radius, 150, 500);
      //
      const lift = Math.sqrt(clamp((look.sunGain ?? 1) * (look.restSun ?? 1), 0.5, 3));
      tuning.set(
        s.i,
        (t = {
          key,
          sg,
          T,
          wide,
          k:
            (T.day * lift + (T.night - T.day * lift) * dark) *
            (T.gain / (O.gain || 1)) *
            (over === false || key === false ? 0 : 1),
        }),
      );
    }
    return t;
  };
  return {
    stats: () =>
      [...cal].map(([id, q]) => ({
        id,
        cls: q.cls,
        D: +q.D.toFixed(1),
        R: +q.R.toFixed(0),
        authored: +q.e.toFixed(3),
        E: +q.E.toFixed(3),
        comp: q.comp,
      })),
    //
    prepare(times) {
      const peak = new Map();
      for (const t of times)
        for (const l of scene.lightsAt(t) || []) {
          const id = String(l.id ?? ''),
            c = classOf(l, id);
          if (!c) continue;
          const y = lum(l.color);
          if (!(y > 0)) continue;
          const p = peak.get(id);
          if (!p) peak.set(id, { l, c, ref: y });
          else p.ref = Math.max(p.ref, y);
        }
      for (const late of [false, true])
        for (const [id, p] of peak)
          if (p.c.fx === late) {
            const q = calibrate(p.l, p.c, p.ref);
            cal.set(id, q);
            if (q.cls === 'furnace' && !late) steady.push(q);
          }
      //
      const P = O.furnace,
        adj = steady.map((q) => {
          let k = 1;
          if (q.near) return 1;
          for (const o of steady)
            if (o !== q && !o.near) {
              const d = len(sub(o.at, q.at)) / Math.max(q.D, o.D);
              k += o.E / q.E / (1 + d * d * 2);
            }
          return k ** (P.hold - 1);
        });
      steady.forEach((q, i) => {
        q.g *= adj[i];
        q.E *= adj[i];
        q.ref *= adj[i];
      });
      top = steady.reduce((m, q) => (q.near ? m : Math.max(m, q.e)), 0);
      ready = true;
      cast = null;
    },
    //
    mark() {
      const a = new Set(cal.keys()),
        b = new Set(cls.keys());
      return () => {
        for (const k of [...cal.keys()]) if (!a.has(k)) cal.delete(k);
        for (const k of [...cls.keys()]) if (!b.has(k)) cls.delete(k);
        tuning.clear();
        cast = null;
      };
    },
    //
    convert(l) {
      const id = String(l.id ?? ''),
        c = classOf(l, id);
      if (!c) return undefined;
      if (!ready || (C.gain?.[l.kind] ?? 1) <= 0) return ready ? null : undefined;
      const col = Array.from(l.color),
        y = lum(col);
      if (!(y > 0)) return null;
      let q = cal.get(id);
      //
      if (!q)
        cal.set(
          id,
          (q = calibrate(
            l,
            c,
            c.fx ? Math.max(y, (l.range || 10) ** 2 * (c.cls === 'arc' ? 0.0008 : 0.002)) : y,
            false,
          )),
        );
      return toCore(l, id, c, q, col, y);
    },
    //
    take(L, f, look, inView, room) {
      const s = shotBy.get(f.focus) || shots.find((q) => q.set === f.sun);
      if (!s) return null;
      const rest = [],
        mine = [];
      for (const l of L) (l.y ? mine : rest).push(l);
      if (!mine.length) return null;
      const { T, k, wide } = tune(s, look);
      if (!(k > 0)) return { rest, out: [], T };
      const A = s.area,
        pad = A.radius * 0.5,
        pick = [];
      for (const l of mine) {
        const q = l.y,
          at = q.hit || q.at;
        if (q.near) {
          if (!(T.nearK > 0)) continue;
          pick.push({ l, merit: 1e6 + q.E, spread: 1, R: q.R });
          continue;
        }
        const half = l.end ? len(sub(l.end, l.pos)) * 0.5 : 0,
          d = Math.max(0, len(sub(at, A.center)) - pad - half);
        const spread = 1 + (T.wide - 1) * wide * (q.cls === 'spot' ? 0 : 1),
          R = q.R * spread;
        const merit =
          (q.ref / (d + q.D * 2) ** 2) * (d > R + pad ? 0.05 : 1) * (q.cls === 'furnace' || q.cls === 'spot' ? 2 : 1);
        pick.push({ l, merit, spread, R });
      }
      pick.sort((a, b) => b.merit - a.merit || (a.l.id < b.l.id ? -1 : 1));
      const n = Math.min(NY, T.max, room),
        out = [];
      for (let i = 0; i < pick.length && out.length < n; i++) {
        const { l, spread, R } = pick[i],
          q = l.y;
        if (q.near) {
          if (inView({ pos: l.pos, end: l.end, range: R }))
            out.push({ l, g: T.nearK * (T.gain / (O.gain || 1)), spread, R, tier: i < T.sharp ? 1 : 0, shaped: true });
          continue;
        }
        if (!inView({ pos: l.pos, end: l.end, range: R })) continue;
        const g = ((k * T[q.cls].gain) / (O[q.cls].gain || 1)) * spread * spread;
        if (!(g > 0)) continue;
        const shaped = T.reachK > 0 && top > 0 && q.cls === 'furnace' && !l.dir;
        out.push({
          l,
          g: shaped ? g * Math.pow(clamp(q.e / top, 0.1, 1.5), T.peak) : g,
          spread,
          R: shaped ? R * clamp(T.reachK, 0.5, 1.3) : R,
          tier: i < T.sharp ? 1 : 0,
          shaped,
        });
      }
      if (f.furnaceK != null) for (const x of out) if (x.l.y.cls === 'furnace') x.g *= f.furnaceK;
      return { rest, out, T };
    },
    //
    pack(P, F, fo, to, yo, n0, cam) {
      F[yo + 11] = cal.size ? 1 : 0; //
      if (!P || !P.out.length) {
        F[yo + 1] = 0;
        F[yo + 3] = 0;
        return;
      }
      const { out, T } = P,
        full = out.filter((x) => x.tier > 0).length;
      F.set(
        [
          n0,
          out.length,
          full,
          1,
          T.bounce,
          T.bounceFloor,
          T.wrap,
          T.metal,
          T.heat,
          T.leak,
          K,
          1,
          ...(upward || [0, 1, 0]),
          upward ? clamp(1 - T.under, 0, 1) : 0,
        ],
        yo,
      );
      out.forEach(({ l, g, spread, R, tier, shaped }, i) => {
        const q = l.y,
          shade = CLS[q.cls],
          furnaceCh = q.cls === 'furnace';
        let a = sub(l.pos, cam),
          b = l.end ? sub(l.end, cam) : a,
          col = l.color,
          axis = l.dir ? [...l.dir, Math.max(-0.999, l.cone)] : [0, 1, 0, -2];
        if (q.near) {
          const N = q.near,
            hue = N.hue || [1, 0.4, 0.1],
            y = (lum(col) * g) / lum(hue);
          //
          const keepB = clamp(N.below ?? 0.2, 0, 0.99),
            keepO = clamp(N.out ?? 0.6, 0, 0.99);
          F.set(
            [
              ...a,
              R,
              ...b,
              q.soft,
              hue[0] * y,
              hue[1] * y,
              hue[2] * y,
              q.stop,
              q.D,
              Math.max(0.5, N.deep || 8),
              T.nearSteep * (N.steep || 1),
              -(10 + Math.round(keepB * 99)),
            ],
            fo + (n0 + i) * 16,
          );
          F.set([tier, shade, 1, q.size], to + (n0 + i) * 4);
          F.set(
            [q.D, T.nearWrap * (N.wrap ?? 1), keepO + 2 * Math.round(clamp(N.back ?? 0.04, 0, 1) * 100), q.knee * K],
            yo + (NG + i) * 4,
          );
          return;
        }
        if (shaped) {
          if (l.end && T.shrink !== 1) {
            const m = add(a, sub(b, a), 0.5),
              h = sub(b, m);
            a = add(m, h, -T.shrink);
            b = add(m, h, T.shrink);
          }
          if (T.hue2 && col[0] > col[2] * 1.5) {
            const y = lum(col) / (lum(T.hue2) || 1);
            col = T.hue2.map((v) => v * y);
          }
          axis = [q.D * spread * T.reachK, T.steep, T.bfall, -2]; //
        }
        F.set(
          [
            ...a,
            R,
            ...b,
            q.soft * spread * (shaped ? T.coreK : 1),
            col[0] * g,
            col[1] * g,
            col[2] * g,
            q.stop * (shaped ? T.stopK : 1),
            ...axis,
          ],
          fo + (n0 + i) * 16,
        );
        //
        F.set([tier, shade, furnaceCh ? 1 : 0, q.size * spread], to + (n0 + i) * 4);
        F.set([q.D * spread, q.F * spread, l.inner, T[q.cls].knee * K], yo + (NG + i) * 4);
      });
    },
  };
}

export const YARD_COMMON = /* wgsl */ `
fn ydOn() -> bool { return ltF.yd[0].w > 0.5; }
//                                                                                      
fn ydSpillVis(V: vec3f) -> f32 { return select(V.z, select(V.y, 1.0, ltRigOn() && ltF.rig[4].w > 0.0), ydOn()); }
fn ydFall(L: LtLight, Q: vec4f, x: vec3f, n: vec3f) -> LtLs {
  var o: LtLs; o.E = vec3f(0); o.l = vec3f(0, 1, 0); o.dist = 0.0;
  var q = L.a.xyz - x; let seg = L.b.xyz - L.a.xyz; let sl2 = dot(seg, seg); var k = 0.0; let s2 = L.b.w * L.b.w;
  if (sl2 > 1e-4) {
    let t = clamp(-dot(q, seg) / sl2, 0.0, 1.0); let nr = q + seg * t; if (dot(nr, nr) >= L.a.w * L.a.w) { return o; }
    let sl = sqrt(sl2); let ax = seg / sl; let t0 = -dot(q, ax); let pp = q + ax * t0; let hh = max(length(pp), L.b.w);
    let a0 = atan(-t0 / hh); let a1 = atan((sl - t0) / hh); k = (a1 - a0) / (hh * sl);
    q = pp + ax * (clamp(t0 + hh * tan(0.5 * (a0 + a1)) + dot(n, ax) * hh * 0.5, 0.0, sl) - t0); o.dist = length(q);
  } else { let d2 = dot(q, q); if (d2 >= L.a.w * L.a.w) { return o; } o.dist = sqrt(d2); k = 1.0 / (d2 + s2); }
  o.l = q / max(o.dist, 1e-4);
  if (L.d.w < -9.5) { //                        
    var z4 = o.dist / L.a.w; z4 *= z4; z4 *= z4; let w2 = clamp(1.0 - z4, 0.0, 1.0);
    let rel = -q; let Up = ltF.yd[3].xyz;
    let dn = smoothstep(0.0, L.d.y, -dot(rel, Up));
    k *= w2 * w2 / (1.0 + pow(o.dist / L.d.x, L.d.z));
    k *= mix(1.0, (-L.d.w - 10.0) / 99.0, dn);
    let sd = cross(seg, Up); let sn = length(sd);
    if (sn > 1e-3) { k *= mix(1.0, fract(Q.z), smoothstep(2.0, 10.0, dot(rel, sd / sn))); }
    o.E = L.c.rgb * k; return o;
  }
  let f = o.dist / Q.y; var x4 = o.dist / L.a.w; x4 *= x4; x4 *= x4; let w = clamp(1.0 - x4, 0.0, 1.0);
  k *= w * w / (1.0 + f * f);
  //                                                 
  if (L.d.w < -1.5 && L.d.x > 0.0) { k /= 1.0 + pow(o.dist / L.d.x, L.d.y);
    let U = ltF.yd[3]; if (U.w > 0.0) { k *= 1.0 - U.w * (1.0 - smoothstep(-0.45, 0.05, -dot(o.l, U.xyz))); } }
  if (L.d.w > -1.5) { k *= smoothstep(L.d.w, max(Q.z, L.d.w + 1e-3), -dot(o.l, L.d.xyz)); }
  o.E = L.c.rgb * k;
  return o;
}
fn ydKnee(E: vec3f, knee: f32) -> vec3f { let y = ltLum(E); let r = y / knee; return E * inverseSqrt(1.0 + r * r); }
//                                                                                        
fn ydHeat(E: vec3f, rel: f32) -> vec3f {
  let h = ltF.yd[2].x; if (h <= 0.0 || E.r < E.b * 2.0) { return E; }
  let t = mix(vec3f(1.0, 0.72, 0.6), vec3f(1.0, 1.18, 1.9), smoothstep(0.1, 1.8, rel)); let c = E * mix(vec3f(1), t, h);
  return c * (ltLum(E) / max(ltLum(c), 1e-6));
}
fn ydNear(c: f32, w: f32) -> f32 { return clamp((c + w) / (1.0 + w), 0.0, 1.0); }
fn ydCos(c: f32, size: f32, d: f32) -> f32 { let w = clamp(size / (d + 1e-3), 0.0, 1.0) * ltF.yd[1].z; let x = clamp((c + w) / (1.0 + w), 0.0, 1.0); return x * x / max(x + w * 0.5 * (1.0 - x), 1e-4); }
`;

export const YARD_TRACE = /* wgsl */ `
fn ydRay(o: vec3f, L: LtLight, s: LtLs, p: vec3f, r: f32, disk: vec3f, j: f32) -> f32 {
  let seg = L.b.xyz - L.a.xyz; var t = s.l * s.dist;
  if (dot(seg, seg) > 1e-4) { t = mix(t, L.a.xyz + seg * j - p, 0.6); } else { t += ltOnb(s.l) * disk * (r * sqrt(j)); }
  return visTo(o, t, max(L.c.w, 0.5));
}
//                                                                                      
fn ydVis(V0: vec3f, o: vec3f, p: vec3f, n: vec3f, disk: vec3f, j: f32, cut: f32, other: f32, held: bool) -> vec3f {
  var V = V0; if (ltF.k0.z <= 0.0) { V.z = 1.0; return V; }
  let i0 = i32(ltF.yd[0].x); let ny = min(i32(ltF.yd[0].y), ${NY});
  //                                      
  var W = array<vec3f, 2>(vec3f(0), vec3f(0)); var I = array<vec2i, 2>(vec2i(-1), vec2i(-1));
  for (var i = 0; i < ny; i++) {
    let T = ltF.tier[i0 + i]; let c = select(1, 0, T.z > 0.5 || held);
    let s = ydFall(ltF.lights[i0 + i], ltF.yd[${NG} + i], p, n);
    let w = ltLum(s.E) * select(max(dot(n, s.l), 0.0), 1.0, c == 0);
    var m = W[c]; var x = I[c];
    if (w > m.x) { m = vec3f(w, m.xy); x = vec2i(i, x.x); } else if (w > m.y) { m = vec3f(m.x, w, m.y); x.y = i; } else { m.z = max(m.z, w); }
    W[c] = m; I[c] = x;
  }
  V.z = 1.0;
  for (var c = 0; c < 2; c++) {
    let m = W[c]; let lim = select(cut * 4.0, cut * 2.0, c == 1); if (m.x <= lim) { continue; }
    
    let fl = max(max(m.z, lim), m.x * 0.25); var acc = 0.0; var ws = 0.0;
    for (var q = 0; q < 2; q++) {
      var wt = select(m.x, m.y, q == 1) - fl; if (q == 0) { wt = max(wt, m.x * 0.05); } if (wt <= 0.0) { break; }
      let i = i0 + select(I[c].x, I[c].y, q == 1); let L = ltF.lights[i];
      let s = ydFall(L, ltF.yd[${NG} - i0 + i], p, n);
      acc += ydRay(o, L, s, p, ltF.tier[i].w * 0.5, disk, j) * wt; ws += wt;
    }
    let v = acc / max(ws, 1e-9); let on = smoothstep(lim, lim * 4.0, m.x);
    if (c == 0) { V.z = mix(1.0, v, on); }
    else if (!rsOn()) { let a = select(0.0, other, other > cut); V.x = mix(V.x, (V.x * a + v * m.x) / (a + m.x), on); }
  }
  return V;
}
//                                                                                                          
fn ydLow(p: vec3f, n: vec3f, V: vec3f, held: bool) -> vec3f {
  var E = vec3f(0); let i0 = i32(ltF.yd[0].x); let ny = min(i32(ltF.yd[0].y), ${NY}); let G = ltF.yd[1]; let H = ltF.yd[2];
  for (var i = 0; i < ny; i++) {
    let T = ltF.tier[i0 + i]; let own = T.z > 0.5; if (!own && T.x >= 1.0) { continue; }
    let L = ltF.lights[i0 + i]; let Q = ltF.yd[${NG} + i];
    let v = select(select(V.x, 0.6, rsOn()), V.z, own || held);
    if (T.x < 1.0) { let s = ydFall(L, Q, p, n); let c = select(ydCos(dot(n, s.l), T.w, s.dist), ydNear(dot(n, s.l), Q.y), L.d.w < -9.5);
      if (c > 0.0) { E += ydKnee(s.E, Q.w) * (c * (1.0 - T.x) * mix(H.y, 1.0, v)); } }
    if (L.d.w < -9.5) {
      let bk = floor(Q.z * 0.5) / 100.0; if (bk > 0.0) { let s = ydFall(L, Q, p, n); E += ydHeat(ydKnee(s.E, Q.w) * (bk * clamp(dot(n, s.l) * 0.5 + 0.5, 0.0, 1.0) * mix(0.3, 1.0, v)), 0.4); }
      continue;
    }
    if (own && G.x > 0.0) {
      //                                                                               
      var B = L; B.b.w = Q.x * 0.9; let s = ydFall(B, vec4f(Q.x, Q.x * select(2.6, L.d.z, L.d.w < -1.5 && L.d.x > 0.0), Q.z, Q.w), p, n);
      let norm_ = (1.0 + 0.81) / (1.0 + (L.b.w / Q.x) * (L.b.w / Q.x));
      let c = clamp(dot(n, s.l) * 0.4 + 0.6, 0.0, 1.0);
      var e = ydKnee(s.E * norm_, Q.w) * (G.x * c * mix(G.y, 1.0, v));
      e = ydHeat(e, 0.3); E += e;
    }
  }
  return E / LT_PI;
}
`;

export const YARD_SHADE = /* wgsl */ `
fn ydShade(p: vec3f, n: vec3f, v: vec3f, g: LtG, dif: vec3f, f0: vec3f, a: f32, V: vec3f, ao: f32, held: bool) -> vec3f {
  var acc = vec3f(0); let i0 = i32(ltF.yd[0].x); let ny = min(i32(ltF.yd[0].z), ${NY}); let G = ltF.yd[1]; let H = ltF.yd[2];
  let mdif = g.alb * g.metal * G.w;
  for (var i = 0; i < ny; i++) {
    let La = ltF.lights[i0 + i].a; let L = ltF.lights[i0 + i];
    let dv = La.xyz - p; let sl = length(L.b.xyz - La.xyz); if (length(dv) >= La.w + sl) { continue; }
    let T = ltF.tier[i0 + i]; let Q = ltF.yd[${NG} + i];
    let s = ydFall(L, Q, p, n); let c0 = dot(n, s.l); let c = select(ydCos(c0, T.w, s.dist), ydNear(c0, Q.y), L.d.w < -9.5);
    let y = ltLum(s.E); if (c <= 0.0 || y * c < 2e-3) { continue; }
    let vis = mix(H.y, 1.0, select(select(V.x, 0.6, rsOn()), V.z, T.z > 0.5 || held));
    var E = ydKnee(s.E, Q.w);
    if (T.y < 0.5) { E = ydHeat(E, y / (ltLum(L.c.rgb) / (Q.x * Q.x + L.b.w * L.b.w) * 0.8 + 1e-6)); }
    let lr = clamp(T.w / (s.dist + 1e-3), 0.02, 0.8);
    var f = (dif + f0 * 0.35) * (c / LT_PI);
    if (c0 > 0.0) { let fb = ltBrdf(n, v, s.l, dif, g.metal, f0, clamp(a + lr * 0.35, 0.04, 1.0)); f = mix(f, fb, smoothstep(0.0, 0.25, c0)); }
    acc += (f + mdif * (c / LT_PI * select(0.5, 1.0, T.y < 0.5))) * E * vis;
  }
  return acc * mix(0.6, 1.0, ao);
}
`;
