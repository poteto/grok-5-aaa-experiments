import { SH, RAW, SEEN, flag } from './speed-host.js';

function compile(d, code, label) {
  const desc = { code, label: 'speed-host-' + label };
  let m;
  if (RAW)
    try {
      m = RAW.call(d, desc);
    } catch (e) {
      m = null;
    }
  return m || d.createShaderModule(desc);
}

const HEAD = '@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {';
const LOAD = 'let px = vec2i(fc.xy); let c0 = textureLoad(src, px, 0); let z = textureLoad(dep, px, 0);';
const MIX1 = 'var c = c0.rgb * (1.0 - hz) + p.hz.rgb * hz;';
const MIX2 =
  'let yl = dot(c0.rgb, vec3f(0.2126, 0.7152, 0.0722)); let keep = p.k2.x * smoothstep(0.15, 1.2, yl);\n    c = c * (1.0 - lh * (1.0 - keep)) + p.lc.rgb * lh; }';
const OUT = 'return vec4f(min(c + g * on * 0.0796 * p.k.w, vec3f(200.0)), c0.a);';

export function glowCode(code, K = 2) {
  if (typeof code !== 'string' || /\bsh[A-Z]/.test(code) || /@binding\((?:[3-9]|\d\d)/.test(code)) return null;
  for (const a of [
    HEAD,
    LOAD,
    MIX1,
    MIX2,
    OUT,
    'let T = min(select(60.0, 0.05 / max(z, 1e-7), z > 0.0) * rl, 60.0);',
    'let nd = fc.xy * p.res.zw * vec2f(2, -2) + vec2f(-1, 1) - p.hz2.zw;',
    'let ray = p.f.xyz + p.r.xyz * nd.x * p.f.w * p.r.w + p.u.xyz * nd.y * p.f.w;',
  ])
    if (code.split(a).length !== 2) return null;
  const i = code.indexOf(HEAD),
    head = code.slice(0, i);
  let body = code.slice(i + HEAD.length, code.indexOf(OUT));
  body = body
    .replace(LOAD, 'let px = vec2i(fc.xy); let z = textureLoad(dep, px, 0);')
    .replace(MIX1, 'var shL = 0.0;')
    .replace(MIX2, 'shL = lh; }');
  const bare = body.replace(/\/\/[^\n]*/g, '');
  if (/\bc0\b|\bsrc\b|\breturn\b|\bdiscard\b|\bloop\b|\bwhile\b/.test(bare)) return null;
  if (
    (bare.match(/\bfor\b/g) || []).length !==
    (bare.match(/\bfor \(var (\w+) = 0; \1 < \d{1,2}; \1\+\+\)/g) || []).length
  )
    return null;
  const fn = `
struct shA { g: vec3f, hz: f32, lh: f32, T: f32 };
fn shAir(fc: vec2f) -> shA {${body}return shA(g * on * 0.0796 * p.k.w, hz, shL, T);
}
fn shMix(c0: vec4f, g: vec3f, hz: f32, lh: f32) -> vec4f {
  var c = c0.rgb * (1.0 - hz) + p.hz.rgb * hz;
  if (lh > 0.0) {
    let yl = dot(c0.rgb, vec3f(0.2126, 0.7152, 0.0722)); let keep = p.k2.x * smoothstep(0.15, 1.2, yl);
    c = c * (1.0 - lh * (1.0 - keep)) + p.lc.rgb * lh;
  }
  return vec4f(min(c + g, vec3f(200.0)), c0.a);
}
`;
  const lo =
    head +
    fn +
    `
struct shO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(@builtin(position) fc: vec4f) -> shO {
  let q = min(vec2i(fc.xy) * ${K}, vec2i(p.res.xy) - 1); let A = shAir(vec2f(q) + 0.5);
  return shO(vec4f(A.g, A.T), vec4f(A.hz, A.lh, 0, 0));
}
`;
  const up =
    head +
    fn +
    `
@group(0) @binding(3) var shG: texture_2d<f32>;
@group(0) @binding(4) var shH: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy); let c0 = textureLoad(src, px, 0); let z = textureLoad(dep, px, 0);
  let nd = fc.xy * p.res.zw * vec2f(2, -2) + vec2f(-1, 1) - p.hz2.zw;
  let rl = length(p.f.xyz + p.r.xyz * nd.x * p.f.w * p.r.w + p.u.xyz * nd.y * p.f.w);
  let T = min(select(60.0, 0.05 / max(z, 1e-7), z > 0.0) * rl, 60.0);
  let b = px / ${K}; let f = vec2f(px - b * ${K}) / ${K}.0; let hi = vec2i(textureDimensions(shG)) - 1;
  var g = vec3f(0); var h = vec2f(0); var ws = 0.0;
  for (var k = 0; k < 4; k++) { let o = vec2i(k & 1, k >> 1); let c = min(b + o, hi);
    let w2 = mix(1.0 - f, f, vec2f(o)); let wb = w2.x * w2.y; if (wb <= 0.0) { continue; }
    let A = textureLoad(shG, c, 0); let e = abs(A.w - T) / max(T, 0.1);
    let w = wb * clamp(1.0 - e * 8.0, 0.0, 1.0);
    g += A.rgb * w; h += textureLoad(shH, c, 0).xy * w; ws += w;
  }
  if (ws < 0.2) { let A = shAir(fc.xy); return shMix(c0, A.g, A.hz, A.lh); }
  return shMix(c0, g / ws, h.x / ws, h.y / ws);
}
`;
  return { lo, up };
}

async function make(C) {
  const { d, mod, ub, format } = C,
    info = (SH.info.glow = {});
  const K = 2,
    src = glowCode(SEEN.get(mod), K);
  if (!src) {
    info.state = 'changed source';
    return null;
  }
  const ent = (n) =>
    [
      { buffer: { type: 'uniform' } },
      { texture: { sampleType: 'unfilterable-float' } },
      { texture: { sampleType: 'depth' } },
      { texture: { sampleType: 'unfilterable-float' } },
      { texture: { sampleType: 'unfilterable-float' } },
    ]
      .slice(0, n)
      .map((e, binding) => ({ binding, visibility: 2, ...e }));
  const L0 = d.createBindGroupLayout({ entries: ent(3) }),
    L1 = d.createBindGroupLayout({ entries: ent(5) });
  const rp = (code, l, lay, F) => {
    const module = compile(d, code, l);
    return d.createRenderPipelineAsync({
      label: 'speed-host-' + l,
      layout: d.createPipelineLayout({ bindGroupLayouts: [lay] }),
      vertex: { module, entryPoint: 'vq' },
      fragment: { module, entryPoint: 'fs', targets: F.map((format) => ({ format })) },
    });
  };
  const [pL, pU] = await Promise.all([
    rp(src.lo, 'glow-lo', L0, ['rgba16float', 'rg16float']),
    rp(src.up, 'glow-up', L1, [format]),
  ]);
  info.state = 1;
  let T = null,
    dead = false;
  const grp = (layout, res) =>
    d.createBindGroup({ layout, entries: res.map((resource, binding) => ({ binding, resource })) });
  const att = (view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
  return (e, F, s) => {
    if (dead || !SH.live || !flag('glowFast') || F.samples > 1 || F.w < 320 || F.h < 200) return false;
    try {
      if (!T || T.s !== s || T.z !== F.depth || T.w !== F.w || T.h !== F.h) {
        if (T) T.tex.forEach((t) => t.destroy());
        const size = [Math.ceil(F.w / K), Math.ceil(F.h / K)],
          tex = ['rgba16float', 'rg16float'].map((format) => d.createTexture({ size, format, usage: 20 })),
          v = tex.map((t) => t.createView());
        T = {
          s,
          z: F.depth,
          w: F.w,
          h: F.h,
          tex,
          ca: v.map(att),
          a: grp(L0, [{ buffer: ub }, s, F.depth]),
          b: grp(L1, [{ buffer: ub }, s, F.depth, ...v]),
        };
      }
    } catch (err) {
      dead = true;
      info.state = String(err && err.message);
      return false;
    }
    let p = e.beginRenderPass({ colorAttachments: T.ca });
    p.setPipeline(pL);
    p.setBindGroup(0, T.a);
    p.draw(3);
    p.end();
    p = e.beginRenderPass({ colorAttachments: [att(F.color)] });
    p.setPipeline(pU);
    p.setBindGroup(0, T.b);
    p.draw(3);
    p.end();
    return true;
  };
}

export function armGlow() {
  if (flag('glowFast'))
    SH.hooks.glow = (C) => {
      let f = null;
      make(C).then(
        (q) => {
          f = q;
        },
        (e) => {
          SH.info.glow = { state: 'off' };
          console.warn('speed host: glow skipped:', e && e.message);
        },
      );
      return (e, F, s) => (f ? f(e, F, s) : false);
    };
}
