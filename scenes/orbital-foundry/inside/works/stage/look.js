import { L } from './layout.js';
import { giStage } from '../../lighting/gi/in-a/stage.js';
import {
  add,
  sub,
  mul,
  mix,
  len,
  norm,
  cross,
  ss,
  rot,
  perp,
  dirAE,
  inside,
  keys,
  centre,
  cover,
  overEarth,
  outline,
  fit,
  hidden,
  facing,
  dot,
  beamOn,
  seen,
  covered,
  sunlit,
  escapes,
  wallAt,
  reads,
  cradlePts,
  seating,
  qrot,
} from './rig.js';
const off = (p, d) => p.map((v, i) => v + d[i]);
const door = [0, (L.door.y0 + L.door.y1) / 2, L.ship.r];
const seat = L.deployer?.seat || [-0.5, 2.0, 2.05],
  subj = off(seat, [-0.3, 0.4, 0]);
const mid = (L.ship.base + L.ship.tip) / 2;

export const EARTH = dirAE(86, -42);
const E = { dir: EARTH, cover: 0.38, land: 0.3, seed: 5, clock: true, sunEl: 30 };

function patch(sun) {
  const s = norm(sun),
    R = (L.bay.stowage ?? 3.4) + 0.3;
  let p = [0, door[1], L.bay.r];
  for (let i = 0; i < 300; i++) {
    const q = add(p, s, -0.05);
    if (q[1] < L.bay.y0 + 0.1 || q[1] > L.bay.y1 - 0.1 || (Math.hypot(q[0], q[2]) > R && i > 40)) break;
    p = q;
  }
  return p;
}
const P = patch(L.sun);

const INSIDE = [
  {
    position: [1.0, door[1] - 0.4, 4.9],
    target: [-0.5, door[1] + 1, 0],
    cone: 1.25,
    color: [1.4, 1.8, 2.5],
    range: 14,
    radius: 1.0,
  },
];

const IN_LOOK = {
  ind: 2.0,
  sunGain: 1.4,
  contrast: 1.15,
  occ: 1.0,
  occR: 4,
  calm: 0.25,
  tone: 0.8,
  planet: 0.3,
  lampK: 1,
  shape: 0,
  form: 0.8,
  dirK: 0.15,
  sharp: 8,
  specSky: 1.4,
  specBounce: 1,
  glint: 0.3,
  surround: 0.08,
  iso: 0.3,
  aoRad: 0.25,
  aoN: 6,
};

const IN = { dom: [0, 0, 0], lit: 0.5 };
const val = (v, u) => (Array.isArray(v) && typeof v[0] === 'number' && v.length === 2 ? v[0] + (v[1] - v[0]) * u : v);
const upOf = (c) =>
  c.up === 'earth' ? mul(EARTH, -1) : c.tilt != null ? norm(mix([0, 1, 0], mul(EARTH, -1), c.tilt)) : c.up || [0, 1, 0];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ball = (p, r) =>
  [
    [r, 0, 0],
    [-r, 0, 0],
    [0, r, 0],
    [0, -r, 0],
    [0, 0, r],
    [0, 0, -r],
  ].map((d) => add(p, d));
const ptsOf = (T, who, t0, t1, pad = 0.15) =>
  T.samples
    .filter((s) => s.t >= t0 - 1e-6 && s.t <= t1 + 1e-6)
    .flatMap((s) =>
      who.flatMap((k) => {
        if (k === 'sat') return s.sat ? ball(s.sat, 0.3) : [];
        if (!k.includes('.')) return outline(s[k], pad);
        const [w, j] = k.split('.'),
          q = s[w]?.[j];
        return q ? (j === 'head' ? ball(q, 0.2) : [q]) : [];
      }),
    );

function layUp(eye, p, q, deg) {
  const f = norm(sub(mix(p, q, 0.5), eye)),
    d = perp(sub(q, p), f),
    a = (deg * Math.PI) / 180;
  return norm(add(mul(d, Math.sin(a)), cross(d, f), Math.cos(a)));
}

