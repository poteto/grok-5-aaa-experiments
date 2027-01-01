//

const strip = (c) => c.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
const squash = (s) => strip(s).replace(/\s+/g, '');
const fail = (m) => {
  throw new Error(m);
};
const once = (c, a) => {
  const i = c.indexOf(a);
  if (i < 0 || c.indexOf(a, i + 1) >= 0) fail('anchor: ' + a.slice(0, 50));
  return i;
};
const rep = (c, a, b) => {
  const i = once(c, a);
  return c.slice(0, i) + b + c.slice(i + a.length);
};
function close(c, open) {
  let i = open + 1,
    d = 1;
  while (d && i < c.length) {
    const ch = c[i++];
    if (ch === '{') d++;
    else if (ch === '}') d--;
  }
  if (d) fail('braces');
  return i;
}
function fnAt(c, name) {
  const m = new RegExp('\\bfn\\s+' + name + '\\s*\\(').exec(c);
  if (!m) fail('no fn ' + name);
  const open = c.indexOf('{', m.index),
    end = close(c, open);
  return { start: m.index, open, end, head: c.slice(m.index, open), body: c.slice(open + 1, end - 1) };
}
const ids = (s) => new Set(s.match(/(?<![.\w])[A-Za-z_]\w*/g) || []);
const count = (c, re) => (c.match(re) || []).length;

//
export function items(src) {
  const c = strip(src),
    out = new Map();
  let i = 0;
  while (i < c.length) {
    while (i < c.length && /\s/.test(c[i])) i++;
    if (i >= c.length) break;
    const s = i;
    let d = 0,
      kind = null;
    for (; i < c.length; i++) {
      const ch = c[i];
      if (ch === '(') d++;
      else if (ch === ')') d--;
      else if (ch === '{' && !d) {
        kind = /\b(fn|struct)\s+\w+/.exec(c.slice(s, i));
        i = close(c, i);
        if (c[i] === ';') i++;
        break;
      } else if (ch === ';' && !d) {
        i++;
        break;
      }
    }
    const t = c.slice(s, i).trim();
    const m = /\b(fn|struct|const|alias|override|var)\s*(?:<[^>]*>)?\s*([A-Za-z_]\w*)/.exec(t);
    if (!m) {
      if (/^(enable|requires|diagnostic)/.test(t)) out.set('#' + out.size, { kind: 'dir', t });
      continue;
    }
    const it = { kind: m[1], name: m[2], t, at: s };
    const g = /@group\s*\(\s*(\d+)[iu]?\s*\)/.exec(t),
      b = /@binding\s*\(\s*(\d+)[iu]?\s*\)/.exec(t);
    if (m[1] === 'var' && g && b) {
      it.kind = 'res';
      it.g = +g[1];
      it.b = +b[1];
      it.type = t
        .slice(t.indexOf(':', t.indexOf(m[2])) + 1)
        .replace(/;\s*$/, '')
        .trim();
      it.space = (/var\s*<([^>]*)>/.exec(t) || [])[1]?.replace(/\s/g, '') || '';
    }
    out.set(m[2], it);
  }
  return out;
}
//
function reach(M, text, stop) {
  const seen = new Set(),
    todo = [...ids(text)];
  while (todo.length) {
    const n = todo.pop();
    if (seen.has(n)) continue;
    const it = M.get(n);
    if (!it || (stop && stop(it))) continue;
    seen.add(n);
    for (const k of ids(it.t)) if (k !== n && !seen.has(k)) todo.push(k);
  }
  return seen;
}
const resOf = (M, name) => {
  const r = M.get(name);
  if (!r || r.kind !== 'res') fail('no ' + name);
  return r;
};
const HEAD = (e) => `@compute @workgroup_size(8, 8) fn ${e}(@builtin(global_invocation_id) gid: vec3u) {`;
const OWN = (T, ret, tail) =>
  squash(
    `fn owned(inst: u32, part: u32) -> ${ret} { if (inst == 0u || part == 0u || inst > ${T}[0]) { return ${ret === 'bool' ? 'false' : '0u'}; } let b = 1u + (inst - 1u) * 3u; let first = ${T}[b]; let n = ${T}[b + 1u]; if (n == 0u || part < first || part >= first + n) { return ${ret === 'bool' ? 'false' : '0u'}; } return ${T}[${T}[b + 2u] + part - first]${tail}; }`,
  );

