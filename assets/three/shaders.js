import * as T from "three";

// Shared GLSL: 3D noise used by the nebula, the planets and the sun.
// The random values come from a small 3D texture: computing them in the shader
// made graphics cards spend seconds compiling it on a first visit.
const N = 32;
let seed = 11; // fixed, so the sky and the planets look the same on every visit
const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const values = new Uint8Array(N ** 3).map(() => random() * 256);
const noiseTex = new T.Data3DTexture(values, N, N, N);
noiseTex.format = T.RedFormat;
noiseTex.minFilter = noiseTex.magFilter = T.LinearFilter;
noiseTex.wrapS = noiseTex.wrapT = noiseTex.wrapR = T.RepeatWrapping;
noiseTex.unpackAlignment = 1;
noiseTex.needsUpdate = true;
/** Every material that uses NOISE needs this uniform. */
export const noiseU = { value: noiseTex };

export const NOISE = /* glsl */ `
uniform highp sampler3D uNoise;
float noise(vec3 x){ vec3 i = floor(x), f = x-i; f = f*f*(3.-2.*f); return texture(uNoise, (i+f+.5)/32.).r; }
float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<OCTAVES;i++){ s+=a*noise(p); p=p*2.03+17.1; a*=.5; } return s; }
`;

export const nebulaFrag = /* glsl */ `
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  float w = fbm(d*2.2);
  float cloud = smoothstep(.42,.95, fbm(d*2.6 + w*1.7));
  float cloud2 = smoothstep(.45,.95, fbm(d*3.4 - w*1.4 + 9.));
  float dust = fbm(d*7. + 4.);
  vec3 col = mix(vec3(.004,.005,.014), vec3(.010,.018,.034), smoothstep(-.7,.8,d.y+w*.5));
  col += vec3(.009,.030,.15) * cloud * (.45+dust);
  col += vec3(.085,.010,.095) * cloud2 * (.35+dust);
  col += vec3(.4,.25,.6) * pow(cloud*cloud2, 1.8) * .22;
  col += (fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)*.004; // dither, avoids banding in the dark areas
  gl_FragColor = vec4(max(col,0.),1.);
}`;

export const dirVert = /* glsl */ `
varying vec3 vDir;
void main(){ vDir = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

export const planetVert = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec3 vV; varying mat3 vM;
void main(){
  vM = normalMatrix; vP = normalize(position);
  vN = normalize(normalMatrix*normal);
  vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix*mv;
}`;

// style: 0 bands, 1 ocean, 2 rock, 3 lava, 4 ice
export const planetFrag = /* glsl */ `
uniform vec3 cDeep, cBright, cAccent, uLight; uniform float uTime, uSeed, uHover; uniform int uStyle;
varying vec3 vP; varying vec3 vN; varying vec3 vV; varying mat3 vM;
float height(vec3 p){ float r = 0.;
  if(uStyle==0){ float w=fbm(p*2.2+uSeed); r = fbm(vec3(p.x*1.3, p.y*7.+w*2.4, p.z*1.3)+uSeed+vec3(uTime*.02,0.,0.)); }
  else if(uStyle==4){ float n=fbm(p*3.+uSeed); r = 1.-abs(2.*fbm(p*3.4+n*1.5+uSeed)-1.); }
  else { float w = fbm(p*1.9+uSeed); r = fbm(p*2.7+w*1.3+uSeed); }
  return r;
}
void main(){
  vec3 N = normalize(vN), V = normalize(vV), L = normalize(uLight);
  float h = height(vP);
  if(uStyle!=0){ // relief: the slope of the surface bends the light
    vec3 tx = normalize(cross(vec3(.01,1.,.02),vP)), ty = cross(vP,tx); const float e = .02;
    N = normalize(N - (normalize(vM*tx)*(height(vP+tx*e)-h) + normalize(vM*ty)*(height(vP+ty*e)-h))/e*.42);
  }
  float t = smoothstep(.28,.72,h);
  vec3 col = mix(cDeep, cBright, t);
  float spec = 0.;
  vec3 glow = vec3(0.);
  if(uStyle==0){ col = mix(col, cAccent, smoothstep(.55,.8,h)*.65); }
  else if(uStyle==1){ float land=smoothstep(.5,.54,h); col = mix(mix(cDeep,cBright,smoothstep(.2,.5,h)*.7), mix(cBright*.55,cAccent,smoothstep(.52,.75,h)), land); spec=(1.-land)*.7; }
  else if(uStyle==2){ col = mix(cDeep, cBright, t)*(.55+.75*noise(vP*16.+uSeed)); col = mix(col,cAccent,smoothstep(.66,.8,h)*.6); }
  else if(uStyle==3){ float crack = smoothstep(.075,.0,abs(h-.5)); col = cDeep*(.5+h); glow = mix(cBright,cAccent,crack)*crack*(1.1+.35*sin(uTime*1.3+h*30.)); }
  else { col = mix(cDeep,cBright,t); col = mix(col,cAccent,smoothstep(.72,.98,h)); spec=.6; }
  float dif = smoothstep(-.18,1.,dot(N,L));
  vec3 H = normalize(L+V);
  col = col*(dif*1.55+.035) + spec*pow(max(dot(N,H),0.),42.)*vec3(.8,.9,1.) + glow;
  float cl = smoothstep(.55,.78,fbm(vP*3.6+vec3(uTime*.018,0.,uTime*.011)+uSeed+31.));
  if(uStyle==1||uStyle==2) col = mix(col, vec3(.85,.9,1.)*(dif*1.3+.02), cl*.5);
  float rim = pow(1.-max(dot(normalize(vN),V),0.),3.);
  col += mix(cBright,cAccent,.35)*rim*(.25+dif*1.3)*(1.+uHover);
  gl_FragColor = vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const atmoFrag = /* glsl */ `
