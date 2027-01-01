import { Pool } from './pool.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function makeView(pos, target, fovY, aspect, height, up) {
  const f = norm(sub(target, pos)),
    r = norm(cross(f, up || [0, 1, 0])),
    u = cross(r, f),
    ty = Math.tan(fovY / 2);
  return { p: [pos[0], pos[1], pos[2]], f, r, u, ty, tx: ty * aspect, pa: (2 * ty) / height };
}

const RAMP = 0.3;
export class Want {
  constructor(pool) {
    this.pool = pool;
    this.m = new Map();
    this.size = 0;
  }
  add(s, part, l, x, y, pr, w = 1) {
    const g = s * 16 + l;
    let G = this.m.get(g);
    if (!G) this.m.set(g, (G = new Map()));
    const k2 = (x + 1e6) * 2e6 + (y + 1e6),
      o = G.get(k2);
    if (o) {
      if (pr < o.pr) o.pr = pr;
      if (w > o.w) o.w = w;
      return;
    }
    G.set(k2, { s, part, l, x, y, pr, w });
    this.size++;
  }
  rect(s, part, lod, u0, v0, u1, v1, pr = 0, slack = 0.15, ramp = RAMP) {
    const P = this.pool,
      m = P.parts[part];
    if (!m) return;
    const top = m.top;
    lod = Math.min(top, Math.max(0, lod + P.L.shift));
    const l0 = Math.floor(Math.max(0, lod - ramp)),
      lc = Math.floor(lod);
    const hi = lod + slack,
      l1 = Math.min(top, Math.floor(hi) + (hi - Math.floor(hi) > 1 - P.L.band ? 1 : 0));
    const lean = ramp < 0.2,
      last = lean ? l1 : l1 + 1;
    for (let k = l0; k <= top; k++) {
      if (k > last && k !== top && ((top - k) % 3 || (lean && k === last + 1))) continue;
      const w = k < lc ? Math.min(1, (k + 1 + ramp - lod) / ramp) : 1;
      if (w <= 0.004) continue;
      const e = m.texel * P.L.page * 2 ** k;
      const x0 = Math.floor(u0 / e),
        x1 = Math.floor(u1 / e),
        y0 = Math.floor(v0 / e),
        y1 = Math.floor(v1 / e);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 900) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.add(s, part, k, x, y, pr, w);
    }
  }
  cover(s, part, u0, v0, u1, v1, pr) {
    const P = this.pool,
      m = P.parts[part];
    if (!m) return;
    const k = m.top,
      e = m.texel * P.L.page * 2 ** k;
    for (let y = Math.floor(v0 / e); y <= Math.floor(v1 / e); y++)
      for (let x = Math.floor(u0 / e); x <= Math.floor(u1 / e); x++) this.add(s, part, k, x, y, pr, 1);
  }
  done(cap = this.pool.cap) {
    const a = [];
    for (const G of this.m.values()) for (const d of G.values()) a.push(d);
    a.sort((p, q) => q.l - p.l || p.pr - q.pr || p.s - q.s || p.x - q.x || p.y - q.y);
    const n = Math.min(a.length, cap);
    this.over = a.length - n;
    return new Map(
      a.slice(0, n).map((d) => {
        d.key = Pool.key(d.s, d.l, d.x, d.y);
        return [d.key, d];
      }),
    );
  }
}

export function fit(...a) {
  const g = fitSteps(...a);
  let r;
  while (!(r = g.next()).done);
  return r.value;
}
export function* fitSteps(pool, gather, bias0 = 0, cap = pool.cap, user = 0, guess = 0) {
  let up = guess,
    W;
  let lo = -1;
  for (let i = 0; i < 10; i++) {
    W = new Want(pool);
    gather(W, bias0, up);
    yield;
    if (W.size <= cap) break;
    lo = up;
    up += i < 6 ? Math.max(0.1, 0.75 * Math.log2(W.size / cap)) : 0.4;
  }
  if (lo >= 0 && W.size <= cap)
    for (let i = 0; i < 2 && up - lo > 0.08 && W.size < cap * 0.95; i++) {
      const mid = (lo + up) / 2,
        T = new Want(pool);
      gather(T, bias0, mid);
      yield;
      if (T.size <= cap) {
        W = T;
        up = mid;
      } else lo = mid;
    }
  if (user) {
    W = new Want(pool);
    gather(W, bias0 + user, up);
  }
  return { want: W.done(cap), bias: bias0 + user + up * 0.5, up };
}
const f32 = (a, off, n) => {
  const b = a.buffer || a,
    o = (a.byteOffset || 0) + off;
  return o % 4 ? new Float32Array(b.slice(o, o + n * 4)) : new Float32Array(b, o, n);
};

