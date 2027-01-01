import {
  TAU,
  add,
  sub,
  mul,
  norm,
  mix,
  sstep,
  clamp,
  dot,
  rotAxis,
  cross,
  frameAt,
  gridMesh,
  ColumnRig,
} from './util.js';
import { emitCrown } from './crown.js';
import { magnificaDims, TIERS, SLIST, NP, TS, discShape, discNormal, genCrown } from './crown-gen.js';
import { makeGround, fitGround } from './seat.js';

export { magnificaDims };

export const MAGNIFICA_PALETTES = {
  rose: {
    tent: { base: [0.13, 0.105, 0.05], mid: [0.225, 0.21, 0.1], tip: [0.45, 0.2, 0.29], tip2: [0.35, 0.21, 0.4] },
    glow: [1.0, 0.95, 0.7],
    col: { base: [0.17, 0.12, 0.08], mid: [0.25, 0.18, 0.12] },
    disc: { base: [0.3, 0.23, 0.14], mid: [0.24, 0.21, 0.11] },
  },
  lime: {
    tent: { base: [0.1, 0.085, 0.05], mid: [0.2, 0.18, 0.11], tip: [0.28, 0.27, 0.16], tip2: [0.32, 0.29, 0.19] },
    glow: [0.95, 0.88, 0.7],
    col: { base: [0.11, 0.07, 0.05], mid: [0.2, 0.13, 0.1] },
    disc: { base: [0.26, 0.23, 0.12], mid: [0.13, 0.12, 0.06] },
  },
  amber: {
    tent: { base: [0.13, 0.09, 0.05], mid: [0.29, 0.22, 0.13], tip: [0.44, 0.28, 0.13], tip2: [0.42, 0.24, 0.22] },
    glow: [1.0, 0.88, 0.65],
    col: { base: [0.1, 0.065, 0.05], mid: [0.2, 0.12, 0.09] },
    disc: { base: [0.32, 0.25, 0.15], mid: [0.17, 0.13, 0.07] },
  },
};

export function tentacleMaterial(kit, name, P, center, radius, heading = 0) {
  const t2 = P.tent.tip2;
  return kit.material(name, {
    base: P.tent.base,
    mid: P.tent.mid,
    tip: P.tent.tip,
    gradStart: 0.0,
    gradEnd: 0.6,
    tipStart: 0.78,
    trans: 1.0,
    thickTip: 0.4,
    rough: 0.65,
    spec: t2[0],
    thickMM: t2[1],
    sheen: t2[2],
    ldMM: mul(P.glow, 2.8),
    wrap: 0.5,
    fluor: center,
    fluorEff: 1,
    fluorTip: 1 / radius,
    pattern: 20,
    patFreq: 0.75,
    patStrength: 0.85,
    variation: 0.26,
    ao: 0.09,
    fluorExc: heading,
  });
}

export function columnMaterial(kit, name, C) {
  return kit.material(name, {
    base: C.base,
    mid: C.mid,
    tip: C.mid,
    gradStart: 0.1,
    gradEnd: 0.9,
    tipStart: 1.0,
    trans: 0,
    rough: 0.7,
    spec: 0.01,
    thickMM: 4,
    wrap: 0.15,
    fluorEff: 0,
    pattern: 11,
    patFreq: 40,
    patStrength: 0.5,
    variation: 0.3,
    sheen: 0,
  });
}

export function magnificaMaterials(kit, name, P, center, radius, heading) {
  const tent = tentacleMaterial(
    kit,
    `mag.${name}.tent.${center.map((v) => v.toFixed(2)).join(',')}`,
    P,
    center,
    radius,
    heading,
  );
  const column = columnMaterial(kit, `mag.${name}.col`, P.col);
  const disc = kit.material(`mag.${name}.disc`, {
    base: P.disc.base,
    mid: P.disc.mid,
    tip: P.disc.mid,
    gradStart: 0.05,
    gradEnd: 0.3,
    tipStart: 1.0,
    trans: 0.2,
    rough: 0.6,
    spec: 0.02,
    thickMM: 3,
    ldMM: [2.0, 1.5, 1.2],
    wrap: 0.4,
    fluorEff: 0,
    pattern: 7,
    patFreq: 90,
    patStrength: 0.35,
    variation: 0.2,
  });
  const mouth = kit.material(`mag.${name}.mouth`, {
    base: mul(P.disc.base, 0.5),
    trans: 0.1,
    rough: 0.6,
    spec: 0.02,
    thickMM: 4,
    wrap: 0.3,
    pattern: 0,
    fluorEff: 0,
  });
  return { tent, column, disc, mouth };
}

