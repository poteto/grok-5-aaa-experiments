export async function shader(d, code, label) {
  const m = d.createShaderModule({ code, label });
  const info = await m.getCompilationInfo();
  const e = info.messages.filter((x) => x.type === 'error');
  if (e.length)
    throw new Error(
      label +
        ': ' +
        e
          .slice(0, 6)
          .map((x) => `${x.lineNum}: ${x.message} | ${code.split('\n')[x.lineNum - 1]}`)
          .join('\n'),
    );
  return m;
}
export const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
export const OVER = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { srcFactor: 'zero', dstFactor: 'one' },
};
export async function rpipe(d, code, label, targets) {
  const m = await shader(d, code, label);
  return d.createRenderPipelineAsync({
    label,
    layout: 'auto',
    vertex: { module: m, entryPoint: 'vs' },
    fragment: { module: m, entryPoint: 'fs', targets: targets.map((t) => (typeof t === 'string' ? { format: t } : t)) },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
  });
}
export async function cpipe(d, code, label) {
  const m = await shader(d, code, label);
  return d.createComputePipelineAsync({ label, layout: 'auto', compute: { module: m, entryPoint: 'main' } });
}
export function sbuf(d, a) {
  const n = Math.max(16, Math.ceil((typeof a === 'number' ? a : a.byteLength) / 16) * 16);
  const b = d.createBuffer({
    size: n,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  if (typeof a !== 'number' && a.byteLength)
    d.queue.writeBuffer(b, 0, a.buffer, a.byteOffset, Math.floor(a.byteLength / 4) * 4);
  return b;
}
export function group(d, p, res) {
  const entries = [];
  res.forEach((r, i) => {
    if (r == null) return;
    entries.push({ binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r });
  });
  return d.createBindGroup({ layout: p.getBindGroupLayout(0), entries });
}
export function target(d, w, h, format = 'rgba16float') {
  w = Math.max(1, Math.ceil(w));
  h = Math.max(1, Math.ceil(h));
  const t = d.createTexture({
    size: [w, h],
    format,
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
  });
  return { t, v: t.createView(), w, h };
}
export function tex3(d, n, format, data, bpp = 4) {
  const t = d.createTexture({
    size: n,
    dimension: '3d',
    format,
    usage: GPUTextureUsage.TEXTURE_BINDING | (data ? GPUTextureUsage.COPY_DST : GPUTextureUsage.STORAGE_BINDING),
  });
  if (data) d.queue.writeTexture({ texture: t }, data, { bytesPerRow: n[0] * bpp, rowsPerImage: n[1] }, n);
  return { t, v: t.createView(), n };
}
export function toHalf(a) {
  const f = new Float32Array(1),
    i = new Uint32Array(f.buffer),
    o = new Uint16Array(a.length);
  for (let k = 0; k < a.length; k++) {
    f[0] = Math.min(Math.max(a[k], -60000), 60000);
    const x = i[0],
      e = ((x >> 23) & 255) - 112;
    o[k] = e <= 0 ? 0 : ((x >> 16) & 0x8000) | (e << 10) | ((x >> 13) & 1023);
  }
  return o;
}
export const rng = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const c5 = (v) => (+v).toFixed(5);
export const v3 = (a) => `vec3f(${a.map(c5).join(',')})`;
export const pass = (e, views, load = 'clear') =>
  e.beginRenderPass({
    colorAttachments: []
      .concat(views)
      .map((view) => ({ view, loadOp: load, storeOp: 'store', clearValue: [0, 0, 0, 0] })),
  });
export function full(e, p, g, view, load = 'clear') {
  const ps = pass(e, view, load);
  ps.setPipeline(p);
  ps.setBindGroup(0, g);
  ps.draw(3);
  ps.end();
}
export function dispatch(e, p, g, n) {
  const cp = e.beginComputePass();
  cp.setPipeline(p);
  cp.setBindGroup(0, g);
  cp.dispatchWorkgroups(...n.map((v) => Math.ceil(v / 4)));
  cp.end();
}

export function knobTable(defs) {
  const keys = Object.keys(defs);
  if (keys.length > 384) throw new Error('too many knobs');
  return {
    keys,
    defs,
    sub: (s) =>
      s.replace(/\$([A-Za-z]\w*)/g, (m, k) => {
        const i = keys.indexOf(k);
        if (i < 0) throw new Error('knob ' + k);
        return `F.${i < 128 ? 'K' : i < 256 ? 'K2' : 'K3'}[${(i & 127) >> 2}].${'xyzw'[i & 3]}`;
      }),
    fill: (o, out) => {
      keys.forEach((k, i) => (out[i] = o[k] ?? defs[k]));
      return out;
    },
  };
}

export const VS = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0, 1); }`;
export const FRAME = /* wgsl */ `
struct Fr { vp: mat4x4f, eye: vec4f, f: vec4f, r: vec4f, u: vec4f, res: vec4f, sh: vec4f, cen: vec4f, m0: vec4f, m1: vec4f, m2: vec4f, amb: vec4f, kp: vec4f, ki: vec4f, spare: array<vec4f, 16>, g: vec4f, K: array<vec4f, 32>, P: array<vec4f, 12>, L: array<vec4f, 8>, x: array<vec4f, 8>, K2: array<vec4f, 32>, K3: array<vec4f, 32> };
@group(0) @binding(0) var<uniform> F: Fr;
const PI = 3.14159265;
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn rayAt(px: vec2f) -> vec3f { let nd = vec2f(px.x / F.res.x * 2.0 - 1.0, 1.0 - px.y / F.res.y * 2.0) - F.sh.xy; return F.f.xyz + F.r.xyz * nd.x * F.f.w * F.r.w + F.u.xyz * nd.y * F.f.w; }
fn linZ(z: f32) -> f32 { return select(1e4, 0.05 / max(z, 1e-8), z > 0.0); }
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
fn hg(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-3), 1.5)); }
fn lampE(i: i32, p: vec3f) -> vec3f { let A = F.P[i * 3]; let I = F.P[i * 3 + 1]; let D = F.P[i * 3 + 2]; let dv = p - A.xyz; let d2 = max(dot(dv, dv), 1e-4);
  var k = 1.0 / (d2 + A.w * A.w + 0.04);
  if (D.w > -1.5) { k *= smoothstep(D.w, mix(D.w, 1.0, 0.5), dot(dv, D.xyz) / sqrt(d2)); }
  if (I.w > 0.0) { let q = d2 / (I.w * I.w); k /= 1.0 + q * q; }
  return I.rgb * k; }
