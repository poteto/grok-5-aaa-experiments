import { clamp, sstep } from './rand.js';

const vec = (v) => {
  if (!v) return null;
  if (v.position) v = v.position;
  if (v.length >= 3 && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]))
    return [v[0], v[1], v[2]];
  if (Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) return [v.x, v.y, v.z];
  return null;
};
const flat = (v) => {
  const a = vec(v);
  if (!a) return null;
  const l = Math.hypot(a[0], a[2]);
  return l > 1e-3 ? [a[0] / l, a[2] / l] : null;
};

export function groundFn(E) {
  const W = E.W;
  if (typeof W.ground === 'function') return (x, z) => W.ground(x, z);
  return (x, z) => W.height(x, z);
}

function impact(ground, p, dir, speed, radius, clearance) {
  const d = vec(dir) || [0, -1, 0];
  const g0 = ground(p[0], p[2]);
  const c = Number.isFinite(clearance) ? clearance : p[1] - g0;
  const reach = sstep(40, 11, c) * sstep(5, 19, speed ?? 15);
  const fall = clamp(c, 0, 30),
    k = d[1] < -0.2 ? fall / -d[1] : 0;
  let ox = d[0] * k,
    oz = d[2] * k;
  const ol = Math.hypot(ox, oz);
  if (ol > 18) {
    ox *= 18 / ol;
    oz *= 18 / ol;
  }
  const x = p[0] + ox,
    z = p[2] + oz,
    hl = Math.hypot(d[0], d[2]);
  return {
    p: [x, ground(x, z), z],
    from: p,
    jet: d,
    speed: (speed ?? 15) * 0.8,
    s: reach,
    delay: Math.min(0.8, (0.6 * fall) / Math.max(speed || 14, 8)),
    dir: hl > 0.05 ? [d[0] / hl, d[2] / hl] : null,
    push: clamp(hl, 0, 0.8),
    radius: clamp(radius || 12, 6, 20),
  };
}

