//
//
//

function close(c, i, a = '{', b = '}') {
  let d = 0;
  for (; i < c.length; i++) {
    const ch = c[i];
    if (ch === a) d++;
    else if (ch === b && !--d) return i + 1;
  }
  return -1;
}
function find(c, n) {
  const m = new RegExp(`\\bfn\\s+${n}\\s*\\(`).exec(c);
  if (!m) return null;
  const p = m.index + m[0].length - 1,
    q = close(c, p, '(', ')'),
    o = c.indexOf('{', q),
    e = close(c, o);
  return q < 0 || e < 0 ? null : { o, e, sig: c.slice(p + 1, o).replace(/\s/g, ''), body: c.slice(o + 1, e - 1) };
}
const RX = new Map();
//
function rx(s) {
  let r = RX.get(s);
  if (!r) {
    r = new RegExp(
      s
        .trim()
        .match(/\w+|[^\s\w]/g)
        .map(
          (t, i, a) =>
            (i && /^\w/.test(t) && /^\w/.test(a[i - 1]) ? '\\s+' : i ? '\\s*' : '') +
            t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        )
        .join(''),
    );
    RX.set(s, r);
  }
  return r;
}
const NO = {};
const has = (b, s) => rx(s).test(b);
const sub = (b, s, t) => {
  const r = rx(s);
  if (!r.test(b)) throw NO;
  return b.replace(r, () => t);
};
const need = (v) => {
  if (!v) throw NO;
};
const count = (b, re) => (b.match(re) || []).length;
const args = (s) => {
  const o = [];
  let d = 0,
    a = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(') d++;
    else if (ch === ')') d--;
    else if (ch === ',' && !d) {
      o.push(s.slice(a, i).trim());
      a = i + 1;
    }
  }
  o.push(s.slice(a).trim());
  return o;
};
const callers = (c, n) => count(c, new RegExp(`(?<![.\\w])${n}\\s*\\(`, 'g')) - 1;

const WELD =
  'struct trm_W { a: f32, d: f32, strip: i32, ga: vec2f, gd: vec2f, k: f32, hot: f32, key: f32, seed: u32 };\n';
const weld = (s) => {
  const a = args(s);
  need(a.length === 9);
  return `trm_W(${a.join(', ')})`;
};
const WCALL = 'st_weld(trm_w.a, trm_w.d, trm_w.strip, trm_w.ga, trm_w.gd, trm_w.k, trm_w.hot, trm_w.key, trm_w.seed)';
const WSIG = 'a:f32,d:f32,strip:i32,ga:vec2f,gd:vec2f,k:f32,hot:f32,key:f32,seed:u32)->StF';

//
const R = [];
const rule = (name, fn, sig, f) => R.push({ name, fn, sig, f });

