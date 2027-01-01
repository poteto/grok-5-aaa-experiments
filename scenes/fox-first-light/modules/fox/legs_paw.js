import { form, knob } from './legs_shape.js';
import { smoothstep as ss, lerp, norm, cross, add, sub, scale, madd, mix3, clamp, catmull } from '../../engine/math.js';

export function buildPaw(ball, toe, sole, { isFore, k = 1, bulk = 1 }) {
  const L = Math.hypot(toe[0] - ball[0], toe[2] - ball[2]) * (isFore ? 1.1 : 1.12);
  const H = ball[1] - sole,
    W = 0.0258 * k;
  const Ls = (L / (isFore ? 1.1 : 1.12) / 0.038) * 0.00094 * bulk,
    mm = (v) => v * 0.001 * k * bulk,
    hs = H / 19;
  const P = (a, h, w) => [ball[0] + a * Ls, sole + h * hs, ball[2] + w * mm(1)];
  const g = isFore ? 1.0 : 0.93;
  const lift = isFore ? 1.7 : 1.0;
  const toes = [];
  for (const [sd, mid] of [
    [-1, 1],
    [1, 1],
    [-1, 0],
    [1, 0],
  ]) {
    const lag = mid ? (sd > 0 ? -0.4 : 0.3) : (sd > 0 ? -1.6 : 0.4) + (isFore ? 0 : -0.5);
    const reach = isFore ? 0 : 1.8;
    const J = mid
      ? [
          P(6.5, 21 + lift, sd * 4.3 * g),
          P(15.5 + reach * 0.5, 18.4 + lift, sd * 5.7 * g),
          P(26.5 + reach + lag, 12.4 + lift * 0.5, sd * 6.4 * g),
          P(33.2 + reach + lag, 8.0, sd * 6.4 * g),
        ]
      : [
          P(0, 18, sd * 8.2 * g),
          P(7 + lag * 0.5, 14.8 + lift * 0.6, sd * 12.8 * g),
          P(14.5 + lag, 10.4, sd * 14.6 * g),
          P(20.5 + lag, 7.4, sd * 14.9 * g),
        ];
    const back = isFore ? 0.25 : 0.14,
      root = mid ? P(4.5 - 16 * back, 35, sd * 3.8 * g) : P(-2 - 12 * back, 31, sd * 6.5 * g);
    toes.push({ J, root, mid, sd, r: mm((mid ? 5.5 : 5.3) * (isFore ? 1 : 0.95)) });
  }
  const sculpt = (S) => {
    const row = (t, f, b, o) => [t, f * hs, b * hs, mm(o * g), mm(o * g)];
    S.add(
      form(
        P(-1, 21, 0),
        P(12, 15.5, 0),
        [row(0, 9.2 + lift * 0.3, 9.5, 12), row(0.5, 8 + lift, 11.5, 13.6), row(1, 5 + lift, 9.5, 9.2)],
        { e: 0.3, cap0: mm(7), cap1: mm(6) },
      ),
      mm(8),
    );
    for (const t of toes) {
      const r = t.r,
        tip = t.mid ? mix3(t.J[0], t.J[1], 0.9) : t.J[1];
      S.add(
        form(t.J[0], tip, [
          [0, r * 1.05, r * 1.2, r * 1.1],
          [1, r * 0.8, r * 1.3, r * 0.85],
        ]),
        mm(6),
      );
    }
    S.add(knob(P(9.5, 8.4, 0), [mm(9), 7.6 * hs, mm(10.5 * g)], [1, -0.15, 0]), mm(5));
  };
  const end = P(12, 15.5, 0);
  return { L, H, W, ball, sole, P, toes, sculpt, end, isFore, k, g, mm, hs };
}

