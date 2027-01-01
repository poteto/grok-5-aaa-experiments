import {
  MAT,
  TAU,
  clamp,
  mix,
  lathe,
  sweep,
  circ,
  rect,
  ball,
  box,
  simplify,
  add,
  sub,
  mul,
  lerp3,
  len,
} from './mesh.js';

const sec = (w, lv) =>
  lv === 0 ? circ(8, w / 2) : lv === 1 ? circ(6, w / 2) : lv === 2 ? rect(w * 0.82, w * 0.82) : circ(3, w / 2);

function bollard(g, lv, e, x, y, z, h, r, k) {
  const s = 1 + 0.25 * k,
    H = h * (1 + 0.12 * k);
  const q = (a, b, ao = 1, keep) => [a * r * s, y + b * H, { ao, k: 0.8 + 0.4 * b, keep }];
  let P = [
    q(1.8, -0.1, 0.6),
    q(1.8, 0.08, 0.8, 1),
    q(1.5, 0.14, 0.9),
    q(1.15, 0.2, 0.8),
    q(1.0, 0.4, 0.9),
    q(0.95, 0.62, 0.85, 1),
    q(1.1, 0.72, 0.7),
    q(1.5, 0.8, 0.8),
    q(1.55, 0.92, 1, 1),
    q(1.35, 1.02),
    q(0.8, 1.1),
    q(0.01, 1.13),
  ];
  if (lv) P = simplify(P, [0, 0.02, 0.05, 0.1][lv], (p) => p[2].keep && lv < 3);
  const seg = [clamp(Math.round((TAU * r * 1.5) / (e * 0.7)), 12, 24), 10, 7, 5][lv];
  lathe(g, x, z, P, seg, { crease: 0.7 });
  if (lv === 0)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4,
        c = Math.cos(a),
        sn = Math.sin(a),
        F = (u, v, w) => [x + sn * u + c * w, y + v, z - c * u + sn * w];
      box(g, F, -0.03, 0.08 * H, r * s * 0.9, 0.03, 0.32 * H, r * s * 1.4, 4 | 16, { ao: 0.8 });
    }
}

