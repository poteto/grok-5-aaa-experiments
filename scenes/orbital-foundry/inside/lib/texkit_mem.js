const NEED = {
  'hull.wear': [535, 665, 521, 311, 158, 1079, 148, 264, 66, 201, 0, 954],
  'texhard.surf': [144, 152, 111, 130, 53, 65, 150, 345, 312, 661, 326, 53],
  'texcover.sewn': [176, 237, 325, 370, 116, 0, 0, 239, 0, 109, 565, 0],
  'texcargo.soft': [343, 308, 266, 265, 103, 37, 1048, 248, 793, 60, 0, 52],
  'hull.steelweld': [32, 41, 42, 22, 15, 93, 9, 44, 12, 23, 0, 75],
  'hull.steelgrain': [42, 58, 42, 42, 19, 613, 211, 242, 158, 248, 0, 638],
  'hull.steel4': [7, 28, 0, 0, 0, 255, 0, 38, 54, 78, 0, 163],
  'texmore.trim': [0, 0, 6, 6, 0, 0, 0, 0, 15, 0, 0, 0],
};

const NEED_IN = {
  'suit.body': [350, 345, 360, 445, 436, 481, 0],
  'suit.decal': [38, 34, 3, 42, 49, 15, 0],
  'pay.surf': [227, 309, 407, 133, 22, 0, 99],
  'soft.mid': [323, 340, 86, 272, 110, 305, 92],
  'soft.fine': [85, 84, 99, 170, 133, 156, 261],
  'hard.atlas': [510, 523, 448, 407, 685, 329, 942],
  'foil.fine': [13, 13, 209, 53, 7, 20, 0],
};
const LAYERS = { 'texhard.surf': 22, 'texcover.sewn': 4, 'texmore.trim': 2, 'texcargo.soft': 10, 'hull.steelweld': 3 };

const REPLACED = { 'hull.steelweld': ['skin_steel.welds'] };

const TILE = 160,
  TILE_MORE = 30,
  RECT = 400,
  ONE = 450,
  ALL = 1400;

const INSIDE = { bay: 1600, crew: 800, other: 500 };
const groupOf = (n) => (/^(soft|hard|bay|mats)\./.test(n) ? 'bay' : /^(suit|pay|crew)\./.test(n) ? 'crew' : 'other');
const SPARE = 1.1,
  TILE_BYTES = 136 * 136 * 4,
  MB = 1048576;
/* 
                                                                                     
                                                              
 */
export function sizePool(surfs, cfg = {}, inside = false) {
  const given = cfg.need && typeof cfg.need === 'object' ? cfg.need : {};
  const table = { ...(inside ? NEED_IN : NEED), ...given };
  const cols = Math.max(
    1,
    ...[...Object.values(table), ...surfs.map((s) => s.spec?.need)].map((v) => (Array.isArray(v) ? v.length : 1)),
  );
  const rows = [],
    groups = {};
  let known = 0,
    guessed = 0;
  for (const s of surfs) {
    const hint = s.spec?.need,
      row = given[s.name] ?? (hint == null ? table[s.name] : null),
      own = row ?? hint;
    const r = { s, g: null };
    if (own != null) {
      known++;
      const more =
        hint == null && given[s.name] == null && LAYERS[s.name] && s.layers > LAYERS[s.name]
          ? Math.sqrt(s.layers / LAYERS[s.name])
          : 1;
      const at = (v, i) => +(Array.isArray(v) ? (v[i] ?? 0) : (v ?? 0)) || 0;
      const fl = row != null && hint != null ? hint : 0,
        one = !Array.isArray(fl);
      r.v = Array.from({ length: cols }, (_, i) => Math.max(at(own, i) * more, one ? 0 : at(fl, i)));
      if (one && +fl > 0) {
        const top = Math.max(...r.v);
        if (top < +fl) r.v[r.v.indexOf(top)] = +fl;
      }
    } else {
      guessed++;
      let n;
      if (s.rep) {
        n = Math.min(RECT, TILE + TILE_MORE * (s.layers - 1));
        r.g = 'all';
      } else if (inside) {
        r.g = groupOf(s.name);
        n = INSIDE[r.g];
      } else {
        n = RECT;
        r.g = 'all';
      }
      n = Math.min(s.pages, n);
      r.v = new Array(cols).fill(n);
      r.n = n;
      groups[r.g] = (groups[r.g] || 0) + n;
    }
    rows.push(r);
  }
  for (const r of rows)
    if (r.g) {
      const k = Math.min(1, (INSIDE[r.g] || ALL) / groups[r.g]);
      r.v = r.v.map((x) => x * k);
    }
  const spare = +cfg.spare || SPARE,
    byClass = {},
    pinned = {},
    most = {};
  for (const p of [1, 2, 3]) {
    const mine = rows.filter((r) => r.s.planes === p);
    if (!mine.length) continue;
    let peak = 0;
    for (let i = 0; i < cols; i++)
      peak = Math.max(
        peak,
        mine.reduce((a, r) => a + Math.min(r.s.pages, r.v[i]), 0),
      );
    const lone = Math.max(0, ...mine.filter((r) => r.g).map((r) => Math.min(r.s.pages, ONE)));
    peak = Math.max(peak, lone);
    pinned[p] = mine.reduce((a, r) => a + r.s.pinned, 0);
    most[p] = mine.reduce((a, r) => a + r.s.pages, 0);
    byClass[p] = Math.min(most[p], Math.max(Math.ceil(peak * spare) + pinned[p] + 16, pinned[p] * 4 + 8, 64));
  }
  const tiles = () => Object.entries(byClass).reduce((a, [p, n]) => a + p * n, 0);
  const capMB = Math.min(600, +cfg.poolMax || (inside ? 224 : 320)),
    capT = Math.floor((capMB * MB) / TILE_BYTES / 96) * 96;
  if (tiles() > capT) {
    const k = capT / tiles();
    for (const p in byClass) byClass[p] = Math.max(Math.min(most[p], pinned[p] * 2 + 16), Math.floor(byClass[p] * k));
  }
  const mb = Math.max(16, (Math.ceil(tiles() / 96) * 96 * TILE_BYTES) / MB + 0.01);
  return { mb, byClass, known, guessed };
}

