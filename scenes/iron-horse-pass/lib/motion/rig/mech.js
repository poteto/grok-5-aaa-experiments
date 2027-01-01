import { setAbout, setZY, mul34, id34, toLocal, xfP } from './xf.js';
const M = id34(),
  R = id34(),
  p = [0, 0, 0];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const U = id34();
const outward = (b, B) => (b.out ? Math.sign(b.out) * Math.max(-0.02, B * Math.sign(b.out)) : B);
export function mechBone(F, b, A, B, st, sec, up) {
  const i = b.vehicle,
    o = i * 12,
    w = b.index * 12,
    at = b.at || [0, 0, 0];
  switch (b.drive) {
    case 'boxes':
      for (let j = 0; j < 12; j++) F.W[w + j] = F.C[o + j];
      return;
    case 'spring': {
      xfP(F.C, o, at[0], at[1], 0, p);
      toLocal(F.B, o, p[0], p[1], p[2], p);
      setZY(M, 0, 0, 0, p[0] - at[0], p[1] - at[1], p[2]);
      break;
    }
    case 'equal': {
      const X = sec.axles;
      let d = 0;
      if (X) {
        const k = F.k * 4 + b.i,
          n = Math.min(k + 4, X.length - 4 + b.i);
        d = (X[k] - X[k + 1]) * (1 - F.u) + (X[n] - X[n + 1]) * F.u;
      }
      setAbout(M, 0, at[0], at[1], 0, 0, clamp(d * 12, -0.12, 0.12), 0, 0, 0, 0);
      break;
    }
    case 'brake':
      setAbout(M, 0, at[0], at[1], 0, 0, clamp(0.035 * A + 0.5 * B * (1 - clamp(A, 0, 1)), -0.03, 0.012), 0, 0, 0, 0);
      break;
    case 'pull':
      setZY(M, 0, 0, 0, clamp(0.03 * A + 0.4 * B * (1 - clamp(A, 0, 1)), -0.026, 0.0105), 0, 0);
      break;
    case 'bell':
    case 'clapper':
      setAbout(M, 0, at[0], at[1], 0, 0, A * (b.calm ?? 1), 0, 0, 0, 0);
      break;
    case 'cord':
      setZY(M, 0, 0, 0, -0.16 * Math.sin(A), -0.03 * Math.abs(A), 0);
      break;
    case 'pend':
    case 'links':
      setAbout(M, 0, at[0], at[1], at[2], 0, b.axis === 'x' ? 0 : A, b.axis === 'z' ? 0 : -outward(b, B), 0, 0, 0);
      break;
    case 'links2': {
      const a = F.k * sec.nex + up.slot,
        d = a + sec.nex,
        ua = sec.extra[a] + (sec.extra[d] - sec.extra[a]) * F.u,
        ub = outward(up, sec.extra[a + 1] + (sec.extra[d + 1] - sec.extra[a + 1]) * F.u);
      setAbout(U, 0, at[0], at[1], at[2], 0, ua, -ub, 0, 0, 0);
      const y = at[1] - b.len / 2;
      xfP(U, 0, at[0], y, at[2], p);
      setAbout(M, 0, at[0], y, at[2], 0, A, -outward(b, B), p[0] - at[0], p[1] - y, p[2] - at[2]);
      break;
    }
    case 'span': {
      const j = i + (b.to ?? -1);
      let dx = 0,
        dy = 0,
        dz = 0;
      if (j >= 0 && j < F.s.length) {
        xfP(F.B, j * 12, b.far[0], b.far[1], b.far[2], p);
        toLocal(F.B, o, p[0], p[1], p[2], p);
        dx = p[0] - b.end[0];
        dy = p[1] - b.end[1];
        dz = p[2] - b.end[2];
        const open = dx * (b.to > 0 ? -1 : 1),
          L = Math.abs(b.end[0] - at[0]) || 0.7;
        dy += clamp(open * ((3 * L) / (16 * (b.sag || 0.3))), -0.12, 0.12);
      }
      setZY(M, 0, 0, 0, dx / 2 + A * (b.sag || 0.3), dy / 2 + Math.abs(B) * 0.05, dz / 2 + B * (b.sag || 0.3));
      break;
    }
    case 'far': {
      const j = i + (b.to ?? -1);
      if (j >= 0 && j < F.s.length) {
        setZY(R, 0, 0, 0, b.far[0] - b.end[0], b.far[1] - b.end[1], b.far[2] - b.end[2]);
        mul34(F.B, j * 12, R, 0, F.W, w);
        return;
      }
      setZY(M, 0, 0, 0, 0, 0, 0);
      break;
    }
    default:
      setZY(M, 0, 0, 0, 0, 0, 0);
  }
  mul34(F.B, o, M, 0, F.W, w);
}
