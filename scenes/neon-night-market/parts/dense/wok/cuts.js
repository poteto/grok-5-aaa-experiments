import { reshape, relief, out, n2, h2, cell, cellId } from '../../lodfood/pieces.js';

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const fract = (x) => x - Math.floor(x);

const near = (x, y, z, lim) => {
  const l = Math.hypot(x, y, z);
  return l > 1e-9 ? (lim * Math.tanh(l / lim)) / l : 0;
};
const ridge = (t) => {
  const s = Math.sin(t * Math.PI);
  return s * s;
};
const crease = (t, w) => {
  const d = Math.abs(fract(t + 0.5) - 0.5);
  return 1 - sm(0, w, d);
};
const beefAngle = (sd, vr) => 0.6 + fract(sd * 7.31) * 1.2 + vr * 0.4;
const beefWarp = (a, b, sd) => 1.6 * Math.sin(a * 0.21 + sd * 40) + 0.9 * Math.sin(b * 0.33 + a * 0.1 + sd * 17);

const beefQ = (p, q, sd, face) =>
  q / 4.2 + n2(p * 0.09 + sd * 97 + face * 31, q * 0.14) * 0.9 + n2(p * 0.25 + sd * 61, q * 0.3) * 0.2;

const F = [0, 0, 0];
function fine(kind, vr, face, a, b, u, v, sd, ft, h0, edge) {
  const o = sd * 97 + face * 31 + 11;
  let h = 0,
    cav = 0,
    df = 0,
    ch = 0;
  const spot = n2(a * 0.16 + o, b * 0.16) * 0.6 + n2(a * 0.55 + o + 5, b * 0.55) * 0.4;
  switch (kind) {
    case 4: {
      const an = beefAngle(sd, vr),
        c = Math.cos(an),
        s = Math.sin(an);
      const p = a * c + b * s,
        q = -a * s + b * c + beefWarp(a, b, sd);
      const bq = beefQ(p, q, sd, face),
        bi = Math.floor(bq),
        bf = bq - bi;
      const seg = p / (9 + 8 * (h2(bi, 7) * 0.5 + 0.5)) + h2(bi, 11) * 4,
        si = Math.floor(seg),
        sf = seg - si;
      const prof = Math.sqrt(Math.max(0, 1 - (bf * 2 - 1) ** 2));
      const lift = h2(bi, si + 70) * 0.5 + 0.5;
      const tear = sm(0, 0.3, sf) * sm(1, 0.88, sf);
      const fib = ridge(bq * 2 + 0.25);
      const open = 1 - ft * 0.3;
      const d = cell(a / 3.4 + o, b / 3.4),
        id = cellId(),
        nod = Math.sqrt(Math.max(0, 1 - (d / 0.6) ** 2));
      const body = prof * (0.45 + 0.8 * lift) * (0.25 + 0.75 * tear);
      const wa = a + 2.5 * n2(a * 0.15 + o, b * 0.15 + 50),
        wb = b + 2.5 * n2(a * 0.15 + o + 9, b * 0.15 + 70);
      const dk = cell((wa * c + wb * s) / 11 + o + 3, (-wa * s + wb * c) / 8 + 1.7),
        ik = cellId(),
        knot = Math.sqrt(Math.max(0, 1 - (dk / 0.8) ** 2)) * (0.65 + 0.6 * ik);
      const crack =
        (1 - sm(0.04, 0.24, Math.abs(n2(wa * 0.09 + o + 40, wb * 0.11)))) *
        sm(-0.3, 0.2, n2(a * 0.08 + o, b * 0.08 + 90));
      const d3 = cell(wa / 5.5 + o + 17, wb / 5 + 4.1),
        i3 = cellId(),
        nod3 = Math.sqrt(Math.max(0, 1 - (d3 / 0.7) ** 2)) * (0.5 + 0.8 * i3);
      h =
        ((body - 0.5) * 0.9 + (fib - 0.5) * 0.25 * prof) * open +
        (nod - 0.4) * 0.5 * (0.5 + id) +
        (nod3 - 0.4) * 1.6 +
        (knot - 0.45) * 4.2 -
        crack * 2.4;
      cav = Math.max(
        sm(0.65, 0.15, prof) * 0.45,
        (1 - tear) * 0.4,
        sm(0.45, 0.0, knot) * 0.9,
        sm(0.35, 0, nod3) * 0.5,
        crack,
      );
      df = -0.35 * ft;
      ch = sm(0.42, 0.65, spot + ft * 0.15 + body * 0.25 + edge * 0.35 - 0.25) * 0.85;
      break;
    }
    case 5: {
      if (face === 0) {
        const w = 1 - sm(0, 0.25, Math.abs(n2(a * 0.22 + o, b * 0.7)));
        const d = cell(a / 3 + o, b / 2.4),
          id = cellId(),
          bl = id > 0.6 ? Math.sqrt(Math.max(0, 1 - (d / 0.5) ** 2)) : 0;
        h = -w * 0.35 * (1 - ft) + bl * 0.45;
        cav = w * 0.6 * (1 - ft);
        df = bl * 0.4;
        ch = Math.max(sm(0.55, 0.8, ft + spot * 0.5), sm(0.5, 0.75, spot * 0.8 + edge * 0.75));
      } else {
        const r = crease(b / 2.6 + n2(a * 0.15 + o, b * 0.3) * 0.5, 0.25);
        h = -r * 0.3;
        cav = r * 0.4;
        ch = sm(0.5, 0.75, spot * 0.8 + edge * 0.75) * 0.9;
      }
      break;
    }
    case 6: {
      if (vr >= 1) {
        const x = (u - 0.5) * 2,
          y = vr === 1 ? v * 0.5 + 0.5 : v,
          r = Math.hypot(x, y);
        const ray = crease(Math.atan2(y, x) * 7 + n2(a * 0.3 + o, b * 0.3) * 0.6, 0.3) * sm(0.5, 0.65, r);
        h = -ray * 0.25 + ft * 0.25;
        cav = ray * 0.45;
      } else {
        const st = crease(b / 1.3 + n2(a * 0.1 + o, b * 0.5) * 0.6, 0.3);
        h = -st * 0.22;
        cav = st * 0.4;
      }
      h += (Math.abs(fract(a / 7 + b / 10 + sd * 5) - 0.5) - 0.25) * 0.4;
      ch = sm(0.4, 0.55, spot + edge * 0.5 - 0.1);
      break;
    }
    case 3: {
      const d = cell(a / 4.5 + o, b / 4.5),
        net = sm(0.3, 0.7, d),
        id = cellId();
      const ax = Math.abs(v),
        vv = u * 6 - ax * 2.2 + n2(a * 0.08 + o - 11, b * 0.08) * 0.4,
        dv = Math.abs(fract(vv) - 0.5);
      const vein = (1 - sm(0.02, 0.12, dv)) * (1 - ax * 0.4),
        pocket = sm(0.12, 0.5, dv);
      h = vein * 0.9 + (0.5 - net) * 0.9 * pocket * (0.6 + 0.8 * id) + pocket * 0.3;
      cav = net * 0.6 * pocket + (1 - sm(0.1, 0.25, dv)) * (1 - vein) * 0.6;
      df = vein * 0.4;
      ch = sm(0.42, 0.58, spot + edge * 0.5 + h0 * 0.1);
      break;
    }
    case 7: {
      const g = crease(v * 6 + n2(a * 0.1 + o, b * 0.2) * 0.7, 0.25);
      h = -g * 0.3;
      cav = g * 0.45;
      ch = sm(0.5, 0.78, spot * 0.8 + edge * 0.8) * 0.9;
      break;
    }
    case 2: {
      const g = crease(b / 1.2 + n2(a * 0.1 + o, b * 0.3) * 0.5, 0.3);
      h = -g * 0.16;
      cav = g * 0.35;
      ch = sm(0.4, 0.55, spot + edge * 0.45 - 0.1) * 0.85;
      break;
    }
  }
  h -= ch * 0.18;
  F[0] = clamp(cav);
  F[1] = df;
  F[2] = clamp(ch);
  return h;
}

