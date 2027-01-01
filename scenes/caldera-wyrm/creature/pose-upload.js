const SPREAD = /* wgsl */ `
@in uniform pu_u: vec4u; @in ro pu_in: array<vec4u>; @in rw pu_out: array<vec4u>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= pu_u.x) { return; }
  let a = (pu_u.z + i) * 2u; let o = (pu_u.y + i) * 4u;
  pu_out[o] = pu_in[a]; pu_out[o + 1u] = pu_in[a + 1u]; pu_out[o + 2u] = vec4u(pu_in[(pu_u.w + i) * 2u].xyz, 0u);
  pu_out[o + 3u] = vec4u(0u);
}`;

export function poseUpload(E, out, first, count, origin) {
  const g = E.g,
    dev = E.device,
    ox = origin[0],
    oy = origin[1],
    oz = origin[2];
  const job = E.compute('spread', SPREAD).catch(() => null);
  const tmp = new Float32Array(count * 8),
    U = new Uint32Array(4);
  const slots = [0, 1].map((k) => ({ k, src: null, id: -1, n: 0 }));
  let pipe = null,
    bind = null,
    src = null,
    ub = null,
    wide = null,
    turn = 0,
    dirty = false;
  const put = (s, A, id, n) => {
    for (let a = 0, e = n * 8; a < e; a += 8) {
      tmp[a] = A[a] + ox;
      tmp[a + 1] = A[a + 1] + oy;
      tmp[a + 2] = A[a + 2] + oz;
      tmp[a + 3] = A[a + 3];
      tmp[a + 4] = A[a + 4];
      tmp[a + 5] = A[a + 5];
      tmp[a + 6] = A[a + 6];
      tmp[a + 7] = A[a + 7];
    }
    dev.queue.writeBuffer(src, s.k * count * 32, tmp, 0, n * 8);
    s.src = A;
    s.id = id;
    s.n = n;
  };
  const held = (A, id, n) => (id >= 0 ? slots.find((s) => s.src === A && s.id === id && s.n >= n) : null);
  return {
    async ready() {
      pipe = await job;
      if (!pipe) return;
      src = g.sbo(count * 64);
      ub = g.ubo(16);
      bind = pipe.bind({ pu_u: ub, pu_in: src, pu_out: out });
    },
    send(cur, prev, n, idc = -1, idp = -1) {
      if (!pipe) {
        wide ||= new Float32Array(count * 16);
        for (let i = 0; i < n; i++) {
          const a = i * 8,
            b = i * 16;
          wide[b] = cur[a] + ox;
          wide[b + 1] = cur[a + 1] + oy;
          wide[b + 2] = cur[a + 2] + oz;
          wide[b + 8] = prev[a] + ox;
          wide[b + 9] = prev[a + 1] + oy;
          wide[b + 10] = prev[a + 2] + oz;
          wide[b + 3] = cur[a + 3];
          wide[b + 4] = cur[a + 4];
          wide[b + 5] = cur[a + 5];
          wide[b + 6] = cur[a + 6];
          wide[b + 7] = cur[a + 7];
        }
        dev.queue.writeBuffer(out, first * 64, wide, 0, n * 16);
        return;
      }
      let p = cur === prev ? null : held(prev, idp, n),
        c = held(cur, idc, n);
      if (!c) {
        c = p ? slots[1 - p.k] : slots[(turn ^= 1)];
        put(c, cur, idc, n);
      }
      if (cur === prev) p = c;
      else if (!p) {
        p = slots[1 - c.k];
        put(p, prev, idp, n);
      }
      U[0] = n;
      U[1] = first;
      U[2] = c.k * count;
      U[3] = p.k * count;
      dev.queue.writeBuffer(ub, 0, U);
      dirty = true;
    },
    run(pass) {
      if (!dirty) return;
      dirty = false;
      pass.setPipeline(pipe.pipe);
      pass.setBindGroup(0, bind);
      pass.dispatchWorkgroups(Math.ceil(U[0] / 64));
    },
    dispose() {
      src?.destroy();
      ub?.destroy();
    },
  };
}
