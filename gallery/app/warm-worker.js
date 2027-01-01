const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LIMIT_MS = 90000;
const GIVE_UP = 12;

async function read(url) {
  const at = new URL(url, new URL('../', self.location.href));
  if (at.origin !== self.location.origin) throw new Error('unknown shaders');
  const r = await fetch(at.href, { credentials: 'same-origin' });
  if (!r.ok) throw new Error(`${r.status} loading shaders`);
  const M = await r.json();
  if (M.v !== 1) throw new Error('unknown recording');
  return M;
}

const going = (job) => !job.stop && performance.now() - job.t0 < LIMIT_MS;
function todo(job, list) {
  const taken = new Set();
  let from = 0;
  return () => {
    if (job.along && !job.rewound) {
      job.rewound = true;
      from = 0;
    }
    for (let i = from; i < list.length; i++) {
      if (taken.has(i) || job.finished.has(i) || (list[i].h && !job.along)) continue;
      taken.add(i);
      from = i + 1;
      return i;
    }
    from = list.length;
    return -1;
  };
}
const CRASH = /XPC_ERROR_CONNECTION|MTLCompiler|compiler service|out of memory/i;
function fail(job, e) {
  job.st.failed++;
  const said = String((e && e.message) || e).slice(0, 200);
  job.st.error ||= said;
  if ((e && e.reason === 'internal') || CRASH.test(said)) {
    job.lost = true;
    throw new Error(said);
  }
  if (job.st.failed >= GIVE_UP && job.st.failed > job.st.done)
    throw new Error(`shaders do not fit this device: ${job.st.error}`);
}

async function openGpu(job) {
  const M = job.M;
  const a = navigator.gpu && (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }));
  if (!a) throw new Error('no WebGPU adapter');
  const info = a.info || {};
  if (a.isFallbackAdapter || info.isFallbackAdapter || /swiftshader/i.test(`${info.architecture} ${info.description}`))
    throw new Error('software adapter');
  if (M.vendor && info.vendor !== M.vendor) throw new Error('recorded on another kind of GPU');
  const requiredLimits = {};
  for (const k in M.limits)
    if (a.limits[k] !== undefined)
      requiredLimits[k] = k.startsWith('min') ? Math.max(M.limits[k], a.limits[k]) : Math.min(M.limits[k], a.limits[k]);
  const dev = await a.requestDevice({ requiredFeatures: M.features.filter((f) => a.features.has(f)), requiredLimits });
  dev.addEventListener('uncapturederror', (e) => e.preventDefault());
  dev.lost.then((i) => {
    if (i.reason !== 'destroyed') {
      job.lost = true;
      job.stop = true;
    }
  });
  return dev;
}

