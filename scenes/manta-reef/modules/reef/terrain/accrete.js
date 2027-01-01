import * as L from '../../../scene/layout.js';
import {
  skyRoof,
  heldSand,
  ancientMasses,
  paveTables,
  rockFaces,
  takeFaces,
  gapOf,
  sills,
  spills,
} from './wland-frame.js';
import { makeRng, makeNoise } from '../../../engine/rng.js';
import { noiseGrid } from '../../../scene/wland.js';
import { CHUNK, CELL0, REGION, NCX, NCZ, GSTEP, GNX, GNZ, clamp, mix, sat, sstep, glook, blur } from './common.js';
import { surveySite, spurFields, slopeOf, gx, gz, gidx, gridNoise } from './spurs.js';
import { surround, surroundDist, makeBed, bedAt, bedAdd, bedTop, exposed, VN, VMAX, INSET } from './bed.js';
import { lateGrowth } from './late.js';
import { outerGrowth } from './outer.js';
import { reshapeSlope } from './wland-slope.js';
import { buildHabitat } from '../lib/habitat.js';
import { MASS, SHELF, THICKET, SHEET, CLAST, FISSURE, makeOutlines, addSkeleton, skeletonDist } from './skeleton.js';

const GENS = [
  {
    r0: 0.8,
    r1: 2.1,
    buds: 0.3,
    q0: 0.5,
    q1: 0.9,
    cover: 0.6,
    front: -0.25,
    jit: 0.25,
    lo: 0.35,
    cap: 0.3,
    cem: 0.45,
    stage: 0,
    reach: 99,
    fill: 0.5,
    avoid: 0.7,
    space: 0.6,
  },
  {
    r0: 0.4,
    r1: 1.6,
    buds: 0.9,
    q0: 0.35,
    q1: 0.8,
    cover: 0.35,
    front: 0.1,
    jit: 0.4,
    lo: 0.55,
    cap: 0.85,
    cem: 0.25,
    stage: 1,
    reach: 99,
    fill: 0,
    avoid: 0.85,
    space: 0.65,
    fillIn: true,
  },
  {
    r0: 0.26,
    r1: 0.65,
    buds: 0.5,
    q0: 0.35,
    q1: 0.7,
    cover: 0.25,
    front: 0.2,
    jit: 0.3,
    lo: 0.6,
    cap: 0.8,
    cem: 0.15,
    stage: 1,
    reach: 26,
    fill: 0,
    avoid: 0.85,
    space: 0.65,
  },
  {
    r0: 0.16,
    r1: 0.32,
    buds: 0.15,
    q0: 0.35,
    q1: 0.7,
    cover: 0.1,
    front: 0.25,
    jit: 0.2,
    lo: 0.6,
    cap: 0.75,
    cem: 0.08,
    stage: 1,
    reach: 14,
    fill: 0,
    avoid: 0.85,
    space: 0.65,
  },
];

