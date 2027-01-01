const KN = ['amt', 'ripple', 'rapids', 'lace', 'tail', 'open', 'refl', 'relief', 'pulse', 'bub', 'debug', 'low'];
const FN = `
fn ofH(i:i32)->vec4f{return textureLoad(wField,vec2i(i,0),8,0);}
${KN.map((k, i) => `fn of_${k}() -> f32 { return ofH(${i >> 2})[${i & 3}]; }`).join('\n')}
var<private> ofF: vec4f;
var<private> ofK: f32;
var<private> ofOpen: f32;
var<private> ofCut: f32;
var<private> ofRip: f32; var<private> ofRipH: f32; var<private> ofRipT: f32;
var<private> ofA: f32; var<private> ofBill: f32; var<private> ofCore: f32; var<private> ofB: f32;
var<private> ofQ: vec2f; var<private> ofN0: vec4f; var<private> ofN1: vec4f;
fn ofG(x: f32) -> f32 { return exp(-x * x); }

fn ofN(q: vec2f, l: i32, s: vec2f, v: f32) -> vec4f { return textureSampleGrad(wDet, wAniso, vec2f(q.x, q.y - frameTime() * v) / s, l, pqx / s, pqy / s); }
fn ofSurge(i: i32, t: f32) -> f32 {
  let x = fract(t / max(ofH(5).y, 1.0)) * 8.0; let a = i32(floor(x)) & 7; let b = (a + 1) & 7;
  return mix(ofH(11 + 2 * i + (a >> 2u))[a & 3], ofH(11 + 2 * i + (b >> 2u))[b & 3], smoothstep(0.0, 1.0, fract(x)));
}

fn ofTrain(q: vec2f, c: vec2f, lam: f32, ph0: f32, env: f32, t: f32, fp: f32) -> vec3f {
  let dv = (q - c) * vec2f(0.75, 1.0); let r = length(dv) + 1e-3; let dir = dv / r;
  let k = 6.2831853 / lam; let w = sqrt(9.81 * k) + k * 1.2;
  let ph = k * r - w * t + ph0;
  let e = env * (1.0 - smoothstep(0.28, 0.55, fp / lam));
  return vec3f(dir * (cos(ph) + 0.35 * cos(2.0 * ph)) * e, (sin(ph) + 0.18 * sin(2.0 * ph)) * e);
}

fn ofTail(q: vec2f, x0: f32, len: f32, d: f32, mid: f32, sd: f32, w0: f32) -> f32 {
  if (len < 1.0 || d > len * 1.1) { return 0.0; }
  let u = saturate((d - 12.0) / max(len - 12.0, 1.0));
  let c = mix(x0, mid, 0.4 * u) + (3.5 * sin(d * 0.2 + sd) + 1.6 * sin(d * 0.47 + sd * 2.0)) * u + (ofN0.z - 0.5) * 5.0 + (ofN1.w - 0.5) * 4.0;
  let w = mix(w0, 2.6, sqrt(u)) * (1.0 + 0.3 * sin(d * 0.6 + sd));
  let e = abs(q.x - c) / w;

  let gap = 0.35 + 0.9 * smoothstep(0.35, 0.65, ofN1.w * 0.6 + ofN0.z * 0.4);
  return exp(-e * e * e) * (1.0 - smoothstep(0.55, 1.05, u)) * smoothstep(6.0, 12.0, d) * (1.0 - 0.4 * u) * gap;
}
`;

