import { need } from './wgsl.js';

const N = '(-?\\d*\\.?\\d+)';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function T(src) {
  let r = '',
    i = 0;
  const toks = src.match(/@\w+|#|[A-Za-z_]\w*|\d*\.?\d+|\s+|./g);
  toks.forEach((t, k) => {
    if (t === '#') r += N;
    else if (t[0] === '@' && t.length > 1) r += `(?<${t.slice(1)}>[^;]+?)`;
    else if (/^\s+$/.test(t))
      r += /\w/.test(toks[k - 1]?.slice(-1) || '') && /\w/.test(toks[k + 1]?.[0] || '') ? '\\s+' : '\\s*';
    else {
      r += esc(t);
      if (/^\w/.test(t) && /^[#@]/.test(toks[k + 1] || '')) r += '\\s*';
      if (!/\s/.test(toks[k + 1] || ' ') && !(/\w/.test(t) && /\w/.test(toks[k + 1]))) r += '\\s*';
    }
  });
  return new RegExp(r);
}
const f = (x) => {
  const s = String(+(+x).toFixed(5));
  return /[.e]/.test(s) ? s : s + '.0';
};
const BOUND = '0.502 * P.g';

function common(code) {
  need(
    /fn wp_core\(e: f32, w: f32\) -> f32 \{ let k = sat\(e \/ w\); return k \* k \* \(3\.0 - 2\.0 \* k\); \}/.test(
      code,
    ),
    'wp_core changed',
  );
  need(
    T(
      'fn wp_loose(e: f32, w: f32) -> f32 { let k = sat(e / w); return k * k * (3.0 - 2.0 * k) * (# + # * sat(e * #)); }',
    ).exec(code),
    'wp_loose changed',
  );
  need(/return \(mix\(textureSampleLevel\([^;]*?, P\.w\) - 0\.5\) \* P\.g;/.test(code), 'noise range changed');
  need(/fn wp_dn\(/.test(code) && /fn wp_fn\(/.test(code), 'noise functions changed');
}

function undoEmpty(code) {
  const m =
    /let nb0 = 0\.5 \* P\.g; let el0 = [^;]*;\s*if [\s\S]*?continue; \}\s*(let n0 = [^;]*;)\s*let dn0 = ([^;]*);\s*if [\s\S]*?continue; \}\s*(var n1 = [^\n]*\})\s*let dn = dn0 \+ ([^;]*);/.exec(
      code,
    );
  if (!m) return code;
  const a = code.lastIndexOf('let fine = ', m.index);
  if (a < 0) return code;
  return (
    code.slice(0, a) +
    m[1] +
    '\n' +
    code.slice(a, m.index) +
    m[3] +
    `\nlet dn = ${m[2]} + ${m[4]};` +
    code.slice(m.index + m[0].length)
  );
}

export function skipEmpty(code) {
  common(code);
  code = undoEmpty(code);
  if (/let nb0 = /.test(code)) throw new Error('already in the wisp code');
  const mN0 = need(T('let n0 = wp_dn(P, vec3f(0), sc, dl);').exec(code), 'n0 changed');
  const mMiss = need(/if sig \* R < ([\d.]+) \{((?:[^{}]|\{[^{}]*\})*?)continue; \}/.exec(code), 'miss branch changed');
  need(mMiss.index > mN0.index, 'miss branch changed');
  const blk = code.slice(mN0.index, mMiss.index);
  const mN1 = need(
    T('var n1 = vec2f(0); if fine > 0.0 { n1 = wp_fn(P, vec3f(0), @fs, l2) * fine; }').exec(blk),
    'n1 changed',
  );
  const mDn = need(T('let dn = mix(n0.x, n0.y, wisp) * amp + mix(n1.x, n1.y, @w1) * det2;').exec(blk), 'dn changed');
  const mCore = need(T('let core = select(0.0, wp_core(D.x + dn * ew, cw), hasC);').exec(blk), 'core changed');
  const mTn = need(T('var tn = 0.0;').exec(blk), 'tn changed');
  const mN3 = need(
    T('if hasL { let n3 = @n3; tn = ((n3.y * # + n0.y * # + n0.x * #) * ldet + n1.y * ldet * # - #) * @ka; }').exec(
      blk,
    ),
    'tn changed',
  );
  const mLo = need(
    T('let loose = select(0.0, wp_loose(D.z + tn * smoothstep(#, #, D.z), lw), hasL);').exec(blk),
    'loose changed',
  );
  const mSig = need(T('let sc0 = core * @kv; let sl0 = loose * D.w; let sig = sc0 + sl0;').exec(blk), 'sig changed');
  const [a3, a1, a0, af, bias] = mN3.slice(2, 7).map(Number);
  need(
    [a3, a1, a0, af, bias].every((v) => v >= 0),
    'tn weights changed',
  );
  need(/^\(mix\(textureSampleLevel\([^;]*, P\.w\)\.xy - 0\.5\) \* P\.g$/.test(mN3.groups.n3), 'n3 range changed');
  const order = [mN1, mDn, mCore, mTn, mN3, mLo, mSig].map((m) => m.index);
  need(
    order.every((v, i) => !i || v >= order[i - 1]),
    'order changed',
  );
  const mid =
    blk.slice(mN0[0].length, mN1.index) +
    blk.slice(mN1.index + mN1[0].length, mDn.index) +
    blk.slice(mDn.index + mDn[0].length, mCore.index) +
    blk.slice(mCore.index + mCore[0].length, mTn.index);
  need(!/\b(n0|n1|dn|core|tn)\b/.test(mid) && !/\bvar\b|\bif\b/.test(mid), 'statements around the noise changed');
  need(
    !blk.slice(mTn.index + mTn[0].length, mN3.index).trim() &&
      !blk.slice(mN3.index + mN3[0].length, mLo.index).trim() &&
      !blk
        .slice(mLo.index + mLo[0].length)
        .replace(mSig[0], '')
        .trim(),
    'statements around the noise changed',
  );
  need(!/\b(n0|n1|n3)\b/.test(mDn.groups.w1 + mN3.groups.ka + mSig.groups.kv + mN1.groups.fs), 'expressions changed');
  const miss = `{ ${mMiss[2].trim()} continue; }`;
  const ka = `(${mN3.groups.ka})`;
  const up = (dn, tn) =>
    `(select(0.0, wp_core(D.x + (${dn}) * ew, cw), hasC) * (${mSig.groups.kv}) + select(0.0, wp_loose(D.z + (${tn}) * spd_el, lw), hasL) * D.w) * R < ${f(+mMiss[1] * 0.99)}`;
  const out = `${mid.trim()}
    let spd_b = ${BOUND}; let spd_el = smoothstep(${mLo[1]}, ${mLo[2]}, D.z); let spd_f = spd_b * fine;
    if ${up('spd_b * abs(amp) + spd_f * abs(det2)', `(spd_b * ${f(a3 + a1 + a0)} + spd_f * ${f(af)}) * abs(ldet) * ${ka} - ${f(bias)} * ${ka}`)} ${miss}
    ${mN0[0]}
    let spd_d0 = mix(n0.x, n0.y, wisp) * amp;
    var spd_n3 = vec2f(0); if hasL { spd_n3 = ${mN3.groups.n3}; }
    let spd_t3 = spd_n3.y * ${f(a3)} + n0.y * ${f(a1)} + n0.x * ${f(a0)};
    if fine > 0.0 && ${up('spd_d0 + spd_f * abs(det2)', `((spd_t3 + spd_f * ${f(af)}) * ldet - ${f(bias)}) * ${ka}`)} ${miss}
    ${mN1[0]}
    ${mDn[0]}
    ${mCore[0]}
    let tn = select(0.0, (spd_t3 * ldet + n1.y * ldet * ${f(af)} - ${f(bias)}) * ${ka}, hasL);
    ${mLo[0]}
    ${mSig[0]}
    `;
  return code.slice(0, mN0.index) + out + code.slice(mMiss.index);
}

function undoWide(code) {
  let s = code;
  s = s.replace(
    /let nb = 0\.5 \* P\.g; let ej = (smoothstep\([^;]*\)); let fb = [^;]*;\s*let cj = [^;]*; let lj2 = [^;]*;\s*if !cj && !lj2 \{ continue; \}\s*let ij = [^;]*;\s*var tj = vec2f\(0\); if ij \|\| [^{]*\{ tj = ([^;]*); \}\s*var vj = ([^;]*?) \* ej ([^;]*);\s*if ij \{ (if j == 0 [^{]*\{[^}]*\}) \}/,
    (_, e, t, v, w, fn) => `let tj = ${t};\n var vj = ${v} * ${e} ${w};\n ${fn}`,
  );
  s = s.replace(
    /let nb = 0\.5 \* P\.g; let cb = [^;]*;\s*let ij = [^;]*;\s*let lj2 = [^;]*;\s*var tj = vec2f\(0\); if ij \|\| lj2 \{ tj = ([^;]*); \}\s*var fu = 0\.0; if ij \{ if ([^{]*)\{ (fu = [^;]*;) \} \}/,
    'let tj = $1;\n var fu = 0.0; if $2{ $3 }',
  );
  s = s.replace(/let kb = [^;]*;\s*var tk = vec2f\(0\); if Dk\.y > 0\.0 [^{]*\{ tk = ([^;]*); \}/, 'let tk = $1;');
  return s;
}

export function skipTaps(code) {
  common(code);
  let s = undoWide(code),
    n = 0;
  const one = (re, fn) => {
    const m = re.exec(s);
    if (m) {
      s = s.slice(0, m.index) + fn(m) + s.slice(m.index + m[0].length);
      n++;
    }
  };
  one(T('if j == 0 && @fn > 0.0 { vj += wp_fn(@fa).x * det2 * @fm; } near += (sat(vj / cw) * Dj.y *'), (m) => {
    const g = m.groups;
    const rest = m[0].slice(m[0].indexOf('near'));
    return `if j == 0 && ${g.fn} > 0.0 && Dj.y > 0.0 { let spd_r = ${BOUND} * abs(det2) * ${g.fm}; if vj + spd_r > 0.0 && vj - spd_r < cw { vj += wp_fn(${g.fa}).x * det2 * ${g.fm}; } }\n ${rest}`;
  });
  one(
    T(
      'var fu = 0.0; if j == 0 && @fn > 0.0 { fu = wp_fn(@fa).x * det2 * @fm; } nU += (sat((Dj.x + (@c0 + fu) * @e + #) / @w) * min(Dj.y * R,',
    ),
    (m) => {
      const g = m.groups,
        b = f(+m[6]),
        rest = m[0].slice(m[0].indexOf('nU'));
      return `var fu = 0.0; if j == 0 && ${g.fn} > 0.0 && Dj.y > 0.0 { let spd_e = ${g.e}; let spd_c = ${g.c0}; let spd_r = ${BOUND} * abs(det2) * ${g.fm}; if spd_e > 0.0 && Dj.x + (spd_c + spd_r) * spd_e + ${b} > 0.0 && Dj.x + (spd_c - spd_r) * spd_e + ${b} < ${g.w} { fu = wp_fn(${g.fa}).x * det2 * ${g.fm}; } }\n ${rest}`;
    },
  );
  one(T('let tk = @t; nD += sat((Dk.x + mix(tk.x, tk.y, wisp) * amp * @e + #) / @w) * min(Dk.y * R,'), (m) => {
    const g = m.groups,
      b = f(+m[3]),
      rest = m[0].slice(m[0].indexOf('nD'));
    return `var tk = vec2f(0); { let spd_r = ${BOUND} * abs(amp) * ${g.e}; if Dk.y > 0.0 && spd_r > 0.0 && Dk.x + spd_r + ${b} > 0.0 && Dk.x - spd_r + ${b} < ${g.w} { tk = ${g.t}; } }\n ${rest}`;
  });
  need(n === 3, 'light taps changed');
  return s;
}
