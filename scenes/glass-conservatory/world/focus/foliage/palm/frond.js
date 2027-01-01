import { Mesh } from '../../../gen/kit.js';

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : [0, 1, 0];
};
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export const vec = { add, sub, mul, mad, dot, cross, len, norm, mix3 };

function rng(seed) {
  let s = seed >>> 0 || 1;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.r = (a, b) => a + (b - a) * r();
  return r;
}

const palmClass = (e) => {
  const c = Math.floor(e / 32);
  return c === 1 || c === 2 ? c : 0;
};
const isPipe = (g, v) => Math.abs(g.uv[v * 2] - 0.6) < 1e-3 && Math.abs(g.uv[v * 2 + 1] - 0.2) < 1e-3;

export function findFronds(g) {
  const E = g.extra,
    U = g.uv,
    nv = g.position.length / 3,
    out = [];
  const end = (v) => {
    let e = v + 1;
    while (
      e < nv &&
      E[e * 4 + 2] === E[v * 4 + 2] &&
      E[e * 4] === E[v * 4] &&
      !(U[e * 2 + 1] === 0 && U[e * 2 - 1] > 0.5)
    )
      e++;
    return e;
  };
  let v = 0;
  while (v < nv) {
    const c = palmClass(E[v * 4 + 2]);
    if (!c || E[v * 4] !== 3 || !isPipe(g, v)) {
      v++;
      continue;
    }
    const e0 = end(v);
    let e = e0;
    const leaves = [];
    while (e < nv && E[e * 4] < 0.9 && palmClass(E[e * 4 + 2]) === c && U[e * 2 + 1] === 0) {
      const f = end(e);
      leaves.push([e, f]);
      e = f;
    }
    if (leaves.length >= 16) out.push({ g, cls: c, v0: v, v1: e0, v2: e, leaves });
    v = e;
  }
  return out;
}

const xfP = (X, p) =>
  X
    ? [
        X[0] * p[0] + X[1] * p[1] + X[2] * p[2] + X[3],
        X[4] * p[0] + X[5] * p[1] + X[6] * p[2] + X[7],
        X[8] * p[0] + X[9] * p[1] + X[10] * p[2] + X[11],
      ]
    : p;
const xfD = (X, p) =>
  X
    ? norm([
        X[0] * p[0] + X[1] * p[1] + X[2] * p[2],
        X[4] * p[0] + X[5] * p[1] + X[6] * p[2],
        X[8] * p[0] + X[9] * p[1] + X[10] * p[2],
      ])
    : p;
export { xfP };

function reader(g, X) {
  const P = g.position,
    N = g.normal;
  return {
    at: (v) => xfP(X, [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]),
    nr: (v) => xfD(X, [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]]),
  };
}
function rowLen(U, v, e) {
  let k = v + 1;
  while (k < e && U[k * 2 + 1] === U[v * 2 + 1]) k++;
  return k - v;
}
function centre(at, v, n) {
  let s = [0, 0, 0];
  for (let i = 0; i < n; i++) s = add(s, at(v + i));
  return mul(s, 1 / n);
}

export function samples(f) {
  if (f.pts) return f.pts;
  const { at } = reader(f.g, null),
    pts = [],
    step = Math.max(1, Math.floor(f.leaves.length / 12));
  for (let i = 0; i < f.leaves.length; i += step) {
    const [a, b] = f.leaves[i];
    pts.push(at(a), at(b - 1));
  }
  return (f.pts = pts);
}

