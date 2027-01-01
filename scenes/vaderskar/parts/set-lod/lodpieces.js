import { buildChain, bucketInstances, makeView, morphWeight } from './lod.js';

const FADE0 = 1.5,
  FADE1 = 4.0;

function normalsOf(p, I) {
  const n = new Float32Array(p.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2],
      vx = p[c] - p[a],
      vy = p[c + 1] - p[a + 1],
      vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    for (const q of [a, b, c]) {
      n[q] += nx;
      n[q + 1] += ny;
      n[q + 2] += nz;
    }
  }
  const key = new Map();
  for (let i = 0; i < p.length; i += 3) {
    const k = `${Math.round(p[i] * 1e4)},${Math.round(p[i + 1] * 1e4)},${Math.round(p[i + 2] * 1e4)}`;
    let e = key.get(k);
    if (!e) key.set(k, (e = [0, 0, 0, []]));
    e[0] += n[i];
    e[1] += n[i + 1];
    e[2] += n[i + 2];
    e[3].push(i);
  }
  for (const e of key.values()) {
    const l = Math.hypot(e[0], e[1], e[2]) || 1;
    for (const i of e[3]) {
      n[i] = e[0] / l;
      n[i + 1] = e[1] / l;
      n[i + 2] = e[2] / l;
    }
  }
  return n;
}

export function preparePieces(R, c, s, base, rect, dispAt, OC) {
  const n = Math.floor((s.inst?.length || 0) / 8);
  if (!n || !s.kit?.length) return null;
  const sg = R.env.sampleGrid;
  const kits = s.kit.map((K) => {
    if (!K || !K.pos || !K.idx || K.idx.length < 3) return null;
    const pos = K.pos instanceof Float32Array ? K.pos : Float32Array.from(K.pos),
      idx = Uint32Array.from(K.idx);
    const nrm = K.nrm && K.nrm.length === pos.length ? Float32Array.from(K.nrm) : normalsOf(pos, idx);
    let top = 0.02,
      rad = 0.1,
      wind = 0;
    for (let i = 0; i < pos.length; i += 3) {
      top = Math.max(top, pos[i + 1]);
      rad = Math.max(rad, Math.hypot(pos[i], pos[i + 2]));
    }
    for (let i = 0; i < pos.length; i += 3) wind += nrm[i] * pos[i] + nrm[i + 1] * pos[i + 1] + nrm[i + 2] * pos[i + 2];
    if (wind < 0 && !K.nrm) for (let i = 0; i < nrm.length; i++) nrm[i] = -nrm[i];
    return { pos, idx, nrm, top, rad, list: [] };
  });
  const kx = (s.w - 1) / (rect[2] - rect[0]),
    ky = (s.h - 1) / (rect[3] - rect[1]);
  let maxH = 0,
    maxR = 0,
    count = 0;
  for (let m = 0; m < n; m++) {
    const o = m * 8,
      I = s.inst,
      x = I[o],
      z = I[o + 1],
      r = I[o + 2],
      yaw = I[o + 3],
      K = kits[Math.round(I[o + 4])];
    const hs = I[o + 5] || 1,
      tone = I[o + 6] || 1,
      sink = I[o + 7] || 0;
    if (!K || !(r > 0)) continue;
    const [i, j] = c.toGrid(x, z);
    if (!(i >= 0 && j >= 0 && i < c.nx - 1 && j < c.ny - 1)) continue;
    const ci = Math.floor(i),
      cj = Math.floor(j);
    if (!(base.cell[cj * c.nx + ci] & 1)) continue;
    const y = sg(base.H, c.nx, c.ny, i, j);
    const nx = sg(base.NR, c.nx, c.ny, i, j, 3, 0),
      nz = sg(base.NR, c.nx, c.ny, i, j, 3, 2);
    const hgt = Math.max(0, K.top * r * hs - sink);
    maxH = Math.max(maxH, hgt);
    maxR = Math.max(maxR, r);
    K.list.push({ x, y, z, r, yaw, hs, tone, sink, i, j, nx, nz, d: dispAt(i, j) });
    count++;
    const cm = c.cell(i, j),
      rr = r * Math.min(K.rad, 1.5) * 0.9;
    const a0 = (i - rect[0]) * kx,
      b0 = (j - rect[1]) * ky,
      ra = (rr / cm[0]) * kx,
      rb = (rr / cm[1]) * ky;
    if (ra < 0.5 && rb < 0.5) continue;
    for (let b = Math.max(0, Math.floor(b0 - rb)); b <= Math.min(s.h - 1, Math.ceil(b0 + rb)); b++)
      for (let a = Math.max(0, Math.floor(a0 - ra)); a <= Math.min(s.w - 1, Math.ceil(a0 + ra)); a++) {
        const q = ((a - a0) / ra) ** 2 + ((b - b0) / rb) ** 2;
        if (q >= 1) continue;
        const v = hgt * Math.sqrt(1 - q),
          t = b * s.w + a;
        if (v > OC[t]) OC[t] = v;
      }
  }
  if (!count) return null;
  return { kits: kits.filter((k) => k && k.list.length), maxH: Math.min(maxH, 0.3), maxR, count };
}

