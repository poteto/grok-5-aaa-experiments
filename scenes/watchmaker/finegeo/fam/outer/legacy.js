import { box as coreBox } from '../../core/forms.js';
import { TAU, clamp, mix, sstep, range, T, RY, mm, I0, inv, xp, d3, circle, sub, cross, norm } from './lib.js';
import { read, refine, spin, rmaxOf } from './turn.js';
import { soften, fill, cap, bore, mould, rows, ringOf, plate, stations, sweep, rsec } from './cut.js';
import {
  diamond,
  reeds,
  helix,
  gear,
  crossing,
  screw,
  lathe,
  carve,
  vcut,
  bead,
  cove,
  grooves,
  rings,
  faceted,
  coined,
} from './machined.js';
import { pipe, cord, bristles } from './soft.js';
import { sides, frameOn, block, roundTop, roundBot, seamAt, plinth, curl } from './joinery.js';
import { rec } from './legacyrec.js';

const NEUTRAL = {
  id: 0,
  c: [1, 1, 1],
  seed: 0,
  ao: 1,
  wear: 1,
  cav: 0,
  pol: 0,
  x: 0,
  uo: 0,
  vo: 0,
  ground: null,
  gr: 0,
};

export function adopt(ctx, groups) {
  const bySrc = new Map();
  for (const L of rec.list) {
    let l = bySrc.get(L.b);
    if (!l) bySrc.set(L.b, (l = []));
    l.push(L);
  }
  rec.list.length = 0;
  const calls = ctx.calls;
  for (const [key, b] of ctx.K.bufs) {
    if (!groups.test(key) || /triumphSolid$/.test(key)) continue;
    const q = ctx.rec.info.get(b);
    if (!q) continue;
    for (const pl of q.places) {
      const list = bySrc.get(pl.src);
      if (!list) continue;
      const holes = [];
      for (const L of list)
        for (const s of L.spans)
          if (L.mat === 'matte' && s.c.fn === 'lathe' && s.c.pr && s.c.pr.length === 2 && s.c.pr[1][0] === 0)
            holes.push({ c: s.c, p: [s.c.M[3], s.c.M[7] + s.c.pr[0][1], s.c.M[11]], r: s.c.pr[0][0] });
      for (const L of list)
        for (const s of L.spans) {
          const c = s.c;
          if (c.multi || c.flip || (c.warp && !(c.wf && L.kind === 'brushCup' && c.fn === 'lathe'))) continue;
          const id = calls.length,
            n0 = pl.n0 + L.o + s.v0,
            n1 = pl.n0 + L.o + s.v1;
          const call = {
            id,
            fn: 'L.' + c.fn,
            a: [c, { kind: L.kind, mat: L.mat, cls: L.id, n0, n1, holes, st: L.st }],
            M: mm(L.M, c.M),
            st: { ...NEUTRAL, batch: L.st.batch },
            st1: L.st,
            lod: L.lod,
            group: L.group,
            up: null,
            kids: null,
          };
          calls.push(call);
          q.own.fill(id, n0, n1);
        }
    }
  }
}

function affine(P, idx, get, ch) {
  const A = new Float64Array(16),
    B = new Float64Array(4 * ch);
  let cx = 0,
    cy = 0,
    cz = 0;
  for (const i of idx) {
    cx += P[i * 3];
    cy += P[i * 3 + 1];
    cz += P[i * 3 + 2];
  }
  cx /= idx.length;
  cy /= idx.length;
  cz /= idx.length;
  for (const i of idx) {
    const v = [P[i * 3] - cx, P[i * 3 + 1] - cy, P[i * 3 + 2] - cz, 1];
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 4; b++) A[a * 4 + b] += v[a] * v[b];
      for (let k = 0; k < ch; k++) B[k * 4 + a] += v[a] * get(i, k);
    }
  }
  for (let a = 0; a < 3; a++) A[a * 5] += 1e-3 * idx.length;
  const M = range(4, (r) => [...A.subarray(r * 4, r * 4 + 4), ...range(ch, (k) => B[k * 4 + r])]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c] || 1;
    for (let k = 0; k < 4 + ch; k++) M[c][k] /= d;
    for (let r = 0; r < 4; r++)
      if (r !== c) {
        const f = M[r][c];
        for (let k = 0; k < 4 + ch; k++) M[r][k] -= f * M[c][k];
      }
  }
  return (x, y, z, k) => M[0][4 + k] * (x - cx) + M[1][4 + k] * (y - cy) + M[2][4 + k] * (z - cz) + M[3][4 + k];
}

