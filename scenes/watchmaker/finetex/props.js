import { pack, packAhead, canPack } from './pack.js';

const UNIT = 30,
  BINDING = 6,
  SIZE = 1024,
  LAYERS = 9,
  ROWS = 8;

const SPAN = [
  [64, 24],
  [64, 16],
  [96, 32],
  [32, 32],
  [32, 32],
  [128, 128],
  [64, 64],
  [64, 36],
  [128, 16],
];
const F = (x) => (Number.isInteger(x) ? x + '.0' : String(x));
const V2 = (a) => `vec2(${F(a[0])},${F(a[1])})`;

const GL = {};
if (typeof WebGL2RenderingContext === 'function') {
  const P = WebGL2RenderingContext.prototype;
  for (const k of [
    'getUniformLocation',
    'uniform1i',
    'getUniformBlockIndex',
    'uniformBlockBinding',
    'createBuffer',
    'bindBuffer',
    'bufferData',
    'bufferSubData',
    'bindBufferBase',
    'getParameter',
    'useProgram',
    'deleteBuffer',
  ])
    GL[k] = P[k];
}
const call = (gl, k, ...a) => (GL[k] || gl[k]).apply(gl, a);

const ctxs = new WeakMap();
function shared(gl) {
  let c = ctxs.get(gl);
  if (!c) {
    const ubo = call(gl, 'createBuffer');
    call(gl, 'bindBuffer', 0x8a11, ubo);
    call(gl, 'bufferData', 0x8a11, new Float32Array(ROWS * 4), 0x88e8);
    call(gl, 'bindBuffer', 0x8a11, null);
    call(gl, 'bindBufferBase', 0x8a11, BINDING, ubo);
    c = {
      ubo,
      unit: Math.min(UNIT, call(gl, 'getParameter', 0x8b4d) - 2),
      progs: new Set(),
      cfg: new Float32Array(ROWS * 4),
    };
    ctxs.set(gl, c);
  }
  return c;
}

const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n';
const VS =
  HEAD +
  'void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.0-1.0,0.0,1.0); }';

