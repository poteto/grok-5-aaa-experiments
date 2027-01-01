import { LEAFMM, bake, heights, prepare } from './bake.js';

const f = (x) => (+x).toFixed(5);

const K = {
  mid: 1.0,
  leaf: 0.9,
  leafBump: 0.8,
  leafCav: 0.5,
  leafThru: 0.3,
  gainL: 1.02,
  chilli: 1.1,
  chilliBump: 0.75,
  gainC: 1.0,
  cane: 1.0,
  caneBump: 0.4,
  caneCav: 0.3,
  gainW: 1.02,
  other: 0.8,
  otherBump: 0.5,
  gainO: 1.0,
  otherLift: 0.8,
  otherMM: 18,
  egg: 1.0,
  vary: 0.08,
};
const KIND = { stalk: 2, cane: 4, steel: 5, meat: 10, greens: 11, noodle: 12, cured: 15, bulb: 16 };
const MARK = '\n// fine produce\n';
const EGG = 5,
  CHILLI = 7,
  CANE = 4;

const OTHER = {
  1: ['cured', 34, 26, 0.8, 0.6],
  8: ['stalk', 12, 40, 0.4, 0.2],
  12: ['steel', 89, 46, 0.6, 0.3],
  13: ['cane', 86, 83, 0.8, 0.6, 1],
  14: ['cured', 198, 209, 0.8, 0.7],
  16: ['steel', 148, 145, 0.7, 0.3],
  17: ['greens', 320, 330, 0.8, 0.5],
  18: ['stalk', 23, 100, 0.8, 0.5],
  20: ['bulb', 49, 181, 0.7, 0.6],
  21: ['bulb', 58, 187, 0.7, 0.6],
  22: ['bulb', 133, 236, 0.7, 0.6],
  25: ['cured', 195, 176, 0.6, 0.8],
  28: ['steel', 78, 78, 0.6, 0.3],
  29: ['cane', 140, 140, 0.8, 0.6],
  30: ['cane', 137, 97, 1.0, 1.0],
  31: ['bulb', 80, 56, 0.7, 1.2],
  32: ['cured', 37, 37, 0.6, 0.6],
  33: ['bulb', 70, 195, 1.2, 0.8],
  34: ['stalk', 15, 36, 0.8, 0.5],
  38: ['steel', 70, 71, 0.6, 0.3],
  40: ['meat', 141, 67, 0.9, 0.8],
  42: ['bulb', 26, 125, 0.8, 0.8],
  45: ['cured', 54, 38, 1.0, 0.8],
  46: ['cured', 27, 27, 0.6, 0.5],
  47: ['cured', 82, 82, 0.5, 1.4],
  48: ['cane', 8, 82, 0.8, 0.6, 1],
  49: ['cured', 46, 68, 0.8, 0.7],
  50: ['steel', 253, 204, 0.8, 0.3],
  54: ['noodle', 31, 100, 0.8, 0.6],
  55: ['cured', 123, 41, 0.9, 0.9],
  56: ['steel', 101, 120, 0.7, 0.3],
  57: ['cured', 74, 174, 0.8, 1.0, 1],
};
const TAB = (n) => new RegExp(`const ${n}: array<vec4f, (\\d+)> = array<vec4f, \\d+>\\((.*?)\\);`);
const cells = (code, n) => {
  const m = TAB(n).exec(code);
  return m ? [...m[2].matchAll(/vec4f\(([^)]*)\)/g)].map((x) => x[1]) : null;
};
const nums = (c) => {
  const v = c.split(',').map(Number);
  return v.length === 1 ? [v[0], v[0], v[0], v[0]] : v;
};
const table = (code, n) => {
  const c = cells(code, n);
  return c && c.map(nums);
};
const cell = (v) => v.map(f).join(',');

