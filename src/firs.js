import * as T from 'three'

// Screen landmarks specify only the treetops in the opening view. Each crown is
// grown in its own local frame and the complete stands are batched in world space.
// u, v, camera depth (m), visible crown length, spread, density, lean
const stand = [
  [-34,221,18,138,31,.75,.12],
  [  6,179,12,205,52,.83,.085],
  [ 75,245,21,108,30,.78,.033],
  [106,246,16,102,34,.71,.041],
  [196,282,14,105,38,.85,.06],
  [374,371,17,85,26,.76,.025],
  [1100,387,16,149,57,.69,.012],
  [1170,411,21,120,43,.83,.03],
  [1238,327,13,191,64,.83,-.056],
  [1325,358,16,154,56,.99,-.036],
  [1385,329,24,106,38,.85,-.06],
  [1460,303,21,78,38,.48,.015],
  [1504,287,17,108,38,.95,-.048],
  [1555,242,14,120,54,.96,-.061],
  [1586,246,12,137,55,.98,-.056],
  [1697,253,23,129,53,.81,-.12]
]

const tau = Math.PI * 2
const { sin, cos, min, max } = Math

export function createFirs(scene,light = {
  sunDir:{value:new T.Vector3(-.444,.054,-.895)},daylight:{value:0},dusk:{value:1}
}) {
  let seed = 90724
  const rand = () => (seed = Math.imul(1664525, seed)+1013904223 >>> 0) / 4294967296
  const between = (lo,hi) => lo+(hi-lo)*rand()
  const positions = [], traits = [], indices = [], bends = []
  function grow([u,v,depth,visible,spread,density,lean]) {
    const m = depth / 1350
    const px = .46 + (u-836)*m
    const py = .895 - depth*sin(.204) - (v-470.5)*m*cos(.204)
    const pz = 2.25 - depth*cos(.204) + (v-470.5)*m*sin(.204)
    const shade = between(.87,1.16)
    const gap = between(8.7,12.5)
    const phase = rand()*tau
    function vertex(x,y,z,light,bark=false) {
      const width=u>=1090&&u<=1325 ? 1+.28*min(1,-y/(.63*visible)) : 1
      positions.push(px+x*m*width,py+y*m,pz+z*m*width)
      // Project each spray onto a crown normal, independent of the camera.
      bends.push(phase,Math.max(0,1+y/(visible+240))**2,Math.min(1,Math.hypot(x+y*lean,z)/spread))
      traits.push(x+y*lean,z,light*shade,bark ? 1 : 0)
    }
    const trunk = h => [lean*h+.93*sin(phase+h*.069),-h,.71*sin(h*.053)]
    // A tapered, slightly crooked leader. No hidden stump or roots above the ridge.
    const bottom = visible+255, rings = 22
    for (let j=0; j<=rings; j++) {
      // A high orbit can see past the lip. Continue each trunk down the
      // reverse slope, without changing its original crown silhouette.
      const h = bottom*(j/rings)**1.39+Math.max(0,j-rings+4)**2*39
      const [x,y,z] = trunk(h)
      const width = .49+min(h,198)*.011
      for (let s=0; s<6; s++) {
        const a = tau*s/6
        const base = positions.length/3, next = s===5?base-5:base+1
        vertex(x+width*cos(a),y,z+width*sin(a),.24+.16*rand(),true)
        if (j) indices.push(base-6,next-6,base,next,base,next-6)
      }
    }

    // Buds are small, irregular sprays around each branch, not camera-aligned cards.
    function shoot(x,y,z,a,l,rise,light) {
      const dx = cos(a), dz = sin(a)
      const size = min(2.47,l*.4)*between(.74,1.2)
      const base = positions.length/3
      // Thin, tapering lateral sprays around the axis of a twig. Leaving
      // openings at their bases lets the backlit sky break up the silhouette.
      const phase = rand()*tau
      for (let j=0; j<5; j++) {
        const angle = j*2.39 + phase
        const reach = between(.24,.51)+j*.086
        const tip = reach+between(.31,.53)
        const side = size*cos(angle), up = size*sin(angle)
        const brightness = light*max(.12,.55+.42*sin(angle)+.35*rand())
        const n = base+3*j
        vertex(x+dx*l*(reach-.28)+dz*up*.51,y+rise*(reach-.28)+side*.51,z+dz*l*(reach-.28)-dx*up*.51,brightness*.39)
        vertex(x+dx*l*reach-dz*side*.88,y+rise*reach+up*.88,z+dz*l*reach+dx*side*.88,brightness*.73)
        vertex(x+dx*l*tip-dz*side*1.35,y+rise*tip+up*1.35+.91,z+dz*l*tip+dx*side*1.35,brightness*1.09)
        indices.push(n,n+1,n+2)
      }
    }
    for (let k=0; k<9; k++) {
      const [x,y,z] = trunk(3+k*.8)
      shoot(x,y,z,phase+2.4*k,1.5+.33*k,2.1+.36*k,.68)
    }
    for (let h=8; h<visible+42; h+=gap*between(.68,1.24)) {
      const branches = Math.floor(between(4,7))
      const whorl = rand()*tau
      const crown = min(1,(h+.5)/(visible*.92))
      const width = 1.03*min(spread, h*.59+1.5, spread*(.08+.91*crown**.82))
      const [x,y,z] = trunk(h)
      for (let k=0; k<branches; k++) {
        if (rand() > density && h>18) continue
        const a = whorl + tau*k/branches + between(-.33,.33)
        const dx = cos(a), dz = sin(a)
        const l = width*between(.68,1.17)
        const drop = l*(between(-.20,.04)+.53*crown)
        const lift = l*between(.18,.39)
        const drift = l*between(-.16,.16)
        const foot = y+between(-2,2)
        const light = (.64+.15*(1-crown))*between(.61,1.29)
        const segments = Math.ceil(l/7.6)+2
        const sparse = rand() > density+.04
        for (let j=0; j<=segments; j++) {
          const t = j/segments
          const bx = x + t*(dx*l-dz*drift*t)
          const by = foot - t*drop + t**3*lift + between(-.35,.35)
          const bz = z + t*(dz*l+dx*drift*t)
          const r = (.66+.52*crown)*(1-.86*t)
          const base = positions.length/3
          vertex(bx,by-r,bz,.14,true)
          vertex(bx,by+r,bz,light,true)
          if (j) indices.push(base-2,base-1,base,base-1,base,base+1)
          if (t<.08 || (sparse && rand()>.39)) continue
          const size = min(10.3,l*.41)*between(.7,1.36)*(1-.27*t)
          const yaw = a+(j%2?1:-1)*between(.35,1.3)
          shoot(bx,by,bz,yaw,size,size*between(-.45,.68),light)
          if (rand()<density) shoot(bx,by,bz,a-.35*(yaw-a),size*.86,size*between(.28,.92),light*between(.76,1.3))
        }
      }
    }
    // Shaded, open whorls on the lower bole. Keep the primary canopy seed.
    const save=seed
    for(let h=visible+44;h<visible+345;h+=between(11,19)){
      const [x,y,z]=trunk(h)
      const extent=spread*between(.7,1.08)
      for(let j=0;j<5;j++){
        const a=phase+tau*j/5+h*.37
        if(rand()<.18)continue
        const reach=extent*between(.58,1)
        const dx=cos(a)*reach,dz=sin(a)*reach,dy=-reach*between(.05,.46)
        const base=positions.length/3
        vertex(x,y-.8,z,.18,true)
        vertex(x,y+.8,z,.17,true)
        vertex(x+dx,y+dy,z+dz,.26,true)
        indices.push(base,base+1,base+2)
        for(let l=0;l<4;l++){
          const r=.21+l*.2
          shoot(x+dx*r,y+dy*r,z+dz*r,a+(l%2?1:-1)*.92,reach*.34,-reach*.09,between(.19,.42))
        }
      }
    }
    seed=save
  }
  for (const tree of stand) grow(tree)
  const geometry = new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('bend',new T.Float32BufferAttribute(bends,3))
  geometry.setAttribute('spray',new T.Float32BufferAttribute(traits,4))
  const material = new T.ShaderMaterial({
    uniforms:{...light}, side:T.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 spray;
      uniform vec3 sunDir,moonDir;
      attribute vec3 bend;
      uniform float moonPower,gust,storyTime,storm,flash,boltX;
      uniform float dusk, daylight,pack,winter,melt;
      varying vec3 radiance;
      void main() {
        vec2 radial = normalize(spray.xy + vec2(.001));
        vec3 crown = normalize(vec3(radial.x,.62-.53*spray.w,radial.y));
        float incident = max(0., dot(crown,sunDir));
        float night = max(0.,1.-dusk-daylight);
        float glow = spray.z * (.78+.77*incident);
        vec3 twilight = mix(vec3(.015,.017,.016)+glow*vec3(.057,.042,.014),
                            vec3(.013,.012,.012)+glow*vec3(.031,.023,.014),spray.w);
        vec3 albedo = mix(vec3(.037,.061,.035),vec3(.049,.036,.027),spray.w);
        vec3 noon = albedo*(vec3(.45,.55,.72)+spray.z*vec3(.51,.56,.58)+
                           incident*vec3(1.24,1.1,.83)*(.35+spray.z));
        radiance = twilight*dusk + noon*daylight + night*vec3(.0019,.0032,.0051);
        radiance+=moonPower*vec3(.012,.022,.035)*max(.0,dot(crown,moonDir))*(.16+spray.z);
        float reach=smoothstep(.04,.9,bend.y);
        float wave=2.8*storyTime+bend.x;
        vec3 p=position;
        p.x+=gust*(.28+.084*sin(wave)+.038*sin(wave*2.14))*reach;
        p.xy+=gust*bend.z*vec2(.042,-.067)*(.82+.31*sin(wave*3.1+position.y*4.));
        radiance=mix(radiance,vec3(.006,.011,.014)*(.24+.78*daylight+.49*dusk)*(.58+spray.z),storm);
        float rim=max(.0,dot(crown,normalize(vec3(boltX,.43,-1.))));
        radiance+=flash*vec3(.045,.065,.09)*(.12+rim)*spray.z;
        if(pack>0.){
          // Ice weighs the tips down. Upper sprays intercept much more
          // powder than the undersides or the sheltered crown interior.
          float drift=dot(position,vec3(5.42,16.9,7.3));
          float cover=clamp(spray.z*1.52+.11*sin(drift)+.1*bend.z,0.,1.);
          float frost=pack*smoothstep(.57,1.08,cover+.40*pack-.27*melt);
          frost*=mix(1.,.51,spray.w);
          vec3 scatter=daylight*(vec3(.28,.37,.49)+incident*vec3(.67,.58,.47));
          scatter+=dusk*(vec3(.14,.20,.31)+incident*vec3(.51,.28,.13));
          scatter+=night*vec3(.025,.056,.104)*(.36+.64*moonPower);
          scatter*=1.-.52*winter;
          radiance=mix(radiance,scatter*(.42+.59*cover),frost);
          p.y+=.023*frost-.046*pack*bend.z;
        }
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 radiance;
      void main(){
        gl_FragColor=vec4(radiance,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const group = new T.Mesh(geometry,material)
  group.name = 'Spruces along the ridge'
  scene.add(group)
  return {
    group,
    dispose() {
      group.removeFromParent()
      geometry.dispose()
      material.dispose()
    }
  }
}
