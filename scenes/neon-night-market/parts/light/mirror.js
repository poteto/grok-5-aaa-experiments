import { H } from './hooks.js';
import { lum, unit, sub, add, mul, nrm, len, kelvin, saturate, merge } from './rig.js';

export const MIRROR = {
  on: 1,
  gain: 1.5,
  contrast: 1,
  sat: 1,
  tint: [1, 1, 1],
  lamps: 1,
  size: 1,
  max: 200,
  cards: [],
  floor: [0, 0, 0],
  diffuse: 1,
};

const NC = 16;
const WGSL = /* wgsl */ `
struct P { a: vec4f, b: vec4f, c: vec4f, eye: vec4f, pc: vec4f, lo: vec4f, hi: vec4f, fl: vec4f, L: array<vec4f, ${NC * 3}> };
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var env: texture_cube_array<f32>;
@group(0) @binding(2) var smp: sampler;
@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(q * 2.0 - 1.0, 0, 1); }
fn dirOf(f: i32, uv: vec2f) -> vec3f {
  let a = uv * 2.0 - 1.0;
  switch f { case 0: { return vec3f(1, -a.y, -a.x); } case 1: { return vec3f(-1, -a.y, a.x); } case 2: { return vec3f(a.x, 1, a.y); }
    case 3: { return vec3f(a.x, -1, -a.y); } case 4: { return vec3f(a.x, -a.y, 1); } default: { return vec3f(-a.x, -a.y, -1); } }
}
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let r = normalize(dirOf(i32(p.a.x), fc.xy / p.a.y)); let blur = p.a.z;
  let q = clamp(p.eye.xyz, p.lo.xyz + 0.05, p.hi.xyz - 0.05); let inv = 1.0 / select(r, vec3f(1e-4), abs(r) < vec3f(1e-4));
  let t3 = max((p.hi.xyz - q) * inv, (p.lo.xyz - q) * inv); let t = max(min(min(t3.x, t3.y), t3.z), 0.0);
  let d = normalize(mix(q + r * t - p.pc.xyz, r * 4.0, clamp(blur * 2.0, 0.0, 0.7)));
  var e = textureSampleLevel(env, smp, d, i32(p.pc.w), p.a.w).rgb;
  let l = max(lum(e), 1e-5);
  e = max(mix(vec3f(l), e, p.b.z), vec3f(0)) * pow(l / 0.05, p.b.y - 1.0) * p.b.x * p.c.rgb;
  e += p.fl.rgb * smoothstep(0.2, -0.6, r.y);
  let n = i32(p.c.w);
  for (var k = 0; k < ${NC}; k++) { if (k >= n) { break; }
    let A = p.L[k * 3]; let B = p.L[k * 3 + 1]; let C = p.L[k * 3 + 2];
    //
    let cs = dot(r, A.xyz); if (cs <= 0.2) { continue; }
    let ax = C.xyz; let ay = cross(A.xyz, ax);
    let x = dot(r, ax) / cs; let y = dot(r, ay) / cs;
    let w = A.w; let h = B.w; let w2 = sqrt(w * w + blur * blur); let h2 = sqrt(h * h + blur * blur);
    let qx = (x * x) / (w2 * w2); let qy = (y * y) / (h2 * h2);
    let soft = clamp(blur / max(min(w, h), 1e-3), 0.0, 1.0);
    let m = mix(qx + qy, sqrt(qx * qx + qy * qy), C.w * (1.0 - soft));
    let s = mix(1.0 - smoothstep(0.5, 1.5, m), exp(-m), soft);
    e += B.rgb * s * (w * h) / (w2 * h2) * p.fl.w; }
  return vec4f(min(e * p.eye.w, vec3f(p.b.w)), 1.0);
}`;

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const colOf = (q) => {
  const c = q.K ? kelvin(q.K) : unit(q.c || [1, 1, 1]);
  return q.sat !== undefined ? saturate(c, q.sat) : c;
};

