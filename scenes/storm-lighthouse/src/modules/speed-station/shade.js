import { FULLSCREEN_VS } from '../../engine/gpu.js';
import { SHOT_LIST } from '../../core/edit.js';
import { specialize, knobNames, frameLayout, stripComments } from './specialize.js';

export const CFG = { classes: 1, cacheClasses: 3, minShare: 0.04, maxBuilds: 3 };

export function materialShares(world) {
  const A = new Float64Array(32);
  let tot = 0;
  for (const m of world?.meshes || []) {
    const g = m.geo;
    if (!g?.ni || !g.f || !g.b || !g.idx || m.proxyOnly) continue;
    const nt = Math.floor(g.ni / 3),
      step = Math.max(1, Math.floor(nt / 500)),
      T = m.inst,
      f = g.f;
    const k = step * (T ? (T.length / 16) * Math.hypot(T[0], T[4], T[8]) * Math.hypot(T[1], T[5], T[9]) : 1);
    for (let t = 0; t < nt; t += step) {
      const a = g.idx[t * 3] * 8,
        b = g.idx[t * 3 + 1] * 8,
        c = g.idx[t * 3 + 2] * 8;
      const ux = f[b] - f[a],
        uy = f[b + 1] - f[a + 1],
        uz = f[b + 2] - f[a + 2],
        vx = f[c] - f[a],
        vy = f[c + 1] - f[a + 1],
        vz = f[c + 2] - f[a + 2];
      const s = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * k;
      if (s > 0 && Number.isFinite(s)) {
        A[g.b[a * 4 + 24] & 31] += s;
        tot += s;
      }
    }
  }
  return Array.from(A, (v) => (tot ? v / tot : 0));
}

const plain = (v) => Number.isFinite(v) && Math.abs(v) < 1e6 && (v === 0 || Math.abs(v) > 1e-12);

const SWITCHES = { beamOrigin: [3], flashPos: [3], keyDir: [3], shadowParams: [3] };
const TRANSIENT = new Set(['frame.flashPos.3']);
const EMPTY = 'if (d0 <= 0.0) { return o; }';

export function createShader(host) {
  const api = {
    on: true,
    builds: 0,
    state: 'idle',
    active: false,
    busy: null,
    used: 0,
    misses: 0,
    draw: () => false,
    attach() {},
    vis: () => false,
  };
  try {
    install(host, api);
  } catch (e) {
    api.state = 'failed';
    api.error = String(e.message || e);
    api.draw = () => false;
    console.warn('[speed-station]', api.error);
  }
  return api;
}