/*                                                                                                                             */
export function readLean(src, entry) {
  const M = items(src),
    E = M.get(entry);
  if (!E || squash(E.t.slice(0, E.t.indexOf('{') + 1)) !== squash(HEAD(entry))) fail('lean entry');
  const U = resOf(M, 'olU'),
    O = resOf(M, 'olOwn'),
    W = resOf(M, 'olOut');
  if (
    U.g !== 1 ||
    O.g !== 1 ||
    W.g !== 1 ||
    U.space !== 'uniform' ||
    O.space !== 'storage,read' ||
    !/write/.test(W.type)
  )
    fail('lean bindings');
  if (squash(M.get('owned')?.t || '') !== OWN('olOwn', 'bool', ' == 1u')) fail('lean table');
  const all = reach(M, E.t);
  if (all.has('olLit')) fail('lean reads the lit frame');
  for (const n of all) {
    const r = M.get(n);
    if (r.kind === 'res' && /texture_storage/.test(r.type) && n !== 'olOut') fail('lean writes ' + n);
  }
  let b = E.t.slice(E.t.indexOf('{') + 1, E.t.lastIndexOf('}'));
  const pre =
    /^\s*if \(any\(vec2f\(gid\.xy\) >= OF\.res\.xy\)\) \{ return; \}\s*let px = vec2i\(gid\.xy\); let d = g_depth\(px\);\s*if \(d > 1e8\) \{ return; \}\s*let S = textureLoad\(gt_source, px, 0\);\s*if \(owned\(S\.a, S\.r\)\) \{ return; \}\s*/.exec(
      b,
    );
  if (!pre) fail('lean head');
  b = b.slice(pre[0].length);
  const post = /textureStore\(olOut, px, [^;]*\);\s*$/.exec(b);
  if (!post) fail('lean tail');
  b = b.slice(0, post.index);
  if (/\breturn\b[^;]/.test(b.replace(/\breturn\s*;/g, ''))) fail('lean return');
  b = b.replace(/let sa = textureLoad\(olSh, px, 0\);/, '');
  if (/\bsa\b/.test(b)) fail('lean choice reads shadows');
  b = b.replace(/\breturn\s*;/g, 'return true;');
  const need = reach(M, b + ' g_load g_depth g_ray g_pos G OfFrame OfLight');
  for (const n of need) {
    const r = M.get(n);
    if (r.kind === 'res' && r.g !== 0 && n !== 'olU') fail('lean choice reads ' + n);
    if (r.kind === 'override' || (r.kind === 'fn' && /@compute/.test(r.t))) fail('lean choice');
  }
  //
  if (U.b >= 20 || /\bll[A-Z]/.test(src)) fail('lean names');
  const g0 = [...M.values()]
    .filter((r) => r.kind === 'res' && r.g === 0)
    .map((r) => r.b + ':' + r.name)
    .join();
  if (!/0:OF,.*2:gt_normal,3:gt_albedo,4:gt_emission,5:gt_depth,6:gt_id,.*9:gt_source/.test(g0)) fail('lean g-buffer');
  //
  const KNOWN = squash(
    `let g = g_load(px); let alb = g.albedo; let mx = max(alb.r, max(alb.g, alb.b)); if (mx < 0.004 && g.metal < 0.01 && g.f0 < 0.005 && g.rough > 0.8) { return true; } if (g.rough < 0.3) {`,
  );
  const q = squash(b);
  let quick = false;
  if (q.startsWith(KNOWN)) {
    const o = KNOWN.length - 1;
    quick =
      close(q, o) === q.length &&
      q.startsWith(
        KNOWN +
          squash(
            'var near = 0.0; for (var i = 15; i < 19; i++) { let h = V(i); if (h.w > 0.0) { near = max(near, 1.0 - smoothstep(h.w * 0.8, h.w, distance(g.wpos, h.xyz))); } } if (near > 0.0) {',
          ),
      ) &&
      squash(M.get('g_load')?.t || '').includes(squash('g.pos = g_pos(pix); g.wpos = g.pos + OF.cam.xyz;')) &&
      squash(M.get('g_load')?.t || '').includes(squash('g.rough = A.w; g.albedo = B.rgb * B.rgb; g.metal = B.a;')) &&
      squash(M.get('g_load').t).includes('letA=textureLoad(gt_normal,pix,0);letB=textureLoad(gt_albedo,pix,0);');
  }
  const code = [...M.values()]
    .filter((r) => r.kind === 'dir' || need.has(r.name) || (r.kind === 'res' && r.g === 0))
    .map((r) => r.t)
    .join('\n');
  return {
    code,
    body: b,
    quick,
    u: U.b,
    usesU: need.has('olU'),
    own: O.b,
    out: W.b,
    g0: [...M.values()].filter((r) => r.kind === 'res' && r.g === 0).map((r) => r.b),
  };
}