const SURF = `
let ofHd=ofH(4);
ofQ=vec2f(prq.x,prq.y-ofHd.y);
if(ofHd.x>.5&&ofQ.y>4.0&&ofQ.y<ofHd.z){
let amt=max(of_amt(),.0);let hc=ofH(5);let hn=ofH(46);let fsc=ofHd.w;
let up=ofH(6);let lo=ofH(7);let op=ofH(21);
let isLow=lo.y>.0&&ofQ.y>lo.x-8.0;
let R=select(up,lo,isLow);let d=ofQ.y-R.x;
let tailEnd=select(select(R.y-12.0,R.y-5.0,op.w>.5),R.y-15.0,isLow);
ofK=saturate(amt)*smoothstep(6.0,11.0,d)*(1.0-smoothstep(tailEnd,R.y,d))*select(1.0,saturate(of_low()),isLow);
if(ofK>.0){
let fp=max(length(pqx),length(pqy));
ofN0=ofN(ofQ,12,vec2f(40.0,40.0),2.6);
ofN1=ofN(ofQ+vec2f(13.0,7.0),11,vec2f(34.0,44.0),2.6);
let wob=(ofN0.z-.5)*16.0+(ofN1.w-.5)*14.0;
let dl=select(d,mix(d,pg9.w,pgK),abs(pg9.w-d)<12.0);
let T=ofH(select(19,20,isLow));
let tk=max(of_tail(),.05);
let tl=max(ofTail(ofQ,T.x,T.y*tk,d,R.z,1.3,5.0),ofTail(ofQ,T.z,T.w*tk,d,R.z,4.1,3.5)*.8);
ofF.y=tl*mix(1.0,.85,hc.x);
ofF.w=tl*.3;
let o=smoothstep(op.x,op.y,dl+wob*.8+select(.0,3.0,isLow))*saturate(of_open()*amt);
let hold=saturate(tl*1.4)*(1.0-smoothstep(op.y-5.0,op.y+5.0,d+wob*.5));
ofOpen=o*select(op.z,.8,isLow)*(1.0-.85*hold);
ofCut=select(o*.6*op.w,.0,isLow);
let reach=select(select(30.0,24.0,op.w>.5),26.0,isLow)*fsc*hn.w;
let rk=ofK*amt*of_ripple()*exp(-max(d-14.0,.0)/reach)*smoothstep(.1,.8,A.z)*mix(1.0,.75,hc.x);
if(rk>.03){
let n1=textureSampleLevel(wDet,sRep,vec2f(ofQ.x/53.0,(ofQ.y-t*3.0)/47.0),11,3.0);
let n2=textureSampleLevel(wDet,sRep,vec2f(ofQ.x/89.0+.3,(ofQ.y-t*2.2)/77.0),12,3.0);
let n3=textureSampleLevel(wDet,sRep,vec2f(ofQ.x/130.0,(ofQ.y-t*2.5)/120.0),11,4.0);
let wq=ofQ+vec2f(n2.z-.5,n3.w-.5)*vec2f(5.0,4.0);
var acc=vec3f(.0);
let ns=min(i32(select(hn.x,hn.y,isLow)),3);let s0=select(8,17,isLow);
let grow=clamp(fp/1.4,1.0,1.8);
for(var s=0;s<ns;s++){
let S=ofH(s0+s);let fsd=f32(s);
var sg=1.0+.25*sin(t*1.1-d/4.0+fsd*2.0);
if(!isLow){sg=1.0+.3*tanh(.65*ofSurge(s,t-d/4.0));}
let g=S.z*sg*select(.6,1.0,s==0);
let c=S.xy-vec2f(.0,12.0);
let e1=.4+.9*smoothstep(.3,.7,select(n1.w,1.0-n1.w,s==1));
let e2=.3+1.0*smoothstep(.35,.65,select(n2.z,1.0-n2.z,s==2));
let ph=(n3.w-.5)*5.0+fsd*2.1;
acc+=ofTrain(wq,c,(8.0-1.4*fsd)*grow,ph,e1*g,t,fp);
acc+=ofTrain(wq,c+vec2f(3.0*fsd-2.0,1.0),(5.0+.6*fsd)*grow,ph*1.3+1.7,e2*g*.6,t,fp);
}
let S0=ofH(s0);
let e3=smoothstep(.35,.7,n2.z+(n1.w-.5)*.5);
acc+=ofTrain(wq,vec2f(2.0*(R.z+R.w)-S0.x,S0.y+6.0),6.5*grow,.7,e3*.45,t,fp);
acc+=ofTrain(wq,vec2f(2.0*(R.z-R.w)-S0.x,S0.y+12.0),5.8*grow,2.9,(1.0-e3)*.35,t,fp);
let sl=acc.xy*.18*rk;
micro=micro*(1.0-.4*saturate(rk))+sl;
ofRip=saturate(rk);ofRipH=acc.z*rk;
ofRipT=dot(side*sl.x+cdir*sl.y,normalize(V.xz+1e-4))*7.0;
hgt+=acc.z*.5*rk;
pgChopH*=1.0-.5*ofRip;
}
}
}
`;
const FOAM = `
if(ofK>.0){
let amt=max(of_amt(),.0);
let keepF=1.0-ofOpen*ofK;
pgA*=keepF;pgCh*=keepF;pgCore*=keepF;
pgBub*=1.0-.85*ofOpen*ofK;pgBubD*=1.0-.85*ofOpen*ofK;
let cut=ofCut*ofK*saturate(amt);
fA*=1.0-cut;cloud*=1.0-.8*cut;cn*=1.0-cut;C.y*=1.0-.8*cut;
let lc0=ofF.y*of_lace()*amt;
if(lc0>.03){
let W1=ofN(ofQ+vec2f(2.0,1.0),4,vec2f(22.0,28.0),2.8);
let W2=ofN(ofQ+vec2f(6.0+(W1.z-.5)*2.0,4.0),11,vec2f(20.0,26.0),2.8);
let W3=ofN(ofQ+vec2f(9.0,6.0),2,vec2f(24.0,30.0),2.8);
let W4=ofN(ofQ+vec2f(3.0+(ofN1.w-.5)*3.0,2.0),12,vec2f(22.0,26.0),2.8);
let cq=vec2f(ofQ.x,(ofQ.y-t*2.8)*.6)+vec2f(W2.w-.5,W1.z-.5)*4.0+vec2f(W3.x-.5,W3.z-.5)*1.5;
let cs=5.0;
let wb=pgWeb(cq,cs,8.3);
let sup=saturate(lc0*1.2*(.7+.6*ofN1.w));
let web=1.0-smoothstep(.05,.6,wb.x+(wb.y-.5)*.2);
let v=.5+((web-.4)*.8+(W4.x-.5)*.6+(W4.y-.5)*.3+(W3.x-.5)*.6+(W2.x-.5)*.5+(W1.z-.5)*.4);
let tc=pgThick(v,min(sup*.8,.6),.14+.1*smoothstep(.2,.6,foot))*9.0;
let la=saturate(pgSlab(tc)*1.1)*(.65+.3*sup);
ofA=saturate(la)*ofK*min(wu.tune.y,1.5);
ofBill=saturate(.55+(W3.x-.5)*.5);
ofCore=la*.8;
}
let bb=ofF.w*of_bub()*amt*ofK;
if(bb>.01){
let B1=ofN(ofQ+vec2f(5.0,2.0),4,vec2f(26.0,34.0),2.0);
ofB=saturate(bb*(.5+1.0*B1.z));
}
}
`;

