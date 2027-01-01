import { heightPatch } from '../core/place.js';
import { TAU, add, sub, mul, madd, cross, norm, len, mix, sstep, clamp, dot, gridMesh, makeFrame } from './util.js';
import { tentacleCurve, emitCrown } from './crown.js';
import { ColumnRig } from './util.js';

function carpetRows(rng, { q0, R, pitch, sectors }) {
  const out = [];
  let secs = [];
  for (let i = 0; i < sectors; i++)
    secs.push({ a0: (i / sectors) * TAU, a1: ((i + 1) / sectors) * TAU, ph: (i % 2) * 0.5 + rng.next() * 0.2 });
  for (let r = q0 * R; r <= R; r += pitch) {
    const next = [];
    for (const s of secs) {
      if ((s.a1 - s.a0) * r > pitch * 1.6) {
        const am = (s.a0 + s.a1) / 2 + (rng.next() - 0.5) * (s.a1 - s.a0) * 0.2;
        next.push({ a0: s.a0, a1: am, ph: s.ph }, { a0: am, a1: s.a1, ph: (s.ph + 0.5) % 1 });
      } else next.push(s);
    }
    secs = next;
    for (const s of secs) {
      const rr = clamp(r + (s.ph - 0.5) * pitch + (rng.next() - 0.5) * pitch * 0.35, q0 * R, R);
      const th = (s.a0 + s.a1) / 2 + (rng.next() - 0.5) * (s.a1 - s.a0) * 0.4;
      out.push({ q: rr / R, th });
    }
  }
  return out;
}

