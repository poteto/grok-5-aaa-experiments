import { calmMips } from './sprays.js';
import { emitShadowProxy, MeshB, mul, mad, mix, clamp, sstep, rotAxis, frames, chainSkin, UP } from './util.js';

const FORMS = {
  broad: { half: 1.35, wide: 1.1, y0: 0.08, cup: 0.22, twist: 0.12, plates: 0, open: 1.0, join: 0.7 },
  tall: { half: 0.75, wide: 0.9, y0: 0.16, cup: 0.14, twist: 0.2, plates: 0, open: 0.95, join: 0.65 },
  lobed: { half: 1.15, wide: 1.0, y0: 0.1, cup: 0.18, twist: 0.12, plates: 0, open: 1.05, join: 0.65 },
  swept: { half: 1.1, wide: 1.05, y0: 0.1, cup: 0.2, twist: 0.22, plates: 0, open: 1.05, join: 0.55 },
  twin: { half: 0.85, wide: 0.9, y0: 0.12, cup: 0.16, twist: 0.12, plates: 1, open: 1.05, join: 0.6 },
  cupped: { half: 1.2, wide: 1.0, y0: 0.06, cup: 0.32, twist: 0.08, plates: 0, open: 0.95, join: 0.75 },
};
export const FAN_FORMS = Object.keys(FORMS);
const key = (i, j) => (i + 512) * 1024 + j + 512;

function colonize(X, Y, par, AX, AY, K, step, reach, kill, ox, oy, maxIt, ph, rng) {
  const nA = AX.length,
    best = new Int32Array(nA).fill(-1),
    bd = new Float32Array(nA).fill(reach * reach),
    alive = new Uint8Array(nA).fill(1);
  const slot = new Int32Array(nA).fill(-1),
    act = [];
  const B = reach,
    grid = new Map();
  for (let a = 0; a < nA; a++) {
    const k = key(Math.floor(AX[a] / B), Math.floor(AY[a] / B));
    let l = grid.get(k);
    if (!l) grid.set(k, (l = []));
    l.push(a);
  }
  const cap = nA * 4 + 6000,
    vig = new Float32Array(cap).fill(1),
    since = new Uint8Array(cap);
  const claim = (n) => {
    const vg = vig[n],
      kb = kill * (0.85 + 0.45 * vg),
      bias = 1.3 - 0.6 * vg;
    const x = X[n],
      y = Y[n],
      ci = Math.floor(x / B),
      cj = Math.floor(y / B);
    let qx = x - ox,
      qy = y - oy;
    const ql = Math.sqrt(qx * qx + qy * qy) || 1;
    qx /= ql;
    qy /= ql;
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++) {
        const l = grid.get(key(i, j));
        if (!l) continue;
        for (let m = 0; m < l.length; m++) {
          const a = l[m];
          if (!alive[a]) continue;
          const dx = AX[a] - x,
            dy = AY[a] - y,
            d = dx * dx + dy * dy,
            kk = kb * K[a];
          if (d < kk * kk) alive[a] = 0;
          else if (d * bias < bd[a] && dx * qx + dy * qy > 0.0) {
            bd[a] = d * bias;
            best[a] = n;
            if (slot[a] < 0) {
              slot[a] = act.length;
              act.push(a);
            }
          }
        }
      }
  };
  for (let n = 2; n < X.length; n++) claim(n);
  const grown = new Uint8Array(cap),
    acc = new Float32Array(cap * 3),
    touched = [];
  for (let it = 0; it < maxIt && X.length < cap - 1500; it++) {
    touched.length = 0;
    let w = 0;
    for (let m = 0; m < act.length; m++) {
      const a = act[m];
      if (!alive[a]) continue;
      const n = best[a];
      if (grown[n] >= 4) {
        alive[a] = 0;
        continue;
      }
      act[w++] = a;
      const d = Math.sqrt((AX[a] - X[n]) ** 2 + (AY[a] - Y[n]) ** 2) || 1,
        o = n * 3;
      if (acc[o + 2] === 0) touched.push(n);
      acc[o] += (AX[a] - X[n]) / d;
      acc[o + 1] += (AY[a] - Y[n]) / d;
      acc[o + 2]++;
    }
    act.length = w;
    const start = X.length;
    for (const n of touched) {
      const o = n * 3,
        c = acc[o + 2],
        sx = acc[o] / c,
        sy = acc[o + 1] / c;
      acc[o] = acc[o + 1] = acc[o + 2] = 0;
      let px = X[n] - ox,
        py = Y[n] - oy;
      const pl = Math.hypot(px, py) || 1;
      px /= pl;
      py /= pl;
      if (sx * px + sy * py < 0.0) continue;
      const vg = vig[n];
      if (grown[n] > 0 && vg > 0.5 && since[n] < 3) {
        grown[n] = 4;
        continue;
      }
      const nv = grown[n] === 0 ? vg : since[n] >= 6 && rng.next() < 0.5 ? vg * 0.85 : vg * rng.range(0.35, 0.6);
      vig[X.length] = Math.max(nv, 0.2);
      since[X.length] = grown[n] === 0 ? Math.min(since[n] + 1, 200) : 0;
      grown[n]++;
      const wv =
        0.35 * Math.sin(X[n] / (step * 9) + ph + 2 * Math.sin(Y[n] / (step * 13))) * Math.cos(Y[n] / (step * 8) - ph);
      let dx = sx + 0.3 * px - wv * py,
        dy = sy + 0.3 * py + wv * px;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
      const st = step * (0.8 + 0.4 * nv);
      X.push(X[n] + dx * st);
      Y.push(Y[n] + dy * st);
      par.push(n);
    }
    if (X.length === start) break;
    for (let n = start; n < X.length; n++) claim(n);
  }
  return vig;
}

