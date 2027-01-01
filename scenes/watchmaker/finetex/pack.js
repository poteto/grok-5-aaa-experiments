const HEAD =
  '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DArray;\nprecision highp sampler2D;\n';
const VS =
  HEAD + 'void main(){ gl_Position=vec4(float((gl_VertexID<<1)&2)*2.0-1.0,float(gl_VertexID&2)*2.0-1.0,0.0,1.0); }';
const ROW = 1024,
  MOST = 14;
const FS =
  HEAD +
  `
uniform sampler2DArray uArr; uniform sampler2D uA, uB;
uniform ivec4 uS; //
uniform int uAt[${MOST + 1}];
out uvec4 o;
float V[16];
//
uvec2 code(){
  float lo=255.0, hi=0.0;
  for(int i=0;i<16;i++){ lo=min(lo,V[i]); hi=max(hi,V[i]); }
  uint a=uint(hi), b=uint(lo);
  uvec2 r=uvec2(a|(b<<8u),0u);
  if(a==b) return r;
  float k=7.0/(hi-lo);
  for(int i=0;i<16;i++){
    uint t=uint(clamp(floor((hi-V[i])*k+0.5),0.0,7.0));
    uint c=t==0u?0u:(t==7u?1u:t+1u);
    int at=16+3*i;
    if(at<32){ r.x|=c<<uint(at); if(at>29) r.y|=c>>uint(32-at); } else r.y|=c<<uint(at-32);
  }
  return r;
}
void main(){
  ivec2 q=ivec2(gl_FragCoord.xy); int i=q.y*${ROW}+q.x;
  o=uvec4(0u);
  if(i>=uAt[uS.w]) return;
  int l=0; for(int k=1;k<${MOST};k++){ if(k<uS.w&&i>=uAt[k]) l=k; }
  i-=uAt[l];
  ivec2 D=max(uS.xy>>l,ivec2(1)), N=(D+3)/4;
  int n=max(uS.z,1), per=N.x*N.y, z=i/per, j=i-z*per, half_=z/n;
  ivec2 B=ivec2(j%N.x,j/N.x)*4;
  vec2 P[16];
  for(int t=0;t<16;t++){
    ivec2 c=min(B+ivec2(t&3,t>>2),D-1);
    if(uS.z>0){ vec4 p=texelFetch(uArr,ivec3(c,z-half_*n),l); P[t]=half_==0?p.xy:p.zw; }
    else if(half_==0) P[t]=texelFetch(uB,c,0).xy;
    else { float y=clamp(dot(texelFetch(uA,c,0).rgb,vec3(0.2126,0.7152,0.0722)),0.0,1.0); P[t]=vec2(texelFetch(uB,c,0).z,y<0.0031308?y*12.92:1.055*pow(y,1.0/2.4)-0.055); }
    P[t]=floor(P[t]*255.0+0.5);
  }
  for(int t=0;t<16;t++) V[t]=P[t].x;
  uvec2 x=code();
  for(int t=0;t<16;t++) V[t]=P[t].y;
  o=uvec4(x,code());
}`;

const RGTC2 = 0x8dbd;
let job = null;

export const canPack = (gl) => !!gl.getExtension('EXT_texture_compression_rgtc');

export function packAhead(gl) {
  if (job || !canPack(gl)) return;
  const mk = (t, s) => {
    const h = gl.createShader(t);
    gl.shaderSource(h, s);
    gl.compileShader(h);
    return h;
  };
  const p = gl.createProgram(),
    v = mk(gl.VERTEX_SHADER, VS),
    f = mk(gl.FRAGMENT_SHADER, FS);
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  gl.flush();
  job = { p, v, f };
}
export function packDone(gl) {
  if (job) {
    gl.deleteProgram(job.p);
    gl.deleteShader(job.v);
    gl.deleteShader(job.f);
    job = null;
  }
}

export function pack(gl, src, w, h, levels, layers, lum = null) {
  packAhead(gl);
  if (!job || levels > MOST) return null;
  const n = Math.max(1, layers),
    T = gl.TEXTURE_2D_ARRAY;
  const dim = (v, l) => Math.max(1, v >> l),
    blk = (v, l) => Math.ceil(dim(v, l) / 4);
  const at = new Int32Array(MOST + 1);
  let total = 0;
  for (let l = 0; l < levels; l++) {
    at[l] = total;
    total += blk(w, l) * blk(h, l) * 2 * n;
  }
  at[levels] = total;
  const rows = Math.ceil(total / ROW);
  const fb = gl.createFramebuffer(),
    vao = gl.createVertexArray(),
    tmp = gl.createTexture(),
    dst = gl.createTexture(),
    pbo = gl.createBuffer();
  let ok = false;
  try {
    if (!gl.getProgramParameter(job.p, gl.LINK_STATUS)) throw new Error('encoder');
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.colorMask(true, true, true, true);
    for (let i = 0; i < 3; i++) gl.bindSampler(i, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tmp);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, ROW, rows);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tmp, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindTexture(T, layers ? src : null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, lum);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, layers ? null : src);
    gl.bindVertexArray(vao);
    gl.useProgram(job.p);
    const U = (k) => gl.getUniformLocation(job.p, k);
    gl.uniform1i(U('uArr'), 0);
    gl.uniform1i(U('uA'), 1);
    gl.uniform1i(U('uB'), 2);
    gl.uniform4i(U('uS'), w, h, layers, levels);
    gl.uniform1iv(U('uAt'), at);
    gl.viewport(0, 0, ROW, rows);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, ROW * rows * 16, gl.STREAM_COPY);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.PACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.PACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.PACK_SKIP_ROWS, 0);
    gl.readPixels(0, 0, ROW, rows, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(T, dst);
    gl.texStorage3D(T, levels, RGTC2, Math.ceil(w / 4) * 4, Math.ceil(h / 4) * 4, 2 * n);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, pbo);
    for (const k of [
      gl.UNPACK_ROW_LENGTH,
      gl.UNPACK_SKIP_PIXELS,
      gl.UNPACK_SKIP_ROWS,
      gl.UNPACK_IMAGE_HEIGHT,
      gl.UNPACK_SKIP_IMAGES,
    ])
      gl.pixelStorei(k, 0);
    for (let l = 0; l < levels; l++)
      gl.compressedTexSubImage3D(
        T,
        l,
        0,
        0,
        0,
        layers ? dim(w, l) : blk(w, 0) * 4,
        layers ? dim(h, l) : blk(h, 0) * 4,
        2 * n,
        RGTC2,
        (at[l + 1] - at[l]) * 16,
        at[l] * 16,
      );
    ok = gl.getError() === gl.NO_ERROR;
  } catch (e) {
    ok = false;
  }
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindVertexArray(null);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(T, null);
  gl.deleteFramebuffer(fb);
  gl.deleteVertexArray(vao);
  gl.deleteTexture(tmp);
  gl.deleteBuffer(pbo);
  if (!ok) {
    gl.deleteTexture(dst);
    return null;
  }
  return dst;
}
