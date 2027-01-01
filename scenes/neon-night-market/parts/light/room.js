import { lum, unit, sub, add, mul, had, nrm, mix, len, clamp, dot, irradiance, saturate, kelvin } from './rig.js';

export const STATION = {
  on: 1,
  gain: 1,
  match: 0,
  range: [0.6, 1.8],
  seen: 0,
  target: 0,
  open: 0,
  openMax: 0.6,
  max: 4,
  shadows: 2,
  soft: 4,
  amb: 0,
  ambK: 1,
  fire: 1,
  fireSat: 1,
  spill: 1,
  spillMix: 0,
  spillReach: 0,
  spillE: 0,
  spillC: null,
  spillAt: null,
  fireReach: 0,
  steamKey: 1,
  steamAmb: 1,
  steamBounce: 0.02,
  steam: {},
  steamAt: null,
  steamFire: 0,
  steamFireC: null,
  steamTail: 0,
  steamX0: {},
  steam0: null,
  steamX: {},
  more: {},
  lamps: [],
  shared: 1,
  follow: 0,
  ambC: null,
  amb2C: null,
  steamC: null,
  duck: 0,
};

export const ROOM = {
  on: 1,
  base: 1,
  tint: [1, 1, 1],
  desat: 0,
  far: 1,
  r0: 1.5,
  r1: 5,
  high: 0,
  key: 1,
  fire: 1,
  glow: 0,
  tex: 0.6,
  e0: 0.12,
  spec: 0.5,
  wrap: 0.15,
  max: 0,
  maxL: 4,
  reach: 0,
  ground: 0.7,
  emit: 1,
  lane: 0.6,
  laneX: 0,
  setFire: 0,
  lift: 0,
  guard: 0,
  guardAdd: 0,
  at: [0, 0, 0],
  hue: 0.5,
  farTint: [1, 1, 1],
  fireUp: 0,
  fireR: 0,
  fireReach: 0,
  fireMax: 0,
  keyR: 0,
};

const NL = 10,
  HEAD = 16;
