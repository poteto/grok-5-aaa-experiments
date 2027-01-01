//
//
import { vec, RACE_SECTION } from './layout.js';
const { add, sub, mul, mad, dot, cross, len3, nrm, lerp } = vec;

export const TAG = { raceway: 1, knuckle: 2, plate: 3, collar: 4, rim: 5, pin: 6, hardware: 7 };

// grid of points P[j][i] = [pos, u, v, ao]; normals from neighbours, turned toward `hint`
function grid(b, P, hint, wrap = false) {
  const nj = P.length,
    ni = P[0].length,
    base = b.n;
  for (let j = 0; j < nj; j++)
    for (let i = 0; i < ni; i++) {
      const p = P[j][i][0];
      const i0 = wrap && i === 0 ? ni - 2 : Math.max(0, i - 1),
        i1 = wrap && i === ni - 1 ? 1 : Math.min(ni - 1, i + 1);
      const du = sub(P[j][i1][0], P[j][i0][0]),
        dv = sub(P[Math.min(nj - 1, j + 1)][i][0], P[Math.max(0, j - 1)][i][0]);
      const h = typeof hint === 'function' ? hint(p, i, j) : hint;
      let n = cross(du, dv);
      n = len3(n) < 1e-12 ? h : nrm(n);
      if (dot(n, h) < 0) n = mul(n, -1);
      b.vert(p, n, P[j][i][1], P[j][i][2], 100, P[j][i][3] ?? 1);
    }
  for (let j = 0; j < nj - 1; j++)
    for (let i = 0; i < ni - 1; i++) {
      const q = base + j * ni + i;
      b.quad(q, q + 1, q + ni + 1, q + ni);
    }
}
function poly(b, pts, n, uv, ao = 1) {
  const c = mul(pts.reduce(add), 1 / pts.length),
    k = b.vert(c, n, ...uv(c), 100, ao);
  const I = pts.map((p) => b.vert(p, n, ...uv(p), 100, ao));
  for (let i = 0; i < I.length; i++) b.tri(k, I[i], I[(i + 1) % I.length]);
}
function quad(b, p, n, uv, ao = 1) {
  const I = p.map((q) => b.vert(q, n, ...uv(q), 100, ao));
  b.quad(...I);
}

/*                                                                                                                    */
function raceway(b, r) {
  const H = r.height,
    e = 0.009,
    L = r.x1 - r.x0;
  const xs = [r.x0, r.x0 + 0.3, r.x0 + 0.7, r.x0 + 0.9];
  const n = Math.ceil((L - 2) / 3);
  for (let i = 0; i <= n; i++) xs.push(lerp(r.x0 + 1, r.x1 - 1, i / n));
  xs.push(r.x1 - 0.9, r.x1 - 0.7, r.x1 - 0.3, r.x1);
  const sec = RACE_SECTION.map(([a, h]) => [a * r.w, h * H]);
  //
  const acc = [0];
  for (let i = 1; i < sec.length; i++)
    acc.push(acc[i - 1] + Math.hypot(sec[i][0] - sec[i - 1][0], sec[i][1] - sec[i - 1][1]));
  const mid = acc[acc.length - 1] / 2;
  const at = (x, i) => {
    const [a, h] = sec[i],
      t = r.taperAt(x);
    const p = r.at(x, a, h, e * (h > 0 ? 1 : 0));
    return mad(p, r.side, Math.sign(a) * (h > 0 ? 0.007 : 0.012) * (0.7 + 0.3 * t));
  };
  for (let i = 0; i < sec.length - 1; i++) {
    const da = sec[i + 1][0] - sec[i][0],
      dh = sec[i + 1][1] - sec[i][1],
      hint = nrm(add(mul(r.up, da), mul(r.side, -dh)));
    const ao = (k) => (k === 0 || k === sec.length - 1 ? 0.7 : 1);
    grid(
      b,
      xs.map((x) => [i, i + 1].map((k) => [at(x, k), x, acc[k] - mid, ao(k)])),
      hint,
    );
  }
}

