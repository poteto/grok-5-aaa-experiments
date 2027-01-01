import { BEATS } from '../../world/layout.js';
import { rng, smoothstep, clamp } from '../../engine/math.js';

const G = 9.81;

export function ballistic(p0, v0, k, w, t, out) {
  const e = Math.exp(-k * t),
    f = (1 - e) / k;
  const tx = w[0],
    ty = w[1] - G / k,
    tz = w[2];
  out[0] = p0[0] + tx * t + (v0[0] - tx) * f;
  out[1] = p0[1] + ty * t + (v0[1] - ty) * f;
  out[2] = p0[2] + tz * t + (v0[2] - tz) * f;
  return out;
}

function landTime(p0, v0, k, w, terrain, maxT) {
  const o = [0, 0, 0];
  let prev = 0;
  for (let t = 0.02; t < maxT; t += 0.02) {
    ballistic(p0, v0, k, w, t, o);
    if (o[1] < terrain.height(o[0], o[2]) && t > 0.05) {
      let a = prev,
        b = t;
      for (let i = 0; i < 12; i++) {
        const m = (a + b) / 2;
        ballistic(p0, v0, k, w, m, o);
        if (o[1] < terrain.height(o[0], o[2])) b = m;
        else a = m;
      }
      return b;
    }
    prev = t;
  }
  return maxT;
}

