//
//
import { dot, mad, norm, perp, camBasis, clamp } from '../util.js';

export const PASS = {
  //
  sea: 0.42,
  seaTint: [0.72, 1.0, 1.4], //
  cloud: 0.32,
  cloudTint: [0.93, 0.99, 1.1], //
  top: [1.0, 0.6, 0.34],
  topGain: 0.6, //
  warm: 1.0, //
  soft: 0.8, //
  veil: 0.03, //
  night: 0.1,
  term: 0.0,
  termW: 1.0, //
  cast: 0.35, //
  limb: 0.9,
  limbW: 0.7,
  //
  shade: [0.82, 0.97, 1.2],
  shadeGain: 0.95,
  key: 2.2, //
  ceil: 1.5, //
  //
  steel: 0.85, //
  steelGain: 0.78,
  steelDark: 0.5,
  steelCool: [0.86, 0.98, 1.16],
  //
  claimed: 0.52, //
  claimedWarm: 0.8, //
};

const COMMON = /* wgsl */ `
struct DU { v: array<vec4f, 16> }
@group(1) @binding(0) var<uniform> du: DU;
fn U(i: i32) -> vec4f { return du.v[i]; }
fn Y(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

//                                 
fn dayAt(d: vec3f) -> f32 {
  let s = (dot(d, U(2).xyz) - U(2).w) / U(3).w;
  return smoothstep(U(7).x - U(7).y, U(7).x + U(7).y, s);
}
//                                                                                                  
fn ground(c: vec3f, d: vec3f, h: f32, day: f32, occ: f32, lvl: f32) -> vec3f {
  let y0 = max(Y(c), 1e-6); let y = y0 / lvl;
  let chroma = (c.b - c.r) / max(c.b, 1e-5);
  let cl = smoothstep(0.2, 0.7, y) * (1.0 - 0.6 * smoothstep(0.4, 0.75, chroma));
  let hue = c / y0;
  //                                   
  let sea = mix(hue, U(5).rgb, 0.6) * y0 * U(5).w;
  //                          
  let yc = lvl * 0.8 * pow(max(y, 0.05) / 0.8, U(6).y);
  let lit = smoothstep(0.55, 1.1, y);
  //                                                             
  let band = smoothstep(0.08, 0.35, day) * (1.0 - 0.45 * smoothstep(0.6, 1.0, day));
  let k = saturate(U(6).x * band * (0.45 + 0.55 * lit) * (1.0 - occ));
  let cool = U(12).rgb * yc * U(12).w * (1.0 - 0.4 * occ);
  let hot = U(4).rgb * yc * U(4).w * (0.7 + 0.5 * lit);
  var g = mix(sea, mix(cool, hot, k), cl);
  g = g * mix(U(7).w, 1.0, day * day * (3.0 - 2.0 * day) * 0.5 + day * 0.5) + U(5).rgb * lvl * U(7).z * (0.25 + 0.75 * day);
  return g;
}
fn limbGlow(d: vec3f, h: f32, pa: f32, lvl: f32, toward: f32) -> vec3f {
  let glow = mix(0.3, 1.5, toward * toward) * U(6).w;
  let a = max(h, 0.0) / (max(0.0045, pa * 2.0) * U(6).z);
  let warm = vec3f(1.0, 0.40, 0.10) * exp(-a * 1.6) * (0.12 + 1.2 * toward * toward);
  let mid = vec3f(0.8, 0.68, 0.6) * exp(-a * 0.9) * 0.3 * toward;
  let blue = vec3f(0.2, 0.45, 1.0) * exp(-a * 0.4) * 0.4;
  let deep = vec3f(0.08, 0.2, 0.6) * exp(-a * 0.18) * 0.06;
  return lvl * (warm + mid + blue + deep) * glow;
}
fn innerGlow(g: vec3f, h: f32, lvl: f32, toward: f32) -> vec3f {
  let glow = mix(0.3, 1.5, toward * toward) * U(6).w;
  let inner = exp(min(h, 0.0) / (0.05 * U(6).z));
  let edge = exp(min(h, 0.0) / (0.008 * U(6).z));
  return g * (1.0 - 0.4 * inner) + lvl * (vec3f(0.32, 0.44, 0.75) * 0.07 * inner + vec3f(1.0, 0.45, 0.16) * 0.3 * edge * toward) * glow;
}
`;

