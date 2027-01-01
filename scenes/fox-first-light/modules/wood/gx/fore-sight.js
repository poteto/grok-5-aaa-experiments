import { coverage } from '../../../world/camera_cover.js';
import { sunDirection } from '../../../world/sun.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

function bodyFromBox(b, head, root, H) {
  const cx = (b.min[0] + b.max[0]) / 2,
    cz = (b.min[2] + b.max[2]) / 2,
    g = H(cx, cz);
  let fx = head[0] - root[0],
    fz = head[2] - root[2];
  const l = Math.hypot(fx, fz) || 1;
  fx /= l;
  fz /= l;
  const len = Math.max(0.6, Math.hypot(b.max[0] - b.min[0], b.max[2] - b.min[2]) * 0.95),
    top = b.max[1] - g;
  const out = [];
  for (let i = 0; i <= 12; i++) {
    const s = i / 12,
      a = (s - 0.5) * len,
      x = cx + fx * a,
      z = cz + fz * a;
    const lo = s < 0.3 ? 0.1 : s > 0.85 ? Math.max(0, head[1] - g - 0.12) : 0,
      hi = s < 0.3 ? Math.min(top, 0.32) : s > 0.8 ? top : Math.min(top, 0.42);
    for (const w of [-0.1, 0.1]) for (const y of [lo, (lo + hi) / 2, hi]) out.push(x - fz * w, g + y, z + fx * w);
  }
  return out;
}

export function sampleViews(env) {
  const H = env.H,
    views = [];
  let land = null;
  const sun = env.ctx?.renderer?.sun?.dir || env.offline?.sunDir || sunDirection();
  if (env.world) {
    const C = coverage() || env.world.coverage;
    if (C?.shots?.length) {
      const S = C.source;
      for (const sh of C.shots) {
        const len = sh.b - sh.a,
          k = clamp(Math.round(len / 0.3), 6, 26);
        for (let j = 0; j <= k; j++) {
          const t = sh.a + 0.01 + ((len - 0.02) * j) / k,
            c = sh.cam(t),
            e = S.fox(t) || {},
            P = S.cloud(t),
            com = S.center(t);
          const m = (P.length / 3) | 0,
            st = Math.max(1, Math.floor(m / 160)),
            pts = [];
          for (let i = 0; i < m; i += st) pts.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
          const prey = (env.world.fox?.prey || env.world.motion?.prey)?.at?.(t);
          if (prey?.p && (prey.v ?? 1) > 0.3 && (prey.held || Math.hypot(prey.p[0] - com[0], prey.p[2] - com[2]) < 1))
            pts.push(prey.p[0], prey.p[1] - 0.04, prey.p[2], prey.p[0], prey.p[1] + 0.05, prey.p[2]);
          views.push({
            t,
            shot: sh.si,
            id: sh.id,
            position: [...c.position],
            target: [...c.target],
            fovY: c.fovY,
            focus: c.focusDist,
            fStop: c.fStop,
            focal: c.focalMm,
            com: [...com],
            head: [...(e.head || com)],
            pts,
            dt: len / (k + 1),
          });
        }
      }
      const fox = env.world.fox,
        ti = C.moments.impact;
      const ev = (fox?.contactEvents || []).find((e) => e.kind === 'impact' && Number.isFinite(e.x));
      if (fox?.impact?.position) land = { x: fox.impact.position[0], z: fox.impact.position[2], t: fox.impact.t ?? ti };
      else if (ev) land = { x: ev.x, z: ev.z, t: ev.t0 ?? ti };
      else {
        const e = S.fox(ti + 0.1),
          h = e?.head || S.center(ti);
        land = { x: h[0], z: h[2], t: ti };
      }
      return { views, land, sun: [...sun] };
    }
  }
  if (env.offline?.cams) {
    const O = env.offline;
    let lo = 1e9;
    for (const c of O.cams) {
      const si = Math.max(
          0,
          O.shots.findIndex((s) => c.t >= s.t0 && c.t < s.t1 + 1e-6 && !(c.t === s.t1)),
        ),
        f = c.fox,
        b = f.bounds;
      const com = [0, 1, 2].map((i) => (b.min[i] + b.max[i]) / 2);
      views.push({
        t: c.t,
        shot: si,
        id: O.shots[si].id,
        position: c.cam.position,
        target: c.cam.target,
        fovY: c.cam.fovY,
        focus: c.cam.focusDist,
        fStop: c.cam.fStop,
        com,
        head: f.head,
        pts: bodyFromBox(b, f.head, f.root, H),
        dt: 0.5,
      });
      const hh = f.head[1] - H(f.head[0], f.head[2]);
      if (hh < lo) {
        lo = hh;
        land = { x: f.head[0], z: f.head[2], t: c.t };
      }
    }
    return { views, land, sun: [...sun] };
  }
  (env.S?.cams || []).forEach((c, si) =>
    c.f.forEach((f, j) => {
      const g = H(f[0], f[2]),
        b = { min: [f[0] - 0.6, g, f[2] - 0.2], max: [f[0] + 0.6, g + 0.5, f[2] + 0.2] },
        head = [f[0] + 0.4, g + 0.4, f[2]];
      views.push({
        t: si * 5 + j,
        shot: si,
        id: 's' + si,
        position: c.p,
        target: [f[0], g + 0.35, f[2]],
        fovY: c.hold > 0.8 ? 5.5 : 8.5,
        fStop: 4,
        com: [f[0], g + 0.25, f[2]],
        head,
        pts: bodyFromBox(b, head, [f[0], g, f[2]], H),
        dt: 1,
      });
    }),
  );
  return { views, land, sun: [...sun] };
}

