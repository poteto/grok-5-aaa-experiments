const RAMP = ['#e8452c', '#f59a23', '#e8d53a', '#5cc46a', '#2f9fd8', '#5b5bd6'];
let R = null,
  WD = null,
  W = null,
  CTX = null;

const fnOk = (o, k) => !!o && typeof o[k] === 'function';
const stage = (k) => (R && R.stages && fnOk(R.stages[k], 'encode') ? R.stages[k] : null);

let undo = null;
function put(o, k, v) {
  if (!o) return;
  const had = Object.prototype.hasOwnProperty.call(o, k),
    was = o[k];
  o[k] = v;
  undo.push(() => {
    if (had) o[k] = was;
    else delete o[k];
  });
}
const FX = /^(fx|snowair|plume|rfx|pwair|rspeed|eventsAir|pwcakeAir)$/;
const isFx = (m) => m.fx || FX.test(m.name || '');
function mute(m, keys) {
  for (const k of keys) if (typeof m[k] === 'function') put(m, k, undefined);
}

function hold({ ao = true, late = 'keep' } = {}) {
  drop();
  undo = [];
  const T = WD.tunables || {};
  for (const k of ['spstill', 'spcards', 'spcrust']) if (T[k] && 'on' in T[k]) put(T[k], 'on', 0);
  if (R.settings && 'jitter' in R.settings) put(R.settings, 'jitter', false);
  for (const m of R.modules) {
    if (isFx(m)) mute(m, ['encodeTransparent', 'drawTransparent', 'drawTransparentDepth']);
    else if (late === 'none') mute(m, ['encodeTransparent', 'drawTransparent', 'drawTransparentDepth']);
    else if (late === 'depth') mute(m, ['encodeTransparent', 'drawTransparent']);
  }
  if (stage('volumetric')) put(stage('volumetric'), 'encode', () => {});
  if (!ao && stage('ao')) put(stage('ao'), 'encode', () => {});
  if (stage('post')) put(stage('post'), 'encode', () => {});
}
function drop() {
  if (!undo) return;
  const u = undo;
  undo = null;
  for (let i = u.length - 1; i >= 0; i--)
    try {
      u[i]();
    } catch {}
}
function reset() {
  if (R && fnOk(R, 'resetHistory')) R.resetHistory();
}
async function plain(on) {
  const b = WD.spboot;
  if (fnOk(b, 'leanUse')) await b.leanUse(on);
}

function edit(code, name, fn) {
  const m = W.parse(code),
    f = m.fns.get(name);
  if (!f) return null;
  const b = fn(W.bodyOf(m, f), f);
  return b == null ? null : m.code.slice(0, f.body[0] + 1) + '\n' + b + '\n' + m.code.slice(f.body[1]);
}
const reaches = (code, st, e, n) => {
  if (!code || !code.includes(n)) return false;
  const m = W.parse(code),
    f = W.entry(m, st, e);
  return !!f && W.reach(m, f).fns.has(n);
};
function wrapOut(code, e, body) {
  const m = W.parse(code),
    f = W.entry(m, 'fragment', e);
  if (!f || !f.ret) return null;
  const outs = W.flat(m, f.ret, 'vo'),
    c = outs.find((o) => o.loc === '0');
  if (!c || !/^vec4(f|<f32>)$/.test(c.type.replace(/\s/g, ''))) return null;
  const decl = f.params.map((p, i) => `${p.attrs} va${i}: ${p.type}`.trim()).join(', ');
  const args = f.params.map((p, i) => 'va' + i).join(', ');
  return `${W.unwrap(m, f, 'vmWas')}\n@fragment fn ${f.name}(${decl}) -> ${f.retText} { var vo = vmWas(${args}); ${body(c.path)} return vo; }\n`;
}

