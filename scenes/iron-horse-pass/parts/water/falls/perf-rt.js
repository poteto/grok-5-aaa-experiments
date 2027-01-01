const CFG = {
  exit: 1,
  splat: 0,
  warm: 1,
  box: 1,
  light: 1,
  lod: 1,
  copy: 1,
  lean: 1,
  exitWork: 240,
  splatParts: ['plunge'],
  splatLabels: 'splat|quad|drop|spray',
  splatOpt: { small: 48, mid: 256, lanes: 16, cap: 12288, fix: 16384 },
  masks: { 'plunge-splat': ['tA', 'tB'] },
  boxPad: 16,
  tight: 0,
  tightPad: 12,
  lightEvery: 6,
  lightMove: 0.01,
  slowGrid: ['hyb2-light'],
  gridEvery: [1, 3],
  slowPre: 2,
  leanOpt: { keep: 0.5, rim: 0.9, c0: 0.6, c1: 0.9, range: [320, 200], far: 0, farRange: [110, 60], front: true },
  lodRange: [110, 70],
  lodKnobs: { hyb2: {}, plunge: {}, site: {} },
  lodAny: {},
  parts: { hyb2: { reach: 0.03 }, plunge: {} },
};
const DERIV =
  /\b(dpdx|dpdy|fwidth|dpdxFine|dpdyFine|fwidthFine|dpdxCoarse|dpdyCoarse|fwidthCoarse|textureSample|textureSampleBias|textureSampleCompare|textureGatherCompare)\s*\(/;
const blank = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
function close(s, i, a = '{', b = '}') {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === a) d++;
    else if (s[k] === b && --d === 0) return k;
  }
  return -1;
}
function split(s, ang = true) {
  const out = [];
  let d = 0,
    a = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[' || (ang && c === '<')) d++;
    else if (c === ')' || c === ']' || (ang && c === '>')) d--;
    else if (c === ',' && d === 0) {
      out.push(s.slice(a, i).trim());
      a = i + 1;
    }
  }
  const t = s.slice(a).trim();
  if (t) out.push(t);
  return out;
}
const bare = (s) => s.replace(/@\w+\s*(\([^)]*\))?/g, '').trim();
const norm = (t) => t.replace(/\s/g, '').replace(/<f32>/g, 'f').replace(/<u32>/g, 'u').replace(/<i32>/g, 'i');
const word = (n) => new RegExp(`(?<![\\w.])${n}\\b`, 'g');
const uses = (s, n) => new RegExp(`(?<![\\w.])${n}\\b`).test(s);
const need = (c, w) => {
  if (!c) throw new Error(w);
  return c;
};

