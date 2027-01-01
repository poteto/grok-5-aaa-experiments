export const params = {};

export const knobs = {
  press: 0.76,
  even: 0.7,
  width: 0.9,
  aspect: 1.25,
  lip: 0.023,
  lipWidth: 0.04,
  lipCap: 0.03,
  drag: 1.0,
  link: 0.012,
  crumbs: 1.3,
  loose: 0.25,
};

const Q = 20000;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const fin = (x, d) => (Number.isFinite(x) ? x : d);
const hi16 = (w) => (w << 16) >> 16;
function rng(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const dome = (r2) => {
  if (r2 >= 1) return 0;
  const q = 1 - r2;
  return q * q * (1 + 0.5 * r2);
};

export function applyTracks(cache, ctx, over) {
  const K = { ...knobs, ...over };
  const src = ctx.contacts || (ctx.fox?.contactEvents || []).filter((e) => e.kind === 'paw');
  if (!cache?.data || !src.length) return cache;
  const ev = ctx.events || {},
    meas = !!ev.linked,
    held = meas && !!ev.owned,
    keepW = meas ? ev.keep || [] : [];
  const { nx, nz, cell: cs, x0, z0, tnx, tnz, tileOff, keyT, keyI, data } = cache;
  const T0 = fin(ctx.t0, -0.5),
    T1 = fin(ctx.t1, 20),
    sink = fin(ctx.sink, 0.04),
    seed = (fin(ctx.seed, 1) * 7919) | 0;
  const N = nx * nz,
    NT = tnx * tnz,
    inv = 1 / cs;
  let memoT = NaN;
  const memo = new Int32Array(NT);
  const seekT = (t) => {
    if (t !== memoT) {
      memoT = t;
      memo.fill(-2);
    }
  };
  const snapFor = (ti, t) => {
    const a = tileOff[ti],
      b = tileOff[ti + 1];
    if (a === b) return -1;
    if (t >= keyT[b - 1]) return keyI[b - 1] << 10;
    if (t <= keyT[a]) return keyI[a] << 10;
    let lo = a,
      hi = b - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (keyT[m] <= t) lo = m;
      else hi = m;
    }
    return keyI[t - keyT[lo] < keyT[hi] - t ? lo : hi] << 10;
  };
  const base = (i, j, t) => {
    if (i < 0 || j < 0 || i >= nx || j >= nz) return 0;
    seekT(t);
    const ti = (j >> 5) * tnx + (i >> 5);
    let s = memo[ti];
    if (s === -2) s = memo[ti] = snapFor(ti, t);
    return s < 0 ? 0 : hi16(data[s + (((j & 31) << 5) | (i & 31))]) / Q;
  };
  const at = (x, z, t) => base(Math.floor((x - x0) * inv), Math.floor((z - z0) * inv), t);
  const eachCell = (x, z, rad, fn) => {
    const i0 = Math.max(2, Math.floor((x - rad - x0) * inv)),
      i1 = Math.min(nx - 3, Math.floor((x + rad - x0) * inv));
    const j0 = Math.max(2, Math.floor((z - rad - z0) * inv)),
      j1 = Math.min(nz - 3, Math.floor((z + rad - z0) * inv));
    for (let j = j0; j <= j1; j++) {
      const b = z0 + (j + 0.5) * cs - z;
      for (let i = i0; i <= i1; i++) fn(j * nx + i, x0 + (i + 0.5) * cs - x, b, i, j);
    }
  };
  const C = [];
  for (const e of src) {
    if (
      !e ||
      (e.kind && e.kind !== 'paw') ||
      !Number.isFinite(e.x) ||
      !Number.isFinite(e.z) ||
      !Number.isFinite(e.t0) ||
      e.t0 > T1
    )
      continue;
    let dx = e.dir ? fin(e.dir[0], 0) : 0,
      dz = e.dir ? fin(e.dir.length > 2 ? e.dir[2] : e.dir[1], 0) : 0;
    const l = Math.hypot(dx, dz);
    dx = l > 1e-6 ? dx / l : 0;
    dz = l > 1e-6 ? dz / l : 0;
    C.push({
      leg: e.leg ?? C.length % 4,
      t0: e.t0,
      t1: Math.max(e.t0 + 0.04, fin(e.t1, e.t0 + 0.4)),
      x: e.x,
      z: e.z,
      o: C.length,
      r: clamp(fin(e.radius, 0.029), 0.015, 0.06),
      d: clamp(fin(e.depth, 0.035), 0, 0.2),
      dx,
      dz,
      s: clamp(fin(e.strength, 0.5), 0, 1.5),
      sink: meas ? Math.max(0, fin(e.sink, 0)) : 0,
      prior: fin(e.prior, 0),
      lift: fin(e.stepHeight, 0),
      sx: meas && e.at ? fin(e.at[0], e.x) : e.x,
      sz: held && e.at ? fin(e.at[1], e.z) : e.z,
      loose: 1,
    });
  }
  if (!C.length) return cache;
  C.sort((a, b) => a.t0 - b.t0 || a.o - b.o);
  const dMed = Math.min(0.05, C.map((c) => c.d).sort((a, b) => a - b)[C.length >> 1]);
  const sinks = C.filter((c) => c.sink > 0)
      .map((c) => c.sink)
      .sort((a, b) => a - b),
    sMed = sinks[sinks.length >> 1] || 0;
  const above = (d) => Math.min(0.025, Math.max(Math.min(0.015, d * 0.4), d * 0.25)),
    floorOf = (d) => clamp(d - above(d), 0.02, 0.12);
  const D0 = sMed ? floorOf(sMed) : clamp(sink + dMed, 0.02, 0.1) * K.press;
  if (meas)
    for (const c of C) {
      const g = ctx.events.ground?.(c.x, c.z);
      if (g)
        c.loose = g.crust
          ? 0
          : clamp(
              (g.loose ?? 1) ** 0.8 *
                (c.sink && sMed
                  ? clamp(Math.sqrt(c.sink / sMed), 0.8, 1.2) * (1 - 0.4 * ss(0.3, 0.9, c.prior / c.sink))
                  : held
                    ? 0.8
                    : 1),
              0.4,
              1.25,
            );
    }
  const last = new Map();
  C.forEach((c, n) => {
    c.n = n;
    const p = last.get(c.leg);
    if (p) {
      c.prev = p;
      p.next = c;
    }
    last.set(c.leg, c);
  });
  const imp = ctx.impact && (ctx.impact.position || Number.isFinite(ctx.impact.x)) ? ctx.impact : null;
  let ix = 0,
    iz = 0,
    it = 0,
    iR = 1;
  if (imp) {
    ix = imp.position ? imp.position[0] : imp.x;
    iz = imp.position ? imp.position[2] : imp.z;
    it = fin(imp.t, fin(imp.t0, 0));
    iR = clamp(fin(cache.stats?.Rc, 0) || fin(imp.radius, 0.14) * 1.35, 0.12, 0.4) * 1.45;
    const span = iR * 1.6;
    let sx = 0,
      sz = 0,
      sw = 0;
    for (let b = -span; b <= span; b += 0.03)
      for (let a = -span; a <= span; a += 0.03) {
        if (a * a + b * b > span * span) continue;
        const w = -at(ix + a, iz + b, 1e9) - 0.06;
        if (w > 0) {
          sx += a * w;
          sz += b * w;
          sw += w;
        }
      }
    if (sw > 0) {
      ix += (0.7 * sx) / sw;
      iz += (0.7 * sz) / sw;
    }
  }
  const guard = (x, z) => (imp ? ss(iR, iR * 1.6, Math.hypot(x - ix, z - iz)) : 1);
  const P = new Int32Array(N),
    R = new Int32Array(N),
    REF = new Int32Array(N);
  const seg = (a, b) => {
    if (!a || !b) return null;
    const sw = b.t0 - a.t1;
    if (sw > 2.5) return null;
    const vx = b.x - a.x,
      vz = b.z - a.z,
      L = Math.hypot(vx, vz);
    const per = Math.max(0.15, Math.max(0, sw) + Math.min(a.t1 - a.t0, 0.7));
    return L < 1e-4 ? { x: 1, z: 0, L: 0, v: 0 } : { x: vx / L, z: vz / L, L, v: L / per };
  };
  for (const c of C) {
    c.hist = c.t1 < T0 + 0.1;
    c.ta = c.hist ? T0 : c.t0 + Math.min(0.12, (c.t1 - c.t0) * 0.7);
    c.tb = c.hist ? -1e9 : c.t0 - 0.2;
    c.ts = c.hist ? T0 : Math.min(T1 + 1, c.t1 + 0.3);
    c.vin = seg(c.prev, c);
    c.vout = seg(c, c.next);
    if (!c.vin && c.hist && !c.prev && c.dx) c.vin = { x: c.dx, z: c.dz, L: 0.4, v: c.vout?.v ?? 0.4 };
    c.speed = Math.max(c.vin?.v || 0, c.vout?.v || 0);
    if (!c.dx && !c.dz) {
      const v = c.vout?.L ? c.vout : c.vin?.L ? c.vin : { x: 1, z: 0 };
      c.dx = v.x;
      c.dz = v.z;
    }
    const gi = (c.x - x0) * inv,
      gj = (c.z - z0) * inv;
    c.g = gi < 4 || gj < 4 || gi > nx - 4 || gj > nz - 4 ? 0 : guard(c.x, c.z);
    if (imp && c.t0 > it - 0.1 && c.t0 < it + 1 && Math.hypot(c.x - ix, c.z - iz) < iR * 2) c.g = 0;
    if (sMed && !held && keepW.some((w) => c.t0 > w.t0 && c.t0 < w.t1)) c.g = 0;
    if (c.g < 0.05) {
      c.skip = true;
      continue;
    }
    const W = c.r * 2,
      st = Math.max(cs * 2, c.r / 2.5),
      m = Math.ceil(W / st),
      S = 2 * m + 1;
    const A1 = new Float32Array(S * S),
      A0 = new Float32Array(S * S);
    for (let q = 0; q < S * S; q++) {
      const a = ((q % S) - m) * st,
        b = (((q / S) | 0) - m) * st;
      A1[q] = at(c.x + a, c.z + b, c.ta);
    }
    if (!c.hist)
      for (let q = 0; q < S * S; q++) {
        const a = ((q % S) - m) * st,
          b = (((q / S) | 0) - m) * st;
        A0[q] = at(c.x + a, c.z + b, c.tb);
      }
    let sx = 0,
      sz = 0,
      sw = 0,
      fresh = 0,
      old = 0;
    for (let q = 0; q < S * S; q++) {
      const a = ((q % S) - m) * st,
        b = (((q / S) | 0) - m) * st,
        r2 = (a * a + b * b) / (W * W);
      if (r2 > 1) continue;
      const d = Math.max(0, A0[q] - A1[q]),
        w = d * (1.2 - r2);
      sx += a * w;
      sz += b * w;
      sw += w;
      if (r2 < 0.4) {
        fresh += d;
        old += Math.max(0, -A0[q]);
      }
    }
    let deep = 0;
    for (let q = 0; q < 9; q++)
      deep = Math.max(deep, -at(c.x + ((q % 3) - 1) * c.r, c.z + (((q / 3) | 0) - 1) * c.r, c.ts));
    if (!c.loose) {
      c.skip = true;
      continue;
    }
    const extra = c.sink ? Math.max(0, c.sink - 0.06) : 0;
    c.g *= 1 - ss(sink + 0.07 + extra, sink + 0.11 + extra, deep);
    if (c.g < 0.05) {
      c.skip = true;
      continue;
    }
    c.cx = c.x;
    c.cz = c.z;
    if (sw > 0.05) {
      let ox = sx / sw,
        oz = sz / sw;
      const l = Math.hypot(ox, oz),
        f = 0.8 * Math.min(1, (c.r * 0.6) / Math.max(l, 1e-6));
      c.cx += ox * f;
      c.cz += oz * f;
    }
    c.freshK = fresh + old > 0.02 ? fresh / (fresh + old) : 1;
    c.hw = c.r * K.width * (0.94 + 0.12 * clamp(c.s));
    c.hl = c.hw * K.aspect;
    const jitD = rng(seed ^ Math.imul(c.n + 7, 2654435761))();
    c.dep = sMed
      ? floorOf(c.sink ? sMed + 0.7 * clamp(c.sink - sMed, -0.03, 0.03) : sMed) * (0.98 + 0.04 * jitD)
      : D0 * (0.94 + 0.06 * clamp(c.s) + 0.06 * jitD + 0.15 * clamp((c.d - dMed) / D0, -0.1, 0.1));
  }
  for (const c of C) {
    if (c.skip) continue;
    c.near = C.filter((o) => o !== c && Math.abs(o.x - c.x) < 0.6 && Math.abs(o.z - c.z) < 0.6);
    let crowd = 0,
      reg = 1,
      gap = 0.5;
    for (const o of c.near) {
      const d = Math.hypot(o.x - c.x, o.z - c.z);
      if (d > 0.45) continue;
      const w = 1 - ss(0.06, 0.2, d),
        same = d < c.r * 2.2;
      if (o.n < c.n) {
        reg = Math.min(reg, 0.3 + 0.7 * ss(c.r * 0.8, c.r * 3.2, d));
        crowd += same ? 0.3 * w : w;
      } else if (!same) crowd += 0.5 * w;
      if (!same && d < gap) gap = d;
    }
    c.reg = c.hist ? reg : Math.min(1, 0.5 * (reg + 0.4 + 0.6 * ss(0.1, 0.7, c.freshK)));
    if (reg < 1 && c.reg > reg + 0.15) c.reg = reg + 0.15;
    c.open = (1 / (1 + 0.4 * Math.max(0, crowd - 0.8))) * (0.6 + 0.4 * ss(0.08, 0.16, gap));
  }
  const freeRun = (c, ux, uz, L) => {
    for (const o of c.near) {
      const a = o.x - c.cx,
        b = o.z - c.cz,
        u = a * ux + b * uz;
      if (u > c.r * 2.2 && u < L && Math.abs(b * ux - a * uz) < 0.06) L = u;
    }
    return L;
  };
  const clearOf = (c, x, z, r) => {
    for (const o of c.near) {
      const a = o.x - x,
        b = o.z - z;
      if (a * a + b * b < r * r && Math.abs(o.x - c.x) + Math.abs(o.z - c.z) > c.r * 2) return false;
    }
    return true;
  };
  const sP = new Float32Array(N),
    sR = new Float32Array(N),
    sF = new Float32Array(N),
    sK = new Uint8Array(N),
    sB = new Float32Array(N);
  const LAY = {
    P,
    R,
    REF,
    sP,
    sR,
    sF,
    sK,
    sB,
    keep: held ? protect() : null,
    brush: meas && ev.tail ? brushed() : null,
  };
  const list = [];
  const mark = (k) => {
    if (!sK[k]) {
      sK[k] = 1;
      list.push(k);
    }
  };
  function heap(x, z, ux, uz, rl, rw, h, rnd, trail = 1) {
    const sub = (rnd() < 0.5 ? -1 : 1) * (0.45 + 0.35 * rnd()),
      side = 0.05 + 0.3 * rnd(),
      sh = 0.55 + 0.25 * rnd();
    if (h < 0.002) return;
    rw = Math.max(rw, h * 1.6);
    rl = Math.max(rl, h * 1.8);
    h = Math.min(h, rw * 0.62);
    eachCell(x, z, Math.max(rl * 1.65, rw * trail * 1.35), (k, a, b) => {
      const u = (a * ux + b * uz) / rl;
      if (u > 1.65 || u < -1.65) return;
      let v = (b * ux - a * uz) / rw;
      if (v > 0) v /= trail;
      if (v > 1.3 || v < -1) return;
      const du = (u - sub) * 1.25,
        dv = (v - side) * 1.15,
        f1 = dome(u * u + v * v),
        f2 = sh * dome(du * du + dv * dv);
      const f = f1 + f2 - 0.75 * f1 * f2;
      if (f < 0.008) return;
      mark(k);
      const q = h * f,
        o = sR[k];
      sR[k] = Math.max(o, q) + (0.25 * Math.min(o, q) * Math.min(o, q)) / Math.max(o, q);
    });
  }
  function drag(c, ux, uz, r0, len, dep, rnd) {
    const jit = 0.65 + 0.7 * rnd(),
      bend = (rnd() - 0.5) * 0.035,
      fl = rnd() < 0.5 ? 1 : -1,
      wid = c.hw * (0.7 + 0.2 * rnd());
    const end = Math.min(r0 + len * jit, freeRun(c, ux, uz, 0.4) * 0.7),
      s0 = r0 * 0.6,
      L = end - s0;
    if (end - r0 < 0.02 || dep < 0.002) return;
    const mid = s0 + L / 2;
    eachCell(c.cx + ux * mid, c.cz + uz * mid, L / 2 + wid * 3, (k, a, b) => {
      const u = (a * ux + b * uz + L / 2) / L;
      if (u <= -0.2 || u >= 1) return;
      const uu = Math.max(0, u),
        v = b * ux - a * uz - bend * uu * uu,
        w = wid * (1 - 0.4 * uu);
      const g = dep * (1 - ss(0.1, 1, uu)) * Math.sqrt(dome((v / (w * 1.15)) ** 2));
      if (g > 0.0008) {
        mark(k);
        if (-g < sP[k]) sP[k] = -g;
      }
      if (v * fl <= 0) return;
      const fv = (v * fl - w * 1.6) / (wid * 1.1);
      const q = dep * 0.35 * dome(fv * fv) * Math.sin(Math.PI * uu);
      if (q > 0.0006) {
        mark(k);
        if (q > sR[k]) sR[k] = q;
      }
    });
  }
  const phases = [];
  for (const c of C) {
    if (c.skip) continue;
    const hs =
      (seed ^
        Math.imul(Math.round(c.x * 1000), 73856093) ^
        Math.imul(Math.round(c.z * 1000), 19349663) ^
        Math.imul(c.n + 1, 83492791)) >>>
      0;
    const force = 0.8 + 0.45 * clamp(c.s);
    const pace = ss(0.2, 1.8, c.speed);
    const vin = c.vin && c.vin.L > 0.1 ? c.vin : null,
      vout = c.vout && c.vout.L > 0.1 ? c.vout : null;
    const moving = vin || vout ? 1 : 0;
    const amt = c.g * c.reg * (0.5 + 0.5 * c.open) * (moving ? 1 : 0.7);
    const hard = ss(0.8, 1, c.s);
    const low = c.lift ? 1 + 0.4 * (1 - ss(0.05, 0.11, c.lift)) : 1,
      quick = ss(0.9, 1.8, c.speed);
    const lipH = K.lip * force * (0.85 + 0.25 * pace) * amt * c.loose * (1 - 0.45 * quick);
    const dep = c.dep * (0.5 + 0.5 * c.g);
    let link = null,
      best = 1e9;
    if (vin && K.link > 0 && c.reg > 0.6)
      for (const o of c.near) {
        if (o.skip || o.n > c.n || c.t0 - o.t0 > 2.5) continue;
        const a = c.cx - o.cx,
          b = c.cz - o.cz,
          L = Math.hypot(a, b);
        if (L < 0.1 || L > 0.36) continue;
        const al = (a * vin.x + b * vin.z) / L;
        if (al < 0.6) continue;
        const sc = L * (1.6 - al);
        if (sc < best) {
          best = sc;
          link = { x: a / L, z: b / L, L, g: Math.min(o.g, c.g) };
        }
      }
    const NA = 12,
      rim = new Float32Array(NA),
      okA = new Float32Array(NA);
    const toW = (an) => {
      const ca = Math.cos(an),
        sa = Math.sin(an);
      return [ca * c.dx - sa * c.dz, ca * c.dz + sa * c.dx];
    };
    let floor = 0;
    for (let q = 0; q < 5; q++)
      floor = Math.min(
        floor,
        at(c.cx + (q === 1 ? 0.012 : q === 2 ? -0.012 : 0), c.cz + (q === 3 ? 0.012 : q === 4 ? -0.012 : 0), c.ts),
      );
    const thr = Math.min(-0.012, floor * 0.3);
    for (let q = 0; q < NA; q++) {
      const an = (q / NA) * 2 * Math.PI,
        ca = Math.cos(an),
        sa = Math.sin(an),
        [wx, wz] = toW(an);
      const own = 1.2 / Math.hypot(ca / c.hl, sa / c.hw),
        lim = own + 0.05;
      let r = own * 0.8;
      while (r < lim && at(c.cx + wx * r, c.cz + wz * r, c.ts) < thr) r += 0.009;
      rim[q] = Math.max(r, own);
      okA[q] = r >= lim ? 0 : 1;
    }
    const rimAt = (an) => {
      const f = ((((an / (2 * Math.PI)) % 1) + 1) % 1) * NA,
        i = Math.floor(f),
        u = f - i,
        a = i % NA,
        b = (i + 1) % NA;
      return [rim[a] + (rim[b] - rim[a]) * u, okA[a] + (okA[b] - okA[a]) * u];
    };
    const angOf = (ux, uz) => Math.atan2(uz * c.dx - ux * c.dz, ux * c.dx + uz * c.dz);
    const aOut = vout ? angOf(vout.x, vout.z) : 0,
      aIn = vin ? angOf(-vin.x, -vin.z) : Math.PI;
    const tH = c.hist ? -1e8 + c.n * 2 : 0;
    phases.push({
      t0: c.hist ? tH : c.t0,
      dur: c.hist ? 0 : clamp((c.t1 - c.t0) * 0.5, 0.07, 0.1),
      tRef: c.ta,
      c,
      rs: hs,
      draw(rnd) {
        const w1 = (rnd() - 0.5) * 0.1,
          w2 = (rnd() - 0.5) * 0.1,
          w3 = (rnd() - 0.5) * 0.1,
          il = 1 / c.hl,
          iw = 1 / c.hw;
        eachCell(c.cx, c.cz, c.hl * 1.82, (k, a, b) => {
          const u = (a * c.dx + b * c.dz) * il,
            v = (b * c.dx - a * c.dz) * iw,
            q2 = u * u + v * v;
          if (q2 > 3.3) return;
          const q0 = Math.sqrt(q2),
            n1 = q0 > 1e-4 ? 1 / q0 : 0,
            cu = u * n1,
            cv = v * n1;
          const q = q0 * (1 + w1 * (cu * cu - cv * cv) + w2 * 2 * cu * cv + w3 * cu * (cu * cu - 3 * cv * cv));
          const f = clamp((1.66 - q) / 1.4),
            prof = 0.5 * f * f * (3 - 2 * f) + 0.5 * f * (1.4 - 0.4 * f);
          if (prof > 0) {
            mark(k);
            if (held) sB[k] = -dep * prof;
            else sP[k] = -dep * prof;
          }
        });
        const nl = 2 + (rnd() < 0.6 ? 1 : 0),
          sg = rnd() < 0.5 ? 1 : -1,
          lead = aOut + sg * (0.7 + 1.1 * rnd());
        for (let m = 0; m < nl; m++) {
          const an =
            m === 0
              ? lead
              : m === 1
                ? 2 * aOut - lead + (rnd() - 0.5) * 1.4
                : aOut + (rnd() < 0.6 ? 0 : Math.PI) + (rnd() - 0.5) * 2.4;
          const jit = m === 0 ? 0.95 + 0.15 * rnd() : 0.6 + 0.25 * rnd(),
            ll = 0.036 + 0.02 * rnd();
          const [r0, ok] = rimAt(an),
            cf = Math.cos(an - aOut);
          const w = 0.9 + 0.2 * cf * moving + 0.4 * hard * Math.max(0, -Math.cos(an));
          const [wx, wz] = toW(an),
            off = r0 + 0.012 + 0.01 * rnd(),
            x = c.cx + wx * off,
            z = c.cz + wz * off;
          const room = clearOf(c, x, z, 0.075) ? 1 : 0.45;
          const had = Math.max(0, at(x, z, c.ts));
          heap(
            x,
            z,
            wz,
            -wx,
            ll,
            K.lipWidth * 0.8 * (0.85 + 0.3 * rnd()),
            Math.max(0, lipH * w * jit * room * (0.4 + 0.6 * ok) - 0.5 * had),
            rnd,
            1.35,
          );
        }
        if (vin)
          drag(
            c,
            -vin.x,
            -vin.z,
            rimAt(aIn)[0],
            (0.045 + 0.045 * pace) * low,
            0.014 * K.drag * force * amt * (0.5 + 0.5 * c.open) * (0.85 + 0.3 * pace),
            rnd,
          );
        if (link) {
          const { x: ux, z: uz, L } = link,
            d0 = K.link * (1 - ss(0.24, 0.36, L)) * c.open * link.g * (0.6 + 0.6 * rnd());
          const wid = c.hw * (1.15 + 0.3 * rnd()),
            bend = (rnd() - 0.5) * 0.04;
          if (d0 > 0.003)
            eachCell(c.cx - (ux * L) / 2, c.cz - (uz * L) / 2, L / 2, (k, a, b) => {
              const u = (a * ux + b * uz) / (L / 2);
              if (u <= -1 || u >= 1) return;
              const bell = 1 - u * u,
                v = (b * ux - a * uz - bend * bell) / (wid * (1.5 - 0.5 * bell));
              if (v >= 1 || v <= -1) return;
              const g = d0 * (1.5 - 0.5 * bell) * (1 - v * v) ** 1.5;
              if (g > 0.0008) {
                mark(k);
                if (-g < sP[k]) sP[k] = -g;
              }
            });
        }
      },
    });
    if (!c.hist && c.t1 >= T1) continue;
    phases.push({
      t0: c.hist ? tH + 1 : c.t1,
      dur: c.hist ? 0 : 0.14,
      tRef: c.ts,
      c,
      rs: (hs ^ 0x9e3779b9) >>> 0,
      draw(rnd) {
        if (K.even > 0 && !held) {
          let fl = 0;
          for (let q = -3; q <= 3; q++)
            for (let w = -3; w <= 3; w++) fl = Math.min(fl, at(c.cx + q * 0.01, c.cz + w * 0.01, c.ts));
          if (-fl > dep + 0.002) {
            const sh = K.even * c.g * Math.min(0.4, 1 - dep / -fl);
            eachCell(c.cx, c.cz, 0.075, (k, a, b, i, j) => {
              const r2 = a * a + b * b;
              if (r2 > 0.075 * 0.075) return;
              const h = Math.min(base(i, j, c.ts), P[k] / Q);
              if (h > -0.004) return;
              const f = sh * (1 - ss(0.035, 0.075, Math.sqrt(r2)));
              if (f > 0.003) {
                mark(k);
                sF[k] = -h * f;
              }
            });
          }
        }
        if (vout) {
          const r0 = rimAt(aOut)[0];
          drag(
            c,
            vout.x,
            vout.z,
            r0,
            (0.04 + 0.05 * pace) * low,
            0.012 * K.drag * force * amt * (0.5 + 0.5 * c.open) * (0.85 + 0.3 * pace),
            rnd,
          );
          const s0 = r0 + 0.025,
            reach = Math.min(vout.L - 0.1, s0 + 0.08 + 0.12 * pace);
          const nC =
            K.crumbs > 0 && reach > s0
              ? Math.floor(
                  Math.min(2, K.crumbs) * (0.5 + 1.5 * rnd() + 1.6 * pace) * c.open * (0.5 + 0.5 * c.reg) + 0.3 * c.g,
                )
              : 0;
          for (let m = 0; m < nC; m++) {
            const f = rnd() ** 1.5,
              u = s0 + f * (reach - s0),
              v = (rnd() - 0.5) * (0.05 + 0.08 * f);
            const rad = (0.024 - 0.005 * f) * (0.8 + 0.4 * rnd()),
              j = 0.6 + 0.6 * rnd();
            const x = c.cx + vout.x * u - vout.z * v,
              z = c.cz + vout.z * u + vout.x * v;
            heap(
              x,
              z,
              vout.x,
              vout.z,
              rad * 1.4,
              rad,
              K.lip *
                (1 - 0.5 * quick) *
                (0.6 - 0.2 * f) *
                Math.min(1.4, 0.5 + 0.5 * K.crumbs) *
                force *
                j *
                c.g *
                c.loose *
                (0.6 + 0.4 * c.reg) *
                (clearOf(c, x, z, 0.065) ? 1 : 0),
              rnd,
              1,
            );
          }
        }
        if (hard > 0.2)
          for (let m = 0; m < 3; m++) {
            const d = 0.09 + 0.12 * rnd(),
              l = (rnd() - 0.5) * 0.14,
              x = c.cx - c.dx * d - c.dz * l,
              z = c.cz - c.dz * d + c.dx * l,
              rad = 0.02 + 0.01 * rnd(),
              j = 0.6 + 0.5 * rnd();
            if (clearOf(c, x, z, 0.06)) heap(x, z, c.dx, c.dz, rad * 1.5, rad, K.lip * 0.75 * hard * c.g * j, rnd, 1);
          }
      },
    });
  }
  phases.sort((a, b) => a.t0 - b.t0);
  function protect() {
    const M = new Float32Array(N);
    for (const c of C)
      if (c.sink > 0)
        eachCell(c.sx, c.sz, c.r * 1.5, (k, a, b) => {
          const v = 1 - ss(c.r * 0.8, c.r * 1.5, Math.hypot(a, b));
          if (v > M[k]) M[k] = v;
        });
    return M;
  }
  function brushed() {
    const M = new Float32Array(N),
      H = ctx.height;
    for (let t = Math.max(0, T0); t <= T1; t += 0.1) {
      let P9 = null;
      try {
        P9 = ev.tail(t);
      } catch {
        return null;
      }
      if (!P9 || P9.length < 27) return null;
      for (let n = 3; n < 9; n++) {
        const x = P9[n * 3],
          z = P9[n * 3 + 2],
          gap = P9[n * 3 + 1] - H(x, z),
          w = 1 - ss(0.05, 0.09, gap);
        if (!(w > 0)) continue;
        eachCell(x, z, 0.06, (k, a, b) => {
          const v = w * (1 - ss(0.03, 0.06, Math.hypot(a, b)));
          if (v > M[k]) M[k] = v;
        });
      }
    }
    return M;
  }
  const CAP = K.lipCap * Q,
    tiles = new Map(),
    buf = { e: new Int32Array(1 << 16), t: new Int32Array(1 << 14), m: 0 };
  for (const ph of phases) {
    list.length = 0;
    ph.draw(rng(ph.rs));
    const c = ph.c,
      nearImp = !!imp && Math.hypot(c.cx - ix, c.cz - iz) < iR * 1.6 + 0.5;
    if (list.length * 4 > buf.e.length) {
      buf.e = new Int32Array(list.length * 8);
      buf.t = new Int32Array(list.length * 2);
    }
    seekT(ph.tRef);
    for (let q = 0; q < list.length; q++) {
      const k = list[q],
        i = k % nx,
        j = (k - i) / nx;
      if (sR[k] > 0 || sF[k] > 0) {
        const ti = (j >> 5) * tnx + (i >> 5);
        if (memo[ti] === -2) memo[ti] = snapFor(ti, ph.tRef);
      }
      if (nearImp) {
        const g = Math.min(1, guard(x0 + (i + 0.5) * cs, z0 + (j + 0.5) * cs) / c.g);
        sP[k] *= g;
        sR[k] *= g;
        sF[k] *= g;
      }
    }
    fold(list, cache, memo, LAY, buf, CAP, ph.tRef === c.ta && !c.hist);
    const t0 = Math.fround(ph.t0),
      t1 = Math.fround(ph.t0 + ph.dur),
      byTile = new Map();
    for (let q = 0; q < buf.m; q++) {
      const ti = buf.t[q];
      byTile.set(ti, (byTile.get(ti) || 0) + 4);
    }
    for (const [ti, n] of byTile) {
      const op = { t0, t1, e: new Int32Array(n), w: 0 };
      byTile.set(ti, op);
      const L = tiles.get(ti);
      if (L) L.push(op);
      else tiles.set(ti, [op]);
    }
    for (let q = 0; q < buf.m; q++) {
      const op = byTile.get(buf.t[q]);
      op.e[op.w] = buf.e[q * 4];
      op.e[op.w + 1] = buf.e[q * 4 + 1];
      op.e[op.w + 2] = buf.e[q * 4 + 2];
      op.e[op.w + 3] = buf.e[q * 4 + 3];
      op.w += 4;
    }
  }
  const final = cache.final && cache.final.length === N ? Float32Array.from(cache.final) : new Float32Array(N);
  const res = bake(cache, tiles, REF, final, Math.round(255 * K.loose));
  return ctx.makeCache ? ctx.makeCache(res) : res;
}

