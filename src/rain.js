import {flurries} from './flurries.js'
import {hailstones} from './hail.js'
import * as T from 'three'

// Rasterise a tiny top-down collision field once, from the actual timber,
// pebbles, slabs and soil. The GPU can replay hits at any instant without
// a particle history, raycasts or GPU readbacks.
function collisionField(scene){
  const n=512,step=6.4/n
  const heights=new Float32Array(n*n).fill(-10)
  const shapes=['Campfire · logs and embers','Granite · fire ring and outcrops','Schist · fragments','Ground · mountain pass soil']
  for(const name of shapes){
    const geometry=scene.getObjectByName(name)?.geometry
    if(!geometry)continue
    const points=geometry.attributes.position.array,tri=geometry.index?.array
    for(let i=0;i<(tri?.length??points.length/3);i+=3){
      const a=3*(tri?tri[i]:i),b=3*(tri?tri[i+1]:i+1),c=3*(tri?tri[i+2]:i+2)
      const x0=(points[a]+2.5)/step,z0=(points[a+2]+2.8)/step
      const x1=(points[b]+2.5)/step,z1=(points[b+2]+2.8)/step
      const x2=(points[c]+2.5)/step,z2=(points[c+2]+2.8)/step
      const xMin=Math.max(0,Math.ceil(Math.min(x0,x1,x2))),xMax=Math.min(n-1,Math.max(x0,x1,x2))
      const zMin=Math.max(0,Math.ceil(Math.min(z0,z1,z2))),zMax=Math.min(n-1,Math.max(z0,z1,z2))
      const u=x1-x0,v=z1-z0,s=x2-x0,t=z2-z0,d=u*t-v*s
      if(Math.abs(d)<1.e-7)continue
      for(let j=zMin;j<=zMax;j++)for(let k=xMin;k<=xMax;k++){
        const w1=((k-x0)*t-(j-z0)*s)/d,w2=((j-z0)*u-(k-x0)*v)/d
        if(w1<0||w2<0||w1+w2>1)continue
        const height=points[a+1]*(1-w1-w2)+points[b+1]*w1+points[c+1]*w2
        heights[j*n+k]=Math.max(heights[j*n+k],height)
      }
    }
  }
  const field=new T.DataTexture(heights,n,n,T.RedFormat,T.FloatType)
  field.needsUpdate=true
  return field
}

// The ripple shader and the particles sample the same event, even when
// scrubbing backwards. Age is signed, in seconds relative to contact.
export const rainEvent=`
  const float cellsPerMetre=9.;
  vec4 rainHit(vec2 cell, float t) {
    vec3 u=fract(cell.xyx*vec3(.1031,.11369,.13787));
    u+=dot(u,u.yzx+19.19);
    vec2 shift=fract((u.xx+u.yz)*u.zy);
    float period=.61+.21*shift.y;
    float phase=t/period+shift.x;
    vec3 q=fract(vec3(cell,floor(phase))*vec3(.17389,.25719,.18371));
    q+=dot(q,q.yzx+17.17);
    vec3 r=fract((q.xxy+q.yzz)*q.zyx);
    return vec4(.19+.62*r.xy,(fract(phase)-1.)*period+.16,r.z);
  }
  float rainAmount(float seed,float amount){
    return smoothstep(.0,.045,amount)*(1.-smoothstep(amount-.064,amount+.036,seed));
  }
`

