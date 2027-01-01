const OFF = 'speedMore';
const offAt = (ctx, k) =>
  [OFF, k].some(
    (n) =>
      n &&
      (ctx?.engine?.off?.has(n) ||
        String(ctx?.options?.off || '')
          .split(',')
          .includes(n)),
  );
const liveOff = (E, k) => {
  const o = E?.off;
  return !!o && o.size > 0 && (o.has(OFF) || o.has(k));
};
const clean = (s) => s.replace(/\/\/[^\n]*/g, '');
const msg = (e) => String(e?.message || e).slice(0, 160);
const DERIV = /\b(dpdx\w*|dpdy\w*|fwidth\w*|textureSample|textureSampleBias|textureSampleCompare)\s*\(/;
const isAdd = (t) =>
  !!t?.blend &&
  (t.writeMask ?? 15) === 15 &&
  ['color', 'alpha'].every(
    (k) =>
      t.blend[k]?.srcFactor === 'one' && t.blend[k]?.dstFactor === 'one' && (t.blend[k].operation || 'add') === 'add',
  );
const addOnly = (d) => {
  const T = d?.fragment?.targets ? [...d.fragment.targets] : [];
  return T.length > 0 && T.every(isAdd) && !d.depthStencil && !d.multisample;
};

function tap(obj, key, make) {
  const had = Object.prototype.hasOwnProperty.call(obj, key),
    prev = obj[key];
  const mine = make(prev);
  obj[key] = mine;
  return () => {
    if (obj[key] !== mine) return;
    if (had) obj[key] = prev;
    else delete obj[key];
  };
}
function close(s, i) {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === '{') d++;
    else if (s[k] === '}' && --d === 0) return k;
  }
  return -1;
}
function holdLoad(owner, job) {
  const prev = owner.busy?.then ? owner.busy : null;
  const done = Promise.all([job, prev])
    .catch(() => {})
    .then(() => {
      if (owner.busy === done) owner.busy = null;
    });
  owner.busy = done;
  return done;
}

const REG = (globalThis.__speedMoreReg ||= {
  pipes: new WeakMap(),
  byMod: new WeakMap(),
  code: new WeakMap(),
  comps: new WeakMap(),
  on: false,
  devs: new WeakSet(),
  folds: new WeakMap(),
});
const isObj = (o) => !!o && typeof o === 'object';
function keepDesc(d) {
  const src = d?.fragment?.module?.__src;
  if (typeof src !== 'string' || !d.layout || d.layout === 'auto') return false;
  return (addOnly(d) && src.includes('discard')) || (src.includes('seamBuf') && src.includes('SceneOut'));
}
function noteDesc(o, d) {
  if (!isObj(o) || REG.pipes.has(o)) return;
  REG.pipes.set(o, d);
  const m = d.vertex?.module;
  if (m) {
    let l = REG.byMod.get(m);
    if (!l) REG.byMod.set(m, (l = []));
    l.push(o);
  }
}
function watchOn(D) {
  return [
    tap(
      D,
      'createRenderPipelineAsync',
      (f) =>
        function (d, ...a) {
          const p = f.call(this, d, ...a);
          try {
            if (keepDesc(d) && p?.then)
              p.then(
                (o) => noteDesc(o, d),
                () => {},
              );
          } catch {}
          return p;
        },
    ),
    tap(
      D,
      'createRenderPipeline',
      (f) =>
        function (d, ...a) {
          const o = f.call(this, d, ...a);
          try {
            if (keepDesc(d)) noteDesc(o, d);
          } catch {}
          return o;
        },
    ),
    tap(
      D,
      'createShaderModule',
      (f) =>
        function (d, ...a) {
          const o = f.call(this, d, ...a);
          try {
            if (typeof d?.code === 'string' && d.code.length < 4000 && d.code.includes('seen')) REG.code.set(o, d.code);
          } catch {}
          return o;
        },
    ),
    tap(
      D,
      'createComputePipelineAsync',
      (f) =>
        function (d, ...a) {
          const p = f.call(this, d, ...a);
          try {
            if (REG.code.has(d?.compute?.module) && p?.then)
              p.then(
                (o) => {
                  if (isObj(o)) REG.comps.set(o, d);
                },
                () => {},
              );
          } catch {}
          return p;
        },
    ),
  ];
}
function watch() {
  const D = globalThis.GPUDevice?.prototype;
  if (!D || REG.on) return;
  REG.on = true;
  watchOn(D);
}

function watchDev(dev) {
  if (!dev || REG.devs.has(dev)) return;
  REG.devs.add(dev);
  if (Object.hasOwn(dev, 'createRenderPipelineAsync') || Object.hasOwn(dev, 'createComputePipelineAsync')) watchOn(dev);
}

