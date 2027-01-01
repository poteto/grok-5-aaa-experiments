const LEVELS = ['#e8452c', '#f59a23', '#e8d53a', '#5cc46a', '#2f9fd8', '#5b5bd6'];
const OTHER = '#8a8d93';
const lin = (h) => {
  const c = [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2),
    y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return `vec3f(${c.map((v) => (y + (v - y) * 0.72).toFixed(4)).join(',')})`;
};

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const loose = (s) => new RegExp(s.trim().split(/\s+/).map(esc).join('\\s*'));
const idOf = (m) => String(m.modId || m.constructor?.id || '');

const FULL = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }`;
const TONE = `
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn srgb(c: vec3f) -> vec3f { let x = saturate(c); return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308)); }
fn film(c: vec3f) -> vec3f { let x = max(c, vec3f(0.0)) * 0.8; return srgb(saturate((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14))); }
fn sky(y: f32) -> vec3f { return mix(vec3f(0.16, 0.17, 0.19), vec3f(0.08, 0.085, 0.095), y); }`;

const HEAD =
  FULL +
  TONE +
  `
struct U { res: vec4f, k: vec4f, eye: vec4f, right: vec4f, up: vec4f, fwd: vec4f, key: vec4f, rings: array<vec4f, 16> };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var tCol: texture_2d<f32>;
@group(0) @binding(2) var tDep: texture_depth_2d;
fn dep(q: vec2i) -> f32 { return textureLoad(tDep, clamp(q, vec2i(0), vec2i(u.res.xy) - 1), 0); }
fn zOf(d: f32) -> f32 { return u.k.z / max(d, 1e-7); }`;

const plain = (body, back) =>
  HEAD +
  `
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy); let d = dep(q); let c = max(textureLoad(tCol, q, 0).rgb, vec3f(0.0));
  if (d <= 0.0) { return vec4f(${back}, 60000.0); }
  return vec4f(${body}, min(zOf(d), 60000.0));
}`;

const LOD =
  HEAD +
  `
