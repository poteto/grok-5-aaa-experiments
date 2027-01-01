export const STRIDE = 4096;

function entries(src, stage) {
  const out = [];
  const re = new RegExp(`@${stage}\\s+fn\\s+(\\w+)\\s*\\(([^)]*(?:\\)[^){]*)*?)\\)\\s*->\\s*([^{]+?)\\s*\\{`, 'g');
  for (const m of src.matchAll(re)) {
    let k = m.index + m[0].length,
      d = 1;
    const a = k;
    for (; k < src.length && d; k++) {
      if (src[k] === '{') d++;
      else if (src[k] === '}') d--;
    }
    if (d) return null;
    out.push({
      name: m[1],
      params: m[2].trim(),
      ret: m[3].trim(),
      body: src
        .slice(a, k - 1)
        .replace(/\/\/[^\n]*/g, '')
        .trim(),
      text: src.slice(m.index, k),
    });
  }
  return out;
}

function stmts(b) {
  const out = [];
  let d = 0,
    a = 0;
  for (let k = 0; k < b.length; k++) {
    const c = b[k];
    if (c === '{') d++;
    else if (c === '}') {
      d--;
      if (!d && !/^\s*else\b/.test(b.slice(k + 1))) {
        out.push(b.slice(a, k + 1).trim());
        a = k + 1;
      }
    } else if (c === ';' && !d) {
      out.push(b.slice(a, k + 1).trim());
      a = k + 1;
    }
  }
  if (b.slice(a).trim()) return null;
  return out.filter(Boolean);
}

