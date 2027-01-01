export function strip(src) {
  if (!src.includes('/')) return src;
  let out = '',
    i = 0,
    from = 0;
  const n = src.length;
  while (i < n - 1) {
    const c = src.charCodeAt(i);
    if (c === 47) {
      const d = src.charCodeAt(i + 1);
      if (d === 47) {
        out += src.slice(from, i);
        let e = src.indexOf('\n', i);
        if (e < 0) e = n;
        i = from = e;
        continue;
      }
      if (d === 42) {
        out += src.slice(from, i) + ' ';
        let depth = 1;
        i += 2;
        while (i < n && depth) {
          if (src[i] === '/' && src[i + 1] === '*') {
            depth++;
            i += 2;
          } else if (src[i] === '*' && src[i + 1] === '/') {
            depth--;
            i += 2;
          } else i++;
        }
        from = i;
        continue;
      }
    }
    i++;
  }
  return from ? out + src.slice(from) : src;
}

function close(s, i, a, b) {
  let d = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === a) d++;
    else if (c === b && --d === 0) return i;
  }
  return -1;
}

function split(s) {
  const out = [];
  let d = 0,
    from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '<' || c === '[') d++;
    else if (c === ')' || c === ']' || (c === '>' && s[i - 1] !== '-')) d--;
    else if (c === ',' && d === 0) {
      out.push(s.slice(from, i).trim());
      from = i + 1;
    }
  }
  const t = s.slice(from).trim();
  if (t) out.push(t);
  return out;
}

const ATTR = /@\s*(\w+)\s*(\((?:[^()]|\([^()]*\))*\))?/g;
function attrs(s) {
  const list = [];
  const rest = s
    .replace(ATTR, (m, name, arg) => {
      list.push({ name, arg: arg ? arg.slice(1, -1).trim() : '', text: m });
      return ' ';
    })
    .trim();
  return { list, rest };
}
function io(list) {
  const o = { attrs: list.map((a) => a.text).join(' ') };
  for (const a of list) {
    if (a.name === 'builtin') o.builtin = a.arg;
    else if (a.name === 'location') o.loc = a.arg;
    else if (a.name === 'interpolate') o.interp = a.arg;
    else if (a.name === 'blend_src') o.blendSrc = a.arg;
  }
  return o;
}
function member(s) {
  const { list, rest } = attrs(s);
  const k = rest.indexOf(':');
  return { ...io(list), name: rest.slice(0, k).trim(), type: rest.slice(k + 1).trim() };
}

