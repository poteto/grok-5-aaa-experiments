import { REC, LAT, EXT } from './skeleton.js';
import { NX, NLAT, LATI } from './wingrig.js';

export const EXPO = 1 / 60;
const CAP = 0.2;
export const TAG = [250, 245];
const K = 20,
  PER = 1 + K * 2,
  NU = 3 + 2 * PER;

const WGSL = /* wgsl */ `
@group(0) @binding(0) var<uniform> U: array<vec4f, ${NU}>;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var alb: texture_2d<f32>;
@group(0) @binding(3) var ind: texture_2d<f32>;
@group(0) @binding(4) var sm: sampler;
fn tagAt(uv: vec2f) -> f32 {
  let q = clamp(vec2i(uv * U[0].xy + U[0].zw), vec2i(0), vec2i(U[0].xy) - 1);
  let a = round(textureLoad(alb, q, 0).a * 255.);
  if (abs(textureLoad(ind, q, 0).a - U[1].x) > U[1].y) { return 0.; }
  return select(select(0., 2., a == ${TAG[1]}.), 1., a == ${TAG[0]}.);
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let p = i.pos.xy; let res = U[1].zw; let uv = p / res;
  let base = textureLoad(src, vec2i(p), 0);
  let here = tagAt(uv);
  let q0 = clamp(vec2i(uv * U[0].xy), vec2i(0), vec2i(U[0].xy) - 1);
  if (here == 0. && textureLoad(ind, q0, 0).a < U[1].x - U[1].y) { return base; }
  let jit = fract(52.9829189 * fract(dot(p, vec2f(.06711056, .00583715)))) - .5;
  let d = p - U[2].xy;
  var acc = vec3f(0.); var cov = 0.; var back = vec3f(0.); var nb = 0.;
  for (var w = 0u; w < 2u; w++) {
    let o = 3u + w * ${PER}u; let H = U[o];
    if (H.x <= 0.) { continue; }
    var c = vec3f(0.); var hit = 0.; var tot = 0.;
    for (var k = 0u; k < ${K}u; k++) {
      let A = U[o + 1u + k * 2u]; let B = U[o + 2u + k * 2u];
      var m = vec2f(dot(A.xy, d), dot(A.zw, d)) + B.xy;
      m += (m - d) * B.w * jit;
      let s = (m + U[2].xy) / res;
      tot += B.z;
      let tg = tagAt(s);
      if (tg == f32(w + 1u)) { c += textureSampleLevel(src, sm, s, 0.).rgb * B.z; hit += B.z; }
      else if (here > 0. && tg == 0.) { back += textureSampleLevel(src, sm, s, 0.).rgb; nb += 1.; }
    }
    if (hit > 0.) {
      let a = saturate(hit / tot * H.x); acc = mix(acc, c / hit, a / max(a + cov * (1. - a), 1e-4));
      cov = a + cov * (1. - a);
    }
  }
  if (here > 0.) {
    let inner = mix(base.rgb, acc, saturate(cov * 2.) * U[2].z);
    if (nb > 0.) { return vec4f(mix(back / nb, inner, max(cov, U[2].w)), base.a); }
    return vec4f(inner, base.a);
  }
  return vec4f(mix(base.rgb, acc, cov), base.a);
}`;

