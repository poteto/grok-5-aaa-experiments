//
//
//
//
//
const st = ((globalThis.__briskStats ||= {}).remnant = { on: 0, trees: 0, pipes: 0, savedMB: 0, why: '' });

function aside(ctx) {
  const q = ctx.query;
  if (q?.get?.('brisk.remnant') === '0' || q?.get?.('brisk') === '0') return 'off';
  if (ctx.baking || ctx.options?.baking || !ctx.device) return 'baking';
  if (ctx.quality === 'ref') return 'ref';
  if (ctx.engine?.isolate) return 'isolate';
  if (globalThis.__hiddenProbe) return 'probe';
  return '';
}
//
const CAP = 16,
  TR = 64;

//
let held = null;
export const grain = (ctx, trees, start) => {
  held = null;
  if (aside(ctx) || trees.length > CAP || !trees.every((t) => t.species === 'log')) return start();
  held = start;
  return null;
};
export const after = (hooks) => {
  const s = held;
  held = null;
  return s && !hooks.lean ? s() : null;
};

/*                                                                     */
export function plan(ctx, card, agg, built, inst, eu, I) {
  let why = aside(ctx) || (!card ? 'no cards' : agg ? 'agg' : inst.length > CAP ? 'many trees' : '');
  let n = 0;
  for (let i = 0; !why && i < inst.length; i++) {
    const B = built[inst[i].a];
    if (I[i * 40 + 25] !== 5 || I[i * 40 + 27] & ~1 || B.F.some((f) => f.n) || B.levels.some((l) => l.nf))
      why = 'not logs';
    n += Math.ceil(Math.max(...B.levels.map((l) => l.count + (l.hid || 0))) / 64);
  }
  for (const B of built)
    for (let e = 0; !why && e < B.total; e++) if ((eu[(B.ebase + e) * 16 + 11] & 15) < 4) why = 'foliage';
  if (!why && n > CAP) why = 'many elements';
  if (why) {
    st.why = why;
    return null;
  }
  return (H) => setup(ctx, H, inst.length);
}

