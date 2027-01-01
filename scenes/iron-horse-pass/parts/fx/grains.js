import { fallD, fallV } from './dust.js';
import { add, sub, mul, mad, dot, cross, norm, len, clamp, smooth, hash, qrot, apply, isV3 } from './util.js';
const CODE = `
@group(1) @binding(0) var<storage, read> fxG: array<vec4f>;
struct FxO { @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) uv: vec2f, @location(2) soft: f32 };
// per grain: 0 pos, halfLen; 1 long axis, halfWid; 2 side axis, alpha; 3 albedo, mode (<0 soft axial streak, else translucency)
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> FxO {
  var Q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let b = ii * 4u; let A = fxG[b]; let B = fxG[b + 1u]; let C = fxG[b + 2u]; let D = fxG[b + 3u]; let q = Q[vi % 6u];
  let toC = frame.camPos.xyz - A.xyz; let dist = length(toC); let v = toC / dist;
  let px = dist * 2.0 * frame.res.w / length(vec3f(frame.viewProj[0][1], frame.viewProj[1][1], frame.viewProj[2][1]));
  let L = normalize(B.xyz + vec3f(1e-7, 0.0, 0.0));
  let fs = normalize(cross(L, v) + vec3f(0.0, 1e-6, 1e-6));
  let vis = sunVisVolume(A.xyz) * sunAtt(A.xyz);
  let amb = ambientAvg(A.xyz);
  let minw = px * 0.8;
  var S = normalize(C.xyz + vec3f(0.0, 0.0, 1e-7)); var hw = B.w; var cov = 1.0; var c: vec3f; var soft = 0.0;
  if (D.w < -3.5) {
    // sunlit grit: grains scatter forward, and catch a rim of light from most angles
    S = fs; soft = 3.0;
    if (hw < minw) { cov = pow(hw / minw, 0.6); hw = minw; }
    let cs = -dot(v, frame.sunDir.xyz); let k = 1.49 - 1.4 * cs;
    let ph = min(0.51 / (4.0 * k * sqrt(k)), 0.9);
    c = D.rgb * (frame.sunE.rgb * vis * (ph + 0.35) + amb * 2.2);
  } else if (D.w < -1.5) {
    // dry sand: a little skylight bounced off the rail keeps it legible in the engine's shade
    S = fs; soft = select(2.0, 1.0, D.w < -2.5);
    let sw = px * 1.0; if (hw < sw) { cov = max(hw / sw, 0.7); hw = sw; }
    c = D.rgb * (mix(frame.sunE.rgb, vec3f(dot(frame.sunE.rgb, vec3f(0.33))), 0.3) * mix(0.09, 0.28, vis) + amb * 1.2);
  } else if (D.w < 0.0) {
    // streak stretched along its own 3D motion
    S = fs; soft = -D.w;
    if (hw < minw) { cov = pow(hw / minw, 0.6); hw = minw; }
    let cs = -dot(v, frame.sunDir.xyz); let k = 1.36 - 1.2 * cs;
    let ph = min(0.64 / (4.0 * k * sqrt(k)), 1.2);
    c = D.rgb * (frame.sunE.rgb * vis * (ph * 0.8 + 0.22) + amb * 1.3);
  } else {
    let n = normalize(cross(L, S)); let face = abs(dot(n, v));
    let proj = max(hw * face, 1e-5);
    if (proj < minw) { S = normalize(mix(S, fs * sign(dot(fs, S) + 1e-5), 0.9)); hw = minw; cov = clamp(sqrt(proj / minw) * 1.3, 0.3, 1.0); }
    let front = dot(select(-n, n, dot(n, v) > 0.0), frame.sunDir.xyz);
    c = D.rgb * (frame.sunE.rgb * vis * (max(front, 0.0) + D.w * max(-front, 0.0)) + amb * 1.3);
  }
  let hl = max(A.w, minw);
  let w = A.xyz + L * (q.x * hl) + S * (q.y * hw);
  let keep = select(1.0, 0.4 + 0.6 * A.w / hl, D.w >= 0.0); c = applyFog(c, A.xyz);
  return FxO(frame.viewProj * vec4f(w, 1.0), vec4f(c, min(C.w * cov * keep, 1.0)), q, soft);
}
@fragment fn fs(i: FxO) -> @location(0) vec4f {
  let r = dot(i.uv, i.uv);
  let hard = 1.0 - smoothstep(0.25, 1.0, r); let sm = max(1.0 - r, 0.0);
  var a = i.c.a * mix(hard, sm * sm, saturate(i.soft));
  // fine motion-blurred grains: a thin line of even width
  if (i.soft > 1.5) { let lx = 1.0 - smoothstep(0.4, 1.0, abs(i.uv.x)); let ly = max(1.0 - i.uv.y * i.uv.y, 0.0); a = i.c.a * lx * ly * ly * select(1.0, 1.3, i.soft > 2.5); }
  return vec4f(i.c.rgb * a, a);
}`;
const COL = {
  grit: [0.46, 0.4, 0.33],
  drop: [0.8, 0.8, 0.8],
  needle: [0.5, 0.3, 0.08],
  leaf: [0.5, 0.25, 0.05],
  straw: [0.55, 0.45, 0.25],
  chip: [0.2, 0.16, 0.12],
};
const SAND = [0.55, 0.48, 0.39],
  GRIT = [0.6, 0.57, 0.54];
