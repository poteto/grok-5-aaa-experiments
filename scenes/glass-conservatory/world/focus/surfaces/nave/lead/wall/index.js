import { PANELS } from './geo-plan.js';
import { unpack, buildBricks, buildSheet, joinMeshes } from './geo-mesh.js';
import { vertex, lib, edit, main, shade } from './geo-shade.js';

const MAT = 'nave_brick_geo',
  TEX = 'nave_brick_geo';
async function load() {
  const r = await fetch(new URL('../../../../../../assets/focus/surfaces/b/nave/lead/wall/geo.bin', import.meta.url));
  if (!r.ok) throw new Error('missing geo.bin');
  return unpack(await new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
}

const ATT = [
  ['position', 3],
  ['normal', 3],
  ['uv', 2],
  ['color', 4],
  ['wind', 4],
  ['extra', 4],
];

function split(g, panels) {
  const get = (i) => {
    const v = [];
    for (const [a, w] of ATT) for (let k = 0; k < w; k++) v.push(g[a][i * w + k]);
    return v;
  };
  const keep = [],
    inside = panels.map(() => []),
    extra = [];
  const clip = (poly, ax, val, s) => {
    const A = [],
      B = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i],
        b = poly[(i + 1) % poly.length],
        da = (a[ax] - val) * s,
        db = (b[ax] - val) * s;
      (da >= 0 ? A : B).push(a);
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db),
          m = a.map((x, k) => x + (b[k] - x) * t);
        A.push(m);
        B.push(m);
      }
    }
    return [A, B];
  };
  const P = g.position,
    N = g.normal,
    I = g.index;
  for (let t = 0; t < I.length; t += 3) {
    const i0 = I[t];
    let hit = false;
    for (let j = 0; j < panels.length && !hit; j++) {
      const p = panels[j],
        ax = p.axis,
        ua = ax === 0 ? 2 : 0;
      let on = N[i0 * 3 + ax] > 0.99;
      for (let k = 0; k < 3 && on; k++) on = Math.abs(P[I[t + k] * 3 + ax] - p.at) < 0.002;
      if (p.pier && !on) {
        for (const [s, u] of [
          [0, p.u0],
          [1, p.u1],
        ])
          if (
            p.open[s] &&
            Math.abs(N[i0 * 3 + 2]) > 0.99 &&
            [0, 1, 2].every((k) => Math.abs(P[I[t + k] * 3 + 2] - u) < 0.002 && P[I[t + k] * 3] > p.at - p.pier - 0.002)
          ) {
            let poly = [0, 1, 2].map((k) => get(I[t + k]));
            const [A, B] = clip(poly, 1, p.v0, 1);
            if (A.length > 2) inside[j].push(Object.assign(A, { ret: 1 }));
            if (B.length > 2) extra.push(B);
            hit = true;
            break;
          }
        continue;
      }
      if (!on) continue;
      let poly = [0, 1, 2].map((k) => get(I[t + k]));
      const out = [];
      for (const [a, val, s] of [
        [ua, p.u0, 1],
        [ua, p.u1, -1],
        [1, p.v0, 1],
        [1, p.v1, -1],
      ]) {
        if (poly.length < 3) break;
        const [A, B] = clip(poly, a, val, s);
        poly = A;
        if (B.length > 2) out.push(B);
      }
      if (poly.length > 2) {
        inside[j].push(poly);
        extra.push(...out.map((o) => Object.assign(o, { from: j + 1 })));
        hit = true;
      }
    }
    if (!hit) keep.push(I[t], I[t + 1], I[t + 2]);
  }
  const rest = [];
  while (extra.length) {
    const o = extra.pop();
    let done = false;
    for (let j = o.from ?? panels.length; j < panels.length && !done; j++) {
      const p = panels[j],
        ax = p.axis,
        ua = ax === 0 ? 2 : 0;
      if (!(o[0][3 + ax] > 0.99 && o.every((v) => Math.abs(v[ax] - p.at) < 0.002))) continue;
      let poly = [...o];
      const out = [];
      for (const [a, val, s] of [
        [ua, p.u0, 1],
        [ua, p.u1, -1],
        [1, p.v0, 1],
        [1, p.v1, -1],
      ]) {
        if (poly.length < 3) break;
        const [A, B] = clip(poly, a, val, s);
        poly = A;
        if (B.length > 2) out.push(B);
      }
      if (poly.length > 2) {
        inside[j].push(poly);
        extra.push(...out.map((q) => Object.assign(q, { from: j + 1 })));
        done = true;
      }
    }
    if (!done) rest.push(o);
  }
  return { keep, rest, inside };
}
function geom(polys, base, keep, shift) {
  const n0 = base ? base.position.length / 3 : 0;
  let n = n0,
    m = keep ? keep.length : 0;
  for (const p of polys) {
    n += p.length;
    m += (p.length - 2) * 3;
  }
  const G = {};
  let o = 0;
  for (const [a, w] of ATT) {
    const A = (G[a] = new Float32Array(n * w));
    if (base) A.set(base[a]);
    let i = n0;
    for (const p of polys)
      for (const v of p) {
        for (let k = 0; k < w; k++) A[i * w + k] = v[o + k];
        if (shift && a === 'position') shift(A, i * 3, p);
        i++;
      }
    o += w;
  }
  const I = (G.index = new Uint32Array(m));
  if (keep) I.set(keep);
  let q = keep ? keep.length : 0,
    i = n0;
  for (const p of polys) {
    for (let k = 1; k < p.length - 1; k++) {
      I[q++] = i;
      I[q++] = i + k;
      I[q++] = i + k + 1;
    }
    i += p.length;
  }
  return G;
}

