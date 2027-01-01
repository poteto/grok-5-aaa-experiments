export const f = (x) => {
  const s = (+x).toPrecision(9);
  return /[.e]/.test(s) ? s : s + '.0';
};
export const v2 = (a) => `vec2f(${f(a[0])}, ${f(a[1])})`;
export const v3 = (a) => `vec3f(${f(a[0])}, ${f(a[1])}, ${f(a[2])})`;

export function chartWGSL(c) {
  const m = c.meta;
  if (c.kind === 'formation') {
    const st = m.W / m.mw,
      hw0 = m.a0 + m.a1 * m.d0;
    return `const LR = ${v2(c.right)}; const LF = ${v2(c.fwd)}; const LO = ${v2(m.P)};
fn lWorld(g: vec2f) -> vec2f {
  let hw = ${f(hw0)} * exp((g.y + 0.5) * ${f(st / m.kc)}); let d = (hw - ${f(m.a0)}) / ${f(m.a1)}; let a = ((g.x + 0.5) / ${f(m.mw)} * 2.0 - 1.0) * hw;
  return LO + LR * a + LF * d;
}
fn lGrid(p: vec2f) -> vec2f {
  let q = p - LO; let d = dot(q, LF); let a = dot(q, LR); let hw = max(${f(m.a0)} + ${f(m.a1)} * d, 0.01);
  return vec2f((a / hw + 1.0) * 0.5 * ${f(m.mw)} - 0.5, log(hw / ${f(hw0)}) / ${f(st / m.kc)} - 0.5);
}
fn lCell(g: vec2f) -> vec2f {
  let hw = ${f(hw0)} * exp((g.y + 0.5) * ${f(st / m.kc)}); return vec2f(2.0 * hw / ${f(m.mw)}, hw / ${f(m.a1)} * ${f(st / m.kc)});
}
fn lUV(g: vec2f) -> vec2f { return (g + 0.5) * ${v2([st / m.W, st / m.H])}; }`;
  }
  if (c.kind !== 'patch') throw new Error('unknown chart kind ' + c.kind);
  const sx = m.W / (m.nx - 1),
    sf = m.D / (m.nf - 1);
  return `const LR = ${v2(c.right)}; const LF = ${v2(c.fwd)}; const LO = ${v2(m.o)};
fn lWorld(g: vec2f) -> vec2f { let l = ${v2([m.x0, m.f0])} + g * ${v2([sx, sf])}; return LO + LR * l.x + LF * l.y; }
fn lGrid(p: vec2f) -> vec2f { let q = p - LO; return (vec2f(dot(q, LR), dot(q, LF)) - ${v2([m.x0, m.f0])}) / ${v2([sx, sf])}; }
fn lCell(g: vec2f) -> vec2f { return ${v2([sx, sf])}; }
fn lUV(g: vec2f) -> vec2f { return g / ${v2([m.nx - 1, m.nf - 1])}; }`;
}

