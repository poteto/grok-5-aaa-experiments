const f = (x) => (x < 0 ? `(${(+x).toFixed(4)})` : (+x).toFixed(4));
const v2 = (a) => `vec2(${a.map(f).join(',')})`;
const v4 = (a) => `vec4(${a.map(f).join(',')})`;

export const LIB = `
struct Detail{ vec3 color; float rough; float height; float cavity; float metal; float variance; float tone; float tint; float aux; vec2 slope; float fix; };
Detail dNone(){ return Detail(vec3(1.0),0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,vec2(0.0),0.0); }
uint fh(uvec2 q){ q=q*uvec2(1597334673u,3812015801u); uint n=(q.x^q.y)*1597334673u; n^=n>>15u; n*=2246822519u; n^=n>>13u; return n; }
uint fh(vec2 c,uint s){ return fh(uvec2(ivec2(floor(c))+ivec2(1<<20))+uvec2(s*7919u,s*104729u)); }
float fr1(uint h){ return float(h&0xFFFFu)/65536.0; }
float fr2(uint h){ return float(h>>16u)/65536.0; }
uint fnx(uint h){ h^=h>>16u; h*=2246822519u; h^=h>>13u; h*=3266489917u; h^=h>>16u; return h; }
vec4 fr4(uint h){ uint g=fnx(h); return vec4(fr1(h),fr2(h),fr1(g),fr2(g)); }
float nz(vec2 p,uint s){ vec2 i=floor(p),u=fract(p); u=u*u*(3.0-2.0*u);
  return mix(mix(fr1(fh(i,s)),fr1(fh(i+vec2(1,0),s)),u.x),mix(fr1(fh(i+vec2(0,1),s)),fr1(fh(i+vec2(1,1),s)),u.x),u.y); }
float nz2(vec2 p,uint s){ return 0.65*nz(p,s)+0.35*nz(p*2.13+7.1,s+1u); }
float nz3(vec2 p,uint s){ return 0.55*nz(p,s)+0.3*nz(p*2.13+7.1,s+1u)+0.15*nz(p*4.37+3.3,s+2u); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
//
float keep(float w,float tx){ return smoothstep(0.7,2.0,w/tx); }
//
float band(float d,float hw,float tx){ float e=max(hw,tx*0.5); return clamp((e-abs(d))/tx+0.5,0.0,1.0)*(hw/e); }
float lum(vec3 c){ return dot(c,vec3(0.2126,0.7152,0.0722)); }
`;

const WEAR = [
  [160, -40, 0.55, 26, 7, 1.0, 0, 4],
  [132, 52, -0.35, 22, 6, 0.9, 0, -3],
  [236, 8, 1.1, 20, 6, 0.8, 0, 3],
  [150, 108, 0.25, 28, 8, 1.0, 0, 5],
  [84, 118, -0.6, 22, 6, 0.9, 0, 3],
  [-80, -52, 0.9, 20, 6, 0.8, 0, -3],
  [104, 92, 1.3, 16, 5, 0.9, 0, 2],
  [-84, 24, 1.25, 20, 5, 0.9, 0, 3],
  [-44, 88, 0.2, 24, 6, 1.0, 0, -4],
  [-92, 100, -0.4, 26, 8, 1.0, 0, 4],
  [-88, -84, 0.3, 24, 7, 0.9, 0, 3],
  [-190, 40, 0.7, 26, 8, 0.9, 0, -4],
  [26, 142, -0.15, 28, 7, 0.9, 0, 4],
  [196, -110, 0.8, 24, 7, 0.8, 0, 3],
  [120, -120, -0.2, 26, 8, 0.8, 0, 4],
  [-160, -20, -0.8, 22, 7, 0.8, 0, 3],
  [-20, 84, 0.4, 18, 5, 0.8, 0, 2],
  [60, 70, 0.1, 16, 4, 0.7, 0, 2],
  [-150, 120, 0.1, 26, 8, 0.9, 0, 4],
  [200, 60, -0.9, 20, 6, 0.8, 0, 3],
  [128, -30, 0.9, 18, 5, 0.9, 0, 3],
  [190, 30, 0.2, 22, 6, 0.9, 0, -3],
  [105, 60, 1.0, 14, 4, 0.8, 0, 2],
];

const RUBBED = [
  [140, 110, 0.7, 95, 34, 1.0],
  [-110, 115, 2.4, 90, 32, 1.0],
  [190, -80, 0.3, 85, 32, 1.0],
  [20, 128, 0.08, 70, 24, 1.0],
  [-150, -60, -0.3, 90, 34, 1.0],
  [190, 0, 0.15, 60, 24, 0.9],
  [60, -120, -0.2, 70, 26, 0.9],
  [330, 160, 0.1, 140, 34, 0.9],
  [-340, 160, -0.1, 140, 34, 0.9],
  [-320, -220, 0.3, 140, 45, 0.9],
  [260, -320, -0.2, 140, 45, 0.9],
  [-700, -60, 0.2, 160, 50, 0.9],
  [-600, -420, -0.2, 160, 50, 0.9],
];

