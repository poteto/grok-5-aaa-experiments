import { Rng, clamp, norm, sub, mad, dot, cross, len, lerp3, rot } from './geo.js';

export function viewOf(c) {
  const f = norm(sub(c.target, c.position)),
    hl = Math.hypot(f[0], f[2]) || 1,
    r = [-f[2] / hl, 0, f[0] / hl];
  return { p: Array.from(c.position), f, r, u: cross(r, f), ty: Math.tan((c.fovY * Math.PI) / 360) };
}

export const proj = (v, p) => {
  const d = sub(p, v.p),
    z = dot(d, v.f);
  return [0.5 + ((dot(d, v.r) / z / v.ty) * 9) / 32, 0.5 - dot(d, v.u) / z / v.ty / 2, z];
};

export function plan(G, stands, views, sun, opt = {}) {
  const open = (a, b) => {
    const d = sub(b, a),
      L = len(d);
    for (let t = 1; t < L - 0.6; t += 0.35) {
      const s = t / L;
      if (a[1] + d[1] * s < G.top(a[0] + d[0] * s, a[2] + d[2] * s) - 0.15) return false;
    }
    return true;
  };
  const look = (p, h, list = views) => {
    const c = [p[0], p[1] + h * 0.65, p[2]],
      per = {};
    let seen = 0,
      sky = 0,
      near = 99,
      hit = 0,
      w = 0;
    for (const V of list) {
      const [x, y, z] = proj(V.v, c);
      if (z < 2 || z > 24 || x < -0.02 || x > 1.02 || y < -0.05 || y > 1.0) continue;
      if (!open(V.v.p, c)) continue;
      seen++;
      near = Math.min(near, z);
      (per[V.shot] ||= []).push(V);
      const d = norm(sub(c, V.v.p));
      let s = 1;
      for (let t = 1.5; t < 8; t += 0.7) {
        const q = mad(c, d, t);
        if (q[1] < G.top(q[0], q[2])) {
          s = 0;
          break;
        }
      }
      sky += s;
      w += (1 + 0.6 * s) / Math.max(5, z);
      if (V.lead) {
        const [lx, ly, lz] = proj(V.v, V.lead.pos),
          r = ((V.lead.span || 3.5) * 0.4) / lz / V.v.ty / 2,
          rc = (h * 0.35) / z / V.v.ty / 2;
        if (lz > 0 && Math.hypot(((x - lx) * 16) / 9, y - ly) < r + rc) hit++;
      }
    }
    return { seen, sky: seen ? sky / seen : 0, near, hit, w, per };
  };
  const jobs = [],
    taken = [],
    few = views.filter((_, m) => m % 2 === 0);
  for (const S of stands) {
    const si = S.id,
      R = new Rng(311 + si * 29 + (S.seed || 0)),
      [ax, az] = S.at;
    const away = norm([ax - S.eye[0], 0, az - S.eye[1]]),
      right = [-away[2], 0, away[0]];
    let y0 = null;
    S.m.forEach(([kind, dx, dz, h, o = {}], i) => {
      const x0 = o.at ? o.at[0] : ax + right[0] * dx + away[0] * dz,
        z0 = o.at ? o.at[1] : az + right[2] * dx + away[2] * dz,
        reach = o.reach ?? S.reach ?? 0.6;
      let best = null;
      for (let k = 0; k < 16; k++) {
        const a = k * 2.4,
          r = k ? reach * Math.sqrt(k / 15) : 0,
          x = x0 + Math.cos(a) * r,
          z = z0 + Math.sin(a) * r;
        if (taken.some((q) => Math.hypot(q[0] - x, q[1] - z) < (q[2] + h) * 0.17)) continue;
        const g = G.ground(x, z),
          cover = Math.max(0, G.seat(x, z) - g);
        const e = 0.6,
          sx = (G.seat(x + e, z) - G.seat(x - e, z)) / (2 * e),
          sz = (G.seat(x, z + e) - G.seat(x, z - e)) / (2 * e),
          slope = Math.hypot(sx, sz);
        const lift = Math.min(cover, 3) * (o.lift ?? S.lift ?? (kind === 'fan' ? 0.8 : 0.7)),
          p = [x, g + lift + (o.dy || 0), z],
          L = look(p, h, few);
        const drop = y0 === null ? 0 : Math.max(0, Math.abs(p[1] - y0) - 0.7);
        const sc =
          (L.w * (1 - 0.4 * (r / reach))) /
            (1 + 0.4 * Math.max(0, slope - 1) + 0.3 * Math.max(0, cover - 1.4) + 0.3 * L.hit + 1.5 * drop) +
          1e-3 * (1 - r);
        if (!best || sc > best.sc) best = { sc, p, up: lift, nrm: norm([-sx, 1, -sz]) };
      }
      if (!best) return;
      const { p: p0, nrm } = best;
      if (y0 === null) y0 = p0[1];
      taken.push([p0[0], p0[2], h]);
      let p = p0,
        up0 = best.up;
      const H0 = h;
      if (o.trim) {
        const [tr = 0, ta = 0, tu = 0, ts = 1] = o.trim,
          x = p0[0] + right[0] * tr + away[0] * ta,
          z = p0[2] + right[2] * tr + away[2] * ta;
        const g = G.ground(x, z),
          lift = Math.min(Math.max(0, G.seat(x, z) - g), 3) * (o.lift ?? S.lift ?? (kind === 'fan' ? 0.8 : 0.7));
        p = [x, p0[1] + (tr || ta ? clamp(g + lift + (o.dy || 0) - p0[1], -0.3, 0.3) : 0) + tu, z];
        up0 = Math.max(0, p[1] - g);
        h = h * ts;
      }
      let gap = 0;
      if (G.seated) {
        const mv = clamp(G.shift(p[0], p[2]), -0.6, 0.4) * (o.lift ?? S.lift ?? (kind === 'fan' ? 0.8 : 0.7));
        let y = p[1] + mv;
        gap = y - G.rest(p[0], p[2]);
        const most = (kind === 'fan' ? 0.25 : 0.1) + Math.max(0, o.dy || 0) * 0.8;
        if (gap > most) {
          const dn = Math.min(gap - most, 0.4);
          y -= dn;
          gap -= dn;
        }
        p = [p[0], y, p[2]];
        up0 = Math.max(0, y - G.ground(p[0], p[2]));
      }
      const L = look(p, h);
      const toC = norm([S.eye[0] - p[0], 0, S.eye[1] - p[2]]);
      let up = norm(
        mad(lerp3([0, 1, 0], nrm, (kind === 'fan' ? 0.15 : 0.25) * (S.tilt ?? 1)), [R.g(), 0, R.g()], 0.06),
      );
      up = norm(mad(up, right, (o.lean ?? 0) + (S.lean ?? 0)));
      up = norm(mad(up, away, o.back ?? 0));
      const slant = o.slant ?? (kind === 'fan' ? (i % 2 ? -1 : 1) * R.r(0.4, 0.55) : 0);
      const fwd = rot(toC, [0, 1, 0], slant);
      const gn = 7,
        ext = clamp(h * 0.45, 0.5, 1.0),
        gh = new Float32Array(gn * gn);
      for (let j = 0; j < gn; j++)
        for (let m = 0; m < gn; m++)
          gh[j * gn + m] = clamp(
            (G.drawn || G.top)(p[0] + ((m / (gn - 1)) * 2 - 1) * ext, p[2] + ((j / (gn - 1)) * 2 - 1) * ext) -
              p[1] -
              0.15,
            -1,
            0.6,
          );
      gh[(gn * gn) >> 1] = 0;
      const pals = S.pal || ['ochre', 'brown', 'tan'],
        d = Math.max(5, L.near);
      const px = d / 706;
      jobs.push({
        o: p,
        seed: 613 * (si + 1) + i * 17 + (S.seed || 0),
        lod: d < (opt.near ?? 6.5) && i < 1 ? 1 : 0.5,
        sun,
        ground: { n: gn, ext, h: gh },
        part: {
          kind,
          up,
          fwd,
          size: h,
          pal: o.pal || pals[i % pals.length],
          v: o.v ?? si + i,
          wide: o.wide ?? (kind === 'fan' ? 1.15 : 1.12),
          full: o.full ?? S.full ?? 1,
          layers: o.layers ?? (H0 > 1.7 ? 3 : 2),
          crowns: o.crowns,
          gain: (o.gain ?? 1) * (S.gain ?? 1),
          soft: 1.0 + [0.05, -0.08, 0.1, -0.04, 0.08][i % 5],
          pitch: clamp(Math.max(h * 0.0115, px * 1.4), 0.018, 0.026),
          tip: clamp(px * 0.45, 0.0075, 0.011),
          down: up0,
          shape: o.shape ?? (si + i) % 5,
          form: o.form,
          dense: o.dense,
          body: o.body ?? S.body ?? opt.body ?? (i === 0 ? 1 : 0.7),
          seat: o.seat ?? S.seat ?? opt.seat ?? 0.7,
          skirt: o.skirt ?? S.skirt,
          maxSwing: o.maxSwing ?? S.maxSwing,
          loose: o.loose ?? S.loose,
          settle: o.settle ?? S.settle,
          vary: o.vary ?? S.vary ?? opt.vary ?? 0.3,
          pal2: o.pal2,
          gap: kind === 'fan' ? 0 : Math.max(0, gap),
        },
        slant,
        tune: o,
        kind,
        h,
        d,
        sky: L.sky,
        stand: S.name,
        si,
        lead: i === 0,
        clump: si * 64 + i,
        per: L.per,
        fit: o.fit ?? S.fit ?? 1,
        calm: o.calm ?? S.calm ?? 0,
      });
    });
  }
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  for (const j of jobs) {
    const { tune: o, slant } = j;
    delete j.tune;
    delete j.slant;
    if (j.kind !== 'fan') continue;
    const f = j.part.fwd,
      fa = Math.atan2(f[0], f[2]),
      seen = [];
    for (const s in j.per)
      for (const V of j.per[s]) {
        const dx = V.v.p[0] - j.o[0],
          dz = V.v.p[2] - j.o[2],
          [sx] = proj(V.v, j.o);
        seen.push([wrap(fa - Math.atan2(dx, dz)), (sx > 0.05 && sx < 0.95 ? 1 : 0.1) / (dx * dx + dz * dz)]);
      }
    if (!seen.length) seen.push([slant, 1]);
    const W = seen.reduce((a, q) => a + q[1], 0),
      now = seen.reduce((a, q) => a + q[0] * q[1], 0) / W;
    const want = o.off ?? (j.lead ? (opt.off ?? 0.66) : (opt.off2 ?? 0.58)),
      sg = Math.abs(now) > 0.05 ? Math.sign(now) : slant < 0 ? -1 : 1;
    const top = Math.max(...seen.map((e) => e[1])),
      A = seen
        .filter((q) => q[1] > 0.5 * top)
        .map((q) => q[0] * sg)
        .sort((a, b) => a - b),
      far = A[Math.floor(A.length * 0.8)];
    const turn = sg * clamp(Math.min(want - now * sg, 0.85 - far), 0, 0.6);
    const stretch = clamp(Math.sqrt(Math.cos(now) / Math.cos(now + turn)), 1, 1.12);
    Object.assign(j.part, {
      turn,
      stretch,
      off: now + turn,
      depth: o.depth ?? (j.lead ? (opt.depth ?? 1) : 0.7),
      relief: opt.relief,
      shade: o.shade ?? opt.shade,
      keep: o.keep ?? opt.keep,
    });
    const n = 21,
      ext = 5,
      h = new Float32Array(n * n);
    for (let b = 0; b < n; b++)
      for (let a = 0; a < n; a++) {
        const x = ((a / (n - 1)) * 2 - 1) * ext,
          z = ((b / (n - 1)) * 2 - 1) * ext;
        let y = Math.min(G.top(j.o[0] + x, j.o[2] + z) - j.o[1], Math.hypot(x, z) < 0.6 ? 0.1 : 9);
        for (const q of jobs)
          if (q !== j) {
            const r = Math.hypot(q.o[0] - j.o[0] - x, q.o[2] - j.o[2] - z) / (q.h * 0.45);
            if (r < 1) y = Math.max(y, q.o[1] - j.o[1] + q.h * (0.85 - 0.4 * r * r));
          }
        h[b * n + a] = y;
      }
    j.around = { n, ext, h };
  }
  return { jobs, look };
}
