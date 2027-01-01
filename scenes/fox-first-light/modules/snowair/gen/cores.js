import { SHOTS } from '../../../world/layout.js';
export const BURST = { k: 1, shade: 1, veil: 2.2, core: 3, gap: 0.85, info: null };

const CORES = [
  [0.1, 1.0, 1.0, 1.5],
  [-0.6, 0.95, 1.05, 1.3],
  [0.55, 0.85, 0.8, 0.8],
  [-1.2, 0.8, 0.95, 0.9],
  [-0.25, 0.7, 1.15, 0.8],
];

export function shapeBurst(api) {
  BURST.info = null;
  const { emits, tImp, imp, world, rng, seed, H } = api;
  if (api.P.cores === false || api.P.cores === 0 || !imp || !(tImp < 1e8)) return;
  const pos = imp.position || imp.pos || [imp.x, imp.y, imp.z];
  if (!pos || !Number.isFinite(pos[0])) return;
  const L = emits.filter(
    (e) =>
      !e.coat &&
      e[3] > tImp - 0.1 &&
      e[3] < tImp + 0.4 &&
      Math.hypot(e[0] - pos[0], e[2] - pos[2]) < 1.2 &&
      (e[13] || 0) <= 4 &&
      e[13] !== 2,
  );
  if (L.length < 20) return;
  const R = rng(seed * 7717 + 11),
    g = (s) => Math.max(-2.3, Math.min(2.3, R.gauss())) * s;
  let mx = 0,
    mz = 0,
    cx = 0,
    cz = 0,
    t0 = 1e9,
    pw = 0,
    am = 0,
    fl = 0,
    sp = 0,
    up = 0;
  for (const e of L) {
    mx += e[4];
    mz += e[6];
    cx += e[0];
    cz += e[2];
    t0 = Math.min(t0, e[3]);
    pw += e[11];
    am += e[10];
    fl += e[12];
    sp += Math.hypot(e[4], e[6]);
    up += e[5];
  }
  const n = L.length;
  cx /= n;
  cz /= n;
  fl /= n;
  sp /= n;
  up /= n;
  const iv = imp.velocity || imp.vel;
  let head = Math.atan2(mz, mx);
  if (iv && Math.hypot(iv[0], iv[2]) > 0.3) head = Math.atan2(iv[2], iv[0]);
  const C = CORES.map(([a, r, h, w]) => ({
    a: head + a + g(0.08),
    r: r * (0.92 + 0.16 * R()),
    h: h * (0.92 + 0.16 * R()),
    w,
    d: R() * 0.03,
  }));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const meanW = C.reduce((s, c) => s + c.w, 0) / C.length;
  let cut = tImp + 0.85;
  try {
    const s = (SHOTS || []).find((q) => tImp + 0.1 >= q.t0 && tImp + 0.1 < q.t1);
    if (s && s.t1 > tImp + 0.4 && s.t1 < tImp + 3) cut = s.t1;
  } catch {}
  const end = Math.min(cut - 0.04, tImp + 1.0);
  let am2 = 0;
  for (const e of L) {
    const hs = Math.hypot(e[4], e[6]);
    if (hs < 0.05) continue;
    const a = Math.atan2(e[6], e[4]);
    let best = C[0],
      bd = 1e9;
    for (const c of C) {
      const d = Math.abs(wrap(a - c.a)) / (0.6 + 0.4 * c.w);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    const loose = R() < 0.18;
    const pull = loose ? 0.2 : 0.78;
    const na = a + wrap(best.a - a) * pull + g(0.05);
    const s2 = hs * (1 + (best.r - 0.85) * 0.6 * pull);
    e[4] = Math.cos(na) * s2;
    e[6] = Math.sin(na) * s2;
    e[5] *= 1 + (best.h - 0.88) * 0.8 * pull;
    e[7] *= loose ? 1.1 : 0.65;
    e[10] *= loose ? 0.45 : 0.5 + (0.6 * best.w) / meanW;
    e[11] *= loose ? 0.3 : 0.4 + (0.8 * best.w) / meanW;
    am2 += e[10];
  }
  const fix = Math.min(1.6, am / Math.max(am2, 1e-3));
  for (const e of L) e[10] = Math.min(1, e[10] * fix);
  const out = [];
  const S = Math.max(0.8, Math.min(1.8, sp)),
    U = Math.max(1.0, Math.min(2.2, up));
  const tot = C.reduce((s, c) => s + c.w, 0);
  for (const c of C) {
    const ca = Math.cos(c.a),
      sa = Math.sin(c.a);
    for (let i = 0; i < 9; i++) {
      const f = 0.55 + 0.5 * (i / 8),
        a = c.a + g(0.07),
        r0 = 0.12;
      const x = cx + ca * r0 + g(0.015),
        z = cz + sa * r0 + g(0.015),
        y = Math.max(fl, H(x, z)) + 0.08;
      const e = [
        x,
        y,
        z,
        t0 + 0.01 + c.d + R() * 0.05,
        Math.cos(a) * S * 1.5 * c.r * f,
        U * 1.15 * c.h * (0.6 + 0.5 * f),
        Math.sin(a) * S * 1.5 * c.r * f,
        0.08,
        0.03,
        0.25,
        0.0,
        ((6 * c.w) / tot) * (0.6 + 0.8 * f) * 1.6,
        fl,
        5,
      ];
      e.ownGen = 'cores';
      out.push(e);
    }
    for (let i = 0; i < 7; i++) {
      const a = c.a + g(0.3),
        d = 0.25 + 0.4 * R() * c.r;
      const x = cx + Math.cos(a) * d,
        z = cz + Math.sin(a) * d,
        y = Math.max(fl, H(x, z)) + 0.08 + 0.2 * R() * c.h;
      const e = [
        x,
        y,
        z,
        t0 + 0.12 + R() * 0.14,
        Math.cos(a) * 0.5 * c.r,
        0.25 + 0.2 * R(),
        Math.sin(a) * 0.5 * c.r,
        0.1,
        0.05,
        0.3,
        0.5,
        3 * (0.5 + (c.w / tot) * 3) * (0.5 + R()),
        fl,
        6,
      ];
      e.ownGen = 'cores';
      out.push(e);
    }
  }
  for (const e of out) emits.push(e);
  BURST.info = {
    t0,
    ti: tImp,
    hd: [Math.cos(head), Math.sin(head)],
    end,
    c: [pos[0], H(pos[0], pos[2]), pos[2]],
    n,
    pw: +pw.toFixed(1),
    am: +am.toFixed(1),
    sp: +sp.toFixed(2),
    up: +up.toFixed(2),
  };
  api.stat.cores = `${n} pw${pw.toFixed(1)} am${am.toFixed(0)} sp${sp.toFixed(2)} up${up.toFixed(2)} end${(end - tImp).toFixed(2)}`;
}

export const LOBES_WGSL = /* wgsl */ `
fn bsLobe(p: vec3f, c: vec3f, age: f32, hd: vec2f) -> vec2f {
  // fixed across the view of the shot that sees the burst: the hunt's at impact, then the catch's after the cut
  let R = select(vec3f(0.9314, 0.0, -0.364), vec3f(0.9892, 0.0, 0.1468), age > 0.25);
  let d = p - c;
  let g = 0.35 + 0.65 * (1.0 - exp(-max(age, 0.0) * 8.0));
  let sg = select(1.0, -1.0, dot(hd, R.xz) < 0.0);
  var q = vec2f(dot(d, R) * sg, d.y - 0.03) / g;
  q += (vec2f(vnoise(q * 7.0 + 3.1), vnoise(q * 7.0 + 17.3)) - 0.5) * 0.12 + (vec2f(vnoise(q * 23.0 + 1.1), vnoise(q * 23.0 + 9.3)) - 0.5) * 0.05;
  let L = normalize(vec2f(dot(frame.sunDir.xyz, R) * sg, 0.75));
  var best = 1e3; var n = vec2f(0.0, 1.0);
  for (var i = 0; i < 6; i++) {
    var o = vec4f(0.0);
    switch i {
      case 0: { o = vec4f(0.27, 0.22, 0.11, 0.13); }
      case 1: { o = vec4f(0.56, 0.27, 0.13, 0.11); }
      case 2: { o = vec4f(0.82, 0.13, 0.15, 0.10); }
      case 3: { o = vec4f(0.47, 0.06, 0.12, 0.06); }
      case 4: { o = vec4f(-0.30, 0.14, 0.12, 0.10); }
      default: { o = vec4f(0.10, 0.36, 0.10, 0.08); }
    }
    var e = (q - o.xy) / o.zw; e.x -= e.y * 0.5 * sign(o.x); let r = length(e);
    if (r < best) { best = r; n = e; }
  }
  // snow right at the entry stays, so the fox still sits in it
  let root = 1.0 - smoothstep(0.6, 1.3, length((q - vec2f(0.05, 0.02)) / vec2f(0.32, 0.09)));
  let keep = max(1.0 - smoothstep(0.6, 1.2, best), root * 0.8);
  let side = saturate(0.7 + 0.6 * dot(n, L) + 0.5 * (vnoise(q * 14.0 + 5.0) - 0.5));
  return vec2f(keep, side);
}
`;
