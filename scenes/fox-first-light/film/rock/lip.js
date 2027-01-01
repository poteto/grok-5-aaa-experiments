const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

function viewOf(cam, fox) {
  const f = norm(sub(cam.target, cam.position)),
    r = norm(cross(f, [0, 1, 0])),
    u = cross(r, f),
    ty = Math.tan((cam.fovY * Math.PI) / 360);
  const v = {
    p: cam.position,
    f,
    r,
    u,
    ty,
    tx: (ty * 16) / 9,
    fox,
    d: Math.hypot(cam.target[0] - cam.position[0], cam.target[2] - cam.position[2]),
  };
  v.fd = fox ? Math.hypot(fox[0] - v.p[0], fox[2] - v.p[2]) : v.d;
  return v;
}

function proj(v, x, y, z) {
  const d = [x - v.p[0], y - v.p[1], z - v.p[2]],
    zc = dot(d, v.f);
  return [dot(d, v.r) / (zc * v.tx), dot(d, v.u) / (zc * v.ty), zc];
}
function ray(v, sx) {
  const dx = v.f[0] + v.r[0] * sx * v.tx,
    dz = v.f[2] + v.r[2] * sx * v.tx,
    l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

function crest(H, v, sx, from, to) {
  const [dx, dz] = ray(v, sx);
  let best = -1e9,
    at = null;
  for (let d = Math.max(2, from); d <= to + 14; d += d > 40 ? 1 : 0.4) {
    const x = v.p[0] + dx * d,
      z = v.p[2] + dz * d,
      y = H(x, z),
      e = (y - v.p[1]) / d;
    if (e > best) {
      if (d > to) break;
      best = e;
      at = { x, z, y, d, e };
      continue;
    }
    if (v.p[1] + best * d - y > 1.0 && d - at.d > 1.5) return at;
  }
  if (at && at.d < to - 2) {
    at.soft = true;
    return at;
  }
  return null;
}

export function vistasOf(L) {
  const out = [];
  const take = (o, key) => {
    if (!o || typeof o !== 'object') return;
    let at = typeof o.at === 'function' ? (x, z) => +o.at(x, z) || 0 : null;
    if (!at && Array.isArray(o.from) && Array.isArray(o.dir) && o.halfAngle) {
      const fx = o.from[0],
        fz = o.from[o.from.length - 1],
        l = Math.hypot(o.dir[0], o.dir[o.dir.length - 1]) || 1,
        dx = o.dir[0] / l,
        dz = o.dir[o.dir.length - 1] / l,
        w = Math.tan((o.halfAngle * Math.PI) / 180);
      at = (x, z) => {
        const t = (x - fx) * dx + (z - fz) * dz;
        return t > (o.near ?? 0) && t < (o.far ?? 1e4) && Math.abs((x - fx) * dz - (z - fz) * dx) < w * t ? 1 : 0;
      };
    }
    if (at)
      out.push({
        at,
        ceiling: typeof o.ceiling === 'function' ? o.ceiling : () => -1e9,
        hunt: /hunt|leap/i.test(String(o.shot || '')) || (!o.shot && key === 'vista'),
      });
  };
  for (const src of [L, L?.meta])
    for (const k of Object.keys(src || {})) if (/vista/i.test(k)) for (const o of [].concat(src[k])) take(o, k);
  for (const s of Array.isArray(L?.shots) ? L.shots : [])
    if (s?.vista) for (const o of [].concat(s.vista)) take({ shot: s.id, ...o }, 'vista');
  return out;
}

export function site(env) {
  const H = env.height,
    shots = (env.shots || []).filter((s) => s.cam);
  const views = (s) => {
    const out = [],
      n = s.at && s.t1 > s.t0 ? 5 : 1;
    for (let i = 0; i < n; i++) {
      const t = s.t0 + (s.t1 - s.t0) * (0.05 + (0.9 * i) / Math.max(1, n - 1));
      const cam = n > 1 ? s.at(t) : s.cam;
      if (!cam?.position || !cam.target) continue;
      out.push(viewOf(cam, env.foxAt && n > 1 ? env.foxAt(t) : null));
    }
    return out;
  };
  const width = (s) =>
    s.width ||
    ((2 * Math.tan((s.cam.fovY * Math.PI) / 360) * 16) / 9) * Math.hypot(...sub(s.cam.target, s.cam.position));
  const isLeap = (s) => s.leap ?? (!s.establish && /hunt|leap|pounce/i.test(s.id || ''));
  const leap = shots.filter(isLeap),
    rest = shots.filter((s) => !isLeap(s));
  const wide = rest.find((s) => s.establish) || [...rest].sort((a, b) => width(b) - width(a))[0];
  const before = rest.filter((s) => s !== wide && (!leap.length || !(s.t0 > leap[0].t0)));
  const stalk =
    before.find((s) => /stalk|approach/i.test(s.id || '') || (s.beats || []).includes('stalk')) || before[0];
  const G = {
    wide: wide ? views(wide) : [],
    stalk: stalk ? views(stalk) : [],
    leap: leap.flatMap(views),
    other: rest.filter((s) => s !== wide && s !== stalk).flatMap(views),
  };
  const obs = [],
    trunks = [];
  for (const h of env.heroes || []) {
    if (h.inHeight || !Number.isFinite(h.x) || h.owner === 'rock') continue;
    const k = String(h.kind || ''),
      sz = +h.size || +h.height || 2;
    if (sz > 80 || /opening|vista|gap|clearing|grove|stand|drift|mound/i.test(k)) continue;
    if (/log|trunk|fallen|deadwood|tangle/i.test(k)) {
      const c = Math.cos(h.rot || 0),
        s = Math.sin(h.rot || 0),
        L = /tangle/i.test(k) ? sz * 0.3 : sz / 2;
      for (let i = -4; i <= 4; i++) obs.push([h.x + (c * L * i) / 4, h.z + (s * L * i) / 4, 0.5]);
    } else {
      const small = /sapling|shrub|bush|snag|stump|grass|young/i.test(k) || sz < 7;
      obs.push([h.x, h.z, Math.min(+h.clear || 9, small ? 0.6 : 1.0)]);
      if (!small) trunks.push([h.x, h.z, /veteran/i.test(k) ? 0.6 : /multi|clump/i.test(k) ? 0.7 : 0.3]);
    }
  }
  for (const e of env.sites || []) {
    if (Number.isFinite(e?.x) && Number.isFinite(e?.z)) obs.push([e.x, e.z, 1.2]);
    for (const a of [e?.alt, e?.tip])
      if (Array.isArray(a) && a.length >= 2 && Number.isFinite(a[0])) obs.push([a[0], a[a.length - 1], 0.8]);
  }
  const vistas = env.vistas || [];
  const sd = env.sunDir,
    sl = Math.hypot(sd[0], sd[2]) || 1,
    rise = sd[1] / sl;
  const K = {
    env,
    H,
    G,
    obs,
    trunks,
    clearOf: (x, z, r) => obs.every((q) => Math.hypot(q[0] - x, q[1] - z) > q[2] + r),
    inVista: (x, y, z) => vistas.some((v) => v.hunt && v.at(x, z) > 0.3 && y > v.ceiling(x, z)),
    lit: (x, y, z) => {
      for (let d = 2; d < 80; d *= 1.6) if (H(x + (sd[0] / sl) * d, z + (sd[2] / sl) * d) > y + d * rise) return 0;
      return 1;
    },
    hidden(v, x, y, z, r) {
      const [sx, , zc] = proj(v, x, y, z),
        hw = r / (zc * v.tx);
      let hid = 0;
      for (const t of trunks) {
        const [tx, , tz] = proj(v, t[0], y, t[1]);
        if (tz <= 0.5 || tz > zc) continue;
        const tw = t[2] / (tz * v.tx),
          ov = Math.min(sx + hw, tx + tw) - Math.max(sx - hw, tx - tw);
        if (ov > 0) hid += ov / (2 * hw);
      }
      return Math.min(1, hid);
    },
    sunk(v, x, y, z) {
      const dx = x - v.p[0],
        dz = z - v.p[2],
        d = Math.hypot(dx, dz);
      let top = -1e9;
      for (let t = 2; t < d - 0.8; t += Math.max(0.5, d / 40))
        top = Math.max(top, (H(v.p[0] + (dx * t) / d, v.p[2] + (dz * t) / d) - v.p[1]) / t);
      return Math.max(0, v.p[1] + top * d - y);
    },
    onFox(v, x, y, z, r, h, pad = 0.7) {
      if (!v.fox) return false;
      const [sx, sy, zc] = proj(v, x, y, z),
        [fx, fy, fz] = proj(v, v.fox[0], v.fox[1], v.fox[2]);
      return (
        zc > 0 &&
        Math.abs(sx - fx) < r / (zc * v.tx) + pad / (fz * v.tx) &&
        sy - (h * 0.5) / (zc * v.ty) < fy + 0.5 / (fz * v.ty)
      );
    },
    seen(V, x, y, z, r, margin = 0.7) {
      let n = 0;
      for (const v of V) {
        const [sx, sy, zc] = proj(v, x, y, z);
        if (
          zc > 2 &&
          Math.abs(sy) < 0.95 &&
          Math.abs(sx) + (margin * r) / (zc * v.tx) < 1 &&
          K.hidden(v, x, y, z, r) < 0.25
        )
          n++;
      }
      return V.length ? n / V.length : 0;
    },
    take(x, z, r) {
      obs.push([x, z, r]);
    },
  };
  return K;
}

export function reveal(K, x, z, r, h, o = {}) {
  const { env, H, G } = K,
    groups = [G.wide, G.stalk, G.other].filter((V) => V.length);
  if (!groups.length || Math.hypot(x, z) > 120) return { x, z, moved: 0 };
  const vis = (px, pz, margin) => {
    const y = H(px, pz) + h * 0.5;
    let b = 0;
    for (const V of groups) b = Math.max(b, K.seen(V, px, y, pz, r, margin));
    return b;
  };
  if (vis(x, z, 0.4) >= 0.6) return { x, z, moved: 0 };
  const ok = (px, pz, strict) => {
    const g = H(px, pz),
      y = g + h * 0.5;
    if (env.routeDist(px, pz) < r + 1.8 || !K.clearOf(px, pz, r * (strict ? 0.9 : 0.6)) || K.inVista(px, g + h, pz))
      return false;
    if (vis(px, pz, strict ? 0.9 : 0.6) < (strict ? 0.8 : 0.6)) return false;
    for (const v of G.leap) {
      const [sx, , zc] = proj(v, px, y, pz);
      if (zc > 0 && Math.abs(sx) < (strict ? 0.9 : 0.8) + r / (zc * v.tx)) return false;
    }
    let over = 0;
    for (const v of [...G.stalk, ...G.other]) if (K.onFox(v, px, y, pz, r, h)) over++;
    if (over > (strict ? 1 : 3)) return false;
    if (env.blocksView(px, pz, r, h) || env.blocksSun(px, pz, r, h)) return false;
    for (const V of groups)
      if (K.seen(V, px, y, pz, r, 0.6) >= 0.6 && K.sunk(V[V.length >> 1], px, g, pz) > h * 0.5) return false;
    return true;
  };
  const max = o.max ?? 10;
  let best = null,
    bs = -1e9,
    stop = max;
  for (let d = 0.75; d <= Math.min(max, stop); d += 0.75) {
    const n = Math.ceil((d * 6.283) / 0.75);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283,
        px = x + Math.cos(a) * d,
        pz = z + Math.sin(a) * d;
      if (!ok(px, pz, false)) continue;
      const g = H(px, pz);
      let sc = K.lit(px, g + h, pz) * 0.5 - Math.abs(g - H(x, z)) * 0.3 - d * 0.6 + (ok(px, pz, true) ? 1.2 : 0);
      for (const V of groups) sc += 0.5 * K.seen(V, px, g + h * 0.5, pz, r, 0.6);
      if (sc > bs) {
        bs = sc;
        best = { x: px, z: pz, moved: d };
      }
      stop = Math.min(stop, d + 2.5);
    }
  }
  return best || { x, z, moved: 0 };
}