const FOLDER = (() => {
  try {
    const m = decodeURIComponent(new URL(import.meta.url).pathname).match(/\/src\/modules\/(.+)\/[^/]*$/);
    return m ? m[1] : '';
  } catch {
    return '';
  }
})();
const seen = (globalThis.__speedMoreSeen ||= new WeakMap());
function status(E) {
  let t = seen.get(E);
  if (!t) seen.set(E, (t = new Map()));
  let r = t.get(FOLDER);
  if (!r) t.set(FOLDER, (r = { parts: {}, off: false }));
  globalThis.speedChecks = {
    ...globalThis.speedChecks,
    more: (engine, e) => {
      const T = seen.get(engine) || new Map(),
        k = e?.liquid;
      const r =
        T.get(k) ??
        [...T].find(([f]) => k && (f.endsWith('/' + k) || String(k).endsWith('/' + f)))?.[1] ??
        (k == null && T.size === 1 ? [...T.values()][0] : null);
      if (!r) return { active: false, note: 'not loaded' };
      if (r.off || engine.off?.has(OFF)) return { active: false, note: 'switched off' };
      const L = Object.entries(r.parts).map(([n, p]) => [n, typeof p === 'function' ? p() : p]);
      const on = L.filter(([, p]) => p.on);
      return {
        active: on.length > 0,
        note: (on.length ? on : L).map(([n, p]) => `${n}: ${p.note}`).join('; ') || 'nothing attached',
      };
    },
  };
  return r;
}

