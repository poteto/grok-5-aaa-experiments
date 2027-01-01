const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const fin = Number.isFinite;

export function eye(c) {
  const f = nrm(sub(c.target, c.position)),
    r = nrm(cross(f, [0, 1, 0])),
    u = cross(r, f),
    ty = Math.tan((c.fovY * Math.PI) / 360);
  return { p: c.position, f, r, u, ty };
}
export function see(v, p) {
  const dx = p[0] - v.p[0],
    dy = p[1] - v.p[1],
    dz = p[2] - v.p[2],
    z = dx * v.f[0] + dy * v.f[1] + dz * v.f[2];
  if (z < 0.1) return null;
  return [
    (dx * v.r[0] + dy * v.r[1] + dz * v.r[2]) / (z * v.ty),
    (dx * v.u[0] + dy * v.u[1] + dz * v.u[2]) / (z * v.ty),
    z,
  ];
}

export function laterViews(F, from, step = 0.1) {
  const out = [],
    t1 = F.cut.t1;
  for (const s of F.shots) {
    if (s.t1 <= from || s.sees === false) continue;
    for (let t = Math.max(s.t0, from) + 0.02; t < Math.min(s.t1, t1); t += step) {
      const c = F.foxAt(t),
        a = F.foxAt(t - 0.15),
        b = F.foxAt(Math.min(t + 0.15, t1 + 0.3));
      let dx = b[0] - a[0],
        dz = b[2] - a[2];
      const l = Math.hypot(dx, dz);
      if (l < 0.03) continue;
      dx /= l;
      dz /= l;
      const v = eye(s.at(t)),
        g = F.height(c[0], c[2]),
        m = see(v, c);
      if (!m) continue;
      let x0 = 1e9,
        x1 = -1e9,
        y0 = 1e9,
        y1 = -1e9;
      for (const [k, y] of [
        [0.44, 0.08],
        [0.44, -0.1],
        [-0.55, 0.05],
        [-0.55, -0.12],
        [0, 0.12],
      ]) {
        const q = see(v, [c[0] + dx * k, c[1] + y, c[2] + dz * k]);
        if (!q) continue;
        x0 = Math.min(x0, q[0]);
        x1 = Math.max(x1, q[0]);
        y0 = Math.min(y0, q[1]);
        y1 = Math.max(y1, q[1]);
      }
      const f = see(v, [c[0], g, c[2]]);
      if (f) y0 = Math.min(y0, f[1]);
      const pad = 0.01 / (m[2] * v.ty);
      out.push({ v, t, s, x0: x0 - pad, x1: x1 + pad, y0, y1: y1 + pad, z: m[2], c, step });
    }
  }
  return out;
}

export function crossing(views, pts, pad = 0.08) {
  let front = 0,
    back = 0;
  for (const w of views) {
    let hit = 0;
    for (const p of pts) {
      const q = see(w.v, p);
      if (!q) continue;
      const e = pad / (q[2] * w.v.ty);
      if (q[0] > w.x0 - e && q[0] < w.x1 + e && q[1] > w.y0 - e && q[1] < w.y1 + e) {
        if (q[2] < w.z) {
          hit = 2;
          break;
        }
        hit = 1;
      }
    }
    if (hit === 2) front += w.step;
    else if (hit) back += w.step;
  }
  return { front, back };
}

