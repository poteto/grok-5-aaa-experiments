import {
  Rng,
  noise,
  clamp,
  sat,
  mix,
  sstep,
  TAU,
  Out,
  SK,
  emitLimb,
  limbCost,
  traceLight,
  h01,
  Near,
} from './grow-core.js';

const HABIT = {
  corymb: {
    tipK: 0.6,
    cone: 1.1,
    fork: 0.75,
    bend: 1.2,
    nubs: 0.35,
    flat: 1,
    rough: 0.12,
    minR: 0.0085,
    taper: 2.6,
    own: 0.6,
    tuft: true,
  },
  branch: {
    tipK: 0.5,
    cone: 1.3,
    fork: 0.9,
    bend: 0.6,
    nubs: 1.4,
    flat: 1,
    rough: 0.1,
    minR: 0.007,
    taper: 4,
    own: 0.65,
  },
  hispid: {
    tipK: 0.45,
    cone: 1.3,
    fork: 1.15,
    bend: 0.3,
    nubs: 4.5,
    flat: 1,
    rough: 0.1,
    minR: 0.005,
    taper: 4,
    own: 0.6,
  },
  bush: {
    tipK: 0.82,
    cone: 0.85,
    fork: 0.6,
    bend: 0.7,
    nubs: 1.0,
    flat: 1.3,
    rough: 0.2,
    minR: 0.009,
    taper: 2,
    own: 0.6,
    dich: true,
  },
  column: {
    tipK: 0.8,
    cone: 0.95,
    fork: 0.6,
    bend: 0.6,
    nubs: 0.3,
    flat: 1,
    rough: 0.08,
    minR: 0.012,
    taper: 3,
    own: 0.7,
  },
  knob: { tipK: 0.8, cone: 0.9, fork: 0.7, bend: 0.5, nubs: 0, flat: 1, rough: 0.08, minR: 0.009, taper: 3, own: 0.5 },
};

const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  v[0] /= l;
  v[1] /= l;
  v[2] /= l;
  return v;
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const perp = (t) => norm(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));

function spline(C, n, u, out) {
  const f = clamp(u, 0, 1) * (n - 1),
    i = Math.min(n - 2, f | 0),
    t = f - i;
  const a = Math.max(0, i - 1) * 3,
    b = i * 3,
    c = b + 3,
    d = Math.min(n - 1, i + 2) * 3;
  for (let k = 0; k < 3; k++) {
    const p0 = C[a + k],
      p1 = C[b + k],
      p2 = C[c + k],
      p3 = C[d + k];
    out[k] = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  }
  return out;
}

