import { Mesh, VS, emit, cullAway } from './mesh.js';
import { voxelize, bakeAO, bakeSun } from './build.js';
import { buildShell, boulderSpec, cragSpec, outcropSpec, slabSpec } from './shapes.js';
import { columns, snowCaps, snowDrift } from './snow.js';
import { screeField } from './scree.js';
import { fitSpec, patchFn } from './fit.js';
import { prowSpec, measureMass } from './prow.js';
import { spurMesh } from './spur.js';
import { wornMesh } from './worn.js';
import { platesMesh } from './plates.js';
import { clamp, sstep, mix, rng } from './util.js';

export function makeSpec(desc, geo) {
  const o = desc.opt || {};
  switch (desc.kind) {
    case 'cliff':
      return cragSpec(desc.seed, desc.size, geo, o);
    case 'mass':
      return !o.wrap && measureMass(desc.patch, desc.size)
        ? prowSpec(desc.seed, desc.size, geo, desc.patch, o)
        : fitSpec(desc.seed, desc.size, geo, desc.patch, o);
    case 'outcrop':
      return outcropSpec(desc.seed, desc.size, geo, desc.patch ? { ...o, ground: patchFn(desc.patch) } : o);
    case 'slab':
      return slabSpec(desc.seed, desc.size, geo, desc.patch ? { ...o, ground: patchFn(desc.patch) } : o);
    default:
      return boulderSpec(desc.seed, desc.size, geo, { kind: desc.kind, ...o });
  }
}
export function defaultEdge(desc) {
  const s = desc.size;
  return desc.kind === 'cliff' || desc.kind === 'mass'
    ? s / 100
    : desc.kind === 'outcrop'
      ? s / 40
      : desc.kind === 'slab'
        ? s / (desc.opt?.hunt ? 80 : desc.opt?.worn ? 110 : 85)
        : desc.kind === 'erratic'
          ? s / 70
          : s / 16;
}