export function buildSpray(world, track, terrain, seed, windRef) {
  let R = rng(seed * 31 + 7);
  const fox = world.fox;
  const parts = [];
  const chunks = [];
  const bursts = [];
  if (!fox) return { parts, chunks, bursts };
  const addBurst = (b) => {
    b.id = bursts.length;
    b.kernels = [];
    bursts.push(b);
    return b;
  };
  const spawn = (b, kind, p0, v0, size, opts = {}) => {
    const k =
      opts.k ||
      (kind === 1
        ? R.range(0.6, 1.4)
        : kind === 2
          ? R.range(5, 8)
          : 9.81 / (opts.vt || (R() < 0.35 ? R.range(0.6, 1.1) : R.range(1.4, 3.0))));
    const P = {
      kind,
      t0: b.t + (opts.delay || 0),
      p0,
      v0,
      k,
      size,
      seed: R(),
      spin: [R.gauss(), R.gauss(), R.gauss()],
      life: opts.life || 3,
      b: b.id,
      glint: R(),
      quick: !!opts.quick,
      soft: !!opts.soft,
      fine: !!opts.fine,
    };
    P.tl = landTime(p0, v0, k, windRef, terrain, kind === 1 ? 3 : 4);
    parts.push(P);
    return P;
  };
  let hole = null;
  const chunk = (b, t0, p0, v0, size, opts = {}) => {
    const C = R;
    const k = opts.k || clamp(0.012 / size, 0.3, 2.0) * C.range(0.8, 1.2);
    const slab = C();
    const P = {
      t0,
      p0,
      v0,
      k,
      size,
      seed: C(),
      glint: C(),
      spin: [C.gauss(), C.gauss(), C.gauss()],
      b: b.id,
      rate: C.range(4, 14) * (size > 0.01 ? 0.7 : 1.2),
      scale: [1 + 0.5 * slab * C(), 1 - 0.35 * slab, C.range(0.85, 1.1)],
      sink: opts.sink ?? 0.5,
      lift: 0.2,
      soft: b.kind === 'impact',
    };
    P.tl = Math.max(landTime(p0, v0, k, windRef, terrain, 2.5), 0.05);
    if (hole) {
      const e = ballistic(p0, v0, k, windRef, P.tl, [0, 0, 0]);
      if (Math.hypot(e[0] - hole[0], e[2] - hole[1]) < hole[2]) P.sink = 0.04;
    }
    P.life = Math.min(opts.life || 3, P.tl + P.sink);
    chunks.push(P);
    return P;
  };
  const powder = (b, o) =>
    b.kernels.push({ k: 6, vt: 0.5, r0: 0.03, r1: 0.08, mass: 1, life: 1, wind: 0.5, seed: R(), ...o });
  const imp =
    fox.impact ||
    (fox.contactEvents || [])
      .filter((e) => e.kind === 'impact')
      .map((e) => ({
        t: e.t0,
        position: [e.x, e.y ?? terrain.height(e.x, e.z), e.z],
        velocity: [e.dir?.[0] * 2 || 0, -3, e.dir?.[1] * 2 || 0],
        strength: e.strength ?? 1,
      }))[0];
  const impacts = [];
  if (imp) impacts.push(imp);
  for (const e of fox.contactEvents || [])
    if (e.kind === 'impact' && imp && Math.abs(e.t0 - imp.t) > 0.3)
      impacts.push({
        t: e.t0,
        position: [e.x, terrain.height(e.x, e.z), e.z],
        velocity: [(e.dir?.[0] || 0) * 2, -3, (e.dir?.[1] || 0) * 2],
        strength: e.strength ?? 1,
        radius: e.radius,
      });
  let impactBurst = null;
  for (const I of impacts) {
    const p = I.position,
      v = I.velocity || [1.5, -3, 0];
    const sp = Math.hypot(...v) || 3;
    const str = clamp((I.strength ?? 1) * Math.pow(sp / 3.0, 0.5), 0.5, 1.4);
    let hx = v[0],
      hz = v[2];
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl;
    hz /= hl;
    const gy = terrain.height(p[0], p[2]);
    const b = addBurst({ t: I.t, p: [p[0], gy, p[2]], kind: 'impact', str, life: 2.5, hx, hz });
    if (!impactBurst) impactBurst = b;
    const ev = (fox.contactEvents || []).find((e) => e.kind === 'impact' && Math.abs(e.t0 - I.t) < 0.05);
    const rad = I.radius || ev?.radius || 0.15;
    const pen = clamp(ev ? ev.t1 - ev.t0 : 0.15, 0.08, 0.25);
    const oblique = clamp(hl / sp, 0, 1) * 0.6;
    const head = Math.atan2(hz, hx);
    const bev = (fox.contactEvents || []).find((e) => e.kind === 'body' && Math.abs(e.t0 - I.t) < 0.5);
    const rim = clamp(Math.max((ev?.radius || rad) * 1.2, (bev?.radius || 0) * 1.3) + 0.06, 0.16, 0.42);
    if (!hole) hole = [p[0], p[2], rim * 0.8];
    b.rim = rim;
    const jets = [];
    const nJ = 11;
    for (let j = 0; j < nJ; j++) {
      const x = ((j + 0.5 + R.range(-0.6, 0.6)) / nJ - 0.5) * 2,
        rel = Math.sign(x) * Math.pow(Math.abs(x), 1.1) * 2.6;
      jets.push({
        rel,
        a: head + rel,
        s: R.range(0.7, 1.3),
        e: R.range(-10, 10),
        w: R.range(0.1, 0.3),
        d: Math.pow(R(), 1.5) * pen * 0.5,
      });
    }
    const ejecta = (speed, jetBias = 0.5, spread = 2.6, fixed, out = 0, e0 = 55) => {
      const J = jets[Math.floor(R() * nJ)];
      const inJet = fixed === undefined && R() < jetBias;
      const rel =
        fixed ?? clamp(((inJet ? J.rel + R.gauss() * J.w : (R() * 2 - 1) * 2.6) * spread) / 2.6, -spread, spread);
      const ang = head + rel;
      const rx = Math.cos(ang),
        rz = Math.sin(ang);
      const down = Math.cos(rel);
      const flank = 1 - Math.max(down, 0);
      const elev =
        (clamp(
          e0 -
            8 * oblique * Math.max(down, 0) -
            (8 + 4 * out) * flank +
            (inJet ? J.e : 0) +
            R.gauss() * (fixed === undefined ? 10 - 3 * out : 3),
          30,
          74,
        ) *
          Math.PI) /
        180;
      const s =
        speed *
        (fixed === undefined ? J.s * (0.5 + 0.95 * Math.pow(R(), 1.2)) : R.range(0.9, 1.1)) *
        (1 + (0.3 - 0.2 * out) * oblique * down);
      const delay = Math.min(pen, (inJet ? J.d : 0) + Math.pow(R(), 1.8) * pen * (inJet ? 0.6 : 1));
      const r0 = rim * R.range(0.4 + 0.15 * out, 0.8 + 0.05 * out);
      const push = Math.min(hl, 2.5) * 0.12 * flank * out;
      return {
        down,
        delay,
        p0: [p[0] + rx * r0, gy + 0.012, p[2] + rz * r0],
        v: [rx * Math.cos(elev) * s + hx * push, Math.sin(elev) * s, rz * Math.cos(elev) * s + hz * push],
      };
    };
    const jit = (v, s) => [v[0] + R.gauss() * s, v[1] + R.gauss() * s, v[2] + R.gauss() * s];
    const nCl = Math.round(56 * str),
      nBig = 9;
    for (let i = 0; i < nCl; i++) {
      const big = i < nBig;
      const u = big ? 0.6 + (0.4 * (((i * 4) % nBig) + R())) / nBig : Math.pow(R(), 1.8) * 0.75;
      const size = 0.003 + (big ? 0.011 : 0.014) * u;
      const slot = big ? ((i + R.range(0.1, 0.9)) / nBig - 0.5) * 4.8 : undefined;
      const E = big
        ? ejecta(1.75 * str * (0.85 + (0.3 * ((i * 5) % nBig)) / nBig), 0, 2.6, slot, 1, i % 2 ? 62 : 50)
        : ejecta(1.85 * str * (1.15 - 0.2 * u), 0.45, 2.4, undefined, 1);
      const delay = big ? R.range(0.0, 0.07) : E.delay;
      chunk(b, I.t + delay, E.p0, E.v, size, { sink: R.range(0.5, 0.9) });
      if (u > 0.3) {
        for (let c = 0, m = 1 + Math.floor(R() * 3); c < m; c++)
          chunk(b, I.t + delay + R() * 0.02, E.p0, jit(E.v, 0.14), Math.max(0.0018, size * R.range(0.25, 0.5)), {
            sink: 0.4,
          });
        for (let c = 0; c < 8; c++)
          spawn(b, 0, E.p0, jit(E.v, 0.2), R.range(0.0012, 0.0026), {
            delay: delay + R() * 0.03,
            life: R.range(0.6, 1.0),
            vt: R.range(2.5, 5),
          });
      }
    }
    for (let i = 0, n = Math.round(55 * str); i < n; i++) {
      const E = ejecta(1.8 * str, 0.5, 2.5, undefined, 0.7);
      spawn(b, 1, E.p0, E.v, 0.0025 + 0.0045 * R() * R(), {
        delay: E.delay,
        life: 1.1,
        k: R.range(0.8, 1.6),
        soft: true,
      });
    }
    const nSp = Math.round(300 * str);
    for (let i = 0; i < nSp; i++) {
      const E = ejecta(1.85 * str, 0.6, 2.7, undefined, 0.4);
      spawn(b, 0, E.p0, E.v, 0.0012 + 0.003 * Math.pow(R(), 3), {
        delay: R() * 0.04,
        life: R.range(0.45, 0.9),
        soft: i % 2 === 0,
      });
    }
    const nGr = Math.round(1300 * str);
    for (let i = 0; i < nGr; i++) {
      const E = ejecta(1.85 * str, 0.65, 2.6, undefined, 0.4);
      spawn(b, 0, E.p0, E.v, 0.001 + 0.003 * Math.pow(R(), 4), {
        delay: E.delay,
        life: R.range(0.5, 1.0),
        soft: i % 2 === 0,
      });
    }
    const nFl = Math.round(130 * str);
    for (let i = 0; i < nFl; i++) {
      const E = ejecta(1.65 * str, 0.7, 2.5, undefined, 0.6);
      spawn(b, 2, E.p0, E.v, 0.004 + 0.007 * Math.pow(R(), 1.5), {
        delay: E.delay,
        life: R.range(0.45, 0.9),
        soft: true,
      });
    }
    for (let j = 0; j < nJ; j++) {
      const J = jets[j];
      const rx = Math.cos(J.a),
        rz = Math.sin(J.a);
      const down = rx * hx + rz * hz;
      const elev = ((52 - 10 * oblique * Math.max(down, 0) + J.e * 0.6) * Math.PI) / 180;
      const top = 1.35 * str * clamp(J.s, 0.85, 1.1) * R.range(0.9, 1.1) * (1 + 0.15 * oblique * down);
      const k = R.range(5.5, 7),
        r0 = rad * R.range(0.6, 0.9),
        t0 = I.t + J.d * 1.3;
      for (let c = 0; c < 3; c++) {
        const u = 0.4 + 0.3 * c,
          sp1 = top * u;
        powder(b, {
          t0: t0 + (1 - u) * 0.05,
          p0: [p[0] + rx * r0 + R.gauss() * 0.015, gy + 0.03, p[2] + rz * r0 + R.gauss() * 0.015],
          v0: [rx * Math.cos(elev) * sp1, Math.sin(elev) * sp1, rz * Math.cos(elev) * sp1],
          k,
          vt: R.range(0.5, 0.9),
          r0: 0.035,
          r1: R.range(0.07, 0.09) * (1.15 - 0.3 * u) * str,
          mass: R.range(0.2, 0.3) * (1.3 - 0.8 * u),
          life: R.range(0.7, 0.9) * (1.05 - 0.2 * u),
        });
      }
    }
    {
      const R0 = R;
      R = rng(seed * 53 + 11 + b.id);
      const t2 = clamp(bev ? bev.t0 - I.t : 0.18, 0.14, 0.24);
      const late = (speed, fixed, e0 = 60) => {
        const E = ejecta(speed * str, 0.6, 2.2, fixed, 1, e0);
        E.delay = t2 + 0.02 + Math.pow(R(), 1.2) * 0.2;
        const k = 1.15;
        E.p0 = [p[0] + (E.p0[0] - p[0]) * k, E.p0[1], p[2] + (E.p0[2] - p[2]) * k];
        return E;
      };
      const n2 = Math.round(30 * str),
        nB2 = 7;
      for (let i = 0; i < n2; i++) {
        const big = i < nB2;
        const u = big ? 0.55 + (0.45 * (((i * 3) % nB2) + R())) / nB2 : Math.pow(R(), 1.6) * 0.7;
        const size = 0.003 + 0.01 * u;
        const E = late(
          big ? R.range(1.9, 2.2) : 2.0,
          big ? ((i + R.range(0.1, 0.9)) / nB2 - 0.5) * 4.2 : undefined,
          big ? (i % 2 ? 68 : 58) : 62,
        );
        chunk(b, I.t + E.delay, E.p0, E.v, size, { sink: R.range(0.5, 0.9) });
        if (u > 0.35) {
          chunk(b, I.t + E.delay, E.p0, jit(E.v, 0.14), Math.max(0.0018, size * R.range(0.25, 0.45)), { sink: 0.4 });
          for (let c = 0; c < 6; c++)
            spawn(b, 0, E.p0, jit(E.v, 0.2), R.range(0.0012, 0.0026), {
              delay: E.delay + R() * 0.03,
              life: R.range(0.6, 0.9),
              vt: R.range(2.5, 5),
            });
        }
      }
      for (let i = 0, n = Math.round(30 * str); i < n; i++) {
        const E = late(2.0, undefined, 62);
        spawn(b, 1, E.p0, E.v, 0.0025 + 0.004 * R() * R(), {
          delay: E.delay,
          life: 1.0,
          k: R.range(0.8, 1.6),
          soft: true,
        });
      }
      for (let i = 0, n = Math.round(800 * str); i < n; i++) {
        const E = late(2.15, undefined, 62);
        spawn(b, 0, E.p0, E.v, 0.0011 + 0.003 * Math.pow(R(), 3.5), {
          delay: E.delay,
          life: R.range(0.5, 0.9),
          vt: R.range(1.6, 3.5),
          soft: i % 2 === 0,
        });
      }
      for (let i = 0, n = Math.round(70 * str); i < n; i++) {
        const E = late(2.2, undefined, 62);
        spawn(b, 2, E.p0, E.v, 0.004 + 0.007 * Math.pow(R(), 1.5), {
          delay: E.delay,
          life: R.range(0.5, 0.8),
          soft: true,
        });
      }
      for (let j = 0; j < nJ; j++) {
        const J = jets[j];
        if (Math.abs(J.rel) > 2.0) continue;
        const rx = Math.cos(J.a),
          rz = Math.sin(J.a),
          r0 = rim * R.range(0.7, 0.95),
          t0 = I.t + t2 + R() * 0.12;
        for (let c = 0; c < 2; c++) {
          const u = 0.6 + 0.4 * c,
            sp1 = 1.4 * str * clamp(J.s, 0.85, 1.1) * u;
          powder(b, {
            t0,
            p0: [p[0] + rx * r0, gy + 0.03, p[2] + rz * r0],
            v0: [rx * 0.6 * sp1, 0.8 * sp1, rz * 0.6 * sp1],
            k: 6,
            vt: 0.6,
            r0: 0.035,
            r1: R.range(0.07, 0.09) * str * (1.1 - 0.2 * c),
            mass: R.range(0.22, 0.3) * (1 - 0.3 * c),
            life: R.range(0.55, 0.7),
          });
        }
      }
      R = R0;
    }
    for (let i = 0; i < 6; i++) {
      const a = ((i + R()) / 6) * Math.PI * 2,
        r0 = rad * R.range(0.2, 0.6);
      powder(b, {
        t0: I.t + 0.01 + R() * pen * 0.8,
        p0: [p[0] + Math.cos(a) * r0, gy + 0.04, p[2] + Math.sin(a) * r0],
        v0: [Math.cos(a) * 0.3, R.range(0.4, 0.7) * str, Math.sin(a) * 0.3],
        k: 6,
        vt: 0.5,
        r0: 0.045,
        r1: R.range(0.08, 0.1) * str,
        mass: R.range(0.12, 0.18),
        life: R.range(0.7, 0.85),
      });
    }
    for (let i = 0; i < 8; i++) {
      const a = ((i + R()) / 8) * Math.PI * 2,
        s = R.range(0.4, 0.7) * str;
      powder(b, {
        t0: I.t + R() * pen,
        p0: [p[0] + Math.cos(a) * rad * 0.7, gy + 0.02, p[2] + Math.sin(a) * rad * 0.7],
        v0: [Math.cos(a) * s, R.range(0.1, 0.3), Math.sin(a) * s],
        k: 5,
        vt: 0.3,
        r0: 0.03,
        r1: R.range(0.06, 0.08) * str,
        mass: R.range(0.22, 0.3),
        life: R.range(0.6, 0.85),
      });
    }
  }
  for (const b of bursts) {
    if (b.kind !== 'impact') continue;
    const { hx, hz, rim } = b;
    const spread = (P, rMin, outK, upK, minH, wrap = 1.3) => {
      let dx = P.p0[0] - b.p[0],
        dz = P.p0[2] - b.p[2];
      const d = Math.hypot(dx, dz);
      if (d < 1e-4) {
        dx = hx;
        dz = hz;
      } else {
        dx /= d;
        dz /= d;
      }
      const rel0 = Math.atan2(hx * dz - hz * dx, dx * hx + dz * hz);
      const a0 = Math.abs(rel0);
      const a1 = a0 < 2.0 ? 0.1 + 1.15 * Math.pow(a0 / 2.0, 0.9) : 1.25 + (a0 - 2.0) * wrap;
      const j1 = ((P.seed * 7.31) % 1) - 0.5,
        j2 = (P.seed * 13.7) % 1;
      const rel = (rel0 < 0 ? -1 : 1) * a1 + j1 * 0.3,
        c = Math.cos(rel),
        s = Math.sin(rel);
      const ox = hx * c - hz * s,
        oz = hz * c + hx * s;
      const r = rim * (rMin - 0.15 + 0.3 * smoothstep(1.1, 2.0, a1) + 0.2 * j2) + d * 0.4;
      const x = b.p[0] + ox * r,
        z = b.p[2] + oz * r;
      P.p0 = [x, Math.max(P.p0[1], terrain.height(x, z) + 0.012), z];
      const hs = Math.hypot(Math.hypot(P.v0[0], P.v0[2]) * outK, minH * (0.6 + 0.8 * ((P.seed * 3.3) % 1)));
      P.v0 = [ox * hs, P.v0[1] * upK * (1 - 0.45 * smoothstep(1.1, 2.0, a1)), oz * hs];
    };
    for (const K of b.kernels) {
      spread(K, 0.65, 1.5, 1.3, 0.8 * b.str, 0.1);
      K.r1 *= 1.1;
      K.mass *= 1.15;
    }
    for (const P of parts)
      if (P.b === b.id) {
        spread(P, 0.55, P.kind === 1 ? 1.15 : 1.3, 1.05, 0.5);
        if (P.kind === 1) P.size *= 0.8;
        P.tl = landTime(P.p0, P.v0, P.k, windRef, terrain, P.kind === 1 ? 3 : 4);
      }
    for (const P of chunks)
      if (P.b === b.id) {
        spread(P, 0.6, 1.1, 0.9, 0.6);
        P.size = P.size > 0.004 ? 0.004 + (P.size - 0.004) * 0.5 : P.size;
        P.tl = Math.max(landTime(P.p0, P.v0, P.k, windRef, terrain, 2.5), 0.05);
        P.life = Math.min(3, P.tl + P.sink);
      }
  }
  const nearImpact = (e) =>
    impactBurst &&
    Math.abs(e.t0 - impactBurst.t) < 1.5 &&
    Math.hypot(e.x - impactBurst.p[0], e.z - impactBurst.p[2]) < 0.8;
  const kick = (b, t, x, z, dx0, dz0, st, n, nPw, rad = 0.03) => {
    const gy = terrain.height(x, z);
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2;
      let dx = Math.cos(a) * 0.8 + dx0,
        dz = Math.sin(a) * 0.8 + dz0;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const s = R.range(0.3, 1.1) * st;
      const p0 = [x + dx * rad, gy + 0.005, z + dz * rad];
      const clump = R() < 0.12;
      const P = spawn(
        b,
        clump ? 1 : 0,
        p0,
        [dx * s * 0.7, s * R.range(0.6, 1.2), dz * s * 0.7],
        clump ? R.range(0.003, 0.007) : R.range(0.0012, 0.003),
        { life: 0.9 },
      );
      P.t0 = t + R() * 0.05;
    }
    for (let i = 0; i < nPw; i++) {
      const a = R() * Math.PI * 2;
      powder(b, {
        t0: t + R() * 0.04,
        p0: [x + Math.cos(a) * 0.02, gy + 0.02, z + Math.sin(a) * 0.02],
        v0: [Math.cos(a) * 0.25 + dx0 * 0.3, R.range(0.2, 0.45) * st, Math.sin(a) * 0.25 + dz0 * 0.3],
        k: 6,
        r0: 0.02,
        r1: R.range(0.04, 0.065) * Math.min(st, 1.2),
        mass: 0.3 * st,
        life: R.range(0.4, 0.65),
      });
    }
  };
  let pawCount = 0,
    lastPuff = -1e9;
  const takeoff = new Set();
  {
    const near = (fox.contactEvents || []).filter((e) => e.kind === 'paw' && Math.abs(e.t1 - BEATS.launch) < 0.25);
    let hindPaws = near.filter((e) => /^(h|r|b)/i.test(e.leg || ''));
    if (!hindPaws.length) hindPaws = [...near].sort((a, b) => b.t1 - a.t1).slice(0, 2);
    let spots = hindPaws.map((e) => {
      takeoff.add(e);
      const q = e.path?.length ? e.path[e.path.length - 1] : [e.t1, e.x, e.z];
      return { t: e.t1, x: q[1], z: q[2] };
    });
    const tv = track ? track.at('velocity', BEATS.launch) : [1, 2, 0];
    let fx = tv[0],
      fz = tv[2];
    const fl = Math.hypot(fx, fz);
    if (fl > 0.2) {
      fx /= fl;
      fz /= fl;
    } else {
      fx = hindPaws[0]?.dir?.[0] ?? 1;
      fz = hindPaws[0]?.dir?.[1] ?? 0;
    }
    if (!spots.length && track && Math.hypot(...tv) > 1) {
      const rt = track.at('root', BEATS.launch - 0.15);
      spots = [{ t: BEATS.launch, x: rt[0] - fx * 0.15, z: rt[2] - fz * 0.15 }];
    }
    if (spots.length) {
      const ts = Math.min(...spots.map((s) => s.t)) - 0.06;
      const cx = spots.reduce((m, s) => m + s.x, 0) / spots.length,
        cz = spots.reduce((m, s) => m + s.z, 0) / spots.length;
      const b = addBurst({ t: ts, p: [cx, terrain.height(cx, cz), cz], kind: 'takeoff', str: 1, life: 1.5 });
      const st = clamp(Math.hypot(...tv) / 2.8, 0.7, 1.3);
      const share = 1 / Math.sqrt(spots.length);
      for (const S of spots) {
        const gy = terrain.height(S.x, S.z);
        const throwV = (speed, spread, e0 = 18, e1 = 46) => {
          const back = R.range(0.6, 1.2),
            side = R.gauss() * spread;
          const h = Math.hypot(back, side) || 1,
            el = (R.range(e0, e1) * Math.PI) / 180,
            hs = (Math.cos(el) * speed) / h;
          return [(-fx * back - fz * side) * hs, Math.sin(el) * speed, (-fz * back + fx * side) * hs];
        };
        const n = Math.round(420 * share);
        for (let i = 0; i < n; i++) {
          const u = R(),
            kind = u < 0.1 ? 1 : u < 0.22 ? 2 : 0;
          const s = st * (0.8 + 1.6 * Math.pow(R(), 1.2)) * (kind === 1 ? 0.75 : 1);
          const size =
            kind === 1
              ? 0.002 + 0.004 * Math.pow(R(), 2.5)
              : kind === 2
                ? 0.005 + 0.006 * R()
                : 0.0016 + 0.003 * Math.pow(R(), 2.5);
          const P = spawn(b, kind, [S.x + R.gauss() * 0.02, gy + 0.015, S.z + R.gauss() * 0.02], throwV(s, 0.6), size, {
            life: kind === 2 ? R.range(0.35, 0.6) : R.range(0.45, 0.75),
            vt: R.range(1.4, 3.2),
            soft: kind !== 1,
            quick: true,
          });
          P.t0 = S.t - 0.06 + Math.pow(R(), 1.3) * 0.1;
        }
        for (let i = 0; i < 6; i++) {
          const u = 0.3 + (0.7 * (i + R())) / 6;
          powder(b, {
            t0: S.t - 0.05 + R() * 0.08,
            p0: [S.x - fx * 0.02 + R.gauss() * 0.02, gy + 0.025, S.z - fz * 0.02 + R.gauss() * 0.02],
            v0: throwV(2.2 * st * u, 0.6, 12, 32),
            k: 6,
            vt: 0.8,
            r0: 0.03,
            r1: R.range(0.055, 0.075),
            mass: R.range(0.2, 0.28) * (1.2 - 0.5 * u) * (0.5 + 0.5 * share),
            life: R.range(0.42, 0.55),
          });
        }
      }
      pawCount++;
    }
  }
  for (const e of [...(fox.contactEvents || [])].sort((a, b) => a.t0 - b.t0)) {
    if (e.kind !== 'paw' && e.kind !== 'body') continue;
    const dx0 = e.dir?.[0] ?? 1,
      dz0 = e.dir?.[1] ?? 0;
    const gy = terrain.height(e.x, e.z);
    if (e.kind === 'body') {
      const b = nearImpact(e) ? impactBurst : addBurst({ t: e.t0, p: [e.x, gy, e.z], kind: 'paw', str: 1, life: 1.6 });
      const path = e.path?.length ? e.path : [[e.t0, e.x, e.z]];
      for (let q = 0, st = Math.ceil(path.length / 4); q < path.length; q += st) {
        const [t, x, z] = path[q];
        for (const sd of [-1, 1]) {
          const rr = (e.radius || 0.12) * 1.3,
            sx = -dz0 * sd,
            sz = dx0 * sd;
          for (let i = 0; i < 2; i++) {
            const s = R.range(0.8, 1.5) * (e.strength ?? 1),
              f = R.range(0.3, 0.9);
            chunk(
              b,
              t + R() * 0.06,
              [x + sx * rr + dx0 * f * 0.1, gy + 0.01, z + sz * rr + dz0 * f * 0.1],
              [(sx + dx0 * f) * s * 0.8, s * R.range(0.4, 0.65), (sz + dz0 * f) * s * 0.8],
              0.003 + 0.006 * R() * R(),
            );
          }
          kick(b, t, x + sx * rr * 0.8, z + sz * rr * 0.8, sx * 1.5, sz * 1.5, 0.9 * (e.strength ?? 1), 20, 0, 0.04);
        }
      }
      continue;
    }
    const st0 = e.strength ?? 0.5;
    const hind = (e.leg || '')[0] === 'H';
    if (takeoff.has(e)) continue;
    if (e.path?.length > 1) {
      const b = nearImpact(e)
        ? impactBurst
        : addBurst({ t: e.t0, p: [e.x, gy, e.z], kind: 'paw', str: st0, life: 1.6 });
      for (let i = 0; i < e.path.length; i += 4) {
        const [t, x, z] = e.path[i];
        kick(b, t, x, z, -dx0, -dz0, 0.7 * st0, 10, 0);
      }
      pawCount++;
      continue;
    }
    const speed = track ? Math.hypot(...track.at('velocity', e.t0)) : 0.8;
    const hard = st0 * clamp(speed / 1.2, 0.6, 1.4) * clamp((e.depth ?? 0.05) / 0.06, 0.7, 1.4);
    if (hard >= 0.75) {
      if (e.t0 - lastPuff < 0.3 || R() < 0.25) continue;
      lastPuff = e.t0;
      const b = addBurst({ t: e.t0, p: [e.x, gy, e.z], kind: 'paw', str: hard, life: 1.2 });
      kick(b, e.t0, e.x, e.z, dx0 * 0.5, dz0 * 0.5, 0.8 * hard, Math.round(20 * hard), 1);
      pawCount++;
    } else if (!e.reg && speed > 0.3 && R() < 0.3) {
      const b = addBurst({ t: e.t0, p: [e.x, gy, e.z], kind: 'paw', str: hard, life: 1.2 });
      kick(b, e.t0, e.x, e.z, dx0 * 0.5, dz0 * 0.5, 0.6, 6, 0);
      pawCount++;
    }
  }
  let shakeEmitted = 0;
  if (track) shakeEmitted = buildShake(fox, track, terrain, R, addBurst, spawn, powder, seed, chunk);
  const o3 = [0, 0, 0];
  for (const P of parts) {
    P.tl = Math.max(P.tl, 0.05);
    ballistic(P.p0, P.v0, P.k, windRef, P.tl, o3);
    P.land = [o3[0], Math.max(o3[1], terrain.height(o3[0], o3[2])), o3[2]];
    if (P.kind === 0) P.life = Math.min(P.life, P.tl + 0.3);
    if (P.kind === 1) P.life = Math.min(P.life, P.tl + 0.5);
    if (P.quick) P.life = Math.min(P.life, P.tl + 0.05);
    if (P.kind === 2) P.life = Math.min(P.life, P.tl + 0.3);
  }
  parts.sort((a, b) => a.t0 - b.t0);
  for (const b of bursts) {
    b.tEnd = b.kernels.reduce((m, k) => Math.max(m, k.t0 + k.life), b.t);
    b.tStart = b.kernels.reduce((m, k) => Math.min(m, k.t0), b.t);
  }
  chunks.sort((a, b) => a.t0 - b.t0);
  return { parts, chunks, bursts, shakeEmitted, pawCount };
}

