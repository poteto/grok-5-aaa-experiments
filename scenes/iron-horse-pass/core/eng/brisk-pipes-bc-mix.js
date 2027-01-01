//
//
//
//
//

export const FORMATS = ['rgba8unorm', 'bc7-rgba-unorm', 'bc5-rg-unorm', 'bc1-rgba-unorm'];
const BPP = [4, 1, 2, 0.5];
export function hash(s) {
  let a = 0x811c9dc5 | 0,
    b = 0x9e3779b9 | 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + s.length.toString(36);
}
export function layerBytes(w, h, m, code) {
  const f = code >> 2,
    d = code & 3;
  let b = 0;
  for (let i = d; i < m; i++) {
    const x = Math.max(1, w >> i),
      y = Math.max(1, h >> i);
    b += f ? Math.ceil(x / 4) * Math.ceil(y / 4) * 16 * BPP[f] : x * y * 4;
  }
  return b;
}
//
export function planes(codes, arr) {
  const P = [],
    by = new Map(),
    at = [];
  codes.forEach((c, z) => {
    let p = by.get(c);
    if (!p) {
      p = { i: P.length, c, f: c >> 2, d: c & 3, z: [] };
      by.set(c, p);
      P.push(p);
    }
    at.push([p, p.z.length]);
    p.z.push(z);
  });
  for (const p of P) p.n = p.z.length * (p.f === 2 ? 2 : 1);
  //
  const extra = arr ? P.length - 1 : P[0].f === 2 ? 1 : 0;
  const plain = P.length === 1 && !P[0].d && P[0].f !== 2;
  return { P, at, extra, plain };
}

//
export const strip = (s) => s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (c) => c.replace(/[^\n]/g, ' '));
const DECL =
  /@group\(\s*(\d+)[ui]?\s*\)\s*@binding\(\s*(\d+)[ui]?\s*\)\s*var\s+(\w+)\s*:\s*texture_2d(_array)?\s*<\s*f32\s*>|@binding\(\s*(\d+)[ui]?\s*\)\s*@group\(\s*(\d+)[ui]?\s*\)\s*var\s+(\w+)\s*:\s*texture_2d(_array)?\s*<\s*f32\s*>/g;
