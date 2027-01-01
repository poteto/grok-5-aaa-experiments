//
//
//
//
//
import { Mesh, PI, TAU, D2R, clamp, mix, ss } from './kit.js';

/*                                                                       */
export const SECTIONS = {
  //
  doubler: {
    code: 0,
    thick: 0.008,
    face: -0.007,
    width: 0.015,
    chamfer: 0.004,
    top: 0.5,
    bulge: 0.0026,
    pitch: 0.005,
    dab: 0.00025,
    wander: 0.0018,
    reach: 0.06,
    painted: 0.011,
  },
  //
  fitting: {
    code: 1,
    thick: 0.01,
    face: -0.006,
    width: 0.014,
    chamfer: 0.004,
    top: 0.55,
    bulge: 0.0022,
    pitch: 0.005,
    dab: 0.0002,
    wander: 0.0012,
    reach: 0.05,
    painted: 0.007,
  },
};
//
SECTIONS.doubler2 = {
  code: 2,
  thick: 0.0045,
  face: -0.00675,
  width: 0.015,
  chamfer: 0.004,
  top: 0.85,
  bulge: 0.0025,
  pitch: 0.0036,
  dab: 0.00015,
  wander: 0.001,
  reach: 0.07,
  painted: 0.007,
};
SECTIONS.fitting2 = {
  code: 3,
  thick: 0.006,
  face: -0.00675,
  width: 0.0165,
  chamfer: 0.005,
  top: 0.6,
  bulge: 0.0028,
  pitch: 0.0036,
  dab: 0.00015,
  wander: 0.001,
  reach: 0.06,
  painted: 0.007,
};
export const thickOf = (S, strength = 1) => S.thick * clamp(0.4 + 0.6 * strength, 0.4, 1.6);

//
const wave = (a, k, p) => Math.sin(a * k + p);
/*                                                                  */
export const cyc = (L, len) => Math.max(1, Math.round(L / len));
export function cycles(S, L) {
  return { w1: cyc(L, 0.23), w2: cyc(L, 0.071), w3: cyc(L, 0.9), d: cyc(L, S.pitch), r: cyc(L, 0.45) };
}
/*                                                                                                */
export const vcode = (id, kind, lvl) => id * 16 + kind * 4 + lvl;
/*                                                                                                                                            */
export const lcode = (lvl, port, fit, r = 0) => 64 + lvl + (port ? 4 : 0) + (fit ? 8 : 0) + 16 * Math.round(r * 1000);
/*                                 */
export const swell = (a, C, sd) =>
  0.55 * wave(a, C.w1, sd) +
  0.3 * wave(a, C.w2, sd * 2.3 + 1.1 * wave(a, C.w1, sd + 2)) +
  0.15 * wave(a, C.w3, sd * 0.7);
/*                                      */
export const phase = (a, C, sd) => (a / TAU) * C.d + 2.5 * wave(a, C.w1, sd + 4) + 0.9 * wave(a, C.w2, sd + 1);
/*                                                                               */
export const dab = (ph) => {
  const t = ph - Math.floor(ph);
  return t < 0.3 ? ss(0, 0.3, t) : 1 - ((t - 0.3) / 0.7) * (0.7 + (0.3 * (t - 0.3)) / 0.7);
};
/*                                                                            */
export const fillet = (t, top, bulge) =>
  top * (1 - t) * (1 - t * 0.35) + bulge * Math.sin(PI * Math.min(1, t)) * (1 - 0.3 * t);

