const nm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dt3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function quat(x, y, z) {
  const m00 = x[0],
    m11 = y[1],
    m22 = z[2],
    tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    q = [(y[2] - z[1]) * s, (z[0] - x[2]) * s, (x[1] - y[0]) * s, 0.25 / s];
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [0.25 * s, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(y[0] + x[1]) / s, 0.25 * s, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, 0.25 * s, (x[1] - y[0]) / s];
  }
  return q;
}
const xf = (M, k, p, w = 1) =>
  [0, 4, 8].map((r) => {
    const o = k * 12 + r;
    return M[o] * p[0] + M[o + 1] * p[1] + M[o + 2] * p[2] + w * M[o + 3];
  });

function synthPerch(a, act) {
  const rest = a.sample(act.start).p,
    mass = a.mass || 0.00042,
    size = 0.117 * Math.cbrt(mass / 0.00042) ** 0.6,
    f = nm(a.sample(a.landAt).fwd),
    s = nm(cr(f, [0, 1, 0]));
  const from = a.from || [rest[0] - f[0] * 0.6 + s[0] * 0.2, rest[1] + 0.3, rest[2] - f[2] * 0.6 + s[2] * 0.2],
    to = a.to || [rest[0] + f[0] * 0.6, rest[1] + 0.4, rest[2] + f[2] * 0.6];
  const height = 0.012,
    flapHz = 9.5 * Math.pow(mass / 0.00042, -0.25),
    approachAt = a.landAt - 1.3,
    goneAt = a.leaveAt + 1.3;
  return {
    meta: {
      id: a.id,
      landAt: a.landAt,
      leaveAt: a.leaveAt,
      approachAt,
      goneAt,
      from,
      to,
      mass,
      size,
      flapHz,
      height,
      rest,
      species: a.species || (mass > 0.0008 ? 'caligo' : 'papilio'),
    },
    pose(t, out) {
      const S = a.sample(t),
        c = [S.p[0], S.p[1] + height, S.p[2]];
      let p = c,
        ph = 2,
        grip = 1,
        eff = 0.15,
        X = nm([S.fwd[0], 0, S.fwd[2]]);
      const leg = (A, B, u) => {
        const e = u * u * (3 - 2 * u);
        return [
          A[0] + (B[0] - A[0]) * e,
          A[1] + (B[1] - A[1]) * e + Math.sin(u * Math.PI) * 0.06,
          A[2] + (B[2] - A[2]) * e,
        ];
      };
      if (t < a.landAt) {
        ph = t < approachAt ? 0 : 1;
        grip = 0;
        eff = 1;
        p = leg(from, c, Math.max(0, (t - approachAt) / 1.3));
      } else if (t > a.leaveAt) {
        ph = t > goneAt ? 0 : 3;
        grip = 0;
        eff = 1;
        p = leg(c, to, Math.min(1, (t - a.leaveAt) / 1.3));
      }
      let Y = ph === 2 ? nm(S.up) : [0, 1, 0];
      if (Math.hypot(...X) < 0.5) X = [1, 0, 0];
      X = nm(X.map((v, i) => v - Y[i] * dt3(X, Y)));
      out.set([...p, grip, ...quat(X, Y, cr(X, Y)), ph, eff, grip * mass * 9.81, 0]);
      return out;
    },
  };
}
function recPerch(r, act) {
  const { data, ...meta } = r,
    D = act.data;
  return {
    meta,
    pose(t, out) {
      const x = Math.min(D.n - 1, Math.max(0, (t - D.start) * D.fps)),
        f = Math.min(D.n - 2, Math.floor(x)),
        a = x - f,
        o = f * 12,
        q = o + 12;
      const same = data[o + 8] === data[q + 8];
      let d = 0;
      for (let j = 4; j < 8; j++) d += data[o + j] * data[q + j];
      for (let j = 0; j < 12; j++) {
        const v = data[q + j] * (j >= 4 && j < 8 && d < 0 ? -1 : 1);
        out[j] = same && j !== 8 ? data[o + j] + (v - data[o + j]) * a : data[o + j];
      }
      if (t < D.start && meta.landAt > D.start) out[8] = 0;
      if (t > D.end && meta.leaveAt < D.end) out[8] = 0;
      return out;
    },
  };
}

