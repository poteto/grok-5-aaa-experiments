import { SH, RAW, SEEN, flag } from './speed-host.js';

const HDR = 'rgba16float';
const norm = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '');
const knows = (code, ...parts) => {
  if (typeof code !== 'string') return false;
  const c = norm(code);
  return parts.every((p) => c.includes(norm(p)));
};

const QUAD = `@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.5, 1.0); }\n`;

const LENS = `struct L { a: vec4f, b: vec4f, c: vec4f };
@group(0) @binding(0) var<uniform> L0: L;
fn zOf(d: f32) -> f32 { return select(400.0, 0.05 / max(d, 1e-7), d > 0.0); }
fn soft(d: f32) -> bool {
  let z = zOf(d);
  if (L0.b.y > 0.0) { let f = L0.b.x; let dz = max(min(z, 60.0) - f - L0.b.w, 0.0); if (clamp(L0.b.y * dz / max(f + dz, 0.05), 0.0, L0.b.z) >= L0.c.y) { return true; } }
  return min(abs(L0.a.y * (z - L0.a.x) / z), L0.a.z) * L0.c.x >= L0.a.w;
}
`;

const SPLIT =
  QUAD +
  LENS +
  `
@group(0) @binding(1) var ids: texture_2d<u32>;
@group(0) @binding(2) var dep: texture_depth_2d;
struct O { @location(0) id: u32, @location(1) z: f32 };
@fragment fn fs(@builtin(position) fc: vec4f) -> O {
  let c = vec2i(fc.xy); let m = vec2i(textureDimensions(ids)) - 1;
  //
  let b = ((c.x + c.y) & 1) * 3; var id = 0u; var z = 0.0; var every = true;
  for (var k = 0; k < 4; k++) {
    let p = min(c * 2 + vec2i(k & 1, k >> 1), m); let i = textureLoad(ids, p, 0).x; let d = textureLoad(dep, p, 0);
    if (i != 0u && !soft(d)) { every = false; }
    if (k == b) { id = i; z = d; } }
  var o: O; o.id = 0u; o.z = -1.0;
  if (every && id != 0u) { o.id = id; o.z = zOf(z); }
  return o;
}
`;

const SPREAD =
  QUAD +
  `
@group(0) @binding(0) var ids: texture_2d<u32>;
@group(0) @binding(1) var dep: texture_depth_2d;
@group(0) @binding(2) var col: texture_2d<f32>;
@group(0) @binding(3) var lz: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let p = vec2i(fc.xy); let own = p / 2;
  let oz = textureLoad(lz, own, 0).x;
  if (oz < 0.0 || textureLoad(ids, p, 0).x == 0u) { discard; }
  let d = textureLoad(dep, p, 0); let z = select(400.0, 0.05 / max(d, 1e-7), d > 0.0);
  let m = vec2i(textureDimensions(lz)) - 1;
  let mine = textureLoad(col, own, 0);
  if (all((p & vec2i(1)) == vec2i((own.x + own.y) & 1))) { return mine; }
  let s = (p & vec2i(1)) * 2 - 1;
  var acc = vec4f(0); var ws = 0.0;
  for (var k = 0; k < 4; k++) {
    let c = clamp(own + vec2i(k & 1, k >> 1) * s, vec2i(0), m); let q = textureLoad(lz, c, 0).x;
    if (q < 0.0) { continue; }
    let o = vec2f(c * 2 + ((c.x + c.y) & 1) - p); let e = (q - z) / z;
    let w = max(1.0 - dot(o, o) / 6.0, 0.0) * (exp(-e * e * 1500.0) + 0.02);
    acc += textureLoad(col, c, 0) * w; ws += w;
  }
  return select(mine, acc / max(ws, 1e-6), ws > 1e-5);
}
`;

async function compile(d, code, label) {
  const desc = { code, label: 'speed-host-' + label };
  let m;
  if (RAW)
    try {
      m = RAW.call(d, desc);
    } catch (e) {
      m = null;
    }
  m ||= d.createShaderModule(desc);
  const info = await m.getCompilationInfo(),
    err = info.messages.find((x) => x.type === 'error');
  if (err) throw new Error(`${label}: ${err.message}`);
  return m;
}

export function kitchenLens(code) {
  return knows(
    code,
    'var coc = c.a * f.a.x;',
    'if (f.b.z > 0.5) { let z = textureLoad(dep, vec2i(fc.xy), 0); let zl = select(400.0, 0.05 / max(z, 1e-7), z > 0.0); coc = f.b.x * (zl - f.b.y) / zl; }',
    'clamp(coc, -f.a.y, f.a.y)',
  );
}

const on = (r, F) => r && r.q && r.q.on !== false && r.q.enabled !== false && F.off !== r.name;

