//
//
//
import { register, hash } from './brisk-trim.js';
const PLAN = [
  [
    'history',
    'parts/plume/flow.js',
    [
      ['const rot = (', 274, '1fzpyml6sh65v'],
      [
        'const H = {\n    t0,\n    t1,\n    HZ,\n    n,\n    pos: new Float32Array(n * 3),\n    up: new Float32Array(n * 3),\n    fwd',
        143,
        'uz0bdb1jt58d',
      ],
      ['for (let i = 0; i < n; i++) {\n    const t = t0 + i / HZ,', 56, '1phro688l35e0'],
      [
        'H.pos.set(Array.from(tr.stackAt(t)), i * 3);\n    const pose = tr.pose ? tr.pose(0, t) : null,\n      q = pose?.quaternion || [0, 0, 0, 1];\n    H.up.set(rot(q, [0, 1, 0]), i * 3);\n    H.fwd.set(rot(q, [1, 0, 0]',
        218,
        '10b61px1h4y6th',
      ],
    ],
    [
      ['let acc = 0,\n    last = 0;\n  ', 'let acc = 0,\n    last = 0;\n   const __h = __bt.history(ctx, tr, H); '],
      [
        'H.pos.set(Array.from(tr.stackAt(t)), i * 3);\n    const pose = tr.pose ? tr.pose(0, t) : null,\n      q = pose?.quaternion || [0, 0, 0, 1];\n    H.up.set(rot(q, [0, 1, 0]), i * 3);\n    H.fwd.set(rot(q, [1, 0, 0]), i * 3);\n    ',
        ' if (!__h) { H.pos.set(Array.from(tr.stackAt(t)), i * 3);\n    const pose = tr.pose ? tr.pose(0, t) : null,\n      q = pose?.quaternion || [0, 0, 0, 1];\n    H.up.set(rot(q, [0, 1, 0]), i * 3);\n    H.fwd.set(rot(q, [1, 0, 0]), i * 3);\n     } ',
      ],
    ],
  ],
  [
    'carry',
    'parts/plume/flow.js',
    [
      ['const smooth = (', 119, '1z0masulecqke'],
      ['const mix = (', 41, '16ufpky1xwm476'],
      ['const SN = 4096,\n    sinT', 651, '39hlvcreu2tw'],
      ['const store = (', 161, 'sybhn1hipwrb'],
      ['const step = 1 / 60;\n  let first = 0,\n    born', 5248, 'rfr70zwllstn'],
      ['function carry(slugs, H, P, meander', 2986, 'ulsznm1enk7k2'],
    ],
    [
      [
        'for (let t = H.t0; t <= T1; t += step) {\n    while (born < N && slugs[born].t <= t) born++;\n    while (first < born && t - slugs[first].t > P.life + step) first++;\n    const hi = Math.min(H.n - 1, Math.max(0, Math.round((t - H.t0) * H.HZ))) * 3;\n    carry(slugs, H, P, meander, mo, vel, pos, first, born, hi, t, step);\n    //\n    const tick = Math.round((t - H.t0) / step),\n      vstep = step * 3;\n    if (born > first && tick % 3 === 0)\n      for (let gi = slugs[first].g; gi <= slugs[born - 1].g; gi++) {\n        const g = groups[gi],\n          s = slugs[Math.min(g.c, born - 1)],\n          a = t - g.t0;\n        if (a > 2.7) continue;\n        const r = s.r;\n        //\n        const tiltA = g.tilt * 0.5 + 0.9 * smooth(0, 0.5, a) * Math.min(1, Math.hypot(s.v[0], s.v[2]) / 3 + 0.6);\n        let ax = [\n          -s.e2[0] * Math.sin(tiltA) + s.e1[0] * g.tilt,\n          Math.cos(tiltA),\n          -s.e2[2] * Math.sin(tiltA) + s.e1[2] * g.tilt,\n        ];\n        const al = Math.hypot(...ax);\n        ax = ax.map((v) => v / al);\n        let b1 = [\n          ax[1] * s.e2[2] - ax[2] * s.e2[1],\n          ax[2] * s.e2[0] - ax[0] * s.e2[2],\n          ax[0] * s.e2[1] - ax[1] * s.e2[0],\n        ];\n        const bl = Math.hypot(...b1);\n        b1 = b1.map((v) => v / bl);\n        const b2 = [ax[1] * b1[2] - ax[2] * b1[1], ax[2] * b1[0] - ax[0] * b1[2], ax[0] * b1[1] - ax[1] * b1[0]];\n        const brk = smooth(0.04, 0.45, a);\n        const decay = Math.exp(-a / P.vlife) * 0.85 + 0.15 * Math.exp(-a / 6);\n        const Rr = r * 0.62,\n          len = (6.2832 * Rr) / NV,\n          gam = (g.gam * decay) / Math.sqrt(1 + a * 2);\n        //\n        const pa = [-s.e2[0] * 0.95, 0.3 * (1 - brk * 0.7), -s.e2[2] * 0.95];\n        //\n        const cy = s.e2[2] * s.e1[0] - s.e2[0] * s.e1[2],\n          pd = pa[0] * s.e2[0] + pa[2] * s.e2[2] > 0 ? 1 : -1;\n        for (const e of g.el) {\n          const th = e.th + g.spin * a * 0.5,\n            cth = Math.cos(th),\n            sth = Math.sin(th);\n          const rad = [b1[0] * cth + b2[0] * sth, b1[1] * cth + b2[1] * sth, b1[2] * cth + b2[2] * sth];\n          const tan = [\n            ax[1] * rad[2] - ax[2] * rad[1],\n            ax[2] * rad[0] - ax[0] * rad[2],\n            ax[0] * rad[1] - ax[1] * rad[0],\n          ];\n          const side = rad[0] * s.e1[0] + rad[2] * s.e1[2],\n            sg = side >= 0 ? 1 : -1,\n            pw = (-sg * cy > 0 ? 1 : -1) * pd;\n          const lat_ = sg * Rr * (0.6 + 0.4 * Math.abs(side)),\n            lon_ = (rad[0] * s.e2[0] + rad[2] * s.e2[2]) * Rr * 1.2;\n          const k1 = gam * len * e.w,\n            k2 = pw * (0.35 + 0.65 * Math.abs(side)) * P.pair * (1 + sg * g.imb) * 1.6;\n          for (let d = 0; d < 3; d++) {\n            const pp = s.e1[d] * lat_ + pa[d] * lon_ + (d === 1 ? 0.1 * Rr : 0) + e.j[d] * Rr * 0.8;\n            e.o[d] = mix(rad[d] * Rr, pp, brk) + e.d[d];\n            e.a[d] = k1 * mix(tan[d], pa[d] * k2, brk);\n          }\n          e.core = Rr * (0.7 + 0.3 * brk);\n        }\n        //\n        ind(g.el, 0, 0, 0, io2);\n        NBL.length = 0;\n        for (const o of [groups[gi - 1], groups[gi + 1]]) {\n          if (!o || o.c >= born || t - o.t0 > P.life) continue;\n          const so = slugs[o.c],\n            dx = so.p[0] - s.p[0],\n            dy = so.p[1] - s.p[1],\n            dz = so.p[2] - s.p[2];\n          if (dx * dx + dy * dy + dz * dz <= 16 * r * r + 4) NBL.push(o, dx, dy, dz);\n        }\n        for (const e of g.el) {\n          ind(g.el, e.o[0], e.o[1], e.o[2], io);\n          for (let d = 0; d < 3; d++) {\n            e.d[d] += (io[d] - io2[d]) * vstep * 0.6;\n            e.d[d] *= 1 - 0.3 * vstep;\n          }\n          for (let q = 0; q < NBL.length; q += 4) {\n            const o = NBL[q],\n              dx = NBL[q + 1],\n              dy = NBL[q + 2],\n              dz = NBL[q + 3];\n            ind(o.el, e.o[0] - dx, e.o[1] - dy, e.o[2] - dz, io);\n            for (let d = 0; d < 3; d++) e.d[d] += io[d] * vstep * 0.5;\n          }\n          const dl = Math.hypot(...e.d);\n          if (dl > r * 0.6) for (let d = 0; d < 3; d++) e.d[d] *= (r * 0.6) / dl;\n        }\n        //\n        const prev = groups[gi - 1];\n        if (prev && t - prev.t0 < 4) {\n          const so = slugs[prev.c];\n          ind(prev.el, s.p[0] - so.p[0], s.p[1] - so.p[1], s.p[2] - so.p[2], io);\n          const il = Math.hypot(...io),\n            k = Math.min(1, 2 / (il + 1e-6)) * 0.15 * vstep;\n          for (let n = g.a; n < Math.min(g.b, born); n++) for (let d = 0; d < 3; d++) slugs[n].p[d] += io[d] * k;\n        }\n        while (g.nk < KEYS && ages[g.nk] <= a + vstep * 0.5) {\n          let o = (gi * KEYS + g.nk) * NV * 8;\n          for (const e of g.el) {\n            vkeys.set([e.o[0], e.o[1], e.o[2], e.core, e.a[0], e.a[1], e.a[2], 0.75 * brk], o);\n            o += 8;\n          }\n          g.nk++;\n        }\n      }\n    for (let n = first; n < born; n++) {\n      const s = slugs[n],\n        a = t - s.t;\n      while (s.nk < KEYS && ages[s.nk] <= a + step) store(n, s.nk++);\n      s.p[0] += s.v[0] * step;\n      s.p[1] += s.v[1] * step;\n      s.p[2] += s.v[2] * step;\n    }\n  }\n  //\n ',
        ' const __c = __bt.carry(slugs, H, P, modes, W, keys, ages, step, NAIR, KEYS); for (let t = H.t0; t <= T1; t += step) {\n    while (born < N && slugs[born].t <= t) born++;\n    while (first < born && t - slugs[first].t > P.life + step) first++;\n    const hi = Math.min(H.n - 1, Math.max(0, Math.round((t - H.t0) * H.HZ))) * 3;\n     if (__c) __c.carry(first, born, hi, t); else carry( slugs, H, P, meander, mo, vel, pos, first, born, hi, t, step);\n    //\n    const tick = Math.round((t - H.t0) / step),\n      vstep = step * 3;\n    if (born > first && tick % 3 === 0)\n       { for (let gi =  __c ? __c.lend(groups, first, born, t, 2.7) : slugs[first].g; gi <= slugs[born - 1].g; gi++) {\n        const g = groups[gi],\n          s = slugs[Math.min(g.c, born - 1)],\n          a = t - g.t0;\n        if (a > 2.7) continue;\n        const r = s.r;\n        //\n        const tiltA = g.tilt * 0.5 + 0.9 * smooth(0, 0.5, a) * Math.min(1, Math.hypot(s.v[0], s.v[2]) / 3 + 0.6);\n        let ax = [\n          -s.e2[0] * Math.sin(tiltA) + s.e1[0] * g.tilt,\n          Math.cos(tiltA),\n          -s.e2[2] * Math.sin(tiltA) + s.e1[2] * g.tilt,\n        ];\n        const al = Math.hypot(...ax);\n        ax = ax.map((v) => v / al);\n        let b1 = [\n          ax[1] * s.e2[2] - ax[2] * s.e2[1],\n          ax[2] * s.e2[0] - ax[0] * s.e2[2],\n          ax[0] * s.e2[1] - ax[1] * s.e2[0],\n        ];\n        const bl = Math.hypot(...b1);\n        b1 = b1.map((v) => v / bl);\n        const b2 = [ax[1] * b1[2] - ax[2] * b1[1], ax[2] * b1[0] - ax[0] * b1[2], ax[0] * b1[1] - ax[1] * b1[0]];\n        const brk = smooth(0.04, 0.45, a);\n        const decay = Math.exp(-a / P.vlife) * 0.85 + 0.15 * Math.exp(-a / 6);\n        const Rr = r * 0.62,\n          len = (6.2832 * Rr) / NV,\n          gam = (g.gam * decay) / Math.sqrt(1 + a * 2);\n        //\n        const pa = [-s.e2[0] * 0.95, 0.3 * (1 - brk * 0.7), -s.e2[2] * 0.95];\n        //\n        const cy = s.e2[2] * s.e1[0] - s.e2[0] * s.e1[2],\n          pd = pa[0] * s.e2[0] + pa[2] * s.e2[2] > 0 ? 1 : -1;\n        for (const e of g.el) {\n          const th = e.th + g.spin * a * 0.5,\n            cth = Math.cos(th),\n            sth = Math.sin(th);\n          const rad = [b1[0] * cth + b2[0] * sth, b1[1] * cth + b2[1] * sth, b1[2] * cth + b2[2] * sth];\n          const tan = [\n            ax[1] * rad[2] - ax[2] * rad[1],\n            ax[2] * rad[0] - ax[0] * rad[2],\n            ax[0] * rad[1] - ax[1] * rad[0],\n          ];\n          const side = rad[0] * s.e1[0] + rad[2] * s.e1[2],\n            sg = side >= 0 ? 1 : -1,\n            pw = (-sg * cy > 0 ? 1 : -1) * pd;\n          const lat_ = sg * Rr * (0.6 + 0.4 * Math.abs(side)),\n            lon_ = (rad[0] * s.e2[0] + rad[2] * s.e2[2]) * Rr * 1.2;\n          const k1 = gam * len * e.w,\n            k2 = pw * (0.35 + 0.65 * Math.abs(side)) * P.pair * (1 + sg * g.imb) * 1.6;\n          for (let d = 0; d < 3; d++) {\n            const pp = s.e1[d] * lat_ + pa[d] * lon_ + (d === 1 ? 0.1 * Rr : 0) + e.j[d] * Rr * 0.8;\n            e.o[d] = mix(rad[d] * Rr, pp, brk) + e.d[d];\n            e.a[d] = k1 * mix(tan[d], pa[d] * k2, brk);\n          }\n          e.core = Rr * (0.7 + 0.3 * brk);\n        }\n        //\n        ind(g.el, 0, 0, 0, io2);\n        NBL.length = 0;\n        for (const o of [groups[gi - 1], groups[gi + 1]]) {\n          if (!o || o.c >= born || t - o.t0 > P.life) continue;\n          const so = slugs[o.c],\n            dx = so.p[0] - s.p[0],\n            dy = so.p[1] - s.p[1],\n            dz = so.p[2] - s.p[2];\n          if (dx * dx + dy * dy + dz * dz <= 16 * r * r + 4) NBL.push(o, dx, dy, dz);\n        }\n        for (const e of g.el) {\n          ind(g.el, e.o[0], e.o[1], e.o[2], io);\n          for (let d = 0; d < 3; d++) {\n            e.d[d] += (io[d] - io2[d]) * vstep * 0.6;\n            e.d[d] *= 1 - 0.3 * vstep;\n          }\n          for (let q = 0; q < NBL.length; q += 4) {\n            const o = NBL[q],\n              dx = NBL[q + 1],\n              dy = NBL[q + 2],\n              dz = NBL[q + 3];\n            ind(o.el, e.o[0] - dx, e.o[1] - dy, e.o[2] - dz, io);\n            for (let d = 0; d < 3; d++) e.d[d] += io[d] * vstep * 0.5;\n          }\n          const dl = Math.hypot(...e.d);\n          if (dl > r * 0.6) for (let d = 0; d < 3; d++) e.d[d] *= (r * 0.6) / dl;\n        }\n        //\n        const prev = groups[gi - 1];\n        if (prev && t - prev.t0 < 4) {\n          const so = slugs[prev.c];\n          ind(prev.el, s.p[0] - so.p[0], s.p[1] - so.p[1], s.p[2] - so.p[2], io);\n          const il = Math.hypot(...io),\n            k = Math.min(1, 2 / (il + 1e-6)) * 0.15 * vstep;\n          for (let n = g.a; n < Math.min(g.b, born); n++) for (let d = 0; d < 3; d++) slugs[n].p[d] += io[d] * k;\n        }\n        while (g.nk < KEYS && ages[g.nk] <= a + vstep * 0.5) {\n          let o = (gi * KEYS + g.nk) * NV * 8;\n          for (const e of g.el) {\n            vkeys.set([e.o[0], e.o[1], e.o[2], e.core, e.a[0], e.a[1], e.a[2], 0.75 * brk], o);\n            o += 8;\n          }\n          g.nk++;\n        }\n      }\n     if (__c) __c.take(born); }\n    if (__c) __c.advance(first, born, t); else for (let n = first; n < born; n++) {\n      const s = slugs[n],\n        a = t - s.t;\n      while (s.nk < KEYS && ages[s.nk] <= a + step) store(n, s.nk++);\n      s.p[0] += s.v[0] * step;\n      s.p[1] += s.v[1] * step;\n      s.p[2] += s.v[2] * step;\n    }\n  }\n  //\n   if (__c) __c.done();\n',
      ],
    ],
  ],
  [
    'flip',
    'parts/fx/billow-breath.js',
    [['export function flipTexture(d, raw) {', 1082, '1fxdl8n1bs92m9']],
    [
      [
        'const NL = NT * NF * 2,\n    M = AN * AN * NL,\n    mips = 5;\n  ',
        'const NL = NT * NF * 2,\n    M = AN * AN * NL,\n    mips = 5;\n   { const __t = __bt.flip(d, raw, AN, NL, mips); if (__t) return __t; } ',
      ],
    ],
  ],
  [
    'air',
    'parts/terrain/alps/valleyair.js',
    [['const m = M.buildMap(H);', 24, '1w0tutt1meqi1n']],
    [
      [
        "let M;\n  try {\n    M = await import(['../../../core/x', 'air/host.js'].join('/'));\n  } catch {\n    return;\n  }\n  ",
        "let M;\n  try {\n    M = await import(['../../../core/x', 'air/host.js'].join('/'));\n  } catch {\n    return;\n  }\n   M = await __bt.air(M); ",
      ],
      ['X.setMist?.(undefined, mistOpts || undefined);', 'X.setMist?.(M.mist, mistOpts || undefined);'],
    ],
    [
      ['core/x/air/host.js', "import * as V from '../../../world/geo/vast.js';", 4292, '1moi32foja9h'],
      ['core/x/air/host.js', 'X.setMist = (fn = buildMist, o) =>', 344, 'rfjwpdmbaxwv'],
      ['core/x/air/mist.js', "import * as V from '../../../world/geo/vast.js';", 5741, '1i3m9hknbez1i'],
    ],
  ],
  [
    'lobes',
    'parts/plume/lobes.js',
    [
      ['export function createLobes(d, nest = 0) {', 2607, 'je68ev14epnn3'],
      ['const ir = 1 / (r * r);\n        for', 2684, 'xaipy71u7x4jt'],
      ['for (let z = 0; z < h; z++)', 420, '565k2q1qgjuk'],
    ],
    [
      [
        'export function createLobes(d, nest = 0) {',
        'export function createLobes(d, nest = 0) { { const __t = __bt.lobes(d, nest); if (__t) return __t; }',
      ],
    ],
  ],
  [
    'granite',
    'parts/terrain/granite.js',
    [
      ['const N = 512,', 8615, '1xu4qb9rkboj'],
      ['fn grTap(', 1830, '1by6wbp9zuhpb'],
      ['export function graniteShade(ctx, b = 16) {', 466, 'u66kyn4hsdhf'],
    ],
    [
      [
        "import { noiseTile } from './range/grid.js';",
        "import { noiseTile as __nt } from './range/grid.js'; const noiseTile = __bt.noise(__nt, rand);",
      ],
      [
        'for (let j = 0; j < N; j++)\n      for (let i = 0; i < N; i++) {\n        const k = j * N + i,\n          x = i',
        ' if (!__bt.faces(N, P, Q, px, py, ph, pa, pb, pt, pf, n3, !wgt ? 0 : P === 16 ? 1 : 2, n1, H, T, F)) for (let j = 0; j < N; j++)\n      for (let i = 0; i < N; i++) {\n        const k = j * N + i,\n          x = i',
      ],
      [
        'for (let i = 0; i < N; i++) {\n    let s = 0;',
        ' if (!__bt.water(H, G, st, S, N)) for (let i = 0; i < N; i++) {\n    let s = 0;',
      ],
      ['for (let c = 0; c < 8; c++) {', 'if (!__bt.horizons(H, N, steps, HOR, B, D)) for (let c = 0; c < 8; c++) {'],
      ['const t = graniteTile();', 'const t = __bt.sunlit(ctx, graniteTile);'],
    ],
    [
      ['parts/terrain/range/grid.js', 'export function noiseTile(', 1592, '1n8y537xk6jyj'],
      ['core/engine.js', '...layout.SUN_DIR,\n        sample', 40, 'yv53gnmeehu7'],
    ],
  ],
  [
    'alps',
    'parts/terrain/alps/horn/index.js',
    [
      ['const u8 = (', 68, 'uz069w1dcvbn6'],
      ['const ss = (', 115, '1brytnibr4ih8'],
      ['function prepare(G, api) {', 2510, '12ewbf71skhxwv'],
    ],
    [
      [
        'for (let j = 0; j < cy; j++)\n    for (let i = 0; i < cx; i++) {',
        ' if (!__bt.alpsLattice(G, api, cs, cx, cy, W, S, ownW, null)) for (let j = 0; j < cy; j++)\n    for (let i = 0; i < cx; i++) {',
      ],
      [
        'for (let j = 0; j < ny; j++)\n    for (let i = 0; i < nx; i++) {\n      const k = j * nx + i,\n        o = k * 8,\n        w = bil(W, i, j);',
        ' if (!__bt.alpsSeat(G, api, cs, cx, W, S, order, own, mk, wear, true)) for (let j = 0; j < ny; j++)\n    for (let i = 0; i < nx; i++) {\n      const k = j * nx + i,\n        o = k * 8,\n        w = bil(W, i, j);',
      ],
    ],
  ],
  [
    'alps',
    'parts/terrain/alps/bold/index.js',
    [
      ['const u8 = (', 68, 'uz069w1dcvbn6'],
      ['const ss = (', 115, '1brytnibr4ih8'],
      ['function prepare(G, api) {', 2295, '3fpy5v37sn5r'],
    ],
    [
      [
        'for (let j = 0; j < cy; j++)\n    for (let i = 0; i < cx; i++) {',
        ' if (!__bt.alpsLattice(G, api, cs, cx, cy, W, S, ownW, ownD)) for (let j = 0; j < cy; j++)\n    for (let i = 0; i < cx; i++) {',
      ],
      [
        'for (let j = 0; j < ny; j++)\n    for (let i = 0; i < nx; i++) {\n      const k = j * nx + i,\n        o = k * 8,\n        w = bil(W, i, j);',
        ' if (!__bt.alpsSeat(G, api, cs, cx, W, S, order, own, mk, wear, false)) for (let j = 0; j < ny; j++)\n    for (let i = 0; i < nx; i++) {\n      const k = j * nx + i,\n        o = k * 8,\n        w = bil(W, i, j);',
      ],
    ],
  ],
  [
    'camp',
    'parts/cues/hamlet.js',
    [['function seenIn(S, p) {', 3836, '1ngcvdn1n077tt']],
    [
      [
        'return S.shots.filter((sh) => [0.1, 0.5, 0.9].filter((u) => clear(S.cam(mix(sh.t0, sh.t1, u)))).length >= 2);',
        'return  __bt.campSeen(S, p, T, deck) || S.shots.filter((sh) => [0.1, 0.5, 0.9].filter((u) => clear(S.cam(mix(sh.t0, sh.t1, u)))).length >= 2);',
      ],
      [
        'for (let j = 0; j < GN; j++)\n    for (let i = 0; i < GN; i++) {\n      const x = x0 + (i + 0.5) * GCELL',
        ' if (!__bt.campGround(S, site, foot, ways, trackX, ry, G, x0, z0, GN, GCELL, sx, sz, rise)) for (let j = 0; j < GN; j++)\n    for (let i = 0; i < GN; i++) {\n      const x = x0 + (i + 0.5) * GCELL',
      ],
    ],
    [['parts/cues/site.js', 'export const clamp =', 291, '7ung0trvn099']],
  ],
];
let S,
  exact = false,
  skip = null;
