//
//
//
//
import { MAT } from './gen.js';

export const CLS = { [MAT.wall]: 0, [MAT.felt]: 1, [MAT.chip]: 2, [MAT.lip]: 3, [MAT.bed]: 4, [MAT.knot]: 5 };
export const QN = 128,
  QSTEP = 0.00015;
export const WTAB = [1, 1.5, 2, 2.4, 2.8, 3.2, 3.6, 4, 5, 6, 8, 10, 13, 17, 24, 40].map((v) => v / 1000);
const wIdx = (w) => {
  let b = 0;
  for (let i = 1; i < 16; i++) if (Math.abs(WTAB[i] - w) < Math.abs(WTAB[b] - w)) b = i;
  return b;
};
export const DSTEP = 0.001;
/*                                                                                                                          */
export const packCode = (cls, wi, br, df, mode) => cls | (wi << 3) | (br << 7) | (df << 10) | (mode << 13);
export const packEdge = (code, rise) => code * QN + 2 + Math.max(0, Math.min(QN - 5, rise / QSTEP));
const NA = 48;

/* 
                                                                                                         
                                                                                    
 */
export function packLevel(L, o = {}) {
  const V = L.v,
    O = L.occ,
    I = L.i,
    sy = o.sy ?? 1;
  const mk = () => ({ v: [], i: [], map: new Map() });
  const out = { glaze: mk(), detail: mk(), flat: mk(), flatCut: mk() };
  const br = Math.max(0, Math.min(7, Math.round((o.bright ?? 0.5) * 7)));
  const liftA = o.liftA || 0,
    liftB = o.liftB || 0;
  for (const P of L.parts) {
    const m = P.mat,
      end = P.start + P.count;
    if (m === MAT.glaze || m === MAT.flat || m === MAT.flatCut) {
      const D = m === MAT.glaze ? out.glaze : m === MAT.flat ? out.flat : out.flatCut;
      for (let k = P.start; k < end; k++) {
        const s = I[k];
        let d = D.map.get(s);
        if (d === undefined) {
          d = D.v.length / 10;
          D.map.set(s, d);
          for (let q = 0; q < 10; q++) D.v.push(V[s * 10 + q]);
        }
        D.i.push(d);
      }
      continue;
    }
    const D = out.detail,
      cls = CLS[m];
    for (let k = P.start; k < end; k += 3) {
      const t0 = I[k],
        t1 = I[k + 1],
        t2 = I[k + 2];
      let mode = 2,
        wi = 0,
        df = 3,
        ai = 0,
        dx = 0,
        dy = 1;
      if (m === MAT.knot) {
        mode = 3;
        wi = 8;
      } else if (m === MAT.felt) {
        mode = 0;
        wi = wIdx((o.width ?? 0.0035) / 2 + 0.001);
        df = Math.max(0, Math.min(7, Math.round((liftA - liftB) / DSTEP) + 3));
      } else if (m === MAT.wall || m === MAT.chip) {
        let ax = 0,
          ay = 0,
          dA = 0,
          dB = 0;
        for (const s of [t0, t1, t2]) {
          ax += O[s * 6];
          ay += O[s * 6 + 1];
          dA += O[s * 6 + 2] / 3;
          dB += O[s * 6 + 4] / 3;
        }
        if (Math.hypot(ax, ay) > 1e-6) {
          ai = ((Math.round((Math.atan2(ay, ax) / (2 * Math.PI)) * NA) % NA) + NA) % NA;
          dx = Math.cos((ai / NA) * 2 * Math.PI);
          dy = Math.sin((ai / NA) * 2 * Math.PI);
          if (m === MAT.chip) {
            mode = 1;
            wi = 15;
          } else {
            mode = 0;
            wi = wIdx((dA + dB) / 2);
          }
        }
      }
      const code = packCode(cls, wi, m === MAT.wall && o.wall !== undefined ? o.wall : br, df, mode),
        W = WTAB[wi],
        fkey = code * 64 + ai;
      for (let c = 0; c < 3; c++) {
        const s = I[k + c],
          key = s * 2097152 + fkey;
        let d = D.map.get(key);
        if (d === undefined) {
          d = D.v.length / 10;
          D.map.set(key, d);
          const p = s * 10,
            q = s * 6,
            x = V[p],
            y = V[p + 1] * sy;
          let u, w, rise;
          if (mode >= 2) {
            u = V[p + 6];
            w = V[p + 7];
            rise = mode === 3 ? O[q + 3] : V[p + 8];
          } else if (m === MAT.felt) {
            u = x;
            w = y;
            rise = O[q + 3] + (liftA + liftB) / 2;
          } else {
            u = x * dy - y * dx;
            if (m === MAT.chip) {
              w = -W + Math.min(O[q + 4], 2 * W) + V[p + 8] * 0.0004;
              rise = O[q + 5];
            } else {
              w = W - Math.min(O[q + 2], 2 * W) + V[p + 8] * 0.2;
              rise = V[p + 8];
            }
          }
          const nx = V[p + 3],
            ny = V[p + 4] / sy,
            nz = V[p + 5],
            nl = Math.hypot(nx, ny, nz) || 1;
          D.v.push(x, y, V[p + 2], nx / nl, ny / nl, nz / nl, u, w, packEdge(code, Math.max(0, rise)), V[p + 9]);
        }
        D.i.push(d);
      }
    }
  }
  for (const k in out) out[k] = { v: new Float32Array(out[k].v), i: new Uint32Array(out[k].i) };
  return out;
}
