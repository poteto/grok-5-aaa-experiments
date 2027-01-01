import { track, ss, clamp, D2R } from './path.js';
import { buildCourse, STROKES, DIVE } from './course.js';
import { SITE, BEATS, FLIGHT, SHOTS, EFFORT, GAZE } from './plan.js';
import { PERF_BEATS as __perfBeats } from './plan.js';
import {
  SENSOR_H,
  fovY as lensFov,
  add,
  sub,
  mul,
  dot,
  len,
  norm,
  lerp,
  lerp3,
  aimDir,
  backAz,
  smoothed,
  project,
  steady,
} from './rig.js';

export const meta = { beats: BEATS.map((b) => ({ ...b })), loop: 'cut' };

const dirOf = (deg) => [Math.cos(deg * D2R), 0, Math.sin(deg * D2R)];
const pair = (v, u) => (Array.isArray(v) ? lerp(v[0], v[1], u) : v);

const glide = (u, ease = 0.35) => lerp(u, ss(0, 1, u), ease);
const vecOf = (p) => p && (p.position || p);
const isV = (p) => p && p.length >= 3 && Number.isFinite(p[0] + p[1] + p[2]);

const MARKS = {
  trunk: [0, 0, 4.0],
  head: [8.5, 0.8, 5.9],
  hindR: [-2.6, 1.9, 0],
  foreR: [3.6, 3.7, 0],
  chest: [2.7, 0, 4.2],
};
const GROUNDED_MARKS = new Set(['feet', 'hindR', 'foreR']);

