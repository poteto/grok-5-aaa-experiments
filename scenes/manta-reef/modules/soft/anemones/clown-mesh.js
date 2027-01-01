import { profileSpline } from './body.js';

const TAU = Math.PI * 2;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix = (a, b, t) => a + (b - a) * t;

export const BODY_END = 0.8;

const KD = [
  [0, 0.012],
  [0.03, 0.075],
  [0.08, 0.125],
  [0.16, 0.165],
  [0.28, 0.19],
  [0.4, 0.192],
  [0.52, 0.175],
  [0.62, 0.14],
  [0.71, 0.095],
  [0.78, 0.068],
  [0.8, 0.064],
];
const KV = [
  [0, 0.012],
  [0.03, 0.06],
  [0.08, 0.105],
  [0.16, 0.145],
  [0.28, 0.172],
  [0.4, 0.175],
  [0.52, 0.158],
  [0.62, 0.125],
  [0.71, 0.088],
  [0.78, 0.064],
  [0.8, 0.062],
];
const KW = [
  [0, 0.01],
  [0.03, 0.05],
  [0.08, 0.075],
  [0.16, 0.088],
  [0.28, 0.092],
  [0.4, 0.088],
  [0.52, 0.075],
  [0.62, 0.058],
  [0.71, 0.04],
  [0.78, 0.022],
  [0.8, 0.014],
];
const KY = [
  [0, -0.01],
  [0.08, 0.0],
  [0.3, 0.005],
  [0.6, 0.0],
  [0.8, 0.0],
];

function byS(K) {
  const n = K.length;
  const f = profileSpline(K.map(([s, v]) => [s, v]));
  const tab = [];
  for (let i = 0; i <= 400; i++) tab.push(f(i / 400));
  return (s) => {
    if (s <= tab[0][0]) return tab[0][1];
    for (let i = 1; i < tab.length; i++)
      if (tab[i][0] >= s) {
        const t = (s - tab[i - 1][0]) / Math.max(tab[i][0] - tab[i - 1][0], 1e-9);
        return mix(tab[i - 1][1], tab[i][1], t);
      }
    return tab[tab.length - 1][1];
  };
}
export const bodyProfile = { d: byS(KD), v: byS(KV), w: byS(KW), y: byS(KY) };
export const zOfS = (s) => 0.5 - s;

function surfPoint(s, a) {
  const P = bodyProfile;
  const c = Math.cos(a),
    sn = Math.sin(a);
  const h = c >= 0 ? P.d(s) : P.v(s);
  const n = 2.3;
  const e = 2 / n;
  const y = Math.sign(c) * Math.pow(Math.abs(c), e) * h;
  const x = Math.sign(sn) * Math.pow(Math.abs(sn), e) * P.w(s) * (1 - 0.12 * c);
  return [x, y + P.y(s), zOfS(s)];
}

