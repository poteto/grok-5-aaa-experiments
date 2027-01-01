export const SH_N = 384,
  SH_K = 120,
  SH_R = 6000;

export const VALE = { S: 3200, ahead: 1350 };
const L = Math.log(1 + SH_R / SH_K);
const f = (v) => (+v).toFixed(5);

export const MARK = 100,
  HEAD = 8;

const FAR_WGSL = /* wgsl */ `
fn flFarH(i: i32) -> vec2f { return textureLoad(keyMap, vec2i(i, ${3 * SH_N}), 0).xy; }
fn flFarOn() -> f32 { return select(0.0, 1.0, flP(92).x > 0.0 && flFarH(0).x == ${f(MARK)}); }
fn flFarKeep(v: f32, k: i32) -> f32 { if (v <= 0.0) { return v; } if (flFarOn() <= 0.0) { return v; } return v * flFarH(5 + k / 2)[k % 2]; }
fn flFarC0() -> vec3f { return vec3f(flFarH(1), flFarH(2).x); }
fn flFarC1() -> vec3f { return vec3f(flFarH(3), flFarH(4).x); }
fn flFarBark() -> f32 { return flFarH(2).y; }
fn flFarW(xz: vec2f) -> f32 { let w = FGW_EXPR; if (w <= 0.0) { return 0.0; } return w * flFarOn(); }
fn flFarAny(xz: vec2f) -> f32 { return FGA_EXPR; }
// The two sources ease from the near probes' weights at their edge to the far weights.
FGS_EXPR
// x sky, y bounced sun, averaged over all directions around a point above the ground
fn flFarE(xz: vec2f) -> vec2f {
  let q = sign(xz) * log(1.0 + abs(xz) / ${f(SH_K)}) / ${f(L)};
  return flTile(q * 0.5 * flExt(3), 3, 1.0).xy;
}
// Gain on what is seen in the valley: deeper shade stays cool, bounced light is only faintly warm.
fn flFarCarry(occ: f32, bo: f32) -> vec3f {
  let cool = mix(vec3f(1.0), vec3f(0.86, 0.98, 1.16), saturate((1.0 - occ) * 2.5));
  return max(occ * cool + bo * vec3f(1.15, 1.0, 0.86), vec3f(0.2));
}
fn flFarView() -> bool { return FGV_EXPR; }
// The valley's traced exchange, laid over the ground after the air: x occlusion, y bounce.
fn flFarVale(c: vec3f, p: vec3f) -> vec3f {
  let r = length(p.xz);
  if (r < 120.0 || r > 3400.0 || flFarOn() <= 0.0) { return c; }
  let a = flFarH(4).y; let fw = vec2f(cos(a), sin(a)); let rt = vec2f(-fw.y, fw.x);
  let uv = vec2f(dot(p.xz, rt), dot(p.xz, fw) - ${f(VALE.ahead)}) / ${f(VALE.S)} + 0.5;
  let e = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y));
  if (e <= 0.0) { return c; }
  let m = flTile((uv - 0.5) * flExt(3), 3, 0.0).xy;
  if (m.x == 0.0 && m.y == 0.0) { return c; }
  let K = flFarH(7);
  let w = smoothstep(0.0, 0.06, e) * smoothstep(120.0, 350.0, r) * (1.0 - flAlpW(p));
  return c * mix(vec3f(1.0), flFarCarry(max(1.0 + m.x * K.x, 0.35), m.y * K.y), w);
}
// What to hand the later pass so that c leaves it unchanged.
fn flFarPre(c: vec3f, snow: f32, d: f32) -> vec3f {
  let g = select(vec3f(1.0), mix(vec3f(1.0), mix(flP(97).rgb, flP(95).rgb, snow), 1.0 - smoothstep(250.0, 900.0, d)), flP(92).x > 0.0);
  return c / max(g * flP(29).rgb, vec3f(0.05));
}
// sky comes mostly from above, bounce mostly from below
fn flFarL(p: vec3f, n: vec3f) -> vec3f {
  let e = flFarE(p.xz);
  return flFarSky(p.xz, flFarC0()) * e.x * (1.0 + 0.6 * n.y) + flFarSun(p.xz, flFarC1()) * e.y * (1.0 - 0.5 * n.y);
}
fn flFarA(p: vec3f, n: vec3f) -> vec3f { return flFarPre(flFarL(p, n), 0.0, length(p - frame.camPos.xyz)); }
`;
const farWGSL = (near) =>
  FAR_WGSL.replace('FGW_EXPR', near ? '1.0 - giW(xz)' : 'smoothstep(70.0, 100.0, max(abs(xz.x), abs(xz.y)))')
    .replace('FGV_EXPR', near ? 'flP(91).w > 0.0' : 'false')
    .replace('FGA_EXPR', near ? 'max(giW(xz), flFarOn())' : 'flFarW(xz)')
    .replace(
      'FGS_EXPR',
      near
        ? `fn flFarEase(xz: vec2f) -> f32 { return smoothstep(0.0, 200.0, length(max(abs(xz - vec2f(-4.0, -32.0)) - 96.0, vec2f(0.0)))); }
fn flFarSky(xz: vec2f, c: vec3f) -> vec3f { return select(c, mix(flP(52).rgb, c, flFarEase(xz)), flP(52).w > 0.0); }
fn flFarSun(xz: vec2f, c: vec3f) -> vec3f { return select(c, mix(flP(91).rgb, c, flFarEase(xz)), flP(52).w > 0.0); }`
        : 'fn flFarSky(xz: vec2f, c: vec3f) -> vec3f { return c; }\nfn flFarSun(xz: vec2f, c: vec3f) -> vec3f { return c; }',
    );
