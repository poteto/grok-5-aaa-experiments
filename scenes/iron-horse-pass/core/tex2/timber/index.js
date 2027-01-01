//
//
import {
  SX,
  SY,
  BD,
  BW,
  BH,
  BX,
  NB,
  AW,
  AH,
  CLS,
  T0,
  ASP,
  NL,
  TAB,
  PROBE,
  TW,
  FADE1,
  FAC0,
  LB,
  BL0,
  BL1,
  keyOf,
  hashOf,
} from './layout.js';
import { GEN, MAXT, MAXJ } from './gen.js';
import * as SH from '../cams.js';
import * as LAY from '../../../layout.js';

const EXT = Array.from({ length: NL }, (_, l) => [SX * T0 * ASP * 2 ** l, SY * T0 * 2 ** l]);
const FMAX = T0 * 2 ** FADE1;
const clsOf = (h) => {
  for (let i = 0; i < CLS.length; i++) if (h <= CLS[i]) return i;
  return CLS.length - 1;
};
const PER = CLS.map((h) => Math.floor(BH / (h + 2 * BD)));

const layoutOf = () => {
  const Fr = GPUShaderStage.FRAGMENT;
  return [
    { binding: 10, visibility: Fr, buffer: { type: 'uniform' } },
    { binding: 11, visibility: Fr, texture: { sampleType: 'uint' } },
    { binding: 12, visibility: Fr, texture: { viewDimension: '2d-array' } },
  ];
};
const entriesOf = (ubo, tab, atlas) => [
  { binding: 10, resource: { buffer: ubo } },
  { binding: 11, resource: tab.createView() },
  { binding: 12, resource: atlas.createView({ dimension: '2d-array' }) },
];

//
export function idle(dev) {
  const TU = GPUTextureUsage;
  const ubo = dev.createBuffer({ label: 't2w.idle', size: 16, usage: GPUBufferUsage.UNIFORM });
  const tab = dev.createTexture({ label: 't2w.idle', size: [1, 1], format: 'rgba32uint', usage: TU.TEXTURE_BINDING });
  const atlas = dev.createTexture({
    label: 't2w.idle',
    size: [1, 1, 1],
    format: 'rgba8unorm',
    usage: TU.TEXTURE_BINDING,
  });
  return {
    layout: layoutOf(),
    entries: entriesOf(ubo, tab, atlas),
    dispose: () => {
      for (const r of [ubo, tab, atlas]) r.destroy();
    },
  };
}

export function create(a) {
  const made = [];
  try {
    return start(a, (r) => (made.push(r), r));
  } catch (e) {
    for (const r of made) r.destroy();
    throw e;
  }
}

