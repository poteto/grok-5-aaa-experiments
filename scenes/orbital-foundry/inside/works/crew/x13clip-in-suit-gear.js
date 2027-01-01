const D2R = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const get = (A, i) => [A[i], A[i + 1], A[i + 2]];

const CUT = 0.014;
export const saddle = (hw, hh) => [-0.004 - CUT / 2, Math.min(hw, 0.054), hh - CUT / 2];
/*                                                                   */
export const saddleScrew = (y) => (y > 0 ? 0.066 - CUT : -0.066);

const FROM = -62,
  TO = -128,
  TUCK = 0.5;
function moveRing(m, SK, S) {
  const y = SK.MARKS.tether[1][1] + 0.012,
    dip = (t) => -0.012 * Math.max(0, Math.cos(t));
  const at = (deg) => {
    const t = deg * D2R;
    return S.frame(y + dip(t), t, 0.006);
  };
  const A = at(FROM),
    B = at(TO),
    H = B.at(0, -0.02, 0),
    T = H.rot('x', TUCK),
    P = m.positions,
    N = m.normals;
  for (let i = 0; i < P.length; i += 3) {
    if (P[i] > -0.1) continue;
    const d = sub(get(P, i), A.o),
      n = get(N, i);
    const q = [dot(d, A.x), dot(d, A.y), dot(d, A.z)],
      r = [dot(n, A.x), dot(n, A.y), dot(n, A.z)];
    if (q[1] < -0.02) {
      P.set(T.p(q[0], q[1] + 0.02, q[2]), i);
      N.set(T.d(...r), i);
    } else {
      P.set(B.p(...q), i);
      N.set(B.d(...r), i);
    }
  }
}
export function gearFix(list, who, SK, B) {
  if (who === 'a') for (const g of list) if (g.name === 'tether') moveRing(g.model, SK, B.torso);
  return list;
}
