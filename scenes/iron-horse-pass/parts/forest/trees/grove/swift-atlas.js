//
//
//
//

//
const FIXED = { sunDir: [68, 'xyz'], sunE: [72, 'xyz'], 'xU[4]': [212, 'xy'] };
//
const BOUND = /^(frame|sLin|sRep|tNoise|x_leaf_U)$/;

//
function split(code) {
  const s = code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ''),
    decl = new Map();
  let i = 0;
  while (i < s.length) {
    const m =
      /^\s*((?:@\w+\s*(?:\([^)]*\))?\s*)*)(fn|struct|const_assert|const|override|alias|var|enable|requires|diagnostic)\b\s*(?:<[^>]*>)?\s*(\w*)/.exec(
        s.slice(i, i + 300),
      );
    if (!m) {
      if (/\S/.test(s.slice(i))) return null;
      break;
    }
    let j = i + m[0].length,
      d = 0;
    const blk = m[2] === 'fn' || m[2] === 'struct';
    for (; j < s.length; j++) {
      const c = s.charCodeAt(j);
      if (c === 123) d++;
      else if (c === 125) {
        if (!--d && blk) {
          j++;
          break;
        }
      } else if (c === 59 && !d) {
        j++;
        break;
      }
    }
    if (m[2] === 'struct') {
      const k = /^\s*;/.exec(s.slice(j, j + 20));
      if (k) j += k[0].length;
    }
    if (m[3]) decl.set(m[3], s.slice(i, j));
    i = j;
  }
  return decl;
}
function inputs(code) {
  const decl = split(code);
  if (!decl || !decl.has('vs') || !decl.has('fs')) return null;
  const seen = new Set(['vs', 'fs']),
    todo = [...seen],
    at = new Set();
  while (todo.length) {
    const n = todo.pop(),
      t = decl.get(n);
    if (/@group\(\s*0u?\s*\)/.test(t)) {
      if (!BOUND.test(n)) return null;
      continue;
    }
    for (const m of t.matchAll(/(?<![.\w])frame\b(?:\s*\.\s*(\w+(?:\[\s*\d+u?\s*\])?))?(?:\s*\.\s*(\w+))?/g)) {
      const k = (m[1] || '').replace(/\s|u(?=\])/g, ''),
        f = Object.hasOwn(FIXED, k) ? FIXED[k] : null;
      if (!f || !m[2]) return null;
      for (const c of m[2].replace(/r/g, 'x').replace(/g/g, 'y').replace(/b/g, 'z').replace(/a/g, 'w')) {
        if (!f[1].includes(c)) return null;
        at.add(f[0] + 'xyz'.indexOf(c));
      }
    }
    for (const id of t.match(/(?<![.\w])[A-Za-z_]\w*/g) || [])
      if (!seen.has(id) && decl.has(id)) {
        seen.add(id);
        todo.push(id);
      }
  }
  return [...at];
}

/*                                                                                     */
export function earlyAtlas(ctx, atlas, src, take) {
  const eng = ctx.engine,
    dev = ctx.device;
  if (
    ctx.query?.get('swift.atlas') === '0' ||
    ctx.query?.has('nooverlap') ||
    ctx.baking ||
    ctx.quality === 'ref' ||
    !eng ||
    eng.isolate ||
    eng.accumulate
  )
    return null;
  let was = null,
    at = null,
    open = true;
  const now = (U) => [...at.map((i) => U[i]), ...(eng.xLeaf?.U || [])];
  const S = ((globalThis.__swiftStats ||= {}).atlas = { early: 0, again: 0 });
  Promise.resolve(eng.postP)
    .then(() => {
      if (
        !open ||
        eng.fr ||
        !eng.ub ||
        !eng.U ||
        !eng.mainView ||
        !eng.xmods ||
        !eng.light?.sunE ||
        !ctx.layout?.SUN_DIR
      )
        return;
      at = inputs((ctx.commonWGSL || '') + '\n' + src());
      if (!at) return;
      const U = new Float32Array(eng.U.length);
      U.set(ctx.layout.SUN_DIR, 68);
      U.set(eng.light.sunE, 72);
      //
      for (const m of eng.xmods)
        if (m.frameUniform && (m.name === 'leaf' || m.frameUniform.length === 1) && !eng.skip?.has(m.name))
          m.frameUniform(U, null);
      if (!take()) return;
      was = now(U);
      dev.queue.writeBuffer(eng.ub, 0, U);
      const e = dev.createCommandEncoder(),
        done = atlas.bake(e);
      dev.queue.submit([e.finish()]);
      dev.queue.writeBuffer(eng.ub, 0, eng.U);
      dev.queue.onSubmittedWorkDone().then(done, done);
      S.early = 1;
    })
    .catch(() => {
      if (was) was = [NaN];
    });
  return {
    stale() {
      if (!open) return false;
      open = false;
      if (!was) return false;
      const v = now(eng.U),
        d = v.length !== was.length || v.some((x, i) => x !== was[i]);
      if (d) S.again++;
      return d;
    },
  };
}
