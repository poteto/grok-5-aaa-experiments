const OFF = 'speedSeam2';
const msg = (e) => String(e?.message || e).slice(0, 160);

const EXIT_OFF = 'speedSeam2Exit';
const XR = (globalThis.__speedSeam2Exit ||= { done: [], failed: [], orig: new WeakMap(), E: null, on: false });
const xclean = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '');
const XDERIV =
  /\b(dpdx\w*|dpdy\w*|fwidth\w*|textureSample|textureSampleBias|textureSampleCompare|textureStore|subgroup\w*|quad(?:Swap\w*|Broadcast))\s*\(|read_write|\batomic/;
function xclose(s, i, o = '{', c = '}') {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === o) d++;
    else if (s[k] === c && --d === 0) return k;
  }
  return -1;
}
function xfn(code, name, stage) {
  const m = new RegExp(`@${stage}\\s+fn\\s+${name}\\s*\\(`).exec(code);
  if (!m) return null;
  const p0 = m.index + m[0].length - 1,
    p1 = xclose(code, p0, '(', ')');
  if (p1 < 0) return null;
  const a = code.indexOf('{', p1);
  if (a < 0) return null;
  const b = xclose(code, a);
  if (b < 0) return null;
  return { at: m.index, args: code.slice(p0 + 1, p1), ret: code.slice(p1 + 1, a), a, b, body: code.slice(a + 1, b) };
}
const XSRC = new Set(['zero', 'one', 'src', 'one-minus-src', 'src-alpha', 'one-minus-src-alpha']);
const XDST = new Set(['one', 'one-minus-src', 'one-minus-src-alpha']);
const xkeep = (c) =>
  !!c && (c.operation || 'add') === 'add' && XSRC.has(c.srcFactor || 'one') && XDST.has(c.dstFactor || 'zero');
function xnoop(d) {
  const f = d?.fragment,
    v = d?.vertex;
  if (!f?.targets || !v || !d.layout || typeof d.layout !== 'object' || d.multisample) return false;
  if (v.buffers && [...v.buffers].some(Boolean)) return false;
  const z = d.depthStencil;
  if (z && (z.depthWriteEnabled !== false || /stencil/.test(z.format || '') || z.stencilFront || z.stencilBack))
    return false;
  let any = false;
  for (const t of f.targets) {
    if (!t || t.writeMask === 0) continue;
    if (!t.blend || !xkeep(t.blend.color) || !xkeep(t.blend.alpha)) return false;
    any = true;
  }
  return any;
}
const xentry = (code, st, stage) =>
  st.entryPoint ||
  ((code.match(new RegExp(`@${stage}\\s+fn\\s+(\\w+)`, 'g')) || []).length === 1 &&
    code.match(new RegExp(`@${stage}\\s+fn\\s+(\\w+)`))[1]);

