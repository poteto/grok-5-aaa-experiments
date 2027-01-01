import { unpackSources, backend, hash } from './pack.js';
import { watch as csWatch } from './cs-work.js';
let csG = null;
const SAMPLERS = {
  0x8b5e: [0x0de1, 0],
  0x8b60: [0x8513, 0],
  0x8b5f: [0x806f, 0],
  0x8dc1: [0x8c1a, 0],
  0x8b62: [0x0de1, 1],
  0x8dc5: [0x8513, 1],
  0x8dc4: [0x8c1a, 1],
  0x8dca: [0x0de1, 2],
  0x8dcb: [0x806f, 2],
  0x8dcc: [0x8513, 2],
  0x8dcf: [0x8c1a, 2],
  0x8dd2: [0x0de1, 3],
  0x8dd3: [0x806f, 3],
  0x8dd4: [0x8513, 3],
  0x8dd7: [0x8c1a, 3],
};
const INTS = new Set([0x1404, 0x8b53, 0x8b54, 0x8b55, 0x1405, 0x8dc6, 0x8dc7, 0x8dc8]);
const STENCIL = new Set([0x88f0, 0x8cad]);
const ch = new MessageChannel();
const tick = () =>
  new Promise((r) => {
    ch.port1.onmessage = () => r();
    ch.port2.postMessage(0);
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function context() {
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
  ])
    gl.getExtension(x);
  return gl;
}

let ptO = null,
  ptS = null,
  ptT = null,
  ptJ = null,
  ptP = null,
  ptMore = [],
  ptWait = null,
  ptQueue = [];
async function ptLoad(o) {
  ptO = o;
  globalThis.__wmBase = o.base;
  const get = (u) => (u ? import(u).catch(() => null) : null);
  const [a, b, c, d] = await Promise.all([get(o.room), get(o.close), get(o.join), get(o.pairs)]);
  ptS = (a && a.splice) || null;
  ptT = (b && b.splice) || null;
  ptJ = c;
  ptP = d;
}
const ptJob = (e) => ({ g: 0, u: 0, ...e, p: null, pt: 1 });
function ptTwins(L) {
  if (!ptT || !ptO) return [];
  try {
    const F = [],
      X = [];
    for (const j of L) {
      const n = ptO.names[j.k];
      if (!n || !j.d || !j.d.length) continue;
      const fine = n.endsWith('#'),
        name = fine ? n.slice(0, -1) : n;
      let fs = null;
      try {
        fs = ptT(j.fs, name + ':');
      } catch (e) {
        fs = null;
      }
      if (!fs || (fine && ptJ && ptJ.plainCoord(fs))) continue;
      (fine ? X : F).push({ j, vs: j.vs, fs, name });
    }
    const G = (ptJ ? ptJ.join(F) : F.map((e, i) => ({ fs: e.fs, members: [i] }))).map((g) => ({
      fs: g.fs,
      j: F[g.members[0]].j,
    }));
    for (const e of X) G.push({ fs: e.fs, j: e.j });
    return G.map(({ fs, j }) =>
      ptJob({ k: 'pt:' + j.k, vs: j.vs, fs, d: [j.d[0]], ms: Math.round((j.ms || 600) * 0.8) }),
    );
  } catch (e) {
    return [];
  }
}
function ptPairs(L) {
  if (!ptP || !ptS) return;
  for (const { a, b, fs } of ptP.pairs(
    L.filter((j) => !j.pt),
    (f) => ptS(f) !== f,
    true,
  )) {
    a.vs = ptP.tag(a.vs, 0);
    b.vs = ptP.tag(b.vs, 1);
    a.fs = b.fs = fs;
  }
}

