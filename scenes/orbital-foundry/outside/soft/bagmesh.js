import * as __L1 from '../../lib/l1snap.js';
//
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  clamp,
  smooth,
  lerp,
  noise3,
  perp,
  anyPerp,
  TAU,
} from './math.js';
import { Mesh, deformer } from './mesh.js';
import { FACES, faceOf } from './shape.js';
import { unitMesh } from './unit.js';
import { finish, text, CLOTH, QUILT, WEB, LABEL, METAL, ZIP, PLAIN, VELCRO } from './fabric.js';

export function bagLooks(M, spec, Q) {
  const h = spec.h;
  FACES.forEach((F, i) => {
    let v = 0;
    if (F.u === 2) v = 1 | (F.us > 0 ? 4 : 0);
    else if (F.v === 2) v = 2 | (F.vs > 0 ? 4 : 0);
    if (Q) {
      M.look(
        'cloth' + F.id,
        finish(QUILT, spec.cloth, {
          rough: 0.72,
          v,
          a: 17 + i * 31 + (spec.seed | 0),
          e: [h[F.u], h[F.v], Q[F.u].c, Q[F.v].c],
        }),
      );
      if (spec.cushion)
        M.look(
          'cush' + F.id,
          finish(QUILT, spec.cushion, {
            rough: 0.72,
            v,
            a: 17 + i * 31 + (spec.seed | 0),
            e: [h[F.u], h[F.v], Q[F.u].c, Q[F.v].c],
          }),
        );
    } else
      M.look(
        'cloth' + F.id,
        finish(CLOTH, spec.cloth, { rough: 0.88, v, a: 17 + i * 31 + (spec.seed | 0), e: [h[F.u], h[F.v], 1, 0] }),
      );
  });
  M.look('web', finish(WEB, spec.web, { rough: 0.85, e: [spec.strapW / 2, 0.32, 0, 0] }));
  M.look('handle', finish(WEB, spec.web, { rough: 0.85, e: [0.02, 0, 0, 0] }));
  M.look('grip', finish(WEB, spec.grip, { rough: 0.8, e: [0.022, 0, 0, 0] }));
  M.look('trim', finish(PLAIN, spec.trim, { rough: 0.88, e: [0.3, 0, 0, 0] }));
  M.look('zip', finish(ZIP, [0.3, 0.3, 0.3], { rough: 0.8 }));
  M.look('metal', finish(METAL, [0.62, 0.62, 0.63], { rough: 0.35 }));
  M.look('dark', finish(PLAIN, [0.06, 0.06, 0.065], { rough: 0.5 }));
  M.look(
    'velcro',
    finish(
      VELCRO,
      spec.cloth.map((c) => c * 0.8),
      { rough: 0.95 },
    ),
  );
}