export function accreteReef(seed) {
  const rng = makeRng(seed * 40503 + 1777),
    noise = makeNoise(seed * 31337 + 71);
  noise.grid = noiseGrid(seed * 31337 + 71, noise);
  const R = rng.range,
    U = rng.next;
  const site = surveySite(rng, noise);
  const { macro, sand, rise, broad, dist, ceil, room, anchors, seatGap, knoll, spurs } = site;
  const N = GNX * GNZ;
  skyRoof(ceil, macro, seatGap);
  const { owner, other, seam, open, crown } = spurFields(spurs, noise);
  const O = makeOutlines(U);
  const fallback = {
    id: -1,
    half: 2,
    lift: -0.1,
    mixw: [1, 1, 1, 1],
    tone: 0.5,
    dip: -0.05,
    roll: 0,
    bed: 1.2,
    phase: 0,
    solid: 0.6,
    vigour: 0.8,
    scale: 1,
    toe: 0,
    ledge: 0.6,
  };
  const sp = (o) => (o < 0 ? fallback : spurs[o]);
  const spurAt = (x, z) => sp(owner[gidx(x, z)]);
  const env = new Float32Array(N),
    groove = new Float32Array(N),
    tone = new Float32Array(N),
    solid = new Float32Array(N),
    wear = new Float32Array(N),
    shade = new Float32Array(N);
  const N1 = gridNoise(noise, 0.23, 11.1),
    N2 = gridNoise(noise, 0.55, 4.4),
    N3 = gridNoise(noise, 0.19, 7.7);
  const G1 = gridNoise(noise, 0.14, 61.7, 40),
    G2 = gridNoise(noise, 0.45, 12.9);
  for (let j = 0; j < GNZ; j++)
    envRow(
      j,
      sp,
      seatGap,
      rise,
      owner,
      other,
      seam,
      open,
      crown,
      macro,
      sand,
      dist,
      broad,
      room,
      knoll,
      N1,
      N2,
      N3,
      G1,
      G2,
      env,
      groove,
      tone,
      solid,
      wear,
      shade,
    );
  const envS = blur(env, GNX, GNZ, 1, 1);
  const toneS = blur(tone, GNX, GNZ, 1, 1),
    grooveS = blur(groove, GNX, GNZ, 1, 1),
    solidS = blur(solid, GNX, GNZ, 2, 1);
  const RE = surround(envS),
    RM = surround(macro),
    face = blur(maxOf(envS, sand), GNX, GNZ, 2, 2);
  const outE = (x, y, z) => surroundDist(RE, x, y, z, glook(envS, x, z));
  const outM = (x, y, z) => surroundDist(RM, x, y, z, glook(macro, x, z));
  const bed = makeBed(envS, RE, sand, INSET);
  const B = [];
  const counts = {
    spur: spurs.length,
    buttress: 0,
    crown: 0,
    head: 0,
    shelf: 0,
    thicket: 0,
    sheet: 0,
    fissure: 0,
    clast: 0,
  };
  const FB = 1.2,
    fnx = Math.ceil((REGION.maxX - REGION.minX) / FB) + 1,
    fnz = Math.ceil((REGION.maxZ - REGION.minZ) / FB) + 1,
    fine = new Array(fnx * fnz);
  const fb = (v, m, n) => clamp(((v - m) / FB) | 0, 0, n - 1);
  const put = (kind, x, y, z, ru, rv, yaw, H, D, o) => {
    const at = addSkeleton(B, kind, x, y, z, ru, rv, yaw, H, D, o);
    if (kind === SHEET || kind === FISSURE || kind === CLAST) return at;
    if (Math.max(ru, rv) >= 0.5 && H + D > 0.5) bedAdd(bed, B, at, O);
    else {
      const r = Math.max(ru, rv) * 1.3 + 0.3;
      for (let j = fb(z - r, REGION.minZ, fnz); j <= fb(z + r, REGION.minZ, fnz); j++)
        for (let i = fb(x - r, REGION.minX, fnx); i <= fb(x + r, REGION.minX, fnx); i++)
          (fine[j * fnx + i] ||= []).push(at);
    }
    return at;
  };
  const grown = (x, y, z) => {
    let d = bedAt(bed, x, y, z);
    const l = fine[fb(z, REGION.minZ, fnz) * fnx + fb(x, REGION.minX, fnx)];
    if (l)
      for (let q = 0; q < l.length; q++) {
        const o = l[q],
          dy = y - B[o + 1];
        if (dy > 0.9 || dy < -1.1) continue;
        const dx = x - B[o],
          dz = z - B[o + 2],
          lim = B[o + 19] + 0.3;
        if (dx * dx + dz * dz > lim * lim) continue;
        const e = skeletonDist(B, o, O, x, y, z);
        if (e < d) d = e;
      }
    return d;
  };
  const probe = (x, y, z, nx, ny, nz, from, to) => {
    let t = from;
    for (let it = 0; it < 16 && t > to; it++) {
      const d = grown(x + nx * t, y + ny * t, z + nz * t);
      if (d < 0.04) return it ? t : NaN;
      t -= clamp(d, 0.06, 0.6);
    }
    return NaN;
  };
  const allowed = (x, y, z, r) => {
    if (y > glook(ceil, x, z) - 0.05) return false;
    for (let q = 0; q < anchors.length; q++) {
      const a = anchors[q];
      if (!(y > a.h - 0.1)) continue;
      const dx = x - a.x,
        dz = z - a.z,
        lim = a.r + 0.15 + r * 0.6;
      if (dx * dx + dz * dz > lim * lim * 1.000001 + 1e-9) continue;
      if (Math.hypot(dx, dz) < lim) return false;
    }
    return true;
  };
  const minHalf = (x, z) => {
    const d = glook(dist, x, z);
    return d < 11 ? 0.08 : d < 25 ? 0.13 : 0.26;
  };
  const lobed = () => (U() * 12) | 0,
    broken = () => 12 + ((U() * 6) | 0),
    fanned = () => 18 + ((U() * 6) | 0);
  const cutOpt = (o, p) => {
    if (U() < p) {
      const t = R(0, 6.283);
      o.ca = Math.cos(t) * 0.8;
      o.cb = Math.sin(t) * 0.8;
      o.cc = R(0.5, 0.9);
    }
    return o;
  };
  const outward = (p) => {
    let ox = p.nx,
      oz = p.nz,
      l = Math.hypot(ox, oz);
    if (l < 0.25) {
      const [a, b] = slopeOf(broad, p.x, p.z, 1.2);
      ox = -a;
      oz = -b;
      l = Math.hypot(ox, oz);
      if (l < 1e-3) {
        const t = R(0, 6.28);
        return [Math.cos(t), Math.sin(t)];
      }
    }
    return [ox / l, oz / l];
  };
  const standOut = (p, nx, ny, nz, front, lo, hi, cap) => {
    const here = outE(p.x, p.y, p.z);
    let e = clamp(front - here, lo, hi);
    e = Math.min(e, cap - here, 1.2 - outM(p.x, p.y, p.z));
    const room2 = glook(ceil, p.x, p.z) - p.y - 0.1;
    if (ny > 0.2) e = Math.min(e, room2 / ny);
    return e;
  };
  const size = (r0, r1, skew = 2.0) => r0 * Math.pow(r1 / r0, Math.pow(U(), skew));
  const faceAt = (x, y, z, ox, oz, from = 3, to = -3) => {
    let t = from;
    if (glook(envS, x + ox * t, z + oz * t) > y) return NaN;
    for (; t > to; t -= 0.25)
      if (glook(envS, x + ox * t, z + oz * t) > y) {
        let a = t,
          b = t + 0.25;
        for (let i = 0; i < 4; i++) {
          const m = (a + b) / 2;
          if (glook(envS, x + ox * m, z + oz * m) > y) a = m;
          else b = m;
        }
        return a;
      }
    return NaN;
  };
  const bound = (x, y, z, ox, oz, t, lim = 1.1) => {
    for (let i = 0; i < 8 && outM(x + ox * t, y, z + oz * t) > lim; i++) t -= 0.15;
    return t;
  };
  const lineage = (s, front, tag = U()) => ({
    s,
    front,
    tag,
    members: [],
    ledgy: U() < s.ledge,
    tu: s.dip * 0.6 + R(-0.1, 0.1),
    tv: s.roll * 0.6 + R(-0.1, 0.1),
    tall: R(0.8, 1.25),
    shelvy: (0.4 + 0.7 * s.mixw[0]) * (U() < 0.6 ? R(1.0, 2.2) : R(0.2, 0.6)),
    vig: R(0.3, 1.5),
  });
  const lineages = [];
  const remember = (Ln, m) => {
    Ln.members.push(m);
    return m;
  };
  const habit = (Ln, o) => {
    const ledgy = U() < 0.8 ? Ln.ledgy : !Ln.ledgy;
    return Object.assign(
      {
        ol: ledgy && U() < 0.45 ? broken() : lobed(),
        dome: ledgy ? R(0.1, 0.4) : R(0.4, 0.8),
        bevel: ledgy ? R(0.12, 0.25) : R(0.3, 0.5),
        tu: Ln.tu + R(-0.07, 0.07),
        tv: Ln.tv + R(-0.07, 0.07),
        tag: Ln.tag,
      },
      o,
    );
  };
  counts.faces = rockFaces({ seed, site, envS, face, put, spurAt, allowed });
  const faceCuts = takeFaces();
  const pads = paveTables({ seed, site, envS, face, grooveS, put, spurAt, allowed });
  counts.pads = pads.length;
  for (let i = 0; i < pads.length; i += 2) {
    const [x, y, z, r] = pads[i],
      Ln = lineage(spurAt(x, z), R(-0.1, 0.3));
    remember(Ln, { x: x + R(-0.5, 0.5) * r, y, z: z + R(-0.5, 0.5) * r, r: r * 0.7, nx: 0, ny: 1, nz: 0 });
    lineages.push(Ln);
  }
  const stacks = [];
  const stack = (x, z, ox, oz, w, s, front, y0, y1) => {
    const Ln = lineage(s, front),
      yaw = Math.atan2(oz, ox);
    const lean = R(-0.25, 0.25),
      wander = R(-0.3, 0.3),
      thick = R(0.7, 1.5);
    let y = y0,
      lat = 0,
      prev = NaN,
      n = 0,
      shift = 0;
    while (y < y1 - 0.25) {
      let th = clamp(size(0.7, 2.4, 1.3) * thick * (0.6 + 0.4 * w), 0.6, 2.6);
      const last = y + th > y1 - 0.35;
      if (last) th = Math.max(0.4, y1 - y);
      const ym = y + th * 0.6,
        px = x - oz * lat,
        pz = z + ox * lat;
      let t = faceAt(px, ym, pz, ox, oz);
      if (t !== t) {
        if (n) break;
        y += 0.5;
        continue;
      }
      const roll = U(),
        lip = n > 0 && th > 0.6 && roll < 0.45 * (0.4 + s.ledge);
      shift = clamp(shift * 0.5 + (lip ? R(0.25, 0.55) : roll > 0.8 ? -R(0.2, 0.45) : R(-0.1, 0.1)), -0.5, 0.55);
      let f = t + front + shift + lean * ((ym - y0) / Math.max(1, y1 - y0) - 0.5);
      if (prev === prev) f = clamp(f, prev - 1.0, prev + 0.6);
      f = bound(px, ym, pz, ox, oz, f);
      const ru = clamp(w * R(0.9, 1.2), 0.8, 2.0),
        rv = w * R(0.95, 1.4);
      const cx = px + ox * (f - ru),
        cz = pz + oz * (f - ru);
      const H = th * (last ? 0.55 : 0.4),
        D = th - H + (lip ? 0.1 : 0.45) + (n ? 0 : 0.6),
        cy = y + th - H;
      if (!allowed(cx, cy + H, cz, rv * 0.5)) break;
      const o = habit(Ln, {
        taper: lip ? R(0.4, 0.6) : R(-0.1, 0.1),
        lean: lip ? R(0.25, 0.5) : R(0.1, 0.3),
        relief: 0.1,
        cement: lip ? 0.2 : 0.5,
        stage: 0,
      });
      if (lip) {
        o.dome = Math.min(o.dome, 0.35);
        o.bevel = Math.min(o.bevel, 0.25);
      }
      put(MASS, cx, cy, cz, ru, rv, yaw + R(-0.35, 0.35), H, D, cutOpt(o, 0.25));
      if (U() < 0.6) {
        const sd = U() < 0.5 ? -1 : 1,
          lr = rv * R(0.4, 0.75),
          off = sd * rv * R(0.5, 0.9);
        const qx = px - oz * off,
          qz = pz + ox * off,
          qy = cy - th * R(0, 0.5);
        const t2 = faceAt(qx, qy, qz, ox, oz, 3, -3);
        if (t2 === t2) {
          const f2 = bound(qx, qy, qz, ox, oz, Math.min(t2 + front + shift, f) - R(0.1, 0.5));
          put(
            MASS,
            qx + ox * (f2 - lr),
            qy,
            qz + oz * (f2 - lr),
            lr,
            lr,
            yaw,
            H * 0.9,
            D,
            habit(Ln, { taper: 0.05, lean: 0.3, cement: 0.5, stage: 0 }),
          );
        }
      }
      remember(Ln, { x: px + ox * f, y: cy, z: pz + oz * f, r: rv, nx: ox, ny: 0.25, nz: oz, lip });
      prev = f;
      n++;
      y += th;
      lat += wander * th + R(-0.2, 0.2);
    }
    if (!n) return null;
    const M = Ln.members[n - 1];
    M.ny = 0.6;
    lineages.push(Ln);
    counts.buttress++;
    return Ln;
  };
  {
    const cand = [];
    for (let k = 0; k < N; k++) {
      if (rise[k] < 1.0 || knoll[k] > 0.2 || grooveS[k] > 0.5) continue;
      if (U() > 0.25) continue;
      const x = gx(k % GNX),
        z = gz((k / GNX) | 0),
        [a, b] = slopeOf(broad, x, z, 1.2),
        g = Math.hypot(a, b);
      if (g > 0.6) cand.push([x, z, -a / g, -b / g, U()]);
    }
    cand.sort((p, q) => p[4] - q[4]);
    for (const [x, z, ox, oz] of cand) {
      const s = spurAt(x, z),
        w = clamp(size(0.9, 2.8, 1.4) * (0.7 + 0.2 * s.half), 0.9, 2.8);
      if (stacks.some((o) => Math.hypot(o.x - x, o.z - z) < (o.w + w) * 1.5)) continue;
      if (seatGap(x, z) < 1.5) continue;
      const fl = Math.max(glook(sand, x, z), glook(envS, x + ox * 2.5, z + oz * 2.5)) - 0.2;
      const crest = glook(envS, x - ox * 2.2, z - oz * 2.2);
      if (crest - fl < 1.6) continue;
      const span = Math.min(crest - fl, R(2.0, 5.5) * (0.6 + 0.4 * w));
      const y0 = fl + (crest - fl - span) * (U() < 0.5 ? 0 : U());
      const front = R(-0.3, 0.25);
      const Ln = stack(x, z, ox, oz, w, s, front, y0, y0 + span + R(-0.3, 0.3));
      if (Ln) stacks.push({ x, z, w, ox, oz, Ln });
    }
  }
  for (const m of ancientMasses({ seed, site, envS, put, lineage, spurAt, allowed })) {
    lineages.push(m.Ln);
    counts.ancient = (counts.ancient || 0) + 1;
  }
  for (const s of spurs) {
    const sp0 = s.spine;
    for (let i = (U() * 3) | 0; i < sp0.length; i += 3 + ((U() * 4) | 0)) {
      const [x, z] = sp0[i],
        k = gidx(x, z);
      if (rise[k] < 1.2 || seatGap(x, z) < 2 || U() < 0.6) continue;
      const [a, b] = slopeOf(broad, x, z, 1.2);
      if (Math.hypot(a, b) > 0.9) continue;
      const r = clamp(s.half * R(0.6, 1.1), 1.0, 2.6),
        Ln = lineage(s, R(-0.3, 0.15));
      const H = Math.min(r * R(0.35, 0.6), 1.3);
      const topY = Math.min(envS[k] + Ln.front + 0.2, macro[k] + 1.0, ceil[k] - 0.15);
      const low = Math.min(glook(envS, x + r, z), glook(envS, x - r, z), glook(envS, x, z + r), glook(envS, x, z - r));
      if (low < topY - H - 1.0) continue;
      const q = sp0[Math.min(sp0.length - 1, i + 1)],
        p = sp0[Math.max(0, i - 1)],
        yaw = Math.atan2(q[1] - p[1], q[0] - p[0]);
      put(
        MASS,
        x,
        topY - H,
        z,
        r * 1.3,
        r * 0.9,
        yaw + R(-0.3, 0.3),
        H,
        Math.min(r + 1.0, 2.6),
        cutOpt(
          habit(Ln, {
            taper: R(-0.15, 0.15),
            relief: r * 0.08,
            cement: 0.45,
            stage: 0,
            tu: clamp(a * Math.cos(yaw) + b * Math.sin(yaw), -0.4, 0.4) * 0.6,
          }),
          0.3,
        ),
      );
      remember(Ln, { x, y: topY, z, r, nx: 0, ny: 1, nz: 0 });
      for (let c = 0; c < 2; c++) {
        const t = yaw + (c ? Math.PI : 0) + R(-0.9, 0.9),
          lr = r * R(0.4, 0.7),
          lx = x + Math.cos(t) * r,
          lz = z + Math.sin(t) * r;
        const ly = Math.min(topY - R(0.1, 0.6), glook(macro, lx, lz) + 0.9);
        if (!allowed(lx, ly, lz, lr)) continue;
        put(
          MASS,
          lx,
          ly - lr * 0.5,
          lz,
          lr,
          lr * 0.9,
          t,
          lr * 0.5,
          lr + 0.8,
          habit(Ln, { taper: 0.0, cement: 0.45, stage: 0 }),
        );
        remember(Ln, { x: lx, y: ly, z: lz, r: lr, nx: Math.cos(t) * 0.5, ny: 0.85, nz: Math.sin(t) * 0.5 });
      }
      lineages.push(Ln);
      counts.crown++;
    }
  }
  const seats = [],
    knolls = [];
  for (const a of anchors) {
    const r = a.r + 0.45,
      tag = U(),
      up = Math.atan2(a.uz, a.ux),
      from = B.length;
    put(MASS, a.x + a.ux * 0.1, a.h - 0.45, a.z + a.uz * 0.1, r * 1.3, r * 1.2, up, 0.5, 2.0, {
      ol: lobed(),
      dome: 0.7,
      taper: -0.35,
      bevel: 0.5,
      cement: 0.4,
      tag,
      stage: 0,
    });
    for (let i = 0; i < 7; i++) {
      const t = up + (i / 7) * 6.283 + R(-0.35, 0.35),
        lr = R(0.5, 0.85),
        d = r * R(1.0, 1.5),
        upn = 0.5 + 0.5 * Math.cos(t - up);
      const x = a.x + Math.cos(t) * d,
        z = a.z + Math.sin(t) * d;
      const topY = Math.min(a.h - mix(0.75, 0.3, upn) - R(0, 0.5), glook(macro, x, z) + 0.3);
      put(MASS, x, topY - lr * 0.6, z, lr * 1.2, lr, t, lr * 0.6, 1.8, {
        ol: lobed(),
        dome: R(0.4, 0.85),
        taper: R(-0.25, 0.25),
        bevel: 0.4,
        cement: 0.3,
        tag,
        stage: 0,
      });
    }
    seats.push({ a, tag, from, to: B.length });
  }
  for (const b of L.BOMMIES || []) {
    if (b.rx >= 3.5) continue;
    const fl = glook(sand, b.x, b.z),
      hgt = glook(macro, b.x, b.z) - fl,
      Ln = lineage(fallback, 0.1);
    Ln.ledgy = false;
    put(MASS, b.x, fl + hgt * 0.45, b.z, b.rx * 0.72, b.rz * 0.72, 0, hgt * 0.35, hgt * 0.45 + 0.6, {
      ol: lobed(),
      dome: 0.8,
      taper: -0.1,
      bevel: 0.5,
      relief: 0.1,
      cement: 0.4,
      tag: Ln.tag,
      stage: 0,
    });
    for (let i = 0; i < 14; i++) {
      const t = i * 2.4 + R(-0.3, 0.3),
        f = R(0.5, 0.8),
        r = R(0.4, 0.75),
        ox = Math.cos(t),
        oz = Math.sin(t);
      const x = b.x + ox * b.rx * f,
        z = b.z + oz * b.rz * f,
        y = Math.max(fl + 0.5, glook(macro, x, z) - r * R(0.2, 0.7));
      if (!allowed(x, y + r * 0.6, z, r)) continue;
      put(
        MASS,
        x,
        y,
        z,
        r * 1.2,
        r,
        t,
        r * R(0.5, 0.75),
        r * 1.1,
        habit(Ln, {
          ol: lobed(),
          dome: R(0.6, 0.9),
          bevel: 0.5,
          taper: R(0.1, 0.4),
          lean: 0.3,
          cement: 0.22,
          stage: 0,
          tag: U() < 0.5 ? Ln.tag : U(),
        }),
      );
      remember(Ln, {
        x: x + ox * r * 0.7,
        y: y + r * 0.3,
        z: z + oz * r * 0.7,
        r,
        nx: ox * 0.7,
        ny: 0.7,
        nz: oz * 0.7,
      });
    }
    if (Ln.members.length) lineages.push(Ln);
    knolls.push({ b, tag: Ln.tag });
  }
  let occCell,
    occN = 0;
  const OW = 256,
    OH = 320,
    OO = 128,
    OZ = 160,
    occHead = new Int32Array(OW * OH).fill(-1),
    occUsed = [];
  let occP = new Float64Array(4 * 4096),
    occJ = new Int32Array(4096),
    occNext = new Int32Array(4096);
  const newGen = (c) => {
    for (const k of occUsed) occHead[k] = -1;
    occUsed.length = 0;
    occN = 0;
    occCell = c;
  };
  const crowded = (x, y, z, r, sp) => {
    const i = Math.floor(x / occCell),
      j = Math.floor(y / occCell),
      k = Math.floor(z / occCell),
      c0 = (k + OZ) * OW + i + OO;
    for (let c = -1; c <= 1; c++)
      for (let a = -1; a <= 1; a++)
        for (let m = occHead[c0 + c * OW + a]; m >= 0; m = occNext[m]) {
          const dj = occJ[m] - j;
          if (dj < -1 || dj > 1) continue;
          const o = m * 4,
            w = (r + occP[o + 3]) * sp;
          if ((occP[o] - x) ** 2 + (occP[o + 1] - y) ** 2 + (occP[o + 2] - z) ** 2 < w * w) return true;
        }
    return false;
  };
  const claim = (x, y, z, r) => {
    if (occN === occJ.length) {
      const P2 = new Float64Array(occP.length * 2),
        J2 = new Int32Array(occN * 2),
        N2 = new Int32Array(occN * 2);
      P2.set(occP);
      J2.set(occJ);
      N2.set(occNext);
      occP = P2;
      occJ = J2;
      occNext = N2;
    }
    const kk = (Math.floor(z / occCell) + OZ) * OW + Math.floor(x / occCell) + OO,
      m = occN++,
      o = m * 4;
    occP[o] = x;
    occP[o + 1] = y;
    occP[o + 2] = z;
    occP[o + 3] = r;
    occJ[m] = Math.floor(y / occCell);
    if (occHead[kk] < 0) occUsed.push(kk);
    occNext[m] = occHead[kk];
    occHead[kk] = m;
  };
  const head = (p, r, Ln, G) => {
    const [ox, oz] = outward(p),
      wall = 1 - sstep(0.4, 0.85, p.ny);
    let ax = p.nx,
      ay = p.ny * 0.6 + 0.4,
      az = p.nz;
    const al = Math.hypot(ax, ay, az);
    ax /= al;
    ay /= al;
    az /= al;
    const far = glook(dist, p.x, p.z) > 22,
      tall = U() < (far ? 0.6 : 0.12 * (1 - wall)),
      small = knoll[gidx(p.x, p.z)] > 0.3;
    const H = Math.min(1.6, r * (tall ? R(0.8, 1.15) : R(0.45, 0.8) * (1 - 0.15 * wall)) * Ln.tall),
      D = r * (tall ? R(1.2, 1.8) : R(0.7, 1.1));
    const ext = Math.hypot(Math.hypot(ax, az) * r, ay * H);
    const e = standOut(
      p,
      ax,
      ay,
      az,
      Ln.front * 0.6 + G.front + R(-G.jit, G.jit) + (far ? 0.5 : 0),
      r * G.lo * (small ? 0.7 : 1),
      r * (small ? 0.9 : 1.3),
      far ? 1.3 : small ? 0.45 : G.cap,
    );
    if (e < r * G.lo * (small ? 0.55 : 0.8)) return false;
    const x = p.x + ax * (e - ext),
      y = p.y + ay * (e - ext) - H * 0.25 * wall,
      z = p.z + az * (e - ext);
    if (!allowed(x, y + H, z, r)) return false;
    const along = wall > 0.3,
      yaw = along ? Math.atan2(oz, ox) + R(-0.5, 0.5) : R(0, 6.283);
    const o = habit(Ln, {
      taper: mix(R(0.05, 0.4), R(0.5, 0.8), wall) * (G.stage ? 1 : 0.4),
      lean: wall * R(0.15, 0.45),
      relief: r > 0.8 ? r * 0.09 : 0,
      cement: Math.min(G.cem, r * 0.5),
      stage: G.stage,
    });
    if (small) {
      o.ol = lobed();
      o.dome = Math.max(o.dome, 0.6);
      o.bevel = Math.max(o.bevel, 0.45);
      o.taper *= 0.6;
      o.cement = Math.min(0.2, r * 0.5);
    }
    put(
      MASS,
      x,
      y,
      z,
      r * (along ? R(0.95, 1.2) : R(1.0, 1.4)),
      r * (along ? R(0.9, 1.5) : R(0.7, 1.05)),
      yaw,
      H,
      D,
      cutOpt(o, small ? 0 : 0.25),
    );
    remember(Ln, { x: p.x + ax * e, y: p.y + ay * e, z: p.z + az * e, r, nx: ax, ny: ay, nz: az });
    counts.head++;
    return true;
  };
  const plate = (x, y, z, ox, oz, rr, Ln, G, extra = 0) => {
    const mh = minHalf(x, z);
    if (y < glook(sand, x, z) + 0.45 || rr < mh * 4.2) return false;
    const ru = rr * R(0.85, 1.15),
      rv = rr * R(0.9, 1.6);
    const H = Math.max(mh, rr * R(0.13, 0.22)),
      D = Math.max(mh * 2.1, rr * R(0.4, 0.65));
    const e = standOut(
      { x, y, z },
      ox,
      0,
      oz,
      Ln.front * 0.6 + G.front + 0.35 + extra + R(-0.1, 0.2),
      ru * 0.5,
      ru * 0.95,
      0.9,
    );
    if (e < ru * 0.42) return false;
    const cx = x + ox * (e - ru * 0.95),
      cz = z + oz * (e - ru * 0.95);
    if (!allowed(cx, y + H, cz, rr)) return false;
    if (outE(cx - ox * 0.3, y + 0.9, cz - oz * 0.3) > (rr > 0.85 ? 0.8 : 1.0)) return false;
    if (grown(cx - ox * ru * 0.6, y - D * 0.3, cz - oz * ru * 0.6) > 0.1) return false;
    put(
      SHELF,
      cx,
      y,
      cz,
      ru,
      rv,
      Math.atan2(oz, ox) + R(-0.45, 0.45),
      H,
      D,
      cutOpt(
        {
          ol: U() < 0.6 ? fanned() : U() < 0.5 ? broken() : lobed(),
          dome: R(-0.08, 0.12) * Math.min(1.2, rr),
          taper: R(0.45, 0.62),
          bevel: 0.08,
          relief: 0.04 * rr,
          tu: Ln.s.dip * 0.8 + R(-0.08, 0.08),
          tv: Ln.s.roll * 0.8 + R(-0.08, 0.08),
          cement: 0.1,
          tag: Ln.tag,
          stage: 1,
          rough: 0.55,
        },
        0.25,
      ),
    );
    return true;
  };
  const shelf = (p, r, Ln, G) => {
    const [ox, oz] = outward(p);
    const buds = U() < 0.4 ? 0 : 1 + ((U() * U() * 4) | 0);
    const climb = R(0.3, 1.0),
      side = U() < 0.5 ? -1 : 1;
    let y = p.y,
      lat = 0,
      rr = r,
      any = false;
    for (let i = 0; i <= buds; i++) {
      let x = p.x - oz * lat,
        z = p.z + ox * lat;
      const yy = y,
        cur = rr;
      y += 0.2 + climb * rr * R(0.6, 1.4);
      lat += side * rr * R(0.1, 1.1) + R(-0.3, 0.3) * rr;
      rr = Math.max(0.36, rr * R(0.65, 1.05));
      if (i) {
        const t = probe(x, yy, z, ox, 0, oz, 1.3, -1.5);
        if (t !== t) continue;
        x += ox * t;
        z += oz * t;
      }
      if (plate(x, yy, z, ox, oz, cur, Ln, G)) any = true;
    }
    if (any) counts.shelf++;
    return any;
  };
  const thicket = (p, r, Ln, G) => {
    const H = r * R(0.35, 0.55);
    const e = standOut(p, 0, 1, 0, Ln.front * 0.6 + G.front + R(-0.1, 0.2), H * 0.5, H * 1.1, G.cap);
    if (e < 0.1) return false;
    const x = p.x + p.nx * r * 0.2,
      y = p.y + e - H,
      z = p.z + p.nz * r * 0.2;
    if (!allowed(x, y + H, z, r)) return false;
    const [a, b] = slopeOf(broad, x, z, 0.8);
    put(THICKET, x, y, z, r * 1.25, r, 0, H, r + 0.2, {
      ol: lobed(),
      dome: 0.8,
      bevel: 0.5,
      taper: 0.1,
      tu: clamp(a * 0.6, -0.5, 0.5),
      tv: clamp(b * 0.6, -0.5, 0.5),
      cement: 0.15,
      tag: Ln.tag,
      stage: G.stage,
    });
    counts.thicket++;
    return true;
  };
  const sheet = (p, r, Ln, G) => {
    const th = Math.max(minHalf(p.x, p.z) * 0.8, Math.min(0.16, r * R(0.1, 0.18)));
    if (!allowed(p.x, p.y + th, p.z, r * 0.5) || outE(p.x, p.y, p.z) > 0.5) return false;
    put(SHEET, p.x, p.y, p.z, r * R(1, 1.5), r * R(0.7, 1.1), R(0, 6.283), r * 0.8, r * 0.8, {
      ol: lobed(),
      bevel: th,
      tag: U() < 0.5 ? Ln.tag : U(),
      stage: G.stage,
    });
    counts.sheet++;
    return true;
  };
  const settle = (p, r, Ln, G) => {
    const k = gidx(p.x, p.z),
      dc = dist[k],
      up = p.y - sand[k];
    if (up < -0.1 || dc > G.reach) return false;
    if (U() < G.avoid * grooveS[k]) return false;
    r = Math.min(r * mix(1, Ln.s.scale, 0.5), 0.7 + 0.45 * Math.max(0, up) + (G.stage === 0 ? 0.4 : 0));
    if (dc > 24) r = Math.max(r * 1.25, 0.65);
    const small = knoll[k] > 0.3;
    if (small) r = Math.min(r, 0.75);
    if (crowded(p.x, p.y, p.z, r, G.space)) return false;
    let ok;
    if (small) ok = head(p, r, Ln, G);
    else {
      const wall = 1 - sstep(0.5, 0.9, p.ny),
        w = Ln.s.mixw;
      if (U() < 0.6 * (1 - wall) * (r > 0.6 ? 1 : 0.6)) return false;
      const wS = r > 1.5 || r < 0.4 ? 0 : Ln.shelvy * (0.03 + 0.6 * wall);
      const wH = w[1];
      const wT = r > 0.4 && r < 1.4 ? w[2] * 0.25 * (1 - wall) : 0;
      const wE = r > 0.5 && r < 1.5 && dc < 26 ? w[3] * 0.15 : 0;
      let pick = U() * (wS + wH + wT + wE);
      if ((pick -= wS) < 0) ok = shelf(p, Math.min(1.35, 0.5 + 0.18 * up, r * 1.3), Ln, G) || head(p, r, Ln, G);
      else if ((pick -= wH) < 0) ok = head(p, r, Ln, G);
      else if ((pick -= wT) < 0) ok = thicket(p, r * 1.2, Ln, G);
      else ok = sheet(p, r, Ln, G);
    }
    if (ok) claim(p.x, p.y, p.z, r);
    return ok;
  };
  const faceN = (x, z) => {
    const [a, b] = slopeOf(face, x, z, 1.0),
      l = Math.hypot(a, 0.7, b);
    return [-a / l, 0.7 / l, -b / l];
  };
  const land = (x, y, z, nx, ny, nz, from = 1.6) => {
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const t = probe(x, y, z, nx, ny, nz, from, -1.4);
    if (t !== t) return null;
    const px = x + nx * t,
      py = y + ny * t,
      pz = z + nz * t,
      [fx, fy, fz] = faceN(px, pz);
    return { x: px, y: py, z: pz, nx: fx, ny: fy, nz: fz };
  };
  const bud = (Ln, G) => {
    const M = Ln.members[(U() * Ln.members.length) | 0];
    const [dx, dy, dz] = rng.onSphere(),
      spreadR = M.r * R(0.5, 1.2);
    const p = land(
      M.x + dx * spreadR,
      M.y + (dy * 0.7 + 0.2) * spreadR,
      M.z + dz * spreadR,
      M.nx + dx * 0.4,
      M.ny + dy * 0.3 + 0.1,
      M.nz + dz * 0.4,
    );
    if (!p) return false;
    return settle(p, clamp(M.r * R(G.q0, G.q1), G.r0, G.r1), Ln, G);
  };
  for (const G of GENS) {
    if (G.fillIn) consolidate(bed, solidS, grooveS);
    const sites = exposed(bed, sand, (k) => rise[k] > -0.3 && dist[k] < G.reach + 2, G.fill > 0),
      ns = sites.length / 7;
    if (!ns) continue;
    const rm = Math.sqrt(G.r0 * G.r1);
    newGen(G.r1 * 1.3);
    const area = ns * GSTEP * GSTEP,
      unit = area / (Math.PI * rm * rm);
    const live = lineages.filter((Ln) => dist[gidx(Ln.members[0].x, Ln.members[0].z)] < G.reach);
    if (live.length)
      for (let t = 0; t < G.buds * unit; t++) {
        const Ln = live[(U() * live.length) | 0];
        if (U() < Ln.vig * Ln.s.vigour) bud(Ln, G);
      }
    for (let t = 0; t < G.cover * unit; t++) {
      let q = ((U() * ns) | 0) * 7;
      if (U() < G.fill) {
        const q2 = ((U() * ns) | 0) * 7;
        if (sites[q2 + 6] > sites[q + 6]) q = q2;
      }
      if (sites[q + 4] < -0.2) continue;
      const k = gidx(sites[q], sites[q + 2]),
        s = sp(owner[k]);
      if (dist[k] > 24 && U() < (dist[k] > 40 ? 0.7 : 0.25)) continue;
      if (
        G.stage &&
        U() > 0.3 + s.vigour * (0.9 + noise.noise3(sites[q] * 0.3, sites[q + 1] * 0.3, sites[q + 2] * 0.3))
      )
        continue;
      const p = land(
        sites[q] + R(-0.2, 0.2),
        sites[q + 1] + R(-0.2, 0.2),
        sites[q + 2] + R(-0.2, 0.2),
        sites[q + 3],
        sites[q + 4],
        sites[q + 5],
      );
      if (!p) continue;
      const Ln = lineage(s, R(-0.25, 0.25));
      if (settle(p, size(G.r0, G.r1), Ln, G) && Ln.members.length && !G.stage) lineages.push(Ln);
    }
  }
  {
    const G = { ...GENS[1], avoid: 0.6, space: 0.7, lo: 0.6, cap: 0.85, cem: 0.12 };
    newGen(1.6);
    for (let k = 0; k < N; k++) {
      if (dist[k] > 26 || rise[k] < 0.4 || U() > 0.12 || knoll[k] > 0.3) continue;
      const x = gx(k % GNX) + R(-0.2, 0.2),
        z = gz((k / GNX) | 0) + R(-0.2, 0.2),
        [a, b] = slopeOf(face, x, z, 1.0),
        g = Math.hypot(a, b);
      if (g < 0.6) continue;
      const ox = -a / g,
        oz = -b / g,
        y = Math.max(sand[k] + 0.6, envS[k] + R(-1.0, 1.2));
      const t = probe(x, y, z, ox, 0, oz, 2.2, -2.0);
      if (t !== t) continue;
      const p = { x: x + ox * t, y, z: z + oz * t, nx: ox * 0.92, ny: 0.39, nz: oz * 0.92 };
      const side = (l, h) => grown(p.x - oz * l + ox * 0.3, y + h, p.z + ox * l + oz * 0.3);
      const s1 = side(0.7, 0),
        s2 = side(-0.7, 0),
        s3 = side(0, 0.6),
        s4 = side(0, -0.6);
      if (Math.min(s1, s2, s3, s4) < 0.0 && U() < 0.7) continue;
      const Ln = lineage(sp(owner[k]), R(-0.2, 0.3));
      Ln.ledgy = U() < 0.7;
      Ln.shelvy *= 0.5;
      settle(p, size(0.45, 1.1, 1.2), Ln, G);
    }
  }
  const crevice = (x, y, z, ox, oz, len, vert) => {
    const k = gidx(x, z);
    if (dist[k] > 26 || room[k] < 1.0 || seatGap(x, z) < 1.4 || y < sand[k] + 0.7) return;
    const at = land(x, y, z, ox, 0, oz, 1.8);
    if (!at) return;
    const w = Math.max(minHalf(x, z) * 1.3, len * R(0.15, 0.27)),
      yaw = Math.atan2(oz, ox);
    if (vert)
      put(FISSURE, at.x, at.y, at.z, len * 0.6, w, yaw + R(-0.3, 0.3), len, len, {
        ol: broken(),
        tv: R(-0.6, 0.6),
        stage: 2,
      });
    else
      put(FISSURE, at.x, at.y, at.z, len * 0.6, len * 1.3, yaw, w, w, {
        ol: broken(),
        tu: R(-0.2, 0.2),
        tv: R(-0.3, 0.3),
        stage: 2,
      });
    counts.fissure++;
  };
  for (const st of stacks) {
    const M = st.Ln.members;
    if (U() < 0.6) {
      const m = M[(U() * M.length) | 0],
        sd = U() < 0.5 ? 1 : -1;
      crevice(
        m.x - st.oz * m.r * sd,
        m.y,
        m.z + st.ox * m.r * sd,
        st.ox,
        st.oz,
        clamp(m.r * R(0.6, 1.1), 0.5, 1.4),
        true,
      );
    }
    for (const m of M)
      if (m.lip && U() < 0.25) crevice(m.x, m.y - 0.45, m.z, st.ox, st.oz, clamp(m.r * R(0.5, 0.9), 0.5, 1.2), false);
  }
  for (const [x, y, z, ox, oz, len] of faceCuts) {
    crevice(x, y, z, ox, oz, len, false);
    const sd = U() < 0.5 ? 1.3 : -1.3;
    crevice(x - oz * sd, y + 0.8, z + ox * sd, ox, oz, 1.1, true);
  }
  for (let k = 0; k < N; k++) {
    if (grooveS[k] < 0.6 || dist[k] > 24 || U() > 0.07) continue;
    const x = gx(k % GNX),
      z = gz((k / GNX) | 0),
      [a, b] = slopeOf(face, x, z, 1.0),
      g = Math.hypot(a, b);
    if (g > 0.6) crevice(x, envS[k] - R(0, 0.8), z, -a / g, -b / g, R(0.6, 1.3), U() < 0.6);
  }
  const top = new Float32Array(N);
  for (let j = 0; j < GNZ; j++) for (let i = 0; i < GNX; i++) top[j * GNX + i] = bedTop(bed, gx(i), gz(j));
  const { apron, run, load } = talus(top, sand, grooveS, noise, seatGap);
  const clast = (x, y, z, r, worn) => {
    const tag = 2 + sat(worn) * 0.99,
      kind = U(),
      yaw = R(0, 6.28);
    const o = {
      ol: broken(),
      ol2: broken(),
      tu: R(-0.4, 0.4),
      tv: R(-0.4, 0.4),
      tag,
      stage: 3,
      cement: 0.04,
      rough: 0.6,
    };
    if (kind < 0.35)
      put(CLAST, x, y, z, r * 1.4, r * R(0.7, 1.1), yaw, Math.max(0.07, r * 0.25), Math.max(0.08, r * 0.3), {
        ...o,
        dome: 0.2,
        bevel: 0.2,
        taper: 0.2,
      });
    else
      put(
        CLAST,
        x,
        y,
        z,
        r * R(1, 1.35),
        r * R(0.7, 1),
        yaw,
        r * R(0.5, 0.8),
        r * 0.7,
        cutOpt({ ...o, ol: kind < 0.8 ? broken() : lobed(), dome: R(0.15, 0.5), bevel: 0.25, taper: 0.2 }, 0.9),
      );
    counts.clast++;
  };
  for (let k = 0; k < N; k++) {
    if (run[k] <= 0.1 || run[k] > 5.5) continue;
    if (heldSand(gx(k % GNX), gz((k / GNX) | 0)) > 0.5) continue;
    const ap0 = apron[k];
    if (ap0 < -0.6) continue;
    const near = sat((ap0 + 0.6) / 1.5),
      dc = dist[k];
    const i = k % GNX,
      j = (k / GNX) | 0;
    const heap = sstep(-0.35, 0.35, noise.noise3(gx(i) * 0.5, 17.3, gz(j) * 0.5));
    let n = (0.1 + 0.7 * near) * (0.15 + 1.4 * heap) * (0.6 + 0.6 * load[k]) * (dc > 22 ? 0.15 : 1);
    while (n > 0) {
      if (U() > n) break;
      n -= 1;
      const x = gx(i) + R(-0.2, 0.2),
        z = gz(j) + R(-0.2, 0.2);
      if (seatGap(x, z) < 0.8) continue;
      const r = Math.max(dc > 12 ? 0.19 : 0.13, (0.13 + 0.3 * near) * (0.65 + 0.9 * U() ** 1.7));
      const ap = glook(apron, x, z);
      clast(x, glook(sand, x, z) + Math.max(ap, 0.22 * near + 0.06) + r * R(0.1, 0.45), z, r, 1 - near + R(-0.3, 0.3));
    }
  }
  for (let k = 0; k < N; k++) {
    const h = heldSand(gx(k % GNX), gz((k / GNX) | 0));
    if (h > 0) apron[k] = Math.max(-1.2, apron[k] - 1.2 * h);
  }
  spills(seed, top, sand, dist, seatGap, (x, z, r, near) => {
    const ap = Math.max(0, glook(apron, x, z));
    clast(x, glook(sand, x, z) + ap + r * (r > 0.45 ? 0.05 : R(0.05, 0.3)), z, r, 1 - near + R(-0.3, 0.3));
  });
  const used = new Uint8Array(N);
  let sillLn = null,
    lx = 1e9,
    lz = 0;
  for (const [x, z, r, H, yaw] of sills(seed, top, sand, dist, seatGap)) {
    if (!sillLn || Math.hypot(x - lx, z - lz) > 5) sillLn = lineage(spurAt(x, z), 0);
    lx = x;
    lz = z;
    const fl = glook(sand, x, z);
    put(
      MASS,
      x,
      fl + H * 0.4,
      z,
      r * 1.4,
      r,
      yaw,
      H * 0.6,
      H * 0.4 + 0.8,
      habit(sillLn, { taper: -0.1, relief: 0.1, cement: 0.35, stage: 1, tu: 0, tv: 0 }),
    );
    const [ux, uz] = rng.inDisc(),
      lr = r * R(0.3, 0.5);
    if (U() < 0.7)
      put(
        MASS,
        x + ux * r * 0.6,
        fl + H * 0.85,
        z + uz * r * 0.6,
        lr * 1.2,
        lr,
        R(0, 6),
        lr * 0.6,
        lr,
        habit(sillLn, { taper: 0.2, cement: 0.2, stage: 1 }),
      );
    for (let c = 0; c < 3; c++) {
      const a2 = R(0, 6.28),
        d = r * R(1.1, 1.8);
      clast(x + Math.cos(a2) * d, fl + 0.1, z + Math.sin(a2) * d, R(0.15, 0.32), U() * 0.8);
    }
    for (let b = -6; b <= 6; b++) for (let a = -6; a <= 6; a++) used[gidx(x + a * GSTEP, z + b * GSTEP)] = 1;
  }
  for (let k = 0; k < N; k++) if (used[k]) top[k] = Math.max(top[k], bedTop(bed, gx(k % GNX), gz((k / GNX) | 0)));
  const spreadOut = lateGrowth({
    seed,
    noise,
    B,
    O,
    site,
    envS,
    RE,
    face,
    top,
    apron,
    used,
    counts,
    seats,
    knolls,
    outM,
    bed,
    consolidate: (nb, only) => consolidate(nb, solidS, grooveS, only),
  });
  const outer = outerGrowth({
    seed,
    B,
    O,
    site,
    face,
    top,
    groove: grooveS,
    owner,
    seam,
    counts,
    outM,
    bed,
    spreadOut,
  });
  const finishHab = reshapeSlope({
    seed,
    noise,
    B,
    O,
    site,
    envS,
    RE,
    RM,
    top,
    apron,
    used,
    gully: shade,
    grooveS,
    owner,
    seam,
    counts,
    bed,
  });
  const chunks = [];
  for (let j = 0; j < NCZ; j++)
    for (let i = 0; i < NCX; i++) {
      const x0 = REGION.minX + i * CHUNK,
        z0 = REGION.minZ + j * CHUNK,
        cx = x0 + CHUNK / 2,
        cz = z0 + CHUNK / 2;
      const dc = glook(dist, cx, cz),
        vis = site.inView(cx, cz, 3.5);
      let level =
        vis && dc < 12.5
          ? 0
          : (vis && dc < 27) ||
              dc < 12 ||
              (vis &&
                dc < 42 &&
                glook(dist, cx, cz) > 27 &&
                glook(rise, cx, cz) > 4.5 &&
                Math.abs(cx - L.channelCenter(cz)) < 14)
            ? 1
            : 2;
      if (anchors.some((a) => Math.abs(a.x - cx) < 3.4 && Math.abs(a.z - cz) < 3.4)) level = 0;
      let any = false;
      for (let v = -3; v <= 15 && !any; v++)
        for (let u = -3; u <= 15; u++) {
          const k = clamp(j * 12 + v, 0, GNZ - 1) * GNX + clamp(i * 12 + u, 0, GNX - 1);
          if (rise[k] > 0.2 || apron[k] > -0.3 || used[k]) {
            any = true;
            break;
          }
        }
      chunks.push({ id: chunks.length, i, j, x0, z0, level, empty: !any, dc });
    }
  const nbOf = (c) =>
    [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].map(([a, b]) =>
      c.i + a >= 0 && c.i + a < NCX && c.j + b >= 0 && c.j + b < NCZ ? chunks[(c.j + b) * NCX + c.i + a] : null,
    );
  for (let it = 0; it < 2; it++)
    for (const c of chunks) for (const n of nbOf(c)) if (n && !n.empty && c.level > n.level + 1) c.level = n.level + 1;
  for (const c of chunks) {
    const cx = c.x0 + CHUNK / 2,
      cz = c.z0 + CHUNK / 2;
    c.slevel = c.level;
    if (c.level === 2 && cz > -44 && cz < 24 && cx > -13 && cx < 18) c.level = 1;
  }
  for (const c of chunks) {
    c.cell = CELL0 * 2 ** c.level;
    c.N = Math.round(CHUNK / c.cell);
    c.nb = nbOf(c).map((n) => (n && !n.empty ? n.level : -1));
  }
  const topS = maxOf(top, sand),
    keepH = new Float32Array(N),
    edgeH = new Float32Array(N);
  for (let j = 0; j < GNZ; j++)
    for (let i = 0; i < GNX; i++) {
      const k = j * GNX + i;
      keepH[k] = (1 - knoll[k]) * sstep(0.5, 2, seatGap(gx(i), gz(j)));
      edgeH[k] = envS[k] - 0.15;
    }
  const hab = buildHabitat({ top: topS, sand, open: grooveS, owner, seam, spurs, seed, keep: keepH });
  finishHab(hab);
  return {
    hab,
    seed,
    macro,
    sand,
    broad,
    core: envS,
    edgeH,
    ceil,
    top: topS,
    gully: shade,
    tone: toneS,
    wear,
    apron,
    RE,
    RM,
    spreadOut,
    outer,
    anchors,
    O,
    B: new Float32Array(B),
    fill: bed.fill,
    chunks,
    counts,
  };
}

