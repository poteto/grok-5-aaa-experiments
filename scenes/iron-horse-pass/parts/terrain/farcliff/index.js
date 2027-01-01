//
import * as SH from '../../../vista/stage.js';
import { makeSite, camsOf, footprint } from './site.js';
import { patchLand, LIGHT, TYPES } from './shade.js';
import ridge from './ridge/index.js';

//
export const ACTIVE = ['ridge'];
const MODS = { ridge };
const pick = (ctx) => {
  const n = ctx.query?.get?.('farmod') || ACTIVE[0];
  return [n, MODS[n]];
};

export function preload(ctx) {
  const [, m] = pick(ctx);
  return m?.preload?.(ctx);
}

export async function build(ctx, land, pre, H) {
  const [name, m] = pick(ctx);
  if (!m?.build) return {};
  const t0 = performance.now(),
    T = ctx.terrain;
  const site = makeSite(H.grids);
  const cams = camsOf(SH.FILM_SHOTS || SH.SHOTS, 5);
  let moved = false;
  const clay = !!H.clay || !!ctx.param?.('fcclay', 0);
  if (site.falls) site.falls.strip = H.fallKeep;
  const api = {
    ...site,
    cams,
    footprint: (x, y, z, pad, shots) => footprint(cams, x, y, z, pad, shots),
    clay,
    baking: !!ctx.baking,
    lightWGSL: LIGHT,
    typesWGSL: TYPES,
    bindBase: 60,
    valley: T.valley,
    //
    zone: H.zone,
    claim: H.claim,
    room: H.room,
    roomY: H.roomY,
    free: H.free,
    fallKeep: H.fallKeep,
    groundAt: H.groundAt,
    liveAt: H.liveAt,
    cover: H.cover,
    cover0: H.cover0,
    sunAt: H.sunAt,
    slope: H.slope,
    reshape: (fn, b) => {
      moved = true;
      return H.reshape(fn, b);
    },
    paint: H.paint,
    host: H,
  };
  const R = (await m.build(ctx, land, pre, api)) || {};
  const stats = { mod: name, buildMs: Math.round(performance.now() - t0), ...(R.stats || {}) };
  const meshes = (R.meshes || []).filter(Boolean);
  const box = R.box || boxOf(meshes) || H.box;
  if (typeof R.reshape === 'function') H.reshape(R.reshape, box);
  let field = null;
  const top0 = R.topAt || R.heightAt;
  if (meshes.some((q) => q.positions) && (!top0 || R.sink === undefined)) {
    const F = meshes
      .filter((q) => q.positions && q.field !== false)
      .map((q) => topField([q], boxOf([q]), R.fieldCell || 2));
    const all = (k, best) => (x, z, c) => {
      let o = null;
      for (const f of F) {
        const v = f[k](x, z, c);
        if (v != null && (o == null || best(v, o))) o = v;
      }
      return o;
    };
    if (F.length) field = { top: all('top', (a, b) => a > b), low: all('low', (a, b) => a < b) };
  }
  const top = top0 || field?.top;
  //
  const out = {
    box: R.box || (moved ? H.box : box),
    stats,
    treeMax: R.treeMax,
    claim: R.claimAt || R.claim,
    heightAt: top ? (x, z) => (H.fallKeep(x, z) >= 1 ? null : top(x, z)) : undefined,
  };
  for (const k of ['lateInit', 'update', 'prepare', 'post', 'resize', 'dispose', 'compareHide', 'bakeInput'])
    if (R[k]) out[k] = R[k];
  stats.tris ??= meshes.reduce((a, q) => a + (q.indices ? q.indices.length / 3 : 0), 0);
  T.farApi = H;
  if (ctx.baking || !ctx.device) return out;
  if (R.sink !== false) out.sink = R.sink || (field ? (x, z, c) => field.low(x, z, c) : undefined);
  if (!out.sink) delete out.sink;
  let S = R.shade || (meshes.length ? { wgsl: '' } : null);
  if (S && /fn\s+farShade\s*\(/.test(S.wgsl || '') && !meshes.length) {
    out.shade = S;
    out.landCode = R.landCode;
    out.landBindings = R.landBindings;
    return out;
  }
  if (!S && !R.landCode) return out;
  //
  const map = new Map((S?.bindings || []).map((b, i) => [+b.binding, 60 + i]));
  const re = (w) =>
    w &&
    w
      .replace(/(@group\(\s*1\s*\)\s*@binding\(\s*)(\d+)(\s*\))/g, (a, x, n, y) =>
        map.has(+n) ? x + map.get(+n) + y : a,
      )
      .replace(/(@binding\(\s*)(\d+)(\s*\)\s*@group\(\s*1\s*\))/g, (a, x, n, y) =>
        map.has(+n) ? x + map.get(+n) + y : a,
      );
  out.landBindings = [
    ...(S?.bindings || []).map((b) => ({ ...b, binding: map.get(+b.binding) })),
    ...(R.landBindings || []),
  ];
  if (S) S = { ...S, wgsl: re(S.wgsl || '') };
  let base = null;
  out.landCode = (code) => {
    base = code;
    let c = code;
    if (S && S.land !== false && /fn\s+fcMask\s*\(/.test(S.wgsl)) {
      const P = patchLand(c, S, { clay, geoLand: !!S.geoLand });
      c = P.code;
      (T.farStats || stats).landMode = P.mode;
    }
    if (R.landCode) c = R.landCode(c) || c;
    return c;
  };
  if (meshes.length) {
    const eng = ctx.engine,
      add = eng.addDrawable;
    eng.addDrawable = function (desc, ...a) {
      if (desc?.label !== 'land' || base == null) return add.call(this, desc, ...a);
      eng.addDrawable = add;
      const res = add.call(this, desc, ...a),
        cache = new Map();
      for (const q of meshes) {
        const key = [!!q.direct, q.vertex || '', !!q.geoLand, q.code || ''].join('|');
        let P = cache.get(key);
        if (!P) {
          const vert = q.vertex
            ? `${re(q.vertex)}\n@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LVO { let q = fcVertex(vi, ii); return LVO(frame.viewProj * vec4f(q.p, 1.0), q.p, vec4f(q.n, q.sun), q.occ, q.a, q.b); }`
            : null;
          P = patchLand(base, S, { mesh: true, direct: !!q.direct, clay, vert, geoLand: !!q.geoLand });
          if (q.code) P.code = q.code(P.code) || P.code;
          cache.set(key, P);
          (T.farStats || stats).meshMode = P.mode;
        }
        if (P.mode === 'none') {
          console.warn('farcliff: land shader changed, mesh skipped');
          continue;
        }
        q.drawable = ctx.addDrawable({
          label: q.label || 'farcliff',
          code: P.code,
          bindGroupLayout: desc.bindGroupLayout,
          bindGroup: desc.bindGroup,
          cullMode: q.cullMode || 'back',
          order: q.order ?? 1.5,
          ...(q.vertex ? { vertexBuffers: [], draw: q.draw } : packMesh(ctx, q)),
        });
      }
      return res;
    };
  }
  return out;
}

function boxOf(meshes) {
  const b = [1e9, 1e9, -1e9, -1e9];
  for (const m of meshes) {
    const P = m.positions;
    if (!P) continue;
    for (let i = 0; i < P.length; i += 3) {
      if (P[i] < b[0]) b[0] = P[i];
      if (P[i] > b[2]) b[2] = P[i];
      if (P[i + 2] < b[1]) b[1] = P[i + 2];
      if (P[i + 2] > b[3]) b[3] = P[i + 2];
    }
  }
  return b[0] < b[2] ? [b[0] - 30, b[1] - 30, b[2] + 30, b[3] + 30] : null;
}
function normalsOf(m) {
  const P = m.positions,
    I = m.indices,
    N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const k of [a, b, c]) {
      N[k] += x;
      N[k + 1] += y;
      N[k + 2] += z;
    }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = 1 / (Math.hypot(N[i], N[i + 1], N[i + 2]) || 1);
    N[i] *= l;
    N[i + 1] *= l;
    N[i + 2] *= l;
  }
  return N;
}

