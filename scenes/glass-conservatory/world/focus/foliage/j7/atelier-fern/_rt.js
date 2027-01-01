import { LIB, bind, plainAll, loadTextures } from '../kit.js';

const RE = /fn\s+materialSurface\s*\(/;
const reg = (e) =>
  (e.atRT ||= { layers: [], made: new Map(), jobs: [], was: null, hooked: false, fams: new Set(), tex: {} });

const strip = (s) => (s || '').replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');
function body(src, name) {
  const m = new RegExp(`fn\\s+${name}\\s*\\(\\s*(\\w+)\\s*:\\s*SurfaceIn\\s*,?\\s*\\)\\s*->\\s*Surface\\s*\\{`).exec(
    src,
  );
  if (!m) return null;
  const o = m.index + m[0].length;
  let d = 1,
    i = o;
  for (; i < src.length && d; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') d--;
  }
  return d ? null : { arg: m[1], text: src.slice(o, i - 1) };
}

export function probeOf(l) {
  const src = strip(l.surface),
    calls = [...src.matchAll(/\bfolPrev\s*\(/g)];
  if (!calls.length) return { kind: 'none' };
  const B = body(src, `fol${l.id}Surface`);
  if (!B || (B.text.match(/\bfolPrev\s*\(/g) || []).length !== calls.length) return null;
  const re = /(?:\b(?:var|let)\s+\w+\s*(?::\s*Surface\s*)?=|\breturn|\b\w+\s*=)\s*folPrev\s*\(\s*(\w+)\s*\)\s*;/g,
    C = [...B.text.matchAll(re)];
  if (C.length !== calls.length) return null;
  const pre = B.text.slice(0, C[C.length - 1].index);
  if (/\b(loop|for|while|switch|break|continue)\b/.test(pre)) return null;
  if (C.every((c) => c[1] === B.arg)) return { kind: 'same' };
  let out = '',
    at = 0;
  for (const c of C) {
    out += B.text.slice(at, c.index).replace(/\breturn\b[^;]*;/g, `return ${B.arg};`) + `return ${c[1]};`;
    at = c.index + c[0].length;
  }
  let d = 0;
  for (const ch of out) {
    if (ch === '{') d++;
    else if (ch === '}') d--;
  }
  return {
    kind: 'probe',
    code: `fn fol${l.id}Probe(${B.arg}: SurfaceIn) -> SurfaceIn {${out}${d ? '}'.repeat(d) + ` return ${B.arg};` : ''} }`,
  };
}

function tables(src) {
  return (
    src &&
    src.replace(/var<private>\s+(\w+)\s*:\s*(array<[^;=]*>)\s*=\s*(array<[^;=]*>\s*\([^;]*\))\s*;/g, (m, n, t, v) =>
      new RegExp(`(&\\s*${n}\\b|\\b${n}\\s*(\\[[^\\]]*\\])?(\\.\\w+)?\\s*([-+*/%&|^]?=)(?!=))`).test(src)
        ? m
        : `const ${n}: ${t} = ${v};`,
    )
  );
}

export function wrap(m, all) {
  if (!m?.wgsl || !RE.test(m.wgsl) || m.wgsl.includes('var<private> folAtWho')) return m;
  const layers = all.filter((l) => !l.post).sort((a, b) => (b.prio || 0) - (a.prio || 0)),
    posts = all.filter((l) => l.post).sort((a, b) => (a.prio || 0) - (b.prio || 0));
  const coded = m.wgsl.includes('var<private> folOccK'),
    inner = coded ? 'folOccBase' : 'materialSurface',
    outer = m.wgsl.includes('var<private> folF');
  const ren = (s) =>
    tables(s || '')
      .replace(/\bfolPrev\(/g, 'folAtPrev(')
      .replace(/\bfolPrevShade\(/g, 'folAtPrevRaw(')
      .replace(/\bfolPrevRaw\(/g, 'folAtPrevRaw(')
      .replace(/\bfolOccApply\(/g, 'folAtOcc(')
      .replace(/\bfolWho\b/g, 'folAtWho');
  const P = layers.map(probeOf),
    share = P.every(Boolean) && P.filter((p) => p.kind !== 'none').length >= 1;
  let src = m.wgsl.replace(coded ? /fn\s+folOccBase\s*\(/ : RE, share ? 'fn folAtBase(' : 'fn folAtPrev(');
  const knobs = [...new Map(all.map((l) => [l.slot, l])).values()]
    .map((l) =>
      l.kbase != null
        ? `fn folKnob_${l.slot}(i: i32) -> vec4f { return folU[${l.kbase} + i]; }`
        : `fn folKnob_${l.slot}(i: i32) -> vec4f { var a = array<vec4f, 4>(${[0, 1, 2, 3].map((i) => `vec4f(${[0, 1, 2, 3].map((j) => (+(l.kv?.[i * 4 + j] || 0)).toFixed(5)).join(', ')})`).join(', ')}); return a[clamp(i, 0, 3)]; }`,
    )
    .join('\n');
  let pick;
  if (share) {
    const who = layers
      .map(
        (l, i) =>
          `if (${ren(l.claim)}) { folAtWho = ${i + 1};${P[i].kind === 'probe' ? ` q = fol${l.id}Probe(si);` : P[i].kind === 'none' ? ' need = false;' : ''} }`,
      )
      .join(' else ');
    pick = `var<private> folAtS: Surface;
fn folAtPrev(si: SurfaceIn) -> Surface { return folAtS; }
${P.filter((p) => p.code)
  .map((p) => p.code)
  .join('\n')}
fn folAtPick(si: SurfaceIn, mode: i32, cls: i32, live: bool) -> Surface {
  var q = si; var need = true;
  ${who}
  if (need) { folAtS = folAtBase(q); }
  var s = folAtS;
  switch folAtWho { ${layers.map((l, i) => `case ${i + 1}: { s = fol${l.id}Surface(si); }`).join(' ')} default: {} }
  return s;
}`;
  } else
    pick = `fn folAtPick(si: SurfaceIn, mode: i32, cls: i32, live: bool) -> Surface {
  ${layers.map((l, i) => `if (${ren(l.claim)}) { folAtWho = ${i + 1}; return fol${l.id}Surface(si); }`).join('\n  ')}
  return folAtPrev(si);
}`;
  const fin = posts
    .filter((l) => l.surface)
    .map((l) => `if (${ren(l.claim) || 'live'}) { s = fol${l.id}Post(si, s); }`)
    .join('\n  ');
  src += `\n${outer ? '' : LIB}\nvar<private> folTag: i32 = -1;\nvar<private> folAtWho: i32;\n${knobs}\n${all.map((l) => ren(l.surface)).join('\n')}
${pick}
fn ${inner}(si0: SurfaceIn) -> Surface {
  var si = si0; folTag = -1; folAtWho = 0;
  if (si.extra.y >= 127.5 && si.extra.x < 3.99) { let t = floor((si.extra.y - 127.75) * 0.5); folTag = i32(t); si.extra.y = si.extra.y - 128.0 - 2.0 * t; }
  folF = folFrame(si); folOccG = ${coded ? 'folOccK * folKD().z' : '0.0'}; folWho = 0;
  let mode = i32(floor(si.extra.x + 0.005)); let cls = i32(min(u32(max(si.extra.z + 0.0001, 0.0)) >> 5u, 31u)); let live = folLive(si.extra);
  var s = folAtPick(si, mode, cls, live);
  ${fin}
  return s;
}
`;
  const out = { ...m, wgsl: src, noMerge: true };
  const ps = posts.filter((l) => l.shade);
  if (all.some((l) => l.shade)) {
    const once =
      m.shadeWgsl &&
      /^(?:[\s\S]*?)fn\s+xShade\s*\(\s*(\w+)\s*:\s*SurfaceIn\s*,\s*(\w+)\s*:\s*Surface\s*\)\s*->\s*vec3f\s*\{\s*(?:var|let)\s+(\w+)\s*(?::\s*vec3f\s*)?=\s*shade\(\s*\1\s*,\s*\2\s*\)\s*;/.exec(
        m.shadeWgsl,
      );
    const single = !m.shadeWgsl || (once && (m.shadeWgsl.match(/\bshade\s*\(/g) || []).length === 1);
    const prev = !m.shadeWgsl
      ? 'fn folAtPrevShade(si: SurfaceIn, s: Surface) -> vec3f { return folAtLit; }'
      : single
        ? m.shadeWgsl.replace(/\bxShade\b/g, 'folAtPrevShade').replace(/\bshade\(\s*\w+\s*,\s*\w+\s*\)/, 'folAtLit')
        : m.shadeWgsl.replace(/\bxShade\b/g, 'folAtPrevShade');
    const occ = coded
      ? `fn folAtOcc(lit: vec3f) -> vec3f { let u = folOccK * folKD().z; let ind = gInd; gInd = ind * exp(u);
  gAlb = vec4f(min(gAlb.rgb * exp(u * 0.5), vec3f(1.0)), gAlb.a);
  return max(lit - ind, vec3f(0.0)) * exp(u * 0.35) + gInd;
}`
      : 'fn folAtOcc(lit: vec3f) -> vec3f { return lit; }';
    const raw = `fn folAtPrevRaw(si: SurfaceIn, s: Surface) -> vec3f { return ${coded || single ? 'folAtLit' : 'folAtPrevShade(si, s)'}; }`;
    out.shadeWgsl = `var<private> folAtLit: vec3f;\n${prev}\n${occ}\n${raw}\n${all
      .filter((l) => l.shade)
      .map((l) => ren(l.shade))
      .join('\n')}
fn xShade(si0: SurfaceIn, s: Surface) -> vec3f {
  var si = si0; if (folTag >= 0) { si.extra.y = si.extra.y - 128.0 - 2.0 * f32(folTag); }
  ${coded || single ? 'folAtLit = shade(si, s);' : ''}
  var c: vec3f;
  ${layers.map((l, i) => (l.shade ? `if (folAtWho == ${i + 1}) { c = fol${l.id}Shade(si, s);${l.occ === false ? '' : ' c = folAtOcc(c);'} } else ` : '')).join('')}{ c = folAtPrevShade(si, s); }
  ${ps.length ? `let mode = i32(floor(si.extra.x + 0.005)); let cls = i32(min(u32(max(si.extra.z + 0.0001, 0.0)) >> 5u, 31u)); let live = folLive(si.extra);` : ''}
  ${ps.map((l) => `if (${ren(l.claim) || 'live'}) { c = fol${l.id}PostShade(si, s, c); }`).join('\n  ')}
  return c;
}
`;
  }
  return out;
}

function needs(Q, p) {
  if (Q.any || p.atNew || p.atWas) return true;
  const X = p.geometry?.extra;
  if (!X) return false;
  for (let i = 1; i < X.length; i += 4) if (X[i] >= 127.5) return true;
  return false;
}

function dress(p, o, E) {
  const Q = E?.atRT;
  if (!Q || !o) return o;
  if (Q.was && E.parts) {
    if (!E.folSwap) E.parts = Q.was;
    Q.was = null;
    if (E.atSwap) E.atSwap.was = null;
    holdFit(E.renderer?.shadows, Q.fitSun);
  }
  if (p.atNew) o.atFit = 'new';
  else if (p.atWas) o.atFit = p.atWas;
  if (
    Q.layers.length &&
    p.mat === 'leaf' &&
    !p.material &&
    !p.far &&
    o.material?.wgsl &&
    (o.material.wgsl.includes('var<private> folOccK') || needs(Q, p))
  ) {
    let m = Q.made.get(o.material);
    if (!m) Q.made.set(o.material, (m = wrap(o.material, Q.layers)));
    o.material = m;
  }
  return o;
}

function holdFit(S, fitSun) {
  if (!S?.casters || S.atHeld) return;
  S.atHeld = true;
  const prev = Object.getOwnPropertyDescriptor(S, 'fit');
  let cur = S.fit;
  const get = prev?.get || (() => cur),
    set =
      prev?.set ||
      ((f) => {
        cur = f;
      });
  Object.defineProperty(S, 'fit', {
    configurable: true,
    enumerable: true,
    get,
    set(f) {
      set(f);
      try {
        const L = S.casters();
        if (!L.some((o) => o.atFit)) return;
        const was = [];
        for (const o of L) {
          if (o.atFit === 'new' || o.folFit === 'new') continue;
          const w = o.atFit || o.folFit;
          was.push(
            w
              ? {
                  geometry: w.geometry,
                  instData: w.instances || o.instData,
                  instCount: w.instances ? w.instances.length / 16 : o.instCount,
                  localBounds: o.localBounds,
                }
              : o,
          );
        }
        Object.assign(
          f,
          fitSun(S.r.env.sunDir, was, {
            texels: S.P.texels,
            align: 128,
            maxDim: Math.min(8192, S.d.limits.maxTextureDimension2D),
          }),
        );
      } catch (e) {
        console.warn('atelier fit: ' + e);
      }
    },
  });
}

async function hook(E) {
  const Q = reg(E);
  const { late } = await import('../index.js');
  if (!late.atWrapped) {
    late.atWrapped = true;
    const obj = late.object;
    late.object = (p, o, e) => dress(p, obj(p, o, e), e);
  }
  if (!Q.jobs.length || Q.fitSun) return;
  const perf = (await import('../../../../perf/module.js')).default;
  Q.fitSun = (await import('../../../../../engine/shadows/fit.js')).fitSun;
  E.atSwap = { jobs: Q.jobs, fitSun: Q.fitSun, was: null };
  if (perf.atWrapped) return;
  perf.atWrapped = true;
  const finish = perf.finish;
  const run = async (parts, ctx) => {
    const e = ctx?.engine,
      q = e?.atRT;
    if (!q?.jobs.length) return parts;
    let out = parts;
    q.was = parts;
    const S = e.atSwap || (e.atSwap = { jobs: q.jobs, fitSun: q.fitSun, was: parts });
    S.was = parts;
    for (const [n, f0] of q.jobs.splice(0).sort((a, b) => (a[2] ?? 1e9) - (b[2] ?? 1e9))) {
      const t = performance.now(),
        f = typeof f0 === 'function' ? f0 : f0.last;
      S.was = out;
      try {
        out = (await plainAll(f)(out, { ...ctx, fol: e.fol7?.k })) || out;
      } catch (err) {
        console.warn(`atelier ${n}: ` + (err.stack || err));
      }
      if (e.fol7) e.fol7.stats[n + '.last'] = Math.round(performance.now() - t);
    }
    S.was = parts;
    return out;
  };
  perf.finish = async function (parts, ctx) {
    const e = ctx?.engine;
    if (e?.atRT?.jobs.length && !ctx.hrPlantReplay) {
      if (e.folSwap?.jobs?.length) e.folSwap.jobs.push(run);
      else parts = await run(parts, ctx);
    }
    return finish.call(this, parts, ctx);
  };
}

const texOf = (f, tune) => (typeof f.mod.textures === 'function' ? f.mod.textures(tune) : f.mod.textures) || [];
const texSpecs = (f, tune) =>
  texOf(f, tune).map((t) => ({
    ...t,
    name: f.name + '_' + t.name,
    rgb: `../atelier-${f.name}/${t.rgb}`,
    a: t.a && `../atelier-${f.name}/${t.a}`,
  }));
const SWAP = ['early', 'late', 'last', 'after'];

const split = (f) => {
  if (f.parts) return f.parts;
  const mod = { ...f.mod },
    swap = {};
  for (const h of SWAP)
    if (mod[h]) {
      swap[h] = mod[h];
      delete mod[h];
    }
  if (f.mod.always)
    for (const h of f.mod.always) {
      mod[h] = f.mod[h];
      delete swap[h];
    }
  return (f.parts = { mod, orig: f.mod, swap: { ...swap, ...(f.swap || {}) } });
};

const hosted = (E, tune) => (tune?.atheir != null ? +tune.atheir !== 0 : !!E?.heir?.length);
const hdef = (E, tune, f) => (f.orig.heir && hosted(E, tune) ? f.orig.heir : null);

async function add(E, M, k, f, slot, kbase, swapOn) {
  const Q = reg(E);
  if (Q.fams.has(f.name)) return;
  Q.fams.add(f.name);
  const H = hdef(E, k.tune, f);
  const tune = f.orig.tune || H?.tune ? { ...f.orig.tune, ...H?.tune, ...k.tune } : k.tune;
  if (H?.noswap && k.tune?.atswap == null) swapOn = false;
  const K = E.fol7?.knobs;
  if (H?.knobs && kbase != null && K)
    for (const i in H.knobs) if (k.tune?.[`fk_${slot}_${i}`] == null) K.v[kbase * 4 + +i] = H.knobs[i];
  if (kbase != null && K) {
    for (let i = 0; i < 16; i++) {
      const v = k.tune?.[`fk_${f.name}_${i}`];
      if (v != null) K.v[kbase * 4 + i] = v;
    }
    K.flush();
    for (const a of [f.name, f.dev])
      if (
        a &&
        (K.base[a] == null ||
          (a === f.dev && !E.fol7.layers.some((l) => l.slot === a) && !E.fol7.list.find((x) => x[0] === a)?.[1].knobs))
      ) {
        if (a === f.dev && a !== f.name && K.base[a] != null && E.hrFol) {
          (Q.alias ||= {})[a] = kbase;
          if (a !== 'lily') K.base[a] = kbase;
        } else K.base[a] = kbase;
      }
  }
  const kk = { ...k, tune, tex: { ...k.tex }, slot: f.name };
  kk.knob = (i) =>
    kbase != null && E.fol7?.knobs
      ? E.fol7.knobs.v[kbase * 4 + i]
      : (k.tune?.[`fk_${f.name}_${i}`] ?? H?.knobs?.[i] ?? f.mod.knobs?.[i] ?? 0);
  for (const t of texOf(f, k.tune)) {
    kk.tex[f.name + '/' + t.name] = k.tex[slot + '/' + f.name + '_' + t.name];
    if (f.dev) kk.tex[f.dev + '/' + t.name] = kk.tex[f.name + '/' + t.name];
  }
  if (f.mod.materials) await f.mod.materials(M, kk);
  kk.setKnob = (i, v) => {
    const K = E.fol7?.knobs;
    if (kbase != null && K) {
      K.v[kbase * 4 + i] = v;
      K.flush();
    }
  };
  const own = f.mod.layer ? [].concat((await f.mod.layer(kk)) || []) : [];
  const ids = own.map((l) => l.id).sort((a, b) => b.length - a.length),
    ns = ids.length ? new RegExp(`\\b([fF])ol(${ids.join('|')})`, 'g') : null;
  const mv = (t) => (t && ns ? t.replace(ns, '$1olAtx$2') : t);
  for (const l of own)
    Q.layers.push({
      ...l,
      id: 'Atx' + l.id,
      slot: f.name,
      kbase,
      kv: (f.mod.knobs || []).map((v, i) => k.tune?.[`fk_${f.name}_${i}`] ?? H?.knobs?.[i] ?? v),
      claim: bind(mv(l.claim), f.name, null, kk.tex),
      surface: bind(mv(l.surface), f.name, null, kk.tex),
      shade: l.shade && bind(mv(l.shade), f.name, null, kk.tex),
    });
  const ctxOf = (c) => ({ ...c, fol: { ...(c.fol || {}), ...kk, tune: { ...tune, ...(c.fol?.tune || {}) } } });
  f.ctxOf = ctxOf;
  const ord = f.orig.order || 0;
  if (f.mod.last) Q.jobs.push([f.name, (p, c) => f.mod.last(p, ctxOf(c)), ord]);
  if (own.some((l) => l.post || !/folTag|extra\.y/.test(l.claim || ''))) Q.any = true;
  if (swapOn && f.swap?.last) Q.jobs.push([f.name, (p, c) => f.swap.last(p, ctxOf(c)), ord]);
  const st = E.hrFol?.st?.get('atelier_' + f.name.replace(/\W/g, '_'));
  const aft = f.mod.after || (swapOn && st !== 2 && f.swap?.after);
  if (aft && E.heir?.length && +k.tune?.atafter !== 0) {
    (Q.after ||= []).push({ name: f.name, order: ord, tune, fn: (p, c) => aft(p, ctxOf(c)) });
    try {
      await (await import('./_after.js')).arm(E, Q);
    } catch (e) {
      console.warn('atelier after: ' + (e.stack || e));
    }
  }
}

export async function install(engine, f0, ctx = {}) {
  const f = { ...f0, ...split(f0) },
    Q = reg(engine);
  if (Q.fams.has(f.name)) return;
  const r = ctx.r || ctx.renderer || engine.renderer,
    tune = engine.options?.tune || ctx.tune || {};
  if ((tune['at_' + f.name] ?? 1) === 0) return;
  const k = engine.fol7?.k || { engine, device: engine.device, r, tune, tex: {} };
  const specs = texSpecs(f, tune).map((t) => ({ ...t, slot: f.name }));
  if (specs.length) {
    Q.specs = (
      Q.specs ||
      (engine.fol7?.list || []).flatMap(([n, s]) =>
        (typeof s.textures === 'function' ? s.textures(tune) : s.textures || []).map((t) => ({ ...t, slot: n })),
      )
    ).concat(specs);
    const tex = await loadTextures(engine.device, r, Q.specs);
    await add(engine, ctx.M || ctx.mats || engine.mats, { ...k, r: k.r || r, tex }, f, f.name, null, false);
  } else await add(engine, ctx.M || ctx.mats || engine.mats, { ...k, r: k.r || r }, f, f.name, null, false);
  Q.made.clear();
  await hook(engine);
}

function spare(E, f) {
  const F = E.fol7,
    K = F?.knobs;
  if (!K) return null;
  const Q = reg(E);
  if (!Q.free) {
    const n = K.v.length / 16,
      used = new Set(Object.values(K.base).map((b) => b / 4));
    Q.free = [];
    for (let j = 0; j < n; j++) if (!used.has(j)) Q.free.push(j * 4);
    for (const [name, s] of F.list)
      if (
        s &&
        !s.knobs &&
        !s.layer &&
        !Object.keys(s).length &&
        K.base[name] != null &&
        !K.botTaken?.has(name) &&
        !(E.hrFol && name === 'lily')
      )
        Q.free.push(K.base[name]);
  }
  const kb = Q.free.shift();
  if (kb == null) return null;
  if (K.botTaken) for (const n in K.base) if (K.base[n] === kb) K.botTaken.add(n);
  for (let i = 0; i < 16; i++) K.v[kb * 4 + i] = f.mod.knobs[i] ?? 0;
  K.flush();
  return kb;
}

export function host(slot, list, kit) {
  const fams = list.map((f) => ({ ...f, ...split(f) }));
  let host0 = null;
  const on = (tune, f) => (tune?.['at_' + f.name] ?? (hdef(host0, tune, f)?.off ? 0 : 1)) !== 0,
    sw = (tune, f) => (tune?.atswap ?? (hdef(host0, tune, f)?.noswap ? 0 : 1)) !== 0;
  const each = (h, tune) =>
    fams
      .filter((f) => on(tune, f))
      .flatMap((f) =>
        [f.mod, sw(tune, f) ? f.swap : null]
          .filter((m) => m?.[h])
          .map((m) =>
            h === 'object' || h === 'afterLoad'
              ? m
              : {
                  [h]: (...a) => {
                    const i = a.length - 1;
                    if (f.ctxOf && a[i]) a[i] = f.ctxOf(a[i]);
                    return m[h](...a);
                  },
                },
          ),
      );
  const has = (h) => fams.some((f) => f.mod[h] || f.swap?.[h]);
  const o = {
    knobs: fams[0]?.mod.knobs,
    textures: (tune) => fams.filter((f) => on(tune, f)).flatMap((f) => texSpecs(f, tune)),
    async materials(M, k) {
      const E = k.engine;
      host0 = E;
      let i = 0;
      for (const f of fams) {
        if (on(k.tune, f)) {
          const kb = E.fol7.knobs.base[slot],
            fits = kb != null && (kb + 4) * 4 <= E.fol7.knobs.v.length;
          const own = fits && i++ === 0 ? kb : f.mod.knobs ? spare(E, f) : null;
          await add(E, M, k, f, slot, own, sw(k.tune, f));
        }
      }
      await hook(E);
    },
  };
  if (kit) o.kit = kit;
  for (const h of ['early', 'late'])
    if (has(h))
      o[h] = async (parts, ctx) => {
        host0 ||= ctx?.engine;
        for (const m of each(h, ctx.fol?.tune)) parts = (await m[h](parts, ctx)) || parts;
        return parts;
      };
  if (has('object'))
    o.object = (p, x, E) => {
      if (E.atAfterError && (E.options?.tune?.hstrict || E.options?.tune?.atstrict))
        throw new Error('atelier after failed: ' + E.atAfterError);
      for (const m of ((E.atObj ||= {})[slot] ||= each('object', E.options?.tune))) if (x) x = m.object(p, x, E);
      return x;
    };
  else if (has('after'))
    o.object = (p, x, E) => {
      if (E.atAfterError && (E.options?.tune?.hstrict || E.options?.tune?.atstrict))
        throw new Error('atelier after failed: ' + E.atAfterError);
      return x;
    };
  if (fams.some((f) => f.orig.acts)) {
    const l0 = o.late || (async (parts) => parts);
    o.late = async (parts, ctx) => {
      parts = await l0(parts, ctx);
      const E = ctx.engine,
        A = (E?.atRT?.layers || []).filter((l) => l.acts),
        base = E?.mats?.leaf;
      if (A.length && base && !E.atRT.acted) {
        E.atRT.acted = true;
        const m = { ...wrap(base, A), name: 'folAtAct', doubleSided: true };
        for (const a of E.acts || []) {
          if (a.data?.meta?.owned || !a.parts) continue;
          a.parts = a.parts.map((p) => (p.mat === 'leaf' && !p.material ? { ...p, material: m } : p));
        }
      }
      return parts;
    };
  }
  if (has('afterLoad'))
    o.afterLoad = async (E, r) => {
      for (const m of each('afterLoad', E.options?.tune)) await m.afterLoad(E, r);
    };
  if (has('build'))
    o.build = async (ctx) => {
      const R = [];
      for (const m of each('build', ctx.fol?.tune)) {
        const x = await m.build(ctx);
        if (x) R.push(x);
      }
      if (!R.length) return null;
      const out = { objects: R.flatMap((x) => x.objects || []) };
      if (R.some((x) => x.update)) out.update = (...a) => R.forEach((x) => x.update?.(...a));
      if (R.some((x) => x.finalize)) {
        out.finalize = async (...a) => {
          for (const x of R) await x.finalize?.(...a);
        };
        if (R.every((x) => !x.finalize || x.noMaterialDraw)) out.noMaterialDraw = true;
      }
      if (R.some((x) => x.dispose)) out.dispose = () => R.forEach((x) => x.dispose?.());
      return out;
    };
  return o;
}