const FULL = `@vertex fn vmVs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }`;
const IN = `@group(1) @binding(0) var vmZ: texture_depth_2d;
@group(1) @binding(1) var vmNt: texture_2d<f32>;
fn vmD(q: vec2i) -> f32 { return textureLoad(vmZ, clamp(q, vec2i(0), vec2i(frame.resolution.xy) - 1), 0); }
fn vmP(q: vec2i, d: f32) -> vec3f { return worldFromDepth((vec2f(q) + 0.5) * frame.resolution.zw, d); }
fn vmCls(w: f32) -> f32 { return select(w, w - 8.0, w > 7.5); }
fn vmSide(q: vec2i, s: vec2i, d: f32, c: vec3f) -> vec3f {
  let a = vmD(q + s); let b = vmD(q - s);
  let ea = select(1e30, abs(2.0 * a - vmD(q + 2 * s) - d), a > 0.0);
  let eb = select(1e30, abs(2.0 * b - vmD(q - 2 * s) - d), b > 0.0);
  if (ea > 1e29 && eb > 1e29) { return vec3f(0.0); }
  if (ea <= eb) { return vmP(q + s, a) - c; }
  return c - vmP(q - s, b);
}
fn vmGeo(q: vec2i, d: f32, c: vec3f, v: vec3f) -> vec3f {
  var n = cross(vmSide(q, vec2i(1, 0), d, c), vmSide(q, vec2i(0, -1), d, c));
  let l = length(n);
  if (!(l > 0.0)) { return v; }
  n /= l;
  return select(n, -n, dot(n, v) < 0.0);
}
fn vmFace(n: vec3f, v: vec3f, g: vec3f, cls: f32) -> vec3f {
  let thin = (cls > 0.3 && cls < 0.75) || (cls > 1.5 && cls < 2.5);
  var o = n;
  if (dot(o, v) < 0.0) {
    if (thin || dot(o, g) < -0.3) { o = -o; }
    else { o = normalize(o - v * (dot(o, v) - 0.02)); }
  }
  return o;
}
fn vmWide(q: vec2i, n: vec3f, cls: f32, t: f32) -> vec3f {
  let k = max(2.0, frame.resolution.y * 0.012);
  var acc = n;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 2.39996;
    let s = clamp(q + vec2i(vec2f(cos(a), sin(a)) * k * (0.4 + 0.1 * f32(i))), vec2i(0), vec2i(frame.resolution.xy) - 1);
    let e = textureLoad(vmNt, s, 0);
    let d = vmD(s);
    if (d > 0.0 && abs(vmCls(e.w) - cls) < 0.05 && abs(linearDepth(d) - t) < t * 0.05) { acc += octDecode(e.xy); }
  }
  return normalize(acc + n * 0.01);
}
`;
const passes = new Map();
let kit = null;
function kitOf() {
  if (kit) return kit;
  const g = CTX.gpu(),
    D = g.N.GPUDevice;
  const lay = D.createBindGroupLayout.call(g.dev, {
    entries: [
      { binding: 0, visibility: 2, texture: { sampleType: 'depth' } },
      { binding: 1, visibility: 2, texture: { sampleType: 'float' } },
    ],
  });
  const pl = D.createPipelineLayout.call(g.dev, { bindGroupLayouts: [R.frameLayout, lay] });
  return (kit = { g, lay, pl, grp: null, of: null });
}
async function build(id, code, fmt = 'rgba16float') {
  if (passes.has(id)) return passes.get(id);
  const K = kitOf(),
    g = K.g;
  const src = W.prune(`${R.commonWGSL}\n${FULL}\n${IN}\n${code}`, ['vmVs', 'vmFs']);
  const mod = g.mod(src);
  try {
    const p = await g.N.GPUDevice.createRenderPipelineAsync.call(g.dev, {
      layout: K.pl,
      vertex: { module: mod, entryPoint: 'vmVs' },
      fragment: { module: mod, entryPoint: 'vmFs', targets: [{ format: fmt }] },
    });
    passes.set(id, p);
    return p;
  } catch (e) {
    const i = (await mod.getCompilationInfo()).messages.find((x) => x.type === 'error');
    throw new Error(i ? `${i.message} @ ${src.split('\n')[i.lineNum - 1]}` : e.message);
  }
}
function run(enc, id, view) {
  const K = kitOf(),
    g = K.g,
    P = g.N.GPURenderPassEncoder;
  if (K.of !== R.views.depth) {
    K.of = R.views.depth;
    K.grp = g.group(K.lay, [
      { binding: 0, resource: R.views.depth },
      { binding: 1, resource: R.views.normal },
    ]);
  }
  const p = g.N.GPUCommandEncoder.beginRenderPass.call(enc, {
    colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
  });
  P.setPipeline.call(p, passes.get(id));
  P.setBindGroup.call(p, 0, R.frameBG);
  P.setBindGroup.call(p, 1, K.grp);
  P.draw.call(p, 3);
  P.end.call(p);
}
let own = null,
  failed = null;
function ownTex() {
  const g = CTX.gpu();
  if (!own || own.t.width !== R.width || own.t.height !== R.height) {
    freeTex();
    const t = g.N.GPUDevice.createTexture.call(g.dev, {
      size: [R.width, R.height],
      format: 'rgba16float',
      usage: 0x14,
    });
    own = { t, v: g.view(t) };
  }
  return own;
}
function freeTex() {
  if (own) CTX.gpu().N.GPUTexture.destroy.call(own.t);
  own = null;
}
const safe = (fn) =>
  function () {
    try {
      return fn.apply(this, arguments);
    } catch (e) {
      failed = e;
    }
  };
