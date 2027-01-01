function prng(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sm = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function table(seed) {
  const R = prng(seed),
    T = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) T[i] = R();
  return T;
}
const N1 = table(11),
  N2 = table(29);
function vn(T, x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  let fx = x - xi,
    fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const x0 = xi & 255,
    x1 = (xi + 1) & 255,
    y0 = (yi & 255) << 8,
    y1 = ((yi + 1) & 255) << 8;
  const a = T[y0 + x0] + (T[y0 + x1] - T[y0 + x0]) * fx,
    b = T[y1 + x0] + (T[y1 + x1] - T[y1 + x0]) * fx;
  return a + (b - a) * fy;
}
function fb(T, x, y, o) {
  let s = 0,
    a = 0.5,
    t = 0;
  for (let i = 0; i < o; i++) {
    s += a * vn(T, x, y);
    t += a;
    const q = x;
    x = x * 1.6 - y * 1.2 + 17.3;
    y = q * 1.2 + y * 1.6 + 9.1;
    a *= 0.5;
  }
  return s / t;
}
const n = (x, y) => vn(N1, x, y),
  n2 = (x, y) => vn(N2, x, y);
n.f = (x, y, o) => fb(N1, x, y, o);
n2.f = (x, y, o) => fb(N2, x, y, o);

function wearField(wear) {
  const M = 128,
    A = new Float32Array(M * M),
    B = new Float32Array(M * M);
  if (wear && wear.length >= M * M) for (let i = 0; i < M * M; i++) A[i] = wear[i] / 255;
  const r = 6;
  for (let p = 0; p < 2; p++) {
    for (let y = 0; y < M; y++)
      for (let x = 0; x < M; x++) {
        let s = 0;
        for (let k = -r; k <= r; k++) s += A[y * M + Math.min(M - 1, Math.max(0, x + k))];
        B[y * M + x] = s / (2 * r + 1);
      }
    for (let y = 0; y < M; y++)
      for (let x = 0; x < M; x++) {
        let s = 0;
        for (let k = -r; k <= r; k++) s += B[Math.min(M - 1, Math.max(0, y + k)) * M + x];
        A[y * M + x] = s / (2 * r + 1);
      }
  }
  let mx = 0,
    cx = 0,
    cy = 0,
    cw = 0;
  for (let i = 0; i < M * M; i++) if (A[i] > mx) mx = A[i];
  const ok = mx > 0.01;
  for (let i = 0; i < M * M; i++) {
    A[i] = ok ? A[i] / mx : 0;
    const w = A[i] ** 4;
    cx += ((i % M) / M - 0.5) * 2 * w;
    cy += (((i / M) | 0) / M - 0.5) * 2 * w;
    cw += w;
  }
  const at = (x, y) => {
    if (!ok) return cl(1.2 - Math.hypot(x, y) * 1.2);
    const u = Math.min(126.99, Math.max(0, (x * 0.5 + 0.5) * M - 0.5)),
      v = Math.min(126.99, Math.max(0, (y * 0.5 + 0.5) * M - 0.5)),
      i = u | 0,
      j = v | 0,
      fx = u - i,
      fy = v - j,
      o = j * M + i;
    return (A[o] * (1 - fx) + A[o + 1] * fx) * (1 - fy) + (A[o + M] * (1 - fx) + A[o + M + 1] * fx) * fy;
  };
  return { at, c: cw > 0 ? [cx / cw, cy / cw] : [0, 0] };
}

const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const C = 256,
  TAU = 6.2832;

const L = (A, o, fx, fy) =>
  (A[o] * (1 - fx) + A[o + 1] * fx) * (1 - fy) + (A[o + C] * (1 - fx) + A[o + C + 1] * fx) * fy;

