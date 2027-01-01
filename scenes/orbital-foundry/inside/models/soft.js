//
import { add, sub, mul, madd, dot, cross, norm, perp, clamp } from './core.js';

//
function profile(t, ribs) {
  const end = Math.min(t, 1 - t),
    sh = Math.min(1, end / 0.1);
  const shoulder = 0.86 + 0.14 * Math.sin((sh * Math.PI) / 2);
  const u = clamp(end > 0.1 ? (t - 0.1) / 0.8 : 0),
    rib = ribs ? 0.045 * Math.sin(Math.PI * ribs * u) ** 2 : 0;
  return shoulder - (end > 0.1 ? 0.045 : 0) + rib;
}

//
export function fender(
  b,
  {
    name,
    o,
    dir = 1,
    length,
    radius,
    travel,
    ribs = 3,
    bulge = 0.8,
    finish = 'paint-safety',
    tint = [0.42, 0.3, 0.2],
    ...rest
  },
) {
  const lod = Math.min(b.lod, 2),
    [ns, nr, nc] = [
      [36, 48, 8],
      [24, 32, 6],
      [16, 20, 4],
    ][lod];
  const body = length,
    base = b.W(o),
    ax = b.D([dir, 0, 0]),
    up = perp(ax, b.D([0, 1, 0])),
    sd = cross(ax, up);
  const m = b.m;
  b.m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; //
  const at = (s, r, a) => madd(madd(madd(base, ax, s), up, r * Math.cos(a)), sd, r * Math.sin(a));
  const rad = (a) => add(mul(up, Math.cos(a)), mul(sd, Math.sin(a)));
  const disc = (s, R, sg) => {
    //
    const n = mul(ax, sg),
      c = b._v(at(s, 0, 0), n, R, R),
      rings = [[c]];
    for (let k = 1; k <= nc; k++) {
      const row = [];
      for (let i = 0; i < nr; i++) {
        const a = (i / nr) * Math.PI * 2,
          r = (R * k) / nc;
        row.push(b._v(at(s, r, a), n, R + r * Math.cos(a), R + r * Math.sin(a)));
      }
      rings.push(row);
    }
    const tri = (x, y, z) => (sg > 0 ? b._t(x, y, z) : b._t(x, z, y));
    for (let i = 0; i < nr; i++) {
      const j = (i + 1) % nr;
      tri(c, rings[1][i], rings[1][j]);
      for (let k = 1; k < nc; k++) {
        tri(rings[k][i], rings[k + 1][i], rings[k + 1][j]);
        tri(rings[k][i], rings[k + 1][j], rings[k][j]);
      }
    }
  };
  const wall = (s0, s1, n, R) => {
    const v0 = b.ID.length;
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        r = R(t),
        e = 0.5 / n,
        t0 = Math.max(0, t - e),
        t1 = Math.min(1, t + e),
        slope = (R(t1) - R(t0)) / ((t1 - t0) * (s1 - s0));
      for (let i = 0; i <= nr; i++) {
        const a = ((i % nr) / nr) * Math.PI * 2;
        b._v(
          at(s0 + (s1 - s0) * t, r, a),
          norm(madd(rad(a), ax, -slope)),
          (i / nr) * 2 * Math.PI * radius,
          t * (s1 - s0),
        );
      }
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < nr; i++) {
        const p = v0 + j * (nr + 1) + i,
          q = p + nr + 1;
        b._t(p, p + 1, q + 1);
        b._t(p, q + 1, q);
      }
  };
  const R = (t) => radius * profile(t, ribs),
    parts = [name + '-body'];
  b.use(finish, { name: parts[0], tint, age: 0.45, contact: 0.6, keep: true, flags: 10 }, () => {
    b._part(0, [2 * Math.PI * radius, body]);
    wall(0, body, ns, R);
    disc(0, R(0), -1);
    disc(body, R(1), 1);
  });
  const rec = {
    name,
    group: b.group,
    parts,
    origin: r4(base),
    axis: r4(ax),
    up: r4(up),
    length: r1(length),
    radius: r1(radius),
    travel: r1(travel),
    bulge,
    pin: 0.04,
  };
  const grow = (r) => radius * (1 + rec.bulge * (Math.sqrt(r / (r - travel)) - 1) * 1.5);
  rec.radiusBulged = +grow(length * (1 - rec.pin)).toFixed(2);
  b.m = m;
  return { ...rec, material: 'rubber', ...rest };
}
const r1 = (v) => +v.toFixed(4) + 0,
  r4 = (v) => v.map(r1);

//
export const scaleSoft = (L, k) =>
  L.map((s) => ({
    ...s,
    origin: mul(s.origin, k),
    length: s.length * k,
    radius: s.radius * k,
    travel: s.travel * k,
    radiusBulged: s.radiusBulged * k,
    ...(s.follow && { follow: { ...s.follow, scale: s.follow.scale / k } }),
  }));

//
export function squeezePoint(s, p, q, carried = false) {
  const A = s.axis,
    d = sub(p, s.origin),
    h = dot(d, A),
    pin = (s.pin || 0) * s.length;
  if (carried || h >= s.length) return madd(p, A, -q * s.travel);
  const L = s.length - pin,
    move = q * s.travel;
  if (h <= pin) return p;
  const t = Math.min(1, (h - pin) / L),
    lat = madd(d, A, -h);
  const g = 1 + (s.bulge ?? 1) * (Math.sqrt(L / Math.max(0.2 * L, L - move)) - 1) * 1.5 * Math.sin(Math.PI * t) ** 2;
  return add(madd(s.origin, A, pin + t * (L - move)), mul(lat, g));
}
export const softMatch = (list, n) => list.some((x) => (x.endsWith('*') ? n.startsWith(x.slice(0, -1)) : x === n));
//
export function squeezeModel(m, q = 1) {
  const M = m.mesh,
    P = M.positions.slice(),
    N = M.normals.slice(),
    done = new Uint8Array(M.partIds.length);
  for (const s of m.meta.soft || []) {
    const v = typeof q === 'number' ? q : q[s.name] || 0;
    if (!v) continue;
    for (const p of m.parts) {
      if (p.group !== s.group || !softMatch(s.parts, p.name)) continue;
      const c = !!s.carry && softMatch(s.carry, p.name);
      for (let i = p.start; i < p.start + p.count; i++) {
        const k = M.indices[i];
        if (done[k]) continue;
        done[k] = 1;
        const x = [M.positions[k * 3], M.positions[k * 3 + 1], M.positions[k * 3 + 2]],
          y = squeezePoint(s, x, v, c),
          n = [M.normals[k * 3], M.normals[k * 3 + 1], M.normals[k * 3 + 2]];
        P.set(y, k * 3);
        //
        const na = dot(n, s.axis);
        if (!c && Math.abs(na) < 0.99) {
          const eps = 0.02 * s.length,
            x2 = madd(x, s.axis, eps),
            y2 = squeezePoint(s, x2, v),
            u = sub(x2, x),
            w = sub(y2, y),
            side = norm(madd(n, s.axis, -na));
          const turn = dot(w, side) / (dot(w, s.axis) || 1e-6) - dot(u, side) / eps;
          N.set(
            norm(
              madd(
                madd([0, 0, 0], side, 1),
                s.axis,
                ((na / Math.sqrt(1 - na * na)) * s.length) / (s.length - v * s.travel) - turn,
              ),
            ),
            k * 3,
          );
        }
      }
    }
  }
  return { ...m, mesh: { ...M, positions: P, normals: N } };
}