export function buildClownMesh(detail = 1) {
  const V = [],
    I = [];
  const vert = (p, n, uv, ext) => {
    V.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], ext[0], ext[1], ext[2], ext[3]);
    return V.length / 12 - 1;
  };
  const NS = Math.round(44 * detail),
    NA = Math.round(28 * detail);
  const sAt = (i) => {
    const u = i / NS;
    return BODY_END * (u < 0.5 ? 0.5 * Math.pow(u * 2, 1.25) : 1 - 0.5 * Math.pow((1 - u) * 2, 1.1));
  };
  const bodyStart = V.length / 12;
  for (let i = 0; i <= NS; i++) {
    const s = i === 0 ? 0 : sAt(i);
    for (let j = 0; j <= NA; j++) {
      const a = (j / NA) * TAU;
      const p = surfPoint(s, a);
      vert(p, [0, 0, 0], [s, j / NA], [0, 0, 0, 0]);
    }
  }
  const W = NA + 1;
  for (let i = 0; i < NS; i++)
    for (let j = 0; j < NA; j++) {
      const a = bodyStart + i * W + j,
        b = a + 1,
        c = a + W,
        d = c + 1;
      I.push(a, b, c, b, d, c);
    }
  {
    const last = bodyStart + NS * W;
    const cap = vert([0, bodyProfile.y(BODY_END), zOfS(BODY_END) - 0.012], [0, 0, 0], [BODY_END, 0], [0, 0, 0, 0]);
    for (let j = 0; j < NA; j++) I.push(last + j, last + j + 1, cap);
  }
  const fin = (part, nq, nr, baseFn, tipFn, o = {}) => {
    const P = (q, r) => {
      const b = baseFn(q),
        t = tipFn(q);
      const bow = o.bow ? o.bow(q, r) : [0, 0, 0];
      const p = [mix(b[0], t[0], r) + bow[0], mix(b[1], t[1], r) + bow[1], mix(b[2], t[2], r) + bow[2]];
      if (o.camber) {
        const c = o.camber(q, r);
        p[0] += c[0];
        p[1] += c[1];
        p[2] += c[2];
      }
      return p;
    };
    const nrmAt = (q, r) => {
      const e = 0.01;
      const a = sub(P(Math.min(q + e, 1), r), P(Math.max(q - e, 0), r));
      const b = sub(P(q, Math.min(r + e, 1)), P(q, Math.max(r - e, 0)));
      return norm(cross(a, b));
    };
    const thick = o.thick ?? 0.012;
    const rays = o.rays ?? 14;
    for (const side of [1, -1]) {
      const st = V.length / 12;
      for (let i = 0; i <= nr; i++) {
        const r = i / nr;
        for (let j = 0; j <= nq; j++) {
          const q = j / nq;
          const p = P(q, r),
            n = nrmAt(q, r);
          const edge = Math.sin(Math.PI * q);
          const ray = Math.cos(q * rays * TAU) * 0.5 + 0.5;
          const h =
            thick * Math.pow(1 - r, 1.6) * (0.35 + 0.65 * Math.sqrt(edge)) + thick * 0.12 * ray * (1 - r) * r * 2;
          const pp = [p[0] + n[0] * h * side, p[1] + n[1] * h * side, p[2] + n[2] * h * side];
          vert(pp, [0, 0, 0], [0.5 - pp[2], r], [part, r, q, side]);
        }
      }
      for (let i = 0; i < nr; i++)
        for (let j = 0; j < nq; j++) {
          const a = st + i * (nq + 1) + j,
            b = a + 1,
            c = a + nq + 1,
            d = c + 1;
          if (side > 0) I.push(a, b, c, b, d, c);
          else I.push(a, c, b, b, c, d);
        }
    }
  };
  const topY = (s) => bodyProfile.d(s) + bodyProfile.y(s);
  const botY = (s) => -bodyProfile.v(s) + bodyProfile.y(s);
  const scallop = (q, n, depth) => 1 - depth * Math.pow(Math.sin(q * n * Math.PI) ** 2, 2);
  {
    const s0 = 0.21,
      s1 = 0.765;
    const hD = (q) => {
      const front = 0.062 * Math.pow(Math.sin(Math.min(q / 0.3, 1) * Math.PI * 0.5), 0.9);
      const notch = 1 - 0.25 * Math.exp(-(((q - 0.52) / 0.09) ** 2));
      const rear = 1 + 0.4 * Math.exp(-(((q - 0.74) / 0.13) ** 2));
      const e = Math.max(0, (q - 0.74) / 0.26);
      const end = Math.sqrt(Math.max(0, 1 - e * e));
      return front * notch * rear * end * scallop(q, 13, q < 0.5 ? 0.05 : 0.02);
    };
    fin(
      1,
      Math.round(52 * detail),
      6,
      (q) => {
        const s = mix(s0, s1, q);
        return [0, topY(s) - 0.02, zOfS(s)];
      },
      (q) => {
        const s = mix(s0, s1, q);
        const h = hD(q);
        const lean = 0.045 + 0.05 * q + 0.08 * Math.max(0, q - 0.65);
        return [0, topY(s) + h, zOfS(s) - lean * (h / 0.08)];
      },
      {
        thick: 0.014,
        rays: 13,
        bow: (q, r) => [0, 0, -0.012 * Math.sin(Math.PI * r) * q],
        camber: (q, r) => [0.008 * Math.sin(q * 7.0) * r * r, 0, 0],
      },
    );
  }
  {
    const s0 = 0.5,
      s1 = 0.755;
    const hA = (q) => 0.09 * Math.pow(Math.sin(Math.PI * Math.pow(q, 0.75)), 0.8) * scallop(q, 8, 0.025);
    fin(
      2,
      Math.round(32 * detail),
      6,
      (q) => {
        const s = mix(s0, s1, q);
        return [0, botY(s) + 0.02, zOfS(s)];
      },
      (q) => {
        const s = mix(s0, s1, q);
        const h = hA(q);
        return [0, botY(s) - h, zOfS(s) - (0.04 + 0.04 * q) * (h / 0.08)];
      },
      {
        thick: 0.012,
        rays: 8,
        bow: (q, r) => [0, 0, -0.01 * Math.sin(Math.PI * r)],
        camber: (q, r) => [0.006 * Math.sin(q * 6.0 + 1.0) * r * r, 0, 0],
      },
    );
  }
  {
    const sb = BODY_END - 0.02;
    const hh = bodyProfile.d(sb);
    fin(
      3,
      Math.round(40 * detail),
      8,
      (q) => [0, mix(hh, -hh, q) * 0.95, zOfS(sb) + 0.04],
      (q) => {
        const a = mix(1.05, -1.05, q);
        const L = 0.22 * (1 - 0.3 * Math.pow(Math.abs(q - 0.5) * 2, 2.0)) * scallop(q, 10, 0.012);
        return [0, Math.sin(a) * L * 0.92, zOfS(sb) - Math.cos(a) * L];
      },
      {
        thick: 0.013,
        rays: 10,
        camber: (q, r) => [0.014 * Math.sin(q * Math.PI) * r * r * Math.sin(q * 4.0 + 0.5), 0, 0],
      },
    );
  }
  for (const side of [1, -1]) {
    const s = 0.27,
      a = side > 0 ? 1.85 : TAU - 1.85;
    const bp = surfPoint(s, a);
    const base = [bp[0] * 0.9, bp[1], bp[2]];
    fin(
      side > 0 ? 4 : 5,
      Math.round(28 * detail),
      7,
      (q) => [base[0], base[1] + mix(0.024, -0.024, q), base[2] + mix(0.004, -0.004, q)],
      (q) => {
        const ang = mix(0.85, -0.95, q);
        const L = 0.16 * (1 - 0.38 * Math.pow(Math.abs(q - 0.45) * 2, 2.2)) * scallop(q, 9, 0.02);
        const back = Math.cos(ang) * L,
          upv = Math.sin(ang) * L;
        return [base[0] + side * back * 0.7, base[1] + upv * 0.95, base[2] - back * 0.72];
      },
      {
        thick: 0.006,
        rays: 9,
        camber: (q, r) => [side * 0.012 * Math.sin(q * Math.PI) * Math.sin(r * Math.PI * 0.8), 0, 0],
      },
    );
  }
  for (const side of [1, -1]) {
    const s = 0.3;
    const bp = surfPoint(s, side > 0 ? 2.7 : TAU - 2.7);
    fin(
      side > 0 ? 6 : 7,
      12,
      5,
      (q) => [bp[0] + side * 0.004, bp[1] + 0.012, bp[2] - q * 0.045],
      (q) => {
        const L = 0.12 * Math.sin(Math.PI * (0.25 + q * 0.6)) * scallop(q, 4, 0.06);
        return [bp[0] + side * (0.02 + 0.025 * q), bp[1] - L * 0.8, bp[2] - 0.05 - q * 0.06 - L * 0.4];
      },
      { thick: 0.007, rays: 4 },
    );
  }
  for (const side of [1, -1]) {
    const s = 0.115,
      a = side > 0 ? 1.25 : TAU - 1.25;
    const c = surfPoint(s, a);
    const nrm = norm([side * 1, 0.25, 0.35]);
    const R = 0.036;
    const ctr = [c[0] - nrm[0] * R * 0.55, c[1] - nrm[1] * R * 0.55, c[2] - nrm[2] * R * 0.55];
    const t1 = norm(cross(nrm, [0, 1, 0])),
      t2 = cross(t1, nrm);
    const st = V.length / 12;
    const NE = 6,
      NEa = 12;
    for (let i = 0; i <= NE; i++) {
      const th = (i / NE) * Math.PI * 0.62;
      for (let j = 0; j <= NEa; j++) {
        const ph = (j / NEa) * TAU;
        const d = [0, 1, 2].map(
          (k) => nrm[k] * Math.cos(th) + (t1[k] * Math.cos(ph) + t2[k] * Math.sin(ph)) * Math.sin(th),
        );
        const p = [ctr[0] + d[0] * R, ctr[1] + d[1] * R, ctr[2] + d[2] * R];
        vert(p, d, [th / (Math.PI * 0.62), j / NEa], [8, side, 0, 0]);
      }
    }
    for (let i = 0; i < NE; i++)
      for (let j = 0; j < NEa; j++) {
        const a2 = st + i * (NEa + 1) + j,
          b = a2 + 1,
          c2 = a2 + NEa + 1,
          d = c2 + 1;
        I.push(a2, b, c2, b, d, c2);
      }
  }
  const nv = V.length / 12;
  const acc = new Float32Array(nv * 3);
  for (let t = 0; t < I.length; t += 3) {
    const ia = I[t],
      ib = I[t + 1],
      ic = I[t + 2];
    const pa = V.slice(ia * 12, ia * 12 + 3),
      pb = V.slice(ib * 12, ib * 12 + 3),
      pc = V.slice(ic * 12, ic * 12 + 3);
    const n = cross(sub(pb, pa), sub(pc, pa));
    for (const k of [ia, ib, ic]) {
      acc[k * 3] += n[0];
      acc[k * 3 + 1] += n[1];
      acc[k * 3 + 2] += n[2];
    }
  }
  for (let k = 0; k < nv; k++) {
    if (V[k * 12 + 8] === 8) continue;
    let n = norm([acc[k * 3], acc[k * 3 + 1], acc[k * 3 + 2]]);
    V[k * 12 + 3] = n[0];
    V[k * 12 + 4] = n[1];
    V[k * 12 + 5] = n[2];
  }
  for (let i = 0; i <= NS; i++) {
    const a = bodyStart + i * W,
      b = a + NA;
    const n = norm([V[a * 12 + 3] + V[b * 12 + 3], V[a * 12 + 4] + V[b * 12 + 4], V[a * 12 + 5] + V[b * 12 + 5]]);
    for (let k = 0; k < 3; k++) {
      V[a * 12 + 3 + k] = n[k];
      V[b * 12 + 3 + k] = n[k];
    }
  }
  return { vertices: new Float32Array(V), indices: new Uint32Array(I), count: I.length };
}
