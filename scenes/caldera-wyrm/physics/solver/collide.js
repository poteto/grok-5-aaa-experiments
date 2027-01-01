import { clamp, norm, len, sub, qrot, add, cross, dot } from './common.js';

export function heightfield({ center, size, n, height }) {
  const x0 = center[0] - size / 2,
    z0 = center[1] - size / 2,
    c = size / n;
  const at = (x, z) => {
    let a = (x - x0) / c - 0.5,
      b = (z - z0) / c - 0.5;
    a = a < 0 ? 0 : a > n - 1.001 ? n - 1.001 : a;
    b = b < 0 ? 0 : b > n - 1.001 ? n - 1.001 : b;
    const i = a | 0,
      j = b | 0,
      u = a - i,
      v = b - j,
      k = j * n + i;
    return (height[k] * (1 - u) + height[k + 1] * u) * (1 - v) + (height[k + n] * (1 - u) + height[k + n + 1] * u) * v;
  };
  const inside = (x, z) => x > x0 && z > z0 && x < x0 + size && z < z0 + size;
  return { center, size, n, cell: c, height, at, inside };
}

export function cachedGround(fn, cell = 0.5, tile = 32) {
  const tiles = new Map();
  let lk = NaN,
    lt = null;
  return (x, z) => {
    const a = x / cell,
      b = z / cell,
      i = Math.floor(a),
      j = Math.floor(b);
    const ti = Math.floor(i / tile),
      tj = Math.floor(j / tile),
      key = (ti + 32768) * 65536 + tj + 32768;
    if (key !== lk) {
      let T = tiles.get(key);
      if (!T) {
        T = new Float32Array((tile + 1) * (tile + 1));
        for (let v = 0; v <= tile; v++)
          for (let u = 0; u <= tile; u++) T[v * (tile + 1) + u] = fn((ti * tile + u) * cell, (tj * tile + v) * cell);
        tiles.set(key, T);
      }
      lk = key;
      lt = T;
    }
    const u = a - i,
      v = b - j,
      k = (j - tj * tile) * (tile + 1) + i - ti * tile,
      m = tile + 1;
    return (lt[k] * (1 - u) + lt[k + 1] * u) * (1 - v) + (lt[k + m] * (1 - u) + lt[k + m + 1] * u) * v;
  };
}

function closestTri(px, py, pz, T, o, out) {
  const ax = T[o],
    ay = T[o + 1],
    az = T[o + 2],
    abx = T[o + 3] - ax,
    aby = T[o + 4] - ay,
    abz = T[o + 5] - az,
    acx = T[o + 6] - ax,
    acy = T[o + 7] - ay,
    acz = T[o + 8] - az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az,
    d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  let v = 0,
    w = 0;
  if (d1 > 0 || d2 > 0) {
    const bpx = apx - abx,
      bpy = apy - aby,
      bpz = apz - abz,
      d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz,
      vc = d1 * d4 - d3 * d2;
    if (d3 >= 0 && d4 <= d3) v = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
    else {
      const cpx = apx - acx,
        cpy = apy - acy,
        cpz = apz - acz,
        d5 = abx * cpx + aby * cpy + abz * cpz,
        d6 = acx * cpx + acy * cpy + acz * cpz,
        vb = d5 * d2 - d1 * d6,
        va = d3 * d6 - d5 * d4;
      if (d6 >= 0 && d5 <= d6) w = 1;
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
      else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
        w = (d4 - d3) / (d4 - d3 + d5 - d6);
        v = 1 - w;
      } else {
        const den = 1 / (va + vb + vc);
        v = vb * den;
        w = vc * den;
      }
    }
  }
  out[0] = ax + abx * v + acx * w;
  out[1] = ay + aby * v + acy * w;
  out[2] = az + abz * v + acz * w;
}

