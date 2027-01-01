import { add, sub, mul, mad, dot, cross, len, norm, clamp, lerp } from './math.js';
import { pieces } from './cage.js';
import { dropStrayFaces } from './x13clip-out-lock-b-faces.js';
const STEEL = 74,
  DARK = 76,
  BRASS = 78,
  TAU = Math.PI * 2;
const perp = (v, a) => mad(v, a, -dot(v, a));
export function fit(X) {
  const { G, M, P, N, ribbons, proj, clearAt, under, rOff, vert, tri } = X,
    c = G.c;
  const drop = new Set(),
    stats = (globalThis.__x13cargoFit = { tris: 0, parts: {} });
  const g3 = (A, v) => [A[v * 3], A[v * 3 + 1], A[v * 3 + 2]];
  const girths = ribbons.filter((r) => r.mode === 'girth' && r.g),
    zipR = ribbons.find((r) => r.O.role === 'zip' && r.g && r.mode === 'ride');
  if (!girths.length) return drop;
  let F, bind, name;
  const W = (x, y, z) => [0, 1, 2].map((k) => F.o[k] + F.x[k] * x + F.y[k] * y + F.z[k] * z);
  const D = (x, y, z) => norm([0, 1, 2].map((k) => F.x[k] * x + F.y[k] * y + F.z[k] * z));
  function grid(mat, nu, nv, fn, b = bind) {
    const ids = [],
      L = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const [p, n, ao = 1, u = p[0], v = p[1]] = fn(i, j),
          B = typeof b === 'function' ? b(p) : b;
        const q = B.W ? B.W(p) : W(...p),
          nn = B.D ? B.D(n) : D(...n);
        L.push([q, nn]);
        const e = mat === 0 ? 0.15 : mat + clamp(1 - ao, 0, 0.95) * 1.5;
        ids.push(vert(q, nn, u, v, e, mat === 0 ? 0.55 + 0.45 * ao : 0.5 + 0.5 * ao, B.own, B.t, B.w, B.d));
      }
    let s = 0;
    const w = nu + 1;
    for (let k = 0; k < 12; k++) {
      const i = Math.min(nu - 1, (((k * 0.37 + 0.2) % 1) * nu) | 0),
        j = Math.min(nv - 1, (((k * 0.61 + 0.3) % 1) * nv) | 0),
        a = j * w + i;
      s += dot(cross(sub(L[a + w + 1][0], L[a][0]), sub(L[a + w][0], L[a + 1][0])), add(L[a][1], L[a + w + 1][1]));
    }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = ids[j * w + i],
          b2 = ids[j * w + i + 1],
          c2 = ids[j * w + w + i + 1],
          d = ids[j * w + w + i];
        if (s >= 0) {
          tri(a, b2, c2);
          tri(a, c2, d);
        } else {
          tri(a, c2, b2);
          tri(a, d, c2);
        }
      }
    stats.tris += nu * nv * 2;
    stats.parts[name] = (stats.parts[name] || 0) + nu * nv * 2;
  }
  const seg = (n) => Math.max(4, Math.round(n * (X.detail ?? 1)));
  const rr = (hw, hh, r, cs = 6) => {
    const o = [];
    r = Math.min(r, hw, hh);
    for (let k = 0; k < 4; k++) {
      const sx = k === 0 || k === 3 ? 1 : -1,
        sy = k < 2 ? 1 : -1;
      for (let i = 0; i <= cs; i++) {
        const a = ((k + i / cs) * Math.PI) / 2;
        o.push([sx * (hw - r) + Math.cos(a) * r, sy * (hh - r) + Math.sin(a) * r, Math.cos(a), Math.sin(a)]);
      }
    }
    o.push(o[0]);
    return o;
  };
  function plate(mat, cx, cy, hw, hh, z0, z1, r = 0.004, ch = 0.0015, tilt = 0) {
    const cs = seg(6),
      Z = (y, z) => z + tilt * y,
      tz = tilt;
    const rows = [
      [0, z0, 0, 0.5],
      [0, z1 - ch, 0, 0.9],
    ];
    for (let i = 1; i <= 3; i++) {
      const a = ((i / 3) * Math.PI) / 2;
      rows.push([ch * (1 - Math.cos(a)), z1 - ch + ch * Math.sin(a), Math.sin(a), 1]);
    }
    rows.push([Math.min(hw, hh) * 0.999, z1, 1, 1]);
    const O = rows.map((q) => rr(hw - q[0], hh - q[0], Math.max(0.0001, r - q[0]), cs));
    grid(mat, O[0].length - 1, rows.length - 1, (i, j) => {
      const p = O[j][i],
        [, z, nz, ao] = rows[j],
        s = Math.sqrt(1 - nz * nz);
      return [[cx + p[0], cy + p[1], Z(p[1], z)], norm([p[2] * s, p[3] * s - tz * nz, nz]), ao];
    });
  }
  function frame(mat, cx, cy, hw, hh, bar, z0, z1, r = 0.008) {
    const cs = seg(8),
      ch = Math.min(0.0015, bar / 3, (z1 - z0) / 3);
    const rows = [
      [0, z0, 0, 1, 0.5],
      [0, z1 - ch, 0, 1, 0.95],
      [ch * 0.3, z1 - ch * 0.3, 0.7, 1, 1],
      [ch, z1, 1, 1, 1],
      [bar - ch, z1, 1, -1, 1],
      [bar - ch * 0.3, z1 - ch * 0.3, 0.7, -1, 1],
      [bar, z1 - ch, 0, -1, 0.85],
      [bar, z0, 0, -1, 0.45],
    ];
    const O = rows.map((q) => rr(hw - q[0], hh - q[0], Math.max(0.001, r - q[0]), cs));
    grid(mat, O[0].length - 1, rows.length - 1, (i, j) => {
      const p = O[j][i],
        [, z, nz, sg, ao] = rows[j],
        s = Math.sqrt(1 - nz * nz) * sg;
      return [[cx + p[0], cy + p[1], z], [p[2] * s, p[3] * s, nz], ao];
    });
  }
  function wire(mat, path, r, closed = true, up = [0, 0, 1], n = 12, flat = 1) {
    n = seg(n);
    const m = path.length,
      at = (i) => path[closed ? (i + m) % m : clamp(i, 0, m - 1)];
    const fr = path.map((p, i) => {
      const t = norm(sub(at(i + 1), at(i - 1))),
        a = norm(cross(t, up), [1, 0, 0]);
      return [a, cross(a, t)];
    });
    let L = 0;
    const S = [0];
    for (let i = 1; i <= m; i++) S.push((L += len(sub(at(i), at(i - 1)))));
    grid(mat, n, closed ? m : m - 1, (i, j) => {
      const k = j % m,
        a = (i / n) * TAU,
        [u, v] = fr[k],
        d = add(mul(u, Math.cos(a)), mul(v, Math.sin(a)));
      return [
        add(path[k], add(mul(u, Math.cos(a) * r), mul(v, Math.sin(a) * r * flat))),
        d,
        0.6 + 0.4 * clamp(Math.sin(a) * 0.8 + 0.6),
        S[j],
        a * r,
      ];
    });
  }
  function turn(mat, o, ax, prof, n = 20, teeth = 0) {
    n = teeth ? teeth * 4 : seg(n);
    const u = norm(perp(Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], ax)),
      v = cross(ax, u);
    for (let k = 0; k < prof.length - 1; k++) {
      const [a0, r0] = prof[k],
        [a1, r1] = prof[k + 1],
        l = Math.hypot(a1 - a0, r1 - r0) || 1,
        na = -(r1 - r0) / l,
        nr = (a1 - a0) / l;
      grid(mat, n, 1, (i, j) => {
        const t = (i / n) * TAU,
          d = add(mul(u, Math.cos(t)), mul(v, Math.sin(t))),
          [a, r, ao = 1] = prof[k + j],
          h = teeth ? [0, 1, 1, 0][i % 4] : 1;
        return [
          mad(mad(o, ax, a), d, r * (teeth ? 0.9 + 0.1 * h : 1)),
          norm(add(mul(ax, na), mul(d, nr))),
          ao * (0.6 + 0.4 * h),
          t * r,
          a,
        ];
      });
    }
  }
  const bar = (mat, a, b, r, n = 14) => {
    const d = sub(b, a),
      l = len(d);
    turn(
      mat,
      a,
      mul(d, 1 / l),
      [
        [0, 0],
        [0, r * 0.8],
        [r * 0.2, r],
        [l - r * 0.2, r],
        [l, r * 0.8],
        [l, 0],
      ],
      n,
    );
  };
  function band(path, hw, th = 0.003, b = bind, v0 = 0.08, mat = 0) {
    const n = path.length,
      sec = [
        [-1, -1],
        [-1, 0.2],
        [-0.96, 0.8],
        [-0.9, 1],
        [-0.5, 1],
        [0, 1],
        [0.5, 1],
        [0.9, 1],
        [0.96, 0.8],
        [1, 0.2],
        [1, -1],
        [0, -1],
        [-1, -1],
      ];
    const S = [v0];
    for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    grid(
      mat,
      sec.length - 1,
      n - 1,
      (i, j) => {
        const a = path[Math.max(0, j - 1)],
          c2 = path[Math.min(n - 1, j + 1)],
          t = norm([0, c2[0] - a[0], c2[1] - a[1]]),
          up = [0, -t[2], t[1]],
          [sx, sz] = sec[i],
          [y, z, w = 1] = path[j];
        const nn = norm(add(mul(up, sz), [Math.abs(sx) > 0.92 ? sx * (sz < 0.5 ? 1 : 0.5) : 0, 0, 0]));
        return [
          [sx * hw * w, y + (up[1] * sz * th) / 2, z + (up[2] * sz * th) / 2],
          nn,
          sz < 0 ? 0.4 : 1,
          sx * hw,
          S[j],
        ];
      },
      b,
    );
    for (const j of [0, n - 1]) {
      const [y, z, w = 1] = path[j],
        a = path[j ? j - 1 : 1],
        t = norm([0, y - a[0], z - a[1]]),
        up = [0, -t[2], t[1]];
      grid(
        mat,
        1,
        1,
        (i, k) => {
          const sz = k * 2 - 1,
            sx = i * 2 - 1;
          return [[sx * hw * w, y + (up[1] * sz * th) / 2, z + (up[2] * sz * th) / 2], t, 0.7, sx * hw, S[j]];
        },
        b,
      );
    }
  }
  const rowOf = (R, q) => {
    let b = 0,
      bd = 1e9;
    R.pr.forEach((p, j) => {
      const d = len(sub(p.q, q));
      if (d < bd) {
        bd = d;
        b = j;
      }
    });
    return b;
  };
  const midV = (R, j) => R.g.base + j * R.g.cols + R.g.mid;
  const onRib = (R, j) => {
    const v = midV(R, j),
      r = rOff.get(v);
    return {
      t: [v, v, v],
      w: [1, 0, 0],
      own: R.O.pi,
      d: r ? mul(r.n, r.d) : [0, 0, 0],
      p: r ? mad(g3(P, v), r.n, r.f) : g3(P, v),
      n: R.pr[j].n,
    };
  };
  const clear = (p, rad) => {
    let m = 1;
    for (let k = 0; k < 9; k++) {
      const a = k * 0.785,
        s = k ? rad : 0,
        q = proj(p[0] + Math.cos(a) * s, p[1] + Math.sin(a) * s, p[2] + Math.sin(a) * s * 0.5);
      const [tc, rc] = clearAt(q);
      m = Math.min(m, tc - 0.015, rc - 0.012);
    }
    return m;
  };
  const setF = (o, n, along) => {
    const z = norm(n),
      y = norm(perp(along, z)),
      x = cross(y, z);
    F = { o, x, y, z };
  };
  const blocks = [];
  for (const O of G.others)
    if (O.role === 'fixed')
      for (const pc of pieces(O.I, G.nv)) {
        const ctr = [0, 0, 0];
        for (const v of pc.V) for (let k = 0; k < 3; k++) ctr[k] += P[v * 3 + k] / pc.V.length;
        let b = blocks.find((b) => len(sub(b.c, ctr)) < 0.05);
        if (!b) blocks.push((b = { c: ctr, V: [], pcs: [] }));
        b.pcs.push(pc);
        for (const v of pc.V) b.V.push(v);
      }
  for (const b of blocks) {
    b.c = [0, 1, 2].map((k) => b.V.reduce((s, v) => s + P[v * 3 + k], 0) / b.V.length);
    b.pr = proj(...b.c);
  }
  for (const R of girths) {
    const sx = R.pr[0].q[0],
      b = blocks.find((b) => b.pr.q[2] > c[2] - 0.01 && Math.abs(b.pr.q[0] - sx) < 0.03);
    if (!b) continue;
    const j = rowOf(R, b.pr.q),
      A = onRib(R, j),
      room = clear(A.p, 0.03);
    if (room < 0.004) continue;
    for (const pc of b.pcs) for (let t = 0; t < pc.I.length; t += 3) drop.add(pc.I[t]);
    const dir = sub(onRib(R, Math.min(R.g.rows - 1, j + 2)).p, onRib(R, Math.max(0, j - 2)).p);
    setF(A.p, A.n, dir[1] < 0 ? mul(dir, -1) : dir);
    bind = A;
    name = 'buckle';
    const hw = R.g.half,
      H = clamp(room, 0.012, 0.02) / 0.02,
      z = (v) => v * H,
      X0 = hw + 0.0075,
      L = 0.036;
    frame(STEEL, 0, 0, X0 + 0.003, L, 0.0075, z(-0.004), z(0.009), 0.01);
    for (const s of [-1, 1]) {
      const F0 = F;
      F = { o: W(s * (X0 - 0.001), 0, 0), x: F0.z, y: F0.y, z: mul(F0.x, s) };
      plate(STEEL, z(0.006), -0.004, z(0.009), 0.024, -0.003, 0.003, 0.006, 0.0012);
      turn(
        DARK,
        [z(0.009), -0.012, 0.003],
        [0, 0, 1],
        [
          [0, 0.0055, 0.7],
          [0.0015, 0.0055],
          [0.0025, 0.0045],
          [0.0025, 0],
        ],
        18,
      );
      F = F0;
    }
    bar(STEEL, [-X0, 0.022, z(0.006)], [X0, 0.022, z(0.006)], 0.004);
    bar(STEEL, [-X0, -0.024, z(0.005)], [X0, -0.024, z(0.005)], 0.0035);
    turn(
      DARK,
      [-hw - 0.002, -0.012, z(0.009)],
      [1, 0, 0],
      [
        [0, 0.0065],
        [2 * hw + 0.004, 0.0065],
      ],
      0,
      14,
    );
    plate(DARK, 0, 0.004, hw - 0.002, 0.019, z(0.012), z(0.0165), 0.006, 0.0015, 0.12 * H);
    for (let i = 0; i < 4; i++) {
      const y = -0.006 + i * 0.007;
      plate(
        DARK,
        0,
        y,
        hw - 0.007,
        0.0018,
        z(0.015) + 0.12 * H * (y - 0.004),
        z(0.0185) + 0.12 * H * (y - 0.004),
        0.0015,
        0.0008,
      );
    }
    const tail = [
      [0.016, z(0.004)],
      [0.019, z(0.0095)],
      [0.022, z(0.0115)],
      [0.026, z(0.0105)],
      [0.03, z(0.008)],
      [0.034, 0.0075],
      [0.04, 0.006],
      [0.046, 0.004],
      [0.054, 0.0035],
      [0.062, 0.0035],
      [0.07, 0.0035],
      [0.078, 0.0035],
      [0.084, 0.003],
      [0.088, 0.001, 0.97],
    ];
    const F0 = F;
    const sg = dir[1] < 0 ? -1 : 1,
      rows = [];
    for (let k = 0; k <= 12; k++) {
      const jj = clamp(j + sg * k, 0, R.g.rows - 1),
        B = onRib(R, jj),
        q = sub(B.p, F0.o);
      rows.push([dot(q, F0.y), dot(q, F0.z), B]);
    }
    const follow = (p) => {
      if (p[1] < 0.03) return A;
      let k = 0;
      while (k < rows.length - 2 && rows[k + 1][0] < p[1]) k++;
      const [y0, z0, B0] = rows[k],
        [y1, z1, B1] = rows[k + 1],
        t = clamp((p[1] - y0) / Math.max(1e-4, y1 - y0)),
        lift = lerp(z0, z1, t);
      return {
        t: [B0.t[0], B1.t[0], B1.t[0]],
        w: [1 - t, t, 0],
        own: A.own,
        d: A.d,
        W: (q) => mad(W(...q), F0.z, lift * clamp((q[1] - 0.03) / 0.015)),
      };
    };
    band(tail, hw - 0.002, 0.003, follow, 0.1);
    const k = rowOf(R, [sx, c[1], -0.02]),
      K2 = onRib(R, k);
    if (clear(K2.p, 0.03) > 0.012) {
      setF(K2.p, K2.n, [0, 0, 1]);
      bind = K2;
      name = 'keeper';
      frame(STEEL, 0, 0, hw + 0.009, 0.02, 0.0065, -0.003, 0.006, 0.008);
      bar(STEEL, [-hw - 0.004, 0, 0.004], [hw + 0.004, 0, 0.004], 0.0035);
      band(
        [
          [-0.012, 0.001],
          [-0.006, 0.007],
          [0, 0.0095],
          [0.006, 0.007],
          [0.012, 0.001],
        ],
        hw - 0.001,
        0.003,
      );
    }
    const side = Math.sign(sx),
      web = R;
    const ring = (q, out, hang, gap = 0.017) => {
      const jj = rowOf(web, q),
        A2 = onRib(web, jj),
        rad = 0.016,
        r = 0.0029,
        reachOut = hw + gap;
      const pr = proj(...mad(A2.p, out, reachOut));
      if (clear(pr.p, 0.02) < 0.01) return;
      const S = X.shell,
        pts = [];
      for (let v = 0; v < S.n; v++) {
        const i = v * 3;
        if (
          Math.abs(S.P[i] - pr.p[0]) > 0.07 ||
          Math.abs(S.P[i + 1] - pr.p[1]) > 0.07 ||
          Math.abs(S.P[i + 2] - pr.p[2]) > 0.07
        )
          continue;
        const d = [S.DO[i], S.DO[i + 1], S.DO[i + 2]];
        pts.push({ p: mad([S.P[i], S.P[i + 1], S.P[i + 2]], d, S.w), d });
      }
      if (pts.length < 8) return;
      setF(pr.p, pr.n, hang);
      let L = [];
      const local = () => {
        L = pts.map((o) => {
          const e = sub(o.p, F.o);
          return [dot(e, F.x), dot(e, F.y), dot(e, F.z), o.d];
        });
      };
      local();
      for (let it = 0; it < 3; it++) {
        let n = 0,
          sx2 = 0,
          sy2 = 0,
          sxx = 0,
          syy = 0,
          sxy = 0,
          sz = 0,
          sxz = 0,
          syz = 0;
        for (const [x, y, z] of L) {
          if (Math.abs(x) > 0.024 || y < -0.012 || y > 0.03 || Math.abs(z) > 0.05) continue;
          n++;
          sx2 += x;
          sy2 += y;
          sz += z;
          sxx += x * x;
          syy += y * y;
          sxy += x * y;
          sxz += x * z;
          syz += y * z;
        }
        if (n < 6) break;
        const mx = sx2 / n,
          my = sy2 / n,
          mz = sz / n,
          cxx = sxx / n - mx * mx + 1e-7,
          cyy = syy / n - my * my + 1e-7,
          cxy = sxy / n - mx * my,
          cxz = sxz / n - mx * mz,
          cyz = syz / n - my * mz,
          det = cxx * cyy - cxy * cxy;
        const ga = clamp((cxz * cyy - cyz * cxy) / det, -0.8, 0.8),
          gb = clamp((cyz * cxx - cxz * cxy) / det, -0.8, 0.8);
        const o = W(0, 0, mz - ga * mx - gb * my),
          nn = D(-ga, -gb, 1),
          al = D(0, 1, gb);
        setF(o, nn, al);
        local();
      }
      const hAt = (x, y) => {
        let s = 0,
          w = 0,
          hi = -1;
        for (const e of L) {
          const d2 = (e[0] - x) ** 2 + (e[1] - y) ** 2;
          if (d2 > 1.2e-4 || Math.abs(e[2]) > 0.05) continue;
          const k = 1 / (d2 + 4e-6);
          s += e[2] * k;
          w += k;
          if (d2 < 2.5e-5) hi = Math.max(hi, e[2]);
        }
        return w ? Math.max(s / w, hi - 0.0015) : 0;
      };
      const path = [],
        n = seg(24),
        y0 = -0.003;
      for (let i = 0; i <= 6; i++) path.push([lerp(-rad, rad, i / 6), y0, 0]);
      path.push([rad, y0 + 0.002, 0]);
      for (let i = 1; i < n; i++) {
        const a = (i / n) * Math.PI,
          ca = Math.cos(a),
          sa = Math.sin(a);
        path.push([rad * Math.sign(ca) * Math.abs(ca) ** 0.8, y0 + 0.004 + rad * 1.15 * sa ** 0.9, 0]);
      }
      path.push([-rad, y0 + 0.002, 0]);
      let top = -1,
        mean = 0;
      for (const p of path) {
        const h = hAt(p[0], p[1]);
        top = Math.max(top, h);
        mean += h / path.length;
      }
      const z0 = lerp(mean, top, 0.6) + r * 0.8;
      for (const p of path) p[2] = z0;
      const d = [0, 0, 0];
      let m = 0;
      for (const e of L)
        if (Math.abs(e[0]) < 0.02 && e[1] > -0.01 && e[1] < 0.025) {
          for (let k = 0; k < 3; k++) d[k] += e[3][k];
          m++;
        }
      for (let k = 0; k < 3; k++) d[k] /= Math.max(1, m);
      F = { ...F, o: mad(F.o, d, -S.w) };
      bind = { t: A2.t, w: A2.w, own: web.O.pi, d };
      name = 'd-ring';
      wire(STEEL, path, r, true, [0, 0, 1], 12);
      const e = sub(A2.p, mad(F.o, d, S.w)),
        back = Math.min(-0.016, dot(e, F.y) + hw * 0.7),
        zs = clamp(Math.min(dot(e, F.z) - 0.008, hAt(0, back) + 0.002), -0.03, 0.03),
        tb = hw * 0.5,
        th = 0.0022,
        g = r + th * 0.4;
      let hump = 0;
      for (let i = 1; i < 5; i++) {
        const t = i / 5;
        hump = Math.max(
          hump,
          (hAt(0, lerp(back, y0 - 0.008, t)) + th * 0.5 - lerp(zs, z0 - g * 0.8, t)) / Math.sin(Math.PI * t),
        );
      }
      hump = Math.min(hump, 0.002);
      const run = [];
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        run.push([lerp(back, y0 - 0.008, t), lerp(zs, z0 - g * 0.8, t) + hump * Math.sin(Math.PI * t)]);
      }
      const up = run.map(([y, z], i) => [y, lerp(z + th, z0 + g, (i / 5) ** 2)]);
      const wrap = [];
      for (let i = 1; i < 8; i++) {
        const a = (i / 8) * Math.PI;
        wrap.push([y0 + Math.sin(a) * g, z0 + Math.cos(a) * g]);
      }
      band([...up, [y0, z0 + g], ...wrap, [y0, z0 - g], ...run.reverse()], tb, th, bind, -0.02, DARK);
    };
    ring([sx, 0.13, c[2]], [side, 0, 0], [side, 0.35, 0]);
    ring([sx, c[1], 0.12], [-side, 0, 0], [-side, 0, -0.4], 0.022);
  }
  if (zipR) {
    const b = blocks.find((b) => b.pr.q[2] < c[2] - 0.03);
    if (b) {
      const j = rowOf(zipR, b.pr.q),
        A = onRib(zipR, j);
      if (clear(A.p, 0.03) > 0.012) {
        for (const pc of b.pcs) for (let t = 0; t < pc.I.length; t += 3) drop.add(pc.I[t]);
        const dir = sub(onRib(zipR, Math.min(zipR.g.rows - 1, j + 2)).p, onRib(zipR, Math.max(0, j - 2)).p);
        setF(A.p, A.n, dir);
        bind = A;
        name = 'zip-pull';
        plate(STEEL, 0, 0, 0.011, 0.016, -0.002, 0.008, 0.006, 0.002);
        plate(STEEL, 0, 0, 0.003, 0.011, 0.007, 0.013, 0.002, 0.001);
        frame(STEEL, 0, 0.03, 0.008, 0.022, 0.0045, 0.006, 0.01, 0.007);
        const loop = [];
        for (let i = 0; i < 40; i++) {
          const a = (i / 40) * TAU;
          loop.push([
            0.012 * Math.sin(a) * (0.6 + 0.4 * -Math.cos(a)) * 1.3,
            0.085 - 0.04 * Math.cos(a),
            0.008 + 0.003 * Math.sin(a * 2),
          ]);
        }
        wire(DARK, loop, 0.003, true, [0, 0, 1], 10);
      }
    }
  }
  return dropStrayFaces(blocks, drop, P);
}