const CELL = 0.0625;
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function barkItem(id, meshes) {
  const cells = new Map();
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const M of meshes) {
    if (!M.xb || !M.nv) continue;
    const V = f32(M.vb, M.off * 40, M.nv * 10),
      VB = new Uint8Array(V.buffer, V.byteOffset, M.nv * 40);
    const X = f32(M.xb, M.off * 32, M.nv * 8),
      XB = new Uint8Array(X.buffer, X.byteOffset, M.nv * 32);
    const step = Math.max(1, Math.floor(M.nv / 250000));
    const put = (i, u, v, x, y, z, tsc) => {
      const o = i * 40,
        q = i * 32,
        mat = VB[o + 15];
      if (mat > 1) return;
      if (!Number.isFinite(u) || !Number.isFinite(v)) return;
      const cu = Math.floor(u / CELL),
        cv = Math.floor(v / CELL);
      const key =
        ((cu + 4096) * 8192 + (cv + 4096)) * 32768 +
        ((Math.floor(x / 1.0) & 31) * 32 + (Math.floor(y / 1.0) & 31)) * 32 +
        (Math.floor(z / 1.0) & 31);
      let c = cells.get(key);
      if (!c)
        cells.set(
          key,
          (c = {
            u0: u,
            u1: u,
            v0: v,
            v1: v,
            a: [x, y, z],
            b: [x, y, z],
            n: [0, 0, 0],
            k: 0,
            w: [0, 0, 0, 0],
            cu,
            cv,
            su: 0,
            sw: 0,
          }),
        );
      else {
        if (u < c.u0) c.u0 = u;
        else if (u > c.u1) c.u1 = u;
        if (v < c.v0) c.v0 = v;
        else if (v > c.v1) c.v1 = v;
        if (x < c.a[0]) c.a[0] = x;
        else if (x > c.b[0]) c.b[0] = x;
        if (y < c.a[1]) c.a[1] = y;
        else if (y > c.b[1]) c.b[1] = y;
        if (z < c.a[2]) c.a[2] = z;
        else if (z > c.b[2]) c.b[2] = z;
      }
      if (tsc > 0) {
        c.su += 1;
        c.sw += tsc;
      } else if (!M.idx && i + 1 < M.nv) {
        const du = Math.hypot(X[i * 8 + 14] - u, X[i * 8 + 15] - v);
        if (du > 1e-5 && du < 0.2) {
          c.su += du;
          c.sw += Math.hypot(V[i * 10 + 10] - x, V[i * 10 + 11] - y, V[i * 10 + 12] - z);
        }
      }
      c.n[0] += ((VB[o + 12] << 24) >> 24) / 127;
      c.n[1] += ((VB[o + 13] << 24) >> 24) / 127;
      c.n[2] += ((VB[o + 14] << 24) >> 24) / 127;
      c.k++;
      if (mat === 1) c.w[2] += 1;
      else {
        let cx = VB[o + 28] / 255;
        const lx = VB[o + 29] / 255,
          yg = VB[o + 31] / 255,
          ew = VB[o + 39] / 255,
          ex = VB[o + 36] / 255;
        const marked = u > 400,
          dead = ew > 0.6,
          isLog = ew > 0.9;
        const hag = (XB[q + 17] / 255) * 2,
          girth = XB[q + 20] / 255,
          z1 = XB[q + 21] / 255;
        const pk = 0.8 * (marked ? 1 : 1 - ss(0.5, 0.7, ew)) * (1 - yg);
        const footH = 0.4 * (0.6 + 0.8 * z1) * (0.8 + 0.7 * girth),
          climb = 1 - ss(footH * 0.5, footH * 2.6, hag),
          ft = 1 - ss(footH * 0.4, footH * 1.1, hag);
        let cm = 0;
        if (marked) {
          const lead = Math.min(1, Math.max(0, (Math.abs(((VB[o + 35] << 24) >> 24) / 127) - 0.2) * 2.5));
          cx = Math.min(cx, (0.2 + 0.1 * girth) * climb * (1 - ft) + ft) * (1 - lead);
          if (ex > 0.4) cm = 1;
        } else cx = cx + (Math.min(cx, (0.2 + 0.1 * girth) * climb * (1 - ft) + ft) - cx) * pk;
        if (cx > 0.02) cm = Math.max(cm, Math.min(1, Math.pow(cx, 0.6) * 1.25));
        const le = lx * 1.2 - 0.1 + (!marked && isLog ? 0.22 * ss(0.35, 0.8, z1) : 0);
        const lm = lx <= 0.004 && (marked || !isLog) ? 0 : Math.min(1, Math.max(0, le));
        c.w[dead ? 3 : 0] += (1 - cm * 0.8) * (1 - lm * 0.9) + (lm < 0.98 && cx < 0.995 ? 0.05 : 0);
        c.w[1] += cm * (1 - lm * 0.8);
        c.w[2] += lm > 0.03 ? lm + 0.05 : 0;
        if (dead) {
          c.may ||= [0, 0, 0, 0];
          if (le > 0.02) c.may[2] = 1;
          if (le < 1.0) c.may[3] = 1;
        }
      }
      if (x < lo[0]) lo[0] = x;
      if (y < lo[1]) lo[1] = y;
      if (z < lo[2]) lo[2] = z;
      if (x > hi[0]) hi[0] = x;
      if (y > hi[1]) hi[1] = y;
      if (z > hi[2]) hi[2] = z;
    };
    const I = M.idx;
    if (!I)
      for (let i = 0; i < M.nv; i += step)
        put(i, X[i * 8 + 6], X[i * 8 + 7], V[i * 10], V[i * 10 + 1], V[i * 10 + 2], 0);
    else {
      const seenV = new Uint8Array(M.nv),
        ts = 3 * Math.max(1, Math.floor(I.length / 3 / 400000));
      for (let t = 0; t + 2 < I.length; t += ts) {
        const a = I[t],
          b = I[t + 1],
          c = I[t + 2];
        if (a >= M.nv || b >= M.nv || c >= M.nv || VB[a * 40 + 15] > 1) continue;
        const ua = X[a * 8 + 6],
          va = X[a * 8 + 7],
          ub = X[b * 8 + 6],
          vb = X[b * 8 + 7],
          uc = X[c * 8 + 6],
          vc = X[c * 8 + 7];
        const xa = V[a * 10],
          ya = V[a * 10 + 1],
          za = V[a * 10 + 2],
          xb = V[b * 10],
          yb = V[b * 10 + 1],
          zb = V[b * 10 + 2],
          xc = V[c * 10],
          yc = V[c * 10 + 1],
          zc = V[c * 10 + 2];
        const e1 = Math.hypot(ub - ua, vb - va),
          e2 = Math.hypot(uc - ua, vc - va),
          e3 = Math.hypot(uc - ub, vc - vb),
          em = Math.max(e1, e2, e3);
        let sc = 0;
        if (seenV[a] && seenV[b] && seenV[c] && em <= 0.016) continue;
        if (em > 1e-5 && em < 0.5) {
          const w1 = Math.hypot(xb - xa, yb - ya, zb - za),
            w2 = Math.hypot(xc - xa, yc - ya, zc - za),
            w3 = Math.hypot(xc - xb, yc - yb, zc - zb);
          sc = Math.max(e1 > 1e-5 ? w1 / e1 : 0, e2 > 1e-5 ? w2 / e2 : 0, e3 > 1e-5 ? w3 / e3 : 0);
          sc = Math.min(sc, (1.5 * (w1 + w2 + w3)) / (e1 + e2 + e3));
        }
        if (!seenV[a]) {
          seenV[a] = 1;
          put(a, ua, va, xa, ya, za, sc);
        }
        if (!seenV[b]) {
          seenV[b] = 1;
          put(b, ub, vb, xb, yb, zb, sc);
        }
        if (!seenV[c]) {
          seenV[c] = 1;
          put(c, uc, vc, xc, yc, zc, sc);
        }
        if (em > 0.016 && em < 0.2) {
          const n = Math.min(6, Math.ceil(em / 0.016));
          for (let i = 0; i <= n; i++)
            for (let j = 0; j <= n - i; j++) {
              if ((i === 0 && j === 0) || i === n || j === n) continue;
              const p = i / n,
                r = j / n,
                w = 1 - p - r;
              put(
                w >= p && w >= r ? a : p >= r ? b : c,
                ua * w + ub * p + uc * r,
                va * w + vb * p + vc * r,
                xa * w + xb * p + xc * r,
                ya * w + yb * p + yc * r,
                za * w + zb * p + zc * r,
                sc,
              );
            }
        }
      }
    }
  }
  const pm = new Map();
  const list = [...cells.values()].map((c) => {
    const pk = (c.cu + 8192) * 16384 + c.cv + 8192;
    let acc = pm.get(pk);
    if (!acc) pm.set(pk, (acc = [0, 0, 0, 0]));
    for (let k = 0; k < 4; k++) acc[k] += c.w[k];
    const ctr = [0, 1, 2].map((i) => (c.a[i] + c.b[i]) / 2),
      ext = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]);
    const nl = Math.hypot(...c.n) / c.k,
      pad = 0.004;
    const scale = c.su > 0 && c.sw > 0 ? Math.min(1.6, Math.max(0.4, c.sw / c.su)) : 1;
    let top = 0;
    for (let k = 1; k < 4; k++) if (c.w[k] > c.w[top]) top = k;
    const ex = c.w.map((w, k) => (k === top ? 0 : w / c.k < 0.02 ? -1 : w / c.w[top] > 0.5 ? 0 : 1));
    return {
      c: ctr,
      r: ext / 2 + 0.02,
      n: norm(c.n),
      flat: nl > 0.75,
      ex,
      scale,
      may: c.may,
      u0: Math.max(c.cu * CELL - 0.003, c.u0 - pad),
      u1: Math.min((c.cu + 1) * CELL + 0.003, c.u1 + pad),
      v0: Math.max(c.cv * CELL - 0.003, c.v0 - pad),
      v1: Math.min((c.cv + 1) * CELL + 0.003, c.v1 + pad),
    };
  });
  const c = [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2);
  return { id, cells: list, pm, c, r: list.length ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 : 0 };
}

