export const FW = 16;
const MAXF = 24;

const WGSL = (base) => `
fn fishSun(p: vec3f) -> vec3f { return ${base}; }
struct FU { k: vec4f, f: array<vec4f, ${MAXF * 4}> };
@group(2) @binding(0) var<uniform> F: FU;
struct FO { @builtin(position) clip: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) lp: vec3f, @location(3) @interpolate(perspective, centroid) e: vec4f, @location(4) @interpolate(flat) q: vec4f, @location(5) li: vec4f };
@vertex fn vs(@location(0) pos: vec3f, @location(1) nrm: vec3f, @location(2) uv: vec2f, @location(3) ext: vec4f, @builtin(instance_index) ii: u32) -> FO {
  let A = F.f[ii * 4u]; let B = F.f[ii * 4u + 1u]; let C = F.f[ii * 4u + 2u]; let D = F.f[ii * 4u + 3u];
  //
  let part = i32(ext.x + 0.5);
  var p = pos; var n = nrm;
  let s = clamp(0.5 - p.z, 0.0, 1.0);
  if (part == 4 || part == 5) {
    let sg = sign(p.x); let pp = D.z + select(0.0, 3.14, sg > 0.0) - ext.z * 0.8; let sw = sin(pp);
    p.x += sg * (0.03 + sw * 0.06) * ext.y; p.z += cos(pp) * 0.05 * ext.y;
  }
  //
  let st = clamp(D.w, -0.3, 0.3); let sq = inverseSqrt(1.0 + st);
  p = vec3f(p.x * sq, p.y * sq, p.z * (1.0 + st));
  let env = (0.05 - 0.13 * s + 0.28 * s * s) * 0.75;
  let ph = C.x - s * (6.0 + D.x * 1.8);
  let off = C.y * env * sin(ph) + C.z * (s - 0.35) * (s - 0.35) * 2.0 - C.y * 0.02 * sin(C.x);
  let slope = C.y * (0.3 * s * sin(ph) - 6.5 * env * cos(ph)) + C.z * 4.0 * (s - 0.35);
  p.x += off;
  n = normalize(vec3f(n.x + n.z * slope, n.y, n.z - n.x * slope) + vec3f(0.0, 1e-5, 0.0));
  //
  let kc = clamp(D.y, -1.6, 1.6) * 2.2;
  if (abs(kc) > 0.01) {
    let zc = p.z - 0.1; let th = zc * kc; let R = 1.0 / kc;
    let rr = R + p.y;
    p = vec3f(p.x, rr * cos(th) - R, 0.1 + rr * sin(th));
    n = vec3f(n.x, n.y * cos(th) - n.z * sin(th), n.y * sin(th) + n.z * cos(th));
  }
  let fw = normalize(B.xyz);
  var rt = normalize(cross(vec3f(0.0, 1.0, 0.0), fw)); var up = cross(fw, rt);
  let cr = cos(B.w); let sr = sin(B.w);
  let r2 = rt * cr + up * sr; up = up * cr - rt * sr; rt = r2;
  var o: FO;
  o.w = A.xyz + (rt * p.x + up * p.y + fw * p.z) * A.w;
  o.n = rt * n.x + up * n.y + fw * n.z;
  o.clip = frame.viewProj * vec4f(o.w, 1.0);
  o.lp = pos; o.e = vec4f(ext.x, select(ext.y, uv.x, part == 8), ext.z, 0.0); o.q = vec4f(D.x, D.y, C.w, 0.0);
  let L = frame.sunDir.xyz;
  o.li = vec4f(0.5 + 0.25 * (sunShadowTap(A.xyz + L * 0.5) + sunShadowTap(A.xyz + L * 0.9)), 0.0, 0.0, 0.0);
  return o;
}
fn bar(s: f32, y: f32, c: f32, w: f32, bulge: f32) -> f32 { let wd = exp(-(y * y) / 0.16); return max(c - w - bulge * wd - s, s - (c + w - bulge * 0.35 * wd)); }
@fragment fn fs(i: FO, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let part = i32(clamp(i.e.x, 0.0, 8.0) + 0.5);
  let s = clamp(0.5 - i.lp.z, 0.0, 1.1); let y = clamp(i.lp.y, -0.5, 0.5); let fr = clamp(i.e.y, 0.0, 1.0);
  let aa = max(fwidth(i.lp.z), 0.022);
  let V = normalize(frame.camPos.xyz - i.w); let L = frame.sunDir.xyz;
  var N = normalize(i.n); if (part > 0 && part < 8 && dot(N, V) < 0.0) { N = -N; }
  let oc = vec3f(exp2(F.k.z), 1.0, exp2(F.k.w)); let orange = oc * (F.k.y / luminance(oc)) * (0.95 + 0.1 * i.q.x);
  let white = vec3f(0.36, 0.34, 0.3); let black = vec3f(0.05, 0.04, 0.035);
  var col = mix(orange, orange * vec3f(0.85, 0.7, 0.7), smoothstep(0.0, 0.18, y) * 0.7);
  var trans = 0.1;
  if (part == 8) { col = mix(black, vec3f(0.35, 0.16, 0.04), smoothstep(0.35, 0.45, fr) * (1.0 - smoothstep(0.75, 0.9, fr))); }
  else {
    let yn = clamp(y / 0.18, -2.0, 2.0);
    var bd = min(bar(s, yn, 0.21 + 0.02 * yn * yn, 0.034, 0.0), min(bar(s, yn, 0.49, 0.05, 0.05), bar(s, yn, 0.735, 0.03, 0.0)));
    if (part >= 3) { bd = 1.0; }
    let w = clamp(0.5 - bd / (2.0 * aa), 0.0, 1.0) * 0.85;
    let k = max(clamp(0.5 - (bd - 0.018) / (2.0 * aa), 0.0, 1.0) - w / 0.85, 0.0) * 0.5;
    col = col * (1.0 - w - k) + white * w + black * k;
    if (part >= 1) {
      let pect = part == 4 || part == 5;
      col = mix(col, black, smoothstep(0.75, 1.0, fr) * select(0.5, 0.25, pect));
      trans = 0.6;
    }
  }
  let sun = sunIrradiance(i.w) * mix(0.25, 1.0, i.li.x);
  let amb = ambientIrradiance(i.w, N);
  let nl = dot(N, L);
  let ao = (1.0 - 0.35 * clamp(i.q.z, 0.0, 1.0) * smoothstep(0.15, -0.17, y)) * (0.8 + 0.25 * N.y);
  let H = normalize(V + L);
  let s0 = mix(sunIrradiance(i.w), fishSun(i.w), 0.4);
  var c = col * (s0 * mix(0.6, 1.0, i.li.x) * (clamp((nl + 0.3) / 1.3, 0.0, 1.0) * 0.6 + trans * 0.15) + (s0 * (0.4 - 0.15 * i.li.x) + amb * 1.0) * (0.85 + 0.25 * N.y)) * ao;
  c += sun * pow(max(dot(N, H), 0.0), 30.0) * 0.04;
  c *= F.k.x;
  let rng = distance(frame.camPos.xyz, i.w); let lc = luminance(c);
  c = max(mix(vec3f(lc), c, mix(0.45, 1.0, exp(-max(rng - 5.0, 0.0) / 7.0))), vec3f(0.0));
  return vec4f(applyMedium(c / PI, i.w), 1.0);
}`;

