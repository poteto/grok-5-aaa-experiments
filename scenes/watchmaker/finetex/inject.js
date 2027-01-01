import {
  PAGE,
  BORDER,
  PITCH,
  ATLAS,
  LEVELS,
  SUB,
  NL,
  CHARTS,
  ANISO,
  TAB_ROWS,
  BLEND0,
  TONE,
  KEPT,
  ATLAS_H,
  BLOCKS,
} from './layout.js';

const F = (x) => (Number.isInteger(x) ? x + '.0' : String(x));

const iv = (b) => `ivec4(${b.join(',')})`;
const BLK =
  BLOCKS.slice(1)
    .reverse()
    .map((b) => `s>=${b[0]}?${iv(b)}:`)
    .join('') + iv(BLOCKS[0]);
const KW = KEPT.filter((k) => k.c === 0).length;
const COMMON = `
uniform highp sampler2DArray ftAtlas;
layout(std140) uniform FtBlock{
  vec4 ftCfg;   //
  vec4 ftCfg2;  //
  vec4 ftChart[${CHARTS}]; //
  vec4 ftQ;     //
  ivec4 ftWin[${CHARTS * NL}]; //
  uvec4 ftTab[${TAB_ROWS}];
};
vec4 ftSheen=vec4(0.0);
struct FtS{ float tone; float tint; float rough; float aux; vec2 slope; float cav; float vari; float w; float lvl; };
FtS ftNone(){ return FtS(0.0,0.0,0.0,0.0,vec2(0.0),0.0,0.0,0.0,9.0); }
uint ftEntry(int c,int l,ivec2 pg){
  ivec4 W=ftWin[c*${NL}+l+${SUB}]; ivec2 o=pg-W.xy; int w=W.z&255;
  if(o.x<0||o.y<0||o.x>=w||o.y>=(W.z>>8)) return 0u;
  int i=W.w+o.y*w+o.x;
  uint u=ftTab[i>>3][(i>>1)&3];
  return (u>>uint((i&1)*16))&0xFFFFu;
}
const vec2 FT_INV=1.0/vec2(${F(ATLAS)},${F(ATLAS_H)});
vec2 ftSlot(uint e){
  int s=int(e&1023u)-1;
  ivec4 B=${BLK};
  s-=B.x;
  return vec2(B.yz)+vec2(float(s%B.w),float(s/B.w))*${F(PITCH)}+${F(BORDER)};
}
void ftFetch(uint e,vec2 f,vec2 gx,vec2 gy,out vec4 a,out vec4 b){
  vec2 o=ftSlot(e);
  vec2 uv=(o+f*${F(PAGE)})*FT_INV;
  a=textureGrad(ftAtlas,vec3(uv,0.0),gx,gy); b=textureGrad(ftAtlas,vec3(uv,1.0),gx,gy);
}
const float FT_Z=128.0/255.0;
const vec4 FT_A0=vec4(FT_Z,FT_Z,FT_Z,0.0), FT_B0=vec4(FT_Z,FT_Z,FT_Z,0.0);
//
const vec4 FT_KA[${KEPT.length}]=vec4[${KEPT.length}](${KEPT.map((k) => `vec4(${[k.ax, k.ay, k.w, k.h].map(F).join(',')})`).join(',')});
const vec4 FT_KC[${KEPT.length}]=vec4[${KEPT.length}](${KEPT.map((k) => `vec4(${[k.x, k.z, 1 / k.tx, 0].map(F).join(',')})`).join(',')});
void ftKept1(int i,vec2 p,vec2 dx,vec2 dy,out vec4 a,out vec4 b){
  vec4 A=FT_KA[i], C=FT_KC[i];
  vec2 t=clamp((p-C.xy)*C.z,vec2(1.0),A.zw-1.0);
  vec2 uv=(A.xy+t)*FT_INV, k=FT_INV*C.z;
  a=textureGrad(ftAtlas,vec3(uv,0.0),dx*k,dy*k); b=textureGrad(ftAtlas,vec3(uv,1.0),dx*k,dy*k);
}
void ftKept(int c,vec2 p,vec2 dx,vec2 dy,float fp,out vec4 a,out vec4 b){
  int i0=c==0?0:${KW}, n=c==0?${KW}:${KEPT.length - KW};
  float l=clamp(log2(fp*FT_KC[i0].z)+0.25,0.0,float(n-1));
  int i=min(int(l),n-1); float f=clamp((l-float(i)-0.3)/0.7,0.0,1.0);
  ftKept1(i0+i,p,dx,dy,a,b);
  if(f>0.004&&i<n-1){ vec4 a2,b2; ftKept1(i0+i+1,p,dx,dy,a2,b2); a=mix(a,a2,f); b=mix(b,b2,f); }
}
//
FtS ftSample(int c,vec2 p,vec2 dx,vec2 dy){
  vec4 C=ftChart[c];
  float lx=length(dx), ly=length(dy), lo=min(lx,ly), hi=max(lx,ly);
  float fp=max(max(lo,hi/${F(ANISO)}),1e-5);
  float lod=max(log2(fp/C.z)+ftCfg.y+ftCfg2.w,-${F(SUB)})+ftChart[0].w;
  float cl=min(1.0,${F(ANISO)}*fp/max(hi,1e-6));
  vec2 ex=dx*(lx>ly?cl:1.0), ey=dy*(ly>=lx?cl:1.0);
  vec4 a,b; float lvl;
  int l=int(floor(lod)); float f=clamp((lod-float(l)-${F(BLEND0)})/${F(1 - 0.4)},0.0,1.0);
  float S=C.z*${F(PAGE)}*exp2(float(l));
  uint e=0u; vec2 g=(p-C.xy)/S;
  for(int i=0;i<${NL};i++){
    if(l>=${LEVELS}) break;
    e=ftEntry(c,l,ivec2(floor(g)));
    if(e!=0u) break;
    l++; f=0.0; S*=2.0; g*=0.5;
  }
  float kfp=fp*exp2(ftCfg2.w);
  if(e==0u){ ftKept(c,p,ex,ey,kfp,a,b); lvl=${F(LEVELS)}; }
  else {
    float fade=float(e>>10u)/63.0;
    vec2 k=${F(PAGE)}/S*FT_INV;
    ftFetch(e,fract(g),ex*k,ey*k,a,b);
    float m=max(f,1.0-fade);
    lvl=float(l)+m;
    if(m>0.004){
      vec4 a2,b2; bool got=false;
      int l2=l+1; vec2 g2=g*0.5; float k2=0.5;
      for(int i=0;i<${NL};i++){
        if(l2>=${LEVELS}) break;
        uint e2=ftEntry(c,l2,ivec2(floor(g2)));
        if(e2!=0u){ ftFetch(e2,fract(g2),ex*k*k2,ey*k*k2,a2,b2); got=true; break; }
        l2++; g2*=0.5; k2*=0.5;
      }
      if(!got) ftKept(c,p,ex,ey,kfp,a2,b2);
      a=mix(a,a2,m); b=mix(b,b2,m);
    }
  }
  FtS o;
  o.tone=(a.r-FT_Z)*${F(TONE)}; o.tint=(a.g-FT_Z)*2.0; o.rough=c==0?(a.b-FT_Z):0.0; o.aux=c==0?0.0:a.b;
  o.slope=(b.rg-FT_Z)*3.0; o.cav=(b.b-FT_Z)*2.0; o.vari=b.a;
  o.w=1.0; o.lvl=lvl;
  return o;
}
vec3 ftTint(float l){ return 0.5+0.5*cos(6.2832*(l*0.17+vec3(0.0,0.33,0.67))); }
float ftRough(float r,float d,float v){ r=clamp(r+d,0.05,1.0); float a=r*r; return sqrt(sqrt(min(a*a+2.0*v,1.0))); }
`;