function across(T, V, { dur }) {
  const c = V.cam;
  const who = c.hold || ['a', 'sat'],
    also = c.also || ['b.head', 'b.chest', 'b.pos'];
  const all = [...ptsOf(T, who, 0, dur), ...ptsOf(T, also, 0, dur)];
  if (!all.length) return null;
  const a0 = T.mean('a.mid', 0.3, 1.8) || [2, 6, 0.5],
    a1 = T.mean('b.mid') || T.mean('a.mid', dur - 0.5, dur) || subj;
  let p0, p1;
  if (c.off) {
    const m = mix(a0, a1, 0.5),
      k = c.ride ?? 0.3;
    p0 = inside(add(mix(m, a0, k), c.off), c.keep);
    p1 = inside(add(mix(m, a1, k), c.off2 || c.off), c.keep);
  } else {
    p0 = inside(c.at || [-2.0, 5.6, -2.4], c.keep);
    p1 = inside(c.to || add(p0, c.push || [0.3, -0.3, 0.3]), c.keep);
  }
  const up = c.lay != null ? layUp(mix(p0, p1, 0.5), a0, a1, c.lay) : upOf(c);
  const o = { fill: c.fill ?? 0.85, bias: c.bias || [0, 0] };
  const [lo, hi] = c.fovRange || [36, 64],
    span = c.span ?? 1.4,
    N = 10;
  const goal = ptsOf(T, also, dur - 1.5, dur).filter((_, k) => k % 2 === 0);
  const loc = [],
    sv = V.sun || STAGE.sun,
    beam = c.beam || patch(sv.length === 3 ? sv : dirAE(sv[0], sv[1]));
  for (let i = 0; i <= N; i++) {
    const u = i / N,
      t = dur * u,
      pos = mix(p0, p1, u);
    const G = fit(pos, all, up, o);
    const near = ptsOf(T, who, t - span, t + span);
    const open = val(c.open ?? [0.35, 1], ss(c.openAt ?? 0.1, c.openBy ?? 0.8, u));
    const Q = fit(pos, near.length ? near : all, up, { ...o, fill: c.near ?? 0.5 });
    const E2 = fit(pos, [...near, ...goal], up, o);
    let dir = norm(mix(norm(mix(Q.dir, E2.dir, open)), G.dir, c.hold0 ?? 0.3));
    if (c.lean) dir = norm(mix(dir, norm(sub(beam, pos)), val(c.lean, u)));
    const fov = Q.fov + (Math.max(Q.fov, E2.fov) - Q.fov) * open;
    loc.push({ dir, fov: fov + (Math.max(fov, G.fov) - fov) * (c.hold0 ?? 0.3) });
  }
  const S = loc.map((_, i) => {
    let d = [0, 0, 0],
      fv = 0,
      ws = 0;
    for (let k = -3; k <= 3; k++) {
      const q = loc[clamp(i + k, 0, N)],
        w = Math.exp((-k * k) / 4);
      d = add(d, q.dir, w);
      fv += q.fov * w;
      ws += w;
    }
    return { dir: norm(d), fov: fv / ws };
  });
  const fmax = Math.max(...S.map((q) => q.fov));
  const move = keys(
    dur,
    (t, u) => {
      const pos = mix(p0, p1, u),
        q = S[Math.round(u * N)];
      const fov = clamp(fmax + (q.fov - fmax) * (c.breathe ?? 0.5), lo, hi);
      return { position: pos, target: add(pos, q.dir, 6), up, fov: val(c.fov, u) ?? fov, roll: val(c.roll ?? 0, u) };
    },
    N,
  );
  const win = cover(T, ['a', 'b', 'sat'], 0.4, 3, 5.5);
  const out = { move, focus: { center: win.center, radius: 5 }, moverShadow: win };
  if (c.key) {
    const eye = mix(p0, p1, 0.5);
    out.lamps = [...(V.lamps || [])];
    for (const [k, at, g] of [
      ['a', mix(a0, T.mean('a.mid', dur - 0.5, dur) || a1, 0.4), c.key],
      ['b', T.mean('b'), c.keyB ?? c.key],
    ])
      if (at && g) {
        const d = norm(sub(eye, at)),
          s = norm(cross(d, [0, 1, 0]));
        out.lamps.push({
          position: inside(add(add(add(at, d, 2.0), s, c.keySide ?? 0.6), [0, 1, 0], 0.5)),
          target: at,
          cone: 0.7,
          color: mul(c.keyColor || [1, 0.96, 0.92], g),
          range: 5,
          radius: 0.8,
        });
      }
  }
  return out;
}
const sunOf = (V) => {
  const s = V.sun || STAGE.sun;
  return s.length === 3 ? norm(s) : dirAE(s[0], s[1]);
};
const v3ok = (p) => p && p.length >= 3 && [0, 1, 2].every((i) => Number.isFinite(p[i]));

function pushOf(T, dur) {
  const S = T.samples.filter((s) => s.a),
    P = T.push && typeof T.push === 'object' ? T.push : {};
  const ev = (re) => T.events.find((e) => re.test(e.what || e.label || e.name || '') && (e.who ?? 'a') !== 'b');
  const ep = ev(/push/i),
    eg = ev(/glid/i),
    pl = T.plan || {},
    fl = pl.flights?.[0];
  let t0 = P.t0 ?? P.t ?? P.start ?? pl.tP0 ?? ep?.t0 ?? ep?.t ?? 0.8;
  let t1 = P.t1 ?? P.end ?? fl?.t0 ?? pl.tF0 ?? eg?.t0 ?? t0 + 0.6;
  if (t0 >= dur) t0 -= 4;
  if (t1 >= dur) t1 -= 4;
  t0 = clamp(t0, 0, dur - 1.5);
  t1 = clamp(Math.max(t1, t0 + 0.3), 0.3, dur - 1);
  const t2 = clamp(Math.min(fl?.t1 ?? pl.tF1 ?? dur, dur), t1 + 0.8, dur);
  const A0 = T.at(t0).a,
    A1 = T.at(Math.min(dur, t1 + 0.6)).a,
    A2 = T.at(Math.min(dur, t2)).a;
  const pad = [P.at, P.pos, P.pad?.at, P.pad, P.from, T.fixtures?.pad?.at].find(v3ok) || A0.feet;
  let dir = [P.dir, P.direction, fl?.v].find(v3ok) || sub(A2.pos, T.at(t1).a.pos);
  if (len(dir) < 0.2) dir = sub(A1.pos, A0.pos);
  if (len(dir) < 0.05) dir = sub(A0.head, A0.feet);
  return {
    t0,
    t1,
    t2,
    pad: Array.from(pad).slice(0, 3),
    dir: norm(dir),
    body: norm(sub(A0.head, A0.feet)),
    face: A0.face,
    at: A0.mid,
  };
}

