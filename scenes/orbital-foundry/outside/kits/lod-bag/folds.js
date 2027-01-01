//
//
//
import { clamp, lerp, smooth, rng, noise3 } from './math.js';

/*                                                                                                                */
export function unfold(c) {
  const R = Math.min(0.16, c[1] * 0.75);
  const dir = (x, y, o) => {
    const ex = clamp((Math.abs(x) - (c[0] - R)) / R),
      ey = clamp((Math.abs(y) - (c[1] - R)) / R);
    const l = Math.hypot(ex, ey) || 1;
    o[0] = (Math.sign(x) * ex) / l;
    o[1] = (Math.sign(y) * ey) / l;
    return o;
  };
  const d = [0, 0];
  const to = (x, y, z, o = [0, 0]) => {
    const h = c[2] - z;
    if (h <= 1e-7) {
      o[0] = x;
      o[1] = y;
      return o;
    }
    dir(x, y, d);
    o[0] = x + d[0] * h;
    o[1] = y + d[1] * h;
    return o;
  };
  return { to, ext: [c[0] + 2 * c[2], c[1] + 2 * c[2]] };
}

export class Canvas {
  constructor(ext, step) {
    this.x0 = -ext[0] - 0.02;
    this.y0 = -ext[1] - 0.02;
    this.st = step;
    this.W = Math.ceil((2 * -this.x0) / step) + 1;
    this.H = Math.ceil((2 * -this.y0) / step) + 1;
    this.n = this.W * this.H;
    this.layers = [0, 1, 2].map(() => ({
      ps: new Float32Array(this.n),
      pm: new Float32Array(this.n),
      ns: new Float32Array(this.n),
      nm: new Float32Array(this.n),
      add: new Float32Array(this.n),
    }));
    this.line = new Float32Array(this.n); //
    this.busy = new Float32Array(this.n); //
    this.tmpD = new Float32Array(this.n);
    this.tmpS = new Float32Array(this.n);
    this.tmpT = new Float32Array(this.n);
  }
  at(A, x, y) {
    let fx = (x - this.x0) / this.st,
      fy = (y - this.y0) / this.st;
    fx = fx < 0 ? 0 : fx > this.W - 1.001 ? this.W - 1.001 : fx;
    fy = fy < 0 ? 0 : fy > this.H - 1.001 ? this.H - 1.001 : fy;
    const i = fx | 0,
      j = fy | 0,
      a = fx - i,
      b = fy - j,
      k = j * this.W + i;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + this.W] * (1 - a) + A[k + this.W + 1] * a) * b;
  }
  /*                                                                                                  */
  height(l, mixK = 0.3) {
    const L = this.layers[l],
      o = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++)
      o[i] = L.add[i] + L.pm[i] + mixK * (L.ps[i] - L.pm[i]) + L.nm[i] + mixK * (L.ns[i] - L.nm[i]);
    return o;
  }
}

//
const hollow = (u, k) => (u >= 1 ? 0 : Math.pow(1 - u, k));

/* 
                             
                                                                               
                                                                                                                  
                                                                                                                          
 */
