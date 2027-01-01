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

const GRAY = 'vec3f(0.25)';
const ENG = (ctx) => ctx.ctrl && ctx.ctrl.engine;
const isScene = (r) =>
  !r.compute &&
  !!r.fs &&
  !!r.desc.depthStencil &&
  r.desc.layout !== 'auto' &&
  !!(r.desc.fragment.targets || []).length &&
  r.fs.includes('fn sunIrradiance');
const isComp = (r) =>
  !r.compute &&
  /fn\s+fsComposite\s*\(/.test(r.fs || '') &&
  /var\s+hdrTex\s*:/.test(r.fs) &&
  /var\s+depthTex\s*:/.test(r.fs);
const isGrade = (r) => !r.compute && /water\.grade/.test(r.label) && /var\s+src\s*:\s*texture_2d<f32>/.test(r.fs || '');
const SLOT = 196;

const LET = (code, name, re, f) =>
  code.replace(
    new RegExp(`\\b(let|var)\\s+${name}\\s*=\\s*(${re})\\s*;`, 'g'),
    (_, k, e) => `${k} ${name} = ${f}(${e});`,
  );

function receivers(code) {
  let c = code,
    n = 0;
  const hit = (x) => {
    if (x !== null && x !== c) {
      c = x;
      n++;
    }
  };
  hit(wrap(c, 'rvCap', (call) => `return vxAlb(${call});`));
  hit(
    c.replace(/(fn\s+rvSurface\s*\(\s*)s(\s*:\s*Surface[^{]*\{)/, '$1vxS$2 var s = vxS; s.albedo = vxAlb(s.albedo);'),
  );
  hit(
    c.replace(
      /(fn\s+softShade\s*\([^{]*\{[\s\S]*?s\.albedo\s*=\s*)(clamp\([^;]*\))\s*;/,
      '$1vxAlb($2); s.ldMM = vec3f(max(s.ldMM.x, max(s.ldMM.y, s.ldMM.z)));',
    ),
  );
  hit(c.replace(/(var\s+lit\s*=\s*alb\s*\*\s*giLive\()/, 'alb = vxAlb(alb); $1'));
  hit(LET(c, 'alb', '[^;]*?(?=;\\s*let\\s+sun\\s*=\\s*sunIrradiance\\(w\\))', 'vxAlb'));
  hit(LET(c, 'albF', '[^;]*', 'vxAlb'));
  hit(c.replace(/(\balb\s*\*=\s*(?:ind|RV_fishAlb)\s*;)/g, '$1 alb = vxAlb(alb);'));
  hit(c.replace(/\b(m\.albedo)\s*\*\s*e\s*\/\s*PI/g, 'vxAlb($1) * e / PI'));
  hit(c.replace(/(c\s*=\s*)(iris\s*\*\s*\(1\.0\s*-\s*pupil\))/g, '$1vxAlb($2)'));
  hit(c.replace(/(c\s*=\s*)\(1\.0\s*-\s*pupil\)\s*\*\s*iris\s*\*/, '$1vxAlb((1.0 - pupil) * iris) *'));
  if (!n && /\b(?:lightSurface|shadeSurface)\s*\(/.test(c.slice(c.indexOf('fn shadeSurfaceForward') + 30)))
    hit(c.replace(/(fn\s+lightSurface\s*\([^{]*\{[\s\S]*?s\.albedo\s*=\s*)(clamp\([^;]*\))\s*;/, '$1vxAlb($2);'));
  return n ? c : null;
}

function noSun(c) {
  c = wrap(c, 'sunIrradiance', (call) => `return vxSun(${call});`) || c;
  c = c.replace(/LightCtx\(\s*fl\.sun\.xyz\s*,/, 'LightCtx(vxSun(fl.sun.xyz),');
  c = c.replace(/\blet\s+sun\s*=\s*((?:Lt\.sun|l0|i\.gs)\.xyz[^;]*);/g, 'let sun = vxSun($1);');
  c = c.replace(/\bi\.sunV\.xyz\s*\*/g, 'vxSun(i.sunV.xyz) *');
  c = c.replace(/(o\.sun\s*=\s*)(PL\[[^;]*);/g, '$1vxSun($2);');
  c = wrap(c, 'probe', (call) => `return vxSun(${call});`) || c;
  return c;
}
const BOUNCE = /return\s+LU\.gw\.rgb\s*\*\s*w\s*\+/;

function lit(code) {
  let c = code,
    end = 'vxEnd(X)';
  if (/fn\s+giView\s*\(/.test(c)) {
    c = body(
      c,
      'giView',
      (col, alb, ind, dir) =>
        `vxA = select((${ind} + vxSun(${dir})) * ${GRAY} / PI, vxShow(${alb}), vxFlat()); return ${col};`,
    );
    if (!c) return null;
    end = 'vxA';
  } else {
    c = receivers(c);
    if (!c) return null;
    if (/o\.lit\s*=\s*lit\s*\/\s*PI\s*;/.test(c) && /let\s+col\s*=\s*\(i\.lit[^;]*;/.test(c)) {
      c = c.replace(/o\.rp\s*=\s*v\.pos\s*;/, 'if (vxFlat()) { o.lit = vxA; o.dir = vec4f(0.0); } o.rp = v.pos;');
      c = c.replace(/let\s+col\s*=\s*(\(i\.lit[^;]*);/, 'let col = select($1, i.lit, vxFlat());');
      end = 'X';
    }
    c = c.replace(/let\s+tint\s*=\s*m4\.rgb\s*;/g, 'let tint = vec3f(luminance(m4.rgb));');
    c = body(c, 'rvOut', (x) => `return max(${x}, vec3f(0.0));`) || c;
    c = body(c, 'rvSilver', 'return 0.0;') || c;
    c = c.replace(/let\s+metal\s*=\s*[^;]*;/g, 'let metal = 0.0;');
    c = c.replace(/(let\s+e\s*=\s*\([^;]*\))\s*\*\s*RV_reefAlb\s*;/g, '$1;');
  }
  c = noSun(c.replace(BOUNCE, 'return vxSun(LU.gw.rgb * w) +'));
  c = c.replace(/mix\(\s*lights\[i\.id\.x\]\.back\.xyz\s*,\s*c\.rgb\s*,[^;]*?\)\)/, 'c.rgb');
  for (const f of ['applyMedium', 'applyMediumForward'])
    c = wrap(c, f, (_, x) => `return ${end.replace('X', x)};`) || c;
  return (
    c +
    `
var<private> vxA: vec3f = vec3f(0.05);
fn vxFlat() -> bool { return frame.misc.x < 1.5; }
fn vxSun(s: vec3f) -> vec3f { return select(s, vec3f(0.0), frame.misc.x > 2.5); }
fn vxShow(a: vec3f) -> vec3f { let x = max(a, vec3f(0.0)); let m = max(x.r, max(x.g, x.b)); return x / (1.0 + max(m - 0.6, 0.0) * 0.8); }
fn vxAlb(a: vec3f) -> vec3f { vxA = vxShow(a); return select(${GRAY}, a, vxFlat()); }
fn vxEnd(x: vec3f) -> vec3f { return select(x, vxA, vxFlat()); }
`
  );
}

const BG = 'vec3f(0.012, 0.013, 0.016)';
function composite(code, clay, bg = BG) {
  const cov = /fn\s+coverage\s*\(/.test(code) ? 'coverage(px)' : '1.0';
  const f = fnAt(code, 'fsComposite');
  if (!f) return null;
  const i = (/(\w+)\s*:\s*FSOut/.exec(f.args) || [])[1];
  if (!i) return null;
  if (!clay)
    return body(
      code,
      'fsComposite',
      `let px = vec2i(${i}.pos.xy); let d = textureLoad(depthTex, px, 0); let bg = ${bg};
if (d <= 0.0) { return vec4f(bg, 1.0); } let k = ${cov}; return vec4f(max(textureLoad(hdrTex, px, 0).rgb, vec3f(0.0)) + bg * (1.0 - k), 1.0);`,
    );
  if (!/fn\s+worldFromDepth\s*\(/.test(code)) return null;
  return (
    body(
      code,
      'fsComposite',
      `let px = vec2i(${i}.pos.xy); let d = textureLoad(depthTex, px, 0); let bg = ${BG};
if (d <= 0.0) { return vec4f(bg, 1.0); }
let k = ${cov}; let c = textureLoad(hdrTex, px, 0);
let p = vxP(px); let r = distance(p, frame.camPos.xyz);
let ax = vxP(px + vec2i(1, 0)) - p; let bx = p - vxP(px - vec2i(1, 0)); let ay = vxP(px + vec2i(0, 1)) - p; let by = p - vxP(px - vec2i(0, 1));
var n = cross(select(by, ay, dot(ay, ay) < dot(by, by)), select(bx, ax, dot(ax, ax) < dot(bx, bx)));
n = n / max(length(n), 1e-12);
let v = normalize(frame.camPos.xyz - p);
if (dot(n, v) < 0.0) { n = -n; }
let key = normalize(frame.invView[0].xyz * -0.6 + vec3f(0.0, 0.8, 0.0) + frame.invView[2].xyz * 0.35);
let l = 0.12 + 0.16 * (0.5 + 0.5 * n.y) + 0.6 * max(dot(n, key), 0.0) + 0.2 * max(dot(n, v), 0.0);
let sz = vec2f(textureDimensions(depthTex)); let rad = sz.y * 0.03; let wr = 0.03 * 2.0 / frame.proj[1][1] * r;
let a0 = fract(52.9829189 * fract(dot(vec2f(px), vec2f(0.06711056, 0.00583715)))) * 6.2832;
var occ = 0.0;
for (var j = 0; j < 10; j++) {
  let t = (f32(j) + 0.5) / 10.0; let an = a0 + f32(j) * 2.39996;
  let q = px + vec2i(vec2f(cos(an), sin(an)) * (rad * t * t + 1.5));
  let e = vxP(q) - p; let m = length(e);
  occ += max(dot(n, e / max(m, 1e-9)) - 0.12, 0.0) * (1.0 - smoothstep(wr * 0.6, wr * 1.6, m));
}
let ao = mix(0.4, 1.0, clamp(1.0 - occ / 10.0 * 2.2, 0.0, 1.0));
let fade = exp(-r / 40.0);
let g = mix(bg, vec3f(0.22, 0.225, 0.24) * l * ao, 0.3 + 0.7 * fade);
let w = clamp((c.a / k - 16.0) / 1008.0, 0.0, 1.0);
let o = select(g, mix(g, mix(bg, c.rgb / k / max(w, 0.25) * ao, 0.35 + 0.65 * fade), w), w > 0.05);
return vec4f(mix(bg, o, k), 1.0);`,
    ) +
    `
fn vxP(q: vec2i) -> vec3f { let s = vec2i(textureDimensions(depthTex)); let m = clamp(q, vec2i(0), s - 1); let d = max(textureLoad(depthTex, m, 0), 1e-6); return worldFromDepth((vec2f(m) + 0.5) / vec2f(s), d); }\n`
  );
}
function grade(code, r, gain, film) {
  const f = fnAt(code, r.fsEntry || 'fs');
  if (!f) return null;
  const i = (/(\w+)\s*:\s*\w+\s*$/.exec(f.args.trim()) || [])[1];
  if (!i) return null;
  const t = film
    ? `x = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));`
    : `x = clamp(x, vec3f(0.0), vec3f(1.0));`;
  return body(
    code,
    r.fsEntry || 'fs',
    `var x = max(textureLoad(src, vec2i(${i}.pos.xy), 0).rgb, vec3f(0.0)) * ${gain.toFixed(3)}; ${t}
return vec4f(select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308)), 1.0);`,
  );
}

const memo = new Map();
const once = (k, code, f) => {
  let m = memo.get(k);
  if (!m) memo.set(k, (m = new Map()));
  if (!m.has(code)) m.set(code, f());
  return m.get(code);
};

function hide(ctx, hooks, keep) {
  const E = ENG(ctx),
    st = ctx.state;
  st.hid = [];
  for (const m of E.modules)
    for (const h of hooks) {
      if (typeof m[h] !== 'function' || (keep && keep(m, h))) continue;
      const own = Object.prototype.hasOwnProperty.call(m, h);
      st.hid.push([m, h, m[h], own]);
      m[h] = undefined;
    }
}
function unhide(ctx) {
  for (const [m, h, f, own] of ctx.state.hid || []) {
    if (own) m[h] = f;
    else delete m[h];
  }
  ctx.state.hid = [];
}
function hold(ctx, on) {
  const b = ctx.ctrl.budget,
    x = ctx.win.extras,
    st = ctx.state;
  try {
    if (b && typeof b.hold === 'function') b.hold(on);
  } catch {}
  if (x && typeof x.on === 'boolean') {
    if (on) {
      st.x = x.on;
      x.on = false;
    } else if (st.x !== undefined) {
      x.on = st.x;
      st.x = undefined;
    }
  }
}

const water = (m, h) => h === 'composite' && m.name === 'water';
function ready(ctx) {
  const E = ENG(ctx);
  if (!E || !Array.isArray(E.modules) || !E.modules.some((m) => m.name === 'water' && m.composite)) return false;
  const P = ctx.pipes();
  return P.some(isComp) && P.some(isGrade);
}
const litOf = (code) => once('lit', code, () => lit(code));
function litReady(ctx, mode) {
  if (!ready(ctx)) return false;
  const E = ENG(ctx);
  if (!E.frameUB || typeof E.packFrame !== 'function') return false;
  const S = ctx.pipes().filter((r) => isScene(r) && r.desc.depthStencil.depthWriteEnabled);
  const G = S.find((r) => /fn\s+giView\s*\(/.test(r.fs));
  if (!G || !/water\s*:\s*array<vec4f,\s*8>\s*,[^}]*?misc\s*:\s*vec4f/.test(G.fs) || /frame\.misc/.test(G.fs))
    return false;
  if (mode === 'bounce' && !BOUNCE.test(G.fs)) return false;
  const miss = S.filter((r) => !litOf(r.fs));
  return miss.length <= Math.max(1, S.length * 0.1);
}
const seen = new WeakMap();
const unlit = (r) => {
  let v = seen.get(r);
  if (v === undefined) seen.set(r, (v = isScene(r) && !litOf(r.fs)));
  return v;
};
const litMode = (id, k, gain, film) => ({
  id,
  available: (ctx) => litReady(ctx, id),
  swap(code, r) {
    if (r.compute) return null;
    if (isComp(r))
      return composite(code, false, `vec3f(0.012, 0.013, 0.016) * ${(film ? 2.2 / gain : 1 / gain).toFixed(3)}`);
    if (isGrade(r)) return grade(code, r, gain, film);
    return isScene(r) ? litOf(code) : null;
  },
  skip: (d) => !!d.pipe && unlit(d.pipe),
  enter(ctx) {
    const E = ENG(ctx),
      own = Object.prototype.hasOwnProperty.call(E, 'packFrame'),
      f = E.packFrame,
      v = new Float32Array([k, 0, 0, 0]);
    E.packFrame = function () {
      const r = f.apply(this, arguments);
      ctx.native.GPUQueue.writeBuffer.call(ctx.device.queue, E.frameUB, SLOT * 4, v);
      return r;
    };
    ctx.state.unslot = () => {
      if (own) E.packFrame = f;
      else delete E.packFrame;
    };
    hold(ctx, true);
    hide(ctx, ['composite', 'afterTransparent'], water);
  },
  leave(ctx) {
    if (ctx.state.unslot) {
      ctx.state.unslot();
      ctx.state.unslot = null;
    }
    unhide(ctx);
    hold(ctx, false);
  },
});

const LEVELS = ['#e8452c', '#f59a23', '#e8d53a', '#5cc46a', '#2f9fd8', '#5b5bd6'].map((h) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255),
);
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const SHADE = (R, B) => `
fn vxLevel(v: f32) -> vec3f {
  var t = array<vec3f, ${LEVELS.length}>(${LEVELS.map((c) => `vec3f(${c.map((x) => lin(x).toFixed(3)).join(',')})`).join(',')});
  let x = clamp(v, 0.0, ${(LEVELS.length - 1).toFixed(1)}); let i = min(i32(x), ${LEVELS.length - 2});
  return mix(t[i], t[i + 1], x - f32(i));
}
fn vxShade(c: vec3f, n0: vec3f, v: vec3f) -> vec4f {
  var n = n0 / max(length(n0), 1e-12);
  if (dot(n, v) < 0.0) { n = -n; }
  let key = normalize(${R} * -0.6 + vec3f(0.0, 0.8, 0.0) + ${B} * 0.35);
  let head = normalize(v + ${R} * 0.25 + vec3f(0.0, 0.35, 0.0));
  let h = max(dot(n, head), 0.0);
  let l = 0.16 + 0.22 * (0.5 + 0.5 * n.y) + 0.6 * max(dot(n, key) * 0.8 + 0.2, 0.0) + 0.2 * h * h;
  return vec4f(c * l, 1024.0);
}`;
const CLUSTER = `
struct F { view: mat4x4f, proj: mat4x4f, vp: mat4x4f, ivp: mat4x4f, iv: mat4x4f };
@group(0) @binding(0) var<uniform> F0: F;
struct O { @builtin(position) p: vec4f, @location(0) n: vec3f, @location(1) v: vec3f, @location(2) @interpolate(flat) c: vec3f };
${SHADE('F0.iv[0].xyz', 'F0.iv[2].xyz')}
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec4f, @builtin(instance_index) k: u32) -> O {
  var o: O; o.p = F0.vp * vec4f(p, 1.0); o.n = n.xyz; o.v = F0.iv[3].xyz - p; o.c = vxLevel(f32(k) * 0.25);
  return o;
}
@fragment fn fs(o: O) -> @location(0) vec4f { return vxShade(o.c, o.n, normalize(o.v)); }`;

const CLAY = 'vec3f(0.2, 0.205, 0.22)';
function carry(code, r, level, pos, nrm) {
  const v = fnAt(code, r.vsEntry),
    f = fnAt(code, r.fsEntry);
  if (!v || !f || !/^@location\(0\)\s*vec4f$/.test(f.ret) || !code.slice(0, v.at).trimEnd().endsWith('@vertex'))
    return null;
  const S = new RegExp(`struct\\s+${v.ret}\\s*\\{([^}]*)\\}`).exec(code);
  const i = /^\s*(\w+)\s*:\s*(\w+)\s*(?:,|$)/.exec(f.args) || [];
  if (!S || i[2] !== v.ret) return null;
  const names = [...v.args.matchAll(/(\w+)\s*:\s*\w+\s*(?:,|$)/g)].map((m) => m[1]);
  const top = Math.max(0, ...[...S[1].matchAll(/@location\((\d+)\)/g)].map((m) => +m[1]));
  const lv = level(v.args, v.body, names);
  if (!lv || top > 14) return null;
  const members = S[1]
    .replace(/\/\/[^\n]*/g, '')
    .trim()
    .replace(/,?$/, ',');
  let c =
    code.slice(0, S.index) +
    `struct ${v.ret} {${members} @location(${top + 1}) @interpolate(flat) vxL: f32 }` +
    code.slice(S.index + S[0].length);
  c = body(
    c,
    r.fsEntry,
    `let p = ${i[1]}.${pos}; let g = cross(dpdx(p), dpdy(p));
return vxShade(select(vxLevel(${i[1]}.vxL), ${CLAY}, ${i[1]}.vxL < 0.0), ${nrm ? `${i[1]}.${nrm}` : 'g'}, normalize(frame.camPos.xyz - p));`,
  );
  c = c.replace(
    new RegExp(`@vertex\\s+fn\\s+${r.vsEntry}\\s*\\(((?:[^()]|\\([^()]*\\))*)\\)`),
    (_, a) => `fn vx_${r.vsEntry}(${a.replace(/@\w+\s*\([^)]*\)/g, '')})`,
  );
  return (
    c +
    `
@vertex fn ${r.vsEntry}(${v.args}) -> ${v.ret} { var o = vx_${r.vsEntry}(${names.join(', ')}); o.vxL = ${lv}; return o; }
` +
    SHADE('frame.invView[0].xyz', 'frame.invView[2].xyz')
  );
}
function ground(code, r) {
  if (r.compute || r.vs !== r.fs || r.desc.layout === 'auto' || r.targets.length !== 1) return null;
  if (/^reef\.(terrain|monument)/.test(r.label) && /\bp\s*:\s*vec3f/.test(code) && /\bn\s*:\s*vec4f/.test(code))
    return carry(
      code,
      r,
      (a, b, [vi]) => {
        const lo = /if\s*\(\s*\w+\s*<\s*(\d+)u\s*\)/.exec(b),
          hi = /if\s*\(\s*\w+\s*>=\s*(\d+)u\s*\)/.exec(b);
        if (!lo || !/>>\s*16u/.test(b)) return null;
        return `select(select(max(4.0 - f32((${vi} - ${lo[1]}u) >> 16u), 0.0), 5.0, ${vi} < ${lo[1]}u), -1.0, ${hi ? `${vi} >= ${hi[1]}u` : 'false'})`;
      },
      'p',
      'n.xyz',
    );
  if (/^sandFloor/.test(r.label) && /wpos\s*:\s*vec3f/.test(code))
    return carry(
      code,
      r,
      (a) => {
        const m = /@builtin\(instance_index\)\s*(\w+)/.exec(a);
        return m ? `clamp(f32(${m[1]}) - 1.0, 0.0, 5.0)` : null;
      },
      'wpos',
      null,
    );
  if (
    /^soft\.draw$/.test(r.label) &&
    /\bwp\s*:\s*vec3f/.test(code) &&
    /\bnrm\s*:\s*vec3f/.test(code) &&
    /const\s+TUBE_BIT/.test(code) &&
    /\(\s*vi\s*>>\s*13u\s*\)\s*&\s*31u/.test(code)
  )
    return carry(
      code,
      r,
      (a, b, [vi]) =>
        `select(-1.0, clamp(log2(16.0 / max(f32((${vi} >> 13u) & 31u), 1.0)) * 1.8, 0.0, 5.0), (${vi} & TUBE_BIT) != 0u)`,
      'wp',
      'nrm',
    );
  if (/^surge\.growth/.test(r.label)) {
    const at = /o\.rp\s*=\s*v\.pos\s*;/,
      f = fnAt(code, r.fsEntry),
      i = f && (/^\s*(\w+)\s*:\s*GOut\s*,?\s*$/.exec(f.args) || [])[1];
    if (
      !i ||
      !at.test(code) ||
      !/let\s+Nb\s*=/.test(code) ||
      !/let\s+occ\s*=/.test(code) ||
      !/let\s+V\s*=/.test(code) ||
      !/^@location\(0\)\s*vec4f$/.test(f.ret)
    )
      return null;
    return (
      body(
        code.replace(at, `o.lit = vxShade(${CLAY}, Nb, V).rgb * mix(0.35, 1.0, clamp(occ.g, 0.0, 1.0)); $&`),
        r.fsEntry,
        `return vec4f(${i}.lit, 1024.0);`,
      ) + SHADE('frame.invView[0].xyz', 'frame.invView[2].xyz')
    );
  }
  return null;
}
const groundOf = (code, r) => once('g' + r.label, code, () => ground(code, r));

const lodOf = (ctx) => {
  const l = ctx.win.lod;
  return l &&
    l.on &&
    !l.failed &&
    typeof l.draw === 'function' &&
    typeof l.view === 'string' &&
    Array.isArray(l.sets) &&
    l.sets.length
    ? l
    : null;
};

async function levelKit(ctx) {
  const st = ctx.state;
  if (st.kit) return st.kit;
  const E = ENG(ctx),
    d = ctx.device,
    N = ctx.native.GPUDevice;
  const mod = N.createShaderModule.call(d, { code: CLUSTER });
  const l0 = N.createBindGroupLayout.call(d, { entries: [{ binding: 0, visibility: 3, buffer: { type: 'uniform' } }] });
  const pipe = await N.createRenderPipelineAsync.call(d, {
    layout: N.createPipelineLayout.call(d, { bindGroupLayouts: [l0] }),
    vertex: {
      module: mod,
      entryPoint: 'vs',
      buffers: [
        {
          arrayStride: 32,
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
          ],
        },
      ],
    },
    fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
    primitive: { topology: 'triangle-list', cullMode: 'back' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' },
    multisample: { count: E.sampleCount || 1 },
  });
  return (st.kit = {
    pipe,
    g0: N.createBindGroup.call(d, { layout: l0, entries: [{ binding: 0, resource: { buffer: E.frameUB } }] }),
  });
}

function chunkLevels(part, lod) {
  const s = part.stats,
    cp = s && s.opened && s.opened.copies;
  if (!cp || !(s.tris > 0)) return null;
  const full = s.tris * 3,
    end = full + (cp.tris || 0) * 3 + (cp.tris2 || 0) * 3,
    known = new Map();
  const mark = (H, k) => {
    if (!H) return;
    known.set(H.first, k);
    for (const g of H.groups || []) known.set(g.first, k);
  };
  for (const x of lod.sets) {
    const H = x.ch && x.ch.lod;
    if (H) {
      mark(H, 12);
      mark(H.l, 16);
      mark(H.m, 20);
    }
  }
  return (f) => known.get(f) ?? (f < full ? 12 : f < end ? 18 : 12);
}

function levelOn(ctx, K) {
  const lod = lodOf(ctx),
    E = ENG(ctx),
    st = ctx.state,
    undo = [];
  const set = (o, k, v) => {
    const was = o[k],
      had = Object.prototype.hasOwnProperty.call(o, k);
    o[k] = v;
    undo.push(() => {
      if (had) o[k] = was;
      else delete o[k];
    });
  };
  const relay = (pass, level) => ({
    setPipeline() {},
    setBindGroup() {},
    setVertexBuffer(i, b) {
      if (i === 0) pass.setVertexBuffer(0, b);
    },
    setIndexBuffer(b, f) {
      pass.setIndexBuffer(b, f);
    },
    drawIndexed(c, n = 1, f = 0, b = 0, k = 0) {
      if (c) pass.drawIndexed(c, n, f, b, level(f, k));
    },
  });
  const begin = (pass) => {
    pass.setPipeline(K.pipe);
    pass.setBindGroup(0, K.g0);
  };
  const end = (pass) => {
    pass.setBindGroup(0, E.frameBG);
  };
  if ('cutOut' in lod) set(lod, 'cull', false);
  set(lod, 'view', 'levels');
  const dr = lod.draw;
  set(lod, 'draw', function (pass, state) {
    begin(pass);
    try {
      return dr.call(
        this,
        relay(pass, (f, k) => Math.min(k, 5) * 4),
        state,
      );
    } finally {
      end(pass);
    }
  });
  const vs = E.vshade,
    part = vs && vs.part,
    lv = part && vs.o && typeof part.drawOpaque === 'function' && chunkLevels(part, lod);
  if (lv) {
    if (E.geocull && typeof E.geocull.on === 'boolean') set(E.geocull, 'on', false);
    set(vs.o, 'on', false);
    const d0 = part.drawOpaque;
    set(part, 'drawOpaque', function (pass, state) {
      begin(pass);
      try {
        return d0.call(this, relay(pass, lv), state);
      } finally {
        end(pass);
      }
    });
  }
  st.clOff = () => {
    for (const u of undo.reverse()) u();
  };
}
const levelMode = {
  id: 'lod',
  about: 'How finely the coral, rock and sand are drawn',
  available: (ctx) => {
    const E = ENG(ctx);
    return ready(ctx) && !!lodOf(ctx) && !!E.frameUB && !!E.frameBG;
  },
  swap(code, r) {
    if (r.compute) return null;
    if (isComp(r)) return composite(code, true);
    if (isGrade(r)) return grade(code, r, 1, false);
    return groundOf(code, r);
  },
  async enter(ctx) {
    const K = await levelKit(ctx);
    hold(ctx, true);
    hide(ctx, ['composite', 'afterTransparent', 'drawTransparent'], water);
    levelOn(ctx, K);
  },
  leave(ctx) {
    if (ctx.state.clOff) {
      ctx.state.clOff();
      ctx.state.clOff = null;
    }
    unhide(ctx);
    hold(ctx, false);
  },
};

export default {
  reset(ctx) {
    const E = ENG(ctx);
    if (E && E.resetHistory) E.resetHistory();
  },
  geometry: {
    reverseZ: true,
    range: () => [2.5, 90],
    pass: (p) => (p.label ? p.label === 'opaque' : undefined),
    draw: (d) =>
      d.pipe && d.pipe.desc.depthStencil && d.pipe.desc.depthStencil.depthCompare === 'equal' ? false : undefined,
  },
  modes: [
    litMode('lighting', 2, 0.6, true),
    litMode('albedo', 1, 0.85, false),
    litMode('bounce', 3, 4.0, true),
    levelMode,
  ],
};