function levelUp(eye, at, g, max = 10, want = 0) {
  const f = norm(sub(at, eye)),
    u0 = perp([0, 1, 0], f),
    r0 = cross(f, u0),
    d = perp(g, f);
  let a = (Math.atan2(dot(d, u0), Math.abs(dot(d, r0))) * 180) / Math.PI;
  const sg = dot(d, r0) < 0 ? -1 : 1,
    turn = clamp((a - want) * sg, -max, max);
  return rot(u0, f, (-turn * Math.PI) / 180);
}

function glide(T, V, { dur }) {
  const c = V.cam;
  if (!T.mean('a.mid')) return across(T, V, { dur });
  const Q = pushOf(T, dur),
    S = sunOf(V),
    who = c.hold || ['a', 'sat'];
  const keep = c.keep || { r: 3.05, lo: 1.0, hi: 0.9 };
  const beam = beamOn(S),
    bc = beam.length
      ? mul(
          beam.reduce((a, p) => add(a, p), [0, 0, 0]),
          1 / beam.length,
        )
      : patch(S);
  const subjAt = (t) => centre(T, { 'a.mid': 1, sat: 0.45 }, t, c.smooth ?? 0.7);
  const s0 = subjAt(Q.t0),
    s1 = subjAt(dur),
    ride = c.ride ?? 0.55,
    d0 = c.dist ?? 3.6,
    d1 = c.dist2 ?? d0 * 1.05;
  const smp = T.samples.filter((s, i) => i % 2 === 0);
  const path = (v, k = 1) => {
    const p0 = inside(add(s0, v, d0), keep);
    const w1 = c.view2 ? norm(c.view2) : norm(mix(v, norm(add(S, [0, 0.3, -0.6])), c.swing ?? 0.25));
    const p1 = inside(add(mix(s0, s1, ride), w1, d1), keep);
    return [p0, p1];
  };
  const clearOf = (p, q) => {
    let m = 9;
    for (const s of smp) {
      const e = mix(p, q, s.t / dur);
      for (const b of [s.a, s.b]) if (b) for (const x of [b.head, b.mid, b.feet]) m = Math.min(m, len(sub(x, e)));
    }
    return m;
  };
  const upFor = (e, at) => (c.up ? upOf(c) : levelUp(e, at, Q.dir, c.tilt ?? 8, c.climb ?? -15));
  let v = c.view ? norm(c.view) : null,
    best = -1e9,
    pick = null;
  if (!v) {
    const ax = Q.dir,
      b0 = perp(c.prefer || [-0.8, -0.3, -0.5], ax);
    for (let i = -12; i <= 12; i++)
      for (const j of [-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6]) {
        const w = norm(add(rot(b0, ax, (i * 15 * Math.PI) / 180), ax, j));
        const [p0, p1] = path(w),
          e = mix(p0, p1, 0.5),
          m = mix(s0, s1, 0.5);
        const w0 = norm(sub(p0, s0)),
          wm = norm(sub(e, m));
        const sq = (x) => 1 - x * x * 1.5,
          prof = sq(dot(w0, Q.dir)) * 1.0 + sq(dot(w0, Q.body)) * (c.wBody ?? 2.2) + sq(dot(wm, Q.dir)) * 0.8;
        const side = Math.abs(dot(w0, norm(cross(Q.body, Q.face))));
        const ph = (Math.acos(clamp(dot(wm, S), -1, 1)) * 180) / Math.PI;
        const light = -Math.max(0, ph - (c.phase ?? 85)) * 0.03 - Math.max(0, 50 - ph) * 0.015;
        const up = upFor(e, m);
        const q0 = seen(p0, norm(sub(s0, p0)), up, 50, S, 10),
          q1 = seen(p1, norm(sub(s1, p1)), up, 50, S, 10);
        const lit = (q0.lit + q1.lit) / 2,
          sky = (q0.sky + q1.sky) / 2;
        const cl = clearOf(p0, p1),
          short = Math.max(0, d0 - len(sub(p0, s0))) + Math.max(0, d1 - len(sub(p1, s1))) * 0.5;
        const sc =
          prof +
          side * (c.wSide ?? 0.5) +
          light * (c.wLight ?? 1) +
          Math.min(lit, 0.35) * (c.wLit ?? 4) +
          Math.min(sky, 0.1) * 3 -
          Math.max(0, sky - 0.3) * 3 -
          covered(T, e, 'a') * 4 +
          facing(T, e, 'a') * 0.6 -
          Math.max(0, 2.0 - cl) * 4 -
          short * 1.0 +
          dot(w, norm(c.prefer || [-0.8, -0.3, -0.5])) * (c.wPrefer ?? 0.6) -
          Math.max(0, w0[1] - (c.high ?? 0.1)) * 5 -
          Math.max(0, -w0[1] - 0.6) * 4;
        if (sc > best) {
          best = sc;
          v = w;
          pick = { prof, side, ph, lit, sky, cl, sc };
        }
      }
  }
  let [p0, p1] = path(v);
  if (c.at) {
    p0 = inside(c.at, keep);
    p1 = inside(c.to || c.at, keep);
  }
  const up = upFor(mix(p0, p1, 0.5), mix(s0, s1, 0.5));
  const N = 20,
    loc = [],
    [lo, hi] = c.fovRange || [34, 58];
  const goal = ptsOf(T, c.also || ['b.head', 'b.chest', 'b.pos'], dur - 1.2, dur).filter((_, k) => k % 2 === 0);
  for (let i = 0; i <= N; i++) {
    const u = i / N,
      t = dur * u,
      pos = mix(p0, p1, u),
      sp = c.span ?? 0.6;
    const near = ptsOf(T, who, t - sp, t + sp, 0.2);
    if (t < Q.t1 + 0.5) near.push(...ball(Q.pad, 0.3));
    const open = val(c.open ?? [0, 1], ss(c.openAt ?? 0.45, c.openBy ?? 0.95, u));
    const ahead = add(subjAt(t), Q.dir, (c.lead ?? 0.6) * ss(Q.t0, Q.t1 + 0.5, t));
    const F0 = fit(pos, [...near, ahead], up, { fill: c.near ?? 0.62, bias: c.bias || [0, 0] });
    const F1 = goal.length && open > 0 ? fit(pos, [...near, ...goal], up, { fill: c.fill ?? 0.9 }) : F0;
    let dir = norm(mix(F0.dir, F1.dir, open));
    if (c.lean) dir = norm(mix(dir, norm(sub(bc, pos)), val(c.lean, u)));
    loc.push({ dir, fov: F0.fov + (Math.max(F0.fov, F1.fov) - F0.fov) * open });
  }
  const Sm = loc.map((_, i) => {
    let d = [0, 0, 0],
      fv = 0,
      ws = 0;
    for (let k = -4; k <= 4; k++) {
      const q = loc[clamp(i + k, 0, N)],
        w = Math.exp((-k * k) / 8);
      d = add(d, q.dir, w);
      fv += q.fov * w;
      ws += w;
    }
    return { dir: norm(d), fov: fv / ws };
  });
  const fmax = Math.max(...Sm.map((q) => q.fov));
  const move = keys(
    dur,
    (t, u) => {
      const pos = mix(p0, p1, u),
        q = Sm[Math.round(u * N)];
      return {
        position: pos,
        target: add(pos, q.dir, d0),
        up,
        fov: val(c.fov, u) ?? clamp(fmax + (q.fov - fmax) * (c.breathe ?? 0.6), lo, hi),
        roll: val(c.roll ?? 0, u),
      };
    },
    N,
  );
  const win = cover(T, ['a', 'b', 'sat'], 0.4, 3, 5.5);
  return {
    move,
    focus: { center: win.center, radius: 5 },
    moverShadow: win,
    info: { push: Q, view: v, pick, beam: bc },
  };
}

