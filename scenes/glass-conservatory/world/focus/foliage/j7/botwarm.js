const CALL = /\bfolPrev\s*\(/g;
const depthAt = (s, i) => {
  let d = 0;
  for (let k = 0; k < i; k++) {
    if (s[k] === '{') d++;
    else if (s[k] === '}') d--;
  }
  return d;
};
function body(src, name) {
  const m = new RegExp(`fn\\s+${name}\\s*\\(\\s*(\\w+)\\s*:\\s*SurfaceIn\\s*,?\\s*\\)\\s*->\\s*Surface\\s*\\{`).exec(
    src,
  );
  if (!m) return null;
  let d = 1,
    i = m.index + m[0].length;
  const o = i;
  for (; i < src.length && d; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') d--;
  }
  return d ? null : { arg: m[1], body: src.slice(o, i - 1), start: m.index, o, end: i };
}
function split(l, shared) {
  let src = (l.surface || '').replace(/\/\/[^\n]*/g, '');
  if ((src.match(CALL) || []).length !== 1 || /\/\*/.test(src)) return null;
  const name = `fol${l.id}Surface`;
  let f = body(src, name);
  if (!f) return null;
  const w = /^\s*(var q = si; q\.col\.a = [^;]*; \w+ = q\.col\.a;) return (\w+)\(q\);\s*$/.exec(f.body);
  if (w) {
    const g = body(src, w[2]);
    if (!g || g.end > f.start || /\bq\b/.test(g.body)) return null;
    src =
      src.slice(0, g.start) +
      src.slice(g.end, f.start) +
      `fn ${name}(si: SurfaceIn) -> Surface { ${w[1]} let ${g.arg === 'si' ? 'botSi' : g.arg} = q;${g.arg === 'si' ? g.body.replace(/(?<![.\w])si\b/g, 'botSi') : g.body}}` +
      src.slice(f.end);
    f = body(src, name);
  }
  const m = /(?:(let|var)\s+(\w+)\s*(?::\s*Surface\s*)?=|return)\s*folPrev\s*\(\s*(\w+)\s*\)\s*;/.exec(f.body);
  if (!m || depthAt(f.body, m.index) !== 0) return null;
  const pre = f.body.slice(0, m.index),
    post = f.body.slice(m.index + m[0].length);
  if (pre.trim() && !/[;}]\s*$/.test(pre)) return null;
  for (const g of shared) if (new RegExp(`(?<![.\\w])${g}\\b`).test(pre)) return null;
  const own = [...src.matchAll(/var\s*<\s*private\s*>\s*(\w+)/g)].map((x) => x[1]);
  for (const g of own)
    if (
      new RegExp(
        `(?<![.\\w])${g}(\\s*\\.\\s*\\w+)*\\s*(\\[[^\\]]*\\])?\\s*([-+*/%&|^]=|\\+\\+|--)|(?<![.\\w])${g}[^;=]*=[^;]*(?<![.\\w])${g}\\b|&\\s*${g}\\b`,
      ).test(pre)
    )
      return null;
  const fns = [...src.matchAll(/fn\s+(\w+)\s*\(/g)].map((x) => x[1]).filter((n) => n !== name);
  const rest = src.slice(0, f.start) + src.slice(f.end);
  if (
    fns.some((n) => new RegExp(`\\b${n}\\s*\\(`).test(pre)) &&
    [...own, ...shared].some((g) =>
      new RegExp(`(?<![.\\w])${g}(\\s*\\.\\s*\\w+)*\\s*(\\[[^\\]]*\\])?\\s*[-+*/%]?=(?!=)`).test(rest),
    )
  )
    return null;
  let early = '',
    k = 0;
  const re = /\breturn\b/g;
  let r;
  while ((r = re.exec(pre))) {
    let e = r.index,
      d = 0;
    for (; e < pre.length; e++) {
      const c = pre[e];
      if (c === '(') d++;
      else if (c === ')') d--;
      else if (c === ';' && !d) break;
    }
    if (e >= pre.length) return null;
    early += pre.slice(k, r.index) + '{ return; }';
    k = e + 1;
    re.lastIndex = k;
  }
  early += pre.slice(k);
  const take = m[1] ? `${m[1]} ${m[2]} = botPrevOut;` : 'return botPrevOut;';
  return `${rest}\nfn botPre${l.id}(${f.arg}: SurfaceIn) {${early} botPrevIn = ${m[3]}; botPrevOn = true; }\nfn ${name}(${f.arg}: SurfaceIn) -> Surface {${pre}${take}${post}}\n`;
}
export function sharePrev(m, layers) {
  if (!m?.wgsl) return null;
  const shared = [
    'folSpec',
    'folTilt',
    'folN',
    'folOccK',
    'folWho',
    ...[...m.wgsl.matchAll(/var\s*<\s*private\s*>\s*(\w+)/g)].map((x) => x[1]),
  ];
  const S = layers.map((l) => (l.share === false ? null : split(l, shared)));
  if (!S.some(Boolean)) return null;
  return { S, layers: layers.map((l, i) => (S[i] ? { ...l, surface: S[i] } : l)) };
}

export function joinPrev(out, layers, S) {
  const k = out.wgsl.lastIndexOf('folWho = 0;');
  if (k < 0) return null;
  const head = out.wgsl.slice(0, k),
    tail = out.wgsl.slice(k);
  const pick = layers
    .map((l, i) => `if (${l.claim}) { folWho = ${i + 1}; return fol${l.id}Surface(si); }`)
    .join('\n  ');
  if (!tail.includes(pick) || !tail.includes('return folPrev(si);')) return null;
  const sel = layers
    .map(
      (l, i) =>
        `${i ? 'else ' : ''}if (${l.claim}) { folWho = ${i + 1}; botPrevOn = false;${S[i] ? ` botPre${l.id}(si);` : ''} }`,
    )
    .join('\n  ');
  const run = layers.map((l, i) => `if (folWho == ${i + 1}) { return fol${l.id}Surface(si); }`).join('\n  ');
  const body = `botPrevIn = si; botPrevOn = true;\n  ${sel}\n  if (botPrevOn) { botPrevOut = folPrev(botPrevIn); }\n  ${run}\n  return botPrevOut;`;
  return {
    ...out,
    wgsl:
      head +
      tail.replace(pick, () => body).replace('return folPrev(si);', '') +
      '\nvar<private> botPrevIn: SurfaceIn; var<private> botPrevOut: Surface; var<private> botPrevOn: bool;\n',
  };
}
