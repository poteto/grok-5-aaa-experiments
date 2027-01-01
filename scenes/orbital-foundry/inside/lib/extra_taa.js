import { COMMON } from './common.js';
import * as HOST from './extra_host.js';
const G = globalThis;
const FRAME = (/struct Frame \{[^]*?\};/.exec(COMMON)?.[0] || '').replace(/grp: array[^]*?\};/, '};');
const HEAD = /* wgsl */ `
${FRAME}
struct P { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: array<vec4f, 8> };
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<uniform> K: P;
fn tm(c: vec3f) -> vec3f { let e = c * F.jit.w; return e / (1.0 + max(e.r, max(e.g, e.b))); }
fn itm(c: vec3f) -> vec3f { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3) / F.jit.w; }
fn ycc(c: vec3f) -> vec3f { return vec3f(dot(c, vec3f(0.25, 0.5, 0.25)), dot(c, vec3f(0.5, 0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25))); }
fn rgb(c: vec3f) -> vec3f { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
`;

const DRIFT =
  HEAD +
  /* wgsl */ `
@group(0) @binding(2) var o: texture_storage_2d<rgba16float, write>;
fn hit(fc: vec2f) -> vec2f {
  let ndc = vec2f(fc.x * F.res.z * 2.0 - 1.0, 1.0 - fc.y * F.res.w * 2.0);
  let w = normalize(F.fwd.xyz + F.right.xyz * ndc.x * F.right.w + F.up.xyz * ndc.y * F.up.w);
  let d = vec3f(dot(w, K.e[0].xyz), dot(w, K.e[1].xyz), dot(w, K.e[2].xyz));
  let dip = K.e[3].x; let md = 1.5707963 - dip; let mv = 1.5707963 - K.e[2].w;
  let th = max(-asin(clamp(d.y, -1.0, 1.0)) - dip, 2e-4);
  let e = K.e[2].w + mv * (1.0 - pow(max(1.0 - th / md, 0.0), K.e[3].y));
  let l = max(length(d.xz), 1e-6);
  let v = vec3f(d.x / l * cos(e), -sin(e), d.z / l * cos(e));
  let R = K.e[1].w; let h = K.e[0].w; let D = R + h;
  let b = D * v.y; let c = h * (2.0 * R + h); let t = c / (-b + sqrt(max(b * b - c, 0.0)));
  let n = normalize(vec3f(0, D, 0) + v * t);
  let s = length(n.xz); let g = n.xz * (atan2(s, n.y) * R * K.e[3].z / max(s, 1e-6));
  let r = K.e[4];
  return vec2f(g.x * r.z - g.y * r.w, g.x * r.w + g.y * r.z);
}
@compute @workgroup_size(8, 8) fn drift(@builtin(global_invocation_id) g: vec3u) {
  let dim = textureDimensions(o); if (any(g.xy >= dim)) { return; }
  let fc = (vec2f(g.xy) + 0.5) / vec2f(dim) * F.res.xy;
  let ndc = vec2f(fc.x * F.res.z * 2.0 - 1.0, 1.0 - fc.y * F.res.w * 2.0);
  let w = normalize(F.fwd.xyz + F.right.xyz * ndc.x * F.right.w + F.up.xyz * ndc.y * F.up.w);
  let h = -(asin(clamp(dot(w, K.e[1].xyz), -1.0, 1.0)) + K.e[3].x) / (2.0 * F.up.w * F.res.w);
  var r = vec2f(0);
  if (h > 2.0) {
    let g0 = hit(fc); let gx = hit(fc + vec2f(1, 0)) - g0; let gy = hit(fc + vec2f(0, 1)) - g0;
    let det = gx.x * gy.y - gy.x * gx.y; let v = K.e[4].xy;
    if (abs(det) > 1e-12) { r = clamp(vec2f(gy.y * v.x - gy.x * v.y, gx.x * v.y - gx.y * v.x) / det, vec2f(-8), vec2f(8)) * smoothstep(2.0, 12.0, h); }
  }
  textureStore(o, g.xy, vec4f(r, 0, 0));
}`;
const ACC =
  HEAD +
  /* wgsl */ `
@group(0) @binding(2) var cur: texture_2d<f32>;
@group(0) @binding(3) var gD: texture_2d<f32>;
@group(0) @binding(4) var gM: texture_2d<f32>;
@group(0) @binding(5) var dr: texture_2d<f32>;
@group(0) @binding(6) var old: texture_2d<f32>;
@group(0) @binding(7) var ls: sampler;
@group(0) @binding(8) var o: texture_storage_2d<rgba16float, write>;
var<workgroup> tc: array<vec4f, 144>;
var<workgroup> ta: array<vec4f, 100>;
var<workgroup> tb: array<vec4f, 100>;
fn cw(x: f32) -> vec4f { return vec4f(x * (-0.5 + x * (1.0 - 0.5 * x)), 1.0 + x * x * (-2.5 + 1.5 * x), x * (0.5 + x * (2.0 - 1.5 * x)), x * x * (-0.5 + 0.5 * x)); }
fn cr(uv: vec2f) -> vec3f {
  let sz = F.res.xy; let sp = uv * sz; let t = floor(sp - 0.5) + 0.5; let f = sp - t; let a = cw(f.x); let b = cw(f.y);
  let w12 = vec2f(a.y + a.z, b.y + b.z); let t0 = (t - 1.0) / sz; let t3 = (t + 2.0) / sz; let t12 = (t + vec2f(a.z, b.z) / w12) / sz;
  let ka = w12.x * b.x; let kb = a.x * w12.y; let kc = w12.x * w12.y; let kd = a.w * w12.y; let ke = w12.x * b.w;
  let r = textureSampleLevel(old, ls, vec2f(t12.x, t0.y), 0).rgb * ka + textureSampleLevel(old, ls, vec2f(t0.x, t12.y), 0).rgb * kb + textureSampleLevel(old, ls, t12, 0).rgb * kc
    + textureSampleLevel(old, ls, vec2f(t3.x, t12.y), 0).rgb * kd + textureSampleLevel(old, ls, vec2f(t12.x, t3.y), 0).rgb * ke;
  return tm(max(r / (ka + kb + kc + kd + ke), vec3f(0)));
}
fn blend(h: vec3f, sa: vec3f, sb: vec3f, re: f32, gam: f32, age0: f32, filt: vec3f, sharp: vec3f, wm: f32) -> vec4f {
  let d = h - sa; let u = abs(d / (sb * gam + 0.002)); let mu = max(u.x, max(u.y, u.z));
  let hc = select(d, d / mu, mu > 1.0);
  let wt = mix(1.0, wm, K.b.y); let a0 = age0 * (1.0 - saturate((mu - 1.0) * K.a.w));
  let alpha = max(wt / (a0 + wt), re);
  return vec4f(max(mix(rgb(hc + sa), mix(filt, sharp, saturate(a0 / K.b.z)), alpha), vec3f(0)), a0 + wt);
}
struct St { m: vec3f, s: vec3f };
fn stat(c: vec2i, off: vec2f) -> St {
  let p = vec2f(c) + off; let i = vec2i(floor(p)); let f = p - vec2f(i); let k = i.y * 10 + i.x;
  return St(mix(mix(ta[k].xyz, ta[k + 1].xyz, f.x), mix(ta[k + 10].xyz, ta[k + 11].xyz, f.x), f.y),
            mix(mix(tb[k].xyz, tb[k + 1].xyz, f.x), mix(tb[k + 10].xyz, tb[k + 11].xyz, f.x), f.y));
}
`;
const SIG =
  '@compute @workgroup_size(8, 8) fn acc(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32, @builtin(workgroup_id) wg: vec3u) {';