function leafFrame(act, w) {
  const set = new Set(w.bones || []),
    lo = [0, 0, 0],
    hi = [0, 0, 0],
    up = [0, 0, 0];
  let nl = 0,
    nh = 0,
    a0 = 0,
    a1 = 0;
  for (const p of act.parts) {
    if (!p.skin) continue;
    const P = p.geometry.position,
      N = p.geometry.normal;
    for (let v = 0; v < p.skin.length / 2; v++) {
      if (p.skin[v * 2] !== w.node || !set.has(p.bind[v * 3])) continue;
      const a = p.skin[v * 2 + 1];
      for (let k = 0; k < 3; k++) up[k] += N[v * 3 + k];
      if (a > 0.05 && a < 0.3) {
        nl++;
        a0 += a;
        for (let k = 0; k < 3; k++) lo[k] += P[v * 3 + k];
      } else if (a > 0.6 && a < 0.85) {
        nh++;
        a1 += a;
        for (let k = 0; k < 3; k++) hi[k] += P[v * 3 + k];
      }
    }
  }
  if (!nl || !nh) return null;
  const d = lo.map((v, k) => (hi[k] / nh - v / nl) / (a1 / nh - a0 / nl)),
    T = nm(d),
    S = nm(cr(T, nm(up)));
  return { o: lo.map((v, k) => v / nl - (d[k] * a0) / nl), d, T, S, N: cr(S, T) };
}

function heroGust(a) {
  const g = { frontSpeed: 4, rise: 0.4, fall: 0.6, ...a.metrics.gust, id: a.id || a.kind };
  const [rise, fall] = g.fall < 0.51 ? [0.3, 0.42] : [0.4, 0.6],
    l = Math.hypot(...g.dir) || 1,
    d = g.dir.map((v) => v / l),
    v = Math.min(6, Math.max(4, g.frontSpeed)),
    back = 3;
  const lead = Math.max(0, Math.min(0.5, g.start - a.start + 0.2));
  const c = a.focus.center,
    ahead = (c[0] - g.origin[0]) * d[0] + (c[1] - g.origin[1]) * d[1] + (c[2] - g.origin[2]) * d[2],
    at = g.start + ahead / g.frontSpeed + g.rise;
  return {
    turbulence: 0.3,
    ...g,
    dir: d,
    frontSpeed: v,
    origin: g.origin.map((o, i) => o - d[i] * back),
    start: at - rise - (ahead + back) / v - lead,
    rise,
    fall,
    peak: Math.min(4.6, Math.max(4.2, g.peak)),
    width: Math.max(4, g.width || 0),
    decay: 14,
    halfAngle: 1.6,
  };
}

