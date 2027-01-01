//
//
//
export const BOLD = {
  on: 1, //
  sunKnee: 0.6, //
  sunRoom: 1.2, //
  ambPivot: 0.08, //
  ambComp: 0.4, //
  bounce: 0.008, //
  warm: 0.1, //
  stain: 0.6, //
  flow: 0.6, //
  iron: 0.12, //
  tone: 0.2, //
  cleft: 0.85, //
  grain: 0.8, //
  cool: 0.4, //
  early: 0.25, //
  earlyGain: 1.0, //
  gorgeGain: 1.0, //
  flintGain: 1.0, //
  expo: 0.2, //
  calm: 1.0, //
  lod: 0.7, //
};

const f = (v) => (+v).toFixed(4);
const k = (n) => f(BOLD[n]);
export const boldLod = () => f(BOLD.lod);
//
export const boldSys = (owner, leafy) => (leafy ? 3 : owner === 'shelfrock' ? 2 : 1);

export const boldWGSL = () => /*wgsl*/ `
fn bwN(q: vec3f) -> vec4f { return (noise3(q) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
fn bwRock(alb: vec3f) -> f32 {
  let g = (alb.g - alb.b) / max(alb.g, 1e-3); let r = (alb.g - alb.r) / max(alb.g, 1e-3);
  return 1.0 - smoothstep(0.3, 0.45, g) * smoothstep(-0.1, 0.0, r);
}
// turf share handed over by shaders that know it; below 0 it is guessed from albedo
var<private> BW_TURF: f32 = -1.0;
// World-fixed weathering: broad stains, sparse iron wash, runoff streaks and exposure.
fn bwWeather(p: vec3f, bn: vec3f, ao: f32) -> vec3f {
  let A = bwN(vec3f(p.x + p.y * 0.4, p.y * 0.6, p.z - p.y * 0.25) / 300.0 + 0.13);
  let B = bwN(vec3f(p.x, p.y * 0.14, p.z) / 90.0 + A.xyz * 0.015 + 0.57);
  let C = bwN(vec3f(p.x * 0.8 + p.z * 0.6, p.y * 0.1, p.z * 0.8 - p.x * 0.6) / 30.0 + 0.31);
  let steep = 1.0 - smoothstep(0.5, 0.85, bn.y);
  let raw = A.x * 0.85 + A.y * 0.5 + B.x * 0.3;
  let big = clamp(raw * 1.3 / (1.0 + abs(raw) * 0.35), -1.8, 1.8);
  var v = exp2(big * ${k('stain')});
  // runoff: long streaks gathered in the darker, sheltered reaches of a wall
  let run = smoothstep(0.4, 1.3, B.y * 0.9 + C.y * 0.6 + C.z * 0.35 - raw * 0.5 + (0.8 - ao) * 0.8) * steep;
  v *= (1.0 - ${k('flow')} * run) * (1.0 + ${k('flow')} * 0.2 * steep);
  // exposure: open, upward faces bleach; sheltered ones darken
  let ex = clamp((ao - 0.75) * 1.6 + bn.y * 0.6, -1.0, 1.0);
  v *= 1.0 + ${k('expo')} * ex;
  let fe = smoothstep(0.8, 1.8, A.z * 0.9 + B.z * 0.5 + C.x * 0.15) * ${k('iron')};
  var t = mix(vec3f(1.0), vec3f(1.2, 1.0, 0.76), fe);
  t = mix(t, vec3f(0.95, 1.0, 1.07), saturate(-big * 0.5) * 0.6 + run * 0.4);
  return t * v;
}
// amb, dir: lit colour from sky and from sun. ao: openness. w: weight. sys: 0 gorge crags, 1 flint, 2 ascent, 3 off.
fn bwLook(amb: vec3f, dir: vec3f, alb: vec3f, p: vec3f, n: vec3f, bn: vec3f, ao: f32, w: f32, sys: f32) -> vec3f {
  let c0 = amb + dir;
  if (sys > 2.5) { return c0; }
  let early = max(step(1.5, sys), 1.0 - step(16.0, frame.camPos.w));
  let on = ${k('on')} * w * select(1.0 - saturate(BW_TURF), bwRock(alb), BW_TURF < 0.0) * mix(1.0, ${k('early')}, early);
  if (on <= 0.001) { return c0; }
  let gain = select(select(${k('gorgeGain')}, ${k('flintGain')}, sys > 0.5), ${k('earlyGain')}, early > 0.5);
  let E = max(lum(frame.sunE.rgb), 1e-3);
  let al = max(lum(alb), 0.02);
  // curves act on irradiance alone, so albedo grain passes untouched
  let rf = al * E;
  // sun: untouched below the knee, soft shoulder above; gold eased toward neutral granite
  let d = lum(dir) / rf;
  // the gorge walls seen from 18.5 s on hold one broader value; the high crag keeps its crisp sun
  let crag = (1.0 - smoothstep(70.0, 110.0, distance(p.xz, vec2f(180.0, -125.0)))) * smoothstep(-5.0, 15.0, p.y);
  let cm = ${k('calm')} * step(18.5, frame.camPos.w) * (1.0 - early) * (1.0 - 0.75 * crag);
  let kn = mix(${k('sunKnee')}, 0.22, cm); let ov = max(d - kn, 0.0);
  let d2 = min(d, kn) + ov / (1.0 + ov / mix(${k('sunRoom')}, 0.75, cm)) + cm * 0.06 * smoothstep(0.02, 0.2, d) * (1.0 - smoothstep(0.2, 0.6, d));
  var D = dir * (d2 / max(d, 1e-5));
  D = mix(D, vec3f(d2 * rf) * vec3f(1.02, 1.0, 0.98), ${k('cool')});
  // shade: gentle compression by gain; the deepest clefts keep their depth
  let a = lum(amb) / rf;
  let pv = ${k('ambPivot')};
  let a2 = pv * pow(max(a, 0.003) / pv, 1.0 - mix(${k('ambComp')}, 0.65, cm));
  let deep = max(1.0 - smoothstep(0.08, mix(0.35, 0.22, cm), a / pv), 1.0 - smoothstep(mix(0.25, 0.15, cm), mix(0.45, 0.3, cm), ao)) * ${k('cleft')};
  let g = mix(clamp(a2 / max(a, 0.003), 0.7, mix(2.2, 3.0, cm)), 1.0, deep);
  let L = frame.sunDir.xyz;
  let back = normalize(vec3f(-L.x, -0.35, -L.z));
  let face = saturate(0.5 + 0.8 * dot(n, back));
  let form = clamp(1.0 + dot(n - bn, normalize(vec3f(L.x, 1.2, L.z))) * 1.5 * ${k('grain')}, 0.7, 1.35);
  let open = clamp(ao, 0.2, 1.2);
  var A = amb * g * form;
  let al2 = lum(A);
  let warmth = saturate((A.r - A.b * 0.75) / max(A.r, 1e-5) * 2.5);
  A = mix(A, vec3f(al2) * vec3f(0.92, 1.0, 1.14), ${k('cool')} * warmth);
  let tint = vec3f(1.15, 0.99, 0.82);
  A = mix(A, tint * al2, ${k('warm')} * face);
  let keep = clamp(sqrt(max(a, 0.002) / pv), 0.2, 1.6);
  let b = (${k('bounce')} + 0.03 * cm) * (0.3 + 1.2 * face) * form * keep * open * (1.0 - deep) * (1.0 - 0.8 * saturate(d * 4.0));
  A += mix(vec3f(0.95, 1.0, 1.08), tint, saturate(${k('warm')} * 3.0)) * (rf * b);
  // one granite value: ease only broad albedo spread
  let tg = clamp(pow(0.15 / al, ${k('tone')} + 0.15 * cm), 0.88 - 0.08 * cm, 1.12 + 0.1 * cm);
  let c = (A + D) * tg * gain * (1.0 - 0.25 * deep) * mix(bwWeather(p, bn, ao), vec3f(1.0), 0.3 * cm);
  return mix(c0, c, saturate(on));
}
`;