function supportTable(F, Rmax) {
  const NA = 48,
    NR = 10,
    W = NR + 1,
    g = new Float32Array(NA * W),
    sm = new Float32Array(NA * W);
  const g0 = F.groundY(0, 0);
  for (let i = 0; i < NA; i++) {
    const th = (i / NA) * TAU,
      c = Math.cos(th),
      s = Math.sin(th);
    g[i * W] = g0;
    for (let j = 1; j <= NR; j++) {
      const r = (j / NR) * Rmax;
      g[i * W + j] = F.groundY(c * r, s * r);
    }
  }
  const at = (A, i, j) => A[((i + NA) % NA) * W + clamp(j, 0, NR)];
  for (let i = 0; i < NA; i++)
    for (let j = 0; j <= NR; j++) {
      let m = -1e9;
      for (let a = -2; a <= 2; a++)
        for (let b = -1; b <= 1; b++) m = Math.max(m, at(g, i + a, j + b) - 0.006 * (Math.abs(a) + Math.abs(b)));
      sm[i * W + j] = m;
    }
  let cur = sm;
  for (let pass = 0; pass < 4; pass++) {
    const nx = new Float32Array(cur.length);
    let c0 = 0;
    for (let i = 0; i < NA; i++) {
      for (let j = 1; j <= NR; j++)
        nx[i * W + j] = 0.25 * (at(cur, i - 1, j) + at(cur, i + 1, j) + at(cur, i, j - 1) + at(cur, i, j + 1));
      c0 += nx[i * W + 1] / NA;
    }
    for (let i = 0; i < NA; i++) nx[i * W] = mix(c0, cur[0], 0.5);
    cur = nx;
  }
  const look = (A) => (r, th) => {
    const fa = ((((th / TAU) % 1) + 1) % 1) * NA,
      i0 = Math.floor(fa),
      i = i0 % NA,
      u = fa - i0;
    const fr = clamp(r / Rmax, 0, 1) * NR,
      j = Math.min(Math.floor(fr), NR - 1),
      v = fr - j;
    return mix(mix(at(A, i, j), at(A, i, j + 1), v), mix(at(A, i + 1, j), at(A, i + 1, j + 1), v), u);
  };
  return { ground: look(g), support: look(cur) };
}

