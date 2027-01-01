import { buf, shader, basis } from '../../core/gpu.js';
import { splice } from '../kitchen/alt/comp.js';
import * as C from './lod-contract.js';

export const SEL = {
  tube: [0, 0.0003, 0.00045, 0.0007],
  piece: [0, 0.00045, 0.0021],
  near: 0.00075,
  mid: 0.0021,
  midBand: 0.45,
  band: 0.7,
  cap: 16000,
  hide0: 0.006,
  hide1: 0.025,
  tilt: 1,
  cell: 0.012,
  capP: 62000,
  stiff: 1,
};

export const BROADER = {
  sel: {
    cap: 24000,
    capP: 80000,
    mid: 0.008,
    midBand: 0.6,
    tube: [0, 0.00035, 0.0005, 0.0008],
    piece: [0, 0.0005, 0.008],
  },
  broad: {
    wave: 0.0022,
    thick: 0.22,
    vary: 0.36,
    splay: 0.9,
    reach: 0.03,
    gap: 1.7,
    tone: 0.6,
    hold: 0.5,
    lim: 0.018,
    sway: 0.004,
  },
  shape: 1.5,
  look: {
    dMForm: 1.2,
    dSep: 1.0,
    dMGap: 0.4,
    dPForm: 1.2,
    dPCav: 1.3,
    dFold: 1.0,
    dFat: 0.4,
    dFatAir: 0.35,
    dLo: 0.14,
    dHi: 2.5,
    dHiG: 0.9,
    dHiB: 0.68,
    dTop: 0.75,
    dFoldG: 1.0,
    dFoldGAir: 1.28,
    dFoldP: 0.85,
    dL0: 0.25,
    dL1: 0.75,
    dCalm: 0.25,
    dSat: 1.25,
  },
};