const GEN =
  HEAD +
  `
uniform int uLayer;
out vec4 o; //
const float TAU=6.2831853;
uint hu(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v.x^v.y^v.z; }
vec3 h3(vec2 c,float s){ uvec3 v=uvec3(ivec3(int(c.x)+4096,int(c.y)+4096,int(s))); uint a=hu(v),b=hu(v.zxy+a),d=hu(v.yzx+b); return vec3(uvec3(a,b,d)&0xFFFFu)/65535.0; }
float h1(float c,float s){ return h3(vec2(c,17.0),s).x; }
//
float vn(vec2 p,vec2 n,float s){ vec2 i=floor(p),f=p-i; f=f*f*(3.0-2.0*f);
  float a=h3(mod(i,n),s).x,b=h3(mod(i+vec2(1,0),n),s).x,c=h3(mod(i+vec2(0,1),n),s).x,d=h3(mod(i+1.0,n),s).x;
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float n1(float x,float n,float s){ float i=floor(x),f=x-i; f=f*f*(3.0-2.0*f); return mix(h1(mod(i,n),s),h1(mod(i+1.0,n),s),f); }
float fbm(vec2 t,vec2 n,float s){ return 0.55*vn(t*n,n,s)+0.3*vn(t*n*2.0,n*2.0,s+1.0)+0.15*vn(t*n*4.0,n*4.0,s+2.0); }
float sm(float a,float b,float x){ return smoothstep(a,b,x); }
float box(float x,float a,float b,float e){ return sm(a-e,a+e,x)*(1.0-sm(b-e,b+e,x)); }

//
vec3 turned(vec2 t){
  vec2 S=${V2(SPAN[0])}; vec2 p=t*S; float e=S.y/${F(SIZE)};
  const float NP=14.0; float W=S.y/NP;
  float y=p.y/W; float i=floor(y); float f=y-i;
  float cut0=(h1(mod(i,NP),3.0)-0.5)*0.7, cut1=(h1(mod(i+1.0,NP),3.0)-0.5)*0.7;
  if(f<cut0){ i-=1.0; cut1=cut0; cut0=(h1(mod(i,NP),3.0)-0.5)*0.7; }
  else if(f>1.0+cut1){ i+=1.0; cut0=cut1; cut1=(h1(mod(i+1.0,NP),3.0)-0.5)*0.7; }
  float id=mod(i,NP); vec3 r=h3(vec2(id,5.0),7.0);
  float w=(1.0+cut1-cut0)*W, l=(f-cut0)*W, u=l/w;
  float kind=mod(id+floor(id/7.0),2.0); //
  float amp=0.6+0.8*r.x;
  float lev=(kind<0.5?-0.13:0.13)*amp;
  //
  float ramp=(u-0.5)*(r.y<0.5?0.16:-0.16);
  float feed=kind<0.5?0.36:0.2; feed*=0.8+0.4*r.y;
  float nf=max(2.0,floor(w/feed+0.5)); float q=u*nf, qi=floor(q), qf=q-qi;
  vec3 g=h3(vec2(id*31.0+qi,9.0),11.0);
  float sc=4.0*(qf-0.5)*(qf-0.5);
  float along=n1(t.x*5.0+g.x*5.0,5.0,id*31.0+qi)-0.5;
  float along2=n1(t.x*3.0+r.z*3.0,3.0,id+400.0)-0.5;
  float deep=(kind<0.5?1.0:0.5)*(0.6+0.8*g.y);
  float hgt=sc*0.03*deep+(u-0.5)*0.02;
  float tone=lev+ramp+(g.z-0.5)*0.14*deep+(sc-0.33)*0.14*deep+along*0.10+along2*0.10;
  float rough=-lev*0.8+(sc-0.33)*0.2*deep;
  //
  bool major=r.z>0.6;
  float cutw=major?0.13:0.06, k=major?1.0:0.5;
  float groove=1.0-sm(cutw-e,cutw+e,l), lip=box(l,cutw,cutw+(major?0.14:0.08),e);
  tone+=(-0.45*groove+0.28*lip)*k; hgt+=-0.07*groove*k+0.015*lip*k;
  rough+=0.3*groove*k-0.2*lip;
  return vec3(tone,hgt,rough);
}

//
float streak(vec2 t,vec2 n,float s,float fill,out float tone){
  vec2 p=t*n; float row=floor(p.y); p.x+=h1(mod(row,n.y),s)*n.x;
  vec2 c=floor(p), f=p-c; vec3 r=h3(mod(c,n),s+1.0);
  float len=0.5+0.5*r.x, a=(1.0-len)*r.y;
  float u=(f.x-a)/len; float env=sm(0.0,0.2,u)*(1.0-sm(0.8,1.0,u))*step(r.z,fill);
  float wd=0.2+0.28*fract(r.x*7.3); float cy=0.5+(fract(r.y*5.1)-0.5)*(1.0-2.0*wd);
  float m=env*(1.0-sm(wd*0.55,wd,abs(f.y-cy)/max(0.4+0.6*env,0.01)));
  tone=fract(r.z*13.7)*2.0-1.0; return m;
}
vec3 brushed(vec2 t){
  float a,b,c,d;
  float m0=streak(t,vec2(2.0,8.0),17.0,1.0,d);     //
  float m1=streak(t,vec2(3.0,22.0),21.0,0.9,a);    //
  float m2=streak(t,vec2(6.0,64.0),31.0,0.85,b);   //
  float m3=streak(t,vec2(10.0,170.0),41.0,0.75,c); //
  float s0=sign(d)*(0.5+0.5*abs(d)), s1=sign(a)*(0.5+0.5*abs(a));
  float tone=m0*s0*0.12+m1*s1*0.16+m2*b*0.18+m3*c*0.16;
  float hgt=m0*s0*0.01+m1*s1*0.012+m2*b*0.012+m3*c*0.006;
  return vec3(tone,hgt,-tone*0.8);
}

//
float woodR(vec2 t){
  vec2 S=${V2(SPAN[2])};
  float warp=fbm(t,vec2(2.0,2.0),61.0)-0.5;
  float fine=vn(t*vec2(6.0,8.0),vec2(6.0,8.0),65.0)-0.5;
  float yy=t.y+0.04*sin(TAU*t.x)+warp*0.06;
  float ac=(0.5-0.5*cos(TAU*yy))*S.y*0.62;
  float rise=12.0+3.2*sin(TAU*t.x+0.5)+1.0*sin(TAU*2.0*t.x+1.3)+warp*2.5;
  return sqrt(ac*ac*1.3+rise*rise)+fine*0.2;
}
vec3 wood(vec2 t){
  vec2 S=${V2(SPAN[2])};
  float rr=woodR(t);
  float x=rr/2.6; x+=0.55*sin(x*0.9)+0.35*sin(x*0.41+2.0);
  float i=floor(x), f=x-i; vec3 r=h3(vec2(i,3.0),71.0);
  float lw=0.5+0.3*r.x;
  float late=sm(lw-0.2,lw+0.15,f)*(1.0-sm(0.93,1.0,f));
  float edge=sm(0.86,0.95,f)*(1.0-sm(0.965,1.0,f));
  float early=1.0-sm(0.02,0.45,f);
  //
  float zx=x/3.2; float zi=floor(zx), zf=zx-zi;
  float zone=sm(0.0,0.12,zf)*(1.0-sm(0.38+0.2*h1(zi,74.0),0.55+0.2*h1(zi,74.0),zf));
  float run=(0.45-zone)*0.9+(n1(x/5.0,512.0,73.0)-0.5)*0.5;
  float streak=sm(0.62,0.8,n1(x*0.8,512.0,75.0))*(0.5+0.5*vn(vec2(t.x*3.0,zi),vec2(3.0,4096.0),76.0));
  float yr=r.y-0.5;
  //
  float fy=t.y*S.y+0.25*(rr-16.0);
  float fib=vn(vec2(t.x*9.0,fy*5.0),vec2(9.0,160.0),81.0)-0.5;
  float fib2=vn(vec2(t.x*24.0,fy*12.0),vec2(24.0,384.0),82.0)-0.5;
  float fib3=vn(vec2(t.x*4.0,rr*1.6),vec2(4.0,4096.0),83.0)-0.5;
  float pore=0.0, pore2=0.0;
  for(int k=0;k<2;k++){
    float fk=float(k); vec2 n=vec2(48.0+fk*24.0,128.0+fk*48.0);
    vec2 vq=vec2(t.x,fy/S.y)*n+fk*0.37; float vr=floor(vq.y); vq.x+=h1(mod(vr,n.y),91.0+fk)*9.0;
    vec2 vc=floor(vq), vf=vq-vc; vec3 vh=h3(mod(vc,n),92.0+fk*3.0);
    float vl=0.35+0.6*vh.x, vu=(vf.x-(1.0-vl)*vh.y)/vl;
    float env=sqrt(max(sin(3.14159*clamp(vu,0.0,1.0)),0.0));
    float vw=(0.2+0.14*fract(vh.x*9.1))*env;
    float cy=0.5+(fract(vh.y*7.7)-0.5)*0.2;
    float m=step(vh.z,0.04+0.5*early+0.3*zone)*(1.0-sm(vw*0.6,vw+0.1,abs(vf.y-cy)))*step(0.001,env);
    if(k==0) pore2=m; else pore=max(pore,m);
  }
  pore=max(pore,pore2*0.9);
  float rib=sin(TAU*(t.y*4.0)+run*3.0+0.8*sin(TAU*t.x));
  float zk=0.6+0.9*zone;
  float tone=-0.30*late*(0.6+0.8*r.z)*zk-0.28*edge*zk+0.08*early+yr*0.14+run*0.36-0.2*streak+fib*0.10+fib2*0.07+fib3*0.12-0.24*pore+0.04*rib;
  float hgt=0.03*late*zk-0.03*pore+fib*0.008+fib2*0.004+0.03*zone;
  float rough=0.4*pore-0.15*late+fib*0.2+0.3*zone;
  return vec3(tone,hgt,rough);
}

//
vec4 cells(vec2 p,vec2 n,float s,float j){
  vec2 i=floor(p),f=p-i; float d1=9.0; vec2 best=vec2(0),bv=vec2(0);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y); vec3 r=h3(mod(i+o,n),s); vec2 d=o+0.5+(r.xy-0.5)*j-f; float q=dot(d,d);
    if(q<d1){d1=q;best=d;bv=vec2(r.z,fract(r.x*7.13+r.y*3.1));} }
  float w=9.0;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y); vec3 r=h3(mod(i+o,n),s); vec2 d=o+0.5+(r.xy-0.5)*j-f; vec2 e=d-best;
    if(dot(e,e)>1e-4) w=min(w,dot(0.5*(d+best),normalize(e))); }
  return vec4(w,sqrt(d1),bv);
}

//
vec2 furrows(vec2 t,float n,float s,float ang,float spread,float len,float wd,float fill){
  vec2 p=t*n, i=floor(p); vec2 acc=vec2(0.0);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 c=i+vec2(x,y), m=mod(c,n); vec3 r=h3(m,s), r2=h3(m,s+1.0);
    if(r2.z>fill) continue;
    vec2 d=p-(c+r.xy); float a=ang+(r.z-0.5)*spread; vec2 ax=vec2(cos(a),sin(a));
    vec2 q=vec2(dot(d,ax),dot(d,vec2(-ax.y,ax.x)));
    float L=len*(0.5+0.5*r2.x); float u=q.x/L; if(abs(u)>=1.0) continue;
    float env=1.0-u*u;
    float v=q.y-(r2.y-0.5)*0.8*q.x*q.x;
    float w=wd*(0.6+0.8*fract(r.x*7.1))*sqrt(env);
    float k=0.5+0.5*fract(r.y*5.3);
    acc.x=max(acc.x,(1.0-sm(w*0.3,w+0.03,abs(v)))*env*k);
    float lq=(abs(v)-w*2.5)/(w*2.0+0.02); acc.y=max(acc.y,exp(-lq*lq)*env*k);
  }
  return acc;
}

//
float creases(vec2 t,float n,float s,float fill,float count,float ang,float spread,float gap0,out float lip){
  vec2 p=t*n, i=floor(p); float acc=0.0; lip=0.0;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 c=i+vec2(x,y), m=mod(c,n); vec3 r=h3(m,s); if(r.z>fill) continue;
    vec3 r2=h3(m,s+1.0);
    vec2 d=p-(c+0.5+(r.xy-0.5)*0.6); float a=ang+(r2.x-0.5)*spread; vec2 ax=vec2(cos(a),sin(a));
    vec2 q=vec2(dot(d,ax),dot(d,vec2(-ax.y,ax.x)));
    if(dot(q,q)>0.8) continue;
    q.y-=(r2.z-0.5)*1.3*q.x*q.x;
    float gap=gap0*(0.8+0.6*r2.y);
    float k0=floor(q.y/gap+0.5);
    for(int j=-1;j<=1;j++){
      float k=k0+float(j); if(abs(k)>count*0.5) continue;
      vec3 r3=h3(m*7.0+vec2(k+8.0,0.0),s+2.0);
      if(fract(r3.z*9.7)>0.85) continue;
      float L=(0.15+0.45*r3.x)*(1.0-abs(k)/(count*0.5+1.5)); float u=(q.x-(r3.y-0.5)*0.45)/L;
      if(abs(u)>1.0) continue;
      float env=sqrt(1.0-u*u);
      float v=q.y-k*gap-(r3.z-0.5)*gap*0.8-q.x*(fract(r3.x*5.3)-0.5)*0.3-gap*0.25*sin(q.x*7.0+r3.z*6.0)-gap*0.08*sin(q.x*23.0+r3.x*9.0);
      float wd=gap*(0.1+0.12*r3.y)*env;
      float dep=0.55+0.45*fract(r3.y*3.9);
      acc=max(acc,(1.0-sm(wd*0.2,wd+0.002,abs(v)))*env*dep);
      float lq=(abs(v)-wd*2.4)/(gap*0.25); lip=max(lip,exp(-lq*lq)*env*dep);
      //
      float fk=v-max(u-0.1,0.0)*L*0.5*sign(r3.x-0.5);
      if(r3.z>0.55&&u>0.1) acc=max(acc,(1.0-sm(wd*0.1,wd*0.6+0.002,abs(fk)))*env*dep*0.8);
    }
  }
  return acc;
}

//
vec3 hide(vec2 t){
  vec2 w=vec2(fbm(t,vec2(4.0),111.0),fbm(t,vec2(4.0),115.0))-0.5;
  vec2 w2=vec2(vn(t*24.0,vec2(24.0),119.0),vn(t*24.0,vec2(24.0),120.0))-0.5;
  vec2 w3=vec2(vn(t*80.0,vec2(80.0),117.0),vn(t*80.0,vec2(80.0),118.0))-0.5;
  vec2 q=t+w*0.08+w2*0.012+w3*0.0025;
  vec2 na=vec2(30.0,44.0), nb=vec2(13.0,20.0);
  vec4 a=cells(q*na,na,121.0,1.0);   //
  vec4 b=cells(q*nb,nb,122.0,1.0);   //
  vec4 c=cells(q*vec2(130.0),vec2(130.0),123.0,1.0);
  float depth=0.3+0.7*sm(0.35,0.65,fbm(t,vec2(4.0),126.0));
  float dome=sm(0.0,0.45,a.x)*(1.0-0.3*a.y);
  float wall=(1.0-sm(0.0,0.14,a.x))*depth*(0.5+0.5*a.w);
  float swell=sm(0.0,0.55,b.x);
  float brk=(1.0-sm(0.0,0.07,b.x))*sm(0.5,0.72,vn(t*9.0,vec2(9.0),125.0));
  vec2 f1=furrows(t+w*0.05,12.0,127.0,0.3,0.6,1.0,0.06,0.55);
  vec2 f2=furrows(t+w*0.05,14.0,129.0,-0.5,0.6,0.9,0.06,0.3);
  vec2 f3=furrows(t+w*0.06,5.0,135.0,0.25,0.7,1.0,0.03,0.45);
  float pit=step(0.6,c.z)*(1.0-sm(0.1,0.32,c.y))*sm(0.1,0.3,a.x);
  float lip; float cr=creases(t,3.0,131.0,0.35,4.0,1.5708,1.4,0.1,lip);
  float fur=max(f1.x,f2.x*0.8);
  float tone=0.16*(dome-0.5)*depth-0.22*wall+(a.z-0.5)*0.10-0.18*brk+(b.z-0.5)*0.10*swell-0.2*pit-0.18*fur-0.24*f3.x+0.06*f3.y-0.32*cr+0.10*lip;
  float hgt=0.08*dome*(0.5+0.5*depth)*(0.7+0.6*a.w)-0.04*brk+0.05*swell-0.02*pit-0.035*fur+0.01*f1.y-0.06*f3.x+0.025*f3.y-0.09*cr+0.035*lip;
  float rough=0.35*wall-0.3*dome+0.4*cr+0.3*pit+0.3*fur;
  return vec3(tone,hgt,rough);
}

//
vec3 nap(vec2 t){
  float drift=fbm(t,vec2(3.0),141.0);
  float tone=0.0,hgt=0.0;
  for(int k=0;k<3;k++){
    float fk=float(k); vec2 n=vec2(30.0+fk*22.0);
    vec2 p=t*n+fk*0.37, i=floor(p);
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
      vec2 c=i+vec2(x,y); vec3 r=h3(mod(c,n),151.0+fk);
      vec2 d=p-(c+r.xy);
      float a=0.6+(drift-0.5)*4.0+(r.z-0.5)*1.5+fk*0.6;
      vec2 ax=vec2(cos(a),sin(a)); vec2 q=vec2(dot(d,ax),dot(d,vec2(-ax.y,ax.x)));
      q.y+=0.7*q.x*q.x*(r.x-0.5);
      float L=0.7+0.5*r.y; float u=q.x/L;
      float m=(1.0-sm(0.5,1.0,abs(u)))*(1.0-sm(0.08,max(0.24-0.14*abs(u),0.1),abs(q.y)));
      float v=(fract(r.z*7.7)-0.5)*2.0;
      tone+=m*v*0.11; hgt+=m*0.018;
    }
  }
  vec4 c=cells(t*12.0+(drift-0.5)*2.5,vec2(12.0),161.0,1.0);
  float tuft=1.0-sm(0.1,0.8,c.y);
  tone+=0.12*(tuft-0.5)+(c.z-0.5)*0.12*tuft+(drift-0.5)*0.25;
  hgt+=0.05*tuft;
  return vec3(tone,hgt,-tone*0.5);
}

//
float drag(vec2 q,vec2 rad,vec2 m,float rows,float fill,float s){
  float y=q.y*rows; float ri=floor(y), rf=y-ri; vec3 h=h3(m*13.0+vec2(ri+128.0,3.0),s);
  float prof=max(1.0-0.8*abs(q.y)/rad.y,0.15);
  float L=rad.x*(0.3+0.9*h.x)*prof; float u=(q.x-(h.y-0.5)*rad.x*1.1)/max(L,0.01);
  float env=sqrt(max(1.0-u*u,0.0));
  float wd=0.15+0.3*fract(h.x*7.3);
  return step(h.z,fill)*env*(1.0-sm(wd*0.3*env,wd*env+0.08,abs(rf-0.5)));
}

//
vec3 wear(vec2 t){
  float brk=fbm(t,vec2(8.0),175.0);
  float tone=0.0,hgt=0.0,rough=0.0;
  const float N=4.0; vec2 p=t*N, i=floor(p);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 c=i+vec2(x,y), m=mod(c,N); vec3 r=h3(m,181.0), r2=h3(m,182.0);
    if(r.z>0.75) continue;
    vec2 d=p-(c+0.5+(r.xy-0.5)*0.5); float a=(r2.x-0.5)*1.4; vec2 ax=vec2(cos(a),sin(a));
    vec2 q=vec2(dot(d,ax),dot(d,vec2(-ax.y,ax.x)));
    vec2 rad=vec2(0.5+0.25*r2.y,0.24+0.12*r2.z);
    q.y+=0.8*q.x*q.x*(r.x-0.5);
    if(abs(q.x)>rad.x*1.8||abs(q.y)>rad.y*1.8) continue;
    float e=length(q/rad)+(brk-0.5)*0.5;
    float pat=1.0-sm(0.35,1.1,e);
    vec2 qq=q+vec2(0.0,(brk-0.5)*0.05);
    float broad=drag(qq,rad,m,12.0,0.75,184.0);
    float fine=drag(qq,rad,m,50.0,0.5,183.0);
    if(r.z<0.5){ //
      float k=pat*(0.75+0.25*broad);
      tone-=0.4*k; rough-=0.8*k; hgt-=0.03*k;
    } else { //
      tone+=0.08*pat+0.14*broad+0.06*fine*pat; rough+=0.1*pat; hgt-=0.02*fine+0.02*broad;
    }
  }
  float lip; float cr=creases(t,4.0,191.0,0.6,5.0,1.5708,1.2,0.1,lip);
  tone+=-0.6*cr+0.08*lip; hgt+=-0.16*cr+0.08*lip; rough+=0.2*cr;
  return vec3(tone,hgt,rough);
}

//
vec3 stroked(vec2 t){
  float brk=fbm(t,vec2(14.0),201.0);
  float tone=0.0,hgt=0.0,rough=0.0;
  const float N=5.0; vec2 p=t*N, i=floor(p);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 c=i+vec2(x,y), m=mod(c,N); vec3 r=h3(m,211.0), r2=h3(m,212.0);
    if(r.z>0.7) continue;
    vec2 d=p-(c+0.5+(r.xy-0.5)*0.5); float a=0.4+(r2.x-0.5)*1.6; vec2 ax=vec2(cos(a),sin(a));
    vec2 q=vec2(dot(d,ax),dot(d,vec2(-ax.y,ax.x)));
    q.y+=1.0*q.x*q.x*(r.x-0.5);
    vec2 rad=vec2(0.45+0.3*r2.y,0.16+0.12*r2.z);
    if(abs(q.x)>rad.x*1.8||abs(q.y)>rad.y*1.8) continue;
    float comb=n1(q.y*45.0+r.y*50.0,512.0,213.0);
    float u=q.x/rad.x;
    float e=length(vec2(max(abs(u)-0.35,0.0)/0.65,q.y/rad.y))+(brk-0.5)*0.7+(comb-0.5)*0.5;
    float mk=1.0-sm(0.5,1.1,e);
    float lines=drag(q,rad,m,40.0,0.7,214.0);
    float sg=r.z<0.35?0.8:-1.0;
    tone+=sg*(mk*(0.24+0.12*comb)+0.08*lines); hgt-=0.08*mk; rough-=0.5*mk*step(sg,0.0);
  }
  return vec3(tone,hgt,rough);
}

//
vec3 zones(vec2 t){
  vec2 S=${V2(SPAN[7])}; vec2 p=t*S; float e=S.y/${F(SIZE)}*1.5;
  const float NP=6.0; float W=S.y/NP;
  float y=p.y/W; float i=floor(y), f=y-i;
  vec3 r=h3(vec2(mod(i,NP),3.0),301.0);
  float a=0.08+0.2*r.x, b=a+0.3+0.22*r.y; //
  float l=f*W, A=a*W, B=b*W;
  float sat=box(l,A,B,e);
  float n=3.0+floor(r.z*3.0); float u=(l-A)/(B-A)*n, uf=fract(u);
  float rib=sat*(0.5-0.5*cos(TAU*uf));
  float cut=max(1.0-sm(0.16,0.16+e*2.0,abs(l-A)),1.0-sm(0.12,0.12+e*2.0,abs(l-B)));
  float lip=box(l,A-0.75,A-0.2,e);
  //
  float pl=fract(f-b)/(1.0-(b-a));
  float crown=(1.0-sat)*sin(3.14159*clamp(pl,0.0,1.0));
  float along=n1(t.x*2.0+r.z*2.0,2.0,mod(i,NP)+310.0)-0.5;
  float tone=-0.30*sat-0.16*rib+0.16*crown-0.35*cut+0.3*lip+along*0.12*sat;
  float hgt=-0.08*sat-0.05*rib-0.1*cut+0.06*crown;
  return vec3(tone,hgt,0.6*sat-0.3*crown);
}

//
vec3 ground(vec2 t){
  vec2 S=${V2(SPAN[8])}; vec2 p=t*S; float e=0.06;
  const float NP=2.0; float W=S.x/NP;
  float x=p.x/W, i=floor(x), l=(x-i)*W; vec3 r=h3(vec2(mod(i,NP),8.0),321.0);
  float g0=6.0+6.0*r.x, g1=g0+16.0;
  float grip=box(l,g0,g1,e);
  //
  float blk=fract((l-g0)/5.33); float inb=box(blk,0.08,0.78,0.02)*grip;
  float cc=0.5+0.5*cos(TAU*(l-g0)/1.05);
  float stop=max(box(l,g1+2.0,g1+2.8,e),box(l,g1+4.2,g1+5.0,e));
  float stop2=box(l,g0-3.0,g0-2.2,e);
  //
  float fy=p.y/4.0; float fi=floor(fy), ff=fy-fi;
  float side=mod(fi,2.0)*2.0-1.0;
  float facet=side*(0.55+0.45*(ff-0.5)*side*2.0);
  float ridge=1.0-sm(0.1,0.3,min(ff,1.0-ff)*4.0);
  float calm=1.0-grip;
  float tone=-0.22*grip-0.28*inb*(0.4+0.6*cc)+0.30*facet*calm-0.2*ridge*calm-0.5*(stop+stop2);
  float hgt=-0.06*grip-0.08*inb*cc+0.1*ff*calm*(side>0.0?1.0:-1.0);
  return vec3(tone,hgt,0.6*grip);
}

void main(){
  vec2 t=gl_FragCoord.xy/${F(SIZE)}; vec3 d;
  if(uLayer==0) d=turned(t); else if(uLayer==1) d=brushed(t); else if(uLayer==2) d=wood(t);
  else if(uLayer==3) d=hide(t); else if(uLayer==4) d=nap(t); else if(uLayer==5) d=wear(t); else if(uLayer==6) d=stroked(t); else if(uLayer==7) d=zones(t); else d=ground(t);
  o=vec4(d,0.0);
}`;

