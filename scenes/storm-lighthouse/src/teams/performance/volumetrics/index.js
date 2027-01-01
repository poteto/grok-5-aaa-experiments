const PATTERNS = {
  '1x1': [1, 1, [[0, 0]]],
  '2x1': [
    2,
    1,
    [
      [0, 0],
      [1, 0],
    ],
  ],
  '1x2': [
    1,
    2,
    [
      [0, 0],
      [0, 1],
    ],
  ],
  '2x2': [
    2,
    2,
    [
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
    ],
  ],
  '4x4': [4, 4, [0, 10, 2, 8, 5, 15, 7, 13, 1, 11, 3, 9, 4, 14, 6, 12].map((i) => [i & 3, i >> 2])],
};

export const DEFAULTS = {
  div: 2,
  interleave: '1x1',
  checker: true,
  blend: 0.3,
  soft: 0.3,
  resetSoft: 1,
  kernel: 1.2,
  clampExpand: 0.15,
  clampPad: 0.004,
  idlePull: 0.0,
  edge: 12,
  maxDepth: 60000,
  adapted: false,
  resetFull: false,
  sky: 60000,
};

const num = (x) => {
  const s = String(x);
  return /[.e]/.test(s) ? s : s + '.0';
};

const SHARED = /* wgsl */ `
fn volIsNear(c: vec2i, mode: i32) -> bool {
  if (mode == 5) { return true; }
  if (mode == 2) { return ((((c.x >> 2u) + (c.y >> 2u)) ^ ((c.x + (c.y >> 1u)) & 1)) & 1) == 0; }
  if (mode == 1) { return (((c.x >> 1u) + (c.y >> 1u) + (c.x & c.y & 1)) & 1) == 0; }
  if (mode == 0) { return ((c.x + c.y) & 1) == 0; }
  return false;
}
fn volPick(c: vec2i, mode: i32, a: f32, b: f32, d: f32, e: f32) -> f32 {
  if (mode == 3) { return a; }
  if (volIsNear(c, mode)) { return min(min(a, b), min(d, e)); }
  return max(max(a, b), max(d, e));
}
`;

const MARCH_WGSL =
  SHARED +
  /* wgsl */ `
struct VolSample { cell: vec2i, uv: vec2f, depth: f32, jitter: f32 };
fn volSample(frag: vec2f, m: vec4f, d: vec4f, res: vec2f) -> VolSample {
  var s: VolSample;
  let c = vec2i(frag) * vec2i(m.xy) + vec2i(m.zw);
  s.cell = c; s.uv = (vec2f(c) + 0.5) * d.x / res;
  let mode = i32(d.y);
  if (d.x < 1.5 || mode == 3) { s.depth = volDepth(vec2i(s.uv * res)); }
  else {
    let a = vec2i(vec2f(c) * d.x + 0.5); let b = vec2i(vec2f(c) * d.x + d.x - 0.5);
    s.depth = volPick(c, mode, volDepth(a), volDepth(vec2i(b.x, a.y)), volDepth(vec2i(a.x, b.y)), volDepth(b));
  }
  s.jitter = fract(52.9829189 * fract(dot(vec2f(c) + 0.5 + m.zw * 17.0, vec2f(0.06711056, 0.00583715))) + d.z);
  return s;
}
`;

const INTERVAL_WGSL = /* wgsl */ `
fn volIsect(a: vec2f, b: vec2f) -> vec2f { return vec2f(max(a.x, b.x), min(a.y, b.y)); }
fn volUnion(a: vec2f, b: vec2f) -> vec2f {
  if (a.x >= a.y) { return b; } if (b.x >= b.y) { return a; }
  return vec2f(min(a.x, b.x), max(a.y, b.y));
}
fn volSlab(o: f32, v: f32, lo: f32, hi: f32) -> vec2f {
  if (abs(v) < 1e-6) { return select(vec2f(1e9, -1e9), vec2f(-1e9, 1e9), o > lo && o < hi); }
  let a = (lo - o) / v; let b = (hi - o) / v; return vec2f(min(a, b), max(a, b));
}
fn volDisc(o: vec2f, v: vec2f, r: f32) -> vec2f {
  let a = dot(v, v);
  if (a < 1e-8) { return select(vec2f(1e9, -1e9), vec2f(-1e9, 1e9), dot(o, o) < r * r); }
  let m = -dot(o, v) / a; let q = o + v * m; let h = r * r - dot(q, q);
  if (h <= 0.0) { return vec2f(1e9, -1e9); }
  let s = sqrt(h / a); return vec2f(m - s, m + s);
}
fn volHeightOD(y0: f32, y1: f32, H: f32, len: f32) -> f32 {
  let a = max(y0, 0.0) / H; let b = max(y1, 0.0) / H; let k = b - a; let ea = exp(-a);
  if (abs(k) < 1e-3) { return len * ea; }
  return len * (ea - exp(-b)) / k;
}
`;