function rot(p, o, ax, ang) {
  const c = Math.cos(ang),
    s = Math.sin(ang),
    v = sub(p, o),
    cr = cross(ax, v),
    d = ax[0] * v[0] + ax[1] * v[1] + ax[2] * v[2];
  return [0, 1, 2].map((i) => o[i] + v[i] * c + cr[i] * s + ax[i] * d * (1 - c));
}
export function toePose(t, paw, c) {
  const load = Math.max(0, c),
    free = Math.max(0, -c);
  const fwd = norm([t.J[3][0] - t.J[0][0], 0, t.J[3][2] - t.J[0][2]]);
  const hinge = [-fwd[2], 0, fwd[0]];
  const yaw = -t.sd * ((t.mid ? 0.05 : 0.12) * load - (t.mid ? 0.03 : 0.1) * free);
  const cu = free * (t.mid ? 0.85 : 1.05);
  const a1 = (t.mid ? 0.04 : -0.04) * free - 0.03 * load;
  const a2 = -0.33 * cu + 0.07 * load;
  const a3 = -0.28 * cu + 0.08 * load;
  const drop = 0.0008 * paw.k * load;
  const J0 = [t.J[0][0], t.J[0][1] - drop, t.J[0][2]];
  const up = [0, 1, 0];
  const f1 = (p) => rot(rot([p[0], p[1] - drop, p[2]], J0, hinge, a1), J0, up, yaw);
  const f2 = (p) => f1(rot(p, t.J[1], hinge, a2));
  const f3 = (p) => f2(rot(p, t.J[2], hinge, a3));
  const give = 0.0022 * paw.k * free,
    down = [-0.3 * fwd[0], -0.95, -0.3 * fwd[2]];
  return (p, u, under = 0) => {
    let q = p;
    if (give > 0 && under > 0) {
      const g = give * under * ss(0.4, 1.4, u) * (1 - 0.5 * ss(2.8, 3.4, u));
      q = madd(p, down, g);
    }
    let r;
    if (u < 1.5) r = mix3(f1(q), f2(q), ss(0.75, 1.25, u));
    else r = mix3(f2(q), f3(q), ss(1.8, 2.2, u));
    r = mix3(p, r, ss(0.0, 0.6, u));
    if (load > 0) r[1] = Math.max(r[1], Math.min(p[1], paw.sole + 0.0004));
    return r;
  };
}

const ring = (c, S, U, n, rs, ru, rd, sq = 0) => {
  const R = [];
  for (let j = 0; j < n; j++) {
    const a = (j / n) * Math.PI * 2;
    let ca = Math.cos(a),
      sa = Math.sin(a);
    if (sq) {
      ca = Math.sign(ca) * Math.abs(ca) ** (1 - sq);
      sa = Math.sign(sa) * Math.abs(sa) ** (1 - sq);
    }
    R.push({ a, ca, sa, p: madd(madd(c, S, ca * rs), U, sa * (sa > 0 ? ru : rd)) });
  }
  return R;
};
const axes = (d) => {
  const S = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
  return [S, cross(S, d)];
};

function softFloor(y, fl, s = 0.0012) {
  return y < fl + s ? fl + s * Math.exp((y - fl - s) / s) : y;
}

function claw(mb, base, dir, down, Lc, rc, bind, art) {
  const S = norm(cross(dir, scale(down, -1))),
    D = norm(cross(S, dir));
  const us = [0, 0.3, 0.55, 0.78, 0.93, 1];
  const at = (u) => madd(madd(base, dir, Lc * u), D, -Lc * 0.28 * u * u);
  const rings = us.map((u) => {
    const t = norm(sub(at(Math.min(1, u + 0.05)), at(Math.max(0, u - 0.05)))),
      U = cross(S, t),
      r = rc * Math.max(0.06, (1 - u) ** 0.8);
    return ring(at(u), S, U, 6, r * 0.62, r * 1.15, r * 0.95).map((v) => v.p);
  });
  mb.tube(rings, (i) => ({ kind: 'claw', u: us[i], bind, art }));
}

function pad(mb, c, out, along, ra, rs, depth, bind, art) {
  const S = norm(cross(out, along)),
    A = cross(S, out),
    n = 10;
  const rings = [
    [-1, 0.7],
    [0, 1],
    [0.6, 0.8],
    [1, 0.25],
  ].map(([h, r]) =>
    Array.from({ length: n }, (_, j) => {
      const a = (j / n) * Math.PI * 2;
      return madd(madd(madd(c, out, h * depth), A, Math.cos(a) * ra * r), S, Math.sin(a) * rs * r);
    }),
  );
  mb.tube(rings, () => ({ kind: 'pad', bind, art }), { capEnd: true });
}