const check = () => {
  if (failed) {
    const e = failed;
    failed = null;
    throw e;
  }
};

const has = (...n) =>
  typeof R.commonWGSL === 'string' && n.every((x) => new RegExp(`\\bfn\\s+${x}\\s*\\(`).test(R.commonWGSL));
const base = () =>
  !!R &&
  !!R.frameLayout &&
  !!R.frameBG &&
  !!R.views &&
  !!R.views.depth &&
  !!R.views.normal &&
  !!stage('post') &&
  has('worldFromDepth', 'octDecode', 'linearDepth');

const BACK = 'mix(vec3f(0.105, 0.11, 0.12), vec3f(0.06, 0.062, 0.068), uv.y)';

const FORM = `
fn vmKey() -> vec3f {
  let rt = vec3f(frame.view[0].x, 0.0, frame.view[2].x);
  let bk = vec3f(frame.view[0].z, 0.0, frame.view[2].z);
  return normalize(normalize(rt + vec3f(1e-5, 0.0, 0.0)) * -0.8 + vec3f(0.0, 0.7, 0.0) + normalize(bk + vec3f(0.0, 0.0, 1e-5)) * 0.55);
}
fn vmOcc(q: vec2i, c: vec3f, n: vec3f, t: f32) -> f32 {
  let r = frame.resolution.y * 0.06;
  let wr = r * frame.resolution.w * 2.0 / frame.proj[1][1] * t;
  let a0 = ign(vec2f(q)) * 6.2832;
  var o = 0.0;
  for (var i = 0; i < 12; i++) {
    let u = (f32(i) + 0.5) / 12.0;
    let a = a0 + f32(i) * 2.39996;
    let s = q + vec2i(vec2f(cos(a), sin(a)) * (r * u * u + 1.5));
    let d = vmD(s);
    if (d > 0.0) {
      let e = vmP(s, d) - c;
      let l = length(e);
      o += max(dot(n, e / max(l, 1e-9)) - 0.12, 0.0) * (1.0 - smoothstep(wr * 0.5, wr * 1.5, l));
    }
  }
  return clamp(1.0 - o / 12.0 * 2.8, 0.0, 1.0);
}
fn vmCast(c: vec3f, n: vec3f, L: vec3f, t: f32, q: vec2i) -> f32 {
  let w = t * 2.0 * frame.resolution.w / frame.proj[1][1];
  let len = w * frame.resolution.y * 0.1;
  let o = c + n * w * 2.0;
  let j = ign(vec2f(q) + 17.0);
  var s = 1.0;
  for (var i = 0; i < 10; i++) {
    let u = (f32(i) + j) / 10.0;
    let k = frame.viewProj * vec4f(o + L * (len * u * u + w * 2.0), 1.0);
    let uv = k.xy / k.w * vec2f(0.5, -0.5) + 0.5;
    if (any(uv < vec2f(0.0)) || any(uv >= vec2f(1.0))) { break; }
    let d = vmD(vec2i(uv * frame.resolution.xy));
    let dz = k.w - linearDepth(d);
    if (d > 0.0 && dz > w * 1.5 && dz < len * 0.5) { s = min(s, u * u); }
  }
  return s;
}
@fragment fn vmFs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let q = vec2i(fc.xy); let d = vmD(q);
  if (d <= 0.0) { return vec4f(0.0); }
  let c = vmP(q, d); let v = normalize(frame.camPos.xyz - c);
  let e = textureLoad(vmNt, q, 0);
  let cls = vmCls(e.w); let t = linearDepth(d);
  let g = vmGeo(q, d, c, v);
  var n = vmFace(octDecode(e.xy), v, g, cls);
  let fur = cls > 1.5 && cls < 2.5; let thin = cls > 0.3 && cls < 0.75;
  var w = n;
  if (fur || thin) { w = vmFace(vmWide(q, n, cls, t), v, g, cls); n = normalize(mix(n, w, select(0.4, 0.75, fur))); }
  let L = vmKey();
  let ao = vmOcc(q, c, w, t);
  let sh = select(vmCast(c, w, L, t, q), 1.0, fur || thin);
  let k = saturate(dot(n, L) * 0.9 + 0.1);
  return vec4f(k, ao, sh, select(1.0 + 0.99 * (0.5 + 0.5 * n.y), 3.0 + 0.99 * (0.5 + 0.5 * n.y), fur));
}`;
const FSHOW = (i) => `
fn fAt(q: vec2i, c: vec4f, z: f32) -> vec2f {
  var acc = c.yz; var ws = 1.0;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 0.7854;
    let s = q + vec2i(round(vec2f(cos(a), sin(a)) * (2.0 + f32(i & 1) * 2.0)));
    let e = L${i}(s);
    let w = step(0.5, e.w) * exp(-abs(L1(s).x / z - 1.0) * 60.0);
    acc += e.yz * w; ws += w;
  }
  return acc / ws;
}`;

