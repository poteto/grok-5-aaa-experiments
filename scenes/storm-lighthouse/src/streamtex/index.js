import { createStream, compileEarly } from './stream.js';
import { SX_OPTS } from './opts.js';
import { shadeWGSL } from './shade.js';
import { bakeField, bakeFacing, bakeDepths, bakeForm, bakeRegions } from './field.js';
import { findBlocks, packBlocks } from './blocks.js';
import { sharedColumns, columnsTexture, columnHeight } from './columns.js';

const STUB = ``;

export default {
  name: 'sx',
  knobs: { sxRock: 1, sxTurf: 1, sxStone: 1, sxIron: 1 },
  async build(env) {
    const ctx = env.ctx,
      o = env.opts?.streamTex;
    const names = env.prev.mods.map((b) => b.mod.name);
    if (o === false || !['stgeo', 'stsurf', 'stlight'].every((n) => names.includes(n))) return { wgsl: STUB };
    try {
      const W = env.prev.mods.find((b) => b.mod.name === 'works')?.bake;
      const T = env.layout.tower || { c: [16, -14], base: 18 };
      const F = bakeField(ctx.device, env.world.info?.stoneRock) || {
        rect: [0, 0, 1, 0],
        tex: ctx.device.createTexture({
          size: [1, 1, 2],
          format: 'rgba32float',
          usage: GPUTextureUsage.TEXTURE_BINDING,
        }),
      };
      const site = {
        tower: [T.c[0], T.c[1], 12.5, (T.base ?? 18) - 2],
        bearing: W?.bearing ?? 0,
        rect: F.rect,
        tex: F.tex,
        facing: bakeFacing(env.world.info?.stoneRock),
      };
      const cols = sharedColumns();
      if (site.facing) {
        site.depths = bakeDepths(env.world.info.stoneRock, site.facing);
        site.form = bakeForm(env.world.info.stoneRock, site.facing);
        site.roff = site.form.off + site.form.data.length;
        site.extra = bakeRegions(site.form);
      }
      const B = packBlocks(findBlocks(env.world, site));
      site.blocks = B.data;
      const st = createStream(ctx, site, typeof o === 'object' ? o : {});
      st.blocks = B.count;
      site.blocks = null;
      if (site.facing) {
        site.facing.data = null;
        site.depths.data = null;
        site.form.data = null;
      }
      site.extra = null;
      st.colTex = columnsTexture(ctx.device, cols);
      st.colCap = cols.length;
      st.columns = { faces: cols, texture: st.colTex, height: (x, y, z) => columnHeight(cols, x, y, z) };
      const end0 = st.dispose;
      st.dispose = () => {
        st.colTex.destroy();
        end0();
      };
      ctx.services.streamTex = st;
      globalThis.STREAMTEX = st;
      st.busy = st.ready.then(() => {
        st.busy = null;
      });
      return {
        prep: true,
        wgsl: shadeWGSL(site),
        res: [
          { name: 'sxAtlas', type: 'a', wgsl: 'texture_2d_array<f32>', value: st.view },
          { name: 'sxTab', type: 's', wgsl: 'array<vec4u>', value: st.tab },
          {
            name: 'sxCols',
            type: 'a',
            wgsl: 'texture_2d_array<f32>',
            value: st.colTex.createView({ dimension: '2d-array' }),
          },
        ],
      };
    } catch (e) {
      console.warn('[streamtex] off:', e?.message || e);
      return { wgsl: STUB };
    }
  },
};

