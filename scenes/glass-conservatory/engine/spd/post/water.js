import { shader } from '../../gpu.js';

function planes(M, out) {
  for (let i = 0; i < 5; i++) {
    const row = i >> 1,
      sg = i & 1 ? -1 : 1;
    for (let k = 0; k < 4; k++) out[i * 4 + k] = M[k * 4 + 3] + (i < 4 ? sg * M[k * 4 + row] : 0);
    const l = Math.hypot(out[i * 4], out[i * 4 + 1], out[i * 4 + 2]) || 1;
    for (let k = 0; k < 4; k++) out[i * 4 + k] /= l;
  }
  return out;
}
function boxSeen(P, lo, hi, pad) {
  for (let i = 0; i < 20; i += 4) {
    const x = P[i] > 0 ? hi[0] + pad : lo[0] - pad,
      y = P[i + 1] > 0 ? hi[1] + pad : lo[1] - pad,
      z = P[i + 2] > 0 ? hi[2] + pad : lo[2] - pad;
    if (P[i] * x + P[i + 1] * y + P[i + 2] * z + P[i + 3] < 0) return false;
  }
  return true;
}

function anySeen(P, r, A, n, stride, stretch = 9, axis = false) {
  const F = r.frameData,
    pxk = 2 / (Math.abs(F[21]) * r.h || 1);
  for (let i = 0, o = 0; i < n; i++, o += stride) {
    const x = A[o],
      y = A[o + 1],
      z = A[o + 2];
    const dist = Math.hypot(x - F[136], y - F[137], z - F[138]);
    let rad = 0.03 + stretch * Math.max(Math.abs(A[o + 3]) * 1.5, dist * pxk);
    if (axis) rad += Math.hypot(A[o + 4], A[o + 5], A[o + 6]);
    let seen = true;
    for (let k = 0; k < 20; k += 4)
      if (P[k] * x + P[k + 1] * y + P[k + 2] * z + P[k + 3] < -rad) {
        seen = false;
        break;
      }
    if (seen) return true;
  }
  return false;
}

function dropsSeen(r, A, n, stride, grow) {
  const F = r.frameData,
    fx = F[16],
    fy = F[21],
    jx = F[24],
    jy = F[25],
    k = 2 / (fy * F[177]);
  if (!(k > 0) || !(fx > 0)) return true;
  for (let i = 0, o = 0; i < n; i++, o += stride) {
    const x = A[o],
      y = A[o + 1],
      z = A[o + 2],
      rad = A[o + 3];
    const d = -(F[2] * x + F[6] * y + F[10] * z + F[14]);
    if (d < 0.099 || rad <= 0) continue;
    const px = d * k,
      e = 8.1 * Math.max(rad * grow, px * 0.8) + 2 * px;
    const cx = fx * (F[0] * x + F[4] * y + F[8] * z + F[12]) - jx * d,
      cy = fy * (F[1] * x + F[5] * y + F[9] * z + F[13]) - jy * d;
    if (Math.abs(cx) - e * fx > d || Math.abs(cy) - e * fy > d) continue;
    return true;
  }
  return false;
}

function split(TUBE, NL, NR) {
  const v0 = TUBE.indexOf('@vertex fn vs('),
    v1 = TUBE.indexOf('struct FO');
  if (v0 < 0 || v1 < v0) return null;
  let vs = TUBE.slice(v0, v1);
  const tau = /let f = f32\(ring\) \/ [\d.]+;\s*let T = S\.o\.w \+ [\d.]+;\s*let tau = [^;]+;/.exec(vs);
  const dt = /let dt = [^;]+;/.exec(vs);
  const vis = /let vis = ([^;]+);/.exec(vs);
  const amb = 'probeAmbientMean(s.c).rgb';
  const need = ['let s = shape(S, tau, t);', 'let s0 = shape(S, tau - dt, t); let s1 = shape(S, tau + dt, t);', amb];
  if (!tau || !dt || !vis || !need.every((n) => vs.includes(n))) return null;
  const head = TUBE.slice(0, v0),
    R = NL + 1;
  const decl = `struct SpdRing { s: SH, s0: SH, s1: SH, l: vec4f };\n`;
  const comp =
    head +
    decl +
    `@group(1) @binding(6) var<storage, read_write> spdRings: array<SpdRing>;
@compute @workgroup_size(64) fn spdMain(@builtin(global_invocation_id) id: vec3u) {
  let ring = id.x; let ii = id.y; if (ring >= ${R}u) { return; }
  let t = F.camPos.w; let S = SS[ii];
  ${tau[0]} ${dt[0]}
  let s = shape(S, tau, t);
  spdRings[ii * ${R}u + ring] = SpdRing(s, shape(S, tau - dt, t), shape(S, tau + dt, t), vec4f(${amb}, ${vis[1]}));
}`;
  vs = vs
    .replace(need[0], `let spdI = ii * ${R}u + ring; let s = spdRings[spdI].s; let spdL = spdRings[spdI].l;`)
    .replace(need[1], 'let s0 = spdRings[spdI].s0; let s1 = spdRings[spdI].s1;')
    .replace(vis[0], 'let vis = spdL.w;')
    .replace(amb, 'spdL.rgb');
  const draw =
    head + decl + `@group(1) @binding(6) var<storage, read> spdRings: array<SpdRing>;\n` + vs + TUBE.slice(v1);
  return { comp, draw };
}