const use = (k) => S.use(k);
const on = (id) => S.on && !(skip && skip.test(id));
const near = (id) => on(id) && !exact;

//
//
function rotv(q, x, y, z, o, b) {
  const qx = q[0],
    qy = q[1],
    qz = q[2],
    w = q[3],
    tx = 2 * (qy * z - qz * y),
    ty = 2 * (qz * x - qx * z),
    tz = 2 * (qx * y - qy * x);
  o[b] = x + w * tx + qy * tz - qz * ty;
  o[b + 1] = y + w * ty + qz * tx - qx * tz;
  o[b + 2] = z + w * tz + qx * ty - qy * tx;
}
function history(tr, H, step, end) {
  const { t0, HZ, n, pos, up, fwd } = H;
  if (!tr.pose || !tr.stackAt || n < 2) return false;
  const A = tr.anchors?.stack,
    r = [0, 0, 0];
  const from = (P, o) => {
    rotv(P.quaternion, A[0], A[1], A[2], r, 0);
    o[0] = P.position[0] + r[0];
    o[1] = P.position[1] + r[1];
    o[2] = P.position[2] + r[2];
  };
  let one =
    !!A && A.length >= 3 && !A.carrier && Number.isFinite(A[0]) && Number.isFinite(A[1]) && Number.isFinite(A[2]);
  if (one)
    for (const i of [0, n >> 1, n - 1]) {
      const t = t0 + i / HZ,
        P = tr.pose(0, t),
        s = tr.stackAt(t),
        o = [0, 0, 0];
      if (!P?.quaternion || !P.position || !s) {
        one = false;
        break;
      }
      from(P, o);
      if (o[0] !== s[0] || o[1] !== s[1] || o[2] !== s[2]) {
        one = false;
        break;
      }
    }
  const id = [0, 0, 0, 1];
  const at = (i, o, b) => {
    const t = t0 + i / HZ;
    let q;
    if (one) {
      const P = tr.pose(0, t);
      q = P.quaternion;
      rotv(q, A[0], A[1], A[2], o, b);
      o[b] = P.position[0] + o[b];
      o[b + 1] = P.position[1] + o[b + 1];
      o[b + 2] = P.position[2] + o[b + 2];
    } else {
      const p = tr.stackAt(t);
      o[b] = p[0];
      o[b + 1] = p[1];
      o[b + 2] = p[2];
      q = tr.pose(0, t)?.quaternion || id;
    }
    rotv(q, 0, 1, 0, o, b + 3);
    rotv(q, 1, 0, 0, o, b + 6);
  };
  const put = (i, o, b) => {
    const j = i * 3;
    pos[j] = o[b];
    pos[j + 1] = o[b + 1];
    pos[j + 2] = o[b + 2];
    up[j] = o[b + 3];
    up[j + 1] = o[b + 4];
    up[j + 2] = o[b + 5];
    fwd[j] = o[b + 6];
    fwd[j + 1] = o[b + 7];
    fwd[j + 2] = o[b + 8];
  };
  if (step <= 1) {
    const o = new Float64Array(9);
    for (let i = 0; i < n; i++) {
      at(i, o, 0);
      put(i, o, 0);
    }
    use('history');
    return true;
  }
  //
  const K = [];
  const stop = Number.isFinite(end) ? Math.round((end - t0) * HZ) : -1;
  for (let i = 0; i < n - 1;) {
    K.push(i);
    let j = Math.min(n - 1, i + step);
    if (stop > i && stop < j) j = stop;
    i = j;
  }
  K.push(n - 1);
  const m = K.length,
    V = new Float64Array(m * 9),
    fine = new Uint8Array(m);
  for (let k = 0; k < m; k++) at(K[k], V, k * 9);
  //
  for (let k = 1; k < m - 1; k++) {
    const a = K[k] - K[k - 1],
      b = K[k + 1] - K[k];
    let e = 0,
      f = 0;
    for (let c = 0; c < 9; c++) {
      const d = ((V[k * 9 + 9 + c] - V[k * 9 + c]) / b - (V[k * 9 + c] - V[k * 9 - 9 + c]) / a) * step;
      if (c < 3) e += d * d;
      else f += d * d;
    }
    if (e > 6e-6 || f > 4e-6) fine[k - 1] = fine[k] = 1;
  }
  const o = new Float64Array(9);
  for (let k = 0; k < m - 1; k++) {
    const i = K[k],
      j = K[k + 1],
      b = k * 9;
    put(i, V, b);
    for (let s = i + 1; s < j; s++) {
      if (fine[k]) at(s, o, 0);
      else {
        const u = (s - i) / (j - i);
        for (let c = 0; c < 9; c++) o[c] = V[b + c] + (V[b + 9 + c] - V[b + c]) * u;
      }
      put(s, o, 0);
    }
  }
  put(n - 1, V, (m - 1) * 9);
  use('history');
  return true;
}

