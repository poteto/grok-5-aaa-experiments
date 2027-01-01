import { declarations, gather, fnText, stripComments } from './wgsl.js';

const need = (v, what) => {
  if (v === undefined || v === null || v === false) throw new Error('water internals changed: ' + what);
  return v;
};
const lit = (v) => `(${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;

function half(a) {
  if (typeof Float16Array === 'function') return new Float16Array(a);
  const F = new Float32Array(1),
    U = new Uint32Array(F.buffer),
    o = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) {
    F[0] = a[i];
    const x = U[0],
      s = (x >>> 16) & 0x8000,
      e = ((x >>> 23) & 0xff) - 112;
    let m = x & 0x7fffff;
    if (e <= 0) {
      if (e < -10) {
        o[i] = s;
        continue;
      }
      m = (m | 0x800000) >> (1 - e);
      o[i] = s | ((m + 0x1000) >> 13);
    } else o[i] = e >= 31 ? s | 0x7bff : s + ((e << 10) + ((m + 0x1000) >> 13));
  }
  return o;
}
const unhalf = (h) => {
  const e = (h >> 10) & 31,
    m = h & 1023,
    v = e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24;
  return h & 0x8000 ? -v : v;
};

async function measure(device, tex, size) {
  const mip = Math.max(0, Math.log2(size) - 8),
    n = size >> mip,
    row = Math.max(256, n * 8);
  const b = device.createBuffer({ size: row * n, usage: 1 | 8 });
  const e = device.createCommandEncoder();
  e.copyTextureToBuffer({ texture: tex, mipLevel: mip }, { buffer: b, bytesPerRow: row }, [n, n]);
  device.queue.submit([e.finish()]);
  await b.mapAsync(1);
  const d = new Uint16Array(b.getMappedRange());
  let h = 0,
    h2 = 0,
    m = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = (j * row) / 2 + i * 4,
        v = unhalf(d[k]);
      h += v;
      h2 += v * v;
      m += unhalf(d[k + 3]);
    }
  b.destroy();
  const c = n * n;
  return { sd: Math.sqrt(Math.max(h2 / c - (h / c) ** 2, 1e-12)), mss: m / c };
}

export function rippleHeight(src) {
  let t = stripComments(src);
  const scale = { s: '1.0' };
  for (const m of t.matchAll(/\b(s\d+)\s*=\s*s\s*\*\s*([\d.]+|\$\w+)/g)) scale[m[1]] = m[2];
  const layer = {};
  for (const m of t.matchAll(/let\s+(\w+)\s*=\s*textureSampleGrad\(\s*srRipT\s*,\s*rep\s*,[^;]*?\*\s*(s\d*)\b/g))
    layer[m[1]] = need(scale[m[2]], 'ripple layer scale');
  need(Object.keys(layer).length, 'ripple layers');
  const sum = /var\s+sl\s*=[^;]*;/.exec(t);
  need(sum, 'ripple sum');
  let n = 0;
  const rep = sum[0].replace(/srUnrot\(\s*(\w+)\.yz\s*,\s*\w+\s*\)/g, (_, v) => {
    n++;
    return `vec2f(${v}.x / (${need(layer[v], 'ripple layer ' + v)} * $srRipS))`;
  });
  need(n === Object.keys(layer).length, 'ripple sum terms');
  t = t.replace(sum[0], rep);
  t = t.replace(
    /let\s+(w\d+)\s*=\s*cos\((dd\s*\*\s*([\d.]+)[^;]*)\);/g,
    (_, w, arg, k) => `let ${w} = sin(${arg}) / ${k};`,
  );
  t = t.replace(/sl\s*\+=\s*dir\s*\*/g, 'sl += vec2f(1.0) *');
  return t.replace(/\bfn\s+srRipple\b/, 'fn btRippleH');
}

function shoreMix(surf) {
  const s = stripComments(surf);
  const a = s.search(/let\s+slope\s*=/),
    b = /var\s+sl\s*=[^;]*;/.exec(s.slice(a));
  need(a >= 0 && b, 'near-shore mix');
  let t = s.slice(a, a + b.index + b[0].length);
  const before = t;
  t = t.replace(
    /textureSampleGrad\(\s*waveT\s*,\s*rep\s*,\s*rest\s*\*\s*inv\s*,[^;]*?\)\.yz/,
    'vec2f(textureSampleLevel(waveT, rep, rest * inv, btLod).x)',
  );
  need(t !== before, 'kept open sea');
  need(/srRipple\(/.test(t), 'ripple call');
  t = t
    .replace(/var\s+sh\s*=[^;]*;/, '')
    .replace(/if\s*\([^{]*\)\s*\{\s*sh\s*=[^}]*\}/, '')
    .replace(/let\s+(sunL|skyL)\s*=[^;]*;/g, '');
  return t.replace(/\bsrRipple\(/, 'btRippleH(');
}

function plainMix(K) {
  const k = (n, d) => lit(Number.isFinite(K[n]) ? K[n] : d);
  return `let slope = vec2f(textureSampleLevel(waveT, rep, rest * inv, btLod).x) * mix(${k('calm', 0.3)} * 0.35, 1.0, smoothstep(0.0, 0.95, saturate(f.z)));
  var rp = btRippleH(rest, side * minor * ${k('srFoot', 0.55)}, Vh * major * ${k('srFoot', 0.55)}, t, m, m1);
  let hush = smoothstep(${k('srHushA', 0.19)}, ${k('srHushB', 0.28)}, f.w);
  var sl = rp.xy * mix(1.0, ${k('srHush', 0.65)}, hush) + slope * ${k('srKeep', 0.5)} * (1.0 - m.w * 0.7) * mix(0.2, 1.0, rp.z);`;
}

function clockOf(...texts) {
  for (const t of texts) {
    const m =
      /\.t\s*\*\s*[\w.]*timeScale\s*\)?\s*\+\s*([\d.]+)/.exec(t || '') ||
      /timeScale[^;\n]{0,20}\+\s*([\d.]+)/.exec(t || '');
    if (m && Number.isFinite(+m[1])) return { offset: +m[1], found: true };
  }
  return { offset: 100, found: false };
}

const TIERS = ['exact', 'simple', 'level', 'sea'];

export async function sampleWater(ctx, bodies, times, o = {}) {
  const why = [];
  for (let i = Math.max(0, TIERS.indexOf(o.tier)); i < TIERS.length; i++) {
    try {
      const r = await probe(ctx, bodies, times, { ...o, tier: i });
      r.tier = { tier: TIERS[i], ...(why.length ? { why } : {}), ...r.notes };
      return r;
    } catch (e) {
      if (e && e.fatal) throw e;
      why.push(TIERS[i] + ': ' + String((e && e.message) || e).slice(0, 200));
      if (e && e.skip) i = Math.max(i, e.skip - 1);
    }
  }
  throw new Error(why.join(' | '));
}
const fatal = (m) => Object.assign(new Error(m), { fatal: true });
const skipTo = (m, tier) => Object.assign(new Error(m), { skip: TIERS.indexOf(tier) });

async function probe(ctx, bodies, times, o) {
  const t0 = performance.now(),
    device = ctx.device;
  const api = ctx.get && ctx.get('water');
  if (!api || !api.defaults || typeof api.stats !== 'function')
    throw fatal('water internals changed: no spectral water');
  if (ctx.isStandin && ctx.isStandin('water')) throw fatal('water is a stand-in');
  let root = o.root || null;
  if (!root)
    for (const n of ['water-spectral', 'water'])
      if (ctx.get(n) === api) {
        root = ctx.url(`../${n}/`);
        break;
      }
  if (!root) throw fatal('water internals changed: unknown water part');
  const imp = (f) => import(root + f);
  const text = async (f) => {
    const r = await fetch(root + f);
    need(r.ok, f);
    return r.text();
  };
  let clock = clockOf(String(api.update));
  if (!clock.found) clock = clockOf(await text('index.js').catch(() => ''));
  const offset = clock.offset,
    notes = {};
  if (!clock.found) notes.clock = 'assumed';
  let mods;
  try {
    mods = await Promise.all(['sea.js', 'fft.js', 'noise.js', 'field.js', 'shader.js'].map(imp));
  } catch (e) {
    throw fatal('water modules: ' + ((e && e.message) || e));
  }
  const [sea, fft, noise, fieldM, sh] = mods;
  if (!(
    sea.buildSea &&
    sea.createSea &&
    fft.cpipe &&
    noise.NOISE &&
    noise.MIP1 &&
    fieldM.bakeField &&
    sh.COMMON &&
    sh.KNOB_NAMES
  ))
    throw fatal('water internals changed: modules');
  const EXTS = ((await imp('ext/list.js').catch(() => ({}))).EXTS || []).filter(Boolean);
  if (EXTS.some((e) => e.createWaves)) throw fatal('water internals changed: another wave source');
  const base = { ...api.defaults },
    K = { ...base },
    P = {};
  const saved = { ...(ctx.savedParams || {}), ...((ctx.options && ctx.options.params) || {}) };
  for (const k in saved) if (k.startsWith('water.')) P[k.slice(6)] = saved[k];
  const g = (k) => P[k] ?? 1;
  K.a0 = base.a0 * g('chop');
  K.a2 = base.a2 * g('chop');
  K.relief = base.relief * g('relief');
  K.gust = base.gust * g('gusts');
  if ('srRip' in base) {
    K.srRip = base.srRip * g('chop');
    K.srGrp = base.srGrp * Math.min(g('gusts'), 1.5);
  }
  const knob = (s) => s.replace(/\$([A-Za-z0-9]+)/g, (_, n) => lit(+need(K[n], 'knob ' + n)));
  const tier = o.tier;
  const owned = [];
  const own = (r) => (owned.push(r), r);
  device.pushErrorScope('validation');
  let scoped = true;
  try {
    const seed = (ctx.seed ?? 1) | 0;
    const lw = (ctx.layout && ctx.layout.wind) || ctx.wind,
      wl = Math.hypot(lw.dir[0], lw.dir[1]) || 1;
    const wd = [lw.dir[0] / wl, lw.dir[1] / wl],
      windAng = Math.atan2(wd[1], wd[0]);
    const T = ctx.terrain,
      L = ctx.layout;
    const spec = sea.buildSea(K, windAng + (K.windTurn || 0), seed);
    const up = (data, w, h, layers = 1) => {
      const t = own(device.createTexture({ size: [w, h, layers], format: 'rgba16float', usage: 6 }));
      device.queue.writeTexture(
        { texture: t },
        data instanceof Uint16Array ? data : half(data),
        { bytesPerRow: w * 8, rowsPerImage: h },
        [w, h, layers],
      );
      return t;
    };
    const fld = fieldM.bakeField({ ...L, height: (x, z) => T.height(x, z), cover: (x, z) => T.cover(x, z) }, wd, 512);
    const NN = noise.NOISE_N,
      nm = Math.round(Math.log2(NN)) + 1;
    const nzT = own(device.createTexture({ size: [NN, NN], format: 'rgba16float', mipLevelCount: nm, usage: 12 }));
    {
      const v = (m) => nzT.createView({ baseMipLevel: m, mipLevelCount: 1 });
      const A = fft.cpipe(device, noise.NOISE, 'boats.noise'),
        B = fft.cpipe(device, noise.MIP1, 'boats.mip');
      const e = device.createCommandEncoder(),
        p = e.beginComputePass();
      p.setPipeline(A.pipe);
      p.setBindGroup(0, A.group([v(0)]));
      p.dispatchWorkgroups(NN / 8, NN / 8);
      p.setPipeline(B.pipe);
      for (let m = 1; m < nm; m++) {
        const s = Math.ceil((NN >> m) / 8);
        p.setBindGroup(0, B.group([v(m - 1), v(m)]));
        p.dispatchWorkgroups(s, s);
      }
      p.end();
      device.queue.submit([e.finish()]);
    }
    const CN = Math.min(K.field || 1024, o.field || 512);
    const waves = own(sea.createSea(device, spec, nzT.createView(), CN));
    const wopt = { chopK: K.chopK, leanK: K.leanK, crestK: K.crestK, mod: K.ride, env: K.env };
    {
      const e = device.createCommandEncoder();
      waves.update(e, 37, wopt);
      device.queue.submit([e.finish()]);
    }
    const measP = measure(device, waves.comp, waves.CN);
    const shoreExt = EXTS.find((e) => e.knobs && 'srOn' in e.knobs);
    const other = EXTS.filter((e) => e !== shoreExt && (e.init || (e.hooks && (e.hooks.vertex || e.hooks.amps))));
    if (other.length) notes.ignored = other.length;
    let shore = null;
    if (shoreExt && K.srOn > 0 && tier < 3) {
      const dir = 'ext/shore/';
      let M,
        W,
        src,
        sw,
        R = null;
      try {
        [M, W, src, sw] = await Promise.all([
          imp(dir + 'map.js'),
          imp(dir + 'wgsl.js'),
          text(dir + 'index.js'),
          fetch(root + dir + 'swash.bin')
            .then((r) => {
              need(r.ok, 'swash.bin');
              return r.arrayBuffer();
            })
            .then((b) => {
              const h = new Uint8Array(b, 0, Math.min(2, b.byteLength));
              return h[0] === 0x1f && h[1] === 0x8b
                ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
                : b;
            }),
        ]);
        need(M.bakeShore && (W.COMMON || (shoreExt.hooks && shoreExt.hooks.common)), 'shore modules');
      } catch (e) {
        throw skipTo(e.message, 'sea');
      }
      if (tier < 2) {
        try {
          R = await imp(dir + 'ripples.js');
          need(R.createRipples && R.RIP && W.SURF, 'ripple modules');
        } catch (e) {
          throw skipTo(e.message, 'level');
        }
      }
      const res = +((/bakeShore\([^)]*?(\d{3,4})\s*\)/.exec(src) || [])[1] || 768);
      const swd = /swT\s*=\s*own\(device\.createTexture\(\{\s*size:\s*\[(\d+),\s*(\d+),\s*(\d+)\]/.exec(src) || [
        0, 256, 33, 4,
      ];
      if (sw.byteLength !== swd[1] * swd[2] * swd[3] * 8) throw skipTo('water internals changed: swash table', 'sea');
      let map;
      try {
        map = M.bakeShore(ctx, fld, res);
      } catch (e) {
        throw skipTo('shore map: ' + e.message, 'sea');
      }
      const layers = map.data.length / (map.N * map.N * 4);
      const rip = R ? own(R.createRipples(device, fft.cpipe, seed)) : null;
      shore = {
        map,
        rip,
        W,
        common: (shoreExt.hooks && shoreExt.hooks.common) || W.COMMON,
        RIP: R ? R.RIP : { size: 12.8 },
        mapT: up(map.data, map.N, map.N, layers),
        swT: up(new Uint16Array(sw), +swd[1], +swd[2], +swd[3]),
      };
    }
    const meas = await measP;
    const st = api.stats();
    let sd = meas.sd;
    if (st && st.hs > 0 && Math.abs(st.hs - sd * 4) > 0.0015) sd = st.hs / 4;
    if (st && st.tp > 0 && !(Math.abs(st.tp - spec.tp) < 0.02))
      throw fatal('water internals changed: sea state differs');
    const tSetup = performance.now();
    const common = declarations(sh.COMMON);
    const uni = need(
      common.find((d) => d.name === 'Uni'),
      'Uni',
    );
    const fields = [
      ...uni.text
        .slice(uni.text.indexOf('{') + 1, uni.text.lastIndexOf('}'))
        .matchAll(/(\w+)\s*:\s*(vec4f|array<vec4f,\s*(\d+)u?>)/g),
    ];
    const at = {};
    let nf = 0;
    for (const f of fields) {
      at[f[1]] = nf;
      nf += (f[3] ? +f[3] : 1) * 4;
    }
    for (const k of ['cam', 'misc', 'wind', 'sea', 'fld', 'b0', 'k']) need(k in at, 'Uni.' + k);
    const U = new Float32Array(nf);
    U.set([wd[0], wd[1], K.U || 5.5, 0], at.wind);
    U.set([sd * 4, spec.tp, spec.len, sd], at.sea);
    U.set([fld.x0, fld.z0, 1 / fld.ext, fld.ext], at.fld);
    U.set([1 / spec.bands[0].size, meas.mss, waves.CN, sd], at.b0);
    sh.KNOB_NAMES.forEach((n, i) => {
      U[at.k + i] = K[n] ?? 0;
    });
    const libs = [common],
      override = {};
    const has = (n) => common.some((d) => d.name === n);
    const region = has('region') && has('setRegion') && ['rgA', 'rgF', 'rgR'].every((n) => n in K);
    let body = `
  let f = field(p);
  var level = surge(p, f);
  var A = amps(p, f);
  ${
    region
      ? `let rg = region(p);
  setRegion(rg);
  A.a *= vec2f(mix(1.0, $rgA, rg), mix(1.0, $rgF, rg));
  let rel = $relief * mix(1.0, $rgR, rg);`
      : 'let rel = $relief;'
  }
  var wave = h0(p * U.b0.x, btLod, A.mixw) * A.a.x * rel * smoothstep(0.05, 0.6, -f.x);
  var w = 0.0;`;
    if (shore) {
      body += `
  let dd = max(distance(vec3f(p.x, 0.0, p.y), btCam.xyz), 1.0);
  w = srWeight(p, f, dd, btCam.y / dd);
  if (abs(f.y) < 12.0 && w > 0.0) { level = mix(level, srLevel(p, f), w); }`;
    }
    if (shore && shore.rip) {
      const rot =
        'fn srRot(v: vec2f, c: vec2f) -> vec2f { return vec2f(c.x * v.x + c.y * v.y, -c.y * v.x + c.x * v.y); }';
      let mixs;
      try {
        const surf = declarations(shore.W.SURF).filter((d) => d.kind !== 'bind' && d.name !== 'U');
        libs.push(surf, declarations(rot), [
          { name: 'srRipT', kind: 'bind', text: '@group(0) @binding(0) var srRipT: texture_2d<f32>;' },
        ]);
        override.btRippleH = rippleHeight(need(fnText(shore.W.SURF, 'srRipple'), 'srRipple').text);
      } catch (e) {
        throw skipTo(e.message, 'level');
      }
      mixs = tier === 0 ? shoreMix(shore.W.SURF) : plainMix(K);
      body += `
  if (w > 0.0) {
    let rest = p; let t = btCam.w; let inv = U.b0.x;
    let m = srMap(p, 0); let m1 = srMap(p, 1);
    let side = vec2f(1.0, 0.0); let Vh = vec2f(0.0, 1.0); let minor = btFoot; let major = btFoot;
    ${mixs}
    wave = mix(wave, sl.x, w);
  }`;
    }
    const nPts = bodies.reduce((a, b) => a + b.pts.length, 0);
    const main = knob(`
