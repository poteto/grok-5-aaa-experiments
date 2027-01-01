const UNI = `uniform vec4 ptU[16];
//
//
//
//
`;

export const AROUND = `
in vec2 vUv; uniform int uFace; uniform samplerCube uRoom; uniform vec4 ptK[50]; uniform vec4 ptW[3];
${UNI}
out vec4 o;
vec3 cubeDir(int f, vec2 uv){ vec2 p=uv*2.0-1.0;
  if(f==0) return normalize(vec3(1.0,-p.y,-p.x)); if(f==1) return normalize(vec3(-1.0,-p.y,p.x));
  if(f==2) return normalize(vec3(p.x,1.0,p.y)); if(f==3) return normalize(vec3(p.x,-1.0,-p.y));
  if(f==4) return normalize(vec3(p.x,-p.y,1.0)); return normalize(vec3(-p.x,-p.y,-1.0)); }
vec3 around(vec3 ro, vec3 d){
  for(int i=0;i<10;i++){
    vec4 m=ptK[i*5+4]; if(m.w<0.5) break;
    vec4 c=ptK[i*5],u=ptK[i*5+1],v=ptK[i*5+2],L=ptK[i*5+3];
    vec3 n=normalize(cross(u.xyz,v.xyz)); float dn=dot(d,n); if(abs(dn)<1e-4) continue;
    float t=dot(c.xyz-ro,n)/dn; if(t<=0.0) continue;
    vec3 q=ro+d*t-c.xyz; vec2 st=vec2(dot(q,u.xyz),dot(q,v.xyz));
    if(abs(st.x)>=1.0||abs(st.y)>=1.0) continue;
    vec2 e=vec2(st.x-m.x,(st.y-m.y)*u.w/c.w); float h2=m.z*m.z;
    float g=mix(v.w,1.0,pow(h2/(h2+dot(e,e)),1.5));
    if(L.w>0.0){ float f=fract((st.x*0.5+0.5)*L.w), r=min(f/0.8,1.0), k=g-v.w; g=v.w+k*(0.15+2.6*r*r*r)*(1.0-smoothstep(0.8,0.86,f))+k*0.1; }
    return L.rgb*g;
  }
  vec3 e=textureLod(uRoom,d,1.0).rgb;
  e=mix(vec3(dot(e,vec3(0.2126,0.7152,0.0722))),e,ptU[2].y)*ptU[2].x;
  if(d.y<0.0){ float t=min(ro.y/max(-d.y,0.02),2000.0); vec2 q=ro.xz+d.xz*t;
    vec3 b=ptU[3].rgb*(ptU[1].rgb*(ptU[0].y*0.3183*ptU[2].z*exp(-dot(q,q)/(ptU[2].w*ptU[2].w)))+0.5*ptU[2].x);
    e=mix(e,b,smoothstep(0.0,0.15,-d.y)); }
  vec4 w0=ptW[0],w1=ptW[1],w2=ptW[2];
  if(w0.w>0.0){ float el=d.y, sf=w2.y; float cov=smoothstep(w1.x-sf,w1.x+sf,el)*(1.0-smoothstep(w1.y-sf,w1.y+sf,el));
    if(cov>0.0){ float az=atan(d.z,d.x)/6.2831853+0.5+w2.x; float u=az*w0.w, id=floor(u), f=u-id; id=mod(id,w0.w);
      float hs=abs(fract(abs(sin(id*12.9898+4.1)*437.585)));
      float seam=smoothstep(0.0,w1.z*0.5+0.02,f)*(1.0-smoothstep(0.94,1.0,f));
      float ca=((id+0.5)/w0.w-0.5-w2.x)*6.2831853; float toS=0.5+0.5*dot(vec2(cos(ca),sin(ca)),ptU[0].xz)/0.9066;
      float g=(1.0-w1.w+w1.w*hs*1.6)*(0.6+0.8*toS)*(0.45+1.3*f*f);
      g+=w2.w*(1.0-smoothstep(0.03,0.07,abs(f-0.8)))*(0.5+hs);
      g*=mix(1.0,w2.z,clamp((el-w1.x)/(w1.y-w1.x),0.0,1.0));
      e=mix(e,w0.rgb*(g*seam),cov); } }
  return e;
}
void main(){ vec3 c=vec3(0.0); for(int i=0;i<4;i++){ vec2 j=(vec2(i&1,i>>1)-0.5)/512.0; c+=around(ptU[7].xyz,cubeDir(uFace,vUv+j)); } o=vec4(c*0.25,1.0); }
`;