export async function buildPieces(R, pc, o) {
  const { env, ctx, device } = R,
    { c, d } = o;
  const verts = [],
    idx = [];
  let nv = 0,
    source = 0,
    total = 0;
  const groups = [];
  for (const K of pc.kits) {
    const t0 = K.idx.length / 3;
    const ratios = [];
    for (let r = 0.5; t0 * r >= 12 && ratios.length < 6; r *= r > 0.3 ? 0.5 : 0.4) ratios.push(r);
    let chain;
    let key = `kit${t0}:${K.pos.length}`;
    for (let i = 0; i < K.pos.length; i += 37) key += ',' + K.pos[i].toFixed(4);
    chain = R.cache.get(key);
    if (!chain) {
      try {
        chain = buildChain({ positions: K.pos, indices: K.idx }, { ratios, morph: true });
      } catch {
        chain = { levels: [{ indices: K.idx, triangles: t0, error: 0 }], sphere: [0, 0, 0, K.rad] };
      }
      let prev = 0;
      chain.levels.forEach((l, i) => {
        if (i) {
          const edge = 2.5 / Math.sqrt(Math.max(l.triangles, 4));
          l.error = Math.max(l.error, prev * 1.5, edge * 0.12);
          prev = l.error;
        }
      });
      R.cache.set(key, chain);
    }
    const levels = chain.levels.map((l) => {
      const map = new Map(),
        first = idx.length;
      for (const v of l.indices) {
        let w = map.get(v);
        if (w === undefined) {
          w = nv++;
          map.set(v, w);
          const m = l.morphTo ? l.morphTo[v] : v;
          verts.push(
            K.pos[v * 3],
            K.pos[v * 3 + 1],
            K.pos[v * 3 + 2],
            Math.min(1, Math.max(0, K.pos[v * 3 + 1] / (K.top * 0.6))),
            K.nrm[v * 3],
            K.nrm[v * 3 + 1],
            K.nrm[v * 3 + 2],
            0,
            K.pos[m * 3],
            K.pos[m * 3 + 1],
            K.pos[m * 3 + 2],
            0,
            K.nrm[m * 3],
            K.nrm[m * 3 + 1],
            K.nrm[m * 3 + 2],
            0,
          );
        }
        idx.push(w);
      }
      return { first, count: l.indices.length, start: 0, n: 0 };
    });
    const N = K.list.length,
      centers = new Float32Array(N * 3),
      scales = new Float32Array(N);
    K.list.forEach((p, i) => {
      if (o.seat) {
        const sd = o.seat(p.i, p.j);
        if (Number.isFinite(sd)) p.d = sd;
      }
      p.base = total + i;
      centers.set([p.x, p.y + p.d, p.z], i * 3);
      scales[i] = p.r * Math.max(1, p.hs);
    });
    groups.push({ K, chain, levels, centers, scales, offset: total });
    total += N;
    source += t0 * N;
  }
  const inst = new Float32Array(total * 12);
  for (const g of groups)
    g.K.list.forEach((p) =>
      inst.set(
        [p.x, p.y - p.sink, p.z, p.r, Math.cos(p.yaw), Math.sin(p.yaw), p.hs, p.tone, p.d, p.nx, p.nz, p.sink],
        p.base * 12,
      ),
    );
  const vb = R.buf(new Float32Array(verts), 'storage'),
    ib = R.buf(Uint32Array.from(idx), 'index'),
    instB = R.buf(inst, 'storage');
  verts.length = idx.length = 0;
  const vis = new Float32Array(total * 4),
    visB = R.buf(vis.byteLength, 'storage');
  const bg2 = ctx.bindGroup([vb, instB, visB]);
  const grp = o.desc.layouts.length + 1;
  if (grp > 3) throw new Error('no free bind group');
  const code = `${o.P.code}${o.common}${o.shade}
@group(${grp}) @binding(0) var<storage, read> pV: array<vec4f>;
@group(${grp}) @binding(1) var<storage, read> pI: array<vec4f>;
@group(${grp}) @binding(2) var<storage, read> pS: array<vec4f>;
@vertex fn l_pv(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LV {
  let S = pS[ii]; let id = u32(S.x) * 3u;
  let A = pI[id]; let Bq = pI[id + 1u]; let C = pI[id + 2u];
  let v0 = pV[vi * 4u]; let lp = mix(v0.xyz, pV[vi * 4u + 2u].xyz, S.y);
  let ln = mix(pV[vi * 4u + 1u].xyz, pV[vi * 4u + 3u].xyz, S.y);
  let fade = S.z;
  let ctr = vec3f(A.x, A.y + C.x * lU[0].w, A.z);
  let Rm = mat2x2f(Bq.x, Bq.y, -Bq.y, Bq.x);
  let sc = vec3f(A.w, A.w * Bq.z, A.w);
  let fs = vec3f(mix(0.6, 1.0, fade), fade, mix(0.6, 1.0, fade));
  var q = lp * sc * fs; let q2 = Rm * q.xz; q = vec3f(q2.x, q.y, q2.y);
  let tilt = C.yz * 0.6;
  q.y -= dot(q.xz, tilt) / max(sqrt(max(1.0 - dot(C.yz, C.yz), 0.1)), 0.5);
  let p = ctr + q - vec3f(0.0, (1.0 - fade) * A.w * 0.3, 0.0);
  let nn = normalize(ln / vec3f(1.0, max(Bq.z, 0.1), 1.0) + vec3f(0.0, 1e-5, 0.0)); let n2 = Rm * nn.xz;
  let n = normalize(vec3f(n2.x + tilt.x, nn.y, n2.y + tilt.y));
  // colour from the surface beneath, gathered toward the centre so a piece reads as one stone
  let under = ctr.xz + q.xz * 0.6;
  let g = lGrid(under); let b = lBase(g);
  let bp = vec3f(under.x, b.h, under.y);
  return lWrap(bp, p, normalize(b.n), b.w, lUV(g), vec4f(g, Bq.w, v0.w), vec4f(p, 1.0), vec4f(n, max(C.w - C.x * lU[0].w, 0.0) * 2.0 + 0.01));
}`;
  const oc = env.partCtx(c.owner);
  const desc = {
    code,
    vs: 'l_pv',
    fs: 'l_fs',
    cull: 'none',
    buffers: [],
    shadow: false,
    reflect: false,
    bake: false,
    contactClass: d.contactClass ?? 'ground',
    constants: d.constants,
    noise: d.noise,
    shim: d.shim,
    layouts: [...o.desc.layouts, bg2.layout],
  };
  const vkL = globalThis.__vkL2?.lod,
    vkP = oc.pipeline({ ...desc, label: c.label + '-lodpieces' });
  const pipes = vkL
    ? vkL.hold(vkP, (e) => {
        draw.remove();
        ctx.warn(`lod ${c.name} pieces off: ${e.message}`);
      })
    : await vkP;
  let drawn = 0,
    count = 0;
  const draw = env.add({
    ...desc,
    label: `${c.label}-lodpieces`,
    pipelines: pipes,
    bindGroups: [...o.desc.bindGroups, bg2.group],
    order: (d.order || 0) - 0.25,
    visible: (v) => v.kind === 'main' && !v.bake && !v.fixed && count > 0 && o.active() && (!o.vis0 || o.vis0(v)),
    draw(pass) {
      pass.setIndexBuffer(ib, 'uint32');
      for (const g of groups) for (const l of g.levels) if (l.n) pass.drawIndexed(l.count, l.n, l.first, 0, l.start);
    },
  });
  const ss = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const ctr = [0, 0, 0];
  return {
    clear() {
      drawn = count = 0;
      for (const g of groups) for (const l of g.levels) l.n = 0;
    },
    remove() {
      this.clear();
      draw.remove();
    },
    update(V, far0, far1) {
      this.clear();
      const view = makeView({ eye: V.eye, pixelsPerUnit: 1 / V.pa, viewProj: V.vp, threshold: V.tau, pad: 0.05 });
      const fk = 1 / Math.sqrt(Math.max(0.25, Math.min(4, V.tau)));
      let at = 0;
      for (const g of groups) {
        const bk = bucketInstances(g.chain, view, g.centers, g.scales, null);
        g.levels.forEach((l, li) => {
          const [st, n] = bk.ranges[li];
          l.start = at;
          l.n = 0;
          for (let m = st; m < st + n; m++) {
            const i = bk.order[m],
              p = g.K.list[i];
            ctr[0] = g.centers[i * 3];
            ctr[1] = g.centers[i * 3 + 1];
            ctr[2] = g.centers[i * 3 + 2];
            const dist = Math.max(Math.hypot(ctr[0] - V.eye[0], ctr[1] - V.eye[1], ctr[2] - V.eye[2]), 1e-3);
            const fade = ss(FADE0, FADE1, (p.r / (dist * V.pa)) * fk) * Math.min(1, V.k) * (1 - ss(far0, far1, dist));
            if (fade <= 0.002) continue;
            vis[at * 4] = g.offset + i;
            vis[at * 4 + 1] = morphWeight(g.chain, li, view, ctr, g.scales[i]);
            vis[at * 4 + 2] = fade;
            at++;
            l.n++;
          }
          drawn += (l.n * l.count) / 3;
        });
      }
      count = at;
      if (at) device.queue.writeBuffer(visB, 0, vis, 0, at * 4);
    },
    stats: () => ({ source, drawn, count }),
  };
}
