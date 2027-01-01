import {
  TAU,
  PI,
  sub,
  madd,
  dot,
  cross,
  norm,
  lerp,
  clamp,
  sstep,
  Y,
  xp,
  xd,
  frameZ,
  rng,
  spline,
  noise3,
} from './geo.js';
import * as E from './equip-kit.js';
import * as FS from '../l2/feat-soft.js';
import * as C from './l2-cloth.js';
import * as TP from './l2-cloth-top.js';
const plan = (S, two, k = 1, T) => {
  const e1 = S.px * (S.late ? 1.25 : 1.5) * k;
  if (T) {
    const e2 = Math.max(T.film * 0.8, T.err * 1.6);
    return [Math.max(e1, e2 * 1.3), e2, T.err];
  }
  return two ? [e1, Math.min(e1 * 0.8, S.px * 0.75)] : [e1];
};
function vessel(g, br, L, shell, cover, lv, seeds, build) {
  return C.piece(g, 'vessel', build, (K) => {
    if (!/quilt/.test(g.remap?.[cover] || cover)) return null;
    const c = xp(K.m, [0, L / 2, 0]),
      S = C.sight(c, L / 2);
    if (S.d > 1e8) return null;
    const hero = lv > 2,
      two = hero || S.hero < 1e8,
      T = hero ? TP.top(c, L / 2) : null;
    Object.assign(K, { br, L, shell, cover, lv, seeds: seeds.slice(), S, T });
    const error = hero ? [0.009, 0.0028, ...(T ? [T.err] : [])] : plan(S, two, 1, T),
      seen = TAU * (br + 0.012) * (L - br * 1.4) * 0.85,
      mesh = (st) => (2 * seen) / (st * st),
      tris = hero ? [mesh(0.0125) + 1e4, mesh(0.01) + 16e3, ...(T ? [mesh(0.005) * 0.9 + 25e3] : [])] : void 0;
    return { error, tris, top: !!T, fine: (h, l, K2) => vessel2(h, l, K2) };
  });
}
function vessel2(h, level, K) {
  const { br, L, shell, cover, lv, seeds } = K,
    { rc, circ, len2, v0, eh, y0, y1, bands, sd, hero, two, disp } = K.ctx,
    fine = level > 1,
    hi = level > 2,
    sid = FS.seedId(seeds[1]),
    R = rng(sid + 99),
    STR = C.STR,
    tagU = circ / 4,
    tagV = L / 2 - y0,
    tagW = 0.2,
    tagH = tagW / 3,
    su = (0.62 / TAU) * circ,
    at = { kind: 10, ex: 0, sid, ext: [circ, eh] },
    vary = (1 + 0.25 * (STR - 1)) * R.r(0.95, 1.1),
    depth = (hero ? 0.026 : 0.028) * vary,
    mid = hero ? 0.5 : 0.6,
    shadeD = (hero ? 0.04 : two ? 0.062 : 0.048) * vary,
    pkD = 0.003 * STR,
    pkS = (hi ? 0.006 : 0.008) * STR,
    pitch = R.r(0.08, 0.1),
    reach = R.r(0.07, 0.09),
    gA = 0.004 * STR,
    step = hi ? 0.01 : fine ? (hero ? 0.01 : 0.0125) : hero ? 0.0125 : 0.025,
    pkW = Math.max(0.006, (hi ? 0 : step) * 0.8),
    pkOn = step <= 0.0125,
    puff = C.puffer(at),
    lace = lv > 1 || fine,
    vis = Array.from({ length: 32 }, (_, i) => {
      const a = ((i + 0.5) / 32) * TAU,
        n = [Math.cos(a), 0, Math.sin(a)];
      return C.facing(xp(K.m, [n[0] * rc, L / 2, n[2] * rc]), xd(K.m, n));
    });
  let seenU = (u) => {
    const i = Math.floor((u / circ) * 32) & 31;
    return Math.max(vis[i], vis[(i + 1) & 31], vis[(i + 31) & 31]) > -0.25;
  };
  if (hi || (hero && K.T)) {
    const eye = K.T.eye,
      c = xp(K.m, [0, L / 2, 0]),
      toEye = norm(sub(eye, c)),
      sv = Array.from({ length: 64 }, (_, i) => {
        const a = ((i + 0.5) / 64) * TAU;
        return dot(xd(K.m, [Math.cos(a), 0, Math.sin(a)]), toEye) > (hi ? -0.1 : -0.4);
      });
    seenU = (u) => sv[Math.floor((u / circ) * 64) & 63];
  }
  const O = { r: 0, s: 0, ao: 1, f: 0 },
    split = hi,
    field = (u, v) => {
      const y = y0 + v,
        a = (u / circ) * TAU;
      let db = 1,
        bi = 0;
      for (let k = 0; k < 2; k++) {
        const t = Math.abs(y - bands[k]);
        t < db && ((db = t), (bi = k * 2 + (y > bands[k] ? 1 : 0)));
      }
      const edge = Math.min(v, len2 - v),
        de = db - 0.026,
        under =
          1 - sstep(0.004, 0.04, Math.max(Math.abs(v - tagV) - tagW / 2 - 0.01, Math.abs(u - tagU) - tagH / 2 - 0.01)),
        dc = Math.abs(u - su),
        clo = lace ? 1 - sstep(0.02, 0.05, dc) : 0,
        free = sstep(0, 0.035, de) * sstep(0.022, 0.06, edge) * (1 - under) * (1 - clo),
        nz = free > 0 ? noise3(Math.cos(a) * 3 + sd, y * 6, Math.sin(a) * 3) : 0;
      let gw = C.gather(u, de, pitch, reach, sid + bi * 17, step);
      ((gw += C.gather(u, edge - 0.022, 0.09, 0.06, sid + (v < len2 / 2 ? 300 : 400), step) * 0.5),
        (gw *= (1 - under) * (1 - clo) * sstep(0, 0.01, de) * sstep(0.02, 0.03, edge)));
      const cinch = 1 - sstep(0.02, 0.07, db),
        hem = sstep(0, 0.05, edge),
        base = -0.003 + 0.003 * Math.max(under, clo) - cinch * 0.004 * (1 - under) - (1 - hem) * 0.006,
        pk = !split && pkOn && free > 0 ? C.pinch(u, v + v0, sid, pkW) * free : 0,
        dm = puff(u, v + v0),
        rest = nz * 0.003 * free + gw * gA,
        r0 = () => disp(u, v).r - rc;
      let r = base + (dm - mid) * depth * free + pk * pkD + rest * 0.8;
      const lo = lerp(-0.01, -0.02, sstep(0.03, 0.045, edge));
      if (
        (r < lo + 0.004 && (r = lo + 0.004 - 0.004 * Math.tanh((lo + 0.004 - r) / 0.004)),
        r > 0.012 && (r = 0.012 + 0.004 * Math.tanh((r - 0.012) / 0.004)),
        de < 0.01 && (r = Math.min(r, Math.max(r0(), -0.002 + Math.max(0, de)))),
        under > 0)
      )
        r = Math.min(r, Math.max(r0(), (1 - under) * 0.012 - 5e-4));
      else if (r > 0.004) {
        const lim =
          0.004 + Math.max(0, Math.max(Math.abs(v - tagV) - tagW / 2, Math.abs(u - tagU) - tagH / 2) - 0.01) * 0.4;
        r > lim && (r = Math.min(r, Math.max(r0(), lim)));
      }
      return (
        (O.r = r),
        (O.s = base + (dm - mid) * shadeD * free + pk * pkS + rest * 1.2),
        (O.f = free),
        (O.ao =
          (two || hero
            ? 1 - (1 - Math.min(1, dm)) * 0.35 * free - 0.25 * Math.exp(-((Math.max(0, db - 0.018) / 0.03) ** 2))
            : 1) *
          (1 -
            0.15 * Math.exp(-C.seamD(u, v + v0) / 0.012) * free -
            0.1 * clamp(-pk) -
            0.1 * clamp(-gw) -
            0.15 * (1 - sstep(0, 0.015, de)))),
        O
      );
    },
    radial = (i, p) => norm([p[0], 0, p[2]]),
    sleeve = () => {
      let U = C.stations(circ, step, [], 0, !0);
      hi || (U = U.filter((u, i) => i === 0 || i === U.length - 1 || seenU(u) || i % 6 === 0));
      const ex = [];
      for (const b of bands) for (const t of [-0.028, 0.028, -0.036, 0.036]) ex.push(b - y0 + t);
      let V = C.stations(len2, step, fine || hero ? [] : ex, v0, !0),
        n = U.length * V.length,
        B = new Float32Array(n * 3),
        N = new Float32Array(n * 3),
        D = new Float32Array(n),
        S = new Float32Array(n),
        A = new Float32Array(n),
        M2 = new Float32Array(n);
      for (let j = 0, k = 0; j < V.length; j++)
        for (let i = 0; i < U.length; i++, k++) {
          const q = field(U[i], V[j]);
          ((D[k] = q.r), (S[k] = q.s), (A[k] = q.ao), (M2[k] = q.f));
        }
      if (hi) {
        const cw = U.length,
          ch = V.length;
        let U2 = C.stations(circ, 0.005, [], 0, !0);
        const skip = Math.round(0.02 / 0.005);
        U2 = U2.filter((u, i) => i === 0 || i === U2.length - 1 || seenU(u) || i % skip === 0);
        const V2 = C.stations(len2, 0.005, [], v0, !0),
          su2 = TP.sampler(U, U2),
          sv2 = TP.sampler(V, V2),
          P0 = new Float32Array(n);
        for (let j = 0, k = 0; j < ch; j++)
          for (let i = 0; i < cw; i++, k++) ((P0[k] = (puff(U[i], V[j] + v0) - mid) * M2[k]), (S[k] -= P0[k] * shadeD));
        [D, S, A, M2] = [D, S, A, M2].map((x) => TP.upsample(x, cw, ch, su2, sv2));
        const P1 = TP.upsample(P0, cw, ch, su2, sv2);
        ((U = U2), (V = V2), (n = U.length * V.length), (B = new Float32Array(n * 3)), (N = new Float32Array(n * 3)));
        for (let j = 0, k = 0; j < V.length; j++)
          for (let i = 0; i < U.length; i++, k++) {
            const m = M2[k];
            if (m < 0.02) {
              S[k] += P1[k] * shadeD;
              continue;
            }
            const vv = V[j] + v0,
              dm = (puff(U[i], vv) - mid) * m,
              pk = C.pinch(U[i], vv, sid, pkW) * m;
            ((D[k] += (dm - P1[k]) * depth * 0.8 + pk * pkD),
              (S[k] += dm * shadeD + pk * pkS),
              (A[k] *= 1 - 0.1 * clamp(-pk)));
          }
      }
      for (let i = 0; i < U.length; i++) {
        const a = (U[i] / circ) * TAU,
          c = Math.cos(a),
          s = Math.sin(a);
        for (let j = 0, k = i * 3; j < V.length; j++, k += U.length * 3)
          ((B[k] = rc * c), (B[k + 1] = y0 + V[j]), (B[k + 2] = rc * s), (N[k] = c), (N[k + 2] = s));
      }
      (C.sheet(h, cover, U, V, B, N, D, S, A, null, {
        ew: circ,
        eh,
        v0,
        flip: !0,
        wrap: !0,
        seed: seeds[1],
        gain: 1,
        quilt: !0,
      }),
        trim());
    },
    bind = (h.remap?.[cover] || cover) === 'quiltD' ? 'webG' : 'web',
    bindS = E.sewn(h, bind),
    trim = () => {
      const n = hi ? 192 : fine ? 112 : hero ? 96 : 64;
      for (const [v, s] of [
        [0, 1],
        [len2, -1],
      ]) {
        let sec = fine
          ? [
              [-0.004, -0.011],
              [-0.0045, -0.006],
              [-0.002, -0.001],
              [0.003, 0.0025],
              [0.012, 0.0035],
              [0.019, 0.0032],
              [0.021, 0.0022],
              [0.023, 0.003],
              [0.025, 0.0015],
              [0.026, -0.003],
            ]
          : [
              [-0.004, -0.01],
              [-0.003, -0.002],
              [0.003, 0.003],
              [0.022, 0.003],
              [0.026, -0.003],
            ];
        if (hi) {
          sec = [];
          for (let i = 0; i <= 7; i++) {
            const a = lerp(-PI * 0.75, PI * 0.5, i / 7);
            sec.push([0.004 - Math.cos(a) * 0.0085, -0.004 + Math.sin(a) * 0.0075]);
          }
          sec.push(
            [0.009, 0.0038],
            [0.011, 0.0028],
            [0.013, 0.004],
            [0.017, 0.004],
            [0.019, 0.0028],
            [0.021, 0.0037],
            [0.025, 0.003],
            [0.0265, -0.003],
          );
        }
        h.use(bindS, circ, 0.03, 0.3 + s * 0.1);
        const base = h.nv,
          W = sec.length,
          hemR = field(0.5, v + s * 0.012).r;
        for (let i = 0; i <= n; i++) {
          const u = (i / n) * circ,
            a = (u / circ) * TAU,
            c = Math.cos(a),
            sn = Math.sin(a),
            r0 = rc + hemR;
          sec.forEach(([dv, dr], k) => {
            const A1 = sec[Math.max(0, k - 1)],
              B1 = sec[Math.min(W - 1, k + 1)],
              tv = B1[0] - A1[0],
              tr = B1[1] - A1[1],
              l = Math.hypot(tv, tr) || 1,
              nr2 = tv / l,
              ny = (-tr / l) * s,
              rr = r0 + dr;
            ((h.ao = k === 0 || k === W - 1 ? 0.7 : (hi ? k === 9 || k === 12 : k === 6 && fine) ? 0.85 : 1),
              h.v(rr * c, y0 + v + s * dv, rr * sn, nr2 * c, ny, nr2 * sn, u, (0.03 * k) / (W - 1), -sn, 0, c));
          });
        }
        h.ao = 1;
        for (let i = 0; i < n; i++)
          for (let k = 0; k < W - 1; k++) {
            const q = base + i * W + k;
            s > 0 ? h.quad(q, q + 1, q + W + 1, q + W) : h.quad(q, q + W, q + W + 1, q + 1);
          }
      }
      if (!lace) return;
      const m = Math.ceil(len2 / (hi ? 0.01 : fine ? 0.015 : 0.03)),
        va = 0.024,
        vb = len2 - 0.024,
        nr = Math.ceil(len2 / 0.005),
        RT = Float32Array.from({ length: nr + 2 }, (_, i) => field(su, Math.min(len2, i * 0.005)).r),
        at2 = (du, v, l) => {
          const a = ((su + du) / circ) * TAU,
            x = clamp(v / 0.005, 0, nr),
            i = x | 0,
            r = rc + lerp(RT[i], RT[i + 1], x - i) + l;
          return [r * Math.cos(a), y0 + v, r * Math.sin(a)];
        },
        st = 0.03,
        gw = 0.011,
        ok = (v) => v < len2 - 0.035 && !bands.some((b) => Math.abs(y0 + v - b) < 0.032);
      for (const s of [-1, 1]) {
        let cols = fine
          ? [
              [0.0015, 0],
              [0.002, 0.0035],
              [0.004, 0.005],
              [0.011, 0.0048],
              [0.017, 0.0045],
              [0.021, 0.002],
              [0.023, -0.002],
            ]
          : [
              [0.0015, 0],
              [0.003, 0.0048],
              [0.017, 0.0045],
              [0.022, -0.002],
            ];
        const cc = s > 0 ? cols : cols.slice().reverse();
        (h.grid(
          cover,
          cc.length - 1,
          m,
          (i, j) => {
            const v = lerp(va, vb, j / m),
              [du, l] = cc[i],
              ph = (v - 0.04) / st,
              pull = Math.exp(-((((ph - Math.round(ph)) * st) / 0.006) ** 2)) * (Math.abs(du - gw) < 0.004 ? 0.001 : 0);
            return [...at2(s * du, v, l - pull), su + s * du, v + v0, l <= 0 ? 0.6 : 0.92];
          },
          { ew: circ, eh, flip: !0, seed: seeds[1] },
        ),
          C.cord(
            h,
            bind,
            C.lin(va, vb, m).map((v) => at2(s * 0.0185, v, 0.0042)),
            0.0022,
            hi ? 8 : fine ? 6 : 5,
            { seed: 0.3 },
          ));
      }
      if (
        (h.grid(
          'dark',
          1,
          m,
          (i, j) => {
            const v = lerp(va, vb, j / m);
            return [...at2((i - 0.5) * 0.005, v, 0.001), i * 0.005, v];
          },
          { flip: !0, seed: 0.5 },
        ),
        !(hero || fine))
      ) {
        const lm2 = E.cord(h),
          Qp = [];
        let k = 0;
        for (let v = 0.04; v < len2 - 0.035; v += st * 1.5, k++) Qp.push(at2((k % 2 ? 1 : -1) * gw, v, 0.0065));
        C.cord(h, lm2, Qp, 0.0022, 4);
        return;
      }
      const lm = E.cord(h),
        cr = hi ? 0.0016 : fine ? 0.0014 : 0.0016,
        rope = (Qp, up) =>
          hi ? TP.twisted(h, lm, Qp, cr, { up, sides: 6 }) : C.cord(h, lm, Qp, cr, fine ? 6 : 5, { up }),
        pass = (s, v, over2) => {
          const Qp = [],
            k = hi ? 10 : fine ? 7 : 5;
          for (let i = 0; i <= k; i++) {
            const t = i / k,
              bow = Math.sin(t * PI);
            Qp.push(
              at2(
                lerp(s, -s, t) * gw,
                v + st * t,
                0.0045 + 0.0032 * Math.sqrt(bow) + (over2 ? 0.0026 : -4e-4) * bow ** 4,
              ),
            );
          }
          rope(Qp, radial(0, Qp[k >> 1]));
        };
      let last = null;
      const knot = (v) => {
        const c = at2(0, v, 0.008),
          nn = radial(0, c),
          t = cross(Y, nn);
        for (const s of [-1, 1])
          rope(
            spline(
              [
                at2(s * gw, v, 0.006),
                madd(madd(c, t, s * 0.005), Y, 0.002 * s),
                madd(c, nn, 0.0015),
                madd(madd(c, t, -s * 0.004), Y, -0.003 * s),
                madd(madd(madd(c, t, -s * 0.012), Y, -0.012 - s * 0.004), nn, -0.001),
              ],
              hi ? 3 : 2,
            ),
          );
        fine &&
          C.cord(
            h,
            lm,
            C.lin(0, 1, 6).map((q) => madd(c, t, (q - 0.5) * 0.007)),
            (q) => 0.002 + 0.0015 * Math.sin(q * PI),
            8,
          );
      };
      for (let v = 0.04; v < len2 - 0.035; v += st) {
        if (!ok(v)) {
          (last !== null && fine && knot(last), (last = null));
          continue;
        }
        (last === null && fine && knot(v), (last = v));
        for (const s of [-1, 1]) {
          const q = at2(s * gw, v, 0.0042);
          h.at(frameZ(radial(0, q), Y, q), () => {
            (E.rev(
              h,
              'anod',
              fine
                ? [
                    [0.0046, -0.001],
                    [0.0046, 4e-4],
                    [0.0042, 0.0011],
                    [0.0034, 0.0014],
                    [0.0026, 0.0012],
                    [0.0021, 6e-4],
                    [0.002, -5e-4],
                  ]
                : [
                    [0.0044, 0],
                    [0.0036, 0.0013],
                    [0.002, 4e-4],
                  ],
              hi ? 14 : fine ? 10 : 8,
              0,
              0,
              0,
              { crease: 1.2, seed: 0.4 },
            ),
              E.rev(
                h,
                'dark',
                [
                  [0.0022, 3e-4],
                  [0, 3e-4],
                ],
                8,
                0,
                0,
                0,
                { seed: 0.4 },
              ));
          });
        }
        ok(v + st) && (pass(1, v, !0), pass(-1, v, !1));
      }
      last !== null && fine && knot(last);
    },
    rel = K.segs.find((s) => s.k === 'relief');
  (C.keep(h, K, K.i0, rel.i0), sleeve(), C.keep(h, K, K.ctx.i1, K.i0 + K.idx.length));
  for (const [y, s] of [
    [y0, 1],
    [y1, -1],
  ])
    h.lathe(
      cover,
      s > 0
        ? [
            [br - 0.002, y - 0.004],
            [rc - 0.01, y],
          ]
        : [
            [rc - 0.01, y],
            [br - 0.002, y + 0.004],
          ],
      48,
      { exact: !0, seed: seeds[1] },
    );
}
const over = C.noteOver;
export { over, vessel };
