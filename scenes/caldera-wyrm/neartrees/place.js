const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const arr = (v) => (v && v.length >= 3 && Number.isFinite(v[0]) ? [v[0], v[1], v[2]] : null);

export function bodySize(s) {
  const h = arr(s.head?.position || s.head),
    t = arr(s.tail);
  if (h && t) {
    const L = Math.hypot(h[0] - t[0], h[1] - t[1], h[2] - t[2]);
    if (L > 1) return (L / 22) * 12;
  }
  return s.radius || 12;
}

function bodyOf(s, R) {
  const P = arr(s.position);
  if (!P) return [];
  const k = R / 12,
    out = [[P, 4.0 * k, 2]];
  const line = (a, b, r0, r1, n = 4, part = 1) => {
    if (!a || !b) return;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      out.push([[mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], mix(r0, r1, t) * k, part]);
    }
  };
  const head = arr(s.head?.position || s.head),
    chest = arr(s.chest) || P,
    tail = arr(s.tail);
  line(chest, head, 3.0, 2.2, 3, 3);
  line(P, tail, 2.4, 0.8, 8, 4);
  for (const w of s.wingtips || [s.wingL, s.wingR]) line(chest, arr(w), 3.2, 1.6, 5, 1);
  for (const f of s.feet || []) line(P, arr(f.position), 1.8, 1.0, 2, 0);
  if (!head && !tail) {
    const f = arr(s.forward) || [1, 0, 0];
    line(P, [P[0] + f[0] * R * 0.6, P[1], P[2] + f[2] * R * 0.6], 3, 2);
    line(P, [P[0] - f[0] * R, P[1], P[2] - f[2] * R], 3, 1);
  }
  return out;
}

export function survey(film, state, duration, dt = 0.25, t0 = 0, t1 = 1e9) {
  const views = [],
    bodies = [];
  const shots = film.shots || [{ start: 0, end: duration }];
  shots.forEach((S, si) => {
    if (S.end < t0 || S.start > t1) return;
    const n = Math.max(3, Math.ceil((S.end - S.start) / dt));
    for (let i = 0; i <= n; i++) {
      const t = clamp(S.start + ((S.end - S.start) * i) / n, S.start + 0.01, S.end - 0.01);
      let c;
      try {
        c = film.camera(t);
      } catch {
        continue;
      }
      if (!c?.position) continue;
      const e = arr(c.position),
        f = norm(sub(c.target, e)),
        r = norm(cross(f, [0, 1, 0])),
        u = cross(r, f);
      let fov = c.fovY || 30;
      if (fov < 3) fov *= 57.3;
      const ty = Math.tan((fov * Math.PI) / 360),
        tx = ty * (16 / 9);
      const s = state(t),
        R = bodySize(s),
        body = bodyOf(s, R);
      const V = { t, si, e, f, r, u, tx, ty, body, P: arr(s.position), R, grounded: s.grounded || 0 };
      V.proj = (p) => {
        const d = sub(p, e),
          z = dot(d, f);
        return [dot(d, r) / (z * tx), dot(d, u) / (z * ty), z];
      };
      V.sil = body
        .map(([p, rad, part]) => {
          const q = V.proj(p);
          return [q[0], q[1], rad / (q[2] * ty), q[2], part ?? 1];
        })
        .filter((q) => q[3] > 1);
      V.dist = V.P ? V.proj(V.P)[2] : 100;
      if (V.sil.length) {
        let x0 = 9,
          x1 = -9,
          y0 = 9,
          y1 = -9;
        for (const q of V.sil) {
          x0 = Math.min(x0, q[0] - q[2] * 0.5625);
          x1 = Math.max(x1, q[0] + q[2] * 0.5625);
          y0 = Math.min(y0, q[1] - q[2]);
          y1 = Math.max(y1, q[1] + q[2]);
        }
        V.box = [x0, y0, x1, y1];
      }
      views.push(V);
      bodies.push(V);
    }
  });
  return views;
}