const RES =
  HEAD +
  `
uniform sampler2D uSrc; uniform vec4 uK; //
out vec4 o;
const int N=${SIZE};
vec4 at(ivec2 i){ return texelFetch(uSrc,(i+N)%N,0); }
void main(){
  ivec2 i=ivec2(gl_FragCoord.xy); vec4 c=at(i);
  if(uK.w<0.5){
    vec2 g=vec2(at(i+ivec2(1,0)).y-at(i-ivec2(1,0)).y,at(i+ivec2(0,1)).y-at(i-ivec2(0,1)).y)/(2.0*uK.xy);
    o=vec4(c.x,clamp(-g*uK.z,-0.95,0.95),clamp(c.z,-0.95,0.95));
  } else {
    vec4 m=texelFetch(uSrc,ivec2(0),${Math.log2(SIZE)});
    o=clamp((c-m)*0.5+128.0/255.0,0.0,1.0);
  }
}`;

const DECL = `
uniform highp sampler2DArray ftPTex;
layout(std140) uniform FtBlockP{ vec4 ftPC; vec4 ftPG; vec4 ftPT; vec4 ftPU; vec4 ftPX[4]; };
//
vec4 ftPCalm(sampler2D t,vec2 uv,float k){ vec4 a=texture(t,uv); if(ftPC.x<0.5) return a; return mix(a,textureLod(t,uv,7.0),k*min(ftPC.w,1.0)); }
`;
const COMMON = `vec3 ftPGain=vec3(1.0);
const float FTPZ=128.0/255.0;
vec4 ftPGet(float l,vec2 uv,vec2 dx,vec2 dy){ vec4 v=textureGrad(ftPTex,vec3(uv,l),dx,dy); if(ftPC.y>0.0) v=vec4(v.xy,textureGrad(ftPTex,vec3(uv,l+ftPC.y),dx,dy).xy); return (v-FTPZ)*2.0; }
float ftPVis(float pitch,float fp){ return 1.0-smoothstep(0.22,0.5,fp/pitch); }
//
float ftPLine(float d,float w,float fp){ float e=max(fp*0.6,1e-4); return (1.0-smoothstep(w-e,w+e,abs(d)))*min(1.0,w/e); }
//
float ftPBand(float x,float a,float b,float fp){ float e=max(fp*0.6,0.02); return smoothstep(a-e,a+e,x)*(1.0-smoothstep(b-e,b+e,x)); }
//
float ftPMid(float fp){ return ftPU.w*mix(0.8,1.5,smoothstep(0.03,0.12,fp)); }
`;