export function makeBlur(r, { fullscreenPipeline, tex }) {
  const pc = r.post,
    d = r.device;
  if (!pc || !r.features || (r.samples || 1) !== 1) return null;
  let pipe;
  try {
    pipe = fullscreenPipeline(d, WGSL, 'rgba16float', { label: 'creatureBlur' });
  } catch (e) {
    return null;
  }
  const ub = d.createBuffer({ size: NU * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
    U = new Float32Array(NU * 4);
  const sm = d.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  let tmp = null,
    bg = null,
    key = null,
    job = null;
  const proj = (m, p, o) => {
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    o[0] = (((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w) * 0.5 + 0.5) * r.ow;
    o[1] = (0.5 - ((m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w) * 0.5) * r.oh;
    o[2] = w;
    return o;
  };
  function fill(J) {
    const m = r.uvp,
      c = proj(m, J.center, [0, 0, 0]);
    if (c[2] <= 0.05) return null;
    U.fill(0);
    U.set([
      r.w,
      r.h,
      (-(r.jit?.[0] || 0) * r.w) / 2,
      ((r.jit?.[1] || 0) * r.h) / 2,
      c[2],
      J.radius,
      r.ow,
      r.oh,
      c[0],
      c[1],
      J.inner,
      J.core,
    ]);
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9;
    J.wings.forEach((W, s) => {
      if (!W) return;
      const o = (3 + s * PER) * 4,
        n = W.now.length,
        A = W.now.map((p) => proj(m, p, [0, 0, 0]));
      U[o] = W.gain;
      let mx = 0,
        my = 0;
      for (const a of A) {
        a[0] -= c[0];
        a[1] -= c[1];
        mx += a[0] / n;
        my += a[1] / n;
        x0 = Math.min(x0, a[0]);
        x1 = Math.max(x1, a[0]);
        y0 = Math.min(y0, a[1]);
        y1 = Math.max(y1, a[1]);
      }
      const b = [0, 0, 0],
        B = A.map(() => [0, 0]);
      const len = Math.hypot(mx, my) || 1,
        px = -my / len,
        py = mx / len;
      let seen = 0;
      for (let i = 0; i < n; i++) {
        proj(m, W.at(i, 0.5), b);
        const ex = b[0] - c[0] - A[i][0],
          ey = b[1] - c[1] - A[i][1];
        proj(m, W.at(i, -0.5), b);
        seen += Math.hypot(ex - (b[0] - c[0] - A[i][0]), ey - (b[1] - c[1] - A[i][1])) / n;
      }
      const want = ((W.arc * (J.radius / 1.3)) / c[2]) * r.oh * 0.5 * Math.hypot(m[1], m[5], m[9]) * 0.15,
        add = Math.max(0, want - seen);
      for (let k = 0; k < K; k++) {
        const u = (k + 0.5) / K - 0.5;
        let nx = 0,
          ny = 0;
        for (let i = 0; i < n; i++) {
          proj(m, W.at(i, u), b);
          const f = add * u * Math.min(1.6, Math.hypot(A[i][0], A[i][1]) / len);
          B[i][0] = b[0] - c[0] + px * f;
          B[i][1] = b[1] - c[1] + py * f;
          nx += B[i][0] / n;
          ny += B[i][1] / n;
          x0 = Math.min(x0, B[i][0]);
          x1 = Math.max(x1, B[i][0]);
          y0 = Math.min(y0, B[i][1]);
          y1 = Math.max(y1, B[i][1]);
        }
        let xx = 0,
          xy = 0,
          yy = 0,
          p0 = 0,
          p1 = 0,
          p2 = 0,
          p3 = 0;
        for (let i = 0; i < n; i++) {
          const bx = B[i][0] - nx,
            by = B[i][1] - ny,
            ax = A[i][0] - mx,
            ay = A[i][1] - my;
          xx += bx * bx;
          xy += bx * by;
          yy += by * by;
          p0 += ax * bx;
          p1 += ax * by;
          p2 += ay * bx;
          p3 += ay * by;
        }
        const l = 0.08 * (xx + yy) + 1;
        xx += l;
        yy += l;
        p0 += l;
        p3 += l;
        const det = 1 / (xx * yy - xy * xy),
          i0 = yy * det,
          i1 = -xy * det,
          i3 = xx * det;
        const M0 = p0 * i0 + p1 * i1,
          M1 = p0 * i1 + p1 * i3,
          M2 = p2 * i0 + p3 * i1,
          M3 = p2 * i1 + p3 * i3;
        const wt = 0.12 + Math.exp(-u * u * J.focus);
        U.set(
          [
            M0,
            M1,
            M2,
            M3,
            mx - (M0 * nx + M1 * ny),
            my - (M2 * nx + M3 * ny),
            wt,
            1 / (K * Math.max(0.08, Math.abs(u))),
          ],
          o + 4 + k * 8,
        );
      }
    });
    const pad = 12,
      X0 = Math.max(0, Math.floor(c[0] + x0 - pad)),
      Y0 = Math.max(0, Math.floor(c[1] + y0 - pad)),
      X1 = Math.min(r.ow, Math.ceil(c[0] + x1 + pad)),
      Y1 = Math.min(r.oh, Math.ceil(c[1] + y1 + pad));
    return X1 > X0 && Y1 > Y0 ? [X0, Y0, X1 - X0, Y1 - Y0] : null;
  }
  const ok = (chain) => chain?.lt && r.albTex && r.indTex && chain.lt.format === 'rgba16float';
  const bind = (chain) => {
    if (key === chain.lt) return;
    tmp?.destroy();
    tmp = tex(d, r.ow, r.oh, 'rgba16float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, {
      label: 'creatureBlur',
    });
    key = chain.lt;
    tv = tmp.createView();
    lv = chain.lt.createView();
    bg = d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [{ buffer: ub }, tv, r.albTex.createView(), r.indTex.createView(), sm].map((resource, binding) => ({
        binding,
        resource,
      })),
    });
    bg2 = d.createBindGroup({ layout: copy.getBindGroupLayout(0), entries: [{ binding: 0, resource: lv }] });
  };
  const run = (enc, view, p, g, b) => {
    const e = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }] });
    e.setPipeline(p);
    e.setBindGroup(0, g);
    e.setScissorRect(...b);
    e.draw(3);
    e.end();
  };
  const feat = {
    after_lens(enc, rr, chain) {
      if (!job || !ok(chain) || r.skip?.lens) return;
      const box = fill(job);
      if (!box) return;
      bind(chain);
      d.queue.writeBuffer(ub, 0, U);
      const ex = 96,
        fx = Math.max(0, box[0] - ex),
        fy = Math.max(0, box[1] - ex),
        full = [fx, fy, Math.min(r.ow, box[0] + box[2] + ex) - fx, Math.min(r.oh, box[1] + box[3] + ex) - fy];
      run(enc, tv, copy, bg2, full);
      run(enc, lv, pipe, bg, box);
    },
  };
  let bg2, tv, lv;
  const copy = fullscreenPipeline(
    d,
    `@group(0) @binding(0) var t: texture_2d<f32>; @fragment fn fs(i: FSOut) -> @location(0) vec4f { return textureLoad(t, vec2i(i.pos.xy), 0); }`,
    'rgba16float',
    { label: 'creatureCopy' },
  );
  if (ok(pc)) {
    bind(pc);
    const e = d.createCommandEncoder();
    run(e, tv, copy, bg2, [0, 0, 1, 1]);
    d.queue.submit([e.finish()]);
  }
  r.features.push(feat);
  return {
    set(j) {
      job = j;
    },
    dispose() {
      const i = r.features.indexOf(feat);
      if (i >= 0) r.features.splice(i, 1);
      tmp?.destroy();
      ub.destroy();
    },
  };
}

