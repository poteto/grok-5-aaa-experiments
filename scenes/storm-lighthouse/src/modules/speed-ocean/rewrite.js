export function rewrite(src, edits, tag = '') {
  const applied = [];
  for (const e of edits) {
    let out = src,
      ok = true;
    if (e.when && !e.when(src)) continue;
    for (const [a, b] of e.subs) {
      const hit = typeof a === 'string' ? out.includes(a) : a.test(out);
      if (!hit) {
        ok = false;
        break;
      }
      out = typeof a === 'string' ? out.replace(a, () => b) : out.replace(a, b);
    }
    if (ok && e.check && !e.check(out)) ok = false;
    if (ok) {
      src = out;
      applied.push(e.name);
    }
  }
  return { code: src, applied };
}