let inUse = null;
export function layout(code, k = inUse || K) {
  k = { ...K, ...k };
  const mid = Math.max(0.001, +k.mid || 0);
  const pp = table(code, 'pp_T');
  if (!pp || pp.length < 580) return null;
  const nrec = pp.length / 10;
  let nl = 0;
  const lay = (i) => Math.round(pp[i * 10][3]),
    fl = (i) => pp[i * 10 + 5][3] | 0;
  for (let i = 0; i < nrec; i++) nl = Math.max(nl, pp[i * 10][3] + (fl(i) & 2 ? 4 : 1));
  nl = Math.round(nl);
  const T = table(code, 'lp_T'),
    T3 = table(code, 'lp_T3'),
    T4 = table(code, 'lp_T4');
  if (T && (!T3 || !T4 || T.length !== nrec)) return null;
  let nd = nl * 2;
  if (T)
    for (let i = 0; i < nrec; i++) {
      if (T[i][0] < 0) continue;
      const l = lay(i),
        q = (T[i][2] | 0) & 64 ? 4 : 1;
      nd = Math.max(nd, l + Math.round(T[i][0]) + q);
      if ((T[i][2] | 0) & 4) nd = Math.max(nd, l + Math.round(T3[i][1]) + q);
      if ((T[i][2] | 0) & 32) nd = Math.max(nd, l + Math.round(T4[i][3]) + q);
    }
  const g3 = (g, c = 0) => [g, g, g, c];
  const own = (i) => ({ col: lay(i), rel: lay(i) * 2, mat: lay(i) * 2 + 1, clamp: !(fl(i) & 1) });
  const dense = (i) => !!T && T[i][0] >= 0;
  const plain = (i) => !dense(i) && lay(i) >= 0 && !(fl(i) & 2);
  const jobs = [],
    moves = [];
  let grow = 0;
  const sole = (i) => {
    for (let j = 0; j < nrec; j++)
      if (j !== i && lay(j) <= lay(i) && lay(i) < lay(j) + (fl(j) & 2 ? 4 : 1)) return false;
    return true;
  };
  const move = (id, job, rect, quad, reuse) => {
    const at = reuse && !quad && sole(id) ? lay(id) : undefined;
    const m = { id, rec: nrec + moves.length, layer: at ?? nl + grow, quad: !!quad, tile: !!(fl(id) & 1), rect };
    moves.push(m);
    jobs.push({ ...own(id), ...job, id, to: { col: grow, at, quad: m.quad, tile: m.tile, rect } });
    if (at === undefined) grow += quad ? 4 : 1;
    return m;
  };
  if (k.leaf > 0)
    for (const id of [0, 2]) {
      const L = { kind: 9, mode: 1, mm: LEAFMM, g: g3(k.gainL, 0.3), thru: k.leafThru, mid, rough: 0 };
      const t = T ? T[id][2] | 0 : 0;
      if (dense(id)) {
        if (!(t & 4) || !(t & 32) || (t & 64 && !(t & 128))) continue;
        const l = lay(id);
        for (let q = 0; q < (t & 64 ? 4 : 1); q++)
          jobs.push({
            ...L,
            id: q ? undefined : id,
            seed: id * 4 + q,
            lod: true,
            quad: !!(t & 64),
            col: l + q + Math.round(T3[id][1]),
            rel: l + q + Math.round(T[id][0]),
            mat: l + q + Math.round(T4[id][3]),
            k: [k.leaf, k.leafBump, 1.0, k.leafCav],
          });
      } else if (plain(id)) jobs.push({ ...L, ...own(id), id, seed: id * 4, k: [k.leaf, k.leafBump * 0.6, 1, 0.4] });
    }
  const R = {};
  if (k.egg > 0 && plain(EGG) && fl(EGG) & 1) {
    R.egg = true;
    jobs.push({ ...own(EGG), kind: 0, seed: 0, mode: 5, mm: [130, 264], k: [k.egg, 0, 1, 0], g: g3(1), id: EGG });
  }
  if (k.chilli > 0 && plain(CHILLI)) {
    const C = {
      kind: 3,
      seed: 1,
      mode: 2,
      mm: [176, 100],
      k: [k.chilli, k.chilliBump, 1.0, 0],
      g: g3(k.gainC, 0),
      mid,
      rough: 0.4,
    };
    R.chilli = [0, 1, 2, 3].map((p) => move(CHILLI, C, [p * 0.25, 0, 0.25, 1], false, p === 3));
  }
  if (k.cane > 0 && plain(CANE) && fl(CANE) & 1) {
    R.cane = move(
      CANE,
      { kind: 8, seed: 3, mode: 3, mm: [170, 110], k: [k.cane, k.caneBump, 1, k.caneCav], g: g3(k.gainW, 0.3), mid },
      [0, 0, 1, 0.6],
      false,
    );
    jobs.push({
      ...own(CANE),
      id: CANE,
      kind: 4,
      seed: 3,
      mode: 6,
      mm: [120, 350],
      k: [k.cane, k.caneBump, 1, k.caneCav],
      g: g3(k.gainW, 0.3),
      mid,
    });
  }
  if (k.other > 0)
    for (const id in OTHER) {
      const [n, su, sv, s, lift, turn] = OTHER[id],
        four = !dense(+id) && lay(+id) >= 0 && !!(fl(+id) & 2);
      if (!plain(+id) && !four) continue;
      const scale = Math.min(64, Math.max(6, (k.otherMM / Math.sqrt(su * sv)) * 512));
      const long = n === 'bulb' || n === 'stalk' || n === 'noodle' || n === 'meat',
        across = n === 'cane' || n === 'steel';
      let axis = long ? [1, 0.35] : across ? [0.35, 1] : [1, 1];
      if (turn) axis = [axis[1], axis[0]];
      jobs.push({
        ...own(+id),
        id: +id,
        four,
        kind: KIND[n],
        seed: +id & 15,
        mode: 4,
        mm: [su, sv],
        turn,
        k: [s * k.other, s * k.other * k.otherBump, 1, 0.4],
        g: g3(k.gainO, 0.3),
        mid,
        lift: lift * k.otherLift,
        scale,
        axis,
        pale: n === 'meat' || +id === 14 ? 1 : 0,
      });
    }
  return { nl, nd, nrec, jobs, moves, grow, R, lod: !!T };
}