/*                                                                                                             */
export function readMirror(src, entry) {
  const M = items(src),
    E = M.get(entry);
  if (!E || squash(E.t.slice(0, E.t.indexOf('{') + 1)) !== squash(HEAD(entry))) fail('mirror entry');
  const U = resOf(M, 'smU'),
    O = resOf(M, 'smOwn'),
    W = resOf(M, 'smOut');
  if (
    U.g !== 1 ||
    O.g !== 1 ||
    W.g !== 1 ||
    U.space !== 'uniform' ||
    O.space !== 'storage,read' ||
    !/write/.test(W.type)
  )
    fail('mirror bindings');
  if (squash(M.get('owned')?.t || '') !== OWN('smOwn', 'u32', '')) fail('mirror table');
  if (
    squash(M.get('V')?.t || '') !== 'fnV(i:i32)->vec4f{returnsmU.v[i];}' ||
    !/^struct\w+\{v:array<vec4f,\w+>,?\};?$/.test(squash(M.get(U.type)?.t || ''))
  )
    fail('mirror V');
  const b = E.t.slice(E.t.indexOf('{') + 1, E.t.lastIndexOf('}'));
  const pre =
    /^\s*if \(any\(vec2f\(gid\.xy\) >= OF\.res\.xy\)\) \{ return; \}\s*let px = vec2i\(gid\.xy\);\s*let S = textureLoad\(gt_source, px, 0\);\s*var kind = 0u;\s*if \(V\(19\)\.x > 0\.5\) \{ kind = owned\(S\.a, S\.r\); if \(kind == 0u\) \{ return; \} \}\s*let d = g_depth\(px\); if \(d > 1e8\) \{ return; \}/.exec(
      b,
    );
  if (!pre) fail('mirror head');
  let rest = b.slice(pre[0].length);
  const z = rest.indexOf('if (kind == 0u) {');
  if (z >= 0) {
    const e = close(rest, z + 16);
    if (/\bkind\s*=[^=]/.test(rest.slice(0, z))) fail('mirror kind');
    rest = rest.slice(0, z) + rest.slice(e);
  }
  const s = rest.indexOf('if (V(41).x > 0.0) {');
  if (s < 0) fail('mirror satin');
  const e = close(rest, s + 19),
    blk = rest.slice(s + 20, e - 1),
    before = rest.slice(0, s);
  if (/\breturn\b|textureStore/.test(before)) fail('mirror leaves early');
  if (
    !/textureStore\(smOut, px, [^;]*\);\s*return;\s*$/.test(blk) ||
    count(blk, /\breturn\b/g) !== 1 ||
    count(blk, /textureStore/g) !== 1
  )
    fail('mirror satin tail');
  const live = before + blk,
    all = reach(M, live);
  for (const n of all) {
    const r = M.get(n);
    if (r.kind === 'res' && /texture_storage|read_write/.test(r.type + r.space) && n !== 'smOut')
      fail('mirror writes ' + n);
    if (r.kind === 'fn' && /\bsmLit\b/.test(r.t)) {
      //
      if (new RegExp('(?<![.\\w])' + n + '\\s*\\(').test(live)) fail('mirror reads the lit frame');
      for (const k of all) {
        const f = M.get(k);
        if (k === n || f.kind !== 'fn') continue;
        const calls = count(f.t, new RegExp('(?<![.\\w])' + n + '\\s*\\(', 'g'));
        if (!calls) continue;
        if (
          k !== 'nearby' ||
          !/let K = V\(17\);/.test(f.t) ||
          count(f.t, /\b(let|var)\s+K\b/g) !== 1 ||
          count(f.t, new RegExp('if \\(K\\.z > 0\\.0\\) \\{ let s = ' + n + '\\(', 'g')) !== calls
        )
          fail('mirror reads the lit frame');
      }
    }
  }
  if (/\bsmLit\b/.test(live)) fail('mirror reads the lit frame');
  return { u: U.b, own: O.b, out: W.b };
}

