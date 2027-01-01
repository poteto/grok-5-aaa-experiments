//
//
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  ease,
  perp,
  rot,
  frameZY,
  frameYZ,
  toW,
  toL,
  dirW,
  dirL,
  quatOf,
  frameQ,
  slerp,
  mixF,
} from './math.js';

export const handsOf = (h) =>
  h == null
    ? ['L', 'R']
    : (Array.isArray(h)
        ? h
        : String(h)
            .replace(/hand|both/gi, (m) => (/both/i.test(m) ? 'LR' : ''))
            .toUpperCase()
            .split('')
      )
        .map((s) => String(s).replace(/^hand/i, '').toUpperCase())
        .filter((s) => s === 'L' || s === 'R');

/*                                                     */
export function chestPoint(J, B, c = {}) {
  const s = J.scale,
    o = c.offset || [0, 0, 0];
  return add(
    J.chest,
    dirW(J.F, [o[0] * s, ((c.lift ?? B.chestLift ?? -0.06) + o[1]) * s, ((c.chestFront ?? B.chestFront) + o[2]) * s]),
  );
}

/*                                                                                          */
export function holdFrame(J, c, spec, B, flip = false) {
  const h = spec.h,
    hs = handsOf(c.hands),
    F = J.F;
  let z = flip ? mul(F.z, -1) : F.z,
    y = F.y,
    p,
    G = null;
  if (c.frame) return c.frame(J, spec);
  if (hs.length === 2) {
    const a = J.handL,
      b = J.handR;
    p = mix(a, b, 0.5);
    //
    let ax = sub(a, b);
    if (flip) ax = mul(ax, -1);
    if (len(ax) > 0.1) {
      ax = norm(ax);
      const base = frameZY(p, z, y),
        k = c.align ?? 0.7;
      const x = norm(mix(base.x, ax, k));
      const yy = norm(perp(mix(y, cross(z, x), 0.5), x));
      const zz = norm(cross(x, yy));
      G = { p, x, y: cross(zz, x), z: zz };
    }
    G ||= frameZY(p, z, y);
    if (Array.isArray(c.grip)) G = { ...G, p: mad(G.p, dirW(G, c.grip), -1) };
    else {
      //
      const k = 1 - smooth(h[0] * 1.3, h[0] * 1.8, dist(a, b));
      if (k > 0) G = { ...G, p: mad(G.p, F.z, k * h[2] * 0.8) };
    }
  } else {
    const hand = J['hand' + (hs[0] || 'R')],
      side = hs[0] === 'L' ? 1 : -1;
    G = frameZY(hand, z, y);
    if (c.grip === 'side' || (c.grip == null && spec.kind === 'cargo')) {
      //
      const sx = flip ? -side : side;
      G = { ...G, p: toW(G, [-sx * (h[0] + (spec.grab || 0.06) + 0.02), 0, 0]) };
    } else if (Array.isArray(c.grip)) G = { ...G, p: sub(hand, dirW(G, c.grip)) };
    else G = { ...G, p: toW(G, [0, -(h[1] + 0.09), 0]) };
  }
  if (c.turn) G = turnF(G, c.turn);
  //
  const cp = chestPoint(J, B, c),
    gap = dot(sub(G.p, cp), F.z) - h[2] * 0.92;
  if (gap < 0 && c.keepOut !== false) G = { ...G, p: mad(G.p, F.z, -gap) };
  return G;
}
export function turnF(G, [rx = 0, ry = 0, rz = 0]) {
  let { x, y, z } = G;
  if (ry) {
    x = rot(x, y, ry);
    z = rot(z, y, ry);
  }
  if (rx) {
    y = rot(y, x, rx);
    z = rot(z, x, rx);
  }
  if (rz) {
    x = rot(x, z, rz);
    y = rot(y, z, rz);
  }
  return { p: G.p, x, y, z };
}

/*                                                                   */
export function chestFrame(J, c, spec, B) {
  const cp = chestPoint(J, B, c),
    z = mul(J.F.z, -1);
  let G = frameZY(mad(cp, J.F.z, spec.h[2] + (spec.pillow || 0) * 0.3), z, J.F.y);
  if (c.turn) G = turnF(G, c.turn);
  return G;
}

/* 
                                                                         
                                                                                                             
 */
