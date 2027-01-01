import { DK_WGSL, DK_TAA } from './detail-keep.js';

export const TAA = {
  keep: 0.86,
  keepMove: 0.8,
  keepStill: 0.95,
  nmax: 16,
  filt: 6,
  gamma: 0.9,
  gammaMove: 0.85,
  gammaStill: 1.6,
  sharpen: 0.08,
  lobe: 0.55,
  lobeAdapt: 0.08,
  contrastCut: 0.12,
};

export const TAAU = {
  keep: 0.9,
  keepMove: 0.86,
  keepStill: 0.97,
  nmax: 24,
  filt: 6,
  gamma: 1.6,
  gammaMove: 1.25,
  gammaStill: 2.2,
  contrastCut: 0.05,
  sharpen: 0.15,
};

Object.assign(TAA, DK_TAA);

const UNI = /* wgsl */ `
struct p_TU { res: vec4f, outr: vec4f, jit: vec4f, k: vec4f, m: vec4f, x: vec4f, y: vec4f, z: vec4f };
@in uniform p_u: p_TU;`;

export const prepShader = (host) =>
  host +
  UNI +
  /* wgsl */ `
@in texD p_dep; @out tex p_mo: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let ip = vec2i(id.xy); if (any(id.xy >= vec2u(p_u.res.xy))) { return; }
  let d = textureLoad(p_dep, ip, 0); let ob = p_objMotion(ip);
  var m = vec2f(0);
  if (p_u.z.w < 0.5) {
    m = select(p_camMotion((vec2f(ip) + 0.5) * p_u.res.zw * vec2f(2, -2) + vec2f(-1, 1) - p_u.x.yz, d), ob.xy, ob.z > 0.5);
  }
  textureStore(p_mo, ip, vec4f(clamp(m, vec2f(-2), vec2f(2)), min(p_linZ(d), 60000.0), ob.z));
}`;

const gather = () => {
  const X = 'xyz';
  let s = `let oc = vec2f(c) + 0.5 - sp; let ox = oc.x + vec3f(-1, 0, 1); let oy = oc.y + vec3f(-1, 0, 1);
  let kx = exp2(-kf * ox * ox); let ky = exp2(-kf * oy * oy); let qx = exp2(-3.3 * ox * ox); let qy = exp2(-3.3 * oy * oy);
  wa = dot(kx, vec3f(1)) * dot(ky, vec3f(1)); ww = dot(qx, vec3f(1)) * dot(qy, vec3f(1));\n`;
  for (let j = 0; j < 3; j++) {
    s += '  { var ra = vec3f(0); var rw = vec3f(0);\n';
    for (let i = 0; i < 3; i++)
      s += `    { let s = p_enc(textureLoad(p_cur, clamp(c + vec2i(${i - 1}, ${j - 1}), vec2i(0), mx), 0).rgb); let y = p_ycc(s); m1 += y; m2 += y * y; lo = min(lo, y.x); hi = max(hi, y.x); ra += s * kx.${X[i]}; rw += s * qx.${X[i]}; }\n`;
    s += `    acc += ra * ky.${X[j]}; wide += rw * qy.${X[j]}; }\n`;
  }
  return s;
};

