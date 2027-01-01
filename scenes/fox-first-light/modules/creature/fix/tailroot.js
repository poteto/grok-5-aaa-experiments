import { add, sub, mul, norm, mix, mix3, clamp, sstep, noise, dist } from '../core/v3.js';
const D = Math.PI / 180;

export const ROOT = { top: 0.007, side: 0.006, under: 0.012, len: 0.008, lift: 9, carry: 0.13 };

function axis(J) {
  const r = J.tail[0],
    t = norm(sub(J.tail[2], r)),
    up = [t[1], -t[0], 0];
  return { r, t, up: up[1] < 0 ? mul(up, -1) : up };
}
const along = (A, x, y) => (x - A.r[0]) * A.t[0] + (y - A.r[1]) * A.t[1];

export function rootShape(J, axial) {
  const A = axis(J),
    old = axial.d,
    seg = dist(J.tail[0], J.tail[1]);
  const swell = (x, y, z) => {
    const a = along(A, x, y),
      out = 1 - sstep(0.0, 2.8 * seg, a),
      w = sstep(-0.1, -0.015, a) * out;
    if (w <= 0) return 0;
    const h = (x - A.r[0]) * A.up[0] + (y - A.r[1]) * A.up[1],
      az = Math.abs(z);
    const keep = 1 - sstep(0.05, 0.1, Math.hypot(h, az) - 0.03 * (1 - sstep(-0.03, 0.05, a)));
    const s = clamp(h / 0.03, -1, 1);
    return (
      keep *
      (w * (ROOT.side * (1 - Math.abs(s)) + ROOT.top * Math.max(s, 0)) +
        out * sstep(-0.05, 0.0, a) * ROOT.under * Math.max(-s, 0))
    );
  };
  axial.d = (x, y, z) => {
    const d = old(x, y, z);
    return x < A.r[0] + 0.09 && d < 0.06 ? d - swell(x, y, z) : d;
  };
  axial.hi = [axial.hi[0], axial.hi[1] + 0.01, 0.11];
}

export function rootCoat(G, S, F) {
  const J = S.J,
    A = axis(J),
    g = G.groom,
    seg = dist(J.tail[0], J.tail[1]),
    Z = S.axial.masses.zone;
  return (o, p, n, wf) => {
    const a = along(A, p[0], p[1]);
    if (a < -0.11 || a > 0.2 || p[0] > J.hind[0][0] + 0.08) return 0;
    const h = (p[0] - A.r[0]) * A.up[0] + (p[1] - A.r[1]) * A.up[1];
    const gate =
      (1 - sstep(0.035, 0.075, -h)) *
      (1 - 0.8 * wf) *
      sstep(J.hind[0][1] - 0.1, J.hind[0][1] - 0.05, p[1] + Math.max(a, 0) * 0.7);
    if (gate <= 0) return 0;
    const nz = 0.015 * clamp(2.5 * noise(p[0] * 30, p[1] * 30, p[2] * 30 + 5), -1, 1),
      q = a + nz;
    const w = sstep(-0.1, 0.0, a) * (1 - sstep(0.05, ROOT.carry + 0.04, a)) * gate;
    const L = (g.tail / 1000) * g.all,
      onT = sstep(-0.09, 0.03, a);
    const len = Math.max(
      o.len,
      mix(
        o.len,
        L * mix(0.78, 1.0, sstep(-0.06, 0.07, a)) +
          ROOT.len * Math.exp(-(((a - 0.01) / 0.05) ** 2)) * (1 - sstep(0.0, 0.025, h)),
        onT * gate,
      ),
    );
    o.len = mix(o.len, len, gate);
    const dn = 1 - sstep(-0.005, 0.025, h),
      lift = (mix(g.backLift - 2, g.tailLift - 4 + ROOT.lift * 0.5, dn) + 8 * (1 - dn) * sstep(0.0, 0.1, a)) * D;
    o.lift = mix(o.lift, Math.max(o.lift, lift), w * mix(sstep(-0.03, 0.08, a), onT, dn));
    o.lift = mix(o.lift, Math.min(o.lift, lift), (1 - dn) * w * (1 - sstep(0.02, 0.1, a)));
    o.grav = mix(o.grav, g.grav * 0.4, sstep(-0.07, 0.03, a) * (1 - sstep(0.05, 0.1, a)) * gate);
    o.dens = mix(o.dens, Math.max(o.dens, mix(0.8, 1.2, onT)), w);
    const flow = norm(add(A.t, [0, -0.25 * sstep(0.01, -0.03, h), 0]));
    o.comb = norm(mix3(o.comb, flow, 0.85 * sstep(-0.1, -0.01, a) * gate));
    if (a > -0.08) {
      const c = { ...o, col: mix3(F.C.dark, F.C.red, sstep(15, 70, h > 0 ? 20 : 90)), dark: 0, pale: 0 };
      const cp = [J.hind[0][0] - 0.02, mix(J.hind[0][1] - 0.01, J.hind[0][1] + 0.035, sstep(-0.03, 0.03, h)), p[2]];
      Z(c, cp, [0, clamp(h / 0.03, -1, 1), 0.7], 0, 0);
      const on = sstep(-0.06, 0.0, q) * (1 - sstep(0.03, ROOT.carry + 0.03 * (h > 0 ? 1 : 0), q)) * gate;
      const gl = G.mark.gland * Math.exp(-(((a / (8 * seg) - 0.27) / 0.05) ** 2)) * sstep(0.0, 0.02, h);
      const k = on * (1 - gl);
      o.col = mix3(o.col, c.col, k);
      o.griz = mix(o.griz, c.griz, k);
      o.band = mix(o.band, c.band, k);
    }
    return w;
  };
}

export function rootShare(B, m, formW) {
  const isT = B.map((b) => (/^tail/.test(b.name) ? 1 : 0)),
    r = B.find((b) => b.name === 'tail1'),
    t = r && norm(sub(r.tail, r.head));
  return (v, b) => {
    if (!r) return [formW[b], 0];
    let w = 0,
      fw = 0;
    for (let k = 0; k < 4; k++) {
      const j = m.boneIdx[4 * v + k],
        q = m.boneW[4 * v + k];
      w += isT[j] * q;
      fw += formW[j] * q;
    }
    if (w <= 0.001) return [formW[b], 0];
    const a = (m.pos[3 * v] - r.head[0]) * t[0] + (m.pos[3 * v + 1] - r.head[1]) * t[1];
    const k = w * sstep(-0.01, 0.1, a);
    return [mix(formW[b], fw, sstep(0, 0.3, w)), Math.max(1, Math.round(15 * k)) * (k > 0.03 ? 1 : 0)];
  };
}

export const JOINT = { soft: 0.04, grow: 0.7, cap: 1.0 };
