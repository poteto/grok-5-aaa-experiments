//
//
//
const FS = '@fragment fn fs(';
const no = () => {
  throw 0;
};
const sub = (s, a, b) => (s.includes(a) ? s.replace(a, () => b) : no());
const tryit = (s, f) => {
  try {
    return f(s);
  } catch {
    return s;
  }
};
function close(s, i) {
  let d = 0;
  for (i = s.indexOf('{', i); i >= 0 && i < s.length; i++) {
    if (s[i] === '{') d++;
    else if (s[i] === '}' && !--d) return i + 1;
  }
  no();
}
const body = (s, n) => {
  const a = s.indexOf(`fn ${n}(`);
  return a < 0 ? no() : [a, close(s, a)];
};
const fn = (s, n, f) => {
  const [a, b] = body(s, n);
  return s.slice(0, a) + f(s.slice(a, b)) + s.slice(b);
};
const one = (S) => (S.size === 1 ? [...S][0] : -1);
const norm = (s) => s.replace(/\s+/g, ' ').trim();

//
function lobes(s) {
  return tryit(s, (s) => {
    const k = s.indexOf('const WK_SKIPRAIL'),
      own = s.slice(k);
    if (
      k < 0 ||
      !s.includes(
        'return Surf(albedo * (1.0 - metal), rough, mix(vec3f(0.04), albedo, metal), n, 1.0, vec3f(0.0), 0.0, 0.15, 0.0, vec3f(1, 0, 0), 0.0, 0.0, 1.0, n, 0.0, 1.0);',
      ) ||
      !s.includes('{ return shadeSurfOcc(s, p, sun, amb, 1.0); }') ||
      !own.includes('var q = surf(s.albedo, s.roughness, s.metallic, s.normal);') ||
      /\.(aniso|coat|fuzz|veg|wrap)\b|\b(Surf|matSurface|shadeSurfOcc|matLightG?|matVehicleLight)\(/.test(own) ||
      own.split('shadeSurf(').length !== 2 ||
      own.split(/.trans\b/).length !== 2
    )
      no();
    const tr =
      own.split('wkSurface(').length === 2 &&
      own.includes('return wkSurface(vec3f(0.5), 0.6, 0.0, n, 1.0, vec3f(0.0), vec3f(0.0), 1.0);') &&
      own.includes('q.trans = s.transmit;') &&
      !/\.transmit(\.\w+)?\s*[-+*/]?=[^=]/.test(own);
    return fn(s, 'shadeSurfOcc', (t) => {
      t = t.replace(/\bs\.(aniso|coat|fuzz|veg|wrap)\b/g, '0.0');
      return tr ? t.replace(/\bs\.trans\b/g, 'vec3f(0.0)') : t;
    });
  });
}
const meshOnly = (s) =>
  tryit(s, (s) =>
    fn(s, 'wkmoduleVertex', (t) => {
      const a = t.indexOf('if (v.ii == 0u) {');
      if (a < 0 || t.slice(t.indexOf('{') + 1, a).trim()) no();
      const b = close(t, a);
      return /return o;\s*}$/.test(t.slice(a, b)) ? t.slice(0, b) + ' var o: wkV2F; return o; }' : no();
    }),
  );
//
const noDisp = (s) =>
  s.split('wkmoduleSurface(').length === 2 ? tryit(s, (s) => fn(s, 'wkmoduleSurface', () => '')) : s;
const pin = (s, m) => (m < 0 ? s : s.replace('let mat = i.mat.y;', `let mat = ${m}u;`));

