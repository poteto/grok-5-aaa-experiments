import { buildRubbleVariants } from './rubbleMeshes.js';
import { makeRng, smooth, sat, vnoise, ihash } from './util.js';
import { rippleInfo } from './ripples.js';
import { sphereVisible } from '../lib/instancer.js';
import { RUBBLE_WGSL, RUBBLE_SHADOW_WGSL } from './rubbleShader.js';
import { MARGIN, MARGIN_TINT, BLOCK_TINT } from './margin.js';

const IF = 16;

const PAL = {
  branch: [
    [0.44, 0.41, 0.36],
    [0.36, 0.32, 0.26],
    [0.3, 0.25, 0.19],
    [0.33, 0.28, 0.22],
    [0.28, 0.22, 0.16],
    [0.38, 0.34, 0.28],
    [0.33, 0.25, 0.24],
    [0.24, 0.22, 0.16],
  ],
  block: [
    [0.29, 0.25, 0.2],
    [0.33, 0.28, 0.22],
    [0.26, 0.22, 0.18],
  ],
  plate: [
    [0.42, 0.38, 0.33],
    [0.3, 0.25, 0.19],
    [0.36, 0.31, 0.26],
  ],
  shell: [
    [0.62, 0.58, 0.51],
    [0.55, 0.49, 0.4],
    [0.58, 0.46, 0.42],
    [0.48, 0.41, 0.33],
    [0.64, 0.62, 0.57],
  ],
  halimeda: [
    [0.55, 0.55, 0.48],
    [0.48, 0.5, 0.42],
    [0.2, 0.26, 0.12],
  ],
};

const Q = [0, 0, 0, 1];
function qmulTo(ax, ay, az, aw, bx, by, bz, bw) {
  Q[0] = aw * bx + ax * bw + ay * bz - az * by;
  Q[1] = aw * by - ax * bz + ay * bw + az * bx;
  Q[2] = aw * bz + ax * by - ay * bx + az * bw;
  Q[3] = aw * bw - ax * bx - ay * by - az * bz;
}

function quatFromUpYaw(ux, uy, uz, yaw, tx, tz) {
  const s = Math.sqrt(ux * ux + uz * uz);
  if (s < 1e-6) {
    Q[0] = Q[1] = Q[2] = 0;
    Q[3] = 1;
  } else {
    const a = Math.atan2(s, uy) / 2,
      sh = Math.sin(a) / s;
    Q[0] = uz * sh;
    Q[1] = 0;
    Q[2] = -ux * sh;
    Q[3] = Math.cos(a);
  }
  qmulTo(Q[0], Q[1], Q[2], Q[3], 0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
  qmulTo(Q[0], Q[1], Q[2], Q[3], Math.sin(tx / 2), 0, 0, Math.cos(tx / 2));
  qmulTo(Q[0], Q[1], Q[2], Q[3], 0, 0, Math.sin(tz / 2), Math.cos(tz / 2));
  return Q;
}

export function buildRubbleGeometry() {
  const variants = buildRubbleVariants();
  const open = (v) => v.kind === 'shell' || v.kind === 'halimeda';
  let nv = 0,
    ni = 0;
  for (const v of variants)
    for (const m of v.lods) {
      const c = open(v) ? 2 : 1;
      nv += (m.vertices.length / 16) * c;
      ni += m.indices.length * c;
    }
  const VB = new Float32Array(nv * 16),
    IB = new Uint32Array(ni);
  let ov = 0,
    oi = 0;
  const out = variants.map((v) => ({
    id: v.id,
    kind: v.kind,
    size: v.size,
    thick: v.thick,
    ranges: v.lods.map((m) => {
      const n = m.vertices.length / 16,
        first = oi;
      VB.set(m.vertices, ov * 16);
      for (let i = 0; i < m.indices.length; i++) IB[oi++] = m.indices[i] + ov;
      ov += n;
      if (open(v)) {
        VB.set(m.vertices, ov * 16);
        for (let i = 0; i < n; i++) {
          const o = (ov + i) * 16 + 3;
          VB[o] = -VB[o];
          VB[o + 1] = -VB[o + 1];
          VB[o + 2] = -VB[o + 2];
        }
        for (let i = 0; i < m.indices.length; i += 3) {
          IB[oi++] = m.indices[i] + ov;
          IB[oi++] = m.indices[i + 2] + ov;
          IB[oi++] = m.indices[i + 1] + ov;
        }
        ov += n;
      }
      return { first, count: oi - first, tris: m.indices.length / 3 };
    }),
  }));
  return { variants: out, VB, IB };
}

const KIND = {
  branch: { max: 19, l0: 1.3, l1: 3.2, shadow: 6, tilt: 0.4, h: (v) => v.thick, ref: 0.2 },
  tangle: { max: 26, l0: 1.3, l1: 3.2, shadow: 8, tilt: 0.25, h: (v) => v.thick, ref: 0.3 },
  block: { max: 60, l0: 5, l1: 14, shadow: 45, tilt: 0.3, h: (v) => v.size * 0.3 },
  plate: { max: 15, l0: 2.2, l1: 6, shadow: 7, tilt: 0.3, h: (v) => v.size * 0.2 },
  shell: { max: 8, l0: 1.2, l1: 3.5, shadow: 0, tilt: 0.35, h: (v) => v.size * 0.2, small: true },
  halimeda: { max: 7, l0: 1.5, l1: 4, shadow: 0, tilt: 0.3, h: (v) => v.size * 0.2, small: true },
};

const pipeCache = new WeakMap();
export function rubblePipelines(engine) {
  let p = pipeCache.get(engine.device);
  if (p) return p;
  const bgl = engine.device.createBindGroupLayout({
    label: 'sandRubble',
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }],
  });
  p = {
    bgl,
    pipe: engine.createPipeline({ label: 'sandRubble', wgsl: RUBBLE_WGSL, bindGroupLayouts: [bgl], cullMode: 'back' }),
    spipe: engine.createShadowPipeline({
      label: 'sandRubbleShadow',
      wgsl: RUBBLE_SHADOW_WGSL,
      bindGroupLayouts: [bgl],
      cullMode: 'none',
    }),
  };
  pipeCache.set(engine.device, p);
  return p;
}