export function collectBursts(E, shared, phys) {
  const given = Array.isArray(shared.bursts);
  const R = given || !phys?.washes || !phys?.impacts ? fromCreature(E, shared) : { source: '', list: [] };
  if (!phys || given) return R;
  const ground = groundFn(E),
    dur = E.duration || 30;
  let strokes = R.list.filter((b) => b.kind === 'stroke'),
    puffs = R.list.filter((b) => b.kind === 'contact');
  if (phys.washes)
    strokes = phys.washes
      .map((w) => {
        const p = vec(w.position) || vec(w.hit),
          I = impact(ground, p, w.direction, w.speed, w.radius, w.clearance);
        let hit = vec(w.hit);
        const d = vec(w.direction),
          hl = d ? Math.hypot(d[0], d[2]) / (Math.hypot(...d) || 1) : 0;
        let late = Number.isFinite(w.delay) ? clamp(w.delay, 0, 1.5) : I.delay,
          hs = w.hitSpeed,
          cl = w.clearance ?? 0;
        const left = (phys.impacts || []).some(
          (e) =>
            e.kind === 'pushoff' &&
            w.t > e.t &&
            w.t - e.t < 2.5 &&
            Math.hypot(e.position[0] - p[0], e.position[2] - p[2]) < 25,
        );
        const shelf =
          hit && Number.isFinite(hs) && Number.isFinite(w.delay) && w.speed
            ? overEdge(ground, p, hit, d, w.speed, w.radius || 12, left)
            : null;
        if (shelf) ({ hit, late, hs, cl } = shelf);
        if (left) late -= Math.min(late * 1.0, (w.duration || 0.8) * 0.75) * sstep(3.0, 5.5, cl);
        let s =
          (Number.isFinite(hs)
            ? sstep(6, left ? 14 : 16, hs) * (left ? sstep(20, 11, cl) : sstep(14, 6, cl))
            : I.s * sstep(14, 6, cl)) * (shelf ? shelf.cover : 1);
        const touch = (phys.impacts || []).filter(
          (e) =>
            e.kind === 'footfall' &&
            !e.gentle &&
            e.strength > 0.55 &&
            e.t - w.t > 0.5 &&
            e.t - w.t < 2.4 &&
            hit &&
            Math.hypot(e.position[0] - hit[0], e.position[2] - hit[2]) < 22 &&
            Math.abs(e.position[1] - hit[1]) < 5,
        )[0];
        let pre = false;
        if (touch && s < 0.4 && Number.isFinite(hs) && hs > 5) {
          s = 0.4 + 0.2 * sstep(5, 12, hs);
          late = Math.max(late, touch.t - w.t);
          pre = true;
        }
        return {
          ...I,
          s,
          pre,
          p: hit || I.p,
          from: p,
          jet: vec(w.direction),
          speed: hs || w.speed,
          dir: flat(d),
          push: Math.min(hl, 0.8),
          t: w.t + late,
          dur: w.duration,
          kind: 'stroke',
          fwd: flat(E.film?.path?.(w.t)?.forward),
        };
      })
      .filter((b) => b.s > 0.2 && b.t < dur);
  const conv = (e) => {
    const p = e.position,
      y = ground(p[0], p[2]),
      d = flat(e.direction);
    return {
      t: e.t,
      p: [p[0], Math.abs(y - p[1]) < 2 ? y : p[1], p[2]],
      s: clamp(e.strength),
      kind: e.debris ? 'debris' : 'contact',
      dir: d,
      push: d ? e.push : 0,
      scale: e.scale,
      dur: e.duration,
      snow: e.snow,
      yield: e.yield,
      what: e.kind,
      gentle: e.gentle,
      limb: e.limb,
      slide: e.slide,
    };
  };
  if (phys.impacts) {
    puffs = [];
    for (const e of phys.impacts) {
      if (puffs.length >= 14) break;
      const b = conv(e);
      if (
        b.s > 0.12 &&
        b.t < dur &&
        !puffs.some((o) => Math.abs(o.t - b.t) < 0.3 && Math.hypot(o.p[0] - b.p[0], o.p[2] - b.p[2]) < 1.2)
      )
        puffs.push(b);
    }
  }
  const extra = (phys.debris || []).filter((e) => e.t < dur).map((e) => conv({ ...e, debris: true }));
  for (const b of puffs) if (b.what === 'pushoff') b.t = liftTime(E, b);
  return finish([...strokes, ...puffs, ...extra], 'physics' + (R.source ? '+' + R.source : ''));
}

function overEdge(ground, p, hit, d, speed, R, left) {
  if (!d || d[1] > -0.3) return null;
  const pts = [];
  let top = -1e9;
  for (let k = 0; k < 40; k++) {
    const a = k * 2.4,
      r = R * 0.7 * Math.sqrt((k + 0.5) / 40),
      x = p[0] + Math.cos(a) * r + d[0] * 4,
      z = p[2] + Math.sin(a) * r + d[2] * 4,
      y = ground(x, z);
    pts.push([x, y, z]);
    if (y < p[1] - 1) top = Math.max(top, y);
  }
  const lip = top - hit[1] < 6;
  if (lip && !(left && top - hit[1] > 2)) return null;
  const on = pts.filter((q) => q[1] > top - (lip ? 1.8 : 3) && q[1] < p[1] - 1);
  if (on.length < 10) return null;
  const c = [0, 1, 2].map((i) => on.reduce((s, q) => s + q[i], 0) / on.length),
    cl = Math.max(0, p[1] - c[1]),
    L = cl / Math.max(0.5, -d[1] / (Math.hypot(...d) || 1));
  return {
    hit: c,
    cl,
    late: Math.min(1.5, L / Math.max(4, speed)),
    hs: speed / (1 + (L / (1.5 * R)) ** 2),
    cover: lip ? 1 : clamp(0.5 + on.length / 40),
  };
}