export function findLip(K, o = {}) {
  const { env, H, G } = K,
    want = o.count ?? 2;
  if (!want || (!G.wide.length && !G.stalk.length)) return [];
  const cand = [];
  for (const role of ['wide', 'stalk']) {
    const V = G[role];
    if (!V.length) continue;
    for (const v of V.length > 1 ? [V[0], V[2], V[4]] : V) {
      if (v.fd > 80) continue;
      for (let sx = -0.9; sx <= 0.9001; sx += 0.06) {
        const c = crest(H, v, sx, v.fd + 1.5, v.fd + 45);
        if (!c) continue;
        for (const off of [-0.8, -2, 0.3, -4, -7]) {
          const d = c.d + off;
          if (d < v.fd + 3) continue;
          const k = d / c.d,
            x = v.p[0] + (c.x - v.p[0]) * k,
            z = v.p[2] + (c.z - v.p[2]) * k,
            y = H(x, z);
          const under = Math.max(0, v.p[1] + c.e * d - y);
          cand.push({
            x,
            z,
            y,
            d,
            role,
            v,
            pen: Math.min(2, Math.abs(off) * 0.4) * 0.25 + under * 1.2 + (c.soft ? 0.3 : 0),
          });
        }
      }
    }
  }
  const sizeFor = (c) => {
    const v = G.wide[0] || c.v,
      d = Math.hypot(c.x - v.p[0], c.z - v.p[2]);
    let s = clamp(2 * d * v.tx * 0.13, 2.2, 3.6);
    const w = G.stalk[G.stalk.length >> 1];
    if (w) {
      const [sx, , zc] = proj(w, c.x, c.y, c.z);
      if (zc > 0 && Math.abs(sx) < 1.2) s = Math.max(1.8, Math.min(s, 2 * zc * w.tx * 0.2));
    }
    return s;
  };
  const merit = (c, size, strict) => {
    const r = size * 0.65,
      h = size * 0.38,
      y = c.y + h * 0.5;
    if (env.routeDist(c.x, c.z) < r * 0.8 + (strict ? 2.0 : 1.5)) return null;
    if (!K.clearOf(c.x, c.z, strict ? r * 0.8 : r * 0.5) || K.inVista(c.x, c.y + h, c.z)) return null;
    if (env.blocksView(c.x, c.z, r, h) || env.blocksSun(c.x, c.z, r, h)) return null;
    let sc = -c.pen - Math.max(0, c.d - c.v.fd - 15) * 0.04;
    const seen = {};
    for (const v of G.leap) {
      const [sx, , zc] = proj(v, c.x, y, c.z);
      if (zc <= 0) continue;
      const hw = r / (zc * v.tx);
      if (Math.abs(sx) < (strict ? 0.6 : 0.4) + hw || K.onFox(v, c.x, y, c.z, r, h, strict ? 0.8 : 0.5)) return null;
      if (Math.abs(sx) < 1.0 + hw) sc -= 0.8 / G.leap.length;
    }
    for (const role of ['wide', 'stalk', 'other']) {
      let acc = 0;
      for (const v of G[role]) {
        const [sx, sy, zc] = proj(v, c.x, y, c.z);
        if (zc < 2 || Math.abs(sy) > 0.9) continue;
        const hw = r / (zc * v.tx),
          a = Math.abs(sx);
        if (a > 1 + hw * 0.3) continue;
        if (K.onFox(v, c.x, y, c.z, r, h)) acc -= role === 'stalk' ? 1.2 : 0.6;
        const hid = K.hidden(v, c.x, y, c.z, r),
          inside = a + hw * 0.9 < 1 && hid < 0.25;
        acc -= hid * 3;
        acc += (!inside ? 0.1 - hid : a < 0.3 ? (role === 'wide' ? 0.35 : 0.5) : 1) * (hw > 0.45 ? 0.5 : 1);
        if (inside) {
          seen[role] = (seen[role] || 0) + 1 / G[role].length;
          seen[role + 'X'] = sx;
        }
      }
      if (G[role].length) sc += (acc / G[role].length) * (role === 'wide' ? 1.2 : role === 'stalk' ? 1.8 : 0.5);
    }
    if (!((seen.wide || 0) >= 0.6 || (seen.stalk || 0) >= 0.6)) return null;
    sc += 0.5 * K.lit(c.x, c.y + h, c.z);
    const wv = G.wide[G.wide.length >> 1];
    if (wv && seen.wide) {
      const [sx, , zc] = proj(wv, c.x, y, c.z);
      const cr = crestAt(wv, sx);
      if (cr) {
        const d = Math.hypot(c.x - wv.p[0], c.z - wv.p[2]),
          over = (c.y + h - wv.p[1]) / d - cr.e;
        if (d < cr.d) sc -= clamp(0.6 - (over * zc) / h, 0, 1.2) * 0.8;
      }
    }
    if (env.cover) {
      const k = env.cover(c.x, c.z) || {};
      sc -= 0.5 * Math.min(1, (k.birch || 0) + (k.spruce || 0)) + 0.4 * (k.brush || 0);
    }
    return { sc, seen };
  };
  const cache = new Map();
  const crestAt = (v, sx) => {
    const k = Math.round(sx * 25);
    if (!cache.has(k)) cache.set(k, crest(H, v, k / 25, v.fd + 1.5, v.fd + 45));
    return cache.get(k);
  };
  const pick = (strict) => {
    const L = [];
    for (const c of cand) {
      const size = sizeFor(c),
        q = merit(c, size, strict);
      if (q && q.sc > 0.2) L.push({ ...c, size, sc: q.sc - (strict ? 0 : 0.8), seen: q.seen });
    }
    return L;
  };
  const L = [...pick(true), ...pick(false)].sort((a, b) => b.sc - a.sc);
  const out = (o.have || []).map((q) => {
    const seen = {},
      y = H(q.x, q.z) + q.h * 0.5;
    for (const role of ['wide', 'stalk']) {
      const s = K.seen(G[role], q.x, y, q.z, q.r);
      if (s > 0) {
        seen[role] = s;
        seen[role + 'X'] = proj(G[role][G[role].length >> 1], q.x, y, q.z)[0];
      }
    }
    return { x: q.x, z: q.z, seen, old: true };
  });
  const made = [];
  while (made.length < want && L.length) {
    let best = null,
      bs = made.length ? -0.2 : -1e9;
    for (const c of L) {
      if (out.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 5)) continue;
      let sc = c.sc;
      for (const role of ['wide', 'stalk']) {
        const q = out.find((q) => (q.seen[role] || 0) > 0.5),
          has = (c.seen[role] || 0) > 0.5;
        if (has && !q) sc += 1.2;
        if (has && q) sc -= Math.abs(q.seen[role + 'X'] - c.seen[role + 'X']) < 0.5 ? 2 : 0.3;
      }
      if (sc > bs) {
        bs = sc;
        best = c;
      }
    }
    if (!best) break;
    const m = { ...best, size: made.length ? best.size * 0.85 : best.size };
    out.push(m);
    made.push(m);
  }
  return made.map((c) => ({
    x: c.x,
    z: c.z,
    y: c.y,
    size: c.size,
    yaw: Math.atan2(c.v.p[0] - c.x, c.v.p[2] - c.z),
    seen: c.seen,
  }));
}