fn hs(n: f32) -> f32 { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
fn vn(x: f32, s: f32) -> f32 { let i = floor(x); let f = x - i; let u = f * f * (3.0 - 2.0 * f); return mix(hs(i + s * 17.0), hs(i + 1.0 + s * 17.0), u); }
`;

export function makeFrame(d, fire, S) {
  const SLOTS = 16,
    SZ = 2560,
    KAT = 136,
    PAT = 264,
    LAT = 312,
    XAT = 344;
  const buf = d.createBuffer({ size: SLOTS * SZ, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const U = new Float32Array(SZ / 4);
  let slot = 0;
  const res = Array.from({ length: SLOTS }, (_, i) => ({ buffer: buf, offset: i * SZ, size: SZ }));
  return {
    U,
    buf,
    K: new Float32Array(384),
    X: U.subarray(XAT, XAT + 32),
    fill(F, lamps, G) {
      slot = (slot + 1) % SLOTS;
      const t = F.t || 0,
        m = F.vp;
      const fp = [0, 1, 2].map((k) => F.eye[k] + F.f[k] * 2),
        cw0 = m[3] * fp[0] + m[7] * fp[1] + m[11] * fp[2] + m[15];
      const shx = (m[0] * fp[0] + m[4] * fp[1] + m[8] * fp[2] + m[12]) / cw0,
        shy = (m[1] * fp[0] + m[5] * fp[1] + m[9] * fp[2] + m[13]) / cw0;
      let ex = 1;
      try {
        const e = S.lightRig && S.lightRig.on !== false && S.lightRig.exposure ? S.lightRig.exposure(t) : 1;
        if (e > 0.05 && e < 20) ex = e;
      } catch (e) {}
      U.fill(0, 0, KAT);
      U.set(m, 0);
      const amb = F.ambient || [0.03, 0.03, 0.03],
        key = F.key && F.key.pos ? F.key : { pos: [0, 3, 0], I: [0, 0, 0] };
      U.set(
        [
          ...F.eye,
          t,
          ...F.f,
          F.tanHalf,
          ...F.r,
          F.aspect || F.w / F.h,
          ...F.u,
          F.gain ?? 1,
          F.w,
          F.h,
          F.sample || 0,
          F.samples || 1,
          shx,
          shy,
          ex,
          0,
          ...fire.centroid(t),
          fire.power(t),
          ...fire.wok(t),
          amb[0],
          amb[1],
          amb[2],
          0,
          ...key.pos,
          1,
          ...key.I,
          0,
        ],
        16,
      );
      U.set(G, 132);
      lamps.forEach((l, k) =>
        U.set(
          [
            ...l.pos,
            l.r || 0.1,
            ...l.I,
            l.reach || 0,
            ...(l.dir || [0, -1, 0]),
            l.cone && l.dir ? Math.cos(l.cone) : -2,
          ],
          PAT + k * 12,
        ),
      );
      U.fill(0, LAT, LAT + 32);
      fire
        .lights(t)
        .slice(1, 5)
        .forEach((l, k) => U.set([...l.pos, l.r, ...l.I, 0], LAT + k * 8));
      return this;
    },
    send() {
      U.set(this.K.subarray(0, 128), KAT);
      U.set(this.K.subarray(128), 376);
      d.queue.writeBuffer(buf, slot * SZ, U);
      return res[slot];
    },
  };
}
export function lampsOf(S, M) {
  let L = [];
  try {
    L = (S.lightRig && S.lightRig.lights ? S.lightRig.lights(0.5) : S.practicals && S.practicals.lights) || [];
  } catch (e) {}
  const p = [M.burner.x, M.burner.top + 0.4, M.burner.z];
  const out = L.filter((l) => l && l.pos && l.I && !l.fire && l.kind !== 'fire')
    .map((l) => {
      const dv = [0, 1, 2].map((k) => p[k] - l.pos[k]),
        d2 = dv[0] ** 2 + dv[1] ** 2 + dv[2] ** 2;
      let k = 1 / (d2 + 0.05);
      if (l.dir && l.cone) {
        const c = (dv[0] * l.dir[0] + dv[1] * l.dir[1] + dv[2] * l.dir[2]) / Math.sqrt(d2),
          co = Math.cos(l.cone);
        k *= sstep(co, co + (1 - co) * 0.5, c);
      }
      if (l.reach > 0) {
        const q = d2 / (l.reach * l.reach);
        k /= 1 + q * q;
      }
      return {
        pos: [...l.pos],
        I: [...l.I],
        dir: l.dir,
        cone: l.cone,
        r: l.r,
        reach: l.reach,
        w: k * (0.3 * l.I[0] + 0.6 * l.I[1] + 0.1 * l.I[2]),
      };
    })
    .filter((l) => l.w > 1e-3)
    .sort((a, b) => b.w - a.w)
    .slice(0, 4);
  const E = out.reduce((s, l) => s + l.w, 0) || 1,
    g = (4 * Math.pow(E / 4, 0.3)) / E;
  return out.map((l) => ({ ...l, I: l.I.map((v) => v * g) }));
}
export function drawBase(base, draw0, e, F, hide) {
  if (!hide) return draw0(e, F);
  const keep = {};
  for (const k in hide) {
    keep[k] = base.look[k];
    base.look[k] = hide[k];
  }
  try {
    draw0(e, F);
  } finally {
    for (const k in hide) {
      if (keep[k] === undefined) delete base.look[k];
      else base.look[k] = keep[k];
    }
  }
}
