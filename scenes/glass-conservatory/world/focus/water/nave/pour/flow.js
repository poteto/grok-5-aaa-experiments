import { NAVE_SPILLS, NAVE_SPOUT, NAVE_FRAME as F, naveRimR, naveLipR } from '../flow.js';
import { POUR_TAKE as T } from './take.js';

export const pourW = (p) => F.w(p[0], p[1] + F.water, p[2]);
export const pourD = (v) => {
  const d = F.d(v[0], v[2]);
  return [d[0], v[1], d[1]];
};
const G = 9.81,
  clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function pourPlace() {
  const L = T.lip,
    a = L.angle,
    r = L.r || naveLipR(a),
    crest = L.crestY ?? T.bowlY - 0.03;
  const from = pourW([Math.sin(a) * r, crest, Math.cos(a) * r]);
  const to = pourW([T.land[0], 0, T.land[2]]);
  const time = Math.sqrt((2 * crest) / G);
  const out = F.d(Math.sin(a), Math.cos(a)),
    axis = F.d(Math.cos(a), -Math.sin(a));
  const width = clamp(L.width || 0.2, 0.06, 0.4),
    land = clamp((T.landWidth || width * 0.7) * 0.7, 0.05, 0.2);
  const v0 = [(to[0] - from[0]) / time, -0.12, (to[2] - from[2]) / time];
  const main = {
    id: 'main',
    from,
    to,
    axis,
    out,
    width,
    flow: 1,
    lps: T.flowLps || 3,
    time,
    angle: a,
    v0,
    land,
    core: 0,
    coreAt: to.slice(),
    depth: Math.max(0.005, T.bowlY - crest),
    r,
    shoulder: false,
  };
  const spills = [main];
  const lands = (T.lands || []).slice().sort((p, q) => q.share - p.share);
  for (const s of lands.slice(1, 2)) {
    if (!(s.share > 0.12) || Math.hypot(s.at[0] - T.land[0], s.at[2] - T.land[2]) < 0.08) continue;
    const b = Math.atan2(s.at[0], s.at[2]),
      t2 = pourW([s.at[0], 0, s.at[2]]),
      f2 = pourW([Math.sin(b) * r, crest, Math.cos(b) * r]);
    spills.push({
      ...main,
      id: 'side' + spills.length,
      from: f2,
      to: t2,
      coreAt: t2.slice(),
      angle: b,
      axis: F.d(Math.cos(b), -Math.sin(b)),
      out: F.d(Math.sin(b), Math.cos(b)),
      width: clamp(s.width || 0.06, 0.04, 0.2),
      land: clamp(s.width || 0.05, 0.03, 0.15),
      flow: clamp(s.share / Math.max(0.3, lands[0].share), 0.2, 0.8),
      shoulder: true,
      v0: [(t2[0] - f2[0]) / time, -0.12, (t2[2] - f2[2]) / time],
    });
  }
  const S = T.spout || { at: [0, 1.97, 0.05], v0: [0, 0.15, 1.22], radius: 0.02 };
  const hit = T.bowlHit || [0, T.bowlY, 0.55],
    h = S.at[1] - hit[1];
  const st = (S.v0[1] + Math.sqrt(Math.max(0, S.v0[1] ** 2 + 2 * G * h))) / G;
  const spout = {
    from: pourW(S.at),
    to: pourW(hit),
    v0: pourD(S.v0),
    width: 2 * (S.radius || 0.02),
    time: st,
    body: Math.max(0.06, 3 * (S.radius || 0.02)),
  };
  return { spills, spout, crest, S, hit };
}

export function pourAdopt(P) {
  NAVE_SPILLS.splice(0, NAVE_SPILLS.length, ...P.spills);
  Object.assign(NAVE_SPOUT, P.spout);
}
export { naveRimR };

export function pourDescribe(P, S) {
  const s = P.spills[0],
    pr = T.prof || [],
    n = pr.length;
  const at = (u) => pr[Math.min(n - 1, Math.max(0, Math.floor(u * n)))] || [T.land[0], T.land[2], 0.08];
  const a = at(0.1),
    b = at(0.85),
    left = (q) => (q[4] !== undefined ? Math.max(0.03, q[0] - q[4]) : q[2]);
  const hw = left(a),
    end = Math.min(hw, left(at(0.6)));
  const from = pourW([a[0], P.crest, a[1]]),
    to = pourW([b[0], 0, b[1]]);
  const v0 = [(to[0] - from[0]) / s.time, 0, (to[2] - from[2]) / s.time];
  return {
    get k() {
      return S.k;
    },
    knob: () => 1,
    tune: { width: 1 },
    pour: true,
    B: [{ from, to, v0, T: s.time, ax: F.d(1, 0), hw, land: Math.max(0, hw - (hw - end) / 0.8), kind: 0, flow: 1 }],
  };
}