const sm01 = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function sweepJob(S, rec, dt, expo) {
  const R = S.rig,
    o1 = REC * 16,
    E = EXT * 16,
    air = rec[19];
  let moved = 0;
  for (let i = 0; i < 44; i++) moved += Math.abs(rec[i] - rec[o1 + i]);
  if (moved < 1e-7) return null;
  const ph = Math.PI * S.C.hz * dt,
    fix = ph / Math.sin(ph),
    fly = sm01(0.02, 0.5, air);
  const cap = Math.min(1.1, (CAP * expo) / EXPO);
  const arcs = [0, 1].map((s) => {
    const da = Math.abs(rec[s * 4] - rec[o1 + s * 4]);
    if (da > 2.6) return 0;
    const w = (da / dt) * fix,
      ld = Math.abs(rec[s * 4 + 1]),
      act = Math.max(ld, Math.abs(rec[s * 4 + 2]), Math.abs(rec[E + s]));
    const wh = da / dt,
      held = Math.min(cap * 0.6, wh * expo * 0.6) * sm01(9, 19, wh);
    const wf = Math.max(w, 40 * ld, 10 * sm01(0.15, 0.4, act));
    return held + (cap * Math.tanh((wf * expo * 0.6) / cap) * sm01(8, 20, wf) - held) * fly;
  });
  const top = Math.max(arcs[0], arcs[1]);
  if (top < 0.03) return null;
  const hx = rec[16],
    hy = rec[17],
    cp = rec[12],
    sp = rec[13],
    sc = rec[15],
    tb = Math.min(1, expo / dt) * 0.25;
  const X = (p, t) =>
    [0, 4, 8].map((i) => {
      const f = (j) => rec[32 + i + j] + (rec[o1 + 32 + i + j] - rec[32 + i + j]) * t;
      return f(0) * p[0] + f(1) * p[1] + f(2) * p[2] + f(3);
    });
  const toArc = (b) => {
    const c = rec[b],
      u = rec[b + 1] - hy,
      cc = c * cp - u * sp,
      uu = c * sp + u * cp,
      o = rec[b + 2] - hx;
    return [Math.atan2(uu, o), Math.hypot(o, uu), cc];
  };
  const fromArc = (a, rad, cc, sg) => {
    const uu = rad * Math.sin(a);
    return [cc * cp + uu * sp, uu * cp - cc * sp + hy, sg * Math.max(0.004, rad * Math.cos(a) + hx)];
  };
  if (!R.probes) {
    R.probes = [];
    for (let k = 0; k < NLAT; k++) if (R.T.on[k] && (k % 3 === 0 || k % NX === NX - 3)) R.probes.push(k);
  }
  const wings = [0, 1].map((s) => {
    const arc = arcs[s];
    if (arc < 0.03) return null;
    const b = (LAT + s * LATI) * 16,
      sg = s ? 1 : -1,
      A = R.probes.map((k) => toArc(b + k * 4)),
      a0 = rec[s * 4];
    const mid = Math.min(Math.max(a0, -0.75 + arc / 2), 1.55 - arc / 2),
      sh = (mid - a0) * 0.7;
    const at = (i, u) => {
      const a = A[i];
      return X(fromArc(a[0] + (u ? sh + u * arc : 0), a[1], a[2], sg), u * tb);
    };
    return { gain: 1.3 * sm01(0.03, 0.15, arc), arc, now: A.map((_, i) => at(i, 0)), at };
  });
  const k0 = sm01(0.03, 0.3, top);
  return {
    center: [rec[35], rec[39], rec[43]],
    radius: sc * 1.3,
    wings,
    inner: 0.25 * k0,
    core: 1 - 0.15 * k0,
    focus: 10,
    amount: Math.max(0.05, k0),
  };
}