const COMMONB = /* wgsl */ `
  let mx = vec2i(F.res.xy) - 1; let o0 = vec2i(wg.xy) * 8 - 2;
  for (var k = li; k < 144u; k += 64u) { let q = clamp(o0 + vec2i(i32(k % 12u), i32(k / 12u)), vec2i(0), mx);
    tc[k] = vec4f(tm(clamp(textureLoad(cur, q, 0).rgb, vec3f(0), vec3f(4000))), textureLoad(gD, q, 0).x); }
  workgroupBarrier();
  for (var k = li; k < 100u; k += 64u) {
    let k0 = (k / 10u) * 12u + k % 10u; var m1 = vec3f(0); var m2 = vec3f(0); var dmin = 2e9; var dp = 0;
    for (var j = 0; j < 9; j++) { let n = k0 + u32((j / 3) * 12 + j % 3); let v = tc[n]; let y = ycc(v.rgb); m1 += y; m2 += y * y; if (v.w < dmin) { dmin = v.w; dp = j; } }
    let m = m1 / 9.0; ta[k] = vec4f(m, f32(dp)); tb[k] = vec4f(sqrt(max(m2 / 9.0 - m * m, vec3f(0))), dmin);
  }
  workgroupBarrier();
  let pix = vec2i(g.xy); if (any(pix > mx)) { return; }
  let lc = vec2i(l.xy) + 1; let lk = lc.y * 10 + lc.x; let c0 = i32(l.y) * 12 + i32(l.x) + 13;
  let jp = vec2f(F.jit.x, -F.jit.y) * 0.5 * F.res.xy;
  let uv = (vec2f(g.xy) + 0.5) * F.res.zw;
  let dp = i32(ta[lk].w); let q = clamp(pix + vec2i(dp % 3 - 1, dp / 3 - 1), vec2i(0), mx);
  var mo = textureLoad(gM, q, 0).xy * F.res.xy;
  let dv = textureSampleLevel(dr, ls, (vec2f(q) + 0.5) * F.res.zw, 0).xy;
  if (tb[lk].w > 1e8 && K.d.y > 0.5) { mo += dv; }
  let re = saturate(textureLoad(gM, pix, 0).z);
  let huv = uv + mo * F.res.zw;
  let fresh = F.camDelta.w > 0.5 || any(huv < vec2f(0)) || any(huv > vec2f(1));
  let speed = length(mo); let gam = mix(K.a.x, K.a.y, saturate(speed / 4.0));
  var nb: array<vec3f, 9>;
  var a2 = vec3f(0); var w2 = 0.0;
  for (var k = 0; k < 9; k++) { nb[k] = tc[c0 + (k / 3) * 12 + k % 3].rgb;
    let d = vec2f(f32(k % 3 - 1), f32(k / 3 - 1)) - jp; let w = exp(-2.3 * dot(d, d)); a2 += nb[k] * w; w2 += w; }
  let filt = a2 / w2;
  var age0 = 0.0;
  if (!fresh) { age0 = select(min(textureSampleLevel(old, ls, huv, 0).a, K.a.z * mix(1.0, K.b.w, saturate(speed / 8.0))), K.d.z, K.d.x > 0.5); }
`;
const ACC1 =
  ACC +
  SIG +
  COMMONB +
  /* wgsl */ `
  if (fresh) { textureStore(o, pix, vec4f(itm(filt), 1)); return; }
  var a1 = vec3f(0); var w1 = 0.0; var wm = 0.0;
  for (var k = 0; k < 9; k++) { let d = vec2f(f32(k % 3 - 1), f32(k / 3 - 1)) - jp; let w = exp(-K.b.x * dot(d, d)); a1 += nb[k] * w; w1 += w; wm = max(wm, w); }
  let S = stat(lc, jp);
  let r = blend(ycc(cr(huv)), S.m, S.s, re, gam, age0, filt, a1 / max(w1, 1e-6), wm);
  textureStore(o, pix, vec4f(itm(r.rgb), r.a));
}`;

