//
//
//
export const STATIONS = 6,
  ENV_N = 4; //
//
function bodyOf(C, name) {
  const m = new RegExp(`fn\\s+${name}\\s*\\([^)]*\\)[^{]*\\{`).exec(C);
  if (!m) return '';
  let i = m.index + m[0].length,
    d = 1;
  const s = i;
  for (; i < C.length && d; i++) d += C[i] === '{' ? 1 : C[i] === '}' ? -1 : 0;
  return C.slice(s, i - 1);
}
//
function leanShadow(C) {
  const near = bodyOf(C, 'litDynNear'),
    N = /vec2i\(\(c\.xy \+ o \* tx\) \* ([0-9.]+)\)/.exec(near)?.[1];
  if (
    !N ||
    !['litNearW', 'litDynFar', 'objShadow1', 'smUV'].every((k) => has(C, k)) ||
    !/SUN_RAD/.test(near) ||
    !near.includes('frame.sm3Info.y')
  )
    return '';
  return `fn rlNear(p: vec3f, n: vec3f) -> f32 {
  let ts = frame.sm3Info.x; let tx = 1.0 / ${N};
  let c = smUV(frame.sm3, p + n * max(ts * 1.5, 0.012)); let z = min(c.z, 1.0) - max(ts * 1.5, 0.01) / frame.sm3Info.y;
  let r = clamp(max(1.2 * SUN_RAD, length(p - frame.camPos.xyz) * 0.0006) / ts, 1.6, 10.0) * tx;
  let a = fract(52.9829189 * fract(dot(floor(c.xy * ${N}) + p.xz * 91.0, vec2f(0.06711056, 0.00583715))) + frame.sunDir.w * 0.618034) * 6.2832;
  let o = vec2f(cos(a), sin(a)) * r; let q = vec2f(-o.y, o.x);
  return 0.2 * (textureSampleCompareLevel(tDyn, sCmp, c.xy, 1, z) + textureSampleCompareLevel(tDyn, sCmp, c.xy + o, 1, z) + textureSampleCompareLevel(tDyn, sCmp, c.xy - o * 0.75, 1, z)
    + textureSampleCompareLevel(tDyn, sCmp, c.xy + q * 0.85, 1, z) + textureSampleCompareLevel(tDyn, sCmp, c.xy - q * 0.55, 1, z));
}
fn rlDyn(p: vec3f, n: vec3f) -> f32 {
  if (frame.smInfo.w < 0.5) { return 1.0; }
  let w = litNearW(p); var nr = 1.0; if (w > 0.0) { nr = rlNear(p, n); if (w >= 1.0) { return nr; } }
  let f = litDynFar(smUV(frame.sm2, p + n * frame.smInfo.z * 1.5)); if (w > 0.0) { return mix(f, nr, w); } return f;
}`;
}

const has = (code, f) => new RegExp(`fn\\s+${f}\\s*\\(`).test(code || '');

