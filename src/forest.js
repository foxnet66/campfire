import * as T from 'three'
import {lightPath} from './atmosphere.js'
import {aerial} from './air.js'

// Trees in the valley are much smaller on screen than the spruces on the ledge.
// Build one volume per level of detail, with a different scale, colour and
// orientation for each occurrence. Nothing in these meshes faces the camera.
const {sin,cos,min,max,floor} = Math
const tau = 2*Math.PI

function sequence(seed) {
  return () => (seed = Math.imul(1664525,seed)+1013904223 >>> 0) / 4294967296
}

function hash(x,y){
  let h = Math.imul(0x56ca712b,x)^Math.imul(0x137ef153,y)
  h = Math.imul(h^(h>>>16),0x6a25f80b)
  return ((h^(h>>>13))>>>0)/4294967296
}
function stand(x,y){
  const u=floor(x),v=floor(y)
  const a=x-u,b=y-v
  const s=a*a*(3-2*a),t=b*b*(3-2*b)
  return (1-t)*((1-s)*hash(u,v)+s*hash(u+1,v))+
    t*((1-s)*hash(u,v+1)+s*hash(u+1,v+1))
}

// Place irregular windfall openings in slope coordinates. The original focal
// length gives diameters of 15–50 pixels at the initial viewpoint. The resulting
// openings are fixed in the landscape as the camera moves.
function clearingEdge(x,y) {
  const edge = stand(x*.068,y*.072)-.5
  const a = x+8*edge, b = y+6*edge+5*sin(x*.047)
  const i=floor(a/67), j=floor(b/62)
  const cx = (i+.27+.46*hash(i+545,j))*67
  const cy = (j+.26+.48*hash(i,j+893))*62
  const rx = 8+17*hash(i+24,j+212), ry = rx*(.64+.43*hash(j,i))
  const d2 = ((a-cx)/rx)**2 + ((b-cy)/ry)**2
  return min(1,max(0,(d2-.65)*1.2))
}

function crown(level) {
  const pos=[],light=[],index=[]
  const rnd = sequence(7915+level*905)
  const vert = (x,y,z,lum) => {
    pos.push(x,y,z)
    light.push(lum)
    return light.length-1
  }
  // The supporting stem extends below the ground, including on steep slopes.
  // Lower tiers are wider and darker. The lifted ends break up the tree line.
  function spire(foot,top,r,width,sides,phase,lum) {
    const tip = vert(0,top,0,lum)
    for (let j=0; j<sides; j++) {
      const a = phase+tau*j/sides
      const d = r*(.83+.34*rnd())
      const n = vert(d*cos(a),foot+width*rnd(),d*sin(a),.21*lum)
      index.push(tip,n,j===sides-1 ? tip+1 : n+1)
    }
  }
  if (level===0) {
    spire(-.12,.96,.027,.014,4,0,.24)
    spire(.145,.87,.104,.09,5,0,.49)
    spire(.62,1,.082,.041,5,.3,.96)
    for (let j=0; j<21; ++j) {
      const t = j/21, a = 2.4*j+rnd()*.6
      const h = .217+t*.677+.026*rnd()
      const c=cos(a), s=sin(a)
      const reach = (.136*(1-t)+.058)*(.87+.25*rnd())
      const width = reach*(.26+.2*rnd())
      const lift = (.4*t-.34)*reach
      const l = (.42+.49*t)*(.81+.35*rnd())
      const b = vert(0,h+.086,0,l*.57)
      vert(reach*.49*c+s*width,h-.034,reach*.49*s-c*width,l*.33)
      vert(reach*c,h+lift,reach*s,l)
      vert(reach*.51*c-s*width,h-.024,reach*.51*s+c*width,l*.46)
      index.push(b,b+1,b+2, b,b+2,b+3)
    }
  } else if (level===1) {
    // A compact core and ten separate forks, with gaps between the tiers.
    spire(-.12,1.,.092,.085,4,.08,.92)
    for (let j=0; j<10; j++) {
      const t=j/10, a=2.4*j+.24*rnd()
      const c=cos(a), s=sin(a)
      const h=.14+.69*t+.05*rnd(), l=.195-.123*t
      const root=vert(0,min(h+.22,1),0,.41+t*.46)
      vert(l*(.64*c+.39*s),h+.028,l*(.64*s-.39*c),.34)
      vert(l*c,h-.036+.12*t,l*s,.74+t*.26)
      vert(l*(.56*c-.47*s),h,l*(.56*s+.47*c),.24)
      index.push(root,root+1,root+2,root,root+2,root+3)
    }
  } else {
    // At 2–9 pixels per crown the low branches merge into a single silhouette.
    spire(-.065,.81,.165,.117,4,.13,.69)
    spire(.34,1,.131,.078,4,.82,1)
  }
  const geo = new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('lightness',new T.Float32BufferAttribute(light,1))
  geo.setIndex(index)
  return geo
}