function createOwn({ W, duration = 30, perch: given } = {}) {
  const height = (x, z) => (W.height ? W.height(x, z) : W.ground(x, z));
  const vent = Array.from(W.vent || [163, 162, -182]);
  let heading = dirOf(SITE.headingDeg);
  const site = given || W.perch,
    built = site && (site.forward || site.heading);
  let ground, perch;
  if (site && built) {
    ground = Array.from(site.position).slice(0, 3);
    heading = norm([built[0], 0, built[2]]);
    {
      const a = (SITE.turnDeg || 0) * D2R,
        c = Math.cos(a),
        s = Math.sin(a);
      heading = [heading[0] * c - heading[2] * s, 0, heading[0] * s + heading[2] * c];
    }
    perch = { ...site, position: ground, forward: heading, heading };
  } else {
    ground = [SITE.x, height(SITE.x, SITE.z), SITE.z];
    perch = { position: ground, radius: 6, forward: heading, heading };
  }
  const hDeg = Math.atan2(heading[2], heading[0]) / D2R,
    turn = hDeg - (SITE.turnDeg || 0) - SITE.headingDeg;
  const TD = FLIGHT.touchdown,
    LO = FLIGHT.liftoff;
  const F = buildCourse(ground, hDeg * D2R, height);
  const right = [-heading[2], 0, heading[0]];
  const local = (f, r, u) => [
    ground[0] + heading[0] * f + right[0] * r,
    ground[1] + u,
    ground[2] + heading[2] * f + right[2] * r,
  ];
  const effortT = track(EFFORT);
  const foldT = track([
    [TD + 1.3, 0],
    [TD + 2.5, 1],
    [LO - 1.6, 1],
    [LO - 0.3, 0],
  ]);
  const groundT = (t) => ss(TD - 1.2, TD, t) * (1 - ss(LO, LO + 1.0, t));
  const look = GAZE.map(([start, end, off, dist, y]) => ({
    start,
    end,
    target: dist ? add(add(ground, mul(dirOf(hDeg + off), dist)), [0, y, 0]) : ground.slice(),
  }));
  const phaseAt = (t) =>
    t < TD - 3.5
      ? 'flight'
      : t < TD - 2
        ? 'approach'
        : t < TD
          ? 'flare'
          : t < TD + 2
            ? 'landing'
            : t < LO - 1.3
              ? 'perched'
              : t < LO
                ? 'crouch'
                : 'launch';
  const path = (t) => {
    const c = F.position(t),
      g = groundT(t),
      a = F.yaw(t),
      v = F.velocity(t),
      hs = Math.hypot(v[0], v[2]);
    const air = 1 - ss(TD - 2.5, TD - 0.5, t) * (1 - ss(LO + 0.5, LO + 2.5, t));
    const L = look.find((l) => t >= l.start && t < l.end);
    return {
      position: [c[0], c[1] - FLIGHT.trunk * g, c[2]],
      center: c,
      forward: norm([Math.cos(a), hs > 1 ? clamp(v[1] / hs, -0.3, 0.3) * air : 0, Math.sin(a)]),
      velocity: v,
      bank: F.bank(t),
      grounded: g,
      effort: effortT(t),
      fold: foldT(t),
      phase: phaseAt(t),
      lookAt: L ? L.target : null,
    };
  };
  const beats = meta.beats;
  const flight = {
    position: F.position,
    touchdown: TD,
    liftoff: LO,
    perch,
    effort: effortT,
    bank: F.bank,
    look,
    beats: __perfBeats,
    strokes: STROKES,
    dive: DIVE,
  };
  const smooth = smoothed(F.position, -3, duration + 3, 0.5);
  const rocks = (Array.isArray(W.colliders) ? W.colliders : []).filter((r) => r && isV(r.center) && r.radius > 1);
  const solid = rocks.length
    ? (x, z) => {
        let h = height(x, z);
        for (const r of rocks) {
          const dx = x - r.center[0],
            dz = z - r.center[2],
            R = r.radius;
          if (dx * dx + dz * dz > R * R) continue;
          const ry = isV(r.scale) ? Math.min(R, r.scale[1]) : R,
            rx = isV(r.scale) ? Math.max(r.scale[0], r.scale[2]) : R;
          const q = 1 - (dx * dx + dz * dz) / (rx * rx);
          if (q > 0) h = Math.max(h, r.center[1] + ry * Math.sqrt(q));
        }
        return h;
      }
    : height;
  const contact = (k) => {
    const c = perch.contacts && perch.contacts.find && perch.contacts.find((q) => q.id === k);
    return c && isV(c.position) ? Array.from(c.position) : null;
  };
  const nominal = (k) => {
    if (k === 'feet') return lerp3(nominal('hindR'), nominal('foreR'), 0.5);
    return contact(k) || local(...MARKS[k]);
  };
  let lava = null;
  try {
    let probe = null;
    if (W.layers && W.layers.lavaDist && W.sample) probe = ['lavaDist', (x, z) => W.sample('lavaDist', x, z) < 8];
    else if (W.layers && W.layers.lava && W.sample) probe = ['lava', (x, z) => W.sample('lava', x, z) > 0.4];
    if (probe && Number.isFinite(W.sample(probe[0], ground[0], ground[2]))) lava = probe[1];
  } catch {
    lava = null;
  }
  const ctx = {
    TD,
    LO,
    ground,
    vent,
    column: add(vent, [0, 60, 0]),
    local,
    turn,
    F,
    lava,
    height,
    mark: (k) => nominal(k),
    body: (t) => {
      const c = F.position(t),
        a = F.yaw(t),
        f = [Math.cos(a), 0, Math.sin(a)],
        r = [-f[2], 0, f[0]],
        w = 17 - 11 * foldT(t);
      return [
        c,
        add(c, mul(f, 9)),
        add(c, mul(f, -12)),
        add(c, mul(r, w)),
        add(c, mul(r, -w)),
        add(c, [0, (1 - foldT(t)) * 10 + 2, 0]),
        add(c, [0, -4.5, 0]),
      ];
    },
  };
  let rigs = SHOTS.map((S) => makeRig(S, ctx, smooth, solid));
  const shots = SHOTS.map((S, i) => {
    const c = rigs[i]((S.start + S.end) / 2);
    const o = {
      name: S.name,
      start: S.start,
      end: S.end,
      exposure: S.exposure ?? 1,
      shutter: S.shutter ?? 0.22,
      focalMm: c.focalMm,
      sensorHeightMm: SENSOR_H,
      focus: c.focusDistance,
      intent: S.intent,
    };
    if (c.fStop) o.fStop = c.fStop;
    return o;
  });
  const indexAt = (t) => {
    let i = 0;
    while (i < shots.length - 1 && t >= shots[i].end) i++;
    return i;
  };
  const fit = (creature) => {
    if (!creature || typeof creature.state !== 'function') return;
    const read = (k, t) => {
      let s;
      try {
        s = creature.state(t);
      } catch {
        return null;
      }
      if (!s) return null;
      if (k === 'head') return vecOf(s.face || s.head);
      if (k === 'trunk') return vecOf(s.position);
      if (k === 'chest') return vecOf(s.chest);
      if (GROUNDED_MARKS.has(k) && Array.isArray(s.contacts)) {
        const one = (id) => vecOf(s.contacts.find((q) => q.id === id));
        if (k !== 'feet') return one(k);
        const a = one('hindR'),
          b = one('foreR');
        return isV(a) && isV(b) ? lerp3(a, b, 0.5) : null;
      }
      return null;
    };
    ctx.mark = (k, t) => {
      const n = nominal(k),
        m = read(k, t);
      if (!isV(m) || len(sub(m, n)) > 14) return n;
      return [m[0], GROUNDED_MARKS.has(k) ? clamp(m[1], ground[1] - 1, ground[1] + 1) : m[1], m[2]];
    };
    const guess = ctx.body,
      cache = new Map();
    ctx.body = (t) => {
      if (cache.has(t)) return cache.get(t);
      let b = null;
      try {
        const s = creature.state(t),
          g = (p) => {
            const v = vecOf(p);
            return isV(v) ? [v[0], v[1], v[2]] : null;
          };
        const h = g(s.face || s.head),
          d = g(s.headDir || (s.face && s.face.forward)),
          c = g(s.position);
        if (h && c)
          b = [
            c,
            h,
            d ? add(h, mul(norm(d), 1.8)) : h,
            add(h, [0, 1.2, 0]),
            g(s.tail),
            g(s.tail) && lerp3(c, g(s.tail), 1.12),
            g(s.wingL),
            g(s.wingR),
            add(c, [0, -3.5, 0]),
          ].filter((p) => p && len(sub(p, c)) < 40);
        if (b && len(sub(c, ctx.F.position(t))) > 60) b = null;
      } catch {
        b = null;
      }
      cache.set(t, b || guess(t));
      return cache.get(t);
    };
    const hz = 20,
      n = Math.ceil(duration * hz),
      off = [];
    for (let i = 0; i <= n; i++) {
      const t = i / hz,
        c = read('trunk', t),
        o = isV(c) ? sub(c, F.position(t)) : null;
      off.push(o && len(o) < 60 ? [o[0], o[1], o[2]] : off[i - 1] || [0, 0, 0]);
    }
    const live = (t) => {
      const f = clamp(t * hz, 0, n - 1e-6),
        i = f | 0;
      return add(F.position(t), lerp3(off[i], off[i + 1], f - i));
    };
    const follow = smoothed(live, -3, duration + 3, 0.5);
    ctx.live = live;
    rigs = SHOTS.map((S, i) => (S.at ? rigs[i] : makeRig(S, ctx, follow, solid)));
    ctx.body = guess;
    ctx.live = null;
    rigs.forEach((r, i) => {
      const c = r((shots[i].start + shots[i].end) / 2);
      shots[i].focus = c.focusDistance;
      if (c.fStop) shots[i].fStop = c.fStop;
    });
  };
  return {
    shots,
    perch,
    path,
    camera: (t) => rigs[indexAt(t)](t),
    flight,
    touchdown: TD,
    liftoff: LO,
    look,
    beats,
    center: F.position,
    fit,
    shotIndex: indexAt,
    fitInfo: () => rigs.map((r) => r.info),
  };
}

