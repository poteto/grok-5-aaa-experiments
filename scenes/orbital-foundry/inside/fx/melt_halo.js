//
//
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const MAX = 8;

const wg = (unit) => /* wgsl */ `
const SEAR = 3.0;
struct H { right: vec4f, up: vec4f, fwd: vec4f, res: vec4f, s: array<vec4f, ${3 * MAX}> };
@group(0) @binding(0) var<uniform> h: H;
@group(0) @binding(1) var depthT: texture_2d<f32>;
@group(0) @binding(2) var maskT: texture_depth_2d;
struct V { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) i: u32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var c = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(0, 1), vec2f(0, 1), vec2f(1, 0), vec2f(1, 1));
  var o: V; o.pos = vec4f(c[vi] * 2.0 - 1.0, 0.5, 1.0); o.i = ii * 3u;
  //                                                          
  let s0 = h.s[o.i]; let s1 = h.s[o.i + 1u]; let rr = abs(h.s[o.i + 2u].y) * s1.w; let z = dot(s0.xyz, h.fwd.xyz);
  let q = vec2f(dot(s0.xyz, h.right.xyz), dot(s0.xyz, h.up.xyz));
  if (z > rr * 1.05) {
    let k = 2.0 / (h.res.xy * h.fwd.w);
    let z0 = z - rr; let z1 = z + rr;
    let lo = min((q - rr) / z0, (q - rr) / z1) * k; let hi = max((q + rr) / z0, (q + rr) / z1) * k;
    o.pos = vec4f(clamp(mix(lo, hi, c[vi]), vec2f(-1.0), vec2f(1.0)), 0.5, 1.0);
    if (h.s[o.i + 2u].y < 0.0) {
      let e0 = s1.xyz * (h.s[o.i + 2u].z * s1.w); let mg = (s0.w + 3.0) * s1.w;
      var lo2 = vec2f(9.0); var hi2 = vec2f(-9.0);
      for (var j = 0; j < 8; j++) {
        let c3 = vec3f(f32(j & 1), f32((j >> 1) & 1), f32((j >> 2) & 1)) * 2.0 - 1.0;
        for (var n2 = 0; n2 < 2; n2++) {
          let pt = s0.xyz + e0 * (f32(n2) * 2.0 - 1.0);
          let zz = dot(pt, h.fwd.xyz) + c3.z * mg;
          let pp = (vec2f(dot(pt, h.right.xyz), dot(pt, h.up.xyz)) + c3.xy * mg) / zz * k;
          lo2 = min(lo2, pp); hi2 = max(hi2, pp);
        }
      }
      o.pos = vec4f(clamp(mix(lo2, hi2, c[vi]), vec2f(-1.0), vec2f(1.0)), 0.5, 1.0);
    }
  } else if (z < -rr) { o.pos = vec4f(2.0, 2.0, 0.5, 1.0); }
  return o;
}
fn at(p: vec2f) -> vec3f {
  let q = clamp(floor(p), vec2f(0), h.res.xy - 1.0);
  let z = min(textureLoad(depthT, vec2i(q), 0).r, 1e7); let o = q + 0.5 - h.res.xy * 0.5;
  return (h.fwd.xyz + (h.right.xyz * o.x - h.up.xyz * o.y) * h.fwd.w) * z;
}
fn val(q: vec3f) -> f32 { let i = floor(q); var f = q - i; f = f * f * (3.0 - 2.0 * f);
  let k = vec4f(0.0, 1.0, 57.0, 58.0) + dot(i, vec3f(1.0, 57.0, 113.0));
  let a = fract(sin(k) * 4375.85); let b = fract(sin(k + 113.0) * 4375.85); let m = mix(a, b, f.z);
  return mix(mix(m.x, m.y, f.x), mix(m.z, m.w, f.x), f.y); }
@fragment fn fs(v: V) -> @location(0) vec4f {
  let px = v.pos.xy;
  // s0 source centre and body radius, s1 outward normal and scale, s2 strength, reach, falloff, seed
  let s0 = h.s[v.i]; let s1 = h.s[v.i + 1u]; let s2 = h.s[v.i + 2u];
  let p = at(px);
  if (s2.y < 0.0) {
    //                                                                            
    let d = normalize(p); let zmax = length(p) / s1.w; let a = s0.xyz / s1.w;
    let b = dot(d, s1.xyz); let w = -a; let dd = dot(d, w); let ee = dot(s1.xyz, w);
    let den = max(1.0 - b * b, 1e-4);
    let sy = clamp((ee - b * dd) / den, -s2.z, s2.z);
    let c = a + s1.xyz * sy; let tc = max(dot(c, d), 0.0);
    let gap = length(c - d * tc); let o = max(gap - s0.w, 0.0);
    let nose = mix(1.0, 1.0 - smoothstep(s2.z - 1.5, s2.z + 0.3, (ee - b * dd) / den), s2.w * smoothstep(0.05, 0.3, den));
    let hid = smoothstep(-2.5, 0.5, zmax - tc);
    let taper = saturate((s2.z + 1.5 - abs((ee - b * dd) / den)) / 3.0);
    let gl = s2.x * hid * nose * mix(1.0, taper, smoothstep(0.05, 0.3, den)) * (0.85 * exp(-o / 0.12) + 0.15 * exp(-o / 0.5)) * (1.0 - smoothstep(1.6, 2.5, o));
    return vec4f(vec3f(1.0, 0.18 + 0.14 * saturate(gl / 4.0), 0.03) * gl * ${unit.toFixed(6)}, 0.0);
  }
  let q = (p - s0.xyz) / s1.w;
  let br = s2.w > 50.0;
  if (dot(s1.xyz, q) < select(-1.5, -2.5, br) || dot(q, q) > s2.y * s2.y) { discard; }
  //                            
  let mz = h.res.w / max(textureLoad(maskT, clamp(vec2i(px), vec2i(0), vec2i(textureDimensions(maskT)) - 1), 0), 1e-9); let z = dot(p, h.fwd.xyz);
  if (h.res.w > 0.0 && mz < z + 0.01 + 0.0015 * z) { discard; }
  let y = dot(q, s1.xyz); let rad = q - s1.xyz * y; let r = length(rad);
  let dg = length(vec2f(max(r - s0.w, 0.0), max(abs(y - 0.2) - 0.6, 0.0)));
  if (br && dg > 5.0 * s2.z) { discard; }
  let st = 2.0;
  let x0 = at(px + vec2f(st, 0)) - p; let x1 = p - at(px - vec2f(st, 0)); let y0 = at(px + vec2f(0, st)) - p; let y1 = p - at(px - vec2f(0, st));
  let ax = select(x1, x0, dot(x0, x0) < dot(x1, x1)); let ay = select(y1, y0, dot(y0, y0) < dot(y1, y1));
  var n = cross(ay, ax); n = n * inverseSqrt(max(dot(n, n), 1e-20)); if (dot(n, p) > 0.0) { n = -n; }
  let dir = rad / max(r, 1e-3);
  let src = dir * min(r, s0.w * 0.5) + s1.xyz * 1.2;
  let dv = src - q; let d = length(dv);
  let lam = saturate(dot(n, dv / max(d, 1e-3)) * 0.7 + 0.3);
  let gap = max(length(vec2f(max(r - s0.w, 0.0), max(abs(y) - 1.0, 0.0))), 0.0);
  let w = (p + vec3f(h.right.w, h.up.w, h.res.z)) / s1.w;
  let grain = 0.65 + 0.7 * val(w * 1.7 + s2.w) + 0.25 * (val(w * 5.0) - 0.5);
  if (br) {
    //                                                                                              
    let rough = 0.75 + 0.5 * val(w * 3.1 + s2.w) + 0.6 * (val(w * 1.1 + s2.w) - 0.5);
    let facing = saturate(dot(n, dv / max(d, 1e-3)) * 0.8 + 0.2);
    let en = s2.x * (2.4 * (0.5 + 0.5 * facing) * exp(-dg / 0.25) * (0.7 + 0.3 * rough) + 0.55 * rough * facing * facing * exp(-dg / s2.z)) * (1.0 - smoothstep(0.6, 1.0, length(q) / s2.y)) * smoothstep(-2.5, -1.5, y) * (1.0 - smoothstep(3.5, 5.0, dg / s2.z));
    let cb = vec3f(1.0, 0.14 + 0.3 * saturate(en / 25.0), 0.01 + 0.05 * saturate((en - 15.0) / 30.0));
    return vec4f(cb * min(en, 50.0) * ${unit.toFixed(6)}, 0.0);
  }
  //                                                   
  let sear = SEAR * s2.x * (0.5 + 0.5 * lam) * exp(-length(vec2f(max(r - s0.w * 0.97, 0.0), max(abs(y) - 0.6, 0.0))) / 0.3) * (0.8 + 0.3 * grain);
  let e = sear + s2.x * grain * lam * (0.85 * exp(-gap / s2.z) + 0.15 * exp(-gap / (3.0 * s2.z))) * (1.0 - smoothstep(0.6, 1.0, length(q) / s2.y)) / (1.0 + 0.15 * d);
  let c = vec3f(1.0, 0.12 + 0.24 * saturate(e / 10.0), 0.02 * saturate((e - 10.0) / 30.0));
  return vec4f(c * min(e, 60.0) * ${unit.toFixed(6)}, 0.0);
}`;

