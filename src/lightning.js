import * as T from 'three'
import {STRIKES} from './score.js'

// Fixed leaders in valley coordinates. All strokes in a discharge reuse
// the same conductive path, including when the timeline runs backwards.
function channel(index,{x,depth}){
  let seed=90321+index*7927
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const coordinates=[],other=[],signals=[],faces=[]
  function segment(a,b,amp,main){
    const j=coordinates.length/3
    for(const [p,q,side] of [[a,b,-1],[a,b,1],[b,a,1],[b,a,-1]]){
      coordinates.push(p[0]*depth,p[1]*depth,p[2]*depth)
      other.push(q[0]*depth,q[1]*depth,q[2]*depth)
      signals.push(side,amp,main,p===a?1:-1)
    }
    faces.push(j,j+1,j+2,j+1,j+3,j+2)
  }
  function split(a,b,n,scale,path){
    if(n===0){path.push(b);return}
    const u=.40+rnd()*.20
    const mid=a.map((v,i)=>v+(b[i]-v)*u+(rnd()-.5)*scale*(i===1?.60:1))
    split(a,mid,n-1,scale*.568,path)
    split(mid,b,n-1,scale*.568,path)
  }
  function branch(a,b,n,level,light){
    const path=[a],size=Math.hypot(...b.map((v,i)=>v-a[i]))
    split(a,b,n,size*(level===0?.40:.53),path)
    const power=light*(.87+.22*rnd())
    for(let i=1;i<path.length;i++){
      const p=path[i],progress=i/(path.length-1)
      const strength=level?(1-progress)**.84:1
      segment(path[i-1],p,power*strength,level===0?1:0)
      if(level>1||p[1]>.19||p[1]<-.19||progress>.9)continue
      if(rnd()>(level===0?.069:.057))continue
      const len=(.08+rnd()*.28)*size
      const direction=rnd()>.5?1:-1
      const tip=[p[0]+direction*len*(.38+.63*rnd()),p[1]-len*(.14+.92*rnd()),p[2]+len*(rnd()-.5)]
      branch(p,tip,level===0?5:3,level+1,strength*light*(.22+.27*rnd()))
    }
  }
  const drift=(rnd()-.5)*.11
  const origin=[x-drift,.222,-1]
  const joint=[x+.009,.05,-1]
  branch(origin,joint,6,0,1)
  branch(joint,[x+drift,-.455,-1],8,0,1)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(coordinates,3))
  g.setAttribute('other',new T.Float32BufferAttribute(other,3))
  g.setAttribute('signal',new T.Float32BufferAttribute(signals,4))
  g.setIndex(faces)
  return g
}

export function lightning(valley,light){
  const arc={value:0}
  const material=new T.ShaderMaterial({
    uniforms:{arc,...light},transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec3 other; attribute vec4 signal;
      varying vec3 stroke;
      varying float elevation;
      void main(){
        vec3 p=(viewMatrix*vec4(position,1.)).xyz;
        vec3 q=(viewMatrix*vec4(other,1.)).xyz;
        vec2 axis=normalize(q.xy/q.z-p.xy/p.z+vec2(.0000001));
        float w=signal.z>.5?.0048:.00185;
        vec2 offset=vec2(-axis.y,axis.x)*signal.x*w+axis*.00037;
        p.xy+=offset*p.z;
        gl_Position=projectionMatrix*vec4(p,1.);
        stroke=vec3(signal.x*signal.w,signal.yz);
        elevation=position.y/-position.z;
      }`,
    fragmentShader:`
      uniform float arc,boltDepth;
      varying vec3 stroke;
      varying float elevation;
      void main(){
        float width=abs(stroke.x);
        float opacity=1.-smoothstep(.082,.20,elevation);
        float fade=exp(-.00016*boltDepth)*(1.-smoothstep(.08,.38,-elevation)*.78);
        float thickness=mix(.215,.154,stroke.z);
        float core=1.-smoothstep(thickness*.22,thickness*1.52,width);
        float aura=exp(-4.65*width);
        float power=mix(3.9,12.5,stroke.z)*stroke.y*arc;
        vec3 glow=core*vec3(.85,.91,1.)+aura*vec3(.069,.129,.32);
        gl_FragColor=vec4(glow*power*fade*opacity,1.);
      }`
  })
  const paths=STRIKES.map((strike,i)=>channel(i,strike))
  const mesh=new T.Mesh(paths[0],material)
  mesh.frustumCulled=false
  mesh.name='Lightning · branching channels'
  mesh.renderOrder=-2
  mesh.visible=false
  valley.add(mesh)
  return weather=>{
    mesh.visible=weather.arc>.004
    if(!mesh.visible)return
    mesh.geometry=paths[weather.strike]
    arc.value=weather.arc
  }
}
