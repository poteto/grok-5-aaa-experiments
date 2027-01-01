import { describe, usage, rewrite, need, skinOf } from './wgsl.js';
import { readGraph, bakeSkin } from './graph.js';
import { schedule } from './poly.js';

const even = (k) => Math.max(0, Math.round((+k || 0) / 2) * 2);

const STEPS = { relax: [4, 20], spread: [6, 20], blur: [4, 6] };
export const LEVELS = [0.5, 0.75, 1, 1.5, 2, 4];
const kindOf = (n) => n.replace(/[_.]?A$/, '');

export function defaultSeq(G) {
  const ng = Math.ceil(G.m / 64),
    nw = Math.ceil(G.map.length / 2 / 64),
    O = G.O || {};
  const pair = (k) => Array.from({ length: even(O[k]) }, (_, i) => [k + (i & 1 ? 'B' : 'A'), ng]);
  return [
    ['init', ng],
    ...pair('relax'),
    ['solve', ng],
    ...pair('spread'),
    ['apply', ng],
    ['measure', ng],
    ...pair('blur'),
    ['write', nw],
  ];
}

export function order(D, seq) {
  const out = [],
    runs = new Map();
  for (const [name] of seq)
    if (!D.smooth.has(name)) {
      runs.set(name, (runs.get(name) || 0) + 1);
      need(runs.get(name) <= 2, 'smoothing in ' + name);
    }
  for (let k = 0; k < seq.length;) {
    const [name, n] = seq[k];
    need(n > 0 && n <= 65535, 'dispatch size');
    const A = D.smooth.get(name);
    if (!A) {
      need(D.stages.includes(name), 'pass ' + name);
      out.push({ stage: name, n });
      k++;
      continue;
    }
    const B = D.smooth.get(seq[k + 1]?.[0]);
    need(B && B.fn === A.fn && B.rows.join() === A.tmp.join() && B.tmp.join() === A.rows.join(), 'unpaired ' + name);
    const other = seq[k + 1][0];
    let c = 0;
    for (; k + 1 < seq.length && seq[k][0] === name && seq[k + 1][0] === other; k += 2) c += 2;
    need(c <= 200, name + ' passes');
    out.push({ kind: kindOf(name), ...A, count: c });
  }
  need(out.length && out[0].stage, 'pass order');
  return out;
}

function detailOf(D, stage, rr) {
  const f = D.P.fns.get(stage);
  if (!f?.base) return -1;
  const t = f.body.replace(/\s+/g, ''),
    o = f.base.v,
    i = f.base.node;
  const m =
    new RegExp(`wk\\[${o}\\+${rr}u?\\]\\.xyz\\+\\w+\\*(\\w+)\\.xyz`).exec(t) ||
    new RegExp(`\\w+\\*(\\w+)\\.xyz\\+wk\\[${o}\\+${rr}u?\\]\\.xyz`).exec(t);
  const r = m && new RegExp(`let${m[1]}=nf\\(${i},(\\d+)u?\\)`).exec(t);
  return r ? 4 * +r[1] : -1;
}