function sample(O, info) {
  if (info.S) return info.S;
  const b = O.src,
    { n0, n1 } = info,
    n = n1 - n0,
    step = Math.max(1, Math.floor(n / 72));
  const idx = [];
  for (let i = n0; i < n1; i += step) idx.push(i);
  const id = b.V[n0 * 2],
    mean = [0, 0, 0, 0, 0, 0, 0, 0];
  const tris = O.trisOf(O.c),
    ts = Math.max(1, Math.floor(tris.length / 200));
  let tot = 0;
  for (let t = 0; t < tris.length; t += ts) {
    const i = b.I[tris[t]],
      j = b.I[tris[t] + 1],
      k = b.I[tris[t] + 2],
      P = b.P;
    const ux = P[j * 3] - P[i * 3],
      uy = P[j * 3 + 1] - P[i * 3 + 1],
      uz = P[j * 3 + 2] - P[i * 3 + 2],
      vx = P[k * 3] - P[i * 3],
      vy = P[k * 3 + 1] - P[i * 3 + 1],
      vz = P[k * 3 + 2] - P[i * 3 + 2];
    const A = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 3 + 1e-9;
    tot += A * 3;
    for (const v of [i, j, k])
      for (let q = 0; q < 4; q++) {
        mean[q] += b.C[v * 4 + q] * A;
        mean[4 + q] += b.W[v * 4 + q] * A;
      }
  }
  for (let q = 0; q < 8; q++) mean[q] /= tot || 1;
  const S = { idx, id, seed: b.V[n0 * 2 + 1], mean, pen: Math.max(1, O.piece.size * 0.15) ** 2 };
  S.uv = affine(b.P, idx, (i, k) => b.U[i * 2 + k], 2);
  if (id >= 24) {
    const hw = Math.floor(b.W[n0 * 4 + 2] / 128 + 0.001) * 128;
    S.hw = id === 27 ? hw : 0;
    S.w = affine(b.P, idx, (i, k) => b.W[i * 4 + k] - (k === 2 ? S.hw : 0), 3);
    S.w3 = b.W[n0 * 4 + 3];
    S.w2 = b.W[n0 * 4 + 2];
  }
  return (info.S = S);
}

function dress(O, info, m0) {
  const S = sample(O, info),
    b = O.src,
    D = O.b,
    idx = S.idx,
    cnt = idx.length,
    framed = S.id >= 24,
    M = S.mean;
  const gain = (info.gain || 1) * (info.kind === 'clockMovement' ? 1.06 : 1);
  for (let v = m0; v < D.n; v++) {
    const x = D.P[v * 3],
      y = D.P[v * 3 + 1],
      z = D.P[v * 3 + 2],
      nx = D.N[v * 3],
      ny = D.N[v * 3 + 1],
      nz = D.N[v * 3 + 2];
    const k = D.C[v * 4],
      ao = D.C[v * 4 + 3],
      e = D.W[v * 4],
      dark = D.W[v * 4 + 3] > 0.5 && k < 0.05;
    if (dark) {
      D.V[v * 2] = 0;
      D.V[v * 2 + 1] = S.seed;
      D.W[v * 4] = 0;
      D.W[v * 4 + 1] = 0;
      D.W[v * 4 + 2] = 0.3;
      D.W[v * 4 + 3] = 0.9;
      continue;
    }
    let d1 = 1e18,
      i1 = idx[0];
    for (let j = 0; j < cnt; j++) {
      const i = idx[j] * 3,
        dx = b.P[i] - x,
        dy = b.P[i + 1] - y,
        dz = b.P[i + 2] - z;
      const d = dx * dx + dy * dy + dz * dz + (1 - (b.N[i] * nx + b.N[i + 1] * ny + b.N[i + 2] * nz)) * S.pen;
      if (d < d1) {
        d1 = d;
        i1 = idx[j];
      }
    }
    const kk = (0.5 + 0.5 * k) * gain,
      aa = 0.4 + 0.6 * ao;
    for (let q = 0; q < 3; q++) D.C[v * 4 + q] = mix(b.C[i1 * 4 + q], M[q], 0.5) * kk;
    D.C[v * 4 + 3] = mix(b.C[i1 * 4 + 3], M[3], 0.5) * aa;
    D.V[v * 2] = S.id;
    D.V[v * 2 + 1] = S.seed;
    if (!info.keepUv) {
      D.U[v * 2] = S.uv(x, y, z, 0);
      D.U[v * 2 + 1] = S.uv(x, y, z, 1);
    }
    if (framed) {
      D.W[v * 4] = S.w(x, y, z, 0);
      D.W[v * 4 + 1] = S.w(x, y, z, 1);
      D.W[v * 4 + 2] = S.id === 27 ? S.hw + clamp(S.w(x, y, z, 2), 0, 60) : S.w2;
      D.W[v * 4 + 3] = S.w3;
    } else {
      D.W[v * 4] = clamp(mix(b.W[i1 * 4], M[4], 0.6) + (e - 0.3) * 0.2);
      D.W[v * 4 + 1] = clamp(mix(b.W[i1 * 4 + 1], M[5], 0.6) + (1 - ao) * 0.25);
      D.W[v * 4 + 2] = b.W[i1 * 4 + 2];
      D.W[v * 4 + 3] = b.W[i1 * 4 + 3];
    }
  }
}