export function buildCarpet(ctx, kit, place, anchor, o = {}) {
  const S = anchor.size / 0.75;
  const rng = ctx.engine.rng(`carpet.${anchor.x}.${anchor.z}`);
  const noise = ctx.engine.noise(`carpet.${anchor.x}.${anchor.z}`);
  const R = 0.36 * S;
  const mats = {
    tent: kit.material('stich.tent', {
      base: [0.13, 0.09, 0.05],
      mid: [0.17, 0.15, 0.07],
      tip: [0.24, 0.27, 0.11],
      gradStart: 0,
      gradEnd: 0.6,
      tipStart: 0.72,
      trans: 0.5,
      rough: 0.55,
      spec: 0.03,
      thickMM: 2.0,
      thickTip: 0.7,
      ldMM: [2.4, 1.8, 1.4],
      wrap: 0.5,
      fluor: [0.4, 1.0, 0.35],
      fluorEff: 0.02,
      fluorTip: 1,
      pattern: 1,
      patFreq: 5,
      patStrength: 0.3,
      variation: 0.3,
      sheen: 0.25,
    }),
    shell: kit.material('stich.shell', {
      base: [0.17, 0.12, 0.065],
      mid: [0.17, 0.15, 0.07],
      tip: [0.22, 0.24, 0.1],
      gradStart: 0,
      gradEnd: 0.5,
      tipStart: 0.8,
      trans: 0.4,
      rough: 0.6,
      spec: 0.03,
      thickMM: 2.5,
      ldMM: [2.4, 1.8, 1.4],
      wrap: 0.5,
      pattern: 9,
      patFreq: 160,
      patStrength: 0.8,
      variation: 0.25,
    }),
    disc: kit.material('stich.disc', {
      base: [0.14, 0.1, 0.055],
      mid: [0.15, 0.13, 0.06],
      tip: [0.21, 0.22, 0.1],
      gradStart: 0,
      gradEnd: 0.5,
      tipStart: 0.8,
      trans: 0.4,
      rough: 0.6,
      spec: 0.03,
      thickMM: 2.5,
      ldMM: [2.4, 1.8, 1.4],
      wrap: 0.5,
      pattern: o.nearPat ?? 6,
      patFreq: o.nearFreq ?? 260,
      patStrength: o.nearStr ?? 1.0,
      variation: 0.3,
    }),
    mouth: kit.material('stich.mouth', { base: [0.12, 0.09, 0.06], trans: 0.1, rough: 0.6, spec: 0.03, thickMM: 4 }),
  };
  const F = makeFrame(place, anchor.x, anchor.z, 0, 0, 0);
  const ox = anchor.x,
    oz = anchor.z,
    oy = F.pos[1];
  const patch = heightPatch(place, ox, oz, R * 1.35);
  const hL = (x, z) => patch(ox + x, oz + z) - oy;
  const NA = 96,
    NR = 32;
  const n0 = place.normalAt(ox, oz, 0.2);
  const t1 = norm(cross(n0, [0, 0, 1])),
    t2 = cross(t1, n0);
  const yaw = rng.next() * TAU;
  const marginR = (th) =>
    R *
    (1 +
      0.1 * Math.sin(2 * th + 1.3) +
      0.07 * Math.sin(3 * th + 0.4) +
      0.04 * Math.sin(5 * th + 2.1) +
      0.03 * noise.noise3(Math.cos(th) * 2, 1.7, Math.sin(th) * 2));
  const table = [];
  const step = (R * 1.3) / NR;
  for (let a = 0; a < NA; a++) {
    const th = (a / NA) * TAU + yaw;
    let d = add(mul(t1, Math.cos(th)), mul(t2, Math.sin(th)));
    let x = 0,
      z = 0,
      y = hL(0, 0);
    const row = [[x, y, z]];
    let hx = d[0],
      hz = d[2];
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl;
    hz /= hl;
    for (let i = 1; i <= NR; i++) {
      let hs = step;
      for (let it = 0; it < 3; it++) {
        const ny = hL(x + hx * hs, z + hz * hs);
        const l3 = Math.hypot(hs, ny - y);
        hs *= step / Math.max(l3, 1e-5);
      }
      x += hx * hs;
      z += hz * hs;
      y = hL(x, z);
      row.push([x, y, z]);
    }
    table.push(row);
  }
  const surfAt = (th, s) => {
    let fa = ((th / TAU) * NA) % NA;
    if (fa < 0) fa += NA;
    const a0 = Math.floor(fa) % NA,
      a1 = (a0 + 1) % NA,
      ta = fa - Math.floor(fa);
    const fs = clamp(s / step, 0, NR - 1e-4),
      i0 = Math.floor(fs),
      ts = fs - i0;
    const p = (a, i) => table[a][i];
    const l = (a) => [
      mix(p(a, i0)[0], p(a, i0 + 1)[0], ts),
      mix(p(a, i0)[1], p(a, i0 + 1)[1], ts),
      mix(p(a, i0)[2], p(a, i0 + 1)[2], ts),
    ];
    const A = l(a0),
      B = l(a1);
    return [mix(A[0], B[0], ta), mix(A[1], B[1], ta), mix(A[2], B[2], ta)];
  };
  const normAt = (th, s) => {
    const e = 0.01;
    const sn = Math.max(s, 0.02);
    const p0 = surfAt(th, Math.max(sn - e, 0)),
      p1 = surfAt(th, sn + e);
    const q0 = surfAt(th - e / sn, sn),
      q1 = surfAt(th + e / sn, sn);
    let n = cross(sub(q1, q0), sub(p1, p0));
    if (len(n) < 1e-9) n = n0;
    n = norm(n);
    if (n[1] < 0) n = mul(n, -1);
    return n;
  };
  const folds = [
    [5, 1.0, rng.next() * TAU, 2.0],
    [9, 0.55, rng.next() * TAU, 3.0],
    [17, 0.3, rng.next() * TAU, 4.5],
  ];
  const foldY = (th, q) => {
    let s = 0;
    for (const [k, a, ph, p] of folds) s += a * Math.pow(q, p) * Math.sin(k * th + ph + 0.6 * Math.sin(2 * th + ph));
    return s * 0.024 * S;
  };
  const thick = 0.018 * S;
  const mouthL = 0.016 * S,
    mouthW = 0.004 * S;
  const discPoint = (th, q) => {
    const s = q * marginR(th);
    const p = surfAt(th, s);
    const n = normAt(th, s);
    const fold = foldY(th, q) * (1 - 0.75 * sstep(0.86, 1.0, q));
    const lift = thick * (1 - 0.6 * q * q) + 0.006 * S + fold + 0.01 * S * Math.exp(-((q / 0.08) ** 2));
    const l = Math.max(lift, 0.004);
    return { p: madd(p, n, l), n, s, lift: l };
  };
  kit.organism({
    pos: F.pos,
    rot: F.rot,
    radius: R * 1.3,
    center: [0, 0, 0],
    shadow: o.shadow ?? false,
    lod: o.lod || [6, 14],
    kind: 'anemone',
    maxDist: 70,
  });
  const rig = new ColumnRig(
    kit,
    [
      [0, 0, 0],
      [0, 0.01, 0],
    ],
    { cls: 'anemColumn', gain: 0, delay: 0 },
  );
  rig.limit = 1800;
  const rootIds = rig.main;
  const tr = 0.0042 * Math.pow(S, 0.5);
  const target = o.maxCount || 2000;
  const pitch = Math.sqrt((Math.PI * R * R * 0.95) / target) * 0.99;
  const roots = carpetRows(rng, { q0: 0.06, R, pitch, sectors: 12 });
  const sList = [0, 0.4, 0.75, 1.0];
  const tents = [];
  const surge = F.surgeLocal;
  for (const r of roots) {
    const th = r.th;
    const q = r.q;
    const { p, n } = discPoint(th, q);
    const pr = surfAt(th, Math.min(q + 0.02, 1.05) * marginR(th)),
      p0 = surfAt(th, q * marginR(th));
    let out = sub(pr, p0);
    out = norm(sub(out, mul(n, dot(out, n))));
    const longer = rng.next() < 0.04 ? 1.8 : 1;
    const L = (0.012 + 0.008 * rng.next()) * Math.pow(S, 0.5) * longer * mix(1.15, 0.8, q);
    const lean0 = mix(0.1, 0.6, q * q) + (rng.next() - 0.5) * 0.5;
    const pts = tentacleCurve(madd(p, n, -tr), n, out, L, sList, {
      lean0,
      curl: 0.3 * q + (rng.next() - 0.5) * 0.6,
      lat: (rng.next() - 0.5) * 0.8,
    });
    const rr = tr * (0.85 + 0.3 * rng.next());
    const rad = [rr * 0.95, rr * 0.9, rr * 1.12, rr * 0.4];
    const rowTone = 0.5 + 0.5 * noise.noise3(Math.cos(th) * 9, Math.sin(th) * 9, 4.1);
    const sparse = rng.next() < (o.sparse ?? 0.3);
    tents.push({
      th,
      q,
      pts,
      rad,
      along: sList.slice(),
      base: p,
      cls: 'anemCarpet',
      gain: 0.8 + 0.4 * rng.next(),
      delay: dot(p, surge) / 0.5 + (rng.next() - 0.5) * 0.1,
      autoAxis: norm(cross(n, out)),
      autoAmp: 0.04,
      autoFreq: 2 + Math.floor(rng.next() * 3),
      autoPhase: rng.next() * TAU,
      repulse: sList.map(() => 0),
      side: cross(n, out),
      mat: mats.tent,
      seed: rng.next() * TAU,
      colorVar: clamp(rowTone * 0.7 + rng.next() * 0.3, 0, 1),
      lodBias: o.lodBias ?? 2.0,
      minPx: sparse ? 0 : (o.minPx ?? 3.0),
      ao: sList.map((sv) => mix(0.4, 1.0, sstep(0, 0.8, sv))),
    });
  }
  emitCrown(kit, rig, tents, 0);
  rig.close();
  const node = rootIds[0];
  const shell = (nA, nR, lift, mat, ridged, kind) => {
    const rows = nR + 3;
    return gridMesh(
      rows,
      nA,
      (i, j, th0) => {
        const th = th0;
        let q,
          extra = 0,
          along,
          ao = 1,
          m = mat;
        if (i === 0) {
          q = 0;
        }
        if (i <= nR) {
          q = Math.pow(i / nR, 0.85);
          const { p, n } = discPoint(th, Math.max(q, 0.0));
          let pp = p;
          if (i === 0) pp = discPoint(th, 0.0).p;
          let h = lift * (q < 0.07 ? mix(0.2, 1, sstep(0.03, 0.07, q)) : 1);
          if (ridged) {
            const ridge =
              Math.sin(th * ridged + noise.noise3(Math.cos(th) * 3, q * 4, Math.sin(th) * 3) * 3) * 0.5 + 0.5;
            h *= 0.75 + 0.35 * ridge * sstep(0.1, 0.4, q);
            ao = 0.7 + 0.3 * ridge;
          }
          const mr = Math.hypot((Math.cos(th) * q * R) / mouthL, (Math.sin(th) * q * R) / mouthW);
          if (mr < 1.5) {
            h -= 0.006 * S * (1 - sstep(0.5, 1.5, mr));
          }
          pp = madd(pp, n, h);
          along = q;
          if (kind === 'far') along = 0.55 + 0.3 * q;
          return {
            p: pp,
            n: [0, 0, 0],
            along,
            ao: ao * (kind === 'near' ? 0.7 : 0.9),
            mat: m,
            radMM: 3,
            var: 0.5 + 0.3 * noise.noise3(Math.cos(th) * 4 * q, 3.3, Math.sin(th) * 4 * q),
            node,
            uv: [th / TAU, q],
          };
        }
        const k = i - nR;
        const { p, n, lift: dl } = discPoint(th, 1.0);
        const pr = discPoint(th, 1.02).p;
        const out = norm(sub(pr, p));
        const drop = k === 1 ? lift * 0.6 + dl * 0.5 : lift + dl + 0.015;
        const pp = madd(madd(p, out, (k === 1 ? 0.008 : 0.007) * S), n, lift - drop);
        return {
          p: pp,
          n: [0, 0, 0],
          along: kind === 'far' ? 0.85 : 1,
          ao: 0.6,
          mat: m,
          radMM: 3,
          var: 0.5,
          node,
          uv: [th / TAU, 1],
        };
      },
      true,
    );
  };
  const nearShell = shell(o.coarse ? 64 : 128, o.coarse ? 14 : 28, 0.004 * Math.pow(S, 0.5), mats.disc, 0, 'near');
  const farShell = shell(o.coarse ? 128 : 192, o.coarse ? 24 : 36, 0.011 * Math.pow(S, 0.5), mats.shell, 90, 'far');
  kit.mesh(nearShell.verts, nearShell.idx, mats.disc, { lodMask: 1, shadow: true });
  kit.mesh(farShell.verts, farShell.idx, mats.shell, { lodMask: 6, shadow: true });
  kit.endOrganism();
  return { F, R, kind: 'carpet', tents, discPoint };
}