//
function fh(i) {
  let h = Math.imul(i | 0, 0x9e3779b1 | 0) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return (h >>> 8) / 16777216;
}
const fn1 = (x) => {
  const i = Math.floor(x),
    w = x - i,
    a = fh(i);
  return a + (fh(i + 1) - a) * w * w * (3 - 2 * w);
};
export const SPREAD = 0.0015;
/*                                                                       */
export function bead2(a, W) {
  const v = fn1(a * 2.1),
    vl = fn1(a * 0.9 + 3100),
    v2 = fn1(a * 13 + 400),
    v3 = fn1(a * 41 + 900);
  const str = 0.25 + 0.75 * clamp((v * 0.7 + vl * 0.3 - 0.3) / 0.4, 0, 1);
  const shift = ((v2 - 0.5) * 1.6 + (v3 - 0.5) * 0.4) * W.wander;
  const ri = Math.floor(a / W.run),
    stop = a - (ri + 0.2 + 0.6 * fh(ri + 7777)) * W.run,
    sw = Math.exp(-((stop / (W.width * 1.1)) ** 2));
  const hw = (W.width / 2) * (1 + ((v2 - 0.5) * 1.2 + (fn1(a * 7.3 + 1300) - 0.5) * 0.8) * W.drift) * (1 + 0.18 * sw);
  //
  return [shift - hw, shift + hw + SPREAD, str + 0.5 * sw];
}

/*                                                                                                             */
export function around(hl, hw, r) {
  r = clamp(r, 0.001, Math.min(hl, hw));
  const a = hl - r,
    b = hw - r,
    q = (r * PI) / 2,
    quad = a + b + q,
    L = 4 * quad;
  const at = (s) => {
    s = ((s % L) + L) % L;
    const k = Math.min(3, Math.floor(s / quad));
    let t = s - k * quad;
    //
    let u, v, nu, nv;
    const odd = k & 1,
      l0 = odd ? a : b,
      l1 = odd ? b : a;
    if (t < l0) {
      u = l1 + r;
      v = t;
      nu = 1;
      nv = 0;
    } else if ((t -= l0) < q) {
      const g = t / r;
      nu = Math.cos(g);
      nv = Math.sin(g);
      u = l1 + r * nu;
      v = l0 + r * nv;
    } else {
      t -= q;
      u = l1 - t;
      v = l0 + r;
      nu = 0;
      nv = 1;
    }
    for (let i = 0; i < k; i++) {
      [u, v] = [-v, u];
      [nu, nv] = [-nv, nu];
    }
    return [u, v, nu, nv];
  };
  //
  const knots = [];
  for (let k = 0; k < 4; k++) {
    const l0 = k & 1 ? a : b;
    knots.push(k * quad + l0, k * quad + l0 + q);
  }
  return { L, at, knots, r };
}

/*                                                                                             */
export function seat(H, F) {
  return (u, v, h, out) => {
    const [x, a] = F.toH(u, v),
      th = H.thOf(a) * D2R,
      c = Math.cos(th),
      s = Math.sin(th);
    const sl = x > H.pr.noseX - 0.02 ? H.slope(x) : 0,
      il = 1 / Math.hypot(1, sl),
      rr = H.radius(x) + (H.sag ? H.sag(x, a) : 0);
    out[3] = -sl * il;
    out[4] = c * il;
    out[5] = s * il;
    out[0] = x + out[3] * h;
    out[1] = rr * c + out[4] * h;
    out[2] = rr * s + out[5] * h;
    return out;
  };
}

/* 
                                     
                                                                                                                                              
 */
