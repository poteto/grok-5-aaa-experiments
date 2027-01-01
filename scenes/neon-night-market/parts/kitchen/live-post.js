import { fixedOf } from './drive.js';
import * as __sh from '../../core/speed-host.js';

import { buf, shader, viewProj } from '../../core/gpu.js';
import { exposureAt } from '../../core/look.js';
import { ACC_LIVE } from './wgsl.js';

const HDR = 'rgba16float';
const QUAD = `@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p*2.0-1.0, 0, 1); }`;

const PREP = /* wgsl */ `
struct F { a: vec4f, b: vec4f }; //
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> f: F;
@group(0) @binding(2) var dep: texture_depth_2d;
${QUAD}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f { var c = textureLoad(src, vec2i(fc.xy), 0); c = select(c, vec4f(0), c != c);
  if (f.a.z > 0.0) { let fl = smoothstep(0.6, 0.85, 1.0 - c.b / max(c.r, 1e-4)) * smoothstep(0.45, 0.7, c.g / max(c.r, 1e-4)); let e = max(c.r - f.a.w, 0.0); c = vec4f(c.rgb * (1.0 + f.a.z * fl * e * e / (0.3 + e)), c.a); }
  var coc = c.a * f.a.x;
  if (f.b.z > 0.5) { let z = textureLoad(dep, vec2i(fc.xy), 0); let zl = select(400.0, 0.05 / max(z, 1e-7), z > 0.0); coc = f.b.x * (zl - f.b.y) / zl; }
  return vec4f(min(c.rgb, vec3f(80.0)), clamp(coc, -f.a.y, f.a.y)); }
`;

