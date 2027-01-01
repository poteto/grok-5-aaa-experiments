//
//
//

export const FSCOL = {
  fsCol: 1.0, //
  fsCarry: 0.15, //
  fsLift: 0.8, //
  fsLiftT: 0.45, //
  fsRise: 3.3, //
  fsMouth: 1.6, //
  fsOpen: 0.42, //
  fsOpenF: 0.3, //
  fsOpenT: 0.7, //
  fsClear: 0.5, //
  fsWave: 0.45, //
  fsStem: 1.25, //
  fsFull: 0.1, //
  fsBurst: 0.3, //
  fsLean: 0.8, //
  fsJoin: 0.8, //
};

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export const colOn = (P) => clamp(P.fShape) * clamp(P.fsCol);

//
export function colShape(S, P, KEYS) {
  const on = colOn(P),
    sl = S.slugs,
    N = sl.length,
    K = S.keys;
  if (!(on > 0) || N < 3) return;
  P.vEven *= P.fsJoin;
  P.vRoot = 0;
  P.vLink *= mix(1, 0.5, 1 - P.fsJoin);
  //
  const src = K.slice(0),
    kMax = S.ages.findIndex((a) => a > 2.2);
  for (let n = 0; n < N; n++) {
    const s = sl[n],
      fl = Math.hypot(s.fw[0], s.fw[2]) || 1,
      fx = s.fw[0] / fl,
      fz = s.fw[2] / fl;
    const w = on * s.work,
      fast = smooth(3.5, 7.0, s.spd);
    //
    let r1 = 0,
      ws = 0;
    const k1 = S.ages.findIndex((a) => a > 1.0);
    for (let j = Math.max(0, n - 8); j <= Math.min(N - 1, n + 8); j++) {
      r1 += src[(j * KEYS + k1) * 8 + 1] - sl[j].x0[1];
      ws++;
    }
    r1 /= ws;
    const lift =
      clamp(
        Math.max(
          P.fsLift * mix(0.1, 1, smooth(5, 7.2, s.spd)),
          (P.fsRise * mix(0.8, 1, fast) - r1) / (1 - Math.exp(-S.ages[k1] / P.fsLiftT)),
        ),
        0,
        1.6,
      ) * w;
    const carry = P.fsCarry * s.spd * w * mix(0.3, 1, smooth(5, 7.2, s.spd));
    for (let k = 1; k < KEYS; k++) {
      const a = S.ages[k],
        o = (n * KEYS + k) * 8;
      if (k < kMax) {
        const sm = w * (1 - smooth(0.8, 2.0, a));
        for (let c = 0; c < 3; c++) {
          let acc = 0,
            ww = 0;
          for (let j = -5; j <= 5; j++) {
            const m = clamp(n + j, 0, N - 1),
              g = 6 - Math.abs(j);
            acc += g * (src[(m * KEYS + k) * 8 + c] - sl[m].x0[c]);
            ww += g;
          }
          K[o + c] = mix(src[o + c], s.x0[c] + acc / ww, sm);
        }
      }
      const f = carry * (1 - Math.exp(-a / Math.max(P.fsCarry, 0.02)));
      K[o] += fx * f;
      K[o + 2] += fz * f;
      K[o + 1] += lift * (1 - Math.exp(-a / P.fsLiftT)) * (1 - 0.7 * smooth(0.9, 3.0, a));
    }
  }
}

//
//
export const colFloor = (P, back, w = 0) =>
  -0.3 +
  (P.fsClear + 0.3) * smooth(0.3, 4.5, back) +
  0.04 * Math.max(0, back - 6) -
  6 * smooth(16, 40, back) +
  P.fsWave *
    smooth(1, 4, back) *
    (0.6 * Math.sin(w * 0.9) + 0.45 * Math.sin(w * 2.1 + 1.3) + 0.25 * Math.sin(w * 3.7 + 0.4));
let airNow = 0;
//
const burst = (te) => {
  const u = te * 2.3 + 0.6 * Math.sin(te * 1.7) + 0.3 * Math.sin(te * 4.1 + 1),
    i = Math.floor(u),
    x = u - i;
  return (0.4 + 0.6 * hash(i)) * smooth(0, 0.25, x) * (1 - smooth(0.25, 1, x)) - 0.3;
};

//
let fullNow = 0,
  spdNow = 7;
