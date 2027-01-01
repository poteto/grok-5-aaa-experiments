const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

const biasAt = (v, t) => {
  if (!v) return 1;
  if (typeof v === 'number') return v;
  if (t <= v[0][0]) return v[0][1];
  for (let i = 1; i < v.length; i++)
    if (t < v[i][0]) {
      const a = v[i - 1],
        b = v[i];
      return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
    }
  return v[v.length - 1][1];
};

export function createSignal({ dead = 0.12, bias = {} } = {}) {
  let base = 1,
    ratio = 0,
    n = 0,
    deep = 0,
    calm = 9,
    miss = 0,
    since = 0,
    open = false,
    outT = 0,
    inT = 0,
    mix = 0;
  const hist = [];
  return {
    get k() {
      return open ? ratio : base;
    },
    get open() {
      return open;
    },
    set(v) {
      base = v;
      ratio = 0;
      n = 0;
      open = false;
      mix = 0;
    },
    feed(r, exp, dt, cut, shot, t = 0) {
      if (cut) {
        hist.length = 0;
        since = 0;
        if (!open) {
          r.gpuMs = null;
          r.missed = false;
        }
        return r;
      }
      since++;
      if (!(exp > 0)) return r;
      hist.push(exp);
      if (hist.length > 8) hist.shift();
      const e = hist[0],
        B = biasAt(bias[shot], t),
        g = r.gpuMs;
      const behind = r.saturated || r.inFlight >= 3;
      deep = behind ? deep + dt : Math.max(0, deep - dt * 0.5);
      miss = Math.max(0, miss - dt * 2) + (r.missed && since > 10 ? 1 : 0);
      if (g > 0 && since > 8) {
        const x = clamp(g / B / e, 0.5, 2.5),
          y = n > 10 ? clamp(x, ratio - 0.5, ratio + 0.5) : x;
        ratio = n ? ratio + (y - ratio) * (1 - Math.exp(-dt / 0.3)) : y;
        n++;
      }
      const over = deep > 0.25 || miss > 5;
      calm = over ? 0 : calm + dt;
      if (n > 20) {
        const d = Math.abs(ratio / base - 1);
        outT = d > dead ? outT + dt * (d > dead * 1.8 ? 2 : 1) : 0;
        inT = d < dead * 0.6 ? inT + dt : 0;
        if (outT > 0.3 || over) open = true;
        else if (open && inT > 1 && calm > 1) open = false;
      } else if (over) open = true;
      mix = clamp(mix + (open ? dt * 5 : -dt), 0, 1);
      if (!open) r.missed = false;
      if (g > 0) {
        r.raw = g;
        const d = n > 20 ? clamp(ratio / base - 1, -dead, dead) : 0;
        const held = e * base * (1 + d * 0.2);
        r.gpuMs = held + (g / B - held) * mix;
      }
      return r;
    },
  };
}