const CAP = 6000,
  MAX_HALF = 0.6;
export function findSanders(ctx) {
  const tr = ctx.train,
    desc = ctx.physics.desc || {},
    A = tr.anchors || {},
    out = [];
  const seen = (v) => out.some((o) => len(sub(o.top, v)) < 0.3);
  const put = (v, hit, dir) => {
    if (isV3(v) && Math.abs(v[0]) < 30 && v[1] > -0.2 && v[1] < 2.5 && !seen(v))
      out.push({ top: Array.from(v).slice(0, 3), hit, dir });
  };
  if (Array.isArray(A.sanders))
    for (const s of A.sanders)
      if (s) put(s.pos || s, s.contact, isV3(s.dir || s.direction) ? Array.from(s.dir || s.direction) : null);
  if (!out.length)
    for (const k of Object.keys(A))
      if (/^sand/i.test(k) && !(A[k]?.carrier > 0)) {
        const r = tr.rigSpec?.anchors?.[k];
        put(A[k]?.pos || A[k], A[k]?.contact || r?.contact, isV3(r?.dir) ? [...r.dir] : null);
      }
  const loco = tr.vehicles?.[0] || {},
    ax = (loco.axles || desc.train?.vehicles?.[0]?.axles || [])
      .filter((a) => a.driven)
      .sort((a, b) => a.station - b.station);
  const g = (ctx.layout.RAIL_GAUGE || 1.435) / 2 + 0.03,
    lead = desc.train?.sandLead ?? 0.6;
  for (const o of out) {
    const st = -o.top[0],
      a = ax.filter((a) => a.station > st - 0.2)[0] || ax[0];
    o.wheel = a ? a.station : st + lead;
    o.R = a?.radius || 0.75;
    const y0 = Math.min(isV3(o.hit) ? o.hit[1] : 0, o.top[1] - 0.1),
      fall = o.top[1] - y0,
      dx = (isV3(o.hit) ? o.hit[0] : -o.wheel + 0.18) - o.top[0];
    let reach = Math.min(Math.abs(dx), 0.45 * fall),
      k0 = o.dir && o.dir[1] < -0.2 ? Math.hypot(o.dir[0], o.dir[2]) : 0;
    o.cf = 0.4;
    if (k0 > 0.05) {
      const D = norm(o.dir),
        v0 = 2.2,
        vy = -D[1] * v0,
        vh = k0 * v0,
        T = (Math.sqrt(vy * vy + 19.6 * fall) - vy) / 9.8;
      reach = Math.min(Math.abs(dx), vh * T);
      o.cf = clamp((0.5 * reach * -D[1]) / k0 / fall, 0, 1);
    }
    o.bot = [
      o.top[0] + Math.sign(dx || -1) * reach,
      y0,
      isV3(o.hit) && Math.abs(o.hit[2] - o.top[2]) < 0.1 ? o.hit[2] : o.top[2],
    ];
  }
  if (out.length) return out.sort((a, b) => b.top[2] - a.top[2] || b.top[0] - a.top[0]).slice(0, 4);
  const a = ax[0] || { station: 5.2, radius: 0.75 };
  return [1, -1].map((s) => ({
    top: [-a.station + Math.max(lead, 0.62) + 0.2, 0.36, s * g],
    bot: [-a.station + Math.max(lead, 0.62) - 0.08, 0, s * g],
    wheel: a.station,
    R: a.radius,
  }));
}
export function warmGrains(ctx) {
  if (!ctx.preheat) return;
  const bindGroupLayout = ctx.device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }],
    }),
    layer = ctx.features?.particles ? 'particles' : 'transparent';
  ctx.preheat({ label: 'fx-grains', layer, code: CODE, bindGroupLayout });
  ctx.preheat({ label: 'fx-sand', volumeOcclusion: false, layer, code: CODE, bindGroupLayout });
}
export function makeGrains(ctx, W, steam, dust) {
  const d = ctx.device,
    tr = ctx.train,
    ph = ctx.physics,
    core = ph.core;
  const data = new Float32Array(CAP * 16),
    buf = d.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const bgl = d.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }],
  });
  let n = 0,
    nS = 0,
    held = null,
    cold = false;
  const bg = d.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: buf } }] });
  const dr = ctx.addDrawable({
    label: 'fx-grains',
    layer: ctx.features?.particles ? 'particles' : 'transparent',
    code: CODE,
    bindGroupLayout: bgl,
    bindGroup: bg,
    draw: (p) => {
      if (n > nS) p.draw(6, n - nS, 0, nS);
      else if (cold) p.draw(6, 1, 0, CAP - 1);
    },
  });
  const drS = ctx.addDrawable({
    label: 'fx-sand',
    volumeOcclusion: false,
    layer: ctx.features?.particles ? 'particles' : 'transparent',
    code: CODE,
    bindGroupLayout: bgl,
    bindGroup: bg,
    draw: (p) => {
      if (nS) p.draw(6, nS);
      else if (cold) p.draw(6, 1, 0, CAP - 1);
    },
  });
  const kinds = core.meta?.particles?.kinds || [];
  const sanders = findSanders(ctx);
  const put = (p, hl, L, hw, S, a, c, wrapL = 0) => {
    if (n >= CAP || !(hl > 0) || !(a > 0.003)) return;
    hl = Math.min(hl, MAX_HALF);
    const o = n++ * 16;
    data[o] = p[0];
    data[o + 1] = p[1];
    data[o + 2] = p[2];
    data[o + 3] = hl;
    data[o + 4] = L[0];
    data[o + 5] = L[1];
    data[o + 6] = L[2];
    data[o + 7] = hw;
    data[o + 8] = S[0];
    data[o + 9] = S[1];
    data[o + 10] = S[2];
    data[o + 11] = a;
    data[o + 12] = c[0];
    data[o + 13] = c[1];
    data[o + 14] = c[2];
    data[o + 15] = wrapL;
  };
  const side = (L, seed) => {
    const r = [hash(seed, 1) - 0.5, hash(seed, 2) - 0.5, hash(seed, 3) - 0.5];
    let s = cross(L, r);
    if (len(s) < 1e-3) s = cross(L, [0.3, 1, 0.2]);
    return norm(s);
  };
  const kicks = (ph.slips || [])
    .filter((s) => s && Number.isFinite(s.t0) && Number.isFinite(s.t1) && s.t1 > s.t0 && s.t1 < (ph.duration || 1e9))
    .filter((s) => [0, 0.2, 0.4].some((b) => (tr.state(s.t1 - b).sand || 0) > 0.05))
    .map((s) => ({ t: s.t1 - 0.1, v: clamp((s.peak || 4) / 5, 0.6, 1.1) }));
  const KICK = 0.55;
  function kick(t, q, cam, fr) {
    for (const K of kicks) {
      const ka = t - K.t;
      if (ka < 0 || ka > KICK) continue;
      const gain = ctx.param('fx.sand', 1) * ctx.param('fx.kick', 1);
      if (gain <= 0) return;
      const R0 = tr.rig?.chassisPose?.(0, t),
        Q = R0 && isV3(R0.position) && R0.quaternion ? R0 : tr.pose(0, t);
      if (len(sub(Q.position, cam)) > 20) return;
      const X = qrot(Q.quaternion, [1, 0, 0]),
        Y = qrot(Q.quaternion, [0, 1, 0]),
        Z = qrot(Q.quaternion, [0, 0, 1]),
        camSide = dot(sub(cam, Q.position), Z);
      const env = smooth(0, 0.06, ka) * smooth(KICK, KICK * 0.5, ka);
      sanders.forEach((sd, si) => {
        const g = Math.sign(sd.top[2]) || 1;
        if (camSide * g < -1) return;
        const O = add(apply(Q, [-sd.wheel, sd.bot[1] + 0.012, sd.bot[2]]), mul(Z, g * 0.05));
        const nk = smooth(16, 9, len(sub(O, cam)));
        if (nk <= 0.02) return;
        const kk = Math.min(1.5, gain) * K.v * nk;
        const fwd = Math.min(6, q.speed || 0);
        for (let i = 0; i < 150; i++) {
          const id = i + si * 997 + 5000,
            h = (k) => hash(id, 300 + k),
            a = ka - 0.22 * h(1) ** 1.8;
          if (a < 0) continue;
          const front = h(2) < 0.22,
            sp = 0.6 + 1.6 * h(3) ** 1.5;
          const vx = front ? 0.45 * sp : -(sp * 0.75 + fwd * 0.06 * h(4)),
            vy = 0.2 + 1.2 * h(5) ** 1.5,
            vz = g * (0.1 + 1.2 * h(6)) * sp * 0.6;
          const y = vy * a - 4.9 * a * a,
            life = 0.33;
          if (y < -0.1 || a > life) continue;
          const x0 = (front ? 0.08 : -0.08) + vx * a,
            p = mad(mad(mad(O, X, x0), Y, y), Z, vz * a);
          const v = add(add(mul(X, vx), mul(Y, vy - 9.8 * a)), mul(Z, vz)),
            vl = len(v) || 1;
          put(
            p,
            Math.min(0.018, 0.004 + vl * 0.005),
            mul(v, 1 / vl),
            0.0025 + 0.0015 * h(7),
            Z,
            (0.45 + 0.4 * h(9)) * Math.min(1, kk) * env * smooth(life, 0.12, a) * smooth(0, 0.03, a),
            mul(SAND, 0.75 + 0.7 * h(8)),
            -2,
          );
        }
        for (let i = 0; i < 12; i++) {
          const id = i + si * 331 + 7000,
            h = (k) => hash(id, 320 + k),
            a = ka - 0.12 * h(1);
          if (a < 0) continue;
          const dr = 0.25 * (1 - Math.exp(-a / 0.25)),
            vx = -(0.8 + 1.8 * h(2)),
            r = 0.03 + 0.16 * a * (0.7 + 0.6 * h(3));
          const p = mad(
            mad(mad(O, X, -0.1 + vx * dr), Y, 0.03 + (0.15 + 0.35 * h(4)) * dr + r * 0.3),
            Z,
            g * (0.3 + 0.8 * h(5)) * dr,
          );
          put(
            p,
            r * 1.8,
            norm(mad(X, Y, -0.1)),
            r,
            Z,
            0.1 * kk * env * smooth(0, 0.07, a) * smooth(0.43, 0.1, a),
            mul(SAND, 0.9),
            -3,
          );
        }
      });
    }
  }
  const body = (t) => {
    const r = tr.rig?.pose?.(0, t);
    return r && isV3(r.position) && r.quaternion ? r : tr.pose(0, t);
  };
  function sand(t, q, cam, fr) {
    const rate = q.sand || 0;
    const past = tr.state(t - 0.4).sand || 0;
    if (rate < 0.02 && past < 0.02) return;
    const gain = ctx.param('fx.sand', 1);
    if (gain <= 0) return;
    if (len(sub(tr.pose(0, t).position, cam)) > 20) return;
    const P = body(t),
      R0 = tr.rig?.chassisPose?.(0, t),
      Q = R0 && isV3(R0.position) && R0.quaternion ? R0 : tr.pose(0, t);
    const X = qrot(P.quaternion, [1, 0, 0]),
      Y = qrot(P.quaternion, [0, 1, 0]),
      Z = qrot(P.quaternion, [0, 0, 1]);
    const camSide = dot(sub(cam, P.position), Z);
    sanders.forEach((sd, si) => {
      const g = Math.sign(sd.top[2]) || 1;
      if (camSide * g < -1) return;
      const O = mul(Z, g * 0.015),
        top = add(apply(P, sd.top), O),
        bot = add(apply(Q, [sd.bot[0], sd.bot[1] + 0.01, sd.bot[2]]), O);
      const ctl = [
        top[0] + (bot[0] - top[0]) * 0.5,
        top[1] - (top[1] - bot[1]) * (sd.cf ?? 0.4),
        top[2] + (bot[2] - top[2]) * 0.5,
      ];
      const at = (u) => [0, 1, 2].map((i) => (1 - u) * (1 - u) * top[i] + 2 * u * (1 - u) * ctl[i] + u * u * bot[i]);
      const L = len(sub(bot, top)),
        T = Math.max(0.07, L / 3.4),
        slip = clamp((q.slip || 0) / 4, 0, 1);
      const k = Math.min(1, rate * gain),
        nearK = smooth(16, 9, len(sub(top, cam)));
      const hk = 0.95 * k * smooth(16, 10, len(sub(top, cam)));
      if (hk > 0.05 && (!held || held.segs.length < 4)) {
        if (!held) {
          let mv = sub(P.position, body(fr.prevT ?? t - (fr.dt ?? 1 / 60)).position);
          if (!(len(mv) < 1)) mv = [0, 0, 0];
          held = { mv, k: hk, cam, segs: [] };
        }
        const rw = 0.026;
        held.segs.push(
          { a: at(0.04), ra: rw, b: at(0.96), rb: rw * 1.5 },
          { a: mad(mad(bot, X, -0.14), Y, 0.01), ra: rw, b: mad(mad(bot, X, 0.05), Y, 0.02), rb: rw * 1.5 },
        );
      }
      if (rate > 0.02 && nearK > 0.5)
        for (let i = 0; i < 14; i++) {
          const u = ((t * Math.max(0.5, q.speed || 0) + hash(i, 76) * 0.4) % 0.4) / 0.4;
          put(
            mad(mad(mad(bot, X, -0.01 - u * 0.4), Y, -0.004), Z, (hash(i, 77) - 0.5) * 0.03),
            0.004 + 0.006 * hash(i, 78),
            X,
            0.002,
            Z,
            0.6 * k * (1 - u),
            SAND,
            -2,
          );
        }
      const N = Math.round(360 * Math.max(0.2, nearK) * Math.min(1.5, ctx.param('fx.sandn', 1))),
        per = 0.3,
        COL0 = SAND;
      for (let i = 0; i < N; i++) {
        const ph0 = hash(i, 70 + si),
          cyc = Math.floor(t / per + ph0),
          age = (t / per + ph0 - cyc) * per,
          id = i + cyc * 977 + si * 131;
        const on = age < 0.2 ? rate : past;
        if (hash(id, 9) > on) continue;
        const born = t - age,
          feed = 0.65 + 0.2 * Math.sin(born * 47 + si * 2) + 0.15 * Math.sin(born * 83 + 1.3);
        const jx = (hash(id, 5) + hash(id, 16) + hash(id, 17) - 1.5) * 1.2,
          jz = hash(id, 6) + hash(id, 18) - 1,
          C = mul(COL0, 0.55 + 0.9 * hash(id, 11) ** 2);
        const Ti = T * (0.9 + 0.25 * hash(id, 20));
        if (age < Ti) {
          if (hash(id, 21) > feed + 0.15) continue;
          const u = age / Ti,
            stray = hash(id, 22) < 0.15 ? 2.2 : 1,
            sp = (0.008 + 0.01 * u) * stray,
            D0 = norm(sub(at(Math.min(u + 0.05, 1)), at(Math.min(u, 0.95)))),
            Sx = norm(cross(D0, Z));
          const D = norm(mad(D0, Sx, (jx * 0.012 * stray) / L + (hash(id, 23) - 0.5) * 0.06));
          const hl = (0.007 + 0.01 * hash(id, 14)) * (0.8 + 0.5 * u);
          put(
            mad(mad(at(u), Sx, jx * sp), Z, jz * sp),
            Math.min(hl, 0.004 + u * L * 0.5, 0.004 + (1 - u) * L * 0.5),
            D,
            0.0018 + 0.001 * hash(id, 24),
            Z,
            (0.3 + 0.6 * hash(id, 15) ** 1.3) * Math.min(1, gain),
            C,
            -2,
          );
        } else {
          if (i % 4) continue;
          const a = age - Ti,
            h7 = hash(id, 7),
            up = 0.3 + 0.8 * h7 * h7,
            out = g * (hash(id, 6) - 0.3) * 1.2;
          const back =
            -(0.3 + Math.min(6, q.speed || 0) * 0.25 * hash(id, 8) + slip * 1.0 * hash(id, 12) ** 2) +
            (hash(id, 19) - 0.4) * 1.2;
          const y = up * a - 4.9 * a * a;
          if (y < -0.08 || a > 0.16) continue;
          const p = mad(mad(mad(bot, X, back * a), Z, out * a), Y, y);
          const v = add(add(mul(X, back), mul(Z, out)), mul(Y, up - 9.8 * a));
          const vl = len(v),
            Lv = mul(v, 1 / vl);
          put(
            p,
            Math.min(0.014, vl * 0.005 + 0.003),
            Lv,
            0.002,
            Z,
            0.8 * smooth(0.16, 0.05, a) * Math.min(1, gain),
            C,
            -2,
          );
        }
      }
    });
  }
  function chord(e, a, onScreen, shutter) {
    const gk =
      (e.truss
        ? Math.min(1.3, 0.6 + 0.5 * e.k) * 0.55
        : Math.min(1.6, 1.3 * e.k) * 0.7 * smooth(e.life, e.life * 0.7, a)) * ctx.param('fx.dust', 1);
    const wdK = e.truss ? 1 : 1.0;
    e.src.forEach((S, si) => {
      const key = e.id * 8 + si,
        dur = e.emit * (1.0 + 0.8 * hash(key, 90)),
        reach = e.maxH * (0.6 + 0.4 * hash(key, 91)) * (0.6 + 0.4 * Math.min(1, S[3])),
        ng = Math.round((e.truss ? 180 : 120 * Math.min(1.4, e.k)) * Math.min(1.3, S[3])),
        spr = 0.6 + 1.0 * hash(key, 92),
        ln = (hash(key, 93) - 0.4) * 0.1,
        t0 = a - S[2];
      if (t0 < 0) return;
      for (let i = 0; i < ng; i++) {
        const id = key * 512 + i,
          gk_ = key * 16,
          grp = Math.floor(hash(id, 50) ** 1.6 * 5),
          g0 = grp ? (dur * (grp + hash(gk_ + grp, 52))) / 5.5 : 0,
          gl = ((grp ? 0.2 : 0.25) + 0.5 * hash(gk_ + grp, 60)) * (e.truss ? 2.0 : 1.8);
        const t1 = t0 - g0 - hash(id, 53) ** 1.5 * gl * 1.4;
        if (t1 < 0) continue;
        const v = e.speed * (0.6 + 0.55 * hash(id, 54)),
          y = fallD(v, t1),
          lim = reach * (0.6 + 0.4 * hash(id, 64));
        if (y > lim) continue;
        const o1 = hash(id, 55) + hash(id, 59) - 1,
          loose = hash(id, 61) < 0.2 ? 3 : 1,
          wd = (0.025 + y * 0.035) * spr * loose * wdK,
          dr = (0.2 * t1 * t1) / (t1 + 0.5);
        const slope = ln + (hash(gk_ + grp, 62) - 0.5) * 0.1 + o1 * 0.05 * spr * loose;
        const scatter =
          hash(id, 99) < (e.truss ? 0.35 : 0.2) ? (hash(id, 98) - 0.5) * Math.min(1.4, 0.3 + e.len * 0.35) : 0;
        const x = S[0] + scatter + o1 * wd + (hash(gk_ + grp, 67) - 0.5) * 0.2 + e.cx * dr + slope * y,
          z = S[1] + (hash(id, 56) - 0.5) * wd * 2 + e.cz * dr;
        const px = e.o[0] + e.X[0] * x + e.Z[0] * z,
          py = e.o[1] - y,
          pz = e.o[2] + e.X[2] * x + e.Z[2] * z;
        if (!onScreen(px, py, pz)) continue;
        const vv = fallV(v, t1),
          glint = hash(id, 58),
          big = hash(id, 66) ** 3;
        put(
          [px, py, pz],
          0.05 + vv * shutter * (0.8 + 0.7 * big),
          norm([e.X[0] * slope, -1, e.X[2] * slope]),
          0.013 + 0.011 * big,
          e.X,
          gk * (0.18 + 0.45 * glint * glint) * smooth(0, 0.04, t1) * smooth(lim, lim * 0.4, y),
          mul(GRIT, 0.65 + 0.4 * hash(id, 57)),
          -4,
        );
      }
    });
  }
  function loose(e, a, onScreen, shutter) {
    const P = e.puff;
    if (a > 1.2) return;
    const gk = ctx.param('fx.dust', 1) * ctx.param('fx.grit', 1) * 0.2 * P.w,
      nG = Math.round(36 * P.w);
    for (let i = 0; i < nG; i++) {
      const id = e.id * 512 + i,
        h = (k) => hash(id, 500 + k),
        t1 = a - 0.4 * h(1) ** 1.5;
      if (t1 < 0) continue;
      const v = 3 + 3 * h(2),
        y = fallD(v, t1),
        lim = Math.min(P.room, (0.8 + 1.2 * h(3)) * P.sc);
      if (y > lim) continue;
      const dr = 0.3 * t1,
        x = (h(4) + h(5) - 1) * 1.6 * P.sc + (P.ax + P.wk * 0.5) * dr,
        z = (h(6) - 0.5) * 1.0 * P.sc + P.az * dr;
      const px = P.o[0] + P.X[0] * x + P.Z[0] * z,
        py = P.o[1] - y,
        pz = P.o[2] + P.X[2] * x + P.Z[2] * z;
      if (!onScreen(px, py, pz)) continue;
      const big = h(7) ** 3;
      put(
        [px, py, pz],
        0.03 + fallV(v, t1) * shutter * (0.6 + 0.5 * big),
        UP3,
        0.011 + 0.009 * big,
        P.X,
        gk * (0.3 + 0.5 * h(8)) * smooth(0, 0.05, t1) * smooth(lim, lim * 0.3, y),
        mul(GRIT, 0.65 + 0.4 * h(9)),
        -4,
      );
    }
  }
  const UP3 = [0, -1, 0];
  return {
    sanders,
    get held() {
      return held;
    },
    get count() {
      return n;
    },
    longest() {
      let m = 0;
      for (let i = 0; i < n; i++) m = Math.max(m, data[i * 16 + 3]);
      return m;
    },
    dust(t, out) {
      const q = tr.state(t),
        rate = Math.max(q.sand || 0, 0.6 * (tr.state(t - 0.3).sand || 0));
      if (rate < 0.05) return;
      const P = tr.pose(0, t),
        X = qrot(P.quaternion, [1, 0, 0]),
        Y = qrot(P.quaternion, [0, 1, 0]),
        Z = qrot(P.quaternion, [0, 0, 1]);
      const k = rate * smooth(0.05, 0.25, rate) * (0.6 + 0.6 * clamp((q.slip || 0) / 3, 0, 1));
      sanders.forEach((sd, i) => {
        const g = Math.sign(sd.top[2]) || 1,
          len_ = 1.1;
        out.push({
          kind: 4,
          o: add(mad(apply(P, sd.bot), Z, g * 0.05), [0, 0.03, 0]),
          x: X,
          y: Y,
          z: mul(Z, g),
          seed: i * 3.1 + 1,
          k,
          side: g,
          lo: [-len_ - 0.2, -0.3, -0.25],
          hi: [0.2, 0.5, 0.3],
          A: [len_, 0.04, 0.1, 0.7],
          B: [t, q.speed * 0.7, 0.1, 3],
        });
      });
    },
    update(t, fr) {
      n = 0;
      held = null;
      cold = false;
      const cam = fr.camPos,
        m = fr.viewProj,
        q = tr.state(t);
      const shutter = clamp(fr.lens?.shutter ?? fr.cam?.shutter ?? 1 / 80, 1 / 250, 1 / 40);
      const onScreen = (x, y, z) => {
        const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
        return cw > 0.5 &&
          Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) < cw * 1.1 &&
          Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]) < cw * 1.1
          ? cw
          : 0;
      };
      sand(t, q, cam, fr);
      kick(t, q, cam, fr);
      nS = n;
      steam?.stems(t, (H, k, ji) => {
        if (!onScreen(...H.o) || len(sub(H.o, cam)) > 150) return;
        if (H.core) {
          const WH = [1, 1, 1];
          let q0 = H.o;
          for (let i = 0; i < 8; i++) {
            const s = (i + 1) / 8,
              q1 = H.at(s * H.reach),
              seg = sub(q1, q0),
              sl = len(seg) || 1e-3,
              fl = 0.9 + 0.1 * Math.sin(t * 37 + i * 2.1 + ji);
            put(
              mad(q0, seg, 0.5),
              sl * 1.3,
              mul(seg, 1 / sl),
              0.01 + 0.04 * s,
              [0, 1, 0],
              0.45 * k * fl * (1 - smooth(0.3, 1.0, s)),
              WH,
              -1,
            );
            q0 = q1;
          }
          return;
        }
        const S1 = side(H.dW, 3),
          S2 = cross(H.dW, S1),
          WH = [1, 1, 1],
          L = Math.min(H.L, 0.9);
        for (let i = 0; i < 16; i++) {
          const ph0 = hash(i, 90 + ji),
            cyc = Math.floor(t * 12 + ph0),
            u = t * 12 + ph0 - cyc,
            id = cyc * 31 + i + ji * 1000;
          const sp = 0.01 + 0.1 * u,
            p = mad(mad(mad(H.o, H.dW, u * L), S1, (hash(id, 1) - 0.5) * 2 * sp), S2, (hash(id, 2) - 0.5) * 2 * sp);
          put(
            p,
            0.08 + 0.1 * u,
            H.dW,
            0.02 + 0.08 * u,
            S1,
            0.45 * k * (0.5 + 0.8 * hash(id, 3)) * smooth(1, 0.5, u),
            WH,
            -1,
          );
        }
        put(mad(H.o, H.dW, 0.3 * L), 0.32 * L, H.dW, 0.03, S1, 0.5 * k, WH, -1);
      });
      const fixed = dust?.fixed?.();
      if (dust && ctx.param('fx.dust', 1) > 0)
        for (const e of dust.events) {
          if (fixed) {
            if (t < e.t) break;
            const a = t - e.puff.t;
            if (a >= 0 && a < 1.2 && len(sub(e.puff.o, cam)) < 160) loose(e, a, onScreen, shutter);
            continue;
          }
          const a = t - e.t;
          if (a < 0) break;
          if (a > (e.truss ? 3.5 : e.life) || len(sub(e.o, cam)) > 160) continue;
          chord(e, a, onScreen, shutter);
        }
      const o = ph.evaluate(t),
        P = o.particles,
        sh = shutter * 0.5;
      if (P)
        for (let i = 0, c = core.count.particles; i < c && n < CAP; i++) {
          const b = i * 12,
            kind = kinds[Math.floor(P[b + 11] / 1e5)],
            col = COL[kind];
          if (!col || P[b + 7] < 0.02) continue;
          const x = P[b],
            y = P[b + 1],
            z = P[b + 2],
            dx = x - cam[0],
            dy = y - cam[1],
            dz = z - cam[2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (!onScreen(x, y, z)) continue;
          const id = P[b + 11] | 0,
            sp = Math.hypot(P[b + 4], P[b + 5], P[b + 6]),
            r = P[b + 3],
            A = [P[b + 8], P[b + 9], P[b + 10]];
          const far = kind === 'grit' || kind === 'chip' ? 70 : kind === 'straw' ? 45 : 25;
          if (d2 > far * far) continue;
          const tint = 0.7 + 0.6 * hash(id, 3),
            C = mul(col, tint),
            fade = P[b + 7] * smooth(far, far * 0.7, Math.sqrt(d2));
          if (kind === 'grit' || kind === 'drop' || kind === 'chip') {
            if (hash(id, 4) > 0.5) continue;
            const L = sp > 0.1 ? [P[b + 4] / sp, P[b + 5] / sp, P[b + 6] / sp] : [1, 0, 0],
              rr = Math.max(r, 0.004);
            put([x, y, z], Math.max(rr, sp * sh), L, rr, [1, 0, 0], fade * 0.8, C, -0.4);
          } else if (kind === 'straw') {
            if (hash(id, 4) > 0.5 || d2 < 9) continue;
            const L = len(A) > 0.1 ? norm(A) : [1, 0, 0];
            put(
              [x, y, z],
              r,
              L,
              Math.max(0.004, r * 0.06),
              side(L, id),
              fade * 0.8 * smooth(3, 4.5, Math.sqrt(d2)),
              C,
              0.6,
            );
          } else {
            const N = len(A) > 0.1 ? norm(A) : [0, 1, 0],
              L = side(N, id),
              S = cross(N, L);
            put(
              [x, y, z],
              r * (kind === 'needle' ? 1.5 : 1),
              L,
              kind === 'needle' ? Math.max(0.003, r * 0.15) : r * 0.6,
              S,
              fade,
              C,
              0.3,
            );
          }
        }
      dr.hidden = n <= nS;
      drS.hidden = !nS;
      if (n) d.queue.writeBuffer(buf, 0, data, 0, n * 16);
    },
    warm(fr) {
      if (n >= CAP) return;
      cold = true;
      const m = fr.viewProj,
        c = fr.camPos,
        f = norm([m[3], m[7], m[11]]),
        o = (CAP - 1) * 16;
      data.set([c[0] + f[0] * 5, c[1] + f[1] * 5, c[2] + f[2] * 5, 0.1, 1, 0, 0, 0.1, 0, 1, 0, 0, 0, 0, 0, -1], o);
      d.queue.writeBuffer(buf, o * 4, data, o, 16);
      dr.hidden = false;
      drS.hidden = false;
    },
    dispose() {
      buf.destroy();
    },
  };
}
