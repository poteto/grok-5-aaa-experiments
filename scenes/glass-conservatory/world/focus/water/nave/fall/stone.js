import { wrap } from '../../../surfaces/kit.js';
import { NAVE_SPILLS, NAVE_SPOUT, NAVE_FRAME, naveRimR } from '../flow.js';
const f = (v) => (+v).toFixed(4),
  v2 = (a) => `vec2f(${f(a[0])}, ${f(a[1])})`;
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function cutRim(g) {
  const P = g.position,
    F = NAVE_FRAME,
    wy = F.c[1];
  let n = 0;
  const [m, sh] = [NAVE_SPILLS[0], NAVE_SPILLS[NAVE_SPILLS.length - 1]];
  const a0 = m.angle - m.width / 2 / m.r,
    a1 = sh.angle + (sh.width * 0.3) / sh.r;
  const NB = 80,
    A0 = a0 - 0.12,
    A1 = a1 + 0.12,
    crest = new Float32Array(NB).fill(-1),
    hit = [];
  for (let i = 0; i < P.length; i += 3) {
    const y = P[i + 1];
    if (y < wy - 0.06 || y > wy + 0.06) continue;
    const [x, z] = F.l(P[i], P[i + 2]);
    if (z < 0.2) continue;
    const a = Math.atan2(x, z);
    if (a < A0 || a >= A1) continue;
    const r = Math.hypot(x, z),
      R = naveRimR(a);
    if (r < R - 0.02 || r > R + 0.13) continue;
    const b = Math.floor(((a - A0) / (A1 - A0)) * NB);
    crest[b] = Math.max(crest[b], y);
    hit.push(i, a, r - R, b);
  }
  for (let j = 0; j < hit.length; j += 4) {
    const i = hit[j],
      a = hit[j + 1],
      dr = hit[j + 2],
      b = hit[j + 3],
      y = P[i + 1];
    let hi = crest[b];
    for (let k = -2; k <= 2; k++) hi = Math.max(hi, crest[Math.min(NB - 1, Math.max(0, b + k))]);
    const d = Math.max(a0 - a, a - a1) * m.r,
      w = 1 - ss(-0.01, 0.04, d);
    if (w <= 0) continue;
    const dep = m.depth + (sh.depth - m.depth) * ss(m.angle, sh.angle, a);
    const top = wy - dep - 0.004,
      lo = wy - 0.06;
    if (hi - lo < 0.01) continue;
    const yy = lo + ((y - lo) * (top - lo)) / (hi - lo) - 0.004 * ss(0.04, 0.09, dr) * ss(lo, top, y);
    P[i + 1] = y + (yy - y) * w;
    n++;
  }
  return n;
}

export function fillRim(g) {
  const P = g.position,
    F = NAVE_FRAME;
  for (let i = 0; i < P.length; i += 3) {
    const [x, z] = F.l(P[i], P[i + 2]);
    if (z < 0.2) continue;
    const a = Math.atan2(x, z),
      r = Math.hypot(x, z),
      R = naveRimR(a);
    if (r < R - 0.01) continue;
    let k = 0;
    for (const s of NAVE_SPILLS) k = Math.max(k, 1 - ss(-0.03, 0.01, Math.abs(a - s.angle) * (R + 0.05) - s.width / 2));
    if (k <= 0) continue;
    const rr = r + (Math.max(r, R + 0.075) - r) * k,
      w = F.w(Math.sin(a) * rr, P[i + 1], Math.cos(a) * rr);
    P[i] = w[0];
    P[i + 2] = w[2];
    P[i + 1] -= 0.004 * k;
  }
}

export function wetStone(m, K, rock) {
  const F = NAVE_FRAME;
  const fans = NAVE_SPILLS.map((s) => {
    const [x, z] = F.l(s.to[0], s.to[2]);
    return `  { let da = (ang - ${f(s.angle)}) * 0.8; let hw = ${f(s.width / 2)}; let fl = ${f(Math.sqrt(s.flow))};
    let spread = hw + 0.03 + drop * ${f(0.25 + 0.3 * Math.sqrt(s.flow))};
    let e = abs(da + st * 0.12) - spread;
    wet = max(wet, (1.0 - smoothstep(-0.02, 0.16, e)) * (0.75 + 0.25 * fl) * below);
    run = max(run, (1.0 - smoothstep(-0.04, 0.05, abs(da + st * 0.06) - hw * 0.9)) * below);
    let dl = length(rel - ${v2([x, z])});
    wet = max(wet, (1.0 - smoothstep(0.1, ${f(0.35 + 0.4 * s.flow)}, dl + st * 0.3)) * (1.0 - smoothstep(0.1, ${f(0.3 + 0.4 * s.flow)}, hgt + st * 0.3)) * fl); }`;
  }).join('\n');
  const help =
    K.wgsl +
    /* wgsl */ `
fn wtrNaveWet(wp: vec3f) -> vec2f {
  let rel0 = wp.xz - ${v2([F.c[0], F.c[2]])};
  if (dot(rel0, rel0) > 4.0 || wp.y > ${f(NAVE_SPOUT.from[1] + 0.1)}) { return vec2f(0.0); }
  let rel = vec2f(dot(rel0, ${v2(F.ex)}), dot(rel0, ${v2(F.ef)}));
  let ang = atan2(rel.x, max(rel.y, 0.05)); let drop = max(${f(F.c[1])} - wp.y, 0.0); let hgt = wp.y - ${f(F.water)};
  let su = select(ang * 0.8, rel.x, rel.y < 0.15);
  let s1 = tnoise4(vec2f(su * 2.2, wp.y * 0.25 + 0.3)) - 0.5; let s2 = tnoise4(vec2f(su * 7.0 + 0.7, wp.y * 0.7)) - 0.5;
  let st = s1.x * 1.2 + s2.y * 0.7;
  let below = (1.0 - smoothstep(${f(F.c[1] + 0.01)}, ${f(F.c[1] + 0.06)}, wp.y)) * smoothstep(-0.3, 0.0, rel.y);
  var wet = 0.0; var run = 0.0;
  ${fans}
  let ds = ${f(NAVE_SPOUT.from[1])} - wp.y;
  let cone = (1.0 - smoothstep(0.05 + ds * 0.3, 0.2 + ds * 0.5, abs(rel.x + st * 0.2))) * smoothstep(0.0, 0.15, ds) * step(${f(F.c[1] - 0.02)}, wp.y) * (1.0 - smoothstep(0.2, 0.4, rel.y));
  wet = max(wet, cone * 0.9); run = max(run, cone * smoothstep(0.0, 0.3, st));
  return saturate(vec2f(wet + st * 0.5 * step(0.01, wet), run * (0.6 + st)));
}
`;
  const body = `  let wtrK = saturate(srfNaveFallK());
if (wtrK > 0.0) { let ww = wtrNaveWet(si.wp) * wtrK;
  if (ww.x > 0.0) {
    let dk = wetAlbedo(s.albedo, 0.8) * vec3f(0.78, 0.8, 0.72);
    s.albedo = mix(s.albedo, dk * mix(1.0, 0.75, ww.y), ww.x * ${rock ? '0.8' : '0.9'});
    s.roughness = mix(s.roughness, min(s.roughness, 0.32), ww.y * 0.8);
  } }`;
  return wrap(m, body, help, 'wtrNave');
}