const FIELD = `
uniform highp sampler3D ptVol;
uniform highp sampler2D ptCol;
uniform highp sampler2DArray ptSurf;
uniform highp samplerCube ptEnv;
${UNI}
const vec3 PT_LO=vec3(-33.0,6.5,-33.0), PT_SZ=vec3(66.0,12.0,66.0);
float ptP5(float x){float y=x*x;return y*y*x;}
vec3 ptAt(vec3 p){ return clamp((p-PT_LO)/PT_SZ,vec3(0.005,0.025,0.005),vec3(0.995,0.975,0.995)).xzy; }
vec4 ptVolAt(vec3 q,float k){ return textureLod(ptVol,vec3(q.xy,(q.z+k)/3.0),0.0); }
vec3 ptDec(vec3 c,float m){ return c*c*m; }
vec3 ptSat(vec3 c,float k){ return max(mix(vec3(luminance(c)),c,k),0.0); }
vec2 ptUv(vec2 xz){ return xz/66.0+0.5; }
vec4 ptC(vec2 xz){ return textureLod(ptCol,ptUv(xz),0.0)*18.0; }
vec4 ptSf(vec2 xz,float k){ return textureLod(ptSurf,vec3(ptUv(xz),k),0.0); }
vec3 ptO; float ptC0;
void ptFrom(vec3 P){ ptO=P-ptU[7].xyz; ptC0=dot(ptO,ptO)-ptU[7].w*ptU[7].w; }
//
vec3 ptAround(vec3 d,float a){
  float b=dot(ptO,d), t=-b+sqrt(max(b*b-ptC0,0.0));
  return textureLod(ptEnv,ptO+d*t,sqrt(a)*6.0).rgb;
}
float ptOpenOf(vec4 v,vec3 d){ return pow(saturate((v.w+dot(v.xyz,d))*1.2-0.06),ptU[10].x); }
`;

const MARCH = `
int ptIn(vec4 c,float y0,float y1){ if(c.z>0.0&&y1>c.y&&y0<c.z) return 1; return y0<c.x?0:-1; }
float gT; int gK; vec4 gC;
bool ptMarch(vec3 o,vec3 d,int steps,float reach){
  float t=0.1, tp=0.0, st=0.14, hl=max(length(d.xz),0.25);
  float tmax=reach; if(d.y>1e-3) tmax=min(tmax,max(17.2-o.y,0.0)/d.y);
  for(int i=0;i<32;i++){
    if(i>=steps||tp>=tmax) return false;
    vec3 q=o+d*t; if(max(abs(q.x),abs(q.z))>32.9) return false;
    vec4 c=ptC(q.xz); float ya=o.y+d.y*tp, y0=min(ya,q.y), y1=max(ya,q.y);
    if(y0>c.w){ tp=t; t+=max(1.25/hl,st); st*=1.2; continue; }
    int k=ptIn(c,y0,y1);
    if(k>=0){
      float a=tp,b=t;
      float face=k==1?(d.y<0.0?c.z:c.y):c.x, te=abs(d.y)>1e-3?(face-o.y)/d.y:-1.0;
      if(te>tp&&te<=t){ vec3 r=o+d*(te+0.01); vec4 e=ptC(r.xz); int k2=ptIn(e,r.y-0.02,r.y+0.02); if(k2>=0){ gT=te; gK=k2; gC=e; return true; } a=te; }
      for(int j=0;j<4;j++){ float m=0.5*(a+b); vec3 r=o+d*m; vec4 e=ptC(r.xz); int k2=ptIn(e,r.y,r.y);
        if(k2>=0){b=m;c=e;k=k2;} else a=m; }
      gT=b; gK=k; gC=c; return true;
    }
    tp=t; st=min(st*1.18+0.04,1.6); t+=st/max(hl,0.6);
  }
  return false;
}
`;