export function joinSim(base, acts, { owns = () => ({}), wet = true, gusts = [], gain = 1 } = {}) {
  const wetActs = acts.filter((a) => a.drops?.max > 0),
    max = wetActs.reduce((s, a) => s + a.drops.max, 0),
    tmp = new Float32Array(Math.max(1, max) * 8);
  const heroDrops = {
    max,
    sample(t, out) {
      let c = 0;
      const cap = Math.min(max, out.length >> 3);
      for (const a of wetActs) {
        if (t < a.start || t > a.end || c >= cap) continue;
        const n = a.drops.sample(t, out.subarray(c * 8, cap * 8));
        for (let i = c * 8; i < (c + n) * 8; i += 8)
          if (out[i + 7] === 3 && !a.data.beadNormals) {
            out[i + 4] = 0;
            out[i + 5] = 1;
            out[i + 6] = 0;
          }
        c += n;
      }
      return c;
    },
  };
  const heroImpacts = acts
    .flatMap((a) => (a.impacts || []).map((e) => ({ ...e, act: a.id || a.kind })))
    .sort((a, b) => a.t - b.t);
  const onWater = heroImpacts.filter((e) => e.on === 'water');
  const perches = [];
  for (const a of acts) {
    if (a.data?.perches?.length) for (const r of a.data.perches) perches.push(recPerch(r, a));
    else
      for (const an of a.anchors || []) if (an.landAt >= 0 && an.leaveAt > an.landAt) perches.push(synthPerch(an, a));
  }
  const wetL = [];
  for (const a of acts)
    for (const w of a.wet || []) {
      const F = leafFrame(a, w);
      if (!F) continue;
      const M = new Float32Array(a.bones * 12);
      wetL.push({
        act: a.id || a.kind,
        bones: w.bones,
        sample: w.sample,
        frame(t) {
          const s = w.sample(t),
            u = Math.min(0.999, Math.max(0, s.along)),
            k = w.bones[Math.floor(u * w.bones.length)];
          a.pose(t, M);
          const hw = s.halfWidth ?? Math.hypot(...F.d) * 0.35;
          return {
            center: xf(
              M,
              k,
              F.o.map((v, i) => v + F.d[i] * u + F.S[i] * s.across * hw),
            ),
            normal: nm(xf(M, k, F.N, 0)),
            along: nm(xf(M, k, F.T, 0)),
            across: nm(xf(M, k, F.S, 0)),
            length: Math.hypot(...F.d),
          };
        },
      });
    }
  const bufs = acts.map((a) => new Float32Array(a.bones * 12));
  return {
    ...base,
    bodies: base.bodies,
    pose: base.pose,
    deform: base.deform,
    acts: acts.map(({ id, name, kind, start, end, focus, view, timing, metrics, list }) => ({
      id: id || kind,
      name,
      kind,
      start,
      end,
      focus,
      view,
      timing,
      metrics,
      list: !!list,
    })),
    interactions: acts
      .filter((a) => a.list)
      .map((a) => ({
        name: a.name,
        center: a.focus.center.map((v) => +v.toFixed(2)),
        radius: +a.focus.radius.toFixed(2),
        start: +a.start.toFixed(2),
        end: +a.end.toFixed(2),
      })),
    focus: [
      ...base.focus,
      ...acts.filter((a) => a.list).map((a) => ({ name: a.name, center: a.focus.center, radius: a.focus.radius })),
    ],
    gusts: [
      ...gusts,
      ...acts.filter((a) => a.metrics?.gust && !gusts.some((g) => g.id === (a.id || a.kind))).map((a) => heroGust(a)),
    ],
    anchors: acts.flatMap((a) => (a.anchors || []).map((an) => ({ ...an, act: a.id || a.kind }))),
    perches: perches.map((p) => p.meta),
    perchPose: (i, t, out = new Float32Array(12)) => perches[i].pose(t, out),
    heroDrops,
    heroImpacts,
    wet: wet ? wetL : [],
    drops: { max: (base.drops?.max || 0) + max },
    droplets(t, out) {
      let n = base.droplets(t, out.subarray(0, (base.drops?.max || 0) * 8));
      if (!max || owns().drops) return n;
      const m = Math.min(heroDrops.sample(t, tmp), (out.length >> 3) - n);
      for (let i = 0; i < m; i++, n++) {
        const o = i * 8,
          q = n * 8,
          k = tmp[o + 7];
        for (let j = 0; j < 7; j++) out[q + j] = tmp[o + j];
        out[q + 3] *= gain;
        if (k === 3) out[q + 4] = out[q + 5] = out[q + 6] = 0;
        out[q + 7] = k === 1 ? 0.8 : k === 3 ? 0.7 : 1.2;
      }
      return n;
    },
    impacts(t) {
      const r = base.impacts(t) || [];
      if (owns().impacts || !onWater.length) return r;
      const m = [];
      for (let i = onWater.length - 1; i >= 0; i--) {
        const e = onWater[i],
          age = t - e.t;
        if (age < 0) continue;
        if (age > 3.5) break;
        const big = e.strength > 0.7;
        for (let k = 0; k < (big ? 4 : 1); k++) {
          const a = age - k * 0.45;
          if (a >= 0 && a < 2.5)
            m.push({
              x: e.p[0],
              y: e.p[1],
              z: e.p[2],
              age: a,
              strength: big ? 2.2 * e.strength * (1 - k * 0.22) : e.strength,
            });
        }
      }
      return m.length ? r.concat(m).sort((a, b) => a.age - b.age) : r;
    },
    samplePoints(t, out = []) {
      acts.forEach((a, i) => {
        const M = (a.pose(t, bufs[i]), bufs[i]),
          st = Math.max(1, (a.bones / 8) | 0);
        for (let k = 0; k < a.bones; k += st) {
          const p = xf(M, k, a.focus.center);
          out.push(p[0], p[1], p[2]);
        }
      });
      return out;
    },
  };
}
