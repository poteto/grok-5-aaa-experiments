// texkit_stream.js calls bindLate() once; this file imports nothing.
let K = null;

const warn = (m) => {
  const n = K.REG.notes;
  if (n.includes(m)) return;
  if (n.length < 32) n.push(m);
  console.info('stream: ' + m);
};
export function bindLate(k) {
  K = k;
  K.REG.late ||= new Map();
  K.REG.notes ||= [];
}
const entry = (sym) => {
  let e = K.REG.late.get(sym);
  if (!e) K.REG.late.set(sym, (e = { sym, data: null, ver: 0, subs: new Set(), busy: null }));
  return e;
};
function toLayout(v) {
  if (v && !ArrayBuffer.isView(v) && !Array.isArray(v) && v.table) v = v.table;
  if (v instanceof Float32Array) {
    const o = new Float32Array(Math.max(4, Math.ceil(v.length / 4) * 4));
    o.set(v);
    o.n = Math.ceil(v.length / 4);
    return o;
  }
  if (Array.isArray(v)) {
    const a = v.flat();
    const o = new Float32Array(Math.max(4, Math.ceil(a.length / 4) * 4));
    o.set(a);
    o.n = Math.ceil(a.length / 4);
    return o;
  }
  return null;
}
const same = (a, b) => {
  if ((a.n || 0) !== (b.n || 0)) return false;
  for (let i = 0, n = (a.n || 0) * 4; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
};
/* 
                                                                                      
                                                                                 
                                                                                    
 */
export function streamLayout(name, data) {
  const sym = K.name(name);
  if (K.REG.sealed && !K.REG.late.has(sym)) {
    warn(
      K.REG.list.has(sym)
        ? `${name}: streamLayout after materials exist needs layoutMax in the spec`
        : `${name}: streamLayout for a surface that is not registered; ignored`,
    );
    return Promise.resolve(false);
  }
  const e = entry(sym);
  if (data == null) {
    warn(`${name}: streamLayout called without data`);
    return Promise.resolve(false);
  }
  const ver = ++e.ver;
  const take = (d) => {
    if (ver !== e.ver) return e.busy || true;
    if (e.data && !e.own && same(e.data, d)) return e.last || true;
    e.data = d;
    e.own = false;
    const jobs = [...e.subs].map((f) => {
      try {
        return f(d);
      } catch (err) {
        warn(`${name}: ${err.message || err}`);
      }
    });
    return (e.last = jobs.length ? Promise.all(jobs).then(() => true) : Promise.resolve(true));
  };
  let d;
  try {
    d = toLayout(data);
  } catch (err) {
    warn(`${name}: bad layout: ${err.message || err}`);
    return Promise.resolve(false);
  }
  if (d) {
    const r = take(d);
    e.busy = null;
    return Promise.resolve(r);
  }
  const p = K.layoutOf(data)
    .then(take, (err) => {
      warn(`${name}: ${err.message || err}`);
      return false;
    })
    .finally(() => {
      if (e.busy === p) e.busy = null;
    });
  e.busy = typeof data?.then === 'function' ? null : p;
  return p;
}
/*                                                                                 */
export function lateOpen(S, lay) {
  const max = Math.max(0, Math.floor(+S.spec.layoutMax || 0));
  const had = K.REG.late.get(S.sym);
  if (!max && !had) return { lay, cap: lay.length / 4 };
  const e = entry(S.sym);
  if ((!e.data || e.own) && S.spec.layout != null) {
    e.data = lay;
    e.own = true;
  }
  const d = e.data || lay;
  S.late = { e, cap: Math.max(max, d.n || 0, 1), max };
  return { lay: d, cap: S.late.cap };
}
/*                                             */
export function lateBind(S, device, lb, ub) {
  const L = S.late;
  if (!L) return;
  L.write = (d) => {
    let n = d.n || 0;
    if (n > L.cap) {
      warn(`${S.name}: layout has ${n} entries, layoutMax reserves ${L.cap}; the rest is dropped`);
      n = L.cap;
    }
    if (n) device.queue.writeBuffer(lb, 0, d, 0, n * 4);
    device.queue.writeBuffer(ub, 0, new Uint32Array([n, S.id, S.layers, 0]));
  };
  L.waiting = () => !L.e.data;
  const R = S.relief;
  if (R && !R.from && R.lay >= 4)
    L.blank = (n) => {
      const f = S.fb,
        c = f.color,
        ec = (v) => (S.mul ? v * 0.5 : Math.sqrt(Math.max(0, v))),
        er = S.mul ? (f.rough || 0) + 0.5 : (f.rough ?? 0.5);
      const h = ((R.zero || 0) / (R.depth || 1)) * 0.5 + 0.5;
      const P =
        R.lay === 5
          ? [[0.5, 0.5, ec(c[1]), h]]
          : [
              [ec(c[0]), ec(c[1]), ec(c[2]), er],
              [0.5, 0.5, h, f.cavity ?? 1],
            ];
      return P.map((v) => {
        const w = new Uint8Array(v.map((x) => Math.round(255 * Math.min(1, Math.max(0, x || 0))))),
          a = new Uint32Array(n);
        a.fill(new Uint32Array(w.buffer)[0]);
        return a;
      });
    };
  L.on = (f) => {
    const g = (d) => {
      L.write(d);
      return f();
    };
    L.e.subs.add(g);
    return () => L.e.subs.delete(g);
  };
  if (L.e.data) L.write(L.e.data);
  L.subs = [];
  L.hook = (f) => {
    L.subs.push(L.on(f));
  };
  L.close = () => {
    for (const off of L.subs) off();
    L.subs.length = 0;
  };
}
export const lateCap = (device, cap) => {
  const limit = Math.floor(
    Math.min(device.limits.maxStorageBufferBindingSize || 134217728, device.limits.maxBufferSize || 268435456) / 16,
  );
  return Math.min(cap, limit);
};
/*                                                                                                                */
export function lateCheck(list) {
  const wait = [];
  for (const S of list) {
    const L = S.late;
    if (!L) continue;
    if (L.e.busy) wait.push(L.e.busy.then(() => L.job));
    else if (L.job) wait.push(L.job);
  }
  return wait.length ? Promise.all(wait) : null;
}
/*                                    */
export function lateStats() {
  const m = (K.REG.live?.list || []).filter((S) => S.late && !S.late.e.data).map((S) => S.name),
    n = K.REG.notes;
  return { ...(m.length ? { waiting: m } : {}), ...(n.length ? { notes: n.slice() } : {}) };
}
/*                                                                                */
const F = (v) => {
  const s = String(+(+v).toPrecision(6));
  return /[.e]/.test(s) ? s : s + '.0';
};
/*                                                                                                   */
function farOf(S, cfg) {
  let o = S.spec.far ?? (cfg?.far && (S.rect || Math.max(...(S.size || [0]).map(Math.abs)) >= 4) ? cfg.far : null);
  if (!o) return null;
  if (typeof o !== 'object') o = { bias: o === true ? 1 : +o };
  const bias = Math.max(0, Math.min(4, +(o.bias ?? 1) || 0)),
    from = Math.max(1e-6, +o.from || 0.0015),
    to = Math.max(from * 1.01, +o.to || from * 2);
  return bias > 0 ? { bias, from, to } : null;
}
const farGain = (o) => `exp2(${F(o.bias)} * smoothstep(${F(o.from)}, ${F(o.to)}, max(min(a, b), max(a, b) / 3.0)))`;
function farAttach(B, list) {
  if (!B.core) return;
  const cfgNow = () => B.cfg || K.cfg || K.REG.opts;
  const f0 = B.fetch;
  B.fetch = (S, i) => {
    const code = f0(S, i),
      o = code && farOf(S, cfgNow()),
      head = `fn tx_f${i}(q: vec2f, k: u32, dx: vec2f, dy: vec2f) -> TxQ {`;
    if (!o || !code.includes(head) || !code.includes('tx_plGet')) return code;
    const z = `vec2f(${F(Math.abs(S.size[0]))}, ${F(Math.abs(S.size[1]))})`;
    return (
      code.replace(head, `fn tx_far${i}(q: vec2f, k: u32, dx: vec2f, dy: vec2f) -> TxQ {`) +
      `\nfn tx_f${i}(q: vec2f, k: u32, dx: vec2f, dy: vec2f) -> TxQ { let a = length(dx * ${z}); let b = length(dy * ${z}); let g = ${farGain(o)}; return tx_far${i}(q, k, dx * g, dy * g); }`
    );
  };
  if (!list.some((S) => S.relief) || K.REG.reliefFar) return;
  let c0 = B.code,
    c1;
  const wrap = (c) => (S, i, need) => {
    const code = c(S, i, need),
      o = S.relief && farOf(S, cfgNow());
    if (!o) return code;
    const m = new RegExp(`fn tx_R${i}\\(([^)]*)\\) -> (\\w+) \\{`).exec(code);
    if (!m || !code.slice(m.index).includes('tx_rlMarch(')) return code;
    const args = m[1].split(',').map((x) => x.split(':')[0].trim());
    if (!args.includes('dx') || !args.includes('dy')) return code;
    const call = args.map((x) => (x === 'dx' || x === 'dy' ? x + ' * g' : x)).join(', ');
    return (
      code.replace(m[0], `fn tx_farR${i}(${m[1]}) -> ${m[2]} {`) +
      `\nfn tx_R${i}(${m[1]}) -> ${m[2]} { let a = length(dx); let b = length(dy); let g = ${farGain(o)}; return tx_farR${i}(${call}); }`
    );
  };
  if (c0) c1 = wrap(c0);
  Object.defineProperty(B, 'code', {
    configurable: true,
    enumerable: true,
    get: () => c1,
    set: (c) => {
      c0 = c;
      c1 = c && wrap(c);
    },
  });
}
export function lateAttach(B, list) {
  farAttach(B, list);
  const late = list.filter((S) => S.late);
  if (!late.length) return B;
  const core = B.core;
  for (const S of late)
    if (!S.late.subs?.length && S.bake && B.stats().backend !== 'off')
      warn(`${S.name}: this backend cannot rebake a late layout`);
  if (core?.apply) {
    const a0 = core.apply;
    core.apply = function (keys, o = {}) {
      const w = o.exact && lateCheck(late);
      return w ? w.then(() => a0.call(this, keys, o)) : a0.call(this, keys, o);
    };
  }
  const d0 = B.dispose;
  B.dispose = function () {
    for (const S of late) S.late.close?.();
    return d0.call(this);
  };
  return B;
}

const FOIL = /^TX_foil/i;
/*                                                                                                       */
export function residency(live, cfg, inside) {
  const plain = new Set();
  K.cfg = cfg;
  for (const S of live) {
    if (S.relief) continue;
    const foil = inside && FOIL.test(S.sym) && S.spec.resident !== false && Math.max(S.W, S.H) <= 4096;
    if (cfg.keepAll || foil) {
      S.spec = { ...S.spec, resident: true };
    } else if (S.late && S.spec.resident === undefined) S.spec = { ...S.spec, resident: false };
    if ((foil && cfg.foilCompress !== true) || S.spec.compress === false) plain.add(S);
  }
  return plain;
}
/*                               */
export function joinFlat(A, B, inB) {
  return {
    ...A,
    bind: [...A.bind, ...B.bind],
    wgsl: (A.wgsl || '') + (B.wgsl || ''),
    fetch: (S, i) => (inB.has(S) ? B.fetch(S, i) : A.fetch(S, i)),
    ready: Promise.all([A.ready, B.ready]),
    stats: () => {
      const a = A.stats(),
        b = B.stats(),
        mb = +(a.usedMB + b.usedMB).toFixed(1);
      return {
        ...a,
        poolMB: mb,
        usedMB: mb,
        pages: a.pages + b.pages,
        capacity: a.capacity + b.capacity,
        baked: a.baked + b.baked,
        bakeMs: Math.max(a.bakeMs, b.bakeMs),
        sizes: { ...a.sizes, ...b.sizes },
        uncompressed: Object.keys(b.sizes),
      };
    },
    dispose() {
      A.dispose();
      B.dispose();
    },
  };
}
/*                                                     */
export function renameFlat(B, tag) {
  const re = /\btx_f(a\d+|repeat|clamp)\b/g,
    sub = (_, n) => `tx_f${tag}${n}`;
  for (const e of B.bind) e.name = e.name.replace(re, sub);
  const f0 = B.fetch;
  B.fetch = (S, i) => f0(S, i).replace(re, sub);
  return B;
}

/* 
                                              
                                                          
                                                                                                
                                                                                                  
                                                            
                                             
                                                                                           
                                      
                                                                         
                                                                                              
                                                             
                                                                             
                                                                                                                             
 */
export function streamAtlas(pieces, o = {}) {
  let A = null;
  if (o.into && o.fit) {
    const D = packOnce(pieces, o, 1, true);
    if (D.dropped) {
      let lo = 0,
        hi = 1,
        k = Math.min(0.97, D.guess);
      for (let i = 0; i < 14; i++) {
        if (packOnce(pieces, o, k, true).dropped) {
          hi = k;
          k = lo ? (lo + hi) / 2 : k * 0.8;
        } else {
          lo = k;
          if (hi - lo < 0.02) break;
          k = (lo + hi) / 2;
        }
      }
      if (lo) A = packOnce(pieces, o, lo);
    }
  }
  A ||= packOnce(pieces, o, 1);
  delete A.guess;
  if (A.dropped && K && o.keep !== 'largest')
    warn(
      `streamAtlas: ${A.dropped} of ${A.count} pieces do not fit in ${(A.rect[2] - A.rect[0]).toFixed(2)} x ${(A.rect[3] - A.rect[1]).toFixed(2)} m x ${Math.max(1, o.layers | 0)}`,
    );
  return A;
}
const byH = (a, b) => b.H - a.H || b.W - a.W || a.i - b.i;

function shelves(width, height, maxL, eps, gut) {
  const layers = [{ y: 0, shelves: [] }];
  const put = (p) => {
    if (p.W > width + eps || p.H > height + eps) return false;
    for (let li = 0; li <= layers.length; li++) {
      if (!layers[li]) {
        if (li >= maxL) return false;
        layers.push({ y: 0, shelves: [] });
      }
      const L = layers[li];
      for (let s = L.shelves.length - 1, n = 0; s >= 0 && n < 48; s--, n++) {
        const S = L.shelves[s];
        if (p.H > S.h + eps) continue;
        for (const f of S.free)
          if (p.W <= f.w + eps && p.H <= f.h + eps) {
            p.x = f.x;
            p.y = f.y;
            p.l = li;
            const rw = f.w - p.W,
              rh = f.h - p.H;
            f.x += p.W;
            f.w = rw;
            if (rh > S.h * 0.15 && p.W > gut * 4) S.free.push({ x: p.x, y: p.y + p.H, w: p.W, h: rh });
            if (f.w < eps) S.free.splice(S.free.indexOf(f), 1);
            return true;
          }
      }
      if (L.y + p.H <= height + eps) {
        p.x = 0;
        p.y = L.y;
        p.l = li;
        L.y += p.H;
        L.shelves.push({ h: p.H, free: width - p.W > eps ? [{ x: p.W, y: p.y, w: width - p.W, h: p.H }] : [] });
        return true;
      }
    }
    return false;
  };
  return { layers, put };
}
const dims = (p) => [Math.max(0, +(p?.w ?? p?.width ?? p?.[0]) || 0), Math.max(0, +(p?.h ?? p?.height ?? p?.[1]) || 0)];
function packOnce(pieces, o, scale, dry) {
  const texel = +o.texel || 0.0002,
    gut = Math.max(0, o.gutter ?? 0.01);
  const snap = (v) => Math.ceil(v / texel - 1e-6) * texel;
  const min = +o.min || 0;
  const P = Array.from(pieces || [], (p, i) => {
    const [w0, h0] = dims(p),
      k = scale * (+(o.scales?.[i] ?? p?.scale) || 1),
      w = w0 * k,
      h = h0 * k;
    return {
      i,
      w,
      h,
      k,
      W: snap(w + 2 * gut),
      H: snap(h + 2 * gut),
      skip: min > 0 && Math.min(w0, h0) < min,
      rank: +(o.rank?.[i] ?? p?.rank ?? w0 * h0) || 0,
    };
  });
  const live = min > 0 ? P.filter((p) => !p.skip) : P;
  for (const p of P) if (p.skip) p.l = -1;
  let area = 0,
    wmax = 0;
  for (const p of live) {
    area += p.W * p.H;
    wmax = Math.max(wmax, p.W);
  }
  const into = o.into ? o.into.map(Number) : null;
  const ox = into ? into[0] : 0,
    oy = into ? into[1] : 0;
  const maxL = into ? Math.max(1, o.layers | 0) : 1;
  const width = into ? into[2] - into[0] : snap(Math.max(wmax, +o.width || Math.sqrt(area) * 1.05, texel));
  const height = into ? into[3] - into[1] : Infinity;
  const eps = texel * 0.01;
  let G = shelves(width, height, maxL, eps, gut),
    dropped = 0,
    used = 0;
  const fillIn = (list) => {
    for (const p of list.slice().sort(byH)) {
      if (G.put(p)) used += p.w * p.h;
      else {
        p.l = -1;
        dropped++;
      }
    }
  };
  fillIn(live);
  if (dropped && into && o.keep === 'largest') {
    const R = live.slice().sort((a, b) => b.rank - a.rank || a.i - b.i);
    let lo = 0,
      hi = R.length;
    const tryN = (n) => {
      G = shelves(width, height, maxL, eps, gut);
      dropped = 0;
      used = 0;
      fillIn(R.slice(0, n));
      return !dropped;
    };
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (tryN(m)) lo = m;
      else hi = m;
    }
    tryN(lo);
    fillIn(R.slice(lo));
  }
  const layers = G.layers;
  const guess = Math.sqrt((0.8 * width * height * maxL) / Math.max(area, 1e-9));
  if (dry) return { dropped, guess };
  const H = into ? height : Math.max(layers[0].y, texel);
  const rect = into || [0, 0, width, H];
  const at = new Array(P.length),
    layer = new Uint16Array(P.length),
    scales = new Float32Array(P.length);
  const g = snap(gut);
  let table = new Float32Array(Math.max(1, P.length) * 4);
  for (const p of P) {
    if (p.l < 0) {
      at[p.i] = null;
      continue;
    }
    const u = ox + p.x + g,
      v = oy + p.y + g;
    at[p.i] = [u, v];
    layer[p.i] = p.l;
    scales[p.i] = p.k;
    table.set([u, v, p.w, p.h], p.i * 4);
  }
  const n = Math.max(1, P.length);
  const row = (i) => (ArrayBuffer.isView(o.data) ? o.data.subarray(i * 4, i * 4 + 4) : o.data[i] || []);
  const own = [
    ...(o.data
      ? Array.from({ length: n }, (_, i) => {
          const v = row(i);
          return [v[0] || 0, v[1] || 0, v[2] || 0, v[3] || 0];
        }).flat()
      : []),
    ...(o.more ? Array.from(o.more).flat() : []),
  ];
  if (own.length) {
    const t = new Float32Array(n * 4 + Math.ceil(own.length / 4) * 4);
    t.set(table);
    t.set(own, n * 4);
    table = t;
  }
  if (o.lookup) table = index(P, table, rect, layers.length, g);
  return {
    rect,
    at,
    table,
    layer,
    scales,
    layers: layers.length,
    count: P.length,
    size: table.length / 4,
    dataAt: n,
    moreAt: n + (o.data ? n : 0),
    dropped,
    skipped: P.length - live.length,
    scale,
    fill: used / (width * H * layers.length),
    guess,
  };
}