const CODE =
  COMMON +
  /* wgsl */ `
@group(1) @binding(1) var dSrc: texture_2d<f32>;
@group(1) @binding(2) var dSh: texture_2d<f32>;
@group(1) @binding(3) var dOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(4) var<storage, read> dOwn: array<u32>;
fn owned(inst: u32, part: u32) -> bool {
  if (inst == 0u || part == 0u || inst > dOwn[0]) { return false; }
  let b = 1u + (inst - 1u) * 3u; let first = dOwn[b]; let n = dOwn[b + 1u];
  if (n == 0u || part < first || part >= first + n) { return false; }
  return dOwn[dOwn[b + 2u] + part - first] != 0u;
}

fn skyAt(px: vec2i, c: vec3f) -> vec3f {
  let d = normalize(g_ray(vec2f(px) + 0.5));
  let up = U(0).xyz; let lvl = U(1).w;
  let h = asin(clamp(dot(d, up), -1.0, 1.0)) + U(0).w;
  let pa = 2.0 * OF.up.w * OF.res.w;
  let hz = normalize(d - up * dot(d, up) + vec3f(1e-6));
  let toward = 0.5 + 0.5 * dot(hz, U(1).xyz);
  var o = vec3f(0);
  let cov = 1.0 - smoothstep(-pa, pa, h);
  if (cov > 0.0) {
    var occ = 0.0;
    let R = U(3).x; let D = R + U(3).y; let b = D * dot(d, up); let cc = U(3).y * (2.0 * R + U(3).y); let q = b * b - cc;
    if (q > 0.0 && U(3).z > 0.0 && h < -0.04) {
      //                                                                 
      let t = cc / (-b + sqrt(q));
      let gp = d * t; let gn = normalize(gp + up * D);
      let sd = normalize(U(1).xyz - gn * dot(U(1).xyz, gn) + vec3f(1e-6));
      let foot = t * pa / max(-dot(d, gn), 0.08);
      let h0 = smoothstep(0.2, 1.1, Y(c) / lvl);
      let L0 = max(foot * 6.0, 14.0);
      for (var i = 0; i < 3; i++) {
        let L = L0 * (1.0 + 1.3 * f32(i));
        let sp = g_project(gp + sd * L);
        if (sp.z <= 0.0 || any(sp.xy < vec2f(0)) || any(sp.xy >= OF.res.xy)) { break; }
        let spx = vec2i(sp.xy);
        if (g_depth(spx) < 1e8) { break; }
        let hs = smoothstep(0.2, 1.1, Y(textureLoad(dSrc, spx, 0).rgb) / lvl);
        occ += saturate((hs - h0) * 1.6) * (0.5 - 0.1 * f32(i));
      }
      occ = saturate(occ) * U(3).z * smoothstep(0.04, 0.14, -h);
    }
    o = innerGlow(ground(c, d, h, dayAt(d), occ, lvl), h, lvl, toward) * cov;
  }
  if (cov < 1.0) {
    //                        
    let s = limbGlow(d, h, pa, lvl, toward) + c * U(8).rgb * smoothstep(4.0, 12.0, Y(c) / lvl);
    o += s * (1.0 - cov);
  }
  return o;
}

//                                                                             
fn ease(c: vec3f, top: f32) -> vec3f {
  let m = max(c.r, max(c.g, c.b)); let kn = top * 0.6;
  if (m <= kn) { return c; }
  let e = (m - kn) / (top - kn);
  let m2 = kn + (top - kn) * e / (1.0 + e);
  let y = Y(c);
  //                                        
  let held = c * (m2 / m);
  let want = min(y, top * 0.8);
  let t = saturate((want - Y(held)) / max(m2 - Y(held), 1e-5));
  return mix(held, vec3f(m2), t);
}

@compute @workgroup_size(8, 8) fn dusk(@builtin(global_invocation_id) gid: vec3u) {
  if (any(vec2f(gid.xy) >= OF.res.xy)) { return; }
  let px = vec2i(gid.xy);
  let mode = U(11);
  if (g_depth(px) > 1e8) {
    if (mode.x < 0.5) { return; }
    let src = textureLoad(dSrc, px, 0);
    textureStore(dOut, px, vec4f(clamp(skyAt(px, src.rgb), vec3f(0), vec3f(4000)), src.a));
    return;
  }
  let A = textureLoad(gt_albedo, px, 0); let N = textureLoad(gt_normal, px, 0);
  let alb = A.rgb * A.rgb; let metal = A.a; let rough = N.w;
  let kind = textureLoad(gt_id, px, 0).x & 255u;
  let met = smoothstep(0.3, 0.7, metal);
  var theirs = 0.0;
  if (mode.z > 0.5) {
    if (mode.z > 1.5) { theirs = select(0.0, step(0.5, metal), kind < 33u); }
    else { let S = textureLoad(gt_source, px, 0); theirs = select(0.0, 1.0, owned(S.a, S.r)); }
  }
  if (theirs > 0.5) {
    if (U(14).z > 0.5) { return; }
    // dim the mirrored Earth and let only its brightest parts warm toward the sun; glints keep more of their level
    let src = textureLoad(dSrc, px, 0);
    let full = max(Y(OF.sunE.rgb), 0.1) / 3.14159;
    let c = max(src.rgb, vec3f(0)); let y = max(Y(c), 1e-5);
    let hi = smoothstep(0.15, 0.7, y / full);
    let glint = smoothstep(0.9, 2.0, y / full);
    let body = mix(c, vec3f(y), 0.35);
    let tint = mix(U(13).rgb, U(8).rgb, saturate(U(14).y * hi));
    let o = ease(body * tint * mix(U(13).w, max(U(13).w, 0.8), glint), U(14).x * full);
    textureStore(dOut, px, vec4f(clamp(o, vec3f(0), vec3f(4000)), src.a));
    return;
  }
  //                                                                                         
  if (mode.y > 0.1 && mode.y < 0.5) {
    let src = textureLoad(dSrc, px, 0);
    let top = U(14).x * max(Y(OF.sunE.rgb), 0.1) / 3.14159;
    if (max(src.r, max(src.g, src.b)) > top * 0.6) { textureStore(dOut, px, vec4f(ease(src.rgb, top), src.a)); }
    return;
  }
  if (mode.y < 0.5 && (met <= 0.0 || kind > 32u || mode.w < 0.5)) { return; }
  let mx = max(alb.r, max(alb.g, alb.b));
  //                             
  if (mx < 0.004 && metal < 0.01 && rough > 0.8) { return; }
  if (metal > 0.5 && rough < 0.2 && kind > 32u) { return; }
  let src = textureLoad(dSrc, px, 0);
  let em = min(textureLoad(gt_emission, px, 0).rgb, src.rgb);
  let c = max(src.rgb - em, vec3f(0));
  let full = max(Y(OF.sunE.rgb), 0.1) / 3.14159;
  let vis = textureLoad(dSh, px, 0).x;
  let nl = dot(normalize(N.xyz + vec3f(0, 1e-9, 0)), OF.sun.xyz);
  let y = max(Y(c), 1e-5);
  let sun = U(8).rgb * U(8).w; let shd = U(9).rgb * U(9).w;
  var dif = c;
  if (mode.y > 0.5) {
    let ya = Y(alb);
    let direct = ya * full * saturate(nl + 0.05) * vis * U(10).w;
    var k = saturate(direct / y);
    k = max(k, smoothstep(0.2, 0.5, y / full / max(ya, 0.15)) * saturate(nl * 4.0 + 0.4) * vis);
    dif = ease(c * mix(shd, sun, k), U(14).x * full);
  }
  var o = dif;
  if (met > 0.0) {
    //                                                                                             
    let on = smoothstep(-0.05, 0.3, nl) * vis;
    let bright = smoothstep(0.1, 0.7, y / full);
    let body = mix(c, vec3f(y), 0.5) ;
    let litc = body * mix(U(13).rgb, U(8).rgb, saturate(U(10).x * (0.5 + 0.5 * bright))) * U(10).y * U(8).w;
    let darkc = body * U(13).rgb * U(10).z;
    o = mix(dif, ease(mix(darkc, litc, on), U(14).x * full), met);
  }
  textureStore(dOut, px, vec4f(clamp(o + em, vec3f(0), vec3f(4000)), src.a));
}`;

