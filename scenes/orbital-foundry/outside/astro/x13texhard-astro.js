import { texhardOn } from '../gear/x13texhard-core.js';
export const x13texhardAstro = '';
export const x13texhardRingApply = texhardOn
  ? `
{let x13texhard_R=select(select(select(0.2,0.11,uv.y<0.15),0.091,uv.y<0.1),0.066,uv.y<0.08);let x13texhard_y=uv.y-x13texhard_R;
if(abs(x13texhard_y)<0.015&&f<0.003){let x13texhard_t=tx_layer(TX_texhard_surf,vec2f(uv.x/x13texhard_R*select(0.08149,0.04074,x13texhard_R<0.08),0.16+x13texhard_y),9u,i.duvx,i.duvy)*2.0-1.0;
c=mix(c*(1.0+x13texhard_t.z),select(c*0.5,vec3f(0.6),x13c),abs(x13texhard_t.w)*0.7);r+=0.1*x13texhard_t.w;s.n=as_bump(i,x13texhard_t.x,x13texhard_t.y);}}`
  : '';
