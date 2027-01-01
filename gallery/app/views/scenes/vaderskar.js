const ALB = 1,
  NRM = 2,
  LIT = 3,
  IND = 5,
  LOD = 9;
const HOST = { [ALB]: 'albedo', [NRM]: 'normal', [LIT]: 'lighting', [IND]: 'ambient', [LOD]: 'cascade' };
const GRAY = '0.3',
  LEAF = '0.2',
  GAIN = '2.2',
  CALM = '0.35';
const RAMP = ['#e8452c', '#f59a23', '#e8d53a', '#5cc46a', '#2f9fd8', '#5b5bd6'];
const rgb = (h) => `vec3f(${[1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(', ')})`;

const lib = (F, lv, soft) => `
var<private> vwAlb: vec3f;
var<private> vwNrm: vec3f;
var<private> vwEye: vec3f;
var<private> vwV: f32 = ${lv};
var<private> vwF: f32 = ${lv};
fn vwM() -> i32 { return i32(vk_L.misc.x); }
fn vwY(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn vwRaw(c: vec3f) -> vec3f { return saturate(c) / max(${F}.exposure, 1e-3); }
fn vwShow(c: vec3f) -> vec3f { return pow(saturate(c), vec3f(2.2)) / max(${F}.exposure, 1e-3); }
fn vwFlat() -> bool { let m = vwM(); return m == ${ALB} || m == ${NRM} || m == ${LOD}; }
fn vwGray() -> bool { let m = vwM(); return m == ${LIT} || m == ${IND} || m == ${LOD}; }
fn vwA(a: vec3f) -> vec3f { vwAlb = a; return select(a, vec3f(${LEAF}), vwGray()); }
fn vwT(t: vec3f) -> vec3f { return select(t, vec3f(min(vwY(t), 0.1)), vwGray()); }
fn vwN(n: vec3f, v: vec3f) { vwNrm = n; vwEye = v; }
fn vwFace() -> vec3f {
  let v = normalize(select(-${F}.camFwd, vwEye, dot(vwEye, vwEye) > 0.1));
  var n = normalize(select(vec3f(0, 1, 0) + v, vwNrm, dot(vwNrm, vwNrm) > 0.01));
  if (dot(n, v) < 0.0) { n = -n; }
  return normalize(mix(n, normalize(vec3f(0, 1.4, 0) + v), ${soft}));
}
fn vwRamp(t: f32) -> vec3f {
  var s = array<vec3f, 6>(${RAMP.map(rgb).join(', ')});
  let x = saturate(t) * 5.0; let i = min(i32(x), 4);
  return mix(s[i], s[i + 1], x - f32(i));
}
fn vwView(c: vec3f) -> vec3f {
  let m = vwM();
  if (m == ${ALB}) { return vwRaw(vwAlb); }
  let n = vwFace();
  if (m == ${NRM}) { return vwShow(vec3f(dot(n, ${F}.camRight), dot(n, ${F}.camUp), -dot(n, ${F}.camFwd)) * 0.5 + 0.5); }
  let base = select(vec3f(0.62), vwRamp(vwF), vwF >= 0.0);
  let key = normalize(vec3f(0, 0.9, 0) - ${F}.camRight * 0.7 - ${F}.camFwd * 0.5);
  let k = saturate(dot(n, key) * 0.75 + 0.25);
  let y = max(vwY(c) * ${F}.exposure, 0.0);
  let l = mix(0.42 + 0.72 * k, 0.45 + 0.95 * y / (y + 0.16), 0.55);
  let o = base * l;
  return vwShow(o + (vec3f(1) - o) * saturate(l - 1.0) * 1.5);
}
fn vwO(c: vec3f, i: vec3f) -> vec3f {
  if (vwFlat()) { return vwView(c); }
  if (vwM() == ${IND}) { return i * ${GAIN}; }
  return c;
}
fn vwCalm(c: vec3f) -> vec3f { return select(mix(vec3f(vwY(c)), c, ${CALM}), c, vwFlat()); }
fn vwS(s: f32) -> f32 { return select(0.0, s, vwM() == ${LIT}); }
`;

const R = (s) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*'));
const A = (v) => `${v} = vwA(${v});`,
  T = (v) => `${v} = vwT(${v});`,
  N = (n, v = 'v') => `vwN(${n}, ${v});`;
