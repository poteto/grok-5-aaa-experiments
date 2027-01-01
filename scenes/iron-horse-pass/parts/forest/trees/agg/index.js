//
//
//
//
import { elements, clusterTree } from './cluster.js';
import * as S from './shaders.js';

const NSMAX = 32,
  PER = 4;

export async function initAgg(ctx, src) {
  const t0 = performance.now();
  const dev = ctx.device,
    U = GPUBufferUsage,
    P = (k, d) => +(ctx.param(k, d) ?? d);
  if (src.api !== 1 || !src.wgsl?.light || !src.wgsl?.strand) return null;
  const { N, F, I } = src,
    RL = src.refLod,
    common = src.wgsl.common;
  const D = S.directions(P('aggN0', 6), P('aggTop', 3), P('aggLow', 0)),
    AD = D.length,
    BS = D.map(S.basis),
    NSL = S.NSLOT;
  //
  const s0 = P('aggS0', 14),
    step = P('aggStep', 2.2),
    side = P('aggSide', 12),
    NL = 3;
  const SC = [s0, s0 / step, s0 / step / step];
  const grow = P('aggGrow', 1.0);
  let fs = 0,
    fn = 0;
  for (let i = 0; i < N; i += 5) {
    if (src.protos[I[i * 40 + 24]].area > 0) {
      fs += F[i * 40 + 19];
      fn++;
    }
  }
  const fill = P('aggFill', fn ? fs / fn : 1);
  const refMul = P('aggRefMul', 1),
    refB = P('aggRefB', 1),
    maxL = P('aggMaxL', 4);
  let strand = src.wgsl.strand(NSMAX);
  const re = /\* \(1\.0 \+ select\(0\.45, 0\.6, kind == 0u\) \* loc\)/;
  const split = re.test(strand);
  if (split) strand = strand.replace(re, '');
  const tk = src.protos.map(
    (p) => p.area > 0 && p.foliage[0].n > 0 && p.foliage[0].n + p.wood[0].n < 8192 && (!p.hero || P('aggHero', 0) > 0),
  );
  const cls = [],
    tiles = [],
    items = [],
    proto = src.protos.map(() => null);
  let nTex = 0;
  src.protos.forEach((p, a) => {
    if (!tk[a]) return;
    const dens = p.area / Math.max(1, (p.crownTop - p.crownBase) * p.radius * 1.3);
    proto[a] = SC.map((s, li) => {
      const area = ((side * grow ** li) / s) ** 2,
        ts = 1 / (s * P('aggRes', 1));
      //
      const refS = s * refMul;
      const tgt = RL.lod * refB * Math.pow(Math.max(0.5, 30 / refS), RL.bias);
      let lvl = 4;
      for (let q = 4; q > 0; q--) {
        if (p.foliage[q].mean * refS * refS > tgt * 2 * RL.split) lvl = q - 1;
        else break;
      }
      lvl = Math.min(lvl, maxL);
      if (p.foliage[lvl].n < 1) lvl = 0;
      const E = elements(p, src.stride, lvl);
      const want = (refS * refS * RL.sub) / tgt,
        capN = Math.min(NSMAX, lvl ? RL.splitMax : RL.subMax);
      const L = clusterTree(E, area, NSL, Math.max(1, dens), 0.9);
      const c0 = cls.length;
      for (const C of L) {
        const lo = [1e9, 1e9, 1e9],
          hi = [-1e9, -1e9, -1e9];
        for (const e of C.elems)
          for (let q = 0; q < 3; q++) {
            const j = e * 3 + q,
              x = Math.abs(E.ax[j]) + E.r[e];
            lo[q] = Math.min(lo[q], E.c[j] - x);
            hi[q] = Math.max(hi[q], E.c[j] + x);
          }
        const c = lo.map((v, q) => (v + hi[q]) / 2),
          zr = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
        let tz = ts;
        const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
        if (ext / tz > 160) tz = ext / 160;
        const ci = cls.length;
        cls.push({
          c,
          zr,
          m: [tiles.length, C.hasWood ? C.groups.length - 1 : 99, E.base, 0],
          s: [want, fill, tz, capN],
          i0: items.length / 2,
        });
        C.groups.forEach((g, j) => g.forEach((e) => items.push((e | (j << 24)) >>> 0, ci)));
        for (let d = 0; d < AD; d++) {
          const [R, V] = BS[d];
          let x0 = 1e9,
            x1 = -1e9,
            y0 = 1e9,
            y1 = -1e9;
          for (const e of C.elems) {
            const j = e * 3,
              ox = E.c[j] - c[0],
              oy = E.c[j + 1] - c[1],
              oz = E.c[j + 2] - c[2],
              r = E.r[e];
            const x = ox * R[0] + oy * R[1] + oz * R[2],
              y = ox * V[0] + oy * V[1] + oz * V[2];
            const ex = Math.abs(E.ax[j] * R[0] + E.ax[j + 1] * R[1] + E.ax[j + 2] * R[2]) + r,
              ey = Math.abs(E.ax[j] * V[0] + E.ax[j + 1] * V[1] + E.ax[j + 2] * V[2]) + r;
            x0 = Math.min(x0, x - ex);
            x1 = Math.max(x1, x + ex);
            y0 = Math.min(y0, y - ey);
            y1 = Math.max(y1, y + ey);
          }
          const w = Math.max(2, 2 * Math.ceil((x1 - x0) / tz / 2)),
            h = Math.max(2, Math.ceil((y1 - y0) / tz));
          tiles.push({ o: [(x0 + x1) / 2, (y0 + y1) / 2, (w * tz) / 2, (h * tz) / 2], m: [nTex, w, h, 0], ci });
          nTex += w * h;
        }
      }
      return { c0, n: L.length };
    });
  });
  if (!cls.length) return null;
  const tBuild = performance.now() - t0;
  //
  const DEF = common + S.DEFS(D);
  const mkB = (code, e) =>
    ctx
      .shader(DEF + code, 'agg-' + e)
      .then((module) =>
        dev.createComputePipelineAsync({ label: 'agg-' + e, layout: 'auto', compute: { module, entryPoint: e } }),
      );
  const lay = (n, vis, rw) =>
    dev.createBindGroupLayout({
      entries: Array.from({ length: n }, (_, b) => ({
        binding: b,
        visibility: vis,
        buffer: { type: b === 0 || b === 6 ? 'uniform' : b === rw ? 'storage' : 'read-only-storage' },
      })),
    });
  const lL = lay(10, 4, 9),
    lD = lay(9, 3, -1);
  const jobsP = Promise.all([
    mkB(S.BAKE(strand, PER, RL), 'bake'),
    mkB(S.RESOLVE, 'resolve'),
    ctx
      .shader(ctx.commonWGSL + DEF + S.LIGHTC(src.wgsl.light), 'agg-light')
      .then((module) =>
        dev.createComputePipelineAsync({
          label: 'agg-light',
          layout: dev.createPipelineLayout({ bindGroupLayouts: [src.frameBGL, lL] }),
          compute: { module, entryPoint: 'lightc' },
        }),
      ),
  ]);
  //
  const SSCAP = 6e6 * 4,
    batches = [];
  for (let c0 = 0; c0 < cls.length;) {
    let c1 = c0,
      used = 0;
    const t0i = cls[c0].m[0];
    while (c1 < cls.length) {
      let need = 0;
      for (let d = 0; d < AD; d++) {
        const t = tiles[cls[c1].m[0] + d];
        need += t.m[1] * t.m[2] * 4;
      }
      if (used + need > SSCAP && c1 > c0) break;
      let u = used;
      for (let d = 0; d < AD; d++) {
        const t = tiles[cls[c1].m[0] + d];
        t.m[3] = u;
        u += t.m[1] * t.m[2] * 4;
      }
      used = u;
      c1++;
      if ((c1 - c0) * AD > 20000) break;
    }
    const i1 = c1 < cls.length ? cls[c1].i0 : items.length / 2;
    batches.push([cls[c0].i0, i1 - cls[c0].i0, t0i, t0i + (c1 - c0) * AD, used]);
    c0 = c1;
  }
  const cb = new ArrayBuffer(cls.length * 48),
    cf = new Float32Array(cb),
    cu = new Uint32Array(cb);
  cls.forEach((C, i) => {
    cf.set([...C.c, C.zr], i * 12);
    cu.set(C.m, i * 12 + 4);
    cf.set(C.s, i * 12 + 8);
  });
  const tb = new ArrayBuffer(tiles.length * 32),
    tf = new Float32Array(tb),
    tu = new Uint32Array(tb),
    tc = new Uint32Array(tiles.length);
  tiles.forEach((T, i) => {
    tf.set(T.o, i * 8);
    tu.set(T.m, i * 8 + 4);
    tc[i] = T.ci;
  });
  const own = [];
  const buf = (data, usage = U.STORAGE) => {
    const b = ctx.buffer(data, usage);
    own.push(b);
    return b;
  };
  const raw = (size, usage = U.STORAGE) => {
    const b = dev.createBuffer({ size, usage });
    own.push(b);
    return b;
  };
  const [pb, pr, pl] = await jobsP;
  const bC = buf(cu),
    bT = buf(tu),
    bTex = raw(nTex * 2),
    bR = raw(tiles.length * NSL * 8);
  const tmp = [
    ctx.buffer(new Uint32Array(items), U.STORAGE),
    ctx.buffer(tc, U.STORAGE),
    dev.createBuffer({ size: Math.max(...batches.map((b) => b[4])) * 4, usage: U.STORAGE | U.COPY_DST }),
  ];
  const [bIt, bTC, bSS] = tmp;
  const grp = (layout, bufs) =>
    dev.createBindGroup({ layout, entries: bufs.map((buffer, binding) => ({ binding, resource: { buffer } })) });
  const tb0 = performance.now();
  for (const [i0, ni, a, b] of batches) {
    const u1 = ctx.buffer(new Uint32Array([i0, ni, 0, 0]), U.UNIFORM),
      u2 = ctx.buffer(new Uint32Array([a, b, 0, 0]), U.UNIFORM);
    tmp.push(u1, u2);
    const e = dev.createCommandEncoder();
    e.clearBuffer(bSS);
    const ps = e.beginComputePass();
    ps.setPipeline(pb);
    ps.setBindGroup(0, grp(pb.getBindGroupLayout(0), [src.bufE, bC, bT, bIt, bSS, u1]));
    let w = Math.ceil((ni * PER) / 64);
    ps.dispatchWorkgroups(Math.min(w, 32768), Math.ceil(w / 32768));
    ps.setPipeline(pr);
    ps.setBindGroup(0, grp(pr.getBindGroupLayout(0), [bSS, bC, bT, bTex, bR, src.bufE, bTC, u2]));
    w = b - a;
    ps.dispatchWorkgroups(Math.min(w, 32768), Math.ceil(w / 32768));
    ps.end();
    dev.queue.submit([e.finish()]);
  }
  await dev.queue.onSubmittedWorkDone();
  tmp.forEach((b) => b.destroy());
  //
  const MAXD = P('aggMax', 40000);
  const DR = new Uint32Array(MAXD * 4),
    DRF = new Float32Array(DR.buffer);
  const bD = raw(MAXD * 16, U.STORAGE | U.COPY_DST),
    bL = raw(MAXD * NSL * 16),
    bA = raw(64, U.UNIFORM | U.COPY_DST);
  const ab = new ArrayBuffer(64),
    af = new Float32Array(ab),
    au = new Uint32Array(ab);
  af.set([
    P('aggDL', 1),
    P('aggAL', 1),
    P('aggDC', 1),
    P('aggAC', 1),
    P('aggCov', 1),
    P('aggCrisp', 0.3),
    P('aggSharp', 2),
    split ? P('aggLoc', 0.75) : 0,
    P('aggTurn', 1),
    P('aggPush', 0.2),
    P('aggCon', 1.4),
    P('aggMix', 0.15),
  ]);
  au[13] = P('aggTaps', 2);
  au[14] = P('aggTwo', 1);
  const head = [src.bufU, src.bufI, src.bufTF, bC, bT, bD, bA];
  const gL = grp(lL, [...head, src.bufE, bR, bL]);
  let nd = 0,
    H = null;
  const bIx = buf(new Uint16Array([0, 1, 2, 1, 3, 2, 0, 0]), U.INDEX);
  const dr = ctx.addDrawable({
    label: 'trees-agg',
    code: DEF + S.DRAWC(src.wgsl.trunkMove, P('aggOne', 1)),
    bindGroupLayout: lD,
    bindGroup: grp(lD, [...head, bTex, bL]),
    draw(p, v) {
      if (v.kind !== 'main' || src.stats.off || globalThis.aggOff || !nd) return;
      p.setIndexBuffer(bIx, 'uint16');
      p.drawIndexed(6, nd);
    },
  });
  if (dr?.job) {
    try {
      await dr.job;
    } catch (e) {
      dr.hidden = true;
      own.forEach((b) => b.destroy());
      throw e;
    }
    if (dr.error || dr.hidden) {
      own.forEach((b) => b.destroy());
      return null;
    }
  }
  const st = {
    clusters: cls.length,
    texMB: Math.round((nTex * 2 + tiles.length * (32 + NSL * 8)) / 1e6),
    buildMs: tBuild | 0,
    bakeMs: (performance.now() - tb0) | 0,
  };
  const capD = Math.min(MAXD * 0.8, P('aggCap', 24000)),
    band = P('aggFade', 0.25),
    lstep = Math.log(step),
    LK = Math.log(SC[0] * P('aggK', 0.85));
  const dofK = P('aggDof', 2),
    dof = src.dof;
  const hs = (i, j) => ((Math.imul(i * 31 + j, 2654435761) >>> 8) & 1023) / 1024;
  const listD = new Uint32Array(N),
    ord = new Uint32Array(N),
    bk = new Uint32Array(257),
    B2 = new Uint8Array(N),
    listI = new Int32Array(N),
    listL = new Float32Array(N),
    nOf = new Int32Array(proto.length * NL);
  proto.forEach((L, a) => L && L.forEach((q, l) => (nOf[a * NL + l] = q.n)));
  const leafy = src.protos.map((p) => p.area > 0);
  let lastKey = '';
  //
  const NB = 96,
    SPAN = 3,
    hist = new Float64Array(NB + 1);
  const solve = (nl) => {
    hist.fill(0);
    let base = 0;
    for (let n = 0; n < nl; n++) {
      const o = I[listI[n] * 40 + 24] * NL,
        l = listL[n];
      let cur = nOf[o + Math.max(0, Math.min(NL - 1, Math.floor(l)))];
      base += cur;
      for (let k = Math.max(1, Math.floor(l) + 1); k < NL; k++) {
        const b = Math.ceil(((k - l) / SPAN) * NB);
        if (b > NB) break;
        hist[Math.max(1, b)] += nOf[o + k] - cur;
        cur = nOf[o + k];
      }
    }
    if (base <= capD) return 0;
    let s = base;
    for (let b = 1; b <= NB; b++) {
      const nx = s + hist[b];
      if (nx <= capD) return ((b - 1 + (s - capD) / (s - nx)) / NB) * SPAN;
      s = nx;
    }
    return SPAN;
  };
  const hold = P('aggHold', 0.5),
    fixed = P('aggShare', 0);
  let share = 1;
  //
  const select = (u) => {
    const S0 = src.stats.agg,
      blurred = !!dof && dof.params[3] > 0 && dofK > 0,
      hb = H.params[1];
    let key = H.params[0] + ':' + hb;
    for (let q = 0; q < 24; q++) key += ',' + u[q];
    if (key === lastKey) return;
    lastKey = key;
    let nl = 0,
      taken = 0,
      kept = 0;
    for (let i = 0; i < N; i++) {
      const o = i * 40,
        h = F[o + 20],
        R = F[o + 21],
        x = F[o],
        y = F[o + 1] + h / 2,
        z = F[o + 2],
        rad = h / 2 + R + 1;
      let ok = true;
      for (let q = 4; q < 20; q += 4)
        if (u[q] * x + u[q + 1] * y + u[q + 2] * z + u[q + 3] < -rad) {
          ok = false;
          break;
        }
      if (!ok) continue;
      const dx = x - u[0],
        dy = y - u[1],
        dz = z - u[2],
        dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const pm = u[3] / Math.max(dist - R / 2, 1),
        wt = leafy[I[o + 24]] ? Math.pow(Math.min(h * pm, 1000), 1.3) : 0;
      if (!(I[o + 27] & 2) || H.rel(i, u) >= 1) {
        kept += wt;
        continue;
      }
      taken += wt;
      const pxu = pm * F[o + 3];
      let l = (LK - Math.log(pxu)) / lstep;
      //
      if (blurred) {
        const s = dof.amount(i);
        if (s > 0) l = Math.max(0, l) + dofK * s;
      }
      listD[nl] = dist;
      listI[nl] = i;
      listL[nl++] = l;
    }
    //
    bk.fill(0);
    for (let n = 0; n < nl; n++) {
      const b = Math.min(255, listD[n] >> 3);
      B2[n] = b;
      bk[b + 1]++;
    }
    for (let b = 0; b < 256; b++) bk[b + 1] += bk[b];
    for (let n = 0; n < nl; n++) ord[bk[B2[n]]++] = n;
    const bias = solve(nl);
    //
    share = fixed > 0 ? fixed : 1 - (hold * taken) / Math.max(1, taken + kept);
    nd = 0;
    for (let n9 = 0; n9 < nl; n9++) {
      const n = ord[n9],
        i = listI[n],
        o = i * 40,
        L = proto[I[o + 24]],
        f = Math.max(0, Math.min(NL - 1, listL[n] + bias)),
        l = Math.floor(f);
      const fin = hb > 0 ? Math.min(1, Math.max(0, (1 - H.rel(i, u)) / hb)) : 1;
      const vx = u[0] - F[o],
        vy = u[1] - F[o + 1] - F[o + 29] * 0.7,
        vz = u[2] - F[o + 2];
      let lx = F[o + 4] * vx + F[o + 8] * vy + F[o + 12] * vz,
        ly = F[o + 5] * vx + F[o + 9] * vy + F[o + 13] * vz,
        lz = F[o + 6] * vx + F[o + 10] * vy + F[o + 14] * vz;
      const ll = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1;
      lx /= ll;
      ly /= ll;
      lz /= ll;
      let b = 0,
        bv = -2,
        c = 0,
        cv = -2;
      for (let d = 0; d < AD; d++) {
        const E = D[d],
          v = lx * E[0] + ly * E[1] + lz * E[2];
        if (v > bv) {
          c = b;
          cv = bv;
          b = d;
          bv = v;
        } else if (v > cv) {
          c = d;
          cv = v;
        }
      }
      //
      const tr = Math.max(0, 0.5 - (bv - cv) * 5);
      const mixw = band > 0 && l < NL - 1 ? Math.max(0, (f - l - (1 - band)) / band) : 0;
      for (let pass = 0; pass < (mixw > 0 ? 2 : 1); pass++) {
        const A = L[l + pass],
          fade = pass ? (mixw >= 1 ? 1 : -(1 - mixw)) : 1 - mixw;
        if (nd + A.n > MAXD) break;
        for (let j = 0; j < A.n; j++, nd++) {
          const q = nd * 4;
          DR[q] = i;
          DR[q + 1] = (A.c0 + j) * AD + (tr > 0 && hs(i, j) < tr ? c : b);
          DRF[q + 2] = fade;
          DRF[q + 3] = fin;
        }
      }
    }
    if (nd) dev.queue.writeBuffer(bD, 0, DR, 0, nd * 4);
    S0.drawn = nl;
    S0.share = +share.toFixed(2);
    S0.quads = nd;
    S0.bias = +bias.toFixed(2);
  };
  return {
    px: 320,
    jitter: 0.08,
    takes: (a) => tk[a],
    keepTrunks: true,
    //
    budgetShare: (t, u) => {
      select(u);
      return share;
    },
    start(h) {
      H = h;
      Object.assign(src.stats.agg, st);
    },
    update(t, fr, u) {
      select(u);
      au[12] = nd;
      dev.queue.writeBuffer(bA, 0, ab);
    },
    prepare(e) {
      if (!nd || globalThis.aggOff) return;
      const p = e.beginComputePass();
      p.setPipeline(pl);
      p.setBindGroup(0, src.frameBG());
      p.setBindGroup(1, gL);
      const wg = Math.ceil((nd * NSL) / 64);
      p.dispatchWorkgroups(Math.min(wg, 32768), Math.ceil(wg / 32768));
      p.end();
    },
    dispose() {
      own.forEach((b) => b.destroy());
    },
  };
}
