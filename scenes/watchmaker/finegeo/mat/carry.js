const { PI, hypot, atan2, sin, cos, abs, max } = Math,
  TURN = PI * 2,
  N = 4096;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const tab = (G) => ({ g: G.g, w: G.w, h: G.h });
const fib = (l) =>
  (l || []).map((o) => ({ pts: o.pts, r: o.r, x: o.x, z: o.z, tone: o.tone, free: !!o.free, clump: !!o.clump }));

export function carry(D) {
  const { F, L, T, tool } = D,
    C = F.C;
  const R = new Float64Array(N + 1),
    K = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const a = -PI + (TURN * i) / N;
    R[i] = F.reach(a, 0);
    K[i] = 1 / (R[i] - F.reach(a, 1));
  }
  return {
    C: { w: C.w, d: C.d, cx: C.cx, cz: C.cz, c: [C.c[0], C.c[1]] },
    cs: F.cs,
    sn: F.sn,
    R,
    K,
    sun: D.sun ? [...D.sun] : null,
    base: tab(D.baseG),
    top: tab(D.topG),
    hold: tab(T.hold),
    under: tab(T.under),
    tool: tool ? { x: tool.x, z: tool.z, dx: tool.dx, dz: tool.dz, len: tool.len, hw: tool.hw } : null,
    L: {
      thread: L.thread.map((s) => ({ pts: s.pts, r: s.r, x: s.x, z: s.z, tone: s.tone })),
      pills: L.pills.map((p) => ({ x: p.x, z: p.z, r: p.r, h: p.h, e: p.e, a: p.a, seed: p.seed })),
      fray: fib(L.fray),
      clumps: fib(L.clumps),
      worn: ((L.X && L.X.worn) || []).map((s) => ({ a: s.a, span: s.span, w: s.w })),
    },
  };
}

export function unpack(P) {
  const { C, R, K } = P;
  const at = (T, a) => {
    const f = ((a + PI) / TURN) * N,
      i = clamp(f | 0, 0, N - 1);
    return T[i] + (T[i + 1] - T[i]) * (f - i);
  };
  const reach = (a, e) => at(R, a) - e / at(K, a);
  const F = {
    C,
    cs: P.cs,
    sn: P.sn,
    reach,
    inset: (x, z) => {
      const a = atan2(z, x);
      return (at(R, a) - hypot(x, z)) * at(K, a);
    },
    along: (a, e) => {
      const r = reach(a, e);
      return [cos(a) * r, sin(a) * r];
    },
  };
  const grid = ({ g, w, h }) => {
    const sx = w / C.w,
      sz = h / C.d,
      hw = C.w / 2,
      hd = C.d / 2,
      um = w - 1.001,
      vm = h - 1.001;
    return (x, z) => {
      let u = (x + hw) * sx - 0.5,
        v = (z + hd) * sz - 0.5;
      u = u < 0 ? 0 : u > um ? um : u;
      v = v < 0 ? 0 : v > vm ? vm : v;
      const i = u | 0,
        j = v | 0,
        k = j * w + i,
        a = u - i,
        b = v - j;
      return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + w] * (1 - a) + g[k + w + 1] * a) * b;
    };
  };
  const base = grid(P.base),
    lift = grid(P.top);
  let tool = null;
  if (P.tool) {
    const { x, z, dx, dz, len, hw } = P.tool;
    tool = {
      at: (px, pz) => {
        const t = clamp((px - x) * dx + (pz - z) * dz, 0, len);
        return 1 - ss(hw, hw + 4, hypot(px - x - dx * t, pz - z - dz * t));
      },
    };
  }
  const worn = P.L.worn;
  const rimWear = (a) => {
    let w = 0;
    for (const s of worn) w = max(w, s.w * (1 - ss(0.45, 1.1, abs(atan2(sin(a - s.a), cos(a - s.a))) / s.span)));
    return w;
  };
  return {
    F,
    L: { ...P.L, X: { rimWear } },
    top: (x, z) => base(x, z) + lift(x, z),
    base,
    T: { hold: { get: grid(P.hold) }, under: { get: grid(P.under) } },
    tool,
    sun: P.sun,
  };
}
