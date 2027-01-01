import { smin, meshField, neighbors, computeNormals } from './field.js';
import { buildTrunk } from './trunk.js';
import { buildLegs } from './legs.js';
import { buildHead } from './head.js';
import { blendCoat, ss } from './coat.js';
import { bindSkin } from './skin.js';
import { fitPelt, relaxFlow } from './pelt_fit.js';
import { lerp, clamp, dot, sub, scale, norm } from '../../engine/math.js';

export const PART = { trunk: 0, head: 1, fore: 2, hind: 3, extra: 4 };

export function buildBody(skel, seed = 1) {
  const trunk = buildTrunk(skel),
    legs = buildLegs(skel),
    head = buildHead(skel);
  const field = (x, y, z) => {
    const az = z < 0 ? -z : z;
    let d = trunk.field(x, y, z);
    d = smin(d, head.field(x, y, z), head.blend);
    d = smin(d, legs.fore(x, y, az) + trunk.limbInset(x, y, true), legs.blendFore);
    d = smin(d, legs.hind(x, y, az) + trunk.limbInset(x, y, false), legs.blendHind);
    return d;
  };
  const near = (v, c, r) => 1 - ss(r, r + 0.05, Math.abs(v - c));
  const ax = skel.atlas[0];
  const sx = (x) =>
    Math.min(
      lerp(0.0075, 0.0036, ss(ax - 0.04, ax + 0.03, x)),
      lerp(0.0075, 0.005, Math.max(near(x, skel.fore.ball[0], 0.06), near(x, skel.hind.ball[0], 0.06))),
      x < -0.3 ? 0.011 : 1,
    );
  const sy = (y) =>
    Math.min(
      lerp(0.0036, 0.0068, ss(0.04, 0.2, y)),
      lerp(0.0068, 0.0036, ss(skel.atlas[1] - 0.08, skel.atlas[1] - 0.04, y)),
    );
  const sz = (z) => 0.0045;
  const skin = meshField(
    field,
    [skel.tail[8][0] - 0.03, -0.012, -0.1],
    [skel.marks.nose[0] + 0.03, skel.atlas[1] + 0.08, 0.1],
    [sx, sy, sz],
  );
  const extras = [...(head.meshes || []), ...(legs.meshes || [])];
  const nv = skin.count + extras.reduce((a, m) => a + m.count, 0);
  const data = new Float32Array(nv * 20),
    extra = new Float32Array(nv * 8);
  const part = new Uint8Array(nv),
    partW = new Float32Array(nv * 4);
  const fixed = new Array(nv).fill(null);
  const idx = [];
  for (const i of skin.idx) idx.push(i);
  const write = (v, P, N, o, s) => {
    const n = [N[o], N[o + 1], N[o + 2]];
    let c = s.comb;
    if (s.len > 0) {
      c = sub(c, scale(n, dot(c, n)));
      if (Math.hypot(...c) < 1e-3) c = Math.abs(n[1]) < 0.9 ? [0, -1, 0] : [-1, 0, 0];
      c = sub(c, scale(n, dot(c, n)));
    }
    c = norm(c);
    data.set(
      [
        P[o],
        P[o + 1],
        P[o + 2],
        s.len,
        n[0],
        n[1],
        n[2],
        s.density,
        c[0],
        c[1],
        c[2],
        s.clump,
        ...s.root,
        s.region,
        ...s.tip,
        s.stiff,
      ],
      v * 20,
    );
    const bl = s.blink || [0, 0, 0];
    extra.set([s.mat || 0, ...(s.loc || [0, 0, 0]), bl[0], bl[1], bl[2], s.ao ?? 1], v * 8);
    if (s.bones) fixed[v] = s.bones.map(([b, w]) => [typeof b === 'string' ? skel.index[b] : b, w]);
  };
  for (let v = 0; v < skin.count; v++) {
    const o = v * 3,
      p = [skin.pos[o], skin.pos[o + 1], skin.pos[o + 2]],
      n = [skin.nrm[o], skin.nrm[o + 1], skin.nrm[o + 2]];
    const az = Math.abs(p[2]),
      sg = p[2] < 0 ? -1 : 1;
    const d = [
      trunk.field(...p),
      head.field(...p),
      legs.fore(p[0], p[1], az) + trunk.limbInset(p[0], p[1], true),
      legs.hind(p[0], p[1], az) + trunk.limbInset(p[0], p[1], false),
    ];
    const dm = Math.min(...d),
      k = [0.02, head.coatBlend ?? 0.02, legs.coatBlend ?? 0.015, legs.coatBlend ?? 0.015];
    const w = d.map((q, i) => Math.exp(-(q - dm) / (k[i] * 0.5)));
    const sum = w[0] + w[1] + w[2] + w[3];
    for (let i = 0; i < 4; i++) partW[v * 4 + i] = w[i] /= sum;
    part[v] = d.indexOf(dm);
    const base = trunk.paint(p, n);
    let s = base;
    if (w[1] > 0.01) s = blendCoat(s, head.paint(p, n, base), w[1]);
    const pm = [p[0], p[1], az],
      nm = [n[0], n[1], n[2] * sg];
    for (const i of [2, 3])
      if (w[i] > 0.01) {
        const l = legs.paint(pm, nm, i === 2, base);
        l.comb = [l.comb[0], l.comb[1], l.comb[2] * sg];
        s = blendCoat(s, l, w[i] / (w[i] + w[0] + w[1] + 1e-6));
      }
    write(v, skin.pos, skin.nrm, o, trunk.finish(s, p, n));
  }
  let base = skin.count;
  for (const m of extras) {
    const N = m.nrm || computeNormals(m.pos, m.idx);
    for (let i = 0; i < m.count; i++) {
      part[base + i] = PART.extra;
      write(base + i, m.pos, N, i * 3, m.attr(i));
    }
    for (const i of m.idx) idx.push(base + i);
    base += m.count;
  }
  const indices = Uint32Array.from(idx);
  const adj0 = neighbors(nv, indices);
  relaxFlow(data, skin.count, adj0);
  const pelt = fitPelt({ data, n: skin.count, nv, partW, adj: adj0, trunk });
  const body = {
    vertexCount: nv,
    skinCount: skin.count,
    data,
    extra,
    indices,
    part,
    partW,
    fixed,
    field,
    parts: { trunk, legs, head },
    adj: adj0,
    pelt,
    fit: { ...trunk.fit, ...pelt.fit },
  };
  Object.assign(body, bindSkin(body, skel));
  return body;
}
