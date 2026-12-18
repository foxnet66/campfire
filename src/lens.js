import * as T from 'three'
import {snowOnGlass} from './lens-snow.js'

// Impacts on the front element. Time, x, y (from the top), radius at
// 1080p, time pinned, first slip (in radii), time caught a second time.
// Keep the sight line from the hearth to the head of the valley clear.
const impacts=[
  [15.87,.748,.209,22,1.9,5,.48],
  [16.65,.133,.441,16,.91,4,.27],
  [17.12,.922,.527,23,1.63,6,.45],
  [17.55,.246,.136,31,1.27,5,.66],
  [18.38,.639,.392,19,1.19,7,.54],
  [18.66,.073,.245,20,1.82,5,.41],
  [19.10,.813,.073,34,1.54,7,.65],
  [19.91,.307,.223,16,.82,8,.29],
  [20.24,.721,.61,20,1.25,4,.54],
  [20.36,.051,.725,17,1.45,3,.44],
  [20.74,.412,.12,18,1.06,5,.41],
  [21.37,.158,.304,33,1.39,6,.74],
  [21.52,.936,.282,21,1.91,7,.69],
  [22.03,.849,.498,22,.95,6,.34],
  [22.17,.666,.138,28,1.09,6,.52],
  [22.58,.272,.07,21,1.97,4,.75],
  [23.49,.067,.335,18,1.51,7,.25],
  [23.94,.769,.251,32,1.74,7,.64],
  [24.12,.915,.064,16,1.63,6,.34],
  [24.26,.199,.122,22,1.08,6,.69],
  [24.98,.634,.587,18,.86,6,.38],
  [25.39,.113,.534,23,1.54,7,.39],
  [25.84,.878,.273,16,1.38,4,.61],
  [26.34,.391,.089,17,.95,5,.33],
  [26.81,.071,.168,29,1.46,6,.51],
  [27.30,.716,.129,26,1.84,8,.67],
  [27.88,.257,.293,15,1.66,6,.58],
  [28.75,.922,.337,20,1.15,7,.57],
  [29.47,.155,.258,25,1.26,6,.53],
  [30.11,.661,.35,17,1.85,7,.62]
]
const ease=(t,d)=>T.MathUtils.smoothstep(t,0,d)