function firmMips(mips) {
  calmMips(mips, 0.12, 0.14);
  for (let l = 1; l < mips.length; l++) {
    const b = mips[l],
      R = Math.sqrt(b.length) | 0,
      t = Float32Array.from(b, (v) => v / 255),
      m = new Float32Array(R * R),
      m2 = new Float32Array(R * R);
    const gain = 1 + 0.16 * Math.min(l, 4),
      sharp = l < 5 ? 0.7 : 0.2,
      W = l < 4 ? 3 : 1;
    for (let j = 0; j < R; j++)
      for (let i = 0; i < R; i++) {
        let s = 0;
        for (let d = -W; d <= W; d++) s += t[j * R + clamp(i + d, 0, R - 1)];
        m[j * R + i] = s / (2 * W + 1);
      }
    for (let j = 0; j < R; j++)
      for (let i = 0; i < R; i++) {
        let s = 0;
        for (let d = -W; d <= W; d++) s += m[clamp(j + d, 0, R - 1) * R + i];
        m2[j * R + i] = s / (2 * W + 1);
      }
    for (let k = 0; k < b.length; k++) {
      const c = t[k];
      if (c > 0) b[k] = Math.round(clamp((c + sharp * (c - m2[k])) * gain, 0, 1) * 255);
    }
  }
  return mips;
}

