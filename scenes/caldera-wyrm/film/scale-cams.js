import { SHOTS, BEFORE as __BEFORE } from './scale-plan.js';
let preview = null;
export const previewCourse = (f) => {
  preview = f;
};

const SENSOR_H = 20.25,
  ASPECT = 16 / 9,
  D2R = Math.PI / 180;
const WINDOWS = [
  [0, 10.5],
  [24, 30],
];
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
const fovOf = (mm) => (360 / Math.PI) * Math.atan(SENSOR_H / 2 / mm);
const V = (p) => {
  const v = p && (p.position || p);
  return v && v.length >= 3 && Number.isFinite(v[0] + v[1] + v[2]) ? [v[0], v[1], v[2]] : null;
};
const near = (a, b) => Math.abs(a - b) < 1e-6;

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

function context(film, W, D) {
  const guide =
    film.center ||
    film.flight?.position ||
    ((t) => {
      const q = film.path(t);
      return q.center || q.position;
    });
  const height = (x, z) => {
    const h = W.height ? W.height(x, z) : W.ground(x, z);
    return Number.isFinite(h) ? h : 0;
  };
  const yaw = (t) => {
    const f = film.path(t).forward;
    return Math.atan2(f[2], f[0]);
  };
  const ctx = { W, D, guide, height, yaw, live: guide, vent: Array.from(W.vent || [163, 162, -182]), fitted: false };
  ctx.guess = (t) => {
    const c = ctx.live(t),
      a = yaw(t),
      f = [Math.cos(a), 0, Math.sin(a)],
      r = [-f[2], 0, f[0]];
    return [
      c,
      add(c, mul(f, 9)),
      add(c, mul(f, -12)),
      add(c, mul(r, 16)),
      add(c, mul(r, -16)),
      add(c, [0, 9, 0]),
      add(c, [0, -6, 0]),
    ];
  };
  ctx.body = ctx.guess;
  return ctx;
}
function fit(ctx, creature) {
  if (!creature || typeof creature.state !== 'function') return false;
  const C = creature.carry?.course;
  if (C) {
    ctx.guide = C.position;
    ctx.yaw = C.yaw;
    ctx.course = C;
  }
  const cache = new Map(),
    st = (t) => {
      const k = Math.round(clamp(t, 0, ctx.D) * 20);
      if (!cache.has(k)) {
        let s = null;
        try {
          s = creature.state(k / 20);
        } catch {
          s = null;
        }
        cache.set(k, s);
      }
      return cache.get(k);
    };
  const hz = 20,
    n = Math.ceil(ctx.D * hz),
    off = [];
  for (let i = 0; i <= n; i++) {
    const t = i / hz,
      s = st(t),
      c = s && V(s.position),
      o = c ? sub(c, ctx.guide(t)) : null;
    off.push(o && len(o) < 60 ? o : off[i - 1] || [0, 0, 0]);
  }
  ctx.live = (t) => {
    const f = clamp(t * hz, 0, n - 1e-6),
      i = f | 0;
    return add(ctx.guide(t), lerp3(off[i], off[i + 1], f - i));
  };
  ctx.body = (t) => {
    const s = st(t),
      c = s && V(s.position),
      h = s && V(s.face || s.head);
    if (!c || !h || len(sub(c, ctx.guide(t))) > 60) return ctx.guess(t);
    const tips = s.wingtips || [s.wingL, s.wingR],
      tail = V(s.tail);
    return [c, add(h, [0, 1.2, 0]), tail, V(tips[0]), V(tips[1]), add(c, [0, -3.5, 0])].filter(
      (p) => p && len(sub(p, c)) < 40,
    );
  };
  ctx.fitted = true;
  return true;
}

