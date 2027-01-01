export const PHYS_GLSL = `
vec3 physBenchShift() { return uPhys[0].xyz; }   //
float physShake() { return uPhys[0].w; }         //
vec3 physBenchAccel() { return uPhys[1].xyz; }   //
float physShakeEnv() { return uPhys[1].w; }      //
vec3 physLampShift() { return uPhys[2].xyz; }    //
float physLampAngle() { return uPhys[2].w; }     //
float physSurfacePeak() { return uPhys[3].x; }    //
float physLive() { return uPhys[3].w; }          //
`;