function index(P, table, rect, nl, pad) {
  const W = rect[2] - rect[0],
    H = rect[3] - rect[1],
    n = table.length / 4,
    np = Math.max(1, P.length);
  const target = Math.min(65536, Math.max(16, Math.ceil((np / nl) * 2)));
  const cx = Math.max(1, Math.min(512, Math.round(Math.sqrt((target * W) / H)))),
    cy = Math.max(1, Math.min(512, Math.round(target / cx)));
  const cells = Array.from({ length: cx * cy * nl }, () => []);
  for (const p of P) {
    if (p.l < 0) continue;
    const x0 = Math.max(0, Math.floor((p.x / W) * cx)),
      x1 = Math.min(cx - 1, Math.floor(((p.x + p.W) / W) * cx));
    const y0 = Math.max(0, Math.floor((p.y / H) * cy)),
      y1 = Math.min(cy - 1, Math.floor(((p.y + p.H) / H) * cy));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells[(p.l * cy + y) * cx + x].push(p.i);
  }
  const gridN = Math.ceil(cells.length / 2),
    total = cells.reduce((s, c) => s + c.length, 0),
    listN = Math.ceil(total / 4);
  const out = new Float32Array((n + gridN + listN + 3) * 4);
  out.set(table);
  const gs = n * 4,
    ls = (n + gridN) * 4;
  let k = 0;
  cells.forEach((c, i) => {
    out[gs + i * 2] = k;
    out[gs + i * 2 + 1] = c.length;
    for (const id of c) out[ls + k++] = id;
  });
  const f = (n + gridN + listN) * 4;
  out.set([n + gridN, nl, pad, np, rect[0], rect[1], cx / W, cy / H, P.length, n, cx, cy], f);
  return out;
}
/*                                                          */
export const ATLAS_WGSL = `
struct TxA { id: i32, uv: vec2f, size: vec2f, at: vec2f };
fn tx_atlasPiece(i: u32) -> vec4f { return tx_layout(i); }
fn tx_atlasData(i: u32) -> vec4f { return tx_layout(u32(tx_layout(tx_layoutCount() - 3u).w) + i); }
//                                                                                       
fn tx_atlasAt(uv: vec2f, layer: u32) -> TxA {
  var a: TxA; a.id = -1;
  let n = tx_layoutCount(); if (n < 4u) { return a; }
  let F = tx_layout(n - 1u); let R = tx_layout(n - 2u); let Q = tx_layout(n - 3u);
  let cx = u32(F.z); let cy = u32(F.w);
  let c = vec2u(clamp(floor((uv - R.xy) * R.zw), vec2f(0.0), vec2f(F.z - 1.0, F.w - 1.0)));
  let ci = (min(layer, u32(Q.y) - 1u) * cy + c.y) * cx + c.x;
  let g = tx_layout(u32(F.y) + ci / 2u);
  let sc = select(g.xy, g.zw, (ci & 1u) == 1u);
  let s0 = u32(sc.x); let cnt = min(u32(sc.y), 64u);
  var best = 1e9;
  for (var j = 0u; j < cnt; j++) {
    let k = s0 + j; let id = u32(tx_layout(u32(Q.x) + k / 4u)[k & 3u]);
    let p = tx_layout(id); let l = uv - p.xy;
    let d = max(max(-l.x, l.x - p.z), max(-l.y, l.y - p.w));
    if (d <= Q.z + 1e-4 && d < best) { best = d; a.id = i32(id); a.uv = l; a.size = p.zw; a.at = p.xy; }
  }
  return a;
}
`;
