import { recordLayouts } from './warmup.js';
import { fxOn } from './xtr-switches.js';
import { createSave } from './xtr-save.js';

export const VSHADE = {
  on: true,
  pipe: /^reef\.corals\.tissue$/,
  vbuf: 'corals.v',
  ibuf: 'corals.i',
  stride: 32,
  dist: 8,
  jitter: 0.1,
  limbByte: 15,
  solidDist: 1e9,
  taps: 6,
  monSolid: 0,
  monMid: 0,
  mid: 7,
  midTaps: 6,
  midSearch: 0,
};

export function leanShadowWGSL(n, search = 0, rad = 2.5, plane = false) {
  const disk = (k, ph, f) =>
    Array.from({ length: k }, (_, i) => {
      const a = i * 2.39996323,
        r = Math.sqrt((i + ph) / k);
      return f(`(vec2f(${(Math.cos(a) * r).toFixed(5)}, ${(Math.sin(a) * r).toFixed(5)}))`);
    }).join('\n');
  return `
fn xtrShadow(p: vec3f, N: vec3f) -> f32 {
  if (frame.shadowParams.w < 0.5) { return 1.0; }
  var c = select(1, 0, distance(p, frame.camPos.xyz) < frame.shadowParams.x);
  var texel = select(frame.shadowParams.y, frame.shadowParams.z, c == 1);
  let off = N * (0.6 + 1.4 * (1.0 - clamp(dot(N, frame.sunDir.xyz), 0.0, 1.0)));
  var m = frame.shadowMat[c];
  var lp = m * vec4f(p + off * texel, 1.0);
  var uv = vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
  if (c == 0 && (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || lp.z > 1.0)) {
    c = 1; texel = frame.shadowParams.z; m = frame.shadowMat[1]; lp = m * vec4f(p + off * texel, 1.0); uv = vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
  }
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || lp.z > 1.0) { return 1.0; }
  let dims = vec2f(textureDimensions(shadowMap));
  let zScale = shadowDepthScale(c);
  ${
    plane
      ? `let rx = vec3f(m[0].x, m[1].x, m[2].x); let ry = vec3f(m[0].y, m[1].y, m[2].y); let rz = vec3f(m[0].z, m[1].z, m[2].z);
  let nl = vec3f(dot(rx, N) / dot(rx, rx), dot(ry, N) / dot(ry, ry), dot(rz, N) / dot(rz, rz));
  let nz = select(min(nl.z, -0.15 * length(nl)), max(nl.z, 0.15 * length(nl)), nl.z >= 0.0);
  let gMax = 6.0 * zScale * texel * dims.x;
  let grad = clamp(vec2f(-nl.x / nz * 2.0, nl.y / nz * 2.0), vec2f(-gMax), vec2f(gMax));`
      : 'let grad = vec2f(0.0);'
  }
  let z = lp.z - zScale * texel * ${plane ? '0.75' : '1.5'};
  ${
    search
      ? `let search = 0.12 / (texel * dims.x); var bsum = 0.0; var bn = 0.0;
  ${disk(search, 0, (o) => `{ let o = ${o} * search; let tc = clamp(vec2i((uv + o) * dims), vec2i(0), vec2i(dims) - 1); let gap = (lp.z + dot(grad, o) - textureLoad(shadowMap, tc, c, 0)) / zScale; if (gap > 0.05) { bsum += gap; bn += 1.0; } }`)}
  let radius = max(${rad.toFixed(2)}, min(bsum / max(bn, 1.0) * SHADOW_SPREAD, 0.12) / texel) / dims;`
      : `let radius = ${rad.toFixed(2)} / dims;`
  }
  var s = 0.0;
  ${disk(n, 0.5, (o) => `{ let o = ${o} * radius; s += textureSampleCompareLevel(shadowMap, shadowSampler, uv + o, c, z + dot(grad, o)); }`)}
  return s / ${n.toFixed(1)};
}
`;
}
const withShadow = (src, code) => code + src.replace(/\bsunShadow\(/g, 'xtrShadow(');

const FIRST = [0, 5, 6, 7, 8, 9];
export function earlyShadowWGSL(src) {
  const m =
    /(  var s = 0\.0;\n)((?:  \{ let o = [^\n]*\* radius; s \+= [^\n]*\n)+)(  return s \/ f32\(SHADOW_TAPS\);)/.exec(
      src,
    );
  if (!m) return src;
  const T = m[2].trimEnd().split('\n');
  if (T.length !== 12) return src;
  const body = [
    ...T.filter((_, i) => FIRST.includes(i)).sort((a, b) => FIRST.indexOf(T.indexOf(a)) - FIRST.indexOf(T.indexOf(b))),
    `  if (s > ${FIRST.length - 0.01}) { return 1.0; }`,
    '  if (s <= 0.0) { return 0.0; }',
    ...T.filter((_, i) => !FIRST.includes(i)),
  ].join('\n');
  return src.replace(m[0], () => m[1] + body + '\n' + m[3]);
}

function installSavings(engine) {
  if (fxOn('earlyShadow')) {
    const base = engine.sharedWGSL;
    let from = null,
      to = null;
    engine.sharedWGSL = function () {
      const s = base.call(this);
      if (s !== from) {
        from = s;
        to = earlyShadowWGSL(s);
      }
      return to;
    };
  }
  if (fxOn('coralFirst')) {
    const add = engine.add;
    engine.add = function (module) {
      const r = add.call(this, module),
        P = module.parts;
      if (
        P?.corals &&
        P.terrain &&
        P.sand &&
        Object.keys(P).join() === 'terrain,sand,corals' &&
        /^drawOpaque\(\s*(\w+)\s*,\s*(\w+)\s*,?\s*\)\s*\{\s*for\s*\(\s*const\s+(\w+)\s+of\s+\w+\s*\)\s*\3\.drawOpaque\?\.\(\s*\1\s*,\s*\2\s*,?\s*\)\s*;\s*\}$/.test(
          String(module.drawOpaque),
        )
      ) {
        module.drawOpaque = (pass, state) => {
          P.corals.drawOpaque?.(pass, state);
          P.terrain.drawOpaque?.(pass, state);
          P.sand.drawOpaque?.(pass, state);
        };
      }
      return r;
    };
  }
}

export function perVertexWGSL(src, vs = 'vs', fs = 'fs') {
  if (
    /\b(dpdx|dpdy|fwidth|discard|textureSample|textureSampleBias|textureSampleCompare)\s*[(;]/.test(
      src.replace(/\/\/[^\n]*/g, ''),
    )
  )
    return null;
  const V = new RegExp(`@vertex\\s+fn\\s+${vs}\\s*\\(\\s*(\\w+)\\s*:\\s*(\\w+)\\s*\\)\\s*->\\s*(\\w+)`);
  const F = new RegExp(
    `@fragment\\s+fn\\s+${fs}\\s*\\(\\s*(\\w+)\\s*:\\s*(\\w+)\\s*\\)\\s*->\\s*@location\\(0\\)\\s*vec4f`,
  );
  const v = V.exec(src),
    f = F.exec(src);
  if (!v || !f || v[3] !== f[2]) return null;
  const body = new RegExp(`struct\\s+${v[3]}\\s*\\{([^}]*)\\}`).exec(src)?.[1];
  const pos = body && /@builtin\(position\)\s*(\w+)\s*:/.exec(body)?.[1];
  if (!pos) return null;
  return (
    src.replace(V, `fn xtrvs(${v[1]}: ${v[2]}) -> ${v[3]}`).replace(F, `fn xtrfs(${f[1]}: ${f[2]}) -> vec4f`) +
    `
struct XtrV { @builtin(position) pos: vec4f, @location(0) col: vec4f };
@vertex fn ${vs}(v: ${v[2]}) -> XtrV { let o = xtrvs(v); return XtrV(o.${pos}, xtrfs(o)); }
@fragment fn ${fs}(i: XtrV) -> @location(0) vec4f { return i.col; }
`
  );
}

export function installVertexShade(engine, opt = {}) {
  const o = { ...VSHADE, ...opt };
  installSavings(engine);
  const save = createSave(engine, o.on);
  if (!o.on) return null;
  const d = engine.device,
    rec = recordLayouts(d);
  const twins = new Map(),
    layouts = new Map(),
    groups = new WeakMap(),
    groupDesc = new WeakMap();
  const cap = {};
  const mkGroup = d.createBindGroup.bind(d),
    mkBuf = d.createBuffer.bind(d);
  d.createBindGroup = (desc) => {
    const g = mkGroup(desc);
    if (layouts.has(desc.layout)) groupDesc.set(g, desc);
    return g;
  };
  d.createBuffer = (desc) => {
    const b = mkBuf(desc);
    if (desc.mappedAtCreation && (desc.label === o.vbuf || desc.label === o.ibuf)) {
      const get = b.getMappedRange.bind(b),
        un = b.unmap.bind(b);
      let r = null;
      b.getMappedRange = (...a) => (r = get(...a));
      b.unmap = () => {
        if (r) {
          if (desc.label === o.vbuf) {
            const n = Math.floor(r.byteLength / o.stride),
              F = new Float32Array(r),
              w = o.stride / 4,
              P = new Float32Array(n * 3);
            const S8 = new Int8Array(r),
              Lb = new Uint8Array(n);
            for (let i = 0; i < n; i++) {
              P[i * 3] = F[i * w];
              P[i * 3 + 1] = F[i * w + 1];
              P[i * 3 + 2] = F[i * w + 2];
              Lb[i] = S8[i * o.stride + o.limbByte] > 0 ? 1 : 0;
            }
            cap.v = { b, P, Lb };
          } else cap.i = { b, I: new Uint32Array(r.slice(0)) };
        }
        r = null;
        un();
      };
    }
    return b;
  };
  const twinLayout = (l) => {
    if (layouts.has(l)) return layouts.get(l);
    const E = rec.groups.get(l);
    if (!E || E.some((e) => e.storageTexture || e.buffer?.type === 'storage')) return null;
    const t = d.createBindGroupLayout({
      label: 'vshade',
      entries: E.map((e) => ({ ...e, visibility: e.visibility | GPUShaderStage.VERTEX })),
    });
    layouts.set(l, t);
    return t;
  };
  const twinGroup = (g) => {
    let t = groups.get(g);
    if (t === undefined) {
      const desc = groupDesc.get(g);
      t = desc ? mkGroup({ layout: layouts.get(desc.layout), entries: desc.entries }) : null;
      groups.set(g, t);
    }
    return t;
  };
  const api = {
    o,
    stats: { far: 0, near: 0 },
    note(pipe, desc, make) {
      if (
        !o.pipe.test(desc.label || '') ||
        desc.transparent ||
        desc.extraTargets?.length ||
        (desc.buffers?.[0]?.arrayStride ?? 0) !== o.stride
      )
        return;
      let src = desc.wgsl;
      const shared = engine.sharedWGSL(),
        lit =
          /\bsunShadow\(/.test(src) &&
          /fn shadowDepthScale\(/.test(shared) &&
          /shadowParams/.test(shared) &&
          /SHADOW_SPREAD/.test(shared);
      if (o.taps && lit) src = withShadow(src, leanShadowWGSL(o.taps, 0, 3));
      const limb = src.replace('let isBr = i.sc.z > 0.0;', 'let isBr = true;');
      if (limb === src) return;
      const wgsl = perVertexWGSL(limb, desc.vertex || 'vs', desc.fragment || 'fs');
      if (!wgsl) return;
      const bgl = (desc.bindGroupLayouts || []).map(twinLayout);
      if (bgl.some((l) => !l)) return;
      const make0 = make,
        K = save.keep(make);
      make = K.make;
      const t = { v: make({ ...desc, label: desc.label + '.perVertex', wgsl, bindGroupLayouts: bgl }) };
      if (o.solidDist < 1e8 || o.monSolid < 1e8)
        t.s = make({
          ...desc,
          label: desc.label + '.perVertexSolid',
          wgsl: perVertexWGSL(src, desc.vertex || 'vs', desc.fragment || 'fs'),
          bindGroupLayouts: bgl,
        });
      if ((o.mid < 1e8 || o.monMid < 1e8) && lit)
        t.m = make({
          ...desc,
          label: desc.label + '.mid',
          wgsl: withShadow(desc.wgsl, leanShadowWGSL(o.midTaps, o.midSearch, o.midSearch ? 2 : 2.5, true)),
          bindGroupLayouts: bgl,
        });
      twins.set(pipe, t);
      save.note(pipe, t, desc, make0, K.kept);
    },
    wrap(part) {
      if (!part?.drawOpaque || !cap.v || !cap.i || !twins.size) return;
      const { P, Lb } = cap.v,
        I = cap.i.I,
        vb = cap.v.b,
        ib = cap.i.b;
      const PAGE = 4 << 20,
        pages = [];
      let pg = null;
      const order = (first, count) => {
        const out = new Uint32Array(count);
        let a = 0,
          e = count;
        for (let t = first; t < first + count; t += 3) {
          let q;
          if (Lb[I[t]]) {
            q = a;
            a += 3;
          } else {
            e -= 3;
            q = e;
          }
          out[q] = I[t];
          out[q + 1] = I[t + 1];
          out[q + 2] = I[t + 2];
        }
        return [out, a];
      };
      const place = (c, first) => {
        const count = c[5];
        if (!pg || pg.n + count > pg.cap) {
          const cap = Math.max(PAGE, count);
          pages.push(
            (pg = {
              b: d.createBuffer({
                label: 'vshade.i',
                size: cap * 4,
                usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
              }),
              n: 0,
              cap,
            }),
          );
        }
        d.queue.writeBuffer(pg.b, pg.n * 4, order(first, count)[0]);
        c[6] = pg.b;
        c[7] = pg.n;
        pg.n += count;
      };
      cap.v = cap.i = null;
      const B = 64,
        nb = Math.ceil(I.length / 3 / B),
        C = new Float32Array(nb * 3);
      for (let k = 0; k < nb; k++) {
        let x = 0,
          y = 0,
          z = 0,
          n = 0;
        for (let t = k * B * 3, e = Math.min(I.length, t + B * 3); t < e; t += 24) {
          const a = I[t] * 3;
          x += P[a];
          y += P[a + 1];
          z += P[a + 2];
          n++;
        }
        C[k * 3] = x / n;
        C[k * 3 + 1] = y / n;
        C[k * 3 + 2] = z / n;
      }
      const ranges = new Map();
      const centre = (first, count) => {
        const k0 = Math.ceil(first / 3 / B),
          k1 = Math.max(k0, Math.floor((first + count) / 3 / B) - 1);
        let x = 0,
          y = 0,
          z = 0,
          n = 0;
        for (let k = Math.min(k0, nb - 1); k <= Math.min(k1, nb - 1); k++) {
          x += C[k * 3];
          y += C[k * 3 + 1];
          z += C[k * 3 + 2];
          n++;
        }
        let a = 0;
        for (let t = first; t < first + count; t += 3) if (Lb[I[t]]) a += 3;
        return [x / n, y / n, z / n, (((first * 2654435761) >>> 0) / 4294967296 - 0.5) * 2, a, count, null, 0];
      };
      const draw = part.drawOpaque.bind(part);
      let cur = null;
      const late0 = [];
      save.attach({ P, I, Lb, draw, groupOf: (g) => groupDesc.get(g) });
      const late = [],
        late1 = late,
        binds = [],
        bufs = [];
      let pass = null,
        twin = null,
        ok = false,
        cp = null,
        mine = false,
        bound = null;
      const use = (b) => {
        if (bound !== b) {
          pass.setIndexBuffer(b, 'uint32');
          bound = b;
        }
      };
      const H = {
        setPipeline(p) {
          twin = twins.get(p) || null;
          ok = !!twin;
          if (cur) cur = save.fits(p);
          pass.setPipeline(p);
        },
        setBindGroup(i, g, ...r) {
          if (i >= 2) binds[i] = g;
          pass.setBindGroup(i, g, ...r);
        },
        setVertexBuffer(i, b, ...r) {
          if (i === 0 && (b !== vb || r[0])) ok = false;
          if (cur) cur = save.fitsBuffer(i, b);
          pass.setVertexBuffer(i, b, ...r);
        },
        setIndexBuffer(b, f, ...r) {
          mine = b === ib && !r[0];
          bound = b;
          pass.setIndexBuffer(b, f, ...r);
        },
        drawIndexed(count, inst = 1, first = 0, base = 0, fi = 0) {
          if (ok && mine && count && inst === 1 && !base) {
            let c = ranges.get(first);
            if (!c) ranges.set(first, (c = centre(first, count)));
            if (c[5] !== count) {
              use(ib);
              pass.drawIndexed(count, inst, first, base, fi);
              return;
            }
            const dd = Math.hypot(c[0] - cp[0], c[1] - cp[1], c[2] - cp[2]) / (1 + o.jitter * c[3]);
            const mid = twin.m && dd > (fi ? o.monMid : o.mid) ? twin.m : null;
            const A = dd > o.dist ? twin.v : mid,
              B = twin.s && dd > (fi ? o.monSolid : o.solidDist) ? twin.s : mid;
            const sv = cur ? save.range(first, count) : null;
            if (sv) {
              const f0 = sv[0],
                nl = sv[1],
                ns = sv[2];
              if (A === B) {
                if (nl + ns) {
                  if (A) {
                    late.push(nl + ns, f0, A);
                    api.stats.far += nl + ns;
                  } else {
                    use(cur.buf);
                    pass.drawIndexed(nl + ns, 1, f0, 0, fi);
                    api.stats.near += nl + ns;
                  }
                }
                return;
              }
              if (nl) {
                if (A) {
                  late.push(nl, f0, A);
                  api.stats.far += nl;
                } else {
                  use(cur.buf);
                  pass.drawIndexed(nl, 1, f0);
                  api.stats.near += nl;
                }
              }
              if (ns) {
                if (B) {
                  late.push(ns, f0 + nl, B);
                  api.stats.far += ns;
                } else {
                  use(cur.buf);
                  pass.drawIndexed(ns, 1, f0 + nl);
                  api.stats.near += ns;
                }
              }
              return;
            }
            if ((A || B) && binds.every((g) => !g || twinGroup(g))) {
              if (!c[6]) place(c, first);
              const nl = c[4],
                ns = count - nl,
                late = cur ? late0 : late1,
                sb = c[6],
                at = c[7];
              if (A === B) {
                late.push(count, at, A);
                bufs.push(sb);
                api.stats.far += count;
                return;
              }
              if (nl) {
                if (A) {
                  late.push(nl, at, A);
                  bufs.push(sb);
                  api.stats.far += nl;
                } else {
                  use(sb);
                  pass.drawIndexed(nl, 1, at);
                  api.stats.near += nl;
                }
              }
              if (ns) {
                if (B) {
                  late.push(ns, at + nl, B);
                  bufs.push(sb);
                  api.stats.far += ns;
                } else {
                  use(sb);
                  pass.drawIndexed(ns, 1, at + nl);
                  api.stats.near += ns;
                }
              }
              return;
            }
            api.stats.near += count;
          }
          if (mine) use(ib);
          pass.drawIndexed(count, inst, first, base, fi);
        },
      };
      const proxy = new Proxy(H, {
        get(t, k) {
          if (k in t) return t[k];
          const v = pass[k];
          return typeof v === 'function' ? v.bind(pass) : v;
        },
      });
      part.drawOpaque = (p, state) => {
        if (!o.on) return draw(p, state);
        cur = save.pick(state);
        late0.length = 0;
        bufs.length = 0;
        pass = p;
        cp = state.camera.position;
        late.length = 0;
        binds.length = 0;
        twin = null;
        ok = false;
        mine = false;
        bound = null;
        api.stats.far = api.stats.near = 0;
        draw(proxy, state);
        if (late.length) {
          if (cur) use(cur.buf);
          binds.forEach((g, i) => g && p.setBindGroup(i, twinGroup(g)));
          const done = new Set();
          for (let i = 0; i < late.length; i += 3) {
            const q = late[i + 2];
            if (done.has(q)) continue;
            done.add(q);
            p.setPipeline(q);
            for (let k = i; k < late.length; k += 3)
              if (late[k + 2] === q) {
                if (!cur) use(bufs[k / 3]);
                p.drawIndexed(late[k], 1, late[k + 1]);
              }
          }
        }
        if (late0.length) {
          binds.forEach((g, i) => g && p.setBindGroup(i, twinGroup(g)));
          for (let i = 0; i < late0.length; i += 3) {
            use(bufs[i / 3]);
            p.setPipeline(late0[i + 2]);
            p.drawIndexed(late0[i], 1, late0[i + 1]);
          }
        }
        pass = null;
      };
      const dispose = part.dispose;
      if (dispose)
        part.dispose = (...a) => {
          save.dispose();
          for (const g of pages) g.b.destroy();
          return dispose.apply(part, a);
        };
      api.part = part;
    },
  };
  return api;
}
