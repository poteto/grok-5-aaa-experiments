import { makePuffs } from './puff.js';
import { makeSimDust } from './bursts.js';
import { dot, sub, norm, smooth, clamp, hash, isV3 } from './util.js';
const UP = [0, 1, 0];
export const fallD = (v, t) => {
  const x = (9.81 * t) / v;
  return ((v * v) / 9.81) * (x < 10 ? Math.log(Math.cosh(x)) : x - Math.LN2);
};
export const fallV = (v, t) => v * Math.tanh((9.81 * t) / v);
export const fineDrift = (e, t) => {
  const k = t - 0.2 * (1 - Math.exp(-t / 0.2));
  return [e.fx * k + e.fw * 1.2 * (1 - Math.exp(-t / 1.2)) * (t / (t + 0.15)), e.fz * k];
};
function fromParticles(ctx, W) {
  const core = ctx.physics.core,
    kinds = core.meta?.particles?.kinds || [],
    K = kinds.indexOf('dust');
  if (K < 0 || !core.meta.particles.capacity) return [];
  const dur = core.meta.duration || 35,
    seen = new Set(),
    rel = [];
  let a = 0;
  while (a < dur && W.s0 < 1e8 && ctx.train.frontS(a) < W.s0 - 40) a += 0.5;
  const mask = ctx.physics.MASK?.particles ?? 32,
    step = 0.2;
  for (let t = Math.max(0, a - 4); t <= dur; t += step) {
    const P = core.evaluate(t, mask).particles;
    for (let i = 0, n = core.count.particles; i < n; i++) {
      const o = i * 12,
        id = P[o + 11];
      if (id < K * 1e5 || id >= (K + 1) * 1e5 || seen.has(id)) continue;
      seen.add(id);
      rel.push({
        t: t - step * 0.5,
        p: [P[o] - P[o + 4] * 0.1, P[o + 1] - P[o + 5] * 0.1, P[o + 2] - P[o + 6] * 0.1],
        w: Math.max(0.1, P[o + 7]) * 0.5 + P[o + 3],
      });
    }
  }
  if ('t' in ctx.physics) ctx.physics.t = -1;
  else ctx.physics.evaluate(0);
  return rel;
}
function cluster(rel, W) {
  for (const r of rel) {
    [r.s, r.l] = W.locate(r.p);
    r.d = W.frame(r.s).p[1] - r.p[1];
  }
  rel.sort((a, b) => a.t - b.t);
  const cl = [];
  for (const r of rel) {
    let c = cl.find(
      (c) =>
        Math.abs(c.s - r.s) < 2.6 &&
        Math.abs(c.d - r.d) < 1.6 &&
        Math.sign(c.l) === Math.sign(r.l) &&
        r.t - c.t1 < 0.7 &&
        r.t - c.t0 < 2.2,
    );
    if (!c) {
      c = { s: r.s, l: r.l, d: r.d, t0: r.t, t1: r.t, n: 0, w: 0, s0: r.s, s1: r.s, ss: 0, sl: 0, sd: 0 };
      cl.push(c);
    }
    c.n++;
    c.w += r.w;
    c.t1 = r.t;
    c.ss += r.s * r.w;
    c.sl += r.l * r.w;
    c.sd += r.d * r.w;
    c.s0 = Math.min(c.s0, r.s);
    c.s1 = Math.max(c.s1, r.s);
  }
  return cl.map((c) => ({
    t: c.t0,
    s: c.ss / c.w,
    l: c.sl / c.w,
    d: c.sd / c.w,
    w: c.w,
    n: c.n,
    span: c.s1 - c.s0,
    dur: c.t1 - c.t0,
  }));
}
function fromLoading(ctx, W) {
  const core = ctx.physics.core,
    desc = ctx.physics.desc,
    dur = desc.duration || 35,
    out = [];
  let sites = (desc.shed || [])
    .filter((s) => s.kind === 'dust' && isV3(s.position))
    .map((s) => {
      const [a, l] = W.locate(s.position);
      return { s: a, l, d: W.frame(a).p[1] - s.position[1] };
    });
  if (!sites.length) {
    for (const b of W.bents) if (b.height > 3) for (const g of [1.4, -1.4]) sites.push({ s: b.s, l: g, d: 1.2 });
    for (const sp of W.spans)
      for (let s = sp.s0 + 2; s < sp.s1 - 1; s += 3.5) sites.push({ s, l: 1.8, d: sp.depth + 1 });
  }
  for (const q of sites) {
    let sp = W.spanAt(q.s),
      ref = 0;
    const v = [];
    for (let t = 0; t < dur; t += 0.1) {
      const k = core.deckAt?.(q.s, t);
      const x = k ? Math.abs(k.dy) : 0;
      v.push(x);
      ref = Math.max(ref, x);
    }
    if (ref < 1e-4) {
      let t = 0;
      while (t < dur && ctx.train.frontS(t) < q.s + 4) t += 0.1;
      if (t < dur) out.push({ ...q, t, w: 5, n: 10, span: 1, dur: 0.5 });
      continue;
    }
    const i = v.findIndex((x) => x > ref * (sp ? 0.12 : 0.25));
    out.push({ ...q, t: i * 0.1, w: 5, n: 10, span: 1, dur: 0.5 });
  }
  return out;
}
function fromReleases(ctx, W) {
  return (ctx.physics.releases || [])
    .filter((r) => r && (!r.kind || r.kind === 'dust') && Number.isFinite(r.t) && (isV3(r.pos) || isV3(r.position)))
    .map((r) => {
      const p = Array.from(r.pos || r.position);
      let { s, lat, drop } = r;
      if (!Number.isFinite(s) || !Number.isFinite(lat)) [s, lat] = W.locate(p);
      if (!Number.isFinite(drop)) drop = W.frame(s).p[1] - p[1];
      return {
        t: r.t,
        s,
        l: lat,
        d: drop,
        w: r.amount ?? 1,
        n: 10,
        dur: r.dur ?? 0.7,
        span: 0,
        width: Number.isFinite(r.span) && r.span > 0 ? clamp(r.span, 0.2, 12) : 0,
        life0: r.life,
        where: r.where,
        staged: true,
      };
    });
}
export function makeDust(ctx, W, steam, lib) {
  let ev = fromReleases(ctx, W),
    src = 'releases',
    kept;
  if (ev.length) {
    kept = ev;
    kept.forEach((e, i) => {
      e.k = e.w0 = clamp(e.w, 0.3, 1.5);
      e.id = i;
    });
  } else {
    ev = cluster(fromParticles(ctx, W), W);
    src = 'particles';
    if (ev.length < 4) {
      ev = fromLoading(ctx, W);
      src = 'loading';
    }
    ev = ev.filter((e) => e.n >= 3 || e.w > 1.5);
    const wmax = ev.map((e) => e.w).sort((a, b) => b - a)[Math.floor(ev.length * 0.1)] || 1;
    ev.forEach((e, i) => {
      e.k = clamp(e.w / wmax, 0.3, 1.2);
      e.id = i;
    });
    kept = [];
    for (const e of ev.slice().sort((a, b) => b.k - a.k))
      if (!kept.some((o) => Math.abs(o.t - e.t) < 1.2 && Math.abs(o.s - e.s) < 1.8 && Math.abs(o.d - e.d) < 1.5))
        kept.push(e);
  }
  const deckSteam = (steam?.events || []).filter((e) => e.H.deck);
  for (const e of kept) {
    const sp = W.spanAt(e.s),
      r = (k) => hash(e.id, 40 + k);
    e.truss = e.where ? e.where === 'chord' : !!sp && e.d > sp.depth * 0.6;
    if (!e.staged) {
      if (sp && !e.truss) {
        e.d = sp.depth + 1.1;
        e.truss = true;
        e.l = Math.sign(e.l || 1) * clamp(Math.abs(e.l), 1.3, 2.2);
      }
      const hold = deckSteam.reduce((m, s) => (Math.abs(s.H.s - e.s) < 7 ? Math.max(m, s.t0 + 1.0) : m), 0);
      if (hold > e.t) e.t = Math.min(hold, e.t + 0.8);
    }
    const gx_ = e.width ? 0 : (r(8) - 0.5) * 1.2;
    const ls = Math.sign(e.l) || 1;
    e.l += ls * (e.truss ? 0.3 : 0.6);
    if (e.staged && !e.truss) e.d = Math.max(e.d, -W.deckTop + W.deckDepth);
    e.len = e.width || (e.truss ? 1.0 : 0.7) + 1.3 * r(3) + Math.min(1.5, e.span * 0.6);
    if (!e.truss) e.len = clamp(e.len * 2.4, 1.8, 3.2);
    e.streams = e.len > 2.8 ? 2 : 1;
    const at = e.s - e.len / 2 + gx_;
    const f = W.frame(at),
      X = norm([f.f[0], 0, f.f[2]]),
      Z = [-X[2], 0, X[0]];
    e.X = X;
    e.Z = Z;
    e.o = W.at(at, e.l, -e.d);
    e.inw = e.truss
      ? 0
      : -(Math.sign(dot(sub(W.at(at, e.l), W.at(at, 0)), Z)) || 1) * Math.min(1.8, Math.abs(e.l) * 0.8);
    {
      const core = ctx.physics.core,
        acc = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < 3; i++) {
        let v = null;
        try {
          v = (ctx.physics.air || core.air)?.call(
            ctx.physics.air ? ctx.physics : core,
            e.o[0],
            e.o[1] - 1.5,
            e.o[2],
            e.t + i * 0.5,
          );
        } catch (x) {
          v = null;
        }
        if (!isV3(v)) v = W.airAt([e.o[0], e.o[1] - 1.5, e.o[2]], e.t + i * 0.5, 8);
        acc[0] += v[0];
        acc[2] += v[2];
        n++;
      }
      const ax = dot(acc, X) / n,
        az = dot(acc, Z) / n,
        lim = 0.85 * Math.min(1, 4.5 / (Math.hypot(ax, az) || 1));
      e.fx = ax * lim;
      e.fz = az * lim;
      const sq = ctx.train.state(e.t).speed || 5,
        under = ctx.train.frontS(e.t) > e.s - 2 ? 1 : 0.5;
      e.fw =
        clamp(sq, -9, 9) * (e.truss ? 0.5 : 0.3) * under * Math.exp(-Math.max(0, e.d - 1) / 8) * (0.8 + 0.4 * r(9));
      e.fv = (e.truss ? 4.2 : 4.4) * (0.9 + 0.2 * r(20));
      e.fg = (e.truss ? 0.8 : 0.5) * (0.8 + 0.4 * r(21));
    }
    if (e.truss) e.k *= 0.75 + 0.4 * r(11);
    else if (!e.staged) e.k *= 1.0 + 0.2 * r(11);
    e.life = e.truss
      ? clamp((e.life0 || 3) * 1.25, 1.2, 5) * (0.85 + 0.3 * r(4))
      : clamp((e.life0 || 1.5) * 1.3, 1.1, 4);
    e.speed = (e.truss ? 8.5 : 7.5) * (0.9 + 0.2 * r(5));
    e.emit = clamp(e.dur * (e.truss ? 0.6 : 0.7), 0.35, 1.4);
    if (!e.truss) e.streams = e.k > 0.8 ? 3 : 2;
    const lead = Math.floor(r(12) * e.streams);
    e.src = [];
    let jx = e.len / 2,
      jz = 0;
    if (!e.truss) {
      const mid = W.at(at + e.len / 2, e.l, -e.d);
      let bd = 2.2;
      for (const c of W.capsNear(mid, 2, 6))
        for (const q of [c.a, c.b]) {
          const d = sub(q, mid),
            dd = Math.hypot(...d);
          if (dd < bd && Math.abs(dot(d, X)) < e.len / 2) {
            bd = dd;
            jx = e.len / 2 + dot(d, X);
            jz = clamp(dot(d, Z), -0.5, 0.3);
          }
        }
    }
    for (let i = 0; i < e.streams; i++) {
      const h = (k) => hash(e.id * 8 + i, 60 + k),
        first = i === lead;
      let x = e.len * clamp((i + 0.5 + (h(1) - 0.5) * 0.9) / e.streams, 0, 1);
      if (first && !e.truss && Math.abs(x - jx) < 1.2) x = jx;
      else if (Math.abs(x - jx) < 0.35 && !e.truss) x += x < jx ? -0.4 : 0.4;
      e.src.push([
        x,
        first && !e.truss ? jz : (h(2) - 0.5) * 0.6,
        first ? 0 : 0.08 + 0.5 * h(3),
        first ? 1.25 : 0.5 + 0.6 * h(4),
      ]);
    }
    e.room = Math.max(1, e.o[1] - W.terr(e.o[0], e.o[2]));
    e.cx = e.fx * 0.5 + e.fw * 0.3;
    e.cz = e.fz * 0.4;
    if (e.truss) {
      e.src.forEach((S, i) => {
        const h = (k) => hash(e.id * 8 + i, 80 + k);
        S[0] = e.len * (e.streams === 1 ? 0.3 + 0.4 * h(1) : 0.1 + (0.8 * (i + 0.15 + 0.7 * h(1))) / e.streams);
        S[2] = S[2] * 1.2 + (i === lead ? 0 : 0.3 + 0.5 * h(2));
        S[3] = i === lead ? 1.2 : 0.45 + 0.3 * h(3);
      });
    }
    const crowd = kept.filter((o) => o !== e && Math.abs(o.s - e.s) < 4 && Math.abs(o.t - e.t) < 1.5).length;
    e.thin = 1 / (1 + 0.2 * crowd);
    e.seed = r(6) * 10;
    e.maxH = Math.min(e.room + 1.5, (e.truss ? 7.5 : 6.5) + (e.truss ? 3.5 : 3) * r(10));
    e.maxH = Math.min(e.room + (e.truss ? 0 : 0.5), e.maxH);
    if (!e.truss)
      e.src.forEach((S, i) => {
        const h = (k) => hash(e.id * 8 + i, 82 + k);
        if (i !== lead) {
          S[0] = (e.len * (i + 0.2 + 0.6 * h(1))) / e.streams;
          S[1] = e.inw * h(2) * 0.8;
          S[2] = 0.05 + 0.35 * h(0);
          S[3] = 0.45 + 0.3 * h(3);
        } else S[3] = 0.9;
      });
  }
  kept.sort((a, b) => a.t - b.t);
  let fr0 = null;
  if (kept.length) {
    const fm = W.frame(kept.reduce((a, e) => a + e.s, 0) / kept.length),
      fx = norm([fm.f[0], 0, fm.f[2]]);
    fr0 = { o: fm.p, x: fx, y: UP, z: [-fx[2], 0, fx[0]] };
  }
  const drift = kept.length
    ? [0, 2].map((i) => kept.reduce((s, e) => s + e.X[i] * (e.fx + 0.5 * e.fw) + e.Z[i] * e.fz, 0) / kept.length)
    : null;
  const puffs = makePuffs(ctx, W, kept),
    sim = lib ? makeSimDust(ctx, W, lib, kept) : null;
  return {
    events: kept,
    src,
    drift,
    puffs,
    fixed: () => ctx.param('fx.dustfix', 1) > 0,
    emit(t, out) {
      if (ctx.param('fx.dustfix', 1) > 0)
        return sim && ctx.param('fx.simd', 1) > 0 ? sim(t, out, fr0) : puffs.emit(t, out, fr0);
      const gain = ctx.param('fx.dust', 1);
      for (const e of kept) {
        const a = t - e.t;
        if (a < 0) break;
        if (a > e.life || gain <= 0) continue;
        const fall = Math.min(e.maxH, fallD(e.speed * 1.15, a) + 0.8 + 0.45 * a * e.fv),
          P_ = (n, d) => ctx.param('fx.' + n, d),
          gr = P_('grit', 1),
          hz = P_('haze', 1);
        const dm = fineDrift(e, a).map((x) => x * 1.1),
          sp = 1 + (e.fg * a) / (1 + 0.35 * a),
          spz = 1 + (sp - 1) * 0.7,
          T = e.truss;
        const rr = Math.max(0.6, 0.55 * e.len) * (1 + (sp - 1) * 1.2),
          mx = Math.max(e.len * 0.5 + 1.4 * (1 + (sp - 1) * 1.3), 2.1 * rr) + 0.6,
          mz = Math.abs(e.inw) * 0.5 + 0.7 * spz + 1.4,
          c0 = e.len * 0.5,
          z0 = e.inw * 0.4;
        out.push({
          kind: 5,
          o: e.o,
          x: e.X,
          y: UP,
          z: e.Z,
          seed: e.seed,
          age: a,
          fr0,
          k:
            gain *
            (T
              ? (0.9 + 0.1 * e.k) * e.thin * smooth(e.life, e.life * 0.65, a)
              : 1.5 * (0.3 + 0.7 * e.k) * smooth(e.life, e.life * 0.5, a)) *
            smooth(0, 0.12, a),
          lo: [c0 + Math.min(0, dm[0]) - mx, -(fall + 0.8), z0 + Math.min(0, dm[1]) - mz],
          hi: [c0 + Math.max(0, dm[0]) + mx, 0.9, z0 + Math.max(0, dm[1]) + mz],
          A: [e.len, e.emit, e.speed, e.streams],
          B: [P_('dg', 1), e.life, T ? 0 : 1, e.maxH],
          C: [e.cx, e.cz, gr * (T ? 1.6 : 7.0), hz * (T ? 0.52 * (0.9 + 0.2 * hash(e.id, 140)) : 1.7)],
          D: [e.fx, e.fz, e.fw, e.fv],
          E: e.src[0],
          F: [...e.src.slice(1).flat(), ...new Array(4 * (3 - (e.src.length - 1))).fill(0), e.inw, e.fg, e.life, 0.4],
        });
      }
      if (out.length > 40) out.splice(0, out.length - 40);
    },
  };
}