export const TRACE = `#include <common>
#include <frame>
in vec2 vUv;
uniform sampler2D uRad, uNrm;
uniform highp sampler2D ptBal;
uniform vec4 ptRot;   //
layout(location=0) out vec4 oR;
layout(location=1) out vec4 oA;
${FIELD}${MARCH}
vec3 viewAt(vec2 uv,float z){ vec2 n=uv*2.0-1.0-uJitter.zw; return vec3(n.x/uProj[0][0]*z,n.y/uProj[1][1]*z,-z); }
vec2 ptLoc(vec2 xz){ vec2 p=xz-ptRot.zw; return vec2(ptRot.x*p.x+ptRot.y*p.y,-ptRot.y*p.x+ptRot.x*p.y); }
vec4 ptB4(vec2 xz){ vec2 l=ptLoc(xz)/20.0+0.5; return textureLod(ptBal,l,0.0); }
//
float gBW;
float ptWheel(vec3 o,vec3 d,float tmax){
  if(abs(d.y)<0.02) return -1.0;
  float t0=(14.2-o.y)/d.y, t1=(13.2-o.y)/d.y; float a=max(min(t0,t1),0.0), b=min(max(t0,t1),tmax);
  if(b<=a) return -1.0;
  vec2 pa=o.xz+d.xz*a-ptRot.zw, pb=o.xz+d.xz*b-ptRot.zw, ab=pb-pa;
  float h=saturate(-dot(pa,ab)/max(dot(ab,ab),1e-5)); if(length(pa+ab*h)>10.0) return -1.0;
  for(int i=0;i<8;i++){ float t=mix(a,b,(float(i)+0.5)/8.0); vec3 q=o+d*t; vec4 c=ptB4(q.xz);
    if(c.z>0.5&&q.y<c.x*18.0+0.05&&q.y>c.y*18.0-0.05){ gBW=c.w; return t; } }
  return -1.0;
}
vec4 ptVisAt(vec3 p){ vec4 v=ptVolAt(ptAt(p),0.0); return vec4((v.xyz*2.0-1.0)*1.5,v.w); }
//
vec3 ptHit(vec3 o,vec3 d,bool second){
  vec3 q=o+d*gT; vec4 c=gC; float t=gT; bool up=gK==1;
  float top=up?c.z:c.x, bot=up?c.y:-100.0, lay=(!up&&c.z>0.0)?1.0:0.0;
  float onTop=d.y<0.0?1.0-smoothstep(0.06,0.25,top-q.y):0.0, onBot=d.y>0.0&&up?1.0-smoothstep(0.06,0.25,q.y-bot):0.0;
  vec3 n=vec3(0.0,onBot>0.5?-1.0:1.0,0.0);
  if(onTop+onBot<0.9){
    const float e=0.3; vec4 s;
    for(int j=0;j<4;j++){ vec2 f=j==0?vec2(-e,0):j==1?vec2(e,0):j==2?vec2(0,-e):vec2(0,e); s[j]=ptIn(ptC(q.xz+f),q.y-0.05,q.y+0.05)>=0?1.0:0.0; }
    vec3 w=normalize(vec3(s.x-s.y,0.15,s.z-s.w)-vec3(d.x,0.0,d.z)*0.8);
    n=normalize(mix(w,n,onTop+onBot));
  }
  vec4 alb=ptSf(q.xz,lay), sv=ptSf(q.xz,2.0+lay), se=ptSf(q.xz,4.0+lay);
  vec3 f0=alb.rgb; vec3 p2=q+n*0.45;
  vec3 vq=ptAt(p2); vec4 vv=ptVolAt(vq,0.0), vb=ptVolAt(vq,1.0); vv.xyz=(vv.xyz*2.0-1.0)*1.5;
  vec3 bn=ptDec(vb.rgb,1.5);
  float op=ptOpenOf(vv,n);
  vec3 irr=mix(bn*(1.0-op)+textureLod(ptEnv,n,6.0).rgb*op,ptDec(se.rgb,4.0),onTop);
  vec3 r2=reflect(d,n);
  float o2=ptOpenOf(vv,r2);
  vec3 far=ptAround(r2,0.08+alb.a)*o2+bn*(1.0-o2);
  if(second&&o2<0.9){
    vec3 o3=q+n*0.15;
    if(ptMarch(o3,r2,14,14.0)){ vec3 q3=o3+r2*gT; float l3=(gK==0&&gC.z>0.0)?1.0:0.0;
      far=ptSf(q3.xz,l3).rgb*ptDec(ptSf(q3.xz,4.0+l3).rgb,4.0)*0.8; }
    else far=ptAround(r2,0.08+alb.a);
  }
  float g=ptU[8].w*(1.0-smoothstep(0.3,0.9,alb.a));
  vec3 L=f0*mix(irr*0.6,far,g);
  float nl=max(dot(n,ptU[0].xyz),0.0);
  L+=f0*ptU[1].rgb*(nl*mix(vb.w,sv.y,onTop)*ptU[0].w*0.3183*0.3);
  return L;
}
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy); vec2 res=vec2(textureSize(uRad,0)); vec2 uv=(vec2(px)*2.0+0.5)*uViewport.zw;
  oR=vec4(0.0); oA=vec4(1.0,1.0,0.0,0.0);
  vec4 nn=texelFetch(uNrm,px,0); if(nn.w<0.5) return;
  float z=texelFetch(uRad,px,0).a; oA.z=z;
  vec3 P=(uInvView*vec4(viewAt(uv,z),1.0)).xyz;
  if(max(abs(P.x),abs(P.z))>32.5||P.y<6.0||P.y>18.5) return;
  vec3 N=normalize(mat3(uInvView)*nn.xyz), V=normalize(uCameraPos.xyz-P);
  ptFrom(P);
  vec3 R=reflect(-V,N), O=P+N*0.15;
  vec2 rb=P.xz-ptRot.zw; bool onWheel=length(rb)<9.8&&P.y>13.2&&P.y<14.2;
  vec3 T=normalize(cross(abs(R.y)<0.95?vec3(0,1,0):vec3(1,0,0),R)), B=cross(R,T);
  int nr=int(ptU[13].z); float sp=ptU[13].w*0.12;
  //
  //
  vec3 Om=O; float esc=1.0; bool sunk=false;
  if(ptU[4].w>0.0&&N.y>0.9){ vec4 c=ptC(O.xz+R.xz*0.1); float top=c.z>0.0&&abs(P.y-c.z)<abs(P.y-c.x)?c.z:c.x, dd=O.y-top;
    if(abs(dd)<ptU[4].w){ esc=0.5+0.5*dd/ptU[4].w; sunk=dd<0.0; Om.y=max(O.y,top+0.01); } }
  vec4 acc=vec4(0.0);
  for(int i=0;i<8;i++){
    if(i>=nr) break;
    float an=float(i)*2.39996+0.6; vec2 j=i==0?vec2(0.0):vec2(cos(an),sin(an))*sp*(0.6+0.4*float(i)/float(nr));
    vec3 d=normalize(R+T*j.x+B*j.y); if(dot(d,N)<0.02) d=R;
    bool hit=ptMarch(Om,d,i==0?28:20,24.0);
    float tw=onWheel||sunk?-1.0:ptWheel(O,d,hit?gT:24.0);
    if(tw>0.0){
      vec3 q=O+d*tw; vec3 f0=mix(vec3(0.72,0.72,0.7),vec3(1.0,0.75,0.3),gBW);
      vec3 r2=reflect(d,vec3(0.0,d.y<0.0?1.0:-1.0,0.0));
      vec3 L=f0*mix(ptAround(r2,0.1),textureLod(ptEnv,vec3(0,1,0),6.0).rgb,0.4);
      acc+=vec4(L,1.0);
    } else if(hit){
      float k=smoothstep(0.05,0.3,gT)*(1.0-smoothstep(16.0,24.0,gT))*esc;
      acc+=vec4(ptHit(Om,d,i<3)*k,k);
    }
  }
  acc/=float(nr);
  if(acc.a>0.0){ acc.rgb=ptSat(acc.rgb,ptU[6].w)*ptU[13].x; acc.rgb/=1.0+luminance(acc.rgb)/(acc.a*3.0); }
  oR=acc;
  //
  if(!onWheel&&P.y<13.4&&length(rb)<22.0){
    float s=0.0, c=0.0;
    vec3 L=ptU[0].xyz; float ts=(13.7-P.y)/L.y;
    for(int i=0;i<4;i++){ vec2 j=vec2(float(i&1),float(i>>1))-0.5; s+=ptB4(P.xz+L.xz*ts+j*max(ts*0.1,0.2)).z; }
    float tc=(13.7-P.y)/max(ptU[15].y,0.2);
    for(int i=0;i<8;i++){ float an=float(i)*2.39996; vec2 j=vec2(cos(an),sin(an))*sqrt((float(i)+0.5)/8.0); c+=ptB4(P.xz+ptU[15].xz*tc+j*(0.5+tc*0.3)).z; }
    oA.xy=1.0-vec2(s*0.25,c*0.125)*smoothstep(13.4,13.0,P.y);
  }
  oA.w=1.0;
}
`;

