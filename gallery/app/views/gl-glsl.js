const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n';

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) => (m[1] === '*' ? m.replace(/[^\n]/g, ' ') : ''));

function close(s, i) {
  let d = 0;
  for (; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 123) d++;
    else if (c === 125 && --d === 0) return i;
  }
  return -1;
}

function block(s) {
  const m = /layout\s*\(\s*std140\s*\)\s*uniform\s+FrameBlock\s*\{/.exec(s);
  if (!m) return null;
  const a = m.index + m[0].length - 1,
    b = close(s, a);
  if (b < 0) return null;
  const defs = (s.slice(0, m.index).match(/^[ \t]*#define[ \t]+[A-Z_]+\w*[ \t]+\d+[ \t]*$/gm) || []).join('\n');
  return defs + '\n' + s.slice(m.index, b + 1) + ';\n';
}

const MAIN = /\bvoid\s+main\s*\(\s*(?:void)?\s*\)\s*\{/;
const SURF = /\bmaterialSurface\s*\(\s*(\w+)\s*,\s*(\w+)\s*\)\s*;/;
const OUT = /layout\s*\(\s*location\s*=\s*(\d)\s*\)\s*out\s+(?:highp\s+|mediump\s+)?vec4\s+(\w+)\s*;/g;

export function inspect(rec) {
  if (!rec || rec.varyings || !rec.vs || !rec.fs || !rec.fs.includes('materialSurface')) return null;
  const fs = strip(rec.fs),
    vs = strip(rec.vs);
  const frame = block(vs);
  if (
    !frame ||
    !/\bout\s+(?:highp\s+)?vec3\s+vWorldPos\s*;/.test(vs) ||
    !/\bout\s+(?:highp\s+)?vec3\s+vNormalW\s*;/.test(vs)
  )
    return null;
  for (const k of ['uView', 'uProj', 'uViewProj', 'uCameraPos', 'uViewport', 'uProjInfo', 'uJitter'])
    if (!new RegExp('\\b' + k + '\\b').test(frame)) return null;
  const vm = MAIN.exec(vs),
    fm = MAIN.exec(fs);
  if (!vm || !fm) return null;
  const a = fm.index + fm[0].length,
    b = close(fs, a - 1);
  if (b < 0) return null;
  const body = fs.slice(a, b),
    sm = SURF.exec(body);
  if (!sm) return null;
  const si = sm[1],
    s = sm[2];
  if (
    !new RegExp('\\bSurfaceInput\\s+' + si + '\\s*;').test(body) ||
    !new RegExp('\\bSurface\\s+' + s + '\\s*;').test(body)
  )
    return null;
  const outs = [];
  let o;
  OUT.lastIndex = 0;
  while ((o = OUT.exec(fs))) outs.push(o[2]);
  if (!outs.length) return null;
  const after = sm.index + sm[0].length;
  const rest = body.slice(after);
  const stop =
    /if\s*\(\s*(?:\w+_)?uFx\s*[[(]\s*7\s*[\])]\s*\.x\s*>|vec3\s+sssDiffuse\s*=|vec3\s+N\s*=\s*normalize\s*\(\s*\w+\.normal\s*\)/.exec(
      rest,
    );
  let cut = stop ? after + stop.index : -1;
  if (cut >= 0) {
    const mid = body.slice(after, cut),
      stack = [],
      re = /^[ \t]*#[ \t]*(if|ifdef|ifndef|endif|else|elif)\b/gm;
    let d;
    while ((d = re.exec(mid))) {
      if (d[1] === 'endif') {
        if (!stack.length) {
          cut = -1;
          break;
        }
        stack.pop();
      } else if (d[1][0] === 'i') stack.push(d.index);
    }
    if (cut >= 0 && stack.length) cut = after + stack[0];
    if (cut >= 0) {
      let depth = 0;
      for (const c of body.slice(after, cut)) {
        if (c === '{') depth++;
        else if (c === '}') depth--;
      }
      if (depth) cut = -1;
    }
  }
  const custom =
    /vec3\s+materialLighting\s*\(/.test(fs) &&
    (!/#\s*ifdef\s+MATERIAL_LIGHTING/.test(fs) || /#\s*define\s+MATERIAL_LIGHTING\b/.test(fs));
  const sf = /void\s+materialSurface\s*\([^)]*\)\s*\{/.exec(fs);
  let sbody = '';
  if (sf) {
    const e = close(fs, sf.index + sf[0].length - 1);
    if (e > 0) sbody = fs.slice(sf.index + sf[0].length, e);
  }
  const plate = custom && /^\s*\w+\.baseColor\s*=\s*vec3\s*\(\s*0(?:\.0*)?\s*\)\s*;/.test(sbody) && sbody.length < 80;
  const blend =
    /#\s*define\s+ALPHA_BLEND\b/.test(fs) ||
    (!/#\s*ifdef\s+ALPHA_BLEND/.test(fs) && /\balpha\s*=\s*\w+\.alpha\s*;/.test(body));
  const clear =
    /#\s*define\s+(?:TRANSMISSION|ENGINE_HAS_SCENE_COPY)\b/.test(fs) ||
    (!/#\s*ifdef\s+ENGINE_HAS_SCENE_COPY/.test(fs) && /sampler2D\s+uSceneColor\s*;/.test(fs));
  const holes = /\bdiscard\b|gl_FragDepth/.test(
    fs.replace(/#\s*ifdef\s+ALPHA_MASK[\s\S]*?#\s*endif/g, (m) => (/#\s*define\s+ALPHA_MASK\b/.test(fs) ? m : '')),
  );
  const lib = fs.slice(0, fm.index);
  const has = (re) => re.test(lib);
  const near =
    has(/void\s+ptFetch\s*\(\s*vec3\s+\w+\s*,\s*vec3\s+\w+\s*\)\s*\{/) &&
    has(/vec3\s+ptTone\s*\(\s*vec3\s+\w+\s*\)\s*\{/) &&
    has(/float\s+ptOpen\s*\(\s*vec3\s+\w+\s*\)\s*\{/) &&
    has(/vec3\s+ptB\s*;/) &&
    has(/vec3\s+ptE\s*;/) &&
    has(/float\s+ptS\s*;/) &&
    has(/samplerCube\s+ptEnv\s*;/) &&
    has(/ptU\s*\[\s*16\s*\]/);
  const lit =
    !custom &&
    has(/LightSample\s+sampleLight\s*\(\s*int\s+\w+\s*,\s*vec3\s+\w+\s*,\s*vec3\s+\w+\s*\)\s*\{/) &&
    has(/float\s+engineShadow\s*\([^)]*\)\s*\{/) &&
    has(/vec3\s+envIrradiance\s*\(\s*vec3\s+\w+\s*\)\s*\{/) &&
    has(/float\s+engineAO\s*\(\s*\)\s*\{/) &&
    has(/void\s+evFetch\s*\(\s*\)\s*\{/) &&
    has(/\bgEvA\b/) &&
    /engineShadow\s*\(/.test(body) &&
    /\bMAX_LIGHTS\b/.test(frame) &&
    has(/\bvec4\s+gEvB\b/);
  return {
    vs,
    fs,
    lib,
    frame,
    vmain: vm.index,
    a,
    b,
    body,
    cut,
    si,
    s,
    outs,
    custom,
    plate,
    blend,
    clear,
    holes,
    near,
    lit,
  };
}

export function vertex(I) {
  const vs = I.vs.slice(0, I.vmain) + I.vs.slice(I.vmain).replace(MAIN, 'void vwMain(){');
  return vs + '\nuniform vec4 vwJit;\nvoid main(){vwMain();gl_Position.xy+=uJitter.zw*vwJit.x*gl_Position.w;}\n';
}

const FACE = `vec3 vwFace(vec3 n,vec3 p,float two){
  if(two<0.5)return n;
  vec3 v=normalize(uCameraPos.xyz-p), f=cross(dFdx(p),dFdy(p));
  float l=length(f);
  if(l>0.0){f/=l;if(dot(f,v)<0.0)f=-f;float k=dot(n,f);if(abs(k)>0.3)return k<0.0?-n:n;}
  return dot(n,v)<-0.2?-n:n;
}
`;
export function geometry(I) {
  return (
    HEAD +
    I.frame +
    `in vec3 vWorldPos; in vec3 vNormalW;
uniform vec4 vwTag; uniform vec4 vwDraw;
layout(location=0) out vec4 vwA; layout(location=1) out vec4 vwB;
${FACE}void main(){
  vec3 n=vwFace(normalize(vNormalW),vWorldPos,vwDraw.x);
  vwA=vwTag; vwB=vec4(n,1.0);
}`
  );
}

function outputs(fs, n) {
  let k = 0,
    decl = '';
  for (let i = 0; i < n; i++) decl += `layout(location=${i}) out vec4 vwO${i};\n`;
  return fs.replace(OUT, (_, i, name) => (k++ ? '' : decl) + `vec4 ${name};`);
}

function remap(fs) {
  const m = /^(?:[ \t]*(?:#version|precision|#extension)[^\n]*\n)+/.exec(fs);
  if (!m) return null;
  const at = m[0].length;
  return (
    fs.slice(0, at) +
    'uniform vec4 vwMap;\nvec4 vwCoord(){return vec4(gl_FragCoord.xy*vwMap.z+vwMap.xy,gl_FragCoord.zw);}\n' +
    fs.slice(at).replace(/\bgl_FragCoord\b/g, 'vwCoord()')
  );
}

export function surface(I) {
  if (I.cut < 0) return null;
  let tone = '';
  for (const m of I.body
    .slice(I.cut)
    .matchAll(
      /(if\s*\(\s*ft\w+\.\w\s*>\s*[\d.]+\s*\)\s*)?\b(\w+)\s*(?:\*=\s*(ft\w+)|=\s*(ft\w+Lit)\s*\(\s*\2\s*,\s*\w+\.baseColor\s*\))\s*;/g,
    ))
    tone += m[3] ? `${m[1] || ''}vwC*=${m[3]};` : `vwC=${m[4]}(vwC*0.4,vwC)/0.4;`;
  const code = `
vec3 vwG=vwFace($si.geomNormal,$si.worldPos,vwDraw.x);
vec3 vwN=$s.normal; float vwL=dot(vwN,vwN); vwN=vwL>1e-8?vwN*inversesqrt(vwL):vwG;
if(vwDraw.x>0.5&&dot(vwN,vwG)<0.0)vwN=-vwN;
if(vwTag.x>0.5){vwO0=vec4(vwG,vwTag.y);vwO1=vec4(vwN,clamp($s.occlusion,0.0,1.0));}
else{vec3 vwC=max($s.baseColor,vec3(0.0));${tone}vwO0=vec4(clamp(vwC,0.0,1.0),clamp($s.metallic,0.0,1.0));vwO1=vec4(vwN,1.0);}`
    .replace(/\$si\b/g, I.si)
    .replace(/\$s\b/g, I.s);
  return remap(
    outputs(I.lib + 'uniform vec4 vwTag; uniform vec4 vwDraw;\n' + FACE + 'void main(){', 2) +
      I.body.slice(0, I.cut) +
      '\n{' +
      code +
      '\n}\n' +
      I.fs.slice(I.b),
  );
}

const SCREEN = `
uniform highp sampler2D vwG0; uniform highp sampler2D vwG1; uniform highp sampler2D vwZ; uniform vec4 vwK;
vec3 vwAt(ivec2 px,float d){
  vec2 n=(vec2(px)+0.5)*uViewport.zw*2.0-1.0-uJitter.zw*vwK.y;
  vec4 w=uInvViewProj*vec4(n,d*2.0-1.0,1.0); return w.xyz/w.w;
}
`;
function screen(I, body) {
  if (!/\buInvViewProj\b/.test(I.frame)) return null;
  const lib = I.lib.replace(
    /^[ \t]*(?:(?:flat|smooth|centroid)\s+)*in\s+((?:highp\s+|mediump\s+|lowp\s+)?\w+\s+\w+(?:\s*\[[^\]]*\])?\s*;)/gm,
    '$1',
  );
  return (
    outputs(lib, 1) +
    SCREEN +
    `void main(){
ivec2 px=ivec2(gl_FragCoord.xy); float d=texelFetch(vwZ,px,0).r;
if(d>=1.0)discard;
vec4 g0=texelFetch(vwG0,px,0), g1=texelFetch(vwG1,px,0);
if(abs(g0.w-vwK.z)>0.5)discard;
vec3 P=vwAt(px,d), G=normalize(g0.xyz), N=normalize(g1.xyz);
${body}
}`
  );
}
const acc = (lib, n, arr) => {
  const m = new RegExp('vec4\\s+(\\w+_' + n + ')\\s*\\(\\s*(?:int\\s+\\w+)?\\s*\\)\\s*\\{').exec(lib);
  return m ? (i) => `${m[1]}(${arr ? i : ''})` : (i) => (arr ? `${n}[${i}]` : n);
};

export function light(I) {
  if (!I.lit) return null;
  const L = I.lib,
    misc = acc(L, 'uMisc', false),
    col = acc(L, 'uLightColor', true),
    ly = acc(L, 'uLightY', true);
  const pre =
    (/vec3\s+gEnvWorldPos/.test(L) ? 'gEnvWorldPos=P;' : '') +
    (/bool\s+gEnvHasPos/.test(L) ? 'gEnvHasPos=true;' : '') +
    'evFetch();' +
    (/vec3\s+gPtN/.test(L) ? 'gPtN=G;' : '');
  const bent = /vec3\s+engineBentNormal\s*\(\s*vec3\s+\w+\s*\)\s*\{/.test(L) ? 'engineBentNormal(N)' : 'N';
  const traced = /gPtOn/.test(L);
  return screen(
    I,
    `${pre}
float ao=g1.w*engineAO();
vec3 ind=max(envIrradiance(${bent}),vec3(0.0))*ao;
if(vwK.x>0.5){vwO0=vec4(${traced ? 'uEv[2].x>0.5?ind:' : ''}max(gEvA.rgb,vec3(0.0))*g1.w,1.0);return;}
vec3 dir=vec3(0.0); int n=int(${misc()}.y+0.5);
for(int i=0;i<MAX_LIGHTS;i++){
  if(i>=n)break;
  LightSample ls=sampleLight(i,P,N);
  if(ls.NoL<=0.0)continue;
  float sh=1.0; float w=${col('i')}.w;
  if(w>=0.0)sh=engineShadow(int(w),P,G,ls.NoL);
  dir+=ls.irradiance*(ls.NoL*sh*${ly('i')}.w*0.31831);
}
vwO0=vec4(min(dir+ind,vec3(200.0)),1.0);`,
  );
}

export function lightNear(I) {
  if (!I.near) return null;
  return screen(
    I,
    `ptFetch(P,G);
float on=ptOpen(N);
vec3 ind=mix(ptB*(1.0-on)+textureLod(ptEnv,N,6.0).rgb*on,ptE,clamp(N.y,0.0,1.0));
float cav=mix(1.0,g1.w,0.7);
if(vwK.x>0.5){vwO0=vec4(ptTone(max(ptB*(1.0-0.6*on)*cav,vec3(1e-5))),1.0);return;}
float nl=max(dot(N,ptU[0].xyz),0.0);
vec3 c=(ind+ptU[1].rgb*(nl*ptS*ptU[0].w*0.3183))*cav;
vwO0=vec4(ptTone(max(c,vec3(1e-5))),1.0);`,
  );
}

export const QUAD =
  HEAD +
  'out vec2 vUv;\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));vUv=p;gl_Position=vec4(p*2.0-1.0,0.0,1.0);}';
export const quad = (s) => HEAD + 'in vec2 vUv;\n' + s;

export const COPY = 'uniform sampler2D tC; out vec4 o; void main(){o=vec4(texture(tC,vUv).rgb,1.0);}';

const LIN = 'float lin(float d){float n=uCam.x,f=uCam.y;return 2.0*n*f/(f+n-(d*2.0-1.0)*(f-n));}\n';

export const RANGE = `uniform sampler2D tZ, tL, tP; uniform vec4 uCam, uK; out vec4 o;
${LIN}
void main(){
  float lo=1e9, hi=-1e9, n=0.0, ls=0.0, ln=0.0;
  for(int y=0;y<12;y++)for(int x=0;x<20;x++){
    vec2 uv=(vec2(x,y)+0.5)/vec2(20.0,12.0);
    float d=texture(tZ,uv).r; if(d>=1.0)continue;
    float l=log2(lin(d)); lo=min(lo,l); hi=max(hi,l); n+=1.0;
    if(uK.y>0.5){vec2 c=uv-0.5; float w=1.0-dot(c,c)*1.5; float v=dot(texture(tL,uv).rgb,vec3(0.2126,0.7152,0.0722)); if(v>0.0){ls+=w*log2(clamp(v,1e-4,100.0));ln+=w;}}
  }
  float f=log2(uCam.z);
  vec4 r=vec4(f-1.5,f+2.0,f,ln>0.0?ls/ln:0.0);
  if(n>4.0){
    float H[24]; for(int i=0;i<24;i++)H[i]=0.0;
    float k=24.0/max(hi-lo,0.01);
    for(int y=0;y<12;y++)for(int x=0;x<20;x++){
      float d=texture(tZ,(vec2(x,y)+0.5)/vec2(20.0,12.0)).r; if(d>=1.0)continue;
      H[clamp(int((log2(lin(d))-lo)*k),0,23)]+=1.0;
    }
    float a=lo, m=lo, b=hi, c=0.0;
    for(int i=0;i<24;i++){
      float c1=c+H[i], e=lo+float(i)/k;
      if(H[i]>0.0){
        if(c<=0.02*n&&c1>0.02*n)a=e+(0.02*n-c)/H[i]/k;
        if(c<=0.5*n&&c1>0.5*n)m=e+(0.5*n-c)/H[i]/k;
        if(c<=0.98*n&&c1>0.98*n)b=e+(0.98*n-c)/H[i]/k;
      }
      c=c1;
    }
    a-=0.12; b=max(b+0.12,a+0.6);
    r.xyz=vec3(a,b,min(max(f,a+0.585),max(m,a+0.585)+0.585));
  }
  if(uK.x<1.0)r=mix(texelFetch(tP,ivec2(0),0),r,uK.x);
  o=r;
}`;

const LOOK = `
uniform sampler2D tA, tB, tZ, tR;
uniform int uMode; uniform vec4 uCam, uRes, uK; uniform mat4 uView, uProj;
out vec4 o;
${LIN}
ivec2 G;
ivec2 lim(ivec2 p){return clamp(p,ivec2(0),G-1);}
float Z(ivec2 p){float d=texelFetch(tZ,lim(p),0).r;return d>=1.0?0.0:lin(d);}
vec3 P(ivec2 p,float z){vec2 n=(vec2(p)+0.5)/vec2(G)*2.0-1.0;return vec3(n.x/uProj[0][0]*z,n.y/uProj[1][1]*z,-z);}
vec2 Q(vec3 c){vec2 n=c.xy*vec2(uProj[0][0],uProj[1][1])/max(-c.z,1e-6);return (n*0.5+0.5)*vec2(G);}
vec3 view(vec3 n){return normalize(mat3(uView)*n);}
float ign(vec2 f){return fract(52.9829189*fract(dot(f+uK.z*5.588,vec2(0.06711056,0.00583715))));}
vec3 keyDir(){
  vec3 rt=vec3(uView[0][0],uView[1][0],uView[2][0]), up=vec3(uView[0][1],uView[1][1],uView[2][1]), bk=vec3(uView[0][2],uView[1][2],uView[2][2]);
  vec3 r=vec3(rt.x,0.0,rt.z), b=vec3(bk.x,0.0,bk.z);
  if(dot(b,b)<1e-3)b=-vec3(up.x,0.0,up.z);
  return view(normalize(r)*-1.0+vec3(0.0,0.5,0.0)+normalize(b)*0.3);
}
float pxw(float z){return 2.0*z/uProj[1][1]/float(G.y);}
`;

export const PRE =
  LOOK +
  `
float ao(ivec2 p,float z,vec3 n,float j){
  vec3 c=P(p,z); float r=float(G.y)*0.07, wr=r*pxw(z), s=0.0;
  for(int i=0;i<16;i++){
    float t=(float(i)+j)/16.0, a=j*6.2832+float(i)*2.39996;
    ivec2 q=p+ivec2(vec2(cos(a),sin(a))*(r*t*t+1.5));
    float zq=Z(q);
    if(zq>0.0){vec3 v=P(q,zq)-c; float d=length(v); s+=max(dot(n,v/max(d,1e-9))-0.1,0.0)*(1.0-smoothstep(wr*0.5,wr*1.5,d));}
  }
  return clamp(1.0-s/16.0*3.2,0.0,1.0);
}
float shadow(ivec2 p,float z,vec3 n,vec3 L,float j){
  float w=pxw(z); vec3 c=P(p,z)+n*w*2.0; float len=w*float(G.y)*0.12, s=1.0;
  for(int i=0;i<14;i++){
    float t=(float(i)+j)/14.0; vec3 q=c+L*(len*t*t+w*2.0); vec2 sp=Q(q);
    if(any(lessThan(sp,vec2(0.0)))||any(greaterThanEqual(sp,vec2(G))))break;
    float zq=Z(ivec2(sp)), dz=-q.z-zq;
    if(zq>0.0&&dz>w*1.5&&dz<len*0.5)s=min(s,t*t);
  }
  return s;
}
void main(){
  G=textureSize(tZ,0);
  ivec2 p=lim(ivec2(vUv*vec2(G)));
  if(uMode==0){
    float sc=max(float(G.x)/uRes.x,1.0), j=ign(gl_FragCoord.xy)*6.2832, d=0.0;
    for(int i=0;i<16;i++){
      float a=j+float(i)*2.39996, r=sqrt((float(i)+0.5)/16.0)*7.0*sc;
      d+=texelFetch(tA,lim(p+ivec2(floor(vec2(cos(a),sin(a))*r+0.5))),0).x;
    }
    o=vec4(clamp(d/16.0*sc,0.0,1.5),0.0,0.0,1.0); return;
  }
  float z=Z(p);
  if(z<=0.0){o=vec4(1.0,1.0,0.0,0.0);return;}
  vec3 n=view(texelFetch(tB,p,0).xyz); float j=ign(gl_FragCoord.xy);
  o=vec4(ao(p,z,n,j),shadow(p,z,n,keyDir(),fract(j+0.37)),log2(z),1.0);
}`;

export const SHOW =
  LOOK +
  `
uniform sampler2D tP, tO;
vec3 srgb(vec3 c){c=clamp(c,0.0,1.0);return mix(c*12.92,1.055*pow(c,vec3(1.0/2.4))-0.055,step(0.0031308,c));}
vec3 enc(vec3 c){return pow(clamp(c,0.0,1.0),vec3(1.0/2.2));}
vec3 film(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);}
vec4 O(ivec2 c){return texelFetch(tO,clamp(c,ivec2(0),textureSize(tO,0)-1),0);}
vec2 occ(float z){
  ivec2 c=ivec2(vUv*vec2(textureSize(tO,0))); float lz=log2(z), ws=0.0; vec2 acc=vec2(0.0);
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
    vec4 v=O(c+ivec2(x,y));
    float w=v.w*exp(-abs(v.z-lz)*30.0)*(1.0-0.12*float(abs(x)+abs(y)));
    acc+=v.xy*w; ws+=w;
  }
  return ws>1e-3?acc/ws:vec2(0.8,1.0);
}
vec3 lit(ivec2 p,float z,vec3 n,vec3 w,vec2 oc){
  vec3 L=keyDir(), v=normalize(-P(p,z));
  float k=pow(clamp(dot(n,L)*1.0+0.08,0.0,1.0),1.1)*mix(0.15,1.0,oc.y);
  vec3 amb=mix(vec3(0.05,0.045,0.042),vec3(0.13,0.145,0.175),0.5+0.5*w.y)*oc.x*oc.x;
  float fl=max(dot(n,normalize(vec3(0.5,0.2,0.85))),0.0)*0.2*oc.x;
  float rim=pow(1.0-max(dot(n,v),0.0),4.0)*0.10*oc.x;
  float sp=pow(max(dot(n,normalize(L+v)),0.0),24.0)*0.06*oc.y;
  return amb+vec3(1.0,0.95,0.88)*(k*0.8+sp)+vec3(0.8,0.88,1.0)*(fl+rim);
}
float edge(ivec2 p,float z,float k,int st){
  float e=0.0;
  for(int i=0;i<4;i++){
    int s=1-2*(i&1); float q=Z(p+(i<2?ivec2(s,0):ivec2(0,s))*st);
    e=q<=0.0?1.0:max(e,smoothstep(k,k*2.0,q/z-1.0));
  }
  return e;
}
float E(ivec2 p){return texelFetch(tA,lim(p),0).x;}
void main(){
  G=textureSize(tZ,0);
  int sc=max(int(uK.w+0.5),1);
  ivec2 o2=ivec2(gl_FragCoord.xy), p=o2*sc;
  vec4 R=texelFetch(tR,ivec2(0),0);
  float z=Z(p), t=1.0-vUv.y, lz=log2(max(z,1e-4));
  vec3 c=mix(vec3(0.105,0.11,0.12),vec3(0.06,0.062,0.068),t);
  if(uMode==0){
    ivec2 cc=ivec2(vUv*vec2(textureSize(tO,0)));
    float dn=(O(cc).x+O(cc+ivec2(2,-1)).x+O(cc+ivec2(-2,1)).x+O(cc+ivec2(1,2)).x+O(cc+ivec2(-1,-2)).x)/5.0;
    float e=E(p);
    if(sc>1)e=0.25*(e+E(p+ivec2(1,0))+E(p+ivec2(0,1))+E(p+ivec2(1,1)));
    float crowd=smoothstep(0.25,0.9,dn), thick=clamp(e*mix(1.8,1.0,crowd),0.0,1.0);
    vec3 base=vec3(0.028,0.032,0.04);
    if(z<=0.0)c=base+vec3(0.6,0.78,0.95)*thick*mix(0.85,0.3,crowd);
    else{
      vec3 W=normalize(texelFetch(tB,p,0).xyz), N=view(W);
      float l=clamp(0.22+0.25*(0.5+0.5*W.y)+0.65*max(dot(N,keyDir()),0.0),0.0,1.2);
      float away=smoothstep(0.5,3.2,lz-R.z);
      vec3 fill=base+vec3(0.12,0.14,0.17)*l*(1.0-0.4*away);
      vec3 ink=mix(vec3(0.82,0.93,1.0),vec3(0.40,0.55,0.82),away)*(0.62+0.5*l);
      float k=thick*mix(1.0,mix(0.5,0.25,away),crowd)*mix(1.0,0.5,away);
      c=mix(fill,ink,max(k,edge(p,z,0.08,sc)*mix(0.55,0.25,away)));
    }
  }else if(uMode==1){
    c=mix(vec3(0.17,0.175,0.185),vec3(0.085,0.087,0.092),t);
    if(z>0.0){
      vec3 W=normalize(texelFetch(tB,p,0).xyz);
      float away=smoothstep(0.4,3.5,lz-R.z);
      c=mix(enc(film(vec3(0.62,0.60,0.57)*lit(p,z,view(W),W,occ(z))*mix(0.95,0.55,away))),c,away*0.3);
    }
  }else if(z>0.0){
    if(uMode==2)c=srgb(texelFetch(tA,p,0).rgb);
    else if(uMode==3)c=view(texelFetch(tB,p,0).xyz)*0.5+0.5;
    else if(uMode==4)c=vec3(0.06+0.92*(1.0-clamp((lz-R.x)/max(R.y-R.x,0.05),0.0,1.0)));
    else c=enc(film(max(texelFetch(tA,p,0).rgb,vec3(0.0))*uK.x*exp2(-R.w)));
  }else if(uMode>=4)c=vec3(0.0);
  if(uRes.z<1.0)c=mix(texelFetch(tP,o2,0).rgb,c,uRes.z);
  o=vec4(c,1.0);
}`;