function envRow(
  j,
  sp,
  seatGap,
  rise,
  owner,
  other,
  seam,
  open,
  crown,
  macro,
  sand,
  dist,
  broad,
  room,
  knoll,
  N1,
  N2,
  N3,
  G1,
  G2,
  env,
  groove,
  tone,
  solid,
  wear,
  shade,
) {
  for (let i = 0; i < GNX; i++) {
    const k = j * GNX + i,
      x = gx(i),
      z = gz(j),
      r = rise[k];
    const s = sp(owner[k]),
      s2 = sp(other[k]);
    const n1 = N1[k],
      n2 = N2[k];
    const blend = 0.5 * (1 - sstep(0, 2.4, seam[k])) * (1 - open[k]);
    const gw = 0.9 + 0.5 * n1;
    const g = mix(0.12, 1, open[k]) * (1 - sstep(0.15, gw + 0.4, seam[k]));
    tone[k] = sat(s.tone + n1 * 0.15);
    solid[k] = s.solid;
    wear[k] = sat(0.5 + N3[k] * 1.3);
    if (r < -0.3) {
      env[k] = Math.min(macro[k], sand[k] - 1.5);
      continue;
    }
    const farK = sstep(20, 32, dist[k]);
    const body = sstep(0.2, 2.2, seam[k]);
    let off =
      -0.15 +
      0.2 * sstep(2.5, 6, r) +
      (mix(s.lift, s2.lift, blend) + crown[k] * body) * (1 + 1.2 * farK) +
      0.25 * open[k] * body +
      0.15 -
      (1.0 + 0.6 * farK) * g +
      n1 * (0.25 + 0.6 * farK) +
      n2 * (0.06 + 0.3 * farK);
    const a = (glook(broad, x + 0.8, z) - glook(broad, x - 0.8, z)) / (2 * 0.8),
      b = (glook(broad, x, z + 0.8) - glook(broad, x, z - 0.8)) / (2 * 0.8),
      steep = sstep(0.5, 1.3, Math.hypot(a, b));
    const ph = (macro[k] + off + n1 * 0.7) / s.bed + s.phase,
      fr = ph - Math.floor(ph);
    off += (sstep(0.4, 0.75, fr) - fr) * s.bed * 0.15 * s.ledge * steep;
    const hole = gapOf(G1[k], G2[k]) * sstep(0.8, 1.8, r) * (1 - steep * 0.6);
    off -= 0.7 * hole;
    off += mix(s.toe, s2.toe, blend) * (1 - sstep(0.8, 3.5, r)) * sstep(0.1, 0.9, r);
    off *= 0.25 + 0.75 * sstep(0.1, 1.8, room[k]);
    const sg = seatGap(x, z);
    off *= sstep(0.1, 1.6, sg);
    const keep = (1 - knoll[k]) * sstep(0.5, 2, sg);
    groove[k] =
      Math.max(hole * 0.9, mix(0.12, 1, open[k]) * (1 - sstep(0.4, gw + 0.6, seam[k]))) * sstep(0.5, 2.2, r) * keep;
    shade[k] = Math.max(hole, (1 - sstep(0.45, gw + 0.7, seam[k])) * mix(0.3, 1, open[k])) * sstep(0.3, 1.6, r) * keep;
    if (knoll[k] > 0)
      off = mix(
        off,
        -0.45 * sstep(0.1, 1.0, sg) * sstep(0.7, 2.2, r) +
          0.2 * (1 - sstep(0.8, 2.4, r)) * sstep(0.1, 0.8, r) +
          n2 * 0.3,
        knoll[k],
      );
    off = clamp(off, -1.15 - 0.25 * farK, 0.8 + 0.4 * farK);
    env[k] = mix(sand[k] - 1.5, macro[k] + off * sstep(-0.1, 0.7, r), sstep(0.0, 0.55, r));
  }
}

