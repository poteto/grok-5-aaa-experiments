import { proxyPass } from './wrap.js';

export function seaScale(src, options = {}) {
  const hsd = +(src.match(/const HSD = ([\d.]+);/) || [])[1];
  const ws = +options.waveScale > 0 ? Math.min(2, +options.waveScale) : 1;
  const base = Math.max(1, (hsd > 0 ? hsd : 7.8) / 3.9) * Math.max(1, ws);
  return (look = {}, views) => {
    let k = base * Math.max(1, Math.min(4, +look.crestK || 1), Math.min(4, (+look.surge || 0) / 0.7));
    if (views?.ev9) k += Math.max(0, views.ev9[3] - 1) * 0.1;
    if (views?.ev12) k *= Math.max(1, 0.7 + 0.25 * views.ev12[2]);
    return Number.isFinite(k) ? k : 4;
  };
}

const bodyOf = (src, head) => {
  const i = src.indexOf(head);
  if (i < 0) return '';
  let k = src.indexOf('{', i),
    d = 0;
  if (k < 0) return '';
  for (; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1);
  }
  return '';
};
const writes = (s, v) => (s.match(new RegExp(`(?<![\\w.])${v}(\\.[xyzwrgba]+)?\\s*[-+*/]?=[^=]`, 'g')) || []).length;

function argsAt(s, i) {
  const out = [];
  let d = 0,
    a = i + 1;
  for (let k = i; k < s.length; k++) {
    const c = s[k];
    if (c === '(') d++;
    else if (c === ')') {
      if (--d === 0) {
        out.push(s.slice(a, k).trim());
        return { args: out, end: k + 1 };
      }
    } else if (c === ',' && d === 1) {
      out.push(s.slice(a, k).trim());
      a = k + 1;
    }
  }
  return null;
}
const squash = (s) => s.replace(/\s+/g, '');