const VA = 'r.mi = vec4f(f32(cw >> 24u), bitcast<f32>(VB[o + 9u]), q.z, bitcast<f32>(VB[o + 13u]));';

const VS = ['@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {', 'fn vsBase(i: u32) -> VO {'];

function vertex(k, Y) {
  const to = (m) =>
    `{ r.uv = (r.uv - vec2f(${f(m.rect[0])}, ${f(m.rect[1])})) / vec2f(${f(m.rect[2])}, ${f(m.rect[3])}); r.mi.y = ${m.rec}.0; }`;
  const hash = (
    x,
  ) => `var h = ${x}; h = h * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; h = (h >> 22u) ^ h;
      let e = vec3f(f32(h & 255u), f32((h >> 8u) & 255u), f32((h >> 16u) & 255u)) / 127.5 - 1.0;`;
  let s = `\n  if (r.mi.x == 66.0) {\n`;
  if (Y.R.egg) {
    s += `    if (r.mi.y == ${EGG}.0) {
      ${hash('u32(q.z * 255.0 + 0.5) * 13u + 18u')}
      let t = fract(r.uv.y * 4.0);
      //
      let tn = (e.x + (t - 0.5) * 1.6 * e.y + 0.5 * cos(r.uv.x * 6.28319 + e.z * 3.14159) * sin(t * 3.14159)) * ${f(k.vary)};
      r.c *= vec3f(1.0 + tn * 0.85, 1.0 + tn, 1.0 + tn * 1.15);
    }\n`;
  }
  if (Y.R.chilli)
    s += `    if (r.mi.y == ${CHILLI}.0) { let p = clamp(floor(r.uv.x * 4.0), 0.0, 3.0); r.uv.x = r.uv.x * 4.0 - p; r.mi.y = ${Y.R.chilli[0].rec}.0 + p; }\n`;
  if (Y.R.cane) s += `    if (r.mi.y == ${CANE}.0 && r.uv.y < 0.6) ${to(Y.R.cane)}\n`;
  return s + '  }';
}

