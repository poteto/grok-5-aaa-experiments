import { clamp, sstep, norm, madd, len, sub } from './common.js';

export const MAXW = 16,
  MAXJ = 4;

export function windField({ dir: d0 = [0.8, 0.6], speed = 5, ground = () => 0, vents = [] } = {}) {
  const dl = Math.hypot(d0[0], d0[1]) || 1,
    dir = [d0[0] / dl, d0[1] / dl];
  const wx = dir[0] * speed,
    wz = dir[1] * speed;
  const washes = [],
    jets = [],
    extra = [];
  function ambient(x, y, z, t, o) {
    const s = (x * dir[0] + z * dir[1]) * 0.012;
    const gst = 1 + 0.22 * Math.sin(t * 0.43 - s * 1.3) + 0.12 * Math.sin(t * 1.1 + z * 0.02 - s);
    const c = 0.15 * speed * Math.sin(t * 0.31 + x * 0.015 + y * 0.01);
    o[0] = wx * gst - dir[1] * c;
    o[1] = 0;
    o[2] = wz * gst + dir[0] * c;
    return o;
  }
  function addWash(s) {
    const d = norm(s.direction, [0, -1, 0]),
      p = [...s.position];
    let hit = null,
      L = 0;
    for (let k = 0; k < 80 && L < 90; k++) {
      const q = madd(p, d, L),
        h = q[1] - ground(q[0], q[2]);
      if (h <= 0.2) {
        hit = [q[0], ground(q[0], q[2]), q[2]];
        break;
      }
      L += Math.max(0.4, h * 0.7);
    }
    const R = Math.max(3, s.radius),
      clearance = Math.max(0, p[1] - ground(p[0], p[2]));
    const atten = hit ? 1 / (1 + (L / (1.5 * R)) ** 2) : 0,
      delay = hit ? Math.min(1.5, L / Math.max(4, s.speed)) : 0;
    washes.push({
      t: s.t,
      duration: s.duration || 0.9,
      position: p,
      direction: d,
      speed: s.speed,
      radius: R,
      hit,
      clearance,
      len: hit ? L : 60,
      hitSpeed: s.speed * atten,
      delay,
    });
    washes.sort((a, b) => a.t - b.t);
    return washes;
  }
  function addJet(j) {
    if (jets.length < MAXJ)
      jets.push({
        uniform: j.kind === 'uniform',
        c: j.position || j.center || [0, 0, 0],
        d: j.kind === 'uniform' ? j.velocity : norm(j.direction || [0, 1, 0]),
        speed: j.speed || 0,
        R: j.radius || 20,
        L: j.length || (j.radius || 20) * 12,
        t0: j.start ?? -1e4,
        t1: j.end ?? 1e4,
      });
  }
  vents.forEach(addJet);
  function wash(x, y, z, t, o) {
    let ax = 0,
      ay = 0,
      az = 0,
      sc = 0;
    for (let i = 0; i < washes.length; i++) {
      const W = washes[i],
        a = t - W.t,
        D = W.duration;
      if (a < -0.5 * D || a > W.delay + 4.5) continue;
      const R = W.radius;
      let rx = x - W.position[0],
        ry = y - W.position[1],
        rz = z - W.position[2];
      if (rx * rx + rz * rz > 25 * R * R) continue;
      let s = rx * W.direction[0] + ry * W.direction[1] + rz * W.direction[2];
      const cs = clamp(s, 0, W.len);
      rx -= W.direction[0] * cs;
      ry -= W.direction[1] * cs;
      rz -= W.direction[2] * cs;
      const rr = Math.sqrt(rx * rx + ry * ry + rz * rz) / (R * (1 - 0.25 * clamp(cs / (R * 2))));
      const ac = a - Math.min(1.5, cs / Math.max(4, W.speed)) * 0.6;
      const env = sstep(-0.5 * D, 0, ac) * Math.exp(-Math.max(0, ac) / (0.7 * D));
      const prof = 1 - sstep(0.6, 1.3, rr);
      let col = (W.speed * env * prof) / (1 + (cs / (1.5 * R)) ** 2);
      if (s > W.len) col = 0;
      if (W.hit) col *= 1 - 0.7 * sstep(W.len - 0.6 * R, W.len, s);
      ax += W.direction[0] * col;
      ay += W.direction[1] * col;
      az += W.direction[2] * col;
      if (!W.hit) continue;
      const hx = x - W.hit[0],
        hz = z - W.hit[2],
        h = y - W.hit[1],
        r = Math.sqrt(hx * hx + hz * hz) + 1e-4,
        aj = a - W.delay;
      const front = W.hitSpeed * 0.9 * Math.max(0, aj + 0.3) + 0.5 * R;
      const thick = 0.12 * R + 0.1 * r;
      const vert = h < -6 ? 0 : Math.exp(-Math.max(0, h) / (thick * 2.2)) * sstep(-6, -1, h);
      const rad =
        (r < R ? r / R : Math.pow(R / r, 1.1)) *
        (1 - sstep(front * 0.7, front * 1.15, r)) *
        (1 - sstep(3.2 * R, 5 * R, r));
      const ar = aj - Math.max(0, r - R) / Math.max(4, W.hitSpeed * 0.8);
      const e2 =
        (W.delay > 0 ? sstep(0, 0.15, a) : 1) * sstep(-0.5 * D, 0.1, ar) * Math.exp(-Math.max(0, ar) / (1.1 * D));
      const bias = 1 + (0.5 * (hx * W.direction[0] + hz * W.direction[2])) / r;
      const u = W.hitSpeed * 1.05 * rad * e2 * bias;
      ax += (hx / r) * u * vert;
      az += (hz / r) * u * vert;
      ay += 0.25 * u * vert * sstep(front * 0.5, front, r);
      const scv = (u + 0.3 * col) * sstep(thick * 4, 0, h);
      sc += scv / 16;
    }
    o[0] = ax;
    o[1] = ay;
    o[2] = az;
    o[3] = clamp(sc);
    return o;
  }
  function jetSum(x, y, z, t, o) {
    for (const J of jets) {
      if (t < J.t0 || t > J.t1) continue;
      let rx = x - J.c[0],
        ry = y - J.c[1],
        rz = z - J.c[2];
      if (J.uniform) {
        const f = 1 - sstep(0.7 * J.R, J.R, Math.sqrt(rx * rx + ry * ry + rz * rz));
        o[0] += J.d[0] * f;
        o[1] += J.d[1] * f;
        o[2] += J.d[2] * f;
        continue;
      }
      const s = rx * J.d[0] + ry * J.d[1] + rz * J.d[2];
      if (s < 0 || s > J.L) continue;
      rx -= J.d[0] * s;
      ry -= J.d[1] * s;
      rz -= J.d[2] * s;
      const R = J.R + 0.12 * s;
      const f =
        J.speed *
        (1 - sstep(0.3, 1.2, Math.sqrt(rx * rx + ry * ry + rz * rz) / R)) *
        (1 - sstep(0.5 * J.L, J.L, s)) *
        (1 - (0.5 * s) / J.L);
      o[0] += J.d[0] * f;
      o[1] += J.d[1] * f;
      o[2] += J.d[2] * f;
    }
    return o;
  }
  const tmp = [0, 0, 0, 0];
  const api = {
    dir,
    speed,
    washes,
    jets,
    extra,
    limit() {
      if (washes.length > MAXW) {
        const keep = new Set(
          [...washes].sort((a, b) => b.hitSpeed + b.speed * 0.2 - a.hitSpeed - a.speed * 0.2).slice(0, MAXW),
        );
        for (let i = washes.length - 1; i >= 0; i--) if (!keep.has(washes[i])) washes.splice(i, 1);
      }
    },
    ambient,
    wash,
    addWash,
    addJet,
    addSource(s) {
      if (s.gpu)
        addJet({
          ...s.gpu,
          center:
            s.gpu.center ||
            s.gpu.position ||
            s.bounds?.center ||
            (s.bounds?.min && s.bounds.min.map((v, i) => (v + s.bounds.max[i]) / 2)),
          radius: s.gpu.radius || s.bounds?.radius || (s.bounds?.min && len(sub(s.bounds.max, s.bounds.min)) / 2) || 50,
          start: s.start,
          end: s.end,
        });
      if (typeof s.velocity === 'function') extra.push(s);
      else if (!s.gpu && Array.isArray(s.velocity))
        api.addSource({ ...s, velocity: null, gpu: { kind: 'uniform', velocity: s.velocity } });
    },
    total(x, y, z, t, o, skipExtra = false) {
      ambient(x, y, z, t, o);
      if (washes.length) {
        wash(x, y, z, t, tmp);
        o[0] += tmp[0];
        o[1] += tmp[1];
        o[2] += tmp[2];
      }
      jetSum(x, y, z, t, o);
      if (!skipExtra)
        for (const s of extra) {
          if ((s.start !== undefined && t < s.start) || (s.end !== undefined && t > s.end)) continue;
          const B = s.bounds;
          if (B?.center && Math.hypot(x - B.center[0], y - B.center[1], z - B.center[2]) > B.radius) continue;
          if (B?.min && (x < B.min[0] || y < B.min[1] || z < B.min[2] || x > B.max[0] || y > B.max[1] || z > B.max[2]))
            continue;
          const v = s.velocity([x, y, z], t);
          if (v) {
            o[0] += v[0] || 0;
            o[1] += v[1] || 0;
            o[2] += v[2] || 0;
          }
        }
      return o;
    },
    free(x, y, z, t, o) {
      ambient(x, y, z, t, o);
      return jetSum(x, y, z, t, o);
    },
    drift(p, t0, t1, steps = 8) {
      const q = [...p],
        v = [0, 0, 0],
        n = clamp(steps | 0, 1, 64),
        h = (t1 - t0) / n;
      for (let i = 0; i < n; i++) {
        api.total(q[0], q[1], q[2], t0 + (i + 0.5) * h, v);
        q[0] += v[0] * h;
        q[1] += v[1] * h;
        q[2] += v[2] * h;
      }
      return q;
    },
    pack(u = new Float32Array(4 * (MAXW * 4 + MAXJ * 3))) {
      api.limit();
      const keep = washes;
      for (let i = 0; i < MAXW; i++) {
        const W = keep[i],
          o = i * 16;
        if (!W) {
          u.fill(0, o, o + 16);
          u[o] = 1e5;
          u[o + 1] = 1;
          u[o + 7] = 1;
          u[o + 11] = 1;
          continue;
        }
        u.set(
          [
            W.t,
            W.duration,
            W.speed,
            W.delay,
            ...W.position,
            W.radius,
            ...W.direction,
            W.len,
            ...(W.hit || W.position),
            W.hit ? Math.max(W.hitSpeed, 0.01) : 0,
          ],
          o,
        );
      }
      for (let i = 0; i < MAXJ; i++) {
        const J = jets[i],
          o = MAXW * 16 + i * 12;
        if (!J) {
          u.fill(0, o, o + 12);
          u[o + 8] = 1e5;
          u[o + 9] = -1e5;
          u[o + 3] = 1;
          continue;
        }
        u.set([...J.c, J.R, ...J.d, J.speed, J.t0, J.t1, J.L, J.uniform ? 1 : 0], o);
      }
      return u;
    },
  };
  return api;
}
