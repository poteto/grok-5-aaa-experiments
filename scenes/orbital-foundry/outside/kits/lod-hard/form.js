//
//
//
import { add, sub, mul, mad, dot, cross, norm, lerp, clamp, smooth, rng, noise, fbm } from './kit.js';
import { Field } from './cloth.js';
import { SLOTS, MAP_E, MID } from './shade.js';

export const MADE_E = (sh) => 84 + 8 * clamp(sh, 0, 1); //
export const SLOPE = 1.6; //

//
/* 
                                                                                                                    
                                                                                          
                                                                                                        
 */
function cut(Fd, A, x, y, a, L, w, amp, R, o = {}) {
  const dx = Math.cos(a),
    dy = Math.sin(a);
  const lit = -dy * Fd.light[0] + dx * Fd.light[1];
  const flip = R() < 0.5 ? 1 : -1;
  //
  let sk = o.side ?? (Math.abs(lit) > 0.15 ? Math.sign(lit) : flip);
  if (o.side === undefined && amp < 0) sk = -sk;
  const bend = (o.bend ?? (R() - 0.5) * 0.14) * L,
    kk = (o.kink ?? 0.025) * L;
  const K = [[0, 0]];
  const nk = o.kinks ?? 1;
  for (let i = 0; i < nk; i++) K.push([(i + 0.5 + R()) / (nk + 1), (R() - 0.5) * 2 * kk]);
  K.push([1, 0]);
  const s = (R() * 999) | 0,
    wide = o.wide ?? 1.8 + R() * 0.8,
    dip = o.dip ?? 0.22,
    cv = o.cv ?? (amp < 0 ? 0.85 : 0.5);
  const rise = o.rise ?? 0.15,
    fall = o.fall ?? 0.5,
    vary = o.vary ?? 0.25,
    hold = o.hold ?? 0;
  const nT = 48,
    MIDL = new Float32Array(nT + 1),
    ENV = new Float32Array(nT + 1),
    WD = new Float32Array(nT + 1),
    wv = o.wv ?? 0.5;
  let m0 = 0,
    m1 = 0;
  for (let k = 0; k <= nT; k++) {
    const t = k / nT;
    let q = 0;
    while (q < K.length - 2 && t > K[q + 1][0]) q++;
    const kn = lerp(K[q][1], K[q + 1][1], (t - K[q][0]) / (K[q + 1][0] - K[q][0]));
    const m = (MIDL[k] = bend * 4 * t * (1 - t) * 0.5 + kn);
    m0 = Math.min(m0, m);
    m1 = Math.max(m1, m);
    const up = rise > 0 ? Math.min(1, t / rise) : 1,
      dn = Math.min(1, (1 - t) / fall);
    WD[k] = (1 + wv * (noise(t * L * 6 + 7, 4.5, s) - 0.5) * 2) * (o.grow ? lerp(o.grow[0], o.grow[1], t) : 1);
    ENV[k] =
      lerp(hold, 1, up * (1.5 - 0.5 * up)) * dn * (1.4 - 0.4 * dn) * (1 - vary / 2 + vary * noise(t * L * 8, 0.5, s));
  }
  const tab = (T, t) => {
    const f = clamp(t) * nT,
      k = Math.min(nT - 1, f | 0);
    return T[k] + (T[k + 1] - T[k]) * (f - k);
  };
  const line = {
    L,
    a,
    sk,
    env: (t) => tab(ENV, t),
    at: (t) => {
      const m = tab(MIDL, t);
      return [
        x + dx * t * L - dy * m,
        y + dy * t * L + dx * m,
        a + Math.atan2(tab(MIDL, t + 0.05) - tab(MIDL, t - 0.05), 0.1 * L),
      ];
    },
  };
  if (!amp || L < 0.005) return line;
  const back = 1.8,
    wm = w * (o.grow ? Math.max(...o.grow) : 1),
    rA = wm * wide * (1 + wv),
    rB = wm * (1 + wv) * (dip > 0 ? 1 + back : 1),
    reach = Math.max(rA, rB);
  const ex = x + dx * L,
    ey = y + dy * L,
    pad = reach + Math.max(-m0, m1),
    c = Fd.cell;
  const i0 = Math.max(0, Math.floor((Math.min(x, ex) - pad) / c)),
    i1 = Math.min(Fd.nx - 1, Math.ceil((Math.max(x, ex) + pad) / c));
  const j0 = Math.max(0, Math.floor((Math.min(y, ey) - pad) / c)),
    j1 = Math.min(Fd.ny - 1, Math.ceil((Math.max(y, ey) + pad) / c));
  const lo = (sk > 0 ? -rB : -rA) + m0,
    hi = (sk > 0 ? rA : rB) + m1,
    mask = Fd.busy,
    bw = o.busy || 0,
    taper = o.taper ?? 0.45;
  //
  const fl = (k) => {
    const r = 1 - k,
      r2 = r * r;
    return r * (1 - cv) * (1 - 0.3 * k) + cv * r2 * (1.25 - 0.25 * r) + (1 - cv) * 0.3 * k * r2 * r;
  };
  for (let j = j0; j <= j1; j++) {
    const ry = j * c - y;
    for (let i = i0; i <= i1; i++) {
      const rx = i * c - x,
        t = (rx * dx + ry * dy) / L;
      if (t <= 0 || t >= 1) continue;
      const off = ry * dx - rx * dy;
      if (off < lo || off > hi) continue;
      const f = t * nT,
        q = f | 0,
        u = f - q,
        e = ENV[q] + (ENV[q + 1] - ENV[q]) * u;
      const ww = w * (1 - taper + taper * Math.min(1, e)) * (WD[q] + (WD[q + 1] - WD[q]) * u),
        d = ((off - (MIDL[q] + (MIDL[q + 1] - MIDL[q]) * u)) * sk) / ww;
      let v;
      if (d >= 0) {
        const k = d / wide;
        if (k >= 1) continue;
        v = fl(k);
      } else if (d > -1) v = (1 + dip) * fl(-d) - dip;
      else {
        const k = (-d - 1) / back;
        if (k >= 1 || dip <= 0) continue;
        v = -dip * fl(k);
      }
      const id = j * Fd.nx + i;
      A[id] += amp * e * v;
      if (bw && Math.abs(d) < 2.5) {
        const b = bw * e;
        if (b > mask[id]) mask[id] = b;
      }
    }
  }
  return line;
}

/*                                                                                                                   */
function fold(Fd, x0, y0, x1, y1, w, amp, R, o = {}) {
  const L = Math.hypot(x1 - x0, y1 - y0),
    a = Math.atan2(y1 - y0, x1 - x0),
    depth = o.depth ?? 2;
  const ln = cut(Fd, Fd.H, x0, y0, a, L, w, amp * (amp < 0 ? (Fd.GV ?? Fd.G) : Fd.G), R, { busy: 1, ...o });
  const forks = o.forks ?? depth;
  let sg = o.fork ?? (R() < 0.5 ? 1 : -1);
  for (let i = 0; i < forks; i++) {
    const t = lerp(o.f0 ?? 0.3, o.f1 ?? 0.68, (i + 0.2 + R() * 0.6) / forks),
      [bx, by, ba] = ln.at(t),
      da = sg * (0.25 + R() * 0.18) * (o.fa ?? 1);
    if (!o.one) sg = -sg;
    const l = L * (0.35 + R() * 0.2) * (o.fl ?? 1),
      k = (0.5 + R() * 0.2) * Math.max(0.6, ln.env(t)),
      b = ba + da;
    fold(Fd, bx, by, bx + Math.cos(b) * l, by + Math.sin(b) * l, w * 0.75, amp * k, R, {
      depth: depth - 1,
      forks: depth > 1 && R() < 0.6 ? 1 : 0,
      rise: 0.3,
      fall: 0.65,
      bend: -Math.sign(da) * 0.1,
      wide: 2,
      dip: 0.15,
      side: ln.sk,
      fine: (o.fine ?? 1) * 0.5,
      ...(o.grow ? { grow: [0.8, 1.3], cv: o.cv, wide: o.wide } : {}),
    });
  }
  //
  const nf = Math.round((((o.fine ?? 1) * L) / 0.06) * Fd.fineN);
  for (let i = 0; i < nf; i++) {
    const [bx, by, ba] = ln.at(0.05 + R() * 0.85),
      twig = R() < 0.4,
      sd = R() < 0.5 ? 1 : -1,
      off = twig ? sd * w * 0.2 : sd * w * (0.8 + R() * 3);
    const fa = ba + (twig ? sd * (0.2 + R() * 0.3) : (R() - 0.5) * 0.25),
      fl = (0.06 + R() ** 1.3 * 0.12) * Fd.fineL;
    fine(
      Fd,
      bx - Math.sin(ba) * off,
      by + Math.cos(ba) * off,
      fa,
      fl,
      R,
      twig ? { rise: 0.15, sg: Math.sign(amp) } : {},
    );
  }
  return ln;
}

