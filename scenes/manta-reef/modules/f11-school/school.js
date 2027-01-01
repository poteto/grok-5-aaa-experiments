import { startBuild, prepareDraw, createDraw } from './draw/xtr-draw.js';
import { withSkin } from './draw/skin.js';
import { skinKnobs } from './draw/school-skin.wgsl.js';
import { emit, BHZ, CH } from './draw/school-sculpt.js';
import { FORM } from './draw/xtr-forms.js';
import { viewOf, sstep, clamp } from './world.js';
import { buildSchools, withFallback } from './build.js';
import { SCHOOLS, RIDE0, SKIN0, STOCK, FALLBACK, TRAVEL, COUNT } from './layout.js';

const ST = 24,
  TAU = Math.PI * 2;
export function preload() {
  return startBuild();
}

export default async function create(ctx) {
  const S = ctx.shared.surge,
    mod = { name: 'f11-school' };
  if (!S) return mod;
  if (S.flowTracks?.fish3) return mod;
  const engine = ctx.engine,
    K = S.K,
    O = ctx.options?.f11school || {};
  const built = ctx.preloaded || startBuild(),
    prep = await withSkin(ctx, await prepareDraw(ctx));
  let list = [],
    draw = null,
    D = null,
    N = 0;
  const pl = new Float32Array(20);
  const inF = (x, y, z, r) => {
    for (let i = 0; i < 20; i += 4) if (pl[i] * x + pl[i + 1] * y + pl[i + 2] * z + pl[i + 3] < -r) return false;
    return true;
  };
  const never = () => false;
  async function make(o = {}) {
    const t0 = performance.now();
    const kt = o.travel ?? TRAVEL,
      kn = o.count ?? COUNT,
      R = { ...RIDE0, ...(o.ride || {}) };
    const scale = (G) =>
      kt === 1 && kn === 1
        ? G
        : {
            ...G,
            n: Math.max(1, Math.round(G.n * kn)),
            ride: { ...(G.ride || {}), travel: (G.ride?.travel ?? R.travel) * kt, px: (G.ride?.px ?? R.px) * kt },
          };
    list = buildSchools(S, withFallback(S, o.schools || SCHOOLS, FALLBACK).map(scale), viewOf, R);
    N = 0;
    for (const s of list) {
      s.start = N;
      N += s.g.n;
    }
    const form = new Int16Array(Math.max(1, N));
    for (const s of list) form.set(s.g.form, s.start);
    D = new Float32Array(Math.max(1, N) * ST);
    const LOD = o.lod || [90, 24, 0],
      level = new Uint8Array(Math.max(1, N));
    for (const s of list) {
      const V = S.world.views(s.G.shot, 12),
        g = s.on;
      for (let i = 0; i < g.n; i++) {
        const P = V.map((v) => {
          const e = (i * g.K + Math.min(g.K - 1, Math.round(v.t * BHZ))) * CH;
          return (
            (g.L[i] * 1.5 * v.focal) /
            Math.max(0.5, Math.hypot(g.D[e] - v.p[0], g.D[e + 1] - v.p[1], g.D[e + 2] - v.p[2]))
          );
        }).sort((a, b) => a - b);
        const px = P[Math.floor(P.length * 0.7)];
        let l = 0;
        while (l < 2 && px < LOD[l]) l++;
        level[s.start + i] = l;
      }
    }
    draw = await createDraw(
      {
        ...ctx,
        options: {
          ...ctx.options,
          xtrdraw: {
            own: true,
            shade: true,
            noShadow: true,
            lod: LOD,
            minPx: 1.5,
            knobs: skinKnobs({ ...SKIN0, ...(o.skin || {}) }),
            cruise: [FORM.jack, FORM.bohar, FORM.emperor, FORM.chub, FORM.caesio],
          },
        },
      },
      prep,
      built,
      {
        count: N,
        level: o.liveLod ? null : level,
        species: new Uint8Array(Math.max(1, N)),
        xtrform: form,
        groups: [],
        evaluate() {},
      },
      ST,
    );
    for (let i = S.carriers.length - 1; i >= 0; i--) if (S.carriers[i].mine3) S.carriers.splice(i, 1);
    for (const s of list) {
      const sh = S.SHOTS[s.G.shot],
        ax = S.field.axis;
      const span = (i) => {
        let lo = 1e9,
          hi = -1e9;
        for (let t = sh.t0; t <= sh.t1; t += 0.25) {
          const p = s.rel(i, t),
            a = p[0] * ax[0] + p[2] * ax[1];
          lo = Math.min(lo, a);
          hi = Math.max(hi, a);
        }
        return { i, m: hi - lo };
      };
      const all = Array.from({ length: s.g.n }, (_, i) => span(i)).sort((a, b) => a.m - b.m),
        ns = Math.max(8, Math.round(s.g.n / 8));
      for (let j = 0; j < ns; j++) {
        const i = all[Math.floor(((j + 0.5) / ns) * s.g.n)].i;
        const smp = (t, c) => {
          const x = clamp(t * BHZ, 0, s.g.K - 1.0001),
            k = x | 0,
            e = (i * s.g.K + k) * CH + c;
          return s.on.D[e] + (s.on.D[e + CH] - s.on.D[e]) * (x - k);
        };
        const at = (t) => [smp(t, 0), smp(t, 1), smp(t, 2)];
        const fwd = (t) => {
          const y = smp(t, 3),
            p = smp(t, 4),
            h = Math.cos(p);
          return [Math.sin(y) * h, Math.sin(p), Math.cos(y) * h];
        };
        S.carriers.push({
          mine3: 1,
          part: 'school',
          group: s.G.id,
          shot: s.G.shot,
          home: s.home,
          at,
          fwd,
          rel: (t) => s.rel(i, t),
        });
      }
      if (S.shots?.[s.G.shot])
        S.shots[s.G.shot].stats['school-' + s.G.id] = {
          n: s.g.n,
          m: +all[all.length >> 1].m.toFixed(2),
          rate: Math.round(s.rate * 57.3),
          ...(s.G.ride?.turn ? {} : { offCourse: Math.round(s.crab * 57.3) }),
        };
    }
    S.stats.school = {
      n: N,
      ms: Math.round(performance.now() - t0),
      each: list.map((s) => `${s.G.id}:${s.g.n}:${s.travel.toFixed(2)}`).join(' '),
    };
    return S.stats.school;
  }
  await make(O);
  const names = Object.fromEntries(Object.entries(FORM).map(([k, v]) => [v, k]));
  const tracks = (on = 1) =>
    list.map((s) => {
      const g = on ? s.on : s.g;
      return {
        id: 'f11-' + s.G.id,
        shot: s.G.shot,
        count: g.n,
        rate: BHZ,
        samples: g.K,
        sizes: g.L,
        species: Array.from(g.form, (f) => names[f]),
        data: g.D,
        stride: CH,
        fill: (i, k, o) => {
          const e = (i * g.K + Math.min(g.K - 1, k)) * CH;
          for (let c = 0; c < CH; c++) o[c] = g.D[e + c];
          o[7] = clamp(o[7], 0, 1);
          return o;
        },
      };
    });
  S.school3 = {
    make,
    tracks,
    drawn: () => draw.stats(),
    knobs: (k) => draw.setKnobs(skinKnobs({ ...SKIN0, ...k })),
    get list() {
      return list;
    },
  };
  mod.link = () => {
    const H = S.hostFish,
      F = S.field,
      C = { ...STOCK, ...(O.stock || {}) };
    if (!H || !C.on) return;
    const HZ = 15,
      T0 = -3,
      NF = 42 * HZ,
      d = [0, 0, 0],
      ax = F.axis,
      per = S.SHOTS.map((_, si) => ({ ...C, ...(C.shots?.[si] || {}) }));
    const tabs = S.SHOTS.map((sh, si) => {
      if (!sh.served) return null;
      const F = S.fieldOf(si),
        R0 = F.ride(S.world.unproject(S.world.held(si), 0, -0.1, 10), { mix: 1, tau: RIDE0.tau ?? 2.2 }),
        g0 = (per[si].travel * S.amp) / Math.max(0.3, R0.range(sh.t0, sh.t1)),
        m = [0, 0, 0];
      let cnt = 0;
      for (let t = sh.t0; t <= sh.t1; t += 0.25) {
        R0.at(t, d);
        for (let e = 0; e < 3; e++) m[e] += d[e];
        cnt++;
      }
      const tab = new Float32Array(NF * 4),
        u = [0, 0, 0];
      for (let f = Math.max(0, Math.floor((sh.t0 - 1.5 - T0) * HZ)); f < Math.min(NF, (sh.t1 + 1.5 - T0) * HZ); f++) {
        const t = T0 + f / HZ;
        R0.at(t, d);
        F.open(t, u);
        tab.set(
          [
            (d[0] - m[0] / cnt) * g0,
            (d[1] - m[1] / cnt) * g0 * 0.6,
            (d[2] - m[2] / cnt) * g0,
            clamp(F.along(u) / 1.3, -1, 1),
          ],
          f * 4,
        );
      }
      return tab;
    });
    let hid = 0;
    for (const g of H.groups) {
      g.tr3 = Float32Array.from({ length: g.count * 2 }, (_, i) => {
        const j = i >> 1,
          w = Math.sin(j * 0.05 + g.start);
        return i & 1 ? 1 + 0.2 * w : 0.25 * Math.sin(j * 0.04 + 1);
      });
      g.kk3 = S.SHOTS.map((sh) => {
        if (!sh.served) return 0;
        const t = (sh.t0 + sh.t1) / 2,
          st = H.read(g, t),
          c = S.camera(t).position;
        let m = 0,
          n = 0;
        for (let i = 0; i < g.count; i += 3) {
          m += Math.hypot(st[i * 16] - c[0], st[i * 16 + 1] - c[1], st[i * 16 + 2] - c[2]);
          n++;
        }
        m /= n;
        if (g.src === 'wall' && !g.main && C.clear && !C.spare.includes(g.id)) {
          const mine = list.filter((s) => s.G.shot === sh.index),
            V = S.world.views(sh.index, 5),
            bufs = V.map((v) => H.read(g, v.t));
          for (let i = 0; i < g.count; i++) {
            let hit = 0;
            V.forEach((v, vi) => {
              const b = bufs[vi],
                p = [b[i * 16], b[i * 16 + 1], b[i * 16 + 2]],
                q = S.world.project(v, p);
              if (q[2] < 1 || Math.abs(q[0]) > 1.1 || Math.abs(q[1]) > 1.1) return;
              for (const s of mine) {
                const c2 = S.world.project(v, s.g.at(v.t)),
                  rx = (s.G.ext[0] * 0.9) / c2[2] / v.tx,
                  ry = (s.G.ext[1] * 1.2) / c2[2] / v.ty;
                if (((q[0] - c2[0]) / rx) ** 2 + ((q[1] - c2[1]) / ry) ** 2 < 1) {
                  hit++;
                  break;
                }
              }
            });
            if (hit >= C.clear && !g.hidden[i]) {
              H.hide(g, i, sh.index);
              hid++;
            }
          }
        }
        const Q = per[sh.index],
          far = (Q.back ?? 0) * (1 - sstep(Q.backFar ?? 30, (Q.backFar ?? 30) + 10, m));
        return (
          Math.max(1 - sstep(Q.near, Q.far, m), far) * (g.kind === 'cross' ? 0.4 : g.src === 'wall' ? Q.wall : Q.reef)
        );
      });
      if (g.src === 'wall' && !g.main && C.keep < 1 && !C.spare.includes(g.id)) {
        let acc = 0.5;
        for (let i = 0; i < g.count; i++) {
          acc += C.keep;
          if (acc >= 1) acc -= 1;
          else if (!g.hidden[i]) {
            H.hide(g, i);
            hid++;
          }
        }
      }
    }
    S.stats.school.hid = hid;
    H.driveAll((t, st, g) => {
      const si = S.shotAt(t),
        on = K.flow * K.stock * g.kk3[si],
        tab = tabs[si];
      if (!(on > 0.01) || !tab) return;
      const turn = (per[si].turn ?? 0) * Math.min(1, on);
      for (let i = 0; i < g.count; i++) {
        const f = clamp((t - T0 - g.tr3[i * 2]) * HZ, 0, NF - 1.001),
          j = (f | 0) * 4,
          a = f - (f | 0),
          m = on * g.tr3[i * 2 + 1],
          o = i * 16;
        for (let e = 0; e < 3; e++) st[o + e] += (tab[j + e] + (tab[j + 4 + e] - tab[j + e]) * a) * m;
        if (turn > 0) {
          const fx = st[o + 4],
            fz = st[o + 6],
            h = Math.hypot(fx, fz) || 1,
            v = (tab[j + 3] + (tab[j + 7] - tab[j + 3]) * a) * turn;
          const nx = fx / h - ax[0] * v,
            nz = fz / h - ax[1] * v,
            l = (Math.hypot(nx, nz) || 1) / h;
          st[o + 4] = nx / l;
          st[o + 6] = nz / l;
        }
      }
    });
  };
  return Object.assign(mod, {
    update(enc, st) {
      const t = st.time,
        s = S.shotAt(t),
        on = K.flow * K.fish > 0,
        m = engine.viewProj,
        cam = engine.camera;
      for (let i = 0; i < 5; i++) {
        const r = i >> 1,
          sg = i & 1 ? -1 : 1;
        for (let c = 0; c < 4; c++) pl[i * 4 + c] = m[c * 4 + 3] + sg * m[c * 4 + r];
        const l = Math.hypot(pl[i * 4], pl[i * 4 + 1], pl[i * 4 + 2]);
        for (let c = 0; c < 4; c++) pl[i * 4 + c] /= l;
      }
      for (const q of list) {
        if (q.G.shot !== s || K.school === 0) {
          if (!q.off) {
            for (let i = 0; i < q.g.n; i++) D[(q.start + i) * ST + 3] = 0;
            q.off = true;
          }
          continue;
        }
        q.off = false;
        emit(on ? q.on : q.g, t, D, q.start, ST);
        if (on) {
          const g = q.on,
            x = clamp(t * BHZ, 0, g.K - 1.001),
            k = x | 0,
            u = x - k;
          for (let i = 0; i < g.n; i++) {
            const e = i * g.K + k;
            D[(q.start + i) * ST + 8] = ((g.PH[e] + (g.PH[e + 1] - g.PH[e]) * u) * TAU) % TAU;
          }
        }
      }
      draw.update(D, inF, never, cam.position, 540 / Math.tan((cam.fovY * Math.PI) / 360));
    },
    afterShadow(e) {
      draw.afterShadow(e);
    },
    drawOpaque(p) {
      draw.drawOpaque(p);
    },
    drawTransparent(p) {
      draw.drawTransparent(p);
    },
  });
}