const HEAD = (decode) =>
  /* wgsl */ `
struct VU { invVP: mat4x4f, prevVP: mat4x4f, eye: vec4f, fwd: vec4f, prevEye: vec4f, prevFwd: vec4f,
  res: vec4f, grid: vec4f, m: vec4f, d: vec4f, k: vec4f, k2: vec4f, k3: vec4f, proj: array<vec4f, 3> };
@group(0) @binding(0) var<uniform> vu: VU;
@group(0) @binding(1) var depthTex: texture_depth_2d;
@group(0) @binding(2) var smp: sampler;
fn volDecode(raw: f32) -> f32 { return ${decode}; }
fn volRaw(px: vec2i) -> f32 { return textureLoad(depthTex, clamp(px, vec2i(0), vec2i(vu.res.xy) - 1), 0); }
fn volDz(a: f32, b: f32) -> f32 { let x = clamp(a, 1.0, vu.k2.x); let y = clamp(b, 1.0, vu.k2.x); return abs(x - y) / min(x, y); }
` +
  SHARED +
  /* wgsl */ `
fn cellRaw(c: vec2i) -> vec2f {
  let dv = vu.d.x; let mode = i32(vu.d.y);
  if (dv < 1.5 || mode == 3) { let r = volRaw(vec2i((vec2f(c) + 0.5) * dv)); return vec2f(volDecode(r), r); }
  let a = vec2i(vec2f(c) * dv + 0.5); let b = vec2i(vec2f(c) * dv + dv - 0.5);
  let r = vec4f(volRaw(a), volRaw(vec2i(b.x, a.y)), volRaw(vec2i(a.x, b.y)), volRaw(b));
  let z = vec4f(volDecode(r.x), volDecode(r.y), volDecode(r.z), volDecode(r.w));
  let pick = volPick(c, mode, z.x, z.y, z.z, z.w);
  var raw = r.w; if (z.z == pick) { raw = r.z; } if (z.y == pick) { raw = r.y; } if (z.x == pick) { raw = r.x; }
  return vec2f(pick, raw);
}
`;

const FS_HEAD = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}`;
const CS = (body) => `@compute @workgroup_size(8, 8) fn cs(@builtin(global_invocation_id) gid: vec3u) {
  let c = vec2i(gid.xy); if (any(vec2f(c) >= vu.grid.xy)) { return; }\n${body}\n}`;
const DEPTH_CS =
  `@group(0) @binding(3) var outZ: texture_storage_2d<rgba16float, write>;` +
  CS('textureStore(outZ, c, vec4f(cellRaw(c).x, 0.0, 0.0, 0.0));');
const DEPTH_PRE = (hw) =>
  FS_HEAD +
  /* wgsl */ `
struct DO { @location(0) z: vec4f ${hw ? ', @builtin(frag_depth) d: f32' : ''} };
@fragment fn fs(@builtin(position) pos: vec4f) -> DO { let r = cellRaw(vec2i(pos.xy)); return DO(vec4f(r.x, 0.0, 0.0, 0.0)${hw ? ', r.y' : ''}); }`;

function resolveCode(L, taps) {
  const R = [...Array(L).keys()],
    each = (f) => R.map(f).join('\n');
  const offs =
    taps === 5
      ? [
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]
      : [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => [(i % 3) - 1, Math.floor(i / 3) - 1]);
  return (
    /* wgsl */ `
