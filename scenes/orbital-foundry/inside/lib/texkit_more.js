const st = (globalThis.__streamMore = { groups: 0, saved: 0 });
/*                                                                                                                        */
export function shareBakes(live, codes) {
  const out = codes.slice(),
    by = new Map();
  try {
    group(live, codes, out, by);
  } catch (e) {
    console.warn('stream more: ' + (e?.message || e));
    return codes;
  }
  return out;
}
function group(live, codes, out, by) {
  live.forEach((S, i) => {
    if (
      !S.detail ||
      S.spec?.stored ||
      !codes[i] ||
      !codes[i].includes('let J = tx_plJobs[g.z];') ||
      codes[i].includes('tx_moreK')
    )
      return;
    const k = [S.wrap, !!S.twoPass, S.entry, S.nargs, S.detail].join('\0');
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(i);
  });
  for (const G of by.values()) {
    const U = [...new Set(G.map((i) => codes[i]))];
    if (U.length < 2) continue;
    const c = merge(U);
    if (!c) continue;
    for (const i of G) {
      live[i].moreIx = U.indexOf(codes[i]);
      out[i] = c;
    }
    st.groups++;
    st.saved += U.length - 1;
  }
}
const MI = /^fn (tx_mi\d+)\(uv: vec2f\) -> vec4f \{ (.*) \}$/,
  TD = /^fn tx_d\(\) -> TxD \{ (.*) \}$/;
const ENC = 'fn tx_enc(d: TxD, g: vec2f) -> TxP {',
  GEN = '\nfn tx_gen(uv: vec2f, texel: f32, layer: u32) -> TxP {';
const pick = (B, ret) =>
  B.slice(0, -1)
    .map((b, k) => `if (tx_moreK == ${k}u) { ${ret ? `return ${b};` : b} }`)
    .join(' ') + (ret ? ` return ${B[B.length - 1]};` : ` else { ${B[B.length - 1]} }`);
function merge(U) {
  const cut = (c) => {
    const P = [];
    let rest = c;
    const take = (a, tag) => {
      const i = rest.indexOf(a);
      if (i < 0) return false;
      const e = rest.indexOf('return p; }', i);
      if (e < 0) return false;
      const head = rest.indexOf('\n', i + 1);
      if (head > e) return true;
      P.push([null, rest.slice(0, head + 1)], [tag, rest.slice(head + 1, e)]);
      rest = rest.slice(e);
      return true;
    };
    if (!take(ENC, 'enc') && !take(GEN, 'gen')) return null;
    const k = rest.indexOf('@compute');
    if (k < 0) return null;
    P.push([null, rest.slice(0, k)]);
    const L = rest.slice(k).split('\n');
    L.forEach((l, j) => {
      P.push(/^\s*textureStore\(tx_plDst/.test(l) ? ['st', l.trim()] : [null, l]);
      if (j < L.length - 1) P.push([null, '\n']);
    });
    const all = [];
    for (const [t, s] of P) {
      if (t) {
        all.push([t, s]);
        continue;
      }
      s.split(/(?<=\n)/).forEach((l) => {
        const x = l.replace(/\n$/, ''),
          m = MI.exec(x) || TD.exec(x);
        if (!m) all.push([null, l]);
        else if (m.length === 3) all.push(['mi', m[2], `fn ${m[1]}(uv: vec2f) -> vec4f`]);
        else all.push(['d', m[1], 'fn tx_d() -> TxD']);
      });
    }
    return all;
  };
  const C = U.map(cut);
  if (C.some((c) => !c || c.length !== C[0].length)) return null;
  let o = 'var<private> tx_moreK: u32;\n';
  for (let j = 0; j < C[0].length; j++) {
    const [t, s, h] = C[0][j],
      B = C.map((c) => c[j][1]);
    if (C.some((c) => c[j][0] !== t || c[j][2] !== h)) return null;
    const same = B.every((b) => b === s);
    if (!t) {
      if (!same) return null;
      o += s;
    } else if (h) o += `${h} { ${same ? s : pick(B)} }\n`;
    else o += same ? s + '\n' : pick(B) + '\n';
  }
  return o.replace('let J = tx_plJobs[g.z];', 'let J = tx_plJobs[g.z]; tx_moreK = J.d.y;');
}
