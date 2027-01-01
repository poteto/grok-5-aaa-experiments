const WHAT = {
  trainGroup: 'loose train wheels and bridge',
  toolRow: 'two screwdrivers and two tweezers',
  dishL: 'brass screw dish',
  dishR: 'brass screw dish',
  jobTray: 'wooden sorting tray with parts',
  smallTray: 'small wooden parts tray',
  driverRest: 'walnut rest with five screwdrivers',
  driverStand: 'screwdriver stand',
  oilStand: 'oil stand',
  loupe: 'loupe',
  loupeL: 'loupe',
  tweezerRun: 'six tweezers',
  case: 'cased movement on a walnut stand',
  brush: 'brush',
  pegwood: 'six pegwood sticks',
  blower: 'dust blower',
  pulledDrawer: 'pulled-out drawer',
  waiting: 'waiting watches',
  holder2: 'spare holder with movement',
  tag2: 'repair tag',
  nearSlip: 'oil slip',
  drawingL: 'technical drawing',
  catPage: 'price list',
  'kiln.hunter': 'open hunter pocket watch',
  'kiln.punchBlock': 'punch block with punches',
  'kiln.taggedWatch': 'tagged watch',
  'kiln.springCard': 'mainspring card',
  'kiln.setters': 'hand setters',
  'kiln.truing': 'truing caliper',
  'kiln.bezelStack': 'stack of bezels',
  'kiln.jacot': 'Jacot tool',
};
const BIT = {
  tag: 'tag',
  back: 'case back',
  wheel: 'wheel',
  ratchet: 'ratchet',
  balance: 'balance',
  screws: 'screws',
  lever: 'lever',
  bridge: 'bridge',
};
export function placements(F) {
  const out = [],
    K = F.kiln || {},
    near = (K.near && K.near.placed) || [],
    kiln = K.placed || [];
  const count = {};
  for (const it of F.items) count[it.name] = (count[it.name] || 0) + 1;
  for (const it of F.items) {
    const a = ((it.rot || 0) * Math.PI) / 180,
      cs = Math.cos(a),
      sn = Math.sin(a),
      ext = it.ext || [it.r * 2, it.r * 2],
      mid = it.mid || [0, 0];
    const cx = it.x + mid[0] * cs + mid[1] * sn,
      cz = it.z - mid[0] * sn + mid[1] * cs;
    let h = it.h,
      what = WHAT[it.name] || WHAT[it.kind] || '',
      loose = it.name === 'kiln.near',
      bit = null;
    const at = (q) => Math.abs(q.x - it.x) < 1.5 && Math.abs(q.z - it.z) < 1.5;
    if (loose) {
      const q = near.find(at);
      if (q) {
        bit = BIT[q.name] || q.name;
        h = Math.max(h, q.h);
      }
    } else if (/^kiln\./.test(it.name)) {
      const q = kiln.find(at);
      if (q) h = Math.max(h, q.h);
    }
    const generic = ['sheet', 'fill', 'more', 'note'].includes(it.name) || count[it.name] > 1;
    const base = ['sheet', 'fill', 'more', 'note'].includes(it.name) && it.kind ? it.kind : it.name;
    out.push({
      name: it.name,
      kind: it.kind,
      id: generic ? `${base}@${Math.round(it.x)},${Math.round(it.z)}` : base,
      what,
      loose,
      bit,
      cx,
      cz,
      cs,
      sn,
      rot: it.rot || 0,
      hx: ext[0] / 2,
      hz: ext[1] / 2,
      y0: (it.lift || 0) - Math.abs(it.slope || 0) * ext[0],
      y1: h,
      flat: it.kind === 'underlay',
      area: Math.max(1, ext[0] * ext[1]),
    });
  }
  const groups = [];
  for (const p of out)
    if (p.loose) {
      let g = groups.find((q) => Math.hypot(q.x - p.cx, q.z - p.cz) < 55);
      if (!g) groups.push((g = { x: p.cx, z: p.cz, m: [] }));
      g.m.push(p);
      p.group = g;
    }
  for (const g of groups) {
    const x = g.m.reduce((s, p) => s + p.cx, 0) / g.m.length,
      z = g.m.reduce((s, p) => s + p.cz, 0) / g.m.length;
    const kinds = [...new Set(g.m.map((p) => p.bit).filter(Boolean))];
    for (const p of g.m) {
      p.id = `loose@${Math.round(x)},${Math.round(z)}`;
      p.what = `${g.m.length} loose bits: ${kinds.slice(0, 6).join(', ')}`;
    }
  }
  return out;
}
const inside = (p, b, pad) => {
  const x = (b[0] + b[3]) / 2 - p.cx,
    z = (b[2] + b[5]) / 2 - p.cz,
    u = x * p.cs - z * p.sn,
    v = x * p.sn + z * p.cs;
  if (Math.abs(u) > p.hx + pad || Math.abs(v) > p.hz + pad || b[1] < p.y0 - 4 - pad || b[4] > p.y1 + 4 + pad)
    return false;
  const ex = Math.abs(p.cs) * p.hx + Math.abs(p.sn) * p.hz,
    ez = Math.abs(p.sn) * p.hx + Math.abs(p.cs) * p.hz;
  return b[0] > p.cx - ex - pad && b[3] < p.cx + ex + pad && b[2] > p.cz - ez - pad && b[5] < p.cz + ez + pad;
};
export function segment(P, I, F, list = placements(F)) {
  const n = P.length / 3,
    T = I.length / 3;
  const up = new Int32Array(n);
  for (let i = 0; i < n; i++) up[i] = i;
  const find = (i) => {
    while (up[i] !== i) {
      up[i] = up[up[i]];
      i = up[i];
    }
    return i;
  };
  const join = (a, b) => {
    a = find(a);
    b = find(b);
    if (a < b) up[b] = a;
    else if (b < a) up[a] = b;
  };
  for (let t = 0; t < I.length; t += 3) {
    join(I[t], I[t + 1]);
    join(I[t], I[t + 2]);
  }
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const k = Math.round(P[i * 3] * 20) + ',' + Math.round(P[i * 3 + 1] * 20) + ',' + Math.round(P[i * 3 + 2] * 20),
      j = seen.get(k);
    if (j === undefined) seen.set(k, i);
    else join(j, i);
  }
  const pieces = new Map();
  for (let t = 0; t < T; t++) {
    const r = find(I[t * 3]);
    let s = pieces.get(r);
    if (!s) pieces.set(r, (s = { b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], n: 0 }));
    s.n++;
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k] * 3;
      for (let a = 0; a < 3; a++) {
        const x = P[v + a];
        if (x < s.b[a]) s.b[a] = x;
        if (x > s.b[a + 3]) s.b[a + 3] = x;
      }
    }
  }
  const order = [...pieces.values()];
  for (const s of order) {
    s.c = list.filter((p) => Math.abs(p.cx - s.b[0]) < p.hx + p.hz + 400 && inside(p, s.b, 1.5));
    if (!s.c.length) s.c = list.filter((p) => inside(p, s.b, 8));
    const sz = Math.max(1, (s.b[3] - s.b[0]) * (s.b[5] - s.b[2]));
    s.c.sort((a, b) => a.flat - b.flat || Math.abs(Math.log(a.area / sz)) - Math.abs(Math.log(b.area / sz)));
    s.p = s.c[0] || null;
  }
  let last = null;
  for (const s of order) {
    if (s.c.length === 1) last = s.p;
    else if (last && s.c.includes(last)) s.p = last;
    else last = s.p;
  }
  last = null;
  for (let i = order.length - 1; i >= 0; i--) {
    const s = order[i];
    if (s.c.length === 1) last = s.p;
    else if (last && s.c.includes(last) && s.c.length > 1) {
      s.q = last;
    } else last = null;
  }
  for (let i = 0; i < order.length; i++) {
    const s = order[i];
    if (s.q && s.p !== s.q && s.c.length > 1 && (i === 0 || order[i - 1].p !== s.p || order[i - 1].c.length > 1))
      s.p = s.q;
  }
  const out = [],
    idx = new Map(),
    of = new Int32Array(T).fill(-1);
  for (let t = 0; t < T; t++) {
    const s = pieces.get(find(I[t * 3])),
      p = s.p;
    if (!p) continue;
    let k = idx.get(p.id);
    if (k === undefined) {
      k = out.length;
      idx.set(p.id, k);
      out.push({
        id: p.id,
        name: p.name,
        kind: p.kind,
        what: p.what,
        loose: p.loose,
        tris: 0,
        min: [1e9, 1e9, 1e9],
        max: [-1e9, -1e9, -1e9],
        verts: [],
        box: p.loose ? null : { c: [p.cx, p.cz], half: [p.hx, p.hz], rot: p.rot, y: [p.y0, p.y1] },
      });
    }
    of[t] = k;
    const o = out[k];
    o.tris++;
    for (let j = 0; j < 3; j++) {
      const v = I[t * 3 + j];
      for (let a = 0; a < 3; a++) {
        const x = P[v * 3 + a];
        if (x < o.min[a]) o.min[a] = x;
        if (x > o.max[a]) o.max[a] = x;
      }
    }
  }
  const vo = new Int32Array(n).fill(-1);
  for (let t = 0; t < T; t++) for (let j = 0; j < 3; j++) vo[I[t * 3 + j]] = of[t];
  const used = new Uint8Array(n);
  for (let i = 0; i < I.length; i++) used[I[i]] = 1;
  for (let v = 1; v < n; v++) if (!used[v]) vo[v] = vo[v - 1];
  for (let v = 0; v < n;) {
    let e = v + 1;
    while (e < n && vo[e] === vo[v]) e++;
    if (vo[v] >= 0) out[vo[v]].verts.push([v, e]);
    v = e;
  }
  return { of, list: out };
}
export const regionOf = (prop) => {
  const R = prop.verts;
  return (x, y, z, v) => {
    for (let i = 0; i < R.length; i++) if (v >= R[i][0] && v < R[i][1]) return true;
    return false;
  };
};