export const colSpeed = (v) => {
  spdNow = v;
};
export function colStem(U, O, P, FV) {
  airNow = U[0] * U[4] + U[2] * U[6];
  fullNow = P.fsFull * (1 - (FV.mid || 0)) * smooth(5.5, 7.2, spdNow);
  const on = colOn(P) * (1 - FV.k);
  if (!(on > 0)) return;
  const m = P.bore * P.fsMouth;
  U[O + 3] = mix(U[O + 3], m, on);
  U[O + 1] = mix(U[O + 1], -0.05, on);
  let run = 0;
  for (let j = 1; j < 6; j++) {
    const i = O + j * 4;
    run += Math.hypot(U[i] - U[i - 4], U[i + 1] - U[i - 3], U[i + 2] - U[i - 2]);
    const r = (m + P.fsOpen * 0.8 * run) * P.fsStem;
    U[i + 3] = mix(U[i + 3], Math.max(r, U[i - 1]), on);
  }
}

//
export function colHead(rec, age, P, FV) {
  const on = colOn(P) * (1 - FV.k);
  if (!(on > 0)) return rec;
  rec[3] *= 1 + fullNow * on * smooth(0.4, 1.4, age) * (1 - smooth(3, 6, age));
  const fl = colFloor(P, rec[0], airNow + rec[0]),
    need = fl + 0.8 * rec[3] - rec[1];
  if (need > 0) {
    const g = on * smooth(0.1, 0.5, age);
    rec[1] += 0.6 * need * g;
    rec[3] -= 0.3 * Math.min(need, 0.8 * rec[3]) * g;
  }
  return rec;
}

//
const out6 = [0, 0, 0, 0, 0, 0];
export function colCluster(c, s, age, q, x, y, z, r, st, w, fr, P, rf) {
  const o = out6;
  o[0] = x;
  o[1] = y;
  o[2] = z;
  o[3] = r;
  o[4] = st;
  o[5] = w;
  const on = colOn(P);
  if (!(on > 0)) return o;
  const dx = q[0] - fr.o[0],
    dy = q[1] - fr.o[1],
    dz = q[2] - fr.o[2];
  const back = dx * fr.ax[0] + dz * fr.ax[2],
    run = Math.hypot(dx, dy, dz);
  const m = P.bore * P.fsMouth;
  //
  const fk = smooth(5.5, 7.2, s.spd),
    cone = m + P.fsOpen * (1 + P.fsOpenF * fk) * run,
    top = Math.max(rf * (1.4 + 0.15 * fk), m + 0.5);
  const rc = m + (top - m) * (1 - Math.exp(-(cone - m) / (top - m)));
  const T = P.fsOpenT * (1 - 0.2 * fk),
    hand = smooth(0.45 * T, 1.5 * T, age);
  let nr,
    nx = x,
    ny = y,
    nz = z;
  const bu = P.fsBurst * burst(c.t) * smooth(0.1, 0.5, age) * (1 - smooth(1.2, 2.2, age));
  if (c.small) {
    nr = rc * mix(1, c.size, 0.8 * smooth(0.05, 0.5, age)) * (1 + bu) * (1 - 0.4 * (1 - w));
    const os = rc * 0.7 * smooth(0.08, 0.6, age),
      lean = bu * rc * 0.8;
    nx = q[0] + (s.e1[0] * c.ac + s.e2[0] * c.al) * os + fr.ax[0] * lean;
    ny = q[1] + c.up * os + lean;
    nz = q[2] + (s.e1[2] * c.ac + s.e2[2] * c.al) * os + fr.ax[2] * lean;
    const ln = Math.max(0, nr - m) * P.fsLean * (1 - fk) * (1 - smooth(0.3, 1.2, age));
    nx -= s.e2[0] * ln;
    ny += 0.4 * ln;
    nz -= s.e2[2] * ln;
  } else {
    nr = mix(
      Math.min(r, rc * ((c.link ? 1.0 : 1.1) + 0.12 * fk)) * (1 + bu),
      c.link ? r * (1 + fullNow * smooth(0.4, 1.4, age)) : r,
      hand,
    );
    const k = 0.35 + 0.65 * hand;
    nx = mix(q[0], x, k);
    ny = mix(q[1], y, k);
    nz = mix(q[2], z, k);
    o[4] = mix(st, mix(1, st, hand), on);
  }
  //
  const b2 = (nx - fr.o[0]) * fr.ax[0] + (nz - fr.o[2]) * fr.ax[2];
  const fl = fr.o[1] + colFloor(P, Math.max(back, b2), nx * fr.ax[0] + nz * fr.ax[2]),
    need = fl + 0.95 * nr - ny;
  if (need > 0) {
    const g = smooth(0.08, 0.4, age);
    ny += 0.6 * need * g;
    nr -= 0.3 * Math.min(need, 0.8 * nr) * g;
  }
  o[0] = mix(x, nx, on);
  o[1] = mix(y, ny, on);
  o[2] = mix(z, nz, on);
  o[3] = mix(r, nr, on);
  return o;
}

