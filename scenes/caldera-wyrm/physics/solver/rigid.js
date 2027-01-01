import { G, RHO_AIR, clamp, rng, hash2 } from './common.js';
import { collide } from './collide.js';

function defaultHull(seed) {
  const R = rng(seed),
    h = new Float32Array(36),
    n = 12;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n,
      r = Math.sqrt(1 - y * y),
      a = i * 2.4 + R(),
      k = 0.8 + 0.25 * R();
    h.set([Math.cos(a) * r * k, y * k * 0.7, Math.sin(a) * r * k * 0.85], i * 3);
  }
  return h;
}
const HULLS = Array.from({ length: 8 }, (_, i) => defaultHull(i + 3));

export function rigidWorld(o = {}) {
  const W = o.world || collide({ ground: o.ground || (() => 0) });
  const g = W.fields.length ? (x, z) => W.base(x, z) : W.ground;
  const surf = o.surface || (() => ({ friction: 0.7, restitution: 0.3, rolling: 0.15 }));
  const grav = o.gravity ?? G,
    rho = o.airDensity ?? RHO_AIR,
    DT = o.dt || 1 / 90,
    rough = o.rough ?? 0.25;
  const src = o.wind,
    wind = !src
      ? null
      : typeof src.total === 'function'
        ? src.total
        : src.length >= 4
          ? src
          : (x, y, z, t, out) => {
              const v = src([x, y, z], t);
              out[0] = v[0];
              out[1] = v[1];
              out[2] = v[2];
              return out;
            };
  const bodies = [],
    kin = [];
  const air = [0, 0, 0],
    hitc = [0, 0, 0, 0, 0],
    nearL = [];
  const MAXC = 24,
    C = new Float64Array(MAXC * 16);
  let time = o.start ?? 0,
    steps = 0;
  function addBody(d) {
    const shape = d.shape || 'rock',
      id = bodies.length;
    let sc = d.scale ? [...d.scale] : d.half ? [...d.half] : [d.radius ?? 0.25, d.radius ?? 0.25, d.radius ?? 0.25];
    const radius = d.radius ?? Math.max(...sc);
    let hull = null;
    if (shape === 'box' || (shape === 'rock' && !d.simple)) {
      const src =
        shape === 'box'
          ? [-1, -1, -1, 1, -1, -1, -1, 1, -1, 1, 1, -1, -1, -1, 1, 1, -1, 1, -1, 1, 1, 1, 1, 1, 0, -1, 0, 0, 1, 0]
          : d.hull || HULLS[id % 8];
      hull = new Float64Array(src.length);
      for (let i = 0; i < src.length; i++) hull[i] = src[i] * sc[i % 3];
    }
    let bound = radius;
    if (hull) {
      bound = 0;
      for (let i = 0; i < hull.length; i += 3) bound = Math.max(bound, Math.hypot(hull[i], hull[i + 1], hull[i + 2]));
    }
    const ext = hull
      ? [0, 1, 2].map((k) => {
          let m = 0;
          for (let i = k; i < hull.length; i += 3) m = Math.max(m, Math.abs(hull[i]));
          return m;
        })
      : sc;
    const eq = Math.cbrt(ext[0] * ext[1] * ext[2]) * (hull ? 0.85 : 1);
    const mass = d.mass || (d.density || 2200) * 4.18879 * eq ** 3;
    const b = {
      id,
      user: d.user,
      p: Float64Array.from(d.position),
      v: Float64Array.from(d.velocity || [0, 0, 0]),
      q: Float64Array.from(d.quat || [0, 0, 0, 1]),
      w: Float64Array.from(d.spin || [0, 0, 0]),
      radius,
      eq,
      bound,
      hull,
      mass,
      im: 1 / mass,
      ii: 1 / (0.45 * mass * eq * eq),
      drag: (0.5 * rho * (d.drag ?? 1.0) * Math.PI * eq * eq) / mass,
      mu: d.friction ?? 0.7,
      e: d.restitution ?? 0.35,
      t0: d.t0 ?? -1e9,
      t1: d.t1 ?? 1e9,
      awake: !d.asleep,
      alive: (d.t0 ?? -1e9) <= time,
      still: 0,
      liquid: d.liquid || 0,
      touching: false,
      landed: null,
      surf: null,
      sx: 1e9,
      sz: 1e9,
      absorb: d.absorbable !== false,
      lastHit: -1e9,
      dead: false,
      group: d.group ?? 0,
      noPair: !!d.simple,
      angular: !!d.simple && shape === 'rock',
      noKin: !!d.noKin,
      moved: false,
      mute: false,
      frozen: false,
      embed: d.embed ?? 0.15,
    };
    if (!b.awake) {
      b.v.fill(0);
      b.w.fill(0);
    }
    bodies.push(b);
    return b;
  }
  function surfaceAt(b) {
    const dx = b.p[0] - b.sx,
      dz = b.p[2] - b.sz;
    if (dx * dx + dz * dz > 1.5) {
      b.sx = b.p[0];
      b.sz = b.p[2];
      b.surf = surf(b.sx, b.sz);
    }
    return b.surf;
  }
  function imp(b, rx, ry, rz, jx, jy, jz) {
    const v = b.v,
      w = b.w,
      im = b.im,
      ii = b.ii;
    v[0] += jx * im;
    v[1] += jy * im;
    v[2] += jz * im;
    w[0] += (ry * jz - rz * jy) * ii;
    w[1] += (rz * jx - rx * jz) * ii;
    w[2] += (rx * jy - ry * jx) * ii;
  }
  let nc = 0;
  function addC(b, rx, ry, rz, nx, ny, nz, depth, mu, e) {
    if (nc >= MAXC) return;
    const v = b.v,
      w = b.w,
      vx = v[0] + w[1] * rz - w[2] * ry,
      vy = v[1] + w[2] * rx - w[0] * rz,
      vz = v[2] + w[0] * ry - w[1] * rx;
    const vn = vx * nx + vy * ny + vz * nz,
      o_ = nc++ * 16;
    const cx = ry * nz - rz * ny,
      cy = rz * nx - rx * nz,
      cz = rx * ny - ry * nx;
    C[o_] = rx;
    C[o_ + 1] = ry;
    C[o_ + 2] = rz;
    C[o_ + 3] = nx;
    C[o_ + 4] = ny;
    C[o_ + 5] = nz;
    C[o_ + 6] = depth;
    C[o_ + 7] = 1 / (b.im + b.ii * (cx * cx + cy * cy + cz * cz));
    C[o_ + 8] = vn < -0.8 ? -e * vn : 0;
    C[o_ + 9] = mu;
    C[o_ + 10] = 0;
    C[o_ + 11] = 0;
    C[o_ + 12] = 0;
    C[o_ + 13] = 0;
    C[o_ + 14] = vn;
  }
  function solve(b, iters, e) {
    const v = b.v,
      w = b.w;
    for (let it = 0; it < iters; it++)
      for (let c = 0; c < nc; c++) {
        const k = c * 16,
          rx = C[k],
          ry = C[k + 1],
          rz = C[k + 2],
          nx = C[k + 3],
          ny = C[k + 4],
          nz = C[k + 5];
        let vx = v[0] + w[1] * rz - w[2] * ry,
          vy = v[1] + w[2] * rx - w[0] * rz,
          vz = v[2] + w[0] * ry - w[1] * rx,
          vn = vx * nx + vy * ny + vz * nz;
        const old = C[k + 10],
          nw = Math.max(0, old + (C[k + 8] - vn) * C[k + 7]),
          dj = nw - old;
        C[k + 10] = nw;
        if (dj !== 0) {
          imp(b, rx, ry, rz, nx * dj, ny * dj, nz * dj);
          vx = v[0] + w[1] * rz - w[2] * ry;
          vy = v[1] + w[2] * rx - w[0] * rz;
          vz = v[2] + w[0] * ry - w[1] * rx;
          vn = vx * nx + vy * ny + vz * nz;
        }
        const tx = vx - nx * vn,
          ty = vy - ny * vn,
          tz = vz - nz * vn,
          tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
        if (tl > 1e-6 && nw > 0) {
          const ux = tx / tl,
            uy = ty / tl,
            uz = tz / tl,
            cx = ry * uz - rz * uy,
            cy = rz * ux - rx * uz,
            cz = rx * uy - ry * ux;
          const j = tl / (b.im + b.ii * (cx * cx + cy * cy + cz * cz));
          let ax = C[k + 11] - ux * j,
            ay = C[k + 12] - uy * j,
            az = C[k + 13] - uz * j;
          const al = Math.sqrt(ax * ax + ay * ay + az * az),
            lim = C[k + 9] * nw;
          if (al > lim) {
            const s = lim / al;
            ax *= s;
            ay *= s;
            az *= s;
          }
          imp(b, rx, ry, rz, ax - C[k + 11], ay - C[k + 12], az - C[k + 13]);
          C[k + 11] = ax;
          C[k + 12] = ay;
          C[k + 13] = az;
        }
      }
    let J = 0;
    for (let c = 0; c < nc; c++) J += C[c * 16 + 10];
    return J;
  }
  function stepBody(b, dt) {
    const p = b.p,
      v = b.v,
      w = b.w,
      q = b.q;
    v[1] -= grav * dt;
    if (b.drag > 0) {
      if (wind) wind(p[0], p[1], p[2], time, air);
      else {
        air[0] = air[1] = air[2] = 0;
      }
      const rx = air[0] - v[0],
        ry = air[1] - v[1],
        rz = air[2] - v[2],
        s = Math.sqrt(rx * rx + ry * ry + rz * rz);
      let k = b.drag * s * dt;
      k /= 1 + k;
      v[0] += rx * k;
      v[1] += ry * k;
      v[2] += rz * k;
    }
    const damp = b.touching ? 0 : 0.05 * dt;
    w[0] -= w[0] * damp;
    w[1] -= w[1] * damp;
    w[2] -= w[2] * damp;
    const sp = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    p[0] += v[0] * dt;
    p[1] += v[1] * dt;
    p[2] += v[2] * dt;
    {
      const hx = w[0] * dt * 0.5,
        hy = w[1] * dt * 0.5,
        hz = w[2] * dt * 0.5,
        x = q[0],
        y = q[1],
        z = q[2],
        ww = q[3];
      q[0] += hx * ww + hy * z - hz * y;
      q[1] += hy * ww + hz * x - hx * z;
      q[2] += hz * ww + hx * y - hy * x;
      q[3] -= hx * x + hy * y + hz * z;
      const l = 1 / Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
      q[0] *= l;
      q[1] *= l;
      q[2] *= l;
      q[3] *= l;
    }
    nc = 0;
    let any = false;
    const h0 = g(p[0], p[2]),
      E = Math.max(0.25, b.eq * 1.2);
    let S = null,
      rt = 0;
    if (p[1] - h0 < b.bound * 2.5 + 0.05) {
      const gx = (g(p[0] + E, p[2]) - g(p[0] - E, p[2])) / (2 * E),
        gz = (g(p[0], p[2] + E) - g(p[0], p[2] - E)) / (2 * E),
        il = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
      let nx = -gx * il,
        ny = il,
        nz = -gz * il;
      if ((p[1] - h0) * ny < b.bound + 0.02) {
        S = surfaceAt(b);
        if (S.absorb && b.absorb) {
          if (o.onImpact) report(b, nx, ny, nz, -Math.min(0, v[0] * nx + v[1] * ny + v[2] * nz), S, sp * b.mass);
          b.dead = true;
          b.awake = false;
          b.landed = time;
          return;
        }
        let mu = Math.sqrt(b.mu * (S.friction ?? 0.7)) * 1.15,
          e = (S.restitution ?? 0.3) * (b.e / 0.35);
        if (S.obstacle !== undefined && sp > 2) {
          const vn0 = -(v[0] * nx + v[1] * ny + v[2] * nz);
          if (vn0 > 1) {
            const sa = clamp(vn0 / sp, 0.25, 1),
              h = hash2(Math.floor(p[0] * 7) + b.id, Math.floor(p[2] * 7) + steps);
            rt = clamp(
              ((0.7 + 0.45 * sa) * (0.9 + 0.2 * h)) / (1 + clamp(S.obstacle / (b.eq * 1.2), 0.1, 0.8)),
              0.3,
              0.95,
            );
            e = Math.min(0.9, e * clamp(Math.pow(0.75 / sa, 0.8), 0.8, 1.8));
            mu = clamp(((1 - rt) * Math.sqrt(1 / (sa * sa) - 1)) / (1 + e), 0.05, 1.5);
            const ux = v[0] + nx * vn0,
              uz = v[2] + nz * vn0,
              k = (0.07 * hash2(steps, b.id)) / (Math.sqrt(ux * ux + uz * uz) || 1);
            nx -= ux * k;
            nz -= uz * k;
            const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
            nx *= l;
            ny *= l;
            nz *= l;
          }
        }
        if (b.liquid > 0) {
          e *= 1 - b.liquid;
          mu += 2 * b.liquid;
        }
        if (rough > 0 && sp > 1.5) {
          const cell = Math.max(0.3, b.eq * 2),
            ci = Math.floor(p[0] / cell),
            cj = Math.floor(p[2] / cell),
            a = (S.rough ?? rough) * Math.min(1, sp / 6);
          nx += (hash2(ci, cj) - 0.5) * a;
          nz += (hash2(cj + 71, ci - 13) - 0.5) * a;
          const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
          nx *= l;
          ny *= l;
          nz *= l;
        }
        if (b.hull) {
          const H = b.hull,
            x = q[0],
            y = q[1],
            z = q[2],
            ww = q[3];
          const m0 = 1 - 2 * (y * y + z * z),
            m1 = 2 * (x * y - z * ww),
            m2 = 2 * (x * z + y * ww),
            m3 = 2 * (x * y + z * ww),
            m4 = 1 - 2 * (x * x + z * z),
            m5 = 2 * (y * z - x * ww),
            m6 = 2 * (x * z - y * ww),
            m7 = 2 * (y * z + x * ww),
            m8 = 1 - 2 * (x * x + y * y);
          const embed = S.loose > 0 ? Math.min(S.loose * 0.5, b.eq * b.embed) : 0;
          for (let i = 0; i < H.length; i += 3) {
            const ry = m3 * H[i] + m4 * H[i + 1] + m5 * H[i + 2];
            if (ry > b.bound * 0.2 && ny > 0.8) continue;
            const rx = m0 * H[i] + m1 * H[i + 1] + m2 * H[i + 2],
              rz = m6 * H[i] + m7 * H[i + 1] + m8 * H[i + 2];
            const d = (h0 - embed + gx * rx + gz * rz - (p[1] + ry)) * il;
            if (d > 0) addC(b, rx, ry, rz, nx, ny, nz, d, mu, e);
          }
        } else {
          const d = b.eq - (p[1] - h0) * il - (b.angular && S.loose > 0 ? Math.min(S.loose * 0.5, b.eq * 0.35) : 0);
          if (d > 0) addC(b, gx * il * b.eq, -il * b.eq, gz * il * b.eq, nx, ny, nz, d, mu, e);
        }
      }
    }
    if (
      W.shapes.length &&
      W.near(p[0], p[1], p[2], b.bound, nearL).length &&
      W.sphere(p[0], p[1], p[2], b.eq, hitc, nearL)
    ) {
      const sh = W.shapes[hitc[4]];
      addC(
        b,
        -hitc[0] * b.eq,
        -hitc[1] * b.eq,
        -hitc[2] * b.eq,
        hitc[0],
        hitc[1],
        hitc[2],
        hitc[3],
        sh.friction ?? 0.6,
        (sh.restitution ?? 0.35) * (1 - b.liquid),
      );
    }
    if (!b.noKin) for (let k = 0; k < kin.length; k++) kinHit(b, kin[k]);
    if (nc) {
      any = true;
      let dmax = 0,
        px = 0,
        py = 0,
        pz = 0,
        vmin = 0,
        kc = 0;
      for (let c = 0; c < nc; c++) {
        if (C[c * 16 + 6] > dmax) {
          dmax = C[c * 16 + 6];
          px = C[c * 16 + 3];
          py = C[c * 16 + 4];
          pz = C[c * 16 + 5];
        }
        if (C[c * 16 + 14] < vmin) {
          vmin = C[c * 16 + 14];
          kc = c;
        }
      }
      const v0x = v[0],
        v0y = v[1],
        v0z = v[2];
      const J = solve(b, b.hull ? 6 : 2);
      if (rt > 0) {
        const a = v0x * px + v0y * py + v0z * pz,
          c = v[0] * px + v[1] * py + v[2] * pz;
        const tx = v0x - a * px,
          ty = v0y - a * py,
          tz = v0z - a * pz,
          ox = v[0] - c * px,
          oy = v[1] - c * py,
          oz = v[2] - c * pz;
        const t2 = tx * tx + ty * ty + tz * tz,
          o2 = ox * ox + oy * oy + oz * oz;
        if (t2 > 1e-4 && o2 > 1e-4) {
          const k = clamp(
            Math.sqrt(Math.min(t2 * rt * rt, Math.max(o2, 0.8 * (t2 + a * a) - c * c)) / o2) - 1,
            -0.6,
            1.5,
          );
          v[0] += ox * k;
          v[1] += oy * k;
          v[2] += oz * k;
        }
      }
      const corr = Math.max(0, dmax - 0.002) * (b.hull ? 0.6 : 0.9);
      p[0] += px * corr;
      p[1] += py * corr;
      p[2] += pz * corr;
      if (b.landed === null) b.landed = time;
      if (-vmin > 0.8) {
        const loss = Math.max(0.5, 1 - (S?.cushion ?? 0.08) * Math.min(2, -vmin / 3));
        v[0] *= loss;
        v[1] *= loss;
        v[2] *= loss;
      }
      if (-vmin > 1.0 && time - b.lastHit > 0.15) {
        b.lastHit = time;
        if (o.onImpact) report(b, C[kc * 16 + 3], C[kc * 16 + 4], C[kc * 16 + 5], -vmin, S || { kind: 'rock' }, J);
      }
      const rr = (S ? (S.rolling ?? 0.15) : 0.1) + b.liquid * 3 + (b.user?.settle ? 0.5 : 0),
        wl = Math.sqrt(w[0] ** 2 + w[1] ** 2 + w[2] ** 2);
      const dw = ((rr * grav) / b.eq) * dt * (b.hull ? 1.3 : b.angular ? 2.4 : 1.2),
        f = wl > dw ? 1 - dw / wl : 0;
      w[0] *= f;
      w[1] *= f;
      w[2] *= f;
      if (b.angular && !b.hull) {
        const vl = Math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2),
          dv = rr * 1.6 * grav * dt,
          k = vl > dv ? 1 - dv / vl : 0;
        v[0] *= k;
        v[1] *= k;
        v[2] *= k;
      }
      if (b.liquid > 0) {
        const s = Math.max(0, 1 - 12 * b.liquid * dt);
        v[0] *= s;
        v[1] *= s;
        v[2] *= s;
      } else if (!b.hull && S && S.loose > 0.02) {
        const s = Math.max(0, 1 - 1.5 * dt);
        v[0] *= s;
        v[2] *= s;
      }
      if (b.user?.settle && time - b.t0 > 0.15) {
        const s = Math.max(0, 1 - 5 * dt);
        v[0] *= s;
        v[2] *= s;
        if (v[1] > 0) v[1] *= s;
      }
    }
    b.touching = any;
    const s2 = v[0] ** 2 + v[1] ** 2 + v[2] ** 2,
      w2 = (w[0] ** 2 + w[1] ** 2 + w[2] ** 2) * b.eq * b.eq;
    const thr = api.settling ? 0.8 : b.user?.settle ? 0.8 : 0.25 + 0.3 * Math.min(1, b.eq);
    if (any && s2 + w2 < thr * thr) {
      b.still += dt;
      const s = 1 - Math.min(1, (api.settling ? 8 : 3) * dt);
      for (let c = 0; c < 3; c++) {
        v[c] *= s;
        w[c] *= s;
      }
      if (b.still > (api.settling ? 0.2 : 0.4)) sleep(b);
    } else b.still = Math.max(0, b.still - dt * 0.5);
    if (!Number.isFinite(p[1]) || p[1] < -5000) {
      b.dead = true;
      b.awake = false;
    }
  }
  function report(b, nx, ny, nz, vn, S, J) {
    if (b.mute) return;
    o.onImpact({
      body: b,
      t: time,
      position: [b.p[0] - nx * b.eq, b.p[1] - ny * b.eq, b.p[2] - nz * b.eq],
      normal: [nx, ny, nz],
      speed: vn,
      energy: 0.5 * b.mass * vn * vn * (1 - (S.restitution ?? 0.3) ** 2),
      impulse: J,
      surface: S.kind || 'rock',
    });
  }
  function sleep(b) {
    b.awake = false;
    b.still = 0;
    b.v.fill(0);
    b.w.fill(0);
  }
  function wake(b, ix = 0, iy = 0, iz = 0, wx = 0, wy = 0, wz = 0) {
    if (b.dead || b.frozen || !b.alive) return;
    b.awake = true;
    b.still = 0;
    b.v[0] += ix;
    b.v[1] += iy;
    b.v[2] += iz;
    b.w[0] += wx;
    b.w[1] += wy;
    b.w[2] += wz;
  }
  function kinHit(b, K) {
    if (!K.caps) return;
    const p = b.p;
    if ((p[0] - K.c[0]) ** 2 + (p[2] - K.c[2]) ** 2 > K.R * K.R) return;
    for (let i = 0; i < K.caps.length; i++) {
      const c = K.caps[i],
        ex = c.b[0] - c.a[0],
        ey = c.b[1] - c.a[1],
        ez = c.b[2] - c.a[2],
        l2 = ex * ex + ey * ey + ez * ez || 1e-9;
      let dx = p[0] - c.a[0],
        dy = p[1] - c.a[1],
        dz = p[2] - c.a[2];
      const u = clamp((dx * ex + dy * ey + dz * ez) / l2);
      dx -= ex * u;
      dy -= ey * u;
      dz -= ez * u;
      const r = c.ra + ((c.rb ?? c.ra) - c.ra) * u + b.eq,
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r * r) continue;
      dy = Math.max(dy, 0.05 * r);
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1,
        nx = dx / l,
        ny = dy / l,
        nz = dz / l;
      const pc = K.prev && K.prev[i] ? K.prev[i] : c;
      let kx = (c.a[0] - pc.a[0]) / K.dt,
        ky = (c.a[1] - pc.a[1]) / K.dt,
        kz = (c.a[2] - pc.a[2]) / K.dt;
      const ks = Math.hypot(kx, ky, kz);
      if (ks > 8) {
        kx *= 8 / ks;
        ky *= 8 / ks;
        kz *= 8 / ks;
      }
      if (!b.awake) {
        if (ks < 0.1 && r * r - d2 < 0.3 * r * r) continue;
        b.awake = true;
      }
      const push = Math.min(r - Math.sqrt(d2), 0.05 + 3 * (1 / 90));
      p[0] += nx * push;
      p[1] += ny * push * 0.5;
      p[2] += nz * push;
      const rel = (b.v[0] - kx) * nx + (b.v[1] - ky) * ny + (b.v[2] - kz) * nz;
      if (rel < 0) {
        b.v[0] -= rel * nx;
        b.v[1] -= rel * ny;
        b.v[2] -= rel * nz;
        b.w[0] += ((-rel * nz) / b.eq) * 0.5;
        b.w[2] -= ((-rel * nx) / b.eq) * 0.5;
      }
      b.still = 0;
    }
  }
  const grid = new Map();
  function pairs() {
    grid.clear();
    const cs = 2;
    for (const b of bodies) {
      if (!b.alive || b.dead || b.noPair) continue;
      const k = (Math.floor(b.p[0] / cs) + 32768) * 65536 + Math.floor(b.p[2] / cs) + 32768;
      const a = grid.get(k);
      if (a) a.push(b);
      else grid.set(k, [b]);
    }
    for (const a of bodies) {
      if (!a.awake || !a.alive || a.dead || a.noPair) continue;
      const ci = Math.floor(a.p[0] / cs) + 32768,
        cj = Math.floor(a.p[2] / cs) + 32768;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const L = grid.get((ci + i) * 65536 + cj + j);
          if (!L) continue;
          for (const b of L) {
            if (b === a || (b.awake && b.id < a.id)) continue;
            const dx = b.p[0] - a.p[0],
              dy = b.p[1] - a.p[1],
              dz = b.p[2] - a.p[2],
              r = a.eq + b.eq,
              d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= r * r || d2 < 1e-10) continue;
            const d = Math.sqrt(d2),
              nx = dx / d,
              ny = dy / d,
              nz = dz / d,
              pen = (r - d) * 0.8;
            const vn = (b.v[0] - a.v[0]) * nx + (b.v[1] - a.v[1]) * ny + (b.v[2] - a.v[2]) * nz;
            if (!b.awake && !b.frozen && (-vn * 2 * a.mass) / (a.mass + b.mass) > 0.6) wake(b);
            const ia = a.im,
              ib = b.awake ? b.im : 0,
              s = ia + ib;
            a.p[0] -= (nx * pen * ia) / s;
            a.p[1] -= (ny * pen * ia) / s;
            a.p[2] -= (nz * pen * ia) / s;
            if (ib) {
              b.p[0] += (nx * pen * ib) / s;
              b.p[1] += (ny * pen * ib) / s;
              b.p[2] += (nz * pen * ib) / s;
            }
            if (vn < 0) {
              const J = (-(1 + (vn < -1 ? 0.3 : 0)) * vn) / s;
              a.v[0] -= nx * J * ia;
              a.v[1] -= ny * J * ia;
              a.v[2] -= nz * J * ia;
              b.v[0] += nx * J * ib;
              b.v[1] += ny * J * ib;
              b.v[2] += nz * J * ib;
              let tx = a.v[0] - b.v[0],
                ty = a.v[1] - b.v[1],
                tz = a.v[2] - b.v[2];
              const tn = tx * nx + ty * ny + tz * nz;
              tx -= nx * tn;
              ty -= ny * tn;
              tz -= nz * tn;
              const tl = Math.hypot(tx, ty, tz);
              if (tl > 1e-5) {
                const f = Math.min(tl / (s * 3), 0.5 * J) / tl;
                imp(a, nx * a.eq, ny * a.eq, nz * a.eq, -tx * f, -ty * f, -tz * f);
                if (ib) imp(b, -nx * b.eq, -ny * b.eq, -nz * b.eq, tx * f, ty * f, tz * f);
              }
            }
          }
        }
    }
  }
  function sub1(dt) {
    for (const K of kin) {
      if (time >= K.next && time >= K.start && time <= K.end) {
        const caps = K.sample(time);
        K.prev = K.caps;
        K.caps = caps;
        K.dt = K.period;
        K.next = time + K.period - 1e-6;
        if (caps && caps.length) {
          let x = 0,
            z = 0;
          for (const c of caps) {
            x += c.a[0];
            z += c.a[2];
          }
          K.c = [x / caps.length, 0, z / caps.length];
          let R = 0;
          for (const c of caps)
            R = Math.max(
              R,
              Math.hypot(c.b[0] - K.c[0], c.b[2] - K.c[2]) + c.ra + 2,
              Math.hypot(c.a[0] - K.c[0], c.a[2] - K.c[2]) + 3,
            );
          K.R = R;
          K.fresh = true;
        }
      } else if (time > K.end) K.caps = null;
      else K.fresh = false;
    }
    if (api.onStep) api.onStep(time, dt, api);
    let awake = 0;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.dead) continue;
      if (!b.alive) {
        if (time + dt < b.t0) continue;
        b.alive = true;
      }
      if (time > b.t1) {
        b.dead = true;
        continue;
      }
      if (!b.awake) {
        if (b.frozen) continue;
        if (!b.noKin) for (const K of kin) if (K.fresh) kinHit(b, K);
        if (!b.awake) continue;
      }
      awake++;
      const sp = Math.abs(b.v[0]) + Math.abs(b.v[1]) + Math.abs(b.v[2]),
        n = Math.min(4, Math.max(1, Math.ceil((sp * dt) / Math.max(0.5, b.eq * 2.5))));
      const close = n > 1 && b.p[1] - g(b.p[0], b.p[2]) < sp * dt * 2 + b.bound * 2;
      if (close) for (let k = 0; k < n && b.awake; k++) stepBody(b, dt / n);
      else stepBody(b, dt);
    }
    if (awake && o.interactions !== false && (steps & 1) === 0) pairs();
    time += dt;
    steps++;
  }
  const api = {
    bodies,
    world: W,
    onStep: o.onStep,
    settling: false,
    addBody,
    wake,
    sleep,
    get time() {
      return time;
    },
    addStatic(d) {
      W.add(d);
      return api;
    },
    addKinematic(sample, { start = -1e9, end = 1e9, hz = 30 } = {}) {
      if (sample.sample) sample = sample.sample;
      kin.push({ sample, start, end, period: 1 / hz, next: -1e9, caps: null, prev: null, c: [0, 0, 0], R: 0, dt: 1 });
      return api;
    },
    step(dt = DT) {
      const n = Math.max(1, Math.round(dt / DT));
      for (let i = 0; i < n; i++) sub1(dt / n);
    },
    settle(maxSeconds = 4) {
      const keep = time;
      api.settling = true;
      const sv = bodies.map((b) => [b.mute, b.alive]);
      for (const b of bodies) {
        b.mute = true;
        if (b.alive && !b.frozen) b.awake = true;
      }
      for (let t = 0; t < maxSeconds; t += DT) {
        sub1(DT);
        if (!bodies.some((b) => b.awake && b.alive)) break;
      }
      bodies.forEach((b, i) => {
        sleep(b);
        b.mute = sv[i][0];
        b.landed = null;
        b.lastHit = -1e9;
      });
      api.settling = false;
      time = keep;
      return bodies.map((b) => ({ position: [...b.p], quat: [...b.q] }));
    },
    bake({ start = time, end = 30, hz = 30 } = {}) {
      time = start;
      const rec = bodies.map(() => ({
        start: null,
        spans: [],
        cur: null,
        gone: Infinity,
        prev: new Float64Array(7),
        hasPrev: false,
      }));
      for (const b of bodies) b.alive = b.t0 <= start;
      const nsub = Math.max(1, Math.round(1 / hz / DT)),
        nf = Math.ceil((end - start) * hz - 1e-6);
      const snap = (b, arr) => arr.push(b.p[0], b.p[1], b.p[2], b.q[0], b.q[1], b.q[2], b.q[3]);
      for (let f = 0; f <= nf; f++) {
        for (let i = 0; i < bodies.length; i++) {
          const b = bodies[i],
            r = rec[i];
          if (!r.start) {
            r.start = [b.p[0], b.p[1], b.p[2], b.q[0], b.q[1], b.q[2], b.q[3]];
          }
          if (b.dead && r.gone === Infinity) r.gone = start + f / hz;
          if (!b.alive) continue;
          if (b.awake || (b.moved && !r.cur)) {
            if (!r.cur) {
              if (f > 0 && r.hasPrev) {
                const pv = r.prev;
                r.cur = { f0: f - 1, d: [pv[0], pv[1], pv[2], pv[3], pv[4], pv[5], pv[6]] };
              } else r.cur = { f0: f, d: [] };
              r.spans.push(r.cur);
            }
            snap(b, r.cur.d);
            b.moved = false;
          } else if (r.cur) {
            snap(b, r.cur.d);
            r.cur = null;
          }
          if (!r.cur) {
            const pv = r.prev;
            pv[0] = b.p[0];
            pv[1] = b.p[1];
            pv[2] = b.p[2];
            pv[3] = b.q[0];
            pv[4] = b.q[1];
            pv[5] = b.q[2];
            pv[6] = b.q[3];
            r.hasPrev = true;
          } else r.hasPrev = false;
        }
        if (f < nf) {
          for (let s = 0; s < nsub; s++) {
            sub1(1 / hz / nsub);
            if (s < nsub - 1) for (const b of bodies) if (b.awake) b.moved = true;
          }
          for (const b of bodies) if (b.awake) b.moved = false;
        }
      }
      return track(
        start,
        hz,
        bodies.map((b, i) => ({
          t0: b.t0,
          gone: rec[i].gone,
          landed: b.landed,
          rest: Float32Array.from(rec[i].start),
          spans: rec[i].spans.map((s) => ({ t0: start + s.f0 / hz, n: s.d.length / 7, d: Float32Array.from(s.d) })),
        })),
      );
    },
  };
  return api;
}

