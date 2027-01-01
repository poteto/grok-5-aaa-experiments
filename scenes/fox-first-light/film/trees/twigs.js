import { rng, clamp, lerp } from './util.js';

export const TW = { HW: 0.3, NV: 8, NL: 4, MAX: 32, GX: 16, GY: 32, NC: 3 };
const COUNT = [6, 10, 18, 32],
  MARGIN = [0.09, 0.055, 0.03, 0.015];

export const wander = (w, t) => {
  const a = w.kink;
  if (a >= 0) return a * Math.sin(t * 6.2832 * 0.8 + w.ph) * Math.min(1, t * 4);
  const z = t * 1.7 + w.ph,
    f = z - Math.floor(z);
  return -a * (Math.abs(2 * f - 1) * 2 - 1) * Math.min(1, t * 4);
};
export const xAt = (w, t) => w.x0 + w.dx * (t + w.bend * t * (1 - t)) + wander(w, t);

export function growBundle(hang, lvl, v) {
  const R = rng(3000 + (hang ? 0 : 700) + lvl * 60 + v * 3 + 1),
    lim = TW.HW * 0.9,
    n = COUNT[lvl];
  const out = [],
    cores = [];
  const mk = (x0, t0, L, dx, bend, r0, resp, kink) => {
    L = Math.max(0.08, Math.min(L, 0.97 - t0));
    dx = clamp(x0 + dx, -lim, lim) - x0;
    const w = { t0, L, x0, dx, bend, r0, resp, dz: R.r(-0.8, 0.8), kink, ph: R() * (kink >= 0 ? 6.28 : 1) };
    out.push(w);
    return w;
  };
  const pick = () => (R() < 0.3 ? R.r(1.2, 1.55) : R.r(0.7, 1.05));
  const from = (p, t) => [xAt(p, t), p.t0 + p.L * t];
  const kk = (s = 1) => (hang ? R.r(0.004, 0.014) * s : -R.r(0.004, 0.011) * s);
  const side0 = R() < 0.5 ? 1 : -1;
  const lean = side0 * R.r(0.06, 0.18);
  const main = mk(
    -side0 * R.r(0, 0.06),
    0.0,
    R.r(0.8, 0.95),
    lean,
    hang ? R.r(0.5, 1.0) : R.r(-0.6, 0.2),
    1.5,
    0.7,
    kk(1.2),
  );
  const nT = lvl === 0 ? 2 : 3;
  const per = Math.floor((n - 1) / nT);
  for (let k = 0; k < nT; k++) {
    const cnt = k === nT - 1 ? n - out.length : per;
    const s = (k % 2 ? 1 : -1) * side0;
    const tm = k === nT - 1 && nT === 3 ? R.r(0.45, 0.6) : lerp(0.05, 0.4, (k + R() * 0.8) / nT);
    const [x0, t0] = from(main, tm);
    const rem = 0.96 - t0;
    const tr = pick();
    let L, dx, bend;
    if (hang) {
      L = rem * R.r(0.7, 1.0);
      dx = s * R.r(0.1, 0.24) * (k === 2 ? 0.5 : 1);
      bend = R.r(0.8, 1.0);
    } else {
      L = Math.min(rem, R.r(0.5, 0.75));
      dx = s * L * R.r(0.3, 0.65) * (k === 2 ? 0.5 : 1);
      bend = R.r(-0.7, -0.2);
    }
    if (Math.abs(x0 + dx) > lim) dx = Math.sign(dx) * lim - x0;
    const lead = mk(x0, t0, L, dx, bend, 1.2, tr, kk());
    const spread = (hang ? 0.09 : 0.12) * R.r(0.7, 1.3);
    const kids = [lead];
    for (let j = 1; j < cnt; j++) {
      const par = j > 3 && R() < 0.45 ? kids[Math.floor(R() * kids.length)] : lead;
      const t = R.r(0.03, 0.65);
      const [cx, cy] = from(par, t);
      const off = (R() < 0.5 ? 1 : -1) * spread * R.r(0.3, 1.4) * (par === lead ? 1 : 0.7);
      const rest = par.L * (1 - t);
      const cl = hang
        ? Math.min(0.97 - cy, Math.max(0.15, rest * R.r(0.5, 1.3)))
        : Math.max(0.12, rest * R.r(0.4, 1.0));
      const cdx = (xAt(par, 1) - cx) * Math.min(1.2, cl / Math.max(rest, 0.05)) * 0.7 + off;
      const cb = hang ? R.r(0.5, 1.0) : R.r(-0.8, 0.6);
      const ch = mk(cx, cy, cl, cdx, cb, R.r(0.75, 1.05), tr * R.r(0.8, 1.2), kk(R.r(0.6, 1.3)));
      if (ch.L > 0.25) kids.push(ch);
    }
    cores.push({
      t0: lead.t0 + lead.L * 0.1,
      L: lead.L * 0.85,
      x0: xAt(lead, 0.1),
      dx: xAt(lead, 0.95) - xAt(lead, 0.1),
      bend: lead.bend,
      w: spread * 0.6,
      resp: tr,
    });
  }
  out.cores = cores;
  return out;
}