export const SOFTEN = `
in vec2 vUv;
uniform sampler2D uR, uA, uHist, uHistA, uVel; uniform float uKeep;
layout(location=0) out vec4 o;
layout(location=1) out vec4 oA;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy), mx=textureSize(uR,0)-1;
  vec4 a0=texelFetch(uA,p,0); float z=a0.z; vec4 acc=texelFetch(uR,p,0)*2.0; vec2 sh=a0.xy*2.0; float ws=2.0;
  vec4 lo=acc*0.5, hi=lo; vec2 slo=a0.xy, shi=a0.xy;
  for(int i=0;i<12;i++){ float a=float(i)*2.39996; ivec2 q=clamp(p+ivec2(round(vec2(cos(a),sin(a))*(1.0+0.2*float(i)))),ivec2(0),mx);
    vec4 b=texelFetch(uA,q,0); float w=max(1.0-abs(b.z-z)/0.6,0.0); vec4 c=texelFetch(uR,q,0); acc+=c*w; sh+=b.xy*w; ws+=w;
    if(w>0.3){ lo=min(lo,c); hi=max(hi,c); slo=min(slo,b.xy); shi=max(shi,b.xy); } }
  o=acc/ws; sh/=ws;
  if(uKeep>0.0){ vec2 v=textureLod(uVel,vUv,0.0).xy, h=vUv-v;
    if(all(greaterThan(h,vec2(0.0)))&&all(lessThan(h,vec2(1.0)))){ o=mix(o,clamp(textureLod(uHist,h,0.0),lo,hi),uKeep); sh=mix(sh,clamp(textureLod(uHistA,h,0.0).xy,slo,shi),uKeep); } }
  oA=vec4(sh,a0.zw);
}
`;