function fold(list, cache, memo, L, buf, CAP, loading) {
  const { nx, tnx, data } = cache,
    { P, R, REF, sP, sR, sF, sK, sB, keep, brush } = L,
    lo = keep ? 0.012 : 0.0,
    hi = 0.09;
  let m = 0;
  for (let q = 0; q < list.length; q++) {
    const k = list[q],
      f = sF[k];
    let r = sR[k],
      q0 = sP[k];
    if (brush) r *= 1 - 0.6 * brush[k];
    if (keep) {
      const u = 1 - keep[k];
      r *= u;
      q0 *= u;
    }
    const p = Math.min(q0, sB[k]);
    sP[k] = sR[k] = sF[k] = sB[k] = 0;
    sK[k] = 0;
    const pq = Math.round(q0 * Q),
      dP = pq < P[k] - 4 ? pq - P[k] : 0,
      cur = R[k];
    if (!dP && r <= 0 && f <= 0 && !(cur > 0 && p < -0.002)) continue;
    const i = k % nx,
      j = (k - i) / nx,
      o = ((j & 31) << 5) | (i & 31),
      ti = (j >> 5) * tnx + (i >> 5);
    let nr = cur;
    if (p < -0.002 && cur > 0) nr = cur * (1 - ss(0.002, 0.03, -p));
    if (r > 0 && p < -0.002) r *= 1 - ss(0.002, 0.03, -p);
    if (r > 0 || f > 0) {
      const s = memo[ti],
        bq = s < 0 ? 0 : (data[s + o] << 16) >> 16;
      const rq = r > 0 ? r * Q * (1 - ss(lo, hi, -bq / Q)) * (P[k] < -40 ? 1 - ss(0.002, 0.03, -P[k] / Q) : 1) : 0;
      if (rq > 6) {
        const v = Math.min(CAP, Math.max(nr, rq) + 0.2 * Math.min(nr, rq));
        if (v > nr) nr = v;
      }
      if (f > 0) {
        const v = f * Q + 0.6 * rq;
        if (v > nr) nr = v;
      }
      if (nr > cur) REF[k] = cur > 0 ? Math.min(REF[k], bq) : bq;
    }
    let dR = Math.round(nr - cur);
    if (dR < 4 && dR > -4) dR = 0;
    if (!dP && !dR) continue;
    P[k] += dP;
    R[k] += dR;
    const e = buf.e,
      w = m * 4;
    e[w] = o;
    e[w + 1] = dP;
    e[w + 2] = dR;
    e[w + 3] = k;
    buf.t[m++] = ti;
  }
  buf.m = m;
}

