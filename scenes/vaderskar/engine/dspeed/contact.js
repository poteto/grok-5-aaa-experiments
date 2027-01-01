const CODE = /* wgsl */ `
struct K { res: vec4f, hres: vec4f, ray: vec4f, right: vec4f, up: vec4f, fwd: vec4f, lim: vec4f, prev: mat4x4f };
@in uniform k: K;
@in texD dep;
@in tex aux;
@in tex hist;
@in tex hist2;
@out tex dst: rgba16float;
@out tex dst2: rgba8unorm;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(vec2f(id.xy) >= k.hres.xy)) { return; }
  let hp = vec2i(id.xy); let div = k.lim.x;
  let px = min(vec2i((vec2f(hp) + 0.5) * div), vec2i(k.res.xy) - 1);
  let d = textureLoad(dep, px, 0);
  let z = 0.1 / max(d, 1e-7);
  let r = vec3f((vec2f(px) + 0.5) * k.ray.xy + k.ray.zw, 1.0);
  let height = (k.right.y * r.x + k.up.y * r.y + k.fwd.y) * z + k.fwd.w;
  if (d <= 0.0 || z * k.up.w > k.lim.y || height < k.lim.z) { textureStore(dst, hp, vec4f(0.0)); return; }
  let a = textureLoad(aux, px, 0).z;
  let cls = select(0u, min(u32(max(a, 0.0) * 0.25 + 0.01), 7u), a > 3.5);
  let pc = k.prev * vec4f(r * z, 1.0);
  let uv = pc.xy / max(pc.w, 1e-4) * vec2f(0.5, -0.5) + 0.5;
  let lim = vec2i(k.hres.xy) - 1;
  let hq = clamp(uv * k.res.xy / div - 0.5, vec2f(0.0), vec2f(lim));
  let b = vec2i(floor(hq)); let f = hq - floor(hq);
  let itol = 1.0 / (pc.w * 0.03 + 0.04);
  var leaf = cls == 3u || cls == 5u;
  var q: array<vec4f, 4>; var at: array<vec2i, 4>;
  var best = 0; var be = 1e9;
  for (var i = 0; i < 4; i++) {
    at[i] = clamp(b + vec2i(i & 1, i >> 1u), vec2i(0), lim);
    q[i] = textureLoad(hist, at[i], 0);
    let e = abs(q[i].w - pc.w);
    if (q[i].w > 0.0 && e < be) { be = e; best = i; }
  }
  if (cls == 0u) { leaf = q[best].z < 0.0; }
  var s = vec3f(0.0); var ws = 0.0; var top = 0.0; var pick = best;
  for (var i = 0; i < 4; i++) {
    let bw = mix(1.0 - f, f, vec2f(f32(i & 1), f32(i >> 1u)));
    let w = (bw.x * bw.y + 0.01) * select(0.0, saturate(1.0 - abs(q[i].w - pc.w) * itol), q[i].w > 0.0 && (q[i].z < 0.0) == leaf);
    s += q[i].xyz * w; ws += w;
    if (w > top) { top = w; pick = i; }
  }
  var src = at[pick];
  if (ws > 0.02) { s /= ws; }
  else {
    var e0 = 1e9; s = select(vec3f(0.0), vec3f(0.0, 0.0, -0.01), leaf);
    let c = vec2i(round(hq));
    for (var i = 0; i < 8; i++) {
      let o = vec2i(((i & 3) - 1) * select(2, 4, i > 3), select(-1, 1, (i & 1) == 1) * select(1, 3, i > 3));
      let p = clamp(c + o, vec2i(0), lim); let v = textureLoad(hist, p, 0);
      let e = abs(v.w - pc.w);
      if (v.w > 0.0 && (v.z < 0.0) == leaf && e < e0) { e0 = e; s = v.xyz; src = p; }
    }
  }
  if (leaf) { s.z = min(s.z, -0.01); } else { s.z = max(s.z, 0.0); }
  textureStore(dst, hp, vec4f(s, min(z, 60000.0)));
  textureStore(dst2, hp, textureLoad(hist2, src, 0));
}`;