const FRAME = `
void ftPFrame(vec3 N,vec3 px,vec3 py,vec2 dx,vec2 dy,out vec3 T,out vec3 B){
  vec3 a=cross(py,N),b=cross(N,px); T=a*dx.x+b*dy.x; B=a*dx.y+b*dy.y;
  float m=max(dot(T,T),dot(B,B)); float k=m>1e-30?inversesqrt(m):0.0; T*=k; B*=k;
}
//
vec4 ftPRing(float l,vec2 q,vec2 dx,vec2 dy,vec2 span,float turns,vec2 off){
  float r=max(length(q),1e-3); vec2 rd=q/r, td=vec2(-rd.y,rd.x);
  float a=atan(q.y,q.x)*0.15915494;
  vec2 k=vec2(turns/(6.2831853*r),1.0/span.y);
  vec2 uv=vec2(a*turns,r*k.y)+off;
  return ftPGet(l,uv,vec2(dot(dx,td),dot(dx,rd))*k,vec2(dot(dy,td),dot(dy,rd))*k);
}
void ftPPut(inout Surface s,vec3 N,vec3 tilt,vec3 tone,float rough,float relief){
  vec3 K=normalize(uFx[0].xyz+vec3(0.0,0.35,0.0));
  float sh=dot(tilt,K-N*dot(N,K)*0.5)*relief;
  ftPGain=max(tone*(1.0+sh),vec3(0.15));
  s.normal=normalize(s.normal+tilt);
  s.roughness=clamp(s.roughness+rough,0.06,1.0);
}
`;

