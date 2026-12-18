import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three'

// Trace the last two bounces once, against the same surface the rain
// strikes. Keep the final resting places in world space across seeks.
export function hailstones(scene,light,bed,desktop){
  let seed=82603
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const {width:n,data}=bed.image
  const read=(x,z)=>data[Math.round((x+2.5)*n/6.4)+n*Math.round((z+2.8)*n/6.4)]
  const {max,min,abs}=Math
  const starts=[],hops=[],ends=[],grains=[]
  // Keep the sheltered hollows denser than the exposed ridges.
  function deposit(x,z){
    const y=read(x,z)
    if(!Number.isFinite(y)||y<-.95||Math.hypot(x,z)<.292)return
    const radius=.00305+.00995*rand()**1.8
    const left=read(x-.019,z),right=read(x+.019,z)
    const front=read(x,z+.019),back=read(x,z-.019)
    const slope=max(abs(front-back),abs(left-right))
    if(slope>.042||min(left,right,front,back)<y-.037)return
    const pocket=max(0,min(1,(left+right+front+back-4*y)*22))
    if(rand()<.18+.63*min(1,slope/.038)-pocket)return
    const angle=(rand()-.5)*3.1
    let x1=x-.052*Math.cos(angle),z1=z+.045*Math.sin(angle)
    let h1=read(x1,z1)
    if(abs(h1-y)>.025){x1=x;z1=z;h1=y}
    let x0=x1-.035-.17*rand(),z0=z1+(.5-rand())*.198
    let h0=read(x0,z0)
    if(h0<h1-.04||h0>h1+.26){x0=x1;z0=z1;h0=h1}
    // Sum two uniforms to concentrate impacts in the eye of the squall.
    const impact=21.3+3.46*rand()+3.78*rand()
    const bounce=.048+.146*rand()
    starts.push(x0,h0,z0,impact)
    hops.push(x1,h1,z1,bounce)
    ends.push(x,y,z,radius)
    grains.push(rand(),rand(),rand(),pocket)
  }
  for(let i=0;i<(desktop?6430:4830);i++){
    const x=-2.08+rand()*5.43,z=-2.11+rand()*4.45
    deposit(x,z)
    if(i%5===0){
      const size=.056+.16*rand()
      for(let j=0;j<7;j++)deposit(x+(rand()-.5)*size,z+(rand()-.5)*size)
    }
  }
  const geo=new T.InstancedBufferGeometry()
  // One shared set of smooth normals. An indexed ball cuts repeated
  // evaluation of the flight path and thermal history at the seams.
  const source=new T.IcosahedronGeometry(1,1)
  source.deleteAttribute('uv')
  const ball=mergeVertices(source)
  geo.setIndex(ball.index)
  geo.setAttribute('position',ball.attributes.position)
  geo.setAttribute('normal',ball.attributes.normal)
  for(const [name,values] of Object.entries({landing:starts,hop:hops,rest:ends,traits:grains}))
    geo.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(values),4))
  geo.instanceCount=ends.length/4
  const melt=`
      float age=storyTime-landing.w;
      float thaw=storyTime>40.?1.-ice:0.;
      float warmth=(1.-smoothstep(.31,.9,length(rest.xz)))*heat;
      float exposure=.28*traits.y+.17*step(.18,rest.y)-.14*traits.w;
      float radius=rest.w*(1.-smoothstep(.04,.998,thaw*(1.+exposure)+.77*warmth));
`
  const mat=new T.MeshStandardMaterial({color:0xadc2d0,roughness:.24})
  mat.onBeforeCompile=shader=>{
    for(const k of ['storyTime','ice','heat'])shader.uniforms[k]=light[k]
    shader.vertexShader=`
      attribute vec4 landing,hop,rest,traits;
      uniform float storyTime,ice,heat;
      varying vec3 vIce;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      ${melt}
      // Grounded ice softens from below and loses its sharp glints.
      vec3 shape=position*vec3(.84+.42*traits.z,.62+.29*traits.x,.73+traits.y*.33);
      shape.y*=1.-.33*thaw;
      shape*=1.+.142*sin(dot(position,vec3(3.21,6.12,2.38))+traits.x*18.);
      float duration=sqrt(hop.w/1.22625);
      float fly=age/duration;
      vec3 centre=rest.xyz;
      if(fly<1.){
        centre=mix(landing.xyz,hop.xyz,fly);
        centre.y+=4.*hop.w*fly*(1.-fly);
      }else if(fly<1.37){
        float u=(fly-1.)/.37;
        centre=mix(hop.xyz,rest.xyz,u);
        centre.y+=.548*hop.w*u*(1.-u);
      }
      centre.y+=radius*(.47-.23*thaw);
      vIce=vec3(.49+.50*traits.x,position.y,thaw);
      vec3 transformed=centre+shape*radius;
      if(age<0.||radius<.00034) transformed=vec3(0.,-20.,0.);
    `)
    shader.fragmentShader='varying vec3 vIce;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        diffuseColor.rgb*=vIce.x*mix(.23,1.,smoothstep(-.54,.48,vIce.y));
        diffuseColor.rgb*=1.-.25*vIce.z;
      `).replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        // Milky ice scatters light inside a denser transparent shell.
        float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        reflectedLight.indirectDiffuse+=vec3(.008,.021,.042)*(.52+rim);
        reflectedLight.directSpecular*=.8;
      `)
  }
  const mesh=new T.Mesh(geo,mat)
  mesh.frustumCulled=false
  mesh.name='Hail · impacts, bounces and melting'
  mesh.receiveShadow=true
  scene.add(mesh)
  // Soft contact shadows hug the local ground plane. Their size follows
  // the ice during thaw, independently of camera position or playback.
  const patch=new T.InstancedBufferGeometry()
  patch.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3))
  patch.setIndex([0,2,1,1,2,3])
  for(const name of ['landing','hop','rest','traits'])patch.setAttribute(name,geo.attributes[name])
  patch.instanceCount=geo.instanceCount
  const shade=new T.Mesh(patch,new T.ShaderMaterial({
    uniforms:{storyTime:light.storyTime,heat:light.heat,ice:light.ice,terrain:{value:bed}},
    depthWrite:false,transparent:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`
      attribute vec4 landing,hop,rest,traits;
      uniform float storyTime,ice,heat;
      uniform sampler2D terrain;
      varying vec2 v;
      void main(){
        ${melt}
        v=position.xy;
        if(age<1.37*sqrt(hop.w/1.22625)||radius<.00034){
          gl_Position=vec4(0.,0.,2.,1.);return;
        }
        vec3 p=rest.xyz;
        p.xz+=v*radius*1.94;
        vec2 uv=(p.xz+vec2(2.5,2.8))/6.4+.5/vec2(textureSize(terrain,0));
        p.y+=.001+clamp(textureLod(terrain,uv,0.).r-p.y,-radius,radius);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 v;
      void main(){
        gl_FragColor=vec4(.001,.002,.003,.84*exp(-4.3*dot(v,v)));
      }`
  }))
  shade.frustumCulled=false
  shade.name='Hail · contact shadows'
  scene.add(shade)
  // The airborne pass uses the same points and arrival times as the
  // solid geometry. Integrate along the shutter only before impact.
  const air=new T.Mesh(patch,new T.ShaderMaterial({
    uniforms:light,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec4 landing,traits,rest;
      uniform float storyTime,flash,daylight,dusk;
      varying vec4 tint;
      varying vec2 v;
      void main(){
        gl_Position=vec4(3.,3.,3.,1.);
        float age=storyTime-landing.w;
        if(age<-.46||age>0.)return;
        vec3 velocity=vec3(2.93+traits.x,-10.7-3.1*traits.y,-.92);
        vec4 p=viewMatrix*vec4(landing.xyz+age*velocity,1.);
        float d=-p.z;
        if(d<.27)return;
        vec3 delta=mat3(viewMatrix)*velocity;
        vec2 axis=normalize(delta.xy+p.xy*delta.z/d);
        float blur=1.-smoothstep(.35,2.1,d);
        float r=rest.w+.002+.017*blur;
        p.xyz-=delta*(.5-.5*position.y)*(.0023+.0017*traits.z);
        p.xy+=r*(vec2(-axis.y,axis.x)*position.x+axis*position.y);
        gl_Position=projectionMatrix*p;
        float brightness=.17+.32*daylight+.16*dusk+flash*1.04;
        float alpha=(.32+.39*traits.z)*smoothstep(.40,1.47,d)*rest.w/r;
        tint=vec4(vec3(.71,.85,1.)*brightness,alpha);
        v=position.xy;
      }`,
    fragmentShader:`
      varying vec4 tint;
      varying vec2 v;
      void main(){
        float weight=exp(-2.45*v.x*v.x)*(1.-smoothstep(.28,1.,abs(v.y)));
        gl_FragColor=vec4(tint.rgb,tint.a*weight*(.76+.22*v.y));
      }`
  }))
  air.name='Falling hailstones'
  air.frustumCulled=false
  air.renderOrder=40
  scene.add(air)
  return state=>{
    shade.visible=mesh.visible=state.ice>.0001||state.hail>.0001
    air.visible=state.hail>.0001
  }
}