const CORE = `
//
// gPtOn
${FIELD}
uniform highp sampler2D ptRefl, ptAux;
uniform vec4 ptL[8];
vec4 ptV; vec3 ptB; float ptS; vec3 ptE; float ptKv; float ptRound=1.0; float ptTk=1.0; float ptTg=1.0; float ptSun=0.0;
//
vec4 ptTraced(vec3 P){
  vec2 uv=gl_FragCoord.xy*uViewport.zw;
  ivec2 sz=textureSize(ptAux,0); vec2 h=(gl_FragCoord.xy-0.5)*0.5; ivec2 b=ivec2(floor(h)); vec2 f=h-vec2(b);
  float z=-(uView*vec4(P,1.0)).z; vec4 acc=vec4(0.0); float ws=0.0;
  for(int i=0;i<4;i++){ ivec2 o=ivec2(i&1,i>>1), q=clamp(b+o,ivec2(0),sz-1);
    vec2 bw=mix(1.0-f,f,vec2(o)); float dz=abs(texelFetch(ptAux,q,0).z-z);
    float w=(bw.x*bw.y+0.02)/(0.02+dz*dz*4.0); acc+=texelFetch(ptRefl,q,0)*w; ws+=w; }
  return acc/ws;
}
void ptFetch(vec3 P,vec3 G){
  vec3 q=ptAt(P+G*0.5);
  vec4 v=ptVolAt(q,0.0), b=ptVolAt(q,1.0), e=ptVolAt(q,2.0);
  ptV=vec4((v.xyz*2.0-1.0)*1.5,v.w); ptB=ptSat(ptDec(b.rgb,1.5),ptU[6].w)*ptU[3].w; ptS=b.w; ptE=ptDec(e.rgb,4.0); ptKv=e.w;
  if(G.y>0.5&&ptU[14].x>0.0){
    vec4 c=ptC(P.xz); float top=c.z>0.0?c.z:c.x, d0=abs(P.y-top), d1=c.z>0.0?abs(P.y-c.x):99.0;
    float lay=d1<d0?1.0:0.0, k=(1.0-smoothstep(0.15,0.5,min(d0,d1)))*smoothstep(0.5,0.8,G.y)*ptU[14].x;
    if(k>0.0){ vec4 s=ptSf(P.xz,2.0+lay), f=ptSf(P.xz,4.0+lay); k*=1.0-0.7*s.w;
      ptS=mix(ptS,s.y,k); ptE=mix(ptE,ptDec(f.rgb,4.0),k); ptKv=mix(ptKv,pow(f.w,ptU[14].y),k);}
  }
  if(ptU[15].w>0.5){ vec4 a=texelFetch(ptAux,min(ivec2(gl_FragCoord.xy*0.5),textureSize(ptAux,0)-1),0); if(a.w>0.5){ ptS*=a.x; ptKv*=mix(1.0,a.y,0.6); } }
}
float ptOpen(vec3 d){ return ptOpenOf(ptV,d); }
vec3 ptTone(vec3 c){
  c*=ptU[1].w*vec3(1.0+ptU[14].z,1.0,1.0-ptU[14].z); float l=max(luminance(c),1e-5);
  float l2=0.25*pow(l*4.0,ptU[5].z), k=ptU[4].y;
  if(l2>k) l2=k+(l2-k)/(1.0+(l2-k)/k);
  return c*(l2/l);
}
vec3 ptShade(vec3 P,vec3 V,vec3 G,vec3 N,vec3 T,vec2 A,vec3 f0,vec3 Fe,vec3 ms,float scat,float cav){
  vec3 B=cross(N,T); float nv=max(dot(N,V),0.04);
  float am=sqrt(A.x*A.y);
  vec3 R=reflect(-V,N);
  vec3 env; float o=ptOpen(R);
  //
  float kw=smoothstep(0.5,0.95,dot(R,ptU[15].xyz));
  o=mix(o,ptKv,kw*ptU[10].y);
  float an=smoothstep(1.6,3.5,A.y/A.x);
  float deep=mix(1.0,smoothstep(0.15,0.9,ptKv),ptU[12].w*kw);
  if(an>0.0){
    env=vec3(0.0); float ws=0.0; float s1=max(A.x,A.y*0.3), sp=A.y*ptU[5].y;
    for(int i=0;i<7;i++){ float x=(float(i)-3.0)/3.0; float w=exp(-1.5*x*x);
      env+=ptAround(reflect(-V,normalize(N+B*(x*sp))),s1)*w; ws+=w; }
    env*=o/ws;
    vec3 core=vec3(0.0);
    for(int i=0;i<4;i++){ vec4 l=ptL[i*2]; vec3 I=ptL[i*2+1].rgb; if(l.w<=0.0) break;
      vec3 d=l.xyz-P; float d2=dot(d,d); vec3 L=d*inversesqrt(d2); float nl=dot(N,L); if(nl<=0.0) continue;
      float ar=0.06*l.w*l.w/d2; vec2 a=min(sqrt(vec2(A.x*A.x*ptU[9].y,A.y*A.y*mix(2.0,ptU[9].z,ptRound))*mix(vec2(1),vec2(4.0,3.0),ptSun)+ar),vec2(1));
      vec3 H=normalize(V+L); float nh=max(dot(N,H),0.1);
      vec2 q=vec2(dot(T,H),dot(B,H))/(nh*a);
      float D=exp(-dot(q,q))/(3.14159*a.x*a.y*nh*nh*nh*nh);
      core+=I*(D*0.25/max(nv,0.2)/d2*(i==0?ptKv:ptOpen(L))*mix(1.0,0.5,ptSun)); }
    env=mix(env,env*ptU[9].w+core,an*ptU[9].x*mix(ptU[12].y,1.0,step(0.99,ptRound)));
  } else env=ptAround(R,am)*o;
  env*=deep;
  vec3 soft=env+ptB*(1.0-o);
  if(ptU[15].w>0.5){
    vec4 tr=ptTraced(P);
    float tw=ptU[4].z*ptTk*(1.0-0.6*smoothstep(0.1,0.4,am));
    //
    vec3 hit=tr.rgb/max(tr.a,0.01); hit*=pow(clamp(luminance(hit)/0.3,0.05,6.0),ptU[14].w);
    vec3 lit=env*(1.0-tr.a)/max(max(o,1.0-tr.a),0.05)+hit*tr.a*(ptU[3].w*ptTg);
    soft=mix(soft,lit,tw);
  }
  vec3 col=Fe*soft;
  float up=saturate(N.y);
  vec3 irr=ptE;
  if(up<0.95){ float on=ptOpen(N); irr=mix(ptB*(1.0-on)+textureLod(ptEnv,N,6.0).rgb*on,ptE,up); }
  col+=f0*irr*(scat*ptU[4].x*deep);
  vec3 L=ptU[0].xyz; float nl=dot(N,L);
  if(nl>0.0&&ptS>0.01){
    vec2 a=min(sqrt(A*A*mix(vec2(1),vec2(4.0,3.0),ptSun)+0.0009),vec2(1)); vec3 H=normalize(V+L);
    vec3 F=f0+(1.0-f0)*ptP5(1.0-saturate(dot(V,H)));
    vec3 sp=F*ms*min(fgD(H,N,T,B,a)*fgVis(V,L,T,B,nv,nl,a),30.0)+f0*(scat*0.3183*ptU[4].x);
    vec3 lit=sp*ptU[1].rgb*(nl*ptS*ptU[0].w*mix(1.0,1.6,ptSun));
    col+=lit/(1.0+luminance(lit)/5.0);
  }
  return col*cav;
}
`;