function liftTime(E, b) {
  const C = E.creature;
  if (typeof C?.state !== 'function') return b.t;
  try {
    const feet = (t) => {
      const s = C.state(t);
      return s?.feet || s?.contacts || [];
    };
    const f0 = feet(b.t);
    let id = b.limb,
      best = 4;
    if (!f0.some((f) => f.id === id))
      for (const f of f0) {
        const p = vec(f.position),
          d = p ? Math.hypot(p[0] - b.p[0], p[2] - b.p[2]) : 9;
        if (d < best) {
          best = d;
          id = f.id;
        }
      }
    const at = (t) => vec(f0.length && feet(t).find((f) => f.id === id)?.position);
    const p0 = at(b.t - 0.05) || at(b.t);
    if (!p0) return b.t;
    for (let k = 1; k <= 12; k++) {
      const p = at(b.t + k * 0.05);
      if (!p) break;
      if (p[1] - p0[1] > 0.6) return b.t + (k - 1) * 0.05;
    }
  } catch {}
  return b.t;
}

function fromCreature(E, shared) {
  const ground = groundFn(E),
    dur = E.duration || 30,
    C = E.creature,
    Fm = E.film;
  const out = [];
  const pathAt = (t) => {
    try {
      return Fm?.path ? Fm.path(t) : null;
    } catch {
      return null;
    }
  };
  const fwdAt = (t) => flat(pathAt(t)?.forward);
  const add = (b) => {
    if (b.s > 0.12 && Number.isFinite(b.t) && b.t < dur) {
      b.fwd ||= fwdAt(b.t);
      out.push(b);
    }
  };
  const snap = (p) => {
    const g = ground(p[0], p[2]);
    return [p[0], Math.abs(g - p[1]) < 2 ? g : p[1], p[2]];
  };
  const contact = (t, p, s) => {
    if (p) add({ t, p: snap(p), s: clamp(s ?? 0.7), kind: 'contact' });
  };
  if (Array.isArray(shared.bursts)) {
    for (const b of shared.bursts) {
      const p = vec(b.position);
      if (!p) continue;
      if (b.kind === 'contact' || b.kind === 'release') {
        contact(b.t, p, b.strength);
        continue;
      }
      const d = vec(b.direction),
        hl = d ? Math.hypot(d[0], d[2]) : 0;
      const q = p[1] - ground(p[0], p[2]) < 30 ? [p[0], ground(p[0], p[2]), p[2]] : p;
      add({
        t: b.t,
        p: q,
        s: clamp(b.strength ?? 1, 0, 1.2),
        kind: 'stroke',
        dir: hl > 0.05 ? [d[0] / hl, d[2] / hl] : null,
        push: clamp(hl, 0, 0.8),
        radius: b.radius || 12,
      });
    }
    return finish(out, 'bursts');
  }
  const ev = Array.isArray(C?.events) ? C.events : null;
  let kept = null;
  if (ev && ev.length) {
    for (const e of ev) {
      const p = vec(e.position);
      if (!p) continue;
      if (e.kind === 'stroke') {
        const I = impact(ground, p, e.direction, e.speed, e.radius, e.clearance);
        add({
          ...I,
          s: e.speed === undefined || e.strength === undefined ? I.s * (e.strength ?? 1) : I.s,
          t: e.t + I.delay,
          dur: e.duration,
          kind: 'stroke',
        });
      } else if (e.kind === 'contact') contact(e.t, p, e.strength);
      else if (e.kind === 'release') {
        const d = flat(e.velocity);
        add({
          t: liftTime(E, { t: e.t, p, limb: e.id }),
          p: snap(p),
          s: clamp(0.5 * (e.strength ?? 0.7)),
          kind: 'contact',
          what: 'pushoff',
          limb: e.id,
          dir: d && [-d[0], -d[1]],
          push: d ? 0.6 : 0,
          scale: 1.2,
        });
      }
    }
    if (ev.some((e) => e.kind === 'stroke')) return finish(out, 'events');
    if (out.length) kept = out.splice(0);
  }
  const done = (list, src) =>
    kept ? finish([...list.filter((b) => b.kind === 'stroke'), ...kept], 'events+' + src) : finish(list, src);
  const st = (t) => {
    try {
      return C.state(t);
    } catch {
      return null;
    }
  };
  const s0 = typeof C?.state === 'function' ? st(0) : null;
  let hadWash = false;
  if (s0 && (s0.wash || (s0.downwash !== undefined && s0.downwash !== null))) {
    const dt = 0.2,
      S = [];
    let any = false,
      varies = false,
      first = null;
    for (let t = -2; t <= dur; t += dt) {
      const q0 = pathAt(t);
      if (
        q0?.position &&
        (q0.position[1] - ground(q0.position[0], q0.position[2]) > 45 ||
          (typeof q0.effort === 'number' && q0.effort < 0.15))
      ) {
        first ??= 0;
        continue;
      }
      const s = st(t);
      if (!s) break;
      const w = s.wash && typeof s.wash === 'object' ? s.wash : s.downwash;
      let b;
      if (typeof w === 'number') {
        const p = vec(s.chest) || vec(s.position) || vec(pathAt(t)?.position);
        if (!p) break;
        const g = ground(p[0], p[2]);
        b = { p: [p[0], g, p[2]], s: clamp(w), radius: 12, delay: 0, push: 0 };
      } else {
        const p = vec(w?.position) || vec(s.chest) || vec(s.position) || vec(pathAt(t)?.position);
        if (!p) break;
        b = w
          ? impact(ground, p, w.direction, w.speed ?? (w.strength ?? 0) * 16, w.radius, w.clearance)
          : { p, s: 0, delay: 0, push: 0 };
        if (w && Number.isFinite(w.strength)) b.s = clamp(w.strength) * sstep(45, 14, p[1] - ground(p[0], p[2]));
      }
      if (first === null) first = b.s;
      else if (Math.abs(b.s - first) > 0.05) varies = true;
      if (b.s > 0.12) any = true;
      b.t = t;
      b.fwd = flat(s.forward) || fwdAt(t);
      b.wb = s.wingbeat;
      b.feet = s.contacts?.length || !s.feet ? s.contacts : s.feet;
      S.push(b);
    }
    if (any && (varies || typeof s0.downwash === 'object' || s0.wash)) {
      hadWash = true;
      let last = -9;
      const n0 = out.length;
      if (Number.isFinite(S[0].wb))
        for (let i = 1; i < S.length - 1; i++) {
          const b = S[i];
          if (S[i - 1].wb < 0.3 && b.wb >= 0.3 && b.t - S[i - 1].t < 0.3 && b.t - last > 0.9) {
            let top = b.s;
            for (let k = Math.max(0, i - 3); k < Math.min(S.length, i + 4); k++)
              if (Math.abs(S[k].t - b.t) < 0.6) top = Math.max(top, S[k].s);
            if (top > 0.25) {
              last = b.t;
              add({ ...b, s: top, at: b.t, feet: undefined, t: b.t + (b.delay || 0), kind: 'stroke' });
            }
          }
        }
      const beats = out.slice(n0);
      emitStrokes(S, add, beats);
      feetFrom(S, contact);
    }
  }
  if (hadWash) return done(out, 'downwash');
  if (!Fm?.path) return done(out, 'none');
  const dt = 0.1,
    P = [];
  for (let t = -3; t <= dur + 3; t += dt) {
    const q = pathAt(t);
    if (!q || !q.position) return done(out, 'none');
    P.push(q);
  }
  const tAt = (i) => -3 + i * dt;
  let td = Fm.touchdown ?? Fm.flight?.touchdown,
    lo = Fm.liftoff ?? Fm.flight?.liftoff;
  const lands = [];
  if (Number.isFinite(td)) lands.push([td, 1]);
  if (Number.isFinite(lo)) lands.push([lo, -1]);
  if (!lands.length)
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1].grounded || 0,
        b = P[i].grounded || 0;
      if (a < 0.5 && b >= 0.5) lands.push([tAt(i), 1]);
      if (a >= 0.5 && b < 0.5) lands.push([tAt(i), -1]);
    }
  for (const [T, sgn] of lands) {
    const times =
      sgn > 0
        ? [
            [-2.4, 0.45],
            [-1.1, 0.8],
            [0.15, 1],
          ]
        : [
            [0.8, 1],
            [2.2, 0.75],
          ];
    for (const [o, w] of times) {
      const t = T + o,
        q = pathAt(t),
        f = flat(q.forward) || [1, 0];
      const g = ground(q.position[0], q.position[2]),
        c = q.position[1] - g;
      const e = 0.65 + 0.35 * clamp(q.effort ?? 1);
      add({
        t,
        p: [q.position[0], g, q.position[2]],
        s: w * e * (Math.abs(o) < 0.5 ? 1 : sstep(45, 12, c)),
        kind: 'stroke',
        dir: sgn > 0 ? f : [-f[0], -f[1]],
        push: sgn > 0 ? 0.35 : 0.5,
        fwd: f,
        radius: 12,
      });
    }
    const q = pathAt(T + 0.8 * sgn),
      f = flat(q.forward) || [1, 0],
      perch = vec(Fm.perch?.position);
    const c0 = perch && Math.hypot(perch[0] - q.position[0], perch[2] - q.position[2]) < 8 ? perch : q.position;
    [
      [-3, -1.9, 0, -0.25],
      [-2.6, 1.9, 0.12, -0.22],
      [3.2, -3.9, 0.55, 0],
      [3.6, 3.7, 0.68, 0.04],
    ].forEach(([a, r, i0, i1]) => {
      const x = c0[0] + f[0] * a - f[1] * r,
        z = c0[2] + f[1] * a + f[0] * r;
      if (sgn > 0) contact(T + i0, [x, c0[1], z], 0.85);
      else add({ t: T + i1 + 0.25, p: snap([x, c0[1], z]), s: 0.4, kind: 'contact', what: 'pushoff' });
    });
  }
  return done(out, 'path');
}