function deform(O, c, n0) {
  const { f, M, L } = c.wf,
    toW = mm(inv(M), L),
    fromW = inv(toW),
    I = inv(O.M),
    P = O.b.P;
  for (let v = n0; v < O.b.n; v++) {
    const l = xp(I, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]),
      q = xp(fromW, ...f(xp(toW, ...l))),
      w = xp(O.M, ...q);
    P[v * 3] = w[0];
    P[v * 3 + 1] = w[1];
    P[v * 3 + 2] = w[2];
  }
}

const wrapL = (f) => (O, call, c, info) => {
  const n0 = O.b.n;
  O.s = { ...NEUTRAL, batch: call.st.batch };
  info.keepUv = false;
  info.gain = 1;
  const r = f(O, c, info, ...c.a);
  if (r === false) return false;
  if (c.wf) deform(O, c, n0);
  dress(O, info, n0);
};

const bbox = (P) => {
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const [x, z] of P) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return [x0, z0, x1, z1];
};
const circ = (L) => {
  const B = bbox(L),
    x = (B[0] + B[2]) / 2,
    z = (B[1] + B[3]) / 2,
    r = (B[2] - B[0]) / 2;
  return { x, z, r, round: Math.abs(B[3] - B[1] - 2 * r) < r * 0.1 };
};

function sockets(c, info, y, B) {
  const I = inv(c.M),
    out = [];
  for (const h of info.holes) {
    const q = xp(I, ...h.p);
    if (
      Math.abs(q[1] - y) < 0.5 &&
      q[0] - h.r > B[0] + 2 &&
      q[0] + h.r < B[2] - 2 &&
      q[2] - h.r > B[1] + 2 &&
      q[2] + h.r < B[3] - 2
    )
      out.push({ x: q[0], z: q[2], r: h.r, ref: h });
  }
  return out;
}
function sink(O, F, y, dep) {
  for (const h of F.holes) {
    bore(O, h.x, y, h.z, h.r, dep, { n: h.n, sink: Math.min(0.8, h.r * 0.25) });
    h.ref.done = true;
  }
}
const SEATED = /^(weights|punchStand)$/;

function boxL(O, c, info, w, h, d, o = {}) {
  const { kind, cls } = info,
    big = Math.max(w, h, d),
    thin = Math.min(w, h, d);
  if (o.warp || o.uvRect || big < 12 || thin < 2 || cls === 6) return false;
  const y0 = o.center ? -h / 2 : 0,
    y1 = y0 + h,
    B = [-w / 2, -d / 2, w / 2, d / 2];
  if (kind === 'clockMovement' && cls === 1) {
    block(
      O,
      B,
      [
        [0, 0, 0.2, 0.8],
        [0, 4, 0.6],
        [1.6, 5.5, 0, 0.85, 0.95],
        [1.6, h - 8, 0, 0.95, 1],
        [0.4, h - 6, 0.6],
        [0, h - 5, 0.8],
        ...roundTop(O, h, 3),
      ],
      { r: 3 },
    );
    for (const s of sides(B, 0, h))
      if (s.hw > 20)
        for (const q of [-1, 1]) O.at(mm(s.M, T(q * 17, -1.6, 1.2)), () => frameOn(O, 14, 4.6, 1.8, 1.5, { r: 2 }));
    O.dev(2.5);
    O.loss(0.6);
    return;
  }
  if (kind === 'weights' && cls === 1) {
    const holes = sockets(c, info, h, B).map((q) => ({ ...q, n: O.lo ? 16 : 28 }));
    const F = block(O, B, plinth(O, 0, h, { d: 2, b: 2.5 }), { r: 4, holes });
    sink(O, F, h, 10);
    O.dev(2);
    O.loss(0.5);
    return;
  }
  if (cls === 1 && thin <= 8 && h > 12) {
    const b = Math.min(thin * 0.45, 2.2),
      outer = thin >= 4.5;
    const P = [[0, y0, 0.2, 0.7]];
    if (outer) P.push(...seamAt(y0 + 6, 0.9, 2.4));
    block(O, B, [...P, ...roundTop(O, y1, b)], { r: 1 });
    if (outer && kind === 'pulledDrawer')
      for (const s of sides(B, y0, y1)) {
        if (s.hw < 20) continue;
        const out = (s.k === '+x' && c.M[3] > 20) || (s.k === '-x' && c.M[3] < -20) || (s.k === '-z' && c.M[11] < -20);
        if (out)
          O.at(mm(s.M, T(0, 0, -2.5)), () => frameOn(O, s.hw - 7, s.hh - 7.5, 2.6, 1.4, { field: 0.8, gap: 2.5 }));
      }
    O.dev(1.2);
    O.loss(0.4);
    return;
  }
  if (thin < 4 && h < 6) return false;
  const r = Math.max(o.r ?? thin * 0.12, Math.min(1.2, thin * 0.2));
  coreBox(O, 0, (y0 + y1) / 2, 0, w, h, d, r, { seg: O.lo ? 1 : 3, skip: o.skipBottom ? '-y' : '' });
  O.dev(r * 0.4);
}

