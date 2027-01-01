function fnAt(code, name) {
  const m = new RegExp('fn\\s+' + name + '\\s*\\(((?:[^()]|\\([^()]*\\))*)\\)\\s*(?:->\\s*([^{]*?))?\\s*\\{').exec(
    code,
  );
  if (!m) return null;
  const a = m.index + m[0].length;
  let d = 1,
    i = a;
  for (; i < code.length && d; i++) {
    const c = code.charCodeAt(i);
    if (c === 123) d++;
    else if (c === 125) d--;
  }
  return d
    ? null
    : { at: m.index, head: m[0], args: m[1], ret: (m[2] || '').trim(), a, b: i - 1, body: code.slice(a, i - 1) };
}
const argNames = (f) =>
  f.args
    .split(',')
    .map((x) => x.split(':')[0].trim())
    .filter(Boolean);
function body(code, name, text) {
  const f = fnAt(code, name);
  return f
    ? code.slice(0, f.a) + '\n' + (typeof text === 'function' ? text(...argNames(f), f) : text) + '\n' + code.slice(f.b)
    : null;
}
function wrap(code, name, text) {
  const f = fnAt(code, name);
  if (!f) return null;
  const n = argNames(f),
    call = `vx_${name}(${n.join(', ')})`;
  return (
    code.slice(0, f.at) +
    f.head.replace(name, 'vx_' + name) +
    code.slice(f.a, f.b + 1) +
    `\n${f.head}\n${text(call, ...n)}\n}` +
    code.slice(f.b + 1)
  );
}
const edit = (code, name, f) => {
  const x = fnAt(code, name);
  if (!x) return null;
  const b = f(x.body, ...argNames(x));
  return b == null ? null : code.slice(0, x.a) + b + code.slice(x.b);
};
const names = (code, re) => [...code.matchAll(new RegExp('\\bfn\\s+(' + re + ')\\s*\\(', 'g'))].map((m) => m[1]);
const frameOf = (code) => (/var\s*<uniform>\s*(\w+)\s*:\s*Frame\s*;/.exec(code) || [])[1];
const memo = new Map();
const once = (k, code, f) => {
  let m = memo.get(k);
  if (!m) memo.set(k, (m = new Map()));
  if (!m.has(code)) m.set(code, f());
  return m.get(code);
};
const sub = (c, re, to) => (re.test(c) ? c.replace(re, to) : null);

const ENG = (ctx) => ctx.ctrl && ctx.ctrl.host && ctx.ctrl.host.engine && ctx.ctrl.host.engine.E;
const SLOT = 55;
const OUT = /return\s+SurfaceOut\(\s*vec4f\(\s*c\s*,\s*ao\s*\)\s*,\s*motion\s*\)\s*;/;
const hasOut = (c) => !!c && OUT.test(c) && !!frameOf(c);
const isSurf = (r) =>
  !r.compute &&
  r.targets.length === 2 &&
  r.targets[0].format === 'rgba16float' &&
  r.targets[1].format === 'rgba16float' &&
  r.zwrite &&
  r.vs === r.fs &&
  r.desc.layout !== 'auto';
const isComp = (r) =>
  r.compute &&
  /var\s+tHdr\s*:/.test(r.cs) &&
  /var\s+tDepth\s*:/.test(r.cs) &&
  /var\s+tAO\s*:/.test(r.cs) &&
  /let\s+t\s*=\s*z\s*\/\s*cs\s*;/.test(r.cs);