export function wetLens(renderer,main,glare,light){
  // Draw only the tiny patches of wet glass, after the sharp full-frame
  // image. The refracted rays still have access to untonemapped light.
  const geometry=new T.InstancedBufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,0,0,1,0,0,-1,1,0,1,1,0],3))
  geometry.setIndex([0,1,2,2,1,3])
  function attribute(name){
    const attr=new T.InstancedBufferAttribute(new Float32Array(impacts.length*5*4),4)
    attr.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name,attr)
    return attr
  }
  const bead=attribute('bead'),motion=attribute('motion')
  const pitch=new T.Vector2()
  const material=new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,
    uniforms:{tex:{value:main.texture},glare:{value:glare.texture},pitch:{value:pitch},
      flash:light.flash,boltX:light.boltX,daylight:light.daylight,dusk:light.dusk,moonPower:light.moonPower},
    vertexShader:`
      attribute vec4 bead,motion;
      uniform vec2 pitch;
      varying vec2 local,at;
      varying vec4 flow;
      varying float opacity;
      void main(){
        flow=motion;
        opacity=bead.w;
        at=bead.xy;
        // A short strip follows the meniscus and the film it leaves uphill.
        local=vec2(2.4*position.x,mix(-1.85,2.5+8.*motion.z,position.y));
        vec2 uv=at+pitch*bead.z*(local-vec2(0.,motion.x));
        gl_Position=vec4(uv*2.-1.,0.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D tex,glare;
      uniform vec2 pitch;
      uniform float flash,boltX,daylight,dusk,moonPower;
      varying vec2 local,at;
      varying vec4 flow;
      varying float opacity;
      // Surface imperfections bend the track. Use the same curve as
      // the head advances, so the water left behind stays on the glass.
      float path(float h,float s){
        return .44*sin(h*.39+s)+.17*sin(h*.84-2.*s)+.052*sin(2.13*h+s);
      }
      vec3 through(vec2 uv,vec2 blur){
        vec2 other=vec2(blur.y,-blur.x);
        vec3 c=texture2D(tex,uv).rgb*.32;
        c+=.17*(texture2D(tex,uv-blur).rgb+texture2D(tex,uv+blur).rgb+
          texture2D(tex,uv-other).rgb+texture2D(tex,uv+other).rgb);
        return min(c+.15*texture2D(glare,uv).rgb,vec3(2.));
      }
      void main(){
        float fall=flow.x,s=flow.w,run=flow.z;
        vec2 p=local;
        float z=fall-p.y;
        p.x-=path(mix(fall,z,.44+.56*smoothstep(.6,1.75,p.y)),s);
        p.x+=.048*sin(4.2*p.y+s);
        float neck=smoothstep(-.5,1.35,p.y);
        float radius=flow.y*(1.-(.18+.31*run)*neck);
        vec2 q=vec2(p.x,p.y/(1.02+.48*run))/radius;
        float r=length(q);
        // Capillary breakup: the thread thins into little pools, then drains.
        float trail=run*smoothstep(-.5,.45,z)*smoothstep(.02,.66,p.y)*(1.-smoothstep(1.7,2.3+7.7*run,p.y));
        float w=trail*(.206+.075*sin(z*2.7+s)+.05*sin(z*6.4)+.29*exp(-max(0.,p.y-.85)*2.));
        float body=1.-smoothstep(.71,1.23,r);
        float film=(1.-smoothstep(w*.31,w+.16,abs(p.x)))*min(1.,w*4.);
        float cover=max(body,film*.81);
        if(cover<.002) discard;
        vec2 n=mix(vec2(p.x/(.12+w),.1*sin(z*2.7)),q,body);
        vec2 uv=gl_FragCoord.xy*pitch;
        vec2 aspect=vec2(pitch.x/pitch.y,1.);
        float rim=smoothstep(.38,1.08,r);
        // The convex surface projects an inverted, soft miniature of the
        // valley. The much thinner film has a smaller angle of refraction.
        vec2 bend=n*aspect*(.064+.105*rim)*(.32+.68*body);
        vec2 ray=clamp(uv-bend,.005,.995);
        vec3 c=through(ray,aspect*vec2(.004,.006)*(.52+rim));
        vec3 sky=through(vec2(mix(at.x,.5,.13),.947),aspect*vec2(.017,.021));
        vec3 fill=vec3(.39,.57,.79)*(.07+.07*daylight+.061*dusk+.4*flash);
        vec3 light=min(sky,vec3(1.3))*.83+fill;
        // Shadow beneath the upper lip and a brighter lower meniscus.
        float lower=smoothstep(.12,.87,-n.y);
        float caustic=exp(-19.*pow(abs(r-.75),2.))*lower;
        float reflection=mix(.28,.5+.74*boltX,smoothstep(.03,.94,flash));
        vec2 g=(n-vec2((reflection-at.x)*.83,.56+.064*cos(s)))*vec2(1.,1.43);
        float glint=exp(-dot(g,g)*18.);
        float edge=exp(-11.*(n.x+.48)*(n.x+.48))*(1.-body);
        c*=1.-.56*rim-.31*smoothstep(.12,.72,n.y);
        c+=light*(.046+.71*caustic+2.01*glint+.115*rim*rim+.47*edge);
        vec2 v=uv-.5;
        gl_FragColor=vec4(c*(1.-(.38+.24*moonPower)*dot(v,v)),opacity*cover);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.name='Lens · water on the glass'
  const camera=new T.Camera()
  const powder=snowOnGlass(light)
  function draw(layer){
    renderer.autoClear=false
    renderer.render(layer,camera)
    renderer.autoClear=true
  }
  return ()=>{
    const t=light.storyTime.value
    const {width,height}=main
    if(t<impacts[0][0])return
    if(t>impacts.at(-1)[0]+7){
      const snow=powder(t,width,height)
      if(snow)draw(snow)
      return
    }
    const scale=Math.min(height,1.65*width)/1080
    pitch.set(1/width,1/height)
    let count=0
    function add(x,y,r,alpha,fall,size,run,seed){
      bead.setXYZW(count,x,1-y,r,alpha)
      motion.setXYZW(count,fall,size,run,seed)
      count++
    }
    // Analytic motion, including two separate contact-line releases.
    // Seeking, pausing and reversing playback need no accumulated state.
    for(const [start,x,y,radius,hold,slip,pause] of impacts){
      const a=t-start
      if(a<=0||a>7)continue
      const r=radius*scale
      const seed=start*3.1
      const hit=ease(a,.064)
      const release=a-hold
      const span=.42+.042*slip
      const slide=Math.max(0,release-span-pause)
      const speed=.51+.14*Math.sin(seed)
      const travel=speed*(slide-.36*(1-Math.exp(-slide/.36)))
      const fall=.58*ease(a,hold)+slip*ease(release,span)+travel*height/r
      const run=ease(release,.27)*(1-ease(release-span,.45))+.99*ease(slide,.44)
      const size=(.86+.14*ease(a,hold)+.28*Math.sin(a*33)*Math.exp(-a*6))*(1-.12*run)
      if(y+(fall-11)*r/height<1){
        add(x,y,r,hit*.955,fall,size,run,seed)
      }
      if(slide>0 && slide<2 && radius>=21){
        // A little water stays at the second pinning site.
        const trace=ease(slide,.4)*(1-ease(slide-.54,1.46))
        add(x,y+(.58+slip)*r/height,.28*r,.75*trace,0,.92,0,seed+slip*.39)
      }
      // A couple of much smaller specks cling where the impact landed.
      for(let j=0;j<2+Number(radius>=23);j++){
        const d=seed+3.86*j
        const life=hold+span+pause+.82+.55*Math.sin(d)
        const alpha=hit*(1-ease(a-life,1.32))
        if(alpha>0)add(x+2.06*Math.cos(d)*r/width,y+2.47*Math.sin(d)*r/height,
          r*(.298+.127*Math.sin(2*d)),.79*alpha,.45*ease(a,life),1,0,d)
      }
    }
    if(!count)return
    geometry.instanceCount=count
    bead.needsUpdate=motion.needsUpdate=true
    draw(mesh)
  }
}
