import { NT, NF, NR, NS, JG, NJ } from './mesh.js';

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a, f = [1, 0, 0]) => {
  const l = len3(a);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [f[0], f[1], f[2]];
};
const vec = (a) => [+a[0] || 0, +a[1] || 0, +a[2] || 0];
const perp = (a, d) => mad(a, d, -dot(a, d));
const cl = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const rot = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
};
const anyPerp = (d) => norm(perp(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d));

const cone = (v, axis, cmin) => {
  const c = dot(v, axis);
  if (c >= cmin) return v;
  const q = norm(perp(v, axis), anyPerp(axis));
  return add(mul(axis, cmin), mul(q, Math.sqrt(1 - cmin * cmin)));
};
const UP = [0, 1, 0],
  DOWN = [0, -1, 0],
  TAU = Math.PI * 2;

export { NJ };
const HZ = 60,
  SUB = 3;

const NSEG = 16,
  NCH = NSEG * 3 + 8;

export function makeRig(mesh, world, opt = {}) {
  const { len, r } = mesh.size,
    jx = mesh.jx;
  const O = {
    crosswise: 0.4,
    drop: 0.7,
    reach: -0.1,
    side: 0,
    roll: 0.3,
    sag: 1,
    swing: 1.1,
    struggle: 0.5,
    hang: 1,
    tilt: 0.4,
    turn: 0,
    fwd: 0.7,
    whip: 0.5,
    axis: [0.7, 0.4, 0.65],
    back: [-0.4, 1, 0],
    arc: [
      [1, -0.1, 0.4],
      [1, -0.55, 0.15],
      [-0.5, -1, -0.5],
      [-0.2, -1, -0.3],
    ],
    curl: 0.6,
    twist: 0.05,
    squeeze: 0.1,
    ...opt,
  };
  if (O.axis && !opt.axis) O.axis = [O.fwd, O.tilt, O.axis[2]];
  if (O.back && !opt.back) O.back = [O.back[0], O.back[1], O.turn];
  const src = () => {
    const F = world.fox,
      M = world.motion;
    return {
      prey: F?.prey || M?.prey,
      ev: F?.hero?.evaluate || F?.evaluate || M?.evaluate,
      owner: F?.hero?.evaluate ? F.hero : F?.evaluate ? F : M,
    };
  };
  const evalAt = (S, t) => {
    try {
      return typeof S.ev === 'function' ? S.ev.call(S.owner, t) : null;
    } catch {
      return null;
    }
  };
  const sample = (prey, t) => {
    const s = prey.at(t);
    return s && s.p && s.d && Number.isFinite(s.p[0] + s.p[1] + s.p[2]) ? s : null;
  };
  const visOf = (s) => (s.v === undefined || s.v === null ? 1 : cl(+s.v || 0, 0, 1));
  const heldOf = (s, e) =>
    s.held !== undefined && s.held !== null
      ? cl(+s.held || 0, 0, 1)
      : e?.mouth
        ? 1 - sm(0.09, 0.16, len3(sub(s.p, e.mouth)))
        : 1;
  const ground = (x, z) => {
    const T = world.terrain;
    const g = typeof T?.height === 'function' ? T.height(x, z) : NaN;
    return Number.isFinite(g) ? g : -1e9;
  };
  let cal = null;
  function calibrate(list) {
    let acc = [0, 0, 0],
      wsum = 0,
      n = 0,
      side = 0,
      m1 = 0,
      m2 = 0;
    for (const q of list) {
      if (!q || q.held < 0.9 || !q.f) continue;
      side += dot(q.d, cross(q.f, UP));
      const c = cross(q.f, q.d),
        l = len3(c);
      if (l < 0.25) continue;
      const b = mul(c, 1 / l),
        a = cross(b, q.f),
        w = (1 - Math.abs(q.f[1])) ** 2,
        al = dot(q.f, q.d);
      acc = mad(acc, [dot(UP, a), dot(UP, b), 0], w);
      wsum += w;
      n++;
      m1 += al;
      m2 += al * al;
    }
    const sd = side < 0 ? -1 : 1;
    if (n < 5 || wsum < 0.5) return { side: sd, k: null };
    const rigid = m2 / n - (m1 / n) ** 2 < 0.01;
    return { side: sd, k: rigid && len3(acc) / wsum > 0.8 ? norm(acc) : null };
  }
  function headUp(f, d) {
    if (cal?.k) {
      const c = cross(f, d);
      if (len3(c) > 0.25) {
        const b = norm(c),
          a = cross(b, f);
        return norm(add(mul(a, cal.k[0]), mul(b, cal.k[1])));
      }
    }
    return norm(mad(perp(UP, f), [0.3, 0, 0.2], 0.05), anyPerp(f));
  }
  const lat0 = (f, hu) => norm(cross(f, hu));
  const inFrame = (a, fore, lat) => add(add(mul(fore, a[0]), mul(UP, a[1])), mul(lat, a[2]));
  function frame(q, held, prevUp) {
    let d = q.d,
      p = q.p,
      f = q.f,
      hu = UP;
    let ref = perp(UP, d);
    if (f && held > 0 && O.hang > 0) {
      hu = headUp(f, d);
      const lat = mul(norm(cross(f, hu)), cal ? cal.side : dot(d, lat0(f, hu)) < 0 ? -1 : 1);
      const lift = norm(mix(UP, hu, 0.35));
      const fh = norm([f[0], 0, f[2]], [1, 0, 0]);
      const dh = O.axis
        ? norm(inFrame(O.axis, fh, lat))
        : norm(add(add(mul(lift, Math.sin(O.tilt)), mul(lat, Math.cos(O.tilt))), mul(f, O.fwd)));
      const k = held * O.hang;
      d = norm(mix(d, dh, k), dh);
      p = mad(mad(mad(p, hu, -O.drop * r * held), f, O.reach * r * held), lat, O.side * r * held);
      const bk = O.back
        ? norm(inFrame(O.back, fh, lat))
        : norm(add(add(mul(fh, -0.6 * Math.cos(O.turn)), mul(lat, Math.sin(O.turn))), mul(UP, 0.9)));
      const up = norm(perp(mix(norm(perp(UP, d), bk), bk, k), d), anyPerp(d));
      return { p, d, up, s: cross(d, up), fore: fh, lat };
    }
    if (f && held > 0) {
      hu = headUp(f, d);
      const lat0 = norm(cross(f, hu)),
        sg = cal ? cal.side : dot(d, lat0) < 0 ? -1 : 1;
      const lat = mul(lat0, sg),
        along = dot(d, f),
        across = dot(d, lat),
        vert = dot(d, hu);
      const amt = O.crosswise * held * sm(0.25, 0.5, across);
      if (amt > 0) {
        const ang = Math.atan2(along, across),
          lim = 0.12,
          a2 = ang - (ang - cl(ang, -lim, lim)) * amt;
        const h = Math.sqrt(Math.max(0, 1 - vert * vert));
        d = norm(add(add(mul(lat, Math.cos(a2) * h), mul(f, Math.sin(a2) * h)), mul(hu, vert)), d);
      }
      p = mad(mad(mad(p, hu, -O.drop * r * held), f, O.reach * r * held), lat, O.side * r * held);
      ref = add(
        mul(perp(UP, d), 1 - 0.45 * held),
        mul(perp(hu, d), held * (0.45 + 0.6 * sm(0.6, 0.95, Math.abs(d[1])))),
      );
    }
    if (prevUp) ref = mad(ref, perp(prevUp, d), sm(0.6, 0.95, Math.abs(d[1])) * (f ? 1 - held : 1));
    let up = norm(perp(ref, d), prevUp ? norm(perp(prevUp, d), anyPerp(d)) : anyPerp(d));
    let fore = cross(d, up);
    if (f && held > 0) {
      const k = norm(mad(perp(perp(f, hu), d), fore, 0.15), fore);
      fore = k;
      up = norm(perp(mad(up, k, -Math.tan(O.roll) * held), d), up);
    }
    return { p, d, up, s: cross(d, up), fore };
  }
  const struggleAt = (tau) =>
    tau < -0.3 || tau > 1.3
      ? 0
      : O.struggle *
        (sm(-0.3, 0.05, tau) * (1 - sm(0.5, 0.95, tau)) * (0.75 + 0.25 * Math.sin(tau * 9.0 + 0.6)) +
          0.3 * sm(1.05, 1.1, tau) * (1 - sm(1.13, 1.28, tau)));
  function targets(G, held, tone, tau, free, out) {
    const { d, up, s, fore } = G,
      limp = (0.35 + 0.65 * held) * free;
    const g = mul(DOWN, limp * O.sag * (1 - 0.65 * Math.min(1, tone)));
    const w1 = Math.sin(TAU * 3.6 * tau) * tone,
      w2 = Math.sin(TAU * 2.8 * tau + 1.3) * tone,
      w3 = Math.sin(TAU * 4.1 * tau + 2.1) * tone;
    const back = mul(d, -1);
    const hf = mad(mad(mul(fore, 0.25 * held), s, 0.7 * w1), up, 0.6 * w2);
    const rf = mad(mad(mul(fore, -0.05 * held), s, -0.75 * w2), up, 0.65 * w3);
    if (G.lat && O.hang > 0) {
      const k = held * O.hang * (1 - 0.4 * Math.min(1, tone));
      const wig = mad(mul(s, 0.5 * w1), up, 0.4 * w2),
        wig2 = mad(mul(s, 0.6 * w2), up, 0.5 * w3);
      if (O.arc) {
        for (let i = 0; i < 4; i++) {
          const a = O.arc[i],
            v = norm(inFrame([a[0], i > 1 ? a[1] * O.sag : a[1], a[2]], fore, G.lat));
          out[i] = norm(add(mix(i < 2 ? d : back, v, k), mul(i < 2 ? wig : wig2, i & 1 ? 0.8 : 0.5)));
        }
        return;
      }
      out[0] = norm(add(mad(mad(d, fore, 0.7 * k), DOWN, 0.45 * k), mul(wig, 0.5)));
      out[1] = norm(add(mad(mad(mul(d, 0.5), DOWN, 0.8 * k), fore, 1.1 * k), wig));
      out[2] = norm(add(mad(mad(back, DOWN, 1.1 * k * O.sag + 0.01), fore, 0.3 * k), mul(wig2, 0.6)));
      out[3] = norm(add(mad(mad(mul(back, 0.6), DOWN, 1.7 * k * O.sag + 0.01), up, -0.2 * k), wig2));
      return;
    }
    out[0] = norm(add(mad(d, g, 0.42), mul(hf, 0.6)));
    out[1] = norm(add(mad(d, g, 0.95), hf));
    out[2] = norm(add(mad(back, g, 0.6), mul(rf, 0.6)));
    out[3] = norm(add(mad(back, g, 1.45), rf));
  }
  function tailTarget(k, G, root, held, tone, tau, free) {
    const u = (k + 0.5) / 4,
      g = mul(DOWN, (0.4 + 0.6 * held) * free);
    const curl = mad(
      mad(mul(G.fore, (-0.9 + 2.0 * u) * held), G.up, 0.5 * Math.sin(u * 4.5) * held),
      G.s,
      0.3 * Math.sin(u * 3.5 + 1) * held + 0.6 * tone * Math.sin(TAU * 3.5 * tau - u * 3.0),
    );
    let v = add(add(mul(root, 1.3 - 1.5 * u), mul(curl, O.curl)), mul(g, 0.6 + 2.0 * u));
    v = mad(v, G.up, -0.25);
    return cone(norm(v, root), root, -0.1);
  }
  function legTarget(i, k, G, B, held, tone, tau, free) {
    const L = mesh.legs[i],
      { T, U, S } = B,
      ph = i * 1.9 + (L.hind ? 0.7 : 0);
    const asym = (L.sd > 0 ? 1 : -1) * (L.hind ? 0.18 : -0.15);
    let fw = (L.hind ? (k ? -0.6 : -0.4) : k ? 0.3 : 0.2) + asym,
      out = (L.hind ? 0.36 : 0.32) + (k ? -0.05 : 0.05);
    const kick = Math.sin(TAU * (L.hind ? 5.0 : 5.8) * tau + ph - k * 0.8) * tone;
    fw += (L.hind ? 0.85 : 0.75) * kick;
    out += 0.25 * Math.sin(TAU * 3.7 * tau + ph) * tone;
    const anat = norm(add(add(mul(U, -1), mul(T, fw)), mul(S, out * L.sd)));
    const hang = norm(add(add(mul(DOWN, 1), mul(T, fw * 0.7)), mul(S, out * 0.8 * L.sd)));
    let v = norm(mix(anat, hang, (k ? 0.75 : 0.55) * free * (0.4 + 0.6 * held) * (1 - 0.7 * Math.min(1, tone))), anat);
    if (free < 1) v = norm(mix(norm(add(mul(T, L.hind ? -0.8 : 0.8), mul(S, 0.6 * L.sd))), v, free), v);
    return cone(v, anat, 0.4 * free - 0.2);
  }
  const basis = (T, U0) => {
    const U = norm(perp(U0, T), anyPerp(T));
    return { T, U, S: cross(T, U) };
  };
  const bodyFrames = (G, D) => [basis(norm(add(D[0], D[1])), G.up), basis(mul(norm(add(D[2], D[3])), -1), G.up)];
  let bake = null;
  function read(S, t) {
    const s = sample(S.prey, t);
    if (!s) return null;
    const e = evalAt(S, t),
      f = e?.headFwd ? norm(vec(e.headFwd)) : null;
    return { p: vec(s.p), d: norm(vec(s.d)), v: visOf(s), held: heldOf(s, e), f, shake: cl(+e?.shake || 0, 0, 1) };
  }
  const FQ = [4.0, 3.3, 2.6, 2.2, 2.8, 2.5, 2.2, 2.0],
    ZT = [0.55, 0.5, 0.32, 0.28, 0.35, 0.32, 0.3, 0.28];
  const GAIN = [0.18, 0.26, 0.6, 0.8, 0.5, 0.6, 0.7, 0.8],
    LIM = [0.35, 0.5, 0.6, 0.85, 0.8, 0.9, 1.0, 1.1];
  mesh.legs.forEach((L, i) => {
    const j = [1, 0.88, 1.06, 0.94][i],
      f = (L.hind ? 3.6 : 4.4) * j;
    FQ.push(f, f * 0.85);
    ZT.push(0.45, 0.4);
    GAIN.push(0.5, 0.65);
    LIM.push(0.7, 0.85);
  });
  const PARENT = [-1, 0, -1, 2, 3, 4, 5, 6, -1, 8, -1, 10, -1, 12, -1, 14];
  function solveStatic(G, held, tone, tau, free) {
    const D = new Array(NSEG);
    targets(G, held, tone, tau, free, D);
    const E = bodyFrames(G, D);
    for (let k = 0; k < 4; k++) D[4 + k] = tailTarget(k, G, D[3], held, tone, tau, free);
    for (let i = 0; i < 4; i++)
      for (let k = 0; k < 2; k++)
        D[8 + i * 2 + k] = legTarget(i, k, G, E[mesh.legs[i].hind ? 1 : 0], held, tone, tau, free);
    return D;
  }
  const freeAt = (p, held) => {
    const h = p[1] - ground(p[0], p[2]);
    return 1 - (1 - held) * (1 - sm(1.0 * r, 3.5 * r, h));
  };
  function precompute(S) {
    const dur = cl(+(world.timeline?.duration || world.motion?.duration || 20) || 20, 1, 120);
    let a = -1,
      b = -1;
    const step = Math.max(0.1, dur / 400);
    const has = (t) => {
      try {
        return sample(S.prey, t);
      } catch {
        return null;
      }
    };
    for (let t = 0; t <= dur + 1e-6; t += step)
      if (has(t)) {
        if (a < 0) a = t;
        b = t;
      }
    bake = { prey: S.prey, n: 0 };
    if (a < 0) return bake;
    const t0 = Math.max(-0.5, a - step),
      t1 = Math.min(dur + 0.5, b + step + 0.5, t0 + 40),
      n = Math.ceil((t1 - t0) * HZ) + 1;
    const Q = new Array(n);
    for (let i = 0; i < n; i++) {
      try {
        Q[i] = read(S, t0 + i / HZ);
      } catch {
        Q[i] = null;
      }
    }
    cal = calibrate(Q);
    let tc = -1,
      tr = -1;
    for (let i = 0; i < n; i++) {
      const q = Q[i];
      if (!q || q.held < 0.5) continue;
      if (tc < 0) tc = i;
      if (q.v > 0.5 && q.p[1] - ground(q.p[0], q.p[2]) > 0.5 * r) {
        tr = i;
        break;
      }
    }
    if (tr < 0 || tr - tc > 2.5 * HZ) tr = tc;
    const tS = t0 + Math.max(tr, 0) / HZ;
    const jump = (i) => !Q[i] || !Q[i - 1] || len3(sub(Q[i].p, Q[i - 1].p)) > 12 / HZ + 0.05;
    const Araw = new Array(n).fill(null).map(() => [0, 0, 0]);
    for (let i = 1; i < n - 1; i++)
      if (!jump(i) && !jump(i + 1)) Araw[i] = mul(sub(add(Q[i - 1].p, Q[i + 1].p), mul(Q[i].p, 2)), HZ * HZ);
    const A = Araw.map((_, i) => {
      let s = [0, 0, 0],
        w = 0;
      for (let k = -2; k <= 2; k++) {
        const j = i + k;
        if (j < 0 || j >= n) continue;
        const g = 3 - Math.abs(k);
        s = mad(s, Araw[j], g);
        w += g;
      }
      s = mul(s, O.swing / w);
      const l = len3(s),
        m = 16;
      return l > 1e-6 ? mul(s, (m * Math.tanh(l / m)) / l) : s;
    });
    const out = new Float32Array(n * NCH),
      P0 = new Float32Array(n * 3).fill(NaN);
    let X,
      Vv,
      held = 0,
      prevUp = null,
      rollV = 0,
      rollX = 0,
      prevD = null;
    let W1 = [0, 0, 0],
      W1v = [0, 0, 0],
      W2 = [0, 0, 0],
      W2v = [0, 0, 0],
      shk = 0,
      prevF = null;
    const dt = 1 / (HZ * SUB);
    for (let i = 0; i < n; i++) {
      const q = Q[i];
      if (!q) continue;
      const t = t0 + i / HZ,
        fresh = i === 0 || jump(i);
      held = fresh ? q.held : held + (q.held - held) * 0.25;
      const G = frame(q, held, prevUp);
      prevUp = G.up;
      const tau = t - tS,
        tone = tc < 0 ? 0 : struggleAt(tau) * held,
        free = freeAt(q.p, held);
      const T = solveStatic(G, held, tone, tau, free);
      if (fresh) {
        X = T.map(() => [0, 0, 0]);
        Vv = T.map(() => [0, 0, 0]);
        rollV = rollX = 0;
        prevD = G.d;
        W1 = W1v = W2 = W2v = [0, 0, 0];
        prevF = q.f;
      }
      shk += ((q.shake || 0) * held * O.whip - shk) * (q.shake > shk ? 0.3 : 0.08);
      let whip = [0, 0, 0],
        whip2 = [0, 0, 0];
      if (shk > 0.01 && !fresh) {
        const raw = mul(Araw[i], 1 / 9.81),
          l = len3(raw),
          drive = l > 1e-6 ? mul(raw, (3.0 * Math.tanh(l / 2.0)) / l) : raw;
        const tf2 = q.f && prevF ? mul(sub(q.f, prevF), HZ * 0.12) : [0, 0, 0];
        let goal = mul(add(drive, tf2), -1);
        if (G.lat) {
          const lat3 = dot(drive, G.lat);
          goal = mad(goal, G.fore, 0.9 * lat3 + 0.5 * drive[1]);
        }
        const w = TAU * 4.2,
          w2 = TAU * 3.4;
        for (let k = 0; k < SUB; k++) {
          W1v = mad(W1v, mad(mul(sub(goal, W1), w * w), W1v, -2 * 0.45 * w), dt);
          W1 = mad(W1, W1v, dt);
          W2v = mad(W2v, mad(mul(sub(W1, W2), w2 * w2), W2v, -2 * 0.3 * w2), dt);
          W2 = mad(W2, W2v, dt);
        }
        const lim = (v, m) => {
          const e = len3(v);
          return e > 1e-9 ? mul(v, (m * Math.tanh(e / m)) / e) : v;
        };
        whip = mul(lim(W1, 1.4), Math.min(1, shk * 1.3));
        whip2 = mul(lim(W2, 1.8), Math.min(1, shk * 1.3));
      } else {
        W1 = mul(W1, 0.9);
        W2 = mul(W2, 0.9);
        W1v = W2v = [0, 0, 0];
      }
      prevF = q.f;
      const turn = mul(sub(G.d, prevD), O.swing);
      prevD = G.d;
      const acc = mul(A[i], ((0.3 + 0.7 * held) * free) / 9.81),
        push = cl(dot(acc, G.s), -1.5, 1.5);
      const stiff = 1 + 0.6 * Math.min(1, tone),
        D = new Array(NSEG);
      for (let k = 0; k < SUB; k++) {
        rollV += (-160 * rollX - 11 * rollV + 30 * push) * dt;
        rollX = cl(rollX + rollV * dt, -0.35, 0.35);
      }
      for (let j = 0; j < NSEG; j++) {
        const w = TAU * FQ[j] * stiff,
          w2 = w * w,
          c = 2 * ZT[j] * w,
          pa = PARENT[j];
        let goal = mul(perp(acc, T[j]), -GAIN[j]);
        if (pa >= 0) goal = mad(goal, perp(X[pa], T[j]), 0.35);
        let x = mad(X[j], perp(turn, T[j]), j < 2 ? -0.3 : j < 8 ? 0.4 : 0),
          v = Vv[j];
        for (let k = 0; k < SUB; k++) {
          v = mad(v, mad(mul(sub(goal, x), w2), v, -c), dt);
          x = mad(x, v, dt);
        }
        x = perp(x, T[j]);
        v = perp(v, T[j]);
        const l = len3(x),
          cap = 1.6 * LIM[j];
        if (l > cap) {
          x = mul(x, cap / l);
          v = mul(v, 0.5);
        }
        X[j] = x;
        Vv[j] = v;
        const e = len3(x),
          soft = e > 1e-9 ? mul(x, (LIM[j] * Math.tanh(e / LIM[j])) / e) : x;
        D[j] = norm(add(T[j], soft), T[j]);
        if (shk > 0.01) {
          const wv =
            j === 0
              ? mul(whip, 0.3)
              : j === 1
                ? mul(whip, 0.6)
                : j === 2
                  ? mul(whip, 1.3)
                  : j === 3
                    ? mul(mix(whip, whip2, 0.5), 1.6)
                    : j < 8
                      ? mul(mix(whip2, whip, 0.3), 0.8 + 0.15 * (j - 4))
                      : mul(whip2, 0.6);
          D[j] = norm(add(D[j], perp(wv, T[j])), D[j]);
        }
      }
      const twF = O.twist * held + 0.5 * tone * Math.sin(TAU * 2.7 * tau) + rollX,
        twR = -O.twist * held + 0.6 * tone * Math.sin(TAU * 3.3 * tau + 2) - rollX * 0.7;
      const o = i * NCH;
      for (let j = 0; j < NSEG; j++) out.set(D[j], o + j * 3);
      out.set([G.up[0], G.up[1], G.up[2], held, tone, twF, twR, free], o + NSEG * 3);
      P0.set(q.p, i * 3);
    }
    return (bake = { prey: S.prey, n, t0, out, P0, tS });
  }
  function pose(t) {
    const S = src();
    if (!S.prey || typeof S.prey.at !== 'function') return null;
    const s = sample(S.prey, t);
    if (!s) return null;
    const vis = visOf(s);
    if (vis < 0.02) return null;
    if (!bake || bake.prey !== S.prey) precompute(S);
    const q = read(S, t);
    let D,
      held,
      tone = 0,
      twF = 0,
      twR = 0,
      G,
      free = 1;
    const x = (t - bake.t0) * HZ;
    let i = Math.floor(x);
    let ok = bake.n > 0 && i >= 0 && i < bake.n;
    if (ok) {
      const P = bake.P0,
        gi = (k) => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]];
      if (!Number.isFinite(P[i * 3]) && i + 1 < bake.n) i++;
      const j = Math.min(bake.n - 1, i + 1),
        a = gi(i),
        b = Number.isFinite(P[j * 3]) ? gi(j) : a,
        u = b === a ? 0 : Math.max(0, x - i);
      ok = Number.isFinite(a[0]) && len3(sub(mix(a, b, u), q.p)) < 0.08;
      if (ok) {
        const c = (k) => bake.out[i * NCH + k] + (bake.out[j * NCH + k] - bake.out[i * NCH + k]) * u,
          c3 = (k) => [c(k), c(k + 1), c(k + 2)],
          o = NSEG * 3;
        held = c(o + 3);
        tone = c(o + 4);
        twF = c(o + 5);
        twR = c(o + 6);
        free = c(o + 7);
        G = frame(q, held, c3(o));
        D = new Array(NSEG);
        for (let k = 0; k < NSEG; k++) D[k] = norm(c3(k * 3));
      }
    }
    if (!ok) {
      held = q.held;
      G = frame(q, held, null);
      free = freeAt(q.p, held);
      D = solveStatic(G, held, 0, 0, free);
      twF = O.twist * held;
      twR = -O.twist * held;
    }
    return { p: G.p, d: G.d, up: G.up, vis, held, tone, M: skeleton(G, D, held, twF, twR, free) };
  }
  function put(M, j, o, P, T, U, S, R) {
    for (let k = 0; k < 3; k++) {
      let a = T[k],
        b = U[k],
        c = S[k];
      if (R) {
        const x = T[k],
          y = U[k],
          z = S[k];
        a = x * R[0][0] + y * R[1][0] + z * R[2][0];
        b = x * R[0][1] + y * R[1][1] + z * R[2][1];
        c = x * R[0][2] + y * R[1][2] + z * R[2][2];
      }
      const w = j * 12 + k * 4;
      M[w] = a;
      M[w + 1] = b;
      M[w + 2] = c;
      M[w + 3] = P[k] - (a * o[0] + b * o[1] + c * o[2]);
    }
  }
  const LEG_REST = [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ];
  function skeleton(G, D, held, twF, twR, free) {
    const M = new Float32Array(NJ * 12),
      P = new Array(NS),
      F = new Array(NS);
    P[JG] = G.p;
    const floor = free < 1 || (G.lat && O.hang > 0) ? ground(G.p[0], G.p[2]) : -1e9;
    const rest = G.lat && O.hang > 0 && G.p[1] > floor + 0.5 * r ? floor + 0.6 * r : -1e9;
    const walk = (sg, n, a, b) => {
      for (let k = 1; k <= n; k++) {
        const i = JG + sg * k,
          u = (k - 0.5) / n,
          dl = Math.abs(jx[i] - jx[i - sg]);
        let dir = norm(mix(mul(G.d, sg), a, sm(0.0, sg < 0 ? (O.arc ? 0.45 : 0.3) : 0.4, u)));
        dir = norm(mix(dir, b, sm(0.3, 0.75, u)));
        if (sg < 0 && P[i - sg][1] + dir[1] * dl < rest) {
          const hz = norm([dir[0] - G.fore[0] * 0.5, 0, dir[2] - G.fore[2] * 0.5]);
          const dy = cl((rest - P[i - sg][1]) / dl, -1, 0.3);
          dir = add(mul(hz, Math.sqrt(1 - dy * dy)), [0, dy, 0]);
        }
        P[i] = mad(P[i - sg], dir, dl);
      }
    };
    walk(1, NF, D[0], D[1]);
    walk(-1, NR, D[2], D[3]);
    for (let k = 1; k <= NT; k++) {
      const i = NT - k,
        x = cl(((k - 0.5) / NT) * 4 - 0.5, 0, 3),
        m = Math.min(2, Math.floor(x));
      let dir = norm(mix(D[4 + m], D[5 + m], x - m));
      if (k === 1) dir = norm(mix(D[3], dir, 0.6));
      P[i] = mad(P[i + 1], dir, jx[i + 1] - jx[i]);
      if (P[i][1] < floor + 0.004) P[i][1] = Math.max(P[i][1], Math.min(floor + 0.004, P[i + 1][1]));
    }
    for (let i = 0; i < NS; i++) F[i] = norm(sub(P[Math.min(NS - 1, i + 1)], P[Math.max(0, i - 1)]), G.d);
    const hs = JG + 3,
      hd = norm(sub(P[NS - 1], P[hs]), F[hs]);
    for (let i = hs + 1; i < NS; i++) {
      P[i] = mad(P[hs], hd, jx[i] - jx[hs]);
      F[i] = hd;
    }
    F[hs] = norm(mix(F[hs], hd, 0.6));
    const B = new Array(NS);
    const set = (i, U0) => {
      B[i] = basis(F[i], U0);
      const dist = jx[i] / (0.13 * len),
        sq = i >= NT ? 1 - O.squeeze * held * Math.exp(-dist * dist) : 1;
      const bl = i >= NT ? 1 + 0.02 * held * Math.exp(-(((Math.abs(jx[i]) - 0.2 * len) / (0.08 * len)) ** 2)) : 1;
      put(M, i, [jx[i], 0, 0], P[i], B[i].T, mul(B[i].U, sq * bl), mul(B[i].S, (1 + (1 - sq) * 0.6) * bl));
    };
    set(JG, G.up);
    for (let k = 1; k <= NF; k++) {
      const i = JG + k;
      set(i, rot(B[i - 1].U, F[i], (twF / 3) * (k <= 3 ? 1 : 0)));
    }
    for (let k = 1; k <= JG; k++) {
      const i = JG - k;
      set(i, rot(B[i + 1].U, F[i], k <= NR ? twR / NR : 0));
    }
    mesh.legs.forEach((L, li) => {
      const [b0, w] = mesh.spineW(L.x),
        o0 = b0 * 12,
        o1 = o0 + 12,
        j = L.j0 * 12;
      for (let k = 0; k < 12; k++) M[j + k] = M[o0 + k] + (M[o1 + k] - M[o0 + k]) * w;
      const at = [0, 1, 2].map(
        (k) => M[j + k * 4] * L.o[0] + M[j + k * 4 + 1] * L.o[1] + M[j + k * 4 + 2] * L.o[2] + M[j + k * 4 + 3],
      );
      const col = (c) => norm([M[j + c], M[j + 4 + c], M[j + 8 + c]]);
      const bT = col(0),
        bU = col(1);
      const a = D[8 + li * 2],
        b = D[9 + li * 2];
      const crook = mul(bT, L.hind ? 0.2 : -0.15);
      const dirs = [
        norm(mad(a, crook, 1)),
        norm(mad(mix(a, b, 0.5), crook, -0.8)),
        norm(mad(b, bT, L.hind ? 0.15 : -0.08)),
      ];
      let cur = at,
        y = 0,
        U = bT;
      for (let k = 0; k < 3; k++) {
        const T = cone(dirs[k], mul(bU, -1), -0.5),
          fr = basis(T, U);
        U = fr.U;
        put(M, L.j0 + 1 + k, [L.o[0], L.o[1] - y, L.o[2]], cur, fr.T, fr.U, fr.S, LEG_REST);
        cur = mad(cur, T, L.L[k]);
        y += L.L[k];
      }
    });
    return M;
  }
  const rows = (st, out, o = 0) => {
    out.set(st.M, o);
    return out;
  };
  function skin(st, out) {
    const M = st.M,
      V = mesh.pos,
      N = mesh.nrm;
    for (let v = 0; v < mesh.vertexCount; v++) {
      const b = mesh.skin[v * 2],
        w = mesh.skin[v * 2 + 1];
      for (let k = 0; k < 3; k++) {
        let p = 0,
          m = 0;
        for (let c = 0; c < 2; c++) {
          const o = (b + c) * 12 + k * 4,
            g = c ? w : 1 - w,
            i = v * 3;
          p += g * (M[o] * V[i] + M[o + 1] * V[i + 1] + M[o + 2] * V[i + 2] + M[o + 3]);
          m += g * (M[o] * N[i] + M[o + 1] * N[i + 1] + M[o + 2] * N[i + 2]);
        }
        out[v * 8 + k] = p;
        out[v * 8 + 4 + k] = m;
      }
    }
    return out;
  }
  const S0 = src();
  if (S0.prey && typeof S0.prey.at === 'function') precompute(S0);
  return { pose, rows, skin, ROWS: NJ * 3, info: () => bake && { frames: bake.n, t0: bake.t0, struggle: bake.tS } };
}