function depthFirst(body, arg) {
  const re =
    /let\s+(\w+)\s*=\s*textureLoad\(\s*sceneDepthCopy\s*,\s*vec2i\(\s*((\w+)\.\w+\.xy(?:\s*\*\s*[^;{}]*?)?)\s*\)\s*,\s*0\s*\)\s*;\s*if\s*\(\s*\1\s*>\s*0(?:\.0)?\s*\)\s*\{\s*(\w+)\s*\*=\s*([^;{}]+);\s*\}/;
  const m = re.exec(body);
  if (!m || m[3] !== arg) return body;
  const [, z, at2, , v, f] = m;
  const before = body.slice(0, m.index);
  const at = before.search(/let\s+\w+\s*=\s*textureSampleLevel\(/);
  if (at < 0) return body;
  const depth = (s) => (s.match(/\{/g) || []).length - (s.match(/\}/g) || []).length;
  if (depth(before) || depth(before.slice(0, at))) return body;
  const ids = (f + ' ' + at2).replace(/\b\d[\w.]*|\.\d\w*/g, ' ').match(/(?<![\w.])[A-Za-z_]\w*/g) || [];
  const ok = new Set([
    'saturate',
    'select',
    'clamp',
    'max',
    'min',
    'mix',
    'linearDepth',
    'smoothstep',
    'abs',
    z,
    arg,
    'frame',
  ]);
  if (!ids.every((i) => ok.has(i)) || new RegExp(`\\b${arg}\\s*=`).test(body)) return body;
  const mid = before.slice(at);
  return (
    before.slice(0, at) +
    `let ${z} = ${m[0].slice(m[0].indexOf('=') + 1, m[0].indexOf(';')).trim()}; let sm_f = select(1.0, ${f}, ${z} > 0.0); if (sm_f == 0.0) { discard; }\n` +
    mid +
    `${v} *= sm_f;` +
    body.slice(m.index + m[0].length)
  );
}

export function zeroExit(src, entry) {
  if (typeof src !== 'string' || src.includes('sm_body') || src.includes('sx_body')) return null;
  const code = clean(src);
  if (DERIV.test(code) || /read_write|textureStore/.test(code)) return null;
  const m = code.match(
    new RegExp(`@fragment\\s+fn\\s+${entry}\\s*\\(\\s*(\\w+)\\s*:\\s*(\\w+)\\s*\\)\\s*->\\s*([^{]+?)\\s*\\{`),
  );
  if (!m) return null;
  const open = m.index + m[0].length - 1,
    end = close(code, open);
  if (end < 0) return null;
  const body = code.slice(open + 1, end),
    rest = code.slice(0, m.index) + code.slice(end + 1);
  if (!/\bdiscard\s*;/.test(body) || /\bdiscard\b/.test(rest)) return null;
  const ret = m[3].trim(),
    type = ret.replace(/@location\(\s*\d+\s*\)/, '').trim();
  if (!/^\w+$/.test(type)) return null;
  if (/frag_depth|sample_mask/.test((code.match(new RegExp(`struct\\s+${type}\\s*\\{[^}]*\\}`)) || [''])[0]))
    return null;
  const b = depthFirst(body, m[1]).replace(/\bdiscard\s*;/g, 'return sm_none();');
  return (
    code.slice(0, m.index) +
    `fn sm_none() -> ${type} { var z: ${type}; return z; }\nfn sm_body(${m[1]}: ${m[2]}) -> ${type} {${b}}\n@fragment fn ${entry}(${m[1]}: ${m[2]}) -> ${ret} { return sm_body(${m[1]}); }` +
    code.slice(end + 1)
  );
}

const shared = (globalThis.__speedMoreShared ||= new WeakMap());
function seaParts(ctx) {
  const E = ctx.engine;
  if (shared.has(E)) {
    const X = shared.get(E);
    try {
      X.scan?.();
    } catch {}
    return X;
  }
  const X = {
    roller: { on: false, note: 'no joined sea effects' },
    mips: { on: false, note: 'no joined sea effects' },
  };
  shared.set(E, X);
  const sea = (E.modules || []).find((m) => m.fx && typeof m.fx === 'object' && m.fx.join);
  if (!sea) return X;
  const dev = ctx.device,
    fx = sea.fx,
    jobs = [];
  try {
    if (offAt(ctx, 'speedMoreRoller')) X.roller = { on: false, note: 'switched off' };
    else {
      const done = [],
        tried = new WeakSet(),
        owners = [];
      let asked = 0,
        open = 0;
      const tell = () => {
        X.roller = done.length
          ? { on: true, note: done.join(', ') }
          : { on: false, note: open ? 'compiling' : asked ? 'compile failed' : 'no splat shader recognised' };
      };
      for (const o of Object.values(fx)) {
        if (!o || typeof o !== 'object' || o === sea || o === fx.join || typeof o.draw !== 'function') continue;
        const swaps = new Map();
        const scan = () => {
          for (const k of Object.keys(o)) {
            const p = o[k];
            if (!isObj(p) || tried.has(p) || swaps.has(k)) continue;
            const d = REG.pipes.get(p) || sea.speedWrap?.descOf?.(p);
            if (!d) continue;
            tried.add(p);
            if (!addOnly(d) || !d.fragment.entryPoint) continue;
            const code = zeroExit(d.fragment.module.__src, d.fragment.entryPoint);
            if (!code) continue;
            const mod = dev.createShaderModule({ code, label: (d.label || 'splat') + 'More' });
            asked++;
            open++;
            const job = dev
              .createRenderPipelineAsync({
                ...d,
                label: (d.label || 'splat') + 'More',
                vertex: d.vertex.module === d.fragment.module ? { ...d.vertex, module: mod } : d.vertex,
                fragment: { ...d.fragment, module: mod },
              })
              .then(
                (q) => {
                  swaps.set(k, [p, q]);
                  tried.add(q);
                  done.push(d.label || k);
                },
                () => {},
              )
              .then(() => {
                open--;
                tell();
              });
            jobs.push(job);
            holdLoad(sea, job);
          }
          tell();
        };
        owners.push(scan);
        const draw = o.draw;
        let n = 0;
        o.draw = function (...a) {
          if (!swaps.size && !asked && n++ < 3) {
            try {
              scan();
            } catch {}
          }
          if (!swaps.size || liveOff(E, 'speedMoreRoller')) return draw.apply(this, a);
          for (const [k, [p, q]] of swaps) if (this[k] === p) this[k] = q;
          try {
            return draw.apply(this, a);
          } finally {
            for (const [k, [p, q]] of swaps) if (this[k] === q) this[k] = p;
          }
        };
      }
      X.scan = () => {
        if (!asked) for (const f of owners) f();
      };
      X.scan();
      Promise.resolve(sea.speedWrap?.ready)
        .then(() => X.scan())
        .catch(() => {});
    }
  } catch (e) {
    X.roller = { on: false, note: msg(e) };
  }
  try {
    if (offAt(ctx, 'speedMoreMips')) X.mips = { on: false, note: 'switched off' };
    else X.mips = onceMips(E, fx);
  } catch (e) {
    X.mips = { on: false, note: msg(e) };
  }
  X.ready = Promise.all(jobs);
  return X;
}

function onceMips(E, fx) {
  const G = E.mipGen,
    J = fx.join;
  const T = Object.values(fx).find(
    (o) => o && typeof o.step === 'function' && typeof o.after === 'function' && o.map instanceof GPUTexture,
  );
  if (!T && Object.values(fx).some((o) => o && o.guest)) return { on: false, note: 'already built once' };
  if (!G || typeof G.generate !== 'function' || !T || typeof J.step !== 'function')
    return { on: false, note: 'not recognised' };
  const src = Function.prototype.toString.call(T.step),
    js = Function.prototype.toString.call(J.step);
  const a = /mipGen\.generate\((\w+), this\.map, 1\);([\s\S]*?)this\.after\?\.\(\1\);/.exec(src);
  if (
    !a ||
    (a[2].match(/begin\w+Pass|copy\w+|this\.map\b|this\.view\b/g) || []).length > 1 ||
    /this\.(map|view)\b/.test(a[2])
  )
    return { on: false, note: 'order of passes not recognised' };
  if (!/mipGen\.generate\(\w+, \w+\.map, 1\)/.test(js) || /\b(tr|T)\.view\b/.test(js))
    return { on: false, note: 'join not recognised' };
  const step = T.step,
    after = T.after;
  let held = null;
  const flush = () => {
    if (held) {
      const h = held;
      held = null;
      G.generate(...h);
    }
  };
  T.after = function (enc, ...r) {
    if (!held) return after.call(this, enc, ...r);
    const undo = tap(
      G,
      'generate',
      (g) =>
        function (...q) {
          if (held && q[1] === held[1] && q[0] === held[0] && q[2] === held[2]) held = null;
          else flush();
          return g.apply(this, q);
        },
    );
    try {
      return after.call(this, enc, ...r);
    } finally {
      undo();
      flush();
    }
  };
  T.step = function (...a) {
    if (!(J.on > 0) || liveOff(E, 'speedMoreMips')) return step.apply(this, a);
    const undo = tap(
      G,
      'generate',
      (g) =>
        function (...q) {
          if (!held && q[1] === T.map && q[0] === a[0]) {
            held = q;
            return;
          }
          flush();
          return g.apply(this, q);
        },
    );
    const inner = T.after;
    T.after = function (...b) {
      undo();
      return inner.apply(this, b);
    };
    try {
      return step.apply(this, a);
    } finally {
      undo();
      T.after = inner;
      flush();
    }
  };
  return { on: true, note: 'foam mips built once' };
}

const COMP = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
const lit = (x) => {
  const s = String(Math.fround(x));
  return '(' + (/[.e]/.test(s) ? s : s + '.0') + ')';
};
const TOFF = 'fn tOff(bit: u32) -> bool { return (u32(view.clip.w) & bit) != 0u; }';

const GATES = [
  ['frame.flashPos.w > 0.0', 'flashPos', 3],
  ['frame.beamOrigin.w > 0.0', 'beamOrigin', 3],
];

export function viewLayout(src) {
  const m = src.match(/struct View\s*\{([^}]*)\}/);
  if (!m || !/var<uniform>\s+view\s*:\s*View\s*;/.test(src)) return null;
  const out = {};
  let at = 0;
  for (const f of m[1].replace(/\/\/[^\n]*/g, '').split(/,(?![^<]*>)/)) {
    if (!f.trim()) continue;
    const d = f.trim().match(/^(\w+)\s*:\s*(?:vec4f|vec4<f32>|array<\s*(?:vec4f|vec4<f32>)\s*,\s*(\d+)u?\s*>)$/);
    if (!d) break;
    out[d[1]] = { at, n: d[2] ? +d[2] : 0 };
    at += 4 * (d[2] ? +d[2] : 1);
  }
  return out.clip && out.rings ? out : null;
}