/*                                                                                  */
export function readOther(src, entry) {
  const M = items(src);
  if (!entry) {
    const l = [...M.values()].filter((r) => r.kind === 'fn' && /@compute/.test(r.t));
    if (l.length !== 1) return null;
    entry = l[0].name;
  }
  const E = M.get(entry);
  if (!E) return null;
  const res = new Map();
  for (const n of reach(M, E.t)) {
    const r = M.get(n);
    if (r.kind === 'res')
      res.set(
        r.g * 1000 + r.b,
        /^texture_storage_2d<[^,]+,\s*write>$/.test(r.type) ? 'w' : /texture/.test(r.type) ? 'r' : 'o',
      );
  }
  return res;
}

//
//
//
export const ROW = 1024;
const own = (f, T, test) =>
  `fn ${f}(inst: u32, part: u32) -> bool { if (inst == 0u || part == 0u || inst > ${T}[0]) { return false; } let b = 1u + (inst - 1u) * 3u; let first = ${T}[b]; let n = ${T}[b + 1u]; if (n == 0u || part < first || part >= first + n) { return false; } return ${T}[${T}[b + 2u] + part - first] ${test}; }`;
export const grid = (w, h) => {
  const gx = Math.ceil(w / 16),
    gy = Math.ceil(h / 16);
  return { w, h, gx, gy, size: 1 + gx * gy * 4 };
};
export function classifier(L) {
  const quick = L.quick
    ? `let r = textureLoad(gt_normal, px, 0).w;
  if (r >= 0.3) { if (r <= 0.8) { return false; } let q = textureLoad(gt_albedo, px, 0); if (q.a >= 0.011 || max(q.r, max(q.g, q.b)) > 0.07) { return false; } }
  else { let wp = g_ray(vec2f(px) + 0.5) * g_depth(px) + OF.cam.xyz; var near = false;
    for (var i = 15; i < 19; i++) { let h = V(i); let e = wp - h.xyz; if (h.w > 0.0 && dot(e, e) < h.w * h.w * 1.001 + 1e-6) { near = true; } }
    if (!near) { return false; } }`
    : '';
  return (
    L.code +
    `
@group(1) @binding(20) var<storage, read> llOwnA: array<u32>;
@group(1) @binding(21) var<storage, read> llOwnB: array<u32>;
@group(1) @binding(22) var<storage, read_write> llM: array<u32>;
@group(1) @binding(23) var<uniform> llK: vec4u;
${own('llA', 'llOwnA', '== 1u')}
${own('llB', 'llOwnB', '!= 0u')}
fn llLeft(gid: vec3u, px: vec2i, d: f32, S: vec4u) -> bool {
${L.body}
  return false;
}
fn llNeed(p: vec2u) -> bool {
  let px = vec2i(p);
  if (llK.x != 0u) { let S = textureLoad(gt_source, px, 0); if (llA(S.a, S.r)) { return !llB(S.a, S.r) && g_depth(px) <= 1e8; } }
  ${quick}
  let d = g_depth(px); if (d > 1e8) { return false; }
  let S = textureLoad(gt_source, px, 0);
  if (llA(S.a, S.r)) { return false; }
  return llLeft(vec3u(p, 0u), px, d, S);
}
var<workgroup> llHit: atomic<u32>;
@compute @workgroup_size(8, 8) fn llFind(@builtin(workgroup_id) w: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_id) l: vec3u) {
  let lim = vec2u(OF.res.xy); var m = 0u;
  for (var k = 0u; k < 4u; k++) {
    let p = w.xy * 16u + vec2u(k & 1u, k >> 1u) * 8u + l.xy;
    if (all(p < lim)) { if (llNeed(p)) { m |= 1u << k; } }
  }
  if (m != 0u) { atomicOr(&llHit, m); }
  workgroupBarrier();
  if (l.x == 0u && l.y == 0u) { llM[w.y * nw.x + w.x] = atomicLoad(&llHit); }
}
`
  );
}
export function planner({ gx, gy }) {
  const nG = gx * gy,
    per = Math.ceil(nG / 256);
  return `
@group(0) @binding(0) var<storage, read> M: array<u32>;
@group(0) @binding(1) var<storage, read_write> T: array<u32>;
@group(0) @binding(2) var<storage, read_write> A: array<u32>;
var<workgroup> pre: array<u32, 256>;
@compute @workgroup_size(256) fn llPlan(@builtin(local_invocation_index) i: u32) {
  let g0 = min(i * ${per}u, ${nG}u); let g1 = min(g0 + ${per}u, ${nG}u);
  var c = 0u; for (var g = g0; g < g1; g++) { c += countOneBits(M[g]); }
  pre[i] = c; workgroupBarrier();
  for (var s = 1u; s < 256u; s <<= 1u) { var a = 0u; if (i >= s) { a = pre[i - s]; } workgroupBarrier(); pre[i] += a; workgroupBarrier(); }
  var at = pre[i] - c;
  if (i == 255u) { let n = at + c; T[0] = n; A[0] = min(n, ${ROW}u); A[1] = (n + ${ROW - 1}u) / ${ROW}u; A[2] = 1u; }
  if (c > 0u) { for (var g = g0; g < g1; g++) { let m = M[g]; if (m == 0u) { continue; }
    for (var k = 0u; k < 4u; k++) { if ((m & (1u << k)) == 0u) { continue; }
      let t = vec2u(g % ${gx}u, g / ${gx}u) * 2u + vec2u(k & 1u, k >> 1u);
      T[1u + at] = t.x | (t.y << 16u); at++;
    } } }
}
`;
}

