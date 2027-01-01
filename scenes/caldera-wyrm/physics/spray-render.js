import { SPRAY_WGSL, SPRAY_SCALE } from './sim/spray.js';

export const SPRAY_LOOK_TUNE = {
  finesColor: [0.44, 0.32, 0.22],
  gritDark: [0.05, 0.043, 0.04],
  gritBright: 1.1,
  gritMinPx: 1.0,
  gritMaxPx: 2.6,
  gritBlur: 6.0,
  gritFade: 0.85,
  stretch: 1.6,
  flatten: 0.9,
  veil: 1.0,
};
Object.assign(SPRAY_LOOK_TUNE, { gritMinPx: 1.2, gritMaxPx: 2.8, gritDark: [0.035, 0.03, 0.028] });

Object.assign(SPRAY_LOOK_TUNE, {
  gritMinPx: 1.0,
  gritMaxPx: 2.4,
  gritBlur: 6.0,
  finesColor: [0.42, 0.35, 0.29],
  gritBright: 1.4,
});
const SL = SPRAY_LOOK_TUNE,
  sf = (x) => (+x).toFixed(3),
  sv = (a) => `vec3f(${a.map(sf).join(', ')})`;

const STRIDE = 5;
const UNI = `struct ps_U { a: vec4f /**/, c: vec4f /**/ };
@in uniform ps_f4: ps_U;`;

const EVAL = (haze) =>
  SPRAY_WGSL +
  UNI +
  /* wgsl */ `
@in rw ps_o: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (f32(i) >= ps_f4.a.w) { return; }
  let o = i * ${STRIDE}u; ps_o[o] = vec4f(0);
  let g = ps_g[u32(ps_f4.a.z) + i]; let t = ps_f4.a.x; let a = t - g.p.w; let fly = g.f.y + g.f.z;
  let soft = g.s.w < 0.0; let lie = select(g.s.z, 0.0, soft);
  if (a < 0.0 || a > fly + lie) { return; }
  let life = min(a / fly, 1.0);
  let toPx = F.res.xy * 0.5; let px1 = max(F.res.y / 1080.0, 0.75);
  let p = ps_at(g, t); let c1 = toClip(p);
  if (c1.w < 2.0 || abs(c1.x) > c1.w * 1.15 || abs(c1.y) > c1.w * 1.15) { return; }
  let d = distance(p, F.eye.xyz); let rd = (p - F.eye.xyz) / d; let mpp = c1.w * F.prm.y;
  var r = g.v.w; var rw: f32; var alpha = g.f.w * smoothstep(3.0, 12.0, d); var sh = ps_f4.a.y;
  let trail = g.s.w < -1.5;
  if (trail) {
    r *= 0.6 + 0.8 * life; let want = r / mpp; rw = clamp(want, 1.5, 40.0 * px1);
    alpha *= smoothstep(0.0, 0.12, a) * (1.0 - smoothstep(0.55, 1.0, life)); sh = 0.5;
  } else if (soft) {
    r *= 0.5 + 0.8 * sqrt(a / ${sf(Math.sqrt(SPRAY_SCALE.scale))}); let want = r / mpp; rw = clamp(want, 2.0, 90.0 * px1);
    alpha *= smoothstep(0.0, 0.08, a) * (1.0 - smoothstep(0.3, 1.0, life)) * (1.0 - 0.3 * life) * min(1.0, want / rw * (want / rw));
    sh = 0.1;
  } else {
    let rpx = r / mpp; rw = clamp(rpx, ${sf(SL.gritMinPx)} * px1, ${sf(SL.gritMaxPx)} * px1);
    alpha *= clamp((rpx * rpx) / (rw * rw) * 3.0, 0.5, 1.0) * smoothstep(0.0, 0.04, a);
    if (lie > 0.0) {
      let still = smoothstep(fly, fly + 0.3, a); rw *= 1.0 - 0.2 * still;
      alpha *= (1.0 - 0.35 * still) * (1.0 - smoothstep(fly + lie * 0.6, fly + lie, a));
    }
    else { alpha *= 1.0 - smoothstep(${sf(SL.gritFade)}, 1.0, life); }
  }

  let h = p.y - ps_f4.c.y; let far = distance(p.xz, ps_f4.c.xz);
  alpha *= mix(ps_f4.c.w, 1.0, max(smoothstep(3.0, 8.0, far), smoothstep(2.0, 5.0, h)));
  if (soft && !trail) { alpha *= mix(0.2, 1.0, smoothstep(6.0, 15.0, far)); }
  let c0 = toClip(ps_at(g, max(t - sh, g.p.w)));
  let n1 = c1.xy / c1.w; let dv = (n1 - c0.xy / max(c0.w, 1.0)) * toPx; let dl = length(dv);
  var L = min(dl, select(${sf(SL.gritBlur)} * px1, rw * select(${sf(SL.stretch)}, 9.0, trail), soft));
  if (soft) { L = max(L, rw * 0.6 * ${sf(Math.max(0, SL.stretch - 1.2))}); }
  var dir = vec2f(1, 0); if (dl > 0.05) { dir = dv / dl; } else if (!soft) { L = 0.0; }
  if (!soft) { alpha *= pow((2.0 * rw) / (2.0 * rw + L), 0.5); }
  if (alpha < 0.008) { return; }

  var Lp = lightProbe(p + vec3f(0, 0.6, 0));

  let tn = g.w.x;
  let dustC = ${sv(SL.finesColor)};
  let alb = select(mix(${sv(SL.gritDark)}, dustC * ${sf(SL.gritBright)}, tn), dustC * mix(0.5, 1.35, tn), soft);
  var m = defaultMedium(); m.extinction = 0.3; m.albedo = alb; m.g = 0.4;
  m.bounceT = 0.5; m.sunT = mix(0.45, 1.0, sat(h / 3.0) * 0.6 + g.s.y * 0.4); m.skyT = 1.0;
  var Z = Lp; Z.sunVis = 0.0;
  let amb = lightMedia(Z, rd, m); let sunL = max(lightMedia(Lp, rd, m) - amb, vec3f(0));
  var col = mix(vec3f(luma(amb)), amb, 0.35) * (1.25 + 0.5 * g.s.x) * (0.75 + 0.4 * sat((p.y - g.p.y) / 3.0)) + min(sunL * 0.8, SUNC);
  let hz = ${haze ? 'lightHaze(p)' : 'vec4f(0, 0, 0, 1)'};
  col = col * hz.a + hz.rgb;
  let hl = L * 0.5 + rw; let mid = n1 - dir * L * select(0.35, 0.5, trail) / toPx;
  let ay = vec2f(-dir.y, dir.x);
  ps_o[o] = vec4f(mid, c1.w, hl / rw);
  let sq = select(1.0, mix(1.0, ${sf(SL.flatten)}, abs(dir.x)), soft && !trail);
  ps_o[o + 1u] = vec4f(dir * hl / toPx, ay * rw * sq / toPx);
  ps_o[o + 2u] = vec4f(col, sat(alpha));

  ps_o[o + 3u] = vec4f(select(life, life + 2.0, trail), select(select(0.0, -1.0, lie > 0.0 && a > fly * 0.8), max(r, 0.3), soft), dir.y, ay.y);

  var qn3 = (p - ps_f4.c.xyz - (p - g.p.xyz) * 0.7) * 0.3; qn3 = qn3 - floor(qn3 / 8.0) * 8.0;
  ps_o[o + 4u] = vec4f(qn3, rw * mpp * 0.3);
}`;

