import { SH, RAW, SEEN, flag } from './speed-host.js';
import { findLens } from './speed-host-soft.js';
import { makeFog } from './speed-host-air.js';

const HDR = 'rgba16float';
const norm = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '');
const knows = (code, ...parts) => {
  if (typeof code !== 'string') return false;
  const c = norm(code);
  return parts.every((p) => c.includes(norm(p)));
};

const STOCK_BLUR = `
fn vel(px: vec2f) -> vec2f {
  let m = vec2i(textureDimensions(velT)) - 1; return textureLoad(velT, clamp(vec2i(px * 0.5), vec2i(0), m), 0).xy;
}
fn zAt(px: vec2f) -> f32 {
  return 0.05 / max(textureLoad(depthT, clamp(vec2i(px), vec2i(0), vec2i(u.res.xy) - 1), 0), 1e-6);
}
@fragment fn fs(q: Q) -> @location(0) vec4f {
  let c0 = textureLoad(colT, vec2i(q.pos.xy), 0);
  let own = vel(q.pos.xy); var V = own; let r = u.k.y * 0.5;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 0.785398 + 0.39; let s = vel(q.pos.xy + vec2f(cos(a), sin(a)) * r * select(0.4, 0.9, (i & 1) == 0));
    if (dot(s, s) > dot(V, V)) { V = s; }
  }
  let L = length(V); if (L < 1.5) { return c0; }
  let z0 = zAt(q.pos.xy); let ownL = length(own);
  let j = fract(52.9829189 * fract(dot(q.pos.xy, vec2f(0.06711056, 0.00583715)))) - 0.5;
  var acc = c0.rgb; var w = 1.0;
  for (var i = 0; i < 10; i++) {
    let off = V * ((f32(i) + 0.5 + j) / 10.0 - 0.5); let sp = q.pos.xy + off; let d = length(off);
    let zs = zAt(sp); let sl = length(vel(sp));
    let fore = clamp(1.0 - (zs - z0) * 4.0, 0.0, 1.0); let back = clamp(1.0 - (z0 - zs) * 4.0, 0.0, 1.0);
    let k = fore * clamp(sl * 0.5 - d + 1.0, 0.0, 1.0) * step(0.5, sl) + back * clamp(ownL * 0.5 - d + 1.0, 0.0, 1.0) * step(0.5, ownL);
    if (k > 0.0) { acc += textureSampleLevel(colT, smp, sp * u.res.zw, 0.0).rgb * k; w += k; }
  }
  return vec4f(acc / w, c0.a);
}
`;
const STOCK_DOF = `
@fragment fn fdof(q: Q) -> @location(0) vec4f {
  let e = 1.0 / vec2f(textureDimensions(src)); let c0 = textureSampleLevel(src, smp, q.uv, 0.0);
  let R = abs(c0.a); if (R < 0.6) { return c0; }
  var acc = c0.rgb; var w = 1.0;
  for (var i = 1; i < 24; i++) {
    let r = sqrt(f32(i) / 24.0) * R; let a = f32(i) * 2.39996;
    let s = textureSampleLevel(src, smp, q.uv + vec2f(cos(a), sin(a)) * r * e, 0.0);
    let k = clamp(abs(s.a) - r + 1.0, 0.0, 1.0) + select(0.0, 1.0, s.a > c0.a);
    let kk = min(k, 1.0); acc += s.rgb * kk; w += kk;
  }
  return vec4f(acc / w, c0.a);
}
`;
const VQ = `struct Q { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vq(@builtin(vertex_index) i: u32) -> Q { var o: Q; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); o.pos = vec4f(p * 2.0 - 1.0, 0, 1); o.uv = vec2f(p.x, 1.0 - p.y); return o; }
`;
const BLUR_HEAD = `struct U { vp: mat4x4f, res: vec4f, k: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var colT: texture_2d<f32>;
@group(0) @binding(2) var velT: texture_2d<f32>;
@group(0) @binding(3) var depthT: texture_depth_2d;
@group(0) @binding(4) var smp: sampler;
`;
const DOF_HEAD = `@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
`;

