import { rnd, cl, ss, mix, nz } from './noise.js';
import { pieces, move, raster, blur, shadow, floored } from './raster.js';

function canvas(P, ppm, pad = 0.12) {
  const x0 = -pad,
    y0 = -pad,
    w = Math.ceil((P.w + 2 * pad) * ppm),
    h = Math.ceil((P.h + 2 * pad) * ppm),
    n = w * h;
  const M = {
    x0,
    y0,
    w,
    h,
    ppm,
    mul: new Float32Array(n * 3).fill(1),
    add: new Float32Array(n * 3),
    sx: new Float32Array(n),
    sy: new Float32Array(n),
    ao: new Float32Array(n).fill(1),
    sh: new Float32Array(n).fill(1),
    ex: new Float32Array(n),
  };
  return M;
}
const over = (M, k, c, t) => {
  if (t <= 0) return;
  if (t > 1) t = 1;
  const q = k * 3,
    s = 1 - t,
    A = M.mul,
    B = M.add;
  A[q] *= s;
  B[q] = B[q] * s + c[0] * t;
  A[q + 1] *= s;
  B[q + 1] = B[q + 1] * s + c[1] * t;
  A[q + 2] *= s;
  B[q + 2] = B[q + 2] * s + c[2] * t;
};
const gain = (M, k, r, g = r, b = r) => {
  const q = k * 3,
    A = M.mul,
    B = M.add;
  A[q] *= r;
  A[q + 1] *= g;
  A[q + 2] *= b;
  B[q] *= r;
  B[q + 1] *= g;
  B[q + 2] *= b;
};
const inSun = (P, s) => [
  s[0] * P.U[0] + s[1] * P.U[1] + s[2] * P.U[2],
  s[0] * P.V[0] + s[1] * P.V[1] + s[2] * P.V[2],
  s[0] * P.N[0] + s[1] * P.N[1] + s[2] * P.N[2],
];

function topAt(P, x) {
  const T = P.topPts;
  if (!T || T.length < 2) return P.h;
  if (x <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++)
    if (x <= T[i][0]) {
      const a = T[i - 1],
        b = T[i];
      return mix(a[1], b[1], (x - a[0]) / Math.max(b[0] - a[0], 1e-4));
    }
  return T[T.length - 1][1];
}
const band = (x, a, b, s = 0.15) => ss(a - s, a + s, x) * (1 - ss(b - s, b + s, x));

function fill(M, n = 4) {
  const { w, h, ID, mul, add, sx, sy, ao, sh, ex } = M,
    N = w * h,
    V = new Uint8Array(N);
  let front = new Int32Array(N),
    next = new Int32Array(N),
    nf = 0;
  for (let k = 0; k < N; k++) if (ID[k] >= 0) V[k] = 1;
  const copy = (k, s) => {
    const a = k * 3,
      b = s * 3;
    mul[a] = mul[b];
    mul[a + 1] = mul[b + 1];
    mul[a + 2] = mul[b + 2];
    add[a] = add[b];
    add[a + 1] = add[b + 1];
    add[a + 2] = add[b + 2];
    sx[k] = sx[s];
    sy[k] = sy[s];
    ao[k] = ao[s];
    sh[k] = sh[s];
    ex[k] = ex[s];
  };
  const take = (k, i, j) => {
    const s =
      i > 0 && V[k - 1] === 1
        ? k - 1
        : i < w - 1 && V[k + 1] === 1
          ? k + 1
          : j > 0 && V[k - w] === 1
            ? k - w
            : j < h - 1 && V[k + w] === 1
              ? k + w
              : -1;
    if (s < 0) return false;
    copy(k, s);
    V[k] = 2;
    return true;
  };
  if (n <= 0) return;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (!V[k] && take(k, i, j)) front[nf++] = k;
    }
  for (let f = 0; f < nf; f++) V[front[f]] = 1;
  for (let it = 1; it < n && nf; it++) {
    let nn = 0;
    for (let f = 0; f < nf; f++) {
      const k = front[f],
        i = k % w,
        j = (k - i) / w;
      if (i > 0 && !V[k - 1] && take(k - 1, i - 1, j)) next[nn++] = k - 1;
      if (i < w - 1 && !V[k + 1] && take(k + 1, i + 1, j)) next[nn++] = k + 1;
      if (j > 0 && !V[k - w] && take(k - w, i, j - 1)) next[nn++] = k - w;
      if (j < h - 1 && !V[k + w] && take(k + w, i, j + 1)) next[nn++] = k + w;
    }
    for (let f = 0; f < nn; f++) V[next[f]] = 1;
    const t = front;
    front = next;
    next = t;
    nf = nn;
  }
}

function total(A, ID, mask) {
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  for (let k = 0; k < ID.length; k++)
    if (ID[k] >= 0 && (!mask || mask(k))) {
      n++;
      r += A[k * 3];
      g += A[k * 3 + 1];
      b += A[k * 3 + 2];
    }
  return { s: [r, g, b], n };
}
function mean(M) {
  const { s, n } = total(M.add, M.ID);
  M.mean = s.map((v) => v / Math.max(n, 1));
}

