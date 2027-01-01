const FM = 0.004,
  PAD = 0.0006;
const vecs = (s) => [...s.matchAll(/vec4f\(([^)]*)\)/g)].map((m) => m[1].split(',').map(Number));
const f5 = (v) => (+v).toFixed(5);
const flat = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '');
const loose = (s) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*'));
function body(w, n) {
  const i = w.indexOf('fn ' + n + '(');
  if (i < 0) return '';
  for (let j = w.indexOf('{', i), d = 0; j < w.length; j++)
    if (w[j] === '{') d++;
    else if (w[j] === '}' && !--d) return w.slice(i, j + 1);
  return '';
}

const NEED = {
  fab_feat:
    'lete=max(0.0032,f*1.3);|letdd=max(0.0008,f*0.5);|letcw=max(0.0028,f);|r1=vec3f(d-W+0.004,|r1=vec3f(d-o-0.005,|r1=vec3f(d-W*0.5+0.003,|r0=vec3f(d-0.0035,|al,0.02,',
  fab_prof: 'fab_rmp(d-W*0.85,max(W*0.6,e*1.5))|fab_rmp(d-W*0.35,W*0.9)|fab_bell((d+e)/(e*1.2))',
  fab_hold: 'smoothstep(W,W+0.012,d)|smoothstep(W*0.5,W*0.5+0.01,abs(d))',
  fab_stitch: 'if(abs(d)>0.004+f)',
  fab_pucker: 'if(d>reach*1.5||d<-0.002)',
  fab_groove: 'letgw=max(0.0028,f*1.2);',
};
const calls = (s) => [...new Set([...s.matchAll(/\b((?:fab|x13)\w*)\(/g)].map((m) => m[1]))];
const OWN = /^fab_(feat|along|prof|hold|bell|ramp|add|g|groove|row|puck)$/;
/*                                                               */
function rowReach(w) {
  const B = {};
  for (const n in NEED) {
    B[n] = flat(body(w, n));
    if (!B[n] && !/feat|prof|hold/.test(n)) continue;
    if (!NEED[n].split('|').every((s) => B[n].includes(s))) return 0;
  }
  const F = B.fab_feat,
    part = F.split('elseif(k==5u)')[0];
  if (
    !calls(F.replace(/along=\w+\(/, '')).every((n) => OWN.test(n)) ||
    part.split(/[;{}]r[01]=/).length !== 10 ||
    part.split(/[;{}]pk=/).length !== 3
  )
    return 0;
  const row = flat(body(w, 'fab_row')).replace(/^[^{]*/, '');
  if (!row) return 0;
  let r = 0.01;
  for (const n of calls(row)) {
    if (/^fab_(stitch|add|line)$/.test(n) || !row.replaceAll(n + '(f)', '').includes(n + '(')) continue;
    const m = /^fn\w+\((\w+):f32[^)]*\)\{(?:let[^;]*;)*if\(abs\(\1\)>(0?\.\d+)/.exec(flat(body(w, n)));
    if (!m || +m[2] > 0.06) return 0;
    r = Math.max(r, +m[2]);
  }
  return r;
}
/*                                                                 */
function reach([A, B, [W, , , soft]], rr) {
  const fl = A[2],
    k = (fl >> 3) & 7,
    row = rr + 0.0005,
    g = 0.022;
  if (!(W > 0) || fl & 128 || k > 4) return [B[2], B[3]];
  let lo, hi;
  if (k === 0) {
    lo = Math.min(0.004 - row, -0.031);
    hi = Math.max(W * 1.45 + 0.003, W + 0.012, W - 0.004 + row, g);
  } else if (k === 1) {
    const o = Math.min(W * 0.3, 0.006);
    lo = Math.min(o - row, -0.033);
    hi = Math.max(W * 1.25 + 0.003, W + 0.012, o + 0.005 + row, g);
  } else if (k < 4) {
    hi = W / 2 + Math.max(g + 0.003, row);
    lo = -hi;
  } else {
    lo = Math.min(-soft, -g - 0.003, 0.0035 - row);
    hi = B[3];
  }
  return [Math.max(lo, B[2]), Math.min(hi, B[3])];
}
const absIv = (a, b) => [a <= 0 && b >= 0 ? 0 : Math.min(Math.abs(a), Math.abs(b)), Math.max(Math.abs(a), Math.abs(b))];
/*                                                                   */
function touches([A, B, , Wv, , G], R, C, u0, u1, v0, v1) {
  const sh = A[2] & 7,
    wv = Math.abs(Wv[0]) * 1.45 + PAD;
  v0 = Math.max(v0, A[0] - PAD);
  v1 = Math.min(v1, A[1] + PAD);
  if (v0 > v1) return false;
  if (sh > 3) return true;
  const hit = (lo, hi, s = A[3]) => (s > 0 ? hi : -lo) > R[0] - PAD && (s > 0 ? lo : -hi) < R[1] + PAD;
  if (sh === 0) return hit(v0 - B[0] - wv, v1 - B[0] + wv);
  let a = u0 - B[0],
    b = u1 - B[0],
    n0 = 1,
    n1 = 1;
  if (sh === 1) {
    const at = (v) => {
        const q = v - B[1];
        return B[0] + G[0] * q + G[1] * q * q;
      },
      sl = (v) => G[0] + 2 * G[1] * (v - B[1]);
    const x = G[1] ? Math.min(Math.max(B[1] - G[0] / (2 * G[1]), v0), v1) : v0,
      c = [at(v0), at(v1), at(x)];
    a = u0 - Math.max(...c) - wv;
    b = u1 - Math.min(...c) + wv;
    const s0 = sl(v0),
      s1 = sl(v1),
      [p, q] = absIv(Math.min(s0, s1), Math.max(s0, s1));
    n0 = 1 / Math.hypot(1, q);
    n1 = 1 / Math.hypot(1, p);
  }
  const k = Math.round((a + b) / 2 / C) * C;
  a -= k;
  b -= k;
  if (a < -C / 2 || b > C / 2) return true;
  if (sh === 1) {
    const d = [a * n0, a * n1, b * n0, b * n1];
    return hit(Math.min(...d), Math.max(...d));
  }
  const [y0, y1] = absIv(v0 - B[1], v1 - B[1]);
  if (sh === 2) {
    const [x0, x1] = absIv(a, b);
    return hit(Math.hypot(x0, y0) + 1e-5 - G[0], Math.hypot(x1, y1) + 1e-5 - G[0]);
  }
  const [x0, x1] = absIv(a * G[3], b * G[3]);
  const sd = (x, y) => {
    const ex = x - G[0] + G[2],
      ey = y - G[1] + G[2];
    return G[2] - Math.hypot(Math.max(ex, 0), Math.max(ey, 0)) - Math.min(Math.max(ex, ey), 0);
  };
  return hit(sd(x1, y1), sd(x0, y0), 1);
}
let memo = {};
function table(lt, ft, rr, dead) {
  const key = rr + ':' + dead + lt + ft;
  if (memo.key === key) return memo.t;
  const lays = vecs(lt),
    all = vecs(ft),
    feats = [];
  for (let i = 0; i + 5 < all.length; i += 6) feats.push(all.slice(i, i + 6));
  if (lays.some((l) => l[1] > 16 || !(l[2] > 0) || l[0] + l[1] > feats.length)) return null;
  const n = lays.filter((l) => l[1] > 0).length;
  if (!n) return null;
  let NU = 32,
    NV = 40;
  while (NU * NV * n > 16000 && NV > 4) {
    if (NV > NU) NV >>= 1;
    else NU >>= 1;
  }
  if (NU * NV * n > 16000) return null;
  const head = [],
    cells = [],
    seen = new Map();
  for (const [first, count, C] of lays) {
    if (!count) {
      head.push('vec4f(0.0)');
      continue;
    }
    const F = feats.slice(first, first + count);
    const lo = +f5(Math.min(...F.map((q) => q[0][0])) - 0.001),
      sc = +f5(NV / (Math.max(...F.map((q) => q[0][1])) + 0.001 - lo));
    if (!(sc > 0)) return null;
    const dv = 1 / sc,
      du = C / NU,
      mine = new Uint16Array(NU * NV);
    let bands = 0;
    F.forEach((q, i) => {
      const fl = q[0][2],
        band = (fl & 7) === 4;
      if (band) bands |= 1 << i;
      else if (dead && ((fl >> 3) & 7) === 4 && q[2][0] < 0 && !(fl & 128)) return;
      const R = band ? null : rr ? reach(q, rr) : [q[1][2], q[1][3]];
      const j0 = Math.max(0, Math.floor((q[0][0] - 2 * PAD - lo) * sc)),
        j1 = Math.min(NV - 1, Math.floor((q[0][1] + 2 * PAD - lo) * sc));
      for (let j = j0; j <= j1; j++)
        for (let c = 0; c < NU; c++)
          if (touches(q, R, C, c * du - PAD, (c + 1) * du + PAD, lo + j * dv - PAD, lo + (j + 1) * dv + PAD))
            mine[j * NU + c] |= 1 << i;
    });
    const id = mine.join();
    if (!seen.has(id)) {
      seen.set(id, cells.length * 2);
      for (let i = 0; i < mine.length; i += 2) cells.push(((mine[i] | (mine[i + 1] << 16)) >>> 0) + 'u');
    }
    head.push(`vec4f(${f5(lo)},${f5(sc)},${seen.get(id)}.0,${bands}.0)`);
  }
  const t = {
    NU,
    NV,
    text: `\nconst FAB_SEWH = array<vec4f, ${head.length}>(${head.join(',')});\nconst FAB_SEWI = array<u32, ${cells.length}>(${cells.join(',')});`,
  };
  memo = { key, t };
  return t;
}
const COUNT = loose('let count = select(u32(L.y), np, np > 0u);'),
  LOOP = loose('for (var n = 0u; n < count; n++) {');
const SHAPES = flat(
  `let o = (first + n) * 6u;#if (v <= A.x || v >= A.y) { continue; }#if (d <= B.z || d >= B.w) { continue; }#d = (v - B.x - fab_wav(u, Wv, Fm.x)) * dir;#d = fab_wrapc(u - (B.x + G.x * q + G.y * q * q + fab_wav(v, Wv, Fm.x)), C) * dir * nn;#d = (l - G.x) * dir;#let bx = fab_box(q, G.xy, G.z);`,
).split('#');
const ROWS = loose(
  'for (var n = 0u; n < rows; n++) { let r = select(r0, r1, n == 1u); fab_row(s, r.x, t + r.y, ax, al, f, seed + n, r.z); }',
);
const ST = (globalThis.__sewIndex ||= { patched: 0, tight: false });
export function sewIndex(w) {
  if (typeof w !== 'string' || !w.includes('fn fab_sew(') || w.includes('FAB_SEWI')) return w;
  const sew = body(w, 'fab_sew'),
    lt = /const FAB_LAYS\s*=\s*array<vec4f,\s*\d+>\(([^;]*)\);/.exec(w),
    ft = /const FAB_FEATS\s*=\s*array<vec4f,\s*\d+>\(([^;]*)\);/.exec(w);
  const fs = flat(sew);
  if (!lt || !ft || !COUNT.test(sew) || !LOOP.test(sew) || !SHAPES.every((s) => fs.includes(s))) return w;
  const rr = rowReach(w),
    T = table(lt[1], ft[1], rr, fs.includes('if(k==4u&&W<0.0){continue;}'));
  if (!T) return w;
  ST.tight = rr > 0;
  const { NU, NV } = T,
    band = fs.includes('if(fab_form>0.5||fab_leg>0.99){continue;}')
      ? 'if (fab_form > 0.5 || fab_leg > 0.99) { fab_bits &= ~u32(fab_i.w); }'
      : '';
  const s2 = sew.replace(COUNT, '').replace(
    LOOP,
    () => `let count = select(u32(L.y), np, np > 0u);
  var fab_bits = (1u << min(count, 31u)) - 1u;
  if (np == 0u && count > 0u${rr ? ` && f <= ${FM}` : ''}) {
    let fab_i = FAB_SEWH[id]; let fab_y = (v - fab_i.x) * fab_i.y; fab_bits = 0u;
    if (fab_y >= 0.0 && fab_y < ${NV}.0) {
      let fab_c = u32(fab_i.z) + u32(fab_y) * ${NU}u + min(u32(max(fract(u / C) * ${NU}.0, 0.0)), ${NU - 1}u);
      fab_bits = (FAB_SEWI[fab_c >> 1u] >> ((fab_c & 1u) * 16u)) & 65535u; ${band}
    }
  }
  while (fab_bits != 0u) { let n = firstTrailingBit(fab_bits); fab_bits &= fab_bits - 1u;`,
  );
  const row = (r, s) => `fab_row(s, ${r}.x, t + ${r}.y, ax, al, f, ${s}, ${r}.z);`,
    lim = (rr + 0.0001).toFixed(4) + ' + f';
  return w
    .replace(sew, () => s2)
    .replace(ft[0], () => ft[0] + T.text)
    .replace(ROWS, () =>
      rr
        ? `if (abs(r0.x) <= ${lim}) { ${row('r0', 'seed')} } if (rows > 1u && abs(r1.x) <= ${lim}) { ${row('r1', 'seed + 1u')} }`
        : `${row('r0', 'seed')} if (rows > 1u) { ${row('r1', 'seed + 1u')} }`,
    );
}
try {
  const P = globalThis.GPUDevice?.prototype,
    make = P?.createShaderModule;
  if (make && !ST.on) {
    ST.on = true;
    P.createShaderModule = function (d) {
      if (typeof d?.code === 'string' && d.code.includes('fn fab_sew(')) {
        let c = d.code;
        try {
          c = sewIndex(c);
        } catch {}
        if (c !== d.code) {
          ST.patched++;
          d = { ...d, code: c };
        }
      }
      return make.call(this, d);
    };
  }
} catch {}