export function addToes(mb, paw) {
  const toeBind = [2, 3, 1];
  for (const t of paw.toes) {
    const curls = toePose(t, paw, -1),
      splays = toePose(t, paw, 1);
    const art = (u, under = 0) => ({ curl: (p) => curls(p, u, under), splay: (p) => splays(p, u) });
    const path = [t.root, ...t.J];
    const C = (u) => catmull(path, (u + 1) / 4);
    const dirAt = (u) => {
      const d = norm(sub(C(Math.min(3, u + 0.3)), C(u - 0.3)));
      return norm([d[0], d[1] * lerp(1, 0.75, ss(2, 3, u)), d[2]]);
    };
    const depth = (c, u, r) =>
      lerp(r, clamp((c[1] - paw.sole) * 1.15, r, r * 1.6), ss(0.3, 1.6, u)) * lerp(1, 0.85, ss(2.6, 3, u));
    const us = [-0.8, -0.4, 0.1, 0.5, 0.8, 1.05, 1.3, 1.6, 1.95, 2.3, 2.65, 3.0];
    const n = 10,
      rings = [],
      info = [];
    const rad = (u) => t.r * keyedR(u);
    for (const u of us) {
      const c = C(u),
        d = dirAt(u),
        [S, U] = axes(d),
        r = rad(u);
      info.push({ u, d });
      rings.push(ring(c, S, U, n, r * 0.97, r, depth(c, u, r), 0.15));
    }
    const dE = dirAt(3),
      [S3, U3] = axes(dE),
      r3 = rad(3),
      rd3 = depth(t.J[3], 3, r3);
    for (const a of [0.5, 0.95, 1.35]) {
      const s = Math.cos(a);
      info.push({ u: 3 + a * 0.3, d: dE });
      rings.push(ring(madd(t.J[3], dE, Math.sin(a) * r3 * 1.15), S3, U3, n, r3 * 0.97 * s, r3 * s, rd3 * s, 0.15));
    }
    const RP = rings.map((R) => R.map((v) => [v.p[0], softFloor(v.p[1], paw.sole + 0.0005, 0.0018), v.p[2]]));
    mb.tube(
      RP,
      (i, j, p) => {
        const v = rings[i][j],
          { u, d } = info[i];
        const facing = t.mid ? 1 : v.ca * t.sd < 0 ? 1 : 0.25;
        const groove = Math.abs(v.ca) * facing;
        const b = u < 0.4 ? null : toeBind;
        return {
          kind: 'toe',
          u,
          crown: v.sa - 1.0 * groove,
          groove,
          under: Math.max(0, -v.sa),
          d,
          bind: b,
          art: u > 0 ? art(u, Math.max(0, -v.sa)) : null,
        };
      },
      { capEnd: true },
    );
    const base = madd(madd(t.J[3], U3, t.r * 0.4), dE, t.r * 0.4);
    const cd = norm([dE[0], -0.55, dE[2]]);
    claw(mb, base, cd, [0, -1, 0], t.r * (t.mid ? 1.4 : 1.25), t.r * 0.36, toeBind, art(3));
    const pc = mix3(RP[9][8], RP[9][7], 0.5);
    pad(
      mb,
      [pc[0], Math.max(pc[1], paw.sole + 0.0006) + 0.0012, pc[2]],
      [0, -1, 0],
      norm([dE[0], 0, dE[2]]),
      t.r * 0.7,
      t.r * 0.45,
      0.0015,
      toeBind,
      art(2.3, 1),
    );
  }
}

function keyedR(u) {
  const kn = Math.exp(-(((u - 1.0) / 0.35) ** 2)),
    tip = Math.exp(-(((u - 2.6) / 0.5) ** 2));
  return lerp(0.75, 1.03, ss(-0.6, 0.9, u)) + 0.06 * kn + 0.08 * tip - 0.1 * ss(2.6, 3, u);
}

export function addDewclaw(mb, mc, k) {
  const mm = (v) => v * 0.001 * k;
  const A = mc.at(0.26, -3.0, -4.0),
    B = mc.at(0.46, -6.0, -11.0),
    C = mc.at(0.6, -7.4, -12.6);
  const bind = null,
    pts = [A, B, C],
    r = mm(2.8);
  const T = norm(sub(C, B)),
    N0 = norm(cross(T, [1, 0, 0])),
    S = cross(N0, T);
  const st = [
    [0, 1.3, 0],
    [0.35, 1.25, 0],
    [0.7, 1.05, 0],
    [1, 0.9, 0],
    [1, 0.6, 0.6],
    [1, 0.15, 0.95],
  ];
  const rings = st.map(([u, g, e]) => {
    const c = madd(catmull(pts, u), T, e * r);
    return ring(c, S, cross(S, norm(sub(C, A))), 8, r * g, r * g, r * g).map((v) => v.p);
  });
  mb.tube(rings, () => ({ kind: 'skin', bind }), { capEnd: true });
  claw(mb, madd(C, T, r * 0.5), norm(add(T, [-0.1, 0, 0.35])), [0, 0, 1], mm(4.5), mm(1.35), bind, null);
}

