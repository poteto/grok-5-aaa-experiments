//

/*                                                            */
function close(s, i) {
  let d = 0;
  for (let j = s.indexOf('{', i); j >= 0 && j < s.length; j++) {
    const c = s[j];
    if (c === '{') d++;
    else if (c === '}' && !--d) return j + 1;
  }
  return -1;
}
/*                                                                                                                        */
function drop(s, head, chain = false, repl = '') {
  const i = s.indexOf(head);
  if (i < 0) return s;
  const e = close(s, i + head.length - 1);
  if (e < 0) return s;
  let rest = s.slice(e);
  if (chain) {
    const m = /^\s*else\s+/.exec(rest);
    if (!m) return s;
    rest = rest.slice(m[0].length);
  }
  return s.slice(0, i) + repl + rest;
}
function empty(s, name) {
  const i = s.indexOf(`fn ${name}(`);
  if (i < 0) return s;
  const a = s.indexOf('{', i),
    e = close(s, a);
  return e < 0 ? s : s.slice(0, a + 1) + s.slice(e - 1);
}

export function trim(code) {
  code = empty(code, 'hTender');
  //
  for (let n = 0; n < 3; n++) {
    code = drop(code, 'if (mid == 3u || mid == 21u) {');
    code = drop(code, 'if (mid == 5u || mid == 16u) {');
  }
  code = drop(code, 'if (metal) {', true);
  code = drop(code, 'if (steel) {', true);
  code = drop(code, 'if (steel) {', true);
  code = code.replace(
    /\} else if \(mid == 3u && sub != 2u && wmF > 0\.0\) \{[\s\S]*?\n\}(\n\} else if \(mid == 1u)/,
    '}$1',
  );
  //
  code = code.replace(/if \(tg == \d+u \|\| tg == \d+u\) \{ wbDoor\([^)]*\); return; \}/, '');
  code = drop(code, 'if (tender) { wbTender(', true);
  code = drop(code, 'else if (tg == 58u || tg == 60u || tg == 59u) {');
  return code;
}

/*                                                                                                                               */
export function oneEnv(code) {
  const i = code.indexOf('fn hlEnv('),
    j = code.indexOf('fn hlShade('),
    e = j < 0 ? -1 : close(code, j);
  if (i < 0 || e < 0 || i > j) return null;
  let s = code.slice(i, e);
  const need = [
    'hNeutral(envSpec(p, R, r) * Li.eg, 0.6)',
    'let e = hLum(envSpec(p, R, r)) * Li.eg;',
    'hNeutral(envSpec(p, Rc, cr), 0.8)',
    'e = hlEnv(p, Rc, cr, gm.ao);',
    'let base = 1.0 - gm.cov;',
  ];
  if (need.some((n) => !s.includes(n)) || s.split('envSpec(').length !== 4) return null;
  s = s
    .replace('envSpec(p, R, r) * Li.eg', 'hqE0 * Li.eg')
    .replace('hLum(envSpec(p, R, r))', 'hLum(hqE0)')
    .replace('envSpec(p, Rc, cr)', 'hqE1')
    .replace('e = hlEnv(p, Rc, cr, gm.ao);', 'hqE0 = hqE1; e = hlEnv(p, Rc, cr, gm.ao);');
  return code.slice(0, i) + s + code.slice(e);
}