const ptRest = (L) => {
  for (const j of L)
    if (
      !j.pt &&
      j.vs.includes('vfk = 1;') &&
      (j.fs.includes('if(vfk==1)return far;') || j.fs.includes('if(vfk==0)return '))
    )
      j.over = true;
};
function link(gl, e) {
  const sh = (t, s) => {
    const h = gl.createShader(t);
    gl.shaderSource(h, s);
    gl.compileShader(h);
    return h;
  };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, e.vs));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, ptS ? ptS(e.fs) : e.fs));
  gl.linkProgram(p);
  return p;
}
function primer(gl) {
  const fbs = new Map(),
    texs = new Map();
  const tex = (target, fmt, n, cmp) => {
    const t = gl.createTexture();
    gl.bindTexture(target, t);
    if (target === gl.TEXTURE_2D || target === gl.TEXTURE_CUBE_MAP) gl.texStorage2D(target, 1, fmt, n, n);
    else gl.texStorage3D(target, 1, fmt, n, n, 1);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    if (cmp) {
      gl.texParameteri(target, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(target, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    }
    return t;
  };
  const dummy = (type) => {
    if (texs.has(type)) return texs.get(type);
    const [tg, k] = SAMPLERS[type];
    const t = tex(tg, [gl.RGBA8, gl.DEPTH_COMPONENT32F, gl.RGBA32I, gl.RGBA32UI][k], 1, k === 1);
    texs.set(type, t);
    return t;
  };
  const fb = (fmts, depth) => {
    const k = fmts.join(',') + ':' + depth;
    if (fbs.has(k)) return fbs.get(k);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    const bufs = [];
    fmts.forEach((fmt, i) => {
      if (!fmt) {
        bufs.push(gl.NONE);
        return;
      }
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, tex(gl.TEXTURE_2D, fmt, 4), 0);
      bufs.push(gl.COLOR_ATTACHMENT0 + i);
    });
    if (depth)
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        STENCIL.has(depth) ? gl.DEPTH_STENCIL_ATTACHMENT : gl.DEPTH_ATTACHMENT,
        gl.TEXTURE_2D,
        tex(gl.TEXTURE_2D, depth, 4),
        0,
      );
    gl.drawBuffers(bufs.length ? bufs : [gl.NONE]);
    const first = fmts.findIndex((x) => x);
    gl.readBuffer(first < 0 ? gl.NONE : gl.COLOR_ATTACHMENT0 + first);
    if (csG) csG.target(f);
    fbs.set(k, f);
    return f;
  };
  const buf = (target, data) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  };
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vb = buf(gl.ARRAY_BUFFER, new Float32Array(256)),
    ib = buf(gl.ARRAY_BUFFER, new Uint16Array(256));
  buf(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(4));
  const ub = buf(gl.UNIFORM_BUFFER, 65536);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ub);
  const f4 = new Float32Array(4),
    u4 = new Uint8Array(4),
    i4 = new Int32Array(4),
    q4 = new Uint32Array(4);
  const wait = () => {
    const type = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE),
      fmt = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_FORMAT);
    if (!type) {
      const e = gl.getError();
      if (csG && e !== gl.INVALID_OPERATION && e !== gl.INVALID_ENUM) csG.saw(e);
      return;
    }
    if (type === gl.FLOAT || type === gl.HALF_FLOAT || type === 0x8c3b || type === 0x8c3e)
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, f4);
    else if (fmt === gl.RGBA_INTEGER || fmt === gl.RED_INTEGER || fmt === gl.RG_INTEGER) {
      if (type === gl.INT || type === gl.SHORT || type === gl.BYTE)
        gl.readPixels(0, 0, 1, 1, gl.RGBA_INTEGER, gl.INT, i4);
      else gl.readPixels(0, 0, 1, 1, gl.RGBA_INTEGER, gl.UNSIGNED_INT, q4);
    } else gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, u4);
  };
  const ready = new Map();
  return (p, d) => {
    gl.useProgram(p);
    let units = ready.get(p);
    if (!units) {
      ready.set(p, (units = []));
      const nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < nu; i++) {
        const u = gl.getActiveUniform(p, i),
          S = SAMPLERS[u.type];
        if (!S) continue;
        const loc = gl.getUniformLocation(p, u.name);
        if (!loc) continue;
        const a = [];
        for (let k = 0; k < u.size; k++) {
          a.push(units.length);
          units.push(u.type);
        }
        gl.uniform1iv(loc, a);
      }
      const nb = gl.getProgramParameter(p, gl.ACTIVE_UNIFORM_BLOCKS);
      for (let i = 0; i < nb; i++) gl.uniformBlockBinding(p, i, 0);
    }
    const f = d.c ? fb(d.c, d.z || 0) : null;
    units.forEach((type, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(SAMPLERS[type][0], dummy(type));
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.viewport(0, 0, 4, 4);
    if (d.t) gl.enable(gl.DEPTH_TEST);
    else gl.disable(gl.DEPTH_TEST);
    gl.depthFunc(gl.ALWAYS);
    gl.depthMask(true);
    if (d.b) {
      gl.enable(gl.BLEND);
      gl.blendEquationSeparate(d.b[0], d.b[1]);
      gl.blendFuncSeparate(d.b[2], d.b[3], d.b[4], d.b[5]);
    } else gl.disable(gl.BLEND);
    gl.bindVertexArray(vao);
    for (let i = 0; i < 16; i++) gl.disableVertexAttribArray(i);
    if (d.a)
      for (const [l, size, type, norm, intg, div] of d.a) {
        gl.enableVertexAttribArray(l);
        gl.bindBuffer(gl.ARRAY_BUFFER, intg ? ib : vb);
        if (intg) gl.vertexAttribIPointer(l, size, type, 0, 0);
        else gl.vertexAttribPointer(l, size, type, !!norm, 0, 0);
        gl.vertexAttribDivisor(l, div || 0);
      }
    else {
      const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
      for (let i = 0; i < na; i++) {
        const a = gl.getActiveAttrib(p, i),
          l = gl.getAttribLocation(p, a.name);
        if (l < 0) continue;
        const cols = a.type === gl.FLOAT_MAT4 ? 4 : a.type === gl.FLOAT_MAT3 ? 3 : 1;
        for (let c = 0; c < cols; c++) {
          gl.enableVertexAttribArray(l + c);
          gl.vertexAttribDivisor(l + c, 0);
          if (INTS.has(a.type)) {
            gl.bindBuffer(gl.ARRAY_BUFFER, ib);
            gl.vertexAttribIPointer(l + c, 4, gl.UNSIGNED_SHORT, 0, 0);
          } else {
            gl.bindBuffer(gl.ARRAY_BUFFER, vb);
            gl.vertexAttribPointer(l + c, 4, gl.FLOAT, false, 0, 0);
          }
        }
      }
    }
    const mode = d.m ?? gl.TRIANGLES,
      n = mode === gl.POINTS ? 1 : mode === gl.LINES || mode === gl.LINE_STRIP ? 2 : 3;
    if (d.e) gl.drawElements(mode, n, d.e, 0);
    else gl.drawArrays(mode, 0, n);
    wait();
  };
}
let gl = null,
  draw = null,
  jobs = [],
  go = false,
  held = false,
  stop = false,
  running = false,
  wake = null,
  opt = {};
