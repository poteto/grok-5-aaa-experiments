//
//
//
const off = (e, v = '0.0') => `select(${e}, ${v}, gcOn())`;
const share = (d, a) => `gcDir = saturate(1.8 * lum(${d}) / max(lum(${d}) + lum(${a}), 1e-6));`;

export function patchForest(code, swap) {
  let s = code;
  const R = (a, b, tag) => {
    s = swap(s, a, b, 'canopy.' + tag);
  };
  const O = (a, b, tag) => {
    if (typeof a === 'string' ? s.includes(a) : a.test(s)) R(a, b, tag);
  };
  //
  if (s.includes('acc[b * 3 + s] = tv * select(')) {
    R(/acc\[b \* 3 \+ s\] = (tv \* select\([^;]*\));/, 'acc[b * 3 + s] = gcCache(base.xz + off, hh, tv, $1);', 'cache');
    return (
      s +
      '\nfn gcCache(q: vec2f, h: f32, tv: f32, old: f32) -> f32 { let L = gcAt(q, h); return mix(old, tv * min(L.t * giU[56].y, 1.2), L.w * giU[57].y); }\n'
    );
  }
  //
  //
  O(
    /(fn cvAmb\w*\s*\(p: vec3f, n: vec3f\) -> vec3f \{\s*return\s*)(groundAmbient\w*\s*\([^;]*?\)\)),?/,
    '$1gcGround(p.xz, 1.0, $2)',
    'cover',
  );
  O(
    /o\.l = vec4f\(\s*(groundAmbient\w*\s*\(I\.a\.xyz \+ vec3f\(0\.0, 0\.25, 0\.0\), up, up\)) \*/,
    'o.l = vec4f(gcGround(I.a.xz, 1.0, $1) *',
    'cover2',
  );
  if (s.includes('s *= 1.0 - 0.8 * c.x;'))
    R(
      /(groundAmbient\w*\s*\(pc, gn, gn\)) \* c\.y \* \(1\.0 \+ 0\.8 \* c\.z\) \+ frame\.sunE\.rgb \* 0\.03 \* d\.y \* \(1\.0 - saturate\(s \* 1\.5\)\)/,
      (m, g) => `select(${m}, gcGround(pc.xz, 1.0, ${g}), gcOn())`,
      'floor',
    );
  O(
    'let A = amb * (1.0 + 0.8 * deepK) + fill;',
    'let A = select(amb * (1.0 + 0.8 * deepK) + fill, gcGround(i.a.xz, 1.0, amb), gcOn());',
    'bank',
  );
  if (!s.includes('fn xmApply(')) return s;
  //
  R(
    /o \*= exp2\(st \+ g \+ ([^;]*?)\) \* (vec3f\([^;]*\));/,
    `o *= select(exp2(st + g + $1) * $2, vec3f(gcMass(g)), gcOn());`,
    'mass',
  );
  R('let y1 = lum(o) / E;', 'let y1 = lum(o) / E; let gcF = select(1.0, 0.0, gcOn());', 'open0');
  R(/o \+= (vec3f\(1\.25, 0\.95, 0\.7\)[^;]*);/, 'o += $1 * gcF;', 'openL');
  R(/o \+= (tint \* E[^;]*);/, 'o += $1 * gcF;', 'openC');
  R(/= xmTree\(|, xmTree\(/g, (m) => m.replace('xmTree(', 'xmTreeG('), 'tree');
  R(
    'fn xmApply(c: vec3f, m: vec4f, larch: bool, form: f32, rel: f32) -> vec3f {',
    `var<private> gcDir: f32 = 0.5; var<private> gcG: f32;
// a gain on the direct share of the colour
fn gcD1(g: f32) -> f32 { return select(g, mix(1.0, g, gcDir), gcOn()); }
// g: fitted level of the species on direct sun. The authored mass shading and per-shot trims are gone;
// the solved stand light shapes direct sun and each shot's cloud openings place it.
fn gcMass(g: f32) -> f32 { return exp2((g + gcG) * gcDir); }
fn xmApply(c: vec3f, m: vec4f, larch: bool, form: f32, rel: f32) -> vec3f {
  if (!gcOn() || m.y < 50.0) { return xmApply0(c, m, larch, form, rel); }
  let q = floor(m.y / 100.0); gcG = (m.y - q * 100.0 - 50.0) / 8.0;
  if (giU[57].z > 0.5 && giU[57].z < 5.5) { return vec3f(m.x, gcG, m.z); }
  return xmApply0(c, vec4f(m.x, (q - 1.0) / 100.0 - 1.0, m.zw), larch, form, rel);
}
fn xmTreeG(p: vec3f, h: f32, sunv: f32) -> vec4f {
  let m = xmTree(p, h, sunv); if (!gcOn()) { return m; }
  var g = gcStand(p.xz); var x = m.x; var z = m.z;
  let d = giU[57].z;
  if (d > 0.5 && d < 5.5) { let S = gcCol(p.xz); var c = vec3f(0.3 + S.x * 0.2);
    if (d > 1.5) { c = vec3f(sqrt(S.y)); } if (d > 2.5) { c = vec3f(S.z * 0.4); } if (d > 4.5) { c = vec3f(S.w); }
    x = c.x; g = c.y; z = c.z; }
  return vec4f(x, (1.0 + round((clamp(m.y, -1.0, 1.0) + 1.0) * 100.0)) * 100.0 + clamp(g, -4.9, 4.9) * 8.0 + 50.0, z, m.w);
}
fn xmApply0(c: vec3f, m: vec4f, larch: bool, form: f32, rel: f32) -> vec3f {`,
    'apply',
  );
  if (s.includes('fn x_leaf_bcrown(')) {
    R(
      'a += frame.sunE.rgb * alb * (0.03 * lift) * (1.0 - 0.5 * far);',
      `a += frame.sunE.rgb * alb * (0.03 * ${off('lift')}) * (1.0 - 0.5 * far);`,
      'bLift',
    );
  }
  O('a * (0.85 + 0.3 * st.z)', `a * ${off('0.85 + 0.3 * st.z', '1.0')}`, 'stand');
  O('xa * (0.85 + 0.3 * st.z)', `xa * ${off('0.85 + 0.3 * st.z', '1.0')}`, 'stand');
  O('return mix(1.0, max(v, 0.3), k);', 'return gcD1(mix(1.0, max(v, 0.3), k));', 'crisp');
  //
  if (s.includes('struct FT {') && s.includes('let son = ')) {
    R(
      'let am = F.amb.rgb * mix(F.lo.rgb, vec3f(1.0), u)',
      'let gcL = gcGap(gcResp(gcAt(T.p.xz + rel + eh * env * 0.5, max(yN, 0.0) * H), select(0.33, 0.6, larch) * lum(seamSky(larch, T.nb2.y * fu.k[5].z)), larch), u);\n  let am = gcSky(gcL, F.amb.rgb * mix(F.lo.rgb, vec3f(1.0), u))',
      'gInd',
    );
    R(
      'var sky = mix(amE, vec3f(lum(amE)), select(0.6, 0.75, larch));',
      `var sky = mix(amE, vec3f(lum(amE)), select(${off('0.6', '0.25')}, 0.75, larch));`,
      'gScat',
    );
    R(/let dim = ([^;]*);/, `let dim = ${off('$1')};`, 'gDim');
    R(/let vf = (T\.st\.x[^;]*);/, `let vf = ${off('$1')};`, 'gFill');
    R('O.l2 = vec4f(V, 0.85 + 0.3 * T.st.z);', `O.l2 = vec4f(V, ${off('0.85 + 0.3 * T.st.z', '1.0')});`, 'gSky');
    R(
      /\{ let g = (fu\.k\[\d+\]\.\w); Am \*= vec3f\(1\.0 - 0\.06 \* g, 1\.0, 1\.0 \+ 0\.3 \* g\)/,
      `{ let g = ${off('$1')}; Am *= vec3f(1.0 - 0.06 * g, 1.0, 1.0 + 0.3 * g)`,
      'gCool',
    );
    R('var col = D + Am;', `var col = D + Am; ${share('D', 'Am')}`, 'gDir');
    R('if (!larch) { col *= i.l2.x; }', 'if (!larch) { col *= gcD1(i.l2.x); }', 'gGrp');
    O('col = cwFade(col, i.cw.y) * i.cw.x;', `col = cwFade(col, i.cw.y) * ${off('i.cw.x', '1.0')};`, 'cwG');
    O(
      'var c_ = col * i.cw.x * max(v_, 0.3);',
      `var c_ = col * ${off('i.cw.x', '1.0')} * gcD1(max(v_, 0.3));`,
      'gCrisp',
    );
    R(
      '+ vec3f(lum(E0)) * vec3f(0.9, 1.0, 1.15) * 0.05)',
      `+ ${off('vec3f(lum(E0)) * vec3f(0.9, 1.0, 1.15) * 0.05', 'ambientAvg(i.l0.xyz)')})`,
      'gBark',
    );
  }
  //
  if (s.includes('let sh = s2sh(F, u,')) {
    const isl = s.includes('fn fcX(') ? 'isL()' : '(sp == 0u)',
      host = `select(${isl === 'isL()' ? '0.25' : '0.55'}, ${isl === 'isL()' ? '0.5' : '0.7'}, ${isl})`;
    R(
      'let am = F.amb.rgb * mix(F.lo.rgb, vec3f(1.0), u);',
      `let gcL = gcGap(gcResp(gcAt(T.p.xz + rel, mix(min(T.ln.w, 0.6) * 0.8, 0.95, u) * T.p.w), ${host} * sqrt(lum(seamSky(${isl}, T.nb2.y))), ${isl}), u);\n  let am = gcSky(gcL, F.amb.rgb * mix(F.lo.rgb, vec3f(1.0), u));`,
      'cInd',
    );
    R('if (T.nb2.z > 0.0) { let vf', 'if (T.nb2.z > 0.0 && !gcOn()) { let vf', 'cFill');
    if (s.includes('fn fcX(')) {
      //
      O(
        /O\.a = vec4f\(xa \* fcD\[0\]\.y \* j \*/,
        `O.a = vec4f(xa * fcD[0].y * ${off('j', 'sqrt(max(j, 0.2))')} *`,
        'cJ',
      );
      R('var col = d + am;', `var col = d + am; ${share('d', 'am')}`, 'cDir');
      O(
        /let al = (f32\(\(ap >> 4u\) & 15u\) \/ 15\.0); let ad = ([^;]*);/,
        `let al = ${off('$1')}; let ad = ${off('$2', '1.0')};`,
        'cAsc',
      );
      O(
        /let tv = (tg \* \(1\.0 \+ [0-9.]+ \* ascGrp\(T\.p\.xz\)\)); let ck = ([^;]*);/,
        `let tv = ${off('$1', '1.0')}; let ck = $2;`,
        'cGrp',
      );
      O('if (!cs1 && ap > 4095u) { let gs', 'if (!cs1 && ap > 4095u && !gcOn()) { let gs', 'cFake');
    } else R('col = xd + xa;', `col = xd + xa; ${share('xd', 'xa')}`, 'sDir');
  }
  //
  if (s.includes('let A = cfT[ii * 5u];')) {
    //
    const many = s.split('let macroK = ').length > 2,
      R = (a, b, tag) => {
        s = swap(s, many && a instanceof RegExp ? new RegExp(a.source, 'g') : a, b, 'canopy.' + tag);
      };
    R(/larch\) \* S\.x;/, `larch) * ${off('S.x', '1.0')};`, 'fGain');
    R(
      /let macroK = (max\(0\.3,[^;]*?) \* (cfU\[2\]\.z|[0-9.]+);/,
      `let gcA = gcResp(gcAt(A.xz, H * 0.75), select(0.6, 0.9, larch), larch);
  let macroK = ${off('$1', '1.0')} * $2;`,
      'fMacro',
    );
    R('ambientAvg(smp) *', 'gcSky(gcA, ambientAvg(smp)) *', 'fInd');
    R(
      /am \*= (max\(0\.3, mix\(1\.0, C\.z[^)]*\)\)) \* (\(1\.0 \+ [^;]*?\(1\.0 - sun\)\))/,
      `am *= $1 * ${off('$2', '1.0')}`,
      'fSky',
    );
    R(/let vf = (max\(S\.w[^;]*);/, `let vf = ${off('$1')};`, 'fFill');
    R(
      /var xc = \(mix\(i\.lo\.rgb, i\.hi\.rgb, lit\) \* outside \+ i\.am\.rgb \* sky\) \* (\w+);/,
      `var xc = (mix(i.lo.rgb, i.hi.rgb, lit) * outside + i.am.rgb * sky) * $1; ${share('mix(i.lo.rgb, i.hi.rgb, lit) * outside', 'i.am.rgb * sky')}`,
      'fDir',
    );
  }
  return s;
}