export const HEAD = 1 + TW.NC * 2;
export const STRIDE = HEAD + TW.MAX * 3 + (TW.GX * TW.GY) / 4;
export function buildTwigs(gen = growBundle) {
  const { HW, NV, NL, MAX, GX, GY, NC } = TW,
    NB = 2 * NL * NV;
  const F = new Float32Array(NB * STRIDE * 4),
    U = new Uint32Array(F.buffer);
  let lost = 0,
    all = 0;
  const cw = (2 * HW) / GX,
    ch = 1 / GY;
  for (let kind = 0; kind < 2; kind++)
    for (let l = 0; l < NL; l++)
      for (let v = 0; v < NV; v++) {
        const b = (kind * NL + l) * NV + v,
          o = b * STRIDE * 4,
          ws = gen(kind === 0, l, v);
        let len = 0,
          rs = 0;
        for (const w of ws)
          for (let s = 0; s < 8; s++) {
            const t = (s + 0.5) / 8,
              sl = (w.dx * (1 + w.bend * (1 - 2 * t))) / w.L,
              a = (w.L / 8) * Math.hypot(1, sl) * w.r0 * (1 - 0.6 * t);
            len += a;
            rs += a * w.resp * (0.8 + 0.5 * t);
          }
        const nr = len / rs;
        let ca = 0;
        for (let c = 0; c < NC; c++) {
          const C = ws.cores[c];
          if (!C) {
            F.set([2, 1, 0, 0, 0, 0.01, 0, 0], o + 4 + c * 8);
            continue;
          }
          F.set([C.t0, 1 / C.L, C.x0, C.dx, C.bend, C.w, C.resp * nr, 0], o + 4 + c * 8);
          ca += (((C.w * 16) / 15) * C.L * 2) / 3;
        }
        ws.forEach((w, i) =>
          F.set(
            [w.t0, 1 / w.L, w.x0, w.dx, w.bend, w.r0, w.resp * nr, w.dz, w.kink, w.ph, 0, 0],
            o + HEAD * 4 + i * 12,
          ),
        );
        F.set([len, ws.length, ca, 0], o);
        const m = MARGIN[l],
          cells = Array.from({ length: GX * GY }, () => new Map());
        ws.forEach((w, i) => {
          const ns = Math.ceil(w.L / (ch * 0.4));
          for (let s = 0; s <= ns; s++) {
            const t = s / ns,
              y = w.t0 + w.L * t,
              x = xAt(w, t);
            const sl = Math.abs((w.dx * (1 + w.bend * (1 - 2 * t))) / w.L),
              mm = m * Math.min(1.8, Math.hypot(1, sl));
            const gx0 = Math.max(0, Math.floor((x - mm + HW) / cw)),
              gx1 = Math.min(GX - 1, Math.floor((x + mm + HW) / cw));
            const gy0 = Math.max(0, Math.floor((y - m * 0.6) / ch)),
              gy1 = Math.min(GY - 1, Math.floor((y + m * 0.6) / ch));
            for (let gy = gy0; gy <= gy1; gy++)
              for (let gx = gx0; gx <= gx1; gx++) {
                const cx0 = -HW + gx * cw,
                  cy0 = gy * ch;
                const d = Math.max(cx0 - x, x - cx0 - cw, 0) / mm,
                  dy = Math.max(cy0 - y, y - cy0 - ch, 0);
                const sc = (1.2 - d) * (dy > 0 ? 0.4 : 1) * w.r0,
                  M = cells[gy * GX + gx];
                if (sc > (M.get(i) || 0)) M.set(i, sc);
              }
          }
        });
        cells.forEach((M, c) => {
          const hits = [...M].sort((p, q) => q[1] - p[1]);
          hits.forEach((h, k) => {
            all += h[1];
            if (k >= 4) lost += h[1];
          });
          let z = 0;
          for (let h = 0; h < 4; h++) z |= (h < hits.length ? hits[h][0] : 255) << (h * 8);
          U[o + HEAD * 4 + MAX * 12 + c] = z >>> 0;
        });
      }
  buildTwigs.lost = lost / all;
  return F;
}