//
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function carrier(slugs, H, P, modes, W, keys, ages, step, NAIR, KEYS) {
  const N = slugs.length,
    HZ = H.HZ;
  const per = step * HZ;
  if (
    !N ||
    modes.length !== 64 ||
    !(P.life > 0) ||
    P.life > 120 ||
    !(per >= 1) ||
    Math.abs(per - Math.round(per)) > 1e-6
  )
    return null;
  const kd = slugs[0].kd;
  for (const s of slugs) {
    if (s.kd !== kd || s.air?.length !== NAIR + 1 || s.nk !== 0 || !s.x0 || !s.p || !s.v) return null;
    if (!Number.isFinite(kd + s.ee + s.rel + s.ent + s.buoy + s.work + s.kick + s.r + s.m + s.g)) return null;
    const b = (s.t - H.t0) * HZ;
    if (!(Math.abs(b - Math.round(b)) <= 1e-3) || b < -0.5) return null;
  }
  if (
    !Number.isFinite(P.early + P.late + P.buoyT + P.hdrag + P.beta + P.diff + P.alpha + P.taperG + P.couple0 + P.couple)
  )
    return null;
  //
  const NA = Math.ceil((P.life + 2 * step) * HZ) + 2,
    TA = new Float64Array(NA * 8),
    TQ = new Int32Array(NA);
  for (let i = 0; i < NA; i++) {
    const a = i / HZ,
      o = i * 8;
    const qf = Math.min(NAIR - 0.001, (a / P.life) * NAIR),
      qi = qf | 0;
    TQ[i] = qi * 3;
    TA[o] = qf - qi;
    TA[o + 1] = sm(0, 0.6, a);
    TA[o + 2] = 1 + P.early * Math.exp(-a / 0.9);
    TA[o + 3] = P.late * a;
    TA[o + 4] = Math.exp(-a / P.buoyT) * sm(0, 0.25, a) * step;
    TA[o + 5] = Math.exp(-kd * (0.4 + 1.3 * Math.exp(-a / 0.35)) * step);
    TA[o + 6] = Math.exp(-P.hdrag * (1.0 + 1.6 * (1 - sm(0, 0.3, a))) * step);
    TA[o + 7] = sm(0.15, 1.2, a);
  }
  //
  const X = new Float64Array(N * 8),
    K = new Float64Array(N * 8),
    AI = new Int32Array(N),
    NK = new Int32Array(N),
    BI = new Int32Array(N);
  const airs = new Map();
  const AL = [];
  for (let n = 0; n < N; n++) {
    const s = slugs[n],
      o = n * 8,
      k = o;
    X[o] = s.p[0];
    X[o + 1] = s.p[1];
    X[o + 2] = s.p[2];
    X[o + 3] = s.v[0];
    X[o + 4] = s.v[1];
    X[o + 5] = s.v[2];
    X[o + 6] = s.r;
    X[o + 7] = s.m;
    K[k] = s.t;
    K[k + 1] = s.x0[1];
    K[k + 2] = P.beta * (0.6 + 0.6 * s.ee);
    K[k + 3] = P.diff * (0.1 + (0.9 * Math.min(s.rel, 9)) / 6.5);
    K[k + 4] = s.ent * step;
    K[k + 5] = s.buoy * (0.75 + (0.25 * s.rel) / 6.5);
    K[k + 6] = 0.1 + 0.2 * s.work;
    K[k + 7] = 0.4 * Math.min(1, s.kick);
    BI[n] = Math.round((s.t - H.t0) * HZ);
    let ai = airs.get(s.air);
    if (ai === undefined) {
      ai = AL.length;
      airs.set(s.air, ai);
      for (const w of s.air) AL.push(w[0], w[1], w[2]);
    }
    AI[n] = ai;
  }
  const AIR = Float64Array.from(AL);
  const SN = 4096,
    sinT = new Float64Array(SN);
  for (let i = 0; i < SN; i++) sinT[i] = Math.fround(Math.sin((i / SN) * 6.283185307));
  const sc = SN / 6.283185307,
    MD = new Float64Array(64),
    PH = new Float64Array(8);
  for (let i = 0; i < 64; i++) MD[i] = (i & 7) < 3 ? modes[i] * sc : modes[i];
  const vel = new Float32Array(N * 3),
    pos = new Float32Array(N * 3);
  const alpha = P.alpha,
    tg = P.taperG,
    c0 = P.couple0,
    cp = P.couple * step,
    lim = Math.min(1, 4 * step);
  const HP = H.pos,
    HF = H.fwd,
    AG = Float64Array.from(ages);
  let lent = 0;
  use('carry');
  //
  const MR = 4,
    ME = new Float64Array(N * 3);
  const kvA = Math.min(0.6, (c0 + 16) * cp),
    kpA = Math.min(0.3, 14 * cp),
    a2 = 2 * HZ;
  let tick = 0;
  const lead = (MR - 1) * 0.5 * step;
  const out = (n) => {
    const s = slugs[n],
      o = n * 8;
    s.p[0] = X[o];
    s.p[1] = X[o + 1];
    s.p[2] = X[o + 2];
    s.v[0] = X[o + 3];
    s.v[1] = X[o + 4];
    s.v[2] = X[o + 5];
    s.r = X[o + 6];
  };
  const back = (n) => {
    const p = slugs[n].p,
      o = n * 8;
    X[o] = p[0];
    X[o + 1] = p[1];
    X[o + 2] = p[2];
  };
  return {
    //
    lend(groups, first, born, t, age) {
      let g0 = slugs[born - 1].g;
      const g00 = slugs[first].g;
      while (g0 > g00 && !(t - groups[g0 - 1].t0 > age)) g0--;
      lent = groups[Math.max(0, g0 - 1)].a;
      for (let n = lent; n < born; n++) out(n);
      return g0;
    },
    take(born) {
      for (let n = lent; n < born; n++) back(n);
    },
    carry(first, born, hi, t) {
      const sp = H.speed[hi / 3],
        hx = HP[hi],
        hy = HP[hi + 1],
        hz = HP[hi + 2],
        fx = HF[hi],
        fz = HF[hi + 2];
      const tm = t + lead,
        wx = W[0] * tm,
        wz = W[2] * tm,
        now = Math.round((t - H.t0) * HZ);
      const fresh = tick++ % MR === 0;
      for (let i = 0; i < 8; i++) PH[i] = (modes[i * 8 + 3] * tm + modes[i * 8 + 7]) * sc + 16777216;
      for (let n = first; n < born; n++) {
        const o = n * 8,
          k = o,
          ai = now - BI[n],
          q = ai * 8;
        const px = X[o],
          py = X[o + 1],
          pz = X[o + 2];
        const A = AI[n] + TQ[ai],
          qu = TA[q],
          mw = TA[q + 1];
        let sh = (py - K[k + 1]) * 0.1;
        sh = sh < 0 ? 0 : sh > 1 ? 1 : sh;
        const shear = 0.85 + 0.3 * (sh * sh * (3 - 2 * sh));
        let a = 0,
          b = 0,
          e = 0;
        const j = n * 3;
        if (fresh || ai < per) {
          const mx = px + X[o + 3] * lead - wx,
            my = py + X[o + 4] * lead,
            mz = pz + X[o + 5] * lead - wz;
          for (let i = 0, m = 0; i < 64; i += 8, m++) {
            const s = sinT[((MD[i] * mx + MD[i + 1] * my + MD[i + 2] * mz + PH[m]) | 0) & 4095];
            a += MD[i + 4] * s;
            b += MD[i + 5] * s;
            e += MD[i + 6] * s;
          }
          ME[j] = a;
          ME[j + 1] = b;
          ME[j + 2] = e;
        } else {
          a = ME[j];
          b = ME[j + 1];
          e = ME[j + 2];
        }
        let wv = 0,
          wd = 0;
        const ry = py - hy;
        if (ry < 1.5) {
          const rx = px - hx,
            rz = pz - hz,
            bk = -(rx * fx + rz * fz),
            lat = Math.abs(-rx * fz + rz * fx);
          if (bk > -2 && bk < 120 && lat < 3) {
            const f = (1 - sm(0.8, 3, lat)) * (1 - sm(-0.8, 1.5, ry)) * sm(-2, 1, bk);
            wv = 0.25 * sp * f;
            wd = -0.06 * sp * f;
          }
        }
        const a0 = AIR[A],
          a1 = AIR[A + 1],
          a2 = AIR[A + 2];
        const ax = (a0 + (AIR[A + 3] - a0) * qu) * shear + a * mw + fx * wv,
          ay = a1 + (AIR[A + 4] - a1) * qu + b * mw + wd,
          az = (a2 + (AIR[A + 5] - a2) * qu) * shear + e * mw + fz * wv;
        const vx = X[o + 3] - ax,
          vy = X[o + 4] - ay,
          vz = X[o + 5] - az,
          hor = Math.sqrt(vx * vx + vz * vz);
        const r = X[o + 6];
        const g = alpha * Math.abs(vy) + K[k + 2] * hor + (K[k + 3] * TA[q + 2] + TA[q + 3]) / (0.7 + tg * r);
        const r1 = r + K[k + 4] * g,
          gr = r1 / r;
        X[o + 7] *= gr * gr;
        X[o + 6] = r1;
        const invh = TA[q + 6];
        X[o + 3] = ax + vx * invh;
        X[o + 5] = az + vz * invh;
        let v1 = ay + vy * TA[q + 5] + K[k + 5] * TA[q + 4];
        const vf = K[k + 6];
        if (v1 < vf) v1 += (vf - v1) * lim;
        X[o + 4] = v1;
        pos[j] = px;
        pos[j + 1] = py;
        pos[j + 2] = pz;
        vel[j] = X[o + 3];
        vel[j + 1] = v1;
        vel[j + 2] = X[o + 5];
      }
      for (let n = first + 3; n < born - 3; n++) {
        const o = n * 8,
          k = o,
          ai = now - BI[n];
        let kv = kvA,
          kp = kpA;
        if (ai < a2) {
          const w = TA[ai * 8 + 7] * (1 - K[k + 7] * (1 - sm(0.8, 2, ai / HZ)));
          kv = Math.min(0.6, (c0 + 16 * w) * cp);
          kp = Math.min(0.3, 14 * w * cp);
        }
        const i = n * 3;
        X[o + 3] += kv * ((vel[i - 3] + vel[i + 3] + vel[i - 9] + vel[i + 9]) * 0.25 - vel[i + 0]);
        X[o + 0] += kp * ((pos[i - 3] + pos[i + 3] + pos[i - 9] + pos[i + 9]) * 0.25 - pos[i + 0]);
        X[o + 4] += kv * ((vel[i - 2] + vel[i + 4] + vel[i - 8] + vel[i + 10]) * 0.25 - vel[i + 1]);
        X[o + 1] += kp * ((pos[i - 2] + pos[i + 4] + pos[i - 8] + pos[i + 10]) * 0.25 - pos[i + 1]);
        X[o + 5] += kv * ((vel[i - 1] + vel[i + 5] + vel[i - 7] + vel[i + 11]) * 0.25 - vel[i + 2]);
        X[o + 2] += kp * ((pos[i - 1] + pos[i + 5] + pos[i - 7] + pos[i + 11]) * 0.25 - pos[i + 2]);
      }
    },
    advance(first, born, t) {
      for (let n = first; n < born; n++) {
        const o = n * 8,
          a = t - K[o] + step;
        let nk = NK[n];
        while (nk < KEYS && AG[nk] <= a) {
          const z = (n * KEYS + nk) * 8;
          keys[z] = X[o];
          keys[z + 1] = X[o + 1];
          keys[z + 2] = X[o + 2];
          keys[z + 3] = X[o + 6];
          keys[z + 4] = X[o + 3];
          keys[z + 5] = X[o + 4];
          keys[z + 6] = X[o + 5];
          keys[z + 7] = X[o + 7];
          nk++;
        }
        NK[n] = nk;
        X[o] += X[o + 3] * step;
        X[o + 1] += X[o + 4] * step;
        X[o + 2] += X[o + 5] * step;
      }
    },
    done() {
      for (let n = 0; n < N; n++) {
        out(n);
        slugs[n].m = X[n * 8 + 7];
        slugs[n].nk = NK[n];
      }
    },
  };
}