export function createRubble(ctx, terrain, F, geom) {
  const t0 = performance.now();
  const { engine } = ctx;
  let rng = makeRng(engine.rng('sand-rubble').next() * 4294967296),
    inMargin = false;
  geom ||= buildRubbleGeometry();
  const variants = geom.variants.map((v) => ({
    ...v,
    cfg: KIND[v.kind],
    hgt: KIND[v.kind].h(v),
    pal: PAL[v.kind] || PAL.branch,
    block: v.kind === 'block',
  }));
  const byKind = {};
  variants.forEach((v, i) => {
    (byKind[v.kind] ||= []).push(i);
  });
  const { nx, nz, cell, minX, minZ, view } = F,
    N = nx * nz,
    S = F.sample;
  let cap0 = 24576,
    buf = new Float32Array(cap0 * IF),
    owner = new Uint8Array(cap0),
    count = 0;
  const counts = new Int32Array(variants.length);
  const clr = ctx.clearance,
    clrNear = new Uint8Array(view.nx * view.nz);
  const growth = (x, y, z, r, h) =>
    clr.growthClearance ? clr.growthClearance(x, y, z, r, h) : clr.clearance(x, y + r * 0.5, z, r);
  const clearNear = (x, z) => {
    const i = Math.round(x - minX),
      j = Math.round(z - minZ),
      k = j * view.nx + i;
    if (!clrNear[k])
      clrNear[k] = clr.clearance(minX + i, S(F.height, minX + i, minZ + j) + 0.5, minZ + j, 1.5) < 1.0 ? 2 : 1;
    return clrNear[k] === 2;
  };
  const head = new Int32Array(N).fill(-1);
  let next = new Int32Array(cap0),
    rad = new Float32Array(cap0);
  const occupied = (x, z, r) => {
    const e = 0.7 * r + 0.35;
    const i0 = Math.max(0, ((x - e - minX) / cell) | 0),
      i1 = Math.min(nx - 1, ((x + e - minX) / cell) | 0);
    const j0 = Math.max(0, ((z - e - minZ) / cell) | 0),
      j1 = Math.min(nz - 1, ((z + e - minZ) / cell) | 0);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++)
        for (let o = head[j * nx + i]; o >= 0; o = next[o]) {
          const dx = buf[o * IF] - x,
            dz = buf[o * IF + 2] - z,
            m = (rad[o] + r) * 0.7;
          if (dx * dx + dz * dz < m * m) return true;
        }
    return false;
  };
  const PC = 0.1,
    PT = 40,
    ptx = Math.ceil((F.maxX - minX) / 4) + 1,
    tiles = new Array(ptx * (Math.ceil((F.maxZ - minZ) / 4) + 1)).fill(null);
  const pileAt = (x, z) => {
    const i = ((x - minX) / PC) | 0,
      j = ((z - minZ) / PC) | 0,
      t = tiles[((j / PT) | 0) * ptx + ((i / PT) | 0)];
    return t ? t[(j % PT) * PT + (i % PT)] : 0;
  };
  const pileAdd = (x, z, r, h) => {
    const i0 = Math.max(0, ((x - r - minX) / PC) | 0),
      i1 = ((x + r - minX) / PC) | 0,
      j0 = Math.max(0, ((z - r - minZ) / PC) | 0),
      j1 = ((z + r - minZ) / PC) | 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = minX + (i + 0.5) * PC - x,
          dz = minZ + (j + 0.5) * PC - z,
          d2 = (dx * dx + dz * dz) / (r * r);
        if (d2 >= 1) continue;
        const ti = ((j / PT) | 0) * ptx + ((i / PT) | 0),
          t = tiles[ti] || (tiles[ti] = new Float32Array(PT * PT)),
          q = (j % PT) * PT + (i % PT);
        t[q] = Math.min(0.3, t[q] + h * (1 - d2));
      }
  };
  const contact = (F.contact = new Float32Array(N)),
    churn = new Float32Array(N);
  const stamp = (A, x, z, cr, amt) => {
    const i0 = Math.max(0, Math.ceil((x - cr - minX) / cell)),
      i1 = Math.min(nx - 1, Math.floor((x + cr - minX) / cell));
    const j0 = Math.max(0, Math.ceil((z - cr - minZ) / cell)),
      j1 = Math.min(nz - 1, Math.floor((z + cr - minZ) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = minX + i * cell - x,
          dz = minZ + j * cell - z,
          dd = (dx * dx + dz * dz) / (cr * cr);
        if (dd < 1) {
          const k = j * nx + i;
          A[k] = Math.min(1, A[k] + (1 - dd) * amt);
        }
      }
  };
  const pick = (arr) => arr[Math.floor(rng.next() * arr.length)];
  let rockChecks = 0;
  const place = (
    vi,
    x,
    z,
    scale,
    sinkFrac,
    stretch = 1,
    yaw = NaN,
    col = null,
    coat = -1,
    stack = false,
    reach = 0,
  ) => {
    const v = variants[vi],
      small = v.cfg.small;
    if (x < minX + 0.5 || z < minZ + 0.5 || x > F.maxX - 0.5 || z > F.maxZ - 0.5) return false;
    const rm = F.ripple[(((z - minZ) / cell + 0.5) | 0) * nx + (((x - minX) / cell + 0.5) | 0)];
    if (rm > 0.3 && !v.block && !stack && !small) {
      const g = rippleInfo(x, z, S(F.bend, x, z), rm);
      let fr = g.ph / (Math.PI * 2);
      fr -= Math.floor(fr);
      const sh =
        ((fr < 0.5 ? -fr : 1 - fr) * Math.PI * 2 * 0.8 * Math.min(1, rm * g.env)) / (g.gx * g.gx + g.gz * g.gz);
      x += g.gx * sh;
      z += g.gz * sh;
    }
    const r = v.size * scale * 0.5 * Math.max(1, stretch * 0.85);
    const gx0 = (x - minX) / cell,
      gz0 = (z - minZ) / cell,
      gi = gx0 | 0,
      gj = gz0 | 0,
      gk = gj * nx + gi,
      gu = gx0 - gi,
      gv = gz0 - gj;
    const w0 = (1 - gu) * (1 - gv),
      w1 = gu * (1 - gv),
      w2 = (1 - gu) * gv,
      w3 = gu * gv;
    const D_ = F.dist,
      d = D_[gk] * w0 + D_[gk + 1] * w1 + D_[gk + nx] * w2 + D_[gk + nx + 1] * w3;
    if (d < -r * 0.3) return false;
    if (F.swept && F.swept[gk] > 0.6 && !small && !inMargin) return false;
    const stackable = stack && !v.block;
    if (!stackable && !small && occupied(x, z, r)) return false;
    const ph0 = stackable ? pileAt(x, z) : 0;
    if (stackable && ph0 > 0.09) return false;
    const H = F.height,
      y0 = H[gk] * w0 + H[gk + 1] * w1 + H[gk + nx] * w2 + H[gk + nx + 1] * w3;
    const hgt = v.block ? v.size * scale * 0.45 : v.thick ? v.thick * scale * 1.5 : r * 0.8;
    if (!small && (d < r + 0.3 || F.rockUp[gk] < hgt + 0.4)) {
      rockChecks++;
      const hb = F.base[gk];
      const q = F.T.rock(x, Math.max(y0, hb) + Math.max(0.06, hgt * 0.6), z, hb);
      if (q < (v.block ? r * 0.5 : r * 0.3)) return false;
    }
    if (clr && clearNear(x, z) && growth(x, y0 + ph0, z, r, hgt) < 0) return false;
    const e = cell,
      gx = H[gk + 1] - H[gk - 1],
      gz = H[gk + nx] - H[gk - nx];
    const kf = v.block ? 0.5 : 1,
      l = Math.sqrt(gx * gx + 4 * e * e + gz * gz);
    const ux = (-gx / l) * kf,
      uy = v.block ? 1 : (2 * e) / l,
      uz = (-gz / l) * kf,
      ul = Math.sqrt(ux * ux + uy * uy + uz * uz);
    const ta = v.cfg.tilt * (stackable ? 1.1 : 1);
    const q = quatFromUpYaw(
      ux / ul,
      uy / ul,
      uz / ul,
      yaw === yaw ? yaw : rng.next() * 6.2832,
      (rng.next() - 0.5) * ta,
      (rng.next() - 0.5) * ta,
    );
    col ||= pick(v.pal);
    const jit = 0.9 + rng.next() * 0.2;
    if (small) coat = rng.next() * 0.25;
    else if (coat < 0) coat = 0.15 + rng.next() * 0.7;
    if (count === cap0) {
      cap0 *= 2;
      const b2 = new Float32Array(cap0 * IF);
      b2.set(buf);
      buf = b2;
      const o2 = new Uint8Array(cap0);
      o2.set(owner);
      owner = o2;
      const n2 = new Int32Array(cap0);
      n2.set(next);
      next = n2;
      const r2 = new Float32Array(cap0);
      r2.set(rad);
      rad = r2;
    }
    const o = count * IF;
    buf[o] = x;
    buf[o + 1] = ph0 * 0.8 - v.hgt * scale * sinkFrac;
    buf[o + 2] = z;
    buf[o + 3] = scale;
    buf[o + 4] = q[0];
    buf[o + 5] = q[1];
    buf[o + 6] = q[2];
    buf[o + 7] = q[3];
    const tone = jit;
    buf[o + 8] = col[0] * tone;
    buf[o + 9] = col[1] * tone;
    buf[o + 10] = col[2] * tone;
    buf[o + 11] = reach;
    buf[o + 12] = rng.next();
    buf[o + 13] = coat;
    buf[o + 14] = stretch;
    buf[o + 15] = F.ao[gk];
    owner[count] = vi;
    rad[count] = r;
    counts[vi]++;
    if (!small) {
      next[count] = head[gk];
      head[gk] = count;
      if (stackable) pileAdd(x, z, Math.max(0.08, r * 1.1), v.hgt * scale * 0.5);
      stamp(contact, x, z, Math.max(0.2, r * 1.2 + 0.03), v.block ? 0.9 : 0.18);
      if (r > 0.06 && !inMargin) stamp(churn, x, z, r * 1.5 + 0.25, v.block ? 1 : Math.min(0.5, r * 3));
    }
    count++;
    return true;
  };
  let sMax = 1e-6;
  for (let k = 0; k < view.seen.length; k++) sMax = Math.max(sMax, view.seen[k]);
  const keepV = new Float32Array(view.seen.length),
    seenV = new Float32Array(view.seen.length);
  for (let k = 0; k < keepV.length; k++) {
    const dc = view.dist[k],
      s = view.seen[k] / sMax;
    seenV[k] = smooth(0.05, 0.5, s);
    const byD = dc < 5 ? 0.6 : dc < 12 ? 0.6 - 0.5 * smooth(5, 12, dc) : 0.1 - 0.08 * smooth(12, 20, dc);
    keepV[k] = Math.max(byD, 0.5 * seenV[k]);
  }
  const vAt = (A, x, z) =>
    A[
      Math.min(view.nz - 1, Math.max(0, Math.round(z - minZ))) * view.nx +
        Math.min(view.nx - 1, Math.max(0, Math.round(x - minX)))
    ];
  const clumpN = new Float32Array(N),
    clumpF = new Float32Array(N),
    cover = (F.rubbleVis = new Float32Array(N)),
    fillF = (F.rubbleFill = new Float32Array(N));
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (F.occ[k]) continue;
      const ap = F.apron[k],
        dr = F.drift[k],
        rb = F.rubble[k];
      if (ap + rb < 0.05) continue;
      const x = minX + i * cell,
        z = minZ + j * cell;
      const p =
        i & 1 && clumpN[k - 1]
          ? clumpN[k - 1]
          : j & 1 && clumpN[k - nx]
            ? clumpN[k - nx]
            : vnoise(x * 0.4, z * 0.4, 79) * 0.5 +
              vnoise(x * 1.1, z * 1.1, 77) * 0.3 +
              vnoise(x * 2.6, z * 2.6, 78) * 0.2;
      clumpN[k] = p;
      const c = Math.max(smooth(0.47, 0.6, p), smooth(0.75, 1.0, ap) * 0.7 * smooth(0.33, 0.5, p));
      clumpF[k] = c;
      const cv = Math.max(sat(ap * 1.1 + Math.min(rb, ap + 0.5) * 0.3) * (0.15 + 0.85 * c), sat(dr * 1.1));
      cover[k] = cv;
      fillF[k] = Math.max(
        cv * (1 - 0.6 * vAt(keepV, x, z)) * (dr > 0 ? 0.8 : 0.9 - 0.4 * F.talus[k]),
        Math.min(1, dr * 0.9),
      );
    }
  const PI_ = { form: 0, yaw: 0, align: 0, col: 0 };
  const patchInfo = (x, z) => {
    const ci = Math.floor(x / 0.9 + 0.4 * Math.sin(z * 1.3)),
      cj = Math.floor(z / 0.9 + 0.4 * Math.sin(x * 1.1));
    PI_.form = ihash(ci, cj, 1);
    PI_.yaw = ihash(ci, cj, 2) * 6.2832;
    PI_.align = ihash(ci, cj, 3);
    PI_.col = ihash(ci, cj, 4);
    return PI_;
  };
  const BF = byKind.branch,
    TF = byKind.tangle;
  let nBlocks = 0;
  const pickBranch = (pi) =>
    rng.next() < 0.4 ? BF[Math.floor(pi.form * BF.length * 0.999 + rng.next() * 3) % BF.length] : pick(BF);
  const fragment = (px, pz, pi, grow, stack, reach) => {
    const yaw = pi.align < 0.3 ? pi.yaw + (rng.next() - 0.5) * 2.2 + (rng.next() < 0.5 ? Math.PI : 0) : NaN;
    const sc = (0.75 + Math.pow(rng.next(), 1.4) * 0.62) * grow;
    return place(
      pickBranch(pi),
      px,
      pz,
      sc,
      0.1 + rng.next() * 0.5,
      0.75 + rng.next() * 0.6,
      yaw,
      rng.next() < 0.5 ? PAL.branch[Math.floor(pi.col * PAL.branch.length)] : null,
      -1,
      stack,
      reach,
    );
  };
  const knot = (x, z, m, R, pi, grow, reach) => {
    for (let i = 0; i < m; i++) fragment(x + rng.gauss() * R, z + rng.gauss() * R, pi, grow, true, reach);
  };
  const placeOne = (px, pz, apron, pi, clump, reach = 0, grow = 1) => {
    const big = apron * apron;
    if (rng.next() < (reach ? 0 : 0.1 * big) && nBlocks < 140) {
      const ta = S(F.talus, px, pz);
      if (
        rng.next() >= 0.75 * ta &&
        place(
          pick(byKind.block),
          px,
          pz,
          (0.5 + rng.next() * 0.9) * (1 - 0.4 * ta),
          0.3,
          1,
          NaN,
          null,
          0.5 + rng.next() * 0.5,
        )
      )
        nBlocks++;
      return;
    }
    const stack = apron > 0.4 && clump > 0.4,
      u = rng.next(),
      g = grow * (0.9 + 0.25 * big);
    if (u < 0.78) fragment(px, pz, pi, g, stack, reach);
    else if (u < 0.86) {
      if (stack) place(pick(TF), px, pz, rng.range(0.85, 1.15) * g, 0.3, 1, NaN, null, -1, true, reach);
      else fragment(px, pz, pi, g, stack, reach);
    } else if (u < 0.9)
      place(pick(byKind.plate), px, pz, (0.6 + rng.next() * 0.8) * grow, 0.33, 1, NaN, null, -1, stack, reach);
    else if (u < 0.97)
      place(pick(byKind.shell), px, pz, (0.6 + rng.next() * 0.9) * grow, 0.3, 1, NaN, null, -1, stack, reach);
    else place(pick(byKind.halimeda), px, pz, 0.7 + rng.next() * 0.8, 0.1, 1, NaN, null, -1, stack);
  };
  for (const D of F.drifts) {
    const keep = D.hero ? 1 : vAt(keepV, D.x, D.z),
      reach = D.hero ? 1 : 0,
      grow = D.hero ? 1.35 : 1.1;
    const ca = Math.cos(D.ang),
      sa = Math.sin(D.ang);
    const at = (sp) => {
      const a = (rng.next() * 2 - 1) * D.len * sp,
        w = (rng.next() * 2 - 1) * D.wid * sp;
      return [D.x + a * ca - w * sa, D.z + a * sa + w * ca];
    };
    const area = Math.PI * D.len * D.wid;
    const shelly = D.kind > 0.75;
    const dcol = rng.next(),
      dyaw = -D.ang + (rng.next() < 0.5 ? 0 : 1.57);
    const info = (x, z) => {
      const pi = { ...patchInfo(x, z) };
      if (rng.next() < 0.4) pi.col = dcol;
      if (rng.next() < 0.3) {
        pi.yaw = dyaw;
        pi.align = 0.2;
      }
      return pi;
    };
    if (!shelly)
      for (let n = 0; n < (D.hero ? 7 : 3); n++) {
        const [x, z] = at(0.8);
        if (S(F.drift, x, z) > 0.4)
          place(pick(TF), x, z, rng.range(0.9, 1.2) * grow, 0.3, 1, NaN, null, -1, false, reach);
      }
    for (let n = 0; n < area * (shelly ? 4 : 12) * keep; n++) {
      const [x, z] = at(1.3),
        dr = S(F.drift, x, z);
      if (rng.next() > dr * 1.2) continue;
      knot(x, z, 2 + Math.floor(rng.next() * 3 * (0.5 + dr)), 0.16, info(x, z), grow, reach);
    }
    for (let n = 0; n < area * 3 * (shelly ? 40 : 12) * keep; n++) {
      const [x, z] = at(1.3),
        dr = S(F.drift, x, z);
      if (rng.next() > dr * dr * 1.3) continue;
      if (shelly && rng.next() < 0.6)
        place(pick(byKind.shell), x, z, rng.range(0.8, 1.8), 0.3, 1, NaN, null, -1, false, reach);
      else placeOne(x, z, 0.5 + 0.3 * dr, info(x, z), dr, reach, grow);
    }
    for (let n = 0; n < area * 16 * keep; n++) {
      const [x, z] = at(2.2),
        hl = S(F.halo, x, z);
      if (rng.next() > hl) continue;
      if (rng.next() < 0.45)
        place(
          pick(rng.next() < 0.8 ? byKind.shell : byKind.halimeda),
          x,
          z,
          rng.range(0.6, 1.5),
          0.3,
          1,
          NaN,
          null,
          -1,
          false,
          reach,
        );
      else placeOne(x, z, 0.3, patchInfo(x, z), 0, reach, grow);
    }
  }
  const A = cell * cell;
  for (let j = 4; j < nz - 4; j++)
    for (let i = 4; i < nx - 4; i++) {
      const k = j * nx + i;
      if (F.occ[k]) continue;
      if (F.apron[k] < 0.02 && F.rubble[k] < 0.05 && (i + j) & 3) continue;
      const x = minX + (i - 0.5) * cell,
        z = minZ + (j - 0.5) * cell;
      const stray = F.apron[k] < 0.02 && F.rubble[k] < 0.05;
      const ap = F.apron[k],
        c = clumpF[k],
        rb = Math.max(0, F.rubble[k] - F.drift[k]);
      let n = ((stray ? 0.8 : 0.2) + 100 * ap * ap * c + 8 * rb * (1 - ap) * c + 2 * ap) * A * vAt(keepV, x, z);
      let pi = null;
      const sp = stray ? cell * 4 : cell;
      while (n > 0 && rng.next() < n) {
        n -= 1;
        const px = x + rng.next() * sp,
          pz = z + rng.next() * cell;
        placeOne(px, pz, ap, (pi ||= patchInfo(px, pz)), c);
      }
    }
  for (let c = 0; c < 1400; c++) {
    const x = minX + rng.next() * (F.maxX - minX),
      z = minZ + rng.next() * (F.maxZ - minZ);
    if (S(F.dist, x, z) < 0.4) continue;
    const ap = S(F.apron, x, z),
      keep = vAt(keepV, x, z);
    if (c < 900) {
      if (rng.next() > (0.2 + 1.5 * ap) * keep) continue;
      knot(x, z, 3 + Math.floor(rng.next() * 5), 0.1 + rng.next() * 0.15, { ...patchInfo(x, z) }, 1, 0);
    } else if (keep > 0.2) {
      const m = 3 + Math.floor(rng.next() * 8),
        set = rng.next() < 0.3 ? byKind.halimeda : byKind.shell;
      for (let i = 0; i < m; i++)
        place(pick(set), x + rng.gauss() * 0.35, z + rng.gauss() * 0.35, 0.4 + rng.next() * 0.8, 0.3);
    }
  }
  let nMargin = 0;
  if (F.margin && MARGIN.on) {
    const keepRng = rng,
      c0 = count;
    rng = makeRng(77123);
    inMargin = true;
    const { fan, crust } = F.margin,
      M = MARGIN;
    let nb = 0;
    const each = (fn) => {
      for (let j = 4; j < nz - 4; j++)
        for (let i = 4; i < nx - 4; i++) {
          const k = j * nx + i;
          if (!F.occ[k] && F.margin.map[k * 4 + 3] >= 128) fn(k, minX + (i - 0.5) * cell, minZ + (j - 0.5) * cell);
        }
    };
    each((k, x, z) => {
      const c = Math.max(fan[k], crust[k]);
      if (nb >= M.blocks || c < 0.45 || F.dist[k] > 3 || rng.next() > 0.06 * c) return;
      const px = x + rng.next() * cell,
        pz = z + rng.next() * cell,
        sc = rng.range(0.5, 1.15) * (1.15 - 0.18 * F.dist[k]);
      if (
        !occupied(px, pz, 0.9) &&
        place(pick(byKind.block), px, pz, sc, rng.range(0.4, 0.7), 1, NaN, pick(BLOCK_TINT), rng.range(0.7, 1))
      )
        nb++;
    });
    each((k, x, z) => {
      const f = fan[k];
      let n = (M.pieces * f * f + M.stray) * A;
      while (n > 0 && rng.next() < n) {
        n -= 1;
        const px = x + rng.next() * cell,
          pz = z + rng.next() * cell,
          u = rng.next(),
          g = M.grow * (0.75 + 0.45 * f),
          col = pick(MARGIN_TINT);
        const stack = f > 0.7;
        if (u < 0.12 && f > 0.4)
          place(pick(TF), px, pz, rng.range(0.8, 1.2) * g, 0.35, 1, NaN, col, rng.range(0.3, 0.9), stack, 1);
        else if (u < 0.3)
          place(pick(byKind.plate), px, pz, rng.range(1.0, 2.0) * g, 0.33, 1, NaN, col, rng.range(0.3, 0.9), stack, 1);
        else
          place(
            pick(BF),
            px,
            pz,
            (0.7 + rng.next() ** 1.8 * 1.0) * g,
            0.3 + rng.next() * 0.6,
            0.8 + rng.next() * 0.5,
            NaN,
            col,
            rng.range(0.2, 0.9),
            stack,
            1,
          );
      }
    });
    nMargin = count - c0;
    rng = keepRng;
    inMargin = false;
  }
  for (let k = 0; k < N; k++) {
    const c = churn[k];
    if (c <= 0) continue;
    F.ripple[k] *= 1 - 0.75 * c;
    F.bend[k] += 0.12 * c;
    F.relief[k] *= 1 - 0.7 * c;
  }
  const lift = new Float32Array(count);
  for (let n = 0; n < count; n++) {
    lift[n] = buf[n * IF + 1];
    buf[n * IF + 1] += F.surfaceAt(buf[n * IF], buf[n * IF + 2]);
  }
  F.calls += rockChecks;
  const tPlace = performance.now();
  const device = engine.device;
  const mkBuf = (data, usage) => {
    const b = device.createBuffer({ size: Math.max(16, data.byteLength), usage, mappedAtCreation: true });
    new data.constructor(b.getMappedRange()).set(data);
    b.unmap();
    return b;
  };
  const vb = mkBuf(geom.VB, GPUBufferUsage.VERTEX),
    ib = mkBuf(geom.IB, GPUBufferUsage.INDEX);
  const total = count,
    cap = Math.max(1, total) * 3;
  const instBuf = device.createBuffer({ size: cap * IF * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const { bgl, pipe, spipe } = rubblePipelines(engine);
  const bg = device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: instBuf } }] });
  const flat = variants.map((v, i) => new Float32Array(counts[i] * IF)),
    cull = variants.map((v, i) => new Float32Array(counts[i] * 4));
  const fillN = new Int32Array(variants.length);
  for (let n = 0; n < total; n++) {
    const vi = owner[n],
      v = variants[vi],
      m = fillN[vi]++,
      o = n * IF,
      s = buf[o + 3];
    const D = flat[vi],
      q0 = m * IF;
    for (let c = 0; c < IF; c++) D[q0 + c] = buf[o + c];
    D[q0 + 11] = lift[n];
    const sz = Math.max(0.5, Math.min(2.5, (v.size * s) / (v.cfg.ref || 0.12))),
      q = Math.sqrt(sz),
      reach = 1 + (v.thick ? 0.3 : 0.8) * buf[o + 11];
    cull[vi][m * 4] = v.size * s * 0.6 * Math.max(1, buf[o + 14]) + 0.02;
    cull[vi][m * 4 + 1] = sz;
    cull[vi][m * 4 + 2] = v.cfg.max * q * reach;
    cull[vi][m * 4 + 3] = v.cfg.shadow * q;
  }
  const scratch = new Float32Array(cap * IF);
  const draws = [],
    sdraws = [[], []];
  const stats = {
    instances: total,
    blocks: nBlocks,
    margin: nMargin,
    placeMs: Math.round(tPlace - t0),
    drawn: 0,
    tris: 0,
    shadowTris: 0,
  };
  const lists = [[], [], [], [], []];
  function update(state, planes) {
    const cam = state.camera.position,
      sm = engine.shadowMats;
    let o = 0,
      drawn = 0,
      tris = 0,
      stris = 0;
    draws.length = 0;
    sdraws[0].length = 0;
    sdraws[1].length = 0;
    for (let vi = 0; vi < variants.length; vi++) {
      const v = variants[vi],
        A = flat[vi],
        C = cull[vi],
        n = counts[vi],
        cfg = v.cfg;
      if (!n) continue;
      for (const L of lists) L.length = 0;
      for (let i = 0; i < n; i++) {
        const b = i * IF,
          x = A[b],
          y = A[b + 1],
          z = A[b + 2];
        const dx = x - cam[0],
          dy = y - cam[1],
          dz = z - cam[2],
          d2 = dx * dx + dy * dy + dz * dz;
        const r = C[i * 4],
          maxD = C[i * 4 + 2],
          shD = C[i * 4 + 3],
          lim = Math.max(maxD + r, shD);
        if (d2 > lim * lim) continue;
        const d = Math.sqrt(d2);
        if (d < shD && (v.block || sphereVisible(planes, x, y, z, r + 0.6))) {
          for (let c = 0; c < (v.block ? 2 : 1); c++) {
            const m = sm[c].mat;
            const px = m[0] * x + m[4] * y + m[8] * z + m[12],
              py = m[1] * x + m[5] * y + m[9] * z + m[13];
            const rx = r * Math.sqrt(m[0] * m[0] + m[4] * m[4] + m[8] * m[8]),
              ry = r * Math.sqrt(m[1] * m[1] + m[5] * m[5] + m[9] * m[9]);
            if (px < -1 - rx || px > 1 + rx || py < -1 - ry || py > 1 + ry) continue;
            lists[3 + c].push(i);
          }
        }
        if (d - r > maxD || !sphereVisible(planes, x, y, z, r)) continue;
        const sz = C[i * 4 + 1];
        lists[d < cfg.l0 * sz ? 0 : d < cfg.l1 * sz ? 1 : 2].push(i);
      }
      for (let l = 0; l < 5; l++) {
        const L = lists[l];
        if (!L.length) continue;
        const first = o / IF;
        for (let t = 0; t < L.length; t++) {
          const i = L[t],
            b = i * IF;
          for (let c = 0; c < IF; c++) scratch[o + c] = A[b + c];
          if (l < 3) {
            const maxD = C[i * 4 + 2],
              d = Math.sqrt((A[b] - cam[0]) ** 2 + (A[b + 1] - cam[1]) ** 2 + (A[b + 2] - cam[2]) ** 2);
            scratch[o + 3] *= 1 - smooth(maxD * 0.8, maxD, d);
          }
          o += IF;
        }
        if (l < 3) {
          draws.push({ vi, l, first, count: L.length });
          drawn += L.length;
          tris += L.length * v.ranges[l].tris;
        } else {
          const sl = v.block && l === 3 ? 1 : 2;
          sdraws[l - 3].push({ vi, l: sl, first, count: L.length });
          stris += L.length * v.ranges[sl].tris;
        }
      }
    }
    if (o) device.queue.writeBuffer(instBuf, 0, scratch, 0, o);
    stats.drawn = drawn;
    stats.tris = tris;
    stats.shadowTris = stris;
  }
  return {
    stats,
    variants,
    instances: () => ({
      data: buf.subarray(0, total * IF),
      owner: owner.subarray(0, total),
      radius: rad.subarray(0, total),
    }),
    update,
    drawOpaque(pass) {
      if (!draws.length) return;
      pass.setPipeline(pipe);
      pass.setBindGroup(2, bg);
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      for (const d of draws) {
        const r = variants[d.vi].ranges[d.l];
        pass.drawIndexed(r.count, d.count, r.first, 0, d.first);
      }
    },
    drawShadow(pass, c) {
      const L = sdraws[c];
      if (!L.length) return;
      pass.setPipeline(spipe);
      pass.setBindGroup(1, bg);
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      for (const d of L) {
        const r = variants[d.vi].ranges[d.l];
        pass.drawIndexed(r.count, d.count, r.first, 0, d.first);
      }
    },
  };
}