/*                                                                                       */
export function bagMesh(spec, shape, straps, o = {}) {
  if (spec.unit) {
    const built = unitMesh(spec, shape, straps, o, (M) => addStraps(M, straps, o.lod ?? 0));
    return { ...built, bind: (rec, srec) => bindBag(built, spec, rec, straps, srec, o) };
  }
  const h = spec.h,
    M = new Mesh(),
    lod = o.lod ?? 0,
    res = [0.03, 0.05, 0.09][lod] * (spec.kind === 'cargo' ? 1 : 0.8);
  bagLooks(M, spec, shape.Q);
  M.look('gold', finish(METAL, [0.8, 0.6, 0.3], { rough: 0.38 }));
  const seg = (L) => Math.max(3, Math.round(L / res));
  //
  const K = (p, wr = 1, puff = 0) => ({ p, wr, puff });
  //
  const samp = (H, n) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const u = (i / n) * 2 - 1;
      return H * (0.75 * u + 0.25 * Math.sin((u * Math.PI) / 2));
    });
  const qsamp = (k) => {
    const q = shape.Q[k],
      per = [4, 2, 1][lod] + (k === 2 && !lod ? 1 : 0),
      o = [-h[k], -(h[k] + q.o) / 2];
    for (let i = 0; i <= q.n * per; i++) o.push(-q.o + (i / per) * q.c);
    o.push((h[k] + q.o) / 2, h[k]);
    return o;
  };
  const S = h.map((H, k) => (shape.Q && lod < 2 ? qsamp(k) : samp(H, seg(2 * H * (k === 2 && lod === 0 ? 1.5 : 1)))));
  if (shape.edge != null && lod >= 2)
    S[2] = [...S[2].filter((z) => Math.abs(z - shape.edge) > 0.03), shape.edge].sort((a, b) => a - b);
  const shell = (look, F, su, sv) =>
    M.grid(look + F.id, su.length - 1, sv.length - 1, (i, j) => {
      const u = su[i],
        v = sv[j],
        { p, n } = shape.on(F, u, v),
        d = Math.min(h[F.u] - Math.abs(u), h[F.v] - Math.abs(v));
      const seam =
        shape.Q && lod < 2 ? 0.62 + 0.38 * Math.min(shape.cell(F.u, u * F.us), shape.cell(F.v, v * F.vs)) : 1;
      let puff = shape.Q && lod < 2 && F.a !== 2 ? Math.min(shape.cell(F.u, u * F.us), shape.cell(F.v, v * F.vs)) : 0;
      if (puff && F.a === 1)
        for (const x of shape.straps) puff *= smooth(spec.strapW * 0.6, spec.strapW * 0.6 + 0.05, Math.abs(p[0] - x));
      return [p, n, u, v, K(p, 1, puff), (0.72 + 0.28 * smooth(0, 0.06, d)) * seam];
    });
  for (const F of FACES) {
    const su = S[F.u],
      sv = S[F.v];
    if (shape.edge == null || F.id === '-z') shell('cloth', F, su, sv);
    else if (F.id === '+z') shell('cush', F, su, sv);
    else {
      const alongU = F.u === 2,
        sg = alongU ? F.us : F.vs,
        A = alongU ? su : sv,
        cut = A.findIndex((z) => Math.abs(z - shape.edge * sg) < 1e-6);
      const lo = A.slice(0, cut + 1),
        hi = A.slice(cut);
      for (const [part, look] of [
        [lo, sg > 0 ? 'cloth' : 'cush'],
        [hi, sg > 0 ? 'cush' : 'cloth'],
      ])
        shell(look, F, alongU ? part : su, alongU ? sv : part);
    }
  }
  //
  /*                                                                                              */
  const ribbon = (look, qs, across, w, lift = 0.006, thick = 0.004, wr = 1) => {
    const C = qs.map((q) => shape.at(q, lift));
    let s = 0;
    const L = [0];
    for (let i = 1; i < C.length; i++) L.push((s += len(sub(C[i].p, C[i - 1].p))));
    const prof =
      lod > 1
        ? [
            [-1, 0],
            [1, 0],
          ]
        : [
            [-1, -1.6],
            [-0.92, 0],
            [0.92, 0],
            [1, -1.6],
          ];
    M.grid(look, prof.length - 1, C.length - 1, (i, j) => {
      const t = norm(sub(C[Math.min(C.length - 1, j + 1)].p, C[Math.max(0, j - 1)].p)),
        n = C[j].n,
        a = norm(cross(t, n), across);
      const [x, y] = prof[i],
        p = mad(mad(C[j].p, a, (x * w) / 2), n, y * thick),
        nn = norm(mad(n, a, y < 0 ? x * 0.8 : 0));
      return look === 'zip' ? [p, nn, L[j], x, K(p, wr)] : [p, nn, (x * w) / 2, L[j], K(p, wr)];
    });
  };
  const patch = (look, F, cu, cv, w, hh, lift = 0.004, uv01 = true, wr = 1) => {
    const nu = Math.max(1, Math.ceil(w / 0.04)),
      nv = Math.max(1, Math.ceil(hh / 0.04));
    M.grid(look, nu, nv, (i, j) => {
      const a = i / nu,
        b = j / nv,
        { p, n } = shape.on(F, cu + (a - 0.5) * w, cv + (b - 0.5) * hh, lift);
      return [p, n, uv01 ? a : a * w, uv01 ? b : b * hh, K(p, wr)];
    });
  };
  /*                                                              */
  const loop = (ax, c, n = 48, from = 0, to = 1) => {
    const A = (ax + 1) % 3,
      B = (ax + 2) % 3,
      ha = h[A],
      hb = h[B],
      per = 4 * (ha + hb),
      out = [];
    for (let i = 0; i <= n; i++) {
      let s = ((((from + ((to - from) * i) / n) % 1) + 1) % 1) * per,
        a,
        b;
      if (s < 2 * ha) {
        a = -ha + s;
        b = hb;
      } else if ((s -= 2 * ha) < 2 * hb) {
        a = ha;
        b = hb - s;
      } else if ((s -= 2 * hb) < 2 * ha) {
        a = ha - s;
        b = -hb;
      } else {
        s -= 2 * ha;
        a = -ha;
        b = -hb + s;
      }
      const q = [0, 0, 0];
      q[ax] = c;
      q[A] = a;
      q[B] = b;
      out.push(q);
    }
    return out;
  };
  const fit = (F, u, v, size, look = 'metal', lift = 0.008) => {
    const { p, n } = shape.on(F, u, v, lift),
      eu = [0, 0, 0];
    eu[F.u] = F.us;
    const x = norm(perp(eu, n)),
      y = cross(n, x);
    M.box(look, p, size, x, y, n, { p, rigid: true });
  };
  //
  if (lod < 2)
    for (let ax = 0; ax < 3; ax++)
      for (const s1 of [-1, 1])
        for (const s2 of [-1, 1]) {
          const A = (ax + 1) % 3,
            B = (ax + 2) % 3,
            n = seg(2 * h[ax] * (ax === 2 && !lod ? 1.5 : 1)),
            pts = [];
          for (let i = 0; i <= n; i++) {
            const q = [0, 0, 0];
            q[ax] = lerp(-h[ax] + shape.r * 0.3, h[ax] - shape.r * 0.3, i / n);
            q[A] = s1 * h[A];
            q[B] = s2 * h[B];
            pts.push(shape.at(q, -0.001).p);
          }
          M.tube('trim', pts, 0.006 * (spec.kind === 'cargo' ? 1 : 0.8), lod ? 4 : 5, (j) => K(pts[j], 1));
        }
  //
  const nl = [80, 40, 24][lod];
  for (const x of shape.straps)
    ribbon('web', loop(0, x, nl), [1, 0, 0], spec.strapW, shape.Q ? 0.009 : 0.006, shape.Q ? 0.007 : 0.004);
  if (shape.belt != null) ribbon('web', loop(1, shape.belt, nl), [0, 1, 0], spec.strapW * 0.9, 0.004);
  //
  if (spec.zip != null) {
    const y = spec.zip * h[1],
      per = 4 * (h[2] + h[0]);
    //
    ribbon('zip', loop(1, y, nl, 0.02, 0.8), [0, 1, 0], 0.026, 0.003, 0.002, 1);
    const q = loop(1, y, 1, 0.8, 0.8)[0],
      c = shape.at(q, 0.008),
      t = norm(cross(c.n, [0, 1, 0]));
    M.box('metal', c.p, [0.012, 0.008, 0.005], t, cross(c.n, t), c.n, { p: c.p, rigid: true });
  }
  //
  for (const id of ['+z', '-z']) {
    const F = faceOf(id);
    for (const x of shape.straps) {
      const u = x * F.us,
        v = -0.02 * h[1] + (spec.kind === 'cargo' ? 0.0 : 0.02);
      fit(F, u, v, [spec.strapW * 0.62, 0.022, 0.006], 'dark', 0.012);
      if (lod < 2) fit(F, u, v + 0.004, [spec.strapW * 0.4, 0.008, 0.004], 'metal', 0.019);
    }
  }
  //
  const big = spec.kind === 'cargo',
    lw = big ? 0.16 : 0.11,
    lh = lw * 0.62;
  M.look('label', finish(LABEL, spec.grip, { a: text(spec.label), v: 0, e: [lw, lh, 0, 0] }));
  M.look('tag', finish(LABEL, [0.85, 0.62, 0.08], { a: text(spec.tag || 'EVA'), v: 1, e: [lw * 0.7, lh * 0.5, 0, 0] }));
  M.look(
    'stencil',
    finish(LABEL, spec.cloth, {
      a: text(spec.label),
      v: 2,
      e: spec.grabs ? [lw * 0.8, lh * 0.48, 0, 0] : [lw * 1.0, lh * 0.6, 0, 0],
    }),
  );
  if (big && spec.grabs) {
    for (const id of ['+z', '-z']) {
      const F = faceOf(id);
      patch('label', F, 0, 0.055, lw, lh, 0.004);
      patch('tag', F, 0, -0.11, lw * 0.7, lh * 0.5, 0.004);
    }
    //
    M.look('band', finish(WEB, spec.band, { rough: 0.85, e: [0.012, 0, 0, 0] }));
    if (shape.edge != null) ribbon('band', loop(2, shape.edge, nl), [0, 0, 1], 0.024, 0.005, 0.003);
    //
    for (const H of spec.handles)
      if (H.hold) {
        const F = faceOf(H.face);
        for (const q of [H.a, H.b]) {
          const [u, v] = shape.uvOf(
            F,
            q.map((c, i) => c * h[i]),
          );
          patch('velcro', F, u, v, 0.05, 0.05, 0.006, false);
        }
      }
  } else if (big) {
    for (const id of ['+z', '-z']) {
      const F = faceOf(id);
      patch('label', F, 0, 0.035, lw, lh, 0.004);
      patch('velcro', F, 0, -0.045, lw * 0.9, 0.025, 0.003, false);
      if (spec.tag) patch('tag', F, -0.215 * F.us, 0.05, lw * 0.5, lh * 0.42, 0.004);
      patch('velcro', F, 0.215 * F.us, 0.05, 0.05, 0.05, 0.003, false);
    }
    for (const id of ['+x', '-x']) {
      const F = faceOf(id);
      patch('stencil', F, 0, -0.03, lw * 1.0, lh * 0.6, 0.003);
    }
    patch('label', faceOf('+y'), 0, 0, lw, lh, 0.004);
    //
    for (const id of ['+x', '-x']) {
      const F = faceOf(id);
      const qs = Array.from({ length: 13 }, (_, i) => shape.box(F, lerp(-h[2] * 0.8, h[2] * 0.8, i / 12), 0.3 * h[1]));
      ribbon('web', qs, [0, 1, 0], 0.035, 0.004);
    }
  } else {
    const F = faceOf('+z');
    patch('label', F, big ? 0 : shape.straps.length > 1 ? 0 : 0.07, 0.0, lw, lh, 0.004);
    if (spec.tag) patch('tag', faceOf('-z'), 0, 0.02, lw * 0.7, lh * 0.5, 0.004);
    patch('velcro', faceOf('+x'), 0, 0, 0.08, 0.03, 0.003, false);
  }
  //
  if (spec.ring) {
    const c = shape.unit(spec.ring, 0.004),
      t = norm(perp([0, 1, 0], c.n), anyPerp(c.n)),
      b = cross(c.n, t),
      pts = [];
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI;
      pts.push(mad(mad(c.p, t, Math.cos(a) * 0.025), c.n, Math.sin(a) * 0.03));
    }
    M.tube('metal', pts, 0.005, 5, () => ({ p: c.p, rigid: true }));
  }
  addStraps(M, straps, lod);
  const built = M.build(o.name || 'soft-bag-' + spec.kind);
  return { ...built, bind: (rec, srec) => bindBag(built, spec, rec, straps, srec, o) };
}
function addStraps(M, straps, lod) {
  //
  const div = lod ? 1 : 2;
  const prof =
    lod > 1
      ? [
          [-1, 0],
          [1, 0],
        ]
      : [
          [-1, 0],
          [-0.8, 1],
          [0.8, 1],
          [1, 0],
          [0.8, -1],
          [-0.8, -1],
          [-1, 0],
        ];
  straps.forEach((St, si) => {
    const n = (St.pts.length - 1) * div;
    let L = 0;
    for (let i = 1; i < St.pts.length; i++) L += len(sub_(St.pts[i], St.pts[i - 1]));
    const parts = St.rooted
      ? [
          [0, 0.4, 'handle'],
          [0.4, 0.6, 'grip'],
          [0.6, 1, 'handle'],
        ]
      : St.grip
        ? [
            [0, 0.3, 'handle'],
            [0.3, 0.7, 'grip'],
            [0.7, 1, 'handle'],
          ]
        : [[0, 1, St.look === 'grip' ? 'grip' : 'handle']];
    for (const [u0, u1, look] of parts) {
      const m = Math.max(2, Math.round(n * (u1 - u0))),
        g = look === 'grip' && St.grip;
      M.grid(look, prof.length - 1, m, (i, j) => {
        const u = lerp(u0, u1, j / m),
          [x, y] = prof[i],
          w = St.w / 2,
          th = St.grip ? 0.0045 : 0.003;
        const key = { strap: si, u, x: x * w, y: y * th, nx: Math.abs(x) === 1 ? x : x * 0.3, ny: y === 0 ? 0 : y };
        const fr = strapFrame(St.pts, u, St.across);
        return [
          mad(mad(fr.p, fr.a, key.x), fr.n, key.y),
          norm(add(mul(fr.a, key.nx), mul(fr.n, key.ny))),
          x * w,
          u * L,
          key,
        ];
      });
    }
  });
}
const sub_ = sub;