const blend = (a, b, k) => (Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * k) : a + (b - a) * k);
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export async function build(host, K, ctx, FFX, o = {}, tag = '') {
  const d = host.d,
    t0 = performance.now();
  const [G_, S_, FG, FS] = await Promise.all([
    import('./geo.js' + tag),
    import('./shade.js' + tag),
    import('../foodfx/geo.js'),
    import('../foodfx/shade.js'),
  ]);
  const fo = FFX.o || {},
    kk = Math.min(1, FFX.k);
  const geo = { ...FG.GEO };
  if (kk < 1) {
    geo.rad = blend(0.0019, geo.rad, kk);
    geo.count = blend(1.3, geo.count, kk);
    geo.veg = blend(1, geo.veg, kk);
    geo.swap *= kk;
    geo.wander *= 0.4 + 0.6 * kk;
  }
  Object.assign(geo, fo.geo || {});
  const L = { ...FS.LOOK };
  if (kk < 1) for (const [n, v] of Object.entries(FS.NEUTRAL)) L[n] = blend(v, L[n], kk);
  Object.assign(L, fo.look || {});
  const user = { ...(K.O.grade || {}), ...(typeof K.O.alt === 'object' ? K.O.alt : {}) };
  const grade = { ...ctx.ALT.grade };
  for (const [n, v] of Object.entries({ ...FS.GRADE, ...(fo.grade || {}) }))
    if (!(n in user) && n in grade) grade[n] = blend(grade[n], v, kk);
  const src = splice(ctx.ALT.src.food, { ...ctx.ALT.cfg, fixed: grade }, 'food');
  if (!src) throw new Error('lodfood: unknown food shader');
  const code = FS.patch(src, L, ctx.ALT.cfg.base, kk);
  const fu = o.broad === 0 || o.broad === false ? 0 : 1,
    FU = { ...BROADER, ...(o.broader || {}) };
  const sel = { ...SEL, ...(fu ? FU.sel : {}), ...(o.sel || {}) };
  const B = G_.buildDense(
    K,
    geo,
    kk,
    fu
      ? { gain: 1, further: FU.shape, ...(o.geo || {}), broad: { ...FU.broad, ...((o.geo || {}).broad || {}) } }
      : { gain: o.gain0 ?? 1, ...(o.geo || {}) },
  );
  let FD = null;
  if (fu) {
    const FM = await import('./broad.js' + tag);
    let light;
    try {
      light = (await import('../kitchen/alt/strokes.js')).LIGHTS.shape;
    } catch (err) {
      light = undefined;
    }
    FD = FM.makeFolds(K, typeof o.broad === 'object' ? o.broad : {}, light);
  }
  const { M, D } = B;
  if (FFX.impl && FFX.impl.info && FFX.impl.info.tris !== M.ni / 3)
    throw new Error('lodfood: layout differs from foodfx');
  const t1 = performance.now();
  const TUBE = G_.TUBE,
    NT = TUBE.length,
    NP = B.pieces.length ? B.pieces[0].lv.length : 0;
  const nbits = B.bits.length / 8;
  const nv4 = (M.nv + D.nv) * 5,
    ext = nv4,
    row = ext + D.nv * 2,
    fm = row + B.row.length / 4,
    bit = fm + B.form.length / 4,
    gat = bit + nbits * 2 + 2,
    spn = gat + (FD ? FD.N + 2 : 0),
    ctl = spn + (FD ? B.pieces.length + 1 : 0),
    ins = ctl + 4;
  const nIns = B.pieces.length + B.nseg + nbits + 8;
  let all = new Float32Array((ins + nIns) * 4);
  all.set(M.v.subarray(0, M.nv * 20), 0);
  all.set(D.v, M.nv * 20);
  for (let i = 0; i < D.nv; i++) {
    const q = i * 7,
      w = (ext + i * 2) * 4;
    for (let c = 0; c < 6; c++) all[w + c + (c >= 3 ? 1 : 0)] = B.extra[q + 1 + c];
  }
  B.pieces.forEach((p, i) => {
    for (const l of p.lv) for (let v = l.v0; v < l.v0 + l.nv; v++) all[(ext + v * 2) * 4 + 7] = i;
  });
  all.set(B.row, row * 4);
  all.set(B.form, fm * 4);
  all.set(B.bits, bit * 4);
  const offs = { ctl, row, fm, nv: M.nv, ext, bit, ins, coarse: 3, gat, spn, f0: K.f0 };
  const STIFF = { 1: 0.3, 2: 0.5, 3: 0.2, 4: 0.5, 5: 0.9, 6: 0.9, 7: 0.6, ...(o.stiff || {}) };
  const DW = await import('../dense/wok/food.js' + tag).catch((e) => {
    console.warn('dense wok: ' + e);
    return null;
  });
  const DW0 = DW && DW.prepare({ host, K, ctx, d, o, B, offs, nIns, sel, FD, STIFF, fu, shape: FU.shape });
  const vb = (DW0 && DW.fill(DW0, all)) || buf(d, all),
    bytes = all.byteLength;
  all = null;
  const DL = { ...S_.DLOOK, ...(fu ? FU.look : {}), ...(o.look || {}) };
  const g0 = d.createBindGroup({
      layout: ctx.L0,
      entries: [ctx.ub, vb, ctx.fb].map((b, i) => ({ binding: i, resource: { buffer: b } })),
    }),
    L0 = ctx.L0;
  const pl = (...b) => d.createPipelineLayout({ bindGroupLayouts: b });
  const pipes = async (mode) => {
    const mod = await shader(
      d,
      DW0
        ? DW.patch(DW0, mode, S_.patchDense(code, DL, { ...offs, mode }, TUBE))
        : S_.patchDense(code, DL, { ...offs, mode }, TUBE),
      'lodfood-' + mode,
    );
    const primitive = mode === 'tube' && o.cull !== 0 ? { cullMode: 'back' } : {};
    const [pre, su] = await Promise.all([
      d.createRenderPipelineAsync({
        layout: pl(L0),
        primitive,
        vertex: { module: mod, entryPoint: 'vpre' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
      }),
      d.createRenderPipelineAsync({
        layout: pl(L0, ctx.L1),
        primitive,
        vertex: { module: mod, entryPoint: 'vs' },
        fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
        depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater-equal' },
      }),
    ]);
    return { pre, su };
  };
  const [pT, pP] = DW0
    ? await DW.pipelines(DW0, () => Promise.all([pipes('tube'), pipes('piece')]))
    : await Promise.all([pipes('tube'), pipes('piece')]);
  const DWH = DW0;
  const tpl = [],
    tI = [];
  [...TUBE.map((t, i) => G_.tubeTemplate(t, i)), G_.bitTemplate()].forEach((I) => {
    tpl.push({ i0: tI.length, n: I.length });
    tI.push(...I);
  });
  const tib = buf(d, new Uint32Array(tI), GPUBufferUsage.INDEX);
  const IB = new Uint32Array(M.ni + D.ni + 3);
  let fill = 0;
  const put = (src, i0, n, off) => {
    const s = fill;
    for (let i = 0; i < n; i++) IB[fill++] = src[i0 + i] + off;
    return s;
  };
  for (const r of B.runs) r.s0 = put(M.idx, r.i0, r.n * 6, 0);
  const nStrip = fill;
  put(B.other, 0, B.other.length, 0);
  const nOther = fill - nStrip;
  for (const p of B.pieces) p.s0 = put(M.idx, p.i0, p.ni, 0);
  for (let l = 0; l < NP; l++) for (const p of B.pieces) p.lv[l].s0 = put(D.idx, p.lv[l].i0, p.lv[l].ni, M.nv);
  const SB = new Uint32Array(nStrip + 3),
    sib = d.createBuffer({ size: SB.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
  const QB = new Uint32Array(
      B.other.length + B.pieces.reduce((a, p) => a + Math.max(p.ni, ...p.lv.map((l) => l.ni)), 0) + 3,
    ),
    qib = d.createBuffer({ size: QB.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
  const R = B.runs,
    NR = R.length;
  const rA = new Int32Array(NR),
    rB = new Int32Array(NR),
    rR = new Float32Array(NR),
    rO = new Float32Array(NR * 2),
    rL = new Int8Array(NR),
    rD = new Float32Array(NR);
  const rP = new Float32Array(NR * 3),
    rQ = new Float32Array(NR),
    bQ = new Float32Array(NR + 1),
    rJ = new Uint8Array(NR);
  R.forEach((r, i) => {
    rA[i] = r.fa * 12;
    rB[i] = r.fb * 12;
    rR[i] = r.dev + 0.007;
    rO[i * 2] = r.ox;
    rO[i * 2 + 1] = r.oy;
    rJ[i] = r.first ? 0 : 1;
  });
  const P = B.pieces,
    pL = new Int8Array(P.length),
    pD = new Float32Array(P.length),
    pV = new Float32Array(P.length),
    pE = new Float32Array(P.length);
  const frame = new Float32Array((4 + nIns) * 4),
    other = B.other.length,
    last = new Int8Array(NR).fill(-1),
    lastP = new Int8Array(P.length + 1).fill(-9);
  const triT = TUBE.map(([s, n]) => s * n * 2),
    triB = tpl[NT].n / 3;
  const srcT = B.nseg * triT[0] + nbits * triB,
    srcP = P.reduce((a, p) => a + p.lv[0].ni / 3, 0);
  const st = {
    active: false,
    nI: 0,
    nQ: 0,
    draws: [],
    ms: 0,
    drawnT: 0,
    drawnP: 0,
    hist: [],
    histP: [],
    err: 1,
    near: 0,
  };
  const FR = ctx.FR,
    GN = 64,
    grid = new Float32Array(GN * GN),
    HB = 96,
    hb = new Float32Array(HB);
  const eT = sel.tube,
    eP = sel.piece;
  const lvlOf = (q) => {
    let l = 0;
    while (l < NT && eT[l + 1] * q <= 1) l++;
    return l;
  };
  const behind = (gx, gy, z) => {
    const ix = Math.floor(gx),
      iy = Math.floor(gy),
      fx = gx - ix,
      fy = gy - iy,
      g = iy * GN + ix;
    const a = Math.min(0.2, Math.max(0, z - grid[g])),
      b = Math.min(0.2, Math.max(0, z - grid[g + 1])),
      c = Math.min(0.2, Math.max(0, z - grid[g + GN])),
      d = Math.min(0.2, Math.max(0, z - grid[g + GN + 1]));
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  };
  const GAT = FD ? new Float32Array(FD.N * 4) : null,
    SPN = FD ? new Float32Array(P.length * 4) : null,
    spin = FD && FD.spin(P);
  let gatT = NaN;
  function select(t, cam, W, H, c, clay) {
    const a0 = performance.now();
    st.active = false;
    if (!c.on && !clay) return;
    const k = C.scale(cam.fovY, H),
      { f, r, u } = basis(cam),
      E = cam.position;
    const refK = H > 0 ? (k * 1080) / H : k,
      refM = Math.max(k, refK);
    const ty = Math.tan(cam.fovY / 2),
      tx = ty * (W / H),
      tyy = ty * 1.05,
      txx = tx * 1.05,
      sy = Math.hypot(1, tyy),
      sx = Math.hypot(1, txx);
    const cc = !c.on ? { ...c, pin: 99 } : fu > 0 ? { ...c, gain: Math.min(1, c.gain) } : c;
    const pin = cc.pin >= 0,
      show = !!(cc.debug || clay);
    const err = cc.err;
    const ex = E[0],
      ey = E[1],
      ez = E[2],
      f0 = f[0],
      f1 = f[1],
      f2 = f[2],
      r0 = r[0],
      r1 = r[1],
      r2 = r[2],
      u0 = u[0],
      u1 = u[1],
      u2 = u[2];
    const fc = K.food.centre(t),
      dc = Math.hypot(fc[0] - ex, fc[1] - ey, fc[2] - ez);
    const idle = () => {
      st.drawnT = B.nseg * 2;
      st.drawnP = M.ni / 3 - B.nseg * 2;
      st.hist = [0, 0, 0, B.nseg];
      st.histP = [0, 0, P.length];
      st.err = err;
      st.ms = performance.now() - a0;
    };
    if (!show && !pin && C.px(Math.max(eT[NT], eP[NP], sel.mid), dc - 0.7, refM) <= err) {
      st.near = dc;
      idle();
      return;
    }
    const gs = Math.max(sel.cell / Math.max(dc, 0.2) / ty, 2.2 / GN),
      gi = 1 / gs;
    grid.fill(1e9);
    let near = 1e9;
    for (let i = 0; i < NR; i++) {
      const A = rA[i],
        Bq = rB[i],
        ox = rO[i * 2],
        oy = rO[i * 2 + 1];
      const ax = FR[A + 3] + FR[A] * ox + FR[A + 1] * oy - ex,
        ay = FR[A + 7] + FR[A + 4] * ox + FR[A + 5] * oy - ey,
        az = FR[A + 11] + FR[A + 8] * ox + FR[A + 9] * oy - ez;
      const bx = FR[Bq + 3] + FR[Bq] * ox + FR[Bq + 1] * oy - ex,
        by = FR[Bq + 7] + FR[Bq + 4] * ox + FR[Bq + 5] * oy - ey,
        bz = FR[Bq + 11] + FR[Bq + 8] * ox + FR[Bq + 9] * oy - ez;
      const mx = (ax + bx) * 0.5,
        my = (ay + by) * 0.5,
        mz = (az + bz) * 0.5,
        dx = ax - bx,
        dy = ay - by,
        dz = az - bz;
      const R_ = Math.sqrt(dx * dx + dy * dy + dz * dz) * 0.6 + rR[i];
      const z = mx * f0 + my * f1 + mz * f2,
        x = mx * r0 + my * r1 + mz * r2,
        y = mx * u0 + my * u1 + mz * u2;
      rP[i * 3] = z;
      rP[i * 3 + 1] = -9;
      if (z > 0.05) {
        const gx = (x / z / ty) * gi + (GN >> 1),
          gy = (y / z / ty) * gi + (GN >> 1);
        if (gx >= 1 && gy >= 1 && gx < GN - 2 && gy < GN - 2) {
          rP[i * 3 + 1] = gx;
          rP[i * 3 + 2] = gy;
          const g = Math.floor(gy) * GN + Math.floor(gx);
          if (z < grid[g]) grid[g] = z;
          if (z < grid[g + 1]) grid[g + 1] = z;
          if (z < grid[g + GN]) grid[g + GN] = z;
          if (z < grid[g + GN + 1]) grid[g + GN + 1] = z;
        }
      }
      if (z < -R_ || Math.abs(x) - z * txx > R_ * sx || Math.abs(y) - z * tyy > R_ * sy) {
        rD[i] = -1;
        continue;
      }
      const q = Math.max(0.02, Math.sqrt(mx * mx + my * my + mz * mz) - R_);
      rD[i] = q;
      if (q < near) near = q;
    }
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        A = p.fm * 12,
        mx = FR[A + 3] - ex,
        my = FR[A + 7] - ey,
        mz = FR[A + 11] - ez,
        R_ = p.r + 0.01;
      const z = mx * f0 + my * f1 + mz * f2,
        x = mx * r0 + my * r1 + mz * r2,
        y = mx * u0 + my * u1 + mz * u2;
      if (z < -R_ || Math.abs(x) - z * txx > R_ * sx || Math.abs(y) - z * tyy > R_ * sy) {
        pD[i] = -1;
        continue;
      }
      const q = Math.max(0.02, Math.sqrt(mx * mx + my * my + mz * mz) - R_ * 0.6);
      pD[i] = q;
      if (q < near) near = q;
      pV[i] = 0;
      if (z > 0.05) {
        const gx = (x / z / ty) * gi + (GN >> 1),
          gy = (y / z / ty) * gi + (GN >> 1);
        if (gx >= 1 && gy >= 1 && gx < GN - 2 && gy < GN - 2) pV[i] = behind(gx, gy, z);
      }
    }
    st.near = near;
    if (!show && !pin && C.px(Math.max(eT[NT], eP[NP], sel.mid), near, refM) <= err) {
      idle();
      return;
    }
    const h0 = sel.hide0,
      h1 = sel.hide1;
    const pinQ = pin ? (cc.pin >= NT ? 0 : ((1 + sel.band) * 1.01) / eT[cc.pin + 1]) : 0;
    const ke = k / err,
      kt = ke;
    hb.fill(0);
    let want = 0;
    for (let i = 0; i < NR; i++) {
      if (pin) {
        rQ[i] = pinQ;
        continue;
      }
      const d = rD[i];
      if (d < 0) {
        rQ[i] = 0;
        continue;
      }
      const vis = rP[i * 3 + 1] > -9 ? 1 - ss(h0, h1, behind(rP[i * 3 + 1], rP[i * 3 + 2], rP[i * 3])) : 1;
      const q = (kt / d) * vis;
      rQ[i] = q;
      if (q * eT[NT] > 1) {
        const x = Math.min(HB - 2, Math.log2(q * eT[NT]) * 12),
          b = Math.floor(x),
          f = x - b;
        hb[b] += R[i].n * (1 - f);
        hb[b + 1] += R[i].n * f;
        want += R[i].n;
      }
    }
    let scale = 1;
    if (!pin && sel.cap > 0 && want > 0) {
      const top = Math.max(1, (kt * eT[NT]) / Math.max(0.1, dc - 0.15)),
        lt = Math.log2(top) * 12;
      const l1 = Math.log2(eT[NT] / eT[2]) * 12,
        l0 = Math.log2(eT[NT] / eT[1]) * 12;
      const ramp = (x) => {
        const t = (x + 2) / 4;
        return t <= 0 ? 0 : t >= 1 ? 1 : t;
      };
      const cost = (ls, tl) => {
        let n = 0;
        for (let b = 0; b < HB; b++)
          if (hb[b]) {
            const x = b + Math.min(0, b - lt) * tl - ls;
            n += hb[b] * (triT[2] * ramp(x) + (triT[1] - triT[2]) * ramp(x - l1) + (triT[0] - triT[1]) * ramp(x - l0));
          }
        return n;
      };
      const c1 = cost(0, 0);
      if (c1 > sel.cap) {
        const tl = sel.tilt * Math.min(1, (c1 / sel.cap - 1) * 1.5);
        let lo = 0,
          hi = 60;
        for (let it = 0; it < 14; it++) {
          const m = (lo + hi) / 2;
          if (cost(m, tl) > sel.cap) lo = m;
          else hi = m;
        }
        const ls = (lo + hi) / 2;
        scale = Math.pow(2, -ls / 12);
        for (let i = 0; i < NR; i++)
          if (rQ[i] > 0) {
            const b = Math.log2(rQ[i] * eT[NT]) * 12;
            rQ[i] *= Math.pow(2, (Math.min(0, b - lt) * tl - ls) / 12);
          }
      }
    }
    st.err = err / scale;
    for (let i = 0; i < NR; i++) {
      const q = rQ[i];
      bQ[i] = rJ[i] ? 0.5 * (q + rQ[i - 1]) : q;
      if (i + 1 === NR || !rJ[i + 1]) bQ[i + 1] = q;
    }
    const hist = new Array(NT + 1).fill(0),
      histP = new Array(NP + 1).fill(0);
    let nb = 0;
    for (let i = 0; i < NR; i++) {
      if (rD[i] < 0) {
        rL[i] = -1;
        continue;
      }
      const l = pin ? Math.min(cc.pin, NT) : lvlOf(Math.max(bQ[i], bQ[i + 1]));
      rL[i] = l;
      hist[l] += R[i].n;
      if (l < 2) nb += R[i].nb;
    }
    let pe = err;
    if (!pin)
      for (let i = 0; i < P.length; i++) {
        if (pD[i] < 0) continue;
        const d0 = pD[i];
        pD[i] = d0 / Math.max(0.5, 1 - ss(0.1, 0.2, pV[i]));
        pE[i] = d0 / Math.max(0.05, 1 - ss(0.02, 0.07, pV[i]));
      }
    else for (let i = 0; i < P.length; i++) pE[i] = pD[i];
    if (!pin && sel.capP > 0 && NP === 2) {
      const ramp = (x) => {
        const t = (x - 0.9) / 0.2;
        return t <= 0 ? 0 : t >= 1 ? 1 : t;
      };
      let fixed = 0;
      for (let i = 0; i < P.length; i++)
        if (pD[i] >= 0) fixed += (P[i].lv[1].ni / 3) * ramp((refK / (err * pD[i])) * eP[2]);
      const cost = (m) => {
        let n = fixed;
        const s = k / (pe * m);
        for (let i = 0; i < P.length; i++)
          if (pD[i] >= 0) {
            const L = P[i].lv;
            n += ((L[0].ni - L[1].ni) / 3) * ramp((s / pE[i]) * eP[1]);
          }
        return n;
      };
      if (cost(1) > sel.capP) {
        let lo = 0,
          hi = 4;
        for (let it = 0; it < 12; it++) {
          const m = (lo + hi) / 2;
          if (cost(Math.pow(2, m)) > sel.capP) lo = m;
          else hi = m;
        }
        pe *= Math.pow(2, (lo + hi) / 2);
      }
    }
    for (let i = 0; i < P.length; i++) {
      if (pD[i] < 0) {
        pL[i] = -1;
        continue;
      }
      let l = C.pick(eP, pD[i], k, cc, err);
      if (!pin && refK !== k) l = C.pick(eP, pD[i], refK, cc, err) >= NP ? NP : Math.min(l, NP - 1);
      if (!pin && l === 0 && NP === 2 && C.px(eP[1], pE[i], k) <= pe) l = 1;
      pL[i] = l;
      histP[l]++;
    }
    frame[0] = refK === k ? ke : refK / err;
    frame[1] = pin ? cc.pin : -1;
    frame[2] = cc.debug ? 1 : 0;
    frame[3] = clay ? +clay || 1 : 0;
    frame[4] = eT[1];
    frame[5] = eT[2];
    frame[6] = eT[3];
    frame[7] = cc.gain;
    frame[12] = sel.mid;
    frame[13] = pin ? (cc.pin >= NT ? 0 : 1) : -1;
    frame[14] = sel.midBand;
    frame[15] = sel.near;
    frame[8] = eP[1];
    frame[9] = eP[2] || 0;
    frame[10] = sel.band;
    frame[11] = 0;
    if (GAT && t !== gatT) {
      if (!(gatT === gatT && FD.still(t, gatT))) d.queue.writeBuffer(vb, gat * 16, FD.at(t, GAT));
      if (P.length) d.queue.writeBuffer(vb, spn * 16, spin(t, SPN));
      gatT = t;
    }
    let at = 16;
    st.draws = [];
    for (let i = 0; i < P.length; i++) {
      const l = pL[i],
        q = at + i * 4,
        p = P[i];
      if (l < 0 || l >= NP) {
        frame[q] = 0;
        continue;
      }
      const w = pin ? 1 : ss(1, 1 + sel.band * 0.7, C.px(eP[NP], pD[i], refK) / err);
      frame[q] = l + Math.min(1, w) * 0.8;
      frame[q + 1] = p.fa;
      frame[q + 2] = (p.m - 1) * p.st + p.st * 1000;
      frame[q + 3] = (STIFF[p.kind] || 0) * Math.min(1, cc.gain) * sel.stiff;
    }
    at += P.length * 4;
    let drawnT = hist[NT] * 2,
      drawnP = other / 3;
    for (let l = 0; l < NT; l++) {
      if (!hist[l]) continue;
      const s0 = at;
      for (let i = 0; i < NR; i++)
        if (rL[i] === l) {
          const q = R[i],
            qa = bQ[i],
            dq = (bQ[i + 1] - qa) / q.n;
          for (let j = 0; j < q.n; j++) {
            frame[at] = q.v0 + j * 2;
            frame[at + 1] = qa + dq * j;
            frame[at + 2] = qa + dq * (j + 1);
            at += 4;
          }
        }
      st.draws.push([tpl[l], (at - s0) / 4, (s0 - 16) / 4]);
      drawnT += hist[l] * triT[l];
    }
    if (nb) {
      const s0 = at;
      for (let i = 0; i < NR; i++)
        if (rL[i] >= 0 && rL[i] < 2) {
          const q = R[i],
            m = Math.min(bQ[i], bQ[i + 1]);
          for (let j = 0; j < q.nb; j++) {
            frame[at] = q.b0 + j;
            frame[at + 1] = m;
            at += 4;
          }
        }
      st.draws.push([tpl[NT], (at - s0) / 4, (s0 - 16) / 4]);
      drawnT += nb * triB;
    }
    d.queue.writeBuffer(vb, ctl * 16, frame, 0, at);
    let same = true;
    for (let i = 0; i < NR; i++) {
      const v = rL[i] === NT ? 1 : 0;
      if (last[i] !== v) {
        same = false;
        last[i] = v;
      }
    }
    if (!same) {
      let n = 0;
      const MI = IB;
      for (let i = 0; i < NR; i++)
        if (rL[i] === NT) {
          const q = R[i];
          for (let j = q.s0, e = q.s0 + q.n * 6; j < e; j++) SB[n++] = MI[j];
        }
      st.nI = n;
      if (n) d.queue.writeBuffer(sib, 0, SB, 0, n);
    }
    let sameP = lastP[P.length] === 1;
    lastP[P.length] = 1;
    for (let i = 0; i < P.length; i++)
      if (lastP[i] !== pL[i]) {
        sameP = false;
        lastP[i] = pL[i];
      }
    if (!sameP) {
      let n = nOther;
      QB.set(IB.subarray(nStrip, nStrip + nOther), 0);
      for (let l = 0; l <= NP; l++) {
        if (!histP[l]) continue;
        for (let i = 0; i < P.length; i++)
          if (pL[i] === l) {
            const p = P[i],
              v = l < NP ? p.lv[l] : p;
            QB.set(IB.subarray(v.s0, v.s0 + v.ni), n);
            n += v.ni;
          }
      }
      st.nQ = n;
      if (n) d.queue.writeBuffer(qib, 0, QB, 0, n);
    }
    drawnP = st.nQ / 3;
    st.active = true;
    st.drawnT = drawnT;
    st.drawnP = drawnP;
    st.hist = hist;
    st.histP = histP;
    st.ms = performance.now() - a0;
  }
  const emit = (p, w, g1) => {
    if (st.draws.length) {
      p.setPipeline(pT[w]);
      p.setBindGroup(0, g0);
      if (g1) p.setBindGroup(1, g1);
      p.setIndexBuffer(tib, 'uint32');
      for (const [T, n, s0] of st.draws) p.drawIndexed(T.n, n, T.i0, 0, s0);
    }
    if (st.nQ || st.nI) {
      p.setPipeline(pP[w]);
      p.setBindGroup(0, g0);
      if (g1) p.setBindGroup(1, g1);
      if (st.nQ) {
        p.setIndexBuffer(qib, 'uint32');
        p.drawIndexed(st.nQ);
      }
      if (st.nI) {
        p.setIndexBuffer(sib, 'uint32');
        p.drawIndexed(st.nI);
      }
    }
  };
  const mb = (bytes + SB.byteLength + QB.byteLength + tI.length * 4) / 1048576,
    loadMs = performance.now() - t0;
  const top = (h) => {
    const n = h.reduce((a, b) => a + b, 0);
    let s = 0;
    for (let i = 0; i < h.length; i++) {
      s += h[i];
      if (n && s >= n * 0.05) return i;
    }
    return h.length - 1;
  };
  if (DWH) Object.assign(DWH.I, { IB, nStrip, nOther });
  const DWA = (api) => (DWH ? DW.attach(DWH, api) : api);
  if (!(host.S && host.S.opts?.light?.dev)) {
    M.v = M.idx = D.v = D.idx = B.row = B.form = B.bits = B.extra = B.other = null;
  }
  return DWA({
    st,
    sel,
    B,
    info: {
      source: srcT + srcP,
      tubes: srcT,
      pieces: srcP,
      base: M.ni / 3,
      runs: NR,
      bits: nbits,
      geoMs: Math.round(t1 - t0),
      loadMs: Math.round(loadMs),
      mb: +mb.toFixed(1),
    },
    select,
    pre(p) {
      emit(p, 'pre');
    },
    draw(p, g1) {
      emit(p, 'su', g1);
    },
    report() {
      return {
        source: srcT + srcP,
        drawn: st.drawnT + st.drawnP,
        base: M.ni / 3,
        mb: +mb.toFixed(1),
        ms: +st.ms.toFixed(3),
        loadMs: Math.round(loadMs),
        parts: {
          noodles: { level: top(st.hist), levels: NT + 1, source: srcT, drawn: st.drawnT, segs: st.hist.slice() },
          pieces: { level: top(st.histP), levels: NP + 1, source: srcP, drawn: st.drawnP, count: st.histP.slice() },
        },
      };
    },
    dispose() {
      setTimeout(() => {
        vb.destroy();
        tib.destroy();
        qib.destroy();
        sib.destroy();
      }, 500);
    },
  });
}
