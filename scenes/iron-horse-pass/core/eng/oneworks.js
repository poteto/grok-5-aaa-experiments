const FS = '@fragment fn fs(';
const TOQ =
  'var q = surf(s.albedo, s.roughness, s.metallic, s.normal); q.f0 = mix(vec3f(0.04 * s.spec), s.albedo, s.metallic); q.ao = s.ao; q.gn = G; q.trans = s.transmit;';
const WOOD =
  'case 0u: { if (shape == 5u) { return wkbarrelSurf(v, P, N); } if (P.g.y > 1.5) { return gsWood(v, P, N); }';
const DISP = 'var s = wkmoduleSurface(i, front);';
const NARROW = {
  rail: 'g_dlx=dpdx(i.ext.xyz);g_dly=dpdy(i.ext.xyz);g_dwx=dpdx(i.wpos);g_dwy=dpdy(i.wpos);g_dux=dpdx(i.uv);g_duy=dpdy(i.uv);g_foot=max(sqrt(length(g_dwx)*length(g_dwy)),1e-5);g_sh=1.0;g_cut=1.0;g_stn=vec3f(1.0);g_w4=vec4f(0.5,0.0,0.0,1.0);vars=wkdefaultSurface(select(-normalize(i.nrm),normalize(i.nrm),front));',
  skin: 'g_dlx=dpdx(i.ext.xyz);g_dly=dpdy(i.ext.xyz);g_dwx=dpdx(i.wpos);g_dwy=dpdy(i.wpos);g_foot=max(sqrt(length(g_dwx)*length(g_dwy)),1e-5);g_sh=1.0;g_cut=1.0;g_stn=vec3f(1.0);g_w4=vec4f(0.5,0.0,0.0,1.0);vars=gsWood(i,wParts[i.mat.x],select(-normalize(i.nrm),normalize(i.nrm),front));',
};
const HEAD =
  'fnwkmoduleSurface(v:wkV2F,front:bool)->wkSurface{g_dlx=dpdx(v.ext.xyz);g_dly=dpdy(v.ext.xyz);g_dwx=dpdx(v.wpos);g_dwy=dpdy(v.wpos);g_dux=dpdx(v.uv);g_duy=dpdy(v.uv);letla=length(g_dwx);letlb=length(g_dwy);g_foot=max(sqrt(la*lb),1e-5);g_sh=1.0;g_cut=1.0;g_stn=vec3f(1.0);g_w4=vec4f(0.5,0.0,0.0,1.0);varN=normalize(v.nrm);if(!front){N=-N;}letmat=v.mat.y;if(v.mat.x==0u){switchmat{';
