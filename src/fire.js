// Campfire · The gas simulation is baked offline. Its light is calculated in real time.
// See scripts/bake.mjs for the 64-frame Yslandia-derived flow field.
import * as T from 'three'
import {coalAnchor} from './logs.js'
import {POPS,REKINDLE} from './score.js'

function randomStream(seed) {
  return () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296
}

function noiseVolume() {
  const size = 48
  const rand = randomStream(4731)
  const data = new Uint8Array(size ** 3)
  for (let i = 0; i < data.length; i++) data[i] = rand() * 256
  const texture = new T.Data3DTexture(data, size, size, size)
  texture.format = T.RedFormat
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.wrapS = texture.wrapT = texture.wrapR = T.RepeatWrapping
  texture.needsUpdate = true
  return texture
}

function cards(instances, attributes) {
  const g = new T.InstancedBufferGeometry()
  g.setIndex([0,1,2,2,1,3])
  g.setAttribute('position', new T.Float32BufferAttribute([
    -.5,0,0, .5,0,0, -.5,1,0, .5,1,0
  ], 3))
  let offset = 0
  for (const [name, n] of Object.entries(attributes)) {
    const values = instances.flatMap(row => row.slice(offset, offset+n))
    g.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(values), n))
    offset += n
  }
  g.instanceCount = instances.length
  return g
}

// All flame layers rotate about their own feet. Distinct world-space depths
// allow the logs to mask individual tongues when viewed through a gap.
const plumeVertex = /* glsl */ `
  attribute vec3 foot;
  attribute vec4 profile;
  attribute vec2 phase;
  attribute float pilot;
  uniform vec3 eye;
  uniform float seconds, fuel, gust, storyTime;
  uniform vec2 wind;
  varying vec2 uv0;
  varying vec4 plume;
  varying float alive;
  void main() {
    vec2 forward = normalize(eye.xz - foot.xz + vec2(0., .0001));
    // Crop (not stretch) the unused transparent margins of the atlas.
    float y = position.y * .86;
    float x = position.x * .80;
    float t = seconds * phase.y + phase.x;
    float flicker = sin(6.7 * t) + .58 * sin(11.57 * t);
    // Outer tongues die independently as their wicks cool. A single
    // smaller flame, rooted in the coal itself, survives until the end.
    float loss = .126+.29*length(foot.xz)+.11*phase.x;
    float size = smoothstep(loss,.96,fuel+.046*gust*flicker);
    alive = smoothstep(loss-.03,loss+.26,fuel+.067*gust*flicker);
    if(storyTime>${REKINDLE}){
      // A tiny flame under the stack first. Then the nearby kindling
      // catches, and the tallest flames only return close to dawn.
      float delay = .10+.15*profile.y+.11*fract(phase.x*2.7)+.21*length(foot.xz-vec2(${coalAnchor[0]},${coalAnchor[2]}));
      float u = clamp((fuel-delay)/(1.-delay),0.,1.);
      size = u*(.7+.3*u*(3.-2.*u));
      alive = smoothstep(.0,.53,u);
    }
    if(pilot>.5){
      size = smoothstep(.05,.46,fuel);
      alive = smoothstep(.046,.18,fuel)*(1.-smoothstep(.37,.70,fuel));
    }
    float reach = .26+.74*size;
    float bend = gust*(.86+.13*sin(10.2*seconds)+.14*sin(16.2*seconds+phase.x));
    vec3 p = foot + vec3(profile.w, profile.y * (1. + flicker * .034)*(1.-.33*bend), 0.) * y * reach;
    p.xz += wind * (bend * profile.y * y * reach);
    p.xz += vec2(forward.y, -forward.x) * x * abs(profile.x) * (.31+.69*size);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
    uv0 = vec2(.5 + x * sign(profile.x),y);
    plume = vec4(t, profile.z, phase.x, 1.-smoothstep(.38,.57,profile.y));
  }
`