function buildShake(fox, track, terrain, R, addBurst, spawn, powder, seed, chunk) {
  const span = track.shakeSpan;
  const hasSig = !!span;
  const t0 = hasSig ? span[0] : BEATS.emerge,
    t1 = hasSig ? span[1] : BEATS.shakeEnd;
  const b = addBurst({ t: t0, p: track.at('head', t0), kind: 'shake', str: 1, life: 2.5 });
  const hz = 120;
  const n = Math.max(2, Math.ceil((t1 - t0) * hz));
  const w = new Float32Array(n);
  const lost = hasSig ? clamp(track.snowAt(t0) - track.snowAt(t1), 0, 1) : 0;
  const useSnow = hasSig && lost > 0.1;
  let wsum = 0;
  for (let i = 0; i < n; i++) {
    const t = t0 + i / hz;
    if (hasSig && !useSnow) {
      w[i] = track.shakeAt(t) * Math.exp(-1.5 * (t - t0));
    } else if (hasSig) {
      const loss = Math.max(0, track.snowAt(t - 0.03) - track.snowAt(t + 0.03)) / 0.06;
      w[i] = track.shakeAt(t) * (loss + 0.8 * track.snowAt(t));
    } else {
      const st = t - BEATS.emerge;
      w[i] = smoothstep(0.05, 0.18, st) * (1 - smoothstep(0.75, 1.25, st)) * Math.exp(-st * 1.5);
    }
    wsum += w[i];
  }
  if (wsum <= 0) return 0;
  const shed = useSnow ? clamp(lost / 0.8, 0.6, 1.25) : 1;
  const surf = headSurface(fox, seed);
  let emitted = 0;
  const release = (t, p0, v0, front = 1) => {
    const u = R();
    const sp = Math.min(Math.hypot(...v0), 2.0);
    const vel = (s, f0, f1) => {
      const f = R.range(f0, f1);
      return [v0[0] * f + R.gauss() * s, v0[1] * f + R.gauss() * s, v0[2] * f + R.gauss() * s];
    };
    const at = (s) => [p0[0] + R.gauss() * s, p0[1] + R.gauss() * s, p0[2] + R.gauss() * s];
    const add = (kind, size, life, s, o = 0.008) => {
      const P = spawn(b, kind, at(o), vel(s, 0.75, 1.15), size, {
        life,
        vt: R.range(1.0, 2.4),
        k: kind === 1 ? R.range(1.5, 3.0) : kind === 2 ? R.range(6, 10) : 0,
        quick: true,
        soft: true,
        fine: true,
      });
      P.t0 = t + R() / hz;
      emitted++;
    };
    const lump = (size, s, o = 0.006) => {
      chunk(b, t + R() / hz, at(o), vel(s, 0.7, 1.0), size, {
        sink: 0.1,
        k: R.range(1.8, 3.0),
        life: R.range(0.3, 0.5),
      });
      emitted++;
    };
    const grain = (s = 0.15 * sp + 0.08) => add(0, 0.0011 + 0.0028 * Math.pow(R(), 3.2), R.range(0.35, 0.65), s);
    const crumb = (sc = 1, s = 0.1 * sp + 0.06) =>
      add(1, (0.0015 + 0.0036 * Math.pow(R(), 2.6)) * sc, R.range(0.3, 0.55), s);
    const fleck = (big = 1) =>
      add(2, Math.min((0.0045 + 0.0125 * Math.pow(R(), 1.8)) * big, 0.017), R.range(0.3, 0.6), 0.1 * sp + 0.06);
    const heavy = 0.09 * front;
    if (u < heavy) {
      const size = 0.0022 + 0.0032 * Math.pow(R(), 2.2);
      lump(size, 0.03);
      for (let c = 0, m = 1 + Math.floor(R() * 3); c < m; c++)
        lump(Math.max(0.0011, size * R.range(0.3, 0.7)), 0.1, 0.008);
      for (let c = 0; c < 2; c++) crumb(1, 0.08);
      for (let c = 0; c < 6; c++) grain(0.1);
    } else if (u < 0.28) {
      const sc = R.range(0.7, 1.5) * (0.8 + 0.2 * front);
      if (R() < 0.25 * front) lump(R.range(0.0015, 0.0026), 0.05);
      for (let c = 0, m = 2 + Math.floor(R() * 4); c < m; c++) crumb(sc, 0.08 * sp + 0.06);
      for (let c = 0; c < 7; c++) grain(0.1 * sp + 0.06);
      if (R() < 0.5) fleck(1.2);
    } else if (u < 0.6) {
      fleck(R.range(0.7, 1.4));
      if (R() < 0.3) fleck(R.range(0.6, 1.1));
      if (R() < 0.3) crumb();
      grain();
      grain();
    } else {
      for (let c = 0, m = 3 + Math.floor(R() * 6); c < m; c++) grain();
    }
  };
  let total = 600 * shed;
  if (surf) {
    const N = surf.n,
      M = n + 4;
    const X = new Float32Array(M * N * 3),
      poses = [];
    const tmp = [0, 0, 0];
    for (let i = 0; i < M; i++) {
      const pose = surf.pose(t0 + (i - 2) / hz);
      poses.push(pose);
      for (let j = 0; j < N; j++) {
        surf.point(pose, j, tmp);
        X.set(tmp, (i * N + j) * 3);
      }
    }
    const vel = (i, j, o) => {
      const a = ((i - 1) * N + j) * 3,
        c = ((i + 1) * N + j) * 3;
      for (let k = 0; k < 3; k++) o[k] = ((X[c + k] - X[a + k]) * hz) / 2;
      return o;
    };
    const va = [0, 0, 0],
      vb = [0, 0, 0],
      v = [0, 0, 0],
      nrm = [0, 1, 0];
    const S = new Float32Array(n * N),
      A = new Float32Array(n * N),
      rowSum = new Float32Array(n);
    const speeds = [],
      pulls = [];
    for (let i = 0; i < n; i++) {
      if (w[i] <= 0) continue;
      for (let j = 0; j < N; j++) {
        vel(i + 2, j, v);
        vel(i + 1, j, va);
        vel(i + 3, j, vb);
        surf.normal(poses[i + 2], j, nrm);
        const ax = ((vb[0] - va[0]) * hz) / 2,
          ay = ((vb[1] - va[1]) * hz) / 2,
          az = ((vb[2] - va[2]) * hz) / 2;
        const pull = Math.max(0, -(ax * nrm[0] + ay * nrm[1] + az * nrm[2]));
        const sp = Math.hypot(v[0], v[1], v[2]);
        S[i * N + j] = sp;
        A[i * N + j] = pull;
        if (j % 5 === 0) {
          speeds.push(sp);
          pulls.push(Math.hypot(ax, ay, az));
        }
      }
    }
    const p95 = (a) => {
      a.sort((x, y) => x - y);
      return a[Math.floor(a.length * 0.95)] || 0;
    };
    const ref = p95(speeds),
      refA = p95(pulls);
    for (let i = 0; i < n; i++) {
      if (w[i] <= 0) continue;
      for (let j = 0; j < N; j++) {
        const q = i * N + j;
        surf.normal(poses[i + 2], j, nrm);
        const sc = Math.min(S[q] / Math.max(ref, 0.05), 1.5) + Math.min(A[q] / Math.max(refA * 0.7, 1), 1.5);
        S[q] = sc * sc * (nrm[1] > -0.3 ? 1 : 0.3) + 1e-4;
        rowSum[i] += S[q];
      }
    }
    const vigor = clamp(Math.sqrt(refA / 60), 0.85, 1.15);
    const gain = Math.min((1.4 * vigor) / Math.max(ref, 0.05), 3.0);
    total *= vigor;
    let esum = 0,
      rmean = 0,
      rn = 0;
    for (let i = 0; i < n; i++)
      if (w[i] > 0) {
        rmean += rowSum[i];
        rn++;
      }
    rmean = rmean / Math.max(rn, 1) || 1;
    const E = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      E[i] = w[i] * Math.pow(Math.min(rowSum[i] / rmean, 3), 1.5);
      esum += E[i];
    }
    let acc = 0,
      pwAcc = 0;
    for (let i = 0; i < n; i++) {
      if (E[i] <= 0) continue;
      const t = t0 + i / hz;
      acc += (E[i] / esum) * total;
      pwAcc += (E[i] / esum) * 18 * shed;
      while (acc >= 1 || pwAcc >= 1) {
        let x = R() * rowSum[i],
          j = 0;
        for (; j < N - 1; j++) {
          x -= S[i * N + j];
          if (x <= 0) break;
        }
        const o = ((i + 2) * N + j) * 3;
        const p0 = [X[o], X[o + 1], X[o + 2]];
        vel(i + 2, j, v);
        surf.normal(poses[i + 2], j, nrm);
        const above = p0[1] > terrain.height(p0[0], p0[2]);
        if (pwAcc >= 1) {
          pwAcc -= 1;
          const pk = Math.min(gain * 0.6, 0.8 / Math.max(Math.hypot(...v), 1e-3));
          if (above)
            powder(b, {
              t0: t,
              p0: [p0[0] + nrm[0] * 0.02, p0[1] + nrm[1] * 0.02, p0[2] + nrm[2] * 0.02],
              v0: [v[0] * pk + nrm[0] * 0.3, Math.max(v[1] * pk, 0) + 0.2, v[2] * pk + nrm[2] * 0.3],
              k: 6,
              r0: 0.03,
              r1: R.range(0.06, 0.09),
              mass: R.range(0.08, 0.14),
              life: R.range(0.35, 0.55),
              wind: 0.6,
            });
          continue;
        }
        acc -= 1;
        if (!above) continue;
        const k = gain * R.range(0.6, 1.2);
        let v0 = [v[0] * k, v[1] * k, v[2] * k];
        const sp = Math.min(Math.hypot(...v0), 1.6);
        const out = (0.15 + 0.35 * sp) * R.range(0.5, 1.5);
        const up =
          Math.max(v0[1], -0.3) * 0.7 + Math.max(nrm[1], -0.2) * out * 0.8 + R.range(0.2, 0.8) * (0.6 + 0.4 * sp);
        const sc = 0.1 + 0.25 * sp;
        v0 = [
          v0[0] + nrm[0] * out + R.gauss() * sc,
          up > 0.8 ? 0.8 + 0.6 * (1 - Math.exp(-(up - 0.8) / 0.6)) : up,
          v0[2] + nrm[2] * out + R.gauss() * sc,
        ];
        const s1 = Math.max(Math.hypot(...v0), 1e-3),
          lim = s1 > 1.3 ? (1.3 + 0.8 * (1 - Math.exp(-(s1 - 1.3) / 0.8))) / s1 : 1;
        release(
          t,
          p0,
          v0.map((c) => c * lim),
          surf.front[j],
        );
      }
    }
  } else {
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const t = t0 + i / hz;
      acc += (w[i] / wsum) * total;
      const h = track.at('head', t),
        nz = track.at('nose', t),
        hv0 = track.vel('nose', t);
      const hl = Math.min(1, 0.8 / Math.max(Math.hypot(...hv0), 1e-3)),
        hv = hv0.map((c) => c * hl);
      while (acc >= 1) {
        acc -= 1;
        const u = R();
        release(
          t,
          [
            h[0] + (nz[0] - h[0]) * u + R.gauss() * 0.03,
            h[1] + (nz[1] - h[1]) * u + 0.02,
            h[2] + (nz[2] - h[2]) * u + R.gauss() * 0.03,
          ],
          [hv[0] * 1.2 + R.gauss() * 0.4, hv[1] * 0.7 + R.range(0.2, 0.8), hv[2] * 1.2 + R.gauss() * 0.4],
        );
      }
    }
  }
  if (surf)
    for (let i = 0; i < 30; i++) {
      const t = t0 - 0.6 + R() * 0.6;
      const j = Math.floor(R() * surf.n);
      const p0 = surf.point(surf.pose(t), j, [0, 0, 0]);
      if (p0[1] < terrain.height(p0[0], p0[2]) + 0.03) continue;
      const p1 = surf.point(surf.pose(t + 0.01), j, [0, 0, 0]);
      const cr = R() < 0.3;
      const P = spawn(
        b,
        cr ? 1 : 0,
        p0,
        [0, 1, 2].map((c) => clamp((p1[c] - p0[c]) * 60, -1, 1) + R.gauss() * 0.3),
        cr ? R.range(0.002, 0.004) : 0.0018,
        { life: R.range(0.5, 0.8), soft: true, quick: true },
      );
      P.t0 = t;
    }
  b.emitted = emitted;
  return emitted;
}