const bare = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '');
const no = () => {
  throw 0;
};
const sub = (s, a, b) => (s.split(a).length === 2 ? s.replace(a, () => b) : no());
const drop = (A, x) => {
  const i = A.indexOf(x);
  if (i >= 0) A.splice(i, 1);
};
function same(wide, narrow, k) {
  const a = wide.indexOf(DISP),
    f = narrow.indexOf(FS);
  if (a < 0 || f < 0 || wide.indexOf(FS) > a || !wide.includes(FS)) return false;
  const pre = wide.slice(0, a),
    post = wide.slice(a + DISP.length);
  return (
    narrow.startsWith(pre) &&
    narrow.endsWith(post) &&
    narrow.length > pre.length + post.length &&
    bare(narrow.slice(pre.length, narrow.length - post.length)) === NARROW[k]
  );
}
function oneShade(code) {
  try {
    const k = code.indexOf(FS),
      t = code.slice(k),
      A = 'let pk = wkPick(i, G, s);',
      B = 'if (pk.id != 0xffffu) {',
      C = 'var col = shadeSurf(q, i.wpos, sun, amb);';
    const a = t.indexOf(A),
      b = t.indexOf(B, a),
      Z = 'return makeOut(wkShade(s, i.wpos, G, sun, amb) + s.emissive, i.wpos, i.prevWpos);';
    if (
      k < 0 ||
      a < 0 ||
      b < a ||
      t.slice(a + A.length, b).trim() ||
      !code.includes(TOQ + '\n  return shadeSurf(q, p, sun, amb);\n}') ||
      !code.includes('amb: vec3f) -> vec3f {\n  ' + TOQ)
    )
      no();
    let r = t.slice(b + B.length).trimEnd();
    if (!r.endsWith('}')) no();
    r = sub(r.slice(0, -1), Z, '');
    const mid = bare(r.slice(r.indexOf(C) + C.length, r.indexOf('return makeOut(col,')));
    if (/(?<![\w.])(q|sun|amb|i)(\.\w+)*[-+*/%&|^]?=(?!=)|&(q|i)\b|\+\+|--/.test(mid) || !/col\+=[^;{}]*;/.test(mid))
      no();
    r = sub(sub(r, C, ''), 'col += ', 'owX = ');
    const r2 = r.replace(
      /return makeOut\(col, i\.wpos, i\.prevWpos\);\s*\}\s*if \(mat == 2u\) \{/,
      '} else if (mat == 2u) {',
    );
    if (r2 === r) no();
    r = r2.replace(/return makeOut\(shadeSurf\(q, i\.wpos, sun, amb\), i\.wpos, i\.prevWpos\);\s*\}\s*$/, 'owQ = q; }');
    if (/\breturn\b|\bcol\b|shadeSurf/.test(r.replace(/\/\/[^\n]*/g, ''))) no();
    return (
      code.slice(0, k) +
      t.slice(0, a) +
      'var owQ: Surf; var owX = s.emissive;\n  ' +
      A +
      '\n  ' +
      B +
      ' owX = vec3f(0.0);' +
      r +
      ` else { ${TOQ} owQ = q; }\n  return makeOut(shadeSurf(owQ, i.wpos, sun, amb) + owX, i.wpos, i.prevWpos);\n}`
    );
  } catch {
    return code;
  }
}
export function oneWorks(ctx, W, G, F, U, PW, opt, split, make, trim) {
  const E = ctx.engine;
  if (
    !E?.pending ||
    !E.bgl ||
    ctx.baking ||
    ctx.quality === 'ref' ||
    E.isolate ||
    PW !== 32 ||
    !(ctx.param('headroom', 1) > 0) ||
    !(ctx.param('oneworks', 1) > 0)
  )
    return trim(W, G);
  let rail = null,
    skin = false,
    wide = null;
  try {
    const core = opt.core || opt.lib,
      full = { lib: opt.lib, mask: opt.mask };
    wide = make(full);
    const d = bare(wide.slice(wide.indexOf('fn wkmoduleSurface('), wide.indexOf(FS)));
    if (d.startsWith(HEAD)) {
      if (
        split &&
        d.startsWith(HEAD + 'case2u:{if(WK_SKIPRAIL){returnwkdefaultSurface(N);}') &&
        wide.includes('const WK_SKIPRAIL = true;') &&
        same(wide, make({ lib: opt.lib, mask: 1, only: 'rail' }), 'rail')
      )
        rail = oneShade(wide);
      skin =
        !!W.skin?.split &&
        (!opt.mask || (opt.mask === 1 && !!rail)) &&
        wide.includes(WOOD) &&
        d.includes('}}letP=wParts[v.mat.x];letshape=v.mat.w&15u;switchmat{' + bare(WOOD)) &&
        G.every(
          (g) =>
            !g.sk ||
            g.chunks.every((c) => {
              for (let i = c.first; i < c.first + c.count; i++) {
                const f = U[i * PW + 16];
                if ((f & 15) !== 0 || ((f >> 4) & 15) === 5 || !(F[i * PW + 29] > 1.5)) return false;
              }
              return true;
            }),
        ) &&
        same(rail || opt.mask ? make({ lib: core }) : wide, make({ lib: core, only: 'skin' }), 'skin');
    }
  } catch {
    rail = null;
    skin = false;
  }
  if (!rail && !skin) return trim(W, G);
  const S = trim(
    rail
      ? {
          ...W,
          meshes: new Map([...W.meshes].map(([k, m]) => [k, m.railI ? { ...m, draw: [...m.draw, ...m.railI] } : m])),
        }
      : W,
    skin ? G.map((g) => (g.sk ? { ...g, sk: 0 } : g)) : G,
  );
  const more = [];
  let main = null;
  const like = (a, b) =>
    a.vertexBuffers === b.vertexBuffers &&
    a.bindGroupLayout === b.bindGroupLayout &&
    a.cullMode === b.cullMode &&
    a.topology === b.topology &&
    a.depthWrite === b.depthWrite &&
    a.layer === b.layer &&
    !a.castsDynamicShadow &&
    (!a.castsStaticShadow || (b.castsStaticShadow && a.shadowCull === b.shadowCull));
  const again = (r, d) => {
    const o = ctx.addDrawable(d);
    drop(E.drawables, o);
    drop(E.pending, o.job);
    return o.job.then(() => {
      r.pipe = o.pipe;
      r.spipe = o.spipe;
      r.code = d.code;
    });
  };
  return {
    add(d) {
      if (d.label === 'works.main') {
        main = d;
        return S.add({ ...d, code: rail || d.code });
      }
      if (main && ((d.label === 'works.rail' && rail) || (d.label === 'works.skin' && skin)) && like(d, main)) {
        more.push(d);
        return d;
      }
      return S.add(d);
    },
    done(dr) {
      const m = S.done(dr);
      const ok = m.job.then(
        () => true,
        (e) => {
          console.warn('one works pipeline off:', e?.message || e);
          return false;
        },
      );
      drop(E.pending, m.job);
      m.job = ok.then((y) => y || again(m, main));
      m.job.catch(() => {});
      E.pending.push(m.job);
      for (const d of more) {
        const r = { ...d, code: m.code, layer: m.layer, owner: m.owner, readsScene: m.readsScene };
        r.job = ok.then((y) => {
          if (!y) return again(r, d);
          r.pipe = m.pipe;
          if (d.castsStaticShadow) r.spipe = m.spipe;
        });
        r.job.catch(() => {});
        E.pending.push(r.job);
        E.drawables.push(r);
      }
      E.drawables.sort((a, b) => (a.order || 0) - (b.order || 0));
      return m;
    },
  };
}
