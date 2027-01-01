export const FIBRES = [
  [1.2, 8, 1.8, 0.07, 0.16, 4, 2],
  [0.5, 30, 0.8, 0.013, 0.9, 1, 0],
  [0.8, 14, 1.5, 0.016, 0.65, 2, 1],
  [1.4, 20, 1.1, 0.04, 0.7, 3, 4],
  [3.0, 1, 3.2, 0.016, 0.9, 2, 3],
];
export const SEG = 8;
const f = (x) => (+x).toFixed(4);

export const STROKE_VS = `
layout(location=0) in vec4 iA; layout(location=1) in vec4 iB; layout(location=2) in vec4 iC; layout(location=3) in vec4 iD;
uniform vec4 uDst;            //
uniform vec4 uPg[${32}];      //
uniform ivec4 uG;             //
uniform vec4 uF0, uF1;        //
uniform vec2 uKey;
out vec4 vQ; flat out vec4 vB; flat out vec4 vC; flat out vec4 vK; flat out vec4 vClip; out vec2 vP;

void main(){
  int seg=gl_VertexID>>1; float side=float(gl_VertexID&1)*2.0-1.0;
  vec4 pg; vec2 p; vB=vec4(0); vC=vec4(0); vQ=vec4(0);
  if(uG.x==1){
    pg=uPg[int(iD.x+0.5)];
    int k=int(iA.w+0.5); float hl=iB.x, hw=iB.y, m=pg.z*1.5;
    vec2 e=(k==20||k==0||k==10)?vec2(hl+m,abs(iC.x)*0.75+max(hw,0.16)*2.6+0.15+m+(k==10?iC.z:0.0)):vec2(hl,hw)*1.4+m+0.05;
    vec2 q=vec2(seg==0?-1.0:1.0,side)*e;
    float cs=cos(iA.z), sn=sin(iA.z);
    //
    vec2 lo=pg.xy-uDst.w*pg.z, hi=lo+uDst.z*pg.z;
    vec2 bb=vec2(abs(cs)*e.x+abs(sn)*e.y,abs(sn)*e.x+abs(cs)*e.y);
    vec2 a0=max(iA.xy-bb,lo), a1=max(min(iA.xy+bb,hi),a0);
    p=mix(a0,a1,vec2(seg==0?0.0:1.0,side*0.5+0.5));
    vec2 dd=p-iA.xy; q=vec2(dd.x*cs+dd.y*sn,-dd.x*sn+dd.y*cs);
    vQ=vec4(q,0,0); vB=iB; vC=iC; vK=vec4(iA.w,pg.z,iA.z,1.0);
  } else {
    int per=uG.y*uG.y*uG.z, id=gl_InstanceID, pi=id/per, r0=id-pi*per;
    int k=r0/(uG.y*uG.y), cc=r0-k*uG.y*uG.y;
    pg=uPg[pi];
    float cell=uF0.x, L=uF0.y, tx=pg.z;
    vec2 mid=pg.xy+64.0*tx;
    vec2 c=floor(mid/cell)-float(uG.y/2)+vec2(cc%uG.y,cc/uG.y);
    uint h=fh(c,uint(uG.w*977+k*31+5));
    vec4 r=fr4(h), s=fr4(fnx(h^0x51edu)), u=fr4(fnx(h^0xa3c59u));
    int kind=int(uF1.y+0.5);
    vec2 o=(c+r.xy)*cell;
    float share=uF1.x;
    //
    vec2 ow=o+(vec2(nz(o/7.0,304u),nz(o/7.0,305u))-0.5)*3.0;
    float drift=nz(ow/6.0,301u)*0.5+nz(ow/2.2,302u)*0.3+nz(ow/0.9,306u)*0.2;
    if(kind==2) share*=0.3+1.4*drift;
    if(kind==3) share*=0.5+drift;
    float hl=L*mix(0.35,1.0,r.w*0.6+r.w*r.w*0.4);
    vec2 lo=pg.xy-uDst.w*tx, hi=pg.xy+(uDst.z-uDst.w)*tx;
    if(u.x>share||o.x<lo.x-hl||o.y<lo.y-hl||o.x>hi.x+hl||o.y>hi.y+hl){ gl_Position=vec4(2,2,2,1); vClip=vec4(0); vK=vec4(0); vP=vec2(0); return; }
    //
    vec2 lc=floor(ow/2.5);
    float lay=fr1(fh(lc,303u))*3.14159, layK=fr2(fh(lc,303u));
    float a=r.z*3.14159;
    if(u.y<(kind==2?0.4:0.22)*layK*1.6) a=lay+(r.z-0.5)*0.8;
    vec2 dir=vec2(cos(a),sin(a)), nrm=vec2(-dir.y,dir.x);
    float t=float(seg)/${f(SEG)}*2.0-1.0, x=t*hl;
    float bow=(s.x-0.5)*(kind==3?0.6:0.6)*hl;
    float amp=hl*mix(0.0,0.09,s.y*s.y), fr=mix(2.5,5.5,s.z), ph=s.w*6.2832;
    float y=bow*(t*t-0.4)+amp*sin(t*fr+ph);
    float dy=(2.0*bow*t+amp*fr*cos(t*fr+ph))/hl;
    vec2 n2=normalize(nrm-dir*dy);
    float hw=uF0.z*mix(0.7,1.35,u.z)*uF1.z;
    float e=max(hw,tx*0.5), ext=e*(kind==2?1.3:2.2)+tx;
    p=o+dir*x+nrm*y+n2*side*ext;
    //
    float depth=(float(k)+u.z*0.99)/float(uG.z);
    float g=(fract(u.w*7.31)+fract(s.x*5.17)+fract(r.y*3.77)-1.5)*0.75;
    float tone=g*1.0+(drift-0.5)*0.9+(depth-0.3)*1.1;
    float glint=0.0;
    if(u.w>0.96) tone+=0.25; else if(u.w<0.05) tone-=0.45;
    if(kind==2) tone=(u.w-0.4)*0.8+(drift-0.5)*1.3;
    if(kind==1) tone+=0.06;
    if(kind==4) tone=0.3+g*1.6+(drift-0.5)*1.0+(u.w>0.9?0.6:0.0);
    //
    float across=abs(dot(nrm,uKey));
    tone+=(across-0.64)*0.15;
    if(kind==3){ tone=0.6; glint=mix(0.35,0.8,s.z); }
    vQ=vec4(t,side*ext,hw,0.0);
    vB=vec4(tone,glint,(fract(s.w*9.7)-0.5)*1.4,uF0.w*mix(0.6,1.2,fract(r.z*11.3)));
    vC=vec4(ph,mix(1.5,5.0,s.y),depth,dot(n2,uKey));
    vK=vec4(100.0+float(kind),tx,0.0,0.0);
  }
  int ci=int(pg.w+0.5); vec2 org=vec2(ci%8,ci/8)*uDst.z;
  vClip=vec4(org,org+uDst.z); vP=p;
  vec2 px=org+uDst.w+(p-pg.xy)/pg.z;
  gl_Position=vec4(px/uDst.xy*2.0-1.0,0.0,1.0);
}`;

