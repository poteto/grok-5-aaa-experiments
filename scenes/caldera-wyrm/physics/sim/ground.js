import { G, clamp, sstep, rng, vnoise, norm, table } from '../solver/common.js';
import { granular, footprint, footClaws, clawBase } from '../solver/granular.js';
import { pad } from '../solver/pad.js';

const IDS = ['hindL', 'hindR', 'foreL', 'foreR'],
  ST = 14;
const zero = () => ({
  sink: 0,
  spread: 0,
  flatten: 0,
  pressure: 0,
  sinkDir: [0, -1, 0],
  shear: [0, 0, 0],
  slip: 0,
  grip: 0,
  contactRadius: 0,
});

export function simulateGround(I, opt = {}) {
  const P0 = I?.perch?.position || [0, 0, 0];
  const center = opt.center ? [opt.center[0], opt.center[1]] : [P0[0], P0[2]],
    size = opt.size > 0 ? opt.size : 32,
    n = Math.max(8, Math.round(opt.n || 256));
  const wings = opt.wings ? opt.wings.map((w) => ({ ...w })).sort((a, b) => a.side - b.side || a.t - b.t) : null;
  const { height, depth = 0.25, wash = null, tail = null, friction = 0.7, seed = 1 } = opt,
    maxKeys = Math.max(1, Math.floor(opt.maxKeys ?? 24));
  const pads = I?.pads || [],
    ids = [...new Set([...IDS, ...pads.map((p) => p.id)])];
  const empty = () => {
    const o = {};
    for (const id of ids) o[id] = zero();
    return o;
  };
  if (!I || I.TD == null || !Number.isFinite(I.TD))
    return { times: new Float32Array([0]), keys: [new Float32Array(n * n * 4)], padPress: empty, events: [] };
  const hz = I.hz || 30,
    t0 = I.t0 ?? 0,
    NS = I.n,
    dur = I.duration || 30,
    T = (i) => t0 + i / hz,
    ix = (t) => clamp(Math.round((t - t0) * hz), 0, NS - 1);
  const rnd = rng(seed + 11),
    pf = I.perch?.forward || [1, 0, 0],
    mass = I.mass || 5000,
    share = (mass * G) / Math.max(1, pads.length);
  const strikes = I.strikes || [];
  const spans = [];
  pads.forEach((P, k) => {
    const d = P.track.d;
    for (let i = 0; i < NS; i++) {
      if (!d[i * 16 + 15]) continue;
      let e = i;
      while (e + 1 < NS && d[(e + 1) * 16 + 15]) e++;
      const find = (kind, t) => strikes.find((s) => s.kind === kind && s.pad === k && Math.abs(s.t - t) < 0.4);
      const on = find('contact', T(i)),
        off = e < NS - 1 ? find('release', T(e)) : null;
      const A = 2.2 * P.halfLength * P.halfWidth;
      let peak = 0,
        ipeak = 0,
        sum = 0,
        bx = 0,
        bz = 0,
        lx = 0,
        lz = 0;
      const early = Math.min(e, i + Math.round(0.8 * hz)),
        late = Math.max(i, e - Math.round(0.8 * hz));
      for (let q = i; q <= e; q++) {
        const o = q * 16,
          N = Math.max(0, -d[o + 7]);
        sum += N;
        if (N > peak) peak = N;
        if (q <= early) {
          if (N > ipeak) ipeak = N;
          bx += d[o + 6];
          bz += d[o + 8];
        }
        if (q >= late) {
          lx += d[o + 6];
          lz += d[o + 8];
        }
      }
      const o = (i + Math.min(e - i, 6)) * 16;
      let mx = (on?.impulse?.[0] || 0) * 2.5 + bx / hz,
        mz = (on?.impulse?.[2] || 0) * 2.5 + bz / hz;
      let gx = (off?.impulse?.[0] || 0) * 2.5 + lx / hz,
        gz = (off?.impulse?.[2] || 0) * 2.5 + lz / hz;
      const imp = Math.hypot(gx, gz),
        scale = share * 0.3;
      if (gx * pf[0] + gz * pf[2] > -0.3 * imp || imp < 1e-3) {
        gx = -pf[0];
        gz = -pf[2];
      }
      const fl = Math.hypot(d[o + 12], d[o + 14]) || 1;
      const launch = !!off && !off.gentle && T(e) < dur;
      const lm = Math.hypot(mx, mz);
      spans.push({
        P,
        k,
        i,
        e,
        o,
        on,
        off,
        A,
        peak,
        ipeak,
        mean: sum / (e - i + 1),
        tc: on ? Math.min(on.t, T(i)) : T(i),
        tr: off ? Math.max(off.t, T(e)) : T(e),
        x: d[o],
        y: d[o + 1],
        z: d[o + 2],
        fx: d[o + 12] / fl,
        fz: d[o + 14] / fl,
        nrm: norm([d[o + 9], d[o + 10], d[o + 11]]),
        ux: lm > 1 ? mx / lm : d[o + 12] / fl,
        uz: lm > 1 ? mz / lm : d[o + 14] / fl,
        hit: on?.eRel !== undefined ? clamp(Math.pow(on.eRel, 0.25), 0.3, 1.1) : clamp(lm / scale + 0.2, 0.3, 1),
        gx: gx / Math.hypot(gx, gz),
        gz: gz / Math.hypot(gx, gz),
        launch,
        kick: clamp(0.45 + (imp / scale) * 0.4, 0.5, 1.2),
        kg: 0,
        kg2: 0,
        work: 0,
        done: 0,
        gstage: 0,
      });
      i = e;
    }
  });
  const loads = spans
    .filter((s) => s.ipeak > 0)
    .map((s) => s.ipeak / s.A)
    .sort((a, b) => a - b);
  const ptyp = loads.length ? loads[loads.length >> 1] : share / 1.5;
  const rl = clamp(opt.relief ?? 1, 0.5, 2.5),
    ex = clamp(0.75 + 0.45 * rl, 0.8, 1.7);
  const pw = clamp(opt.impact ?? 1, 0.5, 2.5),
    big = pw > 1.05;
  const bed = granular({
    center,
    size,
    n,
    height,
    depth,
    seed,
    maxSink: 0.24 * Math.min(1.3, rl) * Math.min(1.4, pw),
    repose: 0.6 * Math.min(1.4, 0.5 + 0.5 * rl),
    compress: 0.4 / Math.max(1, rl),
    top: Math.min(0.4, 0.3 * pw),
    bite: clamp((pw - 1) * 0.6),
  });
  let cov = 0;
  for (const s of spans) cov += bed.depthAt(s.x, s.z) / spans.length;
  const Lc = Math.max(0.05, bed.limitAt(cov)),
    K = Math.max(3e3, ptyp / (Lc * (2.2 + 2 * (pw - 1) + 0.8 * (1 - sstep(0.14, 0.26, cov)))));
  const cell = bed.cell;
  for (const s of spans) {
    const P = s.P,
      side = P.side || 1,
      kind = P.kind === 'knuckle' ? 'knuckle' : 'pad';
    const sh = {
      x: s.x,
      z: s.z,
      fwdX: s.fx,
      fwdZ: s.fz,
      halfLength: P.halfLength,
      halfWidth: P.halfWidth,
      kind,
      side,
      spread: 0.6,
      claws: P.claws,
    };
    let cl = footClaws(sh);
    if (!P.claws)
      cl = cl.map((c) => ({ ...c, f: c.f * (0.93 + 0.12 * rnd()), r: c.r + (rnd() - 0.5) * 0.1 * P.halfWidth }));
    sh.claws = cl;
    s.claws = cl;
    s.lobes = footprint(sh);
    for (const l of s.lobes)
      if (l[4] > 0.12) {
        l[6] *= 0.92 + 0.16 * rnd();
        l[7] *= 0.92 + 0.16 * rnd();
      }
    if (big)
      for (const l of s.lobes) {
        const w = 1 + 0.3 * (pw - 1);
        l[4] *= w;
        l[5] *= w;
        for (const o of [0, 2]) {
          l[o] = s.x + (l[o] - s.x) * (1 + 0.2 * (pw - 1));
          l[o + 1] = s.z + (l[o + 1] - s.z) * (1 + 0.2 * (pw - 1));
        }
      }
    s.cover = s.lobes.reduce((a, l) => a + bed.depthAt(l[0], l[1]), 0) / s.lobes.length;
    s.limit = bed.limitAt(s.cover);
    const rx = -s.fz,
      rz = s.fx;
    s.W = (f, r) => [s.x + s.fx * f + rx * r, s.z + s.fz * f + rz * r];
  }
  const tj = tail?.joints?.d ? tail.joints : I.tail?.joints,
    tp = tail?.press?.d ? tail.press : null,
    trad = tail?.radii || I.tail?.radii;
  const J = new Float32Array(45),
    PR = new Float32Array(14);
  const end = Math.min(dur, Number.isFinite(I.TO) ? I.TO : dur);
  const first = Math.min(I.TD, ...spans.map((s) => s.tc)),
    last = Math.max(end, ...spans.filter((s) => s.tr <= dur).map((s) => s.tr));
  let tA = Math.max(0, Math.min(dur, first - (wash ? 2.5 : 0.1))),
    tB = Math.min(dur, last + (wash ? 3 : 1));
  const wt = wings ? wings.map((w) => w.t) : [];
  if (wt.length) {
    tA = Math.max(0, Math.min(tA, Math.min(...wt) - 0.2));
    tB = Math.min(dur, Math.max(tB, Math.max(...wt) + 0.3));
  }
  if (tB <= tA) tB = tA + 1;
  const cand = [];
  const want = (t, pr) => {
    if (t > tA + 0.04 && t < tB - 0.04) cand.push([t, pr]);
  };
  want(last + 0.15, 9);
  want(first - 0.02, 8.5);
  want(first + 1.2, 8);
  want(last - 0.5, 7.5);
  want(first + 0.3, 7);
  want(last - 0.12, 6.8);
  for (const s of spans) {
    want(s.tc + 0.2, 5 + rnd() * 0.5);
    want(s.tc - 0.02, big ? 7.2 : 4.2);
    if (s.launch) {
      want(s.tr + 0.02, 5.5);
      want(s.tr - 0.4, big ? 5.6 : 4);
    }
  }
  want(first + 0.12, 4.6);
  want(first + 2.2, 3.8);
  want((first + last) / 2, 3.5);
  want(last - 0.3, 3.4);
  want(first + 0.6, 3.3);
  if (wash) {
    want(first - 1, 3.6);
    want(last + 1, 3.7);
    want(last + 2, 2.5);
  }
  for (let t = first + 3; t < last - 1; t += 1.5) want(t, 2 + rnd());
  if (big) for (const u of [0.22, 0.34, 0.62, 0.76]) want(first + (last - first) * u + 0.8, 5.2);
  if (wt.length) {
    wt.sort((a, b) => a - b);
    let g0 = -9;
    for (const w of wt)
      if (w - g0 > 0.8) {
        g0 = w;
        want(w - 0.03, 6.5);
        want(w + 0.5, 6.2);
      }
  }
  cand.sort((a, b) => b[1] - a[1]);
  const kt = [tA];
  if (maxKeys > 1) kt.push(tB);
  const gap = 0.09;
  for (const [t] of cand) {
    if (kt.length >= maxKeys) break;
    if (kt.every((q) => Math.abs(q - t) > gap)) kt.push(t);
  }
  kt.sort((a, b) => a - b);
  if (maxKeys === 1) kt[0] = tB;
  const pa = Math.max(0, ix(first) - 2),
    pb = Math.min(NS - 1, ix(last) + Math.round(1.5 * hz)),
    pn = Math.max(2, pb - pa + 1);
  const rec = table(pn, hz, T(pa), ST * pads.length || 1),
    RD = rec.d,
    RS = rec.stride;
  const target = spans.map((s) => new Float32Array(s.e - s.i + 1));
  const events = [],
    keys = [];
  const near = big ? new Float32Array(n * n) : null;
  if (big)
    for (const s of spans) {
      const ci = (s.x - center[0]) / cell + n / 2,
        cj = (s.z - center[1]) / cell + n / 2,
        R = Math.ceil(8 / cell);
      for (let j = Math.max(0, (cj - R) | 0); j < Math.min(n, cj + R); j++)
        for (let i = Math.max(0, (ci - R) | 0); i < Math.min(n, ci + R); i++) {
          const k = j * n + i;
          near[k] = Math.max(near[k], sstep(8, 6, Math.hypot(i - ci, j - cj) * cell));
        }
    }
  const snap = () => {
    const o = bed.pack(big ? 0.5 : 0.6);
    if (big)
      for (let k = 0, i = 0; i < o.length; i += 4, k++) {
        const c = o[i + 1],
          u = o[i + 2],
          d = -o[i];
        if (!c && !u && !d) continue;
        const f = near[k],
          old = d > 0.06 ? Math.max(c, sstep(0.08, 0.28, d) * 0.4) : c;
        if (!f) {
          o[i + 1] = old;
          continue;
        }
        const nz = vnoise((k % n) * cell * 3.3 + 5, ((k / n) | 0) * cell * 3.3),
          deep = sstep(0.1, 0.3, d);
        o[i + 1] = old + (Math.max(c * (0.2 + 0.18 * deep), 0.12 * deep) * (1 + 0.35 * nz) - old) * f;
        o[i + 2] = u * (1 + f * (0.3 + 0.35 * clamp(-d / 0.15) + 0.4 * nz - 1));
      }
    keys.push(o);
  };
  let curT = tA;
  const wind = (x, z, o) => {
    const r = wash(x, bed.heightAt(x, z) + 0.3, z, curT, o);
    if (r && r !== o && r.length >= 3) {
      o[0] = r[0];
      o[1] = r[1];
      o[2] = r[2];
    }
    return o;
  };
  const pile = (a, b, ra, rb, h, cap = 0.24) => {
    h *= big ? 1.2 : pw;
    cap = Math.min(0.4, cap * pw);
    const wk = 1 + 0.4 * (pw - 1);
    ra *= wk;
    rb *= wk;
    const r = (ra + rb) / 2,
      kg = 450 * h * (Math.hypot(b[0] - a[0], b[1] - a[1]) * 2 * r + 3.14 * r * r);
    bed.mound(a[0], a[1], b[0], b[1], ra, rb, kg, cap);
    return kg;
  };
  const mv = (p, ux, uz, d, l = 0) => [p[0] + ux * d - uz * l, p[1] + uz * d + ux * l];
  for (const s of spans) {
    const l = Math.hypot(s.ux + 0.5 * s.fx, s.uz + 0.5 * s.fz);
    s.sx = (s.ux + 0.5 * s.fx) / l;
    s.sz = (s.uz + 0.5 * s.fz) / l;
    s.jit = Array.from({ length: 48 }, rnd);
    s.mid = s.claws.reduce((a, c) => a + c.r, 0) / s.claws.length;
  }
  const skidSpan = (s, zMax) => {
    const P = s.P,
      A = P.halfLength,
      B = P.halfWidth,
      kn = P.kind === 'knuckle',
      L = (kn ? 0.7 : 1.0) * (0.55 + 0.45 * s.hit) * ex * (1 + 0.6 * (pw - 1)),
      J = s.jit,
      z = Math.max(zMax, s.limit * 0.75);
    if (z < 0.01) return;
    const c0 = [s.x, s.z],
      go = (p, d, l) => mv(p, s.sx, s.sz, d, l),
      lobes = [];
    const heel = go(c0, -0.45 * A);
    lobes.push([...go(heel, -0.7 * L), ...heel, 0.25 * B, 0.4 * B, 0.1, 0.55]);
    s.claws.forEach((c, q) => {
      const tip = s.W(c.f - 0.1, c.r),
        len = c.f + 0.7 * A + L * (0.6 + 0.8 * J[q]);
      lobes.push([
        ...go(tip, -len, (c.r - s.mid) * 0.2),
        ...tip,
        0.08 * Math.min(pw, 1.2),
        0.11 * Math.min(pw, 1.2),
        0.3,
        1.0,
        1,
      ]);
    });
    s.kg += bed.press(
      { x: s.x, z: s.z, lobes, sink: z * 0.85, gouge: 0.9, spoil: 0.3, phase: s.k * 13, broken: 0.6 },
      [s.sx, -1, s.sz],
      1 / 15,
    ).displacedKg;
  };
  const bankSpan = (s, z) => {
    const P = s.P,
      A = P.halfLength,
      B = P.halfWidth,
      kn = P.kind === 'knuckle',
      J = s.jit,
      k = clamp((z / 0.14) * (0.6 + 0.4 * rl), 0.3, 1.4),
      go = (p, d, l) => mv(p, s.sx, s.sz, d, l);
    if (s.limit < 0.02) return;
    const side = (J[10] - 0.5) * 0.8,
      sc = (kn ? (big ? 0.9 : 0.75) : 1) * (1 + 0.5 * (pw - 1));
    s.claws.forEach((c, q) => {
      const tip = s.W(c.f, c.r),
        o = (0.9 + 0.25 * J[12 + q]) * sc,
        lat = (c.r - s.mid) * 0.3 + side * 0.4,
        w = 1 + side * Math.sign(c.r - s.mid);
      if (J[18 + q] > 0.3)
        pile(
          go(tip, o, lat - 0.25 * sc),
          go(tip, o + 0.3 * J[18 + q] * sc, lat + 0.25 * sc),
          (0.34 + 0.14 * J[q]) * sc,
          0.3 * sc,
          0.08 * k * w * (0.7 + 0.6 * J[24 + q]),
          0.18,
        );
    });
    const far = go(s.W(kn ? 1.7 * A : 1.05 * A, s.mid), 1.0 * sc, side);
    pile(go(far, 0, -0.4), go(far, 0.35 * J[30] + 0.1, 0.5), 0.42 * sc, 0.3 * sc, 0.09 * k, 0.2);
    const sg = J[31] > 0.5 ? 1 : -1,
      f1 = go([s.x, s.z], -0.2 * A, sg * (B + 0.6 * sc)),
      f2 = go([s.x, s.z], -0.4 * A, -sg * (B + 0.35 * sc));
    pile(go(f1, -0.5 * A), go(f1, 0.4 * A, sg * 0.1), 0.25 * sc, 0.4 * sc, 0.08 * k, 0.18);
    pile(f2, go(f2, 0.3), 0.28 * sc, 0.22 * sc, 0.06 * k);
    if (!big) return;
    const bc = go([s.x, s.z], kn ? 0.5 : 0.2),
      base = Math.atan2(s.sz, s.sx),
      R0 = Math.max(A, B) * (big ? 1.25 : 1) + 0.55 * sc;
    bed.blanket(bc[0], bc[1], (kn ? 1.8 : 2.3) * pw * 0.85, s.sx, s.sz, 0.5, 0.8, 0.015);
    for (let m = -3; m <= 3; m++) {
      const wq = J[38 + ((m + 3) % 9)],
        a = base + m * 0.55 + (wq - 0.5) * 0.3,
        rr = R0 * (1 + 0.25 * Math.cos(m * 0.55) + 0.2 * wq);
      if (m & 1 && wq < 0.45) continue;
      const c = [bc[0] + Math.cos(a) * rr, bc[1] + Math.sin(a) * rr],
        h = 0.09 * (1 - Math.abs(m) / 5) * (0.6 + 0.7 * wq) * k;
      if (spans.some((o) => o !== s && Math.hypot(o.x - c[0], o.z - c[1]) < 1.3)) continue;
      pile(
        mv(c, Math.cos(a), Math.sin(a), 0, -0.6),
        mv(c, Math.cos(a), Math.sin(a), 0.3 * wq, 0.5),
        0.42 * sc,
        0.3 * sc,
        h,
        0.24,
      );
    }
  };
  const pressSpan = (s, si, q) => {
    const zMax = target[si][clamp(q, s.i, s.e) - s.i];
    if (!s.banked && q - s.i > (big ? 0.12 : 0.22) * hz && s.done > 0) bankSpan(s, (s.banked = s.done));
    if (zMax < s.done + 0.012 && !(q >= s.e - hz && zMax > s.done + 0.002)) return;
    if (!s.done) skidSpan(s, zMax);
    const F = Math.max(s.peak, 1000),
      hb = lean(s, q);
    const r = bed.press(
      {
        x: s.x,
        z: s.z,
        lobes: s.lobes,
        hull: true,
        sink: zMax,
        spoil: big ? 0.35 : 0.25,
        broken: 0.85,
        phase: s.k * 13,
      },
      [hb[0] * F, -F, hb[1] * F],
      1 / 15,
    );
    s.kg += r.displacedKg;
    s.work += 0.5 * s.peak * (zMax - s.done);
    s.done = zMax;
  };
  const lean = (s, q) => {
    const o = clamp(q, s.i, s.e) * 16,
      d = s.P.track.d;
    if (q - s.i < hz) return [s.sx * 0.45, s.sz * 0.45];
    const N = Math.max(1000, -d[o + 7]);
    return [d[o + 6] / N, d[o + 8] / N];
  };
  const gougeSpan = (s, st) => {
    if (!s.banked && s.done > 0) bankSpan(s, (s.banked = s.done));
    const P = s.P,
      A = P.halfLength,
      B = P.halfWidth,
      kn = P.kind === 'knuckle',
      J = s.jit,
      L = (kn ? 0.9 : 1.3) * s.kick * ex * (1 + 0.5 * (pw - 1));
    const z = Math.min(s.limit * 1.1, Math.max(s.done, 0.04) * 1.25 + 0.03),
      u = st / 3,
      lobes = [],
      ends = [];
    const go = (p, d, l) => mv(p, s.gx, s.gz, d, l),
      sc = (kn ? 0.85 : 1) * (1 + 0.4 * (pw - 1));
    const c0 = [s.x, s.z],
      T = (0.6 * A + 0.35 * L) * u;
    lobes.push([...c0, ...go(c0, T), 0.5 * B, 0.4 * B, 0.6, 0.5 - 0.2 * u]);
    const curl = (J[33] - 0.5) * 0.5;
    s.claws.forEach((c, q) => {
      const p0 = s.W(c.f, c.r),
        back = Math.max(0, (c.f * s.fx - c.r * s.fz) * -s.gx + (c.f * s.fz + c.r * s.fx) * -s.gz);
      const len = back + 0.5 * A + L * (0.65 + 0.6 * J[34 + q]),
        lat0 = -(c.f * s.fx - c.r * s.fz) * s.gz + (c.f * s.fz + c.r * s.fx) * s.gx,
        fanO = lat0 * 0.5;
      const at = (v) => go(p0, len * v, (fanO + curl * sc) * v * v);
      const dp = (v) => 1.25 - 0.75 * v * v,
        rr = (v) => (0.12 + 0.03 * J[q]) * sc * (1 - 0.45 * v);
      const cutp = [0, u * 0.5, u];
      for (let m = 0; m < 2; m++)
        lobes.push([...at(cutp[m]), ...at(cutp[m + 1]), rr(cutp[m]), rr(cutp[m + 1]), dp(cutp[m]), dp(cutp[m + 1]), 1]);
      ends.push([at(0.85), at(1), c.r - s.mid]);
    });
    s.kg2 += bed.press(
      { x: s.x, z: s.z, lobes, sink: z, gouge: 1, spoil: 0.22, broken: 0.5 },
      [s.gx, -1, s.gz],
      1 / 15,
    ).displacedKg;
    if (st < 3 || s.kg2 <= 0) return;
    const k = clamp((Math.min(z, s.limit) / 0.14) * (0.6 + 0.4 * rl) * s.kick, 0.3, 1.4),
      R = rng(seed * 31 + s.k * 7 + s.i);
    ends.forEach(([a, b], q) => {
      const dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        o = (R() - 0.5) * 0.35,
        dx = (b[0] - a[0]) / dl - (o * (b[1] - a[1])) / dl,
        dz = (b[1] - a[1]) / dl + (o * (b[0] - a[0])) / dl;
      const f = (d, l = 0) => mv(b, dx, dz, d, l);
      pile(f(0.15), f(0.45, (R() - 0.5) * 0.3), 0.26 * sc, 0.36 * sc, 0.07 * k * (0.6 + 0.8 * R()), 0.16);
      const s0 = 0.6 + 0.8 * R();
      pile(f(s0), f(s0 + (0.8 + 1.4 * R()) * sc, (R() - 0.5) * 0.5), 0.3 * sc, 0.16, 0.06 * k * (0.6 + 0.8 * R()));
      for (let m = 0; m < (kn || q % 2 ? 1 : 2); m++) {
        const d = (1 + 2.4 * R() ** 1.3) * sc * ex,
          size = (0.2 + 0.2 * R()) * sc,
          c = f(d, (R() - 0.5) * (0.5 + 0.5 * d)),
          hh = (0.04 + 0.06 * R()) * k;
        pile(c, mv(c, dx, dz, size * 2.4, (R() - 0.5) * size), size, size * 0.6, hh, 0.14);
        pile(
          mv(c, dx, dz, size * 0.4, size * 0.7),
          mv(c, dx, dz, size * 1.1, size),
          size * 0.8,
          size * 0.6,
          hh * 0.7,
          0.14,
        );
      }
    });
    const [fx, fz] = go(c0, T);
    bed.fan(fx, fz, s.gx, s.gz, 2 * s.kick * sc * pw, 0.5 * B * pw, s.kg2 * (big ? 0.15 : 0.12));
    if (big) {
      const m = go(c0, T + 1.2);
      bed.blanket(m[0], m[1], 1.7 * pw, s.gx, s.gz, 0.7, 0.8, 0.015);
    }
  };
  let drag = null;
  const prevT = new Float32Array(56);
  let had = false,
    hadV = 0;
  const endDrag = (t) => {
    if (drag && drag.displaced > 1) {
      drag.duration = Math.max(0.2, t - drag.t);
      drag.velocity = drag.velocity.map((v) => v / drag.cnt);
      delete drag.cnt;
      delete drag.lastT;
      events.push(drag);
    }
    drag = null;
  };
  const reachT = I.full ? 1.2 : 1.8;
  const settle = (t) =>
    sstep(first, first + 1.2, t) * (big ? 1 - sstep(last, last + 0.5, t) : 1 - sstep(last - 1, last - 0.2, t));
  const tailStep = (t, dt) => {
    tj.at(t, J);
    if (tp) tp.at(t, PR);
    const stl = settle(t),
      segs = [];
    let mx = 0,
      mz = 0,
      my = 0,
      mvx = 0,
      mvz = 0,
      wsum = 0,
      far = 0,
      lat = 0,
      dep = 0;
    for (let g = 3; g < 14; g++) {
      const a = g * 3,
        ax = J[a],
        az = J[a + 2],
        bx = J[a + 3],
        bz = J[a + 5],
        x = (ax + bx) / 2,
        z = (az + bz) / 2,
        ra = trad[g],
        rb = trad[g + 1],
        rm = (ra + rb) / 2;
      if (!bed.contains(x, z)) continue;
      const gy = bed.heightAt(x, z),
        clr = (J[a + 1] + J[a + 4]) / 2 - gy - rm,
        lim = bed.limitAt(bed.depthAt(x, z));
      let p;
      if (tp)
        p = big
          ? g >= 5
            ? Math.max(clamp(PR[g] || 0) * (1 - sstep(0.4, 0.7, clr)), 0.7 * stl * (1 - sstep(0.25, 0.55, clr)))
            : 0
          : clr < 0.6
            ? clamp(PR[g] || 0) * (1 - sstep(0.35, 0.6, clr))
            : 0;
      else
        p =
          g < 6 || t < first - 0.5 || t > last + 0.5
            ? 0
            : Math.max(
                1 - sstep(0.1, 0.35, clr),
                stl * (1 - sstep(reachT - 0.5, reachT + 0.1, clr)) * 0.75 * sstep(6, 9, g),
              );
      if (p < 0.1 || lim < 0.01) continue;
      const q = g * 4,
        d = Math.min(lim * (big ? 1.05 : 0.75), (0.07 + 0.2 * rm) * (0.45 + 0.6 * p) * pw * (big ? 1.3 : 1)),
        wd = (0.8 + 0.35 * p) * (1 + 0.3 * (pw - 1)),
        mr = big ? 0.16 : 0.13;
      segs.push([g, ax, az, bx, bz, Math.max(mr, ra * 1.1) * wd, Math.max(mr * 0.92, rb * 1.1) * wd, d]);
      mx += x * d;
      mz += z * d;
      my += gy * d;
      wsum += d;
      if (d > dep) dep = d;
      if (prevT[q + 3] > 0) {
        const dx = x - prevT[q],
          dz = z - prevT[q + 1],
          dl = Math.hypot(dx, dz),
          sl = Math.hypot(bx - ax, bz - az) || 1;
        mvx += dx * d;
        mvz += dz * d;
        far = Math.max(far, dl);
        lat += (Math.abs(dx * (bz - az) - dz * (bx - ax)) / sl) * d;
      }
    }
    if (!segs.length) {
      prevT.fill(0);
      had = false;
      hadV = 0;
      if (drag && t - drag.lastT > 0.6) endDrag(drag.lastT);
      return;
    }
    mx /= wsum;
    mz /= wsum;
    my /= wsum;
    mvx /= wsum;
    mvz /= wsum;
    lat /= wsum;
    hadV += dt;
    const vlat = lat / hadV;
    if (had && far < Math.max(0.08, cell * 0.6) && hadV < 0.6) return;
    const move = Math.hypot(mvx, mvz),
      sp = hadV;
    hadV = 0;
    const skim = had ? 1 - (big ? 0.6 : 0.7) * sstep(big ? 0.2 : 0.3, big ? 1.1 : 1.5, vlat) : 0,
      sub = had && far < 4 ? clamp(Math.ceil(far / 0.12), 1, 8) : 1;
    let kg = 0;
    for (let k = 1; k <= sub && skim > 0; k++) {
      const u = 1 - k / sub,
        lobes = [];
      segs.forEach(([g, ax, az, bx, bz, ra, rb, d], q2) => {
        const q = g * 4,
          on = prevT[q + 3] > 0 && far < 4,
          ox = on ? (prevT[q] - (ax + bx) / 2) * u : 0,
          oz = on ? (prevT[q + 1] - (az + bz) / 2) * u : 0;
        const P1 = segs[q2 - 1],
          N1 = segs[q2 + 1],
          wa = (P1 && P1[0] === g - 1 ? (d + P1[7]) / 2 : 0.4 * d) / dep,
          wb = (N1 && N1[0] === g + 1 ? (d + N1[7]) / 2 : 0.7 * d) / dep;
        lobes.push([
          ax + ox,
          az + oz,
          bx + ox,
          bz + oz,
          ra,
          rb,
          wa * (1 + 0.12 * vnoise(ax * 0.8, az * 0.8)),
          wb * (1 + 0.12 * vnoise(bx * 0.8, bz * 0.8)),
        ]);
      });
      const F = move > 0.02 ? [(mvx / move) * 0.6, -1, (mvz / move) * 0.6] : [0, -1, 0];
      kg += bed.press(
        {
          x: mx,
          z: mz,
          lobes,
          sink: dep * skim,
          gouge: big ? (move > 0.05 ? 0.25 : 0.1) : move > 0.05 ? 0.45 + 0.4 * (1 - skim) : 0.15,
          spoil: big ? 1 : 0.55 + 0.3 * skim,
        },
        F,
        dt,
      ).displacedKg;
    }
    if (big) {
      const ch = [];
      segs.forEach(([g, ax, az, bx, bz, ra, rb, d], q) => {
        const sl = Math.hypot(bx - ax, bz - az) || 1,
          lead = move > 0.04 ? (mvz * (bx - ax) - mvx * (bz - az)) / sl / move : 0,
          tp = q === segs.length - 1 ? 0.6 : 1;
        const o = 0.22,
          h = Math.min(0.26, d * 1.1) * tp;
        ch.push([
          ax,
          az,
          bx,
          bz,
          ra + o,
          rb + o,
          0.22 + ra * 0.5,
          h * clamp(0.8 + lead, 0.25, 1.3),
          h * clamp(0.8 - lead, 0.25, 1.3),
        ]);
      });
      bed.ridge(ch);
    }
    for (let g = 0; g < 14; g++) prevT[g * 4 + 3] = 0;
    for (const [g, ax, az, bx, bz] of segs) {
      prevT[g * 4] = (ax + bx) / 2;
      prevT[g * 4 + 1] = (az + bz) / 2;
      prevT[g * 4 + 3] = 1;
    }
    had = true;
    if (kg > 2 * Math.max(1, sp * 5)) {
      if (!drag)
        drag = {
          t: t - Math.min(sp, 0.1),
          kind: 'drag',
          pad: -1,
          position: [mx, my, mz],
          velocity: [0, 0, 0],
          duration: 0,
          displaced: 0,
          energy: 0,
          cnt: 0,
          lastT: t,
        };
      const kr = big ? kg / 3 : kg;
      drag.displaced += kr;
      drag.energy += kr * G * 1.5;
      drag.velocity[0] += mvx / sp;
      drag.velocity[2] += mvz / sp;
      drag.cnt++;
      drag.lastT = t;
      if (t - drag.t > 2.5) endDrag(t);
    } else if (drag && t - drag.lastT > 0.6) endDrag(drag.lastT);
  };
  pads.forEach((P, k) => {
    const mine = spans.map((s, si) => [s, si]).filter(([s]) => s.k === k),
      d = P.track.d;
    const ref = mine.reduce((a, [s]) => Math.max(a, s.mean), 0) || share;
    const mod = Math.max(5e3, ref / (2.3 * P.halfLength * P.halfWidth) / 0.14);
    const mk = (s) =>
      pad({
        halfLength: P.halfLength,
        halfWidth: P.halfWidth,
        height: (P.height || 0.5) * 0.8,
        modulus: mod,
        bearing: K * clamp(s ? s.ipeak / s.A / ptyp : 1, 0.5, 1.6) ** 0.7,
        limit: s ? s.limit : 0,
        friction,
      });
    let model = mk(null),
      csi = -1;
    for (let q = pa; q < pa + pn && q < NS; q++) {
      const f = mine.find(([s]) => q >= s.i && q <= s.e);
      if (f && f[1] !== csi) {
        csi = f[1];
        model = mk(f[0]);
      }
      let r;
      if (f) {
        const s = f[0],
          o = q * 16,
          F = [d[o + 6], d[o + 7], d[o + 8]];
        const N = Math.max(0, -F[1]);
        r = model.step(F[1] < -1 ? F : [0, -2, 0], 1 / hz, { normal: s.nrm });
        if (s.launch && (s.e - q) / hz < 0.35) {
          const u = 1 - (s.e - q) / hz / 0.35;
          r.slip = Math.max(r.slip, 0.7 + 0.6 * u * (N > 0 ? 1 : 0.5));
          r.grip = Math.max(r.grip, 0.8 * (1 - 0.5 * sstep(0.7, 1, u)));
        }
        target[csi][q - s.i] = q > s.i ? Math.max(r.sink, target[csi][q - s.i - 1]) : r.sink;
      } else r = model.step([0, 0, 0], 1 / hz);
      pack(RD, (q - pa) * RS + k * ST, r);
    }
  });
  const dt = 1 / 15,
    wdt = n > 300 ? 0.3 : 0.2,
    nRel = clamp(Math.round(0.25 / cell), 1, 6);
  let t = tA,
    tw = 0,
    ki = 0,
    active = 0;
  const stepTo = (t1) => {
    while (t < t1 - 1e-6) {
      const h = Math.min(dt, t1 - t);
      t += h;
      curT = t;
      const q = ix(t);
      spans.forEach((s, si) => {
        if (t < T(s.i) || s.gstage >= 3) return;
        const gs = s.launch ? s.tr - 0.33 : 1e9;
        if (t < gs + 0.05) {
          const b = s.done;
          pressSpan(s, si, q);
          if (s.done > b) active = 6;
        }
        while (s.gstage < 3 && t >= gs + 0.11 * (s.gstage + 1) - 1e-6) (gougeSpan(s, ++s.gstage), (active = 8));
      });
      if (wings)
        for (const W of wings)
          if (W.t <= t && !W.done) {
            W.done = true;
            W.kg = bed.scrape(W.a[0], W.a[1], W.b[0], W.b[1], W.r, W.d);
            if (W.kg > 0) active = Math.max(active, 3);
          }
      tacc += h;
      if (tj && trad && tacc > 0.1 - 1e-6) {
        tailStep(t, tacc);
        tacc = 0;
        active = Math.max(active, drag ? 2 : 0);
      }
      if (active > 0) {
        bed.relax(nRel);
        active--;
      }
      if (wash) {
        tw += h;
        if (tw >= wdt - 1e-6) {
          bed.erode(wind, tw);
          tw = 0;
        }
      }
    }
  };
  let tacc = 0;
  for (; ki < kt.length; ki++) {
    stepTo(kt[ki]);
    if (active > 0) bed.relax(nRel * 2);
    snap();
  }
  if (drag) endDrag(drag.lastT);
  while (keys.length > 2 && diff(keys[keys.length - 1], keys[keys.length - 2]) < 2e-4) {
    keys.pop();
    kt.pop();
  }
  spans.forEach((s) => {
    const R = Math.sqrt(s.P.halfLength * s.P.halfWidth);
    const v = s.on?.velocity || [s.ux * 2, -3, s.uz * 2],
      I0 = s.on?.impulse || [0, 0, 0],
      m = s.on?.mass || mass / 4;
    const ke = (0.5 * (I0[0] ** 2 + I0[1] ** 2 + I0[2] ** 2)) / m;
    if (s.tc >= -0.01 && s.tc <= dur)
      events.push({
        t: s.tc,
        kind: 'footfall',
        pad: s.k,
        position: [s.x, s.y, s.z],
        velocity: [...v],
        displaced: s.kg,
        energy: Math.max(s.work, 0.3 * ke),
        radius: R,
        impulse: [...I0],
        normal: s.nrm.slice(),
      });
    if (s.launch) {
      const I1 = s.off.impulse,
        sp = 3 + 3 * s.kick,
        ke1 = (0.5 * (I1[0] ** 2 + I1[1] ** 2 + I1[2] ** 2)) / m;
      events.push({
        t: s.tr - 0.22,
        kind: 'pushoff',
        pad: s.k,
        position: [s.x + s.gx * R * 0.6, s.y, s.z + s.gz * R * 0.6],
        velocity: [s.gx * sp, 0.55 * sp, s.gz * sp],
        duration: 0.3,
        displaced: s.kg2,
        energy: Math.max(s.kg2 * sp * sp * 0.5, 0.15 * ke1),
        radius: R,
        impulse: [...I1],
        normal: s.nrm.slice(),
      });
    }
  });
  events.sort((a, b) => a.t - b.t);
  if (wings)
    for (let i = 0; i < wings.length; i++) {
      const W = wings[i];
      if (!(W.kg > 5)) continue;
      let kg = 0,
        e = i;
      for (; e < wings.length && wings[e].side === W.side && wings[e].t - W.t < 1; e++) {
        kg += wings[e].kg || 0;
        wings[e].kg = 0;
      }
      const v = W.v;
      events.push({
        t: W.t,
        kind: 'drag',
        pad: -1,
        source: 'creature/wing' + (W.side ? 'R' : 'L'),
        position: [W.a[0], bed.heightAt(W.a[0], W.a[1]), W.a[1]],
        velocity: v,
        duration: Math.max(0.3, wings[e - 1].t - W.t),
        displaced: kg,
        energy: kg * 15,
        mass: 200,
        radius: 0.6,
      });
      i = e - 1;
    }
  events.sort((a, b) => a.t - b.t);
  if (opt.rawPadRec) {
    return {
      times: Float32Array.from(kt),
      keys,
      events,
      padRec: {
        d: RD,
        n: pn,
        hz,
        t0: T(pa),
        stride: RS,
        pa,
        pb,
        tA0: T(pa),
        tB0: T(pb),
        padIds: pads.map((P) => P.id),
        ids,
      },
    };
  }
  const padPress = makePadPress({
    d: RD,
    n: pn,
    hz,
    t0: T(pa),
    stride: RS,
    tA0: T(pa),
    tB0: T(pb),
    padIds: pads.map((P) => P.id),
    ids,
  });
  return { times: Float32Array.from(kt), keys, padPress, events };
}