const METAL = `
vec3 fgF(float mu){
  if(mKind>2.5){ mu=saturate(mu); vec3 c=mu>0.55?mix(mB,mF0,(mu-0.55)/0.45):mix(mC,mB,saturate((mu-0.25)/0.3)); return mix(c,vec3(0.8),ptP5(1.0-mu)*0.8); }
  return fgF82(mF0,mB,mu);
}
vec3 materialLighting(in SurfaceInput si,inout Surface s,out vec3 diffuseOut){
  diffuseOut=vec3(0.0);
  vec3 P=si.worldPos,V=si.view,G=si.geomNormal,N=s.normal;
  ptFetch(P,G); ptFrom(P);
  bool gold=mKind>0.5&&mKind<1.5;
  vec3 f0=mF0;
  if(gold){ float l=luminance(f0); f0=mix(ptSat(f0,ptU[5].w),vec3(1.38,0.95,0.52)*l,0.6); f0/=max(1.0,max(f0.r,f0.g)); mB*=0.0; }
  if(mKind>2.5){ vec3 bl=vec3(0.10,0.20,0.62); mF0=mix(mF0,bl,ptU[10].z)*ptU[10].w; mB=mix(mB,bl*1.1,ptU[10].z)*ptU[10].w; f0=mF0; }
  float extra=0.0; vec2 crown=vec2(0.0);
  if(mZone>1.5) ptTk=0.5;
  if(mZone>0.5&&mZone<1.5) ptTg=1.5;
  //
  if(mRole==9&&mZone<0.5) ptSun=1.0;
  PRE
  if(mFin==9){
    vec3 Tw=normalize(si.tangent); vec3 acc=vec3(0.0);
    vec3 b1=normalize(cross(Tw,V)), b2=cross(Tw,b1);
    for(int i=0;i<6;i++){ float an=(float(i)-2.5)*0.5; acc+=ptAround(reflect(-V,b2*cos(an)+b1*sin(an)),0.12); }
    float edge=smoothstep(0.7,0.95,si.localNormal.y);
    return ptTone(mix(fgF(0.6),vec3(0.72,0.75,0.8),0.5)*(acc/6.0*ptOpen(vec3(0,1,0))+ptE*0.25)*(0.35+1.1*edge)*ptU[6].x);
  }
  if(mZone<0.5&&G.y>0.8){
    //
    vec2 ax=vsA.zw, ay=vec2(-ax.y,ax.x); vec2 tl=vec2(0.0);
    if(vsOn) tl=(ax*clamp(vsQ.x/max(vsB.x,1.5),-1.2,1.2)+ay*clamp(vsQ.y/max(vsB.y,1.5),-1.2,1.2))*ptU[8].x*(gold?1.0:ptU[12].z);
    if(vsBandK>0.0) tl+=ptSd*(vsBand*vsBandK*ptU[8].y);
    tl+=crown;
    N=normalize(N+si.objToWorld*vec3(tl.x,0.0,tl.y));
  }
  float nv=dot(N,V); if(nv<0.04){N=normalize(N+V*(0.04-nv));nv=0.04;}
  vec3 T=normalize(s.anisoTangent-N*dot(N,s.anisoTangent)+1e-6);
  vec2 A=mA;
  if(vsKind>0.0){ N=normalize(N+cross(N,T)*(vsGrain*ptU[8].z)); f0*=clamp(1.0+vsGrain*0.12,0.6,1.4); }
  if(vsBandK>0.0) A=mix(A,vec2(0.035,0.1),vsBandK);
  ptRound=(mFin==4||mFin==5||mFin==7||mFin==8||mFin==11)&&mZone<0.5?1.0:ptU[12].x;
  if(mZone<0.5&&mFin!=0) A=sqrt(A*A+ptU[5].x*ptU[5].x);
  if(mKind<0.5) f0*=vec3(0.97,1.0,1.04);
  A=min(A+vec2(0.03)*saturate(mHaze+mFilm*0.5),vec2(1));
  float am=sqrt(A.x*A.y); vec2 dfg=envBrdf(nv,sqrt(am)); float Ess=max(dfg.x+dfg.y,0.3);
  vec3 ms=1.0+f0*(1.0/Ess-1.0);
  vec3 Fe=mKind>2.5?fgF(nv)*Ess:min((f0*dfg.x+dfg.y-mB*(nv*pow(1.0-nv,6.0)))*ms,vec3(1));
  if(gold) Fe=mix(Fe,f0*Ess*ms,0.6);
  float scat=mScat+0.4*mFilm+0.5*mScr+0.25*saturate(mHaze)+0.4*vsWear+extra+(mZone<0.5&&mFin!=0?ptU[6].y:0.0);
  float cav=mOcc*mix(1.0,mCav,ptU[11].y)*(1.0-0.5*mCutShade);
  if(vsBandK>0.0) cav*=(1.0-0.25*vsBandK*fgLine(0.5-abs(vsBand),0.015,vsAA))*(1.0+ptU[11].w*vsBand*vsBandK);
  vec3 col=ptShade(P,V,G,N,T,A,f0,Fe,ms,scat,cav)*pow(clamp(mGain,0.5,3.0),ptU[11].x);
  return ptTone(col);
}
`;