${each((i) => `@group(0) @binding(${3 + i}) var cur${i}: texture_2d<f32>;\n@group(0) @binding(${3 + L + i}) var his${i}: texture_2d<f32>;`)}
@group(0) @binding(${3 + 2 * L}) var hisM: texture_2d<f32>;
@group(0) @binding(${4 + 2 * L}) var curZ: texture_2d<f32>;
${each((i) => `@group(0) @binding(${5 + 2 * L + i}) var out${i}: texture_storage_2d<rgba16float, write>;`)}
@group(0) @binding(${5 + 3 * L}) var outM: texture_storage_2d<rgba16float, write>;
const TAPS = array<vec2i, ${offs.length}>(${offs.map(([x, y]) => `vec2i(${x}, ${y})`).join(', ')});
` +
    CS(`
  let gm = vec2i(vu.grid.xy) - 1; let sm = vec2i(vu.grid.zw) - 1;
  let B = vec2i(vu.m.xy); let off = vec2i(vu.m.zw); let Bf = vec2f(B);
  let z = textureLoad(curZ, c, 0).x;
  let q0 = vec2i(floor(vec2f(c - off) / Bf + 0.5));
  let own = all(q0 * B + off == c);
  ${each((i) => `var f${i} = vec4f(0.0); var lo${i} = vec4f(1e9); var hi${i} = vec4f(0.0); var s${i} = vec4f(0.0);`)}
  var ws = 0.0; var best = -1.0;
  var T = TAPS;
  for (var n = 0; n < ${offs.length}; n++) {
    let t = clamp(q0 + T[n], vec2i(0), sm); let sc = min(t * B + off, gm);
    let dz = volDz(textureLoad(curZ, sc, 0).x, z);
    let dd = vec2f(sc - c) / Bf; let r2 = dot(dd, dd);
    let wz = exp(-dz * vu.k2.y); let w = exp(-r2 * vu.k3.x) * wz;
    let merit = wz / (1.0 + r2); let nb = merit > best; best = max(best, merit);
    let inb = dz < 0.2;
    ws += w;
    ${each(
      (i) => `{ let v = clamp(textureLoad(cur${i}, t, 0), vec4f(-60000.0), vec4f(60000.0)); f${i} += v * w;
      if (inb) { lo${i} = min(lo${i}, v); hi${i} = max(hi${i}, v); } if (nb) { s${i} = v; } }`,
    )}
  }
  let none = lo0.x > 1e8;
  ${each((i) => `if (ws > 1e-3) { f${i} /= ws; } else { f${i} = s${i}; } if (none) { lo${i} = f${i}; hi${i} = max(hi${i}, f${i}); }`)}
  var age = 0.0;
  let uv = (vec2f(c) + 0.5) * vu.d.x * vu.res.zw;
  let fp = vu.invVP * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.5, 1.0);
  let rd = normalize(fp.xyz / fp.w - vu.eye.xyz); let cv = max(dot(rd, vu.fwd.xyz), 0.05);
  let n1 = 1.0 / (Bf.x * Bf.y);
  ${each(
    (i) => `{
    var fresh = f${i}; if (own) { fresh = mix(s${i}, f${i}, vu.k.y); }
    var res = select(fresh, mix(fresh, f${i}, vu.eye.w), own);
    if (vu.k.w > 0.5 && vu.k2.z < 0.99) {
      let P = vu.proj[${i}]; let zr = min(z, P.w);
      let w0 = vu.eye.xyz + rd * (zr / cv);
      let pc = vu.prevVP * vec4f(w0 - P.xyz, 1.0);
      let puv = pc.xy / max(pc.w, 1e-4) * vec2f(0.5, -0.5) + 0.5;
      if (pc.w > 0.0 && all(puv > vec2f(0.0)) && all(puv < vec2f(1.0))) {
        let g = puv * vu.res.xy / vu.d.x - 0.5; let g0 = vec2i(floor(g)); let fr = g - floor(g);
        let ze = z * dot(w0 - vu.prevEye.xyz, vu.prevFwd.xyz) / zr;
        let huv = (vec2f(g0) + 1.0) / vu.grid.xy;
        let hz = textureGather(0, hisM, smp, huv); let ha = textureGather(1, hisM, smp, huv);
        let bw = vec4f((1.0 - fr.x) * fr.y, fr.x * fr.y, fr.x * (1.0 - fr.y), (1.0 - fr.x) * (1.0 - fr.y));
        let w = bw * vec4f(exp(-volDz(hz.x, ze) * vu.k2.y), exp(-volDz(hz.y, ze) * vu.k2.y), exp(-volDz(hz.z, ze) * vu.k2.y), exp(-volDz(hz.w, ze) * vu.k2.y));
        let hw = dot(w, vec4f(1.0));
        if (hw > 0.05) {
          let a = dot(w, ha) / hw * smoothstep(0.05, 0.5, hw) * (1.0 - vu.k2.z);
          var h: vec4f;
          if (hw > 0.97) { h = textureSampleLevel(his${i}, smp, (g + 0.5) / vu.grid.xy, 0.0); }
          else {
            let p0 = clamp(g0, vec2i(0), gm); let p1 = clamp(g0 + 1, vec2i(0), gm);
            h = (textureLoad(his${i}, vec2i(p0.x, p1.y), 0) * w.x + textureLoad(his${i}, p1, 0) * w.y
               + textureLoad(his${i}, vec2i(p1.x, p0.y), 0) * w.z + textureLoad(his${i}, p0, 0) * w.w) / hw;
          }
          let ext = (hi${i} - lo${i}) * vu.k.z + vu.k2.w;
          h = clamp(h, lo${i} - ext, hi${i} + ext);
          let run = 1.0 / (1.0 + a * vu.k3.z + vu.k3.w);
          fresh = mix(fresh, f${i}, vu.eye.w * (1.0 - smoothstep(0.0, 3.0, a)));
          let al = select(max(vu.k3.y, 1.0 - smoothstep(0.0, 0.5 * n1 + 0.01, a)), max(vu.k.x, run), own);
          res = mix(h, fresh, max(al, vu.k2.z));
          age = max(age, a);
        }
      }
    }
    textureStore(out${i}, c, res);
  }`,
  )}
  textureStore(outM, c, vec4f(z, min(age + n1, 32.0), 0.0, 0.0));`)
  );
}

const upCode = (fn = 'fn volOut(c: vec4f) -> vec4f { return c; }') =>
  /* wgsl */ `
