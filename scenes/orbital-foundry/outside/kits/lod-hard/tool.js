import * as __L1 from '../../../lib/l1snap.js';

import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  clamp,
  smooth,
  lerp,
  mix,
  TAU,
  samples,
  gauss,
  bounds,
} from './kit.js';
import { milledBox as milled0, turned, slotted, Bridge, surfaceAO } from './hard.js';
import { installShade, clay } from './shade.js';
import { darken, isTool, tidy, dressed, HOUSING } from './finish.js';
import { x13hardScale } from './x13hard-scale.js';
import { x13hardRatchet, x13hardMarks, x13hardRelease } from './x13hard-controls.js';
export { darken };
const near = (a, b, e = 6e-4) => Math.abs(a - b) < e;
const is = (s, a, b, c) => near(s[0], a) && near(s[1], b) && near(s[2], c);
const milledBox = (K, m, c, s, r, f, o) => milled0(K, m, c, s, r, f, { swap: true, ...o });
export function denseToolKit(G, q = 1, opt = {}) {
  const hi = q >= 0.8,
    seen = opt.seen || (() => 1),
    role = opt.role || {};
  const vis = (F) => {
    const o = {};
    for (const k in F) if (seen(k) > 0) o[k] = F[k];
    return o;
  };
  return class extends G.Kit {
    constructor(...a) {
      super(...a);
      this.K = new Bridge(this, q, {});
    }
    emit(f) {
      f(this.K);
      this.K.flush();
      return this;
    }
    mill(m, c, s, r, F, o) {
      const V = vis(F);
      if (!Object.keys(V).length) return super.box(m, c, s, r);
      return this.emit((K) => milledBox(K, m, c, s, r, V, o));
    }
    N(n) {
      return Math.max(8, Math.round(Math.min(n, 32) * (hi ? 1 : 0.6)));
    }
    L(m, prof, n, o = {}) {
      this.m(m);
      this.b.lathe(prof, { n: this.N(n), crease: 0.6, ...o });
      return this;
    }
    loft(m, R, o) {
      if (m !== 'grip' && m !== role.grip) return super.loft(m, R, o);
      const ext = (r) => [Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[2]))];
      const [hx, hz] = ext(R[0]),
        y0 = R[0][0][1],
        y1 = R[R.length - 1][0][1];
      const rr = Math.min(hx, hz, hx > 0.0172 ? 0.017 : 0.014);
      const per = 2 * (2 * hx + 2 * hz - 8 * rr) + TAU * rr,
        n = hi ? 20 : 12;
      const outline = (ax, az, r) => {
        const out = [],
          sx = 2 * (ax - r),
          sz = 2 * (az - r),
          arc = (Math.PI / 2) * r,
          tot = 2 * sx + 2 * sz + 4 * arc;
        for (let i = 0; i < n; i++) {
          let s = (i / n) * tot;
          const segs = [
            [sz, (t) => [ax, -(az - r) + t, 1, 0]],
            [
              arc,
              (t) => {
                const a = t / r;
                return [ax - r + r * Math.cos(a), az - r + r * Math.sin(a), Math.cos(a), Math.sin(a)];
              },
            ],
            [sx, (t) => [ax - r - t, az, 0, 1]],
            [
              arc,
              (t) => {
                const a = Math.PI / 2 + t / r;
                return [-(ax - r) + r * Math.cos(a), az - r + r * Math.sin(a), Math.cos(a), Math.sin(a)];
              },
            ],
            [sz, (t) => [-ax, az - r - t, -1, 0]],
            [
              arc,
              (t) => {
                const a = Math.PI + t / r;
                return [-(ax - r) + r * Math.cos(a), -(az - r) + r * Math.sin(a), Math.cos(a), Math.sin(a)];
              },
            ],
            [sx, (t) => [-(ax - r) + t, -az, 0, -1]],
            [
              arc,
              (t) => {
                const a = 1.5 * Math.PI + t / r;
                return [ax - r + r * Math.cos(a), -(az - r) + r * Math.sin(a), Math.cos(a), Math.sin(a)];
              },
            ],
          ];
          for (const [l, f] of segs) {
            if (s <= l + 1e-9) {
              out.push(f(s));
              break;
            }
            s -= l;
          }
        }
        return out;
      };
      const O = outline(hx, hz, rr),
        rows = Math.round((y1 - y0) / (hi ? 0.0027 : 0.012));
      return this.emit((K) =>
        K.grid(
          m,
          n,
          rows,
          (i, j) => {
            const t = j / rows,
              y = lerp(y0, y1, t),
              sw = 1 + (t > 0.85 ? (t - 0.85) * 1.5 : 0),
              [x, z, nx, nz] = O[i % n];
            const ph = (((y / 0.008) % 1) + 1) % 1,
              g = !hi
                ? 0
                : gauss(Math.min(ph, 1 - ph) / 0.2) * smooth(-0.072, -0.064, y) * (1 - smooth(0.066, 0.074, y));
            const d = 0.0011 * g + 0.0006 * gauss(x / 0.0015) * (Math.abs(nz) > 0.9 ? 1 : 0);
            return [[x * sw - nx * d, y, z * sw - nz * d], null, (i / n) * per, y, 1 - 0.4 * g, g * 0.5];
          },
          { wrap: true, out: (p) => [p[0], 0, p[2]] },
        ),
      );
    }
    box(m, c, s, r) {
      const mn = Math.min(...s);
      if (!r || mn < 0.0035) return super.box(m, c, s, r);
      const side = (f, g = f) => ({ '+x': f, '-x': g }),
        body = m === 'satin' || m === role.body;
      if (body && is(s, 0.07, 0.06, 0.15)) {
        const P = [
          { u: 0, v: -0.026, w: 0.013, h: 0.026, r: 0.006, d: 0.0029, wall: 0.0022 },
          { u: 0, v: 0.028, w: 0.013, h: 0.02, r: 0.006, d: 0.0029, wall: 0.0022 },
        ];
        this.mill(m, c, s, r, side(P), { step: 0.006, seg: hi ? 3 : 2, dark: 0.6 });
        return this;
      }
      if (body && is(s, 0.062, 0.04, 0.1)) {
        return this.mill(
          m,
          c,
          s,
          r,
          side([
            { u: 0.001, v: 0.034, w: 0.007, h: 0.0035, r: 0.0035, d: 0.0018 },
            { u: 0.001, v: -0.034, w: 0.007, h: 0.0035, r: 0.0035, d: 0.0018 },
          ]),
          { step: 0.008, seg: 2, dark: 0.8 },
        );
      }
      if (m === 'gloss' && is(s, 0.058, 0.046, 0.102)) {
        const ribs = (u, v) => {
          const e = smooth(0.02, 0.016, Math.abs(u)) * smooth(0.014, 0.01, Math.abs(v));
          return 0.0016 * e * (0.5 + 0.5 * Math.cos((v / 0.009) * TAU));
        };
        return this.mill(
          m,
          c,
          s,
          r,
          { '+z': ribs, '-z': ribs, '-y': [{ u: -0.025, v: 0, w: 0.01, h: 0.014, r: 0.004, d: 0.003 }] },
          { step: 0.0045, maxd: 0.002, seg: 2 },
        );
      }
      if (body && is(s, 0.057, 0.02, 0.101)) {
        this.m(m);
        this.b.box(c, s, r, { nb: hi ? 3 : 1 });
        for (const e of [1, -1]) if (seen(e > 0 ? '+x' : '-x') > 0) this.emit((K) => x13hardRelease(K, e, hi));
        return this;
      }
      if (m === 'black' && is(s, 0.016, 0.028, 0.016)) {
        const ribs = (u, v) => 0.0012 * (0.5 + 0.5 * Math.cos((v / 0.005) * TAU)) * smooth(0.005, 0.003, Math.abs(u));
        return this.mill(m, c, s, r, { '+z': ribs }, { step: 0.0025, maxd: 0.0012, seg: 2 });
      }
      if (m === 'anod' && is(s, 0.026, 0.018, 0.03)) {
        const fins = (u, v) => 0.0012 * (0.5 + 0.5 * Math.cos((v / 0.006) * TAU)) * smooth(0.006, 0.004, Math.abs(u));
        return this.mill(m, c, s, r, side(fins), { step: 0.003, maxd: 0.0012, seg: 2 });
      }
      if (body && is(s, 0.044, 0.03, 0.064)) {
        return this.mill(m, c, s, r, side([{ u: -0.002, v: 0, w: 0.005, h: 0.018, r: 0.004, d: 0.002 }]), {
          step: 0.004,
          seg: 2,
        });
      }
      this.m(m);
      this.b.box(c, s, r, { nb: hi ? 3 : 1 });
      return this;
    }
    cyl(m, r, y0, y1, n = 20, bev) {
      const L = y1 - y0;
      const big = m === 'slots' || (near(r, 0.037) && near(y0, 0.06)),
        small = m === 'slots2' || (near(r, 0.035) && near(y0, 0.109));
      if (big || small) {
        const cnt = big ? 12 : 16,
          per = (TAU * r) / cnt,
          hw = per * 0.27,
          inset = big ? 0.008 : 0.006,
          d = 0.0025;
        const b = 0.002;
        this.emit((K) =>
          turned(
            K,
            m,
            [
              [r - b - 0.004, y0],
              [r - b, y0],
              [r, y0 + b],
            ],
            hi ? 40 : 24,
            null,
          ),
        );
        this.emit((K) =>
          turned(
            K,
            m,
            [
              [r, y1 - b],
              [r - b, y1],
              [r - b - 0.004, y1],
            ],
            hi ? 40 : 24,
            null,
          ),
        );
        if (big) {
          x13hardScale(this, r, y0);
          return this.emit((K) =>
            slotted(K, m, r, y0 + b, y1 - b, cnt, y0 + 0.019, y1 - 0.006, hw, d + 0.0008, 0.0015),
          );
        }
        x13hardMarks(this, 'mode', r, y0 + 0.0078);
        return this.emit((K) =>
          slotted(K, m, r, y0 + b, y1 - b, 12, y0 + 0.0135, y1 - 0.0045, ((TAU * r) / 12) * 0.3, d + 0.001, 0.0015),
        );
      }
      if ((m === 'flute' || (near(r, 0.019) && near(y0, 0.176))) && hi) {
        const cnt = 20,
          per = (TAU * r) / cnt;
        this.emit((K) =>
          turned(
            K,
            m,
            [
              [r - 0.002, y0],
              [r, y0 + 0.002],
            ],
            32,
            null,
          ),
        );
        this.emit((K) =>
          turned(
            K,
            m,
            [
              [r, y1 - 0.003],
              [r - 0.003, y1],
              [0.012, y1],
              [0.011, y1 - 0.001],
              [0, y1 - 0.001],
            ],
            32,
            null,
          ),
        );
        return this.emit((K) =>
          slotted(K, m, r, y0 + 0.002, y1 - 0.003, cnt, y0 + 0.004, y1 - 0.005, per * 0.32, 0.0014, 0.001),
        );
      }
      if (m === 'knurl' && hi) {
        const cnt = 12;
        this.emit((K) =>
          turned(
            K,
            m,
            [
              [r, y1 - 0.0015],
              [r - 0.0015, y1],
              [0, y1],
            ],
            24,
            null,
          ),
        );
        return this.emit((K) =>
          turned(
            K,
            m,
            [
              [r, y0],
              [r, y1 - 0.0015],
            ],
            cnt * 4,
            (a, y) => {
              const u = (a / TAU) * cnt,
                v = (y - y0) / ((TAU * r) / cnt);
              const A = Math.abs(((u + v) % 1) - 0.5),
                B = Math.abs(((((u - v) % 1) + 1) % 1) - 0.5);
              return 0.0009 * (1 - Math.min(A, B) * 2);
            },
            { step: (TAU * r) / cnt / 4, maxd: 0.0009 },
          ),
        );
      }
      if (near(r, 0.028) && near(y0, -0.108)) {
        this.L(
          m,
          [
            [0, y0 + 0.002],
            [0.012, y0 + 0.002],
            [0.013, y0],
            [r - 0.003, y0],
            [r, y0 + 0.003],
            [r, y1],
            [0, y1],
          ],
          n,
        );
        if (hi && seen('-z') > 0)
          for (let i = 0; i < 4; i++) {
            const a = (i / 4) * TAU;
            this.screw([Math.cos(a) * 0.02, y0, Math.sin(a) * 0.02], [0, -1, 0], 0.0022, 'anod');
          }
        return this;
      }
      if (m === 'rubber')
        return this.L(
          m,
          [
            [r * 1.25, y0],
            [r * 1.25, y0 + 0.0008],
            [r, y0 + 0.001],
            [r, y1 - 0.0015],
            [r * 0.85, y1 - 0.0003],
            [r * 0.6, y1],
            [0, y1 - 0.0006],
          ],
          20,
          { crease: 0.9 },
        );
      if (L < 0.008 && r > 0.02)
        return this.L(
          m,
          [
            [r - 0.004, y0],
            [r, y0 + 0.001],
            [r, y0 + L * 0.35],
            [r - 0.0008, y0 + L * 0.5],
            [r, y0 + L * 0.65],
            [r, y1 - 0.001],
            [r - 0.004, y1],
          ],
          40,
          { crease: 0.5 },
        );
      const b = bev || Math.min(r * 0.12, L * 0.25, 0.003);
      this.m(m);
      this.b.lathe(
        [
          [0, y0],
          [r, y0],
          [r, y1],
          [0, y1],
        ],
        { n: this.N(n), round: b, rn: hi ? 3 : 1, crease: 0.7 },
      );
      return this;
    }
    lathe(m, prof, n = 24, o = {}) {
      const P = prof;
      if (P.length === 5 && near(P[1][1], -0.1)) {
        const r = P[2][0];
        this.L(
          m,
          [
            [0, -0.1],
            [0.026, -0.1],
            [0.029, -0.098],
            [0.0312, -0.094],
            [r, -0.09],
            [r, 0.04],
          ],
          48,
          { crease: 0.8 },
        );
        this.L(
          m,
          [
            [r, 0.04],
            [r - 0.0012, 0.041],
            [r - 0.0012, 0.043],
            [r, 0.044],
            [r, 0.05],
            [0.0315, 0.053],
            [0.03, 0.056],
          ],
          48,
          { crease: 0.6 },
        );
        return this;
      }
      if (P.length === 5 && near(P[0][1], 0.14)) {
        const Q = [
          [0.028, 0.14],
          [0.028, 0.151],
          [0.0305, 0.1515],
        ];
        for (let i = 1; i <= 6; i++) {
          const t = i / 6;
          Q.push([lerp(0.031, 0.0215, t * t * (3 - 2 * t) * 0.6 + t * 0.4), lerp(0.15, 0.17, t)]);
        }
        Q.push([0.0205, 0.173], [0.02, 0.176], [0, 0.176]);
        this.L(m, Q, 48, { crease: 0.7 });
        this.emit((K) => x13hardRatchet(K, hi));
        x13hardMarks(this, 'ratchet', 0.0325, 0.147);
        return this;
      }
      if (n === 6 && P.length === 8) {
        const y0 = P[1][1],
          y1 = P[6][1],
          r = P[1][0],
          g0 = P[3][1],
          g1 = P[4][1];
        const hex = (rad, y, k = 1) => {
          const out = [];
          for (let i = 0; i < 6; i++)
            for (const o2 of [-0.09, 0.09]) {
              const a = (i / 6) * TAU + o2;
              out.push([rad * k * Math.cos(a), y, -rad * k * Math.sin(a)]);
            }
          return out;
        };
        const circ = (rad, y) => {
          const out = [];
          for (let i = 0; i < 6; i++)
            for (const o2 of [-0.09, 0.09]) {
              const a = (i / 6) * TAU + o2;
              out.push([rad * Math.cos(a), y, -rad * Math.sin(a)]);
            }
          return out;
        };
        this.m(m);
        this.b.loft(
          [
            hex(r, y0),
            hex(r, P[2][1] - 0.002),
            hex(r, P[2][1], 0.93),
            circ(P[3][0], g0),
            circ(P[3][0], g1),
            hex(r, P[5][1], 0.93),
            hex(r, P[5][1] + 0.002),
            hex(r, y1),
          ],
          { crease: 0.5 },
        );
        this.L(
          'gun',
          [
            [P[3][0], g0 + 0.001],
            [P[3][0] + 0.0012, g0 + 0.0015],
            [P[3][0] + 0.0012, g1 - 0.0015],
            [P[3][0], g1 - 0.001],
          ],
          20,
        );
        if (opt.sleeved) return this;
        this.L(
          m,
          [
            [0, y0],
            [0.0115, y0],
            [0.0115, y0 + 0.006],
            [0.0105, y0 + 0.007],
            [0.0105, y0 + 0.009],
            [0.0112, y0 + 0.01],
            [0.0112, y0 + 0.012],
            [r, y0 + 0.016],
          ],
          24,
        );
        return this;
      }
      if (n === 12 && P.length === 6 && !opt.sleeved) {
        const y0 = P[0][1],
          y1 = P[2][1],
          r = P[1][0],
          ri = P[3][0],
          yb = P[4][1];
        this.L(
          m,
          [
            [0.009, y0],
            [0.0115, y0 + 0.004],
            [r, y0 + 0.01],
            [r, y0 + 0.014],
          ],
          32,
        );
        if (hi)
          this.emit((K) =>
            turned(
              K,
              m,
              [
                [r, y0 + 0.014],
                [r, y0 + 0.026],
              ],
              64,
              (a, y) => {
                const u = (a / TAU) * 16,
                  v = (y - y0) / ((TAU * r) / 16);
                const A = Math.abs(((u + v) % 1) - 0.5),
                  B = Math.abs(((((u - v) % 1) + 1) % 1) - 0.5);
                return 0.0007 * (1 - Math.min(A, B) * 2);
              },
              { step: (TAU * r) / 16 / 4, maxd: 0.0007 },
            ),
          );
        else
          this.L(
            m,
            [
              [r, y0 + 0.014],
              [r, y0 + 0.026],
            ],
            32,
          );
        this.L(
          m,
          [
            [r, y0 + 0.026],
            [r - 0.0008, y0 + 0.027],
            [r - 0.0008, y0 + 0.029],
            [r, y0 + 0.03],
            [r, y1 - 0.0015],
            [r - 0.0015, y1],
            [ri + 0.0012, y1],
            [ri, y1 - 0.0015],
          ],
          32,
        );
        this.m('gun');
        this.b.lathe(
          [
            [ri * 1.02, y1 - 0.0015],
            [ri * 1.02, yb],
            [0, yb],
          ],
          { n: 6, crease: 0.3 },
        );
        return this;
      }
      return this.L(m, prof, n, o);
    }
    screw(p, n, r = 0.003, m = 'steel') {
      if (!hi) return super.screw(p, n, r, m);
      if (Math.abs(n[0]) > 0.9 && Math.abs(p[0]) > 0.034 && seen(n[0] > 0 ? '+x' : '-x') <= 0)
        return super.screw(p, n, r, m);
      return this.on(p, n, () => {
        this.m(m);
        this.b.lathe(
          [
            [r * 1.3, -r * 0.2],
            [r * 1.3, r * 0.12],
            [r, r * 0.15],
            [r, r * 0.5],
            [r * 0.85, r * 0.65],
            [r * 0.5, r * 0.65],
          ],
          { n: 8, crease: 0.6 },
        );
        this.m(this.mats.black ? 'black' : m);
        this.b.lathe(
          [
            [r * 0.52, r * 0.65],
            [r * 0.5, r * 0.2],
            [0, r * 0.2],
          ],
          { n: 6, crease: 0.3 },
        );
      });
    }
    pipe(m, pts, r, bend = r * 3, n = 8) {
      this.m(m);
      this.b.tube(G.fillet(pts, bend, hi ? 6 : 4), r, { n: 8, smooth: false });
      return this;
    }
    disc(m, p, n, r, seg = 16, dome = 0) {
      if (m === 'lamp' || m === 'lampOff') {
        this.on(mad(p, n, -0.0005), n, () =>
          this.L(
            'anod',
            [
              [r * 1.25, 0],
              [r * 1.25, 0.0015],
              [r * 1.1, 0.0022],
              [r, 0.0022],
              [r, 0.0005],
            ],
            24,
          ),
        );
        return super.disc(m, p, n, r, 24, 0.0012);
      }
      return super.disc(m, p, n, r, Math.max(seg, 16), dome || r * 0.3);
    }
  };
}
/*                                      */
export function partMesh(M, p) {
  const S = M.mesh,
    map = new Map(),
    idx = new Uint32Array(p.count);
  let n = 0;
  for (let i = 0; i < p.count; i++) {
    const v = S.indices[p.start + i];
    let w = map.get(v);
    if (w === undefined) map.set(v, (w = n++));
    idx[i] = w;
  }
  const o = {
    positions: new Float32Array(n * 3),
    normals: new Float32Array(n * 3),
    uvs: new Float32Array(n * 2),
    edges: new Float32Array(n),
    ao: new Float32Array(n),
    indices: idx,
  };
  for (const [v, w] of map) {
    for (let c = 0; c < 3; c++) {
      o.positions[w * 3 + c] = S.positions[v * 3 + c];
      o.normals[w * 3 + c] = S.normals[v * 3 + c];
    }
    o.uvs[w * 2] = S.uvs[v * 2];
    o.uvs[w * 2 + 1] = S.uvs[v * 2 + 1];
    o.edges[w] = S.edges[v];
    o.ao[w] = S.ao[v];
  }
  return o;
}
/*                                                                                            */
export function attachLevels(base, levels, o = {}) {
  const c = o.inside || [0, 0, 0],
    empty = {
      positions: new Float32Array([...c, c[0] + 1e-4, c[1], c[2], c[0], c[1] + 1e-4, c[2]]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: new Float32Array(6),
      edges: new Float32Array(3).fill(100),
      ao: new Float32Array(3).fill(1),
      indices: new Uint32Array([0, 1, 2]),
    };
  o = { ...o };
  delete o.inside;
  const find = (M, name) => M.parts.find((p) => p.name === name);
  for (const p of base.parts) {
    const L = levels.map(([M, error]) => {
      const q = find(M, p.name);
      return { ...(q ? partMesh(M, q) : empty), error };
    });
    p.dense = { levels: L, far: 'base', team: 'owner', ...o };
  }
}
const codedPart = (B, q) => {
  for (let i = q.start; i < q.start + q.count; i += 3) if (B.uvs[B.indices[i] * 2] > 64) return true;
  return false;
};
const vkey = (P, i) =>
  Math.round(P[i * 3] * 2e4) + ',' + Math.round(P[i * 3 + 1] * 2e4) + ',' + Math.round(P[i * 3 + 2] * 2e4);
/*                                                        */
function owners(base) {
  const S = base.mesh,
    at = new Map();
  base.parts.forEach((p, k) => {
    for (let i = p.start; i < p.start + p.count; i++) {
      const key = vkey(S.positions, S.indices[i]);
      let l = at.get(key);
      if (!l) at.set(key, (l = []));
      if (!l.includes(k)) l.push(k);
    }
  });
  return at;
}
/*                                                                                      */
function ownerOf(b, v0, v1, at, want) {
  const votes = new Map();
  const st = Math.max(1, ((v1 - v0) / 40) | 0);
  for (let v = v0; v < v1; v += st) {
    const l = at.get(vkey(b.P, v));
    if (!l) continue;
    if (l.includes(want)) return want;
    for (const k of l) votes.set(k, (votes.get(k) || 0) + 1);
  }
  let best = -1,
    n = 0;
  for (const [k, c] of votes)
    if (c > n) {
      n = c;
      best = k;
    }
  return best;
}
const TOP = [
  'box',
  'cyl',
  'lathe',
  'loft',
  'screw',
  'pipe',
  'disc',
  'quad',
  'text',
  'decal',
  'post',
  'knob',
  'loop',
  'screws',
  'rod',
  'tube',
  'ring',
];
/*                                                */
function eachCall(k, fn) {
  let depth = 0;
  for (const name of TOP) {
    const f = k[name];
    if (typeof f !== 'function') continue;
    k[name] = function (...a) {
      if (depth) return f.apply(this, a);
      depth++;
      try {
        return fn(name, a, () => f.apply(this, a));
      } finally {
        depth--;
      }
    };
  }
}
/*                                                                                                                          */
export function studyTool(G, T, base) {
  const tip = base.sockets?.find((s) => s.name === 'tip'),
    grip = base.sockets?.find((s) => s.name === 'grip');
  const ext = tip ? +(tip.position[2] - 0.24).toFixed(4) : 0.14,
    round = grip ? near(grip.size, 0.018, 5e-4) : false;
  const lamp = base.parts.some((p) => p.name === 'gear-lamp');
  const run = (number, fn) => {
    const k = new G.Kit('t', 0, 1);
    if (fn) eachCall(k, (n, a, go) => fn(k, n, a, go));
    T.pgt(k, { ext, round, lamp, number });
    return k;
  };
  const blk = base.parts.find((p) => p.name === 'gear-black');
  let number = '8',
    probe = null;
  /*dfo*/ {
    const dk = [ext, round, lamp, base.mesh.indices.length].join();
    if (dk === '0.08,false,true,8508') return null;
  }
  /*/dfo*/ for (const d of ['8', '5', '3', '1', '2', '4', '6', '7', '9', '0']) {
    const m = run(d).build({ ao: false });
    probe ||= m;
    if (m.mesh.indices.length === base.mesh.indices.length) {
      number = d;
      probe = m;
      break;
    }
    if (!blk) break;
  }
  if (probe.mesh.indices.length !== base.mesh.indices.length) return null;
  const exact =
    probe.parts.length === base.parts.length &&
    probe.parts.every((p) => base.parts.some((q) => q.name === p.name && q.count === p.count));
  const at = exact ? null : owners(base),
    idx = new Map(base.parts.map((p, i) => [p.name, i]));
  const calls = [],
    role = {},
    wear = new Map();
  run(number, (k, n, a, go) => {
    const v0 = k.b.ID.length,
      p0 = k.b.parts.length,
      r = go(),
      v1 = k.b.ID.length,
      map = {};
    for (let i = p0; i < k.b.parts.length; i++) {
      const p = k.b.parts[i],
        e = k.b.parts[i + 1]?.v0 ?? v1;
      if (e <= p.v0 || map[p.name] !== undefined) continue;
      const want = idx.get('gear-' + p.name) ?? -1;
      map[p.name] = exact ? want : ownerOf(k.b, p.v0, e, at, want);
      if (map[p.name] >= 0 && !wear.has(p.name)) wear.set(p.name, map[p.name]);
    }
    calls.push(map);
    if (n === 'box' && is(a[2], 0.07, 0.06, 0.15)) role.body = a[0];
    if (n === 'loft' && !role.grip) role.grip = a[0];
    return r;
  });
  if (calls.some((m) => Object.values(m).some((v) => v < 0))) return null;
  return { ext, round, lamp, number, exact, calls, role, wear };
}
var buildTool__w;
export function buildTool(...a) {
  return (buildTool__w ||= __L1.cached('buildTool', buildTool__0))(...a);
}
function buildTool__0(G, T, base, q, opt = {}) {
  const st = opt.study || studyTool(G, T, base);
  if (!st) return null;
  const DK = denseToolKit(G, q, { ...opt, role: st.role }),
    k = new DK(base.name, 0, 7);
  let ci = 0;
  const alias = new Map();
  const nameOf = (i, m) => {
    if (st.exact) return m;
    const key = 'lh' + i;
    if (!alias.has(key)) {
      alias.set(key, i);
      k.mats[key] = k.mats[m];
    }
    return key;
  };
  if (!st.exact)
    eachCall(k, (n, a, go) => {
      const map = st.calls[ci++] || {},
        p0 = k.b.parts.length,
        r = go();
      for (let i = p0; i < k.b.parts.length; i++) {
        const p = k.b.parts[i],
          to = map[p.name] ?? st.wear.get(p.name) ?? Object.values(map)[0];
        if (to !== undefined) p.name = nameOf(to, p.name);
      }
      return r;
    });
  T.pgt(k, { ext: st.ext, round: st.round, lamp: st.lamp, number: st.number });
  const M = k.build({ ao: false });
  if (!st.exact)
    for (const p of M.parts) {
      const i = alias.get(p.gear ?? p.name.replace(/^gear-/, ''));
      if (i !== undefined) p.name = base.parts[i].name;
    }
  if (M.parts.some((p) => !base.parts.some((b) => b.name === p.name))) return null;
  const S = M.mesh,
    P = S.positions,
    N = S.normals,
    cav = k.K.cav,
    B = base.mesh;
  const ck = new Map();
  const key = (x, y, z, n) =>
    Math.round(x * 2e4) + ',' + Math.round(y * 2e4) + ',' + Math.round(z * 2e4) + ',' + Math.round(n * 50);
  for (let i = 0; i < cav.length; i += 7) ck.set(key(cav[i], cav[i + 1], cav[i + 2], cav[i + 6]), i);
  let coded = false;
  for (let i = 0; i < B.uvs.length; i += 2)
    if (B.uvs[i] > 64) {
      coded = true;
      break;
    }
  let all = null;
  const done = new Uint8Array(P.length / 3);
  for (const p of M.parts) {
    const src = base.parts.find((b) => b.name === p.name);
    const look = surfaceAO(B, B.indices.subarray(src.start, src.start + src.count), 0.015),
      hard = coded && codedPart(B, src);
    for (let i = p.start; i < p.start + p.count; i++) {
      const v = S.indices[i];
      if (done[v]) continue;
      done[v] = 1;
      const x = P[v * 3],
        y = P[v * 3 + 1],
        z = P[v * 3 + 2],
        nx = N[v * 3],
        ny = N[v * 3 + 1],
        nz = N[v * 3 + 2];
      let ao = look(x, y, z, nx, ny, nz);
      if (ao < 0) {
        all ||= surfaceAO(B, B.indices, 0.015);
        ao = all(x, y, z, nx, ny, nz);
        if (ao < 0) ao = 1;
      }
      const c = S.edges[v] > 70 && S.edges[v] < 90 ? ck.get(key(x, y, z, nx + 2 * ny + 4 * nz)) : undefined;
      if (c !== undefined) {
        ao *= cav[c + 3];
        if (hard && cav[c + 4]) {
          S.uvs[v * 2] = cav[c + 4];
          S.uvs[v * 2 + 1] = cav[c + 5];
        }
      }
      S.ao[v] = ao;
    }
  }
  return M;
}
async function gear() {
  try {
    const [G, T] = await Promise.all([import('../../gear/kit.js'), import('../../gear/tools.js')]);
    return G.Kit && T.pgt ? [G, T] : null;
  } catch {
    return null;
  }
}
export const study = async (base) => {
  const g = await gear();
  return g && studyTool(g[0], g[1], base);
};
const cache = new Map();
export async function apply(C, O, rep, H) {
  const items = C.items.filter((it) => isTool(it) && /-local/.test(it.model.name || ''));
  if (!items.length) return;
  const g = await gear();
  if (!g) return;
  const [G, T] = g;
  for (const it of items) {
    const V = H.viewsOf(C, it, 0.2);
    if (!V.views.length || (V.pixel > (O.maxPixel ?? 0.002) && !O.all)) continue;
    const t0 = performance.now(),
      orig = it.model,
      live = H.hasLod('core') && !O.inline;
    const sleeved = C.items.some((o) => o.model?.meta?.gear === 'close-socket');
    const sides = {};
    for (const [k, a, s] of [
      ['+x', 0, 1],
      ['-x', 0, -1],
      ['+y', 1, 1],
      ['-y', 1, -1],
      ['+z', 2, 1],
      ['-z', 2, -1],
    ])
      sides[k] = O.all || V.views.some((v) => norm(sub(v.pos, [0, 0.1, 0]))[a] * s > -0.05) ? 1 : 0;
    const ck = JSON.stringify([sleeved, sides, O.tone]);
    let per = cache.get(orig);
    if (!per) cache.set(orig, (per = new Map()));
    let e = per.get(ck);
    if (!e) {
      const study = studyTool(G, T, orig);
      e = { study };
      if (study) {
        const dark = O.tone === false ? null : darken(orig, study, O.tone || HOUSING);
        e.dark = !!dark;
        e.base = H.clean({ ...orig, name: orig.name + '-lh', parts: dark || orig.parts.map((p) => ({ ...p })) });
        tidy(e.base.parts);
        if (H.tagged && O.form !== false && live) e.base.meta = H.tagged(orig, 'tool');
        e.opt = { sleeved, study, seen: (k) => sides[k] ?? 1 };
        e.m0 = buildTool(G, T, e.base, 1, e.opt);
      }
      per.set(ck, e);
    }
    const m0 = e.m0,
      base = e.base;
    if (!m0) {
      rep.tool = { skipped: 'unknown tool' };
      continue;
    }
    installShade(O.shade || {});
    const dress = (M, isClay, name) =>
      H.clean({
        ...base,
        name,
        mesh: isClay ? { ...M.mesh, ao: new Float32Array(M.mesh.ao.length).fill(1) } : M.mesh,
        bounds: bounds(M.mesh.positions),
        triangles: M.mesh.indices.length / 3,
        parts: M.parts.map((p) => {
          const b = base.parts.find((q) => q.name === p.name) || p;
          const o = { ...b, id: p.id, start: p.start, count: p.count, bounds: p.bounds };
          delete o.dense;
          return isClay ? clay(o) : o;
        }),
      });
    if (O.proof) {
      const v = String(O.proof);
      it.model = C._model(dress(/^old/.test(v) ? base : m0, /clay/.test(v), 'lh-tool-' + v), it.id, it.o);
    } else if (live) {
      if (!e.on && H.wantsMid(V, O)) e.m1 ||= buildTool(G, T, base, 0.6, e.opt) || m0;
      if (!e.on) {
        attachLevels(
          base,
          e.m1
            ? [
                [m0, 0],
                [e.m1, 0.0022],
              ]
            : [[m0, 0]],
          {
            inside: [0, 0.125, 0],
            farError: e.m1 ? 0.0045 : 0.008,
            group: 'lodhard-tool',
            shadow: O.shadow || 'same',
            keepSmall: true,
            bias: O.bias ?? 0.8,
          },
        );
        e.on = true;
      }
      it.model = C._model(base, it.id, it.o);
    } else it.model = C._model((e.inline ||= dress(m0, false, base.name + '-dense')), it.id, it.o);
    dressed.add(it);
    rep.tool = {
      base: base.mesh.indices.length / 3,
      dense: m0.mesh.indices.length / 3,
      mid: e.m1 ? e.m1.mesh.indices.length / 3 : undefined,
      live,
      darkened: e.dark,
      pixel: +V.pixel.toFixed(5),
      ms: Math.round(performance.now() - t0),
    };
  }
  for (const it of C.items) {
    const base = it.model;
    if (!base || Array.isArray(base) || base.meta?.gear !== 'close-socket') continue;
    const V = H.viewsOf(C, it, 0.2);
    if (!V.views.length || (V.pixel > (O.maxPixel ?? 0.002) && !O.all)) continue;
    const m0 = denseSleeve(G, base);
    if (!m0) continue;
    const v = String(O.proof || ''),
      isClay = /clay/.test(v),
      M = /^old/.test(v) ? base : m0;
    if (!v && H.hasLod('core') && !O.inline)
      attachLevels(base, [[m0, 0]], { farError: 0.003, group: 'lodhard-sleeve', shadow: 'base', bias: O.bias ?? 0.8 });
    else
      it.model = C._model(
        H.clean({
          ...base,
          name: base.name + '-dense' + v,
          mesh: M.mesh,
          triangles: M.mesh.indices.length / 3,
          parts: M.parts.map((p) => {
            const o = {
              ...(base.parts.find((q) => q.name === p.name) || p),
              id: p.id,
              start: p.start,
              count: p.count,
              bounds: p.bounds,
            };
            delete o.dense;
            return isClay ? clay(o) : o;
          }),
        }),
        it.id,
        it.o,
      );
    rep.sleeve = { base: base.mesh.indices.length / 3, dense: m0.mesh.indices.length / 3 };
  }
}
/*                                                                                        */
function denseSleeve(G, base) {
  const st = base.parts.find((p) => p.name !== 'gear-black' && p.name !== 'gear-yellow');
  if (!st || base.parts.length !== 3) return null;
  const mt = st.gear || st.name.replace(/^gear-/, '');
  if (!new G.Kit('t', 0, 7).mats?.[mt]) return null;
  const z0 = st.bounds.min[2],
    z1 = st.bounds.max[2] - 0.038;
  if (Math.abs(z0 - 0.205) > 1e-3) return null;
  const make = (dense) => {
    const k = new (dense ? denseToolKit(G, 1) : G.Kit)(base.name, 0, 7);
    k.on(
      [0, 0, 0],
      [0, 0, 1],
      () => {
        if (!dense) {
          k.cyl(mt, 0.0105, z0, z1 + 0.004, 12, 0.001);
          k.cyl(mt, 0.0155, z1 + 0.006, z1 + 0.038, 6, 0.001);
        } else {
          k.L(
            mt,
            [
              [0, z0],
              [0.0098, z0],
              [0.0105, z0 + 0.001],
              [0.0105, z0 + 0.004],
              [0.0097, z0 + 0.0048],
              [0.0097, z0 + 0.0062],
              [0.0105, z0 + 0.007],
              [0.0105, z1 - 0.004],
              [0.0097, z1 - 0.0032],
              [0.0097, z1 - 0.0018],
              [0.0105, z1 - 0.001],
              [0.0105, z1 + 0.004],
              [0.012, z1 + 0.006],
            ],
            32,
          );
          const ring = (y, s) => {
            const out = [];
            for (let i = 0; i < 6; i++)
              for (const o of [-0.07, 0, 0.07]) {
                const a = (i / 6) * TAU + o,
                  rr = 0.0155 * s * (o ? Math.cos(Math.PI / 6) / Math.cos(Math.PI / 6 - Math.abs(o)) : 0.975);
                out.push([rr * Math.cos(a), y, -rr * Math.sin(a)]);
              }
            return out;
          };
          k.m(mt);
          k.b.loft([ring(z1 + 0.006, 0.9), ring(z1 + 0.0075, 1), ring(z1 + 0.0365, 1), ring(z1 + 0.038, 0.9)], {
            crease: 0.6,
          });
        }
        k.box('black', [0.0095, (z0 + z1) / 2, 0], [0.006, z1 - z0 - 0.008, 0.009], 0);
        k.box('yellow', [-0.0095, (z0 + z1) / 2, 0], [0.006, z1 - z0 - 0.008, 0.009], 0);
        k.box('black', [0.0135, z1 + 0.022, 0], [0.005, 0.024, 0.012], 0);
        k.box('yellow', [-0.0135, z1 + 0.022, 0], [0.005, 0.024, 0.012], 0);
      },
      [0, -1, 0],
    );
    return k.build({ ao: false });
  };
  const same = make(false);
  if (same.mesh.indices.length !== base.mesh.indices.length) return null;
  const M = make(true);
  for (let i = 0; i < 3; i++)
    if (
      Math.abs(M.bounds.min[i] - base.bounds.min[i]) > 0.0015 ||
      Math.abs(M.bounds.max[i] - base.bounds.max[i]) > 0.0015
    )
      return null;
  return M;
}
/*leanmem*/ (globalThis.__leanMem ||= []).push([
  'tool',
  () => {
    cache.clear();
  },
]);
