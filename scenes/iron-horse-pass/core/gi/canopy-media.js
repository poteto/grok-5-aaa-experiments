//
const count = (s, a) => {
  let n = 0,
    i = -1;
  while ((i = s.indexOf(a, i + 1)) >= 0) n++;
  return n;
};

const AIR = (back) => /*wgsl*/ `
// Traced ambient in the air at p against the open sky above it. The authored level of each mist body is kept
// on average; enclosure and bounced colour come from the caches.
fn gcAir(c: vec3f, p0: vec3f) -> vec3f {
  let k = giU[58].x; if (k <= 0.0 || giU[0].x < 0.5) { return c; }
  let p = ${back ? 'owBack(p0)' : 'p0'};
  let a = ambientAvg(p + vec3f(0.0, 8.0, 0.0)); let o = ambientAvg(p + vec3f(0.0, 400.0, 0.0));
  let r = clamp(a / max(o * giU[58].y, vec3f(0.01)), vec3f(0.45), vec3f(1.6));
  let y = lum(r);
  return c * mix(vec3f(1.0), mix(vec3f(y), r, 0.6), k);
}
`;
const WATER = /*wgsl*/ `
fn gcW(a: f32, b: f32) -> f32 { return select(a, mix(a, b, giU[58].z), giU[0].x > 0.5); }
fn gcW3(a: vec3f, b: vec3f) -> vec3f { return select(a, mix(a, b, giU[58].z), giU[0].x > 0.5); }
`;

export function patchMedia(code, swap) {
  let s = code,
    w = false;
  const R = (a, b, tag) => {
    s = swap(s, a, b, 'canopy.' + tag);
    w = true;
  };
  const O = (a, b, tag) => {
    if (typeof a === 'string' ? s.includes(a) : a.test(s)) R(a, b, tag);
  };
  if (s.includes('let bnc = fGrey(frame.sunE.rgb, 0.4)')) {
    //
    R(
      /let sky = fGrey\(mix\(amb\.rgb, min\(zen, vec3f\(2\.0\)\), 0\.5\), 0\.6\) \* \(0\.5 \+ s\.w\) \* ([0-9.]+) \* fu\.g\.x;/,
      `let gcF = field(p); let gcE = fieldE(gcF, dir); let gcM = fieldM(gcF);
  let gcB = saturate((gcM.r / max(gcM.b, 1e-4) - 0.6) / 1.6) * 0.6;
  let gcS0 = fGrey(mix(amb.rgb, min(zen, vec3f(2.0)), 0.5), 0.6) * (0.5 + s.w) * $1 * fu.g.x;
  let sky = gcW3(gcS0, fGrey(gcE * (1.0 - gcB), 0.3) * (0.75 + 0.5 * s.w) * $1 * 1.5 * fu.g.x);`,
      'fallSky',
    );
    R(
      /let bnc = (fGrey\(frame\.sunE\.rgb, 0\.4\)[^;]*);/,
      `let bnc = gcW3($1, fGrey(gcM * max(gcB, 0.1), 0.2) * 2.4 * fu.g.z * fu.g.x);`,
      'fallBnc',
    );
  }
  if (s.includes('fn wCascLight(')) {
    O(
      'let g = mix(1.0, wu.scat.w, c * (1.0 - saturate(sun * 1.5)));',
      'let g = mix(1.0, wu.scat.w, c * (1.0 - saturate(sun * 1.5)) * gcW(1.0, 0.5));',
      'wCasc',
    );
    O(
      'let ambW = mix(amb, vec3f(dot(amb, vec3f(0.3, 0.55, 0.15))), 0.45);',
      'let ambW = mix(amb, vec3f(dot(amb, vec3f(0.3, 0.55, 0.15))), gcW(0.45, 0.2));',
      'wGrey',
    );
    O(
      'let cAmb = mix(ambW, vec3f(lum(ambW)), 0.85) * 1.5;',
      'let cAmb = mix(ambW, vec3f(lum(ambW)), gcW(0.85, 0.5)) * 1.5;',
      'wC',
    );
    O('amb * (1.6 + 0.4 * cx6.w * (cwb - 0.3))', 'amb * gcW(1.6 + 0.4 * cx6.w * (cwb - 0.3), 1.3)', 'wC2');
  }
  O(
    'return mix(a, vec3f(lum(a)), 0.35) + vec3f(0.02, 0.025, 0.03); }',
    'return gcW3(mix(a, vec3f(lum(a)), 0.35) + vec3f(0.02, 0.025, 0.03), mix(a, vec3f(lum(a)), 0.15) * 1.15); }',
    'torrent',
  );
  O(
    'let amb = ambientAvg(p + n * 10.0) * fu.l.y + vec3f(0.05, 0.06, 0.08);',
    'let gcA = ambientAvg(p + n * 10.0) * fu.l.y; let amb = gcW3(gcA + vec3f(0.05, 0.06, 0.08), gcA * 1.3);',
    'cfalls',
  );
  if (w) s += WATER;
  //
  if (
    s.includes('fn x_air_fog0(') &&
    (count(s, 'fogInt(') > 3 || count(s, 'applyFog(') > 1 || count(s, 'vAir(') > 1 || count(s, 'x_air_fog0(') > 2)
  ) {
    const A = (a, b, tag) => {
      if (s.includes(a)) s = swap(s, a, b, 'canopy.' + tag);
    };
    const s0 = s;
    A('let amb = vec3f(0.20, 0.25, 0.34) * xa_cAmb();', 'var amb = vec3f(0.20, 0.25, 0.34) * xa_cAmb();', 'cloud0');
    A(
      'let gain = amt * nearK;',
      'let gain = amt * nearK; amb = gcAir(vec3f(0.20, 0.25, 0.34) * xa_cAmb(), o + d * (0.5 * (t0 + t1)));',
      'cloud',
    );
    A(
      'let amb = vec3f(0.20, 0.25, 0.34) * xa_cAmb() * xa_caMistG();',
      'var amb = vec3f(0.20, 0.25, 0.34) * xa_cAmb() * xa_caMistG();',
      'bank0',
    );
    A(
      'let n = select(4, 12, fine); let dt = 2.0 * sq / a / f32(n);',
      'let n = select(4, 12, fine); let dt = 2.0 * sq / a / f32(n); amb = gcAir(vec3f(0.20, 0.25, 0.34) * xa_cAmb() * xa_caMistG(), o + d * (0.5 * (t0 + t1)));',
      'bank2',
    );
    A('let col = (vec3f(0.42, 0.50, 0.66) +', 'let col = (gcAir(vec3f(0.42, 0.50, 0.66), q) +', 'ascMist');
    A('(vec3f(0.30, 0.38, 0.54) +', '(gcAir(vec3f(0.30, 0.38, 0.54), o + d * (t * 0.97)) +', 'shelfMist');
    A(
      'let mc = vec3f(xa_mr2(), xa_mg2(), xa_mb2()) * xa_mGain()',
      'let mc = gcAir(vec3f(xa_mr2(), xa_mg2(), xa_mb2()), o + d * (min(t, 7000.0) * 0.95)) * xa_mGain()',
      'pool',
    );
    A(
      'let gc = vec3f(0.30, 0.36, 0.46) * xa_dGain();',
      'let gc = gcAir(vec3f(0.30, 0.36, 0.46), o + d * min(t * 0.6, 400.0)) * xa_dGain();',
      'back',
    );
    if (s !== s0) s += AIR(s.includes('fn owBack('));
  }
  return s;
}