const POST = /c\s*=\s*min\(\s*max\(\s*c\s*,\s*vec3f\(0\)\s*\)\s*,\s*vec3f\(400\)\s*\)\s*;/;
const isPost = (r) => r.compute && POST.test(r.cs) && /var\s+o\s*:\s*texture_storage_2d/.test(r.cs) && !!frameOf(r.cs);
const isPrep = (c) => /let\s+lc\s*=\s*lodColor\(/.test(c) && /var\s+a0\s*=/.test(c);
const isTuft = (c) => /select\(\s*lit\s*,\s*i\.a\s*\+\s*i\.s\s*,\s*i\.id\s*<\s*0\s*\)/.test(c);

const GAIN = { alb: 2.6, lit: 1.6, gray: 0.12 };
const GRAY = `vec3f(${GAIN.gray})`;

function prep(code, F) {
  let c = sub(code, /let\s+alb\s*=\s*([^;]*);/, `let alb = select($1, ${GRAY}, vxM() == 2u);`);
  if (!c) return null;
  c = sub(
    c,
    /if\s*\(\s*(\w+)\.b\.w\s*>\s*0\.5\s*\)\s*\{\s*let\s+lc\s*=\s*lodColor\(G\.y\)\s*;\s*a0\s*=\s*lc\s*\*\s*0\.7\s*;\s*a1\s*=\s*lc\s*\*\s*1\.2\s*;/,
    `if (vxM() != 2u) { let lc = select(vxAlb(alb), vxNrm(n, v), vxM() == 3u); a0 = lc; a1 = lc;`,
  );
  return c && c.replace(/vec4f\(\s*a0\s*,\s*con\s*\)/, 'vec4f(a0, select(con, 0.0, vxM() == 3u))');
}

function lit(code, two) {
  const F = frameOf(code);
  if (!F) return null;
  const head = `
var<private> vxL: vec3f = vec3f(-1.0);
var<private> vxV: vec3f;
var<private> vxK: f32 = 1.0;
fn vxM() -> u32 { return u32(${F}.prm.w + 0.5); }
fn vxY(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn vxAlb(a: vec3f) -> vec3f { let x = max(a, vec3f(0.0)) * ${GAIN.alb}; let m = max(x.r, max(x.g, x.b)); let k = select(m, 0.6 + 0.4 * (1.0 - exp(-(m - 0.6) / 0.4)), m > 0.6); return x * (k / max(m, 1e-5)); }
fn vxNrm(n0: vec3f, v0: vec3f) -> vec3f { var n = n0 / max(length(n0), 1e-9); let v = select(-${F}.fwd.xyz, v0, dot(v0, v0) > 0.5); let d = dot(n, v); ${two ? 'if (d < 0.0) { n = -n; }' : 'if (d < 0.0) { n = normalize(n - v * (d * 1.05)); }'} return vec3f(dot(n, normalize(${F}.right.xyz)), dot(n, normalize(${F}.up.xyz)), -dot(n, ${F}.fwd.xyz)) * 0.5 + 0.5; }
`;
  if (isPrep(code)) {
    const c = prep(code, F);
    return c && c + head;
  }
  let c = code;
  if (isTuft(c)) {
    c = body(c, 'surfaceOut', 'return SurfaceOut(vec4f(max(c, vec3f(0.0)), 0.0), motion);');
    return c && c + head;
  }
  c = wrap(c, 'surfacePoint', (call) => `let s = ${call}; vxV = s.v; return s;`) || c;
  c = c.replace(
    /(\w+)\.c\s*=\s*vec4f\(([^;]*?\b\1\.c\.rgb[^;]*?),\s*\1\.c\.a\s*\)\s*;/g,
    'if (vxM() == 2u) { $1.c = vec4f($2, $1.c.a); }',
  );
  const before = (re, s) => {
    c = c.replace(re, (m) => s + m);
  };
  c =
    edit(c, 'lightSurfaceVis', (b) =>
      sub(b, /var\s+c\s*=\s*m\.albedo\s*\*/, 'vxL = amb + ind + sunl; var c = m.albedo *'),
    ) || c;
  if (/fn\s+l_creature\s*\(/.test(c)) {
    before(/m\.albedo\s*\*=\s*lift\s*;/, 'vxK = lift; ');
    c =
      wrap(
        c,
        'l_creature',
        (call, s, m, sh) => `if (vxM() != 2u) { return ${call}; }
var g = ${m}; g.albedo = vec3f(0.04) * vxK; g.emission = vec3f(0.0); g.trans = vec3f(vxY(g.trans));
let r = vx_l_creature(${s}, g, ${sh}); vxL = r.rgb * 25.0; return r;`,
      ) || c;
    c = c.replace(/so\.c\s*=\s*vec4f\(\s*so\.c\.rgb\s*\*[^;]*;/g, '');
  }
  for (const n of names(c, '(?:fz\\d+_)?nt_light'))
    c = edit(c, n, (b) => sub(b, /var\s+o\s*=\s*m\.albedo\s*\*\s*col\s*;/, 'vxL = col; var o = m.albedo * col;')) || c;
  c =
    wrap(
      c,
      'vg_light',
      (call, V, alb, am, sn, leaf, y, v) =>
        `vxV = ${v}; if (vxM() == 2u) { vxL = vx_vg_light(${V}, vec3f(0.05), ${am}, ${sn}, ${leaf}, ${y}, ${v}) * 20.0; } return ${call};`,
    ) || c;
  c = c.replace(/var\s+c\s*=\s*al\s*\*\s*(\(La\.rgb[^;]*);/, 'vxV = v; vxL = $1; var c = al * $1;');
  c = c.replace(/let\s+c\s*=\s*al\s*\*\s*(\(i\.lit\.rgb[^;]*?n\.y\)\))\s*\+/, 'vxL = $1; let c = al * $1 +');
  c = c.replace(/let\s+c\s*=\s*alb\s*\*\s*(\(sun\s*\*[^;]*);/, 'vxV = v; vxL = $1; let c = alb * $1;');

  c = body(
    c,
    'surfaceOut',
    (col, ao, mo, id, n, alb) => `let k = vxM();
if (k == 1u) { return SurfaceOut(vec4f(vxAlb(${alb} / vxK), ${ao}), ${mo}); }
if (k == 3u) { return SurfaceOut(vec4f(vxNrm(${n}, vxV), ${ao}), ${mo}); }
let l = select(${col} / max(vxY(${alb}), 0.01), vxL, vxL.x >= 0.0);
return SurfaceOut(vec4f(max(l, vec3f(0.0)) * ${GRAY}, ${ao}), ${mo});`,
  );
  return c && c + head;
}

const BG = 'vec3f(0.012, 0.013, 0.016)';
function comp(code) {
  const F = frameOf(code);
  const c = sub(
    code,
    /let\s+t\s*=\s*z\s*\/\s*cs\s*;/,
    `let t = z / cs;
{ let k = u32(${F}.prm.w + 0.5); if (k > 0u) { var x = max(c, vec3f(0.0));
  if (k == 2u || k >= 5u) { x *= mix(1.0, textureSampleLevel(tAO, sLin, uv + 0.5 * ${F}.res.zw, 0.0).x, clamp(c4.a, 0.0, 1.0)); }
  if (k == 2u) { x *= ${GAIN.lit}; x = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0)); }
  if (k >= 5u) { x = mix(x, ${BG}, 0.55 * smoothstep(1500.0, 14000.0, t)); }
  x = clamp(select(x, ${BG}, sky), vec3f(0.0), vec3f(1.0));
  if (k != 3u || sky) { x = select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308)); }
  textureStore(o, ip, vec4f(x, 1.0)); return; } }`,
  );
  return c;
}
const post = (code) =>
  sub(
    code,
    POST,
    `if (${frameOf(code)}.prm.w > 0.5) { textureStore(o, ip, vec4f(clamp(c, vec3f(0.0), vec3f(1.0)), 1.0)); return; } $&`,
  );

function undoer(ctx) {
  const u = (ctx.state.undo = []);
  return {
    set(o, k, v) {
      const had = Object.prototype.hasOwnProperty.call(o, k),
        was = o[k];
      o[k] = v;
      u.push(() => {
        if (had) o[k] = was;
        else delete o[k];
      });
    },
    add(f) {
      u.push(f);
    },
  };
}
function undo(ctx) {
  for (const f of (ctx.state.undo || []).reverse())
    try {
      f();
    } catch {}
  ctx.state.undo = [];
}

const keepPass = (p) =>
  /^perf\//.test(p.name) ||
  (/composite/.test(p.name) && /^light\//.test(p.name)) ||
  /^light\/(occlusion|post)/.test(p.name);
function begin(ctx, k, drop) {
  const E = ENG(ctx),
    U = undoer(ctx),
    FB = E.g.named.F,
    W = ctx.native.GPUQueue.writeBuffer,
    v = new Float32Array([k]);
  const st = ctx.state;
  st.slot = v;
  for (const p of E.passes) {
    const key = p.kind === 'pass' ? 'run' : 'draw',
      f0 = p[key];
    if (typeof f0 !== 'function') continue;
    const late = p.stage === 'postOpaque' || p.stage === 'volume' || p.stage === 'composite' || p.stage === 'fx';
    if ((late && !keepPass(p)) || (drop && drop.test(p.name))) {
      U.set(p, key, () => {});
      continue;
    }
    if (p.stage === 'pre' || p.stage === 'light' || p.stage === 'opaque')
      U.set(p, key, function (x, f) {
        if (st.due) {
          st.due = false;
          W.call(ctx.device.queue, FB, SLOT * 4, v);
        }
        return f0.apply(this, arguments);
      });
  }
  const G = E.geoControl;
  if (G && typeof G.hold === 'function' && !G.fixed) {
    try {
      const q = G.b && G.b.q;
      if (Number.isFinite(q)) {
        G.hold(q);
        U.add(() => G.hold(null));
      }
    } catch {}
  }
  return U;
}

const LEVELS = ['#e8452c', '#f59a23', '#e8d53a', '#5cc46a', '#2f9fd8', '#5b5bd6'].map((h) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255),
);
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const SHADE = (F) => `
var<private> vxL: f32 = -1.0;
var<private> vxV: vec3f;
var<private> vxS: f32 = 1.0;
var<private> vxOwn: bool;
fn vxLevel(v: f32) -> vec3f {
  if (v < 0.0) { return vec3f(0.24, 0.245, 0.26); }
  var t = array<vec3f, ${LEVELS.length}>(${LEVELS.map((c) => `vec3f(${c.map((x) => lin(x).toFixed(3)).join(',')})`).join(',')});
  let x = clamp(v, 0.0, ${(LEVELS.length - 1).toFixed(1)}); let i = min(i32(x), ${LEVELS.length - 2});
  return mix(t[i], t[i + 1], x - f32(i));
}
fn vxShade(c: vec3f, n0: vec3f, v0: vec3f) -> vec3f {
  let R = normalize(${F}.right.xyz); let B = -${F}.fwd.xyz;
  let v = select(B, v0, dot(v0, v0) > 0.5);
  var n = n0 / max(length(n0), 1e-12);
  if (dot(n, v) < 0.0) { n = -n; }
  let key = normalize(R * -0.6 + vec3f(0.0, 0.8, 0.0) + B * 0.35);
  let h = max(dot(n, normalize(v + R * 0.25 + vec3f(0.0, 0.35, 0.0))), 0.0);
  return c * (0.10 + 0.18 * (0.5 + 0.5 * n.y) + 0.65 * max(dot(n, key), 0.0) + 0.25 * h * h);
}`;

const structOf = (code, name) => {
  const m = new RegExp(`struct\\s+${name}\\s*\\{([^}]*)\\}`).exec(code);
  return m && { at: m.index, len: m[0].length, body: m[1] };
};
const entries = (code, kind) =>
  [...code.matchAll(new RegExp(`@${kind}\\s+fn\\s+(\\w+)`, 'g'))]
    .map((m) => fnAt(code, m[1]) && { name: m[1], ...fnAt(code, m[1]) })
    .filter(Boolean);
const params = (args) =>
  args
    .split(',')
    .map((x) => /(\w+)\s*:\s*(\w+)\s*$/.exec(x.trim()))
    .filter(Boolean)
    .map((m) => ({ n: m[1], t: m[2] }));

function carry(code, pick) {
  const V = entries(code, 'vertex'),
    Fr = entries(code, 'fragment');
  if (!V.length || Fr.length !== 1) return null;
  const S = V[0].ret,
    st = structOf(code, S),
    i = params(Fr[0].args)[0];
  if (!st || !i || i.t !== S || V.some((v) => v.ret !== S)) return null;
  const top = Math.max(-1, ...[...st.body.matchAll(/@location\((\d+)\)/g)].map((m) => +m[1]));
  if (top > 14) return null;
  let c = code,
    tail = '';
  for (const v of V.slice().reverse()) {
    const P = params(v.args),
      lv = pick(v, P);
    if (!lv) return null;
    const at = c.lastIndexOf('@vertex', v.at);
    c = c.slice(0, at) + `fn vx_${v.name}(${P.map((p) => p.n + ': ' + p.t).join(', ')}) -> ${S} {` + c.slice(v.a);
    tail += `\n@vertex fn ${v.name}(${v.args}) -> ${S} { var o = vx_${v.name}(${P.map((p) => p.n).join(', ')}); o.vxL = ${lv}; return o; }`;
  }
  const re = new RegExp(`(?<!struct\\s+)\\b${S}\\s*\\(`, 'g');
  let out = '',
    at = 0,
    m;
  while ((m = re.exec(c))) {
    let i = m.index + m[0].length,
      d = 1;
    if (/^\s*\)/.test(c.slice(i, i + 8))) continue;
    for (; i < c.length && d; i++) {
      if (c[i] === '(') d++;
      else if (c[i] === ')') d--;
    }
    out += c.slice(at, i - 1) + ', 0.0)';
    at = re.lastIndex = i;
  }
  c = out + c.slice(at);
  const s2 = structOf(c, S);
  c =
    c.slice(0, s2.at) +
    `struct ${S} { ${s2.body.trim().replace(/,?$/, ',')} @location(${top + 1}) @interpolate(flat) vxL: f32 }` +
    c.slice(s2.at + s2.len);
  return { c: c + tail, f: Fr[0].name, i: i.n, S: st.body };
}

function meshLevel(code) {
  const g = (/fn\s+p_vert_[\s\S]*?(\w+)\[/.exec(code) || [])[1],
    ins = (/fn\s+p_xf_[\s\S]*?dot\(\s*(\w+)\[/.exec(code) || [])[1],
    vis = (/let\s+V\s*=\s*(\w+)\[/.exec(code) || [])[1];
  if (!g || !ins || !vis) return null;
  return `fn vxMesh(vi: u32, ii: u32) -> f32 {
  let s = p_vert_(vi, 0.0).slot; let g = u32(${ins}[${vis}[s + ii].x * 5u + 4u].x) * 8u; let n = min(${g}[g + 1u].y, 6u);
  for (var k = 0u; k < n; k++) { if (${g}[g + 2u + k].z == s) { return f32(k); } }
  return -1.0;
}`;
}

function levels(code) {
  const F = frameOf(code);
  if (!F) return null;
  const H = SHADE(F);
  const flat = (c, f, i, p, n, mo) =>
    body(
      c,
      f,
      `let p = ${i}.${p}; let g = cross(dpdx(p), dpdy(p)); let v = normalize(${F}.eye.xyz - p);
return SurfaceOut(vec4f(vxShade(vxLevel(${i}.vxL), ${n ? `${i}.${n}` : 'g'}, v), 1.0), ${mo});`,
    );
  const motion = (S, i) =>
    /fn\s+clipMotion/.test(code) && /\bcc\s*:/.test(S) && /\boc\s*:/.test(S)
      ? `clipMotion(${i}.cc, ${i}.oc)`
      : 'vec4f(0.0)';

  if (isPrep(code)) {
    const c = sub(
      code,
      /if\s*\(\s*(\w+)\.b\.w\s*>\s*0\.5\s*\)\s*\{\s*let\s+lc\s*=\s*lodColor\(G\.y\)\s*;\s*a0\s*=\s*lc\s*\*\s*0\.7\s*;\s*a1\s*=\s*lc\s*\*\s*1\.2\s*;/,
      'if (true) { let lc = vxShade(vxLevel(G.y), gn, v); a0 = lc * (0.45 + 0.4 * sat(L.w)); a1 = lc * (0.7 + 0.5 * sat(Z.x));',
    );
    return c && c + H;
  }
  if (isTuft(code)) {
    const c = body(code, 'surfaceOut', 'return SurfaceOut(vec4f(c, 1.0), motion);');
    return c;
  }

  const patch = /let\s+P\s*=\s*(\w+)\[ii\]\s*;\s*let\s+q\s*=\s*P\.z\s*;/.exec(code);
  if (patch && /struct\s+WVO\s*\{[^}]*\bw\s*:\s*vec3f/.test(code)) {
    const k = carry(code, () => `clamp(floor(log2(max(${patch[1]}[ii].z, 0.01) / 0.25) + 0.5), 0.0, 5.0)`);
    return k && flat(k.c, k.f, k.i, 'w', null, 'vec4f(0.0)') + H;
  }
  const M = /fn\s+p_vert_/.test(code) && meshLevel(code);
  if (M) {
    const k = carry(code, (v, P) =>
      P.length < 2 ? null : /p_vert_/.test(v.body) || /xvb\(/.test(v.body) ? `vxMesh(${P[0].n}, ${P[1].n})` : '-1.0',
    );
    if (k && /\bp\s*:\s*vec3f/.test(k.S) && /\bn\s*:\s*vec3f/.test(k.S))
      return flat(k.c, k.f, k.i, 'p', 'n', motion(k.S, k.i)) + H + M;
  }
  if (!hasOut(code)) return null;
  let c = wrap(code, 'surfacePoint', (call) => `let s = ${call}; vxV = s.v; return s;`) || code;
  c =
    body(
      c,
      'dl_plain',
      (p, n, vis, cav, lv) =>
        `vxOwn = true; return vxShade(vxLevel(${lv}), ${n}, normalize(${F}.eye.xyz - ${p})) * mix(0.6, 1.0, clamp(${vis}, 0.0, 1.0));`,
    ) || c;
  for (const n of names(c, '(?:fz\\d+_)?nt_light'))
    c =
      body(
        c,
        n,
        (i, s, m, mo) =>
          `${/>>\s*24u/.test(fnAt(code, n).body) ? `vxL = f32(${i}.cl >> 24u);` : ''} return surfaceOut(vec3f(0.0), 1.0, ${mo}, 5.0, ${s}.n, vec3f(0.0), 1.0);`,
      ) || c;
  if (/fn\s+vg_light/.test(c)) {
    const lv = /struct\s+vg_FO/.test(c) ? '5.0' : '3.5';
    c =
      wrap(
        c,
        'vg_light',
        (_, V, alb, am, sn, leaf, y, v) =>
          `vxL = ${lv}; vxV = ${v}; vxS = clamp(0.25 + 0.55 * ${am} + 0.35 * ${sn} + 0.2 * ${y}, 0.2, 1.2); return vec3f(0.0);`,
      ) || c;
  }
  c = c.replace(/var\s+c\s*=\s*al\s*\*\s*\(La\.rgb/, 'vxV = v; var c = al * (La.rgb');
  c = c.replace(/let\s+c\s*=\s*alb\s*\*\s*\(sun\s*\*/, 'vxV = v; let c = alb * (sun *');
  if (/struct\s+c_MO\s*\{/.test(c))
    c = c.replace(/var\s+so\s*=\s*shadeSurface\(/, `vxL = max(${F}.prm.w - 10.0, -1.0); var so = shadeSurface(`);
  c = c.replace(/so\.c\s*=\s*vec4f\(\s*so\.c\.rgb\s*\*[^;]*;/g, '');
  c = body(
    c,
    'surfaceOut',
    (col, ao, mo, id, n) =>
      `if (vxOwn) { return SurfaceOut(vec4f(${col}, 1.0), ${mo}); } return SurfaceOut(vec4f(vxShade(vxLevel(vxL), ${n}, vxV) * vxS, 1.0), ${mo});`,
  );
  return c && c + H;
}

const CRAG = `
struct Fr { vp: mat4x4f, pvp: mat4x4f, eye: vec4f, fwd: vec4f, right: vec4f };
@group(0) @binding(0) var<uniform> F: Fr;
@group(0) @binding(1) var<storage, read> G: array<vec4u>;
@group(0) @binding(2) var<storage, read> I: array<u32>;
@group(0) @binding(3) var<storage, read> J: array<vec2u>;
@group(0) @binding(4) var<storage, read> S: array<vec4f>;
@group(0) @binding(5) var<uniform> K: vec4u;
${SHADE('F')}
struct O { @builtin(position) c: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) @interpolate(flat) l: f32 };
struct R { @location(0) c: vec4f, @location(1) v: vec4f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
  let x = G[I[i]]; let q = vec4f(bitcast<vec3f>(x.xyz), 1.0);
  let e = unpack2x16snorm(x.w); var n = vec3f(e.x, 1.0 - abs(e.x) - abs(e.y), e.y); let t = max(-n.y, 0.0);
  n.x += select(t, -t, n.x >= 0.0); n.z += select(t, -t, n.z >= 0.0);
  var lo = 0u; var hi = K.x;
  while (hi - lo > 1u) { let m = (lo + hi) / 2u; if (J[m].x <= i) { lo = m; } else { hi = m; } }
  var o: O; o.p = vec3f(dot(S[0], q), dot(S[1], q), dot(S[2], q)); o.c = F.vp * vec4f(o.p - F.eye.xyz, 1.0); o.n = normalize(n); o.l = f32(J[lo].y);
  return o;
}
@fragment fn fs(o: O) -> R { return R(vec4f(vxShade(vxLevel(o.l), o.n, normalize(F.eye.xyz - o.p)), 1.0), vec4f(0.0)); }`;

function cragOf(E) {
  const L = E.lodRock,
    B = L && L.B,
    st = L && L.st;
  if (!B || !B.geo || !B.idx || !B.job || !L.h || !L.h.level || !st || !st.batch || !st.batch.B || !st.batch.B.ins)
    return null;
  const g = E.passes.find((p) => p.name === 'lod-rock/gather'),
    d = E.passes.find((p) => p.kind === 'draw' && /(^|\/)(basalt|body)$/.test(p.name));
  return g && d ? { L, B, st, g, d } : null;
}
async function cragKit(ctx, C) {
  const st = ctx.state;
  if (st.crag) return st.crag;
  const s = ctx.gpu(),
    N = s.N.GPUDevice,
    d = s.dev,
    mod = s.mod(CRAG);
  const ent = (binding, type, visibility = 1) => ({ binding, visibility, buffer: { type } });
  const l = N.createBindGroupLayout.call(d, {
    entries: [
      ent(0, 'uniform', 3),
      ent(1, 'read-only-storage'),
      ent(2, 'read-only-storage'),
      ent(3, 'read-only-storage'),
      ent(4, 'read-only-storage'),
      ent(5, 'uniform'),
    ],
  });
  const pipe = await N.createRenderPipelineAsync.call(d, {
    layout: N.createPipelineLayout.call(d, { bindGroupLayouts: [l] }),
    vertex: { module: mod, entryPoint: 'vs' },
    fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }, { format: 'rgba16float' }] },
    primitive: { topology: 'triangle-list', cullMode: 'back' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
  });
  const cap = C.L.h.count + 64,
    j = s.buf(cap * 8, 0x88),
    k = s.buf(16, 0x48);
  const g = s.group(
    l,
    [ENG(ctx).g.named.F, C.B.geo, C.B.idx, j, C.st.batch.B.ins, k].map((buffer, binding) => ({
      binding,
      resource: { buffer },
    })),
  );
  return (st.crag = { pipe, g, j, k, s, jobs: new Uint32Array(cap * 2), n: 0 });
}
function cragOn(ctx, U, C, K) {
  const q = ctx.device.queue,
    run = C.g.run,
    draw = C.d.draw,
    lev = C.L.h.level;
  U.set(C.st, 'always', true);
  U.set(C.g, 'run', function () {
    const own = Object.prototype.hasOwnProperty.call(q, 'writeBuffer'),
      w0 = q.writeBuffer;
    q.writeBuffer = function (b, off, data, o = 0, len) {
      if (b === C.B.job && data && data.BYTES_PER_ELEMENT === 4) {
        const cnt = Math.min((len === undefined ? data.length - o : len) >> 1, K.jobs.length >> 1);
        let n = 0;
        for (let i = 0; i < cnt; i++) {
          const at = data[o + i * 2 + 1];
          if (at === 0xffffffff) break;
          K.jobs[n * 2] = at;
          K.jobs[n * 2 + 1] = lev[data[o + i * 2]] || 0;
          n++;
        }
        K.n = n;
        if (n) {
          K.s.write(K.j, 0, K.jobs.subarray(0, n * 2));
          K.s.write(K.k, 0, new Uint32Array([n, 0, 0, 0]));
        }
      }
      return w0.apply(this, arguments);
    };
    try {
      return run.apply(this, arguments);
    } finally {
      if (own) q.writeBuffer = w0;
      else delete q.writeBuffer;
    }
  });
  U.set(C.d, 'draw', function (rp, f) {
    let mine = false;
    const relay = {
      setPipeline: (p) => rp.setPipeline(p),
      setBindGroup: (i, g) => rp.setBindGroup(i, g),
      setIndexBuffer: (b, fmt) => {
        mine = b === C.B.idx && K.n > 0;
        if (!mine) rp.setIndexBuffer(b, fmt);
      },
      drawIndexed: (n, ...a) => {
        if (!mine) return rp.drawIndexed(n, ...a);
        rp.setPipeline(K.pipe);
        rp.setBindGroup(0, K.g);
        rp.draw(n);
      },
      drawIndexedIndirect: (b, o) => rp.drawIndexedIndirect(b, o),
    };
    return draw.call(this, relay, f);
  });
}

const twoSided = (ctx, code) =>
  ctx.pipes().some((r) => isSurf(r) && r.fs === code && ((r.desc.primitive || {}).cullMode || 'none') === 'none');
const litOf = (ctx, code) => once('lit', code, () => lit(code, isPrep(code) || twoSided(ctx, code)));
const levOf = (code) => once('lev', code, () => levels(code));
const tail = (r, code) => (isComp(r) ? comp(code) : isPost(r) ? post(code) : undefined);

function ready(ctx) {
  const E = ENG(ctx);
  if (
    !E ||
    !Array.isArray(E.passes) ||
    !E.g ||
    !E.g.named ||
    !E.g.named.F ||
    E.capture ||
    typeof ctx.ctrl.resetHistory !== 'function'
  )
    return false;
  const P = ctx.pipes(),
    C = P.find(isComp);
  if (!C || !P.some(isPost) || !/res\s*:\s*vec4f\s*,\s*prm\s*:\s*vec4f/.test(C.cs)) return false;
  return !P.some((r) => {
    const c = r.cs || r.fs || '';
    const F = frameOf(c);
    return F && new RegExp(`\\b${F}\\.prm\\.w`).test(c);
  });
}
const tufts = (ctx, f) => {
  const P = ctx.pipes();
  return !P.some((r) => isSurf(r) && isTuft(r.fs)) || P.some((r) => r.compute && isPrep(r.cs) && f(r.cs));
};

const common = {
  before: (ctx) => {
    ctx.state.due = true;
  },
  leave: undo,
};
const litMode = (id, k, extra) => ({
  id,
  ...common,
  ...extra,
  available(ctx) {
    if (!ready(ctx)) return false;
    const S = ctx.pipes().filter((r) => isSurf(r) && /fn\s+surfaceOut/.test(r.fs));
    return S.length > 2 && S.every((r) => hasOut(r.fs) && litOf(ctx, r.fs)) && tufts(ctx, (c) => litOf(ctx, c));
  },
  swap(code, r, stage, ctx) {
    if (r.compute) {
      const t = tail(r, code);
      if (t !== undefined) return t;
      return (isPrep(code) || hasOut(code)) && r.desc.layout !== 'auto' ? litOf(ctx, code) : null;
    }
    return isSurf(r) && hasOut(code) ? litOf(ctx, code) : null;
  },
  enter(ctx) {
    begin(ctx, k);
  },
});

const seen = new WeakMap();
const unlev = (r) => {
  let v = seen.get(r);
  if (v === undefined) seen.set(r, (v = isSurf(r) && !levOf(r.fs)));
  return v;
};

const levelMode = {
  id: 'lod',
  ...common,
  available(ctx) {
    if (!ready(ctx)) return false;
    const E = ENG(ctx),
      S = ctx.pipes().filter(isSurf);
    return (
      !!(E.lod && E.lod.teams) &&
      S.some((r) => /struct\s+WVO/.test(r.fs) && levOf(r.fs)) &&
      S.filter((r) => /fn\s+surfaceOut/.test(r.fs)).every((r) => levOf(r.fs)) &&
      tufts(ctx, levOf)
    );
  },
  swap(code, r) {
    if (r.compute) {
      const t = tail(r, code);
      if (t !== undefined) return t;
      return isPrep(code) && r.desc.layout !== 'auto' ? levOf(code) : null;
    }
    return isSurf(r) ? levOf(code) : null;
  },
  skip: (d) => !!d.pipe && unlev(d.pipe),
  async enter(ctx) {
    const E = ENG(ctx),
      C = cragOf(E);
    let K = null;
    if (C)
      try {
        K = await cragKit(ctx, C);
      } catch (e) {
        ctx.log(e);
      }
    const U = begin(ctx, 5, /^perf\/shade$/);
    if (E.lod.teams.dragon) U.set(E.lod.teams.dragon, 'debug', 1);
    if (K) cragOn(ctx, U, C, K);
    const t = E.lod.teams.dragon,
      d = E.passes.find((p) => p.kind === 'draw' && /dragon/.test(p.name));
    if (t && t.stats && d) {
      const f0 = d.draw;
      U.set(d, 'draw', function () {
        try {
          const l = t.stats().levels || [];
          let k = 3;
          for (let i = 3; i < l.length; i++) if (l[i] > 0) k = i;
          ctx.state.slot[0] = 10 + k;
          ctx.native.GPUQueue.writeBuffer.call(ctx.device.queue, E.g.named.F, SLOT * 4, ctx.state.slot);
        } catch {}
        return f0.apply(this, arguments);
      });
    }
  },
};

export default {
  reset(ctx) {
    if (ctx.ctrl.resetHistory) ctx.ctrl.resetHistory();
  },
  geometry: {
    reverseZ: true,
    range: () => [12, 9000],
    pass: (p) =>
      p.colors.length === 2 &&
      p.colors[0] === 'rgba16float' &&
      p.colors[1] === 'rgba16float' &&
      !!p.depth &&
      !p.readOnly,
  },
  modes: [
    litMode('lighting', 2),
    litMode('albedo', 1),
    litMode('normals', 3, { about: 'The direction each surface faces, with its fine relief' }),
    levelMode,
  ],
};