const DENSE = /shrub|spirea|rose|pea|willow|juniper|thicket|bush|brush|sapling|birch|meadow/;
const THIN = /sparse|lone|wisp|stalk|corner|sprig|weed|low|sunk|litter|twig|hummock|sward|lodged/;
export function scenery(F, W, c, R = 45) {
  const out = [],
    near = (x, z, r = R) => fin(x) && fin(z) && Math.hypot(x - c[0], z - c[2]) < r;
  const add = (x, y, z, r, h, k, kind, y0 = 0) => {
    if (h > 0.05 && fin(r)) out.push({ x, y: fin(y) ? y : F.height(x, z), z, r: Math.max(0.05, r), h, k, kind, y0 });
  };
  const tree = (x, y, z, r, h, cr, kind, dense) => {
    const con = (dense ?? 0) > 0.6 || /spruce|pine|fir|conifer/.test(kind || '');
    if (/sapling/.test(kind || '') || h < 5) {
      add(x, y, z, cr || h * 0.28, h, con ? 0.8 : 0.7, 'tree');
      return;
    }
    add(x, y, z, Math.max(0.12, r || 0.15) * 1.5, h, 1, 'tree');
    add(x, y, z, cr || h * 0.2, h, con ? 0.7 : 0.25, 'crown', con ? h * 0.1 : h * 0.35);
  };
  try {
    const T = W?.trees,
      lib = T?.lib,
      list = Array.isArray(T?.trees) ? T.trees : null;
    const known = [];
    if (list && lib)
      for (const t of list) {
        if (!t || !near(t.x, t.z)) continue;
        const A = lib[t.a];
        if (!A) continue;
        const s = t.s || 1;
        tree(
          t.x,
          t.y,
          t.z,
          (A.r || 0.1) * s,
          (A.h || 10) * s,
          (A.cr || 2) * s,
          A.cls === 'sapling' ? 'sapling' : A.kind,
        );
        known.push(t);
      }
    for (const t of F.trees || [])
      if (near(t.x, t.z) && !known.some((q) => Math.abs(q.x - t.x) < 0.05 && Math.abs(q.z - t.z) < 0.05))
        tree(t.x, t.y, t.z, t.r, t.h, 0, t.kind, t.dense);
    for (const o of F.occluders || []) if (near(o.x, o.z, 30)) add(o.x, undefined, o.z, o.r, o.h, 0.8, 'solid');
    const items = W?.heroWood?.items;
    if (Array.isArray(items))
      for (const it of items) {
        if (!it || !near(it.x, it.z, 30) || (it.height || 0) > 3) continue;
        for (const q of (it.capsules || []).slice(0, 12))
          if (q.a && q.b) {
            const x = (q.a[0] + q.b[0]) / 2,
              z = (q.a[2] + q.b[2]) / 2,
              g = F.height(x, z);
            add(
              x,
              g,
              z,
              Math.max(0.4, Math.hypot(q.a[0] - q.b[0], q.a[2] - q.b[2]) / 2),
              Math.max(q.a[1], q.b[1]) - g + (q.r || 0.2),
              0.8,
              'solid',
            );
          }
      }
    for (const h of F.heroes || []) {
      if (!h || h.inHeight || !near(h.x, h.z, 30) || /caster|event/.test(h.kind || '')) continue;
      if (out.some((o) => !o.hero && Math.hypot(o.x - h.x, o.z - h.z) < (/log/.test(h.kind) ? 2.5 : 1.0))) continue;
      const n0 = out.length;
      const s = h.size || 2;
      if (/log|rock|outcrop|boulder|stone/.test(h.kind))
        add(h.x, undefined, h.z, s * 0.45, /log/.test(h.kind) ? 0.6 : s * 0.5, 0.8, 'solid');
      else tree(h.x, undefined, h.z, s * 0.012, s, 0, h.kind);
      for (let i = n0; i < out.length; i++) out[i].hero = true;
    }
  } catch (e) {}
  let plants = null;
  try {
    plants = W?.cover?.plants?.(c[0], c[2], 22);
  } catch (e) {
    plants = null;
  }
  if (Array.isArray(plants))
    for (const p of plants) {
      if (!p || !(p.h > 0.15)) continue;
      const g = String(p.group || '');
      add(p.x, p.y, p.z, Math.min(p.r || 0.3, 2), p.h, DENSE.test(g) ? 0.8 : THIN.test(g) ? 0.12 : 0.35, 'cover');
    }
  else
    for (const q of F.clumps || [])
      if (Array.isArray(q) && near(q[0], q[1], 25)) add(q[0], undefined, q[1], q[2] || 0.6, 0.7, 0.5, 'cover');
  return out;
}

