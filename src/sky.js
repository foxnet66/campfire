import * as T from 'three'
import {stormLight} from './air.js'

// One small, seamless volume. Its channels describe broad pressure waves,
// billows, and two independent bands of turbulence. No panorama is involved.
function weatherNoise() {
  let seed = 37521
  function random() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const size=64, data=new Uint8Array(size*size*size*4)
  function valueNoise(n) {
    const grid=Float32Array.from({length:n*n*n},random)
    const smooth=x=>x*x*(3-2*x)
    const blend=(a,b,t)=>a+(b-a)*t
    return (x,y,z)=>{
      x*=n; y*=n; z*=n
      const i=x|0,j=y|0,k=z|0, a=smooth(x-i),b=smooth(y-j),c=smooth(z-k)
      const u=(i+1)%n, v=((j+1)%n-j)*n, w=(((k+1)%n)-k)*n*n, offset=n*(j+n*k)
      const p=offset+i,q=offset+u
      return blend(
        blend(blend(grid[p],grid[q],a),blend(grid[p+v],grid[q+v],a),b),
        blend(blend(grid[p+w],grid[q+w],a),blend(grid[p+v+w],grid[q+v+w],a),b),c)
    }
  }
  const cells=7, seeds=Float32Array.from({length:cells**3*3},random)
  function billow(x,y,z) {
    x*=cells;y*=cells;z*=cells
    const ix=x|0,iy=y|0,iz=z|0
    let d=1
    for(let k=iz-1;k<=iz+1;k++)for(let j=iy-1;j<=iy+1;j++){
      const row=cells*((j+cells)%cells+cells*((k+cells)%cells))
      for(let i=ix-1;i<=ix+1;i++){
        const at=3*(row+(i+cells)%cells)
        const a=i+seeds[at]-x,b=j+seeds[at+1]-y,c=k+seeds[at+2]-z
        d=Math.min(d,a*a+b*b+c*c)
      }
    }
    return 1-Math.sqrt(d)
  }
  const first=valueNoise(4),second=valueNoise(9),third=valueNoise(18),last=valueNoise(32)
  let index=0
  for(let k=0;k<size;k++)for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=i/size,y=j/size,z=k/size
    const a=first(x,y,z), b=second(x,y,z), c=third(x,y,z),d=last(x,y,z)
    data[index++]=255*(.61*a+.24*b+.15*c)
    data[index++]=255*billow(x,y,z)
    data[index++]=255*(.52*b+.28*c+.20*d)
    data[index++]=255*(.67*c+.33*d)
  }
  const texture=new T.Data3DTexture(data,size,size,size)
  texture.format=T.RGBAFormat
  texture.minFilter=texture.magFilter=T.LinearFilter
  texture.wrapS=texture.wrapT=texture.wrapR=T.RepeatWrapping
  texture.needsUpdate=true
  return texture
}