export function mergeSource(src, pairs) {
  if (typeof src !== 'string' || /\bslM\w/.test(src) || pairs.length < 2) return null;
  const V = entries(src, 'vertex'),
    F = entries(src, 'fragment');
  if (!V || !F) return null;
  const vs = new Map(V.map((e) => [e.name, e])),
    fs = new Map(F.map((e) => [e.name, e]));
  const rings = /rings\s*:\s*array<vec4f\s*,\s*(\d+)u?>/.exec(src);
  if (!rings || +rings[1] > STRIDE) return null;
  let T = null,
    VF = null;
  const vcalls = [];
  for (const [v] of pairs) {
    const e = vs.get(v);
    if (!e) return null;
    const p = /^@location\(0\)\s*(\w+)\s*:\s*vec2f\s*(?:,\s*@builtin\(instance_index\)\s*(\w+)\s*:\s*u32)?$/.exec(
      e.params,
    );
    const c = /^return\s+(\w+)\(([^()]*)\)\s*;$/.exec(e.body);
    if (!p || !c || (T && T !== e.ret) || (VF && VF !== c[1])) return null;
    T = e.ret;
    VF = c[1];
    const args = c[2].split(',').map((s) => s.trim());
    const mapped = args.map((a) =>
      a === p[1] ? 'slMg' : p[2] && a === p[2] ? 'slMi' : /^(true|false|\d+u?)$/.test(a) ? a : null,
    );
    if (mapped.includes(null)) return null;
    vcalls.push(mapped);
  }
  if (vcalls.some((c) => c.length !== vcalls[0].length)) return null;
  const decl = new RegExp(`fn ${VF}\\(([^)]*)\\)\\s*->\\s*${T}\\s*\\{`).exec(src);
  if (!decl) return null;
  const types = decl[1].split(',').map((s) => s.split(':')[1]?.trim());
  if (types.length !== vcalls[0].length) return null;
  const fnames = [...new Set(pairs.map((p) => p[1]))];
  let shared = null;
  const parts = [];
  for (const n of fnames) {
    const e = fs.get(n);
    if (!e) return null;
    const p = new RegExp(`^(\\w+)\\s*:\\s*${T}$`).exec(e.params);
    const back = /^@location\(0\)\s*vec4f$/.test(e.ret);
    if (!p || (!back && e.ret !== 'SceneOut')) return null;
    const i = p[1];
    const S = stmts(i === 'i' ? e.body : e.body.replace(new RegExp(`(?<![\\w.])${i}\\b`, 'g'), 'i'));
    if (!S || !S.length) return null;
    const at = S.findIndex((s) => /^(?:return|let \w+ =)\s*\w+\(i\)/.test(s));
    if (at < 0) return null;
    const m = /^(?:return\s+(\w+)\(i\);|let\s+(\w+)\s*=\s*(\w+)\(i\)((?:\.\w+)*)\s*;)$/.exec(S[at]);
    if (!m) return null;
    const f = m[1] || m[3];
    if (shared && shared !== f) return null;
    shared = f;
    const pre = S.slice(0, at),
      post = S.slice(at + 1);
    if ([...pre, ...post].some((s) => s.includes(f + '(')) || pre.some((s) => /\breturn\b|^(let|var)\b/.test(s)))
      return null;
    let tail;
    if (m[1]) {
      if (post.length || back) return null;
      tail = 'return slMo;';
    } else {
      if (!post.length || !/^return\b/.test(post.at(-1)) || post.slice(0, -1).some((s) => /\breturn\b/.test(s)))
        return null;
      const last = post
        .at(-1)
        .replace(/^return\s*/, '')
        .replace(/;$/, '');
      tail =
        `let ${m[2]} = slMo${m[4]}; ${post.slice(0, -1).join(' ')} ` +
        (back ? `var slMr = slMo; slMr.color = ${last}; return slMr;` : `return ${last};`);
    }
    parts.push({ pre: pre.join(' '), tail });
  }
  if (!new RegExp(`fn ${shared}\\(\\s*\\w+\\s*:\\s*${T}\\s*\\)\\s*->\\s*SceneOut`).test(src)) return null;
  if (!/struct SceneOut\s*\{\s*@location\(0\)\s*color\s*:\s*vec4f/.test(src)) return null;
  const st = new RegExp(`struct ${T}\\s*\\{([^}]*)\\}`).exec(src);
  if (!st) return null;
  const used = new Set([...st[1].matchAll(/@location\((\d+)\)/g)].map((x) => +x[1]));
  let loc = 15;
  while (loc >= 0 && used.has(loc)) loc--;
  if (loc < 0 || used.size >= 15) return null;
  let code = src.replace(st[0], () => st[0].replace('{', `{\n  @location(${loc}) @interpolate(flat) slMv: u32,`));
  for (const e of [...V, ...F]) code = code.replace(e.text, '');
  const fi = pairs.map((p) => fnames.indexOf(p[1]));
  let v = `@vertex fn slMvs(@location(0) slMg: vec2f, @builtin(instance_index) slMn: u32) -> ${T} {\n  let slMk = slMn / ${STRIDE}u; let slMi = slMn % ${STRIDE}u;\n`;
  types.forEach((t, j) => {
    v += `  var slMa${j}: ${t} = ${vcalls[0][j]};\n`;
  });
  v += `  var slMf = ${fi[0]}u;\n`;
  for (let k = 1; k < pairs.length; k++)
    v += `  if (slMk == ${k}u) { ${vcalls[k].map((a, j) => `slMa${j} = ${a};`).join(' ')} slMf = ${fi[k]}u; }\n`;
  v += `  var slMo = ${VF}(${types.map((_, j) => 'slMa' + j).join(', ')}); slMo.slMv = slMf; return slMo;\n}\n`;
  let f = parts.map((p, k) => `fn slMt${k}(i: ${T}, slMo: SceneOut) -> SceneOut { ${p.tail} }`).join('\n') + '\n';
  f += `@fragment fn slMfs(i: ${T}) -> SceneOut {\n`;
  parts.forEach((p, k) => {
    if (p.pre) f += `  if (i.slMv == ${k}u) { ${p.pre} }\n`;
  });
  f += `  let slMo = ${shared}(i);\n`;
  for (let k = 1; k < parts.length; k++) f += `  if (i.slMv == ${k}u) { return slMt${k}(i, slMo); }\n`;
  f += `  return slMt0(i, slMo);\n}\n`;
  return code + '\n' + v + f;
}

export function mergeDesc(list) {
  const shape = (d) =>
    JSON.stringify([
      d.vertex.buffers,
      d.vertex.constants,
      d.fragment?.constants,
      d.depthStencil,
      d.primitive,
      d.multisample,
    ]);
  const main = list.find((d) => d.fragment?.targets?.length === 2);
  if (!main || !main.layout || main.layout === 'auto') return null;
  const tg = [...main.fragment.targets];
  if (tg.some((t) => !t || t.blend || (t.writeMask ?? 15) !== 15)) return null;
  for (const d of list) {
    const t = d.fragment && [...d.fragment.targets];
    if (!t || d.layout !== main.layout || d.fragment.module !== d.vertex.module || shape(d) !== shape(main))
      return null;
    if (t.some((x) => !x || x.blend || (x.writeMask ?? 15) !== 15) || t[0].format !== tg[0].format) return null;
    if (!(t.length === 1 || (t.length === 2 && t[1].format === tg[1].format))) return null;
  }
  return main;
}

export function discards(src, name) {
  const e = (entries(src, 'fragment') || []).find((x) => x.name === name);
  return !!e && /\bdiscard\b/.test(e.body);
}