const cache = new Map();
export function parse(src) {
  let m = cache.get(src);
  if (m) return m;
  const code = strip(src);
  m = { code, structs: new Map(), fns: new Map(), alias: new Map(), globals: [] };
  let r;
  const st = /\bstruct\s+(\w+)\s*\{/g;
  while ((r = st.exec(code))) {
    const a = r.index + r[0].length - 1,
      b = close(code, a, '{', '}');
    m.structs.set(r[1], split(code.slice(a + 1, b)).map(member));
  }
  const al = /\balias\s+(\w+)\s*=\s*([^;]+);/g;
  while ((r = al.exec(code))) m.alias.set(r[1], r[2].trim());
  const fn = /((?:@\s*\w+\s*(?:\((?:[^()]|\([^()]*\))*\))?\s*)*)\bfn\s+(\w+)\s*\(/g;
  while ((r = fn.exec(code))) {
    const a = r.index + r[0].length - 1,
      b = close(code, a, '(', ')');
    const c = code.indexOf('{', b),
      d = close(code, c, '{', '}');
    if (b < 0 || d < 0) break;
    const head = attrs(r[1]).list;
    const stage = (head.find((x) => /^(vertex|fragment|compute)$/.test(x.name)) || {}).name || null;
    const ret = code
      .slice(b + 1, c)
      .trim()
      .replace(/^->/, '')
      .trim();
    const ra = attrs(ret);
    m.fns.set(r[2], {
      name: r[2],
      stage,
      start: r.index,
      end: d + 1,
      params: split(code.slice(a + 1, b)).map(member),
      ret: ret ? { ...io(ra.list), type: ra.rest } : null,
      body: [c, d],
      sig: code.slice(a, b + 1),
      retText: ret,
    });
    fn.lastIndex = d + 1;
  }
  const g = /((?:@\s*\w+\s*\([^)]*\)\s*)+)var\s*(<[^>]*>)?\s*(\w+)\s*(?::\s*([^;=]+))?/g;
  while ((r = g.exec(code))) {
    const l = attrs(r[1]).list,
      gr = l.find((x) => x.name === 'group'),
      bi = l.find((x) => x.name === 'binding');
    if (gr && bi)
      m.globals.push({
        group: gr.arg,
        binding: bi.arg,
        space: (r[2] || '').replace(/[<>\s]/g, ''),
        name: r[3],
        type: (r[4] || '').trim(),
      });
  }
  if (cache.size > 400) cache.clear();
  cache.set(src, m);
  return m;
}

export const typeOf = (m, t) => {
  let k = 0;
  while (m.alias.has(t) && k++ < 8) t = m.alias.get(t);
  return t;
};

export function entry(m, stage, name) {
  if (name) return m.fns.get(name) || null;
  for (const f of m.fns.values()) if (f.stage === stage) return f;
  return null;
}

export const bodyOf = (m, f) => m.code.slice(f.body[0] + 1, f.body[1]);

export function reach(m, f) {
  if (f.reach) return f.reach;
  const seen = new Set([f.name]),
    todo = [f];
  let text = '';
  while (todo.length) {
    const x = todo.pop(),
      b = bodyOf(m, x);
    text += b + '\n';
    for (const id of b.match(/\b[A-Za-z_]\w*(?=\s*\()/g) || []) {
      if (seen.has(id)) continue;
      const y = m.fns.get(id);
      if (y) {
        seen.add(id);
        todo.push(y);
      }
    }
  }
  return (f.reach = { fns: seen, text });
}

export function traits(m, f) {
  if (f.traits) return f.traits;
  const { text } = reach(m, f);
  const ids = new Set(text.match(/\b[A-Za-z_]\w*\b/g));
  const used = m.globals.filter((g) => ids.has(g.name));
  const outs = f.ret ? flat(m, f.ret, '') : [];
  return (f.traits = {
    discard: /\bdiscard\b/.test(text),
    writes: used.some((g) => /read_write|write/.test(g.space) || /texture_storage/.test(g.type)),
    fragDepth: outs.some((o) => o.builtin === 'frag_depth'),
    mask: outs.some((o) => o.builtin === 'sample_mask'),
    used,
    size: text.length,
  });
}

export function flat(m, x, path) {
  const s = m.structs.get(typeOf(m, x.type));
  if (!s) return [{ ...x, path }];
  return s.map((y) => ({ ...y, path: path + '.' + y.name }));
}

const demote = (m, f, as) =>
  `fn ${as}(${f.params.map((p) => `${p.name}: ${p.type}`).join(', ')})${f.ret ? ' -> ' + f.ret.type : ' '}${m.code.slice(f.body[0], f.body[1] + 1)}`;

export function unwrap(m, f, as) {
  return m.code.slice(0, f.start) + demote(m, f, as) + m.code.slice(f.end);
}

function inputs(m, f) {
  const decl = [],
    args = [];
  const have = {};
  f.params.forEach((p, i) => {
    const n = 'vm_a' + i;
    decl.push(`${p.attrs} ${n}: ${p.type}`.trim());
    args.push(n);
    for (const l of flat(m, p, n)) if (l.builtin) have[l.builtin] = l.path;
  });
  return { decl, args, have };
}

const isInt = (t) => /u32|i32|^vec\d[iu]$/.test(t.replace(/\s/g, ''));

export function wrapVertex(src, name, { extra, keep = false, pre = '', post = '', nudge = '' }) {
  const m = parse(src),
    f = entry(m, 'vertex', name);
  if (!f || !f.ret) return null;
  const { decl, args, have } = inputs(m, f);
  const vi = have.vertex_index || 'vm_vi0',
    ii = have.instance_index || 'vm_ii0';
  if (!have.vertex_index) decl.push('@builtin(vertex_index) vm_vi0: u32');
  if (!have.instance_index) decl.push('@builtin(instance_index) vm_ii0: u32');
  const outs = flat(m, f.ret, 'vm_r');
  const pos = outs.find((o) => o.builtin === 'position');
  if (!pos) return null;
  let top = -1;
  const taken = new Set();
  const fields = [],
    sets = [],
    passed = [];
  outs.forEach((o, i) => {
    if (o.loc !== undefined && keep) {
      const n = parseInt(o.loc);
      if (!(n >= 0)) top = 99;
      else taken.add(n);
    }
    if (o.builtin === 'position' || o.builtin === 'clip_distances' || keep) {
      fields.push(`${o.attrs} f${i}: ${o.type}`);
      sets.push(`vm_o.f${i} = ${nudge && o.builtin === 'position' ? nudge : o.path};`);
      passed.push({ ...o, field: 'f' + i });
    }
  });
  if (top > 90) return null;
  let nx = 0;
  const ex = extra.map((e) => {
    while (taken.has(nx)) nx++;
    const loc = nx++;
    top = Math.max(top, loc);
    fields.push(`@location(${loc}) ${e.attrs || ''} ${e.name}: ${e.type}`);
    sets.push(`vm_o.${e.name} = ${e.expr};`);
    return { ...e, loc };
  });
  const code = `${unwrap(m, f, 'vm_vs0')}\n${pre}\nstruct vm_V { ${fields.join(', ')} };\n@vertex fn vm_vs(${decl.join(', ')}) -> vm_V {\nlet vm_r = vm_vs0(${args.join(', ')});\nlet vm_pos = ${pos.path};\nlet vm_vi = ${vi};\nlet vm_ii = ${ii};\nvar vm_o: vm_V;\n${post}\n${sets.join('\n')}\nreturn vm_o;\n}\n`;
  return { code, ex, passed, top: keep ? top + extra.length : extra.length - 1 };
}

export function wrapFragment(src, name, v, { call = false, pre = '', outs, body, same = false, depth = false }) {
  const m = parse(src);
  let code = same ? v.code : m.code,
    decl = [],
    callText = '',
    pos = null,
    routs = [];
  const fields = [];
  if (call) {
    const f = entry(m, 'fragment', name);
    if (!f) return null;
    const mm = same ? parse(v.code) : m,
      ff = entry(mm, 'fragment', name);
    code = unwrap(mm, ff, 'vm_fs0');
    const { decl: d, args, have } = inputs(mm, ff);
    decl = d;
    pos = have.position;
    if (ff.ret) routs = flat(mm, ff.ret, 'vm_r');
    callText = `${ff.ret ? 'let vm_r = ' : ''}vm_fs0(${args.join(', ')});`;
  }
  if (!pos) {
    decl.push('@builtin(position) vm_p0: vec4f');
    pos = 'vm_p0';
  }
  for (const e of v.ex) decl.push(`@location(${e.loc}) ${e.attrs || ''} ${e.name}: ${e.type}`);
  outs.forEach((t, i) => fields.push(`@location(${i}) c${i}: ${t}`));
  const fd = depth && routs.find((o) => o.builtin === 'frag_depth');
  if (fd) fields.push('@builtin(frag_depth) fd: f32');
  return `${code}\n${pre}\nstruct vm_F { ${fields.join(', ')} };\n@fragment fn vm_fs(${decl.join(', ')}) -> vm_F {\nlet vm_pos = ${pos};\n${callText}\nvar vm_o: vm_F;\n${fd ? `vm_o.fd = ${fd.path};` : ''}\n${body}\nreturn vm_o;\n}\n`;
}

export { isInt };

export function prune(src, names) {
  const m = parse(src),
    live = new Set();
  for (const n of names) {
    const f = m.fns.get(n);
    if (!f) return src;
    for (const x of reach(m, f).fns) live.add(x);
  }
  let out = '',
    at = 0;
  for (const f of m.fns.values()) {
    if (live.has(f.name)) continue;
    out += m.code.slice(at, f.start);
    at = f.end;
  }
  return out + m.code.slice(at);
}