export async function makeMirror(host, st) {
  const d = host.d,
    S = host.S,
    T = S.stall2;
  if (!T || !T.envT || !T.scene || !(T.scene.probes || []).length) return null;
  const mod = await host.shader(WGSL, 'light-mirror');
  const pipe = await d.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module: mod, entryPoint: 'vq' },
    fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
  });
  const smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const envV = T.envT.createView({ dimension: 'cube-array' });
  const cache = new Map();
  let seenO = S.lightMirror;
  const over = (a, b) => {
    if (!b) return a;
    const o = merge(a, b);
    if (b.cards) {
      const ids = new Set(b.cards.map((q) => q.id).filter(Boolean));
      o.cards = [...b.cards, ...(b.keep === 0 ? [] : (a.cards || []).filter((q) => !ids.has(q.id)))];
    }
    return o;
  };
  const cfg = () => {
    const R = st.rig,
      c = R && R.C.mirror;
    if (!st.on || !R || st.noRoom || !c || c.on === 0) return null;
    const o = over(merge(MIRROR, c), S.lightMirror);
    return o.on === 0 ? null : o;
  };
  const api = (st.mirrorApi ||= {
    version: 0,
    cards: {},
    refresh() {
      this.version++;
    },
    set(o) {
      S.lightMirror = { ...(S.lightMirror || {}), ...o };
      this.version++;
    },
  });
  function groups(tex, C0, R) {
    const B = R.F.burner,
      eye = [B[0], B[1] + 0.3, B[2]],
      C = over(C0, C0.forWok);
    let pi = 0,
      bd = 1e9;
    T.scene.probes.slice(0, 4).forEach((p, i) => {
      const q = len(sub(p.pos, eye));
      if (q < bd) {
        bd = q;
        pi = i;
      }
    });
    const P = T.scene.probes[pi],
      cards = [];
    const card = (pos, w, h, L, axis, box = 0, roll = 0) => {
      const dv = sub(pos, eye),
        dist = Math.max(0.3, len(dv)),
        dir = nrm(dv);
      let ax = axis || cross(dir, [0, 1, 0]);
      const k = ax[0] * dir[0] + ax[1] * dir[1] + ax[2] * dir[2];
      ax = sub(ax, mul(dir, k));
      ax = len(ax) < 1e-3 ? [1, 0, 0] : nrm(ax);
      if (roll) {
        const a = (roll * Math.PI) / 180;
        ax = add(mul(ax, Math.cos(a)), mul(cross(dir, ax), Math.sin(a)));
      }
      cards.push([...dir, Math.max(0.012, w / 2 / dist), ...L, Math.max(0.012, h / 2 / dist), ...ax, box]);
    };
    for (const q of C.cards || []) {
      if (cards.length >= NC) break;
      if (!q || q.on === 0 || (q.only && q.only !== 'wok')) continue;
      const pos = q.pos || add(eye, mul(nrm(q.dir || [0, 1, 0]), q.dist || 1.5));
      card(pos, q.w ?? 0.3, q.h ?? q.w ?? 0.3, mul(colOf(q), q.L ?? 10), q.axis, q.box || 0, q.roll || 0);
    }
    if (C.lamps > 0)
      for (const l of R.all
        .slice()
        .sort((a, b) => lum(b.I) / len(sub(b.pos, eye)) ** 2 - lum(a.I) / len(sub(a.pos, eye)) ** 2)) {
        if (cards.length >= NC) break;
        if (l.kind === 'bounce' || l.src.mirror === 0) continue;
        const w = (l.extent ? l.extent[0] : Math.max(0.12, l.r * 2)) * C.size,
          h = (l.extent ? Math.max(0.06, l.extent[1]) : Math.max(0.12, l.r * 2)) * C.size;
        let f = 1;
        if (l.dir) {
          const c =
            (l.dir[0] * (eye[0] - l.pos[0]) + l.dir[1] * (eye[1] - l.pos[1]) + l.dir[2] * (eye[2] - l.pos[2])) /
            len(sub(eye, l.pos));
          f = l.co === undefined ? Math.max(0.1, c) : 0.15 + 0.85 * Math.min(1, Math.max(0, (c - l.co) / 0.3));
        }
        const L = mul(l.I, (C.lamps * f * (l.src.mirror ?? 1)) / (w * h * 0.8)),
          m = Math.max(...L);
        card(l.pos, w, h, m > C.max * 2 ? mul(L, (C.max * 2) / m) : L, l.axis);
      }
    api.cards.wok = { eye, list: cards.map((c) => ({ dir: c.slice(0, 3), L: c.slice(4, 7) })) };
    const out = [],
      bufs = [];
    for (let m = 0; m < tex.mipLevelCount; m++)
      for (let f = 0; f < 6; f++) {
        const n = tex.width >> m,
          U = new Float32Array((8 + NC * 3) * 4);
        let blur = 0;
        for (let j = 1; j <= m; j++) {
          const s = (2.2 / (tex.width >> j)) * 1.2 * 0.6;
          blur = Math.sqrt(blur * blur + s * s);
        }
        U.set([
          f,
          n,
          blur,
          Math.max(0, m + Math.log2(T.envT.width / tex.width)),
          C.gain,
          C.contrast,
          C.sat,
          C.max,
          ...C.tint,
          cards.length,
          ...eye,
          1,
          ...P.pos,
          pi,
          ...P.lo,
          0,
          ...P.hi,
          0,
          ...C.floor,
          m >= tex.mipLevelCount - 1 ? C.diffuse : m === tex.mipLevelCount - 2 ? (1 + C.diffuse) / 2 : 1,
        ]);
        cards.forEach((c, i) => U.set(c, 32 + i * 12));
        const b = host.buf(U, GPUBufferUsage.UNIFORM);
        bufs.push(b);
        out.push({
          v: tex.createView({
            dimension: '2d',
            baseArrayLayer: f,
            arrayLayerCount: 1,
            baseMipLevel: m,
            mipLevelCount: 1,
          }),
          g: d.createBindGroup({
            layout: pipe.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: b } },
              { binding: 1, resource: envV },
              { binding: 2, resource: smp },
            ],
          }),
        });
      }
    return { out, bufs };
  }
  function fill(e, tex) {
    const C = cfg();
    if (!C) return;
    let c = cache.get(tex);
    if (!c || c.R !== st.rig || c.v !== api.version) {
      if (c) {
        const old = c.bufs;
        d.queue.onSubmittedWorkDone().then(() => old.forEach((b) => b.destroy()));
      }
      c = { R: st.rig, v: api.version, ...groups(tex, C, st.rig) };
      cache.set(tex, c);
    }
    for (const q of c.out) {
      const p = e.beginRenderPass({
        colorAttachments: [{ view: q.v, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      p.setPipeline(pipe);
      p.setBindGroup(0, q.g);
      p.draw(3);
      p.end();
    }
  }
  return {
    fill,
    cubes: () => H.cubes.filter((t) => t.width === 256),
    on: () => !!cfg(),
    key: () => {
      if (S.lightMirror !== seenO) {
        seenO = S.lightMirror;
        api.version++;
      }
      return api.version;
    },
  };
}