//
rule('weld-taps', 'x13hms_w', 'uv:vec2f,v:u32,dx:vec2f,dy:vec2f)->vec4f', (b) => {
  need(
    has(
      b,
      `let k = x13hms_k;
let a = dot(dx, dx); let b = dot(dy, dy);
if (k <= 0.0 || max(a, b) < 4.0 * min(a, b)) { return hm_steel_sw(uv, v, dx, dy); }
let sw = a < b;
let L = select(dx, dy, sw); let S = select(dy, dx, sw);
let l = L * mix(1.0, 0.5, k); let o = L * (0.25 * k);
let p = uv - o; let q = uv + o;
return (hm_steel_sw(vec2f(p.x, clamp(p.y, -0.031, 0.031)), v, l, S) + hm_steel_sw(vec2f(q.x, clamp(q.y, -0.031, 0.031)), v, l, S)) * 0.5;`,
    ),
  );
  return `
let k = x13hms_k;
let a = dot(dx, dx); let b = dot(dy, dy);
let one = k <= 0.0 || max(a, b) < 4.0 * min(a, b);
let sw = a < b;
let L = select(dx, dy, sw); let S = select(dy, dx, sw);
let l = select(L * mix(1.0, 0.5, k), dx, one); let o = L * (0.25 * k);
let p = uv - o; let q = uv + o;
let p0 = select(vec2f(p.x, clamp(p.y, -0.031, 0.031)), uv, one); let p1 = vec2f(q.x, clamp(q.y, -0.031, 0.031));
let s1 = select(S, dy, one);
let n = select(2, 1, one);
var t0 = vec4f(0.0); var t1 = vec4f(0.0);
for (var j = 0; j < n; j++) {
let t = hm_steel_sw(select(p0, p1, j == 1), v, l, s1);
if (j == 0) { t0 = t; } else { t1 = t; }
}
if (one) { return t0; }
return (t0 + t1) * 0.5;
`;
});
rule('grain-taps', 'x13hms_g', 'uv:vec2f,dx:vec2f,dy:vec2f,fp:f32)->vec4f', (b) => {
  need(
    has(
      b,
      `let k = x13hms_k;
if (k <= 0.0) { return hm_steel_sg(uv, dx, dy, fp); }
let a = dot(dx, dx); let b = dot(dy, dy); let sw = a < b;
let L = select(dx, dy, sw); let S = select(dy, dx, sw);
let s = S * mix(1.0, 0.8, k);
var g: vec4f;
if (max(a, b) > 3.0 * min(a, b)) {
let l = L * mix(1.0, 0.45, k); let o = L * (0.25 * k);
g = (hm_steel_sg(uv - o, l, s, fp) + hm_steel_sg(uv + o, l, s, fp)) * 0.5;
} else { g = hm_steel_sg(uv, L * mix(1.0, 0.8, k), s, fp); }
return g * (1.0 + vec4f(0.0, 0.0, 0.15, 0.3) * k);`,
    ),
  );
  return `
let k = x13hms_k;
let off = k <= 0.0;
let a = dot(dx, dx); let b = dot(dy, dy); let sw = a < b;
let L = select(dx, dy, sw); let S = select(dy, dx, sw);
let two = !off && max(a, b) > 3.0 * min(a, b);
let l = select(select(L * mix(1.0, 0.8, k), L * mix(1.0, 0.45, k), two), dx, off);
let s = select(S * mix(1.0, 0.8, k), dy, off);
let o = L * (0.25 * k);
let p0 = select(uv, uv - o, two); let p1 = uv + o;
let n = select(1, 2, two);
var g = vec4f(0.0); var g1 = vec4f(0.0);
for (var j = 0; j < n; j++) {
let t = hm_steel_sg(select(p0, p1, j == 1), l, s, fp);
if (j == 0) { g = t; } else { g1 = t; }
}
if (off) { return g; }
if (two) { g = (g + g1) * 0.5; }
return g * (1.0 + vec4f(0.0, 0.0, 0.15, 0.3) * k);
`;
});
rule('welds', 'st_eval', null, (b, x) => {
  need(x.sig('st_weld') === WSIG);
  const m =
    /if \(abs\(d\) < 0\.18 \+ fpx\.y \* 2\.0\) \{\s*let W = st_welds\[wi\];\s*let wb = i32\(W\.w \+ 0\.5\); let fl = select\(1\.0, -1\.0, \(wb & 16\) != 0\);\s*var w = st_weld\((.*)\);\s*w\.sl\.x \*= fl;\s*m = st_add\(m, w, false\);\s*if \(\(wb & 32\) != 0\) \{ m = st_add\(m, st_weld\((.*)\), false\); \}\s*\}\s*if \(barrel\) \{\s*if \(abs\(dsm\) < 0\.09 \+ fpx\.x \* 2\.0\) \{\s*var w = st_weld\((.*)\);\s*w\.sl \*= mk_ss\(0\.0, 0\.06, abs\(d\)\);\s*m = st_add\(m, w, true\);\s*\}\s*\} else \{\s*m = st_add\(m, st_weld\((.*)\), true\);\s*m = st_add\(m, st_weld\((.*)\), false\);\s*\}/.exec(
      b,
    );
  need(m);
  x.add(WELD);
  return b.replace(
    m[0],
    () => `{
let trm_r = abs(d) < 0.18 + fpx.y * 2.0;
let W = st_welds[wi];
let wb = i32(W.w + 0.5); let fl = select(1.0, -1.0, (wb & 16) != 0);
let trm_a = select(2, 0, trm_r); let trm_z = select(4, 3, barrel);
for (var trm_j = trm_a; trm_j < trm_z; trm_j++) {
var trm_w: trm_W;
if (trm_j == 0) { trm_w = ${weld(m[1])}; }
else if (trm_j == 1) { if ((wb & 32) == 0) { continue; } trm_w = ${weld(m[2])}; }
else if (trm_j == 3) { trm_w = ${weld(m[5])}; }
else if (barrel) { if (!(abs(dsm) < 0.09 + fpx.x * 2.0)) { continue; } trm_w = ${weld(m[3])}; }
else { trm_w = ${weld(m[4])}; }
var w = ${WCALL};
if (trm_j == 0) { w.sl.x *= fl; } else if (trm_j == 2 && barrel) { w.sl *= mk_ss(0.0, 0.06, abs(d)); }
m = st_add(m, w, trm_j == 2);
}
}`,
  );
});
rule('flap-welds', 'st_flap', null, (b, x) => {
  need(x.sig('st_weld') === WSIG);
  const m =
    /if \(rr\.z > 0\.62 && inb > 0\.5\) \{ m = st_add\(m, st_weld\((.*)\), true\); \}\s*m = st_add\(m, st_weld\((.*)\), false\);\s*(m = st_rib\(.*\);)\s*(let sk = .*;)\s*(m = st_rib\(.*\);)\s*if \(aft\) \{ m = st_add\(m, st_weld\((.*)\), false\); \}/.exec(
      b,
    );
  need(m);
  x.add(WELD);
  return b.replace(
    m[0],
    () => `${m[4]}
for (var trm_j = select(1, 0, rr.z > 0.62 && inb > 0.5); trm_j < select(2, 3, aft); trm_j++) {
var trm_w: trm_W;
if (trm_j == 0) { trm_w = ${weld(m[1])}; } else if (trm_j == 1) { trm_w = ${weld(m[2])}; } else { trm_w = ${weld(m[6])}; }
m = st_add(m, ${WCALL}, trm_j == 0);
if (trm_j == 1) { ${m[3]} ${m[5]} }
}`,
  );
});
rule('feature', 'sk_feature', 'c:SkCtx)->SkSurf', (b) => {
  need(
    has(
      b,
      `switch c.tag {
case 1u: { return ft_raceway(c); }
case 2u: { return ft_knuckle(c); }
case 3u, 5u, 4u: { return ft_piece(c); }
case 6u: {
if (c.steel) { return ft_piece(c); }
var s = sk_tile_base(c); s.albedo = skn_TILE * 2.0; return s;
}
case 7u: { return ft_hardware(c); }
default: { return sk_steel_base(c); }
}`,
    ),
  );
  return `
switch select(c.tag, 3u, c.tag == 6u && c.steel) {
case 1u: { return ft_raceway(c); }
case 2u: { return ft_knuckle(c); }
case 3u, 5u, 4u: { return ft_piece(c); }
case 6u: { var s = sk_tile_base(c); s.albedo = skn_TILE * 2.0; return s; }
case 7u: { return ft_hardware(c); }
default: { return sk_steel_base(c); }
}
`;
});

