const OFFS = ['speedSurfaceOrder'];
const isOff = (ctx) =>
  OFFS.some(
    (k) =>
      ctx?.engine?.off?.has(k) ||
      String(ctx?.options?.off || '')
        .split(',')
        .includes(k),
  );

const code = (rec, key, comp, ns, cap) => /* wgsl */ `
@group(0) @binding(0) var<storage, read> src: array<vec4f>;
@group(0) @binding(1) var<storage, read> args: array<u32>;
@group(0) @binding(2) var<storage, read_write> slot: array<u32>;
@group(0) @binding(3) var<storage, read_write> bits: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> list: array<u32>;
@group(0) @binding(5) var<storage, read_write> dst: array<vec4f>;
const REC = ${rec}u; const NS = ${ns}u; const CAP = ${cap}u; const WORDS = ${Math.ceil(ns / 32)}u;
fn count() -> u32 { return min(args[5], CAP); }

@compute @workgroup_size(64) fn mark(@builtin(global_invocation_id) g: vec3u) {
  let j = g.x; if (j >= count()) { return; }
  let i = min(u32(src[j * REC + ${key}u].${comp}), NS - 1u);
  slot[i] = j; atomicOr(&bits[i >> 5u], 1u << (i & 31u));
}

var<workgroup> sums: array<u32, 256>;
@compute @workgroup_size(256) fn scan(@builtin(local_invocation_index) li: u32) {
  let per = (WORDS + 255u) / 256u;
  let w0 = min(li * per, WORDS); let w1 = min(w0 + per, WORDS);
  var n = 0u;
  for (var w = w0; w < w1; w++) { n += countOneBits(atomicLoad(&bits[w])); }
  sums[li] = n; workgroupBarrier();
  for (var d = 1u; d < 256u; d <<= 1u) {
    var a = 0u; if (li >= d) { a = sums[li - d]; }
    workgroupBarrier(); sums[li] += a; workgroupBarrier();
  }
  var o = sums[li] - n;
  if (n > 0u) {
    for (var w = w0; w < w1; w++) {
      var b = atomicLoad(&bits[w]); if (b == 0u) { continue; }
      atomicStore(&bits[w], 0u);
      while (b != 0u) { list[o] = slot[w * 32u + firstTrailingBit(b)]; b &= b - 1u; o++; }
    }
  }
}

@compute @workgroup_size(64) fn gather(@builtin(global_invocation_id) g: vec3u) {
  let k = g.x; let j = k / REC; if (j >= count()) { return; }
  dst[k] = src[list[j] * REC + k % REC];
}`;