/*                                     */
function fine(Fd, x, y, a, l, R, o = {}) {
  const w = Math.max(Fd.minW, l * (0.09 + R() * 0.06)),
    sg = o.sg ?? (R() < 0.7 ? -1 : 1),
    k = (o.k ?? 1) * (0.14 + R() * 0.14) * Fd.FG;
  const c = cut(Fd, Fd.F, x, y, a, l, w, sg * w * k, R, {
    rise: o.rise ?? 0.3,
    fall: 0.6,
    dip: 0.25,
    wide: 1.5 + R(),
    kink: 0.03,
    kinks: 1,
    cv: 0.8,
    taper: 0.5,
    bend: (R() - 0.5) * 0.16,
  });
  if (R() < 0.55 && l > 0.05) {
    const [cx, cy, ca] = c.at(0.35 + R() * 0.3),
      sd = R() < 0.5 ? 1 : -1;
    cut(Fd, Fd.F, cx, cy, ca + sd * (0.3 + R() * 0.25), l * 0.55, w * 0.8, sg * w * k * 0.7, R, {
      rise: 0.2,
      fall: 0.7,
      dip: 0.2,
      wide: 1.6,
      kinks: 1,
      cv: 0.8,
    });
  }
  return c;
}

/*                                                          */
function gathers(Fd, x0, y0, x1, y1, s, R, o = {}) {
  const L = Math.hypot(x1 - x0, y1 - y0),
    a = Math.atan2(y1 - y0, x1 - x0),
    dx = Math.cos(a),
    dy = Math.sin(a),
    seed = (R() * 999) | 0,
    gap = (o.gap || 0.025) * Fd.fineL;
  for (let t = gap * R(); t < L; t += gap * (0.5 + R() * 1.3)) {
    const g = smooth(0.42, 0.62, noise(t * 8, 0.5, seed)),
      l = (o.len || 0.06) * (0.6 + R() * 0.9) * Fd.fineL;
    const an = a + (s * Math.PI) / 2 + (o.lean || 0) + (R() - 0.5) * 0.4;
    fine(Fd, x0 + dx * t, y0 + dy * t, an, l, R, { rise: 0.12, k: g * (o.k ?? 1) });
  }
}

/*                                                                        */
function crinkle(Fd, W, Hh, R, dir, spread, n) {
  for (let i = 0; i < n; i++) {
    const x = R() * W,
      y = R() * Hh,
      a = dir + (noise(x * 4, y * 4, 3) - 0.5) * spread + (R() - 0.5) * 0.5,
      big = R() < 0.3;
    const l = (big ? 0.1 + R() * 0.1 : 0.04 + R() * 0.05) * Fd.fineL,
      r = R();
    const b = Fd.busyS.at(x, y) * 0.6 + smooth(0.45, 0.7, noise(x * 6, y * 6, 11)) * 0.5;
    fine(Fd, x, y, a, l, R, { k: r > 0.15 + b ? 0 : big ? 0.7 : 0.8 });
  }
}

//
function pullAt(F, face, w, z) {
  let v = 0;
  for (const f of F.pull || []) {
    if (f.face !== face) continue;
    const l = Math.hypot(f.dw, f.dz),
      dw = f.dw / l,
      dz = f.dz / l,
      rw = w - f.w,
      rz = z - f.z,
      t = (rw * dw + rz * dz) / f.L;
    if (t < 0 || t > 1) continue;
    const d = (rw * -dz + rz * dw) / (f.wd * (0.7 + 0.6 * t));
    v += f.amp * Math.sin(Math.PI * t) ** 0.8 * (Math.exp(-d * d) - 0.45 * Math.exp(-((d - 1.6) ** 2)));
  }
  return v;
}

//
const blurOf = (Fd, A, r) => {
  const k = Fd.H;
  Fd.H = A;
  const B = Fd.blur(r);
  Fd.H = k;
  return B;
};

