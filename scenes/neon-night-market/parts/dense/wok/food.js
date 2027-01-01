import { buf, basis } from '../../../core/gpu.js';
import * as C from '../../lodfood/lod-contract.js';
import { Geo } from '../../kitchen/geo.js';
import { bitTemplate } from '../../lodfood/geo.js';
import { denseGeo } from '../../lodfood/piecegen.js';
import { control, enabled } from './ctl.js';
import { LEVELS, LEAN, template, patchTube } from './noodle.js';
import { cuts } from './cuts.js';
import { origins, store } from './origin.js';
import { patchPiece } from './cutshade.js';
import { clump, easeSpines } from './clump.js';
import { patchClear, room, roomAt } from './clear.js';

export const TUNE = {
  tube: [0.0008, 0.0012, 0.0017, 0.0022],
  piece: [0.0019, 0.0032],
  cap: [50000, 150000],
  capP: [140000, 280000],
  far: [0.7, 0.6, 0.85],
  close: [0.4, 0.25],
  closeCap: [40000, 100000],
  closeCapP: [110000, 240000],
  closeDepth: 0.014,
  fine: 3,
  aside: 0.35,
  depth: 0.02,
  floor: 0.04,
  edge: 0.0012,
  vary: 0.5,
  lim: 0.003,
  charK: 0.5,
  gain: 0.04,
  fade: [0.25, 0.25],
  grow: [0.25, 0.6],
  lead: 1.3,
  fixed: [0.6, 0.35],
  core: [0.3, 0.3],
  hold: 0.016,
};

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const gmix = (a, b, t) => a * Math.pow(b / a, t);

export function prepare(I) {
  try {
    if (!enabled(I.host) || !I.fu || !I.FD || I.B.pieces.length === 0 || I.B.pieces[0].lv.length !== 2 || !I.B.src)
      return null;
    const t0 = performance.now();
    const { d, K, B, offs, nIns } = I,
      T = { ...TUNE, ...((I.o && I.o.dense) || {}) };
    const NP = B.pieces.length;
    const ctl = offs.ins + nIns + 4,
      ins = ctl + 4,
      nI = NP * 2 + B.nseg + B.bits.length / 8 + 8;
    const v = Math.ceil((ins + nI + 4) / 5);
    const X = { ctl, ins, v, np: NP, charK: T.charK, gain: T.gain, e: 0 };
    const soft = clump(B, T.clump);
    return { I, T, X, nI, soft, genMs: performance.now() - t0 };
  } catch (e) {
    console.warn('dense wok food: ' + ((e && e.stack) || e));
    return null;
  }
}