const SP = SPAN.map(V2);
const BENCH = `
//
vec4 ftPTwo(float l,vec2 uv,vec2 dx,vec2 dy,vec2 sp,vec2 off,float wide,float ratio){
  vec4 a=wide<1.0?ftPGet(l,uv/sp+off,dx/sp,dy/sp):vec4(0.0);
  if(wide<=0.0) return a;
  vec2 s2=sp*ratio; vec4 b=ftPGet(l,uv/s2+off.yx,dx/s2,dy/s2);
  return mix(a,b,wide)*inversesqrt(wide*wide+(1.0-wide)*(1.0-wide));
}
//
float ftPFan(vec3 C,vec3 V,float turn){
  vec3 H=normalize(normalize(uFx[0].xyz+vec3(0.0,0.3,0.0))+V);
  vec2 h=normalize(H.xz+vec2(1e-4)), c=normalize(C.xz+vec2(1e-4));
  h=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*h;
  float k=dot(c,h); return 2.0*k*k-1.0;
}
void ftPApply(in SurfaceInput si,inout Surface s){
  if(ftPC.x<0.5) return;
  vec2 uv=si.uv, dx=dFdx(uv), dy=dFdy(uv); vec3 px=dFdx(si.worldPos), py=dFdy(si.worldPos);
  int id=int(si.uv2.x+0.5);
  if(id==0||id==10||(id>=12&&id<=15)||id>=18&&id<=20) return;
  float lx=length(dx), ly=length(dy);
  float fp=max(max(min(lx,ly),max(lx,ly)*0.25),1e-4);
  //
  float det=abs(dx.x*dy.y-dx.y*dy.x), area=length(cross(px,py));
  float ok=smoothstep(0.05,0.2,det/max(area,1e-12));
  float far=(1.0-smoothstep(2.0,4.0,fp))*ok;
  if(far<=0.0) return;
  vec4 W=vTangentW; float edge=clamp(W.x,0.0,1.0), pol=W.z, base=W.w;
  float seed=si.uv2.y; vec2 off=fract(seed*vec2(0.618,0.3771)+0.13);
  vec3 N=si.geomNormal, T, B; ftPFrame(N,px,py,dx,dy,T,B);
  //
  float mid=smoothstep(0.05,0.22,fp);
  float K=ftPC.w*far*mix(1.0,ftPU.z,mid);
  float M=ftPC.w*far*ftPMid(fp);
  float wide=smoothstep(0.3,0.6,fp), wider=smoothstep(0.35,0.7,fp);
  vec3 tone=vec3(1.0), tilt=vec3(0.0); float rough=0.0, relief=1.0;
  if(id==1){
    vec2 sp=${SP[2]}*(pol>0.65?0.75:1.15); //
    //
    float wfar=smoothstep(0.3,0.5,fp);
    vec4 d=wfar<1.0?ftPGet(2.0,uv/sp+off,dx/sp,dy/sp):vec4(0.0);
    if(wfar>0.0){
      vec2 s2=sp*vec2(6.0,1.6), s3=${SP[1]}*vec2(4.0,5.0);
      vec4 e=ftPGet(2.0,uv/s2+off.yx,dx/s2*1.3,dy/s2*1.3), g=ftPGet(1.0,uv/s3+off,dx/s3,dy/s3);
      e=vec4(e.x*0.45+g.x*1.6,e.yz*0.4+g.yz*0.5,e.w*0.5);
      d=mix(d,e,wfar)*inversesqrt(wfar*wfar+(1.0-wfar)*(1.0-wfar)); }
    float k=K*ftPG.y*mix(0.8,1.0,min(ftPU.w,1.0))*mix(pol>0.65?0.75:0.9,1.0,mid)*mix(1.0,0.6,wfar);
    float tx=d.x*k; tx=mix(tx,tx/(1.0+abs(tx)*1.5),wfar);
    tone=1.0+tx*vec3(0.85,1.0,1.15)+ftPT.y*far;
    tilt=(T*d.y+B*d.z)*k; rough=d.w*0.2*k; relief=1.2;
  } else if(id==11){
    vec2 sw=${SP[5]}*0.8;
    vec4 d=ftPTwo(3.0,uv,dx,dy,${SP[3]},off,wide*0.7,3.0), w=ftPTwo(5.0,uv,dx,dy,sw,off.yx,wider,2.2);
    float k=K*ftPG.z, m=M*ftPG.z*1.5;
    float rub=clamp(-w.w*1.6,0.0,1.0);
    float g=1.0-0.6*rub;
    //
    float worn=edge*clamp(0.5+w.x*4.0+d.x*3.0,0.0,1.0);
    float t=d.x*1.2*g*k+w.x*m*(1.0+0.7*wider)+worn*0.15*k;
    //
    t=max(t,-0.6);
    tone=(1.0+t*(t<0.0?vec3(0.85,1.02,1.25):vec3(1.1,1.0,0.85)))+ftPT.z*far;
    tilt=(T*(d.y*g*k+w.y*0.7*m)+B*(d.z*g*k+w.z*0.7*m)); rough=d.w*0.12*g*k+max(w.w,-0.8)*0.08*min(m,1.5); relief=0.9;
  } else if(id==21){ //
    vec2 sp=${SP[3]}, sw=${SP[5]};
    vec4 d=ftPGet(3.0,uv/sp+off,dx/sp,dy/sp), w=ftPGet(5.0,uv/sw+off.yx,dx/sw,dy/sw);
    float k=K*ftPG.z*0.5;
    tone=vec3(1.0+d.x*k+w.x*M*ftPG.z);
    tilt=(T*d.y+B*d.z)*k; rough=w.w*0.25*k; relief=1.2;
  } else if(id==8||id==9){
    vec2 sw=${SP[6]};
    vec4 d=ftPTwo(4.0,uv,dx,dy,${SP[4]},off,wide*0.8,3.0), w=ftPTwo(6.0,uv,dx,dy,sw,off.yx,wider,2.5);
    float k=K*ftPG.z, m=M*ftPG.z*1.5;
    float rub=clamp(-w.w*1.6,0.0,1.0), g=1.0-0.6*rub;
    float t=d.x*1.3*g*k+w.x*m*(1.0+0.5*wider);
    tone=(1.0+t*vec3(0.95,1.05,0.95))-0.025*m+ftPT.z*far;
    tilt=(T*(d.y*g*k+w.y*0.6*m)+B*(d.z*g*k+w.z*0.6*m)); rough=w.w*0.1*k; relief=1.2;
  } else {
    float k=K*ftPG.x, m=M*ftPG.x; vec2 sp=${SP[0]};
    vec4 d=vec4(0.0), z=vec4(0.0); vec3 A=T, C=B; float satin=0.0;
    bool lid=id==2&&abs(base-0.55)<0.004&&abs(pol-0.6)<0.004;
    bool rim=id==2&&abs(base-0.26)<0.004&&abs(pol-0.8)<0.004&&max(abs(uv.x),abs(uv.y))<40.0;
    vec2 hc=si.worldPos.xz-ftPX[2].xy;
    bool body=id==2&&abs(base-0.36)<0.004&&abs(pol-0.5)<0.004&&abs(seed-ftPX[2].z)<0.5&&length(hc)<24.0;
    if(body){ //
      float r=length(hc); vec2 rd=hc/max(r,0.1), td=vec2(-rd.y,rd.x);
      float y=si.worldPos.y+(22.0-r)*step(7.0,si.worldPos.y);
      float a=atan(hc.y,hc.x)*0.15915494;
      vec2 gx=vec2(dot(px.xz,td)/138.0,(px.y-dot(px.xz,rd))/sp.y), gy=vec2(dot(py.xz,td)/138.0,(py.y-dot(py.xz,rd))/sp.y);
      d=ftPGet(0.0,vec2(a,y/sp.y),gx,gy)*0.7;
      //
      float band=ftPBand(si.worldPos.y,4.3,6.9,fp)*step(20.5,r);
      float fl=a*48.0, ff=fract(fl)-0.5, fv=ftPVis(2.9,fp);
      float flute=(ff*1.3-0.5*ftPLine((0.5-abs(ff))*2.9,0.25,fp))*fv;
      float cut=ftPLine(si.worldPos.y-4.1,0.22,fp)+ftPLine(si.worldPos.y-7.1,0.22,fp);
      float top=ftPBand(r,19.6,20.6,fp)*step(8.5,si.worldPos.y);
      z=vec4(band*(flute-0.12)-0.5*cut-0.35*top+0.14,ff*0.5*fv*band,0.0,0.5*band+0.4*top-0.2);
      A=vec3(td.x,0.0,td.y); C=vec3(0,1,0);
    } else if(id==5||id==7||lid||rim){
      vec2 q=uv, qx=dx, qy=dy; vec3 QT=T, QB=B;
      if(lid){
        vec3 o=si.worldPos-ftPX[0].xyz, n=ftPX[1].xyz, ax=normalize(cross(n,vec3(0,1,0))), ay=cross(n,ax);
        q=vec2(dot(o,ax),dot(o,ay)); qx=vec2(dot(px,ax),dot(px,ay)); qy=vec2(dot(py,ax),dot(py,ay)); QT=ax; QB=ay;
        if(length(o)>30.0) return;
      }
      float r=max(length(q),0.05); vec2 rd=q/r, td=vec2(-rd.y,rd.x);
      float a=atan(q.y,q.x)*0.15915494;
      A=QT*td.x+QB*td.y; C=QT*rd.x+QB*rd.y;
      float fan=ftPFan(C,si.view,(off.x-0.5)*1.2)*smoothstep(0.5,2.0,r);
      if(id==7){ //
        vec2 bs=${SP[1]};
        vec2 kk=vec2(1.0/bs.x,4.0/(6.2831853*r));
        vec4 e=ftPGet(1.0,vec2(r*kk.x,a*4.0)+off,vec2(dot(qx,rd),dot(qx,td))*kk,vec2(dot(qy,rd),dot(qy,td))*kk);
        d=vec4(e.x*1.5,e.z,e.y,e.w)*smoothstep(0.3,1.5,r);
        float sec=a*12.0+off.y, sv=ftPVis(max(r*0.52,0.5),fp)*smoothstep(1.0,2.5,r);
        float sw=sin(sec*6.2831853);
        z=vec4(sw*0.22*sv+fan*0.32,sw*0.15*sv,0.0,sw*0.2*sv);
      } else {
        d=ftPRing(0.0,q,qx,qy,sp*vec2(1.0,lid?1.0:0.8),1.0,off);
        if(rim){ d*=0.5; z.x=fan*0.3; }
        if(lid){ //
          float band=smoothstep(9.4,9.6,r)*(1.0-smoothstep(15.4,15.6,r));
          float gap=abs(0.5-abs(a));
          band*=smoothstep(0.068,0.072,gap);
          float row=(r-9.5)/1.0, ri=floor(row), rf=row-ri-0.5;
          float u=a*72.0+0.5*mod(ri,2.0)+rf*0.5*(mod(ri,2.0)*2.0-1.0);
          float ph=fract(u)-0.5;
          float vis=ftPVis(1.0,fp)*band;
          float g=ph*1.6*(1.0-4.0*rf*rf);
          float sep=ftPLine(0.5-abs(rf),0.06,fp)*band;
          d.x=d.x*(1.0-0.6*band)+(g*0.55*vis-0.3*sep+0.036*band)*0.420+0.03;
          d.yz=mix(d.yz,vec2(g*0.8,rf*0.6)*vis*0.420,band);
          d.w=mix(d.w,g*0.5*vis*0.420,band);
          //
          float rib=ftPBand(r,12.0,13.0,fp)*band, field=band-rib;
          float inner=ftPBand(r,5.0,7.2,fp);
          float lobe=cos(a*12.566+1.0);
          z=vec4(-0.32*field+0.25*rib-0.3*inner+0.2*lobe*(field+inner)+0.16,0.0,0.0,0.5*field-0.2)*0.75;
        } else if(!rim){
          //
          z=ftPRing(7.0,q,qx,qy,${SP[7]}*vec2(1.0,0.75),1.0,vec2(off.x,off.y*0.1))*mix(0.75,1.0,mid);
          float sat=clamp(z.w*1.6,0.0,1.0);
          d*=mix(0.45,1.1,sat);
          z.x=z.x*1.3+fan*mix(0.45,0.2,sat)+0.03; z.w*=1.3;
        }
      }
    } else if(id==6){ //
      vec2 ax=vec2(0.8,0.6), ay=vec2(-0.6,0.8);
      float x=dot(uv,ax)/1.8, y=dot(uv,ay), f=x-floor(x);
      float arc=y+1.6*f*f; float v=ftPVis(0.3,fp), v2=ftPVis(1.8,fp);
      float g=sin(arc*20.944);
      vec2 bs=${SP[1]};
      vec4 e=ftPGet(1.0,vec2(y,x*1.8)/bs+off,vec2(dot(dx,ay),dot(dx,ax))/bs,vec2(dot(dy,ay),dot(dy,ax))/bs);
      float seam=ftPLine((f<0.5?f:f-1.0)*1.8,0.06,fp);
      g*=0.3; e*=0.25;
      d=vec4(e.x*0.8+g*0.10*v+(f-0.5)*0.5*v2-0.25*seam+0.016,e.z,(f-0.5)*0.6*v2+g*0.2*v,(f-0.5)*0.4);
      A=T*ay.x+B*ay.y; C=T*ax.x+B*ax.y;
      //
      float alt=mod(floor(x),2.0)*2.0-1.0, v3=ftPVis(3.6,fp);
      float sheen=sin(y*0.45+off.x*6.28);
      z=vec4(alt*0.22*v3*(0.6+0.4*sheen)+sheen*0.18,0.0,alt*0.3*v3,alt*0.3*v3);
    } else if(id==17&&abs(N.y)<0.5&&pol<0.9){ //
      d=ftPGet(0.0,uv/(sp*0.6)+off,dx/(sp*0.6),dy/(sp*0.6));
      z=ftPGet(7.0,uv/${SP[7]}+off,dx/${SP[7]},dy/${SP[7]});
    } else if(id==17){ //
      vec2 q=uv/1.6; float row=floor(q.y); vec2 best=vec2(0.0); float hit=0.0;
      for(int j=1;j>=-1;j--){ float rr=row+float(j); float sx=mod(rr,2.0)*0.5;
        for(int i=1;i>=-1;i--){ vec2 c=vec2(floor(q.x-sx)+float(i)+0.5+sx,rr+0.5); vec2 e=q-c;
          if(hit<0.5&&dot(e,e)<0.8){ best=e; hit=1.0; } } }
      float r=length(best); vec2 rd=best/max(r,1e-3);
      float v=ftPVis(1.6,fp), v2=ftPVis(0.3,fp);
      //
      vec3 Kd=normalize(uFx[0].xyz+vec3(0.0,0.3,0.0))+si.view;
      vec2 ld=normalize(vec2(dot(Kd,T),dot(Kd,B))+1e-4);
      float ca=dot(rd,ld), fan=2.0*ca*ca-1.0;
      float g=sin(r*1.6*20.94);
      float rim2=ftPLine((r-0.87)*1.6,0.05,fp);
      d=vec4(fan*0.36*smoothstep(0.0,0.3,r)*v+g*0.06*v2-0.15*rim2*v-0.03*v,rd*0.15*v+rd*g*0.1*v2,-fan*0.25*v);
      //
      float pass=sin(floor(q.y)*1.7+off.x*6.28)*0.5+sin(uv.x*0.4+uv.y*0.25+off.y*6.28)*0.7;
      z=vec4(pass*0.3,0.0,0.0,-pass*0.3);
    } else if(id==3){ //
      vec2 q=vec2(uv.x+uv.y,uv.x-uv.y)/1.1, c=fract(q)-0.5; float v=ftPVis(0.78,fp);
      float mm=max(abs(c.x),abs(c.y)); float root=smoothstep(0.36,0.48,mm), tip=1.0-smoothstep(0.12,0.2,mm);
      vec2 e=abs(c.x)>abs(c.y)?vec2(sign(c.x),0.0):vec2(0.0,sign(c.y)); e*=1.0-tip;
      d=vec4((0.35*tip-0.4*root+0.08)*v,vec2(e.x+e.y,e.x-e.y)*0.5*v,(root-tip)*0.5*v)*0.500;
      //
      float y=(uv.y+off.y*12.0)/12.0, yf=(fract(y)-0.5)*12.0, zv=ftPVis(4.5,fp);
      float col=ftPBand(yf,-1.0,1.0,fp)*zv;
      d*=1.0-col;
      z=vec4(col*0.4-0.08*zv+col*yf*0.15-0.3*ftPLine(abs(yf)-1.3,0.2,fp)*zv,0.0,col*yf*0.2,-0.5*col)*0.6;
    } else if(id==4||id==22||id==16){
      float x=id==4?uv.x/0.9:id==22?(uv.y+uv.x*0.1)/0.8:(uv.x*0.8+uv.y*0.6)/0.7;
      float c=fract(x)-0.5, v=ftPVis(0.8,fp);
      float root=smoothstep(0.32,0.46,abs(c)), tip=1.0-smoothstep(0.1,0.2,abs(c));
      float e=sign(c)*0.5*(1.0-tip)*v;
      d=vec4((0.3*tip-0.4*root+0.03)*v,id==22?vec2(0.0,e):vec2(e,0.0),(root-tip)*0.5*v);
      //
      float gx=x/5.0, gf=fract(gx)-0.5, gv=ftPVis(4.0,fp);
      z=vec4(gf*0.7*gv,id==22?vec2(0.0,gf*0.4*gv):vec2(gf*0.4*gv,0.0),0.0);
    } else {
      //
      vec3 cc=si.color.rgb/max(si.color.r,0.01);
      bool blade=abs(pol-0.5)<0.004&&abs(base-0.30)<0.004&&!(cc.g<0.85&&cc.b>0.5); //
      bool knurled=abs(base-0.46)<0.004||abs(base-0.42)<0.004;
      if(blade){ vec2 bs=${SP[1]}; d=ftPGet(1.0,uv/bs+off,dx/bs,dy/bs); d.x*=1.6; d.yz*=1.5;
        z=ftPTwo(8.0,uv,dx,dy,${SP[8]},off,wider,2.0)*1.5; satin=clamp(z.w*1.2,0.0,1.0); z.x+=0.25*satin; }
      else { d=ftPTwo(0.0,uv,dx,dy,sp,off,wide*0.8,2.5);
        z=ftPTwo(7.0,uv,dx,dy,${SP[7]},off,wider,3.0);
        satin=clamp(z.w*1.6,0.0,1.0)*0.4; z.x-=0.03; d*=mix(0.5,1.1,clamp(z.w*1.6,0.0,1.0)); }
      if(knurled){ d*=0.35; z*=0.6; } if(base<0.2){ d*=0.4; z*=0.6; }
      d*=1.0-0.4*edge; z*=1.0-0.3*edge;
    }
    //
    s.metallic=max(s.metallic-satin*0.22*min(m,1.5),0.0);
    d=d*k+z*m;
    tone=vec3(1.0+d.x+ftPT.x*far);
    tilt=(A*d.y+C*d.z); rough=d.w*0.15; relief=ftPU.x;
  }
  ftPPut(s,N,tilt*ftPU.y,tone,rough,relief/max(ftPU.y,0.05));
}`;