function base(S, lo, ccx, ccy, H, WORN, OIL, CHR, DRY, OH, TONE) {
  const LI = new Int32Array(S),
    LF = new Float64Array(S);
  for (let x = 0; x < S; x++) {
    const u = Math.min(C - 1.001, Math.max(0, ((x + 0.5) / S) * C - 0.5));
    LI[x] = u | 0;
    LF[x] = u - (u | 0);
  }
  const [l0, l1, l2, l3, l4] = lo;
  for (let y = 0; y < S; y++) {
    const Y = ((y + 0.5) / S) * 2 - 1,
      row = LI[y] * C,
      fy = LF[y];
    for (let x = 0; x < S; x++) {
      const X = ((x + 0.5) / S) * 2 - 1,
        r = Math.sqrt(X * X + Y * Y),
        o = y * S + x;
      if (r > 1.04) {
        CHR[o] = 0.8;
        continue;
      }
      const q = row + LI[x],
        fx = LF[x],
        a = L(l0, q, fx, fy),
        b = L(l1, q, fx, fy),
        c = L(l2, q, fx, fy),
        d = L(l3, q, fx, fy),
        w = L(l4, q, fx, fy);
      const f3 = n(X * 12 + 7, Y * 12 + 200),
        f4 = n2(X * 26 + 3, Y * 26 + 77),
        f1 = n(X * 55 + 100, Y * 55 + 100),
        f2 = n2(X * 120 + 50, Y * 120 + 50);
      const ang = (Math.atan2(Y, X) / TAU) * 256 + r * 24 + (a - 0.5) * 30;
      const rad = 0.5 + (n2(ang * 0.25, r * 3 + 60) * 0.6 + n(ang, r * 6 + 20) * 0.4 - 0.5) * sm(0.2, 0.5, r);
      const rc = Math.hypot((X - ccx - 0.04) * 0.95, (Y - ccy) * 0.95);
      WORN[o] = sm(0.88, 0.55, rc + (a - 0.5) * 0.35 + (b - 0.5) * 0.15 + (rad - 0.5) * 0.15 + (0.8 - w) * 0.2);
      const grit = f3 * 0.4 + f4 * 0.3 + f1 * 0.2 + f2 * 0.1;
      const cv = r + (a - 0.5) * 0.16 + (b - 0.5) * 0.08 + (grit - 0.5) * 0.06 + (rad - 0.5) * 0.06 - (w - 0.5) * 0.06;
      const crust = Math.max(sm(0.82, 0.97, cv + (f1 - 0.5) * 0.02), sm(0.95, 0.98, r));
      CHR[o] = crust * cl(0.6 + 1.2 * (grit - 0.5) + (cv - 0.91) * 1.5);
      H[o] = crust * (0.5 + 2.4 * grit) + (b - 0.5) * 1.0;
      TONE[o] = cl((d - 0.5) * 2.4 + 0.5 + (b - 0.5) * 0.5 + (rad - 0.5) * 0.3);
      const ov = (1 - r) * 1.0 + w * 0.25 + (c - 0.5) * 0.5 + (rad - 0.5) * 0.15;
      OIL[o] = sm(0.42, 0.7, ov);
      OH[o] = (c - 0.5) * 12 + (b - 0.5) * 4 + (rad - 0.5) * 0.8;
      DRY[o] = sm(0.45, 1.0, r + (d - 0.5) * 0.4);
    }
  }
}

function dimples(S, k1, rr, R, H, OH) {
  const px = (x) => (x * 0.5 + 0.5) * S;
  for (let k = 0; k < 120; k++) {
    const r = Math.sqrt(R()) * 0.95,
      a = R() * TAU,
      cx = px(r * Math.cos(a)),
      cy = px(r * Math.sin(a)),
      rad = S * rr(0.05, 0.08),
      dep = rr(1.5, 3) * k1;
    for (let y = Math.max(0, (cy - rad) | 0); y < Math.min(S, cy + rad); y++)
      for (let x = Math.max(0, (cx - rad) | 0); x < Math.min(S, cx + rad); x++) {
        const d = ((x - cx) ** 2 + (y - cy) ** 2) / (rad * rad);
        if (d < 1) {
          const q = dep * (1 - d) * (1 - d);
          H[y * S + x] -= q;
          OH[y * S + x] -= q * 0.4;
        }
      }
  }
}