export function fill(H, all) {
  if (!H) return null;
  const t0 = performance.now(),
    { I, T, X } = H,
    { d, K, B } = I,
    v = X.v;
  I.all = all;
  try {
    const G = new Geo(1 << 19),
      EX = [],
      fine = [],
      OUT = [];
    let srcF = 0,
      lost = 0;
    const vcap = T.vcap || 700000;
    B.src.forEach((p, i) => {
      const v0 = G.nv,
        i0 = G.ni;
      if (v0 + 12000 < vcap)
        denseGeo(G, K.food, p.b, K.f0, {
          ...p.o,
          dense: {
            make: cuts,
            vary: T.vary,
            lim: T.lim,
            edge: T.edge,
            gain: 1,
            extra: EX,
            shape: 1.15,
            further: I.shape,
          },
        });
      for (let k = v0; k < G.nv; k++) {
        G.v[k * 20] += p.ox;
        G.v[k * 20 + 1] += p.oy;
        EX[k * 8 + 7] = i;
      }
      if (G.ni > i0) {
        const q = B.pieces[i];
        lost += store(
          OUT,
          EX,
          v0,
          G.nv,
          i,
          q.lv.map(
            (l) => (put) =>
              origins({ v: G.v, idx: G.idx, i0, ni: G.ni - i0 }, { v: B.D.v, idx: B.D.idx, i0: l.i0, ni: l.ni }, put),
          ),
          G.v,
          B.D.v,
          I.offs.nv,
        );
      }
      fine.push(G.ni > i0 ? { i0, ni: G.ni - i0 } : null);
      srcF += (G.ni - i0) / 3;
    });
    B.src = null;
    X.e = (v + G.nv) * 5;
    const size = (X.e + OUT.length / 4 + 4) * 16;
    const vb = d.createBuffer({
      size,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    d.queue.writeBuffer(vb, 0, I.all);
    if (G.nv) {
      d.queue.writeBuffer(vb, X.v * 80, G.v, 0, G.nv * 20);
      d.queue.writeBuffer(vb, X.e * 16, new Float32Array(OUT));
    }
    const FI = G.idx.slice(0, G.ni);
    for (let i = 0; i < FI.length; i++) FI[i] += X.v;
    I.all = null;
    Object.assign(H, {
      lost,
      runs: OUT.length / 8,
      vb,
      FI,
      fine,
      srcF,
      nv: G.nv,
      size,
      genMs: H.genMs + performance.now() - t0,
    });
    return vb;
  } catch (e) {
    H.failed = true;
    console.warn('dense wok food: ' + ((e && e.stack) || e));
    return null;
  }
}

export function patch(H, mode, code) {
  if (!H || H.failed) return code;
  try {
    return patchClear(mode === 'tube' ? patchTube(code, H.X, H.T.look || {}) : patchPiece(code, H.X), mode === 'tube');
  } catch (e) {
    H.failed = true;
    console.warn('dense wok food: ' + e);
    return code;
  }
}
export async function pipelines(H, make) {
  if (!H || H.failed) return make();
  try {
    const P = await make();
    if (!H.failed) {
      H.P = P;
      return P;
    }
  } catch (e) {
    console.warn('dense wok food: ' + ((e && e.message) || e));
  }
  H.failed = true;
  return make();
}

export async function attach(H, api) {
  if (!H || H.failed || !H.P) return api;
  try {
    return await build(H, api);
  } catch (e) {
    console.warn('dense wok food: ' + ((e && e.stack) || e));
    return api;
  }
}

async function build(H, api) {
  const t0 = performance.now();
  const { I, T, X, nI, vb, FI, fine, srcF, size, genMs } = H,
    { d, K, ctx, B, offs, sel, FD, STIFF, IB, nStrip, nOther } = I;
  const P = B.pieces,
    NP = P.length,
    R = B.runs,
    NR = R.length,
    FR = ctx.FR;
  const g0 = d.createBindGroup({
    layout: ctx.L0,
    entries: [ctx.ub, vb, ctx.fb].map((b, i) => ({ binding: i, resource: { buffer: b } })),
  });
  const tpl = [],
    tI = [];
  [...[...LEVELS, ...LEAN].map(template), bitTemplate()].forEach((L) => {
    tpl.push({ i0: tI.length, n: L.length });
    for (const x of L) tI.push(x);
  });
  const tb = tpl[tpl.length - 1];
  const tib = buf(d, new Uint32Array(tI), GPUBufferUsage.INDEX);
  const QB = new Uint32Array(
    nOther + P.reduce((a, p, i) => a + Math.max(p.ni, p.lv[0].ni, p.lv[1].ni, fine[i] ? fine[i].ni : 0), 0) + 3,
  );
  const qib = d.createBuffer({ size: QB.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
  const SB = new Uint32Array(nStrip + 3),
    sib = d.createBuffer({ size: SB.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
  const [pT, pP] = H.P;
  const NL = LEVELS.length,
    triF = LEVELS.map(([s, n]) => s * n * 2),
    triL = LEAN.map(([s, n]) => s * n * 2),
    triT = triF.slice(),
    LEAN0 = NL;
  const rH = new Float32Array(NR).map((_, i) => ((Math.imul(i + 1, 2654435761) >>> 8) & 1023) / 1024);
  const rA = new Int32Array(NR),
    rB = new Int32Array(NR),
    rR = new Float32Array(NR),
    rO = new Float32Array(NR * 2),
    rL = new Int8Array(NR),
    rD = new Float32Array(NR);
  const rP = new Float32Array(NR * 3),
    rQ = new Float32Array(NR),
    bQ = new Float32Array(NR + 1),
    last = new Int8Array(NR).fill(-1);
  R.forEach((r, i) => {
    rA[i] = r.fa * 12;
    rB[i] = r.fb * 12;
    rR[i] = r.dev + 0.007;
    rO[i * 2] = r.ox;
    rO[i * 2 + 1] = r.oy;
  });
  const pL = new Int8Array(NP),
    pD = new Float32Array(NP),
    pV = new Float32Array(NP),
    pE = new Float32Array(NP),
    pW = new Float32Array(NP),
    lastP = new Int8Array(NP).fill(-9),
    pF = new Float32Array(NP),
    pS0 = new Float32Array(NP),
    pB = new Int8Array(NP),
    order = new Uint16Array(NP);
  const pK = Float32Array.from(P, (p) => ({ 4: 0.5, 3: 0.6, 7: 0.5, 5: 0.55, 2: 1.3, 1: 1.1, 6: 1.6 })[p.kind] || 1);
  const pH = new Float32Array(NP);
  const GIVE = [0.75, 0.9, 1, 0.9],
    GIVE2 = [0.85, 0.95, 1.0, 0.95],
    W8 = [1, 1, 1, 1],
    ls_ = [0, 0, 0, 0];
  const GN = 64,
    grid = new Float32Array(GN * GN),
    HB = 160,
    hb = new Float32Array(HB);
  const behind = (gx, gy, z) => {
    const ix = Math.floor(gx),
      iy = Math.floor(gy),
      fx = gx - ix,
      fy = gy - iy,
      g = iy * GN + ix;
    const a = Math.min(0.2, Math.max(0, z - grid[g])),
      b = Math.min(0.2, Math.max(0, z - grid[g + 1])),
      c = Math.min(0.2, Math.max(0, z - grid[g + GN])),
      e = Math.min(0.2, Math.max(0, z - grid[g + GN + 1]));
    return (a + (b - a) * fx) * (1 - fy) + (c + (e - c) * fx) * fy;
  };
  const head = new Float32Array(16),
    XC = new Float32Array(16),
    frame = new Float32Array(nI * 4),
    eT = new Float32Array(NL);
  const GAT = new Float32Array(FD.N * 4),
    SPN = new Float32Array(NP * 4),
    spin = FD.spin(P);
  let gatT = NaN;
  const st = {
    on: false,
    nI: 0,
    nQ: 0,
    draws: [],
    drawnT: 0,
    drawnP: 0,
    hist: new Array(NL + 1).fill(0),
    histP: [0, 0, 0, 0],
    ms: 0,
    scale: 1,
  };
  const Q = control('wokFood', 1.5, () => (st.on ? st.drawnT + st.drawnP : api.st.drawnT + api.st.drawnP));
  const base = { cap: sel.cap, capP: sel.capP };
  const S = H.soft,
    mixF = new Float32Array(S.form.length);
  let softAt = 0;
  const soften = (w) => {
    const wq = Math.round(w * 4096) / 4096;
    if (wq === softAt) return;
    softAt = wq;
    let F = wq ? S.form : S.form0;
    if (wq > 0 && wq < 1) {
      for (let i = 0; i < mixF.length; i++) mixF[i] = S.form0[i] + (S.form[i] - S.form0[i]) * wq;
      F = mixF;
    }
    d.queue.writeBuffer(vb, offs.fm * 16, F);
  };
  function select(t, cam, W, Hh, c, clay) {
    const a0 = performance.now();
    if (S.spine && easeSpines(S, FR, 0.0015, roomAt)) {
      S.spine = null;
      softAt = -1;
      for (let i = 0; i < NP; i++) {
        const m = room(P[i], FR),
          k = P[i].kind;
        pH[i] = (k === 4 || k === 3 || k === 7 || k === 5) && m < T.hold ? 1 : 0;
      }
    }
    const k = C.scale(cam.fovY, Hh),
      { f, r, u } = basis(cam),
      E = cam.position;
    const refK = Hh > 0 ? (k * 1080) / Hh : k,
      refM = Math.max(k, refK);
    const ty = Math.tan(cam.fovY / 2),
      tx = ty * (W / Hh),
      tyy = ty * 1.05,
      txx = tx * 1.05,
      sy = Math.hypot(1, tyy),
      sx = Math.hypot(1, txx);
    const err = c.err,
      gain = Math.min(1, c.gain),
      pin = c.pin >= 0;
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
    if (!pin && !c.debug && !clay && C.px(Math.max(sel.tube[3], sel.piece[2], sel.mid), dc - 0.7, refM) <= err)
      return false;
    const fpx = (dc / k) * (Hh / 1080) * 1000,
      ck = 1 - ss(T.close[1], T.close[0], fpx);
    const held = Q.held !== null && Q.held > 0 && !pin;
    const fu = Math.min(1, Math.max(0, Q.q) / mix(T.fade[0], T.fade[1], ck)),
      form = held ? Q.held : pin ? 1 : fu * fu * (3 - 2 * fu);
    soften(form);
    const dq = Math.max(0, Q.q);
    const extV = 1 - ss(1.0, 1.5, fpx),
      sform = form,
      ext = sform * extV,
      farK = ss(T.far[1], T.far[2], fpx);
    const cx = fc[0] - ex,
      cy = fc[1] - ey,
      cz = fc[2] - ez,
      czv = Math.max(0.05, cx * f0 + cy * f1 + cz * f2);
    const off = Math.max(
      Math.abs(cx * u0 + cy * u1 + cz * u2) / czv / ty,
      Math.abs(cx * r0 + cy * r1 + cz * r2) / czv / tx,
    );
    const share = mix(1, T.far[0], farK) * mix(1, T.aside, ss(0.7, 0.85, off) * ss(0.3, 0.45, fpx));
    const reach = held ? dq : Q.reach,
      sreach = held ? mix(T.fixed[0], T.fixed[1], ck) : reach;
    for (let l = 0; l < NL; l++) triT[l] = mix(triF[l], triL[l], ck);
    const rk = 0.4 + 0.6 * sreach;
    const fk = mix(1, 0.85, farK);
    eT[0] = T.tube[0] * (0.35 + 0.65 * sreach) * ext * fk + 1e-7;
    for (let l = 1; l < NL; l++) eT[l] = gmix(sel.tube[l], Math.max(sel.tube[l], T.tube[l] * rk * fk), ext);
    const cap =
      gmix(base.cap, mix(mix(T.cap[0], T.cap[1], sreach) * share, mix(T.closeCap[0], T.closeCap[1], sreach), ck), ext) *
      mix(1, 0.85, ext);
    const capAt = (r) =>
      gmix(base.capP, mix(mix(T.capP[0], T.capP[1], r) * share, mix(T.closeCapP[0], T.closeCapP[1], r), ck), extV);
    const idp = 1 / mix(T.depth, T.closeDepth, ck),
      pad = 0.003 * sform,
      flr = mix(T.floor, 0, ck);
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
      const R_ = Math.sqrt(dx * dx + dy * dy + dz * dz) * 0.6 + rR[i] + pad;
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
    for (let i = 0; i < NP; i++) {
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
    if (!pin && !c.debug && !clay && C.px(Math.max(sel.tube[3], sel.piece[2], sel.mid), near, refM) <= err)
      return false;
    const h0 = sel.hide0,
      h1 = sel.hide1;
    const ke = k / err,
      kt = ke,
      eL = eT[NL - 1];
    hb.fill(0);
    let want = 0;
    for (let i = 0; i < NR; i++) {
      const dd = rD[i];
      if (dd < 0) {
        rQ[i] = 0;
        continue;
      }
      if (pin) {
        rQ[i] = c.pin >= NL - 1 ? 0 : ((1 + sel.band) * 1.01) / eT[Math.min(NL - 1, c.pin + 1)];
        continue;
      }
      const bh = rP[i * 3 + 1] > -9 ? behind(rP[i * 3 + 1], rP[i * 3 + 2], rP[i * 3]) : 0;
      const vis = mix(1 - ss(h0, h1, bh), Math.max(flr, Math.exp(-Math.max(0, bh - 0.004) * idp)), ext);
      const q = (kt / dd) * vis;
      rQ[i] = q;
      if (q * eL > 1) {
        const x = Math.min(HB - 2, Math.log2(q * eL) * 12),
          b = Math.floor(x),
          fr = x - b;
        const nn = R[i].n;
        hb[b] += nn * (1 - fr);
        hb[b + 1] += nn * fr;
        want += R[i].n;
      }
    }
    let scale = 1;
    if (!pin && want > 0) {
      for (let l = 0; l < NL; l++) {
        W8[l] = mix(1, mix(GIVE[l], GIVE2[l], ck), sform);
        ls_[l] = Math.log2(eL / eT[l]) * 12;
      }
      const lt = Math.log2(Math.max(1, (kt * eL) / Math.max(0.1, dc - 0.15))) * 12,
        rb = mix(2, 3, sform);
      const ramp = (x) => {
        const s = (x + rb) / 4;
        return s <= 0 ? 0 : s >= 1 ? 1 : s;
      };
      const c3 = mix(6, triT[3], sform),
        c2 = mix(16, triT[2], sform),
        c1_ = mix(48, triT[1], sform),
        c0 = Math.max(c1_, triT[0] * ext);
      const cost = (ls, tl) => {
        let n = 0;
        for (let b = 0; b < HB; b++)
          if (hb[b]) {
            const x = b + Math.min(0, b - lt) * tl;
            n +=
              hb[b] *
              (c3 * ramp(x - ls * W8[3]) +
                (c2 - c3) * ramp(x - ls_[2] - ls * W8[2]) +
                (c1_ - c2) * ramp(x - ls_[1] - ls * W8[1]) +
                (c0 - c1_) * ramp(x - ls_[0] - ls * W8[0]));
          }
        return n;
      };
      const c1 = cost(0, 0);
      if (c1 > cap) {
        const tl = mix(sel.tilt, 0.2, sform) * Math.min(1, (c1 / cap - 1) * 1.5);
        let lo = 0,
          hi = 160;
        for (let it = 0; it < 14; it++) {
          const m = (lo + hi) / 2;
          if (cost(m, tl) > cap) lo = m;
          else hi = m;
        }
        const ls = (lo + hi) / 2;
        scale = Math.pow(2, -ls / 12);
        for (let l = 0; l < NL; l++) eT[l] *= Math.pow(2, (-ls * W8[l]) / 12);
        if (tl > 0)
          for (let i = 0; i < NR; i++)
            if (rQ[i] > 0) {
              const b = Math.log2(rQ[i] * eL) * 12;
              rQ[i] *= Math.pow(2, (Math.min(0, b - lt) * tl) / 12);
            }
      }
    }
    st.scale = scale;
    for (let i = 0; i < NR; i++) {
      const q = rQ[i];
      bQ[i] = R[i].first ? q : 0.5 * (q + rQ[i - 1]);
      if (i + 1 === NR || R[i + 1].first) bQ[i + 1] = q;
    }
    const hist = st.hist.fill(0),
      histP = st.histP.fill(0);
    for (let i = 0; i < NR; i++) {
      if (rD[i] < 0) {
        rL[i] = -1;
        continue;
      }
      const q = Math.max(bQ[i], bQ[i + 1]);
      let l = 0;
      while (l < NL && eT[l] * q <= 1) l++;
      rL[i] = l;
      hist[l] += R[i].n;
    }
    const e1 = sel.piece[1],
      e2 = sel.piece[2],
      fp_ = 1 - 0.6 * ck;
    for (let i = 0; i < NP; i++) {
      if (pD[i] < 0) continue;
      const d0 = pD[i];
      if (pin) {
        pE[i] = d0;
        continue;
      }
      pD[i] = d0 / Math.max(0.5, 1 - ss(0.1, 0.2, pV[i]));
      pE[i] = d0 / Math.max(0.05, 1 - ss(0.02, 0.07, pV[i]));
      pF[i] = (d0 * pK[i]) / Math.max(mix(0.05, 0.25, fp_), 1 - ss(mix(0.02, 0.05, fp_), mix(0.07, 0.14, fp_), pV[i]));
    }
    let pe = err;
    if (!pin) {
      const ramp = (x) => {
        const s = (x - 0.9) / 0.2;
        return s <= 0 ? 0 : s >= 1 ? 1 : s;
      };
      let fixed = 0;
      for (let i = 0; i < NP; i++) if (pD[i] >= 0) fixed += (P[i].lv[1].ni / 3) * ramp((refK / (err * pD[i])) * e2);
      const cost = (m) => {
        let n = fixed;
        const s = k / (err * m);
        for (let i = 0; i < NP; i++)
          if (pD[i] >= 0) {
            const L = P[i].lv;
            n += ((L[0].ni - L[1].ni) / 3) * ramp((s / pE[i]) * e1);
          }
        return n;
      };
      if (base.capP > 0 && cost(1) > base.capP) {
        let lo = 0,
          hi = 4;
        for (let it = 0; it < 12; it++) {
          const m = (lo + hi) / 2;
          if (cost(Math.pow(2, m)) > base.capP) lo = m;
          else hi = m;
        }
        pe *= Math.pow(2, (lo + hi) / 2);
      }
      let n = 0,
        used = 0;
      for (let i = 0; i < NP; i++) {
        pS0[i] = 9;
        if (pD[i] < 0) continue;
        let l = C.pick(sel.piece, pD[i], k, c, err);
        if (refK !== k) l = C.pick(sel.piece, pD[i], refK, c, err) >= 2 ? 2 : Math.min(l, 1);
        if (l === 0 && base.capP > 0 && C.px(e1, pE[i], k) <= pe) l = 1;
        pB[i] = l + 1;
        if (l >= 2) continue;
        used += P[i].lv[l].ni / 3;
        if (fine[i] && !pH[i]) order[n++] = i;
      }
      const ord = order.subarray(0, n);
      ord.sort((x, y) => pF[x] - pF[y]);
      const c1 = capAt(1),
        eMax = T.piece[0] * fk * T.fine * extV,
        u0 = used;
      let m = 0;
      for (; m < n; m++) {
        const i = ord[m],
          add = (fine[i].ni - P[i].lv[pB[i] - 1].ni) / 3;
        if (used + add > c1 || (k / (err * pF[i])) * eMax <= 1) break;
        used += add;
      }
      let acc = u0;
      const gr = mix(T.grow[0], T.grow[1], ck),
        core = mix(T.core[0], T.core[1], ck);
      for (let j = 0; j < m; j++) {
        const i = ord[j],
          u = (acc - u0) / Math.max(1, used - u0);
        pS0[i] = held
          ? u < core
            ? -1
            : ((u - core) / (1 - core)) * (1 - gr * 0.6)
          : Math.pow(u, T.lead) * (1 - gr * 0.6);
        acc += (fine[i].ni - P[i].lv[pB[i] - 1].ni) / 3;
      }
    }
    const gr = mix(T.grow[0], T.grow[1], ck);
    for (let i = 0; i < NP; i++) {
      if (pD[i] < 0) {
        pL[i] = -1;
        continue;
      }
      let l,
        w = 0;
      if (pin) {
        l = Math.min(3, c.pin);
        w = 1;
        if (l === 0 && (!fine[i] || pH[i])) l = 1;
      } else {
        l = pB[i];
        if (pS0[i] < 9) {
          const x = Math.min(1, Math.max(0, (dq - pS0[i]) / Math.min(gr, 1 - pS0[i])));
          w = (pS0[i] < 0 ? 1 : 0.6 * x + 0.4 * x * x * (3 - 2 * x)) * (held ? form : Math.min(1, form * 1.6)) * extV;
          if (w > 0) l = 0;
        }
      }
      pL[i] = l;
      pW[i] = w;
      histP[l]++;
    }
    head[0] = refK / err;
    head[1] = pin ? c.pin : -1;
    head[2] = c.debug ? 1 : 0;
    head[3] = clay ? +clay || 1 : 0;
    head[4] = eT[1];
    head[5] = eT[2];
    head[6] = eT[3];
    head[7] = gain;
    head[8] = e1;
    head[9] = e2;
    head[10] = sel.band;
    head[11] = 1;
    head[12] = sel.mid;
    head[13] = pin ? (c.pin >= 3 ? 0 : 1) : -1;
    head[14] = sel.midBand;
    head[15] = sel.near;
    XC[0] = form;
    XC[1] = reach;
    XC[2] = 0;
    XC[3] = gain;
    XC[4] = eT[0];
    XC[5] = eT[1];
    XC[6] = eT[2];
    XC[7] = eT[3];
    XC[8] = X.e;
    XC[9] = 1 - ss(1.0, 1.6, fpx);
    XC[10] = farK;
    XC[11] = ck;
    if (t !== gatT) {
      if (!(gatT === gatT && FD.still(t, gatT))) d.queue.writeBuffer(vb, offs.gat * 16, FD.at(t, GAT));
      d.queue.writeBuffer(vb, offs.spn * 16, spin(t, SPN));
      gatT = t;
    }
    for (let i = 0; i < NP; i++) {
      const l = pL[i],
        q = i * 4,
        p = P[i];
      if (l < 0 || l >= 3) {
        frame[q] = 0;
        continue;
      }
      const w = pin ? 1 : ss(1, 1 + sel.band * 0.7, C.px(e2, pD[i], refK) / err);
      frame[q] = Math.max(0, l - 1) + Math.min(1, w) * 0.8;
      frame[q + 1] = p.fa;
      frame[q + 2] = (p.m - 1) * p.st + p.st * 1000;
      frame[q + 3] = (STIFF[p.kind] || 0) * gain * sel.stiff;
      frame[(NP + i) * 4] = pW[i];
      frame[(NP + i) * 4 + 1] = 0;
      frame[(NP + i) * 4 + 2] = !pin && pB[i] === 2 ? 1 : 0;
    }
    let at = NP * 8;
    st.draws.length = 0;
    let drawnT = hist[NL] * 2;
    for (let l = 0; l < NL; l++)
      for (let lean = 0; lean < 2; lean++) {
        if (!hist[l] || (lean ? ck <= 0 : ck >= 1)) continue;
        const s0 = at;
        let ns = 0;
        for (let i = 0; i < NR; i++)
          if (rL[i] === l && rH[i] < ck === (lean === 1)) {
            const q = R[i],
              qa = bQ[i],
              dq = (bQ[i + 1] - qa) / q.n;
            ns += q.n;
            for (let j = 0; j < q.n; j++) {
              frame[at] = q.v0 + j * 2;
              frame[at + 1] = qa + dq * j;
              frame[at + 2] = qa + dq * (j + 1);
              frame[at + 3] = 0;
              at += 4;
            }
          }
        if (!ns) continue;
        st.draws.push([tpl[lean ? LEAN0 + l : l], (at - s0) / 4, s0 / 4]);
        drawnT += ns * (lean ? triL[l] : triF[l]);
      }
    {
      const s0 = at;
      for (let i = 0; i < NR; i++)
        if (rL[i] >= 0 && rL[i] < 3) {
          const q = R[i],
            m = Math.min(bQ[i], bQ[i + 1]);
          for (let j = 0; j < q.nb; j++) {
            frame[at] = q.b0 + j;
            frame[at + 1] = m;
            at += 4;
          }
        }
      if (at > s0) {
        st.draws.push([tb, (at - s0) / 4, s0 / 4]);
        drawnT += ((at - s0) / 4) * (tb.n / 3);
      }
    }
    d.queue.writeBuffer(vb, offs.ctl * 16, head);
    d.queue.writeBuffer(vb, X.ctl * 16, XC);
    d.queue.writeBuffer(vb, X.ins * 16, frame, 0, at);
    let same = true;
    for (let i = 0; i < NR; i++) {
      const v = rL[i] === NL ? 1 : 0;
      if (last[i] !== v) {
        same = false;
        last[i] = v;
      }
    }
    if (!same) {
      let n = 0;
      for (let i = 0; i < NR; i++)
        if (rL[i] === NL) {
          const q = R[i];
          SB.set(IB.subarray(q.s0, q.s0 + q.n * 6), n);
          n += q.n * 6;
        }
      st.nI = n;
      if (n) d.queue.writeBuffer(sib, 0, SB, 0, n);
    }
    let sameP = st.filled;
    st.filled = true;
    for (let i = 0; i < NP; i++)
      if (lastP[i] !== pL[i]) {
        sameP = false;
        lastP[i] = pL[i];
      }
    if (!sameP) {
      let n = nOther;
      QB.set(IB.subarray(nStrip, nStrip + nOther), 0);
      for (let l = 0; l <= 3; l++) {
        if (!histP[l]) continue;
        for (let i = 0; i < NP; i++)
          if (pL[i] === l) {
            if (l === 0) {
              const v = fine[i];
              QB.set(FI.subarray(v.i0, v.i0 + v.ni), n);
              n += v.ni;
            } else {
              const v = l < 3 ? P[i].lv[l - 1] : P[i];
              QB.set(IB.subarray(v.s0, v.s0 + v.ni), n);
              n += v.ni;
            }
          }
      }
      st.nQ = n;
      if (n) d.queue.writeBuffer(qib, 0, QB, 0, n);
    }
    st.drawnT = drawnT;
    st.drawnP = st.nQ / 3;
    st.ms = performance.now() - a0;
    return true;
  }
  const emit = (p, w, g1) => {
    if (st.draws.length) {
      p.setPipeline(pT[w]);
      p.setBindGroup(0, g0);
      if (g1) p.setBindGroup(1, g1);
      p.setIndexBuffer(tib, 'uint32');
      for (const [Tp, n, s0] of st.draws) p.drawIndexed(Tp.n, n, Tp.i0, 0, s0);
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
  const mb = (size - (offs.ins + I.nIns) * 16 + QB.byteLength + SB.byteLength) / 1048576,
    loadMs = performance.now() - t0 + genMs;
  const srcT = B.nseg * triT[0];
  const top = (h) => {
    const n = h.reduce((a, b) => a + b, 0);
    let s = 0;
    for (let i = 0; i < h.length; i++) {
      s += h[i];
      if (n && s >= n * 0.05) return i;
    }
    return h.length - 1;
  };
  const o = { select: api.select, pre: api.pre, draw: api.draw, report: api.report, dispose: api.dispose };
  let dead = false,
    lit = false;
  api.select = (t, cam, W, Hh, c, clay) => {
    st.on = false;
    if ((Q.held !== null ? Q.held > 0 : Q.q > 0) && c.on && !dead) {
      sel.cap = base.cap;
      sel.capP = base.capP;
      try {
        if (select(t, cam, W, Hh, c, clay)) {
          st.on = true;
          lit = true;
          api.st.active = true;
          return;
        }
      } catch (e) {
        dead = true;
        console.warn('dense wok food: ' + e);
      }
    } else {
      sel.cap = base.cap * (1 - 0.7 * Q.coarse);
      sel.capP = base.capP * (1 - 0.5 * Q.coarse);
    }
    soften(0);
    o.select(t, cam, W, Hh, c, clay);
    if (lit) {
      XC.fill(0);
      d.queue.writeBuffer(vb, X.ctl * 16, XC);
      lit = false;
    }
  };
  api.pre = (p) => (st.on ? emit(p, 'pre') : o.pre(p));
  api.draw = (p, g1) => (st.on ? emit(p, 'su', g1) : o.draw(p, g1));
  api.report = () => {
    const r = o.report();
    r.mb = +(r.mb + mb).toFixed(1);
    r.loadMs += Math.round(loadMs);
    if (Q.held !== null ? Q.held > 0 : Q.q > 0) {
      r.source = srcT + srcF;
      r.parts.noodles.source = srcT;
      r.parts.pieces.source = srcF;
    }
    if (st.on) {
      r.drawn = st.drawnT + st.drawnP;
      r.ms = +st.ms.toFixed(3);
      Object.assign(r.parts.noodles, { level: top(st.hist), levels: NL + 1, drawn: st.drawnT, segs: st.hist.slice() });
      Object.assign(r.parts.pieces, { level: top(st.histP), levels: 4, drawn: st.drawnP, count: st.histP.slice() });
    }
    return r;
  };
  api.dispose = () => {
    o.dispose();
    setTimeout(() => {
      tib.destroy();
      qib.destroy();
      sib.destroy();
    }, 500);
  };
  api.dense = {
    st,
    T,
    Q,
    info: {
      genMs: Math.round(genMs),
      loadMs: Math.round(loadMs),
      mb: +mb.toFixed(1),
      nv: H.nv,
      tris: srcF,
      lost: H.lost,
      runs: H.runs,
    },
  };
  return api;
}