const HOLDER = `
void ftPApply(in SurfaceInput si,inout Surface s){
  if(ftPC.x<0.5) return;
  vec3 L=si.localPos, px=dFdx(L), py=dFdy(L);
  int fin=int(si.uv2.x+0.5);
  if(fin==7||fin==8||fin==9) return;
  float lx=length(px), ly=length(py); float fp=max(max(min(lx,ly),max(lx,ly)*0.25),1e-4);
  float far=1.0-smoothstep(1.2,2.4,fp); if(far<=0.0) return;
  vec2 q=L.xz; float r=max(length(q),0.1); vec2 rd=q/r, td=vec2(-rd.y,rd.x);
  bool top=si.localNormal.y>0.6;
  vec4 d; vec3 A,C; float z=0.0, zs=0.0;
  if(fin==4||fin==5){
    //
    float ja=floor((atan(-q.y,q.x)-1.4835)/2.0944+0.5)*2.0944+1.4835;
    vec2 jd=vec2(cos(ja),-sin(ja)), jt=vec2(-jd.y,jd.x);
    vec2 bs=${SP[1]}*0.6; vec2 m=vec2(dot(q,jd),dot(q,jt)+L.y);
    d=ftPGet(1.0,m/bs,vec2(dot(px.xz,jd),dot(px.xz,jt)+px.y)/bs,vec2(dot(py.xz,jd),dot(py.xz,jt)+py.y)/bs)*2.0;
    A=vec3(jd.x,0.0,jd.y); C=vec3(jt.x,0.0,jt.y);
    //
    float st=ftPBand(m.x,26.0,27.4,fp);
    z=(st-0.3)*0.6-0.4*ftPLine(m.x-27.5,0.12,fp); zs=st-0.3;
  } else {
    vec2 sp=${SP[0]}*vec2(1.0,0.85);
    float a=atan(q.y,q.x)*0.15915494; float turns=4.0;
    vec2 k=vec2(turns/(6.2831853*r),1.0/sp.y);
    float y=top?r:L.y+r;
    vec2 gx=vec2(dot(px.xz,td),dot(px.xz,rd)+(top?0.0:px.y))*k, gy=vec2(dot(py.xz,td),dot(py.xz,rd)+(top?0.0:py.y))*k;
    d=ftPGet(0.0,vec2(a*turns,y*k.y),gx,gy)*1.3;
    if(fin==2) d*=0.6;
    vec3 H=normalize(normalize(uFx[0].xyz+vec3(0.0,0.3,0.0))+si.view);
    float c=dot(rd,normalize(H.xz+vec2(1e-4))), fan=2.0*c*c-1.0;
    if(fin==10&&top){ //
      float b=ftPBand(r,20.0,28.5,fp);
      d*=mix(1.0,0.6,b);
      z=(b-0.35)*0.9-0.5*ftPLine(r-28.5,0.14,fp)+fan*0.35*b; zs=b-0.35;
    } else if(fin==1&&top){ //
      float b=ftPBand(r,29.2,30.8,fp);
      d*=mix(1.0,0.6,b);
      z=(b-0.35)*0.9-0.5*ftPLine(r-29.2,0.14,fp)+fan*0.4; zs=b-0.35;
    } else if(fin==2&&!top){ //
      float u=fract(a*6.0+0.1)*33.0;
      float b=ftPBand(u,2.0,11.0,fp);
      z=(b-0.27)*0.9; zs=b-0.27;
    } else if(top){
      vec4 e=ftPGet(7.0,vec2(a,r/${F(SPAN[7][1] * 0.8)}),gx*vec2(0.25,sp.y/${F(SPAN[7][1] * 0.8)}),gy*vec2(0.25,sp.y/${F(SPAN[7][1] * 0.8)}));
      z=e.x+fan*0.3;
    } else {
      float b=ftPBand(L.y,6.0,6.6,fp)+ftPBand(L.y,0.8,1.6,fp);
      z=(b-0.2)*0.8; zs=b-0.2;
    }
    A=vec3(td.x,0.0,td.y); C=top?vec3(rd.x,0.0,rd.y):vec3(0,1,0);
  }
  float keep=ftPC.w*ftPG.w*far*(1.0-vmpBev)*(1.0-vmpCut);
  float k=keep*mix(1.0,ftPU.z,smoothstep(0.03,0.16,fp));
  float mk=keep*ftPMid(fp); z*=mk;
  vmpScat=max(vmpScat+zs*0.45*mk,0.0);
  vec3 tilt=(A*d.y+C*d.z)*k;
  vec3 Kd=normalize(uFx[0].xyz+vec3(0.0,0.5,0.0));
  ftPGain=vec3(max(1.0+d.x*k+z-0.03*mk+ftPT.w*far+dot(tilt,Kd)*0.8,0.2));
  s.normal=normalize(s.normal+tilt*0.25);
  vmpOff+=d.x*0.6*k;
}`;