//
function topField(meshes, box, c) {
  if (!meshes.length) return null;
  let [x0, z0, x1, z1] = box;
  while (((x1 - x0) * (z1 - z0)) / (c * c) > 6e6) c *= 1.5;
  const nx = Math.ceil((x1 - x0) / c) + 1,
    nz = Math.ceil((z1 - z0) / c) + 1;
  const hi = new Float32Array(nx * nz).fill(-1e9),
    lo = new Float32Array(nx * nz).fill(1e9);
  const put = (k, y) => {
    if (y > hi[k]) hi[k] = y;
    if (y < lo[k]) lo[k] = y;
  };
  for (const m of meshes) {
    const P = m.positions,
      I = m.indices;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        d = I[t + 2] * 3;
      const ax = (P[a] - x0) / c,
        az = (P[a + 2] - z0) / c,
        bx = (P[b] - x0) / c,
        bz = (P[b + 2] - z0) / c,
        cx = (P[d] - x0) / c,
        cz = (P[d + 2] - z0) / c;
      const ay = P[a + 1],
        by = P[b + 1],
        cy = P[d + 1];
      for (let q = 0; q < 3; q++) {
        const o = I[t + q] * 3,
          i = Math.round((P[o] - x0) / c),
          j = Math.round((P[o + 2] - z0) / c);
        if (i >= 0 && j >= 0 && i < nx && j < nz) {
          const k = j * nx + i;
          if (P[o + 1] < lo[k]) lo[k] = P[o + 1];
        }
      }
      const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(det) < 1e-9) continue;
      const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
        i1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx)));
      const j0 = Math.max(0, Math.ceil(Math.min(az, bz, cz))),
        j1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz)));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const w1 = ((i - ax) * (cz - az) - (cx - ax) * (j - az)) / det,
            w2 = ((bx - ax) * (j - az) - (i - ax) * (bz - az)) / det;
          if (w1 < -1e-4 || w2 < -1e-4 || w1 + w2 > 1.0001) continue;
          put(j * nx + i, ay + (by - ay) * w1 + (cy - ay) * w2);
        }
    }
  }
  return {
    top(x, z) {
      const u = (x - x0) / c,
        v = (z - z0) / c,
        i = Math.floor(u),
        j = Math.floor(v);
      if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return null;
      const k = j * nx + i,
        a = hi[k],
        b = hi[k + 1],
        e = hi[k + nx],
        f = hi[k + nx + 1];
      if (a < -1e8 || b < -1e8 || e < -1e8 || f < -1e8) return null;
      const s = u - i,
        t = v - j;
      return (a * (1 - s) + b * s) * (1 - t) + (e * (1 - s) + f * s) * t;
    },
    //
    low(x, z, cell) {
      const R = Math.max(1, Math.ceil(cell / c)),
        i = Math.round((x - x0) / c),
        j = Math.round((z - z0) / c);
      if (i - R < 0 || j - R < 0 || i + R >= nx || j + R >= nz) return null;
      let m = 1e9;
      for (let v = -R; v <= R; v++)
        for (let u = -R; u <= R; u++) {
          const k = (j + v) * nx + i + u;
          if (hi[k] < -1e8) return null;
          if (lo[k] < m) m = lo[k];
        }
      return m - 0.5 - cell * 0.25;
    },
  };
}

