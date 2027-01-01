//
//
import { LOOK, survey, carve } from './build.js';
import { CLIFFS } from './layout.js';
import { TREES } from './trees.js';

const SIZE = 512,
  AMP = 10,
  TOL = 30,
  BACK = 7;
const f = (v) => (+v).toFixed(5),
  v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};

//
function clearance(ctx) {
  const L = ctx?.layout,
    K = [],
    sm = (a, b, x) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
  for (const T of [L?.TRACK, L?.SIDING])
    if (Array.isArray(T))
      for (let i = 0; i + 1 < T.length; i++) {
        const a = T[i],
          b = T[i + 1];
        if (!a || !b || a.length < 4 || Math.max(a[1], b[1]) < 60) continue;
        const tr = L.TRESTLE && a[0] > L.TRESTLE.sStart - 10 && a[0] < L.TRESTLE.sEnd + 10;
        K.push([a[1], a[2], a[3], b[1], b[2], b[3], tr ? 1 : 0]);
      }
  const F = ctx?.terrain?.falls,
    falls =
      Array.isArray(F) && F.length
        ? F.filter((q) => q?.lip)
        : [{ lip: [25.9, -70, -44.5], foot: [26, -101.6, -37.5], halfWidth: 19, poolRadius: 23 }];
  return (x, y, z) => {
    let c = 1;
    for (const k of K) {
      const dx = k[3] - k[0],
        dz = k[5] - k[2],
        l2 = dx * dx + dz * dz || 1,
        t = Math.min(1, Math.max(0, ((x - k[0]) * dx + (z - k[2]) * dz) / l2));
      const d = Math.hypot(x - k[0] - dx * t, z - k[2] - dz * t);
      if (d > 40) continue;
      const below = k[1] + (k[4] - k[1]) * t - y,
        r = k[6]
          ? 6 + 0.2 * Math.min(60, Math.max(0, below))
          : below < -12
            ? 0
            : 7 + 0.3 * Math.min(30, Math.max(0, below));
      if (r > 0) c = Math.min(c, sm(r, r + 8, d));
    }
    for (const q of falls) {
      const a = q.lip,
        b = q.foot || a,
        hw = q.halfWidth || 15,
        pr = q.poolRadius || hw;
      const dx = Math.max(0, Math.abs(x - a[0]) - hw),
        dz = Math.max(0, Math.min(a[2], b[2]) - z, z - Math.max(a[2], b[2]) - pr * 0.6),
        dy = Math.max(0, y - a[1]);
      c = Math.min(c, sm(15, 22, Math.hypot(dx, dy, dz)));
    }
    return c;
  };
}

//
function treesOf(ctx, sets, spots) {
  const trees = TREES.slice(),
    seen = new Set();
  for (let i = 0; i < trees.length; i += 3) seen.add(trees[i] + ',' + trees[i + 1] + ',' + trees[i + 2]);
  const add = (L) => {
    if (Array.isArray(L))
      for (const t of L) {
        if (!t || t.skip || !(t.x > 90 && t.x < 280 && t.z > -200 && t.z < 60)) continue;
        const x = Math.round(t.x),
          y = Math.round(t.y),
          z = Math.round(t.z),
          k = x + ',' + y + ',' + z;
        if (!seen.has(k)) {
          seen.add(k);
          trees.push(x, y, z);
        }
      }
  };
  add(ctx?.forest?.trees);
  add(spots);
  for (const s of sets || []) if (s && CLIFFS.some((c) => c.set === s.owner)) add(s.trees);
  return trees;
}

export function make(sets, ctx, o = {}) {
  const look = { ...LOOK, ...(o.look || {}) },
    trees = treesOf(ctx, sets, o.spots);
  const clear = clearance(ctx),
    charts = [],
    log = [];
  for (const S0 of o.cliffs || CLIFFS) {
    const S = { ...S0, ...(o[S0.piece] || {}) },
      set = (sets || []).find((s) => s && s.owner === S.set),
      pc = set?.pieces?.find((p) => p && p.name === S.piece);
    if (!pc?.pos || !pc.idx) continue;
    const t0 = performance.now(),
      sv = survey(S, pc, set, trees, clear, look);
    if (!sv) continue;
    const cv = carve(S, sv, look, SIZE),
      K = sv.K;
    //
    const move = norm([0, 1, 2].map((a) => -sv.mid[a] + K.R[a] * S.lean[0] + K.U[a] * S.lean[1]));
    charts.push({ S, sv, cv, id: S.set + '/' + S.piece, move });
    log.push(`${S.piece} ${Math.round(performance.now() - t0)} ms`);
  }
  const n = SIZE * SIZE * 4,
    layers = 3 * Math.max(1, charts.length),
    A = new Float32Array(n * layers);
  charts.forEach(({ cv }, c) => {
    const a = c * 3 * n,
      b = a + n,
      d = b + n;
    for (let k = 0; k < SIZE * SIZE; k++) {
      const q = k * 4;
      A[a + q] = cv.h[k];
      A[a + q + 1] = cv.px[k];
      A[a + q + 2] = cv.py[k];
      A[a + q + 3] = cv.dep[k];
      A[b + q] = cv.tone[k];
      A[b + q + 1] = cv.cav[k];
      A[b + q + 2] = cv.occ[k];
      A[b + q + 3] = cv.form[k];
      A[d + q] = cv.tu[k];
      A[d + q + 1] = cv.tv[k];
      A[d + q + 2] = cv.m[k];
    }
  });
  return { charts, A, log, layers };
}