//
//
export function createHalo(device, { unit = 1, gain = 1, settle }) {
  const data = new Float32Array(16 + 12 * MAX);
  const ub = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const none = device.createTexture({
      size: [1, 1],
      format: 'depth32float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    }),
    noneV = none.createView();
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 3, buffer: {} },
      { binding: 1, visibility: 2, texture: { sampleType: 'unfilterable-float' } },
      { binding: 2, visibility: 2, texture: { sampleType: 'depth' } },
    ],
  });
  const mod = device.createShaderModule({ code: wg(unit), label: 'melt-halo' });
  let pipe;
  const job = (settle || Promise.resolve.bind(Promise))(
    device
      .createRenderPipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
        vertex: { module: mod, entryPoint: 'vs' },
        fragment: {
          module: mod,
          entryPoint: 'fs',
          targets: [
            {
              format: 'rgba16float',
              blend: {
                color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
                alpha: { srcFactor: 'zero', dstFactor: 'one' },
              },
            },
          ],
        },
      })
      .then((p) => {
        pipe = p;
      }),
  );
  let C = {};
  const put = (k, c, src, n, R, e, reach, fall, seed, cam) => {
    data.set(
      [c[0] - cam[0], c[1] - cam[1], c[2] - cam[2], src, n[0], n[1], n[2], R, e * gain, reach, fall, seed],
      16 + 12 * k,
    );
    return k + 1;
  };
  let disposed = false;
  const api = {
    encode(enc, f, jets, evaluate) {
      if (!pipe || !f.hdr || !f.depth) return;
      const t = +f.t || 0,
        cam = f.camPos;
      let k = 0;
      for (const { S: M, P } of jets) {
        if (k > MAX - 3) break;
        const J = M.d.launch.jet,
          S = evaluate(M, t, false),
          I = Math.min(S.I, 2) * S.pres * (J.forge ? 0.6 : 1);
        if (!(I > 0.01)) continue;
        const lead = J.lead > 0 ? J.lead : 1.2,
          u = clamp((t - (J.t0 - lead)) / lead, 0, 1);
        const back = Math.max(-(S.root ?? 0), 0);
        const mouth = (t < J.t0 - lead ? 0 : 0.25 + 0.35 * u * u) + 0.6 * ss(J.t0 - 0.1, J.t0 + 0.4, t);
        const shut = 1 - 0.85 * ss(J.end - J.flight - (J.close || 0.7), J.end - J.flight + 1.5, t);
        const a = [0, 1, 2].map((c) => S.o[c] - S.ax[c] * back * M.R);
        const G9 = J.bright ? 1 : 0;
        k = G9
          ? put(k, a, 1.1, S.ax, M.R, 12 * mouth * shut * I, 6, 0.7, 103, cam)
          : put(k, a, 0.9, S.ax, M.R, 8 * mouth * shut * I, 5, 0.4, 3, cam);
        if (G9 && S.vis > 0) {
          const x0 = Math.max(S.xa, S.root),
            x1 = S.xb - (t > J.tc ? 1.5 * ss(J.tc, J.tc + 0.3, t) : 0),
            half = Math.max((x1 - x0) / 2, 0.05);
          if (x1 - x0 > 0.2)
            k = put(
              k,
              [0, 1, 2].map((i) => S.o[i] + S.ax[i] * (x0 + half) * M.R),
              0.35,
              S.ax,
              M.R,
              4 * ss(0, 2, x1 - x0) * shut * I,
              -(half + 4.5),
              half,
              1 - ss(J.tc, J.tc + 0.2, t),
              cam,
            );
        }
        if (P && t > J.tc) {
          const Q = evaluate(P, t, false),
            B = Q.bath;
          if (!B) continue;
          const live = 1 - 0.5 * ss(J.end, J.end + 4, t);
          const c = [0, 1, 2].map((i) => Q.o[i] - Q.ax[i] * B.depth * P.R);
          if (G9)
            k = put(
              k,
              c,
              (B.rad * P.R) / M.R,
              Q.ax.map((v) => -v),
              M.R,
              12 * ss(0, 0.4, t - J.tc) * live * (1 - 0.8 * ss(J.end, J.end + 25, t)) * I,
              (B.rad * P.R) / M.R + 4,
              0.7,
              107,
              cam,
            );
          else
            k = put(
              k,
              c,
              (B.rad * P.R) / M.R,
              Q.ax.map((v) => -v),
              M.R,
              6 * ss(0, 0.5, t - J.tc) * live * I,
              (B.rad * P.R) / M.R + 3,
              0.35,
              7,
              cam,
            );
        }
      }
      if (!k) return;
      const W = f.width || f.hdr.width,
        H = f.height || f.hdr.height;
      data.set([
        ...f.right,
        cam[0],
        ...f.up,
        cam[1],
        ...f.fwd,
        (2 * f.tanHalfY) / H,
        W,
        H,
        cam[2],
        f.meltMask ? f.viewProj[14] : 0,
      ]);
      device.queue.writeBuffer(ub, 0, data);
      const mask = f.meltMask || noneV;
      if (C.hdr !== f.hdr || C.depth !== f.depth || C.mask !== mask) {
        const v = (x) =>
          x.createView({ dimension: '2d', baseMipLevel: 0, mipLevelCount: 1, baseArrayLayer: 0, arrayLayerCount: 1 });
        C = {
          hdr: f.hdr,
          depth: f.depth,
          mask,
          view: v(f.hdr),
          bg: device.createBindGroup({
            layout: bgl,
            entries: [
              { binding: 0, resource: { buffer: ub } },
              { binding: 1, resource: v(f.depth) },
              { binding: 2, resource: mask },
            ],
          }),
        };
      }
      const p = enc.beginRenderPass({
        label: 'melt-halo',
        colorAttachments: [{ view: C.view, loadOp: 'load', storeOp: 'store' }],
      });
      p.setPipeline(pipe);
      p.setBindGroup(0, C.bg);
      p.draw(6, k);
      p.end();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      ub.destroy();
      none.destroy();
    },
  };
  return (jets, evaluate) =>
    Promise.resolve(job).then(() => ({ encode: (enc, f) => api.encode(enc, f, jets, evaluate), dispose: api.dispose }));
}
