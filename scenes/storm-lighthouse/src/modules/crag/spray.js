import { makeKit, OVER } from '../../legacy/kit.js';
import { getSharedSeaLog } from '../../legacy/sealog.js';
import { LOOP } from '../../core/world.js';
import { cragConfig } from './config.js';

const TICKS = 96,
  PER = 320,
  MAXE = 16;

const DRAW =
  '\n// #include gilair\n' +
  /* wgsl */ `
@group(2) @binding(0) var<storage, read> ev: array<vec4f>;
@group(2) @binding(1) var<uniform> U: vec4f; //
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) c: vec4f, @location(2) m: vec4f };
fn rnd(a: u32, b: u32, c: u32) -> vec3f { return vec3f(pcg3(vec3u(a, b, c))) / 4294967295.0; }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; o.pos = vec4f(2, 2, 2, 1);
  let e = ii / ${PER}u; let pi = ii % ${PER}u;
  let A = ev[e * 3u]; let B = ev[e * 3u + 1u]; let C = ev[e * 3u + 2u]; //
  let id = u32(C.x); let jet = pi / 20u;
  let J = rnd(id, jet, 1u); let J2 = rnd(id, jet, 2u); let P = rnd(id, pi, 3u); let Q = rnd(id, pi, 4u);
  let H = A.w * U.z;
  let v0s = sqrt(2.0 * 9.81 * max(H, 0.1)) * C.y;
  let mist = Q.x < 0.08;
  let age = A.z - (J2.x * 1.1 + P.x * 0.4);
  if (J2.z < 0.2) { return o; }
  let life = select(clamp(2.0 * v0s / 9.81, 1.5, 4.5), 4.0, mist);
  if (age < 0.0 || age > life) { return o; }
  let n = vec3f(B.x, 0, B.y); let tg = vec3f(-B.y, 0, B.x);
  let across = (J2.y - 0.5) * 2.0;
  let env = 1.0 - 0.55 * across * across;
  let up = v0s * (0.6 + 0.5 * J.x) * env * (0.55 + 0.5 * P.y);
  let v0 = vec3f(0, up, 0) + n * ((J.y - 0.6) * 0.5 * v0s) + tg * ((across * 0.35 + (J.z - 0.5) * 0.35) * v0s) + (Q - 0.5) * v0s * 0.18;
  let k = select(0.15 + 0.6 * Q.y * Q.y, 1.6 + Q.y, mist);
  let wind = vec3f(frame.wind.x, 0, frame.wind.y) * frame.wind.z * 0.35;
  let vt = wind - vec3f(0, 9.81 / k, 0);
  let ex = exp(-k * age);
  let root = vec3f(A.x, B.w * 0.6, A.y) + tg * across * B.z * 0.5;
  let p = root + vt * age + (v0 - vt) * (1.0 - ex) / k;
  let vel = vt + (v0 - vt) * ex;
  if (p.y < -2.0) { return o; }
  let tc = frame.camPos.xyz - p; let dist = length(tc); let v = tc / dist;
  var q = array<vec2f, 4>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(1, 1)); let c = q[vi];
  let grow = sqrt(age + 0.05);
  let rad = max(select((0.7 + 1.7 * grow) * (0.6 + 0.8 * P.z), 2.5 + 4.0 * grow, mist) * (0.7 + 0.07 * H), dist * 0.003);
  let ax = normalize(vel - v * dot(vel, v) + vec3f(0, 1e-3, 0)); let sd = normalize(cross(ax, v));
  let w = p + ax * c.y * rad * select(1.2 + min(length(vel) * 0.1, 1.8), 1.2, mist) + sd * c.x * rad;
  o.pos = frame.viewProj * vec4f(w, 1.0); o.uv = c;
  let fade = smoothstep(0.0, 0.15, age) * (1.0 - smoothstep(life * 0.4, life, age)) * smoothstep(-1.0, 2.0, p.y);
  let nn = normalize(n * 0.5 + vec3f(0, 0.7, 0) + (J2 - 0.5) * 0.8);
  let gsh = gairShore(p, nn);
  var col = (ambientDiffuse(nn) * 1.5 * gsh.rgb + frame.keyColor.rgb * INV_PI * 0.25 * saturate(dot(nn, frame.keyDir.xyz) + 0.3) * gsh.w) * vec3f(0.75, 0.78, 0.81);
  col = col / (1.0 + luminance(col) / 1.4) * mix(mix(0.7, 1.2, saturate((p.y - root.y) / 20.0)), 0.95, select(0.0, gilCover(p), gairOn())) * U.y;
  let fg = sceneFog(p);
  o.c = vec4f(col * fg.a + fg.rgb, select(0.26, 0.07, mist) * fade * U.x * smoothstep(1.0, 2.5, H) * smoothstep(20.0, 60.0, dist));
  o.m = vec4f(P.x * 7.0, P.z * 7.0, age, select(0.0, 1.0, mist));
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let body = saturate(1.0 - length(i.uv));
  let g = textureSampleLevel(noiseTex, sampRepeat, i.m.xy + i.uv * vec2f(0.12, 0.05) + vec2f(0, i.m.z * 0.03), 0.0).r;
  let g2 = textureSampleLevel(noiseTex, sampRepeat, i.m.yx + i.uv * vec2f(0.3, 0.12), 0.0).r;
  var a = mix(saturate((body * 1.3 - (1.0 - g) * 0.9 - (g2 - 0.5) * 0.6) * 2.2), body * body * (0.4 + g), i.m.w) * i.c.a;
  let z = textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0);
  a *= saturate((linearDepth(z) - linearDepth(i.pos.z)) / mix(1.5, 5.0, i.m.w));
  return vec4f(i.c.rgb * a, a);
}`;