//
function half32(I, O, n, rows, from = 0) {
  const W = n >> 1,
    M = 0x00ff00ff,
    R = 0x00020002;
  for (let j = 0, o = from, k = 0; j < rows; j++, k += n) {
    for (const e = k + n; k < e; k += 2) {
      const a = I[k],
        b = I[k + 1],
        c = I[k + n],
        d = I[k + n + 1];
      O[o++] =
        ((((a & M) + (b & M) + (c & M) + (d & M) + R) >>> 2) & M) |
        (((((a >>> 8) & M) + ((b >>> 8) & M) + ((c >>> 8) & M) + ((d >>> 8) & M) + R) << 6) & 0xff00ff00);
    }
  }
}

//
function flip(d, raw, AN, NL, mips) {
  const L = AN * AN,
    M = L * NL;
  if (raw.length < M * 4 || AN >> (mips - 1) < 1 || AN & ((1 << (mips - 1)) - 1)) return null;
  const tex = d.createTexture({
    size: [AN, AN, NL],
    mipLevelCount: mips,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const B = Math.min(NL, 16),
    lv = [];
  for (let l = 0, n = AN; l < mips; l++, n >>= 1) lv.push(new Int32Array(n * n * B));
  const O = lv[0],
    M2 = 2 * M,
    M3 = 3 * M;
  for (let z = 0; z < NL; z += B) {
    const cnt = Math.min(B, NL - z);
    for (let i = z * L, o = 0, end = i + cnt * L; i < end;) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (const e = i + AN; i < e; i++) {
        r = (r + raw[i]) & 255;
        g = (g + raw[M + i]) & 255;
        b = (b + raw[M2 + i]) & 255;
        a = (a + raw[M3 + i]) & 255;
        O[o++] = r | (g << 8) | (b << 16) | (a << 24);
      }
    }
    for (let l = 0, n = AN; l < mips; l++, n >>= 1) {
      const v = new Uint8Array(lv[l].buffer, 0, n * n * cnt * 4);
      d.queue.writeTexture(
        { texture: tex, mipLevel: l, origin: [0, 0, z] },
        v,
        { bytesPerRow: n * 4, rowsPerImage: n },
        [n, n, cnt],
      );
      if (l < mips - 1) half32(lv[l], lv[l + 1], n, (n >> 1) * cnt);
    }
  }
  use('flip');
  return tex;
}

//
function boxBlur(a, nx, nz, r, passes = 1) {
  const t = new Float32Array(a.length),
    acc = new Float64Array(nx),
    w = 1 / (2 * r + 1);
  let s = a,
    pos = true;
  for (let k = 0; k < a.length; k++)
    if (a[k] < 0) {
      pos = false;
      break;
    }
  const lo = pos ? 0 : -Infinity;
  for (let p = 0; p < passes; p++) {
    const o = new Float32Array(a.length);
    for (let j = 0; j < nz; j++) {
      const b = j * nx;
      let v = 0;
      for (let k = -r; k <= r; k++) v += s[b + (k < 0 ? 0 : k >= nx ? nx - 1 : k)];
      for (let i = 0; i < nx; i++) {
        t[b + i] = v * w;
        const e = i + r + 1,
          f = i - r;
        v += s[b + (e >= nx ? nx - 1 : e)] - s[b + (f < 0 ? 0 : f)];
      }
    }
    acc.fill(0);
    for (let k = -r; k <= r; k++) {
      const b = (k < 0 ? 0 : k >= nz ? nz - 1 : k) * nx;
      for (let i = 0; i < nx; i++) acc[i] += t[b + i];
    }
    for (let j = 0; j < nz; j++) {
      const b = j * nx,
        e = (j + r + 1 >= nz ? nz - 1 : j + r + 1) * nx,
        f = (j - r < 0 ? 0 : j - r) * nx;
      for (let i = 0; i < nx; i++) {
        const v = acc[i] * w;
        o[b + i] = v < lo ? lo : v;
        acc[i] += t[e + i] - t[f + i];
      }
    }
    s = o;
  }
  return s;
}

//
function noiseGrid(out, nx, nz, fx, fz, gain, first) {
  const hs = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const I = new Int32Array(nx),
    U = new Float64Array(nx),
    J = new Int32Array(nz),
    Vv = new Float64Array(nz);
  for (let i = 0; i < nx; i++) {
    const x = fx(i),
      c = Math.floor(x),
      a = x - c;
    I[i] = c;
    U[i] = a * a * (3 - 2 * a);
  }
  for (let j = 0; j < nz; j++) {
    const y = fz(j),
      c = Math.floor(y),
      b = y - c;
    J[j] = c;
    Vv[j] = b * b * (3 - 2 * b);
  }
  const i0 = I[0],
    j0 = J[0],
    w = I[nx - 1] - i0 + 2,
    h = J[nz - 1] - j0 + 2,
    T = new Float64Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) T[j * w + i] = hs(i0 + i, j0 + j);
  for (let j = 0, k = 0; j < nz; j++) {
    const r = (J[j] - j0) * w - i0,
      v = Vv[j];
    for (let i = 0; i < nx; i++, k++) {
      const q = r + I[i],
        u = U[i],
        n = (T[q] * (1 - u) + T[q + 1] * u) * (1 - v) + (T[q + w] * (1 - u) + T[q + w + 1] * u) * v;
      out[k] = first ? gain * n : out[k] + gain * n;
    }
  }
  return out;
}

