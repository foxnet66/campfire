import * as T from 'three'
import {aerial} from './air.js'
import {shafts,lightPath} from './atmosphere.js'
import {n,crease,clamp} from './noise.js'

const waterLevel = -593
const {abs,min,max,sin,cos,floor} = Math
const smooth = T.MathUtils.smoothstep
const channel = d => 165-(d-2560)*.152+sin(d*.0082)*37+sin(d*.0052)*85+12*n(1,d/80)
  +(1-smooth(d,3380,3940))*(4.4*n(d/45,11)+2.4*n(d/22,13))

// The waterline and the old edges of the floodplain meander on different
// scales. Cut banks, gravel bars and the far terraces vary independently.
function bank(d,side) {
  const scale = .75+.25*smooth(d,3280,4150)
  const half = 14.1+4*n(d/300,51)+2.4*n(d/70,1)
  const width = max(4.1,scale*half+2.35*n(d/91,side*33)+1.62*n(d/29,side*177)+.76*n(d/11,side*81))
  const span = .034+.013*n(d/274,18*side)+.009*n(d/132,27*side)+.003*n(d/52,53*side)
  const plain = min(224,d*max(.019,min(.052,span)))
  const bar = 8+7*n(d/83,side*47)
  return {width,plain,bar}
}

const turbulence = /* glsl */ `
  float eddyHash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float eddy(vec2 p) {
    vec2 i=floor(p),t=fract(p);
    t=t*t*(3.-2.*t);
    return mix(mix(eddyHash(i),eddyHash(i+vec2(1.,0.)),t.x),
               mix(eddyHash(i+vec2(0.,1.)),eddyHash(i+1.),t.x),t.y);
  }
`

const groundShader = /* glsl */ `
  uniform sampler2D cliff;
  varying vec3 wp,N,soil;
  ${aerial}
  ${shafts}
  ${turbulence}
  void main(){
    vec3 normal=normalize(N);
    vec2 uv=wp.xz*mat2(.89,-.456,.456,.89);
    float stones=texture2D(cliff,uv*.0041).g;
    float detail=texture2D(cliff,wp.xz*.0115+stones*.061).r;
    float grain=eddy(uv*.085+stones*1.52)-.5;
    float grit=.86*(stones-.42)+.62*(detail-.47)+.4*grain;
    float meadow=smoothstep(-.28,.39,soil.z+grit*.84);
    float gravel=1.-smoothstep(-3.,9.,soil.x+grit*23.);
    float base=1.-smoothstep(.75,1.26,soil.y+grit*.46);
    vec3 shale=vec3(.018,.024,.027)+daylight*vec3(.014,.028,.004);
    vec3 glade=mix(vec3(.013,.023,.022),vec3(.080,.104,.074),meadow);
    glade+=daylight*vec3(.015,.029,.001);
    glade=mix(glade,vec3(.079,.080,.072),gravel*.75);
    vec3 albedo=mix(shale,glade,base);
    albedo=mix(albedo,vec3(.234,.281,.33),smoothstep(.08,.84,pack)*smoothstep(-.49,.1,grit+.29*normal.y));
    float cloud=shadeFromClouds(wp);
    float light=daylightAt((toSun*vec4(wp+16.*normal,1.)).xyz);
    float sun=light*max(.0,dot(normal,sunDir))*(1.-.56*cloud);
    vec3 incident=vec3(.86+.14*normal.y+.39*normal.x+grit*1.14);
    incident+=sun*(daylight*vec3(.91,.82,.59)+dusk*vec3(.91,.45,.21));
    vec3 colour=albedo*max(vec3(.26),incident);
    gl_FragColor=vec4(applyHaze(colour,wp)+mistLighting(wp),1.);
  }
`