export function collide({ ground = () => 0, normal } = {}) {
  const gnorm =
    normal || ((x, z) => norm([ground(x - 0.4, z) - ground(x + 0.4, z), 0.8, ground(x, z - 0.4) - ground(x, z + 0.4)]));
  const shapes = [],
    fields = [],
    tmp = [0, 0, 0];
  const mat = (d) => ({
    name: d.name || '',
    surface: d.surface || d.cls || 'rock',
    friction: d.friction,
    restitution: d.restitution,
  });
  function addMesh(d) {
    const P = d.positions,
      I = d.indices,
      M = d.transform,
      nt = I ? I.length / 3 : P.length / 9,
      T = new Float32Array(nt * 9);
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < nt * 3; i++) {
      const q = (I ? I[i] : i) * 3;
      let x = P[q],
        y = P[q + 1],
        z = P[q + 2];
      if (M)
        [x, y, z] = [
          M[0] * x + M[4] * y + M[8] * z + M[12],
          M[1] * x + M[5] * y + M[9] * z + M[13],
          M[2] * x + M[6] * y + M[10] * z + M[14],
        ];
      T[i * 3] = x;
      T[i * 3 + 1] = y;
      T[i * 3 + 2] = z;
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], T[i * 3 + k]);
        hi[k] = Math.max(hi[k], T[i * 3 + k]);
      }
    }
    if (!nt) return;
    const ext = Math.max(hi[0] - lo[0], hi[2] - lo[2], 0.01),
      g = clamp(Math.ceil(Math.sqrt(nt / 4)), 1, 64),
      cs = ext / g + 1e-4;
    const cells = Array.from({ length: g * g }, () => []);
    const ci = (v, k) => clamp(Math.floor((v - lo[k]) / cs), 0, g - 1);
    for (let i = 0; i < nt; i++) {
      const o = i * 9;
      const a = ci(Math.min(T[o], T[o + 3], T[o + 6]), 0),
        b = ci(Math.max(T[o], T[o + 3], T[o + 6]), 0),
        c = ci(Math.min(T[o + 2], T[o + 5], T[o + 8]), 2),
        e = ci(Math.max(T[o + 2], T[o + 5], T[o + 8]), 2);
      for (let v = c; v <= e; v++) for (let u = a; u <= b; u++) cells[v * g + u].push(o);
    }
    const c = lo.map((l, k) => (l + hi[k]) / 2);
    shapes.push({ ...mat(d), type: 2, c, R: len(sub(hi, lo)) / 2, T, lo, hi, g, cs, cells, ci });
  }
  function addCap(a, b, ra, rb, m) {
    shapes.push({
      ...m,
      type: 0,
      a,
      b: sub(b, a),
      ra,
      rb: rb ?? ra,
      l2: dot(sub(b, a), sub(b, a)),
      c: add(
        a,
        sub(b, a).map((v) => v / 2),
      ),
      R: len(sub(b, a)) / 2 + Math.max(ra, rb ?? ra),
    });
  }
  const api = {
    shapes,
    fields,
    ground,
    groundNormal: gnorm,
    add(d) {
      if (!d) return;
      const m = mat(d);
      if (d.kind === 'heightfield') {
        if (d.height && d.n > 1) fields.push({ ...m, ...heightfield(d) });
      } else if (d.kind === 'mesh' || d.positions || d.mesh?.positions) addMesh(d.mesh ? { ...d, ...d.mesh } : d);
      else if (d.capsules)
        for (const c of d.capsules) addCap([...c.a], [...(c.b || c.a)], c.ra ?? c.r ?? c.radius, c.rb, m);
      else if (d.center) {
        let s = d.scale?.length === 3 ? [...d.scale].map(Math.abs) : null;
        if (s && Math.min(...s) <= 0) s = null;
        if (s && d.radius > 0 && (Math.max(...s) > d.radius * 2.5 || Math.max(...s) < d.radius * 0.3)) {
          const k = d.radius / Math.max(...s);
          s = s.map((v) => v * k);
        }
        if (s && Math.max(...s) > 1.1 * Math.min(...s)) {
          const q = d.quat?.length === 4 ? [...d.quat] : [0, 0, 0, 1];
          shapes.push({
            ...m,
            type: 1,
            c: [...d.center],
            s,
            ax: [qrot(q, [1, 0, 0]), qrot(q, [0, 1, 0]), qrot(q, [0, 0, 1])],
            R: Math.max(...s),
          });
        } else {
          const r = d.radius || (s ? s[0] : 0);
          if (r > 0) addCap([...d.center], [...d.center], r, r, m);
        }
      }
    },
    base(x, z) {
      let h = ground(x, z);
      for (let i = 0; i < fields.length; i++) {
        const f = fields[i];
        if (f.inside(x, z)) {
          const v = f.at(x, z);
          if (v > h) h = v;
        }
      }
      return h;
    },
    near(x, y, z, r, list = []) {
      list.length = 0;
      for (let i = 0; i < shapes.length; i++) {
        const s = shapes[i],
          dx = x - s.c[0],
          dy = y - s.c[1],
          dz = z - s.c[2],
          R = r + s.R;
        if (dx * dx + dy * dy + dz * dz < R * R) list.push(i);
      }
      return list;
    },
    sphere(x, y, z, r, out, list) {
      let best = 0;
      const cnt = list ? list.length : shapes.length;
      for (let k = 0; k < cnt; k++) {
        const i = list ? list[k] : k,
          s = shapes[i];
        if (!list) {
          const dx = x - s.c[0],
            dy = y - s.c[1],
            dz = z - s.c[2],
            R = r + s.R;
          if (dx * dx + dy * dy + dz * dz >= R * R) continue;
        }
        let nx, ny, nz, depth;
        if (s.type === 0) {
          let dx = x - s.a[0],
            dy = y - s.a[1],
            dz = z - s.a[2],
            u = s.l2 > 0 ? clamp((dx * s.b[0] + dy * s.b[1] + dz * s.b[2]) / s.l2) : 0;
          dx -= s.b[0] * u;
          dy -= s.b[1] * u;
          dz -= s.b[2] * u;
          const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
          depth = r + s.ra + (s.rb - s.ra) * u - l;
          nx = dx / l;
          ny = dy / l;
          nz = dz / l;
          if (l <= 1e-6) {
            nx = 0;
            ny = 1;
            nz = 0;
          }
        } else if (s.type === 1) {
          const dx = x - s.c[0],
            dy = y - s.c[1],
            dz = z - s.c[2],
            A = s.ax,
            S = s.s;
          const lx = (dx * A[0][0] + dy * A[0][1] + dz * A[0][2]) / S[0],
            ly = (dx * A[1][0] + dy * A[1][1] + dz * A[1][2]) / S[1],
            lz = (dx * A[2][0] + dy * A[2][1] + dz * A[2][2]) / S[2];
          const k0 = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1e-6,
            gx = lx / S[0],
            gy = ly / S[1],
            gz = lz / S[2],
            k1 = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1e-6;
          depth = r - (k0 * (k0 - 1)) / k1;
          if (depth <= best) continue;
          nx = (A[0][0] * gx + A[1][0] * gy + A[2][0] * gz) / k1;
          ny = (A[0][1] * gx + A[1][1] * gy + A[2][1] * gz) / k1;
          nz = (A[0][2] * gx + A[1][2] * gy + A[2][2] * gz) / k1;
        } else {
          if (
            y - r > s.hi[1] ||
            y + r < s.lo[1] ||
            x + r < s.lo[0] ||
            x - r > s.hi[0] ||
            z + r < s.lo[2] ||
            z - r > s.hi[2]
          )
            continue;
          let bd = r * r,
            hit = -1,
            cx = 0,
            cy = 0,
            cz = 0;
          for (let v = s.ci(z - r, 2); v <= s.ci(z + r, 2); v++)
            for (let u = s.ci(x - r, 0); u <= s.ci(x + r, 0); u++)
              for (const o of s.cells[v * s.g + u]) {
                closestTri(x, y, z, s.T, o, tmp);
                const d2 = (x - tmp[0]) ** 2 + (y - tmp[1]) ** 2 + (z - tmp[2]) ** 2;
                if (d2 < bd) {
                  bd = d2;
                  hit = o;
                  cx = x - tmp[0];
                  cy = y - tmp[1];
                  cz = z - tmp[2];
                }
              }
          if (hit < 0) continue;
          const l = Math.sqrt(bd) || 1e-6;
          depth = r - l;
          nx = cx / l;
          ny = cy / l;
          nz = cz / l;
          if (l <= 1e-6) {
            const T = s.T,
              p = (e) => [T[hit + e], T[hit + e + 1], T[hit + e + 2]];
            [nx, ny, nz] = norm(cross(sub(p(3), p(0)), sub(p(6), p(0))));
          }
        }
        if (depth > best) {
          best = depth;
          out[0] = nx;
          out[1] = ny;
          out[2] = nz;
          out[3] = depth;
          out[4] = i;
        }
      }
      return best > 0;
    },
    raycast(o, dir, max = 1000) {
      const d = norm(dir, [0, -1, 0]),
        c = [0, 0, 0, 0, -1],
        list = [];
      let t = 0,
        prev = 0;
      const dist = (t) => {
        const x = o[0] + d[0] * t,
          y = o[1] + d[1] * t,
          z = o[2] + d[2] * t;
        return y - api.base(x, z);
      };
      const probe = 2;
      for (let i = 0; i < 2048 && t <= max; i++) {
        const x = o[0] + d[0] * t,
          y = o[1] + d[1] * t,
          z = o[2] + d[2] * t,
          h = y - api.base(x, z);
        if (h <= 0) {
          for (let k = 0; k < 16; k++) {
            const m = (prev + t) / 2;
            if (dist(m) > 0) prev = m;
            else t = m;
          }
          const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
          p[1] = api.base(p[0], p[2]);
          return {
            t,
            position: p,
            normal:
              fields.length && p[1] > ground(p[0], p[2]) + 1e-3
                ? norm([
                    api.base(p[0] - 0.4, p[2]) - api.base(p[0] + 0.4, p[2]),
                    0.8,
                    api.base(p[0], p[2] - 0.4) - api.base(p[0], p[2] + 0.4),
                  ])
                : gnorm(p[0], p[2]),
            collider: null,
          };
        }
        let st = clamp(h * 0.6, 0.1, 40);
        if (shapes.length) {
          api.near(x, y, z, Math.min(st, 40), list);
          if (list.length) {
            if (api.sphere(x, y, z, probe, c, list)) {
              const gap = probe - c[3];
              if (gap <= 0.01) return { t, position: [x, y, z], normal: [c[0], c[1], c[2]], collider: shapes[c[4]] };
              st = Math.min(st, Math.max(gap, 0.05));
            } else st = Math.min(st, probe * 0.9);
          }
        }
        prev = t;
        if (t >= max) break;
        t = Math.min(max, t + st);
      }
      return null;
    },
    top(x, z) {
      const h = api.base(x, z);
      if (!shapes.length) return h;
      const r = api.raycast([x, h + 200, z], [0, -1, 0], 201);
      return r ? r.position[1] : h;
    },
  };
  return api;
}