/*                                                                                                */
function bake(Fd, H, Zc, L, occ, o = {}) {
  const { nx, ny, cell } = Fd,
    N = nx * ny;
  const GX = (Fd.GX = new Float32Array(N)),
    GY = (Fd.GY = new Float32Array(N)),
    SUN = (Fd.SUN = new Float32Array(N).fill(MID)),
    AO = (Fd.AO = new Float32Array(N).fill(1));
  const l = Math.hypot(...L),
    lz = L[2] / l,
    hl = Math.hypot(L[0], L[1]) / l;
  const [fx, fy] = Fd.light;
  //
  //
  const lit = smooth(0.05, 0.3, lz),
    tanE = Math.min(Math.max(0.45, lz / Math.max(hl, 1e-3)), o.rake ?? 0.9);
  const steps = Math.min(40, Math.ceil((o.reach ?? 0.03) / (tanE * cell)));
  const b0 = blurOf(Fd, H, 0.005),
    b1 = blurOf(Fd, H, 0.02);
  const Z = occ ? H.map((v, i) => v + occ[i]) : H;
  //
  const D8 = [
      [1, 0],
      [0.7, 0.7],
      [0, 1],
      [-0.7, 0.7],
      [-1, 0],
      [-0.7, -0.7],
      [0, -1],
      [0.7, -0.7],
    ],
    ST = [0.005, 0.01, 0.018, 0.03].map((v) => Math.max(1, Math.round(v / cell)));
  const OFF = D8.map(([ax, ay]) =>
    ST.map((s) => [
      Math.round(ax * s),
      Math.round(ay * s),
      1 / (Math.hypot(Math.round(ax * s), Math.round(ay * s)) * cell),
    ]),
  );
  const tilt = o.tilt ?? 1,
    kD = o.kD ?? 0.6,
    el = Math.atan(tanE),
    ce = Math.cos(el),
    se = Math.sin(el);
  const stride = Math.max(1, Math.round(0.004 / cell)),
    OC = new Float32Array(N);
  for (let j = 0; j < ny; j += stride)
    for (let i = 0; i < nx; i += stride) {
      const id = j * nx + i,
        h0 = H[id];
      let oc = 0;
      for (let d = 0; d < 8; d++) {
        let mm = 0;
        const O = OFF[d];
        for (let s = 0; s < 4; s++) {
          const x = i + O[s][0],
            y = j + O[s][1];
          if (x < 0 || y < 0 || x >= nx || y >= ny) break;
          const g = (Z[y * nx + x] - h0) * O[s][2];
          if (g > mm) mm = g;
        }
        oc += mm / Math.sqrt(1 + mm * mm);
      }
      oc /= 8;
      for (let b = 0; b < stride && j + b < ny; b++)
        for (let a = 0; a < stride && i + a < nx; a++) OC[id + b * nx + a] = oc;
    }
  const OCs = stride > 1 ? blurOf(Fd, OC, cell * stride * 0.6) : OC;
  const kS = o.kS ?? 0.5,
    kO = o.kO ?? 0.9,
    kC = o.kC ?? 40,
    rise = tanE * cell;
  //
  let SH = new Float32Array(N);
  if (lit > 0 && kS > 0) {
    const ss = cell < 0.002 ? 2 : 1;
    for (let j = 0; j < ny; j += ss)
      for (let i = 0; i < nx; i += ss) {
        const id = j * nx + i,
          h0 = Zc[id];
        let m = 0;
        for (let s = 1; s <= steps; s++) {
          const px = i + fx * s,
            py = j + fy * s;
          if (px < 0 || py < 0 || px > nx - 1 || py > ny - 1) break;
          const over = (Zc[((py + 0.5) | 0) * nx + ((px + 0.5) | 0)] - (h0 + rise * s)) / (0.0015 + s * cell * 0.12);
          if (over > m) {
            m = over;
            if (m >= 1) break;
          }
        }
        m = m > 1 ? 1 : m;
        for (let b = 0; b < ss && j + b < ny; b++) for (let a = 0; a < ss && i + a < nx; a++) SH[id + b * nx + a] = m;
      }
    SH = blurOf(Fd, SH, cell * ss);
  }
  let mean = 0,
    cnt = 0;
  const RAW = new Float32Array(N),
    up = 1 / MID - 1,
    down = o.down ?? 0.55;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const id = j * nx + i,
        h0 = H[id],
        ia = i > 0 ? 1 : 0,
        ib = i < nx - 1 ? 1 : 0,
        ja = j > 0 ? 1 : 0,
        jb = j < ny - 1 ? 1 : 0;
      const gx = ((H[id + ib] - H[id - ia]) / ((ia + ib) * cell)) * tilt,
        gy = ((H[id + jb * nx] - H[id - ja * nx]) / ((ja + jb) * cell)) * tilt;
      GX[id] = gx;
      GY[id] = gy;
      const nd = (se - (gx * fx + gy * fy) * ce) / Math.sqrt(1 + gx * gx + gy * gy);
      let v = (kD * (nd - se)) / se;
      v = v > 0 ? up * Math.tanh(v / up) : down * Math.tanh(v / down);
      RAW[id] = (1 + v) * (1 - kS * SH[id]);
      const c = b0[id] - h0 + (b1[id] - h0) * 0.35;
      AO[id] = clamp(1 - OCs[id] * kO - Math.max(0, c) * kC, 0.45, 1);
      if (!occ || occ[id] <= 0) {
        mean += RAW[id];
        cnt++;
      }
    }
  mean = clamp(mean / Math.max(1, cnt), 0.8, 1.05);
  //
  for (let i = 0; i < N; i++) SUN[i] = clamp(MID * lerp(1, RAW[i] / mean, lit), 0, 1);
  Fd.lit = lit;
  Fd.mid = MID;
}

//
function field(W, Hh, cell, L, fill, o) {
  const Fd = new Field(W, Hh, cell),
    N = Fd.H.length;
  Fd.F = new Float32Array(N);
  Fd.busy = new Float32Array(N);
  Object.assign(Fd, o);
  const hl = Math.hypot(L[0], L[1]);
  const f = L[2] > 0.05 && hl > 0.05 ? [L[0] / hl, L[1] / hl] : fill;
  const fl = Math.hypot(f[0], f[1]) || 1;
  Fd.light = [f[0] / fl, f[1] / fl];
  return Fd;
}

/*                                                                                         */
export const gainOf = (s, k) => Math.max(0, 1 + (s - 1) * k);

/* 
                                                                                               
                                                                       
 */
