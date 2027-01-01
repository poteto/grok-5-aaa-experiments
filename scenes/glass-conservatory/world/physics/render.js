import { rebase } from './rebase.js';
import { ghost } from '../j8/mesh.js';

const VS = /* wgsl */ `
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f {
  let ia = 1u + 2u * u32(v.wind.x + 0.5); let ib = 1u + 2u * u32(v.wind.y + 0.5); let o = select(0u, 1u, vPrev > 0.5);
  let a = instances[ia + o]; let b = instances[ib + o];
  let r0 = mix(b.m0, a.m0, v.wind.z); let r1 = mix(b.m1, a.m1, v.wind.z); let r2 = mix(b.m2, a.m2, v.wind.z);
  if (vPrev < 0.5) {
    vN = norm_safe(vec3f(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n)));
    vVary = vec4f(9.0, 9.0, 0.0, 0.0);
    if (v.wind.w >= 0.0) {
      let q = instances[ia].params; let e = instances[ia + 1u].params;
      let pk = u32(v.wind.w + 0.5);
      let c = vec2f(f32(pk >> 12u) / 4095.0 * 1.5 - 0.5, f32(pk & 4095u) / 4095.0 * 2.4 - 1.2);
      vVary = vec4f((c - q.zw) / max(e.xy, vec2f(0.03)), q.x, q.y);
    }
  }
  let p = vec4f(wp, 1.0);
  return vec3f(dot(r0, p), dot(r1, p), dot(r2, p));
}`;

function merge(list) {
  if (list.length < 2) return list[0];
  const S = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 },
    nv = list.reduce((s, g) => s + g.geometry.position.length / 3, 0),
    ni = list.reduce((s, g) => s + g.geometry.index.length, 0),
    G = { index: new Uint32Array(ni) };
  for (const k in S) G[k] = new Float32Array(nv * S[k]);
  let v = 0,
    i = 0;
  for (const { geometry: g } of list) {
    for (const k in S)
      if (g[k]) G[k].set(g[k], v * S[k]);
      else if (k === 'color') G[k].fill(1, v * 4, v * 4 + (g.position.length / 3) * 4);
    for (const x of g.index) G.index[i++] = x + v;
    v += g.position.length / 3;
  }
  return { ...list[0], geometry: G };
}

export function drawActs(engine, acts, { shadows = true } = {}) {
  const M = engine.mats,
    dev = engine.device,
    ups = [],
    objects = [];
  for (const act of acts) {
    const R = act.j8 || rebase(act),
      nb = act.bones,
      W = nb * 12,
      D = act.data,
      bufs = [],
      cur = new Float32Array(W),
      old = new Float32Array(W);
    const sample = (t, out) => {
      const x = Math.min(D.n - 1, Math.max(0, (t - D.start) * D.fps)),
        f = Math.max(0, Math.min(D.n - 2, Math.floor(x))),
        g = Math.min(D.n - 1, f + 1),
        a = Math.min(1, x - f),
        o = f * W,
        q = g * W,
        P = R.pose;
      for (let b = 0; b < W; b += 12) {
        const snap =
          (P[o + b] === 0 && P[o + b + 1] === 0 && P[o + b + 2] === 0) ||
          (P[q + b] === 0 && P[q + b + 1] === 0 && P[q + b + 2] === 0);
        for (let j = b; j < b + 12; j++) out[j] = snap ? P[o + j] : P[o + j] + (P[q + j] - P[o + j]) * a;
      }
    };
    const fill = (buf) => {
      for (let k = 0; k < nb; k++) {
        buf.set(cur.subarray(k * 12, k * 12 + 12), 16 + k * 32);
        buf.set(old.subarray(k * 12, k * 12 + 12), 32 + k * 32);
      }
    };
    const bins = new Map();
    for (const g of R.groups) {
      const nv = g.geometry.position.length / 3,
        wind = new Float32Array(nv * 4);
      let kind = g.kind;
      if (kind !== 'still') {
        kind = kind === 'free' ? 'free' : 'rooted';
        for (let v = 0; v < nv; v++) {
          let A = g.bind[v * 3],
            B = g.bind[v * 3 + 1],
            w = g.bind[v * 3 + 2];
          const q = v * 4;
          wind[q] = A;
          wind[q + 1] = B;
          wind[q + 2] = w;
          wind[q + 3] = -1;
        }
      }
      g.geometry = { ...g.geometry, wind };
      g.kind = kind;
      const key = `${kind}|${g.mat}|${g.part.wetness ?? ''}|${g.part.material?.name ?? ''}${g.j8 ? '|' + g.j8.key : ''}`;
      if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push(g);
    }
    sample(0, cur);
    old.set(cur);
    for (const list of bins.values()) {
      const g = merge(list),
        base = g.part.material || M[g.mat] || M.matte,
        G = g.geometry,
        name = `phys-${act.id || act.kind}-${g.kind}-${g.mat}`;
      const j8 = g.j8,
        j8o = (o) =>
          !j8
            ? o
            : j8.ghost
              ? ghost(engine.renderer, o)
              : { ...o, name: name + '-' + j8.name, noGI: true, castShadow: j8.cast, j8: true };
      if (g.kind === 'still') {
        objects.push(
          j8o({
            name,
            geometry: G,
            material: base.doubleSided || g.mat !== 'leaf' ? base : { ...base, doubleSided: true },
            ...(g.mat === 'leaf' ? { giMode: 'foliage' } : {}),
          }),
        );
        continue;
      }
      const free = g.kind === 'free' || !shadows,
        buf = new Float32Array(16 + nb * 32);
      buf.set([
        1,
        0,
        0,
        0,
        0,
        1,
        0,
        0,
        0,
        0,
        1,
        0,
        0,
        0,
        g.part.wetness ?? (g.mat === 'leaf' ? act.wetness || 0 : 0),
        0,
      ]);
      fill(buf);
      const q2 = new Array(16).fill(0);
      if (base.params2) Array.from(base.params2).forEach((v, i) => (q2[i] = v));
      if (free) q2[15] = q2[15] || 1;
      const o = engine.addObject(
        j8o({
          name,
          geometry: G,
          instances: buf,
          instanceCount: 1,
          bounds: R.bounds,
          skin: true,
          noLod: true,
          material: { ...base, noMerge: true, vertexWgsl: VS, params2: q2, doubleSided: true },
          ...(free ? { dynamic: true, noGI: true, castShadow: false, dynShadow: true } : { noGI: true }),
        }),
      );
      if (o) bufs.push({ o, buf });
    }
    let lastT = NaN;
    ups.push((t, back) => {
      const tc = Math.min(D.end, Math.max(D.start, t)),
        tp = Math.min(D.end, Math.max(D.start, back)),
        key = tc * 4096 + tp;
      if (key === lastT) return;
      lastT = key;
      sample(tc, cur);
      sample(tp, old);
      for (const b of bufs) {
        fill(b.buf);
        dev.queue.writeBuffer(b.o.instBuf, 64, b.buf, 16, b.buf.length - 16);
      }
    });
  }
  return {
    objects,
    update: (t, back = Math.max(0, t - 1 / 60)) => {
      for (const u of ups) u(t, back);
    },
  };
}
