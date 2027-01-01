import { clamp, mix, ss, noise } from './util.js';

const INF = 1e9;
const segT = (px, pz, ax, az, bx, bz) => {
  const ex = bx - ax,
    ez = bz - az,
    l = ex * ex + ez * ez;
  return l < 1e-12 ? 0 : clamp(((px - ax) * ex + (pz - az) * ez) / l);
};

export function region(R) {
  if (R && R.__region) return R;
  if (R == null || R === 'all' || R.all) return wrap(() => -INF, [-6, -INF, -29, 6, INF, 10], true, 400);
  if (typeof R === 'function') return wrap((x, y, z) => (R(x, y, z) ? -1 : 1), [-6, -INF, -29, 6, INF, 10], false);
  if (Array.isArray(R))
    R =
      R.length && Array.isArray(R[0])
        ? typeof R[0][0] === 'number'
          ? { poly: R }
          : { union: R }
        : R.length === 3
          ? { circle: R }
          : { box: R };
  let d,
    b,
    flat = true,
    area = null,
    c = null;
  if (R.box) {
    let [x0, y0, z0, x1, y1, z1] = R.box.length === 4 ? [R.box[0], -INF, R.box[1], R.box[2], INF, R.box[3]] : R.box;
    [x0, x1] = [Math.min(x0, x1), Math.max(x0, x1)];
    [y0, y1] = [Math.min(y0, y1), Math.max(y0, y1)];
    [z0, z1] = [Math.min(z0, z1), Math.max(z0, z1)];
    flat = R.box.length === 4;
    b = [x0, y0, z0, x1, y1, z1];
    d = (x, y, z) => {
      const a = Math.max(x0 - x, x - x1),
        e = Math.max(z0 - z, z - z1),
        f = flat ? -INF : Math.max(y0 - y, y - y1);
      const o = Math.hypot(Math.max(a, 0), Math.max(e, 0), Math.max(f, 0));
      return o > 0 ? o : Math.max(a, e, f);
    };
  } else if (R.circle || R.disc) {
    const [cx, cz, r] = R.circle || R.disc;
    b = [cx - r, -INF, cz - r, cx + r, INF, cz + r];
    area = Math.PI * r * r;
    d = (x, y, z) => Math.hypot(x - cx, z - cz) - r;
  } else if (R.ellipse) {
    const [cx, cz, rx, rz, yaw = 0] = R.ellipse,
      co = Math.cos(yaw),
      si = Math.sin(yaw),
      m = Math.max(rx, rz);
    b = [cx - m, -INF, cz - m, cx + m, INF, cz + m];
    area = Math.PI * rx * rz;
    d = (x, y, z) => {
      const u = (x - cx) * co - (z - cz) * si,
        v = (x - cx) * si + (z - cz) * co;
      return (Math.hypot(u / rx, v / rz) - 1) * Math.min(rx, rz);
    };
  } else if (R.sphere) {
    const [cx, cy, cz, r] = R.sphere;
    flat = false;
    b = [cx - r, cy - r, cz - r, cx + r, cy + r, cz + r];
    area = Math.PI * r * r;
    d = (x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - r;
  } else if (R.capsule) {
    const C = R.capsule;
    if (C.length === 5) {
      const [ax, az, bx, bz, r] = C;
      b = [Math.min(ax, bx) - r, -INF, Math.min(az, bz) - r, Math.max(ax, bx) + r, INF, Math.max(az, bz) + r];
      area = 2 * r * Math.hypot(bx - ax, bz - az) + Math.PI * r * r;
      d = (x, y, z) => {
        const t = segT(x, z, ax, az, bx, bz);
        return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t) - r;
      };
    } else {
      const [ax, ay, az, bx, by, bz, r0, r1 = r0] = C,
        ex = bx - ax,
        ey = by - ay,
        ez = bz - az,
        l = ex * ex + ey * ey + ez * ez || 1e-9,
        r = Math.max(r0, r1);
      flat = false;
      b = [
        Math.min(ax, bx) - r,
        Math.min(ay, by) - r,
        Math.min(az, bz) - r,
        Math.max(ax, bx) + r,
        Math.max(ay, by) + r,
        Math.max(az, bz) + r,
      ];
      d = (x, y, z) => {
        const t = clamp(((x - ax) * ex + (y - ay) * ey + (z - az) * ez) / l);
        return Math.hypot(x - ax - ex * t, y - ay - ey * t, z - az - ez * t) - (r0 + (r1 - r0) * t);
      };
    }
  } else if (R.poly || R.polygon) {
    const P = (R.poly || R.polygon).map((p) => (p.length === 3 ? [p[0], p[2]] : p)),
      n = P.length;
    b = [
      Math.min(...P.map((p) => p[0])),
      -INF,
      Math.min(...P.map((p) => p[1])),
      Math.max(...P.map((p) => p[0])),
      INF,
      Math.max(...P.map((p) => p[1])),
    ];
    area = 0;
    for (let i = 0; i < n; i++) {
      const p = P[i],
        q = P[(i + 1) % n];
      area += p[0] * q[1] - q[0] * p[1];
    }
    area = Math.abs(area) / 2;
    d = (x, y, z) => {
      let m = INF,
        ins = false;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const [ax, az] = P[j],
          [bx, bz] = P[i];
        if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) ins = !ins;
        const t = segT(x, z, ax, az, bx, bz),
          e = Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t);
        if (e < m) m = e;
      }
      return ins ? -m : m;
    };
  } else if (R.path) {
    const P = R.path.map((p) => (p.length === 3 ? [p[0], p[2]] : p)),
      r = R.r ?? 0.5;
    let L = 0;
    for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    b = [
      Math.min(...P.map((p) => p[0])) - r,
      -INF,
      Math.min(...P.map((p) => p[1])) - r,
      Math.max(...P.map((p) => p[0])) + r,
      INF,
      Math.max(...P.map((p) => p[1])) + r,
    ];
    area = 2 * r * L + Math.PI * r * r;
    d = (x, y, z) => {
      let m = INF;
      for (let i = 1; i < P.length; i++) {
        const [ax, az] = P[i - 1],
          [bx, bz] = P[i],
          t = segT(x, z, ax, az, bx, bz);
        m = Math.min(m, Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t));
      }
      return m - r;
    };
  } else if (R.union || R.and || R.minus || R.not) {
    const L = (R.union || R.and || R.minus || [R.not]).map(region);
    flat = L.every((q) => q.flat);
    if (R.union) {
      d = (x, y, z) => {
        let m = INF;
        for (const q of L) m = Math.min(m, q.d(x, y, z));
        return m;
      };
      b = [0, 1, 2]
        .map((k) => Math.min(...L.map((q) => q.box[k])))
        .concat([3, 4, 5].map((k) => Math.max(...L.map((q) => q.box[k]))));
      area = L.reduce((s, q) => s + q.area, 0);
    } else if (R.and) {
      d = (x, y, z) => {
        let m = -INF;
        for (const q of L) m = Math.max(m, q.d(x, y, z));
        return m;
      };
      b = [0, 1, 2]
        .map((k) => Math.max(...L.map((q) => q.box[k])))
        .concat([3, 4, 5].map((k) => Math.min(...L.map((q) => q.box[k]))));
    } else if (R.minus) {
      d = (x, y, z) => {
        let m = L[0].d(x, y, z);
        for (let i = 1; i < L.length; i++) m = Math.max(m, -L[i].d(x, y, z));
        return m;
      };
      b = L[0].box.slice();
      c = L[0].c;
    } else {
      d = (x, y, z) => -L[0].d(x, y, z);
      b = [-6, -INF, -29, 6, INF, 10];
    }
  } else throw new Error('plant: unknown region ' + JSON.stringify(R));
  if (R.pad) {
    const f = d,
      p = R.pad;
    d = (x, y, z) => f(x, y, z) - p;
    b = b.map((v, i) => v + (i < 3 ? -p : p));
    area = null;
  }
  if (R.y) {
    const f = d,
      [y0, y1] = R.y;
    d = (x, y, z) => Math.max(f(x, y, z), y0 - y, y - y1);
    b = b.slice();
    b[1] = Math.max(b[1], y0);
    b[4] = Math.min(b[4], y1);
    flat = false;
  }
  return wrap(d, b, flat, area, c);
}
function wrap(d, box, flat, area, c) {
  const r = {
    __region: true,
    d,
    box,
    flat,
    c: c || [(box[0] + box[3]) / 2, (box[2] + box[5]) / 2],
    has: (x, y, z) => d(x, y, z) <= 0,
  };
  if (area == null) {
    const w = box[3] - box[0],
      h = box[5] - box[2],
      y = flat ? 0 : (box[1] + box[4]) / 2;
    let k = 0;
    const N = 24;
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) if (d(box[0] + ((i + 0.5) / N) * w, y, box[2] + ((j + 0.5) / N) * h) <= 0) k++;
    area = (w * h * k) / (N * N);
  }
  r.area = area;
  return r;
}