function start({ ctx, dev, W, F, U, PW, wx, atlasView, partsBuf, T }, keep) {
  const t00 = performance.now();
  const M = [];
  let nMax = 1;
  for (let i = 1; i <= W.parts.length; i++) {
    const o = i * PW;
    if ((U[o + 16] & 15) !== 0 || !(F[o + 29] > 1.5)) continue;
    const a = (Math.floor(F[o + 29]) - 2) * PW,
      kind = F[a];
    if (!(kind > 9.5 && kind < 19.5) || Math.floor(F[a + 11]) & 32) continue;
    const L = F[o + 3],
      hy = F[o + 7],
      hz = F[o + 11];
    if (L < 0.2 || Math.max(hy, hz) < 0.03) continue;
    const ax = [F[o + 4], F[o + 5], F[o + 6]],
      ay = [F[o + 8], F[o + 9], F[o + 10]];
    const az = [ax[1] * ay[2] - ax[2] * ay[1], ax[2] * ay[0] - ax[0] * ay[2], ax[0] * ay[1] - ax[1] * ay[0]];
    const m = Math.round(F[a + 8]);
    if (m >= 16384) continue;
    nMax = Math.max(nMax, m + 1);
    M.push({
      i,
      m,
      o: [F[o], F[o + 1], F[o + 2]],
      c: [F[o] + (ax[0] * L) / 2, F[o + 1] + (ax[1] * L) / 2, F[o + 2] + (ax[2] * L) / 2],
      ax,
      ay,
      az,
      L,
      h: [hy, hz],
      r: L / 2 + Math.max(hy, hz),
    });
  }
  const lo3 = [1e9, 1e9, 1e9],
    hi3 = [-1e9, -1e9, -1e9];
  for (const m of M)
    for (let k = 0; k < 3; k++) {
      lo3[k] = Math.min(lo3[k], m.c[k] - m.r);
      hi3[k] = Math.max(hi3[k], m.c[k] + m.r);
    }
  const rows = TAB / TW + Math.ceil(nMax / (TW * 4));
  const TU = GPUTextureUsage,
    BU = GPUBufferUsage;
  const ubo = keep(dev.createBuffer({ label: 't2w.u', size: 16, usage: BU.UNIFORM | BU.COPY_DST }));
  const tab = keep(
    dev.createTexture({
      label: 't2w.tab',
      size: [TW, rows],
      format: 'rgba32uint',
      usage: TU.TEXTURE_BINDING | TU.COPY_DST,
    }),
  );
  const atlas = keep(
    dev.createTexture({
      label: 't2w.pages',
      size: [AW, AH, 1],
      format: 'rgba8unorm',
      usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING,
    }),
  );
  const layout = layoutOf(),
    entries = entriesOf(ubo, tab, atlas);
  const SCR = MAXT * 64 * 16,
    JB = (MAXJ * 8 + MAXT) * 4;
  const jobs = keep(dev.createBuffer({ label: 't2w.jobs', size: JB, usage: BU.STORAGE | BU.COPY_DST }));
  const scr = keep(dev.createBuffer({ label: 't2w.scratch', size: SCR, usage: BU.STORAGE }));
  const gu = keep(dev.createBuffer({ label: 't2w.gu', size: 16, usage: BU.UNIFORM | BU.COPY_DST }));
  const st = {
    poolMB: +((AW * AH * 4 + rows * TW * 16 + SCR + JB) / 1048576).toFixed(1),
    used: 0,
    fill: 0,
    perLevel: new Array(NL).fill(0),
    generated: 0,
    total: 0,
    wanted: 0,
    pinned: 0,
    pressure: 0,
    cpuMs: 0,
    loadMs: 0,
    members: M.length,
  };
  const dispose = () => {
    for (const r of [ubo, tab, atlas, jobs, scr, gu]) r.destroy();
  };
  const smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const C = GPUShaderStage.COMPUTE;
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: { type: 'uniform' } },
      { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: C, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: C, texture: {} },
      { binding: 4, visibility: C, sampler: {} },
      { binding: 5, visibility: C, buffer: { type: 'storage' } },
      {
        binding: 6,
        visibility: C,
        storageTexture: { access: 'write-only', format: 'rgba8unorm', viewDimension: '2d-array' },
      },
    ],
  });
  const bg = dev.createBindGroup({
    layout: bgl,
    entries: [
      { binding: 0, resource: { buffer: gu } },
      { binding: 1, resource: { buffer: jobs } },
      { binding: 2, resource: { buffer: partsBuf } },
      { binding: 3, resource: atlasView },
      { binding: 4, resource: smp },
      { binding: 5, resource: { buffer: scr } },
      { binding: 6, resource: atlas.createView({ dimension: '2d-array' }) },
    ],
  });
  const pl = dev.createPipelineLayout({ bindGroupLayouts: [bgl] });
  //
  let p1 = null,
    p2 = null,
    failed = null,
    stopped = false,
    camsIn = !SH.ready;
  if (!camsIn)
    SH.ready.then(
      () => {
        camsIn = true;
      },
      () => {
        camsIn = true;
      },
    );
  const module = dev.createShaderModule({ label: 't2w.gen', code: GEN });
  const desc = [1, 2].map((i) => ({ label: 't2w.gen' + i, layout: pl, compute: { module, entryPoint: 'gen' + i } }));
  const buildNow = () => {
    [p1, p2] = desc.map((d) => dev.createComputePipeline(d));
  };
  if (dev.createComputePipelineAsync)
    Promise.all(desc.map((d) => dev.createComputePipelineAsync(d))).then(
      (p) => {
        if (!p1) [p1, p2] = p;
      },
      (e) => {
        failed = e;
      },
    );
  else buildNow();
  const sun = LAY.SUN_DIR || [-0.649, 0.242, 0.721];
  dev.queue.writeBuffer(gu, 0, new Float32Array([wx.h, sun[0], sun[1], sun[2]]));
  //
  const blocks = Array.from({ length: NB }, (_, i) => ({
    x: (i % BX) * BW,
    y: Math.floor(i / BX) * BH,
    c: -1,
    n: 0,
    free: [],
  }));
  const res = new Map(),
    open = CLS.map(() => []),
    empty = blocks.slice().reverse();
  function alloc(c) {
    const L = open[c];
    let b = L[L.length - 1];
    if (!b) {
      b = empty.pop();
      if (!b) return null;
      b.c = c;
      b.free = [];
      for (let i = PER[c] - 1; i >= 0; i--) b.free.push(i);
      L.push(b);
    }
    const i = b.free.pop();
    b.n++;
    if (!b.free.length) L.pop();
    return { b, i, ax: b.x, ay: b.y + i * (CLS[c] + 2 * BD) };
  }
  function release(p) {
    const b = p.b,
      L = open[b.c];
    if (!b.free.length) L.push(b);
    b.free.push(p.i);
    if (--b.n === 0) {
      L.splice(L.indexOf(b), 1);
      b.c = -1;
      b.free = [];
      empty.push(b);
    }
    res.delete(p.k);
  }
  //
  const OW = 256,
    OH = 144,
    head = new Int32Array(M.length * 4 + 4).fill(-1),
    nxt = new Int32Array(OW * OH),
    zb = new Float32Array(OW * OH),
    ib = new Int32Array(OW * OH),
    sb = new Float32Array(OW * OH),
    qb = new Float32Array(OW * OH);
  function seen(v, bias, zoom) {
    const cam = v.camPos,
      vp = v.viewProj;
    const ps = scaleOf(v);
    const reach = (FMAX * ps) / 2 ** bias;
    let gap = 0;
    for (let k = 0; k < 3; k++) gap = Math.max(gap, lo3[k] - cam[k], cam[k] - hi3[k]);
    if (gap > reach) return { S: [], ps };
    zb.fill(1e9);
    ib.fill(-1);
    const m0 = vp[0],
      m1 = vp[1],
      m3 = vp[3],
      m4 = vp[4],
      m5 = vp[5],
      m7 = vp[7],
      m8 = vp[8],
      m9 = vp[9],
      m11 = vp[11],
      m12 = vp[12],
      m13 = vp[13],
      m15 = vp[15];
    //
    const kx = 1 / (m0 * m0 + m4 * m4 + m8 * m8),
      ky = 1 / (m1 * m1 + m5 * m5 + m9 * m9);
    const fX = m3,
      fY = m7,
      fZ = m11,
      rX = m0 * kx,
      rY = m4 * kx,
      rZ = m8 * kx,
      uX = m1 * ky,
      uY = m5 * ky,
      uZ = m9 * ky;
    const dX = 2 / zoom / OW,
      cell = dX * Math.sqrt(kx);
    const sx = Math.hypot(vp[0], vp[4], vp[8]),
      sy = Math.hypot(vp[1], vp[5], vp[9]);
    for (let mi = 0; mi < M.length; mi++) {
      const m = M[mi],
        c = m.c;
      const w = m3 * c[0] + m7 * c[1] + m11 * c[2] + m15;
      if (w < -m.r || w - m.r > reach) continue;
      const X = (m0 * c[0] + m4 * c[1] + m8 * c[2] + m12) * zoom,
        Y = (m1 * c[0] + m5 * c[1] + m9 * c[2] + m13) * zoom;
      if (Math.abs(X) - m.r * sx > w + m.r || Math.abs(Y) - m.r * sy > w + m.r) continue;
      const vx = cam[0] - c[0],
        vy = cam[1] - c[1],
        vz = cam[2] - c[2];
      const w0 = m3 * m.o[0] + m7 * m.o[1] + m11 * m.o[2] + m15,
        dw = m3 * m.ax[0] + m7 * m.ax[1] + m11 * m.ax[2];
      let s0 = 0,
        s1 = m.L;
      const nr = 0.05;
      if (w0 < nr) {
        if (dw <= 1e-4) continue;
        s0 = (nr - w0) / dw;
      }
      if (w0 + dw * m.L < nr) {
        if (dw >= -1e-4) continue;
        s1 = (nr - w0) / dw;
      }
      if (s1 <= s0) continue;
      const ox = m.o[0] - cam[0],
        oy = m.o[1] - cam[1],
        oz = m.o[2] - cam[2];
      const a0 = m.ax[0],
        a1 = m.ax[1],
        a2 = m.ax[2];
      for (let f = 0; f < 4; f++) {
        const n = f & 1 ? m.az : m.ay,
          t = f & 1 ? m.ay : m.az,
          sg = f < 2 ? 1 : -1,
          hn = m.h[f & 1] * sg,
          hw = m.h[1 - (f & 1)];
        if ((vx * n[0] + vy * n[1] + vz * n[2]) * sg < m.h[f & 1]) continue;
        const t0 = t[0],
          t1 = t[1],
          t2 = t[2],
          n0 = n[0],
          n1 = n[1],
          n2 = n[2];
        const bx = ox + n0 * hn - t0 * hw,
          by = oy + n1 * hn - t1 * hw,
          bz = oz + n2 * hn - t2 * hw;
        let x0 = 1e9,
          x1 = -1e9,
          y0 = 1e9,
          y1 = -1e9,
          behind = false;
        for (let k = 0; k < 4; k++) {
          const a = k & 1 ? s1 : s0,
            b = k & 2 ? 2 * hw : 0;
          const px = bx + a0 * a + t0 * b,
            py = by + a1 * a + t1 * b,
            pz = bz + a2 * a + t2 * b;
          const w = m3 * px + m7 * py + m11 * pz;
          if (w < nr) {
            behind = true;
            break;
          }
          const X = (((m0 * px + m4 * py + m8 * pz) / w) * zoom * 0.5 + 0.5) * OW,
            Y = (((m1 * px + m5 * py + m9 * pz) / w) * zoom * 0.5 + 0.5) * OH;
          if (X < x0) x0 = X;
          if (X > x1) x1 = X;
          if (Y < y0) y0 = Y;
          if (Y > y1) y1 = Y;
        }
        if (behind) {
          x0 = 0;
          x1 = OW;
          y0 = 0;
          y1 = OH;
        }
        const span = Math.max(x1 - x0, y1 - y0),
          thin = Math.min(x1 - x0, y1 - y0);
        x0 = Math.max(0, Math.floor(x0));
        x1 = Math.min(OW - 1, Math.ceil(x1));
        y0 = Math.max(0, Math.floor(y0));
        y1 = Math.min(OH - 1, Math.ceil(y1));
        if (x1 < x0 || y1 < y0) continue;
        //
        const pl = bx * n0 + by * n1 + bz * n2,
          fid = mi * 4 + f,
          w2 = 2 * hw,
          L = m.L;
        const e = Math.abs(pl) * cell * (thin < 3 || span < 3 ? 0.8 : 0.3);
        const bs = bx * a0 + by * a1 + bz * a2,
          bq = bx * t0 + by * t1 + bz * t2;
        for (let y = y0; y <= y1; y++) {
          const Y = (((y + 0.5) / OH - 0.5) * 2) / zoom,
            X0 = ((0.5 / OW - 0.5) * 2) / zoom;
          const rx = fX + rX * X0 + uX * Y,
            ry = fY + rY * X0 + uY * Y,
            rz = fZ + rZ * X0 + uZ * Y;
          const rn = rx * n0 + ry * n1 + rz * n2,
            rs = rx * a0 + ry * a1 + rz * a2,
            rq = rx * t0 + ry * t1 + rz * t2;
          const dn = (rX * n0 + rY * n1 + rZ * n2) * dX,
            ds = (rX * a0 + rY * a1 + rZ * a2) * dX,
            dq = (rX * t0 + rY * t1 + rZ * t2) * dX;
          //
          let lo = x0,
            hi = x1;
          for (let k = 0; k < 4; k++) {
            const lim = k === 0 ? bs - e : k === 1 ? bs + L + e : k === 2 ? bq - e : bq + w2 + e;
            const r = k < 2 ? rs : rq,
              d = k < 2 ? ds : dq;
            //
            const g = (k & 1 ? -1 : 1) * (pl < 0 ? -1 : 1);
            const A = g * (r * pl - lim * rn),
              B = g * (d * pl - lim * dn);
            if (B > 1e-12) {
              const v = Math.floor(-A / B);
              if (v > lo) lo = v;
            } else if (B < -1e-12) {
              const v = Math.ceil(-A / B);
              if (v < hi) hi = v;
            } else if (A < 0) {
              hi = -1;
              break;
            }
          }
          for (let x = lo, id = y * OW + lo; x <= hi; x++, id++) {
            const z = pl / (rn + dn * x);
            if (!(z > 0) || z >= zb[id]) continue;
            const s = (rs + ds * x) * z - bs;
            if (s < -e || s > L + e) continue;
            const q = (rq + dq * x) * z - bq;
            if (q < -e || q > w2 + e) continue;
            zb[id] = z;
            ib[id] = fid;
            sb[id] = s < 0 ? 0 : s > L ? L : s;
            qb[id] = q < 0 ? 0 : q > w2 ? w2 : q;
          }
        }
      }
    }
    const S = [];
    for (let i = 0; i < ib.length; i++) {
      const id = ib[i];
      if (id < 0) continue;
      if (head[id] < 0) S.push(id);
      nxt[i] = head[id];
      head[id] = i;
    }
    return { S, ps };
  }
  const scaleOf = (v) => {
    const eng = T.eng;
    return v.pxScale / (eng.h && eng.ih ? eng.h / eng.ih : 1);
  };
  const CAP = NB * BH * 0.9; //
  const ROW = PER.map((n) => BH / n),
    rowsOf = (c) => ROW[c];
  const MG = 0.06,
    mark = new Uint32Array(NL * 256 * 32);
  let stamp = 0;
  const cmark = new Uint32Array(4096),
    cidx = new Int32Array(4096),
    cbuf = new Float64Array(4096 * 8);
  let cst = 0;
  function demand(v, bias, cap = CAP, zoom = 0.9, g0 = 0) {
    const { S, ps } = seen(v, bias, zoom);
    const cam = v.camPos,
      K = bias - Math.log2(ps * T0),
      faces = [];
    for (const id of S) {
      const first = head[id];
      head[id] = -1;
      if (nxt[first] < 0) continue;
      const m = M[id >> 2],
        f = id & 3,
        n = f & 1 ? m.az : m.ay,
        t = f & 1 ? m.ay : m.az,
        sg = f < 2 ? 1 : -1,
        hn = m.h[f & 1] * sg,
        hw = m.h[1 - (f & 1)];
      const wd = 2 * hw;
      const ox = cam[0] - (m.o[0] + n[0] * hn - t[0] * hw),
        oy = cam[1] - (m.o[1] + n[1] * hn - t[1] * hw),
        oz = cam[2] - (m.o[2] + n[2] * hn - t[2] * hw);
      const dn = Math.abs(ox * n[0] + oy * n[1] + oz * n[2]);
      const a0 = m.ax[0],
        a1 = m.ax[1],
        a2 = m.ax[2],
        t0 = t[0],
        t1 = t[1],
        t2 = t[2];
      //
      let cnt = 0,
        nc = 0;
      cst++;
      for (let i = first; i >= 0; i = nxt[i]) {
        if (cnt++ & 1) continue;
        const s = sb[i],
          q = qb[i];
        const vx = ox - a0 * s - t0 * q,
          vy = oy - a1 * s - t1 * q,
          vz = oz - a2 * s - t2 * q;
        const d = Math.max(Math.sqrt(vx * vx + vy * vy + vz * vz), 1e-3);
        const fac = Math.sqrt(Math.max(FAC0, Math.min(1, dn / d)));
        const lv = Math.log2(d / fac) + K;
        if (lv > FADE1 + 0.1) continue;
        const lq = Math.max(-1, Math.floor(lv)),
          cs = Math.max(0.064, T0 * 2 ** lq * 64);
        const h = (Math.floor(s / cs) * 73 + Math.floor(q / cs) * 7 + lq * 1291) & 4095;
        let o;
        if (cmark[h] !== cst) {
          if (nc >= 4000) continue;
          cmark[h] = cst;
          o = cidx[h] = nc++ * 8;
          cbuf[o] = cbuf[o + 1] = s;
          cbuf[o + 2] = cbuf[o + 3] = q;
          cbuf[o + 4] = cbuf[o + 5] = lv;
          cbuf[o + 6] = 0.04 + ((d / ps) * 20) / fac;
        } else {
          o = cidx[h];
          if (s < cbuf[o]) cbuf[o] = s;
          else if (s > cbuf[o + 1]) cbuf[o + 1] = s;
          if (q < cbuf[o + 2]) cbuf[o + 2] = q;
          else if (q > cbuf[o + 3]) cbuf[o + 3] = q;
          if (lv < cbuf[o + 4]) cbuf[o + 4] = lv;
          else if (lv > cbuf[o + 5]) cbuf[o + 5] = lv;
        }
      }
      if (nc) faces.push({ m, f, n: cnt, wd, cells: cbuf.slice(0, nc * 8) });
    }
    faces.sort((a, b) => b.n - a.n || a.m.m - b.m.m || a.f - b.f);
    const emit = (r, g, out) => {
      let used = 0;
      stamp++;
      const C = r.cells;
      for (let o = 0; o < C.length; o += 8) {
        const a = C[o + 4] + LB + g - MG,
          b = C[o + 5] + LB + g + MG,
          pad = C[o + 6];
        //
        const L0 = Math.max(0, Math.min(NL - 1, Math.ceil(a - BL1))),
          L1 = Math.max(0, Math.min(NL - 1, Math.floor(b - BL0) + 1));
        const s0 = Math.max(0, C[o] - pad),
          s1 = Math.min(r.m.L, C[o + 1] + pad),
          q0 = Math.max(0, C[o + 2] - pad),
          q1 = Math.min(r.wd - 1e-4, C[o + 3] + pad);
        for (let l = L0; l <= L1; l++) {
          const ex = EXT[l][0],
            ey = EXT[l][1],
            ty = T0 * (1 << l);
          const x0 = Math.floor(s0 / ex),
            x1 = Math.min(255, Math.floor(s1 / ex));
          const y0 = Math.floor(q0 / ey),
            y1 = Math.min(31, Math.floor(q1 / ey));
          for (let x = x0; x <= x1; x++)
            for (let y = y0; y <= y1; y++) {
              const id = (l * 256 + x) * 32 + y;
              if (mark[id] === stamp) continue;
              mark[id] = stamp;
              const cl = clsOf(Math.ceil((r.wd - y * ey) / ty));
              used += ROW[cl];
              if (out) out.push({ k: keyOf(r.m.m, r.f, l, x, y), m: r.m, f: r.f, l, x, y, c: cl });
            }
        }
      }
      return used;
    };
    //
    let g = g0;
    for (; g < 3; g += 0.125) {
      let u = 0;
      for (let i = 0; i < faces.length && u <= cap * 1.3; i++) u += emit(faces[i], g, null);
      if (u <= cap) break;
      if (u > cap * 1.25) g += 0.125;
    }
    const out = [];
    let used = 0;
    for (const r of faces) {
      const n0 = out.length,
        c = emit(r, g, out);
      if (used + c > cap) {
        out.length = n0;
        continue;
      }
      used += c;
    }
    out.sort((p, q) => q.l - p.l);
    out.g = g;
    return out;
  }
  function victimsOf(now) {
    const all = [];
    for (const p of res.values()) if (p.t < now) all.push(p);
    all.sort((a, b) => a.pin - b.pin || a.t - b.t);
    const V = { all, i: 0, by: CLS.map(() => ({ L: [], i: 0 })) };
    for (const p of all) V.by[p.c].L.push(p);
    return V;
  }
  function take(want, limit, now, fade) {
    const gen = [];
    for (const r of want) {
      const p = res.get(r.k);
      if (p) p.t = now;
    }
    let victims = null,
      tiles = 0;
    for (const r of want) {
      if (res.has(r.k)) continue;
      if (tiles >= limit) break;
      let s = alloc(r.c);
      if (!s) {
        if (!victims) victims = victimsOf(now);
        //
        const live = (p) => res.get(p.k) === p,
          V = victims.by[r.c];
        while (V.i < V.L.length && !live(V.L[V.i])) V.i++;
        while (victims.i < victims.all.length && !live(victims.all[victims.i])) victims.i++;
        const one = V.L[V.i],
          any = victims.all[victims.i];
        if (one && (!one.pin || !any || any.pin)) release(one);
        else if (any) {
          for (const p of victims.by[any.c].L) if (p.b === any.b && live(p)) release(p);
        }
        s = alloc(r.c);
        if (!s) continue;
      }
      const p = { ...r, ...s, t: now, a: fade ? 0.05 : 1, pin: film?.has(r.k) ? 1 : 0 };
      res.set(r.k, p);
      gen.push(p);
      tiles += tilesOf(p);
    }
    return gen;
  }
  const TX = Math.ceil(BW / 8);
  const tilesOf = (p) => TX * Math.ceil((CLS[p.c] + 2 * BD) / 8);
  const jobD = new Uint32Array(JB / 4);
  function run(gen) {
    let i = 0;
    while (i < gen.length) {
      let nj = 0,
        nt = 0;
      while (i < gen.length && nj < MAXJ && nt + tilesOf(gen[i]) <= MAXT) {
        const p = gen[i++],
          h = CLS[p.c] + 2 * BD,
          o = nj * 8;
        jobD[o] = p.m.i;
        jobD[o + 1] = p.f | (p.l << 4);
        jobD[o + 2] = p.x | (p.y << 16);
        jobD[o + 3] = p.ax | (p.ay << 16);
        jobD[o + 4] = nt;
        jobD[o + 5] = h;
        for (let t = 0; t < tilesOf(p); t++) jobD[MAXJ * 8 + nt + t] = nj | (t << 16);
        nt += tilesOf(p);
        nj++;
      }
      dev.queue.writeBuffer(jobs, 0, jobD, 0, nj * 8);
      dev.queue.writeBuffer(jobs, MAXJ * 32, jobD, MAXJ * 8, nt);
      const e = dev.createCommandEncoder({ label: 't2w.gen' }),
        pass = e.beginComputePass();
      pass.setBindGroup(0, bg);
      pass.setPipeline(p1);
      pass.dispatchWorkgroups(nt);
      pass.setPipeline(p2);
      pass.dispatchWorkgroups(nt);
      pass.end();
      dev.queue.submit([e.finish()]);
    }
    st.total += gen.length;
  }
  const tabD = new Uint32Array(rows * TW * 4);
  function writeTable(list) {
    tabD.fill(0);
    st.perLevel.fill(0);
    let fill = 0;
    for (const p of list) {
      let h = hashOf(p.k),
        ok = false;
      for (let i = 0; i < PROBE; i++) {
        if (!tabD[h * 4 + 2]) {
          ok = true;
          break;
        }
        h = (h + 1) & (TAB - 1);
      }
      if (!ok) continue;
      tabD[h * 4] = p.k;
      tabD[h * 4 + 1] = p.ax | (p.ay << 16);
      tabD[h * 4 + 2] = Math.max(1, Math.round(p.a * 255));
      tabD[TAB * 4 + p.m.m] |= 1 << (p.f * 8 + p.l);
      st.perLevel[p.l]++;
      fill += rowsOf(p.c);
    }
    dev.queue.writeTexture({ texture: tab }, tabD, { bytesPerRow: TW * 16 }, [TW, rows]);
    st.used = list.length;
    st.fill = +(fill / (NB * BH)).toFixed(2);
  }
  //
  let film = null,
    filmRows = 0;
  const filmSets = [],
    aheadSets = new Map();
  const camAt = (t) => (T.camAt ? T.camAt(t) : SH.shotCamera(t, ctx.train || T.eng.train));
  function filmView(t) {
    const v = T.viewAt?.(t);
    if (v) return v;
    const eng = T.eng,
      cam = camAt(t),
      fv = (Math.min(150, Math.max(1, cam.fovY)) * Math.PI) / 180;
    return {
      t,
      camPos: cam.position,
      viewProj: eng.camMatrix(cam, eng.w / eng.h),
      pxScale: eng.h / (2 * Math.tan(fv / 2)),
    };
  }
  function prefetch(bias) {
    film = new Map();
    filmSets.length = 0;
    const eng = T.eng;
    if (!eng?.camMatrix) return;
    const C = (T.cuts ? T.cuts() : SH.FILM_CUTS) || [],
      cuts = [0, ...C];
    for (let i = 0; i < cuts.length; i++) {
      const a = cuts[i],
        b = cuts[i + 1] ?? a + 4;
      //
      const mid = demand(filmView((a + b) / 2), bias, 1e9);
      if (mid.length < 100 || !mid.some((r) => r.l < 5)) continue;
      const n = Math.max(2, Math.ceil((b - a) / 0.4));
      const set = new Map();
      let used = 0;
      let g = 0;
      for (const r of mid) used += rowsOf(r.c);
      while (used > CAP && g < 2) {
        g += 0.125;
        used *= 0.84;
      }
      for (; g <= 2; g += 0.125) {
        set.clear();
        used = 0;
        for (let k = 0; k <= n; k++)
          for (const r of demand(filmView(a + 0.02 + ((b - a - 0.04) * k) / n), bias, 1e9, 0.85, g))
            if (!set.has(r.k)) {
              set.set(r.k, r);
              used += rowsOf(r.c);
            }
        if (used <= CAP) break;
      }
      const L = [...set.values()];
      L.g = g;
      const path = [];
      for (let k = 0; k <= n; k++) path.push(Array.from(camAt(a + 0.02 + ((b - a - 0.04) * k) / n).position));
      filmSets.push({ a, b, L, path, shot: camAt((a + b) / 2).shot });
    }
    filmSets.sort((p, q) => q.L.length - p.L.length);
    const L = filmSets[0]?.L || [];
    filmRows = 0;
    for (const r of L) {
      film.set(r.k, r);
      filmRows += rowsOf(r.c);
    }
    run(take(L, 1e9, ++tick, false));
    for (const r of L) {
      const p = res.get(r.k);
      if (p) p.pin = 1;
    }
    st.pinned = L.length;
    //
    aheadSets.clear();
    for (const c of C) {
      const t = c + 1 / 60;
      aheadSets.set(t, filmSets.find((s) => t >= s.a && t <= s.b)?.L || demand(filmView(t), bias));
    }
    if (filmSets[0]) {
      const v = filmView(filmSets[0].a + 0.1);
      let w = [];
      for (let i = 0; i < 4; i++) w = demand(v, bias, i & 1 ? CAP * 0.5 : CAP);
      //
      const near = { ...v, pxScale: v.pxScale * 8 };
      for (let i = 0; i < 3; i++) demand(near, bias);
      take(w, 0, ++tick, true);
      victimsOf(tick + 1);
    }
    writeTable([...res.values()]);
    writeTable([]);
  }
  let ease = 0,
    filmSize = '',
    shownOf = null,
    since = 0,
    tick = 0,
    shown = [],
    lastKey = NaN,
    lastWant = null,
    filmBias = null,
    ahK = -1,
    ahW = [];
  const u = new Float32Array(4),
    u0 = new Float32Array(4).fill(-1);
  const stop = () => {
    stopped = true;
    u.fill(0);
    dev.queue.writeBuffer(ubo, 0, u);
  };
  function prepare(e, fr, settle) {
    if (stopped) return;
    let t0 = performance.now();
    st.generated = 0;
    if (!p1) {
      if (failed) throw failed;
      //
      if (!settle) return;
      buildNow();
    }
    const on = T.on('timber'),
      bias = T.bias('timber');
    u[0] = on;
    u[1] = bias;
    if (u[0] !== u0[0] || u[1] !== u0[1]) {
      dev.queue.writeBuffer(ubo, 0, u);
      u0.set(u);
    }
    if (!(on > 0)) return;
    const v = fr.views?.[0];
    if (!v) return;
    const size = T.eng.w + 'x' + T.eng.h + (camsIn ? '' : '?');
    if (!film || size !== filmSize) {
      for (const p of res.values()) p.pin = 0;
      const t1 = performance.now();
      prefetch(bias);
      st.prefetchMs = +(performance.now() - t1).toFixed(1);
      filmBias = bias;
      filmSize = size;
      ahK = -1;
      lastKey = NaN;
      lastWant = null;
      shownOf = null;
      t0 += st.prefetchMs; //
    }
    let want = null;
    const onFilm = fr.cam && !(fr.cam.override && !fr.cam.onPath) && bias === filmBias;
    if (onFilm) {
      //
      const off = (c) => Math.hypot(c[0] - v.camPos[0], c[1] - v.camPos[1], c[2] - v.camPos[2]);
      const fs = filmSets.find((s) => fr.t >= s.a - 0.05 && fr.t <= s.b + 0.05);
      if (fs && off(camAt(fr.t).position) < 1.5) want = fs.L;
      //
      else
        for (const s of filmSets)
          if (
            s.shot !== undefined &&
            s.shot === fr.cam.shot &&
            fr.t > s.a - 1.5 &&
            fr.t < s.b + 1.5 &&
            s.path.some((c) => off(c) < 4)
          ) {
            want = s.L;
            break;
          }
    }
    if (!want) {
      let key = bias * 7.1 + v.pxScale + (settle ? 0.5 : 0);
      for (let i = 0; i < 16; i++) key += v.viewProj[i] * (i + 1.37);
      //
      if (!lastWant || (key !== lastKey && (settle || ++since >= 8))) {
        //
        const g0 =
          settle || !lastWant || lastWant.beside ? 0 : Math.max(0, (lastWant.g || 0) - (++ease % 6 === 0 ? 0.125 : 0));
        const z = settle ? 0.9 : 0.8;
        lastWant = demand(v, bias, CAP, z, g0);
        lastKey = key;
        since = 0;
        //
        if (filmRows > 0 && lastWant.length) {
          let rows = 0,
            near = 0;
          for (const r of lastWant) {
            const n = rowsOf(r.c);
            rows += n;
            if (r.l < 4) near += n;
          }
          const room = Math.max(CAP - filmRows, CAP * 0.08);
          if (near < rows * 0.1 && rows > room) {
            lastWant = demand(v, bias, room, z, lastWant.g);
            lastWant.beside = true;
          }
        }
      }
      want = lastWant;
    }
    st.wanted = want.length;
    st.pressure = want.g || 0;
    u[2] = 1 / (scaleOf(v) * T0);
    u[3] = st.pressure;
    if (u[2] !== u0[2] || u[3] !== u0[3]) {
      dev.queue.writeBuffer(ubo, 0, u);
      u0.set(u);
    }
    //
    if (want === shownOf && (settle || !T.ahead?.(fr))) {
      st.cpuMs = +(performance.now() - t0).toFixed(3);
      return;
    }
    const now = ++tick;
    let dirty = false;
    const gen = take(want, settle ? 1e9 : T.knob('timber', 'perFrame', 1200), now, !settle);
    run(gen);
    st.generated = gen.length;
    if (!settle) {
      const ah = T.ahead?.(fr);
      if (ah) {
        if (ahK !== ah.t) {
          ahK = ah.t;
          ahW =
            (bias === filmBias && aheadSets.get(ah.t)) ||
            filmSets.find((s) => ah.t >= s.a && ah.t <= s.b)?.L ||
            demand(ah, bias);
          for (const r of ahW) {
            const p = res.get(r.k);
            if (p) p.pin = 1;
          }
        }
        const g2 = take(ahW, 600, now, false);
        run(g2);
        st.generated += g2.length;
        for (const p of g2) p.pin = 1;
        if (g2.length) dirty = true;
      }
    }
    const dt = (fr.histDt || 0.016) / 0.25,
      list = [];
    for (const r of want) {
      const p = res.get(r.k);
      if (!p) continue;
      if (p.a < 1) {
        p.a = settle ? 1 : Math.min(1, p.a + dt);
        dirty = true;
      }
      list.push(p);
    }
    //
    if (!settle && (list.length < want.length || dirty)) {
      for (const p of list) p.on = now;
      for (const p of shown)
        if (p.on !== now && res.get(p.k) === p) {
          p.on = now;
          list.push(p);
        }
      if (list.length > want.length) dirty = true;
    }
    if (!dirty && (list.length !== shown.length || gen.length)) dirty = true;
    if (!dirty)
      for (let i = 0; i < list.length; i++)
        if (list[i] !== shown[i]) {
          dirty = true;
          break;
        }
    shown = list;
    shownOf =
      list.length === want.length && !list.some((p) => p.a < 1) && (settle || want.every((r) => res.has(r.k)))
        ? want
        : null;
    if (dirty) writeTable(shown);
    st.cpuMs = +(performance.now() - t0).toFixed(2);
    st.maxCpu = Math.max(st.maxCpu || 0, st.cpuMs);
  }
  st.loadMs = +(performance.now() - t00).toFixed(1);
  return { layout, entries, prepare, stop, stats: () => st, dispose };
}