function hammer(S, k1, H, OH, CHR, TONE, WORN) {
  const N = S * S,
    px = (x) => (x * 0.5 + 0.5) * S;
  const HM = new Float32Array(N),
    R2 = prng(911),
    r2 = (a, b) => a + (b - a) * R2();
  let ring = 0.06,
    turn = 0;
  while (ring < 1.0) {
    const pitch = r2(0.09, 0.13),
      n = Math.max(5, Math.round((TAU * ring) / pitch));
    turn += r2(0, 1);
    for (let k = 0; k < n; k++) {
      const a = ((k + r2(-0.45, 0.45)) / n) * TAU + turn,
        r = ring + r2(-0.04, 0.04),
        cx = px(r * Math.cos(a)),
        cy = px(r * Math.sin(a));
      const rad = S * 0.5 * r2(0.06, 0.11),
        el = r2(1.0, 1.5),
        dep =
          r2(1.2, 4.0) *
          k1 *
          (0.5 + 0.5 * sm(0.1, 0.6, r)) *
          (0.4 + 1.2 * n2(r * Math.cos(a) * 2 + 31, r * Math.sin(a) * 2 + 17)),
        ca = Math.cos(a + 1.57),
        sa = Math.sin(a + 1.57),
        B = rad * el;
      for (let y = Math.max(0, (cy - B) | 0); y < Math.min(S, cy + B); y++)
        for (let x = Math.max(0, (cx - B) | 0); x < Math.min(S, cx + B); x++) {
          const dx = x - cx,
            dy = y - cy,
            u = (dx * ca + dy * sa) / el,
            v = -dx * sa + dy * ca,
            d = (u * u + v * v) / (rad * rad);
          if (d >= 1) continue;
          const o = y * S + x,
            q = -dep * (1 - d);
          HM[o] = Math.min(HM[o], q);
        }
    }
    ring += pitch * 0.8;
  }
  const T2 = new Float32Array(N),
    w = Math.max(1, Math.round(6 * k1));
  for (let y = 0; y < S; y++) {
    let acc = 0;
    for (let x = -w; x <= w; x++) acc += HM[y * S + Math.min(S - 1, Math.max(0, x))];
    for (let x = 0; x < S; x++) {
      T2[y * S + x] = acc / (2 * w + 1);
      acc += HM[y * S + Math.min(S - 1, x + w + 1)] - HM[y * S + Math.max(0, x - w)];
    }
  }
  for (let x = 0; x < S; x++) {
    let acc = 0;
    for (let y = -w; y <= w; y++) acc += T2[Math.min(S - 1, Math.max(0, y)) * S + x];
    for (let y = 0; y < S; y++) {
      HM[y * S + x] = acc / (2 * w + 1);
      acc += T2[Math.min(S - 1, y + w + 1) * S + x] - T2[Math.max(0, y - w) * S + x];
    }
  }
  let mean = 0;
  for (let i = 0; i < N; i++) mean += HM[i];
  mean /= N;
  for (let i = 0; i < N; i++) {
    const h = (HM[i] - mean) * (1 - 0.6 * CHR[i]);
    H[i] += h * 1.3;
    OH[i] += h * 1.2;
    TONE[i] = cl(TONE[i] - (h / k1) * 0.06);
    WORN[i] = cl(WORN[i] + (h / k1) * 0.04);
  }
}

function compose(S, k1, H, WORN, SCR, SAU, OIL, CHR, DRY, OH, TONE, FLK) {
  const N = S * S;
  const T = new Uint8Array(N * 4),
    Wm = new Uint8Array(N * 4),
    Xm = new Uint8Array(N * 4);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const o = y * S + x,
        r = Math.hypot((x + 0.5) / S - 0.5, (y + 0.5) / S - 0.5) * 2;
      SAU[o] *= (1 - SCR[o] * 0.5) * (1 - sm(0.9, 0.98, r)) * (1 - 0.55 * sm(0.3, 0.9, CHR[o]));
      OIL[o] *= (1 - sm(0.88, 0.96, r)) * (1 - sm(0.2, 0.7, CHR[o]));
      H[o] += SAU[o] * (0.3 + DRY[o]) * 0.6 - SCR[o] * 0.4 + FLK[o] * 0.4;
      OH[o] += OIL[o] * 0.4;
    }
  const g1 = 0.3 / k1,
    g2 = 0.28 / k1;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const o = y * S + x,
        q = o * 4,
        l = x > 0 ? o - 1 : o,
        r = x < S - 1 ? o + 1 : o,
        t = y > 0 ? o - S : o,
        b = y < S - 1 ? o + S : o;
      const l3 = x > 2 ? o - 3 : o,
        r3 = x < S - 3 ? o + 3 : o,
        t3 = y > 2 ? o - 3 * S : o,
        b3 = y < S - 3 ? o + 3 * S : o;
      T[q] = u8(0.5 - (H[r] - H[l] + (H[r3] - H[l3]) * 0.35) * g1);
      T[q + 1] = u8(0.5 - (H[b] - H[t] + (H[b3] - H[t3]) * 0.35) * g1);
      T[q + 2] = u8(WORN[o] * (1 - sm(0.1, 0.6, CHR[o])));
      T[q + 3] = u8(SCR[o]);
      Wm[q] = u8(SAU[o]);
      Wm[q + 1] = u8(OIL[o]);
      Wm[q + 2] = u8(CHR[o]);
      Wm[q + 3] = u8(DRY[o]);
      Xm[q] = u8(0.5 - (OH[r3] - OH[l3]) * g2);
      Xm[q + 1] = u8(0.5 - (OH[b3] - OH[t3]) * g2);
      Xm[q + 2] = u8(TONE[o]);
      Xm[q + 3] = u8(FLK[o]);
    }
  return [T, Wm, Xm];
}