export async function makeLight(ctx, types, base, rigBuf, on) {
  const C = ctx.commonWGSL || '';
  const lit = on && has(C, 'trainBounce') && has(C, 'trainEnvGain') && has(C, 'trainRim');
  const split = has(C, 'objShadow') && has(C, 'dynShadow');
  const steam = has(C, 'steamShadow');
  const bounce = (p, n) => (lit ? `trainBounce(${p}, ${n})` : 'vec3f(0.0)');
  const gain = (p, F) => (lit ? `trainEnvGain(${p}, ${F})` : '1.0');
  const sunFn = `fn rlSunFull(p: vec3f) -> f32 { var v = terrainSunVis(p); if (v > 0.0) { v *= sunAtt(p); } return v; }`;
  //
  const body = (name) => bodyOf(C, name);
  const raw = body('sunVisRaw');
  const direct =
    split &&
    /=\s*t\s*\*\s*objShadow\(p, n\) \* dynShadow\(p, n\)/.test(raw) &&
    (!steam || raw.includes('steamShadow(p)'));
  const lean = direct && ctx.quality !== 'ref' && +(ctx.param?.('trainlean', 1) ?? 1) ? leanShadow(C) : '';
  const sun = direct
    ? `${lean}\nfn rlSun(p: vec3f, n: vec3f, e: f32) -> f32 { var v = e * ${lean ? 'rlDyn' : 'dynShadow'}(p, n); if (v > 0.0) { ${lean ? '' : 'v *= objShadow(p, n);'} ${steam ? 'if (v > 0.0) { v *= steamShadow(p); }' : ''} } return v; }`
    : `fn rlSun(p: vec3f, n: vec3f, e: f32) -> f32 { return sunVis(p, n); }`;
  //
  const so = (dz, h) =>
    lean
      ? `((objShadow1(p + Z * ${dz} + Y * ${h}) + objShadow1(p + Z * ${dz} + Y * ${h} + X * 0.6) + objShadow1(p + Z * ${dz} + Y * (${h} + 0.6) - X * 0.6)) / 3.0)`
      : '1.0';
  const sig = 'fn rlRim(p: vec3f, v: vec3f, n: vec3f, r: f32, ao: f32, F0: Field, E: RlEnv, w: f32) -> vec3f';
  const rb = lit ? body('trainRim') : '';
  //
  let reuse = rb
    .replace(/\brough\b/g, 'r')
    .replace(/let F = field\(p\);/, 'let F = F0;')
    .replace('terrainSunVis(p)', 'E.sun');
  if (
    !reuse.includes('F0') ||
    !reuse.includes('E.sun') ||
    /let (w|E|r)\b/.test(reuse) ||
    !/trainRim\s*\(\s*p: vec3f, n: vec3f, v: vec3f, rough: f32, ao: f32\s*\)/.test(C)
  )
    reuse = '';
  const rim = !lit
    ? `${sig} { return vec3f(0.0); }`
    : reuse
      ? `${sig} { if (w <= 0.0 || dot(n, v) > 0.85) { return vec3f(0.0); } ${reuse} }`
      : `${sig} { if (w <= 0.0) { return vec3f(0.0); } return trainRim(p, n, v, r, ao); }`;
  const head = `struct RlEnv { sun: f32, gain: f32, bounce: vec3f, bdir: vec3f };\n${sunFn}\n${sun}\n${rim}\n`;
  const fb = ctx.engine?.mainView?.bg;
  let cache = null;
  if (fb && ctx.frameBGL && ctx.shader && +(ctx.param?.('traincache', 1) ?? 1)) {
    try {
      const d = ctx.device,
        n = types.length * STATIONS;
      const lens = types.map((T, i) => `case ${i}u: { o = vec2f(${base[i]}.0, ${(-T.length).toFixed(2)}); }`).join(' ');
      const code =
        C +
        /* wgsl */ `
struct RlB { m0: vec4f, m1: vec4f, m2: vec4f, r: array<vec4f, 5> };
@group(1) @binding(0) var<storage, read> rb: array<RlB>;
@group(1) @binding(1) var<storage, read_write> ro: array<vec4f>;
${sunFn}
@compute @workgroup_size(32) fn cs(@builtin(global_invocation_id) g: vec3u) {
  let k = g.x; if (k >= ${n}u) { return; }
  var o = vec2f(0.0); switch k / ${STATIONS}u { ${lens} default: {} }
  let B = rb[u32(o.x)]; let x = mix(0.0, o.y, f32(k % ${STATIONS}u) / ${STATIONS - 1}.0);
  let X = vec3f(B.m0.x, B.m1.x, B.m2.x); let Y = vec3f(B.m0.y, B.m1.y, B.m2.y); let Z = vec3f(B.m0.z, B.m1.z, B.m2.z);
  let p = vec3f(B.m0.w, B.m1.w, B.m2.w) + X * x;
  let s = rlSunFull(p + Y * 2.5);
  // verge bounce on each side, for a receiver facing it fully at 1 m height
  let b0 = ${bounce('p + Z * 1.4 + Y', 'Z')} / 0.84; let b1 = ${bounce('p - Z * 1.4 + Y', '-Z')} / 0.84;
  let q = p + Y * 2.0; ${lit ? 'let F = field(q);' : ''}
  ro[k * 4u] = vec4f(b0, s); ro[k * 4u + 1u] = vec4f(b1, ${gain('q', 'F')}); ro[k * 4u + 2u] = vec4f(Z, -o.y);
  ro[k * 4u + 3u] = vec4f(${so(1.5, 0.8)}, ${so(1.5, 3.0)}, ${so(-1.5, 0.8)}, ${so(-1.5, 3.0)});
}`;
      const mod = await ctx.shader(code, 'train-light', true); //
      const lay = d.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: 4, buffer: { type: 'read-only-storage' } },
          { binding: 1, visibility: 4, buffer: { type: 'storage' } },
        ],
      });
      const pipe = await d.createComputePipelineAsync({
        layout: d.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, lay] }),
        compute: { module: mod, entryPoint: 'cs' },
      });
      const out = d.createBuffer({ size: n * ENV_N * 16, usage: GPUBufferUsage.STORAGE });
      const bindTo = (b) =>
        d.createBindGroup({
          layout: lay,
          entries: [
            { binding: 0, resource: { buffer: b } },
            { binding: 1, resource: { buffer: out } },
          ],
        });
      let bg = bindTo(rigBuf);
      cache = {
        out,
        rebind(b) {
          bg = bindTo(b);
        },
        run(e) {
          const c = e.beginComputePass();
          c.setPipeline(pipe);
          c.setBindGroup(0, ctx.engine.mainView.bg);
          c.setBindGroup(1, bg);
          c.dispatchWorkgroups(Math.ceil(n / 32));
          c.end();
        },
      };
    } catch (e) {
      console.warn('train: per-pixel light', e?.message || e);
      cache = null;
    }
  }
  const env = cache
    ? `@group(1) @binding(8) var<storage, read> renv: array<vec4f>;
fn rlEnv(v: u32, p: vec3f, vp: vec3f) -> RlEnv {
  let b = v * ${STATIONS * 4}u; let A = renv[b + 2u]; let f = clamp(-vp.x / A.w, 0.0, 1.0) * ${STATIONS - 1}.0; let k = b + min(u32(f), ${STATIONS - 2}u) * 4u; let w = f - f32(min(u32(f), ${STATIONS - 2}u));
  let a = mix(renv[k], renv[k + 4u], w); let c = mix(renv[k + 1u], renv[k + 5u], w); let o = mix(renv[k + 3u], renv[k + 7u], w);
  let sg = select(-1.0, 1.0, vp.z >= 0.0); let h = max(vp.y, 0.0);
  var E: RlEnv; let oo = select(o.zw, o.xy, sg > 0.0); E.sun = a.w * mix(oo.x, oo.y, smoothstep(1.0, 3.2, h)); E.gain = c.w; E.bdir = normalize(A.xyz * sg * 0.8 - vec3f(0.0, 0.6, 0.0));
  E.bounce = select(c.rgb, a.rgb, sg > 0.0) * (1.35 / (1.0 + 0.3 * h + 0.05 * h * h)) * smoothstep(0.2, 1.3, abs(vp.z));
  return E;
}`
    : `fn rlEnv(v: u32, p: vec3f, vp: vec3f) -> RlEnv {
  var a = array<u32, ${base.length}>(${base.map((b) => b + 'u').join(', ')}); let R = bn[a[v]];
  var E: RlEnv; E.sun = rlSunFull(p + vec3f(0.0, 2.5 - vp.y, 0.0)); ${lean ? 'if (E.sun > 0.0) { E.sun *= objShadow1(p); }' : ''}
  let Z = rlXd(R, vec3f(0, 0, select(-1.0, 1.0, vp.z >= 0.0)));
  E.gain = ${lit ? gain('p', 'field(p)') : '1.0'}; E.bdir = normalize(Z * 0.8 - vec3f(0, 0.6, 0)); E.bounce = ${bounce('p', 'E.bdir')} / 0.95;
  return E;
}`;
  return { code: head + env, cache, lit };
}