/*                                                                             */
function prism(b, H, Q, s0, s1, uv, ch = 0.008) {
  const c = Q.reduce((m, q) => [m[0] + q[0] / Q.length, m[1] + q[1] / Q.length], [0, 0]);
  const inset = Q.map((q) => {
    const l = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1,
      k = Math.max(0, 1 - ch / l);
    return [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k];
  });
  const R = [
    [s0, inset],
    [s0 + ch, Q],
    [s1 - ch, Q],
    [s1, inset],
  ].map(([s, S]) => S.map(([d, w]) => H.at(s, d, w)));
  poly(b, R[0], mul(H.axis, -1), uv, 0.8);
  poly(b, R[3], H.axis, uv, 0.8);
  const C = H.at((s0 + s1) / 2, c[0], c[1]);
  for (let r = 0; r < 3; r++)
    for (let j = 0; j < Q.length; j++) {
      const k = (j + 1) % Q.length,
        p = [R[r][j], R[r][k], R[r + 1][k], R[r + 1][j]];
      let n = cross(sub(p[1], p[0]), sub(p[3], p[0]));
      if (len3(n) < 1e-10) continue;
      n = nrm(n);
      if (dot(n, sub(mul(p.reduce(add), 0.25), C)) < 0) n = mul(n, -1);
      quad(b, p, n, uv);
    }
}

/*                                                                                                                            */
function knuckle(b, H, k, lod) {
  const gap = H.gap.d1,
    lip = H.gap.lip;
  const uv = (p) => {
    const q = sub(p, H.a);
    return [dot(q, H.axis), dot(q, H.out)];
  };
  const { r: pr, d: pd, w: pw, eye } = k.pin;
  const fw = (d) => dot(sub(H.face(k.s, d), H.a), H.up);
  const T0 = fw(0.05),
    T1 = fw(gap + 0.12),
    base = Math.min(T0, T1) - 0.04,
    d1 = gap + 0.13;
  const nA = lod ? 4 : 7;
  const arcE = (a0, a1, e = eye) =>
    Array.from({ length: nA + 1 }, (_, i) => {
      const t = lerp(a0, a1, i / nA);
      return [pd + Math.cos(t) * e, pw + Math.sin(t) * e];
    });
  const top = Math.max(lip + 0.025, pw + eye * 0.9);
  //
  const fixedQ = [
    [-0.07, base],
    [-0.07, lip + 0.006],
    [-0.05, top - 0.004],
    ...arcE(Math.PI * 0.55, -Math.PI * 0.3),
    [0.02, base],
  ];
  //
  const moveQ = [...arcE(Math.PI * 1.25, Math.PI * 0.42), [d1 - 0.03, T1 + 0.03], [d1, T1 + 0.012], [d1, base]];
  for (const p of k.plates)
    prism(b, H, p.from === 'fixed' ? fixedQ : moveQ, p.s - p.thick / 2, p.s + p.thick / 2, uv, 0.006);
  const span = Math.max(...k.plates.map((p) => Math.abs(p.s - k.s) + p.thick / 2));
  //
  const mv = k.plates.filter((p) => p.from === 'flap'),
    ms = Math.max(...mv.map((p) => Math.abs(p.s - k.s) + p.thick / 2)) + 0.05;
  prism(
    b,
    H,
    [
      [gap - 0.01, base],
      [gap - 0.01, T1 + 0.016],
      [d1 + 0.03, T1 + 0.014],
      [d1 + 0.045, base],
    ],
    k.s - ms,
    k.s + ms,
    uv,
    0.005,
  );
  prism(
    b,
    H,
    [
      [-0.07, base],
      [-0.07, lip + 0.012],
      [0.0, lip + 0.016],
      [0.03, lip - 0.01],
      [0.03, base],
    ],
    k.s - span,
    k.s + span,
    uv,
    0.005,
  );
  //
  const N = lod ? 8 : 12;
  const cyl = (s0, s1, r, n = N) => {
    const ring = (s) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const t = (i / n) * Math.PI * 2;
        return [H.at(s, pd + Math.cos(t) * r, pw + Math.sin(t) * r), s, pd + Math.cos(t) * r, 0.8];
      });
    const R0 = ring(s0),
      R1 = ring(s1);
    grid(
      b,
      [R0, R1],
      (p) => {
        const q = sub(p, H.at(0, pd, pw));
        return nrm(mad(q, H.axis, -dot(q, H.axis)));
      },
      true,
    );
    poly(
      b,
      R0.slice(0, n).map((q) => q[0]),
      mul(H.axis, -1),
      uv,
    );
    poly(
      b,
      R1.slice(0, n).map((q) => q[0]),
      H.axis,
      uv,
    );
  };
  const e = Math.max(k.pin.len / 2, span + 0.04);
  cyl(k.s - e, k.s + e, pr);
  cyl(k.s - span - 0.03, k.s - span, pr * 1.45, 6);
  cyl(k.s + span, k.s + span + 0.025, pr * 1.4);
}

const inMount = (M, u, y, v) => mad(mad(mad(M.origin, M.along, u), M.up, y), M.across, v);

