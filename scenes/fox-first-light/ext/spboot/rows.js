const ACC =
  /^fn (ex_\w+_(data|store))\(i: i32\) -> vec4f \{ return (frame\.exd|exStore)\[(\d+) \+ clamp\(i, 0, (\d+)\)\]; \}$/;
const KNOB = /^fn (ex_\w+)\(\) -> f32 \{ return frame\.ex\[(\d+)\]\.([xyzw]); \}$/;
const STORE = '@group(0) @binding(8) var<storage, read> exStore: array<vec4f>;';
const SIZE = /\bexd: array<vec4f, (\d+)>,(\s*\};)/;
const BEGIN = '// ext begin\n',
  END = '// ext end\n';

const ODD = /\bexd\b|\bexStore\b|\bframe\.ex\b/,
  ID = /[A-Za-z_]\w*/g;
const ONE = /^fn (\w+)\([^)]*\)[^{]*\{[^{}]*\}$/;
const tidy = (s) =>
  s
    .replace(/\/\/[^\n]*/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n\s*/g, '\n')
    .trim();

export function rowsOf(code) {
  const a = code.indexOf(BEGIN),
    acc = new Map();
  if (a < 0) return { text: code, acc, size: 0 };
  const b = code.indexOf(END, a);
  if (b < 0 || code.indexOf(BEGIN, b) >= 0) return null;
  const pre = code.slice(0, a),
    post = code.slice(b + END.length);
  const keep = [],
    all = [];
  let store = false;
  for (const l of tidy(code.slice(a + BEGIN.length, b)).split('\n')) {
    const t = l;
    if (!t) continue;
    let m;
    if (t === STORE) {
      store = true;
      continue;
    }
    if ((m = ACC.exec(t))) {
      all.push({ name: m[1], kind: m[2], at: +m[4], n: +m[5] + 1, line: t });
      continue;
    }
    if ((m = KNOB.exec(t))) {
      all.push({ name: m[1], kind: 'knob', at: +m[2] * 4 + 'xyzw'.indexOf(m[3]), n: 1, line: t });
      continue;
    }
    keep.push(t);
  }
  const used = new Set();
  const note = (s) => {
    for (const m of s.matchAll(/\bex_\w+/g)) used.add(m[0]);
  };
  note(pre);
  note(post);
  const one = keep.map((t) => ONE.exec(t)?.[1] || null);
  const names = one.filter(Boolean);
  if (names.length) {
    const re = new RegExp('\\b(?:' + names.join('|') + ')\\b', 'g');
    for (const s of [pre, post]) for (const m of s.matchAll(re)) used.add(m[0]);
  }
  const note2 = (s) => {
    note(s);
    if (names.length) for (const m of s.matchAll(ID)) used.add(m[0]);
  };
  keep.forEach((t, i) => {
    if (!one[i]) note2(t);
  });
  for (let more = true; more;) {
    more = false;
    keep.forEach((t, i) => {
      if (one[i] && one[i] !== true && used.has(one[i])) {
        one[i] = true;
        note2(t);
        more = true;
      }
    });
  }
  const body = keep.filter((t, i) => !one[i] || one[i] === true).join('\n');
  if (ODD.test(body)) return null;
  const sz = SIZE.exec(pre);
  const head = sz
    ? pre.slice(0, sz.index) + 'exdN: array<vec4f, N>,' + sz[2] + pre.slice(sz.index + sz[0].length)
    : pre;
  if (ODD.test(head) || ODD.test(post)) return null;
  const sig = [];
  for (const q of all) {
    if (!used.has(q.name)) continue;
    if (q.kind === 'store' && !store) return null;
    acc.set(q.name, q);
    sig.push(q.name + ':' + q.n);
  }
  sig.sort();
  return { text: head + BEGIN + sig.join(' ') + '\n' + body + '\n' + END + post, acc, size: sz ? +sz[1] : 0 };
}

export function moveTo(code, R) {
  let ok = true,
    store = false;
  let c = code.replace(
    /^fn (ex_\w+)(\(i: i32\) -> vec4f|\(\) -> f32) \{ return (?:frame\.exd|exStore|frame\.ex)\[[^\n]*$/gm,
    (l, name) => {
      const q = R.acc.get(name);
      if (!q) {
        ok = false;
        return l;
      }
      if (q.kind === 'store') store = true;
      return q.line;
    },
  );
  if (!ok) return null;
  if (!store) c = c.replace(STORE + '\n', '');
  if (SIZE.test(c)) {
    if (!R.size) return null;
    c = c.replace(SIZE, (l, n, e) => `exd: array<vec4f, ${R.size}>,${e}`);
  }
  return c;
}