export function findHunt(K, o = {}) {
  const { env, H, G } = K;
  const shot = (env.shots || []).find(
    (s) => s.cam && (s.leap ?? (!s.establish && /hunt|leap|pounce/i.test(s.id || ''))),
  );
  if (!shot) return null;
  const V = [],
    live = shot.at && shot.t1 > shot.t0 && env.foxAt;
  const n = live ? 16 : 1;
  for (let i = 0; i < n; i++) {
    const t = live ? shot.t0 + (shot.t1 - shot.t0) * (0.03 + (0.94 * i) / (n - 1)) : 0,
      cam = live ? shot.at(t) : shot.cam;
    if (!cam?.position || !cam.target) continue;
    const fox = live ? env.foxAt(t) : [cam.target[0], H(cam.target[0], cam.target[2]) + 0.25, cam.target[2]];
    const v = viewOf(cam, fox);
    v.g = H(fox[0], fox[2]);
    v.air = fox[1] - v.g > 0.45;
    v.t = t;
    V.push(v);
  }
  if (!V.length) return null;
  const LP = env.leap;
  const arc = [];
  if (live) {
    const a = Number.isFinite(LP?.launch) ? LP.launch - 0.2 : shot.t0,
      b = Number.isFinite(LP?.impact) ? LP.impact + 0.3 : shot.t1,
      m = Number.isFinite(LP?.launch) ? 10 : 40;
    for (let i = 0; i <= m; i++) {
      const t = a + ((b - a) * i) / m,
        f = env.foxAt(t),
        g = H(f[0], f[2]);
      if (f[1] - g > 0.4) {
        const v = viewOf(shot.at(t), f);
        v.g = g;
        arc.push(v);
      }
    }
  }
  const v0 = V[0],
    v1 = V[V.length - 1];
  const way = Math.sign(dot(sub(v1.fox, v0.fox), v0.r)) || 1;
  const things = [];
  for (const h of env.heroes || []) {
    if (h.inHeight || !Number.isFinite(h.x) || h.owner === 'rock') continue;
    const k = String(h.kind || ''),
      sz = +h.size || +h.height || 2;
    if (sz > 80 || Math.hypot(h.x - v0.fox[0], h.z - v0.fox[2]) > 80) continue;
    if (/opening|vista|gap|clearing|grove|stand|drift|mound/i.test(k)) continue;
    const g = H(h.x, h.z);
    if (/log|trunk|fallen|deadwood|tangle|branch|limb/i.test(k)) {
      const c = Math.cos(h.rot || 0),
        s = Math.sin(h.rot || 0),
        L = Math.max(1.2, sz / 2),
        top = /prop|lean|tilt/i.test(k) ? 1.2 : /branch|tangle/i.test(k) ? 0.6 : 0.45;
      const br = /branch|tangle/i.test(k),
        st = L / 4;
      for (let i = -4; i <= 4; i++)
        things.push({
          x: h.x + (c * L * i) / 4,
          z: h.z + (s * L * i) / 4,
          r: br ? 0.6 : 0.3,
          w: Math.max(0.15, st * 0.5),
          g,
          top,
        });
    } else {
      const small = /sapling|shrub|bush|snag|stump|grass|young/i.test(k) || sz < 7;
      things.push({ x: h.x, z: h.z, r: small ? 0.4 : 0.3, w: small ? 0.35 : 0.15, g, top: sz, trunk: !small });
    }
  }
  for (const q of o.have || []) things.push({ x: q.x, z: q.z, r: q.r, w: q.r, g: H(q.x, q.z), top: q.h });
  const vistas = (env.vistas || []).filter((v) => v.hunt);
  const inV = (x, z) => vistas.reduce((m, v) => Math.max(m, v.at(x, z)), 0);
  const sd = env.sunDir,
    sl = Math.hypot(sd[0], sd[2]) || 1,
    ux = sd[0] / sl,
    uz = sd[2] / sl,
    rise = sd[1] / sl;
  const sky = new Map();
  const skyAt = (dx, dz, from) => {
    const key = Math.round(Math.atan2(dx, dz) * 400);
    if (!sky.has(key)) {
      const a = key / 400,
        ex = Math.sin(a),
        ez = Math.cos(a);
      let best = -1e9,
        at = from;
      for (let d = from; d < from + 60; d += d - from > 20 ? 1.5 : 0.5) {
        const e = (H(v0.p[0] + ex * d, v0.p[2] + ez * d) - v0.p[1]) / d;
        if (e > best) {
          best = e;
          at = d;
        }
      }
      sky.set(key, { e: best, d: at });
    }
    return sky.get(key);
  };
  let split = V.length;
  if (Number.isFinite(LP?.launch)) {
    split = V.findIndex((v) => v.t > LP.launch);
    if (split < 0) split = V.length;
  } else if (V.length > 1) split = V.length >> 1;
  const nPre = V.filter((v, i) => i < split && !v.air).length,
    nPost = V.filter((v, i) => i >= split && !v.air).length,
    nHold = Math.max(1, nPre + nPost);
  const out = [];
  const refs = n > 1 ? [V[1], V[n >> 1], V[n - 2]] : V;
  const seenKey = new Set();
  for (const v of refs)
    for (let sx = -0.95; sx <= 0.951; sx += 0.05)
      for (let back = o.back ?? 4; back <= 24; back += back < 12 ? 0.75 : 2) {
        const d = v.fd + back,
          [dx, dz] = ray(v, sx),
          x = v.p[0] + dx * d,
          z = v.p[2] + dz * d;
        const key = Math.round(x * 5) + ',' + Math.round(z * 2);
        if (seenKey.has(key)) continue;
        seenKey.add(key);
        const size = o.size || clamp(2 * d * v.tx * 0.2, 0.7, 1.8),
          r = size * 0.55,
          h = size * 0.4;
        const g = H(x, z);
        if (env.routeDist(x, z) < r + 2.5) continue;
        if (things.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r + 0.15)) continue;
        if ((env.sites || []).some((q) => Number.isFinite(q?.x) && Math.hypot(q.x - x, q.z - z) < (+q.r || 1) + r))
          continue;
        const e = 0.6,
          slope = Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
        if (slope > 0.4) continue;
        if (env.blocksView(x, z, r, h) || env.blocksSun(x, z, r, h)) continue;
        let vis = 0,
          clash = 0,
          edge = 0,
          hid = 0,
          cnt = 0,
          first = 0,
          last = 0;
        for (let i = 0; i < V.length; i++) {
          const w = V[i],
            [px, py, zc] = proj(w, x, g + h * 0.5, z);
          if (zc < 2) continue;
          const hw = r / (zc * w.tx),
            hh = (h * 0.5) / (zc * w.ty);
          const inside = clamp((1 - Math.abs(px) + hw) / (2 * hw), 0, 1);
          if (inside <= 0 || Math.abs(py) > 0.85) continue;
          const [fx, , fz] = proj(w, w.fox[0], w.g, w.fox[2]),
            fy0 = proj(w, w.fox[0], w.g, w.fox[2])[1],
            fy1 = proj(w, w.fox[0], Math.max(w.g + 0.55, w.fox[1] + 0.25), w.fox[2])[1];
          const pre = i < split,
            ka = (pre ? 0.38 : 0.36) / (fz * w.tx),
            kb = (pre ? 0.7 : 0.42) / (fz * w.tx);
          const f0 = fx - (way > 0 ? kb : ka),
            f1 = fx + (way > 0 ? ka : kb);
          const ox = Math.max(0, Math.min(px + hw, f1) - Math.max(px - hw, f0)) / (2 * hw);
          const oy = py - hh < fy1 + 0.06 / (fz * w.ty) && py + hh > fy0 ? 1 : 0;
          const c = ox * oy;
          if (w.air) continue;
          clash += c;
          vis += inside * (1 - c);
          if (pre) first += inside * (1 - c);
          else last += inside * (1 - c);
          edge += Math.abs(Math.abs(px) - 0.6) * inside;
          cnt += inside;
        }
        if (vis / nHold < 0.3) continue;
        let onArc = 0;
        for (const w of arc) {
          const [px, py, zc] = proj(w, x, g + h * 0.5, z),
            [fx, fy, fz] = proj(w, w.fox[0], w.fox[1], w.fox[2]);
          if (
            zc > 0 &&
            Math.abs(px - fx) < r / (zc * w.tx) + 0.55 / (fz * w.tx) &&
            Math.abs(py - fy) < (h * 0.5) / (zc * w.ty) + 0.4 / (fz * w.ty)
          )
            onArc++;
        }
        const wm = V[first >= last ? 1 % V.length : V.length - 1 - (V.length > 2 ? 1 : 0)];
        const [mx, my, mz] = proj(wm, x, g + h * 0.5, z),
          mw = r / (mz * wm.tx);
        let crowd = 0;
        for (const q of things) {
          const [qx, , qz] = proj(wm, q.x, q.g, q.z);
          if (qz < 1) continue;
          const qw = q.w / (qz * wm.tx),
            ov = Math.min(mx + mw, qx + qw) - Math.max(mx - mw, qx - qw);
          if (ov <= 0) continue;
          const qt = proj(wm, q.x, q.g + q.top, q.z)[1];
          if (qz < mz) {
            if (qt > my - (h * 0.3) / (mz * wm.ty)) hid += ov / (2 * mw);
          } else if (qz < mz + 20) {
            const qb = proj(wm, q.x, q.g, q.z)[1],
              mh = (h * 0.5) / (mz * wm.ty);
            if (qb < my + mh * 1.5 && qt > my - mh) crowd += (ov / (2 * mw)) * (q.trunk ? 0.4 : 0.7);
          }
        }
        const sunk = K.sunk(wm, x, g, z);
        if (sunk > h * 0.4) continue;
        const dd = Math.hypot(x - v0.p[0], z - v0.p[2]),
          S = skyAt((x - v0.p[0]) / dd, (z - v0.p[2]) / dd, v0.fd + 1);
        const over = (((g + h - v0.p[1]) / dd - S.e) * dd) / h;
        const vk = Math.max(inV(x, z), inV(x + v0.r[0] * r, z + v0.r[2] * r), inV(x - v0.r[0] * r, z - v0.r[2] * r));
        let shade = 0;
        for (const q of things) {
          if (!q.trunk) continue;
          const ax = q.x - x,
            az = q.z - z,
            al = ax * ux + az * uz;
          if (al > 0 && al < 40 && Math.abs(ax * uz - az * ux) < 0.5 + r && q.g + q.top > g + al * rise) shade += 0.3;
        }
        const A = first / Math.max(1, nPre),
          B = last / Math.max(1, nPost);
        let sc =
          1.6 * Math.max(A, B) +
          0.8 * Math.min(A, B) -
          ((o.clash ?? 4) * clash) / nHold -
          ((o.arc ?? 0.8) * onArc) / Math.max(1, arc.length);
        sc -=
          (o.vista ?? 1) * vk * (0.3 + 0.9 * clamp(over, 0, 1)) +
          2.5 * Math.min(1, hid) +
          0.8 * Math.min(1.5, crowd) +
          0.5 * Math.min(1, shade);
        sc -= (0.8 * edge) / Math.max(cnt, 1e-3);
        sc += 0.6 * clamp(1 - Math.abs(over - 0.5) * 1.2, -0.5, 1);
        sc -= (sunk / h) * 1.5 + Math.max(0, back - 12) * 0.03 + slope;
        sc += 0.3 * K.lit(x, g + h, z);
        if (env.cover) {
          const k = env.cover(x, z) || {};
          sc -= 0.3 * Math.min(1, k.brush || 0) + Math.min(1, (k.birch || 0) + (k.spruce || 0));
        }
        for (const w of [...G.stalk, ...G.other]) if (K.onFox(w, x, g + h * 0.5, z, r, h, 0.5)) sc -= 0.15;
        out.push({
          x,
          z,
          y: g,
          size,
          sc,
          yaw: Math.atan2(wm.p[0] - x, wm.p[2] - z),
          dbg: { back, A, B, clash: clash / nHold, onArc, hid, crowd, over, vk, mx },
        });
      }
  out.sort((a, b) => b.sc - a.sc);
  if (o.all) return out;
  return out[0] && out[0].sc > (o.min ?? -1) ? out[0] : null;
}