function follow(T, V, ctx) {
  const c = V.cam,
    { dur } = ctx;
  if (!T.mean('a.chest')) return null;
  const Q = pushOf(T, dur),
    w = c.w || { 'a.chest': 0.7, sat: 0.3 };
  const at = (t) => centre(T, w, t, c.smooth ?? 0.6);
  const s0 = at(0),
    s1 = at(dur);
  const m0 = c.ref0 ? sub(s0, c.ref0) : [0, 0, 0],
    m1 = c.ref1 ? sub(s1, c.ref1) : [0, 0, 0];
  if (len(m0) > (c.far ?? 1.8)) return glide(T, { ...V, cam: { key: c.key } }, ctx);
  const keep = c.keep || { r: 3.1, lo: 1.0, hi: 0.8 };
  const p0 = inside(add(c.at, m0), keep),
    p1 = inside(add(c.to, m1), keep);
  const up = upOf(c),
    N = 20,
    [lo, hi] = c.fovRange || [40, 56];
  const S = sunOf(V),
    beam = beamOn(S),
    bc = beam.length
      ? mul(
          beam.reduce((a, p) => add(a, p), [0, 0, 0]),
          1 / beam.length,
        )
      : patch(S);
  const lag = c.lag ?? 0.3,
    mid = mix(s0, s1, 0.5);
  const goal = ptsOf(T, c.also || ['b.head', 'b.chest', 'b.pos'], dur - 0.8, dur).filter((_, k) => k % 2 === 0);
  const loc = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N,
      t = dur * u,
      pos = mix(p0, p1, u);
    const steady = mix(s0, s1, u);
    let g = mix(at(t), mix(steady, mid, c.hold ?? 0.5), lag);
    const near = ptsOf(T, ['a', 'sat'], t - 0.3, t + 0.3, 0.15);
    if (t < Q.t1 + 0.3) near.push(...ball(Q.pad, 0.25));
    const F = fit(pos, near, up, { fill: c.fill ?? 0.8 });
    let dir = norm(mix(norm(sub(g, pos)), F.dir, c.centre ?? 0.3)),
      fv = F.fov;
    const open = goal.length ? (c.open ?? 0) * ss(c.openAt ?? 0.5, c.openBy ?? 0.95, u) : 0;
    if (open > 0) {
      const F1 = fit(pos, [...near, ...goal], up, { fill: 0.9 });
      dir = norm(mix(dir, F1.dir, open));
      fv += (Math.max(fv, F1.fov) - fv) * open;
    }
    if (c.lean) dir = norm(mix(dir, norm(sub(bc, pos)), val(c.lean, u)));
    if (c.shift) {
      const r = norm(cross(dir, up)),
        w = cross(r, dir),
        k = Math.tan(((val(c.fov, u) || 42) * Math.PI) / 360);
      dir = norm(add(add(dir, r, (-val(c.shift[0], u) * k * 16) / 9), w, -val(c.shift[1], u) * k));
    }
    loc.push({ dir, fov: fv, d: len(sub(g, pos)) });
  }
  const need = Math.max(...loc.map((q) => q.fov));
  const fov = c.fov ?? clamp(need * (c.zoom ?? 1), lo, hi);
  const widen = c.widen ? clamp(Math.max(...loc.slice(N / 2).map((q) => q.fov)) / val(fov, 1), 1, c.widen) : 1;
  const move = keys(
    dur,
    (t, u) => {
      const pos = mix(p0, p1, u),
        q = loc[Math.round(u * N)];
      return {
        position: pos,
        target: add(pos, q.dir, q.d),
        up,
        fov: val(fov, u) * (1 + (widen - 1) * ss(c.openAt ?? 0.5, 1, u)),
        roll: val(c.roll ?? 0, u),
      };
    },
    N,
  );
  const win = cover(T, ['a', 'b', 'sat'], 0.4, 3, 5.5);
  const out = { move, focus: { center: win.center, radius: 5 }, moverShadow: win, info: { push: Q, need, beam: bc } };
  if (c.key) {
    out.lamps = [...(V.lamps || [])];
    const col = c.keyColor || [1, 0.97, 0.93];
    for (const [t, g] of [
      [0.8, c.key],
      [dur * 0.52, c.key * 0.8],
      [dur - 1.0, c.key2 ?? c.key],
    ]) {
      const a = at(t),
        e = mix(p0, p1, t / dur),
        d = norm(sub(e, a)),
        s = norm(cross(d, [0, 1, 0])),
        r = c.keyDist ?? 3;
      out.lamps.push({
        position: inside(add(add(add(a, d, r), s, c.keySide ?? 0.8), [0, 1, 0], c.keyUp ?? 0.6), { r: 3.2 }),
        target: a,
        cone: c.cone ?? 0.5,
        color: mul(col, (g * r * r) / 4),
        range: 7,
        radius: 0.8,
      });
    }
    const b = T.mean('b');
    if (b && c.keyB) {
      const d = norm(sub(p1, b));
      out.lamps.push({
        position: inside(add(add(b, d, 2.5), [0, 1, 0], 0.5)),
        target: b,
        cone: 0.6,
        color: mul(col, c.keyB * 1.56),
        range: 6,
        radius: 0.8,
      });
    }
  }
  return out;
}

