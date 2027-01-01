const KEEP = 8;
const PERIOD = 16;
const PARALLAX = 0.03;
const BIG = 160;
const WARM = 3;
const GRACE = 3;
const SLIDE = 0.15;
const TURN = 0.004;
const ZOOM = 0.004;

export const sprayVisOn = (r) => !!(r?.opts?.tune?.spd_sprayvis ?? 1);

const FRUSTUM =
  'for (var k = 0; k < 5; k++) { if (dot(U.planes[k].xyz, sp.sph.xyz) + U.planes[k].w < -r) { return; } }';
const FNS = /* wgsl */ `
const SPD_OUT: u32 = 0x7fffffffu;
fn spdOut(i: u32) { if (U.act.x > 0.0) { list[U.cap.w + i] = vec2u(SPD_OUT, 0u); } }
fn spdKeeps(i: u32, sp: Spray, r: f32, edge: f32) -> bool {
  if (U.act.x <= 0.0) { return true; }
  let now = u32(U.act.x); let at = U.cap.w + i; let st = list[at]; var s = st.x;
  let e = min(edge, r) / max(r, 1e-3);
  if (U.act.y < 0.0) { list[at] = vec2u(select(s, 0u, s == SPD_OUT), bitcast<u32>(e)); return true; }
  let keep = u32(U.act.y);
  if (s == SPD_OUT) { s = now - keep + ${GRACE}u; }
  var draw = now - min(s, now) <= keep;
  if (!draw && (e > bitcast<f32>(st.y) + ${SLIDE.toFixed(2)} || (U.act.z < 0.0 && edge < r))) { draw = true; }
  if (!draw) {
    let dist = max(length(sp.sph.xyz - U.cam.xyz) - sp.sph.w, 0.05);
    let P = u32(clamp(U.act.w / max(U.t.w / dist, 1e-6), 1.0, abs(U.act.z)));
    draw = sp.sph.w * U.cam.w / dist > ${BIG}.0 || (cHash(i) + now) % P == 0u;
  }
  if (draw) { list[at] = vec2u(s, bitcast<u32>(e)); } else if (e < bitcast<f32>(st.y)) { list[at].y = bitcast<u32>(e); }
  return draw;
}
`;

export function sprayVisCull(src) {
  const head = '@compute @workgroup_size(64) fn main(';
  if (!src.includes(FRUSTUM) || !src.includes(head)) return src;
  return src
    .replace(head, () => FNS + head)
    .replace(
      FRUSTUM,
      () =>
        'var spdEdge = 1e9;\n  for (var k = 0; k < 5; k++) { let sd = dot(U.planes[k].xyz, sp.sph.xyz) + U.planes[k].w; if (sd < -r) { spdOut(i); return; } if (k < 4) { spdEdge = min(spdEdge, sd); } }\n  if (!spdKeeps(i, sp, r, spdEdge)) { return; }',
    );
}

const MARK = /* wgsl */ `
struct Leaf { a: vec4u, b: vec4u };
@group(0) @binding(0) var vis: texture_2d<u32>;
@group(0) @binding(1) var<storage, read> leaves: array<Leaf>;
@group(0) @binding(2) var<storage, read_write> seen: array<vec2u>;
@group(0) @binding(3) var<uniform> M: vec4u;
@compute @workgroup_size(8, 8) fn mark(@builtin(global_invocation_id) g: vec3u) {
  let dim = vec2i(textureDimensions(vis)); let q = vec2i(g.xy) * 2;
  if (any(q >= dim)) { return; }
  let hi = dim - 1;
  let ids = vec4u(textureLoad(vis, q, 0).x, textureLoad(vis, min(q + vec2i(1, 0), hi), 0).x,
    textureLoad(vis, min(q + vec2i(0, 1), hi), 0).x, textureLoad(vis, min(q + vec2i(1, 1), hi), 0).x);
  var last = 0u;
  for (var k = 0; k < 4; k++) {
    let id = ids[k] & 0x7fffffffu;
    if (id == 0u || id == last) { continue; }
    last = id;
    let s = leaves[id - 1u].b.y & 0xffffffu;
    if (seen[s].x != M.x) { seen[s].x = M.x; }
  }
}`;

export function sprayVis(C, cull) {
  if (!C.K || !C.list || !C.off || !C.cap || !sprayVisOn(C.r) || !cull.includes('spdKeeps')) return null;
  try {
    return new SprayVis(C);
  } catch (e) {
    console.warn('spray visibility cache off:', e);
    return null;
  }
}