export function makePadPress({ d, n, hz, t0, stride, tA0, tB0, padIds, ids }) {
  const rec = table(n, hz, t0, stride);
  rec.d.set(d);
  const empty = () => {
    const o = {};
    for (const id of ids) o[id] = zero();
    return o;
  };
  const tmp = new Float32Array(stride);
  return (tt) => {
    if (!(tt > tA0) || tt >= tB0) return empty();
    rec.at(tt, tmp);
    const o = {};
    padIds.forEach((id, k) => {
      const a = k * ST,
        l = Math.hypot(tmp[a + 4], tmp[a + 5], tmp[a + 6]) || 1;
      o[id] = {
        sink: tmp[a] > 0.18 ? 0.18 + (tmp[a] - 0.18) * 0.5 : tmp[a],
        spread: tmp[a + 1],
        flatten: tmp[a + 2],
        pressure: tmp[a + 3],
        sinkDir: [tmp[a + 4] / l, tmp[a + 5] / l, tmp[a + 6] / l],
        shear: [tmp[a + 7], tmp[a + 8], tmp[a + 9]],
        slip: tmp[a + 10],
        grip: tmp[a + 11],
        contactRadius: tmp[a + 12],
      };
    });
    for (const id of IDS) if (!o[id]) o[id] = zero();
    return o;
  };
}
function pack(D, a, r) {
  D[a] = r.sink;
  D[a + 1] = r.spread;
  D[a + 2] = r.flatten;
  D[a + 3] = r.pressure;
  D.set(r.sinkDir, a + 4);
  D.set(r.shear, a + 7);
  D[a + 10] = r.slip;
  D[a + 11] = r.grip;
  D[a + 12] = r.contactRadius;
}
function diff(a, b) {
  let m = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d > m) m = d;
  }
  return m;
}