export function decls(code) {
  const o = new Map();
  for (const m of code.matchAll(DECL)) {
    const n = m[3] || m[7];
    o.set(n, { g: +(m[1] ?? m[6]), b: +(m[2] ?? m[5]), arr: !!(m[4] || m[8]), n });
  }
  return o;
}
//
export function shape(code) {
  const L = [];
  for (const d of decls(code).values()) if (d.g) L.push(`${d.g}.${d.b}${d.arr ? 'a' : ''}${d.n}`);
  return L.length ? '@' + hash(L.sort().join()) : '';
}
function args(s, i) {
  const A = [];
  let d = 0,
    st = i + 1;
  for (let j = i; j < s.length; j++) {
    const c = s.charCodeAt(j);
    if (c === 40 || c === 91) d++;
    else if (c === 41 || c === 93) {
      if (!--d) {
        A.push(s.slice(st, j).trim());
        if (A.length > 1 && !A[A.length - 1]) A.pop();
        return { A, end: j + 1 };
      }
    } else if (c === 44 && d === 1) {
      A.push(s.slice(st, j).trim());
      st = j + 1;
    }
  }
  return null;
}
const CALL = /\btexture(\w+)\s*\(/;
//
function walk(s, o, D, f) {
  const go = (a, b) => {
    let out = '',
      at = a,
      m;
    const r = new RegExp(CALL.source, 'g');
    r.lastIndex = a;
    while ((m = r.exec(s)) && m.index < b) {
      const i = m.index + m[0].length - 1,
        p = args(s, i);
      if (!p) break;
      const d = D.get(p.A[0]) || (m[1].startsWith('Gather') ? D.get(p.A[1]) : null);
      if (d) {
        const A = p.A.map((x) => (x.includes('texture') ? walk(x, x, D, f) : x));
        const rep = f(m[1], d, A);
        if (rep != null) {
          out += o.slice(at, m.index) + rep;
          at = r.lastIndex = p.end;
        }
      }
    }
    return out + o.slice(at, b);
  };
  return go(0, s.length);
}
const ok = (fn, d, A) => {
  const k = d.arr ? 1 : 0;
  return (
    (fn === 'SampleLevel' && A.length === 4 + k) ||
    (fn === 'SampleGrad' && A.length === 5 + k) ||
    (fn === 'Dimensions' && A.length <= 2) ||
    ((fn === 'NumLevels' || (fn === 'NumLayers' && k)) && A.length === 1)
  );
};
//
export function survey(code) {
  code = strip(code);
  const D = decls(code);
  for (const d of D.values()) {
    d.uses = 0;
    d.ok = true;
  }
  walk(code, code, D, (fn, d, A) => {
    d.uses++;
    if (!ok(fn, d, A)) d.ok = false;
    return null;
  });
  for (const d of D.values()) {
    if (!d.ok) continue;
    const all = (code.match(new RegExp(`(?<![.\\w])${d.n}\\b`, 'g')) || []).length - 1;
    if (all !== d.uses) d.ok = false;
  }
  return [...D.values()];
}

//
function consts(code) {
  const C = new Map();
  for (const m of code.matchAll(/\bconst\s+(\w+)\s*(?::\s*[iu]32\s*)?=\s*(-?\d+)[iu]?\s*;/g))
    C.set(m[1], C.has(m[1]) ? NaN : +m[2]);
  for (const m of code.matchAll(/\b(?:let|var|override)\s+(\w+)|[(,]\s*(\w+)\s*:/g)) C.delete(m[1] || m[2]);
  return C;
}
function fold(e, C) {
  const t = e.replace(/[()]/g, ' ').match(/[+-]|[A-Za-z_]\w*|\d+[iu]?|\S/g) || [];
  let v = 0,
    sg = 1,
    want = true;
  for (const x of t) {
    if (want) {
      const n = /^\d+[iu]?$/.test(x) ? parseInt(x) : C.get(x);
      if (!Number.isFinite(n)) return null;
      v += sg * n;
      want = false;
    } else {
      if (x !== '+' && x !== '-') return null;
      sg = x === '+' ? 1 : -1;
      want = true;
    }
  }
  return want ? null : v;
}

const u = (n) => (n >>> 0) + 'u';
//
function gen(d, T) {
  const L = T.codes.length,
    { P, at, extra } = planes(T.codes, d.arr);
  const id = `bmx${d.g}_${d.b}`,
    name = (i) => (i ? `${id}_${i}` : d.n);
  let lib = '';
  for (let i = 1; i <= extra; i++)
    lib += `@group(${d.g}) @binding(${T.x[i - 1]}) var ${name(i)}: texture_2d_array<f32>;\n`;
  const pass = extra
    ? `textureDimensions(${name(1)}).x == 1u`
    : P[0].d
      ? `textureDimensions(${d.n}).x == ${T.w}u`
      : `textureNumLayers(${d.n}) == ${L}u`;
  const fetch = (kind, tex, slot) =>
    kind === 'L' ? `textureSampleLevel(${tex}, s, uv${slot}, lod)` : `textureSampleGrad(${tex}, s, uv${slot}, gx, gy)`;
  const lodOf = (p) => (p.d ? `max(lod - ${p.d}.0, 0.0)` : 'lod');
  const read = (kind, p, slot) => {
    const f = (tex, sl) => fetch(kind, tex, sl).replace(', lod)', `, ${lodOf(p)})`);
    if (!d.arr) return p.f === 2 ? `vec4f(${f(d.n, '')}.xy, ${f(name(1), ', 0')}.xy)` : f(d.n, '');
    return p.f === 2
      ? `vec4f(${f(name(p.i), `, (${slot}) * 2`)}.xy, ${f(name(p.i), `, (${slot}) * 2 + 1`)}.xy)`
      : f(name(p.i), `, ${slot}`);
  };
  const sig = (kind) =>
    kind === 'L' ? 's: sampler, uv: vec2f, z: i32, lod: f32' : 's: sampler, uv: vec2f, z: i32, gx: vec2f, gy: vec2f';
  const orig = (kind) => fetch(kind, d.n, d.arr ? ', z' : '');
  const made = new Set();
  const W = L > 32 ? 2 : 1;
  const mask = (p) => {
    const m = [0, 0];
    for (const z of p.z) m[z >> 5] |= 1 << (z & 31);
    return m;
  };
  const fn = (kind, z) => {
    const fixed = !d.arr || P.length === 1 || z !== null;
    const nm = `${id}${kind}${fixed && d.arr && P.length > 1 ? '_' + z : ''}`;
    if (made.has(nm)) return nm;
    made.add(nm);
    let b = `fn ${nm}(${sig(kind)}) -> vec4f {\nif (${pass}) { return ${orig(kind)}; }\n`;
    if (P.length === 1) b += `return ${read(kind, P[0], `clamp(z, 0, ${L - 1})`)};\n`;
    else if (fixed) {
      const [p, s] = at[Math.min(L - 1, Math.max(0, z))];
      b += `return ${read(kind, p, s)};\n`;
    } else {
      b += `let q = u32(clamp(z, 0, ${L - 1}));\n`;
      if (W === 1) b += `let lo = (1u << q) - 1u;\n`;
      else
        b += `let hi = q >= 32u; let bit = 1u << (q & 31u); let lo0 = select(bit - 1u, 0xffffffffu, hi); let lo1 = select(0u, bit - 1u, hi);\n`;
      P.forEach((p, i) => {
        const m = mask(p),
          last = i === P.length - 1;
        const slot =
          W === 1
            ? `i32(countOneBits(${u(m[0])} & lo))`
            : `i32(countOneBits(${u(m[0])} & lo0) + countOneBits(${u(m[1])} & lo1))`;
        const test = W === 1 ? `((${u(m[0])} >> q) & 1u) != 0u` : `(select(${u(m[0])}, ${u(m[1])}, hi) & bit) != 0u`;
        b += last ? `return ${read(kind, p, slot)};\n` : `if (${test}) { return ${read(kind, p, slot)}; }\n`;
      });
    }
    lib += b + '}\n';
    return nm;
  };
  const call = (f, A) => {
    if (!ok(f, d, A)) throw new Error('unsupported ' + f);
    const k = d.arr ? 1 : 0;
    if (f === 'Dimensions')
      return A.length > 1
        ? `select(max(vec2u(${T.w}u, ${T.h}u) >> vec2u(u32(${A[1]})), vec2u(1u)), textureDimensions(${d.n}, ${A[1]}), ${pass})`
        : `select(vec2u(${T.w}u, ${T.h}u), textureDimensions(${d.n}), ${pass})`;
    if (f === 'NumLevels') return `select(${T.m}u, textureNumLevels(${d.n}), ${pass})`;
    if (f === 'NumLayers') return `select(${L}u, textureNumLayers(${d.n}), ${pass})`;
    const kind = f === 'SampleLevel' ? 'L' : 'G';
    const z = d.arr ? fold(A[3], T.C) : 0;
    const rest = kind === 'L' ? `f32(${A[3 + k]})` : `vec2f(${A[3 + k]}), vec2f(${A[4 + k]})`;
    return `${fn(kind, z)}(${A[1]}, vec2f(${A[2]}), ${d.arr ? `i32(${A[3]})` : '0'}, ${rest})`;
  };
  return { call, lib: () => lib };
}

//
export function rewrite(code, list) {
  const src = code;
  code = strip(code);
  const D = decls(code),
    C = consts(code),
    G = new Map(),
    use = new Map();
  for (const d of D.values()) {
    const T = list.find((t) => t.g === d.g && t.b === d.b);
    if (T) {
      use.set(d.n, d);
      G.set(d, gen(d, { ...T, C }));
    }
  }
  const out = walk(code, src, use, (f, d, A) => G.get(d).call(f, A));
  return out + '\n' + [...G.values()].map((g) => g.lib()).join('');
}

//
export const sig = (E) =>
  hash(
    Array.from(E, (e) => {
      const t = e.texture,
        b = e.buffer,
        s = e.storageTexture;
      return `${e.binding}:${e.visibility}:${t ? `t${t.sampleType || 'float'}${t.viewDimension || '2d'}${t.multisampled ? 'm' : ''}` : b ? `b${b.type || 'uniform'}${b.hasDynamicOffset ? 'd' : ''}` : e.sampler ? `s${e.sampler.type || 'filtering'}` : s ? `w${s.format}${s.viewDimension || '2d'}${s.access || ''}` : 'o'}`;
    })
      .sort()
      .join(),
  );
export const enc = (codes) => codes.map((c) => c.toString(16)).join('');
export const dec = (s) => [...s].map((c) => parseInt(c, 16));
const ST = ['compute', 'vertex', 'fragment'];

//
export function encoder2(nat, Q, code) {
  const bgl = nat.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 4, texture: { viewDimension: '2d-array' } },
      { binding: 1, visibility: 4, buffer: { type: 'storage' } },
      { binding: 2, visibility: 4, buffer: { type: 'uniform', hasDynamicOffset: true } },
    ],
  });
  const desc = () => ({
    label: 'brisk-bc2',
    layout: nat.createPipelineLayout({ bindGroupLayouts: [bgl] }),
    compute: { module: nat.createShaderModule({ code, label: 'brisk-bc2' }), entryPoint: 'main' },
  });
  const E = { pipe: null, buf: null };
  E.ready = () => (E.p ||= nat.createComputePipelineAsync(desc()).then((p) => (E.pipe = p)));
  //
  E.run = (jobs) => {
    if (!jobs.length) return;
    E.pipe ||= nat.createComputePipeline(desc());
    const J = [];
    for (const j of jobs) {
      const w = Math.max(1, j.src.width >> j.sm),
        h = Math.max(1, j.src.height >> j.sm),
        bw = Math.ceil(w / 4),
        bh = Math.ceil(h / 4),
        k = j.mode === 2 ? 2 : 1;
      const raw = j.mode === 0,
        B = j.mode === 3 ? 8 : 16;
      const stride = raw ? Math.ceil(w / 64) * 64 : (Math.ceil((bw * B) / 256) * 256) / B;
      const row = raw ? stride * 4 : stride * B,
        rows = raw ? h : bh,
        per = row * rows * k;
      const n = Math.max(1, Math.min(j.n, Math.floor((32 << 20) / per)));
      for (let z = 0; z < j.n; z += n)
        J.push({ ...j, w, h, bw, bh, k, raw, stride, row, rows, per, z, c: Math.min(n, j.n - z) });
    }
    const big = Math.max(32 << 20, ...J.map((j) => j.per * j.c));
    if (!E.buf || E.buf.size < big) {
      E.buf?.destroy();
      E.buf = nat.createBuffer({ size: big, usage: 128 | 4 });
    }
    const ub = nat.createBuffer({ size: J.length * 256, usage: 64, mappedAtCreation: true }),
      A = ub.getMappedRange();
    J.forEach((j, i) => new Uint32Array(A, i * 256, 8).set([j.bw, j.bh, j.stride, j.mode, j.w, j.h, j.ch || 0, 0]));
    ub.unmap();
    let e = nat.createCommandEncoder(),
      used = 0;
    J.forEach((j, i) => {
      const v = j.src.createView({
        dimension: '2d-array',
        baseMipLevel: j.sm,
        mipLevelCount: 1,
        baseArrayLayer: j.sz + j.z,
        arrayLayerCount: j.c,
      });
      const g = nat.createBindGroup({
        layout: bgl,
        entries: [v, { buffer: E.buf }, { buffer: ub, size: 32 }].map((resource, binding) => ({ binding, resource })),
      });
      const p = e.beginComputePass();
      p.setPipeline(E.pipe);
      p.setBindGroup(0, g, [i * 256]);
      p.dispatchWorkgroups(Math.ceil(j.bw / 8), Math.ceil(j.bh / 8), j.c * j.k);
      p.end();
      e.copyBufferToTexture(
        { buffer: E.buf, bytesPerRow: j.row, rowsPerImage: j.rows },
        { texture: j.dst, mipLevel: j.dm, origin: [0, 0, j.dz + j.z * j.k] },
        j.raw ? [j.w, j.h, j.c] : [j.bw * 4, j.bh * 4, j.c * j.k],
      );
      used += j.per * j.c;
      if (used > 128 << 20) {
        Q.submit([e.finish()]);
        e = nat.createCommandEncoder();
        used = 0;
      }
    });
    Q.submit([e.finish()]);
    ub.destroy();
  };
  E.free = () => {
    E.buf?.destroy();
    E.buf = null;
  };
  return E;
}