function wheel(O, r, teeth, dep, y0, y1, ri, sp, kind) {
  const th = y1 - y0,
    n = Math.min(teeth, Math.round((TAU * r) / 1.6));
  const leafT = th > r * 0.8;
  gear(O, r, leafT ? teeth : n, leafT ? dep : Math.min(dep * 1.15, ((TAU * r) / n) * 0.6), ri, y0, y1, {
    kind: leafT ? 'leaf' : kind === 'ratchet' ? 'wolf' : 'gear',
    inner: !!sp,
    ibv: th * 0.3,
    under: true,
    recess: r > 14 && !O.lo ? th * 0.22 : 0,
    lvl: O.lo ? 2 : r > 12 ? 1 : 2,
    bv: r < 8 ? 0 : undefined,
  });
  if (sp) {
    const [rIn, , k, hw, rot] = sp;
    for (let i = 0; i < k; i++)
      O.at(RY(-((rot + (i / k) * TAU) * 180) / Math.PI), () =>
        crossing(O, rIn * 0.8, ri + r * 0.04, hw * 1.1, hw * 0.8, y0, y1, 2, { k: 6, bottom: true }),
      );
    const b = th * 0.3;
    lathe(
      O,
      [
        [0, y0],
        [rIn, y0],
        [rIn + b, y0 + b, 0.6],
        [rIn + b, y1 - b, 0.8],
        [rIn, y1, 0.6],
        [0, y1],
      ],
      O.lo ? 12 : 24,
    );
  }
  O.dev(Math.max(dep, th * 0.5));
  O.loss(0.3);
}

function extrudeL(O, c, info, outline, h, o = {}) {
  if (!c.loops || o.uvRect || o.capMat) return false;
  const y0 = o.y || 0,
    y1 = y0 + h,
    P0 = c.loops[0],
    H = c.loops.slice(1),
    { kind, cls } = info;
  if (outline.gear) {
    const [r, teeth, dep, gk] = outline.gear,
      sp = o.holes && o.holes.spokes;
    if (gk === 'club' || gk === 'square' || (H.length && !sp)) return false;
    wheel(O, r, teeth, dep, y0, y1, sp ? sp[1] : 0.01, sp, gk);
    info.gain = 1.12;
    return;
  }
  const B = bbox(P0),
    W = B[2] - B[0],
    D = B[3] - B[1],
    big = Math.max(W, D),
    thin = Math.min(W, D);
  if (big < 10 || h < 0.8) return false;
  const holes = H.map(circ);
  if (cls === 1 && kind === 'pulledDrawer') {
    block(O, B, [...roundBot(O, y0, 1.5), ...roundTop(O, y1, 2.5)], { r: 1.5, bottom: true });
    O.at(sides(B, y0, y1)[0].M, () => {
      frameOn(O, W / 2 - 2.5, h / 2 - 2.5, 2.8, 1.8, { r: 2 });
      frameOn(O, W / 2 - 7, h / 2 - 7, 1.4, 0.9);
    });
    O.dev(1.8);
    O.loss(0.5);
    return;
  }
  if (cls === 1 && h > 12 && holes.every((q) => q.round)) {
    const hs = (holes.length ? holes.map((q) => ({ ...q, ref: {} })) : sockets(c, info, y1, B)).map((q) => ({
      ...q,
      n: O.lo ? 10 : 16,
    }));
    const F = block(O, B, plinth(O, y0, y1, { d: 1.8, b: 2.2 }), { r: 3, holes: hs, bottom: y0 > 0 });
    sink(O, F, y1, Math.min(12, h * 0.8));
    O.dev(1.8);
    O.loss(0.5);
    return;
  }
  const metal = cls === 2,
    bev = Math.min(Math.max(o.bevel || 0, clamp(h * 0.25, 0.3, 1.4)), h * 0.4);
  const P = soften(P0, { rad: 0.6, step: O.lo ? 6 : 2.5, k: 2, crease: 50 });
  if (!holes.length) {
    plate(O, P, y0, y1, { ch: bev, k: 2, flat: metal, both: o.bottom !== false, bottom: o.bottom !== false });
    if (kind === 'clockMovement' && thin > 60) {
      O.at(T(0, y1, 0), () => frameOn(O, W / 2 - 3, D / 2 - 3, 1.6, 0.6, { r: 6 }));
      O.at(mm(T(0, y0, 0), [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0]), () =>
        frameOn(O, W / 2 - 3, D / 2 - 3, 1.6, 0.6, { r: 6 }),
      );
    } else if (kind === 'clockMovement' && W > 60)
      O.at(T(0, y1, (B[1] + B[3]) / 2), () => frameOn(O, W / 2 - 16, 3.6, 1.2, 0.6, { r: 3 }));
  } else {
    const hs = H.map((L, i) =>
      holes[i].round && L.length >= 10
        ? circle(holes[i].r, O.lo ? 16 : 32, holes[i].x, holes[i].z)
        : soften(L, { rad: 0.5, step: O.lo ? 6 : 3, k: 2, crease: 50 }),
    );
    const outer = ringOf(P),
      flat2 = (R) => R.map((p) => [p[0], p[1]]);
    mould(O, outer, rows([[0, y0, 0.2, 0.8], ...roundTop(O, y1, bev)], 50), { out: 1 });
    for (const L of hs)
      mould(
        O,
        ringOf(L),
        rows(
          [
            [0, y0, 0.2, 0.7],
            [0, y1 - bev, 0.5, 0.9],
            [-bev, y1, 0.8],
          ],
          50,
        ),
        { out: 0 },
      );
    const F = fill(
      flat2(outer(bev)),
      hs.map((L) => ({ ring: flat2(ringOf(L)(-bev)) })),
    );
    if (F.holes.length < hs.length) return false;
    cap(O, F, y1);
    if (o.bottom !== false)
      cap(
        O,
        fill(
          P,
          hs.map((ring) => ({ ring })),
        ),
        y0,
        -1,
      );
    if (kind === 'clockMovement' && thin > 60) {
      O.at(T(0, y1, 0), () => frameOn(O, W / 2 - 3, D / 2 - 3, 1.6, 0.6, { r: 6 }));
      O.at([1, 0, 0, 0, 0, -1, 0, y0, 0, 0, -1, 0], () => frameOn(O, W / 2 - 3, D / 2 - 3, 1.6, 0.6, { r: 6 }));
    }
  }
  O.dev(bev * 0.6);
  O.loss(0.2);
}