class SprayVis {
  constructor(C) {
    const d = (this.d = C.d),
      t = C.r.opts?.tune || {},
      BU = GPUBufferUsage;
    this.C = C;
    this.base = (C.off[2] + C.cap[2] + 31) & ~31;
    this.n = Math.max(1, C.K.ns);
    this.cfg = { keep: KEEP, period: PERIOD, par: PARALLAX };
    this.now = 1000;
    this.fresh = true;
    this.trail = new Float32Array(48);
    this.look = new Float32Array(64);
    this.mu = new Uint32Array(4);
    this.live = false;
    this.last = -10;
    this.ub = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.bgs = new Map();
    const C4 = GPUShaderStage.COMPUTE;
    this.L = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: C4, texture: { sampleType: 'uint' } },
        { binding: 1, visibility: C4, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: C4, buffer: { type: 'storage' } },
        { binding: 3, visibility: C4, buffer: {} },
      ],
    });
    this.pipe = null;
    this.ready = d
      .createComputePipelineAsync({
        label: 'spd-sprayvis',
        layout: d.createPipelineLayout({ bindGroupLayouts: [this.L] }),
        compute: { module: d.createShaderModule({ code: MARK, label: 'spd-sprayvis' }), entryPoint: 'mark' },
      })
      .then(
        (p) => {
          this.pipe = p;
        },
        (e) => console.warn('spray visibility cache off:', e?.message || e),
      );
    const list = d.createBuffer({ size: (this.base + this.n) * 8, usage: BU.STORAGE | BU.COPY_DST });
    C.list.destroy();
    C.list = list;
  }
  begin(enc, r, f, u) {
    this.live = false;
    f[31] = 0;
    f[44] = f[45] = f[46] = f[47] = 0;
    u[43] = this.base;
    const T = r.temporal;
    if (!this.pipe || !T || r._gsMain === false || r.opts?.jitter === false) return;
    if (r.frameIndex - this.last > 1) this.fresh = true;
    this.last = r.frameIndex;
    const F = r.frameData,
      tr = this.trail;
    if (T.reset || this.fresh) {
      this.fresh = false;
      this.now = 1000;
      for (let k = 0; k < 16; k++) {
        tr.set(F.subarray(136, 139), k * 3);
        this.look.set([F[140], F[141], F[142], F[21]], k * 4);
      }
      enc.clearBuffer(this.C.list, this.base * 8, this.n * 8);
    }
    const now = ++this.now,
      o = ((now - 4) & 15) * 3;
    f[31] = Math.hypot(F[136] - tr[o], F[137] - tr[o + 1], F[138] - tr[o + 2]);
    const L = this.look,
      l = ((now - 4) & 15) * 4,
      w = (now & 15) * 4;
    const turn = Math.hypot(F[140] - L[l], F[141] - L[l + 1], F[142] - L[l + 2]),
      zoom = Math.abs(F[21] / (L[l + 3] || F[21] || 1) - 1);
    tr.set(F.subarray(136, 139), (now & 15) * 3);
    L[w] = F[140];
    L[w + 1] = F[141];
    L[w + 2] = F[142];
    L[w + 3] = F[21];
    const c = this.cfg;
    f[44] = now;
    f[45] = now - 1000 > WARM ? Math.max(4, c.keep) : -1;
    f[46] = Math.max(1, Math.round(c.period / (1 + zoom / ZOOM))) * (turn > TURN || zoom > ZOOM ? -1 : 1);
    f[47] = c.par;
    this.mu[0] = now;
    this.d.queue.writeBuffer(this.ub, 0, this.mu);
    this.live = true;
  }
  mark(enc, r, view) {
    if (!this.live) return;
    this.live = false;
    let bg = this.bgs.get(view);
    if (!bg)
      this.bgs.set(
        view,
        (bg = this.d.createBindGroup({
          layout: this.L,
          entries: [
            { binding: 0, resource: view },
            { binding: 1, resource: { buffer: this.C.leaves } },
            { binding: 2, resource: { buffer: this.C.list, offset: this.base * 8, size: this.n * 8 } },
            { binding: 3, resource: { buffer: this.ub } },
          ],
        })),
      );
    const p = enc.beginComputePass();
    p.setPipeline(this.pipe);
    p.setBindGroup(0, bg);
    p.dispatchWorkgroups(Math.ceil(r.w / 16), Math.ceil(r.h / 16));
    p.end();
  }
}