function read(f, X) {
  const g = f.g,
    U = g.uv,
    C = g.color,
    E = g.extra,
    W = g.wind,
    { at, nr } = reader(g, X);
  const cols = rowLen(U, f.v0, f.v1);
  if (cols < 4 || (f.v1 - f.v0) % cols) return null;
  const S = [],
    R = [];
  for (let v = f.v0; v < f.v1; v += cols) {
    const c = centre(at, v, cols - 1);
    S.push(c);
    R.push(len(sub(at(v + 1), c)));
  }
  S.shift();
  R.shift();
  const acc = [0];
  for (let i = 1; i < S.length; i++) acc.push(acc[i - 1] + len(sub(S[i], S[i - 1])));
  const L = acc[acc.length - 1];
  if (S.length < 4 || L < 0.3) return null;
  const spine = (s) => {
    s = clamp(s, 0, L);
    let i = 0;
    while (i < S.length - 2 && acc[i + 1] < s) i++;
    const t = (s - acc[i]) / Math.max(1e-6, acc[i + 1] - acc[i]);
    const d0 = norm(sub(S[Math.min(S.length - 1, i + 1)], S[Math.max(0, i - 1)])),
      d1 = norm(sub(S[Math.min(S.length - 1, i + 2)], S[i]));
    return { p: mix3(S[i], S[i + 1], t), T: norm(mix3(d0, d1, t)), r: mix(R[i], R[i + 1], t) };
  };
  const project = (p) => {
    let best = 1e9,
      s = 0;
    for (let i = 0; i < S.length - 1; i++) {
      const d = sub(S[i + 1], S[i]),
        l = acc[i + 1] - acc[i],
        t = clamp(dot(sub(p, S[i]), d) / Math.max(1e-9, l * l));
      const q = len(sub(p, mad(S[i], d, t)));
      if (q < best) {
        best = q;
        s = acc[i] + t * l;
      }
    }
    return [s, best];
  };
  const all = [];
  let dmg = 0;
  for (const [a, b] of f.leaves) {
    const k = rowLen(U, a, b);
    if (k < 2 || k > 3) continue;
    const rows = [],
      vs = [];
    for (let v = a; v < b; v += k) {
      const n = Math.min(k, b - v);
      rows.push(centre(at, v, n));
      vs.push(v);
    }
    if (rows.length < 3) continue;
    let l = 0,
      w = 0;
    for (let i = 1; i < rows.length; i++) l += len(sub(rows[i], rows[i - 1]));
    for (let i = 0; i < rows.length - 1; i++) {
      const w0 = len(sub(at(vs[i]), at(vs[i] + k - 1)));
      w = Math.max(w, w0);
    }
    const [s, off] = project(rows[0]);
    if (off > 0.08 + 0.03 * L) return null;
    const z = b - 1,
      c4 = (A, v) => [A[v * 4], A[v * 4 + 1], A[v * 4 + 2], A[v * 4 + 3]];
    let n = [0, 0, 0];
    for (let i = 0; i < k; i++) n = add(n, nr(vs[1] + i));
    const j = Math.max(1, Math.round((rows.length - 1) * 0.3));
    if (E[a * 4] > 0.05) dmg++;
    all.push({
      s,
      rows,
      l,
      w,
      n: norm(n),
      d0: norm(sub(rows[j], rows[0])),
      ch: sub(rows[rows.length - 1], rows[0]),
      torn: U[z * 2 + 1] < 0.95,
      c0: c4(C, a),
      c1: c4(C, z),
      e: c4(E, a),
      w0: c4(W, a),
      w1: c4(W, z),
    });
  }
  let cut = -1,
    drop = 0;
  for (let i = 4; i < all.length - 4; i++) {
    const d = all[i - 1].s - all[i].s;
    if (d > drop) {
      drop = d;
      cut = i;
    }
  }
  if (cut < 0 || drop < 0.3 * L) return null;
  const sides = [all.slice(0, cut), all.slice(cut)].map((A) => A.sort((p, q) => p.s - q.s));
  return { L, spine, sides, all, dmg: dmg / all.length, cls: f.cls, tag: Math.floor(E[f.v0 * 4 + 2]) };
}

function trend(A, span) {
  const good = A.filter((l) => !l.torn),
    B = good.length > 5 ? good : A;
  return (s) => {
    let wsum = 0,
      cl = 0,
      d0 = [0, 0, 0],
      ch = [0, 0, 0],
      n = [0, 0, 0],
      l = 0,
      c0 = [0, 0, 0, 0],
      c1 = [0, 0, 0, 0],
      w = [0, 0, 0, 0, 0],
      age = 0,
      tr = 0,
      near = B[0],
      nd = 1e9;
    const sig = span * 0.09;
    for (const o of B) {
      const d = Math.abs(o.s - s);
      if (d < nd) {
        nd = d;
        near = o;
      }
      if (d > sig * 2.5) continue;
      const k = Math.exp(-0.5 * (d / sig) ** 2);
      wsum += k;
      d0 = mad(d0, o.d0, k);
      ch = mad(ch, o.ch, k);
      n = mad(n, o.n, k);
      l += o.l * k;
      cl += len(o.ch) * k;
      for (let i = 0; i < 4; i++) {
        c0[i] += o.c0[i] * k;
        c1[i] += o.c1[i] * k;
      }
      w[0] += o.w0[0] * k;
      w[1] += o.w1[0] * k;
      w[2] += o.w0[3] * k;
      w[3] += o.w1[3] * k;
      w[4] += o.w1[2] * k;
      age += o.e[1] * k;
      tr += o.e[3] * k;
    }
    if (wsum < 1e-3) return null;
    const q = 1 / wsum;
    return {
      d0: norm(d0),
      ch: mul(norm(ch), cl * q),
      n: norm(n),
      l: l * q,
      c0: c0.map((x) => x * q),
      c1: c1.map((x) => x * q),
      w: w.map((x) => x * q),
      age: age * q,
      tr: tr * q,
      near,
    };
  };
}