export function place(W, film, state, cfg) {
  const R = rng(cfg.seed || 5),
    dur = cfg.duration || 30,
    scale = cfg.scale || 1;
  const H = (x, z) => W.height(x, z),
    Hg = W.ground ? (x, z) => W.ground(x, z) : H;
  const has = (k) => !!(W.layers && W.layers[k]);
  const td = film.touchdown ?? dur * 0.42,
    lo = film.liftoff ?? dur * 0.71;
  const perch = arr(W.perch?.position) || arr(film.perch?.position) || arr(W.perch) || arr(state(td + 1).position);
  const views = survey(film, state, dur, 0.25, td - 4, lo + 5).filter(
    (v) => v.P && Math.hypot(v.P[0] - perch[0], v.P[2] - perch[2]) < 70,
  );
  const out = { trees: [], views, perch };
  if (!views.length) return out;
  const bk = views.map((v) => v.R).sort((a, b) => a - b)[views.length >> 1] / 12;
  let lavaD;
  if (has('lavaDist')) lavaD = (x, z) => W.sample('lavaDist', x, z);
  else {
    const F = (W.flow || [])
      .map((p) => p.position || p)
      .filter((p) => p && p.length >= 3 && Math.hypot(p[0] - perch[0], p[2] - perch[2]) < 400);
    lavaD = (x, z) => {
      let d = 1e4;
      for (const p of F) d = Math.min(d, Math.hypot(p[0] - x, p[2] - z));
      return d;
    };
  }
  const age = has('age') ? (x, z) => W.sample('age', x, z) : () => 1;
  const gap = Math.min(cfg.lavaGap, Math.max(25, lavaD(perch[0], perch[2]) + 4));
  const occluded = (e, p) => {
    const d = sub(p, e),
      L = Math.hypot(...d),
      n = Math.min(60, Math.ceil(L / 1.5));
    for (let i = 2; i < n - 1; i++) {
      const t = i / n;
      if (H(e[0] + d[0] * t, e[2] + d[2] * t) > e[1] + d[1] * t) return true;
    }
    return false;
  };
  const behind = (e, p) => {
    const d = norm(sub(p, e));
    for (let t = 6; t < 600; t *= 1.25) {
      const q = [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
      if (H(q[0], q[2]) > q[1]) return t;
    }
    return 600;
  };
  const clearance = (V, x, y, z, h, r, parts) => {
    const q = V.proj([x, y + h * 0.5, z]);
    if (q[2] < 1) return 9;
    const ry = (h * 0.5) / (q[2] * V.ty),
      rx = r / (q[2] * V.ty);
    let g = 9;
    for (const s of V.sil) {
      if (parts && !parts.includes(s[4])) continue;
      const up = clamp((s[1] - q[1]) / ry, -1, 1),
        wk = 0.85 - 0.6 * Math.max(0, up);
      const ex = Math.max(0, Math.abs(s[0] - q[0]) / 0.5625 - rx * wk),
        ey = Math.max(0, Math.abs(s[1] - q[1]) - ry);
      g = Math.min(g, Math.hypot(ex, ey) - s[2]);
    }
    return g;
  };
  const blocked = (x, y, z, h, r, strict, loose) => {
    let soft = 0;
    for (const V of views) {
      const st = V.grounded > 0.5;
      for (const [p, rad, part] of V.body) {
        if (!st && part === 1) continue;
        const d = Math.hypot(x - p[0], z - p[2]);
        if (d < rad + r * 0.7 + (st ? 1.5 : 2.5) * bk && y + h > p[1] - rad - (st ? 1.5 : 3) * bk) return true;
      }
      if (Math.hypot(x - V.e[0], z - V.e[2]) < 15) return true;
      if (loose) continue;
      const q = V.proj([x, y + h / 2, z]);
      if (q[2] < 1 || Math.abs(q[0]) > 1.3) continue;
      const front = q[2] < V.dist + 3;
      if (st || (V.t > td - 1 && V.t < lo + 1.5)) {
        if (clearance(V, x, y, z, h, r, [3]) < (strict ? 0.06 : 0.04)) return true;
        if (st && clearance(V, x, y, z, h, r, [4, 2]) < (strict ? 0.03 : 0.0)) return true;
        if (front && clearance(V, x, y, z, h, r, [0, 2, 3, 4]) < 0.0) return true;
        if (clearance(V, x, y, z, h, r) < 0) soft++;
      }
    }
    return soft > (strict ? 4 : 8);
  };
  const gust = views.filter((v) => (v.t > td - 0.3 && v.t < td + 2.6) || (v.t > lo - 0.2 && v.t < lo + 1.8));
  const hold = views.filter((v, i) => v.grounded > 0.5 && i % 2 === 0);
  const ids = [...new Set(views.map((v) => v.si))];
  const seen = (V, x, y, z, h) => {
    const q = V.proj([x, y + h * 0.5, z]);
    if (q[2] < 15) return 0;
    const px = h / (q[2] * V.ty * 2);
    const vis = clamp((Math.min(1, q[1] + px) - Math.max(-1, q[1] - px)) / (2 * px));
    return ss(1.0, 0.85, Math.abs(q[0])) * ss(0.35, 0.8, vis) * ss(0.07, 0.15, px) * ss(0.5, 0.32, px);
  };
  const slope = (x, z, e = 2.5) => Math.hypot(Hg(x + e, z) - Hg(x - e, z), Hg(x, z + e) - Hg(x, z - e)) / (2 * e);
  const make = (sp, x, z, h, o = {}) => ({
    sp,
    x,
    z,
    y: Hg(x, z),
    h: h * scale,
    yaw: R() * 6.283,
    wid: 0.9 + R() * 0.15,
    tint: R(),
    flex: 0.6,
    ...o,
  });
  let spots = cfg.spots;
  if (
    !spots &&
    cfg.home &&
    Math.hypot(perch[0] - 320, perch[2] - 250) < 3 &&
    Math.abs(Hg(perch[0] - 15, perch[2] - 15) - perch[1]) < 6
  ) {
    spots = cfg.home.filter(
      ([dx, dz, h]) => !blocked(perch[0] + dx, Hg(perch[0] + dx, perch[2] + dz), perch[2] + dz, h, -1.2, false, true),
    );
    if (spots.length < cfg.home.length - 2 || spots[0] !== cfg.home[0]) spots = null;
  }
  if (spots) {
    for (const [dx, dz, h, sp, fl, b] of spots)
      out.trees.push(make(sp, perch[0] + dx, perch[2] + dz, h, { flex: fl ?? 0.8, lone: fl >= 1, burnt: !!b }));
    return out;
  }
  const SR = 60 * bk,
    cands = [],
    hL = cfg.loneH;
  const gA = gust.filter((v) => v.t < td + 5),
    gB = gust.filter((v) => v.t > lo - 5);
  const avg = (L, f) => (L.length ? L.reduce((a, v) => a + f(v), 0) / L.length : 0);
  for (let dz = -SR; dz <= SR; dz += 2 * bk)
    for (let dx = -SR; dx <= SR; dx += 2 * bk) {
      const d = Math.hypot(dx, dz);
      if (d > SR || d < 12 * bk) continue;
      const x = perch[0] + dx + (R() - 0.5) * 2,
        z = perch[2] + dz + (R() - 0.5) * 2,
        y = Hg(x, z);
      if (y < perch[1] - 14 * bk || y > perch[1] + 10 * bk) continue;
      const ld = lavaD(x, z);
      if (ld < gap || age(x, z) < 0.4) continue;
      const sl = slope(x, z);
      if (sl > 0.9) continue;
      const f = (v) => seen(v, x, y, z, hL);
      const a = avg(gA, f),
        b = avg(gB, f),
        c = avg(hold, f);
      if (a + b + c < 0.15) continue;
      cands.push({
        x,
        y,
        z,
        d,
        sl,
        a,
        b,
        c,
        ld,
        s0: (a + 1.5 * b + 0.6 * Math.min(a, b) + 1.0 * c) * (1 - 0.4 * sl) * ss(60, 30, d / bk),
      });
    }
  cands.sort((p, q) => q.s0 - p.s0);
  const key = [
    ...gA.filter((_, i) => i % 3 === 1),
    ...gB.filter((_, i) => i % 2 === 0),
    ...hold.filter((_, i) => i % 3 === 1),
  ];
  const wt = new Map();
  for (const id of ids) {
    const L = key.filter((v) => v.si === id);
    for (const v of L) wt.set(v, 4 / L.length);
  }
  const refine = (c, h, strict) => {
    const r = h * 0.22;
    if (blocked(c.x, c.y, c.z, h, r, strict)) return 0;
    let s = 0,
      n = 0;
    for (const V of key) {
      const v = seen(V, c.x, c.y, c.z, h);
      if (v <= 0.02) continue;
      n++;
      const top = [c.x, c.y + h * 0.75, c.z];
      if (occluded(V.e, top)) continue;
      const foot = occluded(V.e, [c.x, c.y + h * 0.4, c.z]) ? 0.5 : occluded(V.e, [c.x, c.y + h * 0.15, c.z]) ? 0.8 : 1;
      const clean = 0.35 + 0.65 * ss(40, 300, behind(V.e, top));
      const g = clearance(V, c.x, c.y, c.z, h, r);
      s += wt.get(V) * v * foot * (strict ? clean : 0.7 + 0.3 * clean) * (0.5 + 0.5 * ss(0.9, 0.15, g));
    }
    return s * (1 - 0.4 * c.sl) * (0.6 + 0.4 * ss(55, 25, c.d / bk));
  };
  let lone = null,
    tried = 0;
  for (const c of cands) {
    if (tried > 500) break;
    tried++;
    c.s = refine(c, hL, true);
    if (c.s > 0 && (!lone || c.s > lone.s)) lone = c;
  }
  if (!lone)
    for (const c of cands.slice(0, 400)) {
      c.s = refine(c, hL * 0.85, false);
      if (c.s > 0 && (!lone || c.s > lone.s)) lone = c;
    }
  out.cands = cands
    .filter((c) => c.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 12);
  if (!lone) return out;
  out.trees.push(make(0, lone.x, lone.z, hL, { flex: 1, lone: true }));
  const apart = (x, y, z, h, o, m) =>
    key.every((V) => {
      const p = V.proj([x, y + h / 2, z]),
        q = V.proj([o.x, o.y + o.h / 2, o.z]);
      if (p[2] < 1 || q[2] < 1 || Math.abs(q[0]) > 1.1) return true;
      return Math.abs(p[0] - q[0]) / 0.5625 > ((h + o.h) * 0.2 + m) / (((p[2] + q[2]) / 2) * V.ty);
    });
  const L0 = out.trees[0];
  const pool = [];
  tried = 0;
  for (const c of cands) {
    if (tried > 500) break;
    if (Math.hypot(c.x - L0.x, c.z - L0.z) < 8 * bk) continue;
    tried++;
    if (!apart(c.x, c.y, c.z, 9, L0, 1.5)) continue;
    c.s2 = refine(c, 9, false);
    if (c.s2 > 0) pool.push(c);
  }
  pool.sort((a, b) => b.s2 - a.s2);
  const anchors = [];
  for (const c of pool) {
    if (anchors.length >= 2) break;
    if (anchors.every((a) => Math.hypot(a.x - c.x, a.z - c.z) > 14 * bk) && c.s2 > pool[0].s2 * 0.25) anchors.push(c);
  }
  const plan = [
    [1, 9.6],
    [4, 8.6],
    [5, 8.4],
    [2, 8.2],
    [3, 6.4],
    [1, 7.4],
    [0, 7.0],
  ].slice(0, Math.max(0, cfg.count - 1));
  if (anchors.length)
    plan.forEach(([sp, h], n) => {
      const anchor = anchors[n % 3 === 2 ? anchors.length - 1 : 0];
      for (let i = 0; i < 120; i++) {
        const a = R() * 6.283,
          d = (i === 0 ? 0 : 3 + 6 * R()) * (1 + i / 60),
          x = anchor.x + Math.cos(a) * d,
          z = anchor.z + Math.sin(a) * d,
          y = Hg(x, z);
        if (lavaD(x, z) < gap - (sp === 5 ? 15 : 3) || slope(x, z) > 1.2 || Math.abs(y - anchor.y) > 6) continue;
        if (out.trees.some((t) => Math.hypot(t.x - x, t.z - z) < (t.lone ? 8 : 3.4) * bk)) continue;
        if (!apart(x, y, z, h, L0, 1) || blocked(x, y, z, h, h * 0.2, false)) continue;
        out.trees.push(make(sp, x, z, h, { flex: 0.85 }));
        break;
      }
    });
  if (cfg.scorch) {
    let best = null;
    for (let dz = -40; dz <= 40; dz += 2.5)
      for (let dx = -40; dx <= 40; dx += 2.5) {
        const x = perch[0] + dx * bk,
          z = perch[2] + dz * bk,
          d = Math.hypot(dx, dz),
          ld = lavaD(x, z);
        if (d < 12 || d > 40 || ld < 30 || ld > gap - 4) continue;
        const y = Hg(x, z);
        if (y < perch[1] - 14 * bk) continue;
        const h = clamp(perch[1] + 1 - y, 7, 11);
        let s = 0;
        for (const V of key) s += wt.get(V) * seen(V, x, y, z, h);
        if (s < 1 || (best && s <= best.s)) continue;
        if (out.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 12)) continue;
        if (blocked(x, y, z, h, h * 0.22, true)) continue;
        const c = { x, y, z, d: d * bk, sl: Math.min(1, slope(x, z)), h };
        c.s = s;
        const v = refine(c, h, true);
        if (v > 0.5 && (!best || v > best.v)) {
          c.v = v;
          c.s = 0;
          best = c;
        }
      }
    if (best) {
      out.trees.push(make(2, best.x, best.z, best.h, { flex: 0.7, burnt: true }));
      for (let i = 0; i < 60; i++) {
        const a = R() * 6.283,
          x = best.x + Math.cos(a) * 4.5,
          z = best.z + Math.sin(a) * 4.5,
          y = Hg(x, z);
        if (Math.abs(y - best.y) < 3 && lavaD(x, z) > 25 && !blocked(x, y, z, 7.5, 1.2, false)) {
          out.trees.push(make(5, x, z, 7.5, { burnt: true }));
          break;
        }
      }
    }
  }
  return out;
}
