//
//
//
import {
  B1,
  B2,
  BLEN,
  E0,
  EH,
  R0,
  RS,
  RLEN,
  S0,
  SW,
  SH,
  SPER,
  NS,
  ND,
  S_0,
  HN,
  HW,
  HH,
  HLEN,
  HWID,
  H1,
  H2,
  HLAYER,
  TILT,
} from './chasm-bridge-data.js';

import { WOOD_API } from './span-wood-api.js';
import { WOOD_FN, WOOD_LIGHT } from './span-wood-glsl.js';
const f = (v) => (Number.isInteger(v) ? v + '.' : String(v));
//
export const LIGHT = {
  key: 1.22,
  sat: 1.12,
  keyPri: 0.2,
  sky: 1.0,
  deep: 0.25,
  inKey: 0.1,
  bounce: 0.11,
  far: 0.32,
  rim: 0.6,
  gather: 0.5,
  form: 1.5,
  near: 1.0,
  cast: 0.8,
  crowd: 0.3,
  grain: 0.6,
  hewn: 0.35,
  under: 0.45,
  rake: 1.0,
  knee: 0.22,
  kneeK: 2,
  grime: 0.85,
  rust: 0.75,
  rust2: 0.4,
  soot: 0.72,
  cut: 0.82,
  chk: 1,
  chkW: 1,
  svK: 0.8,
  belly: 0.18,
  ...WOOD_LIGHT,
  ...(globalThis.CB_LIGHT || {}),
};
export const CBSKIN = /* wgsl */ `
fn cbT(p:vec2f) -> vec4f {return textureSampleLevel(wAtlas,sLin,p/wU.misc.yz,.0);}
// one board at a level; u and v in 0..1
fn cbB(b:f32,uv:vec2f,lv:f32,base:f32) -> vec4f {
let sc=exp2(-lv);let per=2.*exp2(lv);let sz=vec2f(512.,32.)*sc;
let y0=select(select(.0,${f(B1)},lv>.5),${f(B2)},lv>1.5);
let o=vec2f((b-per*floor(b/per))*sz.x,base+y0+floor(b/per)*sz.y);
return cbT(o+clamp(uv*sz,vec2f(.5),sz-.5));}
// tileable drips, q in metres; x across the fall of water, y down it
fn cbR(q:vec2f,ft:f32,base:f32) -> vec4f {
let lv=clamp(floor(log2(max(ft*${f(RS / RLEN)},1.))),.0,3.);let sz=${f(RS)}*exp2(-lv);
var o=vec2f(.0,${f(R0)});
if (lv>.5) {o=vec2f(${f(RS)},${f(R0)}+select(select(.0,256.,lv>1.5),384.,lv>2.5));}
return cbT(vec2f(o.x,o.y+base)+clamp(fract(q/${f(RLEN)})*sz,vec2f(.5),vec2f(sz-.5)));}
// one hewn face at a level; layer 0 surface, 1 relief
fn cbH(b:f32,uv:vec2f,lv:f32,base:f32) -> vec4f {
let sc=exp2(-lv);let per=exp2(lv);let sz=vec2f(${f(HW)},${f(HH)})*sc;
let y0=select(select(.0,${f(H1)},lv>.5),${f(H2)},lv>1.5);
let o=vec2f((b-per*floor(b/per))*sz.x,base+y0+floor(b/per)*sz.y);
return cbT(o+clamp(uv*sz,vec2f(.5),sz-.5));}
// forged iron: near black, hammered, with worn bright edges, a few blooms of rust and bolt heads on plates
fn cbIron(v:wkV2F,P:wkPart,N:vec3f) -> wkSurface {var s=wkdefaultSurface(N);
let shape=v.mat.w & 15u;let sd=f32(P.n.y >> 16u)/65535.;let lp=v.ext.xyz;let ft=max(g_foot,1e-4);
let ax=P.x.xyz;let ay=P.y.xyz;let az=cross(ax,ay);let L=P.o.w;let face=v.mat.z;let boxy=shape==0u||shape==9u;
let odd=(face & 1u)==1u;let hw=select(P.y.w,P.x.w,odd);let ac=select(lp.z,lp.y,odd);let td=select(az,ay,odd);let side=boxy&&face<4u;
let Ld=frame.sunDir.xyz;let V=normalize(frame.camPos.xyz-v.wpos);
let q=select(vec2f(lp.x+lp.y*2.,lp.z+lp.y*.5),vec2f(lp.x,ac),side);
let n=wkT(13,q*1.1+sd*7.,vec2f(ft*1.1,.0),vec2f(.0,ft*1.1));
let g=gsF(12,dot(v.wpos.xz,vec2f(.8,.6))+sd*9.,-v.wpos.y,vec2f(1.3,2.6),vec2f(ft)).grbg;
var c=vec3f(.011,.0105,.011)*(.7+.6*n.g)*(.85+.3*fract(sd*7.7));
var nrm=N;var edge=.0;var head=.0;var rust=gsS(.62,.85,g.a*.6+n.b*.6+(fract(sd*3.1)-.5)*.3)*.6;
if (side) {
let ea=hw-abs(ac);let ex=min(lp.x,L-lp.x);let e=min(ea,ex);
let ew=max(.014,ft*.8);
edge=(1.-gsS(ew*.4,ew+ft*.5,e+(n.b-.5)*.012))*gsS(2.,5.,min(2.*hw,L)/ft);
let out_=select(ax*select(-1.,1.,lp.x>L*.5),td*sign(ac),ea<ex);
nrm=normalize(N+out_*edge*.9);
// the edge that turns to the sun or the sky is worn bright
let lit=saturate(dot(out_,Ld)*1.5+.5*out_.y-.1);
c=mix(c,vec3f(.085,.082,.08),edge*lit*.75);
rust=max(rust,(1.-gsS(.0,.08,e))*gsS(.5,.75,g.b)*.7*(1.-edge*.5));
// bolt heads along a plate
if (face==0u&&L>.4&&hw>.07&&P.g.x<.5) {
let nb=clamp(round(L/.32),2.,8.);let pitch=(L-.2)/(nb-1.);let bi=clamp(round((lp.x-.1)/pitch),.0,nb-1.);
let rows=select(.0,hw*.55,hw>.16);
let d=vec2f(lp.x-.1-bi*pitch,select(ac,ac-sign(ac+1e-4)*rows,rows>.0));let r=min(.04,hw*.35);
let sq=max(abs(d.x),abs(d.y));let vis=gsV(r*3.,ft);
head=gsL(sq,r,ft)*vis;
nrm=normalize(nrm+(ax*d.x+td*d.y)/r*.9*head);
let dn=vec2f(-ax.y,-td.y);let along=dot(d,dn);let off=abs(dot(d,vec2f(-dn.y,dn.x)));
rust=max(rust,max((1.-gsS(r,r*1.8,length(d)))*.5,(1.-gsS(r*.4,r*1.2,off))*step(.0,along)*(1.-gsS(.0,.3,along))*.5)*vis*(1.-head));
c*=1.-.5*vis*(1.-head)*(1.-gsS(r,r*1.6,sq));}
} else if (!boxy) {
// rods and bolt heads: a worn line of light along the side that faces the sun
let H=normalize(V+Ld);let gl=pow(saturate(dot(N,H)),10.);
edge=gl*.7;
if (shape!=1u&&shape!=12u) {c*=1.6;rust=max(rust,.3*fract(sd*3.3));}
c=mix(c,vec3f(.09,.088,.086),saturate(edge)*.8);}
c=mix(c,mix(vec3f(.035,.022,.016),vec3f(.055,.032,.022),g.b),rust*.5*(1.-head));
c=mix(c,vec3f(.045,.044,.043),head*.8);
let far=gsS(70.,160.,distance(v.wpos,frame.camPos.xyz));
s.albedo=c*mix(1.,.9,far);s.normal=nrm;s.roughness=mix(mix(.85,.6,saturate(edge+head)),.92,rust);s.spec=mix(mix(.15,.9,saturate(edge+head)),.15,rust);g_sh=.65;
s.ao=select(.9,.6+.4*saturate(P.g.z),(P.m.x & 2097152u)!=0u);
return s;}
${WOOD_API}
${WOOD_FN}
fn cbWood(v:wkV2F,P:wkPart,N:vec3f) -> wkSurface {var s=wkdefaultSurface(N);let S=wParts[u32(P.g.y)-2u];
if (S.o.x>19.5) {return woodIron(v,P,N,cbIron(v,P,N));}
let kind=i32(S.o.x)-10;let base=S.o.w;
let L=P.o.w;let h=vec2f(P.x.w,P.y.w);let ax=P.x.xyz;let ay=P.y.xyz;let az=cross(ax,ay);
let sd=f32(P.n.y >> 16u)/65535.;let sid=floor(sd*60000.);
let face=v.mat.z;let lp=v.ext.xyz;let F=f32(face);let foot=g_foot;let isEnd=face>=4u;let odd=(face & 1u)==1u;
let across=select(lp.z,lp.y,odd);let hw0=select(h.y,h.x,odd);let tdir=select(az,ay,odd);
let qx=select(g_dlx.xz,g_dlx.xy,odd);let qy=select(g_dly.xz,g_dly.xy,odd);let fx=max(abs(qx.x)+abs(qy.x),foot*.5);let fy=max(abs(qx.y)+abs(qy.y),foot*.5);
let fl=u32(S.y.w);let age=S.c.w;let lam=kind==3;let chord=(fl & 16u)!=0u;let line=(fl & 32u)!=0u;let rib=(fl & 64u)!=0u;let longR=(fl & 128u)!=0u;let nRow=f32(fl >> 8u);
// shadow cast by proud neighbours and crowding among them
var CS=vec4f(.0);
if (nRow>.0) {let mr0=floor(S.y.x/${f(SPER)});CS=cbT(vec2f((S.y.x-mr0*${f(SPER)})*${f(SW)}+clamp(lp.x/L*${f(SW)},.5,${f(SW - 0.5)}),base+${f(S0)}+nRow*${f(SH)}+mr0+.5));}
let ord=f32(P.m.y & 255u)/255.;let hb=f32((P.m.y >> 8u) & 65535u);let hasSim=(P.m.y >> 24u)!=0u;
// this member's own history
let mi=S.y.x;let mr=floor(mi/${f(SPER)});
let M=cbT(vec2f((mi-mr*${f(SPER)})*${f(SW)}+clamp(lp.x/L*${f(SW)},.5,${f(SW - 0.5)}),base+${f(S0)}+mr*${f(SH)}+select(F,.0,isEnd)+.5));
let dyw=ax.y*lp.x+ay.y*lp.y+az.y*lp.z;let depth=S.g.x-dyw;let st=S.g.y+S.g.z*lp.x+S.g.w;
let pk=u32(P.g.z+.5);let dmp=f32(pk >> 8u)/255.;let runK=f32(pk & 255u)/196.;
var run=.0;
if (runK>.0) {run=cbT(vec2f(clamp((st-(${f(S_0)}))/${f(NS)}*1024.,.5,1023.5),base+${f(E0)}+clamp(depth/${f(ND)}*${f(EH)},.5,${f(EH - 0.5)}))).x*runK;}
let Ld=frame.sunDir.xyz;let sunF=dot(N,Ld);
let shelter=gsS(-.2,-.8,N.y);let up=gsS(.2,.9,N.y);
let camD=distance(v.wpos,frame.camPos.xyz);
let lod=camD/max(wU.wind.w,300.);
// rough close timber, drawn while a pixel is small enough on the wood to hold it
let nb=select(.0,wU.cage[3].w*(1.-gsS(.04,.065,lod))*(1.-gsS(90.,120.,camD)),frame.camPos.w<1e8);
var ao=1.;var sh=1.;var sl=vec2f(.0);var iron=.0;var nut=.0;var c:vec3f;var rim=.0;var form=.0;var rel=1.;
// the sun in the plane of the face
let lt=vec2f(dot(Ld,ax),dot(Ld,tdir));
let dose=M.y;
// height along the stick, 0 at its foot and 1 at its head; level sticks count as midway
let upT=mix(.5,select(1.-lp.x/L,lp.x/L,ax.y>.0),gsS(.3,.7,abs(ax.y)));
// each face weathers by the sun and rain it takes: tops and sun faces bleach, sheltered faces keep their brown
var silv=S.x.w+(dose-.62)*${f(LIGHT.svK)}*age-shelter*.2;
var wX=vec4f(.0);var wY=vec4f(.0);var wZ=vec4f(.0);
// damp rises from the foot of a stick and runoff darkens it where a streak crosses
let zk=(1.-.14*dmp*(1.3-upT))*(1.-.3*saturate(run));
let core=S.x.rgb*zk;let grey=S.c.rgb*mix(1.,zk,.85);
if (isEnd) {
// open end grain stands out pale against the faces
let opened=f32((fl >> select(0u,1u,face==5u)) & 1u);
let d=lp.yz-(vec2f(fract(sd*7.3),fract(sd*3.1))-.5)*h;let rr=length(d);
let ev=gsV(min(h.x,h.y)*1.5,foot);
c=mix(core,grey,saturate(silv)*.8);
let e1=fract(sd*5.7);
c=mix(c*vec3f(.8,.76,.72),mix(c,vec3f(dot(c,vec3f(.33))),.25)*mix(1.2+.4*e1,1.05+.35*e1,nb)+vec3f(.012,.01,.008),max(opened,.6*nb));
if (ev>.0) {
let nz=wkT(WT0+3,(lp.yz+e1*3.)*1.7,g_dlx.yz*1.7,g_dly.yz*1.7);
let rp=.035+.02*e1;let ring=gsS(.4,.9,fract(rr/rp+nz.b*1.5))*gsV(rp*1.5,foot);
// splits running out from the pith and a darker weathered rim
let ang=atan2(d.y,d.x)/6.283*5.+e1*7.+nz.b*.4;let ai=floor(ang);
let sp=gsL((fract(ang)-.5)*1.2566*rr,.003+.008*saturate(rr*6.),foot)*step(.65,gsH(ai+sid))*gsS(.0,.05,rr);
let rim=min(h.x-abs(lp.y),h.y-abs(lp.z));
let sp2=gsL(d.y+d.x*(e1-.5)+(nz.b-.5)*.03,.008+.01*saturate(rr*5.),foot)*step(.08,min(h.x,h.y))*step(-.05,d.x*sign(fract(sd*3.9)-.5));
c*=max(.1,1.-ev*(.4*ring+.7*max(sp,sp2*.8)*age+.3*(1.-gsS(.0,.03+.04*nz.b,rim))+.4*(.56-nz.b)+.2*(1.-gsS(.0,.08,rr))));}
} else {
let np0=select(S.o.z,S.o.y,odd);let np=select(np0,max(np0,ceil(2.*hw0/.8)),2.*hw0/np0>.9&&kind!=4);let pw=2.*hw0/np;let pv=select(.0,gsS(1.6,3.5,pw/max(foot,fy*.7)),np>1.);
let pu=clamp((across+hw0)/pw,.0,np-.001);let pi=floor(pu);let pc=(pu-pi-.5)*pw;let split=pv>.3;let hw=select(hw0,pw*.5,split);let ac=select(across,pc,split);
let fid=sid+F*101.+select(.0,pi*17.,split);
let u1=gsH(fid+1.);let u2=gsH(fid+2.);let u3=gsH(fid+3.);let u4=fract(u1*7.13+u3*3.7);let u5=fract(u2*5.31+u1*1.9);
// the board of this face, laid so that a member shorter than a board never crosses its end
let grp=floor(S.y.y/16.);let cnt=select(16.,32.,grp<.5);
let b=grp*16.+floor(fract(S.y.y/cnt+F*.31+select(.0,pi*.37,split))*cnt);
let room=max(${f(BLEN)}-L,.0);
let xs=select(select(lp.x,L-lp.x,u2>.5)+u1*select(${f(BLEN)},room,L<${f(BLEN)}),lp.x+S.y.z+F*2.3,lam);
let vv=clamp(ac/max(hw,.02)*.5+.5,.0,1.);
let uv=vec2f(abs(fract(xs/${f(2 * BLEN)})*2.-1.),select(vv,1.-vv,u3>.5));
let tx=max(fx*${f(512 / BLEN)}*.5,fy*32./max(2.*hw,.05)*mix(.6,.4,nb));
let lv0=log2(max(tx,1.));let lv=clamp(lv0,.0,3.);
var T=vec4f(.5,.5,.03,.08);
// the coarsest level holds on into the middle distance, so that streaks along a stick still read there
if (lv0<5.) {
let l0=min(floor(lv),2.);T=cbB(b,uv,l0,base);
let fr=lv-l0;
if (l0<2.) {if (fr>.05) {T=mix(T,cbB(b,uv,l0+1.,base),fr);}}
else {T=mix(T,vec4f(.5,.5,.03,.08),gsS(2.8,5.,lv0));}
}
let det=1.-gsS(1.8,3.6,lv0);
let grain=(T.x-.5)*(1.+.7*nb);let strk=(T.y-.5)*(1.+.2*nb);
let g2=vec2f(-ax.y,-tdir.y);let gl=length(g2);let gd=g2/max(gl,1e-3);
let vert=gsS(.3,.7,gl);
let upE=-ac/max(hw,.01)*gd.y;
let heavy=gsS(.08,.16,hw);
let e0=lp.x;let e1=L-lp.x;let eD=max(min(e0,e1),.0);
let gx=select(lp.x,lp.x+S.y.z,lam);
// close by: sawn figure and fibre of the authored boards
var fig=.0;var fib=.0;var gry=.0;var ck2=.0;var streak=.5;var nc=.0;
t2wPre(mi,face,vec2f(lp.x,across+hw0),frame.camPos.xyz-v.wpos,select(ay,az,odd));
if (nb>.0) {
let lay=WT0+i32(u1*2.99);let flip=select(1.,-1.,u5>.5);let row=floor(fract(u2*7.3+F*.37)*4.);
let wk=vec2f(flip*(.22+.14*u4),min(.22/(2.*max(hw,.05)),.5));
let wuv=vec2f(gx*wk.x+u1*7.+F*.37,(row+.5)*.25+ac*wk.y);
let ta=wkT(lay,wuv,qx*wk*.7,qy*wk*.7);
nc=nb*step(.02,ta.r+ta.g+ta.b);
let tb=wkT(lay,wuv+vec2f(.0,max(.003,fy*wk.y)),qx*wk*.7,qy*wk*.7);
fig=clamp((ta.r-.27)*2.6,-.7,1.3)*nc;
fib=clamp((ta.g-.86)*5.,-1.5,1.)*nc;
gry=clamp((ta.b-.47)*2.6,-1.2,1.2)*nc;
ck2=saturate((.66-ta.g)*3.5)*nc;
sl=vec2f(.0,(tb.r-ta.r)*1.6+(tb.g-ta.g)*2.)*nc;
let hz2=select(vec2f(.0,1.),vec2f(-gd.y,gd.x),gl>.2);let gd2=select(vec2f(1.,.0),gd,gl>.2);let q=vec2f(gx,ac);
let dk=vec2f(.45+.25*u2,.16);let dq=vec2f(dot(qx,hz2),dot(qx,gd2))*dk;let eq=vec2f(dot(qy,hz2),dot(qy,gd2))*dk;
let tm=wkT(WT0+3,vec2f(dot(q,hz2),dot(q,gd2))*dk+vec2f(u4*3.+F*.31,u1*5.),dq,eq);
streak=mix(.5,tm.r*.5+tm.g*.5,nc);}
silv+=(strk*.6+grain*.4)*age+upE*.1*vert+(gry*.08-fig*.05)*age;
let sv=max(gsS(.2,.8,silv),select(.08,.0,line)*age);
c=mix(core,grey,sv);
if (np>1.) {let pk2=fract(u2*3.7+u1);let seg=select(floor(lp.x/(4.+2.5*u3)+u4+.5),.0,lam);let u7=mix(u2,gsH(fid+seg*7.+3.),.6*(1.-nb));c*=mix(1.,mix(.66,1.25,u7),pv);c*=mix(vec3f(1.),mix(vec3f(.95,1.,1.08),vec3f(1.04,1.,.95),pk2),pv);}
// each face of a stick takes its own cast
c*=select(.93+.14*u3,1.,line);
// sun faces pale toward tan, sheltered faces stay a deeper brown
if (!line) {c*=mix(vec3f(.92,.86,.82),vec3f(1.05,1.05,1.05),gsS(.25,.85,dose)*(.4+.6*age));}
c*=1.+grain*(.9+.6*age)*(1.-.4*nc);
c*=1.+strk*(.5+.25*age);
// slow drift of tone along each stick, which survives into the middle distance
if (!line) {c*=1.+(gsN(gx*.55+sid*.37)-.5)*(.1+.12*age)*select(1.,.6,rib);}
if (longR) {c*=1.+(gsN(gx*.3+sid*.11)-.5)*.4*(1.-nb);}
var hck=.0;var hfr=.0;
if (nb>.0) {
let gi=(.75+.5*fract(u3*3.91+F*.27))*(.5+.5*age);
let ru=vec3f(fract(u1*5.1),fract(u4*3.3),fract(u5*6.7));
let ring=gsRing(gx,ac,hw,ru,fid,fy,gry);
// bands of raised grain, two or three rings together, that weather has left standing
let ring2=gsRing(gx*.6,ac*.42,hw*.42,ru.zxy,fid+7.,fy*.42,gry);
let rk=nb*gi*(.35+1.*gsN(gx*.9+fid*1.3));
let rk2=nb*gi*(.5+.8*gsN(gx*.7+fid*2.1))*.9;
c*=max(.5,1.+(.3-ring.x)*.7*rk+(.3-ring2.x)*.9*rk2-fig*.25*gi+fib*.32*gi+gry*.1*gi);
sl.y+=ring.y*.5*rk+ring2.y*.6*rk2;
c*=1.-.2*sv*gsS(.3,1.2,-gry-fib*.5);
c*=1.-nb*(.06+.18*u4*u4);}
if (nb>.0) {
let gi=(.75+.5*fract(u3*3.91+F*.27))*(.7+.3*age);
if (hb>.0) {
// sculpted relief of a hewn face; wide faces are split above, so it is never stretched far
let pick=fract(u1*3.7+u4*1.3);
let hsel=select(select(floor(pick*6.),6.+floor(pick*3.),(grp>1.5&&grp<2.5)||(sv>.75&&u5<.5)),9.+floor(pick*3.),lam||age<.6);
let fx1=select(1.,-1.,u2>.5);let fy1=select(1.,-1.,u3>.5);
let kx=clamp(.2/max(hw,.14),.7,1.2);let hx=select(fx1*lp.x*kx+u1*${f(HLEN)},lp.x+S.y.z+F*2.3+u4*5.,lam);
let ky=.5/clamp(hw,.14,.42);
let huv=vec2f(abs(fract(hx/${f(2 * HLEN)})*2.-1.),clamp(.5+fy1*ac*ky,.0,1.));
let mir=select(1.,-1.,fract(hx/${f(2 * HLEN)})>.5)*fx1;
let hl=clamp(log2(max(max(fx*${f(HW / HLEN)}*.35,fy*ky*${f(HH)}*.4),1.)),.0,2.);
let h0=min(floor(hl),1.);let hfr2=hl-h0;
var HA=cbH(hsel,huv,h0,hb);var HB=cbH(hsel,huv,h0,hb+${f(HLAYER)});
if (hfr2>.1) {HA=mix(HA,cbH(hsel,huv,h0+1.,hb),hfr2);HB=mix(HB,cbH(hsel,huv,h0+1.,hb+${f(HLAYER)}),hfr2);}
let tn=(HA.x-.5)*gi*nb;let bl=(HA.y-.5)*nb;
rel=clamp(1.+tn*${f(LIGHT.grain)},.35,1.7);c*=rel;
let c0=mix(core,grey,sv);c*=mix(vec3f(1.),mix(core,grey,saturate(sv+bl*1.8))/max(c0,vec3f(.01)),nb*age*${f(LIGHT.hewn)});
hck=gsS(.3,.8,HA.z)*nb*(.7+.3*age)*select(1.,.6,lam)*.55;hfr=HA.w*nb*.5;
let tl=(HB.xy-.5)*${f(2 * TILT)}*vec2f(mir,fy1);
sl+=tl*1.5*nb*gi*${f(LIGHT.hewn)};
// the relief shades itself from the side the sun stands on
let ly=lt.y*fy1;let hor=select(HB.z,HB.w,ly>.0);
let el=max(sunF,0.)/max(length(vec2f(ly,max(sunF,0.))),1e-3);
sh*=mix(1.,gsS(hor-.12,hor+.12,el+.1),.4*nb);
ao*=1.-.35*saturate((HB.z+HB.w)*.5-.1)*nb;
}}
// water and grime
var Rn=vec4f(.15,.1,.5,.1);
if (foot<.25&&!line) {let gd2=select(vec2f(.0,1.),gd,gl>.2);let hz2=vec2f(-gd2.y,gd2.x);
// over a built-up chord the water crosses every ply
let q=vec2f(xs,across)+vec2f(u1*7.,u3*7.);
let rq=select(vec2f(dot(q,hz2),dot(q,gd2)),vec2f(st,depth),chord);
Rn=mix(cbR(rq,foot,base),Rn,gsS(.12,.25,foot));}
let drip=(Rn.x*.8+Rn.y*.5)*vert;
var wet=M.z*(.75+strk*1.2+(streak-.5)*.4+(rel-1.)*-.5)+run*.6*vert+drip*(.2+.6*M.z+.6*run)-.12-.03*ord;
// rain standing on the upper edge of a level timber runs down its face in fingers
let lie=gsS(.5,.9,abs(gd.y))*vert;
let fg=saturate((streak-.3)*1.8)*.5*nc+Rn.x*.6+Rn.y*.3;
wet+=lie*(1.-gsS(.0,.06+.5*fg,hw0+across*gd.y))*.5*gsS(.3,.7,Rn.z);
if (!lam&&!line) {wet+=(1.-gsS(.0,.25+.5*(strk+.5)+.2*nb*(1.5-rel),eD))*(.5+.3*nb);}
wet+=gsS(.3,1.,-upE+strk)*gsS(.35,.7,abs(gd.y))*.3;
let above=S.f.y+dyw;wet+=(1.-gsS(.0,2.5+3.*(strk+.5),above))*.5;
// checks, held open a little further off so that they still read
var chk=saturate(T.z*(1.+lv*1.2))*det*(.5+.5*age)*select(1.,.5,lam)*(1.-.5*nb);
chk=max(chk,ck2*age*.7);
let cv=gsV(hw*2.4,fy);
if (cv>.0&&age>.3&&hw>.05) {
let kv=cv*age;
var cc=.0;var cz=.0;
if (nb>.0) {
// a few long, deep checks toward the heart of the stick
let r0=fract(u5*3.3+u4);
let a1=gsChk(gx+u4*9.,ac,hw,1.2+1.4*u5,select(.5+.4*r0,.25,lam),(.011+.006*heavy)*${f(LIGHT.chkW)},fid,fy);
let a2=gsChk(gx+u3*5.,ac,hw,.6+.6*u4,select(.3+.3*r0,.1,lam),(.008+.003*heavy)*${f(LIGHT.chkW)},fid+57.,fy);
cc=a1.x*nb*.7;cz=a1.y*nb*.6;}
if (!lam) {
// splits running in from the ends
let eh=gsH(fid+select(21.,31.,e1<e0));
if (eh<.45) {let et=saturate(1.-eD/(.5+1.3*fract(eh*9.)));let ew=(.012+.014*heavy)*et*sqrt(et)*(.7+.6*gsN(lp.x*5.+fid));
let ed=ac-((fract(eh*17.)-.5)*hw*.9+(gsN(lp.x*1.7+fid)-.5)*.04);let ww=max(ew,fy*.5);
cc=max(cc,gsL(ed,ww,fy)*min(1.,ew/ww*3.)*saturate(et*4.));
cz+=clamp(ed/(ww+.015),-1.,1.)*(1.-gsS(ww,ww+.02,abs(ed)))*et;}
// one long shake down some of the heavier sticks
let sk=fract(u1*8.3+u3*2.1);
if (sk<(.15+.35*heavy)*(1.-.6*nb)&&L>1.5) {let c0=L*(.1+.3*fract(sk*13.));let cl=min(L-c0-.2,1.+2.4*fract(sk*7.3));let t=(lp.x-c0)/max(cl,.1);
if (t>.0&&t<1.) {let prof=saturate(min(t,1.-t)*5.);let w=(.012+.01*heavy)*prof*(.6+.8*gsN(lp.x*3.7+fid));
let d=ac-((fract(sk*31.7)-.5)*hw*.6+(gsN(lp.x*.9+fid)-.5)*.2*hw+(gsN(lp.x*3.7+fid)-.5)*.015);let ww=max(w,fy*.55);
cc=max(cc,saturate(gsL(d,ww,fy)*min(1.2,w/ww*3.2)));wet+=(1.-gsS(ww,ww+.04,abs(d)))*prof*.35;
cz+=clamp(d/(ww+.015),-1.,1.)*(1.-gsS(ww,ww+.035,abs(d)))*prof;}}}
cc*=mix(1.,.75,nb);chk=max(chk,cc*kv);sl.y-=cz*.7*kv;
// the wall of a check that faces the sun catches it, the other lies in its own shadow
let wall=-cz*clamp(lt.y*2.5,-1.,1.);
c*=1.+.6*saturate(wall)*(1.-cc)*kv;sh*=1.-.6*saturate(-wall)*kv;}
// worn arrises show the browner wood under the grey
let wr=T.w*det*(.4+.6*age);
c=mix(c,mix(core,grey,.5)*1.35,wr*.6*(1.-.5*nb));
let edge=hw-abs(ac);let ev=gsV(hw*1.4,fy);
sl.y+=sign(ac)*.4*(1.-gsS(.0,max(.04,fy),edge))*ev*(1.-nb)+grain*1.2*det*(1.-nb);
// the outer arris of the whole member: rounded by wear, bright where it turns to the sun
let edge0=hw0-abs(across);let ev0=gsV(hw0*1.6,fy);
if (ev0>.0&&!line) {
let sg=sign(across);let an=gsN(gx*1.3+sid+F*13.+sg*50.);let an2=gsN(gx*4.1+sid*.7+sg*20.);
let wear=max((.014+.03*gsS(.4,.9,an)+.04*gsS(.65,.9,an2))*min(1.2,hw0/.13)*(.5+.5*age),fy*mix(1.1,.7,nb));
let wn=(1.-gsS(wear*.55,wear+fy*.6,edge0+gry*.012))*ev0;
let toSun=clamp(sg*lt.y*2.2,-1.,1.);let toSky=clamp(sg*tdir.y*1.5,-1.,1.);
let chip=wn*gsS(.62,.75,an2*.6+an*.5)*nb;
c=mix(c,mix(core,grey,.35)*1.2,chip*.5);
c*=1.-.25*wn*nb*(1.-chip);
sl.y+=sg*.55*wn*nb;
// light caught on the arris, held a pixel wide so that it reads further off
let rk0=wn*(.75+.25*ord)*mix(select(.6,.35,longR),.3,nb);
rim=rk0*saturate(toSun+.25);
c*=1.+rk0*(.22*saturate(toSky)+.1)-.25*rk0*saturate(-toSky-.2*toSun);}
if (nb>.0&&ev>.0&&!line) {let vn=ac/max(hw,.01);sl.y+=(vn*(fract(u4*3.1)-.5)*.5+vn*vn*vn*.3)*nb;}
// the body of the member: modelled across its whole width as one heavy solid, bright on the side that
// turns to sun and sky and falling away on the other. Held while the member spans a few pixels.
if (!line&&kind!=4) {
let vn0=clamp(across/max(hw0,.01),-1.,1.);
let toward=clamp(lt.y*1.4+tdir.y*1.1,-1.,1.);
let fv=gsS(1.5,4.,2.*hw0/max(foot,fy*.7));
let body=vn0*toward;
let fk=fv*mix(1.,.22,nb)*(.55+.45*ord+select(.0,.3,longR))*${f(LIGHT.form)};
form=(.5*gsS(-.2,.8,body)-1.3*gsS(-.3,.8,-body))*fk;
// each stick of a bundle rounds off on its own
if (np>1.) {let b1=clamp(pc/max(pw*.5,.01),-1.,1.)*toward;form+=(.4*b1-.5*gsS(.2,1.,-b1))*pv*mix(1.,.2,nb)*${f(LIGHT.form)};}}
let grime=gsS(.2-.05*nb,.95,wet+dmp*.12+(Rn.z-.5)*.2)*(.3+.7*age);
c=mix(c,c*vec3f(.48,.47,.46),grime*${f(LIGHT.grime)});
chk=t2wOld(chk);hck=t2wOld(hck);sl=t2wOld2(sl);
chk=max(chk,hck);
c=mix(c,mix(core,grey,.3)*1.25,hfr*.5);
var cut=chk;
if (np>1.) {let sdj=select(pc-pw*.5,pc+pw*.5,pc<.0);let inn=select((pi<np-1.),(pi>.0),(pc<.0));let gp=select(S.f.x,.02,np>np0);let seam=select(.0,gsL(sdj,max(gp*.7,min(max(fy,foot)*.5,pw*.16)*(1.-nb)),max(fy*.7,foot*.5)),inn);
cut=max(cut,mix(gp/pw*.8,min(.9,seam*1.3),pv));
// staggered butt joints where one length of a stick meets the next
if (!lam&&L>5.&&nb<1.) {let per=4.+2.5*u3;let bj=(fract(lp.x/per+u4)-.5)*per;cut=max(cut,gsL(bj,max(.03,fx*.4),fx)*pv*(1.-nb)*.8*step(.8,eD));}}
if (lam&&(fl & 4u)!=0u) {cut=max(cut,gsL(e0,.012,fx)*det*.8);}
// the seam under each ply of a built-up chord
if (chord) {let sm=gsL(hw0+across*sign(az.y+1e-4),max(.012,min(fy*.4,hw0*.3)),fy)*select(.0,1.,!odd);cut=max(cut,sm*.7);
// the plies of a chord read as one deep band: light along its back, heavy and dark toward its belly
let lay0=f32((S.m.x >> 16u) & 255u)/255.;
form+=(.15-lay0*.9)*mix(1.,.6,nb)*${f(LIGHT.form)};}
// fastenings
let jv=1.-gsS(.1,.16,lod);var rust=.0;
// bolts through the outer plies of the chord
let lay=f32((S.m.x >> 16u) & 255u)/255.;
if (chord&&face==0u&&jv>.0&&(lay<.1||lay>.9)) {let g=f32(S.m.x & 65535u)*.01+lp.x;
let pitch=1.7;let bx=(fract(g/pitch+lay*.5)-.5)*pitch;let r=vec2f(bx,across);let br=min(.045,hw0*.4);
let dist=mix(length(r),max(abs(r.x),abs(r.y)),.7);let im=saturate(gsL(dist,br,foot)*1.3)*jv;iron=max(iron,im);nut=max(nut,gsL(max(abs(r.x),abs(r.y)),br*.4,foot)*im);
sl=mix(sl,r/br*.6,im);
let dn=dot(r,gd);let sd2=dot(r,vec2f(-gd.y,gd.x));
rust=max((1.-gsS(br*.5,br*1.6+foot*.5,abs(sd2)))*gsS(-br,.0,dn)*(1.-gsS(.0,.5,dn))*vert*.8,(1.-gsS(br,br*2.2,dist))*.6);}
if (jv>.0&&(fl & 8u)!=0u) {let fb=2228224u << face;let xm=lp.x*100.+gd.x*30.;var ja=0u;var jb=0u;var ha=false;var hb=false;
for (var i=0;i<8;i++) {var J4=S.m;if (i>=4) {J4=S.n;} let jw=J4[i & 3];if (jw==0u) {break;}if ((jw & fb)==0u) {continue;}
if (f32(jw & 4095u)<xm) {ja=jw;ha=true;} else {jb=jw;hb=true;break;}}
for (var i=0;i<2;i++) {if (!select(ha,hb,i==1)) {continue;}let jw=select(ja,jb,i==1);
let jx=f32(jw & 4095u)*.01;let jh=f32((jw >> 12u) & 31u)*.04;let dxj=lp.x-jx;let ad=abs(dxj);if (ad>jh+1.5) {continue;}
let jk=(jw >> 25u) & 7u;let jhsh=fract(jx*7.31+sd*13.7);let below=dxj*gd.x;
if (((jw >> (21u+face)) & 1u)!=0u) {let inside=1.-gsS(jh,jh+.15+.2*(strk+.5),ad);
if (jk==2u) {rust=max(rust,max(inside*.5,(1.-gsS(.1,.6+1.*jhsh,below-jh))*gsS(-.1,.2,below+(streak-.5)*.4)*gsS(.2,.6,abs(gd.x))*(.45+.7*gsS(.3,.65,streak+Rn.y*.5+strk))));
if (nb>.0&&abs(gd.y)>.6) {
// rust weeps from under a plate across the face
let dnI=dot(vec2f(dxj,across),gd);let sdI=dot(vec2f(dxj,across),vec2f(-gd.y,gd.x));
let reachI=hw0*.4;let widI=jh;
let fing=gsN(sdI*14.+jx*3.)*.6+gsN(sdI*37.+jx)*.4;
let runI=(1.-gsS(.0,(.12+.6*fing*fing*1.5)*(.6+.8*jhsh),dnI-reachI*.6))*step(-.05,dnI)*(1.-gsS(widI*.7,widI*1.1,abs(sdI)));
rust=max(rust,runI*nb*vert*1.2*gsS(.6,.9,abs(gd.y)));
c*=1.-.3*nb*(1.-gsS(jh,jh+.08,ad));}}
else {let tight=1.-gsS(jh,jh+.1+fy,ad);ao*=1.-(.35+.1*nb)*inside*jv;c*=1.-(.16+.12*tight*nb)*inside*jv;sh*=1.-.25*tight*nb;
let gm=(1.-gsS(jh,jh+.12+.3*gsN(across*9.+jx),ad))*nb;c=mix(c,c*vec3f(.55,.52,.5),gm*.35);}}
if (((jw >> (17u+face)) & 1u)!=0u&&(jk!=7u||nb>.0)) {
if (jk==6u) {let sw=min(hw0*.55,.1);let m=gsL(ad,jh,fx)*gsL(across,sw,fy)*jv;iron=max(iron,m);
let bq=vec2f(ad-jh*.55,across);nut=max(nut,gsL(max(abs(bq.x),abs(bq.y)),.035,foot)*m);
let be=vec2f(sign(dxj)*(1.-gsS(.0,.02+fx,jh-ad)),sign(across)*(1.-gsS(.0,.02+fy,sw-abs(across))));sl=mix(sl,be*.8,m*nb);
c*=1.-.35*nb*jv*(1.-m)*(1.-gsS(.0,.05,max(ad-jh,abs(across)-sw)));
rust=max(rust,(1.-gsS(.0,1.*(.5+jhsh),below-jh))*step(.0,below)*(1.-gsS(sw*.6,sw*1.3+foot*.5,abs(across)+strk*.1)));}
else {let off=(f32(jw >> 28u)-8.)/7.5*hw0;
// a pair of bolts close up draws together into one mark further off
let pair=(kind==1&&hw0>.11&&jhsh<.8)||(jk==7u&&jh>.4);
let o2=select(vec2f(.0,off),select(vec2f(.12,hw0*.36),vec2f(.07,hw0*.5),jh>.4)*nb,pair);
var r=vec2f(dxj,across)-o2;
if (pair) {let r2=vec2f(dxj,across)+o2;if (dot(r2,r2)<dot(r,r)) {r=r2;}}
let br=mix(min(max(.045,lod*.9),max(.045,hw0*.6)),min(.065,hw0*.62),nb);let sq=max(abs(r.x),abs(r.y));let dist=mix(length(r),sq,.75);
let bv=select(jv,nb,jk==7u);let im=saturate(gsL(dist,br,foot)*1.5)*bv;iron=max(iron,im);nut=max(nut,gsL(sq,br*.38,foot)*im);
sl=mix(sl,r/br*.9,im*nb);
// the washer throws a small shadow away from the sun
let rsh=r+lt*.03;c*=1.-.45*nb*bv*(1.-im)*(1.-gsS(br*.8,br*1.25,max(abs(rsh.x),abs(rsh.y))));
let dn=dot(r,gd);let sd2=dot(r,vec2f(-gd.y,gd.x));let len2=(.3+.7*jhsh)*(.6+strk+streak);let wid=br*(.9+.5*saturate(dn/len2));
let rr2=(1.-gsS(wid*.3,wid*1.3+foot*.5,abs(sd2)+(streak-.5)*.04))*gsS(-br,.0,dn)*(1.-gsS(.0,len2,dn))*vert;
rust=max(rust,max(rr2,(1.-gsS(br,br*1.9,dist))*.6)*bv);}}}}
rust=t2wRust(rust);
rust*=jv*(.4+.6*age);
c=mix(c,c*vec3f(.6,.5,.43),gsS(.1,.8,rust)*${f(LIGHT.rust)});
c=mix(c,vec3f(.08,.054,.036),gsS(.6,1.05,rust)*${f(LIGHT.rust2)});
cut=saturate(cut*${f(LIGHT.chk)});
c*=1.-${f(LIGHT.cut)}*cut;ao*=1.-.5*cut;sh*=1.-mix(.55,.65,nb)*cut;
// soot, taken by each stick as a whole: heaviest at its head, inside the frame and on sheltered faces,
// and carried down in the streaks of runoff; growth where timber stays damp
let fall=exp(-max(depth,.0)/4.);
let so=select(saturate((P.g.x*.75*(.7+.6*upT)+fall*.25+run*.25*gsS(.05,.4,P.g.x))*(.5+.6*max(1.-M.x,shelter)+strk*.4)*(.4+.6*age))*(1.-.35*nb),.0,line);
c=mix(c,vec3f(.04,.038,.034)*(1.+grain*.5),so*${f(LIGHT.soot)});
let moss=gsS(.6,1.,dmp*.8*(1.2-.5*upT)+strk*.5+up*.2+T.w*.2+M.w*.2+(Rn.z-.5)*.4)*age;
c=mix(c,vec3f(.05,.052,.032)*(1.+grain),moss*.4);
// pale lichen on the weathered faces
c=mix(c,vec3f(.14,.14,.125)*(1.+grain),Rn.w*gsS(.3,.8,sv+.15)*age*.3*det);
if (kind==4) {c=mix(c,grey,up*.35);}
wX=vec4f(sv,grime,cut,rust);wY=vec4f(so,grain,strk,rel);wZ=vec4f(ac,hw,gd);
}
// aging of this candidate
let wRow=base+${f(S0)}+nRow*5.;
let wIn=WoodIn(cbAge(P,lp.x,face),lp,L,across,hw0,face,N,ax,tdir,v.wpos,sd,foot,nb,ord,depth,st,select(.0,1.,rib),select(.0,1.,chord),select(.0,1.,longR),v.ext2.y,wRow+ceil(nRow/8.)+select(.0,${f(2 * HLAYER)},hb>.0),core,grey,M,vec2f(fx,fy),lod,upT,run,S.f.y+dyw,CS.xy,S.f.w,f32(kind),select(.0,1.,line),S.y.x,base,wX,wY,wZ,S);
t2wCover(iron);
let wOut=woodAge(wIn,WoodOut(c,ao,sh,sl,.88,.5));
c=wOut.c;ao=wOut.ao;sh=wOut.sh;sl=wOut.sl;
// crevices of the authored sticks
if (v.ext2.y>.0&&nb>.0) {let cav=saturate(v.ext2.y*1.1);c*=1.-.5*cav;ao*=1.-.45*cav;sh*=1.-.5*cav;}
c*=1.-${f(LIGHT.belly)}*shelter;
// undersides hang dark
c=mix(c,woodBolt(wIn,mix(vec3f(.022,.021,.021),vec3f(.1,.097,.095),nut),nut),iron);
c=t2wBolt(wIn,c,iron,nut);
let n=normalize(N+ax*sl.x+tdir*sl.y);
s.normal=n;
// depth: faces open to the sky stand clear of the enclosed interior and the far flank
let enc=saturate(1.-M.x);let back=S.f.w;let con=M.w*(1.-.3*nb);
var alb=max(c*wU.cage[3].z,vec3f(.01));
alb=mix(vec3f(dot(alb,vec3f(.3,.6,.1))),alb,mix(${f(LIGHT.sat)},.85,nb));
alb/=1.+max(dot(alb,vec3f(.3,.6,.1))-${f(LIGHT.knee)},.0)*${f(LIGHT.kneeK)}*(1.-.7*nb);
let farK=gsS(.04,.2,lod);
let deep=saturate(enc*1.25+back*1.)*(1.-.35*nb);
alb*=(1.-.26*con)*(1.+${f(LIGHT.far)}*farK)*mix(1.,${f(LIGHT.near)},nb);
// inside the frame the light is dimmer and cooler
alb*=mix(vec3f(1.),mix(vec3f(.44,.49,.58),vec3f(.62,.62,.63),nb),deep);
alb*=clamp(1.+form*.5,.35,1.5)*(1.-.25*gsS(.1,.7,-N.y)*(1.-nb));
// from afar a broad face fills its pixels where thin bracing shares them with the dark behind; hold it level
if (longR) {alb*=mix(${f(LIGHT.rake)},1.,nb);}
// ---- light in three groups: the sun's key, the sky, and light thrown back inside the frame ----
// close by the shadow map draws these shadows itself
let cs=gsS(.25,.8,CS.x)*${f(LIGHT.cast)}*(1.-.8*nb);let cr=gsS(.45,1.,CS.y)*${f(LIGHT.crowd)}*(1.-.5*nb);
let belly=gsS(.1,.7,-N.y)*${f(LIGHT.under)};
// key: full on the outer skin, held back inside the frame
var keyK=(mix(${f(LIGHT.key)},1.3,nb)+${f(LIGHT.keyPri)}*(ord-.5)*(1.-.8*nb))*mix(1.,mix(${f(LIGHT.inKey)},.45,nb),deep)*(1.-.35*con)*(1.-.3*iron)*sh*(1.+rim*${f(LIGHT.rim)}*(1.-iron))*(1.+.3*saturate(form))*(1.-cs)*(1.-.5*cr);
let occ=ao*(1.-.35*con)*(1.-cr)*(1.-belly*(1.-.7*nb));
var skyK=occ*${f(LIGHT.sky)}*mix(1.,mix(${f(LIGHT.deep)},.55,nb),deep)*(1.+.2*nb);
let wK=woodLight(wIn,vec3f(keyK,skyK,1.),deep);keyK=wK.x;skyK=wK.y;
// both groups go through the shared lighting: the albedo carries the larger, each group takes its share
let top=max(max(keyK,skyK),1.);
s.albedo=alb*top;s.roughness=mix(wOut.rough,.6,iron);s.spec=mix(wOut.spec,.9,iron);
s.ao=max(skyK/top,.03);g_sh=keyK/top;
// bounce from sunlit timber and the gorge onto faces turned from the sun
let away=1.-gsS(-.1,.35,sunF);let side=1.-gsS(.5,.9,abs(N.y));
var fillK=(away*side*(.8+.5*nb)+shelter*(.35+.8*nb)+S.f.z*.5*(1.-away*.5))*(1.-mix(.8,.5,nb)*deep)+deep*away*.4*nb;
// light that sunlit neighbours and the ground throw on this face, gathered offline
if (hasSim) {let bo=select(v.ext2.x,.3,isEnd);fillK=fillK*.7+bo*(.2+.8*max(away,cs))*(1.-.6*deep)*${f(LIGHT.gather)};}
fillK*=wK.z;
if (fillK>.01) {let fl2=mix(vec3f(dot(frame.sunE.rgb,vec3f(.33))),frame.sunE.rgb,.5);
s.emissive=alb*WK_G0*wU.misc.w*fl2*fillK*mix(${f(LIGHT.bounce)},.13,nb)*occ;}
return s;}
`;