export default {
  textures: [{ name: TEX, h: 'geo-h.png', m: 'geo-m.png', gain: 1, cav: 0 }],
  materials(M, { engine, tex, K }) {
    const src = M.brick?.wgsl && tex[TEX] != null ? edit(M.brick.wgsl) : null;
    if (!src || !src.includes('fn materialSurface(si: SurfaceIn) -> Surface {')) {
      console.warn('nave brick geo: brick surface not recognised');
      return;
    }
    M[MAT] = {
      ...M.brick,
      kind: 'custom',
      name: MAT,
      noMerge: true,
      noGI: true,
      translucentShadow: false,
      vertexWgsl: vertex(K),
      shadeWgsl: shade(M.brick.shadeWgsl?.replace(/\bxShade\b/g, 'srfNaveBrickGeoPrevShade')),
      wgsl:
        K.wgsl +
        lib(tex[TEX]) +
        src.replace(
          'fn materialSurface(si: SurfaceIn) -> Surface {',
          'fn srfNaveBrickGeoPrev(si: SurfaceIn) -> Surface {',
        ) +
        main,
    };
    engine.naveBrickGeo = { data: load(), stats: {} };
    engine.naveBrickGeo.data.catch(() => 0);
  },
  async late(parts, { engine, opts }) {
    const st = engine?.naveBrickGeo;
    if (!st || opts?.draft) return parts;
    const D = await st.data;
    st.data = null;
    const t0 = performance.now();
    const meshes = buildBricks(D),
      add = [];
    st.orig = new Map();
    const res = parts.map((part) => {
      const mine = PANELS.filter((p) => p.part === part.name);
      if (!mine.length || !part.geometry?.index) return part;
      const put = (p, m) => {
        if (!m.I.length) return;
        st.stats[p.id] = m.I.length / 3;
        add.push({
          name: 'nave_brick_geo-' + p.id,
          mat: MAT,
          hrPlantSkip: true,
          geometry: m.build(),
          castShadow: false,
          noLod: true,
          boundsPad: 0.3,
        });
      };
      const joined = [];
      const join = (p, m) => {
        if (m.I.length) {
          st.stats[p.id] = m.I.length / 3;
          joined.push(m);
        }
      };
      for (const p of mine) if (p.pier) join(p, meshes[p.i]);
      const ps = mine.filter((p) => !p.pier);
      const { keep, rest, inside } = split(part.geometry, ps);
      const all = inside.flat();
      if (!all.length) return part;
      const { perf, ...base } = part;
      add.push({ ...base, name: 'nave_brick_geo-old-' + part.name, geometry: geom(all), castShadow: false });
      const back = geom(all);
      for (let i = 0; i < back.index.length; i += 3) {
        const t = back.index[i + 1];
        back.index[i + 1] = back.index[i + 2];
        back.index[i + 2] = t;
      }
      add.push({ ...base, name: 'nave_brick_geo-back-' + part.name, geometry: back, noLod: true });
      ps.forEach((p, j) => {
        if (!inside[j].length) return;
        let m = meshes[p.i];
        if (p.kind === 1) {
          const tris = [],
            ua = p.axis === 0 ? 2 : 0;
          for (const poly of inside[j])
            for (let k = 1; k < poly.length - 1; k++)
              for (const v of [poly[0], poly[k], poly[k + 1]])
                tris.push([v[ua], v[1], v[8], v[9], v[10], v[11], v[17], v[18]]);
          m = buildSheet(p, D.grids[p.i], tris);
        }
        if (p.kind === 1) put(p, m);
        else join(p, m);
      });
      if (joined.length) {
        put({ id: part.name }, joinMeshes(joined));
        delete st.stats[part.name];
      }
      const cut = geom(rest, part.geometry, keep);
      st.orig.set(cut, part);
      return { ...base, geometry: cut };
    });
    st.stats.ms = Math.round(performance.now() - t0);
    return res.concat(add);
  },
  object(p, o, engine) {
    const st = engine?.naveBrickGeo;
    if (st?.orig && engine.parts) {
      const O = st.orig;
      st.orig = null;
      engine.parts = engine.parts
        .filter((q) => !q.name?.startsWith('nave_brick_geo-'))
        .map((q) => O.get(q.geometry) || q);
    }
    if (o && st && p.name?.startsWith('nave_brick_geo-')) {
      if (p.name.startsWith('nave_brick_geo-back')) o.noGI = true;
      else {
        o.naveBrickGeo = p.name.startsWith('nave_brick_geo-old') ? -1 : 1;
        if (o.naveBrickGeo > 0) o.noGI = true;
      }
    }
    return o;
  },
  build({ r, K }) {
    const objs = (r.objects || []).filter((o) => o.naveBrickGeo);
    if (!objs.length) return null;
    let live = false,
      away = false;
    const apply = () => {
      live = true;
      const on = K.strength() > 0.01 && !away;
      for (const o of objs) o.visible = o.naveBrickGeo > 0 === on;
    };
    const hook = (cam) => {
      const c = cam?.position;
      if (!live || !c) return;
      const a = c[2] > -7 || c[0] > 3;
      if (a !== away) {
        away = a;
        apply();
      }
    };
    r.frameHooks?.push(hook);
    return {
      update: apply,
      dispose: () => {
        const i = r.frameHooks?.indexOf(hook) ?? -1;
        if (i >= 0) r.frameHooks.splice(i, 1);
      },
    };
  },
};