function __initBeforeBirds(E) {
  let done = false;
  const go = () => {
    if (!done && E.creature && typeof E.creature.state === 'function') {
      E.film.fit(E.creature);
      done = true;
    }
  };
  go();
  return { ready: go };
}

function stopFor(mm, focus, px) {
  const f = mm / 1000,
    lightF = (0.024 / (SENSOR_H / 1000)) * f;
  return clamp((lightF * lightF) / ((focus - lightF) * 0.024 * (px / 1080)), 0.5, 22);
}

const framed = (S) => {
  if (S.at || S.frame === false) return 0;
  const t = (S.start + S.end) / 2,
    b = meta.beats.find((q) => t >= q.start && t < q.end);
  return S.frame || (((b && b.framing) || 'full') === 'full' ? 0.9 : 0);
};

function onLava(ctx, C, P) {
  const d = norm(sub(P, C));
  let s = len(sub(P, C));
  for (let i = 0; i < 120 && s < 1600; i++) {
    const x = C[0] + d[0] * s,
      y = C[1] + d[1] * s,
      z = C[2] + d[2] * s,
      h = y - ctx.height(x, z);
    if (h < 0.8) return ctx.lava(x, z);
    s += Math.max(3, h * 0.8);
  }
  return false;
}

function makeRig(S, ctx, smooth, height) {
  const live = ctx.live || ctx.F.position;
  if (S.sm) smooth = smoothed(live, S.start - 1, S.end + 1, S.sm);
  const mid = lerp(S.start, S.end, 0.5),
    tRef = S.ref ?? mid;
  let anchor = null,
    focusFix = null;
  if (S.at) anchor = focusFix = add(ctx.vent, S.at);
  else if (S.on) {
    const m = ctx.mark(S.on, S.markT ?? mid),
      o = S.off || [0, 0, 0];
    anchor = add(sub(ctx.local(...o), ctx.ground), Array.from(m));
    focusFix = ctx.mark(S.focus || S.on, S.markT ?? mid);
  }
  let track_ = null;
  if (S.track && ctx.live) {
    const hz = 20,
      n = Math.ceil((S.end - S.start + 2) * hz),
      o = ctx.live ? sub(anchor, ctx.mark(S.on, S.markT ?? mid)) : [0, 0, 0],
      tab = [];
    for (let i = 0; i <= n; i++) tab.push(add(ctx.mark(S.on, S.start - 1 + i / hz), o));
    track_ = smoothed((t) => tab[clamp(Math.round((t - S.start + 1) * hz), 0, n)], S.start - 1, S.end + 1, S.track);
    focusFix = null;
  }
  const src0 =
    track_ || (anchor ? () => anchor : S.steady !== undefined ? steady(smooth, S.start, S.end, S.steady) : smooth);
  const src = S.lag && (!anchor || track_) ? (t) => src0(t - S.lag) : src0;
  const subj = S.up && !anchor ? (t) => add(src(t), [0, S.up, 0]) : src;
  const ref = subj(tRef),
    mmMid = pair(S.mm, 0.5);
  let az;
  if (S.rel !== undefined) {
    const h = ctx.F.yaw(tRef) / D2R;
    az = (Array.isArray(S.rel) ? S.rel : [S.rel, S.rel]).map((a) => a + h);
  } else if (S.az !== undefined) az = (Array.isArray(S.az) ? S.az : [S.az, S.az]).map((a) => a + (S.at ? 0 : ctx.turn));
  else {
    const a = backAz(ref, ctx.column, pair(S.dist, 0.5), pair(S.sep ?? 0, 0.5), lensFov(mmMid)),
      o = S.orbit ?? 0;
    az = [a - o / 2, a + o / 2];
    if (Array.isArray(S.sep))
      az = [S.start, S.end].map((t, i) =>
        backAz(lerp3(ref, subj(t), S.follow ?? 0), ctx.column, pair(S.dist, i), S.sep[i], lensFov(mmMid)),
      );
  }
  const follow = S.follow ?? 0,
    hold = S.hold ?? 0;
  const U = (t) => glide(clamp((t - S.start) / (S.end - S.start), -0.2, 1.2), S.ease);
  const raw = (t, k = 1, da = 0, dy = 0) => {
    const e = U(t);
    return add(add(lerp3(ref, subj(t), follow), mul(dirOf(lerp(az[0], az[1], e) + da), pair(S.dist, e) * k)), [
      0,
      pair(S.dy ?? 0, e) * k + dy,
      0,
    ]);
  };
  const minAgl = S.minAgl ?? 12,
    keep = S.keep ?? 25;
  let da = 0,
    dd = 0;
  if (S.avoid && ctx.lava) {
    const [A, Y, reach = 0.8] = S.avoid,
      n = 7,
      samples = [];
    for (let i = 0; i < n; i++) {
      const t = lerp(S.start, S.end, (i + 0.5) / n),
        b = ctx.body(t);
      samples.push([
        t,
        [
          b[0],
          b[1],
          lerp3(b[0], b[1], 0.5),
          ...b.slice(2, 7).map((p) => lerp3(b[0], p, reach)),
          add(b[0], [0, 3, 0]),
          b[0],
          b[1],
        ],
      ]);
    }
    const cost = (a, y) => {
      let c = 0;
      for (const [t, pts] of samples) {
        const C = raw(t, 1, a, y);
        C[1] = Math.max(C[1], height(C[0], C[2]) + minAgl);
        const v = sub(ctx.column, C),
          q = sub(pts[0], C);
        if (Math.abs(Math.atan2(v[0] * q[2] - v[2] * q[0], v[0] * q[0] + v[2] * q[2])) < 0.06) c += 2;
        for (const p of pts) if (onLava(ctx, C, p)) c++;
      }
      return c + (Math.abs(a) / (A || 1)) * 2.5 + (Math.abs(y) / (Y || 1)) * 2.5;
    };
    let best = cost(0, 0);
    if (best > 1)
      for (let i = -4; i <= 4; i++)
        for (let j = Y ? -1 : 0; j <= (Y ? 1 : 0); j++) {
          if (!i && !j) continue;
          const a = (A * i) / 4,
            y = Y * j,
            c = cost(a, y);
          if (c < best - 0.5) {
            best = c;
            da = a;
            dd = y;
          }
        }
  }
  const solve = (k) => {
    let raise = 0;
    for (let i = 0; i <= 16; i++) {
      const t = lerp(S.start, S.end, i / 16),
        C = raw(t, k, da, dd),
        P = anchor || live(t),
        d = len(sub(P, C));
      raise = Math.max(raise, height(C[0], C[2]) + minAgl - C[1]);
      const n = Math.ceil(d / clamp(d / 30, 1.5, 6));
      for (let j = 1; j < n; j++) {
        const s = j / n;
        if ((1 - s) * d < keep) break;
        const q = lerp3(C, P, s);
        raise = Math.max(raise, (height(q[0], q[2]) + 2 - q[1]) / (1 - s));
      }
    }
    return Math.min(raise, 300);
  };
  const fov = lensFov(mmMid);
  const eye = (t, k, raise) => add(raw(t, k, da, dd), [0, raise, 0]);
  const holdY = S.holdY ?? hold,
    aimAt = (t) => {
      const q = lerp3(subj(t), ref, hold);
      q[1] = lerp(subj(t)[1], ref[1], holdY);
      return q;
    };
  const aim = (t, C, ox, oy) => {
    const e = U(t);
    return aimDir(C, aimAt(t), fov, pair(S.sx ?? 0, e) + ox, pair(S.sy ?? 0, e) + oy);
  };
  const lim = framed(S);
  let k = 1,
    ox = 0,
    oy = 0,
    raise = solve(1);
  if (lim) {
    const n = Math.ceil((S.end - S.start) / 0.15),
      ext = [];
    for (let i = 0; i <= n; i++) {
      const t = lerp(S.start, S.end - 0.01, i / n);
      ext.push([t, ctx.body(t)]);
    }
    for (let it = 0; it < 5; it++) {
      let x0 = 1e9,
        x1 = -1e9,
        y0 = 1e9,
        y1 = -1e9;
      for (const [t, b] of ext) {
        const C = eye(t, k, raise),
          f = aim(t, C, ox, oy);
        for (const p of b) {
          const q = project(C, f, fov, p);
          if (!q) continue;
          x0 = Math.min(x0, q[0]);
          x1 = Math.max(x1, q[0]);
          y0 = Math.min(y0, q[1]);
          y1 = Math.max(y1, q[1]);
        }
      }
      const over = Math.max((x1 - x0) / (2 * lim), (y1 - y0) / (2 * lim));
      const fix = (a, b) => (b - a > 2 * lim ? -(a + b) / 2 : a < -lim ? -lim - a : b > lim ? lim - b : 0);
      const fx = fix(x0, x1),
        fy = fix(y0, y1);
      if (over <= 1.01 && Math.abs(fx) + Math.abs(fy) < 0.005) break;
      ox += fx / Math.max(1, over);
      oy += fy / Math.max(1, over);
      if (over > 1.01 && k < 1.6) {
        k = Math.min(1.6, k * over * 1.02);
        raise = solve(k);
      }
    }
  }
  const fStop = S.blur
    ? +stopFor(mmMid, Math.max(10, len(sub(focusFix || ctx.F.position(mid), eye(mid, k, raise)))), S.blur).toFixed(2)
    : 0;
  const rig = (t) => {
    const position = eye(t, k, raise),
      P = aimAt(t);
    let f = aim(t, position, ox, oy);
    if (!S.at) {
      let jx = 0,
        jy = 0;
      for (const [te, amp] of [
        [ctx.TD + 0.06, 2.2],
        [ctx.TD + 1.6, 0.4],
        [ctx.TD + 6.45, 0.6],
        [ctx.LO, 1.2],
      ]) {
        const d = t - te;
        if (d > 0 && d < 1.4 && te >= S.start) {
          const e = amp * Math.exp(-d * 4.5) * Math.min(1, d * 40);
          jy += e * (Math.sin(d * 31) + 0.4 * Math.sin(d * 53)) - 0.8 * amp * Math.exp(-d * 9) * Math.min(1, d * 30);
          jx += 0.5 * e * Math.sin(d * 23 + 1);
        }
      }
      for (const [a, b, amp] of S.rumble || []) {
        const e = amp * ss(a, a + 0.3, t) * (1 - ss(b - 0.4, b, t));
        jx += e * (Math.sin(t * 41) + 0.6 * Math.sin(t * 67));
        jy += e * (Math.sin(t * 47 + 2) + 0.6 * Math.sin(t * 59));
      }
      const hand = S.hand ?? 1,
        sh = 0.012 * (S.shake ?? 1),
        sc = Math.tan((fov * Math.PI) / 360);
      jx = jx * sh + hand * 0.008 * (Math.sin(t * 1.3) + 0.5 * Math.sin(t * 2.9 + 1));
      jy = jy * sh + hand * 0.006 * (Math.sin(t * 1.7 + 2) + 0.5 * Math.sin(t * 3.3));
      const r = norm([-f[2], 0, f[0]]);
      f = norm(add(add(f, mul(r, jx * sc)), [0, jy * sc, 0]));
    }
    const cam = {
      position,
      target: add(position, mul(f, len(sub(P, position)))),
      fovY: fov,
      focusDistance: Math.max(1, dot(sub(track_ ? track_(t) : focusFix || live(t), position), f)),
      focalMm: mmMid,
      sensorHeightMm: SENSOR_H,
    };
    if (fStop) cam.fStop = fStop;
    return cam;
  };
  rig.info = { name: S.name, az: az[0] + da, da, dd, pull: k, ox, oy, raise };
  return rig;
}