export function formShell(ctx) {
  if (ctx.cache?.form) return ctx.cache.form;
  const { spec, shape, FACES, sun, feet, seen, inFrame, o = {} } = ctx,
    { h, core, z0, bay } = shape.layout;
  const far = !!o.far,
    S = o.strength ?? 1,
    Z = far ? 1.5 : 1;
  //
  const gB = gainOf(S, o.kBumper ?? (far ? 0.5 : 0.9)) * (o.gain ?? 1),
    gC = gainOf(S, o.kCover ?? 0.8) * (o.gain ?? 1),
    gE = gainOf(S, o.kEdge ?? (far ? 0.4 : 0.7)) * (o.gain ?? 1),
    gF = gainOf(S, o.kFine ?? 0.6);
  const more = Math.max(0, gB - 1),
    gV = S > 1 ? 1 + 0.65 * more : gB,
    wK = 1 + 0.2 * more;
  const cell0 = o.cell ?? (far ? 0.0025 : 0.0015);
  const seed0 = Math.floor((spec.seed ?? 3) * 100) + 57;
  const clear = o.clear || (() => Infinity);
  const built = (id) => seen(id) > 0.5 && (!o.faces || o.faces.includes(id));
  const has = { '+y': built('+y'), '-y': built('-y'), '+x': built('+x'), '-x': built('-x'), '+z': built('+z') };
  //
  const rimOnly = (id) => !has[id] && (o.rims || []).includes(id);
  const on = (id) => has[id] || rimOnly(id),
    fr = on('+z');
  //
  const EDGE = (o.edge ?? 0.008) * gE * (far ? 1.0 : 1);
  const top = [
    [-0.14, 0.18, 0.7],
    [0.14, 0.14, 0.45],
  ];
  const left = [
    [0.13, 0.08, 1.0],
    [-0.06, 0.1, 0.65],
  ];
  const tent = (L, v) => {
    let s = 0;
    for (const [c, r, k] of L) {
      const d = Math.abs(v - c) / r;
      if (d < 1) {
        const q = 1 - d;
        s += k * q * q * (3 - 2 * q);
      }
    }
    return s;
  };
  const edgeAt = (q) => {
    if (q[2] < core) return 0;
    const ex = smooth(h[0] - 0.1, h[0] - 0.01, Math.abs(q[0])),
      ey = smooth(h[1] - 0.1, h[1] - 0.01, Math.abs(q[1]));
    const fx = on(q[0] > 0 ? '+x' : '-x'),
      fy = on(q[1] > 0 ? '+y' : '-y');
    let v = 0;
    const zf = smooth(core + 0.02, h[2] - 0.03, q[2]);
    if (fy && fr)
      v += tent(top, q[1] > 0 ? q[0] : -q[0]) * ey * zf * (1 - smooth(h[0] - 0.1, h[0] - 0.03, Math.abs(q[0])));
    if (fx && fr)
      v += tent(left, q[0] < 0 ? q[1] : -q[1]) * ex * zf * (1 - smooth(h[1] - 0.1, h[1] - 0.03, Math.abs(q[1])));
    v *= EDGE;
    if (!v) return 0;
    const room = clear(q);
    return room < 1 ? Math.min(v, Math.max(0, room)) * smooth(0, 0.03, room) : v;
  };
  const panels = {};
  const build = (F, kind) => {
    const name = kind + F.id,
      cell = cell0 * ((o.weight?.[name] ?? 1) < 0.7 ? 1.8 : 1),
      front = F.a === 2,
      ka = front ? 0 : F.a === 0 ? 1 : 0,
      kb = front ? 1 : 2;
    const a0 = -h[ka],
      b0 = front ? -h[1] : kind === 'cloth' ? z0 : core,
      b1 = front ? h[1] : kind === 'cloth' ? core : h[2];
    const W = 2 * h[ka],
      Hh = b1 - b0,
      R = rng(seed0 + FACES.indexOf(F) * 101 + (kind === 'cush' ? 7 : 0)),
      sd = (R() * 999) | 0;
    const q = (x, y) => {
      const p = [0, 0, 0];
      p[ka] = x + a0;
      p[kb] = y + b0;
      p[F.a] = F.s * h[F.a];
      return p;
    };
    const L = [sun[ka], sun[kb], sun[F.a] * F.s];
    const out = [0, 0, 0];
    out[F.a] = F.s;
    if (rimOnly(F.id)) {
      const Fd = new Field(W, Hh, 0.005);
      Fd.CALM = new Float32Array(Fd.H.length);
      Fd.fill((x, y) => edgeAt(q(Math.min(W, x), Math.min(Hh, y))));
      return { name, F, Fd, W, Hh, q, out, forced: [[], []], weight: 0.5, top: 0, low: 0, ka, kb, rim: true };
    }
    const cush = kind === 'cush',
      G = (cush ? gB : gC) * (far ? (cush ? 1.0 : 1.5) : 1);
    const Fd = field(W, Hh, cell, L, front ? [-0.5, 0.85] : F.a === 0 ? [0.8, 0.6] : [-0.45, 0.9], {
      G,
      GV: cush ? gV * (far ? 1.0 : 1) : G,
      FG: gF * (far ? 1.5 : 1) * (cush ? 1 : 0.8),
      minW: far ? 0.007 : 0.004,
      fineN: far ? 0.45 : 1,
      fineL: far ? 1.6 : 1,
    });
    const N = Fd.H.length,
      each = (f) => {
        for (let j = 0; j < Fd.ny; j++)
          for (let i = 0; i < Fd.nx; i++) f(Math.min(W, i * cell), Math.min(Hh, j * cell), j * Fd.nx + i);
      };
    //
    const coarse = (f, st = 0.01) => {
      const C = new Field(W, Hh, st);
      for (let j = 0; j < C.ny; j++)
        for (let i = 0; i < C.nx; i++) C.H[j * C.nx + i] = f(Math.min(W, i * st), Math.min(Hh, j * st));
      return C;
    };
    const ROOM = coarse((x, y) => Math.min(0.2, clear(q(x, y))), 0.01);
    const B = new Float32Array(N),
      occ = new Float32Array(N),
      M = new Float32Array(N);
    const across = Math.atan2(Fd.light[1], Fd.light[0]) + Math.PI / 2;
    const lim = (v, m) => m * Math.tanh(v / m);
    let dir = across,
      spread = 1.4,
      maxH,
      E = null;
    if (cush) {
      const LOFT = (o.loft ?? (front ? 0.01 : 0.004)) * (front ? 1 + 0.5 * more : G) * (front && G < 1 ? G : 1);
      const rim = (x, y) => (front ? Math.min(x, W - x, y, Hh - y) : Math.min(x, W - x, y - 0.014, Hh - y));
      const NZ = coarse((x, y) => fbm(x * 4 + 3, y * 4, sd));
      each((x, y, k) => {
        const d = Math.max(0, rim(x, y)),
          a = smooth(0, front ? 0.14 : 0.06, d);
        B[k] = LOFT * a * (0.5 + NZ.at(x, y));
      });
      if (front) {
        const X = (v) => (v / 0.7) * W,
          Y = (v) => Hh - (v / 0.5) * Hh,
          f = (x0, y0, x1, y1, w, amp, oo) => fold(Fd, X(x0), Y(y0), X(x1), Y(y1), w, amp, R, oo);
        //
        //
        //
        const P = (x0, y0, x1, y1, w, amp, oo = {}) =>
          f(x0, y0, x1, y1, w * wK, amp, {
            rise: 0.12,
            fall: 0.6,
            grow: [0.75, 1.3],
            wide: 2.4,
            wv: 0.35,
            kink: 0.02,
            kinks: 2,
            taper: 0.35,
            dip: 0.25,
            cv: amp < 0 ? 0.75 : 0.4,
            forks: 1,
            depth: 1,
            f0: 0.35,
            f1: 0.62,
            fa: 0.8,
            fine: 1.1,
            ...oo,
          });
        //
        P(0.01, 0.03, 0.38, 0.105, 0.03, -0.026, {
          bend: -0.06,
          forks: 2,
          fork: -1,
          f0: 0.3,
          f1: 0.65,
          fa: 0.8,
          cv: 0.8,
        });
        P(0.0, 0.075, 0.45, 0.23, 0.03, 0.025, {
          bend: 0.08,
          forks: 2,
          fork: -1,
          depth: 2,
          f0: 0.3,
          f1: 0.65,
          cv: 0.35,
          dip: 0.3,
        });
        P(0.0, 0.125, 0.23, 0.3, 0.03, -0.023, { bend: 0.08, forks: 1, fork: -1, wide: 2.3 });
        P(0.0, 0.24, 0.15, 0.33, 0.026, 0.014, { bend: 0.04, forks: 0 });
        //
        P(0.27, 0.02, 0.57, 0.2, 0.032, 0.02, {
          bend: -0.08,
          forks: 2,
          fork: -1,
          f0: 0.35,
          rise: 0.28,
          dip: 0.3,
          grow: [0.9, 1.3],
        });
        P(0.46, 0.02, 0.64, 0.13, 0.032, -0.016, { bend: -0.06, forks: 0, rise: 0.28, grow: [0.9, 1.3] });
        //
        P(0.7, 0.22, 0.56, 0.32, 0.032, 0.014, { bend: 0.06, forks: 1, fork: -1, fa: 0.7 });
        //
        P(0.0, 0.47, 0.32, 0.37, 0.032, 0.018, { bend: -0.06, forks: 1, fork: 1, fa: 0.7 });
        P(0.7, 0.47, 0.52, 0.37, 0.036, -0.011, { bend: 0.06, forks: 0, cv: 0.5 });
        dir = -0.4;
        spread = 1.2;
        gathers(Fd, 0.04, Hh - 0.03, W * 0.8, Hh - 0.03, -1, R, { len: 0.08, lean: 1.1, k: 0.8 });
        gathers(Fd, 0.03, Hh * 0.35, 0.03, Hh - 0.04, -1, R, { len: 0.08, lean: -0.5, k: 0.8 });
      } else {
        dir = 0.3;
        spread = 1.2;
        //
        const lay =
          F.a === 1
            ? [
                [0.04, 0.25, 0.3, 0.85, 1.0, 1],
                [0.3, 0.95, 0.42, 0.2, 0.8, -1],
                [0.5, 0.2, 0.74, 0.85, 1.1, 1],
                [0.8, 0.9, 0.95, 0.3, 0.8, -1],
              ]
            : [
                [0.06, 0.3, 0.42, 0.8, 0.9, 1],
                [0.52, 0.9, 0.76, 0.25, 0.8, -1],
                [0.8, 0.3, 0.97, 0.75, 0.7, 1],
              ];
        for (const [x0, y0, x1, y1, k, sg] of lay)
          fold(Fd, x0 * W, y0 * Hh, x1 * W, y1 * Hh, 0.024 * (far ? 1.2 : 1), sg * 0.011 * k, R, {
            wide: 2.2,
            forks: 1,
            depth: 1,
            rise: 0.25,
            fall: 0.55,
            bend: 0.05 * sg,
            kink: 0.02,
            dip: 0.2,
          });
        gathers(Fd, 0.03, 0.018, W - 0.03, 0.018, 1, R, { gap: 0.03, len: 0.05, lean: -0.6, k: 0.8 });
      }
      maxH = (front ? 0.025 * (G > 1 ? 1 + 0.55 * more : G) : 0.014 * G) + 1e-6;
      E = coarse((x, y) => edgeAt(q(x, y)), 0.005);
      each((x, y, k) => {
        const d = rim(x, y),
          m = (M[k] = smooth(front ? 0.006 : 0.004, front ? 0.04 : 0.03, d));
        Fd.H[k] =
          (B[k] + lim(Fd.H[k], Fd.H[k] < 0 && front ? 0.027 * gV + 1e-6 : maxH)) *
          m *
          (front ? 1 : smooth(0.012, 0.05, y));
      });
    } else {
      const FT = feet(F.id)
        .map((f) => {
          const c = [0, 0, 0],
            e = [0, 0, 0];
          c[F.u] = f.u;
          c[F.v] = f.v;
          e[F.u] = f.hu;
          e[F.v] = f.hv;
          const tp =
            f.name === 'seamc'
              ? 0.003
              : f.name === 'label' || f.name === 'tag'
                ? 0.004
                : f.name === 'web'
                  ? 0.008
                  : (f.top ?? 0.01);
          return { x: c[ka] - a0, y: c[kb] - b0, hx: e[ka], hy: e[kb], top: tp, name: f.name };
        })
        .filter((f) => f.y + f.hy > 0 && f.y - f.hy < Hh);
      const all = [
        ...FT,
        { x: W / 2, y: Hh, hx: W, hy: 0.015, top: 0.007 },
        { x: W / 2, y: 0.012, hx: W, hy: 0.012, top: 0.005 },
      ];
      const dist = (x, y) => {
        let d = Math.min(x, W - x) - 0.012;
        for (const f of all) {
          const dx = Math.abs(x - f.x) - f.hx,
            dy = Math.abs(y - f.y) - f.hy;
          const e = dx > 0 && dy > 0 ? Math.sqrt(dx * dx + dy * dy) : Math.max(dx, dy);
          if (e < d) d = e;
        }
        return d;
      };
      const Dd = new Float32Array(N),
        LOFT = (o.cover ?? 0.008) * G,
        NZ = coarse((x, y) => fbm(x * 7, y * 7, sd));
      const DC = coarse(dist, 0.004);
      each((x, y, k) => {
        const d = (Dd[k] = DC.at(x, y)),
          a = clamp(d / 0.04);
        B[k] = LOFT * (1 - (1 - a) ** 2) * (0.6 + 0.8 * NZ.at(x, y));
        if (d < 0)
          for (const f of all)
            if (Math.abs(x - f.x) < f.hx && Math.abs(y - f.y) < f.hy) occ[k] = Math.max(occ[k], f.top);
      });
      const run = (x, y, a, max) => {
        let t = 0.012;
        const dx = Math.cos(a),
          dy = Math.sin(a);
        for (; t < max; t += 0.005) if (dist(x + dx * t, y + dy * t) < 0.003) break;
        return t;
      };
      const pull = (x, y, a, max, amp, oo = {}) => {
        const l = run(x, y, a, max) * 0.97;
        if (l < 0.03) return false;
        const k = clamp(l / 0.1, 0.7, 1.1);
        fold(Fd, x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 0.014 * k * (far ? 1.2 : 1), amp * k, R, {
          rise: 0.2,
          fall: 0.55,
          forks: l > 0.09 ? 1 : 0,
          depth: 1,
          fine: 0.8,
          wide: 1.8,
          dip: 0.2,
          cv: 0.6,
          ...oo,
        });
        return true;
      };
      //
      const placed = [],
        want = Math.round((W * Hh) / 0.018);
      const cand = [];
      for (let i = 0; i < 400; i++) {
        const x = R() * W,
          y = R() * Hh,
          d = dist(x, y);
        if (d > 0.012) cand.push([x, y, d + R() * 0.01]);
      }
      cand.sort((a, b) => b[2] - a[2]);
      for (const [x, y] of cand) {
        if (placed.length >= want) break;
        if (placed.some((p) => Math.hypot(p[0] - x, p[1] - y) < 0.07)) continue;
        let best = null;
        for (let t = 0; t < 8; t++) {
          const a = t < 4 ? across + (t - 1.5) * 0.35 : ((t - 4) * Math.PI) / 4 + 0.3,
            l1 = run(x, y, a, 0.13),
            l2 = run(x, y, a + Math.PI, 0.13),
            sc = (l1 + l2) * (t < 4 ? 1.35 : 1);
          if (!best || sc > best[0]) best = [sc, a, l1, l2];
        }
        const [, a, l1, l2] = best;
        if (l1 + l2 < 0.045) continue;
        placed.push([x, y]);
        const s = placed.length % 2 === 1;
        pull(x - Math.cos(a) * l2 * 0.92, y - Math.sin(a) * l2 * 0.92, a, l1 + l2, s ? 0.01 : -0.01, {
          rise: 0.2,
          fall: 0.45,
        });
      }
      //
      for (const f of FT) {
        const long = Math.max(f.hx, f.hy) > 2.5 * Math.min(f.hx, f.hy);
        if (long) {
          const ax = f.hx > f.hy,
            hl = ax ? f.hx : f.hy,
            hs = ax ? f.hy : f.hx;
          for (const s of [-1, 1])
            for (let t = -hl + R() * 0.08; t < hl; t += (0.1 + R() * 0.1) * Z) {
              const x = ax ? f.x + t : f.x + s * hs,
                y = ax ? f.y + s * hs : f.y + t,
                a = (ax ? (s * Math.PI) / 2 : s > 0 ? 0 : Math.PI) + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.5),
                l = 0.07 + R() * 0.08;
              if (x < 0 || y < 0 || x > W || y > Hh) continue;
              pull(x, y, a, l, -0.007);
            }
        } else if (Math.max(f.hx, f.hy) > 0.018)
          for (const [sx, sy] of [
            [1, 1],
            [-1, 1],
            [1, -1],
            [-1, -1],
          ]) {
            const r = R(),
              j = (R() - 0.5) * 0.7,
              l = 0.08 + R() * 0.1;
            if (r < 0.45) pull(f.x + sx * f.hx, f.y + sy * f.hy, Math.atan2(sy, sx) + j, l, r < 0.2 ? 0.008 : -0.008);
          }
      }
      maxH = 0.014 * G + 1e-6;
      each((x, y, k) => {
        const d = Dd[k],
          m = (M[k] = smooth(0, 0.018, d) * smooth(0.004, 0.02, Math.min(x, W - x, y, Hh - y)));
        const v = B[k] + lim(Fd.H[k], maxH);
        Fd.H[k] = (v < 0 ? lim(v, 0.008 * Math.max(1, G)) : lim(v, 0.022 * G + 1e-6)) * m;
      });
    }
    const BS = coarse((x, y) => Fd.at(x, y, Fd.busy), 0.006);
    BS.H = BS.blur(0.03);
    for (let i = 0; i < BS.H.length; i++) BS.H[i] = Math.min(1, BS.H[i] * 2.5);
    Fd.busyS = BS;
    crinkle(Fd, W, Hh, R, dir, spread, Math.round(((W * Hh) / 0.014) * Fd.fineN));
    //
    const CALM = new Float32Array(N),
      ALL = new Float32Array(N);
    const calm = !cush && shape.folds ? (o.calm ?? 0.8) : 0;
    const CC = calm
      ? coarse((x, y) => {
          const p = q(x, y),
            w = p[ka];
          if (h[ka] - Math.abs(w) < 0.03) return 0;
          let k = 1;
          if (F.a === 1)
            for (const s of shape.straps || [])
              k = Math.min(k, smooth(spec.strapW * 0.4, spec.strapW * 0.5 + 0.05, Math.abs(p[0] - s)));
          return pullAt(shape.folds, F.id, w, p[2]) * k;
        }, 0.005)
      : null;
    //
    const OUT = front && inFrame ? coarse((x, y) => clamp((inFrame(q(x, y)) - 0.6) / 0.4), 0.02) : null;
    let hi = 0,
      lo = 0;
    const ZC = new Float32Array(N),
      gk = o.geo ?? 1,
      sink = o.sink ?? (front ? 0.01 : 0.003),
      gmax = cush ? (front ? 1 : 0.6) : 1;
    each((x, y, k) => {
      const room = ROOM.at(x, y);
      let v = Fd.H[k],
        f = Fd.F[k] * M[k],
        c = CC ? -CC.at(x, y) * calm * M[k] : 0;
      if (room < 0.15) {
        const free = smooth(0.004, 0.05, room),
          cap = Math.max(0, room);
        v = v > 0 ? (cap <= 0 ? 0 : cap * Math.tanh(v / cap)) : v * free;
        f *= 0.35 + 0.65 * free;
        c *= free;
      }
      if (E) v += E.at(x, y);
      //
      ZC[k] = v;
      ALL[k] = v + f;
      const seenK = OUT ? OUT.at(x, y) : 1;
      let g = v * gk * gmax * lerp(0.6, 1, seenK) + c;
      if (g < 0) g = sink > 0 ? lim(g, sink * lerp(0.3, 1, seenK)) : 0;
      Fd.H[k] = g;
      if (g > hi) hi = g;
      if (v < lo) lo = v;
    });
    const high = L[2] > 0.7;
    //
    const lift = 1 + (far ? 0.6 : 0.8) * more;
    bake(Fd, ALL, ZC, L, cush ? null : occ, {
      rake: o.rake ?? 0.85,
      kD: (o.kD ?? (high ? (cush ? (front ? 1.3 : 1.1) : 1.0) : 0.35)) * lift,
      tilt: (o.tilt ?? (high ? (cush ? 1.3 : 1.2) : 1)) * (1 + 0.25 * more),
      kS: (o.kS ?? (high ? (cush ? (front ? 0.45 : 0.4) : 0.3) : 0.3)) * (1 + 0.4 * more),
      down: cush ? (front ? 0.6 : 0.55) + 0.12 * more : 0.45,
      reach: 0.03 * Math.min(1.2, Math.max(1, G)),
      kO: 0.9 / (1 + 0.6 * more),
      kC: 40 / (1 + 0.6 * more),
    });
    //
    const SM = blurOf(Fd, Fd.H, far ? 0.006 : 0.004),
      nx = Fd.nx,
      ny = Fd.ny;
    Fd.MX = new Float32Array(N);
    Fd.MY = new Float32Array(N);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const id = j * nx + i,
          ia = i > 0 ? 1 : 0,
          ib = i < nx - 1 ? 1 : 0,
          ja = j > 0 ? 1 : 0,
          jb = j < ny - 1 ? 1 : 0;
        Fd.MX[id] = (SM[id + ib] - SM[id - ia]) / ((ia + ib) * cell);
        Fd.MY[id] = (SM[id + jb * nx] - SM[id - ja * nx]) / ((ja + jb) * cell);
      }
    const forced = [[], []];
    if (F.a === 0 && !cush) {
      forced[0] = [bay.y0 - 0.006, bay.y0 + 0.01, bay.y1 - 0.01, bay.y1 + 0.006].map((v) => v - a0);
      forced[1] = [bay.z0 - 0.006, bay.z0 + 0.01, bay.z1 - 0.01, bay.z1 + 0.006].map((v) => v - b0);
    }
    Fd.CALM = CALM;
    Fd.F = Fd.busy = Fd.busyS = Fd.C = null;
    return { name, F, Fd, W, Hh, q, out, forced, weight: o.weight?.[name] ?? 1, top: hi, low: lo, ka, kb, a0, b0 };
  };
  for (const F of FACES) {
    if (F.id === '-z') continue;
    if (rimOnly(F.id)) {
      panels['cush' + F.id] = build(F, 'cush');
      continue;
    }
    if (!built(F.id)) continue;
    for (const kind of F.id === '+z' || o.only === 'cush' ? ['cush'] : ['cloth', 'cush'])
      panels[kind + F.id] = build(F, kind);
  }
  const form = {
    panels,
    has: (n) => !!panels[n],
    lift: edgeAt,
    map: null,
    slot: far ? 1 : 0,
    h,
    /*                                                */
    mesh(K, budget) {
      const list = Object.values(panels).map((P) => ({
        P,
        M: plan(P, P.rim ? 0.03 : far ? 0.024 : 0.016, 2, P.rim ? null : inFrame, !!form.map || P.rim),
      }));
      let lo = 0.0001,
        hi = 0.01,
        tol = 0.001;
      for (let i = 0; i < 14; i++) {
        tol = Math.sqrt(lo * hi);
        let n = 0;
        for (const { M } of list) n += M.count(tol);
        if (n > budget) lo = tol;
        else hi = tol;
        if (Math.abs(n - budget) < budget * 0.04) break;
      }
      tol = Math.max(tol, o.tol ?? (far ? 0.0008 : 0.0004));
      for (const { P, M } of list) emit(K, P, M, tol, shape, form.map);
      return tol;
    },
  };
  if (ctx.cache) ctx.cache.form = form;
  return form;
}

