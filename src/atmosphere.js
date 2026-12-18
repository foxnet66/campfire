import * as T from 'three'

// Orthographic depth in solar space includes both sides of the valley.
// Share it between light transport in the damp air, clouds and alpine faces.
export function atmosphere(renderer,world,light,weather,desktop){
  const n=desktop?1536:896
  const depth=new T.DepthTexture(n,n)
  depth.compareFunction=T.LessEqualCompare
  depth.minFilter=depth.magFilter=T.LinearFilter
  const map=new T.WebGLRenderTarget(n,n,{depthTexture:depth})
  const sunView=new T.OrthographicCamera(-6900,6900,6144,-6144,20,33000)
  sunView.layers.set(1)
  const centre=new T.Vector3(0,0,-4100)
  const scale=new T.Matrix4().makeScale(.5,.5,.5).setPosition(.5,.5,.5)
  const toSun=new T.Matrix4()
  const occluders=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false})
  light.sunMap={value:depth}
  light.toSun={value:toSun}
  light.humidity={value:weather}
  let stamp=Infinity,lastLunar=null
  return ()=>{
    const lunar=light.sunDir.value.y<-.07
    if(lastLunar===lunar){
      if(Math.abs(stamp-light.hour.value)<.007)return
      if(!lunar && light.sunDir.value.y<-.12)return
    }
    stamp=light.hour.value;lastLunar=lunar
    sunView.position.copy(centre).addScaledVector(lunar?light.moonDir.value:light.sunDir.value,16800)
    sunView.lookAt(centre);sunView.updateMatrixWorld()
    toSun.copy(scale).multiply(sunView.projectionMatrix).multiply(sunView.matrixWorldInverse)
    const previous=renderer.getRenderTarget()
    renderer.setRenderTarget(map)
    world.overrideMaterial=occluders
    renderer.render(world,sunView)
    world.overrideMaterial=null
    renderer.setRenderTarget(previous)
  }
}

export function lightPath(samplePosition='gl_FragCoord.xy'){
  return `
uniform highp sampler2DShadow sunMap;
uniform highp sampler3D humidity;
uniform mat4 toSun;

float daylightAt(vec3 uv){
  float inside=step(max(abs(uv.x-.5),abs(uv.y-.5)),.499);
  return mix(1.,texture(sunMap,uv),inside);
}
float shadeFromClouds(vec3 point){
  vec3 hit=point+sunDir*(1830.-point.y)/max(sunDir.y,.14);
  vec3 flow=hit*vec3(.00028,.00073,.00028)+vec3(-.0052,.0002,.0014)*cloudTime;
  vec4 a=texture(humidity,flow);
  return smoothstep(.395,.67,.59*a.r+.26*a.g+.15*a.b);
}
vec3 mistLighting(vec3 p){
  // The storm bank masks the sun and the moon. Skip twelve shadow
  // lookups once the layer is opaque, including on the distant trees.
  float opening=1.-smoothstep(.03,.89,storm);
  if(opening==0.)return vec3(0.);
  bool lunar=sunDir.y<-.07;
  if(lunar && moonPower<.0001)return vec3(0.);
  vec3 path=p-cameraPosition;
  vec3 dir=lunar?moonDir:sunDir;
  float mu=max(0.,dot(normalize(path),dir));
  float falloff=(lunar?moonPower*smoothstep(.07,.17,-sunDir.y):smoothstep(-.07,.049,sunDir.y))*opening;
  vec3 uv=(toSun*vec4(cameraPosition,1.)).xyz;
  vec3 stepUV=mat3(toSun)*path/12.;
  float alight=0.;
  float jitter=fract(52.982*fract(dot(${samplePosition},vec2(.06711056,.00583715))));
  uv+=stepUV*jitter;
  if(lunar){
    // Project the wind-sheared cloud layer onto the light path. The
    // changing gaps let ribbons of direct moonlight sweep across the fog.
    vec3 march=path/12.;
    vec3 voxel=cameraPosition+march*jitter;
    vec3 wind=vec3(.022,0.,-.0043)*cloudTime;
    for(int i=0;i<12;i++){
      vec3 hit=voxel+dir*max(0.,(251.-voxel.y)/max(dir.y,.056));
      vec3 q=(hit*.001-wind)*vec3(.313,.432,.323)+vec3(.602,.077,.778);
      vec4 c=texture(humidity,q);
      float field=.55*c.r+.28*c.g+.17*c.b;
      float sunbreak=1.-.86*smoothstep(.43,.64,field);
      alight+=daylightAt(uv)*sunbreak;
      uv+=stepUV;voxel+=march;
    }
  }else{
    for(int i=0;i<12;i++){
      alight+=daylightAt(uv);
      uv+=stepUV;
    }
  }
  if(lunar){
    // Fog is densest near the inversion. Only the illuminated segments
    // of a view ray receive direct light from the moon.
    float glow=pow(mu,18.)+.83*pow(mu,66.);
    float extinction=1.-exp(-length(path)*.00032);
    float mist=.55+.45*(1.-smoothstep(-320.,490.,p.y));
    return vec3(.035,.076,.124)*falloff*extinction*mist*
      (.10+glow)*(.04+.96*alight/12.);
  }
  float amount=1.-exp(-.00016*length(path));
  vec3 tone=vec3(.161,.093,.042)*dusk+vec3(.134,.153,.179)*daylight;
  return tone*amount*falloff*(alight/12.)*(.15+.93*pow(mu,14.));
}
`
}
export const shafts=lightPath()