function sees(V, c, r, margin) {
  const dx = c[0] - V.p[0],
    dy = c[1] - V.p[1],
    dz = c[2] - V.p[2],
    z = dx * V.f[0] + dy * V.f[1] + dz * V.f[2];
  if (z < -r) return -1;
  const zz = Math.max(z, 0.01),
    k = 1 + margin;
  if (Math.abs(dx * V.r[0] + dy * V.r[1] + dz * V.r[2]) - r * 1.1 > zz * V.tx * k) return -1;
  if (Math.abs(dx * V.u[0] + dy * V.u[1] + dz * V.u[2]) - r * 1.1 > zz * V.ty * k) return -1;
  return zz;
}

export function barkWant(W, items, V, bias, margin = 0.1, up = 0) {
  const P = W.pool,
    reach = Math.max(0, ...P.mats.map((m) => m.reach));
  const vis = (V.vis ||= barkSeen(items, V, reach, margin));
  if (V.zn == null) {
    let zn = 1e9;
    for (const e of vis) if (e[2] < zn) zn = e[2];
    V.zn = zn;
  }
  for (const [it, c, z] of vis.hid) {
    const foot = (z * V.pa) / c.scale;
    if (V.merge) {
      for (const m of P.mats)
        if (foot < m.reach && m.parts.some((q) => c.ex[q] >= 0))
          W.cover(it.id * 2 + m.gi, m.parts[0], c.u0, c.v0, c.u1, c.v1, z);
    } else
      for (let part = 0; part < 4; part++) {
        const m = P.parts[part];
        if (m && c.ex[part] >= 0 && foot < m.reach) W.cover(1024 + it.id * 4 + part, part, c.u0, c.v0, c.u1, c.v1, z);
      }
  }
  for (const [it, c, z, g] of vis) {
    const foot = (Math.max(0.05, z - c.r * 0.2) * V.pa) / c.scale;
    let blur = 0;
    if (V.coc) {
      const cc = V.coc(z);
      if (cc > 1.5) blur = Math.min(0.5, Math.log2(cc / 1.5) * 0.5);
    }
    const far = up
      ? up * (0.5 + 1.2 * Math.min(1, Math.log2(1 + (z - V.zn) / Math.max(V.zn * (V.merge ? 0.3 : 0.5), 0.5))))
      : 0;
    if (!V.merge) {
      for (let part = 0; part < 4; part++) {
        const m = P.parts[part];
        if (!m || foot > m.reach * 1.05) continue;
        const s = 1024 + it.id * 4 + part;
        const l = Math.log2((foot * g) / m.texel) + bias + far;
        if (c.ex[part] < 0) {
          if (m.parts.some((q) => c.ex[q] >= 0))
            W.rect(
              s,
              part,
              c.may?.[part] ? l + 0.5 : Math.max(m.top - 3, l + 3),
              c.u0,
              c.v0,
              c.u1,
              c.v1,
              z,
              0.2,
              c.may?.[part] ? RAMP : 0.15,
            );
          continue;
        }
        W.rect(s, part, l + c.ex[part] * (part >= 2 ? 0.3 : 0.7), c.u0, c.v0, c.u1, c.v1, z, 0.2);
      }
      continue;
    }
    for (const m of P.mats) {
      if (foot > m.reach * 1.05) continue;
      let part = -1;
      for (const q of m.parts) if (c.ex[q] >= 0 && (part < 0 || c.ex[q] < c.ex[part])) part = q;
      if (part < 0) continue;
      W.rect(
        it.id * 2 + m.gi,
        part,
        Math.log2((foot * g) / m.texel) + bias + far + blur + c.ex[part],
        c.u0,
        c.v0,
        c.u1,
        c.v1,
        z,
        0.05,
        0.1,
      );
    }
  }
}