export function install(E, r) {
  const cfg = { every: 2, young: 12, px: 6, ...r.cfg };
  const { g, device } = E;
  const pending = g.compute('dspeed.contact', CODE);
  pending.catch(() => {});
  let on = true,
    pipe = null,
    since = 0,
    kept = 0,
    traced = 0,
    mine = null;
  const K = new Float32Array(44),
    ubo = g.ubo(K.byteLength);
  const free = () => {
    if (mine) {
      mine.o.destroy();
      mine.o2.destroy();
      mine = null;
    }
  };
  const bindFor = (S, apply) => {
    if (mine?.S === S) return mine;
    free();
    const o = g.tex(S.w, S.h, 'rgba16float', { label: 'dspeed.contact' }),
      o2 = g.tex(S.w, S.h, 'rgba8unorm', { label: 'dspeed.contact2' });
    mine = {
      S,
      o,
      o2,
      c: [0, 1].map((i) =>
        pipe.bind({ k: ubo, dep: S.T.depth, aux: S.T.aux, hist: S.H[i], hist2: S.a2, dst: o, dst2: o2 }),
      ),
      p: apply.bind({ cs_u: mine_u, cs_in: o, cs_in2: o2, cs_depth: S.T.depth, cs_aux: S.T.aux }),
    };
    return mine;
  };
  let mine_u = null;
  const step = (f, F, S, U, cubo, apply, age, last) => {
    if (!on || r.P.indoors() || U[47] < 0.5 || U[29] > 0 || U[30] > 0 || U[65] > 0.5 || age < cfg.young) {
      since = 0;
      return false;
    }
    const cam = F.cam,
      dist = Math.max(3, F.focus || 20);
    const moved = Math.hypot(
      cam.position[0] - last.pos[0],
      cam.position[1] - last.pos[1],
      cam.position[2] - last.pos[2],
    );
    const turn = Math.acos(Math.min(1, cam.fwd[0] * last.f[0] + cam.fwd[1] * last.f[1] + cam.fwd[2] * last.f[2]));
    const shift = ((moved / dist + turn) / (2 * cam.tanY)) * 1080;
    if (since >= cfg.every - 1 || shift > cfg.px) {
      if (since > 0) U[64] = U[64] ** (since + 1);
      since = 0;
      traced++;
      return false;
    }
    since++;
    kept++;
    mine_u = cubo;
    const M = bindFor(S, apply);
    K.set(U.subarray(0, 24), 0);
    K[24] = U[46];
    K[25] = U[43];
    K[26] = U[31];
    K[27] = 0;
    K.set(U.subarray(48, 64), 28);
    device.queue.writeBuffer(ubo, 0, K);
    device.queue.writeBuffer(cubo, 0, U);
    const cp = f.encoder.beginComputePass({ label: 'dspeed.contact' });
    g.disp(cp, pipe, M.c[S.i], S.w, S.h);
    cp.end();
    const rp = f.encoder.beginRenderPass(S.pass);
    rp.setPipeline(apply.pipe);
    rp.setBindGroup(0, M.p);
    rp.draw(3);
    rp.end();
    return true;
  };
  r.late(async () => {
    const mod = E.modules.find((m) => m.name === 'host.contact');
    if (!mod || !mod.afterOpaque) return r.skip('contact shading is not installed');
    pipe = await pending;
    const rs = mod.resize;
    mod.resize = function (T) {
      free();
      since = 0;
      return rs.call(this, T);
    };
    E.dspeedContact = step;
    r.toggle((v) => {
      on = v;
      since = 0;
    });
    r.live(() => ({ traced, kept }));
    r.ok({ every: cfg.every });
  });
}