@group(0) @binding(3) var src: texture_2d<f32>;
@group(0) @binding(4) var metaT: texture_2d<f32>;
${fn}
` +
  FS_HEAD +
  `@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let g = pos.xy / vu.d.x - 0.5;
  if (vu.d.x < 1.01 && vu.d.x > 0.99) { return volOut(textureLoad(src, vec2i(pos.xy), 0)); }
  let g0 = vec2i(floor(g)); let fr = g - floor(g);
  let zs = clamp(textureGather(0, metaT, smp, (vec2f(g0) + 1.0) / vu.grid.xy), vec4f(1.0), vec4f(vu.k2.x));
  let zc = clamp(volDecode(textureLoad(depthTex, vec2i(pos.xy), 0)), 1.0, vu.k2.x);
  var dz = abs(zs - zc) / min(zs, vec4f(zc));
  if (max(max(dz.x, dz.y), max(dz.z, dz.w)) < 0.05 * 12.0 / vu.k2.y) { return volOut(textureSampleLevel(src, smp, (g + 0.5) / vu.grid.xy, 0.0)); }
  var w = (vec4f((1.0 - fr.x) * fr.y, fr.x * fr.y, fr.x * (1.0 - fr.y), (1.0 - fr.x) * (1.0 - fr.y)) + 0.03) * exp(-dz * vu.k2.y);
  let ws = dot(w, vec4f(1.0));
  let gm = vec2i(vu.grid.xy) - 1; let p0 = clamp(g0, vec2i(0), gm); let p1 = clamp(g0 + 1, vec2i(0), gm);
  if (ws < 2e-3) {
    let mn = min(min(dz.x, dz.y), min(dz.z, dz.w));
    var p = p0; if (dz.x == mn) { p = vec2i(p0.x, p1.y); } else if (dz.y == mn) { p = p1; } else if (dz.z == mn) { p = vec2i(p1.x, p0.y); }
    return volOut(textureLoad(src, p, 0));
  }
  w /= ws;
  return volOut(textureLoad(src, vec2i(p0.x, p1.y), 0) * w.x + textureLoad(src, p1, 0) * w.y
    + textureLoad(src, vec2i(p1.x, p0.y), 0) * w.z + textureLoad(src, p0, 0) * w.w);
}`;

const PREMUL = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
};
const OVER = { color: PREMUL.color, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
const F16 = 'rgba16float';

class Service {
  constructor(device, host = {}) {
    this.device = device;
    this.host = host;
    this.version = 1;
    this.marchWGSL = MARCH_WGSL;
    this.intervalWGSL = INTERVAL_WGSL;
    this.target = { format: F16 };
    this.particleTarget = { format: F16, blend: PREMUL };
    this.additiveTarget = { format: F16, blend: ADD };
    this.defaults = { ...DEFAULTS };
    this.cache = new Map();
    this.live = new Set();
    this.smp = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  }
  pipe(key, code, ntex, targets, depthStencil, groupLayout) {
    let p = this.cache.get(key);
    if (p) return p;
    const d = this.device,
      F = GPUShaderStage.FRAGMENT;
    const layout = d.createBindGroupLayout({
      entries: [
        { buffer: {} },
        { texture: { sampleType: 'depth' } },
        { sampler: {} },
        ...Array.from({ length: ntex }, () => ({ texture: {} })),
      ].map((e, binding) => ({ binding, visibility: F, ...e })),
    });
    const module = d.createShaderModule({ label: 'perfVol', code: HEAD(key.split('|')[1]) + code });
    p = d
      .createRenderPipelineAsync({
        label: 'perfVol',
        layout: d.createPipelineLayout({ bindGroupLayouts: groupLayout ? [layout, groupLayout] : [layout] }),
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets },
        depthStencil,
      })
      .then((pipeline) => ({ pipeline, layout }));
    this.cache.set(key, p);
    p.catch(() => this.cache.delete(key));
    return p;
  }
  cpipe(key, code, ntex, nout) {
    let p = this.cache.get(key);
    if (p) return p;
    const d = this.device,
      module = d.createShaderModule({ label: 'perfVol', code: HEAD(key.split('|')[1]) + code });
    const layout = d.createBindGroupLayout({
      entries: [
        { buffer: {} },
        { texture: { sampleType: 'depth' } },
        { sampler: {} },
        ...Array.from({ length: ntex }, () => ({ texture: {} })),
        ...Array.from({ length: nout }, () => ({ storageTexture: { format: F16 } })),
      ].map((e, binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, ...e })),
    });
    p = d
      .createComputePipelineAsync({
        label: 'perfVol',
        layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
        compute: { module, entryPoint: 'cs' },
      })
      .then((pipeline) => ({ pipeline, layout }));
    this.cache.set(key, p);
    p.catch(() => this.cache.delete(key));
    return p;
  }
  createMarch(opts = {}) {
    return new Layer(this, 'march', opts).init();
  }
  createParticles(opts = {}) {
    return new Layer(this, 'particles', {
      div: 2,
      checker: false,
      blend: 1,
      soft: 0,
      ...opts,
      layers: 1,
      interleave: '1x1',
    }).init();
  }
  dispose() {
    for (const l of [...this.live]) l.dispose();
  }
}

class Layer {
  constructor(svc, kind, o) {
    this.svc = svc;
    this.dev = svc.device;
    this.kind = kind;
    this.o = o;
    this.cfg = { ...DEFAULTS, ...o };
    this.L = Math.max(1, Math.min(3, o.layers || 1));
    this.reproject = [0, 1, 2].map((i) =>
      Math.min(o.reproject?.[i] ?? (typeof o.reproject === 'number' ? o.reproject : 60000), 60000),
    );
    this.velocity = [0, 1, 2].map((i) => o.velocity?.[i] || [0, 0, 0]);
    this.reactivity = 0;
    this.tex = [];
    this.frame = 0;
    this.valid = false;
    this.idx = 0;
    this.u = new Float32Array(88);
    this.params = this.u.subarray(56, 64);
    this.targets = Array.from({ length: this.L }, () => ({ format: F16 }));
    this.temporal = kind === 'march' || !!o.temporal;
  }
  async init() {
    const s = this.svc,
      o = this.o,
      near = o.near ?? s.host.near ?? 0.5;
    const dec =
      o.decodeDepth ||
      `select(${num(this.cfg.sky)}, min(${num(near)} / max(raw, 1e-9), ${num(this.cfg.sky)}), raw > 0.0)`;
    const pat = (this.pat = PATTERNS[this.cfg.interleave] || PATTERNS['1x1']);
    const taps = o.taps || (pat[2].length > 1 ? 9 : 5);
    const blend = o.blendState === 'add' ? ADD : o.blendState || OVER;
    const out = o.output || '',
      fmt = o.outputFormat || s.host.format || F16;
    this.hw =
      this.kind === 'particles' && o.depthTest && !o.writable
        ? {
            format: o.depthFormat || s.host.depthFormat || 'depth32float',
            depthWriteEnabled: false,
            depthCompare: o.depthCompare || 'greater-equal',
          }
        : null;
    [this.pD, this.pR, this.pU] = await Promise.all([
      this.hw
        ? s.pipe(`d${this.hw.format}|${dec}`, DEPTH_PRE(true), 0, [{ format: F16 }], {
            format: this.hw.format,
            depthWriteEnabled: true,
            depthCompare: 'always',
          })
        : s.cpipe(`dz|${dec}`, DEPTH_CS, 0, 1),
      this.temporal ? s.cpipe(`r${this.L}${taps}|${dec}`, resolveCode(this.L, taps), 2 * this.L + 2, this.L + 1) : null,
      s.pipe(
        `u${fmt}${JSON.stringify(blend)}${out}${o.outputKey || ''}|${dec}`,
        upCode(out || undefined),
        2,
        [{ format: fmt, blend }],
        undefined,
        o.outputLayout,
      ),
    ]);
    this.ub = this.dev.createBuffer({
      size: this.u.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    s.live.add(this);
    return this;
  }
  sizeFor(w, h) {
    const c = this.cfg,
      div = typeof c.div === 'function' ? c.div(w, h) : c.maxHeight ? Math.max(1, h / c.maxHeight) : c.div;
    return { width: Math.max(1, Math.ceil(w / div - 1e-6)), height: Math.max(1, Math.ceil(h / div - 1e-6)), div };
  }
  get depthStencil() {
    return this.hw || undefined;
  }
  free() {
    this.tex.forEach((t) => t.destroy());
    this.tex = [];
    this.W = 0;
  }
  resize(w, h, depthView) {
    this.manual = true;
    this.alloc(w, h, depthView);
  }
  alloc(w, h, depthView) {
    this.free();
    const c = this.cfg,
      L = this.L,
      U = GPUTextureUsage;
    this.W = w;
    this.H = h;
    this.depthView = depthView;
    const { width: gw, height: gh, div } = this.sizeFor(w, h);
    this.width = gw;
    this.height = gh;
    this.div = div;
    const n = this.pat[2].length;
    this.mode =
      c.depthPick === 'center' || (this.kind === 'march' && !c.adapted && n === 1)
        ? 3
        : !c.checker || c.depthPick === 'far'
          ? 4
          : c.depthPick === 'near'
            ? 5
            : n === 16
              ? 2
              : n === 4
                ? 1
                : 0;
    const mk = (W = gw, H = gh, format = F16, st = false) => {
      const t = this.dev.createTexture({
        label: this.o.label || 'perfVol',
        size: [W, H],
        format,
        usage: (st ? U.STORAGE_BINDING : U.RENDER_ATTACHMENT) | U.TEXTURE_BINDING | (format === F16 ? U.COPY_SRC : 0),
      });
      this.tex.push(t);
      return t.createView();
    };
    const arr = (k, f) => Array.from({ length: k }, (_, i) => f(i));
    const att = (v) => v.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }));
    const bg = (P, r) =>
      this.dev.createBindGroup({
        layout: P.layout,
        entries: [{ buffer: this.ub }, depthView, this.svc.smp, ...r].map((resource, binding) => ({
          binding,
          resource,
        })),
      });
    this.cellDepth = mk(gw, gh, F16, !this.hw);
    this.pre = { colorAttachments: att([this.cellDepth]) };
    this.gD = bg(this.pD, this.hw ? [] : [this.cellDepth]);
    const set = (W, H, bx, by) => {
      const v = arr(L, () => mk(W, H, F16, !!this.o.writable));
      const a = att(v);
      return {
        w: W,
        h: H,
        bx,
        by,
        v,
        desc: {
          colorAttachments: a,
          depthStencilAttachment: this.hwZ ? { view: this.hwZ, depthReadOnly: true } : undefined,
        },
      };
    };
    this.hwZ = this.hw ? mk(gw, gh, this.hw.format) : null;
    if (this.hwZ)
      this.pre.depthStencilAttachment = {
        view: this.hwZ,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
        depthClearValue: 0,
      };
    this.sparse = set(Math.ceil(gw / this.pat[0]), Math.ceil(gh / this.pat[1]), this.pat[0], this.pat[1]);
    this.full = c.resetFull && n > 1 ? set(gw, gh, 1, 1) : null;
    if (this.temporal) {
      this.hist = [0, 1].map(() => ({ v: arr(L + 1, () => mk(gw, gh, F16, true)) }));
      this.hist.forEach((hh, i) => {
        hh.up = arr(L, (k) => bg(this.pU, [hh.v[k], hh.v[L]]));
      });
      for (const st of [this.sparse, this.full])
        if (st)
          st.g = [0, 1].map((i) => bg(this.pR, [...st.v, ...this.hist[1 - i].v, this.cellDepth, ...this.hist[i].v]));
    } else
      this.hist = [{ v: [...this.sparse.v, this.cellDepth], up: [bg(this.pU, [this.sparse.v[0], this.cellDepth])] }];
    this.idx = 0;
    this.valid = false;
    this.begun = null;
    this.generation = (this.generation || 0) + 1;
  }
  reset() {
    this.valid = false;
  }
  sync() {
    const h = this.svc.host;
    if (!h.size) return;
    const [w, hh, dv] = h.size();
    if (!this.manual || !this.W) {
      if (w !== this.W || hh !== this.H || dv !== this.depthView) {
        this.alloc(w, hh, dv);
      }
    }
  }
  begin(fr, extra = {}) {
    this.sync();
    if (this.begun && fr && this.begun === fr) return this.info;
    this.begun = fr;
    const cam = extra.camera || this.svc.host.camera(fr);
    const reset = extra.reset ?? (fr ? !fr.historyValid : false);
    if (reset) this.valid = false;
    if (fr && this.lastIndex !== undefined && fr.index !== this.lastIndex + 1 && fr.index !== this.lastIndex)
      this.valid = false;
    this.lastIndex = fr?.index;
    if (!this.valid) this.frame = 0;
    const c = this.cfg,
      u = this.u,
      first = !this.valid,
      prev = first || !this.prev ? cam : this.prev;
    const st = (this.cur = first && this.full ? this.full : this.sparse),
      seq = this.pat[2],
      n = st.bx * st.by;
    const off = n > 1 ? seq[this.frame % n] : [0, 0],
      cycle = Math.floor(this.frame / seq.length);
    u.set(cam.invViewProj, 0);
    u.set(prev.viewProj, 16);
    for (let i = 0; i < 3; i++) {
      u[32 + i] = cam.eye[i];
      u[36 + i] = cam.fwd[i];
      u[40 + i] = prev.eye[i];
      u[44 + i] = prev.fwd[i];
    }
    u[35] = c.resetSoft;
    u.set(
      [
        this.W,
        this.H,
        1 / this.W,
        1 / this.H,
        this.width,
        this.height,
        st.w,
        st.h,
        st.bx,
        st.by,
        off[0],
        off[1],
        this.div,
        this.mode,
        (cycle * 0.61803398875 + 0.37) % 1,
        first ? 1 : 0,
        c.blend,
        c.soft,
        c.clampExpand,
        first || (c.blend >= 1 && n === 1) ? 0 : 1,
        Math.min(c.maxDepth, 60000),
        Math.max(c.edge, 0.01),
        Math.min(1, Math.max(0, extra.reactivity ?? this.reactivity)),
        c.clampPad,
        c.kernel,
        c.idlePull,
        1,
        n > 1 ? 0.5 : 1,
      ],
      48,
    );
    const dt = fr?.dt ?? extra.dt ?? 1 / 60;
    for (let i = 0; i < 3; i++) {
      const v = this.velocity[i];
      u.set([v[0] * dt, v[1] * dt, v[2] * dt, this.reproject[i]], 76 + i * 4);
    }
    this.dev.queue.writeBuffer(this.ub, 0, u);
    const k = (this.keep ||= { viewProj: new Float32Array(16), eye: [0, 0, 0], fwd: [0, 0, 0] });
    k.viewProj.set(cam.viewProj);
    for (let i = 0; i < 3; i++) {
      k.eye[i] = cam.eye[i];
      k.fwd[i] = cam.fwd[i];
    }
    this.prev = k;
    this.frame++;
    return (this.info = {
      width: st.w,
      height: st.h,
      params: this.params,
      reset: first,
      fresh: 1 / n,
      div: this.div,
      desc: st.desc,
      views: st.v,
      cellDepth: this.cellDepth,
    });
  }
  run(enc, desc, P, g, g1) {
    const p = enc.beginRenderPass(desc);
    p.setPipeline(P.pipeline);
    p.setBindGroup(0, g);
    if (g1) p.setBindGroup(1, g1);
    p.draw(3);
    p.end();
  }
  dispatch(c, P, g) {
    c.setPipeline(P.pipeline);
    c.setBindGroup(0, g);
    c.dispatchWorkgroups(Math.ceil(this.width / 8), Math.ceil(this.height / 8));
  }
  render(enc, fr, draw, extra) {
    const info = this.begin(fr, extra);
    let c = null;
    if (this.hw) this.run(enc, this.pre, this.pD, this.gD);
    else {
      c = enc.beginComputePass();
      this.dispatch(c, this.pD, this.gD);
    }
    if (draw.compute) draw.compute(c, info);
    else {
      c?.end();
      c = null;
      if (draw.encode) draw.encode(enc, info);
      else {
        const p = enc.beginRenderPass(this.cur.desc);
        this.svc.host.bind?.(p);
        if (typeof draw === 'function') draw(p, info);
        else {
          p.setPipeline(draw.pipeline);
          if (draw.bindGroup) p.setBindGroup(draw.group ?? 2, draw.bindGroup);
          p.draw(3);
        }
        p.end();
      }
    }
    if (this.temporal) {
      this.idx = 1 - this.idx;
      c ||= enc.beginComputePass();
      this.dispatch(c, this.pR, this.cur.g[this.idx]);
    }
    c?.end();
    this.valid = true;
    this.begun = null;
    if (extra?.composite) this.composite(enc, extra.target, extra.composite === true ? 0 : extra.composite);
    return info;
  }
  get inputViews() {
    return this.cur.v;
  }
  view(i = 0) {
    return this.hist[this.idx].v[i];
  }
  composite(enc, target, layers = 0, group1) {
    const p = enc.beginRenderPass({
      colorAttachments: [{ view: target || this.svc.host.target(), loadOp: 'load', storeOp: 'store' }],
    });
    p.setPipeline(this.pU.pipeline);
    if (group1) p.setBindGroup(1, group1);
    for (const i of [].concat(layers)) {
      p.setBindGroup(0, this.hist[this.idx].up[i]);
      p.draw(3);
    }
    p.end();
  }
  dispose() {
    this.free();
    this.ub?.destroy();
    this.svc.live.delete(this);
  }
}

export function createVolumetrics(device, host) {
  return new Service(device, host);
}

export function register(engine) {
  const perf = (engine.services.perf ||= {});
  if (perf.volumetrics) return perf.volumetrics;
  const cam = { invViewProj: null, viewProj: null, eye: null, fwd: null };
  return (perf.volumetrics = new Service(engine.device, {
    near: 0.5,
    format: F16,
    depthFormat: 'depth32float',
    size: () => [engine.width, engine.height, engine.views.depthCopy],
    camera: (fr) => {
      const v = (fr?.frame || engine.frame).views;
      cam.invViewProj = v.invViewProjNJ;
      cam.viewProj = v.viewProjNJ;
      cam.eye = v.camPos;
      cam.fwd = v.camFwd;
      return cam;
    },
    target: () => engine.views.color,
    bind: (p) => {
      p.setBindGroup(0, engine.globalBG);
      p.setBindGroup(1, engine.sceneInputBG);
      p.setBindGroup(3, engine.sharedSvc.bindGroup);
    },
  }));
}