function maxOf(A, B) {
  const o = new Float32Array(A.length);
  for (let k = 0; k < A.length; k++) o[k] = Math.max(A[k], B[k]);
  return o;
}

function consolidate(bed, solid, groove, only = null) {
  const F = bed.F,
    y0 = bed.y0,
    HI = bed.hi;
  const avg = new Float32Array(F.length);
  const fill = new Int8Array(F.length).fill(127);
  const D8 = [1, -1, GNX, -GNX, 2, -2, 2 * GNX, -2 * GNX],
    ob = new Int32Array(8),
    os = new Int32Array(8);
  const touched = new Int32Array(F.length);
  let nt = 0;
  for (let j = 2; j < GNZ - 2; j++)
    for (let i = 2; i < GNX - 2; i++) {
      const k = j * GNX + i,
        base = k * VN;
      if (only !== null && !only[k]) continue;
      if (F[base] > 1.6) continue;
      const amt = (0.5 + 0.5 * solid[k]) * (1 - 0.6 * groove[k]),
        bias = mix(0.4, 0.05, amt);
      let same = true;
      for (let q = 0; q < 8; q++) {
        const kk = k + D8[q];
        os[q] = Math.round((y0[k] - y0[kk]) / GSTEP);
        ob[q] = kk * VN + os[q];
        if (os[q] < -2 || os[q] > 2) same = false;
      }
      const o0 = ob[0],
        o1 = ob[1],
        o2 = ob[2],
        o3 = ob[3],
        o4 = ob[4],
        o5 = ob[5],
        o6 = ob[6],
        o7 = ob[7];
      let roof = 0;
      for (let y = Math.min(VN - 3, HI[k]); y >= 2; y--) {
        const idx = base + y,
          d = F[idx];
        if (d < 0) roof = 1;
        if (d > 1.6) continue;
        if (d < -1.2) {
          fill[idx] = -60;
          continue;
        }
        let s = d * 2 + F[idx + 1] + F[idx - 1] + 0.5 * (F[idx + 2] + F[idx - 2]);
        if (same)
          s += F[o0 + y] + F[o1 + y] + F[o2 + y] + F[o3 + y] + 0.5 * (F[o4 + y] + F[o5 + y] + F[o6 + y] + F[o7 + y]);
        else
          for (let q = 0; q < 8; q++) {
            const yy = y + os[q];
            s += (q < 4 ? 1 : 0.5) * (yy < 0 ? -VMAX : yy >= VN ? VMAX : F[ob[q] + y]);
          }
        const e = s / 11 + bias + 0.08 - roof * 0.2 * amt;
        avg[idx] = e;
        fill[idx] = clamp(Math.round(e * 40), -127, 127);
        if (avg[idx] < d) touched[nt++] = idx;
      }
    }
  for (let t = 0; t < nt; t++) F[touched[t]] = avg[touched[t]];
  bed.fill = { F: fill, y0 };
}