export function wall(g, pid, P, C, sun, base) {
  const S = pieces(g, pid, P, (m, md) => m === 1 && md === 0);
  const L = inSun(P, sun),
    lit = L[2] > 0.05,
    seed = C.seed || 1,
    maxFoot = C.maxFoot ?? 0.3;
  const B = [];
  for (const p of S.list) {
    if (p.z1 < -0.08 || p.z0 > 0.1 || p.cx < -0.05 || p.cx > P.w + 0.05 || p.w > 0.6) {
      p.skip = true;
      continue;
    }
    let b = B.find((b) => b.seed === p.seed && Math.abs(b.cx - p.cx) < 0.3 && p.y0 < b.y1 + 0.05 && p.y1 > b.y0 - 0.05);
    if (!b) {
      b = {
        id: B.length,
        seed: p.seed,
        ps: [],
        x0: p.x0,
        x1: p.x1,
        y0: p.y0,
        y1: p.y1,
        z1: p.z1,
        cx: p.cx,
        cover: false,
      };
      B.push(b);
    }
    b.ps.push(p);
    p.b = b;
    b.x0 = Math.min(b.x0, p.x0);
    b.x1 = Math.max(b.x1, p.x1);
    b.y0 = Math.min(b.y0, p.y0);
    b.y1 = Math.max(b.y1, p.y1);
    b.z1 = Math.max(b.z1, p.z1);
    b.cx = (b.x0 + b.x1) / 2;
    if (p.aux > 0.9) {
      b.cover = true;
      b.f0 = Math.min(b.f0 ?? 9, p.x0);
      b.f1 = Math.max(b.f1 ?? -9, p.x1);
    }
  }
  B.sort((a, b) => a.cx - b.cx);
  const K = C.k ?? 1,
    R = C.relief ?? 1;
  const zoneAt = (x) => {
    let z = C.calm ?? 0.1;
    for (const [a, b, k] of C.zones || []) z = Math.max(z, k * band(x, a, b, 0.3));
    return z;
  };
  let grp = 0,
    left = 0;
  B.forEach((b, i) => {
    if (left <= 0) {
      grp++;
      left = 4 + Math.floor(rnd(grp, 1, seed) * 8);
    }
    left--;
    const r = (k) => rnd(i, k, seed),
      G = (k) => rnd(grp, 100 + k, seed);
    b.i = i;
    b.z = zoneAt(b.cx);
    if (b.f0 === undefined) {
      b.f0 = b.x0;
      b.f1 = b.x1;
    }
    b.tone = (G(1) - 0.5) * 0.1 + (r(1) - 0.5) * (0.06 + 0.1 * b.z);
    b.chalk = (G(2) - 0.5) * 0.3 + (r(2) - 0.5) * 0.25;
    b.wear = 0.5 + r(3);
    b.tilt = ((G(3) - 0.5) * 0.6 + (r(4) - 0.5)) * (0.5 + b.z);
    b.cup = (r(5) - 0.5) * (0.2 + 0.5 * b.z);
    b.foot = 0.12 + 0.2 * r(6) * (0.5 + b.z);
    b.reach = 0.75 + 0.5 * r(7);
    b.deep = cl(0.45 + 0.5 * r(8) * (0.4 + b.z));
    b.o = r(9) * 8;
    b.o2 = r(10) * 8;
    b.fix = null;
    for (const f of C.fix || []) if (b.cx > f[0] && b.cx < f[1]) b.fix = f;
    if (b.cover) {
      let out = (r(11) - 0.5) * 0.004,
        kick = 0;
      const lean = (r(12) - 0.5) * 0.004;
      if (r(13) < 0.04 + 0.3 * b.z) {
        out += (0.006 + 0.01 * r(14)) * R;
        kick = (0.008 + 0.02 * r(15)) * R * b.z;
      }
      for (const q of C.proud || [])
        if (Math.abs(b.cx - q[0]) < 0.12) {
          out = q[1];
          kick = q[2] || 0;
        }
      const tw = (r(16) - 0.5) * 0.06 * (0.4 + b.z) * R;
      for (const p of b.ps)
        move(
          g,
          P,
          S,
          p,
          (o) => {
            const t = cl((o[1] - b.y0) / Math.max(b.y1 - b.y0, 0.1));
            o[2] += out + kick * (1 - t) * (1 - t) + (o[0] - b.cx) * tw;
            o[0] += lean * (t - 0.5) * R;
          },
          -tw,
          0,
        );
    }
  });
  const M = canvas(P, C.ppm || 80);
  raster(g, S, M);
  const { w, h, ppm, Z, ID } = M;
  const foot = new Float32Array(w).fill(0),
    head = new Float32Array(w).fill(P.h);
  for (let i = 0; i < w; i++) {
    head[i] = topAt(P, M.x0 + (i + 0.5) / ppm);
    for (let j = 0; j < h; j++)
      if (ID[j * w + i] >= 0) {
        foot[i] = M.y0 + j / ppm;
        break;
      }
    if (foot[i] > maxFoot) foot[i] = 0;
  }
  const runs = (C.runs || []).map((r) => r.slice());
  for (const o of P.ops || [])
    if (o.kind === 'window') {
      const s = C.sill ?? 0.6;
      runs.push([o.x0 - 0.06, 0.14, o.y0 - 0.04, 0.9, s], [o.x1 + 0.06, 0.12, o.y0 - 0.04, 0.6, s * 0.7]);
    }
  const lum = 0.2126 * base[0] + 0.7152 * base[1] + 0.0722 * base[2];
  const chalkC = C.chalkC || [lum * 2.6, lum * 1.15, lum * 0.95];
  const woodC = C.woodC || [0.13, 0.105, 0.085];
  const Zf = floored(Z, -0.02);
  const Ls = [L[0], L[1] * 0.6, Math.max(L[2], Math.abs(L[0]) / (C.maxSlope ?? 1.6))];
  const sh = lit ? shadow(Zf, w, h, ppm, Ls, 0.2, 0.005) : null;
  const slope = Math.abs(L[0]) / Math.max(L[2], 0.15);
  const tiltK = (lit ? cl(0.06 / Math.max(slope, 0.3), 0.02, 0.1) : 0.12) * R;
  const chalkK = C.chalk ?? 0.4,
    wearK = C.wear ?? 1,
    dampK = C.damp ?? 1,
    own = C.own;
  const paintRow = (j) => {
    const y = M.y0 + (j + 0.5) / ppm;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        id = ID[k];
      if (id < 0) continue;
      const b = S.list[id].b,
        x = M.x0 + (i + 0.5) / ppm;
      const bw = Math.max(b.f1 - b.f0, 0.03),
        u = cl((x - b.f0) / bw),
        edge = Math.min(u, 1 - u) * bw;
      const up = y - (b.y0 > maxFoot ? foot[i] : Math.max(foot[i], b.y0)),
        dn = head[i] - y;
      const gr = nz(0, x * 9 + b.o, y * 0.5 + b.o2),
        gr2 = nz(1, x * 22 + b.o2, y * 1.3 + b.o),
        slow = nz(2, x * 2.5 + b.o, y * 0.9 + b.o);
      const broad = nz(2, x * 0.35 + seed * 1.3, y * 0.3 + seed);
      const fixed = b.fix && (b.fix[2] <= 0 || up < b.fix[2]);
      const shelter = 1 - ss(0.1, 0.7 + 0.3 * broad, dn);
      if (own) over(M, k, own, 1);
      const tone = 1 + b.tone * K;
      gain(M, k, tone * (1 - 0.1 * shelter * K), tone * (1 - 0.16 * shelter * K), tone * (1 - 0.16 * shelter * K));
      if (fixed) {
        const t = b.fix[3] ?? 1;
        if (t > 0) gain(M, k, 1 - 0.04 * t, 1 - 0.16 * t, 1 - 0.16 * t);
        else if (t < 0) over(M, k, chalkC, 0.3);
        if (b.fix[4]) over(M, k, b.fix[4], 0.8);
      } else {
        const open = ss(0.1, 0.8, up) * (1 - shelter);
        let ch = cl(
          chalkK * (0.3 + 0.9 * open) * (0.5 + broad) +
            b.chalk * 0.5 * K +
            b.z * 0.25 * chalkK * 2 +
            (gr - 0.5) * 0.18 +
            (slow - 0.5) * 0.12,
        );
        if (C.patchy) {
          const st = C.stretch || 1;
          const pf =
            nz(2, x * 0.7 * st + seed * 2.1, (y * 0.4) / st + seed) * 0.65 +
            nz(0, x * 1.8 * st + seed, (y * 0.7) / st) * 0.35;
          const pm = ss(0.3, 0.75, pf + b.chalk * 0.3);
          ch = cl(ch * (1 - 0.5 * C.patchy) + C.patchy * pm * 0.6 * (0.4 + 0.6 * open) + (gr - 0.5) * 0.1);
          gain(M, k, 1 - 0.1 * C.patchy * (1 - pm));
        }
        over(M, k, chalkC, ch * 0.7);
        let wa = (1 - ss(0, 0.3 * b.reach, up)) * 0.25 * (0.3 + b.z) * wearK * b.wear;
        for (const q of C.worn || [])
          wa += q[4] * wearK * b.wear * band(x, q[0], q[1], 0.15) * band(up, q[2], q[3] * b.reach, 0.25);
        wa += (1 - ss(0.0, 0.015, edge)) * 0.12 * b.z * wearK * (b.cover ? 1 : 0);
        wa = cl(wa, 0, 0.8);
        if (wa > 0.02) {
          const f = gr * 0.4 + gr2 * 0.3 + slow * 0.3,
            t = 1 - wa * 0.65;
          over(
            M,
            k,
            [woodC[0] * (0.8 + 0.4 * gr2), woodC[1] * (0.8 + 0.4 * gr2), woodC[2] * (0.8 + 0.4 * gr2)],
            ss(t - 0.06, t + 0.16, f) * 0.65,
          );
        }
      }
      const gk = K * (C.grain ?? 1);
      gain(M, k, 1 + (gr - 0.5) * 0.14 * gk + (gr2 - 0.5) * 0.1 * gk);
      let st = 0;
      for (const r of runs) {
        const dx = Math.abs(x - r[0]);
        if (dx > r[1] + 0.1) continue;
        const top = r[2] == null ? head[i] : r[2],
          d = top - y;
        if (d < -0.02) continue;
        const len = r[3] * b.reach * (0.8 + 0.4 * gr);
        st = Math.max(
          st,
          r[4] * (1 - ss(r[1] * 0.1, r[1] + 0.06, dx + (gr - 0.5) * 0.08)) * (1 - ss(0, len, d)) * (0.6 + 0.6 * gr),
        );
      }
      if (st > 0) gain(M, k, 1 - 0.3 * st, 1 - 0.35 * st, 1 - 0.35 * st);
      let dh = b.foot * dampK * (C.patchy ? 0.4 + 1.2 * nz(1, x * 0.8 + seed, 2.5) : 1);
      for (const q of C.wet || []) dh += q[2] * (1 - ss(q[1] * 0.4, q[1], Math.abs(b.cx - q[0]))) * b.reach;
      const dm = (1 - ss(dh * 0.3, dh, up + (gr - 0.5) * 0.12)) * Math.min(1, dampK);
      if (dm > 0) {
        gain(M, k, 1 - 0.4 * dm, 1 - 0.36 * dm, 1 - 0.34 * dm);
        over(M, k, [0.04, 0.03, 0.022], 0.2 * dm);
      }
      let jt = 0;
      if (b.fix && b.fix[2] > 0) {
        const d = up - b.fix[2];
        jt = 1 - ss(0.003, 0.013, Math.abs(d));
        if (d < 0) jt = Math.max(jt, 0.35 * (1 - ss(0, 0.04, -d)));
        gain(M, k, 1 - 0.35 * jt);
      }
      if (bw > 0.08) {
        const seg = Math.floor((y + b.o) / 0.9),
          cf = (y + b.o) / 0.9 - seg,
          cr = rnd(b.i, seg, seed + 40);
        if (cr < 0.03 + 0.4 * b.z) {
          const cx = 0.3 + 0.4 * rnd(b.i, seg, seed + 41),
            len = 0.3 + 0.5 * rnd(b.i, seg, seed + 42);
          const t = cf / len;
          if (t < 1) {
            const wd = 0.005 * Math.sin(t * Math.PI) + 0.002;
            const c = 1 - ss(wd * 0.5, wd + 0.008, Math.abs((u - cx) * bw + (gr - 0.5) * 0.008));
            gain(M, k, 1 - 0.5 * c);
            M.ao[k] *= 1 - 0.4 * c;
          }
        }
      }
      const run = Math.floor((y + b.o * 3) / (0.6 + 0.7 * rnd(b.i, 20, seed)));
      const jd = cl(b.deep * (0.55 + 0.8 * rnd(b.i, run, seed + 50)) * (0.7 + 0.6 * b.z), 0, 1.2) * R;
      M.sx[k] = (b.tilt + (u - 0.5) * 2 * b.cup) * tiltK + (gr - 0.5) * 0.05 * R * (0.5 + b.z);
      M.sy[k] = (nz(0, b.o2 * 3, y * 0.7) - 0.5) * tiltK;
      M.ex[k] = cl((C.j0 ?? 0.25) + 0.4 * jd);
      if (sh) M.sh[k] = 1 - (1 - sh[k]) * cl(jd) * (C.shK ?? 0.85);
      let near = 0;
      if (!b.cover) {
        const e = Math.max(1, Math.round(0.02 * ppm));
        for (let d = 1; d <= e; d++) {
          const a = ID[k - d],
            c = ID[k + d];
          if ((i - d >= 0 && a >= 0 && S.list[a].b.cover) || (i + d < w && c >= 0 && S.list[c].b.cover)) {
            near = 1 - (d - 1) / e;
            break;
          }
        }
      }
      M.ao[k] *= (1 - 0.4 * near * cl(jd)) * (1 - 0.35 * jt);
      if (own) gain(M, k, 1 - 0.25 * near * cl(jd));
    }
  };
  for (let j = 0; j < h; j++) paintRow(j);
  mean(M);
  fill(M);
  M.kind = 1;
  M.boards = B;
  M.foot = foot;
  return M;
}