export function lensFor(out, t, cam, F, w, h, RT) {
  const X = SH.lens;
  if (!X || !cam || !F || F.solo || F.samples > 1 || cam.samples > 1 || F.off === 'dof' || cam.shift) return false;
  if (SH.raw || X.PX.F !== F || F.RT !== RT || F.w !== w || F.h !== h) return false;
  if (X.kitchen && X.kitchen.rec.st.volume !== X.kitchen.f) return false;
  const thr = +flag('setSoftR', 2) || 2;
  out.fill(0);
  out[3] = 1e9;
  out[8] = 1;
  let most = 0;
  const th = Math.tan(cam.fovY / 2);
  let fd = cam.focusDistance || 5,
    per = 0,
    cap = 24,
    ok = X.dof;
  for (const r of X.busy) if (on(r, F) && r.q.shBusy()) ok = false;
  if (F.off === 'comp') ok = false;
  const hap = X.look && X.look.aperture;
  if (ok && X.kitchen) {
    const K = X.kitchen,
      q = K.rec.q;
    if (!on(K.rec, F)) {
      per = (hap / fd / th) * h * 0.5;
    } else {
      let O = K.K.O;
      if (cam.look) O = { ...O, ...cam.look, ...K.K.over, ...K.K.user };
      const st = q.state || {};
      if (
        O.stockFinish ||
        O.livePost === 0 ||
        st.samples > 1 ||
        st.capturing ||
        (X.host && X.host.ext && X.host.ext.accum) ||
        (SH.S && SH.S.opts && SH.S.opts.accum)
      )
        ok = false;
      else {
        const ap = (cam.lens || {}).aperture ?? O.aperture,
          gap = (O.fillGap ?? 1.1) / Math.sqrt(24),
          k = Math.sqrt(1 + gap * gap) * (O.liveDof ?? 1);
        cap = O.liveCoc ?? 24;
        if (cam.focusDistance) per = Math.min((hap / fd / th) * h * 0.5, 24) * (ap / (hap || 0.0028)) * k;
        else {
          fd = Math.hypot(
            cam.target[0] - cam.position[0],
            cam.target[1] - cam.position[1],
            cam.target[2] - cam.position[2],
          );
          per = ((ap * k) / fd / th) * h * 0.5;
        }
      }
    }
  } else if (ok) per = (hap / fd / th) * h * 0.5;
  if (ok && per > 0 && fd > 0 && Number.isFinite(per)) {
    const low = h >= 960 ? Math.min(thr, +flag('setSoftMin', 1.4) || thr) : thr,
      at = Math.min(thr, Math.max(low, per * out[8] * 0.5));
    out[0] = fd;
    out[1] = per;
    out[2] = cap;
    out[3] = at;
    if (Math.min(per * 0.65, cap) * out[8] >= at) most = 1;
  }
  return most > 0;
}

export async function makeSoft(d, format) {
  if (!flag('setSoft')) return null;
  const [mS, mP] = await Promise.all([compile(d, SPLIT, 'soft-split'), compile(d, SPREAD, 'soft-spread')]);
  const quad = (m, label, F) =>
    d.createRenderPipelineAsync({
      label: 'speed-host-' + label,
      layout: 'auto',
      primitive: { topology: 'triangle-list' },
      vertex: { module: m, entryPoint: 'vq' },
      fragment: { module: m, entryPoint: 'fs', targets: F.map((format) => ({ format })) },
    });
  const [pS, pP] = await Promise.all([
    quad(mS, 'soft-split', ['r32uint', 'r32float']),
    quad(mP, 'soft-spread', [format]),
  ]);
  const U = new Float32Array(12),
    ub = d.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const grp = (p, res) =>
    d.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: res.map((resource, binding) => ({ binding, resource })),
    });
  return {
    want(t, cam, F, w, h, RT) {
      if (!flag('setSoft') || w < 64 || h < 64) return false;
      if (!lensFor(U, t, cam, F, w, h, RT)) return false;
      d.queue.writeBuffer(ub, 0, U);
      return true;
    },
    fit(w, h, ids, dep) {
      const lw = Math.ceil(w / 2),
        lh = Math.ceil(h / 2),
        tex = [];
      const mk = (f) => {
        const t = d.createTexture({ size: [lw, lh], format: f, usage: 20 });
        tex.push(t);
        return t.createView();
      };
      const lo = mk('r32uint'),
        lz = mk('r32float'),
        col = mk(format);
      const att = (view, v) => ({ view, loadOp: 'clear', clearValue: [v, 0, 0, 0], storeOp: 'store' });
      return {
        lw,
        lh,
        tex,
        lo,
        col,
        ca: [att(lo, 0), att(lz, -1)],
        gS: grp(pS, [{ buffer: ub }, ids, dep]),
        gP: grp(pP, [ids, dep, col, lz]),
      };
    },
    split(e, T) {
      const p = e.beginRenderPass({ colorAttachments: T.ca });
      p.setPipeline(pS);
      p.setBindGroup(0, T.gS);
      p.draw(3);
      p.end();
    },
    spread(p, T) {
      p.setPipeline(pP);
      p.setBindGroup(0, T.gP);
      p.draw(3);
    },
  };
}

export function findLens(C, dofKnown) {
  SH.lens = null;
  const { PX, look } = C;
  if (!flag('setSoft') || !C.begun || !PX || !Array.isArray(PX.passes) || !look || !('F' in PX)) return;
  const comp = C.comp && SEEN.get(C.comp);
  const X = {
    PX,
    look,
    dof:
      !!dofKnown &&
      knows(
        comp,
        'let zl = t * dot(d, fr.f.xyz); let fd = fr.u.w;',
        'let coc = fr.k2.z * (zl - fd) / zl / fd / fr.f.w * fr.res.y * 0.5;',
        'return vec4f(c, clamp(coc, -24.0, 24.0));',
      ),
    kitchen: null,
    host: null,
    busy: [],
  };
  const set = PX.passes.find((r) => r.name === 'stall2');
  if (!set) return;
  const K = SH.S && SH.S.kitchen;
  for (const r of PX.passes) {
    const q = r.q;
    if (!q || r === set) continue;
    if (r.name === 'kitchen' && K && K.O && q.shLens) {
      if (kitchenLens(SEEN.get(q.shLens.mod))) {
        X.kitchen = { rec: r, K, f: r.st.volume };
        X.host = q.shLens.host;
      } else X.dof = false;
    } else if (r.name === 'kitchen') X.dof = false;
    else if (typeof q.shBusy === 'function') X.busy.push(r);
  }
  SH.lens = X;
  return { dof: X.dof ? 1 : 0, kitchen: X.kitchen ? 1 : 0 };
}
