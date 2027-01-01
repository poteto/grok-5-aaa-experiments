import { rng } from '../geo.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function densify(l, Gr) {
  const m = Gr.limb(l.n + 16, l.lvl, l.kind),
    ao = [];
  for (let i = 0; i < l.n; i++) {
    const y = l.p[i * 3 + 1];
    if (i && y < 0.3) {
      const k = Math.ceil((y - l.p[i * 3 - 2]) / 0.08),
        L = (A, c, w, t) => A[(i - 1) * w + c] * (1 - t) + A[i * w + c] * t;
      for (let q = 1; q < k; q++) {
        const t = q / k;
        Gr.push(m, L(l.p, 0, 3, t), L(l.p, 1, 3, t), L(l.p, 2, 3, t), L(l.r, 0, 1, t), L(l.w, 0, 1, t));
        ao.push(L(l.ao, 0, 1, t));
      }
    }
    Gr.push(m, l.p[i * 3], y, l.p[i * 3 + 2], l.r[i], l.w[i]);
    ao.push(l.ao[i]);
  }
  Object.assign(l, { p: m.p, r: m.r, s: m.s, w: m.w, n: m.n, ao: Float32Array.from(ao) });
}

function squareAxis(l, Gr) {
  const a = Gr.stemAt(l, 0).p,
    b = Gr.stemAt(l, 1.2).p,
    dx = b[0] - a[0],
    dz = b[2] - a[2],
    d = Math.hypot(dx, dz);
  if (d < 0.15) return;
  const ang = Math.atan2(dz, dx);
  if (Math.abs(Math.cos(ang - l.form.a0)) > 0.7) l.form.a0 = ang + Math.PI / 2;
}

export function correct(T, c, Gr) {
  const f = c.form,
    H = f.vis / f.sc,
    ca = Math.cos(f.ax),
    sa = Math.sin(f.ax),
    R = rng(f.seed + 404);
  const formed = T.limbs.filter((l) => l.form);
  for (const l of formed) {
    if (!l.form.leader) densify(l, Gr);
    squareAxis(l, Gr);
  }
  if (f.role === 'cross') {
    const A = (f.role === 'cross' ? 0.06 : 0.035) * f.k * H,
      k0 = H * R.range(0.45, 0.6);
    const off = (y) => {
      const h = Math.max(0, y),
        t = Math.min(h / (H * 1.3), 1);
      const v = A * Math.sin(Math.PI * t) - A * 0.3 * ss(k0 - 0.3, k0 + 0.4, h) * (1 - ss(H * 1.2, H + 3, h));
      return [ca * v, sa * v];
    };
    let o = [0, 0];
    for (const l of T.limbs) {
      if (!l.stem && l.lvl <= 1) o = off(l.p[1]);
      for (let i = 0; i < l.n; i++) {
        const d = l.stem ? off(l.p[i * 3 + 1]) : o;
        l.p[i * 3] += d[0];
        l.p[i * 3 + 2] += d[1];
      }
    }
  }
  if (f.role === 'fork') {
    const q = formed.find((l) => l.form.leader),
      main = formed.find((l) => !l.form.leader);
    if (q && main) {
      const y0 = q.p[1];
      for (let i = 0; i < q.n; i++) {
        const y = q.p[i * 3 + 1],
          e = y - y0,
          p = Gr.stemAt(main, y).p;
        const back = 0.11 * ss(0.7, 3.0, e) + 0.05 * Math.max(0, e - 2.6);
        const sep = Math.hypot(q.p[i * 3] - p[0], q.p[i * 3 + 2] - p[2]),
          b = Math.min(back, sep * 0.45);
        q.p[i * 3] -= ca * b;
        q.p[i * 3 + 2] -= sa * b;
        q.r[i] *= 1 - 0.18 * ss(0.2, 2.5, e);
      }
    }
  }
  return T;
}