export function foldPlan(src, frameViews, size = 1e9) {
  const V = viewLayout(src);
  if (!V) return null;
  const slots = [],
    index = new Map();
  const slot = (key, kind, a, b) => {
    if (!index.has(key)) {
      index.set(key, slots.length);
      slots.push({ key, kind, a, b });
    }
    return index.get(key);
  };
  const re = /(?<![\w.])view\.(\w+)(?:\[(\d+)\])?\.([xyzwrgba])\b|(?<![\w.])frame\.(ev\d+)\.([xyzwrgba])\b/g;
  const map = new Map();
  src.replace(re, (m, name, k, c, ev, ec) => {
    if (name !== undefined) {
      const f = V[name];
      if (!f || !/^(t\d+|k)$/.test(name) || (k === undefined) !== (f.n === 0) || (k !== undefined && +k >= f.n))
        return m;
      const at = f.at + 4 * (+k || 0) + COMP[c];
      if (at < size) map.set(m, slot(m, 'u', at));
    } else if (frameViews?.[ev]?.length === 4) map.set(m, slot(m, 'f', ev, COMP[ec]));
    return m;
  });
  const gates = GATES.filter(([g, f]) => src.includes(g) && frameViews?.[f]).map(([g, f, c]) => [
    new RegExp('(?<=(?:\\(|&&|\\|\\|)\\s*)' + g.replace(/\./g, '\\.') + '(?=\\s*(?:\\)|&&|\\|\\|))', 'g'),
    slot(g, 'g', f, c),
  ]);
  const toff = src.includes(TOFF) ? slot('toff', 'u', V.clip.at + 3) : -1;
  if (!slots.length) return null;
  const read = (u, views, out = new Float32Array(slots.length)) => {
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      out[i] = s.kind === 'u' ? u[s.a] : s.kind === 'f' ? views[s.a][s.b] : views[s.a][s.b] > 0 ? 1 : 0;
    }
    return out;
  };
  const build = (vals, skip = new Set()) => {
    const ok = (i) => !skip.has(i) && Number.isFinite(vals[i]) && Math.abs(vals[i]) < 1e30;
    let code = src.replace(re, (m) => {
      const i = map.get(m);
      return i !== undefined && ok(i) ? lit(vals[i]) : m;
    });
    const used = [];
    for (const i of new Set(map.values())) if (ok(i)) used.push(i);
    for (const [g, i] of gates)
      if (ok(i) && vals[i] === 0) {
        code = code.replace(g, 'false');
        used.push(i);
      }
    if (toff >= 0 && ok(toff)) {
      const mask = vals[toff] >>> 0;
      code = code.replace(TOFF, () =>
        mask
          ? `fn tOff(bit: u32) -> bool { return (${mask}u & bit) != 0u; }`
          : 'fn tOff(bit: u32) -> bool { return false; }',
      );
      used.push(toff);
    }
    const idx = Int32Array.from(used),
      want = Float32Array.from(used, (i) => vals[i]);
    return {
      code,
      holds: (now) => {
        for (let j = 0; j < idx.length; j++) if (now[idx[j]] !== want[j]) return false;
        return true;
      },
      count: idx.length,
    };
  };
  return { slots, read, build };
}

