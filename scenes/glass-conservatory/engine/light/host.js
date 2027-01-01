import { COMMON_WGSL } from '../shaders/common.js';
import { buffer, shader, tex } from '../gpu.js';
import { norm, clamp } from '../math.js';
import { bakeSky, skySH } from '../sky.js';
import { SSV_DEPTH } from '../shadows/index.js';
import { TARGETS } from '../targets.js';
import { toHalf } from '../half.js';
import { drawWhole } from '../perf/scene.js';
export const lightHost = {
  setProbes(info) {
    if (this.probeTex && this.probeTex !== info?.texture) this.probeTex.destroy();
    if (!info) {
      this.probeInfo = null;
      this.probeTex = tex(
        this.device,
        2,
        2,
        'rgba16float',
        GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
        { depth: 1, dimension: '3d' },
      );
    } else {
      this.probeTex = info.texture;
      const inv = 1 / info.spacing;
      this.probeInfo = { min: info.min, invSize: [inv, inv, inv], dims: info.dims, enabled: 1 };
    }
    this._rebuildFrameBG();
  },
  setProbesEnabled(on) {
    if (this.probeInfo) this.probeInfo.enabled = on ? 1 : 0;
  },
  setSun(dir, opts = {}) {
    this.env.sunDir = norm(dir);
    Object.assign(this.env, opts);
    this._bakeSky();
  },
  _bakeSky() {
    if (this.skyBakeOverride) {
      this.skyBakeOverride(this);
      return;
    }
    const sky = bakeSky(this.env.sunDir, { mie: this.env.mie, ...(this.env.skyOpts || {}) });
    this.skyData = sky;
    const half = new Uint16Array(sky.data.length);
    for (let i = 0; i < sky.data.length; i++) half[i] = toHalf(sky.data[i] * this.env.skyIntensity);
    this.device.queue.writeTexture({ texture: this.skyTex }, half, { bytesPerRow: sky.W * 8 }, [sky.W, sky.H]);
    this.sh = skySH(sky).map((v) => v * this.env.skyIntensity);
    this.sunE = sky.sunE.map((v, k) => v * this.env.sunIntensity * this.env.sunColor[k]);
    this._fillEnvFromSky(sky);
  },
  _fillEnvFromSky(sky) {
    const N = 64,
      faces = new Uint16Array(N * N * 4 * 6);
    const dirs = [
      (u, v) => [1, -v, -u],
      (u, v) => [-1, -v, u],
      (u, v) => [u, 1, v],
      (u, v) => [u, -1, -v],
      (u, v) => [u, -v, 1],
      (u, v) => [-u, -v, -1],
    ];
    for (let f = 0; f < 6; f++)
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const d = norm(dirs[f](((x + 0.5) / N) * 2 - 1, ((y + 0.5) / N) * 2 - 1));
          const u = Math.atan2(d[2], d[0]) / (Math.PI * 2) + 0.5,
            v = Math.acos(clamp(d[1], -1, 1)) / Math.PI;
          const si = Math.min(sky.W - 1, Math.floor(u * sky.W)),
            sj = Math.min(sky.H - 1, Math.floor(v * sky.H));
          for (let k = 0; k < 4; k++)
            faces[((f * N + y) * N + x) * 4 + k] = toHalf(
              k < 3 ? sky.data[(sj * sky.W + si) * 4 + k] * this.env.skyIntensity : 1,
            );
        }
    for (let f = 0; f < 6; f++)
      this.device.queue.writeTexture(
        { texture: this.envTex, origin: [0, 0, f] },
        faces.subarray(f * N * N * 4, (f + 1) * N * N * 4),
        { bytesPerRow: N * 8 },
        [N, N],
      );
    this.envMipsDirty = true;
  },
  setupDynamicShadows(center, radius) {
    this._writeFrame({ position: [0, 1, 5], target: [0, 1, 0], fovY: 1 }, 0);
    this._cachedShadows();
    this.dyn = this._dynWindow(center, radius);
    this._rebuildFrameBG();
  },
  setupDynamicShadowWindows(list) {
    this.setupDynamicShadows(list[0].center, list[0].radius);
    const set = list.map((w) => ({ ...w, ...this._dynWindow(w.center, w.radius, this.dyn.view) }));
    this.frameHooks.push((cam, t) => Object.assign(this.dyn, set.find((x) => t >= x.t0 && t < x.t1) || set[0]));
  },
  followDynamicShadows(place, first) {
    this.setupDynamicShadows(first.center, first.radius);
    const d = this.device,
      ub = d.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
      a = new Float32Array(20);
    const D = (this.dyn = {
      ...this.dyn,
      bg: d.createBindGroup({
        layout: this.shadows.passLayout,
        entries: [
          { binding: 0, resource: { buffer: ub } },
          { binding: 1, resource: this.shadows.noDepth },
        ],
      }),
    });
    let key = '';
    this.frameHooks.push((cam, t) => {
      const { center: c, radius } = place(cam, t),
        f = this.shadows.fit,
        pr = (w) => w[0] * c[0] + w[1] * c[1] + w[2] * c[2] + w[3];
      const tx = (2 * radius) / 1024,
        u0 = (Math.round((pr(f.rowU) * f.extU - radius) / tx) * tx) / f.extU,
        v0 = (Math.round((pr(f.rowV) * f.extV - radius) / tx) * tx) / f.extV;
      const k = [u0, v0, radius, f.extU, f.M[12], f.M[0]].join();
      if (k === key) return;
      key = k;
      const su = f.extU / (2 * radius),
        sv = f.extV / (2 * radius),
        ox = (1 - 2 * u0) * su - 1,
        oy = 1 - (1 - 2 * v0) * sv;
      a.set(f.M);
      for (let i = 0; i < 4; i++) {
        const q = i === 3 ? 1 : 0;
        a[i * 4] = f.M[i * 4] * su + ox * q;
        a[i * 4 + 1] = f.M[i * 4 + 1] * sv + oy * q;
      }
      d.queue.writeBuffer(ub, 0, a);
      Object.assign(D, { center: c, radius, rect: [u0, v0, su, sv] });
    });
  },
  _dynWindow(center, radius, view) {
    const f = this.shadows.fit,
      d = this.device,
      pr = (r) => r[0] * center[0] + r[1] * center[1] + r[2] * center[2] + r[3];
    const hu = radius / f.extU,
      hv = radius / f.extV,
      u0 = pr(f.rowU) - hu,
      v0 = pr(f.rowV) - hv,
      su = 0.5 / hu,
      sv = 0.5 / hv;
    const ox = (1 - 2 * u0) * su - 1,
      oy = 1 - (1 - 2 * v0) * sv,
      a = new Float32Array(20);
    a.set(f.M);
    for (let i = 0; i < 4; i++) {
      const q = i === 3 ? 1 : 0;
      a[i * 4] = f.M[i * 4] * su + ox * q;
      a[i * 4 + 1] = f.M[i * 4 + 1] * sv + oy * q;
    }
    view ||= tex(
      d,
      1024,
      1024,
      SSV_DEPTH,
      GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    ).createView();
    return {
      center,
      radius,
      rect: [u0, v0, su, sv],
      view,
      bg: d.createBindGroup({
        layout: this.shadows.passLayout,
        entries: [
          { binding: 0, resource: { buffer: buffer(d, a, GPUBufferUsage.UNIFORM) } },
          { binding: 1, resource: this.shadows.noDepth },
        ],
      }),
    };
  },
  _drawSky(p) {
    if (this.skyOverride) {
      this.skyOverride(p, this);
      return;
    }
    if (!this.skyPipe) {
      const code =
        COMMON_WGSL +
        /* wgsl */ `
      struct SO { @builtin(position) pos: vec4f, @location(0) ndc: vec2f };
      @vertex fn vsSky(@builtin(vertex_index) i: u32) -> SO { var o: SO; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0; o.pos = vec4f(p, 0.0, 1.0); o.ndc = p; return o; }
      struct SkyOut { @location(0) c: vec4f, @location(1) n: vec4f, @location(2) ind: vec4f, @location(3) alb: vec4f, @location(4) mv: vec4f };
      @fragment fn fsSky(i: SO) -> SkyOut {
        let a = F.invViewProj * vec4f(i.ndc, 1.0, 1.0); let b = F.invViewProj * vec4f(i.ndc, 0.5, 1.0);
        let d = normalize(b.xyz / b.w - a.xyz / a.w);
        var c = skyRadiance(d);
        let mu = dot(d, F.sunDir.xyz);
        let r = F.sunDir.w;
        let disc = smoothstep(cos(r * 1.3), cos(r * 0.7), mu);
        c += F.sunColor.rgb * disc * 6.0 * smoothstep(0.0, 0.05, d.y) * (1.0 - F.ext[5].a);
        var o: SkyOut; o.c = vec4f(min(c, vec3f(2000.0)), 1.0); o.n = vec4f(0.5, 0.5, 0.5, 1.0); o.ind = vec4f(0.0, 0.0, 0.0, 60000.0);
        let q = F.prevVP * vec4f(d, 0.0); let cu = F.curVP * vec4f(d, 0.0);
        o.mv = vec4f((q.xy / max(q.w, 1e-3) - cu.xy / max(cu.w, 1e-3)) * vec2f(0.5, -0.5), 0.0, 0.0); return o;
      }`;
      const module = shader(this.device, code, 'sky');
      this.skyPipe = this.device.createRenderPipeline({
        layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.frameLayout] }),
        vertex: { module, entryPoint: 'vsSky' },
        fragment: { module, entryPoint: 'fsSky', targets: TARGETS.map((format) => ({ format })) },
        primitive: { topology: 'triangle-list' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater-equal' },
        multisample: { count: this.samples },
      });
    }
    p.setPipeline(this.skyPipe);
    p.draw(3);
  },
  setupLiveShadows(gainAt = () => 1) {
    const S = this.shadows;
    if (!S.liveWanted) {
      S.liveWanted = true;
      this.shadowDirty = true;
    }
    this._writeFrame({ position: [0, 1, 5], target: [0, 1, 0], fovY: 1 }, 0);
    this._cachedShadows();
    S.liveGain = 1;
    S.liveAt = gainAt;
    if (!this._liveHook)
      this.frameHooks.push(
        (this._liveHook = (cam, t) => {
          const L = S.live;
          if (!L?.ready) return;
          if (!(S.liveGain > 0)) {
            L.uni = [0, 0, 0, 0];
            return;
          }
          const c = L.centre(cam);
          L.place(cam, S.liveGain > 0 ? S.liveGain * S.liveAt(c, t, cam) : 0, c);
          this.liveFrame = cam;
        }),
      );
  },
  _drawDynShadows(enc) {
    if (this.shadows.live?.ready && this.liveFrame) this.shadows.live.draw(enc);
    this.liveFrame = null;
    if (this.dyn) {
      const p = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: this.dyn.view,
          depthClearValue: 1,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
      p.setBindGroup(0, this.frameBGNoShadow);
      p.setBindGroup(3, this.dyn.bg);
      for (const o of this.objects)
        if (o.dynShadow && o.pl.shadowPipe) {
          p.setPipeline(o.pl.shadowPipe);
          p.setBindGroup(1, o.matBG);
          drawWhole(p, o);
        }
      for (const f of this.features) f.drawShadow?.(p, this);
      p.end();
    }
  },
};
