// Alpine fescue, its flowering stems and the low cushions between the stones.
// Dimensions are in metres. Only the wind field and incident light change at runtime.
import * as T from 'three'

// The water and the centreline of its host blade must move together.
const bend = /* glsl */ `
  attribute vec3 flex;       // bending amplitude, phase, silkiness or bead radius
  uniform float seconds, pixels, gust, pack;
  uniform vec3 sunDir;
  vec3 bentStem(out float flutter) {
    vec3 p = position;
    float wave = dot(p.xz, vec2(3.2, 1.8)) - seconds*1.72;
    flutter = .48*sin(wave) + .21*sin(1.76*wave + flex.y)
                  + .12*sin(2.91*wave + .45*flex.y) + .21*cos(.47*wave - 1.1);
    p.xz += vec2(flutter, .29*cos(wave + flex.y)) * flex.x;
    float rush=gust*(.74+.18*sin(2.1*p.x-5.67*seconds)+.14*sin(wave*4.3+.23*flex.y));
    p.xz+=flex.x*rush*vec2(6.6,-1.7);
    p.y-=flex.x*rush*2.7;
    p.y-=flex.x*pack*2.5;
    p.x+=flex.x*pack*1.9;
    return p;
  }
`

const bladeVertex = /* glsl */ `
  ${bend}
  attribute vec4 strand;     // unit tangent, signed half width
  attribute vec4 pigment;    // reflectance, exposure inside the tussock
  uniform float pulse, daylight, dusk, moonPower, storm, flash, melt;
  uniform vec3 moonDir;
  varying vec3 colour;
  varying vec2 profile;
  void main() {
    float flutter;
    vec3 p=bentStem(flutter);
    float frost=0.;
    if(pack>0.){
      // Loaded stems bow under the powder. Most of the low blades are
      // hidden by the solid drift surface; only the taller heads remain.
      float cap=.31+.44*pigment.a+.36*flex.z+.12*cos(flex.y+position.y*182.);
      frost=pack*smoothstep(.48,1.,cap+.13*pack-.38*melt);
    }
    vec4 view = modelViewMatrix * vec4(p,1.);
    vec3 axis = normalize(mat3(modelViewMatrix)*strand.xyz);
    vec3 side = normalize(cross(axis, normalize(-view.xyz)) + vec3(1e-6));
    // Integrate subpixel blades over a camera pixel. Widening the ribbon without
    // reducing coverage here makes distant panicles look like solid twigs.
    float pixel = max(.00001, -2.*view.z / (pixels*projectionMatrix[1][1]));
    float width = abs(strand.w)*(1.+frost*1.13);
    float extent = width + .64*pixel;
    view.xyz += side * sign(strand.w) * extent;
    gl_Position = projectionMatrix * view;
    profile = vec2(sign(strand.w), width/pixel);

    vec3 t = strand.xyz;
    vec3 v = normalize(cameraPosition-p);
    vec3 toFire = vec3(0.,.4,.04)-p;
    vec3 f = normalize(toFire);
    float night = max(0., 1.-daylight-dusk);
    // Light scattered from the cylindrical shaft, plus narrow longitudinal glints.
    float fibre = .58 + .42*sin(flex.y+dot(p,vec3(19.,23.,13.)));
    float rim = pow(max(0.,1.-abs(dot(t,normalize(mix(sunDir,moonDir,moonPower)+v)))),7.);
    float exposure = pigment.a;
    float sunlit = (1.-.78*abs(dot(t,sunDir)))*fibre;
    float warm = (1.-.63*abs(dot(t,f))) * pulse / (.36 + dot(toFire,toFire));
    // Ambient sky and glancing sunlight vary independently of the campfire.
    vec3 light = night*vec3(.013,.026,.057);
    light+=moonPower*vec3(.23,.36,.48)*(.34+.66*fibre);
    light += dusk*(vec3(.24,.316,.428) + vec3(.65,.46,.25)*sunlit);
    light += daylight*(vec3(.59,.68,.79) + vec3(1.44,1.24,.91)*sunlit);
    light=mix(light,vec3(.11,.18,.27)*(.26+.82*daylight+.53*dusk),storm);
    light+=flash*vec3(.76,1.04,1.46)*(.48+fibre);
    warm *= .49+.51*smoothstep(-.02,.17,p.y);
    float straw = smoothstep(.91,1.31,pigment.r/max(.01,pigment.g));
    light += mix(vec3(.37,.32,.068),vec3(.86,.43,.112),straw)*warm;
    float sheen = pow(max(.0,cos(flex.y+dot(p,vec3(57.,91.,74.)))),6.);
    light *= .83+sheen*.87;
    vec3 specular = moonPower*vec3(.059,.114,.19) + dusk*vec3(.34,.195,.116) + daylight*vec3(.47,.415,.314);
    specular=specular*(1.-.84*storm)+flash*vec3(.55,.79,1.21);
    colour = pigment.rgb * exposure * light +
             specular*exposure*(.09 + .91*fibre)*rim*flex.z;
    if(frost>0.)colour=mix(colour,light*vec3(.49,.57,.67)*exposure,frost);
  }
`
const bladeFragment = /* glsl */ `
  varying vec3 colour;
  varying vec2 profile;
  void main() {
    float x = abs(profile.x);
    float w = profile.y;
    float coverage = clamp(w + .5 - (w+.64)*x,0.,min(1.,2.*w));
    float rib = .82 + .18 * smoothstep(.71,.91,x) + .20*(1.-smoothstep(.0,.28,x));
    gl_FragColor = vec4(colour*mix(1.,rib,smoothstep(.6,1.8,w)), coverage);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const tau = 2 * Math.PI
const { sin, cos, sqrt, abs, max, min } = Math

// Use the exposed nodes of real stalks. An independent sequence keeps the
// layout of every blade, moss tuft and seed head unchanged.
function makeDew(){
  const positions=[], flex=[], random=sequence(1691803)
  function anchor([x,y,z,,,sway],phase,radius){
    positions.push(x,y,z)
    flex.push(sway,phase,radius)
  }
  function collect(points,phase,silk){
    if(points.length<7 || random()>(silk===1 ? .75 : .062))return
    const node=points[Math.floor(points.length*(.59+.41*random()))]
    if(node[1]-points[0][1]<.033)return
    const radius=.00079+.00165*random()**1.4
    anchor(node,phase,radius)
    // On the tallest flowering stalks, a second bead can collect
    // farther down, where the shaft bends differently from the tip.
    if(silk===1 && points.at(-1)[1]-points[0][1]>.19)
      anchor(points[points.length>>1],phase,.0024-.54*radius)
  }
  function finish(uniforms){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    geo.setAttribute('flex',new T.Float32BufferAttribute(flex,3))
    const beads=new T.Points(geo,new T.ShaderMaterial({
      uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader: /* glsl */ `
        ${bend}
        uniform float dew;
        varying vec3 glint;
        varying vec2 shape;
        void main(){
          float flutter;
          vec3 p=bentStem(flutter);
          vec4 view=modelViewMatrix*vec4(p,1.);
          gl_Position=projectionMatrix*view;
          float r=flex.z*pixels*projectionMatrix[1][1]/max(.001,-2.*view.z);
          float width=clamp(r+.57,.71,4.);
          gl_PointSize=width*6.;
          // A moving caustic as the stem bends through the light. The
          // pale sky gives way to grazing sunlight at the ridge.
          vec3 eye=normalize(cameraPosition-p);
          float tilt=flex.y*3.+1.53*flutter+2.6*eye.x-.87*eye.y+4.*sunDir.y+3.*p.y;
          float flash=exp(-19.*(1.-cos(tilt)));
          float dawn=smoothstep(-.095,.084,sunDir.y);
          float facing=.79+.21*dot(eye,-sunDir);
          vec3 light=mix(vec3(.39,.65,1.),vec3(1.,.72,.34),dawn);
          glint=light*(.21+flash*mix(2.58,5.62,dawn))*facing;
          // Cover subpixel beads softly. Actual rocks and snow occlude
          // the points in the depth buffer; exposed tips can still glint.
          shape=vec2(min(1.,r*1.29)*dew*(1.-.44*pack),flash);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 glint;
        varying vec2 shape;
        void main(){
          vec2 p=(gl_PointCoord-.5)*6.;
          vec2 shine=p-vec2(.21,-.24);
          float d=dot(p,p);
          float spec=exp(-2.6*dot(shine,shine));
          float rim=exp(-9.*(d-.57)*(d-.57));
          float body=.64*exp(-1.39*d)+.36*spec+.13*rim;
          float glow=.074*shape.y*exp(-.51*d);
          gl_FragColor=vec4(glint,shape.x*(body+glow));
        }`
    }))
    beads.name='Dew · droplets on stems'
    beads.renderOrder=3
    return beads
  }
  return {collect,finish}
}

// Intersect a few art-directed landmarks in the initial shot with the actual ground.
// The resulting geometry remains fixed in world coordinates when the camera moves.
function onShelf(heightAt, u, v) {
  const slope = (v - 470.5) / 1350
  const dx = (u - 836) / 1350
  const dy = -sin(.204) - cos(.204) * slope
  const dz = -cos(.204) + sin(.204) * slope
  let d = .66, nearest = 5, best
  for (let j = 0; j < 52; j++) {
    const x = .46 + d * dx, z = 2.25 + d * dz
    const y = heightAt(x,z), delta = .895 + d * dy - y
    if (abs(delta) < nearest) {
      nearest = abs(delta)
      best = { x, y, z, depth: d }
    }
    if (abs(delta) < .001 || d > 5.2) break
    d += max(-.13, min(.12, -.64 * delta / dy))
  }
  return best
}

// Each centerline is a curve in 3D. A camera-facing cross section avoids losing
// the finest stems when seen edge on. Sort complete curves only once, not per frame.
function makeRibbons() {
  const positions = [], strands = [], pigments = [], bending = [], order = []
  const dew=makeDew()
  function add(points, albedo, phase, silk) {
    dew.collect(points,phase,silk)
    const start = positions.length / 3
    for (let i=0; i<points.length; i++) {
      const [x,y,z,w,exposure,sway] = points[i]
      const a = points[max(0,i-1)], b = points[min(i+1,points.length-1)]
      const dx = b[0]-a[0], dy = b[1]-a[1], dz = b[2]-a[2]
      const l = 1 / max(.000001, sqrt(dx*dx+dy*dy+dz*dz))
      positions.push(x,y,z, x,y,z)
      strands.push(dx*l,dy*l,dz*l,-w, dx*l,dy*l,dz*l,w)
      pigments.push(...albedo,exposure, ...albedo,exposure)
      bending.push(sway,phase,silk, sway,phase,silk)
    }
    order.push({start, count:points.length-1, z:points[points.length>>1][2]})
  }
  function finish() {
    const g = new T.BufferGeometry()
    const indices = []
    order.sort((a,b)=>a.z-b.z)
    for (const {start,count} of order) {
      for (let j=0; j<count; j++) {
        const a = start + j*2
        indices.push(a,a+1,a+2, a+2,a+1,a+3)
      }
    }
    g.setIndex(indices)
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('strand',new T.Float32BufferAttribute(strands,4))
    g.setAttribute('pigment',new T.Float32BufferAttribute(pigments,4))
    g.setAttribute('flex',new T.Float32BufferAttribute(bending,3))
    return g
  }
  return {add,finish,dew}
}

// Spatially index the overhanging lip only. Roots in a rock seam need the top
// intersection at each (x,z), not the ground height underneath the granite.
function ledgeSurface(scene, ground) {
  const geo = scene.getObjectByName('Granite · fire ring and outcrops')?.geometry
  if (!geo?.index) return ground
  const p = geo.attributes.position.array, ix = geo.index.array
  const cells = new Map(), tile = v => Math.floor(v*30)
  for (let j=0; j<ix.length; j+=3) {
    const a=ix[j]*3, b=ix[j+1]*3, c=ix[j+2]*3
    if (p[a] > -.57 || p[a] < -1.99 || p[a+2] > -.39 || p[a+2] < -1.5) continue
    const x0=tile(min(p[a],p[b],p[c])), x1=tile(max(p[a],p[b],p[c]))
    const z0=tile(min(p[a+2],p[b+2],p[c+2])), z1=tile(max(p[a+2],p[b+2],p[c+2]))
    for (let x=x0; x<=x1; x++) for (let z=z0; z<=z1; z++) {
      const key=x+z*128
      if (!cells.has(key)) cells.set(key,[])
      cells.get(key).push(j)
    }
  }
  return (x,z) => {
    let y = ground(x,z)
    const cell = cells.get(tile(x)+128*tile(z))
    if (!cell) return y
    for (const j of cell) {
      const a=ix[j]*3, b=ix[j+1]*3, c=ix[j+2]*3
      const u=p[b]-p[a], v=p[b+2]-p[a+2]
      const w=p[c]-p[a], t=p[c+2]-p[a+2]
      const det=u*t-v*w
      if (abs(det)<1e-10) continue
      const i=((x-p[a])*t-(z-p[a+2])*w)/det
      const k=(u*(z-p[a+2])-v*(x-p[a]))/det
      if (i>=0 && k>=0 && i+k<=1) y=max(y,p[a+1]*(1-i-k)+p[b+1]*i+p[c+1]*k)
    }
    return y
  }
}

function sequence(seed) {
  return () => (seed = Math.imul(1664525,seed)+1013904223 >>> 0) / 4294967296
}

function fescue(heightAt, ribbons, shade, ledge) {
  // Independent seeds keep the ledge and moss stable when editing the near grass.
  let random = sequence(724153)
  const range = (a,b) => a+(b-a)*random()
  const dry = [[.272,.153,.069],[.345,.223,.126],[.281,.188,.095],[.238,.142,.08]]
  const green = [[.107,.11,.033],[.084,.092,.026],[.18,.138,.027],[.115,.137,.049]]

  // Alternate spikelets along a bent rachis. The glumes and thin projecting awns
  // share the parent stalk's bending field, including at the point of attachment.
  function panicle(x,z,length,lean,back,surface) {
    const y = surface(x,z)-.009
    const phase = random()*tau, curve = range(-.032,.032)
    const intensity = range(.75,1.18), halfWidth = range(.00046,.00087)
    const sweep = range(.026,.039) * length
    const nodes = [], stems = 20
    const point = t => [
      x + lean*t*t + curve*sin(3.1*t) + .0021*sin(17*t+phase)*t,
      y + length*t, z + back*t*t, halfWidth*(1-.63*t),
      intensity*(.097+.82*sqrt(t)), sweep*t*t
    ]
    for (let j=0; j<=stems; j++) nodes.push(point(j/stems))
    ribbons.add(nodes,[.32,.19,.083],phase,1.)
    const count = 10 + Math.floor(6*random())
    const size = min(1.03, length/.34)
    for (let j=0; j<count; j++) {
      const h = (j+.5*random())/count
      const t = 1-(1-h)*min(.32,.097/length)
      const [a,b,c,,,wind] = point(t)
      const yaw = phase + 2.53*j + range(-.4,.4)
      const dx = cos(yaw), dz = sin(yaw)
      const open = size*(.32+.68*(1-h))*range(.68,1.18)
      const leanX = .009*lean/length
      const w = size*range(.00062,.00128)
      const bright = intensity*range(.81,1.39)
      const husk = [
        [a,b,c,.00033,bright*.63,wind],
        [a+.006*open*dx+leanX,b+.005*size,c+.006*open*dz,w,bright,wind],
        [a+.010*open*dx+leanX,b+.012*size,c+.010*open*dz,.00036,bright*.91,wind],
        [a+.014*open*dx+leanX,b+.019*size,c+.015*open*dz,.00006,bright,wind]
      ]
      ribbons.add(husk, dry[j%4],phase,1.4)
      if (random()<.58) {
        const end = husk[2]
        ribbons.add([husk[1], [end[0]+dx*.004,end[1]+.002,end[2]+dz*.005,.00009,bright,wind]],dry[1],phase,1.)
      }
    }
  }

  function tuft(u,v,h,r,count,weathered,heads=[],exposure=1,rock=false,windblown=false) {
    const {x:cx,z:cz,depth} = rock ? {x:u,z:v,depth:3.1} : onShelf(heightAt,u,v)
    const surface = rock ? ledge : heightAt
    const close = depth < 2.35
    if (!rock) shade(cx,cz,r+h*.26,r+h*.16,.79)
    const lean = range(-.16,.27), cluster = random()*tau
    const drift = .31*sin(cluster)
    for (let j=0; j<count; j++) {
      const az = j*2.39996 + range(-.6,.6)
      const radial = sqrt(random())
      const radius = r*radial*(.81+.19*sin(az*3+cluster))
      let x = cx + radius*cos(az), z = cz + radius*sin(az)*.81
      const floor = surface(x,z)
      let y = floor - .007
      const old = random() < weathered+.28*(radial-.5)
      const litter = old && radial>.55 && random()<.21
      const albedo = (old ? dry : green)[Math.floor(random()*4)]
      const phase = random()*tau
      const spray = .8+.26*sin(2*az+cluster)+.12*sin(5*az)
      // A broken lower layer of last year's growth shelters the bases of the
      // tall blades. Only the exposed shoots carry a pronounced wind bend.
      const trimmed = windblown && j%2===0
      const length = h*(old ? range(.48,1.47) : range(.32,.88)) *
        (close ? spray : 1.) * (trimmed ? range(.4,.6) : 1.)
      const bias = windblown && !trimmed ? range(.51,1.02) : 0
      const halfWidth = old ? range(.00041,.00129) : range(.00165,.00302)
      const brightness = exposure * (old ? range(.32,1.39) : range(.54,1.35)) * (litter ? .49 : 1.)
      const start = litter ? range(.7,1.19) : range(-.15,.22)+radial*.60
      const bend = litter ? range(1.09,2.1) : range(.06,.68)+radial*radial*range(.26,1.87)
      const turn = range(-.6,.6)
      const wave = old ? range(.11,.37) : range(.046,.145)
      const yaw = az + range(-.8,.8) + .75*sin(cluster-az*3)
      const steps = close && !trimmed ? 11 : 7
      const points = []
      const sway = length * (litter ? .007 : range(.025,.069))
      for (let s=0; s<=steps; s++) {
        const t = s/steps
        if (s) {
          const arc = start + bend*t + wave*sin(phase+12.*t) + range(-.114,.114)
          const a = yaw + turn*t + .108*sin(phase+t*8.)
          const ds = length/steps
          if (bias) {
            // Wind travels along +X and slightly into the valley. Normalizing
            // the tangent preserves the physical length through the bend.
            const dx = .59*sin(arc)*cos(a) + drift*.33 + bias*t*(.28+.72*t)
            const dy = cos(arc)
            const dz = .85*sin(arc)*sin(a) - .27*bias*t*t
            const step = ds / max(.001,sqrt(dx*dx+dy*dy+dz*dz))
            x += step*dx
            y += step*dy
            z += step*dz
          } else {
            x += ds*(sin(arc)*cos(a) + lean*t + drift*(close ? .73 : .32))
            y += ds*cos(arc)
            z += ds*sin(arc)*sin(a)
          }
          if (y<floor-.007 && s>2) break
        }
        const twist = .39 + .61*abs(sin(phase + 6.7*t))
        const width = halfWidth*twist*(.86+.25*sin(4*t))*(1-.95*t*t*t)
        const light = brightness*(.061+.98*t**1.02)*(.72+.28*twist)
        points.push([x,y,z,width,light,sway*t*t])
      }
      ribbons.add(points,albedo,phase,old ? .66 : .31)
    }
    for (const [offset,height,leanX] of heads) {
      panicle(cx+offset,cz+range(-r*.36,r*.58),height,leanX,range(-.049,.049),surface)
    }
  }

  // (landmark x/y, blade length, root radius, density, fraction of old straw).
  // Stagger the foreground clumps in depth. The flowers follow the long
  // blades while last season's stubble lies across the gaps.
  function foreground(u,v,h,r,count,weathered,heads) {
    tuft(u,v,h,r,count,weathered,heads,1,false,true)
  }
  foreground(-9,872,.194,.043,165,.68,[[.005,.418,.086]])
  foreground(32,907,.239,.032,156,.47,[[.007,.443,.128],[-.016,.366,.078]])
  foreground(94,880,.128,.021,92,.79,[[.008,.208,.061]])
  foreground(125,923,.078,.032,113,.61)
  foreground(1217,930,.081,.026,64,.78)
  foreground(1273,893,.159,.036,172,.55,[[-.008,.206,.056]])
  foreground(1319,936,.147,.028,106,.43)
  foreground(1384,919,.089,.023,76,.73)
  foreground(1423,941,.202,.038,191,.64,[[.004,.306,.089],[-.012,.258,.053]])
  random = sequence(4044309161)
  tuft(1666,863,.067,.053,116,.42)
  tuft(44,666,.108,.073,171,.68,[[-.029,.21,-.036],[.036,.182,.047]])
  tuft(1234,671,.123,.069,191,.74,[[.018,.134,.103]])
  tuft(1115,612,.072,.054,88,.78)
  tuft(1144,591,.063,.041,53,.81)
  tuft(1465,704,.193,.079,228,.7,[[.026,.372,-.029],[-.061,.308,.011],[.042,.279,.062]])
  tuft(1042,540,.108,.094,153,.82,[[.008,.164,-.023]])
  tuft(995,550,.065,.044,44,.64)
  tuft(1241,522,.104,.097,113,.61)
  tuft(1342,522,.098,.066,93,.73)
  tuft(124,580,.123,.082,170,.82,[[.012,.187,.055],[-.029,.204,.014]],1.3)
  // Distinct pockets of soil scattered across the upper seam.
  for (const [x,z,h] of [[-1.49,-.806,.136],[-1.402,-.772,.125],[-1.33,-.785,.073],
                         [-1.238,-.787,.118],[-1.134,-.837,.102],[-1.05,-.89,.064],
                         [-.974,-.892,.12],[-.885,-.92,.1],[-.81,-.97,.106]]) {
    tuft(x,z,h,.061,142,.87,[[.012,h*1.35,.028],[-.036,h*1.28,-.017]],1.72,true)
    tuft(x+.056,z+.013,h*.67,.049,89,.84,[],1.5,true)
  }
  tuft(348,547,.144,.085,191,.92,[[.028,.168,.034]],1.45)
  tuft(388,549,.118,.089,148,.94,[],1.48)
  tuft(40,586,.105,.068,111,.86,[],1.32)
}

// A cushion has a broken, lobed outer contour, a dark root mat, and many tiny
// standing shoots. Only the exposed ridges catch the remaining light.
function cushions(heightAt, random, ribbons, shade, pulse, light) {
  const pos = [], indices = [], cap = []
  function mound(x,z,rx,rz,h) {
    const phase = tau*random()
    const first = pos.length/3, rings = 10, slices = 34
    shade(x,z,rx*1.22,rz*1.26,.84)
    for (let ring=0; ring<=rings; ring++) {
      for (let j=0; j<slices; j++) {
        const a = tau*j/slices + ring*.09
        const d = ring/rings
        const r = d*(.93+.09*sin(5*a+phase)+.098*cos(3*a-phase)+.061*random())
        const px = x+r*rx*cos(a), pz = z+r*rz*sin(a)
        const peak = (1-d**3)**.7
        const bump = .74+.16*sin(56*px+phase)*cos(51*pz)+.14*random()
        const py = heightAt(px,pz)-.007+h*bump*peak
        const lit = (.21+.79*peak)*(.74-.29*cos(a)*d)*(.8+.24*random())
        pos.push(px,py,pz)
        cap.push(lit)
        if (ring) {
          const i = first + (ring-1)*slices+j
          const next = j===slices-1 ? i+1-slices : i+1
          indices.push(i,next,i+slices, next,next+slices,i+slices)
        }
        if (d>=.93 || d<.08 || random() > .1+.76*d) continue
        const w = .0004+.00096*random()
        const length = .002+.004*random()
        const brightness = lit*(.31+1.23*random())
        ribbons.add([
          [px,py-.001,pz,w*.86,brightness*.28,0],
          [px+.003*cos(a),py+length,pz+.003*sin(a),w,brightness,0],
          [px+.004*cos(a),py+length+.002,pz+.004*sin(a),w*.14,brightness,0]
        ],[.126,.107,.015],a,.035)
      }
    }
  }
  for (const [u,v,rx,rz,h] of [
    [1478,702,.197,.107,.047],[1555,701,.158,.121,.062],[1613,706,.148,.087,.039],
    [1416,703,.121,.092,.032],[1679,726,.134,.139,.04],[1432,748,.092,.05,.024],
    [1391,737,.067,.041,.018],[1363,735,.053,.041,.019],[1655,768,.093,.081,.027],
    [1495,675,.136,.128,.057],[1403,689,.082,.107,.041],[1352,695,.113,.081,.029],
    [1435,671,.099,.098,.053],[1416,727,.124,.053,.026],[1521,687,.202,.091,.052],
    [1601,693,.168,.096,.04],[1670,707,.121,.137,.03],[1614,771,.116,.085,.027],
    [171,913,.081,.055,.025],[153,922,.05,.057,.019],[38,667,.092,.061,.03],
    [1170,556,.111,.063,.029],[976,548,.096,.065,.028],[282,484,.15,.077,.037]
  ]) {
    const {x,z} = onShelf(heightAt,u,v)
    mound(x,z,rx,rz,h)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('cap',new T.Float32BufferAttribute(cap,1))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mat = new T.ShaderMaterial({
    uniforms:{pulse,...light},
    vertexShader: /* glsl */ `
      attribute float cap;
      uniform vec3 sunDir;
      varying vec3 surface;
      varying float sun;
      void main(){
        sun = cap*(.21+.79*max(0.,dot(normal,normalize(sunDir+vec3(0.,.61,0.)))));
        surface = position;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float pulse,daylight,dusk,storm,flash,pack,melt;
      varying vec3 surface;
      varying float sun;
      float cell(vec2 p){
        vec3 h = fract(vec3(p.x,p.y,p.x)*.1031);
        h += dot(h,h.yzx+33.33);
        return fract((h.x+h.y)*h.z);
      }
      float grain(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(cell(i),cell(i+vec2(1.,0.)),f.x),
                   mix(cell(i+vec2(0.,1.)),cell(i+vec2(1.,1.)),f.x),f.y);
      }
      void main(){
        vec2 q = surface.xz + surface.y*vec2(.31,-.85);
        float pores = .52*grain(q*263.)+.32*grain(q*126.)+.16*grain(q*42.);
        vec3 c = mix(vec3(.009,.011,.005),vec3(.119,.109,.016),smoothstep(.23,.79,pores));
        if(pack>0.){
          float frost=smoothstep(.33,.90,pack+pores*.44+sun*.4-.21-.28*melt);
          c=mix(c,vec3(.44,.55,.72)*(.81+.28*pores),frost);
        }
        float night = max(0.,1.-daylight-dusk);
        float ember = pulse / (.65+dot(surface,surface));
        vec3 radiance = night*vec3(.012,.026,.054);
        radiance += dusk*vec3(1.,.96,.93) + daylight*vec3(1.82,2.1,2.36);
        radiance=mix(radiance,vec3(.18,.28,.39)*(.32+.68*daylight),storm);
        radiance+=flash*vec3(1.,1.4,2.);
        radiance += ember*vec3(.58,.17,.036);
        c *= (.18+.98*sun)*radiance;
        gl_FragColor = vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  return new T.Mesh(geo,mat)
}

function contactShadows(heightAt) {
  const positions = [], opacity = [], indices = []
  const slices = 13
  function shade(x,z,rx,rz,strength) {
    const first = opacity.length
    for (let k=0; k<=3; k++) {
      for (let i=0; i<slices; i++) {
        const a = tau*i/slices
        const px = x+rx*k/3*cos(a), pz = z+rz*k/3*sin(a)
        positions.push(px,heightAt(px,pz)+.002,pz)
        opacity.push([1,.71,.22,0][k]*strength)
        if (!k) continue
        const m = first + (k-1)*slices+i, next = i===slices-1 ? m-slices+1 : m+1
        indices.push(m,next,m+slices,next,next+slices,m+slices)
      }
    }
  }
  function finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(positions,3))
    g.setAttribute('strength',new T.Float32BufferAttribute(opacity,1))
    g.setIndex(indices)
    const m = new T.ShaderMaterial({
      depthWrite:false, transparent:true,
      vertexShader:`
        attribute float strength;
        varying float darkness;
        void main(){
          darkness=strength;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      `,
      fragmentShader:`
        varying float darkness;
        void main(){
          gl_FragColor = vec4(0.,0.,0.,darkness);
        }
      `
    })
    return new T.Mesh(g,m)
  }
  return {shade,finish}
}

