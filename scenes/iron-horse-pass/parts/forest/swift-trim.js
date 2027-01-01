const no = () => {
  throw 0;
};
const bare = (s) => s.replace(/\/\/[^\n]*/g, '');
const once = (s, a) => {
  const i = s.indexOf(a);
  if (i < 0 || s.indexOf(a, i + 1) >= 0) no();
  return i;
};
const sub = (s, a, b) => {
  const i = once(s, a);
  return s.slice(0, i) + b + s.slice(i + a.length);
};
const close = (s, a, o = '{', c = '}') => {
  let d = 0;
  for (let i = a; i < s.length; i++) {
    if (s[i] === o) d++;
    else if (s[i] === c && !--d) return i;
  }
  no();
};
const warn = (e) => console.warn('swift trim:', e?.message || e);
const note = (k) => {
  const S = ((globalThis.__swiftStats ||= {}).trim ||= {});
  S[k] = (S[k] || 0) + 1;
};
const trimOn = (ctx) =>
  !ctx.baking &&
  ctx.quality !== 'ref' &&
  !!ctx.device &&
  !ctx.engine?.isolate &&
  !globalThis.__hiddenProbe &&
  ctx.query?.get('swift.trim') !== '0';
function cut(b, open) {
  for (let i; (i = b.search(open)) >= 0;) {
    const p = b.indexOf('(', i),
      q = close(b, p, '(', ')'),
      a = b.indexOf('{', q);
    if (
      a < 0 ||
      b.slice(q + 1, a).trim() ||
      /\belse\s*$/.test(b.slice(0, i)) ||
      b
        .slice(p + 1, q)
        .replace(/\([^()]*\)/g, '')
        .includes('|')
    )
      no();
    const e = close(b, a),
      m = /^\s*else\s*\{/.exec(b.slice(e + 1));
    let end = e + 1,
      rest = '';
    if (m) {
      const a2 = e + m[0].length;
      end = close(b, a2) + 1;
      if (/^\s*else/.test(b.slice(end))) no();
      rest = b.slice(a2, end);
    } else if (/^\s*else/.test(b.slice(end))) no();
    b = b.slice(0, i) + rest + b.slice(end);
  }
  return b;
}
function shadowOnly(code) {
  const k = once(code, 'fn cull('),
    a = code.indexOf('{', k),
    e = close(code, a);
  let b = bare(code.slice(a + 1, e));
  b = sub(b, 'let shadow = tu.misc.y > 0.5;', 'let shadow = true;');
  b = cut(b, /\bif \(!shadow(?: &&|\))/);
  if (b.includes('let stiff = select(1.0, 0.0, isLog) * tu.misc.x;'))
    b = cut(
      sub(b, 'let stiff = select(1.0, 0.0, isLog) * tu.misc.x;', 'let stiff = 0.0;'),
      /\bif \(stiff > 0\.0(?: &&|\))/,
    );
  return code.slice(0, a + 1) + b + code.slice(e);
}
export function trimCull(ctx, only, code, make) {
  if (!only || !trimOn(ctx)) return make(code);
  let c;
  try {
    c = shadowOnly(code);
  } catch {
    return make(code);
  }
  note('cull');
  return make(c).catch((e) => {
    warn(e);
    return make(code);
  });
}
const LIGHT = `
@group(1) @binding(0) var<storage, read> swT: array<vec4f>;
@group(1) @binding(1) var<storage, read_write> swO: array<vec4f>;
@group(1) @binding(2) var<uniform> swK: vec4u;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= arrayLength(&swT) / swK.x) { return; }
  let o = i * swK.x; let w = i * 6u;
  let P = swT[o]; let R = swT[o + 1u]; let ln = swT[o + 2u]; let nb = swT[o + 4u];
  let cb = ln[swK.y]; let kind = swT[o + swK.z / 4u][swK.z % 4u];
  let H = P.w; let L = frame.sunDir.xyz;
  let cp = P.xyz + vec3f(0.0, H * 0.8, 0.0);
  let Fd = field(cp); let m = fieldM(Fd);
  swO[w] = vec4f(m, sunAtt(cp));
  swO[w + 1u] = vec4f(clamp(ambientAvg(P.xyz + vec3f(0.0, max(H * cb, 1.5), 0.0)) / max(m, vec3f(1e-4)), vec3f(0.2), vec3f(2.0)), swT[o + 5u].x);
  let c2 = smUV(frame.sm1, cp);
  let inmap = max(abs(c2.x - 0.5), abs(c2.y - 0.5)) < 0.49;
  let lh = normalize(L.xz + vec2f(1e-4)); let pp = vec2f(-lh.y, lh.x);
  let Rr = R.z;
  var acc: array<f32, 12>; var open = 0.0;
  for (var b = select(0, -1, swK.w == 1u); b < 4; b++) {
    let u = f32(b) / 3.0; let hh = mix(min(cb, 0.6) * 0.8, 0.95, u) * H;
    let base = P.xyz + vec3f(ln.x * hh, hh, ln.y * hh);
    let tv = terrainSunVis(select(base + vec3f(0.0, 0.5, 0.0), cp, b < 0));
    if (b < 0) { open = tv; continue; }
    if (b > 0 && swK.w == 2u) { open = max(open, tv); }
    let rr = Rr * mix(1.0, 0.4, u);
    let nbv = mix(mix(nb.x, nb.y, saturate(u * 2.0)), nb.z, saturate(u * 2.0 - 1.0));
    for (var s = 0; s < 3; s++) {
      let off = pp * (f32(s) - 1.0) * rr * 0.85;
      var v = nbv;
      if (inmap) {
        let ex = clamp(Rr * 1.25 / max(length(L.xz), 0.3), 0.5, (H - hh) / max(L.y, 0.1) + 0.6);
        let q = base + vec3f(off.x, 0.0, off.y) + L * ex;
        v = 0.0;
        for (var k = 0; k < 4; k++) { let d = rot2(k, f32(b + s), 4.0); v += objShadow1(q + vec3f(pp.x * d.x, d.y, pp.y * d.x) * (0.5 + Rr * 0.3)); }
        v = min(v * 0.25, 0.15 + 0.85 * nbv);
      }
      acc[b * 3 + s] = tv * select(0.14 + 0.86 * v, 0.16 + 0.84 * sqrt(v), kind < 0.5);
    }
  }
  swO[w + 2u] = vec4f(vec3f(Fd.g.y, Fd.g.z, Fd.g.w) / max(Fd.g.x, 1e-4), open);
  swO[w + 3u] = vec4f(acc[0], acc[1], acc[2], acc[3]); swO[w + 4u] = vec4f(acc[4], acc[5], acc[6], acc[7]); swO[w + 5u] = vec4f(acc[8], acc[9], acc[10], acc[11]);
}`;
const KNOWN = [639978908, 991315498];
const shared = new WeakMap();
const rebind = (c) =>
  c.replace(
    /@binding\((\d+)\)(\s*var<storage,\s*(read|read_write)>)/g,
    (m, n, r, w) => `@binding(${w === 'read_write' ? 1 : n === '0' ? 0 : 8 + +n})${r}`,
  );
function lightForm(code) {
  const s = bare(code).replace(/\s+/g, ''),
    c = s.indexOf('@compute');
  const a = /@group\(1\)@binding\(0\)var<storage,read>(\w+):array<(\w+)>;/.exec(s),
    b = /@group\(1\)@binding\(\d+\)var<storage,read_write>(\w+):array<(\w+)>;/.exec(s);
  if (!a || !b || c < 0) return null;
  const st = (n) => {
    const f = ((new RegExp(`struct${n}\\{([^}]*)\\}`).exec(s) || [])[1] || '').split(',').filter(Boolean);
    return f.every((x) => /^\w+:vec4f$/.test(x)) ? f.map((x) => x.split(':')[0]) : [];
  };
  const I = st(a[2]),
    O = st(b[2]);
  if (O.length !== 6 || ['p', 'r', 'ln', 0, 'nb', 'nb2'].some((n, i) => n && I[i] !== n)) return null;
  let t = s
    .slice(c)
    .replace(new RegExp(`\\b${a[1]}\\b`, 'g'), 'IN')
    .replace(new RegExp(`\\b${b[1]}\\[`, 'g'), 'OUT[')
    .replace(`varF:${b[2]};`, 'varF:FS;');
  O.forEach((n, i) => {
    t = t.replace(new RegExp(`\\bF\\.${n}\\b`, 'g'), 'F._' + i);
  });
  const cb = /max\(H\*T\.ln\.([xyzw]),1\.5\)/.exec(t)?.[1],
    kd = /T\.(\w+)\.([xyzw])<0\.5\);/.exec(t);
  if (!cb || !kd || !I.includes(kd[1])) return null;
  t = t.replace(`T.ln.${cb},1.5`, 'CB,1.5').replace(`min(T.ln.${cb},`, 'min(CB,').replace(kd[0], 'KD<0.5);');
  let mode = t.includes('F._2.w=open;') ? 2 : 0;
  if (!mode && t.includes('1e-4),terrainSunVis(cp));')) {
    t = t.replace('1e-4),terrainSunVis(cp));', '1e-4),0.0);');
    mode = 1;
  }
  let h = 7;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619) >>> 0;
  return KNOWN.includes(h) ? [I.length, 'xyzw'.indexOf(cb), I.indexOf(kd[1]) * 4 + 'xyzw'.indexOf(kd[2]), mode] : null;
}
function light(ctx, code) {
  const dev = ctx.device;
  if (!dev) return null;
  let S = shared.get(dev);
  if (!S) {
    if (!ctx.frameBGL) return null;
    shared.set(dev, (S = { on: trimOn(ctx), L: new Map(), U: new Map() }));
  }
  if (!S.on) return null;
  if (S.L.has(code)) return S.L.get(code);
  const k = lightForm(code);
  if (k && !S.pipe) {
    S.lay = dev.createBindGroupLayout({
      entries: ['read-only-storage', 'storage', 'uniform'].map((type, binding) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type },
      })),
    });
    S.make = (c) =>
      ctx
        .shader(ctx.commonWGSL + c, 's2-light')
        .then((module) =>
          dev.createComputePipelineAsync({
            label: 's2-light',
            layout: dev.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, S.lay] }),
            compute: { module, entryPoint: 'main' },
          }),
        );
    S.pipe = S.make(LIGHT);
    S.pipe.catch(warn);
  }
  const L = k ? { S, k } : null;
  S.L.set(code, L);
  return L;
}
export function lightPipe(ctx, code, own) {
  const L = light(ctx, code);
  if (!L) return own();
  note('light');
  return L.S.pipe.catch(() => L.S.make(rebind(code)));
}
export function lightGroup(ctx, code, trees, out, own) {
  const L = light(ctx, code);
  if (!L) return own();
  const { S, k } = L;
  let u = S.U.get(k);
  if (!u) S.U.set(k, (u = ctx.buffer(new Uint32Array(k), GPUBufferUsage.UNIFORM)));
  return ctx.device.createBindGroup({
    layout: S.lay,
    entries: [trees, out, u].map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
}