uniform vec3 cBright, uLight; uniform float uHover, uEdge; varying vec3 vP; varying vec3 vN; varying vec3 vV;
void main(){
  float f = max(dot(normalize(vN),-normalize(vV)),0.);
  float a = pow(clamp(f/uEdge,0.,1.),3.2);
  float lit = .22+.9*smoothstep(-.5,.9,dot(normalize(-vN),normalize(uLight))*-1.);
  gl_FragColor = vec4(cBright*(1.+uHover*.9), a*lit*.75);
  #include <colorspace_fragment>
}`;

export const ringVert = /* glsl */ `
varying vec2 vXY; varying vec3 vW;
void main(){ vXY = position.xy; vW = (modelViewMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*vec4(vW,1.); }`;
export const ringFrag = /* glsl */ `
uniform vec3 cBright, cAccent; uniform vec3 uCenter, uLight; uniform float uIn, uOut, uSeed, uRadius; varying vec2 vXY; varying vec3 vW;
void main(){
  float r = (length(vXY)-uIn)/(uOut-uIn);
  float b = noise(vec3(r*26.,uSeed,0.))*.6 + noise(vec3(r*80.,uSeed,3.))*.4;
  float a = smoothstep(0.,.06,r)*smoothstep(1.,.8,r)*smoothstep(.25,.75,b+.15);
  a *= 1.-.85*smoothstep(.05,.0,abs(r-.62));
  // the planet's shadow falls across the ring
  vec3 L = normalize(uLight), q = vW-uCenter; float along = dot(q,L);
  float d = length(q-L*along); float shadow = along<0. ? smoothstep(uRadius*.9,uRadius*1.08,d) : 1.;
  gl_FragColor = vec4(mix(cBright,cAccent,b)*(.08+1.05*shadow), a*.8);
  #include <colorspace_fragment>
}`;

export const sunFrag = /* glsl */ `
uniform float uTime; varying vec3 vP; varying vec3 vN; varying vec3 vV;
void main(){
  float n = fbm(vP*4.+vec3(uTime*.12)+fbm(vP*7.-uTime*.1));
  float f = max(dot(normalize(vN),normalize(vV)),0.);
  vec3 col = mix(vec3(.12,.05,.75), vec3(.95,.32,1.35), smoothstep(.3,.75,n));
  col = mix(col, vec3(1.5,1.1,1.9), smoothstep(.62,.85,n));
  col += vec3(.6,.15,1.1)*pow(1.-f,2.);
  gl_FragColor = vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const starVert = /* glsl */ `
attribute float aSize; attribute float aPhase; attribute vec3 aColor;
uniform float uTime, uTravel, uPx; varying vec3 vC; varying float vA;
void main(){
  vec3 p = position; p.z = -mod(-(p.z+uTravel), 110.);
  float depth = -p.z;
  vA = smoothstep(110.,70.,depth)*smoothstep(1.,9.,depth)*(.62+.38*sin(uTime*1.6+aPhase));
  vC = aColor;
  vec4 mv = modelViewMatrix*vec4(p,1.);
  gl_PointSize = clamp(aSize*uPx*34./max(-mv.z,1.), 1., 9.*uPx);
  gl_Position = projectionMatrix*mv;
}`;
export const starFrag = /* glsl */ `
varying vec3 vC; varying float vA;
void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.0,d); gl_FragColor=vec4(vC, a*a*1.7*vA); }`;

export const trailFrag = /* glsl */ `
uniform float uTime, uSeed, uAlpha; varying vec2 vUv;
void main(){
  float n = noise(vec3(vUv.x*9., vUv.y*5.-uTime*7., uSeed));
  float v = clamp(vUv.y,0.,1.), a = pow(v,2.2)*smoothstep(1.,.8,v)*(.35+.9*n)*uAlpha;
  vec3 col = mix(vec3(.6,.1,.85), vec3(1.05,.45,.2), pow(v,1.6));
  gl_FragColor = vec4(col, a);
}`;
export const uvVert = /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
