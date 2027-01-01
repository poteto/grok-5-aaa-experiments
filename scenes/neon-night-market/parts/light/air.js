import { lum, unit, sub, add, mul, nrm, mix, len, kelvin, saturate, merge } from './rig.js';
import * as __sh from '../../core/speed-host.js';

export const AIR = {
  on: 1,
  haze: 0,
  from: 0.6,
  c: [0.02, 0.022, 0.026],
  max: 0.6,
  lamps: 0,
  lampR: 0.25,
  reach: 3,
  n: 6,
  cone: 0,
  drift: 0,
  driftS: 1.2,
  fire: 0,
  fireR: 0.5,
  fireReach: 4,
  fireUp: 0.2,
  fireC: null,
  fireSat: 1,
  fireHaze: 0,
  g: 0.3,
  near: 0,
  lane: null,
  more: [],
  mid: null,
  focus: null,
};

const NL = 12,
  HD = 13,
  PER = 4;
const WGSL = /* wgsl */ `
struct P { eye: vec4f, f: vec4f, r: vec4f, u: vec4f, res: vec4f, hz: vec4f, hz2: vec4f, sub: vec4f, k: vec4f, k2: vec4f, la: vec4f, lb: vec4f, lc: vec4f, L: array<vec4f, ${NL * PER}> };
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var dep: texture_depth_2d;
@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(q * 2.0 - 1.0, 0, 1); }
//
fn folds(q: vec3f) -> f32 {
  let t = p.k.z; let w = q * p.k.y + vec3f(t * 0.12, -t * 0.25, t * 0.07);
  let a = sin(w.x * 1.7 + sin(w.y * 1.3 + w.z) * 1.4) * sin(w.z * 1.9 + sin(w.x * 1.1) * 1.2);
  let b = sin(w.y * 3.1 + w.x * 2.3 + sin(w.z * 2.7) * 1.5) * sin(w.z * 3.7 - w.y * 1.9);
  return 1.0 + p.k.x * (a * 0.7 + b * 0.35);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy); let c0 = textureLoad(src, px, 0); let z = textureLoad(dep, px, 0);
  let nd = fc.xy * p.res.zw * vec2f(2, -2) + vec2f(-1, 1) - p.hz2.zw;
  let ray = p.f.xyz + p.r.xyz * nd.x * p.f.w * p.r.w + p.u.xyz * nd.y * p.f.w;
  let rl = length(ray); let d = ray / rl;
  let T = min(select(60.0, 0.05 / max(z, 1e-7), z > 0.0) * rl, 60.0);
  //
  var hz = min(1.0 - exp(-max(T - p.hz2.x, 0.0) * p.hz.w), p.hz2.y);
  let dr = p.k.x > 0.0;
  if (dr && hz > 0.0) { hz = clamp(hz * folds(p.eye.xyz + d * min(T, p.hz2.x + 3.0)), 0.0, 0.95); }
  var c = c0.rgb * (1.0 - hz) + p.hz.rgb * hz;
  if (p.lc.w > 0.0 && T > p.hz2.x) {
    //
    let ab = p.lb.xyz - p.la.xyz; let il = 1.0 / max(dot(ab, ab), 1e-4); let t0 = p.hz2.x; let t1 = min(T, t0 + 30.0); let dt = (t1 - t0) / 8.0;
    var od = 0.0;
    for (var k = 0; k < 8; k++) { let m = p.eye.xyz + d * (t0 + (f32(k) + 0.5) * dt); let u = clamp(dot(m - p.la.xyz, ab) * il, 0.0, 1.0);
      let q = (m - p.la.xyz - ab * u) / p.la.w; var g1 = exp(-dot(q, q)); if (dr) { g1 *= max(folds(m), 0.0); } od += g1 * dt; }
    let lh = min(1.0 - exp(-od * p.lc.w), p.lb.w);
    let yl = dot(c0.rgb, vec3f(0.2126, 0.7152, 0.0722)); let keep = p.k2.x * smoothstep(0.15, 1.2, yl);
    c = c * (1.0 - lh * (1.0 - keep)) + p.lc.rgb * lh; }
  var g = vec3f(0);
  let n = i32(p.eye.w); let ph = p.u.w;
  for (var k = 0; k < ${NL}; k++) { if (k >= n) { break; }
    let A = p.L[k * ${PER}]; let I = p.L[k * ${PER} + 1]; let X = p.L[k * ${PER} + 2]; let D = p.L[k * ${PER} + 3];
    let q = A.xyz - p.eye.xyz; let tc = dot(q, d); let h = sqrt(max(dot(q, q) - tc * tc, 0.0) + A.w * A.w);
    if (h > X.x * 2.5) { continue; }
    //
    let s0 = clamp(X.z, 0.0, T);
    let a0 = atan(-tc / h); let a1 = atan((s0 - tc) / h); let a2 = atan((T - tc) / h);
    var s = ((a1 - a0) * X.w + (a2 - a1)) / h;
    let win = 1.0 / (1.0 + pow(h / X.x, 4.0));
    //
    let cs = tc / max(length(q), 1e-3); let gg = ph * X.y;
    let hg = (1.0 - gg * gg) / pow(max(1.0 + gg * gg - 2.0 * gg * cs, 1e-3), 1.5);
    s *= win * mix(1.0, hg, 0.5);
    if (D.w > -1.5 || dr) {
      //
      let am = (a1 + a2) * 0.5; let tm = clamp(tc + h * tan(clamp(am, -1.4, 1.4)), 0.0, T); let m = p.eye.xyz + d * tm;
      if (D.w > -1.5) { let o = m - A.xyz; let ol = max(length(o), 1e-3); let cn = smoothstep(D.w - 0.35, D.w + 0.25, dot(o / ol, D.xyz));
        s *= mix(1.0, cn * 1.6, I.w * smoothstep(0.0, A.w * 1.5, ol) + I.w * 0.3 * (1.0 - smoothstep(0.0, A.w * 1.5, ol))); }
      if (dr) { s *= max(folds(m), 0.0); } }
    g += I.rgb * s; }
  let on = 1.0;
  return vec4f(min(c + g * on * 0.0796 * p.k.w, vec3f(200.0)), c0.a);
}`;