export function sxFrame(E, enc, fr, T) {
  const st = E.services.streamTex;
  if (!st) return;
  const cap = !!E.options?.capture || !!st.always;
  const fill = st.force > 0 || cap ? 2 : !fr.historyValid ? 1 : 0;
  if (st.force === 2 || (cap && !fr.historyValid)) {
    st.reset();
    E.services.station.surface.speed?.cache?.drop?.();
  }
  const c = fr.cam,
    plan = st.plan;
  if (plan && !cap && c && c.shot !== undefined && !E.externalCam?.()) {
    const i = c.shot,
      S = plan[i];
    if (S) {
      if (c.editT - S[0] < 0.25) st.learn(i, fr.height);
      const left = S[1] - c.editT,
        lead = st.cfg.ahead;
      if (left < lead && plan.length > 1) st.ahead((i + 1) % plan.length, Math.min(1, 1.4 - left / lead));
      else st.ahead(-1);
    }
  } else st.ahead(-1);
  st.update(enc, fr, T, fill);
  st.force = 0;
}

export function sxEarly(E) {
  compileEarly(E);
}

export function sxPlan(E, shots) {
  const st = E.services.streamTex;
  if (st) st.plan = shots.map((S) => [S.t0, S.t1]);
}
export function sxSettle(E) {
  const st = E.services.streamTex;
  if (st) st.force = 2;
}
export function sxAttach(E, fast) {
  const st = E.services.streamTex;
  if (!st) return;
  const end = E.dispose.bind(E);
  E.dispose = () => {
    st.dispose();
    if (globalThis.STREAMTEX === st) delete globalThis.STREAMTEX;
    end();
  };
  const d = Object.getOwnPropertyDescriptor(fast, 'busy');
  let b = fast.busy;
  if (d && d.configurable)
    Object.defineProperty(fast, 'busy', {
      configurable: true,
      get: () => (st.busy ? (b ? Promise.all([b, st.busy]) : st.busy) : b),
      set: (v) => {
        b = v;
      },
    });
}