export function cuts(kind, emit, G, o) {
  const E = o.edge,
    LIM = o.lim ?? 0.003,
    G1 = o.gain ?? 1,
    gain = G1 * 0.001,
    X = o.extra,
    K = Math.min(1.5, G1) * (o.shape ?? 1);
  const grid = (P, pts, face, flip, wrap = false) => {
    const ni = pts.length,
      nj = pts[0].length,
      v0 = G.nv;
    const nrmAt = (i, j, k, co) => {
      let j0 = j - k,
        j1 = j + k;
      if (wrap) {
        j0 = ((j0 % (nj - 1)) + nj - 1) % (nj - 1);
        j1 = j1 % (nj - 1);
      } else {
        j0 = Math.max(0, j0);
        j1 = Math.min(nj - 1, j1);
      }
      const a = pts[i][j0],
        c = pts[i][j1],
        d = pts[Math.max(0, i - k)][j],
        e = pts[Math.min(ni - 1, i + k)][j];
      const ux = c[0] - a[0] - co * (c[11] - a[11]),
        uy = c[1] - a[1] - co * (c[12] - a[12]),
        uz = c[2] - a[2] - co * (c[13] - a[13]);
      const vx = e[0] - d[0] - co * (e[11] - d[11]),
        vy = e[1] - d[1] - co * (e[12] - d[12]),
        vz = e[2] - d[2] - co * (e[13] - d[13]);
      const nx = (uy * vz - uz * vy) * flip,
        ny = (uz * vx - ux * vz) * flip,
        nz = (ux * vy - uy * vx) * flip,
        l = Math.hypot(nx, ny, nz);
      return l < 1e-14 ? [0, 1, 0] : [nx / l, ny / l, nz / l];
    };
    for (let i = 0; i < ni; i++)
      for (let j = 0; j < nj; j++) {
        const p = pts[i][j],
          n = nrmAt(i, j, 1, 0);
        emit(P, p[0], p[1], p[2], n, p[3], p[4], p[5], p[6], face);
        const dx = p[11],
          dy = p[12];
        X.push(p[7], p[8], p[9], p[10], dx * P.cr - dy * P.sr, dx * P.sr + dy * P.cr, p[13], 0);
      }
    for (let i = 0; i < ni - 1; i++)
      for (let j = 0; j < nj - 1; j++) {
        const a = v0 + i * nj + j;
        if (flip > 0) G.quad(a, a + 1, a + nj + 1, a + nj);
        else G.quad(a, a + nj, a + nj + 1, a + 1);
      }
  };
  const slab = (P, nu0, nv0, f, soft = false) => {
    const m0 = f(0.5, -1),
      m1 = f(0.5, 1),
      W = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]),
      L = P.L,
      th = f(0.5, 0)[3] * 2;
    const ek =
      kind === 4 ? E * 1.0 : kind === 3 ? E * 1.5 : kind === 2 ? E * 1.6 : kind === 5 || kind === 7 ? E * 1.5 : E * 2.2;
    const nu = clamp(Math.round(L / ek), 14, 56),
      nv = clamp(Math.round(W / ek), Math.max(nv0, 8), 36);
    const sd = P.seed,
      vr = P.variant,
      o2 = sd * 53;
    const shape = reshape(kind, P, W, K, o.further || 1);
    const bev0 = soft ? 0 : Math.min(0.0012, th * 0.38);
    const bev = soft ? 0 : Math.min(kind === 5 || kind === 6 ? 0.0004 : 0.0005, th * 0.16);
    const axis = (n, e) => {
      const A = [];
      if (e > 0) {
        A.push(0);
        for (let i = 0; i <= n; i++) A.push(e * 1.5 + ((1 - 3 * e) * i) / n);
        A.push(1);
      } else for (let i = 0; i <= n; i++) A.push(i / n);
      return A;
    };
    const eu = Math.min(0.04, bev / L),
      ev = Math.min(0.06, bev / Math.max(W, 1e-3));
    const eu0 = Math.min(0.1, bev0 / L),
      ev0 = Math.min(0.16, bev0 / Math.max(W, 1e-3));
    const us = axis(nu, eu),
      vs = axis(nv, ev).map((t) => t * 2 - 1);
    const NI = us.length - 1,
      NJ = vs.length - 1,
      top = [],
      bot = [],
      mid = [],
      old = [];
    const nickA = (kind === 4 ? 0.002 : kind === 3 ? 0.0018 : kind === 7 ? 0.0008 : 0.0007) * G1;
    const nick = (t, s) => {
      const x = t / (kind === 4 ? 11 : 7) + o2 + s * 17,
        i = Math.floor(x),
        r = h2(i, s + 5) * 0.5 + 0.5;
      if (r < (kind === 4 ? 0.25 : 0.4)) return 0;
      const c = 0.3 + 0.4 * (h2(i, s + 9) * 0.5 + 0.5),
        w = (kind === 4 ? 0.16 : 0.12) + (kind === 4 ? 0.12 : 0.18) * (h2(i, s + 3) * 0.5 + 0.5),
        k = Math.max(0, 1 - Math.abs(x - i - c) / w);
      return (kind === 4 ? k * k * (3 - 2 * k) : k) * nickA * (0.5 + r);
    };
    const rag = (t, s) =>
      kind === 4
        ? n2(t * 0.14 + o2, s * 3.3) * 0.003 * G1 + n2(t * 0.4 + o2, s * 5.1) * 0.0006 * G1
        : kind === 3
          ? n2(t * 0.3 + o2, s * 3.3) * nickA * 0.5
          : 0;
    const R1 = (i) => h2(Math.floor(sd * 7919) + i * 31, i * 17 + kind + 40),
      A1 = (i) => R1(i) * 0.5 + 0.5,
      S1 = (i) => (R1(i) < 0 ? -1 : 1);
    const VK = (o.vary ?? 1) * G1,
      span = Math.min(L, W),
      leaf = kind === 3,
      meat = kind === 4;
    const soft2 = kind === 7 || kind === 2,
      slice = kind === 5 || kind === 7;
    const cupA =
      S1(1) *
      (0.5 + 0.5 * A1(9)) *
      Math.min(leaf ? 0.005 : 0.0022, W * (leaf ? 0.16 : 0.12)) *
      VK *
      (kind === 6 ? 0.4 : leaf || kind === 2 || slice ? 0 : 1);
    const twA = R1(2) * Math.min(leaf ? 0.004 : 0.002, span * 0.1) * VK * (slice ? 0 : 1);
    const bowA =
        S1(3) *
        (0.4 + 0.6 * A1(10)) *
        Math.min(leaf ? 0.005 : 0.0025, L * (leaf || soft2 ? 0.1 : 0.06)) *
        VK *
        (leaf || kind === 2 ? 0.3 : slice ? 0 : 1),
      wedge = R1(4) * 0.2 * VK;
    const cornerU = R1(5) > 0 ? 1 : 0,
      cornerV = S1(6),
      cornerA = A1(7) * Math.min(0.0025, span * 0.12) * VK;
    const sear = R1(8) * 0.12 * VK;
    const rollL = (0.7 + 0.3 * A1(11)) * VK,
      rollR = (0.45 + 0.5 * A1(12)) * VK,
      rollS = f(0.5, 1)[1] + f(0.5, -1)[1] - 2 * f(0.5, 0)[1] < 0 ? -1 : 1,
      rollE = S1(13);
    const roll = (s, ang, out2) => {
      if (ang < 1e-3) {
        out2[0] = 0;
        out2[1] = 0;
        return out2;
      }
      const r = s / ang;
      out2[0] = s - r * Math.sin(ang);
      out2[1] = r * (1 - Math.cos(ang));
      return out2;
    };
    const rl2 = [0, 0],
      curlA = (1.1 + 0.7 * A1(14)) * VK,
      curlS = kind === 2 ? 1 : rollS;
    const slS = rollS,
      slCup = (kind === 7 ? 1.6 : 1.5) * (0.8 + 0.4 * A1(15)) * VK,
      slHook = (kind === 7 ? 1.7 : 1.4) * (0.8 + 0.4 * A1(16)) * VK;
    const slBoth = A1(17) < 0.5 ? 0.7 : 0.35,
      slTw = S1(18) * (0.35 + 0.45 * A1(19)) * VK,
      slWave = 4 + 3 * A1(20),
      slPh = A1(21) * TAU;
    const bAn = beefAngle(sd, vr),
      bc = Math.cos(bAn),
      bs = Math.sin(bAn);
    const bend = (u, v, q0, h) => {
      let x = 0,
        y = 0,
        z = 0;
      const e = u * 2 - 1,
        av = Math.abs(v),
        a = (q0[2] - P.z0) * 1000,
        b = q0[0] * 1000;
      const du = Math.min(u, 1 - u) * L,
        dv = (1 - av) * W * 0.5;
      const wv = sm(Math.min(meat ? 0.008 : 0.005, W * 0.4), 0, dv),
        wu = sm(Math.min(meat ? 0.008 : 0.005, L * 0.4), 0, du);
      if (wv > 0) {
        const s = v < 0 ? 1 : 2;
        x += (v < 0 ? 1 : -1) * clamp(nick(a, s) + rag(a, s), -W * 0.06, W * (meat ? 0.12 : 0.1)) * wv;
      }
      if (wu > 0) {
        const s = u < 0.5 ? 3 : 4;
        z += (u < 0.5 ? 1 : -1) * clamp(nick(b, s) + rag(b, s), -L * 0.05, L * (meat ? 0.1 : 0.08)) * wu;
      }
      const cut = cornerA - (Math.abs(u - cornerU) * L + (Math.abs(v - cornerV) * W) / 2) * 0.5;
      if (cut > 0) {
        x -= cornerV * cut;
        z += (cornerU ? -1 : 1) * cut;
      }
      y += cupA * (v * v - 0.4) + twA * e * v + bowA * (e * e - 0.4);
      x -= v * Math.min(0.15, (Math.abs(cupA) / Math.max(W, 0.004)) * 0.5) * av * W * 0.5;
      h *= Math.max(0.6, 1 + wedge * e);
      if (meat) {
        const p = a * bc + b * bs,
          q = -a * bs + b * bc + beefWarp(a, b, sd),
          bq = beefQ(p, q, sd, 0),
          bi = Math.floor(bq),
          bf = bq - bi;
        const out_ =
          ((0.3 + 0.7 * (h2(bi, 91) * 0.5 + 0.5)) * Math.sqrt(Math.max(0, Math.sin(bf * Math.PI))) - 0.45) *
          0.0016 *
          VK;
        const rim = Math.max(wv, wu),
          dir = clamp((e * bc + v * bs) * 2.5, -1, 1);
        z += bc * out_ * rim * dir;
        x += bs * out_ * rim * dir;
        const lump = n2(a * 0.09 + o2, b * 0.09 + 3);
        const dome = Math.sqrt(Math.max(0, 1 - 0.55 * (v * v + e * e)));
        h = h * Math.max(0.7, 1 + (0.5 * lump + 0.2) * VK) + 0.0024 * dome * VK;
        x += v * Math.min(0.003, W * 0.1) * (1 - 0.6 * e * e) * VK;
        z -= e * Math.min(0.002, L * 0.05) * VK;
        y += lump * 0.0018 * VK;
      } else if (leaf) {
        const along = 0.75 + 0.25 * n2(u * 2.5 + o2, v < 0 ? 1.5 : 7.5);
        const t = clamp((av - 0.3) / 0.7),
          len_ = Math.min(0.014, W * 0.35);
        roll(t * len_, t * 2.3 * (v < 0 ? rollL : rollR) * along, rl2);
        x -= Math.sign(v) * rl2[0];
        y += rollS * rl2[1];
        const te = clamp((e * rollE - 0.3) / 0.7);
        roll(te * Math.min(0.016, L * 0.35), te * 1.3 * VK, rl2);
        z -= rollE * rl2[0];
        y += rollS * rl2[1];
        y += Math.sin(u * 10 + o2 + v * 2) * 0.001 * av * av * VK;
        h = h * (1 + 0.3 * VK) + (0.0009 + 0.0003 * sm(0.75, 1, av)) * VK;
      } else if (kind === 2) {
        const t = clamp((av - 0.15) / 0.85),
          along = 0.7 + 0.3 * Math.sin(u * 3 + o2);
        roll(t * W * 0.5, t * 1.5 * (v < 0 ? rollL : rollR) * along, rl2);
        x -= Math.sign(v) * rl2[0];
        y += curlS * rl2[1];
        const te = clamp((e * rollE + 0.1) / 1.1);
        roll(te * Math.min(0.018, L * 0.55), te * curlA, rl2);
        z -= rollE * rl2[0];
        y += curlS * rl2[1];
        h = h * (1 + 0.5 * VK) + 0.0005 * VK;
      } else if (slice) {
        const along = 0.85 + 0.2 * Math.sin(u * slWave + slPh + (v < 0 ? 0 : 2));
        const t = clamp((av - 0.3) / 0.7),
          len_ = Math.min(0.011, W * 0.35) * (kind === 7 ? 0.4 + 0.6 * Math.sin(u * Math.PI) : 1);
        roll(t * len_, (0.5 * t + 0.5 * t * t) * slCup * along * (v * rollE < 0 ? 1.15 : 0.75), rl2);
        x -= Math.sign(v) * rl2[0];
        y += slS * rl2[1] - slS * 0.0012 * VK;
        const hk = e * rollE > 0 ? 1 : slBoth,
          te = clamp((Math.abs(e) - 0.25) / 0.75);
        roll(te * Math.min(0.018, L * 0.37), te * te * 0.5 * slHook * hk + te * 0.5 * slHook * hk, rl2);
        z -= Math.sign(e) * rl2[0];
        y += slS * rl2[1];
        if (kind === 7) x += S1(23) * Math.min(0.006, L * 0.08) * (e * e - 0.3) * VK;
        y += Math.sin(u * slWave * 1.5 + slPh + v * 1.5) * Math.min(0.0008, W * 0.05) * av * av * VK;
        h =
          kind === 7
            ? h * (1 + 0.4 * VK) + (0.0006 + 0.0011 * av) * VK * (0.55 + 0.45 * Math.sin(u * Math.PI))
            : h * (1 + 0.45 * VK) + 0.0007 * VK;
      }
      return [x, y, z, h];
    };
    for (let i = 0; i <= NI; i++) {
      const M = [],
        O = [];
      for (let j = 0; j <= NJ; j++) {
        const q = f(us[i], vs[j]);
        O.push(q);
        M.push(shape(us[i], vs[j], q[0], q[1], q[2], q[3]));
      }
      mid.push(M);
      old.push(O);
    }
    const st = Math.max(1, Math.round(0.003 / ek));
    const nrm = (G_, i, j, k = 1) => {
      const l = G_[i][Math.max(0, j - k)],
        r = G_[i][Math.min(NJ, j + k)],
        d0 = G_[Math.max(0, i - k)][j],
        d1 = G_[Math.min(NI, i + k)][j];
      const ux = r[0] - l[0],
        uy = r[1] - l[1],
        uz = r[2] - l[2],
        vx = d1[0] - d0[0],
        vy = d1[1] - d0[1],
        vz = d1[2] - d0[2];
      const nx = -(uy * vz - uz * vy),
        ny = -(uz * vx - ux * vz),
        nz = -(ux * vy - uy * vx);
      const nl = Math.hypot(nx, ny, nz),
        ul = Math.hypot(ux, uy, uz) || 1,
        vl = Math.hypot(vx, vy, vz) || 1;
      return [
        nl < 1e-14 ? 0 : nx / nl,
        nl < 1e-14 ? 1 : ny / nl,
        nl < 1e-14 ? 0 : nz / nl,
        ux / ul,
        uy / ul,
        uz / ul,
        vx / vl,
        vy / vl,
        vz / vl,
      ];
    };
    const rowF = mid.map((M, i) => {
      const c = nrm(mid, i, NJ >> 1, st * 2),
        l = M[0],
        r = M[NJ];
      let ux = r[0] - l[0],
        uy = r[1] - l[1],
        uz = r[2] - l[2];
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul;
      uy /= ul;
      uz /= ul;
      const vx = c[6],
        vy = c[7],
        vz = c[8];
      let nx = -(uy * vz - uz * vy),
        ny = -(uz * vx - ux * vz),
        nz = -(ux * vy - uy * vx);
      const nl = Math.hypot(nx, ny, nz) || 1;
      return [nx / nl, ny / nl, nz / nl, ux, uy, uz, vx, vy, vz];
    });
    const calm = meat ? 0.1 : slice ? 0.1 : 0,
      shape2 = calm ? reshape(kind, P, W, K, (o.further || 1) * (1 - calm * Math.min(1, VK))) : shape;
    const mid2 = calm ? old.map((O, i) => O.map((q, j) => shape2(us[i], vs[j], q[0], q[1], q[2], q[3]))) : mid;
    const bent = mid2.map((M, i) =>
      M.map((m, j) => {
        const F_ = leaf || kind === 2 || slice ? rowF[i] : nrm(mid2, i, j, st * 2),
          [x, y, z, h] = bend(us[i], vs[j], old[i][j], m[3]);
        return [
          m[0] + F_[3] * x + F_[0] * y + F_[6] * z,
          m[1] + F_[4] * x + F_[1] * y + F_[7] * z,
          m[2] + F_[5] * x + F_[2] * y + F_[8] * z,
          h,
        ];
      }),
    );
    if (slice)
      for (let i = 0; i <= NI; i++) {
        const c = mid[i][NJ >> 1],
          an = slTw * (us[i] * 2 - 1),
          ca = Math.cos(an),
          sa = Math.sin(an);
        for (const p of bent[i]) {
          const x = p[0] - c[0],
            y = p[1] - c[1];
          p[0] = c[0] + x * ca - y * sa;
          p[1] = c[1] + x * sa + y * ca;
        }
      }
    if (meat) {
      const c = mid[NI >> 1][NJ >> 1],
        R_ = Math.min(L, W) * 0.5,
        bites = [];
      for (let k = 0; k < 8; k++)
        bites.push([
          (k + A1(30 + k) * 0.6) * (TAU / 8) + o2,
          (k % 2 ? 0.3 : 0.16) + 0.14 * A1(40 + k),
          (k % 2 ? 0.75 : -1) * (0.16 + 0.14 * A1(50 + k)),
        ]);
      for (let i = 0; i <= NI; i++)
        for (let j = 0; j <= NJ; j++) {
          const p = bent[i][j],
            e = us[i] * 2 - 1,
            v = vs[j],
            rr = Math.max(Math.abs(e), Math.abs(v)),
            an = Math.atan2(v, e);
          let k =
            0.04 +
            0.1 * n2(Math.cos(an) * 2.2 + o2, Math.sin(an) * 2.2) +
            0.05 * n2(Math.cos(an) * 4.5 + o2, Math.sin(an) * 4.5 + 9);
          for (const [ba, bw, bd] of bites) {
            const da = Math.abs(fract((an - ba) / TAU + 0.5) - 0.5) * TAU;
            const kb = Math.max(0, 1 - da / (bw * 1.5));
            k += bd * (bd < 0 ? kb * kb * (3 - 2 * kb) : Math.sqrt(kb * (2 - kb)) * Math.min(1, kb * 3));
          }
          const dx = p[0] - c[0],
            dz = p[2] - c[2],
            dl = Math.hypot(dx, dz) || 1,
            push = clamp(k * R_ * 1.5, -0.0055, 0.0045) * VK * sm(0.35, 1, rr);
          p[0] += (dx / dl) * push;
          p[2] += (dz / dl) * push;
          p[3] *= 1 + clamp(k, -0.3, 0.3) * 1.2 * sm(0.5, 1, rr) * VK;
        }
    }
    for (let i = 0; i <= NI; i++)
      for (let j = 0; j <= NJ; j++) {
        const m = mid[i][j],
          p = bent[i][j],
          x = p[0] - m[0],
          y = p[1] - m[1],
          z = p[2] - m[2],
          k = near(x, y, z, LIM);
        p[0] = m[0] + x * k;
        p[1] = m[1] + y * k;
        p[2] = m[2] + z * k;
        p[3] = m[3] + (p[3] - m[3]) * near(p[3] - m[3], 0, 0, LIM * 0.4);
      }
    const capOf = (h) => Math.max(h * (kind === 4 ? 0.8 : 0.75), kind === 3 ? 0.002 : kind === 2 ? 0.0007 : 0);
    for (let i = 0; i <= NI; i++) {
      const u = us[i],
        T = [],
        B = [];
      for (let j = 0; j <= NJ; j++) {
        const v = vs[j],
          q0 = old[i][j],
          [x, y, z, h] = mid[i][j],
          [X1, Y1, Z1, h1] = bent[i][j];
        const [nx, ny, nz] = nrm(mid, i, j),
          [mx, my, mz] = nrm(bent, i, j, st);
        const a = (q0[2] - P.z0) * 1000,
          b = q0[0] * 1000;
        const du = Math.min(u, 1 - u) * L,
          dv = (1 - Math.abs(v)) * W * 0.5,
          de = Math.min(du, dv);
        let hh, hc;
        if (soft) {
          hc = h * (0.4 + 0.6 * sm(0, 0.0035, de));
          hh = h1 * (0.5 + 0.5 * sm(0, 0.004, de));
        } else {
          const drop = h - Math.max(h * 0.4, h - bev0);
          const ku = clamp(1 - Math.min(u, 1 - u) / eu0),
            kv = clamp(1 - ((1 - Math.abs(v)) * 0.5) / ev0);
          hc = h - drop * Math.max(ku, kv);
          hh = h1 - bev * clamp(1 - Math.max(0, Math.min(Math.min(u, 1 - u) / eu, ((1 - Math.abs(v)) * 0.5) / ev)));
        }
        const fade0 = sm(0, soft ? 0.0015 : 0.001, de),
          fade = soft ? 0.6 + 0.4 * sm(0, 0.003, de) : sm(0, 0.0006, de),
          cap = capOf(h),
          cap1 = capOf(h1);
        const edge = 1 - sm(0, meat ? 0.005 : leaf ? 0.004 : slice ? Math.min(0.0045, W * 0.3) : 0.0025, de);
        for (let s = 0; s < 2; s++) {
          const rl = relief(kind, vr, s, a, b, u, v, sd, L, W),
            c0 = out[0],
            f0 = out[1];
          const dc = clamp(rl * gain * fade0, -cap, cap * 1.3);
          const fh = fine(kind, vr, s, a, b, u, v, sd, f0, clamp(rl, -1, 1), edge + sear);
          const hr = meat ? rl * 0.8 + fh * 0.6 : rl * 1.05 + fh * 0.9;
          const d = clamp(hr * gain * fade, -Math.min(cap1, hh * 0.75 + (leaf ? 0.001 : 0)), cap1 * (meat ? 1.2 : 1.3));
          const sg = s ? -1 : 1,
            t = sg * (hh + d),
            tc = sg * (hc + dc);
          let px = X1 + mx * t,
            py = Y1 + my * t,
            pz = Z1 + mz * t;
          {
            const bx = x + nx * tc,
              by = y + ny * tc,
              bz = z + nz * tc,
              kn = near(px - bx, py - by, pz - bz, LIM * 1.3);
            px = bx + (px - bx) * kn;
            py = by + (py - by) * kn;
            pz = bz + (pz - bz) * kn;
          }
          const cv = meat ? clamp(Math.max(c0 * 0.8, F[0] * 0.7) * fade) : clamp(c0 * fade + F[0] * fade * 0.8);
          (s ? B : T).push([
            px,
            py,
            pz,
            q0[2] - P.z0,
            q0[0],
            u,
            v,
            cv,
            clamp(f0 * fade + F[1] * fade),
            slice
              ? 1 -
                sm(
                  0,
                  kind === 7 ? Math.min(0.007, W * 0.3) : Math.min(0.005, Math.max(0.0025, W * 0.25)),
                  Math.min(du * 0.7, dv * (kind === 7 ? 0.4 + 0.6 * Math.sin(u * Math.PI) : 1)),
                )
              : clamp(meat ? fh * 0.6 : hr, -1, 1) * fade,
            F[2],
            px - (x + nx * tc),
            py - (y + ny * tc),
            pz - (z + nz * tc),
            c0 * fade0,
            f0 * fade0,
          ]);
        }
      }
      top.push(T);
      bot.push(B);
    }
    grid(P, top, 0, -1);
    grid(P, bot, 1, 1);
    const nw = meat ? 4 : 3;
    const wall = (A, B, face, flip) => {
      const rows = [];
      for (let w = 0; w <= nw; w++) {
        const t = w / nw,
          row = [],
          bulge = Math.sin(t * Math.PI),
          slabk = sm(0, 0.3, bulge);
        for (let k = 0; k < A.length; k++) {
          const p = A[k],
            q = B[k],
            a = A[Math.max(0, k - st)],
            c = A[Math.min(A.length - 1, k + st)];
          const ex = c[0] - a[0],
            ey = c[1] - a[1],
            ez = c[2] - a[2],
            tx = p[0] - q[0],
            ty = p[1] - q[1],
            tz = p[2] - q[2],
            d = Math.hypot(tx, ty, tz);
          let ox = ty * ez - tz * ey,
            oy = tz * ex - tx * ez,
            oz = tx * ey - ty * ex;
          const l = (Math.hypot(ox, oy, oz) || 1) / flip;
          const end = k === 0 || k === A.length - 1 ? 0 : 1,
            end2 = sm(0, st + 1, Math.min(k, A.length - 1 - k));
          const along = (face === 3 ? p[4] : p[3]) * 1000,
            dm = t * d * 1000;
          let off0 = 0,
            off = 0,
            cav = 0,
            feat = 0,
            ht = 0,
            cav0 = 0,
            feat0 = 0;
          if (soft) {
            const g = ridge(along / 3.4 + n2(along * 0.15 + o2, t * 2) * 0.6),
              g2 = n2(along * 0.3 + o2, t * 1.5 + face);
            off0 = (d * 0.4 + (g - 0.5) * 0.0009 * G1 + g2 * 0.0006 * G1) * bulge * end;
            cav0 = (1 - g) * 0.7 * bulge;
            feat0 = 0.5 * bulge;
            const tq = along / 5 + n2(along * 0.12 + o2, t * 1.2 + face) * 0.7,
              ti = Math.floor(tq),
              tf = Math.sqrt(Math.max(0, Math.sin((tq - ti) * Math.PI)));
            const len_ = h2(ti, face + 120) * 0.5 + 0.5,
              lay = 0.5 + 0.5 * Math.sin(t * 7 + h2(ti, 5) * 6);
            const tuft = tf * (0.4 + 1.0 * len_) * (0.65 + 0.5 * lay);
            const knob = n2(along * 0.13 + o2 + face * 7, t * 1.3 + 20);
            const dw = cell(along / 6.5 + o2 + face * 13, dm / 5.5 + 3.3),
              iw = cellId(),
              kn = Math.sqrt(Math.max(0, 1 - (dw / 0.75) ** 2)) * (0.6 + 0.7 * iw);
            off =
              off0 * 0.6 +
              ((tuft - 0.45) * 0.0008 + knob * 0.001 + (kn - 0.4) * 0.0014) * G1 * Math.pow(bulge, 0.7) * end2;
            cav = Math.max(sm(0.6, 0.1, tf) * 0.4, sm(0.4, 0, kn) * 0.9) * Math.min(1, bulge * 2);
            feat = 0.2 * len_;
            ht = clamp(kn * 1.8 - 0.9 + knob * 0.3, -1, 1);
          } else if (kind === 5) {
            off0 = d * 0.25 * bulge * end;
            feat0 = bulge * 0.3;
            const skin = 1 - sm(0.1, 0.4, t),
              pore = n2(along * 0.8 + o2, dm * 0.8);
            off = (d * 0.12 * slabk + skin * 0.0003 + pore * 0.0001) * Math.min(1, bulge * 3) * end;
            feat = 0.6 * slabk;
            cav = (1 - skin) * sm(0.6, 0.4, t) * 0.25 * end;
            ht = 1 - bulge * 0.85;
          } else if (kind === 6) {
            const g = ridge(along / 2.8 + n2(along * 0.2 + o2, 4));
            off0 = (d * 0.18 + (g - 0.5) * 0.0004 * G1) * bulge * end;
            cav0 = (1 - g) * 0.7 * bulge;
            feat0 = g * 0.4 * bulge;
            const g2 = crease(along / 1.6 + n2(along * 0.2 + o2, 4), 0.3);
            off = (d * 0.05 * slabk - g2 * 0.0002 * G1) * Math.min(1, bulge * 3) * end;
            cav = g2 * 0.5 * slabk;
          } else if (leaf || kind === 2) {
            off0 = d * 0.25 * bulge * end;
            off = Math.min(d * 0.4, 0.0016) * Math.sqrt(bulge) * end2;
            feat = 0.8 * Math.min(1, bulge * 1.5);
            cav = 0;
          } else {
            off0 = d * 0.25 * bulge * end;
            off = d * 0.25 * bulge * end;
            feat = 0.7 * slabk;
            cav = 0;
            ht = 1 - bulge * 0.85;
          }
          const mx = (A1, A2) => A1 + (A2 - A1) * t;
          ox /= l;
          oy /= l;
          oz /= l;
          const ch = slice
            ? Math.max(mx(p[10], q[10]) * (1 - 0.6 * bulge), sm(0.4, 0.65, n2(along * 0.15 + o2, face * 3.1)) * 0.7)
            : Math.max(
                mx(p[10], q[10]),
                sm(0.35, 0.55, n2(along * 0.2 + o2, dm * 0.3 + face) + 0.15) * (soft ? 0.8 : 0.6),
              );
          row.push([
            mx(p[0], q[0]) + ox * off,
            mx(p[1], q[1]) + oy * off,
            mx(p[2], q[2]) + oz * off,
            face === 3 ? p[3] + d * t : p[3],
            face === 3 ? p[4] : p[4] + d * t,
            p[5],
            p[6],
            cav,
            feat,
            ht,
            leaf || kind === 2 ? ch * 0.6 : ch,
            mx(p[11], q[11]) + ox * (off - off0),
            mx(p[12], q[12]) + oy * (off - off0),
            mx(p[13], q[13]) + oz * (off - off0),
            cav0,
            feat0,
          ]);
        }
        rows.push(row);
      }
      grid(P, rows, face, flip);
    };
    const col = (A, j) => A.map((r) => r[j]);
    wall(col(top, 0), col(bot, 0), 2, -1);
    wall(col(top, NJ), col(bot, NJ), 2, 1);
    wall(top[0], bot[0], 3, 1);
    wall(top[NI], bot[NI], 3, -1);
  };
  const tube = (P, nu0, ns0, f, cap = true, inner = 0) => {
    const sd = P.seed,
      o2 = sd * 71,
      g = G1,
      head = kind === 1 && P.variant === 1;
    const stem = kind === 1 && !head;
    const nu = clamp(Math.round(P.L / (E * (head ? 1.6 : kind === 2 ? 1.9 : 3.0))), 10, 36),
      ns = clamp(Math.round((TAU * P.r) / (E * (kind === 2 ? 1.35 : 2.0)) / 2) * 2, Math.max(ns0, 8), 22);
    const R = (i) => h2(Math.floor(sd * 7919) + i * 13, i * 29 + kind),
      sc = clamp(P.L / 0.04, 0.5, 1.3) * 0.001 * (head ? 0 : K);
    const fu = o.further || 1,
      bx = R(1) * 3 * sc * fu,
      by = R(2) * 3 * sc * fu,
      tw = (R(3) < 0 ? -1 : 1) * (0.5 + 0.6 * Math.abs(R(4))) * K,
      ph = R(5) * 3;
    const VK = (o.vary ?? 1) * g,
      curlA = (1.2 + 0.9 * (R(7) * 0.5 + 0.5)) * VK,
      curlD = ph * 2 + 1,
      curlE = R(8) < 0 ? -1 : 1,
      curlL = Math.min(0.02, P.L * 0.6);
    const ribs = Math.max(5, Math.round((TAU * P.r) / 0.0032));
    const pts = [];
    let ease = null;
    if (stem) {
      const ctr = (u) => {
        let x = 0,
          y = 0;
        for (let j = 0; j < 8; j++) {
          const q = f(u, (j / 8) * TAU);
          x += q[0] / 8;
          y += q[1] / 8;
        }
        return [x, y];
      };
      const c0 = ctr(0),
        c1 = ctr(1),
        cm = ctr(0.5),
        bow = [cm[0] - (c0[0] + c1[0]) / 2 + R(11) * 0.004, cm[1] - (c0[1] + c1[1]) / 2 + R(12) * 0.003];
      const bl = Math.hypot(bow[0], bow[1]),
        bk = bl > 0.007 ? 0.007 / bl : 1,
        sA = R(13) * 0.0015;
      ease = (u) => {
        const b = Math.sin(u * Math.PI),
          s2 = Math.sin(u * TAU) * sA;
        return [c0[0] + (c1[0] - c0[0]) * u + bow[0] * bk * b + s2, c0[1] + (c1[1] - c0[1]) * u + bow[1] * bk * b - s2];
      };
    }
    for (let i = 0; i <= nu; i++) {
      const u = i / nu,
        row = [],
        e = u * 2 - 1;
      let cx = 0,
        cy = 0;
      const raw = [];
      for (let j = 0; j < ns; j++) {
        const q = f(u, (j / ns) * TAU);
        raw.push(q);
        cx += q[0] / ns;
        cy += q[1] / ns;
      }
      const a = u * P.L * 1000;
      const wilt = sm(-0.2, 0.6, n2(a * 0.09 + o2, 1.5)),
        wax = sd * TAU + a * 0.05,
        cr = sm(0.35, 0.75, n2(a * 0.4 + o2, 8.5));
      const mx = bx * (0.6 - e * e) + Math.sin(u * 6 + ph) * 1.2 * sc,
        my = by * (e * e - 0.4) + n2(a * 0.07 + o2, 4.4) * 2 * sc;
      let ex2 = 0,
        ey2 = 0;
      if (ease) {
        const q = ease(u);
        ex2 = (q[0] - cx - mx) * Math.min(1, VK);
        ey2 = (q[1] - cy - my) * Math.min(1, VK);
      }
      const rot = head ? 0 : tw * e,
        cR = Math.cos(rot),
        sR = Math.sin(rot);
      const swell = 1 + (head ? 0 : 0.18 * n2(a * 0.12 + o2, 6.6) * K),
        flare = kind === 2 ? 1 + 0.22 * K * sm(0.7, 1, Math.abs(e)) : 1;
      const endz = sm(0.75, 1, Math.abs(e));
      for (let j = 0; j <= ns; j++) {
        const an = (j / ns) * TAU,
          q = raw[j % ns],
          rx = q[0] - cx,
          ry = q[1] - cy,
          ca = Math.cos(an),
          sa = Math.sin(an);
        let k = 0,
          cav = 0,
          feat = 0,
          dz = 0,
          k2 = 0,
          c2 = 0,
          dz2 = 0,
          ch = 0,
          ox2 = 0,
          oy2 = 0,
          tilt = 0;
        const spot = n2(a * 0.2 + ca * 1.2 + o2, sa * 1.2 + 3);
        if (kind === 2) {
          const rib = ridge((an / TAU) * ribs + n2(a * 0.1 + o2, ca) * 0.3);
          const sq = Math.cos(2 * (an - wax));
          const fold = Math.exp(-((Math.sin((an - wax) / 2) / 0.32) ** 2)) * (0.4 + 0.6 * wilt);
          k = (rib - 0.5) * 0.2 + sq * 0.2 * wilt - cr * 0.15 - fold * 0.32 + 0.08;
          cav = (1 - rib) * 0.4 + cr * 0.6 + fold * 0.9;
          feat = rib * 0.7 * (1 - fold);
          dz = n2(ca * 1.5 + o2 + (e > 0 ? 9 : 0), sa * 1.5) * 0.0018 * K * sm(0.6, 1, Math.abs(e));
          const r2 = crease((an / TAU) * ribs * 2 + 0.25, 0.3);
          const sp = crease((an / TAU) * 3 + sd * 3 + (e > 0 ? 0.4 : 0), 0.08) * sm(0.55, 1, Math.abs(e));
          k2 = -r2 * 0.07 - sp * 0.25;
          c2 = r2 * 0.35 + sp * 0.9;
          dz2 = -Math.sign(e) * sp * 0.0015;
          ch = sm(0.3, 0.5, spot + endz * 0.45 - 0.15) * 0.8;
        } else if (head) {
          const sp = Math.exp(-((Math.sin(an) / 0.25) ** 2));
          k = -sp * 0.3;
          cav = sp * 0.8;
          feat = 0.3;
          const dm = n2(a * 0.8 + ca * 2 + o2, sa * 2);
          k2 = dm * 0.08;
          c2 = Math.max(0, -dm) * 0.4;
        } else {
          const gr = Math.exp(-((Math.sin((an - wax) / 2) / 0.2) ** 2)),
            wr = ridge(a / 3 + n2(a * 0.2 + o2, an) * 1.5);
          k = -gr * 0.25 + Math.cos(2 * (an - wax)) * 0.18 * wilt + (wr - 0.5) * 0.1 * cr;
          cav = gr * 0.7 + (1 - wr) * cr * 0.5;
          feat = 0.2;
          const w2 = crease(a / 1.8 + n2(a * 0.3 + o2, ca) * 1.2, 0.3) * (0.3 + 0.7 * wilt);
          k2 = -w2 * 0.05;
          c2 = w2 * 0.3;
          ch = sm(0.45, 0.6, spot + sm(0.8, 1, u) * 0.5) * 0.6;
        }
        if (kind === 2) {
          const t = clamp((e * curlE + 0.2) / 1.2),
            sl = t * curlL;
          tilt = t * curlA;
          const rr = curlL / Math.max(curlA, 1e-3),
            up = rr * (1 - Math.cos(tilt)) - 0.15 * rr * (1 - Math.cos(curlA));
          ox2 = Math.cos(curlD) * up;
          oy2 = Math.sin(curlD) * up;
          dz2 -= curlE * (sl - rr * Math.sin(tilt));
          k2 += (0.16 + 0.1 * Math.sin(u * Math.PI)) * VK;
        }
        const k0 = (1 + k * g) * swell * flare,
          k1 = (1 + (stem ? k * 0.5 + k2 : k + k2) * g) * swell * flare;
        const X1 = rx * cR - ry * sR,
          Y1 = rx * sR + ry * cR;
        let px2 = X1 * k1,
          py2 = Y1 * k1;
        if (tilt > 0) {
          const cd = Math.cos(curlD),
            sd2 = Math.sin(curlD),
            w = px2 * cd + py2 * sd2,
            sh = w * (Math.cos(tilt) - 1);
          px2 += cd * sh;
          py2 += sd2 * sh;
          dz2 -= curlE * w * Math.sin(tilt);
        }
        ox2 += ex2;
        oy2 += ey2;
        let ddx = px2 - X1 * k0 + ox2,
          ddy = py2 - Y1 * k0 + oy2;
        const kn = near(ddx, ddy, dz2, LIM);
        ddx *= kn;
        ddy *= kn;
        dz2 *= kn;
        row.push([
          cx + mx + X1 * k0 + ddx,
          cy + my + Y1 * k0 + ddy,
          q[2] + dz + dz2,
          q[2] - P.z0,
          an * P.r,
          u,
          j / ns,
          clamp(cav + c2 * 0.8) * Math.min(1, g),
          feat,
          k1 - 1,
          ch,
          ddx,
          ddy,
          dz2,
          clamp(cav),
          feat,
        ]);
      }
      pts.push(row);
    }
    grid(P, pts, 0, 1, true);
    if (!cap) return;
    for (const e of [0, 1]) {
      const ring = pts[e ? nu : 0],
        c = [0, 0, 0],
        sg = e ? 1 : -1;
      const c0 = [0, 0, 0];
      for (let j = 0; j < ns; j++)
        for (let k = 0; k < 3; k++) {
          c[k] += ring[j][k] / ns;
          c0[k] += (ring[j][k] - ring[j][11 + k]) / ns;
        }
      const tl = e === (curlE > 0 ? 1 : 0) ? Math.min(curlA, 0.4) : 0,
        ax = [Math.cos(curlD) * Math.sin(tl) * curlE, Math.sin(curlD) * Math.sin(tl) * curlE, Math.cos(tl)];
      const mk = (k, dz, cav, feat, k0 = k, dz0 = dz, ch = 0) =>
        ring.map((p, j) => {
          const P1 = [0, 1, 2].map((t) => c[t] + (p[t] - c[t]) * k + ax[t] * dz),
            P0 = [0, 1, 2].map((t) => c0[t] + (p[t] - p[11 + t] - c0[t]) * k0 + (t === 2 ? dz0 : 0));
          return [
            P1[0],
            P1[1],
            P1[2],
            p[3] + dz,
            (j / ns) * TAU * P.r * k,
            e,
            j / ns,
            cav,
            feat,
            0,
            p[10] * ch,
            P1[0] - P0[0],
            P1[1] - P0[1],
            P1[2] - P0[2],
          ];
        });
      if (inner > 0) {
        const depth = -sg * P.r * 3,
          inn = inner - 0.08 * VK,
          i0 = inner + 0.12,
          d1 = tl > 0 ? depth * 0.5 : depth;
        grid(
          P,
          [
            mk(1, 0, 0, 0.5, 1, 0, 0.6),
            mk(0.95, sg * P.r * 0.1, 0, 0.9, 0.9, sg * P.r * 0.08, 0.4),
            mk(inn + 0.22, sg * P.r * 0.14, 0, 1, (0.9 + i0) / 2, sg * P.r * 0.04, 0.2),
            mk(inn + 0.1, 0, 0.2, 0.7, i0 + 0.03, 0, 0.2),
          ],
          3,
          sg,
          true,
        );
        grid(
          P,
          [
            mk(inn + 0.1, 0, 0.5, 0, i0 + 0.03, 0),
            mk(inn + 0.08, d1 * 0.12, 0.7, 0, i0, depth * 0.12),
            mk(inn - 0.02, d1 * 0.14, 0.4, 0.3, i0, depth * 0.14),
            mk(inn - 0.04, d1 * 0.3, 0.9, 0, i0 - 0.04, depth * 0.3),
            mk(inn * 0.8, d1, 1, 0, i0 * 0.8, depth),
            mk(0.05, d1 * 1.2, 1, 0, 0.05, depth * 1.2),
          ],
          1,
          sg,
          true,
        );
      } else grid(P, [mk(1, 0, 0, 0), mk(0.02, 0, 0, 0)], 3, sg, true);
    }
  };
  return { slab, tube };
}