function fns(code, c = blank(code)) {
  const out = [];
  for (const m of c.matchAll(/(?:@(vertex|fragment|compute)\s*((?:@\w+\s*\([^)]*\)\s*)*))?fn\s+(\w+)\s*\(/g)) {
    const p0 = m.index + m[0].length - 1,
      p1 = close(c, p0, '(', ')'),
      b0 = c.indexOf('{', p1),
      b1 = close(c, b0);
    if (p1 < 0 || b0 < 0 || b1 < 0) continue;
    const sig = c.slice(p1 + 1, b0).trim(),
      ret = sig.startsWith('->') ? sig.slice(2).trim() : '';
    out.push({
      stage: m[1],
      name: m[3],
      start: m.index,
      params: c.slice(p0 + 1, p1),
      ret,
      type: bare(ret),
      b0,
      body: code.slice(b0 + 1, b1),
      plain: c.slice(b0 + 1, b1),
      end: b1 + 1,
    });
  }
  return out;
}
function members(c, name) {
  const m = need(new RegExp(`struct\\s+${name}\\s*\\{`).exec(c), 'struct ' + name),
    i = m.index + m[0].length - 1,
    j = close(c, i);
  return split(c.slice(i + 1, j)).map((x) => {
    const q = need(/^(.*?)(\w+)\s*:\s*(.+)$/s.exec(x), 'member');
    const loc = /@location\(\s*(\d+)/.exec(q[1]);
    return {
      name: q[2],
      type: norm(q[3]),
      pos: /@builtin\(\s*position/.test(q[1]),
      builtin: /@builtin/.test(q[1]),
      flat: /flat/.test(q[1]),
      loc: loc ? +loc[1] : -1,
    };
  });
}
function bindings(c) {
  const out = [];
  for (const m of c.matchAll(
    /((?:@(?:group|binding)\s*\(\s*\d+u?\s*\)\s*){2})var\s*(?:<([^>]*)>)?\s*(\w+)\s*:\s*([^;]+);/g,
  )) {
    out.push({
      g: +/@group\s*\(\s*(\d+)/.exec(m[1])[1],
      b: +/@binding\s*\(\s*(\d+)/.exec(m[1])[1],
      sp: (m[2] || '').replace(/\s/g, ''),
      name: m[3],
      type: norm(m[4]),
    });
  }
  return out;
}
function derivFns(F) {
  const bad = new Set(F.filter((f) => DERIV.test(f.plain)).map((f) => f.name));
  for (let grew = bad.size > 0; grew;) {
    grew = false;
    for (const f of F)
      if (!bad.has(f.name) && calls(f.plain, bad)) {
        bad.add(f.name);
        grew = true;
      }
  }
  return bad;
}
const calls = (b, set) => set.size > 0 && [...b.matchAll(/\b(\w+)\s*\(/g)].some((m) => set.has(m[1]));

export function earlyExit(code, only, zero = false, minWork = 0) {
  if (!/\bdiscard\b/.test(code)) return code;
  const F = fns(code),
    bad = derivFns(F);
  let out = code;
  for (const e of F.filter((f) => f.stage === 'fragment').reverse()) {
    if (only && e.name !== only) continue;
    const first = e.plain.search(/\bdiscard\b/);
    if (first < 0 || !e.type || /_gone\b|_zero\b/.test(e.plain)) continue;
    const after = e.plain.slice(first);
    if (after.replace(/\s+/g, '').length < minWork) continue;
    const scope = /\b(loop|for|while)\b/.test(e.plain) ? e.plain : after;
    if (DERIV.test(scope) || calls(scope, bad)) continue;
    const n = e.name,
      swap = (to) => e.body.replace(/\bdiscard\s*;/g, (m, i) => (e.plain[i] === 'd' ? to : m));
    let r;
    if (zero)
      r = `fn ${n}_zero() -> ${e.type} { var z: ${e.type}; return z; }\n${code.slice(e.start, e.b0 + 1)}${swap(`return ${n}_zero();`)}}`;
    else {
      const ps = split(e.params).map(bare),
        names = ps.map((p) => p.split(':')[0].trim());
      if (names.some((x) => !/^\w+$/.test(x))) continue;
      r = `var<private> ${n}_gone: bool;
fn ${n}_drop() -> ${e.type} { ${n}_gone = true; var z: ${e.type}; return z; }
fn ${n}_body(${ps.join(', ')}) -> ${e.type} {${swap(`return ${n}_drop();`)}}
@fragment fn ${n}(${e.params}) -> ${e.ret} { ${n}_gone = false; let ${n}_o = ${n}_body(${names.join(', ')}); if (${n}_gone) { discard; } return ${n}_o; }`;
    }
    out = out.slice(0, e.start) + r + out.slice(e.end);
  }
  return out;
}
export function leanCode(code, label, o) {
  const front = /front/.test(label);
  const load = /let\s+(\w+)\s*=\s*ND\[\s*\w+\s*\]\s*;/.exec(code);
  const fnq = /fn\s+quad\s*\([^)]*\)\s*->\s*\w+\s*\{/.exec(code);
  const wt =
    /(o\.c\s*=\s*vec4f\(\s*dist\s*-\s*gu\.gs\.w\s*,\s*r\s*,\s*)([^,]*?d\.p\.w[^,]*?)(\s*\/\s*\(3\.14159\s*\*\s*rs\s*\*\s*rl\s*\/\s*3\.0\))/.exec(
      code,
    );
  const cr = /let\s+q\s*=\s*cs\[\s*vi\s*\]\s*;/.exec(code);
  const rad =
    /let\s+r\s*=\s*max\(\s*(gu\.ph\.y\s*\*\s*[\d.]+\s*\*\s*K_rad\(\))\s*\*\s*\(1\.0\s*\+\s*([\d.]+)\s*\*\s*d\.v\.w\)\s*,\s*gu\.cam\.w\s*\*\s*dist\s*\*\s*([\d.]+\s*\*\s*[\d.]+)\s*\)\s*;/.exec(
      code,
    );
  const kern = /\(\s*1\.0\s*-\s*r2\s*\)\s*\*\s*\(\s*1\.0\s*-\s*r2\s*\)/.test(code);
  if (
    !load ||
    load[1] !== 'd' ||
    !fnq ||
    !wt ||
    !cr ||
    !rad ||
    !/var\s+o\s*:\s*\w+\s*;\s*o\.pos\s*=/.test(code) ||
    !/fn gHash/.test(code) ||
    !/d\.e\.z/.test(code) ||
    /pfLean/.test(code)
  )
    return null;
  if (!front && !kern) return null;
  if (front && !o.front) return code;
  const f = (v) => (+v).toFixed(4);
  const rim = front ? 1 : o.rim,
    gain = 1 / (1 - (1 - rim * rim) ** 3);
  const crowd = o.crowd === 'all' ? '1.0' : `smoothstep(${f(o.c0)}, ${f(o.c1)}, d.g.w)`;
  const [a, b] = o.range;
  const fn = `fn pfLean(c: f32) -> f32 { let px = gu.org.w / max(gu.cam.w * gu.gs.w, 1e-5); let k = smoothstep(${f(a)}, ${f(b)}, px); return 1.0 - (${f(1 - o.keep)} * c * k + ${f(o.far || 0)} * smoothstep(${f(o.farRange?.[0] || 110)}, ${f(o.farRange?.[1] || 60)}, px)); }\n`;
  let s = code.replace(
    load[0],
    (m) =>
      `${m} let pfL = max(pfLean(${crowd}), 0.2); if (pfL < 0.999 && f32(gHash(u32(d.e.z) * 13u + 5u) & 1023u) / 1024.0 >= pfL) { return o; }`,
  );
  s = s.replace(wt[0], () => `${wt[1]}${wt[2]} / pfL * ${gain.toFixed(5)}${wt[3]}`);
  if (rim < 1) s = s.replace(cr[0], `let q = cs[vi] * ${f(rim)};`);
  if (front) {
    const t = /(i\.c\.z)((?:\s*\*\s*clamp\([^;]*?\))?\s*<\s*[\d.]+\s*\)\s*\{\s*discard)/.exec(s);
    if (!t) return null;
    s = s.replace(t[0], () => `${t[1]} * pfLean(1.0)${t[2]}`);
  }
  return s + '\n' + fn;
}
export function boxesRect(B, m, w, h, pad, toW) {
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  const C = new Float64Array(24),
    near = 0.2,
    mx = 1 + (2 * pad) / w,
    my = 1 + (2 * pad) / h;
  const put = (x, y, d) => {
    x /= d;
    y /= d;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  };
  for (const b of B) {
    let out = 31,
      back = false;
    for (let k = 0; k < 8; k++) {
      const p = toW
        ? toW([b[k & 1 ? 3 : 0], b[k & 2 ? 4 : 1], b[k & 4 ? 5 : 2]])
        : [b[k & 1 ? 3 : 0], b[k & 2 ? 4 : 1], b[k & 4 ? 5 : 2]];
      const X = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
        Y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
        W = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      C[3 * k] = X;
      C[3 * k + 1] = Y;
      C[3 * k + 2] = W;
      if (W < near) back = true;
      out &=
        (W < near ? 1 : 0) |
        (X < -W * mx ? 2 : 0) |
        (X > W * mx ? 4 : 0) |
        (Y < -W * my ? 8 : 0) |
        (Y > W * my ? 16 : 0);
    }
    if (out) continue;
    for (let k = 0; k < 8; k++) if (C[3 * k + 2] >= near) put(C[3 * k], C[3 * k + 1], C[3 * k + 2]);
    if (back)
      for (let k = 0; k < 8; k++)
        for (let e = 1; e < 8; e <<= 1) {
          if (k & e) continue;
          const i = 3 * k,
            j = 3 * (k | e),
            a = C[i + 2],
            c = C[j + 2];
          if (a < near === c < near) continue;
          const t = (near - a) / (c - a);
          put(C[i] + (C[j] - C[i]) * t, C[i + 1] + (C[j + 1] - C[i + 1]) * t, near);
        }
  }
  if (x0 > x1) return null;
  const cl = (v, n) => Math.max(0, Math.min(n, v));
  const a = cl(Math.floor((x0 * 0.5 + 0.5) * w) - pad, w),
    b = cl(Math.floor((0.5 - y1 * 0.5) * h) - pad, h),
    c = cl(Math.ceil((x1 * 0.5 + 0.5) * w) + pad, w),
    d = cl(Math.ceil((0.5 - y0 * 0.5) * h) + pad, h);
  return c > a && d > b ? [a, b, c - a, d - b] : null;
}

const hyb2Boxes = () => [];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
function viewProj(e, t, fov, asp, near) {
  const z = unit(sub3(e, t)),
    x = unit(cross3([0, 1, 0], z)),
    y = cross3(z, x),
    f = 1 / Math.tan(fov / 2);
  const V = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot3(x, e), -dot3(y, e), -dot3(z, e), 1];
  const P = [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, 0, -1, 0, 0, near, 0],
    o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = P[r] * V[c * 4] + P[4 + r] * V[c * 4 + 1] + P[8 + r] * V[c * 4 + 2] + P[12 + r] * V[c * 4 + 3];
  return o;
}
function invert(m) {
  const a = Array.from(m),
    inv = new Array(16).fill(0);
  for (let i = 0; i < 4; i++) inv[i * 5] = 1;
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[c * 4 + r]) > Math.abs(a[c * 4 + p])) p = r;
    for (let k = 0; k < 4; k++) {
      [a[k * 4 + c], a[k * 4 + p]] = [a[k * 4 + p], a[k * 4 + c]];
      [inv[k * 4 + c], inv[k * 4 + p]] = [inv[k * 4 + p], inv[k * 4 + c]];
    }
    const d = a[c * 4 + c] || 1;
    for (let k = 0; k < 4; k++) {
      a[k * 4 + c] /= d;
      inv[k * 4 + c] /= d;
    }
    for (let r = 0; r < 4; r++)
      if (r !== c) {
        const f = a[c * 4 + r];
        for (let k = 0; k < 4; k++) {
          a[k * 4 + r] -= f * a[k * 4 + c];
          inv[k * 4 + r] -= f * inv[k * 4 + c];
        }
      }
  }
  return new Float32Array(inv);
}
const blendIs = (b, dst) =>
  b &&
  ['color', 'alpha'].every((k) => {
    const q = b[k] || {};
    return (q.srcFactor ?? 'one') === 'one' && (q.dstFactor ?? 'zero') === dst && (q.operation ?? 'add') === 'add';
  });
const zeroClear = (v) =>
  !v ||
  (Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v).every((x) => x === 0) : !v.r && !v.g && !v.b && !v.a);
function facade(real, over, out) {
  const f = Object.create(null),
    cache = new Map(),
    hooked = new Map(),
    under = new Map();
  if (out) out.base = (k) => (hooked.has(k) ? under.get(k) || Object.getPrototypeOf(real)[k] : real[k]);
  return new Proxy(f, {
    get(t, k) {
      if (hooked.has(k)) return hooked.get(k);
      if (Object.hasOwn(over, k)) return over[k];
      const v = real[k];
      if (typeof v !== 'function') return v;
      let b = cache.get(k);
      if (!b || b.v !== v) {
        b = { v, f: v.bind(real) };
        cache.set(k, b);
      }
      return b.f;
    },
    has(t, k) {
      return Object.hasOwn(over, k) || k in real;
    },
    set(t, k, v) {
      if (Object.hasOwn(over, k)) {
        if (v === over[k]) {
          const u = under.get(k);
          hooked.delete(k);
          under.delete(k);
          if (u) real[k] = u;
          else delete real[k];
        } else {
          if (!hooked.has(k)) under.set(k, Object.hasOwn(real, k) ? real[k] : null);
          hooked.set(k, v);
          real[k] = v;
        }
      } else real[k] = v;
      return true;
    },
    deleteProperty(t, k) {
      hooked.delete(k);
      under.delete(k);
      return delete real[k];
    },
    getOwnPropertyDescriptor(t, k) {
      const d = Object.getOwnPropertyDescriptor(real, k);
      if (d) d.configurable = true;
      return d;
    },
  });
}

const RCMD = [
  'setPipeline',
  'setBindGroup',
  'setScissorRect',
  'draw',
  'drawIndirect',
  'drawIndexed',
  'drawIndexedIndirect',
  'setVertexBuffer',
  'setIndexBuffer',
  'setViewport',
  'setBlendConstant',
  'setStencilReference',
  'executeBundles',
  'pushDebugGroup',
  'popDebugGroup',
  'insertDebugMarker',
  'beginOcclusionQuery',
  'endOcclusionQuery',
];
const ECMD = [
  'clearBuffer',
  'copyBufferToBuffer',
  'copyTextureToTexture',
  'copyBufferToTexture',
  'copyTextureToBuffer',
  'resolveQuerySet',
  'pushDebugGroup',
  'popDebugGroup',
  'insertDebugMarker',
  'finish',
  'writeTimestamp',
];
export function start(H, host) {
  const dev = H.dev,
    ctx = H.ctx || {},
    eng = ctx.engine;
  const knob = (k, d) => {
    try {
      return H.param(k, d);
    } catch {
      return d;
    }
  };
  if (!(knob('fperf', 1) > 0) || !dev) return null;
  const on = {};
  for (const k of ['exit', 'splat', 'warm', 'box', 'light', 'lod', 'copy', 'lean'])
    on[k] = knob('fperf.' + k, CFG[k] ?? 1);
  const ab = knob('fperf.ab', 0) > 0;
  const api = { on, active: [], skipped: [], stats: { light: 0, frames: 0 }, off: false };
  const note = (s) => {
      if (!api.active.includes(s)) api.active.push(s);
    },
    skip = (s, e) => api.skipped.push(s + ': ' + (e?.message || e));
  H.perf = api;
  const owned = [],
    own = (o) => (owned.push(o), o);
  const mods = new WeakMap(),
    pipes = new WeakMap(),
    lays = new WeakMap(),
    plays = new WeakMap(),
    groups = new WeakMap(),
    views = new WeakMap(),
    alt = new WeakMap();
  const parts = new Map(),
    jobs = [];
  const common = ctx.commonWGSL || '';
  const compile = async (pre, code, label) => {
    if (pre && ctx.shader) return ctx.shader(pre + code, label);
    const m = dev.createShaderModule({ code: pre + code, label });
    const info = await m.getCompilationInfo(),
      e = info.messages.find((x) => x.type === 'error');
    if (e) throw new Error(label + ': ' + e.message);
    return m;
  };
  const remember = (m, pre, code, label, P) => {
    if (m && typeof code === 'string') {
      const r = { pre, code, label: label || '', P };
      mods.set(m, r);
      P.mods.push(r);
      if (/\bfScene\s*\(|\bfCol\b/.test(code)) P.colour = true;
    }
    return m;
  };
  function view(p) {
    const name = p.name || 'part',
      P = {
        name,
        mods: [],
        pipes: [],
        colour: false,
        depth: false,
        known: true,
        lod: {},
        splats: [],
        lightAge: 0,
        seen: false,
      };
    parts.set(name, P);
    if (name === 'hyb2' && on.box > 0 && CFG.tight) P.grab = [];
    const track = (d, pipe, kind) => {
      const r = {
        d,
        kind,
        label: d.label || '',
        P,
        mod: mods.get(kind === 'r' ? d.fragment?.module || d.vertex?.module : d.compute?.module),
      };
      pipes.set(pipe, r);
      P.pipes.push(r);
      if (kind === 'r') {
        if (d.depthStencil && d.depthStencil.depthWriteEnabled !== false && /32/.test(d.depthStencil.format || ''))
          P.depth = true;
        if (!r.mod && d.fragment) P.known = false;
        if (r.mod) r.full = isFull(r.mod, d);
      } else {
        if (!r.mod) P.known = false;
        if (CFG.slowGrid?.includes(r.label) && r.mod && /texture_storage_3d/.test(r.mod.code)) {
          r.slow = P.slowC = true;
          note('light ' + r.label);
        }
      }
      return r;
    };
    const makeR = async (d) => {
      let d2 = d,
        swapped = null;
      const M = d.fragment && mods.get(d.fragment.module);
      let base = M && M.code;
      if (M && on.lean > 0 && /^hyb2-(front|accum)$/.test(d.label || '') && d.vertex.module === d.fragment.module) {
        try {
          const o = { ...CFG.leanOpt };
          const k = knob('fperf.keep', o.keep);
          if (k > 0 && k <= 1) o.keep = k;
          if (P.mods.some((q) => /ND\[\w+\]\.g\.w\s*=/.test(q.code)) || o.crowd === 'all') {
            const c2 = leanCode(base, d.label, o);
            if (c2 === null) skip('lean ' + d.label, 'anchor missing');
            else if (c2 !== base) {
              base = c2;
              note('lean ' + d.label);
            }
          } else skip('lean ' + d.label, 'no crowding value');
        } catch (e) {
          skip('lean ' + d.label, e);
        }
      }
      const ex =
        M &&
        on.exit > 0 &&
        /\bdiscard\b/.test(M.code) &&
        !(CFG.exitSkip && new RegExp(CFG.exitSkip).test(d.label || ''));
      if (M && (ex || base !== M.code)) {
        try {
          const T = Array.from(d.fragment.targets || []).filter(Boolean);
          const zero =
            on.exit > 1 &&
            !d.depthStencil &&
            T.length &&
            T.every((t) => blendIs(t.blend, 'one') || blendIs(t.blend, 'one-minus-src-alpha'));
          const code = ex ? earlyExit(base, d.fragment.entryPoint, zero, CFG.exitWork) : base;
          if (code !== base) note('exit ' + (d.label || name));
          if (code !== M.code) {
            const m2 = await compile(M.pre, code, M.label);
            d2 = {
              ...d,
              fragment: { ...d.fragment, module: m2 },
              vertex: d.vertex.module === d.fragment.module ? { ...d.vertex, module: m2 } : d.vertex,
            };
            swapped = m2;
          }
        } catch (e) {
          d2 = d;
          swapped = null;
          skip('exit ' + d.label, e);
        }
      }
      let pipe;
      if (swapped) {
        try {
          pipe = await dev.createRenderPipelineAsync(d2);
          if (ab) alt.set(pipe, await dev.createRenderPipelineAsync(d));
        } catch (e) {
          skip('exit ' + d.label, e);
          pipe = await dev.createRenderPipelineAsync(d);
        }
      } else pipe = await dev.createRenderPipelineAsync(d);
      try {
        const r = track(d, pipe, 'r');
        if (on.splat > 0 && splatWanted(P, r)) jobs.push(r);
      } catch (e) {
        skip(name, e);
      }
      return pipe;
    };
    const fb = {};
    const over = {
      createRenderPipelineAsync: makeR,
      createRenderPipeline: (d) => {
        const q = dev.createRenderPipeline(d);
        try {
          track(d, q, 'r');
        } catch {}
        return q;
      },
      createComputePipelineAsync: async (d) => {
        const q = await dev.createComputePipelineAsync(d);
        try {
          track(d, q, 'c');
        } catch {}
        return q;
      },
      createComputePipeline: (d) => {
        const q = dev.createComputePipeline(d);
        try {
          track(d, q, 'c');
        } catch {}
        return q;
      },
      createBindGroupLayout: (d) => {
        const l = dev.createBindGroupLayout(d);
        lays.set(l, Array.from(d.entries));
        return l;
      },
      createPipelineLayout: (d) => {
        const l = dev.createPipelineLayout(d);
        plays.set(l, Array.from(d.bindGroupLayouts));
        return l;
      },
      createBindGroup: (d) => {
        const g = dev.createBindGroup(d);
        groups.set(g, d);
        const cc = eng?.T?.copyV;
        if (cc && Array.from(d.entries).some((e) => e.resource === cc)) {
          P.colour = true;
          P.reach = null;
        }
        return g;
      },
      createBuffer: (d) => {
        const b = fb.base('createBuffer').call(dev, d.usage & 256 ? { ...d, usage: d.usage | 4 } : d);
        if (d.mappedAtCreation && P.grab && d.size > 4096) {
          let range = null;
          const g0 = b.getMappedRange,
            u0 = b.unmap;
          b.getMappedRange = function (...a) {
            return (range = g0.apply(this, a));
          };
          b.unmap = function () {
            try {
              if (range) P.grab.push(range.slice(0));
            } catch {}
            delete b.getMappedRange;
            delete b.unmap;
            return u0.call(this);
          };
        }
        return b;
      },
      createTexture: (d) => {
        const t = fb.base('createTexture').call(dev, d);
        if (t.usage & 16 && t.dimension === '2d') {
          const cv = t.createView.bind(t);
          t.createView = (...a) => {
            const v = cv(...a);
            views.set(v, t);
            return v;
          };
        }
        return t;
      },
    };
    const D = facade(dev, over, fb);
    const mine = { dev: D };
    if (H.shader) mine.shader = async (code, label) => remember(await H.shader(code, label), H.wgsl, code, label, P);
    if (H.layout)
      mine.layout = (...b) => {
        const l = H.layout(...b);
        plays.set(l, [ctx.frameBGL, H.bgl, ...b]);
        return l;
      };
    mine.param = (k, d) => {
      const v = H.param(k, d),
        s = P.lod[k];
      return s === undefined ? v : v * s;
    };
    if (ctx.shader) {
      const C = Object.create(ctx);
      C.shader = async (code, label) => {
        const m = await ctx.shader(code, label);
        return common && code.startsWith(common)
          ? remember(m, common, code.slice(common.length), label, P)
          : remember(m, '', code, label, P);
      };
      C.device = D;
      mine.ctx = C;
    }
    over.createShaderModule = (d) => remember(dev.createShaderModule(d), '', d.code, d.label, P);
    P.H = new Proxy(H, { get: (t, k) => (k in mine ? mine[k] : t[k]) });
    return P;
  }
  function isFull(M, d) {
    try {
      if (d.vertex?.buffers?.length || d.depthStencil) return false;
      const V = mods.get(d.vertex.module);
      if (!V) return false;
      const f = fns(V.code).find(
        (f) => f.stage === 'vertex' && (!d.vertex.entryPoint || f.name === d.vertex.entryPoint),
      );
      return (
        !!f &&
        f.plain.length < 400 &&
        /vertex_index/.test(f.params) &&
        !/instance_index/.test(f.params) &&
        !/viewProj|\*\s*vec4f/.test(f.plain)
      );
    } catch {
      return false;
    }
  }
  const splatWanted = () => false,
    makeSplat = async () => {};
  const cur = { enc: null, tg: null, F: null, P: null, light: true };
  const pool = [];
  function recPass() {
    const r = { cmds: [], g: [] };
    const o = (r.o = {
      end() {
        finish(r);
      },
    });
    for (const k of RCMD)
      o[k] = (...a) => {
        r.cmds.push(k, a);
        if (k === 'setPipeline') {
          r.n++;
          r.pipe = a[0];
          r.info = pipes.get(a[0]);
        } else if (k === 'setBindGroup') {
          if (a.length > 2) r.odd = true;
          r.g[a[0]] = a[1];
        } else if (k === 'setScissorRect') r.sc = a;
        else if (k === 'draw') {
          r.nd++;
          r.draw = [a[0], a[1] ?? 1, a[2] ?? 0, a[3] ?? 0];
        } else if (k === 'drawIndirect') {
          r.nd++;
          r.ind = a;
        } else r.odd = true;
      };
    return r;
  }
  const swp = (p) => (ab && (api.off || !(on.exit > 0) || api.swap?.(p.label)) && alt.get(p)) || p;
  function finish(r) {
    const { enc, tg, F, P } = cur,
      d = r.desc,
      I = r.info,
      one = r.n === 1 && r.nd === 1 && !r.odd && I;
    let lim = null;
    if (one && !api.off) {
      const A = d.colorAttachments || [];
      if (I.probe && on.light > 0 && !cur.light && P.seen && A[0] && views.get(A[0].view) === I.probeT) return;
      if (I.probe === undefined) {
        const t = A.length === 1 && A[0] && views.get(A[0].view);
        I.probe = !!(
          on.light > 0 &&
          t &&
          /probe|light|lit\b/i.test(I.label) &&
          t.width * t.height <= 8192 &&
          !d.depthStencilAttachment
        );
        I.probeT = t;
        if (I.probe) note('light ' + I.label);
      }
      if (I.probe) {
        const t = views.get(A[0].view);
        if (t !== I.probeT) I.probeT = t;
      }
      if (
        I.splat &&
        on.splat > 0 &&
        !d.depthStencilAttachment &&
        (r.ind || r.draw[0] === 4) &&
        A.length === I.d.fragment.targets.length &&
        A.every(
          (a) => a && a.loadOp === 'clear' && a.storeOp === 'store' && zeroClear(a.clearValue) && !a.resolveTarget,
        )
      ) {
        const t = views.get(A[0].view);
        if (t && !P.splatOff) {
          try {
            if (I.splat.run(enc, d, r, t)) return;
          } catch (e) {
            I.splat = null;
            skip('splat ' + I.label, e);
          }
        }
      }
      if (
        on.box > 0 &&
        I.full &&
        !r.sc &&
        r.draw &&
        r.draw[1] === 1 &&
        (r.draw[0] === 3 || r.draw[0] === 4 || r.draw[0] === 6) &&
        A[0] &&
        F.rect &&
        P.boxed
      ) {
        const v = A[0].view,
          R = F.rect;
        if (v === tg.colorView || v === tg.velocityView) {
          if (A.every((a) => a && a.loadOp === 'load')) lim = grow(R, CFG.boxPad, 1, 1, tg.width, tg.height);
        } else {
          const t = views.get(v);
          if (
            t &&
            A.every((a) => a && a.loadOp === 'clear') &&
            t.width >= 64 &&
            Math.abs(t.width / t.height - tg.width / tg.height) < 0.03 &&
            t.width <= tg.width &&
            P.offscreen
          )
            lim = grow(R, CFG.boxPad * 3, t.width / tg.width, t.height / tg.height, t.width, t.height);
        }
        if (lim) note('box ' + (I.label || P.name));
      }
    }
    const p = enc.beginRenderPass(d);
    if (lim) p.setScissorRect(...lim);
    const c = r.cmds;
    for (let i = 0; i < c.length; i += 2) {
      if (c[i] === 'setPipeline') p.setPipeline(swp(c[i + 1][0]));
      else p[c[i]](...c[i + 1]);
    }
    p.end();
  }
  function grow(R, pad, sx, sy, w, h) {
    const x0 = Math.max(0, Math.floor((R[0] - pad) * sx)),
      y0 = Math.max(0, Math.floor((R[1] - pad) * sy)),
      x1 = Math.min(w, Math.ceil((R[0] + R[2] + pad) * sx)),
      y1 = Math.min(h, Math.ceil((R[1] + R[3] + pad) * sy));
    return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
  }
  const E = {
    beginRenderPass(d) {
      const r = (pool[0] ||= recPass());
      r.desc = d;
      r.cmds.length = 0;
      r.g.length = 0;
      r.n = r.nd = 0;
      r.pipe = r.info = r.sc = r.draw = r.ind = null;
      r.odd = false;
      return r.o;
    },
    beginComputePass(d) {
      const p = cur.enc.beginComputePass(d),
        P = cur.P;
      if (!P.slowC) return p;
      let hold = false;
      return {
        setPipeline(q) {
          const I = pipes.get(q);
          hold = false;
          if (I && I.slow) {
            hold =
              on.light > 0 &&
              !api.off &&
              P.seen &&
              !cur.force &&
              I.ran &&
              P.cage % (lod.far > 0.5 ? CFG.gridEvery[1] : CFG.gridEvery[0]) !== 0;
            I.ran = true;
          }
          if (!hold) p.setPipeline(q);
        },
        setBindGroup(...a) {
          p.setBindGroup(...a);
        },
        dispatchWorkgroups(...a) {
          if (!hold) p.dispatchWorkgroups(...a);
        },
        dispatchWorkgroupsIndirect(...a) {
          if (!hold) p.dispatchWorkgroupsIndirect(...a);
        },
        pushDebugGroup(a) {
          p.pushDebugGroup(a);
        },
        popDebugGroup() {
          p.popDebugGroup();
        },
        insertDebugMarker(a) {
          p.insertDebugMarker(a);
        },
        end() {
          p.end();
        },
      };
    },
  };
  for (const k of ECMD) E[k] = (...a) => cur.enc[k](...a);
  let copyP = null,
    copyG = new WeakMap();
  const copyReady =
    on.copy > 0
      ? compile(
          '',
          `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@group(0) @binding(0) var t: texture_2d<f32>;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return textureLoad(t, vec2i(p.xy), 0); }`,
          'falls-copy',
        )
          .then((m) =>
            dev.createRenderPipelineAsync({
              label: 'falls-copy',
              layout: 'auto',
              vertex: { module: m, entryPoint: 'vs' },
              fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
            }),
          )
          .then(
            (p) => {
              copyP = p;
            },
            (e) => skip('copy', e),
          )
      : null;
  const L = { age: 1e9, t: -1e9, cam: [0, 0, 0], k: '', shot: -1, dir: [0, 0, 0] };
  function lightDue(tg, force) {
    const f = tg.fr,
      U = H.U,
      m = tg.viewProj || f.viewProj,
      every = Math.max(1, on.light > 1 ? on.light : Math.round(CFG.lightEvery * (lod.far > 0.5 ? 2 : 1)));
    if (!(on.light > 0) || api.off) {
      cur.force = true;
      return true;
    }
    const k = U ? `${U[8]},${U[9]},${U[10]},${U[11]},${U[20]},${U[21]},${U[22]}` : '';
    const cam = f.camPos || [0, 0, 0],
      o = H.frame?.origin || [0, 0, 0],
      dist = Math.max(20, Math.hypot(...sub3(cam, o)));
    const dir = unit([m[3], m[7], m[11]]);
    const dt = (f.t ?? 0) - L.t;
    cur.force = !!(force || f.reset || eng?.accumulate || k !== L.k || dt < -1e-4 || dt > 0.25);
    const due =
      cur.force ||
      L.age >= every - 1 ||
      Math.hypot(...sub3(cam, L.cam)) > dist * CFG.lightMove ||
      dot3(dir, L.dir) < 0.995;
    L.t = f.t ?? 0;
    if (!due) {
      L.age++;
      return false;
    }
    L.age = 0;
    L.cam = Array.from(cam);
    L.k = k;
    L.dir = dir;
    api.stats.light++;
    return true;
  }
  let direct = false,
    tgD = null,
    tgSrc = null,
    st = { clean: false };
  api.init = async (p) => {
    let P;
    try {
      P = view(p);
    } catch (e) {
      skip(p.name, e);
      return p.init(H);
    }
    return p.init(P.H);
  };
  api.ready = async (live) => {
    await Promise.all([...jobs.map((r) => makeSplat(r).catch((e) => skip('splat ' + r.label, e))), copyReady]);
    for (const l of live) {
      const P = parts.get(l.p.name);
      if (!P) continue;
      l.pf = P;
      const cfg = CFG.parts[P.name] || {};
      P.boxed = !!l.r.box && l.r.clip !== false && !cfg.noBox;
      P.offscreen = l.r.clip === true || !!cfg.offscreen;
      P.reach = l.r.reach ?? cfg.reach;
      try {
        fitBoxes(P, l.r);
      } catch (e) {
        P.boxes = null;
        skip('boxes ' + P.name, e);
      }
      P.grab = null;
    }
    try {
      slowPre();
    } catch (e) {
      skip('slow', e);
    }
    direct = on.copy > 0 && live.every((l) => l.pf && l.pf.known && !l.pf.depth) && !CFG.keepDepth;
    if (direct) note('depth read in place');
    if (on.light > 0) note('light host every ' + (on.light > 1 ? on.light : CFG.lightEvery));
  };
  function fitBoxes(P, r) {
    if (Array.isArray(r.boxes) && r.boxes.length) {
      P.boxes = r.boxes;
      P.toW = null;
      note('boxes ' + P.name);
      return;
    }
    const M = r.meta;
    if (!P.grab || !M || !M.nK || !M.qlo || !M.qs || !M.lo || !M.hi) return;
    const ev = P.mods.find((m) => m.label === 'hyb2-eval');
    if (!ev || !/4095u/.test(ev.code) || !/9\.81 \* td \* 0\.55/.test(ev.code) || !/age > 3\.0/.test(ev.code)) {
      skip('boxes hyb2', 'layout changed');
      return;
    }
    const find = (n) => P.grab.find((b) => b.byteLength === n);
    const kb = find(M.nK * 8),
      bb = M.nB ? find(M.nB * 48) : null;
    if (!kb || (M.nB && !bb)) {
      skip('boxes hyb2', 'buffers not found');
      return;
    }
    const O = M.origin || H.frame.origin,
      D = M.dir || H.frame.dir;
    P.boxes = hyb2Boxes(M, new Uint32Array(kb), bb && new Float32Array(bb), CFG.tight);
    P.toW = (p) => [O[0] + p[0] * D[1] + p[2] * D[0], O[1] + p[1], O[2] - p[0] * D[0] + p[2] * D[1]];
    if (P.boxes.length) note('boxes hyb2 (' + P.boxes.length + ')');
    else P.boxes = null;
  }
  function slowPre() {
    const S = H.shared,
      f = S && S.plungePre;
    if (typeof f !== 'function' || !(CFG.slowPre > 1)) return;
    let last = -1e9;
    const g = (enc, tg) => {
      const t = tg.fr?.t ?? 0;
      if (on.lod > 0 && !api.off && lod.far > 0.5 && t > last && t - last < (CFG.slowPre - 0.5) / 60 && !tg.fr.reset)
        return;
      last = t;
      return f(enc, tg);
    };
    S.plungePre = g;
    api.unslow = () => {
      if (S.plungePre === g) S.plungePre = f;
    };
    note('slow plunge tracers');
  }
  api.frame = (enc, tg, live) => {
    api.stats.frames++;
    cur.enc = enc;
    cur.live = live;
    measure(tg, cur);
    cur.light = lightDue(tg, api.warming);
    st.clean = false;
    st.full = false;
    api.tg = tg;
    if (direct && on.copy > 0 && !api.off && tg.depthView && tg.depth && live.every((l) => l.pf)) {
      if (tgSrc !== tg || tgD.depthCopyView !== tg.depthView) {
        tgSrc = tg;
        tgD = { ...tg, depthCopy: tg.depth, depthCopyView: tg.depthView };
      } else Object.assign(tgD, tg, { depthCopy: tg.depth, depthCopyView: tg.depthView });
      api.tg = tgD;
    }
    let any = false;
    for (const l of live) {
      const P = l.pf;
      if (P && l.rect && P.boxes && on.box > 0 && !api.off) {
        const R = boxesRect(P.boxes, tg.viewProj || tg.fr.viewProj, tg.width, tg.height, CFG.tightPad || 12, P.toW);
        if (!R) l.rect = null;
        else {
          const a = l.rect,
            x = Math.max(a[0], R[0]),
            y = Math.max(a[1], R[1]),
            X = Math.min(a[0] + a[2], R[0] + R[2]),
            Y = Math.min(a[1] + a[3], R[1] + R[3]);
          l.rect = X > x && Y > y ? [x, y, X - x, Y - y] : null;
        }
      }
      if (l.rect) any = true;
      else if (P) P.seen = false;
    }
    if (!any) {
      L.age = 1e9;
      return false;
    }
    return cur.light;
  };
  const readsColour = (l) => !l.pf || l.pf.colour || !l.pf.known || (CFG.parts[l.p.name]?.colour ?? false);
  const writesDepth = (l) => !l.pf || l.pf.depth || !l.pf.known;
  api.refresh = (l, F) => {
    const tg = api.tg,
      enc = cur.enc;
    if (
      !(on.copy > 0) ||
      api.off ||
      !copyP ||
      !tg.colorCopyView ||
      !tg.color ||
      (tg.color.format || 'rgba16float') !== 'rgba16float'
    ) {
      if (host.refresh) host.refresh(l, F);
      else F.refresh();
      return;
    }
    const col = readsColour(l);
    if (!st.clean || (col && !st.full && !st.covers?.has(l))) {
      if (!st.clean && tg !== tgD) {
        if (tg.depth && tg.depthCopy)
          enc.copyTextureToTexture({ texture: tg.depth }, { texture: tg.depthCopy }, [tg.width, tg.height]);
        else {
          F.refresh();
          st.clean = st.full = true;
          return;
        }
      }
      st.clean = true;
      st.full = false;
      st.covers = new Set();
      let R = null,
        all = false,
        any = false;
      const live = cur.live;
      for (let i = live.indexOf(l); i >= 0 && i < live.length; i++) {
        const q = live[i];
        if (!q.rect) continue;
        if (readsColour(q)) {
          any = true;
          st.covers.add(q);
          const k = q.pf?.reach;
          if (k === undefined || k === null) {
            all = true;
            break;
          }
          const g = grow(q.rect, Math.ceil(k * Math.max(tg.width, tg.height)) + 4, 1, 1, tg.width, tg.height) || q.rect;
          if (!R) R = g;
          else {
            const x = Math.min(R[0], g[0]),
              y = Math.min(R[1], g[1]);
            R = [x, y, Math.max(R[0] + R[2], g[0] + g[2]) - x, Math.max(R[1] + R[3], g[1] + g[3]) - y];
          }
        }
        if (writesDepth(q)) break;
      }
      if (any) {
        let g = copyG.get(tg.colorView);
        if (!g)
          copyG.set(
            tg.colorView,
            (g = dev.createBindGroup({
              layout: copyP.getBindGroupLayout(0),
              entries: [{ binding: 0, resource: tg.colorView }],
            })),
          );
        const p = enc.beginRenderPass({
          colorAttachments: [
            { view: tg.colorCopyView, loadOp: all ? 'clear' : 'load', storeOp: 'store', clearValue: [0, 0, 0, 0] },
          ],
        });
        if (!all) p.setScissorRect(...R);
        p.setPipeline(copyP);
        p.setBindGroup(0, g);
        p.draw(3);
        p.end();
        st.full = all;
        note('copy within box');
      }
    }
    if (writesDepth(l)) st.clean = false;
  };
  const lod = { pxm: 0.2, px: 150, far: 0, q: 1 };
  function measure(tg, F) {
    const m = tg.viewProj || tg.fr.viewProj,
      fr = H.frame,
      c = H.toWorld([0, fr.H * 0.5, 8]);
    const z = Math.max(1, m[3] * c[0] + m[7] * c[1] + m[11] * c[2] + m[15]),
      fy = Math.hypot(m[1], m[5], m[9]) || 1;
    lod.pxm = (2 * z) / (fy * tg.height);
    lod.px = fr.H / lod.pxm;
    const [a, b] = CFG.lodRange,
      t = Math.min(1, Math.max(0, (a - lod.px) / (a - b)));
    lod.far = on.lod > 0 && !api.off ? t * t * (3 - 2 * t) : 0;
    lod.q = 1 - 0.5 * lod.far;
    F.lod = lod;
  }
  api.draw = (l, enc, tg, F) => {
    const P = l.pf;
    if (!P || api.broken) return l.r.draw(enc, tg, F);
    F.lod = lod;
    cur.enc = enc;
    cur.tg = api.tg || tg;
    cur.F = F;
    cur.P = P;
    let undo = null;
    try {
      undo = applyLod(P, l.r, lod);
    } catch (e) {
      on.lod = 0;
      skip('lod', e);
    }
    P.cage = cur.force ? 0 : (P.cage || 0) + 1;
    try {
      l.r.draw(E, cur.tg, F);
      P.seen = true;
    } finally {
      if (undo) undo();
    }
  };
  function applyLod(P, r, lod) {
    P.lod = {};
    if (typeof r.lod === 'function') {
      r.lod(lod);
      return null;
    }
    const K = CFG.lodKnobs[P.name] || (P.name in CFG.lodKnobs ? null : CFG.lodAny);
    if (!K) return null;
    if (lod.far <= 0 && !P.held) return null;
    const back = [];
    for (const [k, s] of Object.entries(K)) {
      let f;
      if (s.step) {
        const H2 = (P.held ||= {});
        H2[k] = H2[k] ? lod.far > s.step - 0.15 : lod.far > s.step;
        f = H2[k] ? s.v : 1;
      } else f = 1 + (s - 1) * lod.far;
      if (f === 1) continue;
      note('lod ' + P.name + '.' + k);
      const G = P.name === 'plunge' ? globalThis.PLUNGE : null;
      if (G && r.look && k in r.look) {
        const had = k in G,
          v = had ? G[k] : r.look[k];
        G[k] = v * f;
        back.push(() => {
          const G2 = globalThis.PLUNGE || G;
          if (had) G2[k] = v;
          else delete G2[k];
        });
      } else if (r.K && typeof r.K[k] === 'number') {
        const v = r.K[k];
        r.K[k] = v * f;
        back.push(() => {
          r.K[k] = v;
        });
      } else if (r.look && typeof r.look[k] === 'number') {
        const v = r.look[k];
        r.look[k] = v * f;
        P.lod[P.name + '.' + k] = f;
        back.push(() => {
          r.look[k] = v;
          P.lod = {};
        });
      }
    }
    if (P.held && !Object.values(P.held).some(Boolean)) P.held = null;
    return back.length ? () => back.forEach((b) => b()) : null;
  }
  let warmed = false;
  api.warm = () => {
    if (warmed || !(on.warm > 0) || ctx.baking || ctx.quality === 'ref') return;
    const T = eng?.T,
      fb = eng?.mainView?.bg;
    if (!T || !fb || !T.hdr || !host.run) return;
    warmed = true;
    try {
      const w = T.hdr.width,
        h = T.hdr.height,
        fr = H.frame;
      if (!T.dcopy && eng.tbgl) {
        T.dcopy = dev.createTexture({ size: [w, h], format: 'depth32float', usage: 23 });
        T.all.push(T.dcopy);
        T.dcopyV = T.dcopy.createView();
        T.sceneCopyBG = dev.createBindGroup({
          layout: eng.tbgl,
          entries: [
            { binding: 0, resource: T.copyV },
            { binding: 1, resource: T.dcopyV },
          ],
        });
      }
      if (!T.dcopy) return;
      const near = 0.25,
        fov = 0.7,
        tgt = H.toWorld([0, fr.H * 0.4, 10]),
        eye = H.toWorld([0, fr.H * 1.2, Math.max(120, fr.H * 7)]);
      const m = viewProj(eye, tgt, fov, w / h, near),
        inv = invert(m),
        t = 20,
        dt = 1 / 60;
      const cam = { position: eye, target: tgt, fovY: (fov * 180) / Math.PI, shot: -1 },
        lens = { fovY: cam.fovY, shot: -1, exposure: 1 };
      const f = {
        t,
        dt,
        prevT: t - dt,
        reset: true,
        camPos: eye,
        width: w,
        height: h,
        outWidth: eng.w || w,
        outHeight: eng.h || h,
        frame: 0,
        sample: 0,
        age: 0,
        viewProj: m,
        prevViewProj: m,
        histDt: dt,
        histViewProj: m,
        cam,
        lens,
        views: [],
        pxScale: h / (2 * Math.tan(fov / 2)),
      };
      const e = dev.createCommandEncoder({ label: 'falls-warm' });
      const tg = {
        color: T.hdr,
        colorView: T.hdrV,
        colorCopy: T.copy,
        colorCopyView: T.copyV,
        format: 'rgba16float',
        depth: T.depth,
        depthView: T.depthV,
        velocity: T.vel,
        velocityView: T.velV,
        width: w,
        height: h,
        frameBG: fb,
        sceneBG: T.sceneBG,
        fr: f,
        lens,
        dt,
        near,
        viewProj: m,
        prevViewProj: m,
        depthCopy: T.dcopy,
        depthCopyView: T.dcopyV,
        sceneCopyBG: T.sceneCopyBG,
        depthFormat: 'depth32float',
        velocityFormat: 'rg16float',
        invViewProj: inv,
        view: {
          kind: 'main',
          camPos: eye,
          planes: [
            [0, 0, 0, 1e9],
            [0, 0, 0, 1e9],
            [0, 0, 0, 1e9],
            [0, 0, 0, 1e9],
            [0, 0, 0, 1e9],
          ],
          t,
          prevT: t - dt,
          fovY: fov,
          pxScale: f.pxScale,
          viewProj: m,
          width: w,
          height: h,
        },
        refresh: () => {
          e.copyTextureToTexture({ texture: T.hdr }, { texture: T.copy }, [w, h]);
          e.copyTextureToTexture({ texture: T.depth }, { texture: T.dcopy }, [w, h]);
        },
      };
      dev.pushErrorScope('validation');
      api.warming = true;
      try {
        host.run(e, tg);
      } finally {
        api.warming = false;
      }
      e.beginRenderPass({
        colorAttachments: [T.hdrV, T.copyV].map((view) => ({
          view,
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: [0, 0, 0, 0],
        })),
      }).end();
      e.beginRenderPass({
        colorAttachments: [{ view: T.velV, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
        depthStencilAttachment: { view: T.depthV, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      }).end();
      dev.queue.submit([e.finish()]);
      dev.popErrorScope().then(
        (err) => {
          if (err) skip('warm', err.message);
          else note('warm');
        },
        () => {},
      );
    } catch (e) {
      skip('warm', e);
    }
    L.age = 1e9;
    for (const P of parts.values()) P.seen = false;
  };
  api.parts = parts;
  api.lod = lod;
  const f0 = api.frame,
    r0 = api.refresh;
  api.frame = (enc, tg, live) => {
    try {
      return f0(enc, tg, live);
    } catch (e) {
      if (!api.broken) skip('frame', e);
      api.broken = api.off = true;
      api.tg = tg;
      cur.enc = enc;
      cur.live = live;
      return true;
    }
  };
  api.refresh = (l, F) => {
    try {
      r0(l, F);
    } catch (e) {
      skip('copy', e);
      on.copy = 0;
      F.refresh();
    }
  };
  api.dispose = () => {
    api.unslow?.();
    for (const P of parts.values()) P.splats.forEach((s) => s.free());
    owned.forEach((o) => o.destroy());
  };
  return api;
}