function addOp(e, w, cP, cR, cRef, idx, st, REF) {
  for (let m = 0; m < e.length; m += 4) {
    const o = e[m];
    if (cRef[o] === 1e9) {
      cRef[o] = REF[e[m + 3]];
      idx[st.n++] = o;
    }
    cP[o] += e[m + 1] * w;
    cR[o] += e[m + 2] * w;
  }
}

function compose(W, data, A, B, fr, cP, cR, cRef, idx, n, looseQ) {
  if (A < 0) W.fill(0);
  else if (A === B) W.set(data.subarray(A, A + 1024), 0);
  else
    for (let o = 0; o < 1024; o++) {
      const wa = data[A + o],
        wb = data[B + o];
      if (wa === wb) {
        W[o] = wa;
        continue;
      }
      const ha = (wa << 16) >> 16,
        ca = (wa >>> 16) & 255,
        la = wa >>> 24;
      W[o] =
        ((Math.round(ha + (((wb << 16) >> 16) - ha) * fr) & 0xffff) |
          (Math.round(ca + (((wb >>> 16) & 255) - ca) * fr) << 16) |
          (Math.round(la + ((wb >>> 24) - la) * fr) << 24)) >>>
        0;
    }
  for (let m = 0; m < n; m++) {
    const o = idx[m],
      w = W[o],
      b = (w << 16) >> 16,
      p = cP[o];
    let h = b,
      c = (w >>> 16) & 255,
      l = w >>> 24,
      r = cR[o];
    if (p < 0 && p < h) {
      const q = (h - p) * 0.5 + c;
      c = q > 255 ? 255 : q;
      h = p;
    }
    if (r > 0) {
      const drop = cRef[o] - b;
      if (drop > 300) r *= drop > 1200 ? 0 : (1200 - drop) / 900;
      h += r;
      if (h > -100) {
        const lq = Math.min(looseQ, r * 1.2);
        if (lq > l) l = lq;
      }
    }
    h = Math.round(h);
    if (h > 32000) h = 32000;
    else if (h < -32000) h = -32000;
    W[o] = ((h & 0xffff) | (Math.round(c) << 16) | (Math.round(l) << 24)) >>> 0;
  }
}