export function backdrop(F, cam, things, o = {}) {
  const v = eye(cam),
    L = [];
  for (const t of things) {
    const a = see(v, [t.x, t.y + t.y0, t.z]),
      b = see(v, [t.x, t.y + t.h, t.z]);
    if (!a || !b) continue;
    const w = t.r / (a[2] * v.ty);
    if (Math.abs(a[0]) > 3.5 + w) continue;
    L.push({ x: a[0], w, y0: a[1], y1: b[1], z: a[2], t });
  }
  const sky = new Map();
  const skyline = (x) => {
    const key = Math.round(x * 12);
    if (sky.has(key)) return sky.get(key);
    const s = (key / 12) * v.ty,
      d = nrm([v.f[0] + v.r[0] * s, 0, v.f[2] + v.r[2] * s]);
    let best = -9,
      at = 0;
    for (let k = 6; k < 60; k += k < 30 ? 1.5 : 4) {
      const px = v.p[0] + d[0] * k,
        pz = v.p[2] + d[2] * k,
        e = (F.height(px, pz) - v.p[1]) / k;
      if (e > best) {
        best = e;
        at = k;
      }
    }
    const q = see(v, [v.p[0] + d[0] * at, v.p[1] + best * at, v.p[2] + d[2] * at]);
    const r = { y: q ? q[1] : 0, z: at };
    sky.set(key, r);
    return r;
  };
  const clearR = o.clearR ?? 0;
  return (c, hw, h) => {
    const g = F.height(c[0], c[2]),
      a = see(v, [c[0], g, c[2]]),
      b = see(v, [c[0], g + h, c[2]]);
    if (!a || !b) return 0;
    const w = hw / (a[2] * v.ty),
      x0 = a[0] - w,
      x1 = a[0] + w,
      y0 = a[1],
      y1 = b[1],
      area = Math.max(1e-6, (x1 - x0) * (y1 - y0));
    let s = 0;
    for (const q of L) {
      if (q.z < a[2] - 8 || q.z > a[2] + 30 || q.x + q.w < x0 || q.x - q.w > x1) continue;
      const ox = Math.min(x1, q.x + q.w) - Math.max(x0, q.x - q.w),
        oy = Math.min(y1, q.y1) - Math.max(y0, q.y0);
      if (ox <= 0 || oy <= 0) continue;
      let k = q.t.k;
      if (q.t.kind === 'cover' && clearR && Math.hypot(q.t.x - c[0], q.t.z - c[2]) < clearR + 6) k *= 0.3;
      if (q.z < a[2]) k *= 1.5;
      else k *= cl(1.3 - (q.z - a[2]) / 18, 0.15, 1);
      s += (k * ox * oy) / area;
    }
    const S = skyline(a[0]);
    if (S.z > a[2]) {
      const above = cl((y1 - S.y) / Math.max(1e-6, y1 - y0), 0, 1);
      s += (o.above ?? 0.25) * above;
    }
    return s;
  };
}

export function calmBehind(W, cam, c, hw, h, depth = 9) {
  const C = W?.cover;
  if (!C?.gen?.clear && !C?.clear) return 0;
  try {
    const v = eye(cam),
      a = see(v, c),
      b = see(v, [c[0], c[1] + h, c[2]]);
    if (!a || !b) return 0;
    const w = hw / (a[2] * v.ty);
    const test = (x, y, z, r, ph) => {
      if (!(ph > 0.35)) return false;
      const q = see(v, [x, y, z]),
        t = see(v, [x, y + ph, z]);
      if (!q || !t || q[2] < a[2] - 3 || q[2] > a[2] + depth) return false;
      const e = (Math.min(r || 0.3, 1.2) * 0.6) / (q[2] * v.ty);
      return Math.abs(q[0] - a[0]) < w + e && t[1] > a[1] && q[1] < b[1];
    };
    if (C.gen?.clear) return C.gen.clear(test) || 0;
    let n = 0;
    for (const p of C.plants?.(c[0], c[2], depth + 3) || [])
      if (test(p.x, p.y, p.z, p.r, p.h)) n += C.clear(p.x, p.z, 0.05) || 0;
    return n;
  } catch (e) {
    return 0;
  }
}