export function sxHook(code, mat) {
  if (!mat.includes('fn sx_prep(')) return code;
  const rep = (a, b) => {
    if (code.includes(a)) code = code.replace(a, () => b);
    else console.warn('[streamtex] hook missing:', a);
  };
  rep('sx_prep(I);', 'sxP = P; sx_prep(I);');
  const old = SX_OPTS.skipOld ? 'sxKeep' : 'sxOld';
  rep(
    'let kR = su.stSRelief * mix(1.0, su.clodOld, clodF);',
    `let kR = su.stSRelief * mix(1.0, su.clodOld, clodF) * ${old};`,
  );
  rep(
    'let bk = su.bedding * select(1.0, 0.4, gInst) * mix(0.5, 1.0, stsKeep(su.stSRelief));',
    `let bk = su.bedding * select(1.0, 0.4, gInst) * mix(0.5, 1.0, stsKeep(su.stSRelief)) * ${old};`,
  );
  if (SX_OPTS.skipOld && code.includes('fn leanTap(')) {
    code = code.replace(
      /let (G[12]|Wr) = leanTap\((\w+), ([\d.]+), ([\d.]+)\);/g,
      (m, g, l, t, o) => `let ${g} = sxOldTap(${l}, ${t}, ${o});`,
    );
    code += `
fn sxOldTap(l: i32, tile: f32, off: f32) -> TS {
  if (sxKeep >= 1.0) { return leanTap(l, tile, off); }
  var o: TS; let a = textureSampleLevel(texA, sampRepeat, vec2f(0.5), l, 12.0); let b = textureSampleLevel(texB, sampRepeat, vec2f(0.5), l, 12.0);
  o.c = a.rgb; o.r = a.a; o.h = b.b; o.m = b.a;
  if (sxKeep > 0.0) { let t = leanTap(l, tile, off); o.c = mix(o.c, t.c, sxKeep); o.r = mix(o.r, t.r, sxKeep); o.h = mix(o.h, t.h, sxKeep); o.m = mix(o.m, t.m, sxKeep); o.dn = t.dn * sxKeep; }
  return o;
}
`;
  }
  if (code.includes('* stsKeep(su.stSGrow);'))
    code = code.replace(
      /let Wc = (leanTri\(\w+, 17\.0, vec3f\(0\.4\), rotFrame\(2\.0\), max\(fp, 0\.03\)\)\.c\.r);/,
      'var Wc = 0.5; if (stsKeep(su.stSGrow) > 0.0) { Wc = $1; }',
    );
  rep('T.c *= 1.0 + tv0 * su.tone * rd;', 'T.c *= 1.0 + tv0 * su.tone * rd * mix(0.5, 1.0, sxOld);');
  rep(
    'T.c *= 1.0 - 0.4 * saturate(T.m) * saturate(rd);',
    'T.m *= mix(0.4, 1.0, sxOld); T.c *= 1.0 - 0.4 * saturate(T.m) * saturate(rd);',
  );
  rep(
    '(T.a.r - 0.5) * mix(1.8, 1.4, graze) + stand * 0.3 + shag * 0.6 - hollow * 0.7',
    '(T.a.r - 0.5) * mix(1.8, 1.4, graze) * sxOldT + stand * 0.3 + (shag * 0.6 - hollow * 0.7) * sxOldT + (1.0 - sxOldT) * -0.12',
  );
  rep(
    'tn = normalize(mix(gN, M0.n, 0.5) + T.dn * mix(1.1, 0.8, graze)',
    'tn = normalize(mix(gN, M0.n, 0.5 * sxOldT) + T.dn * mix(1.1, 0.8, graze) * sxOldT',
  );
  rep(
    '- (rh - 0.5) * 0.12 + max(gRock.cav - 0.2, 0.0) * 0.15 + crack * 0.08;',
    '- (rh - 0.5) * 0.12 + max(gRock.cav - 0.2, 0.0) * 0.15 + crack * 0.08 + sxEdge;',
  );
  rep(
    'let soft = 0.08 + 0.2 * smoothstep(0.15, 0.6, px);',
    'let soft = 0.08 + 0.2 * smoothstep(0.15, 0.6, px) - 0.05 * sxT.w * (1.0 - smoothstep(0.1, 0.3, px));',
  );
  for (const [a, b] of [
    [
      'w = max(w - select(0.04, 0.15, FAST()), vec3f(0.0)); w /= (w.x + w.y + w.z);',
      'w = max(w - select(0.04, 0.15, FAST()), vec3f(0.0)); w = sxThin(w / (w.x + w.y + w.z));',
    ],
    [
      'w = max(w - 0.15, vec3f(0.0)); w /= (w.x + w.y + w.z);',
      'w = max(w - 0.15, vec3f(0.0)); w = sxThin(w / (w.x + w.y + w.z));',
    ],
    ['stsW = w / (w.x + w.y + w.z);', 'stsW = sxThin(w / (w.x + w.y + w.z));'],
    ['rW = w / (w.x + w.y + w.z + w.w);', 'rW = sxThin4(w / (w.x + w.y + w.z + w.w));'],
  ])
    code = code.split(a).join(b);
  rep('var glDn = vec3f(0.0);', 'M = sxJoin(M, N0, fpx);\n  var glDn = vec3f(0.0);');
  rep('+ glDn);', '+ glDn + sxCoat);');
  const alb = /if \(built\) \{ alb = [^\n]*\n/;
  if (alb.test(code)) code = code.replace(alb, (x) => x + '  alb *= sxGain;\n');
  else console.warn('[streamtex] hook missing: alb');
  rep(
    'var dir = kd * kc * wrapL * mix(1.0, ao, 0.5);',
    'var dir = kd * kc * wrapL * mix(1.0, ao, 0.5);\n  let sxF = sxShape(N0, L); ind *= sxF.x; dir *= sxF.x; sxSpec *= sxF.y;',
  );
  rep('let so = cav * mix(1.0, M.ao, su.glSao) * la;', 'let so = cav * mix(1.0, M.ao, su.glSao) * la * sxSpec;');
  if (SX_OPTS.debug) rep('wgt *= su.exposure;', 'col = sxDebug(col); wgt *= su.exposure;');
  return code;
}
