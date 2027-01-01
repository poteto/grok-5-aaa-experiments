//
//
import { clamp, ss, mix, hash2 } from './util.js';

export const MSTRIDE = 16;

//
//
export function mistPlan(F, far, mx, wind, deck = 28, room = () => 1e3, fx = F.dir[0], fz = F.dir[1]) {
  const { H, big } = F,
    hw = F.span / 2,
    sc = 0.5 + 0.5 * big,
    P = [];
  const [wx, wz] = wind,
    s1 = wx < 0 ? -1 : 1,
    s0 = -s1;
  const add = (o) =>
    P.push({
      bend: [0, 0, 0],
      st: [1, 1, 1],
      jit: 0.35,
      kind: 0,
      grp: 0,
      drag: 0,
      fade: 0.45,
      ...o,
      id: P.length + F.idx * 50,
    });
  const loc = (p) => {
    const dx = p[0] - F.foot[0],
      dz = p[2] - F.foot[2];
    return [dx * fz - dz * fx, dx * fx + dz * fz];
  };
  //
  for (const S of F.strands) {
    const [x, z] = loc(S.rows[S.rl][S.nc >> 1].p),
      r = 2.2 * sc + S.w * 0.28;
    add({
      src: [x, 0.8 * sc, z + 3 * sc],
      vel: [wx * 0.6, 1.4 * sc, 3.0 * sc + wz * 0.6],
      drag: 0.5,
      life: 3.2,
      n: 2,
      r0: r * 0.7,
      r1: r * 1.1,
      dens: (mix(0.2, 0.12, big) * (0.4 + 0.7 * S.g)) / Math.sqrt(sc),
      st: [1.4, 0.8, 1],
      grp: 0,
    });
  }
  //
  const root = (m) => {
    const want = m * hw;
    let b = null,
      bd = 1e9;
    for (const S of F.strands) {
      const q = loc(S.rows[S.rl][S.nc >> 1].p),
        d = Math.abs(q[0] - want);
      if (d < bd) {
        bd = d;
        b = q;
      }
    }
    return [want, b[1]];
  };
  const sim = (a, b, c, o) =>
    add({
      spine: [a, b, c],
      vel: [0, 0, 0],
      life: 1,
      n: 1,
      kind: 2,
      grp: 1,
      fixed: true,
      dens: 1,
      mirror: 1,
      clock: 0,
      rad: 16,
      ...o,
    });
  //
  const keep = (x, z, gap) => {
    const sd = x < 0 ? -1 : 1;
    return sd * Math.max(0, Math.min(Math.abs(x), room(sd, z) - gap));
  };
  //
  //
  const rise = (m, z0, h, push, side, carry, gap, o) => {
    const [x, z] = root(m),
      sd = m < 0 ? -1 : 1,
      a = [x, -3, z + z0];
    const at = (u, w) => {
      const zz = a[2] + push * (1 - (1 - u) ** 2) + wz * carry * w;
      return [keep(a[0] + sd * side * u + wx * carry * w, zz, gap * (1 - u)), a[1] + h * u, zz];
    };
    sim(a, at(0.45, 0.3), at(1, 1), o);
  };
  if (big > 0.5) {
    const k = clamp(H / 30, 0.7, 1.3);
    //
    rise(s0 * 0.9, 10, 56 * k, 8, 6, 9, 3, { dens: 1.7, clock: 2, rad: 18 * k });
    //
    rise(s1 * 0.8, 16, 52 * k, 14, 6, 8, 3, { dens: 1.6, clock: 5.3, mirror: -1, rad: 19 * k });
    //
    rise(s0 * 0.3, 10, 24 * k, 6, 2, 4, 8, { dens: 0.6, clock: 6.7, mirror: -1, grp: 2, rad: 16 * k });
    return P;
  }
  rise(s1 * 0.75, 5, 22, 6, 8, 5, 0, { dens: 1.6, clock: 2.1, rad: 13 });
  rise(s0 * 0.75, 6, 18, 7, 8, 5, 0, { dens: 1.4, clock: 6.3, mirror: -1, grp: 2, rad: 12 });
  return P;
}

export const mistCount = (plans) => plans.reduce((a, p) => a + p.P.reduce((b, q) => b + q.n, 0), 0);