export function track(start, hz, list) {
  const last = (i) => {
    const s = list[i].spans;
    return s.length ? s[s.length - 1].t0 + (s[s.length - 1].n - 1) / hz : list[i].t0;
  };
  return {
    start,
    hz,
    list,
    count: list.length,
    restTime: last,
    moving: (i) => list[i].spans.length > 0,
    get(i, t, out, o = 0) {
      const B = list[i];
      let d = B.rest,
        a = 0,
        b = 0,
        u = 0;
      for (let k = B.spans.length - 1; k >= 0; k--) {
        const s = B.spans[k];
        if (t < s.t0) continue;
        const x = Math.min((t - s.t0) * hz, s.n - 1),
          j = Math.min(Math.floor(x), s.n - 1);
        d = s.d;
        a = j * 7;
        b = Math.min(j + 1, s.n - 1) * 7;
        u = x - j;
        break;
      }
      for (let c = 0; c < 3; c++) {
        out[o + c] = d[a + c] + (d[b + c] - d[a + c]) * u;
        out[o + 7 + c] = (d[b + c] - d[a + c]) * hz;
      }
      const sg = d[a + 3] * d[b + 3] + d[a + 4] * d[b + 4] + d[a + 5] * d[b + 5] + d[a + 6] * d[b + 6] < 0 ? -1 : 1;
      let l = 0;
      for (let c = 3; c < 7; c++) {
        const v = d[a + c] + (sg * d[b + c] - d[a + c]) * u;
        out[o + c] = v;
        l += v * v;
      }
      l = 1 / Math.sqrt(l);
      for (let c = 3; c < 7; c++) out[o + c] *= l;
      return t >= B.t0 && t < B.gone;
    },
    at(t) {
      return list.map((_, i) => {
        const o = new Float32Array(10);
        const on = this.get(i, t, o);
        return on
          ? { position: [...o.subarray(0, 3)], quat: [...o.subarray(3, 7)], velocity: [...o.subarray(7, 10)] }
          : null;
      });
    },
  };
}