const PIPES = new WeakMap();
function pipes(device, ctx) {
  if (PIPES.has(device)) return PIPES.get(device);
  const omit = ['motion', 'lobes'];
  const p = (async () => {
    const e = (binding, x) => ({ binding, visibility: 4, ...x });
    const layout = device.createBindGroupLayout({
      entries: [
        e(0, { buffer: {} }),
        e(1, { texture: { sampleType: 'unfilterable-float' } }),
        e(2, { texture: { sampleType: 'unfilterable-float' } }),
        e(3, { storageTexture: { format: 'rgba16float' } }),
        e(4, { buffer: { type: 'read-only-storage' } }),
      ],
    });
    const code = ctx.wgsl(0, { omit }) + CODE,
      module = device.createShaderModule({ code, label: 'finish-dusk' });
    const err = (await module.getCompilationInfo()).messages.filter((x) => x.type === 'error');
    if (err.length) {
      const L = code.split('\n');
      throw new Error(
        'finish dusk: ' +
          err
            .slice(0, 5)
            .map((x) => `${x.message} | ${L[x.lineNum - 1]}`)
            .join('\n'),
      );
    }
    const pipe = await device.createComputePipelineAsync({
      label: 'finish-dusk',
      layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.layout(omit), layout] }),
      compute: { module, entryPoint: 'dusk' },
    });
    return { pipe, layout, omit };
  })();
  PIPES.set(device, p);
  p.catch(() => PIPES.delete(device));
  return p;
}
const n1 = (c) => {
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] || 1;
  return c.map((v) => v / y);
};