export function barkAround(W, items, V, extra = 3) {
  const P = W.pool,
    reach = Math.max(0, ...P.mats.map((m) => m.reach));
  for (const it of items) {
    if (!it.cells.length) continue;
    const d0 = Math.hypot(it.c[0] - V.p[0], it.c[1] - V.p[1], it.c[2] - V.p[2]) - it.r;
    if (d0 * V.pa * 0.5 > reach) continue;
    for (const c of it.cells) {
      const z = Math.hypot(c.c[0] - V.p[0], c.c[1] - V.p[1], c.c[2] - V.p[2]),
        foot = (Math.max(0.05, z) * V.pa) / c.scale;
      for (let part = 0; part < 4; part++) {
        const m = P.parts[part];
        if (!m || c.ex[part] < 0 || foot > m.reach * 0.5) continue;
        if (c.ex[part] > 0) continue;
        W.cover(1024 + it.id * 4 + part, part, c.u0, c.v0, c.u1, c.v1, z + 1000);
      }
    }
  }
}

function horizon(V, H, far) {
  const NA = 48,
    ND = 64,
    yaw = Math.atan2(V.f[0], V.f[2]),
    span = Math.atan(V.tx) * 1.3 + 0.05,
    T = new Float32Array(NA * ND);
  const dAt = (j) => 0.5 * Math.pow(far / 0.5, j / (ND - 1)),
    lk = Math.log(far / 0.5);
  for (let i = 0; i < NA; i++) {
    const a = yaw + (((i + 0.5) / NA) * 2 - 1) * span,
      sx = Math.sin(a),
      sz = Math.cos(a);
    let hi = -1e9;
    for (let j = 0; j < ND; j++) {
      T[i * ND + j] = hi;
      const d = dAt(j);
      hi = Math.max(hi, (H(V.p[0] + sx * d, V.p[2] + sz * d) - V.p[1]) / d);
    }
  }
  return (x, y, z, r) => {
    const dx = x - V.p[0],
      dz = z - V.p[2],
      d = Math.hypot(dx, dz);
    if (d < 2) return false;
    let a = Math.atan2(dx, dz) - yaw;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    const i = Math.floor(((a / span) * 0.5 + 0.5) * NA);
    if (i < 1 || i >= NA - 1) return false;
    const j = Math.min(ND - 1, Math.floor((Math.log(Math.max(0.5, d - r - 0.3) / 0.5) / lk) * (ND - 1)));
    const line = Math.min(T[i * ND + j], T[(i - 1) * ND + j], T[(i + 1) * ND + j]);
    return (y + r + 0.1 - V.p[1]) / d < line;
  };
}