export function buildFittings(E) {
  const { ctx, P, piece, marks } = E;
  const fits = ctx.extra.invLanternFit || [];
  const meshOf = new Map(ctx.meshes(/^(works|annex)-iron$/).map((m) => [m.geo, m]));
  const attrOf = (m, i0, i1) => {
    const g = m.geo;
    for (let i = i0; i < i1; i += 3) {
      const v = g.idx[i];
      if ((g.b[v * 32 + 24] & 31) === MAT.IRON) return ctx.vertAttr(m, v);
    }
    return { mat: MAT.IRON, seed: 0.5, wear: 0.6, tint: [1.1, 1.05, 1] };
  };
  const emit = (name, m, i0, i1, c, r, n, make, free) => {
    if (i1 <= i0 || name === 'ring' || name === 'fence') return;
    const A = attrOf(m, i0, i1);
    piece({ name, c, r, n, hide: [{ mesh: m, i0, i1 }], axis: null, free, samples: 80 }, (g, lv, e, fp) => {
      g.mat_(MAT.IRON, { seed: A.seed, wear: A.wear * 0.8, tint: A.tint });
      const minW = clamp(fp * 1.3, 0.06, 0.14) * (0.7 + 0.3 * P.k);
      make(g, lv, e, minW, fp);
    });
  };
  for (const F of fits) {
    const m = meshOf.get(F.geo);
    if (!m) continue;
    const A = F.args;
    if (F.key === 'bollard') {
      const [x, y, z, h = 0.62, r = 0.17] = A;
      emit('bollard', m, F.i0, F.i1, [x, y + h / 2, z], 0.6, null, (g, lv, e) => bollard(g, lv, e, x, y, z, h, r, P.k));
    } else if (F.key === 'wallRing') {
      const [p, nx, nz, r = 0.17, lean = 0.15] = A;
      emit('ring', m, F.i0, F.i1, p, 0.5, [nx, 0, nz], (g, lv, e, w) => {
        const R = r * (1 + 0.5 * P.k),
          X = [nz, 0, -nx],
          at = (a, d, o) => [p[0] + X[0] * a + nx * (o + d * lean), p[1] - d, p[2] + X[2] * a + nz * (o + d * lean)];
        const Fr = (u, v, o) => at(u, -v, o);
        box(g, Fr, -0.16, -0.16, -0.05, 0.16, 0.16, 0.08, 16);
        const n = [16, 10, 6, 5][lv],
          ring = [];
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * TAU;
          ring.push(at(Math.sin(a) * R, 0.06 + R - Math.cos(a) * R, 0.1));
        }
        sweep(g, ring, sec(Math.max(0.08, w * 0.8), Math.min(3, lv + 1)), { out: [nx, 0, nz] });
      });
    } else if (F.key === 'deckRing') {
      const [x, y, z, yaw, r = 0.16] = A;
      emit('ring', m, F.i0, F.i1, [x, y, z], 0.5, null, (g, lv, e, w) => {
        const R = r * (1 + 0.5 * P.k),
          n = [16, 10, 6, 5][lv],
          ring = [];
        for (let i = 0; i <= n; i++) {
          const a = yaw + (i / n) * TAU;
          ring.push([x + Math.cos(a) * R, y + 0.05, z + Math.sin(a) * R]);
        }
        sweep(g, ring, sec(Math.max(0.08, w * 0.8), Math.min(3, lv + 1)), { out: [0, 1, 0] });
        box(g, (u, v, o) => [x + u, y + v, z + o], -0.1, -0.03, -0.1, 0.1, 0.14, 0.1, 4);
      });
    } else if (F.key === 'ladder') {
      const [face, nx, nz, y0, y1, w0 = 0.46] = A;
      const X = [nz, -nx],
        at = (a, y, o) => {
          const f = face(Math.min(y, y1));
          return [f[0] + X[0] * a + nx * o, y, f[1] + X[1] * a + nz * o];
        };
      emit(
        'ladder',
        m,
        F.i0,
        F.i1,
        at(0, (y0 + y1) / 2, 0.2),
        (y1 - y0) / 2 + 1,
        null,
        (g, lv, e, w, fp) => {
          const W = w0 * (1 + 0.35 * P.k),
            st = 0.2,
            sw = Math.max(0.09, w * 0.85);
          for (const s of [-1, 1]) {
            const pts = [at((s * W) / 2, y0, st), at((s * W) / 2, y1 + 0.7, st)],
              na = [6, 4, 2, 2][lv];
            for (let i = 1; i <= na; i++) {
              const a = (i / na) * Math.PI;
              pts.push(at((s * W) / 2, y1 + 0.7 + Math.sin(a) * 0.3, st - 0.27 + Math.cos(a) * 0.27));
            }
            pts.push(at((s * W) / 2, y1 - 0.05, st - 0.54));
            sweep(g, pts, rect(sw, sw * 1.2, lv ? 0 : sw * 0.2), { out: [nx, 0, nz], caps: lv === 0 });
          }
          const span = y1 - y0 - 0.1,
            n0 = Math.max(2, Math.round(span / Math.max(0.3, fp * 5))),
            nr = Math.max(1, Math.round(n0 / [1, 1, 2, 3][lv])),
            rw = (Math.max(0.06, w * 0.65) * n0) / nr;
          for (let k = 0; k < nr; k++) {
            const y = y0 + 0.05 + ((k + 0.5) / nr) * span;
            sweep(g, [at(-W / 2, y, st), at(W / 2, y, st)], lv ? rect(rw, rw) : sec(rw, 1), { out: [nx, 0, nz] });
          }
        },
        true,
      );
    } else if (F.key === 'rail') {
      const [pts, h] = A;
      const c = mul(
          pts.reduce((s, p) => add(s, p), [0, 0, 0]),
          1 / pts.length,
        ),
        r = Math.max(...pts.map((p) => len(sub(p, c)))) + 1;
      emit(
        'fence',
        m,
        F.i0,
        F.i1,
        [c[0], c[1] + h / 2, c[2]],
        r,
        null,
        (g, lv, e, w) => {
          const rw = Math.max(0.1, w * 1.1),
            pw = Math.max(0.13, w * 1.3);
          const path = lv >= 2 && pts.length > 6 ? pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1) : pts;
          const wk = lv === 1 ? 0.92 : 1;
          for (const k of lv >= 3 ? [0.85] : [0.55, 1])
            sweep(
              g,
              path.map((p) => [p[0], p[1] + h * k, p[2]]),
              sec((lv >= 3 ? rw * 2 : rw) * wk, lv),
              { out: [0, 1, 0], caps: lv < 2 },
            );
          let idx = 0;
          for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i],
              b = pts[i + 1],
              n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2.2));
            for (let k = i ? 1 : 0; k <= n; k++) {
              const last = i === pts.length - 2 && k === n;
              if (lv >= 3 && idx++ % 2 && !last) continue;
              const p = lerp3(a, b, k / n),
                ww = (lv >= 3 ? pw * 1.8 : pw) * wk;
              sweep(
                g,
                [
                  [p[0], p[1] - 0.3, p[2]],
                  [p[0], p[1] + h, p[2]],
                ],
                sec(ww, lv),
                { out: [1, 0, 0], scale: (t) => mix(1.15, 0.95, t) },
              );
              if (lv < 2) ball(g, [p[0], p[1] + h + 0.03, p[2]], pw * 0.7, lv ? 5 : 8);
            }
          }
        },
        true,
      );
    }
  }
  const mk = marks.capstan,
    m = mk && meshOf.get(mk.geo);
  if (m) {
    const g0 = m.geo,
      runs = [];
    let cur = null;
    for (let i = mk.i; i < g0.ni; i += 3) {
      const v = g0.idx[i] * 8,
        x = g0.f[v],
        z = g0.f[v + 2];
      if (!cur || Math.hypot(x - cur.x, z - cur.z) > 2)
        runs.push((cur = { x, z, i0: i, i1: i, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
      cur.i1 = i + 3;
      for (let k = 0; k < 3; k++) {
        const q = g0.idx[i + k] * 8;
        for (let a = 0; a < 3; a++) {
          cur.lo[a] = Math.min(cur.lo[a], g0.f[q + a]);
          cur.hi[a] = Math.max(cur.hi[a], g0.f[q + a]);
        }
      }
    }
    for (const R of runs) {
      const x = (R.lo[0] + R.hi[0]) / 2,
        z = (R.lo[2] + R.hi[2]) / 2,
        rad = (R.hi[0] - R.lo[0]) / 2,
        H = R.hi[1] - R.lo[1];
      if (rad > 0.5) {
        const y = R.lo[1] - 0.2;
        emit('capstan', m, R.i0, R.i1, [x, y + 1, z], 1.3, null, (g, lv, e) => {
          const q = (r, h, ao = 1, keep) => [r, y + h, { ao, k: 0.85 + 0.3 * (h / 1.7), keep }];
          let Pf = [
            q(0.72, 0.2, 0.7),
            q(0.72, 0.36, 0.9, 1),
            q(0.52, 0.46, 0.8),
            q(0.44, 0.9, 0.85, 1),
            q(0.52, 1.28, 0.75),
            q(0.7, 1.36, 0.9),
            q(0.7, 1.62, 1, 1),
            q(0.4, 1.74),
            q(0.01, 1.8),
          ];
          if (lv) Pf = simplify(Pf, [0, 0.03, 0.08, 0.15][lv], (p) => p[2].keep && lv < 3);
          const seg = [32, 16, 8, 6][lv];
          lathe(g, x, z, Pf, seg, {
            crease: 0.6,
            mod:
              lv < 2
                ? (r, yy, t, i) => {
                    const h = yy - y;
                    if (h < 0.4 || h > 1.3) return {};
                    const f = i % (lv ? 2 : 4) === 0 ? 1 : 0;
                    return { r: r + f * 0.08, ao: f ? 1.1 : 0.8 };
                  }
                : null,
          });
        });
      } else
        emit('bollard', m, R.i0, R.i1, [x, R.lo[1] + H / 2, z], 0.7, null, (g, lv, e) =>
          bollard(g, lv, e, x, R.lo[1] + 0.2, z, H - 0.25, rad * 0.62, P.k),
        );
    }
  }
}
