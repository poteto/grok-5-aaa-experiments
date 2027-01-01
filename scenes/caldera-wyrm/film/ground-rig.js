const D2R = Math.PI / 180,
  SENSOR_H = 20.25,
  ASPECT = 16 / 9;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const pair = (v, u) => (Array.isArray(v) ? lerp(v[0], v[1], u) : v);
const dirOf = (deg) => [Math.cos(deg * D2R), 0, Math.sin(deg * D2R)];
const fovOf = (mm) => (360 / Math.PI) * Math.atan(SENSOR_H / 2 / mm);
const vecOf = (p) => p && (p.position || p);
const isV = (p) => p && p.length >= 3 && Number.isFinite(p[0] + p[1] + p[2]);
const V = (p) => {
  const v = vecOf(p);
  return isV(v) ? [v[0], v[1], v[2]] : null;
};
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

function aimDir(C, P, fov, sx, sy) {
  const ty = Math.tan((fov * Math.PI) / 360),
    q = norm([sx * ty * ASPECT, sy * ty, 1]),
    d = norm(sub(P, C));
  const R = Math.hypot(q[1], q[2]),
    phi = Math.atan2(q[1], q[2]);
  const pitch = Math.asin(clamp(d[1] / R, -1, 1)) - phi;
  const yaw = Math.atan2(d[0], d[2]) - Math.atan2(-q[0], -q[1] * Math.sin(pitch) + q[2] * Math.cos(pitch));
  return [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
}
function project(C, f, fov, P) {
  const ty = Math.tan((fov * Math.PI) / 360),
    d = sub(P, C),
    z = dot(d, f);
  if (z <= 0.1) return null;
  const r = norm([-f[2], 0, f[0]]),
    u = cross(r, f);
  return [dot(d, r) / (z * ty * ASPECT), dot(d, u) / (z * ty)];
}
function backAz(P, B, d, sep, fov) {
  const want = Math.atan(sep * Math.tan((fov * Math.PI) / 360) * ASPECT);
  const bx = B[0] - P[0],
    bz = B[2] - P[2],
    base = Math.atan2(-bz, -bx);
  const sepAt = (th) => {
    const cx = Math.cos(base + th) * d,
      cz = Math.sin(base + th) * d,
      a = Math.atan2(bz - cz, bx - cx) - Math.atan2(-cz, -cx);
    return Math.atan2(Math.sin(a), Math.cos(a));
  };
  let lo = -1.4,
    hi = 1.4;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (sepAt(m) > want) lo = m;
    else hi = m;
  }
  return (base + (lo + hi) / 2) / D2R;
}

function smoothed(fn, t0, t1, sigma, hz = 20) {
  const n = Math.ceil((t1 - t0) * hz) + 1,
    r = Math.ceil(sigma * 3 * hz),
    raw = [];
  for (let i = -r; i < n + r; i++) raw.push(fn(t0 + i / hz));
  const w = [];
  let ws = 0;
  for (let k = -r; k <= r; k++) {
    const v = Math.exp(-0.5 * (k / (sigma * hz)) ** 2);
    w.push(v);
    ws += v;
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = [0, 0, 0];
    for (let k = 0; k < w.length; k++) {
      const p = raw[i + k];
      s[0] += p[0] * w[k];
      s[1] += p[1] * w[k];
      s[2] += p[2] * w[k];
    }
    out.push(mul(s, 1 / ws));
  }
  return (t) => {
    const f = clamp((t - t0) * hz, 1, n - 2.001),
      i = f | 0,
      u = f - i,
      a = out[i - 1],
      b = out[i],
      c = out[i + 1],
      d = out[i + 2];
    return [0, 1, 2].map(
      (j) =>
        b[j] +
        0.5 * u * (c[j] - a[j] + u * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + u * (3 * (b[j] - c[j]) + d[j] - a[j]))),
    );
  };
}
function steady(fn, a, b, k) {
  const n = 16,
    m = [0, 0, 0],
    q = [0, 0, 0],
    c = (a + b) / 2;
  let v = 0;
  for (let i = 0; i <= n; i++) {
    const t = a + ((b - a) * i) / n,
      p = fn(t);
    v += (t - c) ** 2;
    for (let j = 0; j < 3; j++) {
      m[j] += p[j] / (n + 1);
      q[j] += p[j] * (t - c);
    }
  }
  const sp = mul(q, 1 / v);
  return (t) => lerp3(add(m, mul(sp, t - c)), fn(t), k);
}
function stopFor(mm, focus, px) {
  const f = mm / 1000,
    lightF = (0.024 / (SENSOR_H / 1000)) * f;
  return clamp((lightF * lightF) / ((focus - lightF) * 0.024 * (px / 1080)), 0.5, 22);
}

