import {
  shadowSupport,
  emitShadowProxy,
  MeshB,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  norm,
  len,
  mix,
  mix3,
  clamp,
  sstep,
  tilt,
  perp,
  chainSkin,
  branch,
  TAU,
  UP,
  dist,
  catmull,
} from './util.js';
import { Cards } from './sprays.js';

function growPath(rng, p0, d0, L, n, o) {
  const pts = [p0];
  let d = d0,
    p = p0;
  const wob = o.wob ?? 0.25;
  const ph = rng.next() * 10;
  for (let i = 1; i <= n; i++) {
    const f = i / n;
    let nd = add(d, mul(o.trop || UP, ((o.up ?? 0.15) / n) * 2));
    nd = add(nd, mul(o.out || [0, 0, 0], (o.spread ?? 0) / n));
    const w = [
      Math.sin(ph + f * 5.1) * wob,
      Math.sin(ph * 1.7 + f * 3.7) * wob * 0.5,
      Math.cos(ph * 0.7 + f * 4.3) * wob,
    ];
    nd = norm(add(nd, mul(w, 1.5 / n)));
    if (o.droop) nd = norm(mad(nd, o.trop || UP, (-o.droop * f) / n));
    d = nd;
    p = mad(p, d, L / n);
    pts.push(p);
  }
  return pts;
}

const FORMS = {
  glomerate: {
    trunk: 0.26,
    main: [5, 5],
    spread: 0.6,
    len1: 0.33,
    ratio: 0.7,
    up: 0.25,
    droop: 0.05,
    bundle: 0.06,
    lateral: 3,
    kids: 2.6,
  },
  umbellate: {
    trunk: 0.25,
    main: [5, 7],
    spread: 0.8,
    len1: 0.32,
    ratio: 0.7,
    up: 0.45,
    droop: 0.0,
    bundle: 0.054,
    lateral: 3,
    kids: 2.8,
  },
  arborescent: {
    trunk: 0.3,
    main: [4, 5],
    spread: 0.45,
    len1: 0.36,
    ratio: 0.66,
    up: 0.35,
    droop: 0.0,
    bundle: 0.056,
    lateral: 3,
    kids: 2.5,
  },
  divaricate: {
    trunk: 0.22,
    main: [4, 5],
    spread: 0.62,
    len1: 0.3,
    ratio: 0.68,
    up: 0.2,
    droop: 0.12,
    bundle: 0.056,
    lateral: 4,
    kids: 2.3,
  },
};