export function build(G, src, opt = {}, seq = defaultSeq(G), D = describe(src)) {
  const t0 = performance.now();
  const F = D.P.fns,
    m = G.m;
  need(D.M === m, 'node count');
  need(!/\bsp[A-Z_]/.test(D.P.code), 'names taken');
  const plan = order(D, seq);
  const STAGES = [...new Set(plan.filter((p) => p.stage).map((p) => p.stage))],
    SM = plan.filter((p) => p.kind);
  need(SM.length, 'no smoothing');
  const U = {},
    N = {};
  for (const p of SM) N[p.kind] = p.count;
  for (const n of STAGES) {
    U[n] = usage(D, n);
    need(!U[n].dyn.length, n + ' rows');
  }
  const live = new Set();
  for (const n of STAGES) for (const r of U[n].R) live.add(r);
  for (const p of SM) for (const r of p.rows) live.add(r);
  for (const p of SM) for (const r of p.tmp) need(!live.has(r), 'scratch row read');
  const slot = new Map();
  for (const r of [...live].sort((a, b) => a - b)) slot.set(r, slot.size * m);
  let nRows = slot.size;
  const alloc = () => nRows++ * m;
  const W = (o, node) => `wk[${o}u + ${node}]`;
  const at = (node, row) => (typeof row === 'number' ? W(slot.get(row), node) : `wk[spRow(${row}) + ${node}]`);
  let K = null,
    rr = -1,
    det = -1;
  const [p0, p1, p2] = plan;
  if (opt.bake !== 0 && p1?.kind === 'relax' && p1.pin && p1.rows.length === 1 && p2?.stage) {
    rr = p1.rows[0];
    K = skinOf(D, p0.stage);
    det = detailOf(D, p2.stage, rr);
    const I = U[p0.stage],
      V = U[p2.stage];
    let ok =
      K &&
      det >= 0 &&
      I.Wr.has(K.lin) &&
      I.Wr.has(rr) &&
      !V.via.has(rr) &&
      !V.Wr.has(rr) &&
      slot.has(K.lin) &&
      plan.filter((p) => p.stage === p0.stage || p.stage === p2.stage).length === 2;
    let fresh = true;
    for (const p of plan.slice(3)) {
      if (!ok || !fresh) break;
      if (p.kind) {
        if (p.rows.includes(rr)) ok = false;
        continue;
      }
      const u = U[p.stage];
      if (u.via.has(rr)) ok = false;
      else if (u.Wr.has(rr)) fresh = false;
      else if (u.R.has(rr)) ok = false;
    }
    if (!ok) K = null;
  }
  const L = { NR: D.NR, start: 4 * D.G.row + D.G.start, count: 4 * D.G.row + D.G.count, pin: D.pin };
  const g = readGraph(G, D.cap, L, K);
  let skin = null;
  if (K && g.NB > 0) {
    const half = Math.ceil(p1.count / 2),
      lam2 = (p1.count * p1.lam) / half;
    skin = lam2 <= 1.0001 ? bakeSkin(g, half, lam2) : bakeSkin(g, p1.count, p1.lam);
    let err = 0,
      mag = 0;
    for (let i = 0; i < m; i++) {
      const k0 = 4 * skin.start[i],
        k1 = 4 * skin.start[i + 1];
      if (k0 === k1) continue;
      for (let d = 0; d < 3; d++) {
        let s = 0;
        for (let k = k0; k < k1; k += 4) s += skin.c[k + d];
        const h = g.F[g.S * i + det + d],
          e = g.X[3 * i + d] - h - s;
        err = Math.max(err, Math.abs(e));
        mag = Math.max(mag, Math.abs(h));
        skin.c[k0 + d] += e;
      }
    }
    if (!(err < 5e-4 + 0.1 * mag) || skin.bone.length >= 1 << 26) skin = null;
  }
  const nI = skin ? skin.bone.length : 0;
  const tab = new Uint32Array(4 * (m + nI)),
    tabF = new Float32Array(tab.buffer);
  const edges = new Uint32Array(g.edges.length + nI);
  edges.set(g.edges);
  for (let i = 0; i < m; i++) {
    tab[4 * i] = g.first[i];
    tab[4 * i + 1] = (g.st[i + 1] - g.st[i]) | (g.pin[i] << 16);
    tabF[4 * i + 2] = g.deg[i] ? 1 / g.deg[i] : 0;
    if (skin) tab[4 * i + 3] = (skin.start[i] << 5) | (skin.start[i + 1] - skin.start[i]);
  }
  if (skin) {
    tabF.set(skin.c, 4 * m);
    edges.set(skin.bone, g.edges.length);
  }
  let code = '',
    p = 0;
  const drop = (r) => !slot.has(r);
  for (const f of [...F.values()].sort((a, b) => a.a - b.a)) {
    code += D.P.code.slice(p, f.a);
    p = f.b;
    if (!D.drop.has(f.name) && !f.gid) code += f.head + rewrite(f, at, drop) + '}';
  }
  code += D.P.code.slice(p);
  let gen = `@group(0) @binding(6) var<storage, read> spD: array<vec4u>;\n@group(0) @binding(7) var<uniform> spU: array<vec4u, 2>;\n`;
  gen +=
    'fn spRow(r: u32) -> u32 { switch r {' +
    [...slot].map(([r, o]) => ` case ${r}u: { return ${o}u; }`).join('') +
    ' default: { return 0u; } } }\n';
  for (const n of STAGES) {
    const f = F.get(n),
      sub = skin && n === p2.stage ? (node, row) => (row === rr ? `spRel(${node})` : at(node, row)) : at;
    gen += `fn sp_${n}(${f.gid}: vec3u) {${rewrite(f, sub, drop)}}\n`;
  }
  const entry = (name, wg, body, n) => {
    gen += `@compute @workgroup_size(${wg}) fn ${name}(@builtin(global_invocation_id) gid: vec3u) {\n${body}\n}\n`;
    return { pipe: name, n };
  };
  const SW = 128,
    CAP = `${D.cap}u`,
    NS = Math.ceil(m / SW);
  const head = `let i = gid.x; if (i >= M) { return; }
  let a = spD[i]; let c = min(a.y & 0xffffu, ${CAP}); let lam = bitcast<f32>(spU[1].x); let f = lam * bitcast<f32>(a.z);
  let hold = c == 0u || (spU[1].y != 0u && (a.y >> 16u) != 0u);
  let x0 = wk[spU[0].x + i];`;
  const step1 = entry(
    'spStep1',
    SW,
    `${head}
  if (hold) { wk[spU[0].y + i] = x0; return; }
  var s0 = vec4f(0.0);
  for (var e = 0u; e < c; e++) { s0 += wk[spU[0].x + ed[a.x + e]]; }
  wk[spU[0].y + i] = x0 * (1.0 - lam) + s0 * f;`,
    NS,
  );
  const step2 = entry(
    'spStep2',
    SW,
    `${head}
  let x1 = wk[spU[0].z + i];
  if (hold) { wk[spU[0].y + i] = x0; wk[spU[0].w + i] = x1; return; }
  var s0 = vec4f(0.0); var s1 = vec4f(0.0);
  for (var e = 0u; e < c; e++) { let j = ed[a.x + e]; s0 += wk[spU[0].x + j]; s1 += wk[spU[0].z + j]; }
  wk[spU[0].y + i] = x0 * (1.0 - lam) + s0 * f; wk[spU[0].w + i] = x1 * (1.0 - lam) + s1 * f;`,
    NS,
  );
  let extra = '';
  if (skin) {
    const R = alloc(),
      lin = W(slot.get(K.lin), 'i'),
      rel = W(slot.get(rr), 'i');
    gen += `fn spSkin(i: u32) {
  if (i >= M) { return; }
  let a = spD[i]; let l = ${lin}; let x = ${rel};
  ${rel} = vec4f(x.xyz - l.xyz, x.w);
  if ((a.y >> 16u) != 0u) { ${W(R, 'i')} = l; return; }
  var s = vec3f(0.0); let b0 = a.w >> 5u; let n = min(a.w & 31u, 16u);
  for (var k = 0u; k < n; k++) {
    let c = bitcast<vec4f>(spD[${m}u + b0 + k]); let b = 4u * ed[${g.edges.length}u + b0 + k];
    s += tail[b].xyz * c.x + tail[b + 1u].xyz * c.y + tail[b + 2u].xyz * c.z + tail[b + 3u].xyz * c.w;
  }
  ${W(R, 'i')} = vec4f(s, 0.0);
}
fn spRel(i: u32) -> vec4f { let x = ${rel}; return vec4f(${W(R, 'i')}.xyz + x.xyz, x.w); }\n`;
    extra = ' spSkin(gid.x);';
  }
  const made = {};
  for (const q of plan)
    if (q.stage) {
      const e = (made[q.stage] ||= entry(
        'sp_' + q.stage + '_',
        F.get(q.stage).wg,
        `sp_${q.stage}(gid);` + (q === p0 ? extra : ''),
        q.n,
      ));
      q.run = { pipe: e.pipe, n: q.n };
    }
  const scratch = [alloc(), alloc()],
    steps = [new Uint32Array(64)],
    memo = new Map();
  const fb = new Float32Array(1),
    ub = new Uint32Array(fb.buffer);
  const smooth = (q, lv) => {
    const [s, of] = STEPS[q.kind] || STEPS.spread,
      n = q.count;
    const whole = q === p1 && p1.kind === 'relax' ? !skin : q.pin;
    const K = whole ? n : Math.min(n, Math.max(2, even(s * Math.sqrt(n / of) * lv)));
    const key = [q.kind, n, q.lam, q.pin, q.rows.join('.'), K].join();
    if (memo.has(key)) return memo.get(key);
    const out = [],
      sch = schedule(n, q.lam, K);
    for (let r = 0; r < q.rows.length; r += 2) {
      const home = q.rows.slice(r, r + 2).map((x) => slot.get(x));
      sch.forEach((lam, t) => {
        const [a, b] = t & 1 ? [scratch, home] : [home, scratch],
          d = new Uint32Array(64);
        fb[0] = lam;
        d.set([a[0], b[0], a[1] ?? 0, b[1] ?? 0, ub[0], q.pin ? 1 : 0]);
        out.push({ ...(home.length > 1 ? step2 : step1), u: steps.push(d) - 1 });
      });
    }
    memo.set(key, out);
    return out;
  };
  const plans = LEVELS.map((lv) => plan.flatMap((q) => (q.stage ? [q.run] : smooth(q, lv))));
  const uni = new Uint32Array(steps.length * 64);
  steps.forEach((s, k) => uni.set(s, 64 * k));
  return {
    code: code + '\n' + gen,
    plans,
    N,
    host: seq.length,
    nodes: g.nodes,
    edges,
    map: g.map,
    tab,
    uni,
    work: nRows * m * 16,
    baked: !!skin,
    ms: performance.now() - t0,
  };
}