function steady(S, n, base) {
  const m = S.meta,
    a = m?.film0,
    b = m?.film1;
  if (!(b > a) || typeof S.writeHeader !== 'function') return null;
  const save = { ...S },
    uf = S.uf.slice(),
    ref = base || uf;
  const vary = new Set();
  try {
    for (let i = 0; i <= 48; i++) {
      S.ft = a + ((b - a) * i) / 48;
      S.writeHeader(1);
      for (let k = 0; k < n; k++) if (S.uf[k] !== ref[k]) vary.add(k);
    }
    const E = S.ctx?.engine;
    if (E && typeof E.frameIndex === 'number') {
      const f = E.frameIndex;
      try {
        S.ft = base ? (a + b) / 2 : save.ft;
        E.frameIndex = f + 1;
        S.writeHeader(base ? 1 : save.on);
        for (let k = 0; k < n; k++) if (S.uf[k] !== ref[k]) vary.add(k);
      } finally {
        E.frameIndex = f;
      }
    }
  } catch {
    return null;
  } finally {
    S.uf.set(uf);
    for (const k in save) if (S[k] !== save[k]) S[k] = save[k];
  }
  return vary;
}
function foldHeader(src, uf, n, vary) {
  const used = new Set();
  const ok = (i) => !vary.has(i) && Number.isFinite(uf[i]) && Math.abs(uf[i]) < 1e30;
  const code = src.replace(/(?<![\w.])seamH\(\s*(\d+)\s*\)(?:\.([xyzwrgba]{1,4})\b)?/g, (all, k, sw) => {
    k = +k;
    if ((k + 1) * 4 > n) return all;
    const cs = [...(sw || 'xyzw')].map((c) => COMP[c]);
    if (!cs.some((c) => ok(k * 4 + c))) return all;
    const v = cs.map((c) => {
      const i = k * 4 + c;
      if (!ok(i)) return `seamH(${k}).${'xyzw'[c]}`;
      used.add(i);
      return lit(uf[i]);
    });
    return v.length === 1 ? v[0] : `vec${v.length}f(${v.join(', ')})`;
  });
  const idx = [...used],
    want = idx.map((i) => uf[i]);
  return {
    code,
    count: idx.length,
    idx,
    want,
    holds: (u) => {
      for (let j = 0; j < idx.length; j++) if (u[idx[j]] !== want[j]) return false;
      return true;
    },
  };
}

