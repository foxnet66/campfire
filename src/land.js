import * as T from 'three'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {ImprovedNoise} from 'three/addons/math/ImprovedNoise.js'
import {rainEvent} from './rain.js'

const field = new ImprovedNoise()
const noise = (x,y,z=4.31)=>field.noise(x,y,z)
const sat=x=>Math.min(1,Math.max(0,x))
const smooth=x=>sat(x)**2*(3-2*sat(x))
const {sin,cos,abs,hypot,max,min}=Math

// All dimensions in metres. The shelf curls up on both sides and drops into the valley.
export function heightAt(x,z) {
  const dist=hypot(x,z)
  const apron=smooth((dist-.59)*1.6)
  const side=smooth((abs(x-.18)-1.05)*.64)
  const back=smooth((-z-.75)*.6)
  const crest=side*(.042+.23*back)+.010*apron-.42*max(0,-z-1.02)**1.5
  return crest+(.038+.075*side)*apron*noise(2.4*x,2.1*z)+.011*noise(x*8,z*8)+.004*noise(x*28,z*28)
    +apron*.052*noise(x*3.1,z*4.4,8.12)+.003*noise(x*66,z*66)
}
function sampler(texture){
  const c=document.createElement('canvas'),s=512
  c.width=c.height=s
  const ctx=c.getContext('2d');ctx.drawImage(texture.image,0,0,s,s)
  const data=ctx.getImageData(0,0,s,s).data
  return (u,v)=>data[4*((Math.floor(u*s)&511)+s*(511-(Math.floor(v*s)&511)))+1]/255
}
function geology(tex,ground,firePulse,light){
  const mat=new T.MeshStandardMaterial({roughness:.72,vertexColors:true,metalness:0})
  mat.customProgramCacheKey=()=>ground?'shelf-v4':'outcrop-v4'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.firePulse=firePulse
    for(const name of ['moonDir','moonPower','daylight','dusk','sunDir','wet','rain','storm','storyTime','flash','boltX','pack','melt'])shader.uniforms[name]=light[name]
    for(const name in tex)shader.uniforms[name]={value:tex[name]}
    const vary='varying vec3 vOutcrop; varying vec3 vRockN;\n'
    shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vOutcrop=position;vRockN=normal;')
    shader.fragmentShader=vary+`
    uniform float firePulse,moonPower,daylight,dusk;
    uniform float wet,rain,storm,storyTime,flash,boltX,pack,melt;
    uniform vec3 moonDir,sunDir;
    uniform sampler2D granite,grit,moss;
    float scatter(vec2 p) {
      vec3 q=fract(p.xyx*vec3(.1073,.1031,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float stain(vec2 p) {
      vec2 i=floor(p),f=fract(p);
      f=f*f*(3.-2.*f);
      return mix(mix(scatter(i),scatter(i+vec2(1.,0.)),f.x),
                 mix(scatter(i+vec2(0.,1.)),scatter(i+1.),f.x),f.y);
    }
    ${rainEvent}
    // A capillary wave starts at the same place and time as each spray.
    // Let the trough trail the leading crest on the wet stone.
    vec2 wavelet(vec2 grid,float offset) {
      vec4 hit=rainHit(floor(grid)+offset,storyTime);
      float age=hit.z;
      if(age<=.0)return vec2(.0);
      vec2 v=fract(grid)-hit.xy;
      float r=length(v);
      float strip=r-(3.04+.86*hit.w)*age;
      float impulse=sin(strip*58.)*exp(-strip*strip*99.);
      float edge=max(abs(fract(grid.x)-.5),abs(fract(grid.y)-.5));
      float wave=smoothstep(.0,.013,age)*(1.-smoothstep(.033,.16,age))*
        (1.-smoothstep(.41,.5,edge))*rainAmount(fract(hit.w*13.371),rain);
      return impulse*normalize(v+.00001)*wave*(.51+.7*hit.w);
    }
    vec3 triplanar(vec3 pos,vec3 n) {
      vec3 w=pow(abs(n),vec3(5.)); w/=dot(w,vec3(1.));
      return texture2D(granite,pos.xy).rgb*w.z+texture2D(granite,pos.xz).rgb*w.y+texture2D(granite,pos.zy).rgb*w.x;
    }
    vec3 bumpRock(vec3 p,vec3 n,float r){
      vec3 u=dFdx(p),v=dFdy(p),a=cross(v,n),b=cross(n,u);
      float det=dot(a,u);
      vec3 grad=sign(det)*(dFdx(r)*a+dFdy(r)*b)/max(abs(det),.000000001);
      return normalize(n-grad/(1.+.42*length(grad)));
    }
    `+shader.fragmentShader
    .replace('#include <map_fragment>',`
      vec3 p=vOutcrop;vec3 surf=normalize(vRockN);
      float radius=length(p.xz);
      vec2 uv0=p.xz*1.03 + vec2(.15,.83);
      vec3 grass=texture2D(moss,p.xz*2.35).rgb;
      float chunks=texture2D(granite,p.xz*.78+p.yy*.23).r;
      float lichen=texture2D(moss,p.xz*.82+p.y*.46).r;
      ${ground?`
      vec3 soil=texture2D(grit,uv0).rgb;
      vec3 sand=texture2D(grit,mat2(.81,.59,-.59,.81)*uv0*1.63).rgb;
      vec3 stone=mix(soil,sand,smoothstep(.04,.3,chunks)*.7);
      float soot=mix(.18,1.,smoothstep(.42,.85,radius+.16*chunks));
      float pressed = smoothstep(.43,.69,.65*stain(p.xz*7.7)+.27*stain(p.xz*19.)+.11*chunks);
      stone=stone/(1.+8.*stone)*vec3(1.70,1.79,1.87)*soot*(1.-.44*pressed);
      float wetness=clamp(.29-sand.g*.9+.85*chunks,0.,1.)*(.44+.56*smoothstep(.54,.89,radius));
      float height=(.002*sqrt(stone.g)+.0007*sqrt(sand.r))*(1.-.42*pressed);
      float patches=smoothstep(.26,.39,lichen+chunks*.52)*smoothstep(1.12,1.9,abs(p.x-.18));
      `:`
      vec3 stone=triplanar(p*1.73,surf);
      vec3 grain=triplanar(p*5.7+vec3(.3),surf);
      float height=.0021*sqrt(stone.g)+.00065*sqrt(grain.g);
      float wetness=clamp(.72-stone.g*1.3,0.,1.);
      vec2 facet=p.xz + p.y*vec2(.46,-.82);
      float ridge=smoothstep(1.04,1.56,radius);
      // Crustose lichen grows in small, ragged colonies on exposed facets.
      vec2 scab = p.xy + p.z*vec2(.57,.74);
      float patchField=.28*stain(facet*6.2) + .46*stain(scab*26.)
                       + .23*stain(facet*69.) + .19*stain(scab*152.);
      float patches=smoothstep(.710,.826,patchField+.17*(grain.r-.15))*ridge;
      grass=mix(vec3(.26,.22,.061),vec3(.85,.76,.26),clamp(grass.r*1.56,0.,1.))*(.49+grain.g*1.7);
      if (p.x>1.) {
        patches*=smoothstep(.41,.72,.72*stain(scab*105.)+.32*stain(facet*167.));
        grass=grass*vec3(1.23,1.43,2.51)+vec3(.11,.12,.085);
      }
      vec2 joints=vec2(dot(p,vec3(-3.2,2.1,3.8)),dot(p,vec3(1.6,6.24,-3.3)));
      joints+=.20*(stain(facet*9.)-.5)+.068*stain(scab*36.)+.092*grain.g;
      joints+=.14*vec2(sin(joints.y*1.21),cos(joints.x*1.55));
      vec2 band=abs(fract(joints)-.5);
      float crack=smoothstep(.002,.021,min(band.x,band.y));
      stone*=mix(1.,.18+.82*crack,ridge*stain(scab*7.));
      height+=ridge*crack*.0028;
      stone*=1.-.045*smoothstep(.76,1.08,radius);
      stone=stone*(.48+grain.g*.97)*vec3(.88,.96,1.04);
      // Broken, milky quartz seams. The same thin strata continue over
      // adjoining facets, with small offsets where the granite has chipped.
      if (radius<.86) {
        float seam=dot(p,vec3(1.47,-5.7,1.8))+.62*sin(6.6*p.x+3.1*p.z)+.38*stain(facet*5.7)
          + .063*stain(scab*31.) + .041*(grain.g-.14) + .36*smoothstep(.34,.53,p.z);
        float depth=abs(fract(seam)-.5);
        float quartz=(1.-smoothstep(.003,.019,depth))*
          smoothstep(.49,.81,stain(scab*8.)+.22*stone.g+.24*grain.g);
        if (p.z>.29) {
          float thread=dot(p,vec3(3.9,-9.6,2.6))+.55*sin(11.*p.x+5.*p.z)
            +.15*stain(scab*23.)+.047*stain(facet*69.);
          float strand=1.-smoothstep(.004,.028,abs(fract(thread)-.5));
          quartz+=strand*smoothstep(.54,.89,stain(facet*12.)+.19*grain.g)*1.48;
        }
        height+=.00095*quartz;
        stone+=quartz*vec3(.136,.134,.121)*(.47+grain.g*4.);
      }
      `}
      diffuseColor.rgb*=mix(stone,grass*vec3(.79,.76,.62),patches);
      // Capillary moisture collects in hollows, below the grain peaks.
      // Keep raised grit dry and leave the hot, sooty hearth untouched.
      float film=0.,pool=0.;
      {
        float cool=smoothstep(.56,.94,radius);
        float skyward=smoothstep(.03,.94,surf.y);
        float openPores=clamp(1.-patches*.94,0.,1.);
        ${ground?`
        float zone=stain(p.xz*4.9+vec2(.31,.14))*.71+.29*pressed;
        float bed=p.y+.021*(sand.r-.17)+.008*(soil.g-.15);
        float catchment=smoothstep(.27,.65,zone-1.6*bed);
        float basin=1.-smoothstep(.0,.007,bed+.0045-.014*zone);
        // Only level spots fill with water. The downslope lip drains.
        basin*=smoothstep(-.64,-.10,p.z)*(.53+.47*smoothstep(.23,.89,p.x));
        pool=basin*catchment*cool*openPores;
        film=max(pool,openPores*cool*smoothstep(.37,.84,zone+.28*chunks-.42*soil.g));
        `:`
        float trickle=.62*stain(facet*8.9)+.25*stain(scab*24.)+.13*grain.r;
        float dew=smoothstep(.39,.74,trickle+.16*skyward-.49*stone.g);
        film=dew*openPores*mix(.30,1.,skyward)*(.047+.953*cool)*(.34+.66*crack);
        `}
        if(wet>.0){
          float soak=wet*openPores*mix(.24,1.,skyward);
          film=mix(film,1.,soak*(.58+.42*stain(p.xz*12.)));
          ${ground?`
          float filled=smoothstep(.03,.94,wet)*(1.-smoothstep(.003,.018,bed+.005-.012*zone));
          pool=mix(pool,1.,.75*filled*cool*openPores*smoothstep(-.8,-.4,p.z));
          film=max(film,pool);`:''}
        }
        diffuseColor.rgb*=1.-.27*film-.24*pool;
      }
      // On rock too steep to hold a full drift, individual joints and
      // upward facets still catch a dusting. A thaw clears these first.
      float dust=0.;
      if(pack>.0){
        float exposed=smoothstep(.35,.68,radius);
        vec2 face=p.xz+p.y*vec2(.13,.96);
        float powder=stain(face*64.)*.34+stain(face*15.)*.66;
        float cover=.67*surf.y+.63*powder+.31*pack+.15*chunks-.26*melt;
        dust=exposed*pack*smoothstep(.91,1.18,cover);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.39,.50,.66)*(.65+.48*powder),dust);
        film*=1.-dust;
        height*=1.-.41*dust;
      }
    `)
    .replace('#include <roughnessmap_fragment>', `float roughnessFactor=clamp(.78-wetness*.43+patches*.17,.31,.95);
      roughnessFactor=mix(roughnessFactor,.267-.088*pool,film);
      if(dust>.0)roughnessFactor=mix(roughnessFactor,.83,dust);`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directSpecular *= ${ground ? '.40' : '.50'};
      {
        // Integrate a blurred sky lobe on the water film. The narrower
        // lunar and flame highlights use the shadow-tested Three.js BRDF.
        vec3 N=inverseTransformDirection(normal,viewMatrix);
        vec3 V=normalize(cameraPosition-p);
        vec3 R=reflect(-V,N);
        float facing=max(0.,dot(N,V));
        float fresnel=.022+.978*pow(1.-facing,5.);
        float aperture=smoothstep(-.08,.29,R.y)*smoothstep(.04,.31,facing);
        float moonHalo=pow(max(0.,dot(R,moonDir)),9.);
        float sunHalo=pow(max(0.,dot(R,sunDir)),10.);
        vec3 vault=daylight*vec3(.39,.53,.73)+dusk*(vec3(.18,.22,.33)+sunHalo*vec3(.81,.37,.09));
        vault+=moonPower*(vec3(.069,.122,.221)+moonHalo*vec3(.364,.594,.91));
        float arcHalo=pow(max(0.,dot(R,normalize(vec3(boltX,.26,-1.)))),15.);
        vault=mix(vault,vec3(.084,.128,.187)*(.39+.61*daylight+.33*dusk),storm);
        vault+=flash*vec3(.36,.51,.85)*(.47+.73*arcHalo);
        // Blur the elongated reflection of the flame over the damp facets,
        // restricted to receivers already reached by the warm key light.
        vec3 fireVector=vec3(.0,.447,.04)-p;
        float fireRange=length(fireVector);
        float extent=clamp(dot(R,fireVector),.0,fireRange+.26);
        vec3 miss=abs(R*extent-fireVector);
        miss.y=max(0.,miss.y-.175);
        float blur=.12+fireRange*roughnessFactor*.55;
        float reflectedFlame=exp(-dot(miss,miss)/(blur*blur));
        vec3 key=reflectedLight.directDiffuse;
        float reached=smoothstep(.005,.093,key.r-key.b*1.35);
        vault+=vec3(2.6,.68,.13)*firePulse*reflectedFlame*reached;
        float shelter=clamp(vColor.g,0.,1.);
        reflectedLight.indirectSpecular+=vault*aperture*fresnel*film*(.56+1.47*pool)*shelter;
        reflectedLight.directSpecular*=1.+.22*film;
        float peak=max(reflectedLight.directSpecular.r,reflectedLight.directSpecular.b);
        reflectedLight.directSpecular/=1.+.96*peak;
        ${ground?'':`
        // Mica flecks split the silver glint at grazing angles. Dry faces
        // close to the fire reflect much less of the cool sky.
        float mica=smoothstep(.076,.398,.67*grain.r+.48*stone.r+.11*chunks);
        float heatDry=smoothstep(.58,.93,radius);
        float cold=smoothstep(.0,.07,reflectedLight.directSpecular.b-reflectedLight.directSpecular.r*.56);
        reflectedLight.directSpecular*=.56+.61*mica;
        reflectedLight.directSpecular*=1.-cold*(.74-.48*heatDry);
        reflectedLight.directSpecular/=1.+cold*1.35*min(1.,peak);
        `}

      }
      ${ground ? '' : `
      // Firelight scattered across the slanted slab and the chipped rim.
      float slab=(1.-smoothstep(.20,.31,length((p.xz-vec2(1.385,-.401))*vec2(1.,.98))))
        *smoothstep(.19,.87,dot(surf,vec3(-.84,.44,.28)));
      float rim=(1.-smoothstep(.117,.16,abs(p.x-.195)))*
         (1.-smoothstep(.005,.023,abs(p.z-.47+.008*stain(facet*28.))))*
         smoothstep(.084,.115,p.y)*smoothstep(.38,.75,stain(scab*42.)+grain.r);
      reflectedLight.directDiffuse+=firePulse*vec3(1.,.28,.071)*(.106*slab+.48*rim)*(.13+stone.r*6.);
      `}
    `)
    .replace('#include <normal_fragment_maps>', `normal=bumpRock(-vViewPosition,normal,height);
      {
        vec3 cap=normalize(mat3(viewMatrix)*mix(surf,vec3(0.,1.,0.),pool*.97));
        normal=normalize(mix(normal,cap,.28*film+.63*pool));
        if(rain>.0&&film>.1){
          vec2 grid=p.xz*cellsPerMetre;
          vec2 ripple=wavelet(grid,0.)+.69*wavelet(grid,71.);
          ${ground?`
          // Wind breaks up the reflected sky between raindrop impacts.
          float drift=storyTime*6.;
          vec2 wind=sin(p.xz*vec2(178.,102.)+p.zx*vec2(71.,-118.)-drift);
          ripple+=wind*(.063+.059*sin(45.*p.z+61.*p.x-drift))*pool*rain;
          `:''}
          normal=normalize(normal+mat3(viewMatrix)*vec3(ripple.x,0.,ripple.y)*(.115+.157*pool)*film);
        }
      }`)
  }
  return mat
}

export async function makeLand(scene,firePulse,light){
  let state=54483
  const rnd=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
  const range=(lo,hi)=>lo+(hi-lo)*rnd()
  const tex={}
  await Promise.all(['granite','grit','moss'].map(async name=>{
    const t=await new T.TextureLoader().loadAsync(import.meta.env.BASE_URL+'textures/'+name+'.webp')
    t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;t.colorSpace=T.SRGBColorSpace;tex[name]=t
  }))
  const relief=sampler(tex.granite),soil=sampler(tex.grit)
  const rockMat=geology(tex,false,firePulse,light),floorMat=geology(tex,true,firePulse,light)
  const geoCache=new Map(),casters=[],pebbles=[]
  let pos=[],rgb=[],idx=[]
  function submit(name,material,casts=true){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    g.setIndex(idx);g.computeVertexNormals()
    const m=new T.Mesh(g,material);m.name=name;m.castShadow=casts;m.receiveShadow=true;scene.add(m)
    pos=[];rgb=[];idx=[]
  }
  // Carve blocks by intersecting skewed bedding planes, a fractured perimeter
  // and diagonal bevels. A second, finer displacement follows the mineral grain.
  function block(x,z,dx,dz,dy,angle,detail,shade=1,sink=.05) {
    if(!geoCache.has(detail)){
      const raw=new T.IcosahedronGeometry(1,detail)
      raw.deleteAttribute('normal');raw.deleteAttribute('uv')
      geoCache.set(detail,mergeVertices(raw,1e-5));raw.dispose()
    }
    const g=geoCache.get(detail),o=g.attributes.position
    const base=pos.length/3,level=heightAt(x,z),a=dx/2,b=dy*.59,c=dz/2
    const ca=cos(angle),sa=sin(angle),s=rnd()*27
    const color=shade*range(.74,1.25),tint=range(.9,1.13)
    const ringStone=detail===22, outcrop=detail>=18 && abs(x)>1.21
    const buttress=x>1.7&&x<1.91&&z> -1.02&&z<-.76
    const planes=[[range(-.34,.34),1,range(-.4,.4)],[0,-1.05,0]]
    for(let i=0;i<8;i++){
      const phi=i*Math.PI/4+range(-.17,.17),r=i%2?range(.69,.85):range(.98,1.08)
      planes.push([cos(phi)*r,range(-.11,.14),sin(phi)*r])
      const edge=range(.46,.61)
      planes.push([cos(phi)*edge,range(.47,.615),sin(phi)*edge])
      if(i%2===0)planes.push([cos(phi)*.75,-.53,sin(phi)*.75])
    }
    const size=min(dx,dz,dy*1.88)
    const grainScale=.41
    const hero=detail>=18, slope=ringStone?sin(s*16)*.14:sin(s)*.19
    if(hero){
      planes[0]=[.23*cos(s*3),1,-.12*sin(s)]
      if(x<-.07&&x>-.32&&z>.25)planes[0]=[-.40,1,.06]
      if(x>.09&&x<.2&&z>.37)planes[0]=[0,1,.03]
      if(x>.3&&x<.39&&z<-.5)planes[0]=[-.09,1,.02]
      if(x>1.49&&x<1.6)planes[0]=[-.51,1.05,.17]
      if(x<-.85&&x>-1.21&&z<-1.5)planes[0]=[.48,1.13,.14]
      planes.push([-.7,.31,.51],[.64,.42,-.49],[sin(s)*.53,.61,cos(s)*.58])
      if(outcrop)planes[0]=[.09*cos(s),1.03,.15*sin(s)]
      if(buttress)planes.push([-.97,.29,-.48],[.08,.32,1.14])
      if(ringStone)planes.push([.63*cos(s),.49,.62*sin(s)])
    }
    for(let k=0;k<o.count;k++){
      const u=o.getX(k),v=o.getY(k),w=o.getZ(k)
      let d=0
      for(const q of planes){
        const dist=u*q[0]+v*q[1]+w*q[2]
        d=max(d,dist)+max(.022-abs(dist-d),0)**2/.088
      }
      const m=1/d,U=u*m,V=v*m,W=w*m
      const vein=V*7+U*2.1-W*2.7
      const fissure=(.34-abs(noise(U*4+s,vein,W*4+s)))*.022
      const rough=1+noise(U*2+s,V*2.4,W*2)*.045+noise(U*5,V*6+s,W*6)*.024+noise(U*15,V*14,W*16+s)*.010+fissure
      let X=x+(a*U*ca-c*W*sa)*rough,Y=level+b*(V*rough+.72-sink),Z=z+(a*U*sa+c*W*ca)*rough
      let crevice=1
      if(hero){
        const fracture=V+U*slope+.1*W-.07*noise(U*6,V,W*4+s)
        const split=max(0,1-abs(fracture-.17)/.078)**2
        X+=a*(.092*V*sin(s)-split*.094*u)
        Z+=c*(.095*V*cos(s)-split*.11*w)
        Y+=b*(.15*U*cos(s*5)+.07*W+.04*noise(vein*.42,U*2,W*3+s))
        crevice=1-.6*split
        if(outcrop){
          // Slabs shear along a common incline, broken at bedding joints.
          const skew=Math.sign(x)
          X+=skew*b*(V+.6)*(buttress ? .19 : .59+.14*sin(s))
          Y+=skew*.29*b*U
          const ridge=U-.23*V+.71*W+.16*sin(s)+.078*noise(U*5,V*4,W*3+s)
          const joint=(1-smooth(abs(ridge-.12)/.12))+.7*(1-smooth(abs(ridge+.68)/.074))
          Y-=joint*b*.22
          X-=joint*a*.101*u
          Z-=joint*c*.091*w
          crevice*=1-.84*joint
        }
        if(ringStone && x>.09 && x<.2 && z>.37){
          // A dark, sheared step splits the upper face of the foreground slab.
          const seam=U+.29*W+.128+.085*noise(U*6,V*6,W*4+s)
          const chipped=1-smooth(abs(seam)/.119)
          const lip=smooth((V-.28)/.56)
          const face=smooth((seam+.03)/.145)
          const ledge=1-smooth(abs(seam-.24)/.28)
          Y+=lip*b*(.093*ledge-.098*face-.23*chipped-.13*W+.11*noise(vein,U,W))
          X-=a*.037*chipped*u
          Z-=c*.056*chipped*w
          crevice*=1-.65*chipped-.31*lip*(1-chipped)*smooth((W+.34)/.91)
        }
        // Raise the back lip of the nearest stones without lifting their bases.
        if(ringStone && z>.31){
          Y+=.030*smooth((Y-level)/.078)*(.96-.22*W)
          Y-=.027*(1-smooth((Y-level)/.063))
        }
      }
      let micro=0
      if(detail>=2){
        const h=abs(w)>abs(u)?relief(X*1.73,Y*1.73):relief(Z*1.73,Y*1.73)
        micro=(h+(relief(X*1.73,Z*1.73)-h)*abs(v)**2-.35)*.018*grainScale
        X+=micro*(u*ca-w*sa);Z+=micro*(u*sa+w*ca);Y+=micro*v
      }
      pos.push(X,Y,Z)
      const occl=.38+.62*smooth((Y-level+.005)/(size*.42))
      const q=occl*color*crevice*(.81+.24*noise(X*14,Y*12,Z*11)+micro*24)
      rgb.push(q*tint,q,q/tint)
    }
    for(const k of g.index.array)idx.push(k+base)
    const record=[x,z,a,c,ca,sa]
    if(dx>.105)casters.push(record);else if(dx>.012)pebbles.push(record)
  }
  // The incomplete ring leaves a shallow opening facing the valley.
  const ring=[
    [-.442,.356,.249,.242,.226,.40],[-.126,.529,.238,.256,.14,-.94],[.198,.546,.303,.174,.103,-.022],
    [.419,.458,.171,.221,.147,-.73],[.61,.236,.253,.245,.144,-.07],[.622,-.12,.241,.248,.18,.52],
    [.536,-.351,.24,.24,.18,.68],[.34,-.577,.346,.276,.25,-.28],[-.016,-.60,.347,.248,.17,-.23],
    [-.326,-.531,.297,.309,.20,-.26],[-.574,-.322,.245,.26,.21,-.37],[-.624,-.057,.236,.239,.21,.21],
    [-.62,.203,.2,.24,.204,.72]]
  for(const a of ring)block(...a,22,1.11,.15)
  for(const a of [
    [1.409,-.408,.52,.52,.211,-.33],[1.95,-.31,.71,.64,.319,.12],[2.31,-1.03,.95,1.06,.47,-.28],
    [1.87,-1.44,.49,.56,.23,.37],[2.42,-.19,.88,.84,.57,-.15],[1.87,-1.85,.56,.47,.16,.39],
    [-.94,-.88,.36,.32,.16,.31],[-1.34,-1.50,.85,.58,.482,.22],[-1.81,-1.7,1.21,.86,.602,-.28],
    [-2.49,-1.98,1.18,1.11,.32,-.39],[2.77,-1.98,1.65,1.14,.58,.24],
    [-.965,-.02,.25,.32,.083,.05],[-.70,-.74,.22,.29,.12,-.38],[1.16,-.98,.22,.19,.102,.41],
    [.81,.384,.162,.109,.032,.31],[1.49,.332,.31,.267,.094,.1],[-.37,.571,.116,.14,.069,.48],
  ])block(...a,18,1.03,.22)
  for(let i=0;i<57;i++){
    const x=range(2.42,5.1)*(rnd()>.5?-1:1)+.27,z=range(-3,.5),r=range(.29,1.1)
    block(x,z,r,r*range(.7,1.3),r*range(.21,.48),rnd()*3,5,1.06,.32)
  }
  block(-1.56,-1.09,1.19,.67,.34,-.15,18,1,.17)
  block(-2.04,-1.05,.96,.58,.444,-.29,18,1.04,.18)
  block(-.318,.478,.128,.145,.10,-.32,10,.88,.21)
  block(.333,.469,.165,.156,.104,-.46,10,.89,.24)
  block(2.086,-.98,.60,.43,.513,-.49,18,1.11,.18)
  block(1.75,-.80,.291,.49,.496,-.46,18,1.09,.21)
  block(1.73,-.94,.214,.65,.471,-.63,18,.84,.12)
  block(1.89,-.95,.275,.728,.55,-.60,18,.92,.19)
  block(1.552,-.844,.195,.51,.156,-.44,18,.71,.17)
  block(-1.29,-1.11,.75,.58,.306,.23,18,.90,.21)
  // Back the grassy lip with a descending spur beneath the last spruce.
  // Leave the gravel scatter independent of the ledge detail.
  const gravelSeed=state
  block(-1.046,-1.576,.60,.535,.39,-.06,18,.89,.24)
  state=gravelSeed
  submit('Granite · fire ring and outcrops',rockMat)
  for(let i=0;i<1720;i++){
    const x=range(-1.6,2.35),z=range(-1.65,1.31)
    if(hypot(x,z)<.71||noise(x*4,z*4)<-.1&&rnd()<.74)continue
    const r=.006+.067*rnd()**4
    block(x,z,r,r*range(.43,.88),r*range(.123,.36),rnd()*6.28,r>.045?1:0,range(.68,1.44),.1)
  }
  for(const [x,z,r,turn] of [
    [.824,.193,.112,.29],[.92,.025,.075,-.4],[.994,.329,.082,.14],
    [1.209,.151,.078,-.54],[.898,.41,.122,-.16],[.955,.478,.060,.49],
    [.777,.595,.097,.44],[-.782,.149,.124,-.18],[-.808,-.14,.095,.46]
  ])block(x,z,r,r*.61,r*.18,turn,3,.97,.15)
  submit('Schist · fragments',rockMat,false)
  const step=278,stride=step+1
  const axis=v=>v*1.98+Math.sign(v)*abs(v)**5*3.95
  const shadow=(x,z,list,deep)=>{
    let f=1
    for(const [u,v,a,b,ca,sa] of list){
      if(abs(x-u)>2.8*a||abs(z-v)>2.8*b)continue
      const r=((x-u)*ca+(z-v)*sa)**2/(a*a)+((z-v)*ca-(x-u)*sa)**2/(b*b)
      f*=1-deep*(1-smooth((r-.61)/1.57))
    }
    return max(.06,f)
  }
  for(let j=0;j<=step;j++)for(let i=0;i<=step;i++){
    const x=axis(i*2/step-1),z=axis(j*2/step-1),k=pos.length/3
    const h=heightAt(x,z)+(soil(x*1.03+.15,z*1.03+.83)-.23)*.016
    pos.push(x,h,z)
    const occl=shadow(x,z,casters,.89)*shadow(x,z,pebbles,.91)
    rgb.push(occl,occl,occl)
    if(i>0&&j>0)idx.push(k-stride-1,k-1,k,k-stride-1,k,k-stride)
  }
  submit('Ground · mountain pass soil',floorMat,false)
  for(const g of geoCache.values())g.dispose()
}
