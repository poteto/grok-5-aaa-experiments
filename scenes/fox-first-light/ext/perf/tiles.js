export const TILES = { on: true, made: [] };

export function splitMax(code) {
  const m =
    /@fragment fn fsMain\(i: FSOut\) -> @location\(0\) vec4f \{\s*let t = vec2i\(i\.pos\.xy\) \* (\d+);([\s\S]*?)var best = vec2f\(0\.0\); var bl = 0\.0;\s*for \(var y = 0; y < (\d+); y \+= (\d+)\) \{\s*for \(var x = 0; x < (\d+); x \+= (\d+)\) \{([\s\S]*?if \(l > bl\) \{ bl = l; best = v; \})\s*\}\s*\}\s*(return vec4f\([^;]*best[^;]*;)\s*\}([\s\S]*)$/.exec(
      code,
    );
  if (!m || m[1] !== m[3] || m[1] !== m[5]) return null;
  const T = +m[1],
    dy = +m[4],
    rows = T / dy;
  if (!Number.isInteger(rows) || rows < 4 || /\bi\./.test(m[2] + m[7] + m[8])) return null;
  const head = code.slice(0, m.index) + m[9] + '\n';
  if (!/@binding\(0\) var velTex: texture_2d<f32>/.test(head)) return null;
  const a = `${head}@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let pp = vec2i(i.pos.xy); let t = vec2i(pp.x, pp.y / ${rows}) * ${T};${m[2]}var best = vec2f(0.0); var bl = 0.0;
  let y = (pp.y % ${rows}) * ${dy};
  for (var x = 0; x < ${T}; x += ${m[6]}) {${m[7]} }
  return vec4f(best, 0.0, 0.0);
}`;
  const b = `${head}@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let t = vec2i(i.pos.xy) * ${T};${m[2]}var best = vec2f(0.0); var bl = 0.0;
  let pp = vec2i(i.pos.xy) * vec2i(1, ${rows});
  for (var k = 0; k < ${rows}; k++) { let v = textureLoad(velTex, pp + vec2i(0, k), 0).xy; let l = dot(v, v); if (l > bl) { bl = l; best = v; } }
  ${m[8]}
}`;
  return {
    a,
    b,
    fmt: 'rg16float',
    size: (w, h) => [Math.ceil(w / T), Math.ceil(h / T) * rows],
    bind: (res, v) => ({ ...res, 0: v }),
  };
}

const SPLITS = [[/mbTile$/, splitMax]];
const split = (label, code) => {
  for (const [re, f] of SPLITS)
    if (re.test(label)) {
      try {
        return f(code);
      } catch {
        return null;
      }
    }
  return null;
};

let pending = null;
export function tileHook(code) {
  if (!pending) return code;
  const p = pending;
  pending = null;
  p.S = split(p.label, code);
  return p.S ? p.S[p.k] : code;
}
function late(label, k, f) {
  const p = (pending = { label, k, S: null });
  try {
    return [f(), p.S];
  } finally {
    pending = null;
  }
}

export function tilePass(r, make, label, code, entries, targets) {
  if (!globalThis.__perfSpare) globalThis.__perfOther = true;
  const S0 = TILES.ready && split(label, code);
  if (!S0) return make(r, label, code, entries, targets);
  const [A, S] = late(label, 'a', () => make(r, label, code, entries, [S0.fmt]));
  if (!S || S.fmt !== S0.fmt) return make(r, label, code, entries, targets);
  const [B] = late(label, 'b', () => make(r, label, code, entries, targets));
  globalThis.__perfHold = true;
  let base;
  try {
    base = make(r, label, code, entries, targets);
  } finally {
    globalThis.__perfHold = false;
  }
  TILES.made.push(label);
  const dev = r.device;
  let tex = null,
    view = null,
    W = 0,
    H = 0;
  const map = new Map();
  return {
    pipe: base.pipe,
    bind(res) {
      const g = base.bind(res);
      map.set(g, { res, a: A.bind(res), b: null, v: null });
      if (map.size > 8) map.delete(map.keys().next().value);
      return g;
    },
    run(enc, g, views, load) {
      const e = map.get(g);
      if (!TILES.on || !e || load) return base.run(enc, g, views, load);
      const [w, h] = S.size(r.outW, r.outH);
      if (w !== W || h !== H) {
        tex?.destroy();
        W = w;
        H = h;
        tex = dev.createTexture({
          size: [w, h],
          format: S.fmt,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
          label: 'perfTiles',
        });
        view = tex.createView();
      }
      if (e.v !== view) {
        e.v = view;
        e.b = B.bind(S.bind(e.res, view));
      }
      A.run(enc, e.a, [view]);
      B.run(enc, e.b, views);
    },
  };
}