export function barkSeen(items, V, reach, margin) {
  const out = [],
    hid = [],
    GX = 160,
    GY = 90,
    k = 1 + margin,
    Z = new Float32Array(GX * GY).fill(1e9),
    film = !!V.merge;
  const H = V.H,
    behind = H ? horizon(V, H, Math.min(200, (reach / V.pa) * 1.5)) : null;
  for (const it of items) {
    if (!it.cells.length) continue;
    const z0 = sees(V, it.c, it.r, margin);
    if (z0 < 0 || (z0 - it.r) * V.pa * 0.6 > reach) continue;
    for (const c of it.cells) {
      const z = sees(V, c.c, c.r, margin);
      if (z < 0) continue;
      if ((z * V.pa) / c.scale > reach * 1.3) continue;
      let g = 1;
      const d = sub(c.c, V.p);
      if (H) {
        if (c.gnd === undefined) c.gnd = H(c.c[0], c.c[2]);
        if (c.c[1] + c.r < c.gnd - 0.08) continue;
        if (behind(c.c[0], c.c[1], c.c[2], c.r)) {
          hid.push([it, c, z]);
          continue;
        }
      }
      if (c.flat) {
        const f = -dot(norm(d), c.n);
        if (f < (film ? -0.2 : -0.4)) {
          hid.push([it, c, z]);
          continue;
        }
        g = Math.min(3, Math.max(1, 0.25 / Math.max(f, 0.05)));
      }
      const sx = ((dot(d, V.r) / (z * V.tx * k)) * 0.5 + 0.5) * GX,
        sy = ((dot(d, V.u) / (z * V.ty * k)) * 0.5 + 0.5) * GY,
        sr = (c.r / (z * V.ty * k)) * 0.5 * GY;
      out.push([it, c, z, g, sx, sy, sr]);
      const q = Math.min(sr * 0.55, 16);
      for (let y = Math.max(0, Math.floor(sy - q)); y <= Math.min(GY - 1, Math.floor(sy + q)); y++)
        for (let x = Math.max(0, Math.floor(sx - q)); x <= Math.min(GX - 1, Math.floor(sx + q)); x++)
          if (z < Z[y * GX + x]) Z[y * GX + x] = z;
    }
  }
  const tol = film ? 0.6 : 1;
  const res = out.filter(([it, c, z, , sx, sy, sr]) => {
    const q = Math.min(sr * 0.8, 16);
    for (let y = Math.max(0, Math.floor(sy - q)); y <= Math.min(GY - 1, Math.floor(sy + q)); y++)
      for (let x = Math.max(0, Math.floor(sx - q)); x <= Math.min(GX - 1, Math.floor(sx + q)); x++)
        if (z - c.r * tol < Z[y * GX + x] + 0.08 * tol + z * 0.004) return true;
    hid.push([it, c, z]);
    return false;
  });
  res.hid = hid;
  return res;
}