function unroll(src, head, from, to) {
  const a = src.indexOf(head);
  if (a < 0) throw new Error('loop');
  let b = a + head.length,
    depth = 1;
  while (depth && b < src.length) {
    const c = src[b++];
    if (c === '{') depth++;
    else if (c === '}') depth--;
  }
  const body = src.slice(a + head.length, b - 1);
  let out = '';
  for (let i = from; i < to; i++) out += `{ const i = ${i}; ${body} }\n`;
  return src.slice(0, a) + out + src.slice(b);
}
const blurCode = () =>
  BLUR_HEAD +
  VQ +
  unroll(unroll(STOCK_BLUR, 'for (var i = 0; i < 8; i++) {', 0, 8), 'for (var i = 0; i < 10; i++) {', 0, 10);
const dofCode = () =>
  DOF_HEAD + VQ + unroll(STOCK_DOF, 'for (var i = 1; i < 24; i++) {', 1, 24).replace('fn fdof(', 'fn fs(');

function compile(d, code, label) {
  const desc = { code, label };
  if (RAW)
    try {
      return RAW.call(d, desc);
    } catch (e) {}
  return d.createShaderModule(desc);
}

async function quad(d, code, label, layout, format = HDR) {
  const m = compile(d, code, 'speed-host-' + label);
  const info = await m.getCompilationInfo();
  const err = info.messages.find((x) => x.type === 'error');
  if (err) throw new Error(`${label}: ${err.message}`);
  return d.createRenderPipelineAsync({
    label: 'speed-host-' + label,
    layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
    primitive: { topology: 'triangle-list' },
    vertex: { module: m, entryPoint: 'vq' },
    fragment: { module: m, entryPoint: 'fs', targets: [{ format }] },
  });
}

let METHODS = null;
function methods() {
  if (METHODS) return METHODS;
  const out = new Set();
  for (let p = GPUCommandEncoder.prototype; p && p !== Object.prototype; p = Object.getPrototypeOf(p))
    for (const k of Object.getOwnPropertyNames(p))
      if (k !== 'constructor' && typeof Object.getOwnPropertyDescriptor(p, k).value === 'function') out.add(k);
  return (METHODS = [...out]);
}

function gate() {
  const G = { e: null, first: null, proxy: {} };
  for (const k of methods())
    G.proxy[k] = /Debug/.test(k)
      ? (...a) => G.e[k](...a)
      : (...a) => {
          if (G.first) {
            const f = G.first;
            G.first = null;
            f(k, a);
          }
          return G.e[k](...a);
        };
  Object.defineProperty(G.proxy, 'label', {
    get: () => G.e.label,
    set: (v) => {
      G.e.label = v;
    },
  });
  G.open = (e, first) => {
    G.e = e;
    G.first = first;
    return G.proxy;
  };
  G.close = () => {
    const idle = !!G.first;
    G.first = null;
    return idle;
  };
  return G;
}

const plain = (e) =>
  e instanceof GPUCommandEncoder &&
  Object.getPrototypeOf(e) === GPUCommandEncoder.prototype &&
  (Object.getOwnPropertyNames(e).length === 0 || !!(SH.sending && SH.sending(e)));

