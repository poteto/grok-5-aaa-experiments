import { fns, members, blank, reach, writes, entryOf, params, split, prune, calls, stmts } from './wgsl.js';

const need = (v, w) => {
  if (!v) throw new Error('no ' + w);
  return v;
};
const norm = (t) => t.replace(/\s/g, '');

function layoutOfType(code, t, depth = 0) {
  t = norm(t);
  need(depth < 6, 'plain type');
  if (/^(f32|u32|i32)$/.test(t)) return [4, 4];
  let m = /^vec([234])(?:[fiu]|<(?:f32|u32|i32)>)$/.exec(t);
  if (m) return m[1] === '2' ? [8, 8] : m[1] === '3' ? [12, 16] : [16, 16];
  m = /^mat([234])x([234])(?:f|<f32>)$/.exec(t);
  if (m) {
    const c = m[2] === '2' ? 8 : 16;
    return [c * +m[1], c];
  }
  m = /^array<(.+),(\d+)u?>$/.exec(t);
  if (m) {
    const [s, a] = layoutOfType(code, m[1], depth + 1);
    return [Math.ceil(s / a) * a * +m[2], a];
  }
  const M = need(members(code, t), 'layout of ' + t);
  let o = 0,
    al = 4;
  for (const x of M) {
    need(!x.attr, 'plain struct');
    const [s, a] = layoutOfType(code, x.t, depth + 1);
    o = Math.ceil(o / a) * a + s;
    al = Math.max(al, a);
  }
  return [Math.ceil(o / al) * al, al];
}
function bindings(code) {
  const out = [];
  for (const m of blank(code).matchAll(
    /@group\(\s*(\d+)u?\s*\)\s*@binding\(\s*(\d+)u?\s*\)\s*var\s*(<[^>]*>)?\s*(\w+)\s*:\s*([^;]+);/g,
  ))
    out.push({ g: +m[1], b: +m[2], sp: norm(m[3] || ''), n: m[4], t: norm(m[5]) });
  return out;
}
const uses = (s, w) => new RegExp(`(?<![.\\w])${w}\\b`).test(s);

const plain = (f) =>
  `fn ${f.n}(${params(f)
    .map((p) => `${p.n}: ${p.t}`)
    .join(', ')}) -> ${f.ret.replace(/@\w+\s*(\([^)]*\))?/g, '').trim()} {${f.body}}`;