export function makeContext(film, W, duration) {
  const height = (x, z) => {
    const h = W.height ? W.height(x, z) : W.ground(x, z);
    return Number.isFinite(h) ? h : 0;
  };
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
  const fl = film.flight || {},
    TD = film.touchdown ?? fl.touchdown ?? 12.5,
    LO = film.liftoff ?? fl.liftoff ?? 21.3;
  const guide =
    film.center ||
    fl.position ||
    ((t) => {
      const q = film.path(t);
      return q.center || q.position;
    });
  const ground = Array.from(film.perch.position).slice(0, 3),
    hd = film.perch.forward || film.perch.heading;
  const heading = norm([hd[0], 0, hd[2]]),
    right = [-heading[2], 0, heading[0]];
  const vent = Array.from(W.vent || [163, 162, -182]);
  const yaw = (t) => {
    const f = film.path(t).forward;
    return Math.atan2(f[2], f[0]) / D2R;
  };
  const ctx = {
    TD,
    LO,
    duration,
    ground,
    vent,
    column: add(vent, [0, 60, 0]),
    height,
    solid,
    guide,
    yaw,
    live: guide,
    fitted: false,
    local: (f, r, u) => [heading[0] * f + right[0] * r, u, heading[2] * f + right[2] * r],
  };
  const MARKS = { trunk: [0, 0, 4.0], head: [8.5, 0.8, 5.9], chest: [2.7, 0, 4.2] };
  ctx.nominal = (k) => add(ground, ctx.local(...MARKS[k]));
  ctx.mark = (k) => ctx.nominal(k);
  ctx.guess = (t) => {
    const c = guide(t),
      a = yaw(t),
      f = dirOf(a),
      r = dirOf(a + 90),
      fold = film.path(t).fold || 0,
      w = 17 - 11 * fold,
      h = 11 * (1 - fold) + 2;
    return {
      c,
      pts: [
        c,
        add(c, mul(f, 9)),
        add(c, mul(f, -12)),
        add(c, mul(r, w)),
        add(c, mul(r, -w)),
        add(c, [0, h, 0]),
        add(c, [0, -4.5, 0]),
      ],
    };
  };
  ctx.body = ctx.guess;
  return ctx;
}

export function fitContext(ctx, creature) {
  if (!creature || typeof creature.state !== 'function') return false;
  const cache = new Map(),
    st = (t) => {
      const k = Math.round(t * 40);
      if (!cache.has(k)) {
        let s = null;
        try {
          s = creature.state(k / 40);
        } catch {
          s = null;
        }
        cache.set(k, s);
      }
      return cache.get(k);
    };
  const read = (k, t) => {
    const s = st(t);
    if (!s) return null;
    return V(k === 'head' ? s.face || s.head : k === 'chest' ? s.chest : s.position);
  };
  ctx.mark = (k, t) => {
    const n = ctx.nominal(k),
      m = read(k, t);
    return m && len(sub(m, n)) < 16 ? m : n;
  };
  ctx.body = (t) => {
    const s = st(t),
      c = s && V(s.position),
      h = s && V(s.face || s.head);
    if (!c || !h || len(sub(c, ctx.guide(t))) > 60) return ctx.guess(t);
    const d = V(s.headDir || (s.face && s.face.forward)),
      tail = V(s.tail),
      tips = s.wingtips || [s.wingL, s.wingR];
    const L = V(tips[0]),
      R = V(tips[1]),
      ch = V(s.chest) || c;
    const feet = (Array.isArray(s.feet) ? s.feet : []).map(V).filter(Boolean);
    const pts = [
      c,
      h,
      d ? add(h, mul(norm(d), 2)) : h,
      add(h, [0, 1.5, 0]),
      tail,
      tail && lerp3(c, tail, 1.1),
      L,
      R,
      L && add(L, [0, 0.8, 0]),
      R && add(R, [0, 0.8, 0]),
      ...feet,
      add(c, [0, -4, 0]),
    ].filter((p) => p && len(sub(p, c)) < 40);
    return { c, ch, L, R, tail, pts, fold: s.fold || 0 };
  };
  const hz = 20,
    n = Math.ceil(ctx.duration * hz),
    off = [];
  for (let i = 0; i <= n; i++) {
    const t = i / hz,
      c = read('trunk', t),
      o = c ? sub(c, ctx.guide(t)) : null;
    off.push(o && len(o) < 60 ? o : off[i - 1] || [0, 0, 0]);
  }
  ctx.live = (t) => {
    const f = clamp(t * hz, 0, n - 1e-6),
      i = f | 0;
    return add(ctx.guide(t), lerp3(off[i], off[i + 1], f - i));
  };
  ctx.fitted = true;
  return true;
}

