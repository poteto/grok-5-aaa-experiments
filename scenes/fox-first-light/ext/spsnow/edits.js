const close = (s, o) => {
  let j = o + 1,
    d = 1;
  while (d && j < s.length) {
    const c = s[j++];
    if (c === '{') d++;
    else if (c === '}') d--;
  }
  return d ? -1 : j;
};
const need = (c, m) => {
  if (!c) throw new Error(m);
  return c;
};
const rep = (s, a, b) => {
  need(s.includes(a), 'lacks ' + a.slice(0, 40));
  return s.split(a).join(b);
};
function block(s, head, last) {
  const i = last ? s.lastIndexOf(head) : s.indexOf(head);
  need(i >= 0, 'lacks ' + head.slice(0, 40));
  const o = i + head.length - 1,
    e = close(s, o);
  need(e > 0, 'open block');
  return { i, o, e, b: s.slice(o + 1, e - 1) };
}
const lit = (v) => {
  const s = String(v);
  return '(' + (/[.e]/.test(s) ? s : s + '.0') + 'f)';
};

export function foldRelief(s, keys, vals) {
  need(keys[0] === 'k' && vals[0] > 0, 'relief off');
  const at = new Map(keys.map((k, i) => [k, lit(vals[i])]));
  s = s.replace(/fn bs_(\w+)\(\) -> f32 \{ return bsP\d\.[xyzw]; \}/g, (m, k) => {
    need(at.has(k), 'unknown ' + k);
    return '';
  });
  s = s.replace(/\bbs_(\w+)\(\)/g, (m, k) => at.get(k) || m);
  s = rep(s, 'bsP1 = bs_par(1); bsP2 = bs_par(2); bsP3 = bs_par(3); bsP4 = bs_par(4);', '');
  s = rep(s, 'bsP0 = bs_par(0);', '');
  need(/fn ex_pwsoft_data\(/.test(s), 'no metering switch');
  s = rep(s, 'if (bsP0.x > 0.0) {', 'if (ex_pwsoft_data(0).x > 0.0) {');
  need(!/\bbsP\d\b/.test(s.replace(/var<private> bsP\d: vec4f;/g, '')), 'other use of relief values');
  return s;
}

export function deadTrans(s) {
  const Z = '(1.0 - saturate(ex_rsnow_data(0).x * rs_bleed()))';
  const B = block(s, 'if (sss > 0.0 && !unlit) {');
  need(
    B.b.includes('let tf = optTrans(max(pathF, 0.004), comp) * (1.0 - fvis) * sv.sharp * driftVis;') &&
      B.b.includes(`(tf * 0.7 + td * 0.6 * ${Z})`) &&
      B.b.includes(`direct += ${Z} * E * optTrans(0.015, comp)`),
    'trans',
  );
  need((B.b.match(/direct/g) || []).length === 2, 'trans body');
  return s.slice(0, B.i) + `if (sss > 0.0 && !unlit && (${Z} > 0.0 || fvis < 1.0)) {` + s.slice(B.o + 1);
}
