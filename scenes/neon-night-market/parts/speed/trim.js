const GW = 14,
  MOST = 6;
const HEAD = /fn surfEval\(i: SurfIn\) -> Surf \{\s*let id = min\(i\.mat, sf_N - 1u\);/;

function used(D, kinds, top) {
  if (
    !D ||
    !D.H ||
    !Array.isArray(D.H.chunks) ||
    !(D.U instanceof Uint32Array) ||
    !(D.I instanceof Uint32Array) ||
    !(D.nv >= 0) ||
    D.U.length < D.nv * GW
  )
    return null;
  const seen = new Uint8Array(256),
    I = D.I,
    U = D.U;
  for (const c of D.H.chunks) {
    if (!kinds.includes(c.kind)) continue;
    if (!(c.i0 >= 0) || !(c.ni >= 0) || c.i0 + c.ni > I.length) return null;
    for (let i = c.i0, e = c.i0 + c.ni; i < e; i++) {
      const v = I[i];
      if (v >= D.nv) return null;
      seen[U[v * GW + 6] >>> 24] = 1;
    }
  }
  const out = [];
  for (let m = 0; m < top; m++) if (seen[m]) out.push(m);
  return out;
}

export function narrow(code, ids, props) {
  if (typeof code !== 'string' || !ids) return null;
  const N = +((/const sf_N: u32 = (\d+)u;/.exec(code) || [])[1] || 0);
  if (
    !N ||
    !HEAD.test(code) ||
    !code.includes('const GW = 14u;') ||
    !code.includes('let cw = VB[o + 6u];') ||
    !code.includes('r.mi = vec4f(f32(cw >> 24u),') ||
    !code.includes('let mat = u32(i.mi.x + 0.5);') ||
    !code.includes('si.mat = mat;')
  )
    return null;
  if (
    props
      ? !(code.includes('if (mat >= 64u) {') && code.includes('else { s = surfEval(si); }'))
      : !code.includes('var s = surfEval(si);')
  )
    return null;
  const calls = (code.match(/\bsurfEval\s*\(/g) || []).length;
  if (calls !== (props ? 3 : 2) || (props && !code.includes('fn propsBase() -> Surf { return surfEval(g_base); }')))
    return null;
  const L = [...new Set(ids.map((m) => Math.min(m, N - 1)))].sort((a, b) => a - b);
  if (L.length > MOST) return null;
  if (!L.length)
    return code.replace(
      'fn surfEval(i: SurfIn) -> Surf {',
      'fn surfEval(i: SurfIn) -> Surf { var spdNone: Surf; return spdNone; }\nfn spdSurfEval(i: SurfIn) -> Surf {',
    );
  let e = L[L.length - 1] + 'u';
  for (let k = L.length - 2; k >= 0; k--) e = `select(${e}, ${L[k]}u, i.mat == ${L[k]}u)`;
  return code.replace('let id = min(i.mat, sf_N - 1u);', `let id = ${e};`);
}

export function trim(S, st, folded) {
  try {
    const sp = S && S.speed;
    if (!sp || !sp.armed || !sp.cfg || !sp.cfg.trim || !st || !st.data) return null;
    const first = st.data,
      info = (sp.info.trim = {});
    const cutOf = (D) => {
      const a = used(D, [1], 256);
      if (!a || !folded) return a;
      const b = used(folded.D, [1], 256);
      return b ? [...new Set([...a, ...b])] : null;
    };
    const slot = (name, ids, props) => ({ name, ids, props, full: null, on: false });
    const C = slot('cut', cutOf(first), false);
    const build = async (q, shader, d, code, label) => {
      q.full = () => shader(d, code, label);
      q.on = false;
      const c = q.ids && narrow(code, q.ids, q.props);
      if (c)
        try {
          const m = await shader(d, c, label);
          q.on = true;
          info[q.name] = q.ids;
          return m;
        } catch (e) {}
      delete info[q.name];
      return shader(d, code, label);
    };
    const api = {
      cut: (shader, d, code, label) => build(C, shader, d, code, label),
      pack(x) {
        if (!x || !x.D || /\b(propsBase|surfEval|g_base)\b/.test(x.wgsl || '')) return null;
        const P = { a: slot('props', used(x.D, [0, 2], 64), true), b: slot('propsCut', used(x.D, [1], 64), true) };
        return {
          a: (shader, d, code, label) => build(P.a, shader, d, code, label),
          b: (shader, d, code, label) => build(P.b, shader, d, code, label),
        };
      },
      remake: null,
      async check(D, G) {
        if (!C.on || D === first) return;
        const now = cutOf(D);
        if (now && now.every((m) => C.ids.includes(m))) return;
        G.pC = await api.remake(await C.full());
        C.on = false;
        delete info.cut;
      },
    };
    return api;
  } catch (e) {
    return null;
  }
}
