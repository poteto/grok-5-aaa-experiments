//
//
//
import { VSTRIDE } from './model/geo.js';
import { FLAP_TONE } from './model/flap.js';
import { LOCO } from './model/locoSpec.js';
import { LOOK, woodTone } from './look.js';
import { BASE, rigSpec, extraBase } from './rigspec.js';

const PAL = {
  jacket: [0.04, 0.04, 0.042],
  paintBlack: [0.038, 0.037, 0.036],
  smokebox: [0.058, 0.058, 0.06],
  steel: [0.5, 0.5, 0.51],
  castIron: [0.075, 0.068, 0.062],
  iron: [0.075, 0.055, 0.043],
  brass: [0.62, 0.48, 0.28],
  tyre: [0.54, 0.54, 0.55],
  coal: [0.035, 0.034, 0.034],
  glass: [0.01, 0.012, 0.012],
  timber: [0.185, 0.165, 0.145],
  timberNew: [0.36, 0.26, 0.16],
  roof: [0.06, 0.057, 0.055],
  log: [0.13, 0.1, 0.08],
  canvas: [0.3, 0.25, 0.17],
  rope: [0.26, 0.21, 0.14],
  sacking: [0.27, 0.21, 0.13],
};
const mul = (c, t, k = 1) => [c[0] * t[0] * k, c[1] * t[1] * k, c[2] * t[2] * k];
const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
const ONE = [1, 1, 1];

/*                                                                         */
function look(C, v, m, sub, t, lin, moving, y, prm) {
  const loco = v === 0;
  const grime = (c, k = 0.25) => mix(c, [0.075, 0.062, 0.05], y < 1.4 && v > 1 ? k : 0);
  switch (m) {
    case 0:
      return [sub === 1 ? [0.02, 0.035, 0.022] : [0.02, 0.02, 0.023], sub === 2 || !loco ? 0.3 : 0.2, 0];
    case 1:
      return [mul([0.026, 0.026, 0.028], ONE, sub === 2 ? 0.8 : 1), 0.5, 0];
    case 2:
    case 8: {
      let c = lin.map((x) => Math.max(x, loco ? 0.014 : 0.032));
      if (sub === 1 || sub === 3)
        return [
          mix(c, loco ? [0.05, 0.045, 0.041] : [0.1, 0.078, 0.06], loco ? 0.15 : 0.3),
          sub === 1 ? 0.42 : 0.45,
          0,
        ];
      return [grime(c), 0.48, 0];
    }
    case 3:
      return sub === 2
        ? [mul([0.42, 0.42, 0.42], ONE), 0.3, 1]
        : [
            mul(
              loco ? [0.36, 0.36, 0.365] : [0.27, 0.26, 0.25],
              ONE,
              (sub === 0 ? 1.2 : sub === 5 ? 0.5 : sub === 1 && !moving ? 0.65 : 0.75) *
                Math.min(1.05, Math.max(0.6, t[0])),
            ),
            0.36,
            0.85,
          ];
    case 4:
      return sub === 1
        ? [[0.035, 0.031, 0.029], 0.6, 0]
        : [mul([0.33, 0.33, 0.32], t, sub === 2 ? 0.5 : 0.7), 0.36, sub === 2 ? 0.6 : 1];
    case 5:
      return [mix(C.brass, [0.36, 0.26, 0.12], sub === 1 ? 0.6 : 0.2), sub === 1 ? 0.42 : 0.3, 1];
    case 16:
      return [[0.6, 0.36, 0.25], 0.42, 1];
    case 6:
      return [C.coal, 0.5, 0];
    case 7: {
      const c = woodTone(lin.map((x) => Math.max(0.02, x))),
        l = 0.21 * c[0] + 0.72 * c[1] + 0.07 * c[2];
      return [
        grime(
          mix(
            c,
            c.map((x) => (l + (x - l) * 0.75) * 1.2 + 0.008),
            y > 1.8 ? 0.33 * prm[3] : 0.1,
          ).map((x) => x * (1 - 0.1 * prm[1])),
          0.3,
        ),
        0.75,
        0,
      ];
    }
    case 9:
      return [C.glass, 0.06, 0, sub === 3 ? [0.05, 0.03, 0.012].map((x) => x * prm[6] * 3) : null];
    case 10:
      if (loco) return [[0.042, 0.038, 0.035], 0.7, 0];
      return [sub >= 2 ? [0.12, 0.105, 0.09] : mul(C.roof, t, 0.85), 0.7, 0];
    case 11:
      return [mul([0.025, 0.025, 0.025], t), 0.6, 0];
    case 12:
      return [
        [0.04, 0.04, 0.04],
        0.1,
        0,
        [[12, 9.4, 6].map((x) => x * prm[5] * (v === 1 ? 0.2 : 0.25)), [6, 0.4, 0.15], [6, 3.2, 0.6], [0.6, 0.45, 0.3]][
          sub
        ] || null,
      ];
    case 13:
      return [grime(mul(mix(C.timber, [0.15, 0.12, 0.095], 0.5), t, 0.9), 0.3), 0.85, 0];
    case 14:
      return [mul(C.log, t, 0.95), 0.9, 0];
    case 15: {
      const c = sub === 2 ? mul([0.09, 0.05, 0.025], t) : mul([0.035, 0.032, 0.03], t);
      if (sub === 1) return [c, 0.7, 0, [12, 4.3, 0.86].map((x) => x * prm[4])];
      return [c, 0.7, 0, loco ? mul(c, [1, 0.45, 0.14], 0.8 * prm[4]) : mul(c, [1, 0.6, 0.3], 1.5 * prm[6])];
    }
    case 17:
      return sub === 1
        ? [[0.11, 0.065, 0.042], 0.8, 0.2]
        : [
            grime(
              mul(
                C.castIron,
                t.map((x) => Math.max(0.6, x)),
                loco ? 0.45 : 0.75,
              ),
              0.3,
            ),
            0.55,
            0.1,
          ];
    case 21:
      return [mul([0.24, 0.23, 0.22], t), 0.4, 0.85];
    case 18:
      return [[0.02, 0.02, 0.02], 0.95, 0];
    case 19:
      return [mul(LOOK.logEnd, t), 0.85, 0];
    case 20:
      return sub === 1
        ? [[0.05, 0.025, 0.015], 0.5, 0]
        : sub === 3
          ? [FLAP_TONE, 0.92, 0]
          : [
              sub === 4
                ? mul(C.sacking, t, 0.85)
                : sub === 5
                  ? mul(mul(C.rope, t), [0.7, 0.62, 0.55])
                  : mul(LOOK.canvas, t, 0.85),
              0.92,
              0,
            ];
    case 22:
      return [[0.02, 0.02, 0.02], 0.8, 0, (sub === 1 ? [2.8, 0.8, 0.13] : [8.5, 2.9, 0.5]).map((x) => x * prm[4])];
    default:
      return [mul([0.1, 0.1, 0.1], t), 0.8, 0];
  }
}
const srgb = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);