const NORMALS = `@fragment fn vmFs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let q = vec2i(fc.xy); let d = vmD(q);
  if (d <= 0.0) { return vec4f(0.0); }
  let c = vmP(q, d); let v = normalize(frame.camPos.xyz - c);
  let e = textureLoad(vmNt, q, 0);
  let n = vmFace(octDecode(e.xy), v, vmGeo(q, d, c, v), vmCls(e.w));
  return vec4f(normalize((frame.view * vec4f(n, 0.0)).xyz) * 0.5 + 0.5, 1.0);
}`;
function screenMode(id, code, more, show) {
  return {
    id,
    ...more,
    available: () => base() && !!stage('ao') && has('ign'),
    async enter() {
      await build(id, code);
      hold({ late: 'none' });
      put(
        stage('ao'),
        'encode',
        safe((enc) => run(enc, id, ownTex().v)),
      );
    },
    leave() {
      drop();
      freeTex();
    },
    after: check,
    show,
  };
}
const normalsMode = () =>
  screenMode('normals', NORMALS, { about: 'Which way each surface faces, with its fine detail' }, () => ({
    inputs: [{ texture: ownTex().t }],
    body: `o = select(${BACK}, c0.rgb, c0.a > 0.5);`,
  }));
const focus = () => {
  const c = R.cur && R.cur.cam;
  if (!c) return 10;
  return (
    c.filmFocus ||
    c.focusDist ||
    Math.hypot(c.position[0] - c.target[0], c.position[1] - c.target[1], c.position[2] - c.target[2]) ||
    10
  );
};
const clayMode = () =>
  screenMode('clay', FORM, {}, () => ({
    inputs: [{ texture: ownTex().t }, { texture: R.depth }],
    pre: FSHOW(0),
    params: [R.settings.near || 0.05, focus()],
    body: `o = mix(vec3f(0.17, 0.175, 0.185), vec3f(0.085, 0.087, 0.092), uv.y);
  if (c0.w > 0.5 && c1.x > 0.0) {
    let fo = fAt(px, c0, c1.x);
    let up = fract(c0.w);
    let k = pow(c0.x, 1.2) * mix(0.25, 1.0, fo.y);
    let l = mix(vec3f(0.06, 0.055, 0.05), vec3f(0.17, 0.19, 0.23), up) * fo.x * fo.x + vec3f(1.0, 0.95, 0.88) * k * 0.8;
    let away = smoothstep(0.6, 5.0, log2(max(u[1].x / c1.x / u[1].y, 1e-3)));
    o = mix(enc(film(vec3f(0.62, 0.60, 0.57) * l * mix(1.2, 0.7, away))), o, away * 0.25);
  }`,
  }));

const depthMode = () => ({
  id: 'depth',
  available: () => !!R && !!R.depth && !!R.settings && R.settings.near > 0,
  enter() {
    hold({ ao: false, late: 'depth' });
  },
  leave: drop,
  show() {
    const f = Math.max(focus(), 0.5);
    return {
      inputs: [{ texture: R.depth }],
      params: [R.settings.near, f * 0.4, f * 60],
      body: `o = vec3f(0.0);
  if (c0.x > 0.0) {
    let z = u[1].x / c0.x;
    let k = clamp(log(z / u[1].y) / log(u[1].z / u[1].y), 0.0, 1.0);
    o = vec3f(0.06 + 0.92 * (1.0 - k));
  }`,
    };
  },
});