//
function airMap(H, MAP, V, SUN, findBodies) {
  const { x0, z0, sx, sz, nx, nz } = MAP,
    cx = sx / nx,
    cz = sz / nz,
    n = nx * nz;
  const G = new Float32Array(n),
    Sh = new Float32Array(n);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) G[j * nx + i] = H(x0 + (i + 0.5) * cx, z0 + (j + 0.5) * cz);
  const hl = Math.hypot(SUN[0], SUN[2]),
    ux = SUN[0] / hl,
    uz = SUN[2] / hl,
    rise = SUN[1] / hl;
  const major = Math.abs(ux) / cx > Math.abs(uz) / cz;
  const di = major ? Math.sign(ux) : ux / cx / (Math.abs(uz) / cz),
    dj = major ? uz / cz / (Math.abs(ux) / cx) : Math.sign(uz);
  const drop = Math.hypot(di * cx, dj * cz) * rise;
  const sweep = (i, j) => {
    const fi = i + di,
      fj = j + dj,
      p = Math.floor(fi),
      q = Math.floor(fj),
      a = fi - p,
      b = fj - q,
      k = q * nx + p;
    let v00, v10, v01, v11;
    if (p >= 0 && q >= 0 && p < nx - 1 && q < nz - 1) {
      v00 = Sh[k];
      v10 = Sh[k + 1];
      v01 = Sh[k + nx];
      v11 = Sh[k + nx + 1];
    } else {
      const g = (p, q) => (p < 0 || q < 0 || p >= nx || q >= nz ? -1e4 : Sh[q * nx + p]);
      v00 = g(p, q);
      v10 = g(p + 1, q);
      v01 = g(p, q + 1);
      v11 = g(p + 1, q + 1);
    }
    const c = j * nx + i;
    Sh[c] = Math.max(G[c], (v00 * (1 - a) + v10 * a) * (1 - b) + (v01 * (1 - a) + v11 * a) * b - drop);
  };
  if (major)
    for (let a = 0; a < nx; a++) {
      const i = di > 0 ? nx - 1 - a : a;
      for (let j = 0; j < nz; j++) sweep(i, j);
    }
  else
    for (let a = 0; a < nz; a++) {
      const j = dj > 0 ? nz - 1 - a : a;
      for (let i = 0; i < nx; i++) sweep(i, j);
    }
  //
  const R = 8,
    lo = new Float32Array(n),
    tmp = new Float32Array(n),
    row = new Float32Array(nx + 2 * R);
  for (let j = 0; j < nz; j++) {
    const b = j * nx;
    row.fill(G[b], 0, R);
    row.set(G.subarray(b, b + nx), R);
    row.fill(G[b + nx - 1], R + nx);
    for (let i = 0; i < nx; i++) {
      let m = row[i];
      for (let k = 2; k <= 16; k += 2) if (row[i + k] < m) m = row[i + k];
      tmp[b + i] = m < 1e9 ? m : 1e9;
    }
  }
  for (let j = 0; j < nz; j++) {
    const b = j * nx;
    lo.fill(1e9, b, b + nx);
    for (let k = -R; k <= R; k += 2) {
      const s = Math.min(nz - 1, Math.max(0, j + k)) * nx;
      for (let i = 0; i < nx; i++) if (tmp[s + i] < lo[b + i]) lo[b + i] = tmp[s + i];
    }
  }
  const F = boxBlur(lo, nx, nz, 10, 2),
    out = new Float32Array(n * 4);
  const X = (i) => x0 + (i + 0.5) * cx,
    Z = (j) => z0 + (j + 0.5) * cz;
  const NZ = noiseGrid(
    noiseGrid(
      new Float64Array(n),
      nx,
      nz,
      (i) => X(i) / 900 + 3,
      (j) => Z(j) / 900,
      0.65,
      true,
    ),
    nx,
    nz,
    (i) => X(i) / 350,
    (j) => Z(j) / 350 + 9,
    0.35,
  );
  for (let j = 0, k = 0; j < nz; j++) {
    const z = Z(j),
      vx = V.valleyX(z),
      vh = V.valleyHalf(z),
      vy = V.valleyY(z);
    for (let i = 0; i < nx; i++, k++) {
      const off = Math.max(0, Math.abs(X(i) - vx) - vh),
        w = off ? Math.exp(-off / 900) : 1,
        f = F[k];
      out[k * 4] = G[k];
      out[k * 4 + 1] = Sh[k];
      out[k * 4 + 2] = Math.min(f, vy) * w + Math.min(f, 500) * (1 - w);
      out[k * 4 + 3] = NZ[k];
    }
  }
  G.bodies = findBodies(H);
  use('air');
  return { out, G };
}

//
function airLayers(M, cam, o, V) {
  const { x0, z0, sx, sz, nx, nz } = M,
    cx = sx / nx,
    cz = sz / nz,
    L = new Float32Array(nx * nz),
    hit = new Uint8Array(nx * nz);
  const [ox, , oz] = cam.o,
    reach = o.reach ?? 350,
    core = o.core ?? 0.0;
  for (const [ri, R] of (V.RIDGES || []).entries()) {
    const K = R.crest,
      w = (o.weights || [1, 1, 1, 1, 1])[ri] ?? 1;
    const a0 = K[0],
      a1 = K[1],
      rl = Math.hypot(a0[0] - a1[0], a0[2] - a1[2]);
    const P = [[a0[0] + ((a0[0] - a1[0]) / rl) * 3000, 0, a0[2] + ((a0[2] - a1[2]) / rl) * 3000], ...K];
    const e0 = K[K.length - 1],
      e1 = K[K.length - 2],
      el = Math.hypot(e0[0] - e1[0], e0[2] - e1[2]);
    P.push([e0[0] + ((e0[0] - e1[0]) / el) * 4000, 0, e0[2] + ((e0[2] - e1[2]) / el) * 4000]);
    hit.fill(0);
    for (let s = 0; s < P.length - 1; s++) {
      const ax = P[s][0] - ox,
        az = P[s][2] - oz,
        ex = P[s + 1][0] - P[s][0],
        ez = P[s + 1][2] - P[s][2],
        num = ax * ez - az * ex,
        sg = num < 0 ? -1 : 1;
      const last = s === P.length - 2,
        an = sg * num;
      for (let j = 0; j < nz; j++) {
        const dz = z0 + (j + 0.5) * cz - oz,
          c0 = -dz * ex,
          c1 = ax * dz;
        //
        let lo = -Infinity,
          hi = Infinity;
        const lim = (p, q) => {
          if (q > 0) {
            const v = -p / q;
            if (v > lo) lo = v;
          } else if (q < 0) {
            const v = -p / q;
            if (v < hi) hi = v;
          } else if (p < 0) hi = -Infinity;
        };
        lim(sg * c0 - an, sg * ez);
        lim(sg * c1, -sg * az);
        lim(sg * (c0 - c1), sg * (ez + az));
        if (lo > hi) continue;
        const i0 = Math.max(0, Math.floor((lo + ox - x0) / cx) - 1),
          i1 = Math.min(nx - 1, Math.ceil((hi + ox - x0) / cx) + 1);
        for (let i = i0, k = j * nx + i0; i <= i1; i++, k++) {
          if (hit[k]) continue;
          const dx = x0 + (i + 0.5) * cx - ox,
            den = dx * ez - dz * ex;
          if (Math.abs(den) < 1e-6) continue;
          const t = num / den;
          if (t <= 0 || t >= 1) continue;
          const u = (ax * dz - az * dx) / den;
          if (u < 0 || u > 1) continue;
          hit[k] = 1;
          const behind = (1 - t) * Math.sqrt(dx * dx + dz * dz);
          let v = sm(0, 200, behind) * (1 - 0.5 * sm(1500, 3500, behind));
          if (last) v *= core + (1 - core) * (1 - sm(0, reach, u * 4000));
          L[k] += v * w;
        }
      }
    }
  }
  for (let i = 0; i < L.length; i++) if (L[i]) L[i] = 2.5 * (1 - Math.exp(-L[i] / 2.5));
  return boxBlur(L, nx, nz, 2, 2);
}

//
function airMist(G, M, cam, o, V) {
  const { x0, z0, sx, sz, nx, nz } = M,
    cx = sx / nx,
    cz = sz / nz,
    n = nx * nz;
  const start = o.start ?? 800,
    end = o.end ?? 5000,
    lift = o.lift ?? 40,
    depth = o.depth ?? 130,
    keep = o.keep || [];
  const D = new Float32Array(n),
    T = new Float32Array(n),
    Wt = new Float32Array(n);
  const [ox, oy, oz] = cam.o,
    az0 = Math.atan2(cam.f[0], cam.f[2]);
  const ND = Math.max(0, Math.ceil((end - 200) / 12)),
    FD = new Float64Array(ND);
  for (let s = 0; s < ND; s++) {
    const d = 200 + 12 * s;
    FD[s] = sm(start, start + 500, d) * (1 - sm(end - 1200, end, d));
  }
  for (let r = 0; r < 900; r++) {
    const a = az0 + (r / 900 - 0.5) * 2.4,
      dx = Math.sin(a),
      dz = Math.cos(a);
    let best = -1e9,
      crestD = 0,
      last = 0;
    for (let d = 200, s = 0; d < end; d += 12, s++) {
      const x = ox + dx * d,
        z = oz + dz * d,
        gx = (x - x0) / cx,
        gz = (z - z0) / cz;
      const i = Math.floor(gx),
        j = Math.floor(gz);
      if (i < 0 || j < 0 || i >= nx || j >= nz) break;
      let fi = gx - 0.5,
        fj = gz - 0.5;
      fi = fi < 0 ? 0 : fi > nx - 1.001 ? nx - 1.001 : fi;
      fj = fj < 0 ? 0 : fj > nz - 1.001 ? nz - 1.001 : fj;
      const p = fi | 0,
        q = fj | 0,
        fa = fi - p,
        fb = fj - q,
        c = q * nx + p;
      const g = (G[c] * (1 - fa) + G[c + 1] * fa) * (1 - fb) + (G[c + nx] * (1 - fa) + G[c + nx + 1] * fa) * fb,
        sl = (g - oy) / d;
      const k = j * nx + i,
        fade = FD[s];
      if (sl > best) {
        if (last > 0 && fade > 0) {
          const w = last * fade;
          if (w > D[k]) D[k] = w;
          T[k] += (g + lift * last) * w;
          Wt[k] += w;
        }
        last *= 0.9;
        best = sl;
        crestD = d;
        continue;
      }
      const sight = oy + best * d,
        gap = sight - g,
        behind = d - crestD;
      if (gap < 20 || behind < 60) continue;
      const l = sm(20, 90, gap) * sm(60, 250, behind);
      if (l > last) last = l;
      const w = last * fade;
      if (w <= 0) continue;
      if (w > D[k]) D[k] = w;
      T[k] += Math.min(sight + lift, g + depth * 1.5) * w;
      Wt[k] += w;
    }
  }
  const Db = boxBlur(D, nx, nz, 4, 3),
    Tb = boxBlur(T, nx, nz, 8, 2),
    Wb = boxBlur(Wt, nx, nz, 8, 2);
  const out = new Float32Array(n * 4),
    LY = airLayers(M, cam, o, V);
  const X = (i) => x0 + (i + 0.5) * cx,
    Z = (j) => z0 + (j + 0.5) * cz;
  const NZ = noiseGrid(
    noiseGrid(
      new Float64Array(n),
      nx,
      nz,
      (i) => X(i) / 600 + 11,
      (j) => Z(j) / 420 + 5,
      0.6,
      true,
    ),
    nx,
    nz,
    (i) => X(i) / 240,
    (j) => Z(j) / 190 + 3,
    0.4,
  );
  const fl = o.floor ?? 0.0,
    ce = o.centre ?? 0.3;
  for (let j = 0, k = 0; j < nz; j++) {
    const z = Z(j),
      vx = V.valleyX(z),
      vh = V.valleyHalf(z);
    for (let i = 0; i < nx; i++, k++) {
      const x = X(i),
        nzv = NZ[k],
        top = Wb[k] > 1e-3 ? Tb[k] / Wb[k] : G[k];
      let w = Math.min(1, Db[k] * 1.8);
      if (w > 0) {
        w *= fl + (1 - fl) * sm(0.45, 0.65, nzv);
        w *= ce + (1 - ce) * sm(0.2, 0.8, Math.abs(x - vx) / vh);
        for (const q of keep) {
          const ex = x - q[0],
            ez = z - q[1];
          if (Math.abs(ex) < q[2] && Math.abs(ez) < q[2]) w *= sm(q[2] * 0.5, q[2], Math.hypot(ex, ez));
        }
      }
      out[k * 4] = w;
      out[k * 4 + 1] = top + (nzv - 0.5) * 50;
      out[k * 4 + 3] = LY[k];
    }
  }
  use('mist');
  return out;
}

