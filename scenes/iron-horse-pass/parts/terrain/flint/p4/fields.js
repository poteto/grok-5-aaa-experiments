//
//
const own = (P) => {
  const o = P.set?.owner || '';
  return (o.startsWith('p4') && o !== 'p4west') || P.field !== undefined || P.set?.field !== undefined;
};
function faceOf(P) {
  const given = P.field ?? P.set?.field;
  if (typeof given === 'number') return (given * Math.PI) / 180;
  let x = 0,
    z = 0;
  const N = P.nrm;
  if (N)
    for (let i = 0; i < N.length; i += 3 * 7)
      if (Math.abs(N[i + 1]) < 0.85) {
        x += N[i];
        z += N[i + 2];
      }
  return Math.hypot(x, z) > 1e-3 ? Math.atan2(z, x) : Math.PI / 3;
}
function span(P, a) {
  const nx = Math.cos(a),
    nz = Math.sin(a),
    ux = nz,
    uz = -nx,
    p = P.pos,
    s = [1e9, -1e9, 1e9, -1e9, 0];
  let n = 0;
  for (let i = 0; i < p.length; i += 3 * 11) {
    const u = p[i] * ux + p[i + 2] * uz,
      y = p[i + 1];
    if (u < s[0]) s[0] = u;
    if (u > s[1]) s[1] = u;
    if (y < s[2]) s[2] = y;
    if (y > s[3]) s[3] = y;
    s[4] += p[i] * nx + p[i + 2] * nz;
    n++;
  }
  s[4] /= Math.max(1, n);
  return s;
}
export function splitFields(pieces, sun, field) {
  const mine = pieces.filter(own);
  if (!mine.length) return field(pieces, sun);
  const out = field(
      pieces.filter((P) => !own(P)),
      sun,
    ),
    groups = [];
  const big = mine.filter((P) => !P.rimOf).sort((a, b) => b.pos.length - a.pos.length);
  for (const P of big) {
    const a = faceOf(P);
    let G = groups.find((G) => {
      if (G.set !== P.set || Math.cos(G.a - a) < 0.8) return false;
      const s = span(P, G.a),
        o = Math.min(s[1], G.s[1]) - Math.max(s[0], G.s[0]),
        v = Math.min(s[3], G.s[3]) - Math.max(s[2], G.s[2]);
      return Math.abs(s[4] - G.s[4]) < 25 || o < 0.3 * (s[1] - s[0]) || v < 0.3 * (s[3] - s[2]);
    });
    if (!G) groups.push((G = { set: P.set, a, s: span(P, a), list: [] }));
    else {
      const s = span(P, G.a);
      G.s = [Math.min(s[0], G.s[0]), Math.max(s[1], G.s[1]), Math.min(s[2], G.s[2]), Math.max(s[3], G.s[3]), G.s[4]];
    }
    G.list.push(P);
  }
  for (const P of mine)
    if (P.rimOf) {
      const G =
        groups.find((G) => G.list.some((Q) => Q === P.rimOf || (Q.atlas && Q.atlas === P.rimOf.atlas))) ||
        groups.find((G) => G.set === P.set);
      G?.list.push(P);
    }
  for (const G of groups) for (const [P, f] of field(G.list, sun, G.a)) out.set(P, f);
  return out;
}
