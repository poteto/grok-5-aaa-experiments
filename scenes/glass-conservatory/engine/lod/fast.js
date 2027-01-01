const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };
const MIN_COPY = 8000;
const GROUP_MIN = 60000;

function compactTo(g, index) {
  const n = g.position.length / 3,
    map = new Int32Array(n).fill(-1),
    I = new Uint32Array(index.length);
  let m = 0;
  for (let i = 0; i < index.length; i++) {
    const v = index[i];
    if (map[v] < 0) map[v] = m++;
    I[i] = map[v];
  }
  const out = { index: I };
  for (const k in CH) {
    const A = g[k],
      s = CH[k];
    if (!A) continue;
    const B = (out[k] = new Float32Array(m * s));
    for (let v = 0; v < n; v++) {
      const w = map[v];
      if (w >= 0) for (let c = 0; c < s; c++) B[w * s + c] = A[v * s + c];
    }
  }
  return out;
}

function widens(g, mask, fix) {
  let ch = 0;
  for (let k = 0; k < 4; k++) if (mask & (1 << k)) ch++;
  if (ch > 1) return true;
  const T = g.uv;
  if (!T) return false;
  let far = false;
  for (let i = 0; i < T.length; i++)
    if (Math.abs(T[i]) >= 4) {
      far = true;
      break;
    }
  if (!far) return false;
  if (!fix) return true;
  for (let i = 0; i < T.length; i += 2)
    if (!(T[i] >= 0 && T[i] < 63.99 && T[i + 1] >= 0 && T[i + 1] < 3.99)) return true;
  return false;
}
const matKey = (m) =>
  (m.params ? Array.from(m.params).join() : '') + '|' + (m.params2 ? Array.from(m.params2).join() : '');
const sameGroup = (g, P, m, key) => g.P === P && g.key === key && g.m.tex0 === m.tex0 && g.m.tex1 === m.tex1;

function refusal(it) {
  const o = it.obj,
    m = o?.material;
  if (!o || !m || !it.A?.engaged) return 'not engaged';
  if (it.follow || it.at || o.skin || o.dynamic || o.soft || o.dynShadow)
    return 'rigged meshes draw outside the GPU scene';
  if (it.spec?.hold === false || it.spec?.fast === false) return 'kept forward by its options';
  if (it.h || !it.groups) return 'cluster hierarchies draw outside the GPU scene';
  if (it.C || it.nInst !== 1) return 'instances choosing their own level draw outside the GPU scene';
  if (o.dlodVb2) return 'the side shading channel draws outside the GPU scene';
  if (m.vertexWgsl || o.vertexWgsl || m.depthWrite || m.sceneCopy) return 'own vertex code';
  if (!o.pl?.pre || o.pl.transparent) return 'no depth prepass';
  if (!o.pl.translucent) return 'opaque surfaces cost about the same forward';
  if (!it.all) return 'levels not kept';
  return '';
}

function shadowKey(r) {
  const L = r.env.sunDir,
    O = r.objects;
  let sig = O.length;
  for (let i = 0; i < O.length; i++) {
    const o = O[i];
    if (o.castShadow && o.visible && !o.dynamic) sig = (sig * 31 + i + 1) % 2147483647;
  }
  return `${L[0]},${L[1]},${L[2]},${sig}`;
}

export async function holdFast(engine, r, o = {}) {
  const n = r.objects.length;
  let kept = false;
  try {
    kept = !r.shadowDirty && r._shadowKey === shadowKey(r);
  } catch (e) {}
  const F = await hold(engine, r, o);
  if (kept && !r.shadowDirty && r.objects.length > n && r.objects.slice(n).every((x) => !x.castShadow)) {
    r._shadowKey = shadowKey(r);
    F.shadowsKept = true;
  }
  return F;
}