//
function lobes(d, nest) {
  if (!(nest > 0)) return null;
  const N = 96,
    NN = N * N * N;
  let s = 977;
  const R = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const H = new Float32Array(NN),
    G = new Float32Array(NN * 3),
    W = new Int32Array(3 * N);
  for (let i = 0; i < 3 * N; i++) W[i] = i % N;
  const DX = new Float64Array(N + 8),
    DQ = new Float64Array(N + 8),
    IX = new Int32Array(N + 8);
  const lay = (C, rad, spread, amp, k, first, skip) => {
    const cell = N / C,
      L = [];
    for (let cz = 0; cz < C; cz++)
      for (let cy = 0; cy < C; cy++)
        for (let cx = 0; cx < C; cx++) {
          const px = (cx + 0.1 + 0.8 * R()) * cell,
            py = (cy + 0.1 + 0.8 * R()) * cell,
            pz = (cz + 0.1 + 0.8 * R()) * cell;
          const u = R(),
            r = cell * rad * (1 + spread * (2 * u - 1));
          if (R() < skip) continue;
          const i0 = (W[Math.floor(pz) + N] * N + W[Math.floor(py) + N]) * N + W[Math.floor(px) + N];
          L.push(px, py, pz, r, first ? 0.15 * u : H[i0] - 0.45 * amp, amp * (0.75 + 0.5 * u));
        }
    for (let m = 0; m < L.length; m += 6) {
      const px = L[m],
        py = L[m + 1],
        pz = L[m + 2],
        r = L[m + 3],
        b0 = L[m + 4],
        A = L[m + 5],
        ir = 1 / (r * r);
      const x0 = Math.floor(px - r),
        y0 = Math.floor(py - r),
        z0 = Math.floor(pz - r),
        nx = Math.floor(px + r) - x0 + 1;
      for (let j = 0; j < nx; j++) {
        const dx = x0 + j + 0.5 - px;
        DQ[j] = dx * dx;
        DX[j] = dx / r;
        IX[j] = W[x0 + j + N];
      }
      for (let z = z0; z <= pz + r; z++) {
        const dz = z + 0.5 - pz,
          zz = dz * dz,
          iz = W[z + N] * N;
        if (zz * ir >= 1.000001) continue;
        const gz = dz / r;
        for (let y = y0; y <= py + r; y++) {
          const dy = y + 0.5 - py,
            yy = dy * dy,
            yz = yy + zz;
          if (yz * ir >= 1.000001) continue;
          const iy = (iz + W[y + N]) * N,
            gy = dy / r,
            hw = Math.sqrt(Math.max(0, r * r - yz)) + 0.01;
          let j0 = Math.floor(px - hw - 0.5) - x0,
            j1 = Math.ceil(px + hw - 0.5) - x0;
          if (j0 < 0) j0 = 0;
          if (j1 >= nx) j1 = nx - 1;
          for (let j = j0; j <= j1; j++) {
            const q = (DQ[j] + yy + zz) * ir;
            if (q >= 1) continue;
            const i = iy + IX[j],
              h = b0 + A * Math.sqrt(1 - q);
            if (h > H[i]) {
              H[i] = h;
              const g = i * 3;
              G[g] += k * (DX[j] - G[g]);
              G[g + 1] += k * (gy - G[g + 1]);
              G[g + 2] += k * (gz - G[g + 2]);
            }
          }
        }
      }
    }
  };
  lay(4, 1.0, 0.45, 0.8, 1, true, 0);
  lay(8, 0.9, 0.4, 0.4, 0.75, false, 0.05);
  lay(16, 0.95, 0.35, 0.2, 0.6, false, 0.1);
  const Q = [
    [0, 0.3],
    [0.05, 0.482],
    [0.1, 0.533],
    [0.25, 0.616],
    [0.5, 0.694],
    [0.75, 0.765],
    [0.9, 0.824],
    [0.95, 0.855],
    [0.99, 0.906],
    [1, 1],
  ];
  const S = Float32Array.from({ length: 4096 }, (_, i) => H[(i * 7919 * 31) % H.length]).sort();
  const LA = Float64Array.from(Q, ([p]) => S[Math.min(4095, Math.floor(p * 4095))]),
    LV = Float64Array.from(Q, (q) => q[1]),
    LW = LA.map((b, j) => (j ? Math.max(b - LA[j - 1], 1e-6) : 1));
  const lo = LA[0];
  const inv = (h) => {
    let j = 1;
    while (j < 9 && h > LA[j]) j++;
    let t = (h - LA[j - 1]) / LW[j];
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.round(Math.fround(LV[j - 1] + (LV[j] - LV[j - 1]) * t) * 255);
  };
  let gm = 0;
  for (let g = 0; g < G.length; g += 3) {
    const x = G[g],
      y = G[g + 1],
      z = G[g + 2];
    gm += Math.sqrt(x * x + y * y + z * z);
  }
  gm /= NN;
  const ks = 0.45 / gm,
    out = new Int32Array(NN);
  //
  const NT = 8192,
    ts = (NT - 1) / Math.max(LA[9] - lo, 1e-6),
    TB = new Int16Array(NT + 2);
  for (let b = 0; b <= NT + 1; b++) {
    const p = inv(lo + b / ts - 1e-6),
      q = inv(lo + (b + 1) / ts + 1e-6);
    TB[b] = p === q ? p : -1;
  }
  const kk = ks * 127.5;
  for (let i = 0, g = 0; i < NN; i++, g += 3) {
    const h = H[i];
    let b = ((h - lo) * ts) | 0;
    if (b < 0) b = 0;
    else if (b > NT) b = NT;
    let v = TB[b];
    if (v < 0) v = inv(h);
    let x = (G[g] * kk + 128) | 0,
      y = (G[g + 1] * kk + 128) | 0,
      z = (G[g + 2] * kk + 128) | 0;
    if ((x | y | z) & ~255) {
      x = x < 0 ? 0 : x > 255 ? 255 : x;
      y = y < 0 ? 0 : y > 255 ? 255 : y;
      z = z < 0 ? 0 : z > 255 ? 255 : z;
    }
    out[i] = v | (x << 8) | (y << 16) | (z << 24);
  }
  const mips = 4,
    tex = d.createTexture({
      size: [N, N, N],
      dimension: '3d',
      format: 'rgba8unorm',
      mipLevelCount: mips,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
  let cur = out,
    n = N;
  const M = 0x00ff00ff;
  for (let m = 0; m < mips; m++) {
    d.queue.writeTexture(
      { texture: tex, mipLevel: m },
      new Uint8Array(cur.buffer),
      { bytesPerRow: n * 4, rowsPerImage: n },
      [n, n, n],
    );
    if (m === mips - 1) break;
    const h = n >> 1,
      nx = new Int32Array(h * h * h),
      I = cur,
      r = n,
      s2 = n * n;
    for (let z = 0, o = 0; z < h; z++)
      for (let y = 0; y < h; y++)
        for (let x = 0, k = (2 * z * n + 2 * y) * n; x < h; x++, k += 2) {
          const a = I[k],
            b = I[k + 1],
            c = I[k + r],
            e0 = I[k + r + 1],
            e = I[k + s2],
            f = I[k + s2 + 1],
            g = I[k + s2 + r],
            q = I[k + s2 + r + 1];
          const l = ((a & M) + (b & M) + (c & M) + (e0 & M) + (e & M) + (f & M) + (g & M) + (q & M)) >>> 3;
          const hi =
            (((a >>> 8) & M) +
              ((b >>> 8) & M) +
              ((c >>> 8) & M) +
              ((e0 >>> 8) & M) +
              ((e >>> 8) & M) +
              ((f >>> 8) & M) +
              ((g >>> 8) & M) +
              ((q >>> 8) & M)) <<
            5;
          nx[o++] = (l & M) | (hi & 0xff00ff00);
        }
    cur = nx;
    n = h;
  }
  use('lobes');
  return tex;
}

//
function noiseTile(rand, seed, N = 512, base = 4, oct = 6, gain = 0.5, sy = 1) {
  if (N & (N - 1) || base & (base - 1) || !base || sy & (sy - 1)) return null;
  const R = rand(seed),
    out = new Float32Array(N * N);
  let amp = 1;
  for (let o = 0; o < oct; o++) {
    const P = base << o;
    if (P > N / 2) break;
    const gx = new Float32Array(P * P),
      gy = new Float32Array(P * P);
    for (let k = 0; k < P * P; k++) {
      const a = R() * 6.2831853;
      gx[k] = Math.cos(a);
      gy[k] = Math.sin(a);
    }
    const c = N / P,
      sc = P / N,
      my = Math.max(1, P / sy) - 1;
    const U = new Float64Array(c),
      A = new Float64Array(P + 1),
      B = new Float64Array(P + 1);
    for (let s = 0; s < c; s++) {
      const t = s / c;
      U[s] = t * t * t * (t * (t * 6 - 15) + 10);
    }
    for (let j = 0, q = 0; j < N; j++) {
      const y = (j * sc) / sy,
        yi = y | 0,
        fy = y - yi,
        v = fy * fy * fy * (fy * (fy * 6 - 15) + 10),
        r0 = yi * P,
        r1 = ((yi + 1) & my) * P;
      for (let x = 0; x < P; x++) {
        const a0 = gy[r0 + x] * fy,
          b0 = gx[r0 + x];
        A[x] = (a0 + (gy[r1 + x] * (fy - 1) - a0) * v) * amp;
        B[x] = (b0 + (gx[r1 + x] - b0) * v) * amp;
      }
      A[P] = A[0];
      B[P] = B[0];
      for (let x = 0; x < P; x++) {
        const a0 = A[x],
          b0 = B[x],
          b1 = B[x + 1],
          a1 = A[x + 1] - b1;
        for (let s = 0; s < c; s++, q++) {
          const fx = s * sc,
            l = a0 + b0 * fx;
          out[q] += l + (a1 + b1 * fx - l) * U[s];
        }
      }
    }
    amp *= gain;
  }
  let s = 0,
    s2 = 0;
  for (let k = 0; k < out.length; k++) {
    s += out[k];
    s2 += out[k] * out[k];
  }
  const mu = s / out.length,
    sd = Math.sqrt(s2 / out.length - mu * mu) || 1;
  for (let k = 0; k < out.length; k++) out[k] = (out[k] - mu) / sd;
  use('noise');
  return { N, a: out };
}

//
//
function faces(N, P, Q, px, py, ph, pa, pb, pt, pf, n3, mode, n1, H, T, F) {
  const sx = N / P,
    sy = N / Q,
    NN = N * N,
    iasp = sx / sy,
    isx = 1 / sx,
    isy = 1 / sy;
  let amp = 0;
  for (let k = 0; k < NN; k++) {
    const v = Math.abs(n3[k]);
    if (v > amp) amp = v;
  }
  amp = amp * 0.5 + 0.01;
  if (!(amp < Math.min(sx, sy))) return false;
  const cells = new Array((P + 2) * (Q + 2));
  const cell = (ci, cj) => {
    const X = [],
      Y = [],
      U = [],
      V = [],
      I = [];
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const u = ci + a,
          v = cj + b,
          uu = ((u % P) + P) % P,
          vv = ((v % Q) + Q) % Q,
          c = vv * P + uu;
        const x = px[c] + (u - uu) * sx,
          y = py[c] + (v - vv) * sy;
        X.push(x);
        Y.push(y);
        U.push(x - 0.2 * y);
        V.push((y + 0.3 * x) * iasp);
        I.push(c);
      }
    //
    const mx = (ci + 0.5) * sx,
      my = (cj + 0.5) * sy,
      mu = mx - 0.2 * my,
      mv = (my + 0.3 * mx) * iasp;
    const hx = sx / 2 + amp,
      hy = sy / 2 + amp;
    let R = 0;
    for (const dx of [-hx, hx])
      for (const dy of [-hy, hy]) R = Math.max(R, Math.hypot(dx - 0.2 * dy, (dy + 0.3 * dx) * iasp));
    R = R * 1.001 + 0.01;
    const D = U.map((u, m) => Math.hypot(u - mu, V[m] - mv)),
      lim = Math.min(...D) + 2 * R;
    const keep = [];
    for (let m = 0; m < 9; m++) if (D[m] <= lim) keep.push(m);
    const n = keep.length,
      A = new Float64Array(n * 8);
    keep.forEach((m, i) => {
      const c = I[m];
      A.set([U[m], V[m], X[m], Y[m], ph[c], pa[c], pb[c], pt[c]], i * 8);
    });
    return { A, n: n * 8, F: keep.map((m) => pf[I[m]]) };
  };
  const woff = mode === 1 ? 50021 : 0,
    w0 = mode === 1 ? 0.3 : 0.15,
    w1 = mode === 1 ? 0.7 : 0.85,
    wa = mode === 1 ? 0.6 : 0.3,
    wb = mode === 1 ? -0.7 : 0.8;
  let last = -1,
    A = null,
    n = 0,
    Fc = null;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        x = i + n3[k] * 0.5,
        y = j + n3[(k + 99991) & (NN - 1)] * 0.5;
      const ci = Math.floor(x * isx),
        cj = Math.floor(y * isy),
        key = (cj + 1) * (P + 2) + ci + 1;
      if (key !== last) {
        last = key;
        const C = cells[key] || (cells[key] = cell(ci, cj));
        A = C.A;
        n = C.n;
        Fc = C.F;
      }
      const u = x - 0.2 * y,
        v = (y + 0.3 * x) * iasp;
      let best = 1e18,
        bm = 0;
      for (let m = 0; m < n; m += 8) {
        const ex = u - A[m],
          ey = v - A[m + 1],
          d = ex * ex + ey * ey;
        if (d < best) {
          best = d;
          bm = m;
        }
      }
      const z = A[bm + 4] + A[bm + 5] * (x - A[bm + 2]) + A[bm + 6] * (y - A[bm + 3]);
      if (mode) {
        let s = wa + wb * n1[(k + woff) & (NN - 1)];
        s = s < 0 ? 0 : s > 1 ? 1 : s;
        const w = w0 + w1 * s;
        H[k] += z * w;
        T[k] += A[bm + 7] * w;
      } else {
        H[k] += z;
        T[k] += A[bm + 7];
        if (Fc[bm >> 3]) F[k] = 0.8;
      }
    }
  return true;
}

