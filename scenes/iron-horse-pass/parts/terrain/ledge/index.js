//
//
import { live, plain } from './site.js';
import { clamp, sat, ss, mix, blur } from './kit.js';
import { makeLight } from './light.js';
import { camEnv, buildAll } from './build.js';
import { landData, drawLand } from '../chasm-land-draw.js';

const STATE = new WeakMap();
const now = () => performance.now();

async function filmCams() {
  const S = await import('../../../vista/stage.js').catch(() => null);
  if (!S) return [];
  const out = [],
    shots = S.FILM_SHOTS || S.SHOTS,
    cam = S.filmCamera || S.shotCamera;
  shots.forEach((s, i) => {
    for (let k = 0; k < 4; k++) {
      const t = s.t0 + (s.t1 - s.t0) * (0.05 + (0.9 * k) / 3),
        c = cam(t);
      out.push({ shot: i + 1, t, p: [...c.position], q: [...c.target], f: c.fovY ?? s.fov ?? 45 });
    }
  });
  return out;
}

//
export function ledgeStart(ctx, land) {
  const R = land.grids?.[0]?.ledge;
  if (!R) return;
  if (R.err) {
    globalThis.__gg = { err: R.err };
    console.warn('ledge:', R.err);
    return;
  }
  if (!+ctx.param('ledge', 1)) return;
  const st = { R, t0: now() };
  st.job = (async () => {
    st.cams = await filmCams();
    const opt = {};
    if (ctx.dev && ctx.query) for (const [k, v] of ctx.query) if (k.startsWith('lgm_')) opt[k.slice(4)] = +v;
    await landData(ctx, R.form, opt);
    if (typeof Worker !== 'undefined' && +ctx.param('lgwork', 1)) {
      try {
        return await new Promise((res, rej) => {
          const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
          w.onmessage = (e) => {
            w.terminate();
            e.data.err ? rej(new Error(e.data.err)) : res(e.data);
          };
          w.onerror = (e) => {
            e.preventDefault?.();
            w.terminate();
            rej(new Error(e.message));
          };
          w.postMessage({ site: R.site, form: R.form, cams: st.cams, opt });
        });
      } catch (e) {
        console.warn('ledge worker failed', e);
        throw e;
      }
    }
    return buildAll(R.site, R.form, st.cams, opt);
  })();
  st.job.catch(() => {});
  STATE.set(land.grids, st);
}

//
export async function ledgeInit(ctx, land, r) {
  const st = STATE.get(land.grids);
  if (!st) return;
  STATE.delete(land.grids);
  try {
    await init(ctx, land, r, st);
  } catch (e) {
    console.warn('ledge failed', e?.stack || e);
    globalThis.__gg = { err: String(e?.stack || e).slice(0, 1500) };
  }
}