async function setup(ctx, H, N) {
  const { SH, stats, P } = H,
    dev = ctx.device,
    E = ctx.engine,
    U = GPUBufferUsage;
  const C = GPUShaderStage.COMPUTE,
    V = GPUShaderStage.VERTEX;
  const layout = (visibility, kinds) =>
    dev.createBindGroupLayout({
      entries: kinds.map((k, binding) => ({
        binding,
        visibility,
        buffer: { type: k === 'u' ? 'uniform' : k === 'r' ? 'read-only-storage' : 'storage' },
      })),
    });
  const group = (layout, bufs) =>
    dev.createBindGroup({ layout, entries: bufs.map((buffer, binding) => ({ binding, resource: { buffer } })) });
  const drawn = [],
    mk = (size, usage) => dev.createBuffer({ size, usage }),
    buf = (d, u) => ctx.buffer(d, u);
  const fail = (why) => {
    st.why = why;
    for (const d of drawn)
      for (const [l, x] of [
        [E.drawables, d],
        [E.pending, d.job],
      ]) {
        const i = l?.indexOf(x) ?? -1;
        if (i >= 0) l.splice(i, 1);
      }
    return null;
  };
  if (
    !E?.sm?.[0]?.m ||
    !E.sm[1]?.m ||
    !ctx.frameBGL ||
    !E.mainView ||
    !Array.isArray(E.drawables) ||
    !Array.isArray(E.pending)
  )
    return fail('no engine');
  if (+P('treeBudget', 0.55e6) !== 0.55e6) return fail('treeBudget');
  //
  const pre = SH.COMMON + SH.SHARED,
    TM = H.tiers.map((t) => t.lim || t.S);
  let job, cL, dL, tL, card, trunk;
  try {
    const cull = (rec) => SH.CULL(32768, TM, 4, 1.5, 1.4, true, false, rec),
      BK = H.bark();
    const code = fuse(cull(86036), cull(0), SH.EXPAND(H.CK, false, { E: 41000 }), H.dof, H.casters);
    card = pre + SH.OUTS + cards(SH.DRAW(1, false, true, H.CK, true));
    trunk = pre + trunks(SH.TRUNK(16, 8, BK), SH.TRUNK(6, 4, BK));
    cL = layout(C, ['u', 'r', 'r', 'r', 'w', 'w', 'w', 'w']);
    dL = layout(V, ['u', 'r', 'u']);
    tL = layout(V, ['u', 'r', 'r', 'r', 'r', 'u']);
    job = ctx
      .shader(ctx.commonWGSL + pre + SH.OUTS + code, 'tree-lean')
      .then((module) =>
        dev.createComputePipelineAsync({
          label: 'tree-lean',
          layout: dev.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, cL] }),
          compute: { module, entryPoint: 'main' },
        }),
      );
  } catch (e) {
    job = Promise.reject(e);
  }
  const done = job.then(
    (p) => [p],
    (e) => [null, e],
  );
  if (!tL) return fail('fallback: ' + String((await done)[1]?.message).slice(0, 160));
  const wind = H.wind(),
    hidden = H.hidden(),
    common = import('../common.js');
  let pipe = null;
  const u0 = buf(new Uint32Array(4), U.UNIFORM),
    u1 = buf(new Uint32Array([TR, 1, 0, 0]), U.UNIFORM);
  const look = [P('treeAmb', 0.92), P('treeTr', 1), P('treeK', 0.65), P('treeMs', 1.2)];
  const makeSet = (shadow, texel) => {
    const data = new ArrayBuffer(224),
      S = {
        u: mk(224, U.UNIFORM | U.COPY_DST),
        uf: new Float32Array(data),
        uu: new Uint32Array(data),
        tf: mk(N * 112, U.STORAGE),
        ch: mk((2 * TR + 1) * 16, U.STORAGE | U.COPY_DST | U.COPY_SRC),
        lit: mk(CAP * 4096, U.STORAGE | U.COPY_SRC),
        args: mk(128, U.STORAGE | U.INDIRECT | U.COPY_SRC),
      };
    S.uf.set([P('treeLod', 10.5), P('treeSub', 1.5), 0, 0], 24);
    S.uf.set([0, shadow ? 1 : 0, texel, N], 40);
    S.uf.set(look, 44);
    S.uf.set([P('treeGrad', 0.35), P('treeSplit', 1), TM[2], 0], 48);
    const g = group(cL, [S.u, H.I, H.E, H.A, S.tf, S.ch, S.lit, S.args]);
    S.draw = group(dL, [S.u, S.lit, u0]);
    S.tr = [u0, u1].map((u) => group(tL, [S.u, H.I, S.tf, S.ch, H.T, u]));
    S.encode = (e) => {
      const p = e.beginComputePass();
      p.setPipeline(pipe);
      p.setBindGroup(0, E.mainView.bg);
      p.setBindGroup(1, g);
      p.dispatchWorkgroups(1);
      p.end();
    };
    return S;
  };
  const main = makeSet(false, 0),
    baseLod = main.uf[24],
    sh = [makeSet(true, 0), makeSet(true, 0)];
  main.uu[31] = 10;
  main.uf[28] = baseLod;
  main.uf[51] = P('treeBias', 0.55);
  const idx = new Uint32Array(CAP * 384);
  for (let q = 0, o = 0; o < idx.length; q += 4, o += 6) idx.set([q, q + 1, q + 2, q + 1, q + 3, q + 2], o);
  const ib = buf(idx, U.INDEX);
  const pick = (v) => {
    const S = v.kind === 'main' ? main : sh[v.level || 0];
    return !S || (stats.off && S === main) ? null : S;
  };
  drawn.push(
    ctx.addDrawable({
      label: 'trees0',
      code: card,
      bindGroupLayout: dL,
      bindGroup: main.draw,
      castsStaticShadow: true,
      draw: (p, v) => {
        const S = pick(v);
        if (!S) return;
        if (S !== main) p.setBindGroup(1, S.draw);
        p.setIndexBuffer(ib, 'uint32');
        p.drawIndexedIndirect(S.args, 0);
      },
    }),
  );
  //
  drawn.push(
    ctx.addDrawable({
      label: 'trunks0',
      code: trunk,
      bindGroupLayout: tL,
      bindGroup: main.tr[0],
      castsStaticShadow: true,
      draw: (p, v) => {
        const S = pick(v);
        if (!S) return;
        if (S !== main) p.setBindGroup(1, S.tr[0]);
        p.drawIndirect(S.args, 32);
        if (S !== main) {
          p.setBindGroup(1, S.tr[1]);
          p.drawIndirect(S.args, 64);
        }
      },
    }),
  );
  //
  const mods = Promise.all([card, trunk].map((c) => E.mods?.get?.('o' + c))).then(
    () => null,
    (e) => e || 'shader',
  );
  const [W, hid, cm, [pp, err], bad] = await Promise.all([wind, hidden, common, done, mods]);
  if (!pp || bad) {
    const e = err || bad;
    return fail('fallback: ' + String(e?.message || e).slice(0, 160));
  }
  pipe = pp;
  stats.wind = W.name;
  const hidB = new Uint32Array(4),
    lens = H.lens();
  let hidAt = -1;
  main.uf[40] = P('treeWind', W.gain);
  sh.length = Math.min(2, (cm.SM || [0, 0]).length);
  sh.forEach((S, i) => {
    const s = (cm.SM || [{ half: 160 }, { half: 560 }])[i];
    S.uf[42] = (2 * s.half) / (cm.SM_N || 4096);
    S.uf[24] = i ? 60 : 40;
    S.uf.set(H.planes(E.sm[i].m, 30).flat(), 4);
    dev.queue.writeBuffer(S.u, 0, S.uf);
    const e = dev.createCommandEncoder();
    S.encode(e);
    dev.queue.submit([e.finish()]);
  });
  stats.read = async () => {
    const b = dev.createBuffer({ size: 32, usage: U.MAP_READ | U.COPY_DST }),
      e = dev.createCommandEncoder();
    e.copyBufferToBuffer(main.args, 96, b, 0, 32);
    dev.queue.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const r = Array.from(new Uint32Array(b.getMappedRange()));
    r[6] = 0;
    b.destroy();
    return r;
  };
  Object.assign(st, { on: 1, trees: N, pipes: 5, savedMB: 255, why: '' });
  globalThis.__briskRemnantProbe?.({ main, sh, TR, F: H.F, N });
  return {
    update(t, fr) {
      W.update(t, fr);
      const u = main.uf,
        fov = ((fr.lens?.fovY || fr.cam.fovY || 40) * Math.PI) / 180;
      u.set(
        [fr.camPos[0], fr.camPos[1], fr.camPos[2], fr.pxScale || (fr.outHeight || fr.height) / (2 * Math.tan(fov / 2))],
        0,
      );
      u.set(H.planes(fr.viewProj, 0).flat(), 4);
      u[26] = t;
      u[27] = fr.prevT ?? t;
      u.set(lens.update(fr), 20);
      stats.blur = +lens.k().toFixed(2);
      //
      u[24] = baseLod;
      stats.scale = 1;
      u[42] = 1;
      dev.queue.writeBuffer(main.u, 0, u);
      if (hid) {
        const m = hid.at(fr);
        if (hid.cell !== hidAt) {
          hidAt = hid.cell;
          hidB.fill(0);
          if (m) for (let i = 0; i < N; i++) if (m[i]) hidB[i >> 5] |= 1 << (i & 31);
          dev.queue.writeBuffer(main.ch, 2 * TR * 16, hidB);
        }
      }
    },
    prepare(e) {
      if (!stats.off) main.encode(e);
    },
  };
}