export const levelOf = (q) => {
  let b = 0;
  LEVELS.forEach((l, i) => {
    if (Math.abs(Math.log(l / q)) < Math.abs(Math.log(LEVELS[b] / q))) b = i;
  });
  return b;
};

export function gpu(dev, B) {
  const types = [
    'storage',
    'storage',
    'read-only-storage',
    'read-only-storage',
    'storage',
    'read-only-storage',
    'read-only-storage',
  ];
  const lay = dev.createBindGroupLayout({
    entries: [
      ...types.map((type, binding) => ({ binding, visibility: 4, buffer: { type } })),
      { binding: 7, visibility: 4, buffer: { type: 'uniform', hasDynamicOffset: true } },
    ],
  });
  const pl = dev.createPipelineLayout({ bindGroupLayouts: [lay] });
  const mod = dev.createShaderModule({ code: B.code, label: 'spFlesh' });
  const mk = (d, label, usage = 128) => {
    const b = dev.createBuffer({ size: Math.max(16, Math.ceil(d.byteLength / 16) * 16), usage: usage | 8, label });
    dev.queue.writeBuffer(b, 0, d.buffer, d.byteOffset, d.byteLength);
    return b;
  };
  const used = [...new Set(B.plans.flat().map((p) => p.pipe))];
  const bufs = [
      mk(B.nodes, 'spFleshNodes'),
      mk(B.edges, 'spFleshEdges'),
      null,
      mk(B.map, 'spFleshMap'),
      mk(B.tab, 'spFleshTab'),
    ],
    uni = mk(B.uni, 'spFleshUni', 64);
  const S = {
    B,
    P: {},
    mod,
    descs: used.map((k) => ({ label: 'spFlesh.' + k, layout: pl, compute: { module: mod, entryPoint: k } })),
  };
  const off = Array.from({ length: B.uni.length / 64 }, (_, k) => [k * 256]);
  S.attach = (skinB, boneB) => {
    const work = dev.createBuffer({ size: B.work, usage: 128 | 4, label: 'spFleshWork' });
    const bg = dev.createBindGroup({
      layout: lay,
      entries: [
        ...[skinB, boneB, ...bufs].map((buffer, binding) => ({ binding, resource: { buffer: buffer || work } })),
        { binding: 7, resource: { buffer: uni, size: 32 } },
      ],
    });
    const run = (c, level = 2, o = null) => {
      let cur = 0,
        cp = null;
      if (o) o.group(c, bg, off[0]);
      else c.setBindGroup(0, bg, off[0]);
      for (const s of B.plans[level]) {
        if (s.u !== undefined && s.u !== cur) {
          cur = s.u;
          if (o) o.group(c, bg, off[cur]);
          else c.setBindGroup(0, bg, off[cur]);
        }
        if (s.pipe !== cp) {
          cp = s.pipe;
          if (o) o.pipe(c, S.P[cp]);
          else c.setPipeline(S.P[cp]);
        }
        if (o) o.go(c, s.n);
        else c.dispatchWorkgroups(s.n);
      }
    };
    return {
      work,
      run,
      encode(enc, level = 2) {
        const c = enc.beginComputePass();
        run(c, level);
        c.end();
      },
    };
  };
  return S;
}