export function shader(charts) {
  const K = charts[0].sv.K;
  const body = charts
    .map(
      ({ S, sv, move }, c) => `
  {
    let uv = (sp - vec2f(${f(S.box[0])}, ${f(S.box[1])})) / ${f(S.box[2])};
    if (all(uv > vec2f(0.005)) && all(uv < vec2f(0.995))) {
      let mip = clamp(log2(max(I.foot * ${f(SIZE / S.box[2] / sv.mpp)}, 1.0)) - 0.5, 0.0, 4.0);
      let a = textureSampleLevel(lodT0, lodS, uv, ${c * 3}, mip);
      let k = 1.0 - smoothstep(${f(TOL)}, ${f(TOL * 1.5)}, abs(z - a.w));
      if (k > 0.0) {
        let b = textureSampleLevel(lodT0, lodS, uv, ${c * 3 + 1}, mip);
        let t = textureSampleLevel(lodT0, lodS, uv, ${c * 3 + 2}, mip);
        // rock hidden well behind the face stays where it is, with the trees that stand on it
        let km = k * (1.0 - smoothstep(${f(BACK)}, ${f(BACK + 5)}, z - a.w));
        o.side = (${v3(move)} * a.x * K.x + (R * a.y - U * a.z) * K2.w) * km;
        o.tilt = (R * t.x + U * t.y) * (k * K.y);
        o.tone = (1.0 + b.x * k * K.w) * mix(1.0, K2.y, t.z * k);
        o.cav = 1.0 + b.y * k * K.z;
        o.sun = 1.0 - b.z * k * K2.x;
        o.form = b.w * k * K2.z;
      }
    }
  }`,
    )
    .join('');
  return `// lodP[0] = move, tilt, cavity, tone; lodP[1] = shadow, brightness, form, push
fn lodRelief(I: LodIn) -> LodOut {
  var o = lodOut(); o.form = 0.0;
  let K = lodP[0]; let K2 = lodP[1];
  let R = ${v3(K.R)}; let U = ${v3(K.U)};
  let q = I.p - ${v3(K.e)}; let z = max(dot(q, ${v3(K.F)}), 1.0);
  let sp = vec2f(960.0 + dot(q, R) / z * ${f(K.k)}, 540.0 - dot(q, U) / z * ${f(K.k)});${body}
  return o;
}`;
}

export async function relief(env) {
  const P = (k, v) => +(env.param ? env.param('lod.masseast.' + k, v) : v);
  const t0 = performance.now();
  let spots = null;
  try {
    spots = (await import('../../../../parts/forest/index.js')).default?.p4eastSpots;
  } catch (e) {}
  const B = make(env.sets || env.ctx?.flint?.sets, env.ctx, { spots });
  if (!B.charts.length) return null;
  const find = (info) => B.charts.find((c) => c.id === info.owner + '/' + info.name);
  const each = (pc, info, pick) => {
    const C = find(info),
      n = pc.pos.length / 3,
      out = new Float32Array(n);
    if (!C) return out;
    const { S, sv, cv } = C,
      { e, F, R, U, k: fk } = sv.K,
      p = pc.pos,
      [bx, by, bs] = S.box;
    for (let i = 0; i < n; i++) {
      const x = p[i * 3] - e[0],
        y = p[i * 3 + 1] - e[1],
        z = p[i * 3 + 2] - e[2],
        d = x * F[0] + y * F[1] + z * F[2];
      const u = ((960 + ((x * R[0] + y * R[1] + z * R[2]) / d) * fk - bx) / bs) * SIZE,
        v = ((540 - ((x * U[0] + y * U[1] + z * U[2]) / d) * fk - by) / bs) * SIZE;
      if (!(u >= 0 && v >= 0 && u < SIZE && v < SIZE)) continue;
      const k = (v | 0) * SIZE + (u | 0);
      if (Math.abs(d - cv.dep[k]) < TOL * 1.5) out[i] = pick(cv, k, d - cv.dep[k]);
    }
    return out;
  };
  const R = {
    edge: P('edge', 0.3),
    amp: AMP,
    err: P('err', 0.4),
    reach: P('reach', 2.5),
    fadeW: P('fadew', 2),
    ownRoom: true,
    wgsl: shader(B.charts),
    params: new Float32Array([
      P('move', 1),
      P('tilt', 1),
      P('cav', 1),
      P('tone', 1),
      P('shadow', 1),
      P('bright', 1),
      P('form', 1),
      P('push', 1),
    ]),
    textures: [{ w: SIZE, h: SIZE, layers: B.layers, format: 'rgba16float', data: B.A }],
    perPixel: true,
    shadow: 0,
    tilt: 0,
    occ: 0,
    smooth: 0.3,
    gain: 1,
    //
    look: {
      post: P('post', 1),
      calm: P('calm', 0.6),
      key: P('key', 0.5),
      cs: P('cs', 0.3),
      lift: P('lift', 0.6),
      amb: 1,
    },
    weight: (info) => (find(info) ? 1 : 0),
    mask: (pc, info) => each(pc, info, (cv, k) => (cv.live[k] > 0 ? 1 : 0)),
    fine: (pc, info) => each(pc, info, (cv, k, dz) => (cv.fine[k] > 0.01 && dz < BACK + 5 ? 1 : 0)),
    guide: { ms: Math.round(performance.now() - t0), log: B.log },
  };
  return R;
}