function layoutSize(src, name) {
  const m = new RegExp(`struct ${name} \\{([^}]*)\\}`).exec(src);
  if (!m) return null;
  let off = 0,
    al = 4;
  for (const f of m[1].split(',')) {
    const t = f.split(':')[1]?.trim();
    if (!t) continue;
    const [a, s] =
      t === 'f32'
        ? [4, 4]
        : t === 'vec2f'
          ? [8, 8]
          : t === 'vec3f'
            ? [16, 12]
            : t === 'vec4f'
              ? [16, 16]
              : layoutSize(src, t) || [0, 0];
    if (!a) return null;
    off = Math.ceil(off / a) * a + s;
    al = Math.max(al, a);
  }
  return [al, Math.ceil(off / al) * al];
}

function bounds(pour, E) {
  const K = pour.tune,
    list = [],
    wid = Math.max(1, K.width),
    rgh = Math.max(1, K.rough),
    wan = Math.max(0, K.wander);
  const lean = 0.13 * wan;
  for (const s of pour.strands) {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9],
      ts = [-(s.lead || 0)];
    for (let i = 0; i <= 8; i++) ts.push((s.T * i) / 8);
    if (s.v0[1] > 0) ts.push(Math.min(s.T, s.v0[1] / 9.81));
    for (const t of ts) {
      const g = 4.905 * Math.max(t, 0) ** 2,
        p = [s.from[0] + s.v0[0] * t, s.from[1] + s.v0[1] * t - g, s.from[2] + s.v0[2] * t];
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], p[k]);
        hi[k] = Math.max(hi[k], p[k]);
      }
    }
    const drift = 1.6 * Math.hypot(s.drift?.[0] || 0, s.drift?.[2] || 0) * s.T * (1 - (s.em || 0));
    const thick = 2.5 * Math.max(s.w0 || 0, (s.r || 0) * wid, s.th0 || 0) + (s.flare || 0) * rgh;
    const kick = 0.24 * Math.max(1, 1 + 1.2 * K.live) * 0.55 * s.T;
    const pad = 0.08 + (1.5 * (s.sway || 0) + lean) * s.T + drift + thick + kick;
    list.push([lo.map((v) => v - pad), hi.map((v) => v + pad)]);
  }
  for (let i = 20; i < 28; i += 4)
    if (pour.u[i + 3] > 0) {
      const c = [pour.u[i], pour.u[i + 1], pour.u[i + 2]],
        e = 0.3 * Math.max(1, pour.u[i + 3]);
      list.push([c.map((v) => v - e), c.map((v) => v + e)]);
    }
  const seen = new Set();
  for (let i = 0; E && i + 15 < E.length; i += 16) {
    if (E[i + 9] < 0.5) continue;
    const key = [E[i], E[i + 1], E[i + 2], E[i + 4], E[i + 5]].join();
    if (seen.has(key)) continue;
    seen.add(key);
    const per = E[i + 15] === 1 ? 1.6 : E[i + 3];
    const up = E[i + 5] * 1.05 * (0.7 + 0.45 * (1.2 + 0.4 * Math.max(0, K.burst)));
    const life = Math.min((2 * up) / 9.81, per),
      reach = E[i + 4] * 1.15 * life + 0.05 + (E[i + 6] || 0);
    const x = E[i],
      y = E[i + 1],
      z = E[i + 2],
      fx = E[i + 12] * life,
      fz = E[i + 13] * life;
    list.push([
      [x - reach + Math.min(fx, 0), y - 0.05, z - reach + Math.min(fz, 0)],
      [x + reach + Math.max(fx, 0), y + ((up * up) / 19.62) * 1.4 + 0.05, z + reach + Math.max(fz, 0)],
    ]);
  }
  return list;
}