async function hold(engine, r, { maxMB = 120 } = {}) {
  const S = r.lod,
    tune = r.opts?.tune || {},
    t00 = performance.now();
  const F = (r.lodFast = { on: true, bytes: 0, ms: 0, why: '', count: 0, copies: [] });
  const drop = () => {
    for (const it of S?.items || []) it.all = null;
    return F;
  };
  if (!S?.items?.length) return F;
  if (+(tune.dlod_fast ?? 1) === 0 || !S.cfg.hold) {
    F.why = 'off';
    return drop();
  }
  if (r.gs !== undefined) {
    F.why = 'GPU scene already built';
    return drop();
  }
  const cands = [];
  for (const it of S.items) {
    const why = refusal(it);
    if (why) it.A.drawWhy = why;
    else cands.push(it);
  }
  if (!cands.length) return drop();
  try {
    const [{ GpuScene }, { prepFor }, { refresh }, { PERF }, { varyingExtra }] = await Promise.all(
      ['gpuscene', 'prepare', 'refresh', 'config', 'compact-pack'].map((n) => import(`../perf/${n}.js`)),
    );
    if (!PERF.gpuScene || r.opts.prepass === false || !r.fineCull || (r.samples || 1) !== 1 || !(tune.gpu ?? 1)) {
      F.why = 'no GPU scene';
      return drop();
    }
    const groups = [];
    let table = 0,
      wide = false;
    for (const o of r.objects) {
      const P = o.pl?.eng;
      if (!P || !o.engNeed || !GpuScene.accepts(o)) continue;
      const key = matKey(o.material);
      let g = groups.find((x) => sameGroup(x, P, o.material, key));
      if (!g) groups.push((g = { P, key, m: o.material, tris: 0, pl: o.pl }));
      g.tris += (o.indexCount / 3) * o.instCount;
      table += (o.vtail?.length || 0) / 4 + (o.instCount > 1 ? o.instCount * 4 : (o.perf?.n || 200) * 4);
      if (o.engNeed.full) wide = true;
    }
    const established = groups
      .filter((g) => g.tris >= GROUP_MIN)
      .sort((a, b) => b.tris - a.tris)
      .slice(0, 15);
    const room = 0x700000 - table;
    let used = 0;
    const idx = (it, L) => it.all.subarray(L.first, L.first + L.count);
    const jobs = [],
      plan = [];
    for (const it of cands.sort((a, b) => b.A.source - a.A.source)) {
      const o = it.obj,
        m = o.material,
        key = matKey(m);
      const g0 = established.find((g) =>
        o.pl.eng
          ? sameGroup(g, o.pl.eng, m, key)
          : g.key === key &&
            g.m.tex0 === m.tex0 &&
            g.m.tex1 === m.tex1 &&
            (g.m === m || (g.m.name === m.name && r._srcOf(g.m) === r._srcOf(m))),
      );
      if (!g0) {
        it.A.drawWhy = 'its material is not shaded deferred in this scene';
        continue;
      }
      const made = [];
      let cost = 0;
      const size = (lv) => lv.reduce((n, l, i) => n + it.groups[i].L[l].count, 0);
      const want = S.shots
        .filter((s) => s.held && it.seen?.[s.id] && it.groups.every((q) => q.held[s.id] != null))
        .map((s) => {
          const lv = it.groups.map((q) => q.held[s.id]);
          return { id: s.id, lv, n: size(lv) };
        })
        .sort((x, y) => y.n - x.n);
      for (const { id, lv, n } of want) {
        if (n < Math.max(MIN_COPY, PERF.minTris) * 3 || n >= 9e6) continue;
        let c = made.find((c) => c.lv.every((l, i) => l <= lv[i]) && c.n <= n * 1.35);
        if (!c && made.length < 3) {
          const I = new Uint32Array(n);
          let w = 0;
          lv.forEach((l, i) => {
            const x = idx(it, it.groups[i].L[l]);
            I.set(x, w);
            w += x.length;
          });
          const g = compactTo(o.geometry, I);
          if (!wide && widens(g, varyingExtra(g.extra, g.index), !!(tune.hrfol_uv ?? 1))) {
            it.A.drawWhy = 'would widen deferred shading for all foliage';
            cost = -1;
            break;
          }
          const bytes = (g.position.length / 3) * 48 + n * 10;
          cost += bytes;
          made.push(
            (c = {
              key: lv.join(),
              lv,
              n,
              shots: [],
              tris: n / 3,
              bytes,
              d: {
                name: `dlodheld-${F.count}-${made.length}`,
                geometry: g,
                material: m,
                layer: o.layer,
                instances: Float32Array.from(it.inst.subarray(0, 16)),
                lod: false,
                castShadow: false,
                liveShadow: false,
                noGI: true,
                module: 'dlod',
                ...(it.pad > 0.45 ? { boundsPad: it.pad } : {}),
                ...(o.giMode ? { giMode: o.giMode } : {}),
              },
            }),
          );
        }
        if (c) c.shots.push(id);
      }
      if (cost < 0) continue;
      const L = made;
      if (!L.length) {
        it.A.drawWhy = 'unseen or too small to move';
        continue;
      }
      if (F.bytes + cost > maxMB * 1e6 || used + cost / 400 > room) {
        it.A.drawWhy = 'over the memory cap for held copies';
        continue;
      }
      F.bytes += cost;
      used += cost / 400;
      F.count++;
      plan.push([it, L, g0]);
      for (const c of L) jobs.push(c.d);
    }
    try {
      await refresh(jobs, (d) => d, false);
    } catch (e) {}
    F.count = 0;
    for (const [it, L, g0] of plan) {
      const by = {};
      let any = false;
      for (const c of L) {
        let o = null;
        try {
          c.d.perf ||= prepFor(c.d, false);
          o = r.addObject(c.d);
          c.d = null;
          if (!o) continue;
          const bad = !GpuScene.accepts(o)
            ? 'refused by the GPU scene'
            : !o.engNeed || o.pl.eng !== g0.P
              ? 'its material is not shaded deferred'
              : o.engNeed.full && !wide
                ? 'would widen deferred shading for all foliage'
                : '';
          if (bad) {
            it.A.drawWhy = bad;
            const i = r.objects.indexOf(o);
            if (i >= 0) r.objects.splice(i, 1);
            for (const b of [o.vb, o.ib, o.instBuf, o.mbuf, o.cull?.buf]) b?.destroy();
            F.bytes -= c.bytes;
            continue;
          }
          c.o = o;
          c.it = it;
          o.dlodFast = c;
          o.dlodRest = it.obj;
          for (const id of c.shots) {
            by[id] = c;
            it.groups.forEach((q, i) => (q.held[id] = c.lv[i]));
          }
          F.copies.push(c);
          any = true;
        } catch (e) {
          it.A.drawWhy = 'failed: ' + (e?.message || e);
        }
      }
      if (any) {
        it.fast = by;
        F.count++;
        it.A.bytes += L.reduce((a, c) => a + (c.o ? c.bytes : 0), 0);
      }
    }
  } catch (e) {
    F.why = String(e?.message || e);
    console.warn('dlod fast: ' + (e?.stack || e));
  }
  S.stats.bytes += F.bytes;
  F.ms = performance.now() - t00;
  F.ready = (c) => !!(c.o.gs && r.gs?.on && r.gs.eng && r.gs.eng.on !== false && c.o.gdraws?.[0]?.eng);
  F.describe = (it) => {
    if (!it.fast) return;
    const L = [...new Set(Object.values(it.fast))],
      ok = L.filter(F.ready);
    if (ok.length) {
      it.A.draw = 'gpu scene, deferred';
      it.A.drawWhy = ok.length < L.length ? 'some shots stay forward' : '';
    } else it.A.drawWhy = 'the GPU scene did not defer it';
  };
  if (F.count)
    engine.loadLog?.push(
      `dlod fast: ${F.count}/${S.items.length} assets held in the GPU scene, ${(F.bytes / 1e6).toFixed(0)} MB, ${Math.round(F.ms)} ms`,
    );
  return drop();
}