export function makeArticulation(moved, mesh, meshId, skel, legNames) {
  const n = moved.length,
    index = new Uint32Array(n),
    leg = new Uint8Array(n);
  const curl = new Float32Array(n * 3),
    splay = new Float32Array(n * 3),
    rest = new Float32Array(n * 3);
  moved.forEach((m, q) => {
    index[q] = m.i;
    leg[q] = m.leg;
    const a = m.art.curl(m.p),
      b = m.art.splay(m.p);
    for (let c = 0; c < 3; c++) {
      const s = c === 2 ? m.side : 1;
      rest[q * 3 + c] = m.p[c] * s;
      curl[q * 3 + c] = (a[c] - m.p[c]) * s;
      splay[q * 3 + c] = (b[c] - m.p[c]) * s;
    }
  });
  const restLoad = 0.5;
  const read = (loads, out = [0, 0, 0, 0]) => {
    for (let i = 0; i < 4; i++) {
      const v = typeof loads === 'number' ? loads : (loads[legNames[i]] ?? loads[i] ?? restLoad);
      out[i] = clamp((v - restLoad) / (v > restLoad ? 1 - restLoad : restLoad), -1, 1);
    }
    return out;
  };
  const tmp = [0, 0, 0, 0];
  const articulate = (loads, out = new Float32Array(n * 3)) => {
    const w = read(loads, tmp);
    for (let q = 0; q < n; q++) {
      const c = w[leg[q]],
        T = c > 0 ? splay : curl,
        g = Math.abs(c);
      out[q * 3] = T[q * 3] * g;
      out[q * 3 + 1] = T[q * 3 + 1] * g;
      out[q * 3 + 2] = T[q * 3 + 2] * g;
    }
    return out;
  };
  const busy = new Uint8Array(mesh.count);
  for (const i of index) busy[i] = 1;
  let p0 = 0,
    p1 = mesh.count - 1;
  while (busy[p0]) p0++;
  while (busy[p1]) p1--;
  const same = (d, v, i, st) =>
    d[v * st] === mesh.pos[i * 3] && d[v * st + 1] === mesh.pos[i * 3 + 1] && d[v * st + 2] === mesh.pos[i * 3 + 2];
  const locate = (data, stride = 20) => {
    for (let v = data.length / stride - mesh.count; v >= 0; v--)
      if (same(data, v + p0, p0, stride) && same(data, v + p1, p1, stride)) return v;
    return -1;
  };
  let cached = -1,
    cachedFor = null;
  const buf = new Float32Array(n * 3);
  const apply = (data, loads, { stride = 20, base } = {}) => {
    if (base === undefined) {
      if (cachedFor !== data) {
        cached = locate(data, stride);
        cachedFor = data;
      }
      base = cached;
    }
    if (base < 0) return false;
    articulate(loads, buf);
    for (let q = 0; q < n; q++) {
      const o = (base + index[q]) * stride;
      data[o] = rest[q * 3] + buf[q * 3];
      data[o + 1] = rest[q * 3 + 1] + buf[q * 3 + 1];
      data[o + 2] = rest[q * 3 + 2] + buf[q * 3 + 2];
    }
    return true;
  };
  const loadAt = (events, t, ease = 0.07) => {
    const out = { FL: 0, FR: 0, HL: 0, HR: 0 };
    for (const e of events) {
      if (e.kind !== 'paw' || !(e.leg in out) || t < e.t0 - ease || t > e.t1 + 1.5 * ease) continue;
      const k = ss(e.t0 - ease, e.t0 + ease * 0.3, t) * (1 - ss(e.t1 - ease * 0.4, e.t1 + ease * 1.5, t));
      out[e.leg] = Math.max(out[e.leg], k * clamp(0.75 + 0.4 * (e.strength ?? 0.5), 0, 1));
    }
    return out;
  };
  const estimateLoad = (M) => {
    const out = {};
    for (const l of legNames) {
      const ch = skel.legs[l].chain;
      out[l] = ss(0.9, 0.995, M[ch[ch.length - 1] * 16 + 5]);
    }
    return out;
  };
  const corrective = (body, events = []) => {
    const base = locate(body.data),
      nv = body.vertexCount;
    if (base < 0) return null;
    const idx = new Uint16Array(nv * 2),
      delta = new Float32Array(nv * 6);
    for (let q = 0; q < n; q++) {
      const v = base + index[q];
      idx[v * 2] = leg[q] * 2;
      idx[v * 2 + 1] = leg[q] * 2 + 1;
      delta.set(curl.subarray(q * 3, q * 3 + 3), v * 6);
      delta.set(splay.subarray(q * 3, q * 3 + 3), v * 6 + 3);
    }
    const timed = events.some((e) => e.kind === 'paw');
    return {
      name: 'toes',
      drivers: 8,
      influences: 2,
      index: idx,
      delta,
      priority: 2,
      weights(t, M, out) {
        const w = read(timed ? loadAt(events, t) : estimateLoad(M), tmp);
        for (let i = 0; i < 4; i++) {
          out[i * 2] = Math.max(0, -w[i]);
          out[i * 2 + 1] = Math.max(0, w[i]);
        }
      },
    };
  };
  return {
    count: n,
    legNames,
    index,
    leg,
    rest,
    curl,
    splay,
    restLoad,
    mesh: meshId,
    articulate,
    apply,
    locate,
    loadAt,
    estimateLoad,
    corrective,
  };
}
