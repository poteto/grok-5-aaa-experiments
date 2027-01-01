import { holdLoad, variantPass, liveOff } from './wrap.js';

const COMP = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
const lit = (x) => {
  const s = String(Math.fround(x));
  return '(' + (/[.e]/.test(s) ? s : s + '.0') + ')';
};
const TOFF = 'fn tOff(bit: u32) -> bool { return (u32(view.clip.w) & bit) != 0u; }';

const GATES = [
  ['frame.flashPos.w > 0.0', 'flashPos', 3],
  ['frame.beamOrigin.w > 0.0', 'beamOrigin', 3],
];

export function viewLayout(src) {
  const m = src.match(/struct View\s*\{([^}]*)\}/);
  if (!m || !/var<uniform>\s+view\s*:\s*View\s*;/.test(src)) return null;
  const out = {};
  let at = 0;
  for (const f of m[1].replace(/\/\/[^\n]*/g, '').split(/,(?![^<]*>)/)) {
    if (!f.trim()) continue;
    const d = f.trim().match(/^(\w+)\s*:\s*(?:vec4f|vec4<f32>|array<\s*(?:vec4f|vec4<f32>)\s*,\s*(\d+)u?\s*>)$/);
    if (!d) break;
    out[d[1]] = { at, n: d[2] ? +d[2] : 0 };
    at += 4 * (d[2] ? +d[2] : 1);
  }
  return out.clip && out.rings ? out : null;
}

export function foldPlan(src, frameViews, size = 1e9) {
  const V = viewLayout(src);
  if (!V) return null;
  const slots = [],
    index = new Map();
  const slot = (key, kind, a, b) => {
    if (!index.has(key)) {
      index.set(key, slots.length);
      slots.push({ key, kind, a, b });
    }
    return index.get(key);
  };
  const re = /(?<![\w.])view\.(\w+)(?:\[(\d+)\])?\.([xyzwrgba])\b|(?<![\w.])frame\.(ev\d+)\.([xyzwrgba])\b/g;
  const map = new Map();
  src.replace(re, (m, name, k, c, ev, ec) => {
    if (name !== undefined) {
      const f = V[name];
      if (!f || !/^(t\d+|k)$/.test(name) || (k === undefined) !== (f.n === 0) || (k !== undefined && +k >= f.n))
        return m;
      const at = f.at + 4 * (+k || 0) + COMP[c];
      if (at < size) map.set(m, slot(m, 'u', at));
    } else if (frameViews?.[ev]?.length === 4) map.set(m, slot(m, 'f', ev, COMP[ec]));
    return m;
  });
  const gates = GATES.filter(([g, f]) => src.includes(g) && frameViews?.[f]).map(([g, f, c]) => [
    new RegExp('(?<=(?:\\(|&&|\\|\\|)\\s*)' + g.replace(/\./g, '\\.') + '(?=\\s*(?:\\)|&&|\\|\\|))', 'g'),
    slot(g, 'g', f, c),
  ]);
  const toff = src.includes(TOFF) ? slot('toff', 'u', V.clip.at + 3) : -1;
  if (!slots.length) return null;
  const read = (u, views, out = new Float32Array(slots.length)) => {
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      out[i] = s.kind === 'u' ? u[s.a] : s.kind === 'f' ? views[s.a][s.b] : views[s.a][s.b] > 0 ? 1 : 0;
    }
    return out;
  };
  const build = (vals, skip = new Set()) => {
    const ok = (i) => !skip.has(i) && Number.isFinite(vals[i]) && Math.abs(vals[i]) < 1e30;
    let code = src.replace(re, (m) => {
      const i = map.get(m);
      return i !== undefined && ok(i) ? lit(vals[i]) : m;
    });
    const used = [];
    for (const i of new Set(map.values())) if (ok(i)) used.push(i);
    for (const [g, i] of gates)
      if (ok(i) && vals[i] === 0) {
        code = code.replace(g, 'false');
        used.push(i);
      }
    if (toff >= 0 && ok(toff)) {
      const mask = vals[toff] >>> 0;
      code = code.replace(TOFF, () =>
        mask
          ? `fn tOff(bit: u32) -> bool { return (${mask}u & bit) != 0u; }`
          : 'fn tOff(bit: u32) -> bool { return false; }',
      );
      used.push(toff);
    }
    const idx = Int32Array.from(used),
      want = Float32Array.from(used, (i) => vals[i]);
    return {
      code,
      holds: (now) => {
        for (let j = 0; j < idx.length; j++) if (now[idx[j]] !== want[j]) return false;
        return true;
      },
      count: idx.length,
    };
  };
  return { slots, read, build };
}