function headSurface(fox, seed) {
  const rest = fox.rest;
  if (!rest?.data || !rest.skinIndex || !rest.skinWeight || !fox.boneMatrices) return null;
  const stride = fox.skin?.stride || 20,
    d = rest.data,
    nv = rest.vertexCount;
  const hc = [0, 0, 0],
    bc = [0, 0, 0];
  let hn = 0,
    bn = 0;
  for (let v = 0; v < nv; v++) {
    const g = Math.round(d[v * stride + 15]);
    if (g === 1 || g === 6) {
      for (let c = 0; c < 3; c++) hc[c] += d[v * stride + c];
      hn++;
    } else if (g === 0) {
      for (let c = 0; c < 3; c++) bc[c] += d[v * stride + c];
      bn++;
    }
  }
  if (!hn || !bn) return null;
  for (let c = 0; c < 3; c++) {
    hc[c] /= hn;
    bc[c] /= bn;
  }
  let ax = [hc[0] - bc[0], 0, hc[2] - bc[2]];
  const al = Math.hypot(ax[0], ax[2]) || 1;
  ax = [ax[0] / al, 0, ax[2] / al];
  const R = rng(seed * 17 + 3);
  const cand = [],
    cum = [];
  let sum = 0;
  for (let v = 0; v < nv; v++) {
    const g = Math.round(d[v * stride + 15]);
    const s = ((d[v * stride] - bc[0]) * ax[0] + (d[v * stride + 2] - bc[2]) * ax[2]) / al;
    let l = 0;
    if (g === 1 || g === 6) l = 1;
    else if (g === 2) l = 0.6;
    else if (g === 0) l = 1.1 * smoothstep(0.3, 0.8, s);
    else if (g === 5) l = 0.5 * smoothstep(0.3, 0.7, s);
    else if (g === 3) l = d[v * stride + 1] > bc[1] - 0.12 ? 0.3 * smoothstep(0.1, 0.5, s) : 0;
    if (l > 0.02) {
      sum += l;
      cand.push(v);
      cum.push(sum);
    }
  }
  if (cand.length < 20) return null;
  const n = Math.min(300, cand.length);
  const vs = [];
  for (let i = 0; i < n; i++) {
    const x = R() * sum;
    let lo = 0,
      hi = cum.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (cum[m] < x) lo = m + 1;
      else hi = m;
    }
    vs.push(cand[lo]);
  }
  return {
    n,
    front: vs.map((v) => {
      const g = Math.round(d[v * stride + 15]);
      return g === 1 || g === 6 || g === 2
        ? 1
        : smoothstep(0.45, 0.85, ((d[v * stride] - bc[0]) * ax[0] + (d[v * stride + 2] - bc[2]) * ax[2]) / al);
    }),
    pose: (t) => fox.boneMatrices(t).slice(),
    point(M, j, out) {
      const v = vs[j];
      const fl = d[v * stride + 3] || 0;
      const x = d[v * stride] + d[v * stride + 4] * fl * 0.8,
        y = d[v * stride + 1] + d[v * stride + 5] * fl * 0.8,
        z = d[v * stride + 2] + d[v * stride + 6] * fl * 0.8;
      out[0] = out[1] = out[2] = 0;
      for (let k = 0; k < 4; k++) {
        const w = rest.skinWeight[v * 4 + k];
        if (!w) continue;
        const o = rest.skinIndex[v * 4 + k] * 16;
        for (let c = 0; c < 3; c++) out[c] += w * (M[o + c] * x + M[o + 4 + c] * y + M[o + 8 + c] * z + M[o + 12 + c]);
      }
      return out;
    },
    normal(M, j, out) {
      const v = vs[j],
        x = d[v * stride + 4],
        y = d[v * stride + 5],
        z = d[v * stride + 6];
      out[0] = out[1] = out[2] = 0;
      for (let k = 0; k < 4; k++) {
        const w = rest.skinWeight[v * 4 + k];
        if (!w) continue;
        const o = rest.skinIndex[v * 4 + k] * 16;
        for (let c = 0; c < 3; c++) out[c] += w * (M[o + c] * x + M[o + 4 + c] * y + M[o + 8 + c] * z);
      }
      const l = Math.hypot(out[0], out[1], out[2]) || 1;
      out[0] /= l;
      out[1] /= l;
      out[2] /= l;
      return out;
    },
  };
}

export function evalPowder(K, t, wind, out) {
  const a = t - K.t0;
  if (a < 0 || a > K.life) return null;
  const e = Math.exp(-K.k * a),
    f = (1 - e) / K.k;
  const settle = (K.vt ?? 0.5) * 0.25;
  const wk = K.wind ?? 0.5;
  const wx = wind[0] * wk,
    wz = wind[2] * wk;
  const wa = a - f;
  out.x = K.p0[0] + wx * wa + K.v0[0] * f;
  out.y = K.p0[1] + (K.v0[1] + settle) * f - settle * a;
  out.z = K.p0[2] + wz * wa + K.v0[2] * f;
  out.r = K.r0 + (K.r1 - K.r0) * (1 - Math.exp(-a / 0.2)) + 0.02 * a;
  const life = a / K.life;
  out.life = life;
  out.sig = K.mass * 28.0 * Math.pow(K.r0 / out.r, 1.2) * smoothstep(0, 0.03, a) * (1 - smoothstep(0.25, 1, life));
  out.vx = wx * (1 - e) + K.v0[0] * e;
  out.vy = (K.v0[1] + settle) * e - settle;
  out.vz = wz * (1 - e) + K.v0[2] * e;
  return out;
}