const WGSL = /* wgsl */ `
struct P { eye: vec4f, f: vec4f, r: vec4f, u: vec4f, res: vec4f,
  c: vec4f, base: vec4f, fall: vec4f, misc: vec4f, mat: vec4f, glow: vec4f, lane: vec4f, pad0: vec4f, pad1: vec4f, pad2: vec4f, pad3: vec4f,
  L: array<vec4f, ${NL * 4}> };
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var gA: texture_2d<f32>;
@group(0) @binding(3) var gB: texture_2d<f32>;
@group(0) @binding(4) var gC: texture_2d<f32>;
@group(0) @binding(5) var gZ: texture_depth_2d;
@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(q * 2.0 - 1.0, 0, 1); }
fn octD(e: vec2f) -> vec3f { var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy); let c0 = textureLoad(src, px, 0); let z = textureLoad(gZ, px, 0);
  if (z <= 0.0) { return c0; }
  let nd = fc.xy * p.res.zw * vec2f(2, -2) + vec2f(-1, 1) - p.misc.xy;
  let ray = p.f.xyz + p.r.xyz * nd.x * p.f.w * p.r.w + p.u.xyz * nd.y * p.f.w;
  let w = p.eye.xyz + ray * (0.05 / z);
  let b = textureLoad(gB, px, 0); let m = i32(textureLoad(gC, px, 0).w + 0.5); let mm = m % 64;
  let ga = textureLoad(gA, px, 0); var alb = ga.rgb * ga.rgb;
  var n = octD(b.xy); if (dot(n, ray) > 0.0) { n = -n; }
  let ground = mm == 21; if (ground) { n = vec3f(0, 1, 0); alb = vec3f(0.06); }
  var share = mix(1.0, p.lane.y, smoothstep(p.lane.x, p.lane.x + 2.5, w.x));
  if (ground) { share *= p.misc.w; }
  if (mm == 19 || mm == 20 || mm == 24) { return vec4f(c0.rgb * mix(1.0, p.lane.z, share), c0.a); }

  let l0 = lum(c0.rgb);
  let fr = smoothstep(p.fall.y, p.fall.z, length((w - p.c.xyz) * vec3f(1, 0.8, 1)));
  var gain = p.base.rgb * mix(vec3f(1), p.pad1.rgb * p.fall.x, fr) * (1.0 - p.fall.w * smoothstep(1.7, 3.2, w.y));
  if (p.lane.w > 0.0) { gain *= 1.0 + p.lane.w / (1.0 + l0 / 0.012); }
  if (p.pad1.w > 0.0) { gain = min(gain, vec3f(1)) + max(gain - 1.0, vec3f(0)) / (1.0 + l0 / p.pad1.w); }
  let base = mix(c0.rgb, vec3f(l0), p.base.w) * gain;
  var keep = 1.0;
  if (p.pad2.x > 0.0) { keep = 1.0 / (1.0 + l0 / p.pad2.x); }

  //
  let seen = min(c0.rgb / p.mat.y, vec3f(1.2));
  let seenN = mix(vec3f(lum(seen)), seen, p.pad2.y);
  let refl = mix(alb, seenN, p.mat.x);
  let metal = mm == 1 || mm == 2;
  let rough = mix(select(select(0.75, 0.4, mm == 7 || mm == 8 || mm == 9), 0.4, metal), 0.25, clamp(b.w, 0.0, 1.0));
  let v = -normalize(ray);
  var add = vec3f(0);
  let cnt = min(i32(p.c.w), ${NL});
  for (var i = 0; i < cnt; i++) {
    let A = p.L[i * 4]; let I = p.L[i * 4 + 1]; let D = p.L[i * 4 + 2]; let X = p.L[i * 4 + 3];
    let dv = A.xyz - w; let d2 = max(dot(dv, dv), 1e-4); let dl = sqrt(d2); let l = dv / dl;
    var k = 1.0 / (d2 + A.w * A.w);
    if (D.w > -1.5) { k *= smoothstep(D.w, max(X.x, D.w + 1e-3), -dot(l, D.xyz)); }
    if (X.y > 0.0) { let q = d2 / (X.y * X.y); k /= 1.0 + q * q; }
    var E = I.rgb * k; let el = lum(E);
    if (el < 0.004) { continue; }
    let mx = select(p.glow.w, I.w, I.w > 0.0);
    if (mx > 0.0) { E /= 1.0 + el / mx; }
    let nl = dot(n, l);
    let dif = max((nl + p.mat.w) / (1.0 + p.mat.w), 0.0);
    if (dif <= 0.0) { continue; }
    var f = refl * dif / 3.14159;
    if (p.mat.z > 0.0 && nl > 0.0) {
      let h = normalize(l + v); let a = clamp(rough * rough + A.w / dl * 0.5, 0.08, 1.0); let a2 = a * a; let nh = max(dot(n, h), 0.0);
      let dd = nh * nh * (a2 - 1.0) + 1.0; let gg = a2 / (3.14159 * dd * dd);
      let f0 = select(vec3f(0.04), alb, metal);
      let F = f0 + (1.0 - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0);
      f = f * select(1.0, 0.5, metal) + min(F * gg * 0.25 * nl, vec3f(2.0)) * p.mat.z;
    }
    add += f * E;
  }
  add += refl * p.glow.rgb;
  return vec4f(min(mix(c0.rgb, base + add * keep, share), vec3f(60)), c0.a);
}`;

const roomOf = (st) => {
  const R = st.rig;
  if (!st.on || !R || st.noRoom) return null;
  const c = R.C.room;
  if (c === 0 || (c && c.on === 0)) return null;
  return { ...ROOM, ...(c || {}) };
};