const WOOD = (dense) => `
void ftApply(in SurfaceInput si,inout Surface s){
  vec2 p=si.worldPos.xz, dx=dFdx(p), dy=dFdy(p);
  if(ftCfg.x<0.5) return;
  ${dense ? 'if(uWdG.z>0.5) return;' : ''}
  float top=smoothstep(0.5,0.95,si.geomNormal.y)*(1.0-s.metallic);
  if(top<=0.0||ftCfg2.x<=0.0) return;
  FtS d=ftSample(0,p,dx,dy);
  if(ftCfg.z>0.5){ if(d.w>0.0) s.baseColor=mix(s.baseColor,ftTint(d.lvl)*0.4,0.7); return; }
  if(d.w<=0.0) return;
  float k=top*ftCfg.w*ftCfg2.x;
  vec3 c=s.baseColor*exp2(d.tone*k);
  c*=vec3(1.0+0.10*d.tint*k,1.0,1.0-0.16*d.tint*k);
  s.baseColor=c;
  s.roughness=ftRough(s.roughness,d.rough*k,0.0);
  //
  float gloss=clamp(d.vari*k,0.0,1.0)*mix(1.0,0.3,clamp((d.lvl-4.3)/0.7,0.0,1.0));
  if(gloss>0.01){
    s.specular=clamp(s.specular*(1.0+0.6*gloss),0.1,1.0);
    vec3 V=si.view, L=-uLightDir[0].xyz;
    //
    vec2 wv=vec2(sin(p.x*0.045+p.y*0.02),sin(p.y*0.06-p.x*0.025))*0.12;
    vec3 Ns=normalize(vec3(d.slope.x*0.4+wv.x,1.0,d.slope.y*0.4+wv.y));
    float fr=min(pow(1.0-clamp(dot(Ns,V),0.0,1.0),2.0),0.3);
    //
    vec3 Lw=normalize(vec3(L.x,1.6,L.z));
    float lob=pow(max(dot(Ns,normalize(V+Lw)),0.0),14.0);
    ftSheen=vec4(vec3(1.0,0.9,0.78)*(0.1+0.3*fr+0.5*lob)*gloss,gloss);
  }
  vec3 N0=s.normal; vec2 t=d.slope*k;
  s.normal=normalize(N0+vec3(t.x,0.0,t.y));
  float cv=1.0+d.cav*k;
  ${
    dense
      ? `
  vec3 L=-uLightDir[0].xyz;
  float b0=max(dot(gWdN,L),0.08), b1=max(dot(normalize(gWdN+vec3(t.x,0.0,t.y)),L),0.0);
  gWdSun=gWdSun*clamp(b1/b0,0.2,2.2)*cv; if(abs(gWdSun-1.0)<0.005) gWdSun=1.005;
  gWdSky*=cv*clamp(1.0+1.2*dot(t,vec2(-0.7071,-0.7071)),0.6,1.4);`
      : `
  s.occlusion*=clamp(cv,0.3,1.2);
  s.baseColor*=mix(1.0,cv,0.6);`
  }
}`;