let spent = 0,
  limit = Infinity,
  done = 0,
  fed = false,
  more = false,
  until = Infinity;
let spare = 0,
  pace = 1,
  seenA = 0,
  seenB = 0,
  from = 0;

const COLD_MS = 180;
let cold = 0,
  sensing = false;
function coldOrder() {
  const rest = jobs.filter((j) => j.g === 2),
    work = jobs.filter((j) => j.g === 0).sort((a, b) => (b.ms || 0) - (a.ms || 0));
  for (const j of rest) j.g = 1;
  jobs = [...jobs.filter((j) => j.g === 1), ...work];
}
async function sense() {
  let j = null;
  for (const q of jobs) if (q.g === 0 && (!j || (q.ms || 0) > (j.ms || 0))) j = q;
  if (!j || !gl.getExtension('KHR_parallel_shader_compile')) return;
  j.p = link(gl, j);
  j.early = true;
  gl.flush();
  const t = performance.now();
  while (!stop && !gl.getProgramParameter(j.p, 0x91b1)) {
    if (cold < 0) return;
    if (performance.now() - t >= COLD_MS) {
      cold = 1;
      coldOrder();
      postMessage({ cold: 1 });
      return;
    }
    await sleep(4);
  }
}
const cost = (q) => (q.ms === undefined ? 300 : q.ms <= 20 ? 200 : Math.max(q.ms * 1.8, 100));
const t0 = performance.now(),
  ms = () => Math.round(performance.now() - t0);