export function stroke(C, pts, h, w, o = {}) {
  const L = C.layers[o.layer ?? 1],
    type = o.type || 'pull',
    side = o.side || 1;
  const n = pts.length,
    S = [0];
  for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = S[n - 1];
  if (len < 1e-4 || !(h > 0)) return;
  const a0 = o.a0 ?? 0,
    a1 = o.a1 ?? 0,
    peak = o.peak ?? 0.35,
    w0 = o.w0 ?? 0.55,
    w1 = o.w1 ?? 0.6,
    wp = o.wp ?? 0.5;
  const crest = o.crest ?? 0.8,
    steep = o.steep ?? 0.32,
    back = o.back ?? 0.7,
    sharp = o.sharp ?? 1.5,
    lineK = o.line ?? 1;
  const reach = w * (type === 'draw' ? 2.0 : 1.6) * Math.max(1, w0, w1) + C.st * 2;
  let xa = 1e9,
    xb = -1e9,
    ya = 1e9,
    yb = -1e9;
  for (const p of pts) {
    xa = Math.min(xa, p[0]);
    xb = Math.max(xb, p[0]);
    ya = Math.min(ya, p[1]);
    yb = Math.max(yb, p[1]);
  }
  const i0 = Math.max(0, Math.floor((xa - reach - C.x0) / C.st)),
    i1 = Math.min(C.W - 1, Math.ceil((xb + reach - C.x0) / C.st));
  const j0 = Math.max(0, Math.floor((ya - reach - C.y0) / C.st)),
    j1 = Math.min(C.H - 1, Math.ceil((yb + reach - C.y0) / C.st));
  if (i1 < i0 || j1 < j0) return;
  const { tmpD, tmpS, tmpT, W, st } = C;
  for (let j = j0; j <= j1; j++) tmpD.fill(1e9, j * W + i0, j * W + i1 + 1);
  for (let s = 0; s < n - 1; s++) {
    const ax = pts[s][0],
      ay = pts[s][1],
      dx = pts[s + 1][0] - ax,
      dy = pts[s + 1][1] - ay,
      l2 = dx * dx + dy * dy || 1e-12,
      l = Math.sqrt(l2);
    const si0 = Math.max(i0, Math.floor((Math.min(ax, ax + dx) - reach - C.x0) / st)),
      si1 = Math.min(i1, Math.ceil((Math.max(ax, ax + dx) + reach - C.x0) / st));
    const sj0 = Math.max(j0, Math.floor((Math.min(ay, ay + dy) - reach - C.y0) / st)),
      sj1 = Math.min(j1, Math.ceil((Math.max(ay, ay + dy) + reach - C.y0) / st));
    for (let j = sj0; j <= sj1; j++) {
      const py = C.y0 + j * st - ay;
      for (let i = si0; i <= si1; i++) {
        const px = C.x0 + i * st - ax;
        let u = (px * dx + py * dy) / l2;
        const ur = u;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const ex = px - dx * u,
          ey = py - dy * u,
          d = ex * ex + ey * ey,
          k = j * W + i;
        if (d < tmpD[k]) {
          tmpD[k] = d;
          const cr = (dx * py - dy * px) / l;
          tmpS[k] = (cr < 0 ? -1 : 1) * Math.sqrt(d);
          //
          tmpT[k] = (S[s] + ((s === 0 && ur < 0) || (s === n - 2 && ur > 1) ? ur : u) * l) / len;
        }
      }
    }
  }
  const r2 = reach * reach,
    ph = o.ph || 0,
    wob = o.wob ?? 0.25,
    capL = Math.max(0.02, (w * 0.5) / len);
  const lineW = Math.max(C.st * 1.3, o.lineW ?? 0.004);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * W + i;
      if (tmpD[k] > r2) continue;
      let t = tmpT[k],
        cap = 1;
      if (t < 0) {
        cap = 1 + t / capL;
        t = 0;
      } else if (t > 1) {
        cap = 1 - (t - 1) / capL;
        t = 1;
      }
      if (cap <= 0) continue;
      //
      let e =
        t < peak
          ? lerp(a0, 1, Math.pow(t / peak, 0.8))
          : lerp(1, a1, Math.pow((t - peak) / (1 - peak), o.hold ? 1.2 + 2 * o.hold : 1.2));
      e *= cap * (1 - wob * 0.5 + wob * (0.5 + 0.5 * Math.sin(t * len * 38 + ph) * Math.sin(t * len * 17 + ph * 2.3)));
      if (e <= 0.002) continue;
      const ww = w * (t < wp ? lerp(w0, 1, t / wp) : lerp(1, w1, (t - wp) / (1 - wp)));
      const s = tmpS[k] * side,
        A = h * e;
      let v = 0,
        ln = 0;
      if (type === 'draw') {
        //
        //
        const ws = Math.max(ww * steep, st * 3),
          top = crest * A,
          bot = -A * (o.dip ?? 0.5),
          sh2 = o.sh2 ?? 0.3;
        const rise = (u) => u * (1.15 - 0.15 * u),
          fall = (u) => (u >= 1 ? 0 : (1 - u) * (1 - 0.45 * u));
        if (s < 0) {
          const q = -s;
          v = q < ws ? bot + (top - bot) * rise(q / ws) : top * fall((q - ws) / ww);
        } else {
          const wb = ww * back,
            t2 = top * sh2;
          v = s < wb ? bot + (t2 - bot) * rise(s / wb) : t2 * fall((s - wb) / (ww * 0.8));
        }
        ln = 1 - Math.abs(s) / lineW;
      } else if (type === 'pull') {
        //
        const ws = Math.max(ww * steep, st * 2.5),
          top = crest * A,
          bot = -A * (o.dip ?? 0.6);
        if (s < 0) {
          const q = -s;
          //
          if (q < ws) {
            const u = q / ws;
            v = bot + (top - bot) * (u * 0.55 + 0.45 * (1 - (1 - u) * (1 - u)));
          } else {
            const u = (q - ws) / ww;
            if (u < 1) {
              const g = 1 - u;
              v = top * (g * 0.7 + 0.3 * g * g * (3 - 2 * g));
            }
          }
        } else {
          const u = s / (ww * back);
          if (u < 1) {
            const g = 1 - u;
            v = bot * (0.4 * g * g + 0.6 * g);
          }
        }
        ln = 1 - Math.abs(s) / lineW;
      } else if (type === 'v') {
        v = -A * hollow(s < 0 ? -s / Math.max(ww * steep * 1.6, st * 1.6) : s / ww, sharp);
        if (o.crest) {
          const q = (-s - ww * steep * 1.6) / (ww * 0.9);
          if (q > -0.6 && q < 1) v += crest * A * (q < 0 ? 1 + q / 0.6 : 1 - q);
        }
        ln = 1 - Math.abs(s) / lineW;
      } else if (type === 'r') {
        v = A * hollow(s < 0 ? -s / Math.max(ww * steep * 1.6, st * 1.6) : s / ww, sharp);
        ln = 0;
      } else {
        //
        const ws = Math.max(ww * steep, st * 1.8);
        v = s < 0 ? A * hollow(-s / ws, 1) : A * hollow(s / ww, 1.1);
        ln = 0.6 * (1 - Math.abs(s + ws) / lineW);
      }
      if (v > 0) {
        L.ps[k] += v;
        if (v > L.pm[k]) L.pm[k] = v;
      } else if (v < 0) {
        L.ns[k] += v;
        if (v < L.nm[k]) L.nm[k] = v;
      }
      if (ln > 0) {
        const q = ln * lineK * clamp(A / 0.008, 0.25, 1);
        if (q > C.line[k]) C.line[k] = q;
      }
      const b =
        (1 -
          Math.abs(s + (type === 'pull' || type === 'draw' ? ww * steep * 0.5 : 0)) /
            Math.max(0.016, ww * (type === 'draw' ? 1.1 : 0.6))) *
        clamp(A / 0.006);
      if (b > C.busy[k]) C.busy[k] = b;
    }
}

