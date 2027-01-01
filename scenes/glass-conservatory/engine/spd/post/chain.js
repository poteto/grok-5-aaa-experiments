import { tex } from '../../gpu.js';

const WARM = 6;
const HDR = 'rgba16float';

const strip = (s) => s.replace(/\/\/[^\n]*/g, '');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const pat = (s) => new RegExp(s.trim().split(/\s+/).map(esc).join('\\s*'));
const FS = /@fragment\s+fn\s+fs\s*\(\s*(\w+)\s*:\s*FSOut\s*\)\s*->\s*@location\(0\)\s*vec4f\s*\{/;

function close(s, o) {
  let d = 0;
  for (let i = o; i < s.length; i++) {
    if (s[i] === '{') d++;
    else if (s[i] === '}' && --d === 0) return i;
  }
  return -1;
}
function args(s) {
  const out = [];
  let d = 0,
    a = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[') d++;
    else if (c === ')' || c === ']') d--;
    else if (c === ',' && !d) {
      out.push(s.slice(a, i).trim());
      a = i + 1;
    }
  }
  out.push(s.slice(a).trim());
  return out;
}

function vars(s) {
  const out = new Map();
  for (const m of s.matchAll(/\bvar\s+(\w+)\s*(?::\s*([\w<>]+)\s*)?(?:=\s*([^;]*))?;/g)) {
    const t =
      m[2] || /^(vec[234]f)\s*\(/.exec(m[3] || '')?.[1] || (/^-?[\d.]+$/.test((m[3] || '').trim()) ? 'f32' : '');
    out.set(m[1], t === 'f32' ? 1 : /^vec[234]f$/.test(t) ? +t[3] : 0);
  }
  return out;
}

function sums(body, outer) {
  const inner = vars(body),
    hit = new Set();
  for (const m of body.matchAll(/(?<![\w.])(\w+)((?:\.\w+|\[[^\]]*\])*)\s*([-+*/%&|^]|<<|>>)?=(?!=)/g)) {
    if (!outer.has(m[1]) || inner.has(m[1])) continue;
    if ((m[3] !== '+' && m[3] !== '-') || m[2].includes('[')) return null;
    hit.add(m[1]);
  }
  for (const m of body.matchAll(/(?<![\w.])(\w+)\s*(\+\+|--)|(?<!&)&\s*(\w+)/g)) {
    const n = m[1] || m[3];
    if (outer.has(n) && !inner.has(n)) return null;
  }
  return [...hit];
}

export function splitSum(code) {
  const src = strip(code),
    f = FS.exec(src);
  if (!f) return null;
  const I = f[1],
    o = f.index + f[0].length - 1,
    e = close(src, o);
  if (e < 0) return null;
  const body = src.slice(o + 1, e);
  const L = /for\s*\(\s*var\s+(\w+)\s*(?::\s*i32\s*)?=\s*0\s*;\s*\1\s*<\s*(16)\s*;\s*\1\+\+\s*\)\s*\{/.exec(body);
  if (!L) return null;
  const N = +L[2],
    S = Math.round(Math.sqrt(N));
  const lo = L.index + L[0].length - 1,
    le = close(body, lo);
  if (le < 0) return null;
  const pre = body.slice(0, L.index),
    loop = body.slice(lo + 1, le),
    post = body.slice(le + 1).trim();
  const num = '(\\d+)(?:\\.0*)?';
  const grid =
    new RegExp(`/\\s*vec2f\\(\\s*${num}\\s*,\\s*${num}\\s*\\)`).exec(loop) ||
    new RegExp(`vec2f\\(\\s*1(?:\\.0*)?\\s*/\\s*${num}\\s*,\\s*1(?:\\.0*)?\\s*/\\s*${num}\\s*\\)`).exec(pre + loop);
  if (!grid || grid[1] * grid[2] > 128 * 72) return null;
  if (
    new RegExp(`\\b${I}\\.pos\\b`).test(body) ||
    /\b(break|return|discard)\b/.test(loop) ||
    /[{}]|\breturn\b/.test(pre)
  )
    return null;
  if (/var<private>|textureSample\(|dpd[xy]|fwidth/.test(body)) return null;
  const acc = vars(pre);
  if (!acc.size || (pre.match(/\bvar\b/g) || []).length !== acc.size || [...acc.values()].some((w) => !w)) return null;
  if (
    [...pre.matchAll(/\bvar\s+\w+\s*(?::\s*\w+\s*)?=\s*([^;]*);/g)].some(
      (m) => !/^(?:vec[234]f\(\s*)?0(?:\.0*)?\s*\)?$/.test(m[1].trim()),
    )
  )
    return null;
  if (!sums(loop, acc)) return null;
  const R = /^return\s+vec4f\(([\s\S]*)\)\s*;$/.exec(post) || /^return\s+([^;]+);$/.exec(post);
  if (!R) return null;
  const mean = new RegExp(`^(\\w+)(?:\\.([xyzwrgba]{1,4}))?\\s*(?:/\\s*${N}(?:\\.0*)?|\\*\\s*(0?\\.\\d+))$`);
  const one = [],
    out = [];
  let ch = 0;
  for (const a of args(R[1])) {
    const m = mean.exec(a);
    if (m && acc.has(m[1]) && (!m[3] || Math.abs(m[3] * N - 1) < 1e-6)) {
      const w = m[2] ? m[2].length : acc.get(m[1]);
      one.push(`${m[1]}${m[2] ? '.' + m[2] : ''} / ${N}.0`);
      out.push(`spdS.${'xyzw'.slice(ch, ch + w)}`);
      ch += w;
    } else if (/^-?[\d.]+$/.test(a)) {
      one.push('0.0');
      out.push(a);
      ch++;
    } else return null;
  }
  if (ch !== 4) return null;
  const each =
    src.slice(0, f.index) +
    `fn spdCell(${I}: FSOut, spdK: i32) -> vec4f {${pre}
  for (var ${L[1]} = spdK; ${L[1]} <= spdK; ${L[1]}++) {${loop}}
  return vec4f(${one.join(', ')});
}
@fragment fn fs(spdI: FSOut) -> @location(0) vec4f {
  let spdQ = vec2i(spdI.pos.xy); let spdO = spdQ % ${S}; let spdT = spdI.uv / spdI.pos.xy;
  var spdC: FSOut; spdC.pos = vec4f(vec2f(spdQ / ${S}) + 0.5, 0.0, 1.0); spdC.uv = (spdC.pos.xy * ${S}.0) * spdT;
  return spdCell(spdC, spdO.x + spdO.y * ${S});
}` +
    src.slice(e + 1);
  const add = `@group(0) @binding(0) var spdSrc: texture_2d<f32>;
@fragment fn fs(i: FSOut) -> @location(0) vec4f { let c = vec2i(i.pos.xy) * ${S}; var spdS = vec4f(0.0);
  for (var k = 0; k < ${N}; k++) { spdS += textureLoad(spdSrc, c + vec2i(k % ${S}, k / ${S}), 0); }
  return vec4f(${out.join(', ')});
}`;
  return { each, add, S };
}

function cells(d, X) {
  X.at = (t) => {
    if (!X.t || X.t.width !== t.width * X.S || X.t.height !== t.height * X.S) {
      X.t?.destroy();
      X.t = tex(
        d,
        t.width * X.S,
        t.height * X.S,
        HDR,
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      );
      X.t.v = X.t.createView();
      X.res = { spdSrc: X.t };
    }
    return X.t;
  };
  return X;
}
const single = (f) => {
  const l = [].concat(f);
  return l.length === 1 && l[0] === HDR;
};

export async function spdSum(make, r, name, code, fmts) {
  let X = null;
  try {
    if (r.opts?.tune?.spd_chain !== 0 && single(fmts)) X = splitSum(code);
  } catch (e) {
    X = null;
  }
  if (X) {
    try {
      const [each, add] = await Promise.all([make(r, name, X.each, fmts), make(r, 'spdAdd', X.add, HDR)]);
      cells(r.device, X);
      return (enc, t, res) => {
        each(enc, X.at(t), res);
        add(enc, t, X.res);
      };
    } catch (e) {}
  }
  return make(r, name, code, fmts);
}

const STEP = `select(2, 1, P.fr.x < ${WARM}.0)`;

const phase = () => `((pc.x + pc.y + i32(P.fr.x)) & 1)`;

function oneSlice(c) {
  const a = /for\s*\(\s*var\s+s\s*=\s*0\s*;\s*s\s*<\s*2\s*;\s*s\+\+\s*\)\s*\{/.exec(c);
  if (!a || !/let pc = vec2i\(/.test(c) || !/countOneBits/.test(c)) return null;
  const lo = a.index + a[0].length - 1,
    le = close(c, lo);
  if (le < 0) return null;
  const R = /^(\s*)return\s+vec4f\(([^;]*)\)\s*;\s*\}/.exec(c.slice(le + 1));
  if (!R) return null;
  const A = args(R[2]),
    half = /(\w+)\s*(?:\*\s*0\.5|\/\s*2\.0)(?![\d.])/g;
  if (A.length !== 2 || !A.every((x) => /^(gi|vis)\s*(\*\s*0\.5|\/\s*2\.0)(?![\d.])/.test(x))) return null;
  const pre = c.slice(c.lastIndexOf('@fragment', a.index), a.index),
    S = sums(strip(c.slice(lo + 1, le)), vars(strip(pre)));
  if (!S || S.some((n) => n !== 'gi' && n !== 'vis')) return null;
  return (
    c.slice(0, a.index) +
    `let spdN = 3 - ${STEP}; let spd0 = select((((pc.x >> 1u) ^ (pc.y >> 2u)) + i32(P.fr.x)) & 1, 0, spdN == 2); for (var s = spd0; s < spd0 + spdN; s++) ` +
    c.slice(lo, le + 1) +
    `${R[1]}return vec4f(${A.map((x) => x.replace(half, '($1 / f32(spdN))')).join(', ')}); }` +
    c.slice(le + 1 + R[0].length)
  );
}

const REWRITE = {
  heirWide(c, spread) {
    let s = strip(c),
      hit = false;
    const g = /(?<![\w.])(\w+) \+= (textureLoad\(\w+, [^;]*?\)(?:\.\w+)?) \* (nearF);/;
    if (g.test(s) && /let nearF = 1\.0 - smoothstep\(/.test(s)) {
      s = s.replace(g, 'if ($3 > 0.0) { $1 += $2 * $3; }');
      hit = true;
    }
    if (spread) {
      const h = halve(s);
      if (h) {
        s = h;
        hit = true;
      }
    }
    return hit ? s : null;
  },
};

function halve(s) {
  const f = /@fragment\s+fn\s+fs[^{]*\{/.exec(s);
  if (!f) return null;
  const o = f.index + f[0].length,
    L = /for\s*\(\s*var\s+k\s*=\s*0\s*;\s*k\s*<\s*(\d+)\s*;\s*k\+\+\s*\)\s*\{/.exec(s.slice(o));
  if (!L || L[1] % 2 || L[1] < 8) return null;
  const at = o + L.index,
    lo = at + L[0].length - 1,
    le = close(s, lo);
  if (le < 0) return null;
  const pre = s.slice(o, at),
    body = s.slice(lo + 1, le);
  if (!/let pc = vec2i\(/.test(pre) || /\b(break|return)\b/.test(body)) return null;
  const outer = vars(pre),
    A = sums(body, outer);
  if (!A?.length || A.some((a) => !outer.get(a))) return null;
  return (
    s.slice(0, at) +
    `let spdN = ${STEP}; for (var k = ${phase()} * (spdN - 1); k < ${L[1]}; k += spdN) {` +
    body +
    '} ' +
    A.map((a) => `${a} *= f32(spdN);`).join(' ') +
    s.slice(le + 1)
  );
}

const isMul = (b) =>
  b &&
  b.color?.srcFactor === 'zero' &&
  b.color?.dstFactor === 'src' &&
  (b.color.operation || 'add') === 'add' &&
  b.alpha?.srcFactor === 'zero' &&
  b.alpha?.dstFactor === 'one' &&
  (b.alpha.operation || 'add') === 'add';
function mulDirect(code) {
  if (!FS.test(code) || !/var src: texture_2d<f32>;/.test(code) || /\bdiscard\b/.test(code)) return null;
  return (
    code.replace(FS, 'fn spdGain($1: FSOut) -> vec4f {') +
    `
@fragment fn fs(i: FSOut) -> @location(0) vec4f { let d = textureLoad(src, vec2i(i.pos.xy), 0); return vec4f(d.rgb * spdGain(i).rgb, d.a); }`
  );
}
const isCopy = (code) =>
  /@fragment fn fs\(i: FSOut\) -> @location\(0\) vec4f \{ return textureLoad\(src, vec2i\(i\.pos\.xy\), 0\); \}/.test(
    code,
  );

const list = (t) => (Array.isArray(t) ? t : [t]);
const touches = (res, t) => {
  if (res) for (const k in res) if (res[k] === t || res[k] === t.v) return true;
  return false;
};
const CMDS = [
  'beginRenderPass',
  'beginComputePass',
  'copyTextureToTexture',
  'copyBufferToTexture',
  'copyTextureToBuffer',
  'copyBufferToBuffer',
  'clearBuffer',
  'resolveQuerySet',
  'writeTimestamp',
  'finish',
];

export function spdChain(pc, mk) {
  const r = pc.r,
    tune = r.opts?.tune || {};
  if (tune.spd_chain === 0) return mk;
  const spread = tune.spd_spread !== 0,
    join = tune.spd_join !== 0;
  const S = (pc.spdChain = { on: true, used: [], sums: {}, held: null, stage: null, det: null });
  const raw = (enc, ...a) => Object.getPrototypeOf(pc).pass.call(pc, enc.spdReal || enc, ...a);
  const swap = (name, code, orig, fmts, blend, undo) => {
    const n0 = pc.jobs.length;
    mk(name, code, fmts, blend);
    pc.jobs[n0] = pc.jobs[n0].catch(() => {
      undo?.();
      const n1 = pc.jobs.length;
      mk(name, orig, fmts, blend);
      return pc.jobs.splice(n1)[0];
    });
  };
  const extra = (name, code, fmts, blend) => {
    const n0 = pc.jobs.length;
    mk(name, code, fmts, blend);
    return (pc.jobs[n0] = pc.jobs[n0].catch(() => {}));
  };
  const info = {},
    adds = new Map();
  const build = (name, code, fmts, blend) => {
    info[name] = code;
    delete S.sums[name];
    try {
      if (!blend && single(fmts) && name !== 'meter0') {
        const X = splitSum(code);
        if (X) {
          if (!adds.has(X.add)) {
            const k = 'spdAdd' + adds.size;
            adds.set(X.add, { k, job: extra(k, X.add, HDR) });
          }
          const A = adds.get(X.add);
          X.k = A.k;
          S.sums[name] = cells(pc.d, X);
          const n0 = pc.jobs.length;
          swap(name, X.each, code, fmts, blend, () => {
            delete S.sums[name];
          });
          pc.jobs[n0] = pc.jobs[n0]
            .then(() => A.job)
            .then(() => {
              if (!pc.P[A.k].pipe && S.sums[name]) {
                delete S.sums[name];
                const n1 = pc.jobs.length;
                mk(name, code, fmts, blend);
                return pc.jobs.splice(n1)[0];
              }
            });
          S.used.push(name);
          return;
        }
      }
      const w = REWRITE[name] ? REWRITE[name](code, spread) : spread && /gather/i.test(name) ? oneSlice(code) : null;
      if (w) {
        swap(name, w, code, fmts, blend);
        S.used.push(name);
        return;
      }
      if (join && name === 'heirDetApply') {
        delete pc.P.spdDirect;
        if (isMul(blend)) {
          const d = mulDirect(code);
          if (d) {
            extra('spdDirect', d, fmts);
            S.used.push(name);
          }
        }
      }
    } catch (e) {
      console.warn('spd chain skipped ' + name + ': ' + e);
    }
    return mk(name, code, fmts, blend);
  };
  const draw = (enc, name, target, res, load) => {
    const X = S.sums[name];
    if (X) {
      raw(enc, name, X.at(target), res);
      return raw(enc, X.k, target, X.res);
    }
    return raw(enc, name, target, res, load);
  };
  const group = (O, res) => {
    const R = { P: (pc._ub ||= { buffer: pc.ub }), sm: r.linSamp, ...res };
    const L = O.names.map((n) => {
      const x = R[n];
      if (!x) throw new Error('spd chain missing ' + n);
      return x;
    });
    const key = L.map((x) => {
      if (!pc.ids.has(x)) pc.ids.set(x, pc.ids.size);
      return pc.ids.get(x);
    }).join();
    let bg = O.cache.get(key);
    if (!bg)
      O.cache.set(
        key,
        (bg = pc.d.createBindGroup({
          layout: O.bl,
          entries: L.map((x, binding) => ({ binding, resource: x.createView ? x.v || x.createView() : x })),
        })),
      );
    return bg;
  };
  const flush = () => {
    const H = S.held;
    if (!H) return;
    S.held = null;
    if (H.list.length === 1) return draw(H.enc, H.list[0][0], H.t, H.list[0][1], H.load);
    const p = H.enc.beginRenderPass({
      colorAttachments: [{ view: H.t.v, loadOp: H.load ? 'load' : 'clear', storeOp: 'store' }],
    });
    for (const [n, res] of H.list) {
      const O = pc.P[n];
      p.setPipeline(O.pipe);
      if (O.g) p.setBindGroup(0, r.frameBG);
      p.setBindGroup(O.g, group(O, res));
      p.draw(3);
    }
    p.end();
  };
  const undo = () => {
    const D = S.det;
    if (D) {
      S.det = null;
      raw(D.enc, 'heirDetCopy', D.lt, { src: D.copy });
    }
  };
  const settle = () => {
    flush();
    undo();
  };
  let G = null;
  const guard = (enc) => {
    if (G?.spdReal === enc) return G;
    const g = (G = { spdReal: enc, label: enc.label });
    for (const c of CMDS)
      if (typeof enc[c] === 'function')
        g[c] = (...a) => {
          settle();
          return enc[c](...a);
        };
    for (const c of ['pushDebugGroup', 'popDebugGroup', 'insertDebugMarker']) g[c] = (...a) => enc[c]?.(...a);
    return g;
  };
  const detLive = () => {
    const F = pc.heirDetail;
    return !!(
      F &&
      F.on &&
      !r.skip?.lens &&
      !r.env.debugView &&
      !pc.set.giDebug &&
      pc.lt &&
      pc.comb &&
      F.T?.copy &&
      F.key === pc.lt &&
      F.T.copy.format === pc.lt.format &&
      isCopy(info.heirDetCopy || '') &&
      pc.P.spdDirect?.pipe &&
      r.features.find((f) => f.after_lens)?.name === 'hrform-detail'
    );
  };
  pc.pass = function (enc, name, target, res, load) {
    const real = enc.spdReal || enc;
    if (S.det) {
      const D = S.det;
      if (real === D.enc && name === 'heirDetCopy' && target === D.copy && res?.src === D.lt && !D.skipped) {
        D.skipped = true;
        return;
      }
      if (real === D.enc && name === 'heirDetApply' && target === D.lt && res?.src === D.copy && D.skipped) {
        S.det = null;
        return raw(real, 'spdDirect', target, res);
      }
      if (
        real !== D.enc ||
        !D.skipped ||
        touches(res, D.lt) ||
        list(target).some((t) => t === D.lt || t === D.copy || t === D.lt.v || t === D.copy.v)
      )
        undo();
    } else if (
      join &&
      S.on &&
      S.stage === 'lens' &&
      enc.spdReal &&
      name === 'lens' &&
      target === pc.lt &&
      !load &&
      detLive()
    ) {
      S.det = { lt: pc.lt, copy: pc.heirDetail.T.copy, enc: real };
      return raw(real, name, S.det.copy, res, load);
    }
    if (!join || !S.on || S.stage !== 'gi' || !enc.spdReal) {
      flush();
      return draw(real, name, target, res, load);
    }
    const H = S.held;
    if (H) {
      if (target === H.t && load && real === H.enc && !touches(res, H.t) && !S.sums[name] && pc.P[name]?.pipe) {
        H.list.push([name, { ...res }]);
        return;
      }
      if (
        real !== H.enc ||
        touches(res, H.t) ||
        list(target).some((t) => t === H.t || t === H.t.v || H.list.some((h) => touches(h[1], t)))
      )
        flush();
    }
    if (
      !S.held &&
      !Array.isArray(target) &&
      target.width === r.w &&
      target.height === r.h &&
      target.v &&
      !S.sums[name] &&
      pc.P[name]?.pipe
    ) {
      S.held = { enc: real, t: target, load, list: [[name, { ...res }]] };
      return;
    }
    return draw(real, name, target, res, load);
  };
  S.run = (name, st, E, k) => {
    if (!join || !S.on || (name !== 'gi' && name !== 'lens')) {
      st.run(k);
      for (const x of r.features) x['after_' + name]?.(E(), r, pc);
      return;
    }
    const E2 = () => guard(E());
    S.stage = name;
    k.E = E2;
    try {
      st.run(k);
      if (name === 'lens') S.stage = null;
      for (const x of r.features) {
        const f = x['after_' + name];
        if (f) {
          f.call(x, E2(), r, pc);
          undo();
        }
      }
    } finally {
      S.stage = null;
      settle();
      G = null;
    }
  };
  return build;
}
