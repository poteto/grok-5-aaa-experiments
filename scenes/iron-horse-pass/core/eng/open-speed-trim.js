//
//
import PLAN from './brisk-pipes-shave-plan.js';
import { hash, rewrite } from './brisk-pipes-shave.js';
import BAKED from './open-speed-baked.js';
import * as A from '../x/air/ascentair.js';
import * as C from '../x/air/chasm-air.js';
import * as D from '../x/air/depth.js';
import * as S from '../x/air/shelfmist.js';

let EDITS = [];
try {
  const bin = Uint8Array.from(atob(BAKED), (c) => c.charCodeAt(0));
  const old = JSON.parse(
    await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(),
  );
  EDITS = [A.ASCENT_AIR, C.CHASM_AIR, D.DEPTH_WGSL, S.SHELF_MIST]
    .map((now, i) => ({ now, old: old[i] }))
    .filter((e) => typeof e.now === 'string' && e.now.length > 200 && e.now !== e.old);
} catch {}
const lens = new Set(
  Object.keys(PLAN)
    .filter((k) => k[0] !== '@')
    .map((h) => parseInt(h.split('.')[2], 36)),
);
const memo = new Map();

//
export function carry(code) {
  if (!EDITS.length || typeof code !== 'string' || code.length < 20000) return null;
  let r = memo.get(code);
  if (r !== undefined) return r;
  r = null;
  try {
    r = run(code);
  } catch {
    r = null;
  }
  memo.set(code, r);
  return r;
}
function run(code) {
  if (lens.has(code.length) && PLAN[hash(code)]) return null;
  let src = code;
  const used = [];
  for (const e of EDITS) {
    const i = src.indexOf(e.now);
    if (i < 0) continue;
    if (src.indexOf(e.now, i + 1) >= 0) return null;
    src = src.slice(0, i) + e.old + src.slice(i + e.now.length);
    used.push(e);
  }
  if (!used.length || !lens.has(src.length)) return null;
  const h = hash(src),
    m = PLAN[h];
  if (!m || !rewrite(src, PLAN, h)) return null;
  const spans = used
    .map((e) => {
      const a = src.indexOf(e.old);
      return { a, b: a + e.old.length, now: e.now, put: false };
    })
    .sort((p, q) => p.a - q.a);
  const o = [],
    ops = m[1];
  let c = 0;
  const emit = (p, q) => {
    while (p < q) {
      const s = spans.find((s) => s.b > p);
      if (!s || s.a >= q) {
        o.push(src.slice(p, q));
        return;
      }
      if (p < s.a) o.push(src.slice(p, s.a));
      if (!s.put) {
        s.put = true;
        o.push(s.now);
      }
      p = Math.min(q, s.b);
    }
  };
  for (let i = 0; i < ops.length; i++) {
    const v = ops[i];
    if (typeof v === 'string') {
      const s = spans.find((s) => c > s.a && c < s.b);
      if (!s) o.push(v);
      else emit(c, c + 1);
    } else if (typeof v === 'number') {
      emit(c, c + v);
      c += v;
      const d = ops[++i];
      if (d) for (const s of spans) if (c < s.b && c + d > s.a) emit(s.a, s.a + 1);
      c += d;
    } else {
      if (spans.some((s) => v[0] < s.b && v[0] + v[1] > s.a)) return null;
      o.push(src.slice(v[0], v[0] + v[1]));
    }
  }
  emit(c, src.length);
  return o.join('');
}

//
export function carryLayer(dev, up, low, S) {
  const made = new WeakMap(),
    ST = ['compute', 'vertex', 'fragment'];
  const orig = (r) => {
    if (!r.o) {
      r.o = low(r.d);
      S.fallbacks++;
    }
    return r.o;
  };
  dev.createShaderModule = (d) => {
    const t = carry(d?.code);
    if (!t) return up(d);
    const m = low({ ...d, code: t }),
      r = { d };
    made.set(m, r);
    S.applied++;
    const info = m.getCompilationInfo.bind(m);
    m.getCompilationInfo = async () => {
      const i = await info();
      return i.messages.some((x) => x.type === 'error') ? orig(r).getCompilationInfo() : i;
    };
    return m;
  };
  const hit = (d, all) =>
    d &&
    ST.some((s) => {
      const r = d[s] && made.get(d[s].module);
      return r && (all || r.o);
    });
  const swap = (d, all) => {
    const o = { ...d };
    for (const s of ST) {
      const r = d[s] && made.get(d[s].module);
      if (r && (all || r.o)) o[s] = { ...d[s], module: orig(r) };
    }
    return o;
  };
  for (const k of ['Render', 'Compute']) {
    const a = dev[`create${k}PipelineAsync`].bind(dev),
      b = dev[`create${k}Pipeline`].bind(dev);
    dev[`create${k}PipelineAsync`] = (d) =>
      !hit(d, true) ? a(d) : a(hit(d) ? swap(d) : d).catch(() => a(swap(d, true)));
    dev[`create${k}Pipeline`] = (d) => b(hit(d) ? swap(d) : d);
  }
}