/*                                       */
export function path(R, a, b, o = {}) {
  const n = o.n ?? 4,
    dx = b[0] - a[0],
    dy = b[1] - a[1],
    L = Math.hypot(dx, dy) || 1e-6,
    nx = -dy / L,
    ny = dx / L,
    out = [];
  const bend = o.bend ?? 0,
    kink = (o.kink ?? 0.04) * L;
  for (let i = 0; i <= n; i++) {
    let t = i / n;
    if (i > 0 && i < n) t += ((R() - 0.5) * 0.5) / n;
    const off = bend * Math.sin(Math.PI * t) + (i > 0 && i < n ? (R() - 0.5) * 2 * kink : 0);
    out.push([a[0] + dx * t + nx * off, a[1] + dy * t + ny * off]);
  }
  return out;
}
export function along(pts, t) {
  let L = 0;
  const S = [0];
  for (let i = 1; i < pts.length; i++) S.push((L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])));
  const s = clamp(t) * L;
  let i = 1;
  while (i < pts.length - 1 && S[i] < s) i++;
  const u = (s - S[i - 1]) / (S[i] - S[i - 1] || 1),
    dx = pts[i][0] - pts[i - 1][0],
    dy = pts[i][1] - pts[i - 1][1];
  return { p: [pts[i - 1][0] + dx * u, pts[i - 1][1] + dy * u], a: Math.atan2(dy, dx), L };
}

const hash = (i, j, s) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/*                                                                                                */
export function facets(x, y, cell, seed, ang = 0, stretch = 1) {
  const c = Math.cos(ang),
    s = Math.sin(ang);
  const u = (x * c + y * s) / (cell * stretch),
    v = (y * c - x * s) / cell;
  const i = Math.floor(u),
    j = Math.floor(v),
    fu = u - i,
    fv = v - j;
  const H = (a, b) => hash(a, b, seed) * 2 - 1;
  if (hash(i, j, seed + 9) < 0.5) {
    return fu + fv < 1
      ? H(i, j) + (H(i + 1, j) - H(i, j)) * fu + (H(i, j + 1) - H(i, j)) * fv
      : H(i + 1, j + 1) + (H(i, j + 1) - H(i + 1, j + 1)) * (1 - fu) + (H(i + 1, j) - H(i + 1, j + 1)) * (1 - fv);
  }
  return fu > fv
    ? H(i, j) + (H(i + 1, j) - H(i, j)) * fu + (H(i + 1, j + 1) - H(i + 1, j)) * fv
    : H(i, j) + (H(i, j + 1) - H(i, j)) * fv + (H(i + 1, j + 1) - H(i, j + 1)) * fu;
}