export function buildDendro(kit, rng, o) {
  const H = o.height;
  const form = o.form || 'glomerate';
  const FM = FORMS[form] || FORMS.glomerate;
  const M = o.mats;
  const near = new MeshB(),
    mid = new MeshB(),
    far = new MeshB();
  const nearC = new Cards(),
    midC = new Cards(),
    farC = new Cards();
  const shadowM = new MeshB();
  const branches = [];
  const trunkLen = H * FM.trunk * rng.range(0.85, 1.15);
  const trunkR = H * rng.range(0.05, 0.065);
  const trunkDir = norm(add(UP, o.lean || [0, 0, 0]));
  const trop = o.up ? norm(mix3(UP, o.up, 0.8)) : UP;
  const trunkPts = growPath(rng, [0, -trunkR * 1.2, 0], trunkDir, trunkLen + trunkR * 1.2, 6, {
    up: 0.3,
    wob: 0.12,
    trop,
  });
  const maxDepth = o.depth || 3;
  function makeBranch(parent, pi, d0, L, r0, depth) {
    const n = depth === 0 ? 6 : Math.max(3, 5 - depth + 1);
    const out = norm([d0[0] + 1e-4, 0, d0[2] + 1e-4]);
    const pts =
      depth === 0
        ? trunkPts
        : growPath(rng, pi, d0, L, n, {
            up: FM.up,
            wob: 0.3,
            out,
            spread: form === 'umbellate' ? 0.2 : 0.08,
            droop: FM.droop,
            trop,
          });
    const b = { parent, pts, r0, depth, L, kids: [], r1: r0 * 0.74 };
    branches.push(b);
    if (parent) parent.kids.push(b);
    return b;
  }
  const trunk = makeBranch(null, null, trunkDir, trunkLen, trunkR, 0);
  trunk.r1 = trunkR * 0.82;
  const crownTop = H * rng.range(0.92, 1.0);
  function spawn(b) {
    if (b.depth >= maxDepth) return;
    const n = b.pts.length - 1;
    let kids;
    if (b.depth === 0) kids = rng.int(FM.main[0], FM.main[1]);
    else kids = Math.floor(FM.kids) + (rng.next() < FM.kids % 1 ? 1 : 0);
    const az0 = rng.next() * TAU;
    for (let k = 0; k < kids; k++) {
      const terminal = k === 0;
      let f = terminal ? 1 : b.depth === 0 ? rng.range(0.45, 0.97) : rng.range(0.35, 0.85);
      const i = clamp(Math.round(f * n), 1, n);
      const p = b.pts[i];
      const pd = norm(sub(b.pts[Math.min(i + 1, n)], b.pts[i - 1]));
      const az = az0 + (k / kids) * TAU + rng.range(-0.45, 0.45);
      let an = terminal ? rng.range(0.08, 0.28) : FM.spread * rng.range(0.75, 1.25);
      if (b.depth === 0 && !terminal) an *= 1.15;
      let d = tilt(pd, an, az);
      const radial = norm([p[0] + d[0] * 0.05 + 1e-4, 0, p[2] + d[2] * 0.05]);
      if (!terminal) d = norm(add(d, mul(radial, 0.3)));
      const minY = form === 'divaricate' ? -0.35 : -0.05;
      const dy = dot(d, trop);
      if (dy < minY) d = norm(mad(d, trop, minY + rng.next() * 0.2 - dy));
      let L =
        b.depth === 0
          ? H * FM.len1 * rng.range(0.85, 1.15) * (terminal ? 0.92 : 1)
          : b.L * FM.ratio * rng.range(0.85, 1.1);
      if (form === 'umbellate' && b.depth > 0) {
        const rr = Math.hypot(p[0], p[2]) / (H * 0.55);
        const target = crownTop * (1 - 0.35 * rr * rr);
        const need = (target - p[1]) / Math.max(d[1], 0.35);
        L = clamp(mix(L, (need / Math.max(maxDepth - b.depth, 1)) * 1.3, 0.5), L * 0.5, L * 1.4);
      }
      const r =
        (b.depth === 0 ? b.r1 : mix(b.r0, b.r1, i / n)) *
        (terminal ? 0.85 : rng.range(0.62, 0.78)) *
        (b.depth >= 1 ? 0.85 : 1);
      const c = makeBranch(b, p, d, L, r, b.depth + 1);
      c.attach = i;
      spawn(c);
    }
  }
  spawn(trunk);
  const maxPath = H * 1.15;
  kit.beginGroup();
  const delay0 = o.delay || 0;
  const driftA = rng.next() * TAU,
    driftP = rng.next() * TAU,
    driftF = rng.int(8, 10);
  const driftAx = [
    [Math.cos(driftA), 0, Math.sin(driftA)],
    [-Math.sin(driftA), 0, Math.cos(driftA)],
  ];
  for (const b of branches) {
    const parentNode = b.parent ? b.parent.ids[b.attach] : -1;
    let acc = b.parent ? b.parent.sAt[b.attach] : 0;
    const sAt = [acc];
    for (let i = 1; i < b.pts.length; i++) {
      acc += dist(b.pts[i], b.pts[i - 1]) / maxPath;
      sAt.push(acc);
    }
    b.sAt = sAt;
    const tipLike = b.depth >= maxDepth - 1;
    b.lag = b.depth === maxDepth - 1 ? rng.range(0.3, 0.55) * 0.4 + 0.2 : b.parent ? b.parent.lag + 0.15 : 0;
    const flutter = tipLike ? rng.range(0.6, 1.2) : 0;
    const axis = perp(norm(sub(b.pts[b.pts.length - 1], b.pts[0])));
    const autoF = rng.int(6, 10),
      autoP = rng.next() * TAU;
    const n = b.pts.length - 1;
    const ch = branch(kit, parentNode, b.pts, {
      perPoint: (i, f) => {
        const r = mix(b.r0, b.r1, f);
        if (!tipLike)
          return {
            cls: 'dendroTrunk',
            s: Math.min(sAt[i], 1),
            ds: i === 0 ? 0 : sAt[i] - sAt[i - 1],
            gain: o.trunkGain ?? 1,
            delay: delay0,
            radius: r,
            autoAxis: driftAx[i & 1],
            autoAmp: i === 0 ? 0 : (sAt[i] - sAt[i - 1]) * 0.75,
            autoFreq: driftF,
            autoPhase: driftP + (i & 1) * 1.5708 - sAt[i],
          };
        return {
          cls: 'dendroTip',
          s: f,
          ds: i === 0 ? 0 : 1 / n,
          gain: (o.tipGain ?? 1) * (b.depth === maxDepth ? 0.75 : 0.65),
          delay: delay0 + b.lag + f * 0.15,
          radius: r,
          autoAxis: axis,
          autoAmp: 0.025 * flutter,
          autoFreq: autoF,
          autoPhase: autoP + f * 1.5,
        };
      },
    });
    b.ids = ch.ids;
    b.skin = chainSkin(ch.ids, b.pts);
  }
  kit.endGroup();
  let crownR = 0.01;
  for (const b of branches) for (const p of b.pts) crownR = Math.max(crownR, Math.hypot(p[0], p[2]));
  const aoAt = (p) => {
    const r = Math.hypot(p[0], p[2]) / crownR;
    const h = p[1] / H;
    return clamp(0.5 + 0.38 * sstep(0.1, 1.0, r) + 0.18 * sstep(0.2, 0.9, h), 0.45, 1);
  };
  for (const b of branches) {
    const isTrunk = b.depth === 0;
    const n = b.pts.length - 1;
    const leaf = !b.kids.length;
    const vr = rng.next(),
      ph = vr * 20;
    const radF = (f) => {
      let r = mix(b.r0, b.r1, f) * (1 + 0.13 * Math.sin(f * 7 + ph) + 0.07 * Math.sin(f * 15 + ph * 1.7));
      if (isTrunk) r *= 1 + 0.8 * Math.exp(-f * 5) + 0.12 * Math.sin(f * Math.PI);
      else r *= 1 + 0.15 * Math.exp(-f * 8);
      if (leaf) r *= 1 - 0.8 * sstep(0.3, 1, f);
      return r;
    };
    b.radF = radF;
    const alongF = (f) => clamp(0.08 + mix(b.sAt[0], b.sAt[n], f) * 1.05 + (leaf ? 0.2 * f : 0), 0, 1);
    const attr = (f) => ({
      along: alongF(f),
      ao: aoAt(b.pts[Math.round(f * n)]) * (isTrunk ? mix(0.75, 1.2, sstep(0.1, 0.9, f)) : 1),
      var: vr,
      radMM: clamp(radF(f) * 1000, 2, 40),
      mat: M.trunk,
    });
    const flute = (th, i, f) =>
      1 +
      (isTrunk ? 0.1 : 0.07) * Math.sin(th * 3 + f * 4 + ph) +
      0.05 * Math.sin(th * 7 - f * 9 + ph * 2) +
      0.04 * Math.sin(th * 2 + f * 13);
    if (!o.noNear) {
      const pts = catmull(b.pts, b.depth === 0 ? 3 : b.depth <= 2 ? 2 : 1);
      const sd = isTrunk ? 16 : b.depth === 1 ? 10 : b.depth === 2 ? 7 : 5;
      if (leaf)
        near.tube(
          pts.slice(0, 3),
          (i, f) => radF(f * 0.667) * (1 - 0.7 * f),
          (i, f) => b.skin(f * 0.667),
          { sides: sd, attr: (i, f) => attr(f * 0.667) },
        );
      else
        near.tube(
          pts,
          (i, f) => radF(f),
          (i, f) => b.skin(f),
          { sides: sd, attr: (i, f) => attr(f), ruffle: flute, capEnd: true, capLen: 0.6 },
        );
    }
    const three = [b.pts[0], b.pts[n >> 1], b.pts[n]];
    if (b.depth <= maxDepth - 1)
      mid.tube(
        b.depth <= 1 ? b.pts : three,
        (i, f) => radF(f) * (b.depth > 1 ? 0.85 - 0.4 * f : 1),
        (i, f) => b.skin(f),
        { sides: isTrunk ? 7 : b.depth === 1 ? 5 : 4, attr: (i, f) => attr(f), capEnd: b.depth <= 1 },
      );
    else
      mid.tube(
        [b.pts[0], mix3(b.pts[0], b.pts[n], 0.45)],
        (i, f) => radF(f * 0.45) * (1 - 0.6 * f),
        (i, f) => b.skin(f * 0.45),
        { sides: 3, attr: (i, f) => attr(f * 0.45) },
      );
    if (b.depth <= 1)
      far.tube(
        three,
        (i, f) => radF(f) * (isTrunk ? 1.15 : 1.1 - 0.6 * f),
        (i, f) => b.skin(f),
        { sides: isTrunk ? 5 : 4, attr: (i, f) => attr(f), capEnd: isTrunk },
      );
    if (b.depth <= 1)
      shadowM.tube(
        three,
        (i, f) => radF(f),
        (i, f) => b.skin(f),
        { sides: 4, attr: (i, f) => attr(f) },
      );
  }
  const bundleR = H * FM.bundle * rng.range(0.92, 1.12);
  const center = [0, H * 0.45, 0];
  const all = [];
  for (const b of branches) {
    b.sprays = [];
    if (b.depth < Math.max(1, maxDepth - 2)) continue;
    const n = b.pts.length - 1;
    const sites = [];
    if (b.depth < maxDepth - 1) {
      if (rng.next() < 0.8) sites.push([rng.range(0.55, 0.95), rng.range(0.7, 0.9)]);
    } else if (b.depth === maxDepth) {
      sites.push([1, 1.15]);
      for (let j = 0; j < FM.lateral - 1; j++)
        if (rng.next() < 0.9)
          sites.push([0.4 + (j / (FM.lateral - 1)) * 0.45 + rng.range(-0.06, 0.06), rng.range(0.75, 1.0)]);
    } else {
      for (let j = 0; j < 2; j++)
        if (rng.next() < 0.8) sites.push([0.35 + j * 0.4 + rng.range(-0.08, 0.08), rng.range(0.7, 0.95)]);
    }
    for (const [f, sz] of sites) {
      const x = f * n,
        i = clamp(Math.ceil(x), 1, n);
      const p0 = mix3(b.pts[i - 1], b.pts[i], x - (i - 1));
      let d = norm(sub(b.pts[i], b.pts[i - 1]));
      const R = bundleR * sz * rng.range(0.8, 1.2);
      let p = mad(p0, d, -R * 0.2);
      const sk = b.skin(f);
      if (f < 1) {
        const side = tilt(d, rng.range(0.7, 1.1), rng.next() * TAU);
        d = norm(add(side, [p0[0] * 2, 0.3, p0[2] * 2]));
        p = mad(p0, d, R * 0.3);
      }
      const A = {
        p,
        c: mad(p, d, R * 0.7),
        d,
        R,
        sk,
        ao: aoAt(p),
        terminal: f === 1,
        vr: rng.next(),
        seed: rng.next(),
      };
      all.push(A);
      b.sprays.push(A);
    }
  }
  surveyBundles(all, H);
  const nMain = all.length;
  const own = subRng((trunkLen * 37.1 + trunkR * 91.7) % 1, 11),
    ownR = (a, b) => a + (b - a) * own();
  for (const b of branches) {
    if (b.depth === 0) continue;
    const n = b.pts.length - 1,
      limb = b.depth < maxDepth - 1,
      leaf = b.depth === maxDepth;
    if (leaf && own() > 0.45) continue;
    const cnt = limb ? 4 : 1,
      az = own() * TAU;
    for (let j = 0; j < cnt; j++) {
      const f = limb ? mix(0.55, 1.0, (j + own()) / cnt) : leaf ? ownR(0.15, 0.35) : ownR(0.45, 0.95);
      const x = f * n,
        i = clamp(Math.ceil(x), 1, n),
        p0 = mix3(b.pts[i - 1], b.pts[i], x - (i - 1));
      const R = bundleR * ownR(1.0, 1.25);
      const d = norm(
        add(tilt(norm(sub(b.pts[i], b.pts[i - 1])), ownR(0.6, 0.95), az + j * 2.4), [p0[0] * 2.5, 0.5, p0[2] * 2.5]),
      );
      const p = mad(p0, d, Math.max(R * 0.2, b.radF(f) * 0.6)),
        sk = b.skin(f);
      const A = { p, c: mad(p, d, R * 0.7), d, R, sk, ao: aoAt(p), terminal: false, vr: own(), seed: own(), low: true };
      all.push(A);
      b.sprays.push(A);
    }
  }
  surveyBundles(all, H, nMain);
  const tone = (A) => {
    const k = mix(0.55, 1, A.open) * mix(0.8, 1, A.ao);
    return { ao: [0.5 * k, k], var: A.vr, rad: [4, 1.5] };
  };
  for (const A of all) {
    const L = A.R * 1.75;
    if (!o.noNear && A.vis > (A.low ? 0.1 : 0.06))
      nearC.spray(A.p, A.d, L, A.open > 0.5 && !A.low ? 3 : 2, subRng(A.seed), A.sk, center, tone(A));
  }
  const group = (list, C, n, sk, grow, alpha) => {
    if (!list.length) return;
    let c = [0, 0, 0],
      d = [0, 0, 0],
      w = 0,
      open = 0,
      ao = 0;
    for (const A of list) {
      c = mad(c, A.c, A.R);
      d = mad(d, A.d, A.R);
      w += A.R;
      open += A.open * A.R;
      ao += A.ao * A.R;
    }
    c = mul(c, 1 / w);
    d = norm(add(d, [0, 1e-3, 0]));
    let ext = 0;
    for (const A of list) ext = Math.max(ext, dist(A.c, c) * 0.8 + A.R);
    const L = ext * grow,
      k = mix(0.75, 1, open / w) * mix(0.85, 1, ao / w);
    C.spray(mad(c, d, -L * 0.45), d, L, n, subRng(list[0].seed, 3), sk, center, {
      ao: [0.65 * k, k],
      var: list[0].vr,
      rad: [4, 1.5],
      alpha,
    });
    return { c, d, ext };
  };
  for (const b of branches) {
    if (!b.sprays || !b.sprays.length) continue;
    const S = b.sprays.filter((A) => !A.low),
      W = b.sprays.filter((A) => A.low && A.vis > 0.12);
    if (W.length > 1) {
      group(W.slice(0, 1), midC, 2, W[0].sk, 1.9, 1);
      group(W.slice(1), midC, 2, W[1].sk, 1.7, 1);
    } else if (W.length && b.depth < maxDepth && W[0].vr < 0.7) group(W, midC, 2, W[0].sk, 1.9, 1);
    if (W.length > 1 && b.depth < maxDepth - 1) group(W, farC, 2, W[0].sk, 1.6, 1);
    if (!S.length) continue;
    if (b.depth === maxDepth && S.length > 3) {
      group(S.slice(0, 2), midC, 2, b.skin(0.85), 1.75, 1);
      group(S.slice(2), midC, 2, b.skin(0.6), 1.75, 1);
    } else if (b.depth === maxDepth) group(S, midC, 3, b.skin(0.85), 1.75, 1);
    else group(S, midC, 2, b.skin(0.6), 1.5, 1);
  }
  for (const b of branches) {
    if (b.depth !== maxDepth - 1) continue;
    const S = [...(b.sprays || []), ...b.kids.flatMap((k) => k.sprays || [])].filter((A) => !A.low);
    const g = group(S, farC, 3, b.skin(1), 1.5, 1);
    if (g) {
      const x = perp(g.d),
        z = cross(x, g.d);
      shadowM.blob(g.c, [mul(x, g.ext * 0.6), mul(g.d, g.ext * 0.7), mul(z, g.ext * 0.6)], b.skin(1), {
        nu: 5,
        nv: 3,
        attr: () => ({ along: 0.9, mat: M.polyp }),
      });
    }
  }
  const sh = !shadowSupport.proxy;
  near.emit(kit, M.trunk, { lodMask: 1, shadow: sh });
  mid.emit(kit, M.trunk, { lodMask: o.noNear ? 3 : 2, shadow: sh });
  far.emit(kit, M.trunk, { lodMask: 4, shadow: sh });
  nearC.emit(kit, M.polyp, { lodMask: 1 });
  midC.emit(kit, M.polyp, { lodMask: o.noNear ? 3 : 2 });
  farC.emit(kit, M.polyp, { lodMask: 4 });
  emitShadowProxy(kit, shadowM, M.trunk);
  let fi = 1;
  while (fi < trunkPts.length - 1 && trunkPts[fi][1] < 0) fi++;
  const fa = trunkPts[fi - 1],
    fb = trunkPts[fi],
    ff = (fi - 1 + clamp(-fa[1] / (fb[1] - fa[1]), 0, 1)) / (trunkPts.length - 1);
  return {
    form,
    trunkH: trunkLen,
    foot: trunk.radF(ff) * 0.95,
    footDir: norm(sub(fb, fa)),
    branches: branches.length,
    sprays: all.length,
    nearTris: near.idx.length / 3,
    cards: [nearC, midC, farC].map((C) => C.idx.length / 6),
  };
}

function subRng(seed, salt = 0) {
  let a = (Math.floor(seed * 4294967296) ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VIEWS = Array.from({ length: 20 }, (_, k) => {
  const y = 1 - ((k + 0.5) / 20) * 1.5,
    r = Math.sqrt(1 - y * y),
    a = k * 2.39996;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});

function surveyBundles(all, H, from = 0) {
  for (const A of all.slice(from)) {
    const block = new Float32Array(VIEWS.length);
    for (const B of all) {
      if (A === B) continue;
      const v = sub(B.c, A.c),
        dd = len(v);
      if (dd > H * 0.6 || dd < 1e-6) continue;
      const w = B.R * 0.85;
      for (let k = 0; k < VIEWS.length; k++) {
        const t = dot(v, VIEWS[k]);
        if (t <= 0) continue;
        const off2 = dd * dd - t * t;
        if (off2 < w * w) block[k] += 0.6 * (1 - off2 / (w * w));
      }
    }
    let open = 0;
    for (let k = 0; k < block.length; k++) {
      block[k] = Math.exp(-block[k] * 1.5);
      open += block[k];
    }
    A.vis = open / VIEWS.length;
    A.open = sstep(0.15, 0.6, A.vis);
  }
}
