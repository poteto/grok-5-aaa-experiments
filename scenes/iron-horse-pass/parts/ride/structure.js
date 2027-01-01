const TAU = Math.PI * 2,
  G = 9.81;
export function oscillator(f, xi, dt) {
  const w = TAU * f,
    wd = w * Math.sqrt(1 - xi * xi),
    e = Math.exp(-xi * w * dt),
    c = Math.cos(wd * dt),
    s = Math.sin(wd * dt) / wd;
  const A = e * (c + xi * w * s),
    B = e * s,
    C = -e * w * w * s,
    D = e * (c - xi * w * s);
  return {
    w,
    x: 0,
    v: 0,
    a: 0,
    step(F) {
      const xs = F / (w * w),
        d = this.x - xs,
        v = this.v;
      this.x = xs + A * d + B * v;
      this.v = C * d + D * v;
      this.a = F - 2 * xi * w * this.v - w * w * this.x;
      return this.x;
    },
  };
}
export const SPAN = { EI: 1.5 * 2 * 3.7e7, m: 2 * 230 + 400, xi: 0.04, carry: 900 };
export const TRUSS = { f: 4.2, xi: 0.03, sag: 0.015, m: 2600 };
export const BENT = { f: 2.2, xi: 0.05, k: 6e6 };
export function axlesOf(vehicles) {
  const out = [];
  let off = 0;
  vehicles.forEach((v, i) => {
    const ax = v.axles?.length ? v.axles : [0.1, 0.2, 0.8, 0.9].map((u) => ({ station: u * v.length, share: 1 }));
    const tot = ax.reduce((a, q) => a + (q.share ?? 1), 0),
      o = v.offset ?? off;
    for (const q of ax)
      out.push({ off: o + q.station, P: ((v.mass || 50000) * G * (q.share ?? 1)) / tot, i, driven: !!q.driven });
    off += v.length + (v.coupling?.gap || 0);
  });
  return out;
}
export function simulate({ bents, truss, axles, front, side = () => 0, t0 = 14, t1 = 35, hz = 240, out = 60 }) {
  const dt = 1 / hz,
    every = hz / out,
    n = Math.ceil((t1 - t0) * out) + 1;
  const spans = [];
  for (let k = 0; k + 1 < bents.length; k++) {
    const a = bents[k],
      b = bents[k + 1],
      L = b.s - a.s;
    if (!(a.height > 0 || b.height > 0) || L < 1) continue;
    const isT = truss && Math.abs(a.s - truss.s0) < 0.5;
    let f, xi, m, stiff;
    if (isT) {
      f = TRUSS.f;
      xi = TRUSS.xi;
      m = TRUSS.m;
      stiff = 1.1e6 / TRUSS.sag;
    } else {
      m = SPAN.m + SPAN.carry;
      stiff = (Math.PI ** 4 * SPAN.EI) / (2 * L ** 3);
      f = Math.sqrt(stiff / ((m * L) / 2)) / TAU;
      xi = SPAN.xi;
    }
    spans.push({
      s0: a.s,
      s1: b.s,
      L,
      f,
      xi,
      m,
      stiff,
      truss: isT,
      o: oscillator(f, xi, dt),
      q: new Float32Array(n),
      acc: new Float32Array(n),
      load: new Float32Array(n),
      arrive: null,
      peak: 0,
      peakAcc: 0,
    });
  }
  const posts = bents.map((b) => ({
    s: b.s,
    h: b.height,
    o: oscillator(BENT.f * Math.min(1.6, Math.max(0.7, Math.sqrt(12 / Math.max(4, b.height)))), BENT.xi, dt),
    x: new Float32Array(n),
    acc: new Float32Array(n),
    load: new Float32Array(n),
    peak: 0,
  }));
  const S = new Float64Array(axles.length);
  const pk = spans.map(() => 0),
    pb = posts.map(() => 0);
  for (let j = 0; j <= (n - 1) * every; j++) {
    const t = t0 + j * dt,
      s = front(t);
    if (s < bents[0].s - 6) continue;
    for (let k = 0; k < axles.length; k++) S[k] = s - axles[k].off;
    for (let i = 0; i < spans.length; i++) {
      const sp = spans[i];
      let F = 0,
        W = 0;
      for (let k = 0; k < axles.length; k++) {
        const x = S[k] - sp.s0;
        if (x <= 0) break;
        if (x < sp.L) {
          F += axles[k].P * Math.sin((Math.PI * x) / sp.L);
          W += axles[k].P;
          if (sp.arrive === null && axles[k].driven) sp.arrive = t;
        }
      }
      const w = sp.o.w;
      sp.o.step((F / sp.stiff) * w * w, dt);
      pk[i] = Math.max(pk[i], Math.abs(sp.o.a));
      if (j % every === 0) {
        const r = j / every;
        sp.q[r] = sp.o.x;
        sp.acc[r] = pk[i];
        sp.load[r] = W;
        pk[i] = 0;
        sp.peak = Math.max(sp.peak, sp.o.x);
        sp.peakAcc = Math.max(sp.peakAcc, sp.acc[r]);
      }
    }
    for (let i = 0; i < posts.length; i++) {
      const p = posts[i];
      if (!(p.h > 0)) continue;
      let W = 0,
        H = 0;
      for (let k = 0; k < axles.length; k++) {
        if (S[k] < p.s - 4.25) break;
        const d = Math.abs(S[k] - p.s);
        if (d < 4.25) {
          const sh = axles[k].P * (1 - d / 4.25);
          W += sh;
          H += sh * (0.02 * Math.sin(S[k] * 0.9 + k) + 1.5 * side(axles[k].i, t));
        }
      }
      const w = p.o.w;
      p.o.step((H / BENT.k) * w * w, dt);
      pb[i] += p.o.a / every;
      if (j % every === 0) {
        const r = j / every;
        p.x[r] = p.o.x;
        p.acc[r] = pb[i];
        p.load[r] = W;
        pb[i] = 0;
        p.peak = Math.max(p.peak, Math.abs(p.o.x));
      }
    }
  }
  const FR = Float64Array.from({ length: n }, (_, r) => front(t0 + r / out));
  const idx = (t) => Math.min(n - 1, Math.max(0, (t - t0) * out));
  const at = (arr, t) => {
    const x = idx(t),
      k = Math.min(n - 2, Math.floor(x)),
      u = x - k;
    return arr[k] + (arr[k + 1] - arr[k]) * u;
  };
  return {
    t0,
    t1,
    hz: out,
    n,
    spans,
    posts,
    axles,
    at,
    front: (t) => FR[Math.min(n - 1, Math.max(0, Math.round((t - t0) * out)))],
    spanAt: (s) => spans.find((q) => s >= q.s0 && s < q.s1) || null,
    postAt: (s) => posts.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a)),
    near(s, t, reach = 2.5) {
      const f = FR[Math.min(n - 1, Math.max(0, Math.round((t - t0) * out)))] - s;
      let W = 0;
      for (let k = 0; k < axles.length; k++) {
        const d = Math.abs(f - axles[k].off);
        if (d < reach) W += axles[k].P * (1 - d / reach);
        else if (f - axles[k].off < -reach) break;
      }
      return W;
    },
    sag(s, t) {
      const q = this.spanAt(s);
      return q ? at(q.q, t) * Math.sin((Math.PI * (s - q.s0)) / q.L) : 0;
    },
  };
}