async function runGpu(job, width) {
  const M = job.M,
    dev = await openGpu(job);
  const mods = new Map(),
    lays = new Map(),
    views = new Map();
  const memo = (m, k, make) => {
    let v = m.get(k);
    if (v === undefined) m.set(k, (v = make()));
    return v;
  };
  const build = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(build);
    if (v.$m !== undefined) return memo(mods, v.$m, () => dev.createShaderModule({ code: M.codes[v.$m] }));
    if (v.$l !== undefined) return memo(lays, v.$l, () => dev.createPipelineLayout(build(M.layouts[v.$l])));
    if (v.$b) return memo(lays, JSON.stringify(v.$b), () => dev.createBindGroupLayout(build(v.$b)));
    if (v.$p) return dev.createPipelineLayout(build(v.$p));
    const o = {};
    for (const k in v) o[k] = build(v[k]);
    return o;
  };
  const view = (format, n, slot) =>
    memo(views, `${format} ${n} ${slot}`, () =>
      dev
        .createTexture({ size: [4, 4], format, sampleCount: n, usage: GPUTextureUsage.RENDER_ATTACHMENT })
        .createView(),
    );
  // Drivers finish a render pipeline when it is first bound to targets of its formats.
  const bind = (pipe, d) => {
    const n = d.multisample?.count || 1,
      z = d.depthStencil?.format;
    const desc = {
      colorAttachments: Array.from(d.fragment?.targets || [], (t, i) =>
        t ? { view: view(t.format, n, i), loadOp: 'clear', storeOp: 'discard' } : null,
      ),
    };
    if (z) {
      const a = (desc.depthStencilAttachment = { view: view(z, n, 'z') });
      if (z.includes('depth')) Object.assign(a, { depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' });
      if (z.includes('stencil'))
        Object.assign(a, { stencilClearValue: 0, stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
    }
    if (!z && !desc.colorAttachments.some(Boolean)) return false;
    const e = dev.createCommandEncoder(),
      p = e.beginRenderPass(desc);
    p.setPipeline(pipe);
    p.end();
    dev.queue.submit([e.finish()]);
    return true;
  };
  const queue = [];
  let binding = null,
    unfit = null;
  const pump = () => {
    if (binding) return;
    binding = (async () => {
      await null;
      while (queue.length && !job.stop) {
        const batch = queue.splice(0, job.along ? 4 : 1);
        let n = 0;
        for (const [, pipe, d] of batch) {
          try {
            if (bind(pipe, d)) n++;
          } catch {}
        }
        if (n) {
          await dev.queue.onSubmittedWorkDone().catch(() => {});
          job.st.bound += n;
        }
        for (const [i] of batch) job.finished.add(i);
        job.tell();
      }
      binding = null;
    })();
  };
  const take = todo(job, M.pipes);
  try {
    await Promise.all(
      Array.from({ length: width }, async () => {
        while (going(job) && !unfit) {
          while (queue.length > (job.along ? 16 : 4) && going(job)) await sleep(20);
          const i = going(job) ? take() : -1;
          if (i < 0) break;
          const e = M.pipes[i];
          try {
            const d = build(e.d);
            const pipe = await (d.compute ? dev.createComputePipelineAsync(d) : dev.createRenderPipelineAsync(d));
            job.st.done++;
            if (!d.compute && e.b) {
              queue.push([i, pipe, d]);
              pump();
            } else job.finished.add(i);
          } catch (x) {
            job.finished.add(i);
            try {
              fail(job, x);
            } catch (y) {
              unfit = y;
            }
          }
          job.tell();
        }
      }),
    );
    while (binding) await binding;
    if (unfit) throw unfit;
  } finally {
    dev.destroy();
  }
}

function context(exts = []) {
  const gl = new OffscreenCanvas(4, 4).getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
    desynchronized: false,
  });
  if (!gl) return null;
  for (const x of [
    'KHR_parallel_shader_compile',
    'EXT_color_buffer_float',
    'EXT_color_buffer_half_float',
    'EXT_float_blend',
    'OES_texture_float_linear',
    ...exts,
  ])
    if (!/lose_context/i.test(x)) gl.getExtension(x);
  return gl;
}

function link(gl, M, e) {
  const p = gl.createProgram();
  for (const [t, c] of [
    [gl.VERTEX_SHADER, e.v],
    [gl.FRAGMENT_SHADER, e.f],
  ]) {
    const h = gl.createShader(t);
    gl.shaderSource(h, M.codes[c]);
    gl.compileShader(h);
    gl.attachShader(p, h);
    gl.deleteShader(h);
  }
  if (e.tf) gl.transformFeedbackVaryings(p, e.tf[0], e.tf[1]);
  for (const [i, n] of e.al || []) gl.bindAttribLocation(p, i, n);
  gl.linkProgram(p);
  return p;
}

function glName(gl) {
  const x = gl.getExtension('WEBGL_debug_renderer_info');
  return String(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
}
function glVendor(gl) {
  const s = glName(gl);
  const m = /ANGLE \(([^,]*), (ANGLE \w+ Renderer|[^,(]*)/.exec(s);
  return m ? `${m[1]}/${m[2].trim()}` : s;
}

async function runGl(job, width) {
  const M = job.M,
    gl = context(M.exts || []);
  if (!gl) throw new Error('no WebGL2 context');
  try {
    if (/swiftshader/i.test(glName(gl)) || (M.vendor && M.vendor !== glVendor(gl)))
      throw new Error('recorded on another kind of driver');
    const ext = gl.getExtension('KHR_parallel_shader_compile');
    const take = todo(job, M.gl);
    const flying = [];
    while (going(job)) {
      let any = false;
      while (flying.length < width * 2) {
        const i = take();
        if (i < 0) break;
        flying.push({ i, p: link(gl, M, M.gl[i]) });
        any = true;
      }
      if (!flying.length) break;
      if (any) gl.flush();
      if (gl.isContextLost()) {
        job.lost = true;
        return;
      }
      const k = flying.findIndex((f) => !ext || gl.getProgramParameter(f.p, ext.COMPLETION_STATUS_KHR));
      if (k < 0) {
        await sleep(8);
        continue;
      }
      const { i, p } = flying.splice(k, 1)[0];
      job.finished.add(i);
      if (gl.getProgramParameter(p, gl.LINK_STATUS)) {
        job.st.done++;
        gl.deleteProgram(p);
        job.tell();
        await sleep(0);
      } else fail(job, gl.getProgramInfoLog(p));
    }
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

const jobs = new Map();
let cur = null,
  chain = Promise.resolve();

function report(job, state) {
  job.told = performance.now();
  self.postMessage({ url: job.url, state, ...job.st, ms: Math.round(job.told - job.t0) });
}

async function run(job) {
  if (job.stop) return;
  job.t0 = performance.now();
  try {
    job.M ||= await read(job.url);
    job.st.total = (job.M.pipes || job.M.gl).length;
    report(job, 'running');
    let was;
    do {
      was = job.along;
      job.rewound = false;
      if (going(job)) await (job.M.api === 'webgpu' ? runGpu(job, 6) : runGl(job, job.along ? 4 : 3));
    } while (job.along && !was && going(job));
    if (job.lost) {
      job.over = 'lost';
      report(job, 'lost');
    } else if (job.stop) report(job, 'halted');
    else {
      if (job.along || job.finished.size >= job.st.total) {
        job.over = 'done';
        job.M = null;
      }
      report(job, 'done');
    }
  } catch (e) {
    job.st.error = String((e && e.message) || e).slice(0, 200);
    job.over = job.lost ? 'lost' : 'failed';
    job.M = null;
    report(job, job.over);
  }
}

self.onmessage = ({ data: m }) => {
  if (cur && cur.url === m.warm) {
    if (m.along) cur.along = cur.wantAlong = true;
    return;
  }
  if (cur) {
    cur.stop = true;
    cur = null;
  }
  if (!m.warm) return;
  let job = jobs.get(m.warm);
  if (!job) {
    jobs.set(
      m.warm,
      (job = {
        url: m.warm,
        finished: new Set(),
        told: 0,
        t0: performance.now(),
        st: { total: 0, done: 0, bound: 0, failed: 0 },
      }),
    );
    job.tell = () => {
      if (!job.stop && performance.now() - job.told > 200) report(job, 'running');
    };
  }
  if (job.over) {
    report(job, job.over);
    return;
  }
  cur = job;
  job.wantAlong = !!m.along;
  const turn = (job.turn = (job.turn || 0) + 1);
  chain = chain.then(async () => {
    if (cur !== job || job.turn !== turn || job.over) return;
    job.stop = false;
    job.along = job.wantAlong;
    await run(job);
    if (cur === job && job.turn === turn) cur = null;
  });
};