function closeOn(T, V, { dur }) {
  const c = V.cam,
    w = c.w || { 'b.mid': 1, sat: 0.7, a: 0.25 };
  const c0 = centre(T, w, dur / 2, 2.5) || subj;
  const all = ptsOf(T, c.hold || ['b', 'sat', 'a.head', 'a.chest'], c.from ?? 0.6, dur, 0.1);
  const keep = c.keep || { door: 5.2, r: 3.2 };
  let o0 = c.off,
    o1 = c.off2 || c.off;
  if (c.off && c.search !== false) {
    const seatP = L.deployer?.seat || c0,
      base = c.anchor === 'seat' ? seatP : c0;
    const merit = (o, d) => {
      const e = inside(add(base, o), keep),
        moved = len(sub(e, add(base, o)));
      return (
        hidden(T, e, 'b', 0.5) * 6 +
        hidden(T, e, 'a', 0.5) * 1.5 -
        facing(T, e, 'b') * 0.4 -
        facing(T, e, 'a') * 0.3 +
        d * 0.8 +
        moved * 2
      );
    };
    let best = o0,
      bs = merit(o0, 0);
    if (hidden(T, inside(add(base, o0), keep), 'b', 0.5) > (c.allow ?? 0.15))
      for (let i = -4; i <= 4; i++)
        for (let j = -3; j <= 3; j++) {
          const d = [i * 0.25, j * 0.25, 0],
            o = add(o0, d),
            sc = merit(o, len(d));
          if (sc < bs) {
            bs = sc;
            best = o;
          }
        }
    const sh = add(sub(best, o0), sub(base, c0));
    o0 = add(o0, sh);
    o1 = add(o1, sh);
  }
  const eyeAt = (u) =>
    c.at
      ? mix(c.at, c.to || c.at, u)
      : c.off
        ? inside(add(c0, mix(o0, o1, u)), keep)
        : inside(
            add(add(c0, c.shift || [0, 0, 0]), dirAE(val(c.az ?? 150, u), val(c.el ?? 20, u)), val(c.dist ?? 3, u)),
            c.keep || { door: 4.6 },
          );
  let up = upOf(c);
  if (c.bodyUp) {
    const bu = T.mean('b.up');
    if (bu) up = norm(mix(up, norm(bu), c.bodyUp));
  }
  if (c.lay != null && T.mean('b.mid') && T.mean('a.mid'))
    up = layUp(eyeAt(0.5), T.mean('b.mid'), T.mean('a.mid'), c.lay);
  const o = { fill: c.fill ?? 0.8, bias: c.bias || [0, 0] };
  const F0 = fit(eyeAt(0), all, up, o),
    F1 = fit(eyeAt(1), all, up, o);
  const [lo, hi] = c.fovRange || [32, 70];
  const fov0 = clamp(F0.fov, lo, hi),
    fov1 = clamp(F1.fov, lo, hi);
  const move = keys(dur, (t, u) => {
    const pos = eyeAt(u),
      base = norm(mix(F0.dir, F1.dir, u));
    const live = centre(T, w, t, c.smooth ?? 1.2) || c0;
    const dir = norm(mix(base, norm(sub(live, pos)), c.follow ?? 0.15));
    return {
      position: pos,
      target: add(pos, dir, len(sub(c0, pos))),
      up,
      fov: val(c.fov, u) ?? fov0 + (fov1 - fov0) * u,
      roll: val(c.roll ?? 0, u),
    };
  });
  const eye = eyeAt(0.5);
  const win = cover(T, ['a', 'b', 'sat'], 0.4, 2.2, 4);
  const out = {
    move,
    focus: { center: c0, radius: 2.5 },
    moverShadow: win,
    shadow: [
      { center: [0, 4, 0], half: 12 },
      { center: [0, 3, 1.5], half: 5.5 },
      { center: c0, half: 2.5 },
    ],
  };
  if (c.key) {
    const b = T.mean('b') || c0,
      d = norm(sub(eye, b)),
      s = norm(cross(d, [0, 1, 0]));
    out.lamps = [
      ...(V.lamps || []),
      {
        position: add(add(add(b, d, 2.2), s, c.keySide ?? 0.8), [0, 1, 0], 0.6),
        color: mul(c.keyColor || [1, 0.95, 0.9], c.key),
        range: 7,
        radius: 1.0,
      },
    ];
  }
  return out;
}