const ACC2 =
  ACC +
  /* wgsl */ `
@group(0) @binding(9) var hh: texture_2d<f32>;
@group(0) @binding(10) var oh: texture_storage_2d<rgba16float, write>;
${SIG}${COMMONB}
  var hy = vec4f(0); var hc = vec3f(0);
  if (!fresh) {
    hc = ycc(cr(huv));
    if (K.d.x > 0.5) { hy = vec4f(hc.x); } else {
      //                                                     
      let sp = huv * F.res.xy * 2.0 - 1.0; let b = floor(sp); let f = sp - b; let bi = vec2i(b) - 1;
      let wx = cw(f.x); let wy = cw(f.y);
      let q0 = bi >> vec2u(1); let odd = bi & vec2i(1);
      var L: array<vec4f, 9>;
      for (var k = 0; k < 9; k++) { L[k] = textureLoad(hh, clamp(q0 + vec2i(k % 3, k / 3), vec2i(0), mx), 0); }
      var rows: array<vec2f, 5>;
      for (var j = 0; j < 5; j++) {
        let y = j + odd.y; let r = (y >> 1) * 3; let c = (y & 1) * 2;
        let A = L[r]; let B = L[r + 1]; let C = L[r + 2];
        var v: array<f32, 6>; v[0] = A[c]; v[1] = A[c + 1]; v[2] = B[c]; v[3] = B[c + 1]; v[4] = C[c]; v[5] = C[c + 1];
        let s4 = select(vec4f(v[0], v[1], v[2], v[3]), vec4f(v[1], v[2], v[3], v[4]), odd.x == 1);
        let s5 = select(v[4], v[5], odd.x == 1);
        rows[j] = vec2f(dot(s4, wx), dot(vec4f(s4.yzw, s5), wx));
      }
      let t0 = rows[0] * wy.x + rows[1] * wy.y + rows[2] * wy.z + rows[3] * wy.w;
      let t1 = rows[1] * wy.x + rows[2] * wy.y + rows[3] * wy.z + rows[4] * wy.w;
      hy = max(vec4f(t0, t1), vec4f(0));
    }
  }
  //                                                                               
  let Y = vec3f(0.25, 0.5, 0.25);
  let kx = vec3f(-1, 0, 1);
  let ex0 = exp(-K.b.x * (kx - (jp.x - 0.25)) * (kx - (jp.x - 0.25))); let ex1 = exp(-K.b.x * (kx - (jp.x + 0.25)) * (kx - (jp.x + 0.25)));
  let ey0 = exp(-K.b.x * (kx - (jp.y - 0.25)) * (kx - (jp.y - 0.25))); let ey1 = exp(-K.b.x * (kx - (jp.y + 0.25)) * (kx - (jp.y + 0.25)));
  let r0 = vec3f(dot(nb[0], Y), dot(nb[1], Y), dot(nb[2], Y)); let r1 = vec3f(dot(nb[3], Y), dot(nb[4], Y), dot(nb[5], Y)); let r2 = vec3f(dot(nb[6], Y), dot(nb[7], Y), dot(nb[8], Y));
  let c0s = vec3f(dot(r0, ex0), dot(r1, ex0), dot(r2, ex0)); let c1s = vec3f(dot(r0, ex1), dot(r1, ex1), dot(r2, ex1));
  let one = vec3f(1);
  let sy = vec4f(dot(c0s, ey0), dot(c1s, ey0), dot(c0s, ey1), dot(c1s, ey1)) / max(vec4f(dot(ex0, one), dot(ex1, one), dot(ex0, one), dot(ex1, one)) * vec4f(dot(ey0, one), dot(ey0, one), dot(ey1, one), dot(ey1, one)), vec4f(1e-6));
  let mx0 = max(ex0.x, max(ex0.y, ex0.z)); let mx1 = max(ex1.x, max(ex1.y, ex1.z)); let my0 = max(ey0.x, max(ey0.y, ey0.z)); let my1 = max(ey1.x, max(ey1.y, ey1.z));
  let wm4 = vec4f(mx0 * my0, mx1 * my0, mx0 * my1, mx1 * my1);
  let fy = ycc(filt);
  var oy = vec4f(fy.x); var oc = fy.yz; var asum = 4.0;
  if (!fresh) {
    let S = stat(lc, jp);
    let wt = mix(vec4f(1), wm4, K.b.y);
    let inv = 1.0 / (S.s * gam + 0.002);
    let dc = hc.yz - S.m.yz; let uc = max(abs(dc.x) * inv.y, abs(dc.y) * inv.z);
    let dy = hy - S.m.x; let mu = max(abs(dy) * inv.x, vec4f(uc));
    let sc = 1.0 / max(mu, vec4f(1));
    let a0 = age0 * (1.0 - saturate((mu - 1.0) * K.a.w));
    let alpha = max(wt / (a0 + wt), vec4f(re));
    oy = max(mix(dy * sc + S.m.x, mix(vec4f(fy.x), sy, saturate(a0 / K.b.z)), alpha), vec4f(0));
    oc = mix(dc * dot(sc, vec4f(0.25)) + S.m.yz, fy.yz, dot(alpha, vec4f(0.25)));
    asum = dot(a0 + wt, vec4f(1));
  }
  textureStore(oh, pix, oy);
  textureStore(o, pix, vec4f(itm(max(rgb(vec3f(dot(oy, vec4f(0.25)), oc)), vec3f(0))), asum * 0.25));
}`;
const DESC = { label: 'post:extra-taa' };
export function createExtraTaa(device, config) {
  const st = (G.__extraTaa = { q: 0, tier: 0, on: false, tune: HOST.tune, gpuMB: 0 });
  if (config?.extraTaa === false || G.__cfg?.extraTaa === false)
    return { ready: null, resize() {}, run: () => false, sharp: () => 0, dispose() {} };
  const comp = (code, e) =>
    device.createComputePipelineAsync({
      label: 'extra.' + e,
      layout: 'auto',
      compute: { module: device.createShaderModule({ code, label: 'extra.' + e }), entryPoint: e },
    });
  let P = null,
    T = null,
    last = 0,
    seen = -1;
  const U = new Float32Array(48);
  const ready = Promise.all([HOST.drift ? comp(DRIFT, 'drift') : null, comp(ACC1, 'acc'), comp(ACC2, 'acc')])
    .then(([drift, a1, a2]) => {
      P = { drift, a: [a1, a2] };
      st.on = true;
      if (T && !T.g)
        try {
          build();
        } catch (e) {
          T.g = null;
          throw e;
        }
    })
    .catch((e) => console.warn('extra taa off: ' + e.message));
  const [c1, c2] = HOST.cost;
  G.__budget?.add({
    name: 'extra.taa',
    kind: 'shading',
    min: 0,
    max: 1,
    steps: 3,
    onCut: true,
    weight: HOST.weight,
    cost: [
      [0, 0],
      [0.5, c1],
      [1, c2],
    ],
    apply(v) {
      st.q = v;
    },
    stats: () => ({ gpuMB: st.gpuMB }),
  });
  const bg = (p, l) =>
    device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: l.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  function build() {
    const { w, h, V, hist, frame, ls } = T,
      own = T.own;
    let bytes = 0;
    const tx = (a, b, format = 'rgba16float') => {
      const t = device.createTexture({
        label: 'extra.taa',
        size: [a, b],
        format,
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      });
      own.push(t);
      bytes += a * b * 8;
      return t.createView();
    };
    const ub = (T.ub = device.createBuffer({ size: 192, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    own.push(ub);
    T.dw = HOST.drift ? Math.ceil(w / 16) : 1;
    T.dh = HOST.drift ? Math.ceil(h / 16) : 1;
    const dr = tx(T.dw, T.dh);
    T.big = w * h <= 4.5e6;
    const H = T.big ? [tx(w, h), tx(w, h)] : null,
      hv = hist.map((t) => t.createView());
    T.gd = P.drift && bg(P.drift, [frame, ub, dr]);
    T.g = (H ? [0, 1] : [0]).map((k) =>
      [0, 1].map((i) =>
        bg(P.a[k], [frame, ub, V.hdr, V.depth, V.motion, dr, hv[i], ls, hv[1 - i], ...(k ? [H[i], H[1 - i]] : [])]),
      ),
    );
    st.gpuMB = Math.round(bytes / 1048576);
  }
  const pick = (f) => (!T?.g || f.debugView ? 0 : st.q >= 0.99 && T.big ? 2 : st.q >= 0.49 ? 1 : 0);
  return {
    ready,
    resize(R, hist, ls, frame) {
      T?.own.forEach((x) => x.destroy());
      last = 0;
      T = { w: R.w, h: R.h, V: R.T.views, hist, frame, ls, own: [], g: null };
      if (P)
        try {
          build();
        } catch (e) {
          T.g = null;
          console.warn('extra taa off: ' + e.message);
        }
    },
    dispose() {
      T?.own.forEach((x) => x.destroy());
      T = null;
    },
    sharp(f) {
      const k = pick(f);
      return k ? st.tune[k - 1][8] : 0;
    },
    run(enc, i, f, LG, pipe, grp, base) {
      const tier = pick(f);
      st.tier = tier;
      if (!tier) {
        last = 0;
        return false;
      }
      if (LG?.step) {
        const k = LG.st?.skip;
        if (k) {
          const s = k.taa;
          k.taa = true;
          LG.step(enc, pipe, grp);
          k.taa = s;
        } else base(enc, pipe, grp, Math.ceil(T.w / 8), Math.ceil(T.h / 8));
      }
      const k = tier - 1,
        t = st.tune[k];
      U.set(t, 0);
      U[12] = (last !== tier || f.frameIndex !== seen + 1) && !f.reset ? 1 : 0;
      seen = f.frameIndex;
      U[14] = 1.5;
      U[13] = HOST.drift && HOST.drift(f, U, 16) ? 1 : 0;
      if (f.still) U[2] = Math.max(U[2], 12);
      last = tier;
      device.queue.writeBuffer(T.ub, 0, U);
      const x = Math.ceil(T.w / 8),
        y = Math.ceil(T.h / 8),
        c = enc.beginComputePass(DESC),
        g = T.g[k][i];
      if (U[13]) {
        c.setPipeline(P.drift);
        c.setBindGroup(0, T.gd);
        c.dispatchWorkgroups(Math.ceil(T.dw / 8), Math.ceil(T.dh / 8));
      }
      c.setPipeline(P.a[k]);
      c.setBindGroup(0, g);
      c.dispatchWorkgroups(x, y);
      c.end();
      return true;
    },
  };
}