/*                                                                                                             */
function plate(b, f, code) {
  const { hl, hw, lift } = f.face,
    M = f.mount,
    y = lift + 0.003,
    ins = 0.006;
  const nu = Math.ceil((hl * 2) / 0.06),
    nv = Math.ceil((hw * 2) / 0.06),
    base = b.n;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = lerp(-hl + ins, hl - ins, i / nu),
        v = lerp(-hw + ins, hw - ins, j / nv);
      b.vert(inMount(M, u, y, v), M.up, u + code, v, 100, 1);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const u = lerp(-hl + ins, hl - ins, (i + 0.5) / nu),
        v = lerp(-hw + ins, hw - ins, (j + 0.5) / nv);
      if (f.ports.some((p) => Math.hypot(u - p.u, v - p.v) < p.collar - 0.045)) continue;
      const q = base + j * (nu + 1) + i;
      b.quad(q, q + 1, q + nu + 2, q + nu + 1);
    }
}

/*                                                                                                     */
function collar(b, f, code) {
  const C = f.collar,
    M = f.block.mount;
  const samp = (hl, hw, c) => {
    const o = [];
    for (let q = 0; q < 4; q++) {
      const sx = [1, -1, -1, 1][q],
        sy = [1, 1, -1, -1][q];
      for (let j = 0; j <= 6; j++) {
        const g = ((q + j / 6) * Math.PI) / 2;
        o.push([sx * (hl - c) + c * Math.cos(g), sy * (hw - c) + c * Math.sin(g)]);
      }
    }
    o.push(o[0]);
    return o;
  };
  const y = C.lift;
  const rings = [
    [C.inner[0], C.inner[1], 0.03, y + 0.012],
    [C.inner[0] + 0.02, C.inner[1] + 0.02, 0.04, y + 0.012],
    [C.inner[0] + 0.03, C.inner[1] + 0.03, 0.045, y],
    [C.hl - 0.012, C.hw - 0.012, C.corner - 0.012, y],
    [C.hl, C.hw, C.corner, y - 0.012],
    [C.hl + 0.01, C.hw + 0.01, C.corner + 0.01, y - 0.16],
  ];
  grid(
    b,
    rings.map(([hl, hw, c, h]) => samp(hl, hw, c).map(([u, v]) => [inMount(M, u, h, v), u + code, v])),
    (p) => add(M.up, mul(sub(p, M.origin), 1.5)),
    true,
  );
}

/*                                                                            */
function ring(b, M, prof, n, code) {
  grid(
    b,
    prof.map(([r, y]) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const t = (i / n) * Math.PI * 2,
          u = Math.cos(t) * r,
          v = Math.sin(t) * r;
        return [inMount(M, u, y, v), u + code, v];
      }),
    ),
    (p) => add(M.up, mul(sub(p, M.origin), 2)),
    true,
  );
}

/*                                                                                                      */
function vent(b, p, n, code) {
  const f = p.f,
    P = p.port,
    r = p.r,
    c = p.collar,
    h = P.height;
  const prof = [
    [r, h],
    [r + 0.004, h],
    [c - 0.004, h * 0.8],
    [c + 0.002, -0.004],
  ];
  const at = (q, y, i) => {
    const t = (i / n) * Math.PI * 2,
      u = Math.cos(t) * q,
      v = Math.sin(t) * q;
    return [f.at(P.u + u, P.v + v, y), u + code, v];
  };
  const ringAt = (q, y) => Array.from({ length: n + 1 }, (_, i) => at(q, y, i));
  const R0 = ringAt(r, h),
    N0 = f.normal(P.u, P.v),
    k = b.vert(f.at(P.u, P.v, h), N0, code, 0, 100, 1);
  const I = R0.slice(0, n).map((q) => b.vert(q[0], N0, q[1], q[2], 100, 1));
  for (let i = 0; i < n; i++) b.tri(k, I[i], I[(i + 1) % n]);
  const o = f.at(P.u, P.v, -0.2);
  grid(
    b,
    prof.map(([q, y]) => ringAt(q, y)),
    (q) => sub(q, o),
    true,
  );
}

