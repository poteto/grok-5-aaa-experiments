const close = (s, i) => {
  let d = 0;
  for (; i < s.length; i++) {
    if (s[i] === '{') d++;
    else if (s[i] === '}' && !--d) return i;
  }
  return -1;
};

export function trim(s) {
  const tw = 'vec3 probe=engineEnvSpecular(R,rough);';
  if (
    s.includes(tw) &&
    s.includes('if(uEv[2].x>0.5){env=vec3(0.0);') &&
    (s.match(/\bprobe\b/g) || []).length === 2 &&
    (s.match(/\bpn\b/g) || []).length === 4 &&
    s.includes('vec3 pn=probe/ref*0.5;pn/=1.0 + luminance(pn)/ 3.0;') &&
    s.includes('else env=mix(env,pn*e.level*1.3,0.3);') &&
    (s.match(/engineEnvSpecular\(/g) || []).length === 3 &&
    (s.match(/\benvSpecular\(/g) || []).length === 2
  )
    s = s.replace(tw, 'vec3 probe=uEv[2].x>0.5?vec3(0.0):engineEnvSpecular(R,rough);');
  const defs = [];
  const re = /(?:^|\n)[ \t]*(?:float|int|bool|vec[234]|ivec[234]|mat[234])[ \t]+(pt\w+)\s*\([^;{)]*\)\s*\{/g;
  let m;
  while ((m = re.exec(s))) {
    const e = close(s, m.index + m[0].length - 1);
    if (e < 0) return s;
    defs.push({ n: m[1], a: m.index, b: e + 1 });
    re.lastIndex = e;
  }
  if (!defs.length) return s;
  const calls = (t) => new Set([...t.matchAll(/\b(pt\w+)\s*\(/g)].map((x) => x[1]));
  let rest = '',
    i = 0;
  for (const d of defs) {
    rest += s.slice(i, d.a);
    i = d.b;
    d.uses = calls(s.slice(d.a, d.b).replace(d.n, ''));
  }
  rest += s.slice(i);
  const live = new Set(),
    todo = [...calls(rest.replace(/\/\/[^\n]*/g, ''))];
  while (todo.length) {
    const n = todo.pop();
    if (live.has(n)) continue;
    live.add(n);
    for (const d of defs) if (d.n === n) todo.push(...d.uses);
  }
  let out = '';
  i = 0;
  for (const d of defs)
    if (!live.has(d.n)) {
      out += s.slice(i, d.a);
      i = d.b;
    }
  return out + s.slice(i);
}