export function impact({ v0, mass, depth, peak, rise = 0.16, hold = 0.3, e = 0.45, span = 4 }) {
  //
  const chi = (1.6 * (1 - e)) / e,
    g1 = lerp(0.45, 0.9, clamp(e));
  //
  const v = clamp((peak * 1.75) / rise, 0.4, 6);
  const k = mass * ((g1 * v) / peak) ** 2;
  const dt = 1 / 1200,
    n = Math.ceil(span / dt),
    D = new Float32Array(n + 1),
    Fo = new Float32Array(n + 1);
  let d = 0,
    w = v,
    peaked = false,
    tpk = 0,
    dpk = 0;
  const rest = hold * peak,
    holdF = k * rest,
    cArm = 2 * 0.55 * Math.sqrt(k * mass);
  for (let i = 0; i <= n; i++) {
    const t = i * dt;
    let f = 0;
    if (d > 0) f = k * d * Math.max(0, 1 + (chi * w) / v);
    //
    if (d > peak) f += k * 6 * (d - peak);
    D[i] = d;
    Fo[i] = f;
    if (!peaked && w <= 0 && i > 0) {
      peaked = true;
      tpk = t;
      dpk = d;
    }
    let arm = 0;
    if (peaked) {
      const on = smooth(0, 0.12, t - tpk);
      arm = on * (holdF - cArm * w * (w < 0 ? 0.55 : 1)) + (d < 0 ? -k * 1.5 * d : 0);
    }
    const a = (arm - f) / mass;
    w += a * dt;
    d += w * dt;
  }
  const at = (A, t) => {
    if (t <= 0) return 0;
    const x = Math.min(n - 1e-6, t / dt),
      i = x | 0;
    return A[i] + (A[i + 1] - A[i]) * (x - i);
  };
  return { depth: (t) => at(D, t), force: (t) => at(Fo, t), v, k, tpk, dpk, chi, rest };
}

/* 
                                                                                                             
                              
 */
export function firmImpact({ mass, peak, rise = 0.11, hold = 0.3, recover = 0.5, span = 4 }) {
  const v = (peak * Math.PI) / 2 / rise,
    k = mass * (v / peak) ** 2,
    rest = hold * peak;
  const dt = 1 / 1200,
    n = Math.ceil(span / dt),
    D = new Float32Array(n + 1),
    Fo = new Float32Array(n + 1);
  const w = 2.4 / recover;
  for (let i = 0; i <= n; i++) {
    const t = i * dt;
    if (t <= rise) {
      D[i] = peak * Math.sin(((Math.PI / 2) * t) / rise);
      Fo[i] = k * D[i];
    } else {
      const u = (t - rise) * w;
      D[i] = rest + (peak - rest) * (1 + u) * Math.exp(-u);
      Fo[i] = k * D[i];
    }
  }
  const at = (A, t) => {
    if (t <= 0) return 0;
    const x = Math.min(n - 1e-6, t / dt),
      i = x | 0;
    return A[i] + (A[i + 1] - A[i]) * (x - i);
  };
  return { depth: (t) => at(D, t), force: (t) => at(Fo, t), v, k, tpk: rise, dpk: peak, chi: 0, rest };
}

/* 
                              
                                                                                  
 */