const vertexShader=/* glsl */`
  varying vec3 ray;
  void main(){
    ray=position;
    gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
    gl_Position.z=gl_Position.w;
  }
`
const fragmentShader=/* glsl */`
  varying vec3 ray;
  uniform highp sampler3D weather;
  uniform vec3 sunDir,moonDir;
  uniform float moonPower;
  uniform float cloudTime,hour,dusk,daylight;
  ${stormLight}
  const float base=.146, depth=.256;
  // Mean transport in km per second of weather time. Negative Z is down-valley.
  const vec3 wind=vec3(.022,0.,-.0043);

  // HG phase function, normalized relative to isotropic scattering.
  float scatter(float cosine,float g){
    float h=max(.005,1.+g*g-2.*g*cosine);
    return (1.-g*g)/(h*sqrt(h));
  }

  // Distances are in km, measured above the ridge. A shallow saturated
  // layer feeds broad, wind-sheared lobes under a broken shelf.
  float bank(vec3 p,float cover){
    float h=(p.y-base)/depth;
    vec3 loc=p*vec3(.313,.432,.323)+vec3(.602,.077,.778);
    vec4 n=texture(weather,loc);
    float shape=.65*n.r+.235*n.g+.115*n.b;
    float low=1.-smoothstep(.0,.28,h+.22*(n.b-.5));
    float high=smoothstep(.35,1.,h+.27*(.5-n.g));
    float lift=.046*smoothstep(-1.2,1.4,p.x+wind.x*cloudTime);
    return shape+lift+cover-.428-.38*low-.33*high;
  }
  // Sample the curl in a frame following the wind. The coarse lobes
  // rise slowly and fine eddies peel away at a different velocity.
  vec3 roll(vec3 p,float lowering){
    vec4 swirl=texture(weather,p*vec3(.38,.57,.41)+vec3(.0021,-.0028,.0015)*cloudTime);
    // Undercut the leading edge. The cold outflow runs faster than
    // the cloud above, tearing smaller vortices off the main rollers.
    if(lowering>0.){
      vec3 q=p*vec3(.99,1.35,1.14)+.18*swirl.gbr+vec3(-.0052,-.0031,.002)*cloudTime;
      vec4 eddy=texture(weather,q);
      float curl=.89+1.13*(swirl.r-.5)+1.08*(swirl.g-.5)+.61*(swirl.a-.5);
      p.y+=lowering*(curl+.66*(eddy.g-.5)+.48*(eddy.b-.5)+.27*(eddy.a-.5));
      p.xz+=lowering*vec2(.52*(eddy.r-.5)-.55*curl,.42*(swirl.b-.5));
    }
    return p+(swirl.brg-.5)*vec3(.052,.031,.034);
  }
  float material(vec3 p,float body,float distanceFade,float squall){
    vec3 q=p*vec3(1.76,1.82,1.2);
    vec4 m=texture(weather,q+vec3(0.,0.,.13)+vec3(-.0034,-.0046,.0014)*cloudTime);
    vec4 n=texture(weather,q*2.9+.136*m.gbr+vec3(0.,.15,0.)+vec3(-.007,-.008,.0031)*cloudTime);
    float erosion=(.083*(1.-m.g)+.077*(1.-m.b)+distanceFade*(.067*(.5-n.g)+.056*(.5-n.b)+.035*(.5-n.a)));
    if(squall>0.){
      erosion+=squall*(.072*(.5-m.g)+.041*(.5-m.a)+distanceFade*(.039*(.5-n.g)+.027*(.5-n.r)));
    }
    return smoothstep(-.028,.068,body-erosion);
  }

  // One stellar profile per cell. Use the pixel footprint to keep small stars visible.
  vec3 hash(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.xxy+p3.yzz)*p3.zyx);
  }
  vec3 stars(vec2 p,float footprint){
    vec3 s=hash(floor(p));
    if(s.z<.81)return vec3(0.);
    vec2 v=fract(p)-(.12+.76*s.xy);
    float b=pow((s.z-.81)*5.263,8.);
    float r=max(footprint*.63,.018+.032*b);
    float dist=dot(v,v)/(r*r);
    float glow=exp(-dist)+.039*b*exp(-dist*.11);
    float twinkle=.95+.11*sin(4.0*cloudTime+s.x*61.+s.y*93.);
    return mix(vec3(.48,.68,1.),vec3(1.,.72,.47),s.x)*(.16+1.64*b)*glow*twinkle;
  }
  // Integrate light through folds in the auroral oval. A point on its
  // lower edge is indexed by azimuth and apparent elevation. The same
  // flux tube projects higher in the sky as the ray rises through it.
  vec3 northernLights(vec3 d){
    float elevation=asin(clamp(d.y,-1.,1.));
    if(elevation<.004||elevation>.53)return vec3(0.);
    float time=storyTime-82.;
    float azimuth=atan(d.x,-d.z);
    float tilt=.40*azimuth+.132+.074*sin(6.1*azimuth+.31*time);
    float bearing=azimuth+tilt*elevation;
    vec3 sheet=vec3(0.);
    vec4 fibres=texture(weather,vec3(bearing*4.4-.047*time,.25,.014*time));
    vec4 fine=texture(weather,vec3(bearing*15.3-.127*time,.14,.29+.012*time));
    vec4 hair=texture(weather,vec3(bearing*28.1-.185*time,.62,.31+.015*time));
    float flicker=.31*fibres.b+.17*fibres.a+.31*fine.b+.21*hair.b;
    float streaks=.53*smoothstep(.625,.888,.61*hair.b+.39*fine.g);
    for(int i=0;i<42;i++){
      float foot=.0135+.0035*float(i);
      float dh=elevation-foot;
      if(dh<-.025)break;
      // Wind two sheets around a drifting wave. Folds facing the eye
      // integrate over longer paths and brighten without extra masks.
      float x=bearing-tilt*foot;
      vec3 point=vec3(x+.031*time,foot*4.3,.018*time);
      vec4 eddy=texture(weather,point*.71+vec3(.11,.35,.27));
      vec4 curl=texture(weather,point*1.52+.19*eddy.rbg);
      float curlPhase=25.*foot+3.*x-.18*time;
      float pivot=.33*sin(16.5*x+31.*foot+.32*time)+.67*(eddy.g-.5);
      float angle=6.9*x+.34*time+.93*sin(curlPhase+pivot)+.46*cos(54.*foot+14.*x+.24*time);
      float wave=.084+.039*sin(angle+.31*sin(2.4*angle))+.028*sin(14.7*x-.21*time+.49*sin(28.*foot));
      float warp=.049*(eddy.r-.5)+.04*(eddy.b-.5)+.017*(curl.g-.5);
      float fold=foot-wave+warp;
      float other=foot-.092-.053*cos(7.6*x-.41*time+37.*foot+.60*cos(21.*x-.11*time)+.47*pivot)-.43*warp;
      float density=exp(-39500.*fold*fold)+.71*exp(-46000.*other*other);
      if(density<.00012)continue;
      float field=.55*eddy.b+.45*curl.r;
      float rays=clamp(2.74*flicker-.78+.68*field,.14,1.76)+streaks;
      float bright=.19+1.66*smoothstep(.33,.73,field+.1*(fibres.r-.5));
      // A pink-violet lower fringe gives way to green, then to the
      // diffuse high-altitude red emission above the bright columns.
      float h=dh/(.61+.62*field+.28*(fibres.r-.5));
      float core=smoothstep(-.006,.006,h)*exp(-25.*max(0.,h));
      float baseLight=exp(-67000.*h*h);
      float crown=smoothstep(.027,.125,h)*exp(-10.*max(0.,h));
      vec3 green=mix(vec3(.038,.88,.26),vec3(.014,.63,.78),smoothstep(.39,.72,eddy.r));
      vec3 colour=green*core+vec3(.18,.054,.15)*baseLight+vec3(.44,.063,.24)*crown;
      sheet+=colour*density*bright*mix(rays,1.,smoothstep(.05,.24,h));
    }
    return sheet*.149*smoothstep(.012,.045,elevation)*(1.-smoothstep(.29,.50,elevation));
  }
  vec3 nightSky(vec3 d,vec3 moon,float radius){
    // Five degrees per solar hour. Centre on midnight so 23:59 -> 00:00
    // is continuous. The wrap at noon occurs in full daylight.
    float nightHour=hour>12.?hour-24.:hour;
    float phase=nightHour*radians(5.);
    vec3 axis=vec3(0.,.616,-.7878);
    vec3 w=d*cos(phase)+cross(axis,d)*sin(phase)+axis*dot(axis,d)*(1.-cos(phase));
    vec2 uv=vec2(atan(w.x,-w.z),asin(clamp(w.y,-1.,1.)));
    vec3 points=stars(uv*68.,radius*68.)+.39*stars(uv*132.,radius*132.);
    vec4 mist=texture(weather,w*3.4);
    vec4 detail=texture(weather,w*13.+.143*mist.bgr);
    float lane=dot(w,vec3(.442,-.879,-.181))+.11*(mist.b-.5)+.071*(detail.r-.5);
    float dust=exp(-190.*lane*lane)*(.72*mist.r+.22*detail.g+.38*detail.b);
    vec3 deep=mix(vec3(.0026,.0065,.019),vec3(.027,.051,.098),exp(-11.*max(0.,d.y)));
    deep+=vec3(.041,.045,.078)*dust+points*(1.+1.8*dust)*smoothstep(.002,.056,d.y);
    if(aurora>0.)deep+=aurora*northernLights(d);
    float r=length(d-moon);
    vec3 glow=vec3(.59,.77,1.);
    deep+=glow*(.087*exp(-22.*r)+.29*exp(-76.*r));
    if(r<.012+radius){
      vec2 uv=(d.xy-moon.xy)/.012;
      float z=sqrt(max(0.,1.-dot(uv,uv)));
      float shading=clamp(dot(vec3(uv,z),vec3(-.37,.32,.88)),0.,1.);
      vec4 maria=texture(weather,vec3(uv*.41,.7));
      float albedo=.22+.65*smoothstep(.35,.57,maria.r)+.35*maria.g;
      vec3 disc=glow*(.126+2.94*shading*albedo);
      deep=mix(deep,disc,1.-smoothstep(.012-radius,.012+radius,r));
    }
    return deep;
  }

  vec3 air(vec3 d,vec3 sun,vec3 moon,float mu,float night,float pitch){
    float h=max(0.,d.y);
    float gold=pow(max(0.,mu),8.);
    float sunset=smoothstep(-.16,.045,sun.y);
    vec3 warm=mix(vec3(.284,.232,.276),vec3(1.25,.236,.043),gold);
    vec3 evening=mix(vec3(.158,.222,.298),warm,exp(-15.*h));
    evening+=vec3(.014,.007,.0023)*min(scatter(mu,.68),9.)*gold;
    evening*=mix(vec3(.27,.29,.45),vec3(1.),sunset);
    vec3 blue=mix(vec3(.013,.133,.423),vec3(.565,.88,1.32),exp(-17.*h));
    blue+=vec3(.024,.037,.043)*scatter(mu,.73);
    vec3 sky=evening*dusk+blue*daylight;
    float r=length(d-sun);
    sky+=smoothstep(-.19,-.02,sun.y)*mix(vec3(1.,.45,.107),vec3(1.,.91,.73),daylight)*
       (38.*(1.-smoothstep(.009-pitch,.009+pitch,r))+6.5*exp(-69.*r)+1.4*exp(-18.*r));
    if(night>.0)sky+=night*nightSky(d,moon,pitch);

    // High cirrus veil and distant streaks above the skyline.
    vec3 q=vec3(d.x,.24,d.z)/(h+.053);
    q-=1.23*wind*cloudTime;
    q.z+=.43*texture(weather,q*.114).g;
    vec4 streak=texture(weather,q*vec3(.148,.43,.317));
    vec4 grain=texture(weather,q*vec3(.91,.34,1.21)+.231*streak.gbr);
    float veil=.32*streak.r+.27*streak.b+.19*grain.r+.15*grain.g+.07*grain.b;
    vec3 haze=mix(vec3(.124,.15,.23),vec3(.47,.154,.052),gold)*dusk*(.33+.67*sunset);
    haze+=vec3(.57,.74,.97)*daylight+vec3(.023,.036,.089)*night;
    float wisp=smoothstep(.46,.646,veil)*smoothstep(.017,.088,h);
    sky=mix(sky,haze,wisp*(.49-.47*night-.32*daylight));

    // Distant fragments of stratocumulus break up the cirrus at the horizon.
    // Two depths give them different apparent speeds under the same wind.
    if(h>.0 && h<.053){
      for(int layer=0;layer<2;layer++){
        float f=float(layer);
        vec3 p=d*(9.2-2.1*f)-wind*cloudTime;
        vec4 front=texture(weather,p*vec3(.128,.32,.172)+.33*f);
        vec4 n=texture(weather,p*vec3(.42,1.42,.406)+.37*f);
        vec4 m=texture(weather,p*vec3(1.71,2.1,1.24)+.163*n.gbr);
        vec4 fray=texture(weather,p*vec3(3.41,4.14,2.88)+.237*m.gbr);
        float centre=.109+.094*f+.32*(front.r-.5)+.079*(n.r-.5)+.026*(m.r-.5)+.012*(fray.g-.5);
        float edge=(p.y-centre)/(.043+.012*f);
        float lobes=.38*n.r+.22*n.g+.14*m.g+.11*m.b+.15*front.r;
        float cap=lobes-.486-.192*edge*edge+.059*(fray.b-.5);
        float opening=smoothstep(.033,.077,r)*smoothstep(.0,.004,h)*(1.-smoothstep(.045,.053,h));
        float cluster=smoothstep(.32,.54,front.b+.3*(n.r-.5));
        float body=smoothstep(-.045,.066,cap)*opening*cluster;
        float rim=smoothstep(-.28,.35,edge)*(1.-smoothstep(.019,.14,cap));
        vec3 bankLight=haze*(.68+.46*fray.g)+vec3(2.14,.794,.151)*rim*dusk*gold*sunset;
        sky=mix(sky,bankLight,body*(.61-.55*night-.32*daylight));
      }
    }
    return sky;
  }

  // Strands of low cloud behind the rolling shelf. The curtains of
  // precipitation in the valley pick up the same light from underneath.
  vec3 horizonBank(vec3 d,float height,float flare){
    vec3 p=d*vec3(3.3,4.7,3.3)-wind*cloudTime;
    vec4 a=texture(weather,p*vec3(.183,.75,.19));
    vec4 b=texture(weather,p*vec3(.54,1.49,.68)+.17*a.gbr);
    vec4 c=texture(weather,p*vec3(1.63,3.6,1.87)+.19*b.bgr);
    float pockets=.28*a.r+.17*a.g+.15*a.b+.16*b.b+.12*b.r+.12*c.g;
    float bright=smoothstep(.35,.68,pockets);
    float luminous=exp(-16.*height);
    vec3 silver=skyWash()*(.67+1.45*luminous)*(.39+1.49*bright);
    return silver+electric*flare*(.21+1.14*bright);
  }

  void main(){
    vec3 d=normalize(ray);
    vec3 sun=normalize(sunDir);
    vec3 moon=moonDir;
    float night=max(0.,1.-daylight-dusk);
    float mu=clamp(dot(d,sun),-1.,1.);
    float pitch=length(dFdy(d));
    float h=max(.0001,d.y);
    // A pressure front moves across the pass from west to east. Its
    // lower surface sinks by 66 m, meeting the ridgeline at full cover.
    float bankOver=0.;
    float glow=0.;
    if(storm>0.){
      // The first distant discharges already occur underneath the
      // leading edge. A remaining patch of clear sky closes to the east.
      float lead=storm*(1.+.62*(1.-storm));
      float crosswind=lead-1.42*lead*(1.-lead)*d.x;
      bankOver=smoothstep(.025,.96,crosswind);
    }
    // At full cover the distant bank completely hides the upper sky.
    vec3 sky=vec3(0.);
    if(bankOver<1.)sky=air(d,sun,moon,mu,night,pitch);
    if(winter>0.){
      vec4 bank=texture(weather,d*vec3(.67,1.56,.76)-wind*cloudTime*.47);
      float winterHaze=.63+.42*bank.r+.26*bank.b+.39*exp(-14.*h);
      vec3 sheet=snowLight()*winterHaze;
      sky=mix(sky,sheet,smoothstep(.0,.97,winter*(1.+.33*(1.-winter)*d.x)));
    }
    if(bankOver>0.){
      float bearing=d.x/max(.28,-d.z);
      float dy=d.y-.078;
      glow=sheetLight(bearing)*(.23+.82*exp(-217.*dy*dy));
      vec3 shelf=horizonBank(d,h,glow);
      float crepuscular=dusk*smoothstep(-.08,.044,sun.y);
      shelf+=vec3(.29,.103,.031)*crepuscular*exp(-12.*h)*pow(max(0.,mu),7.);
      sky=mix(sky,shelf,bankOver);
    }
    float lowering=.066*bankOver+.037*winter;
    float front=(base-1.50*lowering)/h;
    float back=min(7.,(base+depth)/h);
    float optical=1.;
    vec3 cloud=vec3(0.);
    if(front<back){
      float phase=scatter(mu,.51)*.68+scatter(mu,-.18)*.32;
      vec3 drift=-wind*cloudTime;
      float cover=.024*sin(cloudTime*.098)-.012*sin(cloudTime*.159)-.099*daylight-.17*night-.125*max(0.,2.*sun.x)*dusk;
      cover=mix(cover,.034+.014*sin(.128*cloudTime),bankOver);
      cover=mix(cover,.005,winter)-.073*aurora;
      // Depth planes normal to the valley, so horizontal advection stays on
      // the same samples. Log spacing keeps a consistent angular detail.
      float stepScale=1.0167+.011*bankOver+.006*winter;
      float viewDepth=max(.4,-d.z);
      float firstLayer=floor(log2(front*viewDepth)/log2(stepScale));
      float t=exp2((firstLayer+.5)*log2(stepScale))/viewDepth;
      vec3 lightRay=normalize(sun+vec3(.39*sun.x,-.081*dusk,.11*dusk));
      lightRay=normalize(mix(lightRay,moon,smoothstep(.01,.50,moonPower)));
      float sunset=smoothstep(-.145,.019,sun.y);
      vec3 ambient=vec3(.009,.015,.038)*night+vec3(.086,.098,.121)*dusk+vec3(.165,.211,.299)*daylight;
      vec3 key=vec3(1.,.313,.054)*.228*phase*max(.1,mu*mu*mu*mu)*dusk*sunset+vec3(1.07,1.04,.98)*daylight;
      key+=vec3(1.,.46,.082)*exp(-25.*length(d-sun))*1.07*dusk;
      key+=vec3(.027,.046,.069)*night*(.5+exp(-14.*length(d-moon)));
      if(winter>0.){
        ambient=mix(ambient,snowLight()*.49,winter);
        key=mix(key,snowLight()*1.34,winter);
        lightRay=normalize(mix(lightRay,vec3(-.69,.32,-.57),winter));
      }
      if(bankOver>0.){
        // No clear-sky sunshine below the anvil. The body of the storm
        // casts a grey-blue skylight, briefly lit along the flash channel.
        float west=dusk*pow(max(0.,mu),8.)*smoothstep(-.10,.07,sun.y);
        vec3 behind=skyWash()+vec3(.11,.038,.011)*west;
        ambient=mix(ambient,skyWash()*.31,bankOver);
        key=mix(key,behind*vec3(1.93,1.74,1.61),bankOver);
        lightRay=normalize(mix(lightRay,vec3(-.76,.145,-.70),bankOver));
      }
      // Keep highlights continuous through passing clouds, even near extinction.
      float floorTransmittance=.005/max(1.,max(max(sky.r,sky.g),sky.b));
      for(int i=0;i<63;i++){
        if(t>back) break;
        float stepSize=t*(stepScale-1.);
        vec3 p=roll(d*t+drift,lowering);
        float body=bank(p,cover);
        if(body>.0){
          float detail=1.-.53*smoothstep(2.,6.,t);
          float rho=material(p,body,detail,bankOver);
          if(rho>.007){
            float height=(p.y-base)/depth;
            float ds=stepSize*rho*14.1;
            // Taper the ends of the sampling interval as the shelf drops.
            // Otherwise a dense layer could pop in as a horizontal slice.
            if(bankOver>0.){
              float u=t/front;
              ds*=mix(1.,smoothstep(.97,1.22,u)*(1.-smoothstep(4.31,5.35,u)),bankOver);
            }
            // Direct sun is attenuated along three secondary samples.
            // A second, less directional lobe approximates multiple scattering.
            float od=0.;
            vec3 offset=p+lightRay*(.044-.023*bankOver);
            float penumbra=material(offset,bank(offset,cover),detail,bankOver);
            od+=.18*penumbra;
            od+=.32*smoothstep(.079,.189,bank(p+lightRay*.174,cover));
            od+=.5*smoothstep(.083,.186,bank(p+lightRay*.46,cover));
            float sunlit=exp(-6.42*od);
            float multiple=exp(-2.2*od);
            vec3 light=ambient*(.81+1.16*height)+key*(sunlit+.073*multiple);
            if(bankOver>0.){
              // Broad skylight reaches the torn, thin edge from below.
              // At grazing angles favour diffuse transmission over direct
              // sunshine, retaining the blue-grey of the denser core.
              float fray=clamp(.88-1.96*body+.48*height,.07,.87);
              float rim=.55*fray+.45*(1.-penumbra);
              float edge=.11+.61*rim+.42*multiple+.16*sunlit;
              vec3 silver=ambient*(.41+fray)+key*edge*(.65*multiple+.19*sunlit+.16*rim);
              silver+=skyWash()*vec3(.78,.97,1.08)*smoothstep(1.48,4.62,t)*(.24+.43*rim);
              light=mix(light,silver,bankOver);
              if(glow>0.){
                // Indirect glow within the cloud plus a brighter core
                // where a break exposes the diffusely lit interior.
                float axial=t-boltDepth*.001;
                float core=1./(1.+3.45*axial*axial);
                float albedo=.57+.43*rho;
                light+=electric*glow*albedo*(.19+1.13*core)*(.23+2.18*edge*edge);
              }
            }
            float through=exp(-ds);
            cloud+=optical*(1.-through)*mix(light,sky,.56*smoothstep(3.9,7.,t));
            optical*=through;
            if(optical<floorTransmittance)break;
          }
        }
        t+=stepSize;
      }
    }
    // The last stretch of air in front of the clouds still scatters a little light.
    vec3 aureole=vec3(1.,.53,.129)*.27*dusk*exp(-23.*length(d-sun));
    float cold=moonPower*(.56+.44*optical)*exp(-6.3*length(d-moon));
    vec3 blue=vec3(.033,.073,.129)*cold;
    gl_FragColor=vec4(cloud+optical*sky+(aureole*(1.-optical)+blue)*(1.-bankOver)*(1.-winter),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function createSky(scene,light) {
  const noise=weatherNoise()
  const uniforms=light??{
    sunDir:{value:new T.Vector3(-.444,.054,-.895)},daylight:{value:0},dusk:{value:1},
    cloudTime:{value:0},hour:{value:17.75}
  }
  const material=new T.ShaderMaterial({
    vertexShader,fragmentShader,side:T.BackSide,depthTest:true,depthWrite:false,
    uniforms:{weather:{value:noise},...uniforms}
  })
  const sky=new T.Mesh(new T.BoxGeometry(2,2,2),material)
  sky.name='Sky · atmosphere and volumetric clouds'
  sky.frustumCulled=false
  sky.renderOrder=500
  scene.add(sky)
  return {
    noise,
    update(t){if(!light)uniforms.cloudTime.value=t},
    dispose(){sky.removeFromParent();sky.geometry.dispose();noise.dispose();material.dispose()}
  }
}