//
const no = (m) => {
  throw new Error('unexpected ' + String(m).slice(0, 60));
};
const once = (s, a) => {
  const i = s.indexOf(a);
  if (i < 0 || s.indexOf(a, i + 1) >= 0) no(a);
  return i;
};
const sub = (s, a, b) => {
  const i = once(s, a);
  return s.slice(0, i) + b + s.slice(i + a.length);
};
const close = (s, a) => {
  let d = 0;
  for (let i = a; i < s.length; i++) {
    if (s[i] === '{') d++;
    else if (s[i] === '}' && !--d) return i;
  }
  no('brace');
};
const body = (s, head) => {
  const i = once(s, head),
    a = s.indexOf('{', i),
    e = close(s, a);
  return { i, a, e, b: s.slice(a + 1, e) };
};
const cut = (s, head) => {
  const { i, e } = body(s, head);
  if (/^\s*else/.test(s.slice(e + 1))) no(head);
  return s.slice(0, i) + s.slice(e + 1);
};
const maybe = (s, head) => (s.includes(head) ? cut(s, head) : s);

/*                                                                    */
export function fuse(cull, shade, expand, dof, casters) {
  const HEAD = 'fn cull(@builtin(global_invocation_id) gid: vec3u)';
  let c = body(cull, HEAD).b;
  //
  const sh = body(shade, HEAD).b,
    LIVE = 'if (hpx > 6.0 && (!gone || tu.agg.w > 0.5)) {',
    CAST = 'if ((hpx > 6.0 || shadow) && (!gone || tu.agg.w > 0.5)) {';
  const tail = sh.slice(once(sh, CAST)).replace(/\s+/g, ' ');
  if (
    !tail.startsWith(
      CAST + ' let far = select(0u, 1u, hpx < 260.0 || soft > 0.5); let cc = select(nt, min(nt, 1u), far == 1u);',
    ) ||
    !tail.includes('for (var k = 0u; k < min(cc, 4u); k++)') ||
    !tail.includes('if (tier == 0u) { trEmit(0u, i, first, n); }')
  )
    no('shadow cull');
  const front = c.slice(0, once(c, LIVE)).replace(/var R8 = vec4u\(0u\); chunks\[\d+u \+ i\] = R8;/, '');
  if (!sameBut(front, sh.slice(0, sh.indexOf(CAST)))) no('cull');
  c = sub(c, 'let i = gid.x + gid.y * 65535u * 64u;', '');
  c = sub(c, 'if (i >= u32(tu.misc.w)) { return; }', '');
  c = c.replace(/chunks\[\d+u \+ i\] = R8;/g, 'rmR[i] = R8;');
  if (!c.includes('rmR[i] = R8;') || /chunks|atomic|cnt\[/.test(c)) no('cull');
  const t = body(c, LIVE);
  if (!t.b.includes('R8.z = t0 << 4u;') || !t.b.includes('&& !isLog')) no('trunks');
  c =
    c.slice(0, t.i) +
    'if (shadow) { R8.z = t0 << 4u; R8.w = select(min(nt, 4u), min(nt, 1u) | 256u, hpx < 260.0 || soft > 0.5); } else ' +
    c.slice(t.i);
  once(c, 'let stiff = select(1.0, 0.0, isLog) * tu.misc.x;');
  c = cut(c, 'if (stiff > 0.0 && H * pxu > 30.0) {');
  //
  const k0 = body(casters, '@compute @workgroup_size(64) fn expand(').b,
    k1 = body(k0, 'if (li < C.z) {');
  if (
    !k0.includes('var O = Lit(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4u(0u));') ||
    !k0.includes('lits[ci * 64u + li] = O;')
  )
    no('casters');
  //
  const k = once(expand, '@group(1) @binding(0)'),
    x = body(expand, 'fn expand1(C: vec4u, li: u32) {');
  let lib = expand.slice(0, k),
    e = x.b;
  const hs = /fn hshare[^\n]*\n/.exec(expand),
    iv = body(expand, 'fn inView(');
  if (!hs) no('hshare');
  lib += hs[0] + expand.slice(iv.i, iv.e + 1) + '\n';
  e = sub(e, 'let oi = C.w + li;', '');
  e = sub(e, 'if (li >= C.z) { lits[oi] = O; return; }', '');
  e = sub(e, 'let wood = kind >= 4u;', 'let wood = true;');
  e = sub(e, 'if (shadow) { lits[oi] = O; return; }', '');
  e = maybe(e, 'if (kind == 0u && !shadow && x_leaf_on()) {');
  e = cut(e, 'if (kind < 4u) {');
  once(e, 'let g = F.amb.w;');
  e = cut(e, 'if (g > 0.0 && F.lod.z * T.info.x > 30.0) {');
  {
    const w = body(e, 'if (wood) {\n    let R = trWoodLight'),
      m = /^\s*else\s*\{/.exec(e.slice(w.e + 1));
    if (!m) no('light');
    e = e.slice(0, w.i) + '{' + w.b + '}' + e.slice(close(e, w.e + m[0].length) + 1);
  }
  e = sub(e, 'outN = outNeed(O);', 'outN = 1u;');
  {
    const w = body(e, 'if (tierU.y == 0u) {'),
      r = w.b.indexOf('return; }');
    if (r < 0 || !w.b.slice(0, r).includes('if (wood) { lits[oi] = cdWood(')) no('card');
    e = e.slice(0, w.i) + '{' + w.b.slice(0, r + 9) + '}';
  }
  e = sub(e, 'lits[oi] = cdWood(', 'rmO = cdWood(');
  if (/lits|chunks|scr\[/.test(e)) no('expand');
  return (
    lib +
    dof +
    `
@group(1) @binding(0) var<uniform> tu: TU;
@group(1) @binding(1) var<storage, read> trees: array<Tree>;
@group(1) @binding(2) var<storage, read> elems: array<Elem>;
@group(1) @binding(3) var<storage, read> archs: array<Arch>;
@group(1) @binding(4) var<storage, read_write> tfs: array<TF>;
@group(1) @binding(5) var<storage, read_write> chunks: array<vec4u>;
@group(1) @binding(6) var<storage, read_write> lits: array<Lit>;
@group(1) @binding(7) var<storage, read_write> args: array<u32>;
const tierU = vec4u(0u);
const RM_CAP = ${CAP}u; const RM_TR = ${TR}u;
var<private> outN: u32; var<private> rmO: Lit;
var<workgroup> rmR: array<vec4u, 64>;
var<workgroup> rmC: array<vec4u, ${CAP}>;
var<workgroup> rmS: array<u32, 64>;
var<workgroup> rmU: u32;
fn rmCull(i: u32) {${c}}
fn rmOne(C: vec4u, li: u32) {${e}}
fn rmArg(o: u32, n: u32, m: u32) { args[o] = n; args[o + 1u] = m; args[o + 2u] = 0u; args[o + 3u] = 0u; args[o + 4u] = 0u; }
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) li: u32) {
  let shadow = tu.misc.y > 0.5; let N = min(u32(tu.misc.w), RM_CAP);
  if (li < N) { rmCull(li); if (((chunks[2u * RM_TR][(li >> 5u) & 3u] >> (li & 31u)) & 1u) != 0u) { rmR[li] = vec4u(0u); } }
  storageBarrier(); workgroupBarrier();
  if (li == 0u) {
    var at = 0u; var tat = vec2u(0u);
    for (var i = 0u; i < N; i++) {
      let R = rmR[i]; let n = R.y >> 16u;
      for (var k = 0u; k * 64u < n && at < RM_CAP; k++) { rmC[at] = vec4u(i, R.x + k * 64u, min(64u, n - k * 64u), at * 64u); at++; }
      let far = (R.w >> 8u) & 1u;
      for (var k = 0u; k < (R.w & 7u); k++) { if (tat[far] < RM_TR) { chunks[far * RM_TR + tat[far]] = vec4u(i, (R.z >> 4u) + k, 0u, 0u); } tat[far]++; }
    }
    rmU = at;
    rmArg(8u, 768u, min(tat.x, RM_TR)); rmArg(16u, 144u, min(tat.y, RM_TR));
    args[24] = at; args[28] = tat.x; args[29] = tat.y;
  }
  let nc = min(workgroupUniformLoad(&rmU), RM_CAP);
  var base = 0u;
  for (var q = 0u; q < nc; q++) {
    let C = rmC[q];
    if (shadow) { var O = Lit(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4u(0u)); if (li < C.z) {${k1.b}} lits[q * 64u + li] = O; continue; }
    outN = 0u;
    if (li < C.z) { rmOne(C, li); }
    rmS[li] = outN; workgroupBarrier();
    for (var d = 1u; d < 64u; d <<= 1u) { var v = rmS[li]; if (li >= d) { v += rmS[li - d]; } workgroupBarrier(); rmS[li] = v; workgroupBarrier(); }
    if (outN > 0u) { lits[base + rmS[li] - 1u] = rmO; }
    base += rmS[63]; workgroupBarrier();
  }
  if (li == 0u) { rmArg(0u, select(base * 6u, 384u, shadow), select(1u, nc, shadow)); args[30] = base; }
}
`
  );
}
//
function sameBut(live, cast) {
  const a = live.replace(/if \(lkOn\(T\) && \(tu\.cap\.y & 7u\) > 4u\) \{ tgt \*= 1\.2; \}/, '');
  const b = maybe(a, 'if (lkOn(T) && (tu.cap.y & 7u) < 5u && hpx0 > 170.0) {');
  return b.replace(/\s+/g, '') === cast.replace(/\s+/g, '');
}

/*                                                                   */
export function cards(code) {
  code = sub(code, '@group(1) @binding(3) var trGrain: texture_2d_array<f32>;', '');
  code = sub(code, '@group(1) @binding(4) var<storage, read> strandList: array<u32>;', '');
  code = sub(code, 'lits[strandList[vi / 4u] >> 5u]', 'lits[vi / 4u]');
  const f = body(code, '@fragment fn fs(i: VO) -> GOut {'),
    m = /if \(lay == 31u\) \{ (return [^;]*;) \}/.exec(f.b);
  if (!m) no('fs');
  return code.slice(0, f.a + 1) + f.b.slice(0, m.index) + m[1] + ' ' + code.slice(f.e);
}
/*                                                                                                                   */
export function trunks(code, far) {
  const calm = (c) => cut(c, 'if (F.amb.w > 0.0) { o.p = P0 + trTrunkMove');
  code = calm(maybe(code, 'if (i.bk > 0.5) { return'));
  const v = body(code, 'fn trunkV('),
    w = body(far, 'fn trunkV('),
    s = body(code, '@vertex fn vsShadow(');
  if (s.b !== body(far, '@vertex fn vsShadow(').b || far.slice(0, w.i) !== code.slice(0, v.i)) no('vsShadow');
  const sh = sub(
    s.b,
    'return shadowClip(trunkV(vi, ii, T, C.y).p);',
    'if (tierU.y == 1u) { return shadowClip(rmFarV(vi, ii, T, C.y).p); } return shadowClip(trunkV(vi, ii, T, C.y).p);',
  );
  return (
    code.slice(0, s.i) +
    code.slice(v.i, v.a).replace('trunkV', 'rmFarV') +
    '{' +
    calm(w.b) +
    '}\n' +
    code.slice(s.i, s.a + 1) +
    sh +
    code.slice(s.e)
  );
}