//
export function mistAt(plans, t, cam, out, gains, tmp, box) {
  let n = 0;
  box[0] = box[1] = box[2] = 1e9;
  box[3] = box[4] = box[5] = -1e9;
  for (const { F, P, fx, fz } of plans)
    for (const q of P) {
      const g = gains[q.grp];
      if (g <= 0) continue;
      for (let k = 0; k < q.n; k++) {
        const o = tmp[n] || (tmp[n] = { v: new Float32Array(16), d: 0 }),
          V = o.v;
        if (q.kind === 2) {
          if (!q.w) {
            const W = (p) => [F.foot[0] + fz * p[0] + fx * p[2], F.foot[1] + p[1], F.foot[2] - fx * p[0] + fz * p[2]];
            const [A, B, C] = q.spine.map(W),
              ch = [C[0] - A[0], C[1] - A[1], C[2] - A[2]],
              L = Math.hypot(...ch),
              ax = ch.map((v) => v / L);
            const mid = A.map((v, i) => (v + C[i]) / 2),
              pull = B.map((v, i) => (v - mid[i]) / 2);
            q.w = { A, ax, L, pull, mid };
            const rr = q.rad * 1.5;
            q.box = [0, 1, 2]
              .map((i) => Math.min(A[i], C[i], mid[i] + pull[i]) - rr)
              .concat([0, 1, 2].map((i) => Math.max(A[i], C[i], mid[i] + pull[i]) + rr));
          }
          const w = q.w;
          V.set([
            w.A[0],
            w.A[1],
            w.A[2],
            0,
            w.ax[0] * w.L,
            w.ax[1] * w.L,
            w.ax[2] * w.L,
            q.dens * g,
            w.pull[0],
            w.pull[1],
            w.pull[2],
            q.clock,
            2,
            q.rad * q.mirror,
            F.idx,
            q.id,
          ]);
          o.d = (w.mid[0] - cam[0]) ** 2 + (w.mid[1] - cam[1]) ** 2 + (w.mid[2] - cam[2]) ** 2;
          n++;
          for (let i = 0; i < 3; i++) {
            box[i] = Math.min(box[i], q.box[i]);
            box[i + 3] = Math.max(box[i + 3], q.box[i + 3]);
          }
          continue;
        }
        let lx = q.src[0],
          ly = q.src[1],
          lz = q.src[2],
          r = 1,
          d = q.dens * g,
          u = 0.5,
          seed = 0;
        if (!q.fixed) {
          const x = t / q.life + k / q.n + q.id * 0.618 + 100,
            cyc = Math.floor(x),
            age = (u = x - cyc) * q.life,
            id = q.id * 16 + k;
          const h1 = hash2(cyc, id, 1) - 0.5,
            h2 = hash2(cyc, id, 2) - 0.5,
            h3 = hash2(cyc, id, 3) - 0.5;
          r = mix(q.r0, q.r1, Math.sqrt(u)) * (1 + 0.4 * h2);
          const j = r * q.jit * 1.6;
          const e = (q.drag ? (1 - Math.exp(-q.drag * age)) / q.drag : age) * (1 + 0.2 * h1),
            a2 = age * age;
          lx += q.vel[0] * e + q.bend[0] * a2 + h1 * j;
          ly += q.vel[1] * e + q.bend[1] * a2 + h2 * j * 0.5;
          lz += q.vel[2] * e + q.bend[2] * a2 + h3 * j;
          d *= ss(0, 0.1, u) * (1 - ss(q.fade, 1, u)) * (1 + 0.5 * h3);
          seed = hash2(cyc, id, 4) * 10;
          if (d < 0.002) continue;
        }
        const X = F.foot[0] + fz * lx + fx * lz,
          Y = F.foot[1] + ly,
          Z = F.foot[2] - fx * lx + fz * lz;
        //
        const ax = Math.abs(fz),
          az = Math.abs(fx),
          rx = (q.st[0] * ax + q.st[2] * az) * r,
          ry = q.st[1] * r,
          rz = (q.st[0] * az + q.st[2] * ax) * r;
        V[0] = X;
        V[1] = Y;
        V[2] = Z;
        V[3] = 0;
        V[4] = rx;
        V[5] = ry;
        V[6] = rz;
        V[7] = d;
        V[8] = fz * q.vel[0] + fx * q.vel[2];
        V[9] = q.vel[1];
        V[10] = -fx * q.vel[0] + fz * q.vel[2];
        V[11] = u;
        V[12] = q.kind;
        V[13] = seed;
        V[14] = F.idx;
        V[15] = q.id;
        o.d = (X - cam[0]) ** 2 + (Y - cam[1]) ** 2 + (Z - cam[2]) ** 2;
        n++;
        box[0] = Math.min(box[0], X - rx);
        box[1] = Math.min(box[1], Y - ry);
        box[2] = Math.min(box[2], Z - rz);
        box[3] = Math.max(box[3], X + rx);
        box[4] = Math.max(box[4], Y + ry);
        box[5] = Math.max(box[5], Z + rz);
      }
    }
  const L = tmp.slice(0, n).sort((a, b) => b.d - a.d);
  for (let i = 0; i < n; i++) out.set(L[i].v, i * 16);
  return n;
}
