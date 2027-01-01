const RUN = 48;
export const TWIGS = { list: [], ok: true };

const NEED = {
  woodFib: [
    'let wd = max(wpx, U.b.z);',
    'let op = 1.0 - pow(1.0 - min(wpx / wd, 0.999), gain / wk);',
    'if (cov(i.rib, 1.5) < 0.4) { discard; }',
    'let wk = mix(min(gain, 2.0), 1.0, smoothstep(0.8, 3.0, wid));',
    'let P = P0 + sway(P0, w, frame.camPos.w, I.c.x);',
    'let core = wid * gain * 1.3; let hw = max(core * 3.0, 4.0);',
  ],
  wood: [
    'let wp = w0 + sway(w0, v.n.w, frame.camPos.w, I.c.x);',
    'return vec3f(q.x + I.b.z * h, q.y, q.z + I.b.w * h) + I.a.xyz;',
  ],
};
export function twigHook(code, label) {
  const n = NEED[label];
  if (n && !n.every((s) => code.includes(s))) {
    TWIGS.ok = false;
    for (const t of TWIGS.list) t.dead = true;
  }
  return code;
}

export function createTwigCull(r, B, FW = 12, VW = 8) {
  const F = B.Fb.f,
    U = B.Fb.u,
    runs = new Map();
  for (const A of B.arch)
    for (const L of A.lods) {
      if (!L.nf || runs.has(L.f0)) continue;
      const list = [];
      const add = (s, e) => {
        let x0 = 1e9,
          y0 = 1e9,
          z0 = 1e9,
          x1 = -1e9,
          y1 = -1e9,
          z1 = -1e9,
          wmax = 0,
          haze = 0,
          rmax = 0;
        for (let i = s; i < e; i++) {
          const o = i * FW;
          for (let k = 0; k < 8; k += 4) {
            const x = F[o + k],
              y = F[o + k + 1],
              z = F[o + k + 2];
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
            if (z < z0) z0 = z;
            if (z > z1) z1 = z;
          }
          const c = U[o + 9],
            gain = 1 + ((c >>> 24) / 255) * 15,
            rad = Math.max(F[o + 3], F[o + 7]);
          if ((c & 255) / 255 > 0.56) haze = 1;
          rmax = Math.max(rmax, rad * (haze ? gain * 1.3 : Math.min(gain, 2)));
          wmax = Math.max(wmax, rad * gain);
        }
        list.push({
          f0: s,
          n: e - s,
          x: (x0 + x1) / 2,
          y: (y0 + y1) / 2,
          z: (z0 + z1) / 2,
          r: Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2,
          w: wmax,
          rm: rmax,
          haze,
        });
      };
      for (let s = L.f0; s < L.f0 + L.nf0; s += RUN) add(s, Math.min(L.f0 + L.nf0, s + RUN));
      const n0 = list.length;
      for (let s = L.f0 + L.nf0; s < L.f0 + L.nf; s += RUN) add(s, Math.min(L.f0 + L.nf, s + RUN));
      runs.set(L.f0, { list, n0, nf0: L.nf0 });
    }
  const sol = new Map(),
    V = B.M.v.f,
    IX = B.M.i,
    TR = 3 * 256;
  for (const A of B.arch)
    for (const L of A.lods) {
      if (!L.ni || sol.has(L.i0)) continue;
      const list = [];
      const add = (s, e) => {
        let x0 = 1e9,
          y0 = 1e9,
          z0 = 1e9,
          x1 = -1e9,
          y1 = -1e9,
          z1 = -1e9;
        for (let i = s; i < e; i++) {
          const o = IX[i] * VW,
            x = V[o],
            y = V[o + 1],
            z = V[o + 2];
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
          if (z < z0) z0 = z;
          if (z > z1) z1 = z;
        }
        list.push({
          f0: s,
          n: e - s,
          x: (x0 + x1) / 2,
          y: (y0 + y1) / 2,
          z: (z0 + z1) / 2,
          r: Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2,
        });
      };
      for (let s = L.i0; s < L.i0 + L.ni0; s += TR) add(s, Math.min(L.i0 + L.ni0, s + TR));
      const n0 = list.length;
      for (let s = L.i0 + L.ni0; s < L.i0 + L.ni; s += TR) add(s, Math.min(L.i0 + L.ni, s + TR));
      sol.set(L.i0, { list, n0, ni0: L.ni0 });
    }
  let col = [],
    dep = [],
    tri = [],
    nc = 0,
    nd = 0,
    nt = 0;
  const push = (A, n, f0, k, inst) => {
    const o = (n - 1) * 3;
    if (n && A[o + 2] === inst && A[o] + A[o + 1] === f0) {
      A[o + 1] += k;
      return n;
    }
    A[n * 3] = f0;
    A[n * 3 + 1] = k;
    A[n * 3 + 2] = inst;
    return n + 1;
  };
  const api = {
    on: true,
    dead: !TWIGS.ok,
    get live() {
      return this.on && !this.dead;
    },
    stats: { drawn: 0, depth: 0, all: 0 },
    build(f, fd, data, pls, pa, P) {
      nc = nd = 0;
      let all = 0,
        drawn = 0,
        depth = 0;
      const cam = f.cam.position,
        fw = f.fwd,
        wind = Math.abs(P.wind * (r.settings.wind?.[2] ?? 1)) * 0.2 + 0.05;
      for (const d of fd) {
        const R = runs.get(d.f0);
        const cnt = d.nf === R.nf0 ? R.n0 : R.list.length;
        for (let q = 0; q < d.n; q++) {
          const inst = d.s0 + q,
            o = inst * 16,
            s = data[o + 3],
            c = data[o + 4],
            sn = data[o + 5],
            tx = data[o + 6],
            tz = data[o + 7],
            g = data[o + 12],
            log = data[o + 15] > 0.5;
          for (let i = 0; i < cnt; i++) {
            const u = R.list[i];
            all += u.n;
            const lx = u.x * g,
              lz = u.z * g;
            let x = (c * lx + sn * lz) * s,
              y = u.y * s,
              z = (-sn * lx + c * lz) * s;
            let rad = u.r * s * Math.max(1, g) + u.rm * s * 2 + wind;
            if (log) {
              y += u.x * s * tx;
              rad += Math.abs(u.r * s * tx);
            } else {
              const h = Math.max(y, 0);
              x += tx * h;
              z += tz * h;
              rad += Math.hypot(tx, tz) * u.r * s;
            }
            x += data[o];
            y += data[o + 1];
            z += data[o + 2];
            const vz = (x - cam[0]) * fw[0] + (y - cam[1]) * fw[1] + (z - cam[2]) * fw[2],
              pxW = Math.max(vz, 0.1) * pa;
            rad += pxW * (u.haze ? 8 : 6);
            let vis = true;
            for (let k = 0; k < 4; k++) {
              const p = pls[k];
              if (p[0] * x + p[1] * y + p[2] * z + p[3] < -rad) {
                vis = false;
                break;
              }
            }
            if (!vis) continue;
            nc = push(col, nc, u.f0, u.n, inst);
            drawn += u.n;
            if (d.lod < 2) {
              const near = Math.max(vz - rad, 0.1) * pa;
              if (u.haze || ((2 * u.w * s) / near) * 1.05 >= 0.6 || P.fmin <= 0) {
                nd = push(dep, nd, u.f0, u.n, inst);
                depth += u.n;
              }
            }
          }
        }
      }
      api.stats.all = all;
      api.stats.drawn = drawn;
      api.stats.depth = depth;
    },
    buildSolid(draws, data, pls, P) {
      nt = 0;
      const wind = Math.abs(P.wind * (r.settings.wind?.[2] ?? 1)) * 0.2 + 0.1;
      for (const d of draws) {
        if (!d.ni) continue;
        const R = sol.get(d.i0),
          cnt = d.ni === R.ni0 ? R.n0 : R.list.length;
        for (let q = 0; q < d.n; q++) {
          const inst = d.s0 + q,
            o = inst * 16,
            s = data[o + 3],
            c = data[o + 4],
            sn = data[o + 5],
            tx = data[o + 6],
            tz = data[o + 7],
            g = data[o + 12],
            log = data[o + 15] > 0.5;
          for (let i = 0; i < cnt; i++) {
            const u = R.list[i],
              lx = u.x * g,
              lz = u.z * g;
            let x = (c * lx + sn * lz) * s,
              y = u.y * s,
              z = (-sn * lx + c * lz) * s,
              rad = u.r * s * Math.max(1, g) + wind;
            if (log) {
              y += u.x * s * tx;
              rad += Math.abs(u.r * s * tx);
            } else {
              const h = Math.max(y, 0);
              x += tx * h;
              z += tz * h;
              rad += Math.hypot(tx, tz) * u.r * s;
            }
            x += data[o];
            y += data[o + 1];
            z += data[o + 2];
            let vis = true;
            for (let k = 0; k < 4; k++) {
              const p = pls[k];
              if (p[0] * x + p[1] * y + p[2] * z + p[3] < -rad) {
                vis = false;
                break;
              }
            }
            if (vis) nt = push(tri, nt, u.f0, u.n, inst);
          }
        }
      }
    },
    solid(p) {
      for (let i = 0; i < nt * 3; i += 3) p.drawIndexed(tri[i + 1], 1, tri[i], 0, tri[i + 2]);
    },
    color(p) {
      for (let i = 0; i < nc * 3; i += 3) p.drawIndexed(col[i + 1] * 6, 1, col[i] * 6, 0, col[i + 2]);
    },
    depth(p) {
      for (let i = 0; i < nd * 3; i += 3) p.drawIndexed(dep[i + 1] * 6, 1, dep[i] * 6, 0, dep[i + 2]);
    },
  };
  TWIGS.list.push(api);
  return api;
}