const LIB = [
  'flLight',
  'flSurf',
  'flLandAt',
  'flAmbL',
  'flBounceL',
  'flSkyL',
  'flSunVisCheap',
  'flSunColor',
  'flP',
  'flLum',
];
function lightCode(kind) {
  const opt = (n, a, b) => (has(...n) ? a : b);
  const crown = opt(['flCrownGainL'], 'flCrownGainL(p, l)', 'vec3f(1.0)');
  const alp = opt(
    ['flAlpW', 'flAlpLit', 'flAlpShade', 'flAlpFill'],
    `
    let aw = flAlpW(p);
    if (aw > 0.0) {
      let al = flAlpLit(p, g, n);
      dir = mix(dir, flSunColor() * (al * 0.5 / PI) * A, aw);
      amb = mix(amb, amb * flAlpShade(p, g, 0.0, al) * flAlpFill(al), aw);
    }`,
    '',
  );
  const head = `@fragment fn vmFs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let q = vec2i(fc.xy); let d = vmD(q);
  if (d <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let p = vmP(q, d); let v = normalize(frame.camPos.xyz - p);
  let e = textureLoad(vmNt, q, 0);
  let cls = vmCls(e.w);
  let t = linearDepth(d);
  let g0 = vmGeo(q, d, p, v);
  var n = vmFace(octDecode(e.xy), v, g0, cls);
  let fur = cls > 1.5 && cls < 2.5; let thin = cls > 0.3 && cls < 0.75; let snow = cls > 0.75 && cls < 1.5;
  let l = flLandAt(p.xz);
  let L = frame.sunDir.xyz;
  let A = vec3f(0.5);
  if (fur || thin) { n = vmFace(vmWide(q, n, cls, t), v, g0, cls); }`;
  if (kind === 'bounce')
    return `${head}
  let w = saturate(0.5 + 0.5 * n.y);
  let hid = (1.0 - flSkyL(p, l)) * w;
  var l0 = l; l0.b.z = 0.0;
  let b0 = flBounceL(p, l0);
  let amb = (max(flBounceL(p, l) - b0, vec3f(0.0)) + b0 * 0.05) * ((1.0 - w) + 0.45 * hid) * flP(3).w * A;
  return vec4f(clamp(amb, vec3f(0.0), vec3f(60.0)), 0.98);
}`;
  return `${head}
  let g = select(normalize(mix(n, g0, 0.5)), n, fur || thin || dot(n, g0) < 0.5);
  var dir = vec3f(0.0); var amb = vec3f(0.0);
  if (fur) {
    let vis = flSunVisCheap(p + L * 0.3 + n * 0.12);
    let nl = dot(n, L);
    dir = flSunColor() * A * (saturate((nl + 0.25) / 1.25) * 0.7 / PI) * vis;
    amb = flAmbL(p, n, l) * flP(3).w * A;
  } else if (thin) {
    let vis = flSunVisCheap(p + L * 0.08);
    let side = saturate(dot(n, L) * 0.5 + 0.5);
    dir = flSunColor() * ${crown} * A * (vis * mix(0.2, 1.0, side) * 0.5 / PI);
    amb = flAmbL(p, n, l) * flP(3).w * A;
  } else {
    var s = flSurf(p, n, A); s.ng = g; s.f0 = 0.0; s.rough = 0.9;
    if (snow) { s.snow = 1.0; s.rough = 0.6; }
    let o = flLight(s, fc.xy);
    dir = o.direct; amb = o.ambient;${alp}
  }
  let tot = max(dir + amb, vec3f(0.0));
  var fr = saturate(flLum(amb) / max(flLum(tot), 1e-6));
  if (snow) { fr *= 0.8; }
  return vec4f(min(tot, vec3f(60.0)), 0.02 + 0.96 * fr);
}`;
}
const exposure = () => {
  const s = WD.light && WD.light.state;
  const x = s && (s.exposure || 0) * 2 ** (s.atEv || 0);
  return x > 0 ? x : 1;
};
const OUTC = /var\s+outc\s*=\s*col\.rgb\s*\*\s*kk\s*;/;
const isApply = (r) =>
  !r.compute &&
  r.fs &&
  !r.zfmt &&
  r.targets.length === 1 &&
  r.desc.layout &&
  r.desc.layout !== 'auto' &&
  OUTC.test(r.fs);

