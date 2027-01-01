import { clamp, mix, sstep, sat, TAU, hash } from '../corals/util.js';
import { groundAt } from './ground.js';
import { body, setBeds } from './shape-field.js';
import { LANES } from './sites.js';
import { faceAt } from './great.js';

export const blob = (x, y, z, rx, up, rz, o = {}) => ({
  x,
  y,
  z,
  rx,
  up,
  down: o.down ?? up,
  rz,
  yaw: o.yaw || 0,
  sq: o.sq || 2.2,
  k: o.k ?? 0.6,
  cut: !!o.cut,
  tone: o.tone ?? 0.5,
  taper: o.taper || 0,
});

const STYLES = ['stepped', 'capped', 'cleft', 'cascade', 'buttressed'];

export function shape(s, rng) {
  const B = [],
    K = [],
    sea = s.sea ?? 0,
    top = Math.min(s.top - 1.0, sea - 2.4),
    H = Math.max(3, top - s.base);
  const tone = rng.range(0.3, 0.7),
    T = () => clamp(tone + rng.sym(0.2), 0.05, 0.95);
  const R = (a, b) => rng.range(a, b),
    rnd = rng.chance(0.5) ? 1 : -1,
    side = s.side ? (s.side < 0 ? -1 : 1) : rnd;
  const face = s.face ?? 0,
    far = sstep(26, 38, s.dist ?? 25),
    sx0 = s.x,
    sz0 = s.z,
    r0 = s.r;
  let across = face + side * (Math.PI / 2 + rng.sym(0.3));
  if (!s.len && s.kind !== 'great') {
    let best = 1e9,
      qx = 0,
      qz = 0;
    for (const L of LANES)
      for (let i = 0; i + 1 < L.pts.length; i++) {
        const A = L.pts[i],
          C = L.pts[i + 1],
          ex = C[0] - A[0],
          ez = C[2] - A[2],
          t = sat(((s.x - A[0]) * ex + (s.z - A[2]) * ez) / (ex * ex + ez * ez || 1));
        const px = A[0] + ex * t,
          pz = A[2] + ez * t,
          d = Math.hypot(s.x - px, s.z - pz) - L.r;
        if (d < best) {
          best = d;
          qx = s.x - px;
          qz = s.z - pz;
        }
      }
    const gap = s.r * 1.7 - best;
    if (gap > 0) {
      const l = Math.hypot(qx, qz) || 1,
        m = Math.min(gap, s.r * 0.5);
      s = { ...s, x: s.x + (qx / l) * m, z: s.z + (qz / l) * m };
      if (!s.side && gap > s.r * 0.3) across = Math.atan2(qz, qx) + rng.sym(0.4);
    }
  }
  const ax = Math.cos(across),
    az = Math.sin(across),
    fx = Math.cos(face),
    fz = Math.sin(face);
  const floor = (x, z) => Math.min(s.base, groundAt(x, z)) - 2.5;
  const bedH = R(2.2, 3.0);
  setBeds(s.seed, bedH);
  const add = (x, y, z, ru, rv, crown, keel, o) => {
    const b = body(x, y, z, ru, rv, crown, keel, { tone: T(), ol: rng.int(0, 15), ...o });
    B.push(b);
    return b;
  };
  const beds = (r) => ({ bed: bedH, bedA: clamp(r * 0.2, 0.5, 1.1) });
  const bev = mix(0.25, 0.15, far);
  const pier = (x, z, r, summit, o = {}) => {
    const crown = Math.min(o.crown ?? r * 0.35, (summit - s.base) * 0.4),
      y = summit - crown;
    return add(x, y, z, r, r * (o.asp ?? R(0.8, 0.95)), crown, y - floor(x + (o.lx || 0), z + (o.lz || 0)), {
      yaw: o.yaw ?? R(0, TAU),
      foot: 1.2,
      curve: 1.8,
      dome: 0.4,
      k: 0.4,
      bevel: bev,
      bottom: 0,
      ...beds(r),
      ...o,
    });
  };
  const storey = (x, z, r, summit, depth, o = {}) => {
    const crown = o.crown ?? Math.min(r * 0.3, depth * 0.3);
    return add(x, summit - crown, z, r, r * (o.asp ?? R(0.78, 0.95)), crown, depth, {
      yaw: o.yaw ?? across + rng.sym(0.4),
      foot: 1.1,
      dome: 0.35,
      k: 0.35,
      bevel: bev,
      bottom: 0.3,
      ...beds(r),
      ...o,
    });
  };
  const apron = (x, z, r, n = 4, lim = 1.6 * r0) => {
    const g = groundAt(x, z),
      ar = Math.min(r, lim / 1.75);
    add(x, g + ar * 0.1, z, ar, ar * 0.95, ar * 0.4, g - floor(x, z) + 2, {
      yaw: R(0, TAU),
      foot: 1.3,
      curve: 0.8,
      dome: 1,
      k: 0.8,
      bevel: 0.6,
      bottom: 0,
      tone: 0.3,
      irr: 0.6,
    });
    for (let i = 0; i < n; i++) {
      const a = R(0, TAU),
        q = clamp(r * 0.16 * Math.exp(rng.gauss() * 0.4), 0.6, 1.6),
        d = Math.max(0, Math.min(r * R(1.1, 1.4), lim - q * 1.5));
      const bx = x + Math.cos(a) * d,
        bz = z + Math.sin(a) * d,
        gy = groundAt(bx, bz);
      add(bx, gy + q * 0.15, bz, q * 1.15, q, q * 0.7, q + 2.5, {
        yaw: R(0, TAU),
        foot: 1.2,
        dome: 0.7,
        k: 0.4,
        bevel: 0.25,
        bottom: 0,
        tu: rng.sym(0.25),
        irr: 0.6,
      });
    }
  };
  const buttress = (x, z, r, a, summit, w = 0.45) => {
    const c = Math.cos(a),
      d = Math.sin(a);
    return pier(x + c * r * 0.75, z + d * r * 0.75, r * w * 1.3, summit, {
      yaw: a,
      asp: 0.55,
      foot: 1.3,
      curve: 1.3,
      lx: c * r * 0.3,
      lz: d * r * 0.3,
      dome: 0.5,
      crown: r * w * 0.6,
      k: 0.45,
    });
  };
  const shelf = (x, y, z, r, a, reach, depth) => {
    const c = Math.cos(a),
      d = Math.sin(a);
    return add(x + c * r * 0.7, y, z + d * r * 0.7, r * 0.35 + reach, (r * 0.35 + reach) * R(0.85, 1.1), 0.45, depth, {
      yaw: a,
      wedge: 0.8,
      k: 0.4,
      bevel: 0.22,
      dome: 0.2,
      tu: R(-0.08, 0.1),
    });
  };
  const cave = (x, y, z, r, a, w, hgt, deep) => {
    const c = Math.cos(a),
      d = Math.sin(a);
    add(x + c * r, y, z + d * r, deep, w * 1.2, hgt * 0.5, hgt * 0.45, {
      yaw: a,
      cut: true,
      dome: 0.7,
      foot: 1.1,
      k: 0.5,
      bevel: 0.5,
      bottom: 0.3,
      irr: 1.3,
      tv: rng.sym(0.3),
    });
  };
  const cleft = (x, z, r, a, y0, y1, depth, o = {}) =>
    K.push({
      t: 'cleft',
      x: x + Math.cos(a) * r,
      z: z + Math.sin(a) * r,
      a,
      y0,
      y1,
      depth,
      w: (o.w ?? R(0.9, 1.25)) * clamp(r0 / 4, 0.75, 1.1),
      slant: o.slant ?? rng.sym(0.12),
      open: o.open ?? true,
      ph: R(0, 30),
    });
  const sheer = (x, z, r, a, y0, lean = 0.03) =>
    K.push({ t: 'face', x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, a, y0, lean, span: r * 1.6, ph: R(0, 30) });
  const teeth = (x, z, r, y, n, dir = across) => {
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? (i / (n - 1)) * 2 - 1 : 0,
        a = dir + rng.sym(0.7),
        d = r * 0.6 * u + rng.sym(r * 0.15);
      const q = clamp(r * R(0.32, 0.5), 0.8, 2.8),
        up = (i === n >> 1 ? R(1.5, 2.3) : R(0.4, 1.5)) * (0.7 + 0.9 * far) * clamp(H / 14, 0.5, 1);
      storey(x + Math.cos(a) * d, z + Math.sin(a) * d, q, Math.min(sea - 1.3, s.top + 0.6, y + up), up + 3, {
        yaw: dir + rng.sym(0.5),
        crown: q * R(0.35, 0.7),
        dome: R(0.5, 0.9),
        foot: 1.35,
        curve: 1.2,
        asp: R(0.5, 0.8),
        bed: 0,
        bedA: 0,
        k: 0.25,
        bevel: 0.12,
        tu: rng.sym(0.45),
        tv: rng.sym(0.2),
        irr: 1.2,
      });
    }
  };
  const stack = (x, z, r, summit, n, prof, o = {}) => {
    const h = summit - s.base,
      drift = o.drift ?? r * 0.5,
      dx = o.dx ?? ax,
      dz = o.dz ?? az;
    let y = s.base,
      cx = x,
      cz = z;
    const cuts = o.cuts || [0];
    if (!o.cuts) {
      for (let i = 1; i < n; i++) cuts.push((i + rng.sym(0.22)) / n);
      cuts.push(1);
    }
    const list = [];
    let spin = across + Math.PI + rng.sym(0.6);
    for (let i = 0; i < n; i++) {
      const f0 = cuts[i],
        f1 = cuts[i + 1],
        rr = r * prof((f0 + f1) / 2) * R(0.95, 1.05),
        yt = s.base + f1 * h,
        th = (f1 - f0) * h;
      const t = i / Math.max(1, n - 1),
        wob = i ? r * R(0.03, 0.12) : 0,
        wa = R(0, TAU);
      cx = x + dx * drift * t + Math.cos(wa) * wob;
      cz = z + dz * drift * t + Math.sin(wa) * wob;
      const last = i === n - 1,
        crown = last ? (o.crown ?? rr * 0.4) : Math.min(0.8, rr * 0.2);
      const opt = {
        crown,
        dome: last ? (o.dome ?? 0.65) * mix(1, 0.8, far) : R(0.15, 0.3),
        lip: i && rng.chance(o.lips ?? 0.5) ? R(0.1, 0.18) : 0,
        tu: rng.sym(0.08),
        tv: rng.sym(0.06),
        ...(o.each ? o.each(i, n, rr) : {}),
      };
      const b =
        i === 0
          ? pier(cx, cz, rr, yt, { foot: 1.25, ...opt })
          : pier(cx, cz, rr, yt, { foot: 1.2, curve: 1.6, lx: (x - cx) * 0.7, lz: (z - cz) * 0.7, ...opt });
      const m = rr > 2.4 ? (o.lobes ?? (last ? 1 : 2)) : 0;
      spin += R(1.8, 2.8);
      for (let q = 0; q < m; q++) {
        const a = spin + q * 2.6 + rng.sym(0.4),
          lr = rr * [0.6, 0.48][q] * R(0.9, 1.1),
          d = rr * R(0.55, 0.7);
        const lx = cx + Math.cos(a) * d,
          lz = cz + Math.sin(a) * d,
          lt = yt + (last ? -R(1.2, 3) : R(-0.4, 0.25) * th);
        const lo = {
          crown: Math.min(0.7, lr * 0.25),
          dome: R(0.2, 0.45),
          lip: rng.chance(0.5) ? R(0.12, 0.2) : 0,
          yaw: a,
          asp: R(0.65, 0.85),
        };
        if (i === 0) pier(lx, lz, lr, lt, { foot: 1.25, ...lo });
        else
          storey(lx, lz, lr, lt, th * R(1.1, 1.5) + 1.5, {
            foot: R(0.8, 1.05),
            curve: 1.3,
            lx: -Math.cos(a) * lr * 0.7,
            lz: -Math.sin(a) * lr * 0.7,
            ...lo,
          });
      }
      list.push({ x: cx, z: cz, r: rr, y0: y, y1: yt, b });
      y = yt;
    }
    return list;
  };
  const at = (L, y) => L.find((q) => y <= q.y1) || L[L.length - 1];
  const shelves = (L, n, a0 = across + Math.PI, spread = 1.2) => {
    const h = L[L.length - 1].y1 - s.base;
    for (let i = 0; i < n; i++) {
      const y = s.base + h * mix(0.35, 0.85, (i + R(0.2, 0.8)) / n),
        q = at(L, y),
        big = i === n - 1;
      shelf(
        q.x,
        y,
        q.z,
        q.r,
        a0 + rng.sym(spread),
        q.r * (big ? R(0.5, 0.7) : R(0.3, 0.45)),
        big ? R(3, 4) : R(2, 2.8),
      );
    }
  };
  const brow = (q, a, reach, depth) => {
    const c = Math.cos(a),
      d = Math.sin(a),
      rr = q.r * 0.78;
    reach *= 0.8;
    storey(q.x + c * reach, q.z + d * reach, rr, q.y1 - R(0.8, 1.6), depth * 1.2, {
      yaw: a,
      asp: 0.85,
      foot: 0.62,
      curve: 1.6,
      crown: 1.2,
      dome: 0.6,
      lx: -c * reach * 1.2,
      lz: -d * reach * 1.2,
      k: 0.5,
      bottom: 0.4,
      late: true,
    });
  };
  const yaw = s.yaw || 0,
    ux = Math.cos(yaw),
    uz = Math.sin(yaw);
  const r = r0 * 1.22,
    n = clamp(Math.round(H / 5.5), 2, 4);
  const back = across + Math.PI,
    Y = (f) => s.base + H * f;
  if (s.kind === 'tower') {
    const style = STYLES.includes(s.style) ? s.style : STYLES[(s.id ?? hash(s.seed, 3)) % STYLES.length];
    apron(sx0, sz0, r, 5);
    if (style === 'stepped') {
      const L = stack(s.x - ax * r * 0.45, s.z - az * r * 0.45, r, top, 3, (f) => mix(1.45, 0.8, f), {
        drift: r * 0.85,
        cuts: [0, R(0.3, 0.38), R(0.62, 0.7), 1],
        crown: r * 0.3,
        dome: 0.65,
        lips: 0.4,
      });
      const q = L[2];
      sheer(q.x, q.z, q.r * 1.0, across - side * 0.35, Y(0.15), 0.04);
      brow(q, across - side * 0.2, q.r * 0.75, H * 0.3);
      buttress(L[0].x, L[0].z, L[0].r, face + side * 0.5, Y(0.4), 0.4);
      shelves(L, 2);
      cleft(q.x, q.z, q.r * 1.3, face - side * 0.35, Y(0.25), top + 2, q.r * 0.75);
      cleft(L[1].x, L[1].z, L[1].r * 1.3, back + side * 0.6, Y(0.25), L[1].y1 + 2, L[1].r * 0.8);
      teeth(q.x, q.z, q.r, top - 0.3, 3);
    } else if (style === 'capped') {
      const L = stack(s.x, s.z, r, Y(0.7), 2, (f) => mix(1.35, 0.85, f), { drift: r * 0.2, lips: 0.3 });
      const q = L[1],
        cx = q.x + ax * r * 0.3,
        cz = q.z + az * r * 0.3;
      pier(q.x, q.z, r * 0.72, Y(0.8), { foot: 1.3, dome: 0.3 });
      storey(cx, cz, r * 1.12, top - H * 0.08, H * 0.32, {
        foot: 0.58,
        curve: 1.3,
        crown: r * 0.4,
        dome: 0.7,
        tu: -0.12,
        lx: -ax * r * 0.35,
        lz: -az * r * 0.35,
        k: 0.6,
        bottom: 0.4,
        asp: 0.85,
      });
      storey(cx - ax * r * 0.3, cz - az * r * 0.3, r * 0.75, top, 5, {
        crown: r * 0.35,
        dome: 0.7,
        foot: 1.2,
        asp: 0.75,
      });
      storey(cx + ax * r * 0.45, cz + az * r * 0.45, r * 0.5, top - 1.3, 4, { crown: r * 0.25, dome: 0.7, foot: 1.2 });
      const a = across + side * R(1.2, 2);
      storey(cx + Math.cos(a) * r * 0.75, cz + Math.sin(a) * r * 0.75, r * 0.6, top - H * 0.14, H * 0.22, {
        foot: 0.6,
        crown: 0.8,
        dome: 0.45,
        yaw: a,
        lx: -Math.cos(a) * r * 0.4,
        lz: -Math.sin(a) * r * 0.4,
      });
      buttress(s.x, s.z, L[0].r, back + 0.4, Y(0.42), 0.45);
      buttress(s.x, s.z, L[0].r, face + side * 0.6, Y(0.3), 0.4);
      shelves(L, 1);
      cleft(cx, cz, r * 1.4, face + side * 0.15, Y(0.62), top + 2, r * 1.0);
      cleft(q.x, q.z, q.r * 1.3, face - side * 0.5, Y(0.2), Y(0.62), q.r * 0.8, { open: false });
      cave(q.x, Y(0.6), q.z, q.r, across, r * 0.5, 3.5, r * 0.4);
      teeth(cx - ax * r * 0.3, cz - az * r * 0.3, r * 0.8, top - 0.3, 3);
    } else if (style === 'cleft') {
      pier(s.x - ax * r * 0.15, s.z - az * r * 0.15, r * 1.45, Y(0.42), { yaw: across, asp: 0.78, dome: 0.4 });
      const L = stack(s.x + ax * r * 0.5, s.z + az * r * 0.5, r * 0.95, top, 3, (f) => mix(1.15, 0.74, f), {
        drift: r * 0.25,
        lobes: 1,
      });
      const M = stack(s.x - ax * r * 0.8, s.z - az * r * 0.8, r * 0.8, Y(R(0.68, 0.78)), 2, (f) => mix(1.15, 0.85, f), {
        drift: -r * 0.2,
        lobes: 1,
      });
      const mx = s.x - ax * r * 0.22,
        mz = s.z - az * r * 0.22;
      cleft(mx, mz, r * 1.6, across + Math.PI / 2, Y(0.36), top + 3, r * 3.4, { w: R(1.3, 1.5), slant: 0.05 });
      const q = L[2];
      brow(q, across, q.r * 0.6, H * 0.25);
      shelves(M, 1);
      shelves(L, 1, across, 0.6);
      teeth(q.x, q.z, q.r, top - 0.3, 3);
      teeth(M[1].x, M[1].z, M[1].r, M[1].y1 - 0.3, 2);
    } else if (style === 'cascade') {
      const L = stack(s.x - ax * r * 0.55, s.z - az * r * 0.55, r, top, 4, (f) => mix(1.5, 0.78, Math.pow(f, 0.85)), {
        drift: r * 0.95,
        crown: r * 0.3,
        dome: 0.6,
        lips: 0.7,
        lobes: 1,
        each: () => ({ asp: 0.8, yaw: across + rng.sym(0.2) }),
      });
      const q = L[3];
      sheer(q.x, q.z, q.r * 0.95, across, Y(0.12), 0.06);
      brow(q, across + side * 0.3, q.r * 0.7, H * 0.28);
      shelves(L, 3, back, 0.8);
      cleft(q.x, q.z, q.r * 1.4, face + side * 0.2, Y(0.3), top + 2, q.r * 0.9);
      cleft(L[1].x, L[1].z, L[1].r * 1.4, back - side * 0.5, Y(0.2), L[2].y1, L[1].r * 0.9);
      cave(q.x, Y(0.3), q.z, q.r, across, r * 0.45, 3.5, r * 0.4);
      teeth(q.x, q.z, q.r, top - 0.3, 3);
    } else {
      const L = stack(s.x, s.z, r, top, 2, (f) => mix(1.3, 0.88, f), {
        drift: r * 0.3,
        crown: r * 0.35,
        dome: 0.65,
        lobes: 1,
      });
      const a0 = face + side * R(0.5, 0.8),
        q = L[1];
      for (let i = 0; i < 4; i++)
        buttress(
          s.x,
          s.z,
          r * 1.1,
          a0 + i * 1.57 + rng.sym(0.2),
          Y([0.75, 0.5, 0.62, 0.42][i] * R(0.92, 1.08)),
          [0.55, 0.45, 0.5, 0.42][i],
        );
      for (let i = 0; i < 3; i++)
        cleft(q.x, q.z, r * 1.5, a0 + [-0.78, 0.78, 2.35][i], Y(R(0.2, 0.4)), top + 2, r * 0.95);
      brow(q, back, q.r * 0.65, H * 0.28);
      storey(q.x + ax * r * 0.25, q.z + az * r * 0.25, r * 0.55, top + 0.4, 3.5, { crown: r * 0.25, dome: 0.6 });
      teeth(q.x, q.z, q.r, top - 0.4, 3);
    }
  } else if (s.kind === 'mushroom') {
    apron(sx0, sz0, r * 0.9, 4);
    const L = stack(s.x, s.z, r, Y(0.62), 2, (f) => mix(1.15, 0.8, f), { drift: r * 0.2, lips: 0.3, lobes: 1 });
    const q = L[1],
      cx = q.x + ax * r * 0.3,
      cz = q.z + az * r * 0.3;
    storey(q.x + ax * r * 0.15, q.z + az * r * 0.15, r * 1.05, Y(0.8), H * 0.3, {
      foot: 0.68,
      curve: 0.9,
      crown: 0.8,
      dome: 0.4,
      k: 0.7,
      bottom: 0.4,
    });
    storey(cx, cz, r * 1.3, top - 0.6, H * 0.3, {
      foot: 0.58,
      curve: 1.2,
      crown: r * 0.3,
      dome: 0.55,
      k: 0.6,
      bottom: 0.4,
      lx: -ax * r * 0.2,
      lz: -az * r * 0.2,
    });
    for (let i = 0; i < 3; i++) {
      const a = across + i * 2.1 + rng.sym(0.4);
      storey(cx + Math.cos(a) * r * 0.85, cz + Math.sin(a) * r * 0.85, r * R(0.55, 0.7), top - R(0.8, 2.5), H * 0.22, {
        foot: 0.6,
        crown: 0.8,
        dome: 0.5,
        yaw: a,
      });
    }
    cleft(cx, cz, r * 1.6, face + side * 0.4, Y(0.7), top + 2, r * 1.0);
    buttress(s.x, s.z, L[0].r, back, Y(0.35), 0.45);
    buttress(s.x, s.z, L[0].r, face + side * 0.5, Y(0.28), 0.4);
    teeth(cx, cz, r, top - 0.6, 4);
  } else if (s.kind === 'massif') {
    apron(sx0, sz0, r, 6);
    const L = stack(s.x - fx * r * 0.2, s.z - fz * r * 0.2, r * 0.85, top, 3, (f) => mix(1.3, 0.65, f), {
      drift: r * 0.5,
      dx: ax * 0.85 - fx * 0.4,
      dz: az * 0.85 - fz * 0.4,
    });
    const q = L[2];
    let a = back;
    for (let i = 0; i < 4; i++) {
      const k = Math.pow(0.8, i),
        d = r * R(0.8, 1.0),
        cx = s.x + Math.cos(a) * d,
        cz = s.z + Math.sin(a) * d,
        hh = H * (0.3 + 0.45 * k) * R(0.88, 1.05);
      const M = stack(cx, cz, r * 0.62 * Math.max(0.65, k), s.base + hh, 2, (f) => mix(1.2, 0.8, f), {
        drift: -r * 0.25,
        dx: Math.cos(a),
        dz: Math.sin(a),
        lobes: 1,
      });
      if (i < 2) shelves(M, 1, a, 0.6);
      teeth(M[1].x, M[1].z, M[1].r, M[1].y1 - 0.3, 2, a + 1.57);
      cleft(s.x, s.z, r * 1.6, a + 0.75, s.base + hh * 0.3, s.base + hh + 3, r * 1.0);
      a += R(1.4, 1.7);
    }
    brow(q, across, q.r * 0.7, H * 0.3);
    cleft(q.x, q.z, q.r * 1.4, face, Y(0.45), top + 2, q.r);
    teeth(q.x, q.z, q.r, top - 0.3, 3);
  } else if (s.kind === 'wall') {
    let nx = -uz,
      nz = ux;
    if (nx * fx + nz * fz < 0) {
      nx = -nx;
      nz = -nz;
    }
    const front = Math.atan2(nz, nx),
      len = s.len || r * 2,
      peak = s.side ? side * R(0.3, 0.55) : R(-0.5, 0.5);
    const crest = (u) =>
      s.base +
      H * clamp(1 - 0.5 * Math.pow(Math.abs(u - peak) / 1.3, 1.3) - 0.25 * sstep(0.7, 1.1, Math.abs(u)), 0.35, 1);
    const P = (u, o) => [s.x + ux * u * len + nx * o, s.z + uz * u * len + nz * o];
    const rw = r0 * 1.15;
    for (let i = 0; i < 3; i++) {
      const u = (i - 1) * 0.6,
        [x, z] = P(u, -rw * 0.25);
      pier(x, z, len * 0.5, Math.min(crest(u), crest(u + 0.3), crest(u - 0.3)) - H * 0.2, {
        yaw,
        asp: (rw * 0.75) / (len * 0.5),
        foot: 1.25,
        dome: 0.5,
        crown: 1.5,
        k: 0.8,
      });
    }
    let u = -0.95;
    const m = Math.max(3, Math.round((len * 2) / (rw * 1.6)));
    for (let i = 0; i < m; i++) {
      const w = 1.9 / m,
        uc = u + w * R(0.4, 0.6);
      u += w;
      const rr = rw * R(0.8, 1.15),
        out = rw * (i % 2 ? R(0.3, 0.6) : R(-0.15, 0.15)),
        [x, z] = P(uc, out),
        ht = Math.min(top, crest(uc) + R(-2.5, 0.8));
      const L = stack(x, z, rr, ht, clamp(Math.round((ht - s.base) / 6), 2, 3), (f) => mix(1.2, 0.75, f), {
        drift: rw * R(0.3, 0.7),
        dx: -nx + ux * rng.sym(0.4),
        dz: -nz + uz * rng.sym(0.4),
        lips: 0.4,
        lobes: 1,
        each: () => ({ bedA: 0.7 }),
      });
      const q = L[L.length - 1];
      if (i % 2) brow(q, front + rng.sym(0.5), q.r * 0.6, 5);
      else buttress(x, z, rr, front + rng.sym(0.4), mix(s.base, ht, R(0.5, 0.7)), 0.45);
      teeth(q.x, q.z, q.r * 1.1, ht - 0.3, far > 0.3 ? 3 : 2, yaw);
      if (i < m - 1) {
        const [gx, gz] = P(u, 0);
        cleft(gx, gz, rw * 1.8, front + rng.sym(0.15), mix(s.base, ht, R(0.2, 0.4)), ht + 4, rw * 1.7);
      }
      if (rng.chance(0.4)) cave(x, s.base + R(2.5, 5), z, rr * 1.15, front + rng.sym(0.4), rr * 0.5, 3.2, rr * 0.6);
      const [bx, bz] = P(uc, rw * 0.2);
      apron(bx, bz, rr * 0.9, 1, 1.5 * r0);
    }
    const [px, pz] = P(peak, -rw * 0.2);
    storey(px, pz, rw * 0.8, top, H * 0.4, { crown: rw * 0.3, dome: 0.55, foot: 1.2 });
    teeth(px, pz, rw * 0.8, top - 0.3, 3, yaw);
  } else if (s.kind === 'great') {
    const n = Math.max(2, Math.round((s.s1 - s.s0) / 5));
    for (let i = 0; i <= n; i++) {
      const q = s.s0 + ((s.s1 - s.s0) * i) / n,
        f = faceAt(q),
        rr = 5.5,
        jut = (i % 2 ? 0.6 : -0.6) + rng.sym(0.5);
      const cx = f.x - f.nx * (rr - jut),
        cz = f.z - f.nz * (rr - jut),
        ht = Math.min(f.top, sea - 1.5) - R(0, 1.5);
      const a = Math.atan2(f.nz, f.nx);
      pier(cx, cz, rr, ht, { foot: 1.25, curve: 2.2, crown: 1.2, dome: 0.5, asp: 1, k: 0.8, irr: 0.7 });
      pier(cx - f.nx * 5, cz - f.nz * 5, 5.5, ht - 1, { foot: 1.2, crown: 1.5, k: 0.8 });
      if (i % 2) brow({ x: cx, z: cz, r: rr, y1: ht }, a, 2.2, 5);
      else buttress(cx, cz, rr, a, mix(s.base, ht, 0.6), 0.45);
      if (i < n) {
        const g = faceAt(q + 2.5);
        cleft(g.x - g.nx * 5, g.z - g.nz * 5, 8, a, mix(s.base, ht, 0.3), ht + 4, 6);
      }
      if (i % 3 === 1) cave(cx, s.base + 5, cz, rr, a, 2.5, 3.5, 3);
      teeth(cx, cz, 4, ht - 0.3, 2, a + 1.57);
    }
  } else if (s.kind === 'arch') {
    const len = s.len || r * 2,
      P = (u) => [s.x + ux * u * len, s.z + uz * u * len],
      ra = r0 * 1.1;
    const [x0, z0] = P(-1.05 * side),
      [x1, z1] = P(1.05 * side);
    apron(x0, z0, ra, 2, 1.5 * r0);
    apron(x1, z1, ra * 0.9, 2, 1.5 * r0);
    const L = stack(x0, z0, ra, top, 3, (f) => mix(1.1, 0.75, f), {
      drift: ra * 0.3,
      dx: -ux * side,
      dz: -uz * side,
      lobes: 1,
    });
    const M = stack(x1, z1, ra * 0.9, Y(0.75), 2, (f) => mix(1.1, 0.8, f), {
      drift: ra * 0.2,
      dx: ux * side,
      dz: uz * side,
      lobes: 1,
    });
    pier(s.x, s.z, len + ra * 0.3, Y(0.7), {
      yaw,
      asp: (ra * 0.95) / (len + ra * 0.3),
      foot: 1.1,
      dome: 0.5,
      crown: 1.8,
      k: 0.8,
      tu: -0.12 * side,
    });
    const [cx, cz] = P(0.1 * side),
      ow = Math.max(2.4, len - ra * 0.7);
    add(cx, Y(0.2), cz, ra * 3, ow * 1.15, H * 0.3, H * 0.16, {
      yaw: yaw + Math.PI / 2 + 0.2,
      cut: true,
      dome: 0.7,
      foot: 1.05,
      k: 0.7,
      bevel: 1,
      bottom: 0.2,
      irr: 0.6,
    });
    teeth(L[2].x, L[2].z, L[2].r, top - 0.3, 3);
    teeth(M[1].x, M[1].z, M[1].r, M[1].y1 - 0.3, 2);
  } else {
    apron(sx0, sz0, r);
    const L = stack(s.x, s.z, r, top, n, (f) => mix(1.3, 0.75, f));
    shelves(L, 2);
    teeth(L[n - 1].x, L[n - 1].z, L[n - 1].r, top - 0.3, 3);
  }
  return { prims: [], bodies: B, cuts: K, rough: 1, grow: { heads: mix(1, 0.6, far), shelves: 1, pits: 1 } };
}
