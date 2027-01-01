export const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const sm = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, k) => a + (b - a) * k;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const pct = (A, u) => (A.length ? A[Math.min(A.length - 1, Math.max(0, Math.round(u * (A.length - 1))))] : NaN);
export function view(c, aspect = 16 / 9) {
  const f = norm(sub(c.target, c.position)),
    r = norm(cross(f, c.up || [0, 1, 0])),
    u = cross(r, f);
  const th = c.proj ? 1 / c.proj[5] : Math.tan(((c.fovY || 30) * Math.PI) / 360);
  const focus = c.focusDistance > 0 ? c.focusDistance : len(sub(c.target, c.position));
  return { p: [c.position[0], c.position[1], c.position[2]], f, r, u, th, asp: aspect, focus, field: 2 * th * focus };
}
export const depthOf = (V, p) => (p[0] - V.p[0]) * V.f[0] + (p[1] - V.p[1]) * V.f[1] + (p[2] - V.p[2]) * V.f[2];
export function proj(V, p) {
  const d = sub(p, V.p),
    z = dot(d, V.f),
    k = 1 / (Math.max(z, 1e-3) * V.th);
  return [(dot(d, V.r) * k) / V.asp, dot(d, V.u) * k, z];
}
const inside = (q, m = 1) => q[2] > 20 && Math.abs(q[0]) < m && Math.abs(q[1]) < m;
const HOME = [0, 15, 0];
const withHome = (V, P) => 1 - sm(0.45 * V.field + 20, 0.7 * V.field + 30, len(sub(HOME, P)));
const seg = (g) => [g.slice(0, 3), g.slice(3, 6), g[6], g[7]];
export function track(camAt, K, B, n = 17) {
  const L = [];
  for (let i = 0; i < n; i++) {
    const t = mix(K.t0 + 0.02, K.t1 - 0.02, i / (n - 1)),
      c = camAt(t);
    if (!c || !c.position || !c.target) continue;
    L.push({ t, V: view(c) });
  }
  if (L.length !== n) return { L, ch: { kind: 'cam', field: 500 }, C: null, G: null, W: null, pull: null, meter: null };
  const M = L[n >> 1].V;
  if (!B) {
    const e = 0.04 * M.field;
    return {
      L,
      ch: { kind: 'cam', field: M.field },
      C: L.map((l) => [l.V.focus, l.V.focus - e, l.V.focus + e]),
      G: null,
      W: null,
      pull: null,
      meter: null,
    };
  }
  return {
    L,
    ch: { kind: B.kind, field: B.field },
    C: B.span,
    G: B.lead ? B.lead.map(seg) : null,
    W: Array.isArray(B.work[0]) ? B.work : L.map(() => B.work),
    pull: B.pull ? B.pull.map((v) => [v]) : null,
    meter: B.meter ? seg(B.meter) : null,
  };
}
export function courseAt(L, C, t) {
  if (t <= L[0].t) return C[0];
  for (let i = 1; i < L.length; i++)
    if (t <= L[i].t) {
      const k = (t - L[i - 1].t) / (L[i].t - L[i - 1].t);
      return C[i].map((v, j) => mix(C[i - 1][j], v, k));
    }
  return C[C.length - 1];
}
export function leadAtT(L, C, t) {
  let i = 0;
  while (i < L.length - 1 && L[i + 1].t < t) i++;
  const a = C[i],
    b = C[Math.min(i + 1, C.length - 1)];
  if (!a || !b || a === b) return a || b;
  const k = cl((t - L[i].t) / (L[i + 1].t - L[i].t)),
    m = (p, q) => p.map((v, j) => mix(v, q[j], k));
  return [m(a[0], b[0]), m(a[1], b[1]), mix(a[2], b[2], k), mix(a[3], b[3], k)];
}
export function leadOn(V, G) {
  if (!G) return null;
  const a = proj(V, G[0]),
    b = proj(V, G[1]);
  if (a[2] < 30 || b[2] < 30) return null;
  return [
    a[0] * V.asp,
    a[1],
    b[0] * V.asp,
    b[1],
    cl(G[2] / (a[2] * V.th), 0.12, 0.6),
    cl(G[3] / (b[2] * V.th), 0.1, 0.6),
  ];
}
export function workOn(V, P, R) {
  if (!P) return null;
  const k = withHome(V, P);
  const B = P.map((v, i) => mix(v, HOME[i], k)),
    a = proj(V, P),
    b = proj(V, B);
  if (a[2] < 30 || b[2] < 30 || (!inside(a, 1.3) && !inside(b, 1.3))) return null;
  const rr = (r, z) => cl(r / (z * V.th), 0.06, 0.8);
  return [a[0] * V.asp, a[1], b[0] * V.asp, b[1], rr(R, a[2]), rr(R, b[2])];
}
const leadAt = (G, x, y) => {
  const dx = G[2] - G[0],
    dy = G[3] - G[1],
    h = cl(((x - G[0]) * dx + (y - G[1]) * dy) / Math.max(dx * dx + dy * dy, 1e-6));
  return Math.hypot(x - G[0] - dx * h, y - G[1] - dy * h) / mix(G[4], G[5], h);
};
export function measure(R, room) {
  const E = [],
    Z = [],
    D = [],
    subj = [],
    on = [],
    off = [];
  let cr = 0,
    cg = 0,
    cb = 0,
    out = 0,
    tot = 0;
  const diag = room
    ? Math.hypot(room.x1 - room.x0, room.z1 - room.z0, (room.ceil ?? 1900) - (room.floor ?? -950))
    : 6000;
  for (const { px, w, h, ex, V, sp, lead } of R) {
    const [f, a, b] = sp;
    const G = leadOn(V, lead);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4,
          r = px[i] * ex,
          g = px[i + 1] * ex,
          bb = px[i + 2] * ex,
          z = px[i + 3];
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * bb;
        if (!(l >= 0) || !(z > 0)) continue;
        const e = Math.log2(Math.max(l, 1e-5) / 0.18),
          sx = ((x + 0.5) / w) * 2 - 1,
          sy = ((y + 0.5) / h) * 2 - 1;
        E.push(e);
        tot++;
        const outside = z > diag * 1.05 + 500;
        if (outside) out++;
        Z.push(outside ? 1 : z > b ? 1 - b / z : z < a ? 1 - a / z : 0);
        if ((x + y * 3) % 7 === 0) D.push(Math.min(z, 1e5));
        if (z > a - 0.1 * f && z < b + 0.1 * f && Math.abs(sx) < 0.8 && Math.abs(sy) < 0.85) subj.push(e);
        if (G) {
          const q = leadAt(G, sx * V.asp, sy);
          if (q < 1) on.push(e);
          else if (q > 1.8 && !outside) off.push(e);
        }
        if (e > -5 && e < 3) {
          const k = 1 / (l + 0.05);
          cr += r * k;
          cg += g * k;
          cb += bb * k;
        }
      }
  }
  if (E.length < 50) return null;
  const srt = (A) => A.sort((p, q) => p - q);
  srt(E);
  srt(Z);
  srt(subj);
  srt(on);
  srt(off);
  const back = Z.filter((v) => v > 0.02),
    front = Z.filter((v) => v < -0.01);
  const inner = back.filter((v) => v < 1);
  return {
    p05: pct(E, 0.05),
    p10: pct(E, 0.1),
    p25: pct(E, 0.25),
    p50: pct(E, 0.5),
    p75: pct(E, 0.75),
    p90: pct(E, 0.9),
    p95: pct(E, 0.95),
    p99: pct(E, 0.99),
    p995: pct(E, 0.995),
    subj: subj.length > 20 ? pct(subj, 0.6) : pct(E, 0.6),
    back: back.length / tot,
    backMid: inner.length > tot * 0.05 ? pct(inner, 0.5) : back.length ? pct(back, 0.5) : 0.4,
    backHi: back.length ? pct(back, 0.9) : 0.5,
    on: on.length > 8 ? pct(on, 0.85) : null,
    off: off.length > 20 ? pct(off, 0.95) : null,
    D,
    hist: Array.from({ length: 41 }, (_, i) => pct(E, i / 100)),
    front: front.length / tot,
    frontLo: front.length > tot * 0.01 ? -pct(front, 0.1) : 0,
    out: out / tot,
    rb: cr > 0 && cb > 0 ? Math.log2(cr / cb) : 1,
    gm: cg > 0 ? Math.log2(cg / Math.sqrt(cr * cb)) : 0,
  };
}
const baseAt = (B, z) => {
  let a = Math.max(Math.abs(1 - B.focus / z) * B.R - 0.45, 0);
  a = (a * a) / (a + 0.5);
  return z < B.focus ? -a : a;
};
export function solve(ch, M, K, base, sp) {
  const H = ch.field,
    wide = ch.kind === 'wide',
    ease = K.ease;
  let T = K.blur * cl((700 / H) ** K.scale, 0.6, 3.2);
  const seen = M && M.back > 0.04 ? cl(M.backMid, 0.12, 0.7) : 0.4;
  const x = mix(wide ? 0.45 : 0.3, seen, K.fit);
  let shallow = wide ? K.shallow * (1 - sm(520, 680, H)) * K.gain : 0;
  const known = base && base.R > 0 && sp && K.honour > 0;
  if (known && wide)
    T = mix(
      T,
      Math.max(baseAt(base, base.focus + 1500), K.floor * cl((700 / H) ** K.scale, 0.6, 3)) * K.gain,
      K.honour,
    );
  T = Math.max(T, shallow);
  const aim = (T + Math.sqrt(T * T + 4 * T * ease)) / 2;
  const q = { R: cl(aim / x, 2, 160), ease, top: 0, frontTop: 0, frontK: K.frontK, T };
  const ceil = () => {
    q.top = Math.min(Math.max(q.T, 2) * K.top, K.max);
    q.frontTop = Math.min(Math.max(q.T * K.frontTop, 1.5), K.max * 0.7);
  };
  ceil();
  if (known && M && M.D && M.D.length > 100) {
    const D = M.D,
      g = K.gain * (wide ? 1 : K.bench),
      xb = [],
      xf = [];
    let wb = 0,
      wf = 0,
      hi = [];
    for (const z of D) {
      const b = baseAt(base, z);
      if (z >= base.focus) hi.push(b);
      if (wide) {
        if (z >= base.focus) wb += b;
        else wf -= b;
      } else if (z > sp[2]) wb += Math.max(b, 0);
      else if (z < sp[1]) wf += Math.max(-b, 0);
      if (z > sp[2]) xb.push(1 - sp[2] / z);
      else if (z < sp[1]) xf.push(1 - sp[1] / z);
    }
    hi.sort((u, v) => u - v);
    const floor = wide ? K.floor * 0.6 : 0.8;
    if (shallow > 0 && hi.length) shallow = Math.min(shallow, Math.max(pct(hi, 0.97) * g * 1.1, floor));
    q.T = Math.max(pct(hi, 0.97) * g || 0, floor, shallow);
    ceil();
    q.top = Math.min(q.top, Math.max(q.T * (wide ? 1.35 : 1.25), 3));
    if (wide) {
      q.top = Math.min(q.top, K.shelf);
      q.T = Math.min(q.T, K.shelf * 0.8);
    }
    const sum = (A) => {
      let s = 0;
      for (const v of A) s += Math.abs(cocAt(q, v));
      return s;
    };
    const bis = (lo, hi2, set, A, want) => {
      for (let i = 0; i < 18; i++) {
        const m = Math.sqrt(lo * hi2);
        set(m);
        if (sum(A) < want) lo = m;
        else hi2 = m;
      }
      set(Math.sqrt(lo * hi2));
    };
    if (xb.length > 20) {
      const R0 = q.R;
      let want = Math.max(wb * g, floor * 0.5 * xb.length);
      if (shallow > 0) {
        const keep = q.R;
        q.top = Math.min(Math.max(q.T * mix(K.top, 1.25, sm(0, 3, shallow)), 2), K.max, K.shelf);
        q.R = (shallow + ease) / Math.max(seen * mix(1, 0.7, sm(0, 3, shallow)), 0.2);
        want = Math.max(want, sum(xb));
        q.R = keep;
      }
      bis(1, Math.max(base.R * g * (wide ? 1.6 : 1.35), 4) * (shallow > 0 ? 2.5 : 1), (v) => (q.R = v), xb, want);
      q.R = mix(R0, q.R, Math.max(K.honour, 0.9));
    }
    if (!wide && xf.length > 8) {
      const hf = D.filter((z) => z < sp[1])
        .map((z) => Math.max(-baseAt(base, z), 0))
        .sort((u, v) => u - v);
      q.frontTop = Math.min(q.frontTop, Math.max(pct(hf, 0.95) * g * 1.3, 1.2));
    }
    if (xf.length > 8)
      bis(wide ? 0.3 : 0.45, 1.3, (v) => (q.frontK = v * K.frontK), xf, Math.max(wf * g, 0.3 * xf.length));
  }
  if (wide) q.top = Math.min(q.top, K.shelf);
  q.reach = M ? (M.front > 0.004 ? Math.min(q.frontTop, -cocAt(q, -M.frontLo * 1.6) + 0.5) : 0) : q.frontTop;
  q.far = M ? Math.min(q.top, cocAt(q, Math.max(M.backHi, x))) : q.top;
  return q;
}
export function defocusAt(q, a) {
  let lo = 0,
    hi = 4;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (cocAt(q, m) < a) lo = m;
    else hi = m;
  }
  return hi;
}
export function cocAt(q, x) {
  let a = Math.abs(x) * q.R * (x < 0 ? q.frontK : 1);
  a = (a * a) / (a + q.ease + 1e-4);
  const top = x > 0 ? q.top : q.frontTop,
    kn = 0.6 * top,
    s = top - kn;
  if (a > kn) a = kn + s * (1 - Math.exp((kn - a) / s));
  return x < 0 ? -a : a;
}