const BODY = `
if(ofK>.0){
let E1=mix(amb,vec3f(lum(amb)),.6)*wu.tune.z*pr_light()*.85+frame.sunE.rgb*sh*(.08+.4*max(L.y,.0));
body=mix(body,E1*.42*pr_pale()*exp(-vec3f(.4,.22,.26)*1.6*pr_deep()),(1.0-exp(-ofB*1.6))*.8);
body=mix(body,E1*.65*pr_pale()*exp(-vec3f(.4,.22,.26)*mix(1.2,.3,ofB)*pr_deep()),1.0-exp(-ofB*.7*(1.5+1.4*ofB)));
let clearK=1.0-saturate(max(pgBub*pgK,ofB)*1.5);
let rf=of_refl();
let sh_=clamp(ofRipT*.5+ofRipH*.6,-1.2,1.5);
body*=clamp(1.0+.6*sh_*rf,.5,1.9);
body+=E1*vec3f(.85,.95,1.0)*.2*smoothstep(.3,1.2,sh_)*rf*clearK;
}
`;

const REFL = `
if(ofK>.0){
let clearK=1.0-saturate(max(pgBub*pgK,ofB)*1.2+pgCh*pgK);
let rf=of_refl()*ofK;
F=min(F*(1.0+.35*rf*clearK*ofRip)*clamp(1.0+(.6*ofRipT+.3*ofRipH)*rf,.4,2.4),1.0);
}
`;

