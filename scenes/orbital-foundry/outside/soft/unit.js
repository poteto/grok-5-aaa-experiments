//
//
import {
  add,
  sub,
  mul,
  mad,
  cross,
  len,
  dist,
  norm,
  clamp,
  smooth,
  lerp,
  noise3,
  perp,
  anyPerp,
  rng,
  TAU,
} from './math.js';
import { unitHandle } from './straps.js';
import { Mesh } from './mesh.js';
import { FACES, faceOf } from './shape.js';
import { finish, text, PAD, WEB, LABEL, METAL, PLAIN, VELCRO, PLATE } from './fabric.js';

/*                                               */
export function unitLayout(spec) {
  const h = spec.h,
    core = spec.core,
    collar = 0.05; //
  const z0 = -h[2] + collar;
  const H = (spec.handles || []).map((d) => unitHandle(spec, d));
  //
  const feet = H.filter((U) => U.k === 0).flatMap((U) =>
    U.feet.flatMap((f) => [
      [f[1], f[2]],
      [f[1], f[2] - 0.05],
      [f[1], f[2] - 0.1],
    ]),
  );
  let bay = null,
    best = -1e9;
  const bh = 0.042,
    bw = 0.07;
  for (let y = -h[1] + 0.03 + bh; y <= h[1] - 0.03 - bh + 1e-6; y += 0.02)
    for (let z = z0 + 0.015 + bw; z <= core - 0.015 - bw + 1e-6; z += 0.01) {
      let gap = 1;
      for (const [fy, fz] of feet)
        gap = Math.min(gap, Math.hypot(Math.max(0, Math.abs(fy - y) - bh), Math.max(0, Math.abs(fz - z) - bw)));
      const sc = Math.min(gap, 0.06) * 10 - 0.3 * (y + h[1]);
      if (sc > best) {
        best = sc;
        bay = { y0: y - bh, y1: y + bh, z0: z - bw, z1: z + bw };
      }
    }
  bay ||= { y0: -h[1] + 0.03, y1: -h[1] + 0.03 + 2 * bh, z0: z0 + 0.02, z1: core - 0.02 };
  return { h, core, collar, z0, bay, H };
}

/* 
                                                                                                       
                                                                                                     
                                                                                               
 */
export function unitFolds(spec, L = unitLayout(spec)) {
  const { h, core, z0 } = L,
    R = rng(Math.floor((spec.seed ?? 3) * 100) + 7),
    pull = [],
    press = [];
  const thick = h[2] - core;
  for (const U of L.H) {
    const dirZ = U.grip[2] > core ? -1 : 1;
    U.feet.forEach((f, i) => {
      if (i === 1 && R() < 0.5) return;
      const away = Math.sign(f[U.o] - U.feet[1 - i][U.o]) || 1,
        m = 1 + (R() < 0.6 ? 1 : 0);
      for (let j = 0; j < m; j++) {
        const ang = away * (0.4 + R() * 0.6 + j * 0.6);
        pull.push({
          face: U.face,
          w: f[U.o],
          z: f[2],
          dw: Math.sin(ang),
          dz: dirZ * Math.cos(ang),
          L: 0.07 + R() * 0.08,
          amp: 0.004 + R() * 0.003,
          wd: 0.013 + R() * 0.008,
        });
      }
    });
  }
  //
  for (const s of spec.straps)
    for (const d of [-1, 1])
      if (R() < 0.75) {
        pull.push({
          face: '+y',
          w: s * h[0] + d * spec.strapW * 0.6,
          z: lerp(z0, core, 0.3) + (R() - 0.5) * 0.03,
          dw: d * 0.9,
          dz: (R() - 0.3) * 0.7,
          L: 0.06 + R() * 0.07,
          amp: 0.004 + R() * 0.003,
          wd: 0.014,
        });
      }
  //
  for (const face of ['+x', '-x', '+y', '-y']) {
    const half = face[1] === 'x' ? h[1] : h[0],
      m = face[1] === 'x' ? 2 : 3;
    for (let i = 0; i < m; i++) {
      const c = lerp(-half * 0.7, half * 0.7, (i + 0.2 + R() * 0.6) / m);
      press.push({
        face,
        w: c,
        L: 0.07 + R() * 0.09,
        z: core + thick * (0.35 + R() * 0.3),
        tilt: (R() - 0.5) * 0.4,
        amp: 0.006 + R() * 0.006,
        wd: 0.018 + R() * 0.01,
      });
    }
  }
  return { pull, press };
}
const faceAt = (q, h) => {
  const ex = Math.abs(q[0]) / h[0],
    ey = Math.abs(q[1]) / h[1];
  return ex >= ey ? [q[0] > 0 ? '+x' : '-x', q[1]] : [q[1] > 0 ? '+y' : '-y', q[0]];
};
function pullAt(F, face, w, z) {
  let v = 0;
  for (const f of F.pull) {
    if (f.face !== face) continue;
    const l = Math.hypot(f.dw, f.dz),
      dw = f.dw / l,
      dz = f.dz / l,
      rw = w - f.w,
      rz = z - f.z,
      t = (rw * dw + rz * dz) / f.L;
    if (t < 0 || t > 1) continue;
    const d = (rw * -dz + rz * dw) / (f.wd * (0.7 + 0.6 * t));
    v += f.amp * Math.sin(Math.PI * t) ** 0.8 * (Math.exp(-d * d) - 0.45 * Math.exp(-((d - 1.6) ** 2)));
  }
  return v;
}
function pressAt(F, face, w, z) {
  let v = 0;
  for (const f of F.press) {
    if (f.face !== face) continue;
    const t = (w - f.w) / f.L;
    if (Math.abs(t) >= 1) continue;
    const d = (z - f.z - f.tilt * (w - f.w)) / f.wd;
    v += f.amp * (1 - t * t) ** 1.5 * (Math.exp(-d * d) - 0.6 * Math.exp(-((d + 1.5) ** 2)));
  }
  return v;
}

