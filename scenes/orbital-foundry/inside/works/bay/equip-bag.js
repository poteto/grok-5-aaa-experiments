import {
  spline,
  TAU,
  PI,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  lerp,
  lerp3,
  clamp,
  sstep,
  X,
  Y,
  Z,
  T,
  RX,
  RY,
  RZ,
  M,
  basis,
  frameZ,
  rng,
  noise3,
} from './geo.js';
import * as E0 from './equip-kit.js';
import { REC, kit } from './l2-cloth.js';
import { bag as denseBag } from './l2-cloth-bag.js';
const none0 = [];
const BIND = {
  bag: 'web',
  bagC: 'webC',
  bagT: 'webT',
  bagQ: 'web',
  bagS: 'webG',
  bagG: 'webG',
  bagK: 'webD',
  bagD: 'webD',
  bagB: 'webB',
  bagO: 'webO',
  bagR: 'webR',
  bagV: 'webD',
};
export function makeBag(g, B) {
  return denseBag(g, B, (t) => makeBag0(t, B));
}
function makeBag0(g, B) {
  const E = kit(g);
  const only = B.only;
  const { w, h, d, o, mat, web, H, rad, amp, straps, girth, sw, sd, seed, surf, lv, pw } = B;
  const mn = Math.min(w, h, d),
    R = rng(Math.floor(seed * 1e6) + 3);
  const real = g.remap?.[mat] || mat,
    bind = BIND[real] || 'webG',
    quilted = /quilt|bagQ/.test(real);
  const two = lv < 3 && E.late(g),
    ca = Math.min(lv > 2 ? 0.01 : two ? 0.016 : 0.012, mn * 0.04),
    fa = R.r(0.5, 1.1) * (R() < 0.5 ? -1 : 1),
    fc = Math.cos(fa),
    fs = Math.sin(fa);
  const marks = [];
  if (B.card) marks.push([B.card.cx, B.card.cy, B.card.cw / 2 + 0.012, B.card.ch / 2 + 0.012]);
  if (B.velcro) for (const s of [-1, 1]) marks.push([s * w * 0.37, h * 0.28, 0.022, 0.022]);
  if (B.handle) for (const s of [-1, 1]) marks.push([s * (B.handle.hw + 0.01), B.handle.hy, 0.025, 0.02]);
  const c0 = sw * 0.5,
    c1 = c0 + 0.035;
  const free = (p) => {
    let c = 1;
    for (let k = 0; k < straps.length; k++) {
      const q = Math.abs(p[0] - straps[k]);
      if (q < c1) c = Math.min(c, sstep(c0, c1, q));
    }
    for (let k = 0; k < girth.length; k++) {
      const q = Math.abs(p[1] - girth[k]);
      if (q < c1) c = Math.min(c, sstep(c0, c1, q));
    }
    return c;
  };
  const held = (p) => {
    let c = 1;
    if (p[2] > 0)
      for (let k = 0; k < marks.length; k++) {
        const m = marks[k],
          q = Math.max(Math.abs(p[0] - m[0]) - m[2], Math.abs(p[1] - m[1]) - m[3]);
        if (q < 0.04) c = Math.min(c, sstep(-0.005, 0.04, q));
      }
    return c;
  };
  const crease = (p, n) => {
    const ax = Math.abs(n[0]),
      ay = Math.abs(n[1]),
      az = Math.abs(n[2]);
    let u, v, hu, hv;
    if (az >= ax && az >= ay) {
      u = p[0];
      v = p[1];
      hu = H[0];
      hv = H[1];
    } else if (ax >= ay) {
      u = p[2];
      v = p[1];
      hu = H[2];
      hv = H[1];
    } else {
      u = p[0];
      v = p[2];
      hu = H[0];
      hv = H[2];
    }
    const cu = hu - Math.abs(u),
      cv = hv - Math.abs(v);
    const k = sstep(rad * 0.2, rad * 0.9, Math.min(cu, cv)) * (n[2] < -0.5 ? 0.2 : 1);
    if (k <= 0) return 0;
    const kk = k * free(p);
    if (kk <= 0) return 0;
    const c = Math.sqrt(cu * cu + cv * cv);
    const warp = noise3(p[0] * 4 + sd, p[1] * 4, p[2] * 4 + sd);
    const fan =
      c < 0.7 ? Math.sin(Math.atan2(cv, cu) * 8 + warp * 2 + sd) * Math.exp(-c / 0.22) * sstep(0.03, 0.1, c) : 0;
    const s = u * fc + v * fs,
      grp = sstep(-0.1, 0.4, noise3(p[0] * 2.5, p[1] * 2.5 + sd, p[2] * 2.5));
    const ridge = Math.sin((s / 0.17) * TAU + warp * 2.5) * 0.9;
    let pk = 0;
    for (let i = 0; i < straps.length; i++) {
      const q = (Math.abs(p[0] - straps[i]) - 0.08) / 0.05;
      if (q < 2.5) pk += Math.sin((p[1] + p[2]) * 48 + warp * 4) * Math.exp(-q * q);
    }
    for (let i = 0; i < girth.length; i++) {
      const q = (Math.abs(p[1] - girth[i]) - 0.08) / 0.05;
      if (q < 2.5) pk += Math.sin((p[0] + p[2]) * 48 + warp * 4) * Math.exp(-q * q);
    }
    return (fan + ridge * (0.35 + 0.75 * grp) + pk * 0.7) * kk;
  };
  const cells = (k, cuts) => {
    const e = [-H[k], ...cuts.slice().sort((a, b) => a - b), H[k]];
    return e;
  };
  const EX = cells(0, straps),
    EY = cells(1, girth);
  const swell = Math.min(two ? 0.038 : 0.028, mn * 0.1) * (o.ties ? 1.25 : 1);
  const lobeAt = (x, E2) => {
    let i = 0;
    while (i < E2.length - 2 && x > E2[i + 1]) i++;
    const L = E2[i + 1] - E2[i],
      t = clamp((x - E2[i]) / L);
    return Math.pow(Math.sin(t * PI), 0.7) * Math.min(1, 0.4 + L / 0.3);
  };
  const panel = (p) => lobeAt(p[0], EX) * lobeAt(p[1], EY);
  const S = (p) => {
    const q = surf(p);
    if (quilted) return q;
    const c = crease(p, q.n) * ca;
    q.p[0] += q.n[0] * c;
    q.p[1] += q.n[1] * c;
    q.p[2] += q.n[2] * c;
    return q;
  };
  const tn = (p, q) => {
    const n = q.n,
      a = Math.abs(n[0]) < 0.8 ? norm(cross(n, X)) : norm(cross(n, Y)),
      b = cross(n, a),
      e = 0.015;
    const c = (v) => [clamp(v[0], -H[0], H[0]), clamp(v[1], -H[1], H[1]), clamp(v[2], -H[2], H[2])];
    const da = sub(surf(c(madd(p, a, e))).p, surf(c(madd(p, a, -e))).p),
      db = sub(surf(c(madd(p, b, e))).p, surf(c(madd(p, b, -e))).p);
    let m = cross(da, db);
    if (len(m) < 1e-8) return n;
    m = norm(m);
    if (dot(m, n) < 0) m = mul(m, -1);
    return dot(m, n) < 0.4 ? n : m;
  };
  const on = (p, lift = 0.004) => {
    const q = surf(p);
    return madd(q.p, q.n, lift);
  };
  const seat = (p, lift, up = Y) => {
    const e = 0.02,
      c = surf(p).p,
      ax = Math.abs(up[0]) > 0.5 ? Y : X;
    const a = sub(surf(add(p, mul(ax, e))).p, surf(madd(p, ax, -e)).p),
      b = sub(surf(add(p, mul(up, e))).p, surf(madd(p, up, -e)).p);
    let n = norm(cross(a, b));
    if (dot(n, surf(p).n) < 0) n = mul(n, -1);
    return frameZ(n, up, madd(c, n, lift));
  };
  const res =
    lv > 2 ? 0.025 : lv > 1 ? clamp(Math.max(w, h) / 18, 0.032, 0.045) : clamp(Math.max(w, h) / 14, 0.04, 0.055);
  const samples = (k, cuts, rs) => {
    const n = clamp(Math.round((H[k] * 2) / rs), 5, lv > 2 ? 32 : 22),
      out = [];
    for (let i = 0; i <= n; i++) {
      const e = (i / n) * 2 - 1;
      out.push(H[k] * Math.sign(e) * (1 - (1 - Math.abs(e)) ** 1.25));
    }
    for (const c of cuts)
      for (const o2 of [-pw * 0.6, 0, pw * 0.6]) {
        const x = c + o2;
        if (Math.abs(x) < H[k] && !out.some((v) => Math.abs(v - x) < rs * 0.4)) out.push(x);
      }
    return out.sort((a, b) => a - b).map((x) => x + H[k]);
  };
  const faces = only || [
    [2, 1, 0, 1],
    [2, -1, 0, 1],
    [0, 1, 2, 1],
    [0, -1, 2, 1],
    [1, 1, 0, 2],
    [1, -1, 0, 2],
  ];
  const vis = {},
    v0 = g.nv,
    i0 = g.ni,
    gain = lv > 2 ? 1.4 : two ? 2.8 : 1.8,
    cav = two ? 0.38 : 0,
    ak = two ? 0.6 : 0.15;
  const p = [0, 0, 0];
  for (const [a, s, i, j] of faces) {
    if (a === 2 && s < 0 && o.back === false) continue;
    const nn = [0, 0, 0];
    nn[a] = s;
    const see = only ? true : E.facing(g, mul(nn, H[a]), nn, -0.25);
    vis[a + ':' + s] = see;
    const du = [0, 0, 0],
      dv = [0, 0, 0];
    du[i] = 1;
    dv[j] = 1;
    const flip = cross(du, dv)[a] * s < 0,
      W = H[i] * 2,
      Hh = H[j] * 2;
    p[a] = s * H[a];
    const put = (r, q) => {
      r[0] = q.p[0];
      r[1] = q.p[1];
      r[2] = q.p[2];
      r[3] = q.n[0];
      r[4] = q.n[1];
      r[5] = q.n[2];
      return lerp(two ? 0.65 : 0.85, 1, sstep(-H[2], H[2] * 0.3, p[2]));
    };
    const Q = quilted && see && (a === 2 || lv > 1),
      st = a === 2 && lv > 1 ? 0.025 : 0.05,
      dep = Math.min(0.018, mn * 0.055);
    const rs = see ? (a === 2 ? res : res * 1.5) : 0.2;
    const U = Q ? E.lattice(W, st) : samples(i, i === 0 ? straps : none0, rs),
      V = Q ? E.lattice(Hh, st) : samples(j, j === 1 ? girth : none0, rs);
    E.relief(
      g,
      mat,
      U,
      V,
      (u, v, r) => {
        p[i] = u - H[i];
        p[j] = v - H[j];
        const q = surf(p),
          ao = put(r, q);
        if (!see) {
          r[6] = 0;
          r[9] = 0;
          r[7] = ao;
          r[8] = q.c * ak;
          return;
        }
        const front = sstep(-0.2, 0.7, q.n[2]),
          pn = front > 0 ? panel(p) : 0.5;
        let c, e;
        if (Q) {
          c = E.pillow(u, v);
          e = (c - 0.4) * dep * free(p) * sstep(0, rad * 0.8, Math.min(u, v, W - u, Hh - v));
        } else {
          const k = quilted ? 0 : crease(p, q.n);
          e = k * ca;
          c = clamp(0.6 + k * 0.5);
        }
        const b = (pn - 0.4) * swell * front * (Q ? 0.7 : 1),
          d = e + b;
        const hd = held(p);
        r[6] = d > 0 ? d * hd : d * (0.3 + 0.7 * hd);
        r[9] = d;
        const low = (1 - pn) * front;
        r[7] = ao * (1 - cav * (low * 0.8 + (1 - c) * 0.5));
        r[8] = clamp(q.c * ak + (1 - c) * (two ? 0.2 : 0.03));
      },
      { ew: W, eh: Hh, flip, seed, gain, quilt: Q },
    );
  }
  if (REC) REC.ctx = { marks, ca, swell, panel, crease, quilted, two, bind, real, gain, cav, ak, vis };
  if (only) return;
  smoothNormals(g, v0, i0, quilted ? 0 : 1, true);
  const sp = (k, t) => {
    const e = t * 2 - 1;
    return H[k] * Math.sign(e) * (1 - (1 - Math.abs(e)) ** 1.3);
  };
  const around = (ax, val, per, from = 0, to = 4) => {
    const [i, j] = ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1],
      C = [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ],
      out = [];
    for (let c = from; c < to; c++)
      for (let k = 0; k < per; k++) {
        const A = C[c % 4],
          Bq = C[(c + 1) % 4],
          t = (sp(0, k / per) / H[0] + 1) / 2,
          p = [0, 0, 0];
        p[ax] = val;
        p[i] = lerp(A[0], Bq[0], t) * H[i];
        p[j] = lerp(A[1], Bq[1], t) * H[j];
        out.push(p);
      }
    const E2 = C[to % 4],
      p = [0, 0, 0];
    p[ax] = val;
    p[i] = E2[0] * H[i];
    p[j] = E2[1] * H[j];
    out.push(p);
    return out;
  };
  const lift = (per, l, soft) => {
    const Q = per.map(soft ? S : surf),
      pts = [],
      ns = [],
      m = Q.length - 1;
    for (let i = 0; i <= m; i++) {
      const q = Q[i];
      let n = q.n;
      const t = sub(Q[Math.min(m, i + 1)].p, Q[Math.max(0, i - 1)].p),
        tl = len(t);
      if (tl > 1e-6) {
        const r = madd(n, t, -dot(n, t) / (tl * tl)),
          rl = len(r);
        if (rl > 0.5) n = mul(r, 1 / rl);
      }
      pts.push(madd(q.p, n, l));
      ns.push(n);
    }
    return { pts, ns };
  };
  const per = lv > 2 ? 16 : lv > 1 ? clamp(Math.round(Math.max(w, h) / 0.08), 6, 10) : 6;
  if (lv > 1) {
    const pr = clamp(mn * 0.012, 0.003, 0.0045);
    const seam = around(2, H[2], per).map((p) => on(p, 0.001));
    E.wire(g, bind, seam, pr, lv > 2 ? 6 : 4, { seed });
    if (lv > 2)
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          if (!vis['0:' + a] && !vis['1:' + b]) continue;
          const P = [];
          for (let k = 0; k <= 6; k++) P.push(on([a * H[0], b * H[1], lerp(H[2], -H[2], k / 6)], 0.001));
          E.wire(g, bind, P, pr, 4, { seed });
        }
  }
  const style = (g.remap?.[web] || web) === 'webD' ? 1 : 0;
  const buckle = (p, rot, l) =>
    g.at(M(seat(p, l), RZ(rot)), () => {
      if (style) E.sideBuckle(g, sw, lv);
      else E.camBuckle(g, sw, lv, web);
    });
  const tail = (p, k, sg, l) => {
    if (o.ties) return;
    const L = Math.min(R.r(0.07, 0.12), H[k] - rad * 0.6 - Math.abs(p[k] + sg * sw * 0.5));
    if (L < 0.04) return;
    const Q = [];
    for (let i = 0; i <= 4; i++) {
      const q = p.slice();
      q[k] += sg * (sw * 0.5 + (L * i) / 4);
      Q.push(on(q, l + 0.005 + 0.002 * Math.sin((i / 4) * PI)));
    }
    E.webbing(g, web, Q, sw * 0.95, Z, 0.003, { lv: 1 });
    E.webbing(
      g,
      web,
      [lerp3(Q[3], Q[4], 0.3), Q[4]].map((q) => add(q, [0, 0, 0.003])),
      sw * 0.95,
      Z,
      0.003,
      { lv: 1 },
    );
  };
  const run = (ax, val, l) => {
    const P = o.back === false ? [...around(ax, val, per, 3, 6)] : around(ax, val, per);
    const L = lift(P, l);
    E.webbing(g, web, L.pts, sw, (i) => L.ns[i], 0.004, { lv, seed: B.wseed });
  };
  straps.forEach((sx, i) => {
    run(0, sx, 0.007);
    if (B.by[i] !== undefined) {
      buckle([sx, B.by[i], H[2]], PI / 2 + PI, 0.007);
      tail([sx, B.by[i], H[2]], 1, 1, 0.006);
    }
  });
  girth.forEach((sy, i) => {
    run(1, sy, 0.011);
    if (B.bx[i] !== undefined) {
      buckle([B.bx[i], sy, H[2]], 0, 0.011);
      tail([B.bx[i], sy, H[2]], 0, -1, 0.01);
    }
  });
  if (o.ties)
    for (const sx of straps)
      for (const sy of girth) g.at(T(on([sx, sy, H[2]], 0.016)), () => E.oRing(g, 0.03, lv, lv > 2 ? web : null));
  else if (lv > 1 && straps.length && h > 0.3) {
    for (const sx of straps)
      g.at(seat([sx, H[1] - rad * 0.9 - 0.02, H[2]], 0.011), () => E.dRing(g, sw / 0.04, web, lv));
  }
  if (o.zip !== false) {
    const zz = H[2] - Math.min(rad + 0.01, d * 0.3);
    const P = around(2, zz, per + 4),
      L = lift(P, 0.005, true);
    const zm = E.opt(g, 'zipD', null);
    if (zm) E.webbing(g, zm, L.pts, 0.022, (i) => L.ns[i], 0.002, { lv: lv > 2 ? 2 : 1, crown: 0.0015 });
    else {
      E.webbing(g, 'webG', L.pts, 0.02, (i) => L.ns[i], 0.002, { lv: 1, crown: 0 });
      if (lv > 1)
        E.wire(
          g,
          'machD',
          L.pts.map((p, i) => madd(p, L.ns[i], 0.0025)),
          0.003,
          3,
        );
    }
    const zx = H[0] * 0.45;
    const put = (x, rot) => {
      const p = [x, H[1], zz],
        q = S(p),
        n = tn(p, q);
      g.at(M(frameZ(n, Z, madd(q.p, n, 0.006)), RZ(rot)), () => E.slider(g, o.pull || 'webD', lv));
    };
    put(zx, 0.12);
    if (lv > 1 && w > 0.45) put(zx - 0.03, -0.15);
  }
  if (B.handle) {
    const { hy, hw } = B.handle,
      hm = o.hweb || web,
      P = [],
      N = lv > 1 ? 12 : 8;
    for (let k = 0; k <= N; k++) {
      const t = k / N,
        x = lerp(-hw, hw, t),
        base = on([x, hy, H[2]], 0.006),
        e = Math.sin(t * PI);
      P.push([base[0], hy - e * 0.012, base[2] + e ** 0.8 * 0.04]);
    }
    E.webbing(g, E.grip(g, hm), P, 0.032, Z, 0.005, { lv, both: true });
    if (lv > 1) {
      const G = P.slice(3, N - 2);
      E.wire(
        g,
        hm,
        G.map((p) => add(p, [0, 0, 0.002])),
        (t) => 0.011 + 0.003 * Math.sin(t * PI),
        lv > 2 ? 10 : 6,
        { up: Z },
      );
    }
    for (const s of [-1, 1])
      g.at(M(seat([s * (hw + 0.015), hy, H[2]], 0.002), RZ(s > 0 ? 0 : PI)), () => {
        E.webbing(
          g,
          hm,
          [
            [-0.03, 0, 0.004],
            [-0.015, 0, 0.002],
            [0.025, 0, 0.0015],
          ],
          0.032,
          Z,
          0.004,
          { lv: 1 },
        );
        if (lv > 1) {
          E.tack(g, hm, 0.032, -0.008, 0.0045);
          E.tack(g, hm, 0.032, 0.018, 0.004);
        }
      });
  }
  if (B.card) {
    const { cx, cy, cw, ch, R: Rc } = B.card;
    g.grid('label', 3, 2, (i, j) => {
      const p = on([cx + (i / 3 - 0.5) * cw, cy + (j / 2 - 0.5) * ch, H[2]], 0.007);
      return [...p, lerp(Rc.u0, Rc.u1, i / 3), lerp(Rc.v1, Rc.v0, j / 2)];
    });
    const e = 0.006,
      C = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ],
      P = [];
    for (let c = 0; c < 4; c++)
      for (let k = 0; k < 4; k++) {
        const A = C[c],
          Bq = C[(c + 1) % 4];
        P.push(
          on(
            [cx + lerp(A[0], Bq[0], k / 4) * (cw / 2 + e), cy + lerp(A[1], Bq[1], k / 4) * (ch / 2 + e), H[2]],
            0.0075,
          ),
        );
      }
    P.push(P[0]);
    E.webbing(g, E.sewn(g, bind), P, 0.016, Z, 0.003, { lv: 1, crown: 0.0005 });
  }
  if (B.velcro)
    for (const s of [-1, 1])
      g.at(seat([s * w * 0.37, h * 0.28, H[2]], -0.001), () =>
        E.blk(g, s > 0 ? E.opt(g, 'hook', 'velcro') : 'velcro', 0.04, 0.04, 0.006, 0, 0, 0, lv > 1 ? 0.002 : 0),
      );
  if (B.tail) {
    const { a } = B.tail,
      p = on([straps[0], -h * 0.24, H[2]], 0.012),
      P = spline([p, add(p, [a * 0.04, -0.05, 0.02]), add(p, [a * 0.09, -0.1, 0.025])], 4);
    E.webbing(g, web, P, sw * 0.9, Z, 0.003, { lv, both: true });
  }
}

