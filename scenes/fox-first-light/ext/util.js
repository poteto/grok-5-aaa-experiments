export function sub(code, a, b) {
  if (!code.includes(a)) throw new Error('splice target missing: ' + a.slice(0, 120));
  return code.replace(a, () => b);
}
export function trySub(code, a, b) {
  return code.includes(a) ? code.replace(a, () => b) : code;
}

export function wrapFn(code, name, body) {
  const m = new RegExp(`fn\\s+${name}\\s*\\(([^)]*)\\)\\s*->\\s*([^{]+?)\\s*\\{`).exec(code);
  if (!m) throw new Error('no fn ' + name);
  return (
    code.slice(0, m.index) +
    `fn ${name}_0` +
    code.slice(m.index + m[0].indexOf('(')) +
    `\nfn ${name}(${m[1]}) -> ${m[2]} { ${body} }\n`
  );
}
