const fr = (x) => x - Math.floor(x);
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const tri = (x) => Math.abs(fr(x) - 0.5) * 4 - 1;
const sm = (x) => x * (1.5 - 0.5 * x * x);
const dt = (p, a, b, c) => p[0] * a + p[1] * b + p[2] * c;

export function plantAt(id, p) {
  const pr = fr((id & 31) * 0.0313725 + 0.137),
    po = pr * 9;
  const g1 = sm(tri(dt(p, 0.93, 0.61, 0.77) * 0.6 + po)),
    g2 = sm(tri(dt(p, -0.67, 0.83, 0.97) * 0.6 + 0.3 * g1 + po * 1.7));
  const g3 = sm(tri(dt(p, 0.41, -0.37, 1.21) * 0.6 - 0.3 * g2 + po * 2.3)),
    g4 = sm(tri(dt(p, -0.81, 0.37, -0.62) * 0.6 + 0.35 * g2 - po));
  const shoot = sm(
    cl(
      tri(dt(p, 0.83, 0.52, -0.71) * 1.1 + po * 5.3) * 0.8 + tri(dt(p, -0.45, 0.91, 0.66) * 1.3 - po * 2.1) * 0.7,
      -1,
      1,
    ),
  );
  return {
    P: [fr(pr * 5.731 + 0.13) - 0.5, fr(pr * 11.37 + 0.57) - 0.5, fr(pr * 23.17 + 0.81) - 0.5],
    mat: (g4 + g3 * 0.8 - g1 * 0.4) * 1.2,
    shoot,
  };
}

export function wear(D, rnd, age, cls) {
  const P = D.P,
    big = cls >= 4 && cls < 8,
    gk = big ? 0.35 : 1,
    jk = big ? 1.3 : 0.5;
  const mat = sm(cl(D.mat * gk + (fr(rnd * 13.73 + 0.1) - 0.5 - P[1]) * jk * 0.6, -1, 1));
  const fresh = sm(
    cl(
      P[2] * 1.1 +
        P[0] * 0.7 +
        D.shoot * 0.75 * (0.5 + 0.5 * gk) +
        (fr(rnd * 113.1 + 0.61) - 0.5) * 0.9 -
        (age - 0.4) * 0.8,
      -1,
      1,
    ),
  );
  const sen = mat * 0.55 + (age - 0.4) * 0.8 + (fr(rnd * 151.3 + 0.29) - 0.5) * 1.5 - fresh * 0.3 - 1.05;
  const worn = fr(rnd * 91.7 + 0.31) * 0.5 + mat * 0.25 + 0.1 + Math.min(age, 0.7) * 0.6 + 0.05 - 0.948;
  return Math.max(sen + 0.1, worn + 0.03);
}