export function smoothNormals(g, v0, i0, passes = 2, keep = false) {
  const f = g.f,
    I = g.idx,
    n = g.nv - v0;
  if (n <= 0) return;
  const id = new Int32Array(n),
    key = new Map();
  let m = 0;
  for (let i = 0; i < n; i++) {
    const o = (v0 + i) * 16,
      k =
        (Math.round(f[o] * 500) * 73856093) ^
        (Math.round(f[o + 1] * 500) * 19349663) ^
        (Math.round(f[o + 2] * 500) * 83492791);
    let q = key.get(k);
    if (q === undefined) key.set(k, (q = m++));
    id[i] = q;
  }
  let A = new Float32Array(m * 3);
  if (keep)
    for (let i = 0; i < n; i++) {
      const o = (v0 + i) * 16 + 3,
        q = id[i] * 3;
      A[q] += f[o];
      A[q + 1] += f[o + 1];
      A[q + 2] += f[o + 2];
    }
  else
    for (let t = i0; t < g.ni; t += 3) {
      const a = I[t] * 16,
        b = I[t + 1] * 16,
        c = I[t + 2] * 16;
      const ux = f[b] - f[a],
        uy = f[b + 1] - f[a + 1],
        uz = f[b + 2] - f[a + 2],
        vx = f[c] - f[a],
        vy = f[c + 1] - f[a + 1],
        vz = f[c + 2] - f[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (let k = 0; k < 3; k++) {
        const q = id[I[t + k] - v0] * 3;
        A[q] += nx;
        A[q + 1] += ny;
        A[q + 2] += nz;
      }
    }
  const unit = (V) => {
    for (let q = 0; q < m * 3; q += 3) {
      const l = Math.sqrt(V[q] * V[q] + V[q + 1] * V[q + 1] + V[q + 2] * V[q + 2]) || 1;
      V[q] /= l;
      V[q + 1] /= l;
      V[q + 2] /= l;
    }
  };
  unit(A);
  for (let p = 0; p < passes; p++) {
    const B = new Float32Array(m * 3);
    for (let t = i0; t < g.ni; t += 3) {
      const a = id[I[t] - v0] * 3,
        b = id[I[t + 1] - v0] * 3,
        c = id[I[t + 2] - v0] * 3;
      for (let k = 0; k < 3; k++) {
        const s = A[a + k] + A[b + k] + A[c + k];
        B[a + k] += s + A[a + k] * 2;
        B[b + k] += s + A[b + k] * 2;
        B[c + k] += s + A[c + k] * 2;
      }
    }
    unit(B);
    A = B;
  }
  for (let i = 0; i < n; i++) {
    const o = (v0 + i) * 16 + 3,
      q = id[i] * 3;
    if (A[q] * f[o] + A[q + 1] * f[o + 1] + A[q + 2] * f[o + 2] > 0.2) {
      f[o] = A[q];
      f[o + 1] = A[q + 1];
      f[o + 2] = A[q + 2];
    }
  }
}

export function smoothSplit(g, v0, v1, v2) {
  const f = g.f,
    key = new Map(),
    acc = [],
    ids = [];
  const each = (fn) => {
    for (let i = v0; i < v1; i++) fn(i * 16);
    for (let i = v2; i < g.nv; i++) fn(i * 16);
  };
  each((o) => {
    const k =
      (Math.round(f[o] * 400) * 73856093) ^
      (Math.round(f[o + 1] * 400) * 19349663) ^
      (Math.round(f[o + 2] * 400) * 83492791);
    let q = key.get(k);
    if (q === undefined) {
      key.set(k, (q = acc.length));
      acc.push(0, 0, 0);
    }
    ids.push(q);
    acc[q] += f[o + 3];
    acc[q + 1] += f[o + 4];
    acc[q + 2] += f[o + 5];
  });
  let n = 0;
  each((o) => {
    const q = ids[n++],
      x = acc[q],
      y = acc[q + 1],
      z = acc[q + 2],
      l = Math.sqrt(x * x + y * y + z * z) || 1;
    if ((x * f[o + 3] + y * f[o + 4] + z * f[o + 5]) / l > 0.2) {
      f[o + 3] = x / l;
      f[o + 4] = y / l;
      f[o + 5] = z / l;
    }
  });
}