function bounceSwap(code, r, st) {
  if (st !== 'fragment' || !isApply(r)) return null;
  const m = W.parse(code),
    f = W.entry(m, 'fragment', r.fsEntry);
  if (!f) return null;
  const b = W.bodyOf(m, f);
  const need = [
    'aoC',
    'aoS',
    'largeScale',
    'bl',
    'wS',
    'skyVis',
    'nw',
    'wp',
    'matClass',
    'own',
    'dc',
    'hag',
    'gl',
    'ao',
    'shUp',
    'lw',
    'sunHoriz',
    'near',
  ];
  if (!need.every((n) => new RegExp(`\\b(let|var)\\s+${n}\\b`).test(b))) return null;
  let src = m.code + '\nvar<private> vmAdd: vec3f;\nconst vmA = 0.5;\n';
  let extra = '';
  const rc = ['rlComp0', 'rlComp'].find(
    (n) => m.fns.has(n) && m.fns.get(n).params.length === 10 && /\bamb\s*\+=/.test(W.bodyOf(m, m.fns.get(n))),
  );
  if (rc) {
    const F = m.fns.get(rc);
    src += `fn vmComp${F.sig} -> ${F.retText} {${W.bodyOf(m, F).replace(/\bamb\s*\+=\s*([^;]+);/g, 'vmAdd += $1;')}}\n`;
    extra += `_ = vmComp(shUp * vmA * vmO, 1.0, matClass, own, wp, nw, dc, hag, gl.r, ao); vmB += vmAdd * 1.5;`;
  }
  const multi = m.fns.has('multiBounce')
    ? `vmB += max(multiBounce(saturate(aoS), vec3f(0.85)) - vec3f(saturate(aoS)), vec3f(0.0)) * shUp * vmA * skyVis * 0.25;`
    : '';
  return edit(src, f.name, (x) => {
    const at = OUTC.exec(x);
    const gb = /^\s*if\s*\(\s*nrOn[^{]*\{[\s\S]*?outc\s*\+=\s*gb\s*;\s*\}/.exec(x.slice(at.index + at[0].length));
    return (
      x.slice(0, at.index) +
      `let vmO = clamp(aoC / max(largeScale, vec3f(1e-3)), vec3f(0.0), vec3f(1.0)) * mix(0.5, 1.0, saturate(ao));
  let vmS = vec3f(0.88, 0.91, 0.95) * sunHoriz * gl.r * flP(2).y * near;
  var vmB = mix(col.rgb, vmS * ((1.0 - wS) + 0.45 * (1.0 - skyVis) * wS) * vmA, near * 0.8) * vmO;
  vmB += max(bl - vmS, vec3f(0.0)) * ((1.0 - wS) + 0.45 * (1.0 - skyVis) * wS) * vmA * vmO * near * 0.04;
  ${multi}
  ${extra}
  var outc = vmB;${gb ? gb[0].replace(/var\s+albR\s*=[^;]*;/, 'var albR = vec3f(vmA);') : ''}
  return vec4f(max(outc, vec3f(0.0)) * mix(1.0, 0.45, smoothstep(150.0, 1500.0, dc)), 1.0);`
    );
  });
}

const GAIN = { lighting: 1.25, bounce: 6.5 };
const BOUNCE = 'Sunlight thrown back off the snow onto trunks, grass and fur';
const traced = () => !!(WD && WD.light && WD.light.gi && WD.light.gi.on);
function tracedMode() {
  return {
    id: 'bounce',
    about: BOUNCE,
    wait: 'Preparing the light view',
    available: () =>
      traced() &&
      base() &&
      !!stage('ao') &&
      !!WD.tunables &&
      !!WD.tunables.gi &&
      'view' in WD.tunables.gi &&
      has('giDirect'),
    async enter(ctx) {
      hold({ late: 'none' });
      undo.push(() => plain(true));
      await plain(false);
      put(WD.tunables.gi, 'view', 3);
      await ctx.host.redraw(1);
      if (WD.light.gi.view !== 3) throw new Error('no traced view');
    },
    leave: drop,
    show() {
      const c = WD.light.gi.sunC || [1, 1, 1],
        l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] || 1;
      return {
        inputs: [{ texture: R[R.lastColor || 'hdr'] }, { texture: R.depth }],
        params: [exposure() * 0.55, c[0] / l, c[1] / l, c[2] / l],
        body: `var x = max(c0.rgb, vec3f(0.0)) * u[1].x;
  let y = dot(x, vec3f(0.2126, 0.7152, 0.0722));
  x = mix(vec3f(y), mix(u[1].yzw * y, x, 0.35), 0.8) / (1.0 + y * 0.8) * 1.4;
  o = select(${BACK}, enc(film(x)), c1.x > 0.0);`,
      };
    },
  };
}
function lightMode(id) {
  const bo = id === 'bounce';
  return {
    id,
    ...(bo ? { about: BOUNCE, swap: bounceSwap, wait: 'Preparing the light view' } : {}),
    available: (ctx) =>
      !(bo && traced()) &&
      base() &&
      !!stage('ao') &&
      has(...LIB) &&
      (!bo || ctx.pipes().some((r) => isApply(r) && bounceSwap(r.fs, r, 'fragment'))),
    async enter() {
      await build(id, lightCode(id), R.hdr.format);
      hold({ late: 'none' });
      if (bo) {
        undo.push(() => plain(true));
        await plain(false);
      }
      const S = stage('ao'),
        was = S.encode;
      put(
        S,
        'encode',
        safe(function (enc, f, io) {
          run(enc, id, io.src());
          return was.call(this, enc, f, io);
        }),
      );
    },
    leave: drop,
    after: check,
    show: () => ({
      inputs: [{ texture: R[R.lastColor || 'hdr'] }, { texture: R.depth }],
      params: [exposure() * GAIN[id]],
      body: `var x = max(c0.rgb, vec3f(0.0)) * u[1].x;
  ${bo ? 'let y = dot(x, vec3f(0.2126, 0.7152, 0.0722)); x = mix(vec3f(y), x, 0.9) / (1.0 + y * 1.0) * 1.5;' : ''}
  o = select(${BACK}, enc(film(x)), c1.x > 0.0);`,
    }),
  };
}

const LODK = `
fn vmLod(t: f32, s: f32) -> vec3f { return vec3f(clamp(t, 0.0, 1.0), clamp(s, 0.0, 1.0), 1.0) * 0.5; }
`;
const TOP = 7;
function lodBody(f, m) {
  if (f.params.length < 5) return null;
  const [, lvl, wp, n, ao] = f.params.map((p) => p.name);
  const fr = m.structs.get('Frame') || [];
  if (!['camPos', 'view'].every((k) => fr.some((x) => x.name === k))) return null;
  return `let v = normalize(frame.camPos.xyz - ${wp});
  var nn = normalize(${n});
  if (dot(nn, v) < 0.0) { nn = -nn; }
  let rt = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x);
  let bk = vec3f(frame.view[0].z, frame.view[1].z, frame.view[2].z);
  let L = normalize(normalize(vec3f(rt.x, 0.0, rt.z) + vec3f(1e-5, 0.0, 0.0)) * -0.8 + vec3f(0.0, 0.7, 0.0) + normalize(vec3f(bk.x, 0.0, bk.z) + vec3f(0.0, 0.0, 1e-5)) * 0.55);
  let k = saturate(dot(nn, L) * 0.9 + 0.1);
  let s = (0.12 + 0.16 * (0.5 + 0.5 * nn.y) + 0.72 * k) * mix(0.5, 1.0, saturate(${ao}));
  return vmLod(floor(${lvl} + 0.5) / ${TOP}.0, s);`;
}
const isG = (r) =>
  !r.compute &&
  r.fs &&
  r.targets.length === 3 &&
  r.targets[0] &&
  r.targets[0].format === 'rgba16float' &&
  r.targets[1] &&
  r.targets[1].format === 'rg16float' &&
  r.targets[2] &&
  r.targets[2].format === 'rgba16float';
const isLate = (r) =>
  !r.compute &&
  r.fs &&
  r.blend &&
  r.targets.length === 2 &&
  r.targets[0] &&
  r.targets[0].format === 'rgba16float' &&
  r.targets[1] &&
  r.targets[1].format === 'rg16float';
const isImp = (r) => isLate(r) && /\bimpA\b/.test(r.fs);
const lodCache = new Map(),
  hide = new WeakMap();
function lodSwap(code, r, st) {
  if (!r.desc.layout || r.desc.layout === 'auto') return null;
  const key = r.id + st;
  if (lodCache.has(key)) return lodCache.get(key);
  let out = null;
  const e = st === 'compute' ? r.csEntry : st === 'vertex' ? r.vsEntry : r.fsEntry;
  const mine = reaches(code, st, e, 'lodShade');
  const other = st === 'fragment' && r.vs === r.fs && reaches(code, 'vertex', r.vsEntry, 'lodShade');
  const other2 = st === 'vertex' && r.vs === r.fs && reaches(code, 'fragment', r.fsEntry, 'lodShade');
  if (mine || other || other2) {
    const m = W.parse(code);
    out = edit(code, 'lodShade', (b, f) => lodBody(f, m));
    if (out && isLate(r)) out = out.replace(/\b(\w+)\.sn\s*=\s*vec4f\([^;]*;/g, '$1.sn = vec4f(0.0);');
    if (out) out += LODK;
  } else if (st === 'fragment') {
    if (isG(r) && !r.blend && r.targets[0].writeMask !== 0)
      out = wrapOut(code, e, (c) => `${c} = vec4f(0.0, 0.0, 0.0, ${c}.a);`);
    else if (isImp(r)) out = wrapOut(code, e, (c) => `${c} = vec4f(vec3f(1.0, 0.5, 1.0) * 0.5 * ${c}.a, ${c}.a);`);
  }
  lodCache.set(key, out);
  return out;
}

function foxLevel() {
  const s = WD.foxauxLod && WD.foxauxLod.stats;
  if (!s || !(s.strands > 0) || !(s.generated > 0)) return -1;
  return Math.min(1, Math.max(0, Math.floor(Math.max(0, -Math.log2(s.strands / s.generated)) * 1.5) / TOP));
}
function lodMode() {
  return {
    id: 'lod',
    legend: { stops: RAMP, from: 'Finest', to: 'Coarsest' },
    wait: 'Preparing the detail view',
    available: (ctx) => {
      const L = WD && WD.lod;
      return (
        base() &&
        !!stage('ao') &&
        has('ign') &&
        !!L &&
        !!L.params &&
        'debug' in L.params &&
        fnOk(L, 'mode') &&
        L.loaded !== false &&
        !!R.normal &&
        ctx
          .pipes()
          .some(
            (r) =>
              (r.fs || r.cs || '').includes('lodShade') &&
              lodSwap(r.compute ? r.cs : r.fs, r, r.compute ? 'compute' : 'fragment'),
          )
      );
    },
    swap: lodSwap,
    skip(d) {
      const r = d.pipe;
      if (!r) return false;
      let k = hide.get(r);
      if (k === undefined)
        hide.set(
          r,
          (k =
            isLate(r) &&
            !isImp(r) &&
            !reaches(r.vs, 'vertex', r.vsEntry, 'lodShade') &&
            !reaches(r.fs, 'fragment', r.fsEntry, 'lodShade')),
        );
      return k;
    },
    async enter(ctx) {
      await build('clay', FORM);
      hold({});
      undo.push(() => plain(true));
      await plain(false);
      put(
        stage('ao'),
        'encode',
        safe((enc) => run(enc, 'clay', ownTex().v)),
      );
      for (const m of R.modules) mute(m, ['drawSky']);
      put(WD.lod.params, 'debug', 1);
      if ('clay' in WD.lod.params) put(WD.lod.params, 'clay', 0);
      await ctx.host.redraw(1);
    },
    leave() {
      drop();
      freeTex();
    },
    after: check,
    show() {
      return {
        inputs: [{ texture: R[R.lastColor || 'hdr'] }, { texture: R.depth }, { texture: ownTex().t }],
        pre:
          FSHOW(2) +
          `
fn lTone(c: vec3f, s: f32) -> vec3f { return enc(pow(c, vec3f(2.2)) * (0.16 + 1.15 * s)); }`,
        params: [foxLevel()],
        body: `o = ${BACK};
  let cov = clamp(c0.b * 2.0, 0.0, 1.0);
  var under = o;
  var fo = vec2f(1.0);
  if (c2.w > 0.5 && c1.x > 0.0) {
    fo = fAt(px, c2, c1.x);
    let s = (0.12 + 0.16 * fract(c2.w) + 0.72 * c2.x * mix(0.5, 1.0, fo.y)) * mix(0.4, 1.0, fo.x);
    under = lTone(select(vec3f(0.6), ramp(u[1].x), c2.w > 2.5 && u[1].x >= 0.0), s);
  }
  if (cov > 0.01) {
    let s = clamp(c0.g / c0.b, 0.0, 1.0) * mix(0.4, 1.0, fo.x) * mix(0.65, 1.0, fo.y);
    o = mix(under, lTone(ramp(c0.r / c0.b), s), smoothstep(0.0, 0.7, cov));
  } else { o = under; }`,
      };
    },
  };
}

const flatW = new WeakMap();
const screenSpace = (r) => {
  let k = flatW.get(r);
  if (k === undefined) flatW.set(r, (k = /frame\.camFwd\.w\s*\/[^;]*,\s*1\.0f?\s*\)/.test(r.vs || '')));
  return k;
};
export default {
  init(ctx) {
    CTX = ctx;
    W = ctx.wgsl;
    R = WD = kit = own = null;
    passes.clear();
    lodCache.clear();
    const c = ctx.ctrl,
      r = c && c.renderer;
    if (r && c.world && Array.isArray(r.modules) && r.stages && r.hdr && r.depth) {
      R = r;
      WD = c.world;
    }
  },
  reset,
  geometry: {
    reverseZ: true,
    off: ['overdraw'],
    pass(p) {
      if (!R || !p.depthTex) return undefined;
      if (p.depthTex === R.depth) return !p.readOnly;
      return p.samples > 1 && p.w === R.width && p.h === R.height && p.colors.some(Boolean);
    },
    clear(p, ctx, first) {
      return first;
    },
    draw(d) {
      const r = d.pipe;
      if (screenSpace(r)) return false;
      if (r.zcmp === 'equal' || (r.zcmp === 'greater-equal' && !r.zwrite)) return false;
      return undefined;
    },
    enter() {
      if (R) hold({ ao: false, late: 'depth' });
    },
    leave: drop,
  },
  modes: [clayMode(), lightMode('lighting'), lightMode('bounce'), tracedMode(), normalsMode(), depthMode(), lodMode()],
};