export function partMapper(items, P) {
  const by = new Map(items.map((i) => [i.id, i]));
  return (p) => {
    const m = p.m;
    if (m.parts.length < 2 || p.s >= 1024) return null;
    const it = by.get(p.s >> 1);
    if (!it) return null;
    const [a, b] = m.parts,
      e = m.texel * P.L.page * 2 ** p.l,
      st = e / 8,
      n = Math.max(1, Math.min(4, Math.round(st / CELL)));
    let m0 = 0,
      m1 = 0,
      known = 0,
      nb = 0;
    const v = new Int8Array(64);
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 8; i++) {
        let wa = 0,
          wb = 0;
        for (let y = 0; y < n; y++)
          for (let x = 0; x < n; x++) {
            const q = it.pm.get(
              (Math.floor((p.x * e + (i + (x + 0.5) / n) * st) / CELL) + 8192) * 16384 +
                Math.floor((p.y * e + (j + (y + 0.5) / n) * st) / CELL) +
                8192,
            );
            if (q) {
              wa += q[a];
              wb += q[b];
            }
          }
        if (wa + wb > 0) {
          v[j * 8 + i] = wb > wa ? 2 : 1;
          known++;
          if (wb > wa) nb++;
        }
      }
    if (!known) return null;
    const dflt = nb * 2 > known ? 2 : 1;
    for (let k = 0; k < 64; k++)
      if ((v[k] || dflt) === 2) {
        if (k < 32) m0 |= 1 << k;
        else m1 |= 1 << (k - 32);
      }
    return { a, b, m0: m0 >>> 0, m1: m1 >>> 0 };
  };
}