@group(0) @binding(3) var g0: texture_2d<f32>;
@group(0) @binding(4) var g1: texture_2d<f32>;
@group(0) @binding(5) var gD: texture_depth_2d;
@group(0) @binding(6) var oD: texture_depth_2d;
@group(0) @binding(7) var wD: texture_depth_2d;
fn wet(q: vec2i) -> f32 { return textureLoad(wD, clamp(q, vec2i(0), vec2i(u.res.xy) - 1), 0); }
fn soft(q: vec2i, z: f32) -> vec3f {
  var a = vec3f(0.0); var w = 0.0;
  for (var i = 0; i < 9; i++) { let o = q + vec2i(i % 3 - 1, i / 3 - 1); let d = dep(o); if (d > 0.0) { let k = zOf(d); if (abs(k - z) < z * 0.08) { a += ray(o) * k; w += 1.0; } } }
  return a / max(w, 1.0);
}
fn softSide(q: vec2i, o: vec2i, m: vec3f, z: f32) -> vec3f {
  let a = soft(q + o, z); let b = soft(q - o, z);
  let da = select(vec3f(0.0), a - m, dot(a, a) > 0.0); let db = select(vec3f(0.0), m - b, dot(b, b) > 0.0);
  if (dot(da, da) == 0.0) { return db; } if (dot(db, db) == 0.0) { return da; }
  return select(db, da, dot(da, da) < dot(db, db));
}
fn pal(l: f32) -> vec3f { var p = array<vec3f, 6>(${LEVELS.map(lin).join(',')}); let x = clamp(l, 0.0, 5.0); let i = min(i32(x), 4); return mix(p[i], p[i + 1], x - f32(i)); }
fn ray(q: vec2i) -> vec3f { let n = (vec2f(q) + 0.5) / u.res.xy * 2.0 - 1.0; return u.fwd.xyz + u.right.xyz * n.x * u.right.w * u.up.w - u.up.xyz * n.y * u.right.w; }
fn at(q: vec2i) -> vec3f { return ray(q) * zOf(dep(q)); }
fn side(q: vec2i, o: vec2i, c: vec3f) -> vec3f {
  let a = at(q + o) - c; let b = c - at(q - o);
  return select(b, a, dep(q - o) <= 0.0 || (dep(q + o) > 0.0 && dot(a, a) < dot(b, b)));
}
fn occ(q: vec2i, c: vec3f, n: vec3f, z: f32) -> f32 {
  let r = u.res.y * 0.04; let wr = r / u.res.y * 2.0 * u.right.w * z;
  let a0 = fract(52.9829189 * fract(dot(vec2f(q) + u.fwd.w * 5.588, vec2f(0.06711056, 0.00583715)))) * 6.2832;
  var o = 0.0;
  for (var i = 0; i < 8; i++) {
    let t = (f32(i) + 0.5) / 8.0; let a = a0 + f32(i) * 2.39996;
    let s = q + vec2i(vec2f(cos(a), sin(a)) * (r * t * t + 1.5));
    if (dep(s) > 0.0) { let v = at(s) - c; let l = length(v); o += max(dot(n, v / max(l, 1e-6)) - 0.12, 0.0) * (1.0 - smoothstep(wr * 0.6, wr * 1.6, l)); }
  }
  return saturate(1.0 - o / 8.0 * 2.2);
}
fn ring(p: vec2f) -> f32 {
  for (var l = 0; l < i32(u.key.w); l++) { let R = u.rings[l]; let e = abs(p - R.xy); if (max(e.x, e.y) <= R.z * u.eye.w) { return f32(l); } }
  return u.key.w - 1.0;
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy); var d = dep(q); let wd = wet(q);
  var flow = abs(d - wd) > d * 1e-4;
  if (d <= 0.0) {
    var k = 0;
    for (var i = 0; i < 9; i++) { let e = dep(q + vec2i(i % 3 - 1, i / 3 - 1) * 2); if (e > 0.0) { k++; d = max(d, e); } }
    if (k < 4) { return vec4f(sky(p.y / u.res.y), 60000.0); }
    flow = true;
  }
  let z = zOf(d); let c = ray(q) * z; let V = -normalize(c);
  var n: vec3f;
  if (flow || abs(dep(q + vec2i(3, 0)) - wet(q + vec2i(3, 0))) > 0.0 || abs(dep(q - vec2i(3, 0)) - wet(q - vec2i(3, 0))) > 0.0) {
    flow = true;
    let m = soft(q, z);
    n = normalize(cross(softSide(q, vec2i(0, 5), m, z), softSide(q, vec2i(5, 0), m, z)) + vec3f(0.0, 0.02, 0.0));
  } else { n = normalize(cross(side(q, vec2i(0, 1), c), side(q, vec2i(1, 0), c)) + V * 1e-6); }
  if (dot(n, V) < 0.0) { n = -n; }
  if (flow) { n = normalize(n + V * max(0.25 - dot(n, V), 0.0) + vec3f(0.0, 0.15, 0.0)); }
  var col = ${lin(OTHER)} * 0.7;
  let gd = textureLoad(gD, q, 0);
  if (gd > 0.0 && abs(gd - d) <= gd * 1e-4) {
    let g = textureLoad(g0, q, 0); let w = textureLoad(g1, q, 0).xy;
    n = normalize(g.xyz + vec3f(0.0, 1e-6, 0.0));
    if (dot(n, V) < -0.3) { n = -n; }
    if (w.x == -7654321.0) { col = pal(w.y * 1.2); }
    else if (g.w >= 256.0 && g.w < 512.0) {
      let hb = (bitcast<u32>(w.y) >> 10u) & 63u;
      let L = i32(hb & 7u); col = pal(select(f32(i32(hb >> 3u) - L) * 1.5, 3.0, L == 0 || hb == 63u));
    }
  } else if (u.key.w > 0.0 && d > textureLoad(oD, q, 0)) {
    col = pal(ring(u.eye.xz + c.xz) * 0.8);
  }
  let k = saturate(dot(n, u.key.xyz) * 0.8 + 0.2);
  let l = (0.16 + 0.22 * (0.5 + 0.5 * n.y) + 0.85 * k * k + 0.18 * saturate(dot(n, V))) * mix(0.3, 1.0, select(occ(q, c, n, z), 0.9, flow));
  return vec4f(mix(srgb(col * l), sky(p.y / u.res.y), smoothstep(600.0, 6000.0, z) * 0.6), min(z, 60000.0));
}`;

const SHADERS = {
  lod: LOD,
  albedo: plain('srgb(c * u.k.x)', 'sky(p.y / u.res.y)'),
  lighting: plain('film(mix(vec3f(lum(c)), c, 0.35) * u.k.x)', 'sky(p.y / u.res.y)'),
};
const GAIN = { lod: 1, albedo: 2.0, lighting: 2.2 };

const ACC =
  FULL +
  `
