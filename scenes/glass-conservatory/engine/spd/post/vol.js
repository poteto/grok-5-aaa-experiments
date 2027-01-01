import { COMMON_WGSL } from '../../shaders/common.js';
import { shader, tex, buffer, FULLSCREEN_VS } from '../../gpu.js';

const DIV = 4;

const BAKE =
  COMMON_WGSL +
  FULLSCREEN_VS +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> spdK: vec4f;
fn spdDepth(uv: vec2f) -> f32 {
  let z = textureLoad(shadowMap, clamp(vec2i(uv * F.ssvA.xy), vec2i(0), vec2i(F.ssvA.xy) - 1), 0, 0);
  return select(z * F.ssvB.y, 60000.0, z >= 0.9999);
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let uv = i.uv; let px = spdK.xy;
  let sm = vec2f((uv.x - F.ssvU.w) / dot(F.ssvU.xyz, F.ssvX.xyz), (uv.y - F.ssvV.w) / dot(F.ssvV.xyz, F.ssvY.xyz));
  let st = tnoise(sm * vec2f(0.5, 0.38));
  return vec4f(spdDepth(uv + px * vec2f(-0.3, -0.2)), spdDepth(uv + px * vec2f(0.3, -0.1)), spdDepth(uv + px * vec2f(0.0, 0.3)),
    mix(1.0, smoothstep(0.52, 0.62, st) * 2.5, spdK.z));
}`;

const TAPS =
  /if \(lt\.a > 0\.004\) \{\s*for \(var k = 0; k < 2; k\+\+\) \{\s*let u = t0 \+ a \+ dt \* \(f32\(k\) \+ j\) \* 0\.5; let c = c0 \+ cd \* u;\s*let v = ssvCmp\(c\.xy, c\.z\);\s*if \(v > 0\.0\) \{ let sm = s0 \+ sd \* u; let st = tnoise\(sm \* vec2f\(0\.5, 0\.38\)\);\s*visW \+= v \* mix\(1\.0, smoothstep\(0\.52, 0\.62, st\) \* 2\.5, V\.k\.w\); vis \+= v; \}\s*\}\s*\}/;

export function spdVolSource(code) {
  if (!TAPS.test(code)) return null;
  const binds = [...code.matchAll(/@group\(1\) @binding\((\d+)\)/g)].map((m) => +m[1]);
  if (!binds.length) return null;
  const at = Math.max(...binds) + 1;
  let s = code.replace(
    TAPS,
    () => `{
        for (var k = 0; k < 2; k++) {
          let u = t0 + a + dt * (f32(k) + j) * 0.5; let c = c0 + cd * u;
          let spdT = textureLoad(spdSun, clamp(vec2i(c.xy * spdDim), vec2i(0), vec2i(spdDim) - 1), 0);
          let v = dot(step(vec3f(c.z), spdT.xyz), vec3f(1.0 / 3.0));
          visW += v * spdT.w; vis += v;
        }
      }`,
  );
  let pre = 'let spdDim = vec2f(textureDimensions(spdSun));';
  const CL = 'if (vis > 0.0) { let ck = cloudSun(p); vis *= ck; visW *= ck; }';
  if (
    s.includes(CL) &&
    /fn cloudSun\(wp: vec3f\) -> f32 \{\s*let C = F\.ext\[1\]; if \(C\.w <= 0\.0\) \{ return 1\.0; \}\s*if \(C\.w > 1\.5\)/.test(
      s,
    ) &&
    s.includes('return 1.0 - cloudBand(F.ext[2], s + wob);') &&
    s.includes('let s = dot(g, C.xy) - C.z;') &&
    s.includes('return b.z * (1.0 - smoothstep(-1.0, 1.0, (abs(s - b.x) - b.y) * b.w));')
  ) {
    pre +=
      ' let spdCloud = F.ext[1].w > 0.0 && (F.ext[1].w > 1.5 || F.ext[2].w <= 0.0 || abs(F.ext[2].x + F.ext[1].z) - F.ext[2].y - 1.0 / max(F.ext[2].w, 1e-6) < 2000.0);';
    s = s.replace(CL, 'if (spdCloud) { let ck = cloudSun(p); vis *= ck; visW *= ck; }');
  }
  const g = /fn gustCarry\(p: vec3f, t: f32\) -> vec3f \{ var o = vec3f\(0\.0\);\n([\s\S]*?)\nreturn o; \}/.exec(s);
  if (g && s.includes('gustCarry(p, tm)')) {
    const body = g[1].replace(
      /\{ (let d = vec3f\([^)]*\); let s = [^;]*; let a = max\(t - (-?[\d.]+) - )/g,
      'if (t > $2) { $1',
    );
    s =
      s.replace('gustCarry(p, tm)', 'spdGust(p, tm)') +
      `\nfn spdGust(p: vec3f, t: f32) -> vec3f { var o = vec3f(0.0);\n${body}\nreturn o; }\n`;
  }
  const A = 'var acc = vec3f(0.0); var od = 0.0;';
  if (!s.includes(A)) return null;
  s = s.replace(A, A + ' ' + pre);
  return s + `\n@group(1) @binding(${at}) var spdSun: texture_2d<f32>;\n`;
}

export function spdVol(stage) {
  const init = stage.init,
    run = stage.run;
  return {
    ...stage,
    init(k) {
      const { pc, r, mk, HDR } = k;
      if (r.opts?.tune?.spd_vol === 0) return init(k);
      let own = null;
      init({
        ...k,
        mk: (name, code, ...a) => {
          if (name === 'vol') own = [name, code, ...a];
          return mk(name, code, ...a);
        },
      });
      const S = (pc.spdVol = { to: {}, map: null, key: null, pipe: null });
      const take = (name, code, fmts, blend) => {
        if (blend || !/@group\(1\)/.test(code)) return;
        const src = spdVolSource(code);
        if (!src) return;
        const n0 = pc.jobs.length,
          to = 'spd_' + name;
        mk(to, src, fmts || HDR);
        for (let i = n0; i < pc.jobs.length; i++) pc.jobs[i] = pc.jobs[i].catch(() => {});
        S.to[name] = to;
      };
      if (own) take(...own);
      const later = pc.mk;
      pc.mk = (name, code, fmts, blend) => {
        later(name, code, fmts, blend);
        if (name !== 'vol' && /ssvCmp\(c\.xy, c\.z\)/.test(code) && TAPS.test(code)) take(name, code, fmts, blend);
      };
      const d = r.device;
      S.bl = d.createBindGroupLayout({
        entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }],
      });
      const m = shader(d, BAKE, 'spdSunBake');
      pc.jobs.push(
        d
          .createRenderPipelineAsync({
            label: 'spdSunBake',
            layout: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, S.bl] }),
            vertex: { module: m, entryPoint: 'vsFull' },
            fragment: { module: m, entryPoint: 'fs', targets: [{ format: HDR }] },
          })
          .then(
            (p) => {
              S.pipe = p;
            },
            () => {},
          ),
      );
    },
    run(k) {
      const { pc, r } = k,
        S = pc.spdVol;
      if (!S || k.skip || S.off) return run(k);
      const route = pc.gradeRoute?.vol;
      if (route && route.ok === undefined && pc.P[route.to]?.pipe)
        route.ok = pc.P[route.to].names.every(
          (n) => n === 'P' || n === 'sm' || route.res[n] || ['cz', 'nz', 'fld', 'lit', 'V'].includes(n),
        );
      const name = route && route.ok !== false && pc.P[route.to]?.pipe ? route.to : 'vol';
      const to = S.to[name];
      if (!to || !pc.P[to]?.pipe || !bake(S, pc, r)) return run(k);
      const pass = pc.pass;
      pc.pass = (enc, n, target, res, load) =>
        n === 'vol'
          ? pass.call(
              pc,
              enc,
              to,
              target,
              { ...res, ...(route && name !== 'vol' ? route.res : null), spdSun: S.map },
              load,
            )
          : pass.call(pc, enc, n, target, res, load);
      try {
        run(k);
      } finally {
        if (Object.getPrototypeOf(pc).pass === pass) delete pc.pass;
        else pc.pass = pass;
      }
    },
  };
}

function bake(S, pc, r) {
  const sh = r.shadows,
    fit = sh?.fit,
    src = sh?.textures?.[0];
  if (!S.pipe || !fit || !src) return false;
  if (S.key === src && S.map) return true;
  const d = r.device,
    w = Math.ceil(fit.W / DIV),
    h = Math.ceil(fit.H / DIV);
  S.map?.destroy();
  S.map = tex(d, w, h, 'rgba16float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, {
    label: 'spd-sun',
  });
  S.map.v = S.map.createView();
  const ub = buffer(d, new Float32Array([1 / w, 1 / h, pc.set.mstri ?? 1, 0]), GPUBufferUsage.UNIFORM);
  const enc = d.createCommandEncoder(),
    p = enc.beginRenderPass({ colorAttachments: [{ view: S.map.v, loadOp: 'clear', storeOp: 'store' }] });
  p.setPipeline(S.pipe);
  p.setBindGroup(0, r.frameBG);
  p.setBindGroup(1, d.createBindGroup({ layout: S.bl, entries: [{ binding: 0, resource: { buffer: ub } }] }));
  p.draw(3);
  p.end();
  d.queue.submit([enc.finish()]);
  ub.destroy();
  S.key = src;
  return true;
}
