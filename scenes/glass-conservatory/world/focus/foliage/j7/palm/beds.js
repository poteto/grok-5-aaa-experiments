import { open, tag, phaseOf } from '../botgrow.js';
import { unpack } from './lib.js';
import { Buf, TESS, tube, winder, xform } from './mesh.js';
import { emitBed, shaper } from './bedmesh.js';
import { frondCol } from './plant.js';
import { SPECIES, BANK, M_STEM, M_CANE } from './species.js';
import { clamp, mix, ss, mix3, D2R } from './vec.js';

const SET = {
  bold: 1,
  gainN: 0,
  gainS: 0,
  albN: 1,
  albS: 1,
  trN: 1,
  trS: 1,
  rank: 1,
  body: 0.25,
  crownK: 0.25,
  blend: 0.7,
  liftN: 0,
  liftS: 0,
  lenN: 1,
  lenS: 1,
  stayN: 0,
  stayS: 0,
  fallN: 1,
};
const q16 = (v) => Math.round(clamp(v) * 16) / 16;
const GOLD = 137.5 * D2R;

function stripFor(sp, kind) {
  const b0 = BANK[sp === 'kentia' ? 'kburn' : 'aburn'][0];
  return (l, s) => {
    const e = (l.u - (l.sd > 0 ? 0.3 : 0.5)) / 0.5 + (((l.i * 7) % 5) - 2) * 0.06;
    if (kind === 2)
      return e > 0.7
        ? BANK.dying[0] + clamp(Math.floor((e - 0.7) * 6), 0, 3) + (l.i % 2) * 6
        : e > -0.3
          ? b0 + clamp(Math.floor((e + 0.3) * 5), 0, 3) * 4 + (Math.floor(l.i / 3) % 4)
          : s;
    return e > -0.1 ? b0 + clamp(Math.floor((e + 0.1) * 5), 0, 3) * 4 + (Math.floor(l.i / 3) % 4) : s;
  };
}

function sheath(B, base, az, R, H, peel, wrap, col, col2, e, wind, ao) {
  const n = 2;
  B.need(9);
  const b0 = B.n;
  for (let j = 0; j <= n; j++) {
    const v = j / n,
      w = wrap * mix(1, 0.15, Math.pow(v, 0.9));
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * 2 - 1,
        a = az + s * w,
        c = Math.cos(a),
        sn = Math.sin(a),
        rr = R * (1.03 + peel * v * v + (1 - Math.abs(s)) * 0.15 * v),
        k = mix(0.8, 1.12, v) * (1 - 0.15 * Math.abs(s));
      B.v(
        [base[0] + c * rr, base[1] + H * v * (1 - 0.25 * Math.abs(s)), base[2] + sn * rr],
        [c, 0, sn],
        s * w * R,
        v * H,
        mix3(col, col2, v).map((x) => x * k),
        ao,
        wind,
        e,
      );
    }
  }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = b0 + j * 3 + i,
        b = a + 1,
        c = a + 3,
        d = c + 1;
      B.t(a, c, b);
      B.t(b, c, d);
    }
}

