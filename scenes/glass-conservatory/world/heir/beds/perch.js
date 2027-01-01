import * as S from './site.js';
import { SITES } from '../../stage/perch.js';
import { cut } from '../../focus/creature/dress.js';
import { about, clamp } from '../plant/util.js';
import { AROUND } from './layout.js';

const WAS = [0.8, 0.87, 3.15];
const ST = SITES[0]?.opts?.stage;
const O = ST?.o || WAS,
  dx = O[0] - WAS[0],
  dz = O[2] - WAS[2];
const moved = Math.hypot(dx, dz) > 0.01;
const loc = (x, y, z) => {
  const a = x - O[0],
    b = z - O[2];
  return [ST.c * a - ST.s * b, y - O[1], ST.s * a + ST.c * b];
};
const world = (a, b) => [O[0] + ST.c * a + ST.s * b, O[2] - ST.s * a + ST.c * b];
const MAY = { events: true };

export function carryDress(E) {
  if (!ST || !AROUND || !moved) return 0;
  const act = (E?.acts || []).find((a) => a?.data?.crt);
  if (!act?.parts || act.hrCarried) return 0;
  act.hrCarried = 1;
  const lift = (x, z) => clamp(S.ground(x + dx, z + dz) - S.ground(x, z), -0.08, 0.08);
  const top = AROUND.dressTop ?? -0.2;
  act.parts = act.parts.map((p) => {
    if (!/^crt-dress/.test(p.name || '') || !p.geometry?.position) return p;
    const P = p.geometry.position.slice();
    for (let i = 0; i < P.length; i += 3) {
      P[i + 1] += lift(P[i], P[i + 2]);
      P[i] += dx;
      P[i + 2] += dz;
    }
    const g = cut({ ...p.geometry, position: P }, (x, y, z) => {
      const [a, h, b] = loc(x, y, z);
      return h > top || (b > 0.1 && Math.abs(a) < 0.3 + b * 0.3 && h > -0.25);
    });
    return { ...p, geometry: g.index.length ? g : { ...g, index: new Uint32Array(3) } };
  });
  return act.parts.length;
}

export function around(C, pool) {
  if (!ST || !AROUND) return;
  const G = C.G,
    V = C.views[1],
    A = AROUND,
    st = (C.stats.around = { carried: 0, eased: 0, cleared: 0, added: 0 });
  const roots = G.engine?.hrBloom?.perch || [];
  const small = (p) =>
    !p.dead &&
    !p.host &&
    !p.s.pot &&
    !p.s.patch &&
    !p.s.stump &&
    !p.s.nSpray &&
    !p.guests.length &&
    ['fern', 'maidenhair', 'broadleaf', 'shrub'].includes(p.kind) &&
    p.height < 1.4 &&
    p.s.species !== 'rockfern';
  const near = G.plants.filter((p) => small(p) && Math.hypot(p.root[0] - WAS[0], p.root[2] - WAS[2]) < 3);
  const drop = (p) => {
    if (G.remove(p, MAY)) {
      st.cleared++;
      C.stats.removed++;
      C.stats.saved += p.tris;
    }
  };
  const share = (p, test) => {
    const Q = G.pts(p);
    let k = 0;
    for (let i = 0; i < Q.length; i += 3) if (test(Q[i], Q[i + 1], Q[i + 2])) k++;
    return k / Math.max(1, Q.length / 3);
  };
  const fit = (p, test, tol, least = 0.6, keep = false) => {
    if (share(p, test) <= tol) return;
    let k = 1;
    while (k > least && share(p, test) > tol) {
      G.xform(p, about(p.root, p.root, 0, 0.88), MAY);
      k *= 0.88;
    }
    if (!keep && share(p, test) > tol * 2) drop(p);
    else st.eased++;
  };
  if (moved && A.carry)
    for (const p of near) {
      if (!p.s.comp || Math.hypot(p.root[0] - WAS[0], p.root[2] - WAS[2]) > 1.2) continue;
      let x = p.root[0] + dx,
        z = p.root[2] + dz;
      for (let i = 0; i < 12 && S.pathD(x, z) < 0.12; i++) x -= 0.04;
      const y = p.root[1] + S.ground(x, z) - S.ground(p.root[0], p.root[2]);
      st.carried += G.xform(p, about(p.root, [x, y, z], 0, A.carry), MAY);
    }
  const d0 = V.see(...O)[2],
    B = V.see(O[0], O[1] + 0.05, O[2]);
  const front = (x, y, z) => {
    const q = V.see(x, y, z);
    if (q[2] < 0.2 || q[2] > d0 - 0.05 || Math.abs(q[0]) > 1.1) return false;
    const lim = q[0] > B[0] - 0.3 && q[0] < B[0] + 0.45 ? B[1] - (A.under ?? 0.45) : (A.fore ?? -0.6);
    return q[1] > lim;
  };
  const shade = (x, y, z) => {
    const a = x - O[0],
      b = y - O[1] - 0.03,
      c = z - O[2],
      t = a * S.SUN[0] + b * S.SUN[1] + c * S.SUN[2];
    return t > 0.1 && t < 6 && Math.sqrt(Math.max(0, a * a + b * b + c * c - t * t)) < 0.22;
  };
  const over = (x, y, z) => roots.some((r) => Math.hypot(x - r[0], z - r[2]) < 0.2 && y > r[3] - 0.12);
  const high = (x, y, z) => {
    const [a, h, b] = loc(x, y, z);
    return Math.abs(a) < 1 && b > -1.6 && b < 0.6 && h > (A.top ?? -0.2);
  };
  for (const p of near) {
    if (p.dead) continue;
    fit(p, shade, 0.01);
    if (p.dead) continue;
    fit(p, front, 0.04);
    if (p.dead) continue;
    fit(p, high, 0.06, 0.7);
    if (p.dead) continue;
    if (A.ease) fit(p, over, A.ease, 0.75, true);
  }
  (A.add || []).forEach(([a, b, h, t = 0], i) => {
    const [x, z] = world(a, b);
    if (S.pathD(x, z) < 0.1 || !pool.length) return;
    const e = pool[i % pool.length],
      s = e.s,
      g = S.ground(x, z) - 0.02;
    for (let k = clamp(h / s.height, 0.5, 1.3), n = 0; n < 5; n++, k *= 0.88) {
      const M = about(s.root, [x, g, z], t + i * 2.1, k),
        Q = s.pts;
      let bad = 0;
      for (let j = 0; j < Q.length; j += 3) {
        const u = Q[j],
          v = Q[j + 1],
          w = Q[j + 2],
          X = M[0] * u + M[1] * v + M[2] * w + M[3],
          Y = M[4] * u + M[5] * v + M[6] * w + M[7],
          Z = M[8] * u + M[9] * v + M[10] * w + M[11];
        if (front(X, Y, Z) || shade(X, Y, Z) || high(X, Y, Z)) bad++;
      }
      if (bad > (Q.length / 3) * 0.04) continue;
      if (G.clone(s, M, { ...MAY, tag: ['beds', 'around'], guests: false, vary: false, ignoreKeepOut: true })) {
        st.added++;
        C.stats.placed++;
        C.stats.tris += s.tris;
        const q = (C.stats.by.around ||= [0, 0]);
        q[0]++;
        q[1] += s.tris;
      }
      break;
    }
  });
}
