//
//

const lit = (v) => {
  const s = String(Math.fround(+v));
  return `(${/[.e]/.test(s) ? s : s + '.0'})`;
};
//
export const fixed = (W, vals) =>
  W.replace(/frame\.envP\[(\d)\]\.([xyzw])/g, (m, i, c) => {
    const n = i * 4 + 'xyzw'.indexOf(c);
    return n && n < vals.length ? lit(vals[n]) : m;
  });

const end = (s, i, o = '{', c = '}') => {
  let d = 0;
  for (let j = s.indexOf(o, i); j < s.length; j++) {
    if (s[j] === o) d++;
    else if (s[j] === c && !--d) return j;
  }
  return -1;
};
const args = (s) => {
  const r = [];
  let d = 0,
    a = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[') d++;
    else if (c === ')' || c === ']') d--;
    else if (c === ',' && !d) {
      r.push(s.slice(a, i).trim());
      a = i + 1;
    }
  }
  r.push(s.slice(a).trim());
  return r;
};
const calls = (s, re) => {
  const out = [];
  let m;
  re.lastIndex = 0;
  while ((m = re.exec(s))) {
    const i = m.index + m[0].length,
      j = end(s, i - 1, '(', ')');
    out.push({ n: m[1], a: m.index, b: j + 1, v: args(s.slice(i, j)) });
  }
  return out;
};
const splice = (s, L) => {
  for (const [a, b, t] of L.sort((p, q) => q[0] - p[0])) s = s.slice(0, a) + t + s.slice(b);
  return s;
};
const fns = (s) =>
  [...s.matchAll(/\bfn\s+(\w+)\s*\(/g)].map((m) => {
    const a = s.indexOf('{', m.index);
    return { n: m[1], a, b: end(s, a) };
  });
const P = '(?<![\\w.])';

//
function share(s) {
  const E = [];
  for (const f of fns(s)) {
    const t = s.slice(f.a, f.b);
    if (!/ow(ClipB|MotionB|Clip)\(/.test(t)) continue;
    const L = calls(t, new RegExp(P + '(owClipB|owMotionB|owClip)\\(', 'g')).map((c) => ({
      ...c,
      k: c.n === 'owClip' ? c.v[0] : c.v[c.v.length - 1],
    }));
    if (L.length < 2 || L.some((c) => c.k !== L[0].k || !/^[\w.]+$/.test(c.k))) continue;
    const root = L[0].k.split('.')[0],
      rest = t.slice(L[0].a, L[L.length - 1].b);
    if (
      new RegExp(`${P}${root}(\\.[\\w.]+)?\\s*[-+*/]?=[^=]|${P}(let|var)\\s+${root}\\b|${P}(for|loop|while)\\b`).test(
        rest,
      )
    )
      continue;
    //
    const st = Math.max(t.lastIndexOf(';', L[0].a), t.lastIndexOf('{', L[0].a), t.lastIndexOf('}', L[0].a)) + 1;
    let d = 0;
    for (let i = 0; i < st; i++) d += t[i] === '{' ? 1 : t[i] === '}' ? -1 : 0;
    if (d !== 1 || /^\s*(if|else|switch|case|default)\b/.test(t.slice(st, L[0].a))) continue;
    L.forEach((c, i) => {
      const v = c.v,
        r =
          c.n === 'owMotionB'
            ? `owMotion0(${v[0]} + owS, ${v[1]} + owS)`
            : `(frame.viewProj * vec4f(${v[0]} + owS, 1.0))`;
      E.push([f.a + c.a, f.a + c.b, r]);
      if (!i)
        E.push([
          f.a + st,
          f.a + st,
          L.some((q) => q.n !== 'owClip')
            ? ` let owS = owMove(${c.k}); owKey = ${c.k}; owVal = owS;`
            : ` let owS = owMove(${c.k});`,
        ]);
    });
  }
  return splice(s, E);
}

//
function later(s) {
  const h = s.indexOf('-> JnV { var o: JnV; switch jnK.x {');
  if (h < 0) return s;
  const z = /\n\}\s*(?:o\.(ot|of)o = \1O; )?return o; \}/.exec(s.slice(h));
  if (!z) return s;
  const X = z[1],
    E = [];
  let n = 0;
  for (const f of fns(s)) {
    if (!/^jnV\d+$/.test(f.n)) continue;
    const t = s.slice(f.a, f.b),
      L = calls(t, new RegExp(P + '(owClipB|owClip|otClip|ofClip)\\(', 'g'));
    if (!L.length) continue;
    const c = L[0],
      pre = t.slice(0, c.a),
      post = t.slice(c.b),
      o = /(\w+)\.pos = $/.exec(pre);
    if (L.length > 1 || /[^\w\s.]/.test(c.v[c.n === 'otClip' ? 0 : c.v.length - 1]) || /\b(for|loop|while)\b/.test(t))
      return s;
    if (
      o
        ? new RegExp(`${P}${o[1]}\\.pos\\b`).test(post) ||
          (post.match(/\breturn\b[^;]*;/g) || []).some((r) => r !== `return ${o[1]};`)
        : !/return \w+\($/.test(pre) || /\breturn\b/.test(post)
    )
      return s;
    if (X && new RegExp(`\\b${X}O\\b`).test(t)) return s;
    const [k, p] = c.n === 'otClip' ? c.v : c.n === 'owClipB' ? [c.v[1], c.v[0]] : [c.v[0], c.v[0]];
    E.push([f.a + c.a, f.a + c.b, `owLater(${k}, ${p}, ${/^o[tf]/.test(c.n) ? 2 : 1})`]);
    n++;
  }
  if (n < 2) return s;
  const at = h + z.index + 2;
  E.push([
    at,
    at + z[0].length - 2,
    ` if (owLM > 0) { let m = owMove(owLK); o.pos = frame.viewProj * vec4f(owLP + m, 1.0);${X ? ` if (owLM > 1) { o.${X}o = m; }` : ''} } return o; }`,
  ]);
  return (
    splice(s, E) +
    '\nvar<private> owLK: vec3f; var<private> owLP: vec3f; var<private> owLM: i32;\nfn owLater(k: vec3f, p: vec3f, m: i32) -> vec4f { owLK = k; owLP = p; owLM = m; return vec4f(0.0); }\n'
  );
}

//
function again(s) {
  const h = s.indexOf('var o: SwV; o.k = k;');
  if (h < 0) return s;
  const a = s.indexOf('switch k {', h),
    b = end(s, a) + 1;
  if (a < 0 || !/^\s*swF = swH\(swP\);/.test(s.slice(b))) return s;
  const E = [];
  let n = 0;
  for (const f of fns(s)) {
    if (!/^(swv\d+|fClip)$/.test(f.n)) continue;
    const t = s.slice(f.a, f.b);
    if (/ow(At|Move|MotionB|MoveC|Back\w*)\(/.test(t)) return s;
    for (const c of calls(t, new RegExp(P + '(owClipB|owClip)\\(', 'g'))) {
      E.push([f.a + c.a, f.a + c.b, `owAsk(${c.v[0]}, ${c.v[c.v.length - 1]})`]);
      n++;
    }
  }
  if (n < 3) return s;
  let R = '';
  for (const m of s.matchAll(/var<private>\s+(\w+)\s*(?::\s*(\w+)\s*)?(?:=\s*([^;]*))?;/g)) {
    if (/^ow/.test(m[1])) continue;
    if (m[2]) R += `${m[1]} = ${m[3] || m[2] + '()'}; `;
    else if (!/^array/.test(m[3] || '')) return s;
  }
  E.push([
    a,
    b,
    `loop { owAI = 0; if (owAN > 0) { ${R}} ${s.slice(a, b)} if (owAI <= owAN || owAN >= 10) { break; } owAV[owAN] = owMove(owAK); owAN++; }`,
  ]);
  return (
    splice(s, E) +
    `
var<private> owAV: array<vec3f, 10>; var<private> owAK: vec3f; var<private> owAN: i32; var<private> owAI: i32; var<private> owAL: vec3f = vec3f(1e9);
fn owAsk(p: vec3f, k: vec3f) -> vec4f {
  if (any(k != owAL) || owAI == 0) { owAL = k; owAI++; if (owAI == owAN + 1) { owAK = k; } }
  return frame.viewProj * vec4f(p + owAV[min(owAI, 10) - 1], 1.0);
}
`
  );
}

export function fewer(s0) {
  if (!/owClipB\(|owMotionB\(|-> JnV \{|-> SwV \{|let cc = owClip\(p\);/.test(s0) || s0.includes('/*')) return s0;
  const s1 = s0.replace(/\/\/[^\n]*/g, '');
  let s = s1;
  s = later(s);
  s = again(s);
  s = share(s);
  //
  if (s.includes('let cc = owClip(p);') && s.includes('let c = wReflect2(p, R0,') && s.split('wReflect2(').length === 3)
    s =
      s
        .replace('let cc = owClip(p);', 'let cc = owClip(p); owCC = cc;')
        .replace('let c0 = owClip(p);', 'let c0 = owCC;') + '\nvar<private> owCC: vec4f;\n';
  return s === s1 ? s0 : s;
}