const FELT = (dense) => `
vec4 ftSoft(sampler2D t,vec2 uv,float l){ if(ftQ.x>0.5) return textureLod(t,uv,l); vec2 e=exp2(l)*0.5/vec2(textureSize(t,0)); return 0.25*(textureLod(t,uv+e,l)+textureLod(t,uv-e,l)+textureLod(t,uv+vec2(e.x,-e.y),l)+textureLod(t,uv+vec2(-e.x,e.y),l)); }
void ftApply(in SurfaceInput si,inout Surface s){
  vec2 P=si.uv*vec2(176.0,144.0)-vec2(88.0,72.0), dx=dFdx(P), dy=dFdy(P);
  if(ftCfg.x<0.5) return;
  float top=smoothstep(0.3,0.8,si.geomNormal.y)*(1.0-s.metallic);
  ${
    dense
      ? `float kind=floor(si.color.w+0.5);
  if(kind>2.5&&kind<3.5){ //
    float px=length(si.worldPos-uCameraPos.xyz)*2.0/(uProj[1][1]*uViewport.y);
    float nr=clamp((0.1-px)/0.03,0.0,1.0)*min(ftCfg.w*ftCfg2.y,1.0)*ftChart[1].w*step(max(abs(P.x)/80.0,abs(P.y)/64.0),0.88);
    s.baseColor=mix(s.baseColor,textureLod(tFsA,si.uv,4.0).rgb*1.05,nr*0.8); gDmSun=mix(gDmSun,1.0,nr); return; }
  if(kind>0.5&&kind<1.5){ //
    float g=min(ftCfg.w*ftCfg2.y,1.0);
    float ph=si.uv2.y*2.0+si.uv2.x*9.0, ply=smoothstep(-0.6,0.6,sin(ph));
    s.baseColor*=mix(vec3(1.0),vec3(2.0,1.85,1.6)*(0.65+0.6*ply),g); gDmSun=mix(gDmSun,1.2,g); return; }
  if(kind>0.5) top=0.0;`
      : ''
  }
  if(top<=0.0||ftCfg2.y<=0.0) return;
  FtS d=ftSample(1,P,dx,dy);
  if(ftCfg.z>0.5){ if(d.w>0.0) s.baseColor=mix(s.baseColor,ftTint(d.lvl)*0.3,0.7); return; }
  if(d.w<=0.0) return;
  float k=top*ftCfg.w*ftCfg2.y;
  vec2 cs=vec2(0.9962,0.0872);
  //
  float calm=max(clamp((3.9-d.lvl)/1.7,0.0,1.0),0.6*clamp((5.0-d.lvl)/0.6,0.0,1.0))*d.vari*min(k,1.0)*ftChart[1].w;
  vec3 c=s.baseColor;
  if(calm>0.0){
    vec3 A0=textureLod(tFsA,si.uv,0.0).rgb, A1=ftSoft(tFsA,si.uv,5.0).rgb;
    vec4 B0=textureLod(tFsB,si.uv,0.0), B1=ftSoft(tFsB,si.uv,5.0);
    vec2 n=(B1.xy-0.5)*0.5; vec2 nw=vec2(n.x*cs.x+n.y*cs.y,-n.x*cs.y+n.y*cs.x);
    vec3 ratio=clamp(A1/max(A0,vec3(1e-3)),0.4,2.5);
    s.occlusion*=mix(1.0,B1.w/max(B0.w,0.3),calm);
    ${
      dense
        ? `
    vec3 up=normalize(vec3(si.uv2.x,1.0,si.uv2.y));
    vec4 R0=textureLod(tDmN,si.uv,0.0), R1=ftSoft(tDmN,si.uv,4.5), T0=textureLod(tDmT,si.uv,0.0), T1=ftSoft(tDmT,si.uv,4.5);
    float wn=max(T0.y*0.6,T0.w*0.25);
    vec3 A3=textureLod(tFsA,si.uv,3.0).rgb;
    ratio/=mix(vec3(1),clamp(A3/max(A0,vec3(1e-3)),0.75,1.3),wn*0.55);
    ratio*=((1.0+T1.x-0.5)/(1.0+T0.x-0.5))*(max(T1.z,0.1)/max(T0.z,0.1))*(mix(1.0,R1.z*1.04,0.15)/mix(1.0,R0.z*1.04,0.15));
    s.occlusion*=mix(1.0,R1.z/max(R0.z,0.3),calm);
    gDmSun*=mix(1.0,R1.w/max(R0.w,0.3),calm);
    nw+=(R1.xy-0.5)*2.0*0.6;`
        : 'vec3 up=si.geomNormal;'
    }
    c*=mix(vec3(1),ratio,calm);
    s.normal=normalize(mix(s.normal,normalize(up+vec3(nw.x,0.0,nw.y)),calm));
  }
  c*=exp2(d.tone*k);
  c*=vec3(1.0+0.08*d.tint*k,1.0,1.0-0.1*d.tint*k);
  //
  c=mix(c,c*1.5+vec3(0.035,0.033,0.03),clamp(d.aux*k,0.0,1.0));
  s.baseColor=c;
  vec2 t=d.slope*k;
  vec2 w=vec2(t.x*cs.x+t.y*cs.y,-t.x*cs.y+t.y*cs.x);
  s.normal=normalize(s.normal+vec3(w.x,0.0,w.y));
  float cv=1.0+d.cav*k;
  s.occlusion*=clamp(cv,0.3,1.3);
  ${dense ? 'gDmSun*=clamp(cv,0.3,1.5);' : 's.baseColor*=mix(1.0,cv,0.6);'}
}`;