const waterShader = /* glsl */ `
  varying vec3 wp;
  varying vec2 stream;
  ${aerial}
  ${shafts}
  ${turbulence}
  void main(){
    // Broad sky reflections move slowly over the pools. Smaller ripples
    // advect with the current, measured along the arc instead of world Z.
    vec2 flow=vec2(stream.x*11.,stream.y-1.6*cloudTime);
    float pool=eddy(wp.xz*.0118+vec2(.002*cloudTime,0.));
    float whirl=eddy(flow*vec2(.081,.037)+1.64*pool);
    float wave=eddy(wp.xz*.093+1.27*whirl);
    float rim=smoothstep(.57,1.04,abs(stream.x)+.31*(whirl-.5));
    float sparkle=smoothstep(.58,.88,.57*wave+.43*whirl);
    vec3 sky=mix(vec3(.064,.091,.111),vec3(.224,.244,.268),.63*pool+.37*whirl);
    sky+=dusk*vec3(.032,.014,.006)*pool+daylight*vec3(.054,.085,.112);
    vec3 water=mix(sky,vec3(.027,.051,.056),rim*.61);
    water+=sparkle*vec3(.078,.095,.113);
    // At this low grazing angle the open reaches mirror the auroral glow.
    water+=vec3(.001,.49,.25)*aurora*(1.-rim)*(.26+.79*pool+.12*whirl);
    if(moonPower>.0001){
      // A broken stripe appears when ripples tip towards the moon.
      vec3 n=normalize(vec3((wave-.5)*.51,1.,(whirl-.5)*.23));
      vec3 reflected=reflect(normalize(wp-cameraPosition),n);
      float spec=pow(max(0.,dot(reflected,moonDir)),74.);
      vec3 coords=(toSun*vec4(wp+vec3(0.,4.,0.),1.)).xyz;
      float sunlit=daylightAt(coords);
      water+=vec3(.35,.52,.67)*moonPower*(1.-rim)*
        (.17+.31*pool+spec*(.28+sunlit)*(.6+sparkle));
    }
    vec3 discharge=vec3(0.);
    if(flash>.0){
      vec3 n=normalize(vec3((wave-.5)*.81,1.,(whirl-.5)*.37));
      vec3 direction=normalize(vec3(boltX,.134,-1.));
      vec3 reflected=reflect(normalize(wp-cameraPosition),n);
      float mirror=pow(max(0.,dot(direction,reflected)),61.);
      discharge=(1.-rim)*(.26+.53*pool+2.94*mirror)*vec3(.68,.77,.94);
    }
    gl_FragColor=vec4(applyHaze(water,wp,discharge)+mistLighting(wp),1.);
  }
`

// A grove occupies the same damp, dark soil as its understorey. Locate each
// trunk on a terrain triangle, including the steep terrace risers.
function groves(scene,light,p,soil,stride,k0,k1) {
  let seed=754233
  const rnd=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
  const roots=[]
  for(let row=1;row<p.length/(stride*3)-3;row++){
    const d=-p[row*stride*3+2]
    if(d<2120||d>6460)continue
    for(const side of [-1,1]){
      if(rnd()>.39)continue
      const centre=row*stride+k0+side*(4+rnd()*(k1-6))
      if(soil[3*floor(centre)+2]>.02)continue
      const count=5+floor(26*rnd())
      const radius=.9+3.1*rnd()
      for(let j=0;j<count;j++){
        const a=2.4*j+rnd(), r=radius*Math.sqrt(rnd())
        const x=centre+r*cos(a),z=r*sin(a)
        const i=floor(x)+floor(z)*stride
        const u=x-floor(x),v=z-floor(z)
        if(soil[i*3]<8||soil[i*3+1]>1.17||soil[i*3+2]>.19)continue
        const h=(6+12*rnd())*(.99-.28*r/radius)
        const b=i*3,c=b+3,e=b+stride*3
        for(let l=0;l<3;l++)roots.push(u+v<=1 ?
          p[b+l]*(1-u-v)+p[c+l]*u+p[e+l]*v :
          p[e+3+l]*(u+v-1)+p[c+l]*(1-v)+p[e+l]*(1-u))
        roots.push(h)
      }
    }
  }
  const geo=new T.InstancedBufferGeometry()
  const crown=[],index=[]
  for(const [top,base,r] of [[.85,-.06,.193],[1,.34,.143]]){
    const tip=crown.length/3
    crown.push(0,top,0)
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2+top*6
      crown.push(r*cos(a),base+.09*rnd(),r*sin(a))
      index.push(tip,tip+i+1,tip+1+(i+1)%4)
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(crown,3))
  geo.setAttribute('root',new T.InstancedBufferAttribute(new Float32Array(roots),4))
  geo.setIndex(index)
  geo.instanceCount=roots.length/4
  const trees=new T.Mesh(geo,new T.ShaderMaterial({
    uniforms:{...light},side:T.DoubleSide,
    vertexShader:`
      attribute vec4 root;
      varying vec3 radiance;
      ${aerial}
      ${lightPath('root.xz')}
      void main(){
        vec3 p=root.xyz+position*root.w;
        vec3 needles=vec3(.008,.015,.017)+daylight*vec3(.016,.030,.009);
        needles*=.72+.57*position.y+.22*fract(root.w);
        needles=mix(needles,vec3(.09,.12,.17),smoothstep(.18,.9,pack)*smoothstep(.08,.91,position.y));
        radiance=applyHaze(needles,p)+mistLighting(root.xyz);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 radiance;
      void main(){gl_FragColor=vec4(radiance,1.);}`
  }))
  trees.frustumCulled=false
  trees.name='Spruces on the river terraces'
  scene.add(trees)
}