const plumeFragment = /* glsl */ `
  uniform sampler2D atlas;
  uniform highp sampler3D grain;
  varying vec2 uv0;
  varying vec4 plume;
  varying float alive;
  // R is sqrt(heat). GB store the velocity in texels per simulation
  // substep, biased by 128 and scaled by 16. The baker uses 6 substeps.
  vec3 field(float frame, vec2 st) {
    vec2 cell = vec2(mod(frame,8.), floor(mod(frame,64.) / 8.));
    vec2 texel = 1. / vec2(192.,320.);
    vec2 local = clamp(vec2(st.x,1.-st.y), .5*texel, 1.-.5*texel);
    // Filter across a few texels instead of outlining subpixel eddies.
    vec3 sample0 = textureLod(atlas,(cell+local)*.125,1.45).rgb;
    return vec3(sample0.r,(sample0.gb*255. - 128.)*(6./16.)*texel);
  }
  void main(){
    if(alive<.001) discard;
    float t = plume.x;
    vec2 p = uv0;
    float border = smoothstep(.005,.08,p.y) * (1.-smoothstep(.34,.76,p.y)) * (1.-smoothstep(.605,.745,p.y));
    float warp = smoothstep(.015,.38,p.y);
    // Fine detail moves upwards together with the hot sheet.
    vec3 q = vec3(p.x*.22,(p.y-1.08*t)*.208,t*.095+plume.z);
    float billow = texture(grain,q*.49).r-.5;
    float ripple = texture(grain,q*1.72).r-.5;
    p.x += warp * (.021*billow + .008*ripple + .025*sin(t*9.-p.y*7.));
    p.y += .011 * warp * ripple;
    p.x += (p.x-.5)*.36*warp;
    p.x += (.039*sin(16.*p.y - t*7.2) + .023*sin(22.*p.y - t*11.31))*warp*(1.+1.14*plume.w);
    p.y *= .92;
    float index = t * 24.;
    float frame = floor(index), blend = fract(index);
    vec3 a = field(frame,p), b = field(frame+1.,p);
    // Reconstruct a time between two samples along the flow. A plain
    // dissolve would leave two separated, dim copies of each filament.
    float heat = mix(field(frame,p-blend*a.gb).r,
                     field(frame+1.,p+(1.-blend)*b.gb).r,blend);
    heat *= 1. + .11*billow + .05*ripple;
    float burning = smoothstep(.049,.38,heat) * (1.-smoothstep(.16,.35,abs(p.x-.5)));
    float core = smoothstep(.36,.74,heat);
    // A flickering sheet folds into and out of view. Break up both the
    // brightness and the width of the hot edge along the flow.
    float fold = texture(grain,q*vec3(.86,.43,1.04)+.14).r-.5;
    float facing = smoothstep(-.24,.19,.72*billow+.36*ripple+.7*fold);
    float rim = .098+.039*facing+.012*smoothstep(.22,.6,uv0.y);
    float filament = exp(-pow(abs(heat-.54-.034*fold)/rim,2.));
    float warmth = (.283+.917*facing)*filament + .105*core;
    float emission = burning*(.146 + 1.48*warmth) * plume.y * border;
    vec3 hot = vec3(1.,.086,.0005) + vec3(.29,.122,.0095)*warmth;
    vec3 rgb = hot * emission;
    if(rgb.r<.0004) discard;
    // Emission adds in HDR. A little extinction keeps the tips amber even
    // against a bright blue background.
    gl_FragColor=vec4(rgb,.182*burning*border)*alive;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const smokeVertex = /* glsl */ `
  uniform vec3 eye;
  uniform vec2 wind;
  uniform float gust;
  varying vec2 uv0;
  varying vec2 across;
  varying vec3 local;
  void main(){
    vec2 front = normalize(eye.xz+vec2(.0,.0001));
    across = vec2(front.y,-front.x);
    // Carry the sampling window downwind with the rising plume.
    float h=position.y*1.14;
    vec3 p=vec3(.035,.21+h,-.07);
    p.xz+=position.x*1.12*across+wind*(.28*h+.27*h*h+gust*1.14*h);
    uv0=position.xy;
    local=p;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
`
const smokeFragment = /* glsl */ `
  uniform float seconds;
  uniform float daylight,dusk,moonPower,brightness;
  uniform float fuel,gust,steam,flash,storm;
  uniform vec3 moonDir,eye,sunDir;
  uniform vec2 wind;
  uniform highp sampler3D grain;
  varying vec2 across;
  varying vec2 uv0;
  varying vec3 local;
  float noise(vec3 p) { return texture(grain,p).r-.5; }
  vec4 litSmoke(){
    float h=local.y-.21;
    float coverage=smoothstep(.04,.24,h)*(1.-smoothstep(.59,1.14,h))
                  *(1.-smoothstep(.305,.495,abs(uv0.x)));
    // Vapour rapidly loses buoyancy as rain cools the sticks. Sweep the
    // surviving wisps low across the bed instead of sending them upwards.
    float vapour=steam*(1.-smoothstep(.08,.58,h));
    coverage*=fuel+2.42*vapour;
    if(coverage<.001) discard;
    vec3 ray=normalize(local-eye);
    // The smoke slows as it cools. Advect its large rolls and three bands
    // of smaller eddies with the same travel time to avoid texture sliding.
    float travel=h*(1.68+.56*h);
    float advect=travel-seconds;
    vec2 side=vec2(-wind.y,wind.x);
    vec2 curl=vec2(sin(4.5*advect)+.52*sin(8.8*advect+.34*h),cos(3.1*advect+.4*h));
    vec2 drift=(wind*curl.x+side*curl.y)*(.024+.049*h);
    float width=.109+.123*h+.042*vapour;
    if(abs(uv0.x*1.12-dot(across,drift))>width*2.15) discard;
    float forward=pow(max(0.,dot(ray,moonDir)),14.);
    float phase=pow(max(0.,dot(ray,sunDir)),8.);
    float night=max(0.,1.-daylight-dusk);
    vec3 air=daylight*vec3(.43,.48,.52)+dusk*vec3(.16,.18,.22)+night*vec3(.009,.015,.032);
    air+=moonPower*vec3(.052,.085,.158)*(.35+1.29*forward)*smoothstep(.19,.62,h)
        +phase*(dusk*vec3(.43,.21,.10)+daylight*vec3(.43,.42,.41));
    air*=mix(vec3(1.),vec3(.11,.18,.27),storm);
    air+=vec3(.52,.67,.85)*(.14*vapour+.83*flash);
    float thickness=0., firelight=0.;
    for(int i=0;i<9;i++){
      vec3 p=local+ray*((float(i)-4.)*.058);
      float y=p.y-.21;
      vec2 radial=p.xz-vec2(.035,-.07)-wind*(.28*y+.27*y*y+gust*1.14*y)-drift;
      vec3 q=vec3(radial.x,.46*(y*(1.68+.56*y)-seconds),radial.y)*.212;
      q+=vec3(.032*h,.0,-.021*h);
      float swirl=noise(.72*q+.4), fold=noise(.84*q-.27);
      q.xz+=.048*vec2(swirl,fold);
      q.y+=.024*noise(q*1.32+.41);
      float pocket=noise(q)+.51*noise(2.43*q)+.22*noise(5.41*q+.38);
      // Fine ribbons form where successive folds shear one another.
      float fibre=1.-smoothstep(.02,.16,abs(pocket-.16));
      vec2 roll=radial+.080*vec2(fold,-swirl);
      float depth=exp(-dot(roll,roll)*1.58/(width*width));
      float density=(.86*smoothstep(.018,.31,pocket)+.44*fibre)*depth;
      vec3 toFire=p-vec3(.0,.37,.025);
      thickness+=density;
      firelight+=density*exp(-dot(toFire,toFire)*12.4);
    }
    float opacity=1.-exp(-.204*coverage*thickness);
    float hot=brightness*firelight/max(.001,thickness);
    vec3 scattered=air+vec3(1.,.344,.117)*hot*.81;
    return vec4(scattered,opacity);
  }
  void main() {
    gl_FragColor=litSmoke();
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// A short trail is a tapered section of the particle's actual 3D path.
// No buffers need to be updated or sorted in JavaScript.
const emberVertex = /* glsl */ `
  uniform float seconds,gust,fuel;
  uniform vec2 wind;
  attribute vec4 seed;
  attribute vec4 shape;
  varying vec2 st;
  varying float power;
  vec3 path(float u) {
    float a=seed.x*29.;
    float phase=u*8.+a;
    float climb=u*(1.39-.39*u);
    float sway=.039*sin(phase)+.013*sin(2.7*phase+seed.z);
    vec3 p=vec3(seed.y+(sway+seed.w*climb)*climb,
                .122 + shape.x*climb*(1.-.51*gust),
                seed.z+.098*sin(phase*.75)*climb);
    p.xz+=wind*gust*(.25+.68*shape.x+.21*seed.x)*climb;
    return p;
  }
  void main(){
    float age=fract(seconds*shape.y+seed.x);
    float u=age - shape.z * (1.-position.y);
    vec4 p=modelViewMatrix*vec4(path(u),1.);
    vec4 p1=modelViewMatrix*vec4(path(u+.006),1.);
    vec2 dir=normalize(p1.xy-p.xy+vec2(.0,.00001));
    p.xy += vec2(dir.y,-dir.x)*position.x*shape.w;
    gl_Position=projectionMatrix*p;
    st=vec2(position.x*2.,position.y);
    power=smoothstep(.04,.18,age)*(1.-smoothstep(.62,1.,age)) *
          (.43 + .57*pow(.5+.5*sin(u*37.+seed.y*83.),2.));
    power*=smoothstep(.27+.5*seed.x,.49+.5*seed.x,fuel);
  }
`
// A single pressure release ejects fragments in a fan. Larger grains
// retain heat and momentum longer, the smallest follow the updraft.
const burstVertex = /* glsl */ `
  uniform float storyTime,fuel,gust;
  uniform vec2 wind;
  attribute vec4 cue,grain;
  varying vec2 st;
  varying float power;
  vec3 arc(float age,vec3 initial){
    float drag=1.-exp(-3.15*age);
    vec3 rise=initial*(drag/3.15);
    rise.y+=age*(.49+.42*grain.w)-.53*age*age;
    rise.xz+=wind*(.085+gust*1.15)*(age-.305*drag);
    rise.x+=.013*sin(16.*age+grain.w*31.)*drag;
    return vec3(cue.z,.185+.066*grain.w,cue.w)+rise;
  }
  void main(){
    gl_Position=vec4(3.,3.,3.,1.);
    float age=storyTime-cue.x-.048*grain.y;
    float life=.31+.76*grain.z;
    if(age<0.||age>life)return;
    vec3 initial=vec3(1.28*cos(6.283*grain.x)*grain.y,
       .62+2.13*grain.z,1.13*sin(6.283*grain.x)*grain.y)*(.58+.42*cue.y);
    float t=max(.0,age-(.012+.014*grain.z)*(1.-position.y));
    vec4 p=modelViewMatrix*vec4(arc(t,initial),1.);
    vec4 q=modelViewMatrix*vec4(arc(t+.015,initial),1.);
    vec2 side=normalize((q.xy-p.xy)+vec2(.00001));
    p.xy+=position.x*vec2(side.y,-side.x)*(.0046+.005*grain.w);
    st=vec2(position.x*1.58,position.y);
    float pulse=.67+.33*cos(35.*age+grain.w*26.);
    power=cue.y*(.46+.73*fuel)*pulse*(1.-smoothstep(.18,1.,age/life));
    power*=smoothstep(.0,.01,age);
    gl_Position=projectionMatrix*p;
  }
`

const emberFragment = /* glsl */ `
  varying vec2 st;
  varying float power;
  void main() {
    float profile=exp(-8.*st.x*st.x)*smoothstep(.0,.82,st.y)*(1.-smoothstep(.77,1.,st.y));
    gl_FragColor=vec4(vec3(3.3,.51,.027)*profile*power,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const glowVertex = /* glsl */ `
  varying vec2 uv0;
  attribute float pilot;
  uniform float fuel,brightness,seconds;
  varying float radiance;
  void main() {
    uv0=2.*vec2(position.x,position.y-.5);
    vec4 p=modelViewMatrix*vec4(.0,.345,.015,1.);
    radiance=brightness;
    if(pilot>.5){
      p=modelViewMatrix*vec4(${coalAnchor.join(',')},1.);
      p.z+=.021;
      p.xy+=uv0*(.13+.042*fuel);
      radiance=(.38+.10*sin(2.4*seconds)+.065*sin(4.73*seconds+.3))*(1.-smoothstep(.14,.55,fuel));
    }else{
      p.xy += uv0 * vec2(.56,.54);
    }
    gl_Position=projectionMatrix*p;
  }
`
const glowFragment = /* glsl */ `
  varying vec2 uv0;
  varying float radiance;
  void main() {
    float r=dot(uv0,uv0);
    float glow = (exp(-5.4*r)*.079+exp(-15.*r)*.123)*(1.-smoothstep(.7,1.,r));
    gl_FragColor=vec4(vec3(1.,.162,.018)*glow*radiance,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export async function createFire(scene, {
  height = .85, diameter = .5, intensity = 1.65,
  wind = new T.Vector2(.982,-.192) // XZ, unit length at the prevailing breeze.
} = {},lighting={}) {
  const atlas = await new T.TextureLoader().loadAsync(import.meta.env.BASE_URL+'textures/fire/campfire.png')
  atlas.flipY = false
  atlas.colorSpace = T.NoColorSpace
  atlas.generateMipmaps = true
  atlas.minFilter = T.LinearMipmapLinearFilter
  atlas.magFilter = T.LinearFilter
  const grain = noiseVolume()
  const group = new T.Group()
  group.name = 'Campfire · gas, smoke and sparks'
  group.scale.set(diameter / .50, height / .85, diameter / .50)
  const eye = new T.Vector3()
  const uniforms = {
    gust:{value:0}, flash:{value:0}, storm:{value:0}, ...lighting,
    fuel:lighting.heat??{value:1}, steam:{value:0},
    eye: {value:eye}, seconds:{value:0}, atlas:{value:atlas},
    grain:{value:grain}, brightness:{value:1}, wind:{value:wind}
  }
  const effects = []
  function add(name, geometry, vertexShader, fragmentShader, blending = T.AdditiveBlending) {
    const material = new T.ShaderMaterial({
      name, uniforms, vertexShader, fragmentShader,
      blendSrc:T.OneFactor, blendDst:T.OneMinusSrcAlphaFactor,
      depthTest:true, depthWrite:false, transparent:true, blending
    })
    const mesh = new T.Mesh(geometry,material)
    mesh.name=name
    mesh.frustumCulled=false
    mesh.renderOrder=10+effects.length
    group.add(mesh)
    effects.push(mesh)
  }
  add('Smoke',cards([[]],{}),smokeVertex,smokeFragment,T.NormalBlending)
  add('Warm glow',cards([[0],[1]],{pilot:1}),glowVertex,glowFragment)
  // x, y, z at the wick; signed width, rise, radiance, lean; time offset & rate.
  const tongues = [
    [-.060,.139,-.047, .526,1.064,1.96, .085,1.348,1.00],
    [-.159,.143, .007,-.402,.626,1.46, .121, .79,1.04],
    [-.010,.122,-.132,-.296,.876,1.51,-.076,1.33, .97],
    [ .016,.129,-.061, .285,.66,1.6, .132,1.12,1.15],
    [-.012,.133,-.061, .264,.700,1.44,-.072,2.01,1.08],
    [-.083,.123,-.057,-.283,.602,1.46,-.146, .53,1.05],
    [ .161,.157, .007, .345,.697,1.84,-.082, .54,1.01],
    [ .119,.152,-.071,-.255,.541,1.57,-.119,2.18,1.08],
    [-.183,.119, .009, .297,.512,1.66, .072,1.16,1.07],
    [-.228,.112,-.099,-.213,.497,1.58,-.057, .19,1.16],
    [ .197,.076, .025, .198,.503,1.50, .031,2.37,1.12],
    [ .053,.088, .158, .122,.411,1.82,-.039,1.42,1.10],
    [-.099,.018, .126,-.166,.458,1.43,-.115, .37,1.13],
    [ .138,.059, .161, .108,.260,1.53, .028,1.95,1.14],
    [-.232,.057, .128,-.107,.246,1.50,-.031, .94,1.04],
    [ .166,.027, .117,-.193,.459,1.58,-.019, .84,1.23],
    [ .029,.086, .039, .124,.399,1.69, .046, .45,1.18],
    [ .191,.024, .142, .197,.411,1.56, .078,1.42, .97],
    [-.126,.019, .125, .134,.352,1.29, .039,1.15,1.11],
    [-.256,.089,-.002,-.181,.249,1.85, .041,1.92,1.25]
  ]
  const plumes=tongues.map(tongue=>[...tongue,0])
  plumes.push([...coalAnchor,.141,.395,1.86,.043,.66,1.13,1])
  add('Flames · 24 Hz', cards(plumes,{foot:3,profile:4,phase:2,pilot:1}), plumeVertex, plumeFragment,T.CustomBlending)
  const rand=randomStream(76831)
  const sparks=Array.from({length:142},(_,i)=>{
    const hero=i<8
    return [rand(),(rand()-.5)*.35,(rand()-.5)*.30,(rand()-.5)*.18,
      (i>=126?.64:.29)+rand()**1.52*.54, .38+.49*rand(),
      hero ? .012+rand()*.018 : .009+rand()*.010,
      hero ? .005+rand()*.005 : .004+rand()*.002]
  })
  add('Sparks', cards(sparks,{seed:4,shape:4}),emberVertex,emberFragment)

  const bursts=[]
  for(const {t,power} of POPS){
    const x=(rand()-.5)*.24,z=.02+.135*rand()
    for(let i=0;i<8+Math.round(power*12);i++)bursts.push([t,power,x,z,rand(),rand(),rand(),rand()])
  }
  add('Wood · synchronised bursts of sparks',cards(bursts,{cue:4,grain:4}),burstVertex,emberFragment)

  const light = new T.PointLight(new T.Color(1,.246,.048),intensity,3.8,2)
  light.name='Flames · warm light source'
  light.position.set(0,.40,.04)
  light.castShadow=true
  light.shadow.camera.near=.027
  light.shadow.camera.far=light.distance
  light.shadow.camera.updateProjectionMatrix()
  light.shadow.autoUpdate=false
  light.shadow.needsUpdate=true
  // Broad, short-range bounce off the coals reaches beyond the rear logs.
  const bounce = new T.PointLight(new T.Color(1,.234,.036),intensity*.31,1.02,2)
  bounce.name='Embers · reflected light'
  bounce.position.set(.052,.37,-.31)
  group.add(light,bounce)
  scene.add(group)

  function update(t,camera) {
    camera.getWorldPosition(eye)
    group.worldToLocal(eye)
    uniforms.seconds.value=t
    const pulse=1+.088*Math.sin(10.3*t)+.052*Math.sin(17.3*t+.57)+.036*Math.sin(23.41*t+2.86)
    const fuel=uniforms.fuel.value
    const rain=(lighting.rain?.value??0)+.17*lighting.snow.value
    // Heat lost into the rain produces steam, most dense just before
    // extinction. All terms depend on the playhead, never on a prior frame.
    uniforms.steam.value=rain*(.16+3.46*fuel*(1-fuel))*(.82+.18*Math.sin(t*7.12))
    let crack=0
    for(const cue of POPS){
      const age=uniforms.storyTime.value-cue.t
      if(age>=0&&age<.26)crack=cue.power*Math.exp(-age*18)
    }
    const energy=fuel*fuel*(1+.26*crack)
    uniforms.brightness.value=pulse*energy
    light.intensity=intensity*pulse*energy
    bounce.intensity=intensity*.31*(.67+.33*pulse)*energy
  }
  function dispose() {
    group.removeFromParent()
    for (const mesh of effects) { mesh.geometry.dispose(); mesh.material.dispose() }
    light.dispose()
    bounce.dispose()
    atlas.dispose()
    grain.dispose()
  }
  return {update,light,group,wind,dispose}
}