function seamFold(S, ctx, head, st) {
  const E = ctx.engine,
    dev = ctx.device,
    sea = S.sea;
  const d0 = S.pipe && REG.pipes.get(S.pipe);
  if (!d0 || d0.vertex.module !== d0.fragment.module) return { on: false, note: 'seam pipelines not recognised' };
  if (!(S.uf instanceof Float32Array) || !head || typeof sea?.drawWater !== 'function' || !S.origDraw)
    return { on: false, note: 'seam not recognised' };
  if (S.fast?.applied?.some?.((a) => /fold/.test(a)) || S.speedSeam?.fold)
    return { on: false, note: 'the seam has its own folded copies' };
  const mod = d0.vertex.module,
    src = clean(mod.__src);
  if (!/fn seamH\(i: i32\) -> vec4f \{ return seamBuf\[i\]; \}/.test(src))
    return { on: false, note: 'seam header not recognised' };
  const keys = Object.keys(S).filter((k) => isObj(S[k]) && REG.pipes.get(S[k])?.vertex.module === mod);
  const mine = [...(REG.byMod?.get(mod) || [])].filter((p) => REG.pipes.get(p).fragment.module === mod);
  if (!mine.length) return { on: false, note: 'seam pipelines not recognised' };
  const n = head * 4;
  const views = E.frame?.views;
  const plan = views && sea.u?.length >= 72 ? foldPlan(src, views, sea.u.length) : null;
  const now = new Float32Array(plan ? plan.slots.length : 0);
  const vars = [];
  let pending = false,
    built = 0,
    hits = 0,
    frames = 0,
    failed = '',
    cur = null,
    ms = 0,
    waits = 0;
  const L = E.speedLoadFold || null;
  if (L?.skip || L?.drop?.includes(FOLDER)) return { on: false, note: 'left out to shorten loading' };
  let missed = 0,
    drawn = 0,
    early = false;
  const rec = globalThis.__slRecord
    ? ((globalThis.__slFolds ||= {})[FOLDER] = { missed: 0, drawn: 0, vary: [], free: [] })
    : null;
  const sig = () => {
    let x = 2166136261;
    for (let i = 0; i < src.length; i++) x = Math.imul(x ^ src.charCodeAt(i), 16777619);
    return (x >>> 0).toString(36) + ':' + src.length + ':' + now.length + ':' + mine.length;
  };
  const O =
    L?.only?.(mod, FOLDER, sig, {
      coming: () => pending || (!built && !failed),
      covers: () => !missed && (drawn > 0 || early) && vars.some((v) => v.map),
      missed: () => {
        missed++;
      },
    }) || null;
  const holds = (v) => v.holds(S.uf) && (!v.sea || v.sea(now));
  const pick = () => {
    if (plan) plan.read(sea.u, views, now);
    if (cur && holds(cur)) return cur;
    cur = vars.find((v) => v.map && holds(v)) || null;
    return cur;
  };
  const compile = (ref, vary, vals, skipS, mode) => {
    const h = foldHeader(src, ref, n, vary);
    const b = plan ? foldPlan(h.code, views, sea.u.length).build(vals.slice(), skipS) : null;
    if (!h.count && !b?.count) {
      built = 9;
      return;
    }
    if (rec && !rec.fold)
      rec.fold = {
        sig: sig(),
        ref: Array.from(ref.slice(0, n)),
        vary: [...vary],
        vals: Array.from(vals),
        skip: [...skipS],
        mode,
      };
    const v = {
      idx: h.idx,
      want: h.want,
      vals: vals.slice(),
      holds: h.holds,
      sea: b?.holds,
      map: null,
      count: h.count + (b?.count || 0),
    };
    vars.push(v);
    pending = true;
    const module = dev.createShaderModule({ code: b ? b.code : h.code, label: 'seamSurfaceMore' });
    const skip = new Set(S.ringPipe && mode === 3 && !O && !rec ? [S.pipe] : []);
    const t0 = performance.now();
    const list = mine.filter((p) => !skip.has(p));
    const job = Promise.all(
      list.map((p) => {
        const d = REG.pipes.get(p);
        return dev
          .createRenderPipelineAsync({
            ...d,
            label: (d.label || 'seam') + 'More',
            vertex: { ...d.vertex, module },
            fragment: { ...d.fragment, module },
          })
          .then((q) => [p, q]);
      }),
    )
      .then(
        (R) => {
          v.map = new Map(R);
        },
        (e) => {
          failed = msg(e);
          v.bad = true;
        },
      )
      .then(() => {
        pending = false;
        ms += performance.now() - t0;
      });
    L?.started?.();
    holdLoad(S, job);
    if (O)
      holdLoad(
        S,
        job.then(() => (v.bad ? O.need() : null)),
      );
  };
  const start = (ahead) => {
    built++;
    let base = null,
      mode = S.curMode;
    if (ahead) {
      const save = { ...S },
        uf = S.uf.slice();
      try {
        S.ft = (S.meta.film0 + S.meta.film1) / 2;
        S.writeHeader(1);
        base = S.uf.slice(0, n);
        mode = S.curMode;
      } finally {
        S.uf.set(uf);
        for (const k in save) if (S[k] !== save[k]) S[k] = save[k];
      }
      if (S.fader && mode !== 3) {
        built--;
        return;
      }
      if (plan) plan.read(sea.u, views, now);
    }
    const vary = steady(S, n, base);
    if (!vary) {
      failed = 'header could not be sampled';
      built = 9;
      return;
    }
    const skipS = new Set(),
      ref = base || S.uf;
    for (const v of vars) {
      v.idx.forEach((i, j) => {
        if (ref[i] !== v.want[j]) vary.add(i);
      });
      for (let i = 0; i < now.length; i++) if (v.vals[i] !== now[i]) skipS.add(i);
    }
    compile(ref, vary, now, skipS, mode);
  };
  const X = { map: null, S };
  const miss = () => {
    missed++;
    if (rec) {
      rec.missed++;
      const v = vars[0];
      if (v) {
        v.idx.forEach((i, j) => {
          if (S.uf[i] !== v.want[j] && !rec.vary.includes(i)) rec.vary.push(i);
        });
        for (let i = 0; i < now.length; i++) if (v.vals[i] !== now[i] && !rec.free.includes(i)) rec.free.push(i);
      }
    }
    if (O && !O.job && !(E.stats?.loadMs > 0)) holdLoad(S, O.need());
  };
  const R0 = O?.fold;
  if (R0 && R0.ref?.length === n && R0.vals?.length === now.length) {
    try {
      built++;
      early = true;
      compile(Float32Array.from(R0.ref), new Set(R0.vary), Float32Array.from(R0.vals), new Set(R0.skip), R0.mode);
    } catch (e) {
      failed = msg(e);
      built = 9;
    }
  }
  X.update = () => {
    X.map = null;
    if (L && !L.kicked && !(E.stats?.loadMs > 0) && E.evo?.version > 1) {
      L.kicked = true;
      queueMicrotask(() => {
        for (const o of all) if (!(o.S?.on > 0)) o.ahead();
      });
    }
    if (!(S.on > 0)) return;
    if (liveOff(E, 'speedMoreSeam') || sea.speedWrap?.handles?.seam?.seams?.some((q) => q.m === S && q.F)) {
      if (O) miss();
      return;
    }
    frames++;
    const v = pick();
    if (v) {
      hits++;
      X.map = v.map;
      drawn++;
      if (rec) rec.drawn++;
      return;
    }
    const pre = early && !(E.stats?.loadMs > 0) && E.evo && E.evo.version <= 1;
    if ((O || rec) && !pre && !pending && (vars.length || built >= 2)) {
      miss();
      if (O || rec) return;
    }
    if (pending || built >= 2 || vars.some((q) => !q.map && holds(q))) return;
    const loading = !(E.stats?.loadMs > 0) && (E.evo && 'version' in E.evo ? E.evo.version > 1 : true);
    if (
      loading &&
      S.on >= 0.999 &&
      (S.hooked || !S.fader) &&
      (!S.fader || S.curMode === 3 || S.curMode === undefined || ++waits > 6)
    ) {
      try {
        start(false);
      } catch (e) {
        failed = msg(e);
        built = 9;
      }
      if (L)
        queueMicrotask(() => {
          for (const o of all) if (o !== X) o.ahead();
        });
      else for (const o of all) if (o !== X) o.ahead();
    }
  };
  X.ahead = () => {
    if (built || pending || liveOff(E, 'speedMoreSeam') || !S.pipe || S.ready === false || S.enabled === false) return;
    try {
      const was = S.hooked,
        had = Object.hasOwn(S, 'hooked');
      if (S.fader && !was) {
        const m = typeof S.findSurface === 'function' ? S.findSurface() : null;
        if (!m?.drawVolume || m.drawWater) return;
        S.hooked = m;
      }
      const K = (sea.fx?.join?.strikes || []).find?.(
        (q) => q?.src?.owner && q.src.owner === S.cfg && q.src.ownerSet && q.saved && !q.owned,
      );
      const set = K && !(sea.look?.jOwner <= 0) ? Object.keys(K.saved) : [];
      const sf = S.hooked,
        parked =
          !!L &&
          S.cfg?.handoff === 'none' &&
          sf?.handoff === 'none' &&
          !!sf.look?.on &&
          typeof S.surface === 'function' &&
          !!S.surface();
      try {
        for (const k of set) S.cfg[k] = K.src.ownerSet[k];
        if (parked) S.cfg.handoff = 'auto';
        start(true);
      } finally {
        if (parked) S.cfg.handoff = 'none';
        for (const k of set) S.cfg[k] = K.saved[k];
        if (had) S.hooked = was;
        else delete S.hooked;
      }
    } catch (e) {
      failed = msg(e);
    }
  };
  let all = REG.folds.get(E);
  if (!all) REG.folds.set(E, (all = []));
  all.push(X);
  const inner = sea.drawWater;
  const outer = function (p, fr, ...r) {
    const M = X.map;
    if (!M || !(S.on > 0) || fr !== E.currentFrame) return inner.call(this, p, fr, ...r);
    const back = [];
    for (const k of keys) {
      const q = M.get(S[k]);
      if (q) {
        back.push(k, S[k]);
        S[k] = q;
      }
    }
    try {
      return inner.call(this, p, fr, ...r);
    } finally {
      for (let i = 0; i < back.length; i += 2) S[back[i]] = back[i + 1];
    }
  };
  Object.assign(outer, inner);
  sea.drawWater = outer;
  st.parts.seam = () => {
    const c = vars.filter((v) => v.map);
    return c.length
      ? { on: true, note: `${c[0].count} settings folded` }
      : { on: false, note: failed || (pending ? 'compiling' : 'no folded copy built') };
  };
  S.speedMore = {
    get stats() {
      return { built, hits, frames, failed, ms: Math.round(ms) };
    },
  };
  return X;
}