export function heightFn(G) {
  if (G == null) return null;
  if (typeof G === 'number') return () => G;
  if (typeof G === 'function') return G;
  if (G.ramp) {
    const [ax, az, a, bx, bz, b] = G.ramp;
    return (x, z) => mix(a, b, G.smooth ? ss(0, 1, segT(x, z, ax, az, bx, bz)) : segT(x, z, ax, az, bx, bz));
  }
  if (G.mound) {
    const [cx, cz, r, h, base = 0] = G.mound;
    return (x, z) => base + h * ss(r, r * (G.flat ?? 0.2), Math.hypot(x - cx, z - cz));
  }
  if (G.bank) {
    const R = region(G.bank),
      h = G.h ?? 1,
      e = G.edge ?? 0.8,
      base = G.base ?? 0;
    return (x, z) => base + h * ss(0, -e, R.d(x, 0, z));
  }
  if (G.steps) {
    const { from, to, n = 3, rise = 0.3, base = 0 } = G.steps;
    return (x, z) =>
      base +
      rise *
        Math.min(n, Math.floor(segT(x, z, from[0], from[1], to[0], to[1]) * n + 1e-6) + (G.first === false ? 0 : 1));
  }
  if (G.grid) {
    const { x0, z0, cell, nx, nz, h } = G.grid;
    return (x, z) => {
      const u = clamp((x - x0) / cell, 0, nx - 1.001),
        v = clamp((z - z0) / cell, 0, nz - 1.001),
        i = u | 0,
        j = v | 0,
        a = u - i,
        b = v - j,
        k = j * nx + i;
      return mix(mix(h[k], h[k + 1], a), mix(h[k + nx], h[k + nx + 1], a), b);
    };
  }
  if (G.sum) {
    const L = G.sum.map(heightFn);
    return (x, z) => L.reduce((s, f) => s + f(x, z), 0);
  }
  if (G.max) {
    const L = G.max.map(heightFn);
    return (x, z) => Math.max(...L.map((f) => f(x, z)));
  }
  if (G.noise) {
    const [amp, sc = 2, seed = 1] = G.noise;
    return (x, z) => (noise(x / sc, z / sc, seed) - 0.5) * 2 * amp;
  }
  throw new Error('plant: unknown ground ' + JSON.stringify(G));
}