export async function makeRoomPass(host, st) {
  const d = host.device || host.d;
  const mod = await host.shader(WGSL, 'light-room');
  const T = { texture: { sampleType: 'unfilterable-float' } };
  const lay = d.createBindGroupLayout({
    entries: [{ buffer: { type: 'uniform' } }, T, T, T, T, { texture: { sampleType: 'depth' } }].map((e, i) => ({
      binding: i,
      visibility: 2,
      ...e,
    })),
  });
  const pipe = await d.createRenderPipelineAsync({
    layout: d.createPipelineLayout({ bindGroupLayouts: [lay] }),
    vertex: { module: mod, entryPoint: 'vq' },
    fragment: { module: mod, entryPoint: 'fs', targets: [{ format: host.hdr || 'rgba16float' }] },
  });
  const U = new Float32Array((HEAD + NL * 4) * 4),
    ub = host.buf(U, GPUBufferUsage.UNIFORM);
  let G = null,
    snap = null,
    RT = null,
    cfgFor = null,
    C = null,
    picked = null,
    lamps = [];
  const set = (i, v, w = 0) => {
    const o = i * 4;
    U[o] = v[0];
    U[o + 1] = v[1];
    U[o + 2] = v[2];
    U[o + 3] = w;
  };
  return {
    name: 'light-room',
    order: -10,
    studio: false,
    resize(w, h, rt) {
      RT = rt;
      G = null;
      snap = null;
    },
    opaque(e, t, cam, F) {
      const R = st.rig;
      if (!st.on || !R || !RT || !RT.gb || st.noRoom) return;
      if (cfgFor !== R) {
        cfgFor = R;
        C = roomOf(st);
      }
      if (!C) return;
      const s = F.snapshot(e);
      if (s !== snap) {
        snap = s;
        G = d.createBindGroup({
          layout: lay,
          entries: [{ buffer: ub }, s, RT.gb[0], RT.gb[1], RT.gb[2], RT.dep].map((resource, binding) => ({
            binding,
            resource,
          })),
        });
      }
      U.fill(0);
      set(0, F.eye, t);
      set(1, F.f, F.tanHalf);
      set(2, F.r, F.aspect);
      set(3, F.u);
      U.set([F.w, F.h, 1 / F.w, 1 / F.h], 16);
      set(6, mul(C.tint, C.base), C.desat);
      U.set([C.far, C.r0, C.r1, C.high], 28);
      U.set([F.shift[0], F.shift[1], 0, C.ground], 32);
      U.set([C.tex, C.e0, C.spec, C.wrap], 36);
      const lv = R.level(t);
      set(10, mul(R.fcol, (C.glow * R.C.fire.peak * R.ref * lv * R.flick(t, R.C.fire.flicker * 0.6)) / Math.PI), C.max);
      U.set([C.laneX, C.lane, C.emit, C.lift], 44);
      let n = 0;
      const put = (l, g, mx = 0) => {
        if (n >= NL || !(g > 0)) return;
        const o = HEAD + n++ * 4;
        set(o, l.pos, l.r);
        set(o + 1, mul(l.I, g), mx);
        if (l.dir) {
          if (l.co === undefined) {
            set(o + 2, l.dir, 0);
            U.set([1, l.reach || (l.fire ? 0 : C.reach), 0, 0], (o + 3) * 4);
          } else {
            set(o + 2, l.dir, l.co);
            U.set([l.ci, l.reach || C.reach, 0, 0], (o + 3) * 4);
          }
        } else {
          U.set([0, -1, 0, -2, 0, l.reach || (l.fire ? 0 : C.reach), 0, 0], (o + 2) * 4);
        }
      };
      set(13, C.farTint, C.guard);
      U.set([C.guardAdd || C.guard, C.hue, 0, 0], 56);
      for (const f of R.fire(t))
        put(
          C.fireUp || C.fireR || C.fireReach
            ? {
                ...f,
                pos: [f.pos[0], f.pos[1] + C.fireUp * Math.min(1, lv * 1.5), f.pos[2]],
                r: Math.max(f.r, C.fireR),
                reach: C.fireReach || f.reach,
              }
            : f,
          C.fire * (C.fireReach ? (R.unreach ?? 1) : 1),
          C.fireMax,
        );
      if (picked !== R) {
        picked = R;
        const near = R.direct.filter((l) => !l.own && !l.src.host && (l.src.room ?? 1) > 0),
          far = R.all.filter((l) => !R.direct.includes(l) && !l.src.host && l.src.room > 0);
        const cap = NL - 1,
          named = [...near, ...far].filter((l) => l === R.key || l.src.room > 0);
        lamps = [...named, ...near.filter((l) => !named.includes(l))].slice(
          0,
          Math.min(cap, Math.max(C.maxL, named.length)),
        );
      }
      lamps.forEach((l) => {
        let g = C.key * (l.src.room ?? 1) * (l.anim ? l.anim(t) : 1);
        const kr = l.src.roomR ?? C.keyR;
        if (kr > l.r) {
          const d2 = (l.src.dist ?? len(sub(l.pos, R.F.burner))) ** 2;
          g *= (d2 + kr * kr) / (d2 + l.r * l.r);
          l = { ...l, r: kr };
        }
        put(l, g);
      });
      const b0 = R.F.burner;
      set(
        5,
        [
          b0[0] + R.back[0] * C.at[0] + R.side[0] * C.at[2],
          b0[1] + C.at[1],
          b0[2] + R.back[2] * C.at[0] + R.side[2] * C.at[2],
        ],
        n,
      );
      d.queue.writeBuffer(ub, 0, U);
      const p = e.beginRenderPass({ colorAttachments: [{ view: F.color, loadOp: 'load', storeOp: 'store' }] });
      p.setPipeline(pipe);
      p.setBindGroup(0, G);
      p.draw(3);
      p.end();
    },
  };
}