const poke = () => {
  if (wake) {
    const w = wake;
    wake = null;
    w();
  }
};
const idle = () =>
  new Promise((r) => {
    wake = r;
  });
function ready() {
  if (!gl) {
    gl = context();
    if (gl) {
      draw = primer(gl);
      csG = csWatch(gl, opt);
    }
  }
  return !!gl;
}
async function loop() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      if (stop) break;
      if (csG) csG.alive();
      const ahead = fed ? opt.ahead || 12 : 6,
        moreAt = opt.moreAt ?? 6;
      const left = [];
      let any = false;
      for (const j of jobs) {
        if (j.g === 0) {
          if (j.over) continue;
          left.push(j);
          if (j.p || left.length > ahead) continue;
        } else if (j.p || !fed || (j.g === 2 && !more && done < moreAt)) continue;
        j.p = link(gl, j);
        any = true;
      }
      if (any) gl.flush();
      if (!left.length) {
        if (fed) {
          if (!more) {
            more = true;
            continue;
          }
          break;
        }
        await idle();
        continue;
      }
      if (!go || spent >= limit) {
        await idle();
        continue;
      }
      if (from > performance.now()) {
        await Promise.race([idle(), sleep(from - performance.now())]);
        wake = null;
        continue;
      }
      let j = left.find((q, i) => q.p && (cold || !q.early || i <= ahead) && gl.getProgramParameter(q.p, 0x91b1));
      if (!j) {
        await sleep(5);
        continue;
      }
      if (until < Infinity) {
        let rest = 0;
        if (spare > 0) for (const q of left) if (q.u === 2) rest += cost(q) * pace;
        const room = until - performance.now(),
          fits = (q) => cost(q) * pace < room + (spare > 0 ? 0 : 150) && !(q.u === 2 && rest < spare);
        if (!fits(j)) {
          const F = left.filter((q) => q.p && fits(q));
          j = F.find((q) => gl.getProgramParameter(q.p, 0x91b1));
          if (!j && F.length) {
            await sleep(10);
            continue;
          }
        }
        if (!j) {
          await idle();
          continue;
        }
      } else if (spare > 0 && j.u === 2) {
        let rest = 0;
        for (const q of left) if (q.u === 2) rest += cost(q) * pace;
        if (rest < spare) {
          await idle();
          continue;
        }
      }
      j.over = true;
      done++;
      const a = performance.now();
      csG.job(j.k);
      if (gl.getProgramParameter(j.p, gl.LINK_STATUS))
        for (const d of j.d) {
          const t = performance.now();
          draw(j.p, d);
          csG.drew(performance.now() - t);
        }
      csG.alive();
      csG.job('');
      const c = performance.now() - a;
      spent += c;
      if (j.ms > 60) {
        seenA += c;
        seenB += cost(j);
        pace = Math.min(2.5, Math.max(0.5, (seenA + 1500) / (seenB + 1500)));
      }
      postMessage({ k: j.k, ms: Math.round(c), at: ms() });
      await tick();
    }
    postMessage({ end: ms(), done, ...(csG ? csG.note() : {}) });
  } catch (e) {
    if (csG && csG.live) {
      const why = csG.why(e);
      postMessage({ end: ms(), fail: why, cs: 1, ...csG.note() });
    } else postMessage({ end: ms(), fail: String(e && e.message) });
  }
}
const text = (u) =>
  fetch(u).then(
    (r) => (r.ok ? r.text() : ''),
    () => '',
  );