export function traceSource({ meshes, types, rig, order, cloth, albedo, camAt }) {
  const C = { ...PAL };
  for (const k in PAL) if (albedo?.[k]) C[k] = albedo[k];
  const cache = new Map(),
    nv = Math.min(meshes.length, rig.nv ?? meshes.length);
  function build(v, l) {
    const key = v * 8 + l;
    if (cache.has(key)) return cache.get(key);
    const g = meshes[v][l].mesh,
      buf = g.packed.buffer,
      f = new Float32Array(buf),
      s16 = new Int16Array(buf),
      u16 = new Uint16Array(buf),
      u8 = g.packed;
    const groups = new Map(),
      I = g.idx.a,
      prm = types[v].params;
    for (let i = 0; i < g.idx.n; i += 3) {
      const b = u16[(I[i] * VSTRIDE) / 2 + 18];
      let a = groups.get(b);
      if (!a) groups.set(b, (a = []));
      a.push(I[i], I[i + 1], I[i + 2]);
    }
    const out = [];
    for (const [b, a] of groups) {
      const map = new Map(),
        idx = new Uint32Array(a.length);
      for (let i = 0; i < a.length; i++) {
        let j = map.get(a[i]);
        if (j === undefined) map.set(a[i], (j = map.size));
        idx[i] = j;
      }
      const n = map.size,
        P = new Float32Array(n * 3),
        N = new Float32Array(n * 3),
        A = new Float32Array(n * 3),
        R = new Float32Array(n),
        Mt = new Float32Array(n),
        E = new Float32Array(n * 3);
      const eb = extraBase(v),
        dy =
          b >= eb
            ? rigSpec.vehicles[v].extras[b - eb].pivot[1]
            : b === 0
              ? 0
              : b >= 7 && v
                ? 0.876
                : v
                  ? b < 3
                    ? 0
                    : 0.42
                  : b === 5 || b === 35
                    ? 0
                    : LOCO.R;
      let anyE = false;
      for (const [i, j] of map) {
        const o = i * VSTRIDE;
        for (let c = 0; c < 3; c++) {
          P[j * 3 + c] = f[o / 4 + c];
          N[j * 3 + c] = s16[o / 2 + 6 + c] / 32767;
        }
        const cb = [u8[o + 28], u8[o + 29], u8[o + 30]];
        const [alb, r, mt, e] = look(
          C,
          v,
          u8[o + 32],
          u8[o + 33],
          cb.map((x) => x / 255),
          cb.map((x) => srgb[x]),
          b !== 0,
          P[j * 3 + 1] + dy,
          prm,
        );
        A.set(alb, j * 3);
        R[j] = r;
        Mt[j] = mt;
        if (e && e[0] + e[1] + e[2] > 0) {
          E.set(e, j * 3);
          anyE = true;
        }
      }
      out.push({
        row: BASE[v] + b,
        m: {
          positions: P,
          normals: N,
          indices: idx,
          albedo: A,
          rough: R,
          metal: Mt,
          ...(anyE ? { emit: E } : {}),
          tag: 'train',
        },
      });
    }
    cache.set(key, out);
    return out;
  }
  const ci = cloth?.indices;
  const at = (W, row) => {
    const q = (order ? order[row] : row) * 12;
    return Float32Array.from(W.subarray(q, q + 12));
  };
  return function traceInput(t) {
    const W = rig.matricesAt(t),
      out = [];
    let cam = null;
    try {
      cam = camAt?.(t) || null;
    } catch {
      cam = null;
    }
    for (let v = 0; v < nv; v++) {
      const [x, y, z] = rig.apply(v, t, types[v].center),
        d = cam ? Math.hypot(x - cam[0], y - cam[1], z - cam[2]) : 100;
      const l = d < 45 ? 0 : d < 220 ? 1 : 2;
      for (const { m, row } of build(v, l)) out.push({ ...m, transforms: at(W, row) });
    }
    if (cloth && cloth.carrier < nv) {
      cloth.update(t, t);
      const n = cloth.data.length / 12,
        P = cloth.points.slice(),
        N = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) N.set(cloth.data.subarray(i * 12 + 8, i * 12 + 11), i * 3);
      out.push({
        positions: P,
        normals: N,
        indices: ci,
        albedo: FLAP_TONE,
        rough: 0.92,
        metal: 0,
        transmit: [0.06, 0.04, 0.02],
        material: 'canvasFlap',
        transforms: at(W, BASE[cloth.carrier]),
        tag: 'train',
      });
    }
    return { meshes: out };
  };
}