//
function horizons(H, N, steps, HOR, B, D, L) {
  if (steps.length !== 8 || Math.max(...steps) > 32) return false;
  const want = new Set();
  if (L) {
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (let k = 0; k < 4; k++)
      for (const lean of [0.45, 1]) {
        const an = k * 1.5707963 + 0.5,
          dx = Math.cos(an),
          dz = Math.sin(an),
          s = Math.sin(lean);
        const r = Math.atan2(dot(L, [-dx * s, Math.cos(lean), -dz * s]), dot(L, [dz, 0, -dx])) / 0.7853982;
        for (const e of [-0.03, 0, 0.03]) want.add((Math.round(r + e) + 8) % 8);
      }
  } else for (let c = 0; c < 8; c++) want.add(c);
  const M = N - 1,
    Pd = 32,
    W = N + 2 * Pd,
    G = new Float32Array(W * W),
    K = 255 / HOR;
  for (let j = -Pd; j < N + Pd; j++) {
    const r = (j & M) * N,
      o = (j + Pd) * W + Pd;
    G.set(H.subarray(r, r + N), o);
    G.set(H.subarray(r + N - Pd, r + N), o - Pd);
    G.set(H.subarray(r, r + Pd), o + N);
  }
  for (const c of want) {
    const a = Math.cos((c * Math.PI) / 4),
      b = Math.sin((c * Math.PI) / 4),
      out = c < 4 ? B : D;
    const ox = steps.map((s) => Math.round(a * s)),
      oy = steps.map((s) => Math.round(b * s));
    const [o0, o1, o2, o3, o4, o5, o6, o7] = steps.map((s, i) => oy[i] * W + ox[i]);
    const [k0, k1, k2, k3, k4, k5, k6, k7] = steps.map((s, i) => K / Math.max(1, Math.hypot(ox[i], oy[i])));
    for (let j = 0, q = c & 3; j < N; j++) {
      for (let g = (j + Pd) * W + Pd, e = g + N; g < e; g++, q += 4) {
        const h = G[g];
        let m = 0,
          t;
        t = (G[g + o0] - h) * k0;
        if (t > m) m = t;
        t = (G[g + o1] - h) * k1;
        if (t > m) m = t;
        t = (G[g + o2] - h) * k2;
        if (t > m) m = t;
        t = (G[g + o3] - h) * k3;
        if (t > m) m = t;
        t = (G[g + o4] - h) * k4;
        if (t > m) m = t;
        t = (G[g + o5] - h) * k5;
        if (t > m) m = t;
        t = (G[g + o6] - h) * k6;
        if (t > m) m = t;
        t = (G[g + o7] - h) * k7;
        if (t > m) m = t;
        out[q] = m >= 255 ? 255 : (m + 0.5) | 0;
      }
    }
  }
  use('granite');
  return true;
}

//
function graniteWater(H, G, st, S, N) {
  const M = N - 1,
    s = new Float64Array(N);
  for (let q = 2 * N - 1; q >= 0; q--) {
    const r = (q & M) * N,
      u = ((q + 3) & M) * N;
    for (let i = 0; i < N; i++) {
      const k = r + i;
      let a = (H[u + i] - H[k] - 1.5) / 6 + G[k] * 0.5,
        b = st[k] * 0.7 + 0.2;
      a = a < 0 ? 0 : a > 1 ? 1 : a;
      b = b < 0 ? 0 : b > 1 ? 1 : b;
      const v = Math.max(s[i] * 0.99, a * b);
      s[i] = v;
      if (q < N) S[k] = v;
    }
  }
  return true;
}

const NOISE_SRC = 'b5q0of1krd32h';

//

//
const ALPS_SRC = [['rtswab1vy6ejh'], ['juxbx717btn73', '13otljo1x84q4y']];
function alpsLattice(G, api, cs, cx, cy, W, S, ownW, ownD) {
  const want = ALPS_SRC[ownD ? 1 : 0];
  if (hash(String(ownW)) !== want[0] || (ownD && hash(String(ownD)) !== want[1])) return false;
  const { u0, v0, c } = G;
  const dist = (u, v, r, b) => {
    const k = r / 57.29578,
      out = sm(10000, 12000, Math.max(Math.abs(u), Math.abs(v))),
      rIn = 4300 + (3600 - 4300) * sm(5, 25, Math.abs(b + 12));
    return Math.min((b + 38) * k + out * 5000, (62 - b) * k, (r - rIn) * 1.2);
  };
  const weight = (u, v, r, b, cor) => {
    const k = r / 57.29578,
      rIn = 2850 + (2050 - 2850) * cor,
      outside = sm(10000, 11500, Math.max(Math.abs(u), Math.abs(v)));
    const dB = (52 - b) * k,
      d = Math.min((b + 40) * k + outside * 6000, dB, (r - rIn) * (1 + 0.6 * cor));
    return sm(30, 600, d) * sm(60, 900, dB);
  };
  //
  for (let q = 0; q < 64; q++) {
    const u = u0 + ((((q * 37) % 64) + 0.5) / 64) * cx * cs * c,
      v = v0 + ((q + 0.5) / 64) * cy * cs * c,
      r = Math.hypot(u, v),
      b = (Math.atan2(u, v) * 180) / Math.PI;
    if (
      ownD
        ? dist(u, v, r, b) !== ownD(u, v) || sm(30, 600, dist(u, v, r, b)) !== ownW(u, v)
        : weight(u, v, r, b, sm(-16, -9, b) * (1 - sm(9, 15, b))) !== ownW(u, v)
    )
      return false;
  }
  for (let j = 0; j < cy; j++) {
    const v = v0 + j * cs * c;
    for (let i = 0; i < cx; i++) {
      const u = u0 + i * cs * c,
        r = Math.hypot(u, v),
        b = (Math.atan2(u, v) * 180) / Math.PI,
        q = j * cx + i;
      if (ownD) {
        const d = dist(u, v, r, b),
          cl = r < 7000 ? api.claim(u, -v) : 0;
        W[q] = sm(30, 600, d) * (1 - cl);
        S[q] = sm(100, 1600, d) * (1 - cl);
      } else {
        const cor = sm(-16, -9, b) * (1 - sm(9, 15, b)),
          cl = r < 7000 ? api.claim(-v, -u) : 0;
        W[q] = weight(u, v, r, b, cor) * (1 - cl);
        S[q] = sm(100, 1600, Math.min(r - (2850 - 800 * cor), ((52 - b) * r) / 57.3)) * (1 - cl);
      }
    }
  }
  return true;
}