export function buildFan(kit, rng, o) {
  const H = o.height;
  const R = H;
  const form = o.form || rng.pick(FAN_FORMS),
    FM = FORMS[form];
  const half = FM.half * rng.range(0.92, 1.08);
  const y0 = H * FM.y0 * rng.range(0.85, 1.2);
  const wide = FM.wide * rng.range(0.93, 1.07);
  const side = rng.sign();
  const skew = form === 'swept' ? side * rng.range(1.6, 2.2) : rng.range(-0.8, 0.8);
  const ph = Array.from({ length: 8 }, () => rng.next() * 6.28);
  const lobes = [];
  const nL = rng.int(3, 5);
  for (let i = 0; i < nL; i++)
    lobes.push([
      mix(-half * 0.8, half * 0.8, (i + rng.range(0.2, 0.8)) / nL),
      rng.range(0.18, 0.32) * half,
      rng.range(0.06, 0.15),
    ]);
  const nT = Math.round(half * 9);
  for (let i = 0; i < nT; i++)
    lobes.push([mix(-half, half, (i + rng.next()) / nT), rng.range(0.05, 0.11), rng.range(-0.03, 0.07)]);
  const notches = [];
  const nN = rng.int(2, 4);
  for (let i = 0; i < nN; i++)
    notches.push([
      mix(-half * 0.85, half * 0.85, (i + rng.range(0.15, 0.85)) / nN),
      rng.range(0.04, 0.08),
      rng.range(0.12, 0.24),
    ]);
  const asym = rng.range(-0.1, 0.1),
    cleft = rng.range(-0.15, 0.15);
  const outline = (a) => {
    const t = clamp(a / half, -1, 1);
    let r = 0.92 + asym * t;
    if (form === 'broad')
      r =
        0.76 / Math.pow(Math.max(Math.cos(a * 0.75), 0.62), 0.8) +
        asym * t -
        0.1 * Math.exp(-(((t + 0.3 + cleft) / 0.18) ** 2)) -
        0.08 * Math.exp(-(((t - 0.38 + cleft) / 0.16) ** 2));
    else if (form === 'tall') r = 1.05 - 0.22 * t * t + asym * t;
    else if (form === 'swept') r = 0.78 + 0.3 * t * side;
    else if (form === 'lobed') r = 1.0 + 0.1 * t * side - 0.32 * Math.exp(-(((a - cleft) / 0.34) ** 2));
    else if (form === 'twin') r = 0.95 + asym * t - 0.16 * Math.exp(-(((t - side * 0.35) / 0.35) ** 2));
    else if (form === 'cupped') r = 0.85 + 0.12 * Math.cos(t * 4.2) + asym * t;
    r += 0.04 * Math.sin(a * 3.1 + ph[0]) + 0.02 * Math.sin(a * 7.3 + ph[1]) + 0.01 * Math.sin(a * 17 + ph[2]);
    for (const [c, w, d] of lobes) r += d * Math.exp(-(((a - c) / w) ** 2));
    r *= 1 - (form === 'broad' ? 0.3 : 0.4) * sstep(0.55, 1.05, Math.abs(t)) ** 1.5;
    r = Math.min(r, 1.1);
    for (const [c, w, d] of notches) r -= d * Math.max(0, 1 - Math.abs(a - c) / w);
    return R * r;
  };
  const OT = new Float32Array(1025);
  for (let i = 0; i <= 1024; i++) OT[i] = outline(-1.8 + (3.6 * i) / 1024);
  const lim = (a) => OT[clamp(Math.round(((a + 1.8) / 3.6) * 1024), 0, 1024)];
  const ox = skew * 0.05 * y0;
  const toXY = (a, r) => [ox + Math.sin(a) * r * wide + skew * r * 0.12, y0 + Math.cos(a) * r];
  const gap = clamp(H / 54, 0.019, 0.026) * FM.open * rng.range(0.95, 1.05);
  const step = gap * 0.55;
  const holes = [];
  for (let i = rng.int(1, 3); i > 0; i--) {
    const a = rng.range(-0.7, 0.7) * half;
    holes.push([...toXY(a, lim(a) * rng.range(0.35, 0.8)), H * rng.range(0.04, 0.08)]);
  }
  const dens = (x, y) => {
    const u = x / H,
      v = y / H;
    return clamp(
      0.5 +
        0.45 * Math.sin(u * 4.3 + ph[3] + 1.5 * Math.sin(v * 3.1 + ph[6])) * Math.sin(v * 4.9 - u * 1.7 + ph[1]) +
        0.2 * Math.sin(u * 11 + v * 9 + ph[5]),
      0,
      1,
    );
  };
  const X = [0, ox * 0.5, ox],
    Y = [0, y0 * 0.5, y0],
    par = [-1, 0, 1];
  const AX = [],
    AY = [],
    K = [];
  const nA = Math.round(((half * R * R * wide) / (gap * gap)) * 3.0);
  for (let i = 0; i < nA; i++) {
    const a = rng.range(-1, 1) * half,
      f = Math.sqrt(rng.next());
    const r = f * lim(a) * rng.range(0.95, 1.03);
    if (Math.abs(a) > half * (0.6 + 0.4 * sstep(0, 0.3, r / R))) continue;
    const [x, y] = toXY(a, r);
    if (holes.some((h) => Math.hypot((x - h[0]) * 1.3, (y - h[1]) * 0.8) < h[2] * (0.4 + 1.0 * rng.next()))) continue;
    const dn = dens(x, y);
    if (rng.next() > 0.6 + 0.6 * dn) continue;
    AX.push(x);
    AY.push(y);
    K.push(mix(1.3, 0.85, dn) * mix(2.0, 1, sstep(0.05, 0.35, r / R)));
  }
  const vig = colonize(
    X,
    Y,
    par,
    AX,
    AY,
    K,
    step,
    gap * 3.4,
    gap * 0.6,
    ox,
    y0 - gap,
    Math.ceil((R * 1.8) / step),
    ph[4],
    rng,
  );
  const n = X.length;
  const kids = new Uint8Array(n),
    flow = Float32Array.from(vig.subarray(0, n), (v) => 0.5 + v);
  for (let i = n - 1; i > 0; i--) {
    flow[par[i]] += flow[i];
    kids[par[i]]++;
  }
  const lead = new Int32Array(n).fill(-1);
  for (let i = 1; i < n; i++) {
    const p = par[i];
    if (lead[p] < 0 || flow[i] > flow[lead[p]]) lead[p] = i;
  }
  for (let it = 0; it < 6; it++) {
    for (let i = 3; i < n; i++) {
      const c = lead[i],
        p = par[i];
      if (c < 0 || lead[p] !== i) continue;
      X[i] = mix(X[i], (X[p] + X[c]) / 2, 0.6);
      Y[i] = mix(Y[i], (Y[p] + Y[c]) / 2, 0.6);
    }
  }
  const rTip = gap * 0.13;
  const rBase = clamp(H * 0.017, 0.009, 0.025);
  const lf = Math.log(Math.max(flow[0], 2));
  const radN = (i) => {
    const u = Math.log(Math.max(flow[i], 1)) / lf;
    return rTip * Math.pow(rBase / rTip, Math.pow(u, 1.5)) * (1 + 0.4 * Math.sin(Math.PI * u));
  };
  const links = [];
  const GC = gap * 2.0,
    G = new Map(),
    anc = new Int32Array(n);
  for (let i = 3; i < n; i++) {
    let a = i;
    for (let s = 0; s < 5 && a > 0; s++) a = par[a];
    anc[i] = a;
    const k = key(Math.floor(X[i] / GC), Math.floor(Y[i] / GC));
    let l = G.get(k);
    if (!l) G.set(k, (l = []));
    l.push(i);
  }
  const linked = new Uint8Array(n);
  for (let i = 3; i < n; i++) {
    if (kids[i] > 1 || linked[i] || rng.next() > FM.join * (kids[i] ? 0.7 : 1.4) * mix(0.6, 1.3, dens(X[i], Y[i])))
      continue;
    const ci = Math.floor(X[i] / GC),
      cj = Math.floor(Y[i] / GC),
      tx = X[i] - X[par[i]],
      ty = Y[i] - Y[par[i]];
    let bj = -1,
      bdist = GC;
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++) {
        const l = G.get(key(ci + u, cj + v));
        if (!l) continue;
        for (const j of l) {
          if (j === i || linked[j] || anc[j] === anc[i] || anc[j] === i || anc[i] === j) continue;
          const dx = X[j] - X[i],
            dy = Y[j] - Y[i],
            d = Math.sqrt(dx * dx + dy * dy);
          if (d > bdist || d < gap * 0.45) continue;
          const al = (dx * tx + dy * ty) / (d * step);
          if (al < 0.1 || al > 0.85) continue;
          bj = j;
          bdist = d;
        }
      }
    if (bj >= 0) {
      links.push(i, bj);
      linked[i] = linked[bj] = linked[par[i]] = linked[par[par[i]]] = linked[par[bj]] = 1;
    }
  }
  const warpA = H * rng.range(0.05, 0.08);
  const cup = rng.sign() * FM.cup * rng.range(0.8, 1.2) * H;
  const twist = rng.sign() * FM.twist * rng.range(0.7, 1.2) * H;
  const bow = rng.range(-0.12, 0.12) * H;
  const foldSide = rng.sign(),
    foldA = rng.range(0.3, 0.6) * half,
    foldD = rng.sign() * rng.range(0.06, 0.12) * H;
  const foldAng = (x, y) => Math.atan2(x / wide, Math.max(y - y0, 0.05 * H)) * foldSide;
  const span = Math.min(1, half);
  const warp = (x, y) => {
    const u = clamp(x / (H * span), -1.2, 1.2),
      v = clamp(y / H, -0.2, 1.3),
      rr = Math.hypot(u, v);
    let z =
      warpA * Math.sin(u * 3.0 + ph[4]) * Math.sin(v * 2.4 + ph[5]) +
      cup * span * u * u +
      twist * span * u * v +
      bow * v * v;
    z += warpA * 0.4 * Math.sin(v * 6.5 + u * 4 + ph[5]) * sstep(0.3, 1, rr);
    z += foldD * sstep(foldA - 0.5, foldA + 0.7 * span, foldAng(x, y)) * Math.min(rr, 1.2);
    return z * sstep(0, H * 0.4, y);
  };
  let top = 0;
  for (let i = 0; i < n; i++) top = Math.max(top, Y[i]);
  const P3 = (x, y) => [x, y, warp(x, y)];
  const spineN = 8;
  const spine = [[0, -0.03, 0]];
  for (let i = 1; i <= spineN; i++) spine.push(P3(0, (top * i) / spineN));
  kit.beginGroup();
  const ch = kit.chain(-1, spine, {
    side: [1, 0, 0],
    perPoint: () => ({ cls: 'seaFan', gain: o.gain ?? 1, delay: o.delay || 0, radius: 0.01 }),
  });
  kit.endGroup();
  const spineSkin = chainSkin(ch.ids, spine);
  const skinAt = (y) => spineSkin(clamp((y + 0.03) / (top + 0.03), 0, 1));
  const M = o.mats;
  const vr0 = rng.range(0.4, 0.6);
  const toneAt = (x, y) => {
    const u = x / H,
      v = y / H,
      rr = Math.hypot(u, v - y0 / H);
    const n =
      0.6 * Math.sin(u * 4.1 + ph[6] + 1.3 * Math.sin(v * 3.3 + ph[7])) * Math.sin(v * 3.7 + ph[3]) +
      0.3 * Math.sin(u * 9.3 - v * 7.1 + ph[1]) +
      0.2 * Math.sin(rr * 16 + ph[2] + u * 2);
    return clamp(vr0 + 0.75 * n, 0, 1);
  };
  const growAt = (x, y) => clamp(Math.hypot((x - ox) / wide, y - y0) / (R * 0.95), 0, 1);
  const alongAt = (x, y) => 0.15 + 0.85 * sstep(0.05, 1.0, growAt(x, y));
  const aoAt = (x, y) => {
    const a = mix(0.6, 1, sstep(0, H * 0.35, y));
    const e = H * 0.12,
      hollow = (warp(x - e, y) + warp(x + e, y) + warp(x, y - e) + warp(x, y + e)) / 4 - warp(x, y);
    return a * (1 - 0.25 * sstep(0, e * 0.25, Math.abs(hollow)));
  };
  const sh = new MeshB(),
    ribs = new MeshB();
  const segs = [],
    vein = [];
  const veinN = (i) => sstep(0.28, 0.62, Math.log(Math.max(flow[i], 1)) / lf);
  const zA = [0, 0, 1];
  const flatFrames = (pts) => frames(pts, zA).map((f) => ({ t: f.t, x: f.z, z: mul(f.x, -1) }));
  const tubeFor = (pts, rr, sides) =>
    ribs.tube(
      pts,
      (k) => rr[k],
      (k) => skinAt(pts[k][1]),
      {
        sides,
        frames: flatFrames(pts),
        flat: 1.2,
        attr: (k) => {
          const [x, y] = pts[k];
          return { along: alongAt(x, y) * 0.6, ao: aoAt(x, y), var: toneAt(x, y), radMM: rr[k] * 1000, mat: M.axis };
        },
      },
    );
  for (let i = 1; i < n; i++) {
    const p = par[i],
      r = radN(i),
      r0 = Math.min(radN(p), r * 1.12);
    segs.push(X[p], Y[p], X[i], Y[i], r0, kids[i] || linked[i] ? r : r * 0.75);
    vein.push(veinN(i));
    if (!kids[i] && !linked[i]) {
      const e = rng.range(0.2, 1.2);
      segs.push(X[i], Y[i], X[i] + (X[i] - X[p]) * e, Y[i] + (Y[i] - Y[p]) * e, r * 0.75, r * 0.55);
      vein.push(0);
    }
  }
  for (let i = 0; i < links.length; i += 2) {
    const a = links[i],
      b = links[i + 1];
    segs.push(X[a], Y[a], X[b], Y[b], rTip * 0.85, rTip * 0.85);
    vein.push(0);
  }
  for (let i = 3; i < n; i++) {
    if (flow[i] < 14 || i % 3) continue;
    let p = par[i];
    for (let s = 0; s < 2 && par[p] >= 0; s++) p = par[p];
    const a = P3(X[p], Y[p]),
      b = P3(X[i], Y[i]);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      w = Math.max(radN(i) * 1.8, gap * 0.25),
      nx = (-(b[1] - a[1]) / l) * w,
      ny = ((b[0] - a[0]) / l) * w;
    const ka = skinAt(a[1]),
      kb = skinAt(b[1]);
    const q = (c, s, k) => sh.v([c[0] + nx * s, c[1] + ny * s, c[2]], zA, k, { thin: [nx * s, ny * s, 0], thinR: w });
    sh.quad(q(a, -1, ka), q(a, 1, ka), q(b, 1, kb), q(b, -1, kb));
  }
  const hr = radN(0);
  const hb = [
    [0, -Math.min(0.08, H * 0.1), 0],
    [0, 0, 0],
    [ox * 0.3, y0 * 0.35, 0],
    [ox * 0.7, y0 * 0.7, 0],
    P3(ox, y0 + step * 0.5),
  ];
  tubeFor(hb, [hr * 1.5, hr * 1.35, hr * 1.15, hr * 0.95, hr * 0.5], 6);
  const main = kit.sheet(
    {
      segs,
      vein,
      fit: true,
      spacing: 1e-5,
      map: P3,
      skin: (x, y) => skinAt(y),
      attr: (x, y) => ({ along: alongAt(x, y), ao: aoAt(x, y), var: toneAt(x, y), radMM: rTip * 1000 }),
    },
    M.plate,
  );
  main.sheet = {
    vein: main.sheet.vein,
    mips: firmMips(main.sheet.mips),
    spacing: 1e-5,
    card: true,
    edge: 0.3,
    flip: true,
    dark: false,
    order: 0,
  };
  const nPl = o.small ? 0 : FM.plates;
  const roots = [];
  for (let i = 3; i < n; i++)
    if (flow[i] > flow[0] * 0.08 && Y[i] > y0 + H * 0.03 && Y[i] < y0 + H * 0.25) roots.push(i);
  if (nPl && roots.length) {
    const zs = rng.sign();
    const i = roots[Math.floor(rng.next() * roots.length)];
    const root = P3(X[i], Y[i]),
      out = X[i] > ox ? 1 : -1;
    const sc = rng.range(0.6, 0.72);
    const yaw = -out * zs * rng.range(0.5, 0.8),
      lean = rng.range(0.25, 0.4),
      roll = -out * rng.range(0.65, 0.85);
    const turn = (w) => rotAxis(rotAxis(rotAxis(w, zA, roll), [1, 0, 0], zs * lean), UP, yaw);
    const xf = (q) => mad(root, turn([ox - q[0], q[1] - y0, -q[2] * 0.5]), sc);
    const verts = main.verts.map((v) => {
      const p = xf(v.p),
        { node, node2, w } = skinAt(p[1]);
      return { ...v, p, n: turn([-v.n[0], v.n[1], -v.n[2]]), node, node2, w, ao: v.ao * 0.85, var: 1 - v.var };
    });
    kit.cards(verts, main.idx.slice(), M.plate, {
      mips: main.sheet.mips,
      vein: main.sheet.vein,
      flip: true,
      edge: 0.3,
    });
    const pr = Math.min(radN(i) * 0.8, hr * sc);
    ribs.tube(
      [root, xf(P3(ox, y0 + step * 2))],
      (m) => pr * (1 - 0.4 * m),
      () => skinAt(root[1]),
      { sides: 4, attr: () => ({ along: 0.15, ao: 0.8, var: vr0, radMM: pr * 1000, mat: M.axis }) },
    );
  }
  ribs.emit(kit, M.axis, { lodMask: 7, shadow: false });
  emitShadowProxy(kit, sh, M.axis);
  return { form, plates: nPl, nodes: n, top, foot: hr * 1.4, gapMM: Math.round((gap - 2 * rTip) * 1000) };
}