export function growSkeleton(col, sv, tubes, o = {}) {
  const { U, S, H } = sv.M,
    rng = new Rng((col.seed | 0) * 7 + col.id * 131 + 17);
  const H0 = o.habit || HABIT[col.form] || HABIT.corymb;
  const scale = o.scale || 1;
  const minR = H0.minR * scale * (o.thick || 1);
  const up = o.up || [0, 1, 0];
  const limbs = [];
  const kin = new Rng(((col.plan && col.plan[12]) || col.id) * 31 + 5);
  const tipK = H0.tipK * kin.range(0.85, 1.2),
    forkA = H0.fork * kin.range(0.85, 1.15),
    bushy0 = kin.range(0.8, 1.25) * (o.bushy || 1);
  const ph = rng.range(0, 90);
  const want = o.perLimb || 60;
  const detail = clamp(want / 110, 0.15, 1.6);
  const cell = Math.max(0.02, minR * 3.2),
    occ = new Map();
  const key = (x, y, z) =>
    ((Math.floor(x / cell) + 2048) * 4096 + Math.floor(y / cell) + 2048) * 4096 + Math.floor(z / cell) + 2048;
  const mark = (x, y, z, w = 1) => {
    const k = key(x, y, z);
    occ.set(k, (occ.get(k) || 0) + w);
  };
  const crowd = (x, y, z) => occ.get(key(x, y, z)) || 0;
  for (const t of tubes) mark(t.tip[0], t.tip[1], t.tip[2], 1);
  const tmp = [0, 0, 0];
  for (const t of tubes) {
    const nr = t.rings,
      C = t.C,
      wk = t.wk,
      bushy = bushy0 * (t.bushy ?? 1);
    const va = t.src[0],
      vb = t.tipV;
    const A = {
      ao0: U[va * 32 + 20] / 255,
      ao1: U[vb * 32 + 20] / 255,
      tip: U[vb * 32 + 21] / 255,
      dead: U[va * 32 + 22] / 255,
      dead1: U[vb * 32 + 22] / 255,
      tone: U[vb * 32 + 23] / 255,
      y0: U[va * 32 + 31] / 255,
      y1: U[vb * 32 + 31] / 255,
    };
    const n = nr + (t.cap ? 1 : 0),
      Q = new Float32Array(n * 3),
      RR = new Float32Array(n);
    for (let k = 0; k < nr; k++) {
      Q[k * 3] = C[k * 4];
      Q[k * 3 + 1] = C[k * 4 + 1];
      Q[k * 3 + 2] = C[k * 4 + 2];
      RR[k] = C[k * 4 + 3] * wk;
    }
    if (t.cap) {
      Q[nr * 3] = t.tip[0];
      Q[nr * 3 + 1] = t.tip[1];
      Q[nr * 3 + 2] = t.tip[2];
      RR[nr] = RR[nr - 1] * 0.6;
    }
    if (n < 2 || t.len < 0.004) continue;
    const e = (n - 1) * 3;
    const dir = norm([Q[e] - Q[0], Q[e + 1] - Q[1], Q[e + 2] - Q[2]]);
    let rAvg = 0;
    for (let k = 0; k < nr; k++) rAvg += RR[k];
    rAvg /= nr;
    if (nr === 1) rAvg = RR[0] * 0.6;
    const rBody = Math.max(rAvg, RR[0] * 0.8);
    const dead = A.dead1 > 0.5 || A.y1 < 0.05;
    const broken = t.cap && t.capLen < C[nr * 4 - 1] * 0.2 && nr > 1;
    const len = t.len;
    const short = len < 0.22 * Math.max(1, scale * 0.8) && nr <= 5;
    let k = 1;
    if (!dead && !broken && t.cap && !t.extra) {
      const ratio = rBody / (minR * 1.25);
      if (short) k = clamp(Math.round(ratio * ratio * 1.1 * bushy * Math.min(1.2, detail + 0.3) + rng.sym(0.6)), 1, 5);
      if (o.maxK) k = Math.min(k, o.maxK);
      if (t.bushy !== undefined && t.bushy < 0.3) k = 1;
    }
    const rNew =
      k > 1 ? Math.max(minR, rBody * Math.max(0.58, Math.pow(k, -0.33)) * (o.cover || 1)) : rBody * (o.cover || 1);
    const b1 = perp(dir),
      b2 = cross(dir, b1);
    const qx = S[vb * 32 + 24] / 127,
      qy = S[vb * 32 + 25] / 127,
      qz = S[vb * 32 + 26] / 127;
    const uw = H0.tuft ? 0.5 : 0.35;
    const seek = norm([
      dir[0] * 1.0 + up[0] * uw + qx * 0.3,
      dir[1] * 1.0 + up[1] * uw + qy * 0.3,
      dir[2] * 1.0 + up[2] * uw + qz * 0.3,
    ]);
    const srcAt = (u) => t.src[Math.min(nr - 1, Math.round(u * (nr - 1)))];
    const zone = noise(Q[0] * 7 + ph, Q[1] * 7, Q[2] * 7);
    const m = short ? 5 : clamp(Math.ceil(len / Math.max(0.025, rBody * 2.2)) + 1, 4, 40);
    const P = new Float32Array(m * 3),
      R = new Float32Array(m);
    const bow = short ? rng.range(0.04, 0.16) * len : 0,
      ba = rng.range(0, TAU);
    const tk = tipK * rng.range(0.85, 1.15),
      cone = broken ? 0.12 : H0.cone * rng.range(0.85, 1.2);
    const rTip = broken ? rNew * 0.9 : rNew * tk;
    const uEnd = t.cap ? clamp(1 - (rTip * cone) / len, 0.5, 1) : 1;
    const stretch = short && k > 1 ? 1 + rng.range(-0.05, 0.08) : 1;
    const root = short && o.root ? o.root : 0;
    for (let i = 0; i < m; i++) {
      const u = (i / (m - 1)) * uEnd;
      spline(Q, n, u, tmp);
      const w = Math.sin(Math.PI * u) * bow;
      const turn = short && H0.tuft && t.cap ? 0.35 * u * u * len : 0;
      for (let a = 0; a < 3; a++)
        P[i * 3 + a] =
          Q[a] +
          (tmp[a] - Q[a]) * stretch +
          (b1[a] * Math.cos(ba) + b2[a] * Math.sin(ba)) * w +
          (seek[a] - dir[a]) * turn -
          dir[a] * root * Math.max(0, 1 - u * 3);
      const back = (uEnd - u) * len;
      let rb;
      if (short || nr < 3) rb = rNew * mix(k > 1 ? 1.3 : 1.15, 1.0, sat(u * 1.6));
      else {
        const f = u * (n - 1),
          j = Math.min(nr - 1, f | 0),
          j2 = Math.min(nr - 1, j + 1);
        rb = mix(RR[j], RR[j2], sat(f - j)) * (rNew / rBody);
        rb = Math.max(rb, rTip);
      }
      const g = t.cap && !broken ? Math.pow(1 - Math.exp(-back / (rNew * H0.taper)), 0.6) : 1;
      R[i] = mix(rTip, Math.max(rb, rTip), g) * (1 + 0.06 * Math.sin(i * 1.7 + ba * 3));
    }
    const main = {
      P,
      R,
      n: m,
      r: rNew,
      len: len * uEnd,
      cone,
      cap: t.cap,
      A,
      srcAt,
      order: 0,
      rank: t.extra ? 0.5 : 0,
      extra: !!t.extra,
      tw: ba,
      flat: H0.flat,
      rough: H0.rough,
      u0: 0,
      u1: 1,
      seed: (rng.next() * 1e6) | 0,
      side: null,
      own: t.own,
    };
    limbs.push(main);
    if (dead || broken || !t.cap) continue;
    const child = (u, ang, L, r, tilt, bend, order, rank, parent = main) => {
      spline(parent.P, parent.n, u, tmp);
      const x0 = tmp[0],
        y0 = tmp[1],
        z0 = tmp[2];
      const i0 = Math.min(parent.n - 2, (u * (parent.n - 1)) | 0) * 3;
      const pd = norm([
        parent.P[i0 + 3] - parent.P[i0],
        parent.P[i0 + 4] - parent.P[i0 + 1],
        parent.P[i0 + 5] - parent.P[i0 + 2],
      ]);
      const c1 = perp(pd),
        c2 = cross(pd, c1),
        ca = Math.cos(ang),
        sa = Math.sin(ang);
      const sd = [c1[0] * ca + c2[0] * sa, c1[1] * ca + c2[1] * sa, c1[2] * ca + c2[2] * sa];
      const ct = Math.cos(tilt),
        st = Math.sin(tilt);
      let d = norm([pd[0] * ct + sd[0] * st, pd[1] * ct + sd[1] * st, pd[2] * ct + sd[2] * st]);
      const rt = r * tk * rng.range(0.9, 1.15),
        cn = H0.cone * rng.range(0.85, 1.2);
      const body = Math.max(r * 0.8, L - rt * cn),
        mm = 4,
        CP = new Float32Array(12),
        CR = new Float32Array(4);
      let x = x0,
        y = y0,
        z = z0;
      const sp = H0.tuft ? 0.14 : 0.25,
        jt = H0.tuft ? 0.12 : 0.2;
      const goal = norm([
        seek[0] + sd[0] * sp + rng.sym(jt),
        seek[1] + sd[1] * sp + rng.sym(jt),
        seek[2] + sd[2] * sp + rng.sym(jt),
      ]);
      for (let i = 0; i < mm; i++) {
        CP[i * 3] = x;
        CP[i * 3 + 1] = y;
        CP[i * 3 + 2] = z;
        const back = body * (1 - i / (mm - 1));
        CR[i] = mix(rt, r * (i === 0 ? 1.25 : 1), Math.pow(1 - Math.exp(-back / (r * H0.taper * 0.8)), 0.6));
        const stp = body / (mm - 1);
        x += d[0] * stp;
        y += d[1] * stp;
        z += d[2] * stp;
        const w = Math.min(0.85, bend * (i === 0 ? 0.55 : 0.45));
        d = norm([mix(d[0], goal[0], w), mix(d[1], goal[1], w), mix(d[2], goal[2], w)]);
      }
      const c = {
        P: CP,
        R: CR,
        n: mm,
        r,
        len: body,
        cone: cn,
        cap: true,
        A,
        srcAt,
        order,
        rank,
        tw: ang,
        flat: H0.flat,
        rough: H0.rough * 0.8,
        u0: mix(parent.u0, parent.u1, u),
        u1: Math.min(1, mix(parent.u0, parent.u1, u) + L / Math.max(len, 0.05)),
        seed: (rng.next() * 1e6) | 0,
        tipK: rng.range(0.7, 1),
        own: t.own,
      };
      limbs.push(c);
      mark(CP[9], CP[10], CP[11]);
      return c;
    };
    const pickAng = (u, L, a0) => {
      let best = a0,
        bc = 1e9;
      spline(P, m, u, tmp);
      for (let q = 0; q < 3; q++) {
        const a = a0 + q * 2.1 + rng.sym(0.5),
          ca = Math.cos(a),
          sa = Math.sin(a);
        const c =
          crowd(
            tmp[0] + (b1[0] * ca + b2[0] * sa) * L * 0.6 + dir[0] * L * 0.6,
            tmp[1] + (b1[1] * ca + b2[1] * sa) * L * 0.6 + dir[1] * L * 0.6,
            tmp[2] + (b1[2] * ca + b2[2] * sa) * L * 0.6 + dir[2] * L * 0.6,
          ) +
          rng.next() * 0.5;
        if (c < bc) {
          bc = c;
          best = a;
        }
      }
      return best;
    };
    if (k > 1) {
      let a = rng.range(0, TAU);
      for (let j = 1; j < k; j++) {
        const u = H0.dich ? rng.range(0.35, 0.6) : clamp(0.05 + 0.4 * ((j - 1 + rng.next()) / (k - 1)), 0.05, 0.6);
        const L = Math.max(rNew * 3, len * (1 - u * 0.8) * rng.range(0.8, 1.1) * (1 + 0.15 * zone) + rNew * 0.6);
        a = pickAng(u, L, a + 2.4);
        const c = child(u, a, L, rNew * rng.range(0.82, 1.02), forkA * rng.range(0.9, 1.3), H0.bend, 1, j / k);
        if (H0.dich && L > rNew * 6 && rng.chance(0.5))
          child(0.6, rng.range(0, TAU), L * 0.5, rNew * 0.8, 0.55, 0.4, 2, 0.9, c);
      }
    } else if (short) {
      if (len > rNew * 4.5 && rNew > minR * 0.9 && rng.chance((t.extra ? 0.35 : 0.6) * bushy * Math.min(1, detail))) {
        const u = rng.range(0.3, 0.6),
          L = len * rng.range(0.4, 0.65);
        child(
          u,
          pickAng(u, L, rng.range(0, TAU)),
          L,
          Math.max(minR * 0.85, rNew * 0.8),
          forkA * rng.range(0.85, 1.2),
          H0.bend,
          1,
          0.6,
        );
      }
    } else {
      const nl = Math.floor(
        (len / (0.09 * scale)) * bushy * clamp(detail, 0.4, 1.2) * (H0.nubs > 3 ? 0.5 : 0.8) + rng.next(),
      );
      let a = rng.range(0, TAU);
      for (let j = 0; j < Math.min(nl, 8); j++) {
        const u = 0.3 + 0.55 * ((j + rng.next()) / nl),
          rp = R[Math.min(m - 1, (u * (m - 1)) | 0)];
        const r = Math.max(minR, rp * rng.range(0.55, 0.8)),
          L = clamp(r * rng.range(6, 13), 0.03, 0.16 * scale) * (1.15 - 0.5 * u);
        a = pickAng(u, L, a + 2.4);
        const c = child(u, a, L, r, forkA * rng.range(0.8, 1.2), H0.bend, 1, 0.3 + 0.5 * rng.next());
        if (L > r * 9 && rng.chance(0.4))
          child(
            rng.range(0.4, 0.6),
            rng.range(0, TAU),
            L * 0.45,
            Math.max(minR * 0.8, r * 0.75),
            forkA,
            H0.bend,
            2,
            0.85,
            c,
          );
      }
    }
    const nn = Math.floor(
      (len / 0.1) * H0.nubs * (t.bushy ?? 1) * (o.nubs ?? 1) * clamp(detail, 0.3, 1.2) * (0.6 + 0.8 * sat(zone + 0.5)) +
        rng.next() * 0.8,
    );
    let a = rng.range(0, TAU);
    for (let j = 0; j < Math.min(nn, 14); j++) {
      const u = rng.range(0.25, 0.85),
        rp = R[Math.min(m - 1, (u * (m - 1)) | 0)];
      if (rp < minR * 0.9) continue;
      a += 2.4 + rng.sym(0.5);
      const r = Math.max(minR * 0.7, rp * rng.range(0.5, 0.65));
      const c = child(u, a, rp + r * rng.range(1.5, 3.5), r, rng.range(1.05, 1.4), 0.35, 3, 1);
      c.nub = true;
    }
  }
  return { limbs, habit: H0 };
}