export function proj(v, x, y, z) {
  x -= v.p[0];
  y -= v.p[1];
  z -= v.p[2];
  const w = x * v.f[0] + y * v.f[1] + z * v.f[2];
  return [(x * v.r[0] + z * v.r[2]) / w, (x * v.u[0] + y * v.u[1] + z * v.u[2]) / w, w];
}
export function groundAt(v, X, d) {
  return [v.p[0] + v.hx * d + v.r[0] * X * d, v.p[2] + v.hz * d + v.r[2] * X * d];
}

const NB = 12;
export function prepare(views, H, K) {
  const out = [];
  for (const s of views) {
    const p = s.position,
      d = [0, 1, 2].map((i) => s.target[i] - p[i]),
      l = Math.hypot(...d),
      f = d.map((q) => q / l),
      rl = Math.hypot(f[0], f[2]);
    const r = [-f[2] / rl, 0, f[0] / rl],
      u = [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]],
      th = Math.tan((s.fovY * Math.PI) / 360);
    const v = { ...s, p, f, r, u, th, tw: (th * 16) / 9, hx: f[0] / rl, hz: f[2] / rl };
    const Q = [];
    let x0 = 9,
      x1 = -9,
      y0 = 9,
      y1 = -9,
      z = 0,
      zn = 1e9,
      zf = 0;
    for (let i = 0; i < s.pts.length; i += 3) {
      const q = proj(v, s.pts[i], s.pts[i + 1], s.pts[i + 2]);
      if (q[2] < 0.3) continue;
      Q.push(q);
      x0 = Math.min(x0, q[0]);
      x1 = Math.max(x1, q[0]);
      y0 = Math.min(y0, q[1]);
      y1 = Math.max(y1, q[1]);
      z += q[2];
      zn = Math.min(zn, q[2]);
      zf = Math.max(zf, q[2]);
    }
    if (!Q.length) continue;
    z /= Q.length;
    const gy = proj(v, s.com[0], H(s.com[0], s.com[2]), s.com[2])[1],
      hd = proj(v, ...s.head);
    const base = Math.max(y0, gy - 0.01 / z),
      bw = Math.max(1e-5, (x1 - x0) / NB),
      col = new Float32Array(NB).fill(9),
      top = new Float32Array(NB).fill(-9);
    for (const q of Q) {
      const b = Math.min(NB - 1, ((q[0] - x0) / bw) | 0);
      col[b] = Math.min(col[b], q[1]);
      top[b] = Math.max(top[b], q[1]);
    }
    const under = col.map((_, b) => {
      const m = Math.min(col[b], col[Math.max(0, b - 1)], col[Math.min(NB - 1, b + 1)]);
      return Math.min(base + K.under / z, Math.max(base, m - 0.06 / z)) + K.overlap / z;
    });
    const fl = (s.focal || 10.125 / th) / 1000,
      focus = s.focus || z;
    Object.assign(v, {
      x0,
      x1,
      bx: x0,
      bw,
      under,
      floor: base + K.overlap / z,
      top: y1,
      z,
      zn,
      zf,
      hd,
      face: hd[0] < (x0 + x1) / 2 ? -1 : 1,
      focus,
      coc: fl / (s.fStop || 4) / Math.max(0.5, focus - fl) / 2,
      fw: ((2 * th * 16) / 9) * z,
    });
    out.push(v);
  }
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(0, i - 1)],
      b = out[Math.min(out.length - 1, i + 1)];
    out[i].speed = Math.hypot(b.com[0] - a.com[0], b.com[2] - a.com[2]) / Math.max(0.05, b.t - a.t);
  }
  for (const v of out) {
    const L = out.filter((w) => w.shot === v.shot),
      a = L[0].com,
      b = L.at(-1).com;
    v.moving = Math.hypot(a[0] - b[0], a[2] - b[2]) > 1.3;
    v.last = v.shot === out[out.length - 1].shot;
    v.mid = (L[0].t + L.at(-1).t) / 2;
    v.pass = v.moving && v.speed > 0.35;
    v.up = v.head[1] - H(v.head[0], v.head[2]) > 0.2;
  }
  return out;
}
export function underAt(v, a, b) {
  const i0 = clamp(Math.floor((a - v.bx) / v.bw), 0, NB - 1),
    i1 = clamp(Math.floor((b - v.bx) / v.bw), 0, NB - 1);
  let y = 9;
  for (let i = i0; i <= i1; i++) y = Math.min(y, v.under[i]);
  return y;
}