function install(host, api) {
  const { ctx, U } = host,
    d = ctx.device,
    E = ctx.engine,
    opt = ctx.options?.speedStation;
  const cfg = (api.cfg = { ...CFG, ...(opt && typeof opt === 'object' ? opt : {}) });
  if (opt === false || E.off?.has('speedStation')) {
    api.state = 'off';
    return;
  }
  const src = stripComments(E.lib.resolve(FULLSCREEN_VS + '\n' + host.code));
  const names = knobNames(src),
    FL = frameLayout(src);
  if (
    !names ||
    !FL ||
    !/prev0\s*:\s*vec4f\s*,\s*misc\s*:\s*vec4f/.test(src) ||
    !src.includes(EMPTY) ||
    !src.includes('let m = i32(code & 31u);')
  ) {
    api.state = 'unsupported';
    return;
  }
  const o = names.length;
  const shares = materialShares(host.world);
  const topMats = shares
    .map((v, i) => [v, i])
    .filter(([v]) => v >= cfg.minShare)
    .sort((a, b) => b[0] - a[0])
    .map((x) => x[1]);
  const mats = cfg.mats || topMats.slice(0, cfg.classes);
  const cacheMats = cfg.mats || topMats.slice(0, Math.max(cfg.classes, cfg.cacheClasses ?? 3));
  api.mats = cacheMats;
  const free = new Set();
  for (const S of SHOT_LIST) for (const k in S.staging?.tune?.station || {}) free.add('su.' + k);
  for (const k of ['glExp0', 'glExp1', 'glExp2', 'glKspec', 'glSpec']) free.add('su.' + k);
  const pl = d.createPipelineLayout({ bindGroupLayouts: host.layouts });
  const comp = (code, label) => {
    const module = d.createShaderModule({ code, label });
    return d.createRenderPipelineAsync({
      label,
      layout: pl,
      vertex: { module, entryPoint: 'vsFull' },
      fragment: { module, entryPoint: 'fs', targets: host.formats.map((format) => ({ format })) },
    });
  };
  let B = null,
    frames = 0,
    stale = 0,
    lastB = null;
  let cache = null;
  api.attach = (create, more) => {
    if (cfg.cache === false || host.formats.length !== 4 || api.builds) return;
    try {
      cache = api.cache = create(ctx, { ...more, src, U, nU: o, formats: host.formats, layouts: host.layouts });
    } catch (e) {
      api.cacheError = String(e.message || e);
      console.warn('[speed-station] shade cache unavailable:', api.cacheError);
    }
  };
  const seen = new Set();
  function assumptions(f) {
    const knobs = {},
      vecs = {};
    names.forEach((n, i) => {
      if (!free.has('su.' + n) && plain(U[i])) knobs[n] = U[i];
    });
    const put = (key, arr, at, comps) => {
      const v = [undefined, undefined, undefined, undefined];
      for (const c of comps) if (!free.has(key + '.' + c) && plain(arr[at + c])) v[c] = arr[at + c];
      vecs[key] = v;
    };
    put('su.prev0', U, o, [2, 3]);
    put('su.misc', U, o + 4, [1]);
    for (const n in FL) if (/^ev\d+$/.test(n)) put('frame.' + n, f, FL[n], [0, 1, 2, 3]);
    for (const n in SWITCHES)
      if (n in FL) {
        if ((n === 'beamOrigin' || n === 'flashPos') && f[FL[n] + 3] > 0) continue;
        put('frame.' + n, f, FL[n], SWITCHES[n]);
      }
    return { knobs, vecs };
  }
  const where = (k) => {
    const [r, n, c] = k.split('.');
    return r === 'su' ? [0, c === undefined ? names.indexOf(n) : o + (n === 'misc' ? 4 : 0) + +c] : [1, FL[n] + +c];
  };
  function variant(A, mat, c) {
    const M = c.mats || mats;
    const edit = (s) => {
      if (mat === null && M.includes(0)) {
        s = s
          .replace('stgeo_prep(I);', 'gRock.on = 0.0;')
          .replace(/\bif\s*\(\s*gRock\.on\s*>\s*0\.5\s*\)\s*\{/g, 'if (false) {')
          .replace(/\bif\s*\(\s*gRock\.on\s*<\s*0\.5\s*\)/g, 'if (true)')
          .replace(/\bif\s*\(\s*gRock\.on\s*<\s*0\.5\s*\|\|/g, 'if (true ||')
          .replace(
            'let clodUv = clodOpen(g, textureLoad(g1, q, 0).xy, q, P, (2.0 * frame.camRight.w) / frame.resolution.y * z); N = clodBend(N, V);',
            'let clodUv = textureLoad(g1, q, 0).xy; clodK = 0.0; clodOn = 0.0; clodF = 0.0; clodSunk = 0.0;',
          )
          .replace(/\bif\s*\(\s*clodK\s*>\s*0\.0\s*\)/g, 'if (false)')
          .replace(/\bif\s*\(\s*clodK\s*<=\s*0\.0\s*\)/g, 'if (true)')
          .replace(/\bm\s*==\s*0\b/g, 'false');
        if (!shares[16]) s = s.replace('M = lean_mat(M, I);', '');
      }
      return c.edit ? c.edit(s, mat) : s;
    };
    const r = specialize(src, 'fs', { ...A, mat, edit });
    if (!r) throw new Error('shading source not recognised');
    let code = r.code;
    if (M.length) {
      const test =
        mat !== null
          ? `(u32(textureLoad(g0, q, 0).w) & 31u) != ${mat}u`
          : M.map((m) => `(u32(textureLoad(g0, q, 0).w) & 31u) == ${m}u`).join(' || ');
      if (!code.includes(EMPTY)) throw new Error('shading entry not recognised');
      code = code.replace(EMPTY, `if (d0 <= 0.0) { discard; } if (${test}) { discard; }`);
    }
    if (c.post) code = c.post(code, mat);
    return { code, used: r.used };
  }
  async function build(fr, c = cfg) {
    const t0 = performance.now(),
      U0 = U.slice(),
      F0 = fr.frame.f32.slice(),
      A = assumptions(F0),
      M = c.mats || mats;
    const V = [...M.map((m) => variant(A, m, c)), variant(A, null, c)];
    const used = new Set();
    V.forEach((v) => v.used.forEach((u) => used.add(u)));
    const G = [...used].map((k) => {
      const [w, i] = where(k);
      return { k, w, i, v: w ? F0[i] : U0[i] };
    });
    const name = (k) => 'spShade' + (k < M.length ? M[k] : 'R');
    let P,
      masked = false;
    const cachedSet = cacheMats.length ? cacheMats : M;
    if (cache && cachedSet.length) {
      P = await Promise.all(
        V.map((v, k) =>
          d.createRenderPipelineAsync(
            cache.desc(d.createShaderModule({ code: cache.wrap(v.code), label: name(k) }), pl, name(k), host.formats),
          ),
        ),
      ).catch(() => null);
      masked = !!P;
      await cache.ready;
    }
    P ||= await Promise.all(V.map((v, k) => comp(v.code, name(k))));
    const mask = cachedSet.reduce((a, m) => (a | (1 << m)) >>> 0, 0);
    return { G, P, V, masked, mask, ms: Math.round(performance.now() - t0) };
  }
  function start(fr) {
    api.builds++;
    api.state = 'building';
    api.busy = build(fr)
      .then(
        (b) => {
          B = b;
          api.state = 'ready';
          api.ms = b.ms;
          api.guards = b.G.length;
        },
        (e) => {
          api.state = 'failed';
          api.error = String(e.message || e);
          console.warn('[speed-station] specialized shading unavailable:', api.error);
        },
      )
      .finally(() => {
        api.busy = null;
      });
  }
  let ready = false,
    cached = false,
    begun = false;
  const begin = (enc, fr, split) => {
    ready = check(fr);
    cached = false;
    begun = true;
    if (!cache) return;
    if (!ready || !B.masked) {
      cache.drop();
      return;
    }
    if (B !== lastB) {
      cache.drop();
      lastB = B;
    }
    cached = cache.begin(enc, fr, B.mask, split);
  };
  api.vis = (enc, fr, view, groups) => {
    if (!cache) return false;
    begin(enc, fr, true);
    return cached && cache.vis(enc, view, groups);
  };
  const check = (fr) => {
    api.active = false;
    if (!api.on || api.state === 'failed' || E.off?.has('speedStation') || E.off?.has('speedShade')) return false;
    frames++;
    const f = fr.frame.f32;
    let bad = !B;
    if (B)
      for (let i = 0; i < B.G.length; i++) {
        const g = B.G[i];
        if ((g.w ? f[g.i] : U[g.i]) !== g.v) {
          bad = true;
          seen.add(g.k);
        }
      }
    if (bad) {
      if (B) api.misses++;
      const settled = !E.evo || E.evo.version >= 2 || frames > 3;
      if (!api.busy && settled && api.builds < cfg.maxBuilds) {
        if (!B) start(fr);
        else {
          const lasting = [...seen].filter((k) => !TRANSIENT.has(k));
          if (lasting.length && (frames < 40 || ++stale > 60)) {
            if (frames < 40 || lasting.length <= 6) lasting.forEach((k) => free.add(k));
            seen.clear();
            stale = 0;
            start(fr);
          }
        }
      }
      return false;
    }
    stale = 0;
    return true;
  };
  api.draw = (enc, fr, views, groups) => {
    if (!begun) begin(enc, fr, false);
    begun = false;
    if (!ready) return false;
    ready = false;
    api.active = true;
    api.used++;
    if (cached) {
      cached = false;
      cache.finish(enc, groups, B.P);
      return true;
    }
    if (B.masked) {
      cache.plain(enc, groups, B.P);
      return true;
    }
    const p = enc.beginRenderPass({
      label: 'spShade',
      colorAttachments: views.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
    });
    groups.forEach((g, i) => p.setBindGroup(i, g));
    for (const q of B.P) {
      p.setPipeline(q);
      p.draw(3);
    }
    p.end();
    return true;
  };
  api.dev = {
    build: (c) => build(E.currentFrame, { ...cfg, ...c }),
    get: () => B,
    set: (b) => {
      B = b;
    },
    src: () => src,
    comp,
  };
}