const TWEEZER = `
void ftPApply(in SurfaceInput si,inout Surface s){
  if(ftPC.x<0.5) return;
  float len=si.uv.x, side=si.localPos.x<0.0?-1.0:1.0;
  vec2 p=vec2(len,si.localPos.z+si.localPos.x*0.5), dx=dFdx(p), dy=dFdy(p);
  float id=floor(si.color.b*8.0+0.5), q=si.uv2.x;
  float fp=max(max(abs(dx.x),abs(dy.x)),1e-4);
  float far=1.0-smoothstep(1.2,2.4,fp); if(far<=0.0) return;
  bool face=id==1.0||id==5.0, edge=id==2.0||id==6.0;
  vec2 bs=${SP[1]}*vec2(1.0,0.75);
  vec4 d=ftPGet(1.0,p/bs+vec2(side*0.31,id*0.17),dx/bs,dy/bs);
  float body=smoothstep(14.0,30.0,len);
  float t=d.x*mix(1.2,2.4,body);
  vec2 kf=vec2(0.0);
  float z=0.0, sh=0.0, lean=0.0;
  if(face){
    //
    float shank=ftPBand(len,52.0,106.0,fp*4.0);
    float e=max(fp*0.4,0.04);
    float lit=smoothstep(-e,e,q*side);
    //
    float ful=ftPBand(len,62.0,94.0,fp*2.0)*(1.0-smoothstep(0.32-e,0.32+e,abs(q)));
    z+=shank*(lit*2.0-1.0)*0.45*(1.0-ful)-0.3*ful;
    sh+=shank*lit*(1.0-ful)*0.5;
    lean=shank*(lit*2.0-1.0)*(1.0-ful);
    //
    float jaw=ftPBand(len,10.0,24.0,fp*3.0);
    z+=jaw*0.3; sh+=jaw*0.3;
    z-=0.13;
  }
  float keep=ftPC.w*ftPG.w*far*(edge?0.3:1.0);
  float k=keep*mix(1.0,ftPU.z,smoothstep(0.03,0.16,fp)), mk=keep*ftPMid(fp);
  twScr=clamp(twScr+sh*mk*0.8,0.0,1.0);
  s.normal=normalize(s.normal+normalize(si.objToWorld[2])*lean*0.06*min(mk,1.5)+(si.tangent*(kf.x+kf.y)+si.bitangent*(kf.x-kf.y))*0.12*keep);
  ftPGain=vec3(max(1.0+t*k+z*mk+ftPT.w*far,0.2));
}`;

const memo = new Map();
const seen = { bench: 0, holder: 0, tweezer: 0, skipped: 0 };
const CALL = /materialSurface\(\s*si\s*,\s*s\s*\)\s*;/;
const OUT = /outColor\s*=\s*vec4\(\s*color\s*,\s*alpha\s*\)\s*;/;