async function init(ctx, land, r, st) {
  const t0 = now(),
    B = await st.job,
    t1 = now();
  const site = live(st.R.site),
    form = st.R.form,
    { nx, nz, N, i0, j0 } = site,
    g = land.grids[0],
    T = ctx.terrain;
  const { top, has, mesh } = B;
  const stats = (globalThis.__gg = {
    form: st.R.ms | 0,
    ...B.ms,
    wait: (t1 - t0) | 0,
    tris: mesh.ib.length / 3,
    tris2: mesh.ib2 ? mesh.ib2.length / 3 : 0,
    verts: mesh.vb.byteLength / 32,
    scars: form.scars?.length || 0,
    ...mesh.stats,
  });
  if (!mesh.ib.length) return;
  //
  const prevTop = T.rockTopAt;
  if (prevTop) {
    let cut = 0;
    const gone = new Uint8Array(N);
    for (let j = 0; j < nz; j += 2)
      for (let i = 0; i < nx; i += 2) {
        const k = j * nx + i;
        if (!has[k]) continue;
        const o = prevTop(site.X(i), site.Z(j));
        if (o == null) continue;
        //
        const lap = site.Lap ? site.Lap[k] : 0;
        if (o > top[k] + mix(-1, 1.5, lap) || T.flintCutAt?.(site.X(i), site.Z(j))) {
          gone[k] = 1;
          cut++;
        }
      }
    if (cut) {
      const V = new Float32Array(mesh.vb),
        keep = (I) => {
          const o = new Uint32Array(I.length);
          let w = 0;
          for (let t = 0; t < I.length; t += 3) {
            const a = I[t] * 8;
            const i = clamp(Math.round((V[a] - site.x0) / site.cell), 0, nx - 1) & ~1,
              j = clamp(Math.round((V[a + 2] - site.z0) / site.cell), 0, nz - 1) & ~1;
            if (gone[j * nx + i]) continue;
            o[w++] = I[t];
            o[w++] = I[t + 1];
            o[w++] = I[t + 2];
          }
          return o.slice(0, w);
        };
      mesh.ib = keep(mesh.ib);
      if (mesh.ib2) mesh.ib2 = keep(mesh.ib2);
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++)
          if (gone[(j & ~1) * nx + (i & ~1)]) {
            const k = j * nx + i;
            has[k] = 0;
            form.cov[k] = 0;
            top[k] = form.H[k];
          }
      stats.yielded = cut * 4;
    }
  }
  //
  const inner = new Uint8Array(N);
  for (let j = 2; j < nz - 2; j++)
    for (let i = 2; i < nx - 2; i++) {
      const k = j * nx + i;
      if (has[k] && has[k - 2] && has[k + 2] && has[k - 2 * nx] && has[k + 2 * nx] && form.cov[k] > 0.5) inner[k] = 1;
    }
  const kept = g.heights.slice();
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i,
        q = (j + j0) * g.n + i + i0;
      if (!has[k]) continue;
      if (ctx.baking) {
        g.heights[q] = top[k];
        continue;
      }
      if (!inner[k] || site.Edge[k] < -3) continue;
      let lo = top[k];
      for (const o of [1, -1, nx, -nx, nx + 1, -nx - 1, nx - 1, 1 - nx]) lo = Math.min(lo, top[k + o]);
      let y = Math.min(g.heights[q], lo - 0.4 - 0.5 * Math.min(4, top[k] - lo));
      if (site.E[k] < 20) y = Math.max(y, Math.min(g.heights[q], site.WY[k] + 0.3));
      g.heights[q] = y;
    }
  //
  const h0 = T.heightAt,
    s0 = T.surfaceAt || h0;
  const keptAt = (x, z) => {
    const c = g.n / (2 * g.half),
      fx = clamp((x + g.half) * c - 0.5, 0, g.n - 1.001),
      fz = clamp((z + g.half) * c - 0.5, 0, g.n - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * g.n + i;
    return (kept[k] * (1 - u) + kept[k + 1] * u) * (1 - v) + (kept[k + g.n] * (1 - u) + kept[k + g.n + 1] * u) * v;
  };
  const inside = site.inside;
  //
  const near = new Uint8Array(N);
  for (let j = 4; j < nz - 4; j += 2)
    for (let i = 4; i < nx - 4; i += 2)
      if (has[j * nx + i]) for (let b = -4; b <= 4; b++) near.fill(1, (j + b) * nx + i - 4, (j + b) * nx + i + 5);
  const surf = (x, z) => {
    if (inside(x, z)) {
      const k = site.k(x, z);
      if (has[k]) return site.at(top, x, z);
    }
    return s0(x, z);
  };
  //
  let ground = B.seat || top;
  T.heightAt = (x, z) => {
    if (inside(x, z)) {
      const k = site.k(x, z);
      if (has[k]) return site.at(ground, x, z);
      return near[k] ? keptAt(x, z) : h0(x, z);
    }
    return h0(x, z);
  };
  T.surfaceAt = surf;
  const prevC = T.rockClaim,
    prevT = T.talusAt;
  const talusAt = (x, z) => (inside(x, z) ? site.at(form.scree, x, z) : 0);
  T.talusAt = (x, z) => Math.max(talusAt(x, z), prevT ? prevT(x, z) || 0 : 0);
  T.rockTopAt = (x, z) => {
    if (inside(x, z) && has[site.k(x, z)]) return site.at(top, x, z);
    return prevTop ? prevTop(x, z) : null;
  };
  T.rockClaim = (x, z) => {
    const c = prevC ? prevC(x, z) || 0 : 0;
    if (inside(x, z)) {
      const k = site.k(x, z);
      if (has[k] && form.cov[k] > 0.5) return Math.max(c, 1 - sat(form.trees[k] * 1.5));
    }
    return c;
  };
  const light = makeLight(site, top, site.sun),
    env = camEnv(st.cams);
  const G = {
    site,
    form,
    mesh,
    top,
    has,
    light,
    stats,
    ...env,
    sun: site.sun,
    scars: form.scars || [],
    joints: site.joints,
    pal: site.pal,
    ctx,
    heightAt: surf,
    landAt: (x, z) => site.at(site.H0, x, z),
    normalAt: (x, z, e = 0.75) => site.normal(top, x, z, e),
    //
    at: (name, x, z) => (inside(x, z) ? site.at(form[name] || site[name], x, z) : 0),
    onRock: (x, z) => inside(x, z) && !!has[site.k(x, z)],
    waterAt: (x, z) => site.near(site.WY, x, z),
    waterDist: (x, z) => site.at(site.E, x, z),
    sunAt: (x, y, z) => light.sun(x, y, z),
    skyAt: (x, z) => light.sky(x, z),
    footings: [],
    bents: [],
    footDist: () => 99,
    vis: (view, c, rad) => {
      const pl = view.planes;
      if (pl) for (const q of pl) if (q[0] * c[0] + q[1] * c[1] + q[2] * c[2] + q[3] < -rad) return false;
      return true;
    },
    add: (d) => ctx.addDrawable({ order: 1, ...d }),
    camDist: (e) => {
      const c = site.trackXZ((site.cross.s0 + site.cross.s1) / 2);
      return Math.hypot(e[0] - c[0], e[2] - c[2]);
    },
  };
  T.ledge = G;
  if (ctx.dev) globalThis.__ledge = G;
  const join = (k, f) => {
    const a = r[k];
    r[k] = !a
      ? f
      : k === 'lateInit'
        ? async (c) => {
            await Promise.all([a(c), f(c)]);
          }
        : k === 'bakeInput'
          ? () => {
              const A = a() || {},
                Bq = f() || {};
              return {
                meshes: [...(A.meshes || []), ...(Bq.meshes || [])],
                probes: [...(A.probes || []), ...(Bq.probes || [])],
              };
            }
          : (...x) => {
              a(...x);
              f(...x);
            };
  };
  if (ctx.baking || !ctx.device) return;
  const D = await import('./draw.js');
  const K = (G.look = { ...D.LOOK });
  for (const k in K) K[k] = +ctx.param('lg_' + k, K[k]);
  G.common = D.commonWGSL(G, K);
  G.maps = D.makeMaps(ctx, G);
  G.bindWith = (extra) => D.bindWith(ctx, G, extra);
  G.layout = D.LAYOUT;
  const mat = (G.mat = await (await import('./mat.js')).makeMaterial(ctx, G));
  const rock = await drawLand(ctx, G, mat, D);
  //
  G.addRock = (m, label = 'ledge-extra') => {
    const vb = ctx.buffer(new Uint8Array(m.vb), 32),
      ib = ctx.buffer(m.ib, 16);
    return G.add({
      label,
      code: rock.code,
      vertexBuffers: D.LAYOUT,
      bindGroupLayout: rock.d.bindGroupLayout,
      bindGroup: rock.d.bindGroup,
      castsStaticShadow: true,
      cullMode: 'back',
      draw(p) {
        p.setVertexBuffer(0, vb);
        p.setIndexBuffer(ib, 'uint32');
        p.drawIndexed(m.ib.length);
      },
    });
  };
  stats.init = (now() - t1) | 0;
  let dress = null;
  const dressP = import('./dress.js')
    .then(async (m) => {
      await m.preDress?.(ctx, G);
      return m;
    })
    .catch((e) => {
      stats.dressErr = String(e?.stack || e).slice(0, 600);
      return null;
    });
  join('lateInit', async (c) => {
    const t2 = now();
    ground = top;
    readWorks(G, (c || ctx).works || ctx.works, ctx.layout);
    const m = await dressP;
    if (m?.buildDress && +ctx.param('lgdress', 1))
      try {
        dress = await m.buildDress(ctx, G);
        stats.dress = dress?.stats || 1;
      } catch (e) {
        console.warn('ledge dress failed', e?.stack || e);
        stats.dressErr = String(e?.stack || e).slice(0, 800);
      }
    stats.late = (now() - t2) | 0;
  });
  join('prepare', (e, fr) => {
    mat.prepare?.(e, fr);
    dress?.prepare?.(e, fr);
  });
  join('update', (...a) => {
    dress?.update?.(...a);
  });
  join('dispose', () => {
    rock.dispose();
    mat.dispose?.();
    dress?.dispose?.();
    G.maps.dispose();
  });
}