export function growAiry(hang, lvl, v) {
  const R = rng(9100 + (hang ? 0 : 700) + lvl * 60 + v * 3 + 1),
    lim = TW.HW * 0.92,
    n = [6, 9, 13, 18][lvl];
  const out = [],
    cores = [];
  const mk = (x0, t0, L, dx, bend, r0, resp, kink) => {
    L = Math.max(0.08, Math.min(L, 0.97 - t0));
    dx = clamp(x0 + dx, -lim, lim) - x0;
    const w = { t0, L, x0, dx, bend, r0, resp, dz: R.r(-0.8, 0.8), kink, ph: R() * (kink >= 0 ? 6.28 : 1) };
    out.push(w);
    return w;
  };
  const pick = () => (R() < 0.3 ? R.r(1.3, 1.8) : R.r(0.55, 1.05));
  const kk = (s = 1) => (hang && R() < 0.6 ? R.r(0.003, 0.009) * s : -R.r(0.005, 0.012) * s);
  const side0 = R() < 0.5 ? 1 : -1;
  const main = mk(-side0 * R.r(0.04, 0.14), 0, R.r(0.6, 0.9), side0 * R.r(0.12, 0.3), R.r(0.2, 0.8), 1.5, 0.6, kk(1.3));
  const all = [main];
  for (let j = 1; j < n; j++) {
    const par = j < n * 0.6 || R() < 0.5 ? main : all[Math.floor(R() * all.length)];
    const t = par === main ? clamp(0.05 + 0.85 * ((j * 0.618 + R() * 0.15) % 1), 0.03, 0.9) : R.r(0.2, 0.6);
    const cx = xAt(par, t),
      cy = Math.min(par.t0 + par.L * t, 0.8);
    const s = (j % 2 ? 1 : -1) * (R() < 0.25 ? -1 : 1);
    const rest = 0.96 - cy;
    const L = Math.max(0.12, rest * (hang ? R.r(0.5, 1.0) : R.r(0.4, 0.9)));
    let dx = s * (hang ? R.r(0.05, 0.24) : L * R.r(0.3, 0.8)) * (par === main ? 1 : 0.6);
    if (Math.abs(cx + dx) > lim) dx = -dx * 0.8;
    const bend = hang ? R.r(0.5, 1.0) : R.r(-0.7, 0.5);
    const ch = mk(cx, cy, L, dx, bend, R.r(0.7, 1.05), pick(), kk(R.r(0.6, 1.4)));
    if (ch.L > 0.25) all.push(ch);
  }
  for (let k = 0; k < 3; k++)
    cores.push({
      t0: 0.08 + k * 0.12,
      L: 0.7 - k * 0.08,
      x0: (k - 1) * 0.05,
      dx: (k - 1) * 0.08,
      bend: 0.3,
      w: 0.11,
      resp: R.r(0.85, 1.15),
    });
  out.cores = cores;
  return out;
}
export function buildBoth() {
  const a = buildTwigs(),
    b = buildTwigs(growAiry),
    o = new Float32Array(a.length * 2),
    U = new Uint32Array(o.buffer);
  U.set(new Uint32Array(a.buffer));
  U.set(new Uint32Array(b.buffer), a.length);
  return o;
}