function patch(src) {
  if (src.indexOf('ftAtlas') >= 0 || src.indexOf('ftPTex') >= 0) return src;
  const main = src.search(/^[ \t]*void\s+main\s*\(\s*(void)?\s*\)/m);
  if (main < 0) return src;
  let body = null,
    kind = '';
  if (/\btTrW\b/.test(src) && /\btTrE\b/.test(src) && /\btrPerturb\b/.test(src) && /\bvTangentW\b/.test(src)) {
    body = FRAME + BENCH;
    kind = 'bench';
  } else if (
    /\bvmpHolder\b/.test(src) &&
    /\bvmpBev\b/.test(src) &&
    /\bvmpCut\b/.test(src) &&
    /\bvmpOff\b/.test(src) &&
    /\bvmpScat\b/.test(src)
  ) {
    body = HOLDER;
    kind = 'holder';
  } else if (/\btwSmudge\b/.test(src) && /\btwJaw\b/.test(src) && /\btwScr\b/.test(src)) {
    body = TWEEZER;
    kind = 'tweezer';
  } else return src;
  const tail = src.slice(main);
  const n = (src.match(/uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?[iu]?sampler\w+\s+\w+/g) || []).length;
  if (
    (n >= 16 && !/#define FRAGMENT_SHADER/.test(src)) ||
    !CALL.test(tail) ||
    !OUT.test(tail) ||
    !/\buFx\s*\[/.test(src)
  ) {
    seen.skipped++;
    return src;
  }
  seen[kind]++;
  let head = src.slice(0, main);
  const d = head.search(kind === 'bench' ? /vec3\s+trPerturb\s*\(/ : /^[ \t]*void\s+materialSurface\s*\(/m);
  if (d > 0) {
    let mid = head.slice(d);
    if (kind === 'bench') {
      mid = mid.replace(/texture\(\s*tTrW\s*,\s*w\s*\)/, 'ftPCalm(tTrW,w,0.75)');
      mid = mid.replace(/texture\(\s*tTrE\s*,\s*uv\s*\/\s*60\.0\s*\+\s*rnd\s*\)/, 'ftPCalm(tTrE,uv/60.0+rnd,0.6)');
      mid = mid.replace(
        /nxy\s*=\s*crown\s*\+\s*c\s*\*\s*0\.25\s*\*\s*vv\s*;/,
        'nxy=crown+c*0.25*vv*(1.0-0.7*min(ftPC.x*ftPC.w,1.0));',
      );
      mid = mid.replace(/texture\(\s*tTrB\s*,\s*uv\s*\/\s*40\.0\s*\+\s*rnd\s*\)/, 'ftPCalm(tTrB,uv/40.0+rnd,0.6)');
    }
    head = head.slice(0, d) + DECL + mid;
  } else head += DECL;
  return (
    head +
    COMMON +
    body +
    '\n' +
    tail.replace(CALL, (c) => c + ' ftPApply(si,s);').replace(OUT, (c) => 'if(ftPC.x>0.5) color*=ftPGain; ' + c)
  );
}

export function propsInject(src) {
  if (typeof src !== 'string' || src.length < 8000 || src.indexOf('materialSurface') < 0) return src;
  if (src.indexOf('tTrW') < 0 && src.indexOf('vmpHolder') < 0 && src.indexOf('twSmudge') < 0) return src;
  let o = memo.get(src);
  if (o === undefined) {
    try {
      o = patch(src);
    } catch (e) {
      o = src;
    }
    if (memo.size > 64) memo.clear();
    memo.set(src, o);
  }
  return o;
}

function wire(gl, c, p) {
  const loc = call(gl, 'getUniformLocation', p, 'ftPTex');
  if (loc) call(gl, 'uniform1i', loc, c.unit);
  const bi = call(gl, 'getUniformBlockIndex', p, 'FtBlockP');
  if (bi !== 0xffffffff) call(gl, 'uniformBlockBinding', p, bi, BINDING);
  return bi !== 0xffffffff;
}
export function propsUse(gl, program) {
  const c = shared(gl);
  if (wire(gl, c, program)) c.progs.add(program);
}

const TUNE = { gain: [1.0, 1.0, 1.0, 1.0], trim: [0.0, 0.0, 0, 0.02], use: [0.8, 0.35, 1.5, 1.0] };

const LID = [
  [111.18, 24.33, -96.18, 0],
  [-0.7316, 0.6147, -0.2948, 0],
  [75.5, -110.58, 83, 0],
];
const SLOPE = [1.0, 2.0, 1.5, 0.9, 1.0, 0.8, 1.0, 0.6, 0.6];

function program(gl, fs) {
  const mk = (t, s) => {
    const h = gl.createShader(t);
    gl.shaderSource(h, s);
    gl.compileShader(h);
    return h;
  };
  const p = gl.createProgram(),
    v = mk(gl.VERTEX_SHADER, VS),
    f = mk(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  return { p, v, f };
}
function linked(gl, q) {
  if (!gl.getProgramParameter(q.p, gl.LINK_STATUS))
    throw new Error('props: ' + (gl.getShaderInfoLog(q.f) || gl.getProgramInfoLog(q.p)));
  return q;
}

export function propsInstall(ctrl, gl) {
  const r = ctrl.renderer;
  gl = gl || r.gl;
  const stats = { gpuMB: 0, programs: 0, baked: 0, bakeMs: 0, seen, layers: LAYERS, size: SIZE };
  const idle = { bind() {}, dispose() {}, stats };
  const c = shared(gl),
    t0 = performance.now();
  const levels = Math.log2(SIZE) + 1;
  let tex = null;
  const tmp = [];
  const gen = program(gl, GEN),
    res = program(gl, RES);
  packAhead(gl);
  let packed = false;
  gl.flush();
  const fb = gl.createFramebuffer(),
    vao = gl.createVertexArray();
  const scratch = () => {
    const t = gl.createTexture();
    tmp.push(t);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA16F, SIZE, SIZE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  };
  const clean = () => {
    for (const t of tmp) gl.deleteTexture(t);
    gl.deleteFramebuffer(fb);
    gl.deleteVertexArray(vao);
    for (const q of [gen, res]) {
      gl.deleteProgram(q.p);
      gl.deleteShader(q.v);
      gl.deleteShader(q.f);
    }
  };
  try {
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('props: no float targets');
    linked(gl, gen);
    linked(gl, res);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.colorMask(true, true, true, true);
    gl.depthMask(false);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindSampler(0, null);
    const A = scratch(),
      B = scratch();
    tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + c.unit);
    gl.bindSampler(c.unit, null);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, SIZE, SIZE, LAYERS);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, SIZE, SIZE);
    gl.bindVertexArray(vao);
    const uL = gl.getUniformLocation(gen.p, 'uLayer'),
      uK = gl.getUniformLocation(res.p, 'uK');
    gl.useProgram(res.p);
    gl.uniform1i(gl.getUniformLocation(res.p, 'uSrc'), 0);
    for (let l = 0; l < LAYERS; l++) {
      const kx = SPAN[l][0] / SIZE,
        ky = SPAN[l][1] / SIZE;
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, A, 0);
      if (l === 0 && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error('props: float target incomplete');
      gl.useProgram(gen.p);
      gl.uniform1i(uL, l);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, B, 0);
      gl.bindTexture(gl.TEXTURE_2D, A);
      gl.useProgram(res.p);
      gl.uniform4f(uK, kx, ky, SLOPE[l], 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, l);
      gl.bindTexture(gl.TEXTURE_2D, B);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform4f(uK, kx, ky, 1, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (!canPack(gl)) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0 + c.unit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    const small = pack(gl, tex, SIZE, SIZE, levels, LAYERS);
    if (small) {
      gl.deleteTexture(tex);
      tex = small;
      packed = true;
      gl.activeTexture(gl.TEXTURE0 + c.unit);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
      if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    }
    stats.baked = 2;
  } catch (e) {
    console.warn('[props] off: ' + e.message);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    if (tex) gl.deleteTexture(tex);
    clean();
    r.state.reset();
    return idle;
  }
  clean();
  for (const p of c.progs) {
    if (gl.isProgram(p)) {
      call(gl, 'useProgram', p);
      wire(gl, c, p);
    } else c.progs.delete(p);
  }
  r.state.reset();
  stats.gpuMB = +((SIZE * SIZE * (packed ? 2 : 4) * LAYERS * 4) / 3 / 1048576).toFixed(1);
  stats.bakeMs = Math.round(performance.now() - t0);
  stats.programs = c.progs.size;
  const cfg = c.cfg,
    set = { on: true, strength: 1, gain: [...TUNE.gain], trim: [...TUNE.trim], use: [...TUNE.use] };
  let was = null,
    dirty = true,
    dead = false;
  const push = (on) => {
    cfg.fill(0);
    cfg.set([on ? 1 : 0, packed ? LAYERS : 0, 0, set.strength], 0);
    cfg.set(set.gain, 4);
    cfg.set(set.trim, 8);
    cfg.set(set.use, 12);
    LID.forEach((v, i) => cfg.set(v, 16 + i * 4));
    call(gl, 'bindBuffer', 0x8a11, c.ubo);
    call(gl, 'bufferSubData', 0x8a11, 0, cfg);
    call(gl, 'bindBuffer', 0x8a11, null);
    was = on;
    dirty = false;
  };
  return {
    stats,
    settings: set,
    tune(o) {
      Object.assign(set, o);
      dirty = true;
    },
    bind(on) {
      if (dead) return;
      on = !!on && set.on;
      gl.activeTexture(gl.TEXTURE0 + c.unit);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.bindSampler(c.unit, null);
      r.state.activeUnit = c.unit;
      call(gl, 'bindBufferBase', 0x8a11, BINDING, c.ubo);
      if (on !== was || dirty) push(on);
      stats.programs = c.progs.size;
    },
    dispose() {
      if (dead) return;
      dead = true;
      try {
        push(false);
        gl.deleteTexture(tex);
        r.state.reset();
      } catch (e) {}
    },
  };
}