function handsOn(T, V, { dur }) {
  const c = V.cam,
    S = sunOf(V);
  const piv = add(T.mean('sat', 0.5, dur) || subj, c.piv || [0, 0.05, 0]);
  const eyeOf = ([az, el, d]) => add(piv, dirAE(az, el), d);
  const ok = (e) => {
    const r = Math.hypot(e[0], e[2]);
    if (e[1] < 1.0) return false;
    if (r < 3.1) return true;
    return Math.abs((Math.atan2(e[0], e[2]) * 180) / Math.PI) < 24 && e[1] > L.door.y0 + 0.5 && e[1] < L.door.y1 - 0.5;
  };
  const merit = (e) => {
    const r = reads(T, e),
      ph = (Math.acos(clamp(dot(norm(sub(e, piv)), S), -1, 1)) * 180) / Math.PI;
    return {
      r,
      sc:
        Math.max(r.va, r.vb) * 2 +
        Math.min(r.va, r.vb) * 0.8 +
        r.hands * 2 +
        r.pad * 0.8 -
        r.dish * 0.3 -
        Math.max(0, ph - 110) * 0.02 -
        (r.near < 0.8 ? 5 : 0),
    };
  };
  let v0 = c.view || [15, -5, 2.8],
    v1 = c.view2 || v0;
  let q = merit(eyeOf(mix(v0, v1, 0.5)));
  if (c.adapt !== false && (Math.max(q.r.va, q.r.vb) < (c.needVisor ?? 0.5) || q.r.hands < 0.5 || q.r.near < 0.8)) {
    const m = mix(v0, v1, 0.5);
    let best = null,
      bs = q.sc + 0.6;
    for (let i = -3; i <= 3; i++)
      for (let j = -1; j <= 1; j++) {
        const w = [m[0] + i * 10, m[1] + j * 10, m[2]],
          e = eyeOf(w);
        if (!ok(e)) continue;
        const o = merit(e),
          sc = o.sc - (Math.abs(i) + Math.abs(j)) * 0.08;
        if (sc > bs) {
          bs = sc;
          best = [i * 10, j * 10, 0];
          q = o;
        }
      }
    if (best) {
      v0 = add(v0, best);
      v1 = add(v1, best);
    }
  }
  const up = upOf(c),
    P = cradlePts(c.padH ?? 0.0),
    N = 10,
    span = c.span ?? 1.2;
  const pts = (t0, t1) => {
    const out = ptsOf(
      T,
      c.hold || ['b.head', 'b.chest', 'b.pos', 'a.head', 'a.chest', 'sat'],
      Math.max(c.from ?? 0.3, t0),
      t1,
      0.1,
    );
    for (const s of T.samples)
      if (s.t >= t0 && s.t <= t1) {
        for (const k of s.contacts || []) if (k.at && k.on !== 'hold') out.push(...ball(k.at, 0.12));
        if (s.sat && s.satQ) out.push(add(s.sat, qrot(s.satQ, [0, 0.32, 0])));
      }
    for (const p of P) out.push(p.at);
    return out;
  };
  const o = { fill: c.fill ?? 0.92, bias: c.bias || [0, 0] },
    [lo, hi] = c.fovRange || [30, 62];
  const loc = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N,
      t = u * dur,
      e = eyeOf(mix(v0, v1, u));
    const F = fit(e, pts(t - span, t + span), up, o),
      A = fit(e, pts(c.from ?? 0.3, dur), up, o),
      k = c.follow ?? 0.6;
    let dir = norm(mix(A.dir, F.dir, k)),
      fov = A.fov + (F.fov - A.fov) * k;
    if (c.aim) {
      const w = c.trust ?? 0.6;
      dir = norm(mix(dir, norm(sub(add(piv, c.aim), e)), w));
      if (c.lens) fov = fov + (val(c.lens, u) - fov) * w;
      const must = ptsOf(
        T,
        c.must || ['b.head', 'b.chest', 'b.pos', 'b.mid', 'a.head', 'a.chest', 'sat'],
        Math.max(0.3, t - 0.6),
        t + 0.6,
        0.1,
      );
      for (const s of T.samples)
        if (s.t >= t - 0.6 && s.t <= t + 0.6)
          for (const k of s.contacts || []) if (k.at && k.on !== 'hold') must.push(k.at);
      if (c.mustLate) must.push(...ptsOf(T, c.mustLate, Math.max(c.lateFrom ?? 1.0, t - 0.6), t + 0.6, 0.05));
      for (const p of P) must.push(p.at);
      const need = (d) => {
        const r = norm(cross(d, up)),
          w2 = cross(r, d);
        let h = 0;
        for (const q of must) {
          const v = sub(q, e),
            z = Math.max(0.3, dot(v, d));
          h = Math.max(h, Math.abs(dot(v, w2)) / z, ((Math.abs(dot(v, r)) / z) * 9) / 16);
        }
        return (2 * Math.atan(h / 0.94) * 180) / Math.PI;
      };
      if (must.length && need(dir) > fov) {
        const M = fit(e, must, up, { fill: 0.94 });
        for (let k2 = 0; k2 < 8 && need(dir) > Math.max(fov, M.fov * 1.03); k2++) dir = norm(mix(dir, M.dir, 0.3));
        fov = Math.max(fov, need(dir));
      }
    }
    loc.push({ dir, fov });
  }
  const Sm = loc.map((_, i) => {
    let d = [0, 0, 0],
      fv = 0,
      ws = 0;
    for (let k = -3; k <= 3; k++) {
      const z = loc[clamp(i + k, 0, N)],
        w = Math.exp((-k * k) / 4);
      d = add(d, z.dir, w);
      fv += z.fov * w;
      ws += w;
    }
    return { dir: norm(d), fov: fv / ws };
  });
  const move = keys(
    dur,
    (t, u) => {
      const pos = eyeOf(mix(v0, v1, u)),
        z = Sm[Math.round(u * N)];
      return {
        position: pos,
        target: add(pos, z.dir, len(sub(piv, pos))),
        up,
        fov: val(c.fov, u) ?? clamp(z.fov * val(c.zoom ?? 1, u), lo, hi),
        roll: val(c.roll ?? 0, u),
      };
    },
    N,
  );
  const win = cover(T, ['a', 'b', 'sat'], 0.4, 2.2, 4);
  const out = {
    move,
    focus: { center: piv, radius: 2.5 },
    moverShadow: win,
    info: { view: v0, reads: q.r, seating: seating(T) },
    shadow: [
      { center: [0, 4, 0], half: 12 },
      { center: [0, 3, 1.5], half: 5.5 },
      { center: piv, half: 2.5 },
    ],
  };
  if (c.key) {
    const eye = eyeOf(mix(v0, v1, 0.5)),
      d = norm(sub(eye, piv)),
      s = norm(cross(d, [0, 1, 0]));
    out.lamps = [
      ...(V.lamps || []),
      {
        position: add(add(add(piv, d, 2.2), s, c.keySide ?? 0.8), [0, 1, 0], 0.6),
        target: piv,
        cone: 0.7,
        color: mul(c.keyColor || [1, 0.95, 0.9], c.key),
        range: 6,
        radius: 1.0,
      },
    ];
  }
  return out;
}
const W0 = { bearing: 138, horizon: -0.38, dist: 44, fov: 50, target: [0, mid + 6, 0], roll: -16 };