/*                                                                                                          */
function stub(bt, bs, f, code) {
  const S = f.stub,
    M = f.block.mount,
    D = S.pad,
    at = (u, y, v) => inMount(M, u, y, v);
  const dir = (u, y, v) => nrm(add(add(mul(M.along, u), mul(M.up, y)), mul(M.across, v)));
  //
  const u0 = D.u + D.thick + D.gap;
  const sec = [
    [u0, S.hw, S.height],
    [u0 + 0.02, S.hw + 0.005, S.height + 0.008],
    [u0 + S.top, S.hw + 0.005, S.height + 0.008],
    [S.u1 - 0.12, S.hw - 0.02, S.height * 0.62],
    [S.u1, S.hw - 0.06, 0.06],
    [S.u1 + 0.06, S.hw - 0.1, -0.06],
  ];
  const prof = ([u, w, t]) => {
    const c = 0.035;
    return [
      [-w - 0.02, -0.12],
      [-w, t - c],
      [-w + c * 0.3, t - c * 0.3],
      [-w + c, t],
      [w - c, t],
      [w - c * 0.3, t - c * 0.3],
      [w, t - c],
      [w + 0.02, -0.12],
    ];
  };
  const acc = [0];
  {
    const P = prof(sec[1]);
    for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  }
  const run = [0];
  for (let i = 1; i < sec.length; i++)
    run.push(run[i - 1] + Math.hypot(sec[i][0] - sec[i - 1][0], sec[i][2] - sec[i - 1][2]));
  grid(
    bt,
    sec.map((s, j) => prof(s).map(([v, y], i) => [at(s[0], y, v), run[j] + 3, acc[i] + 3])),
    (p) => sub(p, at(0.05, -0.05, 0)),
  );
  //
  const P0 = prof(sec[0]);
  poly(
    bt,
    P0.map(([v, y]) => at(u0, y, v)),
    dir(-1, 0, 0),
    (p) => {
      const q = sub(p, M.origin);
      return [dot(q, M.across) + 5, dot(q, M.up) + 5];
    },
    0.8,
  );
  //
  const { hl, hw, y, chamfer: ch } = D,
    face = D.u,
    back = u0 + 0.01;
  const R = (e) => [
    [-hl + ch - e, -hw - e],
    [hl - ch + e, -hw - e],
    [hl + e, -hw + ch - e],
    [hl + e, hw - ch + e],
    [hl - ch + e, hw + e],
    [-hl + ch - e, hw + e],
    [-hl - e, hw - ch + e],
    [-hl - e, -hw + ch - e],
  ];
  const uv = (q) => [q[0] + code, q[1]];
  const rings = [
    [face, R(-ch)],
    [face + ch, R(0)],
    [face + D.thick, R(0)],
    [face + D.thick, R(-0.004)],
    [back, R(-0.004)],
  ];
  const k = bs.vert(at(face, y, 0), dir(-1, 0, 0), code, 0, 100, 1);
  const I = rings[0][1].map((q) => bs.vert(at(face, y + q[1], q[0]), dir(-1, 0, 0), ...uv(q), 100, 1));
  for (let i = 0; i < 8; i++) bs.tri(k, I[i], I[(i + 1) % 8]);
  for (let r = 0; r < 4; r++)
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8,
        A = rings[r],
        B = rings[r + 1];
      const m = [(A[1][i][0] + A[1][j][0]) / 2 / hl, (A[1][i][1] + A[1][j][1]) / 2 / hw];
      const n = r === 2 ? dir(1, 0, 0) : dir(r ? 0 : -1, m[1], m[0]);
      //
      const V = [
        [A, i],
        [A, j],
        [B, j],
        [B, i],
      ].map(([Q, z]) =>
        bs.vert(
          at(Q[0], y + Q[1][z][1], Q[1][z][0]),
          n,
          ...uv(Q[1][z]),
          r === 3 ? 0 : 100,
          r === 3 ? 0.4 : r ? 0.8 : 1,
        ),
      );
      bs.quad(...V);
    }
}