function makeRig(S, ctx) {
  const mid = (S.start + S.end) / 2,
    ref = S.ref ?? mid;
  const sm = smoothed(ctx.live, S.start - 2, S.end + 2, S.sm ?? 0.9);
  const line = smoothed(ctx.live, S.start - 2, S.end + 2, 1.5);
  const P0 = line(ref),
    a = S.heading !== undefined ? S.heading * D2R : ctx.yaw(ref),
    F = [Math.cos(a), 0, Math.sin(a)],
    R = [-F[2], 0, F[0]];
  const loc = (o) => [F[0] * o[0] + R[0] * o[1], o[2] || 0, F[2] * o[0] + R[2] * o[1]];
  const U = (t) => {
    const u = clamp((t - S.start) / (S.end - S.start), -0.1, 1.1);
    return lerp(u, ss(0, 1, u), S.ease ?? 0.3);
  };
  let base = add(P0, loc(S.off || [0, 0, 0]));
  if (S.agl !== undefined) base[1] = ctx.height(base[0], base[2]) + S.agl;
  const mv = loc(S.move || [0, 0, 0]),
    follow = S.follow ?? (S.off2 ? 1 : 0);
  let swing = () => [0, 0, 0];
  if (S.off2) {
    const a0 = Math.atan2(S.off[1], S.off[0]),
      a1 = Math.atan2(S.off2[1], S.off2[0]),
      r0 = Math.hypot(S.off[0], S.off[1]),
      r1 = Math.hypot(S.off2[0], S.off2[1]);
    let da = a1 - a0;
    if (da > Math.PI) da -= 2 * Math.PI;
    if (da < -Math.PI) da += 2 * Math.PI;
    swing = (t) => {
      const e = U(t),
        a = a0 + da * e,
        q = lerp(r0, r1, e);
      return loc([Math.cos(a) * q - S.off[0], Math.sin(a) * q - S.off[1], (S.off2[2] - S.off[2]) * e]);
    };
  }
  let raw = (t) => add(add(add(base, mul(mv, U(t) - U(ref))), swing(t)), mul(sub(line(t), P0), follow));
  if (S.az !== undefined) {
    const hd = smoothed(
        (t) => {
          const y = ctx.yaw(t);
          return [Math.cos(y), Math.sin(y), 0];
        },
        S.start - 1,
        S.end + 1,
        0.6,
      ),
      fo = S.follow ?? 1,
      turn = S.turn ?? 1;
    raw = (t) => {
      const e = U(t),
        h = hd(t);
      let d = Math.atan2(h[1], h[0]) - a;
      d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
      const az = a + d * turn + pair(S.az, e) * D2R,
        r = pair(S.dist, e),
        c = lerp3(P0, line(t), fo);
      return [c[0] + Math.cos(az) * r, c[1] + pair(S.dy ?? 0, e), c[2] + Math.sin(az) * r];
    };
  }
  let lift = 0;
  const minAgl = S.minAgl ?? 3;
  for (let i = 0; i <= 12; i++) {
    const t = lerp(S.start, S.end, i / 12),
      C = raw(t),
      P = line(t),
      d = len(sub(P, C));
    lift = Math.max(lift, ctx.height(C[0], C[2]) + minAgl - C[1]);
    const n = Math.ceil(d / 5);
    for (let j = 1; j < n; j++) {
      const s = j / n;
      if ((1 - s) * d < 15) break;
      const q = lerp3(C, P, s);
      lift = Math.max(lift, Math.min(80, (ctx.height(q[0], q[2]) + 2 - q[1]) / (1 - s)));
    }
  }
  const eye = (t) => add(raw(t), [0, lift, 0]);
  let mmAt = (t) => pair(S.mm, U(t));
  if (S.size) {
    const [l0, l1] = S.lim || [16, 60];
    mmAt = (t) => clamp((pair(S.size, U(t)) * 36 * len(sub(line(t), eye(t)))) / 34, l0, l1);
  }
  const aimRef = add(sm(S.aimAt ?? ref), loc(S.look || [0, 0, 0]));
  const hold = S.hold ?? 0,
    holdY = S.holdY ?? hold;
  const aimAt = (t) => {
    const s = add(sm(t - (S.lag || 0)), loc(S.look || [0, 0, 0])),
      q = lerp3(s, aimRef, hold);
    q[1] = lerp(s[1], aimRef[1], holdY);
    return q;
  };
  let ox = 0,
    oy = 0,
    track = null;
  const aim = (t, C) => {
    const e = U(t),
      q = track ? track(t) : [0, 0];
    return aimDir(C, aimAt(t), fovOf(mmAt(t)), pair(S.sx ?? 0, e) + ox + q[0], pair(S.sy ?? 0, e) + oy + q[1]);
  };
  if (S.frame) {
    const [lx, ly] = Array.isArray(S.frame) ? S.frame : [S.frame, S.frame],
      [f0, f1] = S.span || [S.start, S.end];
    const ext = [];
    for (let i = 0; i <= 24; i++) {
      const t = lerp(f0, f1 - 0.01, i / 24);
      ext.push([t, ctx.body(t)]);
    }
    for (let it = 0; it < 4; it++) {
      let x0 = 9,
        x1 = -9,
        y0 = 9,
        y1 = -9;
      for (const [t, b] of ext) {
        const C = eye(t),
          f = aim(t, C),
          fov = fovOf(mmAt(t));
        for (const p of b) {
          const q = project(C, f, fov, p);
          if (!q) continue;
          x0 = Math.min(x0, q[0]);
          x1 = Math.max(x1, q[0]);
          y0 = Math.min(y0, q[1]);
          y1 = Math.max(y1, q[1]);
        }
      }
      const fix = (p, q, l) => (q - p > 2 * l ? -(p + q) / 2 : p < -l ? -l - p : q > l ? l - q : 0);
      const fx = fix(x0, x1, lx),
        fy = fix(y0, y1, ly);
      if (Math.abs(fx) + Math.abs(fy) < 0.005) break;
      ox += fx;
      oy += fy;
    }
  }
  if (S.keep) {
    const [lx, ly] = Array.isArray(S.keep) ? S.keep : [S.keep, S.keep],
      n = 30,
      tab = [];
    for (let i = 0; i <= n; i++) {
      const t = lerp(S.start, S.end - 0.01, i / n),
        C = eye(t),
        f = aim(t, C),
        fov = fovOf(mmAt(t));
      let x0 = 9,
        x1 = -9,
        y0 = 9,
        y1 = -9;
      for (const p of ctx.body(t)) {
        const q = project(C, f, fov, p);
        if (!q) continue;
        x0 = Math.min(x0, q[0]);
        x1 = Math.max(x1, q[0]);
        y0 = Math.min(y0, q[1]);
        y1 = Math.max(y1, q[1]);
      }
      const fix = (p, q, l) => (q - p > 2 * l ? -(p + q) / 2 : p < -l ? -l - p : q > l ? l - q : 0);
      tab.push([fix(x0, x1, lx), fix(y0, y1, ly), 0]);
    }
    const w = S.wide ? Math.round((S.wide * n) / (S.end - S.start)) : 0;
    const held = w
      ? tab.map((_, i) =>
          [0, 1, 2].map((k) => {
            let m = 0;
            for (let j = Math.max(0, i - w); j <= Math.min(n, i + w); j++)
              if (Math.abs(tab[j][k]) > Math.abs(m)) m = tab[j][k];
            return m;
          }),
        )
      : tab;
    const at = (t) => {
      const f = clamp(((t - S.start) / (S.end - S.start)) * n, 0, n - 1e-6),
        i = f | 0;
      return lerp3(held[i], held[i + 1], f - i);
    };
    track = smoothed(at, S.start - 0.5, S.end + 0.5, 0.45);
  }
  const rig = (t) => {
    const position = eye(t),
      P = aimAt(t),
      mm = mmAt(t),
      fov = fovOf(mm);
    let f = aim(t, position);
    const hand = (S.hand ?? 0.5) * Math.tan((fov * Math.PI) / 360),
      r = norm([-f[2], 0, f[0]]);
    const near_ = S.buffet
      ? S.buffet * (1 - ss(25, 70, len(sub(line(t), position)))) * Math.tan((fov * Math.PI) / 360) * 0.012
      : 0;
    const bx = near_ * (Math.sin(t * 17) + 0.6 * Math.sin(t * 29 + 1)),
      by = near_ * (Math.sin(t * 21 + 2) + 0.6 * Math.sin(t * 33));
    f = norm(
      add(add(f, mul(r, bx + hand * 0.008 * (Math.sin(t * 1.3) + 0.5 * Math.sin(t * 2.9 + 1)))), [
        0,
        by + hand * 0.006 * (Math.sin(t * 1.7 + 2) + 0.5 * Math.sin(t * 3.3)),
        0,
      ]),
    );
    const cam = {
      position,
      target: add(position, mul(f, len(sub(P, position)))),
      fovY: fov,
      focusDistance: Math.max(1, dot(sub(ctx.live(t), position), f)),
      focalMm: mm,
      sensorHeightMm: SENSOR_H,
    };
    if (S.roll) {
      const a = pair(S.roll, U(t)) * D2R,
        rr = norm([-f[2], 0, f[0]]),
        u = cross(rr, f);
      cam.up = add(mul(u, Math.cos(a)), mul(rr, Math.sin(a)));
    }
    return cam;
  };
  rig.info = { name: S.name, lift, ox, oy, eye: eye(ref) };
  return rig;
}