const DFIT_PRE = `
  if(vmdfitK==7){ vec3 R=reflect(-V,N); return ptTone(vec3(0.9,0.03,0.08)*(ptE+ptB)*3.0+ptAround(R,0.02)*(0.08+0.9*ptP5(1.0-saturate(dot(N,V))))*ptOpen(R)); }
  if(vmdfitK==1||vmdfitK==2){ f0*=mix(vec3(1.0),vec3(0.46,0.34,0.22),saturate(vmdfitM.y)); f0=mix(f0,vec3(0.04,0.03,0.02),smoothstep(0.08,0.45,vmdfitM.x)*0.95); }
  if(d3C==2.0||d3C==4.0){ G=normalize(si.geomNormal); N=G; }
  //
  if(vmdfitK==5||vmdfitK==6||vmdfitK==9){ ptKv=mix(ptKv,max(ptKv,ptOpen(vec3(0,1,0))),0.8); ptTk=min(ptTk,0.4); if(mZone<0.5) mA=max(mA,vec2(0.03,0.2)); }
  if(vmdfitK==5||vmdfitK==9) crown=si.localPos.xz/4.0*0.16;
  if(vmdfitK==6) crown=vec2((si.localPos.x-2.0)/3.0,si.localPos.z/2.5)*0.16;`;