export function tiles(g, pid, P, C, sun, base) {
  const S = pieces(g, pid, P, (m, md) => m === 4 && md === 0);
  const L = inSun(P, sun),
    seed = C.seed || 3,
    [pw, chh] = P.prof;
  const nx = Math.round(P.w / pw),
    ny = Math.round(P.h / chh);
  const T = [];
  const zone = (u, v) => {
    let z = C.calm ?? 0.2;
    for (const [a, b, r, k] of C.zones || [])
      z = Math.max(z, k * (1 - ss(r * 0.4, r, Math.hypot((u - a) * P.w, (v - b) * P.h))));
    return z;
  };
  const col = new Float32Array(nx + 2),
    colTop = new Float32Array(nx + 2);
  for (let i = 0; i < nx; i++) {
    const u = (i + 0.5) / nx;
    let c = 0,
      top = 1.1;
    for (const [a, hw, t, k] of C.wash || []) {
      const e = (1 - ss(hw * 0.3, hw, Math.abs(u - a))) * k;
      if (e > c) {
        c = e;
        top = t;
      }
    }
    col[i] = cl(c * (0.62 + 0.65 * rnd(i, 1, seed)));
    colTop[i] = top - 0.25 * rnd(i, 2, seed) * (1 - c * 0.5);
  }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const u = (i + 0.5) / nx,
        v = (j + 0.5) / ny,
        r = (k) => rnd(i, j, seed * 31 + k);
      const gi = Math.floor((i + (j >> 1)) / 4),
        gj = Math.floor(j / 2),
        G = (k) => rnd(gi, gj, seed * 17 + k);
      const z = zone(u, v),
        wash = col[i] * (1 - ss(colTop[i] - 0.1, colTop[i] + 0.05, v));
      const low =
        1 -
        ss(
          0.0,
          C.lowH ?? 0.45,
          v + (rnd(i, 3, seed) - 0.5) * 0.2 + (C.ragged ? (nz(0, u * P.w * 0.6 + 7, 1.5) - 0.5) * C.ragged : 0),
        );
      const field = nz(0, u * P.w * 0.7 + seed, v * P.h * 0.5 + seed * 0.3);
      let skin = cl(
        (C.floor ?? 0.1) +
          wash * 0.75 +
          low * (C.low ?? 0.4) * (0.5 + field) +
          (field - 0.5) * 0.5 +
          (r(1) - 0.5) * 0.26 +
          (G(1) - 0.5) * 0.3,
      );
      let lich = cl(
        (C.lich ?? 0.3) * (0.3 + 1.4 * nz(2, u * P.w * 0.6 + 3, v * P.h * 0.8 + seed)) + (r(2) - 0.5) * 0.3,
      );
      let moss = cl(
        (C.moss ?? 0) * (low * 1.3 + wash * 0.5) * (0.3 + 1.3 * nz(1, u * P.w * 0.8, v * P.h + 5)) -
          0.1 +
          (r(3) - 0.5) * 0.2,
      );
      if (C.mottle) {
        const m = nz(2, u * P.w * 1.6 + seed, v * P.h * 1.3 + 2) * 0.6 + nz(0, u * P.w * 0.6 + 5, v * P.h * 0.6) * 0.4;
        skin = cl(C.mottle + (r(1) - 0.5) * (C.tileVar ?? 0.12) + low * 0.06);
        lich = C.lich;
      }
      let fresh = r(4) < (C.odd ?? 0.03) ? 1 : 0;
      for (const q of C.patch || [])
        if (
          Math.abs(u - q[0]) * nx < q[2] / 2 + (r(5) - 0.5) * 1.5 &&
          Math.abs(v - q[1]) * ny < q[3] / 2 + (r(6) - 0.5)
        )
          fresh = 0.7;
      if (fresh) {
        skin *= 1 - fresh * 0.9;
        lich *= 1 - fresh;
        moss *= 1 - fresh;
      }
      const loose = r(7) < (C.loose ?? 0.5) * z * z;
      T.push({
        i,
        j,
        z,
        skin,
        lich,
        moss,
        fresh,
        tone: (G(2) - 0.5) * 0.2 + (r(8) - 0.5) * 0.17,
        hue: G(3) - 0.5 + (r(9) - 0.5) * 0.6,
        tu: (G(4) - 0.5) * 0.6 + (r(10) - 0.5),
        tv: (G(5) - 0.5) * 0.5 + (r(11) - 0.5),
        lift: loose ? 0.012 + 0.025 * r(12) : 0.004 * r(12),
        slip: loose && r(13) < 0.4 ? 0.03 + 0.05 * r(14) : (r(14) - 0.5) * 0.012,
        jd: cl(0.3 + 0.9 * rnd(Math.floor((i + j * 2) / 3), j, seed + 9) * (0.5 + z)),
        o: r(15) * 8,
      });
    }
  const R = C.relief ?? 1;
  for (const p of S.list) {
    const i = cl(Math.floor(p.u / pw), 0, nx - 1),
      j = cl(Math.floor(p.v / chh), 0, ny - 1),
      t = T[j * nx + i];
    p.t = t;
    if (p.aux === 0) t.y0 = p.y0;
  }
  for (const p of S.list) {
    const t = p.t,
      y0 = t.y0 ?? t.j * chh,
      cx = (t.i + 0.5) * pw;
    const lift = t.lift * R,
      slip = (t.j > 0 ? t.slip : Math.min(t.slip, 0.02)) * R,
      tw = t.tu * 0.08 * R * (0.4 + t.z);
    move(g, P, S, p, (o) => {
      const f = cl((o[1] - y0) / chh);
      o[2] += lift * (1 - f) + (o[0] - cx) * tw;
      o[1] -= slip * (1 - f * 0.7);
    });
  }
  const M = canvas(P, C.ppm || 72);
  raster(g, S, M);
  const { w, h, ppm, Z, ID } = M;
  const Zf = floored(Z, 0);
  const B1 = blur(Zf, w, h, 0.08 * ppm),
    B2 = blur(Zf, w, h, 0.2 * ppm);
  const lit = L[2] > -0.02;
  const sh = lit ? shadow(Zf, w, h, ppm, L, 0.3, 0.008) : null;
  const skinC = C.skinC || [0.075, 0.065, 0.055],
    lichC = C.lichC || [0.36, 0.35, 0.29],
    mossC = C.mossC || [0.07, 0.085, 0.025],
    clayC = C.clayC || base;
  const tiltK = (C.tilt ?? 0.12) * R,
    keep = C.keep ?? 1;
  const paintRow = (j) => {
    const y = M.y0 + (j + 0.5) / ppm;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        id = ID[k];
      if (id < 0) continue;
      const t = S.list[id].t,
        x = M.x0 + (i + 0.5) / ppm;
      const rel = Zf[k] - B1[k],
        pan = cl(0.5 - rel / 0.035);
      const f = cl((y - (t.y0 ?? t.j * chh) + t.slip * R) / chh);
      let n1 = nz(2, x * 5 + t.o, y * 4 + t.o),
        n2 = nz(3, x * 4.5 + t.o * 0.3, y * 4.5) * 0.7 + nz(1, x * 9, y * 9) * 0.3,
        n3 = nz(1, x * 14, y * 3 + t.o);
      if (C.mottle) {
        n1 = nz(2, x * 5 + seed, y * 4);
        n3 = nz(1, x * 11, y * 9);
      }
      if (keep < 1) over(M, k, clayC, 1 - keep);
      const tn = 1 + t.tone * (C.con ?? 1);
      const hu = C.mottle ? t.hue * 0.5 : t.hue;
      gain(M, k, tn * (1 + 0.08 * hu), tn, tn * (1 - 0.1 * hu));
      if (t.fresh) over(M, k, C.freshC || [clayC[0] * 1.35, clayC[1] * 1.2, clayC[2] * 1.05], 0.6 * t.fresh);
      gain(M, k, 0.88 + 0.24 * n1);
      let sk;
      if (C.mottle) {
        const fm =
          nz(2, x * 5 + seed, y * 4) * 0.4 +
          nz(3, x * 3.5 + 3, y * 3.5) * 0.2 +
          nz(1, x * 12, y * 10) * 0.15 +
          nz(0, x * 1.3, y * 1.0) * 0.25;
        const ord = 0.5 + (fm - 0.5) * 1.9 + 0.08 * (pan - 0.5);
        sk = ss(1 - t.skin - 0.14, 1 - t.skin + 0.14, ord);
      } else {
        const ord = 0.45 * pan + 0.2 * (1 - f) + 0.35 * n3 + 0.15 * (n1 - 0.5);
        sk = ss(1 - t.skin - 0.16, 1 - t.skin + 0.16, ord * 1.05);
      }
      over(
        M,
        k,
        [skinC[0] * (0.8 + 0.4 * n1), skinC[1] * (0.8 + 0.4 * n1), skinC[2] * (0.8 + 0.4 * n1)],
        sk * (C.skinA ?? 0.85),
      );
      const lf = C.mottle
        ? 0.5 + (nz(3, x * 4.5, y * 4.5) * 0.5 + nz(0, x * 9, y * 9) * 0.3 + nz(1, x * 2 + 4, y * 2) * 0.2 - 0.5) * 1.7
        : n2 * 0.85 + 0.15 * (1 - pan);
      const lc = ss(1 - t.lich - 0.08, 1 - t.lich + 0.12, lf);
      over(M, k, [lichC[0] * (0.8 + 0.4 * n3), lichC[1] * (0.8 + 0.4 * n3), lichC[2] * (0.8 + 0.4 * n3)], lc * 0.55);
      const mo =
        ss(1.05 - t.moss * 0.7 - 0.08, 1.05 - t.moss * 0.7 + 0.1, 0.4 * pan + 0.35 * ss(0.5, 1, f) + 0.45 * n2) *
        ss(0, 0.1, t.moss);
      over(M, k, [mossC[0] * (0.7 + 0.7 * n1), mossC[1] * (0.7 + 0.7 * n1), mossC[2] * (0.7 + 0.7 * n1)], mo * 0.9);
      const amp = tiltK * (0.5 + t.z);
      M.sx[k] = t.tu * amp + (n1 - 0.5) * 0.25 * mo;
      M.sy[k] = t.tv * amp + (n3 - 0.5) * 0.2 * mo;
      const cav = cl((B2[k] - Zf[k]) / 0.03 + (B1[k] - Zf[k]) / 0.03);
      const lap = ss(0.7, 1.0, f);
      M.ao[k] = 1 - cl((0.4 * cav + 0.35 * lap) * t.jd * (C.occ ?? 1), 0, 0.7);
      if (sh) M.sh[k] = 1 - (1 - sh[k]) * cl(t.jd) * (C.shK ?? 0.8);
      M.ex[k] = cl(mo + lc * 0.5);
    }
  };
  for (let j = 0; j < h; j++) paintRow(j);
  mean(M);
  fill(M);
  M.kind = 2;
  return M;
}

