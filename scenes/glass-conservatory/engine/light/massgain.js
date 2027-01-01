import { U, B } from '../frame/base.js';
import { COMMON_WGSL } from '../shaders/common.js';
import { tex } from '../gpu.js';

const COMMON = /* wgsl */ `
struct HeirIn { uv: vec2f, z: f32, vp: vec3f, ray: vec3f, wp: vec3f, N: vec3f, al: vec3f, leaf: f32, petal: f32, c: vec3f, fi: f32, vis: f32 };
struct HeirGain { fill: f32, sun: f32, tint: f32, held: f32, w: f32 };
fn heirPetal(al: vec3f) -> f32 { return smoothstep(0.95, 1.4, max(al.r, al.b) / max(al.g, 1e-3)); }
`;
const HOLD = [32, 18];

export const MASS_WGSL = /* wgsl */ `
fn heirMass(g: vec4f, bal: vec4f) -> vec4f {
  let h = bal.x * g.w;
  return vec4f(exp2(g.x - h), exp2(g.y - h * bal.y), g.z, 0.0);
}
fn heirMassTint(t: f32) -> vec3f { return max(vec3f(1.0) + vec3f(-0.05, 0.03, -0.14) * t, vec3f(0.5)); }
`;

const gainCode = (parts) =>
  COMMON_WGSL +
  U(1) +
  B(['col', 'ind', 'alb', 'nrm', 'gth', 'cz', 'sm:s', 'MG:vec4f', ...parts.flatMap((p) => p.binds)], 1) +
  COMMON +
  parts.map((p) => p.wgsl).join('\n') +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let q = vec2i(i.pos.xy); let z = textureLoad(cz, q, 0).a;
  if (z > 60.0) { return vec4f(0.0); }
  let m = vec2i(P.res.xy) - 1; var p = min(q * 2, m); var I = textureLoad(ind, p, 0);
  if (abs(I.a - z) > z * 0.01) {
    for (var k = 1; k < 4; k++) {
      let o = min(q * 2 + vec2i(k & 1, k >> 1), m); let J = textureLoad(ind, o, 0); if (J.a < I.a) { I = J; p = o; }
    }
  }
  let A = textureLoad(alb, p, 0);
  if (all(A.rgb == vec3f(0.0))) { return vec4f(0.0); }
  var s: HeirIn;
  s.uv = (vec2f(p) + 0.5) * P.res.zw; s.z = I.a; s.vp = vpos(s.uv, I.a);
  s.ray = P.right.xyz * s.vp.x + P.up.xyz * s.vp.y + P.fwd.xyz * s.vp.z; s.wp = F.camPos.xyz + s.ray;
  s.N = normalize(textureLoad(nrm, p, 0).xyz * 2.0 - 1.0 + vec3f(0.0, 1e-4, 0.0));
  s.al = A.rgb * A.rgb; s.leaf = A.a; s.petal = heirPetal(s.al) * A.a;
  s.c = textureLoad(col, p, 0).rgb; s.fi = lum(min(I.rgb, s.c)); s.vis = textureLoad(gth, q, 0).a;
  var o = vec4f(0.0);
  ${parts.map((p, k) => `  if (MG[${k}] > 0.5) { let g = ${p.fn}(s); o += vec4f(g.fill, g.sun, g.tint, g.w); }`).join('\n')}
  return o;
}`;

const seenCode = (p) =>
  COMMON_WGSL +
  U(1) +
  B(['col', 'ind', 'alb', 'sm:s', ...p.binds], 1) +
  COMMON +
  p.wgsl +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  var acc = vec2f(0.0); let cell = vec2f(1.0 / ${HOLD[0]}.0, 1.0 / ${HOLD[1]}.0);
  for (var k = 0; k < 4; k++) {
    let p = vec2i((i.uv + (vec2f(f32(k & 1), f32(k >> 1)) - 0.5) * 0.5 * cell) * P.res.xy);
    let A = textureLoad(alb, p, 0); if (A.a < 0.99) { continue; }
    let I = textureLoad(ind, p, 0); if (I.a > 60.0) { continue; }
    var s: HeirIn;
    s.uv = (vec2f(p) + 0.5) * P.res.zw; s.z = I.a; s.vp = vpos(s.uv, I.a);
    s.ray = P.right.xyz * s.vp.x + P.up.xyz * s.vp.y + P.fwd.xyz * s.vp.z; s.wp = F.camPos.xyz + s.ray;
    s.N = vec3f(0.0, 1.0, 0.0); s.al = A.rgb * A.rgb; s.leaf = A.a; s.petal = heirPetal(s.al);
    s.c = textureLoad(col, p, 0).rgb; s.fi = lum(min(I.rgb, s.c)); s.vis = 1.0;
    let g = ${p.fn}(s);
    if (g.w <= 0.0) { continue; }
    let l = log2(max(lum(s.c) * P.fr.z, 1e-4) / 0.18) + 1.5;
    let w = g.w * (0.25 + exp(-l * l / 6.0));
    acc += vec2f(g.held * w, w);
  }
  return vec4f(acc * 0.25, 0.0, 1.0);
}`;
const ROWS =
  B(['src'], 0, 0) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  var s = vec2f(0.0);
  for (var x = 0; x < ${HOLD[0]}; x++) { s += textureLoad(src, vec2i(x, i32(i.pos.y)), 0).xy; }
  return vec4f(s / ${HOLD[0]}.0, 0.0, 1.0);
}`;
const MEAN =
  B(['src', 'MG:vec4f'], 0, 0) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  var s = vec2f(0.0);
  for (var y = 0; y < ${HOLD[1]}; y++) { s += textureLoad(src, vec2i(0, y), 0).xy; }
  return vec4f(clamp(s.x / (s.y + ${(HOLD[1] * 0.05).toFixed(2)}), -0.8, 0.8) * MG.z, MG.w, 0.0, 1.0);
}`;
const APPLY =
  U(0) +
  B(['col', 'ind', 'alb', 'mg', 'mbal', 'sm:s']) +
  MASS_WGSL +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); let I = textureLoad(ind, p, 0);
  if (I.a > 60.0) { return vec4f(1.0); }
  let c = textureLoad(col, p, 0).rgb; let leaf = textureLoad(alb, p, 0).a;
  let g = heirMass(textureSampleLevel(mg, sm, i.uv, 0.0), textureLoad(mbal, vec2i(0), 0));
  let y = max(lum(c), 1e-4); let share = saturate(lum(min(I.rgb, c)) / y * mix(1.0, 1.5, leaf));
  return vec4f(mix(vec3f(g.y), g.x * heirMassTint(g.z), share), 1.0);
}`;

const knobs = (pc) => {
  const C = pc.heirCanopy;
  return C?.set ? [C.stats?.off, ...Object.values(C.set)].join() : '';
};

export async function addMass(r, part, pc = r.post) {
  const d = r.device,
    HDR = 'rgba16float';
  let M = pc.heirMass;
  if (!M) {
    M = pc.heirMass = { parts: [], key: '', pipe: null, seenPipe: null, T: null, used: false };
    M.U = { buffer: d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) };
    const T = (w, h) => {
      const t = tex(d, w, h, HDR, GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING);
      t.v = t.createView();
      return t;
    };
    M.seen = T(...HOLD);
    M.rows = T(1, HOLD[1]);
    M.bal = T(1, 1);
    M.none = T(1, 1);
    const n0 = pc.jobs.length;
    pc.mk('heirMassRows', ROWS, HDR);
    pc.mk('heirMassMean', MEAN, HDR);
    const late = () => {
      const n = pc.jobs.length;
      pc.mk('heirMassApply', APPLY, HDR, {
        color: { srcFactor: 'zero', dstFactor: 'src' },
        alpha: { srcFactor: 'zero', dstFactor: 'one' },
      });
      return Promise.all(pc.jobs.splice(n));
    };
    M.late = () => (M.lateJob ||= late().catch((e) => console.warn('form gains skipped: ' + (e?.message || e))));
    if (!pc.heirContact || !pc.heirForm || r.opts?.tune?.form_keep) M.late();
    M.ready = Promise.all(pc.jobs.splice(n0));
    M.ready.catch(() => {});
    M.run = (e) => {
      const idle = { mg: M.none, mbal: M.none };
      if (!M.pipe || r.skip?.gi || pc.set.giDebug || r.env.debugView || !pc.gh) return idle;
      const on = M.parts.map((p) => !!p.live());
      if (!on.some(Boolean)) return idle;
      if (M.key !== pc.cz) {
        M.T?.destroy();
        M.key = pc.cz;
        M.T = T(pc.cz.width, pc.cz.height);
      }
      const res = { col: r.hdrTex, ind: r.indTex, alb: r.albTex, nrm: r.nrmTex, gth: pc.gh[pc.k], cz: pc.cz, MG: M.U };
      let held = null;
      M.parts.forEach((p, k) => {
        Object.assign(res, p.res);
        if (on[k]) {
          p.frame?.();
          if (p.hold) held = p;
        }
      });
      const h = held ? held.hold() : [0, 0],
        u = [on[0] ? 1 : 0, on[1] ? 1 : 0, h[0], h[1]],
        uk = u.join();
      if (uk !== M.uk) {
        M.uk = uk;
        d.queue.writeBuffer(M.U.buffer, 0, new Float32Array(u));
      }
      pc.pass(e, M.pipe, M.T, res);
      let mbal = M.none;
      if (held && h[0] > 0) {
        if (!pc.heirSave || pc.heirSave.due('mMass', uk + M.id + knobs(pc))) {
          pc.pass(e, M.seenPipe, M.seen, res);
          pc.pass(e, 'heirMassRows', M.rows, { src: M.seen });
          pc.pass(e, 'heirMassMean', M.bal, { src: M.rows, MG: M.U });
        }
        mbal = M.bal;
      }
      M.used = true;
      return { mg: M.T, mbal };
    };
    M.feat = {
      name: 'hrform-mass',
      owner: 'form',
      after_gi(e) {
        if (
          !M.used &&
          !M.lateJob &&
          M.pipe &&
          !r.skip?.gi &&
          !pc.set.giDebug &&
          !r.env.debugView &&
          M.parts.some((p) => p.live())
        )
          M.late();
        if (!M.used && pc.P.heirMassApply?.pipe) {
          const g = M.run(e);
          if (M.used) pc.pass(e, 'heirMassApply', pc.lit, { col: r.hdrTex, ind: r.indTex, alb: r.albTex, ...g }, true);
        }
        M.used = false;
      },
    };
    r.features.push(M.feat);
    M.build = async (parts) => {
      const id = (M.id = (M.id || 0) + 1),
        n = pc.jobs.length,
        hp = parts.find((p) => p.hold);
      if (!parts.length) {
        M.parts = [];
        M.pipe = null;
        return;
      }
      pc.mk('heirMass' + id, gainCode(parts), HDR);
      if (hp) pc.mk('heirMassSeen' + id, seenCode(hp), HDR);
      await Promise.all([M.ready, ...pc.jobs.splice(n)]);
      if (id === M.id) {
        M.parts = parts;
        M.pipe = 'heirMass' + id;
        M.seenPipe = hp ? 'heirMassSeen' + id : null;
      }
    };
    M.want = [];
  }
  M.want = [...M.want.filter((p) => p.name !== part.name), part].slice(0, 2);
  if (!M.next)
    M.next = Promise.resolve().then(() => {
      M.next = null;
      return M.build(M.want);
    });
  await M.next;
  return () => {
    part.live = () => false;
    M.want = M.want.filter((p) => p !== part);
    if (M.parts.includes(part)) {
      M.pipe = null;
      M.build(M.want).catch(() => {});
    }
  };
}