//
/*
 */
const AW = 1024;
export function atlas() {
  const A = (globalThis[Symbol.for('lodhard.atlas')] ||= {
    w: AW,
    h: AW,
    data: new Uint8Array(AW * AW * 4),
    on: false,
    used: 0,
    fresh: true,
    taken: new Set(),
  });
  if (A.fresh) {
    A.fresh = false;
    for (let i = 0; i < A.data.length; i += 4) {
      A.data[i] = A.data[i + 1] = 128;
      A.data[i + 2] = Math.round(MID * 255);
      A.data[i + 3] = 255;
    }
  }
  return A;
}
/*                                                                                           */
export function pack(form) {
  const A = atlas();
  if (form.map) return true;
  const list = Object.values(form.panels).filter((P) => !P.rim),
    S = SLOTS[form.slot];
  if (
    A.taken.has(form.slot) ||
    list.some((P) => !S.r[P.name]) ||
    Math.abs(form.h[0] - 0.35) > 0.01 ||
    Math.abs(form.h[1] - 0.25) > 0.01
  )
    return false;
  A.taken.add(form.slot);
  const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
  for (const P of list) {
    const { Fd, F } = P,
      [u0, v0, u1, v1, ox, oy] = S.r[P.name],
      k = S.k,
      sw = F.u !== P.ka;
    const w = Math.ceil((u1 - u0) * k),
      hh = Math.ceil((v1 - v0) * k);
    const { nx, ny, cell, SUN, AO } = Fd,
      RX = Fd.GX.map((g, i) => g - Fd.MX[i]),
      RY = Fd.GY.map((g, i) => g - Fd.MY[i]),
      R0 = sw ? RY : RX,
      R1 = sw ? RX : RY,
      D = A.data;
    const s0 = (0.5 * F.us) / SLOPE,
      s1 = (0.5 * F.vs) / SLOPE;
    for (let j = -3; j < hh + 3; j++) {
      const v = clamp(v0 + (j + 0.5) / k, v0, v1) * F.vs;
      for (let i = -3; i < w + 3; i++) {
        const u = clamp(u0 + (i + 0.5) / k, u0, u1) * F.us;
        const fx = clamp(((sw ? v : u) - P.a0) / cell, 0, nx - 1.001),
          fy = clamp(((sw ? u : v) - P.b0) / cell, 0, ny - 1.001),
          ci = fx | 0,
          cj = fy | 0,
          a = fx - ci,
          b = fy - cj,
          c = cj * nx + ci,
          id = ((oy + j) * AW + ox + i) * 4;
        const w0 = (1 - a) * (1 - b),
          w1 = a * (1 - b),
          w2 = (1 - a) * b,
          w3 = a * b;
        D[id] = b8(0.5 + s0 * (R0[c] * w0 + R0[c + 1] * w1 + R0[c + nx] * w2 + R0[c + nx + 1] * w3));
        D[id + 1] = b8(0.5 + s1 * (R1[c] * w0 + R1[c + 1] * w1 + R1[c + nx] * w2 + R1[c + nx + 1] * w3));
        D[id + 2] = b8(SUN[c] * w0 + SUN[c + 1] * w1 + SUN[c + nx] * w2 + SUN[c + nx + 1] * w3);
        D[id + 3] = b8(AO[c] * w0 + AO[c + 1] * w1 + AO[c + nx] * w2 + AO[c + nx + 1] * w3);
      }
    }
    P.e = MAP_E[form.slot];
    A.used += w * hh;
  }
  form.map = A;
  return true;
}