export function splice(code, k = K) {
  if (!code.includes(MARK) || code.includes('// fine produce on')) return code;
  if (!VS.some((a) => code.includes(a))) return code;
  for (const a of [VA, 'r.uv = vec2f(bitcast<f32>(VB[o + 4u]), bitcast<f32>(VB[o + 5u]));', 'r.c = c * c;'])
    if (!code.includes(a)) return code;
  const kk = { ...K, ...k },
    Y = layout(code, kk);
  if (!Y) return code;
  const last = `${Y.nrec - 1}u`,
    next = `${Y.nrec + Y.moves.length - 1}u`;
  const lim = `min(u32(i.aux + 0.5), ${last})`;
  if (!code.includes(lim)) return code;
  const put = (c, n, L) =>
    c.replace(
      TAB(n),
      () =>
        `const ${n}: array<vec4f, ${L.length}> = array<vec4f, ${L.length}>(${L.map((x) => `vec4f(${x})`).join(',')});`,
    );
  const pp = cells(code, 'pp_T');
  for (const m of Y.moves) {
    const r = pp.slice(m.id * 10, m.id * 10 + 10),
      a = nums(r[0]),
      b = nums(r[5]);
    a[3] = m.layer;
    b[3] = b[3] | 0 | (m.quad ? 2 : 0);
    r[0] = cell(a);
    r[5] = cell(b);
    pp.push(...r);
  }
  let c = put(code, 'pp_T', pp).split(lim).join(`min(u32(i.aux + 0.5), ${next})`);
  if (Y.lod) {
    const T = table(code, 'lp_T'),
      up = Y.grow * 2;
    for (const n of ['lp_T', 'lp_T2', 'lp_T3', 'lp_T4', 'lp_T5', 'lp_T6', 'lp_T7', 'lp_T8']) {
      const L = cells(code, n);
      if (!L || L.length !== Y.nrec) return code;
      for (let i = 0; i < Y.nrec; i++) {
        if (T[i][0] < 0) continue;
        const t = T[i][2] | 0,
          v = nums(L[i]);
        if (n === 'lp_T') v[0] += up;
        else if (n === 'lp_T3') {
          if (t & 4) v[1] += up;
        } else if (n === 'lp_T4') {
          if (t & 32) v[3] += up;
        } else continue;
        L[i] = cell(v);
      }
      for (const m of Y.moves) L.push(L[m.id]);
      c = put(c, n, L);
    }
    c = c.split(`i.mi.y, 0.0) + 0.5), ${last})`).join(`i.mi.y, 0.0) + 0.5), ${next})`);
  }
  return c.replace(VA, () => VA + vertex(kk, Y)) + '\n// fine produce on\n';
}

