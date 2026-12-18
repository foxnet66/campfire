import * as T from 'three'
import {ImprovedNoise} from 'three/addons/math/ImprovedNoise.js'

const {min,max,hypot}=Math
const smooth=T.MathUtils.smoothstep

// Diffuse the height of the actual contact surface. The two radii distinguish
// exposed ledges from sheltered pockets where windblown snow piles up.
function blur(src,n,r){
  const tmp=new Float32Array(src.length),dst=new Float32Array(src.length)
  function sweep(a,b,step){
    for(let j=0;j<n;j++){
      const origin=step===1?j*n:j
      let total=r*a[origin]
      for(let i=0;i<=r;i++)total+=a[origin+i*step]
      for(let i=0;i<n;i++){
        b[origin+i*step]=total/(r*2+1)
        total+=a[origin+min(i+r+1,n-1)*step]-a[origin+max(0,i-r)*step]
      }
    }
  }
  sweep(src,tmp,1)
  sweep(tmp,dst,n)
  return dst
}

// Each sample stores three heights. Burial below the rock, peak drift and
// the extra loss at thaw. Differencing all three gives the slope throughout
// the shot, without re-meshing the surface or retaining simulation history.
function deposit(field,desktop){
  const noise=new ImprovedNoise()
  const {width:n,data:bed}=field.image
  const meshStep=desktop?1:2,scale=6.4/n
  const near=blur(blur(bed,n,2),n,2)
  const far=blur(blur(near,n,6),n,5)
  // Erode the lower side of every ledge before interpolating to the
  // rounded upper envelope. Bare faces must emerge ahead of the snow
  // on the ground, without a thin sheet hanging between adjacent rocks.
  const lower=blur(near.map((h,i)=>min(h,bed[i])),n,2)
  const columns=Math.floor((n-1)/meshStep)+1,rows=Math.floor(n*.81/meshStep)
  const count=columns*rows
  const pos=new Float32Array(count*3),shape=new Float32Array(count*4)
  const normal=new Float32Array(count*3),gradient=new Float32Array(count*4)
  const index=[]
  const slope=.5/(scale*meshStep)
  for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
    const k=j*columns+i,cell=meshStep*(j*n+i)
    const x=i*meshStep*scale-2.5,z=j*meshStep*scale-2.8
    const y=bed[cell],lip=y-near[cell],hollow=far[cell]-near[cell]
    const open=1.-smooth(max(0.,hollow+.18*lip),-.012,.065)
    const wall=smooth(near[cell]-lower[cell],.002,.033)
    const edge=smooth(min(i,j,columns-1-i,rows-1-j)*meshStep,0,9)
    // Long drifts cross the ledge. Finer undulations run along the
    // wind. Cold, shaded hollows are the last places to become bare.
    const wind=noise.noise(2.4*x,3.8*z,1.52)
    const rolls=noise.noise(4.8*x+1.6*z,9.2*z+.43*wind,3.74)
    const lumps=noise.noise(x*14,z*16,9.42)
    const grain=noise.noise(x*31,z*30,4.52)
    const r=hypot(x,z)+.043*rolls+.035*wind+.019*lumps
    const cold=smooth(r,.395,.858)
    const inner=smooth(r,.373,.56)
    const swept=smooth(-hollow,.004,.058)*smooth(y,.023,.174)
    const deposit=edge*inner*(.016+.101*cold)*(1.-.41*swept)
    const drift=.86+.36*wind+.22*rolls+.062*lumps+.016*grain
    // Break the tips of the drifts into scallops in the lee of the stones.
    const striae=noise.noise(4.5*x,24.*z-4.9*x+.88*wind+.25*rolls,6.37)
    // Contact shadows under the ledges. Allow the powder to smooth
    // over gravel while preserving the sharp, overhanging granite faces.
    const cap=near[cell]+max(-.049,min(.038,hollow*.53))
    const smoothY=cap+.003*lumps+.0014*grain
    const base=min(smoothY,lower[cell]-.066*wall)
    const burial=.009+.010*(.7+rolls+.88*lumps)+.019*(1-cold)+.094*(1-inner)
    const heat=.091*(1-cold)
    const melt=.022+heat+.031*open+.054*rolls-.082*wind+.025*lumps+.018*grain
    const thickness=deposit*(drift+.098*striae)
    const peak=smoothY+thickness-.095*(1-inner)
    pos[3*k]=x
    pos[3*k+1]=base-burial
    pos[3*k+2]=z
    shape[4*k]=peak-(base-burial)
    shape[4*k+1]=max(.0,melt)
    shape[4*k+2]=(.27+.73*open)*(.63+.37*smooth(r,.35,.74))*(1.-.35*wall)
    shape[4*k+3]=thickness*(.76+.24*open)
    if(i>0&&j>0&&r>.376 && y> -1.6){
      index.push(k-columns-1,k-1,k,k-columns-1,k,k-columns)
    }
  }
  for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
    const k=j*columns+i,u=k-min(i,1),v=k+min(columns-1-i,1)
    const a=k-columns*min(j,1),b=k+columns*min(rows-1-j,1)
    normal[k*3]=(pos[3*u+1]-pos[3*v+1])*slope
    normal[k*3+1]=1
    normal[k*3+2]=(pos[3*a+1]-pos[3*b+1])*slope
    gradient[k*4]=(shape[4*u]-shape[4*v])*slope
    gradient[k*4+1]=(shape[4*a]-shape[4*b])*slope
    gradient[k*4+2]=(shape[4*u+1]-shape[4*v+1])*slope
    gradient[k*4+3]=(shape[4*a+1]-shape[4*b+1])*slope
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(pos,3))
  geo.setAttribute('normal',new T.BufferAttribute(normal,3))
  geo.setAttribute('drift',new T.BufferAttribute(shape,4))
  geo.setAttribute('slopes',new T.BufferAttribute(gradient,4))
  geo.setIndex(index)
  return geo
}


