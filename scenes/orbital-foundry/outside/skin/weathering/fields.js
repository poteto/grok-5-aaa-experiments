const f = (v) => (+v).toFixed(4);
const v4 = (a) => `vec4f(${a.map(f).join(', ')})`;
const arr = (n, l) =>
  `const ${n}_N = ${l.length};\nconst ${n}: array<vec4f, ${Math.max(1, l.length)}> = array<vec4f, ${Math.max(1, l.length)}>(${l.length ? l.map(v4).join(', ') : 'vec4f(0.0)'});\n`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function rng(s) {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/*                                                                                        */
export function flowOf(pr) {
  const R = pr.R,
    a0 = 0.16,
    b1 = 2.7,
    b2 = R * 2.28,
    b3 = R * 3.02,
    a3 = 0.3;
  const xa = pr.noseX - 2,
    xb = Math.max(pr.x1 - 3, xa + 1);
  const ar = (b) =>
    b < b1 ? a0 + ((1 - a0) * b) / b1 : b < b2 ? 1 : b < b3 ? 1 - ((1 - a3) * (b - b2)) / (b3 - b2) : a3;
  const ax = (x) => 0.55 + 0.6 * clamp((x - xa) / (xb - xa), 0, 1);
  const k1 = (1 - a0) / b1,
    g1 = Math.log(1 / a0) / k1,
    g2 = g1 + b2 - b1,
    k3 = (1 - a3) / (b3 - b2),
    g3 = g2 + Math.log(1 / a3) / k3;
  const G = (b) =>
    b < b1
      ? Math.log(ar(b) / a0) / k1
      : b < b2
        ? g1 + b - b1
        : b < b3
          ? g2 + Math.log(1 / ar(b)) / k3
          : g3 + (b - b3) / a3;
  const kx = 0.6 / (xb - xa),
    A1 = Math.log(1.15 / 0.55) / kx;
  const A = (x) => (x > xb ? (xb - x) / 1.15 : x > xa ? Math.log(1.15 / ax(x)) / kx : A1 + (xa - x) / 0.55);
  const trace = (x, b, k, L, st = 0.05) => {
    let s = 0;
    while (s < L) {
      const u = ax(x),
        w = k * ar(b),
        m = Math.hypot(u, w);
      x -= (u / m) * st;
      b += (w / m) * st;
      s += st;
    }
    return [x, b];
  };
  const wgsl = /* wgsl */ `
fn wx_ar(b: f32) -> f32 { return (${f(a0)} + ${f(1 - a0)} * saturate(b / ${f(b1)})) - ${f(1 - a3)} * saturate((b - ${f(b2)}) / ${f(b3 - b2)}); }
fn wx_ax(x: f32) -> f32 { return 0.55 + 0.6 * saturate((x - ${f(xa)}) / ${f(xb - xa)}); }
fn wx_G(b0: f32) -> f32 {
  let b = max(b0, 0.0);
  if (b < ${f(b1)}) { return log(1.0 + ${f(k1 / a0)} * b) / ${f(k1)}; }
  if (b < ${f(b2)}) { return ${f(g1 - b1)} + b; }
  if (b < ${f(b3)}) { return ${f(g2)} - log(1.0 - ${f(k3)} * (b - ${f(b2)})) / ${f(k3)}; }
  return ${f(g3)} + (b - ${f(b3)}) / ${f(a3)};
}
fn wx_A(x: f32) -> f32 {
  if (x > ${f(xb)}) { return (${f(xb)} - x) / 1.15; }
  if (x > ${f(xa)}) { return -log(1.0 - ${f(kx / 1.15)} * (${f(xb)} - x)) / ${f(kx)}; }
  return ${f(A1)} + (${f(xa)} - x) / 0.55;
}
//                                                       
fn wx_fl(x: f32, b: f32) -> vec2f { let g = wx_G(b); let a = wx_A(x); return vec2f((a * 0.55 + g) * 0.6, (g - a) * 0.48); }
`;
  return { ar, ax, G, A, trace, wgsl };
}
/*                                                                                                                  */
export function layout(env) {
  const pr = env.profile,
    R = pr.R,
    D = Math.PI / 180,
    C = Math.PI * R;
  const wear = clamp(+env.wear || 0, 0, 2),
    cfg = env.cfg || {};
  const w1 = clamp(wear, 0, 1),
    w2 = clamp(wear - 1, 0, 1);
  const F = flowOf(pr);
  const half = (x) => {
    const h = pr.half(clamp(x, pr.x0, pr.x1));
    return isFinite(h) ? h : 90;
  };
  const edgeB = (x) => Math.min(180, half(x)) * D * R;
  const belly = (th) => -(((((th - pr.centre + 180) % 360) + 360) % 360) - 180) * D * R;
  let capX = pr.capAt ?? null;
  if (capX == null)
    for (let x = pr.noseX; x < pr.x1; x += 0.05)
      if (half(x) >= 179.5) {
        capX = x;
        break;
      }
  const hasCap = capX != null && capX < pr.x1;
  if (!hasCap) capX = pr.x1 + 50;
  const len = pr.noseX - pr.x0,
    at = (t) => pr.x0 + t * len,
    nl = pr.x1 - pr.noseX,
    nz = (t) => pr.noseX + t * nl;
  const snap = (x) => pr.weld0 + Math.round((x - pr.weld0) / pr.ring) * pr.ring;
  const side = (env.site ? Math.sign(env.arc((env.site.th0 + env.site.th1) / 2)) : 1) || 1;
  const r = rng(cfg.seed ?? 41);
  const streaks = [],
    fresh = [];
  const streak = (x, b, out, L, gain, wid, n) => {
    const sd = Math.sign(b),
      b0 = Math.min(Math.abs(b), edgeB(x) - 1.5),
      room = Math.max(0.2, edgeB(x - L) - 0.8 - b0);
    streaks.push({ x, b, k: Math.min(out, room), run: L, gain, wid });
    fresh.push([x + 0.02, sd * b0, 0.16 + 0.03 * n, 1]);
  };
  if (w1 > 0) {
    streak(snap(at(1.0)), side * 5.8, 0.9, mix(18, 20, w2), w1, 0.055, 4);
    if (w2 > 0) {
      streak(snap(at(0.66)), side * 3.3, 2.0, 15, 0.8 * w2, 0.05, 3);
      streak(snap(at(0.8)), -side * 2.6, 3.2, 16, 0.85 * w2, 0.055, 3);
    }
  }
  const joints = [
    ...new Set(
      [...(pr.domes || []).flat(), env.zones?.bay?.[0], env.zones?.nose?.[0]]
        .filter((v) => isFinite(v) && v > pr.x0 + 1 && v < pr.noseX + 1)
        .map((v) => +snap(v).toFixed(2)),
    ),
  ];
  if (!joints.length) joints.push(snap(at(0.2)), snap(at(0.5)), snap(at(0.8)));
  const site = env.site || { x0: 2, x1: 17 };
  const spots = [];
  const spot = (x, b, L, g) => spots.push([x, b, L, g]);
  if (w1 > 0) {
    const sx = mix(site.x0, site.x1, 0.6);
    spot(sx, side * (edgeB(sx) - 1.3), 0.7, 0.8 * w1);
    spot(joints[joints.length % 2 ? 1 % joints.length : 0], -side * 3.2, 1.1, 0.8 * w1);
    spot(snap(at(0.5)), side * 3.6, 1.2, 0.9 * w1);
    spot(snap(at(0.12)), side * 2.4, 1.2, 0.8 * w1);
    const n2 = Math.round(12 * w2);
    for (let i = 0; i < n2; i++) {
      let x, b;
      if (i < 2) {
        x = mix(site.x0, site.x1, i ? 0.25 : 0.72);
        b = side * (edgeB(x) - 1.0 - 0.8 * r());
      } else {
        x = joints[i % joints.length] + (r() - 0.5) * 0.5;
        b = (i % 3 === 2 ? -side : side) * (0.8 + r() * (edgeB(x) - 2.2));
      }
      spot(x, b, 0.8 + r() * 1.4, (0.6 + 0.4 * r()) * w2);
    }
  }
  const smears = [];
  const smear = (x, b, k, L, wid, g, full = 0) => {
    const [xe] = F.trace(x, Math.abs(b), k, L);
    smears.push({ x, b, k, run: x - xe, wid, g, full });
  };
  const rs = rng((cfg.seed ?? 41) + 7);
  if (w1 > 0) {
    const n1 = 18,
      n2 = Math.round(16 * w2);
    for (let i = 0; i < n1 + n2; i++) {
      const late = i >= n1,
        sd = i % 3 === 2 ? -side : side;
      const t = late ? 0.3 + 0.6 * rs() : 0.4 + 0.5 * rs();
      const x = nz(t),
        b = sd * (0.6 + 4.4 * Math.pow(rs(), 0.9));
      const L = (late ? 5 : 3.5) + rs() * (late ? 8 : 5) + w2 * 2.5;
      smear(
        x,
        b,
        0.4 + 0.9 * rs(),
        L,
        0.14 + 0.24 * rs() * rs() + (late ? 0.04 : 0),
        (0.45 + 0.65 * rs()) * (late ? w2 : w1),
      );
    }
    const fx = pr.noseX - 2.6,
      fb = edgeB(fx) - 1.85;
    smear(fx, side * fb, 0.2, 4.2 + 1.5 * w2, 0.11, 1.05 * w1, 1);
    smear(fx - 0.25, side * (fb + 0.13), 0.23, 2.8 + 1.2 * w2, 0.07, 0.9 * w1, 1);
    smear(fx - 0.1, side * (fb - 0.12), 0.16, 3.4 + 1.2 * w2, 0.075, 0.85 * w1, 1);
    smear(fx - 0.9, side * (fb - 0.3), 0.18, 1.8 + 1.0 * w2, 0.05, 0.7 * w1, 1);
    const nS = 4 + Math.round(4 * w2);
    for (let i = 0; i < nS; i++) {
      let x = at(0.1 + 0.85 * rs()),
        b = (i % 2 ? -side : side) * (1 + rs() * 5);
      if (i === 0) {
        x = mix(site.x0, site.x1, 0.72);
        b = side * (edgeB(x) - 0.9);
      }
      smear(
        x,
        b,
        0.9,
        (i ? 0.5 : 1.1) + 0.6 * rs(),
        (i ? 0.06 : 0.08) + 0.04 * rs(),
        (i ? 0.5 : 0.8) * (i >= 4 ? w2 : w1),
      );
    }
  }
  const rf = rng((cfg.seed ?? 41) + 13);
  let count = streaks.length ? 4 + (w2 > 0 ? 7 : 0) : 0;
  if (w2 > 0) {
    const want = 80 * w2;
    for (let i = 0; count < want && i < 80; i++) {
      const n = 1 + Math.floor(Math.pow(rf(), 1.6) * 8),
        kind = i % 5,
        sd = rf() < 0.6 ? side : -side;
      let x, b;
      if (i < 3) {
        x = mix(site.x0, site.x1, [0.36, 0.6, 0.86][i]);
        b = side * (edgeB(x) - 0.5 - 0.9 * rf());
      } else if (kind === 0) {
        x = pr.x0 + 0.4 + rf() * 4;
        b = sd * rf() * (edgeB(x) - 0.5);
      } else if (kind === 1) {
        x = at(0.05 + 1.2 * rf());
        b = sd * (0.2 + rf() * 1.8);
      } else if (kind === 2) {
        x = joints[Math.floor(rf() * joints.length)];
        b = sd * (0.5 + rf() * (edgeB(x) - 1));
      } else if (kind === 3) {
        x = at(0.05 + 1.1 * rf());
        b = sd * (edgeB(x) - 0.3 - rf() * 0.6);
      } else {
        x = at(0.1 + 1.1 * rf());
        b = sd * (0.5 + rf() * 6);
      }
      fresh.push([x, b, Math.sqrt(n / 18.5 / Math.PI) * 1.05 + 0.03, 1]);
      count += n;
    }
  }
  const pins = (pr.pins || [])
    .filter((q) => q && isFinite(q.x) && isFinite(q.th))
    .slice(0, 2)
    .map((p) => [p.x, env.arc(p.th), belly(p.th)]);
  const scrapes = [];
  if (w1 > 0)
    for (const [x, , b] of pins) {
      scrapes.push([x - 0.7, b, 5.0, w1]);
      if (w2 > 0) {
        scrapes.push([x - 1.3, b + 0.16, 6.0, 0.8 * w2]);
        scrapes.push([x - 0.5, b - 0.2, 3.6, 0.75 * w2]);
        scrapes.push([x - 2.2, b + 0.05, 4.5, 0.6 * w2]);
      }
    }
  const chips = [],
    rc = rng((cfg.seed ?? 41) + 29);
  if (w1 > 0) {
    const groups = 3 + Math.round(4 * w2);
    for (let g = 0; g < groups; g++) {
      const b0 = (g % 3 === 2 ? -side : side) * (0.5 + rc() * (edgeB(pr.x0 + 1) - 1)),
        n = 2 + Math.floor(rc() * 3) + Math.round(2 * w2);
      for (let i = 0; i < n && chips.length < 24; i++)
        chips.push([pr.x0 + 0.12 + rc() * rc() * 1.1, b0 + (rc() - 0.5) * 1.6, 0.02 + 0.03 * rc() * rc(), w1]);
    }
  }
  const ops = (pr.openings || []).slice(0, 6).map((o) => env.box(o));
  const rails = (pr.rails || []).slice(0, 16).map((q) => [q.from[0], env.arc(q.from[1]), q.to[0], env.arc(q.to[1])]);
  const feet = pr.foot && isFinite(pr.foot.x) ? [[pr.foot.x, env.arc(pr.foot.th), 0.5, 1]] : [];
  const real = (q) => q && q.id !== 'gap' && isFinite(q.x) && isFinite(q.th);
  const thr = (pr.thrusters || [])
    .filter(real)
    .slice(0, 14)
    .map((q) => [q.x, env.arc(q.th), q.k ?? 0.8, (q.len || 0.9) / 2]);
  const vents = (pr.vents || [])
    .filter(real)
    .slice(0, 14)
    .map((q) => [q.x, env.arc(q.th), q.k ?? 0.8, q.r || 0.1]);
  const hinges = (pr.flaps || [])
    .filter((q) => isFinite(q.xa) && isFinite(q.th))
    .slice(0, 4)
    .map((q) => [Math.min(q.xa, q.xb), Math.max(q.xa, q.xb), env.arc(q.th), 0]);
  const plumes = [],
    rh = rng((cfg.seed ?? 41) + 53),
    reachK = cfg.reach ?? 1;
  const xEnd = Math.min(capX, pr.x1) - 1.5;
  const skirtX = isFinite(env.zones?.skirt?.[1]) && env.zones.skirt[1] > pr.x0 + 1 ? env.zones.skirt[1] : at(0.19);
  const roots = (pr.flaps || [])
    .filter((q) => isFinite(q.xa) && isFinite(q.th))
    .slice(0, 4)
    .map((q) => {
      const lee = isFinite(q.lee) ? q.lee : 0.6,
        fore = isFinite(q.fore) ? q.fore : 1,
        a = env.arc(q.th);
      return [Math.min(q.xa, q.xb) - 1, Math.max(q.xa, q.xb), Math.sign(a) * Math.max(0, Math.abs(a) - lee), fore];
    });
  const openB = (x, sd) => {
    let b = edgeB(x);
    for (const [x0, x1, a, fore] of roots)
      if (Math.sign(a) === sd && x > x0 && x < x1 + fore)
        b = Math.max(b, mix(C - Math.abs(a), b, ss(x1, x1 + fore, x)));
    return b;
  };
  let stepX = null,
    stepD = 0.6;
  for (let x = pr.x0 + 3; x < pr.noseX + 1; x += 0.25) {
    const d = Math.abs(edgeB(x + 1) - edgeB(x - 1));
    if (d > stepD) {
      stepD = d;
      stepX = x;
    }
  }
  for (const sd of [side, -side]) {
    const mine = hinges.filter((h) => Math.sign(h[2]) === sd);
    const fwd = mine.find((h) => h[0] > pr.noseX - 4),
      aftH = mine.find((h) => h[1] < at(0.5));
    const j = sd === side ? 0 : 1.6;
    const fx0 = fwd ? fwd[0] : nz(0.2),
      ax0 = aftH ? aftH[1] : at(0.32),
      sx0 = stepX ?? at(0.8);
    const sk = skirtX + 5;
    const main = [
      [mix(pr.noseX, xEnd, 0.95), 7, 1.2, 0.6, 1.3, 0],
      [fx0 + 1.0 - j * 0.4, 6.5, 1.0, 0.66, 1.35, 0],
      [mix(site.x0, site.x1, 0.62) - j, 6, 0.9, 0.5, 1.1, 0],
      [sx0 + 1.0 - j * 0.7, 8, 1.15, 0.88, 1.35, 0],
      [at(0.55) + j, 7, 0.9, 0.52, 1.25, 0],
      [ax0 + 3.0 + j * 0.5, 7, 1.0, 0.58, 1.3, 0],
      [sk, sk - pr.x0, 1.6, 1.0, 1.4, 1],
    ];
    const more = [
      [at(0.47), 10, 2.2, 0, 1.0, 0],
      [at(0.9), 10, 2.4, 0, 0.95, 0],
      [at(0.7), 12, 2.4, 0, 0.95, 0],
      [at(0.4), 10, 2.6, 0, 0.9, 0],
      [at(0.25), 10, 2.4, 0, 1.0, 0],
      [mix(pr.noseX, xEnd, 0.5), 10, 2.6, 0, 1.25, 0],
    ];
    for (const [x0, run, wid, p1, p2, base] of [...main, ...(w2 > 0 ? more : [])]) {
      const x = base ? x0 : clamp(x0 + (sd === side ? 0 : (rh() - 0.5) * 2), pr.x0 + 3, xEnd);
      if (half(x) < 1) continue;
      const rk0 = Math.max(0.5, pr.radius(x) / R),
        b0 = openB(x, sd);
      const w = Math.min((C - b0 - 0.5) * rk0, wid * mix(1, 1.7, w2) * reachK);
      plumes.push({
        x,
        b: sd * b0,
        reach: w / rk0,
        run: base ? run : run * mix(1, 1.25, w2),
        wid: w,
        peak: mix(p1, p2, w2),
        base,
        sd,
      });
    }
  }
  const hp = [...ops, ...rails]
    .flatMap((v) => [
      [v[0], v[1]],
      [v[2], v[3]],
    ])
    .concat(feet.map((v) => [v[0], v[1]]));
  const handBox = hp.length
    ? [
        Math.min(...hp.map((q) => q[0])) - 1.5,
        Math.min(...hp.map((q) => q[1])) - 1.5,
        Math.max(...hp.map((q) => q[0])) + 1.5,
        Math.max(...hp.map((q) => q[1])) + 1.5,
      ]
    : [1e4, 1e4, -1e4, -1e4];
  let eMax = 0,
    bMax = 0;
  const NT = 521,
    tab = [],
    rtab = [];
  for (let i = 0; i < NT; i++) {
    const x = pr.x0 + ((pr.x1 - pr.x0) * i) / (NT - 1),
      h = half(x);
    const e = h >= 179.5 ? 0 : C - h * D * R;
    tab.push(h <= 0.5 ? -1 : e);
    if (h > 0.5 && h < 179.5) {
      eMax = Math.max(eMax, e);
      bMax = Math.max(bMax, h * D * R);
    }
    rtab.push(Math.max(0.15, pr.radius(x) / R));
  }
  const hs = Math.min(C, Math.max(2, eMax + 0.6)),
    hb = hasCap ? C : Math.min(C, Math.max(2, bMax + 0.6));
  const xs = (i) => pr.x0 + ((pr.x1 - pr.x0) * i) / (NT - 1),
    segs = [];
  let last = NT - 1;
  if (hasCap) {
    last = 0;
    while (last < NT - 1 && xs(last + 1) < capX) last++;
  }
  const simp = (a, b, tol) => {
    let w = 0,
      k = -1;
    for (let i = a + 1; i < b; i++) {
      const e = Math.abs(tab[i] - mix(tab[a], tab[b], (i - a) / (b - a)));
      if (e > w) {
        w = e;
        k = i;
      }
    }
    return w > tol ? [...simp(a, k, tol), ...simp(k, b, tol).slice(1)] : [a, b];
  };
  let tol = 0.03,
    K = simp(0, last, tol);
  while (K.length > 13) K = simp(0, last, (tol *= 1.6));
  for (let i = 0; i + 1 < K.length; i++) segs.push([xs(K[i]), tab[K[i]], xs(K[i + 1]), tab[K[i + 1]]]);
  if (!segs.length) segs.push([pr.x0, tab[0], pr.x1, tab[0]]);
  const rk = [0.25, 0.5, 0.75, 0.97].map((t) => Math.max(0.15, pr.radius(nz(t)) / R));
  return {
    pr,
    R,
    C,
    F,
    wear,
    w1,
    w2,
    cfg,
    capX,
    hasCap,
    streaks,
    plumes,
    spots,
    smears,
    fresh,
    count,
    chips,
    scrapes,
    pins,
    ops,
    rails,
    feet,
    thr,
    vents,
    hinges,
    segs,
    rk,
    handBox,
    hs,
    hb,
    side,
    site,
    roots,
    openB,
    skirtX,
  };
}
const NOISE = /* wgsl */ `
fn wx_pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn wx_hh(c: vec2i, s: u32) -> f32 { return f32(wx_pcg((bitcast<u32>(c.x) * 1597334677u) ^ wx_pcg((bitcast<u32>(c.y) * 3812015801u) ^ s)) >> 8u) / 16777216.0; }
fn wx_ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn wx_vn(p: vec2f, s: u32) -> f32 { let i = vec2i(floor(p)); let q = fract(p); let u = q * q * (3.0 - 2.0 * q);
  return mix(mix(wx_hh(i, s), wx_hh(i + vec2i(1, 0), s), u.x), mix(wx_hh(i + vec2i(0, 1), s), wx_hh(i + vec2i(1, 1), s), u.x), u.y); }
fn wx_fbm(p: vec2f, s: u32) -> f32 { return 0.55 * wx_vn(p, s) + 0.3 * wx_vn(p * 2.13 + 17.0, s + 1u) + 0.15 * wx_vn(p * 4.31 + 31.0, s + 2u); }
fn wx_seg(p: vec2f, a: vec2f, b: vec2f) -> f32 { let ab = b - a; let t = saturate(dot(p - a, ab) / max(dot(ab, ab), 1e-6)); return length(p - a - ab * t); }
fn wx_box(p: vec2f, v: vec4f) -> f32 { let d = abs(p - (v.xy + v.zw) * 0.5) - (v.zw - v.xy) * 0.5 + 0.2; return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0) - 0.2; }
`;
function common(L) {
  const { pr } = L;
  return (
    NOISE +
    L.F.wgsl +
    arr('wx_E', L.segs) +
    /* wgsl */ `
const wx_X0 = ${f(pr.x0)}; const wx_X1 = ${f(pr.x1)}; const wx_NX = ${f(pr.noseX)}; const wx_C = ${f(L.C)}; const wx_CAP = ${f(L.capX)};
const wx_W1 = ${f(L.w1)}; const wx_W2 = ${f(L.w2)}; const wx_RING = ${f(pr.ring)}; const wx_W0 = ${f(pr.weld0)};
//                                           
fn wx_edge(x: f32) -> f32 {
  var e = wx_E[0].y;
  for (var i = 0; i < wx_E_N; i++) { let v = wx_E[i]; if (x >= v.x) { e = mix(v.y, v.w, saturate((x - v.x) / max(v.z - v.x, 1e-3))); } }
  return e;
}
fn wx_rad(x: f32) -> f32 {
  let t = saturate((x - wx_NX) / (wx_X1 - wx_NX)) * 4.0; let k = ${v4(L.rk)};
  if (t < 1.0) { return mix(1.0, k.x, t); } if (t < 2.0) { return mix(k.x, k.y, t - 1.0); } if (t < 3.0) { return mix(k.y, k.z, t - 2.0); } return mix(k.z, k.w, t - 3.0);
}
//                                                                                                             
fn wx_trail(p: vec2f, s: vec4f) -> vec2f {
  let t = (s.x - p.x) / s.w;
  if (t < -0.05 || t > 1.0 || p.y * s.y < 0.0) { return vec2f(-1.0, 99.0); }
  let b = abs(p.y); let k = s.z;
  let o = (wx_G(b) - wx_G(abs(s.y))) - k * (wx_A(p.x) - wx_A(s.x));
  let g = vec2f(1.0 / wx_ar(max(b, 0.05)), k / wx_ax(p.x));
  return vec2f(t, o / length(g));
}
`
  );
}
/*                                                                                             */
function steelBake(L) {
  const c = L.cfg,
    gain = c.heat ?? 1,
    reachK = c.reach ?? 1;
  return (
    common(L) +
    `const wx_HB = ${v4(L.handBox)};\n` +
    arr('wx_ops', L.ops) +
    arr('wx_rails', L.rails) +
    arr('wx_feet', L.feet) +
    arr('wx_thr', L.thr) +
    arr('wx_vents', L.vents) +
    arr('wx_hinge', L.hinges) +
    arr(
      'wx_pl',
      L.plumes.map((q) => [q.x, q.b, q.reach, q.run]),
    ) +
    arr(
      'wx_plp',
      L.plumes.map((q) => [q.wid, q.peak, q.base, 0]),
    ) +
    arr('wx_root', L.roots) +
    arr(
      'wx_scr',
      L.scrapes.map((s) => [s[0], Math.sign(s[1]) * (L.C - Math.abs(s[1])), s[2], s[3]]),
    ) +
    /* wgsl */ `
fn bake(uv: vec2f, px: vec2f, layer: u32) -> vec4f {
  let p = vec2f(mix(wx_X0, wx_X1, uv.x), mix(${f(-L.hs)}, ${f(L.hs)}, uv.y));
  let x = p.x; let y = p.y; let sd = select(1.0, -1.0, y < 0.0); let off = select(0.0, 57.0, y < 0.0);
  let b = wx_C - abs(y); let rk = wx_rad(x);
  // grain drawn along the body, leaning a little inward
  let fl = vec2f(-x, b + 0.16 * x) + vec2f(off, off * 0.7);

  //                                                                      
  var hand = 0.0;
  let wide = 1.0 + 0.7 * wx_W2;
  if (all(p > wx_HB.xy) && all(p < wx_HB.zw)) {
  for (var i = 0; i < wx_ops_N; i++) { let d = wx_box(p, wx_ops[i]); hand = max(hand, (1.0 - wx_ss(0.05, 0.75 * wide, d)) * wx_ss(-0.3, 0.0, d)); }
  for (var i = 0; i < wx_rails_N; i++) {
    let v = wx_rails[i];
    let df = min(length(p - v.xy), length(p - v.zw));
    hand = max(hand, 1.0 - wx_ss(0.05, 0.5 * wide, df));
    hand = max(hand, (0.45 + 0.3 * wx_W2) * (1.0 - wx_ss(0.05, 0.45 * wide, wx_seg(p, v.xy, v.zw))));
  }
  for (var i = 0; i < wx_feet_N; i++) { let v = wx_feet[i]; hand = max(hand, 0.9 * (1.0 - wx_ss(0.15, 0.8 * wide, length(p - v.xy)))); }
  if (hand > 0.0) {
    let cl = wx_fbm(p * vec2f(1.6, 2.2), 81u);
    hand *= wx_ss(0.38 - 0.12 * wx_W2, 0.58 - 0.1 * wx_W2, cl);
  }
  }
  if (wx_W1 <= 0.0) { return vec4f(0.0, 0.5, hand, 0.0); }

  //                    
  let e = wx_edge(x);
  let has = step(0.0, e);
  let de = max((e - abs(y)) * rk, -0.5);
  let dc = wx_CAP - x;
  let broadv = wx_fbm(vec2f(x * 0.09, 3.0 + off), 11u);
  let broadv2 = wx_vn(vec2f(x * 0.25, 9.0 + off), 12u);
  let tongue = wx_fbm(vec2f(fl.x * 0.12, fl.y * 1.1), 13u);
  let mid = wx_fbm(vec2f(fl.x * 0.25, fl.y * 3.5), 17u);
  let fine = wx_vn(vec2f(fl.x * 0.5, fl.y * 13.0), 21u) * 0.6 + wx_vn(vec2f(fl.x * 1.0, fl.y * 27.0), 22u) * 0.4;
  let m = wx_ss(0.32, 0.68, broadv * 0.7 + broadv2 * 0.3);
  let nose = wx_ss(wx_NX - 3.0, wx_NX + 5.0, x);
  let aft = 1.0 - wx_ss(wx_X0, wx_X0 + 9.0, x);
  //                                                                                                   
  var eo = e;
  for (var i = 0; i < wx_root_N; i++) {
    let v = wx_root[i];
    if (y * v.z > 0.0 && x > v.x && x < v.y + v.w) { eo = min(eo, mix(abs(v.z), e, wx_ss(v.y, v.y + v.w, x))); }
  }
  let db = max((eo - abs(y)) * rk, 0.0);
  //                                                       
  let under = max((abs(y) - eo) * rk, 0.0);
  // the band's outline wanders slowly along the body and is drawn out in fine lines along it
  let wander = (wx_fbm(vec2f(x * 0.22, 5.0 + off), 90u) - 0.5);
  let lines = (tongue - 0.5) * 0.5 + (mid - 0.5) * 0.35;
  //                                                                                                     
  var reach = mix(0.3 + 0.35 * m, mix(4.0, 5.5, m), wx_W2) * ${f(reachK)};
  reach *= (0.8 + 0.4 * tongue) * (1.0 + 0.5 * nose);
  let peak = mix(0.14 + 0.12 * m, mix(0.6, 0.8, m), wx_W2) * (0.9 + 0.2 * tongue);
  var H = peak * pow(saturate(1.0 - db / reach), mix(1.2, 0.7, wx_W2)) * has;
  for (var i = 0; i < wx_pl_N; i++) {
    let s = wx_pl[i]; let q = wx_plp[i];
    let mm = s.x - x; let t = mm / s.w;
    if (y * s.y < 0.0 || t < 0.0 || t > 1.0 || db > q.x * 1.6) { continue; }
    let oi = f32(i) * 7.7;
    let st = wx_fbm(vec2f(mm * 0.3 + oi, 1.0), 91u) - 0.5;
    var g = wx_ss(0.0, 0.4, t + st * 0.2) * (1.0 - wx_ss(0.45, 1.0, t - st * 0.25));
    var w = q.x * (0.45 + 0.55 * g) * (1.0 + 0.5 * wander + 0.4 * st);
    var pk = q.y * mix(0.35, 1.0, g) * wx_ss(0.0, 0.2, t) * (1.0 - wx_ss(0.75, 1.0, t));
    if (q.z > 0.5) {
      //                                                                                                   
      let sk = wx_ss(${f(L.skirtX + 5)}, ${f(L.skirtX - 0.5)}, x + st * 3.0);
      let corner = 1.0 - wx_ss(0.3, 3.5, x - wx_X0);
      g = sk;
      w = q.x * (0.6 + 0.05 * sk + 0.45 * corner) * (1.0 + 0.3 * wander + 0.3 * st);
      pk = q.y * mix(0.42 * wx_ss(0.0, 0.3, t + st * 0.2), 0.97 + 0.08 * corner, sk);
    }
    let u = max(db + lines * w * 0.45, 0.0) / w;
    let v = pk * pow(saturate(1.0 - max(u - 0.14, 0.0) / 0.86), 1.15) * has * (1.0 - 0.85 * wx_ss(0.1, 0.45, under));
    H = max(H, v) + 0.05 * min(H, v);
  }
  //                                                           
  let rim = x - wx_X0;
  if (rim < 2.5) {
    let around = 1.0 - wx_ss(1.0, 3.0 * ${f(reachK)} * (1.0 + 0.5 * wx_W2), db + wander);
    let rw = (0.8 + 0.5 * wx_W2) * ${f(reachK)} * (0.6 + 0.4 * around) * (1.0 + 0.4 * wander);
    let u = max(rim + lines * rw * 0.3, 0.0) / rw;
    let v = mix(1.03, 1.4, wx_W2) * around * pow(saturate(1.0 - max(u - 0.12, 0.0) / 0.88), 1.1) * has * (1.0 - 0.85 * wx_ss(0.1, 0.45, under));
    let k = 0.06; let hh = saturate(0.5 + 0.5 * (v - H) / k);
    H = mix(H, v, hh) + k * hh * (1.0 - hh) * saturate(v * 4.0);
  }
  //                                                                
  let along = wx_ss(wx_NX - 1.0, min(wx_CAP, wx_X1) - 1.0, x);
  let lee = 1.0 - 0.4 * wx_ss(0.0, 1.0, 1.0 - abs(y) / max(e, 0.5));
  let hn = along * lee * mix(0.3 * (0.5 + 1.0 * tongue), 1.0 * (0.7 + 0.6 * tongue), wx_W2);
  H = max(H, hn) + 0.2 * min(H, hn);
  let hc = (1.0 - wx_ss(0.0, mix(1.8, 3.2, wx_W2) * (0.6 + 0.8 * tongue), dc)) * mix(0.75, 1.35, wx_W2) * step(-0.5, dc);
  H = max(H, hc);
  //           
  for (var i = 0; i < wx_hinge_N; i++) {
    let v = wx_hinge[i];
    let d = wx_seg(p, vec2f(v.x, v.z), vec2f(v.y, v.z)) * rk;
    let lead = wx_ss(v.x, v.y, x);
    H = max(H, (1.0 - wx_ss(0.0, 1.5 + 1.3 * wx_W2, d + (tongue - 0.5) * 1.4)) * (0.08 + 0.25 * lead) * (1.0 + 1.2 * wx_W2));
  }
  //                                                   
  for (var i = 0; i < wx_thr_N; i++) {
    let v = wx_thr[i]; let d = p - v.xy;
    if (abs(d.x) > 5.0 || abs(d.y) > 5.0) { continue; }
    let s2 = select(1.0, -1.0, v.y < 0.0);
    let fd = normalize(vec2f(-wx_ax(v.x), -s2 * wx_ar(wx_C - abs(v.y))));
    let t = dot(d, fd); let a = dot(d, vec2f(-fd.y, fd.x));
    let r = length(vec2f(t * select(1.4, 0.4, t > 0.0), a * 1.3)) / (v.w + 0.3);
    H += (1.0 - wx_ss(0.4, 1.8, r + (mid - 0.5) * 0.8)) * 0.22 * v.z * (1.0 + 0.8 * wx_W2);
  }
  for (var i = 0; i < wx_vents_N; i++) {
    let v = wx_vents[i]; let d = p - v.xy;
    if (abs(d.x) > 4.0 || abs(d.y) > 4.0) { continue; }
    let s2 = select(1.0, -1.0, v.y < 0.0);
    let fd = normalize(vec2f(-wx_ax(v.x), -s2 * wx_ar(wx_C - abs(v.y))));
    let t = dot(d, fd); let a = dot(d, vec2f(-fd.y, fd.x));
    let w = v.w + 0.12 * max(t, 0.0);
    H += (1.0 - wx_ss(0.2 * w, w, abs(a))) * wx_ss(-0.1, 0.2, t) * (1.0 - wx_ss(0.3, 2.5 + 1.5 * wx_W2, t)) * 0.22 * v.z * (0.5 + mid);
  }
  //                                                                        
  let ring = floor((x - wx_W0) / wx_RING);
  let rv = (wx_hh(vec2i(i32(ring), 3), 5u) - 0.5) * 0.05 * (1.0 - nose);
  let body = saturate(H * 3.0);
  H = H * (0.93 + 0.14 * mid) + ((fine - 0.5) * 0.07 + rv) * body;
  //                                                
  H = max(H, wx_W2 * (0.16 + 0.12 * broadv2 * (0.5 + tongue)));
  H *= wx_W1 * ${f(gain)};

  var scr = 0.0;
  for (var i = 0; i < wx_scr_N; i++) {
    let v = wx_scr[i]; let t = v.x - x;
    scr = max(scr, (1.0 - wx_ss(0.12, 0.3, abs(y - v.y))) * wx_ss(0.0, 0.6, t) * (1.0 - wx_ss(v.z * 0.5, v.z, t)) * v.w);
  }
${L.rich ? L.rich.bake : ''}  return vec4f(saturate(H / 1.6), saturate(0.5 + (fine - 0.5) * 0.9 + (mid - 0.5) * 0.6), hand, scr);
}`
  );
}
/*                                                                                     */
function shieldBake(L) {
  const T = (l) =>
    arr(
      l[0],
      l[1].map((s) => [s.x, s.b, s.k, s.run]),
    ) +
    arr(
      l[0] + 'p',
      l[1].map((s) => [s.wid, s.gain ?? s.g, s.full || 0, 0]),
    );
  const spots = L.spots.map(([x, b, len, g]) => ({
    x,
    b,
    k: 0.8,
    run: x - L.F.trace(x, Math.abs(b), 0.8, len)[0],
    wid: 0.08,
    g,
  }));
  const c = L.cfg;
  return (
    common(L) +
    T(['wx_st', L.streaks]) +
    T(['wx_sp', spots]) +
    T(['wx_sm', L.smears]) +
    arr('wx_fr', L.fresh) +
    arr('wx_scr', L.scrapes) +
    /* wgsl */ `
fn bake(uv: vec2f, px: vec2f, layer: u32) -> vec4f {
  let p = vec2f(mix(wx_X0, wx_X1, uv.x), mix(${f(-L.hb)}, ${f(L.hb)}, uv.y));
  if (wx_W1 <= 0.0) { return vec4f(0.0); }
  let x = p.x; let b = abs(p.y); let off = select(0.0, 41.0, p.y < 0.0);
  let inside = select(wx_ss(-0.1, 0.5, wx_C - wx_edge(x) - b), 1.0, x > wx_CAP);

  var rust = 0.0;
  for (var i = 0; i < wx_st_N; i++) {
    let s = wx_st[i]; let q = wx_stp[i];
    let m = s.x - x; let t = m / s.w;
    if (m < -0.2 || t > 1.0 || p.y * s.y < 0.0) { continue; }
    let tt = max(t, 0.0);
    let cb = abs(s.y) + s.z * (0.6 * tt + 0.4 * tt * tt);
    let slope = s.z * (0.6 + 0.8 * tt) / s.w;
    let dy = (b - cb) / sqrt(1.0 + slope * slope);
    let w = 0.1 + q.x * max(m, 0.0) * (1.0 + 0.6 * exp(-max(m, 0.0) / 3.0));
    if (abs(dy) > w * 1.8 + 0.2) { continue; }
    let o = f32(i) * 13.0;
    let wob = (wx_vn(vec2f(m * 0.3, o), 31u) - 0.5) * w * 0.4;
    let a = (dy + wob) / w;
    //                                 
    let fan = wx_fbm(vec2f(m * 0.18 + o, a * 2.6), 32u);
    let fil = wx_vn(vec2f(m * 0.4 + o, a * 7.0 + dy * 2.0), 36u) * 0.6 + wx_vn(vec2f(m * 1.0 + o, dy * 14.0), 37u) * 0.4;
    let core = 1.0 - wx_ss(0.3, 1.15, abs(a) + (fan - 0.5) * 0.5);
    let fade = wx_ss(0.0, 0.8 + 1.6 * fan + 0.8 * abs(a), m) * (1.0 - wx_ss(0.5, 1.0, t)) * mix(1.0, 0.8, wx_ss(0.0, 0.5, t));
    let v = core * fade * (0.5 + 0.75 * wx_ss(0.25, 0.75, fan * 0.55 + fil * 0.45)) * q.y;
    rust = 1.0 - (1.0 - rust) * (1.0 - saturate(v));
  }
  for (var i = 0; i < wx_sp_N; i++) {
    let s = wx_sp[i]; let q = wx_spp[i];
    if (abs(p.x - s.x) > 3.0 || abs(p.y - s.y) > 3.0) { continue; }
    let tr = wx_trail(p, s); if (tr.x < -0.5) { continue; }
    let w = q.x + 0.12 * max(tr.x, 0.0);
    let n = wx_vn(vec2f(tr.x * 3.0 + f32(i) * 7.0, tr.y * 22.0), 41u);
    let v = (1.0 - wx_ss(0.2, 1.2, abs(tr.y) / w + (n - 0.5) * 0.6)) * wx_ss(-0.03, 0.08, tr.x) * (1.0 - wx_ss(0.15, 1.0, tr.x)) * (0.5 + 0.8 * n);
    rust = max(rust, saturate(v * q.y * 0.7));
  }

  var sm = 0.0;
  let fl = wx_fl(x, b) + off;
  for (var i = 0; i < wx_sm_N; i++) {
    let s = wx_sm[i];
    if (x > s.x || x < s.x - s.w || p.y * s.y < 0.0 || b < abs(s.y) - 1.5) { continue; }
    let q = wx_smp[i]; let tr = wx_trail(p, s);
    if (tr.x < -0.5) { continue; }
    let o = f32(i) * 5.3;
    let w = q.x * (0.35 - 0.1 * q.z + (1.4 + 0.1 * q.z) * sqrt(max(tr.x, 0.0)));
    if (abs(tr.y) > w * 2.6) { continue; }
    let sway = (wx_vn(vec2f(tr.x * 2.0, o), 50u) - 0.5) * w * 1.2 * tr.x + (wx_vn(vec2f(tr.x * 5.0, o + 3.0), 54u) - 0.5) * w * 0.8 * q.z;
    let y2 = tr.y + sway;
    let n = wx_fbm(vec2f(tr.x * 2.5 + o, y2 * 6.0), 51u);
    let fil = wx_vn(vec2f(tr.x * 3.0 + o, y2 * 20.0), 55u) * 0.65 + wx_vn(vec2f(tr.x * 6.0 + o, y2 * 9.0), 56u) * 0.35;
    let a = abs(y2) / w + (n - 0.5) * 1.5 + (fil - 0.5) * 0.9 * q.z;
    ${L.rich ? 'var' : 'let'} v = (1.0 - wx_ss(0.2, 1.15, a)) * wx_ss(0.0, 0.08 + 0.2 * n, tr.x) * (1.0 - wx_ss(0.25 + 0.1 * q.z, 1.0, tr.x + (fil - 0.5) * (0.6 + 0.3 * q.z)));
    var tex = 0.4 + 1.05 * fil;
    if (q.z > 0.0) {
      //                                                 
      let comb = wx_vn(vec2f(tr.x * 1.8 + o, y2 * 11.0), 58u) * 0.6 + wx_vn(vec2f(tr.x * 4.0 + o, y2 * 22.0), 59u) * 0.4;
      tex = 0.3 + 1.0 * wx_ss(0.3, 0.68, comb * 0.7 + fil * 0.3) * (0.6 + 0.7 * wx_vn(vec2f(tr.x * 7.0 + o, y2 * 5.0), 53u));
    }
${L.rich ? L.rich.smear : ''}    sm = max(sm, saturate(v * tex * q.y));
  }
  //                                                     
  let veil = wx_ss(wx_NX - 4.0, wx_NX + 4.0, x) * wx_ss(0.4, 2.0, b) * wx_W2;
  if (veil > 0.0) { sm = max(sm, veil * 0.25 * wx_ss(0.5, 0.75, wx_fbm(vec2f(fl.x * 0.3, fl.y * 2.5), 57u))); }

  var fr = 0.0;
  for (var i = 0; i < wx_fr_N; i++) {
    let v = wx_fr[i]; let d = p - v.xy;
    if (max(abs(d.x), abs(d.y)) > v.z * 2.5) { continue; }
    let an = f32(i) * 2.4; let ax = vec2f(cos(an), sin(an));
    let e = vec2f(dot(d, ax) * 0.8, dot(d, vec2f(-ax.y, ax.x)) * 1.25);
    fr = max(fr, saturate(1.0 - length(e) / (v.z * 2.0)));
  }
  var scr = 0.0;
  for (var i = 0; i < wx_scr_N; i++) {
    let v = wx_scr[i]; let t = v.x - x;
    if (t < 0.0 || t > v.z || abs(p.y - v.y) > 0.4) { continue; }
    let n = wx_vn(vec2f(t * 0.8 + f32(i) * 3.0, p.y * 16.0), 61u);
    scr = max(scr, (1.0 - wx_ss(0.1, 0.28, abs(p.y - v.y) + (n - 0.5) * 0.12)) * wx_ss(0.0, 0.5, t) * (1.0 - wx_ss(v.z * 0.45, v.z, t + n)) * v.w * (0.45 + 0.75 * n));
  }
  return vec4f(saturate(rust * inside * ${f(c.rust ?? 1)}), saturate(sm * inside * ${f(c.smear ?? 1)}), fr, saturate(scr));
}`
  );
}
/*                                                                                   */
const DETAIL =
  NOISE +
  /* wgsl */ `
fn wx_tv(p: vec2f, n: vec2f, s: u32) -> f32 {
  let i = floor(p); let q = fract(p); let u = q * q * (3.0 - 2.0 * q);
  let a = vec2i(i - n * floor(i / n)); let c = vec2i((i + 1.0) - n * floor((i + 1.0) / n));
  return mix(mix(wx_hh(a, s), wx_hh(vec2i(c.x, a.y), s), u.x), mix(wx_hh(vec2i(a.x, c.y), s), wx_hh(c, s), u.x), u.y);
}
fn wx_lines(uv: vec2f, rows: f32, cols: f32, dens: f32, s: u32) -> f32 {
  let g = uv * vec2f(cols, rows); let row = floor(g.y);
  let sh = wx_hh(vec2i(i32(row), 0), s);
  let gx = g.x + sh; let col = floor(gx); let id = vec2i(i32(col - cols * floor(col / cols)), i32(row));
  let h = vec4f(wx_hh(id, s + 1u), wx_hh(id, s + 2u), wx_hh(id, s + 3u), wx_hh(id, s + 4u));
  if (h.x > dens) { return 0.0; }
  let L = 0.3 + 0.7 * h.y; let t = (fract(gx) - (1.0 - L) * h.z) / L;
  if (t < 0.0 || t > 1.0) { return 0.0; }
  let cy = 0.5 + (h.w - 0.5) * 0.4 + (h.z - 0.5) * 0.5 * (t - 0.5);
  let d = abs(fract(g.y) - cy);
  let taper = sin(3.14159 * t);
  return (1.0 - wx_ss(0.05, 0.12 + 0.2 * taper * h.w, d)) * sqrt(taper) * (0.4 + 0.6 * h.z);
}
fn bake(uv: vec2f, px: vec2f, layer: u32) -> vec4f {
  let wob = (wx_tv(uv * vec2f(4.0, 8.0), vec2f(4.0, 8.0), 1u) - 0.5) * 0.02;
  let q = uv + vec2f(0.0, wob);
  let fine = 0.5 * wx_tv(q * vec2f(6.0, 96.0), vec2f(6.0, 96.0), 2u) + 0.3 * wx_tv(q * vec2f(12.0, 192.0), vec2f(12.0, 192.0), 3u) + 0.2 * wx_tv(q * vec2f(3.0, 48.0), vec2f(3.0, 48.0), 4u);
  let broad = 0.6 * wx_tv(q * vec2f(3.0, 16.0), vec2f(3.0, 16.0), 5u) + 0.4 * wx_tv(q * vec2f(6.0, 40.0), vec2f(6.0, 40.0), 6u);
  let sc = max(wx_lines(uv, 64.0, 3.0, 0.55, 10u), 0.7 * wx_lines(uv + vec2f(0.37, 0.11) - floor(uv + vec2f(0.37, 0.11)), 96.0, 5.0, 0.4, 20u));
  let gr = 0.5 * wx_tv(uv * 16.0, vec2f(16.0), 30u) + 0.3 * wx_tv(uv * 48.0, vec2f(48.0), 31u) + 0.2 * wx_tv(uv * 128.0, vec2f(128.0), 32u);
  return vec4f(saturate((fine - 0.5) * 1.6 + 0.5), saturate((broad - 0.5) * 1.5 + 0.5), sc, saturate((gr - 0.5) * 1.5 + 0.5));
}`;
export const SIZE = [2048, 1024];
export function maps(L) {
  const [W, H] = SIZE;
  const detail = {
    width: 512,
    height: 512,
    format: 'rgba8',
    wrap: 'repeat',
    fallback: [0.5, 0.5, 0, 0.5],
    bake: DETAIL,
  };
  if (L.w1 <= 0)
    return {
      steel: { width: 1024, height: 512, format: 'rgba8', wrap: 'clamp', fallback: [0, 0.5, 0, 0], bake: steelBake(L) },
      detail,
    };
  return {
    steel: { width: W, height: H, format: 'rgba8', wrap: 'clamp', fallback: [0, 0.5, 0, 0], bake: steelBake(L) },
    shield: { width: W, height: H, format: 'rgba8', wrap: 'clamp', fallback: [0, 0, 0, 0], bake: shieldBake(L) },
    detail,
  };
}
/*                                                                                                         */
export function describe(L) {
  const { pr, R } = L,
    D = Math.PI / 180;
  const thOf = (b) => (((pr.centre - b / R / D) % 360) + 360) % 360;
  const P = (x, b) => {
    const th = thOf(b),
      lee = pr.centre + 180;
    return { x, th, h: [x, (((((th - lee + 180) % 360) + 360) % 360) - 180) * D * R], belly: b };
  };
  const path = (s, n = 8) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      return {
        ...P(s.x - t * s.run, Math.sign(s.b) * (Math.abs(s.b) + s.k * (0.6 * t + 0.4 * t * t))),
        halfWidth: 0.1 + s.wid * t * s.run * (1 + 0.6 * Math.exp((-t * s.run) / 3)),
      };
    });
  const trail = (s) => {
    let x = s.x,
      b = Math.abs(s.b);
    for (let i = 0; i < 400 && s.x - x < s.run; i++) [x, b] = L.F.trace(x, b, s.k, 0.1);
    return P(x, Math.sign(s.b) * b);
  };
  return {
    wear: L.wear,
    lost: [],
    replaced: L.fresh.map(([x, b, r], i) => ({
      ...P(x, b),
      r,
      angle: i * 2.4,
      stretch: [1.25, 0.8],
      cause: i < L.streaks.length ? 'lost tile' : 'repair',
    })),
    chips: L.chips.map(([x, b, r]) => ({ ...P(x, b), r })),
    streaks: L.streaks.map((s) => ({ ...P(s.x, s.b), length: s.run, strength: s.gain, path: path(s) })),
    /*
     */
    plumes: L.plumes.map((s) => {
      const at2 = (t) => {
        const x = s.x - t * s.run;
        return P(x, s.sd * Math.min(L.C, L.openB(x, s.sd) + 0.4 * s.reach));
      };
      return {
        ...P(s.x, s.b),
        width: s.wid,
        length: s.run,
        heat: s.peak,
        end: at2(1),
        path: [0, 0.25, 0.5, 0.75, 1].map(at2),
      };
    }),
    spots: L.spots.map(([x, b, len, g]) => {
      const [xe, be] = L.F.trace(x, Math.abs(b), 0.8, len);
      return { ...P(x, b), length: len, strength: g, end: P(xe, Math.sign(b) * be) };
    }),
    smears: L.smears.map((s) => ({ ...P(s.x, s.b), width: s.wid, strength: s.g, end: trail(s) })),
    scrapes: L.scrapes.map(([x, b, len, g]) => ({ ...P(x, b), length: len, width: 0.5, strength: g })),
    /*                                                                      */
    replacedAt(x, th) {
      const b = -(((((th - pr.centre + 180) % 360) + 360) % 360) - 180) * D * R;
      let m = 0;
      L.fresh.forEach(([fx, fb, r], i) => {
        const dx = x - fx,
          dy = b - fb,
          c = Math.cos(i * 2.4),
          s = Math.sin(i * 2.4);
        m = Math.max(m, clamp(1 - Math.hypot((dx * c + dy * s) * 0.8, (-dx * s + dy * c) * 1.25) / (r * 2), 0, 1));
      });
      return m;
    },
  };
}