function trunk(LB, BB, foot, top, h, L, phase, tg, da, ck, keep) {
  const P = SPECIES.kentia,
    th = top[1] - foot[1],
    mat = clamp(ss(1.3, 5.5, h) * 0.85 + 0.1),
    R = clamp(0.022 + 0.0115 * h + 0.012 * mat, 0.02, 0.11),
    drop = Math.min(R * 4, L * 0.14);
  const base = 0.08 * ss(0.5, 3, th),
    wind = winder(phase, base),
    tw = (t) => (base > 0.02 ? [(0.7 * Math.round(base * t * 32)) / 32, phase, 0, 0.6] : [0, phase, 0, 0.6]),
    w0 = tw(1);
  if (!keep) {
    const seg = clamp(Math.round(th / 0.25), 5, 14),
      pts = [],
      bx = -(top[2] - foot[2]),
      bz = top[0] - foot[0];
    for (let i = 0; i <= seg; i++) {
      const t = Math.pow(i / seg, 1.25),
        e = t * (1.5 - 0.5 * t),
        w = Math.sin(t * Math.PI) * 0.15;
      pts.push([
        mix(foot[0], top[0], e) + bx * w,
        mix(foot[1] - 0.06, top[1] + R * 0.3, t),
        mix(foot[2], top[2], e) + bz * w,
      ]);
    }
    const grey = mix3([0.062, 0.078, 0.042], [0.085, 0.088, 0.062], ss(0.4, 1, mat)),
      grn = [0.054, 0.076, 0.036],
      flare = 0.35 + 0.35 * mat;
    tube(
      BB,
      pts,
      (t, m) =>
        R *
        (1.05 - 0.12 * t) *
        (1 + flare * Math.exp(-Math.max(0, m - 0.036) / (R * 1.7))) *
        (1 + 0.15 * ss(0.85, 1, t)),
      {
        rc: 8,
        metric: true,
        slope: true,
        col: (t, m) => mix3(mix3([0.07, 0.062, 0.05], grey, ss(0, 0.35, m)), grn, ss(0.25, 0.95, t) * 0.9),
        ao: (p, t) => mix(0.82, 0.97, ss(0, 0.3, t)) - 0.1 * ss(0.8, 1, t),
        wind: tw,
        e: (t, m) => [t > 0.85 ? 3 : 1, 0.15 * (1 - ss(0, 0.8, m)), 0.1, phase],
      },
    );
    const sH = Math.min(R * 4.5 + 0.04, th * 0.9 + R);
    for (let i = 0; i < 5; i++) {
      const k = i / 5;
      sheath(
        BB,
        [top[0], top[1] - sH * mix(1.25, 0.55, k), top[2]],
        i * GOLD + phase * 6,
        R * (1.12 - 0.08 * k),
        sH * mix(0.7, 0.85, k),
        mix(0.55, 0.2, k),
        1.5,
        mix3([0.075, 0.06, 0.042], grn, ss(0.3, 0.9, k)),
        mix3([0.095, 0.078, 0.055], grn, ss(0.2, 0.8, k)),
        [k < 0.5 ? 2 : 3, 0, 0.1, phase],
        w0,
        0.85,
      );
    }
  }
  tube(
    LB,
    [
      [top[0], top[1] - drop - R, top[2]],
      [top[0], top[1] - drop * 0.4, top[2]],
      [top[0], top[1] + R * 0.8, top[2]],
      [top[0], top[1] + R * 1.6, top[2]],
    ],
    (t) => R * (1.05 - 0.9 * t * t),
    {
      rc: 5,
      col: P.stem.map((v) => v * 0.85 * ck),
      ao: () => clamp(0.65 + da),
      wind: () => w0,
      e: [M_STEM, 0.5, tg, 0.2],
    },
  );
  return wind;
}

function cane(LB, foot, top, h, L, k, phase, tg, da, ck) {
  const P = SPECIES.areca,
    th = top[1] - foot[1],
    R = clamp(0.008 + 0.0068 * h, 0.009, 0.04),
    base = 0.3 * ss(0.4, 3, th),
    wind = winder(phase, base);
  const tw = (t) => [(0.7 * Math.round(base * t * t * 32)) / 32, phase, 0, 0.6];
  const shaft = clamp(L * 0.26, 0.15, 0.5),
    cu = clamp(1 - shaft / th, 0.4, 0.92),
    pts = [];
  const P3 = (t) => {
    const e = 1 - Math.pow(1 - t, 1.35);
    return [mix(foot[0], top[0], e), mix(foot[1] - 0.05, top[1], t), mix(foot[2], top[2], e)];
  };
  for (let j = 0; j <= 6; j++) pts.push(P3((j / 6) * cu));
  const old = (1 - k) * 0.5 + 0.25,
    col = mix3([0.095, 0.11, 0.04], [0.115, 0.11, 0.055], old),
    ring = clamp(R * 3.2, 0.04, 0.11),
    sc = (c) => [c[0] * ck, c[1] * ck, c[2] * ck];
  tube(LB, pts, (t, m) => R * (1.08 - 0.15 * t) * (1 + 0.4 * Math.exp(-m / (R * 2.5))), {
    rc: 5,
    vrep: 2.5,
    col: (t, m) => sc(mix3(mix3([0.08, 0.07, 0.05], col, ss(0.02, 0.3, m)), [0.075, 0.105, 0.038], ss(0.6, 1, t))),
    ao: (p, t) => clamp(mix(0.74, 0.86, ss(0, 0.5, t)) - 0.06 * ss(0.7, 1, t) + da),
    wind: (t) => tw(t * cu),
    e: [M_CANE, q16(old), tg, q16((ring - 0.04) / 0.07)],
  });
  const sp = [0, 1, 2, 3].map((j) => P3(mix(cu - 0.005, 1, j / 3)));
  sp[3] = [top[0], top[1] + 0.02, top[2]];
  tube(LB, sp, (t) => R * (t < 0.01 ? 0.95 : 1.22 - 0.25 * ss(0.6, 1, t) - 0.3 * ss(0.9, 1, t)), {
    rc: 5,
    col: (t) =>
      sc(
        mix3(
          [0.07, 0.105, 0.038],
          P.stem2.map((v) => v * 0.85),
          ss(0.3, 1, t),
        ),
      ),
    ao: () => clamp(0.72 + da),
    wind: (t) => tw(mix(cu, 1, t)),
    e: [M_STEM, 0.4, tg, 0.15],
  });
  return wind;
}

