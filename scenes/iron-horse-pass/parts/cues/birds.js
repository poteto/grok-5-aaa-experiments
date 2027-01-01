import { rng, mix, sm, sub, norm, cross } from './site.js';
import { group, sbuf, COMMON } from './gpu.js';
function model() {
  const V = [];
  const tri = (a, b, c, up) => {
    let n = norm(cross(sub(b.p, a.p), sub(c.p, a.p)));
    if (up && n[1] < 0) n = n.map((v) => -v);
    for (const v of [a, b, c]) V.push(...v.p, v.k || 0, ...n, v.s || 0, ...v.c, v.w || 0);
  };
  const quad = (a, b, c, d, up) => {
    tri(a, b, c, up);
    tri(a, c, d, up);
  };
  const DARK = [0.04, 0.028, 0.02],
    GOLD = [0.2, 0.13, 0.065],
    BILL = [0.12, 0.1, 0.06],
    W_ = [1, 1, 1];
  const B = [
    [0.52, 0.01, 0.0],
    [0.46, 0.045, 0.02],
    [0.38, 0.065, 0.03],
    [0.26, 0.08, 0.02],
    [0.1, 0.12, 0.0],
    [-0.08, 0.11, -0.01],
    [-0.22, 0.07, 0.0],
    [-0.28, 0.03, 0.0],
  ];
  const R = 8,
    ring = (i, j) => {
      const [z, r, y] = B[i],
        a = (j / R) * Math.PI * 2;
      return {
        p: [Math.cos(a) * r, y + Math.sin(a) * r * 0.9, z],
        c: i === 0 ? BILL : i <= 3 && Math.sin(a) > 0.1 ? GOLD : DARK,
      };
    };
  for (let i = 0; i < B.length - 1; i++)
    for (let j = 0; j < R; j++) quad(ring(i, j), ring(i + 1, j), ring(i + 1, j + 1), ring(i, j + 1));
  const T = 10,
    tv = (j, e) => {
      const a = (j / T - 0.5) * 1.5,
        r = e ? (0.42 - 0.08 * Math.abs(a)) * e : 0.06;
      return { p: [Math.sin(a) * r, -0.01 * e, -0.16 - Math.cos(a) * r], c: W_, k: 2, w: e, s: j / T };
    };
  for (let j = 0; j < T; j++) {
    quad(tv(j, 0), tv(j, 0.96), tv(j + 1, 0.96), tv(j + 1, 0), 1);
    tri(tv(j, 0.96), tv(j + 0.5, 1.01), tv(j + 1, 0.96), 1);
  }
  const Wg = [
    [0.06, 0.16, -0.2],
    [0.14, 0.2, -0.24],
    [0.24, 0.23, -0.31],
    [0.36, 0.25, -0.34],
    [0.48, 0.27, -0.32],
    [0.58, 0.27, -0.28],
    [0.68, 0.23, -0.25],
    [0.76, 0.18, -0.21],
    [0.82, 0.1, -0.15],
  ];
  for (const sg of [1, -1]) {
    const wv = (i, w) => {
      const [s, l, t] = Wg[i];
      return { p: [sg * s, 0.03 + 0.04 * Math.sin(w * Math.PI) * (1 - s * 0.7), mix(l, t, w)], c: W_, k: 1, s, w };
    };
    for (let i = 0; i < Wg.length - 1; i++)
      for (const [a, b] of [
        [0, 0.35],
        [0.35, 0.7],
        [0.7, 1],
      ])
        quad(wv(i, a), wv(i + 1, a), wv(i + 1, b), wv(i, b), 1);
    for (let f = 0; f < 5; f++) {
      const w = 0.1 + f * 0.2,
        z0 = mix(0.15, -0.19, w),
        L = [0.3, 0.35, 0.35, 0.31, 0.25][f],
        ang = 0.22 - f * 0.22;
      const fv = (e, o) => {
        const hw = e < 0.3 ? 0.05 : 0.042 * (1 - 0.55 * e * e),
          x = 0.74 + Math.cos(ang) * L * e;
        return {
          p: [
            sg * (x - Math.sin(ang) * o * hw),
            0.03 + (0.09 - f * 0.012) * e * e,
            z0 + Math.sin(ang) * L * e + Math.cos(ang) * o * hw,
          ],
          c: W_,
          k: 3,
          s: x,
          w: e,
        };
      };
      for (const [a, b] of [
        [0, 0.35],
        [0.35, 0.7],
        [0.7, 1],
      ])
        quad(fv(a, 1), fv(b, 1), fv(b, -1), fv(a, -1), 1);
    }
  }
  return new Float32Array(V);
}
const CODE = `
${COMMON}
@group(1) @binding(0) var<storage, read> BV: array<vec4f>;
// per bird: 4 vec4 now (pos+scale, right+flap, up+phase, fwd+flex), 4 before
@group(1) @binding(1) var<storage, read> BI: array<vec4f>;
fn bPose(o: u32, a: vec4f, b: vec4f, c: vec4f) -> vec3f {
  let P = BI[o]; let X = BI[o + 1u]; let Y = BI[o + 2u]; let Z = BI[o + 3u];
  var p = a.xyz; let s = b.w;
  if (a.w > 0.5 && a.w != 2.0) {
    let sg = sign(p.x);
    // dihedral, turbulence flex and wingbeat with the hand lagging the arm
    let beat = sin(Y.w); let lag = sin(Y.w - 1.1);
    let arm = 0.10 + Z.w + X.w * 0.55 * beat;
    let hand = 0.10 + Z.w * 1.5 + X.w * 0.6 * lag;
    let s1 = min(s, 0.5); let s2 = max(s - 0.5, 0.0);
    let fold = X.w * saturate(-cos(Y.w)) * 0.25;
    let x = s1 * cos(arm) + s2 * cos(arm + hand) * (1.0 - fold);
    let y = s1 * sin(arm) + s2 * sin(arm + hand);
    p = vec3f(sg * x, p.y + y, p.z - s2 * fold * 0.8);
  }
  return P.xyz + (X.xyz * p.x + Y.xyz * p.y + Z.xyz * p.z) * P.w;
}
struct VO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) pw: vec3f, @location(2) c: vec3f, @location(3) n: vec3f, @location(4) l: vec4f, @location(5) m: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let a = BV[vi * 3u]; let b = BV[vi * 3u + 1u]; let c = BV[vi * 3u + 2u]; let o = ii * 8u;
  let w = bPose(o, a, b, c); let pw = bPose(o + 4u, a, b, c);
  let n = BI[o + 1u].xyz * b.x + BI[o + 2u].xyz * b.y + BI[o + 3u].xyz * b.z;
  let ctr = BI[o].xyz;
  var r: VO; r.pos = frame.viewProj * vec4f(w, 1.0); r.w = w; r.pw = pw; r.c = c.rgb; r.n = n;
  r.l = vec4f(ambientAvg(ctr), sunVisVolume(ctr)); r.m = vec4f(a.w, c.w, b.w, cqPx(r.pos.w) / max(BI[o].w, 0.01));
  return r;
}
// Plumage of a young golden eagle. Below: dark coverts in front, greyer flight feathers behind, a white flash
// at the base of the primaries and a dark trailing band. Above: a pale bar of sun-bleached coverts across the arm.
// The tail is white at the base with a dark tip, where pigment stiffens the feather against wear.
fn bPlume(k: f32, w: f32, s: f32, top: bool, px: f32) -> vec4f {
  let dk = vec3f(0.035, 0.025, 0.018); let br = vec3f(0.11, 0.075, 0.05); let gr = vec3f(0.14, 0.125, 0.11); let wh = vec3f(0.6, 0.58, 0.54); let buff = vec3f(0.26, 0.19, 0.12);
  let e = clamp(px * 1.2, 0.02, 0.2); let keep = cqLod(0.2, px);
  var c = dk; var thin = 0.0;
  if (k < 1.5) {
    let fl = smoothstep(0.42 - e, 0.42 + e, w); let band = smoothstep(0.8 - e, 0.8 + e, w);
    let fq = vec2f((s - 0.62) / 0.14, (w - 0.58) / 0.17); let flash = 1.0 - smoothstep(0.7 - e * 2.0, 1.0 + e * 2.0, length(fq));
    thin = fl;
    if (top) {
      let bar = 1.0 - smoothstep(0.08, 0.08 + e + 0.06, abs(w - (0.5 - 0.45 * s)));
      c = mix(mix(br, dk, fl), buff, bar * (1.0 - smoothstep(0.5, 0.62, s)));
      c = mix(c, wh * 0.8, flash * 0.8);
    } else { c = mix(mix(dk, mix(gr, dk, band), fl), wh, flash); }
  } else if (k < 2.5) {
    thin = 1.0;
    c = mix(mix(br, wh * 0.9, smoothstep(0.2, 0.4, w)), dk, smoothstep(0.6 - e, 0.66 + e, w));
  } else {
    thin = 1.0; c = mix(select(gr, br, top), dk, smoothstep(0.1, 0.45, w));
  }
  return vec4f(mix(mix(dk, br, 0.6), c, 0.35 + 0.65 * keep), thin);
}
@fragment fn fs(i: VO) -> GOut {
  let v = normalize(frame.camPos.xyz - i.w); var n = normalize(i.n); let top = dot(n, v) > 0.0; if (!top) { n = -n; }
  let nl = dot(n, frame.sunDir.xyz);
  let up = 0.8 + 0.35 * n.y;
  var alb = i.c; var thin = 0.0;
  if (i.m.x > 0.5) { let p = bPlume(i.m.x, i.m.y, i.m.z, top, i.m.w); alb = p.rgb; thin = p.a; }
  var col = alb * (i.l.rgb * up * 1.25 + frame.sunE.rgb * i.l.w * max(nl, 0.0) * 0.55);
  // light through the single layer of flight feathers
  col += alb * vec3f(1.2, 1.0, 0.85) * (frame.sunE.rgb * i.l.w * max(-nl, 0.0) * 0.3 + i.l.rgb * 0.45) * thin;
  col += frame.sunE.rgb * i.l.w * 0.01 * pow(1.0 - saturate(dot(n, v)), 3.0);
  return makeOut(col, i.w, i.pw);
}`;
export function makeBird(c, r, seed, o = {}) {
  const R = rng(seed),
    v = o.v || 11 + 3 * R(),
    dir = o.dir || (R() < 0.5 ? 1 : -1);
  const ph = o.ph ?? R() * 6.283,
    e0 = 0.75 + 0.25 * R(),
    e = o.round ? 1 : e0,
    rot = o.rot ?? R() * 3.14,
    k1 = R() * 6,
    k2 = R() * 6,
    k3 = R() * 6;
  const w = v / r,
    cr = Math.cos(rot),
    sr = Math.sin(rot),
    climb = o.climb ?? 0.4,
    t0 = o.t0 || 0;
  const dr = o.drift || [0, 0, 0];
  const at = (t) => {
    const a = ph + dir * w * (t - t0) + 0.12 * (Math.sin(t * 0.21 + k1) - Math.sin(t0 * 0.21 + k1));
    const rr = r * (1 + 0.12 * Math.sin(t * 0.17 + k2));
    const x = Math.cos(a) * rr,
      z = Math.sin(a) * rr * e;
    const y =
      c[1] + climb * (t - t0) + 2.5 * Math.sin(a + k3) + 0.5 * Math.sin(t * 0.9 + k1) + 0.25 * Math.sin(t * 1.7 + k2);
    const s = t - t0;
    return [c[0] + x * cr - z * sr + dr[0] * s, y + dr[1] * s, c[2] + x * sr + z * cr + dr[2] * s];
  };
  const per = 11 + 6 * R(),
    off0 = R() * per,
    off = o.flapAt !== undefined ? -o.flapAt : off0;
  return {
    at,
    size: o.size || 1,
    pose(t, out, i, scale) {
      const h = 0.25,
        p = at(t),
        a = at(t - h),
        b = at(t + h);
      const vel = sub(b, a).map((x) => x / (2 * h)),
        acc = [0, 1, 2].map((k) => (a[k] + b[k] - 2 * p[k]) / (h * h));
      const f = norm(vel);
      const roll = 0.06 * Math.sin(t * 1.3 + k1) + 0.04 * Math.sin(t * 2.9 + k3);
      let rt = norm(cross(f, [0, 1, 0]));
      const bk = o.bank || 1.1,
        lift = norm([acc[0] * bk + rt[0] * roll * 9.8, 9.8 + acc[1], acc[2] * bk + rt[2] * roll * 9.8]);
      rt = norm(cross(f, lift));
      const up = cross(rt, f);
      const q = (((t + off) % per) + per) % per,
        flap = o.flap === 0 ? 0 : sm(0, 0.4, q) * (1 - sm(1.6, 2.4, q));
      const flex = 0.05 * Math.sin(t * 2.3 + k2) + 0.03 * Math.sin(t * 4.1 + k1);
      out.set([p[0], p[1], p[2], scale * (o.size || 1), ...rt, flap, ...up, q * 2.6 * 6.283, ...f, flex], i);
    },
  };
}
export function makeBirds(ctx, birds, K) {
  if (!birds.length) return null;
  const M = model(),
    nv = M.length / 12,
    I = new Float32Array(birds.length * 32),
    vb = sbuf(ctx, M),
    ib = sbuf(ctx, I);
  let n = 0;
  const dr = ctx.addDrawable({
    label: 'cues.birds',
    code: CODE,
    ...group(ctx, [{ s: vb }, { s: ib }]),
    draw: (p) => {
      if (n) p.draw(nv, n);
    },
  });
  return {
    birds,
    update(t, fr) {
      n = 0;
      if (K.on > 0 && K.birds > 0)
        for (const b of birds) {
          if (b.show && !b.show(t)) continue;
          b.pose(t, I, n * 32, K.birdSize);
          b.pose(fr.prevT ?? t, I, n * 32 + 16, K.birdSize);
          n++;
        }
      if (dr && !dr.error) dr.hidden = !n;
      if (n) ctx.device.queue.writeBuffer(ib, 0, I, 0, n * 32);
    },
    dispose() {
      vb.destroy();
      ib.destroy();
    },
  };
}