const colOf = (c, d) => (c === null || c === undefined ? d : typeof c === 'number' ? kelvin(c) : unit(c));

export async function makeAir(host, st) {
  const d = host.d;
  const mod = await host.shader(WGSL, 'light-air');
  const lay = d.createBindGroupLayout({
    entries: [
      { buffer: { type: 'uniform' } },
      { texture: { sampleType: 'unfilterable-float' } },
      { texture: { sampleType: 'depth' } },
    ].map((e, i) => ({ binding: i, visibility: 2, ...e })),
  });
  const pipe = await d.createRenderPipelineAsync({
    layout: d.createPipelineLayout({ bindGroupLayouts: [lay] }),
    vertex: { module: mod, entryPoint: 'vq' },
    fragment: { module: mod, entryPoint: 'fs', targets: [{ format: host.hdr || 'rgba16float' }] },
  });
  const U = new Float32Array((HD + NL * PER) * 4),
    ub = host.buf(U, GPUBufferUsage.UNIFORM);
  const __shG = __sh.SH.on
    ? (await __sh.call('glow', { d, mod, ub, format: host.hdr || 'rgba16float' })) || null
    : null;
  const set = (i, v, w = 0) => {
    const o = i * 4;
    U[o] = v[0];
    U[o + 1] = v[1];
    U[o + 2] = v[2];
    U[o + 3] = w;
  };
  let G = null,
    snap = null,
    forR = null,
    C = null,
    lamps = [],
    LN = null;
  const build = (R) => {
    const c = R.C.air;
    C = c && c.on !== 0 ? merge(AIR, c) : null;
    lamps = [];
    LN = null;
    if (!C) return;
    if (C.lane && C.lane.on !== 0) {
      const q = C.lane,
        T2 = st.S && st.S.stall2,
        sc = T2 && (T2.scene || (T2.data && T2.data.H)),
        given = sc && sc.lane,
        v = (x) => (Array.isArray(x) && x.length >= 3 && x.every(Number.isFinite) ? x.slice(0, 3) : null);
      let ga = given && v(given.a || given.from || given.near || given.start),
        gb = given && v(given.b || given.to || given.far || given.end);
      if (ga && gb && ga[1] < 0.5) {
        const y = q.y ?? 1.7,
          ab0 = sub(gb, ga),
          l0 = Math.max(len(ab0), 1);
        ga = add(ga, mul(ab0, Math.min(0.6, (q.skip ?? 0) / l0)));
        ga[1] = y;
        gb = [gb[0], y, gb[2]];
      }
      LN = {
        a: (q.follow !== 0 && ga) || q.a || [1.5, 1.4, -7],
        b: (q.follow !== 0 && gb) || q.b || [2, 1.4, -22],
        r: q.r ?? 3,
        density: q.density ?? 0.06,
        c: q.c || [0.05, 0.055, 0.065],
        max: q.max ?? 0.5,
        fire: q.fire || 0,
        through: q.through || 0,
        glow: [],
      };
      const G2 = q.glow,
        BL = (sc && sc.bakeLights) || [];
      if (G2 && G2.I > 0) {
        const grp =
            sc && sc.side && sc.side.groups
              ? sc.side.groups.findIndex((g) => g && g.includes && g.includes('lane'))
              : -1,
          ab = sub(LN.b, LN.a),
          l2 = Math.max(ab[0] * ab[0] + ab[2] * ab[2], 1e-3);
        const near = BL.filter(
          (l) =>
            l && Array.isArray(l.pos) && Array.isArray(l.I) && l.live !== 3 && (grp < 0 ? l.grp === 7 : l.grp === grp),
        )
          .map((l) => {
            const u = ((l.pos[0] - LN.a[0]) * ab[0] + (l.pos[2] - LN.a[2]) * ab[2]) / l2,
              off = Math.hypot(l.pos[0] - LN.a[0] - ab[0] * u, l.pos[2] - LN.a[2] - ab[2] * u);
            return { l, u, off, w: lum(l.I) / (1 + (off * off) / 4) };
          })
          .filter((x) => x.u > -0.1 && x.u < 1.2 && x.off < (G2.wide || 2.6) && x.w > 0)
          .sort((x, y) => y.w - x.w);
        const pick = [];
        for (const x of near) {
          if (pick.length >= (G2.n || 4)) break;
          if (pick.every((y) => len(sub(x.l.pos, y.l.pos)) > (G2.gap || 2.5))) pick.push(x);
        }
        LN.glow = pick.map(({ l }) => ({
          pos: l.pos,
          r: G2.r ?? 0.8,
          I: mul(saturate(l.I, G2.sat ?? 0.8), G2.I),
          reach: G2.reach ?? 3.5,
          co: -2,
          ck: 0,
        }));
      }
    }
    const mid = C.mid || R.F.burner;
    for (const q of C.more || []) {
      const L = q.lamp ? R.all.find((l) => l.id === q.lamp) : null;
      let pos = q.pos || (L && L.pos);
      if (!pos) continue;
      if (q.off) pos = add(pos, q.off);
      const dir = q.aim ? nrm(sub(q.aim, pos)) : q.dir ? nrm(q.dir) : null;
      lamps.push({
        pos,
        r: q.r ?? 0.5,
        I: Array.isArray(q.I) ? q.I : mul(colOf(q.K ?? q.c, q.fire ? R.fcol : L ? unit(L.I) : [1, 1, 1]), q.I ?? 1),
        reach: q.reach ?? C.reach,
        dir,
        co: dir ? Math.cos(q.cone ?? 0.7) : -2,
        ck: q.coneK ?? 1,
        fire: q.fire,
        near: q.near,
      });
    }
    if (C.lamps > 0)
      lamps.push(
        ...R.all
          .filter((l) => l.kind !== 'bounce' && !l.src.own && (l.src.air ?? 1) > 0)
          .map((l) => ({ l, w: (lum(l.I) * (l.src.air ?? 1)) / (1 + len(sub(l.pos, mid)) ** 2 / 9) }))
          .sort((a, b) => b.w - a.w)
          .slice(0, C.n)
          .map(({ l }) => ({
            pos: l.pos,
            r: Math.max(C.lampR, l.r),
            I: mul(l.I, C.lamps * (l.src.air ?? 1)),
            reach: C.reach,
            dir: l.dir,
            co: C.cone > 0 && l.co !== undefined ? l.co : -2,
            ck: C.cone,
          })),
      );
    if (LN && LN.glow.length) {
      const k0 = Math.min(lamps.length, NL - 1 - LN.glow.length);
      lamps = [...lamps.slice(0, k0), ...LN.glow];
    }
    lamps = lamps.slice(0, NL - 1);
  };
  return {
    name: 'light-air',
    order: -1,
    studio: false,
    resize() {
      G = null;
      snap = null;
    },
    volume(e, t, cam, F) {
      const R = st.rig;
      if (!st.on || !R || st.noRoom) return;
      if (forR !== R) {
        forR = R;
        build(R);
      }
      if (!C) return;
      const s = F.snapshot(e);
      if (s !== snap || !G) {
        snap = s;
        G = d.createBindGroup({
          layout: lay,
          entries: [{ buffer: ub }, s, F.depth].map((resource, binding) => ({ binding, resource })),
        });
      }
      const lv = Math.min(1.2, R.level(t)),
        fcol = C.fireSat !== 1 ? saturate(colOf(C.fireC, R.fcol), C.fireSat) : colOf(C.fireC, R.fcol);
      const ds = len(sub(C.focus || R.F.burner, F.eye));
      let n = 0;
      const put = (pos, r, I, reach, l = {}) => {
        const o = HD + n * PER;
        set(o, pos, r);
        set(o + 1, I, l.ck || 0);
        U.set([reach, 1, Math.max(0, ds - 0.3), l.near ?? C.near], (o + 2) * 4);
        set(o + 3, l.dir || [0, -1, 0], l.co ?? -2);
        n++;
      };
      const fe = lv > 0.003 ? R.setFireE(t) : 0;
      if (C.fire > 0 && fe > 0) {
        const c = mix(R.F.centroid, R.F.centre(t), 0.6);
        put([c[0], c[1] + C.fireUp, c[2]], C.fireR, mul(fcol, fe * C.fire), C.fireReach, { near: C.fireNear });
      }
      for (const l of lamps) {
        if (l.fire) {
          if (lv > 0.003) put(l.pos, l.r, mul(l.I, lv * R.flick(t, 0.12)), l.reach, l);
        } else put(l.pos, l.r, l.I, l.reach, l);
      }
      set(0, F.eye, n);
      set(1, F.f, F.tanHalf);
      set(2, F.r, F.aspect);
      set(3, F.u, C.g);
      U.set([F.w, F.h, 1 / F.w, 1 / F.h], 16);
      set(5, add(C.c, mul(fcol, C.fireHaze * fe)), C.haze);
      U.set([ds + C.from, C.max, F.shift[0], F.shift[1]], 24);
      U.set([C.drift, C.driftS, t, 1], 32);
      U.set([LN ? LN.through : 0, 0, 0, 0], 36);
      if (LN) {
        set(10, LN.a, LN.r);
        set(11, LN.b, LN.max);
        set(12, add(LN.c, mul(fcol, LN.fire * fe)), LN.density);
      } else U.fill(0, 40, 52);
      d.queue.writeBuffer(ub, 0, U);
      if (__shG && __shG(e, F, s)) return;
      const p = e.beginRenderPass({ colorAttachments: [{ view: F.color, loadOp: 'load', storeOp: 'store' }] });
      p.setPipeline(pipe);
      p.setBindGroup(0, G);
      p.draw(3);
      p.end();
    },
  };
}