function talus(top, sand, groove, noise, seatGap) {
  const N = GNX * GNZ,
    surf = new Float32Array(N).fill(-99),
    run = new Float32Array(N).fill(9),
    load = new Float32Array(N),
    fall = new Float32Array(N);
  const hi = blur(top, GNX, GNZ, 5, 1),
    FN = gridNoise(noise, 0.15, 23.1);
  for (let j = 0; j < GNZ; j++)
    for (let i = 0; i < GNX; i++) {
      const k = j * GNX + i,
        n = sstep(-0.35, 0.35, FN[k]);
      fall[k] = mix(0.62, 0.3, n) * GSTEP;
      if (top[k] - sand[k] > 0.8) {
        const l = sat((hi[k] - sand[k]) / 4 + groove[k] * 0.6);
        load[k] = l;
        run[k] = 0;
        surf[k] = sand[k] + 0.65 + 0.55 * l + 0.3 * n;
      }
    }
  const step = (k, q, c) => {
    const v = surf[q] - fall[k] * c;
    if (v > surf[k]) {
      surf[k] = v;
      load[k] = load[q];
    }
    if (run[q] + c * GSTEP < run[k]) run[k] = run[q] + c * GSTEP;
  };
  for (let it = 0; it < 2; it++) {
    for (let j = 1; j < GNZ - 1; j++)
      for (let i = 1; i < GNX - 1; i++) {
        const k = j * GNX + i;
        step(k, k - 1, 1);
        step(k, k - GNX, 1);
        step(k, k - GNX - 1, 1.414);
        step(k, k - GNX + 1, 1.414);
      }
    for (let j = GNZ - 2; j > 0; j--)
      for (let i = GNX - 2; i > 0; i--) {
        const k = j * GNX + i;
        step(k, k + 1, 1);
        step(k, k + GNX, 1);
        step(k, k + GNX + 1, 1.414);
        step(k, k + GNX - 1, 1.414);
      }
  }
  const apron = new Float32Array(N).fill(-1.2);
  for (let k = 0; k < N; k++) {
    if (run[k] > 6) continue;
    let h = surf[k] - sand[k];
    if (h > 0) h = h * (0.7 + 0.3 * sat(h / 1.1));
    apron[k] = Math.max(-1.2, h - 0.1 - (1 - sstep(0.3, 1.4, seatGap(gx(k % GNX), gz((k / GNX) | 0)))));
  }
  return { apron, run, load: blur(load, GNX, GNZ, 2, 1) };
}
