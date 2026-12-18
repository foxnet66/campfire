import * as T from 'three'
import {shafts} from './atmosphere.js'
import {stormLight} from './air.js'

// The same 3D noise drives upper and lower cloud layers. Integrate the
// extinction back to front in depth-tested slices so slopes, firs and
// peaks can penetrate the moving clouds at any depth.
export function valleyClouds(scene,noise,light){
  // Reservoirs of humid air, in metres. The tilted layers follow the spurs.
  // centre, semi-axes, tilt, optical depth, horizontal speed in m/s.
  const cells=[
    [-3390,-34,-7300, 1700,89,670,-.026,1.1,19],
    // Each shelf carries its own rising thermals. The final optional value
    // ties the lifetime of those lobes to the same parent parcel.
    [-202,-221,-5600, 906,66,251,.014,.48,15],
    [-522,-194,-5740, 295,60,117,.022,.73,15,906],
    [-246,-174,-5610, 278,99,148,.057,.97,15,906],
    [ 88,-201,-5510, 249,61,97,.001,.75,15,906],
    [525,-236,-4750, 492,96,271,.107,.51,14],
    [301,-227,-4730, 184,67,144,.147,.74,14,492],
    [512,-171,-4860, 238,114,181,.119,.97,14,492],
    [685,-163,-4790, 253,73,162,.037,.81,14,492],
    [211,-305,-3290, 357,27,178,.306,.32,12],
    [739,-253,-2430, 480,59,149,.012,.63,10],
    [451,-240,-2470, 142,44,85,.091,.85,10,480],
    [554,-222,-2470, 135,57,127,.051,.99,10,480],
    [670,-221,-2420, 128,47,91,.031,.76,10,480],
    // The right side of the lowest bank recedes behind the north spur.
    [345,-490,-3540, 277,49,116,.095,.5,11,327],
    [236,-485,-3530, 125,41,76,.047,.87,11,327],
    [350,-456,-3507, 138,58,98,.122,.98,11,327],
    [462,-449,-3604, 119,39,86,.092,.56,11,327],
    [-705,-137,-2164, 321,48,243,-.12,.48,8],
    [-411,-219,-1870, 185,27,183,.084,.38,9],
    [1374,-131,-1708, 491,54,151,.14,.95,9],
    [-1730,-76,-1460, 623,72,153,-.087,.74,8],
    [-556,-131,-1260, 197,31,183,.023,.55,7],
  ]
  const slices=16,layers=[]
  for(const [x,y,z,rx,ry,rz,a,k,speed,span=rx] of cells){
    for(let i=0;i<slices;i++){
      const dz=(i+.5)*2/slices-1
      layers.push({x,y,z:z+dz*rz,rx,ry,a,dz,k,speed,span})
    }
  }
  layers.sort((a,b)=>a.z-b.z)
  const p=[],uv=[],wind=[],tri=[]
  // Successive thermals fade out while the next parcel enters the valley.
  for(const {x,y,z,rx,ry,a,dz,k,speed,span} of layers){
    for(const phase of [0,.5]){
      const base=p.length/3
      for(const [s,t] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
        p.push(x+rx*s,y+ry*t+rx*s*a,z)
        uv.push(s,t,dz,k)
        wind.push(phase,speed,.02*x,span)
      }
      tri.push(base,base+1,base+2,base+1,base+3,base+2)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('cell',new T.Float32BufferAttribute(uv,4))
  geo.setAttribute('wind',new T.Float32BufferAttribute(wind,4))
  geo.setIndex(tri)
  const cloud=new T.Mesh(geo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{...light,weather:{value:noise}},
    vertexShader:`
    uniform float cloudTime,storm;
    attribute vec4 cell,wind;
    varying vec4 local;
    varying vec3 wp,flow;
    void main(){
      float span=wind.w*1.52;
      float age=fract(.5+wind.x+cloudTime*wind.y/span)-.5;
      float life=1.-smoothstep(.063,.43,abs(age));
      local=cell;
      local.w*=life;
      wp=position;
      wp.x+=age*span+cell.y*wind.y*.88;
      wp.y+=sin(.092*cloudTime+wind.z+cell.x*4.)*6.+age*wind.y;
      // The far stratus gets drawn up into the approaching bank. Loosen
      // the horizontal band, leaving a broken strip of light below it.
      if(storm>0. && wp.z<-6500.){
        float rise=smoothstep(.22,.91,storm);
        wp.y+=rise*(192.+cell.y*142.+cell.x*139.+48.*sin(.073*cloudTime+wind.z));
      }
      flow=vec3(wind.y*cloudTime,.016*cloudTime*wind.y,-.11*cloudTime*wind.y);
      gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
      if(life<.001)gl_Position=vec4(3.,3.,3.,1.);
    }`,
    fragmentShader:`
    uniform highp sampler3D weather;
    uniform vec3 sunDir,moonDir;
    uniform float moonPower;
    uniform float daylight,dusk,cloudTime;
    varying vec4 local;
    varying vec3 wp,flow;
    ${stormLight}
    ${shafts}
    void main(){
      float r2=dot(local.xyz,local.xyz);
      if(r2>1.) discard;
      float night=1.-daylight-dusk;
      vec3 q=(wp-flow)*vec3(.00144,.00336,.00188);
      float distant=smoothstep(5800.,6660.,-wp.z);
      vec4 a=texture(weather,q);
      vec4 b=texture(weather,q*2.85+.24*a.gbr+vec3(0.,-.003,0.)*cloudTime);
      vec4 c=texture(weather,q*9.5+.13*b.yzx);
      float billows=.24*a.r+.25*a.g+.14*a.b+.127*b.r+.137*b.g+.106*c.b;
      float evaporate=mix(.11*daylight+.052*night,-.061,storm+.82*winter);
      float edge=local.y-(a.b-.5)-.31*(b.a-.5);
      if(storm>0.){
        float inflow=smoothstep(.02,.84,storm);
        edge+=inflow*(.76*(a.r-.5)+.46*(b.g-.5)+.23*(c.a-.5));
        billows+=inflow*(.084*(b.b-.5)+.092*(c.g-.5));
        if(distant>0.){
          // Filter out sub-pixel noise in the far stratus. Advect broad
          // gaps through it to break the base into descending wisps.
          vec4 field=texture(weather,q*vec3(.19,.317,.15));
          float rise=distant*smoothstep(.22,.91,storm);
          float ragged=.58*(field.r-.5)+.74*(field.b-.5)+.48*(field.g-.5);
          edge=mix(edge,local.y+3.25*ragged+.56*(a.r-a.b)+.34*(b.g-.5),rise);
          billows=mix(billows,.23*a.r+.28*a.g+.28*field.b+.21*b.r+.85*ragged,rise);
        }
      }
      float underside=smoothstep(-.86,.24,edge);
      float radius=r2+.5*(edge*edge-local.y*local.y);
      float body=billows-.382-.233*radius-.054*(1.-underside)-evaporate+.075*(b.a-.5);
      float density=smoothstep(-.034,.092,body)*local.w*(1.-smoothstep(.49,1.,r2))*(.23+.97*underside);
      // Shade overlapping lobes from the sunny side. A probe beyond the
      // tuft filters out light travelling through a neighbouring billow.
      vec4 sunward=texture(weather,q+vec3(.096*sunDir.x,.083,.045*sunDir.z));
      float transmission=1.-.55*smoothstep(.35,.65,.57*sunward.r+.43*sunward.g);
      float cap=.69*edge+.31+sunDir.x*.38*local.x+.92*(billows-.5)+.22*(c.r-.5);
      float phase=clamp(cap*transmission+.12*underside,0.,1.);
      vec3 uv=(toSun*vec4(wp,1.)).xyz;
      float sunny=daylightAt(uv)*smoothstep(-.06,.049,sunDir.y);
      float west=clamp(.48+wp.x*.00025*sign(sunDir.x),.16,1.);
      vec3 warm=vec3(.055,.078,.128)+phase*mix(vec3(.248,.265,.304),vec3(.58,.286,.155),west);
      warm+=sunny*phase*vec3(.139,.067,.017);
      vec3 noon=mix(vec3(.26,.32,.435),vec3(1.34,1.27,1.22),phase)*(.65+.35*sunny);
      vec3 cool=vec3(.013,.025,.054)*(.51+phase);
      float litCap=max(.0,phase+.38*(moonDir.x-sunDir.x)*local.x);
      float side=pow(max(0.,dot(normalize(wp-cameraPosition),moonDir)),14.);
      vec3 lunar=vec3(.11,.18,.264)*(.29+side)*(.13+.87*litCap)*(.28+.72*daylightAt(uv));
      vec3 radiance=warm*dusk+noon*daylight+cool*night+lunar*moonPower;
      if(winter>0.){
        vec3 ice=snowLight()*(.56+.92*phase+.20*underside);
        radiance=mix(radiance,ice,winter*.94);
      }
      radiance+=vec3(.0,.031,.018)*aurora*(.56+.61*underside);
      if(storm>0.){
        float volume=.29+.75*phase+.21*underside;
        float scatter=sheetLight(wp.x/-wp.z);
        vec3 silver=skyWash()*(.49+1.12*volume)*(1.-.19*distant);
        silver+=vec3(.061,.026,.008)*dusk*distant*smoothstep(-.1,.04,sunDir.y)*(1.-underside);
        radiance=mix(radiance,silver,smoothstep(.03,.91,storm));
        radiance+=electric*scatter*volume*(.52+.46*transmission);
      }
      gl_FragColor=vec4(radiance,density*.186);
    }`
  }))
  cloud.name='Stratus · inversion fog'
  cloud.frustumCulled=false
  scene.add(cloud)
  fallstreaks(scene,noise,light)
}