//
//
//
const FALL_CALM = '0.8';
const CALM = `// lowers the white of the falls without flattening it, deeper toward the foot
fn fCalm(c0: vec3f, p: vec3f) -> vec3f {
  let k = ${FALL_CALM};
  if (k <= 0.0 || frame.tm.z < 0.5 || frame.tm.w > 0.5) { return c0; }
  let c = max(c0, vec3f(0.0)); let y = max(lum(c), 1e-5);
  let low = 1.0 - smoothstep(-125.0, -60.0, p.y);
  let g = mix(1.0, mix(0.80, 0.64, low), saturate(k)) / (1.0 + 0.3 * k * max(y - 0.6, 0.0));
  return mix(c, y * vec3f(0.90, 1.0, 1.14), 0.5 * saturate(k)) * g;
}
`;
const N = '(-?[0-9.]+|lodK\\[\\d\\]\\.[xyzw])';
const R = (s) => new RegExp(s.replace(/#/g, N), 'g');
const RE = {
  lc: R('let lg = flSafe\\(gn \\+ lt, gn\\); let lc = clamp\\(1\\.0 \\+ \\(lcv - 1\\.0\\) \\* #,'),
  lkey: R('lkey = exp2\\(clamp\\(dot\\(lg - gn, kd\\) \\* # \\* 1\\.6,'),
  lsv: /sun \*= lsv \* mix\(1\.0, min\(lc, 1\.0\), /g,
  ltn: R('c \\*= mix\\(1\\.0, ltn, #\\);'),
  fl: /var c = flShadeX\(Sf, Lt, kn, dOnly, vec4f\(AX, cw\)\);/g,
  fg: /return alb \* \(key \* \(d \* sun \* vis \* ([^;]*?) \+ fill\) \+ amb\) \+ mjGloss\(p, n, amb, ao\);/g,
  ff: /return alb \* \(frame\.sunE\.rgb \* vec3f\(0\.93, 0\.99, 1\.08\) \* \(d \* sun \* ([^;]*?)\) \+ amb\);/g,
  dk: R('(dot\\(normalize\\(g \\+ LD_T\\) - g, k\\) \\* )# \\* 1\\.6'),
  dc: R('(LD_C = clamp\\(1\\.0 \\+ \\((?:i\\.lx\\.w|lm\\.cav) - 1\\.0\\) \\* )#'),
  dpost: R('\\* mix\\(1\\.0, LD_O, #\\)'),
};
export function boldPatch(code) {
  if (code.length < 2000 || code.includes('fn bwLook(')) return code;
  let s = code;
  const fog = 'fn fFog(c: vec3f, l: FLight, p: vec3f) -> vec3f { return c * l.fog.a + l.fog.rgb; }';
  if (s.includes(fog))
    s = s
      .split(fog)
      .join(CALM + 'fn fFog(c: vec3f, l: FLight, p: vec3f) -> vec3f { return fCalm(c, p) * l.fog.a + l.fog.rgb; }');
  if (!s.includes('fn noise3(')) return s;
  const sk = boldLod(),
    L = `(${sk})`;
  let hit = false;
  const rep = (a, b) => {
    const r = typeof a === 'string' ? s.split(a).join(b) : s.replace(a, b);
    if (r !== s) {
      hit = true;
      s = r;
    }
  };
  if (s.includes('var c = flShadeX(')) {
    const dif = 'var dif = flEONalb(alb, er, nv) * amb;';
    if (s.includes(dif)) {
      rep(
        RE.fl,
        '$&\n  { let ba = min(FL_AMB, c); c = bwLook(ba, c - ba, alb, p, n, flSafe(b0 + vec3f(0.0, 0.15, 0.0), b0), saturate(M.sky) * mix(0.6, 1.0, saturate(M.cav)), 1.0 - turf, max(fu.b.x, 1.0)); }',
      );
      if (hit) s = s.split(dif).join(dif + ' FL_AMB = dif;') + '\nvar<private> FL_AMB: vec3f = vec3f(0.0);\n';
    }
    if (s.includes('let lsv') || s.includes('lsv =')) {
      s = s
        .replace(
          RE.lc,
          `let lsk = ${sk};\n  let lg = flSafe(gn + lt, gn); let lc = clamp(1.0 + (lcv - 1.0) * $1 * lsk,`,
        )
        .replace(RE.lkey, 'lkey = exp2(clamp(dot(lg - gn, kd) * $1 * 1.6 * lsk,')
        .replace(RE.lsv, 'sun *= mix(1.0, lsv, lsk) * mix(1.0, min(lc, 1.0), ')
        .replace(RE.ltn, 'c *= mix(1.0, ltn, $1 * lsk);');
    }
  }
  if (s.includes('fn lgLight') || s.includes('fn fgLight') || s.includes('fn clLight') || s.includes('fn fgFloor')) {
    rep(
      'return alb * (frame.sunE.rgb * (d * sun + fill) + amb);',
      'return bwLook(alb * amb, alb * frame.sunE.rgb * (d * sun + fill), alb, p, n, bn, ao, 1.0, 0.0);',
    );
    rep(
      'return alb * (frame.sunE.rgb * (d * sun) + amb);',
      'return bwLook(alb * amb, alb * frame.sunE.rgb * (d * sun), alb, p, n, bn, ao * 0.6, 1.0, 0.0);',
    );
    rep(
      RE.fg,
      'return bwLook(alb * (amb + key * fill), alb * key * (d * sun * vis * $1), alb, p, n, bn, ao, 1.0, 0.0) + mjGloss(p, n, amb, ao);',
    );
    rep(
      RE.ff,
      'return bwLook(alb * amb, alb * frame.sunE.rgb * vec3f(0.93, 0.99, 1.08) * (d * sun * $1), alb, p, n, bn, ao * 0.7, 1.0, 0.0);',
    );
    rep('c = mix(c, mc, turf);', 'c = mix(c, mc, turf); BW_TURF = turf;');
  }
  if (s.includes('LD_C = clamp(')) {
    s = s
      .replace(RE.dk, `$1($2 * ${L}) * 1.6`)
      .replace(RE.dc, `$1($2 * ${L})`)
      .replace(RE.dpost, `* mix(1.0, LD_O, ($1 * ${L}))`)
      .split('return v * LD_V * mix(1.0, min(LD_C, 1.0),')
      .join(`return v * mix(1.0, LD_V, ${L}) * mix(1.0, min(LD_C, 1.0),`);
  }
  const hb = 'if (high > 0.0) {';
  if (
    s.includes(hb) &&
    s.includes('var rockW') &&
    (s.includes('let fsk = fsNear(p);') || s.includes('let FSK = fsFar('))
  )
    ((s = s.replace(
      hb,
      `{ let bw = saturate(max(rockW, M.a.x)) * (1.0 - high) * (1.0 - smoothstep(500.0, 900.0, length(p - frame.camPos.xyz)));
    if (bw > 0.0) { let ba = min(alb * amb, col); col = bwLook(ba, col - ba, alb, p, N, N0, ao, bw * 0.8, 0.0); } }
  ` + hb,
    )),
      (hit = true));
  return hit ? s + '\n' + boldWGSL() : s;
}
