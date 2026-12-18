import * as T from 'three'

// Damp hollows on either side of the hearth, in metres. The broad, low
// banks come off the soil, narrower threads rise near the warm granite.
// x, z, horizontal radii, height above ground, relative moisture
const patches=[
  [-.91,-.26,.61,.32,.192,.62],
  [ .88,-.36,.56,.27,.249,.67],
  [-.62,-.06,.32,.18,.363,1.02],
  [ .67, .02,.33,.18,.393,.96],
  [-.83, .31,.56,.20,.211,.68],
  [1.12, .39,.54,.25,.234,.65],
  [ .74, .46,.36,.15,.271,.83],
  [-.52, .43,.31,.17,.233,.64]
]

export function evaporation(scene,light,weather,desktop){
  const field=scene.getObjectByName('Rain · drops and splashes').material.uniforms.terrain.value
  const slices=desktop?16:11
  const centres=[],scales=[]
  // Slice each volume back to front. The normal depth test clips it
  // against the soil, snow and stones, even when the camera is low.
  for(const [x,z,rx,rz,h,moisture] of patches)for(let k=0;k<slices;k++){
    centres.push(x,z,(2*k+1)/slices-1,moisture)
    scales.push(rx,.56*h,rz)
  }
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3))
  geo.setIndex([0,1,2,2,1,3])
  geo.setAttribute('source',new T.InstancedBufferAttribute(new Float32Array(centres),4))
  geo.setAttribute('extent',new T.InstancedBufferAttribute(new Float32Array(scales),3))
  geo.instanceCount=centres.length/4
  const mat=new T.ShaderMaterial({
    uniforms:{...light,terrain:{value:field},weather:{value:weather},stepSize:{value:2/slices}},
    transparent:true,depthWrite:false,
    vertexShader:/* glsl */`
      attribute vec4 source;
      attribute vec3 extent;
      uniform float stepSize,pack,heat,wet,ice,evaporation,melt;
      uniform sampler2D terrain;
      varying vec3 local,world;
      varying float strength;
      void main(){
        vec2 uv=(source.xy+vec2(2.5,2.8))/6.4+.5/vec2(textureSize(terrain,0));
        float rock=textureLod(terrain,uv,0.).r;
        float cold=smoothstep(.395,.858,length(source.xy));
        float cover=max(0.,(.016+.101*cold)*.86*pack-.05*melt*melt*(1.-pack));
        vec3 centre=vec3(source.x,min(rock,.047)+cover+.388*extent.y,source.y);
        // Cut the unit sphere perpendicular to the eye in world space,
        // then stretch it to fit the ground patch.
        vec3 eye=normalize(cameraPosition-centre);
        vec3 n=normalize(eye*extent);
        vec3 u=normalize(vec3(n.z,0.,-n.x));
        vec3 v=cross(n,u);
        float z=source.z;
        local=n*z+(u*position.x+v*position.y)*sqrt(1.-z*z);
        world=centre+local*extent;
        float thickness=stepSize*length(eye*extent);
        float supply=1.+.33*wet+.21*ice+.45*melt;
        strength=evaporation*source.w*thickness*supply*(.72+.28*heat);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:/* glsl */`
      uniform highp sampler3D weather;
      uniform float daylight,dusk,cloudTime,heat,pack;
      uniform vec3 sunDir;
      varying vec3 local,world;
      varying float strength;
      void main(){
        float r2=dot(local,local);
        if(r2>=1.)discard;
        float rise=smoothstep(-.54,.87,local.y);
        // Advect the vapour upwards, shearing faster above the stones.
        // The large eddies fold the finer strands in the same flow.
        float t=cloudTime*.746;
        vec3 drift=vec3(.083,.103,-.026)*t;
        vec3 q=world-drift;
        q.x-=rise*.125;
        vec3 roll=texture(weather,q*.76).rbg-.5;
        q+=.137*roll;
        vec3 cell=texture(weather,q*vec3(1.41,1.43,1.18)+.091*roll).rba-.5;
        vec3 fine=texture(weather,q*2.85+.14*cell+.055*roll).rba-.5;
        float body=cell.x+.49*cell.y+.18*cell.z+.35*fine.x+.19*fine.y;
        float curl=1.-smoothstep(.0,.105,abs(body-.112));
        float cloud=.38*smoothstep(-.08,.32,body)+.54*curl;
        vec3 core=local;
        core.x+=.23-.67*rise+.56*roll.x;
        core.y-=.53*roll.z;
        float veil=exp(-3.21*dot(core,core))*(1.-smoothstep(.51,1.,r2));
        float bottom=smoothstep(-.48,-.20,local.y);
        float density=(.028+cloud)*veil*bottom*(.86+.84*roll.y);
        vec3 ray=normalize(world-cameraPosition);
        float forward=pow(max(0.,dot(ray,sunDir)),7.);
        float light=smoothstep(-.115,.04,sunDir.y);
        vec3 air=vec3(.28,.37,.49)*(.42+.64*daylight+.43*dusk);
        air+=mix(vec3(1.15,.62,.32),vec3(.81,.8,.71),daylight)*light*(.13+.73*forward);
        air+=vec3(.92,.33,.09)*heat*exp(-3.7*dot(world.xz,world.xz));
        air+=vec3(.46,.51,.57)*pack;
        gl_FragColor=vec4(air,1.-exp(-3.89*strength*density));
      }`
  })
  const mist=new T.Mesh(geo,mat)
  mist.name='Evaporation · ground mist'
  mist.renderOrder=6
  mist.frustumCulled=false
  scene.add(mist)
  return ()=>{mist.visible=light.evaporation.value>0}
}