export function analyse(code, vEntry, fEntry) {
  const F = fns(code),
    vs = need(entryOf(F, 'vertex', vEntry), 'vertex entry'),
    fs = need(entryOf(F, 'fragment', fEntry), 'fragment entry');
  need(!writes(code, F, [vs.n, fs.n]), 'read-only shading');
  const S = need(vs.ret && members(code, vs.ret), 'output struct');
  const pos = need(
    S.find((m) => /builtin\(\s*position\s*\)/.test(m.attr)),
    'position',
  ).n;
  let top = -1;
  for (const m of S)
    if (m.n !== pos) {
      const l = need(/@location\(\s*(\d+)/.exec(m.attr), 'plain outputs');
      top = Math.max(top, +l[1]);
    }
  need(top < 15, 'a free varying');
  need(/^@location\(\s*0u?\s*\)\s*(vec4f|vec4<\s*f32\s*>)$/.test(fs.ret || ''), 'one colour output');
  const FP = params(fs);
  need(FP.length === 1 && !FP[0].attr && FP[0].t === vs.ret, 'plain fragment input');
  const P = params(vs),
    kind = (a) =>
      /builtin\(\s*vertex_index\s*\)/.test(a) ? 'vi' : /builtin\(\s*instance_index\s*\)/.test(a) ? 'ii' : null;
  let build = '',
    args = [],
    iiExpr = null;
  for (const p of P) {
    const k = kind(p.attr);
    if (k) {
      args.push('sc_' + k);
      if (k === 'ii') iiExpr = p.n;
      continue;
    }
    const M = need(!p.attr && members(code, p.t), 'index-only inputs');
    build += `var sc_${p.n}: ${p.t}; `;
    for (const m of M) {
      const q = need(kind(m.attr), 'index-only inputs');
      build += `sc_${p.n}.${m.n} = sc_${q}; `;
      if (q === 'ii') iiExpr = p.n + '.' + m.n;
    }
    args.push('sc_' + p.n);
  }
  need(iiExpr, 'instances');
  const B = bindings(code),
    names = new Set(),
    readers = new Set();
  const follow = (fn, ii, depth) => {
    need(depth < 5, 'instance records');
    const body = blank(fn.body),
      esc = ii.replace('.', '\\.');
    let left = body.replace(new RegExp(`(?<![.\\w])(\\w+)\\s*\\[\\s*${esc}\\s*\\]`, 'g'), (m, n) => {
      names.add(n);
      readers.add(fn.n);
      return '0';
    });
    left = left.replace(/(?<![.\w])(\w+)\s*\(([^()]*)\)/g, (m, n, a) => {
      if (!F.has(n)) return m;
      const A = split(a).map(norm);
      if (!A.includes(ii)) return m;
      const Q = params(F.get(n));
      need(A.length === Q.length, 'plain wrapper');
      A.forEach((x, i) => {
        if (x === ii) follow(F.get(n), Q[i].n, depth + 1);
      });
      return n + '(' + A.map((x) => (x === ii ? '0' : x)).join(',') + ')';
    });
    need(!new RegExp(`(?<![.\\w])${esc}\\b`).test(left), 'instance records');
  };
  follow(vs, iiExpr, 0);
  need(names.size === 1, 'instance records');
  const b = need(
    B.find((x) => x.n === [...names][0] && /storage/.test(x.sp) && x.g > 0),
    'instance buffer',
  );
  const el = need(/^array<(.+)>$/.exec(b.t), 'instance array')[1];
  const [sz, al] = layoutOfType(code, el);
  const VR = reach(F, vs.n),
    FR = reach(F, fs.n);
  for (const f of [...VR, ...FR])
    if (!readers.has(f) || FR.has(f)) need(!uses(blank(F.get(f).body), b.n), 'local instance reads');
  const fb = blank(fs.body);
  need(!new RegExp(`(?<![.\\w])${FP[0].n}\\.${pos}\\b`).test(fb), 'shading free of screen position');
  let weight = 0;
  const clock = /frame\.(camPos\.[xyzwrgba]*[wa]|wind\.[xyzwrgba]*[wa]|misc\.[xyzwrgba]*[xyzrgb]|jitter)/;
  for (const n of FR) {
    const s = blank(F.get(n).body);
    weight += s.length;
    need(!clock.test(s), 'still shading');
    need(!/texture_depth|frame\.resolution/.test(s), 'shading free of the screen');
  }
  for (const x of B)
    if (/depth/.test(x.t) && x.g > 0)
      for (const n of FR) need(!uses(blank(F.get(n).body), x.n), 'shading free of scene depth');
  return {
    code,
    F,
    vs,
    fs,
    S,
    pos,
    top,
    build,
    call: `${vs.n}(${args.join(', ')})`,
    inst: { ...b, el, stride: Math.ceil(sz / al) * al },
    weight,
  };
}

const lib = (A, roots) =>
  prune(A.code, roots)
    .replace(A.code.slice(A.vs.a, A.vs.b), () => plain(A.vs))
    .replace(A.code.slice(A.fs.a, A.fs.b), () => plain(A.fs));

export function onlyPlace(A) {
  const { F, pos } = A,
    ret = A.vs.ret;
  const own = [...reach(F, A.vs.n)].map((n) => F.get(n)).filter((f) => f.ret === ret);
  const ownN = new Set(own.map((f) => f.n));
  const priv = [...blank(A.code).matchAll(/var\s*<\s*private\s*>\s*(\w+)/g)].map((m) => m[1]);
  const privRe = priv.length
    ? new RegExp(
        `(?<![.\\w])(?:${priv.join('|')})\\b(?:\\.\\w+|\\[[^\\]]*\\])*\\s*(?:[-+*/%&|^]|<<|>>)?=(?!=)|(?<![.\\w])(?:${priv.join('|')})\\s*(?:\\+\\+|--)|(?<!&)\\s*&\\s*(?:${priv.join('|')})\\b`,
      )
    : null;
  let care = priv.length > 0;
  const side = new Map();
  const effects = (n) => {
    if (side.has(n)) return side.get(n);
    let s = false;
    for (const g of reach(F, n)) {
      const f = F.get(g);
      if (
        (care && privRe.test(blank(f.body))) ||
        /ptr\s*</.test(f.head) ||
        /\b(?:textureStore|atomic\w*)\s*\(/.test(f.body)
      ) {
        s = true;
        break;
      }
    }
    side.set(n, s);
    return s;
  };
  const pure = (s) => {
    for (const c of calls(s)) if (F.has(c) && effects(c)) return false;
    return !(care && privRe.test(s)) && !/&\s*\w/.test(s.replace(/&&/g, ''));
  };
  const bodies = new Map();
  for (const f of own) {
    const b = blank(f.body);
    const decl = [...b.matchAll(/(?:var|let)\s+(\w+)\s*(?::\s*(\w+)\s*)?(?:=\s*(\w+)\s*\(|[;=])/g)].filter(
      (m) => m[2] === ret || ownN.has(m[3]) || m[3] === ret,
    );
    if (!decl.length) {
      if (
        [...b.matchAll(/\breturn\b([^;]*);/g)].every((m) => {
          const c = /^\s*(\w+)\s*\(/.exec(m[1]);
          return c && ownN.has(c[1]);
        }) &&
        !(priv.length && new RegExp(`(?<![.\\w])(?:${priv.join('|')})\\b`).test(b))
      )
        continue;
      return null;
    }
    if (decl.length > 1) return null;
    const o = decl[0][1];
    if (params(f).some((p) => p.t === ret) || new RegExp(`(?<![.\\w])${o}\\.\\w+(?:\\.\\w+)*\\s*(?:\\+\\+|--)`).test(b))
      return null;
    const rets = [...b.matchAll(/\breturn\b([^;]*);/g)].map((m) => m[1].trim());
    if (!rets.every((x) => x === o)) return null;
    const bare = b
      .replace(new RegExp(`return\\s+${o}\\s*;`, 'g'), '')
      .replace(decl[0][0].slice(0, decl[0][0].indexOf(o) + o.length), '');
    if (new RegExp(`(?<![.\\w])${o}\\b(?!\\s*\\.)`).test(bare) || new RegExp(`&\\s*${o}\\b`).test(b)) return null;
    bodies.set(f.n, { f, o, b });
  }
  if (!bodies.size) return null;
  const cut = new Map(),
    anyPriv = priv.length ? new RegExp(`(?<![.\\w])(?:${priv.join('|')})\\b`) : null;
  const find = () => {
    let sees = false;
    for (const { f, o, b } of bodies.values()) {
      const st = stmts(b),
        pm = new RegExp(`(?<![.\\w])${o}\\.${pos}\\b(?:\\.\\w+|\\[[^\\]]*\\])*\\s*[-+*/]?=(?!=)`);
      let last = -1;
      st.forEach((s, i) => {
        if (pm.test(s.s) || new RegExp(`^\\s*(?:var|let)\\s+${o}\\b`).test(s.s) || !pure(s.s)) last = i;
      });
      cut.set(f.n, { st, last });
      if (anyPriv && !care)
        for (let i = 0; i <= last; i++) {
          if (anyPriv.test(st[i].s)) sees = true;
          for (const c of calls(st[i].s))
            if (F.has(c) && !ownN.has(c)) for (const g of reach(F, c)) if (anyPriv.test(F.get(g).body)) sees = true;
        }
    }
    return sees;
  };
  care = false;
  if (find()) {
    care = true;
    side.clear();
    find();
  }
  for (const { b } of bodies.values()) {
    const st = stmts(b);
    if (!st.length || b.slice(st[st.length - 1].b).trim()) return null;
  }
  const live = new Set([pos]);
  const asg = (o) =>
    new RegExp(`(?<![.\\w])${o}\\.(\\w+)((?:\\.\\w+|\\[[^\\]]*\\])*)\\s*([-+*/%&|^]|<<|>>)?=(?!=)([^;]*);`, 'g');
  const reads = (o, s) => {
    const out = [];
    for (const m of s
      .replace(asg(o), (x, n, sw, op, rhs) => (op ? `${o}.${n} ` : '') + rhs + ';')
      .matchAll(new RegExp(`(?<![.\\w])${o}\\.(\\w+)`, 'g')))
      out.push(m[1]);
    return out;
  };
  const strip = (o, s) => s.replace(asg(o), (x, n, sw, op, rhs) => (live.has(n) || !pure(rhs) ? x : ';'));
  for (let round = 0; round < 8; round++) {
    const n0 = live.size;
    for (const { f, o } of bodies.values()) {
      const { st, last } = cut.get(f.n);
      let end = last;
      st.forEach((s, i) => {
        if (i > end && [...s.s.matchAll(asg(o))].some((m) => live.has(m[1]))) end = i;
      });
      if (end > last && anyPriv && !care) return null;
      cut.get(f.n).end = end;
      for (let i = 0; i <= end; i++) for (const n of reads(o, strip(o, st[i].s))) live.add(n);
    }
    if (live.size === n0) break;
    if (round === 7) return null;
  }
  let code = A.code;
  const edits = [];
  for (const { f, o } of bodies.values()) {
    const { st, end } = cut.get(f.n);
    let keep = st.slice(0, end + 1).map((s) => strip(o, s.s));
    for (let i = keep.length - 1; i >= 0; i--) {
      if (/^[\s;]*$/.test(keep[i])) {
        keep[i] = '';
        continue;
      }
      const m = /^\s*(?:let|var|const)\s+(\w+)\s*(?::[^=;]+)?(?:=([^]*))?;\s*$/.exec(keep[i]);
      if (!m || m[1] === o || !pure(keep[i])) continue;
      const re = new RegExp(`(?<![.\\w])${m[1]}\\b`);
      if (!keep.slice(i + 1).some((s) => re.test(s))) keep[i] = '';
    }
    edits.push([f.o + 1, f.b - 1, keep.join('') + `\nreturn ${o};\n`]);
  }
  edits.sort((x, y) => y[0] - x[0]);
  for (const [a, z, s] of edits) code = code.slice(0, a) + s + code.slice(z);
  const G = fns(code);
  return prune(code, [A.vs.n]).replace(code.slice(G.get(A.vs.n).a, G.get(A.vs.n).b), () => plain(G.get(A.vs.n)));
}

export function placeCode(A, G, src) {
  return (
    (src || lib(A, [A.vs.n])) +
    `
@group(${G}) @binding(0) var<uniform> scU: vec4u;
@group(${G}) @binding(1) var<storage, read> scJob: array<vec2u>;
@group(${G}) @binding(2) var<storage, read_write> scOut: array<vec4f>;
struct ScB { @builtin(position) p: vec4f, @location(0) @interpolate(flat) v: vec4f, @location(1) @interpolate(flat) i: u32 };
@vertex fn scPlaceV(@builtin(vertex_index) j: u32) -> ScB {
  let job = scJob[j]; let sc_vi = job.x; let sc_ii = job.y;
  ${A.build}
  let r = ${A.call};
  var b: ScB;
  b.p = vec4f((f32(j % scU.x) + 0.5) / f32(scU.x) * 2.0 - 1.0, 1.0 - (f32(j / scU.x) + 0.5) / f32(scU.y) * 2.0, 0.5, 1.0);
  b.v = r.${A.pos}; b.i = j; return b;
}
@fragment fn scPlaceF(b: ScB) -> @location(0) vec4f { scOut[b.i] = b.v; return vec4f(0.0); }`
  );
}

export function bakeCode(A, G) {
  const L = A.top + 1,
    mem = A.S.filter((m) => m.n !== A.pos);
  const st = `struct ScO { @builtin(position) ${A.pos}: vec4f, ${mem.map((m) => `${m.attr} ${m.n}: ${m.t}, `).join('')}@location(${L}) @interpolate(flat) scw: vec4f };`;
  const fw = A.S.map((m) => `o.${m.n} = r.${m.n};`).join(' '),
    bk = A.S.map((m) => `r.${m.n} = i.${m.n};`).join(' ');
  return (
    lib(A, [A.vs.n, A.fs.n]) +
    `
@group(${G}) @binding(0) var<storage, read> scR: array<vec4f>;
${st}
@vertex fn scBakeV(@builtin(vertex_index) sc_vi: u32, @builtin(instance_index) sc_ii: u32) -> ScO {
  ${A.build}
  var r = ${A.call};
  let k = scR[sc_ii * 2u]; let p = r.${A.pos};
  r.${A.pos} = vec4f(p.x * k.x + p.w * k.z, p.y * k.y + p.w * k.w, 0.5 * p.w, p.w);
  var o: ScO; ${fw} o.scw = scR[sc_ii * 2u + 1u]; return o;
}
@fragment fn scBakeF(i: ScO) -> @location(0) vec4f {
  var r: ${A.vs.ret}; ${bk}
  let c = ${A.fs.n}(r);
  let q = i.${A.pos}.xy;
  if (q.x < i.scw.x || q.y < i.scw.y || q.x >= i.scw.z || q.y >= i.scw.w) { discard; }
  return max(select(c, vec4f(0.0), c != c), vec4f(0.0));
}
`
  );
}

export function hostPlaced(A) {
  const { F, pos } = A,
    VR = reach(F, A.vs.n),
    FR = reach(F, A.fs.n);
  const P = `(?<![.\\w])\\w+\\s*\\.\\s*${pos}`,
    bare = /(?<![.\w])frame\b(?!\s*\.)/,
    vp = /frame\s*\.\s*viewProj\b/;
  let placed = 0;
  for (const n of FR) {
    const b = blank(F.get(n).body);
    if (bare.test(b) || vp.test(b)) return false;
  }
  for (const n of VR) {
    let b = blank(F.get(n).body),
      bad = false;
    if (bare.test(b)) return false;
    b = b.replace(new RegExp(`${P}\\s*=\\s*frame\\s*\\.\\s*viewProj\\s*\\*\\s*([^;]*);`, 'g'), (x, rhs) => {
      rhs = rhs.trim();
      const h = /^(?:vec4f|vec4\s*<\s*f32\s*>)\s*\(/.exec(rhs);
      if (!h) {
        bad = true;
        return ';';
      }
      let d = 0,
        i = h[0].length - 1;
      for (; i < rhs.length; i++) {
        if (rhs[i] === '(') d++;
        else if (rhs[i] === ')' && !--d) break;
      }
      if (i !== rhs.length - 1 || vp.test(rhs)) bad = true;
      placed++;
      return ';';
    });
    if (bad) return false;
    b = b.replace(new RegExp(`${P}\\s*=\\s*vec4f\\(([^()]*)\\)\\s*;`, 'g'), (x, a) => {
      const v = a.split(',').map((s) => Number(s.trim()));
      if (v.length !== 4 || v.some((q) => !Number.isFinite(q))) return x;
      return v[3] === 0 || (v[0] === 0 && v[1] === 0 && (v[2] < 0 || v[2] > v[3])) ? ';' : x;
    });
    if (vp.test(b) || new RegExp(`${P}\\b`).test(b) || new RegExp(`(?<![.\\w])${A.vs.ret}\\s*\\(`).test(b))
      return false;
  }
  return placed > 0;
}

export function frameBytes(code) {
  try {
    return layoutOfType(code, 'Frame')[0];
  } catch {
    return 0;
  }
}

export const cleaned = (code) =>
  code.replace(/textureLoad\(c, ([^;]*?), 0\)/g, 'scAt($1)') +
  `
fn scAt(q: vec2i) -> vec4f { let v = textureLoad(c, q, 0); return max(select(v, vec4f(0.0), v != v), vec4f(0.0)); }`;

export const BOUNDS = `
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var<storage, read> rects: array<vec4u>;
@group(0) @binding(2) var<storage, read_write> res: array<vec4u>;
var<workgroup> b: array<atomic<u32>, 6>;
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  let id = w.y * 1024u + w.x;
  if (li < 6u) { atomicStore(&b[li], 0u); }
  workgroupBarrier();
  if (id < arrayLength(&rects)) {
    let R = rects[id];
    var x0 = 0xffffffffu; var y0 = 0xffffffffu; var x1 = 0u; var y1 = 0u; var m = 0.0; var n = 0u;
    for (var y = l.y; y < R.w; y += 8u) { for (var x = l.x; x < R.z; x += 8u) {
      let v = textureLoad(c, vec2i(R.xy + vec2u(x, y)), 0);
      let k = max(max(v.r, v.g), v.b);
      if (v.a > 0.002 || k > 1e-5) { x0 = min(x0, x); y0 = min(y0, y); x1 = max(x1, x + 1u); y1 = max(y1, y + 1u); m = max(m, k); n++; }
    } }
    if (n > 0u) {
      atomicMax(&b[0], 0xffffffffu - x0); atomicMax(&b[1], 0xffffffffu - y0); atomicMax(&b[2], x1); atomicMax(&b[3], y1);
      atomicMax(&b[4], bitcast<u32>(m)); atomicAdd(&b[5], n);
    }
  }
  workgroupBarrier();
  if (li == 0u && id < arrayLength(&rects)) {
    res[id * 2u] = vec4u(0xffffffffu - atomicLoad(&b[0]), 0xffffffffu - atomicLoad(&b[1]), atomicLoad(&b[2]), atomicLoad(&b[3]));
    res[id * 2u + 1u] = vec4u(atomicLoad(&b[4]), atomicLoad(&b[5]), 0u, 0u);
  }
}`;

export const MOVE = `
struct J { s: vec4i, d: vec4i, o: vec4f, t: vec4u };   // o.xy: src texel (in window) at dst origin, o.z: 1/scale, o.w: mode; t: first triangle, count
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var<storage, read> tri: array<vec2f>;
@group(0) @binding(2) var<storage, read> jobs: array<J>;
struct V { @builtin(position) p: vec4f, @location(0) @interpolate(flat) id: u32 };
@group(0) @binding(3) var<uniform> U: vec4f;
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let d = vec4f(jobs[ii].d);
  let q = d.xy + vec2f(f32(vi & 1u), f32(vi >> 1u)) * d.zw;
  return V(vec4f(q.x / U.x * 2.0 - 1.0, 1.0 - q.y / U.y * 2.0, 0.5, 1.0), ii);
}
fn side(a: vec2f, b: vec2f, p: vec2f) -> f32 { return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); }
fn covered(j: J, q: vec2i) -> bool {
  if (q.x < 0 || q.y < 0 || q.x >= j.s.z || q.y >= j.s.w) { return false; }
  let p = vec2f(q) + 0.5;
  for (var k = 0u; k < j.t.y; k++) {
    let o = (j.t.x + k) * 3u; let a = tri[o]; let b = tri[o + 1u]; let c3 = tri[o + 2u];
    let s = vec3f(side(a, b, p), side(b, c3, p), side(c3, a, p));
    if (all(s >= vec3f(0.0)) || all(s <= vec3f(0.0))) { return true; }
  }
  return any(textureLoad(c, j.s.xy + q, 0) > vec4f(0.0));
}
fn fetch(j: J, q: vec2i) -> vec4f {
  if (covered(j, q)) { return textureLoad(c, j.s.xy + q, 0); }
  for (var r = 1; r <= 2; r++) {
    var s = vec4f(0.0); var n = 0.0;
    for (var y = -r; y <= r; y++) { for (var x = -r; x <= r; x++) {
      if (max(abs(x), abs(y)) != r) { continue; }
      let t = q + vec2i(x, y);
      if (covered(j, t)) { let w = 1.0 / f32(x * x + y * y); s += textureLoad(c, j.s.xy + t, 0) * w; n += w; }
    } }
    if (n > 0.0) { return s / n; }
  }
  return vec4f(0.0);
}
fn enc(v: vec3f) -> vec3f { let x = saturate(v); return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308)); }
@fragment fn fs(i: V) -> @location(0) vec4f {
  let j = jobs[i.id];
  let q = vec2i(i.p.xy) - j.d.xy + vec2i(j.o.xy);
  var v = fetch(j, q);
  v.a = min(v.a, 1.0);
  if (j.o.w > 0.5) { return vec4f(enc(v.rgb * j.o.z), v.a); }
  return v;
}`;

export const look = (cubic) => `
struct U { vp: mat4x4f, k: vec4f, s: vec4f };   // k: 1/w, 1/h, sharpness, lobe; s: w, h
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var t: texture_2d<f32>;
@group(0) @binding(2) var sm: sampler;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) g: f32 };
@vertex fn vs(@location(0) p: vec3f, @location(1) uv: vec2f, @location(2) g: f32) -> V {
  return V(u.vp * vec4f(p, 1.0), uv, g);
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  ${
    cubic
      ? `
  let sp = i.uv * u.s.xy; let t1 = floor(sp - 0.5) + 0.5; let f = sp - t1;
  let kk = u.k.w;
  let w0 = kk * f * (-1.0 + f * (2.0 - f)); let w1 = 1.0 + f * f * ((kk - 3.0) + (2.0 - kk) * f);
  let w2 = f * (kk + f * ((3.0 - 2.0 * kk) + (kk - 2.0) * f)); let w3 = kk * f * f * (f - 1.0);
  let w12 = w1 + w2; let o12 = (t1 + w2 / w12) * u.k.xy; let o0 = (t1 - 1.0) * u.k.xy; let o3 = (t1 + 2.0) * u.k.xy;
  let m = textureSampleLevel(t, sm, o12, 0.0);
  let a = w12.x * w0.y; let b = w0.x * w12.y; let cc = w12.x * w12.y; let d = w3.x * w12.y; let e = w12.x * w3.y;
  var acc = m * cc + textureSampleLevel(t, sm, vec2f(o12.x, o0.y), 0.0) * a + textureSampleLevel(t, sm, vec2f(o0.x, o12.y), 0.0) * b
    + textureSampleLevel(t, sm, vec2f(o3.x, o12.y), 0.0) * d + textureSampleLevel(t, sm, vec2f(o12.x, o3.y), 0.0) * e;
  acc = max(acc / (a + b + cc + d + e), vec4f(0.0));
  var v = mix(m, acc, u.k.z);`
      : `var v = textureSampleLevel(t, sm, i.uv, 0.0);`
  }
  return vec4f(v.rgb * i.g, min(v.a, 1.0));
}`;

export const PROBE = `
@group(0) @binding(0) var A: texture_2d<f32>;
@group(0) @binding(1) var B: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> res: array<vec4f>;
@group(0) @binding(3) var<uniform> P: vec4f;   // exposure, block, blocks x, blocks y
fn tone(x: vec3f) -> vec3f { let v = max(select(x, vec3f(0.0), x != x), vec3f(0.0)) * P.x; return pow(v / (1.0 + v), vec3f(1.0 / 2.2)); }
fn tone1(x: f32) -> f32 { let v = max(select(x, 0.0, x != x), 0.0) * P.x; return pow(v / (1.0 + v), 1.0 / 2.2); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (f32(g.x) >= P.z || f32(g.y) >= P.w) { return; }
  let dim = vec2i(textureDimensions(A)) - 1; let bs = i32(P.y);
  let bg = tone(vec3f(0.5 / P.x));
  var d = 0.0; var sg = 0.0; var ea = 0.0; var eb = 0.0; var cv = 0.0;
  for (var j = 0; j < bs; j++) { for (var i = 0; i < bs; i++) {
    let q = min(vec2i(g.xy) * bs + vec2i(i, j), dim);
    let qx = min(q + vec2i(1, 0), dim); let qy = min(q + vec2i(0, 1), dim);
    let a = tone(textureLoad(A, q, 0).rgb); let rb = textureLoad(B, q, 0); let b = tone(rb.rgb);
    let df = b - a; d += (abs(df.x) + abs(df.y) + abs(df.z)) / 3.0; sg += (df.x + df.y + df.z) / 3.0;
    let da = abs(a - bg); cv += max(rb.a, min(1.0, (da.x + da.y + da.z) * 2.0));
    ea += abs(a.g - tone1(textureLoad(A, qx, 0).g)) + abs(a.g - tone1(textureLoad(A, qy, 0).g));
    eb += abs(b.g - tone1(textureLoad(B, qx, 0).g)) + abs(b.g - tone1(textureLoad(B, qy, 0).g));
  } }
  let n = f32(bs * bs); let k = (g.y * u32(P.z) + g.x) * 2u;
  res[k] = vec4f(d / n, sg / n, cv / n, 0.0); res[k + 1u] = vec4f(ea / n, eb / n, 0.0, 0.0);
}`;