const pre = (at, code) => [typeof at === 'string' ? R(at) : at, `${code} $&`];
const sub = (at, code) => [typeof at === 'string' ? R(at) : at, code];
const opt = (at, code) => [typeof at === 'string' ? R(at) : at, code, true];
const letA = (v, f = 'vwA', w = '') => [new RegExp(`let\\s+${v}\\s*=\\s*(${w}[^;]+);`), `let ${v} = ${f}($1);`];
const params = (fn, more) => [
  new RegExp(`(fn\\s+${fn}\\s*\\()([^)]*\\balb\\s*:[^)]*\\btr\\s*:[^)]*)(\\)\\s*->\\s*\\w+\\s*\\{)`),
  (_, a, p, b) =>
    a +
    p.replace(/\balb\s*:/, 'vw_alb:').replace(/\btr\s*:/, 'vw_tr:') +
    b +
    `let alb = vwA(vw_alb); let tr = vwT(vw_tr); ${more}`,
];
const EMIT = sub(
  /let\s+(\w+)\s*=\s*\((\w+)\.d\s*\+\s*\2\.i\)\s*\*\s*air\.transmittance\s*\+\s*air\.inscatter;/g,
  'let $1 = vwO(($2.d + $2.i) * air.transmittance + air.inscatter, $2.i);',
);
const SW = [letA('r', 'vwA', 'swMute'), letA('tr', 'vwT', 'swMute')];
const UP = 'vec3f(0, 1, 0)';
const eyeOf = (F, p) => `normalize(${F}.camPos - ${p})`;

