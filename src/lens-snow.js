import * as T from 'three'

// Time of contact, centre (from the top left), radius at 1080p, lifetime.
// The last patches clear before the auroral curtains fill the sky.
const contacts=[
  [65.21,.163,.243,37,2.77], [66.16,.829,.138,46,3.54],
  [67.23,.694,.407,22,2.64], [68.32,.236,.146,52,4.52],
  [69.09,.053,.507,28,2.75], [69.46,.886,.310,42,3.51],
  [70.20,.711,.638,28,3.70], [71.06,.106,.424,51,4.10],
  [71.71,.754,.186,55,3.86], [72.34,.327,.072,19,3.20],
  [73.23,.878,.508,43,3.80], [74.32,.136,.181,34,2.97],
  [75.12,.937,.289,21,3.15], [75.71,.212,.367,44,3.72],
  [76.34,.804,.100,43,3.63], [77.42,.073,.684,29,2.44],
  [78.13,.913,.436,22,2.64]
]

// A separate translucent pass keeps the landscape in focus, with
// no water refraction or trails under the snow.
export function snowOnGlass(light){
  const first=contacts[0][0]-.12
  const last=Math.max(...contacts.map(([at,,,,life])=>at+life))
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3))
  geo.setIndex([0,1,2,2,1,3])
  const poses=[],clocks=[]
  for(const [at,x,y,r,life] of contacts){
    poses.push(x,1-y,r,at*2.813)
    clocks.push(at,life)
  }
  geo.setAttribute('placement',new T.InstancedBufferAttribute(new Float32Array(poses),4))
  geo.setAttribute('clock',new T.InstancedBufferAttribute(new Float32Array(clocks),2))
  geo.instanceCount=contacts.length
  const size=new T.Vector2()
  const material=new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,
    uniforms:{size:{value:size},storyTime:light.storyTime,daylight:light.daylight,
      dusk:light.dusk,moonPower:light.moonPower},
    vertexShader:`
      attribute vec4 placement;
      attribute vec2 clock;
      uniform vec2 size;
      uniform float storyTime;
      varying vec2 local;
      varying vec4 state;
      void main(){
        gl_Position=vec4(3.,3.,3.,1.);
        float age=storyTime-clock.x;
        if(age<-.12||age>=clock.y)return;
        float seed=placement.w;
        // Rush towards the glass, then hold the point of contact even
        // during a pan. The edges evaporate before the denser centre.
        float approach=1.-smoothstep(-.12,.0,age);
        float phase=age/clock.y;
        float fade=smoothstep(-.08,.14,age)*(1.-smoothstep(.57,.99,phase));
        float r=placement.z*min(size.y,1.53*size.x)/1080.;
        vec2 p=position.xy*1.35;
        float angle=seed-.52*approach;
        float a=sin(angle),b=cos(angle);
        local=mat2(b,a,-a,b)*p;
        local.y*=1.11+.17*sin(seed*.91);
        state=vec4(sin(seed*3.4),cos(seed*1.7),fade,smoothstep(.52,1.,phase));
        vec2 uv=placement.xy+r*(p+approach*vec2(-.45,1.65))/size;
        gl_Position=vec4(uv*2.-1.,0.,1.);
      }`,
    fragmentShader:`
      uniform float daylight,dusk,moonPower;
      varying vec2 local;
      varying vec4 state;
      void main(){
        // Out-of-focus powder: one broad soft spot with a denser,
        // uneven core and a weaker patch of snow just off centre.
        vec2 p=local*(1.+.32*state.w);
        vec2 q=p+.09*sin(p.yx*3.6+state.xy*3.+p*1.8);
        vec2 loose=p-vec2(.39+.1*state.x,.21*state.y);
        float veil=exp(-2.8*dot(p,p));
        float core=exp(-5.4*dot(q,q));
        float clump=exp(-8.*dot(loose,loose));
        float density=.36*veil+.46*core+(.15+.08*state.y)*clump;
        float coverage=density*(.63+.09*state.x)*state.z;
        coverage*=1.-smoothstep(.84,1.32,length(p));
        float brightness=.61+.52*daylight+.35*dusk+.13*moonPower;
        vec3 powder=vec3(.92,.966,1.)*brightness;
        gl_FragColor=vec4(powder,coverage);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(geo,material)
  mesh.frustumCulled=false
  mesh.name='Lens · snow on the glass'
  return (t,w,h)=>{
    if(t<first||t>=last)return null
    size.set(w,h)
    return mesh
  }
}
