import { spdLightCull } from '../speed/lightcull.js';
import { spdCull } from '../speed/buildcull.js';

import { makeFlow, fuller } from './flow.js';
import { makeParcels, PARCELS, PV, MAXP } from './parcels.js';
import { LIGHT, lightWGSL } from './light.js';
import { SHAFTS, shaftsWGSL, shaftsAttach } from './shafts.js';
import * as SH from './shaders.js';
import { SETTINGS } from './settings.js';
import { ERUPT_WGSL, erupt } from '../eruption.js';

const FULLK = {
  wpFire: 0.8,
  wpFireR: 95,
  wpSoftG: 0.08,
  wpFireK: 0.5,
  wpSway: 0.5,
  wpDil: 0.8,
  wpForm: 0.85,
  wpLK: 0.6,
  wpFall: 0.6,
};

export async function createWisp(E, sun, base) {
  const { g, device } = E,
    Q = device.queue;
  const K = { ...PARCELS, ...SH.LOOKW, ...LIGHT, ...SHAFTS, ...(SETTINGS.look || {}) };
  const full = Math.max(0, Math.min(1.5, K.wpFull || 0));
  K.wpFull = full;
  if (full > 0) for (const k in FULLK) if (!(k in (SETTINGS.look || {}))) K[k] += (FULLK[k] - K[k]) * full;
  const F = makeFlow(E.W, sun, { ...fuller(full), full, ...(SETTINGS.flow || {}) });
  const G = F.grid;
  let pop = makeParcels(F, K, erupt);
  const keys = Object.keys({ ...SH.LOOKW, ...LIGHT, ...SHAFTS });
  const Kx = (k) => `K_${k}()`;
  const core = E.wgsl('core'),
    map = SH.mapWGSL(F),
    com = SH.commonWGSL(F, keys);
  const SM = SH.sunMap(F);
  const NB = SH.BX * SH.BX * SH.BZ,
    MAXI = 800000;
  const UB = g.ubo(32 + Math.ceil(keys.length / 4) * 16),
    ua = new Float32Array(8 + Math.ceil(keys.length / 4) * 4);
  const GB = g.buf(G.tab.byteLength, GPUBufferUsage.UNIFORM, G.tab);
  const PB = g.sbo(MAXP * PV * 16),
    BB = g.sbo((NB + 1) * 4),
    IB = g.sbo(MAXI * 4);
  const bins = new Uint32Array(NB + 1),
    idx = new Uint32Array(MAXI),
    cnt = new Uint32Array(NB + 1);
  const fld = g.tex(G.NX, G.NC, 'rgba16float', { d3: G.NZ });
  const LX = G.NX / 2,
    LY = G.NC / 2,
    LZ = G.NZ / 2;
  const den = g.tex(LX, LY, 'rgba16float', { d3: LZ, mips: 4 });
  const lit = g.tex(LX, LY, 'rgba16float', { d3: LZ }),
    lit2 = g.tex(LX, LY, 'rgba16float', { d3: LZ });
  const noise = g.tex(128, 128, 'rgba8unorm', { d3: 128, mips: 4 });
  const smap = g.tex(128, 128, 'rgba16float'),
    tab = g.tex(3, SH.NROW, 'rgba16float');
  Object.assign(g.named, {
    wp_u: UB,
    wp_g: GB,
    wp_p: PB,
    wp_bin: BB,
    wp_idx: IB,
    wp_d: den,
    wp_f: fld,
    wp_l: lit,
    wp_l2: lit2,
    wp_n: noise,
    wp_sm: smap,
    wp_t: tab,
  });
  const pre = core + map + com + SH.profWGSL;
  const spdE_Cull = Object.create(E, { compute: { value: (n, s) => spdCull(E, n, s, G) } });
  const spdC_Cull = (n, s) => spdE_Cull.compute(n, s);
  const spdE_LightCull = Object.create(E, { compute: { value: (n, s) => spdLightCull(E, n, s) } });
  const spdC_LightCull = (n, s) => spdE_LightCull.compute(n, s);
  const [pN, pM8, pM16, pB, pL, pS, pD] = await Promise.all([
    E.compute('wispNoise', SH.noiseWGSL),
    E.compute('wispMip8', SH.mipWGSL('rgba8unorm')),
    E.compute('wispMip16', SH.mipWGSL('rgba16float')),
    spdC_Cull('wispBuild', pre + SH.buildWGSL(F)),
    spdC_LightCull('wispLight', pre + SH.lightGridWGSL(F)),
    E.compute('wispSun', pre + SM.build),
    E.compute('wispDens', pre + SH.densWGSL),
  ]);
  const mips = (p, t) => {
    const r = [];
    for (let m = 1; m < t.mips; m++)
      r.push([
        p.bind({ a: t.mip(m - 1), o: t.mip(m) }),
        Math.ceil((t.w >> m) / 4),
        Math.ceil((t.h >> m) / 4),
        Math.ceil((t.t.depthOrArrayLayers >> m) / 4),
      ]);
    return r;
  };
  const runMips = (c, p, L) => {
    c.setPipeline(p.pipe);
    for (const [b, x, y, z] of L) {
      c.setBindGroup(0, b);
      c.dispatchWorkgroups(x, y, z);
    }
  };
  g.dispatch(pN, { o: noise }, 32, 32, 32);
  g.run((e) => {
    const c = e.beginComputePass();
    runMips(c, pM8, mips(pM8, noise));
    c.end();
  });
  const dm = mips(pM16, den),
    bL = pL.bind({ wp_o: lit, wp_o2: lit2 }),
    bD = pD.bind({ wp_o: den }),
    bS = pS.bind({ wp_so: smap });
  const { BX, BZ } = SH,
    NBZ = BZ;
  const sl = new Float64Array(NBZ * 6);
  for (let k = 0; k < NBZ; k++) {
    const ya = G.hOf(k / NBZ),
      yb = G.hOf((k + 1) / NBZ);
    sl.set([G.G(ya), G.G(yb), G.GX(ya), G.GX(yb), G.cxT(ya), G.cxT(yb)], k * 6);
  }
  const cl = (v) => {
    const c = Math.floor((v * 0.5 + 0.5) * BX);
    return c < 0 ? 0 : c > BX - 1 ? BX - 1 : c;
  };
  const lists = new Int32Array(MAXP * NBZ);
  function bin(n) {
    cnt.fill(0);
    const B = pop.bound,
      X = pop.ext3;
    let m = 0;
    for (let i = 0; i < n; i++) {
      const lx = B[i * 4],
        ly = B[i * 4 + 1],
        z = B[i * 4 + 2],
        ex = X[i * 3],
        ey = X[i * 3 + 1],
        rz = X[i * 3 + 2];
      const x = lx * G.ct - ly * G.st,
        y = lx * G.st + ly * G.ct,
        rx = (ex * G.ct + ey * G.st) * 0.85 + 0.15 * Math.max(ex, ey),
        ry = (ex * G.st + ey * G.ct) * 0.85 + 0.15 * Math.max(ex, ey);
      if (y + ry < G.y0 || y - ry > G.y1) continue;
      const k0 = Math.min(NBZ - 1, Math.floor(G.wOf(Math.max(G.y0, y - ry)) * NBZ)),
        k1 = Math.min(NBZ - 1, Math.floor(G.wOf(Math.min(G.y1, y + ry)) * NBZ));
      const xl = x - rx,
        xr = x + rx,
        zl = z - rz,
        zr = z + rz;
      for (let k = k0; k <= k1; k++) {
        const o = k * 6,
          ga = sl[o],
          gb = sl[o + 1],
          xa = sl[o + 2],
          xb = sl[o + 3],
          ca = sl[o + 4],
          cb = sl[o + 5];
        const u0 = Math.min((xl - ca) / xa, (xl - cb) / xb),
          u1 = Math.max((xr - ca) / xa, (xr - cb) / xb);
        const v0 = Math.min(zl / ga, zl / gb),
          v1 = Math.max(zr / ga, zr / gb);
        if (u1 < -1 || u0 > 1 || v1 < -1 || v0 > 1) continue;
        const a0 = cl(u0),
          a1 = cl(u1),
          b0 = cl(v0),
          b1 = cl(v1);
        for (let j = b0, r = (k * BX + b0) * BX; j <= b1; j++, r += BX)
          for (let a = r + a0, e = r + a1; a <= e; a++) cnt[a]++;
        lists[m * 2] = i;
        lists[m * 2 + 1] = (k << 20) | (a0 << 15) | (a1 << 10) | (b0 << 5) | b1;
        m++;
        if (m * 2 >= lists.length) break;
      }
      if (m * 2 >= lists.length) break;
    }
    let s = 0;
    for (let i = 0; i < NB; i++) {
      bins[i] = s;
      s = Math.min(MAXI, s + cnt[i]);
    }
    bins[NB] = s;
    cnt.set(bins);
    for (let q = 0; q < m; q++) {
      const i = lists[q * 2],
        w = lists[q * 2 + 1],
        k = w >> 20,
        a0 = (w >> 15) & 31,
        a1 = (w >> 10) & 31,
        b0 = (w >> 5) & 31,
        b1 = w & 31;
      for (let j = b0, r = (k * BX + b0) * BX; j <= b1; j++, r += BX)
        for (let b = r + a0, e = r + a1; b <= e; b++) {
          const c = cnt[b];
          if (c < bins[b + 1]) {
            idx[c] = i;
            cnt[b] = c + 1;
          }
        }
    }
    return s;
  }
  const PTS = [];
  for (let i = 0; i < 24; i++) {
    const y = 1 - (2 * (i + 0.5)) / 24,
      r = Math.sqrt(1 - y * y),
      a = i * 2.4,
      k = 0.75 * Math.cbrt((((i * 7) % 24) + 0.5) / 24);
    PTS.push([r * Math.cos(a) * k, y * k, r * Math.sin(a) * k]);
  }
  const PT = Float64Array.from(PTS.flatMap((p) => [p[0], p[1], p[2], Math.min(p[0] * p[0] + p[1] * p[1], 1)])),
    ax = new Float64Array(12);
  const cov = new Float32Array(MAXP * PTS.length * 4);
  let covKey = NaN,
    covN = 0,
    covAll = 0,
    now = 0;
  let bB = null,
    pT = null,
    bT = null,
    last = NaN,
    dirty = true,
    shafts = null;
  const hooks = [];
  const W = {
    G: F,
    K,
    rebuilt: 0,
    count: 0,
    onRebuild: (fn) => hooks.push(fn),
    tex: { den, fld, lit, lit2, smap, tab, noise },
    wgsl: ERUPT_WGSL + map + SM.pub,
    common: map + com + SH.readWGSL,
    set(o) {
      let re = false;
      for (const k in o) {
        if (k in PARCELS) re = true;
        K[k] = o[k];
      }
      if (re) pop = makeParcels(F, K, erupt);
      dirty = true;
      covKey = NaN;
    },
    async ready(lw) {
      pop = makeParcels(F, K, erupt);
      covKey = NaN;
      pT = await E.compute('wispTable', lw + map + SH.tableWGSL);
      bT = pT.bind({ wp_to: tab });
      shafts = await shaftsAttach(E, W);
    },
    seen(cam, t = now) {
      const tx = Math.hypot(...cam.r),
        ty = Math.hypot(...cam.u);
      const key = Math.round(t * 4);
      if (key !== covKey) {
        covKey = key;
        covN = 0;
        covAll = 0;
        const n = pop.rough(key / 4),
          b = pop.buf;
        for (let i = 0; i < n; i++) {
          const o = i * 32;
          for (let k = 0; k < 12; k += 4) {
            const x = b[o + 4 + k],
              y = b[o + 5 + k],
              z = b[o + 6 + k],
              l2 = x * x + y * y + z * z;
            ax[k] = x / l2;
            ax[k + 1] = y / l2;
            ax[k + 2] = z / l2;
            ax[k + 3] = 1 / Math.sqrt(l2);
          }
          const wgt =
            (Math.min(1, b[o + 3] * ax[11] * 1.5) * Math.cbrt(ax[3] * ax[7] * ax[11]) ** 2 * Math.PI) / PTS.length;
          for (let p = 0; p < PT.length; p += 4) {
            const px = PT[p],
              py = PT[p + 1],
              qz = PT[p + 2] - b[o + 7] * PT[p + 3];
            const ly = b[o + 1] + ax[1] * px + ax[5] * py + ax[9] * qz;
            if (ly < 0) continue;
            const lx = b[o] + ax[0] * px + ax[4] * py + ax[8] * qz,
              lz = b[o + 2] + ax[2] * px + ax[6] * py + ax[10] * qz;
            if (!G.inside(lx, ly, lz, 0.04, 0.96)) continue;
            const c = covN * 4;
            cov[c] = lx;
            cov[c + 1] = ly;
            cov[c + 2] = lz;
            cov[c + 3] = wgt;
            covAll += wgt;
            covN++;
          }
        }
      }
      const e = F.dirL([cam.eye[0] - F.vent[0], cam.eye[1] - F.vent[1], cam.eye[2] - F.vent[2]]);
      const f = F.dirL(cam.f),
        r = F.dirL(cam.r).map((v) => v / tx),
        u = F.dirL(cam.u).map((v) => v / ty);
      let sum = 0,
        part = 0;
      const e0 = e[0],
        e1 = e[1],
        e2 = e[2],
        f0 = f[0],
        f1 = f[1],
        f2 = f[2],
        r0 = r[0],
        r1 = r[1],
        r2 = r[2],
        u0 = u[0],
        u1 = u[1],
        u2 = u[2],
        lim = 0.0025 * 4 * tx * ty,
        quarter = 0.25 * covAll;
      for (let i = 0; i < covN * 4; i += 4) {
        const x = cov[i] - e0,
          y = cov[i + 1] - e1,
          z = cov[i + 2] - e2,
          d = x * f0 + y * f1 + z * f2;
        if (d > 1 && Math.abs(x * r0 + y * r1 + z * r2) < d * tx && Math.abs(x * u0 + y * u1 + z * u2) < d * ty) {
          sum += cov[i + 3] / (d * d);
          part += cov[i + 3];
          if (sum > lim || part > quarter) return true;
        }
      }
      return false;
    },
    encode(enc, f, power) {
      now = f.t;
      const vis = W.seen(f.cam),
        hz = vis ? SETTINGS.hz || 60 : 4;
      const t = Math.floor(f.t * hz + 1e-4) / hz;
      ua[0] = f.t;
      ua[1] = power;
      ua[2] = F.P.speed;
      ua[3] = t;
      keys.forEach((k, i) => (ua[8 + i] = K[k]));
      Q.writeBuffer(UB, 0, ua);
      const c = enc.beginComputePass();
      if (t !== last || dirty) {
        last = t;
        dirty = false;
        const n = pop.place(t),
          m = bin(n);
        W.count = n;
        W.refs = m;
        if (n) Q.writeBuffer(PB, 0, pop.buf, 0, n * PV * 4);
        Q.writeBuffer(BB, 0, bins);
        if (m) Q.writeBuffer(IB, 0, idx, 0, m);
        pB.spdPre?.(c);
        c.setPipeline(pB.pipe);
        c.setBindGroup(0, bB);
        c.dispatchWorkgroups(Math.ceil(G.NX / 4), Math.ceil(G.NC / 4), Math.ceil(G.NZ / 4));
        c.setPipeline(pD.pipe);
        c.setBindGroup(0, bD);
        c.dispatchWorkgroups(Math.ceil(LX / 4), Math.ceil(LY / 4), Math.ceil(LZ / 4));
        runMips(c, pM16, dm);
        c.setPipeline(pL.pipe);
        c.setBindGroup(0, bL);
        c.dispatchWorkgroups(Math.ceil(LX / 4), Math.ceil(LY / 4), Math.ceil(LZ / 4));
        g.disp(c, pS, bS, 128, 128);
        W.rebuilt++;
        for (const h of hooks) h(c);
      }
      shafts?.run?.(c, f);
      c.end();
    },
    source: pre + SH.buildWGSL(F),
    bindBuild() {
      bB = pB.bind({ wp_o: fld });
    },
    table(c) {
      c.setPipeline(pT.pipe);
      c.setBindGroup(0, bT);
      c.dispatchWorkgroups(1, SH.NROW / 16);
    },
    bind: () => shafts?.bind || {},
    dispose() {
      for (const b of [UB, GB, PB, BB, IB, den, fld, lit, lit2, noise, smap, tab]) b.destroy();
      shafts?.dispose?.();
    },
  };
  const cp = base ? base.axis(300) : F.axis(300);
  W.march =
    `const wp_CUT = vec3f(${cp
      .slice(0, 3)
      .map((v) => v.toFixed(3))
      .join(',')});\n` +
    W.common +
    SH.profWGSL +
    lightWGSL(Kx) +
    shaftsWGSL(Kx) +
    SH.marchWGSL(F);
  return W;
}
