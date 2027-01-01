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
  for (const c of contacts)
    c.k = c.f > 0 && fs.length > 2 ? clamp(Math.sqrt(c.f / fs[fs.length >> 1]), 0.6, 1.6) : clamp(0.55 + c.s, 0.6, 1.5);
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

export default function land(api) {
  const { P, H, S, HZ, NT, stat } = api;
  stat.ran_land = 1;
  const gain = clamp(num(P.landGain, 1), 0, 3),
    dens = clamp(num(P.landPowder, 1), 0, 3),
    rise = clamp(num(P.landRise, 1), 0.5, 1.5);
  if (!P.spray || gain <= 0) return;
  const R = api.rng(api.seed * 5303 + 303),
    W = readWorld(api),
    M = maker(api, 'land'),
    U = W.U;
  const g = (s) => clamp(R.gauss(), -2.3, 2.3) * s;
  stat.landEmit = 0;
  for (const I of W.imps) {
    const isp = Math.max(Math.hypot(...I.v), 0.5),
      hs = Math.hypot(I.v[0], I.v[2]),
      obl = clamp(hs / isp, 0, 1);
    const d = (hs > 0.2 && dir2([I.v[0], I.v[2]])) || I.launch?.d || [1, 0],
      head = Math.atan2(d[1], d[0]);
    const cr = [],
      i0 = clamp(Math.floor((I.t - 0.12) * HZ), 1, NT - 3),
      i1 = clamp(Math.ceil((I.t + 0.5) * HZ), 1, NT - 2);
    for (const pr of api.act)
      for (let i = i0; i < i1; i++) {
        const X = pr.X,
          a = i * 3;
        if (Math.abs(X[a + 3] - I.x) > 0.7 * U || Math.abs(X[a + 5] - I.z) > 0.7 * U) continue;
        if ((X[a + 4] - X[a + 1]) * HZ > -0.5) continue;
        if (X[a + 4] < H(X[a + 3], X[a + 5]) && X[a + 1] >= H(X[a], X[a + 2])) {
          cr.push({ t: i / HZ, x: X[a + 3], z: X[a + 5], g: pr.g });
          break;
        }
      }
    cr.sort((a, b) => a.t - b.t);
    let tc = I.t,
      cx = I.x,
      cz = I.z,
      ra = clamp(I.r, 0.07, 0.2 * U),
      rb = ra,
      dur = 0.16;
    if (cr.length > 12) {
      tc = clamp(cr[Math.floor(cr.length * 0.05)].t, I.t - 0.08, I.t + 0.08);
      dur = clamp(cr[Math.floor(cr.length * 0.9)].t - tc, 0.1, 0.22);
      const early = cr.filter((c) => c.t < tc + 0.2 && c.g !== 3),
        use = early.length > 8 ? early : cr.slice(0, Math.ceil(cr.length * 0.7));
      const mx = use.reduce((s, c) => s + c.x, 0) / use.length,
        mz = use.reduce((s, c) => s + c.z, 0) / use.length;
      if (Math.hypot(mx - I.x, mz - I.z) < 0.25 * U) {
        cx = mx;
        cz = mz;
      }
      const pc = (l) => l.sort((a, b) => a - b)[Math.floor(l.length * 0.92)];
      ra = clamp(pc(use.map((c) => Math.abs((c.x - cx) * d[0] + (c.z - cz) * d[1]))), 0.06 * U, 0.18 * U);
      rb = clamp(pc(use.map((c) => Math.abs(-(c.x - cx) * d[1] + (c.z - cz) * d[0]))), 0.06 * U, 0.16 * U);
    }
    const end = landEnd(api, I),
      old = (t, x, z) => t > I.t - 0.12 && t < end && Math.hypot(x - I.x, z - I.z) < 0.9 * U;
    api.keep(api.emits, (e) => !(baseEm(e) && old(e[3], e[0], e[2])));
    api.keep(api.clumps, (c) => !(c.vi < 0 && old(c.t0, c.p[0], c.p[2])));
    const eRel = I.E > 0 ? (I.E < 8 ? I.E / 8 : I.E > 30 ? I.E / 30 : 1) : clamp((isp / 2.9) ** 2, 0.5, 2);
    const str = clamp(I.s * Math.pow(clamp(eRel, 0.3, 3), 0.3), 0.6, 1.3);
    const kv = clamp(Math.pow(clamp(eRel, 0.3, 3), 0.1), 0.9, 1.1) * clamp(Math.sqrt(U), 0.8, 1.35) * rise;
    const N = (n) => Math.max(1, Math.round(n * gain * str));
    const EJ = W.eject.filter(
      (E) => E.t > I.t - 0.1 && E.t < I.t + 0.45 && Math.hypot(E.p[0] - cx, E.p[2] - cz) < 0.6 * U && E.v[1] > 0.2,
    );
    const g0 = H(cx, cz);
    const rimAt = (rel, k, extra) => {
      const a = Math.cos(rel) * (ra * k + extra),
        b = Math.sin(rel) * (rb * k + extra + 0.025 * U);
      return [cx + d[0] * a - d[1] * b, cz + d[1] * a + d[0] * b];
    };
    const top = (x, z, t) => Math.max(H(x, z), Math.min(S(x, z, t), H(x, z) + 0.08));
    const P1 = R() * 6.3,
      P2 = R() * 6.3,
      P3 = R() * 6.3,
      P4 = R() * 6.3;
    const wave = (r) => (Math.sin(3 * r + P1) + 0.6 * Math.sin(5 * r + P2) + 0.35 * Math.sin(9 * r + P3)) / 1.95;
    const lean = (r) => 0.45 * Math.sin(2 * r + P4) + 0.25 * Math.sin(4 * r + P2);
    const prof = (r) => {
      const c = Math.cos(r),
        fore = sstep(-0.1, 0.9, c);
      return { fore, env: 0.55 + 0.45 * fore + 0.12 * c * (0.5 + obl) };
    };
    const src = (span, extra, out, upw, late = 0) => {
      const u = R() * 2 - 1,
        rel = Math.sign(u) * Math.pow(Math.abs(u), 1.25) * span,
        { fore, env } = prof(rel);
      const q = Math.pow(R(), 1.4),
        w = wave(rel),
        [x, z] = rimAt(rel, 1.15, (extra + 0.03 * q) * U);
      const t = tc + l0 + Math.abs(rel) * 0.012 + q * dur * 0.75 + late;
      const a = head + rel + lean(rel) + g(0.12);
      const o = out * kv * (0.8 + 0.35 * fore) * R.range(0.85, 1.15) * (1 + 0.2 * w);
      const y = upw * kv * env * (1 + 0.35 * w) * R.range(0.9, 1.08) * (1.05 - 0.2 * q);
      const p = [x, top(x, z, t) + 0.015, z];
      let v = [Math.cos(a) * o + d[0] * hs * 0.15 * fore, y, Math.sin(a) * o + d[1] * hs * 0.15 * fore];
      if (EJ.length && R() < 0.2) {
        const E = EJ[Math.floor(R() * EJ.length)],
          eh = Math.hypot(E.v[0], E.v[2]),
          ea = Math.atan2(E.v[2], E.v[0]);
        if (eh > 0.3 && Math.cos(ea - a) > 0.7)
          v = [
            lerp(v[0], (E.v[0] / eh) * o, 0.35),
            lerp(y, clamp(E.v[1], y * 0.8, y * 1.1), 0.3),
            lerp(v[2], (E.v[2] / eh) * o, 0.35),
          ];
      }
      const lx = p[0] + v[0] * 0.25,
        lz = p[2] + v[2] * 0.25;
      return { t, p, v, fore, q, floor: Math.min(p[1] - 0.015, Math.max(H(lx, lz), g0 - 0.06) + 0.005) };
    };
    const l0 = 0.005,
      put = (t, p, v, o) => M.put(t, p, fitTail(v, o.tail, o.mode), o);
    const budget = 220 * Math.min(gain, 1.5) * str * dens;
    for (let j = 0, n = N(70); j < n; j++) {
      const s = src(j % 3 === 2 ? 2.6 : 1.7, 0.02, 1.25, 1.95);
      put(s.t, s.p, s.v, {
        spread: 0.16,
        size: 0.02,
        tail: 0.4,
        amount: 0.12,
        powder: ((budget * 0.65) / n) * R.range(0.7, 1.3) * (1.1 - 0.2 * s.q),
        mode: 3,
        floor: s.floor,
      });
    }
    for (let j = 0, n = N(130); j < n; j++) {
      const s = src(j % 4 === 3 ? 2.4 : 1.6, 0.025, 1.4, 2.0);
      put(s.t, s.p, s.v, { spread: 0.16, size: 0.015, tail: 0.3, amount: 1, powder: 0, mode: 1, floor: s.floor });
      const tb = R.range(0.06, 0.11),
        p2 = flyTo(s.p, s.v, 2.1, tb),
        v2 = flyVel(s.v, 2.1, tb);
      put(s.t + tb, p2, [v2[0] * 1.15, Math.max(v2[1] * 0.85, 0), v2[2] * 1.15], {
        spread: 0.24,
        size: 0.022,
        tail: 0.3,
        amount: 0.85 * (0.7 + 0.3 * s.fore),
        powder: j % 4 ? 0 : (budget * 0.25) / Math.ceil(n / 4),
        mode: 1,
        floor: s.floor,
      });
    }
    for (let j = 0, n = N(40); j < n; j++) {
      const s = src(1.3, 0.03, 1.7, 2.15, 0.02);
      put(s.t + R() * 0.04, s.p, s.v, { spread: 0.3, size: 0.02, tail: 0.35, amount: 0.6, mode: 1, floor: s.floor });
    }
    for (let j = 0, n = N(36); j < n; j++) {
      const s = src(1.7, 0.03, 1.5, 1.35);
      put(s.t, s.p, s.v, { spread: 0.15, size: 0.012, tail: 0.3, amount: 0.6, mode: 4, floor: s.floor });
    }
    for (let j = 0, n = N(36); j < n; j++) {
      const s = src(2.7, 0.01, 1.0, 1.1, 0.04 + R() * 0.06);
      put(s.t, [s.p[0], s.p[1] + 0.015, s.p[2]], s.v, {
        spread: 0.25,
        size: 0.02,
        tail: 0.3,
        amount: 0.5,
        powder: j % 2 ? 0 : (budget * 0.1) / (n / 2),
        mode: 0,
        floor: s.floor,
      });
    }
    stat.landEmit += M.done(
      Math.min(540 * Math.max(1, Math.min(gain, 1.3)), roomFor(api, I.t - 0.05, I.t + 0.35, W, 'land')),
    );
  }
}