export function rainfall(scene,light,desktop){
  let seed=711
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const origins=[],traits=[]
  // The main drops and their spray share a footprint. Extra fine drops
  // are offset from this lattice. Beyond the ledge, widen into a frustum.
  const append=(x,layer,z)=>{
    origins.push(x,layer,z)
    traits.push(random(),random(),random(),random())
  }
  for(let i=-21;i<34;i++)for(let j=-22;j<25;j++){
    append(i,0,j)
    append(i,1,j)
    if(desktop)append(i,2,j)
    append(i,3,j)
    if(desktop)append(i,4,j)
  }
  const total=desktop?12400:6500
  for(let i=0;i<total;i++){
    const z=-2.3-19*random()**1.36
    append((random()-.5)*(7-1.6*z)-.22*z,-1,z)
  }
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,0,0,1,0,0,-1,1,0,1,1,0],3))
  geo.setIndex([0,1,2,2,1,3])
  geo.setAttribute('origin',new T.InstancedBufferAttribute(new Float32Array(origins),3))
  geo.setAttribute('grain',new T.InstancedBufferAttribute(new Float32Array(traits),4))
  const mat=new T.ShaderMaterial({
    uniforms:{...light,pixels:{value:900},terrain:{value:collisionField(scene)}},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
    attribute vec3 origin;
    attribute vec4 grain;
    uniform sampler2D terrain;
    uniform float storyTime,daylight,dusk,gust,flash,rain,heat,pixels,boltX;
    varying vec2 uv0;
    varying vec4 tint;
    ${rainEvent}
    void main(){
      gl_Position=vec4(3.,3.,3.,1.);
      float layer=origin.y;
      bool nearCamp=layer>=0.;
      bool spray=layer==1.||layer==2.;
      float age,size;
      vec3 hit;
      if(nearCamp){
        vec2 cell=origin.xz;
        float offset=layer<3. ? 0. : (layer==3. ? 71. : 118.);
        vec4 event=rainHit(cell+offset,storyTime);
        age=event.z;
        if(spray ? age<0. : age>.015)return;
        size=event.w;
        hit.xz=(cell+event.xy)/cellsPerMetre;
        vec2 texel=(hit.xz+vec2(2.5,2.8))/6.4+.5/vec2(textureSize(terrain,0));
        hit.y=textureLod(terrain,texel,0.).r+.003;
      }else{
        float period=(7.1-.39*origin.z)/(5.3+3.45*grain.x);
        float phase=storyTime/period+grain.y;
        age=(fract(phase)-1.)*period;
        size=fract(grain.w+floor(phase)*.618);
        hit=vec3(origin.x+2.*(size-.5),-1.3+.23*origin.z,origin.z);
      }
      float factor=rainAmount(fract(size*13.371),rain);
      if(factor<=0.)return;

      // Freeze each eddy at the time and place of impact. All the drops
      // close to one another bend together, without sliding on the rocks.
      float impactTime=storyTime-age;
      float eddy=sin(1.35*impactTime-.89*hit.x+1.12*hit.z);
      float wind=mix(gust,.76,.76*smoothstep(1.,11.,-hit.z));
      float drift=wind*(3.74+.61*eddy+.58*(grain.w-.5));
      float sizeClass=layer>2. ? .76*size : size;
      float speed=5.26+2.86*sizeClass+.68*grain.x;
      vec3 v=vec3(drift+.12,-speed,-.39-.78*grain.y+.3*eddy);
      float width=.00086+.00126*sizeClass;
      float shutter=.008+.006*grain.z;
      float alpha=(.099+.134*sizeClass*sizeClass)*(.65+.57*grain.y);
      vec3 p;
      if(spray){
        // A thin fan catches skylight as the bead leaves the impact,
        // followed by a higher, slower arc. Gravity brings both back.
        float angle=6.283*(size+grain.x);
        float jet=layer==1. ? .34+.48*size : .19+.31*size;
        float spread=layer==1. ? .13+.32*grain.z : .28+.41*grain.z;
        v=vec3(.065*drift+spread*sin(angle),jet,spread*cos(angle));
        p=hit+v*age;
        p.y-=4.905*age*age;
        v.y-=9.81*age;
        width=.00126+.00122*size;
        shutter=.012;
        alpha=(.28+.47*size)*(1.-smoothstep(.056,.196,age/jet));
      }else{
        // During the final shutter interval only the part above the
        // contact plane contributes. Avoid drawing through the ledge.
        p=hit+min(age,0.)*v;
        alpha*=1.-smoothstep(.0,shutter,age);
        shutter=max(.0,shutter-max(age,0.));
        if(nearCamp)alpha*=1.-smoothstep(1.78,2.46,p.y);
      }

      vec4 view=viewMatrix*vec4(p,1.);
      float dist=-view.z;
      if(dist<.18||alpha<.001)return;
      vec3 velocity=mat3(viewMatrix)*v;
      vec2 projected=velocity.xy+velocity.z*view.xy/dist;
      vec2 direction=normalize(projected+vec2(.00001));
      vec2 normal=vec2(-direction.y,direction.x);
      float pixel=2.*dist/(pixels*projectionMatrix[1][1]);
      // Defocused near streaks spread over more pixels without adding
      // energy. Keep an antialiased footprint even on subpixel splashes.
      float defocus=.010*(1.-smoothstep(.19,1.89,dist));
      float extent=sqrt(width*width+1.33*pixel*pixel+defocus*defocus);
      view.xyz-=velocity*shutter*position.y;
      view.xy+=extent*(normal*position.x+direction*(1.-2.*position.y));
      gl_Position=projectionMatrix*view;
      uv0=position.xy;

      vec3 toFire=p-vec3(.0,.31,.0);
      float glow=heat*heat/(.22+dot(toFire,toFire));
      float backlit=.54+.43*daylight+.33*dusk;
      vec3 bolt=normalize(vec3(boltX,.26,-1.));
      float beam=max(0.,dot(normalize(p-cameraPosition),bolt));
      float scatter=flash*(1.09+1.31*pow(beam,10.));
      vec3 radiance=vec3(.34,.45,.57)*(backlit+scatter);
      radiance+=vec3(.63,.203,.048)*glow;
      if(spray)radiance*=1.24;
      else radiance*=1.+.21*(1.-smoothstep(2.,4.,dist));
      float fade=width/extent*factor*smoothstep(.22,.96,dist);
      tint=vec4(radiance,alpha*fade);
    }`,
    fragmentShader:`
    varying vec2 uv0;
    varying vec4 tint;
    void main(){
      float r=uv0.x*uv0.x;
      float weight=exp(-3.64*r)*smoothstep(0.,.21,uv0.y)*(1.-smoothstep(.48,1.,uv0.y));
      gl_FragColor=vec4(tint.rgb,tint.a*weight);
    }`
  })
  const mesh=new T.Mesh(geo,mat)
  mesh.name='Rain · drops and splashes'
  mesh.frustumCulled=false
  mesh.renderOrder=38
  mesh.visible=false
  scene.add(mesh)
  const flakes=flurries(scene,light,desktop)
  const stones=hailstones(scene,light,mat.uniforms.terrain.value,desktop)
  return (weather,h)=>{
    stones(weather)
    flakes(weather,h)
    mesh.visible=weather.rain>.001
    mat.uniforms.pixels.value=h
  }
}