//
function readWorks(G, W, L) {
  if (!W) return;
  G.works = W;
  G.bents = (W.bents || []).slice();
  G.truss = W.truss || null;
  G.deck = W.deck || null;
  for (const f of W.footings || []) {
    if (![f.s0, f.s1, f.l0, f.l1].every(Number.isFinite)) continue;
    const s = (f.s0 + f.s1) / 2,
      l = (f.l0 + f.l1) / 2,
      c = L.trackAt(s, l, 0),
      t = L.trackTangent(s),
      tl = Math.hypot(t[0], t[2]) || 1;
    const U = [t[0] / tl, 0, t[2] / tl],
      V = [-U[2], 0, U[0]];
    G.footings.push({
      kind: f.kind || 'footing',
      s,
      l,
      s0: f.s0,
      s1: f.s1,
      l0: f.l0,
      l1: f.l1,
      c: [c[0], G.heightAt(c[0], c[2]), c[2]],
      U,
      V,
      hu: (f.s1 - f.s0) / 2,
      hv: (f.l1 - f.l0) / 2,
      top: f.top,
      bottom: f.bottom,
    });
  }
  const M = G.maps,
    { site } = G,
    D = new Float32Array(M.w * M.h).fill(8),
    R = 8;
  for (const f of G.footings) {
    const e = Math.hypot(f.hu, f.hv) + R,
      cs = site.cell * M.st;
    const a0 = Math.max(0, Math.floor((f.c[0] - e - site.x0) / cs)),
      a1 = Math.min(M.w - 1, Math.ceil((f.c[0] + e - site.x0) / cs)),
      b0 = Math.max(0, Math.floor((f.c[2] - e - site.z0) / cs)),
      b1 = Math.min(M.h - 1, Math.ceil((f.c[2] + e - site.z0) / cs));
    for (let b = b0; b <= b1; b++)
      for (let a = a0; a <= a1; a++) {
        const dx = site.x0 + a * cs - f.c[0],
          dz = site.z0 + b * cs - f.c[2];
        const u = Math.max(0, Math.abs(dx * f.U[0] + dz * f.U[2]) - f.hu),
          v = Math.max(0, Math.abs(dx * f.V[0] + dz * f.V[2]) - f.hv),
          d = Math.hypot(u, v),
          k = b * M.w + a;
        if (d < D[k]) D[k] = d;
      }
  }
  for (let k = 0; k < D.length; k++) M.B[k * 4 + 2] = (255 * D[k]) / R;
  M.put();
  G.footDist = (x, z) => {
    const cs = site.cell * M.st,
      a = Math.round((x - site.x0) / cs),
      b = Math.round((z - site.z0) / cs);
    return a < 0 || b < 0 || a >= M.w || b >= M.h ? 8 : D[b * M.w + a];
  };
  G.stats.footings = G.footings.length;
}