export function prepare(engine) {
  const layout = engine.device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: 3, buffer: { type: 'uniform' } }],
  });
  const a = (l, o, f) => ({ shaderLocation: l, offset: o * 4, format: f });
  return {
    layout,
    pipe: engine.createPipeline({
      label: 'growth.fish',
      wgsl: WGSL(/fn\s+wSunBase\s*\(/.test(engine.sharedWGSL()) ? 'wSunBase(p) * 1.2' : 'sunIrradiance(p)'),
      bindGroupLayouts: [layout],
      cullMode: 'none',
      buffers: [
        {
          arrayStride: 48,
          attributes: [a(0, 0, 'float32x3'), a(1, 3, 'float32x3'), a(2, 6, 'float32x2'), a(3, 8, 'float32x4')],
        },
      ],
    }),
  };
}

export const recover = (a) => 0.7 * Math.exp(-a / 0.45) + 0.3 * Math.exp(-a / 2.0);
const TRAIL = [0, 0.1, 0.2, 0.32, 0.46, 0.62, 0.8, 1.0, 1.25, 1.55, 1.9, 2.3, 2.8].map((a) => [a, recover(a)]);

export function create(engine, P, D, T, gbuf, motion) {
  const list = D.head.fish || [];
  if (!list.length || !D.fverts) return null;
  const dev = engine.device,
    tr = D.ftrack,
    M = D.head.fishKeys;
  const vb = gbuf(dev, D.fverts, 0x20),
    ib = gbuf(dev, D.fidx, 0x10);
  const U = new Float32Array(4 + MAXF * 16),
    ub = dev.createBuffer({ size: U.byteLength, usage: 0x48 });
  const bg = dev.createBindGroup({ layout: P.layout, entries: [{ binding: 0, resource: { buffer: ub } }] });
  const o = new Float32Array(FW);
  const at = (i, t) => {
    const xtr = list[i].xtrT || T,
      tt = t + (list[i].xtrshift || 0),
      x0r = ((((t % T) + T) % T) / T) * M;
    const x = ((((tt % xtr) + xtr) % xtr) / xtr) * M,
      a = Math.min(M - 1, Math.floor(x)),
      b = (a + 1) % M,
      f = x - a;
    const A = (i * M + a) * FW,
      B = (i * M + b) * FW;
    for (let k = 0; k < FW; k++) o[k] = tr[A + k] + (tr[B + k] - tr[A + k]) * f;
    if (b === 0) {
      o[7] = tr[A + 7];
    }
    const F = list[i];
    if (motion && F.ride) {
      const y = (x0r / M) * motion.M,
        m = Math.min(motion.M - 1, Math.floor(y)),
        g = y - m,
        q = ((F.drv * motion.M + m) * 3 + 2) * 4,
        q2 = ((F.drv * motion.M + ((m + 1) % motion.M)) * 3 + 2) * 4;
      for (let k = 0; k < 3; k++)
        o[k] += (motion.data[q + k] + (motion.data[q2 + k] - motion.data[q + k]) * g) * F.ride * (0.4 + 0.6 * o[10]);
    }
    return o;
  };
  let n = 0;
  const api = {
    ne: 0,
    update(t, seen, C, co, maxc, look, eo, maxe) {
      n = 0;
      let nc = 0;
      U[0] = look.fish;
      U[1] = look.fishO;
      U[2] = look.fishU;
      U[3] = look.fishV;
      const live = [];
      list.forEach((f, i) => {
        const d = seen(f.home, 2.5);
        if (d < 0 || n >= MAXF) return;
        const q = at(i, t);
        U.set(
          [
            q[0],
            q[1],
            q[2],
            f.len,
            q[3],
            q[4],
            q[5],
            q[6],
            q[7],
            q[8],
            q[9],
            q[10],
            f.seed,
            q[13],
            ((t / T) * Math.round(T * 5) * 6.2832 + i) % 6.2832,
            q[12],
          ],
          4 + n * 16,
        );
        n++;
        live.push([d, i]);
      });
      live.sort((a, b) => a[0] - b[0]);
      let ne = 0;
      for (const [d, i] of live) {
        if (d > 16) break;
        const f = list[i];
        let load = 0,
          lx = 0,
          ly = 0,
          lz = 0,
          fx = 0,
          fz = 0;
        for (const [age, w] of TRAIL) {
          const q = at(i, t - age);
          if (q[10] < 0.05) continue;
          const k = w * Math.min(1, q[10] * 1.5);
          if (k > load) {
            load = k;
            lx = q[0];
            ly = q[1];
            lz = q[2];
            fx = q[3];
            fz = q[5];
          }
          if (nc >= maxc) continue;
          const h = f.len * 0.4,
            r = f.len * 0.55,
            dr = f.len * 0.8 * Math.min(1, 0.3 + q[11] * 1.5);
          C.set(
            [
              q[0] + q[3] * h,
              q[1] + q[4] * h,
              q[2] + q[5] * h,
              r,
              q[0] - q[3] * h,
              q[1] - q[4] * h,
              q[2] - q[5] * h,
              k,
              q[3] * dr,
              q[4] * dr * 0.5,
              q[5] * dr,
              0,
              ...(f.view || [0, 0, 0]),
              f.len * 0.5,
            ],
            co + nc * 16,
          );
          nc++;
        }
        if (load > 0.02 && ne < maxe) {
          const e = f.len * 0.9,
            m = f.len * 0.15 * load;
          C.set([lx, ly - f.len * 0.3, lz, e, fx * m * 0.5, -m, fz * m * 0.5, 0], eo + ne * 8);
          ne++;
        }
      }
      api.ne = ne;
      if (n) dev.queue.writeBuffer(ub, 0, U);
      return nc;
    },
    draw(pass) {
      if (!n) return;
      pass.setPipeline(P.pipe);
      pass.setBindGroup(2, bg);
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      pass.drawIndexed(D.fidx.length, n);
    },
    dispose() {
      vb.destroy();
      ib.destroy();
      ub.destroy();
    },
  };
  return api;
}