var<private> btCam: vec4f; var<private> btMisc: vec4f; var<private> btLod: f32; var<private> btFoot: f32;
fn btProbe(p: vec2f) -> vec4f {${body}
  return vec4f(level, wave, w, A.a.x);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= ${nPts}u) { return; }
  let q = btIn[i * 2u]; let e = btIn[i * 2u + 1u];
  btCam = vec4f(e.xyz, U.cam.w); btMisc = vec4f(0.0, 0.0, 0.0, e.w); btFoot = q.z; btLod = q.w;
  let r = btProbe(q.xy);
  let step = u32(U.wind.w);
  btOut[step * ${nPts}u + i] = vec2f(r.x, r.y);
  if (step == 0u) { btInfo[i] = vec4f(r.z, r.w, 0.0, 0.0); }
}`);
    const fix = (d) =>
      d.kind === 'fn' ? { ...d, text: d.text.replace(/\bU\.cam\b/g, 'btCam').replace(/\bU\.misc\b/g, 'btMisc') } : d;
    const G = gather(
      main,
      libs.map((l) => l.map(fix)),
      Object.fromEntries(Object.entries(override).map(([k, v]) => [k, knob(v)])),
    );
    const lin = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' };
    const ub = own(device.createBuffer({ size: U.byteLength, usage: 64 | 8 }));
    const res = {
      U: { buffer: ub },
      rep: device.createSampler({ ...lin, addressModeU: 'repeat', addressModeV: 'repeat' }),
      clp: device.createSampler(lin),
      waveT: waves.compView,
      fldT: up(fld.data, fld.N, fld.N).createView(),
      nzT: nzT.createView(),
    };
    if (shore) {
      const { map, rip, RIP } = shore;
      const S = new Float32Array([
        map.x0,
        map.z0,
        1 / map.ext,
        map.cell,
        Math.cos(windAng),
        Math.sin(windAng),
        1 / RIP.size,
        rip ? rip.mss : 0,
        0.5,
        1,
        1,
        1,
        1,
        1,
        0,
        1,
      ]);
      const sb = own(device.createBuffer({ size: 64, usage: 64 | 8 }));
      device.queue.writeBuffer(sb, 0, S);
      Object.assign(res, {
        srU: { buffer: sb },
        srMapT: shore.mapT.createView({ dimension: '2d-array' }),
        srSwT: shore.swT.createView({ dimension: '2d-array' }),
        srRipT: rip ? rip.view : null,
      });
    }
    const inp = new Float32Array(nPts * 8);
    const texel = spec.bands[0].size / waves.CN;
    let k = 0;
    for (const b of bodies)
      for (const p of b.pts) {
        const foot = b.foot || 0.3;
        inp.set(
          [p[0], p[1], foot, Math.max(0, Math.log2(foot / texel)), b.eye[0], b.eye[1], b.eye[2], b.lodY ?? b.eye[1]],
          k * 8,
        );
        k++;
      }
    const inB = own(device.createBuffer({ size: inp.byteLength, usage: 128 | 8 }));
    device.queue.writeBuffer(inB, 0, inp);
    const bytes = nPts * times.length * 8;
    const outB = own(device.createBuffer({ size: bytes, usage: 128 | 4 })),
      infoB = own(device.createBuffer({ size: nPts * 16, usage: 128 | 4 }));
    const rb = own(device.createBuffer({ size: bytes + nPts * 16, usage: 1 | 8 }));
    let decl = '',
      entries = [];
    const add = (d, r) => {
      const i = entries.length;
      decl += `@group(0) @binding(${i}) ${d}\n`;
      entries.push({ binding: i, resource: r });
    };
    for (const d of G.binds)
      add(d.text.replace(/@group\(\d+\)\s*@binding\(\d+\)\s*/, ''), need(res[d.name], 'binding ' + d.name));
    add('var<storage, read> btIn: array<vec4f>;', { buffer: inB });
    add('var<storage, read_write> btOut: array<vec2f>;', { buffer: outB });
    add('var<storage, read_write> btInfo: array<vec4f>;', { buffer: infoB });
    const code = decl + knob(G.code) + '\n' + main;
    const mod = device.createShaderModule({ code, label: 'boats.probe' });
    const errs = (await mod.getCompilationInfo()).messages.filter((m) => m.type === 'error');
    if (errs.length) {
      const Ls = code.split('\n');
      throw new Error(
        'water probe: ' +
          errs
            .slice(0, 3)
            .map((e) => `${e.message} | ${Ls[e.lineNum - 1]}`)
            .join('; '),
      );
    }
    const pipe = await device.createComputePipelineAsync({
      label: 'boats.probe',
      layout: 'auto',
      compute: { module: mod, entryPoint: 'main' },
    });
    const bg = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries });
    device.queue.writeBuffer(ub, 0, U);
    const tBuild = performance.now();
    const ts = K.timeScale ?? 1;
    const useRip = shore && shore.rip && bodies.some((b) => b.eye[1] < 30);
    for (let i = 0; i < times.length; i++) {
      const t = times[i] * ts + offset;
      const e = device.createCommandEncoder();
      waves.update(e, t, wopt);
      if (useRip) shore.rip.update(e, t, K.srSharp);
      U[at.cam + 3] = t;
      U[at.wind + 3] = i;
      device.queue.writeBuffer(ub, 0, U, 0, at.wind + 4);
      const p = e.beginComputePass();
      p.setPipeline(pipe);
      p.setBindGroup(0, bg);
      p.dispatchWorkgroups(Math.ceil(nPts / 64));
      p.end();
      if (i === times.length - 1) {
        e.copyBufferToBuffer(outB, 0, rb, 0, bytes);
        e.copyBufferToBuffer(infoB, 0, rb, bytes, nPts * 16);
      }
      device.queue.submit([e.finish()]);
    }
    scoped = false;
    const err = await device.popErrorScope();
    if (err) throw new Error('water probe: ' + err.message);
    await rb.mapAsync(1);
    const all = new Float32Array(rb.getMappedRange().slice(0));
    rb.unmap();
    const data = all.subarray(0, bytes / 4),
      info = all.subarray(bytes / 4);
    for (let i = 0; i < data.length; i++)
      if (!Number.isFinite(data[i]) || Math.abs(data[i]) > 2) throw new Error('water probe returned nonsense');
    const per = [];
    k = 0;
    for (const b of bodies) {
      let w = 0,
        a = 0;
      for (let i = 0; i < b.pts.length; i++) {
        w += info[(k + i) * 4];
        a += info[(k + i) * 4 + 1];
      }
      per.push({ first: k, n: b.pts.length, shore: w / b.pts.length, amp: a / b.pts.length });
      k += b.pts.length;
    }
    const t1 = performance.now();
    return {
      data,
      nPts,
      per,
      notes,
      sea: { sd, tp: spec.tp, len: spec.len },
      ms: { setup: Math.round(tSetup - t0), build: Math.round(tBuild - tSetup), sample: Math.round(t1 - tBuild) },
    };
  } finally {
    if (scoped) device.popErrorScope().catch(() => {});
    for (const r of owned)
      try {
        r.destroy ? r.destroy() : r.dispose();
      } catch {}
  }
}