export function metalLayout(P) {
  const ns = Math.max(3, Math.round(P.w / 1.0)),
    sw = P.w / ns,
    per = 4,
    pw = sw / per;
  return { ns, sw, per, pw, lap: P.h * 0.55, dep: 0.008 };
}

export function ribProf(f) {
  return ss(0.6, 0.78, f) * (1 - ss(0.84, 1.0, f));
}
export function metalHeight(Lo, x, y, C) {
  const s = cl(Math.floor(x / Lo.sw), 0, Lo.ns - 1),
    upper = y > Lo.lap + (rnd(s, 1, 7) - 0.5) * 0.03 ? 1 : 0;
  const f = x / Lo.pw - Math.floor(x / Lo.pw),
    inS = (x - s * Lo.sw) / Lo.sw;
  let z = ribProf(f) * Lo.dep;
  z += (rnd(s, upper, 11) - 0.5) * 0.006 + (inS - 0.5) * (rnd(s, upper, 12) - 0.5) * 0.012;
  if (upper) z += 0.006 * (1 - ss(Lo.lap, Lo.lap + 1.2, y)) + 0.003;
  if (s > 0 && inS < 0.2) z += 0.006;
  z += (nz(0, x * 1.3 + s * 3.1, y * 1.1 + upper * 2) - 0.5) * 0.008;
  for (const [dx, dy, r, d] of C.dents || []) {
    const q = Math.hypot(x - dx, (y - dy) * 1.3) / r;
    if (q < 1.6) z -= d * Math.exp(-q * q * 1.5);
  }
  for (const [cx, d] of C.lifted || []) {
    const q = Math.hypot(x - cx, y * 1.2) / 0.5;
    if (q < 1) z += d * (1 - q) * (1 - q);
  }
  return z;
}
export function metal(P, C, sun) {
  const Lo = metalLayout(P),
    L = inSun(P, sun),
    M = canvas(P, C.ppm || 90, 0.12);
  const { w, h, ppm } = M,
    n = w * h;
  M.Z = new Float32Array(n);
  M.ID = new Int32Array(n);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) M.Z[j * w + i] = metalHeight(Lo, M.x0 + (i + 0.5) / ppm, M.y0 + (j + 0.5) / ppm, C);
  const Z = M.Z,
    B1 = blur(Z, w, h, 0.06 * ppm);
  const sh = shadow(Z, w, h, ppm, [L[0], L[1], Math.max(L[2], C.minL ?? 0.3)], 0.2, 0.008);
  const paint = C.paint,
    faded = C.faded,
    rust = [0.36, 0.12, 0.04],
    rust2 = [0.3, 0.1, 0.035];
  const rows = [0.15, Lo.lap * 0.5, Lo.lap + 0.06, (Lo.lap + P.h) / 2, P.h - 0.35];
  const paintRow = (j) => {
    const y = M.y0 + (j + 0.5) / ppm;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        x = M.x0 + (i + 0.5) / ppm;
      const s = cl(Math.floor(x / Lo.sw), 0, Lo.ns - 1),
        lapY = Lo.lap + (rnd(s, 1, 7) - 0.5) * 0.03,
        up = y > lapY ? 1 : 0;
      const ci = Math.floor(x / Lo.pw),
        f = x / Lo.pw - ci,
        rb = ribProf(f),
        pan = 1 - rb;
      const key = s * 2 + up,
        fd = (C.fade && C.fade[key]) ?? rnd(key, 3, 5) * 0.6;
      const streak = nz(0, x * 7 + key, y * 0.35 + key * 1.7),
        broad = nz(2, x * 0.9 + key * 2.3, y * 0.7),
        fine = nz(1, x * 12, y * 12);
      const chan = rnd(ci, up, 21);
      const ch = cl(fd + (broad - 0.5) * 0.25 + (streak - 0.5) * 0.15 + rb * 0.08 + (chan - 0.5) * 0.06 * pan);
      let c = [0, 1, 2].map((a) => mix(paint[a], faded[a], ch) * (0.96 + 0.08 * fine));
      let rough = mix(0.62, 0.75, ch);
      const put = (col, t, r2) => {
        if (t <= 0) return;
        t = cl(t);
        for (let a = 0; a < 3; a++) c[a] = mix(c[a], col[a], t);
        if (r2) rough = mix(rough, r2, t);
      };
      const edgeD = up ? y - lapY : y;
      let dirt = (1 - ss(0, 0.3 + 0.5 * chan, edgeD)) * pan * (0.15 + 0.25 * chan) * (0.6 + 0.6 * streak);
      for (const [dx, hw, len, kk] of C.dirt || [])
        dirt +=
          kk * (1 - ss(hw * 0.3, hw, Math.abs(x - dx))) * (1 - ss(0, len * (0.5 + chan), y)) * (0.35 + 0.65 * pan);
      put([0.3, 0.07, 0.04], cl(dirt) * 0.35, 0.8);
      let ru = 0;
      for (const [rx, ry, len, rw, kk] of C.runs || []) {
        const d = ry - y;
        if (d < -0.03 || d > len) continue;
        const wd = rw * (0.6 + (0.8 * d) / len),
          e = Math.abs(x - rx + (streak - 0.5) * 0.05);
        ru = Math.max(ru, kk * (1 - ss(wd * 0.3, wd, e)) * (1 - ss(len * 0.2, len, d)) * (0.55 + 0.7 * streak));
      }
      const creep = nz(2, x * 1.1 + 4 + up * 3, 1.5);
      ru = Math.max(
        ru,
        (1 - ss(0.0, 0.02 + 0.08 * ss(0.6, 0.95, creep) * (0.4 + streak), edgeD)) * ss(0.6, 0.8, creep) * 0.7,
      );
      for (const ry of rows) {
        const dy = y - ry;
        if (Math.abs(dy) > 0.3) continue;
        const fx = (ci + 0.82) * Lo.pw,
          dx = x - fx,
          has = rnd(ci, Math.round(ry * 10), 31);
        if (ci % 2 === 0) {
          const d = Math.hypot(dx, dy);
          if (has < 0.15 && dy < 0)
            ru = Math.max(ru, (1 - ss(0.005, 0.025, Math.abs(dx))) * (1 - ss(0.05, 0.3 * (0.5 + has * 2), -dy)) * 0.8);
          if (d < 0.012) put([0.08, 0.05, 0.05], 0.7, 0.6);
        }
      }
      put(fine > 0.5 ? rust : rust2, ru, 0.9);
      for (const [sx, sy, r] of C.scuff || []) {
        const q = Math.hypot((x - sx) * 0.8, (y - sy) * 1.6) / r;
        if (q < 1.3)
          put(
            [0.2, 0.17, 0.16],
            ss(0.6, 0.8, (1.2 - q) * 0.35 + fine * 0.3 + rb * 0.35 + (streak - 0.5) * 0.6) * 0.6,
            0.4,
          );
      }
      const seam = Math.abs(x - Math.round(x / Lo.sw) * Lo.sw),
        inb = x > 0.1 && x < P.w - 0.1;
      const sm = inb ? 1 - ss(0.004, 0.016, seam) : 0,
        lm = 1 - ss(0.004, 0.025, Math.abs(y - lapY + 0.012));
      const capm = 1 - ss(0.0, 0.06, P.h - 0.2 - y);
      const dk = 1 - 0.18 * Math.max(sm, lm) - 0.1 * capm * (y < P.h - 0.2 ? 1 : 0);
      for (let a = 0; a < 3; a++) {
        M.mul[k * 3 + a] = 0;
        M.add[k * 3 + a] = c[a] * dk;
      }
      M.ex[k] = rough;
      const i0 = Math.max(i - 1, 0),
        i1 = Math.min(i + 1, w - 1),
        j0 = Math.max(j - 1, 0),
        j1 = Math.min(j + 1, h - 1);
      M.ao[k] = cl(1 - Math.max(0, B1[k] - Z[k]) * 6 - 0.1 * lm - 0.06 * sm, 0.7, 1);
      M.sh[k] = 1 - (1 - sh[k]) * (C.shK ?? 0.4);
      M.sx[k] = (rnd(key, 5, 3) - 0.5) * (C.tilt ?? 0.08) - (Z[j * w + i1] - Z[j * w + i0]) * 0;
      M.sy[k] =
        (rnd(key, 6, 3) - 0.5) * (C.tilt ?? 0.08) - cl(((Z[j1 * w + i] - Z[j0 * w + i]) * ppm) / 2, -0.1, 0.1) * 0.5;
    }
  };
  for (let j = 0; j < h; j++) paintRow(j);
  mean(M);
  M.kind = 3;
  return M;
}
export { canvas, over, gain, inSun, topAt, band, fill, mean, total };