function main(s, C) {
  s = tryit(s, (s) => {
    if (s.split('gsLaid(').length !== 3) no();
    s = sub(
      s,
      'fn gsLaid(v:wkV2F,P:wkPart,N:vec3f) -> wkSurface {let ash=(P.m.x & 4194304u)!=0u;var s:wkSurface;if (ash) {s=waSurf(v,P,N);} else {s=wkstoneSurf(v,P,N);}',
      'fn gsLaid(v:wkV2F,P:wkPart,N:vec3f,s0:wkSurface) -> wkSurface {var s=s0;',
    );
    s = fn(s, 'gsLaid', (t) => (/\bash\b/.test(t) ? no() : t));
    return sub(
      s,
      'default: { if ((P.m.x & 134217728u) != 0u) { return gsLaid(v, P, N); } if ((P.m.x & 4194304u) != 0u) { return waSurf(v, P, N); } return wkstoneSurf(v, P, N); }',
      'default: { var s: wkSurface; if ((P.m.x & 4194304u) != 0u) { s = waSurf(v, P, N); } else { s = wkstoneSurf(v, P, N); } if ((P.m.x & 134217728u) != 0u) { return gsLaid(v, P, N, s); } return s; }',
    );
  });
  return tryit(s, (s) => {
    for (const k of [
      'struct wkPart { o: vec4f, x: vec4f, y: vec4f, c: vec4f, m: vec4u, n: vec4u, f: vec4f, g: vec4f };',
      'o.mat = vec4u(0u, u32(v.c.x + 0.5), 0u, 0u);',
      'let mat = flags & 15u; let shape = (flags >> 4u) & 15u;',
      'o.mat = vec4u(v.ii, mat, face, flags >> 4u);',
    ])
      if (!s.includes(k)) no();
    if (s.split('.mat = ').length !== 4 || s.split('wkmoduleSurface(').length !== 3) no();
    return fn(s, 'wkmoduleSurface', (t) => {
      const k = t.indexOf('let P = wParts[v.mat.x];');
      if (
        k < 0 ||
        !/let mat = v\.mat\.y;\s*if \(v\.mat\.x == 0u\) \{\s*switch mat \{/.test(t) ||
        !/^let P = wParts\[v\.mat\.x\];\s*let shape = v\.mat\.w & 15u;\s*switch mat \{/.test(t.slice(k))
      )
        no();
      const drop = (t, S) =>
        t.replace(/case (\d+u(?:,\s*\d+u)*): \{[^\n]*\}[ \t]*\n/g, (c, l) =>
          l.split(',').some((x) => S.has(parseInt(x))) ||
          c.split('{').length !== c.split('}').length ||
          c.includes('//')
            ? c
            : '',
        );
      let p = drop(t.slice(k), C.main);
      if (!C.wood)
        p = p.replace(
          'case 0u: { if (shape == 5u) { return wkbarrelSurf(v, P, N); } if (P.g.y > 1.5) { return gsWood(v, P, N); }',
          'case 0u: { if (shape == 5u) { return wkbarrelSurf(v, P, N); }',
        );
      if (!C.barrel) p = p.replace('case 0u: { if (shape == 5u) { return wkbarrelSurf(v, P, N); }', 'case 0u: {');
      if (!C.iron)
        p = p.replace('case 1u: { if ((P.m.x & 134217728u) != 0u) { return gsIron(v, P, N); }', 'case 1u: {');
      return drop(t.slice(0, k), C.keep) + p;
    });
  });
}

function rail(s) {
  return tryit(s, (s) => {
    s = sub(s, 'if (v.mat.x == 0u && mat == 2u) {', 'if (true) {');
    const k = s.indexOf(FS),
      t = s.slice(k),
      a = t.indexOf('if (pk.id != 0xffffu) {');
    if (k < 0 || a < 0) no();
    const b = close(t, a),
      end = 'return makeOut(shadeSurf(q, i.wpos, sun, amb), i.wpos, i.prevWpos);';
    if (!/^\s*return makeOut\(wkShade\([^;]*;\s*}\s*$/.test(t.slice(b))) no();
    let q = sub(t.slice(a + 24, b - 1), 'var col = shadeSurf(q, i.wpos, sun, amb);', '');
    q = sub(q, 'col += ', 'swx = ');
    const r = q.replace(/return makeOut\(col, i\.wpos, i\.prevWpos\);\s*\}\s*if \(mat == 2u\) \{/, '} else {');
    if (r === q || /\bcol\b/.test(r) || r.split('return').length !== 2) no();
    return (
      s.slice(0, k) +
      t.slice(0, a) +
      '{ var swx = vec3f(0.0);' +
      sub(r, end, 'return makeOut(shadeSurf(q, i.wpos, sun, amb) + swx, i.wpos, i.prevWpos);') +
      ' } }'
    );
  });
}

//
//
const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
function both(fr, mo) {
  const a = mo.indexOf('var<private> g_mw'),
    b = mo.indexOf(FS),
    k = fr.indexOf(FS);
  if (a < 0 || b < a || k < 0) no();
  let t = norm(fr.slice(k));
  if (hash(norm(mo.slice(b))) !== 683493375 || hash(t) !== 3505921288) no();
  //
  const bare = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '');
  if (bare(fr.slice(0, k)) !== bare(mo.slice(0, a))) no();
  for (const [x, y] of [
    [
      'var s = wkballastSurf(i, normalize(i.nrm));',
      'let mo = i.mat.y == 16u; g_mon = 0.0; var s: wkSurface; if (mo) { g_w4 = vec4f(0.0); g_dlx = vec3f(0.0); g_dly = vec3f(0.0); g_dwx = vec3f(0.0); g_dwy = vec3f(0.0); g_dux = vec2f(0.0); g_duy = vec2f(0.0); s = wkMouth(i); } else { s = wkballastSurf(i, normalize(i.nrm)); }',
    ],
    [
      'if (g_cut < 0.15 + (ign(i.pos.xy) - 0.5) * 0.3)',
      'if (g_cut < select(0.15 + (ign(i.pos.xy) - 0.5) * 0.3, 0.0, mo))',
    ],
    ['let mat = i.mat.y;', 'let mat = 3u;'],
    ['wkGain(mat, i.mat.x)', 'select(wkGain(mat, i.mat.x), vec3f(1.0), mo)'],
    ['var sun = 0.0;', 'let at = select(i.wpos + G * 0.2, i.wpos + vec3f(0.0, 0.15, 0.0), mo); var sun = 0.0;'],
    [
      'if (dot(G, frame.sunDir.xyz) > -0.12 || s.transmit.g > 0.0) { if (mat == 3u || mat == 6u) { sun = groundSun(i.wpos, select(G, vec3f(0.0, 1.0, 0.0), i.mat.x != 0u)); } else { sun = sunVis(i.wpos, G); } }',
      'if (mo) { if (g_sh > 0.0) { sun = sunVis(at, normalize(i.nrm)); } } else if (dot(G, frame.sunDir.xyz) > -0.12 || s.transmit.g > 0.0) { sun = groundSun(i.wpos, G); }',
    ],
    [
      'amb = ambient(i.wpos + G * 0.2, s.normal) * trainOcc(i.wpos, s.normal);',
      'amb = ambient(at, select(s.normal, g_mg, mo)); if (!mo) { amb *= trainOcc(i.wpos, s.normal); }',
    ],
    ['let gl = wkGloom(i.wpos);', 'let gl = select(wkGloom(i.wpos), 1.0, mo);'],
    [
      'return makeOut(wkShade(s, i.wpos, G, sun, amb) + s.emissive, i.wpos, i.prevWpos);',
      'let P = select(i.wpos, g_mw, mo); return makeOut(wkShade(s, P, select(G, g_mg, mo), sun, amb) + select(s.emissive, vec3f(0.0), mo), P, select(i.prevWpos, g_mw, mo));',
    ],
  ])
    t = sub(t, x, y);
  return fr.slice(0, k) + mo.slice(a, b) + '@diagnostic(off, derivative_uniformity) ' + t;
}

/*                                                                                                       */
export function swiftWorks(ctx, W, G, F, U, PW) {
  const E = ctx.engine;
  if (
    ctx.quality === 'ref' ||
    ctx.baking ||
    E?.isolate ||
    !E?.bgl ||
    !E.pending ||
    PW !== 32 ||
    !(ctx.param('swift.works', 1) > 0)
  )
    return { add: (d) => ctx.addDrawable(d), done: (d) => d };
  const C = { keep: new Set(), cut: new Set(), rail: new Set(), mouth: new Set(), main: new Set(), skin: new Set() };
  for (const g of G)
    for (const c of g.chunks)
      for (let i = c.first; i < c.first + c.count; i++) {
        const f = U[i * PW + 16],
          m = f & 15;
        (g.sk ? C.skin : C.main).add(m);
        if (g.sk) continue;
        if (m === 0) {
          if (((f >> 4) & 15) === 5) C.barrel = 1;
          else if (F[i * PW + 29] > 1.5) C.wood = 1;
        }
        if (m === 1 && f & 134217728) C.iron = 1;
      }
  for (const m of W.meshes.values())
    for (const [L, S] of [
      [m.draw, C.keep],
      [m.cutI, m.key[0] === 'm' ? C.mouth : C.cut],
      [m.railI, C.rail],
    ])
      if (L) for (let j = 0; j < L.length; j++) S.add(Math.max(0, Math.trunc(Math.fround(m.v[L[j] * 16 + 8] + 0.5))));
  const held = [];
  const drop = (A, x) => {
    const i = A.indexOf(x);
    if (i >= 0) A.splice(i, 1);
  };
  //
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
    add: (d) => {
      held.push(d);
      return d;
    },
    done(dr) {
      const get = (n) => held.find((d) => d.label === 'works.' + n),
        fr = get('fringe'),
        mo = get('mouth');
      let J = null,
        first = null,
        out = dr;
      if (
        fr &&
        mo &&
        one(C.cut) === 3 &&
        one(C.mouth) === 16 &&
        fr.cullMode === mo.cullMode &&
        !fr.castsStaticShadow &&
        !mo.castsStaticShadow
      )
        try {
          J = lobes(meshOnly(both(noDisp(fr.code), mo.code)));
        } catch {}
      for (const d of held) {
        let c = d.code;
        switch (d.label) {
          case 'works.main':
            c = lobes(main(c, C));
            break;
          case 'works.rail':
            if (one(C.rail) === 2) c = rail(pin(meshOnly(c), 2));
            break;
          case 'works.skin':
            c = lobes(pin(noDisp(c), one(C.skin)));
            break;
          case 'works.fringe':
            c = J || lobes(pin(meshOnly(noDisp(c)), one(C.cut)));
            break;
          case 'works.mouth':
            c = J || lobes(meshOnly(c));
            break;
        }
        let r;
        if (c === J && first) {
          //
          r = { ...d, code: c, layer: first.layer, owner: first.owner, readsScene: first.readsScene };
          r.job = first.job.then(() => (first.code === c ? (r.pipe = first.pipe) : again(r, d)));
          r.job.catch(() => {});
          E.pending.push(r.job);
          E.drawables.push(r);
          if (r.order) E.drawables.sort((a, b) => (a.order || 0) - (b.order || 0));
        } else {
          r = ctx.addDrawable({ ...d, code: c });
          if (c !== d.code && E.pending.includes(r.job)) {
            drop(E.pending, r.job);
            r.job = r.job.catch((e) => {
              console.warn('swift works:', e.message);
              return again(r, d);
            });
            r.job.catch(() => {});
            E.pending.push(r.job);
            if (c === J) first = r;
          }
        }
        if (d === dr) out = r;
      }
      return out;
    },
  };
}