function meshL(O, c, info, P) {
  const w = P.wheel;
  if (!w) return false;
  const [r, h, , teeth, d, ri] = w;
  if (teeth < 0 || r < 12) return false;
  if (ri < 0.1) {
    gear(O, r, Math.min(teeth, 60), d * 1.2, r * 0.85, 0, h, { lvl: O.lo ? 2 : 1, bv: 0, under: true });
    O.dev(d);
    return;
  }
  gear(O, r, Math.min(teeth, 40), d * 1.2, ri, 0, h, { inner: true, lvl: 2, bv: 0 });
  O.dev(d);
}

function latheL(O, c, info, prof, o = {}) {
  const { kind, mat, cls } = info;
  if (!c.pr || o.arc || o.radial || o.map || o.closed) return false;
  if (mat === 'matte') {
    const h = info.holes.find((q) => q.c === c);
    return h && SEATED.test(kind) ? 'skip' : false;
  }
  const pr = c.pr,
    R = rmaxOf(pr),
    N0 = c.seg;
  if (o.fixed && N0 <= 8 && !(pr.length === 6 && pr[0][1] < 0)) return false;
  if (pr.length === 6 && pr[0][1] < 0 && pr[2][1] === 0 && pr[3][0] > pr[2][0] * 1.5) {
    if (O.lo) return false;
    screw(O, pr[1][0], pr[0][1], 0, pr[3][0], pr[5][1]);
    return;
  }
  if (R < 1.8 || (O.lo && R < 3)) return false;
  if (c.wf) {
    const Q = prof.map((p) => [p[0], p[1], 0]),
      n = O.lo ? 28 : 56,
      a = Q[0],
      z = Q[Q.length - 1];
    if (z[0] === 0) {
      lathe(O, Q, n);
      O.dev(0.5);
      return;
    }
    let F;
    if (Q.length === 5) F = [vcut(a[1] + 7, 3, 1.2), bead(a[1] + 13, 7, 1.4, O.lo), cove(z[1] - 12, 6, 1, O.lo)];
    else F = [bead(a[1] + 10, 7, 1.3, O.lo)];
    spin(O, carve(O, refine(read(Q, 45), { round: 0.5, step: 5, kmax: O.lo ? 1 : 3, fk: 2 }), F), { n, rmax: R });
    O.dev(1.4);
    O.loss(0.4);
    return;
  }
  const P0 = read(pr, o.crease ?? 38),
    y0 = P0[0].y,
    yE = P0[P0.length - 1].y,
    L = yE - y0;
  const N = Math.max(N0, O.seg(R, 12, 56)),
    so = { n: N, rmax: R };
  const sag = R * (1 - Math.cos(Math.PI / N0));
  O.dev(sag);
  O.loss(sag * 0.3);
  const metal = cls === 2,
    wood = cls === 1;
  if (cls === 14) {
    const a = P0[1],
      b = P0[P0.length - 2];
    diamond(O, a.r, a.y, b.y, { most: 500, tone: 1, dep: 0.35, mult: 1 });
    info.keepUv = true;
    return;
  }
  if (mat === 'bristle') {
    O.wide = 0.6;
    bristles(O, pr);
    O.wide = 1;
    return;
  }
  if (kind === 'punchStand' && metal && pr.length === 8) {
    const [, , a, b] = pr,
      n = O.lo ? 8 : 14;
    spin(
      O,
      read([
        [2.3, 0, 0, 0.7],
        [2.3, pr[1][1] - 6, 0.3],
        [2.0, pr[1][1] - 5.4, 0, 0.75, 0.9],
        [2.3, pr[1][1] - 4.8, 0.4],
        pr[1],
        a,
      ]),
      { n },
    );
    reeds(
      O,
      read([
        [a[0], a[1] + 0.5],
        [a[0] + 0.15, a[1] + 1.5, 0.8],
        [a[0] + 0.15, b[1] - 1.5, 0.8],
        [a[0], b[1] - 0.5],
      ]),
      {
        count: O.lo ? 8 : 12,
        dep: 0.5,
        crest: 0.3,
        tilt: 0.5,
        occ: 0.12,
        mask: (p, j) => (j === 0 || j === 3 ? 0 : 1),
      },
    );
    spin(O, read([a, [a[0], a[1] + 0.5]]), { n });
    spin(O, read([[a[0], b[1] - 0.5], ...pr.slice(3)]), { n });
    O.dev(0.6);
    return;
  }
  if (kind === 'weights' && metal) {
    const r = R,
      t = r * 1.5,
      g = r * 0.025;
    const Q = [
      [r, 0, 0, 0.7],
      [r, r * 0.2, 0.6],
      [r - g, r * 0.26, 0, 0.7, 0.85],
      [r - g, r * 0.34, 0, 0.7, 0.85],
      [r, r * 0.4, 0.6],
      [r, r * 1.05, 0.6],
      [r - g, r * 1.11, 0, 0.7, 0.85],
      [r - g, r * 1.19, 0, 0.7, 0.85],
      [r, r * 1.25, 0.6],
      [r, r * 1.4, 0.9],
      [r * 0.9, t, 0.8],
      [r * 0.7, t, 0.5],
      [r * 0.65, t - g, 0, 0.75, 0.88],
      [r * 0.55, t - g, 0, 0.75, 0.88],
      [r * 0.5, t, 0.6],
      [r * 0.32, t, 0.3, 0.8],
      [r * 0.25, r * 1.75, 0.2, 0.9],
      [r * 0.3, r * 1.9],
      [r * 0.46, r * 2.05],
      [r * 0.5, r * 2.2, 0.8],
      [r * 0.42, r * 2.36],
      [r * 0.22, r * 2.47],
      [0, r * 2.5],
    ];
    lathe(O, Q, N, { crease: 45 });
    O.dev(g);
    return;
  }
  if (kind === 'clockMovement' && metal) {
    if (pr.length === 8 && Math.abs(R - 4.5) < 0.01) {
      const m = yE / 2;
      lathe(
        O,
        [
          [4.5, 0],
          [4.5, 4.5, 0.8],
          [3.6, 5.2, 0, 0.7, 0.85],
          [4.2, 6, 0.9],
          [4.2, 7, 0.9],
          [3, 8.5, 0, 0.8, 0.9],
          [3.2, 11],
          [4.2, m - 3],
          [4.4, m, 0.8],
          [4.2, m + 3],
          [3.2, yE - 11],
          [3, yE - 8.5, 0, 0.8, 0.9],
          [4.2, yE - 7, 0.9],
          [4.2, yE - 6, 0.9],
          [3.6, yE - 5.2, 0, 0.7, 0.85],
          [4.5, yE - 4.5, 0.8],
          [4.5, yE],
        ],
        O.lo ? 12 : 20,
        { crease: 50 },
      );
      O.dev(1);
      return;
    }
    if (pr.length === 7 && Math.abs(R - 4.5) < 0.01) {
      lathe(
        O,
        [
          [2.5, 0],
          [2.5, 4],
        ],
        10,
      );
      faceted(
        O,
        [
          [4.6, 3.5],
          [4.8, 4.2, 0.8],
          [4.8, 7.2, 0.8],
          [4, 8, 1],
          [2, 8],
        ],
        6,
      );
      helix(O, 2.1, 8, yE, 1.1, { n: 10 });
      lathe(
        O,
        [
          [2.1, yE],
          [0, yE],
        ],
        10,
      );
      O.dev(0.8);
      return;
    }
    if (Math.abs(R - 22) < 0.01 && pr.length === 4) {
      const Q = refine(
        read(
          [
            [20.5, 0.5, 0, 0.6, 0.8],
            [22.4, 0, 0.8],
            [22.6, 1.2, 1],
            [21.6, 2.2, 0.5],
            [20.6, 5],
            [19.6, 8.5],
            [16.5, 12.5],
            [12, 16],
            [6, 18.2],
            [0, 19],
          ],
          50,
        ),
        { round: 0, step: 3, kmax: O.lo ? 1 : 3 },
      );
      spin(O, carve(O, Q, [vcut(6, 1.6, 0.7), vcut(10.5, 1.4, 0.6)]), { n: O.lo ? 24 : 48, rmax: 22 });
      O.dev(1.5);
      return;
    }
    if (Math.abs(R - 19) < 0.01 && pr.length === 6) {
      lathe(
        O,
        [
          [0, 0],
          [17.5, 0, 0.6],
          [19, 1.5, 1],
          [19, 4, 0.8],
          [18.2, 4.8, 0, 0.7, 0.85],
          [18.2, yE - 4.8, 0, 0.9],
          [19, yE - 4, 0.8],
          [19, yE - 1.5, 1],
          [17.5, yE, 0.8],
          [13, yE, 0.5],
          [12, yE - 1, 0, 0.7, 0.85],
          [6, yE - 1, 0, 0.8, 0.9],
          [5, yE, 0.8],
          [0, yE],
        ],
        N,
      );
      O.dev(1);
      return;
    }
  }
  if (kind === 'deckCase' && pr.length > 15 && R > 30) {
    info.gain = 1.1;
    coined(O, P0, 5.6, 10.6, { n: O.lo ? 40 : 64, rmax: R, dep: 0.5, pitch: 2.2 });
    O.dev(0.5);
    return;
  }
  if (kind === 'screwTray' && R > 34 && pr.length === 8) {
    coined(O, P0, 7.9, 10.7, { n: O.lo ? 40 : 64, rmax: R, dep: 0.5, pitch: 2.4 });
    O.dev(0.5);
    return;
  }
  if (kind === 'inkwell' && R > 12 && pr.length >= 7) {
    if (pr[0][0] > 5) {
      lathe(O, [[13, 38], [13.2, 40, 0.8], [12.6, 40.8, 0, 0.7, 0.85], [13.2, 41.6, 0.8], ...pr.slice(1)], N);
      O.dev(0.6);
      return;
    }
    spin(O, carve(O, refine(P0, { round: 0.4, step: 2, kmax: 3, fk: 1 }), [vcut(51.5, 1.4, 0.6)]), so);
    O.dev(0.6);
    return;
  }
  if (N0 >= 36 && !wood) return false;
  let P = P0,
    dep = 0;
  if (
    (wood || cls === 3 || mat === 'bakelite' || mat === 'plastic') &&
    L > 20 &&
    R > 2.2 &&
    R < 12 &&
    (o.crease ?? 38) >= 38 &&
    P0.every((p, i) => !i || p.y >= P0[i - 1].y - 1e-6)
  ) {
    dep = clamp(R * 0.12, 0.4, 1);
    const w = clamp(R * 0.45, 1.4, 4);
    const at = (t) => y0 + L * t;
    const F =
      kind === 'fountainPen' ? [vcut(at(0.5), w * 0.6, dep * 0.5)] : [vcut(at(0.7), w, dep), vcut(at(0.78), w, dep)];
    P = carve(O, refine(P0, { round: 0, step: 5, kmax: O.lo ? 2 : 3 }), F);
  } else if (metal && R > 2.5) {
    dep = clamp(R * 0.1, 0.3, 1);
    const w = clamp(R * 0.3, 1, 2.6),
      g = grooves(dep, w, w * 3),
      rg = rings(dep * 0.7, w, [0.4], 5);
    P = refine(P0, {
      round: clamp(R * 0.08, 0.2, 0.8),
      step: clamp(R * 0.3, 1, 5),
      fk: O.lo ? 1 : 2,
      kmax: O.lo ? 2 : 3,
      cuts: (a, b, i, l) => g(a, b, i, l) || (R > 6 ? rg(a, b, i, l) : null),
      ck: 0.85,
    });
  } else P = refine(P0, { round: clamp(R * 0.06, 0.2, 1), step: clamp(R * 0.3, 1, 6), fk: 1, kmax: O.lo ? 2 : 3 });
  if (dep) O.dev(dep);
  spin(O, P, { ...so, n: Math.min(N, R < 6 ? (O.lo ? 10 : 18) : 56) });
}