const DRAW = (mask) => /* wgsl */ `
@in ro ps_i: array<vec4f>; @in texD ps_z;
struct ps_V {
  @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) c: vec4f,
  @location(2) @interpolate(flat) e: vec4f, @location(3) @interpolate(flat) x: vec4f, @location(4) w: vec3f };
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> ps_V {
  var o: ps_V; let b = i * ${STRIDE}u; let A = ps_i[b];
  if (A.w == 0.0) { o.pos = vec4f(2, 2, 0.5, 1); return o; }
  let B = ps_i[b + 1u]; let k = vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0;
  o.pos = vec4f(A.xy + B.xy * k.x + B.zw * k.y, 0.5, 1.0); o.q = vec2f(k.x * A.w, k.y); o.c = ps_i[b + 2u]; o.e = A;
  o.x = ps_i[b + 3u]; let N = ps_i[b + 4u];
  let pp = (B.xy * k.x + B.zw * k.y) * F.res.xy; let unit = length(B.zw * F.res.xy);
  o.w = N.xyz + (normalize(F.right.xyz) * pp.x + normalize(F.up.xyz) * pp.y) / max(unit, 1e-9) * N.w; return o;
}
${
  mask
    ? `struct ps_F { @location(0) c: vec4f, @location(1) m: vec4f };
fn ps_f(c: vec4f) -> ps_F { return ps_F(c, vec4f(c.a, 0, 0, 0)); }`
    : `struct ps_F { @location(0) c: vec4f };