export const STROKE_FS = `
in vec4 vQ; flat in vec4 vB; flat in vec4 vC; flat in vec4 vK; flat in vec4 vClip; in vec2 vP;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
float edge(float d,float w,float tx){ float e=max(w,tx*0.5); return clamp((e-abs(d))/tx+0.5,0.0,1.0)*(w/e); }
void main(){
  vec2 fc=gl_FragCoord.xy;
  if(fc.x<vClip.x||fc.y<vClip.y||fc.x>vClip.z||fc.y>vClip.w) discard;
  o0=vec4(0); o1=vec4(0);
  int k=int(vK.x+0.5); float tx=vK.y;
  if(k>=100){
    int kind=k-100; float t=vQ.x, d=vQ.y, hw=vQ.z;
    //
    float ends=smoothstep(1.0,kind==3?0.7:0.55,abs(t));
    float dive=kind==3?1.0:0.35+0.65*smoothstep(-0.8,0.5,sin(t*vC.y*1.3+vC.x));
    float a, core;
    if(kind==2){ core=exp(-d*d/(hw*hw)*1.6); a=core*ends*vB.w; o0=vec4(vec3(vB.x,0.3,vB.z)*a,a); o1=vec4(0,0,0,a); return; }
    core=edge(d,hw,tx)*ends*dive;
    float e=max(hw,tx*0.5);
    float sh=(1.0-smoothstep(e*0.6,e*2.2+tx*0.5,abs(d)))*ends*dive*min(1.0,hw*2.5/tx);
    a=clamp(core*vB.w,0.0,1.0);
    float prof=clamp(1.0-abs(d)/e,0.0,1.0);
    float lit=clamp(d/e,-1.0,1.0)*vC.w*0.15;
    //
    float kF=1.0-smoothstep(0.009,0.015,tx);
    if(kF>0.0){
      float crest=1.0-smoothstep(0.0,0.8,abs(d/e-vC.w*0.35));
      float along=nz(vec2(t*9.0+vC.x*13.0,vC.x*31.0),310u)-0.5;
      lit+=kF*((crest-0.45)*0.45+along*0.5+clamp(d/e,-1.0,1.0)*vC.w*0.2);
      prof=mix(prof,sqrt(prof),kF);
    }
    float sa=sh*(kind==3?0.3:0.3)*(1.0-a);
    float A=a+sa;
    vec3 col=vec3(vB.x+lit,0.4+0.3*prof+0.6*vC.z,vB.z)*a+vec3(-0.9,0.0,0.0)*sa;
    o0=vec4(col,A);
    o1=vec4(kind==3?vB.y*core*(0.55+0.45*sin(t*4.0+vC.x)):0.0,core*prof,0.0,A);
    return;
  }
  float L=vB.x, W=vB.y, S=vB.z, sd=vB.w; vec2 q=vQ.xy;
  float kf=keep(0.12,tx);
  if(k==20||k==0){
    float t=q.x/L, tc=t; if(abs(t)>1.0) return;
    if(abs(q.y-vC.x*(t*t-0.5))>abs(vC.x)*0.35+max(W,0.16)*2.6+0.15+tx*2.0) return;
    float u=tc*0.5+0.5, off, prof, w, ch, wide=0.0, bite=0.12, trail=0.45;
    if(k==20){
      float r1=fract(sd*0.731), r2=fract(sd*1.913+0.3), r3=fract(sd*3.117+0.7);
      float tt=tc+(r1-0.5)*0.5*(1.0-tc*tc);
      off=vC.x*(tt*tt-0.5)+vC.x*0.3*(r2-0.4)*sin(tc*3.14159)+(n1(u*L/9.0+sd)-0.5)*W*1.2*vC.w;
      bite=0.04+0.3*r2*r2; trail=0.25+0.6*r3;
      prof=smoothstep(0.0,bite,u)*(1.0-smoothstep(trail,1.0,u));
      float press=0.65+0.7*n1(u*L/(5.0+L*0.25)+sd*3.0);
      wide=smoothstep(0.35,1.0,W);
      float rg=(n1(u*L/1.3+sd*5.0+step(0.0,q.y-off)*9.0)-0.5)*0.7*wide;
      w=W*(0.2+0.8*prof)*press*(1.0+rg);
      ch=mix(1.0,smoothstep(0.2,0.65,n1(u*L/2.5+sd*7.0)*0.55+n1(u*L/11.0+sd)*0.65),vC.w);
    } else {
      off=vC.x*(tc*tc-0.5)+(n1(u*L/6.0+sd)-0.5)*W*0.8*vC.w;
      prof=smoothstep(0.0,0.12,u)*(1.0-smoothstep(0.45,1.0,u));
      w=W*(0.35+0.65*prof)*(0.75+0.5*n1(u*L/3.0+sd*3.0));
      ch=mix(1.0,smoothstep(0.25,0.6,n1(u*L/2.2+sd*7.0)*0.6+n1(u*L/9.0+sd)*0.6),vC.w);
    }
    float y=q.y-off;
    if(abs(y)>max(w,0.16)*1.8+0.12+tx*2.0) return;
    float rag=(nz(vec2(vP.x/2.2,vP.y/0.16)+sd,71u)-0.5)*0.7+(kf>0.0?(nz(vec2(vP.x/0.8,vP.y/0.07)+sd*1.7,72u)-0.5)*0.5*kf:0.0);
    //
    float amt=prof*ch;
    float ww=max(w,0.16)*(0.35+0.65*sqrt(amt))*(1.0+rag*0.3)*0.85;
    float m=edge(y,max(ww,1e-4),tx)*smoothstep(0.0,0.15,amt);
    //
    float stri=nz(vec2(q.x/5.0,y/0.14)+sd,73u)*0.6+nz(vec2(q.x/2.0,y/0.3)+sd,74u)*0.4;
    float st=mix(1.0,0.55+0.9*smoothstep(0.3,0.65,stri),(0.3+0.6*wide)*keep(0.2,tx));
    float c2=clamp(m*S*(0.6+0.7*amt)*st*1.35,0.0,1.0);
    float sec=clamp(1.0-abs(y)/max(ww,tx),0.0,1.0);
    float dep=m*(0.2+0.8*sec)*(0.3+0.7*amt)*S*max(vC.z,0.3);
    float lw=max(ww*0.3,0.03);
    float lip=edge(abs(y)-ww-lw,lw,tx)*amt*S*smoothstep(0.35,0.6,n1(q.x/1.5+sd+step(0.0,y)*7.0));
    o0=vec4(dep,c2*vC.y,c2*(1.0-vC.y),lip*clamp(vC.z*2.5,0.2,1.0));
    o1.z=m*amt; o1.w=m*wide;
  } else if(k==1){
    vec2 e=q/vec2(L,W); if(dot(e,e)>2.2) return; float a=atan(e.y,e.x);
    //
    float fib=nz(vec2(vP.x/2.2,vP.y/0.16)+sd,71u), fib2=nz(vec2(vP.x/0.8,vP.y/0.07)+sd*1.7,72u);
    float rag=(fib-0.5)*0.7+(fib2-0.5)*0.5*kf;
    float r=length(e)*(1.0+vC.x*(vn(vec2(cos(a),sin(a))*1.6+sd)-0.5)*1.2);
    float R=min(L,W), aa=tx/R;
    float rr=r+rag*0.3;
    float cres=vC.w>0.0?mix(1.0,smoothstep(-0.5,0.2,e.x+rag*0.3),vC.w):1.0;
    //
    float soft=mix(0.04,0.3,smoothstep(-0.6,0.6,e.x))+aa;
    float inside=1.0-smoothstep(0.7-soft,0.7+aa,rr);
    float wall=(1.0-smoothstep(0.7-soft*2.2,0.72+aa,rr))*(0.75+0.25*(1.0-clamp(rr,0.0,1.0)));
    float core=(1.0-smoothstep(0.15-soft*0.5,0.6+aa,rr))*cres;
    float lip=(1.0-smoothstep(0.0,0.08+aa,abs(rr-0.8)))*cres*smoothstep(0.2,-0.6,e.x);
    float g=1.0; o1.w=inside*cres*S;
    o0=vec4(wall*cres*S*0.8*g,core*vC.z*S*g,core*vC.y*S*(0.55+0.7*fib)*g,lip*S*0.4*g);
    o1.z=inside*cres*S;
  } else if(k==10){
    //
    float t=q.x/L; if(abs(t)>1.0) return;
    float off=vC.x*(t*t-0.5)+vC.z*sin(t*vC.w+sd);
    float prof=sqrt(max(1.0-t*t,0.0));
    float m=edge(q.y-off,max(W*0.6*prof,1e-4),tx)*S;
    if(vC.y>0.5) o1.y=m; else o1.x=m;
  } else {
    //
    vec2 e=q/vec2(L,W); float a=atan(e.y,e.x);
    float aa=tx/max(min(L,W),1e-3);
    if(k==6){
      float n=5.0+floor(fract(sd*3.1)*3.0), sc=(a/6.2832+0.5)*n+sd;
      float i0=floor(sc), fr=sc-i0;
      float R=mix(h1(mod(i0,n)+sd*7.0),h1(mod(i0+1.0,n)+sd*7.0),fr)*0.5+0.5;
      float r=length(e)/R+(nz(q/0.08+sd,75u)-0.5)*0.4;
      float m=(1.0-smoothstep(1.0-aa,1.0+aa,r))*S;
      o1.x=m*(0.6+0.5*nz(q/0.1+sd*3.0,76u));
    } else {
      float r=length(e)*(1.0+0.25*sin(a*3.0+sd*5.0));
      float hair=nz(vec2(q.x/0.5,q.y/0.06)+sd,77u)*0.5+nz(vec2(q.y/0.4,q.x/0.07)+sd*2.0,78u)*0.5;
      float m=(1.0-smoothstep(0.75-aa,0.85+aa,r+(hair-0.5)*0.9))*S;
      o1.y=m*(0.7+0.5*hair);
    }
  }
}`;
export const share = [1, 1, 1, 0.3, 1];

export function lod(kind, l, tx, hw, op) {
  if (kind === 0) return l <= 0 ? [1, 1, op] : [0.5, 1.3, op];
  if (kind === 1) return l < 2 ? [1, 1, op] : [0.35, 1.4, op];
  if (kind === 2) return l < 4 ? [1, 1, op] : [0.5, 1.6, op];
  if (kind === 4) return l < 2 ? [0, 1, 0] : l === 2 ? [1, 1, op] : [0.45, 1.8, op];
  return [1, l > 1 ? 1.5 : 1, op];
}