function sweepL(O, c, info, path, sec, o = {}) {
  if (o.twist || path.length < 2) return false;
  const s0 = typeof sec === 'function' ? sec(0.5, 0) : sec;
  let pts = path;
  if (o.closed) pts = [...path, path[0]];
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += d3(pts[i], pts[i - 1]);
  if (L < 6) return false;
  if (typeof s0 === 'number') {
    if (info.cls === 6) {
      cord(O, pts, s0);
      return;
    }
    const r = typeof sec === 'function' ? (t) => sec(t, Math.round(t * (path.length - 1))) : sec;
    pipe(O, pts, r, {
      n: O.lo ? 6 : 10,
      step: O.lo ? 5 : 2.5,
      max: O.lo ? 50 : 90,
      caps: !o.closed && o.caps !== false,
      up: o.up,
    });
    O.dev(s0 * 0.5);
    return;
  }
  if (typeof sec === 'function') return false;
  const B = bbox(sec),
    w = B[2] - B[0],
    h = B[3] - B[1];
  const S = stations(
    pts.map((p) => ({ p, w, h })),
    O.lo ? 5 : 2.5,
  );
  sweep(O, S, () => rsec(w / 2, h / 2, Math.min(w, h) * 0.4, O.lo ? 1 : 2), { up: o.up });
  O.dev(0.4);
}

