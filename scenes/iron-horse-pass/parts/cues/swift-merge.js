import { openHidden } from '../../core/eng/open-hide.js';
//
//
//
//
const no = (m) => {
  throw new Error(m);
};
const ID = /(\.\s*)?(?<!\w)([A-Za-z_]\w*)/g;
const ids = (t) => new Set([...t.matchAll(ID)].filter((m) => !m[1]).map((m) => m[2]));
const ren = (t, M) => (M.size ? t.replace(ID, (s, d, k) => (!d && M.get(k)) || s) : t);
const list = (s) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
const grow = (S, items) => {
  for (let g = true; g;) {
    g = false;
    for (const x of items)
      if (!S.has(x.n) && [...x.ids].some((r) => S.has(r))) {
        S.add(x.n);
        g = true;
      }
  }
  return S;
};

function parse({ code, res }) {
  const items = [],
    s = code.replace(/\/\/[^\n]*/g, '');
  for (const m of s.matchAll(/((?:@\w+(?:\([^)]*\))?\s*)*)(fn|struct|const|alias|var)\s*(?:<[^>]*>)?\s*(\w+)/g)) {
    if (items.length && m.index < items.at(-1).end) continue;
    if (s.slice(items.at(-1)?.end || 0, m.index).trim()) no('declaration');
    let e = m.index + m[0].length;
    if (m[2] === 'fn' || m[2] === 'struct') {
      let d = 0;
      e = s.indexOf('{', e);
      do {
        if (s[e] === '{') d++;
        else if (s[e] === '}') d--;
        e++;
      } while (d && e < s.length);
      if (s[e] === ';') e++;
    } else e = s.indexOf(';', e) + 1;
    const t = s.slice(m.index, e),
      x = { t, k: m[2], n: m[3], end: e, ids: ids(t), key: t.replace(/\s+/g, ' ') };
    if (m[1]) {
      if (/^@(vertex|fragment)\s+$/.test(m[1])) x.entry = 1;
      else {
        const b =
          /^@group\(1\)\s*@binding\((\d+)\)\s*var<(uniform|storage, read)>\s*\w+\s*:\s*([^;]+);$/.exec(t) ||
          no('binding');
        x.r = res[b[1]];
        x.b = x.r.u || x.r.s;
        x.sp = b[2];
        x.ty = b[3];
        x.key = b[2] + b[3];
      }
    }
    items.push(x);
  }
  if (
    s.slice(items.at(-1).end).trim() ||
    /\b(dpdx|dpdy|fwidth|textureSample)\w*\s*\(/.test(s.replace(/textureSample(Level|Grad|CompareLevel)/g, ''))
  )
    no('shader');
  const by = new Map(items.map((x) => [x.n, x]));
  const sig = (n) => {
    const t = by.get(n).t,
      m = /^@\w+\s+fn\s+\w+\s*\((.*?)\)\s*->\s*([^{]*?)\s*\{/s.exec(t) || no(n);
    return { a: list(m[1]), r: m[2], body: t.slice(m[0].length - 1) };
  };
  if (items.some((x) => x.entry && x.n !== 'vs' && x.n !== 'fs')) no('entry');
  const V = sig('vs'),
    F = sig('fs'),
    st = by.get(V.r);
  const vin = V.a.map((p) => {
    const m = /^@builtin\((vertex|instance)_index\)\s*(\w+)\s*:\s*u32$/.exec(p) || no('input');
    return [m[2], m[1] === 'vertex' ? 'vi' : 'ii'];
  });
  const fin = /^(\w+)\s*:\s*(\w+)$/.exec(F.a.join());
  if (!fin || fin[2] !== V.r) no('input');
  const fields = list(st.t.slice(st.t.indexOf('{') + 1, st.t.lastIndexOf('}'))).map((f) => {
    const m =
      /^(@builtin\(position\)|@location\(\d+\)(?:\s*@interpolate\(flat\))?)\s*(\w+)\s*:\s*(f32|u32|vec[234]f)$/.exec(
        f,
      ) || no('varying');
    return { n: m[2], ty: m[3], pos: m[1][1] === 'b' };
  });
  return { items, by, V, F, st, vin, fin: fin[1], fields, pos: fields.find((f) => f.pos).n };
}

//
function defer(v, H) {
  const S = grow(
      new Set([H]),
      v.items.filter((x) => x.k === 'fn'),
    ),
    b = v.V.body;
  if (S.has('fs')) return false;
  if (!S.has('vs')) return null;
  const calls = [...b.matchAll(ID)].filter((m) => !m[1] && S.has(m[2]));
  const m =
    calls.length === 1 && new RegExp(`[;{}]\\s*(\\w+)\\.(\\w+)\\s*=\\s*(${calls[0][2]})\\(([^()]*)\\);`).exec(b);
  const w = m && /^fn\s+\w+\s*\(\s*(\w+)\s*:\s*vec3f\s*\)\s*->\s*vec4f/.exec(v.by.get(m[3]).t);
  if (
    !w ||
    (m[3] !== H && !v.by.get(m[3]).t.includes(`${H}(${w[1]})`)) ||
    v.fields.find((f) => f.n === m[2])?.ty !== 'vec4f'
  )
    return false;
  const at = m.index + 1,
    pre = b.slice(0, at),
    post = b.slice(m.index + m[0].length);
  if (
    pre.split('{').length - pre.split('}').length !== 1 ||
    /\breturn\b/.test(pre) ||
    post.includes(m[1] + '.' + m[2]) ||
    (post.match(new RegExp(`(?<![\\w.])${m[1]}\\b(?!\\.)`, 'g')) || []).length !== 1 ||
    !new RegExp(`return\\s+${m[1]}\\s*;\\s*}\\s*$`).test(post)
  )
    return false;
  return { f: m[2], w: m[3], body: pre + `swP = ${m[4]};` + post };
}

export function joinShaders(L, H) {
  const V = L.map(parse),
    ret = V[0].F.r;
  if (V.some((v) => v.F.r !== ret)) no('result');
  let D = H && V.every((v) => v.by.has(H)) ? V.map((v) => defer(v, H)) : [];
  if (D.includes(false) || D.filter(Boolean).length < 2) D = [];
  const out = [],
    have = new Map(),
    res = [];
  V.forEach((v, k) => {
    const own = v.items.filter((x) => !x.entry),
      priv = new Set([v.st.n]);
    for (const x of own) {
      const h = have.get(x.n);
      if (h && (h.key !== x.key || h.b !== x.b)) priv.add(x.n);
    }
    v.M = new Map([...grow(priv, own)].map((n) => [n, n + '_sw' + k]));
    for (const x of own) {
      if (!priv.has(x.n)) {
        if (have.has(x.n)) continue;
        have.set(x.n, x);
      }
      let t = x.t;
      if (x.r) t = `@group(1) @binding(${res.push(x.r) - 1}) var<${x.sp}> ${x.n}: ${x.ty};`;
      else if (x === v.st) t = `struct ${x.n} { ${v.fields.map((f) => f.n + ': ' + f.ty).join(', ')} }`;
      out.push(ren(t, v.M));
    }
  });
  if (V.some((v) => v.M.has(H))) D = [];
  let ns = 0,
    nu = 0,
    vs = '',
    fs = '',
    late = '';
  V.forEach((v, k) => {
    const T = v.M.get(v.st.n),
      d = D[k],
      c = k < V.length - 1 ? `case ${k}u` : 'default';
    let s = 0,
      u = 0,
      put = '',
      get = '';
    for (const f of v.fields) {
      if (f.pos) continue;
      const sw = f.ty === 'u32' ? '' : '.' + 'xyzw'.slice(0, f.ty === 'f32' ? 1 : +f.ty[3]),
        sl = f.ty === 'u32' ? 'u' + u++ : 's' + s++ + sw;
      put +=
        f.ty === 'u32'
          ? `o.${sl} = r.${f.n};`
          : `o.${sl.slice(0, -sw.length)} = vec4f(r.${f.n}${', 0.0'.repeat(5 - sw.length)});`;
      get += `r.${f.n} = i.${sl};`;
      if (d && d.f === f.n) late += `case ${k}u: { o.${sl.slice(0, -sw.length)} = ${ren(d.w, v.M)}(swP); }`;
    }
    ns = Math.max(ns, s);
    nu = Math.max(nu, u);
    out.push(
      `fn swv${k}(${v.vin.map((p) => p[0] + ': u32')}) -> ${T} ${ren(d ? d.body : v.V.body, v.M)}`,
      `fn swf${k}(${v.fin}: ${T}) -> ${ret.replace(/^@location\(0\)\s*/, '')} ${ren(v.F.body, v.M)}`,
    );
    vs += `${c}: { let r = swv${k}(${v.vin.map((p) => p[1])}); o.pos = r.${v.pos}; ${put} }\n`;
    fs += `${c}: { var r: ${T}; r.${v.pos} = i.pos; ${get} return swf${k}(r); }\n`;
  });
  if (ns + nu > 15) no('varyings');
  if (D.length) {
    const h = out.indexOf(have.get(H).t);
    out[h] = out[h].replace(H, 'swH');
    out.push(`var<private> swP: vec3f; var<private> swF: vec4f; fn ${H}(p: vec3f) -> vec4f { return swF; }`);
  }
  const slots = [...Array(ns)]
    .map((_, j) => `@location(${j + 1}) s${j}: vec4f`)
    .concat([...Array(nu)].map((_, j) => `@location(${ns + j + 1}) @interpolate(flat) u${j}: u32`));
  out.push(`struct SwV { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) k: u32, ${slots} }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) si: u32) -> SwV {
let k = si >> 24u; let ii = si & 0xffffffu; var o: SwV; o.k = k;
switch k {
${vs}}${D.length ? ` swF = swH(swP); switch k { ${late} default: {} }` : ''}
return o; }
@fragment fn fs(i: SwV) -> ${ret} { switch i.k {
${fs}} }`);
  return { code: out.join('\n'), res };
}

const KNOWN = new Set(['label', 'layer', 'code', 'bindGroupLayout', 'bindGroup', 'blend', 'draw']);
const fits = (d, resOf) => {
  const f = String(d.draw),
    m = /^\s*\(?(\w+)\)?\s*=>/.exec(f);
  return (
    m &&
    resOf(d.bindGroup) &&
    Object.keys(d).every((k) => KNOWN.has(k)) &&
    [...f.slice(m[0].length).matchAll(new RegExp(`(?<![\\w.])${m[1]}\\b(\\.draw\\()?`, 'g'))].every((x) => x[1])
  );
};

//
//
const swNeutral = (d, code) => {
  if (d.layer !== 'transparent' || !/->\s*@location\(0\)\s*vec4f\s*\{/.test(code) || !/\bdiscard\s*;/.test(code))
    return code;
  const b = d.blend && JSON.stringify(d.blend);
  const v = !b
    ? 'vec4f(0.0)'
    : b === '{"color":{"srcFactor":"dst","dstFactor":"src"},"alpha":{"srcFactor":"zero","dstFactor":"one"}}'
      ? 'vec4f(0.5, 0.5, 0.5, 1.0)'
      : null;
  return v ? code.replace(/\bdiscard\s*;/g, 'return ' + v + ';') : code;
};
/*                                                                                                  */
export function joinDrawables(ctx, group, resOf, H) {
  const E = ctx.engine,
    held = [],
    out = new Map();
  if (!E?.bgl || !E.pending || ctx.baking || ctx.quality === 'ref' || E.isolate || !(ctx.param('swift.join', 1) > 0))
    return { ctx, finish() {} };
  const drop = (a, x) => {
    const i = a.indexOf(x);
    if (i >= 0) a.splice(i, 1);
  };
  const compile = (d) => {
    const r = ctx.addDrawable({ ...d, draw() {} });
    drop(E.drawables, r);
    drop(E.pending, r.job);
    return r;
  };
  const join = (L) => {
    const J = joinShaders(
      L.map((h) => ({ code: h.desc.code, res: resOf(h.desc.bindGroup) })),
      H,
    );
    if (
      J.res.filter((r) => r.s).length > (E.device.limits.maxStorageBuffersPerShaderStage || 8) - 2 ||
      J.res.length > 12
    )
      no('buffers');
    const G = group(ctx, J.res),
      S = new Map();
    const M = L.map((h, k) => {
      const d = h.desc,
        key = JSON.stringify(d.blend || 0);
      if (!S.has(key))
        S.set(
          key,
          L.every((q) => JSON.stringify(q.desc.blend || 0) !== key || openHidden(q.label))
            ? { layer: d.layer || 'opaque', owner: 'cues', readsScene: false, job: Promise.resolve() } //
            : compile({ ...d, ...G, code: swNeutral(d, J.code) }),
        );
      const st = S.get(key),
        px = { draw: (n, m = 1, v0 = 0, i0 = 0) => px.p.draw(n, m, v0, i0 + k * 16777216) };
      const dr = {
        ...d,
        ...G,
        layer: st.layer,
        owner: st.owner,
        readsScene: st.readsScene,
        draw(p, v) {
          px.p = p;
          d.draw(px, v);
        },
      };
      out.set(h, dr);
      return { d, dr, st };
    });
    const job = Promise.all([...S.values()].map((s) => s.job)).then(
      () => {
        for (const m of M) m.dr.pipe = m.st.pipe;
      },
      (e) => {
        console.warn('swift join:', e.message);
        return Promise.all(
          M.map((m) => {
            const c = compile(m.d);
            return c.job.then(() =>
              Object.assign(m.dr, m.d, { pipe: c.pipe, layer: c.layer, readsScene: c.readsScene }),
            );
          }),
        );
      },
    );
    job.catch(() => {});
    for (const m of M) m.dr.job = job;
    E.pending.push(job);
  };
  const add = (desc) => {
    const h = { label: desc.label, desc };
    held.push(h);
    return h;
  };
  return {
    ctx: new Proxy(ctx, { get: (o, k) => (k === 'addDrawable' ? add : o[k]) }),
    finish(ok = true) {
      const G = {};
      if (ok) for (const h of held) if (fits(h.desc, resOf)) (G[h.desc.layer || 'opaque'] ||= []).push(h);
      for (const k in G)
        if (G[k].length > 1)
          try {
            join(G[k]);
          } catch (e) {
            console.warn('swift join:', e.message);
          }
      for (const h of held) {
        let dr = out.get(h);
        if (dr) E.drawables.push(dr);
        else dr = ctx.addDrawable(h.desc);
        if (h.hidden) dr.hidden = true;
        for (const k of ['hidden', 'pipe', 'error', 'job'])
          Object.defineProperty(h, k, {
            get: () => dr[k],
            set: (v) => {
              dr[k] = v;
            },
          });
      }
    },
  };
}