function placed(vs) {
  const m = /var w\s*(?::\s*vec3f\s*)?=\s*vec3(?:f|<f32>)\s*\(/.exec(vs);
  const A = m && argsAt(vs, m.index + m[0].length - 1);
  if (!A || A.args.length !== 3) return { at: 0 };
  const [x, y, z] = A.args.map(squash);
  const ext = (v, base) => (v === base ? 1 : v.startsWith(base) && /^[+-]/.test(v.slice(base.length)) ? 2 : 0);
  const ex = ext(x, 'p.x+d.x'),
    ey = ext(y, 'd.y'),
    ez = ext(z, 'p.y+d.z');
  if (!ex || !ey || !ez) return { at: 0 };
  return { at: ex + ey + ez === 3 ? 1 : ex === 1 && ez === 1 ? 3 : 2, lift: y.slice(3) };
}

function liftGate(src, term) {
  const f = /^[+-](\w+)\(p\b[^)]*\)(?:\.[xyzw])?(?:\*[\w.,()*/-]*)?$/.exec(term || '');
  if (!f) return false;
  const body = bodyOf(src, `fn ${f[1]}(`);
  return (
    (body.match(/return vec[234]f\(0(?:\.0)?\);/g) || []).length >= 2 &&
    /return textureSampleLevel\(/.test(body) &&
    /any\(/.test(body)
  );
}
const vsOf = (src) => bodyOf(src.replace(/\/\/[^\n]*/g, ''), '@vertex fn vs');

const addedLift = (src, vs) =>
  [...vs.matchAll(/(?<![\w.])w\.y\s*\+=\s*([^;]*);/g)].filter((x) => liftGate(src, '+' + squash(x[1]))).length;
export const knownLift = (src) => {
  const vs = vsOf(src),
    q = placed(vs);
  return (q.at === 3 && !!liftGate(src, q.lift)) || addedLift(src.replace(/\/\/[^\n]*/g, ''), vs) > 0;
};

function smallHeap(src, name) {
  const m = /return\s*([\d.]+)\s*\*\s*(\w+)\s*\/\s*\(\s*1(?:\.0)?\s*\+\s*\2\s*\)/.exec(bodyOf(src, `fn ${name}(`));
  return !!m && +m[1] <= 4;
}

export function cullMode(src) {
  const clean = src.replace(/\/\/[^\n]*/g, '');
  const vs = bodyOf(clean, '@vertex fn vs'),
    sd = bodyOf(clean, 'fn seaDisp('),
    flat = squash(vs);
  const core = [
    'let R = view.rings[ii];',
    'var p = R.xy + g * R.z;',
    'p -= fract(g * 0.5) * 2.0 * R.z * k;',
    'w.y -= dot(dc, dc) / 1.2742e7;',
    'o.pos = frame.viewProj * vec4f(w, 1.0);',
  ];
  const { at, lift } = placed(vs);
  if (
    !at ||
    !core.every((s) => flat.includes(squash(s))) ||
    !/(?:let|var)d=seaDisp\(p,sp\);/.test(flat) ||
    !squash(sd).includes('vard=a.xyz;')
  )
    return 0;
  const pos = vs.match(/o\.pos(\.[xyzw]+)?\s*[-+*/]?=[^;]*;/g) || [];
  if (
    pos.some(
      (x) =>
        squash(x) !== 'o.pos=frame.viewProj*vec4f(w,1.0);' && !/^o\.pos\s*=\s*vec4(<f32>|f)?\([\d.,\se+-]*\);$/.test(x),
    )
  )
    return 0;
  if (/(?<!&)&\s*(w|d|p|o)\b/.test(vs)) return 0;
  if (writes(vs, 'w') - addedLift(clean, vs) !== 2 || writes(vs, 'p') !== 2 || writes(vs, 'd') !== 1) return 2;
  const extra = [...sd.matchAll(/(?<![\w.])d\.y\s*\+=\s*(\w+)\(p\)\s*;/g)].filter((x) => smallHeap(clean, x[1])).length;
  if (writes(sd, 'd') - extra > 9) return 2;
  if (at === 1) return 1;
  return at === 3 && liftGate(clean, lift) ? 1 : 2;
}

export function buildCulledRings(RING, { cols = 16, rows = 8, margin = 24, height = 40, home = 0 } = {}) {
  const M = RING.cells,
    V = M + 1;
  if (M % cols || M % rows) return null;
  const idx = [],
    sets = [];
  const emit = (hx, hz) => {
    const blocks = [];
    for (let j0 = 0; j0 < M; j0 += rows)
      for (let i0 = 0; i0 < M; i0 += cols) {
        const start = idx.length;
        for (let j = j0; j < j0 + rows; j++)
          for (let i = i0; i < i0 + cols; i++) {
            if (hx >= 0 && i >= hx && i < hx + M / 2 && j >= hz && j < hz + M / 2) continue;
            const a = j * V + i,
              b = a + 1,
              c = a + V,
              d = c + 1;
            if ((i + j) & 1) idx.push(a, c, b, b, c, d);
            else idx.push(a, c, d, a, d, b);
          }
        if (idx.length > start) blocks.push(i0 - M / 2, j0 - M / 2, start, idx.length - start);
      }
    sets.push(Int32Array.from(blocks));
  };
  emit(-1, -1);
  for (let oz = 0; oz < 2; oz++) for (let ox = 0; ox < 2; ox++) emit(M / 4 + ox, M / 4 + oz);
  const planes = new Float64Array(16),
    list = [];
  const NB = (M / cols) * (M / rows),
    vis = new Uint8Array(NB * 16);
  let n = 0;
  return {
    indices: new Uint32Array(idx),
    cols,
    rows,
    cells: M,
    blocks: NB,
    vis,
    select(m, u, pick, cam, scale = 1, keep = null, lift = 0) {
      n = 0;
      if (pick && pick.length > 16) return false;
      if (!m || !pick) return false;
      for (let k = 0; k < 4; k++) {
        const r = k >> 1,
          s = k & 1 ? -1 : 1;
        const a = m[3] + s * m[r],
          b = m[7] + s * m[4 + r],
          c = m[11] + s * m[8 + r],
          d = m[15] + s * m[12 + r];
        const l = Math.hypot(a, b, c);
        if (!(l > 1e-6) || !Number.isFinite(d)) return false;
        planes[k * 4] = a / l;
        planes[k * 4 + 1] = b / l;
        planes[k * 4 + 2] = c / l;
        planes[k * 4 + 3] = d / l + 1;
      }
      const mg = margin * scale,
        H = height * scale + lift;
      for (let l = 0; l < pick.length; l++) {
        const cx = u[l * 4],
          cz = u[l * 4 + 1],
          sp = u[l * 4 + 2],
          g = mg + 2 * sp,
          B = sets[pick[l]];
        if (!B) return false;
        let open = false;
        for (let i = 0; i < B.length; i += 4) {
          const x0 = cx + B[i] * sp - g,
            x1 = cx + (B[i] + cols) * sp + g,
            z0 = cz + B[i + 1] * sp - g,
            z1 = cz + (B[i + 1] + rows) * sp + g;
          const dx = Math.max(Math.abs(x0 - cam[0]), Math.abs(x1 - cam[0])),
            dz = Math.max(Math.abs(z0 - cam[2]), Math.abs(z1 - cam[2]));
          const y0 = -H - (dx * dx + dz * dz) / 1.2742e7,
            y1 = H;
          let seen = true,
            held = home > 0 && x0 < home && x1 > -home && z0 < home && z1 > -home;
          if (keep)
            for (let j = 0; j < keep.length && !held; j++) {
              const q = keep[j];
              held = x0 < q[0] + q[2] && x1 > q[0] - q[2] && z0 < q[1] + q[2] && z1 > q[1] - q[2];
            }
          for (let k = 0; k < 16 && !held; k += 4) {
            const a = planes[k],
              b = planes[k + 1],
              c = planes[k + 2];
            if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + planes[k + 3] < 0) {
              seen = false;
              break;
            }
          }
          vis[l * NB + ((B[i + 1] + M / 2) / rows) * (M / cols) + (B[i] + M / 2) / cols] = seen ? 1 : 0;
          if (!seen) {
            open = false;
            continue;
          }
          if (open && list[n - 3] + list[n - 2] === B[i + 2]) list[n - 2] += B[i + 3];
          else {
            list[n++] = B[i + 2];
            list[n++] = B[i + 3];
            list[n++] = l;
          }
          open = true;
        }
      }
      return true;
    },
    draw(pass) {
      for (let i = 0; i < n; i += 3) pass.drawIndexed(list[i + 1], 1, list[i], 0, list[i + 2]);
    },
    drawLevel(pass, l) {
      for (let i = 0; i < n; i += 3) if (list[i + 2] === l) pass.drawIndexed(list[i + 1], 1, list[i], 0, l);
    },
  };
}

export function keptAreas(engine) {
  let out = null;
  const add = (L) => {
    if (Array.isArray(L)) for (const q of L) if (q && q.length >= 3) (out ||= []).push(q);
  };
  add(engine.services?.sea?.seaKeep);
  for (const m of engine.modules || []) if (m.seaKeep) add(m.seaKeep);
  return out;
}

export function meshCull({ RING, buildRings }) {
  return {
    name: 'cull',
    attach(S) {
      const { sea, dev, engine, src } = S;
      const mode = src ? cullMode(src) : 0;
      if (!mode || !RING || !buildRings || !(sea.u?.length >= 68) || !sea.sets || !sea.ib) return null;
      const mesh = buildRings(),
        c = buildCulledRings(RING, mode === 2 ? { margin: 40, height: 80, home: 160 } : {});
      if (!c || c.indices.length !== mesh.indices.length || sea.sets.length !== mesh.sets.length) return null;
      let s0 = 0,
        s1 = 0;
      for (let i = 0; i < c.indices.length; i++) {
        s0 = (s0 + c.indices[i] * 7) % 1e9;
        s1 = (s1 + mesh.indices[i] * 7) % 1e9;
      }
      if (s0 !== s1 || sea.sets.some((q, i) => q[0] !== mesh.sets[i][0] || q[1] !== mesh.sets[i][1])) return null;
      const ib = S.own(
        dev.createBuffer({
          label: 'seaCull',
          size: c.indices.byteLength,
          usage: GPUBufferUsage.INDEX,
          mappedAtCreation: true,
        }),
      );
      new Uint32Array(ib.getMappedRange()).set(c.indices);
      ib.unmap();
      const scale = seaScale(src, S.ctx.options),
        cam = [0, 0, 0];
      const lift = mode === 1 && knownLift(src) ? 30 : 0;
      let state = 0,
        seen = 0;
      const flush = () => {
        if (state === 1 && seen) {
          P.target.setIndexBuffer(ib, 'uint32');
          c.draw(P.target);
        }
        state = 0;
      };
      const foreign = () => {
        if (state === 1) {
          state = 2;
          for (let l = 0; l < seen; l++) {
            const q = sea.sets[sea.pick[l]];
            P.target.drawIndexed(q[1], 1, q[0], 0, l);
          }
        }
      };
      const P = proxyPass({
        drawIndexed(n, inst, first, base, l) {
          const q = sea.sets[sea.pick[l]];
          if (state === 1 && l === seen && inst === 1 && !base && q && q[0] === first && q[1] === n) {
            seen++;
            if (seen === sea.pick.length) flush();
            return;
          }
          foreign();
          P.target.drawIndexed(n, inst, first, base, l);
        },
        setIndexBuffer(b, f, ...a) {
          if (b !== sea.ib || seen) foreign();
          P.target.setIndexBuffer(b, f, ...a);
        },
        setPipeline(p) {
          if (seen) foreign();
          P.target.setPipeline(p);
        },
        setBindGroup(...a) {
          if (seen) foreign();
          P.target.setBindGroup(...a);
        },
      });
      for (const k of [
        'draw',
        'drawIndirect',
        'drawIndexedIndirect',
        'setVertexBuffer',
        'setScissorRect',
        'setViewport',
        'executeBundles',
      ])
        P[k] = function (...a) {
          if (seen) foreign();
          return P.target[k](...a);
        };
      const select = (fr) => {
        if (!fr || fr !== engine.currentFrame || !sea.pick?.length) return false;
        const views = engine.frame?.views;
        cam[0] = sea.u[64];
        cam[1] = sea.u[65];
        cam[2] = sea.u[66];
        return c.select(
          views?.viewProjNJ || engine.viewProjNJ,
          sea.u,
          sea.pick,
          cam,
          scale(sea.look, views),
          keptAreas(engine),
          lift,
        );
      };
      const h = {
        mode,
        rings: c,
        ib,
        outer: false,
        ready: false,
        begin(fr) {
          h.ready = !h.idle && !h.off?.() && select(fr);
          h.outer = h.ready;
          return h.ready;
        },
        end() {
          h.outer = false;
          h.ready = false;
        },
        pass(pass, fr) {
          state = 0;
          seen = 0;
          if (h.off?.()) return null;
          if (h.outer) return null;
          if (!select(fr)) return null;
          state = 1;
          return P.use(pass);
        },
        drawn() {
          if (state === 1) foreign();
          state = 0;
          P.target = null;
        },
      };
      return h;
    },
  };
}
