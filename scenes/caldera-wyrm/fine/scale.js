const N = '(-?[0-9.]+(?:e-?[0-9]+)?)';

function pat(s) {
  let o = '';
  for (const t of s.match(/#|@|[A-Za-z_0-9.]+|\S/g)) {
    if (o) o += '\\s*';
    o += t === '#' ? N : t === '@' ? '([^;]*?)' : t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(o);
}
const apply = (src, list) => {
  for (const [a, b] of list) src = src.replace(pat(a), b);
  return src;
};

export const SCALE_WGSL = /* wgsl */ `
fn st_gq() -> f32 { return st_q() * st_x(0u) * min(st_gain(), 1.0); }
fn st_hq() -> f32 { return st_q() * st_x(1u) * min(st_gain(), 1.0); }

fn st_map(q: f32, lo: f32, mid: f32, hi: f32) -> f32 { return select(mix(mid, hi, q), mix(mid, lo, -q), q < 0.0); }
`;

export const groundScale = (src) =>
  apply(src, [
    [
      'let near = 1.0 - smoothstep(#, #, fp);',
      (_, a, b) =>
        `let near = 1.0 - smoothstep(${a} * st_map(st_gq(), 0.5, 1.0, 2.5), ${b} * st_map(st_gq(), 0.5, 1.0, 2.5), fp);`,
    ],
    [
      '(1.0 - smoothstep(0.025, 0.06, i.fp))',
      () => '(1.0 - smoothstep(0.025 * st_map(st_gq(), 0.5, 1.0, 2.5), 0.06 * st_map(st_gq(), 0.5, 1.0, 2.5), i.fp))',
    ],
    [
      'let ns = i32(clamp(length(tv) / max(length(ua.dv) * 2.5, 1e-5), 4.0, 14.0));',
      () =>
        'let stS = st_map(st_gq(), 0.5, 1.0, 1.8); let ns = i32(clamp(length(tv) * stS / max(length(ua.dv) * 2.5, 1e-5), 4.0 * stS, 14.0 * stS));',
    ],
    ['for (var i = 1; i <= 14; i++) {', () => 'for (var i = 1; i <= 26; i++) {'],
    [
      'for (var i = 0; i < 4; i++) { let hh = @; oc = max(oc, (hh - sa.z - st) / (0.1 + st)); st *= 2.0; }',
      (_, hh) =>
        `{ let stN = i32(round(st_map(st_gq(), 2.0, 4.0, 8.0))); let stG = exp2(4.0 / f32(stN)); for (var i = 0; i < 8; i++) { if (i >= stN) { break; } let hh = ${hh}; oc = max(oc, (hh - sa.z - st) / (0.1 + st)); st *= stG; } }`,
    ],
    [
      '* lead * (1.0 - smoothstep(#, #, m_f.fp) *',
      (_, a, b) =>
        `* max(lead, max(st_gq(), 0.0)) * (1.0 - smoothstep(${a} * st_map(st_gq(), 0.4, 1.0, 4.0), ${b} * st_map(st_gq(), 0.4, 1.0, 4.0), m_f.fp) *`,
    ],
    [
      'let sw = select(mix(#, #, smoothstep(#, #, m_f.fp)), #, m_lo && # > 0.0);',
      (_, a, b, c, d, e, f) =>
        `let stQ = st_gq(); let stF = smoothstep(0.02, 0.1, m_f.fp);
  let sw = st_map(stQ, mix(mix(${a}, ${b}, smoothstep(${c}, ${d}, m_f.fp)), 16.0, stF), select(mix(${a}, ${b}, smoothstep(${c}, ${d}, m_f.fp)), ${e}, m_lo && ${f} > 0.0), 2.0);`,
    ],
    [
      'C = m_cellW(m_pj(ax, m_f.p), R, mix(#, #, smoothstep(#, #, m_f.fp)));',
      (_, a, b, c, d) =>
        `C = m_cellW(m_pj(ax, m_f.p), R, st_map(st_gq(), 12.0, mix(${a}, ${b}, smoothstep(${c}, ${d}, m_f.fp)), 2.0));`,
    ],
    ['if (C.w > 0.0 && !(m_lo && # > 0.0)) {', (_, a) => `if (C.w > 0.0 && !(m_lo && st_gq() <= 0.0 && ${a} > 0.0)) {`],
    [
      'if (w1 > 0.02) { let lo0 = m_lo; m_lo = true; var o1 = m_deep(lay, a1, size, seed, 0.0, 0.0);',
      () =>
        'let stW1 = w1 * mix(1.0, smoothstep(0.15, 0.45, w1), max(-st_gq(), 0.0)); if (stW1 > 0.02) { let lo0 = m_lo; m_lo = true; var o1 = m_deep(lay, a1, size, seed, 0.0, shd * max(st_gq(), 0.0)); if (st_gq() > 0.0) { o.sh = mix(o.sh, o1.sh, w1 * st_gq()); }',
    ],
    ['o = m_mix(o, o1, m_hb(w1, o.h, o1.h, 0.3));', () => 'o = m_mix(o, o1, m_hb(stW1, o.h, o1.h, 0.3));'],
  ]);

export const bodyCalm = (src) =>
  apply(src, [
    ['let fa = min(rest + 0.6 * amp, 0.8);', () => 'let fa = min(rest + 0.6 * amp, 0.8) * (1.0 - 0.5 * st_calm);'],
  ]);
export const bodyScale = (src) => {
  const m = pat('for (var j = 0; j < 4; j++) {').exec(src);
  if (m) {
    const a = m.index + m[0].length;
    let k = a,
      d = 1;
    for (; k < src.length && d; k++) {
      if (src[k] === '{') d++;
      else if (src[k] === '}') d--;
    }
    let body = src.slice(a, k - 1);
    if (/hideTap\(\s*j\s*,/.test(body)) {
      body = body.replace(/\+=\s*0\.25\s*\*/g, '+= stW *');
      src =
        src.slice(0, m.index) +
        `let stH = st_hq(); let stA = 1.0 + min(stH, 0.0); let stB = max(stH, 0.0); let stT = 1.0 / (2.0 + 2.0 * stA + 2.0 * stB);
      for (var j = 0; j < 6; j++) { let stW = stT * select(select(1.0, stA, (j & 1) == 1), stB, j > 3); if (stW <= 0.0) { continue; }` +
        body +
        '}' +
        src.slice(k);
    }
  }
  return apply(src, [
    [
      'let o = select(a, vec2f(-a.y, a.x), (j & 1) == 1);',
      () => 'var o = select(a, vec2f(-a.y, a.x), (j & 1) == 1); if (j > 3) { o = vec2f(o.y, o.x) * 0.6; }',
    ],
    [
      'let ms = lk_microShadow() * (1.0 - smoothstep(#, #, lod));',
      (_, a, b) =>
        `let ms = lk_microShadow() * (1.0 - smoothstep(${a} + st_map(st_hq(), -1.5, 0.0, 1.5), ${b} + st_map(st_hq(), -1.5, 0.0, 1.5), lod));`,
    ],
    [
      'for (var i = 0; i < 4; i++) { let d = # * pow(#, f32(i));',
      (_, a, b) =>
        `let stN = i32(round(st_map(st_hq(), 2.0, 4.0, 8.0))); for (var i = 0; i < 8; i++) { if (i >= stN) { break; } let d = ${a} * pow(${b}, f32(i) * 3.0 / f32(stN - 1));`,
    ],
  ]);
};