function sameSnap(X, xo, W) {
  for (let o = 0; o < 1024; o++) if (X[xo + o] !== W[o]) return false;
  return true;
}

function bake(cache, tiles, REF, final, looseQ) {
  const { nx, tnx, tnz, tileOff, keyT, keyI, data } = cache,
    NT = tnx * tnz;
  let out = new Uint32Array(Math.ceil((data.length * 1.2) / 1024 + 256) * 1024),
    n = 1;
  out.set(data.subarray(0, 1024), 0);
  const remap = new Int32Array(data.length >> 10).fill(-1);
  remap[0] = 0;
  const room = () => {
    if ((n + 1) * 1024 > out.length) {
      const o2 = new Uint32Array(out.length + (512 << 10));
      o2.set(out);
      out = o2;
    }
    return n++ << 10;
  };
  const TO = new Uint32Array(NT + 1),
    KT = [],
    KI = [];
  const cP = new Float32Array(1024),
    cR = new Float32Array(1024),
    cRef = new Float32Array(1024).fill(1e9),
    idx = new Int32Array(1024),
    W = new Uint32Array(1024),
    st = { n: 0 };
  const wg = (o, t) => (t >= o.t1 ? 1 : (t - o.t0) / (o.t1 - o.t0));
  for (let ti = 0; ti < NT; ti++) {
    TO[ti] = KT.length;
    const a = tileOff[ti],
      b = tileOff[ti + 1],
      ops = tiles.get(ti);
    if (!ops) {
      for (let k = a; k < b; k++) {
        const s = keyI[k];
        if (remap[s] < 0) {
          const d = room();
          out.set(data.subarray(s << 10, (s + 1) << 10), d);
          remap[s] = n - 1;
        }
        KT.push(keyT[k]);
        KI.push(remap[s]);
      }
      continue;
    }
    const tl = [];
    for (let k = a; k < b; k++) tl.push(keyT[k]);
    if (!tl.length) tl.push(-100);
    const find = (t) => {
      let lo = 0,
        hi = tl.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (tl[m] < t) lo = m + 1;
        else hi = m;
      }
      return lo;
    };
    for (const o of ops) {
      if (o.t0 < -1e7) continue;
      let q = find(o.t0 - 1e-4);
      if (q < tl.length && tl[q] - o.t0 < 0.02) o.t0 = tl[q];
      else tl.splice(q, 0, o.t0);
      if (o.t1 < o.t0 + 0.07) o.t1 = Math.fround(o.t0 + 0.07);
      q = find(Math.max(o.t1 - 0.035, o.t0 + 0.05));
      if (q < tl.length && tl[q] - o.t1 < 0.04) o.t1 = tl[q];
      else tl.splice(find(o.t1), 0, o.t1);
    }
    ops.sort((p, q) => p.t0 - q.t0);
    for (let m = 0; m < st.n; m++) {
      const o = idx[m];
      cP[o] = 0;
      cR[o] = 0;
      cRef[o] = 1e9;
    }
    st.n = 0;
    let kk = a,
      ci = 0,
      prev = -1,
      held = false,
      lastA = -9,
      dirty = false;
    const live = [];
    for (let q = 0; q < tl.length; q++) {
      const t = tl[q];
      while (ci < ops.length && ops[ci].t0 < t) live.push(ops[ci++]);
      for (let m = live.length - 1; m >= 0; m--)
        if (live[m].t1 <= t) {
          dirty = true;
          addOp(live[m].e, 1, cP, cR, cRef, idx, st, REF);
          live.splice(m, 1);
        }
      for (const o of live) {
        addOp(o.e, wg(o, t), cP, cR, cRef, idx, st, REF);
        dirty = true;
      }
      let A = -1,
        B = -1,
        fr = 0;
      if (a < b) {
        while (kk + 1 < b && keyT[kk + 1] <= t) kk++;
        A = B = keyI[kk] << 10;
        if (kk + 1 < b && t > keyT[kk] && keyI[kk + 1] !== keyI[kk]) {
          B = keyI[kk + 1] << 10;
          fr = (t - keyT[kk]) / (keyT[kk + 1] - keyT[kk]);
        }
      }
      if (prev >= 0 && !dirty && A === B && A === lastA) {
        if (held) KT[KT.length - 1] = t;
        else {
          KT.push(t);
          KI.push(prev);
          held = true;
        }
        continue;
      }
      if (st.n === 0 && A === B && A >= 0) {
        const s = A >> 10;
        if (remap[s] < 0) {
          const d = room();
          out.set(data.subarray(A, A + 1024), d);
          remap[s] = n - 1;
        }
        if (prev === remap[s] && held) KT[KT.length - 1] = t;
        else {
          held = prev === remap[s];
          prev = remap[s];
          KT.push(t);
          KI.push(prev);
        }
        lastA = A;
        continue;
      }
      compose(W, data, A, B, fr, cP, cR, cRef, idx, st.n, looseQ);
      lastA = A === B && !live.length ? A : -9;
      dirty = false;
      for (const o of live) addOp(o.e, -wg(o, t), cP, cR, cRef, idx, st, REF);
      if (prev >= 0 && sameSnap(out, prev << 10, W)) {
        if (held) KT[KT.length - 1] = t;
        else {
          KT.push(t);
          KI.push(prev);
          held = true;
        }
      } else if (prev < 0 && A < 0 && st.n === 0) {
        prev = 0;
        KT.push(t);
        KI.push(0);
      } else {
        const d = room();
        out.set(W, d);
        prev = n - 1;
        KT.push(t);
        KI.push(prev);
        held = false;
      }
    }
    const i0 = (ti % tnx) * 32,
      j0 = ((ti / tnx) | 0) * 32;
    for (let m = 0; m < st.n; m++) {
      const o = idx[m];
      final[(j0 + (o >> 5)) * nx + i0 + (o & 31)] = hi16(out[(prev << 10) + o]) / Q;
    }
  }
  TO[NT] = KT.length;
  const D = out.slice(0, n << 10);
  return {
    ...cache,
    data: D,
    tileOff: TO,
    keyT: Float32Array.from(KT),
    keyI: Uint32Array.from(KI),
    final,
    stats: { ...cache.stats, snaps: n, keys: KT.length, bytes: D.byteLength },
  };
}