/*                                                             */
function overwrites(c) {
  const f = find(c, 'glv_finish'),
    p = f && /^(\w+):MkOut,/.exec(f.sig);
  if (!p) return false;
  const b0 = p[1];
  let b = f.body;
  const m = new RegExp(`var\\s+o\\s*=\\s*${b0}\\s*;\\s*o\\.emit\\s*=[^;]+;\\s*o\\.selfShadow\\s*=[^;]+;`).exec(b);
  if (!m) return false;
  b = b.replace(m[0], '');
  for (let k; (k = /\bif\s*\(?\s*false\s*\)?\s*\{/.exec(b));) {
    const o = k.index + k[0].length - 1,
      e = close(b, o);
    if (e < 0 || /^\s*else/.test(b.slice(e))) break;
    b = b.slice(0, k.index) + b.slice(e);
  }
  if (new RegExp(`(?<![.\\w])${b0}\\b`).test(b)) return false;
  //
  const parts = b.split(/\breturn\b/);
  for (let i = 0; i < parts.length - 1; i++) {
    const p = i ? parts[i].slice(parts[i].indexOf(';') + 1) : parts[i];
    if (!/^\s*o\s*;/.test(parts[i + 1])) return false;
    const s = p.search(/(?<![.\w])o\.s\s*=\s*s\s*;/),
      c = p.search(/(?<![.\w])o\.occl\s*=/);
    if (s < 0 || c < 0) return false;
    if (/(?<![.\w])o\b/.test(p.slice(0, Math.min(s, c)))) return false;
    const pre = p.slice(0, Math.min(s, c));
    let d = 0;
    for (const ch of pre) d += ch === '{' ? 1 : ch === '}' ? -1 : 0;
    if (i < parts.length - 2) {
      if (/\}/.test(p.slice(Math.min(s, c)))) return false;
    } else if (
      d !== 0 &&
      !(
        d === 1 &&
        /if\b[^{}]*\{[^{}]*$/.test(pre) &&
        /^[^{}]*\}\s*else\s*\{[^{}]*o\.s\s*=\s*s\s*;[^{}]*o\.occl\s*=/.test(p.slice(Math.min(s, c)))
      )
    )
      return false;
  }
  return true;
}

const norm = (b) => b.replace(/\s+/g, '');
const TOP = /^leto=sf_base\(i,V,x\);(if(false|\(false\))\{returno;\})?returnsf_finish\(o,i,V,x\);$/;
//
function quiet(x, from, readers) {
  const W = x.reach(from),
    O = [...x.reach('fpx_body', 'of_material'), ...readers.flatMap((r) => [...x.reach(r)])];
  const wb = [...W].map(x.live).join('\n'),
    ob = O.map(x.live).join('\n');
  if (/atomic|textureStore/.test(wb)) return false;
  for (const m of x.src.matchAll(/var\s*<\s*private\s*>\s*(\w+)/g)) {
    const v = m[1];
    if (/^lodc_|^lkm_/.test(v)) continue;
    if (
      new RegExp(`(?<![.\\w])${v}(\\.\\w+|\\[[^\\]]*\\])*\\s*([-+*/&|^]?=(?!=)|\\+\\+|--)`).test(wb) &&
      new RegExp(`(?<![.\\w])${v}\\b`).test(ob)
    )
      return false;
  }
  return true;
}
const SKIP = ' var o: MkOut; return o; ';

rule('clouds', 'gm_sky', null, (b) =>
  sub(
    b,
    `let cl = gm_cloud(p, lead, fp, n);
var rel = 0.75 + 0.35 * cl.y; var sh = 0.0;
if (n > 3) {
let lo = vec2f(dot(Ls, tx), dot(Ls, tz));
let c2 = gm_cloud(p + rot * lo * 0.05, lead, fp * 2.0, 3);
rel = clamp(rel + (cl.y - c2.y) * 0.8, 0.55, 1.25); sh = c2.x;
}`,
    `let lo = vec2f(dot(Ls, tx), dot(Ls, tz));
let trm_n = select(1, 2, n > 3);
var cl = vec2f(0.0); var c2 = vec2f(0.0);
for (var trm_j = 0; trm_j < trm_n; trm_j++) {
let trm_b = trm_j == 1;
let trm_c = gm_cloud(select(p, p + rot * lo * 0.05, trm_b), lead, select(fp, fp * 2.0, trm_b), select(n, 3, trm_b));
if (trm_b) { c2 = trm_c; } else { cl = trm_c; }
}
var rel = 0.75 + 0.35 * cl.y; var sh = 0.0;
if (n > 3) {
rel = clamp(rel + (cl.y - c2.y) * 0.8, 0.55, 1.25); sh = c2.x;
}`,
  ),
);

//
rule('suit-only', 'dsu_next', null, (b, x) => {
  need(norm(b) === 'if((x.user.x>>24u)==111u){returnfab_eval(i,V,x);}returnfab_next(i,V,x);');
  const B = x.body('fpx_body'),
    T = 'if (lkm_half || !(((x.user.x >> 24u) == 109u || (x.user.x >> 24u) == 111u))';
  const both = B.includes(T + ') { discard; return; }');
  need(both || B.includes(T + ' || (((x.user.x >> 24u) == 109u))) { discard; return; }'));
  need(
    count(B, /x\.user = p3\.zw;/g) === 2 &&
      count(B, /\bx\.user(\.\w+)?\s*=[^=]/g) === 2 &&
      count(B, /let p3 = mr_tab\[A\.part \* 4u \+ 3u\];/g) === 2 &&
      count(B, /let A = /g) === 1,
  );
  need(x.callers('of_material') === 1 && x.callers('dsu_next') === 1 && x.callers('sf_base') === 1);
  for (const n of ['sf_base', 'hx_base', 'lbg_next', 'lhd_base', 'lhd_next']) {
    const w = x
      .body(n)
      .replace(/if false \{ y\.user = vec2u\(0u\);/, '')
      .replace('lbg_x.user.x = x.user.x & 0xFFFFFF7Fu;', '')
      .replace('y.user.x = (x.user.x & 0xFC03FFC0u) | 3u;', '');
    need(w && !/\.user(\.\w+)?\s*[-+&|^]?=[^=]/.test(w));
  }
  if (both) {
    need(TOP.test(norm(x.body('of_material'))));
    let f = norm(x.body('sf_finish')),
      m;
    for (let k = 0; k < 4 && (m = /^return(\w+)\(o,i,V,x\);$/.exec(f)); k++) f = norm(x.body(m[1]));
    need(f === 'if((x.user.x>>24u)==109u){returnglv_finish(o,i,V,x);}returno;');
    need(overwrites(x.src) && quiet(x, 'fab_next', ['glv_finish']));
  }
  return ' if ((x.user.x >> 24u) == 111u) { return fab_eval(i, V, x); }' + SKIP;
});
rule('suit-apply', 'fab_eval', 'i:MkIn,V:vec3f,x:MkExtra)->MkOut', (b, x) => {
  need(
    x.sig('x13texsuit_apply') ===
      'o:MkOut,i:MkIn,V:vec3f,x:MkExtra,t:f32,off:vec2f,pile:f32,fuzz:f32,fold:vec3f)->MkOut',
  );
  const A = 'if ((x.user.x & 15u) == 10u) { return fab_patch(i, V, x); }';
  b = sub(
    b,
    `${A} if (i.edge > 1100.0) { return x13texsuit_apply(x13fabric_trim(i, x), i, V, x, max(length(i.duvx), length(i.duvy)), vec2f(0), 0.0, 0.0, vec3f(0)); }
if (i.edge > 1100.0) { return x13fabric_trim(i, x); }`,
    '\u0001',
  );
  b = sub(
    b,
    'o = x13texsuit_apply(o, i, V, x, f, so * 0.013, loop_, fuzz, vec3f(K.g, K.crest - K.cav));\nreturn o;',
    'return trm_F(o, f, so * 0.013, loop_, fuzz, vec3f(K.g, K.crest - K.cav));',
  );
  const [h, t] = b.split('\u0001');
  need(!h.trim() && count(t, /\breturn\b/g) === 1);
  x.add(`struct trm_F { o: MkOut, t: f32, off: vec2f, pile: f32, fuzz: f32, fold: vec3f };
fn trm_fab(i: MkIn, V: vec3f, x: MkExtra) -> trm_F {${t}}\n`);
  return `
${A}
var r: trm_F;
if (i.edge > 1100.0) { r = trm_F(x13fabric_trim(i, x), max(length(i.duvx), length(i.duvy)), vec2f(0), 0.0, 0.0, vec3f(0)); }
else { r = trm_fab(i, V, x); }
return x13texsuit_apply(r.o, i, V, x, r.t, r.off, r.pile, r.fuzz, r.fold);
`;
});
rule('embroidery', 'fab_patch', null, (b, x) => {
  const a = b.indexOf('if (kind == 0u) {'),
    z = b.indexOf('border = fab_step(bw - bd, f);');
  need(a > 0 && z > a);
  let t = b.slice(a, z),
    n = 0;
  t = sub(t, 'e.edge *= 1.0 - mc;', 'trm_e *= 1.0 - mc;');
  t = t.replace(/fab_embroider\(&e, p, (.*), f\);/g, (_, s) => {
    const v = args(s);
    need(v.length === 6);
    n++;
    return `trm_L[trm_n] = trm_E(${v.join(', ')}); trm_n++;`;
  });
  need(n >= 4 && !/fab_embroider|(?<![.\w])e\b(?!\.edge = fab_bell)/.test(t));
  x.add('struct trm_E { c: vec3f, dir: vec2f, pitch: f32, len: f32, h: f32, m: f32 };\n');
  return (
    b.slice(0, a) +
    `var trm_L: array<trm_E, ${n}>; var trm_n = 0; var trm_e = 1.0;\n` +
    t +
    'for (var trm_j = 0; trm_j < trm_n; trm_j++) { let L = trm_L[trm_j]; fab_embroider(&e, p, L.c, L.dir, L.pitch, L.len, L.h, L.m, f); }\ne.edge *= trm_e;\n' +
    b.slice(z)
  );
});

//
rule('glove-taps', 'glv_finish', null, (b) =>
  sub(
    b,
    `let h0 = glv_eval(reg, uv, x.extra, fp);
glv_full = false;
let hx = glv_eval(reg, uv + vec2f(e, 0.0), x.extra, fp).h;
let hy = glv_eval(reg, uv + vec2f(0.0, e), x.extra, fp).h;`,
    `var h0: GlvH; var hx = 0.0; var hy = 0.0;
let trm_n = 3 + i32(reg >> 8u);
for (var trm_j = 0; trm_j < trm_n; trm_j++) {
let trm_h = glv_eval(reg, select(uv + select(vec2f(e, 0.0), vec2f(0.0, e), trm_j == 2), uv, trm_j == 0), x.extra, fp);
if (trm_j == 0) { h0 = trm_h; glv_full = false; } else if (trm_j == 1) { hx = trm_h.h; } else { hy = trm_h.h; }
}`,
  ),
);
//
rule('ship-tail', 'skn_next', null, (b, x) => {
  const C =
    'if ((x.user.x & 0xC0000Fu) == 0u && i.edge > 1.5 && i.edge < 10.5 && x.extra.x <= 0.0 && x.extra.y <= 0.0) { return ssh_dense(i, V, x); } return ssh_eval(i, V, x);';
  b = sub(
    b,
    C,
    'return trm_ship(i, V, x, (x.user.x & 0xC0000Fu) == 0u && i.edge > 1.5 && i.edge < 10.5 && x.extra.x <= 0.0 && x.extra.y <= 0.0);',
  );
  need(x.callers('ssh_dense') === 1 && x.callers('ssh_eval') === 1);
  need(
    x.sig('x13hard_ship') === 'o0:MkOut,i:MkIn,x:MkExtra,f:f32,cav:f32)->MkOut' &&
      x.sig('x13texhard_sship') === 'o0:MkOut,i:MkIn,x:MkExtra,f:f32,T:vec3f,B:vec3f)->MkOut',
  );
  const S = 'o = x13hard_ship(o, i, x, f, dcav);\no = x13texhard_sship(o, i, x, f, T, B);\n';
  const G = 'let shade = 0.65 + 0.35 * dot(s.n, normalize(vec3f(0.6, 0.5, 0.6)));\n';
  const d = sub(
    x.body('ssh_dense'),
    S +
      `if (x.extra.w > 0.0) {\n${G}o.emit += s.albedo * vec3f(1.0, 0.93, 0.84) * x.extra.w * shade * i.ao * s.cavity * mix(1.0, 0.5, s.metal);\n}\nreturn o;`,
    `var trm_g = vec3f(0.0); if (x.extra.w > 0.0) { ${G}trm_g = s.albedo * vec3f(1.0, 0.93, 0.84) * x.extra.w * shade * i.ao * s.cavity * mix(1.0, 0.5, s.metal); }\nreturn trm_S(o, f, dcav, T, B, trm_g, x.extra.w > 0.0);`,
  );
  const e = sub(
    x.body('ssh_eval'),
    S +
      `if (fill > 0.0) {\n${G}glow += s.albedo * vec3f(1.0, 0.93, 0.84) * fill * shade * i.ao * cav * mix(1.0, 0.5, s.metal);\n}\no.emit = o.emit + glow;\nreturn o;`,
    `if (fill > 0.0) { ${G}glow += s.albedo * vec3f(1.0, 0.93, 0.84) * fill * shade * i.ao * cav * mix(1.0, 0.5, s.metal); }\nreturn trm_S(o, f, dcav, T, B, glow, true);`,
  );
  need(count(d, /\breturn\b/g) === 1 && count(e, /\breturn\b/g) === 1);
  x.add(`struct trm_S { o: MkOut, f: f32, cav: f32, T: vec3f, B: vec3f, g: vec3f, on: bool };
fn trm_sd(i: MkIn, V: vec3f, x: MkExtra) -> trm_S {${d}}
fn trm_se(i: MkIn, V: vec3f, x: MkExtra) -> trm_S {${e}}
fn trm_ship(i: MkIn, V: vec3f, x: MkExtra, dense: bool) -> MkOut {
var r: trm_S;
if (dense) { r = trm_sd(i, V, x); } else { r = trm_se(i, V, x); }
var o = x13hard_ship(r.o, i, x, r.f, r.cav);
o = x13texhard_sship(o, i, x, r.f, r.T, r.B);
if (r.on) { o.emit = o.emit + r.g; }
return o;
}\n`);
  return b;
});
rule('crinkles', 'osf_eval', null, (b, x) => {
  const s =
    'let h0 = osf_cr(wq, 11u); let hx = osf_cr(wq + vec2f(ep, 0.0) * sc, 11u); let hy = osf_cr(wq + vec2f(0.0, ep) * sc, 11u);';
  need(x.sig('osf_cr') === 'p:vec2f,s:u32)->f32');
  let n = 0;
  while (has(b, s)) {
    b = sub(
      b,
      s,
      'let trm_c = trm_cr(wq, vec2f(ep, 0.0) * sc, vec2f(0.0, ep) * sc); let h0 = trm_c.x; let hx = trm_c.y; let hy = trm_c.z;',
    );
    n++;
  }
  need(n);
  x.add(`fn trm_cr(p: vec2f, a: vec2f, b: vec2f) -> vec3f {
var r = vec3f(0.0); let n = select(3, 2, a.x < -1e30);
for (var j = 0; j < n; j++) {
let h = osf_cr(select(p + select(a, b, j == 2), p, j == 0), 11u);
if (j == 0) { r.x = h; } else if (j == 1) { r.y = h; } else { r.z = h; }
}
return r;
}\n`);
  return b;
});

export const RULES = R.map((r) => r.name);

/*                                                                    */
export function trim(src, only) {
  if (typeof src !== 'string' || src.includes('trm_') || !src.includes('fn fpx_body(')) return { code: src, done: [] };
  let c = src.replace(/\/\/[^\n]*/g, '');
  const done = [],
    added = new Set();
  let tail = '';
  //
  const F = new Map(),
    re = /\bfn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(c))) {
    const o = c.indexOf('{', m.index),
      e = close(c, o);
    if (e < 0) return { code: src, done: [] };
    F.set(m[1], c.slice(o, e));
    re.lastIndex = e;
  }
  const reach = (from, stop) => {
    const seen = new Set(),
      st = [from];
    while (st.length) {
      const n = st.pop();
      if (seen.has(n) || n === stop || !F.has(n)) continue;
      seen.add(n);
      for (const k of F.get(n).matchAll(/(?<![.\w])(\w+)\s*\(/g)) if (F.has(k[1]) && !seen.has(k[1])) st.push(k[1]);
    }
    return seen;
  };
  const live = reach('fpx_body'),
    whole = c;
  for (const r of R) {
    if (!live.has(r.fn) || (only && !only.includes(r.name))) continue;
    const f = find(c, r.fn);
    if (!f || (r.sig && f.sig !== r.sig)) continue;
    const add = [];
    const x = {
      src: whole,
      reach,
      live: (n) => F.get(n),
      add: (t) => add.push(t),
      sig: (n) => find(c, n)?.sig,
      body: (n) => find(c, n)?.body || '',
      callers: (n) => callers(c, n),
    };
    let b;
    try {
      b = r.f(f.body, x);
    } catch (e) {
      if (e === NO) continue;
      throw e;
    }
    c = c.slice(0, f.o + 1) + b + c.slice(f.e - 1);
    for (const t of add)
      if (!added.has(t)) {
        added.add(t);
        tail += t;
      }
    done.push(r.name);
  }
  return done.length ? { code: c + '\n' + tail, done } : { code: src, done };
}

//
//
//
//
//
const G = globalThis;
const S = (G.__trimOut = { parts: 0, done: [], failed: 0, ms: 0, why: '' });
export function installTrim() {
  try {
    install();
  } catch (e) {
    S.why = String(e);
  }
}
function install() {
  const A = G[Symbol.for('of.ahead')],
    H = A?.on && A.raw;
  if (!H?.createShaderModule || !G.__l1pipe || G.__aheadRecord || G.__recordPipes || G.__trimOutOff) return;
  const make = H.createShaderModule,
    later = H.createRenderPipelineAsync,
    now = H.createRenderPipeline,
    held = new WeakMap();
  H.createShaderModule = function (d) {
    const c = d?.code;
    if (
      typeof c !== 'string' ||
      d.label !== 'ahead' ||
      c.length < 50000 ||
      !c.includes('lkm_half') ||
      !c.includes('fn fpx_body(')
    )
      return make.call(this, d);
    const t = performance.now();
    let r = null;
    try {
      r = trim(c);
    } catch (e) {
      S.why = String(e?.message || e);
    }
    S.ms += Math.round(performance.now() - t);
    if (!r?.done.length) return make.call(this, d);
    this.pushErrorScope('validation');
    let m;
    try {
      m = make.call(this, { ...d, code: r.code });
    } finally {
      this.popErrorScope().catch(() => {});
    }
    held.set(m, { c, done: r.done });
    return m;
  };
  const orig = (dev, d, c) => {
    const module = make.call(dev, { code: c, label: 'ahead' });
    return { ...d, vertex: { ...d.vertex, module }, fragment: { ...d.fragment, module } };
  };
  const of = (d) =>
    d?.fragment && d.vertex?.module === d.fragment.module && d.layout !== 'auto' ? held.get(d.fragment.module) : null;
  H.createRenderPipelineAsync = function (d) {
    const h = of(d);
    if (!h) return later.call(this, d);
    let q;
    try {
      q = Promise.resolve(later.call(this, d));
    } catch (e) {
      q = Promise.reject(e);
    }
    return q.then(
      (p) => {
        S.parts++;
        for (const n of h.done) if (!S.done.includes(n)) S.done.push(n);
        return p;
      },
      (e) => {
        S.failed++;
        S.why = String(e?.message || e).slice(0, 200);
        return later.call(this, orig(this, d, h.c));
      },
    );
  };
  H.createRenderPipeline = function (d) {
    const h = of(d);
    return now.call(this, h ? orig(this, d, h.c) : d);
  };
}
