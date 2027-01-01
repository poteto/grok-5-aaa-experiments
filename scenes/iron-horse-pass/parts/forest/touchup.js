//
import { clamp, mix, rng, gauss } from './snoise.js';
import { camera, keyAt, plumeClear } from './vista.js';
import { crownR } from './grow.js';

//
//
export function easeHeroes(trees, L, S, shots) {
  const front = L.trainFrontS || ((t) => -130 + 7 * t);
  for (const o of trees) {
    if (!o.hero) break;
    const H = (S.HERO_TREES || []).find((h) => h.name === o.name);
    if (!H || o.species !== 'larch') continue;
    let hit = false;
    for (const sh of shots)
      for (const k of sh.keys) {
        if (hit) break;
        const c = camera(k),
          g = c.proj(o.x, o.y + o.height * 0.6, o.z);
        if (!g || Math.abs(g.x) > 1.1 || g.w > 120) continue;
        const f = front(k.t),
          a = c.proj(...L.trackAt(f + 4, 0, 3)),
          b = c.proj(...L.trackAt(f - 22, 0, 3));
        if (a && b && g.w > a.w && g.x > Math.min(a.x, b.x) - 0.15 && g.x < Math.max(a.x, b.x) + 0.15) hit = true;
      }
    if (!hit) continue;
    o.height = Math.max(0.6 * o.height, o.height - 4);
    o.radius = crownR(0, o.height, 0.6) * 0.95;
    o.crowd = Math.max(o.crowd, 0.6);
    o.tint = o.tint.map((v) => v * 0.9);
  }
}

//
export function slopeClumps(A) {
  const { E, L, T, tB, seat, blocks, free } = A,
    out = [];
  const V = E.vista.info.filter((v) => v.main && E.line(v.c.p[0], v.c.p[2]).lat > 80).at(-1);
  if (!V) return out;
  const c = camera(keyAt(V.sh, 0.5)),
    ab = c.proj(...L.trackAt(tB, 0, 0)),
    on = c.proj(...L.trackAt(tB + 30, 0, 0));
  if (!ab || !on) return out;
  const dir = Math.sign(on.x - ab.x) || 1,
    Q = rng(2718),
    ht = (x, z) => T.heightAt(x, z);
  const slope = (x, z, e) => Math.hypot(ht(x + e, z) - ht(x - e, z), ht(x, z + e) - ht(x, z - e)) / (2 * e);
  const eyes = [0.2, 0.5, 0.8].map((u) => camera(keyAt(V.sh, u)));
  //
  const capAt = (x, y, z) => {
    const p = E.line(x, z),
      q = L.trackAt(p.s, 0, 0);
    let cap = E.hardRoom(x, y, z) - 0.1;
    for (const e of eyes) {
      const g = e.proj(q[0], q[1], q[2]);
      if (g && Math.abs(g.x) < 1.3) cap = Math.min(cap, e.yAt(x, z, g.y - 0.04) - y);
    }
    return cap;
  };
  const spots = [];
  for (let n = 0; n < 700; n++) {
    const u = ab.x + dir * (0.1 + Q() * 0.8),
      v = ab.y - 0.1 - Q() * 0.42,
      a = Q(),
      b = Q(),
      lean = Q();
    if (Math.abs(u) > 0.93 || v < -0.97) continue;
    const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * u * c.tw + c.u[i] * v * c.th);
    let t = 20;
    for (; t < 450; t += 1.5) if (c.p[1] + d[1] * t < ht(c.p[0] + d[0] * t, c.p[2] + d[2] * t)) break;
    if (t >= 450) continue;
    const x = c.p[0] + d[0] * t,
      z = c.p[2] + d[2] * t,
      y = ht(x, z),
      p = E.line(x, z),
      sl = slope(x, z, 3);
    if (p.s < tB + 6 || p.d < 10 || y > p.y - 5 || sl > 1.45 || (T.rockAt?.(x, z) ?? 0) > 0.6 || !free(x, z, 8, 4))
      continue;
    const cap = capAt(x, y, z);
    if (cap < 4.5) continue;
    spots.push({ x, y, z, u, v, a, b, lean, cap, merit: a + 0.6 * (slope(x, z, 10) - sl) + (v > -0.8 ? 0.5 : 0) });
  }
  spots.sort((m, n) => n.merit - m.merit);
  const chosen = [];
  for (const o of spots) {
    if (chosen.length >= 3) break;
    if (chosen.some((k) => Math.hypot((k.u - o.u) * 1.78, k.v - o.v) < 0.36)) continue;
    const lead = Math.min(o.cap, mix(9, 14, o.b)),
      m = 7 + ((o.a * 5) | 0),
      sp = [1, 2, 0][chosen.length],
      grp = [];
    //
    const gx = ht(o.x + 5, o.z) - ht(o.x - 5, o.z),
      gz = ht(o.x, o.z + 5) - ht(o.x, o.z - 5),
      gl = Math.hypot(gx, gz) || 1,
      ux = gx / gl,
      uz = gz / gl;
    for (let i = 0; i < m * 4 && grp.length < m; i++) {
      const al = i ? gauss(Q) * 3.2 : 0,
        up = i ? gauss(Q) * 2.2 + (o.lean - 0.5) * al * 0.6 : 0,
        q = Q(),
        q2 = Q();
      const x = o.x - uz * al + ux * up,
        z = o.z + ux * al + uz * up,
        y0 = ht(x, z),
        s2 = q2 < 0.8 ? sp : sp ? 2 : 1;
      let h = Math.min(
        capAt(x, y0, z),
        lead * (i ? clamp(1 - 0.07 * Math.hypot(al, up * 1.5), 0.4, 0.95) * (0.6 + 0.45 * q) : 1),
      );
      if (h < 3 || slope(x, z, 2) > 1.7) continue;
      if (grp.some((g) => Math.hypot(g.x - x, g.z - z) < 1.3 + 0.12 * h) || !free(x, z, 1.8)) continue;
      if (blocks(x, y0, z, h, crownR(s2, h, 0.5))) h *= 0.7;
      if (h < 3) continue;
      const p = E.line(x, z);
      if (plumeClear(L, p.s, p.d, y0 + h - p.y, crownR(0, h))) continue;
      const y = seat(x, z, h, false, true);
      if (y === null) continue;
      grp.push({ x, y, z, h, sp: s2, age: 20 + h * 6, k: E.G.idx(x, z), q });
    }
    if (grp.length < 5) continue;
    chosen.push(o);
    out.push(...grp);
  }
  return out;
}