async function setup(sh, made, spec) {
  const m = sh.m,
    dev = m.dev,
    B = GPUBufferUsage,
    ns = sh.S?.ns,
    cap = sh.cap;
  const S = made.get(sh.gS),
    R = made.get(sh.gR);
  if (!S || !R || !sh.pS || !ns || !cap || ns > 1e6) throw new Error('sheet passes not found');
  const ai = S.list.indexOf(sh.args);
  if (ai < 1) throw new Error('counter not found');
  const out = S.list[ai - 1];
  if (!(out instanceof GPUBuffer) || !R.list.includes(out) || out.size < cap * spec.rec * 16)
    throw new Error('record buffer not found');
  const users = [...made].filter(([g, q]) => g !== sh.gS && q.list.includes(out));
  const buf = (n) => m.buf(n, B.STORAGE);
  const dst = buf(out.size),
    slot = buf(ns * 4),
    bits = buf(Math.ceil(ns / 32) * 4),
    list = buf(cap * 4);
  const lay = dev.createBindGroupLayout({
    entries: [0, 1, 2, 3, 4, 5].map((binding) => ({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: { type: binding < 2 ? 'read-only-storage' : 'storage' },
    })),
  });
  const layout = dev.createPipelineLayout({ bindGroupLayouts: [lay] });
  const module = dev.createShaderModule({ label: 'lsSheetOrder', code: code(spec.rec, spec.key, spec.comp, ns, cap) });
  const [pm, ps, pg] = await Promise.all(
    ['mark', 'scan', 'gather'].map((entryPoint) =>
      dev.createComputePipelineAsync({ label: 'lsSheetOrder_' + entryPoint, layout, compute: { module, entryPoint } }),
    ),
  );
  const grp = dev.createBindGroup({
    layout: lay,
    entries: [out, sh.args, slot, bits, list, dst].map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  const swap = new Map(
    users.map(([g, q]) => [
      g,
      m.group(
        q.lay,
        q.list.map((r) => (r === out ? dst : r)),
        ...q.rest,
      ),
    ]),
  );
  const keys = Object.keys(sh).filter((k) => swap.has(sh[k]));
  if (!keys.length) throw new Error('no reader of the records');
  const pairs = keys.map((k) => [k, sh[k], swap.get(sh[k])]);
  return {
    on: true,
    dst,
    out,
    pairs,
    run(cp) {
      cp.setBindGroup(0, grp);
      cp.setPipeline(pm);
      cp.dispatchWorkgroups(Math.ceil(cap / 64));
      cp.setPipeline(ps);
      cp.dispatchWorkgroups(1);
      cp.setPipeline(pg);
      cp.dispatchWorkgroups(Math.ceil((cap * spec.rec) / 64));
    },
  };
}

const FOLDER = (() => {
  try {
    const m = decodeURIComponent(new URL(import.meta.url).pathname).match(/\/src\/modules\/(.+)\/surface\/[^/]*$/);
    return m ? m[1] : '';
  } catch {
    return '';
  }
})();
const seen = (globalThis.__liqOrderSeen ||= new WeakMap());
function note(ctx, sh, why) {
  const eng = ctx?.engine;
  if (!eng) return;
  let t = seen.get(eng);
  if (!t) seen.set(eng, (t = new Map()));
  t.set(FOLDER, { sh, why });
  globalThis.speedChecks = {
    ...globalThis.speedChecks,
    order: (engine, e) => {
      const T = seen.get(engine) || new Map(),
        k = e?.liquid;
      const r =
        T.get(k) ??
        [...T].find(([f]) => k && (f.endsWith('/' + k) || String(k).endsWith('/' + f)))?.[1] ??
        (k == null && T.size === 1 ? [...T.values()][0] : null);
      if (!r) return { active: false, note: 'not loaded' };
      const X = r.sh.liqOrder;
      return X?.on
        ? { active: true, note: `sheet records drawn in track order (${r.sh.S.ns} tracks)` }
        : { active: false, note: r.why || 'off' };
    },
  };
}

export function install(Cls, spec) {
  const P = Cls?.prototype;
  if (!P?.init || !P.draw || P.__liqOrder) return;
  P.__liqOrder = true;
  const init = P.init,
    draw = P.draw;
  P.init = async function (...a) {
    const m = this.m;
    if (!m?.group || !m.buf || isOff(m.ctx)) {
      const r = await init.apply(this, a);
      note(m?.ctx, this, isOff(m?.ctx) ? 'switched off' : 'surface not recognised');
      return r;
    }
    const made = new Map(),
      g = m.group,
      own = Object.hasOwn(m, 'group');
    m.group = (lay, list, ...rest) => {
      const o = g.call(m, lay, list, ...rest);
      made.set(o, { lay, list: [...list], rest });
      return o;
    };
    let r;
    try {
      r = await init.apply(this, a);
    } finally {
      if (own) m.group = g;
      else delete m.group;
    }
    try {
      this.liqOrder = await setup(this, made, spec);
      note(m.ctx, this);
    } catch (e) {
      note(m.ctx, this, 'skipped: ' + (e?.message || e));
      console.warn('[speedSurfaceOrder] skipped:', e?.message || e);
    }
    return r;
  };
  P.draw = function (enc, ...a) {
    const X = this.liqOrder;
    if (!X?.on) return draw.call(this, enc, ...a);
    const begin = enc.beginComputePass,
      own = Object.hasOwn(enc, 'beginComputePass'),
      pS = this.pS;
    let ran = false;
    const self = this;
    enc.beginComputePass = function (d) {
      const cp = begin.call(enc, d);
      let cur = null;
      const sp = cp.setPipeline,
        dw = cp.dispatchWorkgroups;
      cp.setPipeline = function (p) {
        cur = p;
        return sp.call(cp, p);
      };
      cp.dispatchWorkgroups = function (...n) {
        dw.apply(cp, n);
        if (cur === pS && !ran) {
          ran = true;
          X.run(cp);
          for (const [k, , s] of X.pairs) self[k] = s;
        }
      };
      return cp;
    };
    try {
      return draw.call(this, enc, ...a);
    } finally {
      if (own) enc.beginComputePass = begin;
      else delete enc.beginComputePass;
      for (const [k, o] of X.pairs) this[k] = o;
    }
  };
}