export class CragSpray {
  static id = 'cragspray';
  static needs = ['crag', 'volume', 'core.sea'];
  order = 21.5;
  isParticles = true;
  async init(ctx) {
    const cfg = (this.cfg = cragConfig(ctx.options)),
      H = ctx.services.cragHeight,
      ocean = ctx.module('ocean');
    if (!cfg.coast || !cfg.spray || !H || !ocean) return;
    const kit = (this.kit = makeKit(ctx)),
      [wx, wz] = ctx.world.wind.dir;
    this.look = { amount: 2.2, bright: 1.15, waveScale: cfg.waveScale };
    const cand = [];
    for (const turn of [0, 1.1, -1.1]) {
      const dx = wx * Math.cos(turn) - wz * Math.sin(turn),
        dz = wx * Math.sin(turn) + wz * Math.cos(turn);
      for (let z = -700; z <= 700; z += 6)
        for (let x = -700; x <= 700; x += 6) {
          if (H(x, z) > 0 || H(x + dx * 8, z + dz * 8) < 0.5) continue;
          let top = 0;
          for (let r = 6; r <= 36; r += 6) top = Math.max(top, H(x + dx * r, z + dz * r));
          if (top < 4) continue;
          let open = true;
          for (let r = 15; r < 60; r += 10)
            if (H(x - dx * r, z - dz * r) > 4) {
              open = false;
              break;
            }
          if (!open) continue;
          const gx = H(x + 8, z) - H(x - 8, z),
            gz = H(x, z + 8) - H(x, z - 8),
            g = Math.hypot(gx, gz) || 1;
          let nx = -gx / g - dx * 0.7,
            nz = -gz / g - dz * 0.7;
          const l = Math.hypot(nx, nz);
          nx /= l;
          nz /= l;
          cand.push({
            x,
            z,
            nx,
            nz,
            top,
            k: turn ? 0.8 : 1,
            merit: Math.min(top, 40) - Math.hypot(x, z) * 0.12 - (turn ? 4 : 0),
          });
        }
    }
    cand.sort((a, b) => b.merit - a.merit);
    const S = [];
    for (const c of cand) {
      if (S.length >= 60) break;
      if (!S.some((s) => Math.hypot(s.x - c.x, s.z - c.z) < (Math.hypot(c.x, c.z) < 320 ? 22 : 60))) S.push(c);
    }
    if (!S.length) return;
    const { pipe, layout: L } = await getSharedSeaLog(ctx, kit);
    const out = kit.buffer(S.length * TICKS * 4),
      sb = kit.buffer(new Float32Array(S.flatMap((s) => [s.x + s.nx * 12, s.z + s.nz * 12, 0, 0]))),
      tk = kit.uniform(16),
      g = kit.group(L, [out, sb, tk]);
    const eng = ctx.engine,
      cam = { position: [0, 50, 110], target: [0, 30, 0], fovY: 0.8 },
      dt = LOOP / TICKS;
    for (let k = 0; k < TICKS; k++) {
      kit.dev.queue.writeBuffer(tk, 0, Uint32Array.of(k, S.length, 2, 0));
      const e = kit.dev.createCommandEncoder();
      ocean.prepare(e, {
        t: k * dt,
        dt,
        cam,
        frame: eng.frame,
        index: k,
        historyValid: false,
        width: 1920,
        height: 1080,
      });
      const p = kit.computePass(e);
      p.setPipeline(pipe);
      p.setBindGroup(1, g);
      p.dispatchWorkgroups(1);
      p.end();
      kit.dev.queue.submit([e.finish()]);
    }
    const log = await kit.read(out);
    out.destroy();
    this.events = [];
    S.forEach((s, i) => {
      const h = (k) => log[((k + TICKS) % TICKS) * S.length + i];
      for (let k = 0; k < TICKS; k++) {
        let peak = true,
          lo = h(k);
        for (let j = -9; j <= 9; j++) {
          if (h(k + j) > h(k) || (j < 0 && h(k + j) === h(k))) peak = false;
          if (j < 0) lo = Math.min(lo, h(k + j));
        }
        for (let j = 10; j < 24; j++) lo = Math.min(lo, h(k - j));
        const wh = h(k) - lo;
        if (!peak || wh < 2.2) continue;
        this.events.push({
          x: s.x,
          z: s.z,
          t: k * dt - 0.6,
          H: wh,
          crest: h(k),
          nx: s.nx,
          nz: s.nz,
          w: 16 + s.top * 0.5,
          gain: (1.3 + 0.35 * Math.min(1, s.top / 40)) * s.k,
          top: s.top,
        });
      }
    });
    ctx.services.crag.impacts = this.events;
    this.buf = new Float32Array(MAXE * 12);
    this.eb = kit.buffer(this.buf.byteLength);
    this.u = kit.uniform(16);
    const R = kit.layout(['r', 'u', 't3']);
    this.bg = kit.group(R, [this.eb, this.u, kit.fogView]);
    this.pipe = await kit.render('cragSpray', kit.fogWGSL(2, 2) + DRAW, R, [{ format: ctx.HDR_FORMAT, blend: OVER }], {
      topology: 'triangle-strip',
    });
  }
  drawVolume(enc, fr, engine) {
    if (!this.pipe) return;
    const c = fr.cam.position,
      f = fr.frame.views.camFwd;
    let n = 0;
    this.events.forEach((e, i) => {
      const age = (((fr.t - e.t) % LOOP) + LOOP) % LOOP;
      if (age > 5.5 || n >= MAXE) return;
      const dx = e.x - c[0],
        dz = e.z - c[2],
        dd = Math.hypot(dx, dz),
        fl = Math.hypot(f[0], f[2]) || 1;
      if (dd > 1000 || (fl > 0.5 && (dx * f[0] + dz * f[2]) / fl < dd * 0.6 - 40)) return;
      this.buf.set([e.x, e.z, age, Math.max(e.H, 3.5), e.nx, e.nz, e.w, e.crest, i + 1, e.gain, e.top, 0], n++ * 12);
    });
    if (!n) return;
    this.kit.dev.queue.writeBuffer(this.eb, 0, this.buf, 0, n * 12);
    this.kit.dev.queue.writeBuffer(
      this.u,
      0,
      Float32Array.of(this.look.amount, this.look.bright, this.look.waveScale, 0),
    );
    const p = this.kit.renderPass(enc, [engine.views.color], false);
    p.setBindGroup(2, this.bg);
    p.setPipeline(this.pipe);
    p.draw(4, n * PER);
    p.end();
  }
}