/*                                                                                                 */
export function build(L, part, { lod = 0, skip = () => false, K = null } = {}) {
  const made = [];
  //
  const lo = (v) => lod || (v && !v.dense ? 1 : 0);
  const one = (kind, id, opts, fn) => {
    if (skip(kind, id)) return;
    const b = part('featureSteel', opts);
    fn(b);
    made.push(opts.name);
  };
  for (const r of L.raceways)
    one(
      'raceway',
      r.id,
      {
        name: r.part,
        tag: TAG.raceway,
        seed: r.seed,
        extra: [r.joints[0], r.pitch, r.joints.length - 1, 0.28 * r.w],
        mirror: 'hull',
      },
      (b) => raceway(b, r),
    );
  for (const H of L.hinges)
    one(
      'knuckle',
      H.id,
      { name: H.part, tag: TAG.knuckle, seed: H.seed, extra: [H.index, H.gap.d1, H.aft ? 1 : 0, 0], mirror: 'flap' },
      (b) => {
        for (const k of H.knuckles) knuckle(b, H, k, lo(k.view));
      },
    );
  //
  const shared = {};
  const get = (name, tag, kind = 'featureSteel', more = { mirror: 'hull' }) => {
    if (!shared[name]) {
      shared[name] = part(kind, { name, tag, seed: 11, ...more });
      made.push(name);
    }
    return shared[name];
  };
  const many = (kind, id, name, tag, fn) => {
    if (skip(kind, id)) return;
    fn(get(name, tag));
  };
  L.pieces.forEach((p, i) => {
    const code = i * 8,
      f = p.f;
    if (p.kind === 'plate') {
      if (!f.replaces) many('plate', f.id, 'ft-plates', TAG.plate, (b) => plate(b, f, code));
    } else if (p.kind === 'collar') many('collar', f.id, 'ft-plates', TAG.plate, (b) => collar(b, f, code));
    else if (p.kind === 'pad') {
      if (skip('pin', f.id) || skip('collar', f.id)) return;
      //
      const tiles = K?.ptiles
        ? get('ft-pins', 0, K.ptiles, { seed: 4242, extra: [0.5, 0.8, 0, 0] })
        : get('ft-pins', TAG.pin, 'feature');
      stub(tiles, get('ft-pads', TAG.pin, 'featureSteel', { mirror: 'flap' }), f, code);
    } else if (p.kind === 'vent') {
      const c = p.collar,
        r = p.r;
      if (f.replaces) many('rim', p.id, 'ft-rims', TAG.rim, (b) => vent(b, p, lo(p.port.view) ? 24 : 40, code));
      else
        many('rim', p.id, 'ft-rims', TAG.rim, (b) =>
          ring(
            b,
            p.mount,
            [
              [r * 1.0, 0.019],
              [r * 1.1, 0.026],
              [c + 0.002, 0.014],
              [c + 0.004, 0.004],
              [c + 0.02, -0.012],
            ],
            lo(p.port.view) ? 12 : 20,
            code,
          ),
        );
    } else if (p.kind === 'socket') {
      many('rim', f.id, 'ft-rims', TAG.rim, (b) =>
        ring(
          b,
          p.mount,
          [
            [0.183, 0.044],
            [0.2, 0.047],
            [0.224, 0.034],
            [0.226, 0.016],
            [0.25, 0.012],
            [0.262, 0.004],
          ],
          lo(f.view) ? 28 : 40,
          code,
        ),
      );
    }
  });
  return made;
}

/*                                                                                                                       */
export function cutOut(model, boxes, which = (p) => !p.shipSkin) {
  const M = model.mesh,
    P = M.positions,
    I0 = M.indices,
    I = new Uint32Array(I0.length),
    gone = {};
  const B = boxes.map((b) => ({
    ...b,
    o: b.mount.origin,
    A: b.mount.along,
    U: b.mount.up,
    C: b.mount.across,
    R: Math.hypot(b.hl, b.hw, Math.max(-b.y0, b.y1)),
  }));
  let n = 0,
    total = 0;
  const parts = model.parts.map((p) => {
    const start = n,
      on = which(p);
    for (let k = p.start; k < p.start + p.count; k += 3) {
      if (on) {
        const a = I0[k] * 3,
          b = I0[k + 1] * 3,
          c = I0[k + 2] * 3;
        const x = (P[a] + P[b] + P[c]) / 3,
          y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3,
          z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
        let hit = null;
        for (const q of B) {
          const dx = x - q.o[0];
          if (dx > q.R || dx < -q.R) continue;
          const dy = y - q.o[1],
            dz = z - q.o[2];
          if (
            Math.abs(dx * q.A[0] + dy * q.A[1] + dz * q.A[2]) > q.hl ||
            Math.abs(dx * q.C[0] + dy * q.C[1] + dz * q.C[2]) > q.hw
          )
            continue;
          const h = dx * q.U[0] + dy * q.U[1] + dz * q.U[2];
          if (h > q.y0 && h < q.y1) {
            hit = q;
            break;
          }
        }
        if (hit) {
          gone[hit.id] = (gone[hit.id] || 0) + 1;
          total++;
          continue;
        }
      }
      I[n++] = I0[k];
      I[n++] = I0[k + 1];
      I[n++] = I0[k + 2];
    }
    return { ...p, start, count: n - start };
  });
  if (!total) return { model, gone };
  const m = { ...model, name: model.name + '-ft', parts, mesh: { ...M, indices: I.slice(0, n) }, triangles: n / 3 };
  delete m._norm;
  return { model: m, gone };
}
