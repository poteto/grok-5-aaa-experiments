import { add, sub, mul, mad, dot, cross, len, norm, mix, lerp, clamp, ss, spow, frame, curve } from './geo.js';
let CREW = null,
  tried = false;
export async function loadBody() {
  if (tried) return;
  tried = true;
  try {
    const b = await import(new URL('../body.js', import.meta.url).href);
    if (['torsoAt', 'limbFrame', 'limbAt', 'torsoW', 'armW', 'legW'].every((k) => typeof b[k] === 'function')) {
      b.torsoAt(0, 1.1);
      b.limbAt(b.limbFrame('arm', 'L'), 'arm', 0.2, 0);
      if (Array.isArray(b.legW('L', 0.6, 0))) CREW = b;
    }
  } catch {
    CREW = null;
  }
}
export const blendW = (A, B, t) =>
  t <= 0 ? A : t >= 1 ? B : [...A.map(([b, w]) => [b, w * (1 - t)]), ...B.map(([b, w]) => [b, w * t])];
function approx(SK) {
  const { BIND, RADII: R } = SK;
  const L = (a, b) => len(sub(BIND[b + 'L'], BIND[a + 'L']));
  const arm = L('arm', 'fore'),
    fore = L('fore', 'hand'),
    th = L('thigh', 'shin'),
    sh = L('shin', 'foot');
  const armR = curve([
    [0, R.arm],
    [arm, R.fore],
    [arm + fore, R.wrist],
  ]);
  const legR = curve([
    [0, R.thigh * 1.02],
    [th, R.shin * 1.05],
    [th + sh, R.ankle],
  ]);
  const tw = curve([
    [0.84, R.hips[0] * 0.8],
    [0.95, R.hips[0] * 1.02],
    [1.13, R.waist[0]],
    [1.38, R.chest[0]],
    [1.49, R.chest[0]],
    [1.55, R.neck],
    [1.6, R.neck],
  ]);
  const td = curve([
    [0.84, 0.1],
    [0.95, R.hips[1]],
    [1.13, R.waist[1]],
    [1.38, R.chest[1]],
    [1.49, 0.11],
    [1.55, R.neck],
    [1.6, R.neck],
  ]);
  return {
    approx: true,
    torsoAt: (a, y, o = 0) => [spow(Math.sin(a), 0.83) * (tw(y) + o), y, spow(Math.cos(a), 0.83) * (td(y) + o) - 0.004],
    limbFrame(kind, s) {
      const sg = s === 'L' ? 1 : -1;
      if (kind === 'arm') {
        const o = BIND['arm' + s],
          d = norm(sub(BIND['fore' + s], o));
        return {
          o,
          d,
          f: [0, 0, 1],
          u: mul(norm(cross([0, 0, 1], d)), sg),
          sg,
          l1: arm,
          l2: fore,
          at: (a) => mad(o, d, a),
        };
      }
      const o = BIND['thigh' + s],
        k = BIND['shin' + s],
        d = norm(sub(k, o)),
        d2 = norm(sub(BIND['foot' + s], k));
      return {
        o,
        d,
        d2,
        f: [0, 0, 1],
        u: [sg, 0, 0],
        sg,
        l1: th,
        l2: sh,
        at: (a) => mix(mad(o, d, a), mad(k, d2, a - th), ss(th - 0.05, th + 0.05, a)),
      };
    },
    limbAt(F, kind, a, t, o = 0) {
      const C = F.at(a),
        r = (kind === 'arm' ? armR(a) : legR(a)) + o;
      return kind === 'arm'
        ? mad(mad(C, F.f, Math.cos(t) * r * 1.02), F.u, Math.sin(t) * r * 0.97)
        : [C[0] + F.sg * Math.sin(t) * r * 0.97, C[1], C[2] + Math.cos(t) * r * 1.05];
    },
    torsoW: (p) => blendW([['pelvis', 1]], [['spine', 1]], ss(1.02, 1.2, p[1])),
    armW: (s, a) => (a < arm ? [['arm' + s, 1]] : [['fore' + s, 1]]),
    legW: (s, a) => (a < th ? [['thigh' + s, 1]] : [['shin' + s, 1]]),
  };
}
/*
 */
export function body(SK) {
  const B = CREW || approx(SK);
  const make = (at, inside, w, up) => {
    const n = (a, t) => {
      const e = 0.004,
        p = at(a, t, 0);
      let m = norm(cross(sub(at(a, t + 0.03, 0), at(a, t - 0.03, 0)), sub(at(a + e, t, 0), at(a - e, t, 0))));
      if (dot(m, sub(p, inside(a))) < 0) m = mul(m, -1);
      return m;
    };
    return { at, n, w, inside, frame: (a, t, o = 0) => frame(at(a, t, o), n(a, t), up) };
  };
  return {
    exact: !B.approx,
    torso: make(
      (y, t, o = 0) => B.torsoAt(t, y, o),
      (y) => [0, y, -0.005],
      (y, t) => B.torsoW(B.torsoAt(t, y, 0)),
      [0, 1, 0],
    ),
    limb(kind, s) {
      const F = B.limbFrame(kind, s),
        W = kind === 'arm' ? B.armW : B.legW;
      const S = make(
        (a, t, o = 0) => B.limbAt(F, kind, a, t, o),
        (a) => F.at(a),
        (a, t = 0) => W(s, a, Math.cos(t)),
        mul(F.d, -1),
      );
      return Object.assign(S, { l1: F.l1, l2: F.l2, d: F.d, F });
    },
    ankle: (s) =>
      B.approx
        ? [
            ['shin' + s, 0.5],
            ['foot' + s, 0.5],
          ]
        : [['an' + s, 1]],
  };
}