function cr(P, u) {
  const n = P.length - 1,
    x = clamp(u) * n,
    i = Math.min(n - 1, x | 0),
    t = x - i;
  const a = P[Math.max(0, i - 1)],
    b = P[i],
    c = P[i + 1],
    d = P[Math.min(n, i + 2)];
  return [0, 1, 2].map(
    (k) =>
      0.5 *
      (2 * b[k] +
        (c[k] - a[k]) * t +
        (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
        (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t),
  );
}
function strapFrame(P, u, across) {
  const p = cr(P, u),
    t = norm(sub(cr(P, u + 0.03), cr(P, u - 0.03))),
    a = norm(perp(across, t), anyPerp(t));
  return { p, t, a, n: cross(t, a) };
}

function bindBag(built, spec, rec, straps, srec, o = {}) {
  const { model, keys, count } = built,
    R = model.mesh.positions,
    RN = model.mesh.normals,
    I = model.mesh.indices,
    lat = rec.lat,
    N3 = lat.N * 3,
    h = spec.h;
  const [sx, sy, sz] = lat.strides,
    off = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz].map((v) => v * 3);
  const bi = new Int32Array(count),
    bw = new Float32Array(count * 8),
    kind = new Uint8Array(count),
    wr = new Float32Array(count),
    ph = new Float32Array(count),
    amp = new Float32Array(count),
    wd = new Float32Array(count * 2),
    fo = new Float32Array(count);
  //
  const weld = new Int32Array(count),
    seen = new Map();
  const lam = (spec.pad ? 0.12 : 0.15) * (spec.kind === 'cargo' ? 1 : 0.75);
  const groups = new Map(),
    shellPart = model.parts.map((p) => /^soft-(cloth|cush)/.test(p.name));
  for (let v = 0; v < count; v++) {
    const k = keys[v];
    if (k.strap != null) {
      kind[v] = 2;
      const g = k.strap + ':' + k.u.toFixed(4);
      let G = groups.get(g);
      if (!G) groups.set(g, (G = { s: k.strap, u: k.u, vs: [] }));
      G.vs.push(v);
      continue;
    }
    if (k.mount != null) {
      kind[v] = 3;
      bi[v] = k.mount;
      continue;
    }
    const { i, f } = lat.bind(k.p);
    bi[v] = i * 3;
    for (let c = 0; c < 8; c++)
      bw[v * 8 + c] = (c & 1 ? f[0] : 1 - f[0]) * (c & 2 ? f[1] : 1 - f[1]) * (c & 4 ? f[2] : 1 - f[2]);
    if (k.rigid) {
      kind[v] = 1;
      continue;
    }
    wr[v] = k.wr;
    const x = R[v * 3],
      y = R[v * 3 + 1],
      z = R[v * 3 + 2],
      nz = Math.abs(RN[v * 3 + 2]);
    const n1 = noise3(x * 4 + 5, y * 4, z * 3),
      n2 = noise3(x * 3.5, y * 3.5 + 9, z * 4);
    if (spec.unit) fo[v] = k.fold || 0;
    ph[v] = spec.pad ? k.puff || 0 : (z / lam) * TAU + (n1 - 0.5) * 4 + (x * 0.6 + y) * 7;
    const az = Math.abs(z) / h[2];
    amp[v] = spec.pad ? 0.75 + 0.5 * n2 : (1 - smooth(0.75, 1.0, az)) * (0.6 + 0.8 * n2) * k.wr;
    {
      const ex = Math.max(0, Math.abs(x) - h[0] + spec.round) * Math.sign(x),
        ey = Math.max(0, Math.abs(y) - h[1] + spec.round) * Math.sign(y),
        l = Math.hypot(ex, ey);
      if (l > 1e-6) {
        wd[v * 2] = ex / l;
        wd[v * 2 + 1] = ey / l;
      } else amp[v] = 0;
    }
    const key = `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)},${shellPart[model.mesh.partIds[v]] ? 0 : model.mesh.partIds[v]}`;
    const w0 = seen.get(key);
    if (w0 === undefined) {
      seen.set(key, v);
      weld[v] = v;
    } else weld[v] = w0;
  }
  const G = [...groups.values()];
  const tri = [];
  for (let i = 0; i < I.length; i += 3)
    if (kind[I[i]] === 0) tri.push(weld[I[i]] * 3, weld[I[i + 1]] * 3, weld[I[i + 2]] * 3);
  const T = Int32Array.from(tri),
    acc = new Float32Array(count * 3);
  const accum = (P) => {
    acc.fill(0);
    for (let i = 0; i < T.length; i += 3) {
      const a = T[i],
        b = T[i + 1],
        c = T[i + 2],
        ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      acc[a] += nx;
      acc[a + 1] += ny;
      acc[a + 2] += nz;
      acc[b] += nx;
      acc[b + 1] += ny;
      acc[b + 2] += nz;
      acc[c] += nx;
      acc[c + 1] += ny;
      acc[c + 2] += nz;
    }
  };
  accum(R);
  const base = Float32Array.from(acc);
  for (let i = 0; i < count * 3; i += 3) {
    const l = Math.hypot(base[i], base[i + 1], base[i + 2]) || 1;
    base[i] /= l;
    base[i + 1] /= l;
    base[i + 2] /= l;
  }
  const D = new Float32Array(N3),
    D2 = rec.D;
  const sp = straps.map((s) => s.pts.map((p) => p.slice()));
  const pose = (t, P, N) => {
    const x = clamp(t * rec.hz, 0, rec.frames - 1),
      f0 = Math.min(rec.frames - 2, x | 0),
      u = x - f0,
      o0 = f0 * N3;
    for (let i = 0; i < N3; i++) D[i] = D2[o0 + i] + (D2[o0 + N3 + i] - D2[o0 + i]) * u;
    const fr = u < 0.5 ? f0 : f0 + 1,
      s = lerp(rec.strain[f0], rec.strain[f0 + 1], u),
      side = rec.side[fr];
    //
    const A = (lam / Math.PI) * Math.sqrt(Math.max(0, s)) * (spec.pad ? 0.4 : 0.6);
    const puffK = 0.01 * clamp(s / (spec.strain || 0.28), 0, 1.2);
    const dents = (spec.grabs ? [] : rec.dents[fr]).map((d) => ({
      c: d.c,
      n: norm(sub(d.p, d.c), norm(d.c)),
      a: 0.018 * d.w,
    }));
    straps.forEach((St, si) => {
      const n = St.pts.length,
        A0 = srec[si],
        o = f0 * n * 3;
      for (let k = 0; k < n; k++)
        for (let c = 0; c < 3; c++)
          sp[si][k][c] = A0[o + k * 3 + c] + (A0[o + n * 3 + k * 3 + c] - A0[o + k * 3 + c]) * u;
    });
    for (let v = 0; v < count; v++) {
      if (kind[v] === 2) continue;
      if (kind[v] === 3) {
        const si = bi[v],
          i = v * 3,
          q = sp[si][0],
          r0 = straps[si].pts[0];
        for (let c = 0; c < 3; c++) {
          P[i + c] = R[i + c] + q[c] - r0[c];
          N[i + c] = RN[i + c];
        }
        continue;
      }
      let dx = 0,
        dy = 0,
        dz = 0;
      const b = bi[v],
        w = v * 8;
      for (let c = 0; c < 8; c++) {
        const q = b + off[c],
          k = bw[w + c];
        dx += D[q] * k;
        dy += D[q + 1] * k;
        dz += D[q + 2] * k;
      }
      const i = v * 3,
        rx = R[i],
        ry = R[i + 1],
        rz = R[i + 2];
      if (kind[v] === 0) {
        let e = 0;
        if (A > 1e-4 && amp[v] > 0) {
          const dep = clamp((h[2] - rz * side) / (2 * h[2]));
          //
          e = spec.unit
            ? puffK * 0.5 * amp[v] * ph[v] + fo[v] * clamp(s / spec.strain, 0, 1.2)
            : spec.pad
              ? puffK * amp[v] * ph[v] * (1.3 - 0.9 * dep)
              : A * amp[v] * (1.1 - 0.5 * dep) * Math.sin(ph[v]);
        }
        dx += wd[v * 2] * e;
        dy += wd[v * 2 + 1] * e;
        for (let d = 0; d < dents.length; d++) {
          const q = dents[d],
            ex = rx - q.c[0],
            ey = ry - q.c[1],
            ez = rz - q.c[2],
            r2 = (ex * ex + ey * ey + ez * ez) / 0.004;
          if (r2 < 5) {
            const g = Math.exp(-r2) * q.a - 0.25 * q.a * Math.exp(-((r2 - 2.5) ** 2));
            dx -= q.n[0] * g;
            dy -= q.n[1] * g;
            dz -= q.n[2] * g;
          }
        }
      }
      P[i] = rx + dx;
      P[i + 1] = ry + dy;
      P[i + 2] = rz + dz;
      if (kind[v] === 1) {
        N[i] = RN[i];
        N[i + 1] = RN[i + 1];
        N[i + 2] = RN[i + 2];
      }
    }
    //
    const c = rec.chest[fr];
    if (c && !spec.unit)
      for (let v = 0; v < count; v++) {
        if (kind[v] >= 2) continue;
        const i = v * 3,
          dx = P[i] - c.c[0],
          dy = P[i + 1] - c.c[1],
          dz = P[i + 2] - c.c[2],
          w = dx * c.n[0] + dy * c.n[1] + dz * c.n[2];
        if (w > 0.004) continue;
        const a = Math.max(0, Math.abs(dx * c.x[0] + dy * c.x[1] + dz * c.x[2]) - c.w * 0.6),
          b = Math.max(0, Math.abs(dx * c.y[0] + dy * c.y[1] + dz * c.y[2]) - c.h * 0.7),
          r = Math.sqrt(a * a + b * b),
          rr = c.w * 0.5;
        if (r > rr) continue;
        const surf = -(rr - Math.sqrt(rr * rr - r * r));
        if (w < surf) {
          const d = surf - w;
          P[i] += c.n[0] * d;
          P[i + 1] += c.n[1] * d;
          P[i + 2] += c.n[2] * d;
        }
      }
    if (!globalThis.__noN) accum(P);
    if (!globalThis.__noN)
      for (let v = 0; v < count; v++) {
        if (kind[v] !== 0) continue;
        const i = v * 3,
          j = weld[v] * 3,
          l = Math.sqrt(acc[j] * acc[j] + acc[j + 1] * acc[j + 1] + acc[j + 2] * acc[j + 2]) || 1;
        //
        let nx = RN[i] + acc[j] / l - base[j],
          ny = RN[i + 1] + acc[j + 1] / l - base[j + 1],
          nz = RN[i + 2] + acc[j + 2] / l - base[j + 2];
        const m = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        N[i] = nx / m;
        N[i + 1] = ny / m;
        N[i + 2] = nz / m;
      }
    for (const g of G) {
      const fr2 = strapFrame(sp[g.s], g.u, straps[g.s].across);
      for (const v of g.vs) {
        const k = keys[v],
          i = v * 3;
        let l = 0;
        for (let c = 0; c < 3; c++) {
          P[i + c] = fr2.p[c] + fr2.a[c] * k.x + fr2.n[c] * k.y;
          N[i + c] = fr2.a[c] * k.nx + fr2.n[c] * k.ny;
          l += N[i + c] ** 2;
        }
        l = Math.sqrt(l) || 1;
        N[i] /= l;
        N[i + 1] /= l;
        N[i + 2] /= l;
      }
    }
    return clamp(s / (spec.strain || 0.3), 0, 1.5) * 400;
  };
  const bound = { pose, count };
  if (rec.frames > 1 && o.bake !== false) bound.pose = baked({ pose, count }, rec, o.bake || 30);
  bound.deform = deformer(model, bound.pose);
  return bound;
}

/*                                                                                                  */
export function baked(bound, rec, hz = 30) {
  const n = bound.count * 3,
    nf = Math.max(2, Math.round(((rec.frames - 1) / rec.hz) * hz) + 1);
  if (__L1.OPT.off || globalThis.__cfg?.keepSpent) {
    const P = new Float32Array(nf * n),
      N = new Float32Array(nf * n),
      S = new Float32Array(nf);
    const got = new Uint8Array(nf),
      one = (f) => {
        const q = globalThis.__noN ? 1 : 2;
        if (got[f] >= q) return;
        got[f] = q;
        S[f] = bound.pose(f / hz, P.subarray(f * n, f * n + n), N.subarray(f * n, f * n + n)) || 0;
      };
    if (__L1.OPT.off) for (let f = 0; f < nf; f++) one(f);
    return (t, oP, oN) => {
      const x = clamp(t * hz, 0, nf - 1),
        f = Math.min(nf - 2, x | 0),
        u = x - f,
        a = f * n,
        b = a + n;
      one(f);
      one(f + 1);
      if (globalThis.__noN) for (let i = 0; i < n; i++) oP[i] = P[a + i] + (P[b + i] - P[a + i]) * u;
      else
        for (let i = 0; i < n; i++) {
          oP[i] = P[a + i] + (P[b + i] - P[a + i]) * u;
          oN[i] = N[a + i] + (N[b + i] - N[a + i]) * u;
        }
      return S[f] + (S[f + 1] - S[f]) * u;
    };
  }
  //
  const cap = Math.min(nf, 24),
    P = new Float32Array(cap * n),
    S = new Float32Array(nf);
  let N = null,
    tmpN = null,
    clock = 0;
  const got = new Uint8Array(nf),
    at = new Int16Array(nf).fill(-1),
    held = new Int32Array(cap).fill(-1),
    age = new Float64Array(cap);
  const one = (f) => {
    const q = globalThis.__noN ? 1 : 2;
    let s = at[f];
    if (s < 0) {
      s = 0;
      for (let i = 0; i < cap; i++) {
        if (held[i] < 0) {
          s = i;
          break;
        }
        if (age[i] < age[s]) s = i;
      }
      if (held[s] >= 0) {
        at[held[s]] = -1;
        got[held[s]] = 0;
        P.fill(0, s * n, s * n + n);
        if (N) N.fill(0, s * n, s * n + n);
      }
      held[s] = f;
      at[f] = s;
    }
    age[s] = ++clock;
    if (got[f] < q) {
      got[f] = q;
      if (q === 2 && !N) N = new Float32Array(cap * n);
      S[f] =
        bound.pose(
          f / hz,
          P.subarray(s * n, s * n + n),
          N ? N.subarray(s * n, s * n + n) : (tmpN ||= new Float32Array(n)),
        ) || 0;
    }
    return s * n;
  };
  return (t, oP, oN) => {
    const x = clamp(t * hz, 0, nf - 1),
      f = Math.min(nf - 2, x | 0),
      u = x - f,
      a = one(f),
      b = one(f + 1);
    if (globalThis.__noN) for (let i = 0; i < n; i++) oP[i] = P[a + i] + (P[b + i] - P[a + i]) * u;
    else
      for (let i = 0; i < n; i++) {
        oP[i] = P[a + i] + (P[b + i] - P[a + i]) * u;
        oN[i] = N[a + i] + (N[b + i] - N[a + i]) * u;
      }
    return S[f] + (S[f + 1] - S[f]) * u;
  };
}