export function spdPour(pour, { TUBE, NL, NR, OVER, E }) {
  const r = pour.r,
    d = r.device;
  if (r.opts?.tune?.spd_water === 0 || !pour.strands.length) return;
  const W = (pour.spd = { P: new Float32Array(20), D: null, X: null, on: true });
  const tuneKey = () => {
    const K = pour.tune;
    return [K.width, K.rough, K.wander, K.live, K.burst].join();
  };
  let boxes = bounds(pour, E),
    bkey = tuneKey();
  const inView = (P) => {
    const k = tuneKey();
    if (k !== bkey) {
      bkey = k;
      boxes = bounds(pour, E);
    }
    for (const [lo, hi] of boxes) if (boxSeen(P, lo, hi, 0)) return true;
    return false;
  };
  const setDrops = pour.setDrops.bind(pour),
    setExtra = pour.setExtraData.bind(pour),
    draw = pour.draw.bind(pour),
    rect = pour.rect.bind(pour);
  const keep = (k, A, n) => {
    if (!W[k] || W[k].length < n) W[k] = new Float32Array(Math.max(n, 1024) * 2);
    W[k].set(A.subarray ? A.subarray(0, n) : A.slice(0, n));
  };
  let nd = 0,
    nx = 0;
  pour.setDrops = (D, n) => {
    keep('D', D, n * 8);
    nd = n;
    setDrops(D, n);
  };
  pour.setExtraData = (X, n) => {
    keep('X', X, n * 12);
    nx = n;
    setExtra(X, n);
  };
  const own = pour.strands,
    ownN = own.length;
  W.alone = false;
  let lentOf = null,
    lentBoxes = null,
    lentKey = '';
  const nothingSeen = (P) => {
    if (pour.ne || pour.tune.crown > 0 || nd !== pour.nd || nx !== pour.nx) return false;
    const k = tuneKey();
    if (lentOf !== pour.strands || k !== lentKey) {
      lentOf = pour.strands;
      lentKey = k;
      lentBoxes = bounds(pour, null).slice(0, lentOf.length);
    }
    for (const [lo, hi] of lentBoxes) if (boxSeen(P, lo, hi, 1)) return false;
    return !dropsSeen(r, W.D, nd, 8, Math.max(1.1, 1.1 + 0.2 * pour.tune.runoff)) && !dropsSeen(r, W.X, nx, 12, 1);
  };
  const bindC = () => {
    W.csb = pour.sb;
    W.cub = pour.ub;
    W.cbg = d.createBindGroup({
      layout: W.cl,
      entries: [
        { binding: 0, resource: { buffer: pour.ub } },
        { binding: 1, resource: { buffer: pour.sb } },
        { binding: 6, resource: { buffer: W.buf } },
      ],
    });
  };
  const src = split(TUBE, NL, NR),
    size = src && layoutSize(src.comp, 'SpdRing');
  if (size) {
    const n = pour.strands.length,
      G = GPUShaderStage,
      VF = G.VERTEX | G.FRAGMENT;
    W.buf = d.createBuffer({ size: size[1] * (NL + 1) * n, usage: GPUBufferUsage.STORAGE, label: 'spdRings' });
    const ents = [
      { buffer: {} },
      { buffer: { type: 'read-only-storage' } },
      { texture: { viewDimension: '2d-array' } },
      { texture: {} },
      { texture: {} },
      { texture: {} },
    ];
    const cl = d.createBindGroupLayout({
      entries: [
        ...ents.slice(0, 2).map((e, binding) => ({ binding, visibility: G.COMPUTE, ...e })),
        { binding: 6, visibility: G.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    const dl = d.createBindGroupLayout({
      entries: [...ents, { buffer: { type: 'read-only-storage' } }].map((e, binding) => ({
        binding,
        visibility: VF,
        ...e,
      })),
    });
    W.cl = cl;
    W.dl = dl;
    const MAXB = {
      color: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
      alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
    };
    const pre = 'diagnostic(off, derivative_uniformity);\n';
    const cm = shader(d, src.comp, 'spdRings'),
      dm = shader(d, pre + src.draw, 'spdTube');
    const lay = d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, dl] });
    const mkP = (cullMode, w) =>
      d.createRenderPipelineAsync({
        label: 'spdTube',
        layout: lay,
        vertex: { module: dm, entryPoint: 'vs' },
        fragment: {
          module: dm,
          entryPoint: 'fs',
          targets: [
            { format: 'rgba16float', blend: OVER },
            { format: 'r8unorm', blend: MAXB },
          ],
        },
        primitive: { topology: 'triangle-list', cullMode, frontFace: 'ccw' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: w, depthCompare: 'greater' },
      });
    const job = Promise.all([
      d.createComputePipelineAsync({
        label: 'spdRings',
        layout: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, cl] }),
        compute: { module: cm, entryPoint: 'spdMain' },
      }),
      mkP('back', true),
      mkP('none', false),
    ]).then(
      ([c, a, b]) => {
        bindC();
        W.cp = c;
        W.p1 = a;
        W.p2 = b;
      },
      () => {},
    );
    r.post.ready = Promise.all([r.post.ready, job]);
  }
  pour.draw = (enc) => {
    if (!W.on || !pour.pipe || !pour.probe || !pour.P.pipe) return draw(enc);
    const P = planes(r.viewProj, W.P);
    let box = rect();
    const lent = pour.strands !== own;
    if (box && !lent && !inView(P)) box = null;
    if (lent && W.alone && nothingSeen(P)) {
      pour.sc = null;
      return;
    }
    if (!box) {
      const a = lent ? Math.max(nd, pour.nd) : pour.nd,
        b = lent ? Math.max(nx, pour.nx) : pour.nx;
      const seen = (a && (!W.D || anySeen(P, r, W.D, a, 8))) || (b && (!W.X || anySeen(P, r, W.X, b, 12)));
      if (!seen) {
        pour.sc = null;
        return;
      }
    }
    pour.rect = () => box;
    if (box && W.cp && pour.strands.length && pour.strands.length <= ownN) {
      const sc = r.sceneCopy;
      if (W.csb !== pour.sb || W.cub !== pour.ub) {
        bindC();
        W.src = null;
      }
      if (W.src !== sc.colorView) {
        W.src = sc.colorView;
        W.bg = d.createBindGroup({
          layout: W.dl,
          entries: [
            { buffer: pour.ub },
            { buffer: pour.sb },
            pour.probe.cv,
            sc.colorView,
            sc.depthView,
            pour.dv,
            { buffer: W.buf },
          ].map((resource, binding) => ({ binding, resource })),
        });
      }
      const was = [pour.pipe, pour.pipe2, pour.bg, pour.src];
      pour.pipe = W.p1;
      pour.pipe2 = W.p2;
      pour.bg = W.bg;
      pour.src = sc.colorView;
      pour.spdFill = (e) => {
        const c = e.beginComputePass();
        c.setPipeline(W.cp);
        c.setBindGroup(0, r.frameBG);
        c.setBindGroup(1, W.cbg);
        c.dispatchWorkgroups(Math.ceil((NL + 1) / 64), pour.strands.length);
        c.end();
      };
      try {
        draw(enc);
      } finally {
        [pour.pipe, pour.pipe2, pour.bg, pour.src] = was;
        pour.spdFill = null;
        delete pour.rect;
      }
      return;
    }
    try {
      draw(enc);
    } finally {
      delete pour.rect;
    }
  };
  const dispose = pour.dispose.bind(pour);
  pour.dispose = () => {
    W.buf?.destroy();
    dispose();
  };
}

export function spdImpact(imp) {
  const r = imp.r;
  if (r.opts?.tune?.spd_water === 0) return;
  const P = new Float32Array(20),
    lo = [0, 0, 0],
    hi = [0, 0, 0];
  const seen = () => {
    const cw = imp.u[12],
      cd = imp.u[13],
      [x, y, z] = imp.at,
      e = 0.75 * cw + 1.2 * cd * (1 + (imp.tune.para || 0)) + 0.08;
    lo[0] = x - e;
    hi[0] = x + e;
    lo[2] = z - e;
    hi[2] = z + e;
    lo[1] = y - 0.1;
    hi[1] = y + 0.1;
    return boxSeen(planes(r.viewProj, P), lo, hi, 0);
  };
  const under = imp.drawUnder.bind(imp),
    top = imp.draw.bind(imp);
  imp.drawUnder = (enc) => {
    if (imp.ok && imp.nSub && (imp.spdOff || seen())) under(enc);
  };
  imp.draw = (enc) => {
    if (imp.ok && imp.nS && (imp.spdOff || anySeen(planes(r.viewProj, P), r, imp.S, imp.nS, 12, 2, true))) top(enc);
  };
}