export function unitShape(spec) {
  const L = unitLayout(spec),
    { h, core, z0, bay } = L,
    r = spec.round;
  const straps = spec.straps.map((s) => s * h[0]);
  const folds = unitFolds(spec, L);
  const inBay = (q, m = 0) => Math.min(q[1] - bay.y0, bay.y1 - q[1], q[2] - bay.z0, bay.z1 - q[2]) + m;
  const inPad = (z) => smooth(core - 0.005, core + 0.02, z);
  const holdAt = (x) => {
    let hold = 1;
    for (const s of straps) hold = Math.min(hold, smooth(spec.strapW * 0.4, spec.strapW * 0.5 + 0.05, Math.abs(x - s)));
    return hold;
  };
  function swell(q, n) {
    const wx = n[0] * n[0],
      wy = n[1] * n[1],
      wz = n[2] * n[2];
    const gx = 1 - (q[0] / h[0]) ** 4,
      gy = 1 - (q[1] / h[1]) ** 4,
      hold = holdAt(q[0]);
    const [face, w] = faceAt(q, h),
      under = n[1] < -0.5 ? 0.4 : 1;
    //
    const gb = Math.sin(Math.PI * clamp((q[2] - z0) / (core - z0)));
    const open = 1 - wx * smooth(-0.03, -0.005, inBay(q));
    let body =
      (wx * gy * gb * 0.004 + wy * gx * gb * hold * 0.007) * under +
      pullAt(folds, face, w, q[2]) * open * (wy > 0.5 ? hold : 1) * under;
    body -= wx * 0.012 * smooth(-0.005, 0.01, inBay(q));
    //
    const gp = Math.sin(Math.PI * clamp((q[2] - core) / (h[2] - core)));
    const pad = wx * gy * gp * 0.004 + wy * gx * gp * 0.004 * under + wz * gx * gy * 0.01;
    return lerp(body, pad, inPad(q[2]));
  }
  function at(q, lift = 0) {
    const rr = lerp(r, r * 1.5, inPad(q[2]));
    const k = [0, 1, 2].map((i) => clamp(q[i], -(h[i] - rr), h[i] - rr)),
      d = [q[0] - k[0], q[1] - k[1], q[2] - k[2]],
      n = norm(d);
    const o = rr + swell(q, n) + lift;
    return { p: [k[0] + n[0] * o, k[1] + n[1] * o, k[2] + n[2] * o], n };
  }
  const box = (F, u, v) => {
    const q = [0, 0, 0];
    q[F.a] = F.s * h[F.a];
    q[F.u] = F.us * u;
    q[F.v] = F.vs * v;
    return q;
  };
  const uvOf = (F, q) => [q[F.u] * F.us, q[F.v] * F.vs];
  function on(F, u, v, lift = 0) {
    const c = at(box(F, u, v), lift),
      e = 0.005,
      cl = (a, k) => clamp(a, -h[k], h[k]);
    const du = sub(at(box(F, cl(u + e, F.u), v)).p, at(box(F, cl(u - e, F.u), v)).p),
      dv = sub(at(box(F, u, cl(v + e, F.v))).p, at(box(F, u, cl(v - e, F.v))).p);
    return { p: c.p, n: norm(cross(du, dv), c.n) };
  }
  const unit = (c, lift = 0) => at([c[0] * h[0], c[1] * h[1], c[2] * h[2]], lift);
  const press = (q) => {
    const [face, w] = faceAt(q, h);
    return pressAt(folds, face, w, q[2]);
  };
  return {
    h,
    r,
    at,
    on,
    box,
    uvOf,
    unit,
    straps,
    belt: null,
    Q: null,
    edge: core,
    cell: () => 1,
    press,
    folds,
    layout: L,
  };
}