function emitStrokes(S, add, beats = []) {
  const eps = [];
  let cur = null;
  for (const b of S) {
    if (b.s < 0.3) continue;
    if (!cur || b.t - cur[cur.length - 1].t > 0.6) eps.push((cur = []));
    cur.push(b);
  }
  const picked = [];
  for (const e of eps) {
    const t0 = e[0].t,
      t1 = e[e.length - 1].t;
    if (beats.some((o) => o.at >= t0 - 0.3 && o.at <= t1 + 0.3)) continue;
    const top = Math.max(...e.map((b) => b.s)),
      anchor = e.find((b) => b.s > top * 0.93).t;
    for (let k = Math.ceil((t0 - 0.4 - anchor) / 1.4); anchor + k * 1.4 <= t1 + 0.2 && k < 6; k++) {
      const t = anchor + k * 1.4;
      let b = e[0];
      for (const q of e) if (Math.abs(q.t - t) < Math.abs(b.t - t)) b = q;
      if (!picked.some((o) => Math.abs(o.t - b.t) < 1)) picked.push(b);
    }
  }
  for (const b of picked) add({ ...b, feet: undefined, t: b.t + (b.delay || 0), kind: 'stroke' });
}

function feetFrom(S, contact) {
  let prev = new Set();
  S.forEach((b, i) => {
    const now = new Set();
    (b.feet || []).forEach((f, k) => {
      const on = (f.load ?? f.contact ?? 0) > 0.2 || f.contact === true;
      if (!on) return;
      const id = f.id ?? k;
      now.add(id);
      if (i && !prev.has(id)) contact(b.t, vec(f.position), 0.8);
    });
    prev = now;
  });
}

function finish(list, source) {
  list.sort((a, b) => a.t - b.t);
  const strokes = list
    .filter((b) => b.kind === 'stroke')
    .sort((a, b) => b.s - a.s)
    .slice(0, 8);
  const puffs = list
    .filter((b) => b.kind === 'contact')
    .sort((a, b) => b.s - a.s)
    .slice(0, 16);
  strokes.sort((a, b) => a.t - b.t);
  strokes.forEach((b, i) => {
    let prior = 0;
    for (let k = 0; k < i; k++) {
      const a = b.t - strokes[k].t;
      if (a < 3 && Math.hypot(b.p[0] - strokes[k].p[0], b.p[2] - strokes[k].p[2]) < 30)
        prior += strokes[k].s * (1 - a / 3);
    }
    b.share = 1 / (1 + 0.7 * prior);
  });
  return { source, list: [...strokes, ...puffs, ...list.filter((b) => b.kind === 'debris')].sort((a, b) => a.t - b.t) };
}