// Wind-sheared precipitation shafts hang from the anvil. Four depth
// slices cross successive spurs. Hardware depth testing cuts each shaft
// off at the first face of rock or the treeline, never at the screen edge.
function fallstreaks(scene,weather,light){
  const axes=[],index=[]
  for(const z of [-6800,-4100,-2250,-1050]){
    const i=axes.length/3
    for(const y of [-820,256])for(const x of [-1.6,1.6])axes.push(-x*z,y,z)
    index.push(i,i+1,i+2,i+1,i+3,i+2)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(axes,3))
  geo.setIndex(index)
  const veils=new T.Mesh(geo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{...light,weather:{value:weather}},
    vertexShader:`
      uniform float storm,rain,snow;
      varying vec3 wp;
      void main(){
        wp=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
        if(storm<.36 && rain<.001 && snow<.001)gl_Position=vec4(3.,3.,3.,1.);
      }`,
    fragmentShader:`
      varying vec3 wp;
      uniform highp sampler3D weather;
      uniform float daylight,dusk,cloudTime;
      ${stormLight}
      void main(){
        vec3 p=.001*wp;
        float elevation=1.-smoothstep(.085,.252,p.y);
        float depth=smoothstep(.65,4.4,-p.z);
        float shear=.23+depth*.086;
        p.x+=p.y*shear-cloudTime*.022;
        p.z+=cloudTime*.0043;
        vec4 n=texture(weather,p*vec3(.29,.2,.29));
        if(snow>0.){
          // Diffuse fallstreaks bend in the crosswind, hiding successive
          // mountain faces at different distances as the snow front passes.
          vec3 q=p+vec3(.25*n.g+.23*p.y,.032*storyTime,.08*n.b);
          vec4 billows=texture(weather,q*vec3(.87,.64,.59));
          float drift=smoothstep(.23,.66,.42*n.r+.25*billows.r+.33*billows.b);
          vec3 ice=snowLight()*(.94+.42*billows.g);
          gl_FragColor=vec4(ice,elevation*snow*drift*(.11+.18*depth));
          return;
        }
        float bend=.115*(n.r-.5)+.17*(n.g-.5);
        bend+=.16*p.y*(n.b-.5);
        p.x+=bend;
        vec4 blob=texture(weather,p*vec3(.84,.24,.52));
        // Fine strands reach the slopes and dissipate irregularly.
        p.y+=storyTime*.024;
        vec4 lint=texture(weather,p*vec3(4.12,.7,1.07));
        vec4 wisp=texture(weather,p*vec3(17.62,2.1,3.8));
        float fall=.43*n.r+.32*blob.r+.17*blob.b+.08*lint.g;
        float strand=.29*lint.b+.27*lint.g+.25*wisp.g+.19*wisp.r;
        float field=smoothstep(.353,.636,fall+.115*(strand-.5));
        float distant=smoothstep(.37,.99,storm)*depth;
        float wall=mix(distant,1.,rain);
        float alpha=elevation*wall*field*(.42+.45*strand)*(.38+.24*depth);
        float beam=sheetLight(wp.x/-wp.z);
        float backlight=exp(-abs(wp.z+boltDepth)*.00057);
        vec3 air=skyWash()*(.61+.62*strand);
        air+=electric*beam*(.22+backlight*(.23+.40*strand));
        gl_FragColor=vec4(air,alpha);
      }`
  }))
  veils.name='Rain curtains · hillsides'
  veils.frustumCulled=false
  veils.renderOrder=1
  scene.add(veils)
}
