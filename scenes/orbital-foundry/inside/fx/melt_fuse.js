//
//
//
import { STYLE } from './melt_model.js';
import { shadeCode, rayCode, splashShader } from './melt_shade.js';

export const FUSE_SPLASH = 64,
  FUSE_ROWS = 10 + 33; //
export const FUSE_TARGETS = ['rgba16float', 'rgba16float', 'rgba16float', 'rg16float'].map((format) => ({ format }));

const bare = (s) => s.replace(/\/\/.*$/gm, '');
function close(s, i) {
  let d = 0;
  for (; i < s.length; i++) {
    if (s[i] === '{') d++;
    else if (s[i] === '}' && !--d) return i;
  }
  return -1;
}
//
function decls(s) {
  const out = [];
  let f = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{') {
      i = close(s, i);
      if (i < 0) return null;
      if (s[i + 1] === ';') i++;
    } else if (s[i] !== ';') continue;
    const t = s.slice(f, i + 1).trim();
    f = i + 1;
    const n = /(?:^|[\s)>])(?:fn|struct|const|alias|override|var(?:<[^>]*>)?)\s+(\w+)/.exec(t);
    if (!n) return null;
    out.push([n[1], t]);
  }
  return out;
}
const plain = (src, entry, as) =>
  src.replace(
    new RegExp(`@(?:vertex|fragment)\\s+fn ${entry}\\(([^{]*?)\\)\\s*->`),
    (_, a) => `fn ${as}(${a.replace(/@builtin\([^)]*\)\s*/g, '')}) ->`,
  );
const cutFn = (src, entry) => {
  const m = new RegExp(`@fragment\\s+fn ${entry}\\(`).exec(src);
  if (!m) return src;
  const e = close(src, src.indexOf('{', m.index));
  return src.slice(0, m.index) + src.slice(e + 1);
};

const vertexOk = (s, f) =>
  new RegExp(
    `@vertex\\s+fn ${f}\\(\\s*@builtin\\(vertex_index\\)\\s*\\w+\\s*:\\s*u32\\s*,\\s*@builtin\\(instance_index\\)\\s*\\w+\\s*:\\s*u32\\s*,?\\s*\\)`,
  ).test(s);

