import { createCull, LIST_DECL } from './surge-cull.js';

const once = (src, a, b) => (src && src.split(a).length === 2 ? src.replace(a, () => b) : null);
const has = (src, ...a) => a.every((s) => src.includes(s));

const FRONT_ANCHORS = [
  'let df = saturate((dd + r * 0.2) / (0.15 + r * 0.8));',
  'let L = asp + 2.0; let y = f * L;',
  'let tailL = select(max(1.0, L * 0.6), max(1.0, L * 0.4), kind == 1.0);',
  'let dy = max(max(1.15 - y, 0.0) * 1.0, max(y - (L - tailL), 0.0) / tailL);',
  'let across = saturate(1.0 - (x * x * 1.0 + dy * dy));',
  'var fld = shell * 1.2 + t * (0.7 + 0.5 * br) - 0.4 - 0.15 * br;',
  'fld = shell * 0.9 + 0.15 + t * (1.2 + 1.0 * br) - 0.12 - 0.5 * br; soft = 0.7;',
  'if (back) { fld += 0.35; soft = 0.5; }',
  'if (kind == 4.0) { fld = shell * 1.2 + t * 1.6 - 0.45 - 0.6 * br + 0.25; soft = 0.65; }',
  'if (kind == 2.0) { fld = shell * 1.2 + t * (1.2 + 0.6 * br) - 0.5 - 0.25 * br; }',
  'let T = min((body * inner + fringe * 0.8) * smoothstep(0.0, 0.2, shell) * df * i.c.a, 5.0);',
];
const CULL_ANCHORS = [
  'let r = max(P.w, px * 1.1);',
  'o.pos = frame.viewProj * vec4f(P.xyz + sd * sx * r * 1.15 + dirv * ext, 1.0);',
  'o.c = vec4f(c.rgb, c.a * (P.w / r));',
  'let df = saturate((dd + r * 0.2) / (0.15 + r * 0.8));',
  'let P = RB[b + 3u + i];',
];
const SPRITE_ANCHORS = [
  'if (c.p.w <= 0.0 || c.a.w <= 0.002) { return o; }',
  'if ((kind == 3.0) != mistPass) { return o; }',
  'let rmin = select(r, max(r, px * 0.9), kind == 9.0);',
  'tau *= (r * r) / (rmin * rmin) * select(1.0, sqrt(rmin / r), kind == 9.0); r = rmin;',
  'let hl = r + min(tl, select(select(min(r * 6.0, 1.5), r * 1.5, kind == 3.0), min(r * 6.0, 0.25), kind == 9.0));',
  'o.pos = frame.viewProj * vec4f(c.p.xyz + sd * q.x * r + ax2 * q.y * hl, 1.0);',
  'if (kind == 9.0) { return vec3f(fall * step(0.0, dd + 0.1), 1.0, 0.5); }',
  'let df = saturate((dd + i.q.w * 0.3) / (0.2 + i.q.w));',
];

const ENVELOPE = `let z = i.q.z; let r = i.q.w; let df = saturate((linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0)) - z + r * 0.2) / (0.15 + r * 0.8));
  let kind = floor(i.m.y); let L = i.e.x + 2.0; let y = i.q.y * L; let tailL = select(max(1.0, L * 0.6), max(1.0, L * 0.4), kind == 1.0);
  let dy = max(max(1.15 - y, 0.0), max(y - (L - tailL), 0.0) / tailL); let shell = saturate(1.0 - (i.q.x * i.q.x + dy * dy)); let br = i.m.w % 10.0;
  var fld = shell * 1.2 - 0.4 - 0.15 * br; var soft = 0.22;
  if (kind == 1.0) { fld = shell * 0.9 + 0.03 - 0.5 * br + select(0.0, 0.35, i.m.w > 5.0); soft = select(0.7, 0.5, i.m.w > 5.0); }
  if (kind == 4.0) { fld = shell * 1.2 - 0.2 - 0.6 * br; soft = 0.65; }
  if (kind == 2.0) { fld = shell * 1.2 - 0.5 - 0.25 * br; }
  if (smoothstep(0.0, soft, fld) * 0.85 * df * i.c.a < 0.45) { discard; }`;