const CUSTOM = [
  [/fn\s+shadeFoliage\d*\s*\(/, [params('shadeFoliage\\d*', N('m')), EMIT]],
  [/fn\s+shadeLeaf\s*\(/, [params('shadeLeaf', N('m')), EMIT]],
  [
    /fn\s+finish\s*\(\s*o\s*:\s*HLit/,
    [
      letA('alb'),
      opt(/let\s+alb\s*=\s*vwA/, N('v') + ' $&'),
      sub(/(var\s+lit\s*:\s*HLit\s*;\s*lit\.d\s*=[^;]*ggxSpecular)/, A('alb') + N('n') + ' $1'),
      EMIT,
    ],
  ],
  [/fn\s+emit\s*\(\s*o\s*:\s*Sh/, [pre('var o: Sh;', A('alb') + N('n')), EMIT]],
  [
    /let\s+c\s*=\s*col\s*\*\s*i\.airT\.rgb/,
    [
      pre(/let\s+gr\s*=\s*gph\(mu\)/, A('alb') + T('T') + N('i.rel + vec3f(0, 0.3, 0) + v * 0.8')),
      opt(/(?:let\s+wd\s*=|d\s*=\s*mix\(d,)\s*E0\s*\*\s*bark/, 'if (vwGray()) { bark = vec3f(' + LEAF + '); } $&'),
      sub('let c = col * i.airT.rgb + i.air.rgb;', 'let c = vwO(col * i.airT.rgb + i.air.rgb, ind);'),
    ],
  ],
  [
    /fn\s+gVertColor/,
    [
      pre('let E0 = gSunE() * sunv;', A('r') + T('tr')),
      sub('gVertColor(c, w)', 'vwO(gVertColor(c, w), s * bu.p0.x * T1.w)'),
      pre('let w = w0 + off;', N('n', 'V')),
    ],
    0.6,
  ],
  [
    /fn\s+swCanopy/,
    [
      ...SW,
      pre('let cav = fl.w;', T('r')),
      pre('var c = (dl + sl)', N('gn', 'V')),
      sub('return gOutL(c, i.w, i.w,', 'return gOutL(vwO(c, sl * bu.p0.x), i.w, i.w,'),
    ],
  ],
  [
    /return\s+gOutAL\(\(d \+ s\) \* hue/,
    [
      ...SW,
      pre('return KV(', N(`normalize(V + ${UP})`, 'V')),
      sub(/vec4f\(d, a\), vec4f\(s,/, 'vec4f(select(d, vwView(d + s), vwFlat()), a), vec4f(s,'),
      sub(
        'return gOutAL((d + s) * hue,',
        'return gOutAL(select(vwO(select((d + s) * hue, d + s, vwGray()), s), i.d.rgb, vwFlat()),',
      ),
    ],
    0.6,
  ],
  [
    /fn\s+hbOut/,
    [
      pre('let nl = dot(nn, L); let ng', A('alb') + T('tr') + N('nn', 'V')),
      pre(/let\s+nl\s*=\s*dot\(nn, L\);(?!\s*let ng)/, A('alb') + N('nn', 'V')),
      sub('return hbOut(c,', 'return hbOut(vwO(c, amb),'),
    ],
    0.4,
  ],
  [
    /fn\s+jnOut/,
    [
      pre('let gk = jnU.k1.z', A('alb') + N('n', 'V')),
      sub('return jnOut(c,', 'return jnOut(vwO(c, amb * 1.2 * jnU.k0.w),'),
    ],
    0.3,
  ],
  [
    /var\s+col\s*=\s*direct \+ amb;/,
    [
      letA('alb'),
      pre('var col = direct + amb;', N(`normalize(${eyeOf('vkx_frame', 'i.p')} + ${UP})`, eyeOf('vkx_frame', 'i.p'))),
      sub('return gOutAL(col,', 'return gOutAL(vwO(col, amb),'),
    ],
  ],
  [
    /return\s+gOutAV\(gLookC\(direct \+ amb\)/,
    [
      sub('let f = cvFrag(i, gx, gy);', 'var f = cvFrag(i, gx, gy); ' + A('f.alb')),
      sub(
        'return gOutAV(gLookC(direct + amb) * c.tr.rgb + c.ins.rgb,',
        'return gOutAV(vwO(gLookC(direct + amb) * c.tr.rgb + c.ins.rgb, amb),',
      ),
    ],
  ],
  [
    /let\s+k\s*=\s*\(sun \+ amb\)/,
    [
      sub(
        'let k = (sun + amb) * 0.95;',
        'let k = select(sun + amb, amb * ' +
          GAIN +
          ', vwM() == 5) * 0.95; ' +
          N('r.an', eyeOf('vkx_frame', 'p')) +
          ' let vw0 = vwA(r.o.lit); let vw1 = select(r.o.lit2.rgb, vw0, vwGray()); let vwK = select(1.0, 0.0, vwM() != 3);',
      ),
      sub('let c0 = r.o.lit * k; let c1 = r.o.lit2.rgb * k;', 'let c0 = vw0 * k; let c1 = vw1 * k;'),
      sub(
        'o.a = vec4f(gLookC(c0) * T, ins.x);',
        'o.a = vec4f(select(gLookC(c0) * T, vwView(c0), vwFlat()), ins.x * vwK);',
      ),
      sub(
        'o.b = vec4f(gLookC(c1) * T, ins.y);',
        'vwAlb = r.o.lit2.rgb; o.b = vec4f(select(gLookC(c1) * T, vwView(c1), vwFlat()), ins.y * vwK);',
      ),
      sub('ins.z, dl / max(dl + al, 1e-5)', 'ins.z * vwK, dl / max(dl + al, 1e-5)'),
    ],
  ],
  [
    /o\.sun\s*=\s*R \* E/,
    [
      pre('o.sun = R * E', A('R') + N('n', 'V')),
      sub(
        /return o;(\s*\}\s*(?:@fragment\s*)?fn\s+\w+\s*\(\s*i\s*:\s*LkO)/,
        `if (vwFlat()) { o.amb = vwView(o.sun + o.amb); o.sun = vec3f(0); o.tr = vec4f(0); o.k.y = 1.0; } else if (vwM() == 5) { o.amb *= ${GAIN}; o.sun = vec3f(0); o.tr = vec4f(0, 0, 0, o.tr.w); } return o;$1`,
      ),
    ],
    0.3,
  ],
  [
    /let\s+c\s*=\s*direct \+ amb;/,
    [pre('let along = select(', A('R') + T('T') + N('n', 'V')), sub('return gOutAL(c,', 'return gOutAL(vwO(c, amb),')],
    0.3,
  ],
  [
    /z\.c\s*=\s*vec4f\(c,/,
    [pre('let along = select(', A('R') + T('T') + N('nn', 'V')), sub('z.c = vec4f(c,', 'z.c = vec4f(vwO(c, am),')],
    0.3,
  ],
  [
    /var\s+col\s*=\s*direct \+ ind \+ M\.p3\.rgb;/,
    [
      pre(
        'let f0 = mix(vec3f(M.p1.w), alb, metal);',
        `vwAlb = alb; ${N('iToW(i.p + n) - wp', eyeOf('frame', 'wp'))} if (vwGray()) { alb = vec3f(${GRAY}); metal = 0.0; }`,
      ),
      opt(
        /if\s*\(FU\.a\.w > 0\.5\)\s*\{\s*alb \*= fsTint\(fd\.lv\);\s*\}/,
        '$& if (fd.w > 0.0) { vwF = fd.lv / f32(FS_LEVELS); }',
      ),
      sub(
        'var col = direct + ind + M.p3.rgb;',
        'var col = select(direct + ind + M.p3.rgb, select(direct + ind, ind * 1.3, vwM() == 5), vwGray());',
      ),
      sub(/(?:vk_o3|makeOutputLit)\(o, 1\.0, wp, wp, 0\.0, share\);/, (x) =>
        x.replace('(o,', '(select(o, vwView(o), vwFlat()),'),
      ),
    ],
  ],
  [
    /let\s+c\s*=\s*xGlass\(\);/,
    [
      sub(
        /let\s+c\s*=\s*xGlass\(\);/,
        `vwAlb = vec3f(0.04); ${N('gN', 'gV')} let vwG = xGlass(); let c = vwO(vec3f(vwY(vwG)), vec3f(vwY(vwG)) * 0.4);`,
      ),
    ],
  ],
];

const grid = (e) => `saturate((log2(max(${e}, 1e-4)) + 5.0) / 10.0)`;
const LEVELS = [
  [/let\s+q\s*=\s*t\.z\s*\*\s*\(1\.0 \+ k\);/, grid('q')],
  [/let\s+sp\s*=\s*R\.z\s*\*\s*\(1\.0 \+ k\);/, grid('sp')],
  [/let\s+xz\s*=\s*R\.xy \+ vec2f\(f32\(gi\), f32\(gj\)\) \* R\.z;/, grid('R.z')],
  [/let\s+lam\s*=\s*max\(lLevel\([^;]*;/, grid('distance(lWorld(g), lWorld(g + vec2f(0.7))) * exp2(f32(nd.z))')],
  [/var\s+segs\s*=\s*[\d.]+;/, 'f32(lod) * 0.17'],
  [/let\s+lod\s*=\s*e\.z & 3u;/, 'f32(lod) * 0.2'],
  [/let\s+lod\s*=\s*\(e >> 24u\) & 63u;/, '0.35 + f32(lod) * 0.08'],
  [/let\s+P\s*=\s*lPick\(E, cl, mode, false\);/, 'f32(P.lv) * 0.3'],
  [/let\s+lv\s*=\s*tid % 4;/, 'f32(lv) * 0.2'],
  [/let\s+cls\s*=\s*ii >> 28u;/, 'select(select(0.4, 0.2, cls == 1u), 0.0, cls >= 2u)'],
  [/let\s+fine\s*=\s*mode == 4u;/, 'select(select(0.1, 0.3, mode == 4u), 0.5, mode == 2u)'],
];
const TIERS = [
  [/(hero|settree)-near/, 0],
  [/\/blade$/, 0.15],
  [/\/sprig$/, 0.3],
  [/\/card$/, 0.6],
  [/\/far$|islet-trees/, 1],
  [/shrubs-fine/, 0.1],
  [/shrubs-mid/, 0.3],
  [/shrubs-card|juniper$/, 0.55],
  [/blades-clumps/, 0.7],
  [/scrub-shrubs/, 0.85],
  [/juniper-shrubs$/, 0.3],
];
const HOUSE = /@vertex\s+fn\s+\w+\s*\(\s*i\s*:\s*BIn\b/;
const SOFT = /flowers|tuft|plants|harbour-grass|harbour-scrub|juniper-shrubs/;

function carry(ctx, code, r, byDraw) {
  const L = byDraw ? null : LEVELS.find(([re]) => re.test(code));
  if (!L && !byDraw) return code;
  const W = ctx.wgsl,
    m = W.parse(code),
    vs = W.entry(m, 'vertex', r.desc.vertex.entryPoint),
    fs = W.entry(m, 'fragment', r.desc.fragment.entryPoint);
  if (!vs || !fs || !vs.ret) return code;
  const st = W.typeOf(m, vs.ret.type),
    mem = m.structs.get(st);
  const arg = fs.params.find((p) => W.typeOf(m, p.type) === st);
  const top = mem ? Math.max(-1, ...mem.filter((x) => x.loc !== undefined).map((x) => +x.loc)) : 99;
  if (!arg || !(top <= 14)) return code;
  let c = m.code.slice(0, fs.body[0] + 1) + ` vwF = ${arg.name}.vwLv; ` + m.code.slice(fs.body[0] + 1);
  if (L) c = c.replace(L[0], `$& vwV = ${L[1]}; vwF = vwV;`);
  const at = c.search(new RegExp(`struct\\s+${st}\\s*\\{`)),
    end = c.indexOf('}', at);
  c = c.slice(0, at) + c.slice(at, end).replace(/[\s,]*$/, '') + `, @location(${top + 1}) vwLv: f32 ` + c.slice(end);
  const made = new RegExp(`\\b${st}\\s*\\(`, 'g');
  if (made.test(c))
    c =
      c.replace(made, 'vwMk(') +
      `\nfn vwMk(${mem.map((x) => `${x.name}: ${x.type}`).join(', ')}) -> ${st} { return ${st}(${mem.map((x) => x.name).join(', ')}, 0.0); }\n`;
  const m2 = W.parse(c),
    v2 = m2.fns.get(vs.name);
  const sig = byDraw ? v2.sig.replace(/\)\s*$/, ', @builtin(instance_index) vwI: u32)') : v2.sig;
  const lv = byDraw ? 'select(f32(vwI - 1u) * 0.4, -1.0, vwI == 0u)' : 'vwV';
  return (
    W.unwrap(m2, v2, 'vw_vs0') +
    `\n@vertex fn ${vs.name}${sig} -> ${vs.ret.type} { var o = vw_vs0(${v2.params.map((p) => p.name).join(', ')}); o.vwLv = ${lv}; return o; }\n`
  );
}

function apply(code, list) {
  for (const [re, to, maybe] of list) {
    re.lastIndex = 0;
    const hit = re.test(code);
    re.lastIndex = 0;
    if (!hit) {
      if (maybe) continue;
      return null;
    }
    code = code.replace(re, to);
  }
  return code;
}

const OUT =
  /fn\s+vk_out\s*\(\s*(\w+)\s*:\s*vec3f\s*,\s*(\w+)\s*:\s*f32\s*,\s*(\w+)\s*:\s*vec2f\s*,\s*(\w+)\s*:\s*f32\s*,\s*(\w+)\s*:\s*f32\s*\)\s*->\s*(\w+)\s*\{/;
const SHADE = /fn\s+shade\s*\(\s*s0\s*:\s*Surface\s*\)/;

function patch(ctx, code, d, r, plain) {
  const F = (/var<uniform>\s*((?:vkx_)?frame)\s*:/.exec(code) || [])[1],
    o = OUT.exec(code);
  if (!F || !o || !/var<uniform>\s*vk_L\s*:/.test(code) || !/\bmisc\s*:\s*vec4f/.test(code)) return null;
  const name = d.name || '';
  let c = null,
    col = `vwCalm(${o[1]})`,
    soft = SOFT.test(name) ? 0.4 : 0;
  if (SHADE.test(code)) {
    c = apply(code, [
      sub(
        /let\s+o\s*=\s*(\w+)\s*\(\s*s\s*\)\s*;/,
        `vwAlb = s.albedo + s.transmission * 0.5; vwN(s.normal, normalize(frame.camPos - s.pos));
if (vwM() == 1 || vwM() == 2) { return vk_out(vwView(vec3f(0)), a, m, 0.0, s.reactive); }
if (vwGray()) { s.transmission = vwT(s.transmission); s.albedo = vec3f(${GRAY}) - s.transmission; s.metalness = 0.0; s.emission = vec3f(0); }
let o = $1(s);
if (vwM() != 3) { return vk_out(vwO(o.color, o.indirect), a, m, 0.0, s.reactive); }`,
      ),
    ]);
    if (c)
      c = c.replace(
        /(fn\s+vk_lightR\s*\([^)]*\)\s*->\s*Lit\s*\{[^}]*?)if\s*\(\s*vk_EASE\s*\)/,
        '$1if (vk_EASE && !vwGray())',
      );
  } else if (d.pass === 'water') {
    c = apply(code, [
      opt(
        /let\s+N\s*=\s*normalize\(vec3f\(-slope\.x, 1\.0, -slope\.y\)\);/,
        '$& vwN(N, normalize(frame.camPos - i.w));',
      ),
      sub(
        /return\s+makeOutputEx\s*\(\s*col\s*,/,
        'vwAlb = vec3f(0.03, 0.045, 0.06); col = vwO(vec3f(vwY(col)), vec3f(vwY(col)) * 0.25); $&',
      ),
    ]);
  } else {
    const k = !plain && CUSTOM.find(([re]) => re.test(code));
    if (k) c = apply(code, k[1]);
    if (k && !c) ctx.log('unmatched ' + name);
    if (c && k[2]) soft = k[2];
    if (!c) {
      c = code;
      col = `vwO(vec3f(vwY(${o[1]})), vec3f(vwY(${o[1]})) * (1.0 - saturate(${o[4]})) * 0.4)`;
      col = `(${col} + select(vec3f(0), vwRaw(vec3f(0.08)), vwM() == 1))`;
    }
  }
  if (!c) return null;
  const sig = `${o[1]}: vec3f, ${o[2]}: f32, ${o[3]}: vec2f, ${o[4]}: f32, ${o[5]}: f32) -> ${o[6]} {`;
  c = c.replace(OUT, `fn vw_out0(${sig}`);
  if (!plain) c = carry(ctx, c, r, !!(S.spans && HOUSE.test(code)));
  const tier = TIERS.find(([re]) => re.test(name));
  return `${c}\n${lib(F, tier ? tier[1].toFixed(2) : '-1.0', soft.toFixed(2))}\nfn vk_out(${sig} return vw_out0(${col}, ${o[2]}, ${o[3]}, vwS(${o[4]}), ${o[5]}); }\n`;
}

const S = { E: null, set: null, undo: [], mode: 0, spans: null };

function engineOf(ctx) {
  const c = ctx.ctrl,
    h = c && c.host,
    E = h && h.engine && h.engine.E;
  if (
    !E ||
    !Array.isArray(E.draws) ||
    !Array.isArray(E.hooks) ||
    typeof E.drawList !== 'function' ||
    !E.light ||
    typeof E.light.update !== 'function' ||
    typeof h.setDebugView !== 'function' ||
    typeof h.views !== 'function'
  )
    return null;
  const v = h.views();
  return Object.entries(HOST).every(([k, n]) => v[k - 1] === n) ? E : null;
}
const recOf = (ctx, p) => (p && ctx.keep.pipes.get(p)) || null;
const codeOf = (ctx, r) => (r && r.desc.fragment && ctx.keep.code.get(r.desc.fragment.module)) || '';

function usable(ctx) {
  const E = engineOf(ctx);
  if (!E) return false;
  S.E = E;
  let n = 0;
  for (const d of E.draws) if (d.pass === 'opaque' && SHADE.test(codeOf(ctx, recOf(ctx, d.pipeline)))) n++;
  return n > 3;
}
const leveled = (ctx) => {
  if (!usable(ctx)) return false;
  const codes = S.E.draws.map((d) => codeOf(ctx, recOf(ctx, d.pipeline)));
  S.pages = codes.some((c) => /fsTint\(fd\.lv\)/.test(c));
  return codes.some((c) => LEVELS[0][0].test(c));
};

function spansOf(list) {
  if (!list.length) return null;
  list.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  const u = list.filter((s, i) => !i || s[0] !== list[i - 1][0]);
  return (f) => {
    let lo = 0,
      hi = u.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (u[m][0] <= f) lo = m + 1;
      else hi = m - 1;
    }
    return hi >= 0 && f < u[hi][1] ? u[hi][2] + 1 : 0;
  };
}
function houseSpans(E) {
  try {
    const caster = E.draws.find(
      (d) => d.owner === 'buildings' && d.shadow === 'static' && typeof d.drawShadow === 'function',
    );
    if (!caster) return null;
    const list = [];
    let lv = 0;
    const rec = new Proxy(
      {},
      { get: (_, k) => (k === 'drawIndexed' ? (n, i, f) => list.push([f || 0, (f || 0) + n, lv]) : () => {}) },
    );
    [0.01, 0.04, 0.3].forEach((texel, l) => {
      lv = l;
      caster.drawShadow(rec, { texel, kind: 'shadow', index: l }, E.F);
    });
    const boats = [],
      part = (E.parts || []).find((p) => p.name === 'buildings');
    const B = part && part.api && part.api.boats && part.api.boats.boats;
    if (Array.isArray(B))
      for (const b of B)
        (b.lods || []).forEach((l, i) => {
          if (l.span) boats.push([l.span[0], l.span[0] + l.span[1], Math.min(i, 2)]);
        });
    const house = spansOf(list);
    return house && { house, boat: spansOf(boats) };
  } catch {
    return null;
  }
}

async function build(ctx, d, r) {
  const D = ctx.gpu(r.dev).N.GPUDevice,
    src = codeOf(ctx, r);
  for (const plain of [false, true]) {
    let code = null;
    try {
      code = patch(ctx, src, d, r, plain);
    } catch (e) {
      ctx.log(e);
    }
    if (!code) {
      if (plain || SHADE.test(src) || d.pass === 'water') return null;
      continue;
    }
    D.pushErrorScope.call(r.dev, 'validation');
    let m, job;
    try {
      m = D.createShaderModule.call(r.dev, { code });
      const desc = { ...r.desc, vertex: { ...r.desc.vertex, module: m }, fragment: { ...r.desc.fragment, module: m } };
      delete desc.label;
      job = D.createRenderPipelineAsync.call(r.dev, desc);
    } catch (e) {
      job = Promise.reject(e);
    }
    D.popErrorScope.call(r.dev).catch(() => {});
    try {
      const p = await job;
      S.set.set(r.pipe, p);
      if (code.includes('vwI: u32')) S.byDraw.add(p);
      return p;
    } catch (e) {
      let why = String(e.message || e);
      try {
        const i = (await m.getCompilationInfo()).messages.find((x) => x.type === 'error');
        if (i) why = i.message + ' | ' + (code.split('\n')[i.lineNum - 1] || '').slice(0, 160);
      } catch {}
      ctx.log(`${d.name}: ${why}`);
    }
  }
  return null;
}
function want(ctx, d) {
  const r = recOf(ctx, d.pipeline);
  if (!r || d.pass === 'transparent') return null;
  let j = S.jobs.get(r.pipe);
  if (!j)
    S.jobs.set(
      r.pipe,
      (j = build(ctx, d, r).catch((e) => {
        ctx.log(e);
        return null;
      })),
    );
  return j;
}
function arm() {
  for (const d of S.E.draws) {
    if (!d.pipeline) continue;
    if (!S.kept.has(d)) S.kept.set(d, d.debugPipe);
    d.debugPipe = S.set.get(d.pipeline) || d.pipeline;
  }
}
function later(ctx, d) {
  const j = want(ctx, d);
  if (j && !S.asked.has(j)) {
    S.asked.add(j);
    j.then((q) => {
      if (q && S.mode) {
        arm();
        ctx.refresh();
      }
    });
  }
}
function off(o) {
  if (o.enabled === false) return;
  const was = o.enabled;
  o.enabled = false;
  S.undo.push(() => {
    o.enabled = was;
  });
}
function wrap(o, k, make) {
  const f = o[k],
    w = make(f);
  o[k] = w;
  S.undo.push(() => {
    if (o[k] === w) o[k] = f;
  });
}
function hook(rp, k, make) {
  const own = Object.prototype.hasOwnProperty.call(rp, k),
    f = rp[k];
  rp[k] = make(f);
  return () => {
    if (own) rp[k] = f;
    else {
      delete rp[k];
      if (rp[k] !== f) rp[k] = f;
    }
  };
}
const CALLS = ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect'];
const isMain = (v, kind) => kind !== 'depth' && v && v.kind === 'main' && !v.bake;

async function seen(ctx) {
  const E = S.E,
    used = new Set(),
    list = E.drawList;
  E.drawList = function (rp, v, items, kind) {
    if (!isMain(v, kind)) return list.call(this, rp, v, items, kind);
    let cur = null;
    const back = [];
    try {
      back.push(
        hook(
          rp,
          'setPipeline',
          (f) =>
            function (p) {
              cur = p;
              return f.call(this, p);
            },
        ),
      );
      for (const k of CALLS)
        back.push(
          hook(
            rp,
            k,
            (f) =>
              function (...a) {
                used.add(cur);
                return f.apply(this, a);
              },
          ),
        );
      return list.call(this, rp, v, items, kind);
    } finally {
      for (const b of back) b();
    }
  };
  try {
    await ctx.host.redraw(1);
  } catch (e) {
    ctx.log(e);
  } finally {
    E.drawList = list;
  }
  return used;
}

async function enter(ctx, mode) {
  const E = S.E,
    h = ctx.ctrl.host;
  if (!S.set) {
    S.set = new Map();
    S.jobs = new Map();
    S.asked = new Set();
    S.byDraw = new Set();
    S.spans = houseSpans(E);
  }
  const used = await seen(ctx);
  const all = E.draws.filter((d) => d.pipeline && d.pass !== 'transparent');
  let now = all.filter((d) => used.has(d.pipeline));
  for (const p of used) {
    const r = recOf(ctx, p);
    if (r && !all.some((d) => d.pipeline === p))
      for (const d of all) if (d.name === r.desc.label && !now.includes(d)) now.push(d);
  }
  if (!now.length) now = all;
  const jobs = [...new Set(now.map((d) => want(ctx, d)).filter(Boolean))];
  for (const j of jobs) S.asked.add(j);
  const done = (await Promise.all(jobs)).filter(Boolean).length;
  if (!done || done < jobs.length * 0.7) throw new Error('shaders failed');
  S.mode = mode;
  S.kept = new Map();
  hush();
  S.undo.push(() => {
    for (const [d, p] of S.kept) d.debugPipe = p;
  });
  arm();
  if (mode !== LIT) for (const k of E.hooks) if (k.stage === 'afterOpaque') off(k);
  wrap(
    E,
    'drawList',
    (list) =>
      function (rp, v, items, kind) {
        if (!isMain(v, kind)) return list.call(this, rp, v, items, kind);
        const use = [],
          back = [];
        for (const d of items) {
          if (!d.pipeline) {
            use.push(d);
            continue;
          }
          if (d.pass === 'transparent') {
            if (mode === LIT || mode === IND) use.push(d);
            continue;
          }
          const p = S.set.get(d.pipeline);
          if (p) {
            back.push(d, d.pipeline, null);
            d.pipeline = p;
            d.debugPipe = p;
            const at =
              mode === LOD && S.byDraw.has(p) ? (/boat/.test(d.label || '') ? S.spans.boat : S.spans.house) : null;
            if (at) {
              const f = d.draw;
              back[back.length - 1] = f;
              d.draw = function (q, ...a) {
                const undo = hook(
                  q,
                  'drawIndexed',
                  (g) =>
                    function (n, i, first, base, inst) {
                      return g.call(this, n, i, first, base, inst || at(first || 0));
                    },
                );
                try {
                  return f.call(this, q, ...a);
                } finally {
                  undo();
                }
              };
            }
          } else {
            if (!S.jobs.has(d.pipeline) && (!d.visible || d.visible(v))) later(ctx, d);
            if (d.pass === 'water') continue;
          }
          use.push(d);
        }
        try {
          return list.call(this, rp, v, use, kind);
        } finally {
          for (let i = 0; i < back.length; i += 3) {
            back[i].pipeline = back[i + 1];
            if (back[i + 2]) back[i].draw = back[i + 2];
          }
        }
      },
  );
  const was = h.debugView;
  if (!h.setDebugView(HOST[mode])) throw new Error('view refused');
  S.undo.push(() => h.setDebugView(was || null));
  const rest = all.filter((d) => !S.jobs.has(d.pipeline)),
    turn = (S.turn = (S.turn || 0) + 1);
  const next = () => {
    if (!S.mode || S.turn !== turn) return;
    const d = rest.shift();
    if (!d) return;
    const j = want(ctx, d);
    if (!j) return next();
    S.asked.add(j);
    j.then((q) => {
      if (q && S.mode) {
        arm();
        ctx.refresh();
      }
      next();
    });
  };
  for (let i = 0; i < 4; i++) next();
}
function hush() {
  const B = S.E && S.E.budget,
    t = B && B.timer;
  if (!t || typeof t.end !== 'function' || typeof t.read !== 'function' || typeof t.forget !== 'function') return;
  t.forget();
  S.undo.push(() => t.forget());
  wrap(t, 'end', () => () => {});
  if (typeof t.extra === 'function') wrap(t, 'extra', () => () => {});
  wrap(t, 'read', () => () => ({
    gpuMs: null,
    cpuMs: 0,
    inFlight: 0,
    frameMs: 1000 / 60,
    missed: false,
    saturated: false,
  }));
  const cfg = B.settings;
  if (cfg && typeof cfg === 'object') {
    const was = cfg.freeProbe;
    cfg.freeProbe = false;
    S.undo.push(() => {
      if (was === undefined) delete cfg.freeProbe;
      else cfg.freeProbe = was;
    });
  }
}
function leave() {
  S.mode = 0;
  for (const u of S.undo.splice(0).reverse()) u();
}

const WAIT = 'Preparing this view. The first time can take several seconds.';
const shaded = (id, mode, more) => ({
  id,
  wait: () => (S.set && S.set.size ? '' : WAIT),
  available: usable,
  enter: (ctx) => enter(ctx, mode),
  leave,
  before: arm,
  ...more,
});

function cutout(r) {
  try {
    const code = r.fs || '';
    if (!/const\s+vk_MODE\s*=\s*0\s*;/.test(code) || !S.W) return undefined;
    const m = S.W.parse(code),
      f = S.W.entry(m, 'fragment', r.fsEntry);
    if (!f) return undefined;
    for (const n of S.W.reach(m, f).fns)
      if (n !== 'vk_cover' && /\bdiscard\b/.test(S.W.bodyOf(m, m.fns.get(n)))) return true;
    return false;
  } catch {
    return undefined;
  }
}

const mainPass = (p) =>
  p.colors.length === 2 &&
  p.colors[0] === 'rgba16float' &&
  p.colors[1] === 'rgba16float' &&
  !!p.depth &&
  !p.readOnly &&
  p.w > 64;

export default {
  init(ctx) {
    S.W = ctx.wgsl;
    S.E = engineOf(ctx) || (ctx.ctrl && ctx.ctrl.engine) || null;
    S.set = null;
    S.spans = null;
    S.undo = [];
    S.mode = 0;
  },
  geometry: {
    reverseZ: true,
    off: ['clay'],
    wait: WAIT,
    cutout,
    enter: hush,
    leave,
    pass(p) {
      if (!mainPass(p)) return false;
      const T = S.E && S.E.T;
      return !T || !T.depth || !p.depthTex || p.depthTex === T.depth.t;
    },
    size(p, ctx) {
      const c = ctx.host.canvas;
      return p.w > c.width ? [c.width, c.height] : [p.w, p.h];
    },
  },
  modes: [
    shaded('lighting', LIT),
    shaded('albedo', ALB),
    shaded('bounce', IND, { about: 'Only the indirect light from the sky and from other surfaces' }),
    shaded('normals', NRM),
    shaded('lod', LOD, {
      available: leveled,
      when: () => S.pages || !(S.E && S.E.interior && S.E.interior.active),
      about: 'How finely each part is drawn. Gray parts have no levels to show',
      legend: { stops: RAMP, from: 'Finest', to: 'Coarsest' },
    }),
  ],
};