function alpsSeat(G, api, cs, cx, W, S, order, own, mk, wear, horn) {
  const { nx, ny, u0, v0, c, h, M, full } = G,
    mx = nx / 2,
    my = ny / 2,
    N = nx * ny;
  if ((nx | ny) & 1 || nx < 4 || ny < 4 || !(h instanceof Float32Array) || h.length !== N || mk.byteOffset & 3)
    return false;
  const all = [...order, M.wear];
  for (let m = 0; m < 7; m++)
    if (!(all[m] instanceof Uint8Array) || all[m].length < (full & (1 << m) ? N : N / 4)) return false;
  const axis = (n, m) => {
    const A = new Int32Array(n),
      F = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const f = Math.min(m - 1.001, Math.max(0, (i - 0.5) / 2)),
        a = f | 0;
      A[i] = a;
      F[i] = f - a;
    }
    return [A, F];
  };
  const [IA, IF] = axis(nx, mx),
    [JA, JF] = axis(ny, my);
  const CA = new Int32Array(nx),
    CF = new Float64Array(nx);
  for (let i = 0; i < nx; i++) {
    const x = i / cs,
      a = x | 0;
    CA[i] = a;
    CF[i] = x - a;
  }
  const WR = new Float64Array(nx),
    O32 = new Int32Array(mk.buffer, mk.byteOffset, N * 2);
  //
  const E = [];
  for (let m = 0; m < 9; m++) E.push(new Int32Array(nx));
  const [e0, e1, e2, e3, e4, e5, e6, e7, e8] = E;
  const fast = IF[0] === 0 && IA[0] === 0 && IF[1] === 0.25 && IF[nx - 2] === 0.75 && IA[nx - 2] === mx - 2;
  for (let j = 0; j < ny; j++) {
    const k0 = j * nx,
      v = v0 + j * c,
      av = Math.abs(v);
    if (cs === 1) {
      const r0 = j * cx;
      for (let i = 0; i < nx; i++) {
        const w = W[r0 + i],
          s = S[r0 + i];
        WR[i] = w;
        e7[i] = w <= 0 ? 0 : w >= 1 ? 255 : (w * 255 + 0.5) | 0;
        e8[i] = s <= 0 ? 0 : s >= 1 ? 255 : (s * 255 + 0.5) | 0;
      }
    } else {
      const y = j / cs,
        b = y | 0,
        t = y - b,
        r0 = b * cx;
      for (let i = 0; i < nx; i++) {
        const q = r0 + CA[i],
          s = CF[i];
        const w = (W[q] * (1 - s) + W[q + 1] * s) * (1 - t) + (W[q + cx] * (1 - s) + W[q + cx + 1] * s) * t;
        const z = (S[q] * (1 - s) + S[q + 1] * s) * (1 - t) + (S[q + cx] * (1 - s) + S[q + cx + 1] * s) * t;
        WR[i] = w;
        e7[i] = w <= 0 ? 0 : w >= 1 ? 255 : (w * 255 + 0.5) | 0;
        e8[i] = z <= 0 ? 0 : z >= 1 ? 255 : (z * 255 + 0.5) | 0;
      }
    }
    for (let i = 0; i < nx; i++) {
      const w = WR[i];
      own[k0 + i] = e7[i];
      if (w < 1) {
        const u = u0 + i * c,
          k = k0 + i;
        if (horn) {
          if (Math.max(Math.abs(u), av) < 10200 || (u > 0 && Math.atan2(u, v) > 0.6)) {
            const g = api.groundAt(-v, -u);
            h[k] = g + (h[k] - g) * w - (w <= 0 ? 8 : 0);
          }
        } else if (Math.max(Math.abs(u), av) < 10200) {
          const g = api.groundAt(u, -v);
          h[k] = g + (h[k] - g) * w - (w <= 0 ? 8 : 0);
        }
      }
    }
    const ft = JF[j],
      q0 = JA[j] * mx,
      q1 = q0 + mx,
      quick = fast && (ft === 0.25 || ft === 0.75 || ft === 0),
      w1 = ft * 4,
      w0 = 4 - w1;
    for (let m = 0; m < 7; m++) {
      const A = all[m],
        R = E[m];
      if (full & (1 << m)) {
        for (let i = 0; i < nx; i++) R[i] = A[k0 + i];
        continue;
      }
      let i = 0;
      if (quick) {
        //
        let p = A[q0] * w0 + A[q1] * w1;
        R[0] = p >> 2;
        for (let a = 1, o = 1; a < mx; a++, o += 2) {
          const n = A[q0 + a] * w0 + A[q1 + a] * w1;
          R[o] = (p * 3 + n) >> 4;
          R[o + 1] = (p + n * 3) >> 4;
          p = n;
        }
        i = nx - 1;
      }
      for (; i < nx; i++) {
        const a = q0 + IA[i],
          s = IF[i];
        R[i] = ((A[a] * (1 - s) + A[a + 1] * s) * (1 - ft) + (A[a + mx] * (1 - s) + A[a + mx + 1] * s) * ft) | 0;
      }
    }
    for (let i = 0, o = k0 * 2; i < nx; i++, o += 2) {
      O32[o] = e0[i] | (e1[i] << 8) | (e2[i] << 16) | (e3[i] << 24);
      O32[o + 1] = e4[i] | (e5[i] << 8) | (e7[i] << 16) | (e8[i] << 24);
      wear[k0 + i] = e6[i];
    }
  }
  use('alps');
  return true;
}

//
//
function campSeen(S, p, T, deck) {
  if (!(T.length > 50)) return null;
  const n = T.length,
    X = new Float64Array(n),
    Z = new Float64Array(n),
    Y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = T[i];
    if (!t) {
      X[i] = NaN;
      continue;
    }
    X[i] = t.x;
    Z[i] = t.z;
    Y[i] = t.y == null ? NaN : t.y + (t.height || 20);
  }
  const wooded = (c) => {
    const ox = c.o[0],
      oy = c.o[1],
      oz = c.o[2],
      vx = p[0] - ox,
      vy = p[1] - oy,
      vz = p[2] - oz,
      L2 = vx * vx + vz * vz,
      L = Math.sqrt(L2);
    const x0 = Math.min(ox, p[0]) - 7,
      x1 = Math.max(ox, p[0]) + 7,
      z0 = Math.min(oz, p[2]) - 7,
      z1 = Math.max(oz, p[2]) + 7;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const x = X[i];
      if (!(x >= x0 && x <= x1)) continue;
      const z = Z[i];
      if (!(z >= z0 && z <= z1)) continue;
      const dx = x - ox,
        dz = z - oz,
        u = (dx * vx + dz * vz) / L2;
      if (u > 0 && u < 0.97 && Math.abs(dx * vz - dz * vx) / L < 6) {
        let y = Y[i];
        if (y !== y) {
          const t = T[i];
          y = (t.y ?? S.H(t.x, t.z)) + (t.height || 20);
        }
        if (y > oy + vy * u && ++k > 3) return true;
      }
    }
    return false;
  };
  const sees = (c) => {
    if (!S.inFrame(c, p, 0.08)) return false;
    const q = c.proj(p);
    for (const k of deck) {
      const e = c.proj(k);
      if (
        e[2] > 5 &&
        e[2] < q[2] &&
        Math.abs(e[0] - q[0]) < 0.03 &&
        q[1] > e[1] - 12 / e[2] / c.ty &&
        q[1] < e[1] + 0.3
      )
        return false;
    }
    return S.sees(c.o, [p[0], p[1] + 4, p[2]]) && !wooded(c);
  };
  use('camp');
  return S.shots.filter((sh) => {
    const at = (u) => sees(S.cam(sh.t0 + (sh.t1 - sh.t0) * u));
    const a = at(0.1),
      b = at(0.5);
    return a === b ? a : at(0.9);
  });
}

//
function campGround(S, site, foot, ways, trackX, ry, G, x0, z0, GN, GCELL, sx, sz, rise) {
  const W = ways.map(([a, b, hw]) => {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      r = hw + 4.01;
    return [
      a[0],
      a[1],
      dx,
      dz,
      dx * dx + dz * dz || 1,
      hw,
      Math.min(a[0], b[0]) - r,
      Math.max(a[0], b[0]) + r,
      Math.min(a[1], b[1]) - r,
      Math.max(a[1], b[1]) + r,
    ];
  });
  for (let j = 0; j < GN; j++) {
    const z = z0 + (j + 0.5) * GCELL,
      tx = trackX(z),
      lane = 1 - sm(80, 150, Math.abs(z - site.z)),
      river = ry(z);
    const F = foot.filter((f) => Math.abs(z - f[1]) <= 80.01),
      R = W.filter((w) => z >= w[8] && z <= w[9]);
    for (let i = 0; i < GN; i++) {
      const x = x0 + (i + 0.5) * GCELL,
        k = (j * GN + i) * 4;
      let w = 0,
        sh = 0;
      for (let m = 0; m < F.length; m++) {
        const f = F[m],
          dx = x - f[0];
        if (dx > 80.01 || dx < -80.01) continue;
        const dz = z - f[1],
          d = Math.hypot(dx, dz);
        if (d > 80) continue;
        w = Math.max(w, 1 - sm(f[2] * 0.6, f[2] + 8, d));
        const al = dx * sx + dz * sz;
        if (al > -f[2]) {
          const ac = Math.abs(dx * sz - dz * sx),
            len = Math.min(f[3] / rise, 40);
          sh = Math.max(sh, (1 - sm(f[2] * 0.5, f[2] * 0.9, ac)) * (1 - sm(len * 0.6, len, al)));
        }
      }
      for (let m = 0; m < R.length; m++) {
        const e = R[m];
        if (x < e[6] || x > e[7]) continue;
        let u = ((x - e[0]) * e[2] + (z - e[1]) * e[3]) / e[4];
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        w = Math.max(w, 0.9 * (1 - sm(e[5] * 0.5, e[5] + 4, Math.hypot(x - e[0] - e[2] * u, z - e[1] - e[3] * u))));
      }
      w = Math.max(w, (1 - sm(3, 8, Math.abs(x - tx))) * lane);
      const h = S.H(x, z),
        dry = sm(1.2, 2.5, h - river);
      G[k] = w * dry;
      G[k + 1] = sh * dry;
      G[k + 2] = h;
    }
  }
  use('camp');
  return true;
}

//
let sunNow = null;
const API = {
  lobes: (d, nest) => (near('lobes') ? lobes(d, nest) : null),
  noise: (orig, rand) =>
    near('granite') && hash(String(orig)) === NOISE_SRC ? (...a) => noiseTile(rand, ...a) || orig(...a) : orig,
  faces: (...a) => near('granite') && faces(...a),
  water: (...a) => near('granite') && graniteWater(...a),
  horizons: (...a) => near('granite') && horizons(...a, sunNow),
  //
  sunlit(ctx, make) {
    const L = ctx.layout?.SUN_DIR;
    sunNow = L && L.length >= 3 && Number.isFinite(L[0] + L[1] + L[2]) ? L : null;
    try {
      return make();
    } finally {
      sunNow = null;
    }
  },
  alpsLattice: (...a) => on('alps') && alpsLattice(...a),
  alpsSeat: (...a) => on('alps') && alpsSeat(...a),
  campSeen: (...a) => (on('camp') ? campSeen(...a) : null),
  campGround: (...a) => on('camp') && campGround(...a),
  history: (ctx, tr, H) =>
    on('history') && history(tr, H, exact ? 1 : 8, ctx.physics?.duration ?? ctx.layout?.DURATION),
  carry: (...a) => (near('carry') ? carrier(...a) : null),
  flip: (d, raw, AN, NL, mips) => (on('flip') ? flip(d, raw, AN, NL, mips) : null),
  //
  async air(M) {
    if (!near('air') || !M?.buildMap || !M.MAP) return M;
    try {
      const mod = (f) => import(ROOT + f);
      const [ok, V, sun, D] = await Promise.all([
        depOk('air'),
        mod('world/geo/vast.js'),
        mod('world/sun.js'),
        mod('core/x/air/depth.js'),
      ]);
      const { nx, nz, sx, sz } = M.MAP;
      if (
        !ok ||
        !V.valleyX ||
        !V.valleyHalf ||
        !V.valleyY ||
        !sun.SUN_DIR ||
        !D.findBodies ||
        !(nx > 2 && nz > 2 && sx > 0 && sz > 0)
      )
        return M;
      return {
        MAP: M.MAP,
        buildMap: (H) => airMap(H, M.MAP, V, sun.SUN_DIR, D.findBodies),
        mist: (G, map, cam, noise, o = {}) => airMist(G, map, cam, o, V),
      };
    } catch {
      return M;
    }
  },
};

//
const fits = (s, a, n, h) => {
  const i = s.indexOf(a);
  return i >= 0 && s.indexOf(a, i + 1) < 0 && hash(s.slice(i, i + n)) === h;
};
const ROOT = new URL('../../', import.meta.url).href;
const files = {},
  deps = {};
for (const [id, f, guards, edits, far] of PLAN) {
  if (far) deps[id] = far;
  (files[f] ||= []).push((s) => {
    for (const [a, n, h] of guards) if (!fits(s, a, n, h)) return null;
    for (const [a, b] of edits) {
      const i = s.indexOf(a);
      if (i < 0 || s.indexOf(a, i + 1) >= 0) return null;
      s = s.slice(0, i) + b + s.slice(i + a.length);
    }
    return s;
  });
}
//
const checked = {};
function depOk(id) {
  return (checked[id] ||= (async () => {
    const texts = {};
    for (const [f, a, n, h] of deps[id] || []) {
      texts[f] ??= await fetch(ROOT + f).then((r) => (r.ok ? r.text() : ''));
      if (!fits(texts[f], a, n, h)) return false;
    }
    return true;
  })().catch(() => false));
}

S = register({
  name: 'tail',
  alias: '__bt',
  files,
  api: API,
  start: (S, q) => {
    exact = q.get('brisk.tail') === 'exact';
    const k = q.get('brisk.tail.skip');
    try {
      skip = k ? new RegExp(k) : null;
    } catch {
      skip = null;
    }
    if (exact) S.stats.exact = 1;
  },
});
export default S;