const LIGHT = `
if(ofA>.002){
let fs=clamp(B.xy,vec2f(-.8),vec2f(.8))*.8;
let Nf=normalize(vec3f(-fs.x,1.0,-fs.y));
let bend=normalize(vec3f(i.ambD.x*3.0+cdir.x*.5,.8,i.ambD.z*3.0+cdir.y*.5));
let shape=clamp(1.0+1.8*(dot(Nf,bend)-bend.y),.6,1.4);
let cav=.85+.3*ofBill;
let alb=mix(vec3f(.8,.85,.9),vec3f(.97,.98,1.0),smoothstep(.1,1.0,ofCore*(.7+.6*ofBill)));
let shadeT=mix(vec3f(.92,.98,1.06),vec3f(1.0),smoothstep(.2,.7,ofBill));
let E0=mix(amb,lum(amb)*vec3f(.94,1.0,1.11),.85)*wu.tune.z*mix(pr_light(),1.0,saturate(sh*1.5));
let dif=saturate((dot(Nf,L)+.3)/1.3);
let lit=pr_tlight();
col=mix(col,pgKnee(alb*cav*lit*shadeT*(E0*shape+frame.sunE.rgb*(sh*dif*.5))),ofA);
}
if(ofK>.0&&of_debug()>.5){col=select(ofF.xyz*.5+.02,vec3f(.5+ofRipH*.4,.5,ofOpen)*.4,of_debug()>1.5);}
`;

export function outflowShade(code) {
  const src = code;
  let ok = true;
  const rep = (a, b) => {
    if (!code.includes(a)) {
      console.warn('outflow: shader anchor missing', a);
      ok = false;
      return;
    }
    code = code.replace(a, () => b);
  };
  for (const n of [
    'var pgA = 0.0;',
    'var pgBill',
    'var pgCore',
    'var pgBub =',
    'var pgBubD',
    'var pgCh',
    'fn pgThick(',
    'fn pgSlab(',
    'fn pgKnee(',
    'pqx = dpdx(prq)',
    'fn pgWeb(',
    'fn pr_light(',
    'fn pr_pale(',
    'fn pr_deep(',
    'fn pr_tlight(',
    'var<private> pgChopH',
  ])
    if (!code.includes(n)) return code;
  rep('fn wSw(', FN + 'fn wSw(');
  for (const [a, b] of [
    ['let ms = side * micro.x + cdir * micro.y;', SURF],
    ['let vh = normalize(vec3f(V.x, 1e-4, V.z) + vec3f(1e-5));', FOAM],
    ['let crest = saturate(A.w * 4.0 + 0.3 * hgt * B.w);', BODY],
    ['var col = body;', REFL],
    ['if (wu.tune2.z > 0.5) { col = vec3f(B.z, G.x, C.y)', LIGHT],
  ])
    rep(a, b + a);
  const mv = 'return makeOut(col, p, pgw);';
  if (code.includes(mv) && code.includes('var pgw = i.pw;'))
    rep(
      mv,
      'if (ofA > 0.01) { let m2 = cdir * 2.8 * wDt(); pgw = mix(pgw, vec3f(p.x - m2.x, i.pw.y, p.z - m2.y), saturate(ofA * 1.5)); }\n  ' +
        mv,
    );
  return ok ? code : src;
}