const FIGS = [
  [0.45, 50, 55, 1200, -500, 3.8, 0.1, -0.25],
  [0.6, 65, 50, 1400, -250, 3.5, -0.12, 0.3],
  [0.4, 50, 55, 1100, -100, 4.0, 0.1, 0.1],
  [0.5, 55, 50, 1150, 400, 3.8, -0.07, 0.3],
  [0.55, 50, 55, 950, 380, 3.7, 0.07, -0.25],
];
export function woodSource(grain, L, I, texW, texW2, X) {
  const NB = X.boards.length,
    FIG = X.boards.map((_, i) => FIGS[(i + FIGS.length - (NB % FIGS.length)) % FIGS.length]);
  const V = X.V || { x0: 0, z0: 0, x1: 1, z1: 1 },
    R = X.R || { x0: 0, z0: 0, x1: 1, z1: 1 };
  return `
uniform sampler2D uWA,uWB,uWA2,uWB2,uCA,uCB,uRA,uRB,uM0,uM1;
uniform vec4 uHas; //
uniform vec4 uTune;
const vec4 WR=${v4([L.x0, L.z0, L.x1 - L.x0, L.z1 - L.z0])}, WI=${v4([I.x0, I.z0, I.x1 - I.x0, I.z1 - I.z0])};
const vec4 WC=${v4([V.x0, V.z0, V.x1 - V.x0, V.z1 - V.z0])}, WD=${v4([R.x0, R.z0, R.x1 - R.x0, R.z1 - R.z0])};
const float WT=${f((I.x1 - I.x0) / texW2)}, WDT=${f(X.rt || 0.27)};
vec4 gM0, gM1;
uniform highp sampler2DArray uCP; uniform vec3 uCK; //
float cLum(float y){ return max(y<0.04045?y/12.92:pow((y+0.055)/1.055,2.4),1e-3); }
//
vec4 cGet(vec2 u){
  if(uCK.z<0.5) return vec4(textureLod(uCB,u,0.0).xyz,max(lum(textureLod(uCA,u,0.0).rgb),1e-3));
  vec2 q=min(u,1.0)*uCK.xy, e=textureLod(uCP,vec3(q,1.0),0.0).xy; return vec4(textureLod(uCP,vec3(q,0.0),0.0).xy,e.x,cLum(e.y)); }
float cAt(vec2 u){ return log2(uCK.z<0.5?max(lum(textureLod(uCA,u,0.0).rgb),1e-3):cLum(textureLod(uCP,vec3(min(u,1.0)*uCK.xy,1.0),0.0).y)); }

//
vec4 inLead(vec2 p){
  vec4 o=vec4(0.0);
  ${(X.lead || [])
    .filter((m) => m.kind !== 'worn')
    .map(
      (m) =>
        `{ vec2 d=p-${v2([m.x, m.z])}; vec2 l=vec2(dot(d,${v2([m.cs, m.sn])}),dot(d,${v2([-m.sn, m.cs])})); vec2 e=abs(l)-${v2([m.hl * 1.3, m.hw * 2.2 + 4])}; float k=1.0-smoothstep(0.0,3.0,max(e.x,e.y)); if(k>o.x) o=vec4(k,${f(m.dep)},l); }`,
    )
    .join(' ')}
  return o;
}
uniform sampler2D uRG;
const vec2 WSUN=${v2(
    (() => {
      const s = X.sun || [-0.66, 0.38, -0.65],
        l = Math.hypot(s[0], s[2]) || 1;
      return [s[0] / l, s[2] / l];
    })(),
  )};
//
${
  X.geo
    ? `float geo1(ivec2 i){ vec2 t=texelFetch(uRG,clamp(i,ivec2(0),ivec2(${X.geo.w - 1},${X.geo.h - 1})),0).rg; return -((t.r+t.g/255.0)*${f(X.geo.hi - X.geo.lo)}+${f(X.geo.lo)}); }
float geoAt(vec2 p){ vec2 g=(p-WD.xy)/${f(X.geo.q)}; ivec2 i=ivec2(floor(g)); vec2 u=fract(g); u=u*u*(3.0-2.0*u);
  return mix(mix(geo1(i),geo1(i+ivec2(1,0)),u.x),mix(geo1(i+ivec2(0,1)),geo1(i+ivec2(1,1)),u.x),u.y); }`
    : 'float geoAt(vec2 p){ return 0.0; }'
}
vec4 wOld(vec2 p,float mm,bool b){
  vec2 iu=(p-WI.xy)/WI.zw;
  if(iu.x>0.01&&iu.x<0.99&&iu.y>0.01){ float l=max(log2(mm/WT),0.0); return b?textureLod(uWB2,iu,l):textureLod(uWA2,iu,l); }
  vec2 u=(p-WR.xy)/WR.zw; float l=max(log2(mm/${f((L.x1 - L.x0) / texW)}),0.0); return b?textureLod(uWB,u,l):textureLod(uWA,u,l);
}
//
struct Grain{ vec2 q; float t; float fr; float yr; float late; float sp; float seam; float sd; float ri; float fib; float old; float cutA; float r; float ring; vec2 bz; float oldLate; };
Grain grainAt(vec2 p){
${grain}
  Grain g;
  float kk=abs(bp.x)/length(bp.xy);
  float dt=(1.0+2.5*(n1((r+0.5)/(ring*8.0)+sd)-n1((r-0.5)/(ring*8.0)+sd))*ring+0.8*(n1((r+0.5)/(ring*2.5)+sd*3.0)-n1((r-0.5)/(ring*2.5)+sd*3.0))*ring)/ring;
  g.sp=clamp(1.0/max(dt*abs(yz.x)/max(length(yz),1.0),0.03),1.5,30.0);
  g.q=vec2(along,across);
  g.t=t; g.fr=fr; g.yr=yr; g.late=late; g.seam=min(p.y-bz.x,bz.y-p.y); g.sd=sd; g.ri=ri;
  g.fib=vn(vec2(along/30.0,across/0.7)+sd)*0.5+vn(vec2(along/120.0,across/2.5)+sd)*0.5;
  //
  vec2 d1=dash(fq,vec2(12.0,0.9),0.15+0.6*early,0.24,sd), d2=dash(fq+vec2(3.0,0.31),vec2(5.0,0.7),0.2+0.4*early,0.26,sd+40.0);
  vec2 ry=dash(fq+11.0,vec2(7.0,2.6),0.35,0.16,sd+80.0);
  g.old=(0.2*max(d1.x*(0.4+0.6*d1.y),d2.x*0.5)+0.08*ry.x*(0.5+0.5*ry.y))*2.9;
  g.cutA=abs(yz.x)/length(yz);
  g.r=r; g.ring=ring; g.bz=bz; g.oldLate=late;
  return g;
}

//
//
vec4 vessels(vec2 q,vec2 cell,float dens,float hw,float tx,uint s){
  vec2 g=q/cell; float rw=floor(g.y); uint lr=fh(vec2(rw,91.0),s);
  float gx=g.x*mix(0.65,1.4,fr1(fnx(lr)))+fr1(lr)*7.0;
  //
  float run=gx/mix(4.0,9.0,fr2(lr)); float ri=floor(run); uint rh=fh(vec2(ri,rw),s+101u);
  vec4 R=fr4(rh);
  float env=smoothstep(0.0,0.18,fract(run))*smoothstep(1.0,0.75,fract(run));
  float on=smoothstep(R.x-0.08,R.x+0.08,dens*1.5-0.1);
  if(on<=0.0) return vec4(0.0);
  float c0=floor(gx); uint h=fh(vec2(c0,rw),s);
  if(fr1(h)>mix(0.5,0.95,fract(R.y*3.3))) return vec4(0.0);
  vec4 r=fr4(fnx(h));
  float hl=mix(0.15,0.5,r.x*0.5+R.y*0.5);
  float cx=0.5+(r.y-0.5)*(1.0-2.0*hl);
  float t=(gx-c0-cx)/hl; if(abs(t)>=1.0) return vec4(0.0);
  float w=hw*mix(0.55,1.4,R.z*0.6+r.z*0.4);
  float ta=R.w<0.5?t:-t;
  float prof=ta<0.0?sqrt(max(1.0-pow(-ta,4.0),0.0)):pow(max(1.0-ta*ta,0.0),0.7);
  float jag=nz(vec2(q.x*9.0,rw*3.3),s);
  float ww=w*prof*(0.7+0.6*jag);
  float cy=(0.5+(R.w-0.5)*0.45+(r.w-0.5)*0.2+(fract(R.y*7.0)-0.5)*0.25*(fract(run)-0.5));
  float y=(g.y-rw-cy)*cell.y+(jag-0.5)*w*0.5;
  float k=on*(0.35+0.65*env);
  float m=band(y,max(ww,1e-4),tx)*k;
  float rim=band(y-ww-w*0.6,w*0.5,tx)*prof*k*(1.0-m);
  return vec4(m,m*(1.0-0.5*clamp(abs(y)/max(ww,1e-4),0.0,1.0)),fract(r.w*3.1+R.z),rim);
}
//
//
vec2 streaks(vec2 q,vec2 cell,uint s){
  float gy=q.y/cell.y+(nz(vec2(q.x/cell.x*1.7,q.y/cell.y*0.3),s+7u)-0.5)*1.0;
  float rw=floor(gy), fy=gy-rw;
  vec2 o=vec2(0.0);
  for(int j=0;j<2;j++){
    float r0=rw+float(j); uint lr=fh(vec2(r0,13.0),s);
    float gx=q.x/cell.x*mix(0.6,1.5,fr1(lr))+fr2(lr)*31.0;
    float c0=floor(gx), fx=gx-c0;
    uint h0=fh(vec2(c0,r0),s), h1=fh(vec2(c0+1.0,r0),s);
    float e=smoothstep(0.1,0.9,fx);
    vec2 v=mix(vec2(fr1(h0),fr2(h0)),vec2(fr1(h1),fr2(h1)),e)-0.5;
    v.x+=(fr1(fnx(lr))-0.5)*0.25;
    float w=j==0?1.0-fy:fy; w=w*w*(3.0-2.0*w);
    o+=v*w;
  }
  return o*2.2;
}
//
vec3 rays(vec2 q,vec2 cell,float dens,float tx,uint s,float lean,vec2 sz){
  vec2 g=q/cell, c0=floor(g-0.5); vec3 o=vec3(0.0);
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
    vec2 c=c0+vec2(i,j); uint h=fh(c,s); if(fr1(h)>dens) continue;
    vec4 r=fr4(fnx(h));
    vec2 d=rot(lean+(r.w-0.5)*0.35)*((g-(c+0.25+0.5*r.xy))*cell);
    float hl=sz.x*mix(0.5,1.25,r.z), hw=sz.y*mix(0.6,1.3,fract(r.w*7.7));
    if(abs(d.x)>hl*1.2||abs(d.y)>hw*1.5+tx) continue;
    float t=d.x/hl;
    float rag=nz(vec2(d.x/sz.x*4.0,r.x*50.0+step(0.0,d.y)*3.0),s);
    float w=hw*pow(max(1.0-t*t,0.0),0.9)*(0.6+0.7*rag);
    float m=band(d.y,max(w,1e-4),max(tx,hw*0.5))*step(abs(t),1.0)*(1.0-0.6*t*t);
    float st=mix(0.5,nz(vec2(d.x*11.0,r.y*30.0+d.y*1.5),s+1u),keep(0.12,tx));
    m*=0.55+0.9*st*0.8;
    if(m>o.x) o=vec3(m,fract(r.z*13.1+r.x),st);
  }
  return o;
}
//
vec2 drag(vec2 p,float cell,float tx,uint s,float dens){
  vec2 acc=vec2(0.0); vec2 g=p/cell, c0=floor(g-0.5);
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
    vec2 c=c0+vec2(i,j); uint h=fh(c,s);
    if(fr1(h)>dens) continue;
    vec4 r=fr4(fnx(h)), r2=fr4(fnx(h^0x9e37u));
    vec2 o=(c+0.3+0.4*r.xy)*cell;
    float toward=atan(o.y-430.0,o.x-(o.x>0.0?200.0:-220.0));
    float a=r2.x<0.6?toward+(r.z-0.5)*1.2:r.z*6.2832;
    vec2 l=rot(-a)*(p-o);
    float L=cell*mix(0.18,0.3,r.w);
    if(abs(l.x)>L||abs(l.y)>L*0.7) continue;
    float bow=(r2.y-0.5)*0.4*L, n=floor(mix(1.0,5.0,r2.z*r2.z)), spread=L*mix(0.1,0.35,r2.w);
    uint hh=fnx(h+17u);
    for(int k=0;k<5;k++){
      if(float(k)>=n) break;
      hh=fnx(hh); vec4 m=fr4(hh);
      float lk=L*mix(0.3,1.0,m.x), x0=(m.y-0.5)*(L-lk)*1.8;
      float t=(l.x-x0)/lk; if(abs(t)>=1.0) continue;
      float tt=l.x/L;
      float d=l.y-((m.z-0.5)*2.0*spread+bow*(1.0-tt*tt)+(m.w-0.5)*0.15*l.x);
      float taper=smoothstep(1.0,0.3,abs(t+0.2)*0.85);
      float hw=mix(0.02,0.055,m.w*m.w)*taper;
      if(abs(d)>hw*4.0+tx) continue;
      float chat=0.5+0.5*smoothstep(0.2,0.6,nz(vec2(l.x*1.3,float(k)*3.1+r.x*50.0),s));
      acc.x=max(acc.x,band(d,max(hw,1e-4),tx)*chat);
      acc.y=max(acc.y,band(d-hw*1.8,hw*0.7+1e-4,tx)*chat);
    }
  }
  return acc;
}
const int NW=${WEAR.length};
const vec4 WA[${WEAR.length}]=vec4[${WEAR.length}](${WEAR.map((w) => v4(w.slice(0, 4))).join(',')});
const vec4 WB[${WEAR.length}]=vec4[${WEAR.length}](${WEAR.map((w) => v4(w.slice(4))).join(',')});
const vec4 HA[${RUBBED.length}]=vec4[${RUBBED.length}](${RUBBED.map((w) => v4(w.slice(0, 4))).join(',')});
const vec4 HB[${RUBBED.length}]=vec4[${RUBBED.length}](${RUBBED.map((w) => v4([w[4], w[5], 0, 0])).join(',')});
//
//
vec4 scuffs(vec2 p,float tx,float bite){
  vec4 o=vec4(0.0);
  for(int i=0;i<NW;i++){
    vec4 A=WA[i], B=WB[i]; vec2 d=p-A.xy;
    if(dot(d,d)>A.w*A.w*1.7) continue;
    vec2 l=rot(-A.z)*d; float L=A.w, W=B.x, tt=l.x/L;
    l.y-=B.w*(tt*tt-0.5);
    float e=length(vec2(tt,l.y/W));
    if(e>1.5) continue;
    uint s=uint(i)*13u+200u;
    float lane=nz(vec2(l.x/8.0,l.y/1.1),s+5u);
    float halo=(1.0-smoothstep(0.3,1.05,e+(bite-0.5)*0.5+(lane-0.5)*0.8))*B.y*(0.5+lane);
    o.x=max(o.x,halo); o.w=max(o.w,1.0-smoothstep(0.6,1.5,e));
    //
    float pitch=1.0+0.5*fr1(fh(vec2(float(i),1.0),s));
    float gy=l.y/pitch+(nz(vec2(l.x/14.0,l.y/6.0),s)-0.5)*1.6;
    for(int j=0;j<2;j++){
      float rw=floor(gy)+float(j)*37.0; float g2=j==0?gy:gy+0.5;
      if(j==1) rw=floor(g2)+91.0;
      uint lr=fh(vec2(rw,3.0),s); vec4 r=fr4(lr);
      if(r.x>0.5) continue;
      float len=L*mix(0.2,1.0,r.y*r.y*0.5+r.y*0.5), x0=(r.z-0.5)*1.6*(L-len*0.7);
      float t=(l.x-x0)/len; if(abs(t)>=1.0) continue;
      float press=smoothstep(-1.0,-0.75,t)*(1.0-smoothstep(-0.2,1.0,t));
      float chat=(0.35+0.65*smoothstep(0.25,0.65,nz(vec2(l.x/3.0,rw),s+1u)))*mix(0.5,1.0,fract(r.z*9.0));
      float hw=mix(0.1,0.4,r.w*r.w)*(0.35+0.65*press)*(j==0?1.0:0.6);
      float y=(fract(g2)-0.5+(fract(r.y*7.0)-0.5)*0.3)*pitch+(fract(r.w*5.0)-0.5)*0.25*pitch*t;
      float k=B.y*chat*(1.0-smoothstep(0.7,1.25,e))*smoothstep(0.0,0.2,press);
      float tear=mix(1.0,0.5+0.8*bite,1.0-smoothstep(0.05,0.12,tx));
      float near=1.0-smoothstep(0.04,0.1,tx);
      float cov=band(y,max(hw*(0.6+0.8*bite),1e-4),tx)*k*tear;
      if(near>0.0&&cov>0.0){
        //
        float fy=y/0.11+rw*3.0; float fi=floor(fy); uint fh2=fh(vec2(fi,rw),s+9u);
        float on2=smoothstep(0.3,0.6,nz(vec2(l.x/2.5+fr1(fh2)*20.0,fi*1.7),s+8u));
        float fine=band((fract(fy)-0.5)*0.11,mix(0.015,0.04,fr2(fh2)),tx)*on2;
        cov*=mix(1.0,0.25+1.1*fine,near);
      }
      o.y=min(max(o.y,cov),1.0);
      o.z=max(o.z,band(y-hw*1.6-0.05,hw*0.6+1e-4,tx)*k);
    }
  }
  return o;
}
float handled(vec2 p){
  float o=0.0;
  for(int i=0;i<${RUBBED.length};i++){ vec4 A=HA[i]; vec2 l=rot(-A.z)*(p-A.xy)/vec2(A.w,HB[i].x); o=max(o,exp(-dot(l,l)*1.2)*HB[i].y); }
  return o;
}
//
float rubbed(vec2 p,float cell,uint s,float dens){
  vec2 g=p/cell, c0=floor(g-0.5); float acc=0.0;
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
    vec2 c=c0+vec2(i,j); uint h=fh(c,s); if(fr1(h)>dens) continue;
    vec4 r=fr4(fnx(h));
    vec2 l=rot((r.z-0.5)*0.9)*(p-(c+0.3+0.4*r.xy)*cell);
    vec2 R=cell*vec2(mix(0.22,0.3,r.w),mix(0.1,0.2,fract(r.w*7.3)));
    acc=max(acc,1.0-smoothstep(0.2,1.0,length(l/R)));
  }
  return acc;
}

//
//
const vec4 FB[${NB}]=vec4[${NB}](${FIG.map((b) => v4(b.slice(0, 4))).join(',')});
const vec4 FC2[${NB}]=vec4[${NB}](${FIG.map((b) => v4(b.slice(4))).join(',')});
int boardOf(vec2 bz){ int i=0; ${X.boards.map((b, i) => (i ? `if(bz.x>${f(b.z0 - 1)}) i=${i};` : '')).join(' ')} return i; }
float figure(vec2 p,vec2 bz,float sd,out float across){
  uint bs=uint(sd*10.0); int bi=boardOf(bz); vec4 A=FB[bi], B=FC2[bi];
  float zc=mix(bz.x,bz.y,A.x);
  float x=p.x+sd*37.0;
  //
  float ph=fract((p.x-B.x)/A.w);
  float ramp=ph<0.6?ph/0.6:(1.0-ph)/0.4;
  ramp=mix(ramp,ramp*ramp*(3.0-2.0*ramp),0.15);
  float depth=A.y+A.z*ramp+(nz(vec2(x/260.0,1.5),bs+70u)-0.5)*A.z*0.12;
  float sway=(nz(vec2(x/420.0,4.5),bs+71u)-0.5)*14.0; float z=p.y-zc+sway;
  vec2 w=vec2(x,p.y);
  float warp=(nz(w/vec2(260.0,90.0),bs+72u)-0.5)*5.0+(nz(w/vec2(90.0,30.0),bs+73u)-0.5)*1.6+(nz(w/vec2(18.0,6.0),bs+74u)-0.5)*0.4;
  //
  float rad=length(vec2(z,depth*0.8))+warp;
  across=z+warp*clamp(z/40.0,-1.0,1.0);
  return rad/B.y+2.6*nz(vec2(rad/45.0,7.0),bs+75u)+1.0*nz(vec2(rad/12.0,9.0),bs+76u);
}
vec4 relief(vec2 p,float l){ //
  vec2 u=(p-WD.xy)/WD.zw; vec4 a=textureLod(uRA,u,l), b=textureLod(uRB,u,l);
  return vec4(a.z*3.0,a.w*3.0,(b.z*255.0-128.0)/127.0,b.w);
}

Detail woodDetail(vec2 p,float tx){
  Detail D=dNone();
  Grain G=grainAt(p);
  //
  float take=1.0-smoothstep(0.09,0.24,tx);
  vec2 cu=(p-WC.xy)/WC.zw, ce=min(cu,1.0-cu)*WC.zw;
  float inC=uHas.x*smoothstep(2.0,10.0,min(min(ce.x,cu.y*WC.w),99.0));
  float swap=inC*step(tx,0.3);

  //
  vec2 du=(p-WD.xy)/WD.zw, de=min(du,1.0-du)*WD.zw;
  float inR=uHas.y*smoothstep(2.0,12.0,min(de.x,du.y*WD.w));
  vec4 R0=vec4(1.0,1.0,0.0,0.0), R1=R0, R2=R0;
  if(inR>0.0){ R0=relief(p,0.0); R1=relief(p,1.5); }
  float own=R0.w*inR;
  float lit=0.0, lead=0.0; vec4 LD=vec4(0.0);
  if(inR>0.0&&max(R0.w,R1.w)+abs(R1.x-1.0)+abs(R1.y-1.0)>0.005){
    R2=relief(p,3.0);
    lit=smoothstep(0.01,0.05,abs(R1.x-1.0)+abs(R1.y-1.0)+2.0*(abs(R2.x-1.0)+abs(R2.y-1.0)));
  }
  if(inR>0.0){ LD=inLead(p); lead=LD.x; }
  //
  float bare=(1.0-lit)*step(0.001,max(R0.w,R1.w)*inR);
  float held=smoothstep(0.2,0.7,max(R1.w,R0.w)*inR)*(1.0-bare);

  vec4 A0=wOld(p,WT,false), B0=wOld(p,WT,true);
  float fixT=0.0, fixR=0.0; vec2 fixS=vec2(0.0);
  float oldR=B0.z, kept=0.0;
  float gd=lead>0.0?geoAt(p):0.0;
  float inG=smoothstep(0.03,0.15,gd)*lead;
  float sw=swap*(1.0-inG*held);
  if(sw>0.0){
    vec4 C1=cGet(cu); float Y0=C1.a;
    float df=clamp(log2(Y0/max(lum(A0.rgb),1e-3)),-1.6,1.8);
    //
    float back=df*(1.0-(df<0.0?0.3:0.6)*own);
    back=mix(back,df-R0.z*inR,bare);
    float stay=mix(0.0,0.5,smoothstep(0.05,0.12,tx))*(1.0-bare)*(1.0-lead);
    fixT=back*sw*(1.0-stay);
    fixR=(C1.z-B0.z)*sw*(1.0-own);
    fixS=(C1.xy-B0.xy)*2.0*sw*(1.0-own);
    oldR=mix(B0.z,C1.z,sw);
    //
    vec2 e=vec2(1.8)/WC.zw;
    float l0=log2(Y0);
    vec4 nb=vec4(cAt(cu+vec2(e.x,0)),cAt(cu-vec2(e.x,0)),cAt(cu+vec2(0,e.y)),cAt(cu-vec2(0,e.y)));
    float lo=min(l0,min(min(nb.x,nb.y),min(nb.z,nb.w))), hi=max(l0,max(max(nb.x,nb.y),max(nb.z,nb.w)));
    float span=hi-lo;
    if(span>0.12&&take>0.0){
      vec2 wk=vec2((nz(p/vec2(5.0,0.5),83u)-0.5)*1.0,(nz(p/vec2(4.0,0.6),84u)-0.5)*0.3);
      float lc=cAt(cu+wk/WC.zw);
      float u=clamp((lc-lo)/span,0.0,1.0);
      kept=(lo+span*smoothstep(0.2,0.8,u)-l0)*smoothstep(0.2,0.45,span)*0.6*sw*take;
    }
  }
  float scuffed=smoothstep(0.52,0.62,oldR);
  float oily=1.0-smoothstep(0.27,0.33,oldR);
  float work=exp(-(p.x*p.x/90000.0+(p.y-30.0)*(p.y-30.0)/50000.0));

  uint bs=uint(G.sd*10.0);
  //
  float fr0, fr1_, fr2_;
  float ft=figure(p,G.bz,G.sd,fr0);
  float ftz=figure(p+vec2(0.0,0.5),G.bz,G.sd,fr1_), ftx=figure(p+vec2(2.0,0.0),G.bz,G.sd,fr2_);
  float fsp=clamp(1.0/max(length(vec2((ftx-ft)/2.0,(ftz-ft)/0.5)),0.02),1.5,40.0);
  G.t=ft; G.ri=floor(ft); G.fr=fract(ft); G.sp=fsp; G.yr=fr1(fh(vec2(G.ri,3.0),bs));
  G.late=smoothstep(0.6,0.9,G.fr)*(1.0-smoothstep(0.9,1.0,G.fr))*(0.4+0.8*G.yr);
  //
  vec2 q=vec2(p.x+G.sd*311.0,fr0);
  q.y+=(nz(q/vec2(25.0,4.0),bs)-0.5)*0.35+(nz(q/vec2(6.0,1.5),bs+50u)-0.5)*0.08;

  //
  uint rh=fh(vec2(G.ri,7.0),bs); vec4 rr=fr4(rh);
  float wobR=(nz(q/vec2(8.0,1.0),bs+51u)-0.5);
  float mm=G.fr*G.sp, left=(1.0-G.fr)*G.sp;
  float ew=clamp(G.sp*mix(0.25,0.45,rr.x),1.0,4.5);
  float early=1.0-smoothstep(ew*0.35,ew*1.25,mm+wobR*0.8);
  float latew=smoothstep(0.4,0.85,G.fr);

  //
  float k0=keep(1.0,tx), k1=keep(0.4,tx), k2=keep(0.2,tx), k3=keep(0.1,tx);
  vec2 fq2=q+vec2(0.0,(nz(q/vec2(3.0,0.8),bs+52u)-0.5)*0.12);
  vec2 b0=streaks(fq2,vec2(22.0,1.0),bs+1u)*k0;
  vec2 b1=k1>0.0?streaks(fq2+3.1,vec2(6.0,0.4),bs+2u)*k1:vec2(0.0);
  vec2 b2=k2>0.0?streaks(fq2+1.7,vec2(2.0,0.18),bs+3u)*k2:vec2(0.0);
  vec2 b3=k3>0.0?streaks(fq2+5.3,vec2(0.8,0.1),bs+4u)*k3:vec2(0.0);
  float k4=keep(0.14,tx);
  //
  float spk=k4>0.0?(nz(fq2/vec2(0.4,0.14),bs+25u)-0.5)*k4:0.0;
  float pale=smoothstep(0.5,0.8,b3.y*0.7+b2.y*0.4+spk*0.8);
  float fz=mix(0.65,1.15,smoothstep(0.25,0.75,nz(q/vec2(16.0,2.5),bs+53u)));
  float fib=(b0.x*0.16+b1.x*0.18+b2.x*0.27+b3.x*0.24+spk*0.35+pale*0.25)*fz-0.01*k2;
  //
  float kF=1.0-smoothstep(0.009,0.015,tx);
  vec2 b4=vec2(0.0); float cellW=0.0;
  if(kF>0.0){
    b4=streaks(fq2+2.9,vec2(0.5,0.036),bs+95u)*kF;
    float gy=fq2.y/0.03; float rw=floor(gy);
    float gx=fq2.x/0.45+fr1(fh(vec2(rw,4.0),bs+96u))*9.0;
    float u=fract(gx)*2.0-1.0, v=fract(gy)*2.0-1.0;
    cellW=(smoothstep(0.45,1.0,abs(v)+0.5*u*u*u*u)-0.3)*kF*(0.5+nz(fq2/vec2(2.0,0.4),bs+97u));
    fib+=(b4.x*0.32+cellW*0.1)*fz;
  }

  //
  //
  float nsub=floor(mix(3.0,8.0,rr.y));
  float sub=G.fr*nsub+0.8*nz(q/vec2(30.0,3.0),bs+5u)+rr.z*5.0;
  float subw=G.sp/nsub, si=floor(sub);
  float subT=(fr1(fh(vec2(si,G.ri),bs+16u))-0.5)*smoothstep(0.25,0.6,nz(vec2(q.x/18.0,si*3.7+G.ri),bs+17u))*keep(subw*0.6,tx);
  float line=abs(fract(sub)-0.5)*subw;
  float subL=band(line,0.04+0.07*rr.w,tx)*smoothstep(0.35,0.6,nz(vec2(q.x/12.0,si*3.7+G.ri),bs+6u))*(0.4+0.6*latew);
  //
  float par=0.0;
  if(k2>0.0){ float pp=G.fr*G.sp/0.32+wobR*2.0; par=band((fract(pp)-0.5)*0.32,0.025,tx)*smoothstep(0.55,0.7,nz(vec2(q.x/1.5,floor(pp)*1.9),bs+18u))*latew*k2; }
  float grad=(smoothstep(0.0,1.0,G.fr)-0.5)*mix(0.12,0.34,rr.w);
  //
  float bw=max(0.09,tx*0.6);
  float edgeR=band(left-bw+wobR*0.1,bw,tx)*(0.6+0.6*G.yr);

  //
  float rb=max(rubbed(p,60.0,11u,0.15+0.45*work),0.8*rubbed(p+13.0,24.0,12u,0.12+0.35*work));
  float edgeN=nz(q/vec2(12.0,0.8),21u)*0.6+nz(q/vec2(4.0,0.25),22u)*0.4;
  float wear=smoothstep(0.2,0.2+max(0.12,tx*1.2),rb*1.15+(edgeN-0.5)*0.7+G.late*0.25-0.35)*step(0.001,rb);
  //
  int bi=boardOf(G.bz); vec4 BF=FC2[bi];
  //
  float aa=clamp(tx/G.sp,0.005,0.5);
  float seen=1.0-smoothstep(0.25,0.6,tx/G.sp);
  //
  float rf=nz(vec2(q.x/16.0+G.ri*7.0,G.fr*min(G.sp,12.0)/0.8),bs+65u);
  float rf2=nz(vec2(q.x/40.0,G.t*1.3),bs+66u);
  float lw0=mix(0.56,0.8,rr.y)+(rf2-0.5)*0.1;
  //
  float open_=smoothstep(5.0,14.0,G.sp)*(1.0-smoothstep(0.3,0.6,tx));
  lw0=mix(lw0,1.0-min(1.0-lw0,2.6/G.sp),open_);
  float frj=G.fr+(rf-0.5)*0.08*keep(0.8,tx);
  float lateB=smoothstep(lw0-mix(0.22,0.1,open_),min(lw0+0.08,0.95),frj);
  lateB=lateB*lateB*(1.0-smoothstep(1.0-max(aa*1.2,0.04),1.0,G.fr));
  lateB=mix(0.2,lateB,seen);
  float along_=nz(vec2(q.x/110.0,G.ri*1.37),bs+62u);
  //
  float bold=mix(0.7,1.35,smoothstep(0.3,0.7,nz(vec2(q.x/160.0,G.t/5.0),bs+68u)));
  float yrK=mix(0.5,1.25,G.yr)*mix(0.7,1.15,along_)*bold;
  float ringT=(mix(0.22,0.12,open_)-lateB)*mix(0.64,0.8,smoothstep(0.13,0.25,tx))*yrK;
  //
  float ew2=clamp(G.sp*0.045,0.25,0.5)*mix(0.7,1.3,rr.z);
  float endL=band(left-ew2,ew2,max(tx,0.1))*yrK*seen*mix(0.85,1.0,smoothstep(0.13,0.25,tx));
  //
  float zone=nz(vec2(G.t/4.0,q.x/400.0),bs+55u)-0.5;
  float zone2=nz(vec2(G.t/1.3,q.x/200.0),bs+56u)-0.5;
  //
  float gt=G.t/3.0, gf=fract(gt), gi=floor(gt);
  float gaa=clamp(tx/(G.sp*3.0),0.01,0.5);
  float grpB=smoothstep(0.3,0.9,gf); grpB*=grpB*(1.0-smoothstep(1.0-gaa,1.0,gf));
  float grpK=mix(0.5,1.2,fr1(fh(vec2(gi,5.0),bs)))*(1.0-smoothstep(0.3,0.6,tx/(G.sp*3.0)));
  float farK=smoothstep(0.2,0.7,tx);
  float grpT=(0.25-grpB)*grpK*mix(0.12,0.8,farK);
  //
  float wt=G.t/7.0, wf=fract(wt); float waa=clamp(tx/(G.sp*7.0),0.02,0.5);
  float wideB=smoothstep(0.3,0.85,wf)*(1.0-smoothstep(1.0-waa,1.0,wf));
  grpT+=(0.3-wideB)*mix(0.5,1.2,fr1(fh(vec2(floor(wt),6.0),bs)))*0.4*farK;
  //
  float sk=nz(vec2(q.x/220.0,G.t/2.2),bs+58u);
  float streak=smoothstep(0.62,0.85,sk)*(0.6+0.4*nz(q/vec2(40.0,1.5),bs+59u));
  //
  float pc=early*smoothstep(0.35,0.8,nz(vec2(q.x/10.0,mm/0.7+G.ri*5.0),bs+63u))*yrK*keep(0.6,tx);
  float rip=sin(q.x/3.5+nz(q/vec2(30.0,20.0),bs+60u)*6.0)*smoothstep(0.6,0.85,nz(q/vec2(90.0,40.0),bs+61u))*keep(6.0,tx);
  float fibL=(rf-0.5)*keep(0.8,tx)+(nz(vec2(q.x/60.0,G.t*2.0),bs+64u)-0.5)*keep(1.5,tx);
  //
  vec4 vD=tx<0.3?vessels(q,vec2(7.0,0.9),clamp(0.15+0.5*early,0.0,0.7),0.16,tx,bs+67u):vec4(0.0);
  float midK=smoothstep(0.05,0.12,tx);
  float fig=ringT-endL*0.65+zone*0.32+zone2*0.28+grpT-streak*0.2-pc*0.25*seen+rip*0.03+fibL*0.22-(vD.x-0.05)*0.4*midK;
  //
  float boardT=BF.z*(1.0+0.2*farK)+(nz(vec2(p.x/500.0,float(bi)*3.0),90u)-0.5)*0.12;
  //
  float undo=0.0;
  {
    float o3=vn(vec2(G.q.x/200.0,G.q.y/6.0)+G.sd*1.7);
    undo=((G.fib-0.5)*0.32+(o3-0.5)*0.12+0.15*G.oldLate)*2.3*0.3;
  }
  //
  float jd=p.y-G.bz.x<G.bz.y-p.y?p.y-G.bz.x:p.y-G.bz.y;
  float inner_=step(WR.y+1.0,p.y-jd)*step(p.y-jd,WR.y+WR.w-1.0);
  float jw=0.4+0.25*nz(vec2(p.x/120.0,floor(p.y-jd)),91u);
  float joint=band(jd,max(jw,tx*mix(0.6,0.4,farK)),tx)*inner_*mix(1.0,0.7,farK);
  float arris=band(abs(jd)-max(jw,tx*0.6)-0.9,0.6,tx)*inner_;
  float jshade=(1.0-smoothstep(0.5,5.0+tx*2.0,abs(jd)))*inner_;

  //
  float biteM=nz(q/vec2(10.0,1.0),23u)*0.6+nz(q/vec2(3.0,0.4),24u)*0.4;
  vec4 SC=scuffs(p,tx,biteM*0.7+lateB*0.3);
  float hand=handled(p);
  //
  float hn=nz(p/vec2(70.0,14.0),25u)*0.6+nz(p/vec2(30.0,4.0),26u)*0.4;
  hand=smoothstep(0.28,0.6,hand+(hn-0.5)*0.4)*smoothstep(0.02,0.1,hand);
  float worn=max(max(wear,scuffed*0.7),SC.x);

  //
  float clump=0.55+0.9*smoothstep(0.2,0.8,nz(q/vec2(14.0,1.5),bs+7u));
  float ringK=mix(0.75,1.2,rr.x*0.5+G.yr*0.5);
  float mid=1.0-smoothstep(0.2,0.8,G.fr);
  float dA=clamp((0.1+0.45*early)*ringK*clump,0.0,0.75);
  float dB=clamp((0.28+0.3*mid)*clump*ringK,0.0,0.8);
  float dC=clamp((0.25+0.25*(1.0-latew))*clump,0.0,0.8);
  float kA=keep(0.2,tx), kB=keep(0.14,tx), kC=keep(0.08,tx);
  vec4 vA=kA>0.0?vessels(q,vec2(2.8,0.36),dA,0.065,tx,bs+8u)*vec4(kA,kA,1.0,kA):vec4(0.0);
  vec4 vB=kB>0.0?vessels(q+vec2(1.3,0.13),vec2(1.6,0.26),dB,0.05,tx,bs+9u)*vec4(kB,kB,1.0,kB):vec4(0.0);
  vec4 vC=kC>0.0?vessels(q+vec2(0.4,0.07),vec2(1.0,0.16),dC,0.032,tx,bs+10u)*vec4(kC,kC,1.0,kC):vec4(0.0);
  float id=vA.x>=max(vB.x,vC.x)?vA.z:vB.x>=vC.x?vB.z:vC.z;
  float dark=mix(0.45,1.2,fract(id*5.3));
  float pore=min(vA.x+vB.x*0.8+vC.x*0.6,1.0);
  float depth=max(vA.y,max(vB.y*0.75,vC.y*0.5));
  float wall=max(vA.w,vB.w*0.8)*(1.0-pore);
  //
  float meanP=dA*0.13*kA+dB*0.11*kB+dC*0.09*kC;
  float lostP=dA*0.13*(1.0-kA)+dB*0.11*(1.0-kB);
  float filled=step(0.93-0.15*worn,id)*pore;
  if(kF>0.0){
    //
    float sg=q.x/0.4+id*7.0+q.y*2.0, seg=fract(sg);
    float ring_=band((seg-0.5)*0.4,0.015,tx)*pore*kF*step(0.55,fr1(fh(vec2(floor(sg),floor(id*500.0)),bs+99u)));
    float pit=(nz(q/vec2(0.05,0.025)+id*40.0,bs+98u)-0.5)*kF;
    dark*=1.0-0.3*ring_+pit*0.6;
    depth*=1.0-0.3*ring_;
  }

  //
  float rz=smoothstep(0.3,0.7,nz(q/vec2(30.0,12.0),bs+11u));
  float lean=(fr1(fh(vec2(1.0,2.0),bs))-0.5)*0.5;
  float stretch=mix(1.0,1.8,G.cutA);
  vec3 ry=tx<0.3?rays(q,vec2(3.6,1.4),0.1+0.3*rz,tx,bs+12u,lean*0.5,vec2(0.9*stretch,0.11)):vec3(0.0);
  vec3 ry2=k2>0.0?rays(q+3.0,vec2(1.3,0.6),0.15+0.35*rz,tx,bs+13u,lean,vec2(0.3,0.07))*vec3(k2,1.0,1.0):vec3(0.0);
  float rayT=ry.x*(ry.y<0.65?0.22:-0.16)*(0.6+0.8*ry.z)+ry2.x*(ry2.y<0.6?0.24:-0.14);

  //
  float sdn=0.15+0.45*work;
  vec2 s1=vec2(0.0), s2=vec2(0.0);
  if(tx<0.3){ s1=drag(p,26.0,tx,31u,sdn*0.4+0.4*SC.w); s2=drag(p+7.0,11.0,tx,32u,sdn*0.3+0.2*rb+0.5*SC.w); }
  float cut=max(s1.x,s2.x*0.8), lip=max(s1.y,s2.y);

  //
  vec4 M=gM0*sw*(1.0-0.3*held), N=gM1*sw;
  float bite=0.8+0.4*clamp(0.5+(G.fib-0.5)*1.5+(G.late-0.2),0.0,1.0);
  float fresh=clamp(M.y*bite*1.5,0.0,1.0), grime=clamp(M.z*bite*1.6,0.0,1.0);
  //
  float thin=1.0-N.w;
  float inCut=N.z;
  float markT=log2(mix(1.0,mix(1.85,1.85,thin),fresh)*(1.0+fresh*fib*0.3)*(1.0-mix(0.6,0.55,thin)*grime)*(1.0-mix(0.2,0.15,thin)*M.x));
  markT+=N.x*log2(0.4)+N.y*log2(2.1);

  //
  float relT=0.0, relC=0.0, relH=0.0, gouge=0.0;
  if(inR>0.0&&tx<0.3&&lit>0.0){
    float tear=(nz(q/vec2(6.0,0.4),81u)-0.5)*0.7+(b2.x)*0.15;
    vec2 jit=vec2((nz(q/vec2(3.0,0.5),82u)-0.5)*0.6,tear*0.45);
    float e=WDT*2.0;
    vec4 xp=relief(p+vec2(e,0),0.5), xm=relief(p-vec2(e,0),0.5), zp=relief(p+vec2(0,e),0.5), zm=relief(p-vec2(0,e),0.5);
    vec4 lo=min(min(min(xp,xm),min(zp,zm)),R0), hi=max(max(max(xp,xm),max(zp,zm)),R0);
    vec4 c=relief(p+jit,0.0);
    vec4 span=max(hi-lo,vec4(1e-3));
    vec4 u=clamp((c-lo)/span,0.0,1.0);
    vec4 st=lo+span*smoothstep(0.3,0.7,u);
    vec4 wgt=smoothstep(vec4(0.06,0.04,0.05,0.1),vec4(0.25,0.15,0.15,0.4),span)*take*inR;
    vec4 dl=(st-R0)*wgt;
    relC=dl.x*0.9+dl.y*0.5;
    relT=dl.z+held*take*(fib*0.3+tear*0.25);
    relH=held*take*(tear*0.025+b1.y*0.015);
    //
    float small=inR*(1.0-lead)*smoothstep(1.5,4.0,G.seam);
    relC+=small*clamp((1.0-R0.x)/max(R0.x,0.3),-0.25,1.0)*0.05;
    relT-=small*R0.z*0.04;
  }
  if(lead>0.0&&tx<0.3){
    //
    vec2 lq=LD.zw;
    float rag=(nz(lq/vec2(9.0,0.8),87u)-0.5)*0.4+(nz(lq/vec2(3.0,0.3),88u)-0.5)*0.12;
    float D0=max(LD.y,0.6);
    float d0=geoAt(p+vec2(rag*1.5,rag*0.5))/D0;
    float e=0.6;
    vec2 gr=vec2(geoAt(p+vec2(e,0.0))-geoAt(p-vec2(e,0.0)),geoAt(p+vec2(0.0,e))-geoAt(p-vec2(0.0,e)))/(2.0*e)/D0;
    float gsl=length(gr);
    //
    float sd_=(d0-0.12)/max(gsl,0.04);
    float aw=max(tx,0.2);
    float inside=smoothstep(-aw,aw,sd_);
    float lipL=(1.0-smoothstep(0.1,0.35+aw,abs(sd_+0.3)))*step(0.02,gsl);
    float under=(1.0-smoothstep(0.0,1.6,sd_))*inside;
    //
    float face=clamp(dot(gr/max(gsl,1e-3),WSUN),-1.0,1.0)*smoothstep(0.02,0.15,gsl);
    float deep=smoothstep(0.3,0.9,d0);
    float strand=streaks(lq,vec2(12.0,0.7),85u).x*keep(0.6,tx);
    float strand2=streaks(lq+9.0,vec2(4.0,0.3),86u).x*keep(0.3,tx);
    float cleft=smoothstep(0.7,1.0,d0)*smoothstep(0.2,0.6,nz(lq/vec2(10.0,1.0),89u)+0.2);
    float k=lead*inR*mix(0.6,1.0,smoothstep(0.04,0.12,tx));
    gouge=inside*lead*inR;
    relT+=k*(inside*(0.15+face*0.2+strand*0.3+strand2*0.2-deep*0.12-cleft*0.25)-under*(0.1+0.35*max(-face,0.0))+lipL*0.2*smoothstep(0.3,0.7,nz(lq/vec2(6.0,2.0),92u)));
    relC+=k*(inside*(face*0.2-deep*0.08)-under*max(-face,0.0)*0.25);
    relH+=k*(inside*(strand*0.08+strand2*0.03)-inside*0.12);
  }

  //
  float open=1.0-0.5*oily;
  float pk=1.0-0.6*max(inCut,held*0.8);
  float far=smoothstep(0.03,0.07,tx);
  float tone=fib*0.42*(1.0+0.3*worn)*(1.0+0.6*far)+b0.x*0.08*midK;
  tone+=(grad-subL*0.2+subT*0.16+par*0.25+0.012-edgeR*0.3+0.02)*seen;
  float pg=1.0+0.35*far;
  tone+=(-(pore-filled)*dark*1.15*pk*(1.0-0.3*oily)+meanP*0.85*pk-(lostP-0.06*(1.0-kA))*0.5)*pg;
  tone+=filled*0.3+wall*0.15;
  tone+=rayT*(1.0+0.4*far)-0.004;
  //
  tone+=(G.old-0.03)*0.8*take+undo;
  tone+=wear*(0.1+0.05*G.late)-0.012*(0.5+work);
  tone+=cut*0.3-0.004;
  float figK=mix(0.7,0.84,smoothstep(0.04,0.12,tx))*mix(1.0,1.55,smoothstep(0.13,0.25,tx))*(1.0-0.6*max(held,gouge));
  tone+=fig*figK*(1.0-0.15*hand)*mix(1.0,0.6,farK)+boardT;
  float sck=mix(0.35,0.6,smoothstep(0.05,0.12,tx));
  tone+=(SC.x*(0.1+0.08*lateB+0.15*(biteM-0.5))+SC.y*0.7-SC.z*0.35)*sck;
  tone-=hand*0.2*(1.0-0.6*farK);
  tone+=-joint*1.3+arris*0.14-jshade*0.08;

  D.tone=tone*uTune.x;
  D.fix=fixT+markT+relT+kept;
  D.tint=clamp(-fig*0.9*figK+BF.w+0.08+SC.y*0.2+hand*0.5+(pore*dark-meanP)*0.5-wear*0.1+fresh*0.1+grime*0.5-fib*0.4+grad*1.0-subT*0.5,-1.0,1.0);
  D.aux=clamp(SC.y*0.04*sck+wear*0.02+fresh*0.05+cut*0.05+filled*0.25+N.y*0.6+ry.x*0.08,0.0,1.0);
  //
  D.rough=clamp(fixR+SC.x*0.12+SC.y*0.12-(hand*0.2-0.06)*(1.0-farK)-lateB*0.04+rip*0.03+(pore-meanP)*0.2*open+wear*0.1+cut*0.15+fib*0.05+fresh*0.15+grime*0.08-ry.x*0.1+N.x*0.3,-0.45,0.45);
  float crown=(b1.x*0.006+b2.x*0.004+b3.x*0.0015+b0.x*0.01+b4.x*0.0012+cellW*0.0008)*fz;
  float seamK=smoothstep(0.3,1.5,G.seam);
  float relK=1.0+1.0*smoothstep(0.06,0.25,tx);
  D.height=((-depth*0.035*open*pk+crown*(1.0+worn)+(latew-0.3)*0.03*(0.5+worn)+(lateB-0.2)*0.03*relK*(1.0-0.6*hand)-endL*0.03*relK+(grpB-0.25)*grpK*0.3*farK-SC.y*0.05+SC.z*0.015+rip*0.03-edgeR*0.012-subL*0.005-cut*0.012+lip*0.004+ry.x*0.005)*seamK
    -joint*0.3*max(1.0,tx*3.0)-M.x*mix(0.3,0.22,thin)-inCut*0.012*(b2.x+0.5)+M.w*0.012+N.y*0.03+N.x*0.04+relH)*uTune.y;
  D.slope=fixS;
  //
  D.color.x=clamp(((lateB-0.2)*0.6*seen-endL*0.5-depth*1.2*pk+meanP+b0.x*0.25+b1.x*0.25+b2.x*0.2-SC.y*0.6-cut*0.6-subL*0.3)*(1.0-0.5*hand)*seamK-joint*1.2-M.x*2.2+M.w*0.5+0.03,-1.0,1.0)*(1.0-gouge);
  D.cavity=-(depth-meanP*0.6)*0.15*open*pk+relC-joint*0.25;
  //
  float gls=hand*(0.8+0.25*lateB)*(0.8+0.4*nz(p/vec2(40.0,3.0),27u));
  D.variance=clamp(gls*(1.0-0.8*max(SC.x,max(inCut,gouge)))*(1.0-joint),0.0,1.0);
  return D;
}`;
}