function buildSpur(desc, geo, o) {
  const S = spurMesh(desc.seed, desc.size, geo, desc.patch, desc.opt || {});
  const m = new Mesh(),
    ground = patchFn(desc.patch),
    snowOn = (desc.snow?.depth ?? 0.13) > 0;
  emit(
    m,
    S,
    (x, y, z, a, b, c, A, v) => {
      A[1] = snowOn ? S.snow[v] : 0;
      A[2] = S.at[v * 5];
      A[3] = S.at[v * 5 + 1];
      A[4] = S.at[v * 5 + 2];
      A[6] = S.at[v * 5 + 3];
      A[8] = S.at[v * 5 + 4];
      A[10] = 9;
      A[11] = 2;
    },
    0.3,
  );
  const nRock = m.nv,
    iRock = m.i.n;
  if (o.ao !== false && m.nv) {
    const vx = voxelize(m, Math.max(S.e * 1.2, desc.size / 60), 3, ground);
    bakeAO(m, vx, clamp(desc.size * 0.4, 0.5, 30));
    if (o.sun) bakeSun(m, vx, o.sun, desc.size * 3);
  }
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9],
    V = m.v.a;
  for (let i = 0; i < m.nv; i++)
    for (let k = 0; k < 3; k++) {
      const v = V[i * VS + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  return {
    ...m.out(),
    lo,
    hi,
    iRock,
    nRock,
    info: { e: S.e, lod: 0, frame: S.G },
    kind: desc.kind,
    size: desc.size,
    blocks: S.blocks,
    drift: null,
    foot: S.foot,
  };
}

function buildWorn(desc, geo, o) {
  const lod = o.lod || 0,
    e = (desc.edge || defaultEdge(desc)) * (o.lodScale || 2.2) ** lod,
    size = desc.size,
    opt = desc.opt || {};
  const ground = o.ground || (o.groundPatch ? patchFn(o.groundPatch) : desc.patch ? patchFn(desc.patch) : () => 0);
  const snow = { depth: 0.13, ...(desc.snow || {}), ...(o.snow || {}) },
    one = desc.kind !== 'slab';
  const depth = snow.depth > 0 ? clamp(snow.depth * 1.3, 0.05, 0.2) * clamp(size / 3, opt.hunt ? 0.3 : 0.6, 1.15) : 0;
  const S = wornMesh(desc.seed, size, geo, e, ground, depth, { ...opt, one });
  const m = new Mesh();
  emit(
    m,
    S,
    (x, y, z, a, b, c, A, v) => {
      A[1] = S.snow[v];
      A[2] = S.at[v * 5];
      A[3] = S.at[v * 5 + 1];
      A[4] = S.at[v * 5 + 2];
      A[6] = S.at[v * 5 + 3];
      A[8] = S.at[v * 5 + 4];
      A[10] = y - ground(x, z);
      A[11] = 3;
    },
    0.6,
    (v) => S.snow[v] > 0.6,
  );
  const nRock = m.nv,
    iRock = m.i.n,
    info = { e, lod, frame: S.G };
  let drift = null;
  if (snow.depth > 0 && snow.drift !== 0) {
    const reach = clamp(size * 0.4, 0.25, 2.5),
      cell = Math.max(e * 1.5, (size * 1.6 + reach * 3) / (lod ? 70 : 100));
    const C = columns(S.pos, S.tri, cell, reach * 1.7);
    const dh = (snow.drift ?? (opt.hunt ? 0.7 : 1.2)) * clamp(size * 0.09, opt.hunt ? 0.03 : 0.05, 0.45);
    const dr = snowDrift(C, {
      height: dh,
      reach,
      ground,
      seed: desc.seed,
      wind: snow.wind || [-(opt.lit || 1), -0.5],
      stride: cell < reach / 6 ? 2 : 1,
      sink: Math.max(0.03, dh * 0.15),
      fieldOnly: !!o.driftField,
      fill: true,
    });
    if (dr && o.driftField) drift = dr;
    else if (dr)
      emit(
        m,
        dr,
        (x, y, z, a, b, c, A, v) => {
          A[1] = 1;
          A[6] = dr.thick[v];
          A[7] = 2;
        },
        -1,
      );
    info.cell = cell;
  }
  if (o.ao !== false && m.nv) {
    bakeAO(m, voxelize(m, Math.max(e * 1.5, size / 50), 3, ground), clamp(size * 0.4, opt.hunt ? 0.25 : 0.5, 20));
    const V = m.v.a;
    for (let i = nRock; i < m.nv; i++) V[i * VS + 6] = 0.35 + 0.65 * V[i * VS + 6];
  }
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9],
    V = m.v.a;
  for (let i = 0; i < m.nv; i++)
    for (let k = 0; k < 3; k++) {
      const v = V[i * VS + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  return { ...m.out(), lo, hi, iRock, nRock, info, kind: desc.kind, size, blocks: [], drift };
}

function buildPlates(desc, geo, o) {
  const lod = o.lod || 0,
    e = (desc.edge || defaultEdge(desc)) * (o.lodScale || 2.2) ** lod,
    size = desc.size,
    opt = desc.opt || {};
  const ground = o.ground || (o.groundPatch ? patchFn(o.groundPatch) : desc.patch ? patchFn(desc.patch) : () => 0);
  const snow = { depth: 0.13, ...(desc.snow || {}), ...(o.snow || {}) },
    one = desc.kind !== 'slab';
  const depth = snow.depth > 0 ? clamp(snow.depth * 0.8, 0.04, 0.14) * clamp(size / 3, opt.hunt ? 0.26 : 0.6, 1.1) : 0;
  const S = platesMesh(desc.seed, size, geo, e, ground, depth, { ...opt, one });
  const m = S.mesh,
    nRock = m.nv,
    iRock = m.i.n,
    info = { e, lod, frame: S.G };
  const streak = new Float32Array(nRock);
  for (let i = 0; i < nRock; i++) streak[i] = m.v.a[i * VS + 11];
  let drift = null;
  if (depth > 0 && S.tri.length) {
    const reach = clamp(size * 0.4, 0.25, 2.5),
      cell = Math.max(e, (size * 1.6 + reach * 3) / (lod ? 90 : 150), depth * 0.2);
    const C = columns(S.pos, S.tri, cell, reach * 1.7);
    const caps = snowCaps(C, {
      depth,
      ground,
      seed: desc.seed * 1.7,
      cover: snow.cover ?? 0.8,
      minNy: snow.minNy ?? 0.74,
      noiseScale: Math.max(depth * 7, size * 0.2),
      minArea: Math.max(depth * depth * 8, (size * (opt.hunt ? 0.2 : 0.1)) ** 2),
      minWidth: depth * 0.6,
      edgeW: 3,
      uneven: true,
    });
    emit(
      m,
      caps,
      (x, y, z, a, b, c, A, v) => {
        A[1] = 1;
        A[6] = caps.thick[v];
        A[7] = 1;
      },
      -1,
    );
    if (snow.drift !== 0) {
      const dh = (snow.drift ?? (opt.hunt ? 0.6 : 0.7)) * clamp(size * 0.09, opt.hunt ? 0.03 : 0.05, 0.45);
      const dr = snowDrift(C, {
        height: dh,
        reach,
        ground,
        seed: desc.seed,
        wind: snow.wind || [-(opt.lit || 1), -0.5],
        stride: cell < reach / 6 ? 2 : 1,
        sink: Math.max(0.03, dh * 0.15),
        fieldOnly: !!o.driftField,
        fill: true,
      });
      if (dr && o.driftField) drift = dr;
      else if (dr)
        emit(
          m,
          dr,
          (x, y, z, a, b, c, A, v) => {
            A[1] = 1;
            A[6] = dr.thick[v];
            A[7] = 2;
          },
          -1,
        );
    }
    info.cell = cell;
  }
  if (o.ao !== false && m.nv) {
    const vx = voxelize(m, Math.max(e * 1.5, size / 50), 3, ground);
    bakeAO(m, vx, clamp(size * 0.4, 0.25, 20));
    if (opt.sun) bakeSun(m, vx, opt.sun, size * 0.8);
    const V = m.v.a;
    for (let i = 0; i < nRock; i++) V[i * VS + 11] = streak[i];
    for (let i = nRock; i < m.nv; i++) V[i * VS + 6] = 0.35 + 0.65 * V[i * VS + 6];
  }
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9],
    V = m.v.a;
  for (let i = 0; i < m.nv; i++)
    for (let k = 0; k < 3; k++) {
      const v = V[i * VS + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  return { ...m.out(), lo, hi, iRock, nRock, info, kind: desc.kind, size, blocks: [], drift };
}

export function buildAsset(desc, geo, o = {}) {
  if (!desc.opt?.sharp && !desc.opt?.worn && (desc.kind === 'slab' || desc.kind === 'erratic'))
    return buildPlates(desc, geo, o);
  if (!desc.opt?.sharp && (desc.kind === 'slab' || desc.kind === 'erratic')) return buildWorn(desc, geo, o);
  if (desc.kind === 'mass' && !desc.opt?.wrap && !desc.opt?.prow && measureMass(desc.patch, desc.size))
    return buildSpur(desc, geo, o);
  const spec = o.spec || makeSpec(desc, geo);
  const lod = o.lod || 0,
    e = (desc.edge || defaultEdge(desc)) * (o.lodScale || 2.2) ** lod;
  const ground =
    o.ground ||
    (o.groundPatch
      ? patchFn(o.groundPatch)
      : desc.patch
        ? patchFn(desc.patch)
        : spec.slope
          ? (x, z) => -z * spec.slope
          : () => 0);
  const S = buildShell(spec, geo, e, { ground });
  const m = new Mesh();
  const seen = (X) => (o.eyes ? cullAway(X, o.eyes) : X);
  emit(
    m,
    seen(S),
    (x, y, z, a, b, c, A, v) => {
      A[2] = S.at[v * 5];
      A[3] = S.at[v * 5 + 1];
      A[4] = S.at[v * 5 + 2];
      A[6] = S.at[v * 5 + 3];
      A[8] = S.at[v * 5 + 4];
      A[10] = y - ground(x, z);
      A[11] = desc.snow?.hold ?? (desc.kind === 'slab' ? 0.2 : desc.kind === 'erratic' ? 0.1 : 0);
    },
    spec.crease ?? 0.7,
  );
  const nRock = m.nv,
    iRock = m.i.n;
  const size = desc.size,
    big = desc.kind === 'cliff' || desc.kind === 'mass';
  const snow = { depth: 0.13, cover: 1, ...(desc.snow || {}), ...(o.snow || {}) };
  if (desc.kind === 'slab') {
    snow.depth = Math.min(0.2, snow.depth * 1.15);
    snow.cover = desc.snow?.cover ?? 0.9;
    snow.minNy ??= 0.68;
    snow.lip = 0.45;
    snow.drift ??= 1.2;
    snow.dust ??= 0.8;
    snow.wind = [(desc.opt?.lit || 1) * -1, -0.5];
  }
  if (desc.kind === 'erratic') {
    snow.minNy ??= 0.74;
    snow.depth = Math.min(0.2, snow.depth * 1.2);
  }
  if (desc.kind === 'outcrop') {
    snow.depth *= 1.1;
    snow.cover = desc.snow?.cover ?? 0.85;
    snow.minNy ??= 0.68;
  }
  const info = { e, lod, frame: spec.G || spec.parts?.[0]?.G || geo.frame };
  let blocks = [],
    drift = null;
  const sk = desc.scree ?? (desc.kind === 'cliff' ? 1 : 0);
  if (big && sk > 0 && spec.surf) {
    const r = rng(desc.seed * 31 + 7),
      P = new Float64Array(8),
      src = [],
      fans = [];
    const nf = Math.max(2, Math.round((spec.width / size) * 2));
    for (let i = 0; i < nf; i++)
      fans.push([0.15 + (0.7 * (i + r.range(0.2, 0.8))) / nf, r.range(0.2, 0.36), r.range(0.06, 0.14)]);
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (let i = 0; i <= 80; i++) {
      const u = 0.06 + (0.88 * i) / 80;
      let hgt = 0.1 + 0.04 * Math.sin(u * 23 + desc.seed);
      for (const f of fans) hgt = Math.max(hgt, f[1] * Math.max(0, 1 - Math.abs(u - f[0]) / f[2]));
      hgt *= sk * sstep(0, 0.12, Math.min(u, 1 - u) - 0.04);
      if (hgt < 0.01) continue;
      spec.surf(u, 0.08, P);
      const g = ground(P[0], P[2]);
      const y = g + hgt * size;
      let v = 0.08;
      for (let it = 0; it < 12; it++) {
        spec.surf(u, v, P);
        if (P[1] >= y) break;
        v += 0.03;
      }
      src.push({ x: P[0] - P[3] * size * 0.03, y, z: P[2] - P[5] * size * 0.03 });
      x0 = Math.min(x0, P[0]);
      x1 = Math.max(x1, P[0]);
      z0 = Math.min(z0, P[2]);
      z1 = Math.max(z1, P[2]);
    }
    if (src.length) {
      const pad = (size * 0.36 * sk) / 0.65 + size * 0.12,
        box = [x0 - pad, z0 - pad * 0.6, x1 + pad, z1 + pad];
      const cell = Math.max(e * 2.5, (box[2] - box[0]) / 120);
      const F = screeField(src, box, ground, {
        cell,
        seed: desc.seed,
        scale: size * 0.5,
        cx: 0,
        cz: 0,
        blocks: desc.blocks ?? 70,
        dmin: Math.max(0.3, size * 0.015),
        dmax: Math.max(1.2, size * 0.09),
        snow: snow.depth > 0 ? 0.66 : -1,
      });
      emit(
        m,
        F,
        (x, y, z, a, b, c, A, v) => {
          A[1] = F.cover[v];
          A[7] = 3;
        },
        -1,
      );
      blocks = F.blocks;
    }
  }
  if (snow.depth > 0 && S.tri.length && (snow.caps !== 0 || snow.drift !== 0)) {
    const depth = big
      ? Math.max(snow.depth, Math.min(size * 0.012, 0.8)) * (snow.cliffK ?? 1)
      : Math.min(snow.depth, size * 0.1 + 0.02);
    const reach = big ? size * 0.1 : clamp(size * 0.4, 0.25, 2.5);
    const ext = big ? Math.max(spec.width, spec.depth) : size * 1.6;
    const wantDrift = snow.drift !== 0 && !(big && sk > 0);
    const cell = Math.max(
      e * (lod ? 1.0 : 1.1),
      (ext + (wantDrift ? reach * 3 : 0)) / (lod ? 100 : big ? 200 : desc.kind === 'slab' ? 130 : 170),
      depth * 0.25,
    );
    const C = columns(S.pos, S.tri, cell, wantDrift ? reach * 1.7 : cell * 3);
    if (snow.caps !== 0) {
      const caps = snowCaps(C, {
        depth,
        ground,
        seed: desc.seed * 1.7,
        cover: snow.cover,
        minNy: snow.minNy ?? (big ? 0.72 : 0.64),
        noiseScale: Math.max(depth * 7, size * 0.25),
        minArea: big
          ? Math.max(depth * depth * 30, (size * 0.06) ** 2)
          : Math.max(depth * depth * 10, (size * 0.18) ** 2),
        minWidth: big ? depth * 1.2 : depth * 0.5,
        lip: snow.lip,
      });
      emit(
        m,
        seen(caps),
        (x, y, z, a, b, c, A, v) => {
          A[1] = 1;
          A[6] = caps.thick[v];
          A[7] = 1;
        },
        -1,
      );
    }
    if (wantDrift) {
      const dh = (snow.drift ?? 1) * (big ? Math.min(size * 0.05, 2) : clamp(size * 0.09, 0.05, 0.45));
      const dr = snowDrift(C, {
        height: dh,
        reach,
        ground,
        seed: desc.seed,
        wind: snow.wind || [0.8, 0.6],
        stride: cell < reach / 6 ? 2 : 1,
        sink: Math.max(0.03, dh * 0.15),
        fieldOnly: !!o.driftField,
      });
      if (dr && o.driftField) drift = dr;
      else if (dr)
        emit(
          m,
          dr,
          (x, y, z, a, b, c, A, v) => {
            A[1] = 1;
            A[6] = dr.thick[v];
            A[7] = 2;
          },
          -1,
        );
    }
    info.cell = cell;
  }
  if (o.ao !== false && m.nv) {
    const cellA = Math.max(e * (big ? 1.2 : 1.5), size / (big ? 90 : 36));
    const vx = voxelize(m, cellA, 3, ground);
    bakeAO(m, vx, clamp(size * (big ? 0.25 : 0.5), 0.5, 20));
    if (o.sun) bakeSun(m, vx, o.sun, size * 2.5);
    const V = m.v.a;
    for (let i = 0; i < m.nv; i++) {
      const q = i * VS;
      if (V[q + 13] === 0) {
        const ny = V[q + 4],
          cav = V[q + 9],
          sky = V[q + 11];
        V[q + 7] =
          snow.depth > 0
            ? clamp(
                (0.2 +
                  sstep(0.1, 0.8, ny) * 0.5 +
                  Math.max(0, -cav) * 0.4 +
                  V[q + 12] * 0.25 -
                  Math.max(0, cav) * 0.2) *
                  (0.4 + 0.6 * sky),
              ) * (snow.dust ?? 1)
            : 0;
      } else if (V[q + 13] < 3) V[q + 6] = 0.35 + 0.65 * V[q + 6];
    }
  }
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9],
    V = m.v.a;
  for (let i = 0; i < m.nv; i++)
    for (let k = 0; k < 3; k++) {
      const v = V[i * VS + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  return { ...m.out(), lo, hi, iRock, nRock, info, kind: desc.kind, size, blocks, drift };
}