//
export function build(nat, E, bc7, t, codes, arr) {
  const { P } = planes(codes, arr),
    J7 = [],
    J2 = [],
    tex = [],
    views = [];
  const mk = (p, n) => {
    const x = nat.createTexture({
      label: 'bc ' + t.key,
      size: [Math.max(1, t.w >> p.d), Math.max(1, t.h >> p.d), n],
      mipLevelCount: t.m - p.d,
      format: FORMATS[p.f],
      usage: 6,
    });
    tex.push(x);
    return x;
  };
  for (const p of P) {
    if (!arr && p.f === 2) {
      for (const ch of [0, 2]) {
        const x = mk(p, 1);
        for (let m = p.d; m < t.m; m++)
          J2.push({ src: t.tex, sm: m, sz: 0, n: 1, dst: x, dm: m - p.d, dz: 0, mode: 4, ch });
        views.push(x.createView({ dimension: ch ? '2d-array' : '2d' }));
      }
      continue;
    }
    const x = mk(p, p.n),
      k = p.f === 2 ? 2 : 1;
    for (let i = 0; i < p.z.length;) {
      let n = 1;
      while (i + n < p.z.length && p.z[i + n] === p.z[i] + n) n++;
      for (let m = p.d; m < t.m; m++)
        (p.f === 1 ? J7 : J2).push({ src: t.tex, sm: m, sz: p.z[i], n, dst: x, dm: m - p.d, dz: i * k, mode: p.f });
      i += n;
    }
    views.push(x.createView({ dimension: arr ? '2d-array' : '2d' }));
  }
  if (J7.length) bc7(J7);
  E.run(J2);
  return { tex, views };
}