const SWEEPS = [
  [54, -20, 0.55, 24, 9, 1, 3],
  [66, 8, 0.8, 20, 8, -1, -2.5],
  [48, 30, 0.4, 20, 9, 1, 2.5],
  [76, 32, 1.2, 14, 7, -1, 1.5],
  [16, -48, 0.2, 26, 7, 1, -2],
  [-22, -47, 0.5, 16, 7, -1, 2],
  [14, 47, -0.25, 22, 7, -1, 2],
  [-48, -6, 1.0, 22, 8, 1, -2.5],
  [-40, 32, 0.5, 16, 7, -1, 2],
  [76, -40, 0.6, 14, 7, -1, 1.5],
  [-18, 46, 0.2, 14, 6, 1, 1.5],
  [-40, -36, 0.6, 14, 6, 1, 1.5],
];

const GATHERS = [
  [2, 46, 3, 1, 3],
  [2, 24, 1, 0.8, -2],
  [2, -34, 4, 1, -3],
  [2, -64, 2, 0.8, 1.5],
  [3, -48, 3, 1, 2.5],
  [3, -8, 2, 0.85, -3],
  [3, 40, 4, 1, 2],
  [0, -30, 3, 1, -3],
  [0, 8, 2, 0.8, 2],
  [0, 38, 3, 0.95, 3.5],
  [1, -34, 2, 0.9, 2.5],
  [1, -6, 4, 1, -2],
  [1, 36, 2, 0.85, 3],
];
const FOLDS = (() => {
  let s = 20261;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const out = [];
  for (const [k, at, n, g, lean] of GATHERS) {
    let t = at - (n - 1) * 2.6;
    const lead = Math.floor(rnd() * n);
    for (let i = 0; i < n; i++) {
      const far = Math.abs(i - lead) / Math.max(n - 1, 1);
      const len = (19 - 8 * far) * (0.75 + 0.4 * rnd()) * (0.7 + 0.3 * g);
      const fan = lean + (i - (n - 1) / 2) * 1.8 + (rnd() - 0.5) * 2.5;
      const near = Math.abs(i - lead);
      out.push([
        k,
        t,
        len * 0.75,
        fan,
        (near > 1 ? 0 : near ? 0.6 : 1) * g * (1.15 - 0.35 * far) * (0.85 + 0.3 * rnd()),
        0.85 + 0.6 * rnd(),
        (rnd() - 0.5) * 1.6,
        rnd(),
      ]);
      t += 2.8 + 5.5 * rnd() * rnd() + 1.2;
    }
  }
  return out;
})();