export function growBed(bed, B, p, K, lib, i, keep) {
  const N = bed === 'npalm',
    sp = p.sp === 'k' ? 'kentia' : 'areca',
    P = SPECIES[sp],
    bold = clamp(K.bold, 0, 1.5),
    b1 = Math.min(1, bold);
  const add = (N ? K.gainN : K.gainS) + (B.gain || 0),
    alb = (N ? K.albN : K.albS) * (B.alb || 1),
    trK = (N ? K.trN : K.trS) * (B.tr || 1) * ((p.tr || 1) < 1 ? mix(p.tr, 1, N ? K.liftN : K.liftS) : p.tr || 1),
    mean = B.mean;
  const lift = N ? K.liftN : K.liftS,
    lenK = N ? K.lenN : K.lenS;
  const level = (g) => {
    const d = (g - mean) * mix(0.45, 1, bold);
    return mean + (d < 0 ? d * (1 - lift) : d) + add;
  };
  const LB = new Buf(p.nv || 8000),
    BB = new Buf(512),
    phase = phaseOf(i * 37 + (N ? 11 : 503)),
    id = (i * 7 + 3) % 32;
  const da = (level(p.g) - 0.2) * 0.25,
    ck = B.cane || 1,
    sk = B.stem || 0.85,
    body = K.body * b1,
    tint = p.tint || B.tint || [1, 1, 1];
  const stem0 = P.stem.map((v) => v * sk),
    stem1 = P.stem2.map((v) => v * sk);
  const shape = shaper(
      B.form && K.fallN !== 1 && B.form.fall
        ? { ...B.form, fall: [B.form.fall[0], B.form.fall[1], B.form.fall[2] * K.fallN] }
        : B.form,
      p.form,
    ),
    sk2 = mix(0.45, 1, bold),
    inner = B.inner ?? 1;
  p.c.forEach((c, ci) => {
    const L = c.L || p.L;
    const wind =
      sp === 'kentia'
        ? trunk(LB, BB, p.foot || p.at, c.at, p.h, L, phase, tag(1, id, 0.5), da, ck, keep)
        : cane(
            LB,
            c.foot,
            c.at,
            p.h,
            L,
            p.c.length > 1 ? ci / (p.c.length - 1) : 0,
            phase,
            tag(2, id, (ci % 8) / 8),
            da,
            ck,
          );
    const crown = [c.at[0], c.at[1] - 0.2 * L, c.at[2]],
      ctr = mix3(crown, p.m, 0.6);
    for (const r of c.f) {
      const [fid, x, y, z, yaw, len, m, tilt, age, gain, lit, split0, fresh, tess, wsc, wear, seed, thin] = r,
        F = lib[fid];
      const X = xform([c.at[0] + x, c.at[1] + y, c.at[2] + z], yaw * D2R, (len * lenK) / F.L, !!m, tilt * D2R);
      const dead = !!F.dead,
        g0 = level(gain),
        split = split0 * K.rank * bold;
      let col = dead ? P.dead.map((v) => v * 0.75) : frondCol(sp, tint, age, fresh * mix(0.5, 1, b1), 0);
      if (wear === 2) col = [col[0] * 1.5 + 0.006, col[1] * 1.06, col[2] * 0.9];
      else if (wear === 1) col = [col[0] * 1.18, col[1] * 1.02, col[2] * 0.95];
      const tr0 = dead ? 0.2 : 0.6 * (age < 0.45 ? mix(1.3, 1, age / 0.45) : mix(1, 0.78, (age - 0.45) / 0.55)) * trK;
      const over = Math.max(0, g0 + (r[18] || 0) * sk2 - 0.4) * (B.over || 0);
      const ranks = [0, 1].map((ri) => {
        const s = ri ? -lit : lit,
          k = alb * Math.exp(clamp((g0 + s * split - mean - add) * body, -0.3, 0.2) + over);
        return {
          g: s * split * 0.25,
          col: [col[0] * k, col[1] * k, col[2] * k],
          tr: Math.round(clamp(tr0 * (1 + 0.1 * s * b1), 0.1, 1.2) * 32) / 32,
        };
      });
      const ao = (pt, s) => {
        const dx = pt[0] - crown[0],
          dz = pt[2] - crown[2],
          rad = Math.sqrt(dx * dx + dz * dz) / L;
        return clamp(
          0.84 +
            0.25 *
              clamp(
                g0 +
                  inner * (0.4 * (ss(0, 0.7, s) - 0.55) + 0.5 * (ss(0.05, 0.6, rad) - 0.6)) +
                  sk2 * shape(pt[0], pt[1], pt[2]),
                -2.6,
                0.64,
              ),
        );
      };
      emitBed(LB, F, {
        X,
        tess: TESS[tess],
        keep: thin || 1,
        col,
        ranks,
        stem: dead ? P.dead : stem0,
        stem2: dead ? P.dead : stem1,
        ao,
        wind,
        tag: tag(P.cls, id, seed / 16),
        age: dead ? 1 : q16(Math.max(age, B.age || 0)),
        crown: ctr,
        crownK: dead ? 0 : K.crownK,
        blend: dead ? 0.2 : K.blend,
        salt: seed & 7,
        lvar: 0.03,
        wsc,
        floor: p.at[1] + 0.04,
        rsc: 1,
        stripOf: wear && !dead ? stripFor(sp, wear) : null,
      });
    }
  });
  const part = (mat, g) => ({
    name: `bot-palm-${bed}-${i}-${mat}`,
    mat,
    geometry: g,
    doubleSided: mat !== 'bark',
    gen: mat === 'bark' ? 'canopy' : 'extra',
    settle: 'fixed',
    keep: true,
    lod: true,
    botTag: 1,
    hrFol: 'botanist_palm',
    rawWind: true,
    hrPlant: { id: `palm-${bed}-${i}`, kind: 'palm', root: p.at.slice() },
  });
  const out = [part('leaf', LB.done())];
  if (BB.ni) out.push(part('bark', BB.done()));
  return out;
}