export function leanStrand(src, mip = true) {
  const i0 = src.indexOf('fn frag(i: RV) -> Fr {');
  if (i0 < 0) return src;
  const i1 = src.indexOf('\n}', i0);
  let body = src.slice(i0, i1);
  if (has(body, 'let shell = across * env;', '* smoothstep(0.0, 0.2, shell) * df * i.c.a, 5.0);'))
    body = once(body, 'let env = 1.0;', 'let env = 1.0; if (across <= 0.0) { discard; }') || body;
  let head = '';
  if (mip) {
    head =
      'fn tap(t: texture_2d<f32>, uv: vec2f, l: f32) -> vec4f { return textureSampleLevel(t, sampRepeat, uv, floor(l + 0.5)); }\n';
    body = body.replace(/textureSampleLevel\((grainT|flowT), sampRepeat, /g, 'tap($1, ');
  }
  return src.slice(0, i0) + head + body + src.slice(i1);
}
export function leanFront(src) {
  if (!has(src, ...FRONT_ANCHORS)) return leanStrand(src);
  return once(src, 'let F = frag(i); if (F.T < 0.45) { discard; }', ENVELOPE) || leanStrand(src);
}
export function leanDecal(src) {
  return src.replace(
    /let sh = keyVis\(P \+ N \* 0\.2\);\s*let col = (foamKnee\(fLight\([^;]*);/,
    'var col = vec3f(0.0);\n  if (a > 0.0) { let sh = keyVis(P + N * 0.2); col = $1; }',
  );
}

const KINDS = {
  surgeStrandDraw: [5, 0],
  surgeStrandFront: [4, 1],
  surgeSplat: [4, 2],
  surgeFront: [3, 3],
  surgeMist: [3, 4],
};
const LAYOUT = { 3: ['u', 'r', 't2', 'r'], 4: ['u', 'r', 't2', 't2', 'r'], 5: ['u', 'r', 't2', 't2', 't2', 'r'] };

export function speedSurge(ctx, kit) {
  const o = ctx.options?.speedSurge,
    E = ctx.engine;
  if (o === false || o === 'off' || E.off?.has('speedSurge')) return null;
  const off = new Set(
    String(o || '')
      .split(',')
      .filter((s) => s[0] === '-')
      .map((s) => s.slice(1)),
  );
  const on = (k) => !off.has(k);
  const rec = {},
    render = kit.render;
  const api = { on: true, applied: [], cull: null };
  const live = () => api.on && !E.off.has('speedSurge');
  let decal = null;
  kit.render = (label, code, g2, targets, opt) => {
    if (KINDS[label]) rec[label] = { code, g2, targets, opt };
    if (label === 'surgeDecal' && on('decal')) {
      const c = leanDecal(code);
      if (c !== code) {
        decal = render('surgeDecalFast', c, g2, targets, opt).catch(() => null);
        api.applied.push('decal');
      }
    }
    return render(label, code, g2, targets, opt);
  };
  api.decal = (p) => (api.pDe && live() ? api.pDe : p);
  api.attach = async (res) => {
    try {
      api.pDe = await decal;
      if (Object.keys(KINDS).some((k) => !rec[k])) return;
      api.res = res;
      const code = {};
      for (const k in KINDS) code[k] = rec[k].code;
      if (on('front')) {
        code.surgeStrandFront = leanFront(code.surgeStrandFront);
        api.applied.push('front');
      } else code.surgeStrandFront = leanStrand(code.surgeStrandFront, on('mip'));
      code.surgeStrandDraw = leanStrand(code.surgeStrandDraw, on('mip'));
      if (on('mip')) api.applied.push('mip');
      const build = (c, lay) =>
        Promise.all(
          Object.keys(KINDS).map((k) =>
            render(k + 'Fast', c[k], lay ? lay[k] : rec[k].g2, rec[k].targets, rec[k].opt).then((p) => [k, p]),
          ),
        ).then(Object.fromEntries);
      const canCull =
        on('cull') &&
        has(rec.surgeStrandDraw.code, ...CULL_ANCHORS) &&
        has(rec.surgeSplat.code, ...SPRITE_ANCHORS) &&
        has(rec.surgeFront.code, 'if (o.m.z == 9.0 || o.c.a < 0.5)') &&
        has(rec.surgeStrandFront.code, 'if (i.c.a < 0.6) { discard; }') &&
        has(rec.surgeMist.code, 'smoothstep(-1.0, 4.0, dd)');
      let culled = null,
        lay = null;
      if (canCull) {
        culled = {};
        lay = {};
        for (const k in KINDS) {
          const n = KINDS[k][0];
          const c = k.includes('Strand')
            ? once(code[k], 'let b = ii * RSTR;', 'let b = visL[ii] * RSTR;')
            : once(code[k], 'sprite(vi, ii,', 'sprite(vi, visL[ii],');
          culled[k] = c && LIST_DECL(n) + c;
          lay[k] = kit.layout(LAYOUT[n], GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT);
        }
        if (Object.values(culled).some((c) => !c)) culled = null;
      }
      if (culled) {
        [api.cull, api.pipes] = await Promise.all([
          createCull(ctx, kit, {
            strands: res.strands[1],
            sprites: res.sprites[1],
            nStrands: res.nStrands,
            nSprites: res.nSprites,
            PTS: res.PTS,
            RSTR: res.RSTR,
          }),
          build(culled, lay),
        ]);
        api.lay = lay;
        api.applied.push('cull');
        const L = api.cull.lists;
        api.g = {
          surgeStrandFront: kit.group(lay.surgeStrandFront, [...res.strands, L[1]]),
          surgeFront: kit.group(lay.surgeFront, [...res.sprites, L[3]]),
          surgeMist: kit.group(lay.surgeMist, [...res.sprites, L[4]]),
        };
      } else api.pipes = await build(code);
      if (api.size) api.resize(...api.size);
    } catch (e) {
      console.warn('[speed-surge] unavailable:', e);
      api.pipes = null;
      api.cull = null;
    }
  };
  api.resize = (w, h, front) => {
    api.size = [w, h, front];
    if (!api.cull) return;
    api.cull.resize(w, h);
    api.g.surgeSplat = kit.group(api.lay.surgeSplat, [...api.res.sprites, front, api.cull.lists[2]]);
    api.g.surgeStrandDraw = kit.group(api.lay.surgeStrandDraw, [...api.res.strands, front, api.cull.lists[0]]);
  };
  api.draw = (m, enc, engine, st, parts) => {
    if (!api.pipes || !live()) return false;
    const v = m.v,
      P = api.pipes,
      cu = api.cull,
      { PTS, LANES } = api.res;
    const nc = parts ? m.nCh : 0,
      nm = parts ? m.nCh - m.nSkim : 0,
      ns = st ? m.nSeg * LANES : 0;
    if (!nc && !ns) return true;
    if (cu) cu.run(enc, engine, ns, nc, nm);
    const go = (p, k, g, nv, n) => {
      p.setPipeline(P[k]);
      if (cu) {
        p.setBindGroup(2, api.g[k]);
        cu.draw(p, KINDS[k][1]);
      } else {
        p.setBindGroup(2, g);
        p.draw(nv, n);
      }
    };
    let p = enc.beginRenderPass({
      colorAttachments: [{ view: v[0], loadOp: 'clear', storeOp: 'store', clearValue: [60000, 0, 0, 0] }],
    });
    p.setBindGroup(0, engine.globalBG);
    p.setBindGroup(1, engine.sceneInputBG);
    go(p, 'surgeFront', m.gFr, 4, nc);
    if (ns) go(p, 'surgeStrandFront', m.gF, PTS * 2, ns);
    p.end();
    p = kit.renderPass(enc, [v[1], v[2]]);
    go(p, 'surgeSplat', m.gSa, 4, nc);
    if (ns) go(p, 'surgeStrandDraw', m.gR, PTS * 2, ns);
    p.end();
    if (nm || m.misted !== false) {
      p = kit.renderPass(enc, [v[3]]);
      if (nm) go(p, 'surgeMist', m.gFr, 4, nm);
      p.end();
      m.misted = nm > 0;
    }
    p = kit.renderPass(enc, [engine.views.color], false);
    p.setPipeline(m.pCo);
    p.setBindGroup(2, m.gCo);
    p.draw(3);
    p.end();
    return true;
  };
  api.dispose = () => api.cull?.dispose();
  return api;
}