export function makeGuard(V, S, H, K, trees, logs) {
  let mnx = 1e9,
    mxx = -1e9,
    mnz = 1e9,
    mxz = -1e9;
  for (const v of V) {
    mnx = Math.min(mnx, v.com[0]);
    mxx = Math.max(mxx, v.com[0]);
    mnz = Math.min(mnz, v.com[2]);
    mxz = Math.max(mxz, v.com[2]);
  }
  const C = 0.1,
    E = 14,
    ox = mnx - E,
    oz = mnz - E,
    nx = Math.ceil((mxx - mnx + 2 * E) / C),
    nz = Math.ceil((mxz - mnz + 2 * E) / C);
  const dist = new Float32Array(nx * nz).fill(9),
    occ = new Uint8Array(nx * nz);
  const idx = (x, z) => {
    const i = ((x - ox) / C) | 0,
      j = ((z - oz) / C) | 0;
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  const foot = [];
  for (const v of V)
    for (let i = 0; i < v.pts.length; i += 3) {
      const k = idx(v.pts[i], v.pts[i + 2]);
      if (k >= 0 && dist[k] > 0) {
        dist[k] = 0;
        if (k % 3 === 0) foot.push([v.pts[i], v.pts[i + 2]]);
      }
    }
  for (let i = 1; i < V.length; i++) {
    const a = V[i - 1].com,
      b = V[i].com;
    for (let s = 0; s <= 1; s += 0.1) {
      const k = idx(a[0] + (b[0] - a[0]) * s, a[2] + (b[2] - a[2]) * s);
      if (k >= 0) dist[k] = 0;
    }
  }
  const dg = C * 1.414;
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      dist[k] = Math.min(dist[k], dist[k - 1] + C, dist[k - nx] + C, dist[k - nx - 1] + dg, dist[k - nx + 1] + dg);
    }
  for (let j = nz - 2; j > 0; j--)
    for (let i = nx - 2; i > 0; i--) {
      const k = j * nx + i;
      dist[k] = Math.min(dist[k], dist[k + 1] + C, dist[k + nx] + C, dist[k + nx + 1] + dg, dist[k + nx - 1] + dg);
    }
  const mark = (x, z, r) => {
    for (let a = -r; a <= r; a += C)
      for (let b = -r; b <= r; b += C)
        if (a * a + b * b <= r * r) {
          const k = idx(x + a, z + b);
          if (k >= 0) occ[k] = 1;
        }
  };
  for (const t of trees || []) if (idx(t.x, t.z) >= 0) mark(t.x, t.z, (t.r || 0.1) + 0.12);
  for (const l of logs || [])
    if (!l.heap)
      for (let s = -0.5; s <= 0.5; s += 0.1)
        mark(l.x + Math.cos(l.ang) * l.L * s, l.z + Math.sin(l.ang) * l.L * s, (l.r || 0.1) + 0.1);
  const sun = S.sun,
    sl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / sl,
    sz = sun[2] / sl,
    rise = sun[1] / sl;
  const shade = new Float32Array(nx * nz).fill(9);
  const coarse = new Map();
  for (const q of foot) coarse.set(Math.round(q[0] * 4) * 1000 + Math.round(q[1] * 4), q);
  for (const [qx, qz] of coarse.values())
    for (let a = 0.1; a < 2.5; a += C)
      for (let b = -0.15; b <= 0.15; b += C) {
        const k = idx(qx + sx * a - sz * b, qz + sz * a + sx * b);
        if (k >= 0) shade[k] = Math.min(shade[k], K.shade0 + a * rise);
      }
  let lanes = [];
  if (S.land) {
    const L = S.land,
      y = H(L.x, L.z),
      at = V.reduce((a, b) => (Math.abs(b.t - L.t) < Math.abs(a.t - L.t) ? b : a));
    lanes = V.filter((v) => v.shot === at.shot)
      .filter((_, i) => i % 3 === 0)
      .map((v) => {
        const [X, , d] = proj(v, L.x, y, L.z);
        return { v, X, d };
      });
  }
  const inLane = (x, z, w = 0) =>
    lanes.some(({ v, X, d }) => {
      const o = proj(v, x, v.p[1], z);
      return o[2] > 0 && o[2] < d + 0.3 && Math.abs(o[0] - X) < K.landing / d + w / o[2];
    });
  const footD = (x, z) => {
    const k = idx(x, z);
    return k < 0 ? 9 : dist[k];
  };
  const free = (x, z, w = 0, clear = K.clear) => {
    const k = idx(x, z);
    if (k < 0) return true;
    if (occ[k] || dist[k] < clear + w) return false;
    if (S.land && Math.hypot(S.land.x - x, S.land.z - z) < K.impactClear + w) return false;
    return true;
  };
  const raw = (x, z, w, extra) => {
    if (!free(x, z, w * 0.5)) return 0;
    const k = idx(x, z),
      g = H(x, z);
    let lim = Math.min(K.cap, k < 0 ? 9 : shade[k] + extra);
    if (k >= 0) lim = Math.min(lim, 0.16 + (dist[k] - K.clear) * 0.8);
    for (const v of V) {
      const dx = x - v.p[0],
        dy = g - v.p[1],
        dz = z - v.p[2],
        d = dx * v.f[0] + dy * v.f[1] + dz * v.f[2];
      if (d < 0.5 || d > v.z + K.backReach) continue;
      const X = (dx * v.r[0] + dz * v.r[2]) / d;
      if (Math.abs(X) > v.tw * 1.25) continue;
      const blur = Math.min(0.01, (v.coc * Math.abs(d - v.focus)) / d),
        e = w / d + blur * 0.6 + K.margin / v.z;
      const Y = (dx * v.u[0] + dy * v.u[1] + dz * v.u[2]) / d;
      if (d < v.zf + 0.1) {
        if (X < v.x0 - e || X > v.x1 + e) continue;
        const ex = (extra + (v.pass ? K.passing : 0)) / v.z;
        lim = Math.min(lim, (underAt(v, X - w / d, X + w / d) + ex - blur * 0.25 - Y) * d);
      } else {
        if (v.pass) {
          const ah = (X - v.hd[0]) * v.face * v.z;
          if (v.last && v.t > v.mid && ah > -0.15 && ah < 0.5)
            lim = Math.min(lim, K.passBehind + extra * 0.5 + Math.max(0, d - v.z - 1.5) * 0.08);
          continue;
        }
        const ahead = (X - v.hd[0]) * v.face * v.z,
          far = Math.max(0, d - v.z - 2.5) * 0.06;
        if (v.up && ahead > -0.15 && ahead < K.ahead)
          lim = Math.min(lim, Math.max(0.06, (v.hd[1] - 0.16 / v.z - Y) * d) + extra * 0.4 + far * 0.5);
        if (X > v.x0 - e && X < v.x1 + e)
          lim = Math.min(
            lim,
            Math.max(K.behind, (v.floor + K.behindShare * Math.min(v.top - v.floor, 0.5 / v.z) - Y) * d) + extra + far,
          );
      }
      if (lim <= 0) return 0;
    }
    return lim;
  };
  const cache = new Map();
  const room = (x, z, extra = 0) => {
    const key = (Math.round(x * 16) + 4096) * 8192 + Math.round(z * 16) + 4096 + (extra ? 1e9 : 0);
    let r = cache.get(key);
    if (r === undefined) {
      r = raw(Math.round(x * 16) / 16, Math.round(z * 16) / 16, 0.07, extra);
      cache.set(key, r);
    }
    return r;
  };
  return { room, raw, free, footD, inLane };
}