fn ps_f(c: vec4f) -> ps_F { return ps_F(c); }`
}
@fragment fn fs(i: ps_V) -> ps_F {
  let core = i.e.w - 1.0; let qn = vec2f(i.q.x / i.e.w, i.q.y);
  let zs = linZ(textureLoad(ps_z, vec2i(i.pos.xy), 0)) - i.e.z;
  if (i.x.y <= 0.0) {
    if (zs < select(-0.1, -0.6, i.x.y < 0.0)) { discard; }
    let dd = vec2f(max(abs(i.q.x) - core, 0.0), i.q.y); let w = i.c.a * sat(1.8 - 1.8 * dot(dd, dd));
    return ps_f(vec4f(i.c.rgb * w, w));
  }
  if (i.x.x > 1.5) {

    let u = sat(qn.x * 0.5 + 0.5); let wd = mix(1.0, 0.3, u); let ac = i.q.y / wd;
    let tb = sat(1.0 - ac * ac) * smoothstep(1.0, 0.9, u) * u * sqrt(u);
    if (tb <= 0.0) { discard; }
    let nz = textureSampleLevel(tNoise3, sRep, i.w * 1.7, 0.0);
    let tw = sat(i.c.a * tb * sat(0.45 + 1.6 * (nz.x - 0.3) + (nz.y - 0.5) * 1.3) * smoothstep(-0.6, 0.6, zs / i.x.y + 0.25));
    if (tw < 0.002) { discard; }
    return ps_f(vec4f(i.c.rgb * (0.85 + 0.4 * nz.x) * tw, tw));
  }
  let body = sat(1.0 - dot(qn, qn)); if (body <= 0.0) { discard; }
  let life = i.x.x;
  let n1 = textureSampleLevel(tNoise3, sRep, i.w, 0.0);
  let fine = n1.z;
  let bil = n1.x * 0.8 + n1.y * 0.35 + (fine - 0.5) * 0.35;
  let den = smoothstep(-0.2, 0.9, body * 1.1 + bil * 0.9 - 0.9 - 0.4 * life) * smoothstep(0.0, 0.7, body);
  let w = sat(i.c.a * den * smoothstep(-0.6, 0.6, zs / i.x.y + 0.25));
  if (w < 0.002) { discard; }

  let over = textureSampleLevel(tNoise3, sRep, i.w + vec3f(0.03, 0.07, 0.02), 0.0);
  let sh = clamp(1.0 + 0.15 * dot(qn, i.x.zw) + ((n1.x - over.x) + 0.6 * (n1.y - over.y)) * 1.6 + (fine - 0.5) * 0.2, 0.7, 1.35);
  return ps_f(vec4f(i.c.rgb * sh * w, w));
}`;

export function sprayGpu(E, own) {
  const { g, device } = E;
  let S = null,
    src,
    dst,
    first = 0,
    count = 0;
  const ub = own(g.ubo(32)),
    U = new Float32Array(8);
  return {
    upload(s) {
      S = s?.count ? s : null;
      count = 0;
      if (!S) return;
      src = own(g.sbo(S.data.byteLength, S.data));
      dst = own(g.sbo(S.peak * 16 * STRIDE));
    },
    async ready(st, strict) {
      if (!S) return;
      const lw = E.pass && E.compute && E.render ? E.wgsl('light') : '',
        has = (n) => new RegExp(`fn\\s+${n}\\s*\\(`).test(lw);
      if (!has('lightProbe') || !has('lightMedia')) {
        S = null;
        return;
      }
      const mask = !!E.capture,
        mx = { srcFactor: 'one', dstFactor: 'one', operation: 'max' };
      const targets = [
        {
          format: E.T?.color?.format || 'rgba16float',
          blend: {
            color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
            alpha: { srcFactor: 'zero', dstFactor: 'one' },
          },
        },
      ];
      if (mask) targets.push({ format: 'r16float', blend: { color: mx, alpha: mx } });
      let ev, dr;
      try {
        [ev, dr] = await Promise.all([
          E.compute('spray-eval', lw + EVAL(has('lightHaze'))),
          E.render('spray', E.wgsl() + DRAW(mask), { targets, topology: 'triangle-strip', depth: false }),
        ]);
      } catch (e) {
        if (strict) throw e;
        console.warn('physics: spray disabled', e.message);
        S = null;
        return;
      }
      const b1 = ev.bind({ ps_g: src, ps_o: dst, ps_f4: ub });
      let b2, bound;
      E.pass({
        stage: 'fx',
        name: 'spray',
        order: -1,
        run(enc) {
          const T = E.T;
          if (!st.show || !count || !T?.color || !T.depth) return;
          if (bound !== T.depth) {
            b2 = dr.bind({ ps_i: dst, ps_z: T.depth });
            bound = T.depth;
          }
          const cp = enc.beginComputePass({ label: 'physics/spray-eval' });
          cp.setPipeline(ev.pipe);
          cp.setBindGroup(0, b1);
          cp.dispatchWorkgroups(Math.ceil(count / 64));
          cp.end();
          const ca = [{ view: T.color.view, loadOp: 'load', storeOp: 'store' }];
          if (mask) ca.push({ view: T.fxMask.view, loadOp: 'load', storeOp: 'store' });
          const rp = enc.beginRenderPass({ label: 'physics/spray', colorAttachments: ca });
          rp.setPipeline(dr.pipe);
          rp.setBindGroup(0, b2);
          rp.draw(4, count);
          rp.end();
        },
      });
    },
    update(f, t) {
      count = 0;
      if (!S) return;
      let a = -1,
        b = 0;
      for (const k of S.blocks) {
        if (t < k.t0) break;
        if (t > k.t1) continue;
        if (a < 0) a = k.i;
        b = k.i + k.n;
      }
      if (a < 0) return;
      first = a;
      count = Math.min(S.peak, b - a);
      U.set([t, 1 / 72, first, count, ...S.center, SL.veil]);
      device.queue.writeBuffer(ub, 0, U);
    },
  };
}