function wideProbe(dev, d) {
  return null;
}

const xy = (o) =>
  !o
    ? [0, 0, 0]
    : Array.isArray(o) || ArrayBuffer.isView(o)
      ? [o[0] || 0, o[1] || 0, o[2] || 0]
      : [o.x || 0, o.y || 0, o.z || 0];
const wh = (s) =>
  Array.isArray(s) || ArrayBuffer.isView(s)
    ? [s[0], s[1] ?? 1, s[2] ?? 1]
    : [s.width, s.height ?? 1, s.depthOrArrayLayers ?? 1];

function wrapFade(S, ctx, fold, st, fadeOn) {
  const F = S.fader,
    E = ctx.engine,
    dev = ctx.device;
  if (!F || typeof F.run !== 'function') return;
  const run = F.run;
  let probe = null,
    probeOf = null,
    asked = false;
  if (fadeOn) st.parts.fade = { on: true, note: 'repeated scene copies left out' };
  F.run = function (draw, enc, ...rest) {
    const M = fold?.map || null,
      fade = fadeOn && !liveOff(E, 'speedMoreFade');
    if ((!M && !fade) || !enc) return run.call(this, draw, enc, ...rest);
    const done = [];
    let inside = false;
    const undo = [
      tap(
        enc,
        'beginRenderPass',
        (f) =>
          function (d, ...a) {
            done.length = 0;
            const p = f.call(this, d, ...a);
            if (M && !inside) {
              const sp = p.setPipeline;
              p.setPipeline = function (q) {
                return sp.call(this, M.get(q) || q);
              };
            }
            return p;
          },
      ),
    ];
    if (fade)
      undo.push(
        tap(
          enc,
          'copyTextureToTexture',
          (f) =>
            function (s, t, size, ...a) {
              try {
                if (!a.length && s?.texture && t?.texture && !s.mipLevel && !t.mipLevel && !s.aspect && !t.aspect) {
                  const o = xy(s.origin),
                    q = xy(t.origin),
                    w = wh(size);
                  if (o[0] === q[0] && o[1] === q[1] && !o[2] && !q[2] && w[2] === 1) {
                    for (const c of done)
                      if (
                        c.s === s.texture &&
                        c.t === t.texture &&
                        c.x0 <= o[0] &&
                        c.y0 <= o[1] &&
                        c.x1 >= o[0] + w[0] &&
                        c.y1 >= o[1] + w[1]
                      )
                        return;
                    for (let i = done.length - 1; i >= 0; i--)
                      if (done[i].t === t.texture || done[i].s === t.texture || done[i].t === s.texture)
                        done.splice(i, 1);
                    done.push({ s: s.texture, t: t.texture, x0: o[0], y0: o[1], x1: o[0] + w[0], y1: o[1] + w[1] });
                  } else done.length = 0;
                } else done.length = 0;
              } catch {
                done.length = 0;
              }
              return f.call(this, s, t, size, ...a);
            },
        ),
        tap(
          enc,
          'copyBufferToTexture',
          (f) =>
            function (...a) {
              done.length = 0;
              return f.apply(this, a);
            },
        ),
        tap(
          enc,
          'beginComputePass',
          (f) =>
            function (d, ...a) {
              if (inside || d?.label !== 'seamProbe') {
                done.length = 0;
                return f.call(this, d, ...a);
              }
              const p = f.call(this, d, ...a);
              const sp = p.setPipeline,
                dw = p.dispatchWorkgroups;
              let on = false;
              p.setPipeline = function (q) {
                if (!asked) {
                  asked = true;
                  probeOf = q;
                  const c = REG.comps.get(q);
                  try {
                    const j = c && wideProbe(dev, c);
                    if (j)
                      holdLoad(
                        S,
                        j.then(
                          (L) => {
                            probe = L;
                            st.parts.fade = { on: true, note: 'wide probe, repeated scene copies left out' };
                          },
                          () => {},
                        ),
                      );
                  } catch {}
                }
                on = !!probe && q === probeOf;
                return sp.call(this, on ? probe[0] : q);
              };
              p.dispatchWorkgroups = function (...n) {
                if (!on) return dw.apply(this, n);
                dw.call(this, 1);
                sp.call(this, probe[1]);
                dw.call(this, 6, 6);
                sp.call(this, probe[2]);
                dw.call(this, 1);
              };
              return p;
            },
        ),
      );
    const end = () => {
      while (undo.length) undo.pop()();
    };
    try {
      return run.call(
        this,
        (...x) => {
          inside = true;
          try {
            return draw(...x);
          } finally {
            inside = false;
          }
        },
        enc,
        ...rest,
      );
    } finally {
      end();
    }
  };
}