const prof = (t) =>
  t < 0.3
    ? mix(0.3, 1, Math.sin((t / 0.3) * 1.5708))
    : Math.pow(Math.max(0, 1 - (t - 0.3) / 0.7), 0.8) * (1 + 0.45 * Math.sin((Math.PI * (t - 0.3)) / 0.7));

export const LOOK = { more: 1.2, max: 64, fill: 0.78, sag: 0.16, fold: 0.25, lead: 0.3, face: 0.35 };

export function rebuild(M, f, X, q, seed, eye = null) {
  const F = read(f, X);
  if (!F) return false;
  const r = rng(seed),
    seg = q ? 10 : 6,
    across = q ? 2 : 1;
  const per = Math.round(clamp((F.all.length / 2) * LOOK.more, 28, F.cls === 1 ? LOOK.max : LOOK.max - 8));
  const oldW = F.all.reduce((s, o) => s + o.w, 0) / F.all.length;
  let total = 0;
  const plan = [];
  F.sides.forEach((A, si) => {
    const s0 = A[0].s,
      s1 = Math.max(A[A.length - 1].s, s0 + 0.1),
      span = s1 - s0,
      T = trend(A, span);
    const ph = r() * 6,
      ph2 = r() * 6;
    let i = 0,
      alt = 1;
    while (i < per) {
      const gs = Math.min(per - i, 3 + ((r() * 4) | 0));
      alt = -alt;
      const gl = r.r(-0.05, 0.05),
        ga = alt * r.r(0.04, 0.09),
        gu = alt * r.r(0.05, 0.13),
        gr = r.r(-0.22, 0.22),
        gt = r.r(0.93, 1.07);
      for (let j = 0; j < gs; j++, i++) {
        const rank = gs > 1 ? j / (gs - 1) - 0.5 : 0;
        const u = clamp((i + 0.5 * si + 0.25 - rank * 0.9 + r.r(-0.1, 0.1)) / per),
          s = Math.min(F.L * 0.995, s0 + u * span);
        const t = T(s);
        if (!t) continue;
        const k = 1 + gl + r.r(-0.03, 0.03) + 0.03 * Math.sin(u * 7 + ph);
        plan.push({
          u,
          s,
          t,
          k,
          pitch: span / per,
          wave: ga - rank * 0.03 + 0.04 * Math.sin(u * 9 + ph2),
          lift: gu + r.r(-0.025, 0.025),
          roll: gr + r.r(-0.08, 0.08),
          tone: gt,
        });
        total += t.l * k;
      }
    }
  });
  if (plan.length < 20) return false;
  const meanL = total / plan.length;
  const dmgP = Math.min(0.2, F.dmg * 0.5);
  for (const { s, t, k, pitch, wave, lift, roll, tone: gt } of plan) {
    const sp = F.spine(s),
      chl = len(t.ch) * k,
      cd = norm(t.ch);
    let N = norm(mad(t.n, cd, -dot(t.n, cd)));
    const side = norm(cross(cd, N));
    const dir = norm(mad(mad(cd, side, wave), N, lift));
    const base = mad(sp.p, norm(mad(dir, sp.T, -dot(dir, sp.T))), sp.r * 0.5);
    const tip = mad(base, dir, chl);
    const d0 = norm(mad(mad(t.d0, side, wave), N, lift));
    const out = norm([dir[0], 0, dir[2]]);
    let ctl = mad(mad(base, d0, chl * 0.45), out, chl * 0.12);
    ctl = mad(ctl, [0, 1, 0], chl * LOOK.sag * (1 - 0.5 * Math.abs(dir[1])));
    const B = (x) => mix3(mix3(base, ctl, x), mix3(ctl, tip, x), x);
    const D = (x) => norm(mix3(sub(ctl, base), sub(tip, ctl), x));
    const gap = pitch * Math.max(0.6, len(cross(dir, sp.T)));
    const hw0 =
      (clamp(gap * LOOK.fill * (q ? 1 : 1.25), oldW * (q ? 0.65 : 0.75), oldW * (q ? 0.88 : 0.92)) / 2) *
      mix(0.65, 1.05, clamp((t.l * k) / (meanL * 1.2))) *
      r.r(0.94, 1.06);
    let up = norm(mad(N, sp.T, -LOOK.lead - roll));
    if (eye) {
      let e = norm(sub(eye, base));
      e = mad(e, dir, -dot(e, dir));
      if (len(e) > 0.3) {
        e = norm(e);
        if (dot(e, up) < 0) e = mul(e, -1);
        up = norm(mix3(up, e, LOOK.face));
      }
    }
    let A = norm(cross(D(0), up));
    const tone = gt * r.r(0.97, 1.03),
      dm = r() < dmgP ? r.r(0.2, 0.32) : 0;
    M.ex = [dm, clamp(t.age + r.r(-0.04, 0.04)), F.tag + Math.min(0.99, r()), t.tr * r.r(0.95, 1.05)];
    const own = t.near.w0[1] < 0,
      code = own ? -t.near.w0[1] - 1 : 0,
      tagw = own ? (Math.floor(code / 256) % 256) * 256 + ((r() * 256) | 0) + 1 : 0;
    const b0 = M.n,
      cols = across + 1;
    for (let i = 0; i <= seg; i++) {
      const x = i / seg,
        p = B(x),
        d = D(x);
      A = norm(mad(A, d, -dot(A, d)));
      const n = cross(A, d);
      const c = [0, 1, 2].map((j) => mix(t.c0[j], t.c1[j], x) * tone);
      M.col = c;
      M.ao = mix(t.c0[3], t.c1[3], x);
      const put = (o, h, sh) => {
        const P = mad(mad(p, A, o), n, h),
          nn = norm(mad(n, A, sh));
        const wy = own ? -(tagw + 65536 * Math.round(64 + 6 * Math.sign(o) * Math.min(1, x * 2.5))) : t.near.w0[1];
        M.wind = [
          mix(t.w[0], t.w[1], x),
          wy,
          own ? Math.max(1 / 256, t.w[4] * x * (0.8 + 0.2 * x)) : t.w[4] * x * x,
          mix(t.w[2], t.w[3], x),
        ];
        M.v(P[0], P[1], P[2], nn[0], nn[1], nn[2], o < 0 ? 0 : o > 0 ? 1 : 0.5, x);
      };
      if (i === seg) {
        put(0, 0, 0);
        break;
      }
      const hw = hw0 * prof(x),
        fk = LOOK.fold * mix(1.6, 0.6, x);
      if (across === 2) {
        put(-hw, -fk * hw, -fk);
        put(0, 0, 0);
        put(hw, -fk * hw, fk);
      } else {
        put(-hw, 0, -fk * 0.6);
        put(hw, 0, fk * 0.6);
      }
    }
    for (let i = 0; i < seg - 1; i++)
      for (let j = 0; j < across; j++) {
        const a = b0 + i * cols + j,
          c = a + cols;
        M.tri(a, a + 1, c);
        M.tri(a + 1, c + 1, c);
      }
    const a = b0 + (seg - 1) * cols;
    for (let j = 0; j < across; j++) M.tri(a + j, a + j + 1, a + cols);
  }
  return true;
}

export function copyRange(M, g, a, b, X) {
  const { at, nr } = reader(g, X),
    base = M.n,
    c4 = (A, v) => [A[v * 4], A[v * 4 + 1], A[v * 4 + 2], A[v * 4 + 3]];
  for (let v = a; v < b; v++) {
    const c = c4(g.color, v);
    M.col = c;
    M.ao = c[3];
    M.wind = c4(g.wind, v);
    M.ex = c4(g.extra, v);
    M.vp(at(v), nr(v), g.uv[v * 2], g.uv[v * 2 + 1]);
  }
  const I = g.index;
  for (let i = 0; i < I.length; i += 3)
    if (I[i] >= a && I[i] < b) M.tri(I[i] - a + base, I[i + 1] - a + base, I[i + 2] - a + base);
}
export { Mesh };
