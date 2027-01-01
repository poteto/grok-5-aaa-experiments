// Finds wrappers of of_material that reach the wrapped material from more than one place. Drivers copy the
//
//
function close(s, open) {
  let d = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') d++;
    else if (s[i] === '}' && !--d) return i;
  }
  return -1;
}
const bare = (s) => String(s || '').replace(/\/\/[^\n]*/g, '');
function fns(s) {
  const F = new Map(),
    re = /fn\s+(\w+)\s*\(\s*\w+\s*:\s*MkIn\b[^)]*\)\s*->\s*MkOut\s*\{/g;
  let m;
  while ((m = re.exec(s))) {
    const a = m.index + m[0].length - 1,
      b = close(s, a);
    if (b > 0 && !F.has(m[1])) F.set(m[1], s.slice(a + 1, b));
  }
  return F;
}

/*                                */
export function doubled(src, more = '', orig = '') {
  const F = fns(bare(src) + '\n' + bare(more));
  if (!F.has('of_material')) return [];
  const edges = new Map(
    [...F].map(([k, f]) => [k, [...f.matchAll(/\b(\w+)\s*\(/g)].map((q) => q[1]).filter((n) => F.has(n) && n !== k)]),
  );
  // the wrapped material: whatever now holds the body of the original of_material, and any renamed copy of it
  const was = (fns(bare(orig)).get('of_material') || '').trim().slice(-200);
  const named = (k) => /_(next|prev|base|inner)\w*$/.test(k);
  const memo = new Map(),
    out = [];
  const reach = (k) => {
    if (memo.has(k)) return memo.get(k);
    memo.set(k, null);
    const ways = edges.get(k).filter((e) => reach(e));
    let r = null;
    if (ways.length) r = new Set(ways.flatMap((e) => [...reach(e)]));
    else if (named(k) || (was && F.get(k).includes(was))) r = new Set();
    if (r) r.add(k);
    if (ways.length > 1) out.push({ fn: k, calls: [...new Set(ways)].join(', '), times: ways.length, reach: [...r] });
    memo.set(k, r);
    return r;
  };
  reach('of_material');
  return out;
}

globalThis[Symbol.for('of.oneCall')] = (src, more, orig) => {
  try {
    globalThis.__doubled = doubled(src, more, orig);
  } catch {}
  return src;
};