//
function axis(L, step, forced) {
  const n = Math.max(3, Math.round(L / step)),
    F = forced.filter((v) => v > step * 0.5 && v < L - step * 0.5),
    out = [0];
  for (let i = 1; i < n; i++) {
    const v = (L * i) / n;
    if (!F.some((f) => Math.abs(f - v) < step * 0.5)) out.push(v);
  }
  return [...out, ...F, L].sort((a, b) => a - b);
}

/*                                                           */
function plan(P, step, depth, inFrame, mapped) {
  const { Fd, W, Hh } = P,
    A = axis(W, step, P.forced[0]),
    B = axis(Hh, step, P.forced[1]),
    M = 1 << depth,
    na = A.length - 1,
    nb = B.length - 1,
    nx = na * M,
    ny = nb * M;
  const fine = (A, n) =>
    Float64Array.from({ length: n + 1 }, (_, i) => {
      const k = Math.min(A.length - 2, Math.floor(i / M));
      return A[k] + ((A[k + 1] - A[k]) * (i - k * M)) / M;
    });
  const X = fine(A, nx),
    Y = fine(B, ny),
    S = nx + 1,
    H = new Float32Array(S * (ny + 1)),
    E = mapped ? null : new Float32Array(S * (ny + 1));
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const k = j * S + i;
      H[k] = Fd.at(X[i], Y[j]) + Fd.at(X[i], Y[j], Fd.CALM);
      if (E) E[k] = (Fd.at(X[i], Y[j], Fd.SUN) + Fd.at(X[i], Y[j], Fd.AO)) * 0.006;
    }
  const err = [null, new Float32Array(nx * ny), new Float32Array(nx * ny)];
  const WT = new Float32Array(na * nb);
  for (let j = 0; j < nb; j++)
    for (let i = 0; i < na; i++) {
      const x = (A[i] + A[i + 1]) / 2,
        y = (B[j] + B[j + 1]) / 2;
      //
      const rimK = mapped ? 1 + 0.6 * (1 - smooth(0.02, 0.08, Math.min(x, W - x, Hh - y, P.F.a === 2 ? y : 1))) : 1;
      WT[j * na + i] = P.weight * rimK * (inFrame ? inFrame(P.q(x, y)) : 1);
    }
  const dev = (A, a, b, m) => Math.abs(A[m] - (A[a] + A[b]) * 0.5);
  for (let l = 1; l <= depth; l++) {
    const s = 1 << l,
      m = s >> 1;
    for (let j = 0; j < ny; j += s)
      for (let i = 0; i < nx; i += s) {
        const a = j * S + i,
          b = a + s,
          d = a + s * S,
          c = d + s,
          mid = a + m * S + m;
        let e = Math.max(
          dev(H, a, c, mid),
          dev(H, b, d, mid),
          dev(H, a, b, a + m),
          dev(H, d, c, d + m),
          dev(H, a, d, a + m * S),
          dev(H, b, c, b + m * S),
        );
        if (E) e = Math.max(e, dev(E, a, c, mid), dev(E, a, b, a + m), dev(E, a, d, a + m * S));
        e *= WT[((j / M) | 0) * na + ((i / M) | 0)];
        if (l > 1) {
          const q = err[l - 1],
            k = j * nx + i;
          e = Math.max(e, q[k], q[k + m], q[k + m * nx], q[k + m * nx + m]);
        }
        err[l][j * nx + i] = e;
      }
  }
  const cnt = (i, j, l, t) => {
    if (!l || err[l][j * nx + i] <= t) return 2;
    const m = 1 << (l - 1);
    return cnt(i, j, l - 1, t) + cnt(i + m, j, l - 1, t) + cnt(i, j + m, l - 1, t) + cnt(i + m, j + m, l - 1, t);
  };
  const count = (t) => {
    let n = 0;
    for (let j = 0; j < ny; j += M) for (let i = 0; i < nx; i += M) n += cnt(i, j, depth, t);
    return n * 1.2;
  };
  const leaves = (t) => {
    const Z = new Uint8Array(nx * ny);
    const mark = (i, j, s) => {
      for (let y = j; y < j + s; y++) Z.fill(s, y * nx + i, y * nx + i + s);
    };
    const go = (i, j, l) => {
      const s = 1 << l;
      if (l && err[l][j * nx + i] > t) {
        const m = s >> 1;
        go(i, j, l - 1);
        go(i + m, j, l - 1);
        go(i, j + m, l - 1);
        go(i + m, j + m, l - 1);
      } else mark(i, j, s);
    };
    for (let j = 0; j < ny; j += M) for (let i = 0; i < nx; i += M) go(i, j, depth);
    const at = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? 9 : Z[j * nx + i]);
    for (let j = 0; j < ny; j += M)
      for (let i = 0; i < nx; i += M) {
        if (Z[j * nx + i] < 4) continue;
        let need = false;
        for (let k = 0; k < 4 && !need; k++)
          need = at(i + k, j - 1) === 1 || at(i + k, j + 4) === 1 || at(i - 1, j + k) === 1 || at(i + 4, j + k) === 1;
        if (need)
          for (const [u, v] of [
            [0, 0],
            [2, 0],
            [0, 2],
            [2, 2],
          ])
            mark(i + u, j + v, 2);
      }
    return Z;
  };
  return { X, Y, nx, ny, S, H, M, count, leaves };
}

