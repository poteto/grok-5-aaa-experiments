import { TAU, add, mul, cross, norm, mix, sstep, clamp, dot, frameAt, ColumnRig } from './util.js';
import { makeGround, fitGround } from './seat.js';
import { columnMaterial } from './magnifica.js';
import { makeBody, bodyMesh } from './body.js';
import { hexRings, tentacleCurve, bakeCrownAO, emitCrown } from './crown.js';

export const ENTACMAEA_PALETTES = {
  green: {
    tent: { base: [0.08, 0.06, 0.03], mid: [0.18, 0.22, 0.08], tip: [0.36, 0.2, 0.22] },
    band: [0.62, 0.6, 0.5],
    col: { base: [0.11, 0.07, 0.05], mid: [0.19, 0.12, 0.09] },
    disc: { base: [0.3, 0.25, 0.15], mid: [0.24, 0.2, 0.11] },
    fluor: [0.4, 1.0, 0.3],
    fluorEff: 0.03,
    fluorExc: 0,
  },
};

export const entacmaeaDiscR = (size) => clamp(0.075 * (size / 0.55), 0.06, 0.1);

export function buildEntacmaea(ctx, kit, place, anchor, o = {}) {
  const Rd = entacmaeaDiscR(anchor.size),
    S = Rd / 0.075;
  const rng = ctx.engine.rng(`entacmaea.${anchor.x}.${anchor.z}`);
  const noise = ctx.engine.noise(`entacmaea.${anchor.x}.${anchor.z}`);
  const P = ENTACMAEA_PALETTES[o.palette || 'green'];
  const mats = {
    tent: kit.material('ent.tent', {
      base: P.tent.base,
      mid: P.tent.mid,
      tip: P.tent.tip,
      gradStart: 0.0,
      gradEnd: 0.5,
      tipStart: 0.88,
      trans: 0.9,
      thickMM: 3.0,
      thickTip: 0.6,
      ldMM: [4.4, 3.5, 2.9],
      rough: 0.55,
      spec: 0.02,
      wrap: 0.5,
      fluor: P.fluor,
      fluorEff: P.fluorEff,
      fluorTip: 1,
      fluorExc: P.fluorExc,
      pattern: 8,
      patFreq: 0.83,
      patStrength: 0.85,
      variation: 0.2,
      sheen: 0.35,
    }),
    column: columnMaterial(kit, 'ent.col', P.col),
    disc: kit.material('ent.disc', {
      base: P.disc.base,
      mid: P.disc.mid,
      tip: P.disc.mid,
      gradStart: 0,
      gradEnd: 0.5,
      tipStart: 1,
      trans: 0.3,
      rough: 0.55,
      spec: 0.03,
      thickMM: 3,
      ldMM: [2, 1.5, 1.2],
      wrap: 0.4,
      pattern: 7,
      patFreq: 48,
      patStrength: 0.4,
    }),
    mouth: kit.material('ent.mouth', {
      base: mul(P.disc.base, 0.5),
      trans: 0.1,
      rough: 0.6,
      spec: 0.03,
      thickMM: 4,
      wrap: 0.3,
    }),
  };
  const x = o.x ?? anchor.x,
    z = o.z ?? anchor.z;
  const G = o.ground || makeGround(ctx, place, x, z, 0.6);
  const fit = fitGround(G, x, z, 0.12 * S);
  const F = frameAt(
    [x, Math.min(fit.y0, G.h(x, z) + 0.02), z],
    add(mul(fit.n, o.tilt ?? 0.8), [0, 0.2, 0]),
    rng.next() * TAU,
    0.8,
    G.h,
  );
  const H = 0.035 * S,
    Rc = 0.5 * Rd;
  const L0 = 0.065 * Math.pow(S, 0.8);
  const tr = 0.0052 * Math.pow(S, 0.6);
  const lobes = [
    [2, 0.06, rng.next() * TAU],
    [3, 0.05, rng.next() * TAU],
    [4, 0.03, rng.next() * TAU],
  ];
  const bodyO = {
    H,
    Rc,
    Rd,
    lobes,
    noise,
    seed: rng.next() * 10,
    marginWave: 0.05,
    dome: 0.04,
    cone: 0.008 * S,
    coneW: 0.14,
    mouthLen: 0.009 * S,
    mouthW: 0.0025 * S,
    lip: 0.002 * S,
    mouthDepth: 0.008 * S,
    flare: 0.5,
    verrucae: 0,
    sides: 72,
    colRows: 14,
    discRows: 14,
    rib: 0.015,
    ribN: 24,
    colAO: 0.2,
    colTopAO: 0.5,
    seatLift: 0,
    profile: (Rc, Rd, H) => [
      [Rc, -H * 0.6],
      [Rc, -H * 0.2],
      [Rc * 1.0, H * 0.2],
      [Rc * 1.0, H * 0.5],
      [Rc + (Rd - Rc) * 0.3, H * 0.75],
      [Rc + (Rd - Rc) * 0.7, H * 0.92],
      [Rd, H],
    ],
  };
  const B = makeBody(bodyO);
  const sinkBy = o.sink ?? 0.03 * S;
  const pos = add(F.pos, mul(F.up, -sinkBy));
  kit.organism({
    pos,
    rot: F.rot,
    radius: Rd + L0 * 1.3,
    center: [0, H + L0 * 0.4, 0],
    shadow: o.shadow ?? true,
    lod: [7, 16],
    kind: 'anemone',
  });
  const colPts = [
    [0, 0, 0],
    [0, H * 0.5, 0],
    [0, H, 0],
  ];
  const rig = new ColumnRig(kit, colPts, { cls: 'anemColumn', gain: 0.15, delay: 0 });
  const roots = hexRings(rng, [6, 6, 12, 12, 24, 24, 48], 0.2, 0.98);
  const sList = [0, 0.16, 0.32, 0.46, 0.58, 0.66, 0.71, 0.755, 0.795, 0.83, 0.865, 0.9, 0.93, 0.955, 0.98, 1.0];
  const tents = [];
  for (const r of roots) {
    const th = r.th,
      q = clamp(r.q, 0.15, 1);
    const c = Math.cos(th),
      s = Math.sin(th);
    const out = [c, 0, s];
    const r0 = q * B.discR(th);
    const base = [c * r0, B.discY(q, th) - tr * 0.5, s * r0];
    const up = [0, 1, 0];
    const inner = 1 - r.cycle / 6;
    const L = L0 * (0.85 + 0.3 * rng.next()) * (1 + 0.15 * inner);
    const lean0 = mix(0.15, 0.95, Math.pow(q, 1.2)) + (rng.next() - 0.5) * 0.35;
    const curl = mix(-0.1, 0.7, q * q) + (rng.next() - 0.5) * 0.7;
    const cl = noise.noise3(c * 1.5, q * 2, s * 1.5);
    const pts = tentacleCurve(base, up, out, L, sList, {
      lean0,
      curl,
      curlPow: 0.3,
      lat: cl * 1.0 + (rng.next() - 0.5) * 0.8,
      wig: 0.9 * (rng.next() - 0.4),
      wigF: 1.0 + rng.next(),
      wigP: rng.next() * TAU,
      latWig: 0.9 * (rng.next() - 0.5),
    });
    for (let k = 1; k < pts.length; k++) {
      const fl = F.groundY(pts[k][0], pts[k][2]) + sinkBy + tr * 2.5;
      if (pts[k][1] < fl) pts[k] = [pts[k][0], Math.min(fl, pts[k - 1][1] + L * 0.1), pts[k][2]];
    }
    const rr = tr * (0.9 + 0.2 * rng.next());
    const bulbK = 1.1 + 0.5 * rng.next();
    const hasBulb = rng.next() > 0.08;
    const bc = 0.83 + (rng.next() - 0.5) * 0.02,
      bw = 0.12;
    const rad = sList.map((sv) => {
      const shaft = mix(1.0, 0.8, sstep(0, 0.7, sv));
      let k = shaft;
      if (hasBulb) {
        const u = (sv - bc) / bw;
        const bulb = (0.5 + bulbK * 0.9) * Math.pow(Math.sqrt(Math.max(0, 1 - u * u)), 0.8);
        if (sv < bc) k = Math.max(shaft * mix(1, 0.85, sstep(bc - bw * 1.3, bc - bw * 0.7, sv)), bulb);
        else {
          const tipU = clamp((sv - bc - bw * 0.55) / (1 - bc - bw * 0.55), 0, 1);
          k = Math.max(bulb * (1 - tipU * 0.3), 0.75 * Math.pow(1 - tipU, 0.9) + 0.04);
          if (tipU >= 1) k = 0.05;
        }
      } else if (sv > 0.85) {
        const u = (sv - 0.85) / 0.15;
        k *= Math.sqrt(Math.max(0, 1 - u * u)) * 0.9 + 0.1 * (1 - u);
      }
      if (sv === 0) k *= 1.1;
      return Math.max(rr * k, rr * 0.05);
    });
    const delay = dot(base, F.surgeLocal) / 0.6 + (rng.next() - 0.5) * 0.12 + cl * 0.1;
    const nSeg = sList.length - 1;
    tents.push({
      th,
      q,
      pts,
      rad,
      along: sList.slice(),
      base,
      cls: 'anemBulb',
      gain: (o.gain ?? 1) * (0.85 + 0.3 * rng.next()),
      delay,
      autoAxis: norm(add(cross(up, out), mul(out, rng.next() - 0.5))),
      autoAmp: ((0.12 + 0.12 * rng.next()) / nSeg) * 1.6,
      autoFreq: 1 + Math.floor(rng.next() * 3),
      autoPhase: rng.next() * TAU,
      autoProf: sList.map((sv, i) => (i === 0 ? 0 : (sList[i] - sList[i - 1]) * nSeg * (0.4 + sv))),
      repulse: sList.map((sv) => (sv === 0 ? 0 : 1)),
      side: cross(up, out),
      mat: mats.tent,
      seed: rng.next() * TAU,
      colorVar: rng.next(),
      lodBias: o.lodBias ?? 4.0,
    });
  }
  bakeCrownAO(tents, {
    cell: 0.01,
    density: 0.9,
    maxDist: 0.12,
    every: 2,
    dirs: 10,
    fast: true,
    floorY: (p) => (Math.hypot(p[0], p[2]) < Rd ? H - 0.01 : -1e9),
  });
  for (const t of tents)
    t.ao = t.ao.map((v, i) => clamp(mix(0.2, 1, Math.pow(v, 0.8)) * mix(0.75, 1, sstep(0, 0.25, sList[i])), 0.12, 1));
  const pulsePhase = rng.next();
  for (const t of tents) {
    t.pulseAmp = -0.3 / (sList.length - 1);
    t.pulseFreq = 1;
    t.pulsePhase = pulsePhase;
    t.pulseProf = t.autoProf;
    t.extra = 2;
  }
  emitCrown(kit, rig, tents);
  rig.close();
  bodyO.discAO = (qn) => mix(0.8, 0.4, sstep(0.15, 0.35, qn));
  const mesh = bodyMesh(B, bodyO, rig, mats, (x, z) => F.groundY(x, z) + sinkBy);
  kit.mesh(mesh.verts, mesh.idx, mats.column, { lodMask: 7, shadow: true });
  kit.endOrganism();
  return { F, H, Rd, L0, kind: 'entacmaea', tents };
}