export function createFolder(ctx, owner, src, desc, { max = 4, settle = 30, ext = null, lean = null } = {}) {
  const engine = ctx.engine,
    dev = ctx.device,
    views = engine.frame?.views;
  const plan = views ? foldPlan(ext ? ext.code : lean ? lean.code : src, views, owner.u?.length) : null;
  const full = ext ? ext.full : lean ? src : null;
  if (!plan) return null;
  const given = desc.vertex?.module?.__src;
  if (given !== undefined && given !== ctx.lib.resolve(src)) return null;
  if (desc.fragment.module !== desc.vertex.module || desc.layout === 'auto') return null;
  const now = new Float32Array(plan.slots.length),
    last = new Float32Array(plan.slots.length);
  const variants = [],
    skip = new Set();
  let built = 0,
    pending = false,
    steady = 0,
    active = null,
    frames = 0,
    hits = 0;
  const compile = async (code, x = ext) => {
    const module = dev.createShaderModule({ label: 'parcelSurfaceFolded', code: ctx.lib.resolve(code) });
    return dev.createRenderPipelineAsync({
      ...desc,
      ...(x ? { layout: x.layout } : {}),
      label: 'parcelSurfaceFolded',
      vertex: { ...desc.vertex, module },
      fragment: { ...desc.fragment, module },
    });
  };
  let plainPlan = null,
    fullPlan = null;
  const start = () => {
    const vals = now.slice();
    if (built >= 2)
      for (const v of variants)
        for (let i = 0; i < vals.length; i++) if (v.vals[i] !== vals[i] && plan.slots[i].kind !== 'g') skip.add(i);
    const b = plan.build(vals, skip);
    if (!b.count) {
      built = max;
      return;
    }
    built++;
    pending = true;
    const v = { ...b, vals, skip: new Set(skip), pipe: null, group: ext?.group || null };
    variants.push(v);
    const job = compile(b.code)
      .then(
        (p) => {
          v.pipe = p;
        },
        () => {
          v.failed = true;
        },
      )
      .then(() => {
        pending = false;
      });
    holdLoad(owner, job);
  };
  return {
    variants,
    get stats() {
      return { built, frames, hits, folded: active?.count || 0, active: !!active };
    },
    update(u) {
      plan.read(u, views, now);
      frames++;
      if (!(active && active.holds(now))) active = variants.find((v) => v.pipe && v.holds(now)) || null;
      if (active) {
        hits++;
        return;
      }
      let same = frames > 1;
      for (let i = 0; i < now.length; i++)
        if (now[i] !== last[i]) {
          same = false;
          last[i] = now[i];
        }
      steady = same ? steady + 1 : 0;
      if (pending || built >= max || variants.some((v) => v.holds(now))) return;
      const loading =
        frames < 400 && built < 3 && (engine.evo && 'version' in engine.evo ? engine.evo.version > 1 : frames > 1);
      if ((loading && (built === 0 || steady >= 1)) || steady >= settle) start();
    },
    pick(u) {
      return active && active.holds(plan.read(u, views, now)) ? active : null;
    },
    pickFull(u) {
      const v = this.pick(u);
      if (!v || !full) return v;
      if (!v.full) {
        const q = (v.full = { pipe: null, group: v.group });
        fullPlan ||= foldPlan(full, views, owner.u?.length);
        if (fullPlan)
          holdLoad(
            owner,
            compile(fullPlan.build(fullPlan.read(u, views), v.skip).code).then(
              (p) => {
                q.pipe = p;
              },
              () => {},
            ),
          );
      }
      return v.full.pipe ? v.full : null;
    },
    pickPlain(u) {
      const v = this.pick(u);
      if (!v || !ext) return v;
      if (!v.plain) {
        const q = (v.plain = { pipe: null });
        plainPlan ||= foldPlan(src, views, owner.u?.length);
        if (plainPlan)
          holdLoad(
            owner,
            compile(plainPlan.build(plainPlan.read(u, views), v.skip).code, null).then(
              (p) => {
                q.pipe = p;
              },
              () => {},
            ),
          );
      }
      return v.plain.pipe ? v.plain : null;
    },
  };
}

export function foldSurface() {
  return {
    name: 'fold',
    late: true,
    attach(S) {
      const { sea } = S;
      if (!S.src || !S.desc?.fragment || !(sea.u?.length >= 72)) return null;
      const ext = S.ext || null;
      const lean = S.lean || null;
      const F = createFolder(S.ctx, sea, S.src, S.desc, { ext, lean });
      if (!F) return null;
      if (ext) ext.taken = true;
      const V = variantPass(S, () => {
        if (ext && liveOff(S.engine, 'fold')) return ext.alone();
        if (ext && !ext.on()) return F.pickPlain(sea.u);
        return lean?.off() ? F.pickFull(sea.u) : F.pick(sea.u);
      });
      return {
        folder: F,
        keep: !!ext,
        after() {
          F.update(sea.u);
        },
        pass: V.pass,
        drawn: V.drawn,
      };
    },
  };
}