export function scaleCams(film, W, duration, meta, only = null) {
  let ctx;
  try {
    ctx = context(film, W, duration);
  } catch (e) {
    console.warn('scale cameras skipped:', e);
    return film;
  }
  const own = film.shots,
    ownCam = film.camera,
    ownFit = film.fit,
    ownIndex = film.shotIndex,
    ownInfo = film.fitInfo;
  const shots = own.map((s) => Object.defineProperties({}, Object.getOwnPropertyDescriptors(s))),
    rigs = [];
  const beats = (meta.beats || []).map((b) => ({ ...b }));
  for (const [w0, w1] of WINDOWS) {
    const list = SHOTS.filter((S) => S.start >= w0 - 1e-6 && S.end <= w1 + 1e-6);
    if (!list.length) continue;
    const a = list[0].start,
      b = list[list.length - 1].end;
    const idx = own.map((s, i) => i).filter((i) => own[i].start >= a - 1e-6 && own[i].end <= b + 1e-6);
    if (idx.length !== list.length || !near(own[idx[0]].start, a) || !near(own[idx[idx.length - 1]].end, b)) {
      console.warn('scale cameras: left', a, b, 'alone');
      continue;
    }
    const moved = list.some((S, k) => !near(S.start, own[idx[k]].start));
    const use = list.map((S) => !S.kept && (!only || only.includes(S.name)));
    if (moved && use.includes(false)) continue;
    list.forEach((S, k) => {
      if (!use[k]) return;
      const i = idx[k],
        o = own[i];
      const bt = beats.find((q) => near(q.start, o.start) && near(q.end, o.end));
      if (bt) {
        bt.start = S.start;
        bt.end = S.end;
        bt.key = S.key ?? +((S.start + S.end) / 2).toFixed(2);
        if (S.framing) bt.framing = S.framing;
        else delete bt.framing;
      }
      rigs[i] = { spec: S, rig: makeRig(S, ctx) };
      const c = rigs[i].rig((S.start + S.end) / 2);
      const s = {
        name: S.name,
        start: S.start,
        end: S.end,
        exposure: o.exposure ?? 1,
        shutter: o.shutter ?? 0.22,
        focalMm: c.focalMm,
        sensorHeightMm: SENSOR_H,
        focus: c.focusDistance,
        intent: S.intent,
      };
      Object.defineProperty(s, 'camera', { value: (t) => rigs[i].rig(t) });
      shots[i] = s;
    });
  }
  if (!rigs.length && !(only === null || only.includes('course'))) return film;
  const indexAt = (t) => {
    let i = 0;
    while (i < shots.length - 1 && t >= shots[i].end) i++;
    return i;
  };
  const refit = (creature) => {
    if (ownFit) ownFit(creature.kept ? Object.assign({}, creature, { state: creature.kept.state }) : creature);
    own.forEach((s, i) => {
      if (!rigs[i]) {
        shots[i].focus = s.focus;
        if (s.fStop) shots[i].fStop = s.fStop;
      }
    });
    if (ctx.fitted || !fit(ctx, creature)) return;
    rigs.forEach((r, i) => {
      r.rig = makeRig(r.spec, ctx);
      shots[i].focus = r.rig((r.spec.start + r.spec.end) / 2).focusDistance;
    });
  };
  const cam = (t) => {
    const r = rigs[indexAt(t)];
    return r ? r.rig(t) : ownCam(t);
  };
  const was = [];
  const wasCam = (t) => {
    const i = indexAt(t),
      r = rigs[i],
      b = r && __BEFORE[r.spec.name];
    if (!b) return cam(t);
    if (!was[i] || was[i].of !== r.rig) was[i] = { of: r.rig, rig: makeRig(b, ctx) };
    return was[i].rig(t);
  };
  if (preview && (only === null || only.includes('course')) && typeof film.path === 'function') {
    try {
      const C = preview(film, (x, z) => {
        const h = W.ground ? W.ground(x, z) : W.height(x, z);
        return Number.isFinite(h) ? h : 0;
      });
      if (C) {
        ctx.guide = C.position;
        ctx.yaw = C.yaw;
        ctx.course = C;
        ctx.live = C.position;
        rigs.forEach((r) => {
          r.rig = makeRig(r.spec, ctx);
        });
      }
    } catch (e) {
      console.warn('course preview skipped:', e);
    }
  }
  const prev = film.layout || film,
    prevShots = prev.shots,
    prevCam = prev.camera,
    prevIndex = prev.shotIndex,
    prevInfo = prev.fitInfo,
    prevBeats = prev.beats,
    prevMeta = prev.meta;
  const kept = {
    path: film.path,
    shots: prevShots,
    camera: prevCam,
    shotIndex: prevIndex,
    fit: refit,
    fitInfo: prevInfo,
    beats: prevBeats || meta.beats,
    meta: prevMeta || { ...meta },
    rendered: {
      camera: cam,
      shots,
      path: (t) => {
        const q = film.path(t),
          C = ctx.course;
        if (!C || !C.active(t)) return q;
        const p = C.position(t),
          a = C.yaw(t),
          v = C.velocity(t),
          h = Math.hypot(v[0], v[2]) || 1;
        return {
          ...q,
          position: p,
          center: p,
          velocity: v,
          forward: norm([Math.cos(a), clamp(v[1] / h, -0.3, 0.3), Math.sin(a)]),
          bank: C.bank(t),
        };
      },
    },
  };
  const out = Object.assign({}, film);
  const layout = new Proxy(out, {
    get: (o, k) => (Object.hasOwn(kept, k) ? kept[k] : o[k]),
    getOwnPropertyDescriptor: (o, k) => {
      const d = Reflect.getOwnPropertyDescriptor(o, k);
      return d && Object.hasOwn(kept, k) ? { ...d, value: kept[k] } : d;
    },
  });
  meta.beats = beats;
  Object.assign(out, {
    shots,
    shotIndex: indexAt,
    fit: refit,
    camera: cam,
    fitInfo: () => (ownInfo ? ownInfo() : own.map(() => ({}))).map((q, i) => (rigs[i] ? rigs[i].rig.info : q)),
  });
  if (typeof film.path === 'function') out.path = kept.rendered.path;
  Object.defineProperty(out, 'layout', { value: layout, configurable: true });
  Object.defineProperty(out, 'planted', {
    value: new Proxy(out, { get: (o, k) => (k === 'camera' ? wasCam : o[k]) }),
    configurable: true,
  });
  return out;
}