async function boot(m) {
  try {
    if (!ready()) {
      postMessage({ up: false });
      return;
    }
    postMessage({ up: true });
    if (ptWait) await ptWait;
    if (!m.srcB64 && !m.src) return;
    let ab;
    if (m.srcB64) {
      ab = Uint8Array.from(atob(m.srcB64), (c) => c.charCodeAt(0)).buffer;
    } else {
      const r = await fetch(m.src);
      if (!r.ok) return;
      ab = await r.arrayBuffer();
    }
    const P = await unpackSources(ab);
    if (P.backend !== backend(gl)) return;
    const G = Object.entries(P.guards || {});
    const got = await Promise.all(G.map(([f]) => text(new URL(f, m.root).href)));
    if (fed || stop) return;
    if (G.some(([, h], i) => hash(got[i]) !== h)) {
      postMessage({ early: 0 });
      return;
    }
    jobs = P.jobs.map((j) => ({ ...j, p: null }));
    if (ptO) {
      jobs = [...jobs, ...ptTwins(jobs), ...ptMore];
      ptPairs(jobs);
      ptRest(jobs);
    }
    limit = P.limit || 3000;
    go = !held;
    postMessage({ early: jobs.length, at: ms() });
    if (m.sense) {
      sensing = true;
      try {
        await sense();
      } catch (e) {}
      sensing = false;
    }
    loop();
  } catch (e) {
    postMessage({ early: 0 });
  }
}
onmessage = ({ data: m }) => {
  if (m.boot && m.pt)
    ptWait = ptLoad(m.pt)
      .catch(() => {})
      .then(() => {
        ptWait = null;
        const Q = ptQueue;
        ptQueue = [];
        for (const d of Q) onmessage({ data: d });
      });
  else if (ptWait) {
    ptQueue.push(m);
    return;
  }
  if (m.ptMore) {
    if (ptO && !ptMore.length) {
      ptMore = m.ptMore.map(ptJob);
      if (jobs.length) {
        jobs.push(...ptMore);
        if (cold > 0) coldOrder();
        poke();
      }
    }
    return;
  }
  if (m.opt) {
    opt = m.opt;
    if (csG) csG.set(opt.cs);
  }
  if (m.boot) {
    if (m.held) {
      held = true;
      go = false;
    }
    boot(m);
    return;
  }
  if (m.stop) {
    stop = true;
    poke();
    if (!running) postMessage({ end: ms(), done });
    return;
  }
  if (m.skip && m.skip.length) {
    const S = new Set(m.skip);
    for (const j of jobs) if (S.has(j.k)) j.over = true;
  }
  if (m.go !== undefined) {
    go = !!m.go;
    held = !go;
    from = go && m.delay ? performance.now() + m.delay : 0;
    until = go && m.span ? performance.now() + (m.delay || 0) + m.span : Infinity;
    if (m.spare !== undefined) spare = m.spare;
    poke();
  }
  if (m.list) {
    if (!ready()) {
      postMessage({ end: 0, fail: 'no context' });
      return;
    }
    const had = new Map(jobs.map((j) => [j.k, j]));
    let same = 0;
    jobs = m.list.map((e) => {
      const o = had.get(e.k);
      if (o && o.vs === e.vs && o.fs === e.fs) {
        same++;
        o.g = e.g;
        o.d = e.d;
        o.ms = e.ms;
        o.u = e.u;
        return o;
      }
      return { ...e, p: null };
    });
    let extra = 0;
    for (const o of had.values())
      if (o.x && m.extra && m.extra.includes(o.k)) {
        extra++;
        o.u = m.spare > 0 ? 2 : 0;
        let i = jobs.findIndex((q) => q.g === 2 || (o.cs && q.g === 0 && q.u === o.u && (q.ms || 0) < (o.ms || 0)));
        if (i < 0) i = jobs.length;
        jobs.splice(i, 0, o);
      }
    if (ptO) {
      if (!had.size) ptPairs(jobs);
      ptRest(jobs);
      for (const t of [...ptTwins(jobs), ...ptMore]) {
        const o = had.get(t.k);
        jobs.push(o && o.fs === t.fs ? o : t);
      }
    }
    fed = true;
    limit = Infinity;
    postMessage({ same, extra });
    if (!m.sense) cold = -1;
    else if (cold > 0) coldOrder();
    if (!sensing) {
      poke();
      loop();
    }
  }
};
