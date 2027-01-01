import { bake, curveAt, hostCover } from './model.js';
import { makePatches, place, muzzle } from './patch.js';

const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function makeDriver(H, world, tufts, host, opt = {}) {
  const B = bake(H, world, tufts, host, opt),
    NB = B.NB,
    n = B.n;
  const c0 = new Float32Array(n),
    c1 = new Float32Array(n),
    c2 = new Float32Array(n),
    c3 = new Float32Array(n);
  const D = {
    B,
    n,
    cov: new Float32Array(n),
    grad: new Float32Array(3 * n),
    left: new Float32Array(n).fill(1),
    loose: new Float32Array(n),
    ref: new Float32Array(n),
    w: new Float32Array(n).fill(1),
    flow: new Float32Array(3 * n),
  };
  const isLive = new Uint8Array(n);
  const pool = Int8Array.from(NB.grp, (g) => (g < 0 ? -1 : g === 0 || g === 5 ? 0 : g <= 2 ? 1 : 2));
  let live = Int32Array.from({ length: n }, (_, i) => i);
  if (B.ok) {
    const m = new Uint8Array(n);
    for (const i of B.act) {
      m[i] = 1;
      for (let e = NB.start[i]; e < NB.start[i + 1]; e++) m[NB.idx[e]] = 1;
    }
    const m1 = m.slice();
    for (let i = 0; i < n; i++) if (m1[i]) for (let e = NB.start[i]; e < NB.start[i + 1]; e++) m[NB.idx[e]] = 1;
    tufts.forEach((q, i) => {
      if (/^(head|jaw)/.test(q.bone)) m[i] = 1;
    });
    live = live.filter((i) => m[i]);
  }
  const L3 = [0, 1, 2].map((p) => live.filter((i) => pool[i] === p)),
    Lx = live.filter((i) => pool[i] < 0);
  const sum = (a, p) => {
    let s = 0;
    const l = L3[p];
    for (let j = 0; j < l.length; j++) s += a[l[j]];
    return s;
  };
  const blurL = (src, dst, amt) => {
    const { start, idx, w } = NB;
    for (let j = 0; j < live.length; j++) {
      const i = live[j];
      let s = src[i],
        t = 1;
      for (let e = start[i]; e < start[i + 1]; e++) {
        s += src[idx[e]] * w[e];
        t += w[e];
      }
      dst[i] = src[i] + (s / t - src[i]) * amt;
    }
  };
  const keep = new Float32Array(n).fill(1);
  const R = H.rest?.data || H.body?.rest?.data;
  let eyeAt = null;
  if (R) {
    let eye = [0, 0, 0],
      ne = 0;
    for (let o = 0; o < R.length; o += 20)
      if (Math.round(R[o + 15]) === 8) {
        eye[0] += R[o];
        eye[1] += R[o + 1];
        eye[2] += Math.abs(R[o + 2]);
        ne++;
      }
    if (ne) {
      eye = eyeAt = eye.map((v) => v / ne);
      tufts.forEach((q, i) => {
        if (/^(head|jaw)/.test(q.bone))
          keep[i] = ss(0.012, 0.024, Math.hypot(q.root[0] - eye[0], q.root[1] - eye[1], Math.abs(q.root[2]) - eye[2]));
      });
    }
  }
  {
    const { start, idx, w } = NB;
    for (let i = 0; i < n; i++) {
      let x = 0,
        y = 0,
        z = 0;
      const add = (j, k) => {
        const q = tufts[j],
          a = q.tip[0] - q.root[0],
          b = q.tip[1] - q.root[1],
          c = q.tip[2] - q.root[2],
          l = Math.hypot(a, b, c) || 1;
        x += (a / l) * k;
        y += (b / l) * k;
        z += (c / l) * k;
      };
      add(i, 1);
      for (let e = start[i]; e < start[i + 1]; e++) add(idx[e], w[e]);
      const l = Math.hypot(x, y, z) || 1;
      D.flow[3 * i] = x / l;
      D.flow[3 * i + 1] = y / l;
      D.flow[3 * i + 2] = z / l;
    }
  }
  const hostAt = (t, out) => {
    const f = cl((t - B.t0) * B.hh, 0, B.HN - 1.001),
      k = f | 0,
      u = f - k;
    for (let i = 0; i < n; i++) out[i] = hostCover(B.HL[k * n + i] * (1 - u) + B.HL[(k + 1) * n + i] * u);
    return out;
  };
  let pre,
    post,
    sPre,
    sPost,
    tS0 = 0,
    tS1 = 0,
    glob = null,
    warp = 1,
    mid = 0.4,
    top = 1,
    tEnd = 0;
  const full = new Float32Array(n);
  let brief = 0;
  const lost = (i, t) => {
    const d = sPre[i] - sPost[i];
    return d > 0.03 ? cl((sPre[i] - curveAt(B, B.surv, i, t)) / d) : -1;
  };
  const lostG = (t) => {
    const f = cl((t - tS0) * 60, 0, glob.length - 1.001),
      k = f | 0;
    return glob[k] + (glob[k + 1] - glob[k]) * (f - k);
  };
  const lostI = (i, t) => {
    const g = lostG(t),
      l = lost(i, t);
    let u = l < 0 ? g : 0.55 * l + 0.45 * g;
    u = Math.pow(u, warp);
    return Math.max(u, ss(tS1 - Math.min(0.25, 0.4 * (tS1 - tS0)), tS1, t));
  };
  if (B.ok) {
    for (const i of B.act) isLive[i] = 1;
    pre = hostAt(B.tRef, new Float32Array(n));
    for (let k = 0; k < B.HN && B.t0 + k / B.hh <= B.tRef; k++)
      for (const i of B.act) {
        const v = hostCover(B.HL[k * B.n + i]);
        if (v > full[i]) full[i] = v;
      }
    brief = B.shake ? 1 - ss(0.7, 1.4, B.show) : 0;
    if (B.shake) {
      tS0 = B.shake[0];
      tS1 = Math.min(B.t1 - 0.1, B.shake[1] + 0.1);
      post = hostAt(tS1, new Float32Array(n));
      sPre = new Float32Array(n);
      sPost = new Float32Array(n);
      for (const i of B.act) {
        sPre[i] = curveAt(B, B.surv, i, tS0);
        sPost[i] = curveAt(B, B.surv, i, tS1);
      }
      const K = Math.max(2, Math.ceil((tS1 - tS0) * 60) + 1);
      glob = new Float32Array(K);
      let W = 0,
        Wl = 0,
        drop = 0;
      for (const i of B.act) {
        W += pre[i];
        drop += pre[i] * (sPre[i] - sPost[i]);
        if (sPre[i] - sPost[i] > 0.03) Wl += pre[i];
      }
      D.forceOK = W > 0 && drop / W > 0.08 && Wl > 0;
      if (D.forceOK) {
        for (let k = 0; k < K; k++) {
          let s = 0;
          const t = tS0 + k / 60;
          for (const i of B.act) if (sPre[i] - sPost[i] > 0.03) s += pre[i] * lost(i, t);
          glob[k] = k ? Math.max(glob[k - 1], s / Wl) : 0;
        }
        const end = Math.max(glob[K - 1], 1e-3);
        for (let k = 0; k < K; k++) glob[k] /= end;
        const a0 = sum(pre, 0),
          a1 = sum(post, 0);
        let kH = -1,
          kF = -1;
        for (let k = 0; k < K; k++) {
          if (kF < 0 && glob[k] >= 0.5) kF = k;
          if (kH < 0 && a0 > a1 * 1.2 && sum(hostAt(tS0 + k / 60, c3), 0) <= 0.5 * (a0 + a1)) kH = k;
        }
        if (kH > 0 && kF > 0) {
          const gAt = cl(glob[Math.round(0.5 * (kH + kF))], 0.15, 0.85);
          warp = cl(Math.log(0.5) / Math.log(gAt), 0.5, 2);
        }
        D.half = { host: kH / 60, force: kF / 60, warp };
      }
    }
    let s = 0,
      s1 = 0,
      W = 0;
    const tm = 0.5 * (B.tClear + B.tRef);
    for (const i of B.act)
      if (pool[i] === 0) {
        s += pre[i] * curveAt(B, B.loose, i, tm);
        s1 += pre[i] * curveAt(B, B.loose, i, B.tClear);
        W += pre[i];
      }
    mid = W > 0 ? s / W : 0.4;
    top = W > 0 ? Math.max(s1 / W, mid + 0.1) : 1;
    tEnd = B.tRef;
  }
  Object.assign(D, { lostI, tS0, tS1, pre, post, brief, live });
  let ownHold = 0,
    ownLeft = 0;
  if (B.ok && B.shake) {
    let f = 0,
      p = 0,
      q = 0;
    for (const i of B.act)
      if (pool[i] === 0) {
        f += Math.max(full[i], pre[i]);
        p += pre[i];
        q += post[i];
      }
    if (f > 0) {
      ownHold = p / f;
      ownLeft = q / Math.max(p, 1e-6);
    }
  }
  const needHold = 1 - ss(0.85, 0.95, ownHold),
    needLeft = 1 - ss(0.1, 0.22, ownLeft);
  D.holdInfo = {
    ownHold: +ownHold.toFixed(3),
    ownLeft: +ownLeft.toFixed(3),
    needHold: +needHold.toFixed(2),
    needLeft: +needLeft.toFixed(2),
  };
  const S0 = new Float64Array(3);
  function shape(src, dst, K) {
    const sp = cl(K.spread, 0, 2);
    const s0 = S0;
    s0[0] = sum(src, 0);
    s0[1] = sum(src, 1);
    s0[2] = sum(src, 2);
    if (s0[0] + s0[1] + s0[2] <= 1e-6) {
      dst.fill(0);
      return;
    }
    if (sp > 0) {
      blurL(src, c1, Math.min(1, sp));
      if (sp > 1) {
        blurL(c1, c2, sp - 1);
        for (const i of live) c1[i] = c2[i];
      }
      for (let j = 0; j < live.length; j++) {
        const i = live[j];
        c1[i] *= src[i] <= 0 && !isLive[i] ? 0.6 * keep[i] : Math.max(keep[i], 0.5);
      }
    } else c1.set(src);
    const knee = K.ceiling ?? 0.4;
    for (let p = 0; p < 3; p++) {
      const l = L3[p];
      if (s0[p] <= 1e-6) {
        for (let j = 0; j < l.length; j++) dst[l[j]] = 0;
        continue;
      }
      let g = s0[p] / Math.max(sum(c1, p), 1e-9);
      for (let it = 0; it < 2; it++) {
        let s = 0;
        for (let j = 0; j < l.length; j++) {
          const i = l[j];
          let v = c1[i] * g;
          if (v >= knee) v = knee + 0.15 * (1 - Math.exp((knee - v) / 0.15));
          dst[i] = v;
          s += v;
        }
        g *= s0[p] / Math.max(s, 1e-9);
      }
    }
    for (const i of Lx) dst[i] = src[i];
  }
  let key = '';
  function weigh(K) {
    const k2 = `${K.push}|${K.spread}|${K.ceiling}|${K.hold}|${K.patch}|${K.muzzle}|${K.faceGain}|${K.patchSize}|${K.seed}|${K.faceTop}`;
    if (k2 === key) return;
    key = k2;
    D.w.fill(1);
    G0.fill(0);
    if (!B.ok) return;
    const a = [0, 0, 0],
      m = [0, 0, 0],
      b = [0, 0, 0];
    for (const i of B.act) {
      const p = pool[i];
      a[p] += pre[i];
      m[p] += pre[i] * B.pack[i];
    }
    for (const i of B.act) {
      const p = pool[i],
        mu = a[p] > 0 ? m[p] / a[p] : 0.5;
      D.w[i] = Math.exp(K.push * 1.2 * cl(B.pack[i] - mu, -0.5, 0.5));
      b[p] += pre[i] * D.w[i];
    }
    for (const i of B.act) {
      const p = pool[i];
      if (b[p] > 0) D.w[i] *= a[p] / b[p];
    }
    const h = cl(0.7 * K.hold * brief);
    for (let i = 0; i < n; i++) c0[i] = (pre[i] + (Math.max(full[i], pre[i]) - pre[i]) * h) * D.w[i];
    shape(c0, D.ref, K);
    D.F ||= makePatches(tufts, B, D.ref.slice(), eyeAt, D.flow, R);
    place(D.F, cl(K.patchSize || 1, 0.4, 3), Math.round(K.seed || 0));
    if ((K.patch || 0) > 0) face(D.ref, K);
    const { start, idx, w, d } = NB,
      gk = cl(K.spread * 1.5);
    G0.fill(0);
    for (const i of live) {
      const c = D.ref[i];
      if (c <= 1e-3 || gk <= 0) continue;
      let gx = 0,
        gy = 0,
        gz = 0,
        s = 1e-5;
      for (let e = start[i]; e < start[i + 1]; e++) {
        const dc = (D.ref[idx[e]] - c) * w[e],
          x = d[3 * e],
          y = d[3 * e + 1],
          z = d[3 * e + 2];
        gx += dc * x;
        gy += dc * y;
        gz += dc * z;
        s += w[e] * (x * x + y * y + z * z);
      }
      const k = (1.6 * gk) / s / c;
      G0[3 * i] = gx * k;
      G0[3 * i + 1] = gy * k;
      G0[3 * i + 2] = gz * k;
    }
  }
  const G0 = new Float32Array(3 * n);
  const env = new Float32Array(n),
    env2 = new Float32Array(n);
  let mw = null,
    mwK = -1;
  let H3 = null;
  function face(cov, K) {
    const F = D.F,
      { start, idx, w } = NB;
    H3 ||= Int32Array.from(F.head);
    const nh = H3.length;
    let tot = 0;
    for (let j = 0; j < nh; j++) tot += cov[H3[j]];
    if (tot <= 1e-6) return;
    const mk = K.muzzle ?? 1;
    if (mk !== mwK) {
      mwK = mk;
      mw = new Float32Array(n);
      for (const i of H3) mw[i] = muzzle(F.U[i], tufts[i].normal[1], mk) * (0.8 + 0.4 * cl(B.pack[i]));
    }
    const mean = tot / nh;
    for (let j = 0; j < nh; j++) env[H3[j]] = cov[H3[j]];
    for (let it = 0; it < 2; it++) {
      for (let q = 0; q < nh; q++) {
        const i = H3[q];
        let s = env[i],
          t = 1;
        for (let e = start[i]; e < start[i + 1]; e++) {
          const j = idx[e];
          if (F.region[j] === 1) {
            s += env[j] * w[e];
            t += w[e];
          }
        }
        env2[i] = s / t;
      }
      for (let j = 0; j < nh; j++) env[H3[j]] = env2[H3[j]];
    }
    let sw = 0;
    for (let j = 0; j < nh; j++) {
      const i = H3[j];
      env2[i] = mw[i] * (0.5 * mean + 0.5 * env[i]) * Math.max(keep[i], 0.3);
      sw += env2[i];
    }
    const want = tot * (K.faceGain ?? 1),
      top = Math.max(0.1, K.faceTop ?? 0.5),
      kn = 0.6 * top,
      rm = top - kn;
    let g = want / Math.max(sw, 1e-9);
    for (let it = 0; it < 4; it++) {
      let s = 0;
      for (let j = 0; j < nh; j++) {
        const i = H3[j];
        let v = env2[i] * g;
        if (v >= kn) v = kn + rm * (1 - Math.exp((kn - v) / rm));
        env[i] = v;
        s += v;
      }
      g *= want / Math.max(s, 1e-9);
    }
    const k = cl(K.patch);
    for (let j = 0; j < nh; j++) {
      const i = H3[j];
      cov[i] += (env[i] - cov[i]) * k;
    }
  }
  D.leftK = 0;
  const A3 = new Float64Array(3),
    B3 = new Float64Array(3),
    ACT = Int32Array.from(B.act || []);
  D.frame = (t, load, K) => {
    weigh(K);
    D.idle = true;
    if (B.ok && (K.clean ?? 1) >= 1 && t <= B.tI - 0.03) {
      D.cov.fill(0);
      D.grad.fill(0);
      D.loose.fill(0);
      D.left.fill(1);
      D.leftK = 0;
      D.swept = 0;
      return D;
    }
    if (B.ok && B.shake && D.F && (K.patch || 0) > 0 && t >= tS1 && (K.linger || 0) * needLeft >= 1) {
      D.cov.fill(0);
      D.grad.fill(0);
      D.loose.fill(0);
      D.leftK = K.linger * needLeft * (0.7 + 0.3 * Math.exp(-Math.max(0, t - tS1) / 3));
      D.swept = 1;
      return D;
    }
    D.idle = false;
    for (let j = 0; j < live.length; j++) c0[live[j]] = hostCover(load[live[j]]);
    const inWin = B.ok && t > B.t0 && t < B.t1;
    if (inWin) {
      const force = cl(K.force),
        shed = K.shed;
      const h = cl(0.7 * K.hold * brief),
        extra = 1 + 0.06 * K.hold * brief * needHold;
      const start = (i) => (pre[i] + (Math.max(full[i], pre[i]) - pre[i]) * h) * extra;
      if (B.shake && t > B.tI && t <= tS0 && h + extra > 1) {
        const on = ss(B.tI, B.tI + 0.25, t);
        for (const i of B.act)
          if (pool[i] === 0 || pool[i] === 1)
            c0[i] = (c0[i] + (Math.max(full[i], c0[i]) - c0[i]) * h * on) * (1 + (extra - 1) * on);
      }
      const inShake = B.shake && t > tS0 && t < tS1;
      if (inShake) {
        const a = [0, 0, 0],
          b = [0, 0, 0],
          useF = D.forceOK && force > 0;
        for (const i of B.act) {
          const p = pool[i],
            held = p === 0 || p === 1,
            s0 = held ? start(i) : pre[i];
          if (s0 <= post[i]) continue;
          const uh = pre[i] > post[i] ? cl((pre[i] - c0[i]) / (pre[i] - post[i])) : 1;
          const base = held ? Math.max(c0[i], s0 + (post[i] - s0) * uh) : c0[i];
          c0[i] = base;
          if (useF) {
            const f = s0 + (post[i] - s0) * lostI(i, t);
            a[p] += base;
            c0[i] += (f - base) * force;
            b[p] += c0[i];
          }
        }
        if (useF) {
          const g = a.map((v, p) => (b[p] > 0 ? cl(Math.pow(v / b[p], 0.5), 0.75, 1.3) : 1));
          for (const i of B.act) {
            const p = pool[i];
            if ((p === 0 || p === 1 ? start(i) : pre[i]) > post[i]) c0[i] *= g[p];
          }
        }
      }
      const fade = 1 - ss(tEnd, tEnd + 0.3, t),
        a = A3.fill(0),
        b = B3.fill(0),
        act = ACT,
        sk = fade * Math.min(shed, 1.5);
      for (let j = 0; j < act.length; j++) {
        const i = act[j],
          L = curveAt(B, B.loose, i, t),
          p = pool[i];
        const u = cl((L - mid) / (top - mid), -1, 1.2),
          ex = shed * fade * u;
        D.loose[i] = cl(0.5 + 0.5 * u) * sk;
        a[p] += c0[i];
        c0[i] *= D.w[i] * Math.max(0.5, 1 + 0.3 * ex);
        b[p] += c0[i];
      }
      for (let p = 0; p < 3; p++) a[p] = b[p] > 0 ? cl(a[p] / b[p], 0.6, 1.6) : 1;
      for (let j = 0; j < act.length; j++) c0[act[j]] *= a[pool[act[j]]];
    } else {
      D.loose.fill(0);
      if (B.ok && t >= B.t1) for (const i of B.act) c0[i] *= D.w[i];
    }
    const dive = B.ok && (K.clean ?? 1) > 0 ? 1 - cl(K.clean ?? 1) * (1 - ss(B.tI - 0.03, B.tI + 0.1, t)) : 1;
    if (dive < 1) for (let j = 0; j < live.length; j++) c0[live[j]] *= dive;
    shape(c0, D.cov, K);
    if (D.F && (K.patch || 0) > 0) face(D.cov, K);
    const lg = (K.linger || 0) * needLeft;
    D.leftK = 0;
    D.swept = 0;
    if (lg > 0 && B.ok && B.shake && t > tS0 && D.F) {
      const on = ss(tS0, tS0 + 0.4 * (tS1 - tS0), t),
        age = Math.max(0, t - tS1);
      D.leftK = lg * on * (0.7 + 0.3 * Math.exp(-age / 3));
      D.swept = cl(lg) * ss(tS0 + 0.5 * (tS1 - tS0), tS1, t);
    }
    const g = K.gain;
    if (g !== 1) for (let j = 0; j < live.length; j++) D.cov[live[j]] *= g;
    for (let j = 0; j < live.length; j++) {
      const i = live[j],
        c = D.cov[i];
      D.grad[3 * i] = G0[3 * i] * c;
      D.grad[3 * i + 1] = G0[3 * i + 1] * c;
      D.grad[3 * i + 2] = G0[3 * i + 2] * c;
    }
    return D;
  };
  return D;
}