import { groundCams as __groundCams } from './ground-cams.js';
function createBeforeScale(o = {}) {
  return __groundCams(createOwn(o), o.W, o.duration ?? 30, meta, null);
}

import { scaleCams as __scaleCams } from './scale-cams.js';
export function create(o = {}) {
  return (__lifeFilm = __lifeCreate(o));
}
function __lifeCreate(o = {}) {
  return __scaleCams(createBeforeScale(o), o.W, o.duration ?? 30, meta, null);
}
import { courseFor as __courseFor } from '../creature/scale-course.js';
import { COURSE as __COURSE } from './scale-plan.js';
import { previewCourse as __preview } from './scale-cams.js';
__preview((film, ground) => __courseFor(__COURSE, film, { state: () => ({ right: [0, 0, 0] }) }, ground));

import { makeLife as __makeLife, lifeObjects as __lifeObjects } from '../world/life.js';
import { prepareFlock as __prepareFlock } from '../cues/birds/flock.js';
import __birdsOpt from '../cues/birds/opt.js';
export const objects = __lifeObjects;
let __lifeFilm = null;
export async function init(E) {
  const own = (await __initBeforeBirds(E)) || {},
    L = __makeLife(E, __lifeFilm?.planted || __lifeFilm || E.film);
  E.ravens = L;
  try {
    __prepareFlock(E, { sun: E.lightConfig?.sun, ...__birdsOpt }, __lifeFilm || E.film);
  } catch {}
  return {
    ...own,
    life: L,
    ready: async (...a) => {
      await own.ready?.(...a);
      await L.ready();
    },
    update: (fr) => {
      own.update?.(fr);
      L.update(fr);
    },
    dispose: () => {
      own.dispose?.();
      L.dispose();
    },
  };
}