/*                             */
export function crumple(C, R, cx, cy, rad, h, o = {}) {
  const L = C.layers[o.layer ?? 0],
    seed = (R() * 1000) | 0,
    ang = o.ang ?? R() * 3,
    cell = o.cell ?? 0.03,
    asp = o.asp ?? 1;
  const i0 = Math.max(0, Math.floor((cx - rad * 1.3 - C.x0) / C.st)),
    i1 = Math.min(C.W - 1, Math.ceil((cx + rad * 1.3 - C.x0) / C.st));
  const j0 = Math.max(0, Math.floor((cy - rad * 1.3 - C.y0) / C.st)),
    j1 = Math.min(C.H - 1, Math.ceil((cy + rad * 1.3 - C.y0) / C.st));
  const ca = Math.cos(ang),
    sa = Math.sin(ang);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const x = C.x0 + i * C.st,
        y = C.y0 + j * C.st,
        dx = x - cx,
        dy = y - cy;
      const d =
        Math.hypot((dx * ca + dy * sa) / asp, dy * ca - dx * sa) / rad + (noise3(x * 14, y * 14, seed) - 0.5) * 0.6;
      if (d >= 1) continue;
      const m = 1 - smooth(0.35, 1, d),
        k = j * C.W + i;
      //
      const wx = x + (noise3(x * 9, y * 9, seed + 1) - 0.5) * cell * 0.9,
        wy = y + (noise3(x * 9, y * 9, seed + 2) - 0.5) * cell * 0.9;
      L.add[k] +=
        h * m * (facets(wx, wy, cell, seed, ang, 1.7) + 0.55 * facets(wx, wy, cell * 0.55, seed + 5, ang + 1.1, 1.5));
      const b = m * 0.8;
      if (b > C.busy[k]) C.busy[k] = b;
    }
  //
  const nc = o.n ?? 5;
  for (let q = 0; q < nc; q++) {
    const r = rad * 0.7 * Math.sqrt(R()),
      th = R() * 6.283,
      px = cx + Math.cos(th) * r,
      py = cy + Math.sin(th) * r;
    const a = ang + (R() - 0.5) * (o.spread ?? 2.2),
      l = rad * (0.5 + 0.8 * R());
    const p = path(
      R,
      [px - (Math.cos(a) * l) / 2, py - (Math.sin(a) * l) / 2],
      [px + (Math.cos(a) * l) / 2, py + (Math.sin(a) * l) / 2],
      { n: 3, kink: 0.12 },
    );
    const ty = R();
    stroke(C, p, h * (0.9 + 1.1 * R()), 0.012 + 0.014 * R(), {
      layer: o.layer ?? 0,
      type: ty < 0.5 ? 'v' : ty < 0.8 ? 'step' : 'r',
      side: R() < 0.5 ? 1 : -1,
      crest: ty < 0.25 ? 0.4 : 0,
      peak: 0.3 + 0.4 * R(),
      ph: R() * 6,
      line: 0.8,
    });
  }
}

/*                                                                                         */
export function block(C, cx, cy, a, b, rot, h, o = {}) {
  const L = C.layers[o.layer ?? 0],
    c = Math.cos(rot),
    s = Math.sin(rot),
    rad = Math.hypot(a, b),
    flat = o.flat ?? 0.45,
    tilt = o.tilt ?? 0;
  const i0 = Math.max(0, Math.floor((cx - rad - C.x0) / C.st)),
    i1 = Math.min(C.W - 1, Math.ceil((cx + rad - C.x0) / C.st));
  const j0 = Math.max(0, Math.floor((cy - rad - C.y0) / C.st)),
    j1 = Math.min(C.H - 1, Math.ceil((cy + rad - C.y0) / C.st));
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const dx = C.x0 + i * C.st - cx,
        dy = C.y0 + j * C.st - cy,
        u = (dx * c + dy * s) / a,
        v = (dy * c - dx * s) / b;
      const au = Math.abs(u),
        av = Math.abs(v),
        d = Math.max(au, av, (au + av) * 0.68) * 0.75 + Math.hypot(u, v) * 0.25;
      if (d >= 1) continue;
      const f = d < flat ? 1 : 1 - (d - flat) / (1 - flat);
      L.add[j * C.W + i] += h * (f * f * (3 - 2 * f) * 0.5 + f * 0.5) * (1 + tilt * u);
    }
}