export function buildMagnifica(ctx, kit, place, anchor, o = {}) {
  const size = anchor.size;
  const tier = o.tier ?? 0;
  const seed = o.seed ?? ctx.engine.rng(`magnifica.${anchor.x}.${anchor.z}`).int(0, 2 ** 31);
  const C = o.crown || genCrown({ seed, size, tier });
  const palName = o.palette || 'rose';
  const D = magnificaDims(size),
    TR = TIERS[tier];
  const { Rd, H, Rc, L0 } = D,
    tr = D.tr * TR.trK;
  let S = discShape(seed, D);
  const x = o.x ?? anchor.x,
    z = o.z ?? anchor.z;
  const G = o.ground || makeGround(ctx, place, x, z, Rd * 2.4);
  const fit = fitGround(G, x, z, Rd * 0.95);
  const upW = add(mul(fit.n, 0.85), [0, 0.15, 0]);
  let yaw = S.yaw;
  if (o.face) {
    const f0 = frameAt([x, fit.y0, z], upW, 0, 0.6, G.h).dirLocal(o.face);
    yaw = -Math.atan2(f0[2], f0[0]) + (S.yaw / TAU - 0.5) * 0.3;
  }
  const F = frameAt([x, fit.y0, z], upW, yaw, 0.6, G.h);
  let mz = 1;
  if (o.face) {
    const gw = (a) => {
      const lx = Math.cos(a) * Rd * 0.6,
        lz = Math.sin(a) * Rd * 0.6;
      return F.toWorld([lx, F.groundY(lx, lz), lz])[1];
    };
    if (gw(-S.tall) > gw(S.tall) + 0.01) {
      const S0 = S;
      mz = -1;
      S = { ...S0, discR: (t) => S0.discR(-t), relief: (q, t) => S0.relief(q, -t), fold: (t) => S0.fold(-t) };
    }
  }
  const faceL = o.face ? F.dirLocal(o.face) : null;
  const fl = faceL ? Math.hypot(faceL[0], faceL[2]) || 1 : 1;
  const lean = faceL ? (o.lean ?? 0.08) * (1 - sstep(0.3, 0.8, faceL[1])) : 0;
  const fx = faceL ? faceL[0] / fl : 0,
    fz = faceL ? faceL[2] / fl : 0;
  const T = supportTable(F, Rd * 1.7);
  const maxDrop = 0.8 * Rd,
    maxRise = 0.6 * Rd;
  const P = (q, th) => {
    const r = q * S.discR(th),
      c = Math.cos(th),
      s = Math.sin(th);
    const edge = sstep(0.6, 1, q);
    const sup = clamp(
      mix(T.support(r, th), Math.min(T.support(r, th), T.ground(r, th)), 0.7 * edge),
      -maxDrop,
      maxRise,
    );
    const back = (-(c * fx + s * fz) * r) / Rd;
    return [
      c * r,
      sup + H * (1 - 0.5 * edge) + lean * Rd * clamp(back * 0.5 + 0.35, 0, 1) * Math.min(r / Rd, 1) + S.relief(q, th),
      s * r,
    ];
  };
  const Hc = P(0, 0)[1];
  const mats = magnificaMaterials(
    kit,
    palName,
    MAGNIFICA_PALETTES[palName],
    F.toWorld([0, Hc, 0]),
    Rd + L0 * 0.7,
    Math.atan2(kit.surgeAxis[1], kit.surgeAxis[0]),
  );
  kit.organism({
    pos: F.pos,
    rot: F.rot,
    radius: Rd * 1.2 + L0,
    center: [0, Hc, 0],
    shadow: o.shadow ?? true,
    lod: o.lod || [7, 16],
    kind: 'anemone',
    maxDist: 60,
  });
  const yb = Math.min(-0.05, Hc - 0.08);
  const rig = new ColumnRig(
    kit,
    [
      [0, yb, 0],
      [0, (yb + Hc) / 2, 0],
      [0, Hc, 0],
    ],
    { cls: 'anemColumnL', gain: o.colGain ?? 0.15, delay: 0 },
  );
  rig.limit = 6000;
  const root = rig.main[0];
  const ripProf = SLIST.map((sv, i) => (i === 0 ? 0 : 1 - (1 - sv) ** 2 - (1 - (1 - SLIST[i - 1]) ** 2)));
  const ripDir = F.dirLocal([kit.surgeAxis[0], 0, kit.surgeAxis[1]]);
  const repulse = SLIST.map((sv) => (sv === 0 ? 0 : (o.repulse ?? 1)));
  const ax = kit.surgeAxis;
  const wave = ax ? norm(F.dirLocal([ax[0], 0, ax[1]])) : F.surgeLocal;
  const sun = ctx.engine.sunDirWater ? F.dirLocal(ctx.engine.sunDirWater()) : [0, 1, 0];
  const tents = [];
  const coralNear = G.hasReef && G.coral(F.toWorld([0, Hc, 0])) < Rd * 1.3 + L0 + 0.1;
  const CP = C.pts;
  for (let i = 0; i < C.n; i++) {
    const k = i * TS;
    const th = mz > 0 ? C.sc[k] : TAU - C.sc[k],
      q = C.sc[k + 1],
      n0 = [C.sc[k + 2], C.sc[k + 3], C.sc[k + 4] * mz],
      cl = C.sc[k + 5],
      cl2 = C.sc[k + 6];
    const r1 = C.sc[k + 7],
      r2 = C.sc[k + 8],
      r3 = C.sc[k + 9],
      r4 = C.sc[k + 10],
      r5 = C.sc[k + 11];
    const out = [Math.cos(th), 0, Math.sin(th)];
    const base = P(q, th);
    base[1] -= tr * 0.6;
    const rb = Math.hypot(base[0], base[2]);
    let rax = cross(n0, discNormal(P, q, th, 0.05));
    const al = Math.hypot(rax[0], rax[1], rax[2]);
    const ang = Math.min(Math.asin(clamp(al, 0, 1)), 0.7) * 0.7;
    rax = al > 1e-4 && ang > 0.01 ? mul(rax, 1 / al) : null;
    const pts = [base],
      rad = [C.rad[i * NP]],
      ao = [C.ao[i * NP]];
    const hang =
      q > 0.75 ? sstep(0.75, 1, q) * mix(0.35, 1, sstep(H * 0.5, H + 0.05, base[1] - T.ground(rb + L0 * 0.5, th))) : 0;
    for (let m = 1; m < NP; m++) {
      const oi = i * NP + m,
        a = oi * 3;
      let d = [CP[a] - CP[a - 3], CP[a + 1] - CP[a - 2], (CP[a + 2] - CP[a - 1]) * mz];
      if (rax) d = rotAxis(d, rax, ang);
      const prev = pts[m - 1];
      let dx = d[0],
        dy = d[1],
        dz = d[2];
      const seg = Math.hypot(dx, dy, dz);
      if (hang > 0) {
        const wgt = Math.min(0.9, hang * (0.3 + 0.5 * SLIST[m]) * (0.7 + 0.5 * r4));
        dx *= 1 - wgt;
        dz *= 1 - wgt;
        dy = mix(dy, -seg, wgt);
        const kk = (seg * (1 + 0.2 * hang)) / (Math.hypot(dx, dy, dz) || 1);
        dx *= kk;
        dy *= kk;
        dz *= kk;
      }
      const px = prev[0] + dx,
        pz = prev[2] + dz;
      const floor = T.ground(Math.hypot(px, pz), Math.atan2(pz, px)) + C.rad[oi] * 1.5 + 0.004;
      if (prev[1] + dy < floor) {
        dy = clamp(floor - prev[1], -seg, seg * 0.9);
        const hl = Math.hypot(dx, dz) || 1,
          h2 = Math.sqrt(Math.max(seg * seg - dy * dy, 0));
        dx *= h2 / hl;
        dz *= h2 / hl;
      }
      pts.push([prev[0] + dx, prev[1] + dy, prev[2] + dz]);
      rad.push(C.rad[oi]);
      ao.push(C.ao[oi]);
    }
    if (coralNear) {
      if (G.coral(F.toWorld(base)) < tr) continue;
      const clear = (Q) => G.coral(F.toWorld(Q[NP - 1])) >= tr * 1.5 && G.coral(F.toWorld(Q[3])) >= tr * 1.5;
      if (!clear(pts)) {
        let ok = false;
        for (const [upk, Lk] of [
          [0.5, 0.9],
          [0.8, 0.7],
          [0.9, 0.5],
        ]) {
          const Q = pts.map((p) => {
            const d = sub(p, base);
            return add(
              base,
              mul([d[0] * (1 - upk), mix(d[1], Math.hypot(d[0], d[1], d[2]), upk), d[2] * (1 - upk)], Lk),
            );
          });
          if (clear(Q)) {
            for (let m = 0; m < NP; m++) pts[m] = Q[m];
            ok = true;
            break;
          }
        }
        if (!ok) continue;
      }
    }
    const low = T.ground(rb, th);
    const lit = clamp(0.5 + 0.5 * (dot(n0, sun) - sun[1]) * 2.2 + (out[0] * sun[0] + out[2] * sun[2]) * q * 1.2, 0, 1);
    for (let m = 0; m < NP; m++)
      ao[m] = clamp(ao[m] * 1.06 * mix(0.9, 1.08, lit) * mix(0.85, 1, sstep(0.0, 0.05, pts[m][1] - low)), 0.05, 1);
    const side = [out[2], 0, -out[0]];
    const tip = pts[NP - 1];
    const reach = Math.hypot(tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]) / L0;
    const ripK =
      (0.88 + 0.24 * r4) * clamp(0.6 + 0.5 * reach, 0.8, 1.15) * Math.min(1, 1.15 / reach) * mix(1, 0.6, hang);
    tents.push({
      th,
      q,
      pts,
      rad,
      ao,
      along: SLIST,
      base,
      cls: 'anemTentacleL',
      gain:
        (o.gain ?? 0.8) *
        (0.85 + 0.3 * r1) *
        mix(0.95, 1.1, q) *
        (1 + 0.15 * cl2) *
        mix(1, 0.65, Math.max(hang, sstep(0.9, 1, q) * 0.6)),
      delay: dot(base, wave) / 0.4 + 0.2 * cl + 0.12 * r2 + 0.15 * (reach - 0.8),
      autoAxis: ripDir,
      autoAmp: ripK * 0.6,
      autoFreq: 1,
      autoPhase: 0.25 * r5 + 0.2 * cl2,
      autoProf: ripProf,
      lag: 0.9,
      pulseAmp: ripK * 0.3,
      pulseFreq: 1,
      pulsePhase: 0,
      pulseProf: ripProf,
      extra: 3,
      repulse,
      side,
      mat: mats.tent,
      cap: 2,
      seed: r2 * TAU,
      colorVar: clamp(0.5 + (r3 - 0.5) * 0.6 + cl * 1.0 + cl2 * 0.5 + 0.15 * S.fold(th), 0, 1),
      lodBias: o.lodBias ?? TR.lodBias * mix(0.8, 1.5, sstep(0.65, 0.9, ao[NP - 1])),
      minPx: 0,
      noShadow: (r5 * 13.7 + r1) % 1 >= TR.casters,
    });
  }
  emitCrown(kit, rig, tents);
  rig.close();
  const top = rig.main[rig.main.length - 1];
  const mouthL = 0.05 * Rd,
    mouthW = 0.014 * Rd;
  const body = (sides, colRows, discRows) => {
    const rows = colRows + 1 + discRows + 2;
    const cols = [];
    for (let j = 0; j < sides; j++) {
      const th = (j / sides) * TAU,
        c = Math.cos(th),
        s = Math.sin(th);
      const rim = P(1, th);
      const mr = 1 / Math.sqrt((c / mouthL) ** 2 + (s / mouthW) ** 2);
      cols.push({
        th,
        c,
        s,
        rim,
        rR: S.discR(th),
        mr,
        gFoot: clamp(Math.min(T.ground(Rc, th), T.ground(Rc * 1.2, th)), -0.4, rim[1] - H),
        gOut: clamp(T.ground(S.discR(th) * 0.75, th), -0.4, rim[1] - H),
      });
    }
    return gridMesh(
      rows,
      sides,
      (i, j, thS) => {
        const { th, c, s, rim, rR, mr, gFoot, gOut } = cols[j];
        let r,
          y,
          along,
          mat,
          ao,
          w = 1;
        if (i <= colRows) {
          const u = i / colRows;
          r = mix(Math.max(Rc * (1 + 0.06 * Math.sin(3 * th + S.yaw)), rR * 0.75), rR, Math.pow(u, 1.2));
          y = mix(Math.min(gFoot, gOut) - 0.06, rim[1], 1 - Math.pow(1 - u, 1.5));
          along = u;
          mat = mats.column;
          ao = mix(0.6, 1.0, sstep(0.0, 0.05, y - T.ground(r, th)));
          w = sstep(0.2, 1, u);
        } else if (i <= colRows + discRows) {
          const q = Math.pow(1 - (i - colRows) / discRows, 1.1);
          r = mix(mr * 1.5, rR, q);
          const qn = r / rR;
          y = P(qn, th)[1] + 0.012 * Rd * Math.exp(-(((r - mr * 1.5) / (mr + 0.004)) ** 2));
          along = qn;
          mat = mats.disc;
          ao = mix(0.75, 0.7, sstep(0.08, 0.25, qn));
        } else {
          const u = (i - colRows - discRows) / 2;
          r = mr * 1.5 * (1 - u * 0.85);
          y = P((mr * 1.5) / rR, th)[1] + 0.012 * Rd - u * 0.05 * Rd;
          along = 0;
          mat = mats.mouth;
          ao = mix(0.4, 0.08, u);
        }
        return {
          p: [c * r, y, s * r],
          along,
          mat,
          ao,
          radMM: 4,
          var: 0.5 + 0.3 * S.fold(th),
          uv: [thS / TAU, along],
          node: root,
          node2: top,
          w,
        };
      },
      false,
    );
  };
  const mesh = body(tier === 0 ? 80 : 48, 6, tier === 0 ? 12 : 8);
  kit.mesh(mesh.verts, mesh.idx, mats.column, { lodMask: 7, shadow: false });
  if (o.shadow ?? true) {
    const proxy = body(32, 4, 4);
    kit.mesh(proxy.verts, proxy.idx, mats.column, { lodMask: 0, shadow: true });
  }
  kit.endOrganism();
  const GN = 16,
    GE = Rd * 1.3,
    sum = new Float32Array(GN * GN),
    wt = new Float32Array(GN * GN),
    sq = new Float32Array(GN * GN);
  const gi = (v) => ((v / GE) * 0.5 + 0.5) * (GN - 1);
  for (const t of tents) {
    const tip = t.pts[NP - 1],
      gx = gi(tip[0]),
      gz = gi(tip[2]);
    for (let b = Math.max(0, Math.floor(gz) - 1); b <= Math.min(GN - 1, Math.ceil(gz) + 1); b++)
      for (let a = Math.max(0, Math.floor(gx) - 1); a <= Math.min(GN - 1, Math.ceil(gx) + 1); a++) {
        const w = Math.exp(-((a - gx) ** 2 + (b - gz) ** 2));
        sum[b * GN + a] += tip[1] * w;
        sq[b * GN + a] += tip[1] * tip[1] * w;
        wt[b * GN + a] += w;
      }
  }
  for (let b = 0; b < GN; b++)
    for (let a = 0; a < GN; a++) {
      const id = b * GN + a,
        px = ((a / (GN - 1)) * 2 - 1) * GE,
        pz = ((b / (GN - 1)) * 2 - 1) * GE,
        th = Math.atan2(pz, px);
      const fb = P(Math.min(1, Math.hypot(px, pz) / S.discR(th)), th)[1] + L0 * 0.6;
      const mean = sum[id] / Math.max(wt[id], 1e-6),
        sd = Math.sqrt(Math.max(sq[id] / Math.max(wt[id], 1e-6) - mean * mean, 0));
      sum[id] = (sum[id] + 1.3 * Math.min(sd, 0.04) * wt[id] + fb * 0.5) / (wt[id] + 0.5);
    }
  const crownAt = (px, pz) => {
    const gx = clamp(gi(px), 0, GN - 1.001),
      gz = clamp(gi(pz), 0, GN - 1.001);
    const a = Math.floor(gx),
      b = Math.floor(gz),
      id = b * GN + a;
    return mix(mix(sum[id], sum[id + 1], gx - a), mix(sum[id + GN], sum[id + GN + 1], gx - a), gz - b);
  };
  const crownY = (r) => {
    let v = 0;
    for (let i = 0; i < 8; i++) v += crownAt(Math.cos(i * 0.785) * r, Math.sin(i * 0.785) * r);
    return v / 8;
  };
  return { F, H: Hc, Rd, Rc, L0, tents, kind: 'magnifica', crownY, crownAt, S: size, tier };
}