function emit(K, P, G, tol, shape, map) {
  const { Fd, W, Hh, q, F, out, name } = P,
    { X, Y, nx, ny, S, H, M } = G,
    Z = G.leaves(tol);
  const ca = nx / M + 1,
    cb = ny / M + 1,
    mk = () => new Float64Array(ca * cb * 3),
    BP = mk(),
    BN = mk(),
    BS = mk(),
    BU = mk(),
    BV = mk();
  for (let j = 0; j < cb; j++)
    for (let i = 0; i < ca; i++) {
      const x = X[i * M],
        y = Y[j * M],
        k = (j * ca + i) * 3,
        { p, n } = shape.at(q(x, y), 0),
        e = 0.008;
      const du = norm(sub(shape.at(q(Math.min(W, x + e), y)).p, shape.at(q(Math.max(0, x - e), y)).p)),
        dv = norm(sub(shape.at(q(x, Math.min(Hh, y + e))).p, shape.at(q(x, Math.max(0, y - e))).p));
      let nn = norm(cross(du, dv), n);
      if (dot(nn, n) < 0) nn = mul(nn, -1);
      BP.set(p, k);
      BN.set(n, k);
      BS.set(nn, k);
      BU.set(du, k);
      BV.set(dv, k);
    }
  const base = (A, fi, fj) => {
    const i = Math.min(ca - 2, (fi / M) | 0),
      j = Math.min(cb - 2, (fj / M) | 0),
      u = fi / M - i,
      v = fj / M - j,
      k = (j * ca + i) * 3,
      k2 = k + ca * 3,
      r = [0, 0, 0];
    for (let c = 0; c < 3; c++)
      r[c] = (A[k + c] * (1 - u) + A[k + 3 + c] * u) * (1 - v) + (A[k2 + c] * (1 - u) + A[k2 + 3 + c] * u) * v;
    return r;
  };
  const g = K.g(name),
    base0 = g.I.length,
    V = new Int32Array(S * (ny + 1)).fill(-1);
  const node = (i, j) => {
    const k = j * S + i;
    if (V[k] >= 0) return V[k];
    const x = X[i],
      y = Y[j],
      border = i === 0 || j === 0 || i === nx || j === ny;
    let p, n;
    if (border) {
      const s = shape.at(q(x, y), H[k]);
      p = s.p;
      n = norm(base(BS, i, j));
    } else {
      p = mad(base(BP, i, j), norm(base(BN, i, j)), H[k]);
      n = norm(base(BS, i, j));
    }
    const p3 = q(x, y),
      ao0 = 0.82 + 0.18 * smooth(0, 0.04, Math.min(shape.h[F.u] - Math.abs(p3[F.u]), shape.h[F.v] - Math.abs(p3[F.v])));
    if (P.rim) return (V[k] = K.v(g, p, n, p3[F.u] * F.us, p3[F.v] * F.vs, ao0, 100));
    if (map) {
      n = norm(mad(mad(n, base(BU, i, j), -Fd.at(x, y, Fd.MX)), base(BV, i, j), -Fd.at(x, y, Fd.MY)));
      return (V[k] = K.v(g, p, n, p3[F.u] * F.us, p3[F.v] * F.vs, ao0, P.e));
    }
    //
    n = norm(mad(mad(n, base(BU, i, j), -Fd.at(x, y, Fd.GX)), base(BV, i, j), -Fd.at(x, y, Fd.GY)));
    const ao = Fd.at(x, y, Fd.AO),
      sh = clamp((Fd.mid - Fd.at(x, y, Fd.SUN)) * 1.6 + (1 - ao) * 0.8, -1, 1);
    return (V[k] = K.v(g, p, n, p3[F.u] * F.us, p3[F.v] * F.vs, ao0 * ao, 20 + 8 * sh));
  };
  const at = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? 255 : Z[j * nx + i]);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const s = Z[j * nx + i];
      if (i % s || j % s) continue;
      const a = node(i, j),
        b = node(i + s, j),
        c = node(i + s, j + s),
        d = node(i, j + s);
      const cutd = (i0, j0, di, dj, oi, oj) => {
        for (let k = 0; k < s; k++) if (at(i0 + di * k + oi, j0 + dj * k + oj) < s) return true;
        return false;
      };
      const side =
        s > 1
          ? [
              cutd(i, j, 1, 0, 0, -1),
              cutd(i + s, j, 0, 1, 0, 0),
              cutd(i + s, j + s, -1, 0, -1, 0),
              cutd(i, j + s, 0, -1, -1, -1),
            ]
          : null;
      if (!side || !(side[0] || side[1] || side[2] || side[3])) {
        const k = j * S + i;
        if (Math.abs(H[k] - H[k + s * S + s]) < Math.abs(H[k + s] - H[k + s * S])) g.I.push(a, b, c, a, c, d);
        else g.I.push(a, b, d, b, c, d);
        continue;
      }
      const R = [a],
        run = (i0, j0, di, dj, oi, oj) => {
          let k = Math.min(s, at(i0 + oi, j0 + oj));
          while (k < s) {
            R.push(node(i0 + di * k, j0 + dj * k));
            k += at(i0 + di * k + oi, j0 + dj * k + oj);
          }
        };
      if (side[0]) run(i, j, 1, 0, 0, -1);
      R.push(b);
      if (side[1]) run(i + s, j, 0, 1, 0, 0);
      R.push(c);
      if (side[2]) run(i + s, j + s, -1, 0, -1, 0);
      R.push(d);
      if (side[3]) run(i, j + s, 0, -1, -1, -1);
      const m = node(i + (s >> 1), j + (s >> 1));
      for (let k = 0; k < R.length; k++) g.I.push(m, R[k], R[(k + 1) % R.length]);
    }
  let w = 0;
  const Q = g.P;
  for (let t = base0; t < g.I.length; t += 3 * 7) {
    const a = g.I[t] * 3,
      b = g.I[t + 1] * 3,
      c = g.I[t + 2] * 3;
    const ux = Q[b] - Q[a],
      uy = Q[b + 1] - Q[a + 1],
      uz = Q[b + 2] - Q[a + 2],
      vx = Q[c] - Q[a],
      vy = Q[c + 1] - Q[a + 1],
      vz = Q[c + 2] - Q[a + 2];
    w += (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2];
  }
  if (w < 0)
    for (let t = base0; t < g.I.length; t += 3) {
      const z = g.I[t + 1];
      g.I[t + 1] = g.I[t + 2];
      g.I[t + 2] = z;
    }
}