const memo = new Map();
export const seen = { wood: 0, felt: 0, tool: 0, skipped: 0 };

function patch(src) {
  const call = /materialSurface\(\s*si\s*,\s*s\s*\)\s*;/;
  const def = /^[ \t]*void\s+materialSurface\s*\(/m;
  const m = def.exec(src);
  if (!m || !call.test(src)) return src;
  let body = null,
    kind = '';
  if (/tFsA2/.test(src) && /tFsB2/.test(src) && /tFsOcc/.test(src)) {
    const dense = /gWdSun/.test(src) && /gWdSky/.test(src) && /gWdN/.test(src);
    if (/tWdA/.test(src) && !dense) return src;
    body = WOOD(dense);
    kind = 'wood';
  } else if (/tFsOcc/.test(src) && /tFsA\b/.test(src) && !/tFsWood|tFsA2/.test(src)) {
    const dense = /gDmSun/.test(src);
    if (/tDmN/.test(src) && !dense) return src;
    body = FELT(dense);
    kind = 'felt';
  } else return src;
  const n = (src.match(/uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?[iu]?sampler\w+\s+\w+/g) || []).length;
  if (n > 16 && !/#define FRAGMENT_SHADER/.test(src)) {
    seen.skipped++;
    return src;
  }
  seen[kind]++;
  let tail = src.slice(m.index).replace(call, (c) => c + ' ftApply(si,s);');
  if (kind === 'wood')
    tail = tail.replace(
      /outColor\s*=\s*vec4\(\s*color\s*,\s*alpha\s*\)\s*;/,
      (c) => 'if(ftSheen.w!=0.0){ float y=dot(color,vec3(0.2126,0.7152,0.0722)); color+=ftSheen.rgb*y*1.3; } ' + c,
    );
  return src.slice(0, m.index) + COMMON + body + '\n' + tail;
}

export function inject(src) {
  if (typeof src !== 'string' || src.length < 8000 || src.indexOf('materialSurface') < 0 || src.indexOf('ftAtlas') >= 0)
    return src;
  let o = memo.get(src);
  if (o === undefined) {
    try {
      o = patch(src);
    } catch (e) {
      o = src;
    }
    if (memo.size > 400) memo.clear();
    memo.set(src, o);
  }
  return o;
}