//
export function shadeVariants(src, groups) {
  const c = strip(src),
    O = 'hkOut(px, col, sh, ao);';
  once(c, O);
  once(c, HEAD('shade_'));
  const H = fnAt(c, 'hkOut'),
    b = fnAt(c, 'shade_').body;
  if (
    count(c, /\bhkOut\s*\(/g) !== 2 ||
    count(c, /(?<![.\w])out_\b/g) !== 3 ||
    count(c, /(?<![.\w])hS\b/g) !== 3 ||
    count(c, /texture_storage|read_write/g) !== 2
  )
    fail('shade outputs');
  if (b.slice(b.indexOf(O) + O.length).trim()) fail('shade tail');
  if (
    /var\s*<\s*workgroup|workgroupBarrier|storageBarrier|subgroup/.test(c) ||
    c.includes(`@group(${groups})`) ||
    /\bll[Twile]\b/.test(c)
  )
    fail('shade shape');
  const st = 'textureStore(out_, px, vec4f(o, 1.0));';
  once(H.body, st);
  once(H.body, 'textureStore(hS, px, vec4f(sh, ao, 0, 1));');
  return {
    lean: rep(rep(c, O, 'hkOut(px, vec3f(0), sh, ao);'), st, ''),
    full: rep(
      c,
      HEAD('shade_'),
      `@group(${groups}) @binding(0) var<storage, read> llT: array<u32>;
@compute @workgroup_size(8, 8) fn shade_(@builtin(workgroup_id) llw: vec3u, @builtin(local_invocation_id) lll: vec3u) {
  let lli = llw.y * ${ROW}u + llw.x; if (lli >= llT[0]) { return; }
  let lle = llT[1u + lli]; let gid = vec3u((lle & 65535u) * 8u + lll.x, (lle >> 16u) * 8u + lll.y, 0u);`,
    ),
  };
}

//
const SOFT = `let r = clamp(rad / max(foot, 1e-4), 0.0, OF.res.y * 0.012);
  if (r < 1.5) { return c0; }
  let lim = vec2i(OF.res.xy) - 1; var acc = c0; var w = 1.0;
  let reach = r * foot * 4.0 + 0.05;
  var same = true;
  for (var i = 0; i < 4; i++) {
    let a = f32(i) * 1.5708 + 0.6;
    let q = clamp(px + vec2i(round(vec2f(cos(a), sin(a)) * r)), vec2i(0), lim);
    if (abs(textureLoad(smSh, q, 0).x - c0) > 0.02) { same = false; break; }
  }
  if (same) { return c0; }
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 2.39996; let rr = r * sqrt((f32(i) + 0.5) / 8.0);
    let q = clamp(px + vec2i(round(vec2f(cos(a), sin(a)) * rr)), vec2i(0), lim);
    if (abs(g_depth(q) - d0) > reach) { continue; }
    acc += textureLoad(smSh, q, 0).x; w += 1.0;
  }
  return acc / w;`;
export function unrollSoft(c) {
  if (!c.includes('fn softShade(')) return null;
  try {
    const s = strip(c),
      F = fnAt(s, 'softShade');
    if (
      squash(F.head) !== 'fnsoftShade(px:vec2i,c0:f32,d0:f32,rad:f32,foot:f32)->f32' ||
      squash(F.body) !== squash(SOFT)
    )
      return null;
    const f = (x) => x.toFixed(7),
      dir = (a) => `vec2f(${f(Math.cos(a))}, ${f(Math.sin(a))})`;
    let o = `let r = clamp(rad / max(foot, 1e-4), 0.0, OF.res.y * 0.012);
  if (r < 1.5) { return c0; }
  let lim = vec2i(OF.res.xy) - 1; var acc = c0; var w = 1.0;
  let reach = r * foot * 4.0 + 0.05;
  var same = true;\n`;
    for (let i = 0; i < 4; i++)
      o += `if (abs(textureLoad(smSh, clamp(px + vec2i(round(${dir(i * 1.5708 + 0.6)} * r)), vec2i(0), lim), 0).x - c0) > 0.02) { same = false; }\n`;
    o += 'if (same) { return c0; }\n';
    for (let i = 0; i < 8; i++)
      o += `{ let q = clamp(px + vec2i(round(${dir(i * 2.39996)} * (r * ${f(Math.sqrt((i + 0.5) / 8))}))), vec2i(0), lim); if (abs(g_depth(q) - d0) <= reach) { acc += textureLoad(smSh, q, 0).x; w += 1.0; } }\n`;
    return c.slice(0, F.open + 1) + o + 'return acc / w;' + c.slice(F.end - 1);
  } catch {
    return null;
  }
}

/*                                                                              */
export function covered(A, B) {
  const get = (T, k, p) => {
    if (k >= T[0]) return 0;
    const b = 1 + k * 3,
      f = T[b],
      n = T[b + 1];
    return !n || p < f || p >= f + n ? 0 : T[T[b + 2] + p - f] || 0;
  };
  for (let k = 0; k < A[0]; k++) {
    const b = 1 + k * 3;
    if (b + 2 >= A.length) return false;
    for (let j = 0; j < A[b + 1]; j++) if (A[A[b + 2] + j] === 1 && !get(B, k, A[b] + j)) return false;
  }
  return true;
}