/*
 */
export function webbing(K, op, idx, o = {}) {
  const W4 = op.nu + 1,
    n = op.nv,
    C = [],
    N = [],
    A = [],
    Ls = [];
  for (let j = 0; j <= n; j++) {
    const l = op.V[j * W4 + 1],
      r = op.V[j * W4 + 2];
    C.push(mul(add(l[0], r[0]), 0.5));
    N.push(l[1]);
    A.push(norm(sub(r[0], l[0])));
    Ls.push(l[3]);
  }
  const hw = Math.abs(op.V[0][2]),
    th = (o.thick ?? 0.005) * 1.5,
    drop = Math.max(th, o.drop ?? 0.012),
    step = o.step ?? 0.02;
  const st = [];
  for (let j = 0; j < n; j++) {
    const m = o.fine(C[j]) ? Math.max(1, Math.round((Ls[j + 1] - Ls[j]) / step)) : 1;
    for (let i = 0; i < m; i++) st.push([j, i / m]);
  }
  st.push([n - 1, 1]);
  //
  const g = 0.72,
    gw = Math.min(0.0018 / hw, 0.1),
    gd = 0.0013;
  const half = o.plain
    ? [
        [1, -drop, 1, 0, 0.8, 1, -th],
        [1, -0.0015, 1, 0, 0.25, 0.95, -th / 2],
        [0.97, 0, 0.5, 0.85, 0, 0.9, 0],
      ]
    : [
        [1, -drop, 1, 0, 0.8, 1, -th],
        [1, -0.0018, 1, 0, 0.25, 0.95, -th / 2],
        [0.97, 0, 0.5, 0.85, 0, 0.9, 0],
        [g + gw, 0, 0, 1, 0, g + gw, 0],
        [g, -gd, 0, 1, 0.55, g, 0],
        [g - gw, 0, 0, 1, 0, g - gw, 0],
      ];
  const prof = [
    ...half.map((p) => [-p[0], p[1], -p[2], p[3], p[4], -p[5], p[6]]),
    [0, 0, 0, 1, 0, 0, 0],
    ...half.slice().reverse(),
  ];
  const S = st.map(([j, t]) => {
    const c = add(mul(C[j], 1 - t), mul(C[j + 1], t)),
      a = norm(add(mul(A[j], 1 - t), mul(A[j + 1], t)));
    const free = o.room ? smooth(0.005, 0.04, Math.min(o.room(c), o.room(mad(c, a, hw)), o.room(mad(c, a, -hw)))) : 1;
    return { c, a, nn: norm(add(mul(N[j], 1 - t), mul(N[j + 1], t))), s: lerp(Ls[j], Ls[j + 1], t), free };
  });
  K.grid(op.name, prof.length - 1, st.length - 1, (i, jj) => {
    const { c, a, nn, s, free } = S[jj],
      [x0, y0, na, nu, sh0, xb, yb] = prof[i],
      x = lerp(xb, x0, free),
      y = lerp(yb, y0, free),
      sh = sh0 * free;
    return [mad(mad(c, a, x * hw), nn, y), norm(add(mul(a, na), mul(nn, nu))), x * hw, s, 1 - 0.5 * sh, MADE_E(sh)];
  });
}