export function snowHits(V, H, reach, margin = 0.08) {
  const g = snowHitSteps(V, H, reach, margin);
  let r;
  while (!(r = g.next()).done);
  return r.value;
}
export function* snowHitSteps(V, H, reach, margin = 0.08) {
  const hits = [],
    NX = 48,
    NY = 32,
    far = Math.min(300, (reach / V.pa) * 1.1),
    k = 1 + margin;
  const grid = new Array((NX + 1) * (NY + 1)).fill(null);
  for (let j = 0; j <= NY; j++)
    for (let i = 0; i <= NX; i++) {
      if (i === 0 && j % 4 === 3) yield;
      const sx = ((i / NX) * 2 - 1) * k * V.tx,
        sy = ((j / NY) * 2 - 1) * k * V.ty;
      const d = norm([0, 1, 2].map((q) => V.f[q] + V.r[q] * sx + V.u[q] * sy));
      let t = 0.05,
        prev = 0,
        hit = false;
      while (t < far) {
        const x = V.p[0] + d[0] * t,
          y = V.p[1] + d[1] * t,
          z = V.p[2] + d[2] * t,
          g = y - H(x, z);
        if (g <= 0) {
          hit = true;
          break;
        }
        if (d[1] > 0.2 && g > 2) break;
        prev = t;
        t += Math.max(0.02 + t * 0.03, g * 0.7);
      }
      if (!hit) continue;
      for (let q = 0; q < 6; q++) {
        const m = (prev + t) / 2;
        if (V.p[1] + d[1] * m - H(V.p[0] + d[0] * m, V.p[2] + d[2] * m) <= 0) t = m;
        else prev = m;
      }
      const x = V.p[0] + d[0] * t,
        z = V.p[2] + d[2] * t,
        e = Math.max(0.05, t * V.pa * 4);
      const gx = (H(x + e, z) - H(x - e, z)) / (2 * e),
        gz = (H(x, z + e) - H(x, z - e)) / (2 * e);
      const n = norm([-gx, 1, -gz]);
      const ns = norm([n[0] * 0.4, n[1] * 0.4 + 0.6, n[2] * 0.4]);
      const px = t * V.pa,
        cs = Math.max(0.03, -dot(d, ns));
      const foot = px * Math.max(1, 0.25 / cs);
      const h = { x, z, foot, lf: foot, t };
      grid[j * (NX + 1) + i] = h;
      hits.push(h);
    }
  const quads = [];
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const A = grid[j * (NX + 1) + i],
        B = grid[j * (NX + 1) + i + 1],
        C = grid[(j + 1) * (NX + 1) + i],
        D = grid[(j + 1) * (NX + 1) + i + 1];
      const q = [A, B, C, D].filter(Boolean);
      if (!q.length) continue;
      let a = q[0];
      for (const h of q) if (h.lf < a.lf) a = h;
      const lim = a.lf * 80,
        coc = V.coc ? V.coc(a.t) : 0;
      const cl = (v, o) => Math.min(o + lim, Math.max(o - lim, v));
      if (q.length === 4 && q.every((h) => Math.abs(h.x - a.x) <= lim && Math.abs(h.z - a.z) <= lim)) {
        const len = Math.max(Math.hypot(C.x - A.x, C.z - A.z), Math.hypot(D.x - B.x, D.z - B.z)),
          wid = Math.max(Math.hypot(B.x - A.x, B.z - A.z), 1e-4);
        const n = Math.max(1, Math.min(6, Math.ceil(len / wid)));
        for (let k = 0; k < n; k++) {
          const u0 = k / n,
            u1 = (k + 1) / n,
            L = (p, r, u, c) => p[c] + (r[c] - p[c]) * u;
          const xs = [L(A, C, u0, 'x'), L(B, D, u0, 'x'), L(A, C, u1, 'x'), L(B, D, u1, 'x')],
            zs = [L(A, C, u0, 'z'), L(B, D, u0, 'z'), L(A, C, u1, 'z'), L(B, D, u1, 'z')];
          const f0 = Math.min(A.lf, B.lf),
            f1 = Math.min(C.lf, D.lf),
            lf = Math.min(f0 + (f1 - f0) * u0, f0 + (f1 - f0) * u1);
          quads.push({
            x0: Math.min(...xs),
            x1: Math.max(...xs),
            z0: Math.min(...zs),
            z1: Math.max(...zs),
            foot: lf,
            lf,
            t: a.t,
            coc,
          });
        }
        continue;
      }
      let x0 = a.x,
        x1 = a.x,
        z0 = a.z,
        z1 = a.z;
      for (const h of q) {
        x0 = Math.min(x0, cl(h.x, a.x));
        x1 = Math.max(x1, cl(h.x, a.x));
        z0 = Math.min(z0, cl(h.z, a.z));
        z1 = Math.max(z1, cl(h.z, a.z));
      }
      quads.push({ x0, x1, z0, z1, foot: a.foot, lf: a.lf, t: a.t, coc });
    }
  quads.film = !!V.merge;
  quads.tn = hits.reduce((m, h) => Math.min(m, h.t), 1e9);
  return quads;
}