//
//
//
export function mixer(dev, nat, M, S) {
  const T = {};
  for (const [k, [c, a]] of Object.entries(M.t)) {
    const [w, h] = k.split('|')[1].split('x').map(Number);
    T[k] = { key: k, w, h, m: +k.split('|')[2], codes: dec(c), arr: !!a };
  }
  const ids = [...Object.keys(M.s), ...M.k],
    lens = new Set(ids.filter((h) => h[0] !== '@').map((h) => parseInt(h.split('.')[2], 36)));
  const names = new RegExp(`\\bvar\\s+(?:${(M.n || []).join('|') || '\\0'})\\s*:`);
  const known = new Set(M.k),
    LAY = new WeakMap(),
    PL = new WeakMap(),
    MOD = new WeakMap(),
    memo = new Map();
  const readers = []; //
  const bad = new Set();
  let dummy = null;
  const none = () =>
    (dummy ||= nat
      .createTexture({ size: [1, 1, 1], format: 'rgba8unorm', usage: 4 })
      .createView({ dimension: '2d-array' }));
  const X = { T, bad, S };
  const SIG = new WeakMap();
  X.layout = (d) => {
    let y, s;
    try {
      s = sig(d.entries);
      y = M.y[s];
    } catch {}
    if (!y) return null;
    const add = [];
    for (const [, f, n, vis] of y)
      for (let i = 0; i < n; i++) add.push({ binding: f + i, visibility: vis, texture: { viewDimension: '2d-array' } });
    const l = nat.createBindGroupLayout({ ...d, entries: [...Array.from(d.entries), ...add] });
    SIG.set(l, s);
    LAY.set(l, { y, add: add.map((e) => e.binding) });
    return l;
  };
  X.fill = (l, entries) => {
    const L = LAY.get(l);
    return L ? [...Array.from(entries), ...L.add.map((binding) => ({ binding, resource: none() }))] : entries;
  };
  X.has = (l) => LAY.has(l);
  //
  X.swap = (l, entries, of, other) => {
    const L = LAY.get(l),
      out = [],
      put = new Map();
    for (const e of entries) {
      const r = of(e.resource),
        t = r?.t;
      if (t?.mx && t.on && r.full) {
        out.push({ binding: e.binding, resource: t.mx.views[0] });
        if (L) {
          const y = L.y.find((q) => q[0] === e.binding);
          if (y) for (let i = 1; i < t.mx.views.length; i++) put.set(y[1] + i - 1, t.mx.views[i]);
        }
      } else out.push({ binding: e.binding, resource: other(e.resource) });
    }
    if (L) for (const b of L.add) out.push({ binding: b, resource: put.get(b) || none() });
    return out;
  };
  const mod = (d) => {
    const code = d?.code;
    if (typeof code !== 'string') return nat.createShaderModule(d);
    let r = null;
    let id = lens.has(code.length) ? hash(code) : '';
    if (!(M.s[id] || known.has(id)) && names.test(code)) id = shape(code);
    if (id) {
      const list = M.s[id];
      if (list) {
        let out = memo.get(code);
        if (out === undefined) {
          try {
            out = rewrite(
              code,
              list.map(([g, b, k, f]) => ({ ...T[k], g, b, x: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => f + i) })),
            );
          } catch {
            out = null;
          }
          memo.set(code, out);
        }
        r = { code, label: d.label, list, out, known: 1 };
        if (!r.out) {
          for (const q of list) bad.add(q[2]);
          r.fail = 1;
        }
      } else if (known.has(id)) r = { known: 1 };
    }
    r ||= { code };
    const m = nat.createShaderModule(r.out ? { ...d, code: r.out } : d);
    MOD.set(m, r);
    return m;
  };
  dev.createShaderModule = mod;
  dev.createPipelineLayout = (d) => {
    const l = nat.createPipelineLayout(d);
    try {
      PL.set(l, Array.from(d.bindGroupLayouts));
    } catch {}
    return l;
  };
  const orig = (r) => {
    if (!r.fail) {
      r.fail = 1;
      for (const q of r.list) bad.add(q[2]);
      S.mixFail = (S.mixFail || 0) + 1;
    }
    return (r.o ||= nat.createShaderModule({ code: r.code, label: r.label }));
  };
  const back = (d) => {
    const o = { ...d };
    for (const s of ST) {
      const r = d[s] && MOD.get(d[s].module);
      if (r?.out) o[s] = { ...d[s], module: orig(r) };
    }
    return o;
  };
  const note = (d) => {
    let hit = false;
    try {
      const pl = PL.get(d.layout);
      for (const s of ST) {
        const r = d[s] && MOD.get(d[s].module);
        if (!r) continue;
        if (r.out) hit = true;
        if (!pl) {
          if (r.out) {
            orig(r);
          }
          continue;
        }
        if (s === 'vertex' && d.fragment && d.fragment.module === d.vertex.module) continue;
        pl.forEach((l, g) => {
          if (g && l && LAY.has(l)) readers.push({ l, g, r });
        });
      }
    } catch {}
    return hit;
  };
  const failed = (d) => ST.some((s) => d[s] && MOD.get(d[s].module)?.fail);
  for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync'])
    dev[k] = (d) => {
      if (!d || !note(d)) return nat[k](d);
      if (failed(d)) return nat[k](back(d));
      return nat[k](d).catch(() => nat[k](back(d)));
    };
  for (const k of ['createRenderPipeline', 'createComputePipeline'])
    dev[k] = (d) => {
      if (!d || !note(d)) return nat[k](d);
      //
      return nat[k](back(d));
    };
  //
  //
  X.safe = (t) => {
    if (bad.has(t.key)) return false;
    const mine = T[t.key];
    if (!mine || !t.gs?.length) return false;
    const { extra } = planes(mine.codes, mine.arr);
    let seen = false;
    for (const { l, b, full } of t.gs) {
      const L = LAY.get(l);
      if (!L) continue;
      for (const q of readers) {
        if (SIG.get(q.l) !== SIG.get(l)) continue;
        const r = q.r;
        if (r.list) {
          const e = r.list.find((e) => e[0] === q.g && e[1] === b && e[2] === t.key);
          if (e) {
            if (r.fail || !full) return false;
            seen = true;
            if (extra) {
              const y = L?.y.find((y) => y[0] === b);
              if (!y || y[1] !== e[3] || y[2] < extra) return false;
            }
          }
          continue;
        }
        if (r.known) continue;
        r.d ||= survey(r.code);
        if (r.d.some((d) => d.g === q.g && d.b === b && d.uses)) return false;
      }
    }
    return seen;
  };
  X.done = () => {
    readers.length = 0;
    memo.clear();
  };
  return X;
}