function wingArea(b, v) {
  if (!b.L || !b.R) return 0;
  const f = b.tail ? norm(sub(b.c, b.tail)) : [1, 0, 0],
    back = add(b.c, mul(f, -5)),
    front = add(b.ch, mul(f, 2));
  return (
    Math.abs(dot(cross(sub(b.L, front), sub(back, front)), v)) / 2 +
    Math.abs(dot(cross(sub(b.R, front), sub(back, front)), v)) / 2
  );
}

export function makeRig(S, ctx) {
  if (S.folded && ctx.fitted) {
    let span = 0,
      seen = false;
    for (let t = S.start; t <= S.end; t += 0.125) {
      const b = ctx.body(t);
      if (b.L && b.R) {
        seen = true;
        span = Math.max(span, Math.hypot(b.L[0] - b.R[0], b.L[2] - b.R[2]));
      }
    }
    if (seen && span < 8) S = { ...S, ...S.folded };
  }
  const mid = lerp(S.start, S.end, 0.5),
    tRef = S.ref ?? mid,
    mm = pair(S.mm, 0.5),
    fov = fovOf(mm);
  const ease = S.ease ?? 0.3,
    U = (t) => {
      const u = clamp((t - S.start) / (S.end - S.start), -0.2, 1.2);
      return lerp(u, ss(0, 1, u), ease);
    };
  let anchor = null,
    focusFix = null,
    src;
  if (S.at) {
    anchor = focusFix = add(ctx.vent, S.at);
    src = () => anchor;
  } else if (S.on) {
    const o = ctx.local(...(S.off || [0, 0, 0])),
      m = ctx.mark(S.on, S.markT ?? mid);
    anchor = add(m, o);
    focusFix = ctx.mark(S.focus || S.on, S.markT ?? mid);
    src = () => anchor;
    if (S.track && ctx.fitted) {
      const hz = 10,
        n = Math.ceil((S.end - S.start + 4) * hz),
        tab = [];
      for (let i = 0; i <= n; i++) tab.push(add(ctx.mark(S.on, clamp(S.start - 2 + i / hz, 0, ctx.duration)), o));
      src = smoothed(
        (t) => {
          const q = clamp((t - S.start + 2) * hz, 0, n - 1e-6),
            i = q | 0;
          return lerp3(tab[i], tab[i + 1], q - i);
        },
        S.start - 1,
        S.end + 1,
        S.track,
      );
      focusFix = null;
    }
  } else {
    const sm = smoothed(ctx.live, S.start - 1, S.end + 1, S.sm ?? 0.8);
    const s0 = S.steady !== undefined ? steady(sm, S.start, S.end, S.steady) : sm;
    src = (t) => add(s0(t - (S.lag || 0)), [0, S.up || 0, 0]);
  }
  const ref = src(tRef);
  let az;
  const h0 = ctx.yaw(tRef);
  if (S.rel !== undefined) az = (Array.isArray(S.rel) ? S.rel : [S.rel, S.rel]).map((a) => a + h0);
  else if (S.az !== undefined) az = Array.isArray(S.az) ? S.az : [S.az, S.az];
  else {
    const a = backAz(ref, ctx.column, pair(S.dist, 0.5), S.sep ?? 0, fov),
      o = S.orbit ?? 0;
    az = [a - o / 2, a + o / 2];
  }
  if (S.keepSide !== false && !S.at)
    az = az.map((a) => {
      const r = wrap(a - h0);
      return h0 + clamp(r, S.minRel ?? 35, S.maxRel ?? 145);
    });
  const swing = S.swing ? smoothed((t) => [wrap(ctx.yaw(t) - h0), 0, 0], S.start - 1, S.end + 1, 0.8) : null;
  const follow = S.follow ?? 0,
    hold = S.hold ?? 0,
    holdY = S.holdY ?? hold,
    minAgl = S.minAgl ?? 10,
    keep = S.keep ?? 14;
  let da = 0,
    dd = 0;
  if (S.seek && ctx.fitted) {
    const [A, Y] = S.seek,
      B = [];
    for (let t = S.start + 0.1; t < S.end; t += 0.15) B.push(ctx.body(t));
    const merit = (a, y) => {
      const th = lerp(az[0], az[1], 0.5) + a,
        v = norm(add(mul(dirOf(th), pair(S.dist, 0.5)), [0, pair(S.dy ?? 0, 0.5) + y, 0]));
      const ar = B.map((b) => wingArea(b, v)).sort((p, q) => p - q),
        mean = ar.reduce((s, x) => s + x, 0) / ar.length;
      return (
        (0.5 * mean + 0.5 * ar[Math.floor(ar.length * 0.15)]) * (1 - 0.06 * Math.hypot(a / (A || 1), y / (Y || 1)))
      );
    };
    let best = merit(0, 0);
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        const a = (A * i) / 2,
          y = (Y * j) / 2,
          s = merit(a, y);
        if (s > best * 1.02) {
          best = s;
          da = a;
          dd = y;
        }
      }
  }
  const G = S.settle ? (t) => ss(S.settle[0], S.settle[1], t) : U;
  const raw = (t, k) => {
    const e = U(t),
      a = lerp(az[0], az[1], e) + da + (swing ? swing(t)[0] * S.swing : 0);
    return add(add(lerp3(ref, src(t), follow), mul(dirOf(a), pair(S.dist, e) * k)), [
      0,
      (pair(S.dy ?? 0, G(t)) + dd) * k,
      0,
    ]);
  };
  const solve = (k) => {
    let raise = 0;
    for (let i = 0; i <= 16; i++) {
      const t = lerp(S.start, S.end, i / 16),
        C = raw(t, k),
        P = anchor || ctx.live(t),
        d = len(sub(P, C));
      raise = Math.max(raise, ctx.solid(C[0], C[2]) + minAgl - C[1]);
      const n = Math.ceil(d / clamp(d / 30, 1.5, 6));
      for (let j = 1; j < n; j++) {
        const s = j / n;
        if ((1 - s) * d < keep) break;
        const q = lerp3(C, P, s);
        raise = Math.max(raise, (ctx.solid(q[0], q[2]) + 2 - q[1]) / (1 - s));
      }
    }
    return Math.min(raise, 300);
  };
  const aimAt = (t) => {
    const s = src(t),
      q = lerp3(s, ref, hold);
    q[1] = lerp(s[1], ref[1], holdY);
    return q;
  };
  let k = 1,
    raise = solve(1),
    ox = 0,
    oy = 0,
    squeeze = 1;
  const sxm = pair(S.sx ?? 0, 0.5),
    sym = pair(S.sy ?? 0, 0.5);
  const place = (t) => {
    const e = U(t);
    return [sxm + (pair(S.sx ?? 0, e) - sxm) * squeeze + ox, sym + (pair(S.sy ?? 0, G(t)) - sym) * squeeze + oy];
  };
  const eye = (t) => add(raw(t, k), [0, raise, 0]);
  const aim = (t, C) => {
    const [x, y] = place(t);
    return aimDir(C, aimAt(t), fov, x, y);
  };
  const lim = S.at || S.frame === false ? 0 : S.frame || 0.9;
  if (lim) {
    const [f0, f1] = S.frameSpan || [S.start, S.end],
      n = Math.ceil((f1 - f0) / 0.125),
      ext = [];
    for (let i = 0; i <= n; i++) {
      const t = lerp(f0, f1 - 0.01, i / n);
      ext.push([t, ctx.body(t).pts]);
    }
    const lx = Array.isArray(lim) ? lim[0] : lim,
      ly = Array.isArray(lim) ? lim[1] : lim;
    for (let it = 0; it < 8; it++) {
      let x0 = 1e9,
        x1 = -1e9,
        y0 = 1e9,
        y1 = -1e9,
        over = 0;
      for (const [t, b] of ext) {
        const C = eye(t),
          f = aim(t, C);
        let a0 = 1e9,
          a1 = -1e9,
          b0 = 1e9,
          b1 = -1e9;
        for (const p of b) {
          const q = project(C, f, fov, p);
          if (!q) continue;
          a0 = Math.min(a0, q[0]);
          a1 = Math.max(a1, q[0]);
          b0 = Math.min(b0, q[1]);
          b1 = Math.max(b1, q[1]);
        }
        over = Math.max(over, (a1 - a0) / (2 * lx), (b1 - b0) / (2 * ly));
        x0 = Math.min(x0, a0);
        x1 = Math.max(x1, a1);
        y0 = Math.min(y0, b0);
        y1 = Math.max(y1, b1);
      }
      const all = Math.max((x1 - x0) / (2 * lx), (y1 - y0) / (2 * ly));
      const fix = (a, b, l) => (b - a > 2 * l ? -(a + b) / 2 : a < -l ? -l - a : b > l ? l - b : 0);
      const fx = fix(x0, x1, lx),
        fy = fix(y0, y1, ly);
      if (all <= 1.01 && Math.abs(fx) + Math.abs(fy) < 0.005) break;
      if (all > 1.01 && over <= 1 && squeeze > 0.5 && Array.isArray(S.sx)) {
        squeeze = Math.max(0.5, squeeze - 0.15);
        ox += fx * 0.7;
        oy += fy * 0.7;
        continue;
      }
      if (all > 1.01 && k < (S.maxPull ?? 1.5)) {
        const g = Math.min((S.maxPull ?? 1.5) / k, all * 1.02);
        k *= g;
        raise = solve(k);
        ox = (ox + fx) / g;
        oy = (oy + fy) / g;
        continue;
      }
      ox += fx;
      oy += fy;
    }
  }
  const focusAt = (t) => focusFix || (S.on ? src(t) : ctx.live(t));
  const fStop = S.blur ? +stopFor(mm, Math.max(10, len(sub(focusAt(mid), eye(mid)))), S.blur).toFixed(2) : 0;
  const rig = (t) => {
    const position = eye(t),
      P = aimAt(t);
    let f = aim(t, position);
    if (!S.at) {
      let jx = 0,
        jy = 0;
      for (const [te, amp] of [
        [ctx.TD + 0.06, 1.8],
        [ctx.TD + 1.6, 0.35],
        [ctx.TD + 6.45, 0.5],
        [ctx.LO, 1.0],
      ]) {
        const d = t - te;
        if (d > 0 && d < 1.4 && te >= S.start) {
          const e = amp * Math.exp(-d * 4.5) * Math.min(1, d * 40);
          jy += e * (Math.sin(d * 31) + 0.4 * Math.sin(d * 53)) - 0.8 * amp * Math.exp(-d * 9) * Math.min(1, d * 30);
          jx += 0.5 * e * Math.sin(d * 23 + 1);
        }
      }
      const hand = S.hand ?? 0.6,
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
      focusDistance: Math.max(1, dot(sub(focusAt(t), position), f)),
      focalMm: mm,
      sensorHeightMm: SENSOR_H,
    };
    if (fStop) cam.fStop = fStop;
    return cam;
  };
  rig.info = {
    name: S.name,
    az: az[0] + da,
    az1: az[1] + da,
    rel: wrap(az[0] + da - h0),
    da,
    dd,
    pull: k,
    ox,
    oy,
    squeeze,
    raise,
  };
  return rig;
}