let cache = null;
export function steelMaps(food, S = 1024) {
  if (cache && cache.food === food) return cache;
  const R = prng(2024),
    rr = (a, b) => a + (b - a) * R(),
    W = wearField(food && food.wear);
  const N = S * S,
    F = () => new Float32Array(N),
    H = F(),
    WORN = F(),
    SCR = F(),
    SAU = F(),
    OIL = F(),
    CHR = F(),
    DRY = F(),
    OH = F(),
    TONE = F(),
    FLK = F();
  const px = (x) => (x * 0.5 + 0.5) * S,
    k1 = S / 1024;
  const ccx = Math.max(-0.1, Math.min(0.1, W.c[0])),
    ccy = Math.max(-0.1, Math.min(0.1, W.c[1]));
  const facing = (spread = 1.9) => (R() < 0.6 ? rr(-spread, spread) : R() * TAU);
  const lo = [0, 1, 2, 3, 4].map(() => new Float32Array(C * C));
  for (let j = 0; j < C; j++)
    for (let i = 0; i < C; i++) {
      const x = ((i + 0.5) / C) * 2 - 1,
        y = ((j + 0.5) / C) * 2 - 1,
        o = j * C + i;
      const wx = x + (n(x * 2 + 5, y * 2) - 0.5) * 0.35,
        wy = y + (n(x * 2 + 40, y * 2 + 9) - 0.5) * 0.35;
      lo[0][o] = n.f(wx * 2.4, wy * 2.4, 4);
      lo[1][o] = n2.f(wx * 6, wy * 6, 4);
      lo[2][o] = n.f(x * 3.5 + 70, y * 3 + 30, 3);
      lo[3][o] = n2.f(wx * 3 + 90, wy * 3, 4);
      lo[4][o] = W.at(x, y);
    }
  base(S, lo, ccx, ccy, H, WORN, OIL, CHR, DRY, OH, TONE);
  dimples(S, k1, rr, R, H, OH);
  hammer(S, k1, H, OH, CHR, TONE, WORN);
  const line = (x0, y0, x1, y1, bend) => {
    const dx = x1 - x0,
      dy = y1 - y0;
    return (t) => {
      const b = Math.sin(t * Math.PI) * bend;
      return [x0 + dx * t - dy * b, y0 + dy * t + dx * b];
    };
  };
  const arc =
    (cx, cy, rad, a0, a1, grow = 0) =>
    (t) => {
      const a = a0 + (a1 - a0) * t,
        r = rad + grow * t;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    };
  const pol = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
  const stamp = new Float32Array(N);
  const brush = (path, len, wid, o) => {
    const steps = Math.ceil(len * S * 0.5 * 1.5),
      hw = wid * S * 0.25,
      seed = R() * 200,
      lane = (o.lane || 7) * k1,
      touched = [];
    const side = R() < 0.5 ? 1 : -1,
      bead = o.bead || 0;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps,
        p = path(t),
        q = path(t + 0.01);
      let tx = q[0] - p[0],
        ty = q[1] - p[1];
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const cx = px(p[0]),
        cy = px(p[1]),
        along = t * len;
      const wdt = hw * (0.8 + 0.2 * sm(0, 0.15, t)) * (1 - 0.2 * t * t) * (0.75 + 0.5 * n(seed, along * 9));
      const fill = (1 - t) * 0.35 + (o.fill || 0),
        fade = 1 - 0.4 * t;
      for (let k = -wdt; k <= wdt; k += 0.65) {
        const x = (cx - ty * k) | 0,
          y = (cy + tx * k) | 0;
        if (x < 0 || y < 0 || x >= S || y >= S) continue;
        const id = y * S + x,
          e = k / wdt,
          ae = Math.abs(e),
          u = k / lane,
          was = stamp[id];
        if (fade <= was) continue;
        const brk = n2(seed + u * 0.8 + 90, along * 16 + seed);
        const reach = Math.min(1.0, 0.93 - ae * ae * 0.25 + (n(seed + u * 0.6, 77) - 0.5) * 0.5);
        const env =
          sm(reach, reach - 0.5, t) * sm(0, 0.12 + ae * ae * 0.1 + brk * 0.1, t) * sm(1.0, 0.4, ae + (brk - 0.5) * 0.3);
        if (env <= 0.01 || env * fade <= was) continue;
        const uw = u + (n(seed + 50, along * 4 + u * 0.1) - 0.5) * 1.5;
        const fing = n(seed + uw * 0.7, along * 2.5 + seed) * 0.6 + n2(seed + uw * 1.8, along * 5) * 0.4;
        let v = sm(0.3, 0.9, (fing - 0.5) * 1.3 + 0.55 + (brk - 0.5) * 0.3 + fill - 0.05);
        v =
          v * (0.55 + 0.45 * sm(0.3, 0.7, n2(seed + uw * 1.3 + 30, along * 4))) +
          bead * sm(0.55, 0.8, e * side) * sm(0.35, 0.6, brk + 0.1);
        v = cl(v) * env * fade;
        if (v > was) {
          if (stamp[id] === 0) touched.push(id);
          stamp[id] = v;
        }
      }
    }
    for (const id of touched) {
      const v = stamp[id];
      stamp[id] = 0;
      if (o.wipe) {
        SAU[id] *= 1 - v * o.wipe;
        WORN[id] = Math.min(1, WORN[id] + v * (o.wear || 0));
      }
      if (o.sauce) {
        const q = v * o.sauce * (0.9 + 0.2 * n((id % S) * 0.08, ((id / S) | 0) * 0.08));
        if (q > SAU[id] * 0.8) {
          DRY[id] = o.dry + (DRY[id] - 0.5) * 0.3;
        }
        SAU[id] = Math.min(1, Math.max(SAU[id], q) + Math.min(SAU[id], q) * 0.15);
      }
      if (o.oil) OIL[id] = Math.max(OIL[id], cl(v * 1.5) * o.oil * 0.8);
      OH[id] += v * (o.relief ?? 0.7) * 0.3;
    }
  };
  const drag = (a, r0, r1, sw, bend, wid, o) => {
    const p0 = pol(a, r0),
      p1 = pol(a + sw, r1);
    brush(line(p0[0], p0[1], p1[0], p1[1], bend), Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), wid, o);
  };
  const sweep = (mid, sw, rad, grow, wid, o) => {
    const off = pol(mid + Math.PI + rr(-0.8, 0.8), rr(0.1, 0.3)),
      R0 = rad + Math.hypot(off[0], off[1]) * 0.9;
    brush(arc(off[0], off[1], R0, mid - sw / 2, mid + sw / 2, grow), Math.abs(sw) * R0, wid, o);
  };
  for (const a of [-2.0, -0.9, 1.3, 2.3, 3.4])
    drag(a + rr(-0.15, 0.15), rr(0.55, 0.62), rr(0.93, 0.98), rr(0.5, 0.8), rr(0.1, 0.3), rr(0.24, 0.34), {
      sauce: rr(0.45, 0.6),
      dry: rr(0.75, 0.95),
      oil: 0.15,
      lane: 14,
      relief: 0.3,
    });
  [
    [-1.0, 1.1, 0.74, 0.14],
    [0.5, 1.1, 0.74, 0.12],
    [2.6, 0.9, 0.74, 0.1],
  ].forEach(([m, sw, rad, g]) =>
    sweep(m + rr(-0.08, 0.08), sw, rad, g, rr(0.15, 0.19), {
      sauce: 1,
      dry: 0.25,
      oil: 0.8,
      lane: 10,
      bead: 0.2,
      fill: 0.05,
    }),
  );
  for (const m of [-0.3]) sweep(m, 0.7, 0.64, 0.08, 0.14, { wipe: 0.7, oil: 1, wear: 0.25, lane: 14, fill: 0.3 });
  for (const a of [-1.6, -0.45, 0.8, 2.9])
    drag(a + rr(-0.1, 0.1), rr(0.52, 0.58), rr(0.92, 0.97), rr(0.6, 0.9), rr(0.15, 0.3), rr(0.18, 0.24), {
      sauce: 1,
      dry: rr(0.05, 0.2),
      oil: 0.7,
      lane: 11,
      bead: 0.15,
      fill: 0.05,
    });
  for (const a of [-1.3, -0.2, 0.9, 3.0])
    drag(a, 0.55, 0.95, 0.6, 0.25, 0.36, { oil: 1, lane: 24, fill: 0.6, relief: 0.2 });
  const scratch = (path, len, k, w) => {
    const steps = Math.ceil(len * S * 0.5);
    const ph = R() * 50;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps,
        p = path(t),
        cx = px(p[0]),
        cy = px(p[1]),
        f = k * Math.sqrt(Math.sin(t * Math.PI)) * (0.5 + 0.8 * n(ph, t * 8));
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const x = Math.round(cx) + dx,
            y = Math.round(cy) + dy;
          if (x < 0 || y < 0 || x >= S || y >= S) continue;
          const c = cl(1.2 - Math.hypot(x - cx, y - cy) / w) * f,
            o = y * S + x;
          if (c > SCR[o]) SCR[o] = c;
        }
    }
  };
  for (let g = 0; g < 9; g++) {
    const m = 3 + ((R() * 5) | 0),
      sp = rr(0.008, 0.02),
      mid = facing(2.2);
    if (g % 4 !== 3) {
      const sw = rr(0.45, 0.8),
        rad = rr(0.35, 0.8),
        off = pol(mid + rr(-1.5, 1.5), rr(0.05, 0.25));
      let q = 0;
      for (let i = 0; i < m; i++) {
        q += sp * rr(0.5, 1.8);
        const a = mid - sw / 2 + rr(0, 0.15),
          s2 = sw * rr(0.4, 1);
        scratch(arc(off[0], off[1], rad + q, a, a + s2), s2 * rad, rr(0.35, 1), 1.8 * k1);
      }
    } else {
      const p0 = pol(mid, rr(0.3, 0.5)),
        p1 = pol(mid + rr(0.3, 0.7), rr(0.75, 0.92)),
        b = rr(-0.3, 0.3);
      for (let i = 0; i < m; i++) {
        const l = rr(0.5, 1),
          ox = -Math.sin(mid) * i * sp,
          oy = Math.cos(mid) * i * sp;
        scratch(
          line(p0[0] + ox, p0[1] + oy, p0[0] + ox + (p1[0] - p0[0]) * l, p0[1] + oy + (p1[1] - p0[1]) * l, b),
          0.45 * l,
          rr(0.35, 1),
          1.8 * k1,
        );
      }
    }
  }
  const splat = (A, cx, cy, rad, k, ang, el, mode) => {
    const ca = Math.cos(ang),
      sa = Math.sin(ang),
      B = Math.ceil(rad * el * 1.3) + 1;
    for (let dy = -B; dy <= B; dy++)
      for (let dx = -B; dx <= B; dx++) {
        const x = (cx | 0) + dx,
          y = (cy | 0) + dy;
        if (x < 0 || y < 0 || x >= S || y >= S) continue;
        const u = (dx * ca + dy * sa) / el,
          v = -dx * sa + dy * ca;
        let d = Math.sqrt(u * u + v * v) / rad;
        if (d > 1.4) continue;
        d += (n(x * 0.45, y * 0.45) - 0.5) * 0.5;
        if (d > 1) continue;
        const o = y * S + x,
          c = k * sm(1, 0.65, d) * (mode === 1 ? 0.6 + 0.4 * sm(0.3, 0.75, d) : 1);
        if (c > A[o]) A[o] = c;
      }
  };
  for (let g = 0; g < 14; g++) {
    const a = facing(2.3),
      r = rr(0.62, 0.88),
      m = 3 + ((R() * 5) | 0),
      sp = rr(0.05, 0.1),
      c0 = pol(a, r);
    for (let i = 0; i < m; i++) {
      const X = c0[0] + (R() + R() - 1) * sp,
        Y = c0[1] + (R() + R() - 1) * sp;
      if (Math.hypot(X, Y) > 0.95) continue;
      const ang = Math.atan2(Y, X) + 0.5 + rr(-0.3, 0.3),
        rad = (2 + 4 * R() ** 2) * k1;
      if (g % 2) splat(SAU, px(X), px(Y), rad * 1.3, rr(0.6, 1), ang, rr(1.5, 3), 1);
      else if (i < 3) splat(FLK, px(X), px(Y), rad * 0.9, rr(0.5, 1), ang, rr(1.3, 2.4), 0);
    }
  }
  const [T, Wm, Xm] = compose(S, k1, H, WORN, SCR, SAU, OIL, CHR, DRY, OH, TONE, FLK);
  cache = { food, size: S, tex: { size: S, data: T }, wear: { size: S, data: Wm }, extra: { size: S, data: Xm } };
  return cache;
}
