const on = (E) => {
  const t = E.options?.tune || {};
  return t.hrfol_warm !== 0 && !!E.hrFol?.on.length;
};

function ownOnly(l) {
  if (l.post) return false;
  const c = String(l.claim || '').replace(/[()\s]/g, '');
  if (!c || /[^\w.<>=&|]/.test(c)) return false;
  return c.split('||').every((t) => {
    const A = t.split('&&');
    if (!A.every((a) => /^(mode|cls|folTag|si\.extra\.y)(==|>=|>|<=|<)-?[\d.]+$/.test(a))) return false;
    return A.some((a) => {
      const m = /^(mode|folTag|si\.extra\.y)(==|>=|>)([\d.]+)$/.exec(a);
      if (!m) return false;
      const v = +m[3];
      return m[1] === 'mode' ? v + (m[2] === '>' ? 1 : 0) >= 20 : m[1] === 'folTag' ? v >= 0 : v >= 127.5;
    });
  });
}
const layersOf = (E) => [...(E.fol7?.layers || []), ...(E.atRT?.layers || [])];
const spares = (E) => {
  const L = layersOf(E);
  return L.length > 0 && !E.folSwap?.bot?.graft?.length && L.every(ownOnly);
};
const seen = new WeakMap();
const carries = (X) => {
  if (!X) return false;
  let h = seen.get(X);
  if (h === undefined) {
    h = false;
    for (let i = 0; i < X.length; i += 4)
      if (X[i] >= 19.5 || X[i + 1] >= 127.5) {
        h = true;
        break;
      }
    seen.set(X, h);
  }
  return h;
};

let inner = null;
export async function warm(E) {
  if (!E?.device || !on(E)) return;
  const { late } = await import('../../focus/foliage/j7/index.js');
  if (!inner) {
    inner = late.object;
    late.object = (p, o, e) => {
      const m = o?.material;
      if (
        e?.hrSpare &&
        m?.wgsl &&
        p.mat === 'leaf' &&
        !p.material &&
        !p.far &&
        !m.wgsl.includes('var<private> folOccK') &&
        e.occl?.resp?.get('leaf')?.wrap &&
        !carries(o.geometry?.extra)
      ) {
        o = inner(p, o, e);
        if (o) o.material = m;
        return o;
      }
      return inner(p, o, e);
    };
  }
  E.hrSpare = spares(E);
}