//
export function fusedCode(style) {
  try {
    return build(style);
  } catch {
    return null;
  }
}
//
function build(style) {
  let ray = bare(shadeCode(style) + rayCode(style));
  const gm = /@fragment\s+fn gs\(\s*\w+\s*:\s*(\w+)\s*\)/.exec(ray),
    qv =
      gm &&
      new RegExp(
        `struct ${gm[1]}\\s*\\{\\s*@builtin\\(position\\)\\s*(\\w+)\\s*:\\s*vec4f\\s*,\\s*@location\\(\\d+\\)\\s*@interpolate\\(flat\\)\\s*(\\w+)\\s*:\\s*u32\\s*,?\\s*\\}`,
      ).exec(ray);
  if (
    !qv ||
    !vertexOk(ray, 'vs') ||
    !/fn rayAt\(/.test(ray) ||
    !/struct GOutZ\s*\{[^}]*\bc: vec4f[^}]*\bn: vec4f[^}]*\bm: vec4f[^}]*frag_depth\)\s*z:/.test(ray) ||
    /@(vertex|fragment)\s+fn (?!(vs|fs|gs)\b)/.test(ray)
  )
    return null;
  ray = plain(plain(cutFn(ray, 'fs'), 'vs', 'vs_'), 'gs', 'gs_');
  let spl = '',
    fields = '',
    sV = '',
    sF = '';
  if (STYLE[style]?.hot) {
    const R = decls(ray),
      all = decls(bare(splashShader(style)));
    if (!R || !all || !R.some((d) => d[0] === 'GOut')) return null;
    const have = new Map(R),
      ids = (t) => t.match(/(?<![.\w])[A-Za-z_]\w*/g) || [];
    //
    const ren = new Set(all.filter(([n, t]) => have.get(n) !== t).map((d) => d[0]));
    for (let k = -1; k !== ren.size;) {
      k = ren.size;
      for (const [n, t] of all) if (!ren.has(n) && ids(t).some((w) => ren.has(w))) ren.add(n);
    }
    const own = all.filter(([n]) => ren.has(n));
    if (own.some(([, t]) => /@group/.test(t))) return null;
    if (
      own.some(
        ([, t]) => /^struct/.test(t) && [...t.slice(t.indexOf('{')).matchAll(/(\w+)\s*:/g)].some((m) => ren.has(m[1])),
      )
    )
      return null;
    const re = (n) => (ren.has(n) && !['svs', 'sfs', 'sgs'].includes(n) ? 'fzs_' + n : n);
    spl = own.map((d) => d[1].replace(/(?<![.\w])([A-Za-z_]\w*)/g, re)).join('\n');
    const sg = /@fragment\s+fn sgs\(\s*\w+\s*:\s*(\w+)\s*\)\s*->\s*GOut\s*\{/.exec(spl);
    const sm = sg && new RegExp(`struct ${sg[1]}\\s*\\{([^}]*)\\}`).exec(spl),
      pn = sm && /@builtin\(position\)\s*(\w+)/.exec(sm[1]);
    if (!pn || !vertexOk(spl, 'svs')) return null;
    spl = plain(plain(cutFn(spl, 'sfs'), 'svs', 'svs_'), 'sgs', 'sgs_');
    const F = [...sm[1].matchAll(/@location\(\d+\)(\s*@interpolate\([^)]*\))?\s*(\w+)\s*:\s*(\w+)/g)];
    if (!F.length || F.length > 14 || F.length !== sm[1].split('@location').length - 1) return null;
    fields = F.map((f, i) => `@location(${i + 1})${f[1] || ''} f${i}: ${f[3]}, `).join('');
    sV = `if (ii >= ${FUSE_SPLASH}u) { let s = svs_(vi, ii - ${FUSE_SPLASH}u); o.pos = s.${pn[1]}; o.id = 0xffffffffu; ${F.map((f, i) => `o.f${i} = s.${f[2]};`).join(' ')} return o; }`;
    sF = `fn fz_s(v: FzV) -> GOut { var a: ${sg[1]}; ${F.map((f, i) => `a.${f[2]} = v.f${i};`).join(' ')} a.${pn[1]} = v.pos; return sgs_(a); }`;
  }
  return (
    ray +
    '\n' +
    spl +
    /* wgsl */ `
struct FzU { vpNJ: mat4x4f, prevVp: mat4x4f, camDelta: vec4f, misc: vec4f, mv: array<vec4f, 33> }
@group(1) @binding(0) var<uniform> fz: FzU;
struct FzV { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) id: u32, ${fields}}
struct FzO { @location(0) c: vec4f, @location(1) n: vec4f, @location(2) m: vec4f, @location(3) v: vec4f, @builtin(frag_depth) z: f32 }
@vertex fn fz_vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> FzV {
  var o: FzV; ${sV}
  let q = vs_(vi, ii); o.pos = q.${qv[1]}; o.id = q.${qv[2]}; return o;
}
${sF}
@fragment fn fz_fs(v: FzV) -> FzO {
  var o: GOut; var z = v.pos.z;
  ${sF ? 'if (v.id == 0xffffffffu) { o = fz_s(v); } else' : ''} {
    var q: ${gm[1]}; q.${qv[1]} = v.pos; q.${qv[2]} = v.id; let r = gs_(q); o = GOut(r.c, r.n, r.m); z = r.z;
  }
  if (o.c.a < 0.5) { discard; }
  //                                                
  let pos = rayAt(v.pos.xy); let p = pos * ((fz.misc.x / max(z, 1e-9)) / max(dot(pos, g.fwd.xyz), 1e-6));
  let vd = -pos; var nn = normalize(o.n.xyz + vec3f(0, 1e-6, 0)); nn = normalize(nn + vd * max(0.08 - dot(nn, vd), 0.0));
  let mv = fz.mv[clamp(i32(o.c.a + 0.5) - 1, 0, 32)];
  let a = fz.vpNJ * vec4f(p, 1); let b = fz.prevVp * vec4f(p - mv.xyz + fz.camDelta.xyz, 1);
  var m = vec2f(0); if (fz.camDelta.w < 0.5 && a.w > 0.0 && b.w > 0.0) { m = clamp((b.xy / b.w - a.xy / a.w) * vec2f(0.5, -0.5), vec2f(-4), vec2f(4)); }
  return FzO(vec4f(max(o.c.rgb, vec3f(0)), mv.w), vec4f(nn, clamp(o.n.w, 0.03, 1.0)), vec4f(o.m.rgb, saturate(o.m.a)), vec4f(m, 0, 0), z);
}`
  );
}

//
export async function fusePipeline(device, code, bgl, depthStencil) {
  const lay = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }],
  });
  const module = device.createShaderModule({ code, label: 'melt-fused' });
  const pipe = await device.createRenderPipelineAsync({
    label: 'melt-fused',
    layout: device.createPipelineLayout({ bindGroupLayouts: [bgl, lay] }),
    vertex: { module, entryPoint: 'fz_vs' },
    fragment: { module, entryPoint: 'fz_fs', targets: FUSE_TARGETS },
    depthStencil,
  });
  const d = new Float32Array(FUSE_ROWS * 4),
    buf = device.createBuffer({ size: d.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const bg = device.createBindGroup({ layout: lay, entries: [{ binding: 0, resource: { buffer: buf } }] });
  return {
    pipe,
    buf,
    set(pass, L, motion) {
      const c = L.cam;
      d.set(c.viewProjNJ, 0);
      d.set(c.prevViewProj, 16);
      d.set([c.camDelta[0], c.camDelta[1], c.camDelta[2], L.reset ? 1 : 0, c.near], 32);
      d.set(motion, 40);
      device.queue.writeBuffer(buf, 0, d);
      pass.setBindGroup(1, bg);
    },
  };
}