export function edge(H, o) {
  const S = SECTIONS[o.section || 'doubler'],
    P = around(o.hl, o.hw, o.r),
    L = P.L,
    C = cycles(S, L);
  const T = thickOf(S, o.strength ?? 1),
    top = T * S.top,
    put = seat(H, o.F);
  const sd = ((o.seed || 0) % 628) / 100,
    id = o.id || 0,
    W = o.W;
  //
  const at = W
    ? (s) => bead2(s + (o.a0 || 0), W)
    : (s) => {
        const sw = swell((s / L) * TAU, C, sd);
        return [S.face, S.face + S.width + S.wander * sw, 0.8 + 0.5 * sw];
      };
  const n = Math.max(1, Math.round(L / (o.chunk || 0.6)));
  const lift = 0.0003;
  const chunks = [];
  for (let i = 0; i < n; i++) {
    const s0 = (L * i) / n,
      s1 = (L * (i + 1)) / n,
      [u, v] = P.at((s0 + s1) / 2),
      c = put(u, v, 0, []);
    const cache = [];
    chunks.push({ c: c.slice(0, 3), r: (s1 - s0) / 2 + 0.1, s0, s1, level: (l) => (cache[l] ||= build(s0, s1, l)) });
  }
  function build(s0, s1, lvl) {
    const M = new Mesh(4096),
      Q = [0, 0, 0, 0, 0, 0],
      R = [0, 0, 0, 0, 0, 0];
    //
    const rows = (step) => {
      const cut = [s0, ...P.knots.filter((k) => k > s0 + 1e-4 && k < s1 - 1e-4), s1],
        out = [s0];
      for (let i = 0; i < cut.length - 1; i++) {
        const len = cut[i + 1] - cut[i],
          m = P.at((cut[i] + cut[i + 1]) / 2),
          bent = Math.abs(m[2]) > 1e-6 && Math.abs(m[3]) > 1e-6;
        const k = Math.max(1, Math.ceil(len / (bent ? Math.min(step, P.r * 0.12) : step) - 1e-6));
        for (let j = 1; j <= k; j++) out.push(cut[i] + (len * j) / k);
      }
      return out;
    };
    //
    const band = (rs, nc, col) => {
      const base = M.n;
      for (const s of rs) {
        const [u, v, nu, nv] = P.at(s),
          E = at(s);
        put(u, v, 0, Q);
        put(u + nu * 0.01, v + nv * 0.01, 0, R);
        let ox = R[0] - Q[0],
          oy = R[1] - Q[1],
          oz = R[2] - Q[2];
        const ol = 1 / Math.hypot(ox, oy, oz);
        ox *= ol;
        oy *= ol;
        oz *= ol;
        for (let j = 0; j < nc; j++) {
          const [x, h, g] = col(j, E);
          put(u + nu * x, v + nv * x, h, R);
          const nx = R[3] - ox * g,
            ny = R[4] - oy * g,
            nz = R[5] - oz * g,
            nl = 1 / Math.hypot(nx, ny, nz);
          //
          //
          if (o.lean)
            M.vert(
              R,
              [R[3], R[4], R[5]],
              s + ((o.a0 || 0) % 64),
              x - (E[0] + E[1]) / 2,
              lcode(lvl, 0, S.code === 3),
              1,
            );
          else M.vert(R, [nx * nl, ny * nl, nz * nl], s, x, vcode(id, 0, lvl), 1);
        }
      }
      for (let i = 0; i < rs.length - 1; i++)
        for (let j = 0; j < nc - 1; j++) {
          const q = base + i * nc + j;
          M.quad(q, q + nc, q + nc + 1, q + 1);
        }
    };
    const coarse = [0.05, 0.08, 0.16][lvl],
      fine = [0.006, 0.02, 0.06][lvl];
    const rc = rows(coarse),
      rf = rows(fine);
    const ch0 = S.face - S.chamfer;
    if (o.inner) {
      //
      const x0 = -o.inner,
        k = Math.max(1, Math.ceil((ch0 - x0) / 0.08)),
        cols = [];
      for (let j = 0; j <= k; j++) cols.push([mix(x0, ch0 - 0.003, j / k), T, 0]);
      //
      cols.push([S.face - 0.001, mix(T, top, 0.7) - 0.0004, 0]);
      band(rc, cols.length, (j) => cols[j]);
      const g = (top - T) / S.chamfer;
      band(rf, 3, (j, E) =>
        j === 0 ? [ch0 - 0.004, T + 0.00005, 0] : j === 1 ? [E[0] - S.chamfer, T + 0.00005, g] : [E[0], top, g],
      );
    }
    //
    const nf = [5, 4, 3][lvl];
    band(rf, nf + 1, (j, E) => {
      const t = j / nf,
        w = E[1] - E[0],
        d = 0.04,
        b = S.bulge * (0.6 + 0.5 * E[2]) * (o.strength ?? 1);
      const t0 = Math.max(0, t - d),
        t1 = Math.min(1, t + d);
      return [E[0] + w * t, fillet(t, top, b) + lift * t, (fillet(t1, top, b) - fillet(t0, top, b)) / ((t1 - t0) * w)];
    });
    //
    band(rf, 3, (j, E) => [mix(E[1] - (j ? 0 : 0.001), S.reach, j / 2), lift - (j ? 0 : 0.0001), 0]);
    return M.out();
  }
  return { S, L, C, T, sd, chunks, P };
}