export function snowWant(W, quads, bias, disturbed, up = 0) {
  const P = W.pool,
    m = P.parts[0] || P.parts[1];
  if (!m) return;
  const lt = Math.log2(m.texel),
    tn = Math.max(quads.tn || 1, 0.5),
    film = quads.film;
  for (const h of quads) {
    if (h.foot > m.reach) continue;
    let l =
      Math.log2(h.lf) - lt + bias + (up ? up * (0.5 + 1.2 * Math.min(1, Math.log2(1 + (h.t - tn) / (tn * 0.5)))) : 0);
    if (h.foot > m.reach * 0.6) l += (h.foot / m.reach - 0.6) * 3;
    const cc = h.coc * 1.3;
    if (cc > 1.5) l += Math.min(1.2, Math.log2(cc / 1.5) * 0.6);
    const e = h.lf * 2,
      cx = (h.x0 + h.x1) / 2,
      cz = (h.z0 + h.z1) / 2,
      rp = film ? 0.1 : RAMP,
      sl = film ? 0.1 : 0.15;
    if (P.parts[0]) W.rect(0, 0, l, h.x0 - e, h.z0 - e, h.x1 + e, h.z1 + e, h.t, sl, rp);
    if (P.parts[1] && disturbed(cx, cz, Math.min(0.3, Math.max(h.x1 - h.x0, h.z1 - h.z0) / 2)))
      W.rect(1, 1, l + (film ? 1.5 : 0.5), h.x0 - e, h.z0 - e, h.x1 + e, h.z1 + e, h.t, sl, rp);
  }
}
export function snowAround(W, V, H) {
  const P = W.pool,
    m = P.parts[0];
  if (!m) return;
  const k = Math.max(0, m.top - 1),
    e = m.texel * P.L.page * 2 ** k,
    r = Math.min(e * 4, 40);
  const cx = V.p[0] + V.f[0] * r * 0.3,
    cz = V.p[2] + V.f[2] * r * 0.3;
  W.rect(0, 0, k - P.L.shift + 0.01, cx - r, cz - r, cx + r, cz + r, 1000, 0, 0.1);
}
