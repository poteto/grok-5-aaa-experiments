const STEPS = {
  load: 'while loading its code',
  mount: 'while starting',
  first: 'while drawing its first frame',
  play: 'while playing',
  timeout: 'while starting',
};

const text = (v, n) => (v == null ? '' : String(v)).slice(0, n);

const tidy = (s) =>
  s.replace(/(?:blob:)?https?:\/\/[^/\s)'"]+\/scenes\/[\w-]+\//g, '').replace(/https?:\/\/[^/\s)'"]+/g, '');

const COMPILE = new RegExp(
  [
    String.raw`\b(?:Render|Compute)Pipeline(?:MTL|D3D1[12]|Vk|GL)\b`,
    String.raw`\bShaderModule(?:MTL|D3D1[12]|Vk|GL)\b`,
    String.raw`XPC_ERROR_CONNECTION|MTLCompiler|compiler service|GPUPipelineError`,
    String.raw`\bcompil(?:e|er|ing|ation)\b[^.\n]{0,60}\b(?:fail|error|crash|timed? ?out|abort|interrupt)`,
    String.raw`\b(?:fail(?:ed|ure|s)?|error|unable|could ?n[o']t|can ?n[o']t|cannot|timed? ?out)\b[^.\n]{0,30}\bcompil`,
    String.raw`error while (?:parsing|generating|translating)|\[Invalid (?:ShaderModule|(?:Render|Compute)Pipeline)|Create(?:ShaderModule|(?:Render|Compute)Pipeline)`,
    String.raw`While (?:validating (?:vertex|fragment|compute|color target|depth|multisample|primitive)|initializing \[(?:Render|Compute)Pipeline|calling \S*Create(?:Render|Compute)Pipeline)`,
    String.raw`\b(?:DXC|FXC|vkCreate(?:Graphics|Compute)Pipelines|Create(?:Graphics|Compute)PipelineState)\b`,
    String.raw`\b(?:pipeline|shader|program|kernel)s?\b[^.\n]{0,60}\b(?:fail(?:ed|ure|s)?|error|invalid|could ?n[o']t|timed? ?out)\b`,
    String.raw`\b(?:fail(?:ed|ure)?|error|unable|could ?n[o']t|can ?n[o']t|cannot)\b[^.\n]{0,20}\b(?:to )?(?:creat|build|mak|link|load|generat|translat)\w*[^.\n]{0,20}\b(?:pipeline|shader)`,
    String.raw`(?:^|[\s:\]])(?:pipeline|shader|wgsl|glsl)(?:\s+['"\x60]?[\w./#@~-]+['"\x60]?)?:\s`,
    String.raw`\bERROR: \d+:\d+:|\bunresolved (?:call target|value|type|identifier)\b`,
  ].join('|'),
  'i',
);
const SCARCE =
  /out of (?:device |gpu |video )?memory|GPUOutOfMemoryError|OUT_OF_(?:DEVICE_|HOST_)?MEMORY|E_OUTOFMEMORY|insufficient memory|failed to allocate|allocation failed|device[\s_-]*(?:was |is )?(?:lost|removed|hung|reset)|Instance reference no longer exists|context (?:was )?lost/i;

const isCompileFailure = (message, seen = false) => !SCARCE.test(message) && (!!seen || COMPILE.test(message));

export function failure(scene, m, { ms = 0, running = false, size, dpr = 1 } = {}) {
  const a = m.about || {};
  const message = tidy(text(m.message || 'Unknown error', 2000));
  const px =
    Array.isArray(a.size) && a.size[0] > 1
      ? a.size
      : size
        ? [Math.round(size.w * (size.dpr || dpr)), Math.round(size.h * (size.dpr || dpr))]
        : null;
  return {
    slug: scene.slug || '',
    message,
    stack: tidy(text(m.stack, 2000)),
    code: m.code,
    lost: !!m.lost,
    memory: SCARCE.test(message) && !m.lost,
    compile: !m.lost && !m.code && a.step !== 'timeout' && isCompileFailure(message, a.compile),
    step: running ? 'play' : STEPS[a.step] ? a.step : 'mount',
    ms: Math.round(ms),
    size: px,
    frames: Number(a.frames) || 0,
    gpuError: tidy(text(a.gpuError, 500)),
    gpu: text(a.gpu, 60),
    gpuMB: Number(a.gpuMB) || 0,
  };
}

const WEBGPU = 'A recent version of Chrome, Edge or Safari can run it live.';

export function explain(f) {
  if (f.code === 'webgpu') {
    return {
      title: 'This scene needs WebGPU',
      text: `This scene needs WebGPU to run live, and this browser doesn\u2019t support it. ${WEBGPU}`,
      again: false,
      details: false,
    };
  }
  if (f.code === 'adapter') {
    return {
      title: 'WebGPU isn\u2019t available',
      text: `This scene needs WebGPU to run live, and your browser couldn\u2019t start it on this device. Turning on hardware acceleration in your browser settings may help. ${WEBGPU}`,
      again: true,
      details: !f.skipped,
    };
  }
  if (f.code === 'webgl2') {
    return {
      title: 'This scene needs WebGL2',
      text: 'This scene needs WebGL2 to run live, and this browser couldn\u2019t start it. Turning on hardware acceleration in your browser settings may help, or try a recent version of Chrome, Edge, Firefox or Safari.',
      again: !f.skipped,
      details: !f.skipped,
    };
  }
  if (f.code === 'download') {
    return {
      title: 'The live scene didn\u2019t load',
      text: 'The live scene couldn\u2019t be loaded. Check that the local server is running and try again.',
      again: true,
      details: true,
    };
  }
  const stopped = f.step === 'play';
  const title = stopped ? 'The live scene stopped' : 'The live scene couldn\u2019t start';
  let why = stopped
    ? 'Something went wrong while the live scene was running.'
    : 'Something went wrong while the live scene was starting.';
  if (f.lost) why = 'Your graphics device stopped responding. Closing other tabs may help.';
  else if (f.memory) why = 'This device ran short of graphics memory. Closing other tabs may help.';
  else if (f.compile)
    why = 'Your browser couldn\u2019t prepare the graphics for this scene. Updating your browser may help.';
  else if (f.step === 'timeout') why = 'The live scene took too long to start.';
  else if (f.step === 'load')
    why = 'The live scene couldn\u2019t be loaded. Check that the local server is running and try again.';
  return { title, text: why, again: true, details: true };
}

const when = (f) =>
  `${STEPS[f.step] || STEPS.mount}${f.ms < 1000 ? '' : `, after ${f.ms < 10000 ? (f.ms / 1000).toFixed(1) : Math.round(f.ms / 1000)} s`}`;

export function details(f) {
  const one = (x) =>
    [
      `Error ${when(x)}${x.size ? ` at ${x.size[0]}x${x.size[1]}` : ''}${x.step === 'play' ? `, frame ${x.frames}` : ''}: ${x.message}`,
      x.gpuError && !x.message.includes(x.gpuError.replace(/^\w+: /, '')) ? `First GPU error: ${x.gpuError}` : '',
      x.gpuMB ? `GPU memory: ${x.gpuMB} MB` : '',
      x.stack && x.stack !== x.message ? x.stack.split('\n').slice(0, 12).join('\n') : '',
    ]
      .filter(Boolean)
      .join('\n');
  return [
    f.slug,
    f.first ? `First try. ${one(f.first)}` : '',
    (f.first ? 'Second try. ' : '') + one(f),
    [f.gpu && `GPU: ${f.gpu}`, `window ${innerWidth}x${innerHeight} at ${devicePixelRatio}x`]
      .filter(Boolean)
      .join(', '),
    navigator.userAgent,
  ]
    .filter(Boolean)
    .join('\n\n');
}