export function feltSource(C, texW, X = {}) {
  const cs = Math.cos(C.rot || 0),
    sn = Math.sin(C.rot || 0),
    S = X.sun || [-0.66, 0.38, -0.65];
  const kx = S[0] * cs - S[2] * sn,
    kz = S[0] * sn + S[2] * cs,
    kl = Math.hypot(kx, kz) || 1;
  const H = X.hem;
  return `
uniform sampler2D uFA,uFT,uHem;
uniform float uHasT;
const vec2 FS=${v2([C.w, C.d])}, FC=${v2(C.c)}, FKEY=${v2([kx / kl, kz / kl])};
float fEdge(float a){ ${C.edgeGLSL} }
vec4 fOld(vec2 p,float mm){ return textureLod(uFA,p/FS+0.5,max(log2(mm/${f(C.w / texW)}),0.0)); }

//
vec2 tufts(vec2 p,float cell,uint s){
  vec2 g=p/cell, c0=floor(g); float acc=0.0, tn=0.0, ws=0.05;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 c=c0+vec2(i,j); vec4 r=fr4(fh(c,s));
    vec2 d=rot(r.z*3.1416)*(g-(c+0.15+0.7*r.xy));
    d*=vec2(0.8,1.35)/mix(0.7,1.15,fract(r.w*5.7));
    float v=exp(-dot(d,d)*3.2)*mix(0.6,1.3,r.w);
    acc=acc+v-acc*v*0.5;
    float w=v*v*v; tn+=w*(fract(r.x*9.1+r.y)-0.5); ws+=w;
  }
  return vec2(acc,tn/ws);
}
const vec4 SA[${SWEEPS.length}]=vec4[${SWEEPS.length}](${SWEEPS.map((w) => v4(w.slice(0, 4))).join(',')});
const vec4 SB[${SWEEPS.length}]=vec4[${SWEEPS.length}](${SWEEPS.map((w) => v4([w[4], w[5], w[6], 0])).join(',')});
//
float comb(vec2 l,vec2 cell,uint s){
  float gy=l.y/cell.y; float rw=floor(gy), fy=gy-rw; float o=0.0;
  for(int j=0;j<2;j++){
    float r0=rw+float(j); uint lr=fh(vec2(r0,5.0),s);
    float gx=l.x/cell.x*mix(0.7,1.4,fr1(lr))+fr2(lr)*20.0; float c0=floor(gx), fx=gx-c0;
    float v=mix(fr1(fh(vec2(c0,r0),s)),fr1(fh(vec2(c0+1.0,r0),s)),smoothstep(0.2,0.8,fx))-0.5;
    float w=j==0?1.0-fy:fy; o+=v*w*w*(3.0-2.0*w);
  }
  return o*2.4;
}
//
//
vec2 locks(vec2 l,vec2 cell,float tx,uint s,float turn){
  vec2 g=l/cell; vec2 c0=floor(g); vec2 o=vec2(0.0);
  float kf=keep(cell.y*0.3,tx);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 c=c0+vec2(i,j); vec4 r=fr4(fh(c,s));
    vec2 d=(g-(c+0.15+0.7*r.xy))*cell;
    float hl=cell.x*mix(0.55,0.95,r.z), hw=cell.y*mix(0.45,0.8,r.w);
    if(dot(d,d)>hl*hl) continue;
    d=rot((fract(r.x*7.3+r.w*3.7)-0.5)*turn)*d;
    float t=d.x/hl; if(abs(t)>=1.0) continue;
    d.y-=(fract(r.z*7.1)-0.5)*hw*1.2*(t*t-0.3);
    //
    float prof=t< -0.2?sqrt(max(1.0-pow2((t+0.2)/0.8),0.0)):pow(max(1.0-pow2((t+0.2)/1.2),0.0),0.8);
    float y=d.y/max(hw*prof,1e-3); if(abs(y)>=1.0) continue;
    float body=(1.0-smoothstep(0.3,1.0,abs(y)))*smoothstep(0.0,0.4,prof);
    float st=(nz(vec2(d.x/(hl*0.6)+r.x*20.0,d.y/(cell.y*0.3)+r.y*20.0),s+1u)-0.5)*kf;
    float id=fract(r.w*5.3+r.x*3.1)-0.5;
    //
    o.x+=body*(id*1.0+(t*0.9-0.1)*0.6+st*0.7);
    o.y+=body*(0.6+0.4*id+st*0.5);
  }
  return o;
}
//
vec4 sweeps(vec2 c,float tx){
  vec4 o=vec4(0.0);
  for(int i=0;i<${SWEEPS.length};i++){
    vec4 A=SA[i], B=SB[i]; vec2 d=c-A.xy; if(dot(d,d)>A.w*A.w*2.0) continue;
    vec2 l=rot(-A.z)*d; float t=l.x/A.w; l.y-=B.z*(t*t-0.5);
    if(abs(l.y)>B.x*1.7||abs(t)>1.4) continue;
    uint s=uint(i)*7u+400u;
    float s0=comb(l,vec2(8.0,2.4),s);
    float wid=B.x*(0.8+0.2*smoothstep(-1.0,-0.3,t));
    float side=abs(l.y)/wid;
    float ends=t>0.0?t*0.95+0.1:(-t)*0.95;
    float e=max(side,ends)-s0*0.35;
    float m=1.0-smoothstep(0.6,1.1,e);
    if(m<=0.0) continue;
    vec2 lk=locks(l,vec2(6.0,2.2),tx,s+1u,0.35);
    float st=s0*0.35+lk.x*0.9;
    o.x=mix(o.x,B.y,m); o.y=max(o.y,m); o.z=mix(o.z,st,m); o.w=mix(o.w,lk.y-0.5,m);
  }
  return o;
}
const vec4 PA[${FOLDS.length}]=vec4[${FOLDS.length}](${FOLDS.map((v) => v4(v.slice(0, 4))).join(',')});
const vec4 PB[${FOLDS.length}]=vec4[${FOLDS.length}](${FOLDS.map((v) => v4(v.slice(4))).join(',')});
${
  H
    ? `//
vec4 stitchAt(int k,float t,int o){ int i=clamp(int(floor((t+96.0)/2.0)),0,95); return texelFetch(uHem,ivec2(i,k*3+o+1),0); }
const float THR=${f(H.r)};`
    : 'const float THR=0.42;'
}
Detail feltDetail(vec2 p,float tx){
  Detail D=dNone();
  vec2 c=p-FC; float rc=length(c);
  vec2 hl=(c-vec2(-50.0,8.0))/vec2(30.0,35.0), hr=(c-vec2(62.0,40.0))/vec2(34.0,30.0);
  float worn=clamp((exp(-dot(hl,hl))+0.7*exp(-dot(hr,hr)))*0.7+0.6*(1.0-smoothstep(30.0,54.0,rc)),0.0,1.0);
  float form=0.0;
  if(uHasT>0.5){ vec4 T=textureLod(uFT,p/FS+0.5,2.0); worn=max(worn*0.6,T.y); form=T.w; }
  float loft=1.0-0.2*clamp(worn,0.0,1.0);
  float ea=atan(p.y,p.x), er=fEdge(ea), esl=(fEdge(ea+0.01)-fEdge(ea-0.01))/0.02;
  float ed=(er-length(p))*er/sqrt(er*er+esl*esl);
  float body=smoothstep(7.0,11.0,ed)*(1.0-0.5*form);

  //
  vec2 w=p+(vec2(nz(p/6.0,41u),nz(p/6.0+9.0,42u))-0.5)*3.0;
  float m1=nz3(w/10.0,43u)-0.5, m2=(nz2(w/3.0,46u)-0.5)*keep(1.5,tx), m3=(nz2(w/0.9,48u)-0.5)*keep(0.5,tx);
  vec2 ow=p+(vec2(nz(p/7.0,304u),nz(p/7.0,305u))-0.5)*3.0;
  float drift=nz(ow/6.0,301u)*0.5+nz(ow/2.2,302u)*0.3+nz(ow/0.9,306u)*0.2-0.5;

  //
  float kf=keep(0.07,tx);
  float under=0.0;
  if(kf>0.0){
    vec2 a=rot(0.6)*p, b=rot(2.1)*p, c2=rot(2.9)*p;
    under=((nz(a/vec2(0.5,0.06),60u)-0.5)+(nz(b/vec2(0.5,0.06),61u)-0.5)+(nz(c2/vec2(0.5,0.06),62u)-0.5))*0.8*kf;
    float kF=1.0-smoothstep(0.009,0.015,tx);
    if(kF>0.0) under+=((nz(a/vec2(0.3,0.022)+3.0,67u)-0.5)+(nz(b/vec2(0.3,0.022)+5.0,68u)-0.5)+(nz(c2/vec2(0.3,0.022)+7.0,69u)-0.5))*0.7*kF;
  }
  float deep=0.9*smoothstep(0.07,0.03,tx);
  vec4 F=gM0; float cov=F.a;
  float ft=F.x+(under*0.6-deep)*(1.0-cov);
  //
  vec2 tw=p+(vec2(nz(p/1.7,63u),nz(p/1.7,64u))-0.5)*0.7;
  float kt=keep(0.5,tx);
  vec2 t1=tufts(tw,2.6,65u), t2=kt>0.0?tufts(tw+4.0,1.15,66u):vec2(0.6,0.0);
  t2=mix(vec2(0.6,0.0),t2,kt);
  float tuft=(t1.x-0.6)*0.65+(t2.x-0.6)*0.5;
  float tk=mix(0.55,0.8,smoothstep(0.04,0.12,tx))*(0.5+0.5*body);
  float soft=mix(1.0,0.7,smoothstep(0.04,0.12,tx));
  float fg=mix(1.0,1.400,smoothstep(0.02,0.06,tx));
  float tone=(m1*0.35+m2*0.3+m3*0.25+drift*0.3)*loft*soft+ft*(ft>0.0?1.3:1.5)*uTune.z*loft*fg+0.120*smoothstep(0.02,0.06,tx)*(1.0-smoothstep(0.08,0.14,tx));
  tone+=(tuft*0.32+t1.y*0.14+t2.y*0.16)*tk*loft;

  //
  float inner=smoothstep(6.5,11.0,ed)*smoothstep(30.0,35.0,rc);
  vec4 sw=sweeps(c,tx)*inner;
  //
  vec2 nq=rot(-0.55)*p; nq.y+=(nz(p/30.0,460u)-0.5)*8.0;
  vec2 nq2=rot(-1.7)*p; nq2.y+=(nz(p/30.0+5.0,461u)-0.5)*8.0;
  float pick=smoothstep(0.42,0.6,nz(p/22.0,466u));
  vec2 L1=locks(nq,vec2(5.4,2.1),tx,462u,0.6), L2=locks(nq2,vec2(5.0,2.0),tx,464u,0.6);
  vec2 lk=mix(L1,L2,0.1+0.8*pick)*1.1;
  float broadL=mix(comb(nq,vec2(9.0,3.0),463u),comb(nq2,vec2(8.5,2.8),465u),pick);
  float lie=(lk.x*0.85+broadL*0.35)*inner*(1.0-0.75*sw.y);
  float lieH=(lk.y-0.5)*inner*(1.0-0.75*sw.y);
  //
  float seat=exp(-pow2((rc-33.0)/0.8));
  float seatL=exp(-pow2((rc-34.8)/0.9));
  float press=seat;
  //
  bool vert=abs(p.x)/FS.x>abs(p.y)/FS.y; float side=vert?(p.x>0.0?1.0:2.0):(p.y>0.0?3.0:4.0);
  float per=(vert?p.y:p.x)+side*300.0;
  float hemT=0.0, hemH=0.0, hemC=0.0, thr=0.0, pkM=0.0, pkH0=0.0;
  if(ed<28.0){
    float aa=max(tx,0.06);
    float t=vert?p.y:p.x; int hk=int(side)-1;
    vec2 inward=vert?vec2(-sign(p.x),0.0):vec2(0.0,-sign(p.y));
    vec2 alongV=vert?vec2(0.0,1.0):vec2(1.0,0.0);
    float chan=0.0, hole=0.0, swell=0.0, ply=0.0;
    float sp=per/3.6+1.6*vn(vec2(per/22.0,side));
${
  H
    ? `    for(int o=-1;o<=1;o++){
      vec4 S=stitchAt(hk,t,o); if(S.w<=0.0) continue;
      vec2 l=rot(-S.z)*(p-S.xy);
      float dch=length(vec2(max(abs(l.x)-S.w,0.0),l.y));
      chan=max(chan,1.0-smoothstep(THR*0.85,THR*1.3+aa,dch));
      hole=max(hole,1.0-smoothstep(0.2,0.42+aa,length(vec2((abs(l.x)-S.w-0.05)*0.8,l.y))));
      swell=max(swell,exp(-pow2((dch-THR*1.5-0.5)/0.4)));
      thr=max(thr,band(l.y,THR*0.8,tx)*(1.0-smoothstep(S.w-aa,S.w+aa,abs(l.x))));
    }`
    : `    {
      float si_=floor(sp), st=fract(sp), r1=h1(si_+11.0), r2=h1(si_+57.0);
      float line=4.0+(vn(vec2(per/30.0,side+3.0))-0.5)*2.0;
      float u0=0.1+0.15*r1, ul=0.45+0.25*r2, u=(st-u0)/ul;
      float has=step(0.15,r1);
      float along=(st-u0-ul*0.5)*3.6, hl=ul*1.8;
      float off=ed-line-(clamp(u,0.0,1.0)-0.5)*(r2-0.5);
      float dch=length(vec2(max(abs(along)-hl,0.0),off));
      chan=(1.0-smoothstep(0.45,0.75+aa,dch))*has;
      hole=(1.0-smoothstep(0.25,0.5+aa,length(vec2(abs(along)-hl-0.1,off))))*has;
      float tw=0.42*(0.6+0.4*sqrt(max(1.0-pow(clamp(abs(along)/hl,0.0,1.0),4.0),0.0)));
      thr=band(off,tw,tx)*(1.0-smoothstep(hl-aa,hl+aa,abs(along)))*has;
      ply=sin((along+off*1.2)*9.0)*keep(0.5,tx);
      swell=exp(-pow2((dch-1.1)/0.4))*has;
    }`
}
    //
    float hw=6.0+(vn(p/25.0+3.0)-0.5)*1.5;
    float fold=band(ed-hw-0.55,0.3,max(tx,0.1));
    float foldL=band(ed-hw+0.6,0.4,max(tx,0.15));
    float crown=sin(clamp(ed/hw,0.0,1.0)*3.14159);
    //
    float pk=0.0, pkS=0.0, pkH=0.0;
    float lit=dot(alongV,FKEY); lit=(lit<0.0?-1.0:1.0)*max(abs(lit),0.6);
    for(int j=0;j<${FOLDS.length};j++){
      vec4 A=PA[j]; if(A.x!=float(hk)||abs(t-A.y)>14.0) continue;
      vec4 B=PB[j]; if(B.x<=0.0) continue;
      float v=(ed-hw-0.4)/A.z; if(v<0.0||v>1.0) continue;
      float x=(t-A.y-A.w*v*v-B.z*sin(v*3.14159))*lit;
      float fall=pow(1.0-v,1.1)*smoothstep(0.0,0.1,v)*B.x;
      float w=mix(0.9,0.45,v)*B.y;
      float cr=(1.0-smoothstep(0.0,w*1.3+aa*1.2,abs(x)))*fall;
      //
      float W=mix(2.6,1.3,v)*B.y;
      float sh=x<0.0?exp(-pow2(x/W)):exp(-pow2(x/(W*0.6)));
      float rd=exp(-pow2((x-W*0.75)/(W*0.5)));
      pk=max(pk,cr);
      pkS+=fall*(rd*0.7-sh*0.8);
      pkH+=fall*(rd*0.5-sh*0.6-cr*0.3);
      pkM=max(pkM,fall*max(sh,rd));
    }
    pkS=clamp(pkS,-1.0,1.0)*0.500; pk*=0.500; pkH*=0.500; pkM*=0.500;
    hemT=-chan*0.6*(1.0-thr)-hole*0.9+thr*(${H ? '0.3' : '0.7+0.2*ply'})+swell*0.15-fold*0.6+foldL*0.25+(crown-0.6)*0.2*step(ed,hw)-pk*0.8*(1.0-0.5*uHas.z)+pkS*0.65*(1.0-uHas.z);
    hemH=-chan*0.25-hole*0.3+thr*0.3+swell*0.1-fold*0.4+crown*0.3*step(ed,hw)+pkH*0.8; pkH0=pkH*0.8;
    hemC=-chan*0.25*(1.0-thr)-fold*0.15-pk*0.2+pkS*0.15*(1.0-uHas.z);
  }
  //
  float rub=(1.0-smoothstep(0.5,3.0,ed+(nz(p/2.0,483u)-0.5)*2.0))*smoothstep(0.5,0.7,nz(vec2(per/14.0,side*5.0),484u));
  float mk=mix(0.5,1.0,smoothstep(0.03,0.1,tx))*(1.0-0.6*pkM);
  float napT=(sw.x*0.12+sw.z*0.6+lie*0.55)*mk*mix(1.0,1.2,smoothstep(0.13,0.25,tx))*0.800;
  //
  if(napT>0.0) napT=napT/(1.0+napT*1.8)*1.25;
  float seatK=0.6-0.4*uHas.z;
  tone+=napT-press*0.45*seatK+seatL*0.1*seatK+hemT+rub*0.2;
  D.tone=tone;
  D.tint=clamp(F.z*0.6+m1*0.4+rub*0.4+thr*0.8,-1.0,1.0);
  D.aux=clamp(gM1.x+rub*0.08+thr*0.3,0.0,1.0);
  D.height=(F.y*0.018*(1.0+4.0*smoothstep(0.04,0.12,tx))+under*0.004)*uTune.w*loft+m2*0.02+tuft*0.08*tk*loft*(1.0-0.6*sw.y)+(sw.w*0.16+lieH*0.15-sw.y*0.03)*mk-press*0.18+seatL*0.06+hemH;
  //
  D.metal=(press*0.18-seatL*0.06-pkH0)*uHas.z;
  D.cavity=tuft*0.1*tk*loft-press*0.09+hemC+(sw.w+lieH)*0.08*mk;
  D.rough=0.0;
  //
  float kc=keep(0.25,tx); vec2 t3=kc>0.0?tufts(tw*1.3+9.0,0.7,470u):vec2(0.6,0.0);
  float nr=1.0-smoothstep(0.03,0.1,tx);
  D.color.x=clamp(((tuft*1.2+(lieH+sw.w-0.1)*0.9*mk)*(1.0-0.3*nr)+(t3.x-0.6)*mix(0.6,0.8,nr)*kc-0.04)*inner*loft,-1.0,1.0)*(1.0-0.7*uHas.z);
  //
  D.variance=body*mix(mix(1.0,0.550,smoothstep(0.02,0.05,tx)),0.3,smoothstep(0.08,0.12,tx));
  return D;
}`;
}