const COCK_PRE = `
  float ck=saturate(vmcockcutM.z*1.3), cw=ck*saturate(vmcockcutM.y*1.2);
  f0*=mix(vec3(1.0),vec3(0.30,0.22,0.14)*(1.0-0.7*vmcockcutM.x),ck-cw); extra=1.2*cw;`;

const PARTS = `
vec3 materialLighting(in SurfaceInput si,inout Surface s,out vec3 diffuseOut){
  diffuseOut=vec3(0.0);
  vec3 P=si.worldPos,V=si.view,G=si.geomNormal,N=s.normal;
  ptFetch(P,G); ptFrom(P);
  float nv=dot(N,V); if(nv<0.04){N=normalize(N+V*(0.04-nv));nv=0.04;}
  vec3 T=normalize(s.anisoTangent-N*dot(N,s.anisoTangent)+1e-6);
  vec2 A=vmpA; float am=sqrt(A.x*A.y); vec2 dfg=envBrdf(nv,sqrt(am));
  vec3 f0=vmpF0, ms=1.0+f0*(1.0/max(dfg.x+dfg.y,0.3)-1.0), Fe=min((f0*dfg.x+dfg.y)*ms,vec3(1));
  vec3 col=ptShade(P,V,G,N,T,A,f0,Fe,ms,vmpScat*1.5+0.4*vmpScr+ptU[6].z,mix(1.0,vmpOcc,0.6))*ptU[11].z;
  if(vmpCut>0.0) col=mix(col,mix(col*0.3,vec3(0.30,0.29,0.27)*min(ptE,vec3(0.8))*mix(0.6,1.0,vmpOcc),saturate(vmpFill)),vmpCut*0.85);
  return ptTone(col);
}
`;

export function splice(src, name) {
  const end = src.indexOf('void initSurface');
  if (end < 0 || !src.includes('float fgD(')) return null;
  let body;
  if (/vmparts/.test(name)) {
    const a = src.indexOf('vec3 vmpWarm,');
    if (a < 0) return null;
    body = src.slice(0, a) + CORE + PARTS;
  } else {
    const a = src.indexOf('vec3 rtP;');
    if (a < 0) return null;
    let head = src.slice(0, a);
    head = head
      .replace('bool vsOn;', 'vec2 ptSd=vec2(1.0,0.0);\nbool vsOn;')
      .replace(/if\(share>=1\.0\)\{tilt=vec2\(0\.0\);grain=0\.0;\}/, '')
      .replace(
        /if\(share>=1\.0\)\{tilt=vec2\(0\.0\);grain=0\.0;tone=[^\n]*\n/,
        'if(striped){grain=0.0;tilt=vec2(0.0);}\n',
      )
      .replace(/vec2 sp2=vec2\(dot\(si\.localPos\.xz,sd\)/g, 'ptSd=sd;vec2 sp2=vec2(dot(si.localPos.xz,sd)');
    const pre = head.includes('vmdfitM') ? DFIT_PRE : head.includes('vmcockcutM') ? COCK_PRE : '';
    body = head + CORE + METAL.replace('PRE', pre);
  }
  return body + src.slice(end).replace('evFetch();', '');
}