function sill(T, V, { dur }) {
  const c = V.cam || {},
    A0 = { ...W0, ...c.from },
    A1 = { ...A0, ...c.to };
  const who = ['a', 'b']
    .filter((k) => T.mean(k + '.mid'))
    .sort((p, q) => T.mean(q + '.mid')[2] - T.mean(p + '.mid')[2])[0];
  const b = who ? T.mean(who + '.mid', dur * 0.6, dur) : null;
  if (b && c.onCrew) A1.target = add(mix(A1.target, b, c.onCrew), c.crewOff || [0, 0, 0]);
  const move = keys(
    dur,
    (t, u) => {
      const e = u + (u * u * (3 - 2 * u) - u) * (c.ease ?? 0.6),
        o = {};
      for (const k in A0) o[k] = Array.isArray(A0[k]) ? mix(A0[k], A1[k], e) : A0[k] + (A1[k] - A0[k]) * e;
      o.dist = A0.dist * Math.pow(A1.dist / A0.dist, e);
      o.target = mix(A0.target, A1.target, 1 - Math.pow(1 - e, c.lead ?? 1.6));
      return overEarth(EARTH, o);
    },
    20,
  );
  const eye = move.keys[move.keys.length - 1].position;
  const out = { move };
  if (who && c.key) {
    const d = norm(sub(eye, b));
    out.lamps = [
      ...(V.lamps || []),
      { position: add(b, d, 2.5), target: b, cone: 0.45, color: mul([1, 0.97, 0.93], c.key), range: 6, radius: 0.6 },
    ];
  }
  return out;
}
export const STAGE = {
  place: { origin: [0, 0, 0], quat: [0, 0, 0, 1] },
  standins: true,
  noGantry: false,
  camFor: (name, id, cam) =>
    name === 'bay' && id === 'work' && cam && (globalThis.__cfg?.stage?.noGantry ?? STAGE.noGantry)
      ? {
          ...cam,
          position: [cam.position[0], 1.0, cam.position[2]],
          target: [cam.position[0] * 0.9, -1.0, cam.position[2] * 0.9],
          up: [0, 0, 1],
          fov: 20,
        }
      : null,
  sun: [-0.32, -0.35, 0.88],
  over: { ind: 1.1, warm: 0.02, ao: 1.6, rake: 0.1, cool: 0.05 },
  grade: { contrast: 1.2, saturation: 1.08, split: 0.15 },
  fxKit: {
    hotlight: false,
    reflect: false,
    optics: false,
    shadow: false,
    earth: { weather: 'broken', cover: 0.45, seed: 11, sunEl: 45, drift: { speed: 1, dir: [0, 1, 0] } },
  },
  wide: {
    name: 'Starship in orbit',
    move: {
      from: { position: [14.586, 30.972, 18.378], target: [0, 6, 0.5], up: [-0.884, 0.461, 0.077], fov: 50 },
      to: { position: [2.42, 7.672, 12.542], target: [0.568, 1.782, 3.439], up: [-0.879, 0.462, -0.12], fov: 50 },
    },
    rig: sill,
    cam: {
      key: 4,
      ease: 0.5,
      onCrew: 0.6,
      from: { bearing: 150, dist: 34, target: [0, 6, 0.5], roll: -14, horizon: -0.45 },
      to: { bearing: 124, dist: 11, target: [0.5, 2.4, 3.2], horizon: -0.35, roll: -10 },
    },
    earth: { ...E },
    strength: 1.3,
    exposure: 1.05,
    focus: { center: [0, door[1], 3], radius: 8 },
    shadow: [
      { center: [0, mid, 0], half: 30 },
      { center: [0, 7, 0], half: 15 },
      { center: [0, door[1], 2.5], half: 5.5 },
    ],
    moverShadow: { center: [0, 3.5, 1.5], half: 6 },
    lamps: INSIDE,
  },
  work: {
    name: 'Across the bay',
    move: {
      from: { position: [-0.539, 4.782, -2.675], target: [2.347, 5.768, -0.422], up: [0, 1, 0], fov: 40 },
      to: { position: [-1.703, 3.802, -1.897], target: [-0.095, 2.508, 2.286], up: [0, 1, 0], fov: 38 },
    },
    sun: [-30, -20],
    rig: follow,
    cam: {
      at: [-0.54, 4.78, -2.68],
      to: [-1.7, 3.8, -1.9],
      shift: [
        [0.25, 0.05],
        [0, 0],
      ],
      ref0: [1.9, 5.98, -0.03],
      ref1: [0.31, 3.27, 2.39],
      fov: [40, 38],
      lag: 0.3,
      hold: 0.4,
      centre: 0.5,
      open: 0.85,
      openAt: 0.45,
      openBy: 0.9,
      widen: 1.1,
      also: ['b'],
      key: 0.9,
      key2: 0.8,
      keyB: 0.8,
    },
    earth: { ...E },
    farEarth: {},
    strength: 1.3,
    exposure: 1.15,
    over: { ...IN_LOOK, sunGain: 1.6, ind: 1.8, contrast: 1.2 },
    look: IN,
    focus: { center: [0.5, 4, 1], radius: 5 },
    shadow: [
      { center: [0, 4, 0], half: 14 },
      { center: [0.5, 3.8, 1.2], half: 4.5 },
      { center: [3.2, 5.9, -1.8], half: 1.6 },
    ],
    moverShadow: { center: [0.5, 4, 1], half: 5 },
    lamps: INSIDE,
  },
  work2: {
    name: 'Installation',
    move: {
      from: { position: [0.167, 3.694, 5.1], target: [-0.434, 2.408, 2.457], up: [0, 1, 0], fov: 42.2 },
      to: { position: [0.28, 3.697, 4.835], target: [-0.412, 2.424, 2.439], up: [0, 1, 0], fov: 40.1 },
    },
    rig: handsOn,
    cam: {
      view: [14, 25, 3.0],
      view2: [18, 27, 2.8],
      aim: [0.04, -0.08, -0.02],
      lens: [46, 44],
      trust: 0.7,
      fovRange: [40, 62],
      zoom: [1.05, 1.02],
      must: ['b', 'a.head', 'a.chest', 'sat'],
      mustLate: ['a'],
      lateFrom: 0.8,
      hold: ['b.head', 'b.chest', 'b.pos', 'b.mid', 'a.head', 'a.chest', 'a.pos', 'a.mid', 'sat'],
    },
    earth: { ...E },
    strength: 1.3,
    exposure: 0.95,
    over: { ...IN_LOOK, sunGain: 1.25, ind: 2.2, contrast: 1.2 },
    look: IN,
    focus: { center: subj, radius: 2.5 },
    shadow: [
      { center: [0, 4, 0], half: 12 },
      { center: [0, 3, 1.5], half: 5.5 },
      { center: subj, half: 2.5 },
    ],
    moverShadow: { center: subj, half: 3 },
    lamps: INSIDE,
  },
};
giStage(STAGE);