const ident = (s) =>
  String(s)
    .replace(/[^A-Za-z0-9_]/g, '_')
    .replace(/__+/g, '_');
const symOf = (n) => (String(n).startsWith('TX_') ? String(n) : 'TX_' + ident(n));
/*                                                                                                     */
export function release(reg, map, surface, o = {}) {
  (reg.released ||= []).push({ map: symOf(map), by: symOf(surface), o: o || {} });
}
/*                                                                        */
export function replaced(reg, list, maps) {
  const out = new Map(),
    have = new Set(maps.map((m) => m.sym)),
    bySym = new Map(list.map((S) => [S.sym, S]));
  const add = (map, S, o = {}, auto = false) => {
    map = symOf(map);
    if (S && have.has(map) && !out.has(map)) out.set(map, { S, o, auto });
  };
  for (const r of reg.released || []) add(r.map, bySym.get(r.by), r.o);
  for (const S of list) {
    const r = S.spec.replaces;
    if (typeof r === 'string' || Array.isArray(r)) for (const m of [].concat(r)) add(m, S);
    else if (r && typeof r === 'object') for (const m in r) if (r[m] !== false) add(m, S, r[m] === true ? {} : r[m]);
    add(S.sym, S, { same: true });
    for (const m of REPLACED[S.name] || []) add(m, S, {}, true);
  }
  return out;
}
const F = (v) => {
  const s = String(+(+v).toPrecision(8));
  return /[.e]/.test(s) ? s : s + '.0';
};
const V2 = (a, b) => `vec2f(${F(a)}, ${F(b)})`;
const pair = (v, d) => (v == null ? [d, d] : Array.isArray(v) ? [+v[0], +(v[1] ?? v[0])] : [+v, +v]);
/*                                                                                                            */
export function aliasCode(m, need, code) {
  const { S, o } = m.by,
    i = m.id,
    j = i + 50000;
  const [ox, oy, sx, sy] = m.xf,
    sc = pair(o.scale, 1),
    off = pair(o.offset, 0);
  const kx = sx * S.size[0] * sc[0],
    ky = sy * S.size[1] * sc[1];
  const U = (u) => `((${u} - ${V2(ox, oy)}) * ${V2(kx, ky)} + ${V2(S.origin[0] + off[0], S.origin[1] + off[1])})`,
    D = (d) => `(${d} * ${V2(kx, ky)})`;
  const l0 = Math.max(0, o.layer | 0),
    L = S.layers > 1 ? `min(k, ${m.layers - 1}u) + ${l0}u` : '0u';
  const raw = S.pack === 3,
    inner = new Set(['k']);
  const nrm = need.has('n') && !raw;
  if (nrm) inner.add('n');
  const A3 = 'uv: vec2f, dx: vec2f, dy: vec2f',
    get = (k, u = 'uv', a = 'dx', b = 'dy') => `tx_k${j}(${U(u)}, ${k}, ${D(a)}, ${D(b)})`;
  const out = [code(S, j, inner)];
  if (need.has('s') || need.has('t') || (need.has('n') && raw))
    out.push(`fn tx_s${i}(${A3}) -> vec4f { return ${get(l0 + 'u')}; }`);
  if (need.has('k')) out.push(`fn tx_k${i}(uv: vec2f, k: u32, dx: vec2f, dy: vec2f) -> vec4f { return ${get(L)}; }`);
  if (need.has('l'))
    out.push(
      `fn tx_l${i}(uv: vec2f, lod: f32) -> vec4f { let e = exp2(max(lod, 0.0)) / ${V2(m.w * sx, m.h * sy)}; return ${get(l0 + 'u', 'uv', 'vec2f(e.x, 0.0)', 'vec2f(0.0, e.y)')}; }`,
    );
  if (need.has('m'))
    out.push(
      `fn tx_m${i}(uv: vec2f, e: f32) -> f32 { return tx_edge((uv - ${V2(ox, oy)}) * ${V2(sx, sy)}, e * abs(${V2(sx, sy)})); }`,
    );
  if (need.has('z')) out.push(`fn tx_z${i}() -> vec2f { return ${V2(m.w, m.h)}; }`);
  if (need.has('n'))
    out.push(
      `fn tx_n${i}(${A3}) -> vec4f { return ${raw ? `tx_unpack(tx_s${i}(uv, dx, dy))` : `tx_n${j}(${U('uv')}, ${D('dx')}, ${D('dy')})`}; }`,
    );
  if (need.has('t'))
    out.push(`fn tx_t${i}(p: vec3f, n: vec3f, dpx: vec3f, dpy: vec3f) -> vec4f { let w = tx_w3(n); var r = vec4f(0.0);
  if (w.x > 0.0) { r += w.x * tx_s${i}(p.zy, dpx.zy, dpy.zy); } if (w.y > 0.0) { r += w.y * tx_s${i}(p.xz, dpx.xz, dpy.xz); } if (w.z > 0.0) { r += w.z * tx_s${i}(p.xy, dpx.xy, dpy.xy); } return r; }`);
  return out.join('\n');
}
