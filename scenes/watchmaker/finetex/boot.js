import { chain } from './chain.js';
import { propsUse } from './props.js';
import { roomUse } from './room.js';
import { furnishUse } from './furnish.js';
import { UNIT, BINDING, ROWS } from './layout.js';

const G = globalThis;
const off = () => {
  try {
    return new URLSearchParams(G.location ? G.location.search : '').get('finetex') === '0';
  } catch (e) {
    return false;
  }
};
const ON = !off();
const P = typeof WebGL2RenderingContext === 'function' ? WebGL2RenderingContext.prototype : null;
const N = {};
const WRAPPED = [
  'attachShader',
  'useProgram',
  'getUniformLocation',
  'getProgramParameter',
  'getShaderParameter',
  'getShaderSource',
];
if (P)
  for (const k of [
    ...WRAPPED,
    'shaderSource',
    'uniform1i',
    'getUniformBlockIndex',
    'uniformBlockBinding',
    'createBuffer',
    'bindBuffer',
    'bufferData',
    'bindBufferBase',
    'getParameter',
    'linkProgram',
    'compileShader',
    'deleteBuffer',
  ])
    N[k] = P[k];

const ctxs = new WeakMap();
export function shared(gl) {
  let c = ctxs.get(gl);
  if (!c) {
    c = {
      ubo: N.createBuffer.call(gl),
      unit: Math.min(UNIT, N.getParameter.call(gl, 0x8b4d) - 1),
      bound: 0,
      failed: 0,
    };
    N.bindBuffer.call(gl, 0x8a11, c.ubo);
    N.bufferData.call(gl, 0x8a11, new Float32Array(ROWS * 4), 0x88e8);
    N.bindBuffer.call(gl, 0x8a11, null);
    N.bindBufferBase.call(gl, 0x8a11, BINDING, c.ubo);
    ctxs.set(gl, c);
  }
  return c;
}

export function rest(gl) {
  const c = ctxs.get(gl);
  if (!c) return;
  N.bindBuffer.call(gl, 0x8a11, c.ubo);
  N.bufferData.call(gl, 0x8a11, new Float32Array(ROWS * 4), 0x88e8);
  N.bindBuffer.call(gl, 0x8a11, null);
}

const shaders = new WeakMap(),
  progs = new WeakMap(),
  done = new WeakSet();
const state = { failed: 0 };
function source(gl, sh, s) {
  const { o, kind, more } = chain(s);
  if (o !== s) shaders.set(sh, { s, kind, more });
  else shaders.delete(sh);
  return N.shaderSource.call(gl, sh, o);
}

function plain(gl, sh) {
  const e = shaders.get(sh);
  if (!e) return;
  shaders.delete(sh);
  state.failed++;
  N.shaderSource.call(gl, sh, e.s);
  N.compileShader.call(gl, sh);
}
function mend(gl, p) {
  const e = progs.get(p);
  if (!e || e.ok) return;
  e.ok = true;
  if (N.getProgramParameter.call(gl, p, 0x8b82)) return;
  plain(gl, e.sh);
  progs.delete(p);
  N.linkProgram.call(gl, p);
}
const W = {
  attachShader(p, sh) {
    const e = shaders.get(sh);
    if (e) progs.set(p, { sh, kind: e.kind, more: e.more, ok: false });
    return N.attachShader.call(this, p, sh);
  },
  getShaderSource(sh) {
    const e = shaders.get(sh);
    return e ? e.s : N.getShaderSource.call(this, sh);
  },
  getShaderParameter(sh, k) {
    const v = N.getShaderParameter.call(this, sh, k);
    if (k === 0x8b81 && !v && shaders.has(sh)) {
      plain(this, sh);
      return N.getShaderParameter.call(this, sh, k);
    }
    return v;
  },
  getProgramParameter(p, k) {
    if (k !== 0x91b1 && progs.has(p)) mend(this, p);
    return N.getProgramParameter.call(this, p, k);
  },
  getUniformLocation(p, n) {
    if (progs.has(p)) mend(this, p);
    return N.getUniformLocation.call(this, p, n);
  },
  useProgram(p) {
    const e = p && !done.has(p) ? progs.get(p) : null;
    if (!e) return N.useProgram.call(this, p);
    done.add(p);
    mend(this, p);
    N.useProgram.call(this, p);
    if (!progs.has(p)) return;
    if (e.kind === 2) {
      try {
        propsUse(this, p);
      } catch (x) {
        state.failed++;
      }
      return;
    }
    if (e.kind === 3) {
      try {
        roomUse(this, p);
        if (e.more) furnishUse(this, p);
      } catch (x) {
        state.failed++;
      }
      return;
    }
    const c = shared(this),
      loc = N.getUniformLocation.call(this, p, 'ftAtlas');
    if (loc) {
      N.uniform1i.call(this, loc, c.unit);
      c.bound++;
    }
    const bi = N.getUniformBlockIndex.call(this, p, 'FtBlock');
    if (bi !== 0xffffffff) N.uniformBlockBinding.call(this, p, bi, BINDING);
  },
};
function wrapGL() {
  for (const k of WRAPPED) {
    N[k] = P[k];
    P[k] = W[k];
  }
}
G.__ft = { source, wrapGL, state, mine: (p) => progs.has(p), early: new URL('./early.js', import.meta.url) };

