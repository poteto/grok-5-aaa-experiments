export function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36) + '.' + s.length.toString(36);
}
export function backendOf(s) {
  const m = /ANGLE \(([^,]*), (ANGLE \w+ Renderer|[^,(]*)/.exec(s);
  return m ? m[1] + '/' + m[2].trim() : s;
}
export function backend(gl) {
  const x = gl.getExtension('WEBGL_debug_renderer_info');
  return backendOf(String(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)));
}
export async function gunzip(buf) {
  const u = new Uint8Array(buf);
  return u[0] === 0x1f && u[1] === 0x8b
    ? new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : buf;
}
export async function unpackSources(buf) {
  const b = await gunzip(buf),
    dv = new DataView(b),
    td = new TextDecoder();
  const n = dv.getUint32(0, true),
    head = JSON.parse(td.decode(new Uint8Array(b, 4, n)));
  let o = 4 + n;
  const m = dv.getUint32(o, true);
  o += 4;
  const runs = new Uint32Array(b.slice(o, o + m * 4));
  o += m * 4;
  const dict = td.decode(new Uint8Array(b, o)).split('\n');
  const src = head.src.map(([a, len]) => {
    const out = [];
    for (let i = a; i < a + len; i += 2) for (let k = 0; k < runs[i + 1]; k++) out.push(dict[runs[i] + k]);
    return out.join('\n');
  });
  return { ...head, jobs: head.jobs.map((j) => ({ ...j, vs: src[j.vs], fs: src[j.fs] })) };
}
