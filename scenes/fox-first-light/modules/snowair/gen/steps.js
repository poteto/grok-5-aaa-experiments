const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, u) => a + (b - a) * u;
const sstep = (a, b, x) => {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const num = (x, d) => (typeof x === 'number' && isFinite(x) ? x : d);
const vec = (v) => {
  if (!v) return null;
  const o = v.length >= 3 ? [+v[0], +v[1], +v[2]] : [+v.x, +v.y, +v.z];
  return isFinite(o[0] + o[1] + o[2]) ? o : null;
};
const dir2 = (d) => {
  if (!d || typeof d !== 'object') return null;
  const a = d.length === 2 ? [+d[0], +d[1]] : d.length >= 3 ? [+d[0], +d[2]] : [+d.x, +(d.z ?? d.y)];
  const l = Math.hypot(a[0], a[1]);
  return l > 1e-4 ? [a[0] / l, a[1] / l] : null;
};
const flyTo = (p, v, k, t) => {
  const e = (1 - Math.exp(-k * t)) / k,
    g = -9.81 / k;
  return [p[0] + v[0] * e, p[1] + g * t + (v[1] - g) * e, p[2] + v[2] * e];
};
const flyVel = (v, k, t) => {
  const e = Math.exp(-k * t),
    g = -9.81 / k;
  return [v[0] * e, g + (v[1] - g) * e, v[2] * e];
};
const aim = (a, el, s) => [Math.cos(a) * Math.cos(el) * s, Math.sin(el) * s, Math.sin(a) * Math.cos(el) * s];

const fitTail = (v, tail, mode) => {
  const m = (1.06 - 0.5 * tail) * (mode === 1 ? 1.1 : 1);
  return [v[0] / m, v[1] / m, v[2] / m];
};

function readWorld(api) {
  const { fox, events, H, HZ, NT, sc, duration } = api;
  const U = clamp(sc / 0.76, 0.5, 3);
  const has = (l) => Array.isArray(l) && l.length > 0;
  let imps = (has(events?.impacts) ? events.impacts : api.imp ? [api.imp] : [])
    .map((I) => {
      const p = vec(I?.position ?? I?.pos);
      if (!I || !isFinite(I.t) || !p) return null;
      return {
        t: +I.t,
        x: p[0],
        z: p[2],
        v: vec(I.velocity ?? I.vel),
        s: num(I.strength, 1),
        E: num(I.energy, -1),
        r: num(I.radius, 0.13 * U),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.t - b.t);
  imps = imps.filter((I, i) => i === 0 || I.t - imps[i - 1].t > 0.4).slice(0, 4);
  const raw = has(events?.contacts)
    ? events.contacts
    : (fox.contactEvents || []).filter((e) => (e.kind ?? 'paw') === 'paw');
  const contacts = raw
    .filter(
      (e) =>
        e &&
        isFinite(e.t0 + e.t1 + e.x + e.z) &&
        (!e.kind || e.kind === 'paw' || e.kind === 'foot') &&
        !(typeof e.leg === 'string' && /tail|nose|body|head|impact/i.test(e.leg)),
    )
    .map((e) => ({
      leg: e.leg,
      t0: +e.t0,
      t1: +e.t1,
      x: +e.x,
      z: +e.z,
      r: clamp(num(e.radius, 0.03 * U), 0.01, 0.12),
      depth: num(e.depth, 0.035 * U),
      d: dir2(e.dir),
      s: num(e.strength, 0.5),
      f: num(e.force, -1),
      slide: e.path?.length > 1,
    }))
    .sort((a, b) => a.t1 - b.t1);
  const fs = contacts
    .map((c) => c.f)
    .filter((f) => f > 0)
    .sort((a, b) => a - b);
  for (const c of contacts) c.k = clamp(0.55 + c.s, 0.6, 1.5);
  const eject = has(events?.eject)
    ? events.eject
        .map((e) => ({
          t: +e?.t,
          p: vec(e?.pos ?? e?.position),
          v: vec(e?.vel ?? e?.velocity),
          m: num(e?.mass, -1),
          r: num(e?.radius, 0.01),
          n: num(e?.count, 1),
          kind: e?.kind,
        }))
        .filter((e) => isFinite(e.t) && e.p && e.v)
    : [];
  const D = api.D,
    feet = [];
  const low = api.act.filter((p) => p.g === 3).sort((a, b) => D[a.v * 20 + 1] - D[b.v * 20 + 1]);
  for (const p of low) {
    const q = api.g3(p.v, 0);
    if (q[1] > api.ymin + 0.05 * sc) break;
    if (feet.length < 4 && !feet.some((f) => Math.hypot(f.q[0] - q[0], f.q[2] - q[2]) < 0.07 * sc))
      feet.push({ q, X: p.X });
  }
  const fi = (t) => clamp(Math.round(t * HZ), 1, Math.max(1, NT - 2));
  const at = (f, i) => api.at(f.X, clamp(i, 0, NT - 1)),
    vel = (f, i) => api.velAt(f.X, clamp(i, 1, Math.max(1, NT - 2)));
  const footNear = (x, z, t) => {
    let b = null,
      bd = 0.12 * U;
    for (const f of feet) {
      const p = at(f, fi(t)),
        d = Math.hypot(p[0] - x, p[2] - z);
      if (d < bd) {
        bd = d;
        b = f;
      }
    }
    return b;
  };
  const ev = (t) => (fox.evaluate ? fox.evaluate(clamp(t, 0, duration)) : null) || {};
  const e0 = ev(0),
    hasCom = !!vec(e0.com || e0.root);
  const com = (t) => {
    if (hasCom) {
      const e = ev(t);
      return vec(e.com || e.root) || [0, 0, 0];
    }
    const o = [0, 0, 0];
    for (const f of feet) {
      const p = at(f, fi(t));
      o[0] += p[0] / feet.length;
      o[1] += p[1] / feet.length;
      o[2] += p[2] / feet.length;
    }
    return o;
  };
  const bvel = (t) => {
    if (e0.velocity) {
      const v = vec(ev(t).velocity);
      if (v) return v;
    }
    const a = com(t - 0.03),
      b = com(t + 0.03);
    return [(b[0] - a[0]) / 0.06, (b[1] - a[1]) / 0.06, (b[2] - a[2]) / 0.06];
  };
  for (const I of imps) {
    if (!I.v || Math.hypot(...I.v) < 0.1) {
      const v = bvel(I.t - 0.02);
      I.v = Math.hypot(...v) > 0.3 ? v : [1, -2.5, 0];
    }
  }
  for (const I of imps) {
    I.launch = null;
    let tp = -1,
      vp = 0;
    for (let t = Math.max(0.02, I.t - 1.8); t < I.t - 0.12; t += 1 / 120) {
      const v = bvel(t)[1];
      if (v > vp) {
        vp = v;
        tp = t;
      }
    }
    if (tp < 0) continue;
    let top = com(tp)[1],
      ta = tp;
    for (let t = tp; t < I.t; t += 1 / 60) {
      const y = com(t)[1];
      if (y > top) {
        top = y;
        ta = t;
      }
    }
    let t0 = tp;
    while (t0 > tp - 0.4 && t0 > 0 && bvel(t0)[1] > 0.15 * vp) t0 -= 1 / 120;
    const c0 = com(t0),
      rise = top - c0[1];
    if (vp < 0.8 * Math.sqrt(U) || rise < 0.15 * U) continue;
    const d = dir2([I.x - c0[0], I.z - c0[2]]) || dir2([I.v[0], I.v[2]]) || dir2(vec(ev(tp).fwd)) || [1, 0];
    I.launch = { t: tp, t0, top: ta, v: vp, rise, d, c: com(tp) };
  }
  const prey =
    typeof fox.prey?.at === 'function'
      ? (t) => {
          if (t < 0 || t > duration) return null;
          const o = fox.prey.at(t),
            p = o && vec(o.p);
          if (!p) return null;
          const d = vec(o.d),
            l = d ? Math.hypot(...d) : 0;
          return {
            p,
            d: l > 1e-4 ? d.map((x) => x / l) : [1, 0, 0],
            v: vec(o.v),
            held: o.held === undefined || (o.held && +o.held !== 0),
          };
        }
      : null;
  for (const I of imps) {
    let end = Math.max(I.t + 1.2, api.dig && Math.abs(I.t - api.tImp) < 0.3 ? api.dig.z + 0.15 : I.t + 2),
      last = -1,
      out = -1;
    const nx = imps[imps.indexOf(I) + 1];
    for (let t = I.t; t < Math.min(duration, I.t + 6, nx ? diveStart(nx) : 1e9); t += 0.05) {
      const e = ev(t),
        h = vec(e.nose) || vec(e.head);
      if (h && last > -2) {
        if (h[1] < H(h[0], h[2]) + 0.01 * U && (last >= 0 || t < I.t + 0.8)) last = t;
        else if (last >= 0 && t - last > 0.3) {
          end = Math.max(end, last + 0.4);
          last = -2;
        }
      }
      const q = prey && out < 0 ? prey(t) : null;
      if (q && q.held && q.p[1] > H(q.p[0], q.p[2])) {
        out = t;
        end = Math.max(end, t + 0.5);
      }
      if ((last === -2 || (last === -1 && t > I.t + 0.8)) && (!prey || out >= 0)) break;
    }
    if (last >= 0) end = Math.max(end, last + 0.4);
    I.end = end;
  }
  const diveEnd = (I) => I.end;
  const diveStart = (I) => (I.launch ? Math.min(I.launch.t0, I.launch.t - 0.25) - 0.05 : I.t - 0.7);
  return { U, imps, contacts, eject, feet, fi, at, vel, footNear, com, bvel, diveStart, diveEnd, H, prey };
}

const baseEm = (e) => !e[13] && !e.ownGen;

function roomFor(api, a, b, W, self) {
  const pending = [].concat(api.P.gens || []).filter((n) => n !== self && !api.stat['ran_' + n]);
  const res = { takeoff: 230, land: 540 };
  let extra = 0;
  const skip = [];
  for (const I of W.imps) {
    if (I.launch && pending.includes('takeoff') && num(api.P.takeoffGain, 1) > 0) {
      const t = I.launch.t;
      skip.push([t - 0.35, Math.min(t + 0.3, I.t - 0.12)]);
      if (t - 0.1 < b + 1.05 && t + 0.5 > a - 1.05) extra += res.takeoff;
    }
    if (pending.includes('land') && num(api.P.landGain, 1) > 0) {
      const u = landEnd(api, I);
      skip.push([I.t - 0.12, u]);
      if (I.t - 0.1 < b + 1.05 && I.t + 0.3 > a - 1.05) extra += res.land;
    }
  }
  const ts = api.emits
    .filter((e) => e[3] > a - 1.05 && e[3] < b + 1.05 && !(baseEm(e) && skip.some((s) => e[3] > s[0] && e[3] < s[1])))
    .map((e) => e[3])
    .sort((x, y) => x - y);
  let worst = 0,
    lo = 0,
    hi = 0;
  for (let t = a; t <= b + 1.05; t += 0.05) {
    while (hi < ts.length && ts[hi] <= t) hi++;
    while (lo < hi && ts[lo] < t - 1.05) lo++;
    worst = Math.max(worst, hi - lo);
  }
  return Math.max(0, num(api.P.liveCap, 1060) - worst - extra);
}
function landEnd(api, I) {
  return Math.min(I.t + 0.6, api.dig && Math.abs(I.t - api.tImp) < 0.3 ? Math.max(I.t + 0.35, api.dig.a - 0.15) : 1e9);
}
function maker(api, name) {
  const out = [];
  return {
    out,
    put(t, p, v, o) {
      if (isFinite(t + p[0] + p[1] + p[2] + v[0] + v[1] + v[2]))
        out.push([
          p[0],
          p[1],
          p[2],
          t,
          v[0],
          v[1],
          v[2],
          o.spread,
          o.size,
          o.tail,
          clamp(o.amount, 0, 1),
          clamp(o.powder || 0, 0, 8),
          o.floor,
          o.mode,
        ]);
    },
    done(limit = 1e9) {
      const n = out.length,
        f = Math.min(1, limit / Math.max(n, 1));
      let c = 0;
      for (let i = 0; i < n; i++)
        if (f >= 1 || Math.floor((i + 1) * f) > Math.floor(i * f)) {
          const e = out[i];
          e[11] = Math.min(8, e[11] / Math.max(f, 0.6));
          e.ownGen = name;
          api.emits.push(e);
          c++;
        }
      out.length = 0;
      return c;
    },
  };
}

function preyTrickle(api, W) {
  const { P, H, S, HZ, stat } = api,
    gain = clamp(num(P.preyGain, 1), 0, 3);
  if (!W.prey || gain <= 0) return;
  const R = api.rng(api.seed * 6841 + 404),
    M = maker(api, 'steps'),
    U = W.U,
    g = (s) => clamp(R.gauss(), -2.3, 2.3) * s;
  const L = 0.05 * U;
  const surf = (p, t) => H(p[0], p[2]) + clamp(S(p[0], p[2], t) - H(p[0], p[2]), -0.25 * U, 0.04 * U);
  stat.preyEmit = 0;
  let under = false,
    found = 0;
  for (let i = 0; i < api.NT && found < 3; i += 2) {
    const q = W.prey(i / HZ);
    if (!q) {
      under = false;
      continue;
    }
    const h = q.p[1] - surf(q.p, i / HZ);
    if (h < -0.005 * U) {
      under = true;
      continue;
    }
    if (!under || h < 0.005 * U) continue;
    under = false;
    const soon = q.held ? q : W.prey(i / HZ + 0.1);
    if (!soon || !soon.held) continue;
    found++;
    const t0 = Math.max(0, i / HZ - 0.05),
      span = R.range(0.55, 0.75);
    const vAt = (t) => {
      const a = W.prey(t - 0.02),
        b = W.prey(t + 0.02),
        w = W.prey(t)?.v || (a && b ? b.p.map((x, k) => (x - a.p[k]) / 0.04) : [0, 0, 0]),
        l = Math.hypot(...w);
      return l > 2.5 ? w.map((x) => (x * 2.5) / l) : w;
    };
    let t = t0,
      n = 0;
    const maxN = Math.round(22 * gain);
    while (t < t0 + span && n < maxN) {
      const u = (t - t0) / span,
        o = W.prey(t);
      if (!o) break;
      const burst = 1 + (R() < 0.6 - 0.4 * u ? 1 : 0) + (u < 0.3 && R() < 0.4 ? 1 : 0),
        along = R.range(-1, 0.8);
      for (let j = 0; j < burst && n < maxN; j++, n++) {
        const tj = t + j * R.range(0.005, 0.02),
          c = W.prey(tj) || o,
          gy = surf(c.p, tj);
        const p = [0, 1, 2].map((k) => c.p[k] + c.d[k] * L * clamp(along + g(0.15), -1, 1) + g(0.006 * U));
        p[1] = Math.max(p[1] - R.range(0.006, 0.016) * U, gy + 0.01);
        const w = vAt(tj),
          k = R.range(0.4, 0.8),
          crumb = R() < 0.55,
          tail = crumb ? 0.15 : 0.3;
        const v = [w[0] * k + g(0.08), w[1] * k + R.range(-0.15, 0.15), w[2] * k + g(0.08)];
        const floor = Math.min(gy, p[1] - 0.02) - 0.03;
        M.put(
          tj,
          p,
          fitTail(v, tail, 4),
          crumb
            ? {
                spread: 0.04,
                size: R.range(0.003, 0.005),
                tail,
                amount: R.range(0.3, 0.6) * (1 - 0.5 * u),
                mode: 4,
                floor,
              }
            : {
                spread: 0.08,
                size: 0.01 * U,
                tail,
                amount: R.range(0.4, 0.7) * (1 - 0.5 * u),
                mode: n % 2 ? 0 : 4,
                floor,
              },
        );
      }
      t += ((0.035 + 0.11 * u) * R.range(0.5, 1.6)) / Math.max(gain, 0.3);
    }
    stat.preyEmit += M.done(Math.min(40, roomFor(api, t0, t0 + span, W, 'steps')));
  }
}

export default function steps(api) {
  api.stat.ran_steps = 1;
  if (!api.P.spray) return;
  const W = readWorld(api);
  footsteps(api, W);
  preyTrickle(api, W);
}

function footsteps(api, W) {
  const { P, H, S, HZ, NT, stat } = api;
  const gain = clamp(num(P.stepGain, 1), 0, 4);
  if (gain <= 0) return;
  const R = api.rng(api.seed * 2741 + 101),
    M = maker(api, 'steps'),
    U = W.U;
  const { contacts, imps, at, vel, fi } = W;
  const inDive = (t) => imps.some((I) => t > W.diveStart(I) && t < W.diveEnd(I)) || api.inDig(t);
  const g = (s) => clamp(R.gauss(), -2.3, 2.3) * s;
  let list = contacts;
  if (!list.length)
    for (const [n, f] of W.feet.entries()) {
      let a = -1;
      for (let i = 1; i < NT - 1; i++) {
        const v = vel(f, i),
          still = Math.hypot(...v) < 0.25;
        if (still && a < 0) a = i;
        if (!still && a >= 0) {
          if (i - a > 5) {
            const p = at(f, i - 2);
            list.push({
              leg: n,
              t0: a / HZ,
              t1: i / HZ,
              x: p[0],
              z: p[2],
              r: 0.03 * U,
              depth: Math.max(0.02, H(p[0], p[2]) - p[1]),
              d: null,
              s: 0.5,
              k: 1,
            });
          }
          a = -1;
        }
      }
    }
  let nSteps = 0;
  const used = new Set();
  const todo = list.filter(
    (c) => c.t1 > -0.3 && c.t1 < api.duration - 0.05 && !c.slide && !inDive(c.t1) && !inDive(c.t1 + 0.3),
  );
  const dense = todo.map((c, i) => {
    let n = 0;
    for (let j = i; j >= 0 && todo[j].t1 > c.t1 - 1.05; j--) n++;
    return n;
  });
  const nearSpot = (t, x, z) =>
    !inDive(t) && todo.some((c) => t > c.t1 - 0.12 && t < c.t1 + 0.5 && Math.hypot(x - c.x, z - c.z) < 0.6 * U);
  api.keep(api.emits, (e) => !(baseEm(e) && nearSpot(e[3], e[0], e[2])));
  todo.forEach((c, ci) => {
    const f = W.footNear(c.x, c.z, c.t1 - 0.04);
    const next = contacts.find((o) => o !== c && o.leg != null && o.leg === c.leg && o.t0 >= c.t1 - 0.01);
    let swing = next ? next.t0 - c.t1 : 0.4;
    const i0 = fi(c.t1);
    if (!next && f) {
      let i = i0 + 6;
      while (i < i0 + 0.9 * HZ && i < NT - 2 && Math.hypot(...vel(f, i)) > 0.25) i++;
      swing = (i - i0) / HZ;
    }
    swing = clamp(swing, 0.15, 0.8);
    const bv = W.bvel(c.t1 + swing * 0.4),
      bs = Math.hypot(bv[0], bv[2]);
    const plant = f ? at(f, fi(c.t1 - 0.04)) : [c.x, H(c.x, c.z) - c.depth, c.z];
    const endP = next ? [next.x, 0, next.z] : f ? at(f, fi(c.t1 + swing)) : [c.x + bv[0] * 0.8, 0, c.z + bv[2] * 0.8];
    let stride = Math.hypot(endP[0] - plant[0], endP[2] - plant[2]);
    if (next && stride < 0.04 * U) return;
    const d = (stride > 0.05 * U && dir2([endP[0] - plant[0], endP[2] - plant[2]])) ||
      (bs > 0.15 && dir2([bv[0], bv[2]])) ||
      c.d || [1, 0];
    const paw = (t) => {
      if (f) return at(f, fi(t));
      const u = clamp((t - c.t1) / swing, 0, 1),
        x = lerp(c.x, endP[0], sstep(0, 1, u)),
        z = lerp(c.z, endP[2], sstep(0, 1, u));
      return [x, H(x, z) - c.depth + (c.depth + 0.03 * U) * Math.sin(Math.PI * u), z];
    };
    const pv = (t) =>
      f
        ? vel(f, fi(t))
        : (() => {
            const a = paw(t - 0.02),
              b = paw(t + 0.02);
            return [(b[0] - a[0]) / 0.04, (b[1] - a[1]) / 0.04, (b[2] - a[2]) / 0.04];
          })();
    let up = 0,
      top = 0;
    for (let t = c.t1; t < c.t1 + swing; t += 0.02) {
      const p = paw(t);
      top = Math.max(top, p[1] - plant[1]);
      if (t < c.t1 + 0.2) up = Math.max(up, pv(t)[1]);
    }
    if (top < 0.015 * U && stride < 0.1 * U) return;
    const ground = (x, z, t) => H(x, z) + clamp(S(x, z, t) - H(x, z), -0.02 * U, 0.03 * U);
    const side = [-d[1], d[0]];
    const sp = (0.7 * bs + (0.15 * stride) / swing) / Math.sqrt(U);
    const e = sstep(0.35, 1.5, sp),
      run = sstep(0.7, 1.4, sp);
    const depthK = clamp(0.6 + c.depth / (0.1 * U), 0.7, 1.4),
      liftK = clamp(top / (0.07 * U), 0.45, 1.1),
      var_ = R.range(0.7, 1.25);
    const load =
      gain * depthK * liftK * var_ * clamp(0.4 + 0.6 * c.k, 0.8, 1.25) * Math.min(1, 9 / Math.max(dense[ci], 1));
    const az = Math.atan2(d[1], d[0]);
    const floorAt = (p, v, t) =>
      Math.min(ground(p[0], p[2], t), ground(p[0] + v[0] * 0.2, p[2] + v[2] * 0.2, t)) - 0.025 * U;
    const share = lerp(0.5, 0.65, e);
    nSteps++;
    let tc = c.t1;
    while (tc < c.t1 + swing * 0.5 && paw(tc)[1] < plant[1] + top * 0.6) tc += 1 / HZ;
    tc = Math.max(tc, c.t1 + 0.03);
    const span = Math.min(swing * (0.7 - 0.2 * e), 0.28);
    const nC = Math.floor((5.5 + 2 * e) * load + R());
    let pulse = R() * 0.2;
    for (let j = 0; j < nC; j++) {
      if (j % 2 === 0 || R() < 0.35) pulse = Math.pow(R(), 1.3);
      const u = clamp(pulse + R() * 0.12, 0, 1),
        t = tc - 0.02 + u * span,
        p = paw(t),
        w = pv(t),
        gy = ground(p[0], p[2], t);
      const a = R() * 6.283,
        rr = c.r * R.range(0.6, 1.15),
        hin = R.range(0.03, 0.075) * U;
      const q = [p[0] + Math.cos(a) * rr, Math.max(p[1] + hin, gy + 0.012 * U), p[2] + Math.sin(a) * rr];
      const sunk = clamp((gy + 0.012 - (p[1] + hin)) / 0.03, 0, 1);
      const carry = R.range(0.25, 0.6) * lerp(1, 0.65, e),
        ws = Math.hypot(w[0], w[2]),
        lim = Math.min(1, 2.2 / Math.max(ws, 0.1));
      const v = [
        w[0] * lim * carry + Math.cos(a) * 0.12 + g(0.06),
        R.range(0.05, 0.4) + 0.25 * sunk + 0.2 * e * R() + Math.max(0, w[1]) * 0.3,
        w[2] * lim * carry + Math.sin(a) * 0.12 + g(0.06),
      ];
      const crumb = R() < 0.7,
        tail = R.range(0.08, 0.2);
      M.put(
        t,
        q,
        fitTail(v, tail, 4),
        crumb
          ? {
              spread: 0.04 + 0.03 * e,
              size: R.range(0.0035, 0.0055) * (1 + 0.3 * e),
              tail,
              amount: share * R.range(0.5, 1.0) * (1 - 0.4 * u) * Math.min(1, 0.5 + gain * 0.5),
              mode: 4,
              floor: floorAt(q, v, t),
            }
          : { spread: 0.09 + 0.08 * e, size: 0.01, tail: 0.3, amount: share * 0.8, mode: 4, floor: floorAt(q, v, t) },
      );
    }
    const lp = paw(tc + 0.02),
      lw = pv(tc + 0.04);
    const nF = Math.floor((2.5 + 1.5 * e) * load + R());
    const fa = az + g(0.35),
      fv = clamp(Math.hypot(lw[0], lw[2]) * 0.4, 0.35, 1.3) * lerp(0.9, 1.15, e);
    for (let j = 0; j < nF; j++) {
      const t = tc + R() * 0.05,
        off = g(c.r * 0.5);
      const x = lp[0] + d[0] * c.r * 1.2 + side[0] * off,
        z = lp[2] + d[1] * c.r * 1.2 + side[1] * off;
      const tail = R.range(0.15, 0.3),
        mode = j % 3 === 2 ? 0 : 4;
      const v = aim(
        fa + g(0.25),
        R.range(0.75, 1.15),
        Math.hypot(fv * R.range(0.6, 1.1), lerp(0.75, 1.1, e) * R.range(0.8, 1.15) + Math.min(up, 1.2) * 0.15),
      );
      const q = [x, ground(x, z, t) + 0.008, z];
      M.put(t, q, fitTail(v, tail, mode), {
        spread: 0.05 + 0.1 * e,
        size: mode === 4 ? 0.004 : 0.009,
        tail,
        amount: share * (mode === 4 ? 0.8 : 1),
        powder: mode === 0 && e > 0.2 ? 0.9 * e : 0,
        mode: mode === 0 ? 3 : 4,
        floor: floorAt(q, v, t),
      });
    }
    const nB = Math.floor(5 * run * load + R() * run);
    const ba = az + Math.PI + g(0.25);
    for (let j = 0; j < nB; j++) {
      const t = c.t1 + R.range(-0.01, 0.06),
        a = ba + g(0.35),
        x = c.x + Math.cos(a) * c.r,
        z = c.z + Math.sin(a) * c.r;
      const v = aim(a, R.range(0.6, 1.05), (0.8 + 0.4 * Math.min(sp, 2.4)) * R.range(0.6, 1.1)),
        q = [x, ground(x, z, t) + 0.008, z];
      const crumb = j % 2 === 0,
        tail = 0.25;
      M.put(
        t,
        q,
        fitTail(v, tail, 3),
        crumb
          ? { spread: 0.06, size: 0.0045, tail, amount: 0.6, mode: 4, floor: floorAt(q, v, t) }
          : {
              spread: 0.2,
              size: 0.011,
              tail: 0.3,
              amount: 0.8,
              powder: j === 1 || j === 5 ? 1.1 * run : 0,
              mode: 3,
              floor: floorAt(q, v, t),
            },
      );
    }
    if (next && run > 0.3 && next.t0 < api.duration)
      for (let j = 0, n = Math.floor(3 * run * load + R()); j < n; j++) {
        const a = az + (j % 2 ? 1 : -1) * R.range(0.3, 1.3),
          x = next.x + Math.cos(a) * c.r * 1.2,
          z = next.z + Math.sin(a) * c.r * 1.2;
        const v = aim(a, R.range(0.5, 0.9), R.range(0.7, 1.1) * (0.6 + 0.3 * Math.min(sp, 2.4))),
          q = [x, ground(x, z, next.t0) + 0.008, z];
        M.put(next.t0 + R() * 0.04, q, fitTail(v, 0.3, 3), {
          spread: 0.15,
          size: 0.009,
          tail: 0.3,
          amount: 0.6,
          powder: j ? 0 : 0.7 * run,
          mode: 3,
          floor: floorAt(q, v, next.t0),
        });
      }
    let nE = 0;
    for (const E of W.eject) {
      if (nE >= 4) break;
      if (
        used.has(E) ||
        Math.abs(E.t - c.t1 - 0.08) > 0.2 ||
        Math.hypot(E.p[0] - c.x, E.p[2] - c.z) > 0.3 * U ||
        inDive(E.t)
      )
        continue;
      used.add(E);
      const s = Math.hypot(...E.v),
        k = Math.min(1, 2.5 / Math.max(s, 0.1)),
        v = [E.v[0] * k, Math.max(0.3, E.v[1] * k), E.v[2] * k];
      const q = [E.p[0], Math.max(E.p[1], ground(E.p[0], E.p[2], E.t) + 0.008), E.p[2]];
      M.put(E.t, q, fitTail(v, 0.2, 4), {
        spread: 0.06,
        size: clamp(E.r * 0.5, 0.003, 0.008),
        tail: 0.2,
        amount: clamp(0.3 + E.n / 80, 0.3, 0.9) * Math.min(1, gain),
        mode: 4,
        floor: floorAt(q, v, E.t),
      });
      nE++;
    }
  });
  M.out.sort((a, b) => a[3] - b[3]);
  const other = api.emits.map((e) => e[3]).sort((a, b) => a - b),
    lb = (x) => {
      let a = 0,
        b = other.length;
      while (a < b) {
        const m = (a + b) >> 1;
        other[m] < x ? (a = m + 1) : (b = m);
      }
      return a;
    };
  const kept = [];
  let lo = 0;
  const cap = num(P.liveCap, 1060);
  for (const e of M.out) {
    while (lo < kept.length && kept[lo][3] < e[3] - 1.05) lo++;
    if (
      kept.length - lo < 320 &&
      kept.length - lo + Math.max(lb(e[3]) - lb(e[3] - 1.05), lb(e[3] + 1.05) - lb(e[3])) < cap
    )
      kept.push(e);
  }
  M.out.length = 0;
  for (const e of kept) M.out.push(e);
  stat.stepCount = nSteps;
  stat.stepEmit = M.done();
}