function attachSea(ctx, owner, st) {
  const X = seaParts(ctx);
  st.scan = () => {
    try {
      X.scan?.();
    } catch {}
  };
  st.parts.roller = () => X.roller;
  st.parts.mips = () => X.mips;
  if (X.ready) holdLoad(owner, X.ready);
}

export function install(Cls, spec) {
  const P = Cls?.prototype;
  if (!P || typeof P.init !== 'function' || Object.hasOwn(P, '__speedMore')) return;
  Object.defineProperty(P, '__speedMore', { value: true });
  watch();
  const init = P.init;
  let fold = null;
  P.init = async function (ctx, ...r) {
    try {
      if (!offAt(ctx)) watchDev(ctx?.device);
    } catch {}
    const out = await init.call(this, ctx, ...r);
    const E = ctx?.engine;
    if (!E) return out;
    const st = status(E);
    if (offAt(ctx)) {
      st.off = true;
      return out;
    }
    try {
      attachSea(ctx, this, st);
      if (spec.part === 'seam' && this.ready !== false) {
        let f = null;
        if (offAt(ctx, 'speedMoreSeam')) st.parts.seam = { on: false, note: 'switched off' };
        else if (spec.head) {
          f = seamFold(this, ctx, spec.head, st);
          if (!f.update) {
            st.parts.seam = f;
            f = null;
          }
        }
        this.__moreFold = f;
        this.__moreScan = { scan: st.scan };
        wrapFade(this, ctx, f, st, !offAt(ctx, 'speedMoreFade'));
      }
    } catch (e) {
      st.parts.setup = { on: false, note: msg(e) };
      console.warn('[speedMore] skipped:', msg(e));
    }
    return out;
  };
  if (spec.part === 'seam' && typeof P.prepare === 'function') {
    const prep = P.prepare;
    const w = function (...a) {
      const out = prep.apply(this, a);
      if (this.__moreScan && (this.__moreScan.n = (this.__moreScan.n || 0) + 1) < 4) this.__moreScan.scan?.();
      fold = this.__moreFold;
      if (fold) {
        try {
          fold.update();
        } catch (e) {
          fold.map = null;
          this.__moreFold = null;
        }
      }
      return out;
    };
    Object.assign(w, prep);
    P.prepare = w;
  }
}