const kFall = (l, p) => {
  const dv = sub(p, l.p),
    d2 = Math.max(dv[0] ** 2 + dv[1] ** 2 + dv[2] ** 2, 1e-6);
  let k = 1 / (d2 + l.r * l.r);
  if (l.co > -1.5) {
    const c = (dv[0] * l.d[0] + dv[1] * l.d[1] + dv[2] * l.d[2]) / Math.sqrt(d2),
      u = clamp((c - l.co) / Math.max(l.ci - l.co, 1e-4));
    k *= u * u * (3 - 2 * u);
  }
  if (l.reach > 0) {
    const q = d2 / (l.reach * l.reach);
    k /= 1 + q * q;
  }
  return k;
};

const TRANSIENT = new Set(['shutter', 'livePost', 'samples']);
export function joinStation(S, st) {
  const K = S.kitchen,
    wk = (S.layout && S.layout.stall && S.layout.stall.wok) || [-1.05, 1.02, -3.6];
  const near = (p) => p && Math.hypot(p[0] - wk[0], p[2] - wk[2]) < 2;
  let RM = null,
    Q = null,
    fixed = null;
  const keep = () => (RM ? RM.setFire : 1);
  const wrap = (l) => {
    if (l.__lr) return;
    l.__lr = 1;
    const a0 = l.anim || (() => 1);
    l.anim = (t) => a0(t) * keep();
  };
  for (const l of S.lights || []) if (l.role === 'fire' && near(l.pos)) wrap(l);
  st.adopt = (L) => {
    for (const l of L || []) if (l.role === 'fire' && near(l.pos) && !(S.lights || []).includes(l)) wrap(l);
  };
  if (!K || !K.O)
    return () => {
      RM = roomOf(st);
    };
  const keep0 = (st.k0 ||= {
    O0: { ...K.O },
    rig0: K.rig,
    smoke0: K.smokeLight,
    wall0: K.wallOff,
    amb0: K.amb,
    amb20: K.amb2,
  });
  const { O0, rig0, smoke0, wall0, amb0, amb20 } = keep0;
  K.wallOff = () => (RM ? true : wall0 ? wall0() : false);
  const steady = (l) => !l.fire && l.name !== undefined;
  const build = (L, C0) => {
    const R = st.rig,
      at = [C0[0], C0[1] + 0.12, C0[2]];
    const out = nrm([-R.back[0], 0, -R.back[2]]),
      nSeen = nrm(add([0, 1, 0], mul(out, 0.8)));
    const facing = (p) => (Q.seen ? Math.max(0, (dot(nrm(sub(p, at)), nSeen) + 0.3) / 1.3) : 1);
    const cand = R.all
      .map((l) => {
        const v = Q.seen ? (l === R.key ? 1 : l.vis) : 1;
        return { l, v, w: lum(irradiance(l, at)) * (l.src.station ?? 1) * v };
      })
      .filter((q) => q.w > 1e-3)
      .sort((a, b) => b.w - a.w)
      .slice(0, Q.max);
    const mine = cand.reduce((s, q) => s + q.w, 0),
      theirs = L.filter(steady).reduce((s, l) => s + lum(l.I) * kFall(l, C0), 0);
    let g = Q.gain,
      extra = null;
    if (Q.seen) {
      const m1 = cand.reduce((s, q) => s + q.w * facing(q.l.pos), 0),
        t1 = Q.target || L.filter(steady).reduce((s, l) => s + lum(l.I) * kFall(l, at) * facing(l.p), 0);
      if (Q.match > 0 && m1 > 0 && t1 > 0) g *= clamp((t1 / m1) ** Q.match, Q.range[0], Q.range[1]);
      if (Q.open > 0 && mine > 0) {
        const front = cand.reduce((s, q) => s + q.w * Math.max(0, dot(nrm(sub(q.l.pos, at)), out)), 0) * g,
          want = Q.open * mine * g;
        const e = Math.min(Math.max(0, want - front) / 0.8, Q.openMax * mine * g);
        if (e > 0.02) {
          const d = nrm(add(mul(out, 0.8), [0, 0.6, 0])),
            A = R.amb,
            k = Math.abs(out[0]) > Math.abs(out[2]) ? (out[0] > 0 ? 0 : 1) : out[2] > 0 ? 4 : 5;
          const lc = cand.reduce((s, q) => add(s, mul(unit(q.l.I), q.w)), [0, 0, 0]),
            ac = add(A[k], A[2]);
          const col = saturate(mix(unit(lc), lum(ac) > 1e-6 ? unit(ac) : unit(lc), 0.5), 0.6),
            dist = 1.6,
            r = 0.5;
          extra = {
            name: 'fill',
            id: 'open',
            p: add(at, mul(d, dist)),
            r,
            I: mul(col, e * (dist * dist + r * r)),
            d: mul(d, -1),
            co: -2,
            ci: -1,
            reach: 0,
            soft: 6,
            shadow: false,
          };
        }
      }
      st.stationSeen = { mine: m1, want: t1 };
    } else if (Q.match > 0 && mine > 0 && theirs > 0) g *= clamp((theirs / mine) ** Q.match, Q.range[0], Q.range[1]);
    st.stationGain = g;
    st.stationE = { mine, theirs };
    let ns = 0;
    const res = cand.map(({ l, v }, i) => {
      const sh = l.kind !== 'bounce' && l.src.shadow !== false && ns < Q.shadows;
      if (sh) ns++;
      const q = {
        name: i === 0 ? 'key' : i === 1 ? 'rim' : 'fill',
        id: l.id,
        p: l.pos,
        r: Math.max(0.03, l.r),
        I: mul(l.I, g * (l.src.station ?? 1) * v),
        d: l.dir || nrm(sub(C0, l.pos)),
        co: -2,
        ci: -1,
        reach: l.reach || 0,
        soft: Q.soft,
        shadow: sh,
        anim: l.anim,
      };
      if (l.dir) {
        if (l.co === undefined) {
          q.co = 0;
          q.ci = 1;
        } else {
          q.co = l.co;
          q.ci = l.ci;
        }
      }
      return q;
    });
    if (extra) res.splice(Math.min(2, res.length), 0, extra);
    if (Q.lamps && Q.lamps.length) {
      const own = Q.lamps.map((q, i) => {
        const dist = q.dist || 1.4,
          r = q.r ?? 0.1,
          aim = add(C0, q.off || [0, 0.1, 0]);
        const p = q.pos || add(aim, mul(nrm(q.dir || [0, 1, 0]), dist)),
          d2 = len(sub(p, aim)) ** 2;
        let c = q.K ? kelvin(q.K) : unit(q.c || [1, 1, 1]);
        if (q.sat !== undefined) c = saturate(c, q.sat);
        const cone = q.cone ?? 0.5;
        return {
          name: i === 0 ? 'key' : i === 1 ? 'rim' : 'fill',
          id: q.id || 'st' + i,
          p,
          r,
          I: mul(c, (q.E ?? 2) * (d2 + r * r)),
          d: nrm(sub(aim, p)),
          co: cone ? Math.cos(cone) : -2,
          ci: cone ? Math.cos(cone * (q.inner ?? 0.45)) : -1,
          reach: q.reach || 0,
          soft: q.soft ?? Q.soft,
          shadow: q.shadow ?? i < 2,
          own: q,
          aim,
        };
      });
      const rest = Q.shared > 0 ? res.map((l) => ({ ...l, name: 'fill', I: mul(l.I, Q.shared), shadow: false })) : [];
      return [...own, ...rest];
    }
    return res;
  };
  K.rig = (t, L, x) => {
    if (rig0) L = rig0(t, L, x) || L;
    if (!Q) return L;
    if (Q0 && ((K.fgpu && K.fgpu.look) || null) !== lookFor) setLook();
    const R = st.rig;
    if (!fixed) fixed = build(L, x.centre);
    const dk = Q.duck ? 1 - Q.duck * Math.min(1, R.level(t)) : 1;
    let fc = null,
      fly = 0;
    if (Q.lamps && Q.lamps.length && K.food && K.food.centre) {
      fc = K.food.centre(t);
      fly = clamp((fc[1] - x.centre[1] - 0.08) / 0.3);
      fly = fly * fly * (3 - 2 * fly);
    }
    const out = fixed.map((l) => {
      let k = dk * (l.anim ? l.anim(t) : 1);
      if (l.own && fc) {
        if (l.own.fly !== undefined) k *= 1 + (l.own.fly - 1) * fly;
        const f = (l.own.follow ?? Q.follow) * fly;
        if (f > 0 && l.co > -1.5) return { ...l, d: nrm(sub(mix(l.aim, fc, f), l.p)), I: mul(l.I, k) };
      }
      return k !== 1 ? { ...l, I: mul(l.I, k) } : l;
    });
    const fl = R.flick(t, R.C.fire.flicker * 0.7);
    let spill0 = null;
    for (const l of L) {
      if (steady(l)) continue;
      if (l.fire === 3) {
        spill0 = l;
        if (Q.spill > 0) continue;
        out.push(l);
        continue;
      }
      if (l.fire === 1) {
        const y = lum(l.I);
        out.push({
          ...l,
          I: mul(Q.fireSat === 1 ? unit(l.I) : saturate(l.I, Q.fireSat), y * Q.fire * fl),
          ...(Q.fireReach ? { reach: Q.fireReach } : {}),
        });
        continue;
      }
      out.push(l);
    }
    if (Q.spill > 0 && Q.spillE > 0) {
      const lv = R.level(t);
      if (lv > 0.01) {
        const c = Q.spillC ? unit(typeof Q.spillC === 'number' ? kelvin(Q.spillC) : Q.spillC) : R.fcol;
        out.push({
          p: add(R.F.centre(t), Q.spillAt || [0, 0.1, 0]),
          r: 0.25,
          I: mul(c, Q.spillE * Q.spill * lv * fl),
          d: [0, -1, 0],
          co: -2,
          ci: -1,
          reach: Q.spillReach || 1.2,
          fire: 3,
          soft: 6,
          shadow: false,
        });
      }
    } else if (Q.spill > 0 && R.level(t) > 0.01)
      for (const f of R.fire(t)) {
        const c = spill0 && Q.spillMix > 0 ? unit(mix(R.fcol, unit(spill0.I), Q.spillMix)) : R.fcol;
        out.push({
          p: f.pos,
          r: f.r,
          I: mul(c, lum(f.I) * Q.spill * (Q.spillReach ? (R.unreach ?? 1) : 1)),
          d: [0, -1, 0],
          co: -2,
          ci: -1,
          reach: Q.spillReach || f.reach || 0,
          fire: 3,
          soft: 6,
          shadow: false,
        });
      }
    return out;
  };
  let Q0 = null,
    lookFor,
    base0 = keep0.fbase || null;
  const setLook = () => {
    const G = K.fgpu && K.fgpu.look;
    if (G && !base0) base0 = keep0.fbase = { ...G };
    lookFor = G || null;
    const own = { ...((K.fire && K.fire.look) || {}), ...(base0 || {}) },
      held = own.vLamp !== undefined || own.xLamp !== undefined || own.fGain !== undefined;
    Q = !held && Q0.steam0 ? { ...Q0, ...Q0.steam0 } : Q0;
    const X = { ...(Q.steamX || {}), ...(held ? {} : Q.steamX0 || {}) },
      fx = {};
    const base = {
      fireLit: 0.3,
      glow: 0.5,
      glowR: 0.35,
      ambK: 1.5,
      keyK: 0.8,
      keyMax: 3,
      halo: 0.5,
      haloR: 0.22,
      vAmb: 1.6,
      vKey: 1.6,
      vFire: 0.7,
      vGlow: 0.5,
      tExpo: 1,
      tHalo: 0.5,
      vKeyT: 2.6,
      wLit: 1,
      tGain: 1.4,
      expo: 1,
      ...own,
      ...(O0.fireLook || {}),
    };
    for (const k in X) if (typeof base[k] === 'number') fx[k] = base[k] * X[k];
    if (Q.steamMin && (!Q.steamIf || base[Q.steamIf] !== undefined))
      for (const k in Q.steamMin) {
        const v = fx[k] ?? base[k];
        if (typeof v === 'number' && v < Q.steamMin[k]) fx[k] = Q.steamMin[k];
      }
    K.O.fireLook = { ...(O0.fireLook || {}), ...fx, ...(Q.steam || {}), ...((K.user && K.user.fireLook) || {}) };
    if (keep0.wrote) keep0.wrote.O.fireLook = K.O.fireLook;
  };
  K.smokeLight = (t, q) => {
    if (Q && Q0 && ((K.fgpu && K.fgpu.look) || null) !== lookFor) setLook();
    const o = smoke0 ? { ...q, ...(smoke0(t, q) || {}) } : q;
    if (!Q) return o;
    const R = st.rig;
    let tail = R.F.after(t);
    if (Q.steamTail > 0)
      for (let k = 1; k <= 12; k++)
        tail = Math.max(tail, R.F.level(Math.max(0, t - (k / 12) * Q.steamTail)) * (1 - k / 13));
    const b = Q.steamBounce * tail * R.flick(t, R.C.fire.flicker * 0.6);
    const ambient = (Q.steamC || o.ambient || [0.03, 0.03, 0.03]).map((v, i) => v * Q.steamAmb + R.fcol[i] * b);
    let key = o.key;
    if (key && fixed && fixed[0]) {
      const l = fixed[0],
        p = add(R.F.burner, [0, 0.5, 0]),
        d = len(sub(p, l.p)),
        k = kFall(l, p) * (d * d + l.r * l.r);
      key = { pos: l.p, I: mul(l.I, k * Q.steamKey) };
    }
    const col = (c, d) => (c === null || c === undefined ? d : typeof c === 'number' ? kelvin(c) : unit(c));
    if (key && Q.steamAt && lum(key.I) > 0) {
      const a = Q.steamAt,
        at = add(R.F.burner, [0, 0.3, 0]),
        dist = a.dist || 1.5,
        E = lum(key.I) / (len(sub(key.pos, at)) ** 2 + 0.05);
      key = {
        pos: a.pos || add(at, mul(nrm(a.dir || [0, 1, 0]), dist)),
        I: mul(col(a.K ?? a.c, unit(key.I)), E * (dist * dist + 0.05)),
      };
    }
    if (key && Q.steamFire > 0 && lum(key.I) > 0) {
      const w = clamp(tail * 1.8) * Q.steamFire;
      if (w > 0.01) {
        const at = add(R.F.burner, [0, 0.3, 0]),
          E = lum(key.I) / (len(sub(key.pos, at)) ** 2 + 0.05),
          fp = add(R.F.centroid, Q.steamFireAt || [0.15, -0.1, 0]);
        const pos = mix(key.pos, fp, w);
        key = {
          pos,
          I: mul(
            unit(mix(unit(key.I), col(Q.steamFireC, R.fcol), w)),
            E * (1 + (Q.steamFireK || 0) * w) * (len(sub(pos, at)) ** 2 + 0.05),
          ),
        };
      }
    }
    return { ambient, key };
  };
  const mine = (keep0.mine ||= new Set(['fireLook', 'wall']));
  const apply = () => {
    const W = keep0.wrote;
    if (W)
      for (const k in K.O)
        if (K.O[k] !== W.O[k] && K.O[k] !== undefined && !mine.has(k) && !TRANSIENT.has(k)) O0[k] = K.O[k];
    for (const k in K.O) if (!(k in O0)) delete K.O[k];
    Object.assign(K.O, O0);
    K.amb = keep0.amb0;
    K.amb2 = keep0.amb20;
    apply1();
    for (const k in K.O) if (K.O[k] !== O0[k]) mine.add(k);
    keep0.wrote = { O: { ...K.O }, amb: K.amb, amb2: K.amb2 };
  };
  return apply;
  function apply1() {
    RM = roomOf(st);
    fixed = null;
    const R = st.rig,
      c = R && R.C.station;
    Q =
      st.on && R && !st.noStation && c !== 0 && !(c && c.on === 0) && R.all.length
        ? { ...STATION, ...(c || {}) }
        : null;
    if (RM && K.user && K.user.wall === undefined) K.O.wall = 0;
    if (st.on && R) {
      const G = { ...(R.C.grade || {}) };
      for (const k of ['hold', 'shoulder', 'keep', 'tone']) delete G[k];
      if (R.C.camWb) G.wb = had(G.wb || O0.wb || [1, 1, 1], R.wb);
      Object.assign(K.O, G, K.user || {});
    }
    if (!Q) return;
    if (Q.amb > 0) {
      const A = R.amb,
        up = mul(add(add(A[2], A[0]), add(A[4], A[5])), 0.25),
        dn = A[3];
      K.amb = mix(keep0.amb0 || O0.amb, mul(up, Q.ambK), Q.amb);
      K.amb2 = mix(keep0.amb20 || O0.amb2, mul(dn, Q.ambK), Q.amb);
    }
    if (Q.ambC) K.amb = Q.ambC;
    if (Q.amb2C) K.amb2 = Q.amb2C;
    Q0 = Q;
    lookFor = undefined;
    setLook();
    Object.assign(K.O, Q.more || {}, K.user || {});
  }
}