function screwL(O, c, info, r, shank = 0) {
  if (r < 1 || O.lo) return false;
  screw(O, r * 0.55, -shank, 0, r, r * 0.9, { shank: shank > 0 });
}

const cr = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
function sheetL(O, call, c, info) {
  if (!c.g || !/\|dbl$/.test(O.key)) return false;
  const [nu, nv] = c.g,
    W = nu + 1,
    b = O.src,
    D = O.b,
    n0 = info.n0;
  if (info.n1 - n0 !== W * (nv + 1) || O.piece.tris !== nu * nv * 2) return false;
  const ribbon = c.fn === 'loft';
  if (ribbon ? info.mat !== 'tkMedalRibbon' : info.mat !== 'printed' || info.kind !== 'pulledDrawer') return false;
  const at = (i, j) => n0 + clamp(j, 0, nv) * W + clamp(i, 0, nu);
  const P = (v) => [b.P[v * 3], b.P[v * 3 + 1], b.P[v * 3 + 2]],
    N = (v) => [b.N[v * 3], b.N[v * 3 + 1], b.N[v * 3 + 2]];
  const ku = ribbon ? 1 : clamp(Math.ceil((O.lo ? 6 : 12) / nu), 1, 12),
    kv = ribbon ? (O.lo ? 2 : 3) : clamp(Math.ceil((O.lo ? 4 : 8) / nv), 1, 8);
  const U = nu * ku,
    V = nv * kv;
  const size = Math.min(d3(P(at(0, 0)), P(at(nu, 0))), d3(P(at(0, 0)), P(at(0, nv))));
  const amp = ribbon ? 1.6 : clamp(size * 0.12, 1, 2.2),
    lift = curl(3, amp, { corner: [1, 1], second: 0, edge: 0, reach: 0.5 });
  const G = [],
    Q = [];
  for (let y = 0; y <= V; y++)
    for (let x = 0; x <= U; x++) {
      const fu = x / ku,
        fv = y / kv,
        i = Math.min(nu - 1, Math.floor(fu)),
        j = Math.min(nv - 1, Math.floor(fv)),
        s = fu - i,
        t = fv - j;
      const q = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)],
        bl = (A, k, st) =>
          mix(mix(A[q[0] * st + k], A[q[1] * st + k], s), mix(A[q[2] * st + k], A[q[3] * st + k], s), t);
      const p = [0, 1, 2].map((k) =>
        cr(...[-1, 0, 1, 2].map((e) => cr(...[-1, 0, 1, 2].map((f) => b.P[at(i + f, j + e) * 3 + k]), s)), t),
      );
      const n = norm([0, 1, 2].map((k) => bl(b.N, k, 3))),
        v = y / V;
      if (ribbon) p[1] += amp * sstep(0.35, 0.6, v) * (1 - sstep(0.85, 0.97, v)) * Math.max(0, Math.sin(v * 22)) ** 2;
      else {
        const h = lift(x / U, v);
        for (let k = 0; k < 3; k++) p[k] += n[k] * h;
      }
      G.push({ p, n });
      Q.push({ q, bl });
    }
  const g = (x, y) => G[clamp(y, 0, V) * (U + 1) + clamp(x, 0, U)].p;
  const M = O.M;
  O.M = I0;
  const base = D.n;
  for (let y = 0; y <= V; y++)
    for (let x = 0; x <= U; x++) {
      const k = y * (U + 1) + x,
        { p, n } = G[k],
        { q, bl } = Q[k];
      let m = norm(cross(sub(g(x + 1, y), g(x - 1, y)), sub(g(x, y + 1), g(x, y - 1))));
      if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0) m = m.map((e) => -e);
      const o = O.like(q[0], p[0], p[1], p[2], m[0], m[1], m[2], bl(b.U, 0, 2), bl(b.U, 1, 2));
      for (let e = 0; e < 4; e++) {
        D.C[o * 4 + e] = bl(b.C, e, 4);
        if (e < 2) D.W[o * 4 + e] = bl(b.W, e, 4);
      }
    }
  for (let y = 0; y < V; y++)
    for (let x = 0; x < U; x++) {
      const a = base + y * (U + 1) + x;
      O.quad(a, a + 1, a + U + 2, a + U + 1);
    }
  O.M = M;
  O.dev(amp * 0.7);
  O.loss(0.4);
}

export const LEGACY = {
  'L.loft': sheetL,
  'L.grid': sheetL,
  'L.box': wrapL(boxL),
  'L.extrude': wrapL(extrudeL),
  'L.lathe': wrapL(latheL),
  'L.sweep': wrapL(sweepL),
  'L.mesh': wrapL(meshL),
  'L.screw': wrapL(screwL),
};