export function parseShader(d) {
  const vs = d.vs || 'vs',
    fs = d.fs || 'fs';
  const mv = new RegExp(`@vertex\\s+fn\\s+${vs}\\s*\\(((?:[^()]|\\([^()]*\\))*)\\)\\s*->\\s*(\\w+)`).exec(d.code);
  const mf = new RegExp(
    `@fragment\\s+fn\\s+${fs}\\s*\\(\\s*(\\w+)\\s*:\\s*(\\w+)\\s*,?\\s*\\)\\s*->\\s*SurfaceOut`,
  ).exec(d.code);
  if (!mv || !mf || mv[2] !== mf[2]) throw new Error('unrecognised shader in ' + d.name);
  const args = [...mv[1].matchAll(/@location\((\d+)\)\s*(\w+)\s*:\s*(\w+)/g)].map((a) => ({
    loc: +a[1],
    name: a[2],
    type: a[3],
  }));
  if (
    args.length < 2 ||
    args.length > 3 ||
    args[0].type !== 'vec3f' ||
    !/^vec[34]f$/.test(args[1].type) ||
    (args[2] && args[2].type !== 'vec2f')
  )
    throw new Error('unrecognised vertex inputs in ' + d.name);
  const ms = new RegExp(`struct\\s+${mv[2]}\\s*\\{([^}]*)\\}`).exec(d.code);
  if (!ms) throw new Error('no varying struct');
  const fields = ms[1]
    .replace(/\/\/.*$/gm, '')
    .split(/,(?![^(]*\))/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const q = /^([\s\S]*?)\s*(\w+)\s*:\s*(\w+)$/.exec(x);
      if (!q) throw new Error('bad varying ' + x);
      return { attr: q[1], name: q[2], type: q[3] };
    });
  const clip = fields.find((q) => /position/.test(q.attr));
  if (!clip) throw new Error('no clip position');
  const used = fields.map((q) => +(/@location\((\d+)\)/.exec(q.attr) || [0, -1])[1]);
  const free = Math.max(...used) + 1;
  if (free > 12) throw new Error('too many varyings');
  if (!/(?<![\w.])shade\s*\(/.test(d.code)) throw new Error('shader does not call shade()');
  let code = d.code
    .replace(mv[0], `fn l_ovs(${args.map((a) => `${a.name}: ${a.type}`).join(', ')}) -> ${mv[2]}`)
    .replace(mf[0], `fn l_ofs(${mf[1]}: ${mf[2]}) -> SurfaceOut`);
  code = code.replace(/(?<![\w.])shade\s*\(/g, 'l_shade(');
  const call = `l_ovs(${args.map((a, i) => (i === 0 ? 'p' : i === 1 ? (a.type === 'vec4f' ? 'vec4f(n, w)' : 'n') : 'uv')).join(', ')})`;
  const glue = `
struct LV { ${fields.map((q) => `${q.attr} ${q.name}: ${q.type}`).join(', ')}, @location(${free}) lx: vec4f, @location(${free + 1}) ly: vec4f, @location(${free + 2}) lz: vec4f };
fn lWrap(base: vec3f, p: vec3f, n: vec3f, w: f32, uv: vec2f, x: vec4f, y: vec4f, z: vec4f) -> LV {
  let q = base; var o = lCall(q, n, w, uv); o.${clip.name} = toClip(p);
  return LV(${fields.map((q) => 'o.' + q.name).join(', ')}, x, y, z);
}
fn lCall(p: vec3f, n: vec3f, w: f32, uv: vec2f) -> ${mv[2]} { return ${call}; }
var<private> lX: vec4f; var<private> lY: vec4f; var<private> lZ: vec4f;
@fragment fn l_fs(i: LV) -> SurfaceOut { lX = i.lx; lY = i.ly; lZ = i.lz; return l_ofs(${mv[2]}(${fields.map((q) => 'i.' + q.name).join(', ')})); }
`;
  return { code, glue, args };
}

export function detailWGSL(det, DN) {
  const dl = (i) => det[i] || { size: 1, rot: 0 };
  const r = (i) => v2([Math.cos(dl(i).rot || 0), Math.sin(dl(i).rot || 0)]);
  return `const LND = ${det.length};
fn lDUV(p: vec2f, i: i32) -> vec2f {
  var R = array<vec3f, 3>(${[0, 1, 2].map((i) => `vec3f(${r(i)}, ${f(1 / dl(i).size)})`).join(', ')});
  let q = R[i]; return vec2f(dot(p, q.xy), dot(p, vec2f(-q.y, q.x))) * q.z;
}
fn lDTex(i: i32) -> f32 { var R = array<f32, 3>(${[0, 1, 2].map((i) => f(dl(i).size / DN)).join(', ')}); return R[i]; }`;
}

export const SLOPE_WGSL = `
fn lEnc(g: vec2f) -> vec2f { let n = normalize(vec3f(g.x, 1.0, g.y)); return (n.xz * 127.0 + 128.0) / 255.0; }
fn lDec(e: vec2f) -> vec2f { let n = (e * 255.0 - 128.0) / 127.0; return n / sqrt(max(1.0 - dot(n, n), 0.06)); }`;