const sw = (a, b) => (s) => s.replace(a, () => b);

export function farHook(src) {
  const at = 'fn flMulti(';
  if (!src.includes(at)) return src;
  return [
    sw(at, farWGSL(src.includes('fn flAmb0(')) + at),
    sw('let w = flWideLower(p);', 'let w = flFarKeep(flWideLower(p), 0);'),
    sw('let k = flP(90).w * flP(80).x;', 'var k = flP(90).w * flP(80).x; if (d <= 1600.0) { k = flFarKeep(k, 1); }'),
    sw(
      'return mix(vec3f(1.0), A.rgb * mix(0.85, 1.1, h), flPeakW(p, d));',
      'return mix(vec3f(1.0), A.rgb * mix(0.85, 1.1, h), flFarKeep(flPeakW(p, d), 2));',
    ),
    sw(
      'if (A.w <= 0.0) { return 0.0; }\n  let o = p.xz - flP(24).xy;',
      'if (A.w <= 0.0 || flFarOn() > 0.0) { return 0.0; }\n  let o = p.xz - flP(24).xy;',
    ),
  ].reduce((s, g) => g(s), src);
}

export function farFill(src) {
  const near = src.includes('fn flAmb0(');
  const A = near ? 'flAmb0' : 'flAmbL',
    B = near ? 'flBounce0' : 'flBounceL';
  const ha = `fn ${A}(p: vec3f, n: vec3f, l: FlLand) -> vec3f {`,
    hb = `fn ${B}(p: vec3f, l: FlLand) -> vec3f {`;
  if (!src.includes(ha) || !src.includes(hb) || !src.includes('fn flFarOn(')) return src;
  const w = near ? 'flFarOn()' : 'flFarW(p.xz)';
  const wrap = (h, n, args, v) =>
    `${h} let fw = ${w}; if (fw >= 1.0) { return ${v}; } if (fw > 0.0) { return mix(${n}F(${args}), ${v}, fw); } return ${n}F(${args}); }\n` +
    h.replace(n + '(', n + 'F(');
  return [
    sw(hb, wrap(hb, B, 'p, l', 'flFarA(p, vec3f(0.0, -1.0, 0.0))')),
    sw(ha, wrap(ha, A, 'p, n, l', 'flFarA(p, n)')),
    sw(`let bo = ${B}(p, l);`, `let bo = ${B}F(p, l);`),
    near
      ? sw(
          'let gw = giW(p.xz); if (gw >= 1.0) { return vec3f(1.0); }',
          'let gw = flFarAny(p.xz); if (gw >= 1.0) { return vec3f(1.0); }',
        )
      : sw(
          'fn flStandAmb(p: vec3f) -> vec3f {',
          'fn flStandAmb(p: vec3f) -> vec3f { let fw = flFarW(p.xz); if (fw >= 1.0) { return vec3f(1.0); } return mix(flStandAmbF(p), vec3f(1.0), fw); }\nfn flStandAmbF(p: vec3f) -> vec3f {',
        ),
    sw(
      'fn flCrownAmb(p: vec3f, n: vec3f) -> vec3f {',
      'fn flCrownAmb(p: vec3f, n: vec3f) -> vec3f { let fw = flFarW(p.xz); if (fw >= 1.0) { return flFarL(p, n) * flP(3).w; } if (fw > 0.0) { return mix(flCrownAmbF(p, n), flFarL(p, n) * flP(3).w, fw); } return flCrownAmbF(p, n); }\nfn flCrownAmbF(p: vec3f, n: vec3f) -> vec3f {',
    ),
    sw(
      'var a = s.albedo * amb * mix(occ, snowOcc, s.snow);',
      `var a = s.albedo * amb * mix(occ, snowOcc, s.snow);
  { let fw = flFarW(s.p.xz); if (fw > 0.0) { let d_ = length(s.p - frame.camPos.xyz); let c_ = flFarL(s.p, s.n); a *= mix(vec3f(1.0), flFarPre(c_, s.snow, d_) / max(flFarPre(c_, 0.0, d_), vec3f(1e-6)) * mix(flFarBark(), 1.0 / 1.15, s.snow), fw); } }`,
    ),
  ].reduce((s, g) => g(s), src);
}