const vertexShader = /* glsl */ `
  attribute vec4 root;
  attribute vec4 trait;
  attribute float lightness;
  varying vec3 radiance;
  ${aerial}
  ${lightPath('root.xz')}
  void main() {
    vec3 p = position;
    p.xz = mat2(trait.x,trait.y,-trait.y,trait.x)*p.xz;
    float high = clamp(p.y,0.,1.);
    float sun = clamp(.49+2.9*dot(p.xz,sunDir.xz)+.19*sunDir.y,0.,1.);
    p.xz *= trait.z;
    p.xz += vec2(trait.y,trait.x)*.038*high*high;
    if(gust>0.){
      // A gust traverses each grove. Long crowns lag behind their neighbours.
      float bend=1.+.38*sin(3.43*storyTime-root.x*.083+root.z*.052+root.w*.13);
      p.x+=.053*bend*gust*high*high;
    }
    vec3 world = root.xyz + root.w*p;
    vec3 spruce = vec3(.011,.017,.021) + vec3(.013,.016,.018)*high;
    spruce += vec3(.025,.038,.012)*daylight*(.76+.44*high);
    vec3 grazing = mix(vec3(.044,.023,.009),vec3(.049,.057,.032),daylight)*sun*sun;
    vec3 c = spruce*(.86+.44*lightness)*trait.w + grazing*lightness;
    if(pack>0.){
      // Snow catches the exposed upturned tips before the lower tiers.
      float crown=smoothstep(.03,.82,lightness+.53*high+.63*pack-.88);
      vec3 frost=vec3(.147,.189,.233)*(.62+.61*high)*trait.w;
      frost+=sun*lightness*mix(vec3(.105,.058,.021),vec3(.24,.21,.17),daylight)*(1.-winter);
      c=mix(c,frost,crown*smoothstep(.0,.68,pack));
    }
    radiance = applyHaze(c,world)+mistLighting(root.xyz);
    gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
  }
`
const fragmentShader = /* glsl */ `
  varying vec3 radiance;
  void main(){
    gl_FragColor=vec4(radiance,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function createForest(scene,slopes,light) {
  const group = new T.Group()
  group.name = 'Hillside forests'
  const material = new T.ShaderMaterial({
    name:'Spruce needles · hillside mist',uniforms:{...light},vertexShader,fragmentShader,side:T.DoubleSide
  })
  const batches = [0,1,2].map(()=>({roots:[],traits:[]}))
  // Project previous ridges as elevation tangents indexed by horizontal
  // bearing. The comparison has a margin for the full camera orbit.
  const skyline = new Float32Array(1024).fill(-.427)
  let count=0
  for (const [layer,slope] of slopes.entries()) {
    const random = sequence(581013+93619*layer)
    const {near,far} = slope
    function plant(u,v,h,theta,spread,shade,side=0) {
      const [x,y,z] = side ? slope.flank(side,u,v) : slope.point(u,v)
      if (y < -592 || (!side && (y+h)/-z < skyline[floor(u*skyline.length)]-.018)) return false
      const pixels = h*1350/max(1,side ? Math.hypot(x,z) : -z)
      const batch = batches[pixels>26 ? 0 : pixels>12 ? 1 : 2]
      batch.roots.push(x,y-.05,z,h)
      batch.traits.push(cos(theta),sin(theta),spread,shade)
      count++
      return true
    }
    const span = 1350*3.6
    const fall = 1350*.82*(far-near)/far
    const opening = (u,v) => clearingEdge(u*span+237*layer,(1-v)*fall+159*layer)
    const columns = min(2110,Math.ceil(3.6*far/(1.83+.76*layer)))
    const rows = min(37,Math.ceil(16+18*(far-near)/far))
    for (let row=0; row<rows; row++) for (let j=0; j<columns; j++) {
      const u=(j+.03+.94*random())/columns
      // Most visible detail comes from the silhouette and the first stands
      // behind it, not from trees hidden at the foot of the valley.
      const k=(row+random())/rows
      const v=1-.69*k**1.59
      const edge=opening(u,v)
      if (edge===0) continue
      const grove=stand(29*u+layer*37,9*v+2*layer)
      const age=stand(u*129+.84*v,v*22-layer*14)
      const hollow=stand(16*u+.62*v+layer*22,2.4*v)
      const cover=grove*.34+age*.48+hollow*.18
      const density=max(0,min(1,(cover-.354)*3.56))
      const margin = min(u,1-u)
      const chance=edge*(.044+.86*density)*(1-.68*k)*min(1,.14+margin*3.84)
      if (random()>chance) continue
      const exposed = max(0,1-(1-v)*23)
      const h = (3.17+random()**1.36*4.82+age*2.21)*(1-.5*exposed)*(.9+.15*grove)
      const theta = random()*tau
      const spread = .84+random()*.64
      const shade = (.72+random()*.43)*(.83+.29*hollow)
      if (!plant(u,v,h,theta,spread,shade)) continue
      // Each seed tree can shelter a local cohort of younger, shorter trees.
      // Keep gaps open, even when a mature crown is right on the perimeter.
      const siblings = margin>.05 ? floor((layer ? 4.1 : 2.55)*density*random()) : 0
      for (let c=0;c<siblings;c++) {
        const angle=theta+2.39*c
        const reach=2.3+random()*3.5
        const du = reach*cos(angle)/(3.6*far)
        const dv = reach*sin(angle)/(far-near)
        const a=u+du, b=min(1,v+dv)
        if (opening(a,b)<.6) continue
        plant(a,b,h*(.45+.53*random()),angle+1.45,spread*1.07,shade*(.85+.22*random()))
      }
    }
    // Continue the woods around both shoulders. A separate seed keeps
    // the trees in the valley fixed. Sparse crowns far around the bend.
    for (const side of [-1,1]) {
      const rnd=sequence(39419+layer*7127+side*1283)
      for (let i=0;i<2200;i++) {
        const u=rnd(),k=rnd(),v=1-.69*k**1.59
        const along=side<0 ? -u*.32 : 1+u*.32
        const grove=stand(29*along+layer*37,9*v+2*layer)
        const age=stand(along*129+.84*v,v*22-layer*14)
        const density=min(1,max(0,(grove*.43+age*.57-.31)*3))
        if (rnd()>opening(along,v)*density*(1-.64*k)*(1-u*u)) continue
        const h=(3.17+rnd()**1.36*4.82+age*2.21)*(1-.5*max(0,1-(1-v)*23))
        plant(u,v,h,rnd()*tau,.84+rnd()*.64,.72+rnd()*.43,side)
      }
    }
    for (let bin=0; bin<skyline.length; bin++) {
      const [,y,z]=slope.point((bin+.5)/skyline.length,1)
      skyline[bin]=max(skyline[bin],y/-z)
    }
  }
  for(const [level,{roots,traits}] of batches.entries()){
    if(!roots.length)continue
    const geometry=crown(level)
    geometry.setAttribute('root',new T.InstancedBufferAttribute(new Float32Array(roots),4))
    geometry.setAttribute('trait',new T.InstancedBufferAttribute(new Float32Array(traits),4))
    geometry.instanceCount=roots.length/4
    const trees=new T.Mesh(geometry,material)
    trees.name=['Spruces in the ravines','Woodlands','Distant treetops'][level]
    // Instance positions live in custom attributes, outside the unit crown.
    trees.frustumCulled=false
    group.add(trees)
  }
  scene.add(group)
  return {
    group,count,
    dispose(){
      group.removeFromParent()
      for(const m of group.children)m.geometry.dispose()
      material.dispose()
    }
  }
}