//
//
export function colLobes(D, n, P, FV, t, fr, at, lower, S, cam, str, KMAX) {
  const on = colOn(P);
  if (!(on > 0) || !(str > 0)) return n;
  const [ox, oy, oz] = fr.o,
    ax = fr.ax[0],
    az = fr.ax[2];
  for (let i = 0; i < n; i++) {
    const k = i * 16,
      r = D[k + 3];
    const back = (D[k] - ox) * ax + (D[k + 2] - oz) * az;
    if (back > 40) continue;
    const g = on * smooth(0.6, 2.5, back),
      fl = oy + colFloor(P, back, D[k] * ax + D[k + 2] * az);
    const under = fl - (D[k + 1] - r);
    if (under > 0 && g > 0) {
      //
      const u = under * g;
      D[k + 1] += 0.6 * u * (0.75 + 0.5 * D[k + 12]);
      D[k + 3] = r * Math.max(0.6, 1 - (0.3 * u) / Math.max(r, 0.2));
    }
  }
  //
  const m = P.bore * P.fsMouth,
    q = [0, 0, 0, 0],
    N = S.slugs.length;
  const rate = 40,
    k0 = Math.floor(t * rate);
  let px = ox,
    py = oy,
    pz = oz,
    run = 0;
  const put = (x, y, z, r, seed, w, cx, cy, cz, R, nx, ny, nz, lv) => {
    if (n >= KMAX) return;
    const k = n++ * 16;
    D[k] = x;
    D[k + 1] = y;
    D[k + 2] = z;
    D[k + 3] = r;
    D[k + 4] = nx;
    D[k + 5] = ny;
    D[k + 6] = nz;
    D[k + 7] = w;
    D[k + 8] = cx;
    D[k + 9] = cy;
    D[k + 10] = cz;
    D[k + 11] = R;
    D[k + 12] = seed;
    D[k + 13] = lv;
    D[k + 14] = 0;
    D[k + 15] = lv ? -0.6 : -2;
  };
  const i0 = clamp(lower(t) - 1, 0, N - 1),
    work = S.slugs[i0].work * Math.min(1, str) * on;
  if (work < 0.05) return n;
  put(ox, oy - 0.06, oz, m * 0.9, 0.37, work, ox, oy + 0.3, oz, m * 1.6, 0, 1, 0, 0);
  for (let j = 0; j < 24; j++) {
    const id = k0 - j,
      te = id / rate,
      age = t - te;
    if (age > 0.6) break;
    const i = clamp(lower(te), 1, N - 1),
      s = S.slugs[i],
      s0 = S.slugs[i - 1];
    at(i, age, q);
    const f = clamp((te - s0.t) / Math.max(1e-3, s.t - s0.t));
    const x = q[0] + (s0.x0[0] - s.x0[0]) * (1 - f),
      y = q[1] + (s0.x0[1] - s.x0[1]) * (1 - f),
      z = q[2] + (s0.x0[2] - s.x0[2]) * (1 - f);
    run += Math.hypot(x - px, y - py, z - pz);
    px = x;
    py = y;
    pz = z;
    const fk = smooth(5.5, 7.2, s.spd),
      rf = (s.rFix || 1.8) * (1.4 + 0.15 * fk),
      cone = m + (rf - m) * (1 - Math.exp((-P.fsOpen * (1 + P.fsOpenF * fk) * run) / (rf - m)));
    const fade = 1 - smooth(0.3, 0.6, age),
      w = work;
    const R = cone * (0.55 + 0.45 * fade) * mix(0.6, 1, fade) * (1 + P.fsBurst * burst(te) * smooth(0.1, 0.5, age));
    const h1 = hash(id),
      h2 = hash(id + 71.3);
    put(x, y, z, R * 0.82, h1, w, x, y, z, R * 1.3, 0, 1, 0, 0);
    for (let b = 0; b < 3; b++) {
      const an = h2 * 6.283 + b * 2.094 + age * 2.0,
        el = (hash(id * 3 + b) - 0.4) * 1.2,
        ce = Math.cos(el);
      const nx = Math.cos(an) * ce,
        ny = Math.sin(el),
        nz = Math.sin(an) * ce,
        e = R * 0.55 * smooth(0, 0.12, age) + R * 0.2;
      put(
        x + nx * e,
        y + ny * e,
        z + nz * e,
        R * (0.42 + 0.2 * hash(id + b * 7.7)),
        hash(id + b),
        w,
        x,
        y,
        z,
        R * 1.3,
        nx,
        ny,
        nz,
        1,
      );
    }
  }
  return n;
}