function guard(state, k) {
  const P = GPUDevice.prototype;
  if (P.__fineProduceGuard) {
    const G = P.__fineProduceGuard;
    G.state = state;
    G.k = k;
    return G;
  }
  const G = { state, k, mods: new WeakMap() };
  Object.defineProperty(P, '__fineProduceGuard', { value: G });
  const make = P.createShaderModule,
    pipe = P.createRenderPipelineAsync;
  const fail = (why) => {
    if (G.state.fixed) return;
    G.state.failed = true;
    if (!G.state.why) G.state.why = why;
  };
  const plain = (r) => (r.alt ||= make.call(r.d, { ...r.desc, code: r.desc.code }));
  P.createShaderModule = function (desc) {
    if (!desc || typeof desc.code !== 'string' || !desc.code.includes(MARK)) return make.call(this, desc);
    let code = desc.code;
    try {
      if (!G.state.failed) code = splice(desc.code, G.k);
    } catch (e) {
      code = desc.code;
    }
    if (code === desc.code) {
      if (!G.state.failed && desc.code.includes('fn propsSurf(')) fail('unexpected props shader');
      return make.call(this, desc);
    }
    this.pushErrorScope('validation');
    const m = make.call(this, { ...desc, code });
    this.popErrorScope().catch(() => {});
    const r = { d: this, desc, alt: null };
    G.mods.set(m, r);
    G.state.spliced++;
    r.asked = new Promise((res) => (r.ask = res));
    G.state.asked.push(r.asked);
    const info = m.getCompilationInfo.bind(m);
    const ok = info().then((i) => {
      const e = i.messages.filter((x) => x.type === 'error');
      if (e.length) {
        fail(
          e
            .slice(0, 3)
            .map((x) => x.message)
            .join('; '),
        );
        r.ask();
      }
      return i;
    });
    ok.catch(() => {
      fail('shader check failed');
      r.ask();
    });
    G.state.checks.push(ok.catch(() => {}));
    m.getCompilationInfo = async () => {
      const i = await ok;
      return G.state.failed && i.messages.some((x) => x.type === 'error') ? plain(r).getCompilationInfo() : i;
    };
    return m;
  };
  P.createRenderPipelineAsync = function (desc) {
    const mod = desc && desc.fragment && desc.fragment.module,
      r = mod && G.mods.get(mod);
    if (!r) return pipe.call(this, desc);
    const back = () => {
      const m = plain(r);
      return pipe.call(this, {
        ...desc,
        vertex: { ...desc.vertex, module: desc.vertex.module === mod ? m : desc.vertex.module },
        fragment: { ...desc.fragment, module: m },
      });
    };
    r.ask();
    if (G.state.failed) return back();
    if (G.state.fixed) return pipe.call(this, desc);
    const made = pipe.call(this, desc).then(
      (p) => p,
      (e) => {
        fail(String((e && e.message) || e));
        return null;
      },
    );
    G.state.checks.push(made);
    return made.then(async (p) => {
      if (p && G.state.baking) await G.state.baking;
      return p && !G.state.failed ? p : back();
    });
  };
  return G;
}