export const resolveShader = (shared = '', native = false) =>
  (shared || 'fn resolveDistort(uv: vec2f, z: f32) -> vec2f { return vec2f(0); }') +
  UNI +
  /* wgsl */ `
@in smp sLin; @in tex p_cur; @in tex p_h; @in tex p_m;
@out tex p_ho: rgba16float; @out tex p_o: rgba16float;
const p_L: vec3f = vec3f(0.25, 0.5, 0.25);
fn p_fin(c: vec3f) -> vec3f {
  let b = (bitcast<vec3u>(c) & vec3u(0x7f800000u)) == vec3u(0x7f800000u);
  return clamp(select(c, vec3f(0), b), vec3f(0), vec3f(30000));
}
fn p_enc(c: vec3f) -> vec3f { let e = p_fin(c) * p_u.jit.w; return e / (1.0 + dot(e, p_L)); }
fn p_dec(e: vec3f) -> vec3f { return min(e / max(1.0 - dot(e, p_L), 4e-3), vec3f(30000)) / p_u.jit.w; }
fn p_ycc(c: vec3f) -> vec3f {
  return vec3f(dot(c, p_L), dot(c, vec3f(0.5, 0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25)));
}
fn p_rgb(c: vec3f) -> vec3f { return max(vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z), vec3f(0)); }
fn p_samp(uv: vec2f, a: f32) -> vec4f {
  let sp = uv * p_u.outr.xy; let tc = floor(sp - 0.5) + 0.5; let f = sp - tc; let g = 1.0 - f;
  let aa = a + p_u.y.x * (f * g * 4.0);
  let w0 = aa * f * (-1.0 + f * (2.0 - f)); let w1 = 1.0 + f * f * ((aa - 3.0) + (2.0 - aa) * f);
  let w3 = aa * g * (-1.0 + g * (2.0 - g)); let w2 = 1.0 - w0 - w1 - w3;
  let w12 = w1 + w2; let o = p_u.outr.zw;
  let t0 = (tc - 1.0) * o; let t3 = (tc + 2.0) * o; let t1 = (tc + w2 / w12) * o;
  let C = textureSampleLevel(p_h, sLin, t1, 0.0);
  var r = C.rgb * (w12.x * w12.y);
  r += textureSampleLevel(p_h, sLin, vec2f(t1.x, t0.y), 0.0).rgb * (w12.x * w0.y);
  r += textureSampleLevel(p_h, sLin, vec2f(t0.x, t1.y), 0.0).rgb * (w0.x * w12.y);
  r += textureSampleLevel(p_h, sLin, vec2f(t3.x, t1.y), 0.0).rgb * (w3.x * w12.y);
  r += textureSampleLevel(p_h, sLin, vec2f(t1.x, t3.y), 0.0).rgb * (w12.x * w3.y);
  return vec4f(max(r / (w12.x * w12.y + w12.x * (w0.y + w3.y) + w12.y * (w0.x + w3.x)), vec3f(0)), C.a);
}
${DK_WGSL}fn p_put(ip: vec2i, c: vec3f, n: f32, shown: vec3f) {
  textureStore(p_ho, ip, vec4f(c, n)); textureStore(p_o, ip, vec4f(min(p_dec(shown), vec3f(30000)), 1));
}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let ip = vec2i(id.xy); if (any(vec2f(ip) >= p_u.outr.xy)) { return; }
  let mx = vec2i(p_u.res.xy) - 1;
  let uv = (vec2f(ip) + 0.5) * p_u.outr.zw;
  let sp0 = uv * p_u.res.xy + p_u.jit.xy; let c0 = clamp(vec2i(floor(sp0)), vec2i(0), mx);
  ${
    shared
      ? `var sp = sp0 + clamp(resolveDistort(uv, textureLoad(p_m, c0, 0).z), vec2f(-0.05), vec2f(0.05)) * p_u.res.xy;
${native ? 'sp = sp0 + round(sp - sp0);' : 'if (p_u.outr.x * p_u.res.z < 1.01) { sp = sp0 + round(sp - sp0); }'}`
      : 'let sp = sp0;'
  }
  let c = clamp(vec2i(floor(sp)), vec2i(0), mx);
  ${native ? 'let sc = 1.0; let up = false; let kf = p_u.k.z;' : 'let sc = p_u.outr.x * p_u.res.z; let up = sc > 1.01; let kf = p_u.k.z * sc * sc;'}
  var m1 = vec3f(0); var m2 = vec3f(0); var lo = 9.0; var hi = -9.0;
  var acc = vec3f(0); var wa = 0.0; var wide = vec3f(0); var ww = 0.0;
  ${gather()}  m1 /= 9.0; let sd = sqrt(max(m2 / 9.0 - m1 * m1, vec3f(0))); wide /= ww;
  let cur = select(wide, acc / max(wa, 1e-6), wa > 1e-5);
  let fresh = select(mix(wide, cur, 0.5), wide, up);
  if (p_u.jit.z > 0.5) {
    let f0 = select(p_enc(textureLoad(p_cur, select(ip, c, any(sp != sp0)), 0).rgb), wide, up); p_put(ip, f0, 0.5, f0);
    return;
  }
  var mo = textureLoad(p_m, c0, 0);
  ${[
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]
    .map(
      ([a, b]) =>
        `{ let o = textureLoad(p_m, clamp(c0 + vec2i(${a}, ${b}), vec2i(0), mx), 0); mo = select(mo, o, o.z < mo.z); }`,
    )
    .join('\n  ')}
  let puv = uv + mo.xy;
  if (any(puv < vec2f(0)) || any(puv > vec2f(1))) { p_put(ip, fresh, 0.5, fresh); return; }
  let vel = length(mo.xy * p_u.outr.xy);
  let still = 1.0 - smoothstep(0.02, 0.4, vel); let mv = smoothstep(1.0, 16.0, vel);
  let dk = dk_gain(mo, vel, still, up); var H: vec4f;
  if (vel < 0.01) { H = textureLoad(p_h, ip, 0); } else { H = p_samp(puv, p_u.x.x + dk.x); }
  let gam = mix(mix(p_u.k.w, p_u.m.y, mv), p_u.m.w, still) + dk.y;
  let ext = sd * gam + 1.5e-3;
  var h = p_ycc(H.rgb); let dv = h - m1; let u3 = abs(dv / ext); let kk = max(u3.x, max(u3.y, u3.z));
  var trust = 1.0;
  if (kk > 1.0) { h = m1 + dv / kk; trust = mix(1.0 / kk, 1.0, still * 0.7); }

  let keep = min(mix(mix(p_u.k.x, p_u.m.x, mv), p_u.m.z, still) + dk.z, 0.97) * (1.0 - p_u.y.y * (1.0 - still) * smoothstep(0.01, 0.08, sd.x));
  let n = min(H.a * keep * trust, p_u.k.y);

  let w = max(min(wa, 1.0), 0.4 * (1.0 - still * 0.8) / (sc * sc)) + 0.02;
  let cc = mix(fresh, cur, sat(n / 3.0));
  let r = mix(p_rgb(h), cc, w / (n + w));
  var shown = r; let s = p_u.x.w * smoothstep(0.1, 1.5, vel);
  if (s > 0.0) {
    let y = p_ycc(r); shown = p_rgb(vec3f(clamp(y.x + (y.x - m1.x) * s, min(lo, y.x), max(hi, y.x)), y.yz));
  }
  p_put(ip, r, min(n + w, p_u.k.y), shown);
}`;