function packMesh(ctx, m) {
  const P = m.positions,
    N = m.normals || normalsOf(m),
    n = P.length / 3,
    W = 16,
    V = new Float32Array(n * W);
  for (let i = 0; i < n; i++) {
    const o = i * W;
    V[o] = P[i * 3];
    V[o + 1] = P[i * 3 + 1];
    V[o + 2] = P[i * 3 + 2];
    V[o + 3] = N[i * 3];
    V[o + 4] = N[i * 3 + 1];
    V[o + 5] = N[i * 3 + 2];
    V[o + 6] = m.sun ? m.sun[i] : -1;
    V[o + 7] = m.occ ? m.occ[i] : -1;
    for (let k = 0; k < 4; k++) {
      V[o + 8 + k] = m.a ? m.a[i * 4 + k] : 0;
      V[o + 12 + k] = m.b ? m.b[i * 4 + k] : 0;
    }
  }
  const I = m.indices instanceof Uint32Array ? m.indices : Uint32Array.from(m.indices);
  const vb = ctx.buffer(V, 32),
    ib = ctx.buffer(I, 16);
  //
  const chunks = (m.chunks || [{ first: 0, count: I.length }]).map((c) => {
    if (c.lo) return c;
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let t = c.first; t < c.first + c.count; t++)
      for (let k = 0; k < 3; k++) {
        const v = P[I[t] * 3 + k];
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
    return { ...c, lo, hi };
  });
  const at = (l, o, f) => ({ shaderLocation: l, offset: o * 4, format: f });
  return {
    vertexBuffers: [
      {
        arrayStride: W * 4,
        attributes: [
          at(0, 0, 'float32x3'),
          at(1, 3, 'float32x3'),
          at(2, 6, 'float32x2'),
          at(3, 8, 'float32x4'),
          at(4, 12, 'float32x4'),
        ],
      },
    ],
    draw: m.draw
      ? (p, view) => {
          p.setVertexBuffer(0, vb);
          p.setIndexBuffer(ib, 'uint32');
          m.draw(p, view);
        }
      : (p, view) => {
          p.setVertexBuffer(0, vb);
          p.setIndexBuffer(ib, 'uint32');
          const pl = view.planes;
          for (const c of chunks) {
            if (c.on && !c.on(view)) continue;
            let vis = true;
            if (pl)
              for (const q of pl)
                if (
                  q[0] * (q[0] > 0 ? c.hi[0] : c.lo[0]) +
                    q[1] * (q[1] > 0 ? c.hi[1] : c.lo[1]) +
                    q[2] * (q[2] > 0 ? c.hi[2] : c.lo[2]) +
                    q[3] <
                  0
                ) {
                  vis = false;
                  break;
                }
            if (vis) p.drawIndexed(c.count, 1, c.first);
          }
        },
  };
}