/*                                                           */
export function cloudLevel(E) {
  const mu = Math.max(0.02, Math.sin(E.G.el ?? 0.6)),
    Ec = mu + (Math.sqrt(mu) * 0.75 - mu) * 0.45;
  return (E.gain || 0.35) * (E.meter || 1) * (Ec * 0.95 + (E.K?.ambient ?? 0.12) * 0.6) * (E.K?.albedo ?? 0.75);
}

//
const COPIES = new WeakMap();
function copyFor(device, T) {
  let c = COPIES.get(T);
  if (!c) {
    c = {
      t: device.createTexture({
        size: [T.width, T.height],
        format: 'rgba16float',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      }),
      n: 0,
    };
    c.v = c.t.createView();
    COPIES.set(T, c);
  }
  c.n++;
  return c;
}

/*                                                                                         */
export async function duskPasses(device, ctx, view, { sky, all, steel = true, ease = false }) {
  const P = await pipes(device, ctx);
  const U = new Float32Array(64),
    ub = device.createBuffer({ size: 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const put = (i, a, b = 0, c = 0, d = 0) => U.set(typeof a === 'number' ? [a, b, c, d] : [a[0], a[1], a[2], b], i * 4);
  const table = (a) => {
    const b = device.createBuffer({
      size: Math.max(16, a.byteLength),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(b, 0, a);
    return b;
  };
  let C = null,
    own = table(new Uint32Array(4)),
    ownFor = null,
    frame = null;
  //
  let theirsOwn = false;
  if (globalThis.__mirror)
    try {
      const m = await import('../../skin/mirror/settings.js');
      theirsOwn = Object.values(m).some((o) => o && typeof o === 'object' && o.dusk && (o.dusk.level ?? 1) < 1);
    } catch {}
  view.duskLeavesSteel = theirsOwn;
  const run = (enc, f, E, S) => {
    if (!E?.G) return;
    const T = f.targets,
      sh = view.shadowView || T.views.shadow;
    const cl = view.claim || view.sky?.claimed?.(view.i);
    let tab = cl?.table || null;
    if (cl && !tab && !cl.__t) {
      try {
        cl.__t = view.duskTable?.(cl) || 0;
      } catch {
        cl.__t = 0;
      }
    }
    if (cl && !tab) tab = cl.__t || null;
    if (tab !== ownFor) {
      own.destroy();
      own = table(tab || new Uint32Array(4));
      ownFor = tab;
      if (C) C.sh = null;
    }
    if (!C || C.T !== T || C.sh !== sh) {
      let cp = C?.T === T ? C.cp : null;
      if (!cp) {
        if (C && --C.cp.n <= 0) {
          C.cp.t.destroy();
          COPIES.delete(C.T);
        }
        cp = copyFor(device, T);
      }
      C = {
        T,
        sh,
        cp,
        g0: ctx.bind(T, P.omit),
        g1: device.createBindGroup({
          layout: P.layout,
          entries: [{ buffer: ub }, cp.v, sh, T.views.hdr, { buffer: own }].map((resource, binding) => ({
            binding,
            resource,
          })),
        }),
      };
    }
    const O = { ...PASS, ...(S.finish?.dusk?.pass || {}) },
      I = view.rec.skyInfo || { sunTint: [1, 1, 1], sunGain: 1 };
    if (frame?.E !== E) {
      const up = E.G.by,
        hz = perp(E.G.L, up),
        B = E.B || camBasis(f.camera);
      //
      let ax = mad(hz, B.f, -dot(hz, B.f));
      ax = Math.hypot(...ax) > 0.2 ? norm(ax) : B.r;
      let lo = 9,
        hi = -9;
      for (let j = -4; j <= 4; j++)
        for (let i = -4; i <= 4; i++) {
          const d = norm(mad(mad(B.f, B.r, (i / 4) * B.ty * 1.78), B.u, (j / 4) * B.ty));
          if (Math.asin(clamp(dot(d, up), -1, 1)) + E.G.dip > 0) continue;
          const s = dot(d, ax);
          lo = Math.min(lo, s);
          hi = Math.max(hi, s);
        }
      if (hi < lo) {
        lo = -0.5;
        hi = 0.5;
      }
      frame = { E, up, hz, ax, mid: (lo + hi) / 2, half: Math.max(0.05, (hi - lo) / 2), lvl: cloudLevel(E) };
    }
    const F = frame;
    put(0, F.up, E.G.dip);
    put(1, F.hz, F.lvl);
    put(2, F.ax, F.mid);
    put(3, E.G.R || 6371, E.K?.altitude || 400, O.cast, F.half);
    put(4, n1(O.top), O.topGain);
    put(5, n1(O.seaTint), O.sea);
    put(6, O.warm, O.soft, O.limbW, O.limb);
    put(7, O.term, O.termW, O.veil, O.night);
    put(8, I.sunTint, I.sunGain);
    put(9, n1(O.shade), O.shadeGain);
    put(10, O.steel, O.steelGain, O.steelDark, O.key);
    put(11, sky ? 1 : 0, all ? 1 : ease ? 0.25 : 0, tab ? 1 : view.steelShared ? 2 : 0, steel ? 1 : 0);
    put(12, n1(O.cloudTint), O.cloud);
    put(13, n1(O.steelCool), O.claimed);
    put(14, O.ceil, O.claimedWarm, (O.leaveClaimed ?? theirsOwn) ? 1 : 0);
    device.queue.writeBuffer(ub, 0, U);
    enc.copyTextureToTexture({ texture: T.hdr }, { texture: C.cp.t }, [T.width, T.height]);
    const c = enc.beginComputePass({ label: 'finish-dusk' });
    c.setPipeline(P.pipe);
    c.setBindGroup(0, C.g0);
    c.setBindGroup(1, C.g1);
    c.dispatchWorkgroups(Math.ceil(T.width / 8), Math.ceil(T.height / 8));
    c.end();
  };
  //
  const stage = view.rec?.late || view.run ? 'late' : 'after'; //
  return {
    [stage]: run,
    dispose() {
      ub.destroy();
      own.destroy();
      if (C && --C.cp.n <= 0) {
        C.cp.t.destroy();
        COPIES.delete(C.T);
      }
    },
  };
}
