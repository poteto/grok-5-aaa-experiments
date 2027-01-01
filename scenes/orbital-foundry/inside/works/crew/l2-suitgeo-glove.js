import * as F from '../l2/feat-suit.js';
const TAU = Math.PI * 2,
  sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  ss = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  bell = (x, w) => Math.exp(-(x / w) * (x / w)),
  wrap = (t) => t - TAU * Math.round(t / TAU),
  DIG = [
    [0.097, 0.045, 0.072, 0.0116],
    [0.106, 0.049, 0.08, 0.0118],
    [0.101, 0.046, 0.076, 0.0113],
    [0.083, 0.037, 0.06, 0.0103],
    [0.101, 0.044, 0.075, 0.0131],
  ],
  box = (x, y, hx, hy, r) => {
    const a = Math.abs(x) - hx + r,
      b = Math.abs(y) - hy + r;
    return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
  },
  E = 0.0025,
  pad = (d, h, dome = 0.4) => h * ss(E, -E, d) * (1 - dome + dome * Math.sin(1.5708 * sat(-d / 0.008))),
  rim = (d) => bell(d - 0.0025, 0.003);
function backEdge(u, v) {
  const a = u / 0.04,
    t = sat((v - 0.008) / 0.092),
    a0 = -1.9 + 0.15 * t,
    a1 = 0.95 + 0.3 * ss(0.1, 1, t),
    w = sat((a - a0) / (a1 - a0)),
    e = Math.abs(w * 2 - 1),
    x1 = 0.1 - 0.022 * e * e * e - 0.002 * (1 - e);
  return Math.max(0, Math.min(x1 - v, Math.min(w, 1 - w) * 0.11));
}
let H = 0,
  C = 0,
  D = 0;
const stitch = (d) => -4e-4 * bell(d, 0.0011),
  SHAPE = {
    finger(u, v) {
      const i = Math.min(4, Math.max(0, Math.floor((v + 0.1) / 0.37))),
        L = DIG[i],
        s = v - i * 0.37,
        x = wrap(u / L[3]) * L[3],
        hw = L[3] * 0.8,
        j = s < (L[1] + L[2]) / 2 ? L[1] : L[2],
        dk = box(x, s - j, hw, j === L[1] ? 0.008 : 0.0065, 0.006),
        dp = i === 4 ? 1 : box(x, s - L[1] * 0.5, hw * 0.85, L[1] * 0.5 - 0.016, 0.006),
        d = Math.min(dk, dp);
      ((H = Math.max(pad(dk, 0.003, 0.6), pad(dp, 0.0022, 0.6))), (C = rim(d)), (D = stitch(Math.abs(x) - 1.2 * L[3])));
    },
    back(u, v, e) {
      const fan = 0.7 + 0.3 * sat((v - 0.02) / 0.07),
        c = (u / fan + 0.0105) / 0.024,
        x = (c - Math.floor(c) - 0.5) * 0.024 * fan,
        inn = ss(0.004, 0.012, e),
        dk = box(x, v - 0.081, 0.0085, 0.009, 0.008),
        dt = box(x, v - 0.058, 0.0065, 0.009, 0.006),
        ds = Math.abs(v - 0.034) - 0.008,
        k = ss(0.002, 0.007, e);
      ((H = Math.max(Math.max(pad(dk, 0.004, 0.65), pad(dt, 0.0028, 0.65)) * inn, pad(ds, 0.003, 0.3) * k)),
        (C = Math.max(rim(Math.min(dk, dt)) * inn, rim(ds) * k)),
        (D = stitch(e - 0.005) + k * stitch(ds + 0.003)));
    },
    cuff(u, v) {
      const d = Math.abs(v + 0.012) - 0.011,
        rib = 0.5 + 0.5 * Math.cos(u * 785.4),
        bu = u - 0.2827 * Math.round(u / 0.2827),
        db = box(bu, v + 0.012, 0.015, 0.013, 0.004),
        slot = box(Math.abs(bu) - 0.01, v + 0.012, 0.002, 0.008, 0.001);
      ((H =
        Math.max(pad(d, 0.0026, 0.25), 6e-4 * rib * ss(0.002, 0.006, d)) +
        pad(db, 0.0015, 0.1) -
        0.0012 * ss(0.001, -0.001, slot)),
        (C = Math.max(rim(d), ss(0.001, -0.001, slot))),
        (D = stitch(d + 0.003)));
    },
  },
  PIN = {
    finger(u, v) {
      const i = Math.min(4, Math.max(0, Math.floor((v + 0.1) / 0.37))),
        L = DIG[i],
        s = v - i * 0.37,
        aa = Math.abs(wrap(u / L[3])),
        root = i === 4 ? 1 - ss(L[1] * 0.5, L[1] - 0.008, s) : 1 - ss(-0.004, 0.008, s);
      return Math.max(ss(1.15, 1.6, aa), ss(L[0] - 0.02, L[0] - 0.012, s), root);
    },
    back: (u, v) => 1 - ss(0, 0.004, backEdge(u, v)),
    cuff: (u, v) => Math.max(1 - ss(-0.03, -0.025, v), ss(0.002, 0.008, v)),
  };
function glovePart(k, part) {
  const at = { kind: 'glove', part, mask: 0.05 },
    f = SHAPE[k],
    ev = (u, v, mask) => {
      ((at.mask = k === 'back' ? Math.min(backEdge(u, v), mask >= 0 && mask < 1 ? mask : 1) : 0.05), f(u, v, at.mask));
    };
  return {
    h: (u, v, mask, edge = 0.001) => (
      ev(u, v, mask),
      Math.max(0, Math.max(H, 0.6 * F.height(u, v, at)) + D * ss(0.0022, 0.0012, edge))
    ),
    cav: (u, v, mask) => (ev(u, v, mask), C * (1 - PIN[k](u, v))),
    pin: PIN[k],
  };
}
export { glovePart };