async function make(C) {
  const { d, MB, PX, layout } = C;
  const info = (SH.info.post = {});
  try {
    const l = findLens(C, !!layout && knows((C.mod && SEEN.get(C.mod)) || C.post, STOCK_DOF));
    if (l) info.lens = l;
  } catch (e) {
    SH.lens = null;
  }
  let pDof = null,
    pBlur = null,
    lBlur = null;
  const jobs = [];
  if (flag('post') && flag('postDof') && layout) {
    if (knows((C.mod && SEEN.get(C.mod)) || C.post, VQ, DOF_HEAD, STOCK_DOF))
      jobs.push(quad(d, dofCode(), 'dof', layout).then((p) => (pDof = p)));
    else info.dof = 'changed source';
  }
  if (flag('post') && flag('postBlur') && MB && typeof MB.shState === 'function') {
    const S = MB.shState();
    if (knows((S && S.mod && SEEN.get(S.mod)) || MB.shCode, BLUR_HEAD, VQ, STOCK_BLUR) && S && S.fmt && S.fast) {
      lBlur = d.createBindGroupLayout({
        entries: [
          { buffer: { type: 'uniform' } },
          { texture: {} },
          { texture: {} },
          { texture: { sampleType: 'depth' } },
          { sampler: {} },
        ].map((k, binding) => ({ binding, visibility: 2, ...k })),
      });
      jobs.push(quad(d, blurCode(), 'blur', lBlur, S.fmt).then((p) => (pBlur = p)));
    } else info.blur = 'changed source';
  }
  let fog = null;
  jobs.push(makeFog(C, info).then((f) => (fog = f)));
  const res = await Promise.allSettled(jobs);
  for (const r of res)
    if (r.status === 'rejected') {
      console.warn('speed host: post part skipped:', r.reason && r.reason.message);
      info.error = String((r.reason && r.reason.message) || r.reason).slice(0, 200);
    }
  const skipFin =
    !!flag('finish') &&
    typeof C.fin === 'function' &&
    !!PX &&
    !C.shared &&
    typeof PX.has === 'function' &&
    PX.has('final');
  if (pDof) info.dof = 1;
  if (pBlur) info.blur = 1;
  if (skipFin) info.finish = 1;
  if (!pDof && !pBlur && !skipFin && !fog) return null;
  let dead = false;
  const live = () => !dead && SH.live;
  const fail = (e) => {
    if (!dead) {
      dead = true;
      console.warn('speed host: post back on the stock path (' + ((e && e.message) || e) + ')');
      info.off = String((e && e.message) || e);
    }
  };
  const gFin = skipFin ? gate() : null;
  if (pBlur) {
    let G0 = null,
      g = null;
    MB.shState().fast.f = (e, G, res) => {
      if (!live() || !flag('post') || !flag('postBlur')) return false;
      if (G !== G0) {
        try {
          d.pushErrorScope('validation');
          g = d.createBindGroup({
            layout: lBlur,
            entries: res.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
          });
          d.popErrorScope().then(
            (err) => {
              if (err) fail(err);
            },
            () => {},
          );
          G0 = G;
        } catch (err) {
          fail(err);
          return false;
        }
      }
      const p = e.beginRenderPass({
        colorAttachments: [{ view: G.out, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      p.setPipeline(pBlur);
      p.setBindGroup(0, g);
      p.draw(3);
      p.end();
      return true;
    };
  }
  return {
    fog(e, RT, pipe) {
      if (!fog || !live()) return false;
      try {
        return fog(e, RT, pipe);
      } catch (err) {
        fog = null;
        info.fog = String((err && err.message) || err);
        return false;
      }
    },
    dof(stock) {
      return pDof && live() && flag('post') && flag('postDof') ? pDof : stock;
    },
    finish(e, out) {
      if (!skipFin || !live() || !flag('finish') || (out.usage & 4) !== 0 || !plain(e)) return false;
      const view = out.createView();
      let views = null;
      const cv = out.createView;
      try {
        out.createView = function (...a) {
          const v = cv.apply(this, a);
          (views ||= []).push(v);
          return v;
        };
      } catch (err) {
        return false;
      }
      const isOut = (v) => v === view || v === out || (views !== null && views.includes(v));
      const first = (k, a) => {
        if (k === 'beginRenderPass') {
          const L = a[0] && a[0].colorAttachments;
          if (L)
            for (const q of L)
              if (q && isOut(q.view)) {
                if (q.loadOp === 'clear' && !q.resolveTarget) return;
                break;
              }
        }
        C.fin(e, out);
      };
      try {
        PX.run('final', gFin.open(e, first), { color: view, colorTex: out });
      } finally {
        delete out.createView;
        if (gFin.close()) C.fin(e, out);
      }
      return true;
    },
  };
}

export function armPost() {
  if (!flag('post') && !flag('finish')) return;
  SH.hooks.post = (C) =>
    make(C).catch((e) => {
      console.warn('speed host: post skipped:', e && e.message);
      return null;
    });
}