const HOOKS = {
  '/vlod/content/act/wood/index.js': [
    ['desc.wood = info;', 'desc.wood = info; (globalThis.__ftDense ||= {}).wood = { mat: mats.final, info };'],
  ],
  '/vlod/content/act/mat/index.js': [
    [
      'made.push(B.N, B.M);\n    mat.set({ textures: { dmN: B.N, dmT: B.M } });',
      'made.push(B.N, B.M);\n    mat.set({ textures: { dmN: B.N, dmT: B.M } }); (globalThis.__ftDense ||= {}).mat = mat;',
    ],
    [
      'made.push(gpu);',
      'made.push(gpu); (globalThis.__ftDense ||= {}).matMesh = gpu; globalThis.__ftDense.thread = L.thread; globalThis.__ftDense.sun = d;',
    ],
  ],
  '/vforge/load/probe.js': [
    [
      'native = P.shaderSource;',
      'native = function (sh, s) { return globalThis.__ft.source(this, sh, s); };\nglobalThis.__ft.wrapGL();',
    ],
  ],
  '/engine/shader.js': [
    [
      'const loc = gl.getUniformLocation(p, info.name);',
      "if (name.startsWith('ft') || name.startsWith('FtBlock')) continue;\nconst loc = gl.getUniformLocation(p, info.name);",
    ],
  ],
  '/vforge/load/hold.js': [
    [
      'O.getProgramParameter.call(gl, p, gl.ACTIVE_UNIFORMS) !== I.u.length',
      '!globalThis.__ft.mine(p) && O.getProgramParameter.call(gl, p, gl.ACTIVE_UNIFORMS) !== I.u.length',
    ],
  ],
  '/vforge/load/boot.js': [
    [
      `new Worker(new URL('./prime-work.js', globalThis.__wmBase + 'vforge/load/boot.js'),`,
      `new Worker(globalThis.__ft ? globalThis.__ft.early : new URL('./prime-work.js', globalThis.__wmBase + 'vforge/load/boot.js'),`,
    ],
  ],
  '/fast/save/start.js': [["'heavy', 'loadSave']", "'heavy', 'loadSave', 'q', 'reserve', 'k', 'budget', 'res']"]],
};
const OPTIONAL = ['/vforge/load/boot.js', '/fast/save/start.js'];
export const anchors = () =>
  Object.fromEntries(
    Object.entries(HOOKS)
      .filter(([k]) => !OPTIONAL.includes(k))
      .map(([k, v]) => [k, v.map((h) => h[0])]),
  );

export function hook(rel, src) {
  if (!ON || !HOOKS[rel]) return src;
  for (const [a, b] of HOOKS[rel]) {
    if (!src.includes(a)) continue;
    src = src.replace(a, () =>
      rel.endsWith('probe.js') ? 'native = P.shaderSource; if (globalThis.__ft) { ' + b + ' }' : b,
    );
    if (rel.endsWith('probe.js')) G.__ftHooked = true;
  }
  return src;
}

export function wrap(mount) {
  if (!ON || !P) return mount;
  if (!G.__ftHooked) {
    G.__ftHooked = true;
    N.shaderSource = P.shaderSource;
    P.shaderSource = function (sh, s) {
      return source(this, sh, s);
    };
    wrapGL();
  }
  return async function (canvas, options = {}) {
    const ctrl = await mount(canvas, options);
    try {
      await (await import('./index.js')).install(ctrl, options);
    } catch (e) {
      console.warn('[finetex] off: ' + ((e && e.message) || e));
      try {
        rest(ctrl.renderer.gl);
        ctrl.renderer.state.reset();
      } catch (x) {}
    }
    return ctrl;
  };
}