const kindOf = (p) => {
  const s = String(p.taxon || p.species || '');
  if (/areca/.test(s)) return 'a';
  if (/kentia/.test(s)) return 'k';
  return '';
};

export async function lateBeds(parts, ctx, data, H) {
  const names = ['npalm', 'spalm'].filter((n) => H.on(n));
  if (!names.length) return;
  const D = unpack(await open('palm/beds.bin')),
    A = D.H.beds;
  const lib = A.ids.map((id) => D.byId[id] || data.byId[id]);
  const K = { ...SET };
  for (const k in SET) K[k] = H.k(k, SET[k]);
  const st = {};
  for (const name of names) {
    const B = A[name],
      G = await H.group(name),
      used = new Set();
    let n = 0;
    B.plants.forEach((p, i) => {
      let best = null,
        bd = 0.25;
      for (const g of G) {
        if (used.has(g)) continue;
        const d = Math.hypot(p.at[0] - g.root[0], p.at[2] - g.root[2]);
        if (d < bd && (kindOf(g) || p.sp) === p.sp) {
          bd = d;
          best = g;
        }
      }
      if (!best) return;
      used.add(best);
      if (!p.c.length && (name === 'npalm' ? K.stayN : K.stayS)) return;
      const keep = !!best.guests?.length;
      if (!H.remove(best, keep ? { keepWood: true } : {})) return;
      n++;
      if (p.c.length) H.add(growBed(name, B, p, K, lib, i, keep));
    });
    st[name] = n;
  }
  H.stat(st);
}