export function bagPath(spec, spans0, crew, B, o = {}) {
  const dur = o.duration ?? 5,
    energy = o.energy ?? 1;
  const spans = spans0.map((s) => ({ ...s, t0: s.t0 ?? s.t ?? 0 })).sort((a, b) => a.t0 - b.t0);
  //
  spans.forEach((s, i) => {
    s.in =
      s.kind === 'catch' && s.touch != null && s.touch < s.t0 - 0.03
        ? Math.max(s.touch, i ? spans[i - 1].t0 + 0.05 : -1e9)
        : s.t0;
  });
  spans.forEach((s, i) => {
    s.t1 ??= spans[i + 1] ? spans[i + 1].in : Infinity;
    if (spans[i + 1]) s.t1 = Math.min(s.t1, spans[i + 1].in);
  });
  const J = (who, t) => crew.at(who, clamp(t, o.tmin ?? 0, o.tmax ?? dur));
  //
  let flip = !!spans[0]?.flip;
  spans.forEach((s, i) => {
    const prev = spans[i - 1];
    if (s.flip != null) flip = s.flip;
    else if (s.kind === 'catch') flip = true;
    else if (prev && prev.who && s.who && prev.who !== s.who) flip = !flip;
    s._flip = flip;
  });
  const events = [];
  const raw = (s, t) => {
    if (s.kind === 'stow') {
      const G = s.F || (s.F = s.matrix || frameZY(s.at, s.z || [0, 0, 1], s.y || [0, 1, 0]));
      if (!s.drift) return G;
      //
      const D = s._drift || (s._drift = driftOf(s));
      const u = Math.max(0, t - s.t0),
        x = D.at(u);
      return turnF({ ...G, p: mad(G.p, D.dir, x) }, [D.spin * u, D.spin * 0.6 * u, 0]);
    }
    if (s.kind === 'path') return s.at(t);
    if (s.kind === 'catch' && t < s.t0 && s.G0) {
      //
      const u = clamp((t - s.in) / (s.t0 - s.in)),
        G = raw(s, s.t0),
        j = J(s.who, t);
      const e = u * (1 + 0.3 * (1 - u));
      return mixF({ ...G, p: add(j.chest, s.off0), x: s.G0.x, y: s.G0.y, z: s.G0.z }, G, Math.min(1, e));
    }
    const j = J(s.who, t);
    if (s.kind === 'wear') {
      const side = s.side === 'R' ? -1 : 1,
        k = j.scale,
        off = s.offset || [0.31, -0.1, -0.02];
      return frameZY(toW(j.F, [side * off[0] * k, off[1] * k, off[2] * k]), mul(j.F.x, side), j.F.y);
    }
    if (s.kind === 'catch' && (s.against || 'chest') === 'chest') {
      let G = chestFrame(j, s, spec, B);
      //
      const hs = handsOf(s.hands);
      if (s.follow !== 0 && hs.length) {
        const m = hs.length === 2 ? mix(j.handL, j.handR, 0.5) : j['hand' + hs[0]];
        const l = toL(G, m),
          want = hs.length === 2 ? [0, 0] : [Math.sign(l[0] || 1) * spec.h[0], 0];
        const f = s.follow ?? 0.5;
        G = { ...G, p: toW(G, [clamp((l[0] - want[0]) * f, -0.1, 0.1), clamp((l[1] - want[1]) * f, -0.1, 0.08), 0]) };
      }
      if (s.after) {
        const u = ease(s.t0 + s.after.at, s.t0 + s.after.at + (s.after.over ?? 0.6), t);
        if (u > 0) G = mixF(G, holdFrame(j, { ...s, ...s.after }, spec, B, true), u);
      }
      return G;
    }
    return holdFrame(j, s, spec, B, s._flip);
  };
  const driftOf = (s) => {
    const i = spans.indexOf(s),
      prev = spans[i - 1];
    let v = [0, 0, 0];
    if (prev && prev.who) {
      const a = raw(prev, Math.max(0, s.t0 - 0.1)).p,
        b = raw(prev, s.t0).p;
      v = mul(sub(b, a), 10);
    }
    let sp = len(v);
    const dir = norm(v, s.F.z);
    sp = Math.min(sp, 0.25 * s.drift * Math.max(0.5, energy));
    const reach = 0.12,
      tHit = sp > 1e-4 ? reach / sp : Infinity;
    if (tHit < dur - s.t0) events.push({ type: 'tether', t: s.t0 + tHit });
    return { dir, spin: sp * 0.8, at: (u) => (u < tHit ? sp * u : reach - 0.3 * sp * (u - tHit)) };
  };
  //
  const findStop = (s) => {
    if (!s.who || s.t0 + 0.6 > dur) return null;
    const p0 = J(s.who, s.t0).pelvis;
    let best = 0,
      bt = null,
      vmax = 0;
    const sp = [];
    for (let t = s.t0; t <= Math.min(dur, s.t1) - 0.1; t += 1 / 30)
      sp.push([t, dist(J(s.who, t + 0.1).pelvis, J(s.who, t).pelvis) * 10]);
    for (const [t, v] of sp) {
      if (v > vmax) vmax = v;
      else if (vmax > 0.12 && t > s.t0 + 0.4 && v < vmax * 0.5 && dist(J(s.who, t).pelvis, p0) > 0.12) {
        bt = t;
        break;
      }
    }
    return bt;
  };
  //
  spans.forEach((s, i) => {
    const prev = spans[i - 1];
    s.A = raw(s, Math.max(s.t0, o.tmin ?? 0));
    if (s.in < s.t0) {
      const j = J(s.who, s.in),
        hs = handsOf(s.hands),
        m = hs.length === 2 ? mix(j.handL, j.handR, 0.5) : j['hand' + (hs[0] || 'R')];
      const G = raw(s, s.in),
        ahead = clamp(dot(sub(m, G.p), j.F.z) + (s.lead ?? 0.05), 0, 0.6);
      let p = mad(G.p, j.F.z, ahead);
      if (prev?.Z) {
        const back = dist(prev.Z.p, G.p);
        if (ahead > back * 0.8) p = mix(G.p, prev.Z.p, 0.8);
      }
      s.G0 = { ...G, p };
      s.off0 = sub(p, j.chest);
      s.A = s.G0;
      events.push({ type: 'touch', t: s.in, who: s.who });
    }
    if (isFinite(s.t1)) s.Z = raw(s, s.t1);
    if (prev && s.in - prev.t1 > 1e-3) {
      const T = s.in - prev.t1,
        P0 = prev.Z.p,
        P1 = s.A.p,
        v = mul(sub(P1, P0), 1 / T);
      let fv = v;
      if (o.guide) {
        const g0 = o.guide(prev.t1),
          g1 = o.guide(s.in);
        if (g0 && g1) fv = mul(sub(g1.p, g0.p), 1 / T);
      }
      s.flight = { t0: prev.t1, t1: s.in, T, P0, P1, v: fv, speed: len(fv), q0: quatOf(prev.Z), q1: null, spin: 0 };
      events.push(
        { type: 'release', t: prev.t1, who: prev.who },
        { type: 'flight', t: prev.t1, t1: s.in, speed: len(fv) },
      );
    }
    if (s.kind === 'catch') {
      let v0 = s.speed ?? s.flight?.speed;
      if (s.G0 && s.speed == null && !(o.guide && s.flight))
        v0 = Math.max(v0 ? v0 * 0.7 : 0, dist(s.G0.p, raw(s, s.t0).p) / (s.t0 - s.in));
      if (v0 == null) {
        const a = raw(prev || s, s.t0 - 0.1).p;
        v0 = dist(a, s.A.p) / 0.1 || 1.5;
      }
      const strain =
        (s.strain ?? spec.strain ?? 0.32) * lerp(0.55, 1, clamp(energy)) * (energy > 1 ? Math.min(1.3, energy) : 1);
      const D = spec.size[2];
      if (s.against === 'hand') {
        events.push({ type: 'contact', t: s.t0, who: s.who, speed: v0 });
        s.v0 = v0;
        s.handOnly = true;
      } else {
        if (spec.unit)
          s.hit = firmImpact({
            mass: spec.mass,
            peak: Math.min(s.give ?? strain * D, 0.08),
            rise: s.rise ?? 0.11,
            hold: s.hold ?? 0.3,
            recover: s.recover ?? 0.5,
            span: Math.max(1, dur - s.t0 + 0.5),
          });
        else
          s.hit = impact({
            v0: Math.max(0.6, v0),
            mass: spec.mass,
            depth: D,
            peak: strain * D,
            rise: s.rise ?? 0.12,
            hold: s.hold ?? 0.25,
            e: s.e ?? 0.55,
            span: Math.max(1, dur - s.t0 + 0.5),
          });
        s.v0 = v0;
        events.push(
          { type: 'contact', t: s.t0, who: s.who, speed: v0 },
          { type: 'peak', t: s.t0 + s.hit.tpk, depth: s.hit.dpk },
        );
        if (s.again === undefined) s.again = findStop(s);
        if (s.again != null) events.push({ type: 'stop', t: s.again, who: s.who });
      }
    }
  });
  const guide = o.guide; //
  //
  for (const s of spans)
    if (guide && s.hit && (s.against || 'chest') === 'chest') {
      const tq = Math.min(dur, s.t0 + 0.4),
        g = guide(tq),
        j = J(s.who, tq);
      if (g && j) {
        const gap = dot(sub(g.p, chestPoint(j, B, s)), j.F.z) - (spec.h[2] + (spec.pillow || 0) * 0.3);
        s.seat = Math.abs(gap) < 0.2 && !s.exact ? -gap : 0;
      }
    }
  const spanAt = (t) => {
    for (let i = spans.length - 1; i >= 0; i--) if (t >= spans[i].in) return spans[i];
    return spans[0];
  };
  /*                                                */
  function at(t) {
    const r = at0(t);
    if (!guide) return r;
    const g = guide(t);
    if (!g) return r;
    const sp = r.span || r.next,
      w = o.guideWeight ?? 1;
    let F = o.guideFrame && !g.loose ? { p: g.p, x: g.x, y: g.y, z: g.z } : { ...r.F, p: mix(r.F.p, g.p, w) };
    //
    if (sp?.hit && sp.seat && r.span) {
      const j = J(sp.who, t);
      F = { ...F, p: mad(F.p, j.F.z, sp.seat * smooth(sp.in, Math.max(sp.t0, sp.in + 0.1), t)) };
    }
    if (sp?.hit && r.span && o.guideFrame && !spec.unit) {
      const dt = Math.max(0, t - sp.t0);
      F = lean(
        F,
        sp,
        spec.unit ? Math.exp(-dt / 0.1) * smooth(sp.in - 0.2, sp.in, t) : Math.exp(-dt / 0.12) * Math.cos(dt * 9),
      );
    }
    return { ...r, F };
  }
  function at0(t) {
    let s = spanAt(t),
      i = spans.indexOf(s);
    const next = spans[i + 1];
    if (next && t > s.t1 && next.flight) {
      const f = next.flight,
        u = (t - f.t0) / f.T;
      //
      f.q1 ||= quatOf(next0(next));
      const F = frameQ(mix(f.P0, f.P1, u), slerp(f.q0, f.q1, u));
      return { F, span: null, next, prev: s, flying: true, depth: 0, force: 0, u };
    }
    let F = raw(s, t),
      depth = 0,
      force = 0;
    if (s.hit && t < s.t0) {
      if (s.G0) {
        F = lean(F, s, 1);
        return { F, span: s, flying: false, depth: 0, force: 0, carried: true };
      }
    }
    if (s.hit) {
      const dt = Math.max(0, t - s.t0);
      depth = s.hit.depth(dt);
      force = s.hit.force(dt);
      //
      if (s.again != null && t > s.again) {
        const w = (t - s.again) * 9,
          k = w * Math.exp(1 - w) * (s.againK ?? 0.35);
        depth += spec.unit ? k * (s.hit.dpk - s.hit.rest) * 1.2 : k * s.hit.dpk;
        force += k * s.hit.k * s.hit.dpk;
      }
      if (s.after) depth *= 1 - ease(s.t0 + s.after.at, s.t0 + s.after.at + (s.after.over ?? 0.6) * 0.6, t);
      F = lean(F, s, spec.unit ? Math.exp(-dt / 0.1) : Math.exp(-dt / 0.12) * Math.cos(dt * 9));
      if (depth < 0) {
        F = { ...F, p: mad(F.p, F.z, depth) };
        depth = 0;
      }
    }
    //
    if (next?.hit && !next.flight) {
      const k = smooth(next.in - 0.3, next.in, t);
      if (k > 0) F = lean(mixF(F, next.A, k), next, k);
    }
    //
    const prev = spans[i - 1];
    if (prev && !s.flight && s.kind !== 'catch') {
      const w = s.blend ?? 0.2,
        u = smooth(s.t0, s.t0 + w, t);
      if (u < 1) F = mixF(raw(prev, t), F, u);
    }
    return { F, span: s, flying: false, depth, force };
  }
  function lean(F, s, k) {
    const [a, b] = s.lean || (spec.unit ? [0.03, 0.04] : [0.06, 0.08]),
      e = Math.min(1.3, energy) * k;
    //
    const c = toW(F, [0, 0, spec.h[2]]),
      G = turnF(F, [a * e, b * e, 0]);
    return { ...G, p: mad(c, G.z, -spec.h[2]) };
  }
  function next0(s) {
    return s.hit ? lean(s.A, s, 1) : s.A;
  }
  return { spans, events, at, spec };
}