struct U { res: vec4f, j: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var hist: texture_2d<f32>;
@group(0) @binding(3) var mv: texture_2d<f32>;
@group(0) @binding(4) var sm: sampler;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv = p.xy / u.res.zw; let sp = uv * u.res.xy + u.j.xy; let b = vec2i(floor(sp)); let mx = vec2i(u.res.xy) - 1;
  var acc = vec3f(0.0); var ws = 0.0; var wide = vec3f(0.0); var ww = 0.0; var lo = vec3f(9.0); var hi = vec3f(-9.0); var zn = 1e9; var zq = clamp(b, vec2i(0), mx); var conf = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = b + vec2i(x, y); let q = clamp(o, vec2i(0), mx); let s = textureLoad(src, q, 0); let d = vec2f(o) + 0.5 - sp; let d2 = dot(d, d);
    let w = exp(-4.0 * d2); let w2 = exp(-2.0 * d2); acc += s.rgb * w; ws += w; wide += s.rgb * w2; ww += w2; conf = max(conf, w);
    lo = min(lo, s.rgb); hi = max(hi, s.rgb); if (s.a < zn) { zn = s.a; zq = q; } } }
  wide /= ww; let cur = mix(wide, acc / max(ws, 1e-5), saturate(conf * 3.0));
  let h = uv + textureLoad(mv, zq, 0).xy;
  if (u.j.z <= 0.0 || any(h < vec2f(0.0)) || any(h > vec2f(1.0))) { return vec4f(wide, 1.0); }
  let o = clamp(textureSampleLevel(hist, sm, h, 0.0).rgb, lo, hi);
  return vec4f(mix(o, cur, clamp(u.j.z * conf * 1.3, 0.0, 0.8)), 1.0);
}`;
const SHOW =
  FULL +
  `@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return vec4f(textureLoad(src, vec2i(p.xy), 0).rgb, 1.0); }`;

const GRAY = '0.07';
const sub = (code, re, to) => {
  if (code == null) return null;
  const m = re.exec(code);
  return m ? code.slice(0, m.index) + to(...m) + code.slice(m.index + m[0].length) : null;
};
const put = (t) => () => t;
const all = (code, list) => list.reduce((c, [re, to]) => sub(c, re, typeof to === 'string' ? put(to) : to), code);

const COL = /var\s+col\s*=\s*\(\s*ind\s*\+\s*dir\s*\+\s*dyn\s*\+\s*glazeC\s*\)\s*\*\s*([^;]+?)\s*\+\s*M\.emi\s*;/;
const KD = /let\s+kd\s*=\s*((?:M\.)?alb)\b([^;]*);/;
const OUT = /o\.c\s*=\s*vec4f\(\s*col\s*,\s*1\.0\s*\)\s*;\s*o\.w\s*=\s*vec4f\(\s*wgt\s*,\s*rr\s*\)\s*;/;
const isLand = (c) => /var\s+M\s*=\s*material\(/.test(c) && COL.test(c);
function land(c, id) {
  const m = KD.exec(c);
  if (!m) return null;
  const A = m[1],
    lit = id === 'lighting';
  const pre = lit ? `M.alb = vec3f(${GRAY}); M.metal = 0.0; ${A === 'alb' ? `alb = vec3f(${GRAY});` : ''}` : '';
  const out = lit ? `(ind + dir + dyn + glazeC * 0.5) * vmX * ${A === 'alb' ? '1.4' : '1.0'}` : A;
  return all(c, [
    [KD, `${pre} let kd = ${A}${m[2]};`],
    [COL, (s, x) => `let vmX = ${x}; ${s}`],
    [OUT, `o.c = vec4f(max(${out}, vec3f(0.0)), 1.0); o.w = vec4f(0.0, 0.0, 0.0, 1.0);`],
  ]);
}

const CRAG = /let\s+alb\s*=\s*(o\.alb[^;]*);/;
const CRAG_OUT = /r\.color\s*=\s*vec4f\(\s*c\s*,\s*[^;]*?\)\s*;/;
const isCrag = (c) => CRAG.test(c) && CRAG_OUT.test(c);
function crag(c, id) {
  if (id === 'albedo') return sub(c, CRAG_OUT, put('r.color = vec4f(alb, 1.0);'));
  const r = all(c, [
    [CRAG, `o.alb = vec3f(${GRAY}); let alb = o.alb;`],
    [/if\s*\(\s*stk\s*\)\s*\{\s*c\s*=/, (s) => 'let vmC = c; ' + s],
    [CRAG_OUT, 'r.color = vec4f(vmC, 1.0);'],
  ]);
  return r || sub(c, CRAG, put(`o.alb = vec3f(${GRAY}); let alb = o.alb;`));
}

const WB = /var\s+wb\s*=\s*(\([^;]*?\))\s*\*\s*Ein\b([^;+]*?)(?:\+\s*([^;]*))?;/;
const WCOL = /var\s+col\s*=\s*(water|mix\(\s*water\s*,\s*fcol\s*,\s*([^;]*)\))\s*;/;
const WOUT = /o\.(color|c)\s*=\s*vec4f\(\s*col(\s*\*\s*alpha)?\s*,\s*([^;]*?)\)\s*;/;
const FOAM = /(fn\s+(?:aeroLight|fLight)\s*\([^)]*\)\s*->\s*vec3f\s*\{[\s\S]*?let\s+alb\s*=\s*)(vec3f\([^)]*\))\s*;/;
const isWater = (c) => WB.test(c) && WCOL.test(c) && WOUT.test(c);
const gray = (c, k) => sub(c, FOAM, (s, a) => `${a}vec3f(${GRAY} * ${k});`) || c;
function water(c, id) {
  const k = WCOL.exec(c),
    o = WOUT.exec(c);
  if (id === 'lighting')
    return (
      gray(
        all(c, [
          [WB, (s, a, rest) => `${s} let vmE = Ein${rest};`],
          [WCOL, k[2] ? `var col = mix(vmE * ${GRAY} * 1.8, fcol, ${k[2]});` : `var col = vmE * ${GRAY} * 1.8;`],
        ]) || '',
        1.0,
      ) || null
    );
  const fa = k[2]
    ? `(${k[2]})`
    : /mix\(\s*water\s*,\s*fcol\s*,\s*fA\s*\)/.test(c)
      ? 'fA'
      : /var\s+alpha\s*=\s*0\.0/.test(c)
        ? 'alpha'
        : null;
  if (!fa) return null;
  const foam = (FOAM.exec(c) || [])[2] || 'vec3f(0.8)';
  return all(c, [
    [WB, (s, a) => `${s} let vmA = ${a};`],
    [WOUT, `o.${o[1]} = vec4f(mix(vmA, ${foam} * 0.45, saturate(${fa}))${o[2] ? ' * alpha' : ''}, ${o[3]});`],
  ]);
}

const SURGE = /let\s+col\s*=\s*mix\(\s*green\s*,\s*(foamKnee\(\s*white\s*,\s*z\s*\))\s*,\s*foamK\s*\)\s*;/;
const FILM = /return\s+vec4f\(\s*col\s*\*\s*a\s*\+\s*sheen\s*\*[^;]*;/;
const FADE = /L\.rgb\s*\*\s*tone9/;
const DROP = /^(lsWet|runoff|fxRollerResolve)/;

function edit(c, id) {
  const lit = id === 'lighting';
  if (isLand(c)) {
    const o = land(c, id);
    if (!o) throw new Error('shading not recognised');
    return o;
  }
  if (isCrag(c)) return crag(c, id);
  if (isWater(c)) return water(c, id);
  if (SURGE.test(c))
    return lit
      ? gray(
          sub(c, SURGE, (s, f) => `let col = mix(white * 1.5, ${f}, foamK);`),
          1.0,
        )
      : sub(c, SURGE, put('let col = mix(vec3f(0.04, 0.06, 0.065), vec3f(0.36), foamK);'));
  if (FILM.test(c))
    return sub(c, FILM, put(lit ? 'return vec4f(col * a * 0.09, a);' : 'return vec4f(vec3f(0.36) * a, a);'));
  return sub(c, FADE, put('L.rgb'));
}

const states = new WeakMap();
function state(ctx) {
  let S = states.get(ctx);
  if (S) return S;
  S = { ok: false, pipes: {}, ctx };
  states.set(ctx, S);
  try {
    const E = ctx.ctrl?.engine,
      T = E?.targets,
      F = E?.frame?.views;
    if (!T || !F || !Array.isArray(E.modules) || !E.views || !E.device || !E.canvasFormat) return S;
    if (T.color?.format !== 'rgba16float' || T.depth?.format !== 'depth32float' || T.velocity?.format !== 'rg16float')
      return S;
    if (!['camPos', 'camFwd', 'camRight', 'camUp', 'jitter', 'params', 'keyDir'].every((k) => F[k]?.length === 4))
      return S;
    const vol = E.modules.find((m) => idOf(m) === 'volume' && typeof m.drawVolume === 'function');
    if (!vol) return S;
    Object.assign(S, { ok: true, E, vol, g: ctx.gpu(E.device) });
    const st = E.services?.station,
      sf = st?.surface;
    S.sf = sf;
    const recs = ctx.pipes().filter((r) => !r.compute && r.fs);
    const src =
      (typeof sf?.speed?.dev?.src === 'function' && sf.speed.dev.src()) || recs.find((r) => isLand(r.fs))?.fs || '';
    S.land = src;
    S.sea = recs.find((r) => isWater(r.fs) && /rings/.test(r.fs))?.fs || '';
    S.crag = recs.find((r) => isCrag(r.fs))?.fs || '';
    const L = E.services?.lod,
      C = E.services?.crownlod,
      G = sf?.targets?.();
    if (
      T.depth.usage & 1 &&
      L &&
      typeof L.debug === 'number' &&
      G?.g?.length >= 2 &&
      G.dep &&
      G.all?.[1]?.format === 'rg32float' &&
      /-7654321/.test(src)
    ) {
      const crown =
        !C ||
        (typeof C.pre === 'function' &&
          st.look &&
          'clodDbgG' in st.look &&
          recs.some((r) => loose('(hb << 10u)').test(r.fs) && loose('63u, (id >> 24u) != 0u').test(r.fs)));
      if (crown) Object.assign(S, { L, C, look: st.look });
    }
    const sea = E.services?.sea?.module,
      half = /\(\s*R\.z\s*\*\s*([\d.]+)\s*\)\s*-\s*[\d.]+\)/.exec(S.sea);
    if (sea?.u?.length >= 64 && typeof sea.u.subarray === 'function' && half) {
      S.ocean = sea;
      S.half = +half[1];
    }
  } catch {
    S.ok = false;
  }
  return S;
}

function build(S, id) {
  const g = S.g,
    N = g.N.GPUDevice;
  const pipe = async (code, format, sig) => {
    const m = g.mod(code);
    const L = N.createBindGroupLayout.call(g.dev, {
      entries: [...sig].map((k, binding) => ({
        binding,
        visibility: 2,
        ...(k === 'u'
          ? { buffer: {} }
          : k === 's'
            ? { sampler: {} }
            : { texture: { sampleType: k === 'd' ? 'depth' : k === 'n' ? 'unfilterable-float' : 'float' } }),
      })),
    });
    const p = await N.createRenderPipelineAsync.call(g.dev, {
      layout: N.createPipelineLayout.call(g.dev, { bindGroupLayouts: [L] }),
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: 'fs', targets: [{ format }] },
    });
    p.L = L;
    return p;
  };
  S.base ||= (async () => {
    [S.acc, S.show] = await Promise.all([pipe(ACC, 'rgba16float', 'uttts'), pipe(SHOW, S.E.canvasFormat, 't')]);
    S.u = g.buf(112 + 256, 0x48);
    S.U = new Float32Array(28 + 64);
    S.a = g.buf(32, 0x48);
    S.A = new Float32Array(8);
    S.sm = N.createSampler.call(g.dev, { magFilter: 'linear', minFilter: 'linear' });
  })();
  return (S.pipes[id] ||= Promise.all([
    pipe(SHADERS[id], 'rgba16float', id === 'lod' ? 'utdtnddd' : 'utd'),
    S.base,
  ]).then(([p]) => p));
}

function drop(S) {
  if (S.T) for (const x of S.T.all) S.g.N.GPUTexture.destroy.call(x.t);
  S.T = null;
}
function targets(S) {
  const { E, g } = S;
  if (S.T && S.T.src0 === E.targets.color) return S.T;
  drop(S);
  const all = [],
    mk = (w, h, format = 'rgba16float', usage = 20) => {
      const t = g.N.GPUDevice.createTexture.call(g.dev, { size: [w, h], format, usage });
      const x = { t, v: g.view(t) };
      all.push(x);
      return x;
    };
  const w = E.width,
    h = E.height,
    ow = E.outW,
    oh = E.outH;
  S.T = { src0: E.targets.color, all, w, h, ow, oh, src: mk(w, h), hist: [mk(ow, oh), mk(ow, oh)], k: 0, n: 0 };
  if (S.id === 'lod') {
    S.T.od = mk(w, h, 'depth32float', 6);
    S.T.wd = mk(w, h, 'depth32float', 6);
  }
  return S.T;
}
function run(S, enc, p, view, res) {
  const g = S.g,
    R = g.N.GPURenderPassEncoder;
  const grp = g.group(
    p.L,
    res.map((resource, binding) => ({ binding, resource })),
  );
  const e = g.N.GPUCommandEncoder.beginRenderPass.call(enc, {
    colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }],
  });
  R.setPipeline.call(e, p);
  R.setBindGroup.call(e, 0, grp);
  R.draw.call(e, 3);
  R.end.call(e);
}

function grab(S, enc, fr) {
  const { E, g, id } = S,
    T = targets(S),
    F = fr.frame.views,
    U = S.U;
  const ex = E.post?.expoNow > 0 ? E.post.expoNow : E.post?.settings?.manualExposure || 2;
  U.set([T.w, T.h, T.ow, T.oh, GAIN[id] * (id === 'albedo' ? 1 : ex), 0, F.params[2], 0], 0);
  const res = [{ buffer: S.u }, E.views.color, E.views.depth];
  if (id === 'lod') {
    const G = S.sf.targets();
    const n = S.ocean?.pick ? Math.min(S.ocean.pick.length, 15) : 0;
    const K = F.keyDir,
      R = F.camRight,
      W = F.camFwd,
      s = K[0] * R[0] + K[2] * R[2] < 0 ? -1 : 1;
    const k = [R[0] * 0.7 * s - W[0] * 0.35, 0.75, R[2] * 0.7 * s - W[2] * 0.35],
      l = Math.hypot(...k);
    U.set(
      [
        F.camPos[0],
        F.camPos[1],
        F.camPos[2],
        S.half || 64,
        ...F.camRight,
        ...F.camUp,
        W[0],
        W[1],
        W[2],
        (fr.index || 0) % 32,
        k[0] / l,
        k[1] / l,
        k[2] / l,
        n,
      ],
      8,
    );
    if (n) U.set(S.ocean.u.subarray(0, n * 4), 28);
    res.push(G.g[0], G.g[1], G.dep, T.od.v, T.wd.v);
  }
  g.write(S.u, 0, U);
  run(S, enc, S.pipe, T.src.v, res);
  if (!fr.historyValid) T.n = 0;
  S.A.set([
    T.w,
    T.h,
    T.ow,
    T.oh,
    F.jitter[0] * 0.5 * T.w,
    -F.jitter[1] * 0.5 * T.h,
    T.n ? Math.max(0.12, 1 / (T.n + 1)) : 0,
    0,
  ]);
  g.write(S.a, 0, S.A);
  const a = T.hist[T.k],
    b = T.hist[T.k ^ 1];
  T.k ^= 1;
  T.n++;
  run(S, enc, S.acc, a.v, [{ buffer: S.a }, T.src.v, b.v, E.views.velocity, S.sm]);
  S.out = a.v;
}

function hook(S, obj, key, make) {
  const own = Object.hasOwn(obj, key),
    was = obj[key];
  obj[key] = make(was);
  S.undo.push(() => {
    if (own) obj[key] = was;
    else delete obj[key];
  });
}

function mode(id, more = {}) {
  const m = {
    id,
    base: 'normal',
    ...more,
    async available(ctx) {
      const S = state(ctx);
      if (!S.ok) return false;
      if (id === 'lod') {
        if (!S.L) return false;
      } else if (!S.land || !S.sea || !S.crag || !land(S.land, id) || !water(S.sea, id) || !crag(S.crag, id))
        return false;
      await build(S, id);
      return true;
    },
    async enter(ctx) {
      const S = state(ctx);
      S.undo = [];
      S.err = null;
      S.out = null;
      S.id = id;
      S.pipe = await build(S, id);
      hook(
        S,
        S.vol,
        'drawVolume',
        (f) =>
          function (enc, fr, ...a) {
            if (!S.err && fr === S.E.currentFrame)
              try {
                grab(S, enc, fr);
              } catch (e) {
                S.err = e;
              }
            return f.call(this, enc, fr, ...a);
          },
      );
      if (id === 'lod') {
        const was = S.L.debug;
        S.L.debug = 1;
        S.undo.push(() => {
          S.L.debug = was;
        });
        if (S.C)
          hook(
            S,
            S.C,
            'pre',
            (f) =>
              function (...a) {
                const r = f.apply(this, a);
                S.look.clodDbgG = 0;
                return r;
              },
          );
      }
    },
    leave(ctx) {
      const S = state(ctx);
      for (const f of (S.undo || []).reverse()) f();
      S.undo = [];
      S.out = null;
      drop(S);
    },
    overlay(ctx, t) {
      const S = state(ctx);
      if (S.err) throw S.err;
      if (!S.out) throw new Error('nothing drawn');
      run(S, t.encoder, S.show, t.view, [S.out]);
    },
  };
  if (id === 'lod') {
    m.afterPass = (p, enc, ctx) => {
      if (p.label !== 'opaque' && p.label !== 'water') return;
      const S = state(ctx),
        T = targets(S),
        copy = (x) =>
          S.g.N.GPUCommandEncoder.copyTextureToTexture.call(enc, { texture: S.E.targets.depth }, { texture: x.t }, [
            T.w,
            T.h,
          ]);
      if (p.label === 'opaque') copy(T.od);
      copy(T.wd);
    };
  } else {
    const seen = new Map();
    m.swap = (code, rec, stage) => {
      if (stage === 'compute' || code !== rec.fs) return null;
      if (!seen.has(code)) seen.set(code, edit(code, id));
      return seen.get(code);
    };
    m.skip = (d) => !!d.pipe && DROP.test(d.pipe.label);
  }
  return m;
}

export default {
  geometry: {
    off: ['overdraw'],
    cutout(r) {
      if (r.tr?.fragDepth || /seamHostCut/.test(r.fs)) return false;
    },
    pass(p) {
      if (p.colors.length === 5 && p.colors[1] === 'rg32float') return true;
      return !!p.depthTex && p.depthTex.label === 'depth' && !p.readOnly;
    },
  },
  reset(ctx) {
    const S = state(ctx);
    try {
      S.sf?.speed?.cache?.drop?.();
    } catch {}
    if (typeof ctx.ctrl.resetHistory === 'function') ctx.ctrl.resetHistory();
  },
  modes: [
    mode('lod', { about: 'How finely the rock, the lighthouse and the sea grid are drawn' }),
    mode('albedo', { about: 'The color of rock, stone, water and foam before any light' }),
    mode('lighting'),
  ],
};
