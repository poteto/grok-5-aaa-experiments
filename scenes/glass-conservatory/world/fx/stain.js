import * as plan from '../layout.js';
const f = (v) => v.toFixed(4),
  v3 = (p) => `vec3f(${p.map(f).join(', ')})`;
const MARK = 'wet = clamp(wet + (A.r - 0.5) * 0.5 * smoothstep(0.0, 0.3, wet), 0.0, 1.0);';

export function stainStone(M, o = {}) {
  const P = plan.FONT_PTS,
    D = plan.FONT?.dir,
    m = M.stone;
  if (!P?.spout || !P.bowl || !P.lip || !D || !m?.wgsl?.includes(MARK)) return false;
  const k = f(o.strength ?? 1),
    wrap = f(o.wrap ?? 0.35);
  const code = /* wgsl */ `{
  let fc = ${v3(P.bowl)}; let fs = ${v3(P.spout)}; let fl = ${v3(P.lip)}; let fw = vec2f(${f(D[0])}, ${f(D[1])}); let fsd = vec2f(-fw.y, fw.x);
  let rel = wp.xz - fc.xz; let rr = length(rel);
  if (rr < 1.7 && wp.y < fs.y + 0.5) {
    let u = dot(rel, fsd); let fwd = dot(rel, fw);
    let front = smoothstep(-0.9, -0.3, fwd);
    let ang = atan2(u, fwd) * ${f(P.bowlR)};
    let su = select(ang, u, fwd < 0.12);
    let s1 = nz4(vec2f(su * 1.6, wp.y * 0.16 + 0.3)); let s2 = nz4(vec2f(su * 5.0 + 0.7, wp.y * 0.5));
    let st = (s1.r - 0.5) * 0.8 + (s2.g - 0.5) * 0.5;
    let dy = fs.y - wp.y; let du = abs(u - dot(fs.xz - fc.xz, fsd) + 0.04);
    let above = step(fc.y - 0.04, wp.y) * (1.0 - smoothstep(0.1, 0.45, fwd));
    let cone = (1.0 - smoothstep(0.06 + dy * 0.45, 0.3 + dy * 0.7, du + st * 0.35)) * smoothstep(-0.12, 0.1, dy + st * 0.2) * (1.0 - smoothstep(0.3, 0.5, du + st * 0.2)) * above;
    let core = (1.0 - smoothstep(0.03, 0.14 + dy * 0.25, du + st * 0.2)) * smoothstep(0.0, 0.08, dy) * above;
    let dl = length(wp.xz - fl.xz);
    let rim = smoothstep(fc.y - 0.7, fc.y - 0.2, wp.y + st * 0.3) * (1.0 - smoothstep(fc.y + 0.08, fc.y + 0.16, wp.y)) * smoothstep(0.0, 0.2, fwd);
    let spill = rim * (1.0 - smoothstep(0.12, 0.6, dl + st * 0.4));
    let seeps = rim * smoothstep(0.05, 0.35, st + 0.25 * (A.g - 0.5)) * ${wrap} * 2.0;
    let climb = (1.0 - smoothstep(0.15 + 0.3 * st + 0.4 * (1.0 - smoothstep(0.2, 1.2, dl)), 0.75 + 0.4 * st, wp.y - ${f(P.poolHit[1])})) * front * (1.0 - smoothstep(1.1, 1.6, rr));
    let damp = saturate(max(max(cone * 0.8, spill), max(seeps, climb * 0.85))) * ${k};
    let run = saturate(max(core, spill * smoothstep(0.1, 0.3, st + 0.25 * spill))) * ${k};
    let halo = saturate((1.0 - smoothstep(0.2 + dy * 0.6, 0.4 + dy * 0.8, du + st * 0.5)) * (1.0 - smoothstep(0.3, 0.55, du + st * 0.2)) * smoothstep(-0.2, 0.15, dy) * above + rim * 0.35) * (1.0 - damp * 0.7) * ${k};
    let la = max(luma(alb), 0.05);
    alb = mix(alb, alb * vec3f(1.05, 0.86, 0.62), halo * (0.55 + 0.45 * s2.r));
    let gc = mix(vec3f(1.05, 0.92, 0.6), vec3f(0.88, 1.05, 0.52), saturate(s1.g * 0.9 + B.g * 0.6 - 0.25));
    let cover = smoothstep(0.15, 0.75, damp * 1.05 + 1.0 * (B.r - 0.5) + 0.8 * st + 0.6 * (0.6 - Q.c)) * smoothstep(0.0, 0.3, damp);
    alb = mix(alb, gc * la, cover * 0.9);
    alb *= 1.0 - 0.45 * saturate(run + damp * smoothstep(0.15, 0.4, st));
    wet = max(wet, run);
    por = mix(por, 0.1, cover);
  }
}
`;
  M.stone = { ...m, wgsl: m.wgsl.replace(MARK, code + MARK) };
  return true;
}