// One tile of ice-grain normals and crystal seeds, generated once in
// linear space. Mipmaps filter away the finest detail towards the horizon.
function grains(){
  const n=256,bytes=new Uint8Array(4*n*n)
  let seed=547
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  for(let i=0;i<bytes.length;i++)bytes[i]=rand()*256
  const tex=new T.DataTexture(bytes,n,n,T.RGBAFormat)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipMapLinearFilter
  tex.generateMipmaps=true
  tex.needsUpdate=true
  return tex
}

const profile=`
  attribute vec4 drift;
  attribute vec4 slopes;
  uniform float pack,melt;
  varying vec3 vCrust;
  varying vec3 vDeposit;
  float recession(){return melt*melt*(1.-pack);}
`
const lift=`
  #include <begin_vertex>
  transformed.y+=drift.x*pack-drift.y*recession();
  vCrust=transformed;
  vDeposit=vec3(drift.z,drift.w*pack-drift.y*recession(),objectNormal.y);
`
function powder(light){
  const mat=new T.MeshStandardMaterial({roughness:.78,metalness:0})
  mat.customProgramCacheKey=()=> 'firn-v1'
  const crystals=grains()
  mat.onBeforeCompile=shader=>{
    for(const name of ['pack','melt','daylight','dusk','sunDir','moonDir','moonPower','winter','aurora'])shader.uniforms[name]=light[name]
    shader.uniforms.crystals={value:crystals}
    shader.vertexShader=profile+shader.vertexShader
      .replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        objectNormal.xz+=slopes.xy*pack-slopes.zw*recession();
        objectNormal=normalize(objectNormal);
      `)
      .replace('#include <begin_vertex>',lift)
    shader.fragmentShader=`
      varying vec3 vCrust,vDeposit;
      uniform float pack,melt,daylight,dusk,moonPower,winter,aurora;
      uniform vec3 sunDir,moonDir;
      uniform sampler2D crystals;
    `+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 st=vCrust.xz+vCrust.y*vec2(.31,-.18);
        vec4 grit=texture2D(crystals,st*1.51);
        vec4 clumps=texture2D(crystals,mat2(.8,.6,-.6,.8)*st*.39);
        vec4 ripples=texture2D(crystals,st*.102);
        vec2 wind=mat2(.976,-.216,.216,.976)*st;
        wind.y+=.007*(ripples.r-.5);
        vec4 furrows=texture2D(crystals,wind*vec2(.056,.241));
        float porous=.35*clumps.x+.37*grit.b+.28*ripples.a;
        float contact=smoothstep(.005,.047,vDeposit.y+.013*(porous-.5));
        float steep=smoothstep(.19,.62,vDeposit.z+.23*(clumps.b-.5));
        if(vDeposit.y<.006+.012*(porous-.44)||vDeposit.z<.28+.095*clumps.x)discard;
        float ao=vDeposit.x*(.47+.53*steep)*(.49+.51*contact);
        float night=1.-daylight-dusk;
        vec3 crystal=mix(vec3(.47,.62,.75),vec3(.77,.85,.925),contact);
        crystal*=1.-.26*night-.11*melt;
        diffuseColor.rgb=crystal*(.78+.30*porous+.124*furrows.g);
      `)
      .replace('#include <normal_fragment_maps>',`
        vec3 facet=vec3(grit.r-.5,0.,grit.g-.5)*.26;
        facet.xz+=(clumps.yz-.5)*.19+(ripples.rg-.5)*.12;
        facet.xz+=vec2(-.024,.11)*(furrows.b-.5);
        normal=normalize(normal+mat3(viewMatrix)*facet);
      `)
      .replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        // Cool multiple scattering in the shade, warmer direct light.
        reflectedLight.indirectDiffuse*=ao*vec3(.64,.79,.92);
        reflectedLight.directDiffuse*=.26+.74*ao;
        reflectedLight.indirectDiffuse+=ao*aurora*vec3(.008,.025,.023);
        // Throw only a sparse subset of crystalline facets into glint.
        // Lock each to the surface and vary the response with view and sun.
        vec3 eye=normalize(cameraPosition-vCrust);
        vec3 halfRay=normalize(eye+mix(sunDir,moonDir,moonPower));
        vec3 worldN=inverseTransformDirection(normal,viewMatrix);
        float facing=max(0.,dot(halfRay,worldN));
        float direct=dot(reflectedLight.directDiffuse,vec3(.16,.56,.28));
        float phase=fract(dot(halfRay,vec3(3.2,2.1,2.75))+clumps.b+grit.a);
        float chance=pow(1.-abs(phase*2.-1.),5.);
        float sparkle=smoothstep(.72,.93,grit.r)*chance*(.036+3.1*pow(facing,14.));
        float reach=smoothstep(.002,.17,direct)+.44*dusk;
        reflectedLight.directSpecular+=sparkle*reach*ao*vec3(2.5,2.42,2.24);
      `)
  }
  return mat
}

export function snowpack(scene,light,desktop) {
  const bed=scene.getObjectByName('Rain · drops and splashes').material.uniforms.terrain.value
  const blanket=new T.Mesh(deposit(bed,desktop),powder(light))
  blanket.name='Powder snow · drifts around the fire'
  blanket.receiveShadow=true
  blanket.visible=false
  scene.add(blanket)
  return ()=>{blanket.visible=light.pack.value>.001}
}