export function install(S) {
  const P = S.stall2Props,
    fo = S.opts && S.opts.fine;
  if (!P || typeof P.wgsl !== 'string' || typeof P.textures !== 'function' || fo === 0 || fo === false || fo === '0')
    return;
  if (typeof GPUDevice === 'undefined' || !layout(P.wgsl)) return;
  const k = {
    ...K,
    mid: globalThis.__cfg?.midStrength ?? 1,
    ...((S.opts && typeof S.opts.fineProduce === 'object' && S.opts.fineProduce) || {}),
  };
  const Y0 = layout(P.wgsl, k);
  if (!Y0.jobs.length) return;
  const state = { failed: false, fixed: false, why: '', spliced: 0, checks: [], asked: [], baking: null };
  const st = { layers: 0, mb: 0, bakeMs: 0, resident: false, worked: 0 };
  inUse = k;
  const G = guard(state, k);
  const load = P.textures;
  let src = null,
    users = 0,
    dev = null;
  let raw = P.wgsl,
    depth = 0;
  const wrap = (inner) => async (d) => {
    if (depth) return inner(d);
    depth++;
    state.fixed = false;
    let done;
    state.baking = new Promise((res) => (done = res));
    try {
      const pipes = state.failed
        ? null
        : prepare(
            d,
            Y0.jobs.map((j) => j.kind),
          );
      const own = Object.prototype.hasOwnProperty.call(d, 'createTexture'),
        mk = d.createTexture;
      d.createTexture = function (desc) {
        return mk.call(
          this,
          desc &&
            Array.isArray(desc.size) &&
            desc.size[0] === 512 &&
            desc.size[2] > 1 &&
            /^rgba8unorm/.test(desc.format)
            ? { ...desc, usage: desc.usage | 1 }
            : desc,
        );
      };
      let R;
      try {
        R = await inner(d);
      } finally {
        depth--;
        if (own) d.createTexture = mk;
        else delete d.createTexture;
      }
      try {
        if (!pipes || state.failed) throw new Error(state.why || 'off');
        if (!R || !R.col || !R.data || !R.col.width) throw new Error('no props textures');
        const t0 = performance.now();
        const Y = typeof raw === 'string' ? layout(raw, k) : null;
        if (!Y || R.col.depthOrArrayLayers !== Y.nl || R.data.depthOrArrayLayers !== Y.nd)
          throw new Error('unexpected layer count');
        const B = await bake(d, R.col, R.data, Y.jobs, Y.grow, pipes);
        st.bakeMs = Math.round(performance.now() - t0);
        await Promise.all(state.checks);
        let timer;
        await Promise.race([Promise.all(state.asked), new Promise((res) => (timer = setTimeout(res, 4000)))]);
        clearTimeout(timer);
        await new Promise((res) => setTimeout(res, 0));
        await Promise.all(state.checks);
        if (state.failed || !state.spliced) {
          B.col.destroy();
          B.data.destroy();
          throw new Error(state.why || 'props shader not seen');
        }
        state.fixed = true;
        R.col.destroy();
        R.data.destroy();
        dev = d;
        st.mb = +B.mb.toFixed(1);
        st.layers = B.added;
        st.worked = Y.jobs.length;
        st.resident = true;
        return { ...R, col: B.col, data: B.data };
      } catch (e) {
        state.failed = true;
        if (!state.why) state.why = String((e && e.message) || e);
        console.warn('fine produce off: ' + state.why);
        return R;
      }
    } finally {
      done();
    }
  };
  let tex = wrap(P.textures);
  Object.defineProperty(P, 'wgsl', {
    configurable: true,
    enumerable: true,
    get: () => (typeof raw === 'string' ? raw + MARK : raw),
    set: (v) => {
      raw = typeof v === 'string' ? v.split(MARK).join('') : v;
    },
  });
  Object.defineProperty(P, 'textures', {
    configurable: true,
    enumerable: true,
    get: () => tex,
    set: (v) => {
      tex = wrap(v);
    },
  });
  const api = {
    update() {},
    apply() {},
    async height(d, surfaceId) {
      if (surfaceId === undefined) {
        surfaceId = d;
        d = dev;
      }
      const id = +surfaceId;
      d = d || dev;
      if (!d || state.failed) return null;
      const h = await (async () => {
        const Y = layout(raw, k),
          jobs = Y ? Y.jobs.filter((j) => j.id === id && !j.lod).map((j) => ({ ...j, keep: id })) : [];
        if (!jobs.length) return null;
        users++;
        src ||= load(d);
        try {
          const R = await src;
          return (await heights(d, R.col, R.data, jobs)).get(id) || null;
        } finally {
          if (--users === 0) {
            const p = src;
            src = null;
            p.then(
              (R) => {
                if (R.col) R.col.destroy();
                if (R.data) R.data.destroy();
              },
              () => {},
            );
          }
        }
      })().catch((e) => {
        console.warn('fine produce height: ' + ((e && e.message) || e));
        return null;
      });
      return h ? { data: h, size: 512 } : null;
    },
    stats: () => ({ ...st, shaders: state.spliced, off: state.why }),
    dispose() {
      st.resident = false;
      if (inUse === k) inUse = null;
      dev = null;
      if (globalThis.__fineProduce === api) delete globalThis.__fineProduce;
    },
  };
  globalThis.__fineProduce = api;
}