export function carveValley(scene,material,light){
  const half=58,inner=26,stride=half*2+1
  const p=[],soil=[],walls=[],fields=[],shade=[]
  const water=[],uv=[],tri=[]
  let row=0,arc=0,lastD=970,lastX=channel(lastD)
  for(let d=970;d<=9180;d+=7+10*clamp((abs(d-3130)-650)/1800)+9*clamp((d-4700)/1500)){
    const centre=channel(d),left=bank(d,-1),right=bank(d,1)
    arc+=Math.hypot(d-lastD,centre-lastX)
    lastD=d;lastX=centre
    const k=3*row
    for(const i of [-1,0,1]){
      water.push(centre+i*(i<0?left:right).width,waterLevel,-d)
      uv.push(i,arc)
      if(row&&i<1)tri.push(k+i-2,k+i-1,k+i+1,k+i-1,k+i+2,k+i+1)
    }
    for(let i=-half;i<=half;i++){
      const {width,plain,bar}=i<0?left:right
      const j=abs(i)
      // Pack extra rows at the stream edge and let the horizontal spacing
      // grow towards the old lateral moraines.
      const t=(j-inner)/(half-inner)
      const reach=plain*1.31
      const q=j===0?-width:j<=inner?reach*((j-1)/(inner-1))**1.24:
        reach+(2560-reach)*(.16*t+.84*t*t)
      const x=centre+Math.sign(i)*(width+q)
      const b=crease(x/80,d/91)
      const soilWet=n(x/52,d/84)*.54+n(x/25+71,d/53)*.39+n(x/12,d/28)*.17
      const shore=q/plain
      const first=smooth(q+14*n(x/63,d/78),bar+4,bar+21)
      const second=smooth(shore+.18*n(x/93,d/139)+.15*b,.39,.61)
      const edge=smooth(shore,.12,1.18)
      const terraces=1.05+first*3.1+second*5.2+soilWet*1.13+4.3*b*edge
      const shoulder=smooth(q-plain,0,320)
      const rise=max(0,q-plain+shoulder*(plain-115))
      const slope=.315+.105*n(x/420,d/800)+.18*crease(x/160+d/380,d/300)
      const hillside=390*Math.tanh(slope*rise/390)+min(1,rise/370)*48*b
      const flat=min(terraces*smooth(q,0,8),q*.156)
      const y=waterLevel+(j===0?-7:flat+shoulder*(5+6*b-flat)+hillside)
      p.push(x,y,-d)
      soil.push(q-bar,shore,soilWet+.28*b)
      shade.push(175,175)
      if(i<half&&row){
        const ix=row*stride+i+half
        const list=i>=-inner&&i<inner?fields:walls
        list.push(ix-stride,ix+1-stride,ix,ix+1-stride,ix+1,ix)
      }
    }
    row++
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('insolation',new T.Float32BufferAttribute(shade,2))
  geo.setAttribute('alluvium',new T.Float32BufferAttribute(soil,3))
  geo.setIndex(walls.concat(fields))
  geo.addGroup(0,walls.length,0)
  geo.addGroup(walls.length,fields.length,1)
  geo.computeVertexNormals()
  const bankMaterial=new T.ShaderMaterial({
    uniforms:{...light,cliff:material.uniforms.cliff},side:T.DoubleSide,
    vertexShader:`
      attribute vec3 alluvium;
      varying vec3 wp,N,soil;
      void main(){
        wp=position;N=normal;soil=alluvium;
        gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
      }`,
    fragmentShader:groundShader
  })
  const floor=new T.Mesh(geo,[material,bankMaterial])
  floor.name='Glacial valley · moraines'
  scene.add(floor)
  const surface=new T.BufferGeometry()
  surface.setAttribute('position',new T.Float32BufferAttribute(water,3))
  surface.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  surface.setIndex(tri)
  const river=new T.Mesh(surface,new T.ShaderMaterial({
    uniforms:{...light},
    vertexShader:`
      varying vec3 wp;
      varying vec2 stream;
      void main(){
        wp=position;stream=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
      }`,
    fragmentShader:waterShader
  }))
  river.name='Mountain stream · sky reflections'
  scene.add(river)
  groves(scene,light,p,soil,stride,half,inner)
}