function xfull(code, st) {
  const e = xentry(code, st, 'vertex'),
    f = e && xfn(code, e, 'vertex');
  if (!f) return false;
  const m = /^\s*@builtin\(\s*vertex_index\s*\)\s*(\w+)\s*:\s*u32\s*,?\s*$/.exec(f.args);
  if (!m) return false;
  const b = f.body.replace(/\s+/g, '');
  return b.length < 400 && b.includes(`(${m[1]}<<1u)&2u`) && b.includes(`${m[1]}&2u`);
}
export function zeroExit(src, entry) {
  if (typeof src !== 'string' || !src.includes('discard') || /\b(sx_body|sm_body|zx_none)\b/.test(src)) return null;
  const code = xclean(src);
  if (XDERIV.test(code)) return null;
  const e = entry || xentry(code, {}, 'fragment');
  if (!e) return null;
  const f = xfn(code, e, 'fragment');
  if (!f) return null;
  const rest = code.slice(0, f.a) + code.slice(f.b + 1);
  if (!/\bdiscard\s*;/.test(f.body) || /\bdiscard\b/.test(rest)) return null;
  if (/\bdiscard\b/.test(f.body.replace(/\bdiscard\s*;\s*(?=\})/g, ''))) return null;
  const r = /^\s*->\s*(?:@location\(\s*\d+u?\s*\)\s*)?(\w+(?:<\s*f32\s*>)?)\s*$/.exec(f.ret);
  if (!r) return null;
  const type = r[1].replace(/\s+/g, '');
  if (!/^(vec[234]f|vec[234]<f32>|f32)$/.test(type)) {
    const s = new RegExp(`struct\\s+${type}\\s*\\{([^}]*)\\}`).exec(code);
    if (!s || /@builtin/.test(s[1]) || !/@location/.test(s[1])) return null;
  }
  return (
    code.slice(0, f.at) +
    `fn zx_none() -> ${type} { var z: ${type}; return z; }\n` +
    code.slice(f.at, f.a + 1) +
    f.body.replace(/\bdiscard\s*;/g, 'return zx_none();') +
    code.slice(f.b)
  );
}
function xfast(dev, d) {
  const label = String(d.label || d.fragment?.module?.label || '');
  if (/^lb|^seam(Back|Surface)/.test(label) || !xnoop(d)) return null;
  const fm = d.fragment.module,
    vm = d.vertex.module,
    src = fm?.__src,
    vs = vm?.__src;
  if (typeof src !== 'string' || typeof vs !== 'string' || !src.includes('discard')) return null;
  if (!xfull(xclean(vs), d.vertex)) return null;
  const code = zeroExit(src, d.fragment.entryPoint);
  if (!code) return null;
  const mod = dev.createShaderModule({ code, label: fm.label || label });
  return {
    ...d,
    vertex: vm === fm ? { ...d.vertex, module: mod } : d.vertex,
    fragment: { ...d.fragment, module: mod },
  };
}
const xoff = () => {
  const o = XR.E?.off;
  return !!o && o.size > 0 && (o.has(OFF) || o.has(EXIT_OFF));
};
function xwrap(raw) {
  return function (d, ...a) {
    let fast = null;
    if (XR.E && !XR.off && d?.fragment) {
      try {
        fast = xfast(this, d);
      } catch {
        fast = null;
      }
    }
    if (!fast) return raw.call(this, d, ...a);
    const dev = this,
      label = String(d.label || d.fragment.module.label || 'pass');
    const back = () => {
      XR.failed.push(label);
      return raw.call(dev, d, ...a);
    };
    let job;
    try {
      job = raw.call(dev, fast, ...a);
    } catch {
      return back();
    }
    return job.then((p) => {
      XR.done.push(label);
      XR.orig.set(p, { dev, d, p: null });
      return p;
    }, back);
  };
}

function xinstall() {
  if (XR.on) return;
  const D = globalThis.GPUDevice?.prototype,
    K = 'createRenderPipelineAsync',
    U = globalThis.__speedLoadUnder;
  if (!D || typeof D[K] !== 'function') return;
  XR.on = true;
  if (U?.raw?.[K]) {
    U.raw[K] = xwrap(U.raw[K]);
    const w = xwrap(D[K]),
      f = D[K];
    D[K] = function (d, ...a) {
      return U.show ? f.call(this, d, ...a) : w.call(this, d, ...a);
    };
  } else D[K] = xwrap(D[K]);
  const P = globalThis.GPURenderPassEncoder?.prototype,
    set = P?.setPipeline;
  if (typeof set === 'function')
    P.setPipeline = function (p) {
      const o = XR.E?.off;
      if (o && o.size !== 0 && (o.has(EXIT_OFF) || o.has(OFF))) {
        const q = XR.orig.get(p);
        if (q) {
          if (!q.p) {
            try {
              q.p = q.dev.createRenderPipeline(q.d);
            } catch {
              q.p = p;
            }
          }
          return set.call(this, q.p);
        }
      }
      return set.call(this, p);
    };
}
try {
  xinstall();
} catch {}
export function exitHook(E) {
  try {
    xinstall();
    XR.E = E;
    XR.off = xoff();
    XR.done = [];
    XR.failed = [];
  } catch (e) {
    console.warn('[speedSeam2] early exit skipped:', msg(e));
  }
}
const exitState = () =>
  XR.off || xoff()
    ? { on: false, note: 'switched off' }
    : XR.done.length
      ? { on: true, note: `${XR.done.length} passes return early: ${[...new Set(XR.done)].join(' ')}` }
      : { on: false, note: XR.on ? 'no pass recognised' : 'not attached' };
globalThis.__speedSeam2Exit.state = exitState;
if (!globalThis.speedChecks?.seam)
  globalThis.speedChecks = {
    ...globalThis.speedChecks,
    seam: () => {
      const p = exitState();
      return { active: p.on, note: p.note };
    },
  };