export async function createGrass(scene,heightAt,light = {
  sunDir:{value:new T.Vector3(-.444,.054,-.895)},daylight:{value:0},dusk:{value:1}
}) {
  const seconds = {value:0}, pulse = {value:1}, pixels = {value:941}
  const group = new T.Group()
  group.name = 'Alpine fescue and moss'
  const ribbons = makeRibbons()
  const {shade,finish} = contactShadows(heightAt)
  fescue(heightAt,ribbons,shade,ledgeSurface(scene,heightAt))
  const moss = cushions(heightAt,sequence(3688910260),ribbons,shade,pulse,light)
  moss.name = 'Moss · cushions'
  const shadows = finish()
  shadows.name = 'Vegetation · contact shadows'
  shadows.renderOrder = 1
  const leaves = new T.Mesh(ribbons.finish(),new T.ShaderMaterial({
    uniforms:{seconds,pulse,pixels,...light},
    vertexShader:bladeVertex,
    fragmentShader:bladeFragment,
    transparent:true, depthWrite:false, side:T.DoubleSide, forceSinglePass:true
  }))
  leaves.name = 'Fescue · blades and spikelets'
  leaves.renderOrder = 2
  const size = new T.Vector2()
  leaves.onBeforeRender = renderer => {
    pixels.value = renderer.getRenderTarget()?.height || renderer.getDrawingBufferSize(size).y
  }
  const beads=ribbons.dew.finish(leaves.material.uniforms)
  beads.visible=false
  group.add(moss,shadows,leaves,beads)
  scene.add(group)
  return {
    group,
    update(t,fireIntensity=1.65) {
      seconds.value = t
      beads.visible=light.dew?.value>0
      pulse.value = fireIntensity / 3.98
    },
    dispose() {
      group.removeFromParent()
      for (const m of group.children) {
        m.geometry.dispose()
        m.material.dispose()
      }
    }
  }
}