/*                            */
function slab(M, look, c, hs, ch, key, ex = [1, 0, 0], ey = [0, 1, 0], ez = [0, 0, 1]) {
  const W = (p) => [0, 1, 2].map((i) => c[i] + ex[i] * p[0] + ey[i] * p[1] + ez[i] * p[2]),
    D = (p) => [0, 1, 2].map((i) => ex[i] * p[0] + ey[i] * p[1] + ez[i] * p[2]);
  const S = hs.map((v) => [-v, -v + ch, v - ch, v]);
  for (let a = 0; a < 3; a++)
    for (const s of [-1, 1]) {
      const b = (a + 1) % 3,
        d = (a + 2) % 3;
      M.grid(look, 3, 3, (i, j) => {
        const q = [0, 0, 0];
        q[a] = s * hs[a];
        q[b] = S[b][i];
        q[d] = S[d][j];
        const k = q.map((v, m) => clamp(v, -hs[m] + ch, hs[m] - ch)),
          n = norm(sub(q, k));
        return [W(mad(k, n, ch)), D(n), q[b], q[d], key];
      });
    }
}

export function unitMesh(spec, shape, straps, o, addStraps) {
  const { h, core, collar, z0, bay, H: HS } = shape.layout,
    M = new Mesh(),
    lod = o.lod ?? 0;
  const K = (p, fold = 0) => ({ p, wr: 1, puff: 0, fold });
  const rigid = { p: [0, 0, -h[2] * 0.5], rigid: true };
  FACES.forEach((F, i) => {
    let v = 0;
    if (F.u === 2) v = 1 | (F.us > 0 ? 4 : 0);
    else if (F.v === 2) v = 2 | (F.vs > 0 ? 4 : 0);
    M.look(
      'cloth' + F.id,
      finish(PAD, spec.cloth, { rough: 0.9, v: 8 | v, a: 17 + i * 31, e: [h[F.u], h[F.v], 0.5, spec.pad] }),
    );
    M.look(
      'cush' + F.id,
      finish(PAD, spec.cushion, { rough: 0.92, v, a: 23 + i * 31, e: [h[F.u], h[F.v], 0.3, spec.pad] }),
    );
  });
  M.look('web', finish(WEB, spec.web, { rough: 0.88, e: [spec.strapW / 2, 0.3, 0, 0] }));
  M.look('handle', finish(METAL, [0.85, 0.62, 0.28], { rough: 0.32 }));
  M.look('grip', finish(WEB, spec.grip, { rough: 0.85, e: [0.013, 0, 0, 0] }));
  M.look('trim', finish(WEB, spec.trim, { rough: 0.9, e: [0.012, 0, 0, 0] }));
  M.look(
    'seamc',
    finish(
      WEB,
      spec.cloth.map((c) => c * 0.82),
      { rough: 0.9, e: [0.007, 0, 0, 0] },
    ),
  );
  M.look(
    'seam',
    finish(
      WEB,
      spec.cushion.map((c) => c * 0.7),
      { rough: 0.9, e: [0.008, 0, 0, 0] },
    ),
  );
  M.look('band', finish(WEB, spec.band, { rough: 0.88, e: [0.014, 0, 0, 0] }));
  M.look('metal', finish(METAL, [0.66, 0.67, 0.69], { rough: 0.34 }));
  M.look('plate', finish(PLATE, [0.56, 0.57, 0.6], { rough: 0.4, e: [0.3, 0.2, 0, 0] }));
  M.look('anod', finish(METAL, [0.2, 0.21, 0.23], { rough: 0.42 }));
  M.look('gold', finish(METAL, [0.85, 0.62, 0.28], { rough: 0.32 }));
  M.look('blue', finish(METAL, [0.15, 0.3, 0.6], { rough: 0.38 }));
  M.look('dark', finish(PLAIN, [0.05, 0.05, 0.055], { rough: 0.5 }));
  M.look('yellow', finish(PLAIN, [0.85, 0.6, 0.05], { rough: 0.5 }));
  M.look(
    'velcro',
    finish(
      VELCRO,
      spec.cloth.map((c) => c * 0.8),
      { rough: 0.95 },
    ),
  );
  //
  const across = (k, n) => {
    const r = spec.round,
      out = [-h[k], -h[k] + r * 0.4];
    for (let i = 0; i <= n; i++) out.push(lerp(-h[k] + r, h[k] - r, i / n));
    out.push(h[k] - r * 0.4, h[k]);
    return out;
  };
  const sx = across(0, [22, 12, 4][lod]);
  let sy = across(1, [16, 9, 3][lod]);
  const nb = [10, 4, 1][lod],
    zb = [];
  for (let i = 0; i <= nb; i++) zb.push(lerp(z0, core, i / nb));
  const zp = [],
    pz = [9, 5, 2][lod];
  for (let i = 0; i <= pz; i++) zp.push(lerp(core, h[2] - 0.03, i / pz));
  zp.push(h[2] - 0.012, h[2]);
  const insert = (A, add) =>
    [...A.filter((v, i) => i < 2 || i > A.length - 3 || add.every((w) => Math.abs(w - v) > 0.008)), ...add].sort(
      (a, b) => a - b,
    );
  if (lod < 2) sy = insert(sy, [bay.y0 - 0.006, bay.y0 + 0.01, bay.y1 - 0.01, bay.y1 + 0.006]);
  const zb2 =
    lod < 2
      ? [
          ...zb.filter((z) => z === z0 || z === core || (Math.abs(z - bay.z0) > 0.012 && Math.abs(z - bay.z1) > 0.012)),
          bay.z0 - 0.006,
          bay.z0 + 0.01,
          bay.z1 - 0.01,
          bay.z1 + 0.006,
        ].sort((a, b) => a - b)
      : zb;
  const shell = (look, F, A, B) => {
    const su = A.map((v) => v * F.us),
      sv = B.map((v) => v * F.vs);
    M.grid(look + F.id, su.length - 1, sv.length - 1, (i, j) => {
      const { p, n } = shape.on(F, su[i], sv[j]),
        q = shape.box(F, su[i], sv[j]);
      const ao = 0.82 + 0.18 * smooth(0, 0.04, Math.min(h[F.u] - Math.abs(q[F.u]), h[F.v] - Math.abs(q[F.v])));
      const fold = look === 'cush' && lod < 2 && F.a !== 2 ? shape.press(q) : 0;
      return [p, n, su[i], sv[j], K(p, fold), ao];
    });
  };
  for (const F of FACES) {
    if (F.id === '-z') continue;
    if (F.id === '+z') {
      shell('cush', F, sx, sy);
      continue;
    }
    const other = F.a === 0 ? sy : sx;
    for (const [look, Z] of [
      ['cloth', zb2],
      ['cush', zp],
    ])
      F.u === 2 ? shell(look, F, Z, other) : shell(look, F, other, Z);
  }
  //
  const ribbon = (look, qs, w, lift = 0.005, thick = 0.004) => {
    const C = qs.map((q) => shape.at(q, lift)),
      L = [0];
    for (let i = 1; i < C.length; i++) L.push(L[i - 1] + len(sub(C[i].p, C[i - 1].p)));
    const prof =
      lod > 1
        ? [
            [-1, 0],
            [1, 0],
          ]
        : [
            [-1, -1.5],
            [-0.9, 0],
            [0.9, 0],
            [1, -1.5],
          ];
    M.grid(look, prof.length - 1, C.length - 1, (i, j) => {
      const t = norm(sub(C[Math.min(C.length - 1, j + 1)].p, C[Math.max(0, j - 1)].p)),
        n = C[j].n,
        a = norm(cross(t, n)),
        [x, y] = prof[i];
      const p = mad(mad(C[j].p, a, (x * w) / 2), n, y * thick);
      return [p, norm(mad(n, a, y < 0 ? x * 0.8 : 0)), (x * w) / 2, L[j], K(p)];
    });
  };
  const ringZ = (z, n) => {
    const out = [],
      per4 = 4 * (h[0] + h[1]);
    for (let i = 0; i <= n; i++) {
      let s = (i / n) * per4,
        x,
        y;
      if (s < 2 * h[0]) {
        x = -h[0] + s;
        y = h[1];
      } else if ((s -= 2 * h[0]) < 2 * h[1]) {
        x = h[0];
        y = h[1] - s;
      } else if ((s -= 2 * h[1]) < 2 * h[0]) {
        x = h[0] - s;
        y = -h[1];
      } else {
        s -= 2 * h[0];
        x = -h[0];
        y = -h[1] + s;
      }
      out.push([x, y, z]);
    }
    return out;
  };
  const patch = (look, F, cu, cv, w, hh, lift = 0.004, uv01 = true, key) => {
    const nu = lod ? 2 : Math.max(2, Math.ceil(w / 0.04)),
      nv = lod ? 2 : Math.max(2, Math.ceil(hh / 0.04));
    M.grid(look, nu, nv, (i, j) => {
      const a = i / nu,
        b = j / nv,
        { p, n } = shape.on(F, cu + (a - 0.5) * w, cv + (b - 0.5) * hh, lift);
      return [p, n, uv01 ? a : a * w, uv01 ? b : b * hh, key || K(p)];
    });
  };
  //
  const nl = [72, 40, 24][lod];
  for (const x of shape.straps) {
    for (const s of [1, -1]) {
      const qs = [],
        m = [16, 8, 3][lod];
      for (let i = 0; i <= m; i++) qs.push([x, s * h[1], lerp(z0, core, i / m)]);
      ribbon('web', qs, spec.strapW, s > 0 ? 0.008 : 0.005, 0.005);
      for (const z of [z0 - 0.012, core - 0.004])
        slab(
          M,
          'metal',
          [x, s * (h[1] + (s > 0 ? 0.006 : 0.003)), z],
          [spec.strapW * 0.62, s > 0 ? 0.008 : 0.005, 0.016],
          0.003,
          rigid,
        );
    }
    //
    const c = shape.at([x, h[1], lerp(z0, core, 0.3)], 0.014).p;
    slab(M, 'gold', c, [spec.strapW * 0.66, 0.009, 0.03], 0.003, rigid);
    if (lod < 2) slab(M, 'anod', add(c, [0, 0.01, 0.004]), [spec.strapW * 0.45, 0.004, 0.017], 0.002, rigid);
  }
  //
  {
    const qs = [],
      m = [20, 10, 4][lod],
      zc = lerp(z0, core, 0.78);
    for (let i = 0; i <= m; i++) qs.push([lerp(-h[0], h[0], i / m), h[1], zc]);
    ribbon('web', qs, spec.strapW * 0.8, 0.011, 0.005);
  }
  ribbon('band', ringZ(core, nl), 0.03, 0.007, 0.005);
  ribbon('trim', ringZ(z0 + 0.012, nl), 0.024, 0.005, 0.004);
  //
  if (lod < 2) {
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const pts = [];
        for (let i = 0; i <= 6; i++) pts.push(shape.at([a * h[0], b * h[1], lerp(z0, core, i / 6)], -0.001).p);
        M.tube('trim', pts, 0.009, 5, () => rigid);
        const pp = [];
        for (let i = 0; i <= 8; i++)
          pp.push(shape.at([a * h[0], b * h[1], lerp(core + 0.01, h[2] - 0.012, i / 8)], -0.003).p);
        M.tube('seam', pp, 0.007, 5, (j) => K(pp[j]));
      }
    const pts = ringZ(h[2] - 0.006, nl).map((q) => shape.at(q, -0.003).p);
    M.tube('seam', pts, 0.011, 6, (j) => K(pts[j]));
    //
    for (const s of [-1, 1]) {
      const qs = [],
        y = (bay.y0 + bay.y1) / 2 < 0 ? h[1] * 0.62 : -h[1] * 0.62;
      for (let i = 0; i <= 10; i++) qs.push([s * h[0], y, lerp(z0 + 0.02, core - 0.015, i / 10)]);
      ribbon('seamc', qs, 0.014, 0.003, 0.003);
    }
    const qs = [];
    for (let i = 0; i <= 8; i++) qs.push([0.025, h[1], lerp(z0 + 0.02, lerp(z0, core, 0.7), i / 8)]);
    ribbon('seamc', qs, 0.014, 0.004, 0.004);
  }
  //
  const zc = -h[2] + collar / 2;
  slab(M, 'plate', [0, 0, zc], [h[0] + 0.004, h[1] + 0.003, collar / 2 + 0.004], 0.01, rigid);
  const zf = -h[2] - 0.004,
    back = [0, 0, -1],
    seg = [14, 10, 6][lod];
  slab(M, 'anod', [0, 0, zf], [h[0] - 0.05, h[1] - 0.05, 0.003], 0.002, rigid);
  for (const s of [-1, 1]) {
    const c = [s * 0.15, 0.04, zf];
    slab(M, 'metal', add(c, [0, 0, -0.006]), [0.07, 0.05, 0.008], 0.004, rigid);
    for (const d of [-1, 1]) {
      const p = add(c, [d * 0.032, 0, -0.012]);
      M.lathe(
        s > 0 ? 'gold' : 'blue',
        p,
        back,
        [
          [0, 0.024],
          [0.016, 0.024],
          [0.02, 0.02],
          [0.02, 0.016],
        ],
        seg,
        rigid,
      );
      M.lathe(
        'dark',
        p,
        back,
        [
          [0.02, 0.016],
          [0.012, 0.015],
          [0.012, 0],
        ],
        seg,
        rigid,
      );
    }
    M.lathe(
      'metal',
      [s * (h[0] - 0.09), -h[1] + 0.1, zf],
      back,
      [
        [0, 0.022],
        [0.008, 0.022],
        [0.01, 0.012],
        [0.028, 0.012],
        [0.036, 0.004],
        [0.036, 0],
      ],
      seg,
      rigid,
    );
  }
  M.lathe(
    'metal',
    [0, -0.1, zf],
    back,
    [
      [0, 0.04],
      [0.015, 0.04],
      [0.02, 0.03],
      [0.03, 0.03],
      [0.03, 0.018],
    ],
    seg,
    rigid,
  );
  M.lathe(
    'dark',
    [0, -0.1, zf],
    back,
    [
      [0.03, 0.018],
      [0.02, 0.016],
      [0.02, 0],
    ],
    6,
    rigid,
  );
  if (lod < 2) {
    for (let i = 0; i < 6; i++)
      for (const s of [-1, 1])
        M.lathe(
          'anod',
          [lerp(-h[0] + 0.025, h[0] - 0.025, i / 5), s * (h[1] - 0.022), zf],
          back,
          [
            [0, 0.008],
            [0.005, 0.008],
            [0.005, 0],
          ],
          6,
          rigid,
        );
    for (const s of [-1, 1])
      for (let i = 0; i < 5; i++)
        M.box(
          'dark',
          [s * (h[0] + 0.004), lerp(-0.14, 0.14, i / 4), zc],
          [0.0015, 0.022, 0.008],
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
          rigid,
        );
  }
  //
  if (lod < 2) {
    for (const s of [-1, 1]) {
      slab(M, 'metal', [s * 0.05, 0.06, zf - 0.006], [0.008, 0.12, 0.006], 0.002, rigid);
      slab(M, 'metal', [s * 0.17, -0.04, zf - 0.006], [0.11, 0.008, 0.006], 0.002, rigid);
      for (let i = 0; i < 5; i++)
        M.box(
          'dark',
          [s * 0.14, -0.08 - i * 0.022, zf - 0.004],
          [0.06, 0.005, 0.002],
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
          rigid,
        );
      slab(M, 'yellow', [s * 0.15, 0.13, zf - 0.005], [0.06, 0.012, 0.003], 0.001, rigid);
    }
    slab(M, 'metal', [0, 0.12, zf - 0.008], [0.03, 0.05, 0.008], 0.003, rigid);
    M.lathe(
      'gold',
      [0, -0.1, zf],
      back,
      [
        [0.02, 0.012],
        [0.028, 0.012],
        [0.028, 0],
      ],
      6,
      rigid,
    );
  }
  //
  const by = (bay.y0 + bay.y1) / 2,
    bz = (bay.z0 + bay.z1) / 2,
    bh = (bay.y1 - bay.y0) / 2,
    bw = (bay.z1 - bay.z0) / 2;
  for (const s of [-1, 1]) {
    const n = [s, 0, 0],
      x = s * (h[0] - 0.004),
      f = x + s * 0.01;
    slab(M, 'plate', [x, by, bz], [0.01, bh, bw], 0.004, rigid);
    if (lod < 2) {
      slab(M, 'anod', [f, by, bz], [0.002, bh * 0.7, bw * 0.82], 0.0015, rigid);
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          M.lathe(
            'anod',
            [f, by + a * (bh - 0.009), bz + b * (bw - 0.009)],
            n,
            [
              [0, 0.005],
              [0.004, 0.005],
              [0.004, 0],
            ],
            6,
            rigid,
          );
    }
    [
      [-0.42, 'gold', 0.018],
      [0.4, 'blue', 0.016],
    ].forEach(([u, look, r]) => {
      const p = [f, by, bz + u * bw];
      M.lathe(
        'metal',
        p,
        n,
        [
          [0, r * 1.3],
          [0.006, r * 1.3],
          [0.006, r],
        ],
        6,
        rigid,
      );
      M.lathe(
        look,
        p,
        n,
        [
          [0.006, r],
          [0.02, r],
          [0.023, r * 0.86],
          [0.023, r * 0.7],
        ],
        seg,
        rigid,
      );
      M.lathe(
        'dark',
        p,
        n,
        [
          [0.023, r * 0.7],
          [0.016, r * 0.66],
          [0.016, 0],
        ],
        seg,
        rigid,
      );
    });
  }
  //
  HS.forEach((U, hi) => {
    const { k, o: oa, fn } = U,
      sg = fn[k];
    const dims = (a, b, c) => {
      const v = [0, 0, 0];
      v[k] = a;
      v[oa] = b;
      v[2] = c;
      return v;
    };
    const at = (a, b, c) => {
      const v = [0, 0, 0];
      v[k] = sg * (h[k] + a);
      v[oa] = b;
      v[2] = c;
      return v;
    };
    const key = { mount: hi };
    const beam = (look, p, q, hw, ht, kk, side) => {
      const d = sub(q, p),
        l = len(d);
      if (l < 0.003) return;
      const ez = mul(d, 1 / l),
        ex = norm(perp(side, ez), anyPerp(ez)),
        ey = cross(ez, ex);
      if (lod > 1) M.box(look, mix3(p, q), [hw, ht, l / 2 + 0.004], ex, ey, ez, kk);
      else slab(M, look, mix3(p, q), [hw, ht, l / 2 + 0.004], 0.003, kk, ex, ey, ez);
    };
    const [P0, P1] = U.posts,
      one = Math.abs(P0.foot[oa] - P1.foot[oa]) < 0.03;
    for (const P of U.posts) {
      const fo = P.foot[oa],
        fz = P.foot[2];
      //
      const lo = one ? Math.min(P0.foot[2], P1.foot[2]) : fz,
        hi3 = one ? Math.max(P0.foot[2], P1.foot[2]) : fz;
      const za = Math.max(-h[2] + 0.01, lo - 0.09),
        zb3 = Math.min(core + 0.01, hi3 + 0.03);
      if (!one || P === P0) {
        slab(M, 'anod', at(0.005, fo, (za + zb3) / 2), dims(0.006, 0.014, (zb3 - za) / 2), 0.002, rigid);
        if (lod < 2)
          for (const z of [za + 0.012, zb3 - 0.012])
            M.lathe(
              'metal',
              at(0.011, fo, z),
              fn,
              [
                [0, 0.006],
                [0.004, 0.006],
                [0.004, 0],
              ],
              6,
              rigid,
            );
      }
      //
      const base = at(0.018, fo, fz),
        knee = at(0.018, P.knee[oa], P.knee[2]);
      slab(M, 'gold', base, dims(0.007, 0.018, 0.02), 0.003, key);
      if (dist(base, knee) > 0.012) beam('gold', base, knee, 0.006, 0.009, key, fn);
      //
      const tip = P.tip,
        d = sub(tip, knee),
        l = len(d);
      slab(M, 'gold', knee, dims(0.007, 0.015, 0.015), 0.003, key);
      if (l > 0.004) {
        const ez = mul(d, 1 / l);
        M.lathe(
          'gold',
          knee,
          ez,
          [
            [0, 0.017],
            [Math.min(0.015, l * 0.4), 0.011],
            [l + 0.004, 0.011],
            [l + 0.004, 0],
          ],
          lod > 1 ? 5 : 8,
          key,
        );
      }
    }
    //
  });
  //
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      slab(M, 'anod', [a * (h[0] - 0.012), b * (h[1] - 0.014), core - 0.012], [0.022, 0.02, 0.03], 0.006, rigid);
      slab(M, 'anod', [a * (h[0] - 0.014), b * (h[1] - 0.016), -h[2] + 0.03], [0.024, 0.022, 0.036], 0.006, rigid);
    }
  //
  {
    const c = [0.1, h[1] + 0.004, lerp(z0, core, 0.42)];
    slab(M, 'plate', c, [0.05, 0.006, 0.05], 0.003, rigid);
    M.lathe(
      'metal',
      add(c, [0, 0.005, 0]),
      [0, 1, 0],
      [
        [0, 0.036],
        [0.008, 0.036],
        [0.012, 0.03],
        [0.012, 0.02],
      ],
      seg,
      rigid,
    );
    M.lathe(
      'dark',
      add(c, [0, 0.005, 0]),
      [0, 1, 0],
      [
        [0.012, 0.02],
        [0.006, 0.018],
        [0.006, 0],
      ],
      6,
      rigid,
    );
    if (lod < 2) {
      slab(M, 'yellow', add(c, [0.0, 0.007, -0.044]), [0.04, 0.002, 0.005], 0.001, rigid);
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          M.lathe(
            'anod',
            add(c, [a * 0.04, 0.006, b * 0.04]),
            [0, 1, 0],
            [
              [0, 0.005],
              [0.004, 0.005],
              [0.004, 0],
            ],
            6,
            rigid,
          );
    }
  }
  //
  const lw = 0.17,
    lh = 0.1;
  M.look('label', finish(LABEL, spec.grip, { a: text(spec.label), v: 0, e: [lw, lh, 0, 0] }));
  M.look('tag', finish(LABEL, [0.85, 0.62, 0.08], { a: text(spec.tag), v: 1, e: [0.09, 0.045, 0, 0] }));
  M.look('stencil', finish(LABEL, spec.cloth, { a: text(spec.label), v: 2, e: [0.14, 0.055, 0, 0] }));
  const top = faceOf('+y'),
    zm = lerp(z0, core, 0.36);
  patch('label', top, -0.08, -zm, lw, lh, 0.012, true, rigid);
  //
  {
    const feet = HS.filter((U) => U.k === 0).flatMap((U) => U.feet.map((f) => f[1]));
    let ty = null,
      tg = 0;
    for (let y = -h[1] + 0.07; y <= h[1] - 0.07; y += 0.01) {
      const g = Math.min(Math.max(0, Math.abs(y - by) - bh), ...feet.map((f) => Math.abs(f - y)));
      if (g > tg) {
        tg = g;
        ty = y;
      }
    }
    if (tg > 0.05)
      for (const id of ['+x', '-x']) {
        const F = faceOf(id);
        patch(id === '+x' ? 'tag' : 'stencil', F, ((z0 + core) / 2 + 0.01) * F.us, ty, 0.12, 0.055, 0.01, true, rigid);
      }
  }
  patch('velcro', faceOf('-y'), 0, zm, 0.2, 0.06, 0.004, false, rigid);
  //
  if (spec.ring) {
    const c = shape.unit(spec.ring, 0.004),
      t = norm(perp([0, 1, 0], c.n), anyPerp(c.n)),
      pts = [],
      key = rigid;
    if (spec.retractor) {
      //
      M.lathe(
        'anod',
        mad(c.p, c.n, -0.006),
        c.n,
        [
          [0, 0.036],
          [0.01, 0.036],
          [0.013, 0.03],
        ],
        seg,
        key,
      );
      M.lathe(
        'yellow',
        mad(c.p, c.n, -0.006),
        c.n,
        [
          [0.013, 0.03],
          [0.03, 0.03],
          [0.036, 0.024],
          [0.036, 0.014],
        ],
        seg,
        key,
      );
      M.lathe(
        'metal',
        mad(c.p, c.n, -0.006),
        c.n,
        [
          [0.036, 0.014],
          [0.046, 0.012],
          [0.046, 0],
        ],
        8,
        key,
      );
    } else {
      for (let i = 0; i <= 10; i++) {
        const a = (i / 10) * Math.PI;
        pts.push(mad(mad(c.p, t, Math.cos(a) * 0.025), c.n, Math.sin(a) * 0.03));
      }
      M.tube('metal', pts, 0.005, 5, () => key);
    }
  }
  addStraps(M);
  return M.build(o.name || 'soft-bag-' + spec.kind);
}
const mix3 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