const tmp3 = [0, 0, 0];

export function emitSkeleton(O, sk, q, o = {}) {
  const t0 = O.tris,
    keep = o.keep ?? 1,
    fat = o.fat ?? 1,
    own = o.own ?? sk.habit.own;
  O.own = own;
  O.maps = o.maps ?? 0.8;
  for (const L of sk.limbs) {
    if ((L.order > 0 || L.extra) && (L.nub ? keep < 0.9 : h01(L.seed, 3) * 0.6 + L.rank * 0.4 > keep)) continue;
    const f = L.order === 0 ? fat : 1 + (fat - 1) * 0.6;
    const r = L.r * f;
    let s, n, dome;
    const px = (r / (o.edge || 0.008)) * q;
    if (L.nub) {
      s = q > 0.7 ? 4 : 3;
      n = 2;
      dome = 0;
    } else {
      s = clamp(Math.round(3.4 + px * 2.8), 3, 9);
      if (L.order > 0) s = Math.max(3, s - 1);
      n = clamp(Math.round(L.len / Math.max(r * 2.2, ((o.edge || 0.008) * 2.6) / q)) + 1, 2, 48);
      if (q > 0.5 && n < 3 && L.len > r * 2.5) n = 3;
      dome = s >= 8 ? 2 : s >= 4 ? 1 : 0;
      if (L.order > 0 && dome > 1) dome = 1;
    }
    const v0 = O.nv;
    const A = L.A,
      reach = Math.min(0.4, Math.max(0.03, (L.len + r) * 1.25));
    for (let i = 0; i < n; i++) {
      let u = i / (n - 1);
      if (n > 3) u = 1 - Math.pow(1 - u, 1.25);
      spline(L.P, L.n, u, tmp3);
      SK.P[i * 3] = tmp3[0];
      SK.P[i * 3 + 1] = tmp3[1];
      SK.P[i * 3 + 2] = tmp3[2];
      const g = u * (L.n - 1),
        j = Math.min(L.n - 2, g | 0);
      SK.R[i] = mix(L.R[j], L.R[j + 1], g - j) * f;
      const w = mix(L.u0, L.u1, u);
      SK.ao[i] = mix(A.ao0, A.ao1, Math.pow(sat(L.order ? mix(w, 1, u * 0.5) : u), 1.0));
      SK.tip[i] = i === n - 1 ? A.tip * (L.tipK || 1) : 0;
      SK.dead[i] = mix(A.dead, A.dead1, u);
      SK.tone[i] = A.tone;
      const back = (1 - u) * L.len + SK.R[i] * L.cone;
      SK.youth[i] =
        A.y1 < 0.05
          ? 0
          : L.order === 0
            ? mix(A.y0, A.y1, u)
            : Math.max(0, (L.nub ? 0.75 : 0.97) * A.y1 - back / (L.nub ? reach * 2 : reach));
      SK.src[i] = L.srcAt(sat(w));
      const d = L.order ? mix(0.45, 1.08, u) * mix(0.7, 1, w) : mix(0.38, 1.1, Math.pow(u, 0.9));
      SK.cav[i] = d;
      SK.sun[i] = mix(0.55, 1.08, u);
    }
    SK.n = n;
    emitLimb(O, {
      sides: s,
      dome: L.cap ? dome : 0,
      cone: L.cone,
      twist: L.tw,
      flat: L.flat,
      rough: s >= 6 ? L.rough : 0,
      seed: L.seed,
      cap: L.cap,
      capYouth: A.y1 < 0.05 ? 0 : L.order ? (L.nub ? 0.75 : 0.97) * A.y1 : A.y1,
      soft: 0.15,
    });
    if (o.post) o.post(L, v0, O.nv);
  }
  O.own = 0;
  O.maps = 1;
  return O.tris - t0;
}

export function estimate(sk, q, edge) {
  let c = 0;
  for (const L of sk.limbs) {
    const r = L.r,
      px = (r / edge) * q;
    let s, n, dome;
    if (L.nub) {
      c += limbCost(2, q > 0.7 ? 4 : 3);
      continue;
    }
    s = clamp(Math.round(3.4 + px * 2.8), 3, 9);
    if (L.order > 0) s = Math.max(3, s - 1);
    n = clamp(Math.round(L.len / Math.max(r * 2.2, (edge * 2.6) / q)) + 1, 2, 48);
    if (q > 0.5 && n < 3 && L.len > r * 2.5) n = 3;
    dome = s >= 8 ? 2 : s >= 4 ? 1 : 0;
    if (L.order > 0 && dome > 1) dome = 1;
    c += limbCost(n, s, L.cap ? dome : 0, L.cap);
  }
  return c;
}

export function fitQ(sk, budget, edge) {
  let lo = 0.25,
    hi = 2.2;
  for (let i = 0; i < 10; i++) {
    const m = (lo + hi) / 2;
    if (estimate(sk, m, edge) > budget) hi = m;
    else lo = m;
  }
  return lo;
}