const SCALE = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> k: vec4f;
${QUAD}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f { let c = textureLoad(src, vec2i(fc.xy), 0); var v = c.xy * k.x; let l = length(v); if (l > k.y) { v *= k.y / l; } return vec4f(v, c.z, c.w); }
`;

const VEL = /* wgsl */ `
struct U { vp: mat4x4f, res: vec4f, prev: array<vec4f, 6> }; //
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> V: array<vec4f>;
@group(0) @binding(2) var<storage, read> FR: array<vec4f>;
@group(0) @binding(3) var<storage, read> MV: array<vec4f>;
@group(0) @binding(4) var dep: texture_depth_2d;
struct O { @builtin(position) pos: vec4f, @location(0) a: vec4f, @location(1) b: vec4f };
fn xf(f: u32, p: vec3f) -> vec3f { let q = vec4f(p, 1); return vec3f(dot(FR[f*3u], q), dot(FR[f*3u+1u], q), dot(FR[f*3u+2u], q)); }
fn at(f: u32) -> vec3f { return vec3f(FR[f*3u].w, FR[f*3u+1u].w, FR[f*3u+2u].w); }
fn col(f: u32, k: u32) -> vec3f { return vec3f(FR[f*3u][k], FR[f*3u+1u][k], FR[f*3u+2u][k]); }
@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
  let A = V[i*2u]; let B = V[i*2u+1u]; let fa = u32(A.w); let fb = u32(B.x); var p: vec3f; var q: vec3f;
  if (fa != fb) {
    let t = normalize(col(fa, 2u) + 1e-9); let s0 = col(fa, 0u); let sd = normalize(s0 - t*dot(s0, t) + 1e-9); let up = cross(t, sd);
    p = mix(at(fa), at(fb), B.y) + sd*A.x + up*A.y + t*A.z; q = p - mix(MV[fa].xyz, MV[fb].xyz, B.y);
  } else {
    p = xf(fa, A.xyz);
    if (fa < 3u) { let h = vec4f(A.xyz, 1); let o = (fa - 1u)*3u; q = vec3f(dot(u.prev[o], h), dot(u.prev[o+1u], h), dot(u.prev[o+2u], h)); } else { q = p - MV[fa].xyz; }
  }
  var o: O; o.a = u.vp * vec4f(p, 1); o.b = u.vp * vec4f(q, 1); o.pos = o.a; return o;
}
@fragment fn fs(o: O) -> @location(0) vec4f {
  let z = textureLoad(dep, min(vec2i(o.pos.xy * 2.0), vec2i(u.res.xy) - 1), 0);
  if (o.pos.z < z * 0.985) { discard; }
  var v = (o.a.xy / o.a.w - o.b.xy / o.b.w) * vec2f(0.5, -0.5) * u.res.xy * u.res.z;
  let l = length(v); if (l > u.res.w * 6.0) { v = vec2f(0); } else if (l > u.res.w) { v *= u.res.w / l; }
  return vec4f(v, 0, 1);
}`;

export function velMesh(G, i0, i1, cell = 0.012, more = null) {
  const out = [],
    idx = new Uint32Array(i1 - i0 + (more ? more.ni : 0));
  let n = 0,
    nv = 0;
  const grid = new Map();
  const add = (G, i0, i1) => {
    const map = new Int32Array(G.nv).fill(-1),
      V = G.v;
    const get = (i) => {
      if (map[i] >= 0) return map[i];
      const o = i * 20,
        fa = V[o + 3],
        fb = V[o + 7],
        m = V[o + 11];
      let k = -1;
      if (fa === 1 || fa === 2) {
        const key =
          fa * 1e9 +
          (Math.floor(V[o] / cell) + 500) * 1e6 +
          (Math.floor(V[o + 1] / cell) + 500) * 1e3 +
          (Math.floor(V[o + 2] / cell) + 500);
        k = grid.get(key) ?? -1;
        if (k < 0) grid.set(key, nv);
      }
      if (k < 0) {
        k = nv++;
        const curve = fa !== fb && (m < 7.5 || m > 39.5);
        out.push(V[o], V[o + 1], V[o + 2], fa, curve ? fb : fa, V[o + 10], 0, 0);
      }
      return (map[i] = k);
    };
    for (let i = i0; i < i1; i += 3) {
      const a0 = G.idx[i];
      if (V[a0 * 20 + 3] < 1) continue;
      const a = get(a0),
        b = get(G.idx[i + 1]),
        c = get(G.idx[i + 2]);
      if (a === b || b === c || a === c) continue;
      idx[n++] = a;
      idx[n++] = b;
      idx[n++] = c;
    }
  };
  add(G, i0, i1);
  if (more) add(more, 0, more.ni);
  return { v: new Float32Array(out), idx: idx.subarray(0, n), ni: n };
}

function unmoving(food, drive, mesh, d0) {
  const P = food.P,
    C = food.N * 3;
  if (!fixedOf(drive) || !(P instanceof Float32Array) || P.length < C * food.F) return false;
  for (let i = 0; i < C; i++) if (!Number.isFinite(P[i])) return false;
  for (let i = 0; i < mesh.v.length; i += 8)
    for (const f of [mesh.v[i + 3], mesh.v[i + 4]]) if (!(f >= 1 && f < d0)) return false;
  for (let i = C; i < C * food.F; i++) if (P[i] !== P[i - C]) return false;
  return true;
}

export async function makeLivePost(host, K, { fb, FR, LF, lin, mesh }) {
  const { d } = host,
    { drive, food, fire } = K;
  const [mP, mS, mV, mF] = await Promise.all(
    [
      [PREP, 'k-live-prep'],
      [SCALE, 'k-live-scale'],
      [VEL, 'k-live-vel'],
      [ACC_LIVE, 'k-live-fin'],
    ].map(([c, n]) => shader(d, c, n)),
  );
  const lay = (vis, L) =>
    d.createBindGroupLayout({ entries: L.map((e, i) => ({ binding: i, visibility: vis, ...e })) });
  const grp = (layout, res) =>
    d.createBindGroup({
      layout,
      entries: res.map((r, i) => ({ binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  const UN = { buffer: { type: 'uniform' } },
    RO = { buffer: { type: 'read-only-storage' } },
    T2 = { texture: {} },
    TD = { texture: { sampleType: 'depth' } };
  const LP = lay(2, [T2, UN, TD]),
    LS = lay(2, [T2, UN]),
    LV = lay(3, [UN, RO, RO, RO, TD]);
  const mk = (layout, m, vs, fs, ds) =>
    d.createRenderPipelineAsync({
      layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
      vertex: { module: m, entryPoint: vs },
      fragment: { module: m, entryPoint: fs, targets: [{ format: layout === LF ? host.fmt : HDR }] },
      ...(ds ? { depthStencil: { format: 'depth32float', ...ds } } : {}),
    });
  const [pP, pS, pV, pF] = await Promise.all([
    mk(LP, mP, 'vq', 'fs'),
    mk(LS, mS, 'vq', 'fs'),
    mk(LV, mV, 'vs', 'fs', { depthWriteEnabled: true, depthCompare: 'greater' }),
    mk(LF, mF, 'vq', 'ffin'),
  ]);
  const prepB = buf(d, new Float32Array(8), GPUBufferUsage.UNIFORM),
    scB = buf(d, new Float32Array(4), GPUBufferUsage.UNIFORM),
    finB = buf(d, new Float32Array(16), GPUBufferUsage.UNIFORM);
  const VU = new Float32Array(44),
    vuB = buf(d, VU, GPUBufferUsage.UNIFORM);
  const MV = new Float32Array(K.nFrames * 4),
    mvB = buf(d, MV),
    D3 = new Float32Array(food.N * 3);
  const vb = buf(d, mesh.v.length ? mesh.v : new Float32Array(8)),
    ib = buf(d, mesh.ni ? mesh.idx : new Uint32Array(3), GPUBufferUsage.INDEX);
  let W = 0,
    H = 0,
    T = null,
    RT = null;
  const pinned = FR && unmoving(food, drive, mesh, K.d0) ? { ...fixedOf(drive), motion: food.motion, P: food.P } : null;
  const still = (t) => {
    if (
      !pinned ||
      drive.wok !== pinned.wok ||
      drive.ladle !== pinned.ladle ||
      food.motion !== pinned.motion ||
      food.P !== pinned.P
    )
      return false;
    const a = drive.wok(t),
      b = drive.ladle(t);
    for (let i = 0; i < 12; i++) if (FR[12 + i] !== Math.fround(a[i]) || FR[24 + i] !== Math.fround(b[i])) return false;
    return true;
  };
  const quad = (e, view, p, g) => {
    const q = e.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    q.setPipeline(p);
    q.setBindGroup(0, g);
    q.draw(3);
    q.end();
  };
  const velTargets = () => {
    const rt = RT,
      tex = T.tex;
    if (rt.tex && rt.tex.vel) {
      const vw = rt.tex.vel.width,
        vh = rt.tex.vel.height;
      T.vc = tex(vw, vh);
      T.vd = tex(vw, vh, 'depth32float', 16).createView();
      T.gS = grp(LS, [T.vc.createView(), scB]);
      T.gV = grp(LV, [vuB, vb, fb, mvB, rt.dep]);
    }
  };
  return {
    shLens: { mod: mP, host },
    still,
    resize(w, h, rt) {
      W = w;
      H = h;
      RT = rt;
      if (T) T.own.forEach((t) => t.destroy());
      const own = [],
        tex = (tw, th, format = HDR, usage = 20 | 2) => {
          const t = d.createTexture({ size: [Math.max(1, tw), Math.max(1, th)], format, usage });
          own.push(t);
          return t;
        };
      T = { own, tex, cp: null, gP: null, gF: grp(LF, [rt.dof, finB, rt.up[0], lin]) };
      if (!pinned) velTargets();
    },
    prep(e, t, cam, O, F) {
      const lens = cam.lens || {},
        ap = lens.aperture ?? O.aperture,
        hap = host.look.aperture || 0.0028;
      const gap = (O.fillGap ?? 1.1) / Math.sqrt(24),
        k = Math.sqrt(1 + gap * gap) * (O.liveDof ?? 1);
      const fd =
        cam.focusDistance ||
        Math.hypot(cam.target[0] - cam.position[0], cam.target[1] - cam.position[1], cam.target[2] - cam.position[2]);
      const per = ((ap * k) / fd / Math.tan(cam.fovY / 2)) * H * 0.5;
      d.queue.writeBuffer(
        prepB,
        0,
        new Float32Array([
          (ap / hap) * k,
          O.liveCoc ?? 24,
          (O.over ?? 0) * Math.min(1, fire.power(t) * 2),
          O.overAt ?? 0.5,
          per,
          fd,
          cam.focusDistance ? 0 : 1,
          0,
        ]),
      );
      if (F && F.stage === 'volume' && F.colorTex === RT.tex.comp && typeof F.snapshot === 'function') {
        const s = F.snapshot(e);
        if (s !== T.cp) {
          T.cp = s;
          T.gP = grp(LP, [s, prepB, RT.dep]);
        }
      } else {
        if (!T.mine) {
          T.mine = T.tex(W, H);
          T.gM = grp(LP, [T.mine.createView(), prepB, RT.dep]);
        }
        e.copyTextureToTexture({ texture: RT.tex.comp }, { texture: T.mine }, [W, H]);
        quad(e, RT.comp, pP, T.gM);
        return;
      }
      quad(e, RT.comp, pP, T.gP);
    },
    velocity(e, t, cam, F, O) {
      if (!T.gV && pinned) velTargets();
      if (!T.gV) return;
      const lens = cam.lens || {},
        sh = (lens.shutter ?? O.shutter) * (O.liveBlur ?? 1),
        dt = F.dt || 1 / 60,
        maxV = F.maxVel || (20 * H) / 1080;
      if (!(sh > 0)) return;
      const scale = sh / dt,
        hk = F.shutter > 0 ? scale / F.shutter : 1;
      if (Math.abs(hk - 1) > 0.02) {
        d.queue.writeBuffer(scB, 0, new Float32Array([hk, maxV, 0, 0]));
        e.copyTextureToTexture({ texture: RT.tex.vel }, { texture: T.vc }, [T.vc.width, T.vc.height]);
        quad(e, F.color, pS, T.gS);
      }
      if (!mesh.ni) return;
      const t0 = Math.max(0, t - dt / 2),
        t1 = t0 + dt;
      VU.set(viewProj(cam, W / H), 0);
      VU.set([W, H, scale, maxV], 16);
      const back = (now, a, b, o) => {
        for (let i = 0; i < 12; i++) VU[o + i] = now[i] - (b[i] - a[i]);
      };
      back(drive.wok(t), drive.wok(t0), drive.wok(t1), 20);
      back(drive.ladle(t), drive.ladle(t0), drive.ladle(t1), 32);
      d.queue.writeBuffer(vuB, 0, VU);
      food.motion(t0, t1, D3);
      for (let i = 0, o = K.f0 * 4; i < food.N; i++, o += 4) {
        MV[o] = D3[i * 3];
        MV[o + 1] = D3[i * 3 + 1];
        MV[o + 2] = D3[i * 3 + 2];
      }
      d.queue.writeBuffer(mvB, 0, MV, 0, K.d0 * 4);
      const p = e.beginRenderPass({
        colorAttachments: [{ view: F.color, loadOp: 'load', storeOp: 'store' }],
        depthStencilAttachment: { view: T.vd, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' },
      });
      p.setPipeline(pV);
      p.setBindGroup(0, T.gV);
      p.setIndexBuffer(ib, 'uint32');
      p.drawIndexed(mesh.ni);
      p.end();
    },
    final(e, t, cam, F, O) {
      const lk = host.look,
        lens = cam.lens || {};
      d.queue.writeBuffer(
        finB,
        0,
        new Float32Array([
          O.hot ?? 0.7,
          exposureAt(lk, t) * O.exposure * (lens.exposure ?? 1),
          lk.bloom * O.bloom,
          lens.vignette ?? lk.vignette,
          lk.sat * O.sat,
          O.grain,
          Math.round(t * 1000) % 100000,
          lens.fringe ?? O.fringe,
          ...O.wb,
          O.contrast,
          (O.glare ?? 0) * Math.min(1, fire.power(t) * 2),
          O.clip ?? 0,
          O.liveAA ?? 0.6,
          0,
        ]),
      );
      const p = e.beginRenderPass({
        colorAttachments: [{ view: F.color, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      p.setPipeline(pF);
      p.setBindGroup(0, T.gF);
      p.draw(3);
      p.end();
    },
  };
}