export const HOST = /* wgsl */ `
@in tex p_vel;
fn p_linZ(d: f32) -> f32 { return select(linZ(d), 1e5, d <= 0.0); }
fn p_camMotion(n: vec2f, d: f32) -> vec2f {
  let r = F.fwd.xyz + F.right.xyz * n.x + F.up.xyz * n.y;
  let c = F.pvp * select(vec4f(r * linZ(d), 1.0), vec4f(r, 0.0), d <= 0.0); if (c.w <= 0.0) { return vec2f(2); }
  return (c.xy / c.w - n) * vec2f(0.5, -0.5);
}
fn p_objMotion(q: vec2i) -> vec3f { let v = textureLoad(p_vel, q, 0); return select(v.xyz, vec3f(0), v.w < 0.0); }`;

export async function createResolver(g, prefix, host, cfg = { ...TAA }, up = { ...TAAU }, native = false) {
  const pp = await g.compute('perf/motion', prepShader(prefix + host));
  let pr = null,
    extra = {};
  const U = g.ubo(128),
    u = new Float32Array(32);
  let S = null;
  const R = {
    cfg,
    up,
    async compile(distort) {
      extra = (distort && distort.bind) || {};
      pr = await g.compute('perf/resolve', resolveShader(distort ? distort.code : '', native));
    },
    async upscale(distort) {
      R.upPipe ||= await g.compute('geo/resolveUp', resolveShader(distort ? distort.code : '', false));
      return true;
    },
    resize({ w, h, ow, oh, color, depth, vel, resolved }) {
      R.dispose();
      const mo = g.tex(w, h, 'rgba16float'),
        hs = [g.tex(ow, oh, 'rgba16float'), g.tex(ow, oh, 'rgba16float')];
      S = {
        w,
        h,
        ow,
        oh,
        mo,
        mine: [mo, ...hs],
        bp: pp.bind({ p_u: U, p_dep: depth, p_vel: vel, p_mo: mo }),
        br: [0, 1].map((k) =>
          (w < ow && R.upPipe ? R.upPipe : pr).bind({
            ...extra,
            p_u: U,
            p_cur: color,
            p_h: hs[k ^ 1],
            p_m: mo,
            p_ho: hs[k],
            p_o: resolved[k],
          }),
        ),
      };
      u.set([w, h, 1 / w, 1 / h, ow, oh, 1 / ow, 1 / oh]);
    },
    update(jx, jy, reset, exposure = 1, still = reset) {
      const c = S.ow > S.w * 1.01 ? { ...cfg, ...up } : cfg;
      u.set(
        [
          jx * 0.5 * S.w,
          -jy * 0.5 * S.h,
          reset ? 1 : 0,
          exposure,
          c.keep,
          c.nmax,
          c.filt * 1.4427,
          c.gamma,
          c.keepMove,
          c.gammaMove,
          c.keepStill,
          c.gammaStill,
          c.lobe,
          jx,
          jy,
          c.sharpen,
          c.lobeAdapt,
          c.contrastCut,
          0,
          0,
          0,
          0,
          0,
          still ? 1 : 0,
        ],
        8,
      );
      g.d.queue.writeBuffer(U, 0, u);
    },
    encodeMotion(enc, k) {
      const p = enc.beginComputePass();
      p.setPipeline(pp.pipe);
      p.setBindGroup(0, S.bp);
      p.dispatchWorkgroups(Math.ceil(S.w / 8), Math.ceil(S.h / 8));
      p.end();
    },
    encodeResolve(enc, k) {
      const p = enc.beginComputePass();
      p.setPipeline(pr.pipe);
      p.setBindGroup(0, S.br[k]);
      p.dispatchWorkgroups(Math.ceil(S.ow / 8), Math.ceil(S.oh / 8));
      p.end();
    },
    encode(enc, k) {
      R.encodeMotion(enc, k);
      R.encodeResolve(enc, k);
    },
    dispose() {
      if (S) S.mine.forEach((t) => t.destroy());
      S = null;
    },
    get motion() {
      return S && S.mo;
    },
  };
  return R;
}
